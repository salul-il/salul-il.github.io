-- Lets a license include the topics vacation and tln (version 1.7). Run once, after version 1.7 is on the site; safe to run again.
-- schema.sql already includes this. Replaces one function only (its list of module names): no data or permission is touched.
-- Until it runs, only an admin can save results in these two topics.
begin;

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
              where m not in ('budget','mitar','staff','salary','strength','vacation','tln','vat','loan','dates','custom')) then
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
