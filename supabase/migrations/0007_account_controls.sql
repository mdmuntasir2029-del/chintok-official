-- 0007: a Super Admin can ban, unban, disable and re-enable any account, staff or learner, and set its password
-- (owner, 2026-12-20). The bans and passwords themselves go through Supabase's admin API (api/admin.js,
-- 'POST accounts/block' and 'POST accounts/password'); this migration adds what that API cannot do: end every
-- session of one user, so a ban, a disabled account or a new password takes effect on every device.
--
-- Only the service key may call it, and api/admin.js calls it only for a Super Admin who has finished two-step
-- sign-in. Access tokens already handed out stay valid until they expire (an hour at most); no new ones are given.

create or replace function public.end_user_sessions(p_user uuid) returns integer
language plpgsql security definer set search_path = public, auth as $$
declare n integer;
begin
  delete from auth.refresh_tokens where user_id = p_user::text;
  delete from auth.sessions where user_id = p_user;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.end_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.end_user_sessions(uuid) to service_role;
