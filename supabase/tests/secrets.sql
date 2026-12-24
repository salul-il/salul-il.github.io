-- The admin email, the reminders, and the move from the old secret names (rename-secrets.sql).
\set ON_ERROR_STOP on
\o /dev/null
select vault.create_secret('key-1','mosdit_brevo_api_key'), vault.create_secret('from@test.invalid','mosdit_notify_sender'),
       vault.create_secret('https://site.test/','mosdit_site_url');
truncate t.log;
insert into auth.users (id,email,raw_user_meta_data) values ('99999999-0000-0000-0000-000000000009','new@test.invalid','{"full_name":"<b>x","org_name":"Org"}');
select t.ok(t.n('net.sent')=0, 'no email before the address is verified');
update auth.users set email_confirmed_at=now() where email='new@test.invalid';
select t.ok((select count(*)=1 and bool_and(headers->>'api-key'='key-1' and body->>'htmlContent' like '%&lt;b&gt;x%') from net.sent), 'one email, with escaped text');

-- Put the old names back, as on a project from before version 1.5.9, and convert.
do $$ declare f record; begin
  update vault.secrets set name=replace(name,'mosdit_','cnet_');
  for f in select oid from pg_proc where pronamespace='public'::regnamespace and prosrc like '%mosdit\_%' loop
    execute replace(pg_get_functiondef(f.oid),'mosdit_','cnet_'); end loop;
  update cron.job set jobname='salul-license-reminders' where jobname like '%license%';
end $$;
create table t.before as select proname, md5(replace(prosrc,'cnet_','mosdit_')) h, proacl::text a, proconfig::text c from pg_proc where pronamespace='public'::regnamespace;
\i supabase/rename-secrets.sql
\i supabase/rename-secrets.sql
\o /dev/null
select t.ok((select count(*)=0 from (select proname,h,a,c from t.before except
  select proname,md5(prosrc),proacl::text,proconfig::text from pg_proc where pronamespace='public'::regnamespace) d), 'only the names changed in the functions, permissions stay');
select t.ok((select string_agg(jobname,',')='mosdit-license-reminders' from cron.job where jobname like '%license%'), 'one job, with the new name');
update public.profiles set license_until=public.today_il()+5 where email='b@test.invalid';
select public.send_license_reminders();
select t.ok(exists(select 1 from net.sent where body->>'subject' like '%מסתיים%' and headers->>'api-key'='key-1'), 'reminders work after the change');
insert into auth.users (email,email_confirmed_at) values ('google@test.invalid',now());
select t.ok(not exists(select 1 from net.sent where body->>'subject' like '%google@test.invalid%'), 'no email yet for a request without details');
insert into auth.users (email,email_confirmed_at,raw_user_meta_data) values ('new2@test.invalid',now(),'{"org_name":"Org"}');
select t.ok(exists(select 1 from net.sent where body->>'subject' like '%new2@test.invalid%'), 'the admin email works after the change');

-- A missing value cancels everything.
update vault.secrets set name=replace(name,'mosdit_','cnet_'), secret=case when name='mosdit_site_url' then '' else secret end;
\set ON_ERROR_STOP off
\set VERBOSITY sqlstate
\i supabase/rename-secrets.sql
rollback;
\set VERBOSITY default
\set ON_ERROR_STOP on
\o /dev/null
select t.ok((select count(*)=3 from vault.secrets where name like 'cnet\_%'), 'on a problem nothing is renamed');
\o
select 'secrets: ' || count(*) || ' checks passed' from t.log;
