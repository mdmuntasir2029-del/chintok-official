// Local preview of the site and admin panel with a pretend API, for checking the pages in a browser
// before a Supabase project exists. Not deployed. Usage: node tests/cms/mock-server.mjs [port]
//   /?staff=1      the public site as a signed-in Editor sees it (admin-only notes, staff bar)
//   /admin/        the admin panel, signed in as a Super Admin with MFA
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { postDraft, postSlug } from '../../api/_lib/html.js';
import { SECTIONS, sectionDraft, fixKey, problemFix, paperFix } from '../../api/_lib/validate.js';
import { publicContent } from '../../api/content.js';

const SITE = fileURLToPath(new URL('../../site/', import.meta.url));
const PORT = +(process.argv[2] || 4791);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.pdf': 'application/pdf' };

// staff notes made up from the real data file, so indices line up: every 7th problem "less certain"
const ctx = { window: {} }; vm.runInNewContext(await readFile(join(SITE, 'data', 'archive.js'), 'utf8'), ctx);
const A = ctx.window.ARCHIVE;
const conf = {}; A.problems.forEach((_, i) => { if (i % 7 === 0) conf[i] = i % 14 ? 'm' : 'l'; });
const extras = { profile: { role: 'editor', display_name: 'Test Editor' }, built: A.built, rowsig: A.rowsig, problems: A.problems.length, conf, ids: A.problems.map((_, i) => 'TEST_' + i) };

const now = new Date().toISOString();
const entry = (o) => ({ id: o.key, status: 'published', visible: true, sort_index: 0, parent_id: null, updated_at: now, published_at: now, scheduled: null, scheduled_at: null, ...o });
const menus = [
  entry({ kind: 'menu_item', key: 'm1', sort_index: 10, draft: { group: 'header', label: 'Papers', target: { type: 'internal', route: 'papers' } } }),
  entry({ kind: 'menu_item', key: 'm2', sort_index: 20, draft: { group: 'header', label: 'Problems', target: { type: 'internal', route: 'problems' } } }),
  entry({ kind: 'menu_item', key: 'm3', sort_index: 30, draft: { group: 'header', label: 'FAQ', target: { type: 'internal', route: 'faq' } }, status: 'draft' }),
  entry({ kind: 'menu_item', key: 'm4', sort_index: 10, draft: { group: 'footer_primary', label: 'BdMO official site', target: { type: 'external', url: 'https://matholympiad.org.bd/' }, new_tab: true } }),
].map(m => ({ ...m, published: m.status === 'published' ? m.draft : null }));
const site = entry({ kind: 'setting', key: 'site', draft: { site_name: 'Olympiad Paper Archive', title_template: '%s | Olympiad Paper Archive', meta_description: 'Past papers.', contact_email: 'hello@example.org', social: [{ label: 'Instagram', url: 'https://instagram.com/example' }],
  scripts: { head: '<script>document.documentElement.dataset.cmsHead = "ran"</script>', body_end: '<script>document.documentElement.dataset.cmsBody = "ran"</script>' } } });
site.published = site.draft;

const content = { preview: false, version: now, settings: site.published,
  menus: menus.filter(m => m.published).map(m => ({ id: m.id, parent: null, sort: m.sort_index, hidden: false, ...m.published })),
  sections: {}, hidden_sections: [], posts: [], paper_fixes: {}, problem_fixes: {} };

const api = {
  'GET auth/me': () => ({ profile: { id: 'u1', email: 'super@example.org', display_name: 'Test Super Admin', role: 'super_admin', active: true }, aal: 'aal2', idle_minutes: 30, mfa_needed: false }),
  'GET dashboard': () => ({ counts: { published: 4, drafts: 1, in_review: 0, scheduled: 0 }, recent: [{ id: 'm3', kind: 'menu_item', key: 'm3', status: 'draft', updated_at: now }],
    activity: [{ id: 3, at: now, actor_email: 'super@example.org', action: 'publish', summary: 'menu_item m1' }, { id: 2, at: now, actor_email: 'super@example.org', action: 'login' }] }),
  'GET entries': q => ({ entries: q.get('kind') === 'setting' ? [site, entry({ kind: 'setting', key: 'admin', draft: { idle_minutes: 30 }, published: { idle_minutes: 30 } })] : menus }),
  'GET entry': () => ({ entry: menus[0], revisions: [{ id: 2, created_at: now }, { id: 1, created_at: now }] }),
  'GET users': () => ({ users: [{ id: 'u1', email: 'super@example.org', display_name: 'Test Super Admin', role: 'super_admin', active: true }, { id: 'u2', email: 'editor@example.org', display_name: 'Test Editor', role: 'editor', active: true }] }),
  'GET audit': () => ({ rows: [{ id: 3, at: now, actor_email: 'super@example.org', action: 'publish', summary: 'menu_item m1', before: { published: null }, after: { published: { label: 'Papers' } } }] }),
  'GET staff/extras': () => extras,
  // Users: learner accounts and the Super Admin's sign-in controls (made-up accounts)
  'GET learners': q => { const all = [
      { id: 'l1', email: 'student1@example.org', name: 'Test Student One', kind: 'learner', staff_of: null, confirmed: true, created_at: now, last_sign_in_at: now, blocked: null, banned_until: null },
      { id: 'l2', email: 'student2@example.org', name: 'Test Student Two', kind: 'learner', staff_of: null, confirmed: true, created_at: now, last_sign_in_at: null, blocked: 'banned', banned_until: new Date(Date.now() + 6 * 864e5).toISOString() },
      { id: 'l3', email: 'student3@example.org', name: '', kind: 'learner', staff_of: null, confirmed: false, created_at: now, last_sign_in_at: null, blocked: 'disabled', banned_until: '2126-12-20T00:00:00Z' },
      { id: 'l4', email: 'super@example.org', name: 'Test Super Admin', kind: 'learner', staff_of: 'u1', confirmed: true, created_at: now, last_sign_in_at: now, blocked: null, banned_until: null }];
    const t = (q.get('q') || '').toLowerCase(), hits = all.filter(a => !t || a.email.includes(t) || a.name.toLowerCase().includes(t));
    return { learners: hits, matched: hits.length, total: all.length }; },
  'POST accounts/block': () => ({ account: {}, sessions_ended: true }),
  'POST accounts/password': () => ({ ok: true, sessions_ended: true }),
  // the staff member's own learner account (api/admin.js): signs the preview in as that learner
  'POST learner/open': () => { const e = 'staff-u1@learner.chintok.invalid';
    learners[e] = learners[e] || { user: { name: 'Test Super Admin', email: 'super@example.org', country: '', city: '', staff: true }, pw: null, data: null, ok: true };
    me = e; return { ok: true }; },
  // the Stats screen, with made-up figures (a pretend API: nothing here is real)
  'GET stats': () => {
    const day = i => new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10);
    const wave = (i, a, b) => Math.round(a + b * (1 + Math.sin(i / 3)) + (i % 7 === 5 ? b : 0));
    return { today: day(29),
      learners: { total: 42, pending: 3, new_7: 9, new_30: 42, active_7: 17, active_30: 31, by_day: Array.from({ length: 30 }, (_, i) => [day(i), i < 18 ? 0 : wave(i, 1, 2)]) },
      staff: { super_admin: 1, editor: 2 }, shared_sets: 6, reports: { new: 2, fixed: 5, not_a_fault: 1 }, submissions: { new: 1, accepted: 2 },
      visits: { by_day: Array.from({ length: 30 }, (_, i) => [day(i), wave(i, 80, 60), wave(i, 20, 15), i % 3]),
        pages: [['problems', 2140], ['home', 1310], ['papers', 980], ['topics', 310], ['worksheet', 120], ['about', 64], ['faq', 40]],
        views_7: 1460, views_30: 4964, visitors_7: 380, visitors_30: 1290, since: day(26), views_all: 5210, visitors_all: 1362,
        staff: { since: day(28), views_7: 41, views_30: 41, views_all: 41, visitors_7: 3, visitors_30: 3, visitors_all: 3 } },
      // what visitors do (migration 0012)
      use: { since: day(20), papers_7: 214, papers_30: 402, papers_all: 402, from_problem_30: 133, staff_papers_30: 12,
        papers_by_day: Array.from({ length: 30 }, (_, i) => [day(i), i < 20 ? 0 : wave(i, 20, 15)]),
        papers_by_month: Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 11 + i); return [d.toISOString().slice(0, 7), i === 11 ? 402 : 0]; }),
        top_papers: A.papers.slice(0, 5).map((p, i) => [p.f, 40 - i * 6]),
        searches_30: { papers_found: 120, papers_none: 14, problems_found: 61, problems_none: 9 }, themes_30: { light: 310, dark: 92 }, installs_30: 4, installs_all: 4,
        returns_30: { new: 640, d1: 88, d7: 131, d30: 47, older: 3 },
        returns_by_month: Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 11 + i); return [d.toISOString().slice(0, 7), i === 11 ? 640 : 0, i === 11 ? 269 : 0]; }) } };
  },
  // the settings screen: saving makes a pending draft, publishing makes it live (/admin/?settings=draft starts with a pending draft)
  'POST entry/save': () => { site.status = 'draft'; return { entry: site }; },
  'POST entry/action': () => { site.status = 'published'; return { ok: true }; },
  'GET reports/export': () => ({ exported: now, rows: [{ id: 1, picture: 'BdMO_2019_National_Primary_P01.webp', problem: null, kind: 'shows_answer', note: null, topics: null, created_at: now }, { id: 3, picture: null, problem: 'BdMO/Papers/2019/National/Secondary/2019_national_secondary.pdf#Secondary#P04', kind: 'wrong_topic', topics: ['Geometry'], note: 'It is about a circle.', created_at: now }] }),
  'POST reports/status-bulk': () => ({ done: { fixed: 1, not_a_fault: 1 } }),
  'GET submissions': q => ({ rows: q.get('status') === 'new' ? [{ id: 2, olympiad: 'BdMO', year: 2005, round: 'National', category: 'Junior', region: '', gap: '2005, National, Junior', note: 'From my school library.', source: 'Printed copy', contact: '', file_name: 'bdmo2005_junior.pdf', file_size: 812345, file_type: 'application/pdf', uploaded: true, status: 'new', staff_note: '', created_at: now }] : [] }),
  'GET submissions/file': () => ({ url: '/papers/' }),
  'GET submissions/export': () => ({ exported: now, rows: [{ id: 2, olympiad: 'BdMO', year: 2005, round: 'National', category: 'Junior', region: '', gap: '2005, National, Junior', note: 'From my school library.', source: 'Printed copy', contact: '', file_name: 'bdmo2005_junior.pdf', file_size: 812345, file_type: 'application/pdf', uploaded: true, created_at: now, file_url: 'https://example.org/signed/bdmo2005_junior.pdf' }] }),
  'POST submissions/status-bulk': () => ({ done: { accepted: 1, duplicate: 0, rejected: 0 } }),
  'GET reports': q => ({ rows: q.get('status') === 'new' ? [{ id: 2, picture: 'BdMO_2023_Regional-RegionUnlabelled01_Primary_P02.webp', kind: 'cut_off', note: 'The English part stops after "Beautiful".', status: 'new', created_at: now }, { id: 1, picture: 'BdMO_2019_National_Primary_P01.webp', kind: 'shows_answer', note: null, status: 'new', created_at: now }, { id: 3, picture: null, problem: 'BdMO/Papers/2019/National/Secondary/2019_national_secondary.pdf#Secondary#P04', kind: 'wrong_topic', topics: ['Geometry'], note: 'It is about a circle.', status: 'new', created_at: now }] : [] }),
};

// learner accounts (api/account.js), in memory: every emailed code is 12345678 (8 digits, as on chintok-official). /?accounts=off answers as the live
// site does while no database is connected.
const learners = {}, shares = {};
const shareId = () => Math.random().toString(36).slice(2, 10).padEnd(8, '7');
const shareCode = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
let me = null;   // the one signed-in learner of this preview
const readJson = req => new Promise(r => { let b = ''; req.on('data', c => { b += c; }); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); });
const account = {
  'POST signup': async b => { if (learners[b.email] && learners[b.email].ok) return [409, { error: 'An account with this email already exists. Sign in instead.' }];
    learners[b.email] = { user: { name: b.name, email: b.email, country: b.country || '', city: b.city || '' }, pw: b.password, data: null, ok: false }; return [200, { next: 'code', email: b.email }]; },
  'POST signin': async b => { const l = learners[b.email]; if (!l || l.pw !== b.password) return [401, { error: 'The email or password is not right.' }]; return [200, { next: 'code', email: b.email }]; },
  'POST resend': async () => [200, { ok: true }],
  'POST verify': async b => { const l = learners[b.email]; if (!l || b.code !== '12345678') return [401, { error: 'That code is not right, or it has expired. Ask for a new one.' }]; l.ok = true; me = b.email; return [200, { user: l.user, data: l.data, updated_at: l.at || null }]; },
  'POST signout': async () => { me = null; return [200, { ok: true }]; },
  'GET me': async () => me ? [200, { user: learners[me].user, data: learners[me].data, updated_at: learners[me].at || null }] : [401, { error: 'Please sign in.' }],
  'POST data': async b => { if (!me) return [401, { error: 'Please sign in.' }]; learners[me].data = b.data; learners[me].at = new Date().toISOString(); return [200, { updated_at: learners[me].at }]; },
  'POST profile': async b => { if (!me) return [401, { error: 'Please sign in.' }]; Object.assign(learners[me].user, { name: b.name, country: b.country, city: b.city }); return [200, { user: learners[me].user }]; },
  'POST delete': async () => { delete learners[me]; me = null; return [200, { ok: true }]; },
  'POST share': async b => { if (!me) return [401, { error: 'Please sign in.' }]; const id = shareId(), code = shareCode(); shares[id] = { id, code, title: b.title || '', kind: b.kind, items: b.items || null, view: b.view || null, created_at: new Date().toISOString(), owner: me }; return [200, { id, code }]; },
  'POST share/refresh': async b => { const x = shares[b.id]; if (!me) return [401, { error: 'Please sign in.' }]; if (!x || x.owner !== me) return [404, { error: 'This set is not shared any more, or it is not yours.' }];
    delete shares[b.id]; x.id = shareId(); x.code = shareCode(); shares[x.id] = x; return [200, { id: x.id, code: x.code }]; },
  'GET shares': async () => [200, { shares: Object.values(shares).filter(x => x.owner === me) }],
  'POST share/delete': async b => { delete shares[b.id]; return [200, { ok: true }]; },
};
const submissions = [];
// news posts (Milestone 2): saved through the real cleaner (api/_lib/html.js), kept in memory
const posts = [];
Object.defineProperty(content, 'posts', { enumerable: true, get: () => posts.filter(p => p.published).map(p => ({ ...p.published, slug: p.key, sort: 0, published_at: p.published_at })) });
// page sections, shown and hidden as site_content() does (/?preview=1 gets drafts and keeps hidden ones, marked)
const sections = [];
const shown = e => e.visible && (!e.show_from || new Date(e.show_from) <= new Date()) && (!e.show_until || new Date(e.show_until) > new Date());
const sectionContent = prev => ({ sections: Object.fromEntries(sections.filter(e => (prev ? e.draft : e.published) && (prev || shown(e))).map(e => [e.key, { ...(prev ? e.draft : e.published), hidden: !shown(e) }])),
  hidden_sections: sections.filter(e => !shown(e)).map(e => e.key) });
// corrections (paper_fix, problem_fix)
const fixes = [];
const fixContent = (kind, prev) => Object.fromEntries(fixes.filter(e => e.kind === kind && (prev ? e.draft : e.published)).map(e => [e.key, prev ? e.draft : e.published]));
Object.defineProperty(content, 'paper_fixes', { enumerable: true, get: () => fixContent('paper_fix', false) });
Object.defineProperty(content, 'problem_fixes', { enumerable: true, get: () => fixContent('problem_fix', false) });
Object.defineProperty(content, 'sections', { enumerable: true, get: () => sectionContent(false).sections });
Object.defineProperty(content, 'hidden_sections', { enumerable: true, get: () => sectionContent(false).hidden_sections });
const err = (status, message) => Object.assign(new Error(message), { status });
// scheduling (migration 0011): a save keeps a schedule; a due schedule becomes the published version
const keep = e => e.status === 'in_review' || e.status === 'scheduled' ? e.status : 'draft';
function settle() {
  for (const e of posts.concat(sections, fixes)) {
    if (e.status !== 'scheduled' || new Date(e.scheduled_at) > new Date()) continue;
    Object.assign(e, { published: e.scheduled, published_at: e.scheduled_at, status: JSON.stringify(e.draft) === JSON.stringify(e.scheduled) ? 'published' : 'draft', scheduled: null, scheduled_at: null });
  }
}
const wrapEntries = api['GET entries'], wrapEntry = api['GET entry'], wrapSave = api['POST entry/save'], wrapAction = api['POST entry/action'];
Object.assign(api, {
  'GET entries': q => q.get('kind') === 'post' ? { entries: posts } : /_fix$/.test(q.get('kind')) ? { entries: fixes.filter(e => e.kind === q.get('kind')) } : wrapEntries(q),
  'GET sections': () => ({ catalogue: SECTIONS, entries: sections, now: new Date().toISOString() }),
  'GET scheduled': () => ({ entries: posts.concat(sections, fixes).filter(e => e.status === 'scheduled').sort((a, b) => a.scheduled_at < b.scheduled_at ? -1 : 1), now: new Date().toISOString() }),
  'GET entry': q => { const p = posts.concat(sections, fixes).find(x => x.id === q.get('id')); return p ? { entry: p, revisions: [{ id: 1, created_at: p.updated_at }] } : wrapEntry(q); },
  'POST entry/save': (q, b) => {
    if (/_fix$/.test(b.kind)) {
      let draft, key; try { key = fixKey(b.kind, b.key); draft = b.kind === 'paper_fix' ? paperFix(b.draft) : problemFix(b.draft); } catch (e) { throw err(e.status || 400, e.message); }
      let e = fixes.find(x => x.id === b.id);
      if (!e) { e = { id: 'f' + (fixes.length + 1), kind: b.kind, key, published: null, visible: true, sort_index: 0, author_id: 'u1' }; fixes.push(e); }
      Object.assign(e, { draft, status: keep(e), updated_at: new Date().toISOString() });
      return { entry: e };
    }
    if (b.kind === 'section') {
      let draft; try { draft = sectionDraft(b.key, b.draft); } catch (e) { throw err(e.status || 400, e.message); }
      let e = sections.find(x => x.key === b.key);
      if (!e) { e = { id: 's-' + b.key, kind: 'section', key: b.key, published: null, visible: true, show_from: null, show_until: null, sort_index: 0, author_id: 'u1' }; sections.push(e); }
      Object.assign(e, { draft, status: keep(e), updated_at: new Date().toISOString() });
      return { entry: e };
    }
    if (b.kind !== 'post') return wrapSave(q, b);
    let draft, key;
    try { draft = postDraft(b.draft); key = postSlug(b.key); } catch (e) { throw err(e.status || 400, e.message); }
    if (posts.some(p => p.key === key && p.id !== b.id)) throw err(409, `Address: another post already uses "${key}". Choose a different one.`);
    let p = posts.find(x => x.id === b.id);
    if (!p) { p = { id: 'p' + (posts.length + 1), kind: 'post', published: null, visible: true, sort_index: 0, author_id: 'u1', created_at: new Date().toISOString() }; posts.unshift(p); }
    Object.assign(p, { key, draft, status: keep(p), updated_at: new Date().toISOString() });
    return { entry: p };
  },
  'POST entry/action': (q, b) => {
    const p = posts.concat(sections, fixes).find(x => x.id === b.id); if (!p) return wrapAction(q, b);
    if (b.action === 'delete' && fixes.includes(p)) { fixes.splice(fixes.indexOf(p), 1); return { deleted: true }; }
    if (b.action === 'visibility' && sections.includes(p) && SECTIONS.find(x => x.key === p.key)?.fixed) throw err(400, 'This part of the page cannot be hidden: change its wording instead.');
    if (b.action === 'visibility') { Object.assign(p, { visible: !!b.visible, show_from: b.show_from || null, show_until: b.show_until || null }); return { entry: p }; }
    if (b.action === 'publish') Object.assign(p, { published: p.draft, status: 'published', published_at: p.published_at || new Date().toISOString() });
    else if (b.action === 'unpublish') Object.assign(p, { published: null, status: 'draft' });
    else if (b.action === 'submit') p.status = 'in_review';
    else if (b.action === 'schedule' || b.action === 'reschedule') {
      if (!b.scheduled_at || new Date(b.scheduled_at) <= new Date()) throw err(400, 'Publish at: choose a time in the future.');
      if (b.action === 'reschedule' && p.status !== 'scheduled') throw err(400, 'This is not scheduled any more: it may have gone live already.');
      Object.assign(p, b.action === 'schedule' ? { scheduled: p.draft, status: 'scheduled' } : {}, { scheduled_at: b.scheduled_at });
    } else if (b.action === 'cancel_schedule') {
      if (p.status !== 'scheduled') throw err(400, 'This is not scheduled any more: it may have gone live already.');
      Object.assign(p, { scheduled: null, scheduled_at: null, status: p.published && JSON.stringify(p.published) === JSON.stringify(p.draft) ? 'published' : 'draft' });
    }
    else if (b.action === 'delete') { posts.splice(posts.indexOf(p), 1); return { deleted: true }; }
    return { entry: p };
  },
});
// the media library (Milestone 2): files kept in memory, served from /mock-media/<id>
const media = [], mediaFiles = {};
Object.assign(api, {
  'GET media': () => ({ media: media.filter(m => m.uploaded) }),
  'POST media/upload': (q, b) => { const id = 'md' + (media.length + 1); media.unshift({ id, name: b.name, mime: b.mime, size: b.size, width: b.width || null, height: b.height || null, alt: b.alt || '', created_at: new Date().toISOString(), url: '/mock-media/' + id, mine: true, uploaded: false }); return { id, upload: { url: '/mock-media/' + id } }; },
  'POST media/done': (q, b) => { const m = media.find(x => x.id === b.id); m.uploaded = true; return { ok: true, url: m.url }; },
  'POST media/update': (q, b) => { const m = media.find(x => x.id === b.id); m.alt = b.alt; return { media: m }; },
  'POST media/delete': (q, b) => { media.splice(media.findIndex(x => x.id === b.id), 1); return { deleted: true }; },
});

createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  settle();
  const json = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (u.pathname === '/api/content') return json(200, u.searchParams.get('preview') === '1' ? { ...content, preview: true, ...sectionContent(true), paper_fixes: fixContent('paper_fix', true), problem_fixes: fixContent('problem_fix', true) } : publicContent(JSON.parse(JSON.stringify(content))));
  // a visitor's picture report: /?report=off answers as the live site does while no database is connected
  if (u.pathname === '/api/report') return req.headers.referer && /report=off/.test(req.headers.referer) ? json(503, { error: 'Reporting is not switched on yet.' }) : json(200, { ok: true });
  const off = req.headers.referer && /accounts=off/.test(req.headers.referer);
  if (u.pathname.startsWith('/api/account/')) {
    if (off) return json(503, { error: 'Accounts are not switched on yet.' });
    const r = u.pathname.slice('/api/account/'.length);
    if (r === 'share' && req.method === 'GET') {
      // a shared set opens only for a signed-in learner (migration 0010), by its id or its code
      if (!me) return json(401, { error: 'Please sign in.' });
      const code = (u.searchParams.get('code') || '').toUpperCase(), x = code ? Object.values(shares).find(y => y.code === code) : shares[u.searchParams.get('id')];
      return x ? json(200, { share: { ...x, owner: undefined } }) : json(404, { error: code ? 'No set has this code. It may have been changed for a new one, or the set deleted.' : 'This link does not lead to a set any more. It may have been changed for a new one, or the set deleted.' });
    }
    const fn = account[req.method + ' ' + r];
    if (!fn) return json(404, { error: 'No such route.' });
    const [code, body] = await fn(req.method === 'POST' ? await readJson(req) : {});
    return json(code, body);
  }
  if (u.pathname === '/api/submit') {
    if (off) return json(503, { error: 'Sending papers is not switched on yet.' });
    const b = await readJson(req);
    if (u.searchParams.get('r') === 'done') return json(200, { ok: true });
    const id = submissions.push({ ...b, created_at: new Date().toISOString() });
    return json(200, { id, upload: { url: '/mock-upload/' + id, path: id + '/' + b.file_name } });
  }
  if (u.pathname.startsWith('/mock-media/')) {
    const id = u.pathname.split('/').pop();
    if (req.method === 'PUT') { const parts = []; req.on('data', c => parts.push(c)); req.on('end', () => { mediaFiles[id] = { type: req.headers['content-type'], body: Buffer.concat(parts) }; json(200, { Key: id }); }); return; }
    const f = mediaFiles[id]; if (!f) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': f.type }); return res.end(f.body);
  }
  if (u.pathname.startsWith('/mock-upload/')) { req.resume(); req.on('end', () => json(200, { Key: 'ok' })); return; }
  if (u.pathname.startsWith('/api/admin/')) {
    if (req.headers.referer && /settings=draft/.test(req.headers.referer) && u.pathname === "/api/admin/entries" && u.searchParams.get("kind") === "setting") site.status = "draft";
    const fn = api[req.method + ' ' + u.pathname.slice('/api/admin/'.length)];
    if (!fn) return json(200, { ok: true });
    try { return json(200, fn(u.searchParams, req.method === 'POST' ? await readJson(req) : {})); } catch (e) { return json(e.status || 500, { error: e.message }); }
  }
  let p = decodeURIComponent(u.pathname); if (p.endsWith('/')) p += 'index.html';
  const file = normalize(join(SITE, p));
  if (!file.startsWith(normalize(SITE))) { res.writeHead(403); return res.end(); }
  try {
    const body = await readFile(file);
    const h = { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' };
    if (u.searchParams.get('staff') === '1') h['Set-Cookie'] = 'om_staff=1; Path=/';
    res.writeHead(200, h); res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(PORT, () => console.log('mock site on http://localhost:' + PORT));
