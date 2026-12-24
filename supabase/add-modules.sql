-- Lets a license include the topics added in versions 1.7 and 1.11: vacation, tln, timetable and ofek.
-- Run once, BEFORE these versions are on the site; safe to run again. schema.sql already includes this.
-- Before, because the license form offers these modules, and saving a license with a module the database
-- does not know is refused. Running it early changes nothing for anyone.
-- Only the module list inside admin_set_license changes: the live function is read and the missing names are added
-- to it, so nothing else in it changes. No data or permission is touched.
-- Afterwards, tick the new modules in the license of each user who should be able to save in them.
begin;
do $$
declare
  f    regprocedure := 'public.admin_set_license(uuid, date, text[], jsonb, integer)'::regprocedure;
  src  text := pg_get_functiondef(f);
  list text := substring(src from 'm not in \(([^)]*)\)');
  add  text;
begin
  if list is null or position('''budget''' in list) = 0 then raise exception 'module list not found in admin_set_license'; end if;
  select string_agg(quote_literal(m) || ',', '' order by m) into add
    from unnest(array['vacation','tln','timetable','ofek']) m where position(quote_literal(m) in list) = 0;
  if add is null then return; end if;
  execute replace(src, 'm not in (' || list || ')', 'm not in (' || add || list || ')');
end $$;
commit;

-- Check: the list now has 13 names.
select substring(prosrc from 'm not in \(([^)]*)\)') as modules from pg_proc where oid = 'public.admin_set_license(uuid, date, text[], jsonb, integer)'::regprocedure;
