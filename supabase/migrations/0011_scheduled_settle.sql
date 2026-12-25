-- Scheduled publishing, finished (Milestone 3, 2026-12-25).
--
-- Before this, a scheduled entry went live on the public site at its time (live_data() shows the scheduled
-- snapshot), but the entry itself stayed "scheduled" for ever: published was never set, published_at stayed
-- empty (so a first-time post showed the date it was last saved), and the admin panel kept calling it Scheduled.
--
-- * settle_scheduled(): moves every entry whose time has come to published. published becomes the scheduled
--   snapshot, published_at the time it was scheduled for, published_by whoever scheduled it, and the schedule is
--   cleared. Status becomes published, or draft when the draft was changed after scheduling (those changes are
--   still waiting). The admin API calls it as the signed-in staff member before it lists entries; until then
--   the public site already shows the right version, as before.
-- * entries_guard: lets that one move through for any staff role (it changes nothing the public does not already
--   see), records scheduled_by, and lets an author save a draft of a scheduled entry without dropping the
--   schedule (the scheduled snapshot is separate from the draft).
-- * site_content(): a post whose scheduled time has passed carries that time as its date, also before settling.
--
-- Run after 0001 to 0010, in the Supabase SQL editor (or supabase db query --remote -f). Safe to run again.

alter table public.entries add column if not exists scheduled_by uuid references public.profiles (id) on delete set null;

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

  -- a schedule whose time has come becomes the published version (settle_scheduled); nothing else may change
  if tg_op = 'UPDATE' and old.status = 'scheduled' and old.scheduled_at <= now()
     and new.published is not distinct from old.scheduled and new.scheduled is null and new.scheduled_at is null
     and new.status = (case when old.draft = old.scheduled then 'published' else 'draft' end)
     and new.draft is not distinct from old.draft and new.kind = old.kind and new.key = old.key
     and new.visible = old.visible and new.show_from is not distinct from old.show_from
     and new.show_until is not distinct from old.show_until and new.sort_index = old.sort_index
     and new.parent_id is not distinct from old.parent_id and new.author_id is not distinct from old.author_id then
    new.published_at := old.scheduled_at; new.published_by := old.scheduled_by; new.scheduled_by := null;
    new.created_at := old.created_at; new.updated_at := now();
    return new;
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
         or new.show_until is distinct from old.show_until or new.author_id is distinct from old.author_id
         or new.scheduled_by is distinct from old.scheduled_by then
        raise exception 'Authors cannot publish, schedule or change visibility' using errcode = '42501';
      end if;
    end if;
    -- an author's save keeps a schedule an editor set; otherwise authors only save drafts or send them for review
    if new.status not in ('draft', 'in_review')
       and not (tg_op = 'UPDATE' and old.status = 'scheduled' and new.status = 'scheduled') then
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
  -- who set the schedule, so the settled version is credited to them
  if new.scheduled is null then new.scheduled_by := null;
  elsif tg_op = 'INSERT' or new.scheduled is distinct from old.scheduled
        or new.scheduled_at is distinct from old.scheduled_at then
    new.scheduled_by := auth.uid();
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Staff only; returns how many entries went live. Runs the update as the caller, so the guard sees who it is.
create or replace function public.settle_scheduled() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.staff_ok() and not public.trusted_caller() then
    raise exception 'Not an active staff account' using errcode = '42501';
  end if;
  update public.entries
     set published = scheduled, scheduled = null, scheduled_at = null,
         status = case when draft = scheduled then 'published' else 'draft' end
   where status = 'scheduled' and scheduled_at <= now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.settle_scheduled() from public, anon;
grant execute on function public.settle_scheduled() to authenticated;

-- as in 0001, but a post whose schedule has come carries its scheduled time as its date
create or replace function public.site_content(p_preview boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare prev boolean := p_preview and public.staff_ok();
begin
  return (
    with src as (
      select e.id, e.kind, e.key, e.sort_index, e.parent_id, e.created_at, e.updated_at,
             case when e.status = 'scheduled' and e.scheduled_at <= now() then e.scheduled_at else e.published_at end
               as published_at,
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
