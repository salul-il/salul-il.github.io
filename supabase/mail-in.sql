-- An email address for each institution: a forwarded circular or demand becomes a suggested task (M-165).
-- Run once, after schema.sql, activity-log.sql and audit-log.sql; safe to run again. Afterwards run account-data.sql and
-- support.sql again, so that the export of an account and "delete all my data" include the new tables.
-- Adds three tables, functions and one daily job. Changes no existing row, function or permission.
--
-- Running this file opens no address. It works only after two secrets are saved in the vault, once the domain is ready:
--   mosdit_mail_in_address   the address without a code, for example inbox@example.com
--   mosdit_mail_in_secret    a long random value, the same one the mail worker holds (workers/mail-in)
-- Without them the site shows no address, and nothing can be received.
--
-- What is kept: the subject, the sender, and the lines around the dates that were found. Not the text of the message and
-- not the files: those stay in the mailbox of whoever forwarded it. Once a person decides, only a fingerprint is left,
-- so that the same message does not come back. A suggestion nobody looked at is deleted after 30 days.
begin;

create table if not exists public.mail_boxes (
  user_id    uuid not null references auth.users(id) on delete cascade,
  inst       text not null default '' check (inst ~ '^[0-9]{0,9}$'),   -- institution code; '' = not one institution
  code       text not null unique check (code ~ '^[0-9a-f]{20}$'),
  senders    text[] not null default '{}',                             -- full addresses, or @domain for a whole domain
  created_at timestamptz not null default now(),
  primary key (user_id, inst)
);
create table if not exists public.mail_drafts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  inst       text not null default '',
  kind       text not null check (kind in ('doc', 'confirm')),
  mark       text not null check (mark ~ '^[0-9a-f]{64}$'),
  open       boolean not null default true,
  data       jsonb not null default '{}'::jsonb check (pg_column_size(data) < 12000),
  created_at timestamptz not null default now(),
  unique (user_id, inst, mark)
);
create table if not exists public.task_reminders (   -- which reminders were already sent
  user_id uuid not null references auth.users(id) on delete cascade,
  key     text not null,
  due     date not null,
  primary key (user_id, key, due)
);
do $$ declare t text; begin
  foreach t in array array['mail_boxes', 'mail_drafts', 'task_reminders'] loop   -- reached only through the functions below
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

create or replace function public.mail_in_setting(what text) returns text
language sql stable security definer set search_path = '' as $$
  select nullif(btrim(decrypted_secret), '') from vault.decrypted_secrets where name = 'mosdit_mail_in_' || what $$;

create or replace function public.mail_in_user() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_approved() or not public.mfa_ok() then raise exception 'not allowed' using errcode = '42501'; end if;
  return auth.uid();
end $$;

-- Everything the screen needs, for the signed-in user only. An admin does not see the messages of others here.
create or replace function public.mail_in_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := public.mail_in_user();
begin
  return jsonb_build_object(
    'address', case when public.mail_in_setting('secret') is not null then public.mail_in_setting('address') end,
    'boxes', (select coalesce(jsonb_agg(jsonb_build_object('inst', inst, 'code', code, 'senders', senders) order by inst), '[]')
                from public.mail_boxes where user_id = u),
    'drafts', (select coalesce(jsonb_agg(data || jsonb_build_object('id', id, 'inst', inst, 'kind', kind, 'at', created_at) order by created_at desc), '[]')
                 from public.mail_drafts where user_id = u and open));
end $$;

-- open: a new address, or a new code for an existing one (the old code stops at once). close: no more mail to it.
create or replace function public.mail_box_set(box_inst text, act text, box_senders text[] default null) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := public.mail_in_user(); i text := ltrim(coalesce(box_inst, ''), '0'); s text[]; mine text;
begin
  if act in ('open', 'senders') then
    if i <> '' and not public.is_admin() and not exists (select 1 from public.profiles p, jsonb_array_elements(coalesce(p.institutions, '[]')) e
                                where p.id = u and e->>'code' = i) then
      raise exception 'institution not licensed' using errcode = '42501';
    end if;
  end if;
  if act in ('open', 'senders') and (select count(*) from public.audit_log where action = 'mail_' || act and actor = u and at > now() - interval '1 day') >= 50 then
    raise exception 'request limit reached';
  end if;
  if act = 'open' then
    if public.mail_in_setting('address') is null or public.mail_in_setting('secret') is null then raise exception 'mail not active'; end if;
    select lower(email) into mine from public.profiles where id = u;
    insert into public.mail_boxes as b (user_id, inst, code, senders)
    values (u, i, left(encode(sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())), 'hex'), 20), array_remove(array[mine], null))
    on conflict (user_id, inst) do update set code = excluded.code, created_at = now();
  elsif act = 'close' then
    delete from public.mail_boxes where user_id = u and inst = i;
    if not found then return; end if;
  elsif act = 'senders' then
    select coalesce(array_agg(distinct x order by x), '{}') into s
      from (select lower(btrim(v)) x from unnest(coalesce(box_senders, '{}')) v) q where x <> '';
    if cardinality(s) not between 1 and 30 then raise exception 'bad senders'; end if;
    if exists (select 1 from unnest(s) x where char_length(x) > 254 or x !~ '^[a-z0-9._%+''-]*@[a-z0-9-]+(\.[a-z0-9-]+)+$') then
      raise exception 'bad senders';
    end if;
    -- a whole public mail service is everybody
    if s && array['@gmail.com','@googlemail.com','@outlook.com','@hotmail.com','@live.com','@yahoo.com','@walla.co.il','@walla.com','@icloud.com','@co.il','@org.il','@gov.il','@ac.il','@k12.il','@muni.il','@net.il'] then
      raise exception 'sender domain too wide';
    end if;
    update public.mail_boxes set senders = s where user_id = u and inst = i;
    if not found then raise exception 'no such address'; end if;
  else raise exception 'bad action'; end if;
  perform public.audit_write('mail_' || act, u, null, jsonb_strip_nulls(jsonb_build_object('inst', nullif(i, ''))));
end $$;

-- A person decided: the content is removed, the fingerprint stays.
create or replace function public.mail_draft_done(draft uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.mail_drafts set open = false, data = '{}' where id = draft and user_id = public.mail_in_user() and open;
end $$;

-- Called only by the mail worker. msg.from is an address the worker already checked (SPF, DKIM or DMARC), or ''.
-- Answers: ok, dup, unknown (no such code), closed (no license), sender, limit.
create or replace function public.mail_receive(secret text, box_code text, msg jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  want text := public.mail_in_setting('secret'); b public.mail_boxes%rowtype; f text := lower(coalesce(msg->>'from', ''));
  confirm boolean; d jsonb; why text;
begin
  if coalesce(char_length(want), 0) < 32 or sha256(convert_to(coalesce(secret, ''), 'UTF8')) <> sha256(convert_to(want, 'UTF8')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if f !~ '^[^@[:space:]]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' then f := ''; end if;   -- one address only
  if coalesce(msg->>'mark', '') !~ '^[0-9a-f]{64}$' then raise exception 'bad message'; end if;
  select * into b from public.mail_boxes where code = lower(box_code) for update;   -- one message at a time for each address
  if not found then return 'unknown'; end if;
  if not exists (select 1 from public.profiles p where p.id = b.user_id and p.status = 'approved'
                   and (p.role = 'admin' or p.license_until >= public.today_il()
                        and (b.inst = '' or exists (select 1 from jsonb_array_elements(coalesce(p.institutions, '[]')) e where e->>'code' = b.inst)))) then
    return 'closed';
  end if;
  if exists (select 1 from public.mail_drafts where user_id = b.user_id and inst = b.inst and mark = msg->>'mark') then return 'dup'; end if;
  -- Gmail asks the new address to agree before it forwards to it. Shown as a question, never followed by itself.
  confirm := f = 'forwarding-noreply@google.com' and coalesce(msg->>'link', '') ~ '^https://(mail|mail-settings)\.google\.com/';
  if not confirm and (f = any (b.senders) or '@' || split_part(f, '@', 2) = any (b.senders)) is not true or f = '' then why := 'sender';
  elsif (select count(*) from public.mail_drafts where user_id = b.user_id and created_at > now() - interval '1 day') >= 100
     or (select count(*) from public.mail_drafts where user_id = b.user_id and open) >= 200 then why := 'limit';
  end if;
  if why is not null then   -- the user's own journal, without anything from the message; a few lines a day at most
    if (select count(*) from public.activity_log where user_id = b.user_id and source = 'system' and action = 'מייל לא נקלט' and at > now() - interval '1 day') < 10 then
      insert into public.activity_log (user_id, source, action, detail)
      values (b.user_id, 'system', 'מייל לא נקלט', case why when 'sender' then 'השולח לא ברשימת המורשים, או שלא אומת' else 'יותר מדי הודעות' end);
    end if;
    return why;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('d', x->>'d', 'ctx', left(coalesce(x->>'ctx', ''), 200), 'due', x->'due', 'calc', coalesce(x->'calc' = 'true', false))), '[]') into d
    from (select x from jsonb_array_elements(case when jsonb_typeof(msg->'dates') = 'array' then msg->'dates' else '[]' end) x
           where jsonb_typeof(x) = 'object' and x->>'d' ~ '^2[0-9]{3}-[0-9]{2}-[0-9]{2}$' and jsonb_typeof(x->'due') = 'number' limit 8) q;
  insert into public.mail_drafts (user_id, inst, kind, mark, data) values (b.user_id, b.inst, case when confirm then 'confirm' else 'doc' end, msg->>'mark',
    jsonb_strip_nulls(jsonb_build_object('title', left(coalesce(msg->>'title', ''), 200), 'from', left(f, 254), 'origin', nullif(left(coalesce(msg->>'origin', ''), 254), ''),
      'due', case when msg->>'due' ~ '^2[0-9]{3}-[0-9]{2}-[0-9]{2}$' then msg->>'due' end, 'dates', d,
      'files', case when jsonb_typeof(msg->'files') = 'number' then msg->'files' end,
      'link', case when confirm then left(msg->>'link', 1500) end)));
  insert into public.activity_log (user_id, source, action, detail)
  values (b.user_id, 'system', 'נקלט מייל', 'מחכה לאישור במסך קליטת מיילים');
  return 'ok';
end $$;

create or replace function public.mail_in_clean() returns void
language sql security definer set search_path = '' as $$
  update public.mail_drafts set open = false, data = '{}' where open and created_at < now() - interval '30 days';
  delete from public.mail_drafts where not open and created_at < now() - interval '180 days';
  delete from public.task_reminders where due < now() - interval '60 days';
$$;

-- An email before the date of a task, only for tasks where the user chose one (data.remind = days before).
-- It has dates only: the name of a task may hold a person's name.
create or replace function public.send_task_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare p record; api_key text; sender text; site text; d date := public.today_il(); sent integer := 0;
begin
  select decrypted_secret into api_key from vault.decrypted_secrets where name in ('mosdit_brevo_api_key','cnet_brevo_api_key') order by name desc limit 1;
  select decrypted_secret into sender  from vault.decrypted_secrets where name in ('mosdit_notify_sender','cnet_notify_sender') order by name desc limit 1;
  select decrypted_secret into site    from vault.decrypted_secrets where name in ('mosdit_site_url','cnet_site_url') order by name desc limit 1;
  if coalesce(api_key, '') = '' or coalesce(sender, '') = '' or extract(dow from d) = 6 then return 0; end if;
  for p in
    select u.id, u.email, array_agg(i.key order by x.due, i.key) as keys, array_agg(x.due order by x.due, i.key) as dues
      from public.profiles u join public.items i on i.user_id = u.id and i.kind = 'task'
      cross join lateral (select case when i.data->>'due' ~ '^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' and pg_input_is_valid(i.data->>'due', 'date')
                                      then (i.data->>'due')::date end as due,
                                 case when i.data->>'remind' ~ '^[0-9]{1,2}$' then (i.data->>'remind')::integer end as days) x
     where u.status = 'approved' and u.email is not null and (u.role = 'admin' or u.license_until >= d)
       and coalesce(i.data->>'done', '') <> 'true' and x.days > 0 and d between x.due - x.days and x.due
       and not exists (select 1 from public.task_reminders r where r.user_id = u.id and r.key = i.key and r.due = x.due)
     group by u.id, u.email
  loop
    begin
      perform net.http_post(
        url     := 'https://api.brevo.com/v3/smtp/email',
        headers := jsonb_build_object('api-key', api_key, 'Content-Type', 'application/json', 'Accept', 'application/json'),
        body    := jsonb_build_object(
                     'sender',      jsonb_build_object('name', 'מוסדית', 'email', sender),
                     'to',          jsonb_build_array(jsonb_build_object('email', p.email)),
                     'subject',     'תזכורת ממוסדית: ' || case when cardinality(p.keys) = 1 then 'משימה אחת' else cardinality(p.keys) || ' משימות' end || ' לקראת מועד',
                     'htmlContent', '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px"><p>המועדים שביקשת לקבל עליהם תזכורת:</p><ul>'
                       || (select string_agg('<li>' || to_char(x, 'DD/MM/YYYY') || '</li>', '' order by x) from unnest(p.dues) x) || '</ul>'
                       || case when coalesce(site, '') <> '' then '<p><a href="' || public.html_escape(site) || '#dashboard">למשימות שלי במוסדית</a></p>' else '' end || '</div>'));
      insert into public.task_reminders select p.id, k, x from unnest(p.keys, p.dues) as t(k, x) on conflict do nothing;
      sent := sent + 1;
    exception when others then
      raise warning 'Mosdit task reminder failed for %: %', p.id, sqlerrm;
    end;
  end loop;
  return sent;
end $$;

revoke all on function public.mail_in_setting(text), public.mail_in_user(), public.mail_in_list(), public.mail_box_set(text, text, text[]),
  public.mail_draft_done(uuid), public.mail_receive(text, text, jsonb), public.mail_in_clean(), public.send_task_reminders() from public, anon, authenticated;
grant execute on function public.mail_in_list(), public.mail_box_set(text, text, text[]), public.mail_draft_done(uuid) to authenticated;
grant execute on function public.mail_receive(text, text, jsonb) to anon;   -- useless without the secret

select cron.schedule('mosdit-mail-clean', '20 1 * * *', 'select public.mail_in_clean()');
select cron.schedule('mosdit-task-reminders', '40 5 * * *', 'select public.send_task_reminders()');
commit;

-- Check: anon may call only mail_receive.
select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as authenticated
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '^(mail_|send_task)' order by 1;
