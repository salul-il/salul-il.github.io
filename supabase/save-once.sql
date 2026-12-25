-- One save is written once, also when it reaches the server twice (M-073, M-135). Safe to run again.
-- Run after requests.sql and member-access.sql (scripts 7 and 8 on the live project). It changes no existing function:
-- save_once() calls them, so running any other file again, before or after this one, takes nothing away from it. The site
-- works without it.
--
-- The browser makes a random id for every new save and sends the same id again when it did not hear an answer. The first
-- arrival saves, and any later one gets the answer of the first. A save that was refused leaves nothing behind.
-- Only for saves that make a new row: a change of an existing one is already protected by its version number.
begin;

do $$ begin
  if to_regprocedure('public.req_save(uuid,integer,uuid,text,jsonb,boolean)') is null or to_regclass('public.support_messages') is null
     or to_regprocedure('public.org_add_institution(uuid,text,text,text[])') is null
     or to_regprocedure('public.org_invite(uuid,text,text,text,jsonb,date)') is null
     or to_regprocedure('public.admin_save_org(uuid,text,uuid,text,text,text,text[],date,integer,integer,boolean)') is null then
    raise exception 'סקריפט 7 עוד לא הורץ. מריצים אותו קודם, ואז את הקובץ הזה. לא השתנה דבר.';
  end if;
  if to_regprocedure('public.has_access()') is null then
    raise exception 'סקריפט 8 עוד לא הורץ. מריצים אותו קודם, ואז את הקובץ הזה. לא השתנה דבר.';
  end if;
end $$;

-- No content is kept here: a fingerprint tells whether the same thing was sent again. Rows are removed after 30 days.
create table if not exists public.save_keys (
  user_id uuid not null references auth.users(id) on delete cascade,
  save_id uuid not null,
  what    text not null,
  mark    text not null,
  result  jsonb,
  at      timestamptz not null default now(),
  primary key (user_id, save_id)
);
create index if not exists save_keys_at on public.save_keys (at);
alter table public.save_keys enable row level security;
alter table public.save_keys force  row level security;
revoke all on public.save_keys from public, anon, authenticated;

-- Answers {result, again, same}. again: it was already saved. same: false when what was sent now is not what was saved then.
create or replace function public.save_once(save_id uuid, what text, args jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); k public.save_keys%rowtype; m text; res jsonb;
begin
  if me is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if save_id is null or what is null or jsonb_typeof(args) is distinct from 'object' then raise exception 'bad request'; end if;
  m := encode(sha256(convert_to(what || ' ' || args::text, 'UTF8')), 'hex');
  -- two arrivals at the same moment: the second waits here until the first is finished
  perform pg_advisory_xact_lock(hashtextextended('save:' || me::text || save_id::text, 0));
  select * into k from public.save_keys s where s.user_id = me and s.save_id = save_once.save_id;
  if found then
    if k.what <> save_once.what then raise exception 'bad request'; end if;
    return jsonb_build_object('result', k.result, 'again', true, 'same', k.mark = m);
  end if;

  -- Each of these checks for itself what this user may do, exactly as when the site calls it directly.
  case what
    when 'request' then
      res := to_jsonb(public.req_save(null, null, (args->>'org')::uuid, args->>'req_kind', args->'d', (args->>'send')::boolean));
    when 'institution' then
      res := to_jsonb(public.org_add_institution((args->>'owner_id')::uuid, args->>'org_name', args->>'org_code',
               array(select jsonb_array_elements_text(args->'mods'))));
    when 'invite' then
      res := public.org_invite((args->>'target')::uuid, args->>'to_email', args->>'new_role', args->>'new_title', args->'new_perms', (args->>'until')::date);
    when 'org' then
      res := to_jsonb(public.admin_save_org(null, args->>'org_kind', (args->>'org_parent')::uuid, args->>'org_name', args->>'org_reg_no', args->>'org_code',
               array(select jsonb_array_elements_text(args->'mods')), (args->>'until')::date, (args->>'max_inst')::integer, (args->>'max_memb')::integer,
               (args->>'is_active')::boolean));
    when 'support' then
      -- a direct insert is checked by the rules of the table, which do not apply here, so the same conditions are written out
      if not (public.has_access() and public.mfa_ok()) then raise exception 'not allowed' using errcode = '42501'; end if;
      insert into public.support_messages (user_id, topic, body) values (me, args->>'topic', args->>'body');
    else raise exception 'bad request';
  end case;

  insert into public.save_keys (user_id, save_id, what, mark, result) values (me, save_once.save_id, save_once.what, m, res);
  delete from public.save_keys s using (select o.user_id, o.save_id from public.save_keys o
     where o.at < now() - interval '30 days' limit 200 for update skip locked) old
   where s.user_id = old.user_id and s.save_id = old.save_id;
  return jsonb_build_object('result', res, 'again', false, 'same', true);
end $$;
revoke all on function public.save_once(uuid, text, jsonb) from public, anon;
grant execute on function public.save_once(uuid, text, jsonb) to authenticated;

commit;

-- Check: all three columns must be true.
select (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.save_keys'::regclass) as protected,
  not has_table_privilege('authenticated', 'public.save_keys', 'select') and not has_table_privilege('anon', 'public.save_keys', 'insert') as closed,
  has_function_privilege('authenticated', 'public.save_once(uuid,text,jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.save_once(uuid,text,jsonb)', 'execute') as save_once_ready;
