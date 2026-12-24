-- Numbered exports and limits per user (export-control.sql). Run after isolation.sql.
\set ON_ERROR_STOP on
\o /dev/null
truncate t.log;
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set ADM '''ffffffff-0000-0000-0000-000000000006'''
select t.be(null); select t.no($$select public.export_start('x',1)$$, 'a visitor cannot start an export');
select t.be('cccccccc-0000-0000-0000-000000000003'); select t.no($$select public.export_start('x',1)$$, 'a pending account cannot start an export');
select t.be('dddddddd-0000-0000-0000-000000000004'); select t.no($$select public.export_start('x',1)$$, 'an expired license cannot start an export');
select t.be(:A);
select t.no($$select public.log_export('x',1)$$, 'the older record without a daily limit is closed');
select t.ok((public.export_start('רשימה',3)->>'code') ~ '^[0-9A-HJKMNP-TV-Z]{8}$', 'A gets a number of eight characters');
select t.ok((select count(distinct public.export_start('רשימה',3)->>'code')=50 from generate_series(1,50)), 'every export gets another number');
select t.no($$select public.export_start('',1)$$, 'the kind of file is required', 'bad export details');
select t.no($$select public.export_start('x',-1)$$, 'a negative row count', 'bad export details');
select t.no($$select public.export_start('x',null)$$, 'no row count', 'bad export details');
select t.no($$select public.export_start('x',1,'fax')$$, 'an unknown way out', 'bad export details');
select t.no($$select public.admin_set_export_rules(auth.uid(),'{}')$$, 'A cannot change limits');
select t.no($$update public.profiles set export_blocked='{}'$$, 'A cannot write the limits directly');
select t.no($$select count(public.export_start('x',1)) from generate_series(1,1000)$$, 'a day has a limit', 'export limit reached');
select t.be(:ADM); select t.no($$select public.admin_set_export_rules('aaaaaaaa-0000-0000-0000-000000000001','{print}')$$, 'admin without the code cannot change limits');
select t.be(:ADM,'aal2');
select t.no($$select public.admin_set_export_rules('aaaaaaaa-0000-0000-0000-000000000001','{fly}')$$, 'only known limits', 'profiles_export_blocked_ok');
select t.no($$select public.admin_set_export_rules(gen_random_uuid(),'{print}')$$, 'no such account', 'no such account');
select public.admin_set_export_rules(:A,'{print,download,print}');
select public.admin_set_export_rules(:A,'{download,print}'); -- the same again: no second row
select t.ok((select count(*)=1 and min(detail#>>'{export_blocked,1}')='["download", "print"]' from public.audit_log where target=:A and detail?'export_blocked'), 'the change is recorded once');
select t.ok((select actor=:A and detail->>'what'='רשימה' from public.audit_log where detail->>'code' is not null and actor=:A limit 1), 'the admin finds who took a file');
select t.be(:A);
select t.no($$select public.export_start('x',1)$$, 'download is blocked', 'export blocked');
select t.no($$select public.export_start('x',1,'print')$$, 'print is blocked', 'export blocked');
select t.ok((select export_blocked='{download,print}' from public.profiles), 'A can see the limits');
select t.be(:ADM,'aal2'); select public.admin_set_export_rules(:A,'{copy}');
select t.be(:A); select t.ok(public.export_start('x',1) ? 'code', 'download is open again');
select t.be(:ADM,'aal2'); select public.admin_set_export_rules(:A,null);
select t.ok((select export_blocked='{}' from public.profiles where id=:A), 'null opens everything');
-- a member of an institution, whose personal license is over
reset role;
insert into public.orgs(id,kind,name,modules,license_until) values ('22222222-0000-0000-0000-000000000009','owner','Export owner','{expenses}',public.today_il()+30);
insert into public.org_members(org_id,user_id,role,perms) values ('22222222-0000-0000-0000-000000000009','dddddddd-0000-0000-0000-000000000004','staff','{"expenses":"write"}');
select t.be('dddddddd-0000-0000-0000-000000000004'); select t.ok(public.export_start('x',1,'print') ? 'code', 'a member of an institution can print without a personal license');
reset role; update public.profiles set export_blocked='{print}' where id='dddddddd-0000-0000-0000-000000000004';
select t.be('dddddddd-0000-0000-0000-000000000004'); select t.no($$select public.export_start('x',1,'print')$$, 'and can still be limited', 'export blocked');
reset role; update public.profiles set export_blocked='{}' where id='dddddddd-0000-0000-0000-000000000004'; update public.orgs set license_until=public.today_il()-1 where id='22222222-0000-0000-0000-000000000009';
select t.be('dddddddd-0000-0000-0000-000000000004'); select t.no($$select public.export_start('x',1)$$, 'not when the license of the institution is over');
reset role; delete from public.org_members where org_id='22222222-0000-0000-0000-000000000009'; delete from public.orgs where id='22222222-0000-0000-0000-000000000009';
select t.be(:ADM,'aal2');
select t.no('delete from public.audit_log','the record cannot be deleted');
\o
reset role;
select 'exports: ' || count(*) || ' checks passed' from t.log;
