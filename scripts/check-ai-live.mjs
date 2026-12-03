// Reads .env.local without printing credentials. --chat uses one Gemini request
// and writes a labelled verification conversation; --draft saves a paused draft.
import { loadEnv } from 'vite';
import { createSheetStore } from '../server/ai-sheets.js';
import { createAIHandler } from '../api/ai.js';
import { validateCharacter } from '../src/systems/ai-characters.js';
const env = loadEnv('development', process.cwd(), '');
const model = env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
const store = createSheetStore(env);
let failed = false;
const report = (check, ok, details = {}) => { failed ||= !ok; console.log(JSON.stringify({ check, ok, ...details })); };
try {
  const rows = await store.list(true);
  report('Google Sheets', true, { characters: rows.length });
} catch { report('Google Sheets', false, { error: 'Check AI_SHEETS_URL, AI_SHEETS_SECRET and Apps Script deployment permissions.' }); }
try {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}`, {
    headers: { 'x-goog-api-key': env.GEMINI_API_KEY || '' }, signal: AbortSignal.timeout(20000),
  });
  const result = await response.json();
  report('Gemini model access', response.ok && result.supportedGenerationMethods?.includes('generateContent'), { model, status: response.status });
} catch { report('Gemini model access', false, { error: 'Check GEMINI_API_KEY, GEMINI_MODEL and network access.' }); }
if (!failed && process.argv.includes('--draft')) {
  try {
    const rows = await store.list(true), existing = rows.find(c => c.id === 'setup-verification');
    if (existing && (existing.enabled || existing.company !== 'Setup verification')) throw Error('Verification ID is already in use.');
    const c = validateCharacter({
      id: 'setup-verification', name: 'Setup test (paused)', company: 'Setup verification',
      role: 'Connection test', summary: 'Private setup verification draft. Keep paused or replace these details with your campaign.',
      type: 'business', plan: 'basic', place: 'ldrp', enabled: false, look: 'business',
      facts: ['This is a setup verification draft, not a live advertisement.'], questions: ['Would you like to create your own campaign?'],
    });
    const saved = await store.save(c, existing?.revision || 0, 'setup-verification');
    const reloaded = (await store.list(true)).find(r => r.id === saved.id);
    report('Character Sheet write/read', Boolean(reloaded && !reloaded.enabled && reloaded.revision === saved.revision && reloaded.facts[0] === c.facts[0]), { id: saved.id, paused: !saved.enabled });
  } catch { report('Character Sheet write/read', false, { error: 'Could not save and reread the paused verification draft.' }); }
}
if (!failed && process.argv.includes('--chat')) {
  const response = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  await createAIHandler(env)({ method: 'POST', headers: {}, socket: { remoteAddress: '127.0.0.1' },
    body: { kind: 'resident', residentId: 'ai-ldrp-0', message: 'What do you do?', history: [], language: 'en' },
  }, response);
  report('Gemini reply + Sheet chat write', response.code === 200 && response.data?.source === 'gemini' && response.data?.recorded === true,
    { status: response.code, source: response.data?.source, recorded: response.data?.recorded, ...(response.data?.reason ? { reason: response.data.reason } : {}) });
}
process.exitCode = failed ? 1 : 0;
