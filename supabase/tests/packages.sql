-- License packages: only the admin with two-factor reads or changes them, and they never touch a license.
-- Run through scripts/test-db.sh, after isolation.sql (uses its users and helpers).
\set ON_ERROR_STOP on
\set QUIET on
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set ADM '''ffffffff-0000-0000-0000-000000000006'''
reset role;
truncate t.log;
update public.profiles set status='approved', license_until=public.today_il()+30 where id=:A;
update public.profiles set status='approved', role='admin' where id=:ADM;
\o /dev/null
select t.be(:A);
select t.no('select * from public.license_packages', 'a user cannot read the table');
select t.no('select * from public.admin_list_packages()', 'a user cannot list packages');
select t.no($$select public.admin_save_package(null,'x',12,'{vat}',1,true)$$, 'a user cannot add a package');
select t.no('select public.admin_delete_package(gen_random_uuid())', 'a user cannot delete a package');
select t.be(null); select t.no('select * from public.admin_list_packages()', 'a visitor cannot list packages');
select t.be(:ADM); select t.no('select * from public.admin_list_packages()', 'an admin without the code cannot list');
select t.no($$select public.admin_save_package(null,'x',12,'{vat}',1,true)$$, 'an admin without the code cannot add');
select t.be(:ADM,'aal2');
select t.no('select * from public.license_packages', 'the table is closed to the admin too, only the functions');
select public.admin_save_package(null,' Small ',12,'{vat,loan,vat}',1,false);
select t.ok((select name='Small' and modules='{loan,vat}' and not ready from public.admin_list_packages()), 'a package is saved clean, as a draft');
select t.no($$select public.admin_save_package(null,'SMALL',12,'{vat}',1,false)$$, 'a name is used once', 'name taken');
select t.no($$select public.admin_save_package(null,'e',12,'{}',1,true)$$, 'a ready package needs a module', 'check constraint');
select t.no($$select public.admin_save_package(null,'e',0,'{vat}',1,true)$$, 'no zero duration', 'check constraint');
select t.no($$select public.admin_save_package(null,'e',12,'{vat}',201,true)$$, 'no more than 200 institutions', 'check constraint');
select t.no($$select public.admin_save_package(null,'e',12,'{"<b>"}',1,true)$$, 'module names are plain words', 'check constraint');
select t.no($$select public.admin_save_package(null,'e',12,array['vat',null],1,true)$$, 'no empty module name', 'check constraint');
select t.no($$select public.admin_save_package(null,'  ',12,'{vat}',1,true)$$, 'a package needs a name', 'check constraint');
select t.no($$select public.admin_save_package(gen_random_uuid(),'e',12,'{vat}',1,true)$$, 'changing a missing package fails', 'no such package');
reset role; create table t.lic as select id,license_until,modules,institutions,max_institutions from public.profiles;
select t.be(:ADM,'aal2');
select public.admin_save_package(id,'Small',24,'{vat}',3,true) from public.admin_list_packages();
select t.ok((select months=24 and ready and max_institutions=3 from public.admin_list_packages()), 'a package can be changed');
select public.admin_delete_package(id) from public.admin_list_packages();
select t.ok((select count(*)=0 from public.admin_list_packages()), 'a package can be deleted');
reset role;
select t.ok(not exists(select id,license_until,modules,institutions,max_institutions from public.profiles except select * from t.lic), 'licenses did not change');
select t.ok((select array_agg(action order by id) from public.audit_log where detail->>'package'='Small')='{package_add,package_change,package_delete}', 'changes are in the audit log');
\o
select 'packages: ' || count(*) || ' checks passed' from t.log;
