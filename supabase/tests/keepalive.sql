-- close-keepalive.sql: nobody from outside can call keepalive() any more.
\ir ../close-keepalive.sql
do $$ begin
  if has_function_privilege('anon','public.keepalive()','execute') or has_function_privilege('authenticated','public.keepalive()','execute')
    then raise exception 'keepalive is still open'; end if;
end $$;
