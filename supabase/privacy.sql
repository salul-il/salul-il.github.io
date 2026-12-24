-- Privacy fixes (version 1.5.6). Run after schema.sql, activity-log.sql and audit-log.sql; safe to run again.
-- Run it BEFORE publishing version 1.5.6 of the site: the "delete all my data" button calls delete_my_data().
begin;

-- 1. "Delete all my data": the user's saved items, activity journal and messages to the admin, all or nothing.
--    activity_log itself stays append-only: this function is the only way to delete from it.
--    audit_log is not touched, and records the deletion through its own triggers.
--    support.sql defines the same function again, word for word, so the order of the two files does not matter.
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

-- 2. Google sends a link to the profile picture at every sign-in. The site never shows it, so it is
--    dropped before the row is saved. Name, email and everything else stay as they are.
create or replace function public.drop_avatar_user() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.raw_user_meta_data := new.raw_user_meta_data - array['avatar_url', 'picture'];
  return new;
end $$;
create or replace function public.drop_avatar_identity() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.identity_data := new.identity_data - array['avatar_url', 'picture'];
  return new;
end $$;
revoke all on function public.drop_avatar_user()     from public, anon, authenticated;
revoke all on function public.drop_avatar_identity() from public, anon, authenticated;

drop trigger if exists drop_avatar on auth.users;
create trigger drop_avatar before insert or update on auth.users
  for each row when (new.raw_user_meta_data ?| array['avatar_url', 'picture'])
  execute function public.drop_avatar_user();
drop trigger if exists drop_avatar on auth.identities;
create trigger drop_avatar before insert or update on auth.identities
  for each row when (new.identity_data ?| array['avatar_url', 'picture'])
  execute function public.drop_avatar_identity();

-- 3. Remove the picture links that were already saved (the triggers above do the work).
update auth.users      set raw_user_meta_data = raw_user_meta_data where raw_user_meta_data ?| array['avatar_url', 'picture'];
update auth.identities set identity_data      = identity_data      where identity_data      ?| array['avatar_url', 'picture'];

commit;

-- Check: both numbers are 0.
select (select count(*) from auth.users      where raw_user_meta_data ?| array['avatar_url', 'picture']) as users_with_picture,
       (select count(*) from auth.identities where identity_data      ?| array['avatar_url', 'picture']) as identities_with_picture;
