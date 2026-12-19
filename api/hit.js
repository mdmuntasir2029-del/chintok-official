// One page view on the public site, for the admin panel's Stats screen (migration 0005).
// POST { page } -> { ok: true }. Sent by app.js with navigator.sendBeacon when a visitor opens a page of the site.
//   page  the page's name: the part of the address after "#", up to the first "-" ("problems", "papers" ...)
// No cookie is set or read. The visitor is counted once a day by a hash of their address and browser, made
// with a salt that changes every day, so a visitor cannot be followed from one day to the next and the
// address itself is never stored. Bots that say so in their browser name are not counted; neither are
// visitors whose browser asks not to be tracked (the page does not send the beacon then).
import { createHash } from 'node:crypto';
import { send, readBody, clientIp, HttpError } from './_lib/http.js';
import { anonClient } from './_lib/supa.js';

const PAGE = /^[a-z]{1,24}$/;
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|headless|lighthouse|curl|wget|python|node-fetch|axios/i;

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'POST only.');
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) return send(res, 200, { ok: true });
    const origin = req.headers.origin;
    if (origin) {
      let host = '';
      try { host = new URL(origin).host; } catch { /* refused below */ }
      if (host !== req.headers.host) throw new HttpError(403, 'Only from the site itself.');
    }
    const ua = String(req.headers['user-agent'] || '');
    if (!ua || BOT.test(ua)) return send(res, 200, { ok: true });
    const b = await readBody(req, 1024);
    const page = String(b.page || '');
    if (!PAGE.test(page)) throw new HttpError(400, 'Unknown page.');
    const day = new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10);   // Bangladesh date
    const salt = process.env.REPORT_SALT || process.env.SUPABASE_URL;
    const hash = createHash('sha256').update(salt + '|visit|' + day + '|' + clientIp(req) + '|' + ua).digest('hex');
    const { error } = await anonClient().rpc('record_visit', { p_page: page, p_hash: hash });
    if (error) console.error(error);   // a lost count is not worth an error on the visitor's page
    send(res, 200, { ok: true });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (!(e instanceof HttpError)) console.error(e);
    send(res, status, { error: e instanceof HttpError ? e.message : 'Not counted.' });
  }
}
