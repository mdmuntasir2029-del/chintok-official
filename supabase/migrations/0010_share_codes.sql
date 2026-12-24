-- Shared sets: a code to type as well as a link, a new link and code on request, and an account to open either
-- (2026-12-24, owner: "make sure worksheets can be shared using links OR a set code that can be refreshed. Links OR
-- codes require an account to work from now.").
--
-- * code: six characters from 32 that cannot be mixed up (no 0, O, 1 or I), so about 1 in a thousand million; one
--   per set, unique. Sets shared before this migration are given one here. api/account.js makes the codes of new
--   sets, and new ones on "New link and code", which changes the set's id (its link) as well: the old link and the
--   old code both stop working.
-- * Opening a set by its link or its code now needs a learner account: get_shared_set() is no longer open to anon,
--   and get_shared_set_by_code() is for signed-in users only. api/account.js calls both as the signed-in learner.
--
-- Run after 0001 to 0009, in the Supabase SQL editor (or supabase db query --remote -f). Safe to run again.

create or replace function public.new_share_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    c := '';
    for i in 1..6 loop c := c || substr(a, 1 + floor(random() * 32)::int, 1); end loop;
    exit when not exists (select 1 from public.shared_sets where code = c);
  end loop;
  return c;
end $$;
revoke all on function public.new_share_code() from public;
grant execute on function public.new_share_code() to authenticated;   -- the column default runs as the learner

alter table public.shared_sets add column if not exists code text;
update public.shared_sets set code = public.new_share_code() where code is null;
alter table public.shared_sets alter column code set default public.new_share_code();
alter table public.shared_sets alter column code set not null;
alter table public.shared_sets drop constraint if exists shared_sets_code_ok;
alter table public.shared_sets add constraint shared_sets_code_ok check (code ~ '^[A-HJ-NP-Z2-9]{6}$');
create unique index if not exists shared_sets_code_idx on public.shared_sets (code);

-- the owner changes a set's id and code ("New link and code"); the row policy keeps it to their own sets
grant update (id, code) on public.shared_sets to authenticated;

-- reading a set: signed-in users only
create or replace function public.get_shared_set(p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'code', code, 'title', title, 'kind', kind, 'items', items, 'view', view, 'created_at', created_at)
  from public.shared_sets where id = p_id
$$;
revoke all on function public.get_shared_set(text) from public, anon;
grant execute on function public.get_shared_set(text) to authenticated;

create or replace function public.get_shared_set_by_code(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'code', code, 'title', title, 'kind', kind, 'items', items, 'view', view, 'created_at', created_at)
  from public.shared_sets where code = upper(p_code)
$$;
revoke all on function public.get_shared_set_by_code(text) from public, anon;
grant execute on function public.get_shared_set_by_code(text) to authenticated;
