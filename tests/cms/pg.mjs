// A real Postgres (PGlite, in process) with a small stand-in for Supabase's auth schema and roles,
// so the CMS migrations, row-level security and guard triggers can be tested without a Supabase project.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIG = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase', 'migrations');

const SUPABASE_STANDIN = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role authenticator noinherit login; grant anon, authenticated, service_role to authenticator;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_app_meta_data jsonb not null default '{}',
  created_at timestamptz not null default now(), email_confirmed_at timestamptz default now());
create table auth.sessions (id uuid primary key, user_id uuid not null references auth.users on delete cascade);
create table auth.refresh_tokens (id bigserial primary key, token text, user_id varchar(255), session_id uuid references auth.sessions on delete cascade, revoked boolean default false);
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$;
grant usage on schema auth, public to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
`;

export async function freshDb() {
  const db = new PGlite();
  await db.exec(SUPABASE_STANDIN);
  for (const f of readdirSync(MIG).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(join(MIG, f), 'utf8'));
  // service_role works on every table, as in Supabase
  await db.exec('grant all on all tables in schema public to service_role; grant execute on all functions in schema public to service_role;');
  return db;
}

let n = 0;
/** Add an auth user plus profile. role null = left inactive, as a fresh sign-up would be. */
export async function addUser(db, email, role) {
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email]);
  if (role) await db.query('update public.profiles set role = $2, active = true where id = $1', [id, role]);
  return id;
}

/** Run fn as an API caller: switched to the anon or authenticated role with JWT claims, as PostgREST does.
    (PGlite cannot switch the session user back, so session_user stays postgres; the guards key on the claims.) */
export async function as(db, claims, fn) {
  const role = claims ? (claims.role || 'authenticated') : 'anon';
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(claims ? { role, ...claims } : { role: 'anon' })]);
  try { return await fn(); }
  finally {
    // one statement at a time: after a failed statement PGlite can skip the rest of a batch
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claims', '', false)");
    const who = (await db.query('select current_user as u, session_user as s')).rows[0];
    if (who.u !== 'postgres') throw new Error('test harness did not reset the session: ' + JSON.stringify(who));
  }
}
export const user = (id, aal = 'aal1') => ({ sub: id, role: 'authenticated', aal });

/** Add a learner (a student account from the public site): app_metadata.kind = 'learner', no staff profile. */
export async function addLearner(db, email) {
  const id = `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}`;
  await db.query(`insert into auth.users (id, email, raw_app_meta_data) values ($1, $2, '{"kind":"learner"}')`, [id, email]);
  return id;
}
export const learner = id => ({ sub: id, role: 'authenticated', aal: 'aal1', app_metadata: { kind: 'learner' } });
