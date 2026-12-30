-- Deleting an account on a full database: one made-up person has a row in every table that can hold a person, the admin
-- deletes the account, and then every column of every schema is searched for the id, the email, the name and the phone.
-- What stays is compared with an exact list, so a new table, or a new column, that keeps something fails here.
-- Run through scripts/test-db.sh, after isolation.sql (uses its helpers).
\set ON_ERROR_STOP on
\set QUIET on
\set GONE '''d7d7d7d7-0000-0000-0000-000000000001'''
\set MGR '''d7d7d7d7-0000-0000-0000-000000000002'''
\set MGR2 '''d7d7d7d7-0000-0000-0000-000000000003'''
\set STAFF '''d7d7d7d7-0000-0000-0000-000000000004'''
\set ADM1 '''d7d7d7d7-0000-0000-0000-000000000005'''
\set NEWU '''d7d7d7d7-0000-0000-0000-000000000006'''
\set OWN '''d7d7d7d7-0000-0000-0000-0000000000a0'''
\set S1 '''d7d7d7d7-0000-0000-0000-0000000000a1'''
\set ALONE '''d7d7d7d7-0000-0000-0000-0000000000b0'''
\set LEFT '''d7d7d7d7-0000-0000-0000-0000000000c0'''
reset role; truncate t.log;
\o /dev/null

-- Every place where one of the words appears: table.column, over all schemas but this test's own.
create function t.traces(words text[]) returns table (place text, n bigint) language plpgsql as $$
declare c record; pat text := (select string_agg(w, '|') from unnest(words) w); k bigint;
begin
  for c in select a.attrelid::regclass::text as tab, a.attname from pg_attribute a join pg_class r on r.oid = a.attrelid
            where r.relkind in ('r','p') and a.attnum > 0 and not a.attisdropped
              and r.relnamespace::regnamespace::text !~ '^(pg_|information_schema$|t$)' order by 1, 2 loop
    execute format('select count(*) from %s where %I::text ~* $1', c.tab, c.attname) into k using pat;
    if k > 0 then place := case when c.tab like '%.%' then c.tab else 'public.'||c.tab end || '.' || c.attname; n := k; return next; end if;
  end loop;
end $$;
-- The model of the private schema is not in this repository. Only its list of calls is made here, as it is in the live database.
create temp table had_strength as select to_regclass('strength.calls') is not null as yes;
create schema if not exists strength;
create table if not exists strength.calls (user_id uuid not null references auth.users(id) on delete cascade, at timestamptz not null default now());

-- Two tables of the sign-in service of Supabase, as they are in version 2.200: neither has a link to auth.users.
create temp table had_auth as select to_regclass('auth.flow_state') is not null as yes;
create table if not exists auth.audit_log_entries (instance_id uuid, id uuid primary key, payload json, created_at timestamptz, ip_address varchar(64) not null default '');
create table if not exists auth.flow_state (id uuid primary key, user_id uuid, auth_code text, provider_type text, provider_access_token text, created_at timestamptz);

insert into auth.users (id,email,email_confirmed_at,raw_user_meta_data) select ('d7d7d7d7-0000-0000-0000-00000000000'||n)::uuid, m||'@test.invalid', now(), jsonb_build_object('full_name', w, 'phone', '059-000000'||n)
  from (values (1,'gone','Person Gone'),(2,'gmgr','Person Two'),(3,'gmgr2','Person Three'),(4,'gstaff','Person Four'),(5,'gadm','Person Five')) v(n,m,w);
update public.profiles set status='approved', license_until=public.today_il()+90, modules='{vat}' where id::text like 'd7d7d7d7-%';
update public.profiles set full_name='Person Gone', phone='059-0000001', request_note='from Person Gone' where id=:GONE;
update public.profiles set role='admin' where id=:ADM1;
insert into public.orgs(id,kind,parent,name,modules,license_until,max_members) values (:OWN,'owner',null,'Owner','{upkeep,expenses,vat}',public.today_il()+90,5),
 (:S1,'institution',:OWN,'School','{upkeep,expenses,vat}',null,5),(:ALONE,'owner',null,'One manager','{upkeep,vat}',public.today_il()+90,5),(:LEFT,'owner',null,'Leaving','{upkeep,vat}',public.today_il()+90,5);
insert into public.org_members(org_id,user_id,role,perms,added_by) values (:OWN,:GONE,'manager','{}',:ADM1),(:OWN,:MGR,'manager','{}',:GONE),(:S1,:STAFF,'staff','{"upkeep":"write","expenses":"write"}',:GONE),
 (:S1,:GONE,'staff','{"upkeep":"write","expenses":"write"}',:MGR),(:ALONE,:GONE,'manager','{}',:ADM1),(:ALONE,:STAFF,'staff','{"upkeep":"write"}',:GONE),(:LEFT,:GONE,'manager','{}',:ADM1),(:LEFT,:MGR2,'manager','{}',:ADM1);

-- 1. A row in every table
insert into auth.identities(id,user_id,provider,identity_data) values (gen_random_uuid(),:GONE,'google','{"email":"gone@test.invalid","full_name":"Person Gone"}');
insert into auth.sessions(id,user_id,aal,user_agent,ip) values ('d7d7d7d7-0000-0000-0000-0000000000e1',:GONE,'aal2','a browser','192.0.2.7');
insert into auth.mfa_factors(id,user_id,status,secret) values ('d7d7d7d7-0000-0000-0000-0000000000e2',:GONE,'verified','x');
insert into auth.mfa_amr_claims(id,session_id,authentication_method) values (gen_random_uuid(),'d7d7d7d7-0000-0000-0000-0000000000e1','oauth');
insert into auth.mfa_challenges(id,factor_id) values (gen_random_uuid(),'d7d7d7d7-0000-0000-0000-0000000000e2');
insert into auth.audit_log_entries(id,payload,ip_address) values (gen_random_uuid(),'{"action":"login","actor_id":"d7d7d7d7-0000-0000-0000-000000000001","actor_name":"Person Gone","actor_username":"gone@test.invalid"}','192.0.2.7'),
 (gen_random_uuid(),'{"action":"user_modified","actor_id":"0","traits":{"user_id":"d7d7d7d7-0000-0000-0000-000000000001","user_email":"gone@test.invalid"}}',''),
 (gen_random_uuid(),'{"action":"login","actor_id":"d7d7d7d7-0000-0000-0000-000000000002","actor_username":"gmgr@test.invalid"}','');
insert into auth.flow_state(id,user_id,provider_type) values (gen_random_uuid(),:GONE,'google'),(gen_random_uuid(),:MGR,'google');
insert into strength.calls(user_id) values (:GONE);
insert into public.items(user_id,key,kind,data,ts) values (:GONE,'k1','calc','{"topic":"vat","label":"by Person Gone"}',1),(:GONE,'k2','task','{"t":"call"}',1);
insert into public.activity_log(user_id,action,detail) values (:GONE,'open','Person Gone');
insert into public.support_messages(user_id,topic,body) values (:GONE,'question','Person Gone asks');
insert into public.deletion_requests(user_id) values (:GONE);
insert into public.save_keys(user_id,save_id,what,mark) values (:GONE,gen_random_uuid(),'support','x');
insert into public.setup_requests(user_id,institutions) values (:GONE,'[{"name":"Person Gone school"}]');
insert into public.mail_boxes(user_id,code,senders) values (:GONE,'99990000999900009999','{gone@test.invalid}');
insert into public.mail_drafts(user_id,kind,mark,data) values (:GONE,'doc',repeat('9',64),'{"from":"gone@test.invalid"}');
insert into public.task_reminders(user_id,key,due) values (:GONE,'k2',public.today_il());
insert into public.signin_log(user_id,kind,ip,agent) values (:GONE,'signin','192.0.2.7','a browser');
insert into public.org_invites(id,org_id,email,role,invited_by) values ('d7d7d7d7-0000-0000-0000-0000000000d1',:S1,'gone@test.invalid','staff',:MGR),
 ('d7d7d7d7-0000-0000-0000-0000000000d2',:S1,'waiting@test.invalid','staff',:GONE);
insert into public.vault_keys(org_id,wrapped) values (:S1,'k1.a.'||repeat('A',16)||'.'||repeat('A',64));
insert into public.vault_records(id,org_id,module,body,secret,created_by,updated_by) values (gen_random_uuid(),:S1,'team','v1.'||repeat('A',16)||'.'||repeat('A',22),'v1.'||repeat('A',16)||'.'||repeat('A',22),:GONE,:GONE);
insert into public.vault_trash(id,org_id,module,rev,body,secret,idx,nidx,created_by,created_at,updated_by,updated_at,deleted_by,batch) values (gen_random_uuid(),:S1,'team',1,'x','x','','',:GONE,now(),:GONE,now(),:GONE,gen_random_uuid());
insert into public.vault_log(org_id,module,actor,action) values (:S1,'team',:GONE,'open');
insert into public.vault_people(org_id,user_id,person,set_by) values (:S1,:GONE,'p1',:MGR),(:S1,:STAFF,'p2',:GONE);
insert into public.vault_people_pupils(org_id,user_id,person,set_by) values (:S1,:GONE,'p1',:MGR),(:S1,:STAFF,'p2',:GONE);
insert into public.vault_erasures(org_id,module,asked_by) values (:S1,'team',:GONE);

-- 2. Through the site's own functions: requests, an approval in the history, and two organizations on their way out
select t.be(:GONE,'aal2');
insert into public.org_items(org_id,key,module,data) values (:S1,'r1','vat','{"v":1}');
create temp table ids(k text primary key, id uuid); grant all on ids to authenticated;
insert into ids select 'exp', public.req_save(null,null,:S1,'expense','{"title":"bus","supplier":"","amount":"50","date":"2026-09-01","doc_kind":"receipt","doc_no":"1","pay_to":"me"}',true);
insert into ids select 'fix', public.req_save(null,null,:S1,'repair','{"title":"door"}',false);
select t.be(:STAFF);
insert into ids select 'act', public.req_save(null,null,:S1,'activity','{"title":"trip","items":[{"name":"bus","plan":"100"}]}',true);
insert into ids select 'fix2', public.req_save(null,null,:S1,'repair','{"title":"tap"}',false);
select t.be(:GONE,'aal2');
select public.req_act((select id from ids where k='act'),1,'approve','',null);
select public.req_act((select id from ids where k='fix2'),1,'start','',null);
select public.leave_ask(:ALONE,'One manager'); select public.leave_ask(:LEFT,'Leaving');
select t.be(:MGR2,'aal2'); select public.leave_confirm(:LEFT);
reset role;

-- 3. The test is only worth something if the person really was everywhere. A new table joins one of the two lists.
\set WHO 'array[''d7d7d7d7-0000-0000-0000-000000000001'',''gone@test'',''person gone'',''059-0000001'']'
create temp table before as select * from t.traces(:WHO);
create function pg_temp.missing() returns text language sql as $$
  select string_agg(n, ', ') from (select r.relnamespace::regnamespace||'.'||r.relname as n from pg_class r
   where r.relkind = 'r' and r.relnamespace::regnamespace::text in ('public','auth','strength')) x
  where not exists (select 1 from before b where b.place like x.n||'.%')
    and x.n not in ('auth.mfa_amr_claims','auth.mfa_challenges','public.admin_devices','public.client_errors','public.job_log','public.leave_rules','public.license_packages',
      'public.orgs','public.org_license_notices','public.site_content','public.vault_config','public.vault_keys','public.vault_marks','strength.params') $$;
select t.ok(pg_temp.missing() is null, 'the person has a row in every table that can hold one; without: '||coalesce(pg_temp.missing(),''));

-- 4. Deleting
select t.be(:MGR,'aal2'); select t.no($$select public.admin_delete_account('d7d7d7d7-0000-0000-0000-000000000001','gone@test.invalid')$$, 'a manager does not delete an account');
select t.be(:ADM1); select t.no($$select public.admin_delete_account('d7d7d7d7-0000-0000-0000-000000000001','gone@test.invalid')$$, 'nor an admin before two-factor');
select t.be(:ADM1,'aal2'); select t.no($$select public.admin_delete_account('d7d7d7d7-0000-0000-0000-000000000001','gmgr@test.invalid')$$, 'nor with another address', 'does not match');
select public.admin_delete_account(:GONE,' Gone@test.invalid');
select t.no($$select public.admin_delete_account('d7d7d7d7-0000-0000-0000-000000000001','gone@test.invalid')$$, 'a second press finds nothing', 'no such account');
reset role;

-- 5. What stays, all of it on purpose:
--    audit_log: the address and the id, for security (privacy.html says so). signin_log: the id, for 24 months, without the address.
--    Records of the institution: only the id of the account, which no longer leads to a name or an address.
create temp table after as select * from t.traces(:WHO);
create temp table keeps(place text); insert into keeps select unnest(array[
  'public.audit_log.actor','public.audit_log.actor_email','public.audit_log.target','public.audit_log.target_email','public.signin_log.user_id',
  'public.org_items.created_by','public.org_items.updated_by','public.org_members.added_by','public.org_invites.invited_by',
  'public.org_requests.created_by','public.org_requests.changed_by','public.org_requests.handler','public.org_request_steps.by_user','public.org_closures.asked_by',
  'public.vault_records.created_by','public.vault_records.updated_by','public.vault_trash.created_by','public.vault_trash.updated_by','public.vault_trash.deleted_by',
  'public.vault_log.actor','public.vault_people.set_by','public.vault_people_pupils.set_by','public.vault_erasures.asked_by']);
create function pg_temp.odd() returns text language sql as $$ select string_agg(place||' ('||n||')', ', ') from after where place not in (select place from keeps) $$;
select t.ok(pg_temp.odd() is null, 'nothing else stays: '||coalesce(pg_temp.odd(),''));
select t.ok(not exists (select 1 from keeps where place not in (select place from after)), 'and the list has no place that is already empty');
select t.ok(not exists (select 1 from t.traces(array['gone@test','person gone','059-0000001']) where place not like 'public.audit_log.%_email'), 'the address is only in the audit log, and the name and phone nowhere');
select t.ok(t.n($$auth.mfa_amr_claims where session_id='d7d7d7d7-0000-0000-0000-0000000000e1'$$)+t.n($$auth.mfa_challenges where factor_id='d7d7d7d7-0000-0000-0000-0000000000e2'$$)=0, 'the parts of the sign-in that name no user are gone too');
select t.ok(t.n($$pg_constraint where confrelid in ('auth.users'::regclass,'public.profiles'::regclass) and contype='f' and confdeltype<>'c'$$)=0, 'every link to an account goes with it');

select t.ok(t.n('auth.audit_log_entries')=1 and t.n('auth.flow_state')=1, 'and the sign-in records of others stay');

-- 6. A browser that is still open: the pass is valid for up to an hour more, and opens nothing
select t.be(:GONE,'aal2');
select t.ok(t.n('public.items')+t.n('public.profiles')+t.n('public.org_items')+t.n('public.activity_log')+t.n('public.support_messages')=0, 'the old pass reads nothing');
select t.ok(public.org_state()->'orgs' is not distinct from '[]'::jsonb or public.org_state() is null, 'no institutions');
select t.no($$select public.req_list('expenses',null)$$, 'no requests'); select t.ok(public.leave_state()='[]', 'no closing');
select t.no($$insert into public.items(user_id,key,kind,data,ts) values ('d7d7d7d7-0000-0000-0000-000000000001','z','calc','{}',1)$$, 'and saves nothing', 'not licensed|not allowed|row-level security');
select t.no('select public.export_account()', 'nor downloads', 'not allowed|no such account'); select t.no('select public.delete_my_data()', 'nor deletes');

-- 7. The institution goes on working
select t.be(:MGR,'aal2');
select t.ok((select r->>'status'='submitted' and r->>'by_name' is null and r->'steps'->0->>'by' is null from jsonb_array_elements(public.req_list('expenses',null)->'rows') r where r->>'id'=(select id::text from ids where k='exp')), 'an open request stays, without a name');
select public.req_act((select id from ids where k='exp'),1,'approve','',null);
select public.req_act((select id from ids where k='exp'),2,'pay','','{"paid_on":"2026-09-02"}');
select t.ok((select r->>'status'='approved' and r->'steps'->1->>'action'='approve' and r->'steps'->1->>'by' is null from jsonb_array_elements(public.req_list('expenses',null)->'rows') r where r->>'id'=(select id::text from ids where k='act')), 'what the person approved stays approved, without a name');
select public.req_act((select id from ids where k='fix2'),2,'assign','','{"handler":"d7d7d7d7-0000-0000-0000-000000000004"}');
select t.ok((select r->>'handler_name'='Person Four' from jsonb_array_elements(public.req_list('upkeep',null)->'rows') r where r->>'id'=(select id::text from ids where k='fix2')), 'a call the person was handling can be given to someone else');
select t.be(:STAFF); select t.ok((select r->>'status'='paid' from jsonb_array_elements(public.req_list('expenses',null)->'rows') r where r->>'id'=(select id::text from ids where k='exp')) is not false, 'and staff can still work');
reset role;

-- 8. Invitations the person sent: they already open nothing, so they must not wait on the list and use up a place
select t.ok(t.n($$public.org_invites where invited_by='d7d7d7d7-0000-0000-0000-000000000001' and accepted_at is null and cancelled_at is null$$)=0, 'an invitation the person sent is withdrawn');
select t.ok(t.n($$public.org_invites where id='d7d7d7d7-0000-0000-0000-0000000000d1'$$)=0, 'an invitation to the person is deleted');

-- 9. The only manager is gone: the institution, its staff and its data stay, and the admin invites another
select t.ok(t.n($$public.org_members where org_id='d7d7d7d7-0000-0000-0000-0000000000b0'$$)=1 and t.n($$public.orgs where id='d7d7d7d7-0000-0000-0000-0000000000b0' and active$$)=1, 'an institution without a manager stays');
select t.be(:ADM1,'aal2');
select t.ok(public.org_invite(:ALONE,'newmgr@test.invalid','manager','','{}',null)->>'id' is not null, 'the admin invites a new manager');
reset role; insert into auth.users (id,email,email_confirmed_at,raw_user_meta_data) values (:NEWU,'newmgr@test.invalid',now(),'{"full_name":"Person New"}');
insert into ids select 'inv', id from public.org_invites where email='newmgr@test.invalid';
select t.be(:NEWU,'aal2'); select t.ok(public.org_accept_invite((select id from ids where k='inv')) is not null, 'who joins');
-- 10. That organization was asked to close, by the one who is gone: nobody can confirm it, and it can be called off and asked again
select t.no($$select public.leave_confirm('d7d7d7d7-0000-0000-0000-0000000000b0')$$, 'a closing asked by a deleted account is not confirmed', 'no longer a manager');
select public.leave_cancel(:ALONE); select public.leave_ask(:ALONE,'One manager'); select public.leave_cancel(:ALONE);
-- 11. The other was already confirmed by two people: it goes on, and its copy does not name the one who is gone
select t.be(:MGR2,'aal2');
select t.ok((select x->'close'->>'status'='waiting' and x->'close'->>'by' is null from jsonb_array_elements(public.leave_state()) x), 'a confirmed closing goes on');
select t.ok(public.leave_copy(:LEFT)::text !~* 'gone@test|person gone', 'the copy of the organization has no address and no name');
select t.be(:MGR,'aal2'); select t.ok(public.leave_copy(:OWN)::text !~* 'gone@test|person gone', 'nor the copy of the one that stays');
reset role; update public.org_closures set closes_on=public.today_il() where org_id=:LEFT;
select t.be(:ADM1,'aal2'); select public.leave_close(:LEFT,'Leaving');
-- 12. Erasing asked by the one who is gone needs two people again
reset role; select t.ok((public.vault_erase_open(:S1,'team')).asked_by is null, 'a request to erase does not count');

-- 13. The same address signs up again: a new account that sees nothing of the old one
insert into auth.users (id,email,email_confirmed_at) values ('d7d7d7d7-0000-0000-0000-000000000009','gone@test.invalid',now());
select t.ok((select status='pending' and role='user' and license_until is null from public.profiles where id='d7d7d7d7-0000-0000-0000-000000000009'), 'signing up again starts from the beginning');
select t.be('d7d7d7d7-0000-0000-0000-000000000009'); select t.ok(t.n('public.items')+t.n('public.org_items')=0 and public.leave_state()='[]', 'with nothing of the old account');

reset role;
delete from public.org_closures where org_id::text like 'd7d7d7d7-%'; delete from auth.users where id::text like 'd7d7d7d7-%';
drop function t.traces(text[]);
select not yes as mine from had_auth \gset
\if :mine
drop table auth.audit_log_entries, auth.flow_state;
\endif
select not yes as mine from had_strength \gset
\if :mine
drop schema strength cascade;
\endif
\o
select 'deleting an account: ' || count(*) || ' checks passed' from t.log;
