-- Makes two-factor mandatory for admins on a database that already exists (version 1.4.7). Run once; safe to run again.
-- schema.sql already includes this. Changes one check only: no data is touched, and nobody is locked out:
-- an admin without two-factor can still sign in, and the site sends them to the set-up screen.
-- Run it after the site version 1.4.7 is live, so that screen exists.
-- To undo: run the same function with "role = 'admin' or license_until >= public.today_il()" as the last condition.
begin;

-- Approved, and the license has not expired. Admins have no expiry, but must be signed in with
-- two-factor (aal2): an admin who has not turned it on yet reaches only their own profile row,
-- which is what the site needs in order to send them to the set-up screen.
create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and status = 'approved'
                    and case when role = 'admin' then coalesce(auth.jwt()->>'aal', '') = 'aal2'
                             else license_until >= public.today_il() end);
$$;

revoke all on function public.is_approved() from public, anon;
grant execute on function public.is_approved() to authenticated;

commit;

-- Check: every admin, and whether two-factor is already on.
select p.email, exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified') as two_factor_on
  from public.profiles p where p.role = 'admin' order by 1;
