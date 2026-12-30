-- Two more limits on the shared rows of an institution (org_items, M-061). Run after orgs.sql; safe to run again, and running
-- orgs.sql again does not touch it. Adds a function, a trigger and an index. No existing row, permission or function changes.
--   * One person keeps up to 5,000 rows in one institution, so that nobody alone fills the 20,000 of everybody.
--   * Pay is never kept here, not even by a request that does not come from the site: it belongs only to the encrypted cards.
begin;

create index if not exists org_items_author on public.org_items (org_id, created_by);

create or replace function public.org_items_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.module = 'salary' then
    raise exception 'pay is not kept here' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and auth.uid() is not null
     and (select count(*) from public.org_items i where i.org_id = new.org_id and i.created_by = auth.uid()) >= 5000 then
    raise exception 'row limit reached';
  end if;
  return new;
end $$;
revoke all on function public.org_items_limits() from public, anon, authenticated, service_role;
drop trigger if exists org_items_limits on public.org_items;
create trigger org_items_limits before insert or update on public.org_items
  for each row execute function public.org_items_limits();

commit;

-- Check: every column is true
select exists (select 1 from pg_trigger where tgrelid = 'public.org_items'::regclass and tgname = 'org_items_limits' and tgenabled = 'O') as limits_on,
       not has_function_privilege('authenticated', 'public.org_items_limits()', 'execute') as closed,
       not exists (select 1 from public.org_items where module = 'salary') as no_pay_rows;
