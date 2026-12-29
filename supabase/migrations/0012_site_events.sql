-- What visitors do on the site, as daily totals, for the Stats screen (2026-12-29, the owner's analytics brief:
-- "papers opened per month" is the main number).
--
-- * site_events: one row per day, event, key and staff flag, with a count. Nothing about the visitor is kept, so
--   the rows can stay for good. The events (sent by app.js and list.html through api/hit.js):
--     paper_opened      a paper opened from the Papers page or the simple list   key: the paper's file path (p.f)
--     problem_to_paper  a paper opened from one of its problems                  key: the paper's file path (p.f)
--     search            a search settled                                         key: papers_found, papers_none,
--                                                                                     problems_found or problems_none
--     theme             the theme in use when the site was opened                key: light or dark
--     install           the site installed as an app                             key: none
--     visit             a browser's first visit of the day                       key: new, or how long since its
--                                                                                     last visit: d1 (the day before),
--                                                                                     d7 (2-7 days), d30 (8-30), older
--   The search words are never sent. For visit, the browser keeps only the date of its last visit (app.js
--   countReturn()); nothing that identifies it is sent, so returning visitors are counted without following anyone.
--   A browser whose storage was cleared counts as new, and each device counts on its own.
-- * visit_uniques.events: a visitor's events that day. Like page views (500 a day), a visitor counts at most 300
--   events a day, so a script calling this in a loop cannot inflate the figures by much. The row is the one
--   record_visit() keeps (a day's salted hash, cleared after 35 days); an event alone does not count a visit.
-- * admin_stats(): as in 0009, with the new figures under "use".
--
-- Run after 0001 to 0011, in the Supabase SQL editor (or supabase db query --remote -f). Safe to run again.

alter table public.visit_uniques add column if not exists events integer not null default 0;

create table if not exists public.site_events (
  day   date not null,
  name  text not null check (name in ('paper_opened', 'problem_to_paper', 'search', 'theme', 'install', 'visit')),
  key   text not null default '' check (char_length(key) <= 240),
  staff boolean not null default false,
  n     integer not null default 0 check (n >= 0),
  primary key (day, name, key, staff)
);
alter table public.site_events enable row level security;
revoke all on public.site_events from anon, authenticated;

-- one event. The key must fit its event; anything else is refused.
create or replace function public.record_event(p_name text, p_key text, p_hash text, p_staff boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare n int; today date := (now() at time zone 'Asia/Dhaka')::date; st boolean := coalesce(p_staff, false); k text := coalesce(p_key, '');
begin
  if p_name is null or p_name not in ('paper_opened', 'problem_to_paper', 'search', 'theme', 'install', 'visit') then
    raise exception 'bad event' using errcode = '22023';
  end if;
  if (p_name in ('paper_opened', 'problem_to_paper') and k !~ '^(BdMO|BdPhO)/[A-Za-z0-9 ''+._/-]{1,220}\.pdf$')
     or (p_name = 'search' and k not in ('papers_found', 'papers_none', 'problems_found', 'problems_none'))
     or (p_name = 'theme' and k not in ('light', 'dark'))
     or (p_name = 'install' and k <> '')
     or (p_name = 'visit' and k not in ('new', 'd1', 'd7', 'd30', 'older')) then
    raise exception 'bad key' using errcode = '22023';
  end if;
  if p_hash is null or char_length(p_hash) < 16 or char_length(p_hash) > 128 then raise exception 'bad visitor' using errcode = '22023'; end if;
  insert into public.visit_uniques as v (day, hash, staff, hits, events) values (today, p_hash, st, 0, 1)
  on conflict (day, hash, staff) do update set events = v.events + 1
  returning events into n;
  if n > 300 then return; end if;
  insert into public.site_events as e (day, name, key, staff, n) values (today, p_name, k, st, 1)
  on conflict (day, name, key, staff) do update set n = e.n + 1;
end $$;
revoke all on function public.record_event(text, text, text, boolean) from public;
grant execute on function public.record_event(text, text, text, boolean) to anon, authenticated;

-- as in 0009, with "use": papers opened (7 days, 30 days, all time, per day for 30 days, per month for 12 months,
-- the most opened in 30 days), searches, themes, installs and new or returning visitors, all for visitors only;
-- staff's papers apart.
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
  ), months as (
    select generate_series(date_trunc('month', today) - interval '11 months', date_trunc('month', today), interval '1 month')::date as m
  ), opened as (
    select day, key, staff, n from public.site_events where name in ('paper_opened', 'problem_to_paper')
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
        'visitors_all', (select coalesce(sum(visitors), 0) from public.visit_days where staff))),
    'use', jsonb_build_object(
      'since',           (select min(day) from public.site_events),
      'papers_7',        (select coalesce(sum(n), 0) from opened where day > today - 7 and not staff),
      'papers_30',       (select coalesce(sum(n), 0) from opened where day > today - 30 and not staff),
      'papers_all',      (select coalesce(sum(n), 0) from opened where not staff),
      'from_problem_30', (select coalesce(sum(n), 0) from public.site_events where name = 'problem_to_paper' and day > today - 30 and not staff),
      'staff_papers_30', (select coalesce(sum(n), 0) from opened where day > today - 30 and staff),
      'papers_by_day',   (select jsonb_agg(jsonb_build_array(d.day, (select coalesce(sum(n), 0) from opened o where o.day = d.day and not o.staff)) order by d.day) from days d),
      'papers_by_month', (select jsonb_agg(jsonb_build_array(to_char(m.m, 'YYYY-MM'),
                            (select coalesce(sum(n), 0) from opened o where date_trunc('month', o.day) = m.m and not o.staff)) order by m.m) from months m),
      'top_papers',      (select coalesce(jsonb_agg(jsonb_build_array(key, t) order by t desc, key), '[]'::jsonb)
                          from (select key, sum(n) t from opened where day > today - 30 and not staff group by key order by sum(n) desc, key limit 20) p),
      'searches_30',     (select coalesce(jsonb_object_agg(key, t), '{}'::jsonb)
                          from (select key, sum(n) t from public.site_events where name = 'search' and day > today - 30 and not staff group by key) s),
      'themes_30',       (select coalesce(jsonb_object_agg(key, t), '{}'::jsonb)
                          from (select key, sum(n) t from public.site_events where name = 'theme' and day > today - 30 and not staff group by key) s),
      'installs_30',     (select coalesce(sum(n), 0) from public.site_events where name = 'install' and day > today - 30 and not staff),
      'installs_all',    (select coalesce(sum(n), 0) from public.site_events where name = 'install' and not staff),
      'returns_30',      (select coalesce(jsonb_object_agg(key, t), '{}'::jsonb)
                          from (select key, sum(n) t from public.site_events where name = 'visit' and day > today - 30 and not staff group by key) s),
      'returns_by_month', (select jsonb_agg(jsonb_build_array(to_char(m.m, 'YYYY-MM'),
                            (select coalesce(sum(n), 0) from public.site_events e where e.name = 'visit' and e.key = 'new' and date_trunc('month', e.day) = m.m and not e.staff),
                            (select coalesce(sum(n), 0) from public.site_events e where e.name = 'visit' and e.key <> 'new' and date_trunc('month', e.day) = m.m and not e.staff)) order by m.m) from months m))
  ) into r;
  return r;
end $$;
revoke all on function public.admin_stats() from public;
grant execute on function public.admin_stats() to authenticated;
