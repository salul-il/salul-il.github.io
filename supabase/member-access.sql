-- A person who works only through an institution, without a personal license, can keep tasks, write to the admin, read the
-- exposed explanations and see their own journal, while the license of the institution or of its owner is valid.
-- Run after schema, activity-log, support, site-content and orgs; safe to run again. No table or row changes.
-- The same text is in those files, so running them again keeps it. An older copy of them, inside an earlier combined
-- script, brings the old rules back: then run this file again.
begin;

-- A valid license: the user's own, or that of an institution or owner where they work now (orgs.sql, if installed).
-- Opens only what belongs to the user alone and to no module: tasks, messages to the admin, the user's own journal and
-- the exposed explanations. Calculations, topics and documents need the personal license, is_approved().
create or replace function public.has_access() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.is_approved() then return true; end if;
  -- an admin never enters this way: without two-factor they reach only their own profile row
  if to_regprocedure('public.org_access()') is null
     or not exists (select 1 from public.profiles where id = auth.uid() and status = 'approved' and role <> 'admin') then
    return false;
  end if;
  return exists (select 1 from public.org_access());
end $$;
revoke all on function public.has_access() from public, anon;
grant execute on function public.has_access() to authenticated;

drop policy if exists "items: read own or admin" on public.items;
create policy "items: read own or admin" on public.items for select to authenticated
  using (((select auth.uid()) = user_id and (select public.has_access()) and (kind = 'task' or (select public.is_approved()))) or (select public.is_admin()));
drop policy if exists "items: insert own" on public.items;
create policy "items: insert own" on public.items for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.has_access()) and (kind = 'task' or (select public.is_approved())));
drop policy if exists "items: update own" on public.items;
create policy "items: update own" on public.items for update to authenticated
  using ((select auth.uid()) = user_id and (select public.has_access()) and (kind = 'task' or (select public.is_approved())))
  with check ((select auth.uid()) = user_id and (select public.has_access()) and (kind = 'task' or (select public.is_approved())));
drop policy if exists "items: delete own" on public.items;
create policy "items: delete own" on public.items for delete to authenticated
  using ((select auth.uid()) = user_id and (select public.has_access()) and (kind = 'task' or (select public.is_approved())));

drop policy if exists "support: read own or admin" on public.support_messages;
create policy "support: read own or admin" on public.support_messages for select to authenticated
  using (((select auth.uid()) = user_id and (select public.has_access())) or (select public.is_admin()));
drop policy if exists "support: insert own" on public.support_messages;
create policy "support: insert own" on public.support_messages for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.has_access()));

drop policy if exists "log: read own or admin" on public.activity_log;
create policy "log: read own or admin" on public.activity_log for select to authenticated
  using (((select auth.uid()) = user_id and (select public.has_access())) or (select public.is_admin()));
drop policy if exists "log: insert own" on public.activity_log;
create policy "log: insert own" on public.activity_log for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.has_access()) and source = 'user' and at > now() - interval '1 minute');

drop policy if exists "content: approved users read exposed items" on public.site_content;
create policy "content: approved users read exposed items" on public.site_content for select to authenticated
  using (visible and (select public.has_access()));

commit;

-- Check: one row, true in every column.
select count(*) = 9 as nine_rules,
       has_function_privilege('authenticated', 'public.has_access()', 'execute') as open_to_users,
       not has_function_privilege('anon', 'public.has_access()', 'execute') as closed_to_visitors,
       (select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
         where oid in ('public.items'::regclass, 'public.support_messages'::regclass, 'public.activity_log'::regclass, 'public.site_content'::regclass)) as tables_protected
  from pg_policies where schemaname = 'public' and concat(qual, with_check) like '%has_access%';
