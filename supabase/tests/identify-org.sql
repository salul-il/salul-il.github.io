-- Checks of supabase/identify-org.sql. Run through scripts/test-db.sh, after isolation.sql (uses its helpers and accounts).
\set ON_ERROR_STOP on
\set QUIET on
reset role; select set_config('request.jwt.claims','',false) \g /dev/null
truncate t.log;
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set OWN '''11110000-0000-0000-0000-000000000001'''
\set KID '''11110000-0000-0000-0000-000000000002'''
\set OTH '''11110000-0000-0000-0000-000000000003'''
\o /dev/null
insert into public.orgs(id,kind,parent,name,license_until,code) values (:OWN,'owner',null,'Owner',public.today_il()+30,''),(:KID,'institution',:OWN,'School',null,''),(:OTH,'institution',null,'Other',public.today_il()+30,'');
insert into public.org_members(org_id,user_id,role,perms) values (:OWN,:A,'manager','{}'),(:OTH,:A,'staff','{"docs":"write"}');
select t.be(null);
select t.no($$select public.identify_org(null,'')$$,'visitor');
select t.be(:A);
select t.ok(public.identify_org(null,''),'tells that it is installed');
select t.no(format('select public.identify_org(%L,%L)',:OWN,'580000008'),'manager without two-factor','not allowed');
select t.be(:B,'aal2');
select t.no(format('select public.identify_org(%L,%L)',:OWN,'580000008'),'someone else','not allowed');
select t.be(:A,'aal2');
select t.no(format('select public.identify_org(%L,%L)',:OTH,'12'),'staff','not allowed');
select t.no(format('select public.identify_org(%L,%L)',:OWN,'58'),'short','bad number'), t.no(format('select public.identify_org(%L,%L)',:OWN,null),'empty','bad number'),
       t.no(format('select public.identify_org(%L,%L)',:KID,'000'),'zero','bad number'), t.no(format('select public.identify_org(%L,%L)',:KID,'12a'),'letters','bad number');
select t.ok(public.identify_org(:OWN,'580000008') and public.identify_org(:KID,'0012'),'manager fills both');
select t.no(format('select public.identify_org(%L,%L)',:OWN,'580000016'),'change of a number','already set'), t.no(format('select public.identify_org(%L,%L)',:KID,'13'),'change of a code','already set');
reset role;
select t.ok((select reg_no='580000008' and code='' and name='Owner' from public.orgs where id=:OWN),'the owner has the number and nothing else changed'),
       t.ok((select code='12' and reg_no='' from public.orgs where id=:KID),'the institution has its code');
update public.orgs set reg_no='', license_until=public.today_il()-1 where id=:OWN;
select t.be(:A,'aal2');
select t.no(format('select public.identify_org(%L,%L)',:OWN,'580000008'),'after the license ended','not allowed');
reset role;
delete from public.org_members where org_id in (:OWN,:OTH); delete from public.orgs where id=:KID; delete from public.orgs where id in (:OWN,:OTH);
\o
\pset tuples_only on
select 'identify-org: ' || count(*) || ' checks passed' from t.log;
