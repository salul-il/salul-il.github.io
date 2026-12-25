-- A teacher's own pupils (M-158): the names of the pupils in the classes that the teacher teaches, out of the encrypted pupils' list
-- of the institution. Run after org-vault.sql; safe to run again, and org-vault.sql may run again after it. Adds one table and four
-- functions and changes nothing that is there. It is OFF: org-vault.sql is off, and here nobody is allowed until a manager says so,
-- for each teacher apart.
--
--   * A teacher gets a name and a class only. The function supabase/functions/org-vault picks them; identity numbers and dates of
--     birth are in the other part of the card, which does not leave this database here at all.
--   * Which classes are theirs is what the published timetable of today says.
--   * The permission belongs to the link between the user and the person of the timetable. No link, or another person: no permission.
begin;

create table if not exists public.vault_people_pupils (
  org_id  uuid not null,
  user_id uuid not null,
  person  text not null,   -- as it was when it was allowed. Linked again later, also to the same person = not allowed (set_at)
  set_by  uuid,
  set_at  timestamptz not null default now(),
  primary key (org_id, user_id),
  foreign key (org_id, user_id) references public.vault_people (org_id, user_id) on delete cascade
);
alter table public.vault_people_pupils enable row level security;
alter table public.vault_people_pupils force row level security;
revoke all on public.vault_people_pupils from public, anon, authenticated, service_role;

-- For the managers: the members who may see their pupils. Null when the signed-in user does not manage both the timetable and the
-- pupils' list, so that nobody opens a list that is not theirs to open.
create or replace function public.vault_pupils_allowed(target uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when (select a.manages from public.vault_access(target, 'schedule') a) and (select a.manages from public.vault_access(target, 'pupils') a)
    then (select coalesce(jsonb_agg(s.user_id), '[]') from public.vault_people_pupils s
            join public.vault_people v on v.org_id = s.org_id and v.user_id = s.user_id and v.person = s.person and v.set_at <= s.set_at
           where s.org_id = target) end;
$$;

create or replace function public.vault_pupils_allow(target uuid, member uuid, allowed boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.vault_pupils_allowed(target) is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if allowed is true then
    insert into public.vault_people_pupils (org_id, user_id, person, set_by)
      select v.org_id, v.user_id, v.person, auth.uid() from public.vault_people v where v.org_id = target and v.user_id = member
      on conflict (org_id, user_id) do update set person = excluded.person, set_by = excluded.set_by, set_at = now();
    if not found then raise exception 'no such member'; end if;
  else
    delete from public.vault_people_pupils where org_id = target and user_id = member;
    if not found then return; end if;
  end if;
  perform public.vault_note(target, 'pupils', case when allowed is true then 'teach_on' else 'teach_off' end, array[member]);
end $$;

-- Whether to offer the signed-in teacher their pupils here
create or replace function public.vault_mine_pupils_on(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vault_config c where c.enabled)
     and exists (select 1 from public.vault_access(target, 'myschedule'))
     and exists (select 1 from public.orgs o left join public.orgs p on p.id = o.parent
                  where o.id = target and 'pupils' = any (o.modules) and (p.id is null or 'pupils' = any (p.modules)))
     and exists (select 1 from public.vault_people_pupils s join public.vault_people v on v.org_id = s.org_id and v.user_id = s.user_id and v.person = s.person and v.set_at <= s.set_at
                  where s.org_id = target and s.user_id = auth.uid());
$$;

-- For the function only, with its secret: the timetables, which person is the signed-in user, and the part of the pupils' cards that
-- the list shows. The function returns the names of that person's classes and nothing else. In the log of the pupils' list, once in ten minutes.
create or replace function public.vault_mine_pupils(gate_secret text, target uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.vault_check(gate_secret, target, 'myschedule', false);
  if not public.vault_mine_pupils_on(target) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.vault_log l where l.actor = auth.uid() and l.org_id = target and l.module = 'pupils'
                    and l.action = 'teach' and l.at > now() - interval '10 minutes') then
    perform public.vault_note(target, 'pupils', 'teach', '{}');
  end if;
  return jsonb_build_object('person', (select v.person from public.vault_people v where v.org_id = target and v.user_id = auth.uid()),
    'wrapped', (select k.wrapped from public.vault_keys k where k.org_id = target),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'body', r.body, 'secret', r.secret)), '[]')
               from public.vault_records r where r.org_id = target and r.module = 'schedule'),
    'pupils', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'body', r.body)), '[]')
               from public.vault_records r where r.org_id = target and r.module = 'pupils'));
end $$;

do $$
declare f text;
begin
  foreach f in array array['vault_pupils_allowed(uuid)', 'vault_pupils_allow(uuid, uuid, boolean)', 'vault_mine_pupils_on(uuid)', 'vault_mine_pupils(text, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

commit;

-- Check: every column is true
select (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.vault_people_pupils'::regclass) as table_protected,
       not exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and table_name = 'vault_people_pupils'
         and grantee in ('anon','authenticated','service_role','PUBLIC')) as table_closed,
       (select count(*) = 4 and not bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace
         and p.proname in ('vault_pupils_allowed','vault_pupils_allow','vault_mine_pupils_on','vault_mine_pupils')) as closed_to_visitors;
