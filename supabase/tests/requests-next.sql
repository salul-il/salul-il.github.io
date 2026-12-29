-- Checks of supabase/requests-next.sql and supabase/org-items-limits.sql. Run through scripts/test-db.sh, after isolation.sql (uses its helpers).
\set ON_ERROR_STOP on
\set QUIET on
reset role; select set_config('request.jwt.claims','',false) \g /dev/null
truncate t.log;
\o /dev/null
\set OWN '''77770000-0000-0000-0000-0000000000a0'''
\set SCH '''77770000-0000-0000-0000-0000000000a1'''
\set OTH '''77770000-0000-0000-0000-0000000000b0'''
\set TOP '''77770000-0000-0000-0000-000000000001'''
\set PAY '''77770000-0000-0000-0000-000000000002'''
\set HEAD '''77770000-0000-0000-0000-000000000003'''
\set SEC '''77770000-0000-0000-0000-000000000004'''
\set FIX '''77770000-0000-0000-0000-000000000005'''
\set CLK '''77770000-0000-0000-0000-000000000006'''
\set CPA '''77770000-0000-0000-0000-000000000007'''
\set FAR '''77770000-0000-0000-0000-000000000008'''
insert into auth.users(id,email) select ('77770000-0000-0000-0000-00000000000'||n)::uuid, 'next'||n||'@test.invalid' from generate_series(1,8) n;
update public.profiles set status='approved' where id::text like '77770000-%';
insert into public.orgs(id,kind,parent,name,license_until,modules) values (:OWN,'owner',null,'Next owner',public.today_il()+30,'{expenses,upkeep,loan,salary}'),
  (:SCH,'institution',:OWN,'Next school',null,'{expenses,upkeep,loan,salary}'),(:OTH,'institution',null,'Next other',public.today_il()+30,'{expenses,upkeep,loan}');
insert into public.org_members(org_id,user_id,role,perms) values (:OWN,:TOP,'manager','{}'),(:OWN,:PAY,'staff','{"expenses":"write"}'),(:SCH,:HEAD,'manager','{}'),
  (:SCH,:SEC,'staff','{"expenses":"write","upkeep":"write","loan":"write","salary":"write"}'),(:SCH,:FIX,'staff','{"upkeep":"write","loan":"write"}'),
  (:SCH,:CLK,'staff','{"expenses":"read"}'),(:SCH,:CPA,'external','{"expenses":"read"}'),(:OTH,:FAR,'manager','{}');
insert into public.org_requests(org_id,kind,status,amount,data,created_by,changed_by,paid_on)
 select :SCH, k, s, 5, '{"title":"secret title"}', by_::uuid, by_::uuid, case when s='paid' then public.today_il() end from (values
  ('expense','approved',:SEC),('expense','approved',:SEC),('expense','submitted',:SEC),('expense','returned',:SEC),('expense','paid',:SEC),('expense','rejected',:SEC),
  ('activity','returned',:SEC),('activity','approved',:SEC),('contract','approved',:SEC),('expense','returned',:HEAD),('expense','returned',:CLK),
  ('order','approved',:SEC),('order','returned',:FIX),('order','ordered',:FIX),('repair','open',:FIX)) x(k,s,by_);

create function t.next(want text, label text) returns void language plpgsql as $$ begin
  perform t.ok(public.my_requests_next() = want::jsonb, label||': '||public.my_requests_next()::text); end $$;
grant execute on function t.next(text,text) to public;
select t.be(null); select t.no('select public.my_requests_next()','a visitor');
select t.be(:SEC); select t.next('{"returned":{"expenses":2},"approved":{"upkeep":1}}','the secretary: what came back, and the order that was approved. Not the payments');
select t.be(:PAY); select t.next('{"returned":{},"approved":{"expenses":2}}','the accountant: what waits to be paid');
select t.be(:TOP,'aal2'); select t.next('{"returned":{},"approved":{"expenses":2}}','the owner may pay too');
select t.be(:TOP); select t.next('{"returned":{},"approved":{}}','not without two-factor');
select t.be(:HEAD,'aal2'); select t.next('{"returned":{"expenses":1},"approved":{}}','the head of the school does not pay, and sees only their own');
select t.be(:FIX); select t.next('{"returned":{"upkeep":1},"approved":{}}','the caretaker');
select t.be(:CLK); select t.next('{"returned":{},"approved":{}}','who may only read cannot correct');
select t.be(:CPA,'aal2'); select t.next('{"returned":{},"approved":{}}','an external person');
select t.be(:FAR,'aal2'); select t.next('{"returned":{},"approved":{}}','a manager of another body');
reset role; update public.org_members set valid_until=public.today_il()-1 where user_id=:PAY; select t.be(:PAY); select t.next('{"returned":{},"approved":{}}','a permission that ended');
reset role; update public.orgs set license_until=public.today_il()-1 where id=:OWN; select t.be(:SEC); select t.next('{"returned":{},"approved":{}}','a license that ended');
reset role; update public.orgs set license_until=public.today_il()+30 where id=:OWN; update public.org_members set valid_until=null where user_id=:PAY;

-- the shared rows of an institution
\set ADD 'insert into public.org_items(org_id,key,module,data) values (''77770000-0000-0000-0000-0000000000a1'','
select t.be(:SEC);
select t.no(:'ADD' || $$'p','salary','{}')$$, 'pay is refused, also for who may write it', 'pay is not kept here');
insert into public.org_items(org_id,key,module,data) values (:SCH,'mine','loan','{}');
select t.no($$update public.org_items set module='salary' where key='mine' and org_id='77770000-0000-0000-0000-0000000000a1'$$, 'nor by changing a row', 'pay is not kept here');
select t.no($$insert into public.org_items(org_id,key,module,data) select '77770000-0000-0000-0000-0000000000a1','k'||n,'loan','{}' from generate_series(1,5000) n$$, 'one more than 5,000, in one request', 'row limit reached');
insert into public.org_items(org_id,key,module,data) select :SCH,'k'||n,'loan','{}' from generate_series(1,4999) n;
select t.no(:'ADD' || $$'over','loan','{}')$$, 'the limit of one person', 'row limit reached');
select t.ok(t.changed($$update public.org_items set data='{"a":1}' where key='mine' and org_id='77770000-0000-0000-0000-0000000000a1'$$)=1, 'what is there can still be changed');
select t.be(:FIX); select t.ok(t.changed(:'ADD' || $$'fix','loan','{}')$$)=1, 'and a colleague goes on saving');
select t.be(:SEC); select t.ok(t.changed($$delete from public.org_items where key='k1' and org_id='77770000-0000-0000-0000-0000000000a1'$$)=1 and t.changed(:'ADD' || $$'over','loan','{}')$$)=1, 'after a deletion there is room');
reset role; drop function t.next(text,text);
delete from public.org_items where org_id=:SCH; delete from public.org_requests where org_id=:SCH; delete from public.org_members where org_id in (:OWN,:SCH,:OTH);
delete from public.orgs where id=:SCH; delete from public.orgs where id in (:OWN,:OTH); delete from auth.users where email like 'next%@test.invalid';
\o
\pset tuples_only on
select 'requests-next: ' || count(*) || ' checks passed' from t.log;
