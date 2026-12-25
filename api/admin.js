// The admin panel's API: one Vercel function for every /api/admin/... route (vercel.json rewrites
// /api/admin/<route> to /api/admin?r=<route>), which keeps the project well under the Hobby plan's
// function limit. Every route checks its role here AND runs with the user's own token, so Postgres
// row-level security and the guard triggers (supabase/migrations) have the final say.
import { readFileSync } from 'node:fs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { send, readBody, checkCsrf, clientIp, siteOrigin, cookie, addCookies, HttpError } from './_lib/http.js';
import { anonClient, userClient, serviceClient, dbError } from './_lib/supa.js';
import { requireSession, setSessionCookies, clearSessionCookies, isSuper, canPublish, requireRole, jwtPayload } from './_lib/session.js';
import * as V from './_lib/validate.js';
import { postDraft, postSlug } from './_lib/html.js';

const MINUTE = 60 * 1000;
// a media file's public address (the bucket is public; its listing is not)
const mediaUrl = path => String(process.env.SUPABASE_URL || '').replace(/\/+$/, '') + '/storage/v1/object/public/media/' + path.split('/').map(encodeURIComponent).join('/');
const staffHint = (req, on) => {
  // a marker the public site reads to know it should ask for staff notes; it holds no secret
  const parts = [`om_staff=${on ? '1' : ''}`, 'Path=/', 'SameSite=Lax', `Max-Age=${on ? 7 * 24 * 3600 : 0}`];
  if (!/^(localhost|127\.0\.0\.1)/.test(String(req.headers.host))) parts.push('Secure');
  return parts.join('; ');
};

/* ------------------------------------------------------------------ the staff member's own learner account */
// Every staff member can use the public site as a normal learner (owner, 2026-12-20). Not with the staff login
// itself: an emailed code (how learners sign in) would then open a staff account without its password and
// two-step sign-in. Each staff member gets a separate learner account instead, made here on first use:
// app_metadata.kind = 'learner' (no staff profile, never staff_ok(); migration 0004) and staff_of = their id
// (left out of the Stats screen; migration 0006). The staff session is the proof: no code is emailed, and the
// account is signed in with a new random password each time, which nobody ever sees.
const companionEmail = id => `staff-${id}@learner.chintok.invalid`;
function companionId(staffId) {
  // a fixed id per staff member, so the account is found in one call
  const h = createHash('sha256').update('chintok-staff-learner:' + staffId).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${'89ab'[parseInt(h[16], 16) % 4]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
async function findByEmail(svc, addr) {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await svc.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw dbError(error);
    const u = data.users.find(x => (x.email || '').toLowerCase() === addr);
    if (u || data.users.length < 200) return u || null;
  }
  return null;
}
async function companionSession(profile) {
  const svc = serviceClient(), addr = companionEmail(profile.id), pw = randomBytes(24).toString('base64url');
  const app = { kind: 'learner', verified: true, staff_of: profile.id };
  let id = companionId(profile.id);
  const { data: got } = await svc.auth.admin.getUserById(id);
  if (got?.user) {
    if (got.user.app_metadata?.staff_of !== profile.id) throw new HttpError(409, 'The learner account could not be opened.');
  } else {
    const { data: made, error } = await svc.auth.admin.createUser({ id, email: addr, password: pw, email_confirm: true, app_metadata: app,
      user_metadata: { name: profile.display_name || profile.email.split('@')[0], shown_email: profile.email } });
    if (error) {
      // made before under another id (or this Supabase ignores a chosen id): find it by its address
      const old = /already|registered|exists/i.test(error.message || '') ? await findByEmail(svc, addr) : null;
      if (!old || old.app_metadata?.staff_of !== profile.id) throw dbError(error, 'The learner account could not be made.');
      id = old.id;
    } else id = made.user.id;
  }
  const { error: e2 } = await svc.auth.admin.updateUserById(id, { password: pw, app_metadata: app });
  if (e2) throw dbError(e2);
  const { data, error: e3 } = await anonClient().auth.signInWithPassword({ email: addr, password: pw });
  if (e3 || !data?.session) throw dbError(e3 || {}, 'The learner account could not be opened.');
  return data.session;
}

/* ------------------------------------------------------------------ account controls (Super Admin) */
// A Super Admin can ban (1, 7 or 30 days), disable (until turned back on), unban and set the password of any account,
// staff or learner, except their own (owner, 2026-12-20). Bans use Supabase's own ban, so a banned person cannot sign
// in or renew a session; every action also ends their sessions (end_user_sessions(), migration 0007) and is logged.
const BAN_FOREVER = '876000h';   // a hundred years: "disabled" until a Super Admin turns it back on
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function accountOf(u) {
  const am = u.app_metadata || {}, um = u.user_metadata || {};
  const until = u.banned_until && new Date(u.banned_until).getTime() > Date.now() ? u.banned_until : null;
  return { id: u.id, email: (am.staff_of && um.shown_email) || u.email || '', name: um.name || '',
    kind: am.kind === 'learner' ? 'learner' : 'staff', staff_of: am.staff_of || null,
    confirmed: am.verified !== false && !!u.email_confirmed_at, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at || null,
    blocked: until ? (am.blocked === 'banned' ? 'banned' : 'disabled') : null, banned_until: until };
}
async function allAuthUsers(svc) {
  const out = [];
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await svc.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw dbError(error);
    out.push(...data.users);
    if (data.users.length < 200) break;
  }
  return out;
}
async function endSessions(svc, id) {
  const { data, error } = await svc.rpc('end_user_sessions', { p_user: id });
  if (error) { console.error(error); return null; }   // before migration 0007 runs: the ban still stops new sessions
  return data;
}
async function targetAccount(s, id) {
  if (!isSuper(s)) throw new HttpError(403, 'Only a Super Admin who has finished two-step sign-in can do this.');
  id = String(id || '');
  if (!UUID.test(id)) throw new HttpError(400, 'Unknown account.');
  if (id === s.profile.id) throw new HttpError(400, 'Not on your own account: change your password on the Account screen.');
  const svc = serviceClient();
  const { data, error } = await svc.auth.admin.getUserById(id);
  if (error || !data?.user) throw new HttpError(404, 'That account no longer exists.');
  return { svc, u: data.user };
}
const logAccount = (s, action, u, summary) => serviceClient().from('audit_log').insert({ actor_id: s.profile.id, actor_email: s.profile.email,
  action, entity: 'auth', entity_id: u.id, summary: (accountOf(u).email + (summary ? ' (' + summary + ')' : '')).slice(0, 300) }).then(() => {}, () => {});

/* ------------------------------------------------------------------ sign-in */
async function rateLimited(email, ip) {
  const svc = serviceClient(), since = new Date(Date.now() - 15 * MINUTE).toISOString();
  const [byEmail, byIp] = await Promise.all([
    svc.from('login_attempts').select('id', { count: 'exact', head: true }).eq('email', email).eq('ok', false).gte('at', since),
    svc.from('login_attempts').select('id', { count: 'exact', head: true }).eq('ip', ip).eq('ok', false).gte('at', since),
  ]);
  return (byEmail.count || 0) >= 5 || (byIp.count || 0) >= 20;
}
async function recordAttempt(email, ip, ok) {
  const svc = serviceClient();
  await svc.from('login_attempts').insert({ email, ip, ok });
  if (!ok) await svc.from('audit_log').insert({ action: 'login_failed', entity: 'auth', summary: email });
}

/** After a password or MFA step: what the user still has to do, or that they are in. */
async function nextStep(session) {
  const db = userClient(session.access_token);
  const claims = jwtPayload(session.access_token) || {};
  const { data: profile } = await db.from('profiles').select('id, email, display_name, role, active').eq('id', claims.sub).maybeSingle();
  if (!profile || !profile.active) return { blocked: true };
  const c = anonClient();
  await c.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  const { data: f } = await c.auth.mfa.listFactors();
  const verified = (f?.totp || []).filter(x => x.status === 'verified');
  if ((claims.aal || 'aal1') !== 'aal2') {
    if (verified.length) return { profile, mfa: 'verify', factorId: verified[0].id };
    if (profile.role === 'super_admin') return { profile, mfa: 'enroll' };
  }
  return { profile, mfa: null, hasMfa: verified.length > 0 };
}

// both come from one database read, and jsonb keeps its keys in a fixed order, so the text compares fairly
const sameData = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// a schedule whose time has come becomes the published version (migration 0011). Never fails a request:
// before 0011 has run the function is missing and the public site still shows the right version.
async function settle(s) {
  const { error } = await s.db.rpc('settle_scheduled');
  if (error && !/settle_scheduled|schema cache|does not exist|PGRST202/i.test((error.message || '') + (error.code || ''))) console.error('settle_scheduled', error);
}

const routes = {
  'POST auth/login': async (req, res) => {
    const b = await readBody(req);
    const email = V.email(b.email, 'Email', { required: true });
    const password = typeof b.password === 'string' ? b.password : '';
    if (!password) throw new HttpError(400, 'Password: required.');
    const ip = clientIp(req);
    if (await rateLimited(email, ip)) throw new HttpError(429, 'Too many failed sign-ins. Wait 15 minutes and try again.');
    const { data, error } = await anonClient().auth.signInWithPassword({ email, password });
    if (error || !data?.session) {
      await recordAttempt(email, ip, false);
      if (/banned/i.test(error?.message || '')) throw new HttpError(403, 'This account is blocked. Ask a Super Admin.');
      throw new HttpError(401, 'Email or password is not right.');
    }
    const step = await nextStep(data.session);
    if (step.blocked) { await recordAttempt(email, ip, false); throw new HttpError(403, 'This account is not an active staff account. Ask a Super Admin to activate it.'); }
    await recordAttempt(email, ip, true);
    setSessionCookies(req, res, data.session);
    if (!step.mfa) { await userClient(data.session.access_token).rpc('log_event', { p_action: 'login' }); addCookies(res, [staffHint(req, true)]); }
    send(res, 200, { profile: step.profile, mfa: step.mfa, factorId: step.factorId || null });
  },

  'POST auth/mfa/enroll': async (req, res) => {
    const s = await requireSession(req, res, { allowAal1: true });
    const c = anonClient();
    await c.auth.setSession({ access_token: s.at, refresh_token: s.rt });
    // drop half-finished enrolments so a retry starts clean
    const { data: f } = await c.auth.mfa.listFactors();
    for (const x of (f?.all || []).filter(x => x.status === 'unverified')) await c.auth.mfa.unenroll({ factorId: x.id });
    const { data, error } = await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator app ' + new Date().toISOString().slice(0, 10) });
    if (error) throw new HttpError(400, error.message);
    send(res, 200, { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  },

  'POST auth/mfa/verify': async (req, res) => {
    const s = await requireSession(req, res, { allowAal1: true });
    const b = await readBody(req);
    const code = String(b.code || '').replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) throw new HttpError(400, 'Enter the 6-digit code from your authenticator app.');
    if (typeof b.factorId !== 'string') throw new HttpError(400, 'Missing factor.');
    const c = anonClient();
    await c.auth.setSession({ access_token: s.at, refresh_token: s.rt });
    const { data, error } = await c.auth.mfa.challengeAndVerify({ factorId: b.factorId, code });
    if (error || !data) throw new HttpError(401, 'That code is not right, or it has expired. Try the current one.');
    const { data: sess } = await c.auth.getSession();
    if (!sess?.session) throw new HttpError(500, 'Could not finish signing in.');
    setSessionCookies(req, res, sess.session);
    const db = userClient(sess.session.access_token);
    await db.rpc('log_event', { p_action: b.enrolling ? 'mfa_enrolled' : 'mfa_verified' });
    await db.rpc('log_event', { p_action: 'login' });
    addCookies(res, [staffHint(req, true)]);
    send(res, 200, { ok: true });
  },

  'POST auth/logout': async (req, res) => {
    const b = await readBody(req);
    try {
      const s = await requireSession(req, res, { allowAal1: true });
      await s.db.rpc('log_event', { p_action: b.everywhere ? 'logout_all' : 'logout' });
      const c = anonClient();
      await c.auth.setSession({ access_token: s.at, refresh_token: s.rt });
      // "everywhere" revokes every refresh token of this user, so all devices are signed out
      await c.auth.signOut({ scope: b.everywhere ? 'global' : 'local' });
    } catch { /* already signed out */ }
    clearSessionCookies(req, res);
    addCookies(res, [staffHint(req, false)]);
    send(res, 200, { ok: true });
  },

  // an invite or password-reset email link lands on /admin with tokens in the address; this turns them into cookies
  'POST auth/adopt': async (req, res) => {
    const b = await readBody(req);
    if (typeof b.access_token !== 'string' || typeof b.refresh_token !== 'string') throw new HttpError(400, 'The link is incomplete. Ask for a new one.');
    const { data, error } = await anonClient().auth.getUser(b.access_token);
    if (error || !data?.user) throw new HttpError(401, 'This link has expired. Ask for a new one.');
    setSessionCookies(req, res, { access_token: b.access_token, refresh_token: b.refresh_token });
    send(res, 200, { ok: true, email: data.user.email });
  },

  'POST auth/password': async (req, res) => {
    const s = await requireSession(req, res, { allowAal1: true });
    const b = await readBody(req);
    const pw = typeof b.password === 'string' ? b.password : '';
    if (pw.length < 12) throw new HttpError(400, 'Password: at least 12 characters.');
    const c = anonClient();
    await c.auth.setSession({ access_token: s.at, refresh_token: s.rt });
    const { error } = await c.auth.updateUser({ password: pw });
    if (error) throw new HttpError(400, error.message);
    send(res, 200, { ok: true });
  },

  'POST auth/forgot': async (req, res) => {
    const b = await readBody(req);
    const email = V.email(b.email, 'Email', { required: true });
    await anonClient().auth.resetPasswordForEmail(email, { redirectTo: siteOrigin(req) + '/admin/' });
    // same answer whether or not the address exists, so the form cannot be used to find staff emails
    send(res, 200, { ok: true });
  },

  'GET auth/me': async (req, res) => {
    const s = await requireSession(req, res, { allowAal1: true });
    send(res, 200, { profile: s.profile, aal: s.aal, idle_minutes: s.idle, mfa_needed: s.profile.role === 'super_admin' && s.aal !== 'aal2' });
  },

  /* ---------------------------------------------------------------- dashboard */
  // the Stats screen: learners, staff, reports, sent papers and visits (migration 0005, admin_stats())
  'GET stats': async (req, res) => {
    const s = await requireSession(req, res);
    const { data, error } = await s.db.rpc('admin_stats');
    if (error) {
      if (/admin_stats|schema cache|does not exist/i.test(error.message || '')) throw new HttpError(503, 'Stats are not switched on yet: run supabase/migrations/0005_stats.sql in the Supabase SQL editor.');
      throw dbError(error);
    }
    send(res, 200, data);
  },
  'GET dashboard': async (req, res) => {
    const s = await requireSession(req, res);
    await settle(s);
    const { data: rows, error } = await s.db.from('entries').select('kind, status, published, updated_at, scheduled_at, author_id');
    if (error) throw dbError(error);
    const count = f => rows.filter(f).length;
    const { data: activity } = await s.db.from('audit_log').select('id, at, actor_email, action, entity, summary').order('id', { ascending: false }).limit(15);
    const { data: mine } = await s.db.from('entries').select('id, kind, key, status, updated_at').eq('author_id', s.profile.id).neq('status', 'published').order('updated_at', { ascending: false }).limit(5);
    send(res, 200, {
      counts: { published: count(r => r.published !== null), drafts: count(r => r.status === 'draft' || r.status === 'in_review'),
        in_review: count(r => r.status === 'in_review'), scheduled: count(r => r.status === 'scheduled') },
      activity: activity || [], recent: mine || [],
    });
  },

  /* ---------------------------------------------------------------- entries */
  'GET entries': async (req, res) => {
    const s = await requireSession(req, res);
    await settle(s);
    const kind = String(req.query.kind || '');
    let q = s.db.from('entries').select('id, kind, key, draft, published, scheduled, scheduled_at, status, visible, show_from, show_until, sort_index, parent_id, author_id, updated_at, published_at');
    if (kind) q = q.eq('kind', kind);
    const { data, error } = await q.order('sort_index').order('created_at');
    if (error) throw dbError(error);
    send(res, 200, { entries: data });
  },

  // page sections: the fixed list (validate.js SECTIONS) with each one's entry, if it has one yet
  'GET sections': async (req, res) => {
    const s = await requireSession(req, res);
    await settle(s);
    const { data, error } = await s.db.from('entries').select('id, kind, key, draft, published, scheduled, scheduled_at, status, visible, show_from, show_until, updated_at, published_at').eq('kind', 'section');
    if (error) throw dbError(error);
    send(res, 200, { catalogue: V.SECTIONS, entries: data, now: new Date().toISOString() });
  },

  // everything waiting to go live, soonest first (the Scheduled screen)
  'GET scheduled': async (req, res) => {
    const s = await requireSession(req, res);
    await settle(s);
    const { data, error } = await s.db.from('entries').select('id, kind, key, draft, scheduled, scheduled_at, published, author_id, updated_at')
      .eq('status', 'scheduled').order('scheduled_at');
    if (error) throw dbError(error);
    send(res, 200, { entries: data, now: new Date().toISOString() });
  },

  'GET entry': async (req, res) => {
    const s = await requireSession(req, res);
    await settle(s);
    const id = String(req.query.id || '');
    const { data, error } = await s.db.from('entries').select('*').eq('id', id).single();
    if (error) throw dbError(error);
    const { data: revs } = await s.db.from('revisions').select('id, draft, status, author_id, created_at').eq('entry_id', id).order('id', { ascending: false });
    send(res, 200, { entry: data, revisions: revs || [] });
  },

  // save a draft (create or update); validation depends on the kind
  'POST entry/save': async (req, res) => {
    const s = await requireSession(req, res);
    const b = await readBody(req);
    const kind = b.kind;
    let key = b.key, draft;
    if (kind === 'setting') {
      if (b.key === 'site') draft = V.siteSettings(b.draft);
      else if (b.key === 'admin') { if (!isSuper(s)) throw new HttpError(403, 'Only a Super Admin can change admin panel settings.'); draft = V.adminSettings(b.draft); }
      else throw new HttpError(400, 'Unknown setting.');
      // editors keep whatever scripts are already saved; only Super Admins send new ones
      if (b.key === 'site' && !isSuper(s)) {
        const { data: cur } = await s.db.from('entries').select('draft').eq('kind', 'setting').eq('key', 'site').maybeSingle();
        if (cur?.draft?.scripts) draft.scripts = cur.draft.scripts; else delete draft.scripts;
      }
    } else if (kind === 'menu_item') {
      draft = V.menuItem(b.draft);
      if (draft.target.type === 'external' && !b.skipLinkCheck) {
        const [chk] = await V.checkLinks([draft.target.url]);
        if (!chk.ok) throw new HttpError(422, `The link does not work: ${chk.note}. Fix the address, or save with "Save anyway".`, { linkCheck: chk });
      }
      key = typeof key === 'string' && /^[a-z0-9-]{1,60}$/.test(key) ? key : 'm-' + Math.random().toString(36).slice(2, 10);
    } else if (kind === 'section') {
      if (!canPublish(s)) throw new HttpError(403, 'Only Editors and Super Admins can change page sections.');
      draft = V.sectionDraft(key, b.draft);
    } else if (kind === 'problem_fix' || kind === 'paper_fix') {
      key = V.fixKey(kind, key);
      draft = kind === 'paper_fix' ? V.paperFix(b.draft) : V.problemFix(b.draft);
    } else if (kind === 'post') {
      draft = postDraft(b.draft);
      key = postSlug(key);
      // the address must be free; on an existing post it may stay its own
      const { data: same } = await s.db.from('entries').select('id').eq('kind', 'post').eq('key', key).maybeSingle();
      if (same && same.id !== b.id) throw new HttpError(409, `Address: another post already uses "${key}". Choose a different one.`);
    } else {
      throw new HttpError(400, 'This kind of content arrives in a later milestone.');
    }
    const row = { kind, key, draft, sort_index: V.int(b.sort_index, 'Order', { min: 0, max: 100000 }) };
    if (kind === 'menu_item') {
      row.parent_id = b.parent_id || null;
      if (row.parent_id) {
        const { data: parent } = await s.db.from('entries').select('id, parent_id, draft').eq('id', row.parent_id).single();
        if (!parent || parent.parent_id) throw new HttpError(400, 'Sub-items can go only one level deep.');
        if (parent.draft.group !== draft.group) throw new HttpError(400, 'A sub-item must be in the same menu as its parent.');
        if (b.id && b.id === row.parent_id) throw new HttpError(400, 'A link cannot be its own parent.');
      }
    }
    let result;
    if (b.id) {
      const { data: cur, error: e1 } = await s.db.from('entries').select('status, published').eq('id', b.id).single();
      if (e1) throw dbError(e1);
      // a change to something published becomes a pending draft; the live version stays until published.
      // A schedule stays: it goes live with the version that was scheduled, and later changes wait in the draft.
      row.status = cur.status === 'in_review' || cur.status === 'scheduled' ? cur.status : 'draft';
      const { data, error } = await s.db.from('entries').update(row).eq('id', b.id).select().single();
      if (error) throw dbError(error); result = data;
    } else {
      const { data, error } = await s.db.from('entries').insert(row).select().single();
      if (error) throw dbError(error); result = data;
    }
    send(res, 200, { entry: result });
  },

  // workflow actions on one entry
  'POST entry/action': async (req, res) => {
    const s = await requireSession(req, res);
    const b = await readBody(req);
    const { data: e, error: e1 } = await s.db.from('entries').select('*').eq('id', String(b.id || '')).single();
    if (e1) throw dbError(e1);
    const editorOnly = () => { if (!canPublish(s)) throw new HttpError(403, 'Only Editors and Super Admins can do this.'); };
    let patch;
    switch (b.action) {
      case 'submit': patch = { status: 'in_review' }; break;
      case 'back_to_draft': patch = { status: 'draft' }; break;
      case 'publish': editorOnly(); patch = { published: e.draft, status: 'published', scheduled: null, scheduled_at: null }; break;
      case 'unpublish': editorOnly(); patch = { published: null, status: 'draft', scheduled: null, scheduled_at: null }; break;
      case 'schedule': {
        editorOnly();
        const at = V.isoTime(b.scheduled_at, 'Publish at', { required: true });
        if (new Date(at) <= new Date()) throw new HttpError(400, 'Publish at: choose a time in the future.');
        patch = { scheduled: e.draft, scheduled_at: at, status: 'scheduled' }; break;
      }
      case 'reschedule': {
        editorOnly();
        if (e.status !== 'scheduled') throw new HttpError(400, 'This is not scheduled any more: it may have gone live already.');
        const at = V.isoTime(b.scheduled_at, 'Publish at', { required: true });
        if (new Date(at) <= new Date()) throw new HttpError(400, 'Publish at: choose a time in the future.');
        patch = { scheduled_at: at }; break;
      }
      case 'cancel_schedule':
        editorOnly();
        if (e.status !== 'scheduled') throw new HttpError(400, 'This is not scheduled any more: it may have gone live already.');
        patch = { scheduled: null, scheduled_at: null, status: e.published && sameData(e.draft, e.published) ? 'published' : 'draft' }; break;
      case 'visibility': {
        editorOnly();
        if (e.kind === 'section' && V.SECTIONS.find(x => x.key === e.key)?.fixed) throw new HttpError(400, 'This part of the page cannot be hidden: change its wording instead.');
        const show_from = V.isoTime(b.show_from, 'Show from'), show_until = V.isoTime(b.show_until, 'Hide after');
        if (show_from && show_until && new Date(show_until) <= new Date(show_from)) throw new HttpError(400, 'Hide after must be later than Show from.');
        patch = { visible: V.bool(b.visible), show_from, show_until }; break;
      }
      case 'restore': {
        const { data: rev, error } = await s.db.from('revisions').select('draft').eq('id', V.int(b.revision_id, 'Revision', { min: 1 })).eq('entry_id', e.id).single();
        if (error) throw dbError(error);
        patch = { draft: rev.draft, status: e.status === 'scheduled' ? 'scheduled' : 'draft' }; break;
      }
      case 'move': patch = { sort_index: V.int(b.sort_index, 'Order', { min: 0, max: 100000 }) }; break;
      case 'delete': {
        const { error } = await s.db.from('entries').delete().eq('id', e.id);
        if (error) throw dbError(error);
        return send(res, 200, { deleted: true });
      }
      default: throw new HttpError(400, 'Unknown action.');
    }
    const { data, error } = await s.db.from('entries').update(patch).eq('id', e.id).select().single();
    if (error) throw dbError(error);
    send(res, 200, { entry: data });
  },

  'POST links/check': async (req, res) => {
    await requireSession(req, res);
    const b = await readBody(req);
    const urls = (Array.isArray(b.urls) ? b.urls : []).filter(u => typeof u === 'string').slice(0, 40);
    send(res, 200, { results: await V.checkLinks(urls) });
  },

  /* ---------------------------------------------------------------- users (Super Admin) */
  'GET users': async (req, res) => {
    const s = await requireSession(req, res); requireRole(s, 'super_admin');
    const { data, error } = await s.db.from('profiles').select('id, email, display_name, role, active, created_at').order('created_at');
    if (error) throw dbError(error);
    // each account's sign-in state (banned, disabled, last sign-in) comes from Supabase's auth users
    let auth = {};
    if (isSuper(s)) { try { for (const u of await allAuthUsers(serviceClient())) auth[u.id] = accountOf(u); } catch (e) { console.error(e); } }
    send(res, 200, { users: data.map(p => ({ ...p, blocked: auth[p.id]?.blocked || null, banned_until: auth[p.id]?.banned_until || null, last_sign_in_at: auth[p.id]?.last_sign_in_at || null })) });
  },

  // every learner account, newest first; ?q= finds by email or name. The 200 newest that match are sent.
  'GET learners': async (req, res) => {
    const s = await requireSession(req, res);
    if (!isSuper(s)) throw new HttpError(403, 'Only a Super Admin who has finished two-step sign-in can see learner accounts.');
    const q = String(req.query.q || '').trim().toLowerCase().slice(0, 100);
    const all = (await allAuthUsers(serviceClient())).filter(u => u.app_metadata?.kind === 'learner').map(accountOf)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const hits = q ? all.filter(a => a.email.toLowerCase().includes(q) || a.name.toLowerCase().includes(q)) : all;
    send(res, 200, { learners: hits.slice(0, 200), matched: hits.length, total: all.length }, { 'Cache-Control': 'private, no-store' });
  },

  'POST accounts/block': async (req, res) => {
    const s = await requireSession(req, res);
    const b = await readBody(req);
    const { svc, u } = await targetAccount(s, b.id);
    const action = String(b.action || '');
    const days = [1, 7, 30].includes(Number(b.days)) ? Number(b.days) : null;
    let ban, mark, summary = '';
    if (action === 'ban') { if (!days) throw new HttpError(400, 'Choose 1, 7 or 30 days.'); ban = days * 24 + 'h'; mark = 'banned'; summary = 'for ' + days + (days === 1 ? ' day' : ' days'); }
    else if (action === 'disable') { ban = BAN_FOREVER; mark = 'disabled'; }
    else if (action === 'unban') { ban = 'none'; mark = null; }
    else throw new HttpError(400, 'Unknown action.');
    // the whole app_metadata is sent back, so the learner mark and the rest are kept whatever Supabase does with it
    const { data, error } = await svc.auth.admin.updateUserById(u.id, { ban_duration: ban, app_metadata: { ...(u.app_metadata || {}), blocked: mark } });
    if (error) throw dbError(error);
    const ended = mark ? await endSessions(svc, u.id) : 0;
    await logAccount(s, 'account_' + (action === 'unban' ? 'unban' : action), u, summary);
    send(res, 200, { account: accountOf(data.user), sessions_ended: ended !== null });
  },

  'POST accounts/password': async (req, res) => {
    const s = await requireSession(req, res);
    const b = await readBody(req, 4 * 1024);
    const { svc, u } = await targetAccount(s, b.id);
    const pw = typeof b.password === 'string' ? b.password : '';
    if (pw.length < 8 || pw.length > 128) throw new HttpError(400, 'The password needs at least 8 characters.');
    if (new Set(pw).size < 5) throw new HttpError(400, 'The password needs at least 5 different characters.');
    const { error } = await svc.auth.admin.updateUserById(u.id, { password: pw });
    if (error) throw dbError(error);
    const ended = await endSessions(svc, u.id);
    await logAccount(s, 'account_password', u);
    send(res, 200, { ok: true, sessions_ended: ended !== null });
  },

  'POST users/invite': async (req, res) => {
    const s = await requireSession(req, res); requireRole(s, 'super_admin');
    const b = await readBody(req);
    const email = V.email(b.email, 'Email', { required: true });
    const role = ['super_admin', 'editor', 'author'].includes(b.role) ? b.role : null;
    if (!role) throw new HttpError(400, 'Role: choose Super Admin, Editor or Author.');
    const display_name = V.plainText(b.display_name, 'Name', { max: 80 });
    const svc = serviceClient();
    const { data, error } = await svc.auth.admin.inviteUserByEmail(email, { redirectTo: siteOrigin(req) + '/admin/' });
    if (error) throw new HttpError(400, /already been registered/i.test(error.message) ? 'This email already has an account. Change its role in the list instead.' : error.message);
    // the role change itself goes through the caller's own token, so the database checks it and logs who did it
    const { error: e2 } = await s.db.from('profiles').update({ role, active: true, display_name }).eq('id', data.user.id);
    if (e2) throw dbError(e2);
    send(res, 200, { invited: email });
  },

  'POST users/update': async (req, res) => {
    const s = await requireSession(req, res);
    const b = await readBody(req);
    const patch = {};
    if (b.display_name !== undefined) patch.display_name = V.plainText(b.display_name, 'Name', { max: 80 });
    if (b.role !== undefined) { if (!['super_admin', 'editor', 'author'].includes(b.role)) throw new HttpError(400, 'Unknown role.'); patch.role = b.role; }
    if (b.active !== undefined) patch.active = V.bool(b.active);
    if ((patch.role || patch.active !== undefined) && !isSuper(s)) throw new HttpError(403, 'Only a Super Admin can change roles.');
    const { data, error } = await s.db.from('profiles').update(patch).eq('id', String(b.id || '')).select().single();
    if (error) throw dbError(error);
    // deactivating someone also ends their sessions on every device
    if (patch.active === false) await endSessions(serviceClient(), data.id);
    send(res, 200, { user: data });
  },

  /* ---------------------------------------------------------------- audit */
  'GET audit': async (req, res) => {
    const s = await requireSession(req, res);
    let q = s.db.from('audit_log').select('*').order('id', { ascending: false }).limit(50);
    if (req.query.before) q = q.lt('id', V.int(req.query.before, 'before', { min: 1 }));
    const { data, error } = await q;
    if (error) throw dbError(error);
    send(res, 200, { rows: data });
  },

  /* ---------------------------------------------------------------- visitors' reports: a wrong picture or wrong topic tags */
  'GET reports': async (req, res) => {
    const s = await requireSession(req, res);
    const status = ['new', 'fixed', 'not_a_fault'].includes(req.query.status) ? req.query.status : 'new';
    let q = s.db.from('picture_reports').select('id, picture, problem, kind, note, topics, status, created_at, handled_at').eq('status', status).order('id', { ascending: false }).limit(50);
    if (req.query.before) q = q.lt('id', V.int(req.query.before, 'before', { min: 1 }));
    const { data, error } = await q;
    if (error) throw dbError(error);
    send(res, 200, { rows: data });
  },
  // for the review tool (build/review_tool.py, queue "Visitor reports"): every open report, without the address hash
  'GET reports/export': async (req, res) => {
    const s = await requireSession(req, res);
    const { data, error } = await s.db.from('picture_reports').select('id, picture, problem, kind, note, topics, created_at').eq('status', 'new').order('id', { ascending: true }).limit(2000);
    if (error) throw dbError(error);
    send(res, 200, { exported: new Date().toISOString(), rows: data });
  },
  // the review tool's results (build/review/visitor_reports_status.json): only reports still New are changed
  'POST reports/status-bulk': async (req, res) => {
    const s = await requireSession(req, res);
    const by = V.reportStatuses(await readBody(req));
    const done = {};
    for (const st of ['fixed', 'not_a_fault']) {
      done[st] = 0;
      if (!by[st].length) continue;
      const { data, error } = await s.db.from('picture_reports').update({ status: st }).in('id', by[st]).eq('status', 'new').select('id');
      if (error) throw dbError(error);
      done[st] = data.length;
    }
    send(res, 200, { done });
  },
  'POST reports/status': async (req, res) => {
    const s = await requireSession(req, res);
    const b = await readBody(req);
    if (!['new', 'fixed', 'not_a_fault'].includes(b.status)) throw new HttpError(400, 'Unknown status.');
    const { data, error } = await s.db.from('picture_reports').update({ status: b.status }).eq('id', V.int(b.id, 'id', { min: 1 })).select('id, status').single();
    if (error) throw dbError(error);
    send(res, 200, { report: data });
  },

  /* ---------------------------------------------------------------- papers sent in by visitors (migration 0004) */
  'GET submissions': async (req, res) => {
    const s = await requireSession(req, res);
    const status = ['new', 'accepted', 'duplicate', 'rejected'].includes(req.query.status) ? req.query.status : 'new';
    const { data, error } = await s.db.from('paper_submissions').select('id, olympiad, year, round, category, region, gap, note, source, contact, file_name, file_size, file_type, uploaded, status, staff_note, created_at, handled_at')
      .eq('status', status).order('id', { ascending: false }).limit(100);
    if (error) throw dbError(error);
    send(res, 200, { rows: data });
  },
  // a one-hour download link to the sent file (the bucket is private)
  'GET submissions/file': async (req, res) => {
    const s = await requireSession(req, res);
    const { data: row, error } = await s.db.from('paper_submissions').select('file_path, file_name').eq('id', V.int(req.query.id, 'id', { min: 1 })).single();
    if (error) throw dbError(error);
    const { data, error: e2 } = await serviceClient().storage.from('paper-submissions').createSignedUrl(row.file_path, 3600, { download: row.file_name });
    if (e2) throw new HttpError(404, 'The file is not in storage (the upload may not have finished).');
    send(res, 200, { url: data.signedUrl });
  },
  // for the review tool (build/review_tool.py, queue "Sent papers"): every open submission, each file with a 7-day link
  'GET submissions/export': async (req, res) => {
    const s = await requireSession(req, res);
    const { data, error } = await s.db.from('paper_submissions').select('id, olympiad, year, round, category, region, gap, note, source, contact, file_name, file_size, file_type, file_path, uploaded, created_at')
      .eq('status', 'new').order('id', { ascending: true }).limit(500);
    if (error) throw dbError(error);
    const store = serviceClient().storage.from('paper-submissions');
    const rows = [];
    for (const r of data) {
      let file_url = null;
      if (r.uploaded) { const { data: u } = await store.createSignedUrl(r.file_path, 7 * 24 * 3600, { download: r.file_name }); file_url = u ? u.signedUrl : null; }
      const { file_path, ...rest } = r;
      rows.push({ ...rest, file_url });
    }
    send(res, 200, { exported: new Date().toISOString(), rows });
  },
  // the review tool's results (build/review/sent_papers_status.json): only submissions still New are changed
  'POST submissions/status-bulk': async (req, res) => {
    const s = await requireSession(req, res);
    const items = V.submissionStatuses(await readBody(req, 256 * 1024));
    const done = { accepted: 0, duplicate: 0, rejected: 0 };
    for (const it of items) {
      const { data, error } = await s.db.from('paper_submissions').update({ status: it.status, staff_note: it.note }).eq('id', it.id).eq('status', 'new').select('id');
      if (error) throw dbError(error);
      done[it.status] += data.length;
    }
    send(res, 200, { done });
  },
  'POST submissions/status': async (req, res) => {
    const s = await requireSession(req, res);
    const b = await readBody(req);
    if (!['new', 'accepted', 'duplicate', 'rejected'].includes(b.status)) throw new HttpError(400, 'Unknown status.');
    const patch = { status: b.status };
    if (typeof b.staff_note === 'string') patch.staff_note = b.staff_note.slice(0, 1000);
    const { data, error } = await s.db.from('paper_submissions').update(patch).eq('id', V.int(b.id, 'id', { min: 1 })).select('id, status, staff_note').single();
    if (error) throw dbError(error);
    send(res, 200, { submission: data });
  },

  /* ---------------------------------------------------------------- media library (Milestone 2, migration 0008) */
  // pictures for posts and page sections, in the public bucket "media"; the browser uploads each file itself,
  // through a one-time link, so the function never carries it
  'GET media': async (req, res) => {
    const s = await requireSession(req, res);
    const { data, error } = await s.db.from('media').select('id, path, name, mime, size, width, height, alt, uploaded_by, created_at')
      .eq('uploaded', true).order('created_at', { ascending: false }).limit(500);
    if (error) throw dbError(error);
    send(res, 200, { media: data.map(m => ({ ...m, url: mediaUrl(m.path), mine: m.uploaded_by === s.profile.id })) }, { 'Cache-Control': 'private, no-store' });
  },
  'POST media/upload': async (req, res) => {
    const s = await requireSession(req, res);
    const b = await readBody(req, 4 * 1024);
    const f = V.mediaFile(b);
    const id = randomUUID();
    const { data: row, error } = await s.db.from('media').insert({ id, path: id + '/' + f.safe, name: f.name, mime: f.mime, size: f.size,
      width: f.width, height: f.height, alt: f.alt, uploaded_by: s.profile.id }).select('id, path').single();
    if (error) throw dbError(error);
    const { data: up, error: e2 } = await serviceClient().storage.from('media').createSignedUploadUrl(row.path);
    if (e2 || !up) { console.error(e2); throw new HttpError(502, 'The upload could not be prepared. Is migration 0008 run (the "media" bucket)?'); }
    send(res, 200, { id: row.id, upload: { url: up.signedUrl } });
  },
  'POST media/done': async (req, res) => {
    const s = await requireSession(req, res);
    const b = await readBody(req);
    const { data: row, error } = await s.db.from('media').select('id, path, uploaded_by').eq('id', String(b.id || '')).single();
    if (error) throw dbError(error);
    const svc = serviceClient(), [dir, name] = row.path.split('/');
    const { data: files } = await svc.storage.from('media').list(dir, { search: name });
    if (!files || !files.some(x => x.name === name)) throw new HttpError(409, 'The file has not arrived. Please upload it again.');
    const { error: e2 } = await svc.from('media').update({ uploaded: true }).eq('id', row.id);
    if (e2) throw dbError(e2);
    send(res, 200, { ok: true, url: mediaUrl(row.path) });
  },
  'POST media/update': async (req, res) => {
    const s = await requireSession(req, res);
    const b = await readBody(req, 4 * 1024);
    const { data, error } = await s.db.from('media').update({ alt: V.plainText(b.alt, 'Description', { max: 300 }) }).eq('id', String(b.id || '')).select('id, alt').single();
    if (error) throw dbError(error);
    send(res, 200, { media: data });
  },
  'POST media/delete': async (req, res) => {
    const s = await requireSession(req, res);
    const b = await readBody(req);
    const { data: row, error } = await s.db.from('media').select('id, path').eq('id', String(b.id || '')).single();
    if (error) throw dbError(error);
    // the row first: row-level security decides who may delete; the file follows
    const { data: gone, error: e2 } = await s.db.from('media').delete().eq('id', row.id).select('id');
    if (e2) throw dbError(e2);
    if (!gone || !gone.length) throw new HttpError(403, 'Authors can delete only the pictures they uploaded.');
    await serviceClient().storage.from('media').remove([row.path]).catch(e => console.error(e));
    send(res, 200, { deleted: true });
  },

  /* ---------------------------------------------------------------- notes for staff viewing the public site */
  // sign this browser in to the staff member's own learner account (made on first use; see companionSession)
  'POST learner/open': async (req, res) => {
    const s = await requireSession(req, res);
    const session = await companionSession(s.profile);
    // the learner's cookies (api/account.js): httpOnly, on /api only, as after a learner's own sign-in
    addCookies(res, [cookie(req, 'ol_at', session.access_token, 24 * 3600), cookie(req, 'ol_rt', session.refresh_token, 60 * 24 * 3600)]);
    await serviceClient().from('audit_log').insert({ actor_id: s.profile.id, actor_email: s.profile.email, action: 'learner_open', entity: 'auth' }).then(() => {}, () => {});
    send(res, 200, { ok: true });
  },
  'GET staff/extras': async (req, res) => {
    const s = await requireSession(req, res);
    let extras;
    try { extras = JSON.parse(readFileSync(new URL('./_data/staff_extras.json', import.meta.url), 'utf8')); }
    catch { throw new HttpError(503, 'Staff notes are not built yet (run build/build_data.py).'); }
    send(res, 200, { profile: { role: s.profile.role, display_name: s.profile.display_name }, ...extras }, { 'Cache-Control': 'private, no-store' });
  },
};

export default async function handler(req, res) {
  try {
    const route = String(req.query.r || '').replace(/^\/+|\/+$/g, '');
    const fn = routes[`${req.method} ${route}`];
    if (!fn) throw new HttpError(404, 'No such admin route.');
    checkCsrf(req);
    await fn(req, res);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    send(res, status, { error: status === 500 ? 'Something went wrong on the server. Try again; if it keeps happening, tell a Super Admin.' : e.message, ...(e.extra || {}) });
  }
}
