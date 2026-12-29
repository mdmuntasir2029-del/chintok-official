/* Olympiad Paper Archive. Every figure on the page is computed here from data/archive.js,
   which build/build_data.py makes from the archive. Data values are always escaped. */
if (!window.ARCHIVE) {
  document.getElementById('main').innerHTML = '<div class="wrap viewhead failbox"><h1 class="title">The archive data did not load.</h1>' +
    '<p class="lede">The connection may have dropped while the list of papers was downloading. Try again; if it keeps failing, check your connection. ' +
    'If you copied index.html on its own, keep the assets and data folders next to it.</p>' +
    '<button type="button" class="btn pressable" onclick="location.reload()">Try again</button></div>';
} else {
const A = window.ARCHIVE;
const CONTACT_ADDR = 'mdmuntasir.2029@gmail.com';   // also on the About page
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n).toLocaleString('en-US');
const pct = (x, d = 0) => (x * 100).toFixed(d) + '%';
const plural = (n, one, many) => fmt(n) + ' ' + (n === 1 ? one : (many || one + 's'));
const OLYS = ['BdMO', 'BdPhO'];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------ topics, colours, labels */
const TOPIC = {}, SUB = {};
const COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)'];
for (const o of OLYS) A.topics[o].forEach(([code, label], i) => {
  TOPIC[code] = { o, code, label, color: i < 5 ? COLORS[i] : 'var(--so)', i };
  (A.subtopics[code] || []).forEach(([s, sl]) => { SUB[code + '/' + s] = { top: code, code: code + '/' + s, s, label: sl }; });
});
/* text on a coloured block: dark ink clears 4.5:1 on every series hue in both themes (white on the blue
   does not: 4.3:1 light, 3.4:1 dark); the grey "Other" flips with the theme */
const inkOn = color => color === 'var(--so)' ? 'var(--bg)' : '#111a3a';
// a subtopic always names its main (coloured) topic too: "Geometry: Circles"
const tagLabel = t => (SUB[t] ? TOPIC[SUB[t].top].label + ': ' + SUB[t].label : TOPIC[t].label);
const tagParts = t => (SUB[t] ? [TOPIC[SUB[t].top].label, SUB[t].label] : [TOPIC[t].label, '']);   // [main topic, subtopic or '']
const top = t => t.split('/')[0];
const catLabel = c => A.catLabel[c] || c;
const catClasses = c => A.catClasses[c] ? A.catClasses[c].split(',')[0].replace(/^Classes /, 'classes ') : '';   // as the archive records it; none invented
const catWithClasses = c => catLabel(c) + (catClasses(c) ? ' (' + catClasses(c) + ')' : '');
const catSlug = c => c.length === 1 ? 'cat' + c.toLowerCase() : c.toLowerCase();
const SLUG_CAT = {}; for (const o of OLYS) for (const c of A.cats[o]) SLUG_CAT[catSlug(c)] = c;
const SLUG_TOPIC = {}; for (const t in TOPIC) SLUG_TOPIC[t.toLowerCase()] = t;
const SLUG_SUB = {}; for (const t in SUB) SLUG_SUB[SUB[t].s.replace(/_/g, '')] = t;
const roundLabel = r => A.roundLabel[r] || r;
const ROUND_GROUP = { National: 'National', Regional: 'Regional', Divisional: 'Regional', Selection: 'Selection', Preliminary: 'Other', Sample: 'Other', Several: 'Other', Unstated: 'Other' };
const ROUND_GROUP_LABEL = { National: 'National', Regional: 'Regional and divisional', Selection: 'Selection', Other: 'Other or not stated' };
const PERIODS = { BdMO: ['2004-2009', '2010-2014', '2015-2019', '2020-2026'], BdPhO: ['2012-2017', '2018-2021', '2022-2026'] };
const inPeriod = (y, per) => { if (!per) return true; if (!y) return false; const [a, b] = per.split('-').map(Number); return y >= a && y <= b; };

/* ------------------------------------------------------------ rows */
const P = A.papers;
const ROWS = A.problems.map((r, i) => {
  const p = P[r[0]];
  const prim = r[4], sec = r[5];
  return { i, pi: r[0], p, o: p.o, y: p.y || null, cat: r[1], num: r[2], printed: r[3], prim, sec,
    conf: r[6], st: r[7], dp: r[8], page: r[9], rep: r[10], pic: r[11] || null, code: r[12] || '', round: p.r,
    tPrim: new Set(prim.map(top)), tAll: new Set(prim.concat(sec).map(top)), tags: new Set(prim.concat(sec)) };
});
const TAGGED = ROWS.filter(r => r.st !== 'u');

/* ------------------------------------------------------------ problem keys, and the learner's marks (learn.js) */
// a problem's key is its paper file, category and number, which survive a rebuild of the data; the few rows that share
// all three get their order among those rows added
{ const seen = {}; for (const r of ROWS) { const k = r.p.f + '#' + r.cat + '#' + r.num; seen[k] = (seen[k] || 0) + 1; r.key = seen[k] > 1 ? k + '#' + seen[k] : k; } }
const BY_KEY = {}; for (const r of ROWS) BY_KEY[r.key] = r;
/* corrections from the admin panel (window.CMS.content): laid over the data, never written into it. Only what changes
   no figure is applied: a problem's page, a faulty picture taken down, a note; a paper's note and source link.
   Topic corrections go to the archive first, so the topic figures always stay the archive's own. */
function applyFixes() {
  const c = (window.CMS && window.CMS.content) || {}, pf = c.paper_fixes || {}, qf = c.problem_fixes || {};
  const byFile = {}; for (const p of P) byFile[p.f] = p;
  for (const f in pf) { const p = byFile[f], d = pf[f] || {}; if (!p) continue;
    if (d.note) p.fixNote = d.note;
    if (d.source && /^https?:\/\//.test(d.source)) { if (!p.origUrl) p.origUrl = p.url; p.url = d.source; } }
  for (const k in qf) { const r = BY_KEY[k], d = qf[k] || {}; if (!r) continue;
    if (Number.isInteger(d.page) && d.page > 0) r.page = d.page;
    if (d.hide_picture) { r.pic = null; r.picDown = true; }
    if (d.note) r.fixNote = d.note; }
}
// Solved, attempted and stuck marks need an account (learn.js keeps them); without learn.js, nothing is marked
const L = window.LEARN || null;
const markOf = key => (L ? L.markOf(key) : null);
const CHECK = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle class="ring" cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-width="1.5"/><path class="tick" d="M4.8 8.3l2.2 2.2 4.2-4.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* topic statistics, the same method as the archive's analysis (verified at build time) */
function stats(rows) {
  const n = rows.length, uses = {}, weighted = {}, primN = {}, subs = {};
  for (const r of rows) {
    for (const t of r.tAll) uses[t] = (uses[t] || 0) + 1;
    const pt = Array.from(r.tPrim);
    for (const t of pt) { weighted[t] = (weighted[t] || 0) + 1 / pt.length; primN[t] = (primN[t] || 0) + 1; }
    for (const t of r.tags) if (SUB[t]) subs[t] = (subs[t] || 0) + 1;
  }
  return { n, uses, weighted, primN, subs };
}

/* ------------------------------------------------------------ paper helpers */
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
const HOSTNAME = { 'drive.google.com': 'Google Drive', 'admin.bdpho.org': 'bdpho.org', 'web.archive.org': 'the Internet Archive',
  'artofproblemsolving.com': 'AoPS', 'mathbustle.yolasite.com': 'mathbustle', 'matholympiad.org.bd': 'matholympiad.org.bd' };
function openHref(p, page) {
  if (A.local) return 'papers/' + p.f.split('/').map(encodeURIComponent).join('/') + (page ? '#page=' + page : '');
  return p.url;
}
function openLabel(p) { return A.local ? 'Open paper' : 'Open on ' + (HOSTNAME[host(p.url)] || 'source'); }
/* damaged PDFs (build_data.py's DAMAGED, 2026-12-26): no "Open paper", "Save offline" or title link, only a note.
   p.damaged is 1, or the code of the paper that is a working copy */
const workingCopy = p => (typeof p.damaged === 'string' && A.papers.find(q => q.code === p.damaged && !q.damaged)) || null;
function damagedNote(p) {
  const w = workingCopy(p);
  return '<div class="m damagednote">' + (w
    ? 'This copy is damaged. <a href="' + esc(openHref(w)) + '" data-paper="' + esc(w.f) + '" target="_blank" rel="noopener">A working copy<span class="sr"> of ' + esc(paperHead(w) + ' ' + paperLine(w) + ', ' + catLabel(w.c)) + '</span></a> is available.'
    : 'This file is damaged and does not open. We are looking for a working copy.') + '</div>';
}
function paperHead(p) {
  const parts = [p.o];
  if (p.y) parts.push(String(p.y));
  return parts.join(' ') + (p.ed ? ' (' + ordinal(p.ed) + ')' : '');
}
function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function paperLine(p) { return roundLabel(p.r) + (p.det ? ', ' + p.det : ''); }
const KIND = {
  official: ['Official', 'off'], split: ['Category copy', 'off'], 'split-secondary': ['Secondary source', 'sec'],
  secondary: ['Secondary source', 'sec'], wayback: ['Old official forum', ''], post: ['Official website post', 'off'],
};
/* what a reader needs to know about a file; how it was obtained is in the FAQ */
function provenance(p) { return p.sol ? ['includes official solutions'] : []; }

/* ------------------------------------------------------------ tooltip */
const tip = $('#tip');
function showTip(html, x, y) {
  tip.innerHTML = html; tip.classList.add('on');
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let left = x + 14, topY = y + 14;
  if (left + w > innerWidth - 8) left = x - w - 14;
  if (topY + h > innerHeight - 8) topY = y - h - 14;
  tip.style.left = Math.max(8, left) + 'px'; tip.style.top = Math.max(8, topY) + 'px';
}
function hideTip() { tip.classList.remove('on'); }
addEventListener('scroll', hideTip, { passive: true });

/* info sign: a small (i) button whose facts show on hover, keyboard focus or tap. The facts are also in its
   accessible name, so screen readers read them without opening anything. */
const INFO_ICON = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="4.9" r="1" fill="currentColor"/><path d="M8 7.2v4.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
function infoSign(facts, label) {
  const text = facts.join(' ');
  return '<button type="button" class="info pressable" data-info="' + esc(text) + '" aria-label="' + esc(label + ': ' + text) + '">' + INFO_ICON + '</button>';
}
function showInfo(b) {
  const r = b.getBoundingClientRect();
  showTip(esc(b.dataset.info), r.left - 6, r.bottom - 6);
  b.setAttribute('aria-expanded', 'true');
}
function hideInfo(b) { hideTip(); if (b) b.setAttribute('aria-expanded', 'false'); }
let infoOpen = null;
document.addEventListener('pointerover', e => { const b = e.target.closest('.info[data-info]'); if (b && e.pointerType === 'mouse') { infoOpen = b; showInfo(b); } });
document.addEventListener('pointerout', e => { const b = e.target.closest('.info[data-info]'); if (b && e.pointerType === 'mouse' && !b.contains(e.relatedTarget) && document.activeElement !== b) { hideInfo(b); infoOpen = null; } });
document.addEventListener('focusin', e => { const b = e.target.closest('.info[data-info]'); if (b) { infoOpen = b; showInfo(b); } });
document.addEventListener('focusout', e => { const b = e.target.closest('.info[data-info]'); if (b) { hideInfo(b); infoOpen = null; } });
document.addEventListener('click', e => {
  const b = e.target.closest('.info[data-info]');
  if (b) { e.preventDefault(); if (infoOpen === b && tip.classList.contains('on')) { hideInfo(b); infoOpen = null; } else { infoOpen = b; showInfo(b); } return; }
  if (infoOpen) { hideInfo(infoOpen); infoOpen = null; }   // a tap anywhere else closes it
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && infoOpen) { hideInfo(infoOpen); infoOpen = null; } });

/* ------------------------------------------------------------ segmented control */
function seg(id, options, value, label) {
  return '<div class="seg" role="group" aria-label="' + esc(label) + '" id="' + id + '"><span class="thumb" aria-hidden="true"></span>' +
    options.map(([v, l]) => '<button type="button" class="pressable" data-v="' + esc(v) + '" aria-pressed="' + (v === value) + '">' + esc(l) + '</button>').join('') + '</div>';
}
function placeThumb(el, animate) {
  if (!el) return;
  const on = el.querySelector('[aria-pressed="true"]'), th = el.querySelector('.thumb');
  if (!on || !th) return;
  if (!animate) th.style.transition = 'none';
  // fractional sizes, so the thumb meets the far border exactly (a whole-pixel width left a dark sliver there)
  th.style.width = on.getBoundingClientRect().width + 'px';
  th.style.transform = 'translateX(' + on.offsetLeft + 'px)';
  if (!animate) { th.offsetWidth; th.style.transition = ''; }
}
function bindSeg(el, onPick) {
  el.addEventListener('click', e => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    $$('button', el).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    placeThumb(el, true); onPick(b.dataset.v);
  });
}
addEventListener('resize', () => $$('.seg').forEach(s => placeThumb(s, false)));

const options = (pairs, value) => pairs.map(([v, l]) => '<option value="' + esc(v) + '"' + (String(v) === String(value) ? ' selected' : '') + '>' + esc(l) + '</option>').join('');

/* ------------------------------------------------------------ routing (plain #name hashes) */
const LEARN_VIEWS = L ? Object.keys(L.views) : [];
const VIEWS = ['home', 'papers', 'problems', 'topics', /*staging-only*/'study-plan', /*end-staging-only*/'about', 'faq', 'news', 'settings'].concat(LEARN_VIEWS);
/*staging-only*/
// The study plan is shown only on the staging deployment (Vercel's branch URL contains "-git-staging-")
// and when the site is opened locally; the production site leaves it out.
const PLAN_ON = /-git-staging-/.test(location.hostname) || ['', 'localhost', '127.0.0.1'].includes(location.hostname);
if (!PLAN_ON) $$('[data-nav="study-plan"]').forEach(a => a.remove());
/*end-staging-only*/
let current = null;
// the boxes above a Settings section fill in after it opens: keep the section in place for a moment, unless the reader scrolls
function scrollToSpot(el) {
  let stop = false; const quit = () => { stop = true; };
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(t => addEventListener(t, quit, { once: true, passive: true }));
  [0, 250, 600, 1200].forEach(ms => setTimeout(() => { if (!stop) el.scrollIntoView({ block: 'start' }); }, ms));
  setTimeout(() => { ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(t => removeEventListener(t, quit)); }, 1300);
}
function parseHash() {
  const h = decodeURIComponent(location.hash.slice(1)).toLowerCase();
  /*staging-only*/if (h.startsWith('study-plan')) return { view: PLAN_ON ? 'study-plan' : 'home', tokens: [] };/*end-staging-only*/
  const [v, ...tokens] = h.split('-');
  return { view: VIEWS.includes(v) ? v : 'home', tokens };
}
function setHash(name) {
  try { history.replaceState(null, '', '#' + name); } catch (e) { /* the viewer may not allow it */ }
}
function route() {
  const { view, tokens } = parseHash();
  const changed = view !== current;
  current = view;
  for (const v of VIEWS) $('#v-' + v).classList.toggle('on', v === view);
  document.body.dataset.view = view;
  const navView = ['worksheet', 'test'].includes(view) ? 'problems' : view;   // the Problems menu's own pages
  $$('[data-nav]').forEach(a => { if (a.dataset.nav === navView) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (view === 'papers') { applyPaperTokens(tokens); renderPapers(); }
  if (view === 'problems') { applyProbTokens(tokens); renderProblems(); }
  if (view === 'topics') { applyTopicTokens(tokens); renderTopics(); }
  /*staging-only*/if (view === 'study-plan') renderPlan();/*end-staging-only*/
  if (view === 'about') renderAbout();
  if (view === 'faq') renderFaq();
  if (view === 'news') renderNews(tokens);
  if (LEARN_VIEWS.includes(view)) L.views[view](tokens);
  if (L) { L.tray(); if (view === 'home') L.homePractice(); }
  if (view === 'settings') { syncThemeSeg(); if (!$('#setrep .frow')) renderSetReport(); renderOffline(); }
  pmHere(view);
  const spot = view === 'settings' && { report: '#set-report', codes: '#set-codes', places: '#set-places' }[tokens[0]];
  if (spot === '#set-places') $('#set-places').open = true;
  if (spot) scrollToSpot($(spot));
  else if (changed) scrollTo(0, 0);
  requestAnimationFrame(() => { $$('#v-' + view + ' .seg').forEach(s => placeThumb(s, false)); centreNav(); });
  // the title template and site name can be changed in the admin panel (Global settings)
  const cs = (window.CMS && window.CMS.settings) || {};
  const siteName = cs.site_name || 'Olympiad Paper Archive', tmpl = cs.title_template || '%s - ' + siteName;
  const pageName = { papers: 'Papers', problems: 'Problems', topics: 'Topic frequency', /*staging-only*/'study-plan': 'Study plan', /*end-staging-only*/about: 'About', faq: 'FAQ', news: newsTitle || 'News', settings: 'Settings and help', account: 'Sign in', me: 'My progress', similar: 'Similar problems', set: 'Shared set', test: 'Timed test', myset: 'Saved', worksheet: 'Custom worksheet', collection: 'Collection' }[view];
  document.title = pageName ? tmpl.replace('%s', pageName) : siteName;
  if (changed) countView(view);
}
// one page view for the admin panel's Stats screen (api/hit.js): only the page's name is sent, no cookie is set.
// Not counted: the copy opened from disk, local previews, and browsers that ask not to be tracked. Signed-in staff
// are counted apart from visitors (api/hit.js tells them by their session; migration 0009).
const counting = () => /^https?:$/.test(location.protocol) && !['localhost', '127.0.0.1'].includes(location.hostname) &&
  navigator.doNotTrack !== '1' && !navigator.globalPrivacyControl && !!navigator.sendBeacon;
function countBeacon(body) {
  try { if (counting()) navigator.sendBeacon('/api/hit', JSON.stringify(body)); } catch (e) { /* a lost count does not matter */ }
}
function countView(view) { countBeacon({ page: view.split('-')[0] }); }
// returning visitors, without following anyone: this browser keeps only the (Bangladesh) date of its last visit,
// and once a day sends one word, "new" or how long since it was last here. Nothing that identifies it is sent.
function countReturn() {
  try {
    if (!counting()) return;
    const day = d => new Date(d + 6 * 3600 * 1000).toISOString().slice(0, 10), today = day(Date.now());
    const last = localStorage.getItem('seen-v1');
    if (last === today) return;
    localStorage.setItem('seen-v1', today);
    const gap = /^\d{4}-\d\d-\d\d$/.test(last || '') ? Math.round((Date.parse(today) - Date.parse(last)) / 864e5) : 0;
    countEvent('visit', gap < 1 ? 'new' : gap === 1 ? 'd1' : gap <= 7 ? 'd7' : gap <= 30 ? 'd30' : 'older');
  } catch (e) { /* no storage: not counted */ }
}
// what visitors do, kept only as daily totals (api/hit.js, migration 0012): a paper opened (its file path), whether a
// settled search found anything (never its words), the theme in use, an install. The same rules as countView.
function countEvent(event, key) { countBeacon({ event, key: key || '' }); }
// a paper link carries data-paper (its file path); data-from="problem" when it is opened from one of its problems
const countPaper = e => {
  const a = e.target.closest && e.target.closest('a[data-paper]');
  if (a && (e.type === 'click' || e.button === 1)) countEvent(a.dataset.from === 'problem' ? 'problem_to_paper' : 'paper_opened', a.dataset.paper);
};
document.addEventListener('click', countPaper);
document.addEventListener('auxclick', countPaper);
// a search counts once it has settled (1.5 s without typing), and not again for the same words on the same page
let searchTimer = null, searchLast = '';
function countSearch(page, q, emptySel) {
  clearTimeout(searchTimer);
  const words = page + '|' + q.trim().toLowerCase();
  if (!q.trim()) return;
  searchTimer = setTimeout(() => {
    if (words === searchLast) return;
    searchLast = words;
    countEvent('search', page + (document.querySelector(emptySel) ? '_none' : '_found'));
  }, 1500);
}
addEventListener('hashchange', route);
const navEl = $('#nav');
addEventListener('scroll', () => navEl.classList.toggle('scrolled', scrollY > 4), { passive: true });
// sticky bars sit just under the nav, whose height changes when its links wrap onto a second row on phones.
// Its exact height, rounded down, less 1px: at a fractional zoom or display scale offsetHeight rounds, and a
// sub-pixel gap let the page flicker through between the two bars while scrolling. The bars sit under the nav
// (lower z-index), so the 1px overlap never shows. A ResizeObserver also catches font loads and the account button.
const setNavH = () => document.documentElement.style.setProperty('--navh', Math.max(0, Math.floor(navEl.getBoundingClientRect().height) - 1) + 'px');
addEventListener('resize', setNavH); setNavH();
if (window.ResizeObserver) new ResizeObserver(setNavH).observe(navEl);
// phones: the header slides away while reading down and comes back on any scroll up (site.css .navhide);
// never while its page menu is open or focus is inside it, and always near the top of the page
const navPhone = matchMedia('(max-width: 760px)');
let navLastY = scrollY;
function navHide(on) { document.documentElement.classList.toggle('navhide', on); }
addEventListener('scroll', () => {
  const y = scrollY, dy = y - navLastY;
  if (Math.abs(dy) < 6) return;
  navLastY = y;
  const keep = !navPhone.matches || y < navEl.offsetHeight || navEl.contains(document.activeElement) || !!document.querySelector('#pagemenu.open');
  navHide(!keep && dy > 0);
}, { passive: true });
navEl.addEventListener('focusin', () => navHide(false));
navPhone.addEventListener('change', () => navHide(false));
// on a phone the nav scrolls sideways: fade the edge only while more links are hidden there
/* the Problems menu (#probmenu): hover or focus opens it on a desktop; on a touch screen the first tap on Problems
   opens it and a second tap goes to the page. It sits outside the scrolling link row, placed under the link. */
const probMenu = $('#probmenu');
let probMenuOpen = null;
if (!L) $$('#probmenu [data-feature]').forEach(a => a.remove());   // the copy opened from disk has no accounts
// whichever header link goes to Problems (the admin panel's header menu can replace the built-in links)
const probLinkOf = el => el && el.closest && el.closest('.navlinks a[href="#problems"]');
if (probMenu) {
  const touch = matchMedia('(hover: none)');
  let shut = null, link = null;
  const place = () => {
    const r = link.getBoundingClientRect(), w = Math.min(320, innerWidth - 16);
    probMenu.style.top = Math.round(r.bottom) + 'px';
    probMenu.style.left = Math.round(Math.max(8, Math.min(r.left, innerWidth - w - 8))) + 'px';
    probMenu.style.width = w + 'px';
  };
  const open = (on, el) => {   // also the welcome tour's (learn.js) way to show the menu
    clearTimeout(shut);
    if (on) { link = el || link || $('.navlinks a[href="#problems"]'); if (!link) return; link.setAttribute('aria-haspopup', 'true'); link.setAttribute('aria-controls', 'probmenu'); place(); }
    probMenu.hidden = !on; if (link) link.setAttribute('aria-expanded', String(on));
  };
  const later = () => { clearTimeout(shut); shut = setTimeout(() => open(false), 220); };
  const nav = $('.navlinks');
  nav.addEventListener('mouseover', e => { const a = probLinkOf(e.target); if (a && !touch.matches) open(true, a); });
  nav.addEventListener('mouseout', e => { const a = probLinkOf(e.target); if (a && !touch.matches && !a.contains(e.relatedTarget)) later(); });
  probMenu.addEventListener('mouseenter', () => clearTimeout(shut));
  probMenu.addEventListener('mouseleave', () => { if (!touch.matches) later(); });
  nav.addEventListener('click', e => {
    const a = probLinkOf(e.target); if (!a) return;
    if (touch.matches && probMenu.hidden) { e.preventDefault(); open(true, a); } else open(false);
  });
  nav.addEventListener('keydown', e => { const a = probLinkOf(e.target); if (a && e.key === 'ArrowDown') { e.preventDefault(); open(true, a); probMenu.querySelector('a').focus(); } });
  probMenu.addEventListener('click', e => { if (e.target.closest('a')) open(false); });
  probMenu.addEventListener('keydown', e => {
    const links = $$('a', probMenu), i = links.indexOf(document.activeElement);
    if (e.key === 'Escape') { open(false); if (link) link.focus(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); links[(i + (e.key === 'ArrowDown' ? 1 : links.length - 1)) % links.length].focus(); }
  });
  probMenu.addEventListener('focusout', e => { if (!probMenu.contains(e.relatedTarget) && e.relatedTarget !== link) open(false); });
  document.addEventListener('click', e => { if (!probMenu.hidden && !probMenu.contains(e.target) && !probLinkOf(e.target)) open(false); });
  addEventListener('scroll', () => { if (!probMenu.hidden) open(false); }, { passive: true });
  addEventListener('resize', () => { if (!probMenu.hidden && link) place(); });
  probMenuOpen = on => open(on);
}
const navLinks = $('.navlinks');
const navFade = () => {
  navLinks.classList.toggle('fade-r', navLinks.scrollLeft + navLinks.clientWidth < navLinks.scrollWidth - 2);
  navLinks.classList.toggle('fade-l', navLinks.scrollLeft > 2);
};
function centreNav() {
  const a = navLinks.querySelector('[aria-current="page"]');
  if (!a) { navLinks.scrollLeft = 0; navFade(); return; }
  const box = navLinks.getBoundingClientRect(), r = a.getBoundingClientRect();
  if (r.left < box.left || r.right > box.right) navLinks.scrollLeft += (r.left + r.width / 2) - (box.left + box.width / 2);
  navFade();
}
navLinks.addEventListener('scroll', navFade, { passive: true });
addEventListener('resize', navFade);
requestAnimationFrame(navFade);

/* ============================================================ HOME */
function renderHome() {
  const T = A.totals;
  const tagged = T.BdMO.tagged + T.BdPhO.tagged, listed = T.BdMO.rows + T.BdPhO.rows;
  const ed = T.BdPhO.editions;
  $('#home-facts').innerHTML = '<b>' + fmt(T.BdMO.papers + T.BdPhO.papers) + '</b> papers and <b>' + fmt(tagged) + '</b> problems tagged by topic: BdMO ' +
    T.BdMO.firstYear + ' to ' + T.BdMO.lastYear + ', BdPhO ' + T.BdPhO.firstYear + ' to ' + T.BdPhO.lastYear + '.';

  // straight into the problems: the same ready-made selections as on the Problems page
  $('#home-quick').innerHTML = '<a class="btn line pressable" href="#problems">Browse problems by topic</a>' +
    '<div class="qrow"><span class="qlabel">Or start with</span>' +
    PRESETS.BdMO.slice(0, 2).concat(PRESETS.BdPhO.slice(0, 1)).map(([l, pr]) => {
      const o = PRESETS.BdMO.some(x => x[1] === pr) ? 'BdMO' : 'BdPhO';
      return '<a class="chip qchip pressable" href="#' + presetHash(o, pr) + '">' + esc(l) + (pr.recent ? ' <span class="ct">' + presetYears(o, pr) + '</span>' : '') + '</a>';
    }).join('') + '</div>';

  // where to start: one row per reader, each with a real figure from the archive
  const prim = stats(TAGGED.filter(r => r.o === 'BdMO' && r.cat === 'Primary'));
  const hs = stats(TAGGED.filter(r => r.o === 'BdMO' && r.cat === 'HigherSecondary'));
  const gapCount = A.gaps.BdMO.length + A.gaps.BdPhO.length;
  const sec = TAGGED.filter(r => r.o === 'BdMO' && r.cat === 'Secondary').length, catC = TAGGED.filter(r => r.o === 'BdPhO' && r.cat === 'C').length;
  const chev = '<svg class="chev" width="10" height="16" viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  $('#startlist').innerHTML = [
    /*staging-only*/PLAN_ON && ['#study-plan', 'Students', 'Follow the 12-week plan for BdMO Secondary and BdPhO Category C. It links to ' + fmt(sec) + ' Secondary and ' + fmt(catC) + ' Category C past problems.'],/*end-staging-only*/
    ['#topics', 'Coaches', 'See how the mix shifts with age: arithmetic and logic is in ' + pct(prim.uses.ArithmeticLogic / prim.n) + ' of Primary problems but ' + pct(hs.uses.ArithmeticLogic / hs.n) + ' of Higher Secondary ones.'],
    ['#about', 'Organisers', 'Check the ' + fmt(gapCount) + ' gaps the archive lists, from national papers never found to files truncated at the source.'],
    ['#papers', 'Anyone', 'Browse all ' + fmt(T.BdMO.papers + T.BdPhO.papers) + ' papers by year, round, category and region.'],
  ].filter(Boolean).map(([href, who, text]) => '<li><a class="startrow" href="' + href + '"><span class="who">' + who + '</span><span class="what">' + esc(text) + '</span>' + chev + '</a></li>').join('');

  // coverage matrix: tagged problems per category and year
  const years = []; for (let y = 2004; y <= 2026; y++) years.push(y);
  const cell = {}, papersIn = {};
  for (const r of TAGGED) { if (!r.y) continue; const k = r.o + '|' + r.cat + '|' + r.y; cell[k] = (cell[k] || 0) + 1; (papersIn[k] = papersIn[k] || new Set()).add(r.pi); }
  const bin = n => n >= 180 ? 5 : n >= 120 ? 4 : n >= 60 ? 3 : n >= 25 ? 2 : 1;
  // a year the archive records as missing altogether (no paper of any round or category found): marked, not plain grey
  const gone = new Set();
  for (const o of OLYS) for (const g of A.gaps[o] || []) if (g.s === 'missing' && g.c === 'all categories' && g.r === 'all rounds' && /^\d{4}$/.test(g.y)) gone.add(o + '|' + g.y);
  const m = $('#matrix');
  m.style.gridTemplateColumns = 'minmax(118px, auto) repeat(' + years.length + ', minmax(20px, 1fr))';
  let html = '<div class="corner" aria-hidden="true">Year</div>' + years.map(y => '<div class="yr" aria-hidden="true" title="' + y + '">\'' + String(y).slice(2) + '</div>').join('');
  for (const o of OLYS) {
    html += '<div class="grp"><span>' + (o === 'BdMO' ? 'BdMO, mathematics' : 'BdPhO, physics') + '</span></div>';
    for (const c of A.cats[o]) {
      html += '<div class="rowlab">' + esc(catLabel(c)) + '</div>';
      years.forEach((y, yi) => {
        const k = o + '|' + c + '|' + y, n = cell[k] || 0, d = ' style="--c:' + yi + '"';
        if (!n && gone.has(o + '|' + y)) { html += '<div class="cell gone" aria-hidden="true" title="No ' + o + ' papers found for ' + y + '"' + d + '></div>'; return; }
        if (!n) { html += '<div class="cell empty" aria-hidden="true"' + d + '></div>'; return; }
        const np = papersIn[k].size;
        const lab = o + ' ' + catLabel(c) + ', ' + y + ': ' + plural(n, 'tagged problem') + ' in ' + plural(np, 'paper');
        html += '<button type="button" class="cell b' + bin(n) + '" data-k="' + esc(k) + '" aria-label="' + esc(lab) + '" data-tip="' + esc(lab) + '"' + d + '></button>';
      });
    }
  }
  m.innerHTML = html;
  // on a phone the grid scrolls inside its box: open it at the latest years
  const ms = $('#matrix-scroll'); requestAnimationFrame(() => { ms.scrollLeft = ms.scrollWidth; });
  // the one authored moment: the years fill in from left to right, as the archive did, once, on first view
  if (!reduceMotion && parseHash().view === 'home') {
    m.classList.add('reveal');
    setTimeout(() => m.classList.remove('reveal'), 1400);
  }
  m.addEventListener('click', e => {
    const b = e.target.closest('.cell[data-k]'); if (!b) return;
    const [o, c, y] = b.dataset.k.split('|');
    location.hash = 'problems-' + o.toLowerCase() + '-' + catSlug(c) + '-' + y;
  });
  // keyboard: the grid is one tab stop; the arrow keys move between filled squares, Home and End jump along the row
  const cells = $$('.cell[data-k]', m), readout = $('#matrix-readout');
  const pos = b => { const [o, c, y] = b.dataset.k.split('|'); return { row: o + '|' + c, y: +y }; };
  const rowsOrder = OLYS.flatMap(o => A.cats[o].map(c => o + '|' + c));
  const latest = cells.reduce((a, b) => (pos(b).y > pos(a).y ? b : a), cells[0]);
  cells.forEach(b => { b.tabIndex = b === latest ? 0 : -1; });
  const say = b => { readout.textContent = b ? b.dataset.tip + '. Press Enter to see them.' : readout.dataset.idle; };
  readout.dataset.idle = readout.textContent;
  m.addEventListener('focusin', e => { const b = e.target.closest('.cell[data-k]'); if (b) say(b); });
  m.addEventListener('focusout', () => say(null));
  m.addEventListener('keydown', e => {
    const b = e.target.closest('.cell[data-k]'); if (!b) return;
    const { row, y } = pos(b), ri = rowsOrder.indexOf(row);
    const inRow = r => cells.filter(x => pos(x).row === r).sort((p, q) => pos(p).y - pos(q).y);
    let next = null;
    if (e.key === 'ArrowRight') next = inRow(row).find(x => pos(x).y > y);
    else if (e.key === 'ArrowLeft') next = inRow(row).reverse().find(x => pos(x).y < y);
    else if (e.key === 'Home') next = inRow(row)[0];
    else if (e.key === 'End') next = inRow(row).pop();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      // the nearest filled square in the next row that has one, in the same year if possible
      for (let i = ri + (e.key === 'ArrowDown' ? 1 : -1); i >= 0 && i < rowsOrder.length && !next; i += e.key === 'ArrowDown' ? 1 : -1) {
        const r = inRow(rowsOrder[i]); if (r.length) next = r.reduce((a, x) => Math.abs(pos(x).y - y) < Math.abs(pos(a).y - y) ? x : a, r[0]);
      }
    } else return;
    e.preventDefault();
    if (!next) return;
    b.tabIndex = -1; next.tabIndex = 0; next.focus();
    next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  m.addEventListener('pointerover', e => { const b = e.target.closest('.cell[data-tip]'); if (b && e.pointerType === 'mouse') { showTip(esc(b.dataset.tip), e.clientX, e.clientY); say(b); } });
  m.addEventListener('pointermove', e => { const b = e.target.closest('.cell[data-tip]'); if (b && e.pointerType === 'mouse') showTip(esc(b.dataset.tip), e.clientX, e.clientY); else hideTip(); });
  m.addEventListener('pointerleave', () => { hideTip(); if (!m.contains(document.activeElement)) say(null); });
  $('#qlegend').innerHTML = '<span>Tagged problems:</span>' +
    [['1 to 24', 1], ['25 to 59', 2], ['60 to 119', 3], ['120 to 179', 4], ['180 or more', 5]].map(([l, b]) => '<span><i style="background:var(--q' + b + ')"></i>' + l + '</span>').join('') +
    '<span><i class="empty"></i>none in the archive</span>' +
    (gone.size ? '<span><i class="gone"></i>no papers found for the year (' + esc([...gone].map(k => k.replace('|', ' ')).join(', ')) + ')</span>' : '');

  // olympiad tiles, each with the main-topic split of the class 9 to 10 category
  $('#home-olys').innerHTML = OLYS.map(o => {
    const focus = o === 'BdMO' ? 'Secondary' : 'C';
    const s = stats(TAGGED.filter(r => r.o === o && r.cat === focus));
    const parts = pieParts(o, s);
    const bar = parts.map(pt => '<span style="flex:' + pt.v.toFixed(5) + ';background:' + pt.color + ';color:' + inkOn(pt.color) + '" title="' + esc(pt.label + ': ' + pct(pt.v)) + '">' + (pt.v >= 0.09 ? pct(pt.v) : '') + '</span>').join('');
    const leg = parts.map(pt => '<li><i class="sw" style="background:' + pt.color + '"></i>' + esc(pt.label) + (pt.v < 0.09 ? ' ' + pct(pt.v) : '') + '</li>').join('');
    const cats = A.cats[o].map(c => catLabel(c) + (A.catClasses[c] ? ' (' + A.catClasses[c].charAt(0).toLowerCase() + A.catClasses[c].slice(1) + ')' : '')).join(', ');
    return '<a class="tile pressable" href="#papers-' + o.toLowerCase() + '">' +
      '<h2 class="h2">' + o + ' ' + (o === 'BdMO' ? 'mathematics' : 'physics') + '</h2>' +
      '<p style="margin:8px 0 22px">' + esc(cats) + '.</p>' +
      '<p class="small" style="margin:0;color:var(--ink)"><strong>' + esc(catLabel(focus)) + '</strong>, main topic of ' + fmt(s.n) + ' tagged problems</p>' +
      '<div class="segbar" role="img" aria-label="' + esc(parts.map(pt => pt.label + ' ' + pct(pt.v)).join(', ')) + '">' + bar + '</div>' +
      '<ul class="seglegend">' + leg + '</ul>' +
      '<p class="go">Browse ' + fmt(A.totals[o].papers) + ' ' + o + ' papers</p></a>';
  }).join('');
}
$('#home-search').addEventListener('submit', e => {
  e.preventDefault();
  const q = slashCodes($('#home-q')).trim();
  const lq = cleanQuery(q).q.toLowerCase();
  PS.q = q;
  if (/bdpho|physics/.test(lq)) PS.o = 'BdPhO'; else if (/bdmo|math/.test(lq)) PS.o = 'BdMO';
  else {
    // each search starts afresh: BdMO, unless only BdPhO has papers for it, or only BdPhO has problems for it
    const has = o => paperMatches({ ...PS, o, y: '', r: '', c: '', region: '', kind: '' }).length;
    PS.o = !has('BdMO') && (has('BdPhO') || probQuery(q, 'BdMO').st.o === 'BdPhO') ? 'BdPhO' : 'BdMO';
  }
  PS.y = PS.r = PS.c = PS.region = PS.kind = '';
  PS.keepQ = true;
  const target = '#papers-' + PS.o.toLowerCase();
  if (location.hash === target) route(); else location.hash = target;
});

/* ------------------------------------------------------------ free text -> the Problems view's filters
   "geometry", "2019 circles", "category c mechanics", "junior number theory rajshahi": olympiad, years, category,
   round, topics and subtopics are read from the words; what is left searches the papers' names. */
const SEARCH_STOP = new Set(['and', 'the', 'of', 'in', 'on', 'for', 'about', 'with', 'problem', 'problems', 'paper', 'papers', 'question', 'questions', 'olympiad']);
const stem = w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
const SEARCH_PHRASES = (() => {
  const L = [];
  const add = (text, fn) => { const ws = text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(stem); if (ws.length) L.push([ws, fn]); };
  ['bdpho', 'physics'].forEach(t => add(t, st => { st.o = 'BdPhO'; }));
  ['bdmo', 'math', 'maths', 'mathematics'].forEach(t => add(t, st => { st.o = 'BdMO'; }));
  for (const o of OLYS) for (const c of A.cats[o]) {
    const set = st => { st.c = c; st.o = o; };
    add(catLabel(c), set); add(catSlug(c), set);
    if (c.length === 1) add('cat ' + c, set);
  }
  for (const r of A.rounds) add(r, st => { st.rg = r; });
  for (const t in TOPIC) { const set = st => { if (!st.tops.includes(t)) st.tops.push(t); st.o = TOPIC[t].o; }; add(TOPIC[t].label, set); add(t, set); }
  for (const k in SUB) { const set = st => { st.sub = k; st.o = TOPIC[SUB[k].top].o; }; add(SUB[k].label, set); add(SUB[k].s.replace(/_/g, ' '), set); }
  return L.sort((a, b) => b[0].length - a[0].length);   // the longest phrase wins ("higher secondary" before "secondary")
})();
function probQuery(q, o) {
  q = cleanQuery(q).q;   // typos corrected first, as in every search
  const st = { o, c: '', tops: [], sub: '', y0: '', y1: '', rg: '', q: '' };
  // a code (BDMO/S/REG/DHK/19, or with hyphens) stays whole and sets the olympiad; other words split at punctuation
  const ws = [], left = [], years = [];
  let hit = false;
  for (const t of q.toLowerCase().split(/\s+/).filter(Boolean)) {
    const c = codeWord(t);
    if (c) { left.push(c); st.o = c.startsWith('bdpho/') ? 'BdPhO' : 'BdMO'; hit = true; }
    else ws.push(...t.split(/[^a-z0-9]+/).filter(Boolean));
  }
  for (let i = 0; i < ws.length;) {
    if (/^(19|20)\d\d$/.test(ws[i])) { years.push(ws[i]); i++; hit = true; continue; }
    const m = SEARCH_PHRASES.find(([p]) => p.every((w, j) => stem(ws[i + j] || '') === w));
    if (m) { m[1](st); i += m[0].length; hit = true; continue; }
    if (!SEARCH_STOP.has(ws[i])) left.push(ws[i]);
    i++;
  }
  if (years.length) { years.sort(); st.y0 = years[0]; st.y1 = years[years.length - 1]; }
  if (st.sub) { st.tops = [SUB[st.sub].top]; }
  st.tops = st.tops.filter(t => TOPIC[t].o === st.o);
  if (st.sub && TOPIC[SUB[st.sub].top].o !== st.o) st.sub = '';
  if (st.c && !A.cats[st.o].includes(st.c)) st.c = '';
  st.q = left.join(' ');
  return { st, hit };
}
const probCount = st => { const s = Object.assign({}, QS_CLEAR, st); return baseRows(s).filter(r => topicMatch(r, s)).length; };
// the offer under a paper search that found little: the same words as a problem search
let OFFER = null;
function probOffer(q, o, same) {
  let pq = probQuery(q, o), n = probCount(pq.st);
  const other = OLYS.find(x => x !== o);
  if (!n && !pq.hit) { const alt = probQuery(q, other); const na = probCount(alt.st); if (na) { pq = alt; n = na; } }
  if ((n && n === same) || (!n && same >= 0)) { OFFER = null; return ''; }   // the same problems the papers above hold, or none to offer beside them
  OFFER = n ? pq.st : null;
  return '<p class="proboffer">' + (n ? 'Looking for problems? <a href="#problems" id="pl-probs">' + plural(n, 'problem') + (n === 1 ? ' matches' : ' match') + '</a>.'
    : 'No problems match either.') + '</p>';
}
function bindProbOffer() {
  const a = $('#pl-probs'); if (!a || !OFFER) return;
  a.addEventListener('click', e => {
    e.preventDefault();
    Object.assign(QS, QS_CLEAR, OFFER, { limit: 48 });
    location.hash = 'problems';
    setTimeout(syncProbHash, 0);
  });
}

/* ============================================================ PAPERS */
const PS = { o: 'BdMO', y: '', r: '', c: '', region: '', kind: '', q: '', limit: 150, keepQ: false };
const ROUND_TOKENS = { national: 'National', regional: 'Regional', divisional: 'Divisional', selection: 'Selection', preliminary: 'Preliminary', sample: 'Sample', several: 'Several', unstated: 'Unstated' };
function applyPaperTokens(tokens) {
  if (!tokens.length && PS.keepQ) { PS.keepQ = false; return; }
  const keep = PS.keepQ; PS.keepQ = false;
  if (!tokens.length) return;
  const st = { o: PS.o, y: '', r: '', c: '', region: '', kind: '', q: keep ? PS.q : '', limit: 150 };
  for (const t of tokens) {
    if (t === 'bdmo') st.o = 'BdMO'; else if (t === 'bdpho') st.o = 'BdPhO';
    else if (/^\d{4}$/.test(t)) st.y = t;
    else if (ROUND_TOKENS[t]) st.r = ROUND_TOKENS[t];
    else if (SLUG_CAT[t]) st.c = SLUG_CAT[t];
  }
  Object.assign(PS, st);
}
const searchText = p => (p.o + ' ' + (p.y || '') + ' ' + roundLabel(p.r) + ' ' + (p.det || '') + ' ' + catLabel(p.c) + ' ' + (p.ed ? ordinal(p.ed) : '') + ' ' + p.name).toLowerCase();
P.forEach((p, i) => { p._s = searchText(p); p._i = i; p._w = new Set(p._s.split(/[^a-z0-9]+/)); });
// a word of one or two letters ("C" in "Category C") must match a whole word; a longer one may match part of one
const wordHit = (w, p) => (w.length <= 2 ? p._w.has(w) : p._s.includes(w));
/* the archive's own codes (2026-12-25), such as BDMO/S/REG/DHK/19/Q5: a search word that starts with BDMO or BDPHO
   and a slash or hyphen is a code, in any case. It matches whole parts from the start, so .../Q1 is not .../Q10. On
   Papers a problem's code finds its paper; on Problems a paper's code finds its problems (a problem's code does not
   always start with its file's: a file with several categories) */
const codeWord = w => (/^(bdmo|bdpho)[/-]/.test(w) ? w.replace(/-/g, '/').replace(/\/+$/, '') : null);
const codeHit = (w, code) => { const c = (code || '').toLowerCase(); return c === w || c.startsWith(w + '/'); };
const PAPER_OF_CODE = {}; for (const r of ROWS) if (r.code) PAPER_OF_CODE[r.code.toLowerCase()] = r.pi;
/* a category copy of an all-categories file has no problems of its own: they are tagged on the file it was cut from,
   under codes that start with the copy's code (BDMO/S/REG/DHK/19/Q1 sits in BDMO/ALL/REG/DHK/19). Its row counts
   them by code, and links to them (2026-12-26) */
const BY_CODE = {}; for (const r of TAGGED) if (r.code) { const k = r.code.toLowerCase().replace(/\/[^/]+$/, ''); (BY_CODE[k] = BY_CODE[k] || []).push(r); }
const codeRows = p => (!p.n && p.code && BY_CODE[p.code.toLowerCase()]) || [];
function openCodeProblems(code) {
  SEP_NOTE = { q: null, words: [] };
  const p = P.find(x => x.code === code) || {};
  Object.assign(QS, QS_CLEAR, { o: p.o || QS.o, q: code, limit: 48 });
  location.hash = 'problems';
  setTimeout(syncProbHash, 0);
}
document.addEventListener('click', e => { const a = e.target.closest('[data-pcode]'); if (!a) return; e.preventDefault(); openCodeProblems(a.dataset.pcode); });

/* ------------------------------------------------------------ search corrections (2026-12-26)
   Before a search runs, minor typos are corrected and the page says so (cleanQuery). A code is read part by part
   against the codes that exist: a part written out ("national", "dhaka", "2019", "Q05") or one letter off is put
   right; a part that does not exist gets a tip naming it and what exists in its place. A code typed with both
   hyphens and slashes is changed to slashes in the search box itself (slashCodes). */
const SEARCH_TYPOS = {
  // olympiads
  bmdo: 'bdmo', bdom: 'bdmo', dbmo: 'bdmo', bdmoo: 'bdmo', bdm0: 'bdmo', bpho: 'bdpho', bdpo: 'bdpho', bdpoh: 'bdpho', bpdho: 'bdpho', bdhpo: 'bdpho', dbpho: 'bdpho', bdph0: 'bdpho',
  // places: old spellings and slips
  barisal: 'barishal', chittagong: 'chattogram', chattagram: 'chattogram', chottogram: 'chattogram', comilla: 'cumilla', bogra: 'bogura', jessore: 'jashore',
  rajshai: 'rajshahi', rajshani: 'rajshahi', sylet: 'sylhet', silhet: 'sylhet', mymensing: 'mymensingh', mymenshingh: 'mymensingh', moymonsingh: 'mymensingh',
  rongpur: 'rangpur', dhakka: 'dhaka', daka: 'dhaka', khulana: 'khulna', dinajpure: 'dinajpur', noakhal: 'noakhali', jhalokati: 'jhalokathi', narayangonj: 'narayanganj', gazipure: 'gazipur',
  // topics
  geomtry: 'geometry', geometery: 'geometry', geomatry: 'geometry', geometri: 'geometry', algebar: 'algebra', algerba: 'algebra', algibra: 'algebra',
  combinatorix: 'combinatorics', combinatorcs: 'combinatorics', combanitorics: 'combinatorics', combinotorics: 'combinatorics', combinatrics: 'combinatorics',
  nubmer: 'number', numbr: 'number', numer: 'number', thoery: 'theory', theroy: 'theory', thery: 'theory', arithmatic: 'arithmetic', arithmetics: 'arithmetic',
  mechancis: 'mechanics', mecanics: 'mechanics', electrcity: 'electricity', electricty: 'electricity', elecricity: 'electricity', magnetisim: 'magnetism', magnatism: 'magnetism',
  optcs: 'optics', thermel: 'thermal', termal: 'thermal', modren: 'modern', wavs: 'waves',
  // rounds and categories
  nationl: 'national', natinal: 'national', regionl: 'regional', reginal: 'regional', divisonal: 'divisional', divisinal: 'divisional',
  primay: 'primary', pimary: 'primary', primery: 'primary', junoir: 'junior', junier: 'junior', secondry: 'secondary', seconday: 'secondary', secondery: 'secondary', higer: 'higher', hiegher: 'higher', catagory: 'category', categroy: 'category'
};
const CODE_WORD = {
  1: { primary: 'p', junior: 'j', secondary: 's', highersecondary: 'hs', higher: 'hs', hsc: 'hs', cata: 'a', catb: 'b', catc: 'c', catd: 'd', categorya: 'a', categoryb: 'b', categoryc: 'c', categoryd: 'd' },
  2: { national: 'nat', regional: 'reg', divisional: 'div', selection: 'sel', preliminary: 'pre', sample: 'sam', unstated: 'unk' }
};
const isYearPart = t => /^(\d\d|unk)$/.test(t);
const PLACE_WORD = {};
for (const p of P) if (p.code && p.regions && p.regions.length === 1) {
  const part = p.code.toLowerCase().split('/')[3];
  if (part && !isYearPart(part)) PLACE_WORD[p.regions[0].toLowerCase().replace(/[^a-z0-9]/g, '')] = part;
}
const CODE_KIDS = new Map();   // a code's first parts -> the parts that follow them in some code
for (const c of new Set(P.map(p => p.code).concat(ROWS.map(r => r.code)).filter(Boolean).map(c => c.toLowerCase()))) {
  const parts = c.split('/');
  parts.forEach((x, i) => { const k = parts.slice(0, i).join('/'); if (!CODE_KIDS.has(k)) CODE_KIDS.set(k, new Set()); CODE_KIDS.get(k).add(x); });
}
// edit distance, a swap of two neighbours counting as one
function typoDist(a, b) {
  const d = [];
  for (let i = 0; i <= a.length; i++) d[i] = [i];
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const partKind = (i, parts) => i === 0 ? 'olympiad' : i === 1 ? 'category' : i === 2 ? 'round'
  : parts.slice(3, i).some(isYearPart) ? 'problem number' : isYearPart(parts[i]) || /^\d+$/.test(parts[i]) ? 'year' : 'place or set';
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });
/* one search word that looks like a code -> { code, notes, tip }, or null when it is not a code */
function fixCode(word) {
  const w = word.toLowerCase();
  if (!/[/\\_.|-]/.test(w)) return null;
  const parts = w.split(/[/\\_.|-]+/).filter(Boolean);
  if (!parts.length) return null;
  const notes = [], up = s => s.toUpperCase();
  if (!['bdmo', 'bdpho'].includes(parts[0])) {
    const near = ['bdmo', 'bdpho'].filter(o => typoDist(parts[0], o) <= 1);
    const to = SEARCH_TYPOS[parts[0]] || (near.length === 1 ? near[0] : null);
    if (!to || !['bdmo', 'bdpho'].includes(to)) return null;
    notes.push({ from: up(parts[0]), to: up(to) }); parts[0] = to;
  }
  if (/[\\_.|]|\/\/|--/.test(w)) notes.push({ from: word, to: up(parts.join('/')), sep: 1 });
  let tip = null;
  for (let i = 1; i < parts.length; i++) {
    const before = parts.slice(0, i).join('/'), kids = CODE_KIDS.get(before);
    if (!kids) break;
    let t = parts[i];
    if (kids.has(t)) continue;
    const kind = partKind(i, parts);
    // a year whose round had one paper for every place (BDMO/S/REG/DHK/20 -> BDMO/S/REG/20): the place is dropped
    if (kind === 'year' && i >= 4) {
      const ty = /^(19|20)\d\d$/.test(t) ? t.slice(2) : t, up1 = CODE_KIDS.get(parts.slice(0, i - 1).join('/'));
      if (up1 && up1.has(ty)) {
        const place = parts[i - 1];
        parts.splice(i - 1, 2, ty);
        notes.push({ drop: 1, place: up(place), year: (+ty >= 90 ? '19' : '20') + ty });
        i--; continue;
      }
    }
    const word2 = SEARCH_TYPOS[t] || t;
    const tries = [CODE_WORD[i] && CODE_WORD[i][word2], kind === 'place or set' ? PLACE_WORD[word2] : null,
      /^(19|20)\d\d$/.test(t) ? t.slice(2) : null, /^(q|pos)0+\d/.test(t) ? t.replace(/^(q|pos)0+/, '$1') : null,
      /^(p|problem|prob)\d+$/.test(t) ? t.replace(/^\D+/, 'q') : null].filter(x => x && kids.has(x));
    // one letter off, only for words (a wrong year or number is not guessed)
    const same = [...kids].filter(k => kind !== 'year' && kind !== 'problem number' ? !isYearPart(k) : true);
    const near = /[a-z]/.test(t) && t.length >= 3 && kind !== 'problem number' ? same.filter(k => k.length >= 2 && typoDist(t, k) <= 1) : [];
    const to = tries[0] || (near.length === 1 ? near[0] : null);
    if (to) { notes.push({ from: up(t), to: up(to) }); parts[i] = to; continue; }
    const pool = (kind === 'year' ? same.filter(isYearPart) : kind === 'place or set' ? same.filter(k => !isYearPart(k)) : same);
    const CAT_ORDER = ['p', 'j', 's', 'hs', 'a', 'b', 'c', 'd', 'shs', 'all', 'unk'], co = x => (CAT_ORDER.indexOf(x) + 1) || 99;
    const opts = (pool.length ? pool : [...kids]).sort(kind === 'category' ? (a, b) => co(a) - co(b)   // categories in the site's own order
      : kind === 'problem number' || kind === 'year' ? natural   // numbers and years in order
      : (a, b) => typoDist(t, a) - typoDist(t, b) || natural(a, b));
    // all are kept, eight shown (twelve or fewer: all) and the rest open in the tip; places show eight and link to Help's list of them
    const keep = kind === 'place or set' ? opts.slice(0, 8) : opts.slice(0, 80);
    tip = { word, kind, bad: up(t), after: up(before), opts: keep.map(o => up(before + '/' + o)), more: Math.max(0, opts.length - 8), part: keep.map(up) };
    break;
  }
  return { code: parts.join('/'), notes, tip };
}
// the search that was just changed from hyphens and slashes to slashes, and the one that switched olympiad: their notes
// show while the search stays as it is
let SEP_NOTE = { q: null, words: [] }, SWITCH_NOTE = { q: null, o: '' };
const QCLEAN = new Map();
function cleanQuery(q) {
  q = q || '';
  if (QCLEAN.has(q)) return QCLEAN.get(q);
  const out = [], notes = [], tips = [];
  for (const w of q.split(/\s+/).filter(Boolean)) {
    const lw = w.toLowerCase();
    const c = fixCode(w);
    if (c) { out.push(c.code); notes.push(...c.notes); if (c.tip) tips.push(c.tip); continue; }
    if (SEARCH_TYPOS[lw]) { out.push(SEARCH_TYPOS[lw]); notes.push({ from: w, to: SEARCH_TYPOS[lw] }); continue; }
    out.push(w);
  }
  const r = { q: out.join(' '), notes, tips };
  if (QCLEAN.size > 200) QCLEAN.clear();
  QCLEAN.set(q, r);
  return r;
}
// a code typed with both hyphens and slashes becomes all slashes, in the box itself (same length, so the caret stays)
function slashCodes(el) {
  const v = el.value;
  const words = [];
  const nv = v.replace(/\S+/g, w => (/^[a-z0-9]{3,6}[/-]/i.test(w) && w.includes('-') && w.includes('/') ? (words.push(w.replace(/-/g, '/').toUpperCase()), w.replace(/-/g, '/')) : w));
  if (nv !== v) {
    const a = el.selectionStart, b = el.selectionEnd; el.value = nv; try { el.setSelectionRange(a, b); } catch (e) { /* not focused */ }
    SEP_NOTE = { q: nv, words };
  }
  return nv;
}
// the olympiad of the code in a search, when it has codes of one olympiad only
function codeOlympiad(q) {
  const os = new Set(cleanQuery(q).q.toLowerCase().split(/\s+/).map(w => (/^bdpho\//.test(w) ? 'BdPhO' : /^bdmo\//.test(w) ? 'BdMO' : '')).filter(Boolean));
  return os.size === 1 ? [...os][0] : '';
}
// what was corrected, and the tips for a code that does not exist
function queryNotes(q) {
  const c = cleanQuery(q);
  const bits = [];
  // one short line for the switch and every correction; the box already shows hyphens changed to slashes
  const drops = c.notes.filter(n => n.drop), said = [];
  if (SWITCH_NOTE.q === q) said.push('Switched to ' + esc(SWITCH_NOTE.o) + '.');
  if (c.notes.length) said.push('Showing results for "' + esc(c.q.split(' ').map(w => (w.includes('/') ? w.toUpperCase() : w)).join(' ')) + '".' +
    drops.map(n => ' There\'s no separate ' + esc(n.place) + ' paper for ' + esc(n.year) + '.').join(''));
  if (said.length) bits.push('<p class="qnote">' + said.join(' ') + '</p>');
  for (const t of c.tips) bits.push('<p class="qtip">No results found for ' + esc(t.kind) + ': "' + esc(t.bad) + '" after <span class="code">' + esc(t.after) + '</span>. Try: <span class="qtries">' +
    t.opts.map((o, i) => '<button type="button" class="chip pressable" data-qfrom="' + esc(t.word) + '" data-qto="' + esc(o) + '" title="Search for ' + esc(o) + '"' + (i >= 8 && t.opts.length > 12 ? ' hidden' : '') + '>' + esc(t.part[i]) + '</button>').join(' ') +
    (t.more && (t.kind === 'place or set' || t.opts.length > 12) ? ' ' + (t.kind === 'place or set' ? '<a href="#settings-places">and ' + t.more + ' more</a>'
      : '<button type="button" class="qmore">and ' + t.more + ' more</button>') : '') + '</span></p>');
  return bits.join('');
}
// a tip's suggestion replaces the word in the search box it came from, and searches again
document.addEventListener('click', e => {
  const more = e.target.closest('.qmore');   // a tip's rest opens in place
  if (more) { more.parentElement.querySelectorAll('[hidden]').forEach(x => { x.hidden = false; }); more.remove(); return; }
  const b = e.target.closest('[data-qfrom]'); if (!b) return;
  let box = b.parentElement; while (box && !box.querySelector('input[type="search"]')) box = box.parentElement;
  const el = box && box.querySelector('input[type="search"]'); if (!el) return;
  el.value = el.value.split(/(\s+)/).map(t => (t === b.dataset.qfrom ? b.dataset.qto : t)).join('');
  el.focus(); el.setSelectionRange(el.value.length, el.value.length);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
function paperMatches(s) {
  const words = cleanQuery(s.q).q.toLowerCase().split(/\s+/).filter(w => w && !['bdmo', 'bdpho', 'paper', 'papers', 'question', 'questions'].includes(w));
  const codes = words.map(codeWord);
  return P.filter(p => p.o === s.o &&
    (!s.y || (s.y === 'none' ? !p.y : String(p.y) === s.y)) &&
    (!s.r || p.r === s.r) && (!s.c || p.c === s.c) &&
    (!s.region || (p.regions || []).includes(s.region)) &&
    (!s.kind || (s.kind === 'official' ? ['official', 'post'].includes(p.kind) : s.kind === 'split' ? p.kind.startsWith('split') : ['secondary', 'split-secondary', 'wayback'].includes(p.kind))) &&
    words.every((w, i) => codes[i] ? codeHit(codes[i], p.code) || (p.code && codes[i].startsWith(p.code.toLowerCase() + '/') && !/^c\d+(\/|$)/.test(codes[i].slice(p.code.length + 1))) || PAPER_OF_CODE[codes[i]] === p._i : wordHit(w, p)));
}
// the search panels say that codes can be searched, and link to the Help page's explanation
// Help's list of every place code with its name, from the papers' codes and regions (BdMO only: BdPhO uses sets)
(() => {
  const el = $('#place-codes'); if (!el) return;
  const m = new Map();
  for (const p of P) {
    const x = (p.code || '').split('/'), part = x[3];
    if (x[0] !== 'BDMO' || !part || isYearPart(part.toLowerCase()) || !(p.regions || []).length) continue;
    if (!m.has(part)) m.set(part, new Set());
    p.regions.forEach(r => m.get(part).add(r));
  }
  el.innerHTML = [...m].sort((a, b) => natural(a[0], b[0])).map(([c, rs]) => '<span><span class="code">' + esc(c) + '</span> ' + esc([...rs].join(', ')) + '</span>').join('');
})();
const CODE_TIP = '<p class="codetip"><span>You can also search by code, such as <span class="code">BDMO/S/REG/DHK/19</span>.</span> <a class="btn ghost sm pressable" href="#settings-codes">See how codes work</a></p>';
const PHONE = matchMedia('(max-width: 640px)');
PHONE.addEventListener('change', () => { if ($('#paper-filters') && $('#paper-filters').children.length) renderPaperFilters(); });
function renderPaperFilters() {
  const mine = P.filter(p => p.o === PS.o);
  const years = Array.from(new Set(mine.map(p => p.y).filter(Boolean))).sort((a, b) => b - a);
  const hasNone = mine.some(p => !p.y);
  const rounds = A.rounds.filter(r => mine.some(p => p.r === r));
  const cats = A.cats[PS.o].concat(['SecHS', 'all', 'unk']).filter(c => mine.some(p => p.c === c));
  const regionCount = {};
  mine.forEach(p => (p.regions || []).forEach(g => { regionCount[g] = (regionCount[g] || 0) + 1; }));
  const regions = Object.keys(regionCount).sort();
  $('#paper-filters').innerHTML =
    seg('pf-o', [['BdMO', 'BdMO'], ['BdPhO', 'BdPhO']], PS.o, 'Olympiad') +
    // on phones the lists fold under "Filters" (open while one is set); wider screens show them in the row as before
    (PHONE.matches ? '<details class="pfmore" id="pf-more"' + (PS.moreOpen || [PS.y, PS.r, PS.c, PS.region, PS.kind].some(Boolean) ? ' open' : '') + '><summary>Filters' +
      (() => { const n = [PS.y, PS.r, PS.c, PS.region, PS.kind].filter(Boolean).length; return n ? ' <span class="ct">' + n + ' on</span>' : ''; })() + '</summary><div class="pfsel">' : '') +
    '<label class="sr" for="pf-y">Year</label><select id="pf-y">' + options([['', 'All years']].concat(years.map(y => [String(y), PS.o === 'BdPhO' ? y + ' (' + ordinal(mine.find(p => p.y === y).ed) + ')' : String(y)])).concat(hasNone ? [['none', 'Year not stated']] : []), PS.y) + '</select>' +
    '<label class="sr" for="pf-r">Round</label><select id="pf-r">' + options([['', 'All rounds']].concat(rounds.map(r => [r, roundLabel(r)])), PS.r) + '</select>' +
    '<label class="sr" for="pf-c">Category</label><select id="pf-c">' + options([['', 'All categories']].concat(cats.map(c => [c, catWithClasses(c)])), PS.c) + '</select>' +
    (regions.length ? '<label class="sr" for="pf-g">Region</label><select id="pf-g">' + options([['', 'All regions']].concat(regions.map(g => [g, g + ' (' + regionCount[g] + ')'])), PS.region) + '</select>' : '') +
    (PS.o === 'BdMO' ? '<label class="sr" for="pf-k">Source</label><select id="pf-k">' + options([['', 'All sources'], ['official', 'Official files'], ['split', 'Category copies'], ['secondary', 'Secondary sources']], PS.kind) + '</select>' : '') + (PHONE.matches ? '</div></details>' : '') +
    '<label class="sr" for="pf-q">Search papers</label><input class="input" id="pf-q" type="search" placeholder="Search, or a code" value="' + esc(PS.q) + '" autocomplete="off" enterkeyhint="search">' +
    '<button type="button" class="btn ghost sm pressable" id="pf-clear">Clear</button>' + CODE_TIP + '<div class="qnotes" id="pf-qnote" aria-live="polite"></div>';
  bindSeg($('#pf-o'), v => { PS.o = v; PS.y = PS.r = PS.c = PS.region = PS.kind = ''; PS.limit = 150; syncPaperHash(); renderPapers(); });
  for (const [id, key] of [['#pf-y', 'y'], ['#pf-r', 'r'], ['#pf-c', 'c'], ['#pf-g', 'region'], ['#pf-k', 'kind']]) {
    const el = $(id); if (el) el.addEventListener('change', () => { PS[key] = el.value; PS.limit = 150; syncPaperHash(); renderPaperList(); });
  }
  let t = null;
  $('#pf-q').addEventListener('input', e => { countSearch('papers', e.target.value, '#paper-list .empty-state'); clearTimeout(t); t = setTimeout(() => {
    PS.q = slashCodes(e.target); PS.limit = 150;
    const co = codeOlympiad(PS.q);   // a code of the other olympiad switches to it, and the page says so
    if (co && co !== PS.o) {
      PS.o = co; PS.y = PS.r = PS.c = PS.region = PS.kind = ''; SWITCH_NOTE = { q: PS.q, o: co };
      syncPaperHash(); renderPapers();
      const el = $('#pf-q'); el.focus(); el.setSelectionRange(el.value.length, el.value.length);
    } else renderPaperList();
  }, 120); });
  $('#pf-clear').addEventListener('click', () => { PS.y = PS.r = PS.c = PS.region = PS.kind = PS.q = ''; PS.limit = 150; syncPaperHash(); renderPapers(); });
  placeThumb($('#pf-o'), false);
  if ($('#pf-more')) $('#pf-more').addEventListener('toggle', e => { PS.moreOpen = e.target.open; });
}
function syncPaperHash() {
  const t = ['papers', PS.o.toLowerCase()];
  if (PS.y && PS.y !== 'none') t.push(PS.y);
  if (PS.r) t.push(PS.r.toLowerCase());
  if (PS.c && SLUG_CAT[catSlug(PS.c)]) t.push(catSlug(PS.c));
  setHash(t.join('-'));
}
function renderPapers() { renderPaperFilters(); renderPaperList(); }
function renderPaperList() {
  const list = paperMatches(PS);
  const catOrder = c => { const i = A.cats[PS.o].indexOf(c); return i < 0 ? 9 : i; };
  list.sort((a, b) => (b.y || 0) - (a.y || 0) || A.rounds.indexOf(a.r) - A.rounds.indexOf(b.r) ||
    (a.det || '').localeCompare(b.det || '', 'en', { numeric: true }) || catOrder(a.c) - catOrder(b.c) || a.name.localeCompare(b.name));
  $('#paper-count').textContent = plural(list.length, 'paper');
  // a category copy's problems are counted by code, once, even when the file they are tagged on is listed too
  const inList = new Set(list.map(p => p._i)), extra = new Set();
  list.forEach(p => codeRows(p).forEach(r => { if (!inList.has(r.pi)) extra.add(r.i); }));
  const tagged = list.reduce((s, p) => s + p.n, 0) + extra.size;
  if ($('#pf-qnote')) $('#pf-qnote').innerHTML = queryNotes(PS.q);
  $('#paper-hint').textContent = list.length ? fmt(tagged) + ' tagged problems' + (list.length > 1 ? ' in these papers.' : '.') : '';
  const savable = list.filter(p => !p.damaged);   // a damaged PDF is never saved, nor counted in the size
  const unsaved = SW_OK ? savable.filter(p => !SAVED.has(paperPath(p))) : [];
  $('#paper-save').innerHTML = SW_OK && savable.length && list.length <= 120 ? (unsaved.length
    ? '<button type="button" class="btn ghost sm pressable" id="pl-saveall">' + (unsaved.length === 1 && savable.length === 1 ? 'Save offline' : 'Save ' + (unsaved.length === savable.length ? 'all ' : 'the other ') + plural(unsaved.length, 'paper') + ' offline') + ' (' + sizeText(unsaved.reduce((a, p) => a + (p.size || 0), 0)) + ')</button>'
    : '<span class="small muted">All saved offline</span>') : '';
  const sa = $('#pl-saveall');
  if (sa) sa.addEventListener('click', () => { sa.disabled = true; sa.textContent = 'Saving...'; savePapers(unsaved, (ok, n) => { renderPaperList(); if (ok < n) $('#paper-save').insertAdjacentHTML('beforeend', '<span class="small warnline"> ' + (n - ok) + ' could not be saved (no connection?).</span>'); }); });
  const offer = PS.q.trim() && list.length <= 3 ? probOffer(PS.q, PS.o, list.length ? tagged : -1) : '';
  if (!list.length) {
    $('#paper-list').innerHTML = '<div class="empty-state"><p>' + (PS.q ? 'No papers found for "' + esc(PS.q.trim()) + '".' : 'No papers match these filters.') + '</p>' + offer +
      '<button type="button" class="btn ghost pressable" id="pl-reset">Clear filters</button></div>';
    $('#pl-reset').addEventListener('click', () => $('#pf-clear').click());
    bindProbOffer();
    $('#paper-more').innerHTML = '';
    return;
  }
  const shown = list.slice(0, PS.limit);
  const groups = [];
  for (const p of shown) {
    const g = p.y ? String(p.y) : (p.group === 'secondary-undated' ? 'nosort' : 'none');
    if (!groups.length || groups[groups.length - 1].k !== g) groups.push({ k: g, items: [] });
    groups[groups.length - 1].items.push(p);
  }
  const total = {}; list.forEach(p => { const g = p.y ? String(p.y) : (p.group === 'secondary-undated' ? 'nosort' : 'none'); total[g] = (total[g] || 0) + 1; });
  $('#paper-list').innerHTML = offer + groups.map(g => {
    const first = g.items[0];
    const head = g.k === 'nosort' ? 'Secondary-source files, not sorted by year' : g.k === 'none' ? 'Sample questions, edition not stated' : g.k;
    const sub = (first.ed && g.k !== 'none' ? ordinal(first.ed) + ' BdPhO, ' : '') + plural(total[g.k], 'paper');
    return '<section class="yeargroup"><h2 class="h2">' + esc(head) + ' <span class="muted">' + esc(sub) + '</span></h2><ul class="rows">' +
      g.items.map(paperRow).join('') + '</ul></section>';
  }).join('');
  $('#paper-more').innerHTML = list.length > PS.limit ? '<button type="button" class="btn ghost pressable" id="pl-more">Show ' + fmt(Math.min(150, list.length - PS.limit)) + ' more of ' + fmt(list.length - PS.limit) + '</button>' : '';
  const more = $('#pl-more'); if (more) more.addEventListener('click', () => { PS.limit += 150; renderPaperList(); });
  bindProbOffer();
}
function paperRow(p) {
  const idx = p._i;
  const [kl, kc] = KIND[p.kind];
  // the badge only appears when it changes how much to trust the file: official is the default
  const badge = kc === 'off' ? '' : '<span class="badge ' + kc + '">' + esc(kl) + '</span>';
  const byCode = codeRows(p);
  const bits = provenance(p).concat(p.n ? [] : byCode.length ? ['problems tagged in ' + P[byCode[0].pi].code]
    : [p.copies ? 'problems are listed under each category' : 'no tagged problems']);
  // the paper's name opens it too (on phones it is the only way, which keeps each row to two lines; 2026-12-20)
  const title = esc(paperLine(p)) + ' <span class="cat">' + esc(catLabel(p.c)) + '</span>';
  return '<li class="prow' + (p.damaged ? ' is-damaged' : '') + '"><div><div class="t">' + (p.damaged ? '<span class="plink">' + title + '</span>'
      : '<a class="plink" href="' + esc(openHref(p)) + '" data-paper="' + esc(p.f) + '" target="_blank" rel="noopener" title="' + esc(openLabel(p)) + '">' + title + '</a>') + '</div>' +
    (badge || bits.length || p.code ? '<div class="m">' + (p.code ? '<span class="code" title="This archive\'s own code for the paper">' + esc(p.code) + '</span>' : '') + badge + esc(bits.join(', ').replace(/^./, c => c.toUpperCase())) + '</div>' : '') +
    (p.damaged ? damagedNote(p) : '') +
    (p.note ? '<div class="m fixnote"><strong>Note:</strong> ' + esc(p.note) + '</div>' : '') +   // build_data.py's PAPER_NOTES
    (p.fixNote ? '<div class="m fixnote"><strong>Correction:</strong> ' + esc(p.fixNote) + '</div>' : '') + '</div>' +
    // where the paper was first published sits with the actions, so a row without notes stays one line
    '<div class="acts">' + (p.n ? '<a class="tlink" href="#problems-p' + idx + '">' + plural(p.n, 'problem') + '</a>'
      : byCode.length ? '<a class="tlink" href="#problems" data-pcode="' + esc(p.code) + '">' + plural(byCode.length, 'problem') + '</a>' : '') +
      (A.local || p.damaged ? '<a class="srclk" href="' + esc(p.url) + '" target="_blank" rel="noopener" title="Where it was published">Source<span class="sr">: where ' + esc(paperHead(p) + ' ' + paperLine(p) + ', ' + catLabel(p.c)) + ' was published</span></a>' : '') +
    (p.damaged ? '' : '<a class="btn ghost sm pressable openbtn" tabindex="-1" href="' + esc(openHref(p)) + '" data-paper="' + esc(p.f) + '" target="_blank" rel="noopener" title="' + esc(openLabel(p)) + '">' + (A.local ? 'Open paper' : 'Open') + '<span class="sr"> ' + esc(paperHead(p) + ' ' + paperLine(p) + ', ' + catLabel(p.c) + ', ' + openLabel(p).toLowerCase()) + '</span></a>' + saveBtn(p)) + '</div></li>';
}

/* ============================================================ PROBLEMS */
/* tops: the chosen topics. One topic can narrow to a subtopic. Two or more combine, in one of two ways:
   mode 'all'   = the problem uses every chosen topic, and may use others;
   mode 'exact' = its topics are exactly the chosen ones (the archive's own definition of a topic combination). */
const QS = { o: 'BdMO', c: '', tops: [], mode: 'all', sub: '', y0: '', y1: '', rg: '', region: '', q: '', main: false, hideRep: false, pics: false, status: '', paper: null, sort: 'new', limit: 48 };
const QS_CLEAR = { c: '', tops: [], mode: 'all', sub: '', y0: '', y1: '', rg: '', region: '', q: '', main: false, hideRep: false, pics: false, status: '', paper: null, sort: 'new' };
/* ready-made starting points; "recent" means the last five years the archive holds for that olympiad */
const LAST_YEAR = {}; for (const o of OLYS) LAST_YEAR[o] = Math.max(...TAGGED.filter(r => r.o === o && r.y).map(r => r.y));
const PRESETS = {
  BdMO: [['Recent Junior geometry', { c: 'Junior', tops: ['Geometry'], recent: true }], ['Recent Secondary', { c: 'Secondary', recent: true }],
         ['Secondary national rounds', { c: 'Secondary', rg: 'National' }], ['Primary warm-ups', { c: 'Primary', recent: true }]],
  BdPhO: [['Recent Category C mechanics', { c: 'C', tops: ['Mechanics'], recent: true }], ['Recent Category C', { c: 'C', recent: true }],
          ['Category C national rounds', { c: 'C', rg: 'National' }]],
};
const presetState = (o, pr) => Object.assign({}, QS_CLEAR, { c: pr.c || '', tops: (pr.tops || []).filter(t => TOPIC[t]), rg: pr.rg || '',
  y0: pr.recent ? String(LAST_YEAR[o] - 4) : '', y1: '' });
const presetYears = (o, pr) => pr.recent ? (LAST_YEAR[o] - 4) + ' to ' + LAST_YEAR[o] : '';
const presetName = (o, l, pr) => l + (pr.recent ? ', ' + presetYears(o, pr) : '');
function presetHash(o, pr) {
  const t = ['problems', o.toLowerCase()];
  if (pr.c) t.push(catSlug(pr.c));
  (pr.tops || []).forEach(x => t.push(x.toLowerCase()));
  if (pr.recent) t.push('from' + (LAST_YEAR[o] - 4));
  if (pr.rg) t.push(pr.rg.toLowerCase());
  return t.join('-');
}
const sameState = (a, b) => ['c', 'mode', 'sub', 'y0', 'y1', 'rg', 'region', 'q', 'main', 'hideRep', 'pics', 'status', 'sort'].every(k => a[k] === b[k]) && a.paper === b.paper && a.tops.join() === b.tops.join();
const activeFilters = s => !!(s.c || s.tops.length || s.sub || s.y0 || s.y1 || s.rg || s.region || s.q || s.main || s.hideRep || s.pics || s.status || s.paper !== null || s.sort !== 'new');
const TOP_ORDER = t => TOPIC[t].i;
/* the round filter: one round as the paper prints it, or regional and divisional together */
const REGDIV = 'RegionalDivisional';
const roundOk = (r, rg) => !rg || (rg === REGDIV ? ROUND_GROUP[r.round] === 'Regional' : r.round === rg);
const roundName = rg => rg === REGDIV ? 'Regional and divisional' : rg === 'Unstated' ? 'Round not stated' : roundLabel(rg);
const ROUND_SLUG = { regdiv: REGDIV }; for (const r of A.rounds) ROUND_SLUG[r.toLowerCase()] = r;
const qWords = q => (q || '').toLowerCase().split(/\s+/).filter(w => w && !['bdmo', 'bdpho', 'paper', 'papers', 'problem', 'problems'].includes(w));
/* a paper opened from the Papers list: its year, round, region and (for a category copy) category become the filters */
function paperFilters(pi) {
  const p = P[pi], rows = TAGGED.filter(r => r.pi === pi);
  return { y0: p.y ? String(p.y) : '', y1: p.y ? String(p.y) : '', rg: p.r || '', region: (p.regions || [])[0] || '',
    c: A.cats[p.o].includes(p.c) && rows.every(r => r.cat === p.c) ? p.c : '' };
}
function applyProbTokens(tokens) {
  if (!tokens.length) return;
  const st = { o: QS.o, c: '', tops: [], mode: 'all', sub: '', y0: '', y1: '', rg: '', region: '', q: '', main: false, hideRep: false, pics: QS.pics, status: QS.status, paper: null, sort: 'new', limit: 48 };
  for (const t of tokens) {
    if (t === 'bdmo') st.o = 'BdMO'; else if (t === 'bdpho') st.o = 'BdPhO';
    else if (/^\d{4}$/.test(t)) st.y0 = st.y1 = t;
    else if (/^from\d{4}$/.test(t)) st.y0 = t.slice(4);
    else if (/^to\d{4}$/.test(t)) st.y1 = t.slice(2);
    else if (/^p\d+$/.test(t) && P[+t.slice(1)]) { st.paper = +t.slice(1); st.o = P[st.paper].o; Object.assign(st, paperFilters(st.paper)); QS.moreOpen = true; }
    else if (SLUG_CAT[t]) st.c = SLUG_CAT[t];
    else if (SLUG_TOPIC[t]) { if (!st.tops.includes(SLUG_TOPIC[t])) st.tops.push(SLUG_TOPIC[t]); }
    else if (SLUG_SUB[t]) { st.sub = SLUG_SUB[t]; st.tops = [SUB[st.sub].top]; }
    else if (t === 'only') st.mode = 'exact';
    else if (ROUND_SLUG[t]) st.rg = ROUND_SLUG[t];
  }
  if (st.tops.length > 1) st.sub = '';
  st.tops.sort((a, b) => TOP_ORDER(a) - TOP_ORDER(b));
  if (st.c && !A.cats[st.o].includes(st.c)) st.o = OLYS.find(o => A.cats[o].includes(st.c));
  if (st.tops.length && TOPIC[st.tops[0]].o !== st.o) st.o = TOPIC[st.tops[0]].o;
  Object.assign(QS, st);
}
function syncProbHash() {
  const t = ['problems', QS.o.toLowerCase()];
  if (QS.paper !== null) { setHash('problems-p' + QS.paper); return; }
  if (QS.c) t.push(catSlug(QS.c));
  if (QS.sub) t.push(SUB[QS.sub].s.replace(/_/g, ''));
  else QS.tops.forEach(x => t.push(x.toLowerCase()));
  if (QS.tops.length > 1 && QS.mode === 'exact') t.push('only');
  if (QS.y0 && QS.y0 === QS.y1) t.push(QS.y0);
  else { if (QS.y0) t.push('from' + QS.y0); if (QS.y1) t.push('to' + QS.y1); }
  if (QS.rg) t.push(QS.rg === REGDIV ? 'regdiv' : QS.rg.toLowerCase());
  setHash(t.join('-'));
}
function selectionLabel(s) {
  if (s.sub) return SUB[s.sub].label;
  if (!s.tops.length) return 'All topics';
  const names = s.tops.map(t => TOPIC[t].label);
  if (names.length === 1) return names[0];
  const low = names.map((n, i) => i ? n.toLowerCase() : n);
  const list = low.slice(0, -1).join(', ') + ' and ' + low[low.length - 1];
  if (s.mode === 'exact') return list + ' only,';
  return list + ' together,';
}
function baseRows(s, ignore) {
  return TAGGED.filter(r => r.o === s.o &&
    (s.paper === null || r.pi === s.paper) &&
    (ignore === 'c' || !s.c || r.cat === s.c) &&
    (!s.y0 || (r.y && r.y >= +s.y0)) && (!s.y1 || (r.y && r.y <= +s.y1)) &&
    roundOk(r, s.rg) &&
    (!s.region || (r.p.regions || []).includes(s.region)) &&
    (!s.q || qWords(cleanQuery(s.q).q).every(w => { const c = codeWord(w); return c ? codeHit(c, r.code) || codeHit(c, r.p.code) : wordHit(w, r.p); })) &&
    (!s.hideRep || !r.rep) &&
    (!s.pics || r.pic) &&
    (!s.status || (s.status === 'none' ? !markOf(r.key) : markOf(r.key) === s.status)));
}
function topicMatch(r, s) {
  if (s.sub) return s.main ? r.prim.includes(s.sub) : r.tags.has(s.sub);
  if (!s.tops.length) return true;
  const have = s.main ? r.tPrim : r.tAll;
  if (!s.tops.every(t => have.has(t))) return false;
  return s.mode !== 'exact' || s.tops.length < 2 || have.size === s.tops.length;
}
/* the most frequent exact combinations of two topics among these rows */
function commonPairs(rows, n) {
  const c = {};
  for (const r of rows) if (r.tAll.size === 2) { const k = Array.from(r.tAll).sort((a, b) => TOP_ORDER(a) - TOP_ORDER(b)).join('+'); c[k] = (c[k] || 0) + 1; }
  return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, n);
}
/* the filters panel; Problems uses it with QS, and the Worksheet and Timed test pages (learn.js) with their own state.
   S: the filter state; BOX: the panel's selector; onChange(how): called after a change ('q' for typing in the search);
   share: show "Share this view" (Problems only). Only one panel is drawn at a time: the ids inside are shared. */
function renderProbFilters(S = QS, BOX = '#prob-filters', onChange = probChanged, share = true) {
  $$('.filters').forEach(b => { if (!b.matches(BOX)) b.innerHTML = ''; });
  const pool = baseRows(S, 'c');
  const catCount = {}; pool.forEach(r => { catCount[r.cat] = (catCount[r.cat] || 0) + 1; });
  const inCat = S.c ? pool.filter(r => r.cat === S.c) : pool;
  const topCount = {}; inCat.forEach(r => (S.main ? r.tPrim : r.tAll).forEach(t => { topCount[t] = (topCount[t] || 0) + 1; }));
  const years = Array.from(new Set(TAGGED.filter(r => r.o === S.o && r.y).map(r => r.y))).sort((a, b) => a - b);
  const one = S.tops.length === 1 ? S.tops[0] : '';
  const subs = one ? (A.subtopics[one] || []) : [];
  const subCount = {}; if (subs.length) inCat.forEach(r => r.tags.forEach(t => { if (SUB[t] && SUB[t].top === one) subCount[t] = (subCount[t] || 0) + 1; }));
  const pairs = commonPairs(inCat, 4);
  const mineRows = TAGGED.filter(r => r.o === S.o);
  const roundOpts = A.rounds.filter(g => mineRows.some(r => r.round === g));
  if (roundOpts.includes('Regional') && roundOpts.includes('Divisional')) roundOpts.splice(roundOpts.indexOf('Regional'), 0, REGDIV);
  const regionOpts = Array.from(new Set(mineRows.flatMap(r => r.p.regions || []))).sort();
  if (S.region && !regionOpts.includes(S.region)) regionOpts.push(S.region);
  const pairKey0 = S.tops.length === 2 && S.mode === 'exact' ? S.tops.join('+') : '';
  const moreActive = [S.y0, S.y1, S.rg, S.region, S.q, S.main, S.hideRep, S.pics, S.sort !== 'new', pairKey0, S.status].filter(Boolean).length;
  if (S.moreOpen === undefined) S.moreOpen = moreActive > 0;
  const presets = PRESETS[S.o].map(([l, pr]) => { const st = presetState(S.o, pr); return '<button type="button" class="chip pressable" data-preset="' + esc(l) + '" aria-pressed="' + sameState(S, st) + '">' + esc(l) + (pr.recent ? ' <span class="ct">' + presetYears(S.o, pr) + '</span>' : '') + '</button>'; }).join('');
  const catKey = A.cats[S.o].filter(c => catClasses(c)).map(c => catLabel(c) + ': ' + catClasses(c)).join('; ');
  const paperChip = S.paper !== null ? '<div class="note papernote"><span>Showing one paper: <strong>' +
    esc(paperHead(P[S.paper]) + ' ' + paperLine(P[S.paper]) + ', ' + catLabel(P[S.paper].c)) + '</strong></span><button type="button" class="btn ghost sm pressable" id="qf-unpaper">Show all papers</button></div>' : '';
  const pairKey = S.tops.length === 2 && S.mode === 'exact' ? S.tops.join('+') : '';
  $(BOX + '').innerHTML = paperChip +
    '<div class="frow">' + seg('qf-o', [['BdMO', 'BdMO'], ['BdPhO', 'BdPhO']], S.o, 'Olympiad') + (share && L ? L.shareButton() : '') + '</div>' +
    '<div><p class="flabel" style="margin:0 0 8px">Start here</p><div class="chips qpresets" role="group" aria-label="Ready-made selections">' + presets + '</div></div>' +
    '<div><p class="flabel" style="margin:0 0 8px">Category' + (catKey ? ' ' + infoSign(catKey.split('; ').map(x => x + '.'), 'Which classes each category is for') : '') + '</p><div class="chips" role="group" aria-label="Category">' +
      [['', 'All']].concat(A.cats[S.o].map(c => [c, catLabel(c)])).map(([c, l]) =>
        '<button type="button" class="chip pressable" data-c="' + esc(c) + '" aria-pressed="' + (S.c === c) + '">' + esc(l) + ' <span class="ct">' + fmt(c ? (catCount[c] || 0) : pool.length) + '</span></button>').join('') +
    '</div></div>' +
    '<div><p class="flabel" style="margin:0 0 8px">Topic <span class="muted">(pick two to combine them)</span></p><div class="chips" role="group" aria-label="Topic">' +
      '<button type="button" class="chip pressable" data-t="" aria-pressed="' + (!S.tops.length) + '">All topics</button>' +
      A.topics[S.o].map(([t, l]) => '<button type="button" class="chip pressable" data-t="' + t + '" aria-pressed="' + S.tops.includes(t) + '"><i class="sw" style="background:' + TOPIC[t].color + '"></i>' + esc(l) + ' <span class="ct">' + fmt(topCount[t] || 0) + '</span></button>').join('') +
    '</div></div>' +
    (S.tops.length > 1 ? '<div class="frow" style="align-items:center">' + seg('qf-mode', [['all', 'Uses all of these'], ['exact', 'Only these topics']], S.mode, 'How to combine topics') +
      '<span class="small muted">' + (S.mode === 'exact' ? 'Problems tagged with these topics and no others.' : 'Problems that use every chosen topic; they may use others too.') + '</span></div>' : '') +
    (subs.length ? '<div class="frow"><div class="field"><label for="qf-sub">Subtopic</label><select id="qf-sub">' + options([['', 'All subtopics']].concat(subs.map(([s, l]) => [one + '/' + s, l + ' (' + fmt(subCount[one + '/' + s] || 0) + ')'])), S.sub) + '</select></div></div>' : '') +
    '<details class="moref" id="qf-more"' + (S.moreOpen ? ' open' : '') + '><summary>More filters' +
      (moreActive ? ' <span class="ct">' + moreActive + ' on</span>' : '') + '</summary>' +
    // my marks: solved, attempted, stuck (an account's; shown locked without one), counted among the other filters' problems.
    // Inside More filters since 2026-12-20, to keep the top of the page to three rows of chips; it opens by itself when one is on
    (L ? '<div style="margin-top:10px"><p class="flabel" style="margin:0 0 8px">My marks</p><div class="chips" role="group" aria-label="My marks">' +
      L.markChips(S.status, L.signedIn() ? (() => { const st = Object.assign({}, S, { status: '' }); return baseRows(st).filter(r => topicMatch(r, st)); })() : []) + '</div></div>' : '') +
    (pairs.length ? '<div style="margin-top:10px"><p class="flabel" style="margin:0 0 8px">Common combinations' + (S.c ? ' in ' + esc(catLabel(S.c)) : '') + '</p><div class="chips" role="group" aria-label="Common combinations">' +
      pairs.map(([k, n]) => '<button type="button" class="chip pressable" data-pair="' + k + '" aria-pressed="' + (pairKey === k) + '">' +
        k.split('+').map(t => '<i class="sw" style="background:' + TOPIC[t].color + '"></i>').join('') + esc(k.split('+').map(t => TOPIC[t].label).join(' + ')) + ' <span class="ct">' + fmt(n) + '</span></button>').join('') +
    '</div></div>' : '') +
    '<div class="frow">' +
      '<div class="field"><label for="qf-y0">From</label><select id="qf-y0">' + options([['', 'Any year']].concat(years.map(y => [String(y), String(y)])), S.y0) + '</select></div>' +
      '<div class="field"><label for="qf-y1">To</label><select id="qf-y1">' + options([['', 'Any year']].concat(years.map(y => [String(y), String(y)])), S.y1) + '</select></div>' +
      '<div class="field"><label for="qf-rg">Round</label><select id="qf-rg">' + options([['', 'All rounds']].concat(roundOpts.map(g => [g, roundName(g)])), S.rg) + '</select></div>' +
      (regionOpts.length ? '<div class="field"><label for="qf-region">Region</label><select id="qf-region">' + options([['', 'All regions']].concat(regionOpts.map(g => [g, g])), S.region) + '</select></div>' : '') +
      '<div class="field qsearch"><label for="qf-q">Search papers</label><input class="input" id="qf-q" type="search" placeholder="e.g. 2019 Rajshahi, or a code" value="' + esc(S.q) + '" autocomplete="off" enterkeyhint="search"></div>' +
      '<div class="field"><label for="qf-sort">Order</label><select id="qf-sort">' + options([['new', 'Newest first'], ['old', 'Oldest first'], ['late', 'Latest in the paper first']], S.sort) + '</select></div>' +
    '</div>' +
    CODE_TIP + '<div class="qnotes" aria-live="polite">' + queryNotes(S.q) + '</div>' +
    '<div class="frow">' +
      '<label class="check"><input type="checkbox" id="qf-main"' + (S.main ? ' checked' : '') + '> Main topics only</label>' +
      '<label class="check"><input type="checkbox" id="qf-pics"' + (S.pics ? ' checked' : '') + '> Only problems shown as a picture</label>' +
      '<span class="checkinfo"><label class="check"><input type="checkbox" id="qf-rep"' + (S.hideRep ? ' checked' : '') + '> Hide problems also set in another category</label>' +
        infoSign(['Some problems were set in two categories, for example the same problem in the Secondary and the Higher Secondary paper.',
          'Tick this to hide the extra copy, so each of those problems is listed only once.'], 'What this means') + '</span>' +
    '</div></details>';
  $('#qf-more').addEventListener('toggle', e => { S.moreOpen = e.target.open; });
  const rerender = () => { S.limit = 48; onChange(); };
  bindSeg($('#qf-o'), v => { S.switched = !!(S.c || S.tops.length || S.sub || S.y0 || S.y1 || S.rg || S.region || S.paper !== null); S.o = v; S.c = S.sub = ''; S.tops = []; S.mode = 'all'; S.paper = null; S.y0 = S.y1 = S.rg = S.region = ''; rerender(); });
  $$(BOX + ' [data-c]').forEach(b => b.addEventListener('click', () => { S.c = b.dataset.c; rerender(); }));
  $$(BOX + ' [data-mk]').forEach(b => b.addEventListener('click', () => { S.status = S.status === b.dataset.mk ? '' : b.dataset.mk; rerender(); }));
  $$(BOX + ' [data-t]').forEach(b => b.addEventListener('click', () => {
    const t = b.dataset.t;
    if (!t) S.tops = [];
    else S.tops = S.tops.includes(t) ? S.tops.filter(x => x !== t) : S.tops.concat(t).sort((a, c) => TOP_ORDER(a) - TOP_ORDER(c));
    S.sub = ''; rerender();
  }));
  $$(BOX + ' [data-pair]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.pair;
    if (pairKey === k) { S.tops = []; S.mode = 'all'; } else { S.tops = k.split('+'); S.mode = 'exact'; }
    S.sub = ''; rerender();
  }));
  const modeEl = $('#qf-mode'); if (modeEl) { bindSeg(modeEl, v => { S.mode = v; rerender(); }); placeThumb(modeEl, false); }
  const bindSel = (id, key) => { const el = $(id); if (el) el.addEventListener('change', () => { S[key] = el.value; rerender(); }); };
  bindSel('#qf-sub', 'sub'); bindSel('#qf-y0', 'y0'); bindSel('#qf-y1', 'y1'); bindSel('#qf-rg', 'rg'); bindSel('#qf-region', 'region'); bindSel('#qf-sort', 'sort'); bindSel('#qf-status', 'status');
  let qt = null;
  $('#qf-q').addEventListener('input', e => { countSearch('problems', e.target.value, '#prob-list .empty-state'); clearTimeout(qt); qt = setTimeout(() => {
    S.q = slashCodes(e.target); S.limit = 48;
    // a code of the other olympiad switches to it (its filters start afresh), and the page says so
    const co = codeOlympiad(S.q);
    if (co && co !== S.o) { S.o = co; S.c = S.sub = ''; S.tops = []; S.mode = 'all'; S.paper = null; S.y0 = S.y1 = S.rg = S.region = ''; SWITCH_NOTE = { q: S.q, o: co }; onChange(); }
    else onChange('q');
    const el = $('#qf-q'); el.focus(); el.setSelectionRange(el.value.length, el.value.length);   // the filters redraw: keep typing in place
  }, 200); });
  const mainEl = $('#qf-main'); if (mainEl) mainEl.addEventListener('change', e => { S.main = e.target.checked; rerender(); });
  $('#qf-rep').addEventListener('change', e => { S.hideRep = e.target.checked; rerender(); });
  $('#qf-pics').addEventListener('change', e => { S.pics = e.target.checked; rerender(); });
  $$(BOX + ' [data-preset]').forEach(b => b.addEventListener('click', () => {
    const pr = PRESETS[S.o].find(([l]) => l === b.dataset.preset)[1], st = presetState(S.o, pr);
    Object.assign(S, sameState(S, st) ? S__CLEAR : st); rerender();
  }));
  const up = $('#qf-unpaper'); if (up) up.addEventListener('click', () => { S.paper = null; rerender(); });
  placeThumb($('#qf-o'), false);
  // phones: a chip row that scrolls sideways fades at the edge where more chips are hidden
  $$(BOX + ' .chips').forEach(row => {
    const fade = () => { row.classList.toggle('fade-r', row.scrollLeft + row.clientWidth < row.scrollWidth - 2); row.classList.toggle('fade-l', row.scrollLeft > 2); };
    row.addEventListener('scroll', fade, { passive: true }); fade();
    const on = row.querySelector('[aria-pressed="true"]');   // keep the chosen chip in view
    if (on && row.scrollWidth > row.clientWidth) {
      const box = row.getBoundingClientRect(), r = on.getBoundingClientRect();
      if (r.right > box.right) { row.scrollLeft += r.left - box.left - 20; fade(); }
    }
  });
}
/* how many of the listed problems the learner has solved */
let lastList = [];
function doneNote() {
  const n = lastList.reduce((a, r) => a + (markOf(r.key) === 'solved' ? 1 : 0), 0);
  $('#prob-done').innerHTML = n ? CHECK + '<span>' + fmt(n) + ' of these solved</span>' : '';
}
/* the filters are redrawn on every change: remember which control had keyboard focus, and give it back after */
const FOCUS_ATTRS = ['data-c', 'data-t', 'data-mk', 'data-pair', 'data-preset', 'data-v'];
function focusKey(BOX = '#prob-filters') {
  const el = document.activeElement, box = $(BOX);
  if (!el || !box || !box.contains(el)) return null;
  const a = FOCUS_ATTRS.find(x => el.hasAttribute(x));
  if (a) { const g = el.closest('[id]'); return (g && '#' + g.id !== BOX ? '#' + g.id + ' ' : BOX + ' ') + '[' + a + '="' + CSS.escape(el.getAttribute(a)) + '"]'; }
  return el.id ? '#' + el.id : null;
}
function renderProblems() {
  const fk = focusKey();
  renderProblemsNow();
  const back = fk && $(fk);
  if (back && back.id !== 'qf-q') back.focus({ preventScroll: true });   // the search box keeps its own caret handling
}
/* the filters in words: "BdMO, Secondary, Geometry, 2019 to latest" */
function summaryOf(S) {
  // with one paper chosen, its own year, round, region and category are already in its name
  const pf = S.paper !== null ? paperFilters(S.paper) : {}, own = k => S.paper !== null && S[k] === pf[k];
  const sumBits = (S.paper !== null ? [paperHead(P[S.paper]) + ' ' + paperLine(P[S.paper]) + ', ' + catLabel(P[S.paper].c)] : [S.o]).concat(
    S.c && !own('c') ? [catLabel(S.c)] : [], S.sub ? [tagLabel(S.sub)] : S.tops.map(t => TOPIC[t].label),
    S.tops.length > 1 && S.mode === 'exact' ? ['these topics only'] : [],
    own('y0') && own('y1') ? [] : S.y0 && S.y0 === S.y1 ? [S.y0] : (S.y0 || S.y1) ? [(S.y0 || 'first') + ' to ' + (S.y1 || 'latest')] : [],
    S.rg && !own('rg') ? [roundName(S.rg)] : [], S.region && !own('region') ? [S.region] : [], S.q ? ['"' + S.q + '"'] : [], S.main ? ['main topics only'] : [], S.pics ? ['with pictures'] : [], S.hideRep ? ['no repeats'] : [], S.status === 'none' ? ['not marked yet'] : S.status ? [S.status] : []);
  return sumBits.join(', ');
}
/* the filters as labelled pairs, for the top of a printed worksheet: "Category: Secondary", "Topic: Geometry" */
function filterList(S) {
  const pf = S.paper !== null ? paperFilters(S.paper) : {}, own = k => S.paper !== null && S[k] === pf[k];
  const tops = S.tops.map(t => TOPIC[t].label);
  return (S.paper !== null ? [['Paper', paperHead(P[S.paper]) + ' ' + paperLine(P[S.paper]) + ', ' + catLabel(P[S.paper].c)]] : [['Olympiad', S.o], ['Category', S.c ? catLabel(S.c) : 'All']]).concat(
    S.paper !== null && S.c && !own('c') ? [['Category', catLabel(S.c)]] : [],
    S.paper !== null ? [] : [['Round', S.rg ? roundName(S.rg) : 'All']],
    S.sub ? [['Topic', TOPIC[SUB[S.sub].top].label], ['Subtopic', SUB[S.sub].label]] : [[tops.length > 1 ? 'Topics' : 'Topic', tops.length ? tops.join(S.mode === 'exact' && tops.length > 1 ? ' and ' : ', ') + (S.tops.length > 1 && S.mode === 'exact' ? ' (these topics only)' : '') : 'All']],
    own('y0') && own('y1') ? [] : S.y0 && S.y0 === S.y1 ? [['Year', S.y0]] : (S.y0 || S.y1) ? [['Years', (S.y0 || 'first') + ' to ' + (S.y1 || 'latest')]] : [],
    S.region && !own('region') ? [['Region', S.region]] : [], S.q ? [['Search', '"' + S.q + '"']] : [], S.main ? [['Topics', 'main topics only']] : [],
    S.pics ? [['Pictures', 'only problems with one']] : [], S.hideRep ? [['Repeats', 'left out']] : [], S.status ? [['My marks', S.status === 'none' ? 'not marked yet' : S.status]] : []);
}
/* after a problem is marked: the My marks chips' counts follow at once (the list itself is redrawn on the next change) */
function markCounts() {
  const chips = $$('#prob-filters [data-mk]'); if (!chips.length) return;
  const st = Object.assign({}, QS, { status: '' }), rows = baseRows(st).filter(r => topicMatch(r, st));
  chips.forEach(b => { const v = b.dataset.mk, n = v === '' ? rows.length : rows.filter(r => (markOf(r.key) || 'none') === v).length; const ct = b.querySelector('.ct'); if (ct) ct.textContent = fmt(n); });
}
const probChanged = how => { if (how !== 'q') syncProbHash(); renderProblems(); };
function renderProblemsNow() {
  renderProbFilters();
  const base = baseRows(QS);
  const list = base.filter(r => topicMatch(r, QS));
  const key = r => [r.y || 0, r.p.r, r.p.det || '', r.cat, r.num];
  if (QS.sort === 'late') list.sort((a, b) => (b.dp ?? -1) - (a.dp ?? -1) || (b.y || 0) - (a.y || 0));
  else list.sort((a, b) => { const ka = key(a), kb = key(b); const d = QS.sort === 'old' ? (ka[0] - kb[0]) : (kb[0] - ka[0]); return d || A.rounds.indexOf(ka[1]) - A.rounds.indexOf(kb[1]) || String(ka[2]).localeCompare(kb[2]) || A.cats[QS.o].indexOf(ka[3]) - A.cats[QS.o].indexOf(kb[3]) || ka[4] - kb[4]; });
  $('#prob-count').textContent = plural(list.length, 'problem');
  lastList = list; doneNote();
  $('#prob-summary').textContent = summaryOf(QS);
  $('#prob-sumclear').hidden = !activeFilters(QS);
  const what = selectionLabel(QS);
  const picked = QS.tops.length || QS.sub;
  const where = QS.paper !== null ? 'in this paper' : (QS.c ? 'in ' + catLabel(QS.c) : 'in all ' + QS.o + ' categories');
  const yrs = QS.y0 && QS.y0 === QS.y1 ? ', ' + QS.y0 : (QS.y0 || QS.y1) ? ', ' + (QS.y0 || 'first') + ' to ' + (QS.y1 || 'latest') : '';
  const share = picked && base.length ? '. ' + pct(list.length / base.length, 1) + ' of the ' + fmt(base.length) + ' tagged problems selected' : '';
  const unread = ROWS.filter(r => r.st === 'u' && r.o === QS.o && (QS.paper === null || r.pi === QS.paper) && (!QS.c || r.cat === QS.c)).length;
  $('#prob-hint').textContent = what + ' ' + where + yrs + share + (unread && !picked ? '. ' + plural(unread, 'problem') + ' here could not be read and are not tagged.' : '.');
  const shown = list.slice(0, QS.limit);
  if (QS.switched) { $('#prob-hint').textContent = 'Switched to ' + QS.o + ': category, topic, year, round and region filters were reset. ' + $('#prob-hint').textContent; QS.switched = false; }
  if (shown.some(r => !r.printed)) $('#prob-hint').textContent += ' "Position N" on a card means its printed number could not be read; N is its place among the readable problems of that paper.';
  if (!shown.length) {
    // say which single filter is in the way, and how many problems dropping it would give
    const drops = [['c', QS.c && 'Without ' + catLabel(QS.c), { c: '' }], ['t', (QS.tops.length || QS.sub) && 'Any topic', { tops: [], sub: '', mode: 'all' }],
      ['y', (QS.y0 || QS.y1) && 'Any year', { y0: '', y1: '' }], ['r', QS.rg && 'All rounds', { rg: '' }], ['g', QS.region && 'All regions', { region: '' }], ['q', QS.q && 'Without the search', { q: '' }], ['m', QS.main && 'Supporting topics too', { main: false }],
      ['p', QS.pics && 'Problems without pictures too', { pics: false }], ['h', QS.hideRep && 'Repeats too', { hideRep: false }], ['s', QS.status && 'Whatever my marks', { status: '' }]]
      .filter(d => d[1]).map(([k, l, ch]) => { const st = Object.assign({}, QS, ch); return [k, l, ch, baseRows(st).filter(r => topicMatch(r, st)).length]; }).filter(d => d[3]);
    $('#prob-list').innerHTML = '<li class="empty-state" style="grid-column:1/-1"><p>No tagged problems match all of these filters.</p>' +
      (drops.length ? '<div class="tries">' + drops.map(([k, l, , n]) => '<button type="button" class="btn ghost sm pressable" data-drop="' + k + '">' + esc(l) + ': ' + plural(n, 'problem') + '</button>').join('') + '</div>' : '') +
      '<button type="button" class="btn ghost sm pressable" data-drop="all">Clear all filters</button></li>';
    $$('#prob-list [data-drop]').forEach(b => b.addEventListener('click', () => {
      const d = drops.find(x => x[0] === b.dataset.drop); Object.assign(QS, d ? d[2] : QS_CLEAR); QS.limit = 48; syncProbHash(); renderProblems();
    }));
  } else $('#prob-list').innerHTML = shown.map(probCard).join('');
  $('#prob-more').innerHTML = list.length > QS.limit ? '<button type="button" class="btn ghost pressable" id="ql-more">Show ' + fmt(Math.min(48, list.length - QS.limit)) + ' more of ' + fmt(list.length - QS.limit) + '</button>' : '';
  const more = $('#ql-more'); if (more) more.addEventListener('click', () => {
    const first = QS.limit; QS.limit += 48; const y = scrollY; renderProblems(); scrollTo(0, y);
    const card = $$('#prob-list .pcard')[first]; if (card) card.focus({ preventScroll: true });   // keyboard users land on the first new card
  });
}
$('#prob-sumclear').addEventListener('click', () => { Object.assign(QS, QS_CLEAR); QS.limit = 48; syncProbHash(); renderProblems(); });
document.addEventListener('click', e => {
  if (!e.target.closest('.pcard') || e.target.closest('#setrep')) return;
  const rb = e.target.closest('.repbtn');
  if (rb) { toggleReport(rb); return; }
  const rc = e.target.closest('.repcancel');
  if (rc) { const b = rc.closest('.pcard').querySelector('.repbtn'); rc.closest('.repform').remove(); b.setAttribute('aria-expanded', 'false'); b.focus(); return; }
  const b = e.target.closest('.picmore'); if (!b) return;
  const fig = b.closest('.pic'), open = fig.classList.toggle('open');
  b.setAttribute('aria-expanded', String(open)); b.textContent = open ? 'Show less' : 'Show all';
  if (!open) fig.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
});
/* "Report a mistake": a short form opens in the card and goes to /api/report (stored for staff to check).
   The picture can be wrong (only when the problem has one), or the topic tags (only when it is tagged). */
const REPORT_KINDS = [['cut_off', 'Part of the problem is cut off or missing', 'pic'], ['wrong_problem', 'The picture shows a different problem', 'pic'],
  ['shows_answer', 'The picture shows the answer', 'pic'], ['hard_to_read', 'The picture is hard to read', 'pic'],
  ['wrong_topic', 'Suggest a different topic', 'tags'], ['other', 'Something else', '']];
const ONLINE = /^https?:$/.test(location.protocol);
let repSeq = 0;
// how a report names a problem: the paper's file, the category, and its number (or its place, when the number could not be read)
const problemRef = r => r.p.f + '#' + r.cat + '#' + (r.printed ? 'P' : 'pos') + r.num;
/* the report form for one problem; `preset` picks a kind ahead (the "Suggest a different topic" button) */
function reportForm(r, preset) {
  const n = ++repSeq, hasPic = !!r.pic, tags = r.st !== 'u' ? r.prim.concat(r.sec) : [];
  const kinds = REPORT_KINDS.filter(([, , need]) => need === '' || (need === 'pic' ? hasPic : tags.length));
  const tops = tags.length ? A.topics[r.o] : [];
  return '<form class="repform" novalidate data-row="' + r.i + '"><fieldset><legend>What is wrong?</legend>' +
    kinds.map(([v, l], i) => '<label><input type="radio" name="kind' + n + '" value="' + v + '"' + (i ? '' : ' required') + (v === preset ? ' checked' : '') + '> ' + esc(l) + '</label>').join('') + '</fieldset>' +
    (tags.length ? '<fieldset class="reptopics"' + (preset === 'wrong_topic' ? '' : ' hidden') + '><legend>Tagged now: ' + esc(tags.map(tagLabel).join(', ')) + '</legend>' +
      '<p class="muted">Which topics should it have? <span class="muted">(optional)</span></p>' +
      tops.map(([t, l]) => '<label><input type="checkbox" value="' + esc(t) + '"> ' + esc(l) + '</label>').join('') + '</fieldset>' : '') +
    '<label class="repnote"><span>Anything else we should know? <span class="muted">(optional)</span></span><textarea maxlength="500" rows="2"></textarea></label>' +
    '<input class="hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
    '<div class="repacts"><button type="submit" class="btn sm pressable">Send report</button><button type="button" class="btn ghost sm repcancel">Cancel</button></div>' +
    '<p class="repmsg" role="status" aria-live="polite"></p></form>';
}
function toggleReport(b, preset) {
  const card = b.closest('.pcard'), open = card.querySelector('.repform');
  const want = preset || '';
  if (open) {
    const same = (open.dataset.preset || '') === want;
    open.remove(); b.setAttribute('aria-expanded', 'false');
    if (same) return;   // a second press of the same button closes the form; the other button reopens it at its choice
  }
  card.insertAdjacentHTML('beforeend', reportForm(ROWS[+b.dataset.row], want));
  const f = card.querySelector('.repform'); f.dataset.preset = want;
  b.setAttribute('aria-expanded', 'true');
  (f.querySelector('input[type=radio]:checked') || f.querySelector('input[type=radio]')).focus();
}
// the topic choices show only while "Suggest a different topic" is picked
document.addEventListener('change', e => {
  const f = e.target.closest('.repform'); if (!f || e.target.type !== 'radio') return;
  const box = f.querySelector('.reptopics'); if (box) box.hidden = e.target.value !== 'wrong_topic';
});
document.addEventListener('submit', e => {
  const f = e.target.closest('.repform'); if (!f) return;
  e.preventDefault();
  const msg = f.querySelector('.repmsg'), btn = f.querySelector('button[type=submit]'), pick = f.querySelector('input[type=radio]:checked');
  if (!pick) { msg.textContent = 'Please choose what is wrong.'; return; }
  btn.disabled = true; msg.textContent = 'Sending...';
  const r = ROWS[+f.dataset.row], kind = pick.value;
  const topics = kind === 'wrong_topic' ? $$('.reptopics input:checked', f).map(c => c.value) : undefined;
  fetch('/api/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
    picture: r.pic ? r.pic[0] : undefined, problem: problemRef(r), kind, topics,
    note: f.querySelector('textarea').value, website: f.querySelector('.hp').value }) })
    .then(r => r.json().catch(() => ({})).then(j => ({ ok: r.ok, status: r.status, j })))
    .then(({ ok, status, j }) => {
      if (ok) { f.innerHTML = '<p class="repmsg done" role="status">Thank you. The report was sent, and ' + (kind === 'wrong_topic' ? 'the topics will be checked against the problem.' : kind === 'other' ? 'it will be checked.' : 'the picture will be checked against the paper.') + '</p>'; f.dataset.sent = '1'; return; }
      btn.disabled = false;
      msg.textContent = status === 503 ? 'Reporting is not switched on yet. Please try again another day.' : (j.error || 'The report could not be sent. Please try again later.');
    })
    .catch(() => { btn.disabled = false; msg.textContent = 'The report could not be sent (no connection?). Please try again later.'; });
});
/* the problem as printed, cut from the original paper; tall ones fold, and expand in place */
function pictureOf(r) {
  if (!r.pic) return '<div class="nopic"><strong>' + (r.picDown ? 'The picture of this problem was taken down to be fixed.' : 'No picture of this problem yet.') + '</strong> ' +
    (r.page ? 'It is on page ' + r.page + ' of the paper.' : 'Open the paper to read it.') + '</div>';
  const [f, w, h] = r.pic, tall = h / w > 0.62;
  const alt = (r.printed ? 'Problem ' : 'Position ') + r.num + ', ' + paperHead(r.p) + ' ' + paperLine(r.p) + ', ' + catLabel(r.cat) + ', as printed in the original paper';
  return '<figure class="pic' + (tall ? ' tall' : '') + '"><a href="crops/' + encodeURIComponent(f) + '" target="_blank" rel="noopener" title="Open the picture full size">' +
    '<img src="crops/' + encodeURIComponent(f) + '" width="' + w + '" height="' + h + '" loading="lazy" decoding="async" alt="' + esc(alt) + '"></a>' +
    '<button type="button" class="piczoom" aria-label="Enlarge the picture of ' + (r.printed ? 'problem ' : 'position ') + esc(r.num) + '" title="Enlarge">' + ZOOM_ICON + '</button>' +
    (tall ? '<button type="button" class="picmore" aria-expanded="false">Show all</button>' : '') + '</figure>';
}
const ZOOM_ICON = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/>' +
  '<path d="M12.6 12.6L17 17M8.5 6v5M6 8.5h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

/* The picture viewer (round 3 critique, 2026-12-23: on a phone a picture fits the column and its text is 6 to 7px
   tall). Pressing a picture, or its Enlarge button, opens it over the page at its printed size, about 16px text,
   scrolling both ways; "Fit to screen" shrinks it to the window. Wide screens open fitted, as it fits there anyway.
   A ctrl, cmd, shift or middle click still opens the picture in a new tab, as the link always did. */
let picView;
function openPicture(fig, from) {
  const img = fig.querySelector('img'); if (!img) return false;
  if (!picView) {
    picView = document.createElement('dialog'); picView.className = 'picview'; picView.setAttribute('aria-labelledby', 'pv-h');
    document.body.appendChild(picView);
    picView.addEventListener('click', e => {
      if (e.target === picView || e.target.closest('.pv-close')) { picView.close(); return; }
      const t = e.target.closest('.pv-fit'); if (!t) return;
      const fit = picView.classList.toggle('fit'); t.setAttribute('aria-pressed', String(fit));
    });
    picView.addEventListener('close', () => { const f = picView.from; if (f && f.isConnected) f.focus({ preventScroll: true }); });
  }
  if (typeof picView.showModal !== 'function') return false;
  const src = img.getAttribute('src'), w = +img.getAttribute('width'), h = +img.getAttribute('height');
  const fit = innerWidth >= w + 48;
  picView.from = from;
  picView.classList.toggle('fit', fit);
  picView.innerHTML = '<div class="pv-bar"><h2 class="pv-h" id="pv-h">' + esc(img.alt.replace(/, as printed in the original paper$/, '')) + '</h2>' +
    '<button type="button" class="btn ghost sm pv-fit" aria-pressed="' + fit + '">Fit to screen</button>' +
    '<button type="button" class="dlgclose pv-close" aria-label="Close the picture"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M4 4l10 10M14 4L4 14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></div>' +
    '<div class="pv-body" tabindex="0" aria-label="The picture; scroll to move around it"><img src="' + esc(src) + '" width="' + w + '" height="' + h + '" alt="' + esc(img.alt) + '"></div>';
  picView.showModal();
  picView.querySelector('.pv-close').focus();
  return true;
}
document.addEventListener('click', e => {
  const z = e.target.closest('.piczoom') || (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey ? e.target.closest('.pic > a') : null);
  if (!z) return;
  const fig = z.closest('.pic');
  if (fig && openPicture(fig, z)) e.preventDefault();
});
function probCard(r) {
  const p = r.p;
  const tags = r.prim.map(t => '<span class="tag"><i class="sw" style="background:' + TOPIC[top(t)].color + '"></i>' + esc(tagLabel(t)) + '</span>')
    .concat(r.sec.map(t => '<span class="tag sec" title="Supporting topic"><i class="sw" style="background:' + TOPIC[top(t)].color + '"></i>' + esc(tagLabel(t)) + '</span>')).join('');
  // facts a visitor can use sit behind the info sign; internal notes are shown only to signed-in staff
  const facts = [];
  if (!r.printed) facts.push('Its printed number could not be read, so it is listed by its place among the readable problems.');
  if (r.page) facts.push('On page ' + r.page + ' of the paper.');
  if (p.c !== r.cat) facts.push('From a paper that prints ' + catLabel(p.c).replace(/, one file$/, '').replace(/^All categories$/, 'every category') + ' in one file.');
  if (r.rep) facts.push('Also set in another category.');
  const staffNotes = [];
  const S = window.CMS && window.CMS.staff;
  if (S) {
    const conf = S.conf[r.i];
    if (r.dp !== null && r.dp >= 0.67) staffNotes.push('Late in the paper');
    if (conf === 'm') staffNotes.push('Topic tag less certain');
    if (conf === 'l') staffNotes.push('Topic tag uncertain');
    if (r.st === 'r') staffNotes.push('Read from a page image');
    if (r.st === 'p') staffNotes.push('Read from the PDF image');
    if (S.ids[r.i]) staffNotes.push('Id ' + S.ids[r.i]);
  }
  const done = markOf(r.key) === 'solved';
  const head = '<b>' + esc(paperHead(p)) + '</b> ' + esc(paperLine(p));
  // the number and the paper share one line; the category is left out on Problems when the list is already that category
  const sameCat = QS.c === r.cat && /^#problems/.test(location.hash);
  return '<li class="pcard' + (done ? ' is-done' : '') + '" tabindex="-1" data-key="' + esc(r.key) + '"><div class="top"><div class="no"><span>' + (r.printed ? 'Problem' : 'Position') + '</span> ' + r.num + (facts.length ? infoSign(facts, 'About problem ' + r.num) : '') + '</div>' +
    '<div class="src">' + (QS.paper === null ? '<a class="srclink" href="#problems-p' + r.pi + '" title="All problems in this paper">' + head +
      '<span class="sr">: all problems in this paper</span><svg width="7" height="11" viewBox="0 0 7 11" aria-hidden="true"><path d="M1.5 1.5l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>' : head) + '</div>' +
    (sameCat ? '' : '<span class="catname">' + esc(catLabel(r.cat)) + (catClasses(r.cat) ? ' <span class="cls">' + esc(catClasses(r.cat).replace('classes ', 'class ').replace(' and ', ' to ')) + '</span>' : '') + '</span>') + '</div>' +
    pictureOf(r) +
    (r.fixNote ? '<p class="fixnote"><strong>Correction:</strong> ' + esc(r.fixNote) + '</p>' : '') +
    '<div class="tags">' + tags + (r.code ? '<span class="code" title="This archive\'s own code for the problem">' + esc(r.code) + '</span>' : '') + '</div>' +
    (staffNotes.length ? '<div class="flags staffonly"><span class="staffmark">Admin only</span>' + staffNotes.map(f => '<span>' + esc(f) + '</span>').join('') + '</div>' : '') +
    '<div class="acts"><a class="btn sm pressable" href="' + esc(openHref(p, r.page)) + '" data-paper="' + esc(p.f) + '" data-from="problem" target="_blank" rel="noopener" title="' + esc(openLabel(p)) + '">' + (A.local && r.page ? 'Open at page ' + r.page : A.local ? 'Open paper' : 'Open paper') + '<span class="sr"> for problem ' + r.num + ', ' + esc(openLabel(p).toLowerCase()) + '</span></a>' +
    (L ? L.cardActions(r) : '') +
    // a visitor can tell us the picture or the topics are wrong (only on the web: a copy opened from disk has no server to send to)
    ((r.pic || r.st !== 'u') && ONLINE ? '<button type="button" class="repbtn" data-row="' + r.i + '"' +
      ' aria-expanded="false">Report a mistake<span class="sr"> in problem ' + r.num + '</span></button>' : '') + '</div></li>';
}

/* ============================================================ TOPIC FREQUENCY */
const TS = { o: 'BdMO', rg: '', per: '', sel: 'Secondary' };
function applyTopicTokens(tokens) {
  for (const t of tokens) {
    if (t === 'bdmo') { TS.o = 'BdMO'; if (!A.cats.BdMO.includes(TS.sel) && TS.sel !== 'all') TS.sel = 'Secondary'; }
    else if (t === 'bdpho') { TS.o = 'BdPhO'; if (!A.cats.BdPhO.includes(TS.sel) && TS.sel !== 'all') TS.sel = 'C'; }
    else if (SLUG_CAT[t]) { TS.sel = SLUG_CAT[t]; TS.o = OLYS.find(o => A.cats[o].includes(TS.sel)); }
  }
}
function pieParts(o, s) {
  if (!s.n) return [];
  const parts = [];
  let other = 0; const otherList = [];
  for (const [t, l] of A.topics[o]) {
    const v = (s.weighted[t] || 0) / s.n;
    if (TOPIC[t].i < 5) parts.push({ t, label: l, v, color: TOPIC[t].color, prim: s.primN[t] || 0 });
    else { other += v; otherList.push({ t, label: l, v, prim: s.primN[t] || 0 }); }
  }
  if (otherList.length) parts.push({ t: 'other', label: 'Other', v: other, color: 'var(--so)', list: otherList, prim: otherList.reduce((a, b) => a + b.prim, 0) });
  return parts;
}
function pieSVG(parts, size) {
  const R = size / 2, cx = R, cy = R;
  let a0 = -Math.PI / 2;
  const total = parts.reduce((a, b) => a + b.v, 0) || 1;
  let paths = '', labels = '';
  parts.forEach((pt, i) => {
    if (pt.v <= 0) return;
    const ang = pt.v / total * Math.PI * 2, a1 = a0 + ang, mid = a0 + ang / 2;
    const dx = Math.cos(mid), dy = Math.sin(mid);
    let d;
    if (ang >= Math.PI * 2 - 1e-6) d = 'M' + cx + ',' + (cy - R) + 'A' + R + ',' + R + ' 0 1 1 ' + (cx - 0.01) + ',' + (cy - R) + 'Z';
    else d = 'M' + cx + ',' + cy + 'L' + (cx + R * Math.cos(a0)).toFixed(2) + ',' + (cy + R * Math.sin(a0)).toFixed(2) +
      'A' + R + ',' + R + ' 0 ' + (ang > Math.PI ? 1 : 0) + ' 1 ' + (cx + R * Math.cos(a1)).toFixed(2) + ',' + (cy + R * Math.sin(a1)).toFixed(2) + 'Z';
    paths += '<path d="' + d + '" fill="' + pt.color + '" data-i="' + i + '" data-dx="' + dx.toFixed(3) + '" data-dy="' + dy.toFixed(3) + '"></path>';
    if (pt.v / total >= 0.08) {
      const lx = cx + R * 0.64 * dx, ly = cy + R * 0.64 * dy;
      labels += '<text x="' + lx.toFixed(1) + '" y="' + (ly + 4).toFixed(1) + '" text-anchor="middle" fill="' + inkOn(pt.color) + '">' + Math.round(pt.v / total * 100) + '%</text>';
    }
    a0 = a1;
  });
  return '<svg class="pie" viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true">' + paths + labels + '</svg>';
}
function topicRows(sel) {
  return TAGGED.filter(r => r.o === TS.o && (sel === 'all' || r.cat === sel) &&
    (!TS.rg || ROUND_GROUP[r.round] === TS.rg) && inPeriod(r.y, TS.per));
}
function renderTopics() {
  const groups = Object.keys(ROUND_GROUP_LABEL).filter(g => TAGGED.some(r => r.o === TS.o && ROUND_GROUP[r.round] === g));
  $('#topic-filters').innerHTML = seg('tf-o', [['BdMO', 'BdMO'], ['BdPhO', 'BdPhO']], TS.o, 'Olympiad') +
    '<div class="field"><label for="tf-rg">Round</label><select id="tf-rg">' + options([['', 'All rounds']].concat(groups.map(g => [g, ROUND_GROUP_LABEL[g]])), TS.rg) + '</select></div>' +
    '<div class="field"><label for="tf-per">Years</label><select id="tf-per">' + options([['', 'All years']].concat(PERIODS[TS.o].map(p => [p, p.replace('-', ' to ')])), TS.per) + '</select></div>';
  bindSeg($('#tf-o'), v => { TS.o = v; TS.sel = v === 'BdMO' ? 'Secondary' : 'C'; TS.per = ''; TS.rg = ''; setHash('topics-' + v.toLowerCase()); renderTopics(); });
  $('#tf-rg').addEventListener('change', e => { TS.rg = e.target.value; renderTopics(); });
  $('#tf-per').addEventListener('change', e => { TS.per = e.target.value; renderTopics(); });
  placeThumb($('#tf-o'), false);

  const sels = ['all'].concat(A.cats[TS.o]);
  const S = {}; sels.forEach(c => { S[c] = stats(topicRows(c)); });
  $('#pies').innerHTML = sels.map(c => {
    const s = S[c], parts = pieParts(TS.o, s);
    const name = c === 'all' ? 'All categories' : catLabel(c);
    const otherLine = parts.find(p => p.list) ? '<p class="tiny muted" style="margin:0">Other: ' + parts.find(p => p.list).list.map(x => x.label.toLowerCase() + ' ' + pct(x.v, 1)).join(', ') + '</p>' : '';
    const body = s.n ? '<div class="piebody">' + pieSVG(parts, 150) +
      '<ul class="legend">' + parts.map(pt => '<li><i class="sw" style="background:' + pt.color + '"></i><span>' + esc(pt.label) + '</span><span class="v">' + pct(pt.v, 1) + '</span></li>').join('') + '</ul></div>' + otherLine
      : '<p class="muted small" style="margin:0">No tagged problems for this selection.</p>';
    const small = s.n && s.n < 100 ? '<p class="tiny" style="margin:0;color:var(--warn-ink)">Small sample: read these shares as rough.</p>' : '';
    return '<div class="piecard' + (TS.sel === c ? ' sel' : '') + '" data-sel="' + c + '">' +
      '<button type="button" class="ph" aria-pressed="' + (TS.sel === c) + '" aria-label="' + esc(name + ', ' + fmt(s.n) + ' tagged problems: show subtopics') + '"><span class="h3">' + esc(name) + '</span><span class="small muted num">' + plural(s.n, 'tagged problem') + '</span></button>' +
      (c !== 'all' && A.catClasses[c] ? '<span class="tiny muted" style="margin-top:-8px">' + esc(A.catClasses[c]) + '</span>' : '') + body + small + '</div>';
  }).join('');
  // pie interaction: hint the slice outward, show its numbers
  $$('#pies .piecard').forEach(card => {
    const c = card.dataset.sel, parts = pieParts(TS.o, S[c]);
    card.addEventListener('click', () => {
      TS.sel = c;
      $$('#pies .piecard').forEach(x => { x.classList.toggle('sel', x === card); x.querySelector('.ph').setAttribute('aria-pressed', String(x === card)); });
      renderSubBars(S); setHash('topics-' + (c === 'all' ? TS.o.toLowerCase() : catSlug(c)));
    });
    const svg = card.querySelector('svg'); if (!svg) return;
    svg.addEventListener('pointermove', e => {
      const path = e.target.closest('path');
      $$('path', svg).forEach(pa => { pa.style.transform = pa === path ? 'translate(' + (pa.dataset.dx * 4) + 'px,' + (pa.dataset.dy * 4) + 'px)' : ''; });
      if (!path) { hideTip(); return; }
      const pt = parts[+path.dataset.i];
      const extra = pt.list ? '<br>' + pt.list.map(x => esc(x.label) + ': ' + pct(x.v, 1)).join('<br>') : '';
      showTip('<b>' + esc(pt.label) + ': ' + pct(pt.v, 1) + '</b><br>Main topic of ' + plural(pt.prim, 'problem') + ' in ' + esc(c === 'all' ? 'all categories' : catLabel(c)) + ', counted once each' + extra, e.clientX, e.clientY);
    });
    svg.addEventListener('pointerleave', () => { $$('path', svg).forEach(pa => { pa.style.transform = ''; }); hideTip(); });
  });
  const lede = (TS.rg ? ROUND_GROUP_LABEL[TS.rg] + ' rounds' : 'All rounds') + ', ' + (TS.per ? TS.per.replace('-', ' to ') : 'all years') + '.';
  $('#topics-lede').textContent = 'Each pie splits a category\'s tagged problems by main topic. ' + lede + ' Select a pie to see its subtopics below.';
  renderSubBars(S);
  renderCompare(S, sels);
}
function renderSubBars(S) {
  const c = TS.sel, s = S[c] || stats(topicRows(c));
  const name = c === 'all' ? 'all ' + TS.o + ' categories' : catLabel(c);
  $('#sub-title').textContent = (TS.o === 'BdPhO' ? 'Mechanics subtopics in ' : 'Subtopics in ') + name;
  const items = Object.keys(s.subs).filter(t => TOPIC[SUB[t].top].o === TS.o).map(t => ({ t, v: s.subs[t] / s.n, n: s.subs[t] })).sort((a, b) => b.v - a.v);
  const max = items.length ? items[0].v : 1;
  const catTok = c === 'all' ? '' : '-' + catSlug(c);
  $('#sub-bars').innerHTML = items.length ? items.map(it => '<li><a href="#problems-' + TS.o.toLowerCase() + catTok + '-' + SUB[it.t].s.replace(/_/g, '') + '">' + esc(SUB[it.t].label) + '<span class="sr">, ' + esc(TOPIC[SUB[it.t].top].label) + '</span></a>' +
    '<span class="track" title="' + esc(fmt(it.n) + ' of ' + fmt(s.n) + ' problems') + '"><span class="fill" style="width:' + (it.v / max * 100).toFixed(2) + '%;background:' + TOPIC[SUB[it.t].top].color + '"></span></span>' +
    '<span class="v">' + pct(it.v, 1) + '</span></li>').join('') : '<li class="muted">No subtopic tags in this selection.</li>';
}
function renderCompare(S, sels) {
  const head = '<tr><th scope="col">Topic</th>' + sels.map(c => '<th scope="col" class="n">' + esc(c === 'all' ? 'All' : catLabel(c)) + '</th>').join('') + '</tr>';
  const rows = A.topics[TS.o].map(([t, l]) => '<tr><th scope="row" style="background:transparent;color:var(--ink);font-size:15px;font-weight:500"><i class="sw" style="background:' + TOPIC[t].color + ';margin-right:8px"></i>' + esc(l) + '</th>' +
    sels.map(c => { const s = S[c]; if (!s.n) return '<td class="n muted">none</td>'; const v = (s.uses[t] || 0) / s.n;
      return '<td class="n"><span class="heat" style="background:color-mix(in srgb, var(--q3) ' + Math.round(Math.min(v / 0.6, 1) * 42) + '%, transparent)" title="' + esc(fmt(s.uses[t] || 0) + ' of ' + fmt(s.n)) + '">' + pct(v) + '</span></td>'; }).join('') + '</tr>').join('');
  const nrow = '<tr><th scope="row" style="background:transparent;color:var(--ink2);font-size:14px;font-weight:500">Tagged problems</th>' + sels.map(c => '<td class="n muted">' + fmt(S[c].n) + '</td>').join('') + '</tr>';
  $('#compare').innerHTML = '<table><thead>' + head + '</thead><tbody>' + rows + nrow + '</tbody></table>';
}

/*staging-only*/
/* ============================================================ STUDY PLAN */
let planDone = false;
function practiceLink(o, cat, t, label) {
  const rows = TAGGED.filter(r => r.o === o && r.cat === cat);
  let n, slug;
  if (t.includes('+')) { const [a, b] = t.split('+'); n = rows.filter(r => r.tAll.size === 2 && r.tAll.has(a) && r.tAll.has(b)).length; slug = a.toLowerCase() + '-' + b.toLowerCase() + '-only'; }
  else if (SUB[t]) { n = rows.filter(r => r.tags.has(t)).length; slug = SUB[t].s.replace(/_/g, ''); }
  else { n = rows.filter(r => r.tAll.has(t)).length; slug = t.toLowerCase(); }
  return '<a href="#problems-' + o.toLowerCase() + '-' + catSlug(cat) + '-' + slug + '">' + esc(label || 'Practice') + ': ' + plural(n, 'past problem') + '</a>';
}
function renderPlan() {
  if (planDone) return; planDone = true;
  const mo = (t, l) => practiceLink('BdMO', 'Secondary', t, l), pho = (t, l) => practiceLink('BdPhO', 'C', t, l);
  const W = [
    ['Weeks', '1 to 3', 'Geometry: triangles, circles, lengths and areas.', mo('Geometry'),
      'Mechanics, part 1: kinematics, forces, energy and momentum.', [pho('Mechanics/kinematics', 'Kinematics'), pho('Mechanics/forces', 'Forces'), pho('Mechanics/energy_momentum', 'Energy and momentum')].join('<br>')],
    ['Weeks', '4 to 6', 'Number theory: divisibility, modular arithmetic, primes, digits.', mo('NumberTheory'),
      'Mechanics, part 2: circular motion and gravitation, oscillations, rotation.', [pho('Mechanics/circular_gravitation', 'Circular motion and gravitation'), pho('Mechanics/oscillations', 'Oscillations'), pho('Mechanics/rotation', 'Rotation')].join('<br>')],
    ['Weeks', '7 and 8', 'Combinatorics: counting, pigeonhole, invariants.', mo('Combinatorics'), 'Electricity and magnetism.', pho('ElectricityMagnetism')],
    ['Week', '9', 'Problems that combine combinatorics and number theory, the most common pair of topics.', mo('Combinatorics+NumberTheory'), 'Thermal physics.', pho('Thermal')],
    ['Week', '10', 'Algebra: equations, the basics of inequalities, sequences.', mo('Algebra'), 'Modern physics, plus basic optics.', [pho('ModernPhysics', 'Modern physics'), pho('Optics', 'Optics')].join('<br>')],
    ['Week', '11', 'Mixed revision, weakest topic first.', '<a href="#problems-bdmo-secondary">All Secondary problems</a>', 'Experimental and data analysis.', pho('ExperimentalData')],
    ['Week', '12', 'Full timed past papers.', '<a href="#papers-bdmo-national-secondary">BdMO national Secondary papers</a>', 'Full timed past papers.', '<a href="#papers-bdpho-national-catc">BdPhO national Category C papers</a>'],
  ];
  $('#weeks').innerHTML = '<li class="week head" aria-hidden="true"><span></span><span>Maths, BdMO Secondary</span><span>Physics, BdPhO Category C</span></li>' +
    W.map(w => '<li class="week"><div class="wk">' + w[0] + ' ' + w[1] + '</div>' +
    '<div><p><strong class="subj">Maths: </strong>' + w[2] + '</p><p class="prac">' + w[3] + '</p></div>' +
    '<div><p><strong class="subj">Physics: </strong>' + w[4] + '</p><p class="prac">' + w[5] + '</p></div></li>').join('');

  // why this order: current figures
  const sec = stats(TAGGED.filter(r => r.o === 'BdMO' && r.cat === 'Secondary'));
  const items = A.topics.BdMO.map(([t, l]) => ({ t, l, v: (sec.uses[t] || 0) / sec.n, n: sec.uses[t] || 0 })).sort((a, b) => b.v - a.v);
  const max = items[0].v;
  $('#why-intro').textContent = 'The order was first set from the topic counts of 26 November 2026. These are the archive\'s current figures, which include more tagged papers: the share of tagged problems that use each topic, in all rounds. The pattern behind the order still holds. Geometry and number theory lead in maths, and mechanics leads in physics.';
  $('#why-mo').innerHTML = items.map(it => '<li><a href="#problems-bdmo-secondary-' + it.t.toLowerCase() + '">' + esc(it.l) + '</a><span class="track" title="' + esc(fmt(it.n) + ' of ' + fmt(sec.n)) + '"><span class="fill" style="width:' + (it.v / max * 100).toFixed(2) + '%;background:' + TOPIC[it.t].color + '"></span></span><span class="v">' + pct(it.v) + '</span></li>').join('') +
    '<li style="display:block" class="small muted">' + fmt(sec.n) + ' tagged Secondary problems. Algebra sat last of the four main topics when the plan was written. It is now just ahead of combinatorics, and it is used inside geometry and number theory problems too, so do not skip it.</li>';
  const F = A.facts.phoC;
  const order = A.topics.BdPhO.map(([t]) => t).sort((a, b) => F.all.share[b] - F.all.share[a]);
  $('#why-pho').innerHTML = '<table><thead><tr><th scope="col">Topic</th><th scope="col" class="n">All rounds<br>' + fmt(F.all.n) + '</th><th scope="col" class="n">National<br>' + fmt(F.national.n) + '</th><th scope="col" class="n">Regional<br>' + fmt(F.regional.n) + '</th></tr></thead><tbody>' +
    order.map(t => '<tr><td><i class="sw" style="background:' + TOPIC[t].color + ';margin-right:8px"></i>' + esc(TOPIC[t].label) + '</td><td class="n">' + pct(F.all.share[t]) + '</td><td class="n">' + pct(F.national.share[t]) + '</td><td class="n">' + pct(F.regional.share[t]) + '</td></tr>').join('') +
    '</tbody></table>';

  const L = A.facts.late, find = t => L.rows.find(x => x.t === t);
  const per = A.facts.periods, pair = A.facts.pair;
  const pairNames = pair.name.split('+').map(t => TOPIC[t].label.toLowerCase());
  const byCat = A.cats.BdMO.slice().sort((a, b) => (pair.byCat[b] || 0) - (pair.byCat[a] || 0)).map(c => catLabel(c) + ' ' + (pair.byCat[c] || 0)).join(', ');
  const box = (h, body) => '<div class="tile" style="padding:24px"><h3 class="h3" style="margin-bottom:8px">' + h + '</h3><p style="margin:0">' + body + '</p></div>';
  const why = $('#why-facts'); why.className = 'grid2';
  why.innerHTML = [
    box('Harder problems lean to combinatorics', 'In Secondary and Higher Secondary national papers, ' + pct(find('Combinatorics').late) + ' of late problems use combinatorics, against ' + pct(find('Combinatorics').early) + ' of earlier ones. Algebra goes the other way: ' + pct(find('Algebra').late) + ' late, ' + pct(find('Algebra').early) + ' earlier. Late means the last third of a paper. ' + fmt(L.n) + ' problems with a known position.'),
    box('Combinatorics has grown', 'In the same national papers, combinatorics rose from ' + pct(per['2006-2014'].share.Combinatorics) + ' of problems in 2006 to 2014 to ' + pct(per['2015-2024'].share.Combinatorics) + ' in 2015 to 2024. Number theory went from ' + pct(per['2006-2014'].share.NumberTheory) + ' to ' + pct(per['2015-2024'].share.NumberTheory) + ', geometry from ' + pct(per['2006-2014'].share.Geometry) + ' to ' + pct(per['2015-2024'].share.Geometry) + '. ' + fmt(per['2006-2014'].n) + ' and ' + fmt(per['2015-2024'].n) + ' problems.'),
    box('The most common pair', 'Problems whose topics are exactly ' + esc(pairNames.join(' and ')) + ': ' + fmt(pair.count) + ' across all BdMO categories (' + esc(byCat) + '). That is why week 9 is given to them. ' + mo('Combinatorics+NumberTheory', 'Secondary')),
    box('Experiments matter in the national round', 'Experimental and data work appears in ' + fmt(F.national.count.ExperimentalData) + ' of the ' + fmt(F.national.n) + ' Category C national problems, but in only ' + fmt(F.regional.count.ExperimentalData) + ' of the ' + fmt(F.regional.n) + ' short regional questions. That is why it stays in the plan every week.'),
  ].join('');
}

/*end-staging-only*/
/* ============================================================ ABOUT */
let aboutDone = false;
let faqDone = false;
/* ------------------------------------------------------------ news: posts from the admin panel (window.CMS.content.posts) */
// The server stores only cleaned HTML (api/_lib/html.js); it is cleaned again here, so the page
// shows only these tags, links to web addresses, the site's own pages or email addresses, and https pictures.
// cms.js uses it too, for the formatted text of page sections.
const POST_TAGS = { P: 'p', H2: 'h2', H3: 'h3', UL: 'ul', OL: 'ol', LI: 'li', BLOCKQUOTE: 'blockquote', STRONG: 'strong', EM: 'em', A: 'a', BR: 'br', IMG: 'img' };
function cleanPost(html) {
  const doc = new DOMParser().parseFromString('<body>' + html, 'text/html');
  const walk = node => Array.from(node.childNodes).map(n => {
    if (n.nodeType === 3) return esc(n.nodeValue);
    const t = n.nodeType === 1 && POST_TAGS[n.nodeName];
    if (!t) return n.nodeType === 1 && !/^(SCRIPT|STYLE)$/.test(n.nodeName) ? walk(n) : '';
    if (t === 'br') return '<br>';
    if (t === 'img') { const src = n.getAttribute('src') || ''; return /^(https:\/\/|\/(?!\/))/i.test(src) ? '<img src="' + esc(src) + '" alt="' + esc(n.getAttribute('alt') || '') + '" loading="lazy">' : ''; }
    if (t === 'a') {
      const h = (n.getAttribute('href') || '').trim();
      if (/^https?:\/\//i.test(h)) return '<a href="' + esc(h) + '" target="_blank" rel="noopener noreferrer">' + walk(n) + '</a>';
      return /^(#|\/(?!\/)|mailto:[^\s<>"]+@[^\s<>"]+$)/i.test(h) ? '<a href="' + esc(h) + '">' + walk(n) + '</a>' : walk(n);
    }
    return '<' + t + '>' + walk(n) + '</' + t + '>';
  }).join('');
  return walk(doc.body);
}
let cmsSettled = false, newsTitle = '';
const newsPosts = () => ((window.CMS && window.CMS.content && window.CMS.content.posts) || []).filter(p => p && p.slug && p.title)
  .sort((a, b) => (a.sort || 0) - (b.sort || 0) || String(b.published_at).localeCompare(String(a.published_at)));
const newsDate = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); };
function newsFoot() { const f = $('#news-foot'); if (f) f.hidden = !newsPosts().length; }
function renderNews(tokens) {
  const posts = newsPosts(), slug = tokens.join('-'), head = $('#news-head'), body = $('#news-body');
  newsTitle = '';
  if (!posts.length) {
    head.hidden = false;
    body.innerHTML = '<p class="muted">' + (cmsSettled || location.protocol === 'file:' ? 'No news yet. Announcements and changes to the archive will appear here.' : 'Loading...') + '</p>';
    return;
  }
  const post = slug && posts.find(p => p.slug === slug);
  if (slug && !post) {
    head.hidden = false;
    body.innerHTML = '<p class="muted">That post is not here: it may have been taken down or renamed. <a href="#news">See all news</a>.</p>';
    return;
  }
  if (post) {
    newsTitle = post.title;
    head.hidden = true;
    body.innerHTML = '<article class="post"><p class="postback"><a href="#news">&larr; All news</a></p>' +
      '<h1 class="title">' + esc(post.title) + '</h1><p class="postdate">' + esc(newsDate(post.published_at)) + '</p>' +
      (post.cover && /^(https:\/\/|\/(?!\/))/i.test(post.cover) ? '<img class="postcover" src="' + esc(post.cover) + '" alt="' + esc(post.cover_alt || '') + '">' : '') +
      '<div class="postbody">' + cleanPost(post.body || '') + '</div></article>';
    return;
  }
  head.hidden = false;
  body.innerHTML = '<ol class="newslist">' + posts.map(p => '<li><a class="newsitem" href="#news-' + esc(p.slug) + '">' +
    (p.cover && /^(https:\/\/|\/(?!\/))/i.test(p.cover) ? '<img src="' + esc(p.cover) + '" alt="" loading="lazy">' : '') +
    '<span><span class="postdate">' + esc(newsDate(p.published_at)) + '</span><b>' + esc(p.title) + '</b>' + (p.summary ? '<span class="newssum">' + esc(p.summary) + '</span>' : '') + '</span></a></li>').join('') + '</ol>';
}

function renderFaq() {
  if (faqDone) return; faqDone = true;
  const T = A.totals, cnt = (o, f) => P.filter(p => p.o === o && f(p)).length;
  $('#faq-counts').innerHTML = '<strong>In numbers:</strong> ' + fmt(T.BdMO.papers) + ' BdMO papers, of which ' + fmt(T.BdMO.split) + ' are category copies and ' +
    fmt(cnt('BdMO', p => ['secondary', 'split-secondary', 'wayback'].includes(p.kind))) + ' are from secondary sources or the Internet Archive (' +
    fmt(cnt('BdMO', p => p.group === 'secondary-undated')) + ' of those sit in a separate folder of secondary-source files, not sorted by year). ' +
    fmt(T.BdPhO.papers) + ' BdPhO papers, of which ' + fmt(T.BdPhO.solutions) + ' include official solutions and ' + fmt(cnt('BdPhO', p => p.r === 'Sample')) + ' are sample question sets. ' +
    fmt(T.BdMO.tagged + T.BdPhO.tagged) + ' problems are tagged by topic; ' + fmt(T.BdMO.unreadable + T.BdPhO.unreadable) + ' could not be read and are left untagged.';
  $('#built').textContent = 'Last updated ' + A.built + '.';
}
function renderAbout() {
  if (aboutDone) return; aboutDone = true;
  const STATUS = { missing: 'Missing', incomplete: 'Incomplete', partial: 'Partial', truncated: 'Truncated at the source', note: 'Note' };
  const roundTxt = r => r.endsWith('?') ? r.slice(0, -1) + ', round not stated at the source' : r;
  $('#gaps').innerHTML = OLYS.map(o => '<div><h3 class="h3" style="margin-bottom:10px">' + o + '</h3><ul class="rows">' +
    A.gaps[o].map(g => {
      const cap = s => /^\S+\.(org|bd)\b/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1);   // keep web addresses as written
      const what = cap([g.y, roundTxt(g.r), g.c].filter(Boolean).join(', '));
      const st = STATUS[g.s] || cap(g.s);
      const note = g.note ? cap(g.note) + '.' : '';
      return '<li class="prow" style="grid-template-columns:1fr"><div><div class="t" style="font-size:16px">' + esc(what) + '</div><div class="m"><span class="badge ' + (g.s === 'missing' ? 'sec' : '') + '">' + esc(st) + '</span>' + esc(note) +
        (g.found ? ' A copy from a secondary source is in the archive.' : '') + '</div></div></li>';
    }).join('') + '</ul></div>').join('');
}

/* ============================================================ About: send us a paper */
// Anyone may send one (no account). /api/submit records it and hands back a one-time link; the file goes straight
// from this browser into a private store, and staff check it in the admin panel before anything is added.
const subForm = $('#subform');
if (subForm) {
  if (!ONLINE) subForm.innerHTML = '<p class="small muted">Sending a paper works on the website, not in a copy opened from disk. Email it to ' + esc(CONTACT_ADDR) + ' instead.</p>';
  const gapSel = $('#sp-gap');
  const fillGaps = () => {
    const o = $('#sp-o').value, list = o === 'BdMO' || o === 'BdPhO' ? A.gaps[o] : [];
    gapSel.innerHTML = '<option value="">Not on the list, or not sure</option>' + list.map(g => { const t = [g.y, (g.r || '').replace(/\?$/, ''), g.c].filter(Boolean).join(', '); return '<option value="' + esc(t) + '">' + esc(t) + '</option>'; }).join('');
  };
  if (gapSel) { $('#sp-o').addEventListener('change', fillGaps); fillGaps(); }
  subForm.addEventListener('submit', e => {
    e.preventDefault();
    const f = subForm, msg = $('#sp-msg'), btn = f.querySelector('button[type=submit]'), file = f.file.files[0];
    if (!f.olympiad.value) { msg.textContent = 'Please choose the olympiad.'; f.olympiad.focus(); return; }
    if (f.year.value && !/^(19|20)\d\d$/.test(f.year.value.trim())) { msg.textContent = 'The year should look like 2008.'; f.year.focus(); return; }
    if (!file) { msg.textContent = 'Please choose the file to send.'; f.file.focus(); return; }
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) { msg.textContent = 'Please send a PDF, or a photo as JPEG or PNG.'; f.file.focus(); return; }
    if (file.size > 25 * 1024 * 1024) { msg.textContent = 'The file is over 25 MB. Please send a smaller copy, or email it.'; f.file.focus(); return; }
    btn.disabled = true; msg.textContent = 'Sending...';
    const body = { olympiad: f.olympiad.value, gap: f.gap.value, year: f.year.value.trim(), round: f.round.value, category: f.category.value, region: f.region.value,
      source: f.source.value, contact: f.contact.value, note: f.note.value, website: f.website.value, file_name: file.name, file_size: file.size, file_type: file.type };
    const post = (url, b) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })
      .then(r => r.json().catch(() => ({})).then(j => { if (!r.ok) { const er = new Error(j.error || 'The paper could not be sent. Please try again later.'); er.status = r.status; throw er; } return j; }));
    post('/api/submit', body).then(r => {
      if (!r.upload) return r;   // a bot's pretend success
      msg.textContent = 'Uploading the file (' + (file.size / 1048576).toFixed(1) + ' MB)...';
      return fetch(r.upload.url, { method: 'PUT', headers: { 'Content-Type': file.type, 'x-upsert': 'false' }, body: file })
        .then(u => { if (!u.ok) throw new Error('The file could not be uploaded. Please try again.'); return post('/api/submit?r=done', { id: r.id }); });
    }).then(() => {
      f.reset(); fillGaps(); btn.disabled = false;
      msg.innerHTML = '<span class="done">Thank you. The paper was sent and will be checked by hand before it is added.</span>';
    }).catch(er => { btn.disabled = false; msg.textContent = er.status === 503 ? 'Sending papers is not switched on yet. Please email it to ' + CONTACT_ADDR + ' instead.' : er.message; });
  });
}

/* ============================================================ theme switch */
// The page is white paper by default, whatever the device's setting; dark only when chosen, with the moon button
// in the header or on the Settings page. The choice is saved in this browser.
const themeBtn = $('#theme-btn'), themeSeg = $('#set-theme');
const themeNow = () => document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
function syncThemeSeg() {
  if (!themeSeg) return;
  $$('button[data-v]', themeSeg).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === themeNow())));
  placeThumb(themeSeg, false);
}
function themeLabel() {
  if (!themeBtn) return;
  const txt = 'Switch to ' + (themeNow() === 'dark' ? 'light' : 'dark') + ' theme';
  themeBtn.setAttribute('aria-label', txt); themeBtn.title = txt;
}
function setTheme(next) {
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('theme-v2', next); } catch (e) {}
  themeLabel(); syncThemeSeg();
}
if (themeBtn) themeBtn.addEventListener('click', () => setTheme(themeNow() === 'dark' ? 'light' : 'dark'));
if (themeSeg) bindSeg(themeSeg, v => setTheme(v));
themeLabel(); syncThemeSeg();
countEvent('theme', themeNow());   // the theme in use when the site is opened
countReturn();

/* ============================================================ the page menu in the margin square */
// Opens while the pointer rests on it (on devices that hover), and on click, tap, Enter or Space.
// Escape, a click elsewhere, moving focus away or choosing a page closes it.
const pm = $('#pagemenu'), pmBtn = $('#pm-btn'), pmList = $('#pm-list');
let pmTimer = 0;
function pmOpen(open, focusFirst) {
  clearTimeout(pmTimer);
  pmList.hidden = !open; pmBtn.setAttribute('aria-expanded', String(open)); pm.classList.toggle('open', open);
  if (open && focusFirst) { const a = pmList.querySelector('a'); if (a) a.focus(); }
}
function pmHere(view) { pmBtn.classList.toggle('here', !!pmList.querySelector('[data-nav="' + view + '"]')); }
// e.detail is 0 when the button was pressed from the keyboard: then focus goes into the menu
pmBtn.addEventListener('click', e => pmOpen(pmList.hidden, e.detail === 0));
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  pm.addEventListener('mouseenter', () => pmOpen(true));
  pm.addEventListener('mouseleave', () => { pmTimer = setTimeout(() => pmOpen(false), 180); });
}
pmList.addEventListener('click', e => { if (e.target.closest('a')) pmOpen(false); });
document.addEventListener('click', e => { if (!pmList.hidden && !pm.contains(e.target)) pmOpen(false); });
pm.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !pmList.hidden) { pmOpen(false); pmBtn.focus(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (pmList.hidden) pmOpen(true);
    const links = $$('a', pmList), i = links.indexOf(document.activeElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % links.length : (i <= 0 ? links.length - 1 : i - 1);
    links[next].focus(); e.preventDefault();
  }
});
pm.addEventListener('focusout', e => { if (e.relatedTarget && !pm.contains(e.relatedTarget)) pmOpen(false); });

/* ============================================================ Settings: send us a message */
// The site stores no message: the form only fills in an email in the visitor's own email app,
// to the contact address published on the About page.
const CONTACT = CONTACT_ADDR;
const msgForm = $('#msgform');
if (msgForm) {
  const kindNow = () => (msgForm.querySelector('input[name=msgkind]:checked') || {}).value || 'other';
  msgForm.addEventListener('change', () => { $('#secnote').hidden = kindNow() !== 'security'; });
  msgForm.addEventListener('submit', e => {
    e.preventDefault();
    const text = $('#msgtext').value.trim(), status = $('#msgstatus');
    if (!text) { status.textContent = 'Please write your message first.'; $('#msgtext').focus(); return; }
    const subject = { suggestion: 'Suggestion', security: 'Security problem', other: 'Message' }[kindNow()] + ' for the Olympiad Paper Archive';
    location.href = 'mailto:' + CONTACT + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text);
    status.textContent = 'Your email app should open with the message. Send it from there.';
  });
}

/* ============================================================ offline: install the site, save papers */
// sw.js keeps the page and pictures for offline use; papers are kept only when the reader saves them here.
const SW_OK = ONLINE && 'serviceWorker' in navigator && 'caches' in window && A.local;
const PAPER_CACHE = 'papers-v1';
const SAVED = new Set();   // paths of saved papers, as the browser asks for them (/papers/...)
const paperPath = p => '/' + openHref(p).split('#')[0];
const sizeText = n => n >= 104858 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
let installPrompt = null, saveJob = 0;
const saveBtn = p => SW_OK ? '<button type="button" class="savebtn pressable" data-save="' + p._i + '" aria-pressed="' + SAVED.has(paperPath(p)) + '" title="' +
  (SAVED.has(paperPath(p)) ? 'Saved on this device: opens without a connection. Press to remove.' : 'Keep a copy on this device, to open without a connection') + '">' +
  (SAVED.has(paperPath(p)) ? 'Saved offline' : 'Save offline') + '<span class="sr"> ' + esc(paperHead(p) + ' ' + paperLine(p) + ', ' + catLabel(p.c)) + ', ' + sizeText(p.size || 0) + '</span></button>' : '';
function refreshSaved() {
  if (!SW_OK) return Promise.resolve();
  return caches.open(PAPER_CACHE).then(c => c.keys()).then(ks => { SAVED.clear(); ks.forEach(r => SAVED.add(new URL(r.url).pathname)); }).catch(() => {});
}
function savePapers(list, onDone) {
  const paths = list.map(paperPath).filter(x => !SAVED.has(x));
  if (!paths.length) { onDone && onDone(0, 0); return; }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const job = ++saveJob;
  navigator.serviceWorker.ready.then(reg => reg.active.postMessage({ type: 'save-papers', paths, job }));
  SAVE_WAIT[job] = { onDone, ok: 0 };
}
const SAVE_WAIT = {};
function unsavePapers(list) {
  return caches.open(PAPER_CACHE).then(c => Promise.all(list.map(p => c.delete(paperPath(p))))).then(refreshSaved);
}
function syncSaveButtons() {
  $$('.savebtn[data-save]').forEach(b => {
    const p = P[+b.dataset.save], on = SAVED.has(paperPath(p));
    b.setAttribute('aria-pressed', String(on)); b.firstChild.textContent = on ? 'Saved offline' : 'Save offline';
    b.title = on ? 'Saved on this device: opens without a connection. Press to remove.' : 'Keep a copy on this device, to open without a connection';
  });
}
if (SW_OK) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', e => {
    const m = e.data || {}; if (m.type !== 'save-progress') return;
    const w = SAVE_WAIT[m.job]; if (m.ok) { SAVED.add(m.path); if (w) w.ok++; }
    const st = $('#offline-status'); if (st) st.textContent = 'Saving papers: ' + m.done + ' of ' + m.total + '...';
    syncSaveButtons();
    if (m.done === m.total) { if (w && w.onDone) w.onDone(w.ok, m.total); delete SAVE_WAIT[m.job]; renderOffline(); }
  });
  refreshSaved().then(syncSaveButtons);
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; renderOffline(); });
addEventListener('appinstalled', () => { installPrompt = null; renderOffline(); countEvent('install'); });
document.addEventListener('click', e => {
  const b = e.target.closest('.savebtn[data-save]'); if (!b) return;
  const p = P[+b.dataset.save];
  if (SAVED.has(paperPath(p))) unsavePapers([p]).then(() => { syncSaveButtons(); renderOffline(); });
  else { b.disabled = true; b.firstChild.textContent = 'Saving...'; savePapers([p], ok => { b.disabled = false; if (!ok) b.firstChild.textContent = 'Not saved (offline?)'; else syncSaveButtons(); }); }
});
function renderOffline() {
  const box = $('#offline'); if (!box) return;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const saved = P.filter(p => SAVED.has(paperPath(p)));
  const total = saved.reduce((a, p) => a + (p.size || 0), 0);
  if (!SW_OK) { box.innerHTML = '<p class="small muted">Offline use needs the website in a recent browser (not a copy opened from disk).</p>'; return; }
  box.innerHTML =
    (standalone ? '<p class="small"><strong>Installed.</strong> You are using the archive as an app.</p>'
      : installPrompt ? '<p class="small">Install the archive like an app: it opens from your home screen, and works without a connection.</p><button type="button" class="btn pressable" id="install-btn">Install the archive</button>'
      : ios ? '<p class="small">To install it on an iPhone or iPad: press Share in Safari, then "Add to Home Screen".</p>'
      : '<p class="small">To install it, use your browser\'s menu: "Install app" or "Add to Home screen". The page and its pictures are kept for offline use once you have opened them.</p>') +
    '<h3 class="h4">Saved papers</h3>' +
    (saved.length ? '<p class="small">' + plural(saved.length, 'paper') + ' saved on this device (' + sizeText(total) + '). They open without a connection.</p>' +
      '<ul class="savedlist">' + saved.map(p => '<li><span>' + esc(paperHead(p) + ' ' + paperLine(p) + ', ' + catLabel(p.c)) + ' <span class="muted">' + sizeText(p.size || 0) + '</span></span>' + saveBtn(p) + '</li>').join('') + '</ul>' +
      '<button type="button" class="btn ghost sm pressable" id="unsave-all">Remove all saved papers</button>'
      : '<p class="small muted">None yet. On the <a href="#papers">Papers</a> page, press "Save offline" beside a paper, or save every paper in a list at once.</p>') +
    '<p class="small muted" id="offline-status" role="status" aria-live="polite"></p>';
  const ib = $('#install-btn'); if (ib) ib.addEventListener('click', () => { installPrompt.prompt(); installPrompt.userChoice.finally(() => { installPrompt = null; renderOffline(); }); });
  const ua = $('#unsave-all'); if (ua) ua.addEventListener('click', () => { LEARN.ask({ title: 'Remove all saved papers?', text: 'All ' + plural(saved.length, 'saved paper') + ' come off this device. You can save them again.', ok: 'Remove all', danger: true }).then(y => { if (y) unsavePapers(saved).then(() => { renderOffline(); syncSaveButtons(); }); }); });
}

/* ============================================================ Settings: report a mistake in any problem */
// The same form as under each problem card, for someone who arrives here first: pick the olympiad, the paper and
// the problem, then say what is wrong.
const SR = { o: 'BdMO', pi: '', ri: '' };
const reportable = r => r.pic || r.st !== 'u';
function renderSetReport() {
  const box = $('#setrep'); if (!box) return;
  if (!ONLINE) { box.innerHTML = '<p class="small muted">Reports can be sent from the website only, not from a copy opened from disk.</p>'; return; }
  const papers = P.map((p, i) => [p, i]).filter(([p, i]) => p.o === SR.o && ROWS.some(r => r.pi === i && reportable(r)));
  papers.sort((a, b) => (b[0].y || 0) - (a[0].y || 0) || A.rounds.indexOf(a[0].r) - A.rounds.indexOf(b[0].r) || a[0].name.localeCompare(b[0].name));
  const rows = SR.pi === '' ? [] : ROWS.filter(r => r.pi === +SR.pi && reportable(r));
  box.innerHTML = '<div class="frow">' + seg('sr-o', [['BdMO', 'BdMO'], ['BdPhO', 'BdPhO']], SR.o, 'Olympiad') + '</div>' +
    '<div class="frow"><div class="field"><label for="sr-p">Paper</label><select id="sr-p">' + options([['', 'Choose a paper']].concat(papers.map(([p, i]) =>
      [String(i), paperHead(p) + ' ' + paperLine(p) + ', ' + catLabel(p.c)])), SR.pi) + '</select></div>' +
    (rows.length ? '<div class="field"><label for="sr-r">Problem</label><select id="sr-r">' + options([['', 'Choose a problem']].concat(rows.map(r =>
      [String(r.i), (r.printed ? 'Problem ' : 'Position ') + r.num + (r.cat !== P[r.pi].c ? ', ' + catLabel(r.cat) : '')])), SR.ri) + '</select></div>' : '') + '</div>' +
    (SR.ri !== '' ? reportForm(ROWS[+SR.ri], '') : '');
  bindSeg($('#sr-o'), v => { SR.o = v; SR.pi = SR.ri = ''; renderSetReport(); });
  placeThumb($('#sr-o'), false);
  $('#sr-p').addEventListener('change', e => { SR.pi = e.target.value; SR.ri = ''; renderSetReport(); const n = $('#sr-r'); if (n) n.focus(); });
  const rs = $('#sr-r'); if (rs) rs.addEventListener('change', e => { SR.ri = e.target.value; renderSetReport(); const f = $('#setrep .repform input[type=radio]'); if (f) f.focus(); });
}
document.addEventListener('click', e => {
  const c = e.target.closest('#setrep .repcancel'); if (!c) return;
  SR.ri = ''; renderSetReport(); $('#sr-r') && $('#sr-r').focus();
});

/* ============================================================ start */
// The page is drawn at once, as built. cms.js fetches published menus and settings, and (for signed-in
// staff only) the admin-only notes, in the background; when it brings anything, it is applied and the
// view redrawn (the title template, the staff notes on problem cards).
renderHome();
if (L) L.init({ A, ROWS, TAGGED, TOPIC, byKey: BY_KEY, fmt, plural, probCard, pictureOf, paperHead, paperLine, catLabel, catSlug, tagLabel, seg, options, bindSeg, placeThumb, route,
  currentList: () => lastList, currentSummary: () => summaryOf(QS), setStatusFilter: st => { QS.status = st; QS.moreOpen = true; }, markChanged: () => { doneNote(); markCounts(); },
  openProbMenu: on => { if (probMenuOpen) probMenuOpen(on); },
  newFilters: () => Object.assign({}, QS_CLEAR, { o: QS.o, tops: [], limit: 48 }),
  filterRows: st => baseRows(st).filter(r => topicMatch(r, st)), summaryOf, filterList, tagParts,
  renderFilters: (st, box, cb) => { const fk = focusKey(box); renderProbFilters(st, box, cb, false); const back = fk && $(fk); if (back && back.id !== 'qf-q') back.focus({ preventScroll: true }); } });
route();
window.OM_RAN = true;   // index.html's fallback: the page's own script ran to the end, so no "Loading..." is left stuck
(window.CMS_READY || Promise.resolve(false)).then(got => {
  cmsSettled = true;
  if (!got || !window.CMS || !window.CMS.apply) { if (current === 'news') route(); return; }
  newsFoot();
  applyFixes();
  window.CMS.apply({ /*staging-only*/hideRoutes: PLAN_ON ? [] : ['study-plan'] /*end-staging-only*/});
  route();
}).catch(() => {});
}
