// Server-side validation and request checks of the admin API (no database needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../../api/_lib/validate.js';
import { checkCsrf, cookie, parseCookies } from '../../api/_lib/http.js';
import { jwtPayload } from '../../api/_lib/session.js';

const throws400 = (fn, re) => assert.throws(fn, e => e.status === 400 && (!re || re.test(e.message)));

test('plain text: curly quotes and long dashes become plain, other characters are refused', () => {
  assert.equal(V.plainText('  “Hello” — it’s  here… ', 'x'), '"Hello" - it\'s here...');
  throws400(() => V.plainText('café', 'Name'), /Name: contains a character/);
  throws400(() => V.plainText('a'.repeat(11), 'Name', { max: 10 }), /at most 10/);
  throws400(() => V.plainText('', 'Name', { required: true }), /required/);
  assert.equal(V.plainText('a\r\nb', 'x', { multiline: true }), 'a\nb');
});

test('urls: https or site paths only, never private addresses', () => {
  assert.equal(V.url('https://bdpho.org/x', 'u'), 'https://bdpho.org/x');
  assert.equal(V.url('/assets/share.png', 'u', { allowPath: true }), '/assets/share.png');
  throws400(() => V.url('javascript:alert(1)', 'u'), /https/);
  throws400(() => V.url('http://localhost:3000', 'u'), /public/);
  throws400(() => V.url('http://192.168.1.1/', 'u'), /public/);
  throws400(() => V.url('//evil.example', 'u', { allowPath: true }));
});

test('site settings: template needs %s, share image needs a description, limits apply', () => {
  const ok = { site_name: 'Archive', title_template: '%s - Archive', meta_description: 'Papers.' };
  assert.equal(V.siteSettings(ok).title_template, '%s - Archive');
  throws400(() => V.siteSettings({ ...ok, title_template: 'Archive' }), /%s/);
  throws400(() => V.siteSettings({ ...ok, meta_description: 'x'.repeat(161) }), /160/);
  throws400(() => V.siteSettings({ ...ok, og_image: '/a.png' }), /description/);
  throws400(() => V.siteSettings({ ...ok, scripts: { head: '</head><script>' } }), /must not close/);
  assert.equal(V.siteSettings({ ...ok }).scripts, undefined, 'no scripts key unless sent');
});

test('menu items: known pages only, valid groups, plain labels', () => {
  assert.deepEqual(V.menuItem({ group: 'header', label: 'Papers', target: { type: 'internal', route: 'papers-bdmo-2019' } }).target, { type: 'internal', route: 'papers-bdmo-2019' });
  assert.equal(V.menuItem({ group: 'footer_legal', label: 'Plan', target: { type: 'internal', route: 'study-plan' } }).target.route, 'study-plan');
  throws400(() => V.menuItem({ group: 'header', label: 'X', target: { type: 'internal', route: 'admin' } }), /not a page/);
  throws400(() => V.menuItem({ group: 'sidebar', label: 'X', target: { type: 'internal', route: 'home' } }), /Menu/);
  throws400(() => V.menuItem({ group: 'header', label: '', target: { type: 'internal', route: 'home' } }), /required/);
});

test('link check refuses private addresses without fetching them', async () => {
  const [r] = await V.checkLinks(['http://127.0.0.1/']);
  assert.equal(r.ok, false);
});

test('CSRF: state-changing requests need the admin header and a same-site origin', () => {
  const req = (h, method = 'POST') => ({ method, headers: { host: 'site.example', ...h } });
  assert.doesNotThrow(() => checkCsrf(req({}, 'GET')));
  assert.throws(() => checkCsrf(req({})), e => e.status === 403);
  assert.throws(() => checkCsrf(req({ 'x-om-admin': '1', origin: 'https://evil.example' })), e => e.status === 403);
  assert.doesNotThrow(() => checkCsrf(req({ 'x-om-admin': '1', origin: 'https://site.example' })));
});

test('session cookies are httpOnly, Strict, scoped to /api and Secure off localhost', () => {
  const c = cookie({ headers: { host: 'site.example' } }, 'om_at', 'tok', 60);
  for (const part of ['HttpOnly', 'SameSite=Strict', 'Path=/api', 'Secure', 'Max-Age=60']) assert.ok(c.includes(part), part);
  assert.ok(!cookie({ headers: { host: 'localhost:3000' } }, 'om_at', 'tok', 60).includes('Secure'));
  assert.deepEqual(parseCookies({ headers: { cookie: 'a=1; om_at=x%20y' } }), { a: '1', om_at: 'x y' });
});

test('jwt payload is read without trusting it for anything but expiry', () => {
  const tok = 'h.' + Buffer.from(JSON.stringify({ sub: 'u1', exp: 9, aal: 'aal2' })).toString('base64url') + '.s';
  assert.deepEqual(jwtPayload(tok), { sub: 'u1', exp: 9, aal: 'aal2' });
  assert.equal(jwtPayload('garbage'), null);
});

test('the admin and content functions load and answer without a database', async () => {
  const { default: admin } = await import('../../api/admin.js');
  const { default: content } = await import('../../api/content.js');
  const fake = (method, query, headers = {}) => {
    const res = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, getHeader(k) { return this.headers[k.toLowerCase()]; }, end(b) { this.body = b; } };
    return [{ method, query, headers: { host: 'site.example', ...headers }, body: {} }, res];
  };
  let [req, res] = fake('GET', { r: 'nope' });
  await admin(req, res); assert.equal(res.statusCode, 404);
  [req, res] = fake('POST', { r: 'auth/logout' });
  await admin(req, res); assert.equal(res.statusCode, 403, 'POST without the admin header is refused');
  [req, res] = fake('GET', { r: 'auth/me' });
  await admin(req, res); assert.equal(res.statusCode, 401, 'no session');
  const saved = { ...process.env }; delete process.env.SUPABASE_URL;
  [req, res] = fake('GET', {});
  await content(req, res); assert.equal(res.statusCode, 200, 'not connected yet: a plain answer, not an error');
  assert.deepEqual(JSON.parse(res.body), { off: true });
  assert.match(res.headers['cache-control'], /s-maxage=300/);
  Object.assign(process.env, saved);
});

test('picture reports: POST only, same site only, checked values, honeypot, and a plain answer while no database is set', async () => {
  const { default: report } = await import('../../api/report.js');
  const call = async (method, body, headers = {}) => {
    const out = { headers: {} };
    const res = { statusCode: 0, setHeader: (k, v) => { out.headers[k] = v; }, getHeader: k => out.headers[k], end: s => { out.body = JSON.parse(s); } };
    await report({ method, body, headers: { host: 'site.example', ...headers }, socket: {} }, res);
    return { status: res.statusCode, body: out.body };
  };
  const saved = { ...process.env }; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_ANON_KEY;
  try {
    assert.equal((await call('GET', {})).status, 405);
    assert.equal((await call('POST', { picture: 'A_P01.webp', kind: 'cut_off' }, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await call('POST', { picture: '../x.webp', kind: 'cut_off' })).status, 400);
    assert.equal((await call('POST', { picture: 'A_P01.webp', kind: 'nonsense' })).status, 400);
    assert.equal((await call('POST', { picture: 'A_P01.webp', kind: 'other', note: 'x'.repeat(501) })).status, 400);
    const bot = await call('POST', { picture: 'A_P01.webp', kind: 'other', website: 'spam' });
    assert.equal(bot.status, 200, 'a filled honeypot looks like success and stores nothing');
    const off = await call('POST', { picture: 'A_P01.webp', kind: 'other' }, { origin: 'https://site.example' });
    assert.equal(off.status, 503); assert.match(off.body.error, /not switched on/);
  } finally { Object.assign(process.env, saved); }
});

test('topic reports: named by problem, picture complaints need a picture, topics checked, and a plain answer while no database is set', async () => {
  const { default: report } = await import('../../api/report.js');
  const call = async body => {
    const out = {};
    const res = { statusCode: 0, setHeader: () => {}, getHeader: () => undefined, end: s => { out.body = JSON.parse(s); } };
    await report({ method: 'POST', body, headers: { host: 'site.example' }, socket: {} }, res);
    return { status: res.statusCode, body: out.body };
  };
  const P = 'BdMO/Papers/2019/National/Secondary/2019_national_secondary.pdf#Secondary#P04';
  const saved = { ...process.env }; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_ANON_KEY;
  try {
    assert.equal((await call({ kind: 'wrong_topic' })).status, 400, 'a report names a picture or a problem');
    assert.equal((await call({ problem: 'C:/Windows/x.pdf#A#P1', kind: 'wrong_topic' })).status, 400, 'only the site\'s own paper names');
    assert.equal((await call({ problem: P, kind: 'cut_off' })).status, 400, 'a picture complaint needs a picture');
    assert.equal((await call({ picture: 'A_P01.webp', kind: 'wrong_topic' })).status, 400, 'a topic report needs the problem');
    assert.equal((await call({ problem: P, kind: 'wrong_topic', topics: 'Geometry' })).status, 400, 'topics come as a list');
    assert.equal((await call({ problem: P, kind: 'wrong_topic', topics: ['<script>'] })).status, 400, 'topics are codes');
    assert.equal((await call({ problem: P, kind: 'wrong_topic', topics: Array(9).fill('Geometry') })).status, 400, 'at most 8 topics');
    const off = await call({ problem: P, kind: 'wrong_topic', topics: ['Geometry', 'Algebra/equations'] });
    assert.equal(off.status, 503, 'a well-formed topic report reaches the database step'); assert.match(off.body.error, /not switched on/);
    assert.equal((await call({ problem: P, kind: 'other' })).status, 503, 'a problem without a picture can be reported');
    assert.equal((await call({ problem: "BdMO/Papers/2014/_RoundUnlabelledAtSource/Junior/2014_Junior_Cox'sBazar_Question.pdf#Junior#P1", kind: 'wrong_topic' })).status, 503, 'paper names with an apostrophe');
  } finally { Object.assign(process.env, saved); }
});

test('review tool results: fixed or not a fault only, ids checked, no repeats, at most 1000', () => {
  assert.deepEqual(V.reportStatuses({ items: [{ id: 3, status: 'fixed' }, { id: 1, status: 'not_a_fault' }, { id: 7, status: 'fixed' }] }), { fixed: [3, 7], not_a_fault: [1] });
  throws400(() => V.reportStatuses({}), /visitor_reports_status/);
  throws400(() => V.reportStatuses({ items: [] }), /No results/);
  throws400(() => V.reportStatuses({ items: [{ id: 1, status: 'new' }] }), /unknown status/);
  throws400(() => V.reportStatuses({ items: [{ id: 0, status: 'fixed' }] }), /id/);
  throws400(() => V.reportStatuses({ items: [{ id: 'x', status: 'fixed' }] }), /id/);
  throws400(() => V.reportStatuses({ items: [{ status: 'fixed' }] }), /required/);
  throws400(() => V.reportStatuses({ items: [{ id: 2, status: 'fixed' }, { id: 2, status: 'not_a_fault' }] }), /twice/);
  throws400(() => V.reportStatuses({ items: Array.from({ length: 1001 }, (_, i) => ({ id: i + 1, status: 'fixed' })) }), /1000/);
});

test('page views: staff are told apart by their session cookies, visitors are not mistaken for staff', async () => {
  const { isStaff } = await import('../../api/hit.js');
  const jwt = o => 'x.' + Buffer.from(JSON.stringify(o)).toString('base64url') + '.y';
  const req = c => ({ headers: { cookie: c } });
  assert.equal(isStaff(req('')), false);
  assert.equal(isStaff(req('theme-v2=dark')), false);
  assert.equal(isStaff(req('om_at=abc; om_rt=def')), true);              // signed in to the admin panel
  assert.equal(isStaff(req('om_staff=1')), true);
  assert.equal(isStaff(req('om_staff=')), false);                        // the marker cleared at sign-out
  assert.equal(isStaff(req('ol_at=' + jwt({ app_metadata: { kind: 'learner' } }))), false);
  assert.equal(isStaff(req('ol_at=' + jwt({ app_metadata: { kind: 'learner', staff_of: 'u1' } }))), true);   // a staff member's own learner account
  assert.equal(isStaff(req('ol_at=not-a-token')), false);
});

test('events: only the known events, each with a key that fits it (migration 0012)', async () => {
  const { EVENTS } = await import('../../api/hit.js');
  const ok = (e, k) => Object.hasOwn(EVENTS, e) && EVENTS[e](k);
  assert.equal(ok('paper_opened', "BdMO/2019/Regional/Dhaka Junior's paper+1.pdf"), true);
  assert.equal(ok('problem_to_paper', 'BdPhO/2023/National/Cat-A.pdf'), true);
  assert.equal(ok('paper_opened', 'Other/x.pdf'), false);
  assert.equal(ok('paper_opened', 'BdMO/x.pdf"><script>'), false);
  assert.equal(ok('search', 'papers_none'), true);
  assert.equal(ok('search', 'what I typed'), false);                    // the search words are never accepted
  assert.equal(ok('theme', 'dark'), true);
  assert.equal(ok('theme', 'blue'), false);
  assert.equal(ok('install', ''), true);
  assert.equal(ok('install', 'x'), false);
  assert.equal(ok('toString', ''), false);
  assert.equal(ok('study_plan_opened', ''), false);
  assert.equal(ok('visit', 'new'), true);
  assert.equal(ok('visit', 'd30'), true);
  assert.equal(ok('visit', '2026-12-01'), false);                      // never a date or anything else from the browser
});
