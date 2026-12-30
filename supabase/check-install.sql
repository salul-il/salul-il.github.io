-- Is this database complete and closed? Reads only, changes nothing. Run it after an installation or a restore.
-- One row: every column must be true. When a file adds a table, a job, a trigger on auth, or a function that visitors
-- may call, the matching list here changes with it.
select
  -- every table is there
  (select count(*) from unnest(array['profiles','items','activity_log','audit_log','deletion_requests','support_messages','client_errors',
     'orgs','org_members','org_invites','org_items','setup_requests','site_content','task_reminders','org_requests','org_request_steps','save_keys',
     'signin_log','admin_devices','mail_boxes','mail_drafts','license_packages','job_log','org_closures','leave_rules',
     'vault_config','vault_keys','vault_marks','vault_records','vault_trash','vault_log','vault_people','vault_people_pupils','vault_erasures']) t where to_regclass('public.' || t) is null) = 0 as all_tables,
  -- row level security on every table, for everybody
  (select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
    where relnamespace = 'public'::regnamespace and relkind in ('r','p')) as tables_protected,
  -- a visitor who did not sign in reaches no table, and only these functions
  not exists (select 1 from pg_class c, unnest(array['select','insert','update','delete','truncate']) p
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','v','m','p') and has_table_privilege('anon', c.oid, p)) as no_table_for_visitors,
  not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')
    and p.proname not in ('keepalive','mail_receive','today_il','html_escape')) as no_function_for_visitors,
  -- the functions that only the server itself runs are closed to users too
  not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')
    and p.proname in ('log_export','org_send_invite','weekly_mail_switch','send_docs_summary','docs_lists','send_license_reminders','send_task_reminders',
                      'send_weekly_mail','check_signins','mail_in_clean','admin_device_hash','notify_admin_new_request')) as helpers_closed,
  -- the triggers on Supabase's own account tables: they create profiles and write the sign-in log
  (select count(*) from pg_trigger t join pg_proc p on p.oid = t.tgfoid
    where not t.tgisinternal and t.tgenabled <> 'D' and p.pronamespace = 'public'::regnamespace
      and t.tgrelid::regclass::text || '.' || t.tgname in ('auth.users.on_auth_user_created','auth.users.on_auth_user_email_confirmed','auth.users.drop_avatar',
        'auth.users.profile_email','auth.users.signin_log_password','auth.identities.drop_avatar','auth.mfa_factors.signin_log_factor','auth.mfa_factors.signin_log_factor_off',
        'auth.sessions.signin_log_new','auth.sessions.signin_log_step2')) = 10 as account_triggers,
  -- the daily jobs; the weekly mail is a separate decision
  (select count(*) from cron.job where jobname in ('mosdit-license-reminders','mosdit-docs-summary','mosdit-task-reminders','mosdit-signins','mosdit-mail-clean')) = 5 as daily_jobs;
