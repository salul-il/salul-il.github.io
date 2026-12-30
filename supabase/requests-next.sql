-- What waits for the signed-in user after a decision (M-207, M-073), for the list on the first screen: a request of theirs that was
-- returned to them to correct, and an approved one that waits for them: an expense to pay, or an order of theirs to send to the supplier.
-- Run after requests.sql; safe to run again, and running requests.sql again does not touch it. Adds one function that only reads.
-- Who may pay and who may write comes only from req_access(). Only numbers come back: no names, titles, amounts or notes.
-- Without this file the site shows only what waits for an approval, as before.
begin;

create or replace function public.my_requests_next() returns jsonb
language sql stable security definer set search_path = '' as $$
  with n as materialized (
    select w.m, count(*) filter (where q.status = 'returned') as returned, count(*) filter (where q.status = 'approved') as approved
      from unnest(array['expenses','upkeep']) w(m)
     cross join lateral public.req_access(w.m) a
      join public.org_requests q on q.org_id = a.org_id and q.module = w.m
     where a.can_write
       and ((q.status = 'returned' and q.created_by = auth.uid())
         or (q.status = 'approved' and ((q.kind = 'expense' and a.pays) or (q.kind = 'order' and q.created_by = auth.uid()))))
     group by w.m)
  select jsonb_build_object('returned', coalesce(jsonb_object_agg(n.m, n.returned) filter (where n.returned > 0), '{}'),
                            'approved', coalesce(jsonb_object_agg(n.m, n.approved) filter (where n.approved > 0), '{}')) from n;
$$;
revoke all on function public.my_requests_next() from public, anon, authenticated, service_role;
grant execute on function public.my_requests_next() to authenticated;

commit;

-- Check: every column is true
select has_function_privilege('authenticated', 'public.my_requests_next()', 'execute') as members_may_ask,
       not has_function_privilege('anon', 'public.my_requests_next()', 'execute') as closed_to_visitors;
