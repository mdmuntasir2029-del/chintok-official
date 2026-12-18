-- Learner accounts (students on the public site), their saved progress, shared problem sets, and paper
-- submissions from visitors.
--
-- Learners are NOT staff. They sign up on the public site through /api/account, which creates them with the
-- service key (so Supabase's "Allow new users to sign up" can stay off: staff are still only invited) and marks
-- them with app_metadata.kind = 'learner' (which only the service key can set). They get no profile row, so they never appear among staff and
-- never pass staff_ok().
--
-- Run after 0001, 0002 and 0003, in the Supabase SQL editor. Safe to read top to bottom.


-- ------------------------------------------------------------------ learners are not staff
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_app_meta_data ->> 'kind', '') = 'learner' then return new; end if;
  insert into public.profiles (id, email) values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end $$;

create or replace function public.is_learner() returns boolean
language sql stable as $$
  select auth.uid() is not null and coalesce(auth.jwt() -> 'app_metadata' ->> 'kind', '') = 'learner'
$$;


-- ------------------------------------------------------------------ a learner's progress
-- One row per learner: marks (solved, attempted, stuck), reminders, practice days for the streak, saved problem
-- sets and timed tests. The site keeps the same document in the browser and saves it here whole. Problems are
-- named by their public key ("<paper file>#<category>#<number>"), which survives a rebuild of the site data.
create table if not exists public.learner_data (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 600000),
  updated_at timestamptz not null default now()
);
alter table public.learner_data enable row level security;
revoke all on public.learner_data from anon, authenticated;
grant select, insert, update, delete on public.learner_data to authenticated;
drop policy if exists learner_data_own on public.learner_data;
create policy learner_data_own on public.learner_data for all to authenticated
  using (user_id = auth.uid() and public.is_learner()) with check (user_id = auth.uid() and public.is_learner());


-- ------------------------------------------------------------------ problem sets and views shared by link
-- A learner shares a picked set of problems, or a filtered view, with a class: anyone with the link can open it,
-- with or without an account. The id is short and random; nobody can list the sets.
create table if not exists public.shared_sets (
  id         text primary key check (id ~ '^[a-z0-9]{8,16}$'),
  owner      uuid not null references auth.users (id) on delete cascade,
  title      text not null default '' check (char_length(title) <= 120),
  kind       text not null check (kind in ('set', 'view')),
  items      text[] check (items is null or cardinality(items) between 1 and 60),
  view       text check (view is null or view ~ '^[a-z0-9-]{1,200}$'),
  created_at timestamptz not null default now(),
  check ((kind = 'set' and items is not null) or (kind = 'view' and view is not null))
);
create index if not exists shared_sets_owner_idx on public.shared_sets (owner, created_at desc);
alter table public.shared_sets enable row level security;
revoke all on public.shared_sets from anon, authenticated;
grant select, insert, delete on public.shared_sets to authenticated;
drop policy if exists shared_sets_own on public.shared_sets;
create policy shared_sets_own on public.shared_sets for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid() and public.is_learner());
-- at most 200 shared sets per learner
create or replace function public.shared_sets_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.shared_sets where owner = new.owner) >= 200 then
    raise exception 'Too many shared sets. Delete some first.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists shared_sets_guard on public.shared_sets;
create trigger shared_sets_guard before insert on public.shared_sets for each row execute function public.shared_sets_guard();

-- the one way to read a set: by its id, without seeing who made it
create or replace function public.get_shared_set(p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'title', title, 'kind', kind, 'items', items, 'view', view, 'created_at', created_at)
  from public.shared_sets where id = p_id
$$;
revoke all on function public.get_shared_set(text) from public;
grant execute on function public.get_shared_set(text) to anon, authenticated;


-- ------------------------------------------------------------------ papers sent in by visitors
-- Anyone can send a paper the archive lists as missing, or one it does not know about. The file goes to the private
-- storage bucket "paper-submissions" through a one-time upload link the API makes; this table keeps what the sender
-- said about it. Staff review each one in the admin panel; the archive itself is never changed from here.
create table if not exists public.paper_submissions (
  id          bigint generated always as identity primary key,
  olympiad    text not null check (olympiad in ('BdMO', 'BdPhO', 'other')),
  year        int check (year is null or year between 1990 and 2100),
  round       text not null default '' check (char_length(round) <= 60),
  category    text not null default '' check (char_length(category) <= 60),
  region      text not null default '' check (char_length(region) <= 80),
  gap         text not null default '' check (char_length(gap) <= 200),      -- the "What is missing" line it answers, if any
  note        text not null default '' check (char_length(note) <= 1000),
  source      text not null default '' check (char_length(source) <= 300),   -- where the sender got it
  contact     text not null default '' check (char_length(contact) <= 200),  -- optional, to thank or ask the sender
  file_name   text not null check (char_length(file_name) between 1 and 160),
  file_size   int not null check (file_size between 1 and 26214400),
  file_type   text not null check (file_type in ('application/pdf', 'image/jpeg', 'image/png')),
  file_path   text not null unique check (file_path ~ '^[0-9]+/[A-Za-z0-9._-]{1,160}$'),
  uploaded    boolean not null default false,
  ip_hash     text not null,
  status      text not null default 'new' check (status in ('new', 'accepted', 'duplicate', 'rejected')),
  staff_note  text not null default '' check (char_length(staff_note) <= 1000),
  handled_by  uuid references auth.users (id) on delete set null,
  handled_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists paper_submissions_status_idx on public.paper_submissions (status, created_at desc);
alter table public.paper_submissions enable row level security;
revoke all on public.paper_submissions from anon, authenticated;
grant select, update on public.paper_submissions to authenticated;
drop policy if exists paper_submissions_staff_read on public.paper_submissions;
create policy paper_submissions_staff_read on public.paper_submissions for select to authenticated using (public.staff_ok());
drop policy if exists paper_submissions_staff_update on public.paper_submissions;
create policy paper_submissions_staff_update on public.paper_submissions for update to authenticated
  using (public.staff_ok()) with check (public.staff_ok());

-- staff change only the status and their note
create or replace function public.paper_submissions_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.trusted_caller() then return new; end if;
  if (to_jsonb(new) - 'status' - 'staff_note' - 'handled_by' - 'handled_at') is distinct from (to_jsonb(old) - 'status' - 'staff_note' - 'handled_by' - 'handled_at') then
    raise exception 'Only the status and the staff note of a submission can be changed.' using errcode = '42501';
  end if;
  new.handled_by := case when new.status = 'new' then null else auth.uid() end;
  new.handled_at := case when new.status = 'new' then null else now() end;
  return new;
end $$;
drop trigger if exists paper_submissions_guard on public.paper_submissions;
create trigger paper_submissions_guard before update on public.paper_submissions for each row execute function public.paper_submissions_guard();
drop trigger if exists paper_submissions_audit on public.paper_submissions;
create trigger paper_submissions_audit after update on public.paper_submissions for each row execute function public.audit_row();

-- the one way in for visitors (through /api/submit, which then makes the upload link with the service key).
-- Limits: 5 submissions an hour from one address, 100 a day in all. Returns the new row's id.
create or replace function public.submit_paper(p jsonb, p_ip_hash text) returns bigint
language plpgsql security definer set search_path = public as $$
declare n int; new_id bigint; safe text;
begin
  if p_ip_hash is null or char_length(p_ip_hash) < 16 or char_length(p_ip_hash) > 128 then
    raise exception 'bad sender' using errcode = '22023';
  end if;
  select count(*) into n from public.paper_submissions where ip_hash = p_ip_hash and created_at > now() - interval '1 hour';
  if n >= 5 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  select count(*) into n from public.paper_submissions where created_at > now() - interval '1 day';
  if n >= 100 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  safe := regexp_replace(coalesce(p ->> 'file_name', 'paper'), '[^A-Za-z0-9._-]+', '_', 'g');
  safe := left(case when safe ~ '^[._-]*$' then 'paper' else safe end, 120);
  -- the id first, so the file's place in the bucket (<id>/<name>) is written with the row
  new_id := nextval(pg_get_serial_sequence('public.paper_submissions', 'id'));
  insert into public.paper_submissions (id, olympiad, year, round, category, region, gap, note, source, contact,
                                        file_name, file_size, file_type, file_path, ip_hash)
  overriding system value
  values (new_id, p ->> 'olympiad', nullif(p ->> 'year', '')::int, coalesce(p ->> 'round', ''), coalesce(p ->> 'category', ''),
          coalesce(p ->> 'region', ''), coalesce(p ->> 'gap', ''), coalesce(p ->> 'note', ''), coalesce(p ->> 'source', ''),
          coalesce(p ->> 'contact', ''), left(coalesce(p ->> 'file_name', 'paper'), 160), (p ->> 'file_size')::int,
          p ->> 'file_type', new_id || '/' || safe, p_ip_hash);
  return new_id;
end $$;
revoke all on function public.submit_paper(jsonb, text) from public;
grant execute on function public.submit_paper(jsonb, text) to anon, authenticated;

-- the private bucket the files go to (staff download them through signed links from the API)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('paper-submissions', 'paper-submissions', false, 26214400, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
