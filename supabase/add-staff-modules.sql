-- Lets a license include the timetable and Ofek Hadash topics (version 1.10). Run once; safe to run again.
-- schema.sql already includes this. Only the module list inside admin_set_license changes: the live function is read
-- and the two names are added to it, so modules that other updates added to the list stay. No data is touched.
-- Afterwards, tick the new modules in the license of each user who should be able to save in them.
begin;
do $$
declare
  f   regprocedure := 'public.admin_set_license(uuid, date, text[], jsonb, integer)'::regprocedure;
  src text := pg_get_functiondef(f);
begin
  if position('''timetable''' in src) > 0 then return; end if;
  if position('''staff'',' in src) = 0 then raise exception 'module list not found in admin_set_license'; end if;
  execute replace(src, '''staff'',', '''staff'',''timetable'',''ofek'',');
end $$;
commit;
