// News posts (Milestone 2): the server's HTML cleaner and the post's fields (api/_lib/html.js).
// Whatever the editor or a hand-made request sends, only the allowlisted tags are stored.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPostHtml as clean, postDraft, postSlug } from '../../api/_lib/html.js';

const refuses = (fn, re) => assert.throws(fn, e => e.status === 400 && re.test(e.message));

test('keeps the allowed formatting and renames the near misses', () => {
  assert.equal(clean('<p>Hello <b>world</b> and <i>you</i></p>'), '<p>Hello <strong>world</strong> and <em>you</em></p>');
  assert.equal(clean('<h1>Big</h1><h4>Small</h4><blockquote><p>Quote</p></blockquote>'), '<h2>Big</h2><h3>Small</h3><blockquote><p>Quote</p></blockquote>');
  assert.equal(clean('<ul><li>a<ul><li>b</li></ul></li></ul><ol><li>c</li></ol>'), '<ul><li>a<ul><li>b</li></ul></li></ul><ol><li>c</li></ol>');
  assert.equal(clean('loose text<br>second line'), '<p>loose text<br>second line</p>');
});

test('drops scripts, styles, event handlers and other attributes', () => {
  assert.equal(clean('<script>alert(1)</script><style>p{}</style><p onclick="x()" style="color:red" class="c">ok</p>'), '<p>ok</p>');
  assert.equal(clean('<iframe src="https://example.org"></iframe><p>after</p>'), '<p>after</p>');
  assert.equal(clean('<!-- note --><p>x<span data-x="1">y</span></p>'), '<p>xy</p>');
  assert.equal(clean('<img src="https://example.org/a.png" alt="A" onerror="alert(1)" width="9">'), '<p><img src="https://example.org/a.png" alt="A"></p>');
});

test('closes what is left open and escapes stray characters', () => {
  assert.equal(clean('<p>a < b & c'), '<p>a &lt; b &amp; c</p>');
  assert.equal(clean('<ul><li>one<li>two</ul><p>after'), '<ul><li>one</li><li>two</li></ul><p>after</p>');
  assert.equal(clean('<li>orphan</li>'), '<ul><li>orphan</li></ul>');
  assert.equal(clean('<p><strong>x</p>'), '<p><strong>x</strong></p>');
  assert.equal(clean('<p></p><p> <br> </p><p>kept</p>'), '<p>kept</p>');
});

test('links: web addresses open in a new tab, pages of the site stay; anything else is refused', () => {
  assert.equal(clean('<a href="https://example.org/a?b=1&c=2">x</a>'), '<p><a href="https://example.org/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">x</a></p>');
  assert.equal(clean('<a href="#papers">papers</a> <a href="/papers/x.pdf">pdf</a>'), '<p><a href="#papers">papers</a> <a href="/papers/x.pdf">pdf</a></p>');
  refuses(() => clean('<a href="javascript:alert(1)">x</a>'), /link/i);
  refuses(() => clean('<a href="http://localhost/admin">x</a>'), /public web address/);
  refuses(() => clean('<img src="data:image/png;base64,AAAA">'), /picture/i);
});

test('words follow the site rule: plain ASCII, with curly quotes and dashes made plain', () => {
  assert.equal(clean('<p>It\u2019s \u201cdone\u201d \u2014 really\u2026</p>'), '<p>It\'s "done" - really...</p>');
  assert.equal(clean('<p>&eacute;</p>'), '<p>&amp;eacute;</p>');
  refuses(() => clean('<p>\u09ac\u09be\u0982\u09b2\u09be</p>'), /cannot show/);
  refuses(() => clean('<p>&#2476;</p>'), /cannot show/);
});

test('a post needs a title and a body; the address is a simple slug', () => {
  assert.deepEqual(postDraft({ title: '  Results  out ', body: '<p>Here.</p>', summary: 'Short.', cover: 'https://example.org/c.png', cover_alt: 'Cover' }),
    { title: 'Results out', summary: 'Short.', body: '<p>Here.</p>', cover: 'https://example.org/c.png', cover_alt: 'Cover' });
  assert.equal(postDraft({ title: 'T', body: '<p>x</p>', cover_alt: 'ignored without a cover' }).cover_alt, '');
  refuses(() => postDraft({ title: '', body: '<p>x</p>' }), /Title: required/);
  refuses(() => postDraft({ title: 'T', body: '<p> </p>' }), /write something/);
  refuses(() => postDraft({ title: 'x'.repeat(121), body: '<p>x</p>' }), /at most 120/);
  assert.equal(postSlug('results-2026'), 'results-2026');
  for (const bad of ['Results', 'a--b', '-a', 'a b', '', 'x'.repeat(81)]) refuses(() => postSlug(bad), /Address/);
});
