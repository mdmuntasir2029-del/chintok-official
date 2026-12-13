-- Visitors' reports of a wrong problem picture (the "Report a problem with this picture" link under every problem).
-- Visitors never touch the table: the public API (api/report.js) calls report_picture(), which checks the values and
-- the rate limits. Staff read the reports and mark them handled in the admin panel (row-level security below).

create table if not exists public.picture_reports (
  id          bigint generated always as identity primary key,
  picture     text not null check (picture ~ '^[A-Za-z0-9_-]{1,160}\.webp$'),   -- the picture's file name (= problem id)
  kind        text not null check (kind in ('cut_off', 'wrong_problem', 'shows_answer', 'hard_to_read', 'other')),
  note        text check (note is null or char_length(note) <= 500),
  ip_hash     text not null,                                                     -- a hash of the sender's address, only for rate limits
  status      text not null default 'new' check (status in ('new', 'fixed', 'not_a_fault')),
  created_at  timestamptz not null default now(),
  handled_by  uuid references public.profiles (id),
  handled_at  timestamptz
);
create index if not exists picture_reports_new_idx on public.picture_reports (status, created_at desc);
create index if not exists picture_reports_ip_idx on public.picture_reports (ip_hash, created_at desc);

alter table public.picture_reports enable row level security;
revoke all on public.picture_reports from anon, authenticated;
grant select, update on public.picture_reports to authenticated;

drop policy if exists picture_reports_read on public.picture_reports;
create policy picture_reports_read on public.picture_reports for select to authenticated using (public.staff_ok());
drop policy if exists picture_reports_update on public.picture_reports;
create policy picture_reports_update on public.picture_reports for update to authenticated
  using (public.staff_ok()) with check (public.staff_ok());

-- staff may change only the status; who handled it and when are filled in here
create or replace function public.picture_reports_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.trusted_caller() then return new; end if;
  if new.picture is distinct from old.picture or new.kind is distinct from old.kind or new.note is distinct from old.note
     or new.ip_hash is distinct from old.ip_hash or new.created_at is distinct from old.created_at then
    raise exception 'Only the status of a report can be changed.' using errcode = '42501';
  end if;
  new.handled_by := case when new.status = 'new' then null else auth.uid() end;
  new.handled_at := case when new.status = 'new' then null else now() end;
  return new;
end $$;
drop trigger if exists picture_reports_guard on public.picture_reports;
create trigger picture_reports_guard before update on public.picture_reports
  for each row execute function public.picture_reports_guard();

-- the one way in for visitors. Limits: 10 reports an hour from one address, one report per picture per address a day,
-- 500 reports a day in all (a flood cannot fill the table). Returns 'ok', 'duplicate' or raises 'rate_limited'.
create or replace function public.report_picture(p_picture text, p_kind text, p_note text, p_ip_hash text) returns text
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
  if exists (select 1 from public.picture_reports where ip_hash = p_ip_hash and picture = p_picture
             and created_at > now() - interval '1 day') then
    return 'duplicate';
  end if;
  insert into public.picture_reports (picture, kind, note, ip_hash)
  values (p_picture, p_kind, nullif(btrim(coalesce(p_note, '')), ''), p_ip_hash);
  return 'ok';
end $$;
revoke all on function public.report_picture(text, text, text, text) from public;
grant execute on function public.report_picture(text, text, text, text) to anon, authenticated;
