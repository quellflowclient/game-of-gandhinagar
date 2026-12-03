import { ENV } from '../config.js';
import { languageOf, notice } from './ai-language.js';

const ENDPOINT = ENV.aiEndpoint || '/api/ai';
export async function requestAi(body, token) {
  const language = globalThis.navigator?.language || 'en';
  const lang = languageOf(body.message, language, body.history);
  try {
    const r = await fetch(ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ ...body, history: (body.history || []).slice(-6), language }), signal: AbortSignal.timeout(58000),
    });
    const result = await r.json();
    return { ...result, reply: typeof result.reply === 'string' ? result.reply : notice(r.status === 429 ? 'busy' : 'offline', lang) };
  } catch { return { reply: notice('offline', lang), source: 'unavailable' }; }
}
export async function askResident(person, message, history) {
  return (await requestAi(person.data.campaignId ? { kind: 'campaign', characterId: person.data.campaignId, message, history }
    : { kind: 'resident', residentId: person.data.id, message, history })).reply;
}
export async function askTwin(owner, twin, message, history, token) {
  return (await requestAi({ kind: 'twin', ownerId: owner.id, message, history }, token)).reply;
}
export const aiStatus = () => 'Gemini Flash';
