-- Audit log: who changed what, and when (version 1.5.4). Run once, after schema.sql; safe to run again.
-- The database writes every row by itself, through triggers. Nobody can add, change or delete rows from the
-- site, admins included. (activity_log is different: there each user's browser writes that user's own journal.)
-- Values the user typed (names, labels, amounts) are never copied here, because rows cannot be deleted later.
-- Limit: the owner of the Supabase project can still remove the protection itself from the SQL editor.
begin;

create table if not exists public.audit_log (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  actor        uuid,                 -- who did it; null = not from the site (server job, sign-up, SQL editor)
  actor_email  text,
  via          text not null,        -- 'site', or the database role that made the change
  action       text not null,
  target       uuid,                 -- whose data or account
  target_email text,
  detail       jsonb not null default '{}'::jsonb
);
-- No foreign keys on purpose: the log must outlive a deleted account.
alter table public.audit_log enable row level security;
alter table public.audit_log force row level security;
revoke all on public.audit_log from public, anon, authenticated, service_role;
grant select on public.audit_log to authenticated;
drop policy if exists "audit: admin reads" on public.audit_log;
create policy "audit: admin reads" on public.audit_log for select to authenticated
  using ((select public.is_admin()));

-- Refuse every change to existing rows, whoever asks, the database owner and server jobs included.
create or replace function public.audit_locked() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'audit_log rows cannot be changed or deleted' using errcode = '42501';
end $$;
revoke all on function public.audit_locked() from public, anon, authenticated;
drop trigger if exists audit_locked_rows on public.audit_log;
create trigger audit_locked_rows before update or delete on public.audit_log
  for each row execute function public.audit_locked();
drop trigger if exists audit_locked_truncate on public.audit_log;
create trigger audit_locked_truncate before truncate on public.audit_log
  for each statement execute function public.audit_locked();
alter table public.audit_log enable always trigger audit_locked_rows;
alter table public.audit_log enable always trigger audit_locked_truncate;

-- The only writer. Emails are stored as they were at the time.
create or replace function public.audit_write(act text, tgt uuid, tgt_email text, info jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor, actor_email, via, action, target, target_email, detail)
  values (auth.uid(),
          (select email from public.profiles where id = auth.uid()),
          case when auth.uid() is not null then 'site' else session_user::text end,
          act, tgt,
          coalesce(tgt_email, (select email from public.profiles where id = tgt)),
          coalesce(info, '{}'::jsonb));
$$;
revoke all on function public.audit_write(text, uuid, text, jsonb) from public, anon, authenticated;

-- Saved items: which record, in which topic, and the names of the fields that changed (never their values).
create or replace function public.audit_items() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.items%rowtype; info jsonb;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_op = 'UPDATE' and old.data = new.data and old.kind = new.kind
     and old.key = new.key and old.user_id = new.user_id then
    return null;   -- saved again without a change
  end if;
  info := jsonb_strip_nulls(jsonb_build_object('kind', r.kind, 'key', r.key, 'topic', left(r.data->>'topic', 80)));
  if tg_op = 'UPDATE' then
    info := info || jsonb_build_object('fields', (
      select coalesce(jsonb_agg(left(k, 40)), '[]') from (
        select k from (select jsonb_object_keys(old.data || new.data) k) a
         where old.data->k is distinct from new.data->k order by k limit 20) b));
  end if;
  perform public.audit_write(case tg_op when 'INSERT' then 'item_add' when 'UPDATE' then 'item_change' else 'item_delete' end,
                             r.user_id, null, info);
  return null;
end $$;
revoke all on function public.audit_items() from public, anon, authenticated;
drop trigger if exists audit_items on public.items;
create trigger audit_items after insert or update or delete on public.items
  for each row execute function public.audit_items();

-- Accounts: new, deleted, and changes to approval, role and license, with the old and the new value.
create or replace function public.audit_profiles() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o jsonb; n jsonb; info jsonb;
begin
  if tg_op = 'INSERT' then
    perform public.audit_write('account_add', new.id, new.email,
      jsonb_build_object('status', new.status, 'role', new.role));
    return null;
  elsif tg_op = 'DELETE' then
    perform public.audit_write('account_delete', old.id, old.email,
      jsonb_build_object('status', old.status, 'role', old.role));
    return null;
  end if;
  o := to_jsonb(old); n := to_jsonb(new);
  select jsonb_object_agg(k, jsonb_build_array(o->k, n->k)) into info
    from unnest(array['email','status','role','license_until','modules','max_institutions','notify_requests']) k
   where o->k is distinct from n->k;
  if old.institutions is distinct from new.institutions then   -- codes only, without names
    info := coalesce(info, '{}') || jsonb_build_object('institutions', jsonb_build_array(
      jsonb_path_query_array(old.institutions, '$[*].code'), jsonb_path_query_array(new.institutions, '$[*].code')));
  end if;
  if info is not null then   -- reminder dates and the like are not logged
    perform public.audit_write('account_change', new.id, new.email, info);
  end if;
  return null;
end $$;
revoke all on function public.audit_profiles() from public, anon, authenticated;
drop trigger if exists audit_profiles on public.profiles;
create trigger audit_profiles after insert or update or delete on public.profiles
  for each row execute function public.audit_profiles();

-- For screens that export or download a list of students or employees: call this BEFORE handing over the
-- file, and stop if it fails. what = the kind of list, never the names in it.
-- export_start (export-control.sql) replaces it and closes it; after running this file, run export-control.sql again.
create or replace function public.log_export(what text, row_count integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_approved() or not public.mfa_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(what)), 0) not between 1 and 80 or coalesce(row_count, -1) < 0 then
    raise exception 'bad export details';
  end if;
  perform public.audit_write('export', auth.uid(), null, jsonb_build_object('what', btrim(what), 'rows', row_count));
end $$;
revoke all on function public.log_export(text, integer) from public, anon;
grant execute on function public.log_export(text, integer) to authenticated;

commit;

-- Check: four triggers, and only SELECT for authenticated.
select c.relname as "table", t.tgname as "trigger", t.tgenabled as enabled
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
 where t.tgname like 'audit%' and not t.tgisinternal order by 1, 2;
select grantee, privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'audit_log' and grantee <> 'postgres';
