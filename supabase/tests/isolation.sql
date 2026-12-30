-- Checks that users are kept apart and that blocking works at once. Run through scripts/test-db.sh.
-- Every check runs with the same roles and token contents the site uses. The first failure stops the run.
\set ON_ERROR_STOP on
\set QUIET on
create schema t;
grant usage on schema t to mosdit_editor; alter default privileges in schema t grant select on tables to mosdit_editor;   -- a test may replace a function with one that reads its own table
create table t.log (id serial, label text);
create function t.ok(good boolean, label text) returns void language plpgsql security definer as $$
begin
  if good is not true then raise exception 'FAILED: %', label; end if;
  insert into t.log (label) values (label);
end $$;
-- Become a signed-in user (aal2 = after the app code), or a visitor when who is null.
create function t.be(who uuid, aal text default 'aal1') returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', case when who is null then '' else
    jsonb_build_object('sub', who, 'aal', aal, 'role', 'authenticated')::text end, false);
  execute 'set role ' || case when who is null then 'anon' else 'authenticated' end;
end $$;
-- The statement must be refused. want = part of the expected error, so a typo does not count as a refusal.
create function t.no(q text, label text, want text default 'permission denied|row-level security|not allowed|two-factor required') returns void
language plpgsql as $$
declare err text;
begin
  begin execute q; exception when others then err := sqlerrm; end;
  perform t.ok(err ~ want, label || ' -> ' || coalesce(err, 'was allowed'));
end $$;
create function t.n(q text) returns bigint language plpgsql as $$ declare c bigint; begin execute 'select count(*) from ' || q into c; return c; end $$;
create function t.changed(q text) returns bigint language plpgsql as $$ declare c bigint; begin execute q; get diagnostics c = row_count; return c; end $$;
grant usage on schema t to anon, authenticated;

\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set PEND '''cccccccc-0000-0000-0000-000000000003'''
\set EXPD '''dddddddd-0000-0000-0000-000000000004'''
\set TWOF '''eeeeeeee-0000-0000-0000-000000000005'''
\set ADM '''ffffffff-0000-0000-0000-000000000006'''
insert into auth.users (id, email, email_confirmed_at) values
 (:A,'a@test.invalid',now()),(:B,'b@test.invalid',now()),(:PEND,'pending@test.invalid',now()),
 (:EXPD,'expired@test.invalid',now()),(:TWOF,'twofactor@test.invalid',now()),(:ADM,'admin@test.invalid',now());
update public.profiles set status='approved', license_until=public.today_il()+30, modules='{vat,loan}' where id in (:A,:B,:TWOF);
update public.profiles set status='approved', license_until=public.today_il()-1, modules='{vat}' where id=:EXPD;
update public.profiles set status='approved', role='admin' where id=:ADM;
insert into auth.mfa_factors (user_id,status) values (:TWOF,'verified'),(:ADM,'verified');
insert into public.items (user_id,key,kind,ts,data)
  select u, k, 'calc', 1, '{"topic":"vat"}' from unnest(array[:A,:B,:EXPD,:TWOF]::uuid[]) u, unnest(array['k1','k2']) k;
insert into public.activity_log (user_id,action) select u,'x' from unnest(array[:A,:B]::uuid[]) u;

\o /dev/null
-- 1. One user against another
select t.be(:A);
select t.ok(t.n('public.items')=2 and t.n('public.items where user_id<>auth.uid()')=0, 'A reads only own items');
select t.ok(t.n('public.profiles')=1, 'A reads only own profile');
select t.ok(t.n('public.activity_log')=1, 'A reads only own activity log');
select t.ok(t.n('public.audit_log')=0, 'A reads nothing from the audit log');
select t.no($$insert into public.items(user_id,key,kind,ts,data) values ('bbbbbbbb-0000-0000-0000-000000000002','z','calc',1,'{"topic":"vat"}')$$, 'A cannot add an item to B');
select t.ok(t.changed($$update public.items set ts=9 where user_id='bbbbbbbb-0000-0000-0000-000000000002'$$)=0, 'A cannot change items of B');
select t.ok(t.changed($$delete from public.items where user_id='bbbbbbbb-0000-0000-0000-000000000002'$$)=0, 'A cannot delete items of B');
select t.no($$update public.items set user_id='bbbbbbbb-0000-0000-0000-000000000002', key='z' where key='k1'$$, 'A cannot hand an item over to B');
select t.no($$insert into public.activity_log(user_id,action) values ('bbbbbbbb-0000-0000-0000-000000000002','x')$$, 'A cannot write in the log of B');
insert into public.activity_log(action,topic) values ('y','loan'); select t.ok((select count(*)=1 from public.activity_log where topic='loan'), 'A writes the screen of an action');
select t.no($$insert into public.activity_log(user_id,action,topic) values ('bbbbbbbb-0000-0000-0000-000000000002','x','loan')$$, 'A cannot write in the screens of B');
select t.no($$insert into public.activity_log(action,source) values ('x','system')$$, 'A cannot pose as the system in the log');
select t.no($$update public.activity_log set action='y'$$, 'A cannot change the log');
select t.no($$delete from public.activity_log$$, 'A cannot delete from the log');
select t.ok(t.changed($$insert into public.items(key,kind,ts,data) values ('k3','calc',1,'{"topic":"loan"}')$$)=1, 'A saves in a licensed module');
select t.no($$insert into public.items(key,kind,ts,data) values ('k4','calc',1,'{"topic":"salary"}')$$, 'A cannot save in a module without a license', 'module not licensed');

-- 2. A user cannot gain rights
select t.no($$update public.profiles set role='admin' where id=auth.uid()$$, 'A cannot become an admin');
select t.no($$insert into public.profiles(id,role) values (gen_random_uuid(),'admin')$$, 'A cannot add a profile');
select t.no($$select public.admin_list_users()$$, 'A cannot list users');
select t.no($$select public.admin_set_status('bbbbbbbb-0000-0000-0000-000000000002','blocked')$$, 'A cannot block');
select t.no($$select public.admin_set_license(auth.uid(),current_date+900,'{budget}','[]',9)$$, 'A cannot extend a license');
select t.no($$select public.notify_admin_new_request(auth.uid())$$, 'A cannot send admin emails');
select t.no($$select public.send_license_reminders()$$, 'A cannot send reminders');
select t.no($$insert into public.audit_log(via,action) values ('site','x')$$, 'A cannot write in the audit log');
select t.be(:A,'aal2');
select t.no($$select public.admin_list_users()$$, 'an app code does not make A an admin');

-- 3. Visitors, pending and expired accounts, and a missing second step
select t.be(null);
select t.no('select * from public.items','visitor: items'), t.no('select * from public.profiles','visitor: profiles'),
       t.no('select * from public.activity_log','visitor: activity log'), t.no('select * from public.audit_log','visitor: audit log'),
       t.no('select public.delete_my_data()','visitor: delete_my_data');
select t.be(:PEND);
select t.ok(t.n('public.items')=0 and t.n('public.profiles')=1, 'pending: only own profile');
select t.no($$insert into public.items(key,kind,ts) values ('t','task',1)$$, 'pending: cannot save');
select t.be(:EXPD);
select t.ok(t.n('public.items')=0, 'expired license: no data');
select t.no($$insert into public.items(key,kind,ts) values ('t','task',1)$$, 'expired license: cannot save');
select t.be(:TWOF);
select t.ok(t.n('public.items')=0 and t.n('public.profiles')=0, 'two-factor is on but the code was not entered: nothing');
select t.be(:TWOF,'aal2');
select t.ok(t.n('public.items')=2, 'after the code: own data');

-- 4. Admin
select t.be(:ADM,'aal1');
select t.ok(t.n('public.items')=0 and t.n('public.profiles')=0, 'admin without the code: nothing');
select t.no($$select public.admin_list_users()$$, 'admin without the code: no list');
select t.be(:ADM,'aal2');
select t.ok(t.n('public.items')=9 and t.n('public.admin_list_users()')=6, 'admin reads everyone');
select t.ok(t.changed($$update public.items set ts=9 where user_id<>auth.uid()$$)=0, 'admin cannot change data of others');
select t.ok(t.changed($$delete from public.items where user_id<>auth.uid()$$)=0, 'admin cannot delete data of others');
select t.no($$select public.admin_set_status(auth.uid(),'blocked')$$, 'admin cannot block themselves', 'your own status');
select t.no($$delete from public.audit_log$$, 'admin cannot delete from the audit log');

-- 5. Blocking takes effect at once, with the same sign-in still open
select public.admin_set_status(:A,'blocked');
select t.be(:A);
select t.ok(t.n('public.items')=0 and t.n('public.activity_log')=0, 'blocked: no data');
select t.ok((select status from public.profiles)='blocked', 'blocked: the site can tell the user why');
select t.no($$insert into public.items(key,kind,ts) values ('t','task',1)$$, 'blocked: cannot save');
select t.ok(t.changed('update public.items set ts=9')=0 and t.changed('delete from public.items')=0, 'blocked: cannot change or delete');
select t.no('select public.delete_my_data()','blocked: delete_my_data');
select t.no($$select public.user_add_institution('','','123','x')$$,'blocked: add an institution');
select t.no($$select public.log_export('x',1)$$,'blocked: log_export');
select t.be(:B);
select t.ok(t.n('public.items')=2, 'B is not affected');
select t.be(:ADM,'aal2');
select public.admin_set_status(:A,'approved');
select t.be(:A);
select t.ok(t.n('public.items')=3, 'approved again: the data is still there');

-- 6. "Delete all my data" and account deletion touch one user only
select public.delete_my_data();
select t.ok(t.n('public.items')=0 and t.n('public.activity_log')=0, 'delete_my_data: own data is gone');
select t.be(:B);
select t.ok(t.n('public.items')=2 and t.n('public.activity_log')=1, 'delete_my_data: B keeps everything');
reset role; select set_config('request.jwt.claims','',false);
delete from auth.users where id=:TWOF;
select t.ok(t.n($$public.items where user_id='eeeeeeee-0000-0000-0000-000000000005'$$)=0 and t.n('public.items')=4, 'deleting an account removes its data only');

-- 7. Nothing new was left open (also catches tables and functions added later)
select t.ok((select count(*)=0 from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p') and not (relrowsecurity and relforcerowsecurity)), 'every table has row level security');
select t.ok((select count(*)=0 from pg_class c, lateral aclexplode(c.relacl) a where relnamespace='public'::regnamespace and relkind in ('r','p','v','m') and a.grantee in (0,'anon'::regrole)), 'visitors have no permission on any table');
select t.ok((select coalesce(string_agg(proname,',' order by proname),'')='keepalive,mail_receive' from pg_proc where pronamespace='public'::regnamespace and prosecdef and has_function_privilege('anon',oid,'execute')), 'visitors can run only keepalive, and mail_receive which needs a secret');
select t.ok((select count(*)=0 from pg_proc where pronamespace='public'::regnamespace and prosecdef and not coalesce(proconfig::text like '%search_path=%',false)), 'every privileged function has a fixed search_path');
\o
\pset tuples_only on
select 'isolation: ' || count(*) || ' checks passed' from t.log;
