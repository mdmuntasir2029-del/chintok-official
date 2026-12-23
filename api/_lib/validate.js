// Server-side validation for everything the admin panel saves. The browser checks too, but only
// this decides. Text follows the site's rule: plain ASCII, so curly quotes, long dashes and the like
// are turned into their plain forms, and anything else unusual is refused with a clear message.
import { HttpError } from './http.js';
import { cleanPostHtml } from './html.js';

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

/** The parts of the public pages an Editor can reword, and the blocks they can also show, hide or show only
 *  between two dates (Milestone 2). The keys are fixed: each matches a data-section="<key>" element in
 *  site/index.html, applied by site/assets/cms.js. Each field matches a data-sfield="<name>" element inside
 *  it (data-rich on the formatted ones); the built-in wording is the page's own, which the admin panel reads
 *  from index.html, so it is never copied here. tests/cms/sections.test.mjs checks the two agree.
 *  A field left empty keeps the built-in wording.
 *  Field kinds: a line of plain text ({max}); formatted text ({max, rich}: paragraphs, bold, italic, lists,
 *  links, cleaned by api/_lib/html.js); a link ({link}); a list of added items ({list, max, item: its fields},
 *  marked data-list: empty on the page, filled with what staff add, such as the FAQ's own questions).
 *  `fixed`: a page's own heading and text, which can be reworded but never hidden.
 *  Never here: the independence notice (About page and footer) and the FAQ's "Is this an official site?":
 *  they can be neither hidden nor reworded. Wording built from the archive's figures stays built in. */
const line = (label, max = 300) => ({ label, max });
const rich = (label, max = 3000) => ({ label, max, rich: true });
const HEAD = { heading: line('Heading', 120), lede: line('Text under the heading', 400) };
const FAQ_Q = ['Where do the papers come from?', 'What does "Secondary source" on a paper mean?', 'Are the papers changed in any way?',
  'Why are problems shown as pictures instead of text?', 'Why do some problems have no picture?', 'Why does a problem say "Position" instead of "Problem"?',
  'How were the topics tagged?', 'How accurate are the tags?', 'Some papers are missing. Can I help?'];
const faqFields = Object.fromEntries(FAQ_Q.flatMap((q, i) => [['q' + (i + 1), line(`Question ${i + 1} ("${q}")`, 200)], ['a' + (i + 1), rich(`Answer ${i + 1}`)]]));
const days = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].flatMap(n => [['day' + n, line(`Day ${n}: what`, 200)], ['time' + n, line(`Day ${n}: time`, 20)]]));
export const SECTIONS = [
  { key: 'notice', page: 'Every page', label: 'Notice bar', where: 'A short line at the top of every page, under the header, with an optional link. Visitors can close it. Off until you write it and publish it.',
    fields: { text: { label: 'Text', max: 200, required: true }, link_label: { label: 'Link text (optional)', max: 40 }, link: { label: 'Link to (optional)', link: true } }, off: true },

  { key: 'home-page', page: 'Home', label: 'Heading and introduction', where: 'The big heading at the top and the line under it.', fixed: true, fields: HEAD },
  { key: 'home-matrix', page: 'Home', label: 'What the archive holds, year by year', where: 'The grid of squares under the search box. The grid itself is drawn from the archive.',
    fields: { heading: line('Heading', 80), sub: line('Text under the heading') } },
  { key: 'home-practice', page: 'Home', label: 'Practice', where: 'The problem of the day and practice links. Its wording is built from each learner\'s own progress.' },
  { key: 'home-olys', page: 'Home', label: 'BdMO and BdPhO panels', where: 'One panel per olympiad with its topic split. Its wording is built from the archive\'s figures.' },
  { key: 'home-start', page: 'Home', label: 'Where to start', where: 'The list of ready-made starting points. The list is built from the archive\'s figures; its heading can be changed.',
    fields: { heading: line('Heading', 80) } },
  { key: 'home-about', page: 'Home', label: 'Made by a student', where: 'The last block of the home page.',
    fields: { heading: line('Heading', 80), body: rich('Text', 1500) } },

  { key: 'papers-page', page: 'Papers', label: 'Heading and introduction', where: 'The top of the Papers page.', fixed: true, fields: HEAD },
  { key: 'problems-page', page: 'Problems', label: 'Heading and introduction', where: 'The top of the Problems page.', fixed: true, fields: HEAD },
  { key: 'topics-page', page: 'Topic frequency', label: 'Heading and notes', where: 'The Topic frequency page. The text under its heading names the archive\'s figures, so it stays built in.', fixed: true,
    fields: { heading: HEAD.heading, method: line('How the pies count', 500), sub_note: line('Note above the subtopic bars', 400),
      compare_heading: line('Heading of the comparison table', 80), compare_note: line('Note above the comparison table', 400) } },
  { key: 'plan-page', page: 'Study plan', label: 'The study plan\'s wording', where: 'The 12-week study plan page. The weeks and the "Why this order" figures are built from the archive.', fixed: true,
    fields: { ...HEAD, weeks_note: line('Note under the weeks'), days_heading: line('Heading of the day-by-day table', 80), days_note: line('Note above the table'), ...days,
      split_heading: line('Heading of the practice split', 80), split_note: line('Note above the split', 200),
      split_own: line('Split: your own category', 160), split_above: line('Split: the category above', 160), split_below: line('Split: the category below', 160),
      split_tip: line('Tip under the split', 400), notebook_tip: line('Mistake notebook tip', 400), why_heading: line('Heading of "Why this order"', 80), why_note: line('Note at the end', 300) } },

  { key: 'about-page', page: 'About', label: 'Heading and introduction', where: 'The top of the About page. The independence notice under it cannot be changed or hidden.', fixed: true,
    fields: { ...HEAD, faq_link: line('Link to the FAQ (its words)', 160) } },
  { key: 'about-missing', page: 'About', label: 'What is missing', where: 'The list of papers the archive does not have. The list is built from the archive.',
    fields: { heading: line('Heading', 80), note: line('Text under the heading', 400) } },
  { key: 'about-using', page: 'About', label: 'Using the papers', where: 'Beside Contact.',
    fields: { heading: line('Heading', 80), body: rich('Text', 1500) } },
  { key: 'about-contact', page: 'About', label: 'Contact', where: 'The email address and Instagram link.',
    fields: { heading: line('Heading', 80), body: rich('Text', 1000) } },
  { key: 'about-send', page: 'About', label: 'Send us a paper', where: 'The form for sending a missing paper. The form\'s own labels stay as they are.',
    fields: { heading: line('Heading', 80), intro: line('Text under the heading', 400) } },

  { key: 'news-page', page: 'News', label: 'Heading and introduction', where: 'The top of the News page.', fixed: true, fields: HEAD },
  { key: 'faq-page', page: 'FAQ', label: 'Questions and answers', where: 'The FAQ page. Your own questions show after the built-in ones, before the last question, "Is this an official site?", which stays as it is, as do the archive\'s counts under the first answer.', fixed: true,
    fields: { ...HEAD, ...faqFields, more: { label: 'Your own questions', list: true, max: 30, item: { q: line('Question', 200), a: rich('Answer') } } } },

  { key: 'settings-page', page: 'Settings and help', label: 'Heading, notes and help', where: 'The Settings and help page, apart from the two blocks below.', fixed: true,
    fields: { ...HEAD, appearance_heading: line('Appearance: heading', 80), appearance_note: line('Appearance: note', 200),
      report_heading: line('Report a mistake: heading', 80), report_note: line('Report a mistake: note', 400), help_heading: line('Help: heading', 80), help: rich('Help') } },
  { key: 'settings-message', page: 'Settings and help', label: 'Send us a message', where: 'The message form. Its choices and buttons stay as they are.',
    fields: { heading: line('Heading', 80), intro: line('Text under the heading', 400), privacy_lead: line('Security note: first words (bold)', 80),
      privacy: line('Security note: the rest', 600), email_note: line('Words before the email address', 160) } },
  { key: 'settings-offline', page: 'Settings and help', label: 'Use it offline', where: 'The list of papers saved on the device.',
    fields: { heading: line('Heading', 80), intro: line('Text under the heading', 400) } },
];

/** One line or one formatted text, checked. A formatted field saved as plain text (one paragraph per empty
 *  line) is turned into paragraphs first. */
function fieldValue(f, value, label) {
  if (!f.rich) return plainText(value, label, { max: f.max, required: f.required });
  let v = typeof value === 'string' ? value : value == null ? '' : null;
  if (v === null) throw new HttpError(400, `${label}: must be text.`);
  if (v && !/[<>]/.test(v)) v = v.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(p => '<p>' + p.replace(/&/g, '&amp;') + '</p>').join('');
  return cleanPostHtml(v, { max: f.max, label, plain: true });
}

/** A section's draft: only its own fields. Empty means the built-in wording. Formatted fields are cleaned;
 *  a formatted field saved as plain text (one paragraph per empty line) is turned into paragraphs first. */
export function sectionDraft(key, d = {}) {
  const s = SECTIONS.find(x => x.key === key);
  if (!s) throw new HttpError(400, 'Unknown page section.');
  d = d && typeof d === 'object' ? d : {};
  const out = {};
  for (const [name, f] of Object.entries(s.fields || {})) {
    if (f.link) {
      const v = plainText(d[name], f.label, { max: 2000 });
      out[name] = !v ? '' : /^#[a-z0-9-]{1,120}$/.test(v) ? v : url(v, f.label, { allowPath: true });
    } else if (f.list) {
      const items = d[name] == null || d[name] === '' ? [] : d[name];
      if (!Array.isArray(items)) throw new HttpError(400, `${f.label}: must be a list.`);
      if (items.length > f.max) throw new HttpError(400, `${f.label}: at most ${f.max}.`);
      out[name] = items.map((it, i) => {
        it = it && typeof it === 'object' ? it : {};
        const o = {};
        for (const [k, sub] of Object.entries(f.item)) o[k] = fieldValue(sub, it[k], `${f.label}, number ${i + 1}: ${sub.label}`);
        for (const [k, sub] of Object.entries(f.item)) if (!o[k]) throw new HttpError(400, `${f.label}, number ${i + 1}: ${sub.label} is required.`);
        return o;
      });
    } else if (f.rich) {
      out[name] = fieldValue(f, d[name], f.label);
    } else out[name] = plainText(d[name], f.label, { max: f.max, required: f.required });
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
