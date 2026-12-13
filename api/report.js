// A visitor's report that a problem's picture is wrong (the link under every problem on the public site).
// POST { picture, kind, note, website } -> { ok: true }. "website" is a hidden field people never fill in:
// when a bot fills it, the request is answered as if it worked and nothing is stored.
// The sender's address is kept only as a salted hash, for the rate limits in report_picture() (migration 0002).
import { createHash } from 'node:crypto';
import { send, readBody, clientIp, HttpError } from './_lib/http.js';
import { anonClient } from './_lib/supa.js';

const KINDS = ['cut_off', 'wrong_problem', 'shows_answer', 'hard_to_read', 'other'];
const PICTURE = /^[A-Za-z0-9_-]{1,160}\.webp$/;

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'POST only.');
    // only from this site's own pages (browsers always send Origin on a cross-site POST)
    const origin = req.headers.origin;
    if (origin) {
      let host = '';
      try { host = new URL(origin).host; } catch { /* refused below */ }
      if (host !== req.headers.host) throw new HttpError(403, 'Reports can only be sent from the site itself.');
    }
    const b = await readBody(req, 8 * 1024);
    if (typeof b.website === 'string' && b.website.trim()) return send(res, 200, { ok: true });
    const picture = String(b.picture || '');
    if (!PICTURE.test(picture)) throw new HttpError(400, 'Unknown picture.');
    const kind = String(b.kind || '');
    if (!KINDS.includes(kind)) throw new HttpError(400, 'Choose what is wrong with the picture.');
    let note = typeof b.note === 'string' ? b.note.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : '';
    if (note.length > 500) throw new HttpError(400, 'The note is too long (500 characters at most).');
    const salt = process.env.REPORT_SALT || process.env.SUPABASE_URL || 'om';
    const ipHash = createHash('sha256').update(salt + '|' + clientIp(req)).digest('hex');
    const { data, error } = await anonClient().rpc('report_picture', { p_picture: picture, p_kind: kind, p_note: note || null, p_ip_hash: ipHash });
    if (error) {
      if (/rate_limited/.test(error.message || '')) throw new HttpError(429, 'Thank you, but too many reports have come from here just now. Please try again later.');
      console.error(error);
      throw new HttpError(500, 'The report could not be saved. Please try again later.');
    }
    send(res, 200, { ok: true, duplicate: data === 'duplicate' });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500 && !(e instanceof HttpError)) console.error(e);
    // 503: the site's database is not connected yet (no keys set); the page tells the visitor reporting is not open yet
    const msg = status === 503 ? 'Reporting is not switched on yet.' : e instanceof HttpError ? e.message : 'The report could not be saved. Please try again later.';
    send(res, status, { error: msg });
  }
}
