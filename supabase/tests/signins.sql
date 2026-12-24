-- Sign-in log, alerts and admin devices (signins.sql). Run after isolation.sql.
\set ON_ERROR_STOP on
\o /dev/null
reset role;
truncate t.log;
insert into vault.secrets (name, secret) values ('mosdit_brevo_api_key','k'),('mosdit_notify_sender','s@test.invalid'),('mosdit_site_url','https://example.org/')
  on conflict (name) do update set secret = excluded.secret;
insert into auth.users (id, email, email_confirmed_at) values ('51000000-0000-0000-0000-000000000001','sign-user@test.invalid',now()),
  ('51000000-0000-0000-0000-000000000002','sign-admin@test.invalid',now()),('51000000-0000-0000-0000-000000000003','sign-wait@test.invalid',now()),
  ('51000000-0000-0000-0000-000000000004','sign-two@test.invalid',now());
update public.profiles set status='approved', license_until=public.today_il()+30 where email in ('sign-user@test.invalid','sign-two@test.invalid');
update public.profiles set status='approved', role='admin' where email = 'sign-admin@test.invalid';
insert into auth.mfa_factors (id, user_id, status) values ('5f000000-0000-0000-0000-000000000002','51000000-0000-0000-0000-000000000002','verified'),
  ('5f000000-0000-0000-0000-000000000004','51000000-0000-0000-0000-000000000004','verified'),('5f000000-0000-0000-0000-000000000005','51000000-0000-0000-0000-000000000004','verified');

create function t.agent(k text) returns text language sql as $$ select case k
  when 'win' then 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  when 'win2' then 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
  when 'phone' then 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
  else k end $$;
-- a sign-in; who = the last digit of the user. Returns the session.
create function t.sign(who int, k text, addr inet, lvl text default 'aal1') returns uuid language plpgsql as $$
declare s uuid; begin
  insert into auth.sessions (user_id, user_agent, ip) values (('51000000-0000-0000-0000-00000000000'||who)::uuid, t.agent(k), addr) returning id into s;
  insert into auth.mfa_amr_claims (session_id, authentication_method) values (s, 'password');
  if lvl = 'aal2' then update auth.sessions set aal = 'aal2' where id = s; end if;
  return s; end $$;
create function t.row(s uuid) returns public.signin_log language sql as $$ select l from public.signin_log l where session_id = s $$;
-- make waiting rows look older; the lock is bypassed as only a superuser on a test database can
create function t.age(i interval) returns void language plpgsql as $$ begin
  set local session_replication_role = replica;
  update public.signin_log set at = at - i where checked_at is null; end $$;
create function t.mails() returns bigint language sql as $$ select count(*) from net.sent $$;
delete from net.sent where true; delete from auth.sessions where user_id::text not like '51%';
select public.check_signins(); delete from net.sent where true;

-- a regular user
select t.sign(1,'win','203.0.113.5') as s \gset
select t.ok((t.row(:'s')).agent is not null, 'a sign-in is recorded at once');
delete from auth.sessions where id = :'s';
select public.check_signins();
select t.ok((t.row(:'s')).checked_at is not null and (t.row(:'s')).flags = '{}' and t.mails()=0, 'the first sign-in is the starting point, and stays after sign-out');
select t.sign(1,'win2','203.0.99.5') as s \gset
select public.check_signins();
select t.ok((t.row(:'s')).flags = '{}' and (t.row(:'s')).method='password' and t.mails()=0, 'a newer browser version in the same network is known');
select t.sign(1,'win','198.51.100.7') as s \gset
select public.check_signins();
select t.ok((t.row(:'s')).flags = '{network}' and t.mails()=0, 'only a new network: shown, no email');
select t.sign(1,'phone','198.51.100.7') as s \gset
select public.check_signins();
select t.ok((t.row(:'s')).flags = '{device}' and (t.row(:'s')).mailed_at is not null, 'a new device is flagged');
select t.ok((select count(*)=1 and bool_and(body->'to' = '[{"email":"sign-user@test.invalid"}]' and body->>'htmlContent' like '%iPhone%' and body->>'htmlContent' not like '%198.51%') from net.sent), 'one email, to the user only, without the address');
select t.sign(1,'phone','198.51.100.7') as s \gset
select public.check_signins();
select t.ok((t.row(:'s')).flags = '{}' and t.mails()=1, 'the second time it is known');
select t.sign(1,null,null) as s \gset
select public.check_signins();
select t.ok((t.row(:'s')).checked_at is not null, 'a session without a browser or an address');
select t.sign(3,'win','203.0.113.5'); select public.check_signins(); delete from net.sent where true;
select t.sign(3,'phone','198.51.100.9') as s \gset
select public.check_signins();
select t.ok((t.row(:'s')).flags = '{device,network}' and t.mails()=0, 'a pending account gets no email');

-- two-factor: the right password without the code
select t.sign(4,'win','203.0.113.5','aal2'); select public.check_signins();
select t.sign(4,'phone','192.0.2.9') as s \gset
select public.check_signins();
select t.ok((t.row(:'s')).checked_at is null, 'the second step gets ten minutes');
select t.age('11 minutes'); select public.check_signins();
select t.ok((t.row(:'s')).flags = '{device,network,password_only}' and t.mails()=1 and (select body->>'htmlContent' like '%קוד האימות לא הוקלד%' from net.sent), 'password without the code is reported');
select t.sign(4,'phone','192.0.2.9') as s \gset
select t.age('11 minutes'); select public.check_signins();
select t.ok('device' = any((t.row(:'s')).flags) and t.mails()=1, 'a failed attempt does not become known, and is not emailed again the same day');
select t.sign(4,'win','203.0.113.5') as s \gset
select t.age('11 minutes'); select public.check_signins();
select t.ok((t.row(:'s')).flags = '{}', 'an unfinished sign-in from a known place is not suspicious');
-- wrong codes; this user has two devices, so each code opens two challenges
insert into auth.mfa_challenges (factor_id, created_at) select f, now()-interval '2 minutes'-g*interval '20 seconds' from generate_series(1,4) g,
  unnest(array['5f000000-0000-0000-0000-000000000004','5f000000-0000-0000-0000-000000000005']::uuid[]) f;
insert into auth.mfa_challenges (factor_id, created_at, verified_at) values ('5f000000-0000-0000-0000-000000000004', now()-interval '61 seconds', null),
  ('5f000000-0000-0000-0000-000000000005', now()-interval '60 seconds', now());
select public.check_signins();
select t.ok((select count(*)=0 from public.signin_log where kind='codes'), 'four mistakes and a success are not an alert');
insert into auth.mfa_challenges (factor_id, created_at) values ('5f000000-0000-0000-0000-000000000004', now()-interval '30 seconds');
select public.check_signins(); select public.check_signins();
select t.ok((select count(*)=1 and max(hits)=5 from public.signin_log where kind='codes') and t.mails()=2, 'five wrong codes: one alert');

-- changes in the account
update auth.users set encrypted_password='x' where id='51000000-0000-0000-0000-000000000001';
insert into auth.mfa_factors (id,user_id,status) values ('5f000000-0000-0000-0000-000000000001','51000000-0000-0000-0000-000000000001','unverified');
update auth.mfa_factors set status='verified' where id='5f000000-0000-0000-0000-000000000001';
delete from auth.mfa_factors where id='5f000000-0000-0000-0000-000000000001';
select t.ok((select array_agg(kind order by id) from public.signin_log where user_id='51000000-0000-0000-0000-000000000001' and kind<>'signin')='{password,factor_on,factor_off}', 'password and two-factor changes are recorded');

-- admins and their devices
delete from net.sent where true;
create function t.adm(s uuid) returns void language plpgsql as $$ begin reset role;
  perform set_config('request.jwt.claims', jsonb_build_object('sub','51000000-0000-0000-0000-000000000002','aal','aal2','role','authenticated','session_id',s)::text, false); set role authenticated; end $$;
\set K1 '''1111111111111111111111111111111111111111111111111111111111111111'''
\set K2 '''2222222222222222222222222222222222222222222222222222222222222222'''
select t.sign(2,'win','203.0.113.5','aal2') as a1 \gset
select public.check_signins();
select t.ok((t.row(:'a1')).flags = '{device,network}' and (select body->'to' @> '[{"email":"sign-admin@test.invalid"}]' and jsonb_array_length(body->'to')>1 from net.sent), 'an admin account: reported from the first time, to all the admins');
select t.adm(:'a1'); select public.admin_device_checkin(:K1);
select t.ok((select count(*)=1 and bool_and(mine and approved_at is null) from public.admin_list_devices(:K1)), 'the browser is listed, not approved');
select t.no($$select public.admin_device_checkin('x')$$, 'a bad key is refused', 'bad device key');
select id as d1 from public.admin_list_devices(:K1) \gset
select t.no(format('select public.admin_set_device(%L,%L,true,%L)', :K2, :'d1', 'office'), 'the first approval is only for the browser itself', 'only an approved device');
select public.admin_set_device(:K1, :'d1', true, 'office');
select t.ok((select bool_and(approved_at is not null and name='office') from public.admin_list_devices(:K1)), 'the first browser approves itself');
reset role; select t.ok(t.mails()=2 and exists (select 1 from public.audit_log where action='device_approve' and detail->>'device'='office'), 'an approval is emailed and in the audit log');
-- approved browser from a new network: quiet
select t.sign(2,'win','192.0.2.1','aal2') as a2 \gset
select t.adm(:'a2'); select public.admin_device_checkin(:K1); reset role;
select public.check_signins();
select t.ok((t.row(:'a2')).flags='{network}' and t.mails()=2, 'an approved browser in a new network: no email');
-- same browser type and network, but not the approved browser
select t.sign(2,'win','203.0.113.5','aal2') as a3 \gset
select public.check_signins();
select t.ok((t.row(:'a3')).checked_at is null, 'waits for the browser to identify itself');
select t.age('11 minutes'); select public.check_signins();
select t.ok((t.row(:'a3')).flags='{unapproved}' and t.mails()=3, 'an admin sign-in that never identified itself is reported');
select t.adm(:'a3'); select public.admin_device_checkin(:K2);
select id as d2 from public.admin_list_devices(:K2) where mine \gset
select t.no(format('select public.admin_set_device(%L,%L,true,%L)', :K2, :'d2', 'mine'), 'a new browser cannot approve itself', 'only an approved device');
select t.no(format('select public.admin_set_device(%L,%L,false)', :K2, :'d1'), 'nor remove an approved one', 'only an approved device');
select t.no(format('select public.admin_set_device(%L,%L,false)', :K1, :'d1'), 'the last approved one stays', 'last approved');
select t.no(format('select public.admin_set_device(%L,%L,true,%L)', :K1, :'d2', ' '), 'a name is needed', 'missing device name');
select t.ok(public.is_admin() and public.is_approved(), 'an unapproved browser is not blocked');
select public.admin_set_device(:K1, :'d2', true, 'phone'); select public.admin_set_device(:K2, :'d1', false);
select t.ok((select count(*)=1 and bool_and(name='phone') from public.admin_list_devices(:K2)), 'approve another, then remove the old one');
select t.ok((select count(*)>5 from public.admin_list_signins()) and (select bool_and(flags<>'{}') from public.admin_list_signins(null,true))
  and (select count(*)=0 from public.admin_list_signins(1)), 'the admin reads the log');
select t.ok(jsonb_array_length(public.export_account('51000000-0000-0000-0000-000000000001')->'signins')>5, 'the admin exports the sign-ins of an account');
select t.no('select * from public.signin_log','not even an admin reads the table directly');
select t.no('select public.check_signins()','the check cannot be run from the site');

-- everyone else
select t.be('51000000-0000-0000-0000-000000000001');
select t.no('select * from public.signin_log','a user cannot read the log'); select t.no('select * from public.admin_devices','nor the devices');
select t.no('select * from public.admin_list_signins()','a user cannot list sign-ins'); select t.no(format('select * from public.admin_list_devices(%L)',:K1),'a user cannot list devices');
select t.no(format('select public.admin_device_checkin(%L)',:K1),'a user has no admin device'); select t.no(format('select public.admin_set_device(%L,%L,true,%L)',:K1,:'d2','x'),'a user cannot approve');
select t.no($$select public.signin_mail('[]','x','{}')$$,'a user cannot send email'); select t.ok(not public.export_account() ? 'signins', 'a user''s own export says nothing of the log');
select t.be('51000000-0000-0000-0000-000000000002','aal1'); select t.no('select * from public.admin_list_signins()','an admin without the second step cannot');
select t.be(null); select t.no('select * from public.admin_list_signins()','a visitor cannot'); reset role;

-- the second step may come after the check, and one user cannot use up the emails of the others
update public.admin_devices set approved_at=now() where id=(select id from public.admin_devices limit 1);
select t.sign(2,'win','203.0.113.5') as s \gset
select t.age('11 minutes'); select public.check_signins();
select t.ok((t.row(:'s')).checked_at is not null and not 'unapproved'=any((t.row(:'s')).flags), 'the second step did not come yet');
update auth.sessions set aal='aal2' where id=:'s'; select public.check_signins();
select t.ok((t.row(:'s')).checked_at is not null and 'unapproved'=any((t.row(:'s')).flags), 'it came late: the sign-in is checked again');
insert into auth.users (id,email,email_confirmed_at) select ('51000000-0000-0000-0000-00000000001'||n)::uuid,'sign-many'||n||'@test.invalid',now() from generate_series(1,2) n;
update public.profiles set status='approved', license_until=public.today_il()+30 where email like 'sign-many%';
do $$ begin perform set_config('session_replication_role','replica',true); update public.signin_log set mailed_at=mailed_at-interval '2 days'; end $$;
insert into auth.sessions (user_id,user_agent,ip) select ('51000000-0000-0000-0000-00000000001'||n)::uuid,t.agent('win'),'203.0.113.5' from generate_series(1,2) n;
insert into auth.sessions (user_id,user_agent,ip) select '51000000-0000-0000-0000-000000000011',b||o,'203.0.113.5' from unnest('{Edg/,OPR/,Firefox/,SamsungBrowser,Safari/}'::text[]) b, unnest('{iPhone,Android,Mac OS,CrOS,Linux,x,Windows}'::text[]) o;
select public.check_signins();
insert into auth.sessions (user_id,user_agent,ip) values ('51000000-0000-0000-0000-000000000012',t.agent('phone'),'203.0.113.5'); select public.check_signins();
select t.ok((select count(*) from public.signin_log where user_id='51000000-0000-0000-0000-000000000011' and mailed_at is not null)=5 and (select count(*) from public.signin_log where user_id='51000000-0000-0000-0000-000000000012' and mailed_at is not null)=1, 'five emails an hour for one user, and the others still get theirs');

-- the log is locked, and forgets on time
select t.no('delete from public.signin_log','rows cannot be deleted','cannot be changed'); select t.no('truncate public.signin_log','nor emptied','cannot be changed');
select t.no($$update public.signin_log set ip='1.1.1.1' where ip is not null$$,'nor changed','cannot be changed');
insert into public.signin_log (at,user_id,kind,checked_at) values (now()-interval '25 months','51000000-0000-0000-0000-000000000001','signin',now()),(now()-interval '23 months','51000000-0000-0000-0000-000000000001','signin',now());
select public.check_signins();
select t.ok((select count(*)=1 from public.signin_log where at<now()-interval '1 month'), 'only rows older than 24 months are deleted');
-- nothing here may stop a sign-in
alter table public.signin_log rename to signin_gone;
set client_min_messages=error;
select t.ok(t.sign(1,'win','203.0.113.5') is not null, 'a sign-in works when the log is broken');
update auth.users set encrypted_password='y' where id='51000000-0000-0000-0000-000000000001';
select t.ok((select encrypted_password='y' from auth.users where id='51000000-0000-0000-0000-000000000001'), 'and so does a new password');
alter table public.signin_gone rename to signin_log;
select public.check_signins();
select t.ok((select count(*)=0 from auth.sessions s where not exists (select 1 from public.signin_log l where l.session_id=s.id)), 'the missed sign-in is added later');
delete from auth.users where id='51000000-0000-0000-0000-000000000001';
select t.ok((select count(*)>5 from public.signin_log where user_id='51000000-0000-0000-0000-000000000001'), 'the log outlives the account');
\o
select 'signins: ' || count(*) || ' checks passed' from t.log;
