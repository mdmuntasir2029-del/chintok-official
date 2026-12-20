-- Milestone 2: the media library (2026-12-20).
-- Pictures staff upload for posts and page sections: PNG, JPEG, WebP or GIF, up to 5 MB each. They live in the
-- public bucket "media" (anyone can view a file whose address they have; nobody can list the bucket), uploaded
-- through one-time signed links the admin API makes. This table keeps what the panel shows about each file.
-- Who may do what: every active staff member may upload and see the library; Editors and Super Admins may
-- delete any file, Authors only their own. Every upload, change and delete is in the audit log.

create table if not exists public.media (
  id          uuid primary key default gen_random_uuid(),
  path        text not null unique check (path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$'),
  name        text not null check (length(name) between 1 and 160),
  mime        text not null check (mime in ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
  size        integer not null check (size between 1 and 5242880),
  width       integer check (width between 1 and 20000),
  height      integer check (height between 1 and 20000),
  alt         text not null default '' check (length(alt) <= 300),
  uploaded    boolean not null default false,          -- true once the file is really in the bucket
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists media_created_idx on public.media (created_at desc);

revoke all on public.media from anon, authenticated;
grant select, insert, update, delete on public.media to authenticated;
alter table public.media enable row level security;
drop policy if exists media_read on public.media;
create policy media_read on public.media for select to authenticated using (public.staff_ok());
drop policy if exists media_insert on public.media;
create policy media_insert on public.media for insert to authenticated
  with check (public.staff_ok() and uploaded_by = auth.uid());
drop policy if exists media_update on public.media;
create policy media_update on public.media for update to authenticated
  using (public.staff_ok()) with check (public.staff_ok());
drop policy if exists media_delete on public.media;
create policy media_delete on public.media for delete to authenticated
  using (public.staff_ok() and (public.can_publish() or uploaded_by = auth.uid()));

-- only the alt text and the "arrived" mark may change after upload; the file itself is replaced by uploading anew
create or replace function public.media_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.trusted_caller() then return new; end if;
  if new.path is distinct from old.path or new.name is distinct from old.name or new.mime is distinct from old.mime
     or new.size is distinct from old.size or new.uploaded_by is distinct from old.uploaded_by or new.created_at is distinct from old.created_at then
    raise exception 'Only the description of a file can be changed' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists media_guard on public.media;
create trigger media_guard before update on public.media for each row execute function public.media_guard();

-- the audit log names a media row by its file name (audit_row() from migration 0001, with one branch added)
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
  elsif tg_table_name = 'media' then
    summ := coalesce(new.name, old.name);
  end if;
  insert into public.audit_log (actor_id, actor_email, action, entity, entity_id, summary, before, after)
  values (auth.uid(), public.actor_email(), act, tg_table_name, ent_id, summ, b, a);
  return null;
end $$;
drop trigger if exists media_audit on public.media;
create trigger media_audit after insert or update or delete on public.media
  for each row execute function public.audit_row();

-- the public bucket (5 MB, pictures only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;
