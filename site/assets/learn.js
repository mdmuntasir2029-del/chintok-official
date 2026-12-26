/* Learner accounts and everything that needs one: marking problems solved, attempted or stuck, reminders,
   per-topic completion, streaks and the problem of the day, similar problems, picked sets, worksheets, timed
   tests, printing and sharing by link. Anyone can see these features; without an account they are dimmed with a
   lock, and pressing one opens the sign-up page. Reporting a mistake and sending a paper never need an account.

   This file loads before app.js. app.js calls LEARN.init(OM) once its data is ready, handing over the data and
   its helpers; every function here reads them from OM. The account lives in /api/account (api/account.js); a
   learner's progress is one JSON document, kept in this browser too, so the page draws at once and works offline.
   Problems are named by their key ("<paper file>#<category>#<number>"), which survives a rebuild of the data. */
window.LEARN = (function () {
  'use strict';
  let OM = null, A = null;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CACHE = 'learner-v1', HINT = 'learner-in', BACK = 'learner-back';
  /* guest mode, for testing (owner, 2026-12-26): on the staging preview (and on this computer with ?guest in the
     address) every feature works without an account, as a guest whose marks and sets stay in this browser.
     Sharing still needs a real account: the preview uses the live database, which opens shared sets only to learners. */
  const GUEST_ON = /-git-staging-/.test(location.hostname) || (['localhost', '127.0.0.1'].includes(location.hostname) && /[?&]guest\b/.test(location.search));
  const GKEY = 'guest-v1', GUEST = { name: 'Guest', email: '', guest: true };
  const isGuest = () => !!(S.user && S.user.guest);
  const asGuest = () => { S.user = GUEST; S.data = normal(store.get(GKEY)); };
  const MARKS = [['solved', 'Solved'], ['attempted', 'Attempted'], ['stuck', 'Stuck']];
  const REMIND = [3, 7, 21];
  const LOCK = '<svg class="lock" width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7.5" rx="1.5" fill="currentColor"/><path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

  /* ---------------------------------------------------------------- the site's own dialog, in place of the browser's
     alert, confirm and prompt boxes (owner, 2026-12-24). ask({ title, text, input, ok, cancel, danger }) resolves to
     the typed text (with input), true (a confirm), or null when cancelled (Cancel, Esc, or a click outside). With no
     cancel it is a notice: one button. app.js uses it too, as LEARN.ask. */
  /* a click on a dialog's backdrop closes it, but only when the press and the release are both outside its box: a text
     selection dragged out of the box ends with a release on the backdrop, which the browser counts as a click there */
  function backdrop(d) {
    const out = e => { const r = d.getBoundingClientRect(); return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
    let down = false;
    d.addEventListener('pointerdown', e => { down = out(e); });
    return e => { const ok = down && out(e); down = false; return ok; };
  }
  function ask(o) {
    let d = $('#ask-dlg');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'ask-dlg'; d.className = 'askdlg'; d.setAttribute('aria-labelledby', 'ask-h');
      document.body.appendChild(d);
    }
    const cancel = o.cancel === undefined ? 'Cancel' : o.cancel;
    d.innerHTML = '<form method="dialog"><h2 class="h3" id="ask-h">' + esc(o.title) + '</h2>' + (o.text ? '<p class="asktext">' + esc(o.text) + '</p>' : '') +
      (o.input !== undefined ? '<input class="input" id="ask-in" maxlength="' + (o.max || 120) + '" autocomplete="off" aria-labelledby="ask-h">' : '') +
      '<div class="askacts">' + (cancel ? '<button type="button" class="btn ghost" value="no">' + esc(cancel) + '</button>' : '') +
      '<button type="submit" class="btn' + (o.danger ? ' danger ghost' : '') + '" value="yes">' + esc(o.ok || 'OK') + '</button></div></form>';
    const inp = $('#ask-in', d); if (inp) inp.value = o.input;
    return new Promise(res => {
      let out = null;
      const done = v => { out = v; d.close(); };
      d.querySelector('[value="no"]') && d.querySelector('[value="no"]').addEventListener('click', () => done(null));
      d.querySelector('form').addEventListener('submit', e => { e.preventDefault(); done(inp ? inp.value : true); });
      const bd = backdrop(d); d.onclick = e => { if (bd(e)) done(null); };          // the backdrop
      d.onclose = () => res(out);
      if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
      if (inp) { inp.focus(); inp.select(); } else d.querySelector('[value="yes"]').focus();
    });
  }
  const sure = (title, ok, text, danger) => ask({ title, text, ok, danger }).then(v => v === true);

  /* ---------------------------------------------------------------- state */
  const S = { user: null, data: blank(), checked: false, offline: false, saving: null, savedAt: null, msg: '' };
  function blank() { return { v: 1, marks: {}, days: [], pick: [], sets: [], sheet: null, test: null, tests: [], pref: {}, shares: {} }; }
  const signedIn = () => !!S.user;
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
    set(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  const today = () => { const d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000); };
  const dayText = n => { const d = new Date(n * 86400000); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
  function api(method, route, body) {
    return fetch('/api/account/' + route, { method, credentials: 'same-origin', headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'x-om-learner': '1' },
      body: body ? JSON.stringify(body) : undefined })
      .then(r => r.json().catch(() => ({})).then(j => { if (!r.ok) { const e = new Error(j.error || 'Something went wrong. Please try again.'); e.status = r.status; throw e; } return j; }));
  }
  function normal(d) { const b = blank(); if (!d || typeof d !== 'object') return b; for (const k in b) if (d[k] !== undefined && d[k] !== null) b[k] = d[k]; if (d.test === null) b.test = null; if (d.sheet === null) b.sheet = null; return b; }

  /* save: at once in this browser, and to the account a moment later (several changes go in one request) */
  function save() {
    if (!signedIn()) return;
    if (isGuest()) { store.set(GKEY, S.data); return; }
    store.set(CACHE, { user: S.user, data: S.data, dirty: true });
    clearTimeout(S.saving);
    S.saving = setTimeout(() => {
      api('POST', 'data', { data: S.data }).then(() => { S.offline = false; store.set(CACHE, { user: S.user, data: S.data, dirty: false }); syncNote(); })
        .catch(e => { if (e.status === 401) return signedOut(); S.offline = true; syncNote(); });
    }, 1200);
  }
  addEventListener('online', () => { if (S.offline) save(); });
  function syncNote() { const n = $('#me-sync'); if (n) n.textContent = S.offline ? 'Not saved to your account yet (no connection). It is kept on this device and will be saved when you are back online.' : ''; }

  function setUser(user, data) {
    S.user = user; S.data = normal(data);
    // marks made before accounts existed ("Mark done", kept in this browser) become "solved", once
    const old = store.get('done-problems');
    if (Array.isArray(old) && old.length) { old.forEach(k => { if (!S.data.marks[k]) S.data.marks[k] = { s: 'solved', t: today() }; }); store.set('done-problems', null); save(); }
    store.set(HINT, true); store.set(CACHE, { user: S.user, data: S.data });
  }
  function signedOut() { S.user = null; S.data = blank(); store.set(HINT, null); store.set(CACHE, null); if (GUEST_ON) asGuest(); refresh(); }

  /* ---------------------------------------------------------------- marks, reminders, streaks */
  const markOf = key => (signedIn() && S.data.marks[key] ? S.data.marks[key].s : null);
  function setMark(key, s) {
    const m = S.data.marks;
    if (s && m[key] && m[key].s === s && m[key].r != null) m[key] = { s, t: today(), r: null };   // marked again after a reminder: the retry is done
    else if (!s || (m[key] && m[key].s === s)) delete m[key];
    else m[key] = { s, t: today(), r: s === 'solved' ? null : (m[key] && m[key].r) || null };
    practised(); save();
  }
  function setRemind(key, days) { const m = S.data.marks[key]; if (!m) return; m.r = days === null || days === undefined || isNaN(days) ? null : days; m.t = today(); save(); }
  function practised() { const d = today(); if (!S.data.days.includes(d)) { S.data.days.push(d); S.data.days = S.data.days.slice(-400); } }
  function streak() {
    const set = new Set(S.data.days); let d = today();
    if (!set.has(d)) d--;           // yesterday still counts until today ends
    let n = 0; while (set.has(d)) { n++; d--; }
    return { n, today: set.has(today()), best: bestStreak() };
  }
  function bestStreak() { const ds = S.data.days.slice().sort((a, b) => a - b); let best = 0, run = 0; ds.forEach((d, i) => { run = i && d === ds[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); }); return best; }
  function due() {
    const t = today(), byKey = OM.byKey;
    return Object.entries(S.data.marks).filter(([k, m]) => m.r != null && t >= m.t + m.r && byKey[k]).map(([k, m]) => ({ r: byKey[k], m, late: t - (m.t + m.r) }))
      .sort((a, b) => b.late - a.late);
  }

  /* ---------------------------------------------------------------- locks */
  function locked(label, extra) {
    return '<button type="button" class="lockbtn pressable' + (extra ? ' ' + extra : '') + '" data-locked="1" title="Sign up (free) to use this">' + LOCK + '<span>' + label + '</span></button>';
  }
  function toSignup() { store.set(BACK, location.hash || '#home'); location.hash = 'account-signup'; }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-locked]'); if (!b) return;
    e.preventDefault(); toSignup();
  });

  /* ---------------------------------------------------------------- on a problem card */
  const simId = key => { let h = 2166136261; for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  function cardActions(r) {
    if (!signedIn()) {
      // one quiet line in place of the account's controls (2026-12-23: the dimmed copies of every control read as clutter)
      return '<div class="lacts"><a class="lockline" href="#account-signup" data-locked="1">' + LOCK + '<span>Sign up free to mark this problem</span></a></div>';
    }
    const m = S.data.marks[r.key], s = m ? m.s : null, picked = S.data.pick.includes(r.key);
    return '<div class="lacts"><div class="markseg" role="group" aria-label="My progress on problem ' + esc(r.num) + '">' +
      MARKS.map(([v, l]) => '<button type="button" class="pressable mk-' + v + '" data-mark="' + v + '" data-key="' + esc(r.key) + '" aria-pressed="' + (s === v) + '">' + l + '</button>').join('') + '</div>' +
      (s ? '<label class="remind">Try again <select data-remind="' + esc(r.key) + '">' +
        [['', s === 'solved' ? 'not planned' : 'no reminder'], ['0', 'today']].concat(REMIND.map(d => [String(d), 'in ' + d + ' days'])).map(([v, l]) => '<option value="' + v + '"' + (String(m.r == null ? '' : m.r) === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>' : '') +
      '<button type="button" class="pickbtn pressable" data-pick="' + esc(r.key) + '" aria-pressed="' + picked + '">' + (picked ? 'Saved' : 'Save') + '</button>' +
      '<a class="simlink" href="#similar-' + simId(r.key) + '">Similar problems</a></div>';
  }
  function redrawCard(key) {
    $$('.pcard[data-key]').forEach(c => {
      if (c.dataset.key !== key) return;
      const r = OM.byKey[key], old = c.querySelector('.lacts'); if (!old) return;
      old.outerHTML = cardActions(r);
      c.classList.toggle('is-done', markOf(key) === 'solved');
    });
    tray(); OM.markChanged && OM.markChanged();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-mark]');
    if (b) { setMark(b.dataset.key, b.dataset.mark); redrawCard(b.dataset.key); const nb = $$('[data-mark="' + b.dataset.mark + '"]').find(x => x.dataset.key === b.dataset.key); if (nb) nb.focus(); return; }
    const p = e.target.closest('[data-pick]');
    if (p) { const k = p.dataset.pick, i = S.data.pick.indexOf(k); if (i >= 0) S.data.pick.splice(i, 1); else if (S.data.pick.length < 60) S.data.pick.push(k); else { ask({ title: 'Saved is full', text: 'Saved holds up to 60 problems. Take one out first, or add these to your collections.', cancel: '' }); return; } save(); redrawCard(k); return; }
  });
  document.addEventListener('change', e => {
    const s = e.target.closest('select[data-remind]'); if (!s) return;
    setRemind(s.dataset.remind, s.value === '' ? null : +s.value);
  });

  /* the picked set: a small tray at the foot of the screen while it holds problems */
  function tray() {
    let t = $('#picktray');
    const n = signedIn() ? S.data.pick.length : 0;
    if (!n || ['myset', 'print', 'test', 'account'].includes(document.body.dataset.view)) { if (t) t.remove(); return; }
    if (!t) { t = document.createElement('a'); t.id = 'picktray'; t.className = 'picktray'; t.href = '#myset'; document.body.appendChild(t); }
    t.innerHTML = 'Saved: <b>' + n + '</b> ' + (n === 1 ? 'problem' : 'problems') + '<span class="sr">. Open it to print or share.</span>';
  }

  /* ---------------------------------------------------------------- "Share this view", beside the Problems filters */
  function shareButton() {
    // works without an account: the link is the view itself (since 2026-12-23); signed in, it is kept under My progress too
    return '<span class="sharebox"><button type="button" class="btn ghost sm pressable" data-shareview="1">Share this view</button><span class="small muted lt-msg" role="status" aria-live="polite"></span></span>';
  }
  // a fair sample: problems with a picture first (they print), unsolved before solved, otherwise at random
  function sample(list, k) {
    const t = today(), again = r => { const m = S.data.marks[r.key]; return m && m.r != null && t >= m.t + m.r; };
    const score = r => (r.pic ? 0 : 2) + (markOf(r.key) === 'solved' && !again(r) ? 4 : 0) + Math.random();
    return list.map(r => [score(r), r]).sort((a, b) => a[0] - b[0]).slice(0, k).map(x => x[1]);
  }
  document.addEventListener('click', e => {
    const sv = e.target.closest('[data-shareview]');
    if (sv) {
      // a filtered view is already a link; it is saved to the account too, so it shows under My progress
      const hash = location.hash.slice(1) || 'problems', url = location.origin + location.pathname + '#' + hash;
      copy(url, sv.parentNode.querySelector('.lt-msg'), 'Link copied. Anyone who opens it sees these filters; no account needed.');
      if (signedIn() && !isGuest()) api('POST', 'share', { kind: 'view', view: hash, title: OM.currentSummary() }).catch(() => {});
    }
  });
  function copy(text, msgEl, okText) {
    const done = ok => { if (msgEl) msgEl.innerHTML = ok ? esc(okText) : 'Copy this link: <input class="input copyfield" readonly value="' + esc(text) + '">'; const f = msgEl && msgEl.querySelector('.copyfield'); if (f) { f.focus(); f.select(); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); else done(false);
  }

  /* ---------------------------------------------------------------- problem of the day */
  // one problem a day for each category (owner, 2026-12-20): the same for everyone on a given day, chosen by the
  // date from the category's tagged problems with a picture. Category codes are unique across the two olympiads.
  const POTD_OLYS = ['BdMO', 'BdPhO'];
  function potd(cat) {
    const pool = OM.TAGGED.filter(r => r.cat === cat && r.pic);
    if (!pool.length) return null;
    let h = 2166136261; const s = cat + today(); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return pool[(h >>> 0) % pool.length];
  }
  // an olympiad's problems of the day as a list of links, one per category
  function potdList(o, cls) {
    return '<ul class="potdlist' + (cls ? ' ' + cls : '') + '">' + (OM.A.cats[o] || []).map(c => {
      const r = potd(c); if (!r) return '';
      return '<li><a href="#similar-' + simId(r.key) + '" data-potd="' + esc(c) + '"><b>' + esc(OM.catLabel(c)) + '</b>' +
        '<span class="small">' + esc(OM.paperHead(r.p) + ', problem ' + r.num) + '</span>' +
        '<span class="small muted">' + esc(r.prim.map(OM.tagLabel).join(', ')) + '</span></a></li>';
    }).join('') + '</ul>';
  }
  function homePractice() {
    const box = $('#home-practice'); if (!box) return;
    box.classList.toggle('tight', !signedIn());
    if (!signedIn()) {
      box.innerHTML = '<div class="wrap practice locked-card"><div><h2 class="h3">Problem of the day, and a streak</h2>' +
        '<p class="small muted">A new problem every day for each BdMO and BdPhO category, a streak for each day you practise, and reminders for the problems you got stuck on.</p></div>' +
        locked('Sign up free to start', 'big') + '</div>';
      return;
    }
    const st = streak(), d = due();
    box.innerHTML = '<div class="wrap practice"><div class="pr-head"><h2 class="h2">Your practice</h2><a href="#me">My progress</a></div>' +
      '<div class="pr-grid"><div class="streakbox"><span class="big">' + st.n + '</span> <span>' + (st.n === 1 ? 'day' : 'days') + ' in a row</span>' +
      '<p class="small muted">' + (st.today ? 'You have practised today.' : 'Mark a problem today to keep it going.') + (d.length ? ' <a href="#me-due">' + d.length + ' reminder' + (d.length === 1 ? '' : 's') + ' due</a>.' : '') + '</p></div>' +
      POTD_OLYS.map(o => '<section class="potd"><h3 class="small muted">Problems of the day, ' + o + '</h3>' + potdList(o) + '</section>').join('') +
      '</div></div>';
  }

  /* the problem of the day opens in a popup over the page: its card (picture, marks, Open paper), and a way on to
     similar problems. The link still goes to the similar-problems page where a popup cannot open. */
  function potdPopup(cat) {
    const r = potd(cat); if (!r) return false;
    let d = $('#potd-dlg');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'potd-dlg'; d.className = 'potddlg'; d.setAttribute('aria-labelledby', 'potd-h');
      document.body.appendChild(d);
      const bd = backdrop(d);
      d.addEventListener('click', e => {
        if (bd(e) || e.target.closest('.dlgclose') || e.target.closest('a[href^="#"]')) d.close();   // the backdrop, Close, or a link on
      });
    }
    d.innerHTML = '<div class="dlghead"><h2 class="h3" id="potd-h">Problem of the day, ' + esc(r.o + ' ' + OM.catLabel(cat)) + '</h2>' +
      '<button type="button" class="dlgclose" aria-label="Close">' + '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M4 4l10 10M14 4L4 14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></div>' +
      '<p class="small muted dlgsub">The same problem for everyone today; a new one tomorrow. Mark it to keep your streak.</p>' +
      '<ul class="plist">' + OM.probCard(r) + '</ul>';
    if (typeof d.showModal !== 'function') return false;
    d.showModal(); d.querySelector('.dlgclose').focus();
    return true;
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-potd]'); if (!a) return;
    if (potdPopup(a.dataset.potd)) e.preventDefault();
  });

  /* my marks as a filter: chips for the Problems filters (and the worksheet and test pages, which share them), and a
     bar over any other list of problems (Saved, collections, worksheets, shared sets, similar problems) */
  const MK = [['', 'All'], ['none', 'Not marked'], ['solved', 'Solved'], ['attempted', 'Attempted'], ['stuck', 'Stuck']];
  const mkCount = (rows, v) => v === '' ? rows.length : rows.filter(r => (markOf(r.key) || 'none') === v).length;
  function markChips(value, rows) {
    if (!signedIn()) return MK.slice(2).map(([, l]) => '<button type="button" class="chip pressable lockchip" data-locked="1" title="Sign up (free) to mark problems">' + LOCK + esc(l) + '</button>').join('');
    return MK.map(([v, l]) => '<button type="button" class="chip pressable" data-mk="' + v + '" aria-pressed="' + ((value || '') === v) + '">' + esc(l) + ' <span class="ct">' + OM.fmt(mkCount(rows, v)) + '</span></button>').join('');
  }
  function markBar(rows) {
    if (!signedIn() || rows.length < 2) return '';
    return '<div class="chips mkbar" role="group" aria-label="Show by my marks">' + MK.map(([v, l]) => '<button type="button" class="chip pressable" data-mkbar="' + v + '" aria-pressed="' + (v === '') + '">' + esc(l) + ' <span class="ct">' + mkCount(rows, v) + '</span></button>').join('') + '</div>';
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-mkbar]'); if (!b) return;
    const scope = b.closest('[data-mkscope]'), v = b.dataset.mkbar; if (!scope) return;
    $$('[data-mkbar]', scope).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $$('.pcard[data-key]', scope).forEach(c => { c.hidden = v !== '' && (markOf(c.dataset.key) || 'none') !== v; });
  });

  /* ---------------------------------------------------------------- views */
  const view = name => $('#v-' + name);
  function problemCards(rows, opts) { return '<ul class="plist' + (opts && opts.compact ? ' compact' : '') + '">' + rows.map(r => OM.probCard(r)).join('') + '</ul>'; }
  const needAccount = (name, what) => {
    view(name).innerHTML = '<div class="wrap viewhead"><h1 class="title">' + esc(what) + '</h1><p class="lede">This needs a free account. It keeps your progress and your sets, on every device you sign in on.</p>' +
      '<p class="gateacts"><a class="btn pressable" href="#account-signup">Create a free account</a><a class="btn ghost pressable" href="#account-signin">Sign in</a></p></div>';
  };

  /* similar problems: sharing a technique (subtopic) first, then the same topics, then the same main topic */
  function similar(tokens) {
    const id = tokens[0], r = OM.ROWS.find(x => simId(x.key) === id);
    const v = view('similar');
    if (!r) { v.innerHTML = '<div class="wrap viewhead"><h1 class="title">Problem not found</h1><p class="lede">This link points to a problem the archive no longer lists. <a href="#problems">Browse problems by topic</a>.</p></div>'; return; }
    if (!signedIn()) { needAccount('similar', 'Similar problems'); return; }
    const subs = [...r.tags].filter(t => t.includes('/')), mainT = [...r.tPrim];
    const seen = new Set([r.key]);
    const pool = OM.TAGGED.filter(x => x.o === r.o && x.key !== r.key);
    const score = x => (x.cat === r.cat ? 2 : 0) + (x.y && r.y ? -Math.abs(x.y - r.y) / 20 : 0);
    const take = (f, n) => pool.filter(x => !seen.has(x.key) && f(x)).map(x => [score(x), x]).sort((a, b) => b[0] - a[0]).slice(0, n).map(z => { seen.add(z[1].key); return z[1]; });
    const bySub = subs.length ? take(x => subs.some(s => x.tags.has(s)), 12) : [];
    const sameSet = take(x => x.tAll.size === r.tAll.size && [...r.tAll].every(t => x.tAll.has(t)), 12);
    const sameMain = take(x => mainT.some(t => x.tPrim.has(t)) && x.cat === r.cat, 12);
    const sec = (h, sub, rows) => rows.length ? '<h2 class="h2 simh">' + esc(h) + ' <span class="muted small">' + rows.length + '</span></h2><p class="small muted">' + esc(sub) + '</p>' + problemCards(rows) : '';
    v.innerHTML = '<div class="wrap viewhead"><h1 class="title">Similar problems</h1><p class="lede">Problems that share a technique or a topic with this one, closest first: same category, then nearby years.</p></div>' +
      '<div class="wrap" data-mkscope="1">' + markBar([r].concat(bySub, sameSet, sameMain)) + problemCards([r]) +
      sec('Same technique', 'They share a subtopic: ' + subs.map(OM.tagLabel).join(', ') + '.', bySub) +
      sec('Same mix of topics', 'Tagged with exactly ' + [...r.tAll].map(t => OM.TOPIC[t].label).join(' and ') + '.', sameSet) +
      sec('Same main topic, same category', OM.catLabel(r.cat) + ' problems whose main topic is ' + mainT.map(t => OM.TOPIC[t].label).join(' or ') + '.', sameMain) +
      (!bySub.length && !sameSet.length && !sameMain.length ? '<p class="empty-state">No similar problems found in the archive yet.</p>' : '') + '</div>';
  }

  /* titles of sets saved before 2026-12-24 named a subtopic alone ("Worksheet: BdMO, Secondary, Triangles"). A worksheet
     keeps its filters, so its title is made again from them; a collection kept before then has only its title, so a
     default worksheet title gets the main topic put back where the subtopic's name is unambiguous in that olympiad */
  let subByName = null;
  function fixTitle(t) {
    const m = /^Worksheet: ([^,]+), (.*)$/.exec(t || ''); if (!m) return t;
    if (!subByName) {
      subByName = {};
      for (const top in OM.A.subtopics) for (const [code, label] of OM.A.subtopics[top]) { const o = OM.TOPIC[top] && OM.TOPIC[top].o, k = o + '|' + label; (subByName[k] = subByName[k] || []).push(top + '/' + code); }
    }
    const mains = new Set(Object.values(OM.TOPIC).map(x => x.label));
    return 'Worksheet: ' + m[1] + ', ' + m[2].split(', ').map(part => { const hit = subByName[m[1] + '|' + part]; return hit && hit.length === 1 && !mains.has(part) ? OM.tagLabel(hit[0]) : part; }).join(', ');
  }
  const sheetTitle = sh => sh.st ? 'Worksheet: ' + OM.summaryOf(Object.assign(OM.newFilters(), sh.st)) : fixTitle(sh.title);
  const setTitle = x => x.st ? x.title : fixTitle(x.title);

  /* a set of problems: picked (#myset), generated (#worksheet), or opened from a shared link (#set-<id>) */
  const blk = name => $('[data-blk="' + name + '"]');
  function setView(name, title, keys, opts) {
    const rows = keys.map(k => OM.byKey[k]).filter(Boolean);
    const gone = keys.length - rows.length;
    const v = opts.into || view(name), H = opts.into ? 'h2' : 'h1';
    v.dataset.blk = name;
    const acts = opts.readOnly ? (signedIn() ? '<button type="button" class="btn pressable" data-savecopy="1">Add a copy to my collections</button>' : '') :
      '<button type="button" class="btn pressable" data-print="' + name + '">Print</button>' +
      '<button type="button" class="btn ghost pressable" data-pdf="' + name + '">Download PDF</button>' +
      // a worksheet's printout can list its filters at the top; the reader chooses, and the choice is kept
      (opts.st ? '<label class="check printfilt"><input type="checkbox" data-printfilt="1"' + (S.data.pref.printFilters === false ? '' : ' checked') + '> Show the filters on the printout and PDF</label>' : '') +
      '<button type="button" class="btn ghost pressable" data-shareset="' + name + '">Share with my class</button>' +
      (opts.regen ? '<button type="button" class="btn ghost pressable" data-regen="1">New problems, same filters</button>' : '') +
      (opts.clear ? '<button type="button" class="btn ghost pressable" data-clearpick="1">Empty Saved</button>' : '') +
      '<button type="button" class="btn ghost pressable" data-keepset="' + name + '">Add to my collections</button>';
    v.innerHTML = '<div class="wrap viewhead' + (opts.into ? ' sethead' : '') + '"><' + H + ' class="title">' + esc(title) + '</' + H + '>' +
      '<p class="lede">' + OM.plural(rows.length, 'problem') + (opts.lede ? '. ' + esc(opts.lede) : '.') + (gone ? ' ' + gone + ' no longer in the archive.' : '') + '</p>' +
      '<div class="setacts">' + acts + (opts.readOnly ? '<button type="button" class="btn ghost pressable" data-print="' + name + '">Print</button><button type="button" class="btn ghost pressable" data-pdf="' + name + '">Download PDF</button>' : '') + '</div><p class="small muted setmsg" role="status" aria-live="polite"></p></div>' +
      '<div class="wrap" data-mkscope="1">' + (rows.length ? markBar(rows) + problemCards(rows) : '<p class="empty-state">No problems here yet. On <a href="#problems">Problems</a>, press "Save" on a problem, or make a <a href="#worksheet">custom worksheet</a>.</p>') + '</div>';
    v.dataset.keys = JSON.stringify(rows.map(r => r.key)); v.dataset.title = title; v._st = opts.st || null;
    // a worksheet made from filters: each problem can be swapped for another that matches them (one already done, say)
    if (opts.swap) $$('.pcard', v).forEach(c => { const a = $('.acts', c), rb = a && $('.repbtn', a); if (a) (rb || a).insertAdjacentHTML(rb ? 'beforebegin' : 'beforeend', '<button type="button" class="btn sm ghost pressable swapbtn" data-swap="' + esc(c.dataset.key) + '">Swap this problem</button>'); });
  }
  document.addEventListener('click', e => {
    const p = e.target.closest('[data-print]');
    if (p) { const v = blk(p.dataset.print); const st = v._st;
      printSet(v.dataset.title, JSON.parse(v.dataset.keys || '[]'), p.dataset.print === 'worksheet', st && S.data.pref.printFilters !== false ? OM.filterList(Object.assign(OM.newFilters(), st)) : null); return; }
    const pd = e.target.closest('[data-pdf]');
    if (pd) {
      const v = blk(pd.dataset.pdf), st = v._st;
      downloadPdf(v.dataset.title, JSON.parse(v.dataset.keys || '[]'), pd.dataset.pdf === 'worksheet', st && S.data.pref.printFilters !== false ? OM.filterList(Object.assign(OM.newFilters(), st)) : null, pd, v.querySelector('.setmsg'));
      return;
    }
    const s = e.target.closest('[data-shareset]');
    if (s) {
      const v = blk(s.dataset.shareset), keys = JSON.parse(v.dataset.keys || '[]'), msg = v.querySelector('.setmsg');
      if (!keys.length) return;
      const sig = setSig(keys), had = S.data.shares[sig];
      if (had && had.code) { shareDlg(sig, v.dataset.title); return; }
      if (isGuest()) { msg.innerHTML = 'Sharing needs a real account, even on staging: links and codes are kept in the live database. <a href="#account-signin">Sign in</a>'; return; }
      s.disabled = true; msg.textContent = 'Making a link and a code...';
      api('POST', 'share', { kind: 'set', items: keys, title: v.dataset.title }).then(r => {
        s.disabled = false; msg.textContent = '';
        S.data.shares[sig] = { id: r.id, code: r.code || '', t: Date.now() };
        const ks = Object.keys(S.data.shares); if (ks.length > 100) ks.sort((a, b) => S.data.shares[a].t - S.data.shares[b].t).slice(0, ks.length - 100).forEach(k => delete S.data.shares[k]);
        save(); shareDlg(sig, v.dataset.title);
      }).catch(er => { s.disabled = false; msg.textContent = er.message; });
      return;
    }
    const k = e.target.closest('[data-keepset]');
    if (k) {
      const v = blk(k.dataset.keepset), keys = JSON.parse(v.dataset.keys || '[]');
      // the same problems already kept (a worksheet added twice): say so first, and add again only on "Save anyway"
      const same = keys.slice().sort().join('|'), twin = S.data.sets.find(x => x.keys.slice().sort().join('|') === same);
      (twin ? sure('Already in your collections', 'Save anyway', 'These ' + OM.plural(keys.length, 'problem') + ' are already in your collections, as "' + setTitle(twin) + '".') : Promise.resolve(true))
        .then(go => go && ask({ title: 'Name this collection', input: v.dataset.title || 'My collection', ok: 'Add to collections' }))
        .then(title => {
          if (title === null || title === false) return;
          const set = { t: Date.now(), title: title.trim().slice(0, 120) || 'My collection', keys };
          if (v._st) set.st = JSON.parse(JSON.stringify(v._st));
          S.data.sets.unshift(set); S.data.sets = S.data.sets.slice(0, 100); save();
          v.querySelector('.setmsg').textContent = 'Added to your collections, under My progress.';
        });
      return;
    }
    if (e.target.closest('[data-clearpick]')) { sure('Empty Saved?', 'Empty Saved', 'Every problem comes out of Saved. Your marks and collections stay.').then(y => { if (y) { S.data.pick = []; save(); route(); } }); return; }
    if (e.target.closest('[data-regen]')) {
      const sh = S.data.sheet; if (sh && sh.st) makeSheet(sh.st, sh.keys.length, sh.out);
      return;
    }
    const sw = e.target.closest('[data-swap]');
    if (sw) {
      // another problem from the same filters takes this one's place; the one swapped out stays off this sheet,
      // and off its "New problems, same filters" too
      const sh = S.data.sheet, old = sw.dataset.swap, at = sh ? sh.keys.indexOf(old) : -1;
      if (at < 0 || !sh.st) return;
      const say = t => { const m = blk('worksheet').querySelector('.setmsg'); if (m) m.textContent = t; };
      const out = (sh.out || []).concat(old), skip = new Set(sh.keys.concat(out));
      const next = sample(OM.filterRows(Object.assign(OM.newFilters(), sh.st)).filter(r => !skip.has(r.key)), 1)[0];
      if (!next) { say('No other problem matches these filters, so this one stays. Widen the filters for more.'); return; }
      sh.keys[at] = next.key; sh.out = out.slice(-500); save(); sheetResult();
      const c = $('#ws-out .pcard[data-key="' + CSS.escape(next.key) + '"]');
      if (c) { c.focus({ preventScroll: true }); c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      say('Swapped. The new problem is number ' + (at + 1) + ' on the sheet.');
      return;
    }
    if (e.target.closest('[data-savecopy]')) {
      const v = blk('set'); S.data.sets.unshift({ t: Date.now(), title: v.dataset.title, keys: JSON.parse(v.dataset.keys || '[]') }); save();
      v.querySelector('.setmsg').textContent = 'Added to your collections, under My progress.';
    }
  });
  document.addEventListener('change', e => {
    const c = e.target.closest('[data-printfilt]');
    if (c) { S.data.pref = Object.assign({}, S.data.pref, { printFilters: c.checked }); save(); }
  });
  /* sharing a set (owner, 2026-12-24): by a link or by a 6-character code typed on the site, and either one opens only
     for someone signed in. "New link and code" replaces both; the old ones stop working (api/account.js, migration 0010) */
  const setSig = keys => { let h = 5381; for (const ch of keys.slice().sort().join('|')) h = (h * 33 + ch.charCodeAt(0)) >>> 0; return keys.length + '-' + h.toString(36); };
  const setLink = id => location.origin + location.pathname + '#set-' + id;
  const showCode = c => c.slice(0, 3) + ' ' + c.slice(3);
  function shareDlg(sig, title) {
    let d = $('#share-dlg'); if (d) d.remove();
    d = document.createElement('dialog'); d.id = 'share-dlg'; d.className = 'askdlg sharedlg'; d.setAttribute('aria-labelledby', 'share-h');
    const draw = () => {
      const sh = S.data.shares[sig];
      d.innerHTML = '<h2 class="h3" id="share-h">Share this set</h2><p class="asktext">' + esc(title) + '</p>' +
        '<p class="small muted">Only people with a free account can open it: they open the link, or type the code under My progress or on Custom worksheet.</p>' +
        '<label class="sharerow"><span class="lbl">Link</span><input class="input" readonly value="' + esc(setLink(sh.id)) + '"><button type="button" class="btn ghost sm pressable" data-copy="' + esc(setLink(sh.id)) + '">Copy</button></label>' +
        (sh.code ? '<div class="sharerow"><span class="lbl">Code</span><output class="setcode">' + esc(showCode(sh.code)) + '</output><button type="button" class="btn ghost sm pressable" data-copy="' + esc(sh.code) + '">Copy</button></div>'
          : '<p class="small muted">Set codes are not switched on yet: share the link for now.</p>') +
        '<p class="small muted sharemsg" role="status" aria-live="polite"></p>' +
        '<div class="askacts"><button type="button" class="btn ghost pressable" data-renew="1">New link and code</button><button type="button" class="btn pressable" data-done="1">Done</button></div>';
    };
    draw(); document.body.appendChild(d);
    const bd = backdrop(d);
    d.addEventListener('click', e => {
      if (bd(e) || e.target.closest('[data-done]')) { d.close(); return; }
      const c = e.target.closest('[data-copy]');
      if (c) { copy(c.dataset.copy, d.querySelector('.sharemsg'), 'Copied.'); return; }
      const rn = e.target.closest('[data-renew]');
      if (rn) sure('Make a new link and code?', 'Make new ones', 'The old link and code stop working at once. Anyone who has not opened the set yet needs the new ones.').then(y => {
        if (!y) return;
        rn.disabled = true; d.querySelector('.sharemsg').textContent = 'Making new ones...';
        api('POST', 'share/refresh', { id: S.data.shares[sig].id }).then(r => {
          S.data.shares[sig] = { id: r.id, code: r.code || '', t: Date.now() }; save(); draw();
          d.querySelector('.sharemsg').textContent = 'New link and code made. The old ones no longer work.';
        }).catch(er => {
          if (er.status === 404) { delete S.data.shares[sig]; save(); d.close(); return; }
          rn.disabled = false; d.querySelector('.sharemsg').textContent = er.message;
        });
      });
    });
    d.addEventListener('close', () => d.remove());
    d.showModal();
  }
  // "Have a set code?": opens #set-<code>
  const codeBox = () => '<form class="codebox" data-codebox="1"><label for="cb-in" class="small">Have a set code?</label><input id="cb-in" class="input" name="code" maxlength="9" autocomplete="off" spellcheck="false" placeholder="ABC 234"><button type="submit" class="btn ghost sm pressable">Open</button><span class="small muted cbmsg" role="status" aria-live="polite"></span></form>';
  document.addEventListener('submit', e => {
    const f = e.target.closest('[data-codebox]'); if (!f) return;
    e.preventDefault();
    const c = f.code.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(c)) { f.querySelector('.cbmsg').textContent = 'A set code has 6 letters and numbers, like ABC 234.'; f.code.focus(); return; }
    location.hash = 'set-' + c;
  });
  function sharedSet(tokens) {
    const tok = tokens[0] || '', v = view('set'), isCode = /^[A-Za-z0-9]{6}$/.test(tok) && !/^[a-z0-9]{8,}$/.test(tok);
    if (!signedIn() || isGuest()) {
      // a shared set opens only for someone signed in (2026-12-24); after signing in they come straight back here
      // (a guest too: the live database opens shared sets only to learners)
      store.set(BACK, location.hash);
      v.innerHTML = '<div class="wrap viewhead"><h1 class="title">A shared set</h1><p class="lede">Someone shared a set of problems with you. Shared sets open with a free account: sign in or create one, and it opens.' + (isGuest() ? ' Guest mode does not cover this: shared sets are kept in the live database.' : '') + '</p>' +
        '<p class="gateacts"><a class="btn pressable" href="#account-signup">Create a free account</a><a class="btn ghost pressable" href="#account-signin">Sign in</a></p></div>';
      return;
    }
    v.innerHTML = '<div class="wrap viewhead"><h1 class="title">A shared set</h1><p class="lede">Loading...</p></div>';
    api('GET', 'share?' + (isCode ? 'code=' + encodeURIComponent(tok.toUpperCase()) : 'id=' + encodeURIComponent(tok))).then(j => {
      const s = j.share;
      if (s.kind === 'view') { location.replace('#' + s.view); return; }
      setView('set', fixTitle(s.title) || 'A shared set', s.items, { readOnly: true, lede: isCode ? 'Opened by its code' : 'Shared with you' });
    }).catch(er => {
      if (er.status === 401 || er.status === 403) { signedOut(); return; }
      v.innerHTML = '<div class="wrap viewhead"><h1 class="title">' + (isCode ? 'This code does not work' : 'This link does not work') + '</h1><p class="lede">' + esc(er.message) + '</p>' + codeBox() + '<p><a href="#problems">Browse problems by topic</a>.</p></div>';
    });
  }

  /* printing: a clean sheet of the problems' pictures, numbered, with where each comes from.
     Each picture prints at its paper's own size: they are saved at 144 dots per inch, so a picture's width in
     CSS pixels (96 an inch) is two thirds of its width in dots. A worksheet's problems are picked at random, so
     their order is free: they are ordered to fill each A4 page (first fit, tallest first), and if the sheet would
     still spill onto one more page, every picture is shrunk together by up to 10% when that saves the page
     (a 10-problem sheet took 3 pages 61% of the time before, 2 pages 81% of the time after, in a trial over 3,000
     random sheets). A set saved by hand keeps its order. */
  const MM = 96 / 25.4, PAGE_W = (210 - 24) * MM, PAGE_H = (297 - 24) * MM;       // A4 less the 12 mm margins (@page)
  const TRUE = 2 / 3;
  // a problem's topics above it: its main topics and their subtopics, each labelled, then any supporting ones.
  // A problem tagged with a main topic alone (the archive gives no subtopic) prints no Subtopic field.
  const uniq = a => [...new Set(a)];
  const topicPairs = r => {
    const pp = r.prim.map(OM.tagParts), tops = uniq(pp.map(x => x[0])), subs = uniq(pp.map(x => x[1]).filter(Boolean)), out = [];
    if (tops.length) out.push([tops.length > 1 ? 'Topics' : 'Topic', tops.join(', ')]);
    if (subs.length) out.push([subs.length > 1 ? 'Subtopics' : 'Subtopic', subs.join(', ')]);
    if (r.sec.length) out.push(['Also uses', r.sec.map(OM.tagLabel).join('; ')]);
    return out;
  };
  const topicLine = r => { const t = topicPairs(r); return t.length ? '<p class="ptopic">' + t.map(([k, v]) => '<span><b>' + esc(k) + ':</b> ' + esc(v) + '</span>').join('') + '</p>' : ''; };
  const srcLine = r => OM.paperHead(r.p) + ' ' + OM.paperLine(r.p) + ', ' + OM.catLabel(r.cat) + ', ' + (r.printed ? 'problem ' : 'position ') + r.num + (r.code ? ' \u00b7 ' + r.code : '');   // with the archive's own code
  const noPic = r => 'No picture yet: see the paper' + (r.page ? ', page ' + r.page : '') + '.';
  const printedOn = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  function sheetHtml(title, rows, avail, f, filt) {
    return '<p class="pbrand">Chintok Olympiad Paper Archive</p><h1>' + esc(title) + '</h1>' +
      (filt && filt.length ? '<p class="pfilters">' + filt.map(([k, v]) => '<span><b>' + esc(k) + ':</b> ' + esc(String(v)) + '</span>').join(' ') + '</p>' : '') + '<p class="pmeta">' + OM.plural(rows.length, 'problem') + '. Printed ' + printedOn() + '.</p>' +
      '<ol>' + rows.map(r => '<li><p class="psrc">' + esc(srcLine(r)) + '</p>' + topicLine(r) +
        (r.pic ? '<img src="crops/' + encodeURIComponent(r.pic[0]) + '" width="' + r.pic[1] + '" height="' + r.pic[2] + '" style="width:' + (Math.min(r.pic[1] * TRUE, avail || 1e9) * f).toFixed(1) + 'px" alt="">' : '<p class="pnopic">' + esc(noPic(r)) + '</p>') + '</li>').join('') + '</ol>';
  }
  function fitPages(title, rows, box, filt) {
    // measured off screen at the printed width; the pictures' heights follow from their sizes, loaded or not
    box.classList.add('measure');
    box.innerHTML = sheetHtml(title, rows, 0, 1, filt);
    const ol = $('ol', box), avail = ol.clientWidth - parseFloat(getComputedStyle(ol).paddingLeft), top = ol.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.innerHTML = sheetHtml(title, rows, avail, 1, filt);
    const gap = parseFloat(getComputedStyle($('li', box)).marginBottom) || 0;
    const items = $$('li', box).map((li, i) => { const im = $('img', li), ih = im ? im.getBoundingClientRect().height : 0; return { r: rows[i], t: li.getBoundingClientRect().height + gap - ih, ih }; });
    box.classList.remove('measure');
    const pack = f => {
      const pages = [];
      for (const x of items.slice().sort((a, b) => (b.t + b.ih) - (a.t + a.ih))) {
        const h = x.t + x.ih * f;
        let pg = pages.find(p => p.room >= h);
        if (!pg) { pg = { room: (pages.length ? PAGE_H : PAGE_H - top) * 0.97, its: [] }; pages.push(pg); }
        pg.room -= h; pg.its.push(x);
      }
      return pages;
    };
    let f = 1, pages = pack(1);
    for (let i = 1; i <= 10; i++) { const p = pack(1 - i / 100); if (p.length < pages.length) { f = 1 - i / 100; pages = p; break; } }
    return { rows: pages.flatMap(p => p.its.map(x => x.r)), avail, f };
  }
  function printSet(title, keys, fit, filt) {
    let rows = keys.map(k => OM.byKey[k]).filter(Boolean), avail = PAGE_W, f = 1;
    const box = $('#printsheet');
    if (fit && rows.length > 1) ({ rows, avail, f } = fitPages(title, rows, box, filt));
    box.innerHTML = sheetHtml(title, rows, avail, f, filt);
    document.body.classList.add('printing');
    const imgs = $$('img', box), wait = imgs.map(i => i.complete ? Promise.resolve() : new Promise(r => { i.onload = i.onerror = r; }));
    Promise.race([Promise.all(wait), new Promise(r => setTimeout(r, 6000))]).then(() => { window.print(); });
  }
  addEventListener('afterprint', () => document.body.classList.remove('printing'));
  let pdfLib = null;
  const loadPdf = () => pdfLib || (pdfLib = new Promise((ok, no) => {
    if (window.SHEETPDF) return ok(window.SHEETPDF);
    const sc = document.createElement('script'); sc.src = 'assets/pdf.js'; sc.onload = () => ok(window.SHEETPDF); sc.onerror = () => { pdfLib = null; no(new Error('The PDF maker could not be loaded. Check the connection and try again.')); };
    document.head.appendChild(sc);
  }));
  const fileName = t => (t.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'Worksheet') + '.pdf';
  function downloadPdf(title, keys, fit, filt, btn, msg) {
    const rows = keys.map(k => OM.byKey[k]).filter(Boolean); if (!rows.length) return;
    btn.disabled = true; msg.textContent = 'Making the PDF...';
    loadPdf().then(P => P.make({
      brand: 'Chintok Olympiad Paper Archive', title, filters: filt || [], meta: OM.plural(rows.length, 'problem') + '. Made ' + printedOn() + '.', fit,
      items: rows.map(r => ({ src: srcLine(r), topics: topicPairs(r), pic: r.pic ? { url: 'crops/' + encodeURIComponent(r.pic[0]), w: r.pic[1], h: r.pic[2] } : null, nopic: noPic(r) })),
    }, (i, n) => { msg.textContent = 'Making the PDF: picture ' + i + ' of ' + n + '...'; })).then(blob => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName(title);
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      btn.disabled = false; msg.textContent = 'PDF downloaded.';
    }).catch(er => { btn.disabled = false; msg.textContent = er.message || 'The PDF could not be made. Please try again.'; });
  }

  /* the Problems menu's own pages: a custom worksheet, and a timed test, each from the full set of Problems filters */
  const WS = { st: null, size: 10 }, TB = { st: null };
  function builder(name, box, st, count, acts) {
    const draw = () => {
      OM.renderFilters(st, '#' + box, draw);
      const n = OM.filterRows(st).length;
      $('#' + name + '-count').innerHTML = '<strong>' + OM.plural(n, 'problem') + '</strong> match: ' + esc(OM.summaryOf(st));
      acts(n);
    };
    draw();
    const fold = $('#' + box).closest('details');
    if (fold) fold.addEventListener('toggle', () => { if (fold.open) draw(); });
  }
  function makeSheet(st, k, gone) {
    const skip = new Set(gone || []), pick = sample(OM.filterRows(st).filter(r => !skip.has(r.key)), k);
    S.data.sheet = { t: Date.now(), title: 'Worksheet: ' + OM.summaryOf(st), keys: pick.map(r => r.key), st: JSON.parse(JSON.stringify(st)), out: (gone || []).slice() };
    save(); sheetResult(); const out = $('#ws-out'); if (out) out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function sheetResult() {
    const out = $('#ws-out'); if (!out) return;
    if (!S.data.sheet) { out.innerHTML = ''; return; }
    setView('worksheet', sheetTitle(S.data.sheet), S.data.sheet.keys, { into: out, regen: !!S.data.sheet.st, swap: !!S.data.sheet.st, st: S.data.sheet.st || null, lede: 'Chosen at random from the filters, problems with a picture and ones you have not solved first' });
  }
  function worksheetView() {
    const v = view('worksheet');
    if (!signedIn()) { needAccount('worksheet', 'Custom worksheet'); return; }
    if (!WS.st) WS.st = S.data.sheet && S.data.sheet.st ? Object.assign(OM.newFilters(), S.data.sheet.st) : OM.newFilters();
    v.innerHTML = '<div class="wrap viewhead"><h1 class="title">Custom worksheet</h1><p class="lede">A sheet of problems picked at random, ones with a picture and ones you have not solved first. Change what you get to choose the olympiad, category, topics or years.</p>' + codeBox() + '</div>' +
      '<div class="wrap"><div class="buildbar"><p class="small" id="worksheet-count"></p><div class="bb-acts" id="ws-acts"></div></div>' +
      '<details class="moref buildmore"><summary>Change what you get</summary><div class="filters" id="ws-filters"></div></details></div><div id="ws-out"></div>';
    builder('worksheet', 'ws-filters', WS.st, null, n => {
      $('#ws-acts').innerHTML = n ? '<span class="bb-label">Problems on the sheet</span>' + OM.seg('ws-size', [['5', '5'], ['10', '10'], ['15', '15']], String(WS.size), 'Problems on the sheet') +
        '<button type="button" class="btn pressable" id="ws-make">Make the worksheet</button>' + (n < WS.size ? '<span class="small muted">Only ' + n + ' match, so the sheet has ' + n + '.</span>' : '') : '<span class="small muted">No problems match these filters.</span>';
      const sg = $('#ws-size'); if (sg) { OM.bindSeg(sg, val => { WS.size = +val; }); OM.placeThumb(sg, false); }
      const mk = $('#ws-make'); if (mk) mk.addEventListener('click', () => makeSheet(WS.st, WS.size));
    });
    sheetResult();
  }
  function testBuilder(v) {
    if (!TB.st) TB.st = OM.newFilters();
    v.innerHTML = '<div class="wrap viewhead"><h1 class="title">Timed test</h1><p class="lede">5 problems in 30 minutes or 10 in 60, picked at random. Change what you get to choose the olympiad, category, topics or years. The clock starts only when you press "Start the clock", and keeps running if you reload the page.</p></div>' +
      '<div class="wrap"><div class="buildbar"><p class="small" id="test-count"></p><div class="bb-acts" id="ts-acts"></div></div>' +
      '<details class="moref buildmore"><summary>Change what you get</summary><div class="filters" id="ts-filters"></div></details></div>' + pastTests();
    builder('test', 'ts-filters', TB.st, null, n => {
      $('#ts-acts').innerHTML = (n >= 5 ? '<button type="button" class="btn pressable" data-newtest="5">5 problems, 30 minutes</button>' : '') +
        (n >= 10 ? '<button type="button" class="btn ghost pressable" data-newtest="10">10 problems, 60 minutes</button>' : '') +
        (n < 5 ? '<span class="small muted">A test needs at least 5 matching problems.</span>' : '');
    });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-newtest]'); if (!b || !TB.st) return;
    const n = +b.dataset.newtest, pick = sample(OM.filterRows(TB.st), n);
    S.data.test = { t: Date.now(), start: null, mins: n === 5 ? 30 : 60, title: OM.summaryOf(TB.st), keys: pick.map(r => r.key), from: 'test', res: {}, done: false };
    save(); testView();
  });

  /* the timed test: the clock runs from the first "Start", survives a reload, and stops at the time set */
  let tick = null;
  function testView() {
    const v = view('test');
    if (!signedIn()) { needAccount('test', 'Timed test'); return; }
    const T = S.data.test;
    if (!T) { testBuilder(v); return; }
    const rows = T.keys.map(k => OM.byKey[k]).filter(Boolean);
    const left = () => T.start ? Math.max(0, T.start + T.mins * 60000 - Date.now()) : T.mins * 60000;
    const clock = ms => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    const over = T.done || (T.start && left() === 0);
    v.innerHTML = '<div class="testbar"><div class="wrap"><span class="tb-title">' + esc(T.title) + '</span>' +
      '<span class="tb-clock' + (over ? ' over' : '') + '" id="tb-clock" role="timer" aria-live="off">' + (over ? 'Time is up' : clock(left())) + '</span>' +
      (T.start ? (over ? '' : '<button type="button" class="btn sm pressable" id="tb-finish">Finish now</button>') : '<button type="button" class="btn sm pressable" id="tb-start">Start the clock</button>') +
      '<button type="button" class="btn ghost sm pressable" id="tb-quit">' + (over ? 'Close' : 'Give up') + '</button></div></div>' +
      '<div class="wrap viewhead"><h1 class="title">Timed test: ' + rows.length + ' problems, ' + T.mins + ' minutes</h1>' +
      '<p class="lede">' + (T.start ? (over ? 'Mark each problem below, then save: your marks and the test go to My progress.' : 'Work on paper. When you are done, press Finish now.') : 'The problems show when you start the clock. You can reload the page; the clock keeps running.') + '</p></div>' +
      (T.start ? '<div class="wrap"><ol class="testlist">' + rows.map((r, i) => '<li class="trow"><div class="tnum">' + (i + 1) + '</div><div>' + OM.pictureOf(r) +
        '<p class="small muted">' + esc(OM.paperHead(r.p) + ' ' + OM.paperLine(r.p) + ', ' + OM.catLabel(r.cat)) + '</p>' +
        (over ? '<div class="markseg" role="group" aria-label="How did problem ' + (i + 1) + ' go?">' + MARKS.map(([mv, l]) => '<button type="button" class="pressable mk-' + mv + '" data-tres="' + mv + '" data-key="' + esc(r.key) + '" aria-pressed="' + (T.res[r.key] === mv) + '">' + l + '</button>').join('') + '</div>' : '') +
        '</div></li>').join('') + '</ol>' +
        (over ? '<div class="setacts"><button type="button" class="btn pressable" id="tb-save">Save my results</button><span class="small muted" id="tb-msg"></span></div>' : '') + '</div>' : '');
    clearInterval(tick);
    if (T.start && !over) tick = setInterval(() => {
      const c = $('#tb-clock'); if (!c || document.body.dataset.view !== 'test') { clearInterval(tick); return; }
      const l = left(); c.textContent = clock(l);
      if (l === 0) { clearInterval(tick); testView(); }
    }, 1000);
    const on = (id, f) => { const b = $(id); if (b) b.addEventListener('click', f); };
    on('#tb-start', () => { T.start = Date.now(); practised(); save(); testView(); });
    on('#tb-finish', () => sure('Finish the test now?', 'Finish').then(y => { if (y && !T.done) { T.done = true; T.used = Date.now() - T.start; save(); testView(); } }));
    on('#tb-quit', () => (over ? Promise.resolve(true) : sure('Stop this test?', 'Stop the test', 'It will not be saved.', true)).then(y => { if (y) { S.data.test = null; save(); testView(); scrollTo(0, 0); } }));
    on('#tb-save', () => {
      T.keys.forEach(k => { const s = T.res[k]; if (s) S.data.marks[k] = { s, t: today(), r: s === 'solved' ? null : (S.data.marks[k] && S.data.marks[k].r) || null }; });
      S.data.tests.unshift({ t: T.t, title: T.title, mins: T.mins, used: T.used || T.mins * 60000, keys: T.keys, res: T.res });
      S.data.tests = S.data.tests.slice(0, 50); S.data.test = null; practised(); save();
      location.hash = 'me';
    });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-tres]'); if (!b || !S.data.test) return;
    const k = b.dataset.key; S.data.test.res[k] = S.data.test.res[k] === b.dataset.tres ? undefined : b.dataset.tres; save();
    $$('[data-tres]').filter(x => x.dataset.key === k).forEach(x => x.setAttribute('aria-pressed', String(S.data.test.res[k] === x.dataset.tres)));
  });
  function pastTests() {
    if (!signedIn() || !S.data.tests.length) return '';
    return '<div class="wrap mesec"><h2 class="h2">Past tests</h2><ul class="rows">' + S.data.tests.slice(0, 10).map(t => {
      const n = t.keys.length, sol = t.keys.filter(k => t.res[k] === 'solved').length;
      return '<li class="prow"><div><div class="t">' + esc(t.title) + '</div><div class="m">' + new Date(t.t).toLocaleDateString('en-GB') + ', ' + n + ' problems in ' + Math.round(t.used / 60000) + ' of ' + t.mins + ' minutes</div></div><div class="acts"><b>' + sol + ' of ' + n + ' solved</b></div></li>';
    }).join('') + '</ul></div>';
  }

  /* My progress */
  const ME = { o: 'BdMO', cat: 'Secondary' };
  function meView(tokens) {
    const v = view('me');
    if (!signedIn()) { needAccount('me', 'My progress'); return; }
    if (S.data.pref.o) { ME.o = S.data.pref.o; ME.cat = S.data.pref.cat || ''; }
    const st = streak(), d = due(), marks = Object.entries(S.data.marks).filter(([k]) => OM.byKey[k]);
    const count = s => marks.filter(([, m]) => m.s === s).length;
    const rows = OM.TAGGED.filter(r => r.o === ME.o && (!ME.cat || r.cat === ME.cat));
    const bars = A.topics[ME.o].map(([t, l]) => {
      const inT = rows.filter(r => r.tAll.has(t)), n = inT.length; if (!n) return '';
      const c = s => inT.filter(r => markOf(r.key) === s).length, so = c('solved'), at = c('attempted'), sk = c('stuck');
      return '<li><span class="bl"><a href="#problems-' + ME.o.toLowerCase() + (ME.cat ? '-' + OM.catSlug(ME.cat) : '') + '-' + t.toLowerCase() + '">' + esc(l) + '</a>: ' + so + ' of ' + n + ' solved</span>' +
        '<span class="track" role="img" aria-label="' + esc(l + ': ' + so + ' solved, ' + at + ' attempted, ' + sk + ' stuck, of ' + n) + '"><span class="seg-s" style="width:' + (so / n * 100).toFixed(2) + '%"></span><span class="seg-a" style="width:' + (at / n * 100).toFixed(2) + '%"></span><span class="seg-k" style="width:' + (sk / n * 100).toFixed(2) + '%"></span></span></li>';
    }).join('');
    const last14 = []; for (let i = 13; i >= 0; i--) last14.push(today() - i);
    const days = new Set(S.data.days);
    v.innerHTML = '<div class="wrap viewhead"><h1 class="title">My progress</h1><p class="lede">' + (isGuest() ? 'Guest mode, on the staging preview only: every feature works without an account. Your marks and sets are kept in this browser, not in an account.' : 'Signed in as ' + esc(S.user.name || S.user.email) + '. Your marks and sets are kept in your account.') + '</p>' + (S.user.staff ? '<p class="small muted">Your own learner account as staff: kept apart from your staff login and left out of the admin panel\'s learner figures.</p>' : '') + '<p class="mehead-acts">' + (S.user.staff ? '<a class="btn sm pressable" href="/admin/">Admin panel</a>' : '') + '<button type="button" class="btn ghost sm pressable" data-tourstart="1">Take the tour</button></p><p class="small muted" id="me-sync" role="status"></p></div>' +
      '<div class="wrap me-grid">' +
      '<section class="mebox"><h2 class="h3">Streak</h2><p><span class="big">' + st.n + '</span> ' + (st.n === 1 ? 'day' : 'days') + ' in a row. Best: ' + st.best + '.</p>' +
        '<div class="days" role="img" aria-label="Days practised in the last two weeks">' + last14.map(x => '<span class="' + (days.has(x) ? 'on' : '') + '" title="' + dayText(x) + '"></span>').join('') + '</div>' +
        '<p class="small muted">A day counts when you mark a problem or take a timed test.</p></section>' +
      '<section class="mebox mepotd"><h2 class="h3">Problems of the day</h2>' + POTD_OLYS.map(o => '<h3 class="small muted">' + o + '</h3>' + potdList(o, 'compact')).join('') + '</section>' +
      '<section class="mebox"><h2 class="h3">Marked</h2><ul class="mestats">' + [['solved', 'Solved'], ['attempted', 'Attempted'], ['stuck', 'Stuck']].map(([s, l]) => '<li><a href="#problems-' + ME.o.toLowerCase() + '" data-status="' + s + '" title="Open them on Problems"><span class="big">' + count(s) + '</span><span class="small">' + l + '</span></a></li>').join('') + '</ul></section>' +
      '</div>' +
      '<div class="wrap mesec" id="me-due"><h2 class="h2">Reminders due</h2>' + (d.length ? '<p class="small muted">Problems with a "Try again" reminder that has come round, solved ones too. Mark them again when you have had another go.</p>' + problemCards(d.map(x => x.r)) : '<p class="small muted">None today. On a problem you have marked, solved or not, choose "Try again" today or in 3, 7 or 21 days, and it comes back here then.</p>') + '</div>' +
      '<div class="wrap mesec"><h2 class="h2">By topic</h2><div class="frow">' + OM.seg('me-o', [['BdMO', 'BdMO'], ['BdPhO', 'BdPhO']], ME.o, 'Olympiad') +
        '<div class="field"><label for="me-cat">Category</label><select id="me-cat">' + OM.options([['', 'All categories']].concat(A.cats[ME.o].map(c => [c, OM.catLabel(c)])), ME.cat) + '</select></div></div>' +
        '<p class="small muted melegend"><i class="sw seg-s"></i> solved <i class="sw seg-a"></i> attempted <i class="sw seg-k"></i> stuck, of the tagged problems that use each topic.</p><ul class="bars topicbars">' + bars + '</ul></div>' +
      '<div class="wrap mesec"><h2 class="h2">Saved problems and collections</h2>' + codeBox() + (S.data.pick.length ? '<p><a href="#myset">Saved: ' + S.data.pick.length + ' problems</a></p>' : '') +
        (S.data.sets.length ? '<ul class="rows">' + S.data.sets.map((s, i) => '<li class="prow"><div><div class="t">' + esc(setTitle(s)) + '</div><div class="m">' + s.keys.length + ' problems, saved ' + new Date(s.t).toLocaleDateString('en-GB') + '</div></div><div class="acts"><a class="tlink" href="#collection-' + i + '">Open</a><button type="button" class="btn ghost sm pressable" data-dropset="' + i + '">Delete</button></div></li>').join('') + '</ul>' : '<p class="small muted">No collections yet. On a worksheet, a shared set or Saved, press "Add to my collections".</p>') + '</div>' +
      pastTests() +
      (isGuest() ? '<div class="wrap mesec"><details class="meacct"><summary class="h2">Account</summary><p class="small muted">No account in guest mode. Sign in to test the account itself and sharing; signing out brings the guest back.</p><div class="setacts"><a class="btn sm pressable" href="#account-signin">Sign in</a><a class="btn ghost sm pressable" href="#account-signup">Create an account</a><button type="button" class="btn ghost sm pressable danger" id="me-guestclear">Clear the guest\'s marks and sets</button></div></details></div>' :
      '<div class="wrap mesec"><details class="meacct"><summary class="h2">Account</summary><form class="acctform" id="me-profile" novalidate>' +
        '<label>Full name <input class="input" name="name" maxlength="80" value="' + esc(S.user.name) + '" required></label>' +
        '<label>Country <span class="muted">(optional)</span> <input class="input" name="country" maxlength="60" value="' + esc(S.user.country || '') + '"></label>' +
        '<label>City <span class="muted">(optional)</span> <input class="input" name="city" maxlength="80" value="' + esc(S.user.city || '') + '"></label>' +
        '<div class="setacts"><button type="submit" class="btn sm pressable">Save details</button><button type="button" class="btn ghost sm pressable" id="me-out">Sign out</button><button type="button" class="btn ghost sm pressable danger" id="me-del">Delete my account</button></div><p class="small muted" id="me-msg" role="status"></p></form></details></div>');
    syncNote();
    const oSeg = $('#me-o'); OM.bindSeg(oSeg, val => { ME.o = val; ME.cat = val === 'BdMO' ? 'Secondary' : 'C'; S.data.pref = { o: ME.o, cat: ME.cat }; save(); meView(); }); OM.placeThumb(oSeg, false);
    $('#me-cat').addEventListener('change', e => { ME.cat = e.target.value; S.data.pref = { o: ME.o, cat: ME.cat }; save(); meView(); });
    const gc = $('#me-guestclear');
    if (gc) gc.addEventListener('click', () => sure('Clear the guest\'s marks and sets?', 'Clear', 'Everything the guest marked, saved or made in this browser goes.', true).then(y => { if (!y) return; store.set(GKEY, null); asGuest(); refresh(); }));
    if (isGuest()) { if (tokens && tokens[0] === 'due') requestAnimationFrame(() => $('#me-due').scrollIntoView()); return; }
    $('#me-profile').addEventListener('submit', e => {
      e.preventDefault(); const f = e.target, msg = $('#me-msg');
      api('POST', 'profile', { name: f.name.value, country: f.country.value, city: f.city.value }).then(r => { S.user = r.user; store.set(CACHE, { user: S.user, data: S.data }); msg.textContent = 'Saved.'; }).catch(er => { msg.textContent = er.message; });
    });
    $('#me-out').addEventListener('click', () => { clearTimeout(S.saving); api('POST', 'data', { data: S.data }).catch(() => {}).then(() => api('POST', 'signout')).catch(() => {}).then(() => { signedOut(); location.hash = 'home'; }); });
    $('#me-del').addEventListener('click', () => {
      sure('Delete your account?', 'Delete my account', 'All your marks and sets go with it. This cannot be undone.', true).then(y => {
        if (y) api('POST', 'delete').then(() => { signedOut(); location.hash = 'home'; }).catch(er => { $('#me-msg').textContent = er.message; });
      });
    });
    if (tokens && tokens[0] === 'due') requestAnimationFrame(() => $('#me-due').scrollIntoView());
  }
  document.addEventListener('click', e => {
    const d = e.target.closest('[data-dropset]'); if (d) { const set = S.data.sets[+d.dataset.dropset]; sure('Delete this collection?', 'Delete', set ? '"' + set.title + '" comes out of your collections.' : '', true).then(y => { const i = S.data.sets.indexOf(set); if (y && i >= 0) { S.data.sets.splice(i, 1); save(); meView(); } }); return; }
    const st = e.target.closest('a[data-status]'); if (st) { OM.setStatusFilter(st.dataset.status); }
  });

  /* ---------------------------------------------------------------- the account page: sign up or sign in */
  const FLOW = ['Mark a problem solved, attempted or stuck', 'Get reminded to try a problem again, solved ones too', 'See how much of each topic you have solved',
    'Keep a daily streak going', 'A new problem of the day for every category', 'Find similar problems, by technique', 'Make a custom worksheet of 5, 10 or 15 problems',
    'Take a timed test: 5 problems in 30 minutes', 'Print a clean set of problems', 'Send a set to your class with one link', 'Pick up where you left off, on any device'];
  const ACC = { step: 'form', email: '', mode: 'signup' };
  // a staff member's own learner account: the admin session is the proof (api/admin.js 'POST learner/open').
  // It replaces any learner signed in on this browser before.
  function openStaffLearner() {
    return fetch('/api/admin/learner/open', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-OM-Admin': '1' }, body: '{}' })
      .then(r => r.json().catch(() => ({})).then(j => { if (!r.ok) { const e = new Error(j.error || ''); e.status = r.status; throw e; } return api('GET', 'me'); }))
      .then(r => { setUser(r.user, r.data); if (!r.data) save(); });
  }
  const staffFail = e => e.status === 401 || e.status === 403
    ? 'You are not signed in to the admin panel on this browser. Sign in at /admin/, then press "View as learner" there.'
    : (e.message || 'Your learner account could not be opened just now.') + ' Please try again.';
  function accountView(tokens) {
    const v = view('account');
    // #account-staff: "View as learner" in the admin panel's header links here
    if (tokens[0] === 'staff') {
      v.innerHTML = '<div class="wrap viewhead"><h1 class="title">Your learner account</h1><p class="lede" id="acc-staff-open" role="status">Opening your learner account...</p></div>';
      // the address leaves #account-staff before the redraw, or the redraw would open the account a second time
      openStaffLearner().then(() => { history.replaceState(null, '', '#me'); refresh(); })
        .catch(e => { const m = $('#acc-staff-open'); if (m) m.textContent = staffFail(e); });
      return;
    }
    if (signedIn() && !isGuest()) { location.replace('#me'); return; }
    if (tokens[0] === 'signin' || tokens[0] === 'signup') { if (ACC.mode !== tokens[0]) ACC.step = 'form'; ACC.mode = tokens[0]; }
    const up = ACC.mode === 'signup';
    const flow = FLOW.map(t => '<li>' + esc(t) + '</li>').join('');
    const form = ACC.step === 'code'
      ? '<h1 class="title">Check your email</h1><p class="lede">We sent an 8-digit code to <b>' + esc(ACC.email) + '</b>. Enter it here to ' + (up ? 'finish making your account' : 'sign in') + '. It works for 15 minutes.</p>' +
        '<form class="acctform" id="acc-code" novalidate><label>Code <input class="input codein" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required></label>' +
        '<button type="submit" class="btn pressable wide">' + (up ? 'Confirm and sign in' : 'Sign in') + '</button>' +
        '<p class="small muted">No email? Check your spam folder, or <button type="button" class="linkbtn" id="acc-resend">send a new code</button>. <button type="button" class="linkbtn" id="acc-back">Use a different email</button></p>' +
        '<p class="repmsg" id="acc-msg" role="status" aria-live="polite"></p></form>'
      : '<h1 class="title">' + (up ? 'Create your account' : 'Sign in') + '</h1><p class="lede">' + (up ? 'It is free. We email you an 8-digit code to confirm your address, then you are signed in. Each later sign-in asks for a new code.' : 'Enter your email and password; we then email you an 8-digit code.') + '</p>' +
        '<form class="acctform" id="acc-form" novalidate>' +
        (up ? '<label>Full name <input class="input" name="name" autocomplete="name" maxlength="80" required></label>' : '') +
        '<label>Email address <input class="input" name="email" type="email" autocomplete="email" maxlength="254" required value="' + esc(ACC.email) + '"></label>' +
        '<label>Password <span class="pwrow"><input class="input" name="password" type="password" autocomplete="' + (up ? 'new-password' : 'current-password') + '" maxlength="128" required><button type="button" class="linkbtn" id="acc-show" aria-pressed="false">Show</button></span></label>' +
        (up ? '<p class="small muted hint">At least 8 characters, with at least 5 different ones.</p>' +
          '<label>Country of residence <span class="muted">(optional)</span> <input class="input" name="country" autocomplete="country-name" maxlength="60"></label>' +
          '<label>City <span class="muted">(optional)</span> <input class="input" name="city" autocomplete="address-level2" maxlength="80"></label>' +
          '<p class="small muted hint">Country and city are optional. They are never shown to anyone.</p>' : '') +
        '<button type="submit" class="btn pressable wide">' + (up ? 'Create account' : 'Continue') + '</button>' +
        '<p class="small">' + (up ? 'Already have an account? <a href="#account-signin">Sign in</a>' : 'New here? <a href="#account-signup">Create a free account</a>') + '</p>' +
        '<p class="repmsg" id="acc-msg" role="status" aria-live="polite"></p></form>';
    // signed in to the admin panel: one button opens the staff member's own learner account (api/admin.js)
    const staffBox = ACC.step !== 'code' && /(?:^|;\s*)om_staff=1/.test(document.cookie)
      ? '<div class="staffbox"><p><b>You are signed in to the admin panel.</b> Use the site as a learner with your own learner account, kept apart from your staff login. No code is needed.</p>' +
        '<button type="button" class="btn pressable" id="acc-staff">Continue as a learner</button><p class="repmsg" id="acc-staff-msg" role="status" aria-live="polite"></p></div>'
      : '';
    // the page sits right of the margin like every view: the form first, then a still list of what the account gives
    v.innerHTML = '<div class="wrap acct"><a class="acct-back" href="' + esc(store.get(BACK) || '#home') + '">Back</a>' +
      '<div class="acct-grid"><div class="acct-main">' + staffBox + form + '</div>' +
      '<aside class="acct-side" aria-labelledby="acct-h"><h2 class="acct-h" id="acct-h">What a free account gives you</h2>' +
      '<ul class="acct-list">' + flow + '</ul>' +
      '<p class="small muted">Papers, problems and topic charts work without an account. So do reporting a mistake and sending us a paper.</p></aside></div></div>';
    const msg = $('#acc-msg');
    const fail = er => { msg.textContent = er.status === 503 ? 'Accounts are not switched on yet. Please try again another day.' : er.message; $$('#v-account button[type=submit]').forEach(b => { b.disabled = false; }); };
    const sb = $('#acc-staff');
    if (sb) sb.addEventListener('click', () => {
      const m = $('#acc-staff-msg'); sb.disabled = true; m.textContent = 'Opening your learner account...';
      const back = store.get(BACK);
      openStaffLearner().then(() => { store.set(BACK, null); history.replaceState(null, '', back && !/^#account/.test(back) ? back : '#me'); refresh(); })
        .catch(e => { sb.disabled = false; m.textContent = staffFail(e); });
    });
    const f = $('#acc-form');
    if (f) {
      $('#acc-show').addEventListener('click', e => { const p = f.password, on = p.type === 'password'; p.type = on ? 'text' : 'password'; e.target.textContent = on ? 'Hide' : 'Show'; e.target.setAttribute('aria-pressed', String(on)); });
      f.addEventListener('submit', e => {
        e.preventDefault(); const b = f.querySelector('button[type=submit]');
        const body = { email: f.email.value.trim(), password: f.password.value };
        if (up) Object.assign(body, { name: f.name.value.trim(), country: f.country.value.trim(), city: f.city.value.trim() });
        if (up && !body.name) { msg.textContent = 'Please enter your name.'; f.name.focus(); return; }
        if (!/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(body.email)) { msg.textContent = 'Please enter a valid email address.'; f.email.focus(); return; }
        if (up && (body.password.length < 8 || new Set(body.password).size < 5)) { msg.textContent = 'The password needs at least 8 characters, with at least 5 different ones.'; f.password.focus(); return; }
        b.disabled = true; msg.textContent = up ? 'Making your account...' : 'Checking...';
        api('POST', up ? 'signup' : 'signin', body).then(r => { ACC.email = r.email; ACC.step = 'code'; accountView([]); const c = $('#acc-code .codein'); if (c) c.focus(); }).catch(fail);
      });
      (up ? f.name : f.email).focus({ preventScroll: true });
    }
    const c = $('#acc-code');
    if (c) {
      c.addEventListener('submit', e => {
        e.preventDefault(); const b = c.querySelector('button[type=submit]'); b.disabled = true; msg.textContent = 'Checking the code...';
        api('POST', 'verify', { email: ACC.email, code: c.code.value.trim() }).then(r => {
          const fresh = !r.data; setUser(r.user, r.data); if (fresh) save();
          ACC.step = 'form'; const back = store.get(BACK); store.set(BACK, null); refresh();
          location.hash = back && !/^#account/.test(back) ? back.slice(1) : 'me';
          if (fresh && !S.data.pref.tour) setTimeout(tourStart, 600);   // a new account: the welcome tour, once
        }).catch(fail);
      });
      $('#acc-resend').addEventListener('click', () => { msg.textContent = 'Sending a new code...'; api('POST', 'resend', { email: ACC.email }).then(() => { msg.textContent = 'A new code is on its way.'; }).catch(fail); });
      $('#acc-back').addEventListener('click', () => { ACC.step = 'form'; accountView([]); });
    }
  }


  /* ---------------------------------------------------------------- the welcome tour
     A walk through every account feature on the real pages: the page dims, one feature stays lit, and a card beside it
     says what it does. It starts once after a new account is made; "Take the tour" on My progress runs it again.
     Nothing is marked or saved by the tour itself. */
  const TOUR = [
    { title: 'Welcome to your account', text: 'Here is a short tour of what your free account unlocks: about a minute. Use Next, or the arrow keys; Esc ends it at any time.' },
    { hash: 'problems-bdmo', sel: '#prob-list .pcard .markseg', title: 'Mark each problem', text: 'Solved, Attempted or Stuck. Your marks are kept in your account, on every device you sign in on. A day with a mark keeps your streak going.' },
    { hash: 'problems-bdmo', sel: '#prob-list .pcard .markseg', title: 'Try it again later', text: 'Mark a problem, even one you solved, and a "Try again" choice appears beside it: today, or in 3, 7 or 21 days. When the days are up, the problem comes back under My progress, and a number shows on your account button.' },
    { hash: 'problems-bdmo', sel: '#prob-list .pcard .pickbtn', title: 'Save problems', text: 'Save keeps a problem in Saved (the button at the foot of the screen). Print Saved as a clean sheet, share it with your class by link, or keep it as a named collection.' },
    { hash: 'problems-bdmo', sel: '#prob-list .pcard .simlink', title: 'Similar problems', text: 'Opens problems that share this one\'s technique, then its mix of topics, then its main topic: the closest first.' },
    { hash: 'problems-bdmo', sel: '#prob-filters [data-mk]', box: el => el.closest('.chips'), before: () => { const d = $('#qf-more'); if (d) d.open = true; }, title: 'Filter by your marks', text: 'Under More filters: show only what you have solved, what you are stuck on, or what you have not touched yet. The same chips sit over every list of problems.' },
    { hash: 'problems-bdmo', sel: '#prob-filters .sharebox', title: 'Share this view', text: 'Copies a link to exactly these filters. Anyone can open it, with or without an account: handy for a class.' },
    { hash: 'problems-bdmo', sel: '#probmenu', before: () => OM.openProbMenu && OM.openProbMenu(true), title: 'Worksheets and timed tests', text: 'Point at Problems (on a phone, tap it once) for the Custom worksheet, 5, 10 or 15 problems from any filters, ready to print, and the Timed test: 5 problems in 30 minutes or 10 in 60, with a clock.' },
    { hash: 'home', sel: '#home-practice .practice', title: 'Your practice, every day', text: 'Your streak and a new problem of the day for every category, the same for everyone. Press one to open it here.' },
    { hash: 'me', sel: '#v-me .me-grid', title: 'My progress', text: 'Your streak, the problems of the day, and how many problems you have marked.' },
    { hash: 'me', sel: '#v-me .topicbars', title: 'Topic by topic', text: 'How much of each topic you have solved, attempted or are stuck on, by olympiad and category. Each topic opens its problems.' },
    { hash: 'me', sel: '#acct-btn', title: 'All in one place', text: 'Your account button leads back to My progress. Run this tour again from there with "Take the tour". Good luck!' },
  ];
  const T = { i: -1, el: null, spot: null, pop: null, block: null, raf: 0 };
  function tourStart() {
    if (!signedIn() || T.i >= 0) return;
    T.block = document.createElement('div'); T.block.className = 'tourblock';
    T.spot = document.createElement('div'); T.spot.className = 'tourspot';
    T.pop = document.createElement('div'); T.pop.className = 'tourpop'; T.pop.setAttribute('role', 'dialog'); T.pop.setAttribute('aria-modal', 'true'); T.pop.setAttribute('aria-labelledby', 'tour-h'); T.pop.tabIndex = -1;
    document.body.append(T.block, T.spot, T.pop);
    addEventListener('resize', tourPlace); addEventListener('scroll', tourPlace, { passive: true }); document.addEventListener('keydown', tourKey, true);
    tourGo(0);
  }
  function tourEnd() {
    if (T.i < 0) return;
    T.i = -1; [T.block, T.spot, T.pop].forEach(x => x && x.remove()); T.el = null;
    removeEventListener('resize', tourPlace); removeEventListener('scroll', tourPlace); document.removeEventListener('keydown', tourKey, true);
    if (OM.openProbMenu) OM.openProbMenu(false);
    if (!S.data.pref.tour) { S.data.pref = Object.assign({}, S.data.pref, { tour: 1 }); save(); }
  }
  function tourKey(e) {
    if (T.i < 0) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); tourEnd(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); tourGo(T.i + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); if (T.i > 0) tourGo(T.i - 1); }
    else if (e.key === 'Tab') {   // keep the keyboard inside the card
      const f = $$('button', T.pop); if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  }
  function tourGo(i) {
    if (i >= TOUR.length) { tourEnd(); return; }
    if (i < 0) return;
    T.i = i; const st = TOUR[i];
    if (OM.openProbMenu) OM.openProbMenu(false);
    if (st.hash && location.hash.slice(1) !== st.hash) location.hash = st.hash;
    T.el = null; tourDraw(st, null);
    if (!st.sel) return;
    // wait for the page to draw the feature (up to 3 seconds); one that never shows is passed over
    // features in the header (and the menu under it) are shown from the top of the page, where the header always shows
    const top = st.sel === '#probmenu' || st.sel.startsWith('#acct-btn');
    if (top) scrollTo(0, 0);
    const t0 = Date.now();
    const look = () => {
      if (T.i !== i) return;
      if (st.before) st.before();
      let el = $(st.sel);
      if (el && st.box) el = st.box(el) || el;
      if (el && el.getClientRects().length) {
        if (!top) el.scrollIntoView({ block: 'center' });
        T.el = el; requestAnimationFrame(() => tourDraw(st, el));
      } else if (Date.now() - t0 < 3000) setTimeout(look, 100);
      else tourGo(i + 1);
    };
    setTimeout(look, top ? 250 : 120);
  }
  function tourDraw(st, el) {
    const n = TOUR.length, last = T.i === n - 1;
    T.pop.innerHTML = '<p class="tour-n">' + (T.i + 1) + ' of ' + n + '</p><h2 class="h3" id="tour-h">' + esc(st.title) + '</h2><p>' + esc(st.text) + '</p>' +
      '<div class="tour-acts">' + (T.i ? '<button type="button" class="btn ghost sm pressable" data-tour="back">Back</button>' : '') +
      '<button type="button" class="btn sm pressable" data-tour="next">' + (last ? 'Finish' : T.i ? 'Next' : 'Start the tour') + '</button>' +
      (last ? '' : '<button type="button" class="linkbtn tour-skip" data-tour="end">Skip the tour</button>') + '</div>';
    T.pop.classList.toggle('center', !st.sel);
    T.spot.hidden = !el; T.block.classList.toggle('dim', !el);
    tourPlace();
    const b = T.pop.querySelector('[data-tour="next"]'); if (b) b.focus({ preventScroll: true });
  }
  function tourPlace() {
    if (T.i < 0) return;
    cancelAnimationFrame(T.raf);
    T.raf = requestAnimationFrame(() => {
      const pop = T.pop, W = innerWidth, H = innerHeight;
      if (!T.el) { pop.style.left = pop.style.top = ''; return; }
      const r = T.el.getBoundingClientRect(), pad = 6;
      Object.assign(T.spot.style, { left: (r.left - pad) + 'px', top: (r.top - pad) + 'px', width: (r.width + pad * 2) + 'px', height: (r.height + pad * 2) + 'px' });
      const pw = pop.offsetWidth, ph = pop.offsetHeight, gap = 14;
      let top = r.bottom + gap;
      if (top + ph > H - 8) top = r.top - gap - ph >= 8 ? r.top - gap - ph : Math.max(8, H - ph - 8);
      const left = Math.max(8, Math.min(r.left, W - pw - 8));
      pop.style.left = left + 'px'; pop.style.top = top + 'px';
    });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-tour]'); if (b && T.i >= 0) { const a = b.dataset.tour; if (a === 'next') tourGo(T.i + 1); else if (a === 'back') tourGo(T.i - 1); else tourEnd(); return; }
    if (e.target.closest('[data-tourstart]')) tourStart();
  });

  /* ---------------------------------------------------------------- header button, and redrawing after a change */
  function header() {
    $$('#probmenu [data-feature]').forEach(a => {
      const on = signedIn();
      a.classList.toggle('is-locked', !on);
      if (on) { a.removeAttribute('data-locked'); a.removeAttribute('title'); } else { a.setAttribute('data-locked', '1'); a.title = 'Sign up (free) to use this'; }
      const lk = a.querySelector('.lock'); if (on && lk) lk.remove(); else if (!on && !lk) a.insertAdjacentHTML('afterbegin', LOCK);
    });
    const b = $('#acct-btn'); if (!b) return;
    if (signedIn()) {
      const n = due().length, initials = (S.user.name || S.user.email || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
      b.href = '#me'; b.className = 'acctbtn in'; b.innerHTML = '<span class="av" aria-hidden="true">' + esc(initials) + '</span><span class="sr">My progress</span>' + (n ? '<span class="due" title="' + n + ' reminders due">' + n + '<span class="sr"> reminders due</span></span>' : '');
      b.title = 'My progress';
    } else {
      // the smallest phones show only the person icon (site.css); the words stay for screen readers
      b.href = '#account-signin'; b.className = 'acctbtn'; b.title = 'Sign in or create a free account';
      b.innerHTML = '<svg class="acct-ic" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="6.5" r="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 17c.8-3.4 3.4-5.2 6.5-5.2s5.7 1.8 6.5 5.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><span class="acct-t">Sign in</span>';
    }
  }
  function route() { if (OM && OM.route) OM.route(); }
  function refresh() { header(); homePractice(); tray(); route(); }

  /* ---------------------------------------------------------------- start */
  function init(om) {
    OM = om; A = om.A;
    const cached = store.get(CACHE);
    if (cached && cached.user) { S.user = cached.user; S.data = normal(cached.data); }
    else if (GUEST_ON) asGuest();
    header(); homePractice(); tray();
    // a tab left open past midnight moves to the new day's problem of the day (home and My progress), checked each
    // minute and when the tab comes back into view; other pages are left alone, so nothing in progress is redrawn
    let day = today();
    const newDay = () => { if (today() === day) return; day = today(); homePractice(); if (/^#me(?:-|$)/.test(location.hash)) route(); };
    setInterval(newDay, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) newDay(); });
    // ask the server only when this browser has signed in before (saves a call on every visit)
    if (store.get(HINT) && /^https?:$/.test(location.protocol)) {
      api('GET', 'me').then(r => {
        // changes made here while the account could not be reached win; otherwise the account's copy does
        const dirty = cached && cached.dirty && cached.user && cached.user.email === r.user.email;
        S.user = r.user;
        if (dirty || !r.data) { save(); } else { S.data = normal(r.data); store.set(CACHE, { user: S.user, data: S.data, dirty: false }); }
        refresh();
      }).catch(e => { if (e.status === 401 || e.status === 403) signedOut(); else { S.offline = true; } });
    }
  }
  const views = { account: accountView, me: meView, similar, set: sharedSet, test: testView,
    myset: () => signedIn() ? setView('myset', 'Saved', S.data.pick, { clear: true, lede: 'Problems you saved with "Save"' }) : needAccount('myset', 'Saved'),
    worksheet: worksheetView,
    collection: tokens => signedIn() && S.data.sets[+tokens[0]] ? setView('collection', setTitle(S.data.sets[+tokens[0]]), S.data.sets[+tokens[0]].keys, { st: S.data.sets[+tokens[0]].st || null }) : needAccount('collection', 'Collection'),
  };
  return { ask, init, views, locked, shareButton, markChips, tourStart, cardActions, markOf, signedIn, tray, homePractice, header, simId,
    statusOptions: () => signedIn() ? [['', 'All problems'], ['none', 'Not marked yet'], ['solved', 'Solved'], ['attempted', 'Attempted'], ['stuck', 'Stuck']] : null };
})();
