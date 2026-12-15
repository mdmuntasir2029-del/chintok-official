-- Visitors can also report that a problem's topic tags are wrong, from the same "Report a mistake" button.
-- The reports stay in picture_reports (one list for staff), which gains:
--   problem  the problem as the public site names it: "<paper file>#<category>#P<number>" (or "#pos<number>" when
--            its printed number could not be read). The archive's own ids are staff-only, so they are not used here.
--   topics   for a wrong-topic report, the topics the visitor thinks it should have (optional).
-- A report now needs a picture or a problem: problems without a picture can be reported too.
-- Visitors still never touch the table; they go through report_problem(), with the same limits as before.

alter table public.picture_reports alter column picture drop not null;
alter table public.picture_reports add column if not exists problem text
  check (problem is null or problem ~ '^(BdMO|BdPhO)/[A-Za-z0-9 ''+._/-]{1,200}\.pdf#[A-Za-z]{1,20}#(P|pos)[0-9]{1,3}$');
alter table public.picture_reports add column if not exists topics text[]
  check (topics is null or (cardinality(topics) between 1 and 8
         and array_to_string(topics, ',') ~ '^[A-Za-z]{2,40}(/[a-z_]{2,40})?(,[A-Za-z]{2,40}(/[a-z_]{2,40})?)*$'));

alter table public.picture_reports drop constraint if exists picture_reports_kind_check;
alter table public.picture_reports add constraint picture_reports_kind_check
  check (kind in ('cut_off', 'wrong_problem', 'shows_answer', 'hard_to_read', 'wrong_topic', 'other'));
alter table public.picture_reports drop constraint if exists picture_reports_target_check;
alter table public.picture_reports add constraint picture_reports_target_check check (
  picture is not null or problem is not null);
-- a complaint about the picture needs the picture; one about the topics needs the problem; only those carry topics
alter table public.picture_reports drop constraint if exists picture_reports_kind_target_check;
alter table public.picture_reports add constraint picture_reports_kind_target_check check (
  (kind not in ('cut_off', 'wrong_problem', 'shows_answer', 'hard_to_read') or picture is not null)
  and (kind <> 'wrong_topic' or problem is not null)
  and (topics is null or kind = 'wrong_topic'));
create index if not exists picture_reports_problem_idx on public.picture_reports (problem) where problem is not null;

-- staff may still change only the status
create or replace function public.picture_reports_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.trusted_caller() then return new; end if;
  if new.picture is distinct from old.picture or new.problem is distinct from old.problem or new.kind is distinct from old.kind
     or new.note is distinct from old.note or new.topics is distinct from old.topics
     or new.ip_hash is distinct from old.ip_hash or new.created_at is distinct from old.created_at then
    raise exception 'Only the status of a report can be changed.' using errcode = '42501';
  end if;
  new.handled_by := case when new.status = 'new' then null else auth.uid() end;
  new.handled_at := case when new.status = 'new' then null else now() end;
  return new;
end $$;

-- the one way in for visitors now. Limits as report_picture(): 10 reports an hour from one address, 500 a day in all,
-- and one report per problem (or picture) per address a day for each of the two sorts, the picture and the topics.
-- Returns 'ok', 'duplicate' or raises 'rate_limited'.
create or replace function public.report_problem(p_picture text, p_problem text, p_kind text, p_note text, p_topics text[], p_ip_hash text)
returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_ip_hash is null or char_length(p_ip_hash) < 16 or char_length(p_ip_hash) > 128 then
    raise exception 'bad sender' using errcode = '22023';
  end if;
  select count(*) into n from public.picture_reports where ip_hash = p_ip_hash and created_at > now() - interval '1 hour';
  if n >= 10 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  select count(*) into n from public.picture_reports where created_at > now() - interval '1 day';
  if n >= 500 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  if exists (select 1 from public.picture_reports
             where ip_hash = p_ip_hash and created_at > now() - interval '1 day'
               and coalesce(problem, picture) = coalesce(p_problem, p_picture)
               and (kind = 'wrong_topic') = (p_kind = 'wrong_topic')) then
    return 'duplicate';
  end if;
  insert into public.picture_reports (picture, problem, kind, note, topics, ip_hash)
  values (p_picture, p_problem, p_kind, nullif(btrim(coalesce(p_note, '')), ''),
          case when p_topics is null or cardinality(p_topics) = 0 then null else p_topics end, p_ip_hash);
  return 'ok';
end $$;
revoke all on function public.report_problem(text, text, text, text, text[], text) from public;
grant execute on function public.report_problem(text, text, text, text, text[], text) to anon, authenticated;
