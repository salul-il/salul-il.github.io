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
-- The screen the action was done in (a topic of the site, never a name), so that each screen can show its own rows (M-123).
alter table public.activity_log add column if not exists topic text not null default '' check (char_length(topic) <= 60);
create index if not exists activity_log_user_topic on public.activity_log (user_id, topic, at desc);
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
