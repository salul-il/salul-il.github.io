-- Documents and expiry dates (docs-vault.sql).
\set ON_ERROR_STOP on
\o /dev/null
reset role;
truncate t.log; truncate net.sent; delete from public.items;
\set U '''12121212-0000-0000-0000-000000000009'''
insert into auth.users (id, email, email_confirmed_at) values (:U,'docs@test.invalid',now());
update public.profiles set status='approved', license_until=public.today_il()+90, modules='{vat}', institutions='[{"code":"123","name":"x"}]' where id=:U;
select t.be(:U);
select t.no($$insert into public.items(key,kind,ts,data) values ('docs-123','docs',1,'{"topic":"docs","inst":"123"}')$$,'no module, no saving','module not licensed');
select t.no($$insert into public.items(key,kind,ts,data) values ('docs-123','docs',1,'{"topic":"vat","inst":"123"}')$$,'a documents row under another topic','module not licensed');
select t.be('ffffffff-0000-0000-0000-000000000006','aal2');
select public.admin_set_license(:U, public.today_il()+90, '{docs}', '[{"code":"123","name":"x"}]', 1);
select t.be(:U);
select t.no($$insert into public.items(key,kind,ts,data) values ('docs-9','docs',1,'{"topic":"docs","inst":"999"}')$$,'institution outside the license','institution not licensed');
select t.no($$insert into public.items(key,kind,ts,data) values ('z','other',1,'{"topic":"docs"}')$$,'unknown kind','items_kind_check');
select t.no('select public.send_docs_summary()','a user cannot send the summary');
insert into public.items(key,kind,ts,data) select 'docs-123','docs',1,jsonb_build_object('topic','docs','inst','123','name','<b>מוסד</b>','docs',jsonb_build_object(
  'a',jsonb_build_object('s','have','x',(public.today_il()-5)::text),'b',jsonb_build_object('s','have','x',(public.today_il()+30)::text),
  'c',jsonb_build_object('s','have','x',(public.today_il()+31)::text),'d','{"s":"missing","x":"2020-01-01"}'::jsonb,'e','{"s":"have","x":"2027-02-30"}'::jsonb,'f','{"s":"have","x":""}'::jsonb));
-- the file of an association has no institution code: saved under the documents module, and not counted in the summary
insert into public.items(key,kind,ts,data) values ('amuta-580000008','docs',1,'{"topic":"docs","amuta":"580000008","name":"x","docs":{"cert":{"s":"have","x":"2020-01-01"}}}');
select t.ok((select count(*)=1 from public.items where key='amuta-580000008'), 'a file of an association is saved');
reset role;
update vault.secrets set secret='x' where name in ('mosdit_brevo_api_key','mosdit_notify_sender');
insert into vault.secrets (name,secret) select n,'x' from unnest(array['mosdit_brevo_api_key','mosdit_notify_sender']) n on conflict (name) do nothing;
-- Fixed days, so the result does not depend on the day the tests run: move "today" by replacing today_il in this database only.
create table t.day (d date); insert into t.day values ('2026-12-24');   -- Thursday
create or replace function public.today_il() returns date language sql stable security definer set search_path='' as 'select d from t.day';
update public.profiles set license_until='2027-12-31' where id=:U;
update public.items set data=data||jsonb_build_object('docs','{"a":{"s":"have","x":"2026-12-19"},"b":{"s":"have","x":"2027-01-23"},"c":{"s":"have","x":"2027-01-24"},"d":{"s":"missing","x":"2020-01-01"},"e":{"s":"have","x":"2027-02-30"}}'::jsonb) where user_id=:U;
select t.ok(public.send_docs_summary()=0, 'nobody asked: nothing is sent');
insert into public.items(user_id,key,kind,ts,data) values (:U,'docs-mail','docs',1,'{"topic":"docs","mail":"alert"}');
select t.ok(public.send_docs_summary()=1, 'alert: 30 days before');
select t.ok((select body->>'subject' like '%1 פגו, 1 פגים%' and body->>'htmlContent' like '%&lt;b&gt;%' and body->>'htmlContent' not like '%<b>%' from net.sent), 'counts are right, name is escaped');
select t.ok(public.send_docs_summary()=0, 'once a day at most');
update t.day set d='2026-12-26'; select t.ok(public.send_docs_summary()=0, 'not on Saturday');
update t.day set d='2026-12-27'; select t.ok(public.send_docs_summary()=1, 'a document whose day fell on Friday or Saturday is caught on Sunday');
update t.day set d='2026-12-28'; select t.ok(public.send_docs_summary()=0, 'alert: nothing new, nothing sent');
update public.items set data=data||'{"mail":"week"}' where key='docs-mail'; select t.ok(public.send_docs_summary()=0, 'week: only on Sunday');
update t.day set d='2027-01-03'; select t.ok(public.send_docs_summary()=1, 'week: Sunday');
update public.items set data=data||'{"mail":"month"}' where key='docs-mail';
update t.day set d='2027-01-04'; select t.ok(public.send_docs_summary()=0, 'month: already had one in January');
update t.day set d='2027-02-01'; select t.ok(public.send_docs_summary()=1, 'month: February');
update public.items set data=data||'{"mail":"day"}' where key='docs-mail';
update t.day set d='2027-02-02'; select t.ok(public.send_docs_summary()=1, 'day');
update t.day set d='2027-02-03'; update public.profiles set modules='{vat}' where id=:U; select t.ok(public.send_docs_summary()=0, 'module removed: nothing is sent');
update public.profiles set modules='{docs}', license_until='2027-02-01' where id=:U; select t.ok(public.send_docs_summary()=0, 'license ended: nothing is sent');
-- The list that an institution shares with its people (org_items) takes the place of a personal list with the same code.
update public.profiles set license_until='2027-12-31' where id=:U;
truncate net.sent; delete from auth.mfa_factors where user_id=:U;
select set_config('request.jwt.claims','',false);   -- as in the scheduled job
update public.items set data=data||'{"docs":{"a":{"s":"have","x":"2026-12-19"}}}' where user_id=:U and key like 'docs-1%';
insert into public.orgs(id,kind,parent,name,code,modules,license_until) values
  ('d0c50000-0000-0000-0000-000000000001','owner',null,'רשת','','{docs}','2027-12-31'),
  ('d0c50000-0000-0000-0000-000000000002','institution','d0c50000-0000-0000-0000-000000000001','מוסד משותף','123','{docs}',null),
  ('d0c50000-0000-0000-0000-000000000003','institution','d0c50000-0000-0000-0000-000000000001','מוסד אחר','124','{docs}',null);
insert into public.org_items(org_id,key,module,data) select id,'docs','docs','{"docs":{"a":{"s":"have","x":"2026-01-01"},"b":{"s":"have","x":"2026-01-01"},"c":{"s":"have","x":"2027-02-05"}}}' from public.orgs where code in ('123','124');
create or replace function t.mail(on_day date) returns text language plpgsql as $f$ begin update t.day set d=on_day; truncate net.sent; perform public.send_docs_summary(); return (select body->>'subject' from net.sent); end $f$;
select t.ok(t.mail('2027-02-04') like '%: 1 פגו, 0 פגים%', 'not a member: only the personal list');
insert into public.org_members(org_id,user_id,role,perms) values ('d0c50000-0000-0000-0000-000000000002',:U,'staff','{"docs":"read"}');
select t.ok(t.mail('2027-02-05') like '%: 2 פגו, 1 פגים%', 'the shared list counts, once, and another institution does not');
select t.ok(coalesce(current_setting('request.jwt.claims',true),'') = '', 'nobody is left signed in after the summary');
update public.org_members set perms='{}' where user_id=:U; select t.ok(t.mail('2027-02-07') like '%: 1 פגו, 0 פגים%', 'the permission was removed');
update public.org_members set perms='{"docs":"read"}', role='external' where user_id=:U; select t.ok(t.mail('2027-02-08') like '%: 1 פגו, 0 פגים%', 'an external person is not told by email');
insert into auth.mfa_factors(id,user_id,status) values (gen_random_uuid(),:U,'verified');
select t.ok(t.mail('2027-02-09') like '%: 1 פגו, 0 פגים%', 'also with two-factor');
update public.org_members set role='staff' where user_id=:U; select t.ok(t.mail('2027-02-10') like '%: 3 פגו, 0 פגים%', 'staff with two-factor');
update public.orgs set license_until='2027-02-01' where kind='owner' and id::text like 'd0c5%'; select t.ok(t.mail('2027-02-11') like '%: 1 פגו, 0 פגים%', 'the license of the owner ended');
-- the two rows of the list are of the module docs only
update public.orgs set license_until=case when kind='owner' then date '2099-01-01' end, modules='{docs,upkeep}' where id::text like 'd0c5%';
delete from public.org_items where org_id='d0c50000-0000-0000-0000-000000000002'; update public.org_members set perms='{"docs":"write","upkeep":"write"}' where user_id=:U;
select t.be(:U,'aal2'); select t.no($q$insert into public.org_items(org_id,key,module) values ('d0c50000-0000-0000-0000-000000000002','docs','upkeep')$q$,'the key of the list, taken from another module','org_items_docs_key');
insert into public.org_items(org_id,key,module) values ('d0c50000-0000-0000-0000-000000000002','docs','docs');
select t.no($q$update public.org_items set module='upkeep' where key='docs'$q$,'the list, moved to another module','org_items_docs_key'); reset role;
delete from public.org_members where user_id=:U;
select t.be(:U); select t.no(format('select * from public.docs_lists(%L)', :U),'a user cannot ask for the lists of anybody'); reset role;
select t.ok((select count(*)=1 from cron.job where jobname='mosdit-docs-summary'), 'one daily job');
\o
select 'docs: ' || count(*) || ' checks passed' from t.log;
