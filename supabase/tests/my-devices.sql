-- The user's own signed-in devices (my-devices.sql). Run after signins.sql.
\set ON_ERROR_STOP 1
begin;
create schema d; grant usage on schema d to authenticated, anon;
create function d.ok(c boolean, what text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAILED: %', what; end if; end $$;
create function d.be(who text, aal text default 'aal1', s text default null) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', who, 'aal', aal, 'session_id', s))::text, true) $$;
create function d.no(q text, what text) returns void language plpgsql as $$ begin
  begin execute q; exception when insufficient_privilege then return; end; raise exception 'FAILED: %', what; end $$;
grant execute on all functions in schema d to authenticated, anon;

insert into auth.users (id, email) values ('d1000000-0000-0000-0000-000000000001', 'd1@test.invalid'), ('d1000000-0000-0000-0000-000000000002', 'd2@test.invalid');
insert into auth.sessions (id, user_id, user_agent, ip, created_at, refreshed_at, not_after) values
  ('d2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0', '203.0.113.5', now() - interval '3 hours', null, null),
  ('d2000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001', 'Mozilla/5.0 (iPhone) Safari/604', '2001:db8::1', now() - interval '2 days', (now() - interval '1 hour') at time zone 'utc', null),
  ('d2000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000001', null, null, now() - interval '9 days', null, now() - interval '1 day'),
  ('d2000000-0000-0000-0000-000000000004', 'd1000000-0000-0000-0000-000000000002', null, null, now(), null, null);

set local role authenticated;
select d.be('d1000000-0000-0000-0000-000000000001', 'aal1', 'd2000000-0000-0000-0000-000000000001');
select d.ok((select array_agg(right(id::text, 1) || mine::text) from public.my_sessions()) = '{1true,2false}', 'only their own, without one that ended, this device first');
select d.ok((select agent || ' ' || ip from public.my_sessions() where mine) = 'Chrome · Windows 203.0.113.5', 'the name of the browser and the address');
select d.ok((select abs(extract(epoch from now() - active_at) - 3600) < 5 from public.my_sessions() where not mine), 'the last activity, in the right time zone');
select d.ok(not public.end_my_session('d2000000-0000-0000-0000-000000000004'), 'not the device of another user');
select d.ok(not public.end_my_session('d2000000-0000-0000-0000-000000000001'), 'not the device that asks');
select d.ok(public.end_my_session('d2000000-0000-0000-0000-000000000002'), 'another device of their own');
select d.ok((select count(*) = 1 from public.my_sessions()), 'it is gone');
select d.be('d1000000-0000-0000-0000-000000000001', 'aal1', 'd2000000-0000-0000-0000-000000000002');
select d.no('select * from public.my_sessions()', 'a device that was ended does not see the list, while its token is still good');
select d.no($$select public.end_my_session('d2000000-0000-0000-0000-000000000001')$$, 'nor does it end the others');
select d.be('d1000000-0000-0000-0000-000000000001', 'aal1', 'd2000000-0000-0000-0000-000000000001');
-- two-factor on: the password alone is not enough
reset role; insert into auth.mfa_factors (user_id, status) values ('d1000000-0000-0000-0000-000000000001', 'unverified'); set local role authenticated;
select d.ok((select count(*) = 1 from public.my_sessions()), 'a device that was not connected to the end changes nothing');
reset role; update auth.mfa_factors set status = 'verified' where user_id = 'd1000000-0000-0000-0000-000000000001'; set local role authenticated;
select d.no('select * from public.my_sessions()', 'the list needs the second step');
select d.no($$select public.end_my_session('d2000000-0000-0000-0000-000000000003')$$, 'signing out needs the second step');
select d.be('d1000000-0000-0000-0000-000000000001', 'aal2', 'd2000000-0000-0000-0000-000000000001');
select d.ok((select count(*) = 1 from public.my_sessions()), 'and with it, it works');
set local role anon; select d.be(null);
select d.no('select * from public.my_sessions()', 'not a visitor'); select d.no('select public.end_my_session(gen_random_uuid())', 'not a visitor');
reset role; select d.ok((select count(*) = 1 from auth.sessions where user_id = 'd1000000-0000-0000-0000-000000000002'), 'the other user is still signed in');
rollback;
select 'my-devices: passed';
