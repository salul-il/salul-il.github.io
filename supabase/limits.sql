-- Daily limits, so that one account cannot fill the database for everybody, and two small corrections.
-- Run once, after schema.sql, activity-log.sql, audit-log.sql and requests.sql. Safe to run again.
--   * activity_log: up to 2,000 rows a day for each user, and the time of a row is the server's.
--   * items: up to 10,000 saves a day for each user (an account holds up to 3,000 rows, so a full restore fits three times).
--     Counted between statements, so the last one may pass the limit by the rows of one account. Deleting is never limited.
--   * A write to the rows of another user is refused before anything about that user is looked at.
--   * The address in the admin's list follows the account when a user changes it.
-- To undo: drop the triggers activity_limit, items_first and profile_email.
begin;

create or replace function public.activity_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.source <> 'user' then return new; end if;
  new.at := now();
  if (select count(*) from public.activity_log where user_id = new.user_id and source = 'user' and at > now() - interval '1 day') >= 2000 then
    raise exception 'daily limit reached';
  end if;
  return new;
end $$;
revoke all on function public.activity_limit() from public, anon, authenticated;
drop trigger if exists activity_limit on public.activity_log;
create trigger activity_limit before insert on public.activity_log for each row execute function public.activity_limit();

-- Every save of an item writes one row to audit_log, so that is where the saves are counted.
create index if not exists audit_log_actor_at on public.audit_log (actor, at desc);

-- Runs before items_guard: PostgreSQL runs the triggers of a table by the order of their names.
create or replace function public.items_first() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;   -- the server itself
  if new.user_id is distinct from auth.uid() then raise exception 'not allowed' using errcode = '42501'; end if;
  if (select count(*) from public.audit_log where actor = auth.uid() and at > now() - interval '1 day' and action in ('item_add','item_change')) >= 10000 then
    raise exception 'daily limit reached';
  end if;
  return new;
end $$;
revoke all on function public.items_first() from public, anon, authenticated;
drop trigger if exists items_first on public.items;
create trigger items_first before insert or update on public.items for each row execute function public.items_first();

-- An error here must never stop a change of the account itself.
create or replace function public.profile_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return null;
exception when others then
  raise warning 'Mosdit: the address in the profile of % was not updated: %', new.id, sqlerrm;
  return null;
end $$;
revoke all on function public.profile_email() from public, anon, authenticated;
drop trigger if exists profile_email on auth.users;
create trigger profile_email after update on auth.users
  for each row when (old.email is distinct from new.email) execute function public.profile_email();
update public.profiles p set email = u.email from auth.users u where u.id = p.id and u.email is distinct from p.email;

commit;

-- Check: 3 triggers, and true.
select (select count(*) from pg_trigger where tgname in ('activity_limit','items_first','profile_email') and not tgisinternal and tgenabled <> 'D') as triggers,
       not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('activity_limit','items_first','profile_email')
         and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) as closed;
