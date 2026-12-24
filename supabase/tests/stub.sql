-- Stand-ins for the parts of Supabase that a plain PostgreSQL does not have, for local tests only.
-- Never run this on the real project.
do $$ declare r text; begin
  foreach r in array array['anon','authenticated','service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin', r); end if;
  end loop;
end $$;
create schema auth; create schema extensions; create schema vault; create schema net; create schema cron;
grant usage on schema public, auth to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key default gen_random_uuid(), email text unique, encrypted_password text,
  raw_user_meta_data jsonb not null default '{}', raw_app_meta_data jsonb default '{}', email_confirmed_at timestamptz, last_sign_in_at timestamptz,
  created_at timestamptz default now());
create table auth.identities (
  id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade,
  provider text, identity_data jsonb not null default '{}');
create table auth.mfa_factors (
  id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade,
  status text, secret text);
create table auth.sessions (
  id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz default now(), updated_at timestamptz default now(), refreshed_at timestamp, not_after timestamptz,
  aal text default 'aal1', user_agent text, ip inet);
create table auth.mfa_challenges (
  id uuid primary key default gen_random_uuid(), factor_id uuid references auth.mfa_factors(id) on delete cascade,
  created_at timestamptz default now(), verified_at timestamptz, ip_address inet);
create table auth.mfa_amr_claims (
  id uuid primary key default gen_random_uuid(), session_id uuid references auth.sessions(id) on delete cascade, authentication_method text);
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt()->>'sub', '')::uuid $$;

create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, description text default '',
  secret text, updated_at timestamptz default now());
create view vault.decrypted_secrets as select *, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(new_secret text, new_name text default null, new_description text default '') returns uuid
  language sql as $$ insert into vault.secrets (secret, name, description) values (new_secret, new_name, new_description) returning id $$;
create function vault.update_secret(secret_id uuid, new_secret text default null, new_name text default null, new_description text default null)
  returns void language sql as $$ update vault.secrets set secret = coalesce(new_secret, secret), name = coalesce(new_name, name),
    description = coalesce(new_description, description), updated_at = now() where id = secret_id $$;

-- Emails are recorded here instead of being sent.
create table net.sent (id bigint generated always as identity primary key, url text, headers jsonb, body jsonb);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}',
  timeout_milliseconds integer default 5000) returns bigint
  language sql as $$ insert into net.sent (url, headers, body) values (url, headers, body) returning id $$;

create table net._http_response (id bigint, status_code integer, content_type text, headers jsonb, content text, timed_out boolean,
  error_msg text, created timestamptz not null default now());

create table cron.job (jobid bigint generated always as identity primary key, jobname text unique, schedule text, command text, active boolean not null default true);
create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (job_name, schedule, command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
create function cron.unschedule(job_name text) returns boolean language sql as
  $$ with d as (delete from cron.job where jobname = job_name returning 1) select exists (select 1 from d) $$;
