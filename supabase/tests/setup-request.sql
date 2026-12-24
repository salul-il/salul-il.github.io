-- Checks of supabase/setup-request.sql. Run through scripts/test-db.sh, after isolation.sql (uses its helpers and accounts).
\set ON_ERROR_STOP on
\set QUIET on
reset role; select set_config('request.jwt.claims','',false) \g /dev/null
truncate t.log;
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set PEND '''cccccccc-0000-0000-0000-000000000003'''
\set ADM '''ffffffff-0000-0000-0000-000000000006'''
\o /dev/null
select t.be(null);
select t.no($$select public.submit_setup_request('[{"code":"1","name":"xx"}]')$$,'visitor: submit'), t.no('select * from public.setup_requests','visitor: read');
select t.be(:A);
select t.no($$select public.submit_setup_request('[{"code":"1","name":"xx"}]')$$,'approved user: submit');
select t.be(:PEND);
select t.no($$select public.submit_setup_request('[]')$$,'empty list','bad institutions'), t.no($$select public.submit_setup_request(null)$$,'null','bad institutions'),
       t.no($$select public.submit_setup_request('{"a":1}')$$,'not a list','bad institutions'),
       t.no($$select public.submit_setup_request('[{"code":"000","name":"xx"}]')$$,'zero code','bad institution'),
       t.no($$select public.submit_setup_request('[{"code":"12a","name":"xx"}]')$$,'letters in the code','bad institution'),
       t.no($$select public.submit_setup_request('[{"code":"12","name":" "}]')$$,'no name','bad institution'),
       t.no($$select public.submit_setup_request('[{"code":"12","name":"xx","amuta":"58"}]')$$,'short association number','bad institution'),
       t.no($$select public.submit_setup_request('["x"]')$$,'not an object','bad institution'),
       t.no($$insert into public.setup_requests(user_id,institutions) values (auth.uid(),'[]')$$,'direct insert');
select public.submit_setup_request('[{"code":"0012","name":" demo ","amuta":"580000008","amuta_name":"x","role":"admin"},{"code":"12","name":"demo"}]');
select t.ok((select jsonb_array_length(institutions)=1 and institutions->0->>'code'='12' and institutions->0->>'name'='demo' and not institutions->0 ? 'role' from public.setup_requests),'cleaned and without duplicates');
select t.ok((select status='pending' and license_until is null and institutions='[]' from public.profiles),'the request opens nothing');
select t.no('delete from public.setup_requests','direct delete'), t.no($$update public.setup_requests set saves=0$$,'direct update');
select t.be(:A);
select t.ok(t.n('public.setup_requests')=0,'another user sees nothing');
select t.be(:ADM);
select t.ok(t.n('public.setup_requests')=0,'admin without the code sees nothing');
select t.be(:ADM,'aal2');
select t.ok(t.n('public.setup_requests')=1,'admin sees the request');
select t.ok((select detail->'institutions'='["12"]' from public.audit_log where action='setup_request'),'logged with codes only');
select public.admin_set_license(:PEND, public.today_il()+365, '{vat}', (select institutions from public.setup_requests), 1);
select t.ok(t.n('public.setup_requests')=1,'license saved, not approved yet: the request stays');
select public.admin_set_status(:PEND,'approved');
select t.ok(t.n('public.setup_requests')=0,'approved: the request is gone');
select t.be(:PEND);
select t.ok((select institutions->0->>'code'='12' from public.profiles),'the license has the institution');
reset role;
insert into public.setup_requests(user_id,institutions,saves) values (:PEND,'[]',50);
update public.profiles set status='pending' where id=:PEND;
select t.be(:PEND);
select t.no($$select public.submit_setup_request('[{"code":"7","name":"xx"}]')$$,'too many saves','limit reached');
reset role; select set_config('request.jwt.claims','',false);
delete from auth.users where id=:PEND;
select t.ok(t.n('public.setup_requests')=0,'deleted with the account');
\o
\pset tuples_only on
select 'setup-request: ' || count(*) || ' checks passed' from t.log;
