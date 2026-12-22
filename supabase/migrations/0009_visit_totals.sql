-- All-time visit totals, and staff counted apart from visitors, for the Stats screen (2026-12-23, owner: "where can
-- i see total visits made to the site?", then "separate admin and normal visitor too").
--
-- * Staff apart: every count now carries a staff flag. api/hit.js sets it when the browser holds a staff session
--   (the admin panel's cookies, or a staff member's own learner account). It is a label for the figures, not a
--   security check: someone faking it only moves their own visits from one column to the other. Visits counted
--   before this migration cannot be told apart; they stay with the visitors.
-- * All-time totals: site_visits keeps page views for good, but visit_uniques (one row per visitor and day) is
--   cleared after 35 days. visit_days keeps only the number of visitors each day, for good: record_visit() adds one
--   when a visitor's first page view of the day comes in. It is filled first from the visitor rows still there;
--   counting began on 19 December 2026 (migration 0005), so on 23 December 2026 none had been cleared yet.
--
-- Run after 0001 to 0008, in the Supabase SQL editor. Safe to run again: a day's count never goes down.

alter table public.site_visits   add column if not exists staff boolean not null default false;
alter table public.visit_uniques add column if not exists staff boolean not null default false;
alter table public.site_visits   drop constraint if exists site_visits_pkey;
alter table public.site_visits   add primary key (day, page, staff);
alter table public.visit_uniques drop constraint if exists visit_uniques_pkey;
alter table public.visit_uniques add primary key (day, hash, staff);

create table if not exists public.visit_days (
  day      date not null,
  staff    boolean not null default false,
  visitors integer not null default 0 check (visitors >= 0),
  primary key (day, staff)
);
alter table public.visit_days enable row level security;
revoke all on public.visit_days from anon, authenticated;

insert into public.visit_days (day, staff, visitors)
  select day, staff, count(*) from public.visit_uniques group by day, staff
on conflict (day, staff) do update set visitors = greatest(public.visit_days.visitors, excluded.visitors);

-- as in 0005, with the staff flag (left out, it means a visitor) and the day's visitor count.
-- The two-argument version is replaced; calls without p_staff still work.
drop function if exists public.record_visit(text, text);
create or replace function public.record_visit(p_page text, p_hash text, p_staff boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare n int; today date := (now() at time zone 'Asia/Dhaka')::date; st boolean := coalesce(p_staff, false);
begin
  if p_page is null or p_page !~ '^[a-z]{1,24}$' then raise exception 'bad page' using errcode = '22023'; end if;
  if p_hash is null or char_length(p_hash) < 16 or char_length(p_hash) > 128 then raise exception 'bad visitor' using errcode = '22023'; end if;
  insert into public.visit_uniques as v (day, hash, staff, hits) values (today, p_hash, st, 1)
  on conflict (day, hash, staff) do update set hits = v.hits + 1
  returning hits into n;
  if n = 1 then
    insert into public.visit_days as d (day, staff, visitors) values (today, st, 1)
    on conflict (day, staff) do update set visitors = d.visitors + 1;
  end if;
  if n > 500 then return; end if;
  insert into public.site_visits as s (day, page, staff, views) values (today, p_page, st, 1)
  on conflict (day, page, staff) do update set views = s.views + 1;
  -- about one call in a hundred clears visitors older than 35 days (their daily count stays in visit_days)
  if random() < 0.01 then delete from public.visit_uniques where day < today - 35; end if;
end $$;
revoke all on function public.record_visit(text, text, boolean) from public;
grant execute on function public.record_visit(text, text, boolean) to anon, authenticated;

-- as in 0006; the visit figures are now the visitors' alone, with since, views_all and visitors_all added,
-- and the same figures for staff under visits.staff
create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Dhaka')::date; r jsonb;
begin
  if not public.staff_ok() then raise exception 'staff only' using errcode = '42501'; end if;
  with learners as (
    select u.id, (u.created_at at time zone 'Asia/Dhaka')::date as joined,
           coalesce(u.raw_app_meta_data ->> 'verified', '') <> 'false' and u.email_confirmed_at is not null as proved
    from auth.users u where coalesce(u.raw_app_meta_data ->> 'kind', '') = 'learner'
      and coalesce(u.raw_app_meta_data ->> 'staff_of', '') = ''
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
                   (select coalesce(sum(views), 0) from public.site_visits v where v.day = d.day and not v.staff),
                   (select coalesce(sum(visitors), 0) from public.visit_days u where u.day = d.day and not u.staff),
                   (select coalesce(sum(visitors), 0) from public.visit_days u where u.day = d.day and u.staff)) order by d.day) from days d),
      'pages',  (select coalesce(jsonb_agg(jsonb_build_array(page, n) order by n desc), '[]'::jsonb)
                 from (select page, sum(views) n from public.site_visits where day > today - 30 and not staff group by page) p),
      'since',        (select min(day) from public.site_visits),
      'views_7',      (select coalesce(sum(views), 0) from public.site_visits where day > today - 7 and not staff),
      'views_30',     (select coalesce(sum(views), 0) from public.site_visits where day > today - 30 and not staff),
      'views_all',    (select coalesce(sum(views), 0) from public.site_visits where not staff),
      'visitors_7',   (select coalesce(sum(visitors), 0) from public.visit_days where day > today - 7 and not staff),
      'visitors_30',  (select coalesce(sum(visitors), 0) from public.visit_days where day > today - 30 and not staff),
      'visitors_all', (select coalesce(sum(visitors), 0) from public.visit_days where not staff),
      'staff', jsonb_build_object(
        'since',        (select min(day) from public.visit_days where staff),
        'views_7',      (select coalesce(sum(views), 0) from public.site_visits where day > today - 7 and staff),
        'views_30',     (select coalesce(sum(views), 0) from public.site_visits where day > today - 30 and staff),
        'views_all',    (select coalesce(sum(views), 0) from public.site_visits where staff),
        'visitors_7',   (select coalesce(sum(visitors), 0) from public.visit_days where day > today - 7 and staff),
        'visitors_30',  (select coalesce(sum(visitors), 0) from public.visit_days where day > today - 30 and staff),
        'visitors_all', (select coalesce(sum(visitors), 0) from public.visit_days where staff)))
  ) into r;
  return r;
end $$;
revoke all on function public.admin_stats() from public;
grant execute on function public.admin_stats() to authenticated;
