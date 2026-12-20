// Visit counts and the Stats screen's figures (migration 0005), run against real Postgres.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, addUser, addLearner, as, user, learner } from './pg.mjs';

let db, EDITOR, L1, L2;
before(async () => {
  db = await freshDb();
  EDITOR = await addUser(db, 'editor@example.org', 'editor');
  L1 = await addLearner(db, 'student1@example.org');
  L2 = await addLearner(db, 'student2@example.org');
  // L2 signed up but never typed the emailed code
  await db.query(`update auth.users set raw_app_meta_data = '{"kind":"learner","verified":false}' where id = $1`, [L2]);
  await db.query(`insert into learner_data (user_id, data) values ($1, '{}')`, [L1]);
  // the editor's own learner account (migration 0006): it is a learner, but not counted as one
  const S1 = await addLearner(db, 'staff-editor@learner.chintok.invalid');
  await db.query(`update auth.users set raw_app_meta_data = jsonb_build_object('kind', 'learner', 'verified', true, 'staff_of', $2::text) where id = $1`, [S1, EDITOR]);
  await db.query(`insert into learner_data (user_id, data) values ($1, '{}')`, [S1]);
});
const q = (sql, p) => db.query(sql, p);
const H1 = 'a'.repeat(64), H2 = 'b'.repeat(64);

test('anyone can record a visit; nobody but the function can read or write the counts', async () => {
  await as(db, null, () => q('select record_visit($1, $2)', ['home', H1]));
  await as(db, null, () => q('select record_visit($1, $2)', ['problems', H1]));
  await as(db, null, () => q('select record_visit($1, $2)', ['problems', H2]));
  await assert.rejects(as(db, null, () => q('select * from site_visits')));
  await assert.rejects(as(db, null, () => q(`insert into site_visits (day, page, views) values (current_date, 'home', 99)`)));
  await assert.rejects(as(db, learner(L1), () => q('select * from visit_uniques')));
  await assert.rejects(as(db, null, () => q('select record_visit($1, $2)', ['Home; drop', H1])));
  await assert.rejects(as(db, null, () => q('select record_visit($1, $2)', ['home', 'short'])));
});

test('staff get the figures (their own learner accounts left out); learners and visitors do not', async () => {
  const r = await as(db, user(EDITOR), () => q('select admin_stats() as s'));
  const s = r.rows[0].s;
  assert.equal(s.learners.total, 1);
  assert.equal(s.learners.pending, 1);
  assert.equal(s.learners.active_7, 1);
  assert.equal(s.learners.by_day.length, 30);
  assert.equal(s.visits.views_7, 3);
  assert.equal(s.visits.visitors_7, 2);
  assert.deepEqual(s.visits.pages[0], ['problems', 2]);
  assert.equal(s.staff.editor, 1);
  await assert.rejects(as(db, learner(L1), () => q('select admin_stats()')));
  await assert.rejects(as(db, null, () => q('select admin_stats()')));
});

test('one visitor counts at most 500 views a day', async () => {
  const before = (await q(`select coalesce(sum(views), 0)::int as n from site_visits`)).rows[0].n;
  const H3 = 'c'.repeat(64);
  for (let i = 0; i < 505; i++) await q('select record_visit($1, $2)', ['papers', H3]);
  const after = (await q(`select coalesce(sum(views), 0)::int as n from site_visits`)).rows[0].n;
  assert.equal(after - before, 500);
});
