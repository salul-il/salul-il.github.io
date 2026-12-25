-- A journal of the automatic checks: when each one ran, how it ended, and when one that was due did not run (M-065).
-- Run after all the files that schedule a job (schema, docs-vault, signins, mail-in, weekly-mail, and decision-mail and org-license-mail if they are used). Safe to run again.
--
-- What it changes in what already works: the COMMAND of each scheduled job of Mosdit, from "select public.check_signins()"
-- to "select public.job_run('mosdit-signins')", which runs the same function and writes down the result. The times, and the
-- functions themselves, stay as they are. A file that schedules a job again (or weekly_mail_switch) puts the plain command
-- back; the next job that runs, or running this file again, connects it.
--
-- The journal has the name of the job, times, and a number. No user, no email address, and no text of an error (it may hold
-- a value from a row): only its code. For an email that the mailing service refused: the day, the status code and how many. Received mail and sign-ins have journals of their own (activity_log, signin_log).
-- Kept for 180 days. Only an admin with two-factor reads it, through admin_jobs().
--
-- To undo: give each job its plain command again, by running the parts of the files above that call cron.schedule,
-- and then:  drop function public.job_run(text), public.job_link(), public.job_watch(text), public.job_mails(), public.admin_jobs();  drop table public.job_log;
begin;

create table if not exists public.job_log (
  id      bigint generated always as identity primary key,
  job     text not null,                      -- a job of job_known(), or 'mail': what the mailing service answered (job_mails)
  outcome text not null check (outcome in ('on','ok','error','missed')),   -- on = joined the journal; from here a missing run counts
  at      timestamptz not null,               -- the first run of the row, or the first time that was missed
  last_at timestamptz not null,               -- the last one. Runs in a row with the same result on one day share a row
  runs    integer not null default 1,
  n       integer not null default 0,         -- how many: sign-ins checked, emails handed over for sending. For 'mail': answers
  err     text not null default '' check (err ~ '^[0-9A-Za-z_]{0,20}$')
);
create index if not exists job_log_job on public.job_log (job, id desc);
create index if not exists job_log_at  on public.job_log (last_at);
alter table public.job_log enable row level security;
alter table public.job_log force row level security;
revoke all on public.job_log from public, anon, authenticated, service_role;

-- The jobs that are known, and the command each one has in its own file.
create or replace function public.job_known() returns table (job text, plain text, mails boolean)
language sql immutable set search_path = '' as $$
  values ('mosdit-signins',           'select public.check_signins()',           false),
         ('mosdit-docs-summary',      'select public.send_docs_summary()',       true),
         ('mosdit-task-reminders',    'select public.send_task_reminders()',     true),
         ('mosdit-license-reminders', 'select public.send_license_reminders()',  true),
         ('mosdit-weekly-mail',       'select public.send_weekly_mail()',        true),
         ('mosdit-decision-mail',     'select public.send_decision_mails()',     true),
         ('mosdit-org-license-mail',  'select public.send_org_license_reminders()', true),
         ('mosdit-mail-clean',        'select public.mail_in_clean()',           false) $$;

-- The time between two runs, for the three shapes that are in use (UTC): every N minutes, every day, every week. Else null.
create or replace function public.job_every(schedule text) returns interval
language sql immutable set search_path = '' as $$
  select case when schedule ~ '^\*/([1-9]|[1-5][0-9]) \* \* \* \*$' then make_interval(mins => substring(schedule from '^\*/([0-9]+)')::integer)
              when schedule ~ '^[0-9]{1,2} [0-9]{1,2} \* \* \*$'    then interval '24 hours'
              when schedule ~ '^[0-9]{1,2} [0-9]{1,2} \* \* [0-6]$' then interval '168 hours' end $$;

-- The last time, at or before t, that the job was due.
create or replace function public.job_due(schedule text, t timestamptz) returns timestamptz
language plpgsql immutable set search_path = '' as $$
declare e interval := public.job_every(schedule); u timestamp := t at time zone 'UTC'; p text[]; d timestamp;
begin
  if e is null then return null; end if;
  if e < interval '1 hour' then
    return (date_trunc('hour', u) + e * floor(extract(minute from u) / (extract(epoch from e) / 60))) at time zone 'UTC';
  end if;
  p := string_to_array(schedule, ' ');
  d := date_trunc('day', u) + make_interval(hours => p[2]::integer, mins => p[1]::integer);
  if p[5] <> '*' then d := d - make_interval(days => (extract(dow from u)::integer - p[5]::integer + 7) % 7); end if;
  if d > u then d := d - e; end if;
  return d at time zone 'UTC';
end $$;

-- Gives every known job the command that writes to the journal. A job with a command that is not its own is left alone.
create or replace function public.job_link() returns integer
language plpgsql security definer set search_path = '' as $$
declare r record; c integer := 0;
begin
  for r in select j.jobname, j.schedule from cron.job j join public.job_known() k on k.job = j.jobname and btrim(j.command, ' ;') = k.plain loop
    perform cron.schedule(r.jobname, r.schedule, format('select public.job_run(%L)', r.jobname));
    insert into public.job_log (job, outcome, at, last_at) values (r.jobname, 'on', now(), now());
    c := c + 1;
  end loop;
  return c;
end $$;

-- What the mailing service answered. An email is handed over after the job has ended, so a refusal (a key that is not valid, no
-- credits, an address that is not valid) is not an error of the job. pg_net keeps each answer in net._http_response for about
-- 6 hours, and only emails go out through it. Here: a line for each day and code, with the number of answers and nothing else.
-- The text of an answer may hold an address, so it is not even read. "Accepted" (2xx) does not mean that it reached anyone.
-- Called by job_watch() under its lock. The last_at of the 'ok' line is how far the answers were read.
create or replace function public.job_mails() returns void
language plpgsql security definer set search_path = '' as $$
declare r record; good integer := 0; since timestamptz; upto timestamptz := now() - interval '2 minutes';   -- an answer that is being written now waits
begin
  select coalesce(max(last_at), now() - interval '6 hours') into since from public.job_log where job = 'mail' and outcome = 'ok';
  if upto <= since then return; end if;
  for r in select x.d, x.code, count(*)::integer as c, min(x.created) as a, max(x.created) as z from (
             select h.created, (h.created at time zone 'Asia/Jerusalem')::date as d,
                    case when h.status_code between 200 and 299 then '' when h.status_code is not null then h.status_code::text
                         when h.timed_out then 'timeout' else 'no_answer' end as code
               from net._http_response h where h.created > since and h.created <= upto) x group by x.d, x.code loop
    if r.code = '' then good := good + r.c; continue; end if;
    update public.job_log set last_at = r.z, n = n + r.c where job = 'mail' and outcome = 'error' and err = r.code and (at at time zone 'Asia/Jerusalem')::date = r.d;
    if not found then insert into public.job_log (job, outcome, at, last_at, n, err) values ('mail', 'error', r.a, r.z, r.c, r.code); end if;
  end loop;
  update public.job_log set last_at = upto, n = n + good
   where job = 'mail' and outcome = 'ok' and (at at time zone 'Asia/Jerusalem')::date = (upto at time zone 'Asia/Jerusalem')::date;
  if not found then insert into public.job_log (job, outcome, at, last_at, n) values ('mail', 'ok', upto, upto, good); end if;
end $$;

-- Writes down the runs that did not happen. Called by every job, so one that works reports on the others; when none of them
-- runs, admin_jobs() still sees it at the time of asking, and the gap is written when they come back.
-- me: the job that runs now. For the others, 10 minutes are left for a run that is late.
create or replace function public.job_watch(me text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare r record; l public.job_log%rowtype; since timestamptz; due timestamptz; first_due timestamptz; e interval;
begin
  if not pg_try_advisory_xact_lock(hashtext('mosdit job_watch')) then return; end if;   -- two jobs at the same minute
  delete from public.job_log where last_at < now() - interval '180 days'
     and id not in (select max(id) from public.job_log where outcome <> 'missed' group by job);
  perform public.job_link();
  begin
    perform public.job_mails();
  exception when others then raise warning 'Mosdit mail answers: %', sqlerrm;
  end;
  for r in select j.jobname, j.schedule from cron.job j join public.job_known() k on k.job = j.jobname
            where j.active and j.command = format('select public.job_run(%L)', j.jobname) loop
    e := public.job_every(r.schedule);
    continue when e is null;
    select max(last_at) into since from public.job_log where job = r.jobname and outcome <> 'missed';
    due := case when r.jobname = me then public.job_due(r.schedule, public.job_due(r.schedule, now()) - interval '1 second')   -- the time before this one
                else public.job_due(r.schedule, now() - interval '10 minutes') end;
    continue when since is null or due <= since;
    first_due := public.job_due(r.schedule, since) + e;
    select * into l from public.job_log where job = r.jobname order by id desc limit 1;
    if l.outcome = 'missed' then
      update public.job_log set last_at = due, runs = 1 + round(extract(epoch from due - l.at) / extract(epoch from e)) where id = l.id and last_at < due;
    else
      insert into public.job_log (job, outcome, at, last_at, runs)
      values (r.jobname, 'missed', first_due, due, 1 + round(extract(epoch from due - first_due) / extract(epoch from e)));
    end if;
  end loop;
end $$;

-- What pg_cron calls. A fault in the journal never stops the check itself.
create or replace function public.job_run(job_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare k record; l public.job_log%rowtype; t0 timestamptz := now(); res integer := 0; o text := 'ok'; code text := '';
begin
  select * into k from public.job_known() where job = job_name;
  if not found then raise exception 'unknown job'; end if;
  begin
    perform public.job_watch(job_name);
  exception when others then raise warning 'Mosdit job journal: %', sqlerrm;
  end;
  begin
    case job_name
      when 'mosdit-signins'           then res := public.check_signins();
      when 'mosdit-docs-summary'      then res := public.send_docs_summary();
      when 'mosdit-task-reminders'    then res := public.send_task_reminders();
      when 'mosdit-license-reminders' then res := public.send_license_reminders();
      when 'mosdit-weekly-mail'       then res := public.send_weekly_mail();
      when 'mosdit-decision-mail'     then res := public.send_decision_mails();
      when 'mosdit-org-license-mail'  then res := public.send_org_license_reminders();
      when 'mosdit-mail-clean'        then perform public.mail_in_clean();
    end case;
    -- these return 0 also when they cannot send at all
    if k.mails and (select count(distinct split_part(name, '_', 2) || split_part(name, '_', 3)) from vault.decrypted_secrets
                     where name in ('mosdit_brevo_api_key','cnet_brevo_api_key','mosdit_notify_sender','cnet_notify_sender') and coalesce(decrypted_secret, '') <> '') < 2 then
      o := 'error'; code := 'no_mail_settings';
    end if;
  exception when others then
    o := 'error'; code := sqlstate; res := 0;
    raise warning 'Mosdit job % failed: %', job_name, sqlerrm;   -- the text stays in the database's own log
  end;
  begin
    select * into l from public.job_log where job = job_name order by id desc limit 1;
    if l.outcome = o and l.err = code and (l.at at time zone 'Asia/Jerusalem')::date = (t0 at time zone 'Asia/Jerusalem')::date then
      update public.job_log set last_at = t0, runs = runs + 1, n = n + coalesce(res, 0) where id = l.id;
    else
      insert into public.job_log (job, outcome, at, last_at, n, err) values (job_name, o, t0, t0, coalesce(res, 0), code);
    end if;
  exception when others then raise warning 'Mosdit job journal: %', sqlerrm;
  end;
  return o;
end $$;

-- For the admin's screen: the state of every known job now, and the last 200 rows of the journal.
-- state: ok, error, late (was due and did not run), wait (has not run yet), off (switched off), none (not scheduled), plain (scheduled, not connected).
-- A job whose file was never run is left out. mail: until when the answers of the mailing service were read, and its refusals in the last 7 days.
create or replace function public.admin_jobs() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin with two-factor required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'jobs', (select jsonb_agg(jsonb_build_object('job', k.job, 'mails', k.mails, 'last', r.last_at, 'n', r.n, 'err', r.err,
        'next', case when j.active then public.job_due(j.schedule, now()) + public.job_every(j.schedule) end,
        'state', case when j.jobname is null then 'none' when not j.active then 'off'
                      when j.command <> format('select public.job_run(%L)', k.job) then 'plain'
                      when public.job_due(j.schedule, now() - interval '10 minutes') > s.since then 'late'
                      when r.outcome is null then 'wait' else r.outcome end) order by k.job)
      from public.job_known() k left join cron.job j on j.jobname = k.job
      left join lateral (select l.* from public.job_log l where l.job = k.job and l.outcome in ('ok','error') order by l.id desc limit 1) r on true
      left join lateral (select max(l.last_at) as since from public.job_log l where l.job = k.job and l.outcome <> 'missed') s on true
     where to_regprocedure(substring(k.plain from 8)) is not null),
    'mail', jsonb_build_object('checked', (select max(l.last_at) from public.job_log l where l.job = 'mail' and l.outcome = 'ok'),
      'refused', (select coalesce(jsonb_agg(jsonb_build_object('code', q.err, 'n', q.n, 'last', q.z) order by q.z desc), '[]') from
        (select l.err, sum(l.n) as n, max(l.last_at) as z from public.job_log l
          where l.job = 'mail' and l.outcome = 'error' and l.last_at > now() - interval '7 days' group by l.err) q)),
    'log', (select coalesce(jsonb_agg(to_jsonb(q) order by q.id desc), '[]') from
      (select l.id, l.job, l.outcome, l.at, l.last_at, l.runs, l.n, l.err from public.job_log l
        where l.outcome <> 'on' and not (l.job = 'mail' and l.outcome = 'ok' and l.n = 0) order by l.id desc limit 200) q));
end $$;

revoke all on function public.job_known(), public.job_every(text), public.job_due(text, timestamptz), public.job_link(), public.job_watch(text), public.job_mails(),
  public.job_run(text), public.admin_jobs() from public, anon, authenticated;
grant execute on function public.admin_jobs() to authenticated;

select public.job_link();
commit;

-- Check: every row is true. The weekly summary may be missing here, because it is off until it is switched on.
select jobname, command = format('select public.job_run(%L)', jobname) as connected from cron.job where jobname like 'mosdit-%' order by 1;
