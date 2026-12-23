-- Renames the three Vault secrets cnet_* to mosdit_*, together with every function that reads them, and the
-- reminders job. All in one transaction: if anything is wrong, nothing changes and emails keep working.
-- Run once on the live project, in the SQL editor. Running it again changes nothing. Values are never shown.
begin;
do $$
declare s record; f record; n integer;
begin
  for s in select id, name from vault.secrets where name like 'cnet\_%' loop
    if exists (select 1 from vault.secrets where name = 'mosdit_' || substr(s.name, 6)) then
      raise exception 'both % and its new name exist: delete the unused one first', s.name;
    end if;
    perform vault.update_secret(secret_id := s.id, new_name := 'mosdit_' || substr(s.name, 6));
  end loop;

  -- Edit the functions as they are in this database now, so nothing else in them changes. Permissions stay.
  for f in select p.oid from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
            where ns.nspname = 'public' and p.prokind = 'f' and p.prosrc like '%cnet\_%' loop
    execute replace(replace(pg_get_functiondef(f.oid), 'cnet_', 'mosdit_'), 'Salul license', 'Mosdit license');
  end loop;

  if exists (select 1 from cron.job where jobname = 'salul-license-reminders') then
    perform cron.unschedule('salul-license-reminders');
    perform cron.schedule('mosdit-license-reminders', '0 7 * * *', 'select public.send_license_reminders()');
  end if;

  -- Verify before committing.
  select count(*) into n from vault.decrypted_secrets
   where name in ('mosdit_brevo_api_key', 'mosdit_notify_sender', 'mosdit_site_url') and coalesce(decrypted_secret, '') <> '';
  if n <> 3 then raise exception 'expected 3 secrets, found %: nothing was changed', n; end if;
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%cnet\_%') then
    raise exception 'a function still reads the old names: nothing was changed';
  end if;
end $$;
commit;

-- Check: three secrets, two functions and one job, all named mosdit.
select 'secret' as kind, name from vault.secrets where name like 'mosdit\_%'
union all select 'function', proname from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%mosdit\_brevo%'
union all select 'job', jobname from cron.job where jobname like 'mosdit%' order by 1, 2;
