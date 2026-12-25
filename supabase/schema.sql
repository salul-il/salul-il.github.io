-- מוסדית database schema. Run in Supabase: SQL Editor > New query > paste everything > Run.
-- Safe to run again after changes.
--
-- Rules enforced here, on the server:
--   * New accounts start as 'pending'. Only an approved account can read or write data.
--   * Every approved user reaches only their own rows, and only while their license is valid.
--   * A license also sets which modules a user can save in, and for which institutions.
--   * The admin (you) can see every user's data and approve or block accounts,
--     but only after signing in with two-factor (authenticator app).
--   * Two-factor is mandatory for admins: without it they reach no data at all, not even their own.
--   * Users who turned on two-factor reach their data only after the second step.

-- The email secrets are named mosdit_*. If this project has another name for them, stop here:
-- otherwise the emails would stop without a warning.
do $$ begin
  if exists (select 1 from vault.secrets where name ~ '_(brevo_api_key|notify_sender|site_url)$' and name !~ '^mosdit_') then
    raise exception 'The email secrets have an old name: rename them to mosdit_* first';
  end if;
end $$;

-- New tables start with no permissions for site users; each table below grants only what it needs.
alter default privileges in schema public revoke all on tables from anon, authenticated;

-------------------------------------------------------------------------------
-- 1. Profiles: one per account, holds the approval status and the role
-------------------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  email        text,
  full_name    text not null default '',
  request_note text not null default '',
  org_name     text not null default '',
  org_role     text not null default '',
  phone        text not null default '',
  status       text not null default 'pending' check (status in ('pending','approved','blocked')),
  role         text not null default 'user'    check (role in ('user','admin')),
  created_at   timestamptz not null default now(),
  approved_at  timestamptz,
  approved_by  uuid,
  notified_at  timestamptz,
  notify_requests boolean not null default true   -- not used yet: every admin gets the "new join request" email
);
alter table public.profiles add column if not exists notified_at timestamptz;
alter table public.profiles add column if not exists notify_requests boolean not null default true;
alter table public.profiles add column if not exists org_name text not null default '';
alter table public.profiles add column if not exists org_role text not null default '';
alter table public.profiles add column if not exists phone    text not null default '';

-- License: valid until a date, for chosen modules and institutions. Admins do not need one.
-- The first time these columns are added, users who were already approved get a year and all modules.
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles' and column_name = 'modules') then
    alter table public.profiles add column license_until date;
    alter table public.profiles add column modules text[] not null default '{}';
    update public.profiles
       set license_until = ((now() at time zone 'Asia/Jerusalem')::date + 365),
           modules       = array['budget','mitar','staff','salary','strength','vat','loan','dates','custom']
     where status = 'approved' and role <> 'admin';
  end if;
end $$;
-- institutions: [{amuta, amuta_name, code, name}]; code has no leading zeros
alter table public.profiles add column if not exists institutions jsonb not null default '[]'::jsonb;
alter table public.profiles add column if not exists max_institutions integer not null default 0
  check (max_institutions between 0 and 200);
-- the license_until value for which each reminder was already sent
alter table public.profiles add column if not exists lic_notice_30 date;
alter table public.profiles add column if not exists lic_notice_7  date;
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;   -- nobody can change a profile from the site

-- Create a pending profile automatically for every new account (password, email code or Google).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, request_note, org_name, org_role, phone)
  values (
    new.id,
    new.email,
    left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''), 100),
    left(coalesce(new.raw_user_meta_data->>'request_note', ''), 500),
    left(coalesce(new.raw_user_meta_data->>'org_name', ''), 120),
    left(coalesce(new.raw_user_meta_data->>'org_role', ''), 80),
    left(regexp_replace(coalesce(new.raw_user_meta_data->>'phone', ''), '[^0-9+]', '', 'g'), 16)
  )
  on conflict (id) do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Accounts that existed before this script get a pending profile too.
insert into public.profiles (id, email)
select id, email from auth.users on conflict (id) do nothing;

-------------------------------------------------------------------------------
-- 2. Helper checks used by the rules below
-------------------------------------------------------------------------------
create or replace function public.today_il() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Jerusalem')::date $$;

-- Approved, and the license has not expired. Admins have no expiry, but must be signed in with
-- two-factor (aal2): an admin who has not turned it on yet reaches only their own profile row,
-- which is what the site needs in order to send them to the set-up screen.
create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and status = 'approved'
                    and case when role = 'admin' then coalesce(auth.jwt()->>'aal', '') = 'aal2'
                             else license_until >= public.today_il() end);
$$;

-- Admin powers need: role admin + approved + signed in with two-factor (aal2).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal', '') = 'aal2'
     and exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'approved');
$$;

revoke all on function public.is_approved() from public, anon;
revoke all on function public.is_admin()    from public, anon;
grant execute on function public.is_approved() to authenticated;
grant execute on function public.is_admin()    to authenticated;

drop policy if exists "profiles: read own or admin" on public.profiles;
create policy "profiles: read own or admin" on public.profiles for select to authenticated
  using ((select auth.uid()) = id or (select public.is_admin()));

-- Anyone who turned on two-factor reaches data only after the second step.
-- (A security-definer helper reads auth.mfa_factors: signed-in users may not read it directly.)
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal', '') = 'aal2'
      or not exists (select 1 from auth.mfa_factors
                      where user_id = auth.uid() and status = 'verified');
$$;
revoke all on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated;

-- A valid license: the user's own, or that of an institution or owner where they work now (orgs.sql, if installed).
-- Opens only what belongs to the user alone and to no module: tasks, messages to the admin, the user's own journal and
-- the exposed explanations. Calculations, topics and documents need the personal license, is_approved().
create or replace function public.has_access() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.is_approved() then return true; end if;
  -- an admin never enters this way: without two-factor they reach only their own profile row
  if to_regprocedure('public.org_access()') is null
     or not exists (select 1 from public.profiles where id = auth.uid() and status = 'approved' and role <> 'admin') then
    return false;
  end if;
  return exists (select 1 from public.org_access());
end $$;
revoke all on function public.has_access() from public, anon;
grant execute on function public.has_access() to authenticated;

drop policy if exists "profiles: require 2FA when enabled" on public.profiles;
create policy "profiles: require 2FA when enabled" on public.profiles as restrictive for select to authenticated
  using ((select public.mfa_ok()));

-------------------------------------------------------------------------------
-- 3. Items: the calculations and custom topics
-------------------------------------------------------------------------------
create table if not exists public.items (
  user_id    uuid   not null default auth.uid() references auth.users(id) on delete cascade,
  key        text   not null check (char_length(key) between 1 and 80),
  kind       text   not null check (kind in ('calc','topic','task','docs')),
  data       jsonb  not null default '{}'::jsonb check (pg_column_size(data) < 20000),
  ts         bigint not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.items enable row level security;
alter table public.items force row level security;
revoke all on public.items from anon, authenticated;   -- also drops TRUNCATE, TRIGGER, REFERENCES
grant select, insert, update, delete on public.items to authenticated;

drop policy if exists "items: read own"   on public.items;
drop policy if exists "items: insert own" on public.items;
drop policy if exists "items: update own" on public.items;
drop policy if exists "items: delete own" on public.items;
drop policy if exists "items: read own or admin" on public.items;
drop policy if exists "items: require 2FA when enabled" on public.items;

-- A person who works only through an institution keeps tasks here, and nothing else (has_access, section 2).
create policy "items: read own or admin" on public.items for select to authenticated
  using (((select auth.uid()) = user_id and (select public.has_access()) and (kind = 'task' or (select public.is_approved()))) or (select public.is_admin()));
create policy "items: insert own" on public.items for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.has_access()) and (kind = 'task' or (select public.is_approved())));
create policy "items: update own" on public.items for update to authenticated
  using ((select auth.uid()) = user_id and (select public.has_access()) and (kind = 'task' or (select public.is_approved())))
  with check ((select auth.uid()) = user_id and (select public.has_access()) and (kind = 'task' or (select public.is_approved())));
create policy "items: delete own" on public.items for delete to authenticated
  using ((select auth.uid()) = user_id and (select public.has_access()) and (kind = 'task' or (select public.is_approved())));

-- Same two-factor rule as profiles (mfa_ok, section 2).
create policy "items: require 2FA when enabled" on public.items as restrictive to authenticated
  using ((select public.mfa_ok()))
  with check ((select public.mfa_ok()));

-- Keep updated_at fresh, cap each user at 3000 rows, and let users save only in modules
-- and institutions their license includes. Tasks are not a module: every licensed user has them.
-- An institution code sent with a budget must be in the license; a budget without a code is accepted,
-- because the site does not ask for the institution yet.
create or replace function public.items_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r text; mods text[]; insts jsonb; m text;
begin
  new.updated_at := now();
  select role, modules, institutions into r, mods, insts from public.profiles where id = new.user_id;
  if coalesce(r, '') <> 'admin' and new.kind <> 'task' then
    m := case when new.kind = 'docs' then 'docs'
              when new.kind = 'topic' or coalesce(new.data->>'topic', '') like 't-%' then 'custom'
              else coalesce(new.data->>'topic', '') end;
    if not (m = any(coalesce(mods, '{}'))) then
      raise exception 'module not licensed' using errcode = '42501';
    end if;
    if (m = 'docs' or m = 'budget' and new.kind = 'calc') and coalesce(new.data->>'inst', '') <> '' and not exists (
         select 1 from jsonb_array_elements(coalesce(insts, '[]')) e
          where e->>'code' = ltrim(new.data->>'inst', '0')) then
      raise exception 'institution not licensed' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.items where user_id = new.user_id) >= 3000 then
    raise exception 'row limit reached';
  end if;
  return new;
end $$;
drop trigger if exists items_guard on public.items;
create trigger items_guard before insert or update on public.items
  for each row execute function public.items_guard();
revoke all on function public.items_guard() from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 4. Admin functions (refused unless public.is_admin())
-------------------------------------------------------------------------------
drop function if exists public.admin_list_users();
create or replace function public.admin_list_users()
returns table (id uuid, email text, full_name text, request_note text, org_name text, org_role text, phone text,
               status text, role text, license_until date, modules text[], institutions jsonb, max_institutions integer,
               created_at timestamptz, approved_at timestamptz, last_sign_in_at timestamptz, items bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  return query
    select p.id, p.email, p.full_name, p.request_note, p.org_name, p.org_role, p.phone, p.status, p.role,
           p.license_until, p.modules, p.institutions, p.max_institutions,
           p.created_at, p.approved_at, u.last_sign_in_at,
           (select count(*) from public.items i where i.user_id = p.id)
    from public.profiles p
    left join auth.users u on u.id = p.id
    order by (p.status = 'pending') desc, p.created_at desc;
end $$;

-- The first approval also starts a one-year license. Modules and institutions are set by admin_set_license.
create or replace function public.admin_set_status(target uuid, new_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  if new_status not in ('pending','approved','blocked') then
    raise exception 'bad status';
  end if;
  if target = auth.uid() then
    raise exception 'you cannot change your own status';
  end if;
  update public.profiles
     set status      = new_status,
         approved_at = case when new_status = 'approved' then now() else approved_at end,
         approved_by = case when new_status = 'approved' then auth.uid() else approved_by end,
         license_until = case when new_status = 'approved' and license_until is null
                              then public.today_il() + 365 else license_until end
   where id = target;
end $$;

-- Give, renew or change a license: end date, modules, institutions and how many institutions are allowed.
-- Module names are the topic ids in assets/app.js; add every new topic that saves to the list below.
drop function if exists public.admin_set_license(uuid, date, text[]);
drop function if exists public.admin_set_license(uuid, date, text[], jsonb);
create or replace function public.admin_set_license(target uuid, until date, mods text[], insts jsonb, max_inst integer) returns void
language plpgsql security definer set search_path = '' as $$
declare clean jsonb;
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  if until is null or until > public.today_il() + 3650 then
    raise exception 'bad date';
  end if;
  if exists (select 1 from unnest(coalesce(mods, '{}')) m
              where m not in ('budget','mitar','strength','vacation','tln','staff','timetable','ofek','salary','docs','loan','vat','dates','custom')) then
    raise exception 'unknown module';
  end if;
  if jsonb_typeof(coalesce(insts, '[]')) <> 'array' or jsonb_array_length(coalesce(insts, '[]')) > 200 then
    raise exception 'bad institutions';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(insts, '[]')) e
              where coalesce(e->>'code', '') !~ '^[0-9]{1,9}$'
                 or coalesce(e->>'amuta', '') !~ '^([0-9]{9})?$') then
    raise exception 'bad institution code or association number';
  end if;
  select coalesce(jsonb_agg(x order by x->>'amuta', x->>'code'), '[]') into clean from (
    select distinct on (ltrim(e->>'code', '0'))
           jsonb_build_object('amuta',      coalesce(e->>'amuta', ''),
                              'amuta_name', left(btrim(coalesce(e->>'amuta_name', '')), 120),
                              'code',       ltrim(e->>'code', '0'),
                              'name',       left(btrim(coalesce(e->>'name', '')), 120)) x
      from jsonb_array_elements(coalesce(insts, '[]')) e
     order by ltrim(e->>'code', '0')) s;
  update public.profiles
     set license_until = until,
         modules       = (select coalesce(array_agg(distinct m order by m), '{}') from unnest(coalesce(mods, '{}')) m),
         institutions  = clean,
         max_institutions = greatest(0, least(coalesce(max_inst, 0), 200))
   where id = target;
end $$;

-- A licensed user adds an institution of their own, up to max_institutions. Not an admin function.
create or replace function public.user_add_institution(amuta text, amuta_name text, code text, name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.profiles%rowtype; c text := ltrim(coalesce(code, ''), '0'); a text := coalesce(amuta, '');
begin
  if not public.is_approved() or not public.mfa_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into p from public.profiles where id = auth.uid() for update;
  if c !~ '^[0-9]{1,9}$' or a !~ '^([0-9]{9})?$' then
    raise exception 'bad institution code or association number';
  end if;
  if exists (select 1 from jsonb_array_elements(p.institutions) e where e->>'code' = c) then
    raise exception 'institution already listed';
  end if;
  if jsonb_array_length(p.institutions) >= p.max_institutions then
    raise exception 'institution quota reached' using errcode = '42501';
  end if;
  update public.profiles
     set institutions = institutions || jsonb_build_array(jsonb_build_object(
           'amuta', a, 'amuta_name', left(btrim(coalesce(amuta_name, '')), 120),
           'code',  c, 'name',       left(btrim(coalesce(name, '')), 120)))
   where id = p.id
  returning institutions into p.institutions;
  return p.institutions;
end $$;

revoke all on function public.admin_list_users() from public, anon;
revoke all on function public.admin_set_status(uuid, text) from public, anon;
grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_set_status(uuid, text) to authenticated;
revoke all on function public.admin_set_license(uuid, date, text[], jsonb, integer) from public, anon;
grant execute on function public.admin_set_license(uuid, date, text[], jsonb, integer) to authenticated;
revoke all on function public.user_add_institution(text, text, text, text) from public, anon;
grant execute on function public.user_add_institution(text, text, text, text) to authenticated;

-------------------------------------------------------------------------------
-- 5. Email the admin when a new join request arrives
--    Sent once per account, only after the applicant verified their email address
--    (so bots with fake addresses do not flood your inbox), at most 20 an hour.
--    Uses Brevo's email API through pg_net. The key and addresses live in Supabase Vault:
--    fill them in with supabase/notify-setup.sql. Until then nothing is sent and sign-up works as usual.
-------------------------------------------------------------------------------
create extension if not exists pg_net with schema extensions;

create or replace function public.html_escape(t text) returns text
language sql immutable set search_path = '' as $$
  select replace(replace(replace(replace(replace(coalesce(t,''),'&','&amp;'),'<','&lt;'),'>','&gt;'),'"','&quot;'),'''','&#39;');
$$;

create or replace function public.notify_admin_new_request(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p        public.profiles%rowtype;
  api_key  text;
  sender   text;
  site     text;
  admins   jsonb;
  html     text;
begin
  select * into p from public.profiles where id = uid for update;
  if not found or p.status <> 'pending' or p.notified_at is not null then return; end if;

  -- flood guard
  if (select count(*) from public.profiles where notified_at > now() - interval '1 hour') >= 20 then return; end if;

  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'mosdit_brevo_api_key';
  select decrypted_secret into sender  from vault.decrypted_secrets where name = 'mosdit_notify_sender';
  select decrypted_secret into site    from vault.decrypted_secrets where name = 'mosdit_site_url';
  if coalesce(api_key,'') = '' or coalesce(sender,'') = '' then return; end if;

  select jsonb_agg(jsonb_build_object('email', email)) into admins
    from public.profiles where role = 'admin' and status = 'approved' and email is not null;
  if admins is null then return; end if;

  html := '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px">'
       || '<h2 style="color:#0e1726">בקשת הצטרפות חדשה למערכת מוסדית</h2>'
       || '<p><b>שם:</b> '   || public.html_escape(nullif(p.full_name,'')) || '</p>'
       || '<p><b>ארגון:</b> ' || public.html_escape(nullif(p.org_name,'')) || '</p>'
       || '<p><b>תפקיד:</b> ' || public.html_escape(nullif(p.org_role,'')) || '</p>'
       || '<p><b>אימייל:</b> <span dir="ltr">' || public.html_escape(p.email) || '</span></p>'
       || '<p><b>נייד:</b> <span dir="ltr">' || public.html_escape(nullif(p.phone,'')) || '</span></p>'
       || case when p.request_note <> '' then '<p><b>סיבה:</b> ' || public.html_escape(p.request_note) || '</p>' else '' end
       || '<p><b>נרשם:</b> ' || to_char(p.created_at at time zone 'Asia/Jerusalem', 'DD/MM/YYYY HH24:MI') || '</p>'
       || case when coalesce(site,'') <> '' then
            '<p><a href="' || public.html_escape(site) || '#admin" style="background:#0f766e;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">לעמוד הניהול</a></p>'
          else '' end
       || '<p style="color:#666;font-size:13px">הבקשה ממתינה לאישור שלך. עד שתאשר, אין לחשבון גישה לנתונים.</p></div>';

  perform net.http_post(
    url     := 'https://api.brevo.com/v3/smtp/email',
    headers := jsonb_build_object('api-key', api_key, 'Content-Type', 'application/json', 'Accept', 'application/json'),
    body    := jsonb_build_object(
                 'sender',      jsonb_build_object('name', 'מוסדית', 'email', sender),
                 'to',          admins,
                 'subject',     'בקשת הצטרפות חדשה למערכת מוסדית: ' || coalesce(nullif(p.full_name,''), p.email),
                 'htmlContent', html)
  );
  update public.profiles set notified_at = now() where id = uid;
exception when others then
  -- never let a notification problem block a sign-up
  raise warning 'Mosdit notification failed: %', sqlerrm;
end $$;
revoke all on function public.notify_admin_new_request(uuid) from public, anon, authenticated;

-- Fires when the account's email becomes verified: at sign-up for Google / email-code,
-- or when the applicant clicks the confirmation link for password sign-ups.
-- A request without an organization name is not complete yet: complete_join_request notifies later.
create or replace function public.on_email_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null
     and (tg_op = 'INSERT' or old.email_confirmed_at is null)
     and exists (select 1 from public.profiles where id = new.id and org_name <> '') then
    perform public.notify_admin_new_request(new.id);
  end if;
  return new;
end $$;
revoke all on function public.on_email_confirmed() from public, anon, authenticated;

drop trigger if exists on_auth_user_email_confirmed on auth.users;
create trigger on_auth_user_email_confirmed
  after insert or update of email_confirmed_at on auth.users
  for each row execute function public.on_email_confirmed();

-- Someone who first came in with Google has only a name and an email. They fill in the rest here, once,
-- while the request is still pending, and only then is the admin notified.
create or replace function public.complete_join_request(full_name text, org_name text, org_role text, phone text, request_note text)
returns void
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  n text := left(btrim(coalesce($1, '')), 100);
  o text := left(btrim(coalesce($2, '')), 120);
  r text := left(btrim(coalesce($3, '')), 80);
  t text := left(regexp_replace(coalesce($4, ''), '[^0-9+]', '', 'g'), 16);
begin
  if auth.uid() is null or not public.mfa_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if char_length(n) < 2 or char_length(o) < 2 or char_length(r) < 2 or t !~ '^(\+9725[0-9]{8}|05[0-9]{8})$' then
    raise exception 'missing join details';
  end if;
  update public.profiles
     set full_name = n, org_name = o, org_role = r, phone = t, request_note = left(btrim(coalesce($5, '')), 500)
   where id = auth.uid() and status = 'pending' and org_name = '';
  if not found then
    raise exception 'request already complete' using errcode = '42501';
  end if;
  if exists (select 1 from auth.users where id = auth.uid() and email_confirmed_at is not null) then
    perform public.notify_admin_new_request(auth.uid());
  end if;
end $$;
revoke all on function public.complete_join_request(text, text, text, text, text) from public, anon;
grant execute on function public.complete_join_request(text, text, text, text, text) to authenticated;

-------------------------------------------------------------------------------
-- 6. Email users before their license ends: once in the last 30 days and once in the last 7
--    Uses the same Vault secrets as section 5. Runs every day at 07:00 UTC (pg_cron).
-------------------------------------------------------------------------------
create or replace function public.send_license_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  p       public.profiles%rowtype;
  api_key text;
  sender  text;
  site    text;
  days    integer;
  stage   integer;
  sent    integer := 0;
  html    text;
  ends    text;
begin
  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'mosdit_brevo_api_key';
  select decrypted_secret into sender  from vault.decrypted_secrets where name = 'mosdit_notify_sender';
  select decrypted_secret into site    from vault.decrypted_secrets where name = 'mosdit_site_url';
  if coalesce(api_key,'') = '' or coalesce(sender,'') = '' then return 0; end if;

  for p in
    select * from public.profiles
     where status = 'approved' and role <> 'admin' and email is not null
       and license_until between public.today_il() and public.today_il() + 30
  loop
    days  := p.license_until - public.today_il();
    stage := case when days <= 7 then 7 else 30 end;
    continue when (stage = 7  and p.lic_notice_7  is not distinct from p.license_until)
               or (stage = 30 and p.lic_notice_30 is not distinct from p.license_until);

    ends := to_char(p.license_until, 'DD/MM/YYYY');
    html := '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px">'
         || '<h2 style="color:#0e1726">הרישיון שלך במערכת מוסדית מסתיים ב-' || ends || '</h2>'
         || '<p>שלום ' || public.html_escape(coalesce(nullif(p.full_name,''), '')) || ',</p>'
         || '<p>הרישיון שלך לשימוש במערכת מוסדית בתוקף עד <b>' || ends || '</b> (בעוד ' || days || ' ימים).'
         || ' אחרי התאריך הזה לא תהיה אפשרות להיכנס למערכת ולנתונים שלך.</p>'
         || '<p>לחידוש הרישיון השיבו למייל הזה.</p>'
         || case when coalesce(site,'') <> '' then
              '<p><a href="' || public.html_escape(site) || '" style="background:#0f766e;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">כניסה למוסדית</a></p>'
            else '' end
         || '</div>';
    begin
      perform net.http_post(
        url     := 'https://api.brevo.com/v3/smtp/email',
        headers := jsonb_build_object('api-key', api_key, 'Content-Type', 'application/json', 'Accept', 'application/json'),
        body    := jsonb_build_object(
                     'sender',      jsonb_build_object('name', 'מוסדית', 'email', sender),
                     'replyTo',     jsonb_build_object('email', sender),
                     'to',          jsonb_build_array(jsonb_build_object('email', p.email)),
                     'subject',     'הרישיון שלך במערכת מוסדית מסתיים ב-' || ends,
                     'htmlContent', html)
      );
      update public.profiles
         set lic_notice_7  = case when stage = 7 then license_until else lic_notice_7 end,
             lic_notice_30 = license_until
       where id = p.id;
      sent := sent + 1;
    exception when others then
      raise warning 'Mosdit license reminder failed for %: %', p.id, sqlerrm;
    end;
  end loop;
  return sent;
end $$;
revoke all on function public.send_license_reminders() from public, anon, authenticated;

create extension if not exists pg_cron;
-- Scheduling under the same name again replaces the job, so there is always one.
select cron.schedule('mosdit-license-reminders', '0 7 * * *', 'select public.send_license_reminders()');

-------------------------------------------------------------------------------
-- 7. Called twice a week by GitHub so the free project is never paused.
--    On a paid plan run close-keepalive.sql, and again after every run of this file, which opens it.
-------------------------------------------------------------------------------
create or replace function public.keepalive() returns text
language sql security definer set search_path = '' as $$ select 'ok'::text $$;
revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;
