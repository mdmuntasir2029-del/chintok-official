// Vercel Routing Middleware for the home page only ("/").
// Search engines and link previews (WhatsApp, Facebook, X) do not run JavaScript, so for them the page
// title, meta description, share image and favicon set in the admin panel are written into the HTML here.
// (Custom scripts are added by cms.js in the browser; bots do not need them.)
// It reads the same 5-second-cached /api/content the page uses. If that is slow or fails, the page
// is served exactly as built.
export const config = { matcher: ['/'] };

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function withTimeout(promise, ms) {
  let t; const timeout = new Promise(resolve => { t = setTimeout(() => resolve(null), ms); });
  try { return await Promise.race([promise, timeout]); } finally { clearTimeout(t); }
}

// Only crawlers and link-preview bots need the tags in the HTML; people's browsers get them from
// site/assets/cms.js, so their requests pass straight through and the home page stays fast.
const BOTS = /bot|crawl|spider|slurp|facebookexternalhit|facebot|twitterbot|linkedinbot|whatsapp|telegram|discord|slack|skype|embedly|pinterest|vkshare|redditbot|applebot|bingpreview|google-inspectiontool|lighthouse/i;

export default async function middleware(request) {
  if (!BOTS.test(request.headers.get('user-agent') || '')) return;   // continue to the static page
  const url = new URL(request.url);
  const pageRes = await fetch(new URL('/index.html', url), { headers: { Accept: 'text/html' } });
  if (!pageRes.ok) return pageRes;
  const contentRes = await withTimeout(fetch(new URL('/api/content', url)).catch(() => null), 800);
  let st = null;
  if (contentRes && contentRes.ok) { try { st = (await contentRes.json()).settings || null; } catch { st = null; } }
  let html = await pageRes.text();
  if (st && Object.keys(st).length) {
    const name = st.site_name || 'Olympiad Paper Archive';
    const abs = u => (u && u.startsWith('/') ? url.origin + u : u);
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(name)}</title>`);
    if (st.meta_description) html = html.replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(st.meta_description)}">`);
    const head = [
      `<meta property="og:title" content="${esc(name)}">`,
      `<meta property="og:type" content="website">`,
      `<meta property="og:url" content="${esc(url.origin + '/')}">`,
      st.meta_description ? `<meta property="og:description" content="${esc(st.meta_description)}">` : '',
      st.og_image ? `<meta property="og:image" content="${esc(abs(st.og_image))}"><meta name="twitter:card" content="summary_large_image">` : '',
      st.og_image_alt ? `<meta property="og:image:alt" content="${esc(st.og_image_alt)}">` : '',
      st.favicon ? `<link rel="icon" href="${esc(st.favicon)}">` : '',
    ].filter(Boolean).join('\n');
    html = html.replace('</head>', head + '\n</head>');
  }
  const headers = new Headers(pageRes.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  headers.delete('Content-Length');
  return new Response(html, { status: 200, headers });
}
