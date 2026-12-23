-- מוסדית database schema. Run in Supabase: SQL Editor > New query > paste everything > Run.
-- Safe to run again after changes.
--
-- Rules enforced here, on the server:
--   * New accounts start as 'pending'. Only an approved account can read or write data.
--   * Every approved user reaches only their own rows.
--   * The admin (you) can see every user's data and approve or block accounts,
--     but only after signing in with two-factor (authenticator app).
--   * Users who turned on two-factor reach their data only after the second step.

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
  notify_requests boolean not null default true   -- admins only: receive the "new join request" email
);
alter table public.profiles add column if not exists notified_at timestamptz;
alter table public.profiles add column if not exists notify_requests boolean not null default true;
alter table public.profiles add column if not exists org_name text not null default '';
alter table public.profiles add column if not exists org_role text not null default '';
alter table public.profiles add column if not exists phone    text not null default '';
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
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Accounts that existed before this script get a pending profile too.
insert into public.profiles (id, email)
select id, email from auth.users on conflict (id) do nothing;

-------------------------------------------------------------------------------
-- 2. Helper checks used by the rules below
-------------------------------------------------------------------------------
create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved');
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

-------------------------------------------------------------------------------
-- 3. Items: the calculations and custom topics
-------------------------------------------------------------------------------
create table if not exists public.items (
  user_id    uuid   not null default auth.uid() references auth.users(id) on delete cascade,
  key        text   not null check (char_length(key) between 1 and 80),
  kind       text   not null check (kind in ('calc','topic','task')),
  data       jsonb  not null default '{}'::jsonb check (pg_column_size(data) < 20000),
  ts         bigint not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.items enable row level security;
alter table public.items force row level security;
revoke all on public.items from anon;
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

create policy "items: require 2FA when enabled" on public.items as restrictive to authenticated
  using ((select public.mfa_ok()))
  with check ((select public.mfa_ok()));

-- Keep updated_at fresh and cap each user at 3000 rows.
create or replace function public.items_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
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
               status text, role text,
               created_at timestamptz, approved_at timestamptz, last_sign_in_at timestamptz, items bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  return query
    select p.id, p.email, p.full_name, p.request_note, p.org_name, p.org_role, p.phone, p.status, p.role,
           p.created_at, p.approved_at, u.last_sign_in_at,
           (select count(*) from public.items i where i.user_id = p.id)
    from public.profiles p
    left join auth.users u on u.id = p.id
    order by (p.status = 'pending') desc, p.created_at desc;
end $$;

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
         approved_by = case when new_status = 'approved' then auth.uid() else approved_by end
   where id = target;
end $$;

revoke all on function public.admin_list_users() from public, anon;
revoke all on function public.admin_set_status(uuid, text) from public, anon;
grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_set_status(uuid, text) to authenticated;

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

  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'cnet_brevo_api_key';
  select decrypted_secret into sender  from vault.decrypted_secrets where name = 'cnet_notify_sender';
  select decrypted_secret into site    from vault.decrypted_secrets where name = 'cnet_site_url';
  if coalesce(api_key,'') = '' or coalesce(sender,'') = '' then return; end if;

  select jsonb_agg(jsonb_build_object('email', email)) into admins
    from public.profiles where role = 'admin' and status = 'approved' and notify_requests and email is not null;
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
create or replace function public.on_email_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null
     and (tg_op = 'INSERT' or old.email_confirmed_at is null) then
    perform public.notify_admin_new_request(new.id);
  end if;
  return new;
end $$;
revoke all on function public.on_email_confirmed() from public, anon, authenticated;

drop trigger if exists on_auth_user_email_confirmed on auth.users;
create trigger on_auth_user_email_confirmed
  after insert or update of email_confirmed_at on auth.users
  for each row execute function public.on_email_confirmed();

-------------------------------------------------------------------------------
-- 6. Called twice a week by GitHub so the free project is never paused
-------------------------------------------------------------------------------
create or replace function public.keepalive() returns text
language sql security definer set search_path = '' as $$ select 'ok'::text $$;
revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;
