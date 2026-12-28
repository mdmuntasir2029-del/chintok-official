// The production build (deploy/strip_staging_only.mjs) leaves nothing of the staging-only study plan in the live files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { Script } from 'node:vm';
import { strip, FILES } from '../../deploy/strip_staging_only.mjs';

const root = new URL('../../', import.meta.url);

test('the live files hold no trace of the study plan', () => {
  for (const f of FILES) {
    const u = new URL(f, root);
    if (!existsSync(u)) continue;
    const out = strip(readFileSync(u, 'utf8'));
    assert.doesNotMatch(out, /study.?plan|12-week|renderPlan|PLAN_ON|v-study|id="weeks"/i, f);
    if (f.endsWith('.js')) assert.doesNotThrow(() => new Script(out, { filename: f }), f + ' still parses');
  }
});

test('every staging-only mark is closed', () => {
  assert.equal(strip('a/*staging-only*/b/*end-staging-only*/c<!--staging-only-->d<!--end-staging-only-->e'), 'ace');
  assert.throws(() => strip('a/*staging-only*/b'));
});
