-- Does the license of an institution cover a day (M-157). The function supabase/functions/org-vault asks this before it saves a
-- school year that did not start yet, so that a year is not opened without a license for it. Run after orgs.sql; safe to run again.
-- Adds one function and changes nothing that is there. Install it before the function is deployed: without it a next year is refused.
--
-- An institution under an owner lives on the owner's license, and its people may not read the owner's row. So they get yes or no
-- here, only for an institution that they reach, and never the date itself.
begin;

create or replace function public.org_covers(target uuid, day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.org_access() a
                   join public.orgs o on o.id = a.org_id
                   left join public.orgs p on p.id = o.parent
                  where a.org_id = target and coalesce(p.license_until, o.license_until) >= day);
$$;
revoke all on function public.org_covers(uuid, date) from public, anon, authenticated, service_role;
grant execute on function public.org_covers(uuid, date) to authenticated;

commit;

-- Check: every column is true
select has_function_privilege('authenticated', 'public.org_covers(uuid, date)', 'execute') as members_may_ask,
       not has_function_privilege('anon', 'public.org_covers(uuid, date)', 'execute') as closed_to_visitors;
