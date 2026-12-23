// Page sections (Milestone 2): the fixed list in api/_lib/validate.js must match the blocks marked in
// site/index.html, its built-in wording must still be the page's own, and each section saves only its own fields.
// (Hiding and the show-between-dates window are decided by site_content(), tested in db.test.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SECTIONS, sectionDraft } from '../../api/_lib/validate.js';

const html = readFileSync(new URL('../../site/index.html', import.meta.url), 'utf8');
const refuses = (fn, re) => assert.throws(fn, e => e.status === 400 && re.test(e.message));
const textOf = s => s.replace(/<[^>]+>/g, '\n').replace(/[ \t]+/g, ' ').split(/\n\s*\n|\n/).map(x => x.trim()).filter(Boolean);

test('every section but the notice bar is marked exactly once in index.html, and nothing else is', () => {
  const marked = [...html.matchAll(/data-section="([a-z-]+)"/g)].map(m => m[1]);
  const keys = SECTIONS.map(s => s.key).filter(k => k !== 'notice');
  assert.deepEqual([...marked].sort(), [...keys].sort());
  assert.equal(new Set(SECTIONS.map(s => s.key)).size, SECTIONS.length);
});

test('the independence notice is never a section', () => {
  const i = html.indexOf('Independent and unofficial.');
  assert.ok(i > 0);
  for (const m of html.matchAll(/data-section="([a-z-]+)"/g)) {
    const open = html.lastIndexOf('<', m.index), tag = html.slice(open, html.indexOf('>', m.index) + 1);
    const name = /^<(\w+)/.exec(tag)[1];
    // the block's end: its matching closing tag, counting nested ones of the same name
    let depth = 0, pos = open, end = -1;
    const re = new RegExp(`<(/?)${name}\\b[^>]*>`, 'g'); re.lastIndex = open;
    for (let t; (t = re.exec(html));) { depth += t[1] ? -1 : 1; if (!depth) { end = t.index; break; } pos = t.index; }
    assert.ok(!(i > open && i < end), `${m[1]} contains the independence notice`);
  }
});

test('the built-in wording in the list is the wording on the page', () => {
  for (const s of SECTIONS.filter(x => x.text)) {
    const at = html.indexOf(`data-section="${s.key}"`);
    const block = html.slice(at, at + 3000);
    const h = /data-sfield="heading">([^<]*)</.exec(block)[1];
    assert.equal(h, s.text.heading, s.key + ' heading');
    const b = /data-sfield="body">([\s\S]*?)<\/div>/.exec(block)[1];
    assert.deepEqual(textOf(b), s.text.body.split(/\n\n/), s.key + ' body');
  }
});

test('a section keeps only its own fields, as plain text', () => {
  assert.deepEqual(sectionDraft('home-olys', { heading: 'x', script: '<b>' }), {});
  assert.deepEqual(sectionDraft('home-about', { heading: ' New \u201cheading\u201d ', body: 'One.\r\n\r\nTwo.', extra: 1 }), { heading: 'New "heading"', body: 'One.\n\nTwo.' });
  refuses(() => sectionDraft('home-about', { heading: '', body: 'x' }), /Heading: required/);
  refuses(() => sectionDraft('home-about', { heading: 'x'.repeat(81), body: 'x' }), /at most 80/);
  refuses(() => sectionDraft('home-about', { heading: 'h', body: '\u09ac\u09be' }), /cannot show/);
  refuses(() => sectionDraft('no-such-thing', {}), /Unknown page section/);
});

test('the notice bar: text, and a link to a web address or a page of the site', () => {
  assert.deepEqual(sectionDraft('notice', { text: 'Hello' }), { text: 'Hello', link_label: '', link: '' });
  assert.deepEqual(sectionDraft('notice', { text: 'Hello', link: '#news-results-2026' }), { text: 'Hello', link_label: 'Read more', link: '#news-results-2026' });
  assert.equal(sectionDraft('notice', { text: 'Hi', link: 'https://example.org/x', link_label: 'Go' }).link, 'https://example.org/x');
  refuses(() => sectionDraft('notice', { text: 'Hi', link: 'javascript:alert(1)' }), /Link to/);
  refuses(() => sectionDraft('notice', { text: 'Hi', link_label: 'Go' }), /required when the link has text/);
  refuses(() => sectionDraft('notice', { text: '' }), /Text: required/);
});
