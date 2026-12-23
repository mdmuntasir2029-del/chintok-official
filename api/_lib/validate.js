// Server-side validation for everything the admin panel saves. The browser checks too, but only
// this decides. Text follows the site's rule: plain ASCII, so curly quotes, long dashes and the like
// are turned into their plain forms, and anything else unusual is refused with a clear message.
import { HttpError } from './http.js';

/** Public routes a menu link may point at (the site's #views). */
export const ROUTES = ['home', 'papers', 'problems', 'topics', 'study-plan', 'about', 'faq', 'news'];
export const MENU_GROUPS = ['header', 'footer_primary', 'footer_legal'];

const PLAIN = { '‘': "'", '’': "'", '‚': "'", '‛': "'", '′': "'", '“': '"', '”': '"', '„': '"', '″': '"',
  '–': '-', '—': '-', '−': '-', '…': '...', ' ': ' ', ' ': ' ', ' ': ' ', '·': '-', '•': '-' };

/** Plain text: trimmed, ASCII only, no control characters, at most `max` characters. */
export function plainText(value, field, { max = 500, required = false, multiline = false } = {}) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw new HttpError(400, `${field}: must be text.`);
  let s = value.replace(/[‘’‚‛′“”„″–—−…   ·•]/g, c => PLAIN[c]);
  s = multiline ? s.replace(/\r\n?/g, '\n') : s.replace(/\s+/g, ' ');
  s = s.trim();
  const bad = s.match(multiline ? /[^\x20-\x7e\n]/ : /[^\x20-\x7e]/);
  if (bad) throw new HttpError(400, `${field}: contains a character the site cannot show ("${bad[0]}", code ${bad[0].codePointAt(0)}). Use plain letters, digits and punctuation.`);
  if (required && !s) throw new HttpError(400, `${field}: required.`);
  if (s.length > max) throw new HttpError(400, `${field}: at most ${max} characters (now ${s.length}).`);
  return s;
}

const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$|\[?f[cd]|.*\.(local|internal|localhost)$)/i;

/** An absolute http(s) URL, or a site path such as /papers/x.pdf when allowPath. */
export function url(value, field, { required = false, allowPath = false } = {}) {
  const s = plainText(value, field, { max: 2000, required });
  if (!s) return '';
  if (allowPath && /^\/(?!\/)[\w\-./%~]*$/.test(s)) return s;
  let u;
  try { u = new URL(s); } catch { throw new HttpError(400, `${field}: not a valid web address.`); }
  if (!/^https?:$/.test(u.protocol)) throw new HttpError(400, `${field}: must start with https:// or http://.`);
  if (PRIVATE_HOST.test(u.hostname)) throw new HttpError(400, `${field}: must be a public web address.`);
  return u.toString();
}

export function email(value, field, { required = false } = {}) {
  const s = plainText(value, field, { max: 254, required });
  if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new HttpError(400, `${field}: not a valid email address.`);
  return s.toLowerCase();
}

export function int(value, field, { min = -1e9, max = 1e9, fallback = 0 } = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${field}: a whole number from ${min} to ${max}.`);
  return n;
}

/** The review tool's results for visitors' reports (build/review/visitor_reports_status.json, made by
 *  apply_reviews.py): { items: [{ id, status }] }, status fixed or not_a_fault, at most 1000. Returns {status: [ids]}. */
export function reportStatuses(d = {}) {
  const items = d && Array.isArray(d.items) ? d.items : null;
  if (!items || !items.length) throw new HttpError(400, 'No results in the file: it should be visitor_reports_status.json from the review tool.');
  if (items.length > 1000) throw new HttpError(400, 'At most 1000 results at a time.');
  const out = { fixed: [], not_a_fault: [] }, seen = new Set();
  for (const it of items) {
    if (!it || !['fixed', 'not_a_fault'].includes(it.status)) throw new HttpError(400, 'A result has an unknown status.');
    const id = int(it.id, 'id', { min: 1, max: Number.MAX_SAFE_INTEGER, fallback: null });
    if (id === null) throw new HttpError(400, 'id: required.');
    if (seen.has(id)) throw new HttpError(400, `Report ${id} is in the file twice.`);
    seen.add(id); out[it.status].push(id);
  }
  return out;
}

export function submissionStatuses(d = {}) {
  const items = d && Array.isArray(d.items) ? d.items : null;
  if (!items || !items.length) throw new HttpError(400, 'No results in the file: it should be sent_papers_status.json from the review tool.');
  if (items.length > 500) throw new HttpError(400, 'At most 500 results at a time.');
  const out = [], seen = new Set();
  for (const it of items) {
    if (!it || !['accepted', 'duplicate', 'rejected'].includes(it.status)) throw new HttpError(400, 'A result has an unknown status.');
    const id = int(it.id, 'id', { min: 1, max: Number.MAX_SAFE_INTEGER, fallback: null });
    if (id === null) throw new HttpError(400, 'id: required.');
    if (seen.has(id)) throw new HttpError(400, `Submission ${id} is in the file twice.`);
    seen.add(id); out.push({ id, status: it.status, note: typeof it.note === 'string' ? it.note.slice(0, 1000) : '' });
  }
  return out;
}

export function bool(value) { return value === true || value === 'true' || value === 1; }

export function isoTime(value, field, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new HttpError(400, `${field}: required.`);
    return null;
  }
  const t = new Date(value);
  if (Number.isNaN(t.getTime())) throw new HttpError(400, `${field}: not a valid date and time.`);
  return t.toISOString();
}

/** Global site settings and SEO (PRD 3.3). Scripts are checked here; the database lets only Super Admins set them. */
export function siteSettings(d = {}) {
  const title_template = plainText(d.title_template, 'Site title template', { max: 80, required: true });
  if (!title_template.includes('%s')) throw new HttpError(400, 'Site title template: must contain %s where the page name goes, for example "%s - Olympiad Paper Archive".');
  const social = Array.isArray(d.social) ? d.social : [];
  if (social.length > 8) throw new HttpError(400, 'Social profiles: at most 8.');
  const out = {
    site_name: plainText(d.site_name, 'Site name', { max: 60, required: true }),
    title_template,
    meta_description: plainText(d.meta_description, 'Default meta description', { max: 160, required: true }),
    og_image: url(d.og_image, 'Share image', { allowPath: true }),
    og_image_alt: plainText(d.og_image_alt, 'Share image description', { max: 200 }),
    favicon: url(d.favicon, 'Favicon', { allowPath: true }),
    contact_email: email(d.contact_email, 'Contact email'),
    social: social.map((s, i) => ({ label: plainText(s?.label, `Social profile ${i + 1} name`, { max: 40, required: true }), url: url(s?.url, `Social profile ${i + 1} address`, { required: true }) })),
  };
  if (out.og_image && !out.og_image_alt) throw new HttpError(400, 'Share image description: required when a share image is set (it is read aloud by screen readers).');
  if (d.scripts !== undefined && d.scripts !== null) {
    const sc = d.scripts;
    const head = typeof sc.head === 'string' ? sc.head.replace(/\r\n?/g, '\n').trim() : '';
    const body_end = typeof sc.body_end === 'string' ? sc.body_end.replace(/\r\n?/g, '\n').trim() : '';
    for (const [k, v] of [['Header scripts', head], ['Footer scripts', body_end]]) {
      if (v.length > 5000) throw new HttpError(400, `${k}: at most 5,000 characters.`);
      if (/<\/head|<\/body|<\/html/i.test(v)) throw new HttpError(400, `${k}: must not close the page's head, body or html.`);
    }
    out.scripts = { head, body_end };
  }
  return out;
}

export function adminSettings(d = {}) {
  return { idle_minutes: int(d.idle_minutes, 'Sign out after idle minutes', { min: 5, max: 240, fallback: 30 }) };
}

/** A picture about to be uploaded to the media library (migration 0008): its name, type, size, pixel size and
 *  description. Returns { name, safe, mime, size, width, height, alt }; safe is the name used in the bucket. */
export const MEDIA_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
export function mediaFile(d = {}) {
  const raw = typeof d.name === 'string' ? d.name : '';
  // file names come from people's computers: keep them readable, never refuse them for an unusual letter
  const name = raw.replace(/[^\x20-\x7e]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 160) || 'picture';
  const mime = String(d.mime || '');
  if (!MEDIA_TYPES[mime]) throw new HttpError(400, 'Upload a PNG, JPEG, WebP or GIF picture.');
  const size = Number(d.size);
  if (!Number.isInteger(size) || size < 1 || size > 5 * 1024 * 1024) throw new HttpError(400, 'A picture can be up to 5 MB.');
  let base = name.replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-._]+|[-._]+$/g, '').slice(0, 100) || 'picture';
  return { name, safe: base + '.' + MEDIA_TYPES[mime], mime, size,
    width: d.width ? int(d.width, 'Width', { min: 1, max: 20000 }) : null, height: d.height ? int(d.height, 'Height', { min: 1, max: 20000 }) : null,
    alt: plainText(d.alt, 'Description', { max: 300 }) };
}

/** One navigation or footer link (PRD 3.3). */
export function menuItem(d = {}) {
  const group = d.group;
  if (!MENU_GROUPS.includes(group)) throw new HttpError(400, 'Menu: choose Header, Footer primary or Footer legal.');
  const label = plainText(d.label, 'Link label', { max: 40, required: true });
  const t = d.target || {};
  let target;
  if (t.type === 'internal') {
    const route = plainText(t.route, 'Page', { max: 120, required: true }).toLowerCase();
    const base = route.startsWith('study-plan') ? 'study-plan' : route.split('-')[0];
    if (!ROUTES.includes(base) || !/^[a-z0-9-]+$/.test(route)) throw new HttpError(400, `Page: "${route}" is not a page on this site. Choose one of: ${ROUTES.join(', ')}.`);
    target = { type: 'internal', route };
  } else if (t.type === 'external') {
    target = { type: 'external', url: url(t.url, 'Web address', { required: true, allowPath: true }) };
  } else throw new HttpError(400, 'Link target: choose a page on this site or a web address.');
  return { group, label, target, new_tab: bool(d.new_tab) };
}

/** Check that external links answer. Returns [{url, ok, status, note}]. Refuses private addresses. */
export async function checkLinks(urls, { timeoutMs = 6000 } = {}) {
  const uniq = Array.from(new Set(urls)).slice(0, 40);
  return Promise.all(uniq.map(async u => {
    if (u.startsWith('/')) return { url: u, ok: true, status: 0, note: 'site path' };
    try { url(u, 'Link', { required: true }); } catch (e) { return { url: u, ok: false, status: 0, note: e.message }; }
    const attempt = async method => {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), timeoutMs);
      try { return await fetch(u, { method, redirect: 'follow', signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (link check)' } }); }
      finally { clearTimeout(timer); }
    };
    try {
      let r = await attempt('HEAD');
      if (r.status === 405 || r.status === 403 || r.status === 501) r = await attempt('GET');
      if (r.status < 400) return { url: u, ok: true, status: r.status };
      // some sites refuse automated checks; that is not proof the link is broken
      if ([401, 403, 429].includes(r.status)) return { url: u, ok: true, status: r.status, note: 'the site refused an automated check; open it yourself to be sure' };
      return { url: u, ok: false, status: r.status, note: `the page answered ${r.status}` };
    } catch (e) {
      return { url: u, ok: false, status: 0, note: e.name === 'AbortError' ? 'no answer within 6 seconds' : 'the address could not be reached' };
    }
  }));
}

/** The page sections an Editor can show, hide or show only between two dates (Milestone 2). The keys are fixed:
 *  each matches a data-section="<key>" block in site/index.html, applied by site/assets/cms.js. A few have
 *  wording that can be changed (`fields`); `text` is the built-in wording, shown in the admin panel as the
 *  starting point (tests/cms/sections.test.mjs checks it still matches index.html). The independence notice
 *  is deliberately not on this list: it can never be hidden. */
export const SECTIONS = [
  { key: 'notice', page: 'Every page', label: 'Notice bar', where: 'A short line at the top of every page, under the header, with an optional link. Visitors can close it. Off until you write it and publish it.',
    fields: { text: { label: 'Text', max: 200, required: true }, link_label: { label: 'Link text (optional)', max: 40 }, link: { label: 'Link to (optional)', link: true } }, off: true },
  { key: 'home-matrix', page: 'Home', label: 'What the archive holds, year by year', where: 'The grid of squares under the search box.' },
  { key: 'home-practice', page: 'Home', label: 'Practice', where: 'The problem of the day and practice links, shown to signed-in learners.' },
  { key: 'home-olys', page: 'Home', label: 'BdMO and BdPhO panels', where: 'One panel per olympiad with its topic split.' },
  { key: 'home-start', page: 'Home', label: 'Where to start', where: 'The list of ready-made starting points.' },
  { key: 'home-about', page: 'Home', label: 'Made by a student', where: 'The last block of the home page.',
    fields: { heading: { label: 'Heading', max: 80, required: true }, body: { label: 'Text', max: 800, required: true, multiline: true } },
    text: { heading: 'Made by a student, free for everyone.', body: 'This archive was collected and tagged by a student preparing for BdMO and BdPhO. It is free to use, and it is being offered at no cost to the BdMO organising committee.' } },
  { key: 'about-missing', page: 'About', label: 'What is missing', where: 'The list of papers the archive does not have.' },
  { key: 'about-using', page: 'About', label: 'Using the papers', where: 'Beside Contact.',
    fields: { heading: { label: 'Heading', max: 80, required: true }, body: { label: 'Text', max: 800, required: true, multiline: true } },
    text: { heading: 'Using the papers', body: 'The papers remain the work of their setters and organisers. The official sites stay the first place to find them.\n\nTopic shares describe past tagged papers, not future exams. The original paper is always the authority.' } },
  { key: 'about-contact', page: 'About', label: 'Contact', where: 'The email address and Instagram link.' },
  { key: 'about-send', page: 'About', label: 'Send us a paper', where: 'The form for sending a missing paper.' },
  { key: 'settings-message', page: 'Settings and help', label: 'Send us a message', where: 'The message form.' },
  { key: 'settings-offline', page: 'Settings and help', label: 'Use it offline', where: 'The list of papers saved on the device.' },
];

/** A section's draft: only its own fields, or {} for a section that can only be shown or hidden. */
export function sectionDraft(key, d = {}) {
  const s = SECTIONS.find(x => x.key === key);
  if (!s) throw new HttpError(400, 'Unknown page section.');
  d = d && typeof d === 'object' ? d : {};
  const out = {};
  for (const [name, f] of Object.entries(s.fields || {})) {
    if (f.link) {
      const v = plainText(d[name], f.label, { max: 2000 });
      out[name] = !v ? '' : /^#[a-z0-9-]{1,120}$/.test(v) ? v : url(v, f.label, { allowPath: true });
    } else out[name] = plainText(d[name], f.label, { max: f.max, required: f.required, multiline: f.multiline });
  }
  if (out.link_label && !out.link) throw new HttpError(400, 'Link to: required when the link has text.');
  if (out.link && !out.link_label) out.link_label = 'Read more';
  return out;
}

/** Corrections laid over the build data (Milestone 2). The archive is never changed: a correction is kept here,
 *  shown on the site where it changes no figure, and exported as a CSV for the archive's builder.
 *  A paper is named by its file path in the archive; a problem by its public key: path#category#number
 *  (#n added for the few rows that share all three). */
const PAPER_PATH = /^(BdMO|BdPhO)\/[A-Za-z0-9 '+\-./_]{1,260}\.pdf$/;
const PROBLEM_KEY = /^((BdMO|BdPhO)\/[A-Za-z0-9 '+\-./_]{1,260}\.pdf)#([A-Za-z]{1,20})#(\d{1,3})(#\d{1,2})?$/;
const TOPIC_TAG = /^[A-Za-z]{2,30}(\/[a-z_]{2,40})?$/;
export function fixKey(kind, key) {
  const k = typeof key === 'string' ? key : '';
  if (kind === 'paper_fix' ? !PAPER_PATH.test(k) || k.includes('..') : !PROBLEM_KEY.test(k) || k.includes('..'))
    throw new HttpError(400, kind === 'paper_fix' ? 'Choose a paper from the list.' : 'Choose a problem from the list.');
  return k;
}
/** A problem's correction: the page it is on, taking its picture down, the right topic tags (kept for the
 *  archive, not shown: the site's topic figures stay the archive's own), and a note shown under the problem. */
export function problemFix(d = {}) {
  d = d && typeof d === 'object' ? d : {};
  const page = d.page === '' || d.page === null || d.page === undefined ? null : int(d.page, 'Page', { min: 1, max: 999 });
  const topics = Array.isArray(d.topics) ? d.topics : [];
  if (topics.length > 4) throw new HttpError(400, 'Topics: at most 4.');
  for (const t of topics) if (typeof t !== 'string' || !TOPIC_TAG.test(t)) throw new HttpError(400, 'Topics: choose them from the list.');
  const out = { page, hide_picture: bool(d.hide_picture), topics: Array.from(new Set(topics)),
    note: plainText(d.note, 'Note', { max: 300 }), reason: plainText(d.reason, 'Why (for the archive)', { max: 500, multiline: true }) };
  if (!out.page && !out.hide_picture && !out.topics.length && !out.note) throw new HttpError(400, 'Nothing to correct yet: change the page, take the picture down, choose topics or write a note.');
  return out;
}
/** A paper's correction: a note shown with the paper, and a corrected link to where it was first published. */
export function paperFix(d = {}) {
  d = d && typeof d === 'object' ? d : {};
  const out = { note: plainText(d.note, 'Note', { max: 300 }), source: url(d.source, 'Where it was published', {}),
    reason: plainText(d.reason, 'Why (for the archive)', { max: 500, multiline: true }) };
  if (!out.note && !out.source) throw new HttpError(400, 'Nothing to correct yet: write a note or a corrected link.');
  return out;
}
