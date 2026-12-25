-- Owners, institutions, roles and invitations (M-061, M-109). Run once, after schema.sql, activity-log.sql and
-- audit-log.sql; safe to run again. Adds new tables and functions only: no existing table, row, account or
-- permission changes. The site's screens for it (assets/members.js) stay hidden until this is installed.
--
-- Rules enforced here, on the server:
--   * An owner (association) has institutions. A member of an institution reaches that institution only.
--     A member of an owner reaches the owner and every institution under it.
--   * manager:  everything in the licensed modules, and manages the staff there. Needs two-factor.
--     staff:    only the modules a manager listed, each for reading or for writing.
--     external: (payroll, accountant) reads the listed modules only, through org_open(), which logs every opening.
--               Needs two-factor.
--   * What anyone reaches is always the overlap of three things: the owner's license, the modules the owner gave
--     the institution, and the member's own list. Removing a module at the top removes it for everybody below.
--   * An institution's manager handles staff and external users. Only the owner's manager (or the system admin)
--     appoints an institution's manager, and only the system admin appoints an owner's manager.
--   * People join only by accepting an invitation sent to their own verified email address.
--   * Shared data is in org_items. The personal file (items) stays private to its user, as before.
begin;

-------------------------------------------------------------------------------
-- 1. Tables. Everything except org_items is changed only through the functions below.
-------------------------------------------------------------------------------
create table if not exists public.orgs (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('owner','institution')),
  parent           uuid references public.orgs(id) on delete restrict,
  name             text not null check (char_length(name) between 2 and 120),
  reg_no           text not null default '' check (reg_no ~ '^([0-9]{9})?$'),   -- association or company number
  code             text not null default '' check (code ~ '^([1-9][0-9]{0,8})?$'),  -- institution code, no leading zeros
  modules          text[] not null default '{}',
  license_until    date,                 -- an institution under an owner uses the owner's date
  max_institutions integer not null default 0  check (max_institutions between 0 and 200),
  max_members      integer not null default 10 check (max_members between 1 and 1000),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  check (kind = 'institution' or parent is null),
  check (kind = 'institution' or code = ''),
  check (parent is null or license_until is null)
);
create unique index if not exists orgs_parent_code on public.orgs (parent, code) where code <> '';

create table if not exists public.org_members (
  org_id      uuid not null references public.orgs(id) on delete restrict,
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        text not null check (role in ('manager','staff','external')),
  title       text not null default '' check (char_length(title) <= 80),   -- secretary, payroll... for display only
  perms       jsonb not null default '{}'::jsonb,                           -- {"budget":"read","staff":"write"}
  valid_until date,
  added_by    uuid,
  created_at  timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index if not exists org_members_user on public.org_members (user_id);

create table if not exists public.org_invites (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.orgs(id) on delete restrict,
  email        text not null check (email = lower(email) and char_length(email) between 5 and 254),
  role         text not null check (role in ('manager','staff','external')),
  title        text not null default '' check (char_length(title) <= 80),
  perms        jsonb not null default '{}'::jsonb,
  valid_until  date,
  invited_by   uuid,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  accepted_at  timestamptz,
  cancelled_at timestamptz
);
create unique index if not exists org_invites_open on public.org_invites (org_id, email)
  where accepted_at is null and cancelled_at is null;
create index if not exists org_invites_email on public.org_invites (email);

create table if not exists public.org_items (
  org_id     uuid not null references public.orgs(id) on delete restrict,
  key        text not null check (char_length(key) between 1 and 80),
  module     text not null,
  data       jsonb not null default '{}'::jsonb check (pg_column_size(data) < 20000),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (org_id, key)
);
create index if not exists org_items_module on public.org_items (org_id, module);

alter table public.orgs        enable row level security;
alter table public.orgs        force  row level security;
alter table public.org_members enable row level security;
alter table public.org_members force  row level security;
alter table public.org_invites enable row level security;
alter table public.org_invites force  row level security;
alter table public.org_items   enable row level security;
alter table public.org_items   force  row level security;
revoke all on public.orgs, public.org_members, public.org_invites, public.org_items from public, anon, authenticated;
grant select on public.orgs, public.org_members, public.org_invites to authenticated;
grant select, insert, update, delete on public.org_items to authenticated;

-------------------------------------------------------------------------------
-- 2. Who reaches what. Every rule below asks these functions, so there is one place to check.
-------------------------------------------------------------------------------
-- First line: keep equal to the list in admin_set_license (schema.sql). Second line: modules that exist only for
-- an organization and never in a personal license (requests.sql, org-vault.sql). org-vault.sql holds the same list.
create or replace function public.org_known_modules() returns text[]
language sql immutable set search_path = '' as $$
  select array['budget','mitar','strength','vacation','tln','staff','timetable','ofek','salary','docs','loan','vat','dates','custom',
               'expenses','upkeep','payees','team','budgets','transfers','schedule','pupils','myschedule','absences','forecasts','banks','fees'];
$$;

-- The signed-in user's memberships that count right now, spread over the institutions under an owner.
-- A manager or an external user counts only when signed in with two-factor.
create or replace function public.org_reach()
returns table (org_id uuid, via uuid, role text, perms jsonb)
language sql stable security definer set search_path = '' as $$
  select o.id, m.org_id, m.role, m.perms
    from public.org_members m
    join public.profiles u on u.id = m.user_id and u.status = 'approved'
    join public.orgs o on o.id = m.org_id or o.parent = m.org_id
    left join public.orgs p on p.id = o.parent
   where m.user_id = auth.uid()
     and public.mfa_ok()
     and o.active and coalesce(p.active, true)
     and (m.valid_until is null or m.valid_until >= public.today_il())
     and (m.role = 'staff' or coalesce(auth.jwt()->>'aal', '') = 'aal2');
$$;

-- What the signed-in user may do: one row for each organization and module, while the license is valid.
-- direct = may read the table itself; false = external only, and must use org_open().
create or replace function public.org_access()
returns table (org_id uuid, module text, can_write boolean, direct boolean)
language sql stable security definer set search_path = '' as $$
  select r.org_id, k.m,
         bool_or(r.role = 'manager' or (r.role = 'staff' and r.perms->>k.m = 'write')),
         bool_or(r.role <> 'external')
    from public.org_reach() r
    join public.orgs o on o.id = r.org_id
    left join public.orgs p on p.id = o.parent
    cross join lateral unnest(o.modules) as k(m)
   where (p.id is null or k.m = any (p.modules))
     and coalesce(p.license_until, o.license_until) >= public.today_il()
     and (r.role = 'manager' or r.perms->>k.m in ('read','write'))
   group by r.org_id, k.m;
$$;

-- Organizations whose members the signed-in user manages, and whether they may also appoint managers there.
create or replace function public.org_managed()
returns table (org_id uuid, appoints_managers boolean)
language sql stable security definer set search_path = '' as $$
  select o.id, true from public.orgs o where public.is_admin()
  union all
  select r.org_id, bool_or(r.via <> r.org_id)
    from public.org_reach() r
    join public.orgs o on o.id = r.org_id
    left join public.orgs p on p.id = o.parent
   where r.role = 'manager' and not public.is_admin()
     and coalesce(p.license_until, o.license_until) >= public.today_il()
   group by r.org_id;
$$;

drop policy if exists "orgs: members read" on public.orgs;
create policy "orgs: members read" on public.orgs for select to authenticated
  using (id in (select r.org_id from public.org_reach() r) or (select public.is_admin()));

drop policy if exists "members: read own or managed" on public.org_members;
create policy "members: read own or managed" on public.org_members for select to authenticated
  using ((user_id = (select auth.uid()) and (select public.mfa_ok()))
         or org_id in (select m.org_id from public.org_managed() m));

drop policy if exists "invites: managers read" on public.org_invites;
create policy "invites: managers read" on public.org_invites for select to authenticated
  using (org_id in (select m.org_id from public.org_managed() m));

drop policy if exists "org items: read"   on public.org_items;
drop policy if exists "org items: insert" on public.org_items;
drop policy if exists "org items: update" on public.org_items;
drop policy if exists "org items: delete" on public.org_items;
create policy "org items: read" on public.org_items for select to authenticated
  using ((org_id, module) in (select a.org_id, a.module from public.org_access() a where a.direct)
         or (select public.is_admin()));
create policy "org items: insert" on public.org_items for insert to authenticated
  with check ((org_id, module) in (select a.org_id, a.module from public.org_access() a where a.can_write));
create policy "org items: update" on public.org_items for update to authenticated
  using ((org_id, module) in (select a.org_id, a.module from public.org_access() a where a.can_write))
  with check ((org_id, module) in (select a.org_id, a.module from public.org_access() a where a.can_write));
create policy "org items: delete" on public.org_items for delete to authenticated
  using ((org_id, module) in (select a.org_id, a.module from public.org_access() a where a.can_write));

-- Who created and changed each row is set here, never taken from the browser.
create or replace function public.org_items_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := auth.uid();
    if (select count(*) from public.org_items where org_id = new.org_id) >= 20000 then
      raise exception 'row limit reached';
    end if;
  else
    if new.org_id <> old.org_id then
      raise exception 'a record cannot move to another organization' using errcode = '42501';
    end if;
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  return new;
end $$;
drop trigger if exists org_items_guard on public.org_items;
create trigger org_items_guard before insert or update on public.org_items
  for each row execute function public.org_items_guard();

-- Opens one module of one organization. External users have no other way in, and each opening is logged.
create or replace function public.org_open(target uuid, module_id text) returns setof public.org_items
language plpgsql security definer set search_path = '' as $$
declare d boolean;
begin
  select a.direct into d from public.org_access() a where a.org_id = target and a.module = module_id;
  if not found then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not d then
    perform public.audit_write('org_view', auth.uid(), null, jsonb_build_object('org', target, 'module', module_id));
  end if;
  return query select * from public.org_items i where i.org_id = target and i.module = module_id order by i.updated_at desc;
end $$;

-------------------------------------------------------------------------------
-- 3. Checks shared by the functions that change members. Not callable from the site.
-------------------------------------------------------------------------------
create or replace function public.org_check_modules(mods text[]) returns text[]
language plpgsql immutable set search_path = '' as $$
begin
  if not coalesce(mods, '{}') <@ public.org_known_modules() then
    raise exception 'unknown module';
  end if;
  return (select coalesce(array_agg(distinct m order by m), '{}') from unnest(coalesce(mods, '{}')) m);
end $$;

-- Refuses unless the caller may give this role here, and returns the list of modules in its clean form.
create or replace function public.org_check_grant(target uuid, new_role text, new_perms jsonb, until date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare top boolean; allowed text[]; p jsonb := coalesce(new_perms, '{}');
begin
  select m.appoints_managers into top from public.org_managed() m where m.org_id = target;
  if not found then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(new_role, '') not in ('manager','staff','external') then
    raise exception 'bad role';
  end if;
  if until < public.today_il() then
    raise exception 'bad date';
  end if;
  if new_role = 'manager' then
    if not top then
      raise exception 'only the level above appoints a manager' using errcode = '42501';
    end if;
    return '{}';
  end if;
  select case when o.parent is null then o.modules
              else array(select unnest(o.modules) intersect select unnest(q.modules)) end
    into allowed from public.orgs o left join public.orgs q on q.id = o.parent where o.id = target;
  if jsonb_typeof(p) <> 'object' or p = '{}' then
    raise exception 'choose at least one module';
  end if;
  if exists (select 1 from jsonb_each(p) e
              where not (e.key = any (allowed)) or e.value not in ('"read"', '"write"')
                 or (new_role = 'external' and e.value <> '"read"')) then
    raise exception 'module or permission not allowed' using errcode = '42501';
  end if;
  return p;
end $$;

-- Members and open invitations of the whole tree (owner and its institutions) against the license.
-- Locks the top organization, so two invitations at the same moment cannot pass the limit together.
create or replace function public.org_check_quota(target uuid, adding integer) returns void
language plpgsql security definer set search_path = '' as $$
declare root uuid; cap integer; used integer;
begin
  select coalesce(parent, id) into root from public.orgs where id = target;
  select max_members into cap from public.orgs where id = root for update;
  select (select count(*) from public.org_members m join public.orgs o on o.id = m.org_id where root in (o.id, o.parent))
       + (select count(*) from public.org_invites i join public.orgs o on o.id = i.org_id
           where root in (o.id, o.parent) and i.accepted_at is null and i.cancelled_at is null and i.expires_at > now())
    into used;
  if used + adding > cap then
    raise exception 'member quota reached' using errcode = '42501';
  end if;
end $$;

-- Someone who stops managing cannot leave open invitations behind.
create or replace function public.org_drop_invites_of(member uuid, target uuid) returns void
language sql security definer set search_path = '' as $$
  update public.org_invites i set cancelled_at = now()
   where i.invited_by = member and i.accepted_at is null and i.cancelled_at is null
     and i.org_id in (select o.id from public.orgs o where target in (o.id, o.parent));
$$;

-------------------------------------------------------------------------------
-- 4. Opening organizations
-------------------------------------------------------------------------------
-- System admin: open or change an owner or an institution, with its license. target = null opens a new one.
create or replace function public.admin_save_org(target uuid, org_kind text, org_parent uuid, org_name text,
  org_reg_no text, org_code text, mods text[], until date, max_inst integer, max_memb integer, is_active boolean)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare res uuid; clean text[] := public.org_check_modules(mods);
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  if org_parent is not null and not exists (select 1 from public.orgs where id = org_parent and kind = 'owner') then
    raise exception 'an institution can only be under an owner';
  end if;
  if org_parent is null and (until is null or until > public.today_il() + 3650) then
    raise exception 'bad date';
  end if;
  if target is null then
    insert into public.orgs (kind, parent, name, reg_no, code, modules, license_until, max_institutions, max_members, active)
    values (org_kind, org_parent, btrim(org_name), coalesce(org_reg_no, ''), ltrim(coalesce(org_code, ''), '0'), clean,
            case when org_parent is null then until end, coalesce(max_inst, 0), coalesce(max_memb, 10), coalesce(is_active, true))
    returning id into res;
  else
    update public.orgs
       set parent = org_parent, name = btrim(org_name), reg_no = coalesce(org_reg_no, ''),
           code = ltrim(coalesce(org_code, ''), '0'), modules = clean,
           license_until = case when org_parent is null then until end,
           max_institutions = coalesce(max_inst, max_institutions), max_members = coalesce(max_memb, max_members),
           active = coalesce(is_active, active)
     where id = target and kind = org_kind returning id into res;
    if res is null then raise exception 'no such organization'; end if;
  end if;
  return res;
end $$;

-- Owner's manager: add an institution, up to the number in the license.
create or replace function public.org_add_institution(owner_id uuid, org_name text, org_code text, mods text[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare o public.orgs%rowtype; res uuid; clean text[] := public.org_check_modules(mods);
begin
  if not exists (select 1 from public.org_managed() m where m.org_id = owner_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into o from public.orgs where id = owner_id and kind = 'owner' for update;
  if not found then raise exception 'an institution can only be under an owner'; end if;
  if (select count(*) from public.orgs where parent = owner_id) >= o.max_institutions then
    raise exception 'institution quota reached' using errcode = '42501';
  end if;
  if not clean <@ o.modules then
    raise exception 'module not licensed' using errcode = '42501';
  end if;
  insert into public.orgs (kind, parent, name, code, modules)
  values ('institution', owner_id, btrim(org_name), ltrim(coalesce(org_code, ''), '0'), clean) returning id into res;
  return res;
end $$;

-- Owner's manager: which modules an institution has.
create or replace function public.org_set_modules(target uuid, mods text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare clean text[] := public.org_check_modules(mods);
begin
  if not exists (select 1 from public.org_managed() m join public.orgs o on o.id = m.org_id
                  where m.org_id = target and m.appoints_managers and o.parent is not null) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not clean <@ (select p.modules from public.orgs o join public.orgs p on p.id = o.parent where o.id = target) then
    raise exception 'module not licensed' using errcode = '42501';
  end if;
  update public.orgs set modules = clean where id = target;
end $$;

-------------------------------------------------------------------------------
-- 5. Members
-------------------------------------------------------------------------------
-- Names and emails of the members, for whoever manages them (profiles itself stays closed).
create or replace function public.org_list_members(target uuid)
returns table (user_id uuid, email text, full_name text, role text, title text, perms jsonb, valid_until date, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.org_managed() m where m.org_id = target) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select m.user_id, p.email, p.full_name, m.role, m.title, m.perms, m.valid_until, m.created_at
                 from public.org_members m join public.profiles p on p.id = m.user_id
                where m.org_id = target order by m.created_at;
end $$;

create or replace function public.org_set_member(target uuid, member uuid, new_role text, new_title text, new_perms jsonb, until date)
returns void
language plpgsql security definer set search_path = '' as $$
declare was text; clean jsonb := public.org_check_grant(target, new_role, new_perms, until);
begin
  if member = auth.uid() then
    raise exception 'you cannot change your own permissions' using errcode = '42501';
  end if;
  select role into was from public.org_members where org_id = target and user_id = member for update;
  if not found then raise exception 'no such member'; end if;
  if was = 'manager' and not (select m.appoints_managers from public.org_managed() m where m.org_id = target) then
    raise exception 'only the level above changes a manager' using errcode = '42501';
  end if;
  update public.org_members set role = new_role, title = left(btrim(coalesce(new_title, '')), 80), perms = clean, valid_until = until
   where org_id = target and user_id = member;
  if was = 'manager' and new_role <> 'manager' then
    perform public.org_drop_invites_of(member, target);
  end if;
end $$;

create or replace function public.org_remove_member(target uuid, member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare was text; top boolean;
begin
  select m.appoints_managers into top from public.org_managed() m where m.org_id = target;
  if not found or member = auth.uid() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select role into was from public.org_members where org_id = target and user_id = member for update;
  if not found then raise exception 'no such member'; end if;
  if was = 'manager' and not top then
    raise exception 'only the level above removes a manager' using errcode = '42501';
  end if;
  delete from public.org_members where org_id = target and user_id = member;
  perform public.org_drop_invites_of(member, target);
end $$;

-------------------------------------------------------------------------------
-- 6. Invitations. The email holds no secret: it only points to the site. Joining needs an account whose
--    own verified address is the invited one, so a forwarded email is useless to anyone else.
-------------------------------------------------------------------------------
create or replace function public.org_send_invite(invite uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare i public.org_invites%rowtype; api_key text; sender text; site text; org text; who text; html text;
begin
  select * into i from public.org_invites where id = invite;
  -- Both names were typed by customers, and this mail carries the system's address: nothing in them may turn into a link.
  select regexp_replace(name, '[.:/\\@[:cntrl:]]+', ' ', 'g') into org from public.orgs where id = i.org_id;
  select nullif(btrim(regexp_replace(full_name, '[.:/\\@[:cntrl:]]+', ' ', 'g')), '') into who from public.profiles where id = i.invited_by;
  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'mosdit_brevo_api_key';
  select decrypted_secret into sender  from vault.decrypted_secrets where name = 'mosdit_notify_sender';
  select decrypted_secret into site    from vault.decrypted_secrets where name = 'mosdit_site_url';
  if coalesce(api_key, '') = '' or coalesce(sender, '') = '' or coalesce(site, '') = '' then return false; end if;
  html := '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px">'
       || '<h2 style="color:#0e1726">הזמנה להצטרף למערכת מוסדית</h2>'
       || '<p>' || public.html_escape(coalesce(who, 'מנהל המערכת')) || ' מזמין אותך להצטרף אל <b>' || public.html_escape(org) || '</b> במערכת מוסדית.</p>'
       || '<p>נכנסים או נרשמים עם כתובת המייל הזו בדיוק, ומאשרים את ההזמנה. ההזמנה בתוקף עד '
       || to_char(i.expires_at at time zone 'Asia/Jerusalem', 'DD/MM/YYYY') || '.</p>'
       || '<p><a href="' || public.html_escape(site) || '" style="background:#0f766e;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">כניסה למוסדית</a></p>'
       || '<p style="color:#666;font-size:13px">אם ההזמנה לא מוכרת לך, אפשר להתעלם מהמייל. בלי אישור שלך לא קורה דבר.</p></div>';
  perform net.http_post(
    url     := 'https://api.brevo.com/v3/smtp/email',
    headers := jsonb_build_object('api-key', api_key, 'Content-Type', 'application/json', 'Accept', 'application/json'),
    body    := jsonb_build_object(
                 'sender',      jsonb_build_object('name', 'מוסדית', 'email', sender),
                 'to',          jsonb_build_array(jsonb_build_object('email', i.email)),
                 'subject',     'הזמנה להצטרף למערכת מוסדית',
                 'htmlContent', html));
  return true;
exception when others then
  raise warning 'Mosdit invitation email failed: %', sqlerrm;
  return false;
end $$;

-- Returns {"id":…, "emailed":true|false}. The answer is the same whether or not the address has an account.
create or replace function public.org_invite(target uuid, to_email text, new_role text, new_title text, new_perms jsonb, until date)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e text := lower(btrim(coalesce(to_email, ''))); clean jsonb; res uuid; root uuid;
begin
  clean := public.org_check_grant(target, new_role, new_perms, until);
  if e !~ '^[^@[:space:]<>",;]+@[^@[:space:]<>",;]+\.[^@[:space:]<>",;]+$' or char_length(e) > 254 then
    raise exception 'bad email';
  end if;
  if exists (select 1 from public.org_members m join auth.users u on u.id = m.user_id
              where m.org_id = target and lower(u.email) = e) then
    raise exception 'already a member';
  end if;
  update public.org_invites set cancelled_at = now()   -- inviting again replaces the previous invitation
   where org_id = target and email = e and accepted_at is null and cancelled_at is null;
  perform public.org_check_quota(target, 1);
  select coalesce(parent, id) into root from public.orgs where id = target;
  if not public.is_admin() and (select count(*) from public.org_invites i join public.orgs o on o.id = i.org_id
       where root in (o.id, o.parent) and i.created_at > now() - interval '1 day') >= 50 then
    raise exception 'too many invitations today' using errcode = '42501';
  end if;
  if not public.is_admin() and (select count(*) from public.org_invites i join public.orgs o on o.id = i.org_id
       where root in (o.id, o.parent) and i.email = e and i.created_at > now() - interval '1 day') >= 5 then
    raise exception 'address invited too often today' using errcode = '42501';
  end if;
  insert into public.org_invites (org_id, email, role, title, perms, valid_until, invited_by)
  values (target, e, new_role, left(btrim(coalesce(new_title, '')), 80), clean, until, auth.uid()) returning id into res;
  return jsonb_build_object('id', res, 'emailed', public.org_send_invite(res));
end $$;

-- The signed-in user's own verified address, or null.
create or replace function public.org_my_email() returns text
language sql stable security definer set search_path = '' as $$
  select lower(email) from auth.users where id = auth.uid() and email_confirmed_at is not null and public.mfa_ok();
$$;

create or replace function public.org_my_invites()
returns table (id uuid, org_name text, role text, title text, perms jsonb, invited_by text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, o.name, i.role, i.title, i.perms, coalesce(p.full_name, ''), i.expires_at
    from public.org_invites i
    join public.orgs o on o.id = i.org_id and o.active
    left join public.profiles p on p.id = i.invited_by
   where i.email = public.org_my_email()
     and i.accepted_at is null and i.cancelled_at is null and i.expires_at > now()
   order by i.created_at;
$$;

-- Joining also approves a new account, without a personal license: it opens the organization only.
-- An account the system admin blocked, or approved once and then suspended, is not reopened this way.
create or replace function public.org_accept_invite(invite uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare i public.org_invites%rowtype; u public.profiles%rowtype;
begin
  select * into i from public.org_invites where id = invite and email = public.org_my_email() for update;
  if not found or i.accepted_at is not null or i.cancelled_at is not null or i.expires_at <= now() then
    raise exception 'invitation not found or expired' using errcode = '42501';
  end if;
  if not exists (select 1 from public.orgs o left join public.orgs p on p.id = o.parent
                  where o.id = i.org_id and o.active and coalesce(p.active, true)
                    and coalesce(p.license_until, o.license_until) >= public.today_il()) then
    raise exception 'organization not active' using errcode = '42501';
  end if;
  -- The person who sent it must still be allowed to: an admin, or a manager of this organization or of its owner.
  if not exists (select 1 from public.profiles s where s.id = i.invited_by and s.status = 'approved' and (s.role = 'admin'
       or exists (select 1 from public.org_members m
                   where m.user_id = s.id and m.role = 'manager' and (m.valid_until is null or m.valid_until >= public.today_il())
                     and m.org_id in (select o.id from public.orgs o where o.id = i.org_id
                                      union select o.parent from public.orgs o where o.id = i.org_id)))) then
    raise exception 'invitation not found or expired' using errcode = '42501';
  end if;
  select * into u from public.profiles where id = auth.uid() for update;
  if not found or u.status = 'blocked' or (u.status = 'pending' and u.approved_at is not null) then
    raise exception 'account not allowed' using errcode = '42501';
  end if;
  update public.org_invites set accepted_at = now() where id = i.id;
  perform public.org_check_quota(i.org_id, 1);
  insert into public.org_members (org_id, user_id, role, title, perms, valid_until, added_by)
  values (i.org_id, auth.uid(), i.role, i.title, i.perms, i.valid_until, i.invited_by);
  if u.status = 'pending' then
    update public.profiles set status = 'approved', approved_at = now(), approved_by = i.invited_by where id = u.id;
  end if;
  return i.org_id;
end $$;

-- Withdrawn by a manager, or declined by the person invited.
create or replace function public.org_cancel_invite(invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.org_invites i set cancelled_at = now()
   where i.id = invite and i.accepted_at is null and i.cancelled_at is null
     and (i.email = public.org_my_email()
          or exists (select 1 from public.org_managed() m where m.org_id = i.org_id
                      and (m.appoints_managers or i.role <> 'manager')));
  if not found then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end $$;

-- An invited person is not a join request: the system admin gets no email about them.
-- ('epoch' also keeps them out of the hourly count in notify_admin_new_request.)
create or replace function public.org_skip_request_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.notified_at is null and exists (select 1 from public.org_invites
       where email = lower(new.email) and accepted_at is null and cancelled_at is null and expires_at > now()) then
    new.notified_at := 'epoch';
  end if;
  return new;
end $$;
drop trigger if exists org_skip_request_notice on public.profiles;
create trigger org_skip_request_notice before insert on public.profiles
  for each row execute function public.org_skip_request_notice();

-- What the site needs to know about the signed-in user, in one call: may they manage, are they invited, and is
-- two-factor missing. Works for an account that is still waiting for approval, which may have an invitation.
-- used = members and open invitations of the whole tree, the same count that org_check_quota() limits.
create or replace function public.org_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'member', public.mfa_ok() and exists (select 1 from public.org_members m where m.user_id = auth.uid()),
    'need_2fa', public.mfa_ok() and coalesce(auth.jwt()->>'aal', '') <> 'aal2' and exists (
       select 1 from public.org_members m
         join public.profiles u on u.id = m.user_id and u.status = 'approved'
         join public.orgs o on o.id = m.org_id and o.active
         left join public.orgs q on q.id = o.parent
        where m.user_id = auth.uid() and m.role <> 'staff' and (m.valid_until is null or m.valid_until >= public.today_il())
          -- nothing to say when two-factor would open nothing: the license ended, the owner is closed, or it has none of the external's fields
          and (m.role = 'manager' or exists (select 1 from unnest(o.modules) k(x) where m.perms ? k.x and (q.id is null or k.x = any (q.modules))))
          and coalesce(q.active, true) and coalesce(q.license_until, o.license_until) >= public.today_il()),
    'invites', (select coalesce(jsonb_agg(to_jsonb(i)), '[]') from public.org_my_invites() i),
    'orgs', (select coalesce(jsonb_agg(jsonb_build_object(
         'id', o.id, 'kind', o.kind, 'parent', o.parent, 'name', o.name, 'reg_no', o.reg_no, 'code', o.code,
         'modules', o.modules, 'until', coalesce(q.license_until, o.license_until), 'max_institutions', o.max_institutions,
         'max_members', coalesce(q.max_members, o.max_members), 'active', o.active, 'top', g.appoints_managers,
         'used', (select count(*) from public.org_members m join public.orgs t on t.id = m.org_id
                   where coalesce(o.parent, o.id) in (t.id, t.parent))
               + (select count(*) from public.org_invites i join public.orgs t on t.id = i.org_id
                   where coalesce(o.parent, o.id) in (t.id, t.parent)
                     and i.accepted_at is null and i.cancelled_at is null and i.expires_at > now()))
         order by coalesce(q.name, o.name), coalesce(o.parent, o.id), o.parent nulls first, o.name), '[]')
       from public.org_managed() g join public.orgs o on o.id = g.org_id left join public.orgs q on q.id = o.parent));
$$;

-------------------------------------------------------------------------------
-- 7. Audit log: every change to organizations, members, invitations and shared records.
--    As in audit-log.sql: ids, roles, modules and field names, never the names or values that were typed.
-------------------------------------------------------------------------------
create or replace function public.audit_orgs() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o jsonb; n jsonb; r jsonb; info jsonb; act text; tgt uuid; mail text;
begin
  o := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r := coalesce(n, o);
  act := case tg_op when 'INSERT' then 'add' when 'UPDATE' then 'change' else 'delete' end;
  if tg_table_name = 'org_items' then
    if tg_op = 'UPDATE' and old.data = new.data and old.module = new.module and old.key = new.key then return null; end if;
    info := jsonb_build_object('org', r->'org_id', 'module', r->'module', 'key', r->'key');
    if tg_op = 'UPDATE' then
      info := info || jsonb_build_object('fields', (
        select coalesce(jsonb_agg(left(k, 40)), '[]') from (
          select k from (select jsonb_object_keys(old.data || new.data) k) a
           where old.data->k is distinct from new.data->k order by k limit 20) b));
    end if;
    act := 'org_item_' || act;
  else
    select jsonb_object_agg(k, case tg_op when 'UPDATE' then jsonb_build_array(o->k, n->k) else r->k end) into info
      from unnest(array['kind','parent','modules','license_until','max_institutions','max_members','active',
                        'role','perms','valid_until','accepted_at','cancelled_at']) k
     where r ? k and (tg_op <> 'UPDATE' or o->k is distinct from n->k);
    if info is null then
      if tg_op = 'UPDATE' and o = n then return null; end if;
      info := '{}';   -- only a name, a code or a title changed
    end if;
    info := info || jsonb_build_object('org', coalesce(r->'org_id', r->'id'));
    act  := case tg_table_name when 'orgs' then 'org_' when 'org_members' then 'member_' else 'invite_' end || act;
    tgt  := (r->>'user_id')::uuid;
    mail := r->>'email';
  end if;
  perform public.audit_write(act, tgt, mail, info);
  return null;
end $$;
drop trigger if exists audit_orgs on public.orgs;
create trigger audit_orgs after insert or update or delete on public.orgs for each row execute function public.audit_orgs();
drop trigger if exists audit_orgs on public.org_members;
create trigger audit_orgs after insert or update or delete on public.org_members for each row execute function public.audit_orgs();
drop trigger if exists audit_orgs on public.org_invites;
create trigger audit_orgs after insert or update or delete on public.org_invites for each row execute function public.audit_orgs();
drop trigger if exists audit_orgs on public.org_items;
create trigger audit_orgs after insert or update or delete on public.org_items for each row execute function public.audit_orgs();

-------------------------------------------------------------------------------
-- 8. Permissions: nothing for visitors, and the internal helpers for nobody
-------------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and (p.proname like 'org\_%' or p.proname in ('admin_save_org', 'audit_orgs')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('org_reach','org_access','org_managed','org_open','org_known_modules','admin_save_org',
                     'org_add_institution','org_set_modules','org_list_members','org_set_member','org_remove_member',
                     'org_invite','org_my_invites','org_state','org_accept_invite','org_cancel_invite') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

commit;

-- Check: anon is false everywhere; authenticated is false for the seven internal helpers and the triggers.
select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated
  from pg_proc p where p.pronamespace = 'public'::regnamespace
   and (p.proname like 'org\_%' or p.proname in ('admin_save_org', 'audit_orgs')) order by 3, 1;
