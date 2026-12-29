// What visitors do, as daily totals (migration 0012): record_event() and the Stats screen's "use" figures.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, addUser, as, user } from './pg.mjs';

let db, EDITOR;
before(async () => {
  db = await freshDb();
  EDITOR = await addUser(db, 'editor@example.org', 'editor');
});
const q = (sql, p) => db.query(sql, p);
const ev = (name, key, hash, staff = false) => as(db, null, () => q('select record_event($1, $2, $3, $4)', [name, key, hash, staff]));
const use = async () => (await as(db, user(EDITOR), () => q('select admin_stats() as s'))).rows[0].s.use;
const H1 = 'a'.repeat(64), H2 = 'b'.repeat(64), P1 = 'BdMO/2019/Regional/Dhaka Junior.pdf', P2 = 'BdPhO/2023/National/Cat-A.pdf';

test('anyone can record an event; nobody but the functions can read or write the totals', async () => {
  await ev('paper_opened', P1, H1);
  await ev('paper_opened', P1, H2);
  await ev('problem_to_paper', P2, H1);
  await ev('search', 'papers_none', H1);
  await ev('search', 'problems_found', H2);
  await ev('theme', 'dark', H1);
  await ev('install', '', H2);
  await assert.rejects(as(db, null, () => q('select * from site_events')));
  await assert.rejects(as(db, null, () => q(`insert into site_events (day, name, key, n) values (current_date, 'install', '', 99)`)));
});

test('unknown events and keys that do not fit are refused', async () => {
  await assert.rejects(ev('study_plan_opened', '', H1));
  await assert.rejects(ev('search', 'my phone 01711', H1));
  await assert.rejects(ev('paper_opened', 'Other/x.pdf', H1));
  await assert.rejects(ev('theme', 'blue', H1));
  await assert.rejects(ev('install', 'x', H1));
  await assert.rejects(ev('install', '', 'short'));
  await assert.rejects(ev('visit', 'd2', H1));
  await assert.rejects(ev('visit', '', H1));
});

test('staff get the figures, papers first; staff papers are kept apart', async () => {
  await ev('paper_opened', P2, H1, true);
  const u = await use();
  assert.equal(u.papers_30, 3);
  assert.equal(u.papers_7, 3);
  assert.equal(u.papers_all, 3);
  assert.equal(u.from_problem_30, 1);
  assert.equal(u.staff_papers_30, 1);
  assert.deepEqual(u.top_papers[0], [P1, 2]);
  assert.equal(u.papers_by_day.length, 30);
  assert.equal(u.papers_by_day.at(-1)[1], 3);
  assert.equal(u.papers_by_month.length, 12);
  assert.equal(u.papers_by_month.at(-1)[1], 3);
  assert.deepEqual(u.searches_30, { papers_none: 1, problems_found: 1 });
  assert.deepEqual(u.themes_30, { dark: 1 });
  assert.equal(u.installs_all, 1);
  await assert.rejects(as(db, null, () => q('select admin_stats()')));
});

test('events do not count as visits, and one visitor counts at most 300 events a day', async () => {
  const visits = async () => (await as(db, user(EDITOR), () => q('select admin_stats() as s'))).rows[0].s.visits.visitors_all;
  assert.equal(await visits(), 0);
  await as(db, null, () => q('select record_visit($1, $2)', ['papers', H1]));   // the visitor's first page view still counts the visit
  assert.equal(await visits(), 1);
  const H3 = 'c'.repeat(64);
  for (let i = 0; i < 305; i++) await ev('search', 'papers_found', H3);
  assert.equal((await use()).searches_30.papers_found, 300);
});

test('new and returning visitors: per kind for 30 days, and per month', async () => {
  await ev('visit', 'new', H1);
  await ev('visit', 'new', H2);
  await ev('visit', 'd1', 'e'.repeat(64));
  await ev('visit', 'older', 'f'.repeat(64));
  await ev('visit', 'd7', 'g'.repeat(64), true);   // staff: left out
  const u = await use();
  assert.deepEqual(u.returns_30, { new: 2, d1: 1, older: 1 });
  assert.equal(u.returns_by_month.length, 12);
  assert.deepEqual(u.returns_by_month.at(-1).slice(1), [2, 2]);
});
