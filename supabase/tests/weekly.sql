-- The weekly summary (weekly-mail.sql). Runs after mail.sql; today_il() reads the table t.day.
\set ON_ERROR_STOP on
\o /dev/null
reset role; select set_config('request.jwt.claims','',false);
truncate t.log; truncate net.sent; delete from public.items;
\set U '''14141414-0000-0000-0000-000000000001'''
\set V '''14141414-0000-0000-0000-000000000002'''
insert into auth.users (id, email, email_confirmed_at) values (:U,'week@test.invalid',now()),(:V,'quiet@test.invalid',now());
update public.profiles set status='approved', license_until='2027-12-31' where id in (:U,:V);
insert into public.items(user_id,key,kind,ts,data) select u, k, 'task', 1, d::jsonb from unnest(array[:U,:V]::uuid[]) u, (values
 ('a','{"name":"סודי","due":"2026-12-01"}'),('b','{"name":"x","due":"2026-12-20"}'),('c','{"name":"x","due":"2026-12-27"}'),('d','{"name":"x","due":"2027-01-02"}'),
 ('e','{"name":"x","due":"2027-01-03"}'),('f','{"name":"x","due":""}'),('g','{"name":"x","due":"2027-02-30"}'),('h','{"name":"x","due":"2026-12-01","done":true}')) q(k,d);
update public.items set data=data||'{"st":"wait","wait":"edu","by":"שם פרטי"}' where key in ('a','b','h');
update public.items set data=data||'{"st":"wait","wait":"<b>x"}' where key='c'; update public.items set data=data||'{"st":"work"}' where key='d';
update t.day set d='2026-12-27';   -- a Sunday

select t.ok(not exists (select 1 from cron.job where jobname='mosdit-weekly-mail'),'installing schedules nothing');
select t.ok(public.send_weekly_mail()=0 and not exists (select 1 from net.sent),'nobody is ticked in advance');
select t.be(:U);
select t.ok(not public.weekly_mail_active(),'off: the site does not show the choice');
select t.no('select public.task_holder(''edu'')','a helper of the mail only'), t.no('select public.weekly_mail_switch(true)','a user cannot turn it on'), t.no('select public.send_weekly_mail()','a user cannot send');
select t.be(null); select t.no('select public.weekly_mail_active()','visitor'); reset role;
select public.weekly_mail_switch(true); select public.weekly_mail_switch(true);
select t.ok((select count(*)=1 from cron.job where jobname='mosdit-weekly-mail' and schedule like '% 0'),'on: one job, once a week');
select t.be(:U); select t.ok(public.weekly_mail_active(),'on: the choice is shown'); reset role;

update auth.users set raw_user_meta_data=raw_user_meta_data||'{"weekly_mail":true}' where id=:U;
update t.day set d='2026-12-28'; select t.ok(public.send_weekly_mail()=0,'only on Sunday');
update t.day set d='2026-12-27'; select t.ok(public.send_weekly_mail()=1,'only who asked');
select t.ok((select body->'to'->0->>'email'='week@test.invalid' and body->>'subject' like '%2 באיחור, 2 השבוע%' and h like '%פתוחות: 7<%' and h like '%הישנה ביותר מ-01/12/2026%'
  and h like '%משבועיים: 1<%' and h like '%27/12, 02/01<%' and h like '%בלי תאריך: 2<%' and h like '%מחכות לגורם אחר: 3 (משרד החינוך 2, גורם אחר 1)%' and body::text not like '%סודי%' and body::text not like '%פרטי%' and h not like '%<b>x%' from (select body, body->>'htmlContent' h from net.sent) s),'numbers and dates, without names');
select t.ok(public.send_weekly_mail()=0,'once a day');
select set_config('request.jwt.claims','',false);   -- from here the changes are of the server itself (limits.sql)
update public.items set data=data-'st'-'wait'-'by';
truncate net.sent; update public.profiles set weekly_mail_on=null where id=:U; update auth.users set email='moved@test.invalid' where id=:U;
insert into public.items(user_id,key,kind,ts,data) select :U,'same'||g,'task',1,'{"name":"x","due":"2026-12-28"}' from generate_series(1,50) g;
select t.ok(public.send_weekly_mail()=1,'sent after an address change');
select t.ok((select body->>'htmlContent' not like '%מחכות%' from net.sent),'nobody holds anything up: no such line');
select t.ok((select body->'to'->0->>'email'='moved@test.invalid' and body->>'subject' like '%52 השבוע%' and h like '%27/12, 28/12, 02/01<%' from (select body, body->>'htmlContent' h from net.sent) s),'to the address of today, and a day is written once');
truncate net.sent; update public.profiles set weekly_mail_on=null where id=:U; update auth.users set email_confirmed_at=null where id=:U;
select t.ok(public.send_weekly_mail()=0,'not to an address that was not confirmed');
delete from public.items where key like 'same%'; update public.profiles set weekly_mail_on='2026-12-27' where id=:U; update auth.users set email='week@test.invalid', email_confirmed_at=now() where id=:U; truncate net.sent;
update public.items set data=data||'{"done":true}' where user_id=:U; update t.day set d='2027-01-03';
select t.ok(public.send_weekly_mail()=0,'nothing open: no email');
update public.items set data=data||'{"done":false}' where user_id=:U; update public.profiles set license_until='2026-12-31' where id=:U;
select t.ok(public.send_weekly_mail()=0,'license ended');
update public.profiles set license_until='2027-12-31' where id=:U; update auth.users set raw_user_meta_data=raw_user_meta_data||'{"weekly_mail":false}' where id=:U;
select t.ok(public.send_weekly_mail()=0,'cancelled by the user');
select public.weekly_mail_switch(false); select public.weekly_mail_switch(false);
select t.ok(not exists (select 1 from cron.job where jobname='mosdit-weekly-mail'),'turned off');
\o
select 'weekly: ' || count(*) || ' checks passed' from t.log;
