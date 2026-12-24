-- Numbered exports and limits per user (export-control.sql).
\set ON_ERROR_STOP on
\o /dev/null
truncate t.log;
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set ADM '''ffffffff-0000-0000-0000-000000000006'''
select t.be(null); select t.no($$select public.export_start('x',1)$$, 'a visitor cannot start an export');
select t.be('cccccccc-0000-0000-0000-000000000003'); select t.no($$select public.export_start('x',1)$$, 'a pending account cannot start an export');
select t.be('dddddddd-0000-0000-0000-000000000004'); select t.no($$select public.export_start('x',1)$$, 'an expired license cannot start an export');
select t.be(:B);
select t.ok((public.export_start('רשימה',3)->>'code') ~ '^[0-9A-HJKMNP-TV-Z]{8}$', 'B gets a number of eight characters');
select t.ok((select count(distinct public.export_start('רשימה',3)->>'code')=50 from generate_series(1,50)), 'every export gets another number');
select t.no($$select public.export_start('',1)$$, 'the kind of file is required', 'bad export details');
select t.no($$select public.export_start('x',-1)$$, 'a negative row count', 'bad export details');
select t.no($$select public.export_start('x',null)$$, 'no row count', 'bad export details');
select t.no($$select public.export_start('x',1,'fax')$$, 'an unknown way out', 'bad export details');
select t.no($$select public.admin_set_export_rules(auth.uid(),'{}')$$, 'B cannot change limits');
select t.no($$update public.profiles set export_blocked='{}'$$, 'B cannot write the limits directly');
select t.be(:ADM); select t.no($$select public.admin_set_export_rules('bbbbbbbb-0000-0000-0000-000000000002','{print}')$$, 'admin without the code cannot change limits');
select t.be(:ADM,'aal2');
select t.no($$select public.admin_set_export_rules('bbbbbbbb-0000-0000-0000-000000000002','{fly}')$$, 'only known limits', 'profiles_export_blocked_ok');
select t.no($$select public.admin_set_export_rules(gen_random_uuid(),'{print}')$$, 'no such account', 'no such account');
select public.admin_set_export_rules(:B,'{print,download,print}');
select public.admin_set_export_rules(:B,'{download,print}'); -- the same again: no second row
select t.ok((select count(*)=1 and min(detail#>>'{export_blocked,1}')='["download", "print"]' from public.audit_log where target=:B and detail?'export_blocked'), 'the change is recorded once');
select t.ok((select actor=:B and detail->>'what'='רשימה' from public.audit_log where detail->>'code' is not null and actor=:B limit 1), 'the admin finds who took a file');
select t.be(:B);
select t.no($$select public.export_start('x',1)$$, 'download is blocked', 'export blocked');
select t.no($$select public.export_start('x',1,'print')$$, 'print is blocked', 'export blocked');
select t.ok((select export_blocked='{download,print}' from public.profiles), 'B can see the limits');
select t.be(:ADM,'aal2'); select public.admin_set_export_rules(:B,'{copy}');
select t.be(:B); select t.ok(public.export_start('x',1) ? 'code', 'download is open again');
select t.be(:ADM,'aal2'); select public.admin_set_export_rules(:B,null);
select t.ok((select export_blocked='{}' from public.profiles where id=:B), 'null opens everything');
select t.no('delete from public.audit_log','the record cannot be deleted');
\o
reset role;
select 'exports: ' || count(*) || ' checks passed' from t.log;
