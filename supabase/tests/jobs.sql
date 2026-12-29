-- The journal of the automatic checks (job-log.sql). Runs after weekly.sql.
\set ON_ERROR_STOP on
\o /dev/null
reset role; select set_config('request.jwt.claims','',false);
truncate t.log; select public.weekly_mail_switch(false);
insert into vault.secrets (name, secret) values ('mosdit_brevo_api_key','k'),('mosdit_notify_sender','s@test.invalid') on conflict (name) do update set secret = excluded.secret;
create function t.st(j text) returns text language sql security definer as $$
  select x->>'state' from jsonb_array_elements(public.admin_jobs()->'jobs') x where x->>'job' = j $$;
create function t.last(j text) returns public.job_log language sql as $$ select l from public.job_log l where job = j order by id desc limit 1 $$;
create function t.back(j text, i interval) returns void language sql as $$ update public.job_log set at = at - i, last_at = last_at - i where job = j $$;

-- when a job is due (UTC)
select t.ok(public.job_due('*/5 * * * *','2026-12-24 10:07:30+00')='2026-12-24 10:05+00' and public.job_due('*/5 * * * *','2026-12-24 10:05+00')='2026-12-24 10:05+00', 'every five minutes');
select t.ok(public.job_due('30 5 * * *','2026-12-24 05:29+00')='2026-12-23 05:30+00' and public.job_due('30 5 * * *','2026-12-24 05:30+00')='2026-12-24 05:30+00', 'every day');
select t.ok(public.job_due('50 5 * * 0','2026-12-27 05:49+00')='2026-12-20 05:50+00' and public.job_due('50 5 * * 0','2026-12-27 06:00+00')='2026-12-27 05:50+00'
  and public.job_due('50 5 * * 0','2026-12-26 23:59+00')='2026-12-20 05:50+00', 'every week, on Sunday');
select t.ok(public.job_due('0 7 1 * *',now()) is null, 'another shape: not known, and never called missing');

-- installed twice by now: connected
select t.ok((select command from cron.job where jobname='mosdit-signins')='select public.job_run(''mosdit-signins'')', 'installing connects');
truncate public.job_log; update cron.job c set command=k.plain from public.job_known() k where k.job=c.jobname;
select t.ok(public.job_link()=5 and public.job_link()=0, 'connected once');
select t.ok((select count(*)=5 and bool_and(command='select public.job_run('''||jobname||''')') from cron.job where jobname like 'mosdit-%'), 'five jobs are connected (the weekly one is off)');
select t.ok((select count(*)=5 from public.job_log) and (select bool_and(outcome='on') from public.job_log), 'one line each, on joining');
select t.ok((select schedule from cron.job where jobname='mosdit-signins')='*/5 * * * *', 'the times did not change');

-- a run, and what it leaves
select t.ok(public.job_run('mosdit-mail-clean')='ok' and (t.last('mosdit-mail-clean')).outcome='ok', 'a check that ran is written');
select public.job_run('mosdit-signins'); select public.job_run('mosdit-signins');
select t.ok((select count(*)=1 and max(runs)=2 from public.job_log where job='mosdit-signins' and outcome='ok'), 'the same result on the same day shares a line');
select t.back('mosdit-signins','1 day'); select public.job_run('mosdit-signins');
select t.ok((select count(*)=2 from public.job_log where job='mosdit-signins' and outcome='ok'), 'a new day, a new line');
select t.no($$select public.job_run('x')$$,'only known jobs','unknown job');

-- the number is the number of emails, and nothing about who got them
insert into auth.users (id,email,email_confirmed_at) values ('65656565-0000-0000-0000-000000000001','job-user@test.invalid',now()),('65656565-0000-0000-0000-000000000002','job-admin@test.invalid',now());
update public.profiles set status='approved', license_until=public.today_il()+20 where email='job-user@test.invalid';
update public.profiles set status='approved', role='admin' where email='job-admin@test.invalid';
truncate net.sent; select public.job_run('mosdit-license-reminders');
select t.ok((t.last('mosdit-license-reminders')).n=(select count(*) from net.sent) and (select count(*) from net.sent)>0, 'the number of emails');
select t.ok((select string_agg(l::text,' ') from public.job_log l) !~ '@|65656565', 'no address and no user in the journal');

-- a check that fails: a code, not the text; and the others go on
alter table public.mail_drafts rename to mail_gone; set client_min_messages=error;
select t.ok(public.job_run('mosdit-mail-clean')='error', 'a failure is reported');
select t.ok((t.last('mosdit-mail-clean')).err='42P01' and (t.last('mosdit-mail-clean')).outcome='error', 'with its code only');
alter table public.mail_gone rename to mail_drafts;
update vault.secrets set secret='' where name='mosdit_brevo_api_key'; select public.job_run('mosdit-docs-summary');
select t.ok((t.last('mosdit-docs-summary')).err='no_mail_settings', 'no email key: not called a success');
update vault.secrets set secret='k' where name='mosdit_brevo_api_key';
-- a broken journal does not stop a check
truncate net.sent; update public.profiles set lic_notice_30=null, lic_notice_7=null where email='job-user@test.invalid';
alter table public.job_log rename to job_gone; select public.job_run('mosdit-license-reminders'); alter table public.job_gone rename to job_log;
select t.ok((select count(*)>0 from net.sent), 'the emails go out also when the journal is broken');
set client_min_messages=warning;

-- a run that did not happen
-- due two hours ago, whatever the time is now: a run that is late by less than ten minutes is not counted as missed
update cron.job set schedule=to_char(now() at time zone 'UTC' - interval '2 hours','FMMI FMHH24')||' * * *' where jobname='mosdit-task-reminders';
delete from public.job_log where job='mosdit-task-reminders' and outcome<>'on';
select t.back('mosdit-task-reminders','3 days'); select public.job_watch();
select t.ok((t.last('mosdit-task-reminders')).outcome='missed' and (t.last('mosdit-task-reminders')).runs=3, 'three days without it: three missed runs in one line');
select public.job_watch(); select t.ok((select count(*)=1 from public.job_log where job='mosdit-task-reminders' and outcome='missed'), 'and the line is not repeated');
select t.back('mosdit-task-reminders','1 day'); select public.job_watch();
select t.ok((select count(*)=1 and max(runs)=4 from public.job_log where job='mosdit-task-reminders' and outcome='missed'), 'another day: the same line, longer');
select public.job_run('mosdit-task-reminders'); select public.job_watch();
select t.ok((t.last('mosdit-task-reminders')).outcome='ok', 'it came back, and is quiet');
delete from public.job_log where job='mosdit-signins'; insert into public.job_log(job,outcome,at,last_at) values ('mosdit-signins','ok',public.job_due('*/5 * * * *',now())-interval '1 hour',public.job_due('*/5 * * * *',now())-interval '1 hour');
select public.job_run('mosdit-signins');
select t.ok((select count(*)=1 and max(runs)=11 and max(last_at)=public.job_due('*/5 * * * *',now())-interval '5 minutes' from public.job_log where job='mosdit-signins' and outcome='missed'), 'the first run after an hour of silence writes the gap, without itself');

-- the screen: an admin with two-factor only
select t.be('65656565-0000-0000-0000-000000000001'); select t.no('select public.admin_jobs()','a user may not'); select t.no('select * from public.job_log','nor read the table');
select t.no($$select public.job_run('mosdit-signins')$$,'nor run a check'); reset role;
insert into auth.mfa_factors (user_id,status) values ('65656565-0000-0000-0000-000000000002','verified');
select t.be('65656565-0000-0000-0000-000000000002'); select t.no('select public.admin_jobs()','an admin without the second step may not');
select t.be('65656565-0000-0000-0000-000000000002','aal2'); select t.no('select * from public.job_log','not even an admin reads the table'); select t.no('select public.job_watch()','nor calls the inner functions');
select t.ok(t.st('mosdit-signins')='ok' and t.st('mosdit-weekly-mail')='none' and t.st('mosdit-docs-summary')='error', 'the state of each');
select t.ok(public.admin_jobs()::text !~ '@' and jsonb_array_length(public.admin_jobs()->'log')>3, 'the journal'); reset role;
update public.job_log set at=at-interval '2 days', last_at=last_at-interval '2 days' where job='mosdit-mail-clean';
select t.be('65656565-0000-0000-0000-000000000002','aal2'); select t.ok(t.st('mosdit-mail-clean')='late', 'late: seen at the time of asking, also when no job runs'); reset role;

-- scheduled again by its own file, or switched on: connected by the next job that runs
select cron.schedule('mosdit-signins','*/5 * * * *','select public.check_signins()'); select public.weekly_mail_switch(true);
select t.be('65656565-0000-0000-0000-000000000002','aal2'); select t.ok(t.st('mosdit-signins')='plain' and t.st('mosdit-weekly-mail')='plain', 'not connected: said so'); reset role;
select public.job_run('mosdit-docs-summary');
select t.be('65656565-0000-0000-0000-000000000002','aal2'); select t.ok(t.st('mosdit-signins')='ok' and t.st('mosdit-weekly-mail')='wait', 'connected again'); reset role;
select t.ok((select command from cron.job where jobname='mosdit-weekly-mail') like '%job_run%' and (select schedule from cron.job where jobname='mosdit-weekly-mail')='50 5 * * 0', 'the weekly one too');
select public.weekly_mail_switch(false); select public.job_watch();
select t.ok(not exists (select 1 from cron.job where jobname='mosdit-weekly-mail'), 'switched off stays off');
select cron.schedule('mosdit-mail-clean','20 1 * * *','select 1'); select public.job_watch(); select t.ok((select command='select 1' from cron.job where jobname='mosdit-mail-clean'), 'a command that is not ours is left alone');

-- what the mailing service answered: a line for each day and code, and never an address or a text
truncate net._http_response; delete from public.job_log where job='mail'; select public.job_watch();
select t.ok((select count(*)=1 and max(n)=0 from public.job_log where job='mail' and outcome='ok'),'no answers: only how far it was read');
select t.be('65656565-0000-0000-0000-000000000002','aal2');
select t.ok(public.admin_jobs()->'mail'->'refused'='[]' and public.admin_jobs()->'mail'->>'checked' is not null and not exists (select 1 from jsonb_array_elements(public.admin_jobs()->'log') x where x->>'job'='mail'),'and nothing on the screen'); reset role;
-- as if the last reading was an hour ago
create function t.hour() returns void language sql as $$ update public.job_log set at=now()-interval '1 hour', last_at=now()-interval '1 hour' where job='mail' and outcome='ok'; select public.job_watch() $$;
insert into net._http_response (id,status_code,content,timed_out,error_msg,created) values
 (1,201,'{"messageId":"<1@test.invalid>"}',false,null,now()-interval '30 minutes'),(2,201,'{}',false,null,now()-interval '30 minutes'),
 (3,401,'{"code":"unauthorized","message":"secret@test.invalid"}',false,null,now()-interval '20 minutes'),(4,401,'{}',false,null,now()-interval '10 minutes'),
 (5,null,null,true,'Timeout of 5000 ms reached for secret@test.invalid',now()-interval '9 minutes'),(6,null,null,false,'Could not resolve host',now()-interval '8 minutes'),
 (7,402,'{}',false,null,now()-interval '30 seconds'),(8,500,'{}',false,null,now()-interval '3 hours');
select t.hour();
select t.ok((select sum(n)=2 from public.job_log where job='mail' and outcome='ok'),'accepted: counted');
select t.ok((select string_agg(err||' '||n, ',' order by err)='401 2,no_answer 1,timeout 1' from (select err,sum(n) n from public.job_log where job='mail' and outcome='error' group by err) q),'refused: by code. Not what was read before, and not what may still be written');
select public.job_watch(); select t.ok((select sum(n)=6 from public.job_log where job='mail'),'an answer is counted once');
insert into net._http_response (id,status_code,created) values (9,401,now()-interval '5 minutes'); select t.hour();
select t.ok((select sum(n)>=3 from public.job_log where job='mail' and err='401') and (select count(*)<=2 from public.job_log where job='mail' and err='401'),'the same code on the same day: the same line');
select t.ok((select string_agg(l::text,' ') from public.job_log l) !~ '@|secret|Timeout|resolve','no address and no text of an answer');
select t.be('65656565-0000-0000-0000-000000000002','aal2');
select t.ok((select count(*)=3 from jsonb_array_elements(public.admin_jobs()->'mail'->'refused')) and public.admin_jobs()->'mail'->'refused'->0->>'code'='401','on the screen of the admin'); 
select t.no('select public.job_mails()','not called from the site'); reset role;
update public.job_log set last_at=now()-interval '8 days' where job='mail' and outcome='error';
select t.be('65656565-0000-0000-0000-000000000002','aal2'); select t.ok(public.admin_jobs()->'mail'->'refused'='[]' and exists (select 1 from jsonb_array_elements(public.admin_jobs()->'log') x where x->>'job'='mail' and x->>'err'='401'),'after a week: only in the journal'); reset role;
alter table net._http_response rename to gone; set client_min_messages=error; select t.back('mail','1 hour');
select t.ok(public.job_run('mosdit-mail-clean')='ok','answers that cannot be read do not stop a check'); set client_min_messages=warning; alter table net.gone rename to _http_response;
-- a job that is installed only with a later file
select t.be('65656565-0000-0000-0000-000000000002','aal2');
select t.ok((t.st('mosdit-decision-mail') is null)=(to_regprocedure('public.send_decision_mails()') is null) and (t.st('mosdit-org-license-mail') is null)=(to_regprocedure('public.send_org_license_reminders()') is null),'left out until its file is run'); reset role;

do $$ begin if to_regprocedure('public.decision_mail_switch(boolean)') is not null then
  perform public.decision_mail_switch(true); perform public.org_license_mail_switch(true); perform public.job_run('mosdit-mail-clean');
  perform t.ok((select count(*)=2 from cron.job where jobname in ('mosdit-decision-mail','mosdit-org-license-mail') and command like '%job_run%'),'switched on: connected');
  perform t.ok(public.job_run('mosdit-decision-mail')<>'error' and public.job_run('mosdit-org-license-mail')<>'error','and they run');
  perform public.decision_mail_switch(false); perform public.org_license_mail_switch(false);
end if; end $$;

-- forgets after 180 days
insert into public.job_log (job,outcome,at,last_at) values ('mosdit-signins','ok',now()-interval '181 days',now()-interval '181 days'); update public.job_log set id=default where job='mosdit-signins' and outcome='on';
select public.job_watch(); select t.ok((select count(*)=0 from public.job_log where last_at<now()-interval '180 days'), 'old lines are deleted');
\o
select 'jobs: ' || count(*) || ' checks passed' from t.log;
