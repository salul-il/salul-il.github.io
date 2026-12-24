-- Tightens table permissions on a database that already exists (version 1.5.3). Run once; safe to run again.
-- schema.sql already includes all of this. Changes permissions only: no data is touched.
begin;

-- New tables start with no permissions for site users; each table grants only what it needs.
alter default privileges in schema public revoke all on tables from anon, authenticated;

-- Items: exactly the four actions the site uses.
revoke all on public.items from anon, authenticated;
grant select, insert, update, delete on public.items to authenticated;

-- Profiles: same two-factor rule as items and activity_log.
drop policy if exists "profiles: require 2FA when enabled" on public.profiles;
create policy "profiles: require 2FA when enabled" on public.profiles as restrictive for select to authenticated
  using ((select public.mfa_ok()));

commit;

-- Check: items has only SELECT, INSERT, UPDATE, DELETE; profiles only SELECT; no rows for anon.
select c.relname as "table", a.grantee::regrole as "role", string_agg(a.privilege_type, ', ' order by a.privilege_type) as permissions
  from pg_class c cross join lateral aclexplode(c.relacl) a
 where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
   and a.grantee in ('anon'::regrole, 'authenticated'::regrole)
 group by 1, 2 order by 1, 2;
