-- Downloads: a number for every file, and what each user may take out (M-033, M-034).
-- Run once, after schema.sql and audit-log.sql; safe to run again. Changes no existing data.
-- If it ran before members of an institution without a personal license were let in (version 1.33), run it again with orgs.sql.
-- It also closes log_export, the older record without a number and without a daily limit: run it again after audit-log.sql, which opens it.
-- Until it runs, the site works as before: files carry a visible line without a number, and nothing is blocked.
--
-- Limit, stated plainly: most files are made in the user's browser from data that user may already read. These rules
-- stop ordinary use and leave a record. They cannot stop a photo of the screen or someone who works around the site.
begin;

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

commit;

-- Check: both functions are there, and nobody is blocked yet.
select proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('export_start', 'admin_set_export_rules') order by 1;
select count(*) as users_with_limits from public.profiles where export_blocked <> '{}';
