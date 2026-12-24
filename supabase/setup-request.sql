-- First-entry wizard (M-083): which institutions a new user asks a license for. Run once, after schema.sql and
-- audit-log.sql; safe to run again. If account-data.sql was already installed, run it again after this file, so
-- that the export of an account includes the request. Adds one table, one trigger and functions; changes no row.
-- The request opens nothing. The admin sees it in the license form, and only the admin's approval opens a license.
-- The site works without this file: until it is installed, the wizard is not shown.
begin;

create table if not exists public.setup_requests (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  institutions jsonb not null check (jsonb_typeof(institutions) = 'array'),
  saves        integer not null default 1,
  updated_at   timestamptz not null default now()
);
alter table public.setup_requests enable row level security;
alter table public.setup_requests force row level security;
revoke all on public.setup_requests from public, anon, authenticated;
grant select on public.setup_requests to authenticated;
drop policy if exists "setup: read own or admin" on public.setup_requests;
create policy "setup: read own or admin" on public.setup_requests for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));
drop policy if exists "setup: require 2FA when enabled" on public.setup_requests;
create policy "setup: require 2FA when enabled" on public.setup_requests as restrictive for select to authenticated
  using ((select public.mfa_ok()));

-- The only writer. A pending user, for themselves; the list has the same shape and limits as in admin_set_license.
create or replace function public.submit_setup_request(insts jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare clean jsonb; old jsonb; n integer;
begin
  if auth.uid() is null or not public.mfa_ok()
     or not exists (select 1 from public.profiles where id = auth.uid() and status = 'pending') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if insts is null or jsonb_typeof(insts) <> 'array' or jsonb_array_length(insts) not between 1 and 200 then
    raise exception 'bad institutions';
  end if;
  if exists (select 1 from jsonb_array_elements(insts) e
              where ltrim(coalesce(e->>'code', ''), '0') !~ '^[0-9]{1,9}$'
                 or coalesce(e->>'amuta', '') !~ '^([0-9]{9})?$'
                 or char_length(btrim(coalesce(e->>'name', ''))) < 2) then
    raise exception 'bad institution code, name or association number';
  end if;
  select jsonb_agg(x order by x->>'amuta', x->>'code') into clean from (
    select distinct on (ltrim(e->>'code', '0'))
           jsonb_build_object('amuta',      coalesce(e->>'amuta', ''),
                              'amuta_name', left(btrim(coalesce(e->>'amuta_name', '')), 120),
                              'code',       ltrim(e->>'code', '0'),
                              'name',       left(btrim(e->>'name'), 120)) x
      from jsonb_array_elements(insts) e
     order by ltrim(e->>'code', '0')) s;
  select institutions, saves into old, n from public.setup_requests where user_id = auth.uid() for update;
  if old = clean then return; end if;
  if n >= 50 then raise exception 'setup request limit reached'; end if;
  insert into public.setup_requests as r (user_id, institutions) values (auth.uid(), clean)
  on conflict (user_id) do update set institutions = excluded.institutions, saves = r.saves + 1, updated_at = now();
  perform public.audit_write('setup_request', auth.uid(), null,   -- codes only, without names
    jsonb_build_object('institutions', jsonb_path_query_array(clean, '$[*].code')));
end $$;
revoke all on function public.submit_setup_request(jsonb) from public, anon;
grant execute on function public.submit_setup_request(jsonb) to authenticated;

-- Once the account is approved, the institutions are in the license and the request is no longer kept.
create or replace function public.setup_request_done() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.setup_requests where user_id = new.id;
  return null;
end $$;
revoke all on function public.setup_request_done() from public, anon, authenticated;
drop trigger if exists setup_request_done on public.profiles;
create trigger setup_request_done after update of status on public.profiles
  for each row when (new.status = 'approved' and old.status is distinct from new.status)
  execute function public.setup_request_done();

commit;

-- Check: one row, authenticated = true, anon = false.
select has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       has_function_privilege('anon', p.oid, 'execute') as anon
  from pg_proc p where p.oid = 'public.submit_setup_request(jsonb)'::regprocedure;
