import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createSheetStore } from '../server/ai-sheets.js';
import { createAuth } from '../server/ai-auth.js';
import { campaignPrompt, REPLY_SCHEMA, groundedReply, languageOf, notice } from '../server/ai-policy.js';
import { characterIsLive, validateCharacter } from '../src/systems/ai-characters.js';
import { residentsFor } from '../src/data/content.js';
import { placeById } from '../src/data/places.js';
import {registrationPrivacyReply} from '../server/ai-privacy.js';

const TWIN_CONTACT = /(\+?\d[\d\s-]{7,}\d)|([\w.+-]+@[\w-]+\.[\w.]+)|(https?:\/\/|www\.)/i;

// Native REST keeps the key server-side. No paid-provider fallback or web tools.
export function createAIHandler(env = process.env, deps = {}) {
  const store = deps.store || createSheetStore(env), auth = deps.auth || createAuth(env), fetcher = deps.fetcher || fetch;
  const db = deps.db || (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY) : null);
  const hits = new Map();
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'POST only.' }); }
    const body = req.body || {}, { kind, message, characterId, ownerId } = body;
    if (!['campaign', 'resident', 'twin'].includes(kind) || typeof message !== 'string' || !message.trim() || message.length > 600 || !Array.isArray(body.history || [])) return res.status(400).json({ error: 'Invalid message.' });
    if (Buffer.byteLength(JSON.stringify(body)) > (kind==='campaign'&&body.previewCharacter?64000:14000)) return res.status(413).json({ error: 'Message is too long.' });
    const history = (body.history || []).slice(-6).filter(m => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string').map(m => ({ role: m.role, content: m.content.slice(0, 600) }));
    const lang = languageOf(message, String(body.language || 'en').slice(0, 20), history);
    const ip = String(req.headers?.['x-real-ip'] || req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    // Never retain the raw IP or account identity in the campaign Sheet.
    const visitorHash = createHash('sha256').update(`${env.AI_SHEETS_SECRET || 'local'}:${ip}`).digest('hex').slice(0, 32);
    const now = Date.now(), times = (hits.get(visitorHash) || []).filter(t => now - t < 60000);
    if (hits.size > 2000) for (const [k, v] of hits) if (v.at(-1) < now - 60000) hits.delete(k);
    if (times.length >= 6 || hits.size > 4000) return res.status(429).json({ reply: notice('busy', lang), retryAfter: 60, source: 'unavailable' });
    times.push(now); hits.set(visitorHash, times);
    try {
      let character, askerId;
      if (kind === 'campaign') {
        if (body.previewCharacter) { await auth.admin(req); character = validateCharacter(body.previewCharacter); }
        else character = (await store.list()).find(c => c.id === characterId && characterIsLive(c));
        if (!character) return res.status(404).json({ reply: notice('paused', lang), source: 'unavailable' });
      } else if (kind === 'resident') {
        const match = /^ai-([a-z]+)-(\d{1,2})$/.exec(body.residentId || '');
        const place = match && placeById(match[1]);
        if (!place || Number(match[2]) > 11) return res.status(404).json({ reply: notice('offline', lang), source: 'unavailable' });
        const p = residentsFor(place, Number(match[2]) + 1).at(-1);
        character = { ...p, company: place.name, summary: p.oneLiner, facts: [`This fictional resident spends time at ${place.name}.`], questions: ['What would you like to know about my work?'], type: 'resident' };
      } else {
        const u = await auth.user(req);
        if (!u) return res.status(401).json({ reply: notice('offline', lang), source: 'unavailable' });
        askerId = u.id;
        if (!db || typeof ownerId !== 'string' || !/^[a-f0-9-]{36}$/i.test(ownerId)) return res.status(503).json({ reply: notice('offline', lang), source: 'unavailable' });
        const [{ data: twin, error: te }, { data: profile, error: pe }] = await Promise.all([
          db.from('twins').select('enabled,adult,answers').eq('owner', ownerId).maybeSingle(),
          db.from('profiles').select('name,role,one_liner,last_seen').eq('id', ownerId).maybeSingle(),
        ]);
        if (te || pe || !twin?.enabled || !twin.adult || !profile) return res.status(404).json({ reply: notice('offline', lang), source: 'unavailable' });
        if(profile.last_seen&&Date.now()-Date.parse(profile.last_seen)<120000)return res.json({reply:notice('online',lang),online:true,source:'guardrail'});
        character = { name: `${profile.name}'s AI twin`, company: profile.name, role: profile.role, summary: profile.one_liner,
          facts: ['work', 'looking', 'askMe', 'workWith', 'fun'].map(k => twin.answers?.[k]).filter(v => typeof v === 'string').map(v => v.slice(0, 500)),
          questions: ['Would you like to send a connect request?'], type: 'twin' };
      }
      async function respond(reply,source){
        let recorded=true;
        try{
          if(kind==='twin'){const{error}=await db.from('twin_chats').insert({owner:ownerId,asker:askerId,question:message.trim(),answer:reply});if(error)throw error;}
          else await store.log({at:new Date().toISOString(),characterId:character.id||body.residentId||'admin-preview',kind:kind==='campaign'&&body.previewCharacter?'preview':kind,visitorHash,language:lang,question:message.trim(),answer:reply,source});
        }catch{recorded=false;}
        return res.json({reply,source,recorded});
      }
      const privateReply=registrationPrivacyReply(character,message,lang);
      if(privateReply)return respond(privateReply,'guardrail');
      if (!env.GEMINI_API_KEY) return res.status(503).json({ reply: notice('offline', lang), source: 'unavailable' });
      // Shared, atomic reservations across all serverless instances. Fail closed.
      const model = env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
      if (!/^gemini-[\w.-]*flash[\w.-]*$/.test(model) || /image|tts|live|native-audio/.test(model)) throw Error('Use a text Flash model.');
      const budget = await store.reserve({ visitorHash, model, rpm: Math.max(1, Math.min(60, Number(env.GEMINI_RPM) || 5)), rpd: Math.max(1, Math.min(10000, Number(env.GEMINI_RPD) || 20)) });
      if (!budget.allowed) { res.setHeader('Retry-After', String(budget.retryAfter || 60)); return res.status(429).json({ reply: notice('busy', lang), retryAfter: budget.retryAfter || 60, source: 'unavailable' }); }
      const r = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        signal: AbortSignal.timeout(18000), body: JSON.stringify({
          systemInstruction: { parts: [{ text: campaignPrompt(character, lang) }] },
          contents: [{ role: 'user', parts: [{ text: JSON.stringify({ conversation: history, latestMessage: message.trim() }) }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 2048, responseMimeType: 'application/json', responseSchema: REPLY_SCHEMA,
            ...(model.startsWith('gemini-2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : model.startsWith('gemini-3') ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) },
        }),
      });
      if (!r.ok) {
        const busy = r.status === 429 || r.status === 503;
        const reason = r.status === 429 ? 'provider_quota' : r.status === 503 ? 'provider_busy' : [401,403].includes(r.status) ? 'provider_auth' : r.status === 404 ? 'provider_model' : 'provider_request';
        if(busy)res.setHeader('Retry-After', '60');
        return res.status(r.status === 429 ? 429 : 503).json({ reply: notice(busy ? 'busy' : 'offline', lang), reason, ...(busy ? {retryAfter:60} : {}), source: 'unavailable' });
      }
      const generated = await r.json(), candidate = generated.candidates?.[0];
      let result = null;
      if (candidate?.finishReason === 'STOP') {
        try { result = JSON.parse(candidate.content.parts.filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('')); } catch { /* fail closed */ }
      }
      let grounded = groundedReply(result, character, lang);
      if(kind==='twin'&&grounded&&TWIN_CONTACT.test(grounded))grounded=null;
      const reply = grounded || notice('unknown', lang, character.company);
      return respond(reply,grounded?'gemini':'guardrail');
    } catch (e) {
      return res.status([400, 401, 403].includes(e.status) ? e.status : 503).json({ reply: notice('offline', lang), source: 'unavailable' });
    }
  };
}
export default createAIHandler();
