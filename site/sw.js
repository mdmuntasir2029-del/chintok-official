/* Offline support for the archive (installable web app).
   - The page itself (HTML, style, script, data, fonts, logos): network first, so a new version shows at
     once; the last copy is kept and used when there is no connection.
   - Problem pictures: from the cache when they are there, otherwise fetched and kept (they never change).
   - Paper PDFs: kept only when the reader asks ("Save for offline" on the Papers page). A saved paper opens
     from the cache, with or without a connection; others always come from the network.
   - The API (/api/...) is never cached.
   Bump SHELL_VERSION when the list of shell files changes. */
const SHELL_VERSION = 'shell-v4';
const SHELL = ['/', '/index.html', '/assets/site.css', '/assets/app.js', '/assets/cms.js', '/assets/learn.js', '/assets/pdf.js',
  '/data/archive.js', '/assets/logo.png', '/assets/logo-light.png', '/manifest.webmanifest', '/assets/icon-192.png', '/favicon.ico', '/assets/favicon-32.png',
  '/assets/fonts/hind-siliguri-latin-400.woff2', '/assets/fonts/hind-siliguri-latin-500.woff2',
  '/assets/fonts/hind-siliguri-latin-600.woff2', '/assets/fonts/hind-siliguri-latin-700.woff2', '/list.html'];
const PICS = 'crops-v1', PAPERS = 'papers-v1';

self.addEventListener('install', e => {
  // one missing file must not stop the install: add what can be fetched
  e.waitUntil(caches.open(SHELL_VERSION).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('shell-') && k !== SHELL_VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function networkFirst(req) {
  const cache = await caches.open(SHELL_VERSION);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match('/index.html') : null);
    if (hit) return hit;
    throw err;
  }
}
async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin')) return;
  if (url.pathname.startsWith('/crops/')) { e.respondWith(cacheFirst(req, PICS)); return; }
  if (url.pathname.startsWith('/papers/')) {
    // a saved paper comes from the cache (the #page part of a link is not sent); any other goes to the network
    e.respondWith(caches.open(PAPERS).then(c => c.match(url.pathname)).then(hit => hit || fetch(req)));
    return;
  }
  e.respondWith(networkFirst(req));
});

// the page asks the worker to save or drop papers, and reports progress back
self.addEventListener('message', e => {
  const m = e.data || {};
  if (m.type === 'save-papers') {
    e.waitUntil((async () => {
      const cache = await caches.open(PAPERS);
      let done = 0;
      for (const path of m.paths) {
        let ok = false;
        try { const res = await fetch(path); if (res.ok) { await cache.put(path, res); ok = true; } } catch (err) { /* offline or refused */ }
        done++;
        e.source && e.source.postMessage({ type: 'save-progress', path, ok, done, total: m.paths.length, job: m.job });
      }
    })());
  }
});
