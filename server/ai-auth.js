import { PUBLIC_SUPABASE_PROJECT } from '../src/backend/project.js';

export function createAuth(env = process.env, fetcher = fetch) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL || PUBLIC_SUPABASE_PROJECT.url;
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || PUBLIC_SUPABASE_PROJECT.publishableKey;
  const headers = token => ({ apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
  async function user(req) {
    const token = /^Bearer (\S+)$/.exec(req.headers?.authorization || '')?.[1];
    if (!token || token.length > 8192) return null;
    const r = await fetcher(`${url}/auth/v1/user`, { headers: headers(token), signal: AbortSignal.timeout(5000) });
    if (!r.ok) return null;
    const u = await r.json();
    return u.id ? { id: u.id, token } : null;
  }
  async function admin(req) {
    const u = await user(req);
    if (!u) throw Object.assign(Error('Sign in as an admin.'), { status: 401 });
    const r = await fetcher(`${url}/rest/v1/rpc/is_admin`, {
      method: 'POST', headers: headers(u.token), body: '{}', signal: AbortSignal.timeout(5000),
    });
    if (!r.ok || await r.json() !== true) throw Object.assign(Error('Admin access required.'), { status: 403 });
    return u;
  }
  return { user, admin };
}
