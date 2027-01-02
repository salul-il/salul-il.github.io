-- Linked forms: which spreadsheet of Google a user may open through Mosdit (the module "חיבור טפסים").
-- Run after schema, account-data. Safe to run again. Nothing appears on the site until a row is added to form_links.
--
-- What is kept here: whose link it is, a title, and the number of the spreadsheet. The names and the amounts stay in the
-- spreadsheet: the Edge Function forms-link (supabase/functions/forms-link) reads them when the screen asks, and keeps nothing.
-- The permission is for a user and not for a role: another admin does not see the link and cannot open it.
--
-- To open the module for a user (by hand, in the SQL Editor; the number is in the address of the spreadsheet):
--   insert into public.form_links (user_id, title, sheet, can_write)
--     select id, 'TITLE', 'NUMBER', true from auth.users where email = 'ADDRESS';
-- Before adding one, check that the spreadsheet belongs to that person: whoever is linked sees all of it.
-- To close at once:  update public.form_links set active = false;
-- To undo:  drop function public.form_links_mine(), public.form_link_open(uuid, text);  drop table public.form_link_writes, public.form_links;
begin;

create table if not exists public.form_links (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  title      text not null check (length(title) between 1 and 80),
  sheet      text not null check (sheet ~ '^[A-Za-z0-9_-]{20,100}$'),
  can_write  boolean not null default false,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, sheet)
);
-- When something was changed in a spreadsheet from here, and what kind of change. No name and no amount.
create table if not exists public.form_link_writes (
  id      bigint generated always as identity primary key,
  link    uuid not null references public.form_links (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  at      timestamptz not null default now(),
  act     text not null
);
create index if not exists form_link_writes_user on public.form_link_writes (user_id, at);

alter table public.form_links       enable row level security;
alter table public.form_links       force  row level security;
alter table public.form_link_writes enable row level security;
alter table public.form_link_writes force  row level security;
revoke all on public.form_links, public.form_link_writes from public, anon, authenticated, service_role;

-- The links of the signed-in user, for the menu. Empty for everybody else.
create or replace function public.form_links_mine() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'can_write', l.can_write) order by l.title, l.id), '[]')
    from public.form_links l
   where l.user_id = auth.uid() and l.active and public.is_approved() and public.mfa_ok();
$$;

-- Asked by the Edge Function, in the name of the signed-in user, before every reading and every change.
-- act: read, or the kind of change. A change is written down, and there is a limit for a day.
create or replace function public.form_link_open(link_id uuid, act text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.form_links;
begin
  select * into l from public.form_links x where x.id = link_id and x.user_id = auth.uid() and x.active;
  if l.id is null or not public.is_approved() or not public.mfa_ok() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if act <> 'read' then
    if not l.can_write then raise exception 'not allowed' using errcode = '42501'; end if;
    if act not in ('pay-add','pay-set','pay-del','extra-add','extra-set','extra-del','holiday') or act is null then raise exception 'bad request'; end if;
    perform pg_advisory_xact_lock(hashtextextended('form_link:' || l.user_id, 0));
    if (select count(*) from public.form_link_writes w where w.user_id = l.user_id and w.at > now() - interval '1 day') >= 500 then
      raise exception 'daily limit reached';
    end if;
    insert into public.form_link_writes (link, user_id, act) values (l.id, l.user_id, act);
  end if;
  return jsonb_build_object('sheet', l.sheet, 'can_write', l.can_write);
end $$;

revoke all on function public.form_links_mine(), public.form_link_open(uuid, text) from public, anon;
grant execute on function public.form_links_mine(), public.form_link_open(uuid, text) to authenticated;
commit;
