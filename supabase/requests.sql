-- Requests inside an organization (M-073, M-074, M-160, M-162): activities that need approval before they happen,
-- expenses and approval to pay them, contracts and reports that need approval, supply orders, and calls to the caretaker. Run after orgs.sql; safe to run again.
-- Adds two tables and functions only. No existing table, row, account or permission changes.
--
-- Rules enforced here, on the server:
--   * Who belongs where comes only from org_access() and org_reach() (orgs.sql). The tables are closed; the site
--     uses the req_ functions.
--   * Module expenses: the top level approves: a manager of the owner, or of an institution that has no owner.
--     An institution's own manager does not. Marking as paid: whoever approves, or the owner's staff with write.
--   * Module upkeep: any manager above the request approves an order. A call to the caretaker needs no approval.
--   * Nobody approves a request they wrote or changed, unless they are the top level.
--   * An approval is for exactly what was seen: every change raises rev, and a decision on an older rev is refused.
--     An approved request is locked. To change it, the approver returns it first.
--   * Who sees expenses, contracts and reports: managers, the owner's people, and members with read see all of the
--     institution's. Staff with write see the ones they entered. Activities, orders and calls are seen by the whole module.
--   * Nothing is deleted from the site, only cancelled, and every step is kept with its author.
--   * No files and no bank details are stored (waits for M-147). A fingerprint of the file (SHA-256) is kept, so an
--     approver can check in the browser that the file they hold is the one that was sent.
--   * Every approval keeps a copy of exactly what was approved. A manager and an external user always sign in with two-factor (org_reach).
--     This is an internal approval, not an electronic signature under the law.
begin;

create table if not exists public.org_requests (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.orgs(id) on delete restrict,
  kind        text not null check (kind in ('activity','expense','contract','report','order','repair')),
  module      text not null generated always as (case when kind in ('order','repair') then 'upkeep' else 'expenses' end) stored,
  status      text not null check (status in ('recorded','submitted','returned','rejected','approved','paid',
                                              'ordered','open','in_progress','done','cancelled')),
  rev         integer not null default 1,
  activity_id uuid references public.org_requests(id) on delete restrict,   -- an expense of an approved activity
  amount      numeric(12,2) not null default 0 check (amount >= 0),
  data        jsonb not null default '{}'::jsonb check (pg_column_size(data) < 20000),
  handler     uuid,                      -- upkeep: who takes care of it
  paid_on     date,
  created_by  uuid not null,             -- no foreign key: the institution's record outlives the account
  changed_by  uuid not null,             -- who last changed the content; they cannot approve it either
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (activity_id is null or kind = 'expense'),
  check ((status = 'paid') = (paid_on is not null))
);
create index if not exists org_requests_org on public.org_requests (org_id, module, updated_at desc);
create index if not exists org_requests_activity on public.org_requests (activity_id);
-- The same document of the same supplier cannot be entered twice.
create unique index if not exists org_requests_doc on public.org_requests
  (org_id, lower(data->>'supplier'), (data->>'doc_kind'), (data->>'doc_no'))
  where kind = 'expense' and data->>'doc_no' <> '' and data->>'supplier' <> '' and status not in ('cancelled','rejected');

create table if not exists public.org_request_steps (
  id         bigint generated always as identity primary key,
  request_id uuid not null references public.org_requests(id) on delete cascade,
  at         timestamptz not null default now(),
  by_user    uuid not null,
  action     text not null,
  note       text not null default '' check (char_length(note) <= 500),
  seen       jsonb                       -- approve only: the version, amount and content approved, and if the file was compared
);
create index if not exists org_request_steps_req on public.org_request_steps (request_id, id);

alter table public.org_requests      enable row level security;
alter table public.org_requests      force  row level security;
alter table public.org_request_steps enable row level security;
alter table public.org_request_steps force  row level security;
revoke all on public.org_requests, public.org_request_steps from public, anon, authenticated;

-------------------------------------------------------------------------------
-- Who may do what, in one place. One row for each organization the signed-in user reaches in this module.
-------------------------------------------------------------------------------
create or replace function public.req_access(mod text)
returns table (org_id uuid, can_write boolean, direct boolean, sees_all boolean, manages boolean, top boolean, pays boolean)
language sql stable security definer set search_path = '' as $$
  select a.org_id, a.can_write, a.direct,
         bool_or(r.role = 'manager' or r.perms->>mod = 'read' or (r.via = coalesce(o.parent, o.id) and q.kind = 'owner')),
         bool_or(r.role = 'manager'),
         bool_or(r.role = 'manager' and r.via = q.id),
         bool_or(r.via = q.id and (r.role = 'manager' or (r.role = 'staff' and r.perms->>mod = 'write' and q.kind = 'owner')))
    from public.org_access() a
    join public.org_reach() r on r.org_id = a.org_id and (r.role = 'manager' or r.perms->>mod in ('read','write'))
    join public.orgs o on o.id = a.org_id
    join public.orgs q on q.id = coalesce(o.parent, o.id)
   where a.module = mod
   group by a.org_id, a.can_write, a.direct
  union all   -- the system admin sees everything and changes nothing, unless also a member
  select o.id, false, true, true, false, false, false
    from public.orgs o
   where public.is_admin() and mod = any (o.modules)
     and not exists (select 1 from public.org_access() a where a.org_id = o.id and a.module = mod);
$$;

-- For the menu: which of the two modules the user has anywhere, and whether a manager or an external user still has to turn on two-factor.
create or replace function public.req_modules() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'modules', (select coalesce(jsonb_agg(m), '[]') from unnest(array['expenses','upkeep']) m
                 where exists (select 1 from public.req_access(m))),
    'need_2fa', cardinality(w.f) > 0, 'need_for', to_jsonb(w.f),   -- which of the two it would open
    -- how many requests this user can decide on now, for the dashboard
    'waiting', (select coalesce(jsonb_object_agg(z.m, z.n), '{}') from (
       select q.module as m, count(*) as n from unnest(array['expenses','upkeep']) w(m)
         cross join lateral public.req_access(w.m) a join public.org_requests q on q.org_id = a.org_id and q.module = w.m
        where q.status = 'submitted' and a.can_write
          and (a.top or (w.m = 'upkeep' and a.manages and auth.uid() not in (q.created_by, q.changed_by)))
        group by q.module) z))
  from (select coalesce(array_agg(distinct k.m order by k.m), '{}') as f   -- as org_access() after the second step
          from public.org_members m
          join public.profiles u on u.id = m.user_id and u.status = 'approved'
          join public.orgs o on (o.id = m.org_id or o.parent = m.org_id) and o.active
          left join public.orgs p on p.id = o.parent
         cross join lateral unnest(o.modules) k(m)
         where public.mfa_ok() and coalesce(auth.jwt()->>'aal', '') <> 'aal2'
           and m.user_id = auth.uid() and (m.valid_until is null or m.valid_until >= public.today_il())
           and k.m in ('expenses','upkeep') and (m.role = 'manager' or (m.role = 'external' and m.perms ? k.m))
           and coalesce(p.active, true) and coalesce(p.license_until, o.license_until) >= public.today_il()
           and (p.id is null or k.m = any (p.modules))) w;
$$;

-------------------------------------------------------------------------------
-- Reading. Open requests always come; closed ones only if they changed since the given date.
-------------------------------------------------------------------------------
create or replace function public.req_list(mod text, since date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare res jsonb; x record; lim constant integer := 3000;
begin
  if not exists (select 1 from public.req_access(mod)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  for x in select a.org_id from public.req_access(mod) a where not a.direct loop   -- external users: every opening is logged
    perform public.audit_write('org_view', auth.uid(), null, jsonb_build_object('org', x.org_id, 'module', mod));
  end loop;
  -- the system admin, where they are not a member: once an hour for each organization, because one opening shows them all
  for x in select a.org_id from public.req_access(mod) a
            where a.direct and not exists (select 1 from public.org_access() m where m.org_id = a.org_id and m.module = mod)
              and not exists (select 1 from public.audit_log l where l.actor = auth.uid() and l.at > now() - interval '1 hour'
                                 and l.action = 'org_view' and l.detail->>'org' = a.org_id::text and l.detail->>'module' = mod) loop
    perform public.audit_write('org_view', auth.uid(), null, jsonb_build_object('org', x.org_id, 'module', mod));
  end loop;
  with a as materialized (select * from public.req_access(mod)),
  r as materialized (
    select q.*, a.can_write and (q.created_by = auth.uid() or a.manages) as mine, a.top
      from public.org_requests q join a on a.org_id = q.org_id
     where q.module = mod
       and (q.kind not in ('expense','contract','report') or a.sees_all or q.created_by = auth.uid())
       and (since is null or q.updated_at >= since or q.status not in ('paid','done','cancelled','rejected','recorded'))
     order by q.status in ('paid','done','cancelled','rejected','recorded'), q.updated_at desc
     limit lim)
  select jsonb_build_object(
    'me', auth.uid(),
    'more', (select count(*) from r) = lim,
    'orgs', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'write', a.can_write,
                 'all', a.sees_all, 'manages', a.manages, 'top', a.top, 'pays', a.pays) order by o.kind desc, o.name), '[]')
               from a join public.orgs o on o.id = a.org_id),
    -- who can be given a call: people who may write in this module there
    'people', case when mod <> 'upkeep' then '[]'::jsonb else (
        select coalesce(jsonb_agg(jsonb_build_object('org', a.org_id, 'id', m.user_id,
                 'name', coalesce(nullif(p.full_name, ''), m.title), 'title', m.title) order by p.full_name), '[]')
          from a join public.org_members m on m.org_id = a.org_id and m.role = 'staff' and m.perms->>mod = 'write'
                     and (m.valid_until is null or m.valid_until >= public.today_il())
                 join public.profiles p on p.id = m.user_id and p.status = 'approved'
         where a.can_write) end,
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'org', r.org_id, 'kind', r.kind, 'status', r.status,
                 'rev', r.rev, 'activity', r.activity_id,
                 'activity_title', (select t.data->>'title' from public.org_requests t where t.id = r.activity_id),
                 'amount', r.amount, 'data', r.data,
                 'handler', r.handler, 'handler_name', (select p.full_name from public.profiles p where p.id = r.handler),
                 'paid_on', r.paid_on, 'mine', r.mine, 'by', r.created_by,
                 'by_name', (select p.full_name from public.profiles p where p.id = r.created_by),
                 -- top level only decides on what they wrote themselves
                 'own', auth.uid() in (r.created_by, r.changed_by) and not r.top,
                 'created_at', r.created_at, 'updated_at', r.updated_at,
                 'used', case when r.kind = 'activity' then (select coalesce(sum(e.amount), 0) from public.org_requests e
                            where e.activity_id = r.id and e.status not in ('cancelled','rejected')) end,
                 'steps', (select coalesce(jsonb_agg(jsonb_build_object('at', s.at, 'action', s.action, 'note', s.note,
                              'rev', s.seen->'rev', 'checked', s.seen->'file_checked',
                              'by', (select p.full_name from public.profiles p where p.id = s.by_user)) order by s.id), '[]')
                             from (select * from public.org_request_steps z where z.request_id = r.id order by z.id desc limit 30) s)
               ) order by r.updated_at desc), '[]') from r))
    into res;
  return res;
end $$;

-------------------------------------------------------------------------------
-- Writing the content of a request. Only known fields are kept, and totals are computed here.
-------------------------------------------------------------------------------
create or replace function public.req_text(d jsonb, k text, max_len integer) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := btrim(coalesce(d->>k, ''));
begin
  if char_length(v) > max_len then raise exception 'too long: %', k; end if;
  return v;
end $$;

-- A real calendar date or ''. The type itself also accepts words such as infinity or yesterday.
create or replace function public.req_date(d jsonb, k text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := public.req_text(d, k, 10);
begin
  if v <> '' and v !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then raise exception 'bad date'; end if;
  return v;
end $$;

create or replace function public.req_money(v text) returns numeric
language plpgsql immutable set search_path = '' as $$
begin
  if coalesce(v, '') !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$' then raise exception 'bad amount'; end if;
  return v::numeric(12,2);
end $$;

-- The fingerprint of a file, computed in the browser. Empty when no file was chosen.
create or replace function public.req_hash(d jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := lower(btrim(coalesce(d->>'file_hash', '')));
begin
  if v <> '' and v !~ '^[0-9a-f]{64}$' then raise exception 'bad file mark'; end if;
  return v;
end $$;

-- target = null adds a request. Returns its id. send: an expense goes for approval to pay, otherwise it is only recorded.
create or replace function public.req_save(target uuid, seen_rev integer, org uuid, req_kind text, d jsonb, send boolean)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.org_requests%rowtype; a record; clean jsonb; total numeric(12,2) := 0; act uuid; st text; items jsonb;
begin
  if coalesce(req_kind, '') not in ('activity','expense','contract','report','order','repair') or jsonb_typeof(d) is distinct from 'object' then
    raise exception 'bad request';
  end if;
  if target is not null then
    select * into r from public.org_requests where id = target for update;
    if not found or r.kind <> req_kind or r.org_id <> org then raise exception 'not allowed' using errcode = '42501'; end if;
  end if;
  select * into a from public.req_access(case when req_kind in ('order','repair') then 'upkeep' else 'expenses' end) x where x.org_id = org;
  if not found or not a.can_write or (target is not null and r.created_by <> auth.uid() and not a.manages) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if target is not null then
    if r.rev <> coalesce(seen_rev, 0) then raise exception 'changed meanwhile'; end if;
    if r.status not in ('recorded','submitted','returned','open') then raise exception 'locked'; end if;
  elsif (select count(*) from public.org_requests q where q.org_id = org) >= 20000 then
    raise exception 'row limit reached';
  end if;

  if req_kind in ('activity','order') then
    if jsonb_typeof(d->'items') is distinct from 'array' or jsonb_array_length(d->'items') not between 1 and 40 then
      raise exception 'items missing';
    end if;
    if req_kind = 'activity' then
      select jsonb_agg(jsonb_build_object('name', public.req_text(i, 'name', 100), 'supplier', public.req_text(i, 'supplier', 100),
               'plan', public.req_money(i->>'plan')) order by n), sum(public.req_money(i->>'plan'))
        into items, total from jsonb_array_elements(d->'items') with ordinality e(i, n);
    else
      select jsonb_agg(jsonb_build_object('name', public.req_text(i, 'name', 100), 'qty', public.req_text(i, 'qty', 40)) order by n)
        into items from jsonb_array_elements(d->'items') with ordinality e(i, n);
    end if;
    if exists (select 1 from jsonb_array_elements(items) i where i->>'name' = '') then raise exception 'items missing'; end if;
  end if;

  clean := jsonb_build_object('note', public.req_text(d, 'note', 1000));
  if req_kind = 'activity' then
    if total <= 0 then raise exception 'bad amount'; end if;
    clean := clean || jsonb_build_object('title', public.req_text(d, 'title', 100), 'category', public.req_text(d, 'category', 60),
      'part', public.req_text(d, 'part', 60), 'date', nullif(public.req_date(d, 'date'), '')::date, 'items', items);
    st := 'submitted';
  elsif req_kind = 'expense' then
    total := public.req_money(d->>'amount');
    if total <= 0 then raise exception 'bad amount'; end if;
    clean := clean || jsonb_build_object('title', public.req_text(d, 'title', 100), 'supplier', regexp_replace(public.req_text(d, 'supplier', 100), '\s+', ' ', 'g'),
      'part', public.req_text(d, 'part', 60), 'date', public.req_date(d, 'date')::date, 'doc_kind', d->>'doc_kind',
      'doc_no', public.req_text(d, 'doc_no', 30), 'pay_to', d->>'pay_to', 'invoice_no', '', 'file_hash', public.req_hash(d));
    if clean->>'doc_kind' is null or clean->>'doc_kind' not in ('invoice','demand','receipt','none')
       or clean->>'pay_to' is null or clean->>'pay_to' not in ('supplier','me','none') then
      raise exception 'bad request';
    end if;
    if (clean->>'date')::date > public.today_il() then raise exception 'bad date'; end if;
    if clean->>'pay_to' = 'supplier' and clean->>'supplier' = '' then raise exception 'supplier missing'; end if;
    act := nullif(d->>'activity', '')::uuid;
    if act is not null and act is distinct from r.activity_id then
      perform 1 from public.org_requests q where q.id = act and q.org_id = org and q.kind = 'activity' and q.status = 'approved' for share;
      if not found then raise exception 'activity not approved'; end if;
    end if;
    st := case when coalesce(send, false) then 'submitted' else 'recorded' end;
    if st = 'submitted' and (clean->>'pay_to' = 'none' or clean->>'doc_kind' = 'none') then raise exception 'document missing'; end if;
  elsif req_kind in ('contract','report') then
    total := public.req_money(coalesce(nullif(btrim(d->>'amount'), ''), '0'));   -- not every contract or report has a sum
    clean := clean || jsonb_build_object('title', public.req_text(d, 'title', 100), 'supplier', regexp_replace(public.req_text(d, 'supplier', 100), '\s+', ' ', 'g'),
      'date', nullif(public.req_date(d, 'date'), '')::date, 'file_hash', public.req_hash(d));
    if clean->>'supplier' = '' then raise exception 'other side missing'; end if;
    if req_kind = 'contract' then
      clean := clean || jsonb_build_object('until', nullif(public.req_date(d, 'until'), '')::date);
      if (clean->>'until')::date < (clean->>'date')::date then raise exception 'bad date'; end if;
      if clean->>'file_hash' = '' then raise exception 'file missing'; end if;   -- an approval must say of which text
    end if;
    st := 'submitted';
  elsif req_kind = 'order' then
    clean := clean || jsonb_build_object('items', items, 'urgent', coalesce(d->'urgent' = 'true', false),
      'date', nullif(public.req_date(d, 'date'), '')::date);
    st := 'submitted';
  else
    clean := clean || jsonb_build_object('title', public.req_text(d, 'title', 100), 'place', public.req_text(d, 'place', 100),
      'urgent', coalesce(d->'urgent' = 'true', false));
    st := 'open';
  end if;
  if req_kind <> 'order' and clean->>'title' = '' then raise exception 'title missing'; end if;

  if target is null then
    insert into public.org_requests (org_id, kind, status, activity_id, amount, data, created_by, changed_by)
    values (org, req_kind, st, act, total, clean, auth.uid(), auth.uid()) returning id into target;
    insert into public.org_request_steps (request_id, by_user, action) values (target, auth.uid(), case when st = 'recorded' then 'record' else 'submit' end);
  else
    update public.org_requests set status = st, activity_id = act, amount = total, data = clean, rev = rev + 1,
           changed_by = auth.uid(), updated_at = now() where id = target;
    insert into public.org_request_steps (request_id, by_user, action) values (target, auth.uid(), case when st = 'recorded' then 'record' else 'change' end);
  end if;
  return target;
end $$;

-------------------------------------------------------------------------------
-- Every other step. extra holds what the step needs: paid_on, handler, invoice_no, file_hash (of the approver's file).
-------------------------------------------------------------------------------
create or replace function public.req_act(target uuid, seen_rev integer, act text, step_note text, extra jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.org_requests%rowtype; a record; mine boolean; next text; n text := btrim(coalesce(step_note, ''));
        who uuid; paid date; x jsonb := coalesce(extra, '{}'); seen_ jsonb;
begin
  select * into r from public.org_requests where id = target for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into a from public.req_access(r.module) q where q.org_id = r.org_id;
  if not found or not a.can_write or (r.kind in ('expense','contract','report') and not a.sees_all and r.created_by <> auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if r.rev <> coalesce(seen_rev, 0) then raise exception 'changed meanwhile'; end if;
  if char_length(n) > 500 then raise exception 'too long: note'; end if;
  mine := r.created_by = auth.uid() or a.manages;
  next := r.status; who := r.handler; paid := r.paid_on;

  if act in ('approve','return','reject') then
    if r.kind = 'repair' or not (case when r.module = 'expenses' then a.top else a.manages end) then
      raise exception 'only a manager above approves' using errcode = '42501';
    end if;
    if act = 'approve' and not a.top and auth.uid() in (r.created_by, r.changed_by) then
      raise exception 'you cannot approve your own request' using errcode = '42501';
    end if;
    if act <> 'approve' and n = '' then raise exception 'note missing'; end if;
    -- an approval can be taken back until money moved or the order went out
    if not (r.status = 'submitted' or (r.status = 'approved' and act <> 'approve')) then raise exception 'locked'; end if;
    if r.kind = 'expense' and act = 'approve' and r.activity_id is not null then
      perform 1 from public.org_requests q where q.id = r.activity_id and q.status = 'approved' for share;
      if not found then raise exception 'activity not approved'; end if;
    end if;
    if r.kind = 'activity' and r.status = 'approved' and exists (
         select 1 from public.org_requests q where q.activity_id = r.id and q.status in ('approved','paid')) then
      raise exception 'has approved expenses';
    end if;
    if act = 'approve' then
      if public.req_hash(x) <> '' and public.req_hash(x) is distinct from r.data->>'file_hash' then raise exception 'file differs'; end if;
      seen_ := jsonb_build_object('rev', r.rev, 'amount', r.amount, 'data', r.data, 'file_checked', public.req_hash(x) <> '');
    end if;
    next := case act when 'approve' then 'approved' when 'return' then 'returned' else 'rejected' end;

  elsif act in ('pay','unpay') then
    if r.kind <> 'expense' or not a.pays then raise exception 'not allowed' using errcode = '42501'; end if;
    if r.status <> (case act when 'pay' then 'approved' else 'paid' end) then raise exception 'locked'; end if;
    if act = 'pay' then
      paid := nullif(public.req_date(x, 'paid_on'), '')::date;
      if paid is null or paid > public.today_il() or paid < (r.data->>'date')::date - 366 then raise exception 'bad date'; end if;
      next := 'paid';
    else
      if n = '' then raise exception 'note missing'; end if;
      paid := null; next := 'approved';
    end if;

  elsif act = 'invoice' then   -- paid by a demand for payment; the tax invoice came later
    if r.kind <> 'expense' or not (mine or a.pays) then raise exception 'not allowed' using errcode = '42501'; end if;
    if r.data->>'doc_kind' <> 'demand' or r.status not in ('approved','paid') then raise exception 'locked'; end if;
    if public.req_text(x, 'invoice_no', 30) = '' then raise exception 'document missing'; end if;
    r.data := r.data || jsonb_build_object('invoice_no', public.req_text(x, 'invoice_no', 30));

  elsif act = 'cancel' then
    if not mine then raise exception 'not allowed' using errcode = '42501'; end if;
    if r.status not in ('recorded','submitted','returned','open','in_progress') then raise exception 'locked'; end if;
    if exists (select 1 from public.org_requests q where q.activity_id = r.id and q.status not in ('cancelled','rejected')) then
      raise exception 'has expenses';
    end if;
    next := 'cancelled';

  elsif act = 'ordered' and r.kind = 'order' then
    if r.status <> 'approved' then raise exception 'locked'; end if;
    next := 'ordered';
  elsif act = 'start' and r.kind = 'repair' then
    if r.status <> 'open' then raise exception 'locked'; end if;
    next := 'in_progress'; who := auth.uid();
  elsif act = 'done' and r.module = 'upkeep' then
    if r.status not in ('ordered','open','in_progress') then raise exception 'locked'; end if;
    next := 'done'; if r.kind = 'repair' then who := coalesce(who, auth.uid()); end if;
  elsif act in ('done','reopen') and r.kind in ('contract','report') then   -- signed with the other side, or handed in
    if not (mine or a.pays) then raise exception 'not allowed' using errcode = '42501'; end if;
    if r.status <> (case act when 'done' then 'approved' else 'done' end) then raise exception 'locked'; end if;
    if act = 'reopen' and n = '' then raise exception 'note missing'; end if;
    next := case act when 'done' then 'done' else 'approved' end;
  elsif act = 'reopen' and r.kind = 'repair' then
    if r.status <> 'done' then raise exception 'locked'; end if;
    if n = '' then raise exception 'note missing'; end if;
    next := 'open';
  elsif act = 'assign' and r.kind = 'repair' then
    if r.status not in ('open','in_progress') then raise exception 'locked'; end if;
    who := nullif(x->>'handler', '')::uuid;
    if who is not null and not exists (select 1 from public.org_members m join public.profiles p on p.id = m.user_id and p.status = 'approved'
          where m.org_id = r.org_id and m.user_id = who and m.role = 'staff' and m.perms->>'upkeep' = 'write'
            and (m.valid_until is null or m.valid_until >= public.today_il())) then
      raise exception 'no such member';
    end if;
  elsif act = 'note' then
    if n = '' then raise exception 'note missing'; end if;
  else
    raise exception 'bad request';
  end if;

  update public.org_requests set status = next, handler = who, paid_on = paid, data = r.data, rev = rev + 1, updated_at = now() where id = r.id;
  insert into public.org_request_steps (request_id, by_user, action, note, seen) values (r.id, auth.uid(), act, n, seen_);
end $$;

-------------------------------------------------------------------------------
-- Audit log: ids, kinds and statuses, never names, amounts or notes
-------------------------------------------------------------------------------
create or replace function public.audit_requests() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.org_requests%rowtype;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  perform public.audit_write(case tg_op when 'INSERT' then 'request_add' when 'UPDATE' then 'request_change' else 'request_delete' end,
    r.created_by, null, jsonb_build_object('org', r.org_id, 'request', r.id, 'kind', r.kind,
      'status', case when tg_op = 'UPDATE' and old.status <> new.status then jsonb_build_array(old.status, new.status) else to_jsonb(r.status) end));
  return null;
end $$;
drop trigger if exists audit_requests on public.org_requests;
create trigger audit_requests after insert or update or delete on public.org_requests
  for each row execute function public.audit_requests();

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p
            where p.pronamespace = 'public'::regnamespace and (p.proname like 'req\_%' or p.proname = 'audit_requests') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('req_modules','req_list','req_save','req_act') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

commit;

-- Check: anon is false everywhere; authenticated is true only for req_modules, req_list, req_save, req_act.
select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated
  from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'req\_%' or p.proname = 'audit_requests') order by 3, 1;
