-- When an institution or an owner leaves (M-112): a copy of everything the institution keeps in the database, and an orderly
-- closing. Run after orgs.sql and requests.sql; safe to run again. Works with org-vault.sql, before or after it.
-- Adds two tables and functions named leave_. No existing row, function or permission changes.
--
-- Rules enforced here, on the server:
--   * Who: the system admin, or a manager of the top level: of the owner, or of an institution that has no owner. An institution's
--     own manager, staff and external users see that it is closing, and nothing more.
--   * Closing takes two different people: one asks and types the name, and another confirms. With one manager only, the
--     other is the system admin. Then come 30 days (leave_days) in which work goes on, and any of them may cancel.
--   * After that day the system admin closes. Nothing closes by itself. Closing only stops the access: the data stays, and
--     the admin can open it again.
--   * ERASING IS OFF. leave_erase() cannot be called from the site, by anyone. In the SQL Editor it refuses too, until a rule
--     says how long the data is kept (leave_rules), which waits for the owner of the system (M-025). Nothing schedules it.
begin;

create table if not exists public.org_closures (
  id           bigint generated always as identity primary key,
  org_id       uuid not null,             -- no foreign key: the record that it was closed outlives the organization
  org_name     text not null,
  status       text not null default 'asked' check (status in ('asked','waiting','closed','cancelled','erased')),
  asked_by     uuid not null,
  asked_at     timestamptz not null default now(),
  confirmed_by uuid,
  confirmed_at timestamptz,
  closes_on    date,
  ended_by     uuid,                      -- closed, cancelled or erased it
  ended_at     timestamptz,
  check (confirmed_by <> asked_by),
  check (status not in ('waiting','closed','erased') or (confirmed_by is not null and closes_on is not null))
);
create unique index if not exists org_closures_open on public.org_closures (org_id) where status in ('asked','waiting','closed');

-- One row at most. No row, or erasing = false: leave_erase() refuses.
create table if not exists public.leave_rules (
  single    boolean primary key default true check (single),
  erasing   boolean not null default false,
  keep_days integer check (keep_days between 30 and 3650),
  check (not erasing or keep_days is not null)
);
insert into public.leave_rules default values on conflict do nothing;

do $$ declare t text; begin
  foreach t in array array['org_closures', 'leave_rules'] loop   -- reached only through the functions below
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

create or replace function public.leave_days() returns integer language sql immutable set search_path = '' as $$ select 30 $$;

-- May the signed-in user copy and close this one? Uses org_managed() and org_reach(), so the license, the membership and
-- two-factor are checked there.
create or replace function public.leave_top(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orgs o where o.id = target and (public.is_admin()
      or exists (select 1 from public.org_managed() g where g.org_id = o.id)
     and exists (select 1 from public.org_reach() r where r.org_id = o.id and r.role = 'manager' and r.via = coalesce(o.parent, o.id))));
$$;

-- The organization, and the institutions under it.
create or replace function public.leave_tree(target uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$ select id from public.orgs where target in (id, parent) $$;

-- For the screen: every organization the user manages, and the closing that applies to it (its own, or of its owner).
create or replace function public.leave_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('org', o.id, 'top', public.leave_top(o.id), 'close', (
    select jsonb_build_object('of', c.org_id, 'status', c.status, 'asked_at', c.asked_at, 'closes_on', c.closes_on, 'ended_at', c.ended_at,
             'by', case when public.leave_top(o.id) then (select case when p.role = 'admin' then 'מנהל המערכת' else p.full_name end from public.profiles p where p.id = c.asked_by) end,
             'mine', c.asked_by = auth.uid(), 'due', c.status = 'waiting' and c.closes_on <= public.today_il())
      from public.org_closures c where c.status in ('asked','waiting','closed') and c.org_id in (o.id, o.parent)
     order by c.org_id = o.id desc limit 1))), '[]')
    from public.org_managed() g join public.orgs o on o.id = g.org_id $$;

create or replace function public.leave_ask(target uuid, confirm_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare n text;
begin
  if not public.leave_top(target) then raise exception 'not allowed' using errcode = '42501'; end if;
  select name into n from public.orgs where id = target for update;
  if n is distinct from btrim(coalesce(confirm_name, '')) then raise exception 'name does not match'; end if;
  if exists (select 1 from public.org_closures c where c.status in ('asked','waiting','closed') and c.org_id in (select t.id from public.orgs t where t.id = target union select t.parent from public.orgs t where t.id = target)) then
    raise exception 'already closing';
  end if;
  insert into public.org_closures (org_id, org_name, asked_by) values (target, n, auth.uid());
  perform public.audit_write('leave_ask', null, null, jsonb_build_object('org', target));
end $$;

-- Another person, and only while the one who asked may still ask.
create or replace function public.leave_confirm(target uuid) returns date
language plpgsql security definer set search_path = '' as $$
declare c public.org_closures%rowtype; d date := public.today_il() + public.leave_days();
begin
  if not public.leave_top(target) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into c from public.org_closures where org_id = target and status = 'asked' for update;
  if not found then raise exception 'nothing to confirm'; end if;
  if c.asked_by = auth.uid() then raise exception 'another person confirms' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles p where p.id = c.asked_by and p.status = 'approved' and (p.role = 'admin'
       or exists (select 1 from public.org_members m join public.orgs o on o.id = target
                   where m.user_id = p.id and m.role = 'manager' and m.org_id = coalesce(o.parent, o.id)
                     and (m.valid_until is null or m.valid_until >= public.today_il())))) then
    raise exception 'the one who asked is no longer a manager' using errcode = '42501';
  end if;
  update public.org_closures set status = 'waiting', confirmed_by = auth.uid(), confirmed_at = now(), closes_on = d where id = c.id;
  perform public.audit_write('leave_confirm', c.asked_by, null, jsonb_build_object('org', target, 'until', d));
  return d;
end $$;

-- Before it was closed: anyone who may ask. After: only the system admin, and the access comes back as it was.
create or replace function public.leave_cancel(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.org_closures%rowtype;
begin
  if not public.leave_top(target) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into c from public.org_closures where org_id = target and status in ('asked','waiting','closed') for update;
  if not found then raise exception 'nothing to cancel'; end if;
  if c.status = 'closed' and not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.org_closures set status = 'cancelled', ended_by = auth.uid(), ended_at = now() where id = c.id;
  if c.status = 'closed' then update public.orgs set active = true where id = target; end if;
  perform public.audit_write('leave_cancel', null, null, jsonb_build_object('org', target, 'was', c.status));
end $$;

create or replace function public.leave_close(target uuid, confirm_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.org_closures%rowtype;
begin
  if not public.is_admin() then raise exception 'admin with two-factor required' using errcode = '42501'; end if;
  if not exists (select 1 from public.orgs o where o.id = target and o.name = btrim(coalesce(confirm_name, ''))) then raise exception 'name does not match'; end if;
  select * into c from public.org_closures where org_id = target and status = 'waiting' for update;
  if not found then raise exception 'nothing to close'; end if;
  if c.closes_on > public.today_il() then raise exception 'still waiting'; end if;
  update public.org_closures set status = 'closed', ended_by = auth.uid(), ended_at = now() where id = c.id;
  update public.orgs set active = false where id = target;
  update public.org_invites set cancelled_at = now() where org_id in (select public.leave_tree(target)) and accepted_at is null and cancelled_at is null;
  perform public.audit_write('leave_close', null, null, jsonb_build_object('org', target));
end $$;

-- Opened again on the admin's form of the organization: the closing is over too, so an old one can never lead to erasing.
create or replace function public.leave_reopened() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.org_closures set status = 'cancelled', ended_by = auth.uid(), ended_at = now() where org_id = new.id and status = 'closed';
  return null;
end $$;
drop trigger if exists leave_reopened on public.orgs;
create trigger leave_reopened after update of active on public.orgs for each row
  when (new.active and not old.active) execute function public.leave_reopened();

-- Everything the database keeps about the organization and the institutions under it, in one document.
-- Not in it: files and data that stay in each user's browser, the personal data of the users, and the encrypted cards (org-vault.sql),
-- which the database itself cannot read: only how many there are.
create or replace function public.leave_copy(target uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ids uuid[]; res jsonb; sealed jsonb; notices jsonb; lim constant integer := 20000;
begin
  if not public.leave_top(target) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not public.is_admin() and exists (select 1 from public.profiles p where p.id = auth.uid() and 'download' = any (p.export_blocked)) then
    raise exception 'export blocked' using errcode = '42501';
  end if;
  if (select count(*) from public.audit_log where actor = auth.uid() and action = 'leave_copy' and at > now() - interval '1 day') >= 20 then
    raise exception 'export limit reached';
  end if;
  ids := array(select public.leave_tree(target));
  with who as materialized (   -- the system admin is not named to a customer
    select p.id, case when p.role = 'admin' then 'מנהל המערכת' else coalesce(nullif(p.full_name, ''), p.email) end as n from public.profiles p),
  log as materialized (
    select g.* from public.audit_log g where g.detail->>'org' = any (ids::text[]) order by g.id desc limit lim)
  select jsonb_build_object(
    'exported_at', now(), 'of', target,
    'organizations', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'parent', o.parent, 'name', o.name, 'reg_no', o.reg_no,
        'code', o.code, 'modules', o.modules, 'license_until', o.license_until, 'max_institutions', o.max_institutions, 'max_members', o.max_members,
        'active', o.active, 'created_at', o.created_at) order by o.parent nulls first, o.name), '[]') from public.orgs o where o.id = any (ids)),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('org', m.org_id, 'name', p.full_name, 'email', p.email, 'role', m.role, 'title', m.title,
        'perms', m.perms, 'valid_until', m.valid_until, 'created_at', m.created_at) order by m.org_id, m.created_at), '[]')
        from public.org_members m join public.profiles p on p.id = m.user_id where m.org_id = any (ids)),
    'invites', (select coalesce(jsonb_agg(jsonb_build_object('org', i.org_id, 'email', i.email, 'role', i.role, 'title', i.title, 'perms', i.perms,
        'created_at', i.created_at, 'expires_at', i.expires_at, 'accepted_at', i.accepted_at, 'cancelled_at', i.cancelled_at) order by i.created_at), '[]')
        from public.org_invites i where i.org_id = any (ids)),
    'records', (select coalesce(jsonb_agg(jsonb_build_object('org', r.org_id, 'key', r.key, 'module', r.module, 'data', r.data, 'created_at', r.created_at,
        'updated_at', r.updated_at, 'created_by', (select n from who where id = r.created_by), 'updated_by', (select n from who where id = r.updated_by))
        order by r.org_id, r.module, r.created_at), '[]') from public.org_items r where r.org_id = any (ids)),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'org', q.org_id, 'kind', q.kind, 'status', q.status, 'rev', q.rev, 'activity', q.activity_id,
        'amount', q.amount, 'data', q.data, 'paid_on', q.paid_on, 'created_at', q.created_at, 'updated_at', q.updated_at,
        'created_by', (select n from who where id = q.created_by), 'changed_by', (select n from who where id = q.changed_by), 'handler', (select n from who where id = q.handler),
        'steps', (select coalesce(jsonb_agg(jsonb_build_object('at', s.at, 'by', (select n from who where id = s.by_user), 'action', s.action, 'note', s.note, 'seen', s.seen) order by s.id), '[]')
                    from public.org_request_steps s where s.request_id = q.id)) order by q.created_at), '[]') from public.org_requests q where q.org_id = any (ids)),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('at', g.at, 'action', g.action, 'detail', g.detail,
        'by', case when g.actor is null then 'המערכת' else coalesce((select n from who where id = g.actor), 'משתמש שנמחק') end,
        'about', (select n from who where id = g.target)) order by g.id), '[]') from log g),
    'log_cut', (select count(*) = lim from log)) into res;
  if to_regclass('public.vault_records') is not null then   -- installed by org-vault.sql
    -- the recycle bin too: what waits there is erased with the rest
    execute 'select jsonb_object_agg(module, n) from (select module, count(*) n from (select org_id, module from public.vault_records'
      || case when to_regclass('public.vault_trash') is null then '' else ' union all select org_id, module from public.vault_trash' end
      || ') v where org_id = any ($1) group by module) x' into sealed using ids;
  end if;
  if to_regclass('public.org_license_notices') is not null then   -- which reminders of the license were sent, by the mails' script
    execute 'select jsonb_agg(jsonb_build_object(''org'', org_id, ''until'', until, ''stage'', stage, ''sent_at'', sent_at) order by sent_at) from public.org_license_notices where org_id = any ($1)' into notices using ids;
  end if;
  res := res || jsonb_build_object('sealed', coalesce(sealed, '{}'), 'reminders', coalesce(notices, '[]'), 'counts', (select jsonb_object_agg(k, jsonb_array_length(res->k))
    from unnest(array['organizations','members','invites','records','requests','log']) k));
  perform public.audit_write('leave_copy', null, null, jsonb_build_object('org', target, 'rows', jsonb_array_length(res->'records') + jsonb_array_length(res->'requests')));
  return res;
end $$;

-- Final, and off. For the SQL Editor only, and only when the rule was set:
--   update public.leave_rules set keep_days = <days>, erasing = true;
-- Accounts of the users stay (each one asks to delete their own), and so do the audit log and the row of the closing.
create or replace function public.leave_erase(target uuid, confirm_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.leave_rules%rowtype; c public.org_closures%rowtype; ids uuid[]; t text; k bigint; done jsonb := '{}';
begin
  select * into r from public.leave_rules;
  if not found or not r.erasing or r.keep_days is null then raise exception 'erasing is off'; end if;
  select * into c from public.org_closures where org_id = target and status = 'closed' for update;
  if not found or exists (select 1 from public.orgs where id = target and active) then raise exception 'not closed'; end if;
  if c.ended_at > now() - make_interval(days => r.keep_days) then raise exception 'kept until %', (c.ended_at + make_interval(days => r.keep_days))::date; end if;
  if not exists (select 1 from public.orgs o where o.id = target and o.name = btrim(coalesce(confirm_name, ''))) then raise exception 'name does not match'; end if;
  ids := array(select public.leave_tree(target));
  delete from public.org_requests where org_id = any (ids) and activity_id is not null;   -- expenses before their activities
  get diagnostics k = row_count; done := jsonb_build_object('expenses', k);
  foreach t in array array['vault_records', 'vault_trash', 'vault_keys', 'vault_people', 'org_license_notices', 'org_requests', 'org_items', 'org_invites', 'org_members'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('delete from public.%I where org_id = any ($1)', t) using ids;
    get diagnostics k = row_count; done := done || jsonb_build_object(t, k);
  end loop;
  delete from public.orgs where parent = target;
  delete from public.orgs where id = target;
  update public.org_closures set status = 'erased', ended_at = now(), ended_by = auth.uid() where id = c.id;
  update public.org_closures set status = 'cancelled', ended_at = now() where org_id = any (ids) and status in ('asked','waiting','closed');
  perform public.audit_write('leave_erase', null, null, jsonb_build_object('org', target, 'erased', done));
  return done;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'leave\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('leave_state','leave_ask','leave_confirm','leave_cancel','leave_close','leave_copy') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

commit;

-- Check: one row, true in every column.
select (select count(*) = 6 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'leave\_%' and has_function_privilege('authenticated', p.oid, 'execute')) as six_open_to_users,
       (select count(*) = 0 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'leave\_%' and has_function_privilege('anon', p.oid, 'execute')) as closed_to_visitors,
       not has_table_privilege('authenticated', 'public.org_closures', 'select') and not has_table_privilege('authenticated', 'public.leave_rules', 'select') as tables_closed,
       (select not erasing from public.leave_rules) as erasing_off;
