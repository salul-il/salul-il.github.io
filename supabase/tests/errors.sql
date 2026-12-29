-- Recording of browser errors (client-errors.sql).
\set ON_ERROR_STOP on
\o /dev/null
truncate t.log;
select t.be(null); select t.no($$select public.log_client_error('1','x','y','z')$$, 'a visitor cannot write');
select t.be('cccccccc-0000-0000-0000-000000000003'); select t.no($$select public.log_client_error('1','x','y','z')$$, 'a pending account cannot write');
select t.be('bbbbbbbb-0000-0000-0000-000000000002');
select public.log_client_error('1.5.9','budget','app.js:12:5','Bad "דנה כהן, 5000" for dana@x.co id 123456782 שלום') from generate_series(1,3);
select t.ok(t.n('public.client_errors')=0, 'a user cannot read errors');
select t.no('delete from public.client_errors','a user cannot delete errors');
select t.no('select public.admin_clear_errors()','a user cannot clear the list');
select t.be('ffffffff-0000-0000-0000-000000000006','aal2');
select t.ok((select count(*)=1 and max(hits)=3 and max(message)='Bad ~ for @ id # ~' from public.client_errors), 'one row with a counter, without personal details');
select public.admin_clear_errors();
select t.ok(t.n('public.client_errors')=0, 'the admin clears the list');
select t.be('aaaaaaaa-0000-0000-0000-000000000001');
select public.log_client_error('1','q','a.js:1:'||g,m) from unnest(array['reading ''Dana Cohen'' of undefined','evaluating ''a[''Dana'']''','Can''t find variable: foo','cut ''Dana Coh','cut "Dana Coh','a `Dana` b']) with ordinality u(m,g);
reset role; select t.ok((select string_agg(message,' / ' order by place)='reading ~ of undefined / evaluating ~ / Can''t find variable: foo / cut ~ / cut ~ / a ~ b' from public.client_errors), 'quoted text goes, and the error can still be understood');
delete from public.client_errors where true; select t.be('aaaaaaaa-0000-0000-0000-000000000001');
-- one screen cannot push out the others
select public.log_client_error('1','vat','v.js:1:1','boom'), public.log_client_error('1','vat','v.js:1:1','boom');
select public.log_client_error('1','x','p'||g,'boom') from generate_series(1,300) g; select public.log_client_error('1','x','p1','boom');
reset role; select t.ok((select count(*)=41 and sum(hits)=301 and max(hits) filter (where place='more')=260 and max(hits) filter (where place='p1')=2 from public.client_errors where screen='x'), 'after 40 different errors of a screen, only a count');
select t.ok((select hits=2 from public.client_errors where screen='vat'), 'and the other screens stay');
delete from public.client_errors where true; select t.be('aaaaaaaa-0000-0000-0000-000000000001');
select public.log_client_error((g/30)::text,'x','p'||g,'boom') from generate_series(1,510) g;
reset role; select t.ok((select count(*)=500 and bool_or(place='p510') from public.client_errors), 'a full list still takes the newest error');
delete from public.client_errors where true;
\o
reset role;
select 'errors: ' || count(*) || ' checks passed' from t.log;
