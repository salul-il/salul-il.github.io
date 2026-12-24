-- THE STARTING POINT: the structure of the live database on 24.12.2026, in one file.
--
-- On the live database this version is already recorded, so this file does NOT run there. If it ever did, the check
-- below stops it before anything changes. It runs only on an empty Supabase project (a test project, or a rebuild).
-- It is a copy of the files in supabase/ in the order they were run, without begin/commit: a migration is one transaction.
-- Not included, because the live database does not have them: orgs.sql and requests.sql.
-- Not included, because it is private: the strength model.
--
-- Never edit this file. Every change from now on is a new file in this folder: see supabase/MIGRATIONS.md.
do $$ begin
  if to_regclass('public.profiles') is not null then
    raise exception 'The Mosdit tables already exist here: the starting point runs only on an empty project';
  end if;
end $$;


-- ===== schema.sql =====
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

-- The secrets were renamed in version 1.5.9. On a project that still has the old names, stop here:
-- otherwise the emails would stop without a warning.
do $$ begin
  if exists (select 1 from vault.secrets where name like 'cnet\_%') then
    raise exception 'Run supabase/rename-secrets.sql first';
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

create policy "items: read own or admin" on public.items for select to authenticated
  using (((select auth.uid()) = user_id and (select public.is_approved())) or (select public.is_admin()));
create policy "items: insert own" on public.items for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_approved()));
create policy "items: update own" on public.items for update to authenticated
  using ((select auth.uid()) = user_id and (select public.is_approved()))
  with check ((select auth.uid()) = user_id and (select public.is_approved()));
create policy "items: delete own" on public.items for delete to authenticated
  using ((select auth.uid()) = user_id and (select public.is_approved()));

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


-- ===== activity-log.sql =====
-- Activity log: what the system did, and when (added in version 1.2, 19.12.2026).
-- Users see their own rows; admins see everyone's. Rows can be added but never changed; the only
-- deletion is "delete all my data" (delete_my_data in privacy.sql), which removes the user's own rows.
-- The site writes rows with source 'user' (actions in the browser). Rows with source 'system'
-- (future automatic checks: mail, bank, Ministry of Education) are written only by the server (service role).
create table if not exists public.activity_log (
  id       bigint generated always as identity primary key,
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  at       timestamptz not null default now(),
  source   text not null default 'user' check (source in ('user','system')),
  action   text not null check (char_length(action) between 1 and 80),
  detail   text not null default '' check (char_length(detail) <= 500)
);
create index if not exists activity_log_user_at on public.activity_log (user_id, at desc);
alter table public.activity_log enable row level security;
alter table public.activity_log force row level security;
revoke all on public.activity_log from anon;
revoke all on public.activity_log from authenticated;
grant select, insert on public.activity_log to authenticated;

drop policy if exists "log: read own or admin" on public.activity_log;
drop policy if exists "log: insert own" on public.activity_log;
drop policy if exists "log: require 2FA when enabled" on public.activity_log;
create policy "log: read own or admin" on public.activity_log for select to authenticated
  using (((select auth.uid()) = user_id and (select public.is_approved())) or (select public.is_admin()));
create policy "log: insert own" on public.activity_log for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_approved()) and source = 'user' and at > now() - interval '1 minute');
create policy "log: require 2FA when enabled" on public.activity_log as restrictive to authenticated
  using ((select public.mfa_ok()))
  with check ((select public.mfa_ok()));


-- ===== audit-log.sql =====
-- Audit log: who changed what, and when (version 1.5.4). Run once, after schema.sql; safe to run again.
-- The database writes every row by itself, through triggers. Nobody can add, change or delete rows from the
-- site, admins included. (activity_log is different: there each user's browser writes that user's own journal.)
-- Values the user typed (names, labels, amounts) are never copied here, because rows cannot be deleted later.
-- Limit: the owner of the Supabase project can still remove the protection itself from the SQL editor.

create table if not exists public.audit_log (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  actor        uuid,                 -- who did it; null = not from the site (server job, sign-up, SQL editor)
  actor_email  text,
  via          text not null,        -- 'site', or the database role that made the change
  action       text not null,
  target       uuid,                 -- whose data or account
  target_email text,
  detail       jsonb not null default '{}'::jsonb
);
-- No foreign keys on purpose: the log must outlive a deleted account.
alter table public.audit_log enable row level security;
alter table public.audit_log force row level security;
revoke all on public.audit_log from public, anon, authenticated, service_role;
grant select on public.audit_log to authenticated;
drop policy if exists "audit: admin reads" on public.audit_log;
create policy "audit: admin reads" on public.audit_log for select to authenticated
  using ((select public.is_admin()));

-- Refuse every change to existing rows, whoever asks, the database owner and server jobs included.
create or replace function public.audit_locked() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'audit_log rows cannot be changed or deleted' using errcode = '42501';
end $$;
revoke all on function public.audit_locked() from public, anon, authenticated;
drop trigger if exists audit_locked_rows on public.audit_log;
create trigger audit_locked_rows before update or delete on public.audit_log
  for each row execute function public.audit_locked();
drop trigger if exists audit_locked_truncate on public.audit_log;
create trigger audit_locked_truncate before truncate on public.audit_log
  for each statement execute function public.audit_locked();
alter table public.audit_log enable always trigger audit_locked_rows;
alter table public.audit_log enable always trigger audit_locked_truncate;

-- The only writer. Emails are stored as they were at the time.
create or replace function public.audit_write(act text, tgt uuid, tgt_email text, info jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor, actor_email, via, action, target, target_email, detail)
  values (auth.uid(),
          (select email from public.profiles where id = auth.uid()),
          case when auth.uid() is not null then 'site' else session_user::text end,
          act, tgt,
          coalesce(tgt_email, (select email from public.profiles where id = tgt)),
          coalesce(info, '{}'::jsonb));
$$;
revoke all on function public.audit_write(text, uuid, text, jsonb) from public, anon, authenticated;

-- Saved items: which record, in which topic, and the names of the fields that changed (never their values).
create or replace function public.audit_items() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.items%rowtype; info jsonb;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_op = 'UPDATE' and old.data = new.data and old.kind = new.kind
     and old.key = new.key and old.user_id = new.user_id then
    return null;   -- saved again without a change
  end if;
  info := jsonb_strip_nulls(jsonb_build_object('kind', r.kind, 'key', r.key, 'topic', left(r.data->>'topic', 80)));
  if tg_op = 'UPDATE' then
    info := info || jsonb_build_object('fields', (
      select coalesce(jsonb_agg(left(k, 40)), '[]') from (
        select k from (select jsonb_object_keys(old.data || new.data) k) a
         where old.data->k is distinct from new.data->k order by k limit 20) b));
  end if;
  perform public.audit_write(case tg_op when 'INSERT' then 'item_add' when 'UPDATE' then 'item_change' else 'item_delete' end,
                             r.user_id, null, info);
  return null;
end $$;
revoke all on function public.audit_items() from public, anon, authenticated;
drop trigger if exists audit_items on public.items;
create trigger audit_items after insert or update or delete on public.items
  for each row execute function public.audit_items();

-- Accounts: new, deleted, and changes to approval, role and license, with the old and the new value.
create or replace function public.audit_profiles() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o jsonb; n jsonb; info jsonb;
begin
  if tg_op = 'INSERT' then
    perform public.audit_write('account_add', new.id, new.email,
      jsonb_build_object('status', new.status, 'role', new.role));
    return null;
  elsif tg_op = 'DELETE' then
    perform public.audit_write('account_delete', old.id, old.email,
      jsonb_build_object('status', old.status, 'role', old.role));
    return null;
  end if;
  o := to_jsonb(old); n := to_jsonb(new);
  select jsonb_object_agg(k, jsonb_build_array(o->k, n->k)) into info
    from unnest(array['email','status','role','license_until','modules','max_institutions','notify_requests']) k
   where o->k is distinct from n->k;
  if old.institutions is distinct from new.institutions then   -- codes only, without names
    info := coalesce(info, '{}') || jsonb_build_object('institutions', jsonb_build_array(
      jsonb_path_query_array(old.institutions, '$[*].code'), jsonb_path_query_array(new.institutions, '$[*].code')));
  end if;
  if info is not null then   -- reminder dates and the like are not logged
    perform public.audit_write('account_change', new.id, new.email, info);
  end if;
  return null;
end $$;
revoke all on function public.audit_profiles() from public, anon, authenticated;
drop trigger if exists audit_profiles on public.profiles;
create trigger audit_profiles after insert or update or delete on public.profiles
  for each row execute function public.audit_profiles();

-- For screens that export or download a list of students or employees: call this BEFORE handing over the
-- file, and stop if it fails. what = the kind of list, never the names in it.
-- export_start (export-control.sql) replaces it and closes it; after running this file, run export-control.sql again.
create or replace function public.log_export(what text, row_count integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_approved() or not public.mfa_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(what)), 0) not between 1 and 80 or coalesce(row_count, -1) < 0 then
    raise exception 'bad export details';
  end if;
  perform public.audit_write('export', auth.uid(), null, jsonb_build_object('what', btrim(what), 'rows', row_count));
end $$;
revoke all on function public.log_export(text, integer) from public, anon;
grant execute on function public.log_export(text, integer) to authenticated;


-- Check: four triggers, and only SELECT for authenticated.
select c.relname as "table", t.tgname as "trigger", t.tgenabled as enabled
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
 where t.tgname like 'audit%' and not t.tgisinternal order by 1, 2;
select grantee, privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'audit_log' and grantee <> 'postgres';


-- ===== privacy.sql =====
-- Privacy fixes (version 1.5.6). Run after schema.sql, activity-log.sql and audit-log.sql; safe to run again.
-- Run it BEFORE publishing version 1.5.6 of the site: the "delete all my data" button calls delete_my_data().

-- 1. "Delete all my data": the user's saved items, activity journal and messages to the admin, all or nothing.
--    activity_log itself stays append-only: this function is the only way to delete from it.
--    audit_log is not touched, and records the deletion through its own triggers.
--    support.sql defines the same function again, word for word, so the order of the two files does not matter.
create or replace function public.delete_my_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_approved() or not public.mfa_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.items        where user_id = auth.uid();
  delete from public.activity_log where user_id = auth.uid();
  if to_regclass('public.support_messages') is not null then   -- installed by support.sql
    delete from public.support_messages where user_id = auth.uid();
  end if;
  if to_regclass('public.mail_boxes') is not null then   -- installed by mail-in.sql
    delete from public.mail_boxes     where user_id = auth.uid();
    delete from public.mail_drafts    where user_id = auth.uid();
    delete from public.task_reminders where user_id = auth.uid();
  end if;
end $$;
revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

-- 2. Google sends a link to the profile picture at every sign-in. The site never shows it, so it is
--    dropped before the row is saved. Name, email and everything else stay as they are.
create or replace function public.drop_avatar_user() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.raw_user_meta_data := new.raw_user_meta_data - array['avatar_url', 'picture'];
  return new;
end $$;
create or replace function public.drop_avatar_identity() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.identity_data := new.identity_data - array['avatar_url', 'picture'];
  return new;
end $$;
revoke all on function public.drop_avatar_user()     from public, anon, authenticated;
revoke all on function public.drop_avatar_identity() from public, anon, authenticated;

drop trigger if exists drop_avatar on auth.users;
create trigger drop_avatar before insert or update on auth.users
  for each row when (new.raw_user_meta_data ?| array['avatar_url', 'picture'])
  execute function public.drop_avatar_user();
drop trigger if exists drop_avatar on auth.identities;
create trigger drop_avatar before insert or update on auth.identities
  for each row when (new.identity_data ?| array['avatar_url', 'picture'])
  execute function public.drop_avatar_identity();

-- 3. Remove the picture links that were already saved (the triggers above do the work).
update auth.users      set raw_user_meta_data = raw_user_meta_data where raw_user_meta_data ?| array['avatar_url', 'picture'];
update auth.identities set identity_data      = identity_data      where identity_data      ?| array['avatar_url', 'picture'];


-- Check: both numbers are 0.
select (select count(*) from auth.users      where raw_user_meta_data ?| array['avatar_url', 'picture']) as users_with_picture,
       (select count(*) from auth.identities where identity_data      ?| array['avatar_url', 'picture']) as identities_with_picture;


-- ===== account-data.sql =====
-- Export of everything kept about an account, and account deletion on request (M-112).
-- Run once, after schema.sql, activity-log.sql, audit-log.sql and privacy.sql; safe to run again.
-- support.sql and orgs.sql may be installed before or after: their tables are included as soon as they exist.
-- Nothing is deleted by running this file. Until it runs, the site hides the export and deletion buttons.
--
-- Deletion takes two people: the user asks (and may cancel), and an admin deletes after typing the account's email.
-- audit_log is not touched: its rows cannot be deleted, so the email and the kind of each action stay there
-- (this is written in privacy.html). They never hold what the user typed.

-- 1. Requests to delete an account. Written only by the two functions below, which also record them in audit_log.
create table if not exists public.deletion_requests (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now()
);
alter table public.deletion_requests enable row level security;
alter table public.deletion_requests force row level security;
revoke all on public.deletion_requests from public, anon, authenticated;
grant select on public.deletion_requests to authenticated;
drop policy if exists "deletion: read own or admin" on public.deletion_requests;
create policy "deletion: read own or admin" on public.deletion_requests for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));
drop policy if exists "deletion: require 2FA when enabled" on public.deletion_requests;
create policy "deletion: require 2FA when enabled" on public.deletion_requests as restrictive for select to authenticated
  using ((select public.mfa_ok()));

create or replace function public.request_account_deletion() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.mfa_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'an admin account cannot be deleted from the site';
  end if;
  if (select count(*) from public.audit_log where action = 'delete_request' and target = auth.uid() and at > now() - interval '1 day') >= 5 then
    raise exception 'request limit reached';
  end if;
  insert into public.deletion_requests (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  if found then perform public.audit_write('delete_request', auth.uid(), null, null); end if;
end $$;

create or replace function public.cancel_account_deletion() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.mfa_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.deletion_requests where user_id = auth.uid();
  if found then perform public.audit_write('delete_cancel', auth.uid(), null, null); end if;
end $$;

-- 2. Everything the database keeps about one account, in one document. Users get their own; an admin gets anyone's.
--    One function instead of several reads, because the API returns at most 1000 rows per read.
--    Rows of audit_log say only whether the user, an admin or the system acted, not which admin.
create or replace function public.export_account(target uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t uuid := coalesce(target, auth.uid()); res jsonb; runs jsonb;
begin
  if not (public.is_admin() or (t = auth.uid() and public.is_approved() and public.mfa_ok())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'exported_at', now(),
    'account', jsonb_build_object(
      'email', p.email, 'full_name', p.full_name, 'org_name', p.org_name, 'org_role', p.org_role, 'phone', p.phone,
      'request_note', p.request_note, 'status', p.status, 'role', p.role, 'created_at', p.created_at,
      'approved_at', p.approved_at, 'license_until', p.license_until, 'modules', p.modules,
      'institutions', p.institutions, 'max_institutions', p.max_institutions,
      'export_blocked', to_jsonb(p)->'export_blocked',   -- null until export-control.sql is run
      'last_sign_in_at', u.last_sign_in_at, 'sign_in_methods', u.raw_app_meta_data->'providers',
      'sign_up_details', u.raw_user_meta_data),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('key', i.key, 'kind', i.kind, 'ts', i.ts,
                'updated_at', i.updated_at, 'data', i.data) order by i.ts), '[]') from public.items i where i.user_id = t),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('at', a.at, 'source', a.source, 'action', a.action,
                'detail', a.detail) order by a.at), '[]') from public.activity_log a where a.user_id = t),
    'audit', (select coalesce(jsonb_agg(jsonb_build_object('at', g.at, 'action', g.action, 'detail', g.detail,
                'by', case when g.actor = t then 'user' when g.actor is not null then 'admin' else 'system' end)
                order by g.id), '[]') from public.audit_log g where g.target = t))
    into res
    from public.profiles p left join auth.users u on u.id = p.id where p.id = t;
  if res is null then raise exception 'no such account'; end if;
  if to_regclass('strength.calls') is not null then   -- when the user ran the strength model (kept for the daily limit)
    execute 'select jsonb_agg(at order by at) from strength.calls where user_id = $1' into runs using t;
  end if;
  res := res || jsonb_build_object('strength_runs', coalesce(runs, '[]'));
  if to_regclass('public.support_messages') is not null then   -- installed by support.sql
    execute $q$select jsonb_agg(jsonb_build_object('at', created_at, 'topic', topic, 'body', body, 'reply', reply,
      'closed', closed, 'answered_at', answered_at) order by id) from public.support_messages where user_id = $1$q$ into runs using t;
    res := res || jsonb_build_object('support', coalesce(runs, '[]'));
  end if;
  if to_regclass('public.org_members') is not null then   -- installed by orgs.sql
    execute $q$select jsonb_agg(jsonb_build_object('org', o.name, 'role', m.role, 'title', m.title, 'perms', m.perms,
      'valid_until', m.valid_until, 'created_at', m.created_at) order by m.created_at)
      from public.org_members m join public.orgs o on o.id = m.org_id where m.user_id = $1$q$ into runs using t;
    res := res || jsonb_build_object('memberships', coalesce(runs, '[]'));
  end if;
  if to_regclass('public.setup_requests') is not null then   -- the first-entry wizard, while the account is pending
    execute 'select institutions from public.setup_requests where user_id = $1' into runs using t;
    res := res || jsonb_build_object('setup_request', runs);
  end if;
  if to_regclass('public.mail_boxes') is not null then   -- installed by mail-in.sql. Without the code: it is a secret
    execute $q$select jsonb_build_object(
      'addresses', (select coalesce(jsonb_agg(jsonb_build_object('inst', inst, 'senders', senders, 'created_at', created_at) order by inst), '[]') from public.mail_boxes where user_id = $1),
      'waiting', (select coalesce(jsonb_agg(data || jsonb_build_object('inst', inst, 'created_at', created_at) order by created_at), '[]') from public.mail_drafts where user_id = $1 and open),
      'reminders_sent', (select coalesce(jsonb_agg(due order by due), '[]') from public.task_reminders where user_id = $1))$q$ into runs using t;
    res := res || jsonb_build_object('mail', runs);
  end if;
  if to_regclass('public.org_requests') is not null then   -- installed by requests.sql: only what this user submitted
    execute $q$select jsonb_agg(jsonb_build_object('org', o.name, 'kind', r.kind, 'status', r.status, 'amount', r.amount,
      'data', r.data, 'paid_on', r.paid_on, 'created_at', r.created_at) order by r.created_at)
      from public.org_requests r join public.orgs o on o.id = r.org_id where r.created_by = $1$q$ into runs using t;
    res := res || jsonb_build_object('requests', coalesce(runs, '[]'));
  end if;
  if to_regclass('public.signin_log') is not null and public.is_admin() then   -- signins.sql: the sign-in log is for admins only
    execute $q$select jsonb_agg(jsonb_build_object('at', at, 'kind', kind, 'agent', agent, 'ip', host(ip), 'flags', flags) order by id)
      from public.signin_log where user_id = $1$q$ into runs using t;
    res := res || jsonb_build_object('signins', coalesce(runs, '[]'));
  end if;
  perform public.audit_write('export', t, null,
    jsonb_build_object('what', 'כל נתוני החשבון', 'rows', jsonb_array_length(res->'items')));
  return res;
end $$;

-- 3. Delete an account for good: admin only, never an admin's account, and only with the account's exact email.
create or replace function public.admin_delete_account(target uuid, confirm_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.profiles%rowtype;
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  select * into p from public.profiles where id = target for update;
  if not found then raise exception 'no such account'; end if;
  if p.role = 'admin' or target = auth.uid() then
    raise exception 'an admin account cannot be deleted from the site';
  end if;
  if lower(btrim(coalesce(confirm_email, ''))) is distinct from lower(p.email) then
    raise exception 'the email does not match the account';
  end if;
  -- Data first, while the profile still exists, so audit_log can name the account in each row.
  delete from public.items        where user_id = target;
  delete from public.activity_log where user_id = target;
  if to_regclass('public.support_messages') is not null then delete from public.support_messages where user_id = target; end if;
  if to_regclass('public.org_members') is not null then delete from public.org_members where user_id = target; end if;
  if to_regclass('public.org_invites') is not null then delete from public.org_invites where email in (lower(btrim(p.email)), (select lower(u.email) from auth.users u where u.id = target)); end if;
  delete from auth.users          where id = target;   -- the profile, sign-in methods and sessions go with it
end $$;

revoke all on function public.request_account_deletion()       from public, anon;
revoke all on function public.cancel_account_deletion()        from public, anon;
revoke all on function public.export_account(uuid)             from public, anon;
revoke all on function public.admin_delete_account(uuid, text) from public, anon;
grant execute on function public.request_account_deletion()       to authenticated;
grant execute on function public.cancel_account_deletion()        to authenticated;
grant execute on function public.export_account(uuid)             to authenticated;
grant execute on function public.admin_delete_account(uuid, text) to authenticated;


-- Check: every table of ours that points at auth.users is emptied with the account (all rows should say CASCADE).
select conrelid::regclass as "table", case confdeltype when 'c' then 'CASCADE' else 'CHECK THIS ONE' end as on_delete
  from pg_constraint where confrelid = 'auth.users'::regclass and contype = 'f' and connamespace <> 'auth'::regnamespace;


-- ===== support.sql =====
-- Messages from users to the system admin (M-044, version 1.9). Safe to run again.
-- Run after schema.sql, activity-log.sql and audit-log.sql. privacy.sql defines the same delete_my_data() as here,
-- so it may run before or after. (The first privacy.sql, of version 1.5.6, did not delete messages: run this file after it.)
-- The site works without this file: until it is installed, the screen offers an email address instead.

create table if not exists public.support_messages (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  topic      text not null check (topic in ('bug','question','idea','license','other')),
  body       text not null check (char_length(btrim(body)) between 5 and 2000),
  created_at timestamptz not null default now(),
  reply      text not null default '' check (char_length(reply) <= 2000),
  closed     boolean not null default false,
  answered_at timestamptz
);
create index if not exists support_messages_user on public.support_messages (user_id, id desc);
alter table public.support_messages enable row level security;
alter table public.support_messages force row level security;
revoke all on public.support_messages from anon, authenticated;
grant select on public.support_messages to authenticated;
grant insert (topic, body) on public.support_messages to authenticated;   -- nothing else can be set from the site

drop policy if exists "support: read own or admin" on public.support_messages;
create policy "support: read own or admin" on public.support_messages for select to authenticated
  using (((select auth.uid()) = user_id and (select public.is_approved())) or (select public.is_admin()));
drop policy if exists "support: insert own" on public.support_messages;
create policy "support: insert own" on public.support_messages for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_approved()));
drop policy if exists "support: require 2FA when enabled" on public.support_messages;
create policy "support: require 2FA when enabled" on public.support_messages as restrictive to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- At most 20 messages a day from one user.
create or replace function public.support_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('support:' || new.user_id::text, 0));
  -- the audit log is counted too: it stays when the user deletes the messages
  if greatest((select count(*) from public.support_messages where user_id = new.user_id and created_at > now() - interval '1 day'),
              (select count(*) from public.audit_log
                where action = 'support_add' and target = new.user_id and at > now() - interval '1 day')) >= 20 then
    raise exception 'support limit reached';
  end if;
  return new;
end $$;
revoke all on function public.support_guard() from public, anon, authenticated;
drop trigger if exists support_guard on public.support_messages;
create trigger support_guard before insert on public.support_messages
  for each row execute function public.support_guard();

-- Audit log: that a message was sent, answered or deleted, never what it says.
create or replace function public.audit_support() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.support_messages%rowtype;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  perform public.audit_write(case tg_op when 'INSERT' then 'support_add' when 'UPDATE' then 'support_answer' else 'support_delete' end,
                             r.user_id, null, jsonb_build_object('support', r.topic));
  return null;
end $$;
revoke all on function public.audit_support() from public, anon, authenticated;
drop trigger if exists audit_support on public.support_messages;
create trigger audit_support after insert or update or delete on public.support_messages
  for each row execute function public.audit_support();

-- Admin: all messages, open ones first, with who sent them.
create or replace function public.admin_list_support()
returns table (id bigint, topic text, body text, created_at timestamptz, reply text, closed boolean, answered_at timestamptz,
               email text, full_name text, org_name text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  return query
    select s.id, s.topic, s.body, s.created_at, s.reply, s.closed, s.answered_at, p.email, p.full_name, p.org_name
      from public.support_messages s left join public.profiles p on p.id = s.user_id
     order by s.closed, s.id desc limit 500;
end $$;

create or replace function public.admin_answer_support(message bigint, answer text, done boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  update public.support_messages
     set reply = btrim(coalesce(answer, '')), closed = coalesce(done, false), answered_at = now()
   where id = message;
  if not found then raise exception 'no such message'; end if;
end $$;
revoke all on function public.admin_list_support() from public, anon;
revoke all on function public.admin_answer_support(bigint, text, boolean) from public, anon;
grant execute on function public.admin_list_support() to authenticated;
grant execute on function public.admin_answer_support(bigint, text, boolean) to authenticated;

-- "Delete all my data" (privacy.sql) also deletes the user's messages.
create or replace function public.delete_my_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_approved() or not public.mfa_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.items        where user_id = auth.uid();
  delete from public.activity_log where user_id = auth.uid();
  if to_regclass('public.support_messages') is not null then   -- installed by support.sql
    delete from public.support_messages where user_id = auth.uid();
  end if;
  if to_regclass('public.mail_boxes') is not null then   -- installed by mail-in.sql
    delete from public.mail_boxes     where user_id = auth.uid();
    delete from public.mail_drafts    where user_id = auth.uid();
    delete from public.task_reminders where user_id = auth.uid();
  end if;
end $$;
revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;


-- Check: authenticated has SELECT on the table, and INSERT on two columns only.
select privilege_type, column_name from information_schema.column_privileges
 where table_schema = 'public' and table_name = 'support_messages' and grantee = 'authenticated'
   and privilege_type <> 'SELECT' order by 1, 2;


-- ===== client-errors.sql =====
-- Technical errors that happened in users' browsers, so the admin hears about a broken screen before a customer
-- calls (version 1.5.9). Run once, after schema.sql; safe to run again. The site works without it: until it is
-- run, errors are simply not recorded.
-- No personal data: there is no user, email or address here, only the version, the screen, the place in the code
-- and the error text, after removing numbers, addresses, quoted text and Hebrew. Equal errors share one row
-- with a counter, and rows untouched for 90 days are deleted.

create table if not exists public.client_errors (
  id       text primary key,          -- fingerprint of version + screen + place + message
  first_at timestamptz not null default now(),
  last_at  timestamptz not null default now(),
  hits     integer not null default 1,
  version  text not null, screen text not null, place text not null, message text not null
);
alter table public.client_errors enable row level security;
alter table public.client_errors force row level security;
revoke all on public.client_errors from public, anon, authenticated, service_role;
grant select on public.client_errors to authenticated;
drop policy if exists "errors: admin reads" on public.client_errors;
create policy "errors: admin reads" on public.client_errors for select to authenticated using ((select public.is_admin()));

create or replace function public.log_client_error(ver text, screen text, place text, message text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v text := left(regexp_replace(coalesce(ver, ''), '[^0-9.]', '', 'g'), 20);
  s text := left(regexp_replace(coalesce(screen, ''), '[^a-z-]', '', 'g'), 30);
  p text := left(regexp_replace(coalesce(place, ''), '[^A-Za-z0-9.:_-]', '', 'g'), 80);
  m text := left(coalesce(message, ''), 1000);
  k text;
begin
  if not public.is_approved() or not public.mfa_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  m := regexp_replace(m, '\S+@\S+', '@', 'g');            -- email addresses
  m := regexp_replace(m, '"[^"]*("|$)', '""', 'g');       -- quoted pieces of the user's text
  m := regexp_replace(m, '[^ -~]+', '~', 'g');            -- Hebrew and anything that is not plain English
  m := left(regexp_replace(m, '[0-9]+', '#', 'g'), 200);  -- amounts, id numbers
  if btrim(m) = '' then return; end if;
  k := md5(concat_ws('|', v, s, p, m));
  delete from public.client_errors where last_at < now() - interval '90 days';
  update public.client_errors set hits = least(hits + 1, 1000000), last_at = now() where id = k;
  if not found then
    -- when the list is full, the rows not seen for the longest time make room
    delete from public.client_errors where id in (select e.id from public.client_errors e order by e.last_at desc, e.id offset 499);
    insert into public.client_errors (id, version, screen, place, message) values (k, v, s, p, m) on conflict (id) do nothing;
  end if;
end $$;
revoke all on function public.log_client_error(text, text, text, text) from public, anon;
grant execute on function public.log_client_error(text, text, text, text) to authenticated;

-- The admin empties the list after the errors were fixed.
create or replace function public.admin_clear_errors() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  delete from public.client_errors where true;
end $$;
revoke all on function public.admin_clear_errors() from public, anon;
grant execute on function public.admin_clear_errors() to authenticated;



-- ===== add-modules.sql =====
-- Lets a license include the topics added in versions 1.7 and 1.11: vacation, tln, timetable and ofek.
-- Run once, BEFORE these versions are on the site; safe to run again. schema.sql already includes this.
-- Before, because the license form offers these modules, and saving a license with a module the database
-- does not know is refused. Running it early changes nothing for anyone.
-- Only the module list inside admin_set_license changes: the live function is read and the missing names are added
-- to it, so nothing else in it changes. No data or permission is touched.
-- Afterwards, tick the new modules in the license of each user who should be able to save in them.
do $$
declare
  f    regprocedure := 'public.admin_set_license(uuid, date, text[], jsonb, integer)'::regprocedure;
  src  text := pg_get_functiondef(f);
  list text := substring(src from 'm not in \(([^)]*)\)');
  add  text;
begin
  if list is null or position('''budget''' in list) = 0 then raise exception 'module list not found in admin_set_license'; end if;
  select string_agg(quote_literal(m) || ',', '' order by m) into add
    from unnest(array['vacation','tln','timetable','ofek']) m where position(quote_literal(m) in list) = 0;
  if add is null then return; end if;
  execute replace(src, 'm not in (' || list || ')', 'm not in (' || add || list || ')');
end $$;

-- Check: the list now has 13 names.
select substring(prosrc from 'm not in \(([^)]*)\)') as modules from pg_proc where oid = 'public.admin_set_license(uuid, date, text[], jsonb, integer)'::regprocedure;


-- ===== join-details.sql =====
-- Join details for people who first come in with Google (version 1.6). Run once, AFTER version 1.6 of the site
-- is live; safe to run again. schema.sql already includes all of this. No table, row or existing permission changes.
-- Before: the admin got an email with only a name and an address, before the person could fill in anything.

-- The email to the admin waits until the request has an organization name. The regular sign-up form always sends one.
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


-- Check: one row, authenticated = true, anon = false.
select has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       has_function_privilege('anon', p.oid, 'execute') as anon
  from pg_proc p where p.oid = 'public.complete_join_request(text,text,text,text,text)'::regprocedure;


-- ===== export-control.sql =====
-- Downloads: a number for every file, and what each user may take out (M-033, M-034).
-- Run once, after schema.sql and audit-log.sql; safe to run again. Changes no existing data.
-- If it ran before members of an institution without a personal license were let in (version 1.33), run it again with orgs.sql.
-- It also closes log_export, the older record without a number and without a daily limit: run it again after audit-log.sql, which opens it.
-- Until it runs, the site works as before: files carry a visible line without a number, and nothing is blocked.
--
-- Limit, stated plainly: most files are made in the user's browser from data that user may already read. These rules
-- stop ordinary use and leave a record. They cannot stop a photo of the screen or someone who works around the site.

-- What an admin has switched off for this user: any of download, copy, print. Empty = everything is allowed.
alter table public.profiles add column if not exists export_blocked text[] not null default '{}';
alter table public.profiles drop constraint if exists profiles_export_blocked_ok;
alter table public.profiles add constraint profiles_export_blocked_ok
  check (export_blocked <@ array['download','copy','print'] and array_position(export_blocked, null) is null);

-- Call BEFORE handing over a file or printing, and stop if it fails. what = the kind of file, never a name in it.
-- Returns the number that goes into the file. audit_log keeps who, when, what and the number, and nobody can change it.
create or replace function public.export_start(what text, row_count integer, how text default 'download') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  abc constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';   -- no I, L, O, U: easy to read from paper
  b bytea := uuid_send(gen_random_uuid()); code text := ''; i integer;
begin
  if not public.mfa_ok() then raise exception 'not allowed' using errcode = '42501'; end if;
  if not public.is_approved() then
    -- no personal license: a member of an institution with a valid license is fine too. orgs.sql may not be installed yet.
    if to_regprocedure('public.org_access()') is null then raise exception 'not allowed' using errcode = '42501'; end if;
    if not exists (select 1 from public.org_access()) then raise exception 'not allowed' using errcode = '42501'; end if;
  end if;
  if coalesce(char_length(btrim(what)), 0) not between 1 and 80 or coalesce(row_count, -1) < 0
     or coalesce(how, '') not in ('download', 'print') then
    raise exception 'bad export details';
  end if;
  if not public.is_admin() and exists (select 1 from public.profiles p where p.id = auth.uid() and how = any (p.export_blocked)) then
    raise exception 'export blocked' using errcode = '42501';
  end if;
  if (select count(*) from public.audit_log where actor = auth.uid() and action = 'export' and at > now() - interval '1 day') >= 1000 then
    raise exception 'export limit reached';   -- the log cannot be deleted, so it must not be flooded
  end if;
  foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11] loop   -- the bytes of a uuid that are fully random
    code := code || substr(abc, 1 + get_byte(b, i) % 32, 1);
  end loop;
  perform public.audit_write('export', auth.uid(), null,
    jsonb_build_object('what', btrim(what), 'rows', row_count, 'how', how, 'code', code));
  return jsonb_build_object('code', code, 'at', now());
end $$;

-- Admin only. The audit row says what was allowed before and after.
create or replace function public.admin_set_export_rules(target uuid, blocked text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare old_ text[]; new_ text[];
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct x order by x), '{}') into new_ from unnest(blocked) x;
  select export_blocked into old_ from public.profiles where id = target for update;
  if not found then raise exception 'no such account'; end if;
  if old_ = new_ then return; end if;
  update public.profiles set export_blocked = new_ where id = target;
  perform public.audit_write('account_change', target, null,
    jsonb_build_object('export_blocked', jsonb_build_array(to_jsonb(old_), to_jsonb(new_))));
end $$;

revoke all on function public.export_start(text, integer, text)      from public, anon;
revoke all on function public.admin_set_export_rules(uuid, text[])   from public, anon;
grant execute on function public.export_start(text, integer, text)    to authenticated;
grant execute on function public.admin_set_export_rules(uuid, text[]) to authenticated;
-- The site calls export_start and turns to log_export only where export_start is missing, so from here on nobody needs it.
revoke all on function public.log_export(text, integer)              from public, anon, authenticated;


-- Check: both functions are there, and nobody is blocked yet.
select proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('export_start', 'admin_set_export_rules') order by 1;
select count(*) as users_with_limits from public.profiles where export_blocked <> '{}';


-- ===== setup-request.sql =====
-- First-entry wizard (M-083): which institutions a new user asks a license for. Run once, after schema.sql and
-- audit-log.sql; safe to run again. If account-data.sql was already installed, run it again after this file, so
-- that the export of an account includes the request. Adds one table, one trigger and functions; changes no row.
-- The request opens nothing. The admin sees it in the license form, and only the admin's approval opens a license.
-- The site works without this file: until it is installed, the wizard is not shown.

create table if not exists public.setup_requests (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  institutions jsonb not null check (jsonb_typeof(institutions) = 'array'),
  saves        integer not null default 1,
  updated_at   timestamptz not null default now()
);
alter table public.setup_requests enable row level security;
alter table public.setup_requests force row level security;
revoke all on public.setup_requests from public, anon, authenticated;
grant select on public.setup_requests to authenticated;
drop policy if exists "setup: read own or admin" on public.setup_requests;
create policy "setup: read own or admin" on public.setup_requests for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));
drop policy if exists "setup: require 2FA when enabled" on public.setup_requests;
create policy "setup: require 2FA when enabled" on public.setup_requests as restrictive for select to authenticated
  using ((select public.mfa_ok()));

-- The only writer. A pending user, for themselves; the list has the same shape and limits as in admin_set_license.
create or replace function public.submit_setup_request(insts jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare clean jsonb; old jsonb; n integer;
begin
  if auth.uid() is null or not public.mfa_ok()
     or not exists (select 1 from public.profiles where id = auth.uid() and status = 'pending') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if insts is null or jsonb_typeof(insts) <> 'array' or jsonb_array_length(insts) not between 1 and 200 then
    raise exception 'bad institutions';
  end if;
  if exists (select 1 from jsonb_array_elements(insts) e
              where ltrim(coalesce(e->>'code', ''), '0') !~ '^[0-9]{1,9}$'
                 or coalesce(e->>'amuta', '') !~ '^([0-9]{9})?$'
                 or char_length(btrim(coalesce(e->>'name', ''))) < 2) then
    raise exception 'bad institution code, name or association number';
  end if;
  select jsonb_agg(x order by x->>'amuta', x->>'code') into clean from (
    select distinct on (ltrim(e->>'code', '0'))
           jsonb_build_object('amuta',      coalesce(e->>'amuta', ''),
                              'amuta_name', left(btrim(coalesce(e->>'amuta_name', '')), 120),
                              'code',       ltrim(e->>'code', '0'),
                              'name',       left(btrim(e->>'name'), 120)) x
      from jsonb_array_elements(insts) e
     order by ltrim(e->>'code', '0')) s;
  select institutions, saves into old, n from public.setup_requests where user_id = auth.uid() for update;
  if old = clean then return; end if;
  if n >= 50 then raise exception 'setup request limit reached'; end if;
  insert into public.setup_requests as r (user_id, institutions) values (auth.uid(), clean)
  on conflict (user_id) do update set institutions = excluded.institutions, saves = r.saves + 1, updated_at = now();
  perform public.audit_write('setup_request', auth.uid(), null,   -- codes only, without names
    jsonb_build_object('institutions', jsonb_path_query_array(clean, '$[*].code')));
end $$;
revoke all on function public.submit_setup_request(jsonb) from public, anon;
grant execute on function public.submit_setup_request(jsonb) to authenticated;

-- Once the account is approved, the institutions are in the license and the request is no longer kept.
create or replace function public.setup_request_done() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.setup_requests where user_id = new.id;
  return null;
end $$;
revoke all on function public.setup_request_done() from public, anon, authenticated;
drop trigger if exists setup_request_done on public.profiles;
create trigger setup_request_done after update of status on public.profiles
  for each row when (new.status = 'approved' and old.status is distinct from new.status)
  execute function public.setup_request_done();


-- Check: one row, authenticated = true, anon = false.
select has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       has_function_privilege('anon', p.oid, 'execute') as anon
  from pg_proc p where p.oid = 'public.submit_setup_request(jsonb)'::regprocedure;


-- ===== site-content.sql =====
-- Explanations for each screen, the information center, the yearly calendar and the help page
-- (M-125, M-173, M-128, M-115). Run after schema.sql and audit-log.sql; safe to run again.
-- THE TEXTS ARE NOT HERE. This repository is public, and every item is internal until the admin exposes it.
-- The texts are loaded into the database from a file kept outside the repository.
-- The site works without this file: the new screens simply do not appear.

create table if not exists public.site_content (
  key        text primary key check (key ~ '^[a-z0-9][a-z0-9:_-]{1,79}$'),
  kind       text not null check (kind in ('screen','info','date','faq')),
  data       jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 20000),
  status     text not null default 'unverified' check (status in ('verified','partial','unverified')),
  visible    boolean not null default false,          -- false = internal: only the admin can read it
  note       text not null default '' check (char_length(note) <= 2000),   -- for the admin, never sent to clients
  sort       integer not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.site_content enable row level security;
alter table public.site_content force row level security;
revoke all on public.site_content from anon, authenticated;
-- "note" and "visible" are left out on purpose, so a client cannot read the admin's notes.
grant select (key, kind, data, status, sort) on public.site_content to authenticated;

-- Everyone, the admin included, reads only exposed items here. The admin reads the rest through admin_list_content().
drop policy if exists "content: approved users read exposed items" on public.site_content;
create policy "content: approved users read exposed items" on public.site_content for select to authenticated
  using (visible and (select public.is_approved()));
drop policy if exists "content: require 2FA when enabled" on public.site_content;
create policy "content: require 2FA when enabled" on public.site_content as restrictive for select to authenticated
  using ((select public.mfa_ok()));

create or replace function public.admin_list_content() returns setof public.site_content
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  return query select * from public.site_content order by kind, sort, key;
end $$;

-- Add or edit an item. Exposure is not touched here: a new item is always internal.
create or replace function public.admin_save_content(item_key text, item_kind text, item_data jsonb, item_status text, item_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  insert into public.site_content as c (key, kind, data, status, note, sort)
  values (item_key, item_kind, item_data, item_status, coalesce(item_note, ''), 1000)
  on conflict (key) do update
    set data = excluded.data, status = excluded.status, note = excluded.note, updated_at = now()
    where c.kind = excluded.kind;
  if not found then raise exception 'wrong kind for this key'; end if;
end $$;

create or replace function public.admin_expose_content(item_key text, expose boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  update public.site_content set visible = expose, updated_at = now() where key = item_key;
  if not found then raise exception 'no such item'; end if;
end $$;

create or replace function public.admin_delete_content(item_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  delete from public.site_content where key = item_key;
end $$;

-- Audit log: which item and what happened to it, never the text. Loading the texts from the SQL editor is not logged.
create or replace function public.audit_content() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.site_content%rowtype;
begin
  if auth.uid() is null then return null; end if;
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  perform public.audit_write(
    case when tg_op = 'INSERT' then 'content_add' when tg_op = 'DELETE' then 'content_delete'
         when old.visible is distinct from new.visible then case when new.visible then 'content_expose' else 'content_hide' end
         else 'content_change' end,
    null, null, jsonb_build_object('content', r.key));
  return null;
end $$;
drop trigger if exists audit_content on public.site_content;
create trigger audit_content after insert or update or delete on public.site_content
  for each row execute function public.audit_content();

revoke all on function public.audit_content() from public, anon, authenticated;
revoke all on function public.admin_list_content() from public, anon;
revoke all on function public.admin_save_content(text, text, jsonb, text, text) from public, anon;
revoke all on function public.admin_expose_content(text, boolean) from public, anon;
revoke all on function public.admin_delete_content(text) from public, anon;
grant execute on function public.admin_list_content() to authenticated;
grant execute on function public.admin_save_content(text, text, jsonb, text, text) to authenticated;
grant execute on function public.admin_expose_content(text, boolean) to authenticated;
grant execute on function public.admin_delete_content(text) to authenticated;


-- Check: how many items of each kind, and how many of them clients can see.
select kind, count(*) as items, count(*) filter (where visible) as exposed from public.site_content group by kind order by kind;


-- ===== docs-vault.sql =====
-- Documents with expiry dates, licensing and the readiness meter (M-130 to M-133). Run once, after schema.sql (and after
-- fix-license-modules.sql on the live project), BEFORE version 1.15 is on the site; safe to run again. Before, because the
-- license form offers this module, and saving a license with a module the database does not know is refused.
-- What is kept: one row of items per institution (kind 'docs') with each document's type, status and expiry date.
-- Files are never sent to the server.
-- What changes: one more kind of row and one more module name, a date column in profiles, and a daily job that emails
-- a summary only to users who asked for one. No existing row or permission is touched.
-- schema.sql already includes parts 1 and 2. Live functions are read and patched, so changes made by other updates stay.

-- 1. The new kind of row
alter table public.items drop constraint if exists items_kind_check;
alter table public.items add constraint items_kind_check check (kind in ('calc','topic','task','docs'));

-- 2. The module name, and the check that the institution is in the user's license
do $$
declare src text; f text;
begin
  foreach f in array array['public.admin_set_license(uuid, date, text[], jsonb, integer)', 'public.org_known_modules()'] loop
    continue when to_regprocedure(f) is null;   -- org_known_modules exists only after orgs.sql
    src := pg_get_functiondef(to_regprocedure(f));
    continue when position('''docs''' in src) > 0;
    if position('''staff'',' in src) = 0 then raise exception 'module list not found in %', f; end if;
    execute replace(src, '''staff'',', '''docs'',''staff'',');
  end loop;
  src := pg_get_functiondef('public.items_guard()'::regprocedure);
  if position('''docs''' in src) = 0 then
    if position('if m = ''budget'' and new.kind = ''calc'' and' in src) = 0 then raise exception 'institution check not found in items_guard'; end if;
    execute replace(src, 'if m = ''budget'' and new.kind = ''calc'' and', 'if (m = ''docs'' or m = ''budget'' and new.kind = ''calc'') and');
  end if;
  -- a row of this kind belongs to this module, whatever topic is written in it
  src := pg_get_functiondef('public.items_guard()'::regprocedure);
  if position('new.kind = ''docs''' in src) = 0 then
    if position('m := case when new.kind = ''topic''' in src) = 0 then raise exception 'module check not found in items_guard'; end if;
    execute replace(src, 'm := case when new.kind = ''topic''', 'm := case when new.kind = ''docs'' then ''docs'' when new.kind = ''topic''');
  end if;
end $$;

-- 3. The email summary. How often is the user's own choice, saved in their row 'docs-mail'; without it nothing is sent.
--    alert = only when a document reaches 30 days, 7 days, or has expired. day skips Saturday. week = Sunday.
--    The email has names of institutions and numbers, not names of documents.
alter table public.profiles add column if not exists docs_mail_on date;   -- the last day it was sent, or checked for alerts

create or replace function public.docs_date(v text) returns date
language plpgsql immutable set search_path = '' as $$
begin
  return case when v ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then v::date end;
exception when others then return null;   -- not a real date, for example 2027-02-30
end $$;

create or replace function public.send_docs_summary() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  p record; r record; api_key text; sender text; site text; body text; mode text; since date;
  d date := public.today_il(); total_bad integer; total_soon integer; hit boolean; sent integer := 0;
begin
  select decrypted_secret into api_key from vault.decrypted_secrets where name in ('mosdit_brevo_api_key','cnet_brevo_api_key') order by name desc limit 1;
  select decrypted_secret into sender  from vault.decrypted_secrets where name in ('mosdit_notify_sender','cnet_notify_sender') order by name desc limit 1;
  select decrypted_secret into site    from vault.decrypted_secrets where name in ('mosdit_site_url','cnet_site_url') order by name desc limit 1;
  if coalesce(api_key,'') = '' or coalesce(sender,'') = '' or extract(dow from d) = 6 then return 0; end if;

  for p in
    select u.id, u.email, u.docs_mail_on, i.data->>'mail' as mail
      from public.profiles u join public.items i on i.user_id = u.id and i.kind = 'docs' and i.key = 'docs-mail'
     where u.status = 'approved' and u.email is not null and u.docs_mail_on is distinct from d
       and i.data->>'mail' in ('alert','day','week','month')
       and (u.role = 'admin' or (u.license_until >= d and 'docs' = any(u.modules)))
  loop
    mode := p.mail;
    continue when mode = 'week'  and extract(dow from d) <> 0;
    continue when mode = 'month' and date_trunc('month', p.docs_mail_on) = date_trunc('month', d);
    since := coalesce(p.docs_mail_on, d - 1);
    body := ''; total_bad := 0; total_soon := 0; hit := false;
    for r in
      select left(coalesce(nullif(i.data->>'name',''), i.data->>'inst'), 120) as name,
             count(*) filter (where x.till < d) as bad,
             count(*) filter (where x.till between d and d + 30) as soon,
             bool_or(x.till - 30 > since and x.till - 30 <= d or x.till - 7 > since and x.till - 7 <= d
                     or x.till + 1 > since and x.till + 1 <= d) as hit
        from public.items i
        left join lateral (select public.docs_date(e.value->>'x') as till
                             from jsonb_each(case when jsonb_typeof(i.data->'docs') = 'object' then i.data->'docs' else '{}' end) e
                            where e.value->>'s' = 'have') x on true
       where i.user_id = p.id and i.kind = 'docs' and coalesce(i.data->>'inst','') <> ''
       group by i.key, i.data order by 2 desc, 3 desc, 1
    loop
      total_bad := total_bad + r.bad; total_soon := total_soon + r.soon; hit := hit or coalesce(r.hit, false);
      body := body || '<tr><td style="padding:4px 10px">' || public.html_escape(r.name) || '</td><td style="padding:4px 10px">'
           || r.bad || '</td><td style="padding:4px 10px">' || r.soon || '</td></tr>';
    end loop;
    if body <> '' and (mode <> 'alert' or hit) then
      begin
        perform net.http_post(
          url     := 'https://api.brevo.com/v3/smtp/email',
          headers := jsonb_build_object('api-key', api_key, 'Content-Type', 'application/json', 'Accept', 'application/json'),
          body    := jsonb_build_object(
                       'sender',      jsonb_build_object('name', 'מוסדית', 'email', sender),
                       'to',          jsonb_build_array(jsonb_build_object('email', p.email)),
                       'subject',     'מסמכי המוסדות: ' || total_bad || ' פגו, ' || total_soon || ' פגים בחודש הקרוב',
                       'htmlContent', '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px"><h2 style="color:#0e1726">תוקף המסמכים, '
                         || to_char(d, 'DD/MM/YYYY') || '</h2><table border="1" style="border-collapse:collapse"><tr><th>מוסד</th><th>פגו</th><th>פגים בחודש הקרוב</th></tr>'
                         || body || '</table>'
                         || case when coalesce(site,'') <> '' then '<p><a href="' || public.html_escape(site) || '#docs">לרשימת המסמכים במוסדית</a></p>' else '' end
                         || '<p style="color:#666;font-size:13px">את תדירות הסיכום משנים או מבטלים במסך המסמכים, בלשונית ״כל המוסדות״.</p></div>'));
        sent := sent + 1;
      exception when others then
        raise warning 'Mosdit documents summary failed for %: %', p.id, sqlerrm;
        continue;
      end;
    end if;
    update public.profiles set docs_mail_on = d where id = p.id;
  end loop;
  return sent;
end $$;
revoke all on function public.docs_date(text) from public, anon, authenticated;
revoke all on function public.send_docs_summary() from public, anon, authenticated;

select cron.schedule('mosdit-docs-summary', '30 5 * * *', 'select public.send_docs_summary()');


-- ===== signins.sql =====
-- Sign-in log, alerts on suspicious sign-ins, and the list of approved admin devices (version 1.32).
-- Run once, after schema.sql, audit-log.sql and (on a project that still has the old secret names) rename-secrets.sql.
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

do $$ begin
  if exists (select 1 from vault.secrets where name like 'cnet\_%') then
    raise exception 'Run supabase/rename-secrets.sql first';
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


-- Check: five triggers on the sign-in tables, one job, and nobody from the site may read the tables (no rows with 'grant').
select 'trigger' as kind, c.relname || ': ' || t.tgname as name from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname like 'signin\_log%'
union all select 'job', jobname || ' ' || schedule from cron.job where jobname = 'mosdit-signins'
union all select 'grant', grantee || ' ' || table_name from information_schema.role_table_grants
 where table_schema = 'public' and table_name in ('signin_log','admin_devices') and grantee in ('anon','authenticated','service_role') order by 1, 2;


-- ===== mail-in.sql =====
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

-- Check: anon may call only mail_receive.
select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as authenticated
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '^(mail_|send_task)' order by 1;
