/* Admin panel (Milestone 1): sign-in with MFA, dashboard, global settings, menus, users, audit log, account.
   Talks only to /api/admin/...; the session lives in httpOnly cookies the page cannot read.
   Every check here is for convenience: the server and the database enforce the same rules. */
(function () {
  'use strict';
  try { var t = localStorage.getItem('theme'); if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t); } catch (e) {}

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var view = $('#view');
  var ME = null;           // { profile, aal, idle_minutes }
  var dirty = false;       // unsaved changes on the current form

  // On phones the wide tables stack, one card per row (admin.css); each cell is labelled with its column's heading.
  new MutationObserver(function () {
    $$('table.audit td:not([data-l])').forEach(function (td) {
      var head = td.closest('table').querySelectorAll('thead th')[td.cellIndex];
      td.setAttribute('data-l', head ? head.textContent : '');
    });
  }).observe(view, { childList: true, subtree: true });

  var ROUTES = [['home', 'Home'], ['papers', 'Papers'], ['problems', 'Problems by topic'], ['topics', 'Topic frequency'], /*staging-only*/['study-plan', 'Study plan'], /*end-staging-only*/['about', 'About'], ['faq', 'FAQ'], ['news', 'News']];
  var GROUPS = [['header', 'Header'], ['footer_primary', 'Footer, primary'], ['footer_legal', 'Footer, legal']];
  var ROLE = { super_admin: 'Super Admin', editor: 'Editor', author: 'Author' };

  /* ------------------------------------------------------------ API */
  /* a reply that comes back after the person has moved to another page is dropped (quietly): its page's elements are
     gone, so drawing it would fail ("Cannot read properties of null"). A change sent before leaving still happened;
     only its confirmation is not shown. route() moves PAGE on. */
  var PAGE = 0;
  function api(method, route, body) {
    var page = PAGE;
    return apiNow(method, route, body).then(function (j) {
      if (page !== PAGE) throw { message: 'stale', handled: true, stale: true };
      return j;
    }, function (e) {
      if (page !== PAGE && !e.handled) e.handled = true;
      throw e;
    });
  }
  function apiNow(method, route, body) {
    return fetch('/api/admin/' + route, {
      method: method, credentials: 'same-origin',
      headers: Object.assign({ Accept: 'application/json', 'X-OM-Admin': '1' }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && route.indexOf('auth/') !== 0) { ME = null; go(j.reason === 'mfa' ? 'mfa' : 'login', j.error); throw Object.assign(new Error(j.error || 'Please sign in.'), { handled: true }); }
        if (!r.ok) throw Object.assign(new Error(j.error || 'Request failed (' + r.status + ').'), { status: r.status, data: j });
        return j;
      });
    });
  }
  function toast(msg, bad) {
    var t = $('#toast'); t.textContent = msg; t.className = 'toast on' + (bad ? ' bad' : '');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast'; }, bad ? 6000 : 3000);
  }
  function fail(e) { if (!e.handled) toast(e.message, true); }
  // The panel's own dialog, in place of the browser's alert, confirm and prompt (owner, 2026-12-24), as on the
  // public site (learn.js, ask) and styled by its .askdlg rules in site.css. o: title, text, input (its starting
  // text), type (of the input, such as datetime-local), readonly, max, ok, cancel ('' for one button), danger.
  // Resolves to the input's text, true (the action) or null (Cancel, Esc, or a click outside). Focus goes back
  // to what had it before.
  /* a click on a dialog's backdrop closes it only when the press and the release are both outside its box: a text
     selection dragged out of the box ends with a release on the backdrop, which the browser counts as a click there */
  function backdrop(d) {
    var out = function (e) { var r = d.getBoundingClientRect(); return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
    var down = false;
    d.addEventListener('pointerdown', function (e) { down = out(e); });
    return function (e) { var ok = down && out(e); down = false; return ok; };
  }
  function askDlg(o) {
    var d = $('#ask-dlg');
    if (!d) { d = document.createElement('dialog'); d.id = 'ask-dlg'; d.className = 'askdlg'; d.setAttribute('aria-labelledby', 'ask-h'); document.body.appendChild(d); }
    var cancel = o.cancel === undefined ? 'Cancel' : o.cancel, before = document.activeElement;
    d.innerHTML = '<form method="dialog"><h2 class="h3" id="ask-h">' + esc(o.title) + '</h2>' + (o.text ? '<p class="asktext">' + esc(o.text) + '</p>' : '') +
      (o.input !== undefined ? '<input class="input" id="ask-in" type="' + (o.type || 'text') + '"' + (o.readonly ? ' readonly' : '') + (o.max ? ' maxlength="' + o.max + '"' : '') + ' autocomplete="off" aria-labelledby="ask-h">' : '') +
      '<div class="askacts">' + (cancel ? '<button type="button" class="btn ghost" value="no">' + esc(cancel) + '</button>' : '') +
      '<button type="submit" class="btn' + (o.danger ? ' danger ghost' : '') + '" value="yes">' + esc(o.ok || 'OK') + '</button></div></form>';
    var inp = $('#ask-in', d); if (inp) inp.value = o.input;
    // one dialog at a time: a question still open is answered "Cancel" and this one takes its place
    var wasOpen = d.open;
    if (wasOpen && d._res) { before = d._before; d._res(null); }
    return new Promise(function (res) {
      var out = null;
      var done = function (v) { out = v; d.close(); };
      d._res = res; d._before = before;
      var no = $('[value="no"]', d); if (no) no.addEventListener('click', function () { done(null); });
      $('form', d).addEventListener('submit', function (e) { e.preventDefault(); done(inp && !o.readonly ? inp.value : true); });
      var bd = backdrop(d); d.onclick = function (e) { if (bd(e)) done(null); };          // the backdrop (press and release both outside the box)
      d.onclose = function () { d._res = null; if (before && before.focus && document.contains(before)) before.focus(); res(out); };
      if (!wasOpen) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
      if (inp) { inp.focus(); if (inp.type === 'text') inp.select(); } else $('[value="yes"]', d).focus();
    });
  }
  // a yes/no question: resolves to true only for the action
  var sure = function (title, ok, text, danger) { return askDlg({ title: title, text: text, ok: ok, danger: danger }).then(function (v) { return v === true; }); };
  // closing an editor with unsaved changes
  var closeOk = function () { return dirty ? sure('Close without saving?', 'Close without saving', 'Your changes since the last save are lost.', true) : Promise.resolve(true); };

  var when = function (iso) { if (!iso) return ''; var d = new Date(iso); return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); };
  var canPublish = function () { return ME && (ME.profile.role === 'editor' || ME.profile.role === 'super_admin'); };
  var isSuper = function () { return ME && ME.profile.role === 'super_admin'; };

  // changes saved after scheduling stay in the draft; the scheduled version goes live as it was
  var laterChanges = function (e) { return e.status === 'scheduled' && e.scheduled && e.draft && JSON.stringify(e.draft) !== JSON.stringify(e.scheduled); };
  /* status of an entry as a reader understands it */
  function statusOf(e) {
    if (e.status === 'scheduled') return ['scheduled', 'Scheduled for ' + when(e.scheduled_at) + (laterChanges(e) ? ', later changes not included' : '')];
    if (e.status === 'in_review') return ['in_review', 'In review'];
    if (e.status === 'published') return ['published', 'Published'];
    if (e.published) return ['pending', 'Published, changes not yet live'];
    return ['draft', 'Draft'];
  }
  var badge = function (e) { var s = statusOf(e); return '<span class="status ' + s[0] + '">' + esc(s[1]) + '</span>' + (e.visible === false ? ' <span class="status hidden">Hidden</span>' : ''); };

  /* ------------------------------------------------------------ routing and guards */
  function go(name, msg) { if (location.hash !== '#' + name) location.hash = name; else route(); if (msg) toast(msg, true); }
  function setDirty(on) { dirty = on; }
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  var lastHash = location.hash;
  window.addEventListener('hashchange', function () {
    if (dirty) {
      var to = location.hash;
      history.replaceState(null, '', lastHash);
      sure('Leave without saving?', 'Leave this page', 'You have unsaved changes. They are lost if you leave.', true).then(function (yes) { if (yes) { dirty = false; location.hash = to; } });
      return;
    }
    dirty = false; lastHash = location.hash; route();
  });

  var NAV = [['dashboard', 'Dashboard', 'all'], ['stats', 'Stats', 'all'], ['settings', 'Global settings', 'editor'], ['menus', 'Menus', 'editor'], ['sections', 'Page sections', 'editor'], ['posts', 'News', 'all'], ['fixes', 'Corrections', 'all'], ['scheduled', 'Scheduled', 'all'], ['users', 'Users', 'super'], ['reports', 'Visitor reports', 'all'], ['submissions', 'Sent papers', 'all'], ['media', 'Media', 'all'], ['audit', 'Audit log', 'editor'], ['account', 'Account', 'all']];
  function drawNav(current) {
    var links = $('#alinks'), right = $('#aright');
    if (!ME) { links.hidden = right.hidden = true; return; }
    links.innerHTML = NAV.filter(function (n) { return n[2] === 'all' || (n[2] === 'editor' && canPublish()) || (n[2] === 'super' && isSuper()); })
      .map(function (n) { return '<a href="#' + n[0] + '"' + (n[0] === current ? ' aria-current="page"' : '') + '>' + n[1] + '</a>'; }).join('');
    $('#who').textContent = (ME.profile.display_name || ME.profile.email) + ', ' + ROLE[ME.profile.role];
    links.hidden = right.hidden = false;
  }

  function route() {
    PAGE++;
    var name = location.hash.slice(1) || 'dashboard';
    // links from invite and password-reset emails carry tokens in the address
    if (/access_token=/.test(name)) return adoptFromLink(name);
    // an editor can be opened straight from a link: #posts/<id>, #sections/<key>, #fixes/<id>, #menus/<id>
    var cut = name.indexOf('/'), arg = '';
    if (cut > 0) { try { arg = decodeURIComponent(name.slice(cut + 1)); } catch (x) { arg = ''; } name = name.slice(0, cut); }
    var open = { login: viewLogin, forgot: viewForgot };
    if (open[name]) { drawNav(null); return open[name](); }
    if (name === 'mfa') return viewMfa();
    var ensure = ME ? Promise.resolve(ME) : api('GET', 'auth/me').then(function (me) { ME = me; return me; });
    ensure.then(function (me) {
      if (me.mfa_needed) return go('mfa');
      var views = { dashboard: viewDashboard, stats: viewStats, settings: viewSettings, menus: function () { viewMenus(arg || undefined); }, sections: function () { viewSections(arg || undefined); }, posts: function () { viewPosts(arg || undefined); }, fixes: function () { viewFixes(arg || undefined); }, scheduled: viewScheduled, users: viewUsers, audit: viewAudit, reports: viewReports, submissions: viewSubmissions, media: viewMedia, account: viewAccount, 'set-password': viewSetPassword };
      drawNav(name);
      (views[name] || viewDashboard)();
      $('#amain').focus({ preventScroll: true });
    }).catch(function (e) {
      if (e.status === 401 || e.status === 403) { ME = null; drawNav(null); viewLogin(e.status === 403 ? e.message : ''); }
      else if (e.status === 503) { drawNav(null); view.innerHTML = '<div class="panel narrow"><h1>Not connected yet</h1><p>' + esc(e.message) + '</p><p class="muted">See README section "Admin panel" for the one-time Supabase setup.</p></div>'; }
      else fail(e);
    });
  }

  /* ------------------------------------------------------------ small form helpers */
  function field(id, label, value, o) {
    o = o || {};
    var max = o.max ? ' maxlength="' + (o.max + 40) + '" data-max="' + o.max + '"' : '';
    var input = o.textarea ? '<textarea id="' + id + '"' + (o.code ? ' class="code" spellcheck="false"' : '') + max + (o.rows ? ' rows="' + o.rows + '"' : '') + '>' + esc(value) + '</textarea>'
      : '<input id="' + id + '" type="' + (o.type || 'text') + '" value="' + esc(value) + '"' + max + (o.auto ? ' autocomplete="' + o.auto + '"' : '') + (o.required ? ' required' : '') + '>';
    return '<div class="fld"><label for="' + id + '">' + esc(label) + '</label>' + input +
      (o.hint ? '<span class="hint" id="' + id + '-hint">' + esc(o.hint) + '</span>' : '') + (o.max ? '<span class="count" data-for="' + id + '"></span>' : '') + '</div>';
  }
  function liveCounts(root) {
    $$('[data-max]', root).forEach(function (el) {
      var c = $('.count[data-for="' + el.id + '"]', root), max = +el.dataset.max;
      var upd = function () { var n = el.value.length; c.textContent = n + ' / ' + max; c.classList.toggle('over', n > max); };
      el.addEventListener('input', upd); upd();
    });
  }
  function trackDirty(root) { root.addEventListener('input', function () { setDirty(true); }); root.addEventListener('change', function () { setDirty(true); }); }
  var val = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
  function busy(btn, on) { if (!btn) return; btn.disabled = on; btn.dataset.label = btn.dataset.label || btn.textContent; btn.textContent = on ? 'Working...' : btn.dataset.label; }

  /* ------------------------------------------------------------ sign-in */
  function viewLogin(msg) {
    view.innerHTML = '<div class="panel narrow"><h1>Sign in</h1><p class="lede">Staff of the Olympiad Paper Archive only.</p>' +
      (msg ? '<p class="callout warn">' + esc(msg) + '</p>' : '') +
      '<form class="form" id="f">' + field('email', 'Email', '', { type: 'email', auto: 'username', required: true }) +
      field('pw', 'Password', '', { type: 'password', auto: 'current-password', required: true }) +
      '<div class="actions"><button class="btn" type="submit">Sign in</button><span class="spacer"></span><a href="#forgot">Forgot password?</a></div></form></div>';
    $('#email').focus();
    $('#f').addEventListener('submit', function (e) {
      e.preventDefault(); var b = $('button[type="submit"]', e.target); busy(b, true);
      api('POST', 'auth/login', { email: val('email'), password: val('pw') }).then(function (r) {
        if (r.mfa) { sessionStorage.setItem('om_mfa', JSON.stringify({ mode: r.mfa, factorId: r.factorId })); go('mfa'); }
        else { ME = null; go('dashboard'); }
      }).catch(function (e) { busy(b, false); fail(e); });
    });
  }

  function viewMfa() {
    drawNav(null);
    var st = {}; try { st = JSON.parse(sessionStorage.getItem('om_mfa') || '{}'); } catch (e) {}
    var verifyForm = function (factorId, enrolling, intro) {
      return intro + '<form class="form" id="mf">' + field('code', '6-digit code', '', { auto: 'one-time-code', hint: 'From your authenticator app.' }) +
        '<div class="actions"><button class="btn" type="submit">' + (enrolling ? 'Turn on and sign in' : 'Verify') + '</button></div></form>';
    };
    var bind = function (factorId, enrolling) {
      $('#code').setAttribute('inputmode', 'numeric'); $('#code').focus();
      $('#mf').addEventListener('submit', function (e) {
        e.preventDefault(); var b = $('button[type="submit"]', e.target); busy(b, true);
        api('POST', 'auth/mfa/verify', { factorId: factorId, code: val('code'), enrolling: enrolling }).then(function () {
          sessionStorage.removeItem('om_mfa'); ME = null; go('dashboard');
        }).catch(function (e) { busy(b, false); fail(e); });
      });
    };
    if (st.mode === 'verify' && st.factorId) {
      view.innerHTML = '<div class="panel narrow"><h1>Two-step sign-in</h1>' + verifyForm(st.factorId, false, '<p class="lede">Enter the code your authenticator app shows for this site.</p>') + '</div>';
      return bind(st.factorId, false);
    }
    view.innerHTML = '<div class="panel narrow"><h1>Set up two-step sign-in</h1><p class="muted">Loading...</p></div>';
    api('POST', 'auth/mfa/enroll').then(function (r) {
      view.innerHTML = '<div class="panel narrow"><h1>Set up two-step sign-in</h1>' +
        '<p class="lede">Super Admins must use an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password and similar). Scan this code with it.</p>' +
        '<div class="qr"><img alt="QR code for your authenticator app" src="' + esc(r.qr) + '"></div>' +
        '<p class="small">Cannot scan? Type this key into the app: <code class="secret">' + esc(r.secret) + '</code></p>' +
        verifyForm(r.factorId, true, '') + '</div>';
      bind(r.factorId, true);
    }).catch(function (e) { if (e.status === 401) go('login', e.message); else fail(e); });
  }

  function viewForgot() {
    view.innerHTML = '<div class="panel narrow"><h1>Reset your password</h1><p class="lede">We will email you a link to choose a new password.</p>' +
      '<form class="form" id="f">' + field('email', 'Email', '', { type: 'email', auto: 'username', required: true }) +
      '<div class="actions"><button class="btn" type="submit">Send link</button><span class="spacer"></span><a href="#login">Back to sign in</a></div></form></div>';
    $('#f').addEventListener('submit', function (e) {
      e.preventDefault();
      api('POST', 'auth/forgot', { email: val('email') }).then(function () {
        view.innerHTML = '<div class="panel narrow"><h1>Check your email</h1><p>If that address belongs to a staff account, a link is on its way. It works once.</p><p><a href="#login">Back to sign in</a></p></div>';
      }).catch(fail);
    });
  }

  function adoptFromLink(hash) {
    var p = new URLSearchParams(hash);
    history.replaceState(null, '', location.pathname);   // the tokens leave the address bar at once
    api('POST', 'auth/adopt', { access_token: p.get('access_token'), refresh_token: p.get('refresh_token') })
      .then(function () { ME = null; go('set-password'); })
      .catch(function (e) { viewLogin(e.message); });
  }

  function viewSetPassword() {
    view.innerHTML = '<div class="panel narrow"><h1>Choose a password</h1><p class="lede">At least 12 characters. A short sentence is easy to remember and hard to guess.</p>' +
      '<form class="form" id="f">' + field('pw1', 'New password', '', { type: 'password', auto: 'new-password' }) + field('pw2', 'Type it again', '', { type: 'password', auto: 'new-password' }) +
      '<div class="actions"><button class="btn" type="submit">Save password</button></div></form></div>';
    $('#f').addEventListener('submit', function (e) {
      e.preventDefault();
      if (val('pw1') !== val('pw2')) return toast('The two passwords are not the same.', true);
      api('POST', 'auth/password', { password: val('pw1') }).then(function () { toast('Password saved.'); ME = null; go(isSuper() ? 'mfa' : 'dashboard'); }).catch(fail);
    });
  }

  /* ------------------------------------------------------------ dashboard */
  function viewDashboard() {
    view.innerHTML = '<h1>Dashboard</h1><p class="lede">Welcome back, ' + esc(ME.profile.display_name || ME.profile.email) + '.</p><p class="muted">Loading...</p>';
    api('GET', 'dashboard').then(function (d) {
      var c = d.counts;
      var stat = function (n, l) { return '<div class="stat"><b>' + n + '</b><span>' + l + '</span></div>'; };
      view.innerHTML = '<h1>Dashboard</h1><p class="lede">Welcome back, ' + esc(ME.profile.display_name || ME.profile.email) + '.</p>' +
        '<div class="stats">' + stat(c.published, 'Published items') + stat(c.drafts, 'Pending drafts') + stat(c.in_review, 'Waiting for review') + stat(c.scheduled, 'Scheduled releases') + '</div>' +
        (c.scheduled ? '<p class="small"><a href="#scheduled">See what is scheduled, and when</a></p>' : '') +
        '<div class="split2"><div class="panel"><h2>Quick actions</h2><div class="actions">' +
          (canPublish() ? '<a class="btn sm" href="#menus">Add a menu link</a><a class="btn ghost sm" href="#settings">Edit global settings</a>' : '') +
          '<a class="btn ghost sm" href="/?preview=1" target="_blank" rel="noopener">Preview the site with drafts</a><a class="btn ghost sm" href="/" target="_blank" rel="noopener">Open the live site</a></div>' +
          (d.recent.length ? '<h2 style="margin-top:22px">Your unfinished drafts</h2><ul class="list">' + d.recent.map(function (e) {
            return '<li><span class="grow">' + esc(e.kind.replace('_', ' ')) + ': ' + esc(e.key) + '</span><span class="meta">' + esc(when(e.updated_at)) + '</span><a href="' + esc(editorLink(e)) + '">Open</a></li>';
          }).join('') + '</ul>' : '') +
        '</div><div class="panel"><h2>Recent activity</h2>' + activityList(d.activity) + (canPublish() ? '<p><a href="#audit">Full audit log</a></p>' : '') + '</div></div>';
    }).catch(fail);
  }
  /* ------------------------------------------------------------ stats: learners, visits, reports */
  // one series per chart, bars per day (30 days); hover a bar for its day and count, or open the table under it
  function dayBars(rows, label) {
    var W = 600, H = 150, top = 16, base = H - 22, n = rows.length, gap = 2, bw = (W - gap * (n - 1)) / n;
    var max = Math.max(1, Math.max.apply(null, rows.map(function (r) { return r[1]; })));
    var day = function (d) { return new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
    var bars = rows.map(function (r, i) {
      var h = r[1] ? Math.max(2, (r[1] / max) * (base - top)) : 0, x = i * (bw + gap);
      return '<g class="sbar"><rect x="' + x.toFixed(1) + '" y="' + top + '" width="' + bw.toFixed(1) + '" height="' + (base - top) + '" fill="transparent"/>' +
        (h ? '<rect class="fill" x="' + x.toFixed(1) + '" y="' + (base - h).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2"/>' : '') +
        '<title>' + esc(day(r[0]) + ': ' + r[1].toLocaleString() + ' ' + label) + '</title></g>';
    }).join('');
    return '<svg class="daychart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label + ' per day, last 30 days; highest ' + max.toLocaleString()) + '">' +
      '<text x="0" y="10" class="ax">' + max.toLocaleString() + '</text>' +
      '<line x1="0" x2="' + W + '" y1="' + base + '" y2="' + base + '" class="base"/>' + bars +
      '<text x="0" y="' + (H - 4) + '" class="ax">' + esc(day(rows[0][0])) + '</text>' +
      '<text x="' + W + '" y="' + (H - 4) + '" class="ax" text-anchor="end">' + esc(day(rows[n - 1][0])) + ' (today)</text></svg>' +
      '<details class="small"><summary>Show as a table</summary><table class="tbl"><thead><tr><th>Day</th><th>' + esc(label) + '</th></tr></thead><tbody>' +
      rows.slice().reverse().map(function (r) { return '<tr><td>' + esc(day(r[0])) + '</td><td>' + r[1].toLocaleString() + '</td></tr>'; }).join('') + '</tbody></table></details>';
  }
  function viewStats() {
    view.innerHTML = '<h1>Stats</h1><p class="muted">Loading...</p>';
    api('GET', 'stats').then(function (d) {
      var L = d.learners, V = d.visits, f = function (x) { return (x || 0).toLocaleString(); };
      var stat = function (n, l) { return '<div class="stat"><b>' + f(n) + '</b><span>' + l + '</span></div>'; };
      var counts = function (o, names) { return names.map(function (k) { return '<li><span class="grow">' + k[1] + '</span><b>' + f(o && o[k[0]]) + '</b></li>'; }).join(''); };
      var pageName = { home: 'Home', papers: 'Papers', problems: 'Problems', worksheet: 'Custom worksheet', test: 'Timed test', topics: 'Topic frequency', about: 'About', faq: 'FAQ', settings: 'Settings and help',
        account: 'Sign in / sign up', me: 'My progress', similar: 'Similar problems', set: 'Shared set', myset: 'Saved', collection: 'Collections', saved: 'Saved set', list: 'Simple list of papers'/*staging-only*/, study: 'Study plan'/*end-staging-only*/ };
      var pv = V.pages.reduce(function (a, p) { return a + p[1]; }, 0);
      // all-time totals and staff apart come with migration 0009
      var split = V.views_all !== undefined, S = V.staff || {};
      var since = function (dayIso) { return dayIso ? new Date(dayIso + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'counting began'; };
      // what visitors do (migration 0012): papers opened first, then searches, themes and installs; visitors only
      var U = d.use, useHtml;
      if (!U) useHtml = '<div class="panel"><h2>How the archive is used</h2><p class="small muted">Run supabase/migrations/0012_site_events.sql to count papers opened, searches and installs.</p></div>';
      else {
        var first = U.since ? U.since.slice(0, 7) : null, thisMonth = d.today.slice(0, 7);
        var months = U.papers_by_month.filter(function (m) { return first && m[0] >= first; }).reverse();
        var monthName = function (m) { return new Date(m + '-01T00:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); };
        var paperName = function (f) { return f.replace(/\.pdf$/, '').split('/').join(' / '); };
        var share = function (part, whole) { return whole ? Math.round(part / whole * 100) + '%' : '-'; };
        var se = U.searches_30 || {}, th = U.themes_30 || {};
        var srow = function (k, label) { var found = se[k + '_found'] || 0, none = se[k + '_none'] || 0;
          return '<tr><td>' + label + '</td><td class="num">' + f(found + none) + '</td><td class="num">' + f(none) + '</td><td class="num">' + share(none, found + none) + '</td></tr>'; };
        useHtml = '<h2 class="sect">How the archive is used</h2><div class="stats">' + stat(U.papers_30, 'Papers opened, last 30 days') + stat(U.papers_7, 'Papers opened, last 7 days') +
            stat(U.papers_all, 'All papers opened since ' + since(U.since)) + stat(U.from_problem_30, 'Opened from a problem, last 30 days') + '</div>' +
          '<div class="split2"><div class="panel"><h2>Papers opened per month</h2>' + (months.length ? '<table class="tbl"><thead><tr><th>Month</th><th class="num">Papers opened</th></tr></thead><tbody>' +
            months.map(function (m) { return '<tr><td>' + esc(monthName(m[0])) + (m[0] === thisMonth ? ' (so far)' : '') + '</td><td class="num">' + f(m[1]) + '</td></tr>'; }).join('') + '</tbody></table>'
            : '<p class="muted">Nothing counted yet.</p>') +
            '<p class="small muted">A paper counts each time a visitor opens it: from the Papers page, from one of its problems, or from the simple list. Staff opened ' + f(U.staff_papers_30) + ' in the last 30 days, not counted here.</p></div>' +
          '<div class="panel"><h2>Most opened papers, last 30 days</h2>' + (U.top_papers.length ? '<table class="tbl"><thead><tr><th>Paper</th><th class="num">Opened</th></tr></thead><tbody>' +
            U.top_papers.map(function (p) { return '<tr><td class="small" style="overflow-wrap:anywhere">' + esc(paperName(p[0])) + '</td><td class="num">' + f(p[1]) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">Nothing counted yet.</p>') + '</div></div>' +
          '<div class="panel"><h2>Papers opened per day, visitors only</h2>' + dayBars(U.papers_by_day, 'papers opened') + '</div>' +
          '<div class="split2"><div class="panel"><h2>Searches, last 30 days</h2><table class="tbl"><thead><tr><th>Where</th><th class="num">Searches</th><th class="num">Found nothing</th><th class="num">Share</th></tr></thead><tbody>' +
            srow('papers', 'Papers page') + srow('problems', 'Problems page') + '</tbody></table>' +
            '<p class="small muted">A search counts once the visitor stops typing. The words are never sent, so only whether it found anything is known.</p></div>' +
          '<div class="panel"><h2>Theme and installs, last 30 days</h2><ul class="list"><li><span class="grow">Opened in the light theme</span><b>' + f(th.light) + '</b></li><li><span class="grow">Opened in the dark theme</span><b>' + f(th.dark) + '</b></li>' +
            '<li><span class="grow">Installed as an app</span><b>' + f(U.installs_30) + '</b></li><li><span class="grow">Installed as an app, all time</span><b>' + f(U.installs_all) + '</b></li></ul></div></div>' +
          (U.returns_30 ? (function () {
            var R = U.returns_30, back = (R.d1 || 0) + (R.d7 || 0) + (R.d30 || 0) + (R.older || 0), all = back + (R['new'] || 0);
            var rm = (U.returns_by_month || []).filter(function (m) { return first && m[0] >= first; }).reverse();
            return '<div class="split2"><div class="panel"><h2>New and returning visitors, last 30 days</h2><ul class="list">' +
              '<li><span class="grow">First visit</span><b>' + f(R['new']) + '</b></li><li><span class="grow">Came back</span><b>' + f(back) + ' (' + share(back, all) + ')</b></li>' +
              '<li><span class="grow">Came back the next day</span><b>' + f(R.d1) + '</b></li><li><span class="grow">After 2 to 7 days</span><b>' + f(R.d7) + '</b></li>' +
              '<li><span class="grow">After 8 to 30 days</span><b>' + f(R.d30) + '</b></li><li><span class="grow">After more than 30 days</span><b>' + f(R.older) + '</b></li></ul>' +
              '<p class="small muted">Each browser keeps only the date of its own last visit and, once a day, says how long ago that was; nothing that identifies it is sent. A browser whose data was cleared counts as new, and each device counts on its own.</p></div>' +
              '<div class="panel"><h2>New and returning, per month</h2>' + (rm.length ? '<table class="tbl"><thead><tr><th>Month</th><th class="num">First visit</th><th class="num">Came back</th></tr></thead><tbody>' +
                rm.map(function (m) { return '<tr><td>' + esc(monthName(m[0])) + (m[0] === thisMonth ? ' (so far)' : '') + '</td><td class="num">' + f(m[1]) + '</td><td class="num">' + f(m[2]) + '</td></tr>'; }).join('') + '</tbody></table>'
                : '<p class="muted">Nothing counted yet.</p>') + '</div></div>';
          })() : '');
      }
      view.innerHTML = '<h1>Stats</h1><p class="lede">Learner accounts, visits and what visitors send in. Days are counted in Bangladesh time.</p>' +
        '<h2 class="sect">Learners</h2><div class="stats">' + stat(L.total, 'Learner accounts') + stat(L.new_7, 'New in the last 7 days') + stat(L.active_7, 'Practised in the last 7 days') + stat(L.active_30, 'Practised in the last 30 days') + '</div>' +
        '<div class="panel"><h2>New learner accounts per day</h2>' + dayBars(L.by_day, 'new accounts') +
          '<p class="small muted">"Practised" means the learner\'s marks or sets changed in that time. ' + f(L.pending) + ' sign-up' + (L.pending === 1 ? ' has' : 's have') + ' not been confirmed with the emailed code yet and ' + (L.pending === 1 ? 'is' : 'are') + ' not counted.</p></div>' +
        '<h2 class="sect">Visits by visitors</h2><div class="stats">' + (split ? stat(V.visitors_all, 'All visits since ' + since(V.since)) : '') + stat(V.visitors_7, 'Visits, last 7 days') + stat(V.visitors_30, 'Visits, last 30 days') + '</div><div class="stats">' +
          (split ? stat(V.views_all, 'All page views since ' + since(V.since)) : '') + stat(V.views_7, 'Page views, last 7 days') + stat(V.views_30, 'Page views, last 30 days') + '</div>' +
        (split ? '<h2 class="sect">Visits by staff</h2><div class="stats">' + stat(S.visitors_all, 'All staff visits') + stat(S.visitors_7, 'Staff visits, last 7 days') + stat(S.visitors_30, 'Staff visits, last 30 days') + '</div><div class="stats">' +
          stat(S.views_all, 'All staff page views') + stat(S.views_7, 'Staff page views, last 7 days') + stat(S.views_30, 'Staff page views, last 30 days') + '</div>' : '') +
        '<div class="panel"><h2>Visits per day' + (split ? ', visitors only' : '') + '</h2>' + dayBars(V.by_day.map(function (r) { return [r[0], r[2]]; }), 'visits') +
          '<p class="small muted">A visit is one visitor on one day: the same person on three days counts three times. A page view is each page they open. Counted by the site itself, without cookies; bots, and browsers that ask not to be tracked, are left out. Counting began when migration 0005 was run. ' +
          (split ? 'Staff are counted apart: a visit is staff when the browser is signed in to the admin panel, or to a staff member\'s own learner account. Visits before migration 0009 could not be told apart and are counted as visitors.'
                 : 'Run supabase/migrations/0009_visit_totals.sql to see all-time totals and staff counted apart from visitors.') + '</p></div>' +
        useHtml +
        '<div class="split2"><div class="panel"><h2>Most opened pages, last 30 days</h2>' + (V.pages.length ? '<table class="tbl"><thead><tr><th>Page</th><th class="num">Views</th><th class="num">Share</th></tr></thead><tbody>' +
          V.pages.map(function (p) { return '<tr><td>' + esc(pageName[p[0]] || p[0]) + '</td><td class="num">' + f(p[1]) + '</td><td class="num">' + (pv ? Math.round(p[1] / pv * 100) : 0) + '%</td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">No visits counted yet.</p>') + '</div>' +
        '<div class="panel"><h2>Sent in by visitors</h2><h3 class="small">Visitor reports</h3><ul class="list">' + counts(d.reports, [['new', 'New'], ['fixed', 'Fixed'], ['not_a_fault', 'Not a fault']]) + '</ul>' +
          '<h3 class="small">Sent papers</h3><ul class="list">' + counts(d.submissions, [['new', 'New'], ['accepted', 'Accepted'], ['duplicate', 'Duplicate'], ['rejected', 'Rejected']]) + '</ul>' +
          '<h3 class="small">Other</h3><ul class="list"><li><span class="grow">Sets shared by learners</span><b>' + f(d.shared_sets) + '</b></li>' + counts(d.staff, [['super_admin', 'Super Admins'], ['editor', 'Editors'], ['author', 'Authors']]) + '</ul></div></div>';
    }).catch(fail);
  }

  var ACTION = { insert: 'created', update: 'edited', delete: 'deleted', publish: 'published', unpublish: 'unpublished', show: 'showed', hide: 'hid', role_change: 'changed the role of',
    login: 'signed in', logout: 'signed out', logout_all: 'signed out on all devices', login_failed: 'failed sign-in for', mfa_enrolled: 'turned on two-step sign-in', mfa_verified: 'passed two-step sign-in', preview: 'previewed drafts', learner_open: 'opened their learner account', account_ban: 'banned', account_disable: 'disabled', account_unban: 'unbanned', account_password: 'set the password of' };
  function activityList(rows) {
    if (!rows.length) return '<p class="muted">Nothing yet.</p>';
    return '<ul class="list">' + rows.map(function (r) {
      var act = ACTION[r.action] || r.action.replace('status:', 'set status to ').replace('_', ' ');
      return '<li><span class="grow"><b>' + esc(r.actor_email || 'Someone') + '</b> ' + esc(act) + (r.summary ? ' <span class="muted">' + esc(r.summary) + '</span>' : '') + '</span><span class="meta">' + esc(when(r.at)) + '</span></li>';
    }).join('') + '</ul>';
  }

  /* ------------------------------------------------------------ shared: publish bar and revisions for one entry */
  function workflowBar(e) {
    if (!e) return '';
    var b = '<div class="actions" data-id="' + e.id + '"' + (e.scheduled_at ? ' data-at="' + esc(e.scheduled_at) + '"' : '') + '>' + badge(e) + '<span class="spacer"></span>';
    if (canPublish()) {
      b += '<button class="btn sm" data-act="publish" type="button">Publish now</button>';
      if (e.status === 'scheduled') {
        b += '<button class="btn ghost sm" data-act="reschedule" type="button">Change the time</button>';
        b += '<button class="btn ghost sm" data-act="cancel_schedule" type="button">Cancel schedule</button>';
        if (laterChanges(e)) b += '<button class="btn ghost sm" data-act="schedule" type="button">Schedule this version instead</button>';
      } else b += '<button class="btn ghost sm" data-act="schedule" type="button">Schedule</button>';
      if (e.published) b += '<button class="btn ghost sm" data-act="unpublish" type="button">Unpublish</button>';
    } else if (e.status === 'draft') b += '<button class="btn sm" data-act="submit" type="button">Send for review</button>';
    b += '</div>';
    if (laterChanges(e)) b += '<p class="small muted schednote">Goes live at ' + esc(when(e.scheduled_at)) + ' as it was when it was scheduled. Changes saved since then are not included' +
      (canPublish() ? ': press <strong>Schedule this version instead</strong> to include them, or publish them later.' : '; an Editor can schedule them.') + '</p>';
    return b;
  }
  function bindWorkflow(root, after) {
    $$('[data-act]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (dirty) return toast('Save your changes first.', true);
        var id = btn.closest('[data-id]').dataset.id, act = btn.dataset.act, body = { id: id, action: act };
        var run = function () {
          busy(btn, true);
          api('POST', 'entry/action', body).then(function () { toast({ publish: 'Published. Live within a few seconds.', schedule: 'Scheduled.', reschedule: 'New time saved.', cancel_schedule: 'Schedule cancelled. Nothing changes on the site.', unpublish: 'Taken off the live site.', submit: 'Sent for review.' }[act] || 'Done.'); after(); })
            .catch(function (e) { busy(btn, false); fail(e); });
        };
        if (act === 'schedule' || act === 'reschedule') {
          var cur = btn.closest('[data-id]').dataset.at;
          return askWhen(act === 'reschedule' ? 'Change the time' : 'Publish when?', cur, act === 'reschedule' ? 'Save the time' : 'Schedule').then(function (iso) { if (iso) { body.scheduled_at = iso; run(); } });
        }
        if (act === 'cancel_schedule') return sure('Cancel this schedule?', 'Cancel the schedule', 'Nothing goes live. The changes stay here as a draft.', true).then(function (yes) { if (yes) run(); });
        if (act === 'unpublish') return sure('Take this off the live site?', 'Take it off', 'Its content stays here as a draft.', true).then(function (yes) { if (yes) run(); });
        run();
      });
    });
  }
  // a time in the future, asked in the visitor's local time; resolves to an ISO time or null
  function askWhen(title, iso, ok) {
    var start = iso && new Date(iso) > new Date() ? iso : new Date(Date.now() + 864e5).toISOString();
    return askDlg({ title: title, text: 'In your local time. It goes live by itself then.', input: localInput(start), type: 'datetime-local', ok: ok }).then(function (v) {
      if (!v) return null;
      var d = new Date(v);
      if (isNaN(d)) { toast('That date was not understood.', true); return null; }
      if (d <= new Date()) { toast('Choose a time in the future.', true); return null; }
      return d.toISOString();
    });
  }
  // where an entry is edited
  function editorLink(e) {
    var to = { post: ['posts', e.id], section: ['sections', e.key], paper_fix: ['fixes', e.id], problem_fix: ['fixes', e.id], menu_item: ['menus', e.id] }[e.kind];
    return to ? '#' + to[0] + '/' + encodeURIComponent(to[1]) : '#settings';
  }
  // "in 3 hours", "in 2 days": how soon, next to the exact time
  function fromNow(iso, now) {
    var m = Math.round((new Date(iso) - now) / 60000);
    if (m < 1) return 'any moment now';
    if (m < 60) return 'in ' + m + (m === 1 ? ' minute' : ' minutes');
    var h = Math.round(m / 60); if (h < 36) return 'in ' + h + (h === 1 ? ' hour' : ' hours');
    var d = Math.round(h / 24); return 'in ' + d + ' days';
  }
  var ENTRY_KIND = { post: 'News post', section: 'Page section', paper_fix: 'Paper correction', problem_fix: 'Problem correction', menu_item: 'Menu link', setting: 'Global settings' };

  /* ------------------------------------------------------------ scheduled: everything waiting to go live */
  function viewScheduled() {
    view.innerHTML = '<h1>Scheduled</h1><p class="muted">Loading...</p>';
    var mine = PAGE;
    api('GET', 'scheduled').then(function (r) {
      var fixes = r.entries.some(function (e) { return e.kind === 'paper_fix' || e.kind === 'problem_fix'; });
      var sec = r.entries.some(function (e) { return e.kind === 'section'; });
      return Promise.all([r, fixes ? loadArchive().catch(function () { return null; }) : null, sec ? api('GET', 'sections').catch(function () { return null; }) : null]);
    }).then(function (res) {
      if (mine !== PAGE) return;
      var r = res[0], cat = {};
      if (res[2]) res[2].catalogue.forEach(function (x) { cat[x.key] = x; });
      var now = new Date(r.now);
      var title = function (e) {
        var d = e.scheduled || {};
        if (e.kind === 'post') return d.title || '(no title)';
        if (e.kind === 'section') return cat[e.key] ? cat[e.key].page + ': ' + cat[e.key].label : e.key;
        if (e.kind === 'paper_fix' || e.kind === 'problem_fix') return ARC ? fixLabel(e) : e.key;
        if (e.kind === 'menu_item') return d.label || e.key;
        return e.key === 'site' ? 'Site name, contact and links' : e.key;
      };
      var rows = r.entries.map(function (e) {
        var acts = canPublish() ? '<button class="btn ghost sm" type="button" data-act="reschedule">Change the time</button><button class="btn ghost sm" type="button" data-act="cancel_schedule">Cancel</button>' : '';
        return '<li class="schedrow"><div class="actions" data-id="' + e.id + '" data-at="' + esc(e.scheduled_at) + '"><span class="grow"><span class="meta">' + esc(ENTRY_KIND[e.kind] || e.kind) + '</span><br><b>' + esc(title(e)) + '</b>' +
          (laterChanges(e) ? '<br><span class="small muted">Changes saved after scheduling are not included.</span>' : '') + '</span>' +
          '<span class="schedwhen"><b>' + esc(when(e.scheduled_at)) + '</b><span class="meta">' + esc(fromNow(e.scheduled_at, now)) + '</span></span>' +
          '<a class="btn ghost sm" href="' + esc(editorLink(e)) + '">Open</a>' + acts + '</div></li>';
      }).join('');
      view.innerHTML = '<h1>Scheduled</h1><p class="lede">Everything waiting to go live, soonest first. Each goes live by itself at its time, as it was when it was scheduled' +
        (canPublish() ? '. Schedule from an item\'s own editor.' : '; Editors schedule and change the times.') + '</p>' +
        '<div class="panel">' + (rows ? '<ul class="list schedlist">' + rows + '</ul>' : '<p class="muted">Nothing is scheduled. Use <strong>Schedule</strong> in a post\'s, a section\'s or a correction\'s editor to choose when it goes live.</p>') + '</div>';
      bindWorkflow(view, viewScheduled);
    }).catch(fail);
  }

  function revisionsPanel(id, after) {
    var box = document.createElement('div'); box.className = 'panel'; box.innerHTML = '<h2>Saved versions</h2><p class="muted">Loading...</p>';
    api('GET', 'entry?id=' + encodeURIComponent(id)).then(function (r) {
      box.innerHTML = '<h2>Saved versions</h2><p class="small muted">The last 20 saves. Restoring one makes it the current draft; nothing goes live until it is published.</p><ul class="list">' +
        r.revisions.map(function (v, i) {
          return '<li><span class="grow">' + esc(when(v.created_at)) + (i === 0 ? ' <span class="status">current</span>' : '') + '</span>' +
            (i ? '<button class="btn ghost sm" type="button" data-rev="' + v.id + '">Restore</button>' : '') + '</li>';
        }).join('') + '</ul>';
      $$('[data-rev]', box).forEach(function (b) {
        b.addEventListener('click', function () {
          sure('Restore this version?', 'Restore', 'It replaces the current draft. Nothing goes live until it is published.').then(function (yes) {
            if (yes) api('POST', 'entry/action', { id: id, action: 'restore', revision_id: +b.dataset.rev }).then(function () { setDirty(false); toast('Version restored as the draft.'); after(); }).catch(fail);
          });
        });
      });
    }).catch(fail);
    return box;
  }

  /* ------------------------------------------------------------ global settings */
  // one plain sentence on whether what the form shows is what visitors get
  function settingsState(e) {
    var s = e ? statusOf(e)[0] : 'none';
    if (s === 'published') return '<p class="callout ok"><strong>Live.</strong> The settings below are what visitors get.</p>';
    if (s === 'scheduled') return '<p class="callout"><strong>Scheduled.</strong> The changes go live at ' + esc(when(e.scheduled_at)) + '. Until then visitors get ' + (e.published ? 'the last published version.' : 'the site\'s built-in settings.') + '</p>';
    if (s === 'none') return '<p class="callout warn"><strong>Nothing published yet.</strong> Visitors get the site\'s built-in settings. Fill in the form and press Save and publish.</p>';
    return '<p class="callout warn"><strong>Not live yet.</strong> ' + (e.published ? 'Your latest saved changes are not on the site. Visitors still get the last published version.' : 'These settings are saved as a draft and have never been published, so visitors get the site\'s built-in settings.') +
      ' Press <strong>Publish now</strong> to put them on the site.</p>';
  }
  function viewSettings() {
    if (!canPublish()) return viewDashboard();
    view.innerHTML = '<h1>Global settings</h1><p class="muted">Loading...</p>';
    api('GET', 'entries?kind=setting').then(function (r) {
      var site = r.entries.find(function (e) { return e.key === 'site'; });
      var admin = r.entries.find(function (e) { return e.key === 'admin'; });
      var d = (site && site.draft) || { site_name: 'Olympiad Paper Archive', title_template: '%s - Olympiad Paper Archive',
        meta_description: 'A free, independent archive of Bangladesh Mathematical Olympiad and Bangladesh Physics Olympiad past papers, with every readable problem tagged by topic.' };
      var social = (d.social || []).concat([{}, {}]).slice(0, Math.max(2, (d.social || []).length + 1));
      view.innerHTML = '<h1>Global settings</h1><p class="lede">Site name, search and sharing details, and contact links used across the public site. The independence notice in the footer is fixed and cannot be changed here.</p>' +
        '<div class="panel">' + settingsState(site) + workflowBar(site) + '</div>' +
        '<form class="form panel" id="sf"><h2>Site and search</h2>' +
          '<p class="small muted">Several of these do not show on the page itself. Under each field it says where it appears. Visitors who already have the site open see a change after reloading.</p>' +
          '<div class="row2">' + field('site_name', 'Site name', d.site_name, { max: 60, hint: 'Where it shows: the browser tab on the home page, and link previews. The logo in the header does not change.' }) +
            field('title_template', 'Page title template', d.title_template, { max: 80, hint: 'Where it shows: the browser tab on every other page. %s is replaced by the page name, e.g. "%s - Olympiad Paper Archive" gives "Papers - Olympiad Paper Archive".' }) + '</div>' +
          field('meta_description', 'Default meta description', d.meta_description, { max: 160, textarea: true, rows: 3, hint: 'Where it shows: not on the page. Google shows it under the site name in search results, and WhatsApp, Facebook and others show it in link previews.' }) +
          '<div class="row2">' + field('og_image', 'Share image address', d.og_image, { hint: 'Where it shows: not on the page. It is the picture in link previews when someone shares the site. 1200 by 630 pixels works best. A web address or a site path like /assets/share.png.' }) +
            field('og_image_alt', 'Share image description', d.og_image_alt, { max: 200, hint: 'Where it shows: nowhere visible. Screen readers read it out for the share image. Required with a share image.' }) + '</div>' +
          field('favicon', 'Favicon address', d.favicon, { hint: 'Where it shows: the small icon on the browser tab and in bookmarks.' }) +
          '<h2>Contact</h2><div class="row2">' + field('contact_email', 'Contact email', d.contact_email, { type: 'email', hint: 'Where it shows: the footer at the bottom of every page, as "Contact: ...".' }) + '</div>' +
          '<div class="fld"><span class="lab">Social profiles</span><span class="hint">Where they show: the footer, under the contact email.</span>' + social.map(function (s, i) {
            return '<div class="row2">' + field('soc_l' + i, 'Name ' + (i + 1), s.label || '', { max: 40 }) + field('soc_u' + i, 'Address ' + (i + 1), s.url || '', { type: 'url' }) + '</div>';
          }).join('') + '</div>' +
          (isSuper() ? '<h2>Custom scripts (Super Admin only)</h2><p class="callout warn">Code added here runs on every visit to the home page. Only paste code from a source you trust, such as an analytics service.</p>' +
            field('sc_head', 'Header scripts', (d.scripts && d.scripts.head) || '', { textarea: true, code: true, max: 5000, hint: 'Where it shows: not visible. It runs in the page header.' }) +
            field('sc_body', 'Footer scripts', (d.scripts && d.scripts.body_end) || '', { textarea: true, code: true, max: 5000, hint: 'Where it shows: not visible. It runs at the end of the page.' }) : '') +
          '<div class="actions savepub"><button class="btn" type="submit" data-publish="1">Save and publish</button><button class="btn ghost" type="submit">Save as draft only</button>' +
            '<span class="small muted"><strong>Save and publish</strong> puts the changes on the live site within a few seconds. <strong>Save as draft only</strong> keeps them here, and visitors do not see them until you publish.</span></div></form>' +
        (isSuper() ? '<form class="form panel" id="af"><h2>Admin panel (Super Admin only)</h2>' +
          field('idle', 'Sign out after this many minutes without activity', (admin && admin.draft.idle_minutes) || 30, { type: 'number', hint: 'From 5 to 240. Takes effect when published.' }) +
          '<div class="actions" data-id="' + (admin ? admin.id : '') + '"><button class="btn" type="submit">Save and publish</button></div></form>' : '');
      var f = $('#sf'); liveCounts(view); trackDirty(f);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var socials = $$('[id^="soc_l"]', f).map(function (el, i) { return { label: val('soc_l' + i), url: val('soc_u' + i) }; }).filter(function (s) { return s.label || s.url; });
        var draft = { site_name: val('site_name'), title_template: val('title_template'), meta_description: val('meta_description'), og_image: val('og_image'), og_image_alt: val('og_image_alt'),
          favicon: val('favicon'), contact_email: val('contact_email'), social: socials };
        if (isSuper()) draft.scripts = { head: val('sc_head'), body_end: val('sc_body') };
        var b = e.submitter && f.contains(e.submitter) ? e.submitter : $('button[type="submit"]', f), pub = !!b.dataset.publish; busy(b, true);
        api('POST', 'entry/save', { id: site && site.id, kind: 'setting', key: 'site', draft: draft })
          .then(function (r) { return pub ? api('POST', 'entry/action', { id: r.entry.id, action: 'publish' }) : null; })
          .then(function () {
            setDirty(false);
            toast(pub ? 'Saved and published. Visitors see it within a few seconds, after reloading the page.' : 'Saved as a draft only. It is NOT on the live site yet.');
            viewSettings();
          })
          .catch(function (e) { busy(b, false); fail(e); viewSettings(); });
      });
      bindWorkflow(view, viewSettings);
      var af = $('#af');
      if (af) af.addEventListener('submit', function (e) {
        e.preventDefault();
        api('POST', 'entry/save', { id: admin && admin.id, kind: 'setting', key: 'admin', draft: { idle_minutes: val('idle') } })
          .then(function (r) { return api('POST', 'entry/action', { id: r.entry.id, action: 'publish' }); })
          .then(function () { setDirty(false); toast('Saved.'); }).catch(fail);
      });
      if (site) view.appendChild(revisionsPanel(site.id, viewSettings));
    }).catch(fail);
  }

  /* ------------------------------------------------------------ menus */
  function viewMenus(editId) {
    if (!canPublish()) return viewDashboard();
    view.innerHTML = '<h1>Menus</h1><p class="muted">Loading...</p>';
    api('GET', 'entries?kind=menu_item').then(function (r) {
      var items = r.entries;
      var byGroup = function (g) { var top = items.filter(function (m) { return m.draft.group === g && !m.parent_id; }); return top; };
      var kids = function (id) { return items.filter(function (m) { return m.parent_id === id; }); };
      var row = function (m, list, child) {
        var i = list.indexOf(m), t = m.draft.target || {};
        return '<li class="' + (child ? 'child' : '') + '"><span class="grow"><b>' + esc(m.draft.label) + '</b> <span class="meta">' +
          esc(t.type === 'internal' ? 'Page: ' + t.route : t.url) + (m.draft.new_tab ? ', new tab' : '') + '</span><br>' + badge(m) + '</span>' +
          '<button class="iconbtn" type="button" data-move="' + m.id + '" data-dir="-1" aria-label="Move ' + esc(m.draft.label) + ' up"' + (i === 0 ? ' disabled' : '') + '>&#8593;</button>' +
          '<button class="iconbtn" type="button" data-move="' + m.id + '" data-dir="1" aria-label="Move ' + esc(m.draft.label) + ' down"' + (i === list.length - 1 ? ' disabled' : '') + '>&#8595;</button>' +
          '<button class="btn ghost sm" type="button" data-edit="' + m.id + '">Edit</button></li>';
      };
      var any = items.length > 0;
      view.innerHTML = '<h1>Menus</h1><p class="lede">Links in the header and the footer. While no header link is published, the site keeps its built-in navigation. Header links show in one row; sub-items appear in the footer menus.</p>' +
        '<div class="split2"><div>' + GROUPS.map(function (g) {
          var top = byGroup(g[0]);
          return '<div class="panel"><h2>' + g[1] + '</h2>' + (top.length ? '<ul class="list">' + top.map(function (m) {
            var k = kids(m.id); return row(m, top, false) + k.map(function (c) { return row(c, k, true); }).join('');
          }).join('') + '</ul>' : '<p class="muted">No links yet.</p>') + '</div>';
        }).join('') + '<div class="actions"><button class="btn" type="button" id="addlink">Add a link</button>' + (any ? '<button class="btn ghost" type="button" id="pubmenus">Publish all menu changes</button>' : '') + '</div></div>' +
        '<div id="editor"></div></div>';
      $$('[data-edit]', view).forEach(function (b) { b.addEventListener('click', function () { menuEditor(items, items.find(function (m) { return m.id === b.dataset.edit; })); }); });
      $('#addlink').addEventListener('click', function () { menuEditor(items, null); });
      var pub = $('#pubmenus');
      if (pub) pub.addEventListener('click', function () {
        var todo = items.filter(function (m) { return m.status !== 'published'; });
        if (!todo.length) return toast('Everything is already published.');
        busy(pub, true);
        todo.reduce(function (p, m) { return p.then(function () { return api('POST', 'entry/action', { id: m.id, action: 'publish' }); }); }, Promise.resolve())
          .then(function () { toast('Menus published. Live within a few seconds.'); viewMenus(); }).catch(function (e) { busy(pub, false); fail(e); });
      });
      $$('[data-move]', view).forEach(function (b) {
        b.addEventListener('click', function () {
          var m = items.find(function (x) { return x.id === b.dataset.move; });
          var sibs = items.filter(function (x) { return x.draft.group === m.draft.group && (x.parent_id || null) === (m.parent_id || null); });
          var i = sibs.indexOf(m), j = i + (+b.dataset.dir); if (j < 0 || j >= sibs.length) return;
          sibs.splice(i, 1); sibs.splice(j, 0, m);
          // renumber the whole group in steps of 10 so later inserts fit between
          Promise.all(sibs.map(function (x, k) { return x.sort_index === k * 10 ? null : api('POST', 'entry/action', { id: x.id, action: 'move', sort_index: k * 10 }); }))
            .then(function () { viewMenus(); }).catch(fail);
        });
      });
      if (editId) { var m = items.find(function (x) { return x.id === editId; }); if (m) menuEditor(items, m); }
    }).catch(fail);
  }

  function menuEditor(items, m) {
    var d = m ? m.draft : { group: 'header', label: '', target: { type: 'internal', route: 'papers' }, new_tab: false };
    var t = d.target || { type: 'internal', route: 'home' };
    var base = t.type === 'internal' ? (/*staging-only*/t.route.indexOf('study-plan') === 0 ? 'study-plan' : /*end-staging-only*/t.route.split('-')[0]) : 'home';
    var extra = t.type === 'internal' ? t.route.slice(base.length).replace(/^-/, '') : '';
    var parents = items.filter(function (x) { return !x.parent_id && (!m || x.id !== m.id); });
    var ed = $('#editor');
    ed.innerHTML = '<form class="form panel" id="mf"><h2>' + (m ? 'Edit link' : 'New link') + '</h2>' + (m ? workflowBar(m) : '') +
      '<div class="fld"><label for="grp">Menu</label><select id="grp">' + GROUPS.map(function (g) { return '<option value="' + g[0] + '"' + (g[0] === d.group ? ' selected' : '') + '>' + g[1] + '</option>'; }).join('') + '</select></div>' +
      field('label', 'Label', d.label, { max: 40 }) +
      '<div class="fld"><span class="lab">Goes to</span><label class="checkrow"><input type="radio" name="tt" value="internal"' + (t.type === 'internal' ? ' checked' : '') + '> A page on this site</label>' +
        '<label class="checkrow"><input type="radio" name="tt" value="external"' + (t.type === 'external' ? ' checked' : '') + '> A web address</label></div>' +
      '<div id="t-int" class="row2"><div class="fld"><label for="route">Page</label><select id="route">' + ROUTES.map(function (r) { return '<option value="' + r[0] + '"' + (r[0] === base ? ' selected' : '') + '>' + r[1] + '</option>'; }).join('') + '</select></div>' +
        field('rx', 'Filters (optional)', extra, { hint: 'Copied from the address after #, e.g. "bdmo-secondary" for #problems-bdmo-secondary.' }) + '</div>' +
      '<div id="t-ext">' + field('url', 'Web address', t.type === 'external' ? t.url : '', { type: 'url' }) + '</div>' +
      '<label class="checkrow"><input type="checkbox" id="nt"' + (d.new_tab ? ' checked' : '') + '> Open in a new tab</label>' +
      '<div class="fld"><label for="par">Sub-item of</label><select id="par"><option value="">None (a top-level link)</option>' + parents.map(function (p) {
        return '<option value="' + p.id + '"' + (m && m.parent_id === p.id ? ' selected' : '') + '>' + esc(p.draft.label) + ' (' + esc(GROUPS.find(function (g) { return g[0] === p.draft.group; })[1]) + ')</option>';
      }).join('') + '</select><span class="hint">One level only. A sub-item must be in the same menu as its parent.</span></div>' +
      '<div class="actions"><button class="btn" type="submit">Save draft</button>' + (m ? '<button class="btn ghost" type="button" id="del">Delete</button>' : '') + '<span class="spacer"></span><button class="btn ghost" type="button" id="cancel">Close</button></div></form>';
    var f = $('#mf'); liveCounts(f); setDirty(false); trackDirty(f);
    var sync = function () { var ext = $('input[name="tt"]:checked', f).value === 'external'; $('#t-int').hidden = ext; $('#t-ext').hidden = !ext; };
    $$('input[name="tt"]', f).forEach(function (r) { r.addEventListener('change', sync); }); sync();
    $('#cancel').addEventListener('click', function () { closeOk().then(function (yes) { if (yes) { setDirty(false); ed.innerHTML = ''; } }); });
    var save = function (skip) {
      var ext = $('input[name="tt"]:checked', f).value === 'external';
      var route = val('route') + (val('rx').trim() ? '-' + val('rx').trim().replace(/^#?-?/, '') : '');
      var body = { id: m && m.id, key: m && m.key, kind: 'menu_item', parent_id: val('par') || null, sort_index: m ? m.sort_index : (items.length + 1) * 10, skipLinkCheck: !!skip,
        draft: { group: val('grp'), label: val('label'), new_tab: $('#nt').checked, target: ext ? { type: 'external', url: val('url') } : { type: 'internal', route: route } } };
      var b = $('button[type="submit"]', f); busy(b, true);
      api('POST', 'entry/save', body).then(function (r) { setDirty(false); toast(ext ? 'Saved. The link answered.' : 'Saved.'); viewMenus(r.entry.id); })
        .catch(function (e) {
          busy(b, false);
          if (e.status === 422) return sure('Save anyway?', 'Save anyway', e.message).then(function (yes) { if (yes) save(true); });
          fail(e);
        });
    };
    f.addEventListener('submit', function (e) { e.preventDefault(); save(false); });
    var del = $('#del');
    if (del) del.addEventListener('click', function () {
      sure('Delete "' + d.label + '"?', 'Delete', (m.published ? 'It comes off the live site too. ' : '') + 'Its sub-items are deleted with it.', true).then(function (yes) {
        if (yes) api('POST', 'entry/action', { id: m.id, action: 'delete' }).then(function () { setDirty(false); toast('Deleted.'); viewMenus(); }).catch(fail);
      });
    });
    if (m) { bindWorkflow(f, function () { viewMenus(m.id); }); ed.appendChild(revisionsPanel(m.id, function () { viewMenus(m.id); })); }
    $('#label').focus();
  }

  /* ------------------------------------------------------------ users */
  // Staff, and (since 2026-12-20) every learner account. A Super Admin can ban (1, 7 or 30 days), disable (until
  // turned back on), unban and set the password of any account but their own (api/admin.js, accounts/...).
  var LQ = '';
  var day = function (iso) { return iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }) : ''; };
  function blockBadge(a) {
    if (a.blocked === 'banned') return ' <span class="status hidden">Banned until ' + esc(when(a.banned_until)) + '</span>';
    if (a.blocked === 'disabled') return ' <span class="status hidden">Disabled</span>';
    return '';
  }
  function acctControls(a, who) {
    var blocked = !!a.blocked;
    return '<details class="acctctl"><summary>Sign-in controls</summary><div class="acctctl-body">' +
      '<p class="small muted">Each of these also signs ' + esc(who) + ' out on every device.</p>' +
      '<div class="acctrow"><span>Ban for</span>' + [1, 7, 30].map(function (d) { return '<button class="btn ghost sm" type="button" data-acct="ban" data-days="' + d + '" data-id="' + a.id + '">' + d + (d === 1 ? ' day' : ' days') + '</button>'; }).join('') + '</div>' +
      '<div class="acctrow">' + (blocked ? '<button class="btn sm" type="button" data-acct="unban" data-id="' + a.id + '">' + (a.blocked === 'disabled' ? 'Enable account' : 'Unban now') + '</button>' : '') +
        (a.blocked === 'disabled' ? '' : '<button class="btn ghost sm danger" type="button" data-acct="disable" data-id="' + a.id + '">Disable account</button>') + '</div>' +
      '<form class="acctrow" data-pw="' + a.id + '"><label class="sr" for="pw-' + a.id + '">New password for ' + esc(who) + '</label>' +
        '<input id="pw-' + a.id + '" type="text" autocomplete="off" spellcheck="false" minlength="8" maxlength="128" placeholder="New password (8 or more characters)">' +
        '<button class="btn ghost sm" type="submit">Set password</button></form>' +
      '</div></details>';
  }
  function learnerList(r) {
    var box = $('#lrows'); if (!box) return;
    $('#lcount').textContent = r.total ? (LQ ? r.matched + ' of ' + r.total + ' learner accounts match.' : r.total + (r.total === 1 ? ' learner account.' : ' learner accounts.')) + (r.matched > r.learners.length ? ' The ' + r.learners.length + ' newest are shown.' : '') : 'No learner accounts yet.';
    box.innerHTML = r.learners.map(function (a) {
      return '<li><span class="grow"><b>' + esc(a.name || a.email) + '</b>' + (a.staff_of ? ' <span class="status">Staff member\'s learner account</span>' : '') +
        (a.confirmed ? '' : ' <span class="status pending">Email not confirmed</span>') + blockBadge(a) +
        '<br><span class="meta">' + esc(a.email) + ' &middot; joined ' + esc(day(a.created_at)) + (a.last_sign_in_at ? ' &middot; last sign-in ' + esc(day(a.last_sign_in_at)) : '') + '</span></span>' +
        acctControls(a, a.name || a.email) + '</li>';
    }).join('');
  }
  function loadLearners() {
    api('GET', 'learners' + (LQ ? '?q=' + encodeURIComponent(LQ) : '')).then(learnerList).catch(function (e) { var c = $('#lcount'); if (c) c.textContent = e.message; });
  }
  function viewUsers() {
    if (!isSuper()) return viewDashboard();
    view.innerHTML = '<h1>Users</h1><p class="muted">Loading...</p>';
    api('GET', 'users').then(function (r) {
      view.innerHTML = '<h1>Users</h1><p class="lede">Super Admins manage everything, including users. Editors write, review and publish. Authors write drafts and send them for review.</p>' +
        '<div class="split2"><div class="panel"><h2>Staff</h2><ul class="list">' + r.users.map(function (u) {
          var me = u.id === ME.profile.id;
          return '<li data-uid="' + u.id + '"><span class="grow"><b>' + esc(u.display_name || u.email) + '</b>' + (me ? ' <span class="status">you</span>' : '') + '<br><span class="meta">' + esc(u.email) + '</span>' +
            (u.active ? '' : ' <span class="status hidden">Inactive</span>') + blockBadge(u) + '</span>' +
            '<label class="sr" for="role-' + u.id + '">Role of ' + esc(u.email) + '</label><select id="role-' + u.id + '" data-role="' + u.id + '">' +
            Object.keys(ROLE).map(function (k) { return '<option value="' + k + '"' + (k === u.role ? ' selected' : '') + '>' + ROLE[k] + '</option>'; }).join('') + '</select>' +
            (me ? '' : '<button class="btn ghost sm" type="button" data-active="' + u.id + '" data-on="' + (u.active ? '0' : '1') + '">' + (u.active ? 'Deactivate' : 'Activate') + '</button>' + acctControls(u, u.display_name || u.email)) + '</li>';
        }).join('') + '</ul><p class="small muted">Deactivate takes away staff access only. Ban and Disable stop the person signing in at all.</p></div>' +
        '<form class="form panel" id="inv"><h2>Invite someone</h2>' + field('iemail', 'Email', '', { type: 'email' }) + field('iname', 'Name', '', { max: 80 }) +
          '<div class="fld"><label for="irole">Role</label><select id="irole"><option value="author">Author</option><option value="editor">Editor</option><option value="super_admin">Super Admin</option></select></div>' +
          '<p class="small muted">They get an email with a link to choose a password. Super Admins also set up two-step sign-in.</p>' +
          '<div class="actions"><button class="btn" type="submit">Send invitation</button></div></form></div>' +
        '<section class="panel learners"><h2>Learners</h2><p class="small muted" id="lcount" role="status">Loading...</p>' +
          '<form class="acctrow" id="lsearch" role="search"><label class="sr" for="lq">Find a learner by email or name</label><input id="lq" type="search" placeholder="Find by email or name" value="' + esc(LQ) + '"><button class="btn ghost sm" type="submit">Find</button></form>' +
          '<ul class="list" id="lrows"></ul></section>';
      loadLearners();
      $('#lsearch').addEventListener('submit', function (e) { e.preventDefault(); LQ = val('lq').trim(); loadLearners(); });
      $$('[data-role]', view).forEach(function (s) {
        var before = s.value;
        s.addEventListener('change', function () {
          sure('Change this person\'s role to ' + ROLE[s.value] + '?', 'Change role').then(function (yes) {
            if (!yes) { s.value = before; return; }
            api('POST', 'users/update', { id: s.dataset.role, role: s.value }).then(function () { toast('Role changed.'); before = s.value; }).catch(function (e) { s.value = before; fail(e); });
          });
        });
      });
      $$('[data-active]', view).forEach(function (b) {
        b.addEventListener('click', function () {
          var on = b.dataset.on === '1';
          var set = function () { api('POST', 'users/update', { id: b.dataset.active, active: on }).then(function () { toast(on ? 'Activated.' : 'Deactivated.'); viewUsers(); }).catch(fail); };
          if (on) return set();
          sure('Deactivate this account?', 'Deactivate', 'They lose staff access and are signed out everywhere until activated again.', true).then(function (yes) { if (yes) set(); });
        });
      });
      // ban, disable, unban, and set a password: for staff and learners alike (bound once: the view outlives each redraw)
      if (!viewUsers.bound) { viewUsers.bound = true;
      view.addEventListener('click', function (e) {
        var b = e.target.closest('[data-acct]'); if (!b) return;
        var act = b.dataset.acct, days = +b.dataset.days || 0;
        var block = function () {
          busy(b, true);
          api('POST', 'accounts/block', { id: b.dataset.id, action: act, days: days }).then(function (r) {
            toast(act === 'ban' ? 'Banned.' : act === 'disable' ? 'Disabled.' : 'They can sign in again.');
            if (!r.sessions_ended && act !== 'unban') toast('Blocked, but their open sessions could not be ended: run migration 0007. They are signed out within the hour.', true);
            viewUsers();
          }).catch(function (er) { busy(b, false); fail(er); });
        };
        if (act === 'ban') sure('Ban this account for ' + days + (days === 1 ? ' day' : ' days') + '?', 'Ban', 'They are signed out everywhere and cannot sign in until it ends.', true).then(function (yes) { if (yes) block(); });
        else if (act === 'disable') sure('Disable this account?', 'Disable', 'They are signed out everywhere and cannot sign in until a Super Admin enables it again.', true).then(function (yes) { if (yes) block(); });
        else block();
      });
      view.addEventListener('submit', function (e) {
        var f = e.target.closest('[data-pw]'); if (!f) return;
        e.preventDefault();
        var input = $('input', f), b = $('button', f), pw = input.value;
        if (pw.length < 8) { toast('The password needs at least 8 characters.', true); input.focus(); return; }
        sure('Set this password?', 'Set password', 'They are signed out everywhere and must use the new one. Tell them yourself: no email is sent.').then(function (yes) {
          if (!yes) return;
          busy(b, true);
          api('POST', 'accounts/password', { id: f.dataset.pw, password: pw }).then(function () { input.value = ''; busy(b, false); toast('Password set. Tell them the new password yourself.'); })
            .catch(function (er) { busy(b, false); fail(er); });
        });
      });
      }
      $('#inv').addEventListener('submit', function (e) {
        e.preventDefault(); var b = $('button[type="submit"]', e.target); busy(b, true);
        api('POST', 'users/invite', { email: val('iemail'), display_name: val('iname'), role: val('irole') }).then(function (r) { toast('Invitation sent to ' + r.invited + '.'); viewUsers(); })
          .catch(function (e) { busy(b, false); fail(e); });
      });
    }).catch(fail);
  }

  /* ------------------------------------------------------------ audit log */
  function viewAudit() {
    if (!canPublish()) return viewDashboard();
    view.innerHTML = '<h1>Audit log</h1><p class="lede">Every sign-in, change, publish and role change, newest first. Entries cannot be edited or deleted.</p><div class="panel"><table class="audit"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead><tbody id="arows"></tbody></table><div class="actions" style="margin-top:14px"><button class="btn ghost sm" type="button" id="amore">Show older</button></div></div>';
    var last = null;
    var load = function () {
      api('GET', 'audit' + (last ? '?before=' + last : '')).then(function (r) {
        $('#arows').insertAdjacentHTML('beforeend', r.rows.map(function (x) {
          var diff = x.before || x.after ? '<details><summary>Before and after</summary><pre>' + esc(JSON.stringify({ before: x.before, after: x.after }, null, 2)) + '</pre></details>' : '';
          return '<tr><td>' + esc(when(x.at)) + '</td><td>' + esc(x.actor_email || '-') + '</td><td>' + esc(ACTION[x.action] || x.action) + ' <span class="muted">' + esc(x.summary || '') + '</span></td><td>' + diff + '</td></tr>';
        }).join(''));
        if (r.rows.length) last = r.rows[r.rows.length - 1].id;
        $('#amore').hidden = r.rows.length < 50;
      }).catch(fail);
    };
    $('#amore').addEventListener('click', load); load();
  }

  /* ------------------------------------------------------------ papers sent in by visitors (About page form) */
  var SSTATUS = { 'new': 'New', accepted: 'Accepted', duplicate: 'Already have it', rejected: 'Rejected' };
  function viewSubmissions() {
    view.innerHTML = '<h1>Sent papers</h1><p class="lede">Papers visitors sent from the About page: ones the archive lists as missing, or new ones. Download each file, check it against the official sources, and mark what you did. Accepted papers are added to the archive by its owner, by hand; nothing here changes the archive.</p>' +
      '<div class="actions" style="margin-bottom:12px"><button class="btn ghost sm" type="button" id="sexport">Download for the review tool</button><button class="btn ghost sm" type="button" id="simportb">Upload review results</button><input type="file" id="simport" accept=".json,application/json" hidden></div>' +
      '<div class="actions" id="stabs" style="margin-bottom:12px">' + Object.keys(SSTATUS).map(function (k) { return '<button class="btn ghost sm" type="button" data-st="' + k + '">' + SSTATUS[k] + '</button>'; }).join('') + '</div>' +
      '<div class="panel"><table class="audit"><thead><tr><th>When</th><th>Paper</th><th>From the sender</th><th>File</th><th>Mark as</th></tr></thead><tbody id="srows"></tbody></table>' +
      '<p class="muted small" id="snone" hidden>No papers here.</p></div>';
    var st = 'new';
    var load = function () {
      $('#srows').innerHTML = '';
      $$('#stabs button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.st === st)); });
      api('GET', 'submissions?status=' + st).then(function (r) {
        $('#srows').innerHTML = r.rows.map(function (x) {
          var paper = [x.olympiad, x.year, x.round, x.category, x.region].filter(Boolean).join(', ');
          var said = [x.gap && 'Answers: ' + x.gap, x.source && 'Source: ' + x.source, x.note, x.contact && 'Contact: ' + x.contact].filter(Boolean).map(function (t) { return '<div class="small">' + esc(t) + '</div>'; }).join('');
          var marks = Object.keys(SSTATUS).filter(function (k) { return k !== x.status; }).map(function (k) { return '<button class="btn ghost sm" type="button" data-id="' + x.id + '" data-to="' + k + '">' + SSTATUS[k] + '</button>'; }).join(' ');
          return '<tr><td>' + esc(when(x.created_at)) + '</td><td>' + esc(paper) + '</td><td>' + (said || '<span class="muted small">Nothing</span>') + (x.staff_note ? '<div class="muted small">Staff: ' + esc(x.staff_note) + '</div>' : '') + '</td>' +
            '<td>' + (x.uploaded ? '<button class="btn ghost sm" type="button" data-file="' + x.id + '">Download</button><div class="muted small">' + esc(x.file_name) + ', ' + Math.max(1, Math.round(x.file_size / 1024)) + ' KB</div>' : '<span class="muted small">Upload not finished</span>') + '</td><td>' + marks + '</td></tr>';
        }).join('');
        $('#snone').hidden = !!r.rows.length;
      }).catch(fail);
    };
    $('#stabs').addEventListener('click', function (e) { var b = e.target.closest('button[data-st]'); if (!b) return; st = b.dataset.st; load(); });
    // the review tool's "Sent papers" queue (build/sent_papers.py): download the open ones, upload the decisions
    $('#sexport').addEventListener('click', function () {
      var b = this; busy(b, true);
      api('GET', 'submissions/export').then(function (r) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 1)], { type: 'application/json' }));
        a.download = 'sent_papers.json'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
        busy(b, false); toast(r.rows.length + ' open paper' + (r.rows.length === 1 ? '' : 's') + ' downloaded. Save the file in build/review/.');
      }).catch(function (er) { busy(b, false); fail(er); });
    });
    $('#simportb').addEventListener('click', function () { $('#simport').click(); });
    $('#simport').addEventListener('change', function () {
      var f = this.files[0], inp = this; if (!f) return;
      f.text().then(function (t) {
        var d; try { d = JSON.parse(t); } catch (e) { throw new Error('That file is not the review tool\'s results (sent_papers_status.json).'); }
        return api('POST', 'submissions/status-bulk', { items: d && d.items });
      }).then(function (r) {
        inp.value = ''; toast(r.done.accepted + ' accepted, ' + r.done.duplicate + ' duplicates, ' + r.done.rejected + ' rejected.'); load();
      }).catch(function (er) { inp.value = ''; fail(er); });
    });
    $('#srows').addEventListener('click', function (e) {
      var f = e.target.closest('button[data-file]');
      if (f) { busy(f, true); api('GET', 'submissions/file?id=' + f.dataset.file).then(function (r) { busy(f, false); window.open(r.url, '_blank', 'noopener'); }).catch(function (er) { busy(f, false); fail(er); }); return; }
      var b = e.target.closest('button[data-to]'); if (!b) return;
      var mark = function (noteText) {
        if (noteText === null) return;
        busy(b, true);
        api('POST', 'submissions/status', { id: Number(b.dataset.id), status: b.dataset.to, staff_note: noteText }).then(function () { b.closest('tr').remove(); toast('Marked ' + SSTATUS[b.dataset.to].toLowerCase() + '.'); $('#snone').hidden = !!$('#srows').children.length; }).catch(function (er) { busy(b, false); fail(er); });
      };
      if (b.dataset.to === 'new') return mark('');
      askDlg({ title: 'Mark it "' + SSTATUS[b.dataset.to].toLowerCase() + '"?', text: 'A note for the record, if you like: for example where the paper was added.', input: '', max: 1000, ok: 'Mark ' + SSTATUS[b.dataset.to].toLowerCase() }).then(mark);
    });
    load();
  }

  /* ------------------------------------------------------------ media library (Milestone 2) */
  // pictures for posts and page sections; each file goes from this browser straight into the public "media"
  // bucket through a one-time link (POST media/upload), then the server checks it arrived (POST media/done)
  var kb = function (n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; };
  function imageSize(file) {
    return new Promise(function (ok) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () { ok({ width: im.naturalWidth, height: im.naturalHeight }); URL.revokeObjectURL(u); };
      im.onerror = function () { ok({}); URL.revokeObjectURL(u); };
      im.src = u;
    });
  }
  function uploadMedia(file, alt) {
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return Promise.reject(new Error(file.name + ': upload a PNG, JPEG, WebP or GIF picture.'));
    if (file.size > 5 * 1048576) return Promise.reject(new Error(file.name + ': a picture can be up to 5 MB (this one is ' + kb(file.size) + ').'));
    return imageSize(file).then(function (dim) {
      return api('POST', 'media/upload', { name: file.name, mime: file.type, size: file.size, width: dim.width, height: dim.height, alt: alt || '' });
    }).then(function (r) {
      return fetch(r.upload.url, { method: 'PUT', headers: { 'Content-Type': file.type, 'x-upsert': 'false' }, body: file }).then(function (up) {
        if (!up.ok) throw new Error(file.name + ': the upload failed (' + up.status + '). Please try again.');
        return api('POST', 'media/done', { id: r.id });
      });
    });
  }
  function mediaCard(m, pick) {
    return '<li class="mcard" data-mid="' + m.id + '"><a class="mthumb" href="' + esc(m.url) + '" target="_blank" rel="noopener"><img src="' + esc(m.url) + '" alt="" loading="lazy"></a>' +
      '<div class="mbody"><div class="mname" title="' + esc(m.name) + '">' + esc(m.name) + '</div><div class="muted small">' + (m.width ? m.width + ' x ' + m.height + ', ' : '') + kb(m.size) + ', ' + esc(when(m.created_at)) + '</div>' +
      (pick ? '<button class="btn sm" type="button" data-pick="' + m.id + '">Use this picture</button>' :
        '<div class="fld"><label for="alt-' + m.id + '">Description (for people who cannot see it)</label><input id="alt-' + m.id + '" data-alt="' + m.id + '" maxlength="300" value="' + esc(m.alt) + '"></div>' +
        '<div class="actions"><button class="btn ghost sm" type="button" data-copy="' + esc(m.url) + '">Copy link</button>' +
        (canPublish() || m.mine ? '<button class="btn ghost sm danger" type="button" data-del="' + m.id + '">Delete</button>' : '') + '</div>') + '</div></li>';
  }
  var MEDIA_FORM = '<form class="actions mupload" id="mform"><input type="file" id="mfile" accept="image/png,image/jpeg,image/webp,image/gif" multiple>' +
    '<button class="btn sm" type="submit">Upload</button><span class="muted small" id="mmsg" role="status"></span></form>';
  function bindUpload(root, after) {
    $('#mform', root).addEventListener('submit', function (e) {
      e.preventDefault();
      var files = Array.prototype.slice.call($('#mfile', root).files), msg = $('#mmsg', root), btn = e.target.querySelector('button');
      if (!files.length) return toast('Choose one or more pictures first.', true);
      busy(btn, true); var done = 0, errs = [];
      files.reduce(function (p, f) {
        return p.then(function () { msg.textContent = 'Uploading ' + (done + 1) + ' of ' + files.length + '...'; return uploadMedia(f).then(function () { done++; }, function (er) { errs.push(er.message); }); });
      }, Promise.resolve()).then(function () {
        busy(btn, false); msg.textContent = ''; $('#mfile', root).value = '';
        if (done) toast(done + (done === 1 ? ' picture' : ' pictures') + ' uploaded.');
        if (errs.length) toast(errs.join(' '), true);
        after();
      });
    });
  }
  function viewMedia() {
    view.innerHTML = '<h1>Media</h1><p class="lede">Pictures for posts and page sections: PNG, JPEG, WebP or GIF, up to 5 MB each. A picture here is public to anyone who has its link, so upload only what may be shown on the site. Give each one a description for people using screen readers.</p>' +
      '<div class="panel">' + MEDIA_FORM + '</div><div class="panel"><p class="muted small" id="mcount">Loading...</p><ul class="mgrid" id="mgrid"></ul></div>';
    var load = function () {
      api('GET', 'media').then(function (r) {
        $('#mcount').textContent = r.media.length ? r.media.length + (r.media.length === 1 ? ' picture.' : ' pictures, newest first.') : 'No pictures yet.';
        $('#mgrid').innerHTML = r.media.map(function (m) { return mediaCard(m, false); }).join('');
      }).catch(function (e) { $('#mcount').textContent = e.message; });
    };
    bindUpload(view, load);
    $('#mgrid').addEventListener('change', function (e) {
      var a = e.target.closest('[data-alt]'); if (!a) return;
      api('POST', 'media/update', { id: a.dataset.alt, alt: a.value }).then(function () { toast('Description saved.'); }).catch(fail);
    });
    $('#mgrid').addEventListener('click', function (e) {
      var c = e.target.closest('[data-copy]');
      if (c) { (navigator.clipboard ? navigator.clipboard.writeText(c.dataset.copy) : Promise.reject()).then(function () { toast('Link copied.'); }, function () { askDlg({ title: 'Copy this link', text: 'Copying did not work here: the link is selected, so copy it yourself.', input: c.dataset.copy, readonly: true, ok: 'Done', cancel: '' }); }); return; }
      var d = e.target.closest('[data-del]'); if (!d) return;
      sure('Delete this picture?', 'Delete', 'Posts and sections that show it will show nothing in its place.', true).then(function (yes) {
        if (!yes) return;
        busy(d, true);
        api('POST', 'media/delete', { id: d.dataset.del }).then(function () { d.closest('li').remove(); toast('Picture deleted.'); }).catch(function (er) { busy(d, false); fail(er); });
      });
    });
    load();
  }
  // a dialog to choose (or upload) a picture: resolves with the media row, or null when closed
  function pickMedia() {
    return new Promise(function (resolve) {
      var dlg = document.createElement('dialog'); dlg.className = 'mpick';
      dlg.innerHTML = '<div class="mpickhead"><h2>Choose a picture</h2><button class="btn ghost sm" type="button" data-close>Close</button></div>' + MEDIA_FORM +
        '<p class="muted small" id="mcount">Loading...</p><ul class="mgrid" id="mgrid"></ul>';
      document.body.appendChild(dlg);
      var list = [];
      var load = function () {
        api('GET', 'media').then(function (r) {
          list = r.media;
          $('#mcount', dlg).textContent = list.length ? 'Pick one, or upload a new one above.' : 'No pictures yet: upload one above.';
          $('#mgrid', dlg).innerHTML = list.map(function (m) { return mediaCard(m, true); }).join('');
        }).catch(function (e) { $('#mcount', dlg).textContent = e.message; });
      };
      var close = function (m) { dlg.close(); dlg.remove(); resolve(m || null); };
      var bd = backdrop(dlg);
      dlg.addEventListener('click', function (e) {
        if (e.target.closest('[data-close]') || bd(e)) return close(null);
        var p = e.target.closest('[data-pick]'); if (p) close(list.filter(function (m) { return m.id === p.dataset.pick; })[0]);
      });
      dlg.addEventListener('cancel', function (e) { e.preventDefault(); close(null); });
      bindUpload(dlg, load);
      dlg.showModal(); load();
    });
  }

  /* ------------------------------------------------------------ page sections: show, hide, dates and wording */
  // a time as the value of a datetime-local input, in the browser's own time zone
  var localInput = function (iso) { if (!iso) return ''; var d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  function sectionState(s, e, now) {
    if (s.off && !(e && e.published)) return ['draft', 'Off'];
    if (!e || (e.visible && !e.show_from && !e.show_until)) return ['published', 'Shown'];
    if (!e.visible) return ['draft', 'Hidden'];
    var from = e.show_from && new Date(e.show_from), until = e.show_until && new Date(e.show_until), t = new Date(now);
    var span = (from ? 'from ' + when(e.show_from) : '') + (from && until ? ' ' : '') + (until ? 'until ' + when(e.show_until) : '');
    if (from && t < from) return ['scheduled', 'Hidden now, shown ' + span];
    if (until && t >= until) return ['draft', 'Hidden: the dates are over (' + span + ')'];
    return ['published', 'Shown now, ' + span];
  }
  // The built-in wording is the public page's own (site/index.html): each element marked data-sfield inside a
  // data-section block, read here so it is never copied into the admin panel or the API.
  var BUILTIN = null;
  function builtinWords() {
    if (BUILTIN) return Promise.resolve(BUILTIN);
    return fetch('/index.html', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('page'); return r.text(); }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html'), out = {};
      Array.prototype.forEach.call(doc.querySelectorAll('[data-section]'), function (el) {
        var w = out[el.getAttribute('data-section')] = {};
        Array.prototype.forEach.call(el.querySelectorAll('[data-sfield]'), function (f) {
          if (f.closest('[data-section]') !== el) return;
          w[f.getAttribute('data-sfield')] = f.hasAttribute('data-rich') ? cleanPost(f.innerHTML) : f.textContent.replace(/\s+/g, ' ').trim();
        });
      });
      return (BUILTIN = out);
    });
  }
  // the same words, whatever the spaces and line breaks between tags
  var sameWords = function (a, b) { var n = function (x) { return String(x || '').replace(/\s+/g, ' ').replace(/>\s+</g, '><').replace(/\s*<br>\s*/g, '<br>').trim(); }; return n(a) === n(b); };
  var PAGE_HASH = { Home: '', Papers: 'papers', Problems: 'problems', 'Topic frequency': 'topics', /*staging-only*/'Study plan': 'study-plan', /*end-staging-only*/About: 'about', News: 'news', FAQ: 'faq', 'Settings and help': 'settings' };

  function viewSections(openKey) {
    if (!canPublish()) return viewDashboard();
    view.innerHTML = '<h1>Page sections</h1><p class="muted">Loading...</p>';
    Promise.all([api('GET', 'sections'), builtinWords().catch(function () { return null; })]).then(function (rr) {
      var r = rr[0], B = rr[1];
      var byKey = {}; r.entries.forEach(function (e) { byKey[e.key] = e; });
      var pages = []; r.catalogue.forEach(function (s) { if (pages.indexOf(s.page) < 0) pages.push(s.page); });
      var row = function (s) {
        var e = byKey[s.key], st = sectionState(s, e, r.now), mode = !e || (e.visible && !e.show_from && !e.show_until) ? 'shown' : !e.visible ? 'hidden' : 'dates';
        var live = e && e.published, words = s.fields ? (live ? (e.status === 'published' ? 'Your wording is live.' : 'Your wording is live; newer changes are not published yet.') : s.off ? 'Not written yet.' : e && e.status !== 'published' ? 'Built-in wording; your changes are a draft.' : 'Built-in wording.') : 'Show or hide only.';
        var canToggle = !s.fixed && (!s.off || live);
        var badge0 = s.fixed ? '<span class="status ' + (live ? 'published' : 'draft') + '">' + (live ? 'Your wording' : 'Built-in wording') + '</span>' : '<span class="status ' + st[0] + '">' + esc(st[1]) + '</span>';
        return '<li class="secrow" data-key="' + s.key + '"><div class="grow"><b>' + esc(s.label) + '</b> ' + badge0 +
          '<div class="muted small">' + esc(s.where) + (s.fixed ? '' : ' ' + esc(words)) + '</div>' +
          (canToggle ? '<div class="secvis"><label class="sr" for="vis-' + s.key + '">Show ' + esc(s.label) + '</label><select id="vis-' + s.key + '" data-vis>' +
            [['shown', 'Shown'], ['hidden', 'Hidden'], ['dates', 'Shown only between dates']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === mode ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
            '<span class="secdates"' + (mode === 'dates' ? '' : ' hidden') + '><label>From <input type="datetime-local" data-from value="' + localInput(e && e.show_from) + '"></label><label>Until <input type="datetime-local" data-until value="' + localInput(e && e.show_until) + '"></label></span>' +
            '<button class="btn sm" type="button" data-apply hidden>Apply</button></div>' : '') +
          '</div>' + (s.fields ? '<button class="btn ghost sm" type="button" data-words>' + (s.off ? (e ? 'Edit the notice' : 'Write the notice') : 'Change wording') + '</button>' : '') + '</li>';
      };
      view.innerHTML = '<h1>Page sections</h1><p class="lede">The wording of the public pages, and the blocks you can hide or show only between two dates. New wording goes live when you publish it; showing and hiding takes effect within a few seconds. Wording built from the archive\'s figures, the forms\' own labels and the independence notice stay as they are. <a href="/?preview=1" target="_blank" rel="noopener">Preview with drafts</a> shows drafts, and hidden blocks dimmed.</p>' +
        (B ? '' : '<p class="note">The site\'s own page did not load, so its built-in wording cannot be shown here. Fields you leave empty keep it.</p>') +
        '<div class="split2"><div>' + pages.map(function (p) {
          return '<div class="panel"><h2>' + esc(p) + '</h2><ul class="list seclist">' + r.catalogue.filter(function (s) { return s.page === p; }).map(row).join('') + '</ul></div>';
        }).join('') + '</div><div id="editor"></div></div>';
      $$('.secrow', view).forEach(function (li) {
        var s = r.catalogue.filter(function (x) { return x.key === li.dataset.key; })[0], e = byKey[s.key];
        var sel = $('[data-vis]', li), apply = $('[data-apply]', li);
        if (sel) {
          var changed = function () { $('.secdates', li).hidden = sel.value !== 'dates'; apply.hidden = false; };
          sel.addEventListener('change', changed);
          $$('input', li).forEach(function (i) { i.addEventListener('change', changed); });
          apply.addEventListener('click', function () {
            var body = { action: 'visibility', visible: sel.value !== 'hidden', show_from: null, show_until: null };
            if (sel.value === 'dates') {
              var f = $('[data-from]', li).value, u = $('[data-until]', li).value;
              if (!f && !u) return toast('Choose a start date, an end date, or both.', true);
              body.show_from = f ? new Date(f).toISOString() : null; body.show_until = u ? new Date(u).toISOString() : null;
            }
            busy(apply, true);
            // a section gets its entry the first time it is changed; empty fields keep the built-in wording
            var made = e ? Promise.resolve(e) : api('POST', 'entry/save', { kind: 'section', key: s.key, sort_index: 0, draft: {} }).then(function (x) { return x.entry; });
            made.then(function (en) { body.id = en.id; return api('POST', 'entry/action', body); })
              .then(function () { toast(sel.value === 'hidden' ? 'Hidden. Gone from the site within a few seconds.' : sel.value === 'dates' ? 'Dates saved.' : 'Shown on the site.'); viewSections(); })
              .catch(function (er) { busy(apply, false); fail(er); });
          });
        }
        var w = $('[data-words]', li); if (w) w.addEventListener('click', function () { sectionEditor(s, e, B); });
      });
      if (openKey) { var s0 = r.catalogue.filter(function (x) { return x.key === openKey; })[0]; if (s0) sectionEditor(s0, byKey[openKey], B); }
    }).catch(fail);
  }
  function sectionEditor(s, e, B) {
    var base = (B && B[s.key]) || {}, d = (e && e.draft) || {}, keys = Object.keys(s.fields);
    var value = function (k) { return typeof d[k] === 'string' && d[k] ? d[k] : typeof base[k] === 'string' ? base[k] : ''; };
    var ed = $('#editor'), hash = PAGE_HASH[s.page];
    ed.innerHTML = '<form class="form panel" id="sf"><h2>' + esc(s.label) + (s.page !== 'Every page' ? ' <span class="muted small">' + esc(s.page) + '</span>' : '') + '</h2>' + (e ? workflowBar(e) : '') +
      '<p class="muted small">' + esc(s.where) + (s.off ? '' : ' Change only what you need: a field emptied, or left as the page\'s own words, keeps the built-in wording.') +
      (hash !== undefined ? ' <a href="/?preview=1' + (hash ? '#' + hash : '') + '" target="_blank" rel="noopener">Preview this page with drafts</a>' : '') + '</p>' +
      keys.map(function (k) {
        var f = s.fields[k];
        if (f.list) return '<div class="fld qlistfld"><span class="lab">' + esc(f.label) + '</span><span class="hint">Shown after the built-in questions, in this order. Up to ' + f.max + '.</span>' +
          '<div class="qlist" id="sf-' + k + '"></div><button class="btn ghost sm" type="button" data-addq="' + k + '">Add a question</button></div>';
        if (f.rich) return editorHtml(value(k), { id: 'sf-' + k, label: f.label, plain: true });
        return field('sf-' + k, f.label, value(k), { max: f.link ? 2000 : f.max,
          hint: f.link ? 'A web address (https://...), or a page of this site such as #news or #news-results-2026.' : '' });
      }).join('') +
      '<div class="actions"><button class="btn" type="submit">Save draft</button>' +
      (e && e.published ? '<button class="btn ghost" type="button" id="sreset">' + (s.off ? 'Turn the notice off' : 'Back to the built-in wording') + '</button>' : '') +
      '<span class="spacer"></span><button class="btn ghost" type="button" id="scancel">Close</button></div></form>';
    var f = $('#sf'), rich = {}, lists = {}, qn = 0;
    keys.forEach(function (k) { if (s.fields[k].rich) rich[k] = bindEditor(f, 'sf-' + k); });
    // a list field (the FAQ's own questions): one box per item, each with its question and a formatted answer
    var addItem = function (k, it) {
      var fl = s.fields[k], box = $('#sf-' + k), n = ++qn, div = document.createElement('div');
      if (box.children.length >= fl.max) { toast('At most ' + fl.max + '.', true); return null; }
      div.className = 'qitem';
      div.innerHTML = field('sq-' + n, fl.item.q.label, (it && it.q) || '', { max: fl.item.q.max }) +
        editorHtml((it && it.a) || '', { id: 'sa-' + n, label: fl.item.a.label, plain: true }) +
        '<div class="qacts"><button class="btn ghost sm" type="button" data-qup>Move up</button><button class="btn ghost sm" type="button" data-qdown>Move down</button><span class="spacer"></span><button class="btn ghost sm" type="button" data-qdel>Take this question out</button></div>';
      box.appendChild(div);
      var getA = bindEditor(div, 'sa-' + n);
      div._get = function () { return { q: val('sq-' + n).trim(), a: getA() }; };
      liveCounts(div);
      $('[data-qup]', div).addEventListener('click', function () { if (div.previousElementSibling) { box.insertBefore(div, div.previousElementSibling); setDirty(true); } });
      $('[data-qdown]', div).addEventListener('click', function () { if (div.nextElementSibling) { box.insertBefore(div.nextElementSibling, div); setDirty(true); } });
      $('[data-qdel]', div).addEventListener('click', function () { sure('Take this question out?', 'Take it out', 'It goes from the site when you save and publish.', true).then(function (yes) { if (yes) { box.removeChild(div); setDirty(true); } }); });
      return div;
    };
    keys.forEach(function (k) {
      if (!s.fields[k].list) return;
      lists[k] = true;
      (Array.isArray(d[k]) ? d[k] : []).forEach(function (it) { addItem(k, it); });
      $('[data-addq="' + k + '"]', f).addEventListener('click', function () { var div = addItem(k, null); if (div) { setDirty(true); $('input', div).focus(); } });
    });
    liveCounts(f); setDirty(false); trackDirty(f);
    $('#scancel').addEventListener('click', function () { closeOk().then(function (yes) { if (yes) { setDirty(false); ed.innerHTML = ''; } }); });
    var rs = $('#sreset');
    if (rs) rs.addEventListener('click', function () {
      sure(s.off ? 'Take the notice off the site?' : 'Show the built-in wording again?', s.off ? 'Take it off' : 'Show the built-in wording', s.off ? 'Its text stays here.' : 'Your wording stays here as a draft.').then(function (yes) {
        if (!yes) return;
        busy(rs, true);
        api('POST', 'entry/action', { id: e.id, action: 'unpublish' }).then(function () { setDirty(false); toast('Done. The site changes within a few seconds.'); viewSections(s.key); }).catch(function (er) { busy(rs, false); fail(er); });
      });
    });
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var draft = {};
      keys.forEach(function (k) {
        if (lists[k]) { draft[k] = $$('.qitem', $('#sf-' + k)).map(function (div) { return div._get(); }).filter(function (it) { return it.q || it.a; }); return; }
        var v = rich[k] ? rich[k]() : val('sf-' + k);
        // the page's own words are not saved: the field keeps following the built-in wording
        draft[k] = !s.off && base[k] !== undefined && sameWords(v, base[k]) ? '' : v;
      });
      var b = $('button[type="submit"]', f); busy(b, true);
      api('POST', 'entry/save', { id: e && e.id, kind: 'section', key: s.key, sort_index: 0, draft: draft })
        .then(function () { setDirty(false); toast('Saved as a draft. Publish it to put it on the site.'); viewSections(s.key); })
        .catch(function (er) { busy(b, false); fail(er); });
    });
    if (e) { bindWorkflow(f, function () { viewSections(s.key); }); ed.appendChild(revisionsPanel(e.id, function () { viewSections(s.key); })); }
    $('#sf-' + keys[0]).focus();
  }

  /* ------------------------------------------------------------ corrections to papers and problems */
  // The archive's data file, loaded once when this screen opens, names the papers and problems to choose from.
  // Problem keys are made exactly as the site makes them (app.js): file#category#number, #n for repeats.
  var ARC = null;
  function loadArchive() {
    if (ARC) return Promise.resolve(ARC);
    return new Promise(function (ok, bad) {
      var sc = document.createElement('script'); sc.src = '/data/archive.js';
      sc.onload = function () {
        var A = window.ARCHIVE; if (!A) return bad(new Error('The archive data did not load.'));
        var seen = {}, rows = A.problems.map(function (r, i) {
          var p = A.papers[r[0]], k = p.f + '#' + r[1] + '#' + r[2]; seen[k] = (seen[k] || 0) + 1;
          return { i: i, pi: r[0], p: p, cat: r[1], num: r[2], printed: r[3], prim: r[4], sec: r[5], page: r[9], pic: r[11] || null, key: seen[k] > 1 ? k + '#' + seen[k] : k };
        });
        var byKey = {}, byFile = {};
        rows.forEach(function (r) { byKey[r.key] = r; });
        A.papers.forEach(function (p, i) { p._i = i; byFile[p.f] = p; });
        ARC = { A: A, rows: rows, byKey: byKey, byFile: byFile }; ok(ARC);
      };
      sc.onerror = function () { bad(new Error('The archive data did not load. Reload the page and try again.')); };
      document.head.appendChild(sc);
    });
  }
  var paperName = function (p) {
    var A = ARC.A;
    return [p.o, p.y, A.roundLabel[p.r] || p.r, p.det].filter(Boolean).join(' ') + ', ' + (A.catLabel[p.c] || p.c);
  };
  var problemName = function (r) { return paperName(r.p) + ' / ' + (ARC.A.catLabel[r.cat] || r.cat) + ', ' + (r.printed ? 'problem ' : 'position ') + r.num; };
  var fixLabel = function (e) {
    if (e.kind === 'paper_fix') { var p = ARC.byFile[e.key]; return p ? paperName(p) + ' (paper)' : e.key + ' (no longer in the data)'; }
    var r = ARC.byKey[e.key]; return r ? problemName(r) : e.key + ' (no longer in the data)';
  };
  var topicName = function (o, t) {
    var A = ARC.A, top = t.split('/')[0], sub = t.split('/')[1], T = (A.topics[o] || []).filter(function (x) { return x[0] === top; })[0];
    var S = sub && (A.subtopics[top] || []).filter(function (x) { return x[0] === sub; })[0];
    return (T ? T[1] : top) + (sub ? ': ' + (S ? S[1] : sub) : '');
  };

  function viewFixes(open) {
    view.innerHTML = '<h1>Corrections</h1><p class="muted">Loading the archive data...</p>';
    Promise.all([loadArchive(), api('GET', 'entries?kind=problem_fix'), api('GET', 'entries?kind=paper_fix')]).then(function (res) {
      var fixes = res[1].entries.concat(res[2].entries).sort(function (a, b) { return a.updated_at < b.updated_at ? 1 : -1; });
      view.innerHTML = '<h1>Corrections</h1><p class="lede">Fix a problem or a paper without touching the archive. A problem\'s page, a faulty picture taken down, and notes show on the site once published. Topic corrections are kept for the archive: download them as a CSV and correct the archive, so the site\'s topic figures always stay the archive\'s own.</p>' +
        '<div class="split2"><div>' +
        '<div class="panel"><h2>Find a paper</h2><div class="fld"><label for="fq">Year, region, round, category, code or file name</label><input id="fq" type="text" autocomplete="off" placeholder="e.g. 2019 national secondary"></div><ul class="list fixfind" id="fres"></ul></div>' +
        '<div class="panel"><h2>Corrections so far</h2>' + (fixes.length ? '<ul class="list">' + fixes.map(function (e) {
          var d = e.draft || {}, what = [];
          if (d.page) what.push('page ' + d.page); if (d.hide_picture) what.push('picture down'); if (d.topics && d.topics.length) what.push('topics'); if (d.note) what.push('note'); if (d.source) what.push('source link');
          return '<li><span class="grow"><b>' + esc(fixLabel(e)) + '</b> <span class="meta">' + esc(what.join(', ')) + '</span><br>' + badge(e) + '</span><button class="btn ghost sm" type="button" data-fix="' + e.id + '">Edit</button></li>';
        }).join('') + '</ul>' : '<p class="muted">None yet.</p>') +
        '<div class="actions" style="margin-top:12px"><button class="btn ghost sm" type="button" id="fcsv"' + (fixes.length ? '' : ' disabled') + '>Download corrections (CSV)</button></div></div>' +
        '</div><div id="editor"></div></div>';
      var q = $('#fq'), out = $('#fres');
      var search = function () {
        var words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
        if (!words.length) { out.innerHTML = ''; return; }
        var hits = ARC.A.papers.filter(function (p) { var hay = (paperName(p) + ' ' + p.f + ' ' + (p.code || '') + ' ' + (p.code || '').replace(/\//g, '-')).toLowerCase(); return words.every(function (w) { return hay.indexOf(w) >= 0; }); });
        out.innerHTML = hits.slice(0, 30).map(function (p) { return '<li><span class="grow">' + esc(paperName(p)) + '<br><span class="meta">' + esc(p.name) + '</span></span><button class="btn ghost sm" type="button" data-paper="' + p._i + '">Open</button></li>'; }).join('') +
          (hits.length > 30 ? '<li class="muted small">' + (hits.length - 30) + ' more: add a word to narrow it down.</li>' : hits.length ? '' : '<li class="muted small">No paper matches.</li>');
      };
      q.addEventListener('input', search);
      out.addEventListener('click', function (e) { var b = e.target.closest('[data-paper]'); if (b) paperPanel(ARC.A.papers[+b.dataset.paper], fixes); });
      $$('[data-fix]', view).forEach(function (b) { b.addEventListener('click', function () { fixEditor(fixes.filter(function (e) { return e.id === b.dataset.fix; })[0], fixes); }); });
      $('#fcsv').addEventListener('click', function () { downloadFixes(fixes); });
      if (open) { var e0 = fixes.filter(function (e) { return e.id === open; })[0]; if (e0) fixEditor(e0, fixes); }
      q.focus();
    }).catch(fail);
  }
  // one paper: correct the paper itself, or choose one of its problems
  function paperPanel(p, fixes) {
    var ed = $('#editor'), rows = ARC.rows.filter(function (r) { return r.pi === p._i; });
    var has = {}; fixes.forEach(function (e) { has[e.kind + ' ' + e.key] = e; });
    ed.innerHTML = '<div class="panel"><h2>' + esc(paperName(p)) + '</h2><p class="muted small">' + esc(p.f) + '</p>' +
      '<div class="actions"><button class="btn sm" type="button" id="fpaper">' + (has['paper_fix ' + p.f] ? 'Edit this paper\'s correction' : 'Correct this paper') + '</button>' +
      '<a class="btn ghost sm" href="/papers/' + p.f.split('/').map(encodeURIComponent).join('/') + '" target="_blank" rel="noopener">Open the paper</a></div>' +
      (rows.length ? '<h2 style="margin-top:18px">Its problems</h2><ul class="list fixprobs">' + rows.map(function (r) {
        var e = has['problem_fix ' + r.key];
        return '<li><span class="grow"><b>' + esc(ARC.A.catLabel[r.cat] || r.cat) + ', ' + (r.printed ? 'problem ' : 'position ') + r.num + '</b> <span class="meta">' + (r.page ? 'page ' + r.page : 'page not known') + (r.pic ? '' : ', no picture') + '</span>' + (e ? ' ' + badge(e) : '') + '</span>' +
          '<button class="btn ghost sm" type="button" data-row="' + r.i + '">' + (e ? 'Edit' : 'Correct') + '</button></li>';
      }).join('') + '</ul>' : '<p class="muted">No problems of this paper are in the data.</p>') + '</div>';
    $('#fpaper').addEventListener('click', function () { fixEditor(has['paper_fix ' + p.f] || { kind: 'paper_fix', key: p.f, isNew: true }, fixes); });
    $$('[data-row]', ed).forEach(function (b) { b.addEventListener('click', function () { var r = ARC.rows[+b.dataset.row]; fixEditor(has['problem_fix ' + r.key] || { kind: 'problem_fix', key: r.key, isNew: true }, fixes); }); });
    ed.scrollIntoView({ block: 'start' });
  }
  function fixEditor(e, fixes) {
    var ed = $('#editor'), isPaper = e.kind === 'paper_fix', d = e.draft || {}, saved = !e.isNew;
    var r = !isPaper && ARC.byKey[e.key], p = isPaper ? ARC.byFile[e.key] : r && r.p;
    var html = '<form class="form panel" id="ff"><h2>' + esc(saved ? fixLabel(e) : isPaper ? paperName(p) : problemName(r)) + '</h2>' + (saved ? workflowBar(e) : '');
    if (isPaper) {
      html += '<p class="muted small">Now: first published at <a href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.url) + '</a></p>' +
        field('fx-note', 'Note shown with the paper (optional)', d.note || '', { max: 300, textarea: true, rows: 2, hint: 'For example: "Problem 7 is cut off at the source; the full paper is not known."' }) +
        field('fx-source', 'Corrected link to where it was first published (optional)', d.source || '', { type: 'url' });
    } else {
      var o = r ? r.p.o : 'BdMO', now = r ? r.prim.concat(r.sec) : [], picked = d.topics || [];
      html += (r && r.pic ? '<figure class="fixpic"><img src="/crops/' + encodeURIComponent(r.pic[0]) + '" alt="The problem as cut now"></figure>' : '<p class="muted small">This problem has no picture.</p>') +
        '<p class="muted small">Now: ' + (r && r.page ? 'page ' + r.page : 'page not known') + '; topics ' + esc(now.map(function (t) { return topicName(o, t); }).join(', ') || 'none') + '.</p>' +
        '<div class="row2">' + field('fx-page', 'Correct page (optional)', d.page || '', { type: 'number' }) +
        '<div class="fld"><span class="lab">Picture</span><label class="checkrow"><input type="checkbox" id="fx-hide"' + (d.hide_picture ? ' checked' : '') + (r && r.pic ? '' : ' disabled') + '> Take the picture down (it is wrong)</label></div></div>' +
        '<details class="fld fixtopics"' + (picked.length ? ' open' : '') + '><summary class="lab">Correct topics, for the archive (optional)</summary><p class="hint">Up to 4. Not shown on the site: they go into the CSV for the archive, so the topic figures stay the archive\'s own.</p>' +
        (ARC.A.topics[o] || []).map(function (T) {
          var box = function (t, label, cls) { return '<label class="checkrow ' + cls + '"><input type="checkbox" name="fxt" value="' + esc(t) + '"' + (picked.indexOf(t) >= 0 ? ' checked' : '') + '> ' + esc(label) + '</label>'; };
          return '<div class="fxgroup">' + box(T[0], T[1], 'fxtop') + (ARC.A.subtopics[T[0]] || []).map(function (S) { return box(T[0] + '/' + S[0], S[1], 'fxsub'); }).join('') + '</div>';
        }).join('') + '</details>' +
        field('fx-note', 'Note shown under the problem (optional)', d.note || '', { max: 300, textarea: true, rows: 2, hint: 'For example: "The answer choices continue on page 3 of the paper."' });
    }
    html += field('fx-reason', 'Why (for the archive; not shown on the site)', d.reason || '', { max: 500, textarea: true, rows: 2 }) +
      '<div class="actions"><button class="btn" type="submit">Save draft</button>' + (saved ? '<button class="btn ghost danger" type="button" id="fdel">Delete</button>' : '') +
      '<span class="spacer"></span><button class="btn ghost" type="button" id="fclose">Close</button></div></form>';
    ed.innerHTML = html;
    var f = $('#ff'); liveCounts(f); setDirty(false); trackDirty(f);
    $$('input[name="fxt"]', f).forEach(function (c) { c.addEventListener('change', function () { if ($$('input[name="fxt"]:checked', f).length > 4) { c.checked = false; toast('At most 4 topics.', true); } }); });
    $('#fclose').addEventListener('click', function () { closeOk().then(function (yes) { if (yes) { setDirty(false); ed.innerHTML = ''; } }); });
    var del = $('#fdel');
    if (del) del.addEventListener('click', function () {
      sure('Delete this correction?', 'Delete', 'The site goes back to the archive\'s data.', true).then(function (yes) {
        if (!yes) return;
        busy(del, true);
        api('POST', 'entry/action', { id: e.id, action: 'delete' }).then(function () { setDirty(false); toast('Correction deleted.'); viewFixes(); }).catch(function (er) { busy(del, false); fail(er); });
      });
    });
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var draft = isPaper ? { note: val('fx-note'), source: val('fx-source').trim(), reason: val('fx-reason') }
        : { page: val('fx-page'), hide_picture: $('#fx-hide').checked, topics: $$('input[name="fxt"]:checked', f).map(function (c) { return c.value; }), note: val('fx-note'), reason: val('fx-reason') };
      var b = $('button[type="submit"]', f); busy(b, true);
      api('POST', 'entry/save', { id: saved ? e.id : undefined, kind: e.kind, key: e.key, sort_index: 0, draft: draft })
        .then(function (x) { setDirty(false); toast(canPublish() ? 'Saved as a draft. Publish it to put it on the site.' : 'Saved. Send it for review when it is ready.'); viewFixes(x.entry.id); })
        .catch(function (er) { busy(b, false); fail(er); });
    });
    if (saved) { bindWorkflow(f, function () { viewFixes(e.id); }); ed.appendChild(revisionsPanel(e.id, function () { viewFixes(e.id); })); }
    ed.scrollIntoView({ block: 'start' });
  }
  // every correction, live or not, one row each, for the archive's builder
  function downloadFixes(fixes) {
    var cell = function (v) { v = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var head = ['kind', 'paper_file', 'category', 'number', 'state', 'page', 'take_picture_down', 'topics', 'note', 'source_link', 'why', 'saved'];
    var lines = [head.join(',')].concat(fixes.map(function (e) {
      var d = e.draft || {}, m = e.kind === 'problem_fix' ? /^(.*\.pdf)#([A-Za-z]+)#(\d+)(?:#\d+)?$/.exec(e.key) : null;
      return [e.kind === 'paper_fix' ? 'paper' : 'problem', m ? m[1] : e.key, m ? m[2] : '', m ? m[3] : '', statusOf(e)[1], d.page || '', d.hide_picture ? 'yes' : '',
        (d.topics || []).join(' + '), d.note || '', d.source || '', d.reason || '', e.updated_at].map(cell).join(',');
    }));
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv' }));
    a.download = 'corrections_' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ------------------------------------------------------------ news posts and the text editor */
  // The editor's HTML is cleaned here before it is sent (the server cleans it again and decides):
  // only these tags, links to web addresses or pages of the site, pictures by https address.
  var POST_TAGS = { P: 'p', H2: 'h2', H3: 'h3', UL: 'ul', OL: 'ol', LI: 'li', BLOCKQUOTE: 'blockquote', STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', A: 'a', BR: 'br', IMG: 'img', H1: 'h2', H4: 'h3', DIV: 'p' };
  var POST_DROP = /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|NOSCRIPT|TEMPLATE|SVG|MATH|HEAD|TITLE|TEXTAREA|SELECT|BUTTON|FORM)$/;
  var PLAIN_CH = { '\u2018': "'", '\u2019': "'", '\u201a': "'", '\u201b': "'", '\u2032': "'", '\u201c': '"', '\u201d': '"', '\u201e': '"', '\u2033': '"', '\u2013': '-', '\u2014': '-', '\u2212': '-', '\u2026': '...', '\u00a0': ' ', '\u2009': ' ', '\u202f': ' ', '\u00b7': '-', '\u2022': '-' };
  var plainChars = function (s) { return s.replace(/[\u2018\u2019\u201a\u201b\u2032\u201c\u201d\u201e\u2033\u2013\u2014\u2212\u2026\u00a0\u2009\u202f\u00b7\u2022]/g, function (c) { return PLAIN_CH[c]; }); };
  function cleanPost(html) {
    var doc = new DOMParser().parseFromString('<body>' + html, 'text/html');
    var walk = function (node) {
      var out = '';
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) { out += esc(plainChars(n.nodeValue)); return; }
        if (n.nodeType !== 1 || POST_DROP.test(n.nodeName)) return;
        var t = POST_TAGS[n.nodeName], inner = walk(n);
        if (!t) { out += inner; return; }
        if (t === 'br') { out += '<br>'; return; }
        if (t === 'img') { var src = n.getAttribute('src') || ''; if (/^(https:\/\/|\/(?!\/))/i.test(src)) out += '<img src="' + esc(src) + '" alt="' + esc(plainChars(n.getAttribute('alt') || '')) + '">'; return; }
        if (t === 'a') { var h = (n.getAttribute('href') || '').trim(); out += /^(https?:\/\/|#|\/(?!\/)|mailto:[^\s<>"]+@[^\s<>"]+$)/i.test(h) ? '<a href="' + esc(h) + '">' + inner + '</a>' : inner; return; }
        out += '<' + t + '>' + inner + '</' + t + '>';
      });
      return out;
    };
    return walk(doc.body).replace(/<(p|h2|h3|li|strong|em)>(\s|<br>)*<\/\1>/g, '').trim();
  }
  var slugify = function (s) { return plainChars(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, ''); };
  var wordsOf = function (html) { var d = document.createElement('div'); d.innerHTML = html; return (d.textContent || '').trim().split(/\s+/).filter(Boolean).length; };

  var TOOLS = [['p', 'Paragraph', 'formatBlock', 'p'], ['h2', 'Heading', 'formatBlock', 'h2'], ['h3', 'Subheading', 'formatBlock', 'h3'], ['|'],
    ['b', 'Bold', 'bold'], ['i', 'Italic', 'italic'], ['|'], ['ul', 'Bulleted list', 'insertUnorderedList'], ['ol', 'Numbered list', 'insertOrderedList'], ['q', 'Quote', 'formatBlock', 'blockquote'], ['|'],
    ['a', 'Link', 'link'], ['unlink', 'Remove link', 'unlink'], ['img', 'Picture', 'picture'], ['|'], ['clear', 'Clear formatting', 'removeFormat']];
  // o.id names the editor (several can share a form), o.label its label; o.plain: a page section's text,
  // with no headings or pictures (the section has its own heading)
  function editorHtml(body, o) {
    o = o || {};
    var id = o.id || 'ed', tools = o.plain ? TOOLS.filter(function (t) { return ['h2', 'h3', 'img'].indexOf(t[0]) < 0; }).filter(function (t, i, a) { return !(t[0] === '|' && (i === 0 || a[i - 1][0] === '|')); }) : TOOLS;
    return '<div class="fld"><span class="lab" id="' + id + '-lab">' + esc(o.label || 'Body') + '</span><div class="rte' + (o.plain ? ' short' : '') + '"><div class="rtebar" role="toolbar" aria-label="Formatting" aria-controls="' + id + '">' +
      tools.map(function (t) { return t[0] === '|' ? '<span class="rtesep" aria-hidden="true"></span>' : '<button type="button" class="rtebtn" data-cmd="' + t[2] + '"' + (t[3] ? ' data-arg="' + t[3] + '"' : '') + ' data-k="' + t[0] + '" title="' + t[1] + '" aria-label="' + t[1] + '">' + RTE_ICON[t[0]] + '</button>'; }).join('') +
      '</div><div class="rtebody" id="' + id + '" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="' + id + '-lab" spellcheck="true">' + (body || '<p><br></p>') + '</div></div>' +
      '<span class="hint">' + (o.hint ? esc(o.hint) + ' ' : '') + (o.plain ? 'Bold, italic, lists, quotes and links (to a web address, a page of this site or an email address).' : 'Headings, bold, italic, lists, quotes, links and pictures from Media.') +
      ' Pasted text keeps only this formatting. Plain letters only: curly quotes and long dashes become plain ones.</span><span class="count" id="' + id + '-count"></span></div>';
  }
  var RTE_ICON = { p: '&para;', h2: 'H2', h3: 'H3', b: '<b>B</b>', i: '<i>I</i>', ul: '&bull;&mdash;', ol: '1.', q: '&ldquo;', a: 'Link', unlink: 'Unlink', img: 'Picture', clear: 'Clear' };
  function bindEditor(root, id) {
    id = id || 'ed';
    var ed = $('#' + id, root), count = $('#' + id + '-count', root), bar = ed.parentNode.querySelector('.rtebar');
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* older browsers */ }
    var saved = null;
    var keep = function () { var s = getSelection(); if (s.rangeCount && ed.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange(); };
    var back = function () { ed.focus(); if (saved) { var s = getSelection(); s.removeAllRanges(); s.addRange(saved); } };
    var upd = function () {
      var n = wordsOf(ed.innerHTML); count.textContent = n + (n === 1 ? ' word' : ' words');
      $$('.rtebtn', bar).forEach(function (b) {
        var on = false, c = b.dataset.cmd;
        try {
          if (c === 'bold' || c === 'italic' || c === 'insertUnorderedList' || c === 'insertOrderedList') on = document.queryCommandState(c);
          else if (c === 'formatBlock') on = String(document.queryCommandValue('formatBlock')).toLowerCase() === b.dataset.arg;
        } catch (e) { /* not supported */ }
        if (c !== 'link' && c !== 'unlink' && c !== 'picture' && c !== 'removeFormat') b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    };
    // one listener for the whole page; it tells whichever editor has the focus (editors no longer on the page are dropped)
    if (!bindEditor.on) { bindEditor.on = true; bindEditor.sels = []; document.addEventListener('selectionchange', function () { bindEditor.sels.forEach(function (f) { f(); }); }); }
    var sel = function () { if (document.activeElement === ed) { keep(); upd(); } };
    sel.ed = ed;
    bindEditor.sels = bindEditor.sels.filter(function (f) { return document.contains(f.ed); }).concat(sel);
    ed.addEventListener('input', function () { setDirty(true); upd(); });
    ed.addEventListener('paste', function (e) {
      e.preventDefault();
      var cd = e.clipboardData, h = cd.getData('text/html');
      var html = h ? cleanPost(h) : esc(plainChars(cd.getData('text/plain'))).split(/\r?\n\r?\n/).map(function (p) { return '<p>' + p.replace(/\r?\n/g, '<br>') + '</p>'; }).join('');
      document.execCommand('insertHTML', false, html);
    });
    ed.addEventListener('keydown', function (e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      var k = e.key.toLowerCase();
      if (k === 'k') { e.preventDefault(); var lb = $('[data-cmd="link"]', bar); if (lb) lb.click(); }
    });
    bar.addEventListener('mousedown', function (e) { if (e.target.closest('.rtebtn')) e.preventDefault(); });   // keep the selection in the text
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('.rtebtn'); if (!b) return;
      var c = b.dataset.cmd;
      back();
      if (c === 'link') {
        var sel0 = saved;
        askDlg({ title: 'Link to', text: 'A web address (https://...), a page of this site (#papers, #news) or an email address.', input: 'https://', max: 2000, ok: 'Add the link' }).then(function (u) {
          saved = sel0;
          if (!u || u.trim() === 'https://') { back(); return; }
          u = u.trim();
          if (/^[^\s@:\/]+@[^\s@]+\.[a-z]{2,}$/i.test(u)) u = 'mailto:' + u;
          if (!/^(https?:\/\/[^\s]+|#[a-z0-9-]+|\/[^\s/][^\s]*|mailto:[^\s@]+@[^\s@]+\.[a-z]{2,})$/i.test(u)) { back(); return toast('That is not a web address, a page of this site or an email address.', true); }
          back();
          if (getSelection().isCollapsed) document.execCommand('insertHTML', false, '<a href="' + esc(u) + '">' + esc(u) + '</a>');
          else document.execCommand('createLink', false, u);
          setDirty(true); upd();
        });
        return;
      } else if (c === 'picture') {
        var at = saved;
        pickMedia().then(function (m) {
          if (!m) return;
          saved = at; back();
          if (!m.alt) toast('This picture has no description yet: add one under Media, for people who cannot see it.', true);
          document.execCommand('insertHTML', false, '<img src="' + esc(m.url) + '" alt="' + esc(m.alt || '') + '">');
          setDirty(true); upd();
        });
        return;
      } else if (c === 'formatBlock') {
        var cur = String(document.queryCommandValue('formatBlock')).toLowerCase();
        document.execCommand('formatBlock', false, cur === b.dataset.arg && b.dataset.arg !== 'p' ? 'p' : b.dataset.arg);
      } else document.execCommand(c, false, null);
      setDirty(true); upd();
    });
    upd();
    return function () { return cleanPost(ed.innerHTML); };
  }

  function viewPosts(openId) {
    view.innerHTML = '<h1>News</h1><p class="muted">Loading...</p>';
    api('GET', 'entries?kind=post').then(function (r) {
      var posts = r.entries.slice().sort(function (a, b) { return (b.published_at || b.updated_at) < (a.published_at || a.updated_at) ? -1 : 1; });
      if (openId === 'new') return postEditor(null);
      var open = openId && posts.filter(function (p) { return p.id === openId; })[0];
      if (open) return postEditor(open);
      view.innerHTML = '<h1>News</h1><p class="lede">Posts for the site\'s News page (<code>#news</code>), newest first. ' + (canPublish() ? 'A post goes live when you publish it.' : 'Write a draft and send it for review; an Editor publishes it.') + '</p>' +
        '<div class="actions" style="margin-bottom:12px"><button class="btn" type="button" id="newpost">Write a post</button><a class="btn ghost" href="/?preview=1#news" target="_blank" rel="noopener">Preview News with drafts</a></div>' +
        '<div class="panel">' + (posts.length ? '<ul class="list">' + posts.map(function (p) {
          var d = p.draft || {};
          return '<li><span class="grow"><b>' + esc(d.title || '(no title)') + '</b> <span class="meta">#news-' + esc(p.key) + ', ' + esc(when(p.published_at || p.updated_at)) + '</span><br>' + badge(p) + '</span>' +
            '<button class="btn ghost sm" type="button" data-open="' + p.id + '">Edit</button></li>';
        }).join('') + '</ul>' : '<p class="muted">No posts yet. Write the first one: an announcement, results, or a note on new papers in the archive.</p>') + '</div>';
      $('#newpost').addEventListener('click', function () { postEditor(null); });
      $$('[data-open]', view).forEach(function (b) { b.addEventListener('click', function () { postEditor(posts.filter(function (p) { return p.id === b.dataset.open; })[0]); }); });
    }).catch(fail);
  }

  function postEditor(p) {
    var d = p ? p.draft : { title: '', summary: '', body: '', cover: '', cover_alt: '' };
    var mineOrEditor = !p || canPublish() || p.author_id === ME.profile.id;
    view.innerHTML = '<p><a href="#posts" id="backposts">&larr; All posts</a></p><h1>' + (p ? 'Edit post' : 'New post') + '</h1>' +
      '<form class="form panel postform" id="pf">' + (p ? workflowBar(p) : '') +
      field('ptitle', 'Title', d.title, { max: 120 }) +
      '<div class="fld"><label for="pslug">Address</label><div class="slugrow"><span class="muted">chintok.vercel.app/#news-</span><input id="pslug" type="text" value="' + esc(p ? p.key : '') + '" maxlength="80" autocomplete="off" spellcheck="false"></div>' +
        '<span class="hint">Lower-case words joined by hyphens. Filled in from the title until you change it.' + (p && p.published ? ' Changing it breaks links already shared.' : '') + '</span></div>' +
      field('psum', 'Summary (optional)', d.summary, { max: 300, textarea: true, rows: 2, hint: 'One or two sentences for the News list and link previews.' }) +
      editorHtml(d.body) +
      '<div class="fld"><span class="lab">Cover picture (optional)</span><div class="coverrow" id="coverrow"></div></div>' +
      '<div class="actions"><button class="btn" type="submit">Save draft</button>' +
        (p ? '<a class="btn ghost" href="/?preview=1#news-' + esc(p.key) + '" target="_blank" rel="noopener">Preview</a>' : '') +
        (p && mineOrEditor ? '<button class="btn ghost danger" type="button" id="pdel">Delete</button>' : '') +
        '<span class="spacer"></span><button class="btn ghost" type="button" id="pclose">Close</button></div></form>';
    var f = $('#pf'); liveCounts(f); setDirty(false); trackDirty(f);
    var getBody = bindEditor(f);
    var cover = { url: d.cover || '', alt: d.cover_alt || '' };
    var drawCover = function () {
      $('#coverrow').innerHTML = cover.url ? '<img src="' + esc(cover.url) + '" alt=""><span class="grow small">' + esc(cover.alt || 'No description') + '</span><button class="btn ghost sm" type="button" id="cpick">Change</button><button class="btn ghost sm" type="button" id="cdrop">Remove</button>'
        : '<button class="btn ghost sm" type="button" id="cpick">Choose from Media</button><span class="muted small">Shown at the top of the post and in the News list.</span>';
      $('#cpick').addEventListener('click', function () { pickMedia().then(function (m) { if (!m) return; cover = { url: m.url, alt: m.alt || '' }; setDirty(true); drawCover(); }); });
      var dr = $('#cdrop'); if (dr) dr.addEventListener('click', function () { cover = { url: '', alt: '' }; setDirty(true); drawCover(); });
    };
    drawCover();
    var slugTouched = !!p;
    $('#pslug').addEventListener('input', function () { slugTouched = true; });
    $('#ptitle').addEventListener('input', function () { if (!slugTouched) $('#pslug').value = slugify(val('ptitle')); });
    var leave = function () { closeOk().then(function (yes) { if (yes) { setDirty(false); viewPosts(); } }); };
    $('#pclose').addEventListener('click', leave);
    $('#backposts').addEventListener('click', function (e) { e.preventDefault(); leave(); });
    var del = $('#pdel');
    if (del) del.addEventListener('click', function () {
      sure(p.published ? 'Delete this post?' : 'Delete this draft?', 'Delete', p.published ? 'It also comes off the live site, and its saved versions are lost.' : 'Its saved versions are deleted with it.', true).then(function (yes) {
        if (!yes) return;
        busy(del, true);
        api('POST', 'entry/action', { id: p.id, action: 'delete' }).then(function () { setDirty(false); toast('Post deleted.'); viewPosts(); }).catch(function (e) { busy(del, false); fail(e); });
      });
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var slug = val('pslug').trim() || slugify(val('ptitle'));
      var body = { id: p && p.id, kind: 'post', key: slug, sort_index: 0,
        draft: { title: plainChars(val('ptitle')), summary: plainChars(val('psum')), body: getBody(), cover: cover.url, cover_alt: cover.alt } };
      var b = $('button[type="submit"]', f); busy(b, true);
      api('POST', 'entry/save', body).then(function (r) { setDirty(false); toast(canPublish() ? 'Saved as a draft. Publish it to put it on the site.' : 'Saved. Send it for review when it is ready.'); postEditor(r.entry); })
        .catch(function (er) { busy(b, false); fail(er); });
    });
    if (p) { bindWorkflow(f, function () { api('GET', 'entry?id=' + p.id).then(function (r) { postEditor(r.entry); }).catch(fail); }); view.appendChild(revisionsPanel(p.id, function () { api('GET', 'entry?id=' + p.id).then(function (r) { postEditor(r.entry); }).catch(fail); })); }
    $('#ptitle').focus();
  }

  /* ------------------------------------------------------------ visitors' reports: a wrong picture or wrong topic tags */
  var KIND = { cut_off: 'Cut off or text missing', wrong_problem: 'Wrong problem', shows_answer: 'Shows the answer', hard_to_read: 'Hard to read', wrong_topic: 'Topics are wrong', other: 'Something else' };
  // "BdMO/Papers/2019/.../x.pdf#Secondary#P04" -> "x.pdf, Secondary, problem 4"
  function problemName(ref) {
    var m = /^(.*)#([A-Za-z]+)#(P|pos)(\d+)$/.exec(ref || ''); if (!m) return ref || '';
    return m[1].split('/').pop() + ', ' + m[2] + ', ' + (m[3] === 'P' ? 'problem ' : 'position ') + m[4];
  }
  var RSTATUS = { 'new': 'New', fixed: 'Fixed', not_a_fault: 'Not a fault' };
  function viewReports() {
    view.innerHTML = '<h1>Visitor reports</h1><p class="lede">Visitors\' reports that a problem\'s picture or topic tags are wrong. Decide them in the review tool, as below: it takes faulty pictures down and writes tag corrections. A report dealt with some other way can be marked here by hand.</p>' +
      '<div class="panel" style="margin-bottom:12px"><h2>With the review tool</h2><p class="muted small">Download the open reports and save the file as build/review/visitor_reports.json; decide them in review_tool.py (queue Visitor reports) and run apply_reviews.py --yes. Then upload build/review/visitor_reports_status.json here: the reports decided there are marked Fixed or Not a fault.</p>' +
      '<div class="actions"><button class="btn ghost sm" type="button" id="rexport">Download for the review tool</button><button class="btn ghost sm" type="button" id="rimportb">Upload review results</button><input type="file" id="rimport" accept=".json,application/json" hidden></div></div>' +
      '<div class="actions" id="rtabs" style="margin-bottom:12px">' + Object.keys(RSTATUS).map(function (k) { return '<button class="btn ghost sm" type="button" data-st="' + k + '">' + RSTATUS[k] + '</button>'; }).join('') + '</div>' +
      '<div class="panel"><table class="audit"><thead><tr><th>When</th><th>Problem</th><th>What is wrong</th><th>Mark as</th></tr></thead><tbody id="rrows"></tbody></table>' +
      '<p class="muted small" id="rnone" hidden>No reports here.</p><div class="actions" style="margin-top:14px"><button class="btn ghost sm" type="button" id="rmore">Show older</button></div></div>';
    var st = 'new', last = null;
    var load = function (reset) {
      if (reset) { last = null; $('#rrows').innerHTML = ''; }
      $$('#rtabs button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.st === st)); });
      api('GET', 'reports?status=' + st + (last ? '&before=' + last : '')).then(function (r) {
        $('#rrows').insertAdjacentHTML('beforeend', r.rows.map(function (x) {
          var what = x.picture ? '<a href="../crops/' + encodeURIComponent(x.picture) + '" target="_blank" rel="noopener">' + esc(x.picture.replace(/\.webp$/, '')) + '</a>' : '';
          if (x.problem) what += (what ? '<div class="muted small">' : '<div>') + esc(problemName(x.problem)) + '</div>';
          var marks = Object.keys(RSTATUS).filter(function (k) { return k !== x.status; }).map(function (k) { return '<button class="btn ghost sm" type="button" data-id="' + x.id + '" data-to="' + k + '">' + RSTATUS[k] + '</button>'; }).join(' ');
          return '<tr><td>' + esc(when(x.created_at)) + '</td><td>' + what + '</td><td>' + esc(KIND[x.kind] || x.kind) +
            (x.topics && x.topics.length ? '<div class="small">Should be: ' + esc(x.topics.join(', ')) + '</div>' : '') + (x.note ? '<div class="muted small">' + esc(x.note) + '</div>' : '') + '</td><td>' + marks + '</td></tr>';
        }).join(''));
        if (r.rows.length) last = r.rows[r.rows.length - 1].id;
        $('#rmore').hidden = r.rows.length < 50;
        $('#rnone').hidden = !!$('#rrows').children.length;
      }).catch(fail);
    };
    $('#rtabs').addEventListener('click', function (e) { var b = e.target.closest('button[data-st]'); if (!b) return; st = b.dataset.st; load(true); });
    $('#rrows').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-to]'); if (!b) return;
      busy(b, true);
      api('POST', 'reports/status', { id: Number(b.dataset.id), status: b.dataset.to }).then(function () { b.closest('tr').remove(); toast('Marked ' + RSTATUS[b.dataset.to].toLowerCase() + '.'); $('#rnone').hidden = !!$('#rrows').children.length; }).catch(function (er) { busy(b, false); fail(er); });
    });
    $('#rexport').addEventListener('click', function () {
      var b = this; busy(b, true);
      api('GET', 'reports/export').then(function (r) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 1)], { type: 'application/json' }));
        a.download = 'visitor_reports.json'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
        busy(b, false); toast(r.rows.length + ' open report' + (r.rows.length === 1 ? '' : 's') + ' downloaded.');
      }).catch(function (er) { busy(b, false); fail(er); });
    });
    $('#rimportb').addEventListener('click', function () { $('#rimport').click(); });
    $('#rimport').addEventListener('change', function () {
      var f = this.files[0], inp = this; if (!f) return;
      f.text().then(function (t) {
        var d; try { d = JSON.parse(t); } catch (e) { throw new Error('That file is not the review tool\'s results (visitor_reports_status.json).'); }
        return api('POST', 'reports/status-bulk', { items: d && d.items });
      }).then(function (r) {
        inp.value = ''; toast(r.done.fixed + ' marked fixed, ' + r.done.not_a_fault + ' marked not a fault.'); load(true);
      }).catch(function (er) { inp.value = ''; fail(er); });
    });
    $('#rmore').addEventListener('click', function () { load(false); }); load(true);
  }

  /* ------------------------------------------------------------ account */
  function viewAccount() {
    view.innerHTML = '<h1>Account</h1><div class="split2">' +
      '<form class="form panel" id="nf"><h2>Your name</h2>' + field('dname', 'Name shown to other staff', ME.profile.display_name, { max: 80 }) + '<div class="actions"><button class="btn" type="submit">Save</button></div></form>' +
      '<form class="form panel" id="pf"><h2>Change password</h2>' + field('pw1', 'New password', '', { type: 'password', auto: 'new-password', hint: 'At least 12 characters.' }) + field('pw2', 'Type it again', '', { type: 'password', auto: 'new-password' }) + '<div class="actions"><button class="btn" type="submit">Change password</button></div></form>' +
      '<div class="panel"><h2>Sign out</h2><p class="small muted">You are signed out automatically after ' + ME.idle_minutes + ' minutes without activity.</p><div class="actions"><button class="btn ghost" type="button" id="lo">Sign out</button><button class="btn ghost" type="button" id="loa">Sign out on all devices</button></div></div></div>';
    $('#nf').addEventListener('submit', function (e) { e.preventDefault(); api('POST', 'users/update', { id: ME.profile.id, display_name: val('dname') }).then(function (r) { ME.profile.display_name = r.user.display_name; drawNav('account'); toast('Saved.'); }).catch(fail); });
    $('#pf').addEventListener('submit', function (e) {
      e.preventDefault(); if (val('pw1') !== val('pw2')) return toast('The two passwords are not the same.', true);
      api('POST', 'auth/password', { password: val('pw1') }).then(function () { toast('Password changed.'); e.target.reset(); }).catch(fail);
    });
    var out = function (all) { api('POST', 'auth/logout', { everywhere: all }).then(function () { ME = null; go('login'); toast(all ? 'Signed out on every device.' : 'Signed out.'); }).catch(fail); };
    $('#lo').addEventListener('click', function () { out(false); });
    $('#loa').addEventListener('click', function () { sure('Sign out on every device?', 'Sign out everywhere', 'Including this one.').then(function (yes) { if (yes) out(true); }); });
  }

  route();
})();
