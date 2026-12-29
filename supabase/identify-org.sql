-- The number of an owner or of an institution, filled in by its own manager (M-083). Run once, after orgs.sql; safe to
-- run again. Adds one function; changes no row.
-- An organization that the system admin opened without its number gets it from the manager, at the first entry.
-- Only a missing number can be filled: a number that is already there, the name and the license are changed by the admin.
-- The site works without this file: until it is installed, the manager is not asked.
begin;

-- target = null answers true: this is how the site knows that the file is installed.
-- The name does not begin with org_, because orgs.sql closes every such function that it does not know.
create or replace function public.identify_org(target uuid, reg_number text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare o public.orgs%rowtype; n text := btrim(coalesce(reg_number, ''));
begin
  if target is null then return true; end if;
  if not exists (select 1 from public.org_managed() m where m.org_id = target) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into o from public.orgs where id = target for update;
  if (case o.kind when 'owner' then o.reg_no else o.code end) <> '' then
    raise exception 'number already set' using errcode = '42501';
  end if;
  if o.kind = 'owner' then
    if n !~ '^[0-9]{9}$' then raise exception 'bad number'; end if;
    update public.orgs set reg_no = n where id = target;
  else
    n := ltrim(n, '0');
    if n !~ '^[0-9]{1,9}$' then raise exception 'bad number'; end if;
    update public.orgs set code = n where id = target;
  end if;
  return true;
end $$;
revoke all on function public.identify_org(uuid, text) from public, anon;
grant execute on function public.identify_org(uuid, text) to authenticated;

commit;

-- Check: one row, authenticated = true, anon = false.
select has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       has_function_privilege('anon', p.oid, 'execute') as anon
  from pg_proc p where p.oid = 'public.identify_org(uuid, text)'::regprocedure;
