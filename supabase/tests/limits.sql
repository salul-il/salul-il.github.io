-- Daily limits and the two corrections (limits.sql), and the admin's view of an institution in the log (requests.sql).
\set ON_ERROR_STOP on
\o /dev/null
truncate t.log;
begin;
create function t.says(q text) returns text language plpgsql as $$ begin execute q; return ''; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
grant execute on function t.says(text) to authenticated;
insert into auth.users (id, email, email_confirmed_at) values ('71000000-0000-0000-0000-000000000001','l1@test.invalid',now()), ('71000000-0000-0000-0000-000000000002','l2@test.invalid',now());
update public.profiles set status = 'approved', license_until = current_date + 9, modules = '{vat}' where id::text like '71000000%';

-- the journal
select t.be('71000000-0000-0000-0000-000000000001');
insert into public.activity_log (action, at) values ('future', now() + interval '3 days');
reset role; select t.ok((select at <= now() from public.activity_log where action = 'future'), 'the time of a row is the server''s');
select t.be('71000000-0000-0000-0000-000000000001');
select t.ok(t.says('insert into public.activity_log (action) select ''x'' from generate_series(1,2000)') ~ 'daily limit', 'one statement cannot pass the limit');
insert into public.activity_log (action) select 'x' from generate_series(1,1999);
select t.ok(t.says('insert into public.activity_log (action) values (''x'')') ~ 'daily limit', '2,000 rows a day');
select t.be('71000000-0000-0000-0000-000000000002'); insert into public.activity_log (action) values ('x');
reset role; insert into public.activity_log (user_id, source, action) values ('71000000-0000-0000-0000-000000000001','system','mail');
select t.ok((select count(*) = 2001 from public.activity_log where user_id = '71000000-0000-0000-0000-000000000001'), 'others, and the server, still write');

-- saved items
select t.be('71000000-0000-0000-0000-000000000001');
insert into public.items (user_id, key, kind, ts) select '71000000-0000-0000-0000-000000000001', 'k' || g, 'task', 1 from generate_series(1,3000) g;
update public.items set data = '{"a":1}' where user_id = '71000000-0000-0000-0000-000000000001'; update public.items set data = '{"a":2}' where user_id = '71000000-0000-0000-0000-000000000001';
update public.items set data = '{"a":3}';   -- 9,000 saves before it, so it still starts
select t.ok(t.says('update public.items set data = ''{"a":4}''') ~ 'daily limit', 'a loop of saves stops');
select t.ok(t.says('update public.items set data = ''{"a":4}'' where key = ''k2''') ~ 'daily limit', 'and so does a single one after it');
delete from public.items where key = 'k3'; select t.ok((select count(*) = 2999 from public.items), 'deleting is never limited');
-- the answer about the rows of another user does not depend on what that user has
select t.ok(t.says($$insert into public.items (user_id,key,kind,ts,data) values ('71000000-0000-0000-0000-000000000002','a','calc',1,'{"topic":"vat"}')$$) = '42501 not allowed'
  and t.says($$insert into public.items (user_id,key,kind,ts,data) values ('71000000-0000-0000-0000-000000000002','a','calc',1,'{"topic":"budget"}')$$) = '42501 not allowed'
  and t.says($$insert into public.items (user_id,key,kind,ts,data) values ('71999999-0000-0000-0000-000000000009','a','calc',1,'{"topic":"budget"}')$$) = '42501 not allowed', 'the same refusal for every other user');

-- the address
reset role; update auth.users set email = 'l2new@test.invalid' where id = '71000000-0000-0000-0000-000000000002';
select t.ok((select email = 'l2new@test.invalid' from public.profiles where id = '71000000-0000-0000-0000-000000000002'), 'the profile follows the account');
select t.ok(exists (select 1 from public.audit_log where target = '71000000-0000-0000-0000-000000000002' and detail ? 'email'), 'and the change is in the audit log');

-- the system admin opens the requests of an institution
insert into public.orgs (id, kind, name, modules, license_until) values ('72000000-0000-0000-0000-000000000001','institution','Limits','{expenses,upkeep}',current_date + 9);
create view t.views as select detail->>'module' m from public.audit_log where action = 'org_view' and detail->>'org' = '72000000-0000-0000-0000-000000000001';
select t.be('ffffffff-0000-0000-0000-000000000006','aal2'); select public.req_list('expenses', null); select public.req_list('expenses', null); select public.req_list('upkeep', null);
reset role; select t.ok((select string_agg(m, ',' order by m) = 'expenses,upkeep' from t.views), 'one row for each module, not for every refresh');
insert into public.org_members (org_id, user_id, role, perms) values ('72000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000002','staff','{"expenses":"write"}');
select t.be('71000000-0000-0000-0000-000000000002'); select public.req_list('expenses', null);
reset role; select t.ok((select count(*) = 2 from t.views), 'the people of the institution are not logged');
\o
select 'limits: ' || count(*) || ' checks passed' from t.log;
rollback;
