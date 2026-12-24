-- Explanations for each screen, the information center, the yearly calendar and the help page
-- (M-125, M-173, M-128, M-115). Run after schema.sql and audit-log.sql; safe to run again.
-- THE TEXTS ARE NOT HERE. This repository is public, and every item is internal until the admin exposes it.
-- The texts are loaded into the database from a file kept outside the repository.
-- The site works without this file: the new screens simply do not appear.
begin;

create table if not exists public.site_content (
  key        text primary key check (key ~ '^[a-z0-9][a-z0-9:_-]{1,79}$'),
  kind       text not null check (kind in ('screen','info','date','faq')),
  data       jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 20000),
  status     text not null default 'unverified' check (status in ('verified','partial','unverified')),
  visible    boolean not null default false,          -- false = internal: only the admin can read it
  note       text not null default '' check (char_length(note) <= 2000),   -- for the admin, never sent to clients
  sort       integer not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.site_content enable row level security;
alter table public.site_content force row level security;
revoke all on public.site_content from anon, authenticated;
-- "note" and "visible" are left out on purpose, so a client cannot read the admin's notes.
grant select (key, kind, data, status, sort) on public.site_content to authenticated;

-- Everyone, the admin included, reads only exposed items here. The admin reads the rest through admin_list_content().
drop policy if exists "content: approved users read exposed items" on public.site_content;
create policy "content: approved users read exposed items" on public.site_content for select to authenticated
  using (visible and (select public.is_approved()));
drop policy if exists "content: require 2FA when enabled" on public.site_content;
create policy "content: require 2FA when enabled" on public.site_content as restrictive for select to authenticated
  using ((select public.mfa_ok()));

create or replace function public.admin_list_content() returns setof public.site_content
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  return query select * from public.site_content order by kind, sort, key;
end $$;

-- Add or edit an item. Exposure is not touched here: a new item is always internal.
create or replace function public.admin_save_content(item_key text, item_kind text, item_data jsonb, item_status text, item_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  insert into public.site_content as c (key, kind, data, status, note, sort)
  values (item_key, item_kind, item_data, item_status, coalesce(item_note, ''), 1000)
  on conflict (key) do update
    set data = excluded.data, status = excluded.status, note = excluded.note, updated_at = now()
    where c.kind = excluded.kind;
  if not found then raise exception 'wrong kind for this key'; end if;
end $$;

create or replace function public.admin_expose_content(item_key text, expose boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  update public.site_content set visible = expose, updated_at = now() where key = item_key;
  if not found then raise exception 'no such item'; end if;
end $$;

create or replace function public.admin_delete_content(item_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  delete from public.site_content where key = item_key;
end $$;

-- Audit log: which item and what happened to it, never the text. Loading the texts from the SQL editor is not logged.
create or replace function public.audit_content() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.site_content%rowtype;
begin
  if auth.uid() is null then return null; end if;
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  perform public.audit_write(
    case when tg_op = 'INSERT' then 'content_add' when tg_op = 'DELETE' then 'content_delete'
         when old.visible is distinct from new.visible then case when new.visible then 'content_expose' else 'content_hide' end
         else 'content_change' end,
    null, null, jsonb_build_object('content', r.key));
  return null;
end $$;
drop trigger if exists audit_content on public.site_content;
create trigger audit_content after insert or update or delete on public.site_content
  for each row execute function public.audit_content();

revoke all on function public.audit_content() from public, anon, authenticated;
revoke all on function public.admin_list_content() from public, anon;
revoke all on function public.admin_save_content(text, text, jsonb, text, text) from public, anon;
revoke all on function public.admin_expose_content(text, boolean) from public, anon;
revoke all on function public.admin_delete_content(text) from public, anon;
grant execute on function public.admin_list_content() to authenticated;
grant execute on function public.admin_save_content(text, text, jsonb, text, text) to authenticated;
grant execute on function public.admin_expose_content(text, boolean) to authenticated;
grant execute on function public.admin_delete_content(text) to authenticated;

commit;

-- Check: how many items of each kind, and how many of them clients can see.
select kind, count(*) as items, count(*) filter (where visible) as exposed from public.site_content group by kind order by kind;
