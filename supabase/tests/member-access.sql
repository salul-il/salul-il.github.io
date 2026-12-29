-- A person who works only through an institution (member-access.sql): what opens, and that it closes with the membership,
-- the license or the account. Run through scripts/test-db.sh, after isolation.sql (uses its helpers).
\set ON_ERROR_STOP on
\set QUIET on
\set M '''99999999-0000-0000-0000-000000000001'''
\set M2 '''99999999-0000-0000-0000-000000000002'''
\set BOSS '''99999999-0000-0000-0000-000000000003'''
\set OUT '''99999999-0000-0000-0000-000000000004'''
\set ADM2 '''99999999-0000-0000-0000-000000000005'''
\set OWN '''99999999-0000-0000-0000-0000000000a0'''
\set SCH '''99999999-0000-0000-0000-0000000000a1'''
\set OTH '''99999999-0000-0000-0000-0000000000b0'''
reset role;
truncate t.log;
insert into auth.users (id,email,email_confirmed_at) values (:M,'m1@test.invalid',now()),(:M2,'m2@test.invalid',now()),(:BOSS,'boss@test.invalid',now()),(:OUT,'out@test.invalid',now()),(:ADM2,'adm2@test.invalid',now());
update public.profiles set status='approved', license_until=null, modules='{}' where id in (:M,:M2,:BOSS,:OUT);
update public.profiles set status='approved', role='admin' where id=:ADM2;
insert into public.orgs(id,kind,parent,name,modules,license_until) values (:OWN,'owner',null,'Owner one','{upkeep,expenses}',public.today_il()),
 (:SCH,'institution',:OWN,'School one','{upkeep}',null),(:OTH,'owner',null,'Owner two','{upkeep}',public.today_il()-1);
insert into public.org_members(org_id,user_id,role,perms) values (:SCH,:M,'staff','{"upkeep":"read"}'),(:SCH,:M2,'staff','{"upkeep":"write"}'),
 (:SCH,:BOSS,'manager','{}'),(:OTH,:OUT,'staff','{"upkeep":"write"}'),(:SCH,:ADM2,'staff','{"upkeep":"write"}');
insert into public.items(user_id,key,kind,ts) values (:M2,'t2','task',1),(:OUT,'t','task',1),(:ADM2,'t','task',1);
insert into public.site_content(key,kind,data,visible) values ('info:m-hidden','info','{}',false),('info:m-open','info','{}',true);
-- a calculation left from the time of a personal license
alter table public.items disable trigger items_guard;
insert into public.items(user_id,key,kind,ts,data) values (:M,'old','calc',1,'{"topic":"vat"}');
alter table public.items enable trigger items_guard;
-- everything is closed: nothing to read, and no way to write
create function t.shut(label text) returns void language plpgsql as $$ begin
  perform t.ok(not public.has_access() and t.n('public.items')=0 and t.n('public.support_messages')=0 and t.n('public.activity_log')=0
    and (select count(key) from public.site_content)=0, label || ': nothing to read');
  perform t.no($q$insert into public.items(key,kind,ts) values ('shut','task',1)$q$, label || ': no task', 'row-level security');
  perform t.ok(t.changed('update public.items set ts=5')=0 and t.changed('delete from public.items')=0, label || ': no change and no deletion');
  perform t.no($q$insert into public.support_messages(topic,body) values ('bug','hello admin')$q$, label || ': no message', 'row-level security');
  perform t.no($q$insert into public.activity_log(action) values ('x')$q$, label || ': no journal', 'row-level security');
end $$;
\o /dev/null
-- 1. What opens. The license ends today, which is still a valid day
select t.be(:M);
select t.ok(public.has_access() and not public.is_approved(), 'a member has access, and still no personal license');
insert into public.items(key,kind,ts,data) values ('t1','task',1,'{"text":"call"}');
insert into public.items(key,kind,ts,data) values ('t1','task',2,'{"text":"call back"}') on conflict (user_id,key) do update set data=excluded.data, ts=excluded.ts;
select t.ok(t.n('public.items')=1 and (select data->>'text' from public.items)='call back', 'keeps a task, reads and changes it, and sees nothing else');
insert into public.support_messages(topic,body) values ('question','how do I start');
insert into public.activity_log(action) values ('task');
select t.ok(t.n('public.support_messages')=1 and t.n('public.activity_log')=1, 'writes to the admin, and has a journal');
select t.ok((select array_agg(key order by key) from public.site_content where key like 'info:m-%')='{info:m-open}', 'reads only the exposed explanations');
-- 2. What stays under the personal license
select t.no($$insert into public.items(key,kind,ts,data) values ('c','calc',1,'{"topic":"vat"}')$$, 'no calculation', 'not licensed|row-level');
select t.no($$insert into public.items(key,kind,ts) values ('c','topic',1)$$, 'no topic of their own', 'not licensed|row-level');
select t.no($$insert into public.items(key,kind,ts) values ('c','docs',1)$$, 'no documents', 'not licensed|row-level');
select t.no($$update public.items set kind='calc', data='{"topic":"vat"}' where key='t1'$$, 'a task does not turn into a calculation', 'not licensed|row-level');
select t.no($$insert into public.items(key,kind,ts) values ('old','task',1) on conflict (user_id,key) do update set kind='task'$$, 'an old calculation is not reached under its name', 'row-level');
select t.ok(t.changed($$delete from public.items where key='old'$$)=0, 'and is not deleted');
-- the modules in the profile are not enough without a date: the rule itself refuses, and not only the list of modules
reset role; update public.profiles set modules='{vat,docs,custom}' where id=:M; select t.be(:M);
select t.no($$insert into public.items(key,kind,ts,data) values ('c','calc',1,'{"topic":"vat"}')$$, 'no calculation without a valid personal license', 'row-level');
select t.no($$insert into public.items(key,kind,ts) values ('c','docs',1)$$, 'and no documents', 'row-level');
select t.no($$update public.items set kind='calc', data='{"topic":"vat"}' where key='t1'$$, 'and no change of kind', 'row-level');
-- 3. The work of others
select t.no($$insert into public.items(user_id,key,kind,ts) values ('99999999-0000-0000-0000-000000000002','x','task',1)$$, 'cannot add a task to a colleague');
select t.no($$insert into public.support_messages(topic,body,user_id) values ('bug','hello admin','99999999-0000-0000-0000-000000000002')$$, 'cannot write in the name of a colleague');
select t.be(:M2);
select t.ok(t.n('public.items')=1 and t.n('public.support_messages')=0 and t.n('public.activity_log')=0, 'a colleague sees only their own');
select t.no('select public.admin_list_support()', 'and cannot list the messages');
select t.be(:BOSS,'aal2');
select t.ok(public.has_access() and t.n('public.items')=0 and t.n('public.support_messages')=0, 'the manager of the institution does not see them either');
-- 4. Who does not enter
select t.be(:BOSS); select t.shut('a manager before the code of the app');
select t.be(:OUT); select t.shut('a member where the license ended');
select t.be(:ADM2); select t.shut('an admin without two-factor, although a member');
select t.be(null); select t.no('select public.has_access()', 'a visitor cannot ask');
-- 5. Every way to end the access works at once, and brings it back
reset role;
create function t.ends(change text, back text, label text) returns void language plpgsql as $$
declare who text := '99999999-0000-0000-0000-000000000001'; begin
  execute 'reset role'; execute change; perform t.be(who::uuid); perform t.shut(label);
  execute 'reset role'; execute back; perform t.be(who::uuid); perform t.ok(public.has_access() and t.n('public.items')=1, label || ': and back');
end $$;
reset role;
select t.ends($$update public.orgs set license_until=public.today_il()-1 where name='Owner one'$$, $$update public.orgs set license_until=public.today_il() where name='Owner one'$$, 'the license of the owner ended yesterday');
reset role;
select t.ends($$update public.orgs set license_until=null where name='Owner one'$$, $$update public.orgs set license_until=public.today_il() where name='Owner one'$$, 'an owner without a license');
reset role;
select t.ends($$update public.orgs set active=false where name='School one'$$, $$update public.orgs set active=true where name='School one'$$, 'the institution was closed');
reset role;
select t.ends($$update public.orgs set active=false where name='Owner one'$$, $$update public.orgs set active=true where name='Owner one'$$, 'the owner was closed');
reset role;
select t.ends($$update public.orgs set modules='{expenses}' where name='Owner one'$$, $$update public.orgs set modules='{upkeep,expenses}' where name='Owner one'$$, 'the owner lost the only module of the member');
reset role;
select t.ends($$update public.org_members set valid_until=public.today_il()-1 where user_id='99999999-0000-0000-0000-000000000001'$$, $$update public.org_members set valid_until=null where user_id='99999999-0000-0000-0000-000000000001'$$, 'the last day of the member passed');
reset role;
select t.ends($$update public.org_members set perms='{}' where user_id='99999999-0000-0000-0000-000000000001'$$, $$update public.org_members set perms='{"upkeep":"read"}' where user_id='99999999-0000-0000-0000-000000000001'$$, 'a member without any permission');
reset role;
select t.ends($$update public.profiles set status='blocked' where id='99999999-0000-0000-0000-000000000001'$$, $$update public.profiles set status='approved' where id='99999999-0000-0000-0000-000000000001'$$, 'a blocked account');
reset role;
select t.ends($$update public.profiles set status='pending' where id='99999999-0000-0000-0000-000000000001'$$, $$update public.profiles set status='approved' where id='99999999-0000-0000-0000-000000000001'$$, 'an account that waits');
reset role;
select t.ends($$insert into auth.mfa_factors(user_id,status) values ('99999999-0000-0000-0000-000000000001','verified')$$, $$delete from auth.mfa_factors where user_id='99999999-0000-0000-0000-000000000001'$$, 'two-factor before the code');
-- moved to the other institution, whose license ended: the valid license of the first one does not help
reset role;
select t.ends($$update public.org_members set org_id='99999999-0000-0000-0000-0000000000b0' where user_id='99999999-0000-0000-0000-000000000001'$$, $$update public.org_members set org_id='99999999-0000-0000-0000-0000000000a1' where user_id='99999999-0000-0000-0000-000000000001'$$, 'moved to an institution without a license');
-- removed by the manager, through the function the site uses
select t.be(:BOSS,'aal2'); select public.org_remove_member(:SCH,:M);
select t.be(:M); select t.shut('a removed member');
-- 6. A personal license is as before, and before orgs.sql is installed nobody enters through an institution
reset role; update public.profiles set license_until=public.today_il()+5 where id=:M; select t.be(:M);
select t.ok(t.n('public.items')=2 and t.n($$public.items where key='old'$$)=1, 'with a personal license the old calculation is back');
reset role;
begin;
alter function public.org_access() rename to org_access_off;
select t.be(:M); select t.ok(public.has_access(), 'without orgs.sql a personal license is enough');
select t.be(:M2); select t.ok(not public.has_access(), 'and there is no other way in');
rollback;
reset role;
delete from public.org_members where org_id in (:OWN,:SCH,:OTH); delete from public.orgs where id=:SCH; delete from public.orgs where id in (:OWN,:OTH);
delete from public.site_content where key like 'info:m-%';
delete from auth.users where id in (:M,:M2,:BOSS,:OUT,:ADM2);
\o
select 'member-access: ' || count(*) || ' checks passed' from t.log;
