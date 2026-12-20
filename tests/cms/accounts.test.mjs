// Ending one user's sessions (migration 0007), for bans, disabled accounts and new passwords; run against real Postgres.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, addUser, addLearner, as, user, learner } from './pg.mjs';

let db, SUPER, L1, L2;
before(async () => {
  db = await freshDb();
  SUPER = await addUser(db, 'super@example.org', 'super_admin');
  L1 = await addLearner(db, 'student1@example.org');
  L2 = await addLearner(db, 'student2@example.org');
  for (const [i, u] of [[1, L1], [2, L1], [3, L2]]) {
    const sid = `00000000-0000-4000-a000-00000000000${i}`;
    await db.query('insert into auth.sessions (id, user_id) values ($1, $2)', [sid, u]);
    await db.query('insert into auth.refresh_tokens (token, user_id, session_id) values ($1, $2, $3)', ['t' + i, u, sid]);
  }
});
const count = async (t, u) => (await db.query(`select count(*)::int as n from auth.${t} where user_id = $1`, [u])).rows[0].n;

test('nobody but the service key can end sessions, not even a Super Admin directly', async () => {
  await assert.rejects(as(db, null, () => db.query('select end_user_sessions($1)', [L1])));
  await assert.rejects(as(db, learner(L1), () => db.query('select end_user_sessions($1)', [L2])));
  await assert.rejects(as(db, user(SUPER, 'aal2'), () => db.query('select end_user_sessions($1)', [L1])));
  assert.equal(await count('sessions', L1), 2);
});

test('the service key ends every session of one user, and only theirs', async () => {
  const r = await as(db, { role: 'service_role' }, () => db.query('select end_user_sessions($1) as n', [L1]));
  assert.equal(r.rows[0].n, 2);
  assert.equal(await count('sessions', L1), 0);
  assert.equal(await count('refresh_tokens', L1), 0);
  assert.equal(await count('sessions', L2), 1);
});
