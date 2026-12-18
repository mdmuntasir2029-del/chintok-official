// A visitor sends a paper: one the archive lists as missing, or one it does not know about. No account needed.
//   POST /api/submit          { olympiad, year, round, category, region, gap, note, source, contact,
//                               file_name, file_size, file_type, website }
//                             -> { id, upload: { url, path } }: the browser then PUTs the file to that one-time
//                                link, into the private bucket "paper-submissions" (migration 0004)
//   POST /api/submit?r=done   { id } -> marks the file as arrived, once it is really in the bucket
// "website" is a hidden field people never fill in (bots do: they get a pretend success). The sender's address
// is kept only as a salted hash, for the limits in submit_paper(). Staff review submissions in the admin panel.
import { createHash } from 'node:crypto';
import { send, readBody, clientIp, HttpError } from './_lib/http.js';
import { anonClient, serviceClient } from './_lib/supa.js';

const TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const MAX = 25 * 1024 * 1024;
const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : '').slice(0, max);

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'POST only.');
    const origin = req.headers.origin;
    if (origin) { let host = ''; try { host = new URL(origin).host; } catch { /* refused below */ } if (host !== req.headers.host) throw new HttpError(403, 'Papers can only be sent from the site itself.'); }
    const b = await readBody(req, 8 * 1024);
    if (req.query.r === 'done') {
      const id = Number(b.id);
      if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'Unknown submission.');
      const svc = serviceClient();
      const { data: row } = await svc.from('paper_submissions').select('file_path, uploaded, created_at').eq('id', id).maybeSingle();
      if (!row || Date.now() - new Date(row.created_at).getTime() > 3 * 3600 * 1000) throw new HttpError(404, 'Unknown submission.');
      const [dir, name] = row.file_path.split('/');
      const { data: files } = await svc.storage.from('paper-submissions').list(dir, { search: name });
      if (!files || !files.some(f => f.name === name)) throw new HttpError(409, 'The file has not arrived. Please try sending it again.');
      await svc.from('paper_submissions').update({ uploaded: true }).eq('id', id);
      return send(res, 200, { ok: true });
    }
    if (typeof b.website === 'string' && b.website.trim()) return send(res, 200, { id: 0, upload: null });
    const p = {
      olympiad: ['BdMO', 'BdPhO', 'other'].includes(b.olympiad) ? b.olympiad : null,
      year: b.year === '' || b.year === undefined || b.year === null ? '' : String(b.year),
      round: clean(b.round, 60), category: clean(b.category, 60), region: clean(b.region, 80), gap: clean(b.gap, 200),
      note: clean(b.note, 1000), source: clean(b.source, 300), contact: clean(b.contact, 200),
      file_name: clean(b.file_name, 160), file_size: Number(b.file_size), file_type: String(b.file_type || ''),
    };
    if (!p.olympiad) throw new HttpError(400, 'Choose the olympiad.');
    if (p.year && !/^(19|20)[0-9]{2}$/.test(p.year)) throw new HttpError(400, 'The year should look like 2008.');
    if (!p.file_name) throw new HttpError(400, 'Choose the file to send.');
    if (!TYPES.includes(p.file_type)) throw new HttpError(400, 'Send a PDF, or a photo of the paper (JPEG or PNG).');
    if (!Number.isInteger(p.file_size) || p.file_size < 1 || p.file_size > MAX) throw new HttpError(400, 'The file can be up to 25 MB.');
    const salt = process.env.REPORT_SALT || process.env.SUPABASE_URL || 'om';
    const ipHash = createHash('sha256').update(salt + '|' + clientIp(req)).digest('hex');
    const { data: id, error } = await anonClient().rpc('submit_paper', { p, p_ip_hash: ipHash });
    if (error) {
      if (/rate_limited/.test(error.message || '')) throw new HttpError(429, 'Thank you, but several papers have come from here just now. Please try again in an hour.');
      console.error(error); throw new HttpError(500, 'The paper could not be saved. Please try again later.');
    }
    const svc = serviceClient();
    const { data: row } = await svc.from('paper_submissions').select('file_path').eq('id', id).single();
    const { data: up, error: upErr } = await svc.storage.from('paper-submissions').createSignedUploadUrl(row.file_path);
    if (upErr || !up) { console.error(upErr); throw new HttpError(500, 'The upload could not be prepared. Please try again later.'); }
    send(res, 200, { id, upload: { url: up.signedUrl, path: row.file_path } });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (!(e instanceof HttpError)) console.error(e);
    send(res, status, { error: status === 503 ? 'Sending papers is not switched on yet.' : e instanceof HttpError ? e.message : 'The paper could not be saved. Please try again later.' });
  }
}
