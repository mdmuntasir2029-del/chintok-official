// Supabase clients. Keys come from the environment (Vercel project settings, or .env.local for
// `vercel dev`); they are never sent to the browser.
//   SUPABASE_URL               the project URL
//   SUPABASE_ANON_KEY          public key: every user request runs with it plus the user's own token,
//                              so Postgres row-level security decides what the user may do
//   SUPABASE_SERVICE_ROLE_KEY  server-only key, used for exactly three things: inviting staff,
//                              login rate limiting, and logging failed sign-ins
import { createClient } from '@supabase/supabase-js';
import { HttpError } from './http.js';

const OPTS = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

function env(name) {
  const v = process.env[name];
  if (!v) throw new HttpError(503, 'The admin panel is not connected to its database yet (missing ' + name + ').');
  return v;
}

/** Anonymous client: reads only what the public may read. */
export const anonClient = () => createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), OPTS);

/** A client acting as one signed-in user: every query is checked by row-level security. */
export const userClient = accessToken => createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
  ...OPTS, global: { headers: { Authorization: `Bearer ${accessToken}` } },
});

/** Full-rights client. Use only where noted above. */
export const serviceClient = () => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), OPTS);

/** Turn a Supabase/PostgREST error into an HttpError with a message a person can act on. */
export function dbError(error, fallback = 'The database refused this change.') {
  if (!error) return null;
  const msg = String(error.message || '');
  if (error.code === '42501' || /row-level security|permission denied/i.test(msg)) {
    return new HttpError(403, /permission denied|row-level/i.test(msg) ? 'Your role does not allow this.' : msg);
  }
  if (error.code === '23505') return new HttpError(409, 'Something with this name already exists.');
  if (error.code === '23514') return new HttpError(400, 'Some values are out of range: ' + msg);
  if (error.code === 'PGRST116') return new HttpError(404, 'Not found.');
  return new HttpError(400, msg || fallback);
}
