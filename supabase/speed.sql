-- Speed with a lot of data (M-215). Run last, after requests.sql; safe to run again. No data, right or answer changes.
-- After orgs.sql or requests.sql is run again, run this too: they set the three estimates below back. Without it
-- everything works, only slower.
begin;
-- The daily limits count one user's rows in the audit log before every download, print, message to support, deletion
-- request and mail address. The log only grows, so without an index each of these reads all of it.
create index if not exists audit_log_actor on public.audit_log (actor, action, at);
create index if not exists audit_log_target on public.audit_log (target, action, at);   -- also: a user's own data export

-- One user reaches a few institutions. PostgreSQL assumes 1,000 unless told, and then reads every institution of every client.
alter function public.org_reach() rows 10;
alter function public.org_access() rows 40;
alter function public.req_access(text) rows 5;
commit;
