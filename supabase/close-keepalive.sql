-- Closes public.keepalive() to visitors and to users (M-142). Safe to run again.
-- Run ONLY after the project is on the Pro plan: on the free plan this function keeps the project from being paused.
-- The hourly check and the twice-a-week workflow accept the refusal as an answer from the database.
-- To undo: grant execute on function public.keepalive() to anon, authenticated;
begin;
revoke all on function public.keepalive() from public, anon, authenticated;
commit;

-- Check: both columns must be false.
select has_function_privilege('anon', 'public.keepalive()', 'execute') as visitors,
       has_function_privilege('authenticated', 'public.keepalive()', 'execute') as users;
