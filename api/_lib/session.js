// Admin sessions held in httpOnly cookies (FR-AUTH-02).
//   om_at    Supabase access token (short-lived JWT; refreshed here when it is about to expire)
//   om_rt    Supabase refresh token
//   om_seen  time of the last request, for the idle timeout set in admin settings
import { HttpError, parseCookies, cookie, addCookies } from './http.js';
import { anonClient, userClient } from './supa.js';

const DAY = 24 * 3600;
export const DEFAULT_IDLE_MINUTES = 30;

/** The payload of a JWT, without verifying it. Postgres verifies the signature on every query. */
export function jwtPayload(token) {
  try {
    const part = String(token).split('.')[1];
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch { return null; }
}

export function setSessionCookies(req, res, session) {
  addCookies(res, [
    cookie(req, 'om_at', session.access_token, DAY),
    cookie(req, 'om_rt', session.refresh_token, 7 * DAY),
    cookie(req, 'om_seen', String(Date.now()), 7 * DAY),
  ]);
}

export function clearSessionCookies(req, res) {
  addCookies(res, ['om_at', 'om_rt', 'om_seen'].map(n => cookie(req, n, '', 0)));
}

async function idleMinutes(db) {
  const { data } = await db.from('entries').select('published').eq('kind', 'setting').eq('key', 'admin').maybeSingle();
  const m = Number(data?.published?.idle_minutes);
  return Number.isFinite(m) && m >= 5 && m <= 240 ? m : DEFAULT_IDLE_MINUTES;
}

/**
 * The signed-in user for this request, or an HttpError(401).
 * Refreshes the access token when it expires within a minute, enforces the idle timeout,
 * and loads the profile through row-level security (which also proves the token is genuine).
 * opts.allowAal1: accept a session that has not finished MFA yet (only the MFA routes do this).
 */
export async function requireSession(req, res, opts = {}) {
  const c = parseCookies(req);
  let at = c.om_at, rt = c.om_rt;
  if (!at || !rt) throw new HttpError(401, 'Please sign in.');

  let claims = jwtPayload(at);
  if (!claims || !claims.exp || claims.exp * 1000 < Date.now() + 60 * 1000) {
    const { data, error } = await anonClient().auth.refreshSession({ refresh_token: rt });
    if (error || !data?.session) { clearSessionCookies(req, res); throw new HttpError(401, 'Your session has ended. Please sign in again.'); }
    at = data.session.access_token; rt = data.session.refresh_token;
    claims = jwtPayload(at);
    setSessionCookies(req, res, data.session);
  }

  const db = userClient(at);
  const { data: profile, error } = await db.from('profiles').select('id, email, display_name, role, active').eq('id', claims.sub).maybeSingle();
  if (error) { clearSessionCookies(req, res); throw new HttpError(401, 'Your session is not valid. Please sign in again.'); }
  if (!profile || !profile.active) { clearSessionCookies(req, res); throw new HttpError(403, 'This account is not an active staff account.'); }

  const aal = claims.aal || 'aal1';
  const idle = await idleMinutes(db);
  const seen = Number(c.om_seen || 0);
  if (seen && Date.now() - seen > idle * 60 * 1000) {
    // revoke this device's refresh token, then drop the cookies
    try { const s = anonClient(); await s.auth.setSession({ access_token: at, refresh_token: rt }); await s.auth.signOut({ scope: 'local' }); } catch { /* already gone */ }
    clearSessionCookies(req, res);
    throw new HttpError(401, `Signed out after ${idle} minutes without activity. Please sign in again.`, { reason: 'idle' });
  }
  addCookies(res, [cookie(req, 'om_seen', String(Date.now()), 7 * DAY)]);

  if (!opts.allowAal1 && profile.role === 'super_admin' && aal !== 'aal2') {
    throw new HttpError(401, 'Super Admins must finish multi-factor sign-in.', { reason: 'mfa' });
  }
  return { db, at, rt, claims, aal, profile, idle };
}

export const isSuper = s => s.profile.role === 'super_admin' && s.aal === 'aal2';
export const canPublish = s => s.profile.role === 'editor' || isSuper(s);

export function requireRole(s, ...roles) {
  if (!roles.includes(s.profile.role)) throw new HttpError(403, 'Your role does not allow this.');
}
