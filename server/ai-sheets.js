// A bound Apps Script owns the Google Sheet. Its secret and URL never reach Vite.
export function createSheetStore(env = process.env, fetcher = fetch) {
  const configured = Boolean(env.AI_SHEETS_URL && env.AI_SHEETS_SECRET);
  let cached = null, until = 0, pending;
  async function call(action, payload = {}) {
    if (!configured) throw Object.assign(Error('Google Sheet is not connected.'), { status: 503 });
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(env.AI_SHEETS_URL)) throw Error('Invalid Apps Script URL.');
    const response = await fetcher(env.AI_SHEETS_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: env.AI_SHEETS_SECRET, action, ...payload }), signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw Object.assign(Error('Google Sheet is unavailable.'), { status: 503 });
    const result = await response.json();
    if (!result.ok) throw Object.assign(Error(result.error || 'Google Sheet request failed.'), { status: result.status || 503 });
    return result;
  }
  async function list(fresh = false) {
    if (!fresh && cached && Date.now() < until) return cached;
    if (!fresh && pending) return pending;
    const request = call('list').then(r => { cached = r.characters; until = Date.now() + 15000; return cached; });
    if (!fresh) pending = request;
    try { return await request; } finally { if (pending === request) pending = null; }
  }
  return {
    configured, call, list,
    async save(character, expectedRevision, actor) {
      const r = await call('save', { character, expectedRevision, actor });
      cached = null; until = 0; return r.character;
    },
    reserve: payload => call('reserve', payload), log: record => call('log', { record }),
  };
}
