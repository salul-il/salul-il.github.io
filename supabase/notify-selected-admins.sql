-- NOT IN USE, do not run for now. Decision of 23.12.2026: every admin gets the email (task M-088, for later).
--
-- When run: the "new join request" email goes only to admins whose profiles.notify_requests is true.
-- Run once in Supabase > SQL Editor. Safe to run again.
-- Changes one condition inside the live function and leaves everything else in it as is,
-- so there is no need to run schema.sql again.

alter table public.profiles add column if not exists notify_requests boolean not null default true;

do $$
declare
  old_cond constant text := 'where role = ''admin'' and status = ''approved'' and email is not null';
  new_cond constant text := 'where role = ''admin'' and status = ''approved'' and notify_requests and email is not null';
  def text := pg_get_functiondef('public.notify_admin_new_request(uuid)'::regprocedure);
begin
  if position(new_cond in def) > 0 then
    raise notice 'Already applied, nothing to change';
  elsif position(old_cond in def) = 0 then
    raise exception 'notify_admin_new_request is not in the expected form, nothing was changed';
  else
    execute replace(def, old_cond, new_cond);
  end if;
end $$;

-- To stop the email for one admin (their admin access stays as it is):
--   update public.profiles set notify_requests = false where email = 'ADMIN-EMAIL@example.com';

-- To undo: run the block above with old_cond and new_cond swapped,
-- or set notify_requests = true for every admin.

-- Check: who receives the email.
select email, notify_requests from public.profiles where role = 'admin' and status = 'approved';
