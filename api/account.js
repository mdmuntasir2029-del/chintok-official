// Learner accounts on the public site: sign up, sign in with a code by email, saved progress, shared sets.
// One Vercel function for every /api/account/... route (vercel.json rewrites /api/account/<route> to
// /api/account?r=<route>). Learners are not staff: they are created here with the service key and marked
// app_metadata.kind = 'learner' (migration 0004), so Supabase's own sign-ups can stay switched off. They are made
// already confirmed for Supabase (a code to an unconfirmed address counts as a sign-up, which is then refused); whether
// the person has proved the address with a code is app_metadata.verified.
//
// Sign-up and sign-in both end with an 8-digit code sent by email (the length is set in Supabase: 8 on chintok-official) (Supabase "Magic Link" email template with
// {{ .Token }}). The code proves the address; only then is a session given, in httpOnly cookies (ol_at, ol_rt).
import { randomBytes } from 'node:crypto';
import { send, readBody, clientIp, parseCookies, cookie, addCookies, HttpError } from './_lib/http.js';
import { anonClient, userClient, serviceClient, dbError } from './_lib/supa.js';
import { jwtPayload } from './_lib/session.js';

const DAY = 24 * 3600, MINUTE = 60 * 1000;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[A-Za-z]{2,24}$/;
const KEY = /^(BdMO|BdPhO)\/[A-Za-z0-9 '+._/()-]{1,200}\.pdf#[A-Za-z]{1,20}#[0-9]{1,3}(#[0-9]{1,2})?$/;
const VIEW = /^[a-z0-9-]{1,200}$/;

const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '').slice(0, max);
function email(v) { const e = clean(v, 254).toLowerCase(); if (!EMAIL.test(e)) throw new HttpError(400, 'Please enter a valid email address.'); return e; }
function password(v) {
  const p = typeof v === 'string' ? v : '';
  if (p.length < 8 || p.length > 128) throw new HttpError(400, 'The password needs at least 8 characters.');
  if (new Set(p).size < 5) throw new HttpError(400, 'The password needs at least 5 different characters.');
  return p;
}

/** state-changing requests: from this site's own pages, with the site's header */
function checkOrigin(req) {
  if (req.method === 'GET') return;
  if (req.headers['x-om-learner'] !== '1') throw new HttpError(403, 'Missing request header.');
  const origin = req.headers.origin;
  if (origin) { let host = ''; try { host = new URL(origin).host; } catch { /* refused below */ } if (host !== req.headers.host) throw new HttpError(403, 'Cross-site request refused.'); }
}

/* ---------------------------------------------------------------- limits (login_attempts, service key only) */
async function limited(kind, email, ip) {
  const svc = serviceClient(), since = new Date(Date.now() - 15 * MINUTE).toISOString(), tag = kind + ':' + email;
  const [a, b] = await Promise.all([
    svc.from('login_attempts').select('id', { count: 'exact', head: true }).eq('email', tag).gte('at', since),
    svc.from('login_attempts').select('id', { count: 'exact', head: true }).eq('ip', ip).like('email', kind + ':%').gte('at', since),
  ]);
  return (a.count || 0) >= 6 || (b.count || 0) >= 30;
}
const note = (kind, email, ip, ok) => serviceClient().from('login_attempts').insert({ email: kind + ':' + email, ip, ok });

/* ---------------------------------------------------------------- sessions */
function setCookies(req, res, s) {
  addCookies(res, [cookie(req, 'ol_at', s.access_token, DAY), cookie(req, 'ol_rt', s.refresh_token, 60 * DAY)]);
}
function clearCookies(req, res) { addCookies(res, ['ol_at', 'ol_rt'].map(n => cookie(req, n, '', 0))); }
// a shared set's id (its link) and its code: six of 32 characters that cannot be mixed up (no 0, O, 1 or I)
const newShareId = () => randomBytes(8).toString('base64').replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 10).padEnd(8, '7');
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newShareCode = () => [...randomBytes(6)].map(x => CODE_CHARS[x & 31]).join('');
const noCodeYet = e => e && (e.code === '42703' || e.code === 'PGRST204') && /code/.test(e.message || '');   // migration 0010 not run yet

async function requireLearner(req, res) {
  const c = parseCookies(req);
  let at = c.ol_at, rt = c.ol_rt;
  if (!at || !rt) throw new HttpError(401, 'Please sign in.');
  let claims = jwtPayload(at);
  if (!claims || !claims.exp || claims.exp * 1000 < Date.now() + MINUTE) {
    const { data, error } = await anonClient().auth.refreshSession({ refresh_token: rt });
    if (error || !data?.session) { clearCookies(req, res); throw new HttpError(401, 'Your session has ended. Please sign in again.'); }
    at = data.session.access_token; claims = jwtPayload(at); setCookies(req, res, data.session);
  }
  if (claims?.app_metadata?.kind !== 'learner') { clearCookies(req, res); throw new HttpError(403, 'This is not a learner account.'); }
  return { db: userClient(at), id: claims.sub, at, rt, claims };
}
// a code lasts 15 minutes (owner, 2026-12-19). Supabase's own limit is "Email OTP Expiration" (set it to 900 seconds,
// README section 16); each send is noted here too, and verify refuses a code whose last send is older than that
const CODE_LIFE = 15 * MINUTE;
async function sendCode(addr, ip) {
  const { error } = await anonClient().auth.signInWithOtp({ email: addr, options: { shouldCreateUser: false } });
  if (error) {
    if (/rate|seconds|too many/i.test(error.message || '')) throw new HttpError(429, 'A code was sent a moment ago. Please wait a minute before asking for another.');
    console.error(error); throw new HttpError(502, 'The code could not be emailed just now. Please try again in a few minutes.');
  }
  await note('sent', addr, ip, true);
}
async function codeFresh(addr) {
  const { data } = await serviceClient().from('login_attempts').select('at').eq('email', 'sent:' + addr).order('at', { ascending: false }).limit(1);
  return !!(data && data[0] && Date.now() - new Date(data[0].at).getTime() <= CODE_LIFE);
}
async function findUser(addr) {
  // the admin API lists users page by page; learners are few enough for this to stay cheap
  const svc = serviceClient();
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await svc.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw dbError(error);
    const u = data.users.find(x => (x.email || '').toLowerCase() === addr);
    if (u) return u;
    if (data.users.length < 200) return null;
  }
  return null;
}
// a staff member's own learner account (made by api/admin.js, 'POST learner/open') shows their staff address
const profileOf = c => ({ name: c?.user_metadata?.name || '', email: c?.user_metadata?.shown_email || c?.email || '', country: c?.user_metadata?.country || '', city: c?.user_metadata?.city || '',
  ...(c?.app_metadata?.staff_of ? { staff: true } : {}) });
const STAFF_HINT = 'This is a staff account. To use the site as a learner, sign in at /admin/ and choose "View as learner".';

/* ---------------------------------------------------------------- routes */
const routes = {
  'POST signup': async (req, res) => {
    const b = await readBody(req, 8 * 1024), ip = clientIp(req);
    const name = clean(b.name, 80); if (!name) throw new HttpError(400, 'Please enter your name.');
    const addr = email(b.email), pw = password(b.password);
    const country = clean(b.country, 60), city = clean(b.city, 80);
    if (await limited('signup', addr, ip)) throw new HttpError(429, 'Too many tries. Please wait 15 minutes.');
    await note('signup', addr, ip, true);
    const svc = serviceClient();
    // Supabase counts a code sent to an unconfirmed address as a new sign-up, which is refused while its own
    // sign-ups are switched off. So the address is marked confirmed for Supabase here, and whether the person
    // has proved it with a code is kept in app_metadata.verified (set in 'POST verify').
    const { error } = await svc.auth.admin.createUser({ email: addr, password: pw, email_confirm: true,
      app_metadata: { kind: 'learner', verified: false }, user_metadata: { name, country, city } });
    if (error) {
      const old = /already|registered|exists/i.test(error.message || '') ? await findUser(addr) : null;
      if (!old) { console.error(error); throw new HttpError(400, 'The account could not be made. Please check the details.'); }
      const unproved = old.app_metadata?.verified === false || !old.email_confirmed_at;
      if (old.app_metadata?.kind !== 'learner' || !unproved) throw new HttpError(409, 'An account with this email already exists. Sign in instead.');
      // a sign-up that never got its code confirmed: start again with the new details
      const { error: e2 } = await svc.auth.admin.updateUserById(old.id, { password: pw, email_confirm: true,
        app_metadata: { kind: 'learner', verified: false }, user_metadata: { name, country, city } });
      if (e2) throw dbError(e2);
    }
    await sendCode(addr, ip);
    send(res, 200, { next: 'code', email: addr });
  },
  'POST signin': async (req, res) => {
    const b = await readBody(req, 4 * 1024), ip = clientIp(req), addr = email(b.email);
    const pw = typeof b.password === 'string' ? b.password : '';
    if (await limited('signin', addr, ip)) throw new HttpError(429, 'Too many tries. Please wait 15 minutes.');
    const c = anonClient();
    const { data, error } = await c.auth.signInWithPassword({ email: addr, password: pw });
    if (error) {
      await note('signin', addr, ip, false);
      if (/not confirmed/i.test(error.message || '')) { await sendCode(addr, ip); return send(res, 200, { next: 'code', email: addr }); }
      if (/banned/i.test(error.message || '')) throw new HttpError(403, 'This account is blocked. If you think this is a mistake, write to us from Settings and help.');
      throw new HttpError(401, 'The email or password is not right.');
    }
    const kind = jwtPayload(data.session.access_token)?.app_metadata?.kind;
    await c.auth.signOut({ scope: 'local' }).catch(() => {});   // the password step gives no session of its own
    if (kind !== 'learner') throw new HttpError(403, STAFF_HINT);
    await note('signin', addr, ip, true);
    await sendCode(addr, ip);
    send(res, 200, { next: 'code', email: addr });
  },
  'POST resend': async (req, res) => {
    const b = await readBody(req, 2 * 1024), ip = clientIp(req), addr = email(b.email);
    if (await limited('code', addr, ip)) throw new HttpError(429, 'Too many tries. Please wait 15 minutes.');
    await note('code', addr, ip, true);
    await sendCode(addr, ip);
    send(res, 200, { ok: true });
  },
  'POST verify': async (req, res) => {
    const b = await readBody(req, 2 * 1024), ip = clientIp(req), addr = email(b.email);
    const code = clean(b.code, 10).replace(/\s/g, '');
    if (!/^[0-9]{6,8}$/.test(code)) throw new HttpError(400, 'Enter the 8-digit code from the email.');
    if (await limited('verify', addr, ip)) throw new HttpError(429, 'Too many wrong codes. Please wait 15 minutes.');
    if (!(await codeFresh(addr))) throw new HttpError(401, 'That code has expired: codes last 15 minutes. Ask for a new one.');
    const { data, error } = await anonClient().auth.verifyOtp({ email: addr, token: code, type: 'email' });
    if (error || !data?.session) { await note('verify', addr, ip, false); throw new HttpError(401, 'That code is not right, or it has expired. Ask for a new one.'); }
    const claims = jwtPayload(data.session.access_token);
    if (claims?.app_metadata?.kind !== 'learner') throw new HttpError(403, STAFF_HINT);
    if (claims.app_metadata.verified === false) {
      // the code proved the address: from now on a new sign-up with it is refused
      const { error: e2 } = await serviceClient().auth.admin.updateUserById(claims.sub, { app_metadata: { kind: 'learner', verified: true } });
      if (e2) throw dbError(e2);
    }
    setCookies(req, res, data.session);
    const { data: row } = await userClient(data.session.access_token).from('learner_data').select('data, updated_at').maybeSingle();
    send(res, 200, { user: profileOf({ ...claims, email: addr }), data: row?.data || null, updated_at: row?.updated_at || null });
  },
  'POST signout': async (req, res) => {
    const c = parseCookies(req);
    if (c.ol_at && c.ol_rt) { try { const s = anonClient(); await s.auth.setSession({ access_token: c.ol_at, refresh_token: c.ol_rt }); await s.auth.signOut({ scope: 'local' }); } catch { /* already gone */ } }
    clearCookies(req, res);
    send(res, 200, { ok: true });
  },
  'GET me': async (req, res) => {
    const s = await requireLearner(req, res);
    const { data: row, error } = await s.db.from('learner_data').select('data, updated_at').maybeSingle();
    if (error) throw dbError(error);
    send(res, 200, { user: profileOf(s.claims), data: row?.data || null, updated_at: row?.updated_at || null });
  },
  'POST data': async (req, res) => {
    const s = await requireLearner(req, res);
    const b = await readBody(req, 640 * 1024);
    if (!b.data || typeof b.data !== 'object' || Array.isArray(b.data)) throw new HttpError(400, 'Nothing to save.');
    const { data, error } = await s.db.from('learner_data').upsert({ user_id: s.id, data: b.data, updated_at: new Date().toISOString() }).select('updated_at').single();
    if (error) throw dbError(error);
    send(res, 200, { updated_at: data.updated_at });
  },
  'POST profile': async (req, res) => {
    const s = await requireLearner(req, res);
    const b = await readBody(req, 4 * 1024);
    const name = clean(b.name, 80); if (!name) throw new HttpError(400, 'Please enter your name.');
    const meta = { name, country: clean(b.country, 60), city: clean(b.city, 80) };
    const { error } = await serviceClient().auth.admin.updateUserById(s.id, { user_metadata: meta });
    if (error) throw dbError(error);
    send(res, 200, { user: { ...profileOf(s.claims), ...meta } });
  },
  'POST delete': async (req, res) => {
    const s = await requireLearner(req, res);
    const { error } = await serviceClient().auth.admin.deleteUser(s.id);   // progress and shared sets go with it (on delete cascade)
    if (error) throw dbError(error);
    clearCookies(req, res);
    send(res, 200, { ok: true });
  },
  /* problem sets and filtered views shared by link or by code (migration 0010): only a learner can make one, and since
     2026-12-24 only a signed-in learner can open one. "New link and code" gives a set a new id and code; the old ones
     stop working. Until migration 0010 has run, sets are shared by link only (no code column yet). */
  'POST share': async (req, res) => {
    const s = await requireLearner(req, res);
    const b = await readBody(req, 32 * 1024);
    const kind = b.kind === 'view' ? 'view' : 'set';
    const row = { id: newShareId(), owner: s.id, title: clean(b.title, 120), kind };
    if (kind === 'set') {
      if (!Array.isArray(b.items) || !b.items.length || b.items.length > 60 || !b.items.every(k => typeof k === 'string' && KEY.test(k))) throw new HttpError(400, 'A set holds 1 to 60 problems.');
      row.items = [...new Set(b.items)];
    } else {
      const v = clean(b.view, 200); if (!VIEW.test(v)) throw new HttpError(400, 'That view cannot be shared.'); row.view = v;
    }
    for (let i = 0; ; i++) {
      const { error } = await s.db.from('shared_sets').insert({ ...row, code: newShareCode() });
      if (!error) break;
      if (noCodeYet(error)) { const r = await s.db.from('shared_sets').insert(row); if (r.error) throw dbError(r.error); return send(res, 200, { id: row.id, code: null }); }
      if (error.code !== '23505' || i >= 4) throw dbError(error);
      row.id = newShareId();                                  // the rare clash of an id or code: draw again
    }
    const { data } = await s.db.from('shared_sets').select('code').eq('id', row.id).single();
    send(res, 200, { id: row.id, code: data ? data.code : null });
  },
  'POST share/refresh': async (req, res) => {
    const s = await requireLearner(req, res);
    const b = await readBody(req, 1024);
    const old = clean(b.id, 16);
    if (!/^[a-z0-9]{8,16}$/.test(old)) throw new HttpError(404, 'No such set.');
    for (let i = 0; ; i++) {
      const id = newShareId();
      let { data, error } = await s.db.from('shared_sets').update({ id, code: newShareCode() }).eq('id', old).select('id, code');
      if (error && noCodeYet(error)) ({ data, error } = await s.db.from('shared_sets').update({ id }).eq('id', old).select('id'));
      if (!error) { if (!data || !data.length) throw new HttpError(404, 'This set is not shared any more, or it is not yours.'); return send(res, 200, { id: data[0].id, code: data[0].code || null }); }
      if (error.code !== '23505' || i >= 4) throw dbError(error);
    }
  },
  'GET shares': async (req, res) => {
    const s = await requireLearner(req, res);
    const { data, error } = await s.db.from('shared_sets').select('id, title, kind, items, view, created_at').order('created_at', { ascending: false }).limit(200);
    if (error) throw dbError(error);
    send(res, 200, { shares: data });
  },
  'POST share/delete': async (req, res) => {
    const s = await requireLearner(req, res);
    const b = await readBody(req, 1024);
    const { error } = await s.db.from('shared_sets').delete().eq('id', clean(b.id, 16));
    if (error) throw dbError(error);
    send(res, 200, { ok: true });
  },
  'GET share': async (req, res) => {
    const s = await requireLearner(req, res);                // a set opens only for a signed-in learner (2026-12-24)
    const id = String(req.query.id || ''), code = String(req.query.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    let r;
    if (code) {
      if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) throw new HttpError(404, 'That code does not look right. A set code has 6 letters and numbers.');
      r = await s.db.rpc('get_shared_set_by_code', { p_code: code });
      if (r.error && r.error.code === 'PGRST202') throw new HttpError(503, 'Set codes are not switched on yet. Please use the link.');
    } else {
      if (!/^[a-z0-9]{8,16}$/.test(id)) throw new HttpError(404, 'No such set.');
      r = await s.db.rpc('get_shared_set', { p_id: id });
    }
    if (r.error) throw dbError(r.error);
    if (!r.data) throw new HttpError(404, code ? 'No set has this code. It may have been changed for a new one, or the set deleted.' : 'This link does not lead to a set any more. It may have been changed for a new one, or the set deleted.');
    send(res, 200, { share: r.data }, { 'Cache-Control': 'private, no-store' });
  },
};

export default async function handler(req, res) {
  try {
    checkOrigin(req);
    const route = String(req.query.r || '').replace(/^\/+|\/+$/g, '');
    const fn = routes[`${req.method} ${route}`];
    if (!fn) throw new HttpError(404, 'No such route.');
    await fn(req, res);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (!(e instanceof HttpError)) console.error(e);
    // 503: the database is not connected yet; the page says accounts are not switched on yet
    send(res, status, { error: status === 503 ? 'Accounts are not switched on yet.' : e instanceof HttpError ? e.message : 'Something went wrong. Please try again.' });
  }
}
