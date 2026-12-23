// Published content for the public site: settings, menus, sections, posts and corrections.
// Cached at Vercel's edge for 5 seconds (then served stale while one request refreshes it), so a
// change published in the admin panel is live within about 5 seconds without a rebuild (FR-PUB-04).
// ?preview=1 from a signed-in staff member returns drafts instead, never cached.
import { send, HttpError } from './_lib/http.js';
import { anonClient, dbError } from './_lib/supa.js';
import { requireSession } from './_lib/session.js';

// corrections carry notes for the archive (why, and the right topic tags) that the page never shows: only what it
// shows is sent (staff in preview get it all)
const PUBLIC_FIX = { paper_fixes: ['note', 'source'], problem_fixes: ['page', 'hide_picture', 'note'] };
export function publicContent(data) {
  if (!data) return data;
  const out = { ...data };
  for (const [k, keep] of Object.entries(PUBLIC_FIX)) {
    out[k] = Object.fromEntries(Object.entries(data[k] || {}).map(([key, d]) => [key, Object.fromEntries(keep.filter(f => d && d[f] !== undefined).map(f => [f, d[f]]))]));
  }
  return out;
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'GET only.');
    // no database connected yet: a plain, cached answer (not an error), so visitors' pages ask once in five minutes
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
      return send(res, 200, { off: true }, { 'Cache-Control': 'public, max-age=300, s-maxage=300' });
    }
    if (req.query.preview === '1') {
      const s = await requireSession(req, res);
      const { data, error } = await s.db.rpc('site_content', { p_preview: true });
      if (error) throw dbError(error);
      await s.db.rpc('log_event', { p_action: 'preview' });
      return send(res, 200, data, { 'Cache-Control': 'private, no-store' });
    }
    const { data, error } = await anonClient().rpc('site_content', { p_preview: false });
    if (error) throw dbError(error);
    send(res, 200, publicContent(data), { 'Cache-Control': 'public, max-age=0, s-maxage=5, stale-while-revalidate=60' });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    // the public site falls back to the page as built on any error, so a short cache keeps load off a failing backend
    send(res, status, { error: e.message }, { 'Cache-Control': status >= 500 ? 'public, s-maxage=5' : 'no-store' });
  }
}
