-- Technical errors that happened in users' browsers, so the admin hears about a broken screen before a customer
-- calls (version 1.5.9). Run once, after schema.sql; safe to run again. The site works without it: until it is
-- run, errors are simply not recorded.
-- No personal data: there is no user, email or address here, only the version, the screen, the place in the code
-- and the error text, after removing numbers, addresses, quoted text and Hebrew. Equal errors share one row
-- with a counter, and rows untouched for 90 days are deleted.
begin;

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
  -- quoted text may be the user's: from the first quote to the last, or to the end when it was cut. An apostrophe in a word stays
  m := regexp_replace(regexp_replace(m, '".*"', chr(1), 'g'), '".*$', chr(1));
  m := regexp_replace(regexp_replace(m, '`.*`', chr(1), 'g'), '`.*$', chr(1));
  m := regexp_replace(regexp_replace(m, '(^|[^A-Za-z])''.*''', '\1' || chr(1), 'g'), '(^|[^A-Za-z])''[^'']*$', '\1' || chr(1));
  m := regexp_replace(m, '[^ -~]+', '~', 'g');            -- Hebrew and anything that is not plain English
  m := left(regexp_replace(m, '[0-9]+', '#', 'g'), 200);  -- amounts, id numbers
  if btrim(m) = '' then return; end if;
  k := md5(concat_ws('|', v, s, p, m));
  -- one screen cannot fill the list: after 40 different errors the rest are only counted, in one row
  if not exists (select 1 from public.client_errors where id = k)
     and (select count(*) from public.client_errors e where e.version = v and e.screen = s) >= 40 then
    p := 'more'; m := 'More errors'; k := md5(concat_ws('|', v, s, p, m));
  end if;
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

commit;
