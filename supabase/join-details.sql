-- Join details for people who first come in with Google (version 1.6). Run once, AFTER version 1.6 of the site
-- is live; safe to run again. schema.sql already includes all of this. No table, row or existing permission changes.
-- Before: the admin got an email with only a name and an address, before the person could fill in anything.
begin;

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

commit;

-- Check: one row, authenticated = true, anon = false.
select has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       has_function_privilege('anon', p.oid, 'execute') as anon
  from pg_proc p where p.oid = 'public.complete_join_request(text,text,text,text,text)'::regprocedure;
