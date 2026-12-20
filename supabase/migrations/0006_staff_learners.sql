-- 0006: every staff member also has a learner account (owner, 2026-12-20: "so that they can easily view the site
-- as a normal user").
--
-- It is a separate auth user, never the staff login itself: an emailed code would otherwise open a staff account
-- without its password and two-step sign-in. api/admin.js ('POST learner/open') makes it on first use, with
-- app_metadata.kind = 'learner' (so handle_new_user() gives it no staff profile and it never passes staff_ok())
-- and app_metadata.staff_of = the staff member's id. Only the service key can set app_metadata.
--
-- Two changes to the database:
-- 1. Learners never keep a staff profile. Supabase makes a user first and writes its app_metadata (kind =
--    'learner') in a second step, so handle_new_user() (0004) did not see the mark yet and gave every learner an
--    inactive Author profile: they showed under Users as "Inactive". A trigger now removes that profile as soon as
--    the account is marked a learner, and this migration removes the ones already made. Only a profile that was
--    never activated is removed: no staff member loses access by a metadata change.
-- 2. The Stats screen leaves staff members' own learner accounts out of the learner figures.

create or replace function public.drop_learner_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_app_meta_data ->> 'kind', '') = 'learner' then
    delete from public.profiles where id = new.id and not active;
  end if;
  return null;
end $$;
revoke all on function public.drop_learner_profile() from public;
drop trigger if exists learner_no_profile on auth.users;
create trigger learner_no_profile after update of raw_app_meta_data on auth.users
  for each row execute function public.drop_learner_profile();

delete from public.profiles p using auth.users u
  where u.id = p.id and coalesce(u.raw_app_meta_data ->> 'kind', '') = 'learner' and not p.active;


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
