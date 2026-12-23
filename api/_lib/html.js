// The one place that decides what HTML a news post may hold. The admin panel's text editor makes
// simple HTML; this rebuilds it from an allowlist, so whatever is sent, only these tags and
// attributes are stored, every tag is closed, and every value is escaped. The public page cleans it
// again in the browser (site/assets/app.js, cleanPost) before showing it.
// Text follows the site's rule: plain ASCII, with curly quotes and long dashes turned plain.
import { HttpError } from './http.js';
import { url as checkUrl } from './validate.js';

const BLOCK = ['p', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote'];
const INLINE = ['strong', 'em', 'a', 'br', 'img'];
const ALLOWED = new Set([...BLOCK, ...INLINE]);
const VOID = new Set(['br', 'img']);
const RENAME = { b: 'strong', i: 'em', h1: 'h2', h4: 'h3', h5: 'h3', h6: 'h3', div: 'p' };
// dropped with everything inside them
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'svg', 'math', 'head', 'title', 'textarea', 'select', 'button', 'form']);

const PLAIN = { '‘': "'", '’': "'", '‚': "'", '‛': "'", '′': "'", '“': '"', '”': '"', '„': '"', '″': '"',
  '–': '-', '—': '-', '−': '-', '…': '...', ' ': ' ', ' ': ' ', ' ': ' ', '·': '-', '•': '-' };
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const escText = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const escAttr = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function decode(s) {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k in ENT) return ENT[k];
    if (k[0] === '#') { const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
    return m;
  });
}

/** Plain ASCII text for the post's words; the field name goes into the error. */
function asciiText(s, field) {
  s = s.replace(/[‘’‚‛′“”„″–—−…   ·•]/g, c => PLAIN[c]).replace(/[\t\r\n]+/g, ' ');
  const bad = s.match(/[^\x20-\x7e]/);
  if (bad) throw new HttpError(400, `${field}: contains a character the site cannot show ("${bad[0]}", code ${bad[0].codePointAt(0)}). Use plain letters, digits and punctuation.`);
  return s;
}

function attrs(src) {
  const out = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(src))) out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  return out;
}

/** A link in a post: a web address, a page of this site (#papers), a file on it (/papers/x.pdf) or an email address. */
const MAILTO = /^mailto:[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
function href(v) {
  v = v.trim();
  if (/^#[a-z0-9-]{1,120}$/i.test(v) || MAILTO.test(v)) return v;
  return checkUrl(v, 'A link in the post', { required: true, allowPath: true });
}

/** Cleans a post's body. Returns the safe HTML; throws HttpError for words the site cannot show
 *  or a bad link or picture address. `label` names the field in errors. `plain` (a page section's text):
 *  no pictures, and headings become paragraphs, as the section has its own heading. */
export function cleanPostHtml(input, { max = 100000, label = 'Body', plain = false } = {}) {
  if (input === undefined || input === null) input = '';
  if (typeof input !== 'string') throw new HttpError(400, `${label}: must be text.`);
  if (input.length > max * 2) throw new HttpError(400, `${label}: at most ${max} characters.`);
  let html = input.replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/<!\[CDATA\[[\s\S]*?(\]\]>|$)/g, '').replace(/<![^>]*>/g, '').replace(/<\?[^>]*>/g, '');
  const out = [], stack = [];
  let skip = null;          // inside a dropped element: its name
  let inline = false;       // text or inline tags were written outside any block: wrap them in <p>
  const openP = () => { if (!stack.length) { out.push('<p>'); stack.push('p'); inline = true; } };
  const close = name => {
    const i = stack.lastIndexOf(name);
    if (i < 0) return;
    while (stack.length > i) out.push('</' + stack.pop() + '>');
  };
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|(<)/g;
  let m;
  while ((m = re.exec(html))) {
    const [, slash, rawName, rawAttrs, text, lt] = m;
    if (text !== undefined || lt !== undefined) {
      if (skip) continue;
      const t = asciiText(decode(text ?? '<'), label);
      if (!t.trim()) { if (stack.length && !['ul', 'ol'].includes(stack[stack.length - 1])) out.push(escText(t)); continue; }
      if (['ul', 'ol'].includes(stack[stack.length - 1])) { out.push('<li>'); stack.push('li'); }
      openP();
      out.push(escText(t));
      continue;
    }
    let name = rawName.toLowerCase();
    if (skip) { if (slash && name === skip) skip = null; continue; }
    if (DROP.has(name)) { if (!slash && !/\/\s*$/.test(rawAttrs)) skip = name; continue; }
    name = RENAME[name] || name;
    if (plain && (name === 'h2' || name === 'h3')) name = 'p';
    if (plain && name === 'img') continue;
    if (!ALLOWED.has(name)) continue;      // unknown tags vanish; their text stays
    if (slash) { if (!VOID.has(name)) close(name); continue; }
    const a = attrs(rawAttrs);
    if (BLOCK.includes(name)) {
      if (name === 'li') {
        // an item belongs in a list: close up to the nearest list, or start one
        const li = Math.max(stack.lastIndexOf('ul'), stack.lastIndexOf('ol'));
        if (li < 0) { close(stack[0]); out.push('<ul>'); stack.push('ul'); } else while (stack.length > li + 1) out.push('</' + stack.pop() + '>');
      } else if (name === 'ul' || name === 'ol') {
        // a list may sit inside an item (a sub-list) or a quote; anything else is closed first
        const top = stack[stack.length - 1];
        if (top && top !== 'li' && top !== 'blockquote') while (stack.length && !['li', 'blockquote'].includes(stack[stack.length - 1])) out.push('</' + stack.pop() + '>');
      } else if (name === 'blockquote') {
        while (stack.length && stack[stack.length - 1] !== 'blockquote') out.push('</' + stack.pop() + '>');
      } else {
        // p, h2, h3: no block inside them; inside a list they become the item's text
        while (stack.length && !['blockquote', 'li'].includes(stack[stack.length - 1])) out.push('</' + stack.pop() + '>');
        if (stack[stack.length - 1] === 'li') continue;
      }
      out.push('<' + name + '>'); stack.push(name); inline = false;
      continue;
    }
    // inline tags
    if (['ul', 'ol'].includes(stack[stack.length - 1])) { out.push('<li>'); stack.push('li'); }
    if (name === 'br') { if (stack.length) out.push('<br>'); continue; }
    openP();
    if (name === 'img') {
      if (!a.src) continue;
      const src = checkUrl(a.src.trim(), 'A picture in the post', { required: true, allowPath: true });
      const alt = asciiText(a.alt || '', 'A picture description').trim().slice(0, 300);
      out.push('<img src="' + escAttr(src) + '" alt="' + escAttr(alt) + '">');
      continue;
    }
    if (name === 'a') {
      if (stack.includes('a')) close('a');
      if (!a.href) { continue; }
      const h = href(a.href);
      const ext = /^https?:/i.test(h);
      out.push('<a href="' + escAttr(h) + '"' + (ext ? ' target="_blank" rel="noopener noreferrer"' : '') + '>'); stack.push('a');
      continue;
    }
    if (stack.includes(name)) continue;   // no <strong> inside <strong>
    out.push('<' + name + '>'); stack.push(name);
  }
  while (stack.length) out.push('</' + stack.pop() + '>');
  void inline;
  let res = out.join('')
    .replace(/<(strong|em|a)( [^>]*)?><\/\1>/g, '')          // empty inline tags
    .replace(/<(p|h2|h3|li|blockquote)>(\s|<br>)*<\/\1>/g, '')  // empty blocks
    .replace(/<(ul|ol)><\/\1>/g, '')
    .trim();
  if (res.length > max) throw new HttpError(400, `${label}: at most ${max} characters of text and formatting (now ${res.length}).`);
  return res;
}

/** The visible words of cleaned HTML, for counting and summaries. */
export const textOf = html => html.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A news post's draft: { title, summary, body, cover, cover_alt }. The slug (its address) is the entry's key. */
export function postDraft(d = {}) {
  d = d && typeof d === 'object' ? d : {};
  const title = asciiText(String(d.title ?? ''), 'Title').replace(/\s+/g, ' ').trim();
  if (!title) throw new HttpError(400, 'Title: required.');
  if (title.length > 120) throw new HttpError(400, `Title: at most 120 characters (now ${title.length}).`);
  const summary = asciiText(String(d.summary ?? ''), 'Summary').replace(/\s+/g, ' ').trim();
  if (summary.length > 300) throw new HttpError(400, `Summary: at most 300 characters (now ${summary.length}).`);
  const body = cleanPostHtml(d.body);
  if (!textOf(body) && !/<img /.test(body)) throw new HttpError(400, 'Body: write something first.');
  const cover = d.cover ? checkUrl(String(d.cover), 'Cover picture', { allowPath: true }) : '';
  const cover_alt = asciiText(String(d.cover_alt ?? ''), 'Cover picture description').replace(/\s+/g, ' ').trim();
  if (cover_alt.length > 300) throw new HttpError(400, 'Cover picture description: at most 300 characters.');
  return { title, summary, body, cover, cover_alt: cover ? cover_alt : '' };
}

/** A post's address: lower-case words joined by hyphens, at most 80 characters. */
export function postSlug(v) {
  const s = String(v ?? '').trim();
  if (!SLUG.test(s) || s.length > 80) throw new HttpError(400, 'Address: lower-case letters, digits and single hyphens only, at most 80 characters (for example "results-2026").');
  return s;
}
