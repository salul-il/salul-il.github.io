-- The admin email, the reminders, and the check on the names of the email secrets.
\set ON_ERROR_STOP on
\o /dev/null
select vault.create_secret('key-1','mosdit_brevo_api_key'), vault.create_secret('from@test.invalid','mosdit_notify_sender'),
       vault.create_secret('https://site.test/','mosdit_site_url');
truncate t.log;
insert into auth.users (id,email,raw_user_meta_data) values ('99999999-0000-0000-0000-000000000009','new@test.invalid','{"full_name":"<b>x","org_name":"Org"}');
select t.ok(t.n('net.sent')=0, 'no email before the address is verified');
update auth.users set email_confirmed_at=now() where email='new@test.invalid';
select t.ok((select count(*)=1 and bool_and(headers->>'api-key'='key-1' and body->>'htmlContent' like '%&lt;b&gt;x%') from net.sent), 'one email, with escaped text');

-- The other emails that read the secrets.
update public.profiles set license_until=public.today_il()+5 where email='b@test.invalid';
select public.send_license_reminders();
select t.ok(exists(select 1 from net.sent where body->>'subject' like '%מסתיים%' and headers->>'api-key'='key-1'), 'reminders work');
insert into auth.users (email,email_confirmed_at) values ('google@test.invalid',now());
select t.ok(not exists(select 1 from net.sent where body->>'subject' like '%google@test.invalid%'), 'no email yet for a request without details');
insert into auth.users (email,email_confirmed_at,raw_user_meta_data) values ('new2@test.invalid',now(),'{"org_name":"Org"}');
select t.ok(exists(select 1 from net.sent where body->>'subject' like '%new2@test.invalid%'), 'the admin email works');

-- A key under another name: the files stop with a message instead of leaving the emails off.
update vault.secrets set name='old_brevo_api_key' where name='mosdit_brevo_api_key';
create function t.stops(f text) returns boolean language plpgsql as $$ begin execute f; return false; exception when raise_exception then return sqlerrm like '%old name%'; end $$;
\set guard `awk '/^do \$\$ begin/{p=1} p{print} /^end \$\$;/{if(p)exit}' supabase/schema.sql`
select t.ok(t.stops(:'guard'), 'schema.sql stops when the key has another name');
update vault.secrets set name='mosdit_brevo_api_key' where name='old_brevo_api_key';
update vault.secrets set name='old_notify_sender' where name='mosdit_notify_sender';
select t.ok(t.stops(:'guard'), 'also when only the sender has another name');
update vault.secrets set name='mosdit_notify_sender' where name='old_notify_sender';
select t.ok(not t.stops(:'guard'), 'and goes on when the names are right');

\o
select 'secrets: ' || count(*) || ' checks passed' from t.log;
