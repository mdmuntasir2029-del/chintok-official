/* Olympiad Paper Archive: content from the admin panel.
   Loads published settings and menus from /api/content, and, only for staff signed in to the admin panel,
   the admin-only notes (tag confidence, how a problem was read, archive ids) from /api/admin/staff/extras.
   Visitors never receive those notes: the public data file does not contain them and the API refuses
   anyone without a staff session.
   The page never waits for it: app.js draws the page as built at once. window.CMS_READY settles within
   about 1.5 seconds with true when the admin panel sent something (then app.js calls CMS.apply() and
   redraws the view), or false when there is nothing to apply (not connected, unreachable, opened from disk). */
(function () {
  'use strict';
  var CMS = window.CMS = { settings: {}, menus: [], staff: null, preview: false, apply: apply };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  function getJson(url, ms) {
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, ms);
    return fetch(url, { credentials: 'same-origin', signal: ctl ? ctl.signal : undefined, headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (j) { clearTimeout(timer); return j; });
  }

  // a harmless marker cookie set at admin sign-in; the real session cookies are httpOnly and sent only to /api
  var staffHint = /(?:^|;\s*)om_staff=1/.test(document.cookie);
  var wantPreview = staffHint && /[?&]preview=1\b/.test(location.search);

  window.CMS_READY = location.protocol === 'file:' ? Promise.resolve(false) : Promise.all([
    getJson('/api/content' + (wantPreview ? '?preview=1' : ''), 1500),
    staffHint ? getJson('/api/admin/staff/extras', 1500) : Promise.resolve(null),
  ]).then(function (res) {
    var c = res[0], s = res[1];
    if (c && c.off) c = null;               // the admin panel is not connected to its database yet
    if (c) { CMS.settings = c.settings || {}; CMS.menus = c.menus || []; CMS.preview = !!c.preview; CMS.content = c; }
    if (s && s.profile) {
      var A = window.ARCHIVE;
      // the notes are matched to problems by position, so both files must describe the same rows (same fingerprint)
      var same = A && s.rowsig && s.rowsig === A.rowsig && s.problems === A.problems.length;
      CMS.staff = { profile: s.profile, conf: same ? s.conf : {}, ids: same ? s.ids : [], stale: !same };
    }
    return !!(c || CMS.staff);
  });

  function link(item, cls) {
    var t = item.target || {};
    if (t.type === 'internal') {
      var base = /*staging-only*/t.route.indexOf('study-plan') === 0 ? 'study-plan' : /*end-staging-only*/t.route.split('-')[0];
      return '<a href="#' + esc(t.route) + '" data-nav="' + esc(base) + '"' + (cls ? ' class="' + cls + '"' : '') + (item.new_tab ? ' target="_blank" rel="noopener"' : '') + '>' + esc(item.label) + '</a>';
    }
    return '<a href="' + esc(t.url || '#') + '"' + (cls ? ' class="' + cls + '"' : '') + (item.new_tab ? ' target="_blank" rel="noopener"' : '') + '>' + esc(item.label) + '</a>';
  }

  function tree(group, hideRoutes) {
    var hidden = function (m) { return m.target && m.target.type === 'internal' && hideRoutes.some(function (r) { return m.target.route.indexOf(r) === 0; }); };
    var items = CMS.menus.filter(function (m) { return m.group === group && !hidden(m); });
    var top = items.filter(function (m) { return !m.parent; });
    return top.map(function (m) { return { item: m, kids: items.filter(function (k) { return k.parent === m.id; }) }; });
  }

  function setMeta(name, value, attr) {
    attr = attr || 'name';
    var el = document.head.querySelector('meta[' + attr + '="' + name + '"]');
    if (!el) { el = document.createElement('meta'); el.setAttribute(attr, name); document.head.appendChild(el); }
    el.setAttribute('content', value);
  }

  function addCode(html, target) {
    var box = document.createElement('div'); box.innerHTML = html;
    Array.prototype.slice.call(box.childNodes).forEach(function (n) {
      if (n.nodeName === 'SCRIPT') {
        var s = document.createElement('script');
        Array.prototype.forEach.call(n.attributes, function (a) { s.setAttribute(a.name, a.value); });
        s.text = n.text; target.appendChild(s);
      } else target.appendChild(n);
    });
  }

  // page sections (Milestone 2): blocks marked data-section="<key>" in index.html can be hidden, shown only
  // between two dates (the database decides: hidden_sections), and their wording changed: each element marked
  // data-sfield="<name>" inside one (and not inside a section nested in it) takes that field's words; an empty
  // field keeps the page's own. data-rich ones take formatted text, cleaned again here by app.js's cleanPost
  // (the server cleaned it first). A class, not the hidden attribute, so the site's own scripts showing a block
  // again cannot undo it. In a staff preview, hidden blocks stay on the page, dimmed and labelled.
  function paras(text) {
    return String(text).split(/\n\s*\n/).map(function (p) { return '<p>' + esc(p.trim()).replace(/\n/g, '<br>') + '</p>'; }).join('');
  }
  function sections() {
    var c = CMS.content || {}, secs = c.sections || {}, off = c.hidden_sections || [];
    Array.prototype.forEach.call(document.querySelectorAll('[data-section]'), function (el) {
      var k = el.getAttribute('data-section'), hide = off.indexOf(k) >= 0, d = secs[k];
      el.classList.toggle('cms-off', hide && !CMS.preview);
      el.classList.toggle('cms-off-preview', hide && CMS.preview);
      if (!d) return;
      Array.prototype.forEach.call(el.querySelectorAll('[data-sfield]'), function (f) {
        if (f.closest('[data-section]') !== el) return;
        var v = d[f.getAttribute('data-sfield')];
        // a list of added items (the FAQ's own questions): each a question that opens to its answer
        if (f.hasAttribute('data-list')) {
          if (!Array.isArray(v)) return;
          f.innerHTML = v.filter(function (it) { return it && it.q && it.a; }).map(function (it) {
            return '<details><summary>' + esc(it.q) + '</summary><div>' + (typeof cleanPost === 'function' ? cleanPost(it.a) : esc(it.a.replace(/<[^>]*>/g, ' '))) + '</div></details>';
          }).join('');
          return;
        }
        if (typeof v !== 'string' || !v.trim()) return;
        if (!f.hasAttribute('data-rich')) f.textContent = v;
        else f.innerHTML = /[<>]/.test(v) ? (typeof cleanPost === 'function' ? cleanPost(v) : esc(v.replace(/<[^>]*>/g, ' '))) : paras(v);
      });
    });
    var n = secs.notice, old = document.getElementById('cms-notice');
    if (old) old.remove();
    if (!n || !n.text || (n.hidden && !CMS.preview)) return;
    var sig = n.text + '|' + (n.link || '');
    try { if (localStorage.getItem('notice-closed') === sig && !CMS.preview) return; } catch (e) { /* storage off */ }
    var bar = document.createElement('div');
    bar.id = 'cms-notice'; bar.className = 'noticebar' + (n.hidden ? ' cms-off-preview' : ''); bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Notice');
    var ext = /^https?:/i.test(n.link || '');
    bar.innerHTML = '<div class="wrap"><p>' + esc(n.text) + (n.link ? ' <a href="' + esc(n.link) + '"' + (ext ? ' target="_blank" rel="noopener"' : '') + '>' + esc(n.link_label || 'Read more') + '</a>' : '') + '</p>' +
      '<button type="button" class="noticex" aria-label="Close this notice">&times;</button></div>';
    bar.querySelector('.noticex').addEventListener('click', function () { try { localStorage.setItem('notice-closed', sig); } catch (e) { /* storage off */ } bar.remove(); });
    var main = document.getElementById('main');
    if (main) main.parentNode.insertBefore(bar, main);
  }

  function apply(opts) {
    var hideRoutes = (opts && opts.hideRoutes) || [];
    var st = CMS.settings;
    if (st.meta_description) setMeta('description', st.meta_description);
    if (st.favicon) {
      var ic = document.head.querySelector('link[rel="icon"]') || document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'icon' }));
      ic.href = st.favicon;
    }

    // header: one row of links (sub-items are listed in the footer menus, where there is room for them)
    var header = tree('header', hideRoutes);
    var nav = document.querySelector('.navlinks');
    if (header.length && nav) nav.innerHTML = header.map(function (n) { return link(n.item); }).join('');

    // footer: primary and legal menus, contact email and social links; the independence notice is fixed
    var groups = [['footer_primary', 'Links'], ['footer_legal', 'Legal']].map(function (g) { return [tree(g[0], hideRoutes), g[1]]; })
      .filter(function (g) { return g[0].length; });
    var social = (st.social || []).filter(function (s) { return s && s.url; });
    var cols = document.querySelector('footer .cols');
    if (cols && (groups.length || social.length || st.contact_email)) {
      var html = groups.map(function (g) {
        return '<nav class="fmenu" aria-label="' + esc(g[1]) + '"><ul>' + g[0].map(function (n) {
          return '<li>' + link(n.item) + (n.kids.length ? '<ul>' + n.kids.map(function (k) { return '<li>' + link(k) + '</li>'; }).join('') + '</ul>' : '') + '</li>';
        }).join('') + '</ul></nav>';
      }).join('');
      if (st.contact_email || social.length) {
        html += '<p class="fcontact">' + (st.contact_email ? 'Contact: <a href="mailto:' + esc(st.contact_email) + '">' + esc(st.contact_email) + '</a>' : '') +
          (social.length ? (st.contact_email ? '<br>' : '') + social.map(function (s) { return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label) + '</a>'; }).join(' and ') : '') + '</p>';
      }
      var keep = cols.querySelector('.disclaimer');
      var extra = cols.querySelector('.cms-footer') || cols.appendChild(Object.assign(document.createElement('div'), { className: 'cms-footer' }));
      extra.innerHTML = html;
      if (groups.length) Array.prototype.forEach.call(cols.children, function (el) { if (el !== keep && el !== extra) el.hidden = true; });
    }

    sections();

    // custom header/footer code set by a Super Admin (analytics and the like). Scripts added through
    // innerHTML never run, so each <script> is recreated; other tags are moved over as they are.
    var sc = st.scripts || {};
    if (sc.head) addCode(sc.head, document.head);
    if (sc.body_end) addCode(sc.body_end, document.body);

    // staff see who they are viewing as; a draft preview says so plainly, with the way back to the live site
    if (CMS.staff || wantPreview) {
      var bar = document.createElement('div');
      bar.className = 'staffbar' + (CMS.preview ? ' preview' : ''); bar.setAttribute('role', 'status');
      var p = CMS.staff && CMS.staff.profile;
      var role = p ? (p.role === 'super_admin' ? 'Super Admin' : p.role === 'editor' ? 'Editor' : 'Author') : '';
      var notes = CMS.staff ? ' Rows marked Admin only are hidden from visitors.' + (CMS.staff.stale ? ' Admin notes are off: this page and the admin data come from different builds.' : '') : '';
      var here = location.pathname + location.search.replace(/([?&])preview=1\b&?/, '$1').replace(/[?&]$/, '');
      var msg = CMS.preview ? '<strong>Draft preview.</strong> Saved drafts are shown, and hidden blocks dimmed; visitors do not see these yet.' + notes
        : wantPreview ? '<strong>No draft preview.</strong> Sign in to the admin panel again to see drafts; this is the live site.'
        : 'Viewing as ' + esc(role) + '.' + notes;
      var links = CMS.preview || wantPreview ? '<a href="' + esc(here) + '" data-livelink>See the live site</a>'
        : '<a href="' + esc(location.pathname + (location.search ? location.search + '&' : '?') + 'preview=1') + '" data-previewlink>Preview drafts</a>';
      bar.innerHTML = '<span>' + msg + '</span>' + links + '<a href="/admin/">Admin panel</a>';
      // the hash changes as visitors move between pages: links keep it, so the same page opens
      Array.prototype.forEach.call(bar.querySelectorAll('[data-livelink], [data-previewlink]'), function (l) {
        l.addEventListener('click', function () { l.href = l.getAttribute('href').split('#')[0] + location.hash; });
      });
      document.body.appendChild(bar);
    }
  }
})();
