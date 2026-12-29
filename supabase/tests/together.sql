-- Scripts that touch the same things: account-data, support, privacy, add-modules and orgs. Run after isolation.sql.
\set ON_ERROR_STOP on
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set ADM '''ffffffff-0000-0000-0000-000000000006'''
\o /dev/null
truncate t.log;
-- One list of modules, in the license and in the organizations, apart from those that only organizations have (requests.sql, org-vault.sql)
select t.ok((select array(select m from unnest(public.org_known_modules()) m where m not in ('expenses','upkeep','payees','team','budgets','transfers','schedule','pupils','myschedule','absences','forecasts','banks','fees') order by 1) =
  array(select x[1] from pg_proc, regexp_matches(substring(prosrc from 'm not in \(([^)]*)\)'), '''([a-z]+)''', 'g') x where proname='admin_set_license' order by 1)), 'the two module lists are the same');
select t.be(:ADM,'aal2');
select public.admin_set_license(:B, public.today_il()+30, array(select m from unnest(public.org_known_modules()) m where m not in ('expenses','upkeep','payees','team','budgets','transfers','schedule','pupils','myschedule','absences','forecasts','banks','fees')), '[]', 1);
-- Messages to the admin
select t.be(:B);
insert into public.items(key,kind,ts,data) select 'm-'||m,'calc',1,jsonb_build_object('topic',m) from unnest(array['vacation','tln','timetable','ofek']) m;
insert into public.support_messages(topic,body) values ('bug','hello admin');
select t.no($$insert into public.support_messages(topic,body,user_id) values ('bug','hello admin','aaaaaaaa-0000-0000-0000-000000000001')$$, 'B cannot write as A');
select t.no('select public.admin_list_support()','B cannot list all messages');
select t.be('aaaaaaaa-0000-0000-0000-000000000001');
select t.ok(t.n('public.support_messages')=0, 'A does not see messages of B');
select t.no($$select public.export_account('bbbbbbbb-0000-0000-0000-000000000002')$$, 'A cannot export B');
-- The download holds everything of the user, and only of the user
reset role;
insert into public.orgs(kind,name,modules,license_until) values ('owner','Test owner','{vat}',public.today_il()+30);
insert into public.org_members(org_id,user_id,role,perms) select id,:B,'staff','{"vat":"read"}' from public.orgs;
insert into public.org_requests(org_id,kind,status,data,created_by,changed_by)
  select id,'repair','open',jsonb_build_object('title',x.n),x.u,x.u from public.orgs, (values ('mine',:B::uuid),('not mine',:ADM::uuid)) x(n,u);
select t.be(:B);
select t.ok((select jsonb_array_length(x->'requests')=1 and x->'requests'->0->'data'->>'title'='mine' from (select public.export_account() x) q),
  'the download includes the requests this user submitted, and only those');
select t.ok((select x->'support'->0->>'body'='hello admin' and jsonb_array_length(x->'support')=1 and x->'memberships'->0->>'org'='Test owner'
  and jsonb_array_length(x->'items')=6 from (select public.export_account() x) q), 'the download includes messages and organizations');
-- Every table of ours that names a user is either in the download or listed here on purpose
reset role;
select t.ok((select count(*)=0 from pg_attribute a join pg_class c on c.oid=a.attrelid
  where c.relnamespace='public'::regnamespace and c.relkind='r' and a.attname='user_id'
    and c.relname not in ('deletion_requests','save_keys') and   -- save_keys: random ids without content, for 30 days
     position(c.relname in (select prosrc from pg_proc where proname='export_account'))=0), 'no table is missing from the download');
-- "Delete all my data" is the full version, whichever file ran last
select t.be(:B); select public.delete_my_data();
select t.ok(t.n('public.items')=0 and t.n('public.support_messages')=0, 'delete_my_data deletes the messages too');
insert into public.support_messages(topic,body) values ('idea','one more');
reset role; create table t.del as select prosrc from pg_proc where proname='delete_my_data';
\o /dev/null
\i supabase/privacy.sql
\o /dev/null
select t.ok((select p.prosrc=d.prosrc from pg_proc p, t.del d where proname='delete_my_data'), 'privacy.sql and support.sql hold the same delete_my_data');
-- The daily limit of messages and of deletion requests is not reset by deleting
select t.be(:B);
insert into public.support_messages(topic,body) select 'idea','more of them' from generate_series(1,18);
select public.delete_my_data();
select t.no($$insert into public.support_messages(topic,body) values ('idea','one too many')$$, 'the daily limit stays after delete_my_data', 'limit reached');
select public.request_account_deletion(), public.cancel_account_deletion() from generate_series(1,5);
select t.no('select public.request_account_deletion()', 'deletion requests have a daily limit', 'limit reached');
-- A member of an institution without a personal license still has the download and the deletion of their own data
reset role; create table t.own_lic as select license_until l from public.profiles where id=:B;
insert into public.items(user_id,key,kind,ts) values (:B,'left','task',1);
update public.profiles set license_until=null where id=:B;
select t.be(:B);
select t.ok(not public.is_approved() and jsonb_array_length(public.export_account()->'memberships')=1, 'a member without a license downloads their own data');
select t.no($$select public.export_account('aaaaaaaa-0000-0000-0000-000000000001')$$, 'and not of another');
select public.delete_my_data(); reset role;
select t.ok(not exists(select 1 from public.items where user_id=:B), 'and deletes it');
update public.profiles set status='blocked' where id=:B; select t.be(:B);
select t.no('select public.export_account()', 'a blocked member cannot download'); select t.no('select public.delete_my_data()', 'nor delete');
reset role; update public.profiles set status='approved' where id=:B;
create table t.own_mem as select * from public.org_members where user_id=:B; delete from public.org_members where user_id=:B; select t.be(:B);
select t.no('select public.export_account()', 'without a license and without an institution there is no download'); select t.no('select public.delete_my_data()', 'and no deletion');
reset role; insert into public.org_members select * from t.own_mem;
update public.profiles set license_until=(select l from t.own_lic) where id=:B;
-- An invitation is worth nothing once its sender lost access
reset role;
insert into public.org_members(org_id,user_id,role) select id,'aaaaaaaa-0000-0000-0000-000000000001','manager' from public.orgs;
insert into public.org_invites(id,org_id,email,role,invited_by) select '11111111-0000-0000-0000-000000000001',id,'b@test.invalid','staff','aaaaaaaa-0000-0000-0000-000000000001' from public.orgs;
delete from public.org_members where user_id = :B;
update public.profiles set status='blocked' where id='aaaaaaaa-0000-0000-0000-000000000001';
select t.be(:B);
select t.no($$select public.org_accept_invite('11111111-0000-0000-0000-000000000001')$$, 'an invitation of a blocked manager is refused', 'not found or expired');
reset role; update public.profiles set status='approved' where id='aaaaaaaa-0000-0000-0000-000000000001';
select t.be(:B);
select t.ok((select public.org_accept_invite('11111111-0000-0000-0000-000000000001') is not null), 'and accepted while the manager is active');
-- Deleting the account leaves nothing behind
select t.be(:ADM,'aal2');
select public.admin_delete_account(:B,'b@test.invalid');
reset role;
select t.ok(t.n('public.support_messages')=0 and t.n($$public.org_members where user_id='bbbbbbbb-0000-0000-0000-000000000002'$$)=0 and t.n($$public.org_invites where email='b@test.invalid'$$)=0 and t.n($$auth.users where email='b@test.invalid'$$)=0, 'deleting the account removes messages and memberships');
\o
select 'together: ' || count(*) || ' checks passed' from t.log;
