// Permission and workflow rules of the CMS schema, run against real Postgres.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, addUser, as, user } from './pg.mjs';

let db, SUPER, EDITOR, AUTHOR, AUTHOR2, STRAY;
before(async () => {
  db = await freshDb();
  SUPER = await addUser(db, 'super@example.org', 'super_admin');
  EDITOR = await addUser(db, 'editor@example.org', 'editor');
  AUTHOR = await addUser(db, 'author@example.org', 'author');
  AUTHOR2 = await addUser(db, 'author2@example.org', 'author');
  STRAY = await addUser(db, 'stray@example.org', null);
});
const q = (sql, p) => db.query(sql, p);
const DENY = /42501|staff|cannot|Only|Super|Authors|permission|row-level/i;
/** refused: either an error, or (row-level security on UPDATE/DELETE) no rows touched */
const denied = async (p, re) => {
  let r;
  try { r = await p; } catch (e) { assert.match(e.message, re || DENY); return; }
  assert.ok(r && r.affectedRows === 0 && !re, 'expected a refusal, got ' + JSON.stringify(r && r.affectedRows));
};

test('a fresh sign-up is inactive and sees nothing', async () => {
  const r = await as(db, user(STRAY, 'aal2'), () => q('select * from entries'));
  assert.equal(r.rows.length, 0);
  await denied(as(db, user(STRAY), () => q("insert into entries (kind, key) values ('post', 'x')")));
});

test('anonymous visitors cannot read tables but can read published content', async () => {
  await denied(as(db, null, () => q('select * from entries')), /permission denied/);
  const r = await as(db, null, () => q('select site_content() as c'));
  assert.equal(r.rows[0].c.preview, false);
});

test('a Super Admin without MFA is refused; with MFA is allowed', async () => {
  await denied(as(db, user(SUPER, 'aal1'), () => q("insert into entries (kind, key, draft) values ('setting', 'site', '{}')")));
  const r = await as(db, user(SUPER, 'aal1'), () => q('select * from entries'));
  assert.equal(r.rows.length, 0, 'no reads either without MFA');
  await as(db, user(SUPER, 'aal2'), () => q(`insert into entries (kind, key, draft) values ('setting', 'site', '{"title_template": "%s - Archive", "scripts": {"head": ""}}')`));
});

test('editors cannot touch custom scripts or admin settings, but can edit other settings', async () => {
  await as(db, user(EDITOR), () => q(`update entries set draft = jsonb_set(draft, '{title_template}', '"%s | Archive"') where kind = 'setting' and key = 'site'`));
  await denied(as(db, user(EDITOR), () => q(`update entries set draft = jsonb_set(draft, '{scripts}', '{"head": "<script>x</script>"}') where kind = 'setting' and key = 'site'`)));
  await denied(as(db, user(EDITOR), () => q(`update entries set draft = '{"idle_minutes": 999}' where kind = 'setting' and key = 'admin'`)));
});

test('authors: own drafts only, no settings or menus, no publishing or visibility', async () => {
  await denied(as(db, user(AUTHOR), () => q(`insert into entries (kind, key) values ('menu_item', 'm1')`)));
  await denied(as(db, user(AUTHOR), () => q(`update entries set draft = '{}' where kind = 'setting' and key = 'site'`)));
  await as(db, user(AUTHOR), () => q(`insert into entries (kind, key, draft) values ('post', 'my-post', '{"title": "Mine"}')`));
  await denied(as(db, user(AUTHOR), () => q(`insert into entries (kind, key, draft, published) values ('post', 'sneaky', '{}', '{}')`)));
  await denied(as(db, user(AUTHOR), () => q(`update entries set published = draft where key = 'my-post'`)));
  await denied(as(db, user(AUTHOR), () => q(`update entries set status = 'published' where key = 'my-post'`)));
  await denied(as(db, user(AUTHOR), () => q(`update entries set visible = false where key = 'my-post'`)));
  await as(db, user(AUTHOR), () => q(`update entries set status = 'in_review', draft = '{"title": "Mine, edited"}' where key = 'my-post'`));
  // another author's update silently matches no rows (row-level security)
  const r = await as(db, user(AUTHOR2), () => q(`update entries set draft = '{}' where key = 'my-post'`));
  assert.equal(r.affectedRows, 0);
  const author = await q(`select author_id from entries where key = 'my-post'`);
  assert.equal(author.rows[0].author_id, AUTHOR);
});

test('editors publish; publishing, revisions and the audit trail are recorded', async () => {
  await as(db, user(EDITOR), () => q(`update entries set published = draft, status = 'published' where key = 'my-post'`));
  const e = (await q(`select * from entries where key = 'my-post'`)).rows[0];
  assert.equal(e.published.title, 'Mine, edited');
  assert.equal(e.published_by, EDITOR);
  const log = (await q(`select action, actor_email from audit_log where entity_id = $1 order by id`, [e.id])).rows.map(r => r.action);
  assert.deepEqual(log, ['insert', 'status:in_review', 'publish']);
  const rev = await q(`select count(*)::int as n from revisions where entry_id = $1`, [e.id]);
  assert.equal(rev.rows[0].n, 2);
  // authors cannot delete it now it has been published
  await as(db, user(AUTHOR), () => q(`delete from entries where key = 'my-post'`)).then(
    r => assert.equal(r.affectedRows, 0), () => {});
});

test('only the last 20 revisions are kept', async () => {
  await as(db, user(EDITOR), async () => {
    await q(`insert into entries (kind, key, draft) values ('section', 'home-hero', '{"headline": "v0"}')`);
    for (let i = 1; i <= 25; i++) await q(`update entries set draft = $1 where key = 'home-hero'`, [{ headline: 'v' + i }]);
  });
  const r = await q(`select count(*)::int as n from revisions r join entries e on e.id = r.entry_id where e.key = 'home-hero'`);
  assert.equal(r.rows[0].n, 20);
});

test('hidden sections leave the public content but stay in the database; preview shows them to staff only', async () => {
  await as(db, user(EDITOR), () => q(`update entries set published = draft, status = 'published', visible = false where key = 'home-hero'`));
  const pub = (await as(db, null, () => q('select site_content(true) as c'))).rows[0].c;
  assert.equal(pub.preview, false, 'anonymous preview requests get published content');
  assert.equal(pub.sections['home-hero'], undefined);
  assert.deepEqual(pub.hidden_sections, ['home-hero']);
  const prev = (await as(db, user(EDITOR), () => q('select site_content(true) as c'))).rows[0].c;
  assert.equal(prev.preview, true);
  assert.equal(prev.sections['home-hero'].hidden, true);
  const row = await q(`select draft from entries where key = 'home-hero'`);
  assert.equal(row.rows[0].draft.headline, 'v25', 'content kept while hidden');
});

test('scheduled snapshots go live at their time; visibility windows apply', async () => {
  await as(db, user(EDITOR), async () => {
    await q(`insert into entries (kind, key, draft, scheduled, scheduled_at, status) values ('post', 'later', '{"title":"L"}', '{"title":"L"}', now() + interval '1 hour', 'scheduled')`);
    await q(`insert into entries (kind, key, draft, scheduled, scheduled_at, status) values ('post', 'due', '{"title":"D"}', '{"title":"D"}', now() - interval '1 minute', 'scheduled')`);
    await q(`insert into entries (kind, key, draft, published, status, show_until) values ('post', 'expired', '{"title":"E"}', '{"title":"E"}', 'published', now() - interval '1 minute')`);
  });
  const c = (await as(db, null, () => q('select site_content() as c'))).rows[0].c;
  const slugs = c.posts.map(p => p.slug).sort();
  assert.deepEqual(slugs, ['due', 'my-post']);
  // the due post is dated by its scheduled time, before and after settling
  const due0 = c.posts.find(p => p.slug === 'due').published_at;
  const at = (await q(`select scheduled_at from entries where key = 'due'`)).rows[0].scheduled_at;
  assert.equal(new Date(due0).getTime(), new Date(at).getTime());
});

test('settle_scheduled: due schedules become published, credited to the scheduler; later ones wait', async () => {
  await as(db, user(EDITOR), async () => {
    await q(`insert into entries (kind, key, draft, scheduled, scheduled_at, status) values ('post', 'due2', '{"title":"D2"}', '{"title":"D2"}', now() - interval '5 minutes', 'scheduled')`);
    await q(`insert into entries (kind, key, draft, scheduled, scheduled_at, status) values ('post', 'due3', '{"title":"newer"}', '{"title":"D3"}', now() - interval '5 minutes', 'scheduled')`);
  });
  // anonymous visitors and inactive accounts cannot run it
  await denied(as(db, null, () => q('select settle_scheduled()')), /permission|denied|staff/i);
  await denied(as(db, user(STRAY), () => q('select settle_scheduled()')), /staff/i);
  // an author can run it too: it publishes nothing the public does not already see
  const n = (await as(db, user(AUTHOR), () => q('select settle_scheduled() as n'))).rows[0].n;
  assert.ok(n >= 3, 'due, due2 and due3 settle');
  const rows = Object.fromEntries((await q(`select key, status, published, scheduled, scheduled_at, published_at, published_by, scheduled_by
                                             from entries where key in ('due2', 'due3', 'later')`)).rows.map(r => [r.key, r]));
  assert.equal(rows.due2.status, 'published');
  assert.deepEqual(rows.due2.published, { title: 'D2' });
  assert.equal(rows.due2.scheduled, null); assert.equal(rows.due2.scheduled_at, null); assert.equal(rows.due2.scheduled_by, null);
  assert.equal(rows.due2.published_by, EDITOR);
  assert.ok(Date.now() - new Date(rows.due2.published_at).getTime() >= 4 * 60000, 'dated by its scheduled time');
  // changes saved after scheduling stay waiting in the draft
  assert.equal(rows.due3.status, 'draft'); assert.deepEqual(rows.due3.published, { title: 'D3' });
  assert.equal(rows.later.status, 'scheduled');
  assert.equal((await as(db, user(EDITOR), () => q('select settle_scheduled() as n'))).rows[0].n, 0);
});

test('the settle path cannot be used to publish anything else', async () => {
  await as(db, user(AUTHOR), () => q(`insert into entries (kind, key, draft, status) values ('post', 'sneak', '{"title":"S"}', 'draft')`));
  // not scheduled, not due, or a different version: refused for an author
  await denied(as(db, user(AUTHOR), () => q(`update entries set published = draft, status = 'published' where key = 'sneak'`)));
  await denied(as(db, user(AUTHOR), () => q(`update entries set published = '{"title":"X"}', scheduled = null, scheduled_at = null, status = 'published' where key = 'later'`)));
});

test('saving a scheduled entry keeps its schedule, also for its author', async () => {
  await as(db, user(EDITOR), async () => {
    await q(`insert into entries (kind, key, draft, status, author_id) values ('post', 'auth-sched', '{"title":"A"}', 'in_review', $1)`, [AUTHOR]);
    await q(`update entries set scheduled = draft, scheduled_at = now() + interval '1 day', status = 'scheduled' where key = 'auth-sched'`);
  });
  assert.equal((await q(`select scheduled_by from entries where key = 'auth-sched'`)).rows[0].scheduled_by, EDITOR);
  await as(db, user(AUTHOR), () => q(`update entries set draft = '{"title":"A2"}', status = 'scheduled' where key = 'auth-sched'`));
  const r = (await q(`select status, scheduled from entries where key = 'auth-sched'`)).rows[0];
  assert.equal(r.status, 'scheduled'); assert.deepEqual(r.scheduled, { title: 'A' });
});

test('roles: only a Super Admin with MFA changes them, and the last Super Admin stays', async () => {
  await denied(as(db, user(EDITOR), () => q(`update profiles set role = 'super_admin' where id = $1`, [EDITOR])));
  await denied(as(db, user(SUPER, 'aal1'), () => q(`update profiles set role = 'editor' where id = $1`, [AUTHOR])));
  await as(db, user(SUPER, 'aal2'), () => q(`update profiles set role = 'editor' where id = $1`, [AUTHOR2]));
  await assert.rejects(as(db, user(SUPER, 'aal2'), () => q(`update profiles set role = 'editor' where id = $1`, [SUPER])), /last active Super Admin/);
  const log = await q(`select action from audit_log where entity = 'profiles' and entity_id = $1 order by id desc limit 1`, [AUTHOR2]);
  assert.equal(log.rows[0].action, 'role_change');
  await as(db, user(SUPER, 'aal2'), () => q(`update profiles set role = 'author' where id = $1`, [AUTHOR2]));
  // anyone may rename themselves
  await as(db, user(AUTHOR), () => q(`update profiles set display_name = 'A. Author' where id = $1`, [AUTHOR]));
});

test('auth events are logged with the caller as actor; unknown events refused', async () => {
  await as(db, user(EDITOR), () => q(`select log_event('login', 'from test')`));
  const r = await q(`select actor_id, action from audit_log where entity = 'auth' order by id desc limit 1`);
  assert.equal(r.rows[0].actor_id, EDITOR);
  await assert.rejects(as(db, user(EDITOR), () => q(`select log_event('role_change')`)), /Unknown event/);
  await denied(as(db, null, () => q(`select log_event('login')`)), /permission denied|Not signed in/);
});

test('login attempts and audit rows cannot be written or forged by users', async () => {
  await denied(as(db, user(EDITOR), () => q(`insert into login_attempts (email, ip, ok) values ('a', 'b', true)`)), /permission denied/);
  await denied(as(db, user(SUPER, 'aal2'), () => q(`insert into audit_log (action, entity) values ('x', 'y')`)), /permission denied/);
  await denied(as(db, user(SUPER, 'aal2'), () => q(`delete from audit_log`)), /permission denied/);
});

test('picture reports: visitors only through report_picture, with limits; staff read them and change only the status', async () => {
  const H = 'a'.repeat(64), H2 = 'b'.repeat(64);
  const send = (pic, kind = 'cut_off', ip = H) => as(db, null, () => q('select report_picture($1, $2, $3, $4) as r', [pic, kind, 'note', ip]));
  assert.equal((await send('BdMO_2023_X_P01.webp')).rows[0].r, 'ok');
  assert.equal((await send('BdMO_2023_X_P01.webp')).rows[0].r, 'duplicate', 'one report per picture per sender a day');
  await denied(send('../etc/passwd'), /check|violates/);
  await denied(send('BdMO_2023_X_P02.webp', 'nonsense'), /check|violates/);
  await denied(as(db, null, () => q('select * from picture_reports')), /permission denied/);
  await denied(as(db, null, () => q("insert into picture_reports (picture, kind, ip_hash) values ('a.webp', 'other', $1)", [H2])), /permission denied/);
  for (let i = 2; i <= 10; i++) await send(`BdMO_2023_X_P${String(i).padStart(2, '0')}.webp`);
  await denied(send('BdMO_2023_X_P11.webp'), /rate_limited/);
  assert.equal((await send('BdMO_2023_X_P11.webp', 'other', H2)).rows[0].r, 'ok', 'another sender is not limited');
  await denied(as(db, user(STRAY), () => q('update picture_reports set status = $1', ['fixed'])));
  const r = await as(db, user(EDITOR), () => q('select id from picture_reports order by id limit 1'));
  assert.equal(r.rows.length, 1, 'staff read reports');
  const id = r.rows[0].id;
  await denied(as(db, user(AUTHOR), () => q('update picture_reports set note = $1 where id = $2', ['changed', id])), /Only the status/);
  await as(db, user(AUTHOR), () => q('update picture_reports set status = $1 where id = $2', ['fixed', id]));
  const row = (await q('select status, handled_by from picture_reports where id = $1', [id])).rows[0];
  assert.equal(row.status, 'fixed'); assert.equal(row.handled_by, AUTHOR);
});

test('topic reports: through report_problem, named by problem, one of each sort a day, topics only on topic reports', async () => {
  const H = 'c'.repeat(64);
  const P = 'BdMO/Papers/2019/National/Secondary/2019_national_secondary.pdf#Secondary#P04';
  const send = (pic, prob, kind, topics = null, ip = H) =>
    as(db, null, () => q('select report_problem($1, $2, $3, $4, $5, $6) as r', [pic, prob, kind, 'note', topics, ip]));
  assert.equal((await send(null, P, 'wrong_topic', ['Geometry', 'Algebra/equations'])).rows[0].r, 'ok');
  assert.equal((await send(null, P, 'wrong_topic')).rows[0].r, 'duplicate', 'one topic report per problem per sender a day');
  assert.equal((await send('BdMO_2019_National_Secondary_P04.webp', P, 'cut_off')).rows[0].r, 'ok', 'a picture report on the same problem is a different sort');
  assert.equal((await send(null, P.replace('#P04', '#pos7'), 'other')).rows[0].r, 'ok', 'problems without a picture can be reported');
  assert.equal((await send(null, "BdMO/Papers/2014/_RoundUnlabelledAtSource/Junior/2014_Junior_Cox'sBazar_Question.pdf#Junior#P1", 'wrong_topic')).rows[0].r, 'ok', 'paper names with an apostrophe');
  await denied(send(null, P.replace('#P04', '#P05'), 'cut_off'), /check|violates/);
  await denied(send(null, '../../etc/passwd#A#P1', 'wrong_topic'), /check|violates/);
  await denied(send(null, P.replace('#P04', '#P06'), 'wrong_topic', ['drop table']), /check|violates/);
  await denied(send('BdMO_2019_X_P07.webp', null, 'cut_off', ['Geometry']), /check|violates/);
  await denied(send(null, null, 'other'), /check|violates/);
  const r = await as(db, user(EDITOR), () => q("select id, topics from picture_reports where kind = 'wrong_topic'"));
  assert.deepEqual(r.rows[0].topics, ['Geometry', 'Algebra/equations'], 'staff read the suggested topics');
  await denied(as(db, user(EDITOR), () => q('update picture_reports set topics = $1 where id = $2', [['Algebra'], r.rows[0].id])), /Only the status/);
  await denied(as(db, user(EDITOR), () => q('update picture_reports set problem = $1 where id = $2', [P.replace('#P04', '#P09'), r.rows[0].id])), /Only the status/);
});
