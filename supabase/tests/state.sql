-- A fingerprint of the structure of the public schema: one line for each kind of object. Reads only, no data.
-- The same lines on two databases mean the same tables, permissions, policies, functions and daily jobs.
-- Left out: strength_calc and rls_auto_enable, which exist on the live database and not in this repository.
with o as (
  select 'columns' k, c.relname||'.'||a.attname n, concat_ws('|', format_type(a.atttypid, a.atttypmod), a.attnotnull, pg_get_expr(d.adbin, d.adrelid), a.attidentity::text) v
    from pg_attribute a join pg_class c on c.oid = a.attrelid left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','v','p') and a.attnum > 0 and not a.attisdropped
  union all select 'tables', relname, concat_ws('|', relkind::text, relrowsecurity, relforcerowsecurity) from pg_class
    where relnamespace = 'public'::regnamespace and relkind in ('r','v','S','p')
  union all select 'table grants', c.relname||'.'||r.rolname||'.'||p.p, has_table_privilege(r.oid, c.oid, p.p)::text from pg_class c, pg_roles r, unnest(array['select','insert','update','delete','truncate','references','trigger']) p(p)
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','v','p') and r.rolname in ('anon','authenticated')
  union all select 'column grants', c.relname||'.'||a.attname, array_to_string(array(select x::text from unnest(a.attacl) x order by x::text), ' ') from pg_attribute a join pg_class c on c.oid = a.attrelid
    where c.relnamespace = 'public'::regnamespace and a.attacl is not null
  union all select 'constraints', conrelid::regclass::text||'.'||conname, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace and contype <> 'n'
  union all select 'indexes', indexname, indexdef from pg_indexes where schemaname = 'public'
  union all select 'policies', tablename||'.'||policyname, concat_ws('|', permissive, roles::text, cmd, qual, with_check) from pg_policies where schemaname = 'public'
  union all select 'triggers', tgrelid::regclass::text||'.'||tgname, tgenabled::text||'|'||pg_get_triggerdef(t.oid) from pg_trigger t join pg_proc p on p.oid = t.tgfoid
    where not tgisinternal and p.pronamespace = 'public'::regnamespace
  union all select 'functions', oid::regprocedure::text, concat_ws('|', md5(replace(prosrc, chr(13), '')), prosecdef, provolatile::text, prorettype::regtype, array_to_string(proconfig, ',')) from pg_proc
    where pronamespace = 'public'::regnamespace and proname not in ('strength_calc','rls_auto_enable')
  union all select 'function grants', p.oid::regprocedure::text||'.'||r.rolname, has_function_privilege(r.oid, p.oid, 'execute')::text from pg_proc p, pg_roles r
    where p.pronamespace = 'public'::regnamespace and p.proname not in ('strength_calc','rls_auto_enable') and r.rolname in ('anon','authenticated')
  union all select 'scheduled jobs', jobname, schedule||'|'||replace(command, chr(13), '') from cron.job
)
select k as kind, count(*) as objects, md5(string_agg(n||'='||coalesce(v, ''), E'\n' order by n collate "C")) as fingerprint from o group by k order by k;
