-- License packages (M-116): the admin defines packages (name, duration, modules, number of institutions),
-- and choosing one in the license form fills the form. Run after schema.sql and audit-log.sql; safe to run again.
-- A package is a template: a license keeps its own values, so changing or deleting a package never changes a license.
-- No prices and no payment here. Only the admin, signed in with two-factor, can read packages.
-- The site works without this file: the packages screen and the choice in the license form simply do not appear.
begin;

create table if not exists public.license_packages (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  months     integer not null check (months between 1 and 119),
  -- The names are checked against the real module list by admin_set_license, when a license is saved.
  modules    text[] not null default '{}' check (cardinality(modules) <= 60 and array_to_string(modules, ',', '?') ~ '^[a-z,]*$'),
  max_institutions integer not null check (max_institutions between 0 and 200),
  ready      boolean not null default false,          -- false = draft: not offered in the license form
  updated_at timestamptz not null default now(),
  check (not ready or cardinality(modules) > 0)
);
create unique index if not exists license_packages_name on public.license_packages (lower(name));
alter table public.license_packages enable row level security;
alter table public.license_packages force row level security;
revoke all on public.license_packages from public, anon, authenticated;   -- only through the functions below

create or replace function public.admin_list_packages() returns setof public.license_packages
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  return query select * from public.license_packages order by ready desc, max_institutions, months, name;
end $$;

-- pkg null = a new package
create or replace function public.admin_save_package(pkg uuid, pkg_name text, pkg_months integer, mods text[], pkg_max integer, pkg_ready boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare clean text[];
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct m order by m), '{}') into clean from unnest(coalesce(mods, '{}')) m;
  if exists (select 1 from public.license_packages where lower(name) = lower(btrim(pkg_name)) and id is distinct from pkg) then
    raise exception 'package name taken';
  end if;
  if pkg is null then
    if (select count(*) from public.license_packages) >= 50 then raise exception 'too many packages'; end if;
    insert into public.license_packages (name, months, modules, max_institutions, ready)
    values (btrim(pkg_name), pkg_months, clean, pkg_max, coalesce(pkg_ready, false));
  else
    update public.license_packages
       set name = btrim(pkg_name), months = pkg_months, modules = clean, max_institutions = pkg_max,
           ready = coalesce(pkg_ready, false), updated_at = now()
     where id = pkg;
    if not found then raise exception 'no such package'; end if;
  end if;
end $$;

create or replace function public.admin_delete_package(pkg uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  delete from public.license_packages where id = pkg;
end $$;

-- Audit log: which package and what happened to it. Changes from the SQL editor are not logged.
create or replace function public.audit_packages() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.license_packages%rowtype;
begin
  if auth.uid() is null then return null; end if;
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  perform public.audit_write(
    case tg_op when 'INSERT' then 'package_add' when 'UPDATE' then 'package_change' else 'package_delete' end,
    null, null, jsonb_build_object('package', r.name));
  return null;
end $$;
drop trigger if exists audit_packages on public.license_packages;
create trigger audit_packages after insert or update or delete on public.license_packages
  for each row execute function public.audit_packages();

revoke all on function public.audit_packages() from public, anon, authenticated;
revoke all on function public.admin_list_packages() from public, anon;
revoke all on function public.admin_save_package(uuid, text, integer, text[], integer, boolean) from public, anon;
revoke all on function public.admin_delete_package(uuid) from public, anon;
grant execute on function public.admin_list_packages() to authenticated;
grant execute on function public.admin_save_package(uuid, text, integer, text[], integer, boolean) to authenticated;
grant execute on function public.admin_delete_package(uuid) to authenticated;

commit;

-- Check: closed_to_users must be true.
select not has_table_privilege('authenticated', 'public.license_packages', 'select')
   and not has_function_privilege('anon', 'public.admin_list_packages()', 'execute') as closed_to_users,
  (select count(*) from public.license_packages) as packages;
