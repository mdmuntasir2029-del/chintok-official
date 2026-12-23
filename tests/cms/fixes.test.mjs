// Corrections (Milestone 2): what a paper or problem correction may hold, how they are named, and that the
// public content leaves out what is only for the archive (why, and the proposed topic tags).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixKey, problemFix, paperFix } from '../../api/_lib/validate.js';
import { publicContent } from '../../api/content.js';

const refuses = (fn, re) => assert.throws(fn, e => e.status === 400 && re.test(e.message));
const PAPER = 'BdMO/Papers/2019/National/HigherSecondary/BdMO 2019 - HigherSecondary.pdf';

test('papers are named by their file in the archive, problems by file, category and number', () => {
  assert.equal(fixKey('paper_fix', PAPER), PAPER);
  assert.equal(fixKey('problem_fix', PAPER + '#HigherSecondary#2'), PAPER + '#HigherSecondary#2');
  assert.equal(fixKey('problem_fix', PAPER + '#C#12#2'), PAPER + '#C#12#2');
  for (const bad of ['', 'x.pdf', 'Other/x.pdf', PAPER + '#x', 'BdMO/../secret.pdf', PAPER.replace('.pdf', '.exe')]) refuses(() => fixKey('paper_fix', bad), /Choose a paper/);
  for (const bad of [PAPER, PAPER + '#Secondary', PAPER + '#Secondary#x', 'BdMO/../a.pdf#A#1']) refuses(() => fixKey('problem_fix', bad), /Choose a problem/);
});

test('a problem correction: page, picture down, topics for the archive, a note', () => {
  assert.deepEqual(problemFix({ page: '3', hide_picture: true, topics: ['Geometry/circle', 'Geometry/circle', 'Algebra'], note: 'Fixed \u2014 see page 3.', reason: 'why' }),
    { page: 3, hide_picture: true, topics: ['Geometry/circle', 'Algebra'], note: 'Fixed - see page 3.', reason: 'why' });
  refuses(() => problemFix({}), /Nothing to correct/);
  refuses(() => problemFix({ page: 0 }), /Page/);
  refuses(() => problemFix({ page: 1000 }), /Page/);
  refuses(() => problemFix({ topics: ['A', 'B', 'C', 'D', 'E'] }), /at most 4/);
  refuses(() => problemFix({ topics: ['<script>'] }), /from the list/);
  refuses(() => problemFix({ note: 'x'.repeat(301) }), /at most 300/);
});

test('a paper correction: a note and a corrected source link', () => {
  assert.deepEqual(paperFix({ note: 'Cut off at the source.', source: 'https://example.org/p' }), { note: 'Cut off at the source.', source: 'https://example.org/p', reason: '' });
  refuses(() => paperFix({}), /Nothing to correct/);
  refuses(() => paperFix({ source: 'javascript:alert(1)' }), /Where it was published/);
  refuses(() => paperFix({ source: 'http://192.168.0.1/x' }), /public web address/);
});

test('visitors get only what the page shows: no reasons, no proposed topics', () => {
  const data = { settings: {}, posts: [],
    paper_fixes: { [PAPER]: { note: 'n', source: 'https://example.org/p', reason: 'private-ish' } },
    problem_fixes: { [PAPER + '#C#1']: { page: 2, hide_picture: true, topics: ['Geometry'], note: 'n', reason: 'why' } } };
  const out = publicContent(data);
  assert.deepEqual(out.paper_fixes[PAPER], { note: 'n', source: 'https://example.org/p' });
  assert.deepEqual(out.problem_fixes[PAPER + '#C#1'], { page: 2, hide_picture: true, note: 'n' });
  assert.equal(data.problem_fixes[PAPER + '#C#1'].reason, 'why', 'the original is left as it was');
  assert.deepEqual(publicContent({ settings: {} }).problem_fixes, {});
});
