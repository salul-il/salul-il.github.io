-- Leaving (org-leave.sql): who may copy and close, two people, the waiting time, and that erasing is off.
-- Run through scripts/test-db.sh, after isolation.sql (uses its helpers).
\set ON_ERROR_STOP on
\set QUIET on
\set TOP '''88888888-0000-0000-0000-000000000001'''
\set TOP2 '''88888888-0000-0000-0000-000000000002'''
\set MGR '''88888888-0000-0000-0000-000000000003'''
\set STAFF '''88888888-0000-0000-0000-000000000004'''
\set EXT '''88888888-0000-0000-0000-000000000005'''
\set FAR '''88888888-0000-0000-0000-000000000006'''
\set ADM1 '''88888888-0000-0000-0000-000000000007'''
\set OWN '''88888888-0000-0000-0000-0000000000a0'''
\set S1 '''88888888-0000-0000-0000-0000000000a1'''
\set S2 '''88888888-0000-0000-0000-0000000000a2'''
\set OTH '''88888888-0000-0000-0000-0000000000b0'''
reset role; truncate t.log;
insert into auth.users (id,email,email_confirmed_at) select u, 'leave'||right(u::text,1)||'@test.invalid', now() from unnest(array[:TOP,:TOP2,:MGR,:STAFF,:EXT,:FAR,:ADM1]::uuid[]) u;
update public.profiles set status='approved', license_until=null, full_name='person '||right(id::text,1) where email like 'leave%';
update public.profiles set role='admin', full_name='secret admin' where id=:ADM1;
insert into public.orgs(id,kind,parent,name,modules,license_until) values (:OWN,'owner',null,'Leaving','{upkeep,expenses,vat}',public.today_il()+90),
 (:S1,'institution',:OWN,'School A','{upkeep,expenses,vat}',null),(:S2,'institution',:OWN,'School B','{upkeep}',null),(:OTH,'owner',null,'Staying','{upkeep,vat}',public.today_il()+90);
insert into public.org_members(org_id,user_id,role,perms) values (:OWN,:TOP,'manager','{}'),(:S1,:MGR,'manager','{}'),(:S1,:STAFF,'staff','{"upkeep":"write","vat":"write"}'),
 (:S1,:EXT,'external','{"upkeep":"read"}'),(:OTH,:FAR,'manager','{}');
insert into public.org_items(org_id,key,module,data) values (:S1,'r1','vat','{"v":"ours"}'),(:OTH,'r2','vat','{"v":"theirs"}');
insert into public.org_invites(org_id,email,role,invited_by) values (:S2,'new@test.invalid','manager',:TOP);
-- the mails' script may not be installed here. With it, its table is in the copy too
do $$ begin if to_regclass('public.org_license_notices') is not null then execute $q$insert into public.org_license_notices(org_id,until,stage) values ('88888888-0000-0000-0000-0000000000a0','2027-01-01',30)$q$; end if; end $$;
insert into public.org_requests(id,org_id,kind,status,data,created_by,changed_by) values ('88888888-0000-0000-0000-0000000000c1',:S1,'activity','approved','{"title":"trip"}',:STAFF,:STAFF),
 ('88888888-0000-0000-0000-0000000000c3',:OTH,'repair','open','{"title":"theirs"}',:FAR,:FAR);
insert into public.org_requests(org_id,kind,status,activity_id,data,created_by,changed_by) values (:S1,'expense','submitted','88888888-0000-0000-0000-0000000000c1','{"title":"bus"}',:STAFF,:ADM1);
insert into public.org_request_steps(request_id,by_user,action) values ('88888888-0000-0000-0000-0000000000c1',:ADM1,'approve');
\o /dev/null
-- 1. Who
create function t.none(label text) returns void language plpgsql as $$ declare o text; begin
  foreach o in array array['a0','a1','b0'] loop
    perform t.no(format('select public.leave_copy(%L)', '88888888-0000-0000-0000-0000000000'||o), label||': no copy');
    perform t.no(format('select public.leave_ask(%L,%L)', '88888888-0000-0000-0000-0000000000'||o, 'Leaving'), label||': cannot ask');
    perform t.no(format('select public.leave_confirm(%L)', '88888888-0000-0000-0000-0000000000'||o), label||': cannot confirm');
    perform t.no(format('select public.leave_cancel(%L)', '88888888-0000-0000-0000-0000000000'||o), label||': cannot cancel');
    perform t.no(format('select public.leave_close(%L,%L)', '88888888-0000-0000-0000-0000000000'||o, 'Leaving'), label||': cannot close');
  end loop;
  perform t.no($q$select public.leave_erase('88888888-0000-0000-0000-0000000000a0','Leaving')$q$, label||': cannot erase');
  perform t.no('select * from public.org_closures', label||': the table is closed'); perform t.no('select * from public.leave_rules', label||': the rule is closed');
  perform t.no($q$update public.leave_rules set erasing=true$q$, label||': cannot turn erasing on'); end $$;
select t.be(null); select t.none('a visitor');
select t.be(:MGR,'aal2'); select t.none('the manager of one institution under an owner');
select t.be(:STAFF); select t.none('staff'); select t.ok(public.leave_state()='[]', 'staff has no state');
select t.be(:EXT,'aal2'); select t.none('an external user');
select t.be(:TOP); select t.none('the manager of the owner before two-factor');
select t.be(:ADM1); select t.none('the admin before two-factor');
select t.be(:FAR,'aal2');
select t.no(format('select public.leave_copy(%L)', :OWN), 'a manager of another owner: no copy'); select t.no(format('select public.leave_ask(%L,%L)', :S1, 'School A'), 'and cannot ask');
-- 2. The copy: everything of ours, and nothing of others
select t.be(:TOP,'aal2'); reset role; create table t.c(j jsonb); grant all on t.c to authenticated; select t.be(:TOP,'aal2');
insert into t.c select public.leave_copy(:OWN);
select t.ok((select j->'counts'->>'organizations'='3' and j->'counts'->>'members'='4' and j->'counts'->>'records'='1' and j->'counts'->>'requests'='2' and j->'counts'->>'invites'='1' from t.c), 'the whole tree is in the copy');
select t.ok((select j->'records'->0->'data'->>'v'='ours' and j->'requests'->0->'data'->>'title'='trip' and j->'requests'->0->'steps'->0->>'action'='approve' and j->'requests'->1->'activity' = j->'requests'->0->'id' from t.c), 'with content, history and links');
select t.ok((select j::text !~ 'theirs|Staying|leave6@' from t.c), 'and nothing of another owner');
select t.ok((select j::text !~ 'secret admin|leave7@' and j->'requests'->0->'steps'->0->>'by'='מנהל המערכת' from t.c), 'the system admin is not named');
select t.ok((select (j->'counts'->>'log')::int>5 from t.c), 'the log of the institution is in it');
select t.ok((select jsonb_array_length(j->'reminders')=case when to_regclass('public.org_license_notices') is null then 0 else 1 end from t.c), 'the reminders that were sent are in it');
select t.ok((select public.leave_copy(:S1)->'counts'->>'organizations')='1', 'one institution can be copied alone');
reset role; select t.ok((select count(*)=2 from public.audit_log where action='leave_copy' and actor=:TOP), 'every copy is recorded');
update public.profiles set export_blocked='{download}' where id=:TOP; select t.be(:TOP,'aal2');
select t.no(format('select public.leave_copy(%L)', :OWN), 'not for someone whose downloads are off', 'export blocked');
reset role; update public.profiles set export_blocked='{}' where id=:TOP;
insert into public.audit_log(actor,via,action) select :TOP,'site','leave_copy' from generate_series(1,18); select t.be(:TOP,'aal2');
select t.no(format('select public.leave_copy(%L)', :OWN), 'a daily limit', 'limit reached');
-- every table that points to an organization is in the copy and in the erasing
reset role;
select t.ok((select count(*)>=4 and bool_and(position(c.relname in (select prosrc from pg_proc where proname='leave_erase'))>0 and position(c.relname in (select prosrc from pg_proc where proname='leave_copy'))>0)
  from pg_constraint k join pg_class c on c.oid=k.conrelid where k.contype='f' and k.confrelid='public.orgs'::regclass and c.relname<>'orgs' and c.relname not like 'vault%'), 'no table was forgotten');
-- a card in the recycle bin of org-vault.sql is counted, so that nobody thinks it was copied
select t.be(null); reset role;
do $$ begin if to_regclass('public.vault_trash') is not null then
  insert into public.vault_trash(id,org_id,module,rev,body,secret,idx,nidx,created_at,updated_at,batch) values (gen_random_uuid(),'88888888-0000-0000-0000-0000000000a1','payees',1,'x','x','','',now(),now(),gen_random_uuid()); end if; end $$;
select t.be(:ADM1,'aal2');
select t.ok(public.leave_copy(:OWN)->'sealed' = case when to_regclass('public.vault_trash') is null then '{}'::jsonb else '{"payees": 1}' end, 'a deleted card that waits in the bin is counted');
reset role;
-- 3. Two people
select t.be(:TOP,'aal2');
select t.no(format('select public.leave_ask(%L,%L)', :OWN, 'Leavin'), 'the name must be typed', 'name does not match');
select t.no(format('select public.leave_confirm(%L)', :OWN), 'nothing to confirm yet', 'nothing to confirm');
select public.leave_ask(:OWN,' Leaving ');
select t.no(format('select public.leave_ask(%L,%L)', :OWN, 'Leaving'), 'not twice', 'already closing'); select t.no(format('select public.leave_ask(%L,%L)', :S1, 'School A'), 'nor an institution whose owner is closing', 'already closing');
select t.no(format('select public.leave_confirm(%L)', :OWN), 'the same person does not confirm', 'another person');
select t.be(:ADM1,'aal2'); select t.no(format('select public.leave_close(%L,%L)', :OWN, 'Leaving'), 'the admin cannot close before it was confirmed', 'nothing to close');
select t.be(:MGR,'aal2'); select t.none('during the closing, the manager of one institution');
select t.ok((select x->>'top'='false' and x->'close'->>'status'='asked' and x->'close'->>'by' is null from jsonb_array_elements(public.leave_state()) x), 'who only sees that it is closing');
select t.be(:FAR,'aal2'); select t.ok(public.leave_state()::text !~ 'asked', 'another owner sees nothing of it');
-- the one who asked was removed meanwhile
reset role; update public.org_members set role='staff', perms='{"vat":"read"}' where org_id=:OWN and user_id=:TOP; select t.be(:ADM1,'aal2');
select t.no(format('select public.leave_confirm(%L)', :OWN), 'a request of a former manager is worth nothing', 'no longer a manager');
reset role; update public.org_members set role='manager', perms='{}' where org_id=:OWN and user_id=:TOP; insert into public.org_members(org_id,user_id,role) values (:OWN,:TOP2,'manager');
select t.be(:TOP2); select t.no(format('select public.leave_confirm(%L)', :OWN), 'a second manager needs two-factor');
select t.be(:TOP2,'aal2'); select t.ok(public.leave_confirm(:OWN)=public.today_il()+30, 'a second manager confirms, and 30 days begin');
-- 4. While waiting everything works, and each of them may cancel
select t.be(:STAFF); select t.ok(public.has_access() and t.n('public.org_items')=1, 'the staff goes on working');
select t.be(:ADM1,'aal2'); select t.no(format('select public.leave_close(%L,%L)', :OWN, 'Leaving'), 'not before the day', 'still waiting');
select t.be(:TOP,'aal2'); select public.leave_cancel(:OWN); select t.no(format('select public.leave_cancel(%L)', :OWN), 'cancelled once', 'nothing to cancel');
select public.leave_ask(:OWN,'Leaving'); select t.be(:ADM1,'aal2'); select public.leave_confirm(:OWN);
reset role; update public.org_closures set closes_on=public.today_il() where status='waiting';
select t.be(:TOP,'aal2'); select t.no(format('select public.leave_close(%L,%L)', :OWN, 'Leaving'), 'the manager does not close by themself');
select t.ok((select count(*)=1 from jsonb_array_elements(public.leave_state()) x where x->>'org'=x->'close'->>'of' and (x->'close'->>'due')::boolean), 'the screen says that the day came');
select t.be(:STAFF); select t.ok(public.has_access(), 'and still nothing closed by itself');
select t.be(:ADM1,'aal2'); select t.no(format('select public.leave_close(%L,%L)', :OWN, 'x'), 'the admin types the name', 'does not match'); select public.leave_close(:OWN,'Leaving');
-- 5. Closed: no access, and all the data is there
select t.be(:STAFF); select t.ok(not public.has_access() and t.n('public.org_items')=0, 'the access of the staff ended');
select t.be(:TOP,'aal2'); select t.no(format('select public.leave_copy(%L)', :OWN), 'and of the manager'); select t.no(format('select public.leave_cancel(%L)', :OWN), 'who cannot open it again');
select t.be(:FAR,'aal2'); select t.ok(t.n('public.org_items')=1, 'another owner is not touched');
select t.be(:ADM1,'aal2'); select t.ok((public.leave_copy(:OWN)->'counts'->>'requests')='2', 'the admin can still give a copy');
reset role; select t.ok(t.n($$public.org_members where org_id='88888888-0000-0000-0000-0000000000a1'$$)=3 and (select cancelled_at is not null from public.org_invites where email='new@test.invalid'), 'the members stay, and open invitations are cancelled');
-- opened again, in each of the two ways
select t.be(:ADM1,'aal2'); select public.leave_cancel(:OWN); select t.be(:STAFF); select t.ok(public.has_access() and t.n('public.org_items')=1, 'opened again, as it was');
reset role; insert into public.org_closures(org_id,org_name,status,asked_by,confirmed_by,closes_on,ended_at) values (:OWN,'Leaving','closed',:TOP,:ADM1,public.today_il(),now()-interval '99 days'); update public.orgs set active=false where id=:OWN;
update public.orgs set active=true where id=:OWN; select t.ok(not exists(select 1 from public.org_closures where org_id=:OWN and status='closed'), 'opening on the form ends the closing too');
-- 6. Erasing is off
insert into public.org_closures(org_id,org_name,status,asked_by,confirmed_by,closes_on,ended_at) values (:OWN,'Leaving','closed',:TOP,:ADM1,public.today_il()-99,now()-interval '99 days');
select t.no(format('select public.leave_erase(%L,%L)', :OWN, 'Leaving'), 'erasing is off also in the SQL Editor', 'erasing is off');
select t.no('update public.leave_rules set erasing=true', 'and is not turned on without a period', 'check constraint');
select t.no($$insert into public.leave_rules(single,erasing,keep_days) values (false,true,30)$$, 'nor with a second rule', 'check constraint');
\i supabase/org-leave.sql
\o /dev/null
select t.ok((select not erasing and keep_days is null from public.leave_rules), 'running the file again does not turn it on');
-- what it would do, in a transaction that is taken back
begin;
update public.leave_rules set erasing=true, keep_days=100;
select t.no(format('select public.leave_erase(%L,%L)', :OWN, 'Leaving'), 'an open organization is not erased', 'not closed'); update public.orgs set active=false where id=:OWN;
select t.no(format('select public.leave_erase(%L,%L)', :OWN, 'Leaving'), 'not before the period', 'kept until'); update public.leave_rules set keep_days=90;
select t.no(format('select public.leave_erase(%L,%L)', :OWN, 'Leavin'), 'not without the name', 'does not match');
select t.ok((public.leave_erase(:OWN,'Leaving')->>'vault_trash') is not distinct from case when to_regclass('public.vault_trash') is null then null else '1' end, 'the recycle bin is erased too');
select t.ok(t.n($$public.orgs where id::text like '88888888-%'$$)=1 and t.n($$public.org_items where org_id::text like '88888888-%a_'$$)=0 and t.n($$public.org_requests where data->>'title' in ('trip','bus')$$)=0
  and t.n($$public.org_requests where data->>'title'='theirs'$$)=1 and t.n($$public.org_items where key='r2'$$)=1 and t.n($$public.profiles where email like 'leave%'$$)=7
  and t.n($$public.org_closures where status='erased' and org_name='Leaving'$$)=1, 'erases the whole tree, and nothing else');
rollback;
select t.ok(t.n($$public.org_requests where data->>'title' in ('trip','bus')$$)=2, 'taken back');
do $$ begin if to_regclass('public.vault_trash') is not null then delete from public.vault_trash where org_id::text like '88888888-%'; end if; end $$;
delete from public.org_requests where org_id::text like '88888888-%' and activity_id is not null; delete from public.org_requests where org_id::text like '88888888-%'; delete from public.org_items where org_id::text like '88888888-%';
delete from public.org_invites where org_id::text like '88888888-%'; delete from public.org_members where org_id::text like '88888888-%'; delete from public.orgs where parent::text like '88888888-%'; delete from public.orgs where id::text like '88888888-%';
drop function t.none(text); drop table t.c; delete from public.org_closures where org_id::text like '88888888-%'; delete from auth.users where email like 'leave%';
\o
select 'org-leave: ' || count(*) || ' checks passed' from t.log;
