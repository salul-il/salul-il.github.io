-- Export of everything kept about an account, and account deletion on request (M-112).
-- Run once, after schema.sql, activity-log.sql, audit-log.sql and privacy.sql; safe to run again.
-- support.sql and orgs.sql may be installed before or after: their tables are included as soon as they exist.
-- Nothing is deleted by running this file. Until it runs, the site hides the export and deletion buttons.
--
-- Deletion takes two people: the user asks (and may cancel), and an admin deletes after typing the account's email.
-- audit_log is not touched: its rows cannot be deleted, so the email and the kind of each action stay there
-- (this is written in privacy.html). They never hold what the user typed.
begin;

-- 1. Requests to delete an account. Written only by the two functions below, which also record them in audit_log.
create table if not exists public.deletion_requests (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now()
);
alter table public.deletion_requests enable row level security;
alter table public.deletion_requests force row level security;
revoke all on public.deletion_requests from public, anon, authenticated;
grant select on public.deletion_requests to authenticated;
drop policy if exists "deletion: read own or admin" on public.deletion_requests;
create policy "deletion: read own or admin" on public.deletion_requests for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));
drop policy if exists "deletion: require 2FA when enabled" on public.deletion_requests;
create policy "deletion: require 2FA when enabled" on public.deletion_requests as restrictive for select to authenticated
  using ((select public.mfa_ok()));

create or replace function public.request_account_deletion() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.mfa_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'an admin account cannot be deleted from the site';
  end if;
  if (select count(*) from public.audit_log where action = 'delete_request' and target = auth.uid() and at > now() - interval '1 day') >= 5 then
    raise exception 'request limit reached';
  end if;
  insert into public.deletion_requests (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  if found then perform public.audit_write('delete_request', auth.uid(), null, null); end if;
end $$;

create or replace function public.cancel_account_deletion() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.mfa_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.deletion_requests where user_id = auth.uid();
  if found then perform public.audit_write('delete_cancel', auth.uid(), null, null); end if;
end $$;

-- 2. Everything the database keeps about one account, in one document. Users get their own; an admin gets anyone's.
--    One function instead of several reads, because the API returns at most 1000 rows per read.
--    Rows of audit_log say only whether the user, an admin or the system acted, not which admin.
create or replace function public.export_account(target uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t uuid := coalesce(target, auth.uid()); res jsonb; runs jsonb;
begin
  if t is null or not (public.is_admin() or (t = auth.uid() and public.mfa_ok())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- Someone who belongs only to an institution has no personal license, and may still have their own data
  if not public.is_admin() and not public.is_approved() then
    if to_regclass('public.org_members') is null then raise exception 'not allowed' using errcode = '42501'; end if;
    if not exists (select 1 from public.org_members m join public.profiles p on p.id = m.user_id
                    where m.user_id = auth.uid() and p.status = 'approved' and p.role <> 'admin') then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end if;
  select jsonb_build_object(
    'exported_at', now(),
    'account', jsonb_build_object(
      'email', p.email, 'full_name', p.full_name, 'org_name', p.org_name, 'org_role', p.org_role, 'phone', p.phone,
      'request_note', p.request_note, 'status', p.status, 'role', p.role, 'created_at', p.created_at,
      'approved_at', p.approved_at, 'license_until', p.license_until, 'modules', p.modules,
      'institutions', p.institutions, 'max_institutions', p.max_institutions,
      'export_blocked', to_jsonb(p)->'export_blocked',   -- null until export-control.sql is run
      'last_sign_in_at', u.last_sign_in_at, 'sign_in_methods', u.raw_app_meta_data->'providers',
      'sign_up_details', u.raw_user_meta_data),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('key', i.key, 'kind', i.kind, 'ts', i.ts,
                'updated_at', i.updated_at, 'data', i.data) order by i.ts), '[]') from public.items i where i.user_id = t),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('at', a.at, 'source', a.source, 'action', a.action,
                'detail', a.detail, 'topic', to_jsonb(a)->'topic') order by a.at), '[]') from public.activity_log a where a.user_id = t),
    'audit', (select coalesce(jsonb_agg(jsonb_build_object('at', g.at, 'action', g.action, 'detail', g.detail,
                'by', case when g.actor = t then 'user' when g.actor is not null then 'admin' else 'system' end)
                order by g.id), '[]') from public.audit_log g where g.target = t))
    into res
    from public.profiles p left join auth.users u on u.id = p.id where p.id = t;
  if res is null then raise exception 'no such account'; end if;
  if to_regclass('strength.calls') is not null then   -- when the user ran the strength model (kept for the daily limit)
    execute 'select jsonb_agg(at order by at) from strength.calls where user_id = $1' into runs using t;
  end if;
  res := res || jsonb_build_object('strength_runs', coalesce(runs, '[]'));
  if to_regclass('public.support_messages') is not null then   -- installed by support.sql
    execute $q$select jsonb_agg(jsonb_build_object('at', created_at, 'topic', topic, 'body', body, 'reply', reply,
      'closed', closed, 'answered_at', answered_at) order by id) from public.support_messages where user_id = $1$q$ into runs using t;
    res := res || jsonb_build_object('support', coalesce(runs, '[]'));
  end if;
  if to_regclass('public.org_members') is not null then   -- installed by orgs.sql
    execute $q$select jsonb_agg(jsonb_build_object('org', o.name, 'role', m.role, 'title', m.title, 'perms', m.perms,
      'valid_until', m.valid_until, 'created_at', m.created_at) order by m.created_at)
      from public.org_members m join public.orgs o on o.id = m.org_id where m.user_id = $1$q$ into runs using t;
    res := res || jsonb_build_object('memberships', coalesce(runs, '[]'));
  end if;
  if to_regclass('public.setup_requests') is not null then   -- the first-entry wizard, while the account is pending
    execute 'select institutions from public.setup_requests where user_id = $1' into runs using t;
    res := res || jsonb_build_object('setup_request', runs);
  end if;
  if to_regclass('public.mail_boxes') is not null then   -- installed by mail-in.sql. Without the code: it is a secret
    execute $q$select jsonb_build_object(
      'addresses', (select coalesce(jsonb_agg(jsonb_build_object('inst', inst, 'senders', senders, 'created_at', created_at) order by inst), '[]') from public.mail_boxes where user_id = $1),
      'waiting', (select coalesce(jsonb_agg(data || jsonb_build_object('inst', inst, 'created_at', created_at) order by created_at), '[]') from public.mail_drafts where user_id = $1 and open),
      'reminders_sent', (select coalesce(jsonb_agg(due order by due), '[]') from public.task_reminders where user_id = $1))$q$ into runs using t;
    res := res || jsonb_build_object('mail', runs);
  end if;
  if to_regclass('public.org_requests') is not null then   -- installed by requests.sql: only what this user submitted
    execute $q$select jsonb_agg(jsonb_build_object('org', o.name, 'kind', r.kind, 'status', r.status, 'amount', r.amount,
      'data', r.data, 'paid_on', r.paid_on, 'created_at', r.created_at) order by r.created_at)
      from public.org_requests r join public.orgs o on o.id = r.org_id where r.created_by = $1$q$ into runs using t;
    res := res || jsonb_build_object('requests', coalesce(runs, '[]'));
  end if;
  if to_regclass('public.vault_log') is not null then   -- installed by org-vault.sql: what this user did there. The cards belong to the institution
    execute $q$select jsonb_agg(jsonb_build_object('at', l.at, 'org', o.name, 'module', l.module, 'action', l.action, 'cards', l.n) order by l.id)
      from public.vault_log l left join public.orgs o on o.id = l.org_id where l.actor = $1$q$ into runs using t;
    res := res || jsonb_build_object('institution_records_log', coalesce(runs, '[]'));
    execute $q$select jsonb_agg(jsonb_build_object('org', o.name, 'at', v.set_at) order by v.set_at)
      from public.vault_people v join public.orgs o on o.id = v.org_id where v.user_id = $1$q$ into runs using t;
    res := res || jsonb_build_object('linked_to_timetable', coalesce(runs, '[]'));
  end if;
  if to_regclass('public.vault_people_pupils') is not null then   -- org-vault-pupils.sql: where this user may see the names of their pupils
    execute $q$select jsonb_agg(jsonb_build_object('org', o.name, 'at', s.set_at) order by s.set_at)
      from public.vault_people_pupils s join public.orgs o on o.id = s.org_id where s.user_id = $1$q$ into runs using t;
    res := res || jsonb_build_object('may_see_own_pupils', coalesce(runs, '[]'));
  end if;
  if to_regclass('public.signin_log') is not null and public.is_admin() then   -- signins.sql: the sign-in log is for admins only
    execute $q$select jsonb_agg(jsonb_build_object('at', at, 'kind', kind, 'agent', agent, 'ip', host(ip), 'flags', flags) order by id)
      from public.signin_log where user_id = $1$q$ into runs using t;
    res := res || jsonb_build_object('signins', coalesce(runs, '[]'));
  end if;
  perform public.audit_write('export', t, null,
    jsonb_build_object('what', 'כל נתוני החשבון', 'rows', jsonb_array_length(res->'items')));
  return res;
end $$;

-- 3. Delete an account for good: admin only, never an admin's account, and only with the account's exact email.
create or replace function public.admin_delete_account(target uuid, confirm_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.profiles%rowtype;
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  select * into p from public.profiles where id = target for update;
  if not found then raise exception 'no such account'; end if;
  if p.role = 'admin' or target = auth.uid() then
    raise exception 'an admin account cannot be deleted from the site';
  end if;
  if lower(btrim(coalesce(confirm_email, ''))) is distinct from lower(p.email) then
    raise exception 'the email does not match the account';
  end if;
  -- Data first, while the profile still exists, so audit_log can name the account in each row.
  delete from public.items        where user_id = target;
  delete from public.activity_log where user_id = target;
  if to_regclass('public.support_messages') is not null then delete from public.support_messages where user_id = target; end if;
  if to_regclass('public.org_members') is not null then delete from public.org_members where user_id = target; end if;
  if to_regclass('public.org_invites') is not null then delete from public.org_invites where email in (lower(btrim(p.email)), (select lower(u.email) from auth.users u where u.id = target));
    -- Invitations the account sent open nothing any more; left waiting, they would use up a place in the institution
    update public.org_invites set cancelled_at = now() where invited_by = target and accepted_at is null and cancelled_at is null;
  end if;
  -- Two tables of the sign-in service that have no link to auth.users, so they would stay: its own log, with the name, the address
  -- and the IP (signin_log keeps the sign-ins themselves, without the address), and sign-ins that were started and not finished.
  if to_regclass('auth.audit_log_entries') is not null and has_table_privilege('auth.audit_log_entries', 'select') and has_table_privilege('auth.audit_log_entries', 'delete') then
    delete from auth.audit_log_entries where payload->>'actor_id' = target::text or payload->'traits'->>'user_id' = target::text;
  end if;
  if to_regclass('auth.flow_state') is not null and has_table_privilege('auth.flow_state', 'select') and has_table_privilege('auth.flow_state', 'delete') then
    delete from auth.flow_state where user_id = target;
  end if;
  delete from auth.users          where id = target;   -- the profile, sign-in methods and sessions go with it
end $$;

revoke all on function public.request_account_deletion()       from public, anon;
revoke all on function public.cancel_account_deletion()        from public, anon;
revoke all on function public.export_account(uuid)             from public, anon;
revoke all on function public.admin_delete_account(uuid, text) from public, anon;
grant execute on function public.request_account_deletion()       to authenticated;
grant execute on function public.cancel_account_deletion()        to authenticated;
grant execute on function public.export_account(uuid)             to authenticated;
grant execute on function public.admin_delete_account(uuid, text) to authenticated;

commit;

-- Check: every table of ours that points at auth.users is emptied with the account (all rows should say CASCADE).
select conrelid::regclass as "table", case confdeltype when 'c' then 'CASCADE' else 'CHECK THIS ONE' end as on_delete
  from pg_constraint where confrelid = 'auth.users'::regclass and contype = 'f' and connamespace <> 'auth'::regnamespace;
