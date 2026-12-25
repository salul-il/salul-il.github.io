-- A weekly email summary of the user's own tasks: overdue, due this week, and without a date (M-012).
-- Run after schema.sql and docs-vault.sql; safe to run again. Changes no existing row, function or permission.
--
-- RUNNING THIS FILE SENDS NOTHING AND SCHEDULES NOTHING. Two things are needed before anyone receives a mail:
--   1. The admin turns it on, here in the SQL Editor:   select public.weekly_mail_switch(true);
--      (and off again:                                  select public.weekly_mail_switch(false); )
--      Until then the site does not show the choice at all.
--   2. The user ticks it in the account screen. Nobody is ticked in advance.
--
-- The mail has numbers, dates and kinds of bodies only (who holds a task up, from the fixed list in assets/tasks.js):
-- the name of a task, or of the person responsible, may be a person's name and is never written in it.
begin;

alter table public.profiles add column if not exists weekly_mail_on date;   -- the last day it was sent, or found empty

create or replace function public.weekly_mail_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select public.is_approved()) and exists (select 1 from cron.job where jobname = 'mosdit-weekly-mail') $$;

-- The kind of body that holds a task up. The codes and names are those of WAIT in assets/tasks.js. An unknown code gets the general name.
create or replace function public.task_holder(code text) returns text
language sql immutable set search_path = '' as $$
  select coalesce('{"edu":"משרד החינוך","gov":"משרד או רשות אחרת","muni":"הרשות המקומית","cpa":"רואה החשבון","pay":"חשבות השכר","law":"עורך הדין","owner":"הבעלות","team":"צוות המוסד","supplier":"ספק"}'::jsonb->>code, 'גורם אחר') $$;

create or replace function public.send_weekly_mail() returns integer
language plpgsql security definer set search_path = '' as $$
declare p record; api_key text; sender text; site text; d date := public.today_il(); sent integer := 0;
begin
  if extract(dow from d) <> 0 then return 0; end if;   -- Sunday, the first working day
  select decrypted_secret into api_key from vault.decrypted_secrets where name in ('mosdit_brevo_api_key','cnet_brevo_api_key') order by name desc limit 1;
  select decrypted_secret into sender  from vault.decrypted_secrets where name in ('mosdit_notify_sender','cnet_notify_sender') order by name desc limit 1;
  select decrypted_secret into site    from vault.decrypted_secrets where name in ('mosdit_site_url','cnet_site_url') order by name desc limit 1;
  if coalesce(api_key, '') = '' or coalesce(sender, '') = '' then return 0; end if;
  for p in
    select u.id, a.email, count(*) as open_n,   -- the address of the account today, not the one it was opened with
           count(*) filter (where x.due < d) as late,
           count(*) filter (where x.due < d - 14) as stuck,       -- more than two weeks late
           count(*) filter (where x.due is null) as undated,
           min(x.due) filter (where x.due < d) as oldest,
           count(*) filter (where x.due between d and d + 6) as soon,
           count(*) filter (where i.data->>'st' = 'wait') as held,
           array_agg(distinct x.due order by x.due) filter (where x.due between d and d + 6) as week
      from public.profiles u join auth.users a on a.id = u.id
      join public.items i on i.user_id = u.id and i.kind = 'task' and coalesce(i.data->>'done', '') <> 'true'
      cross join lateral (select case when i.data->>'due' ~ '^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' and pg_input_is_valid(i.data->>'due', 'date')
                                      then (i.data->>'due')::date end as due) x
     where u.status = 'approved' and a.email is not null and a.email_confirmed_at is not null and (u.role = 'admin' or u.license_until >= d)
       and a.raw_user_meta_data->>'weekly_mail' = 'true' and u.weekly_mail_on is distinct from d
     group by u.id, a.email
  loop
    begin
      perform net.http_post(
        url     := 'https://api.brevo.com/v3/smtp/email',
        headers := jsonb_build_object('api-key', api_key, 'Content-Type', 'application/json', 'Accept', 'application/json'),
        body    := jsonb_build_object(
                     'sender',      jsonb_build_object('name', 'מוסדית', 'email', sender),
                     'to',          jsonb_build_array(jsonb_build_object('email', p.email)),
                     'subject',     'הסיכום השבועי ממוסדית: ' || p.late || ' באיחור, ' || p.soon || ' השבוע',
                     'htmlContent', '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px"><h2 style="color:#0e1726">המשימות שלך, ' || to_char(d, 'DD/MM/YYYY') || '</h2><ul>'
                       || '<li>פתוחות: ' || p.open_n || '</li>'
                       || '<li>באיחור: ' || p.late || case when p.late > 0 then ' (הישנה ביותר מ-' || to_char(p.oldest, 'DD/MM/YYYY') || ')' else '' end || '</li>'
                       || case when p.stuck > 0 then '<li>תקועות, באיחור של יותר משבועיים: ' || p.stuck || '</li>' else '' end
                       || case when p.held > 0 then '<li>מחכות לגורם אחר: ' || p.held || ' (' || (
                            select string_agg(h.who || ' ' || h.n, ', ' order by h.n desc, h.who) from (
                              select public.task_holder(t.data->>'wait') as who, count(*) as n from public.items t
                               where t.user_id = p.id and t.kind = 'task' and coalesce(t.data->>'done', '') <> 'true' and t.data->>'st' = 'wait'
                               group by 1) h) || ')</li>' else '' end
                       || '<li>המועדים השבוע: ' || coalesce((select string_agg(to_char(w, 'DD/MM'), ', ' order by w) from unnest(p.week) w), 'אין') || '</li>'
                       || '<li>בלי תאריך: ' || p.undated || '</li></ul>'
                       || case when coalesce(site, '') <> '' then '<p><a href="' || public.html_escape(site) || '#dashboard">למשימות שלי במוסדית</a></p>' else '' end
                       || '<p style="color:#666;font-size:13px">מבטלים את הסיכום במסך ״חשבון ואבטחה״.</p></div>'));
      update public.profiles set weekly_mail_on = d where id = p.id;
      sent := sent + 1;
    exception when others then
      raise warning 'Mosdit weekly summary failed for %: %', p.id, sqlerrm;
    end;
  end loop;
  return sent;
end $$;

-- The only switch. Not open to the site, not even to an admin there: it is run in the SQL Editor.
create or replace function public.weekly_mail_switch(turn_on boolean) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if turn_on then
    perform cron.schedule('mosdit-weekly-mail', '50 5 * * 0', 'select public.send_weekly_mail()');
    return 'on';
  end if;
  if exists (select 1 from cron.job where jobname = 'mosdit-weekly-mail') then perform cron.unschedule('mosdit-weekly-mail'); end if;
  return 'off';
end $$;

revoke all on function public.task_holder(text), public.weekly_mail_active(), public.send_weekly_mail(), public.weekly_mail_switch(boolean) from public, anon, authenticated;
grant execute on function public.weekly_mail_active() to authenticated;
commit;
