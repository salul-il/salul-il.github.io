-- Lets a regular licensed user save in every topic of the site (version 1.5.5). Run once; safe to run again.
-- schema.sql already includes all of this. Replaces two functions only: no data or permission is touched.
-- Before: tasks, mitar, staff, salary and budget were refused for everyone who is not an admin.
begin;

-- Tasks are not a module: every licensed user has them. A budget without an institution code is accepted,
-- because the site does not ask for the institution yet; a code that is sent must be in the license.
create or replace function public.items_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r text; mods text[]; insts jsonb; m text;
begin
  new.updated_at := now();
  select role, modules, institutions into r, mods, insts from public.profiles where id = new.user_id;
  if coalesce(r, '') <> 'admin' and new.kind <> 'task' then
    m := case when new.kind = 'topic' or coalesce(new.data->>'topic', '') like 't-%' then 'custom'
              else coalesce(new.data->>'topic', '') end;
    if not (m = any(coalesce(mods, '{}'))) then
      raise exception 'module not licensed' using errcode = '42501';
    end if;
    if m = 'budget' and new.kind = 'calc' and coalesce(new.data->>'inst', '') <> '' and not exists (
         select 1 from jsonb_array_elements(coalesce(insts, '[]')) e
          where e->>'code' = ltrim(new.data->>'inst', '0')) then
      raise exception 'institution not licensed' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.items where user_id = new.user_id) >= 3000 then
    raise exception 'row limit reached';
  end if;
  return new;
end $$;

-- Module names are the topic ids in assets/app.js.
create or replace function public.admin_set_license(target uuid, until date, mods text[], insts jsonb, max_inst integer) returns void
language plpgsql security definer set search_path = '' as $$
declare clean jsonb;
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  if until is null or until > public.today_il() + 3650 then
    raise exception 'bad date';
  end if;
  if exists (select 1 from unnest(coalesce(mods, '{}')) m
              where m not in ('budget','mitar','staff','salary','strength','vat','loan','dates','custom')) then
    raise exception 'unknown module';
  end if;
  if jsonb_typeof(coalesce(insts, '[]')) <> 'array' or jsonb_array_length(coalesce(insts, '[]')) > 200 then
    raise exception 'bad institutions';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(insts, '[]')) e
              where coalesce(e->>'code', '') !~ '^[0-9]{1,9}$'
                 or coalesce(e->>'amuta', '') !~ '^([0-9]{9})?$') then
    raise exception 'bad institution code or association number';
  end if;
  select coalesce(jsonb_agg(x order by x->>'amuta', x->>'code'), '[]') into clean from (
    select distinct on (ltrim(e->>'code', '0'))
           jsonb_build_object('amuta',      coalesce(e->>'amuta', ''),
                              'amuta_name', left(btrim(coalesce(e->>'amuta_name', '')), 120),
                              'code',       ltrim(e->>'code', '0'),
                              'name',       left(btrim(coalesce(e->>'name', '')), 120)) x
      from jsonb_array_elements(coalesce(insts, '[]')) e
     order by ltrim(e->>'code', '0')) s;
  update public.profiles
     set license_until = until,
         modules       = (select coalesce(array_agg(distinct m order by m), '{}') from unnest(coalesce(mods, '{}')) m),
         institutions  = clean,
         max_institutions = greatest(0, least(coalesce(max_inst, 0), 200))
   where id = target;
end $$;

commit;
