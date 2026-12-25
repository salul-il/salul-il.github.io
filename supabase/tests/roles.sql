-- For local tests only, after stub.sql. Never run this on the real project.
-- In the SQL Editor of Supabase the files run as a user that is NOT a superuser: it owns our tables and functions, but the schemas of
-- the sign-in service, the vault, the email queue and the scheduler belong to others. This user stands in for it, with the permissions
-- that were read from the image supabase/postgres 17.12.0.012. A file that needs more than that fails here, before it reaches the project.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'mosdit_editor') then create role mosdit_editor nologin createrole createdb bypassrls; end if;
end $$;
grant anon, authenticated, service_role to mosdit_editor with admin option;
do $$ begin execute format('alter database %I owner to mosdit_editor', current_database()); end $$;   -- and so also the owner of the schema public
alter schema extensions owner to mosdit_editor;
grant usage on schema auth to mosdit_editor;
grant usage on schema vault, net, cron to mosdit_editor with grant option;
grant all on all tables in schema auth to mosdit_editor;
alter default privileges in schema auth grant all on tables to mosdit_editor;
revoke execute on all functions in schema vault from public;
grant execute on all functions in schema vault to mosdit_editor with grant option;
grant select, delete on vault.secrets, vault.decrypted_secrets to mosdit_editor with grant option;   -- a secret is written only with create_secret and update_secret
grant select on cron.job to public;                                                                  -- a job is changed only with cron.schedule and cron.unschedule
grant select, insert, update, delete on net._http_response to public;
-- The functions of these services work with the rights of the service itself.
do $$ declare f regprocedure; begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('vault', 'net', 'cron') loop
    execute format('alter function %s security definer', f);
  end loop;
end $$;
-- A new object of this user is open to the site until a file closes it, as in a project from before Supabase changed this for tables.
alter default privileges for role mosdit_editor in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role mosdit_editor in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges for role mosdit_editor in schema public grant all on sequences to anon, authenticated, service_role;
