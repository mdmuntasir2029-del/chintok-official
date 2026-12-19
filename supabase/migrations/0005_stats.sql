-- Visit counts and the admin panel's Stats screen.
--
-- Visits are counted by the site itself (api/hit.js), with no cookies and no outside service:
--   site_visits    one row per day and page (the part of the address after #, up to the first "-"), with its
--                  number of views. Nothing about the visitor is kept here.
--   visit_uniques  one row per day and visitor, where the visitor is a hash of the address and browser made with
--                  a salt that changes every day (api/hit.js), so the same person cannot be followed from one day
--                  to the next. Rows older than 35 days are deleted as new visits arrive.
-- record_visit() is the one way in (anon, through the API). admin_stats() gives staff the totals; it reads
-- auth.users, so it runs as its owner and checks that the caller is active staff first.
--
-- Run after 0001 to 0004, in the Supabase SQL editor. Safe to run again.

create table if not exists public.site_visits (
  day   date not null,
  page  text not null check (page ~ '^[a-z]{1,24}$'),
  views integer not null default 0,
  primary key (day, page)
);
alter table public.site_visits enable row level security;
revoke all on public.site_visits from anon, authenticated;

create table if not exists public.visit_uniques (
  day   date not null,
  hash  text not null check (char_length(hash) between 16 and 128),
  hits  integer not null default 0,
  primary key (day, hash)
);
alter table public.visit_uniques enable row level security;
revoke all on public.visit_uniques from anon, authenticated;

-- one page view. A visitor counts at most 500 views a day, so a script that calls this in a loop cannot
-- inflate the figures by much. Returns nothing.
create or replace function public.record_visit(p_page text, p_hash text) returns void
language plpgsql security definer set search_path = public as $$
declare n int; today date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if p_page is null or p_page !~ '^[a-z]{1,24}$' then raise exception 'bad page' using errcode = '22023'; end if;
  if p_hash is null or char_length(p_hash) < 16 or char_length(p_hash) > 128 then raise exception 'bad visitor' using errcode = '22023'; end if;
  insert into public.visit_uniques as v (day, hash, hits) values (today, p_hash, 1)
  on conflict (day, hash) do update set hits = v.hits + 1
  returning hits into n;
  if n > 500 then return; end if;
  insert into public.site_visits as s (day, page, views) values (today, p_page, 1)
  on conflict (day, page) do update set views = s.views + 1;
  -- about one call in a hundred clears visitors older than 35 days
  if random() < 0.01 then delete from public.visit_uniques where day < today - 35; end if;
end $$;
revoke all on function public.record_visit(text, text) from public;
grant execute on function public.record_visit(text, text) to anon, authenticated;

-- everything the Stats screen shows, for active staff only. Days are counted in Bangladesh time.
create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Dhaka')::date; r jsonb;
begin
  if not public.staff_ok() then raise exception 'staff only' using errcode = '42501'; end if;
  with learners as (
    select u.id, (u.created_at at time zone 'Asia/Dhaka')::date as joined,
           coalesce(u.raw_app_meta_data ->> 'verified', '') <> 'false' and u.email_confirmed_at is not null as proved
    from auth.users u where coalesce(u.raw_app_meta_data ->> 'kind', '') = 'learner'
  ), days as (
    select generate_series(today - 29, today, interval '1 day')::date as day
  )
  select jsonb_build_object(
    'today', today,
    'learners', jsonb_build_object(
      'total',    (select count(*) from learners where proved),
      'pending',  (select count(*) from learners where not proved),
      'new_7',    (select count(*) from learners where proved and joined > today - 7),
      'new_30',   (select count(*) from learners where proved and joined > today - 30),
      'active_7', (select count(*) from public.learner_data d join learners l on l.id = d.user_id where l.proved and d.updated_at > now() - interval '7 days'),
      'active_30',(select count(*) from public.learner_data d join learners l on l.id = d.user_id where l.proved and d.updated_at > now() - interval '30 days'),
      'by_day',   (select jsonb_agg(jsonb_build_array(d.day, (select count(*) from learners l where l.proved and l.joined = d.day)) order by d.day) from days d)),
    'staff', (select coalesce(jsonb_object_agg(role, n), '{}'::jsonb) from (select role::text, count(*) n from public.profiles where active group by role) s),
    'shared_sets', (select count(*) from public.shared_sets),
    'reports', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from public.picture_reports group by status) s),
    'submissions', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from public.paper_submissions group by status) s),
    'visits', jsonb_build_object(
      'by_day', (select jsonb_agg(jsonb_build_array(d.day,
                   (select coalesce(sum(views), 0) from public.site_visits v where v.day = d.day),
                   (select count(*) from public.visit_uniques u where u.day = d.day)) order by d.day) from days d),
      'pages',  (select coalesce(jsonb_agg(jsonb_build_array(page, n) order by n desc), '[]'::jsonb)
                 from (select page, sum(views) n from public.site_visits where day > today - 30 group by page) p),
      'views_7',     (select coalesce(sum(views), 0) from public.site_visits where day > today - 7),
      'views_30',    (select coalesce(sum(views), 0) from public.site_visits where day > today - 30),
      'visitors_7',  (select count(*) from public.visit_uniques where day > today - 7),
      'visitors_30', (select count(*) from public.visit_uniques where day > today - 30))
  ) into r;
  return r;
end $$;
revoke all on function public.admin_stats() from public;
grant execute on function public.admin_stats() to authenticated;
