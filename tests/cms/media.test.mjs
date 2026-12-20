// The media library (migration 0008): who may see, add, describe and delete pictures; run against real Postgres.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, addUser, addLearner, as, user, learner } from './pg.mjs';

let db, EDITOR, AUTHOR, AUTHOR2, L1;
const pic = (id, by, name = 'a.png') => ({ id, path: id + '/' + name, name, mime: 'image/png', size: 1000, uploaded_by: by });
const insert = m => db.query('insert into public.media (id, path, name, mime, size, uploaded_by) values ($1, $2, $3, $4, $5, $6)', [m.id, m.path, m.name, m.mime, m.size, m.uploaded_by]);
const ID = n => `00000000-0000-4000-b000-00000000000${n}`;

before(async () => {
  db = await freshDb();
  EDITOR = await addUser(db, 'editor@example.org', 'editor');
  AUTHOR = await addUser(db, 'author@example.org', 'author');
  AUTHOR2 = await addUser(db, 'author2@example.org', 'author');
  L1 = await addLearner(db, 'student@example.org');
});

test('the media bucket is public and takes only pictures up to 5 MB', async () => {
  const b = (await db.query("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'media'")).rows[0];
  assert.equal(b.public, true);
  assert.equal(Number(b.file_size_limit), 5242880);
  assert.deepEqual(b.allowed_mime_types, ['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
});

test('staff add pictures as themselves; learners and visitors cannot add or list them', async () => {
  await as(db, user(AUTHOR), () => insert(pic(ID(1), AUTHOR)));
  await assert.rejects(as(db, user(AUTHOR), () => insert(pic(ID(2), EDITOR))), /row-level security/);
  await assert.rejects(as(db, learner(L1), () => insert(pic(ID(3), L1))));
  await assert.rejects(as(db, null, () => db.query('select * from public.media')));
  const seen = await as(db, learner(L1), () => db.query('select * from public.media'));
  assert.equal(seen.rows.length, 0);
  const staff = await as(db, user(EDITOR), () => db.query('select * from public.media'));
  assert.equal(staff.rows.length, 1);
});

test('the file and its details are fixed once uploaded: only the description changes', async () => {
  await as(db, user(EDITOR), () => db.query("update public.media set alt = 'A red square' where id = $1", [ID(1)]));
  assert.equal((await db.query('select alt from public.media where id = $1', [ID(1)])).rows[0].alt, 'A red square');
  await assert.rejects(as(db, user(EDITOR), () => db.query("update public.media set path = $2 where id = $1", [ID(1), ID(1) + '/b.png'])), /Only the description/);
  await assert.rejects(as(db, user(AUTHOR), () => db.query("update public.media set size = 5 where id = $1", [ID(1)])), /Only the description/);
});

test('bad names, types and sizes are refused by the table itself', async () => {
  await assert.rejects(insert({ ...pic(ID(4), EDITOR), path: ID(4) + '/../x.png' }));
  await assert.rejects(insert({ ...pic(ID(5), EDITOR), mime: 'image/svg+xml' }));
  await assert.rejects(insert({ ...pic(ID(6), EDITOR), size: 6 * 1024 * 1024 }));
});

test('authors delete only their own pictures; editors delete any; each is in the audit log', async () => {
  await as(db, user(AUTHOR2), () => insert(pic(ID(7), AUTHOR2, 'b.png')));
  const none = await as(db, user(AUTHOR), () => db.query('delete from public.media where id = $1 returning id', [ID(7)]));
  assert.equal(none.rows.length, 0);
  const own = await as(db, user(AUTHOR), () => db.query('delete from public.media where id = $1 returning id', [ID(1)]));
  assert.equal(own.rows.length, 1);
  const any = await as(db, user(EDITOR), () => db.query('delete from public.media where id = $1 returning id', [ID(7)]));
  assert.equal(any.rows.length, 1);
  const log = (await db.query("select action, summary from public.audit_log where entity = 'media' order by id")).rows;
  assert.deepEqual(log.map(r => r.action), ['insert', 'update', 'insert', 'delete', 'delete']);
  assert.deepEqual(log.map(r => r.summary), ['a.png', 'a.png', 'b.png', 'a.png', 'b.png']);
});
