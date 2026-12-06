-- OLY Maestro admin panel (CMS): foundation schema.
-- Milestone 1 of the PRD: roles, staff profiles, one table for every kind of editable entry,
-- revision history, an audit trail written by triggers, login rate limiting, and the
-- function the public site reads published content from.
--
-- Who may do what is enforced HERE, inside Postgres (row-level security plus guard
-- triggers), not only in the API. A request that reaches the database with a user's token
-- can do exactly what that user's role allows, and no more.
--
-- Run once in the Supabase SQL editor (or `supabase db push`). Safe to read top to bottom.


-- ------------------------------------------------------------------ roles and profiles
do $$ begin
  create type public.staff_role as enum ('super_admin', 'editor', 'author');
exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null,
  display_name text not null default '',
  role         public.staff_role not null default 'author',
  -- a new auth user is NOT staff until a Super Admin invites or activates them,
  -- so a stray sign-up (if sign-ups were ever left open) gets no access at all
  active       boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- every auth user gets a (inactive) profile row
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Requests through Supabase's API always carry JWT claims (even anonymous ones, role 'anon')
-- and connect as the `authenticator` role. The guards trust only the service key, or a direct
-- database session with no claims at all (the SQL editor, migrations), which has full rights anyway.
create or replace function public.trusted_caller() returns boolean
language sql stable as $$
  select coalesce(auth.role(), '') = 'service_role'
      or (coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}') = '{}'
          and session_user::text <> 'authenticator')
$$;

-- the caller's role, or null when they are not active staff
create or replace function public.app_role() returns public.staff_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

-- true when the caller's session passed multi-factor authentication
create or replace function public.is_aal2() returns boolean
language sql stable as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

-- active staff whose session is strong enough for their role: Super Admins must use MFA
create or replace function public.staff_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select public.app_role() is not null and (public.app_role() <> 'super_admin' or public.is_aal2())
$$;

create or replace function public.is_super() returns boolean
language sql stable security definer set search_path = public as $$
  select public.app_role() = 'super_admin' and public.is_aal2()
$$;

create or replace function public.can_publish() returns boolean
language sql stable security definer set search_path = public as $$
  select public.staff_ok() and public.app_role() in ('super_admin', 'editor')
$$;

-- ------------------------------------------------------------------ entries
-- One table for every editable thing. `kind` says what it is; `key` names it within its kind.
--   setting      key 'site' (public settings and SEO) or 'admin' (idle timeout and other panel settings)
--   menu_item    key is free; data.group is header | footer_primary | footer_legal
--   section      key is the section's fixed identifier on the public page
--   post         key is the URL slug
--   paper_fix    key is the paper's file path in the archive (a correction laid over build data)
--   problem_fix  key is the problem's id in the archive (a correction laid over build data)
-- `draft` is what editors work on; `published` is what the public site shows.
create table if not exists public.entries (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('setting', 'menu_item', 'section', 'post', 'paper_fix', 'problem_fix')),
  key          text not null check (length(key) between 1 and 300),
  draft        jsonb not null default '{}'::jsonb,
  published    jsonb,                                   -- null: never published
  scheduled    jsonb,                                   -- snapshot that goes live at scheduled_at
  scheduled_at timestamptz,
  status       text not null default 'draft' check (status in ('draft', 'in_review', 'scheduled', 'published')),
  visible      boolean not null default true,           -- the section visibility toggle (FR-PUB-02)
  show_from    timestamptz,                             -- optional visibility window
  show_until   timestamptz,
  sort_index   integer not null default 0,
  parent_id    uuid references public.entries (id) on delete cascade,
  author_id    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  published_at timestamptz,
  published_by uuid references public.profiles (id) on delete set null,
  unique (kind, key),
  check (status <> 'scheduled' or (scheduled is not null and scheduled_at is not null)),
  check (show_until is null or show_from is null or show_until > show_from)
);
create index if not exists entries_kind_idx on public.entries (kind, sort_index);
create index if not exists entries_status_idx on public.entries (status);

-- what each role may change; runs before every insert, update and delete on entries
create or replace function public.entries_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare r public.staff_role := public.app_role();
begin
  -- server-side jobs and direct database sessions are trusted; API users must be active staff
  if public.trusted_caller() then
    if tg_op = 'DELETE' then return old; end if;
    new.updated_at := now(); return new;
  end if;
  if r is null then raise exception 'Not an active staff account' using errcode = '42501'; end if;
  if r = 'super_admin' and not public.is_aal2() then
    raise exception 'Super Admins must sign in with multi-factor authentication' using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then
    if r = 'author' and (old.author_id is distinct from auth.uid() or old.published is not null) then
      raise exception 'Authors can delete only their own unpublished drafts' using errcode = '42501';
    end if;
    return old;
  end if;

  if r = 'author' then
    if new.kind in ('setting', 'menu_item') then
      raise exception 'Authors cannot change site settings or menus' using errcode = '42501';
    end if;
    if tg_op = 'INSERT' then
      if new.published is not null or new.scheduled is not null then
        raise exception 'Authors cannot publish' using errcode = '42501';
      end if;
      new.author_id := auth.uid();
    else
      if old.author_id is distinct from auth.uid() then
        raise exception 'Authors can edit only their own entries' using errcode = '42501';
      end if;
      if new.published is distinct from old.published or new.scheduled is distinct from old.scheduled
         or new.scheduled_at is distinct from old.scheduled_at or new.published_at is distinct from old.published_at
         or new.visible is distinct from old.visible or new.show_from is distinct from old.show_from
         or new.show_until is distinct from old.show_until or new.author_id is distinct from old.author_id then
        raise exception 'Authors cannot publish, schedule or change visibility' using errcode = '42501';
      end if;
    end if;
    if new.status not in ('draft', 'in_review') then
      raise exception 'Authors can only save drafts or send them for review' using errcode = '42501';
    end if;
  end if;

  -- custom header/footer scripts are Super Admin only
  if r <> 'super_admin' and new.kind = 'setting' then
    if tg_op = 'INSERT' and (coalesce(new.draft -> 'scripts', 'null'::jsonb) <> 'null'::jsonb
                             or coalesce(new.published -> 'scripts', 'null'::jsonb) <> 'null'::jsonb) then
      raise exception 'Only a Super Admin can set custom scripts' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and ((new.draft -> 'scripts') is distinct from (old.draft -> 'scripts')
                             or (new.published -> 'scripts') is distinct from (old.published -> 'scripts')
                             or (new.scheduled -> 'scripts') is distinct from (old.scheduled -> 'scripts')) then
      raise exception 'Only a Super Admin can change custom scripts' using errcode = '42501';
    end if;
  end if;
  if r <> 'super_admin' and new.kind = 'setting' and new.key = 'admin' then
    raise exception 'Only a Super Admin can change admin panel settings' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' then new.created_at := old.created_at; end if;
  if new.published is distinct from (case when tg_op = 'UPDATE' then old.published else null end) then
    new.published_at := now(); new.published_by := auth.uid();
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists entries_guard on public.entries;
create trigger entries_guard before insert or update or delete on public.entries
  for each row execute function public.entries_guard();

-- ------------------------------------------------------------------ revisions (FR-PUB-05)
create table if not exists public.revisions (
  id         bigint generated always as identity primary key,
  entry_id   uuid not null references public.entries (id) on delete cascade,
  draft      jsonb not null,
  status     text not null,
  author_id  uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists revisions_entry_idx on public.revisions (entry_id, id desc);

create or replace function public.entries_revision() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.draft is distinct from old.draft then
    insert into public.revisions (entry_id, draft, status, author_id) values (new.id, new.draft, new.status, auth.uid());
    -- keep the last 20 per entry
    delete from public.revisions where entry_id = new.id and id not in
      (select id from public.revisions where entry_id = new.id order by id desc limit 20);
  end if;
  return null;
end $$;
drop trigger if exists entries_revision on public.entries;
create trigger entries_revision after insert or update on public.entries
  for each row execute function public.entries_revision();

-- ------------------------------------------------------------------ audit trail (FR-AUTH-03)
create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor_id    uuid,
  actor_email text,
  action      text not null,         -- insert | update | delete | publish | login | login_failed | logout | ...
  entity      text not null,         -- entries | profiles | auth
  entity_id   text,
  summary     text,
  before      jsonb,
  after       jsonb
);
create index if not exists audit_at_idx on public.audit_log (at desc);

create or replace function public.actor_email() returns text
language sql stable security definer set search_path = public as $$
  select email from public.profiles where id = auth.uid()
$$;

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare act text := lower(tg_op); ent_id text; summ text; b jsonb; a jsonb;
begin
  if tg_op = 'DELETE' then b := to_jsonb(old); ent_id := old.id::text;
  elsif tg_op = 'INSERT' then a := to_jsonb(new); ent_id := new.id::text;
  else b := to_jsonb(old); a := to_jsonb(new); ent_id := new.id::text; end if;
  if tg_table_name = 'entries' then
    summ := coalesce(new.kind, old.kind) || ' ' || coalesce(new.key, old.key);
    if tg_op = 'UPDATE' and new.published is distinct from old.published then
      act := case when new.published is null then 'unpublish' else 'publish' end;
    elsif tg_op = 'UPDATE' and new.visible is distinct from old.visible then
      act := case when new.visible then 'show' else 'hide' end;
    elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
      act := 'status:' || new.status;
    end if;
  elsif tg_table_name = 'profiles' then
    summ := coalesce(new.email, old.email);
    if tg_op = 'UPDATE' and new.role is distinct from old.role then act := 'role_change'; end if;
  end if;
  insert into public.audit_log (actor_id, actor_email, action, entity, entity_id, summary, before, after)
  values (auth.uid(), public.actor_email(), act, tg_table_name, ent_id, summ, b, a);
  return null;
end $$;
drop trigger if exists entries_audit on public.entries;
create trigger entries_audit after insert or update or delete on public.entries
  for each row execute function public.audit_row();

-- auth events (login, logout, MFA) are written by the API; the actor is always the caller
create or replace function public.log_event(p_action text, p_summary text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if p_action not in ('login', 'logout', 'logout_all', 'mfa_enrolled', 'mfa_verified', 'preview') then
    raise exception 'Unknown event' using errcode = '22023';
  end if;
  insert into public.audit_log (actor_id, actor_email, action, entity, summary)
  values (auth.uid(), public.actor_email(), p_action, 'auth', left(p_summary, 300));
end $$;

-- ------------------------------------------------------------------ profiles guard
create or replace function public.profiles_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.trusted_caller() then new.updated_at := now(); return new; end if;
  if new.id <> old.id or new.email <> old.email then
    raise exception 'Id and email cannot be changed here' using errcode = '42501';
  end if;
  if (new.role is distinct from old.role or new.active is distinct from old.active) and not public.is_super() then
    raise exception 'Only a Super Admin (signed in with MFA) can change roles' using errcode = '42501';
  end if;
  if not public.is_super() and new.id <> auth.uid() then
    raise exception 'You can change only your own profile' using errcode = '42501';
  end if;
  -- never leave the site without an active Super Admin
  if old.role = 'super_admin' and old.active and (new.role <> 'super_admin' or not new.active)
     and (select count(*) from public.profiles where role = 'super_admin' and active and id <> old.id) = 0 then
    raise exception 'This is the last active Super Admin' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();
drop trigger if exists profiles_audit on public.profiles;
create trigger profiles_audit after insert or update or delete on public.profiles
  for each row execute function public.audit_row();

-- ------------------------------------------------------------------ login rate limiting
-- written and read only by the API with the service key (no policies: nobody else can touch it)
create table if not exists public.login_attempts (
  id    bigint generated always as identity primary key,
  email text not null,
  ip    text not null,
  ok    boolean not null,
  at    timestamptz not null default now()
);
create index if not exists login_attempts_idx on public.login_attempts (email, at desc);
create index if not exists login_attempts_ip_idx on public.login_attempts (ip, at desc);

-- ------------------------------------------------------------------ row-level security
alter table public.profiles       enable row level security;
alter table public.entries        enable row level security;
alter table public.revisions      enable row level security;
alter table public.audit_log      enable row level security;
alter table public.login_attempts enable row level security;

revoke all on public.profiles, public.entries, public.revisions, public.audit_log, public.login_attempts from anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.entries to authenticated;
grant select on public.revisions, public.audit_log to authenticated;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.staff_ok());
drop policy if exists profiles_write on public.profiles;
create policy profiles_write on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_super()) with check (id = auth.uid() or public.is_super());

drop policy if exists entries_read on public.entries;
create policy entries_read on public.entries for select to authenticated using (public.staff_ok());
drop policy if exists entries_insert on public.entries;
create policy entries_insert on public.entries for insert to authenticated with check (public.staff_ok());
drop policy if exists entries_update on public.entries;
create policy entries_update on public.entries for update to authenticated
  using (public.can_publish() or (public.app_role() = 'author' and author_id = auth.uid()))
  with check (public.can_publish() or (public.app_role() = 'author' and author_id = auth.uid()));
drop policy if exists entries_delete on public.entries;
create policy entries_delete on public.entries for delete to authenticated
  using (public.can_publish() or (public.app_role() = 'author' and author_id = auth.uid() and published is null));

drop policy if exists revisions_read on public.revisions;
create policy revisions_read on public.revisions for select to authenticated using (public.staff_ok());
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated using (public.staff_ok());

grant execute on function public.log_event(text, text) to authenticated;
revoke execute on function public.log_event(text, text) from anon;

-- ------------------------------------------------------------------ what the public site reads
-- The live version of an entry: a scheduled snapshot once its time has come, else the published one.
create or replace function public.live_data(e public.entries) returns jsonb
language sql stable as $$
  select case when e.status = 'scheduled' and e.scheduled_at <= now() then e.scheduled else e.published end
$$;

create or replace function public.is_shown(e public.entries) returns boolean
language sql stable as $$
  select e.visible and (e.show_from is null or e.show_from <= now()) and (e.show_until is null or e.show_until > now())
$$;

-- p_preview = true returns drafts instead (only for staff; anonymous callers always get published content)
create or replace function public.site_content(p_preview boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare prev boolean := p_preview and public.staff_ok();
begin
  return (
    with src as (
      select e.id, e.kind, e.key, e.sort_index, e.parent_id, e.created_at, e.updated_at, e.published_at,
             case when prev then e.draft else public.live_data(e) end as d,
             public.is_shown(e) as shown
      from public.entries e
      where e.kind <> 'setting' or e.key = 'site'
    ), live as (
      -- in preview, hidden items are kept and marked, so editors can see what is hidden
      select * from src where d is not null and (prev or shown)
    )
    select jsonb_build_object(
      'preview', prev,
      'version', coalesce((select max(updated_at) from public.entries), now()),
      'settings', coalesce((select d from live where kind = 'setting' and key = 'site'), '{}'::jsonb),
      'menus', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'parent', parent_id, 'sort', sort_index,
                          'hidden', not shown) || d order by sort_index, created_at)
                         from live where kind = 'menu_item'), '[]'::jsonb),
      'sections', coalesce((select jsonb_object_agg(key, d || jsonb_build_object('hidden', not shown))
                            from live where kind = 'section'), '{}'::jsonb),
      'hidden_sections', coalesce((select jsonb_agg(key) from src
                                   where kind = 'section' and not shown), '[]'::jsonb),
      'posts', coalesce((select jsonb_agg(d || jsonb_build_object('slug', key, 'sort', sort_index,
                           'published_at', coalesce(published_at, updated_at)) order by sort_index, published_at desc)
                         from live where kind = 'post'), '[]'::jsonb),
      'paper_fixes', coalesce((select jsonb_object_agg(key, d) from live where kind = 'paper_fix'), '{}'::jsonb),
      'problem_fixes', coalesce((select jsonb_object_agg(key, d) from live where kind = 'problem_fix'), '{}'::jsonb)
    )
  );
end $$;
grant execute on function public.site_content(boolean) to anon, authenticated;

-- ------------------------------------------------------------------ starting rows
insert into public.entries (kind, key, draft, published, status)
values ('setting', 'admin', '{"idle_minutes": 30}', '{"idle_minutes": 30}', 'published')
on conflict (kind, key) do nothing;
