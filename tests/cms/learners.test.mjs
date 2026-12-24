// Learner accounts, shared sets and paper submissions (migration 0004), run against real Postgres.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, addUser, addLearner, as, user, learner } from './pg.mjs';

let db, L1, L2, EDITOR;
before(async () => {
  db = await freshDb();
  EDITOR = await addUser(db, 'editor@example.org', 'editor');
  L1 = await addLearner(db, 'student1@example.org');
  L2 = await addLearner(db, 'student2@example.org');
});
const q = (sql, p) => db.query(sql, p);
const HASH = 'a'.repeat(64);

test('a learner gets no staff profile and is not staff', async () => {
  const r = await q('select count(*)::int as n from profiles where id = $1', [L1]);
  assert.equal(r.rows[0].n, 0);
  const s = await as(db, learner(L1), () => q('select public.staff_ok() as ok, public.is_learner() as l'));
  assert.deepEqual(s.rows[0], { ok: false, l: true });
});

test('a staff member\u2019s own learner account gets no staff profile and no staff rights (0006)', async () => {
  const id = '00000000-0000-4000-9000-0000000000aa';
  await q(`insert into auth.users (id, email, raw_app_meta_data) values ($1, $2, jsonb_build_object('kind', 'learner', 'verified', true, 'staff_of', $3::text))`, [id, 'staff-x@learner.chintok.invalid', EDITOR]);
  const r = await q('select count(*)::int as n from profiles where id = $1', [id]);
  assert.equal(r.rows[0].n, 0);
  const claims = { sub: id, role: 'authenticated', aal: 'aal1', app_metadata: { kind: 'learner', staff_of: EDITOR } };
  const s = await as(db, claims, () => q('select public.staff_ok() as ok, public.is_learner() as l'));
  assert.deepEqual(s.rows[0], { ok: false, l: true });
  await assert.rejects(as(db, claims, () => q('select admin_stats()')));
});

test('a learner made as Supabase makes one (user first, the learner mark after) keeps no staff profile (0006)', async () => {
  const id = '00000000-0000-4000-9000-0000000000bb';
  await q(`insert into auth.users (id, email, raw_app_meta_data) values ($1, $2, '{"provider":"email","providers":["email"]}')`, [id, 'two-step@example.org']);
  assert.equal((await q('select count(*)::int as n from profiles where id = $1', [id])).rows[0].n, 1, 'the insert alone looks like staff');
  await q(`update auth.users set raw_app_meta_data = raw_app_meta_data || '{"kind":"learner","verified":false}' where id = $1`, [id]);
  assert.equal((await q('select count(*)::int as n from profiles where id = $1', [id])).rows[0].n, 0);
});

test('marking an active staff member a learner does not remove their profile', async () => {
  await q(`update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"kind":"learner"}' where id = $1`, [EDITOR]);
  assert.equal((await q('select count(*)::int as n from profiles where id = $1 and active', [EDITOR])).rows[0].n, 1);
  await q(`update auth.users set raw_app_meta_data = raw_app_meta_data - 'kind' where id = $1`, [EDITOR]);
});

test('a learner reads and writes only their own progress', async () => {
  await as(db, learner(L1), () => q(`insert into learner_data (user_id, data) values ($1, '{"marks":{"x":{"s":"solved"}}}')`, [L1]));
  const mine = await as(db, learner(L1), () => q('select data from learner_data'));
  assert.equal(mine.rows.length, 1);
  const theirs = await as(db, learner(L2), () => q('select data from learner_data'));
  assert.equal(theirs.rows.length, 0, 'another learner sees nothing');
  await assert.rejects(as(db, learner(L2), () => q(`insert into learner_data (user_id, data) values ($1, '{}')`, [L1])), /row-level|42501/);
  const up = await as(db, learner(L2), () => q(`update learner_data set data = '{}' where user_id = $1`, [L1]));
  assert.equal(up.affectedRows, 0);
  await assert.rejects(as(db, null, () => q('select * from learner_data')), /permission denied/);
});

test('staff cannot read learners\u2019 progress', async () => {
  const r = await as(db, user(EDITOR), () => q('select * from learner_data'));
  assert.equal(r.rows.length, 0);
});

test('a shared set opens by id or code for a signed-in learner only, and is listable by nobody else (0010)', async () => {
  await as(db, learner(L1), () => q(`insert into shared_sets (id, owner, title, kind, items) values ('abcd2345', $1, 'Geometry week', 'set', array['BdMO/a.pdf#Secondary#1'])`, [L1]));
  const got = await as(db, learner(L2), () => q(`select get_shared_set('abcd2345') as s`));
  assert.equal(got.rows[0].s.title, 'Geometry week');
  assert.equal(got.rows[0].s.owner, undefined, 'the owner is not given out');
  const code = got.rows[0].s.code;
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/, 'a set gets a code by itself');
  const byCode = await as(db, learner(L2), () => q('select get_shared_set_by_code($1) as s', [code.toLowerCase()]));
  assert.equal(byCode.rows[0].s.id, 'abcd2345', 'a code opens the set, in any case');
  await assert.rejects(as(db, null, () => q(`select get_shared_set('abcd2345') as s`)), /permission denied/, 'no account, no set');
  await assert.rejects(as(db, null, () => q('select get_shared_set_by_code($1) as s', [code])), /permission denied/);
  await assert.rejects(as(db, null, () => q('select * from shared_sets')), /permission denied/);
  const other = await as(db, learner(L2), () => q('select * from shared_sets'));
  assert.equal(other.rows.length, 0);
  await assert.rejects(as(db, learner(L2), () => q(`insert into shared_sets (id, owner, kind, view) values ('zzzz2345', $1, 'view', 'problems-bdmo')`, [L1])), /row-level|42501/);
});

test('only the owner can give a set a new link and code; the old ones stop working (0010)', async () => {
  await as(db, learner(L1), () => q(`insert into shared_sets (id, owner, title, kind, items, code) values ('renew234', $1, 'Algebra', 'set', array['BdMO/a.pdf#Secondary#2'], 'ABC234')`, [L1]));
  const stranger = await as(db, learner(L2), () => q(`update shared_sets set id = 'stolen23', code = 'XYZ789' where id = 'renew234'`));
  assert.equal(stranger.affectedRows, 0, 'another learner cannot touch it');
  await as(db, learner(L1), () => q(`update shared_sets set id = 'fresh234', code = 'NEW234' where id = 'renew234'`));
  const old = await as(db, learner(L2), () => q(`select get_shared_set('renew234') as a, get_shared_set_by_code('ABC234') as b, get_shared_set_by_code('NEW234') as c`));
  assert.equal(old.rows[0].a, null); assert.equal(old.rows[0].b, null);
  assert.equal(old.rows[0].c.id, 'fresh234');
  await assert.rejects(as(db, learner(L1), () => q(`update shared_sets set code = 'BAD0O1' where id = 'fresh234'`)), /check|shared_sets_code_ok/, 'a code uses only the 32 clear characters');
  await assert.rejects(as(db, learner(L1), () => q(`update shared_sets set title = 'x' where id = 'fresh234'`)), /permission denied/, 'only the id and code change');
});

test('anyone can submit a paper, within the limits; staff review only the status', async () => {
  const sub = p => as(db, null, () => q('select submit_paper($1::jsonb, $2) as id', [JSON.stringify(p), HASH]));
  const base = { olympiad: 'BdMO', year: '2008', round: 'National', category: 'Junior', file_name: 'my paper (scan).pdf', file_size: 1000, file_type: 'application/pdf' };
  const id = (await sub(base)).rows[0].id;
  const row = (await q('select file_path, status from paper_submissions where id = $1', [id])).rows[0];
  assert.equal(row.file_path, id + '/my_paper_scan_.pdf');
  for (let i = 0; i < 4; i++) await sub(base);
  await assert.rejects(sub(base), /rate_limited/);
  await assert.rejects(as(db, null, () => q('select * from paper_submissions')), /permission denied/);
  const seen = await as(db, learner(L1), () => q('select * from paper_submissions'));
  assert.equal(seen.rows.length, 0, 'a learner cannot read submissions');
  const ed = await as(db, user(EDITOR), () => q('select * from paper_submissions'));
  assert.equal(ed.rows.length, 5);
  await as(db, user(EDITOR), () => q(`update paper_submissions set status = 'accepted', staff_note = 'Added' where id = $1`, [id]));
  await assert.rejects(as(db, user(EDITOR), () => q(`update paper_submissions set file_name = 'x.pdf' where id = $1`, [id])), /Only the status/);
});
