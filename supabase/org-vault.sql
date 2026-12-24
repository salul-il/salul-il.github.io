-- Working data of an institution, kept encrypted and shared by whoever is allowed (M-077): suppliers and payees, staff, yearly budgets, transfers.
-- Run after orgs.sql and audit-log.sql; safe to run again. Adds new tables and functions only.
-- It is OFF after this file runs: vault_config has no row, and every function that touches records refuses.
--
-- How it is protected:
--   * This database never sees the data and never holds the key. The function supabase/functions/org-vault encrypts and
--     decrypts, and only it has the master key. Here there are ciphertexts, and for each institution one data key that is
--     itself encrypted with the master key. A leaked table or backup is unreadable.
--   * The function calls with the signed-in user's own token, so org_access() decides here, as for every other record.
--     It has no other power: it does not use the service key.
--   * The function also sends a secret (the gate), so records are not read or written around it. Only its SHA-256 is here.
--   * Everybody needs two-factor, staff included. The system admin has no access to the records of an institution.
--   * Every opening is logged before the data leaves, and the institution's managers can read that log.
--   * Erasing deletes the institution's key too, so its records in old backups can no longer be read.
-- What it does not protect from: whoever controls the Supabase account can replace the function or read its secrets.
begin;

create table if not exists public.vault_config (
  single  boolean primary key default true check (single),
  enabled boolean not null default false,
  gate    text not null check (gate ~ '^[0-9a-f]{64}$')   -- SHA-256 of the function's secret MOSDIT_VAULT_GATE
);
create table if not exists public.vault_keys (
  org_id     uuid primary key references public.orgs(id) on delete restrict,
  wrapped    text not null check (wrapped ~ '^k1\.[0-9A-Za-z]{1,12}\.[0-9A-Za-z_-]{16}\.[0-9A-Za-z_-]{64}$'),
  created_at timestamptz not null default now()
);
create table if not exists public.vault_records (
  id         uuid primary key,
  org_id     uuid not null references public.orgs(id) on delete restrict,
  module     text not null check (module in ('payees','team','budgets','transfers')),
  rev        integer not null default 1,
  body       text not null check (body   ~ '^v1\.[0-9A-Za-z_-]{16}\.[0-9A-Za-z_-]{22,}$' and char_length(body)   <= 12000),   -- shown in the list
  secret     text not null check (secret ~ '^v1\.[0-9A-Za-z_-]{16}\.[0-9A-Za-z_-]{22,}$' -- identity, bank, salary, history of the account, and the whole of a yearly budget
             and char_length(secret) <= case module when 'budgets' then 400000 else 32000 end),
  idx        text not null default '' check (idx ~ '^([0-9A-Za-z_-]{43})?$'),   -- keyed hash of the identity number, to find duplicates
  created_by uuid, created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now()
);
create index if not exists vault_records_org on public.vault_records (org_id, module);
create table if not exists public.vault_log (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  org_id  uuid not null,
  module  text not null,
  actor   uuid,
  action  text not null,
  records uuid[] not null default '{}',   -- which cards, never what is in them
  n       integer not null default 0
);
create index if not exists vault_log_org on public.vault_log (org_id, id desc);
create index if not exists vault_log_actor on public.vault_log (actor, at);
create index if not exists vault_log_at on public.vault_log (at);

do $$
declare t text;
begin
  foreach t in array array['vault_config','vault_keys','vault_records','vault_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- The same list as in orgs.sql, for a database where orgs.sql ran before these modules existed.
create or replace function public.org_known_modules() returns text[]
language sql immutable set search_path = '' as $$
  select array['budget','mitar','strength','vacation','tln','staff','timetable','ofek','salary','docs','loan','vat','dates','custom',
               'expenses','upkeep','payees','team','budgets','transfers'];
$$;

-- The kinds of records kept here
create or replace function public.vault_modules() returns text[]
language sql immutable set search_path = '' as $$ select array['payees','team','budgets','transfers'] $$;

-------------------------------------------------------------------------------
-- Internal helpers. Not callable from the site.
-------------------------------------------------------------------------------
-- What the signed-in user may do with this kind of record here. No row = nothing.
create or replace function public.vault_access(target uuid, mod text)
returns table (can_write boolean, manages boolean)
language sql stable security definer set search_path = '' as $$
  select a.can_write, exists (select 1 from public.org_reach() r where r.org_id = a.org_id and r.role = 'manager')
    from public.org_access() a
   where a.org_id = target and a.module = mod and mod = any (public.vault_modules())
     and coalesce(auth.jwt()->>'aal', '') = 'aal2';
$$;

-- Refuses unless the feature is on, the caller is our function, and the user may do this.
create or replace function public.vault_check(gate_secret text, target uuid, mod text, writing boolean) returns void
language plpgsql stable security definer set search_path = '' as $$
declare w boolean;
begin
  if not exists (select 1 from public.vault_config c where c.enabled
                    and c.gate = encode(sha256(convert_to(coalesce(gate_secret, ''), 'UTF8')), 'hex')) then
    raise exception 'vault closed' using errcode = '42501';
  end if;
  select a.can_write into w from public.vault_access(target, mod) a;
  if not found or (writing and not w) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end $$;

-- The only writer of the log. Keeps 24 months, as the sign-in log does.
create or replace function public.vault_note(target uuid, mod text, act text, ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.vault_log where at < now() - interval '24 months';
  insert into public.vault_log (org_id, module, actor, action, records, n)
  values (target, mod, auth.uid(), act, case when act = 'list' then '{}' else ids end, coalesce(cardinality(ids), 0));
$$;

-------------------------------------------------------------------------------
-- For the function only: each takes its secret, and works as the signed-in user.
-------------------------------------------------------------------------------
-- The institution's encrypted data key. The function offers a new one; it is kept only when there is none yet.
create or replace function public.vault_key(gate_secret text, target uuid, mod text, fresh text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform public.vault_check(gate_secret, target, mod, true);
  insert into public.vault_keys (org_id, wrapped) values (target, fresh) on conflict (org_id) do nothing;
  return (select k.wrapped from public.vault_keys k where k.org_id = target);
end $$;

-- The same data key under a new master key. The records do not change.
create or replace function public.vault_rewrap(gate_secret text, target uuid, mod text, was text, fresh text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.vault_check(gate_secret, target, mod, false);
  update public.vault_keys set wrapped = fresh where org_id = target and wrapped = was;
end $$;

-- The list, without identity numbers, bank details or salaries. Repeated opening within ten minutes is one line in the log.
create or replace function public.vault_list(gate_secret text, target uuid, mod text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ids uuid[];
begin
  perform public.vault_check(gate_secret, target, mod, false);
  select coalesce(array_agg(r.id), '{}') into ids from public.vault_records r where r.org_id = target and r.module = mod;
  if not exists (select 1 from public.vault_log l where l.actor = auth.uid() and l.org_id = target and l.module = mod
                    and l.action = 'list' and l.at > now() - interval '10 minutes') then
    perform public.vault_note(target, mod, 'list', ids);
  end if;
  return jsonb_build_object('wrapped', (select k.wrapped from public.vault_keys k where k.org_id = target),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'rev', r.rev, 'body', r.body, 'at', r.updated_at,
                                                          'by', coalesce(p.full_name, ''))), '[]')
               from public.vault_records r left join public.profiles p on p.id = r.updated_by
              where r.org_id = target and r.module = mod));
end $$;

-- The hidden fields of the chosen cards. why: view, edit, pay, or export (managers only; everything, with the list fields).
create or replace function public.vault_open(gate_secret text, target uuid, mod text, ids uuid[], why text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare found_ uuid[];
begin
  perform public.vault_check(gate_secret, target, mod, coalesce(why, '') = 'edit');
  if coalesce(why, '') not in ('view','edit','pay','export') then raise exception 'bad request'; end if;
  if why = 'export' and not (select a.manages from public.vault_access(target, mod) a) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select coalesce(array_agg(r.id), '{}') into found_ from public.vault_records r
   where r.org_id = target and r.module = mod and (why = 'export' or r.id = any (ids));
  if (select coalesce(sum(l.n), 0) from public.vault_log l where l.actor = auth.uid() and l.at > now() - interval '1 day'
         and l.action in ('view','edit','pay')) + cardinality(found_) > 2000 and why <> 'export' then
    raise exception 'daily limit reached' using errcode = '42501';
  end if;
  if why = 'export' and (select count(*) from public.vault_log l where l.actor = auth.uid() and l.at > now() - interval '1 day'
         and l.action = 'export') >= 20 then
    raise exception 'daily limit reached' using errcode = '42501';
  end if;
  perform public.vault_note(target, mod, why, found_);
  return jsonb_build_object('wrapped', (select k.wrapped from public.vault_keys k where k.org_id = target),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'rev', r.rev, 'secret', r.secret)
                                       || case when why = 'export' then jsonb_build_object('body', r.body) else '{}' end), '[]')
               from public.vault_records r where r.id = any (found_)));
end $$;

-- Adds and changes cards, all or none. A row without rev is new; with rev it must still be the version the user saw.
-- secret null = the hidden fields did not change.
create or replace function public.vault_save(gate_secret text, target uuid, mod text, wrapped_seen text, rows_in jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x jsonb; out_ jsonb := '[]'; added uuid[] := '{}'; changed uuid[] := '{}'; one uuid; v integer; i text;
begin
  perform public.vault_check(gate_secret, target, mod, true);
  if jsonb_typeof(rows_in) is distinct from 'array' or jsonb_array_length(rows_in) not between 1 and 200 then
    raise exception 'bad request';
  end if;
  -- locked, so that an institution cannot be erased in the middle, and nothing is saved under a key that is gone
  perform 1 from public.vault_keys k where k.org_id = target and k.wrapped = wrapped_seen for update;
  if not found then raise exception 'key changed'; end if;
  for x in select * from jsonb_array_elements(rows_in) loop
    one := (x->>'id')::uuid; i := coalesce(x->>'idx', '');
    if x->>'rev' is null then
      insert into public.vault_records (id, org_id, module, body, secret, idx, created_by, updated_by)
      values (one, target, mod, x->>'body', x->>'secret', i, auth.uid(), auth.uid());
      v := 1; added := added || one;
    else
      update public.vault_records r
         set body = x->>'body', secret = coalesce(x->>'secret', r.secret), idx = case when x->>'secret' is null then r.idx else i end,
             rev = r.rev + 1, updated_by = auth.uid(), updated_at = now()
       where r.id = one and r.org_id = target and r.module = mod and r.rev = (x->>'rev')::integer
      returning r.rev, r.idx into v, i;
      if not found then raise exception 'changed meanwhile'; end if;
      changed := changed || one;
    end if;
    out_ := out_ || jsonb_build_object('id', one, 'rev', v, 'same',
      (select count(*) from public.vault_records r where i <> '' and r.org_id = target and r.module = mod and r.idx = i and r.id <> one));
  end loop;
  if (select count(*) from public.vault_records r where r.org_id = target and r.module = mod) > 5000 then
    raise exception 'row limit reached';
  end if;
  if added   <> '{}' then perform public.vault_note(target, mod, 'add', added); end if;
  if changed <> '{}' then perform public.vault_note(target, mod, 'change', changed); end if;
  return out_;
end $$;

-------------------------------------------------------------------------------
-- For the site
-------------------------------------------------------------------------------
-- What to show. on = false: nothing of this appears on the site.
create or replace function public.vault_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not exists (select 1 from public.vault_config c where c.enabled) or not public.mfa_ok()
    then jsonb_build_object('on', false)
    else jsonb_build_object('on', true,
      'need_2fa', coalesce(auth.jwt()->>'aal', '') <> 'aal2' and exists (
         select 1 from public.org_members m
           join public.profiles u on u.id = m.user_id and u.status = 'approved'
           join public.orgs o on (o.id = m.org_id or o.parent = m.org_id) and o.active
          where m.user_id = auth.uid() and (m.valid_until is null or m.valid_until >= public.today_il())
            and o.modules && public.vault_modules() and (m.role = 'manager' or m.perms ?| public.vault_modules())),
      'orgs', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'module', a.module,
                       'can_write', v.can_write, 'manages', v.manages) order by o.name, o.id), '[]')
                 from public.org_access() a join public.orgs o on o.id = a.org_id
                cross join lateral public.vault_access(a.org_id, a.module) v))
  end;
$$;

create or replace function public.vault_delete(target uuid, mod text, ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare gone uuid[];
begin
  if not coalesce((select a.can_write from public.vault_access(target, mod) a), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  with d as (delete from public.vault_records r where r.org_id = target and r.module = mod and r.id = any (ids) returning r.id)
  select coalesce(array_agg(d.id), '{}') into gone from d;
  if gone <> '{}' then perform public.vault_note(target, mod, 'delete', gone); end if;
  return cardinality(gone);
end $$;

-- Everything of one institution, with its key. A manager there, or the system admin (when a contract ends). Works also when
-- the feature is off. The log stays.
create or replace function public.vault_erase(target uuid, confirm_name text) returns integer
language plpgsql security definer set search_path = '' as $$
declare cnt integer;
begin
  if not (public.is_admin() or (coalesce(auth.jwt()->>'aal', '') = 'aal2'
          and exists (select 1 from public.org_reach() r where r.org_id = target and r.role = 'manager'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.orgs o where o.id = target and o.name = btrim(coalesce(confirm_name, ''))) then
    raise exception 'name does not match';
  end if;
  perform 1 from public.vault_keys k where k.org_id = target for update;
  delete from public.vault_records where org_id = target;
  get diagnostics cnt = row_count;
  delete from public.vault_keys where org_id = target;
  insert into public.vault_log (org_id, module, actor, action, n) values (target, '', auth.uid(), 'erase', cnt);
  perform public.audit_write('vault_erase', auth.uid(), null, jsonb_build_object('org', target, 'rows', cnt));
  return cnt;
end $$;

-- Who opened and changed what, for the managers of the institution.
create or replace function public.vault_history(target uuid, mod text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce((select a.manages from public.vault_access(target, mod) a), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(z.j), '[]') from (
    select jsonb_build_object('at', l.at, 'action', l.action, 'n', l.n, 'by', coalesce(p.full_name, ''),
                              'records', case when l.n <= 20 then to_jsonb(l.records) else '[]' end) as j
      from public.vault_log l left join public.profiles p on p.id = l.actor
     where l.org_id = target and l.module in (mod, '') order by l.id desc limit 500) z);
end $$;

-------------------------------------------------------------------------------
-- Permissions
-------------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname like 'vault\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.proname not in ('vault_access','vault_check','vault_note','vault_modules') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
revoke all on function public.org_known_modules() from public, anon;
grant execute on function public.org_known_modules() to authenticated;

commit;

-- Check: is_off is true until the feature is switched on; the other columns are always true.
select not exists (select 1 from public.vault_config where enabled) as is_off,
       (select bool_and(relrowsecurity and relforcerowsecurity) from pg_class where oid in
         ('public.vault_config'::regclass, 'public.vault_keys'::regclass, 'public.vault_records'::regclass, 'public.vault_log'::regclass)) as tables_protected,
       not exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and table_name like 'vault\_%'
         and grantee in ('anon','authenticated','service_role','PUBLIC')) as tables_closed,
       (select not bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p
         where p.pronamespace = 'public'::regnamespace and p.proname like 'vault\_%') as closed_to_visitors,
       not has_function_privilege('authenticated', 'public.vault_note(uuid, text, text, uuid[])', 'execute') as helpers_closed;
