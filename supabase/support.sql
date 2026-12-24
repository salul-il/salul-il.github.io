-- Messages from users to the system admin (M-044, version 1.9). Safe to run again.
-- Run after schema.sql, activity-log.sql and audit-log.sql. privacy.sql defines the same delete_my_data() as here,
-- so it may run before or after. (The first privacy.sql, of version 1.5.6, did not delete messages: run this file after it.)
-- The site works without this file: until it is installed, the screen offers an email address instead.
begin;

create table if not exists public.support_messages (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  topic      text not null check (topic in ('bug','question','idea','license','other')),
  body       text not null check (char_length(btrim(body)) between 5 and 2000),
  created_at timestamptz not null default now(),
  reply      text not null default '' check (char_length(reply) <= 2000),
  closed     boolean not null default false,
  answered_at timestamptz
);
create index if not exists support_messages_user on public.support_messages (user_id, id desc);
alter table public.support_messages enable row level security;
alter table public.support_messages force row level security;
revoke all on public.support_messages from anon, authenticated;
grant select on public.support_messages to authenticated;
grant insert (topic, body) on public.support_messages to authenticated;   -- nothing else can be set from the site

drop policy if exists "support: read own or admin" on public.support_messages;
create policy "support: read own or admin" on public.support_messages for select to authenticated
  using (((select auth.uid()) = user_id and (select public.is_approved())) or (select public.is_admin()));
drop policy if exists "support: insert own" on public.support_messages;
create policy "support: insert own" on public.support_messages for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_approved()));
drop policy if exists "support: require 2FA when enabled" on public.support_messages;
create policy "support: require 2FA when enabled" on public.support_messages as restrictive to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- At most 20 messages a day from one user.
create or replace function public.support_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('support:' || new.user_id::text, 0));
  -- the audit log is counted too: it stays when the user deletes the messages
  if greatest((select count(*) from public.support_messages where user_id = new.user_id and created_at > now() - interval '1 day'),
              (select count(*) from public.audit_log
                where action = 'support_add' and target = new.user_id and at > now() - interval '1 day')) >= 20 then
    raise exception 'support limit reached';
  end if;
  return new;
end $$;
revoke all on function public.support_guard() from public, anon, authenticated;
drop trigger if exists support_guard on public.support_messages;
create trigger support_guard before insert on public.support_messages
  for each row execute function public.support_guard();

-- Audit log: that a message was sent, answered or deleted, never what it says.
create or replace function public.audit_support() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.support_messages%rowtype;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  perform public.audit_write(case tg_op when 'INSERT' then 'support_add' when 'UPDATE' then 'support_answer' else 'support_delete' end,
                             r.user_id, null, jsonb_build_object('support', r.topic));
  return null;
end $$;
revoke all on function public.audit_support() from public, anon, authenticated;
drop trigger if exists audit_support on public.support_messages;
create trigger audit_support after insert or update or delete on public.support_messages
  for each row execute function public.audit_support();

-- Admin: all messages, open ones first, with who sent them.
create or replace function public.admin_list_support()
returns table (id bigint, topic text, body text, created_at timestamptz, reply text, closed boolean, answered_at timestamptz,
               email text, full_name text, org_name text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  return query
    select s.id, s.topic, s.body, s.created_at, s.reply, s.closed, s.answered_at, p.email, p.full_name, p.org_name
      from public.support_messages s left join public.profiles p on p.id = s.user_id
     order by s.closed, s.id desc limit 500;
end $$;

create or replace function public.admin_answer_support(message bigint, answer text, done boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  update public.support_messages
     set reply = btrim(coalesce(answer, '')), closed = coalesce(done, false), answered_at = now()
   where id = message;
  if not found then raise exception 'no such message'; end if;
end $$;
revoke all on function public.admin_list_support() from public, anon;
revoke all on function public.admin_answer_support(bigint, text, boolean) from public, anon;
grant execute on function public.admin_list_support() to authenticated;
grant execute on function public.admin_answer_support(bigint, text, boolean) to authenticated;

-- "Delete all my data" (privacy.sql) also deletes the user's messages.
create or replace function public.delete_my_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.mfa_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- Someone who belongs only to an institution has no personal license, and may still have their own data
  if not public.is_approved() then
    if to_regclass('public.org_members') is null then raise exception 'not allowed' using errcode = '42501'; end if;
    if not exists (select 1 from public.org_members m join public.profiles p on p.id = m.user_id
                    where m.user_id = auth.uid() and p.status = 'approved' and p.role <> 'admin') then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end if;
  delete from public.items        where user_id = auth.uid();
  delete from public.activity_log where user_id = auth.uid();
  if to_regclass('public.support_messages') is not null then   -- installed by support.sql
    delete from public.support_messages where user_id = auth.uid();
  end if;
  if to_regclass('public.mail_boxes') is not null then   -- installed by mail-in.sql
    delete from public.mail_boxes     where user_id = auth.uid();
    delete from public.mail_drafts    where user_id = auth.uid();
    delete from public.task_reminders where user_id = auth.uid();
  end if;
end $$;
revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

commit;

-- Check: authenticated has SELECT on the table, and INSERT on two columns only.
select privilege_type, column_name from information_schema.column_privileges
 where table_schema = 'public' and table_name = 'support_messages' and grantee = 'authenticated'
   and privilege_type <> 'SELECT' order by 1, 2;
