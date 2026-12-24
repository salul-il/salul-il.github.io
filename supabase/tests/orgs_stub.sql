-- Minimal stand-ins for the parts of Supabase our SQL uses. For a throwaway local PostgreSQL only.
-- Run as a superuser other than postgres: here, as on Supabase, postgres is an ordinary role with bypassrls.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role postgres login createrole bypassrls;
grant anon, authenticated, service_role to postgres;
grant create on database mosdit_test to postgres;
alter schema public owner to postgres;
grant usage on schema public to anon, authenticated;
-- Supabase gives new functions to the site's roles by default; our scripts must take that back.
alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated, service_role;

create schema auth authorization postgres; create schema vault authorization postgres;
create schema net authorization postgres;  create schema cron authorization postgres;
create schema extensions authorization postgres;
set role postgres;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz,
  raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}', last_sign_in_at timestamptz, created_at timestamptz default now());
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid, identity_data jsonb default '{}');
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade, status text);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
create table vault.secrets (name text, decrypted_secret text);
create view vault.decrypted_secrets as select * from vault.secrets;
insert into vault.secrets values ('mosdit_brevo_api_key', 'test'), ('mosdit_notify_sender', 'noreply@example.test'), ('mosdit_site_url', 'https://example.test/');
create table net.sent (id bigint generated always as identity, body jsonb);
create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ insert into net.sent (body) values (body) returning id $$;
create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;
