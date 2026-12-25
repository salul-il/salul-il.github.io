-- Sign-in log, alerts on suspicious sign-ins, and the list of approved admin devices (version 1.32).
-- Run once, after schema.sql and audit-log.sql.
-- Safe to run again. Run account-data.sql again too, so that an admin's export of an account includes its sign-ins.
--
-- What it does:
--   * Keeps every sign-in for 24 months: Supabase itself keeps them for one day on the free plan.
--     24 months is the minimum in regulation 10(d) of the Israeli data security regulations (2017).
--     To change the period, change signin_keep() below, and the text in privacy.html.
--   * Every 5 minutes marks sign-ins from a new browser or network, a password that was right without the second
--     step, and repeated wrong app codes, and emails the user. For an admin's account all the admins get the email.
--   * Remembers which browsers the admins approved, and alerts on an admin sign-in from any other browser.
-- What it does NOT do: it never blocks a sign-in, so nobody can be locked out by it.
-- Attempts with a wrong password are not included. "Network" is the first half of
-- the address (no city, because that would mean sending users' addresses to another company).
--
-- Only an admin with two-factor reads any of this, and only through the functions below.
-- To undo everything: drop the five signin_log_* triggers and run select cron.unschedule('mosdit-signins').
begin;

do $$ begin
  if exists (select 1 from vault.secrets where name ~ '_(brevo_api_key|notify_sender|site_url)$' and name !~ '^mosdit_') then
    raise exception 'The email secrets have an old name: rename them to mosdit_* first';
  end if;
end $$;

-------------------------------------------------------------------------------
-- 1. The tables. The site has no permission on them at all.
-------------------------------------------------------------------------------
create table if not exists public.signin_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  user_id    uuid not null,            -- no foreign key: the log outlives a deleted account, without its email
  kind       text not null check (kind in ('signin','password','factor_on','factor_off','codes')),
  session_id uuid,
  aal        text,                     -- aal2 = the second step was completed
  needs2     boolean not null default false,   -- two-factor was on for this account at the time
  method     text,
  ip         inet,
  agent      text,
  hits       integer,                  -- how many wrong codes
  device_id  uuid,                     -- admins only: the browser, see admin_devices
  flags      text[] not null default '{}',
  checked_at timestamptz,
  mailed_at  timestamptz
);
create unique index if not exists signin_log_session on public.signin_log (session_id) where kind = 'signin';
create index if not exists signin_log_user on public.signin_log (user_id, at);
create index if not exists signin_log_at   on public.signin_log (at);
create index if not exists signin_log_todo on public.signin_log (id) where checked_at is null;
alter table public.signin_log enable row level security;
alter table public.signin_log force row level security;
revoke all on public.signin_log from public, anon, authenticated, service_role;

create table if not exists public.admin_devices (
  id          uuid primary key default gen_random_uuid(),
  key_hash    text not null unique,    -- the random key itself is only in the browser
  agent       text,
  name        text not null default '',
  created_at  timestamptz not null default now(),
  last_at     timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid
);
alter table public.admin_devices enable row level security;
alter table public.admin_devices force row level security;
revoke all on public.admin_devices from public, anon, authenticated, service_role;

create or replace function public.signin_keep() returns interval
language sql immutable set search_path = '' as $$ select interval '24 months' $$;

-- What happened cannot be rewritten, and a row cannot be deleted before its time.
create or replace function public.signin_locked() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and old.at < now() - public.signin_keep() then return old; end if;
  if tg_op = 'UPDATE' and (new.id, new.at, new.user_id, new.kind) = (old.id, old.at, old.user_id, old.kind)
     and new.session_id is not distinct from old.session_id
     and (old.ip is null or new.ip = old.ip) and (old.agent is null or new.agent = old.agent) then return new; end if;
  raise exception 'signin_log rows cannot be changed or deleted' using errcode = '42501';
end $$;
drop trigger if exists signin_locked_rows on public.signin_log;
create trigger signin_locked_rows before update or delete on public.signin_log
  for each row execute function public.signin_locked();
drop trigger if exists signin_locked_truncate on public.signin_log;
create trigger signin_locked_truncate before truncate on public.signin_log
  for each statement execute function public.signin_locked();

-------------------------------------------------------------------------------
-- 2. Writing. These run inside the sign-in itself, so an error or a wait here must never stop it.
-------------------------------------------------------------------------------
create or replace function public.signin_from_session() returns trigger
language plpgsql security definer set search_path = '' set lock_timeout = '1s' as $$
begin
  begin
    if tg_op = 'INSERT' then
      insert into public.signin_log (user_id, kind, session_id, aal, needs2, ip, agent)
      values (new.user_id, 'signin', new.id, new.aal::text,
              exists (select 1 from auth.mfa_factors f where f.user_id = new.user_id and f.status = 'verified'),
              new.ip, left(new.user_agent, 400));
    else
      -- the second step may come after the check: then the sign-in is checked again, now as a completed one
      update public.signin_log set checked_at = case when aal is distinct from new.aal::text then null else checked_at end, aal = new.aal::text, ip = coalesce(ip, new.ip), agent = coalesce(agent, left(new.user_agent, 400))
       where session_id = new.id and kind = 'signin';
    end if;
  exception when others then raise warning 'Mosdit sign-in log failed: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists signin_log_new on auth.sessions;
create trigger signin_log_new after insert on auth.sessions
  for each row execute function public.signin_from_session();
drop trigger if exists signin_log_step2 on auth.sessions;
create trigger signin_log_step2 after update on auth.sessions
  for each row when (old.aal is distinct from new.aal or (old.ip is null and new.ip is not null))
  execute function public.signin_from_session();

create or replace function public.signin_from_account() returns trigger
language plpgsql security definer set search_path = '' set lock_timeout = '1s' as $$
begin
  begin
    if tg_table_name = 'users' then
      insert into public.signin_log (user_id, kind, checked_at) values (new.id, 'password', now());
    elsif tg_op = 'DELETE' then
      insert into public.signin_log (user_id, kind, checked_at)
        select u.id, 'factor_off', now() from auth.users u where u.id = old.user_id;   -- nothing when the whole account is deleted
    else
      insert into public.signin_log (user_id, kind, checked_at) values (new.user_id, 'factor_on', now());
    end if;
  exception when others then raise warning 'Mosdit sign-in log failed: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists signin_log_password on auth.users;
create trigger signin_log_password after update on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password)
  execute function public.signin_from_account();
drop trigger if exists signin_log_factor on auth.mfa_factors;
create trigger signin_log_factor after update on auth.mfa_factors
  for each row when (new.status = 'verified' and old.status is distinct from new.status)
  execute function public.signin_from_account();
drop trigger if exists signin_log_factor_off on auth.mfa_factors;
create trigger signin_log_factor_off after delete on auth.mfa_factors
  for each row when (old.status = 'verified')
  execute function public.signin_from_account();

-- The sessions that are open now are the starting point: known, and not a reason for an alert.
insert into public.signin_log (at, user_id, kind, session_id, aal, ip, agent, checked_at)
select s.created_at, s.user_id, 'signin', s.id, s.aal::text, s.ip, left(s.user_agent, 400), now()
  from auth.sessions s
 where not exists (select 1 from public.signin_log l where l.session_id = s.id and l.kind = 'signin')
   and s.created_at > now() - public.signin_keep()
 order by s.created_at;

-------------------------------------------------------------------------------
-- 3. The check, every 5 minutes
-------------------------------------------------------------------------------
-- "Chrome · Windows": without version numbers, so an update of the browser is not a new device.
create or replace function public.signin_agent(a text) returns text
language sql immutable set search_path = '' as $$
  select case when a ~ 'Edg(e|A|iOS)?/' then 'Edge' when a ~ 'OPR/' then 'Opera' when a ~ 'SamsungBrowser' then 'Samsung Internet'
              when a ~ '(Firefox|FxiOS)/' then 'Firefox' when a ~ '(Chrome|CriOS)/' then 'Chrome'
              when a ~ 'Safari/' then 'Safari' else 'דפדפן לא מזוהה' end || ' · ' ||
         case when a ~ '(iPhone|iPad)' then 'iPhone / iPad' when a ~ 'Android' then 'Android' when a ~ 'Windows' then 'Windows'
              when a ~ 'Mac OS' then 'Mac' when a ~ 'CrOS' then 'ChromeOS' when a ~ 'Linux' then 'Linux' else 'מכשיר לא מזוהה' end;
$$;
create or replace function public.signin_net(a inet) returns cidr
language sql immutable set search_path = '' as $$
  select network(set_masklen(a, case family(a) when 4 then 16 else 32 end));
$$;

-- One email through Brevo, with the same secrets as the other emails. False = not sent.
create or replace function public.signin_mail(recipients jsonb, subject text, lines text[]) returns boolean
language plpgsql security definer set search_path = '' as $$
declare api_key text; sender text; site text; html text;
begin
  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'mosdit_brevo_api_key';
  select decrypted_secret into sender  from vault.decrypted_secrets where name = 'mosdit_notify_sender';
  select decrypted_secret into site    from vault.decrypted_secrets where name = 'mosdit_site_url';
  if coalesce(api_key, '') = '' or coalesce(sender, '') = '' or recipients is null then return false; end if;
  select '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px"><h2 style="color:#0e1726">' || public.html_escape(subject) || '</h2>'
      || string_agg('<p>' || public.html_escape(l) || '</p>', '' order by n)
      || case when coalesce(site, '') <> '' then
           '<p><a href="' || public.html_escape(site) || '#account" style="background:#0f766e;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">לעמוד חשבון ואבטחה</a></p>'
         else '' end || '</div>'
    into html from unnest(lines) with ordinality x(l, n) where l is not null;
  perform net.http_post(
    url     := 'https://api.brevo.com/v3/smtp/email',
    headers := jsonb_build_object('api-key', api_key, 'Content-Type', 'application/json', 'Accept', 'application/json'),
    body    := jsonb_build_object('sender', jsonb_build_object('name', 'מוסדית', 'email', sender),
                                  'to', recipients, 'subject', subject, 'htmlContent', html));
  return true;
exception when others then
  raise warning 'Mosdit sign-in email failed: %', sqlerrm;
  return false;
end $$;

create or replace function public.signin_admins() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_agg(jsonb_build_object('email', email)) from public.profiles
   where role = 'admin' and status = 'approved' and email is not null;
$$;

create or replace function public.signin_alert(entry bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.signin_log%rowtype; p public.profiles%rowtype; adm boolean;
begin
  select * into e from public.signin_log where id = entry;
  select * into p from public.profiles where id = e.user_id;
  if p.status is distinct from 'approved' or p.email is null then return; end if;   -- such an account reaches no data
  adm := p.role = 'admin';
  -- the same thing again within a day: one email is enough
  if exists (select 1 from public.signin_log l where l.user_id = e.user_id and l.id <> e.id and l.mailed_at > now() - interval '1 day'
               and l.kind = e.kind and l.flags = e.flags and public.signin_agent(l.agent) is not distinct from public.signin_agent(e.agent)
               and public.signin_net(l.ip) is not distinct from public.signin_net(e.ip)) then return; end if;
  -- a brake for each regular user, and for all of them together; an admin's account is always reported
  if not adm and (select count(*) from public.signin_log where user_id = e.user_id and mailed_at > now() - interval '1 hour') >= 5 then return; end if;
  if not adm and (select count(*) from public.signin_log where mailed_at > now() - interval '1 hour') >= 30 then return; end if;
  if public.signin_mail(
       case when adm then public.signin_admins() else jsonb_build_array(jsonb_build_object('email', p.email)) end,
       case when adm then 'כניסה חריגה לחשבון מנהל במוסדית' else 'כניסה חריגה לחשבון שלך במוסדית' end,
       array[
         'חשבון: ' || p.email,
         'מועד: ' || to_char(e.at at time zone 'Asia/Jerusalem', 'DD/MM/YYYY HH24:MI'),
         case when e.agent is not null then 'דפדפן ומכשיר: ' || public.signin_agent(e.agent) end,
         case when 'codes'         = any(e.flags) then 'הוקלדו שוב ושוב קודים שגויים באימות הדו-שלבי. מי שהגיע לשלב הזה כבר עבר את השלב הראשון, למשל הסיסמה.' end,
         case when 'password_only' = any(e.flags) then 'השלב הראשון, למשל הסיסמה, עבר, אבל קוד האימות לא הוקלד. לנתונים לא הייתה גישה.' end,
         case when 'device'        = any(e.flags) then 'לא הייתה כניסה קודמת לחשבון מדפדפן וממכשיר כאלה.' end,
         case when 'network'       = any(e.flags) then 'הכניסה הייתה מרשת אינטרנט חדשה.' end,
         case when 'unapproved'    = any(e.flags) then 'המכשיר לא נמצא ברשימת המכשירים המאושרים של המנהלים.' end,
         'אם זו כניסה מוכרת, אין צורך לעשות דבר.',
         'אם לא: היכנסו למוסדית, החליפו סיסמה ולחצו על „ניתוק מכל המכשירים” בעמוד „חשבון ואבטחה”.'
           || case when adm then '' else ' אחר כך פנו למנהל המערכת.' end]) then
    update public.signin_log set mailed_at = now() where id = entry;
  end if;
end $$;

create or replace function public.check_signins() returns integer
language plpgsql security definer set search_path = '' as $$
declare e public.signin_log%rowtype; c record; adm boolean; listed boolean; approved boolean; passed boolean; fresh boolean; f text[]; n integer := 0; i bigint;
begin
  delete from public.signin_log where at < now() - public.signin_keep();
  delete from public.admin_devices where approved_at is null and last_at < now() - interval '30 days';

  -- A sign-in the triggers missed is added here, as long as its session still exists.
  insert into public.signin_log (at, user_id, kind, session_id, aal, needs2, ip, agent)
  select s.created_at, s.user_id, 'signin', s.id, s.aal::text,
         exists (select 1 from auth.mfa_factors m where m.user_id = s.user_id and m.status = 'verified'), s.ip, left(s.user_agent, 400)
    from auth.sessions s
   where s.created_at > now() - public.signin_keep()
     and not exists (select 1 from public.signin_log l where l.session_id = s.id and l.kind = 'signin');
  update public.signin_log l set aal = s.aal::text, checked_at = null from auth.sessions s
   where l.kind = 'signin' and s.id = l.session_id and l.aal is distinct from s.aal::text;
  update public.signin_log l
     set method = (select string_agg(distinct m.authentication_method, ',') from auth.mfa_amr_claims m
                    where m.session_id = l.session_id and m.authentication_method <> 'totp')
   where l.checked_at is null and l.kind = 'signin' and l.method is null;

  listed := exists (select 1 from public.admin_devices where approved_at is not null);
  for e in select * from public.signin_log where checked_at is null and kind = 'signin' order by id limit 500 loop
    begin
      adm      := exists (select 1 from public.profiles where id = e.user_id and role = 'admin');
      passed   := e.aal = 'aal2' or not e.needs2;
      approved := exists (select 1 from public.admin_devices where id = e.device_id and approved_at is not null);
      -- up to 10 minutes for the second step, and for an admin's browser to identify itself
      continue when e.at > now() - interval '10 minutes' and (not passed or (adm and listed and e.device_id is null));

      -- Compared with earlier sign-ins that were completed, so a failed attempt does not become "known".
      fresh := not exists (select 1 from public.signin_log l where l.user_id = e.user_id and l.kind = 'signin' and l.id < e.id
                              and (l.aal = 'aal2' or not l.needs2));
      f := '{}';
      if adm or not fresh then   -- a user's very first sign-in has nothing to be compared with
        if not exists (select 1 from public.signin_log l where l.user_id = e.user_id and l.kind = 'signin' and l.id < e.id
                          and (l.aal = 'aal2' or not l.needs2)
                          and public.signin_agent(l.agent) is not distinct from public.signin_agent(e.agent)) then f := f || 'device'::text; end if;
        if e.ip is not null and not exists (select 1 from public.signin_log l where l.user_id = e.user_id and l.kind = 'signin' and l.id < e.id
                          and (l.aal = 'aal2' or not l.needs2)
                          and public.signin_net(l.ip) = public.signin_net(e.ip)) then f := f || 'network'::text; end if;
      end if;
      if not passed and f <> '{}' then f := f || 'password_only'::text; end if;
      if adm and listed and passed and not approved then f := f || 'unapproved'::text; end if;
      update public.signin_log set flags = f, checked_at = now() where id = e.id;
      -- A new network alone is common (mobile, travel): a regular user sees no email for it, nor does an approved admin browser.
      if not approved and (f && array['device','password_only','unapproved'] or (adm and f <> '{}')) then
        perform public.signin_alert(e.id);
      end if;
      n := n + 1;
    exception when others then
      raise warning 'Mosdit sign-in check failed for %: %', e.id, sqlerrm;
      update public.signin_log set checked_at = now() where id = e.id;
    end;
  end loop;

  -- Wrong app codes: a code that is typed opens a challenge, and only the right code closes it. With two devices the site
  -- tries the code on each of them, so the count is per device, without challenges followed at once by a success.
  for c in
    select user_id, max(k) as k, max(ip) as ip from (
      select m.user_id, count(*)::integer as k, max(h.ip_address) as ip
        from auth.mfa_challenges h join auth.mfa_factors m on m.id = h.factor_id and m.status = 'verified'
       where h.verified_at is null and h.created_at between now() - interval '15 minutes' and now() - interval '15 seconds'
         and not exists (select 1 from auth.mfa_challenges h2 join auth.mfa_factors m2 on m2.id = h2.factor_id
                          where m2.user_id = m.user_id and h2.verified_at is not null
                            and h2.created_at between h.created_at and h.created_at + interval '15 seconds')
       group by m.user_id, m.id) x
     group by user_id having max(k) >= 5
  loop
    continue when exists (select 1 from public.signin_log l where l.user_id = c.user_id and l.kind = 'codes' and l.at > now() - interval '1 hour');
    insert into public.signin_log (user_id, kind, ip, hits, flags, checked_at) values (c.user_id, 'codes', c.ip, c.k, '{codes}', now()) returning id into i;
    perform public.signin_alert(i);
  end loop;
  return n;
end $$;

select cron.schedule('mosdit-signins', '*/5 * * * *', 'select public.check_signins()');

-------------------------------------------------------------------------------
-- 4. For the admin's screen (refused unless public.is_admin())
-------------------------------------------------------------------------------
create or replace function public.admin_list_signins(before_id bigint default null, only_flagged boolean default false)
returns table (id bigint, at timestamptz, user_id uuid, email text, is_admin_account boolean, kind text, passed boolean, method text,
               agent text, ip text, hits integer, device text, flags text[], mailed boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  return query
    select l.id, l.at, l.user_id, p.email, coalesce(p.role = 'admin', false), l.kind, (l.aal = 'aal2' or not l.needs2), l.method,
           case when l.agent is not null then public.signin_agent(l.agent) end, host(l.ip), l.hits,
           (select d.name from public.admin_devices d where d.id = l.device_id and d.approved_at is not null), l.flags, l.mailed_at is not null
      from public.signin_log l left join public.profiles p on p.id = l.user_id
     where (before_id is null or l.id < before_id) and (not only_flagged or l.flags <> '{}')
     order by l.id desc limit 200;
end $$;

create or replace function public.admin_device_hash(device_key text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if coalesce(device_key, '') !~ '^[0-9a-f]{64}$' then raise exception 'bad device key'; end if;
  return encode(sha256(convert_to(device_key, 'UTF8')), 'hex');
end $$;

-- Called by the site after every admin sign-in. It only records which browser this is.
create or replace function public.admin_device_checkin(device_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare h text; sid uuid := nullif(auth.jwt()->>'session_id', '')::uuid; d uuid;
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  h := public.admin_device_hash(device_key);
  insert into public.admin_devices as x (key_hash, agent)
  values (h, (select left(s.user_agent, 400) from auth.sessions s where s.id = sid))
  on conflict (key_hash) do update set last_at = now(), agent = coalesce(excluded.agent, x.agent)
  returning x.id into d;
  update public.signin_log set device_id = d where session_id = sid and kind = 'signin' and user_id = auth.uid() and device_id is distinct from d;
end $$;

create or replace function public.admin_list_devices(device_key text) returns table (id uuid, name text, agent text, created_at timestamptz,
  last_at timestamptz, approved_at timestamptz, mine boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare h text;
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  h := public.admin_device_hash(device_key);
  return query select d.id, d.name, public.signin_agent(d.agent), d.created_at, d.last_at, d.approved_at, d.key_hash = h
                 from public.admin_devices d order by (d.key_hash = h) desc, d.approved_at desc nulls last, d.last_at desc limit 100;
end $$;

-- Approve or remove a browser. Only from a browser that is already approved; the very first one approves itself.
-- An approved browser causes no alerts, so every change is written to audit_log and emailed to all the admins.
create or replace function public.admin_set_device(device_key text, target uuid, approve boolean, device_name text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare h text; d public.admin_devices%rowtype; nm text := left(btrim(coalesce(device_name, '')), 40);
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  h := public.admin_device_hash(device_key);
  lock table public.admin_devices in share row exclusive mode;   -- two "first" approvals at once
  select * into d from public.admin_devices where id = target;
  if not found then raise exception 'no such device'; end if;
  if not exists (select 1 from public.admin_devices where key_hash = h and approved_at is not null)
     and not (approve and d.key_hash = h and not exists (select 1 from public.admin_devices where approved_at is not null)) then
    raise exception 'only an approved device can do this' using errcode = '42501';
  end if;
  if approve then
    if char_length(nm) < 2 then raise exception 'missing device name'; end if;
    update public.admin_devices set name = nm, approved_at = coalesce(approved_at, now()), approved_by = coalesce(approved_by, auth.uid()) where id = target;
  else
    if d.approved_at is not null and (select count(*) from public.admin_devices where approved_at is not null) = 1 then
      raise exception 'the last approved device cannot be removed';
    end if;
    nm := coalesce(nullif(d.name, ''), public.signin_agent(d.agent));
    delete from public.admin_devices where id = target;
  end if;
  perform public.audit_write(case when approve then 'device_approve' else 'device_remove' end, auth.uid(), null, jsonb_build_object('device', nm));
  perform public.signin_mail(public.signin_admins(),
    case when approve then 'מכשיר נוסף לרשימת המכשירים המאושרים של מנהלי מוסדית' else 'מכשיר הוסר מהרשימה של מנהלי מוסדית' end,
    array['מכשיר: ' || nm, 'בוצע מהחשבון: ' || (select email from public.profiles where id = auth.uid()),
          'מועד: ' || to_char(now() at time zone 'Asia/Jerusalem', 'DD/MM/YYYY HH24:MI'),
          'אם זו לא פעולה שלכם: היכנסו למוסדית, החליפו סיסמה ולחצו על „ניתוק מכל המכשירים”.']);
end $$;

do $$ declare f text; begin
  foreach f in array array['signin_keep()','signin_locked()','signin_from_session()','signin_from_account()','signin_agent(text)','signin_net(inet)',
    'signin_mail(jsonb,text,text[])','signin_admins()','signin_alert(bigint)','check_signins()','admin_device_hash(text)',
    'admin_list_signins(bigint,boolean)','admin_device_checkin(text)','admin_list_devices(text)','admin_set_device(text,uuid,boolean,text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
end $$;
grant execute on function public.admin_list_signins(bigint, boolean)          to authenticated;
grant execute on function public.admin_device_checkin(text)                   to authenticated;
grant execute on function public.admin_list_devices(text)                     to authenticated;
grant execute on function public.admin_set_device(text, uuid, boolean, text)  to authenticated;

commit;

-- Check: five triggers on the sign-in tables, one job, and nobody from the site may read the tables (no rows with 'grant').
select 'trigger' as kind, c.relname || ': ' || t.tgname as name from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname like 'signin\_log%'
union all select 'job', jobname || ' ' || schedule from cron.job where jobname = 'mosdit-signins'
union all select 'grant', grantee || ' ' || table_name from information_schema.role_table_grants
 where table_schema = 'public' and table_name in ('signin_log','admin_devices') and grantee in ('anon','authenticated','service_role') order by 1, 2;
