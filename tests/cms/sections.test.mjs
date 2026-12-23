// Page sections (Milestone 2): the fixed list in api/_lib/validate.js must match the blocks and fields marked in
// site/index.html, the page's own wording must pass the same checks an Editor's does, and the independence
// notice is never hideable or rewordable. (Hiding and the show-between-dates window are decided by
// site_content(), tested in db.test.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SECTIONS, sectionDraft } from '../../api/_lib/validate.js';

const html = readFileSync(new URL('../../site/index.html', import.meta.url), 'utf8');
const refuses = (fn, re) => assert.throws(fn, e => e.status === 400 && re.test(e.message));

// A small walk over the page's tags: each element with its attributes, its parents and where its content runs.
// Scripts and comments are blanked first (same length, so the offsets hold).
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
function elements(src) {
  const page = src.replace(/<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>/gi, m => ' '.repeat(m.length));
  const out = [], stack = [];
  for (const m of page.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g)) {
    const name = m[2].toLowerCase();
    if (m[1]) {
      const i = stack.map(e => e.name).lastIndexOf(name);
      assert.ok(i >= 0, `stray </${name}> at ${m.index}`);
      while (stack.length > i) { const e = stack.pop(); e.end = m.index; }
      continue;
    }
    const attrs = {};
    for (const a of m[3].matchAll(/([a-zA-Z-]+)(?:="([^"]*)")?/g)) attrs[a[1]] = a[2] ?? '';
    const el = { name, attrs, start: m.index + m[0].length, parents: stack.slice() };
    out.push(el);
    if (!VOID.has(name) && !/\/$/.test(m[3])) stack.push(el);
  }
  return out;
}
const ELS = elements(html);
const sectionOf = el => [...el.parents].reverse().find(p => 'data-section' in p.attrs);
const textOf = s => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
// the page's own wording, field by field
const BUILTIN = {};
for (const el of ELS.filter(e => 'data-sfield' in e.attrs)) {
  const sec = sectionOf(el), inner = html.slice(el.start, el.end);
  assert.ok(sec, `data-sfield="${el.attrs['data-sfield']}" is outside any section`);
  const w = BUILTIN[sec.attrs['data-section']] ??= {};
  assert.ok(!(el.attrs['data-sfield'] in w), `${sec.attrs['data-section']}.${el.attrs['data-sfield']} is marked twice`);
  w[el.attrs['data-sfield']] = { rich: 'data-rich' in el.attrs, list: 'data-list' in el.attrs, value: 'data-rich' in el.attrs ? inner : textOf(inner), el };
}

test('every section but the notice bar is marked exactly once in index.html, and nothing else is', () => {
  const marked = ELS.filter(e => 'data-section' in e.attrs).map(e => e.attrs['data-section']);
  const keys = SECTIONS.map(s => s.key).filter(k => k !== 'notice');
  assert.deepEqual([...marked].sort(), [...keys].sort());
  assert.equal(new Set(SECTIONS.map(s => s.key)).size, SECTIONS.length);
});

test('every field in the list is marked on the page, as plain or formatted text, and nothing else is', () => {
  for (const s of SECTIONS.filter(x => x.key !== 'notice')) {
    const page = BUILTIN[s.key] || {}, want = s.fields || {};
    assert.deepEqual(Object.keys(page).sort(), Object.keys(want).sort(), s.key + ': fields');
    for (const [k, f] of Object.entries(want)) {
      assert.equal(page[k].rich, !!f.rich, `${s.key}.${k}: data-rich`);
      assert.equal(page[k].list, !!f.list, `${s.key}.${k}: data-list`);
      if (f.list) assert.equal(html.slice(page[k].el.start, page[k].el.end).trim(), '', `${s.key}.${k}: a list starts empty on the page`);
    }
  }
});

test('the page\'s own wording passes the checks an Editor\'s wording goes through', () => {
  for (const s of SECTIONS.filter(x => x.fields && x.key !== 'notice')) {
    const d = Object.fromEntries(Object.entries(BUILTIN[s.key]).map(([k, v]) => [k, v.value]));
    const out = sectionDraft(s.key, d);
    for (const [k, v] of Object.entries(BUILTIN[s.key])) {
      if (v.list) assert.deepEqual(out[k], [], `${s.key}.${k}`);
      else if (v.rich) assert.equal(textOf(out[k]), textOf(v.value), `${s.key}.${k}`);
      else assert.equal(out[k], v.value, `${s.key}.${k}`);
    }
  }
});

test('no field holds an element the site code fills (one with an id)', () => {
  for (const [k, w] of Object.entries(BUILTIN)) for (const [n, v] of Object.entries(w)) {
    assert.ok(!/\sid="/.test(html.slice(v.el.start, v.el.end)), `${k}.${n} contains an element with an id`);
  }
});

test('the independence notice and "Is this an official site?" can be neither hidden nor reworded', () => {
  const fixed = new Set(SECTIONS.filter(s => s.fixed).map(s => s.key));
  for (const words of ['Independent and unofficial.', 'Is this an official site?', 'Independent archive, not an official site.']) {
    const at = html.indexOf(words);
    assert.ok(at > 0, words);
    for (const e of ELS.filter(x => x.start <= at && at < x.end)) {
      assert.ok(!('data-sfield' in e.attrs), `"${words}" is inside a field`);
      if ('data-section' in e.attrs) assert.ok(fixed.has(e.attrs['data-section']), `"${words}" is inside the hideable section ${e.attrs['data-section']}`);
    }
  }
});

test('a section keeps only its own fields; empty fields keep the built-in wording', () => {
  assert.deepEqual(sectionDraft('home-olys', { heading: 'x', script: '<b>' }), {});
  assert.deepEqual(sectionDraft('home-about', {}), { heading: '', body: '' });
  assert.deepEqual(sectionDraft('home-about', { heading: ' New \u201cheading\u201d ', body: 'One.\r\n\r\nTwo & three.', extra: 1 }), { heading: 'New "heading"', body: '<p>One.</p><p>Two &amp; three.</p>' });
  refuses(() => sectionDraft('home-about', { heading: 'x'.repeat(81) }), /Heading: at most 80/);
  refuses(() => sectionDraft('home-about', { heading: '\u09ac\u09be' }), /cannot show/);
  refuses(() => sectionDraft('no-such-thing', {}), /Unknown page section/);
});

test('formatted text: paragraphs, lists and links (email too); no pictures, headings or scripts', () => {
  const body = v => sectionDraft('about-contact', { body: v }).body;
  assert.equal(body('<h2>Hi</h2><p>Write to <a href="mailto:a.b@example.org">us</a>.</p><img src="https://x.org/a.png"><script>alert(1)</script>'),
    '<p>Hi</p><p>Write to <a href="mailto:a.b@example.org">us</a>.</p>');
  assert.equal(body('<ul><li><b>One</b></li></ul>'), '<ul><li><strong>One</strong></li></ul>');
  assert.equal(body('<a href="https://example.org">x</a>'), '<p><a href="https://example.org/" target="_blank" rel="noopener noreferrer">x</a></p>');
  refuses(() => body('<a href="javascript:alert(1)">x</a>'), /link/i);
  refuses(() => body('<a href="mailto:not an address">x</a>'), /link/i);
  refuses(() => body('<p>' + 'x'.repeat(1001) + '</p>'), /Text: at most 1000/);
  refuses(() => body('\u09ac\u09be'), /Text: contains a character/);
});

test('the notice bar: text, and a link to a web address or a page of the site', () => {
  assert.deepEqual(sectionDraft('notice', { text: 'Hello' }), { text: 'Hello', link_label: '', link: '' });
  assert.deepEqual(sectionDraft('notice', { text: 'Hello', link: '#news-results-2026' }), { text: 'Hello', link_label: 'Read more', link: '#news-results-2026' });
  assert.equal(sectionDraft('notice', { text: 'Hi', link: 'https://example.org/x', link_label: 'Go' }).link, 'https://example.org/x');
  refuses(() => sectionDraft('notice', { text: 'Hi', link: 'javascript:alert(1)' }), /Link to/);
  refuses(() => sectionDraft('notice', { text: 'Hi', link_label: 'Go' }), /required when the link has text/);
  refuses(() => sectionDraft('notice', { text: '' }), /Text: required/);
});

test('the FAQ\'s own questions: a list of questions with formatted answers, before "Is this an official site?"', () => {
  const more = v => sectionDraft('faq-page', { more: v }).more;
  assert.deepEqual(more(undefined), []);
  assert.deepEqual(more([{ q: ' Can I print a paper? ', a: 'Yes.\n\nAny of them.', x: 1 }]), [{ q: 'Can I print a paper?', a: '<p>Yes.</p><p>Any of them.</p>' }]);
  assert.deepEqual(more([{ q: 'Q', a: '<p>See <a href="#papers">Papers</a></p><script>x</script>' }]), [{ q: 'Q', a: '<p>See <a href="#papers">Papers</a></p>' }]);
  refuses(() => more([{ q: 'Q', a: '' }]), /number 1: Answer is required/);
  refuses(() => more([{ q: '', a: 'A' }]), /number 1: Question is required/);
  refuses(() => more([{ q: 'x'.repeat(201), a: 'A' }]), /Question: at most 200/);
  refuses(() => more('nope'), /must be a list/);
  refuses(() => more(Array.from({ length: 31 }, () => ({ q: 'Q', a: 'A' }))), /at most 30/);
  const at = html.indexOf('data-sfield="more"'), official = html.indexOf('Is this an official site?');
  assert.ok(at > 0 && at < official, 'the list sits before the last question');
});
