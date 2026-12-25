-- Working data of an institution, kept encrypted and shared by whoever is allowed (M-077): suppliers and payees, staff, yearly
-- budgets, transfers, the timetable, the pupils' list, absences, estimates, bank balances and parents' payments. A teacher sees only their own hours of the timetable (M-158).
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
--   * Erasing deletes the institution's key too.
--   * A deleted card waits in vault_trash, still encrypted, and can be returned. One person cannot empty a whole kind of record.
-- What it does not protect from: whoever controls the Supabase account can replace the function or read its secrets.
begin;

create table if not exists public.vault_config (
  single  boolean primary key default true check (single),
  enabled boolean not null default false,
  gate    text not null check (gate ~ '^[0-9a-f]{64}$'),  -- SHA-256 of the function's secret MOSDIT_VAULT_GATE
  purge   boolean not null default false                  -- whether vault_bin_purge() deletes for good what waited long enough
);
create table if not exists public.vault_keys (
  org_id     uuid primary key references public.orgs(id) on delete restrict,
  wrapped    text not null check (wrapped ~ '^k1\.[0-9A-Za-z]{1,12}\.[0-9A-Za-z_-]{16}\.[0-9A-Za-z_-]{64}$'),
  created_at timestamptz not null default now()
);
-- A fingerprint of each master key that was used here, so that another key under the same id is refused and no data key is lost
create table if not exists public.vault_marks (
  kid  text primary key,
  mark text not null check (mark ~ '^[0-9A-Za-z_-]{43}$'),
  at   timestamptz not null default now()
);
create table if not exists public.vault_records (
  id         uuid primary key,
  org_id     uuid not null references public.orgs(id) on delete restrict,
  module     text not null check (module in ('payees','team','budgets','transfers','schedule','pupils','absences','forecasts','banks','fees')),
  rev        integer not null default 1,
  body       text not null check (body   ~ '^v1\.[0-9A-Za-z_-]{16}\.[0-9A-Za-z_-]{22,}$' and char_length(body)   <= 12000),   -- shown in the list
  secret     text not null check (secret ~ '^v1\.[0-9A-Za-z_-]{16}\.[0-9A-Za-z_-]{22,}$' -- identity, bank, salary, history of the account, and the whole of a budget, a timetable, absences, an estimate or a list of parents' payments
             and char_length(secret) <= case when module in ('budgets','schedule','absences','forecasts','banks','fees') then 400000 else 32000 end),
  idx        text not null default '' check (idx ~ '^([0-9A-Za-z_-]{43})?$'),   -- keyed hash of the identity number, to find duplicates
  nidx       text not null default '' check (nidx ~ '^([0-9A-Za-z_-]{43})?$'),  -- the same for the name of a payee, for a card without a number
  created_by uuid, created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now()
);
-- These are parts of one document (a month, a list), so a part may not exist twice, also when two people add it at the same moment
create unique index if not exists vault_records_part on public.vault_records (org_id, module, idx) where module in ('absences','forecasts','banks','fees');
create index if not exists vault_records_org on public.vault_records (org_id, module);
-- The recycle bin: a deleted card is moved here as it is. It is a table of its own, so that nothing that reads the records can
-- show a deleted one. batch: what was deleted together, and is returned together. whole: a whole kind, by two people.
create table if not exists public.vault_trash (
  id         uuid primary key,
  org_id     uuid not null references public.orgs(id) on delete restrict,
  module     text not null,
  rev        integer not null,
  body       text not null,
  secret     text not null,
  idx        text not null,
  nidx       text not null,
  created_by uuid, created_at timestamptz not null,
  updated_by uuid, updated_at timestamptz not null,
  deleted_by uuid, deleted_at timestamptz not null default now(),
  batch      uuid not null,
  whole      boolean not null default false
);
create index if not exists vault_trash_org on public.vault_trash (org_id, module, deleted_at desc);
create index if not exists vault_trash_batch on public.vault_trash (batch);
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
-- Which person of the timetable a signed-in member is. person is a random id from inside the encrypted timetable, so nothing here
-- tells anything about anybody. Only a manager of the institution writes it: it decides whose hours a teacher sees.
create table if not exists public.vault_people (
  org_id  uuid not null references public.orgs(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  person  text not null check (person ~ '^[a-z0-9]{1,12}$'),
  set_by  uuid,
  set_at  timestamptz not null default now(),
  primary key (org_id, user_id),
  unique (org_id, person)
);

-- A request to erase everything of an institution (module '') or to move one whole kind to the bin, waiting for another person
create table if not exists public.vault_erasures (
  org_id   uuid not null references public.orgs(id) on delete cascade,
  module   text not null default '',
  asked_by uuid not null,
  asked_at timestamptz not null default now(),
  primary key (org_id, module)
);

do $$
declare t text;
begin
  foreach t in array array['vault_config','vault_keys','vault_marks','vault_records','vault_trash','vault_log','vault_people','vault_erasures'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- The same list as in orgs.sql, for a database where orgs.sql ran before these modules existed.
create or replace function public.org_known_modules() returns text[]
language sql immutable set search_path = '' as $$
  select array['budget','mitar','strength','vacation','tln','staff','timetable','ofek','salary','docs','loan','vat','dates','custom',
               'expenses','upkeep','payees','team','budgets','transfers','schedule','pupils','myschedule','absences','forecasts','banks','fees'];
$$;

-- The kinds of records kept here
create or replace function public.vault_modules() returns text[]
language sql immutable set search_path = '' as $$ select array['payees','team','budgets','transfers','schedule','pupils','absences','forecasts','banks','fees'] $$;

-- The fields of permission that this file opens: the records, and a teacher's own hours, which are cut out of the timetable
create or replace function public.vault_fields() returns text[]
language sql immutable set search_path = '' as $$ select public.vault_modules() || 'myschedule'::text $$;

-------------------------------------------------------------------------------
-- Internal helpers. Not callable from the site.
-------------------------------------------------------------------------------
-- What the signed-in user may do with this kind of record here. No row = nothing.
create or replace function public.vault_access(target uuid, mod text)
returns table (can_write boolean, manages boolean)
language sql stable security definer set search_path = '' as $$
  select a.can_write, exists (select 1 from public.org_reach() r where r.org_id = a.org_id and r.role = 'manager')
    from public.org_access() a
   where a.org_id = target and a.module = mod and mod = any (public.vault_fields())
     and coalesce(auth.jwt()->>'aal', '') = 'aal2'
     -- the system admin may invite anybody, so being invited by an admin does not open the records to an admin
     and (not exists (select 1 from public.profiles u where u.id = auth.uid() and u.role = 'admin')
          or exists (select 1 from public.org_members m join public.orgs o on m.org_id in (o.id, o.parent)
                       join public.profiles b on b.id = m.added_by and b.role <> 'admin'
                      where o.id = target and m.user_id = auth.uid()));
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
-- Remembers the fingerprint of a master key at its first use, and refuses a different key under the same id.
create or replace function public.vault_marked(wrapped text, seen text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.vault_marks (kid, mark) values (split_part(wrapped, '.', 2), seen) on conflict (kid) do nothing;
  if not exists (select 1 from public.vault_marks m where m.kid = split_part(wrapped, '.', 2) and m.mark = seen) then
    raise exception 'wrong master key';
  end if;
end $$;

-- The institution's encrypted data key. The function offers a new one; it is kept only when there is none yet.
create or replace function public.vault_key(gate_secret text, target uuid, mod text, fresh text, mark text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform public.vault_check(gate_secret, target, mod, true);
  perform public.vault_marked(fresh, mark);
  insert into public.vault_keys (org_id, wrapped) values (target, fresh) on conflict (org_id) do nothing;
  return (select k.wrapped from public.vault_keys k where k.org_id = target);
end $$;

-- The same data key under a new master key. The records do not change.
create or replace function public.vault_rewrap(gate_secret text, target uuid, mod text, was text, fresh text, mark text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.vault_check(gate_secret, target, mod, false);
  perform public.vault_marked(fresh, mark);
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

-- For a change: the cards as they are now. The function uses them to keep what the browser may not decide (the last digits in the
-- list, the change of account that waits, the history), and returns nothing of them. me: the name for the history.
create or replace function public.vault_before(gate_secret text, target uuid, mod text, ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.vault_check(gate_secret, target, mod, true);
  return jsonb_build_object('me', (select p.full_name from public.profiles p where p.id = auth.uid()),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'rev', r.rev, 'body', r.body, 'secret', r.secret)), '[]')
               from public.vault_records r where r.org_id = target and r.module = mod and r.id = any (ids)));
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
  if why = 'export' and exists (select 1 from public.profiles p where p.id = auth.uid()
                                   and coalesce(to_jsonb(p)->'export_blocked' ? 'download', false)) then   -- export-control.sql
    raise exception 'export blocked' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('vault_open ' || auth.uid(), 0));   -- so that requests at the same moment are counted
  select coalesce(array_agg(r.id), '{}') into found_ from public.vault_records r
   where r.org_id = target and r.module = mod and (why = 'export' or r.id = any (ids));
  if found_ = '{}' then   -- nothing was opened: no line, so that the log cannot be filled with empty ones
    return jsonb_build_object('wrapped', null, 'rows', '[]'::jsonb);
  end if;
  -- the pupils' list is opened whole for working on it, so it is counted apart: three times the list, and not less than the rest
  if (select coalesce(sum(l.n), 0) from public.vault_log l where l.actor = auth.uid() and l.at > now() - interval '1 day'
         and l.action in ('view','edit','pay') and (l.module = 'pupils') = (mod = 'pupils')) + cardinality(found_)
     > (case when mod = 'pupils' then greatest(2000, 3 * (select count(*) from public.vault_records r where r.org_id = target and r.module = mod)) else 2000 end)
     and why <> 'export' then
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
-- secret null = the hidden fields did not change. known: the cards that a payee's account was compared with. If another card of that
-- payee was saved in between, nothing is saved and the user tries again.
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
      insert into public.vault_records (id, org_id, module, body, secret, idx, nidx, created_by, updated_by)
      values (one, target, mod, x->>'body', x->>'secret', i, coalesce(x->>'nidx', ''), auth.uid(), auth.uid())
      on conflict do nothing;
      if not found then raise exception 'changed meanwhile'; end if;   -- somebody else added the same part
      -- the browser makes the id, so an id that is in the bin is not used again: the deleted card could not be restored, nor the new one deleted
      if exists (select 1 from public.vault_trash b where b.id = one) then raise exception 'changed meanwhile'; end if;
      v := 1; added := added || one;
    else
      update public.vault_records r
         set body = x->>'body', secret = coalesce(x->>'secret', r.secret), idx = case when x->>'secret' is null then r.idx else i end,
             nidx = coalesce(x->>'nidx', ''),
             rev = r.rev + 1, updated_by = auth.uid(), updated_at = now()
       where r.id = one and r.org_id = target and r.module = mod and r.rev = (x->>'rev')::integer
      returning r.rev, r.idx into v, i;
      if not found then raise exception 'changed meanwhile'; end if;
      changed := changed || one;
    end if;
    out_ := out_ || jsonb_build_object('id', one, 'rev', v, 'same',
      (select count(*) from public.vault_records r where i <> '' and r.org_id = target and r.module = mod and r.idx = i and r.id <> one));
  end loop;
  if exists (with j as (select y->>'idx' as idx, y->>'nidx' as nidx, y->'known' as known from jsonb_array_elements(rows_in) y where jsonb_typeof(y->'known') = 'array'),
                  o as (select r.id, r.idx, r.nidx from public.vault_records r where r.org_id = target and r.module = mod and r.id <> all (added || changed))
             select 1 from j join o on o.idx = j.idx and o.idx <> '' where not j.known ? o.id::text
             union all
             select 1 from j join o on o.nidx = j.nidx and o.nidx <> '' where not j.known ? o.id::text) then
    raise exception 'changed meanwhile';
  end if;
  if (select count(*) from public.vault_records r where r.org_id = target and r.module = mod) > 5000 then
    raise exception 'row limit reached';
  end if;
  if (select coalesce(sum(pg_column_size(r.body)::bigint + pg_column_size(r.secret)), 0) from public.vault_records r where r.org_id = target) > 60000000 then
    raise exception 'row limit reached';   -- 60 MB for an institution, so that one cannot fill the database of all
  end if;
  if (select coalesce(sum(pg_column_size(b.body)::bigint + pg_column_size(b.secret)), 0) from public.vault_trash b where b.org_id = target) > 60000000 then
    raise exception 'bin full';            -- and as much again in the bin. Deleting always works, and adding waits
  end if;
  if added   <> '{}' then perform public.vault_note(target, mod, 'add', added); end if;
  if changed <> '{}' then perform public.vault_note(target, mod, 'change', changed); end if;
  return out_;
end $$;

-- For a teacher: the timetables of the institution, and which person in them is the signed-in user. The function opens them and
-- returns only that person's hours. No link: no timetable leaves here at all.
create or replace function public.vault_mine(gate_secret text, target uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare who text; ids uuid[];
begin
  perform public.vault_check(gate_secret, target, 'myschedule', false);
  select p.person into who from public.vault_people p where p.org_id = target and p.user_id = auth.uid();
  if who is null then return jsonb_build_object('person', null, 'rows', '[]'::jsonb); end if;
  select coalesce(array_agg(r.id), '{}') into ids from public.vault_records r where r.org_id = target and r.module = 'schedule';
  if not exists (select 1 from public.vault_log l where l.actor = auth.uid() and l.org_id = target and l.module = 'myschedule'
                    and l.action = 'mine' and l.at > now() - interval '10 minutes') then
    perform public.vault_note(target, 'myschedule', 'mine', ids);
  end if;
  return jsonb_build_object('person', who, 'wrapped', (select k.wrapped from public.vault_keys k where k.org_id = target),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'body', r.body, 'secret', r.secret)), '[]')
               from public.vault_records r where r.id = any (ids)));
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
            and o.modules && public.vault_fields() and (m.role = 'manager' or m.perms ?| public.vault_fields())),
      -- the fields that two-factor would open, so that the site offers only them
      'waiting', case when coalesce(auth.jwt()->>'aal', '') = 'aal2' then '[]'::jsonb else (
         select coalesce(jsonb_agg(distinct f.x), '[]') from public.org_members m
           join public.profiles u on u.id = m.user_id and u.status = 'approved'
           join public.orgs o on (o.id = m.org_id or o.parent = m.org_id) and o.active
          cross join lateral unnest(o.modules) f(x)
          where m.user_id = auth.uid() and (m.valid_until is null or m.valid_until >= public.today_il())
            and f.x = any (public.vault_fields()) and (m.perms ? f.x or (m.role = 'manager' and f.x <> 'myschedule'))) end,
      'orgs', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'code', o.code, 'module', a.module,
                       'can_write', v.can_write, 'manages', v.manages) order by o.name, o.id), '[]')
                 from public.org_access() a join public.orgs o on o.id = a.org_id
                cross join lateral public.vault_access(a.org_id, a.module) v))
  end;
$$;

-- How long a deleted card is promised to wait
create or replace function public.vault_bin_days() returns integer
language sql immutable set search_path = '' as $$ select 30 $$;

-- Moves the chosen cards to the bin. In one day one person may move 20 cards of a kind, or a quarter of them when that is more
-- (parents' payments are kept in many parts, so 60). More than that takes two people: vault_erase_ask with the kind.
-- A card that the same person has added in the last day is not counted, and does not make the quarter larger. All of it together,
-- of all kinds, is up to 15 MB in a day, so that one person cannot fill the bin and stop the others from saving.
-- revs: the versions the user saw, in the order of ids. When given, it is all or none: what somebody else changed meanwhile stays
drop function if exists public.vault_delete(uuid, text, uuid[]);
create or replace function public.vault_delete(target uuid, mod text, ids uuid[], revs integer[] default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare gone uuid[]; one uuid := gen_random_uuid(); left_ integer; moved integer;
begin
  -- a payee's card is deleted by a manager only: a new card has no account to compare with, so staff could avoid the verification
  if not coalesce((select a.can_write and (a.manages or mod <> 'payees') from public.vault_access(target, mod) a), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('vault_delete ' || target || auth.uid(), 0));   -- so that requests at the same moment are counted
  with d as (delete from public.vault_records r where r.org_id = target and r.module = mod and r.id = any (ids)
               and (revs is null or exists (select 1 from unnest(ids, revs) as s(id, rev) where s.id = r.id and s.rev = r.rev)) returning r.*),
       t as (insert into public.vault_trash (id, org_id, module, rev, body, secret, idx, nidx, created_by, created_at, updated_by, updated_at, deleted_by, batch)
             select d.id, d.org_id, d.module, d.rev, d.body, d.secret, d.idx, d.nidx, d.created_by, d.created_at, d.updated_by, d.updated_at, auth.uid(), one from d returning id)
  select coalesce(array_agg(t.id), '{}') into gone from t;
  if revs is not null and cardinality(gone) <> cardinality(ids) then raise exception 'changed meanwhile'; end if;
  if gone = '{}' then return 0; end if;
  select count(*) into left_ from public.vault_records r where r.org_id = target and r.module = mod
     and not (r.created_by is not distinct from auth.uid() and r.created_at > now() - interval '1 day');
  select count(*) into moved from public.vault_trash b
   where b.org_id = target and b.module = mod and b.deleted_by = auth.uid() and b.deleted_at > now() - interval '1 day' and not b.whole
     and not (b.created_by is not distinct from b.deleted_by and b.created_at > b.deleted_at - interval '1 day');
  if moved > greatest(case when mod = 'fees' then 60 else 20 end, (left_ + moved) / 4)
     or (select coalesce(sum(pg_column_size(b.body)::bigint + pg_column_size(b.secret)), 0) from public.vault_trash b
          where b.org_id = target and b.deleted_by = auth.uid() and b.deleted_at > now() - interval '1 day' and not b.whole) > 15000000 then
    raise exception 'two people needed' using errcode = '42501';   -- and nothing moved
  end if;
  perform public.vault_note(target, mod, 'delete', gone);
  return cardinality(gone);
end $$;

-- What is in the bin, for whoever may write here: the last 200 deletions, each with the list fields of its first cards.
create or replace function public.vault_bin(gate_secret text, target uuid, mod text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.vault_check(gate_secret, target, mod, true);
  if not exists (select 1 from public.vault_trash b where b.org_id = target and b.module = mod) then return jsonb_build_object('rows', '[]'::jsonb); end if;
  if not exists (select 1 from public.vault_log l where l.actor = auth.uid() and l.org_id = target and l.module = mod
                    and l.action = 'bin' and l.at > now() - interval '10 minutes') then
    perform public.vault_note(target, mod, 'bin', '{}');
  end if;
  return jsonb_build_object('wrapped', (select k.wrapped from public.vault_keys k where k.org_id = target),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('batch', g.batch, 'at', g.at, 'n', g.n, 'whole', g.whole, 'until', g.at + make_interval(days => public.vault_bin_days()),
                 'by', coalesce(p.full_name, ''),
                 'cards', (select jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body)) from
                    (select b.id, b.body from public.vault_trash b where b.batch = g.batch order by b.created_at, b.id limit 5) c)) order by g.at desc), '[]')
               from (select b.batch, max(b.deleted_at) as at, count(*) as n, bool_or(b.whole) as whole, (array_agg(b.deleted_by))[1] as who
                       from public.vault_trash b where b.org_id = target and b.module = mod group by b.batch order by 2 desc limit 200) g
               left join public.profiles p on p.id = g.who));
end $$;

-- The cards of a deletion, each with the cards here now of the same payee: the same identity number or the same name. Two with one
-- name and other numbers count too: a number is only typed, and a phone call costs less than a payment to a stranger. Two plain
-- joins, because comparing every card with every card is too slow in a long list.
create or replace function public.vault_pairs(target uuid, batch_ uuid) returns table (gone uuid, here uuid)
language sql stable security definer set search_path = '' as $$
  select b.id, r.id from public.vault_trash b join public.vault_records r on r.org_id = b.org_id and r.module = b.module and r.idx = b.idx
   where b.org_id = target and b.module = 'payees' and b.batch = batch_ and b.idx <> ''
  union
  select b.id, r.id from public.vault_trash b join public.vault_records r on r.org_id = b.org_id and r.module = b.module and r.nidx = b.nidx
   where b.org_id = target and b.module = 'payees' and b.batch = batch_ and b.nidx <> '';
$$;

-- For a payee's card that gets its first account: the other cards of the same payee, the deleted ones too, so that deleting
-- a card and writing a new one does not avoid the phone call. The function compares, and returns nothing of them.
create or replace function public.vault_twins(gate_secret text, target uuid, mod text, idxs text[], nidxs text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.vault_check(gate_secret, target, mod, true);
  if mod <> 'payees' then raise exception 'bad request'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(z)), '[]') from (
    select r.id, r.body, r.secret, r.idx, r.nidx, r.updated_at as at from public.vault_records r
     where r.org_id = target and r.module = mod and (r.idx <> '' and r.idx = any (idxs) or r.nidx <> '' and r.nidx = any (nidxs))
    union all
    select b.id, b.body, b.secret, b.idx, b.nidx, b.updated_at from public.vault_trash b
     where b.org_id = target and b.module = mod and (b.idx <> '' and b.idx = any (idxs) or b.nidx <> '' and b.nidx = any (nidxs))
    order by at desc limit 1000) z);
end $$;

-- Before returning payees: those of the batch whose payee has a card now, with that card. seen: which cards these were, so that
-- vault_restore notices a change in between.
create or replace function public.vault_restore_see(gate_secret text, target uuid, mod text, batch_ uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.vault_check(gate_secret, target, mod, true);
  return jsonb_build_object('wrapped', (select k.wrapped from public.vault_keys k where k.org_id = target),
    'seen', public.vault_seen(target, mod, batch_),
    'rows', case when mod <> 'payees' then '[]'::jsonb else (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'body', b.body, 'secret', b.secret, 'twins', w.l)), '[]')
       from (select p.gone, jsonb_agg(jsonb_build_object('id', r.id, 'body', r.body, 'secret', r.secret) order by r.updated_at desc) as l
               from public.vault_pairs(target, batch_) p join public.vault_records r on r.id = p.here group by p.gone) w
       join public.vault_trash b on b.id = w.gone) end);
end $$;

create or replace function public.vault_seen(target uuid, mod text, batch_ uuid) returns text
language sql stable security definer set search_path = '' as $$
  select md5(coalesce(string_agg(b.gone || ':' || r.id || ':' || r.rev, ',' order by b.gone, r.id), ''))
    from public.vault_pairs(target, batch_) b join public.vault_records r on r.id = b.here where mod = 'payees';
$$;

-- Returns what was deleted together. rows_in: cards that the function wrote again, with an account that waits for a phone call.
-- What was written again meanwhile (the same month, year, pupil or payment) stays in the bin: left. Whoever may delete may return.
create or replace function public.vault_restore(gate_secret text, target uuid, mod text, batch_ uuid, wrapped_seen text, seen text, rows_in jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare back uuid[]; left_ integer;
begin
  perform public.vault_check(gate_secret, target, mod, true);
  if mod = 'payees' and not (select a.manages from public.vault_access(target, mod) a) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- the same lock as in vault_save, so that no card is added or changed between the comparison and the return
  perform 1 from public.vault_keys k where k.org_id = target and k.wrapped = wrapped_seen for update;
  if not found then raise exception 'key changed'; end if;
  if public.vault_seen(target, mod, batch_) is distinct from seen then raise exception 'changed meanwhile'; end if;
  with d as (delete from public.vault_trash b where b.org_id = target and b.module = mod and b.batch = batch_
                and (mod = 'payees' or b.idx = '' or not exists (select 1 from public.vault_records r where r.org_id = target and r.module = mod and r.idx = b.idx))
             returning b.*),
       x as (select (j->>'id')::uuid as id, j->>'body' as body, j->>'secret' as secret from jsonb_array_elements(rows_in) j),
       n as (insert into public.vault_records (id, org_id, module, rev, body, secret, idx, nidx, created_by, created_at, updated_by, updated_at)
             select d.id, d.org_id, d.module, d.rev + 1, coalesce(x.body, d.body), coalesce(x.secret, d.secret), d.idx, d.nidx, d.created_by, d.created_at, auth.uid(), now()
               from d left join x on x.id = d.id returning id)
  select coalesce(array_agg(n.id), '{}') into back from n;
  select count(*) into left_ from public.vault_trash b where b.org_id = target and b.module = mod and b.batch = batch_;
  if back = '{}' then raise exception '%', case when left_ > 0 then 'already there' else 'changed meanwhile' end; end if;
  if (select count(*) from public.vault_records r where r.org_id = target and r.module = mod) > 5000
     or (select coalesce(sum(pg_column_size(r.body)::bigint + pg_column_size(r.secret)), 0) from public.vault_records r where r.org_id = target) > 60000000 then
    raise exception 'row limit reached';
  end if;
  perform public.vault_note(target, mod, 'restore', back);
  return jsonb_build_object('n', cardinality(back), 'left', left_);
end $$;

-- Deletes for good what waited long enough. Does nothing until vault_config.purge is switched on, which is a decision about how
-- long data is kept, and nothing runs it by itself. Not callable from the site.
create or replace function public.vault_bin_purge() returns integer
language plpgsql security definer set search_path = '' as $$
declare g record; cnt integer := 0;
begin
  if not exists (select 1 from public.vault_config c where c.purge) then return 0; end if;
  for g in with d as (delete from public.vault_trash b where b.deleted_at < now() - make_interval(days => public.vault_bin_days()) returning b.org_id, b.module, b.id)
           select d.org_id, d.module, array_agg(d.id) as ids from d group by 1, 2 loop
    perform public.vault_note(g.org_id, g.module, 'purge', g.ids); cnt := cnt + cardinality(g.ids);
  end loop;
  return cnt;
end $$;

-- Two people: one asks and another confirms. Each is a manager there, or the system admin (when a contract ends). Works also when
-- the feature is off. The log stays.
--   mod '': everything of the institution is erased at once, the bin and the key too. There is no way back.
--   a kind: all its cards move to the bin, and can be returned from there.
create or replace function public.vault_erase_check(target uuid, confirm_name text, mod text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_admin() or (coalesce(auth.jwt()->>'aal', '') = 'aal2'
          and exists (select 1 from public.org_reach() r where r.org_id = target and r.role = 'manager'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if mod is null or not (mod = '' or mod = any (public.vault_modules())) then raise exception 'bad request'; end if;
  if confirm_name is not null and not exists (select 1 from public.orgs o where o.id = target and o.name = btrim(confirm_name)) then
    raise exception 'name does not match';
  end if;
end $$;

-- A request that still counts: two weeks, and only while the one who asked could still ask
create or replace function public.vault_erase_open(target uuid, mod text) returns public.vault_erasures
language sql stable security definer set search_path = '' as $$
  select e from public.vault_erasures e join public.profiles p on p.id = e.asked_by and p.status = 'approved'
   where e.org_id = target and e.module = mod and e.asked_at > now() - interval '14 days'
     and (p.role = 'admin' or exists (select 1 from public.org_members m join public.orgs o on o.id = target
            where m.user_id = p.id and m.role = 'manager' and m.org_id in (o.id, o.parent)
              and (m.valid_until is null or m.valid_until >= public.today_il())));
$$;

create or replace function public.vault_erase_ask(target uuid, confirm_name text, mod text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.vault_erase_check(target, coalesce(confirm_name, ''), mod);
  perform 1 from public.orgs where id = target for no key update;
  if (public.vault_erase_open(target, mod)).org_id is not null then raise exception 'already asked'; end if;
  delete from public.vault_erasures where org_id = target and module = mod;
  insert into public.vault_erasures (org_id, module, asked_by) values (target, mod, auth.uid());
  perform public.vault_note(target, mod, case when mod = '' then 'erase_ask' else 'whole_ask' end, '{}');
  perform public.audit_write('vault_erase_ask', auth.uid(), null, jsonb_build_object('org', target, 'module', mod));
end $$;

create or replace function public.vault_erase_cancel(target uuid, mod text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.vault_erase_check(target, null, mod);
  delete from public.vault_erasures where org_id = target and module = mod;
  if not found then raise exception 'nothing to confirm'; end if;
  perform public.vault_note(target, mod, case when mod = '' then 'erase_cancel' else 'whole_cancel' end, '{}');
  perform public.audit_write('vault_erase_cancel', auth.uid(), null, jsonb_build_object('org', target, 'module', mod));
end $$;

-- Who asked and when, or null
create or replace function public.vault_erase_state(target uuid, mod text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e public.vault_erasures;
begin
  perform public.vault_erase_check(target, null, mod);
  e := public.vault_erase_open(target, mod);
  if e.org_id is null then return null; end if;
  return jsonb_build_object('mine', e.asked_by = auth.uid(), 'at', e.asked_at,
    'by', (select coalesce(p.full_name, '') from public.profiles p where p.id = e.asked_by));
end $$;

create or replace function public.vault_erase(target uuid, confirm_name text, mod text default '') returns integer
language plpgsql security definer set search_path = '' as $$
declare cnt integer; bin integer := 0; e public.vault_erasures; ids uuid[]; one uuid := gen_random_uuid();
begin
  perform public.vault_erase_check(target, coalesce(confirm_name, ''), mod);
  perform 1 from public.orgs where id = target for no key update;
  e := public.vault_erase_open(target, mod);
  if e.org_id is null then raise exception 'nothing to confirm'; end if;
  if e.asked_by = auth.uid() then raise exception 'another person confirms' using errcode = '42501'; end if;
  delete from public.vault_erasures where org_id = target and (mod = '' or module = mod);
  perform 1 from public.vault_keys k where k.org_id = target for update;
  if mod <> '' then
    with d as (delete from public.vault_records r where r.org_id = target and r.module = mod returning r.*),
         t as (insert into public.vault_trash (id, org_id, module, rev, body, secret, idx, nidx, created_by, created_at, updated_by, updated_at, deleted_by, batch, whole)
               select d.id, d.org_id, d.module, d.rev, d.body, d.secret, d.idx, d.nidx, d.created_by, d.created_at, d.updated_by, d.updated_at, auth.uid(), one, true from d returning id)
    select coalesce(array_agg(t.id), '{}') into ids from t;
    cnt := cardinality(ids);
    perform public.vault_note(target, mod, 'whole', ids);
  else
    delete from public.vault_records where org_id = target;
    get diagnostics cnt = row_count;
    delete from public.vault_trash where org_id = target;
    get diagnostics bin = row_count;
    delete from public.vault_keys where org_id = target;
    delete from public.vault_people where org_id = target;
    insert into public.vault_log (org_id, module, actor, action, n) values (target, '', auth.uid(), 'erase', cnt + bin);
  end if;
  perform public.audit_write('vault_erase', auth.uid(), null, jsonb_build_object('org', target, 'module', mod, 'rows', cnt, 'bin', bin, 'asked_by', e.asked_by));
  return cnt;
end $$;

-- Who opened and changed what, for the managers of the institution: 500 lines, and with before, the 500 before that line.
drop function if exists public.vault_history(uuid, text);
create or replace function public.vault_history(target uuid, mod text, before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce((select a.manages from public.vault_access(target, mod) a), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(z.j), '[]') from (
    select jsonb_build_object('id', l.id, 'at', l.at, 'action', l.action, 'n', l.n, 'by', coalesce(p.full_name, ''),
                              'records', case when l.n <= 20 then to_jsonb(l.records) else '[]' end) as j
      from public.vault_log l left join public.profiles p on p.id = l.actor
     where l.org_id = target and l.module in (mod, '') and (before is null or l.id < before) order by l.id desc limit 500) z);
end $$;

-- Which member is which person of the timetable. For the managers of the institution: the members who may see their own hours.
create or replace function public.vault_people_list(target uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce((select a.manages from public.vault_access(target, 'schedule') a), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('user', m.user_id, 'name', p.full_name, 'email', p.email, 'person', v.person)
                                    order by p.full_name, m.user_id), '[]')
    from public.org_members m join public.profiles p on p.id = m.user_id
    left join public.vault_people v on v.org_id = target and v.user_id = m.user_id
   where m.org_id = target and (m.perms ? 'myschedule' or v.person is not null));
end $$;

-- person null = the member no longer sees anybody's hours
create or replace function public.vault_people_set(target uuid, member uuid, person_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select a.manages from public.vault_access(target, 'schedule') a), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if person_id is null then
    delete from public.vault_people where org_id = target and user_id = member;
    if not found then return; end if;
  else
    if not exists (select 1 from public.org_members m where m.org_id = target and m.user_id = member and m.perms ? 'myschedule') then
      raise exception 'no such member';
    end if;
    if exists (select 1 from public.vault_people v where v.org_id = target and v.person = person_id and v.user_id <> member) then
      raise exception 'person already linked';
    end if;
    insert into public.vault_people (org_id, user_id, person, set_by) values (target, member, person_id, auth.uid())
    on conflict (org_id, user_id) do update set person = excluded.person, set_by = excluded.set_by, set_at = now();
  end if;
  perform public.vault_note(target, 'schedule', case when person_id is null then 'unlink' else 'link' end, array[member]);
end $$;

-- A member who leaves the institution, or its timetable, is not linked again by coming back.
create or replace function public.vault_people_left() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from public.vault_people where org_id = old.org_id and user_id = old.user_id;
  elsif not new.perms ? 'myschedule' then
    delete from public.vault_people where org_id = new.org_id and user_id = new.user_id;
  end if;
  return null;
end $$;
drop trigger if exists vault_people_left on public.org_members;
create trigger vault_people_left after update or delete on public.org_members
  for each row execute function public.vault_people_left();

-------------------------------------------------------------------------------
-- Permissions
-------------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname like 'vault\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.proname not in ('vault_access','vault_check','vault_note','vault_marked','vault_erase_check','vault_erase_open','vault_bin_purge','vault_bin_days','vault_pairs','vault_seen','vault_modules','vault_fields','vault_people_left') then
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
         ('public.vault_config'::regclass, 'public.vault_keys'::regclass, 'public.vault_marks'::regclass, 'public.vault_records'::regclass, 'public.vault_trash'::regclass, 'public.vault_log'::regclass,
          'public.vault_people'::regclass, 'public.vault_erasures'::regclass)) as tables_protected,
       not exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and table_name like 'vault\_%'
         and grantee in ('anon','authenticated','service_role','PUBLIC')) as tables_closed,
       (select not bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p
         where p.pronamespace = 'public'::regnamespace and p.proname like 'vault\_%') as closed_to_visitors,
       not has_function_privilege('authenticated', 'public.vault_note(uuid, text, text, uuid[])', 'execute') as helpers_closed;
