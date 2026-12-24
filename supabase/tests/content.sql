-- Items of the information center: internal ones never leave the server, except to the admin. Run through scripts/test-db.sh,
-- after isolation.sql (uses its users and helpers).
\set ON_ERROR_STOP on
\set QUIET on
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set PEND '''cccccccc-0000-0000-0000-000000000003'''
\set EXPD '''dddddddd-0000-0000-0000-000000000004'''
\set TWOF '''eeeeeeee-0000-0000-0000-00000000000c'''
\set ADM '''ffffffff-0000-0000-0000-000000000006'''
reset role;
truncate t.log;
insert into auth.users (id, email, email_confirmed_at) values (:TWOF,'twofactor2@test.invalid',now());
insert into auth.mfa_factors (user_id,status) values (:TWOF,'verified');
update public.profiles set status='approved', license_until=public.today_il()+30 where id in (:A,:TWOF);
update public.profiles set status='pending' where id=:PEND;
update public.profiles set status='approved', license_until=public.today_il()-1 where id=:EXPD;
update public.profiles set status='approved', role='admin' where id=:ADM;
insert into public.site_content (key,kind,data,visible,note) values
 ('info:hidden','info','{"title":"internal"}',false,'secret note'),('info:open','info','{"title":"open"}',true,'secret note');
\o /dev/null
select t.be(:A);
select t.ok((select array_agg(key) from public.site_content)='{info:open}', 'a client reads only exposed items');
select t.no('select note from public.site_content', 'a client cannot read the admin note');
select t.no('select visible from public.site_content', 'a client cannot read the exposure flag');
select t.no('select * from public.admin_list_content()', 'a client cannot list everything');
select t.no($$select public.admin_save_content('info:x','info','{}','verified','')$$, 'a client cannot add an item');
select t.no($$select public.admin_expose_content('info:hidden',true)$$, 'a client cannot expose an item');
select t.no($$select public.admin_delete_content('info:open')$$, 'a client cannot delete an item');
select t.no($$insert into public.site_content(key,kind,data) values ('info:x','info','{}')$$, 'a client cannot insert');
select t.no($$update public.site_content set data='{}'$$, 'a client cannot update');
select t.no('delete from public.site_content', 'a client cannot delete');
select t.be(:PEND); select t.ok((select count(key) from public.site_content)=0, 'a pending user reads nothing');
select t.be(:EXPD); select t.ok((select count(key) from public.site_content)=0, 'an expired license reads nothing');
select t.be(:TWOF); select t.ok((select count(key) from public.site_content)=0, 'two-factor user before the code reads nothing');
select t.be(:TWOF,'aal2'); select t.ok((select count(key) from public.site_content)=1, 'and after the code reads exposed items');
select t.be(null); select t.no('select key from public.site_content', 'a visitor reads nothing');
select t.no('select * from public.admin_list_content()', 'a visitor cannot list');
select t.be(:ADM); select t.no('select * from public.admin_list_content()', 'an admin without the code cannot list');
select t.be(:ADM,'aal2');
select t.ok((select count(*) from public.admin_list_content())=2, 'the admin lists everything');
select public.admin_save_content('info:new','info','{"title":"n"}','partial','why');
select t.ok((select not visible from public.admin_list_content() where key='info:new'), 'a new item is internal');
select public.admin_expose_content('info:new',true);
select public.admin_save_content('info:new','info','{"title":"n2"}','verified','');
select t.ok((select visible and status='verified' from public.admin_list_content() where key='info:new'), 'editing keeps the exposure');
select t.no($$select public.admin_save_content('info:new','date','{}','verified','')$$, 'the kind of an item cannot change', 'wrong kind');
select t.no($$select public.admin_save_content('info:bad','info','[]','verified','')$$, 'data must be an object', 'check constraint');
select t.no($$select public.admin_expose_content('nope',true)$$, 'exposing a missing item fails', 'no such item');
select t.ok((select array_agg(action order by id) from public.audit_log where detail->>'content'='info:new')='{content_add,content_expose,content_change}', 'changes are in the audit log');
select t.ok(not exists(select 1 from public.audit_log where detail::text ~ 'n2|why'), 'the log holds no text');
select t.be(:A); select t.ok((select count(key) from public.site_content)=2, 'the client now reads the exposed item');
select t.be(:ADM,'aal2'); select public.admin_expose_content('info:new',false);
select t.be(:A); select t.ok((select count(key) from public.site_content)=1, 'and hiding works at once');
select t.be(:ADM,'aal2'); select public.admin_delete_content('info:new');
select t.ok((select count(*) from public.admin_list_content())=2, 'the admin deletes an item');
reset role;
\o
select 'content: ' || count(*) || ' checks passed' from t.log;
