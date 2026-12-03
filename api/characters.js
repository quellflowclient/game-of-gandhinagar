import { randomUUID } from 'node:crypto';
import { createSheetStore } from '../server/ai-sheets.js';
import { createAuth } from '../server/ai-auth.js';
import { characterIsLive, publicCharacter, validateCharacter } from '../src/systems/ai-characters.js';

export function createCharactersHandler(env = process.env, deps = {}) {
  const store = deps.store || createSheetStore(env), auth = deps.auth || createAuth(env);
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.method === 'GET') {
        const admin = req.query?.admin === '1';
        if (admin) await auth.admin(req);
        if (!store.configured) return res.status(admin ? 503 : 200).json({ characters: [], configured: false, error: admin ? 'Connect Google Sheets first. See docs/AI-CHARACTERS.md.' : undefined });
        const characters = await store.list(admin);
        if (!admin) res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=15');
        return res.json(admin ? {
          characters, configured: true, geminiConfigured: Boolean(env.GEMINI_API_KEY),
          model: env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
          limits: { rpm: Number(env.GEMINI_RPM) || 5, rpd: Number(env.GEMINI_RPD) || 20 },
        } : { characters: characters.filter(c => characterIsLive(c)).map(publicCharacter), configured: true });
      }
      if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
      const actor = await auth.admin(req);
      if (Buffer.byteLength(JSON.stringify(req.body || {})) > 64000) return res.status(413).json({ error: 'Character details are too long.' });
      const character = validateCharacter(req.body?.character);
      if (!character.id) character.id = randomUUID();
      const expectedRevision = req.body?.expectedRevision ?? 0;
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) return res.status(400).json({ error: 'Invalid revision.' });
      const saved = await store.save(character, expectedRevision, actor.id);
      return res.json({ character: saved });
    } catch (e) {
      const status = e.status || (/required|Choose|Enter|Invalid|End must/.test(e.message) ? 400 : 503);
      return res.status(status).json({ error: status < 500 ? e.message : 'Google Sheet is not ready. Check the server configuration and Apps Script deployment.' });
    }
  };
}
export default createCharactersHandler();
