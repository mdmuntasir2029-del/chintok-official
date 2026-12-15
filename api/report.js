// A visitor's "Report a mistake" (the button under every problem on the public site): the picture is wrong,
// or the problem's topic tags are wrong.
// POST { picture, problem, kind, note, topics, website } -> { ok: true }.
//   picture  the picture's file name, for a problem that has one
//   problem  the problem as the public site names it, "<paper file>#<category>#P<number>" (or "#pos<number>")
//   topics   for kind "wrong_topic" only: the topics the visitor thinks it should have (optional)
// "website" is a hidden field people never fill in: when a bot fills it, the request is answered as if it worked
// and nothing is stored. The sender's address is kept only as a salted hash, for the rate limits in
// report_problem() (migrations 0002 and 0003).
import { createHash } from 'node:crypto';
import { send, readBody, clientIp, HttpError } from './_lib/http.js';
import { anonClient } from './_lib/supa.js';

const PICTURE_KINDS = ['cut_off', 'wrong_problem', 'shows_answer', 'hard_to_read'];
const KINDS = [...PICTURE_KINDS, 'wrong_topic', 'other'];
const PICTURE = /^[A-Za-z0-9_-]{1,160}\.webp$/;
const PROBLEM = /^(BdMO|BdPhO)\/[A-Za-z0-9 '+._/-]{1,200}\.pdf#[A-Za-z]{1,20}#(P|pos)[0-9]{1,3}$/;
const TOPIC = /^[A-Za-z]{2,40}(\/[a-z_]{2,40})?$/;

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
    const picture = b.picture ? String(b.picture) : null;
    if (picture !== null && !PICTURE.test(picture)) throw new HttpError(400, 'Unknown picture.');
    const problem = b.problem ? String(b.problem) : null;
    if (problem !== null && !PROBLEM.test(problem)) throw new HttpError(400, 'Unknown problem.');
    if (!picture && !problem) throw new HttpError(400, 'Unknown problem.');
    const kind = String(b.kind || '');
    if (!KINDS.includes(kind)) throw new HttpError(400, 'Choose what is wrong.');
    if (PICTURE_KINDS.includes(kind) && !picture) throw new HttpError(400, 'This problem has no picture.');
    if (kind === 'wrong_topic' && !problem) throw new HttpError(400, 'Unknown problem.');
    let topics = null;
    if (kind === 'wrong_topic' && b.topics !== undefined && b.topics !== null) {
      if (!Array.isArray(b.topics) || b.topics.length > 8 || !b.topics.every(t => typeof t === 'string' && TOPIC.test(t)))
        throw new HttpError(400, 'Unknown topics.');
      topics = b.topics.length ? [...new Set(b.topics)] : null;
    }
    let note = typeof b.note === 'string' ? b.note.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : '';
    if (note.length > 500) throw new HttpError(400, 'The note is too long (500 characters at most).');
    const salt = process.env.REPORT_SALT || process.env.SUPABASE_URL || 'om';
    const ipHash = createHash('sha256').update(salt + '|' + clientIp(req)).digest('hex');
    const { data, error } = await anonClient().rpc('report_problem', { p_picture: picture, p_problem: problem, p_kind: kind, p_note: note || null, p_topics: topics, p_ip_hash: ipHash });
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
