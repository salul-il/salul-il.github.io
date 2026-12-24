-- Documents with expiry dates, licensing and the readiness meter (M-130 to M-133). Run once, after schema.sql (and after
-- fix-license-modules.sql on the live project), BEFORE version 1.15 is on the site; safe to run again. Before, because the
-- license form offers this module, and saving a license with a module the database does not know is refused.
-- What is kept: one row of items per institution (kind 'docs') with each document's type, status and expiry date.
-- Files are never sent to the server.
-- What changes: one more kind of row and one more module name, a date column in profiles, and a daily job that emails
-- a summary only to users who asked for one. No existing row or permission is touched.
-- schema.sql already includes parts 1 and 2. Live functions are read and patched, so changes made by other updates stay.
begin;

-- 1. The new kind of row
alter table public.items drop constraint if exists items_kind_check;
alter table public.items add constraint items_kind_check check (kind in ('calc','topic','task','docs'));

-- 2. The module name, and the check that the institution is in the user's license
do $$
declare src text; f text;
begin
  foreach f in array array['public.admin_set_license(uuid, date, text[], jsonb, integer)', 'public.org_known_modules()'] loop
    continue when to_regprocedure(f) is null;   -- org_known_modules exists only after orgs.sql
    src := pg_get_functiondef(to_regprocedure(f));
    continue when position('''docs''' in src) > 0;
    if position('''staff'',' in src) = 0 then raise exception 'module list not found in %', f; end if;
    execute replace(src, '''staff'',', '''docs'',''staff'',');
  end loop;
  src := pg_get_functiondef('public.items_guard()'::regprocedure);
  if position('''docs''' in src) = 0 then
    if position('if m = ''budget'' and new.kind = ''calc'' and' in src) = 0 then raise exception 'institution check not found in items_guard'; end if;
    execute replace(src, 'if m = ''budget'' and new.kind = ''calc'' and', 'if (m = ''docs'' or m = ''budget'' and new.kind = ''calc'') and');
  end if;
  -- a row of this kind belongs to this module, whatever topic is written in it
  src := pg_get_functiondef('public.items_guard()'::regprocedure);
  if position('new.kind = ''docs''' in src) = 0 then
    if position('m := case when new.kind = ''topic''' in src) = 0 then raise exception 'module check not found in items_guard'; end if;
    execute replace(src, 'm := case when new.kind = ''topic''', 'm := case when new.kind = ''docs'' then ''docs'' when new.kind = ''topic''');
  end if;
end $$;

-- 3. The email summary. How often is the user's own choice, saved in their row 'docs-mail'; without it nothing is sent.
--    alert = only when a document reaches 30 days, 7 days, or has expired. day skips Saturday. week = Sunday.
--    The email has names of institutions and numbers, not names of documents.
alter table public.profiles add column if not exists docs_mail_on date;   -- the last day it was sent, or checked for alerts

create or replace function public.docs_date(v text) returns date
language plpgsql immutable set search_path = '' as $$
begin
  return case when v ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then v::date end;
exception when others then return null;   -- not a real date, for example 2027-02-30
end $$;

create or replace function public.send_docs_summary() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  p record; r record; api_key text; sender text; site text; body text; mode text; since date;
  d date := public.today_il(); total_bad integer; total_soon integer; hit boolean; sent integer := 0;
begin
  select decrypted_secret into api_key from vault.decrypted_secrets where name in ('mosdit_brevo_api_key','cnet_brevo_api_key') order by name desc limit 1;
  select decrypted_secret into sender  from vault.decrypted_secrets where name in ('mosdit_notify_sender','cnet_notify_sender') order by name desc limit 1;
  select decrypted_secret into site    from vault.decrypted_secrets where name in ('mosdit_site_url','cnet_site_url') order by name desc limit 1;
  if coalesce(api_key,'') = '' or coalesce(sender,'') = '' or extract(dow from d) = 6 then return 0; end if;

  for p in
    select u.id, u.email, u.docs_mail_on, i.data->>'mail' as mail
      from public.profiles u join public.items i on i.user_id = u.id and i.kind = 'docs' and i.key = 'docs-mail'
     where u.status = 'approved' and u.email is not null and u.docs_mail_on is distinct from d
       and i.data->>'mail' in ('alert','day','week','month')
       and (u.role = 'admin' or (u.license_until >= d and 'docs' = any(u.modules)))
  loop
    mode := p.mail;
    continue when mode = 'week'  and extract(dow from d) <> 0;
    continue when mode = 'month' and date_trunc('month', p.docs_mail_on) = date_trunc('month', d);
    since := coalesce(p.docs_mail_on, d - 1);
    body := ''; total_bad := 0; total_soon := 0; hit := false;
    for r in
      select left(coalesce(nullif(i.data->>'name',''), i.data->>'inst'), 120) as name,
             count(*) filter (where x.till < d) as bad,
             count(*) filter (where x.till between d and d + 30) as soon,
             bool_or(x.till - 30 > since and x.till - 30 <= d or x.till - 7 > since and x.till - 7 <= d
                     or x.till + 1 > since and x.till + 1 <= d) as hit
        from public.items i
        left join lateral (select public.docs_date(e.value->>'x') as till
                             from jsonb_each(case when jsonb_typeof(i.data->'docs') = 'object' then i.data->'docs' else '{}' end) e
                            where e.value->>'s' = 'have') x on true
       where i.user_id = p.id and i.kind = 'docs' and coalesce(i.data->>'inst','') <> ''
       group by i.key, i.data order by 2 desc, 3 desc, 1
    loop
      total_bad := total_bad + r.bad; total_soon := total_soon + r.soon; hit := hit or coalesce(r.hit, false);
      body := body || '<tr><td style="padding:4px 10px">' || public.html_escape(r.name) || '</td><td style="padding:4px 10px">'
           || r.bad || '</td><td style="padding:4px 10px">' || r.soon || '</td></tr>';
    end loop;
    if body <> '' and (mode <> 'alert' or hit) then
      begin
        perform net.http_post(
          url     := 'https://api.brevo.com/v3/smtp/email',
          headers := jsonb_build_object('api-key', api_key, 'Content-Type', 'application/json', 'Accept', 'application/json'),
          body    := jsonb_build_object(
                       'sender',      jsonb_build_object('name', 'מוסדית', 'email', sender),
                       'to',          jsonb_build_array(jsonb_build_object('email', p.email)),
                       'subject',     'מסמכי המוסדות: ' || total_bad || ' פגו, ' || total_soon || ' פגים בחודש הקרוב',
                       'htmlContent', '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px"><h2 style="color:#0e1726">תוקף המסמכים, '
                         || to_char(d, 'DD/MM/YYYY') || '</h2><table border="1" style="border-collapse:collapse"><tr><th>מוסד</th><th>פגו</th><th>פגים בחודש הקרוב</th></tr>'
                         || body || '</table>'
                         || case when coalesce(site,'') <> '' then '<p><a href="' || public.html_escape(site) || '#docs">לרשימת המסמכים במוסדית</a></p>' else '' end
                         || '<p style="color:#666;font-size:13px">את תדירות הסיכום משנים או מבטלים במסך המסמכים, בלשונית ״כל המוסדות״.</p></div>'));
        sent := sent + 1;
      exception when others then
        raise warning 'Mosdit documents summary failed for %: %', p.id, sqlerrm;
        continue;
      end;
    end if;
    update public.profiles set docs_mail_on = d where id = p.id;
  end loop;
  return sent;
end $$;
revoke all on function public.docs_date(text) from public, anon, authenticated;
revoke all on function public.send_docs_summary() from public, anon, authenticated;

select cron.schedule('mosdit-docs-summary', '30 5 * * *', 'select public.send_docs_summary()');
commit;
