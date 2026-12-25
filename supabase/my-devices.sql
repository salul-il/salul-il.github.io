-- The devices that are signed in to the user's own account, and signing one of them out (M-045).
-- Run once, after signins.sql (it uses signin_agent). Safe to run again. Until then the site shows only "sign out everywhere".
--
-- A user sees and ends only their own sign-ins. Whoever turned two-factor on needs a session that passed it, so a
-- stolen password alone neither shows the devices nor signs the owner out.
-- The session that asks must still be signed in: one that was already ended can neither look nor end others.
-- Ending a sign-in deletes its row, as Supabase does on sign-out: its refresh token goes with it. The access token it
-- already holds stays good until it expires, up to an hour.
-- To undo: drop function public.my_sessions(); drop function public.end_my_session(uuid);
begin;

create or replace function public.my_sessions() returns table (id uuid, since timestamptz, active_at timestamptz, agent text, ip text, mine boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or (auth.jwt()->>'aal' is distinct from 'aal2'
     and exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified'))
     or not exists (select 1 from auth.sessions s where s.user_id = auth.uid() and s.id::text = auth.jwt()->>'session_id') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select s.id, s.created_at, greatest(s.created_at, s.refreshed_at at time zone 'utc'), public.signin_agent(s.user_agent), host(s.ip),
           s.id::text = coalesce(auth.jwt()->>'session_id', '')
      from auth.sessions s
     where s.user_id = auth.uid() and (s.not_after is null or s.not_after > now())
     order by 6 desc, 3 desc limit 50;
end $$;

-- true: it was signed in, and now it is not. The session that asks is never ended here: that is a plain sign-out.
create or replace function public.end_my_session(target uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or (auth.jwt()->>'aal' is distinct from 'aal2'
     and exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified'))
     or not exists (select 1 from auth.sessions s where s.user_id = auth.uid() and s.id::text = auth.jwt()->>'session_id') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from auth.sessions s where s.id = target and s.user_id = auth.uid() and s.id::text is distinct from auth.jwt()->>'session_id';
  return found;
end $$;

revoke all on function public.my_sessions()        from public, anon;
revoke all on function public.end_my_session(uuid) from public, anon;
grant execute on function public.my_sessions()        to authenticated;
grant execute on function public.end_my_session(uuid) to authenticated;
commit;

-- Check: both columns are true.
select has_function_privilege('authenticated', 'public.my_sessions()', 'execute') and has_function_privilege('authenticated', 'public.end_my_session(uuid)', 'execute') as users_may,
       not has_function_privilege('anon', 'public.my_sessions()', 'execute') and not has_function_privilege('anon', 'public.end_my_session(uuid)', 'execute') as visitors_may_not;
