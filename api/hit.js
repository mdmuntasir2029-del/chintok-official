// One page view, or one thing a visitor did, on the public site, for the admin panel's Stats screen (migrations 0005, 0012).
// POST { page } or { event, key } -> { ok: true }. Sent by app.js (and list.html) with navigator.sendBeacon.
//   page   the page's name: the part of the address after "#", up to the first "-" ("problems", "papers" ...)
//   event  paper_opened or problem_to_paper (key: the paper's file path), search (key: papers_found, papers_none,
//          problems_found or problems_none; the search words are never sent), theme (key: light or dark), install,
//          visit (a browser's first visit of the day: new, or d1, d7, d30, older for how long since its last visit;
//          the browser keeps only that date, and nothing that identifies it is sent).
//          Kept only as daily totals (record_event(), migration 0012).
// No cookie is set or read. The visitor is counted once a day by a hash of their address and browser, made
// with a salt that changes every day, so a visitor cannot be followed from one day to the next and the
// address itself is never stored. Bots that say so in their browser name are not counted; neither are
// visitors whose browser asks not to be tracked (the page does not send the beacon then).
// Staff are counted apart (migration 0009): a view is staff when the browser holds the admin panel's session
// cookies, or the session of a staff member's own learner account. The cookies are only read, never set; this
// is a label for the figures, not a security check (faking it only moves one's own visits to the staff column).
import { createHash } from 'node:crypto';
import { send, readBody, clientIp, parseCookies, HttpError } from './_lib/http.js';
import { anonClient } from './_lib/supa.js';
import { jwtPayload } from './_lib/session.js';

export function isStaff(req) {
  const c = parseCookies(req);
  if (c.om_at || c.om_rt || c.om_staff === '1') return true;   // signed in to the admin panel (the cookies go at sign-out)
  return !!(c.ol_at && jwtPayload(c.ol_at)?.app_metadata?.staff_of);   // a staff member's own learner account
}

const PAGE = /^[a-z]{1,24}$/;
const PAPER = /^(BdMO|BdPhO)\/[A-Za-z0-9 '+._/-]{1,220}\.pdf$/;
// each event and the keys it may carry (record_event() checks the same)
export const EVENTS = {
  paper_opened: k => PAPER.test(k),
  problem_to_paper: k => PAPER.test(k),
  search: k => ['papers_found', 'papers_none', 'problems_found', 'problems_none'].includes(k),
  theme: k => k === 'light' || k === 'dark',
  install: k => k === '',
  visit: k => ['new', 'd1', 'd7', 'd30', 'older'].includes(k),
};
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
    const event = b.event === undefined ? null : String(b.event), key = String(b.key || '');
    const page = String(b.page || '');
    if (event !== null) { if (!Object.hasOwn(EVENTS, event) || !EVENTS[event](key)) throw new HttpError(400, 'Unknown event.'); }
    else if (!PAGE.test(page)) throw new HttpError(400, 'Unknown page.');
    const day = new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10);   // Bangladesh date
    const salt = process.env.REPORT_SALT || process.env.SUPABASE_URL;
    const hash = createHash('sha256').update(salt + '|visit|' + day + '|' + clientIp(req) + '|' + ua).digest('hex');
    const db = anonClient(), staff = isStaff(req);
    if (event !== null) {
      const { error } = await db.rpc('record_event', { p_name: event, p_key: key, p_hash: hash, p_staff: staff });
      // before migration 0012 is run there is no record_event(): the event is simply not counted
      if (error && !/record_event|schema cache|function/i.test(error.message || '')) console.error(error);
      return send(res, 200, { ok: true });
    }
    let { error } = await db.rpc('record_visit', { p_page: page, p_hash: hash, p_staff: staff });
    // before migration 0009 is run the function has no p_staff: count a visitor's view the old way, and leave
    // staff out as before, so they never mix into the visitors' figures
    if (error && /record_visit|schema cache|function/i.test(error.message || '')) ({ error } = staff ? { error: null } : await db.rpc('record_visit', { p_page: page, p_hash: hash }));
    if (error) console.error(error);   // a lost count is not worth an error on the visitor's page
    send(res, 200, { ok: true });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (!(e instanceof HttpError)) console.error(e);
    send(res, status, { error: e instanceof HttpError ? e.message : 'Not counted.' });
  }
}
