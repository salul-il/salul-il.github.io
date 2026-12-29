-- Who may do what: every table and every function, against every kind of user. Run through scripts/test-access.sh.
-- It prints one line for each table and action, and for each function, with the users grouped by what happened to them.
-- The script compares the lines with access-expected.txt. Everything is really tried, on made-up rows, and rolled back.
--   x     refused by the database            -     allowed to ask, and nothing came back or changed
--   own   only the user's own rows           all   every row there is
--   A1, B...  the rows of these institutions; otherwise the names of the users whose rows were reached
\set ON_ERROR_STOP on
\pset tuples_only on
\pset format unaligned
begin;
create schema t;
create table t.users (n serial, name text primary key, id uuid default gen_random_uuid(), aal text, about text);
insert into t.users (name, aal, about) values
  ('visitor',  null,   'did not sign in'),
  ('pending',  'aal1', 'signed up, not approved yet'),
  ('blocked',  'aal1', 'blocked by the admin, license still valid'),
  ('expired',  'aal1', 'approved, personal license ended'),
  ('user',     'aal1', 'approved, personal license'),
  ('half',     'aal1', 'the same with two-factor turned on, before the code'),
  ('staff',    'aal1', 'staff of institution A1: reads budget, writes expenses and upkeep. No personal license'),
  ('external', 'aal2', 'external of A1: reads budget. With two-factor'),
  ('manager',  'aal2', 'manager of institution A1'),
  ('owner',    'aal2', 'manager of owner A, which A1 belongs to'),
  ('owner1',   'aal1', 'the same, without two-factor'),
  ('other',    'aal2', 'manager of owner B'),
  ('ended',    'aal2', 'manager of institution E, whose license ended'),
  ('left',     'aal1', 'staff of A1 until yesterday'),
  ('removed',  'aal1', 'was removed from A1'),
  ('admin1',   'aal1', 'system admin, without two-factor'),
  ('admin',    'aal2', 'system admin');
create function t.id(who text) returns uuid language sql stable security definer as $$ select id from t.users where name = who $$;
create function t.who(u uuid) returns text language sql stable security definer as $$ select coalesce((select name from t.users where id = u), '?') $$;

-------------------------------------------------------------------------------
-- 1. Made-up rows: one of every kind for every user, and three organizations
-------------------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
  select id, name || '@test.invalid', now(), '{"org_name":"Org"}' from t.users where name <> 'visitor' order by n;
insert into auth.mfa_factors (user_id, status) select id, 'verified' from t.users where aal = 'aal2' or name = 'half';
update public.profiles p set status = case u.name when 'pending' then 'pending' when 'blocked' then 'blocked' else 'approved' end,
    role = case when u.name like 'admin%' then 'admin' else 'user' end,
    license_until = case when u.name in ('user','half','blocked') then current_date + 100 when u.name = 'expired' then current_date - 2 end,
    modules = case when u.name in ('user','half','blocked','expired') then '{vat,docs,budget}'::text[] else '{}' end, max_institutions = 2
  from t.users u where u.id = p.id;

update public.profiles set org_name = '' where id = t.id('pending');   -- came in with Google, and did not write the details yet

create table t.orgs (name text primary key, id uuid default gen_random_uuid());
insert into t.orgs (name) values ('A'), ('A1'), ('A2'), ('B'), ('E');
create function t.org(o uuid) returns text language sql stable security definer as $$ select coalesce((select name from t.orgs where id = o), '?') $$;
create function t.oid(o text) returns uuid language sql stable security definer as $$ select id from t.orgs where name = o $$;
insert into public.orgs (id, kind, parent, name, code, modules, license_until, max_institutions, max_members)
  select id, case when name in ('A','B') then 'owner' else 'institution' end, case when name in ('A1','A2') then t.oid('A') end, 'Org ' || name,
    case when name in ('A','B') then '' else (10 + ascii(right(name, 1)))::text end, '{budget,staff,expenses,upkeep,payees,schedule}',
    case when name = 'E' then current_date - 2 when name in ('A','B') then current_date + 100 end, 5, 30 from t.orgs order by name;
insert into public.org_members (org_id, user_id, role, perms, valid_until) values
  (t.oid('A1'), t.id('staff'), 'staff', '{"budget":"read","expenses":"write","upkeep":"write"}', null),
  (t.oid('A1'), t.id('external'), 'external', '{"budget":"read"}', null), (t.oid('A1'), t.id('manager'), 'manager', '{}', null),
  (t.oid('A'), t.id('owner'), 'manager', '{}', null), (t.oid('A'), t.id('owner1'), 'manager', '{}', null),
  (t.oid('B'), t.id('other'), 'manager', '{}', null), (t.oid('E'), t.id('ended'), 'manager', '{}', null),
  (t.oid('A1'), t.id('left'), 'staff', '{"budget":"write","expenses":"write"}', current_date - 1),
  (t.oid('A1'), t.id('removed'), 'staff', '{"budget":"write","expenses":"write"}', null);
delete from public.org_members where user_id = t.id('removed');
insert into public.org_invites (id, org_id, email, role, invited_by) values
  ('11111111-0000-0000-0000-000000000001', t.oid('A1'), 'pending@test.invalid', 'staff', t.id('owner')),
  ('11111111-0000-0000-0000-000000000002', t.oid('B'), 'nobody@test.invalid', 'staff', t.id('other'));
insert into public.org_items (org_id, key, module) select id, 'k-' || m, m from t.orgs, unnest(array['budget','staff']) m;
insert into public.org_requests (id, org_id, kind, status, amount, data, created_by, changed_by) values
  ('22222222-0000-0000-0000-000000000001', t.oid('A1'), 'contract', 'submitted', 10, '{"title":"A1 by staff"}', t.id('staff'), t.id('staff')),
  ('22222222-0000-0000-0000-000000000002', t.oid('B'),  'contract', 'submitted', 10, '{"title":"B by other"}', t.id('other'), t.id('other')),
  ('22222222-0000-0000-0000-000000000003', t.oid('A1'), 'repair', 'open', 0, '{"title":"A1 by manager"}', t.id('manager'), t.id('manager')),
  ('22222222-0000-0000-0000-000000000004', t.oid('A1'), 'contract', 'submitted', 10, '{"title":"A1 by manager"}', t.id('manager'), t.id('manager'));
insert into public.org_request_steps (request_id, by_user, action) select id, created_by, 'send' from public.org_requests;

create table t.signed as select * from t.users where name <> 'visitor';
insert into public.items (user_id, key, kind, ts) select id, 'k', 'task', 1 from t.signed;
insert into public.activity_log (user_id, action) select id, 'a' from t.signed;
insert into public.support_messages (user_id, topic, body) select id, 'idea', 'made up' from t.signed;
insert into public.deletion_requests (user_id) select id from t.signed where name <> 'expired';
insert into public.setup_requests (user_id, institutions) select id, '[]' from t.signed;
insert into public.mail_boxes (user_id, inst, code) select id, '', left(replace(gen_random_uuid()::text, '-', ''), 20) from t.signed;
insert into public.mail_drafts (user_id, kind, mark, data) select id, 'doc', md5(name) || md5(name), '{}' from t.signed;
insert into public.task_reminders (user_id, key, due) select id, 'k', current_date from t.signed;
insert into auth.sessions (user_id, user_agent, ip) select id, a, '203.0.113.5' from t.signed, unnest(array['made up', 'the one that asks']) a;
insert into public.signin_log (user_id, kind) select id, 'signin' from t.signed;
insert into public.site_content (key, kind, data, visible) values ('screen:shown', 'screen', '{}', true), ('screen:hidden', 'screen', '{}', false);
insert into public.client_errors (id, version, screen, place, message) values ('e', '1', 's', 'p', 'm');
insert into public.license_packages (id, name, months, max_institutions) values ('33333333-0000-0000-0000-000000000001', 'Made up', 12, 1);
insert into public.job_log (job, outcome, at, last_at) values ('made-up', 'ok', now(), now());
insert into public.org_closures (org_id, org_name, status, asked_by, ended_at) values (t.oid('A'), 'Org A', 'cancelled', t.id('owner'), now());
-- the encrypted cards, switched on here only: one card in A1 and one in B, one of each in the bin, and a request to erase
insert into public.vault_config (enabled, gate) values (true, encode(sha256('made up'), 'hex'));
create table t.cards (org text primary key, card uuid default gen_random_uuid(), batch uuid default gen_random_uuid());
insert into t.cards (org) values ('A1'), ('B');
insert into public.vault_keys (org_id, wrapped) select t.oid(org), 'k1.m1.' || repeat('a', 16) || '.' || repeat('a', 64) from t.cards;
insert into public.vault_marks (kid, mark) values ('m1', repeat('a', 43));
insert into public.vault_records (id, org_id, module, body, secret) select card, t.oid(org), 'payees', v, v from t.cards, (values ('v1.' || repeat('a', 16) || '.' || repeat('a', 22))) c(v);
insert into public.vault_trash (id, org_id, module, rev, body, secret, idx, nidx, created_at, updated_at, batch) select gen_random_uuid(), t.oid(org), 'payees', 1, r.body, r.secret, '', '', now(), now(), batch
  from t.cards join public.vault_records r on r.id = card;
insert into public.vault_log (org_id, module, actor, action, n) select t.oid(org), 'payees', t.id('left'), 'list', 1 from t.cards;
insert into public.vault_people (org_id, user_id, person) values (t.oid('A1'), t.id('staff'), 'p1');
insert into public.vault_people_pupils (org_id, user_id, person) values (t.oid('A1'), t.id('staff'), 'p1');
insert into public.vault_erasures (org_id, module, asked_by) values (t.oid('A1'), 'schedule', t.id('owner')), (t.oid('B'), 'schedule', t.id('other'));
-- the admin's own browser, already approved
insert into public.admin_devices (id, key_hash, name, approved_at) values ('44444444-0000-0000-0000-000000000001', public.admin_device_hash(repeat('d', 64)), 'made up', now());

-------------------------------------------------------------------------------
-- 2. What is tried. A new table needs a line here; so does a new function that the site may call.
--    {me} the user who tries, {else} another user, {A1}, {B} the organizations
-------------------------------------------------------------------------------
create table t.tables (tab text primary key, label text not null, col text not null, ins jsonb not null default '{}');
insert into t.tables values
  ('profiles', 't.who(id)', 'full_name', '{}'),
  ('items', 't.who(user_id)', 'ts', '{"own":"(user_id,key,kind,ts) values ({me},''n'',''task'',1)","for another":"(user_id,key,kind,ts) values ({else},''n'',''task'',1)"}'),
  ('activity_log', 't.who(user_id)', 'detail', '{"own":"(user_id,action) values ({me},''a'')","for another":"(user_id,action) values ({else},''a'')"}'),
  ('audit_log', 'coalesce(t.who(target),''?'')', 'action', '{}'),
  ('support_messages', 't.who(user_id)', 'body', '{"own":"(topic,body) values (''idea'',''made up'')","for another":"(topic,body,user_id) values (''idea'',''made up'',{else})"}'),
  ('deletion_requests', 't.who(user_id)', 'requested_at', '{}'),
  ('setup_requests', 't.who(user_id)', 'saves', '{}'),
  ('mail_boxes', 't.who(user_id)', 'code', '{}'),
  ('mail_drafts', 't.who(user_id)', 'data', '{}'),
  ('task_reminders', 't.who(user_id)', 'due', '{}'),
  ('signin_log', 't.who(user_id)', 'agent', '{}'),
  ('admin_devices', '''a device''', 'name', '{}'),
  ('client_errors', '''an error''', 'hits', '{}'),
  ('site_content', 'substr(key,8)', 'sort', '{}'),
  ('license_packages', '''a package''', 'name', '{}'),
  ('orgs', 't.org(id)', 'name', '{}'),
  ('org_members', 't.org(org_id)', 'title', '{}'),
  ('org_invites', 't.org(org_id)', 'title', '{}'),
  ('org_items', 't.org(org_id)||'':''||module', 'data', '{"A1":"(org_id,key,module) values ({A1},''n'',''budget'')","B":"(org_id,key,module) values ({B},''n'',''budget'')"}'),
  ('org_requests', 't.org(org_id)', 'data', '{}'),
  ('org_request_steps', 't.who(by_user)', 'note', '{}'), ('save_keys', 't.who(user_id)', 'mark', '{}'),
  ('job_log', '''a run''', 'runs', '{}'),
  ('org_closures', 't.org(org_id)', 'org_name', '{}'),
  ('leave_rules', '''the rule''', 'keep_days', '{}'),
  ('vault_config', '''the switch''', 'enabled', '{}'), ('vault_keys', 't.org(org_id)', 'wrapped', '{}'), ('vault_marks', '''a mark''', 'mark', '{}'),
  ('vault_records', 't.org(org_id)', 'body', '{}'), ('vault_trash', 't.org(org_id)', 'body', '{}'), ('vault_log', 't.org(org_id)', 'n', '{}'),
  ('vault_people', 't.org(org_id)', 'person', '{}'), ('vault_people_pupils', 't.org(org_id)', 'person', '{}'), ('vault_erasures', 't.org(org_id)', 'asked_by', '{}');

create table t.calls (n serial, fn text, about text not null default '', q text not null);
insert into t.calls (fn, about, q) values
  -- about yourself
  ('is_admin', '', 'public.is_admin()'), ('is_approved', '', 'public.is_approved()'), ('mfa_ok', '', 'public.mfa_ok()'),
  ('today_il', '', 'left(public.today_il()::text, 0)'), ('html_escape', '', 'left(public.html_escape(''a''), 0)'), ('keepalive', '', 'left(public.keepalive(), 0)'),
  ('complete_join_request', '', 'public.complete_join_request(''Full Name'',''Org'',''role'',''0500000000'','''')'),
  ('submit_setup_request', '', 'public.submit_setup_request(''[{"code":"12","name":"School"}]'')'),
  ('user_add_institution', '', 'left(public.user_add_institution('''','''',''77'',''x'')::text, 0)'),
  ('request_account_deletion', '', 'public.request_account_deletion()'), ('cancel_account_deletion', '', 'public.cancel_account_deletion()'),
  ('delete_my_data', '', 'public.delete_my_data()'),
  ('export_account', 'own', '(select ''items ''||jsonb_array_length(x->''items'') from public.export_account() x)'),
  ('export_account', 'of another', '(select ''items ''||jsonb_array_length(x->''items'') from public.export_account({else}) x)'),
  ('export_start', '', 'left(public.export_start(''x'',1,''download'')::text, 0)'),
  ('log_client_error', '', 'public.log_client_error(''1.0'',''s'',''p'',''m'')'),
  ('weekly_mail_active', '', 'public.weekly_mail_active()'),
  ('mail_in_list', '', 'left(public.mail_in_list()::text, 0)'), ('mail_box_set', '', 'public.mail_box_set('''',''senders'',''{x@test.invalid}'')'),
  ('mail_draft_done', 'own', 't.done({me}, public.mail_draft_done((select id from t.drafts where user_id = {me}))::text)'),
  ('mail_draft_done', 'of another', 't.done({else}, public.mail_draft_done((select id from t.drafts where user_id = {else}))::text)'),
  ('my_sessions', '', '(select ''sees ''||count(*) from public.my_sessions())'),
  ('end_my_session', 'own', '(select ''ended it'' where public.end_my_session((select id from t.sessions where user_id = {me})))'), ('end_my_session', 'of another', '(select ''ended it'' where public.end_my_session((select id from t.sessions where user_id = {else})))'),
  ('mail_receive', 'wrong secret', 'left(public.mail_receive(''wrong'',''x@test.invalid'',''{}'')::text, 0)'),
  -- organizations
  ('org_known_modules', '', 'left(array_to_string(public.org_known_modules(),'',''), 0)'),
  ('org_reach', '', '(select string_agg(distinct t.org(org_id) collate "C", '','' order by t.org(org_id) collate "C") from public.org_reach())'),
  ('org_access', '', '(select string_agg(distinct t.org(org_id) collate "C", '','' order by t.org(org_id) collate "C") from public.org_access())'),
  ('org_covers', 'A1 today', 'nullif(public.org_covers({A1}, public.today_il()), false)::text'), ('org_covers', 'B today', 'nullif(public.org_covers({B}, public.today_il()), false)::text'),
  ('org_managed', '', '(select string_agg(distinct t.org(org_id) collate "C", '','' order by t.org(org_id) collate "C") from public.org_managed())'),
  ('org_state', 'organizations it manages', '(select string_agg(t.org((o->>''id'')::uuid), '','' order by t.org((o->>''id'')::uuid) collate "C") from jsonb_array_elements(public.org_state()->''orgs'') o)'),
  ('org_my_invites', '', '(select count(*)||'' invitation'' from public.org_my_invites() having count(*) > 0)'),
  ('org_accept_invite', 'sent to pending', 'left(public.org_accept_invite(''11111111-0000-0000-0000-000000000001'')::text, 0)'),
  ('org_list_members', 'A1', '(select ''sees ''||count(*) from public.org_list_members({A1}))'), ('org_list_members', 'B', '(select ''sees ''||count(*) from public.org_list_members({B}))'),
  ('org_open', 'budget of A1', '(select ''sees ''||count(*) from public.org_open({A1},''budget''))'), ('org_open', 'staff of A1', '(select ''sees ''||count(*) from public.org_open({A1},''staff''))'),
  ('org_open', 'budget of B', '(select ''sees ''||count(*) from public.org_open({B},''budget''))'),
  ('org_invite', 'staff to A1', 'left(public.org_invite({A1},''new@test.invalid'',''staff'','''',''{"budget":"read"}'',null)::text, 0)'),
  ('org_invite', 'a manager to A1', 'left(public.org_invite({A1},''new@test.invalid'',''manager'','''',''{}'',null)::text, 0)'),
  ('org_invite', 'staff to B', 'left(public.org_invite({B},''new@test.invalid'',''staff'','''',''{"budget":"read"}'',null)::text, 0)'),
  ('org_cancel_invite', 'of A1', 'public.org_cancel_invite(''11111111-0000-0000-0000-000000000001'')'), ('org_cancel_invite', 'of B', 'public.org_cancel_invite(''11111111-0000-0000-0000-000000000002'')'),
  ('org_set_member', 'staff of A1', 'public.org_set_member({A1},{staff},''staff'','''',''{"budget":"write"}'',null)'),
  ('org_set_member', 'makes itself manager of A1', 'public.org_set_member({A1},{me},''manager'','''',''{}'',null)'),
  ('org_set_member', 'manager of B', 'public.org_set_member({B},{other},''staff'','''',''{"budget":"read"}'',null)'),
  ('org_remove_member', 'staff of A1', 'public.org_remove_member({A1},{staff})'), ('org_remove_member', 'manager of A1', 'public.org_remove_member({A1},{manager})'),
  ('org_remove_member', 'manager of B', 'public.org_remove_member({B},{other})'),
  ('org_add_institution', 'under A', 'left(public.org_add_institution({A},''New one'',''55'',''{budget}'')::text, 0)'), ('org_add_institution', 'under B', 'left(public.org_add_institution({B},''New one'',''55'',''{budget}'')::text, 0)'),
  ('org_set_modules', 'of A1', 'public.org_set_modules({A1},''{budget}'')'), ('org_set_modules', 'of B', 'public.org_set_modules({B},''{budget}'')'),
  ('identify_org', 'number of A', 'public.identify_org({A},''580000008'')::text'), ('identify_org', 'code of A1', 'public.identify_org({A1},''77'')::text'), ('identify_org', 'number of B', 'public.identify_org({B},''580000008'')::text'),
  ('req_modules', '', '(select string_agg(m, '','') from jsonb_array_elements_text(public.req_modules()->''modules'') m)'),
  ('my_requests_next', '', 'nullif(public.my_requests_next()::text, ''{"approved": {}, "returned": {}}'')'),
  ('req_list', 'expenses', '(select string_agg(r->''data''->>''title'', '','' order by (r->''data''->>''title'') collate "C") from jsonb_array_elements(public.req_list(''expenses'',null)->''rows'') r)'),
  ('req_list', 'upkeep', '(select string_agg(r->''data''->>''title'', '','' order by (r->''data''->>''title'') collate "C") from jsonb_array_elements(public.req_list(''upkeep'',null)->''rows'') r)'),
  -- the same people as in the direct call of each
  ('save_once', 'a call in A1', 'left(public.save_once(gen_random_uuid(),''request'',jsonb_build_object(''org'',{A1},''req_kind'',''repair'',''d'',jsonb_build_object(''title'',''x''),''send'',true))::text, 0)'),
  ('save_once', 'a call in B', 'left(public.save_once(gen_random_uuid(),''request'',jsonb_build_object(''org'',{B},''req_kind'',''repair'',''d'',jsonb_build_object(''title'',''x''),''send'',true))::text, 0)'),
  ('save_once', 'an invitation to A1', 'left(public.save_once(gen_random_uuid(),''invite'',jsonb_build_object(''target'',{A1},''to_email'',''new@test.invalid'',''new_role'',''staff'',''new_title'','''',''new_perms'',jsonb_build_object(''budget'',''read'')))::text, 0)'),
  ('save_once', 'an invitation to B', 'left(public.save_once(gen_random_uuid(),''invite'',jsonb_build_object(''target'',{B},''to_email'',''new@test.invalid'',''new_role'',''staff'',''new_title'','''',''new_perms'',jsonb_build_object(''budget'',''read'')))::text, 0)'),
  ('save_once', 'a school under A', 'left(public.save_once(gen_random_uuid(),''institution'',jsonb_build_object(''owner_id'',{A},''org_name'',''made up'',''org_code'','''',''mods'',jsonb_build_array(''budget'')))::text, 0)'),
  ('save_once', 'a school under B', 'left(public.save_once(gen_random_uuid(),''institution'',jsonb_build_object(''owner_id'',{B},''org_name'',''made up'',''org_code'','''',''mods'',jsonb_build_array(''budget'')))::text, 0)'),
  ('save_once', 'a new owner', 'left(public.save_once(gen_random_uuid(),''org'',jsonb_build_object(''org_kind'',''owner'',''org_name'',''made up'',''mods'',jsonb_build_array(''budget''),''until'',current_date + 9))::text, 0)'),
  ('save_once', 'a message', 'left(public.save_once(gen_random_uuid(),''support'',jsonb_build_object(''topic'',''idea'',''body'',''made up''))::text, 0)'),
  ('req_save', 'a call in A1', 'left(public.req_save(null,null,{A1},''repair'',''{"title":"x"}'',true)::text, 0)'), ('req_save', 'a call in B', 'left(public.req_save(null,null,{B},''repair'',''{"title":"x"}'',true)::text, 0)'),
  ('req_act', 'approves a contract in A1', 'public.req_act(''22222222-0000-0000-0000-000000000001'',1,''approve'','''',''{}'')'),
  ('req_act', 'approves a contract in B', 'public.req_act(''22222222-0000-0000-0000-000000000002'',1,''approve'','''',''{}'')'),
  -- a customer who leaves (org-leave.sql). t.closing() first puts a closing in the state that the line is about
  ('leave_state', '', '(select string_agg(t.org((o->>''org'')::uuid), '','' order by t.org((o->>''org'')::uuid) collate "C") from jsonb_array_elements(public.leave_state()) o)'),
  ('leave_copy', 'A', '(select ''sees ''||jsonb_array_length(x->''organizations'') from public.leave_copy({A}) x)'), ('leave_copy', 'only A1', '(select ''sees ''||jsonb_array_length(x->''organizations'') from public.leave_copy({A1}) x)'),
  ('leave_copy', 'B', '(select ''sees ''||jsonb_array_length(x->''organizations'') from public.leave_copy({B}) x)'), ('leave_copy', 'E, license ended', '(select ''sees ''||jsonb_array_length(x->''organizations'') from public.leave_copy({E}) x)'),
  ('leave_ask', 'to close A', 'public.leave_ask({A},''Org A'')'), ('leave_ask', 'to close only A1', 'public.leave_ask({A1},''Org A1'')'), ('leave_ask', 'to close B', 'public.leave_ask({B},''Org B'')'),
  ('leave_confirm', 'of A, asked by a second manager', '(select left(public.leave_confirm({A})::text, 0) from t.closing({A},''asked'',{owner1}))'),
  ('leave_confirm', 'of A, its own request', '(select left(public.leave_confirm({A})::text, 0) from t.closing({A},''asked'',{me}))'),
  ('leave_confirm', 'of B', '(select left(public.leave_confirm({B})::text, 0) from t.closing({B},''asked'',{admin1}))'),
  ('leave_cancel', 'of A, before it was closed', '(select public.leave_cancel({A})::text from t.closing({A},''waiting'',{owner1}))'),
  ('leave_cancel', 'of A, already closed', '(select public.leave_cancel({A})::text from t.closing({A},''closed'',{owner1}))'),
  ('leave_cancel', 'of B', '(select public.leave_cancel({B})::text from t.closing({B},''waiting'',{admin1}))'),
  ('leave_close', 'A', '(select public.leave_close({A},''Org A'')::text from t.closing({A},''waiting'',{owner1}))'),
  -- who may keep their own tasks and write to the admin: a personal license, or work in an institution with one (member-access.sql)
  ('has_access', '', 'public.has_access()'),
  -- the encrypted cards of an institution (org-vault.sql). The secret of the function is known here, so that the user's own permission is what decides
  ('vault_list', 'payees of A1', '(select ''sees ''||jsonb_array_length(x->''rows'') from public.vault_list(''made up'',{A1},''payees'') x)'),
  ('vault_list', 'payees of B', '(select ''sees ''||jsonb_array_length(x->''rows'') from public.vault_list(''made up'',{B},''payees'') x)'),
  ('vault_list', 'payees of A1 with a wrong secret', '(select ''sees ''||jsonb_array_length(x->''rows'') from public.vault_list(''wrong'',{A1},''payees'') x)'),
  ('vault_open', 'a payee of A1', 'left(public.vault_open(''made up'',{A1},''payees'',array[(select card from t.cards where org = ''A1'')],''view'')::text, 0)'),
  ('vault_before', 'a payee of A1', 'left(public.vault_before(''made up'',{A1},''payees'',array[(select card from t.cards where org = ''A1'')])::text, 0)'),
  ('vault_key', 'payees of A1', 'left(public.vault_key(''made up'',{A1},''payees'',''k1.m1.''||repeat(''a'',16)||''.''||repeat(''a'',64),repeat(''a'',43))::text, 0)'),
  ('vault_rewrap', 'payees of A1', 'left(public.vault_rewrap(''made up'',{A1},''payees'',''k1.m1.''||repeat(''a'',16)||''.''||repeat(''a'',64),''k1.m1.''||repeat(''a'',16)||''.''||repeat(''a'',64),repeat(''a'',43))::text, 0)'),
  ('vault_save', 'payees of A1', 'left(public.vault_save(''made up'',{A1},''payees'',''k1.m1.''||repeat(''a'',16)||''.''||repeat(''a'',64),''[]'')::text, 0)'),
  ('vault_twins', 'payees of A1', 'left(public.vault_twins(''made up'',{A1},''payees'',''{}'',''{}'')::text, 0)'),
  ('vault_bin', 'payees of A1', 'left(public.vault_bin(''made up'',{A1},''payees'')::text, 0)'),
  ('vault_restore_see', 'a payee of A1', 'left(public.vault_restore_see(''made up'',{A1},''payees'',(select batch from t.cards where org = ''A1''))::text, 0)'),
  ('vault_mine', 'own hours in A1', 'left(public.vault_mine(''made up'',{A1})::text, 0)'),
  ('vault_mine_pupils', 'own pupils in A1', 'left(public.vault_mine_pupils(''made up'',{A1})::text, 0)'),
  ('vault_mine_pupils_on', 'own pupils in A1', 'nullif(public.vault_mine_pupils_on({A1}), false)::text'),
  ('vault_pupils_allowed', 'A1', 'left(public.vault_pupils_allowed({A1})::text, 0)'),
  ('vault_pupils_allow', 'staff in A1', 'left(public.vault_pupils_allow({A1},{staff},false)::text, 0)'),
  ('vault_delete', 'a payee of A1', 'left(public.vault_delete({A1},''payees'',array[(select card from t.cards where org = ''A1'')],null)::text, 0)'),
  ('vault_history', 'payees of A1', 'left(public.vault_history({A1},''payees'')::text, 0)'),
  ('vault_people_list', 'A1', 'left(public.vault_people_list({A1})::text, 0)'),
  ('vault_people_set', 'staff in A1', 'left(public.vault_people_set({A1},{staff},null)::text, 0)'),
  ('vault_erase_state', 'timetables of A1', 'left(public.vault_erase_state({A1},''schedule'')::text, 0)'),
  ('vault_erase_ask', 'payees of A1', 'left(public.vault_erase_ask({A1},''Org A1'',''payees'')::text, 0)'),
  ('vault_erase_cancel', 'timetables of A1', 'left(public.vault_erase_cancel({A1},''schedule'')::text, 0)'),
  ('vault_erase', 'timetables of A1, asked by the owner', 'left(public.vault_erase({A1},''Org A1'',''schedule'')::text, 0)'),
  ('vault_open', 'a payee of B', 'left(public.vault_open(''made up'',{B},''payees'',array[(select card from t.cards where org = ''B'')],''view'')::text, 0)'),
  ('vault_before', 'a payee of B', 'left(public.vault_before(''made up'',{B},''payees'',array[(select card from t.cards where org = ''B'')])::text, 0)'),
  ('vault_key', 'payees of B', 'left(public.vault_key(''made up'',{B},''payees'',''k1.m1.''||repeat(''a'',16)||''.''||repeat(''a'',64),repeat(''a'',43))::text, 0)'),
  ('vault_rewrap', 'payees of B', 'left(public.vault_rewrap(''made up'',{B},''payees'',''k1.m1.''||repeat(''a'',16)||''.''||repeat(''a'',64),''k1.m1.''||repeat(''a'',16)||''.''||repeat(''a'',64),repeat(''a'',43))::text, 0)'),
  ('vault_save', 'payees of B', 'left(public.vault_save(''made up'',{B},''payees'',''k1.m1.''||repeat(''a'',16)||''.''||repeat(''a'',64),''[]'')::text, 0)'),
  ('vault_twins', 'payees of B', 'left(public.vault_twins(''made up'',{B},''payees'',''{}'',''{}'')::text, 0)'),
  ('vault_bin', 'payees of B', 'left(public.vault_bin(''made up'',{B},''payees'')::text, 0)'),
  ('vault_restore_see', 'a payee of B', 'left(public.vault_restore_see(''made up'',{B},''payees'',(select batch from t.cards where org = ''B''))::text, 0)'),
  ('vault_mine', 'own hours in B', 'left(public.vault_mine(''made up'',{B})::text, 0)'),
  ('vault_mine_pupils', 'own pupils in B', 'left(public.vault_mine_pupils(''made up'',{B})::text, 0)'),
  ('vault_mine_pupils_on', 'own pupils in B', 'nullif(public.vault_mine_pupils_on({B}), false)::text'),
  ('vault_pupils_allowed', 'B', 'left(public.vault_pupils_allowed({B})::text, 0)'),
  ('vault_pupils_allow', 'staff in B', 'left(public.vault_pupils_allow({B},{staff},false)::text, 0)'),
  ('vault_delete', 'a payee of B', 'left(public.vault_delete({B},''payees'',array[(select card from t.cards where org = ''B'')],null)::text, 0)'),
  ('vault_history', 'payees of B', 'left(public.vault_history({B},''payees'')::text, 0)'),
  ('vault_people_list', 'B', 'left(public.vault_people_list({B})::text, 0)'),
  ('vault_people_set', 'staff in B', 'left(public.vault_people_set({B},{staff},null)::text, 0)'),
  ('vault_erase_state', 'timetables of B', 'left(public.vault_erase_state({B},''schedule'')::text, 0)'),
  ('vault_erase_ask', 'payees of B', 'left(public.vault_erase_ask({B},''Org B'',''payees'')::text, 0)'),
  ('vault_erase_cancel', 'timetables of B', 'left(public.vault_erase_cancel({B},''schedule'')::text, 0)'),
  ('vault_erase', 'timetables of B, asked by other', 'left(public.vault_erase({B},''Org B'',''schedule'')::text, 0)'),
  ('vault_restore', 'a payee of A1', 'left(public.vault_restore(''made up'',{A1},''payees'',(select batch from t.cards where org = ''A1''),''k1.m1.''||repeat(''a'',16)||''.''||repeat(''a'',64),'''',''[]'')::text, 0)'),
  ('vault_restore', 'a payee of B', 'left(public.vault_restore(''made up'',{B},''payees'',(select batch from t.cards where org = ''B''),''k1.m1.''||repeat(''a'',16)||''.''||repeat(''a'',64),'''',''[]'')::text, 0)'),
  ('vault_state', '', '(select string_agg(distinct t.org((o->>''id'')::uuid), '','' order by t.org((o->>''id'')::uuid)) from jsonb_array_elements(public.vault_state()->''orgs'') o)'),
  -- the system admin only
  ('admin_list_users', '', '(select left(count(*)::text, 0) from public.admin_list_users())'), ('admin_set_status', '', 'public.admin_set_status({pending},''approved'')'),
  ('admin_set_license', '', 'public.admin_set_license({pending},current_date+9,''{vat}'',''[]'',1)'), ('admin_set_export_rules', '', 'public.admin_set_export_rules({pending},''{print}'')'),
  ('admin_delete_account', '', 'public.admin_delete_account({blocked},''blocked@test.invalid'')'),
  ('admin_list_support', '', '(select left(count(*)::text, 0) from public.admin_list_support())'), ('admin_answer_support', '', 'public.admin_answer_support((select min(id) from t.msgs),''ok'',true)'),
  ('admin_jobs', '', 'left(public.admin_jobs()::text, 0)'),
  ('admin_clear_errors', '', 'public.admin_clear_errors()'),
  ('admin_list_content', '', '(select left(count(*)::text, 0) from public.admin_list_content())'), ('admin_save_content', '', 'public.admin_save_content(''screen:x'',''screen'',''{}'',''unverified'','''')'),
  ('admin_expose_content', '', 'public.admin_expose_content(''screen:hidden'',true)'), ('admin_delete_content', '', 'public.admin_delete_content(''screen:hidden'')'),
  ('admin_list_packages', '', '(select left(count(*)::text, 0) from public.admin_list_packages())'), ('admin_save_package', '', 'public.admin_save_package(null,''New'',12,''{vat}'',1,true)'),
  ('admin_delete_package', '', 'public.admin_delete_package(''33333333-0000-0000-0000-000000000001'')'),
  ('admin_list_signins', '', '(select left(count(*)::text, 0) from public.admin_list_signins(null,false))'), ('admin_device_checkin', '', 'public.admin_device_checkin(repeat(''c'',64))'),
  ('admin_list_devices', '', '(select left(count(*)::text, 0) from public.admin_list_devices(repeat(''d'',64)))'),
  ('admin_set_device', '', 'public.admin_set_device(repeat(''d'',64),''44444444-0000-0000-0000-000000000001'',true,''another name'')'),
  ('admin_save_org', '', 'left(public.admin_save_org(null,''owner'',null,''Owner N'','''','''',''{budget}'',current_date+9,1,5,true)::text, 0)');
create view t.sessions as select id, user_id from auth.sessions where user_agent = 'made up';
create function t.asks(who uuid) returns uuid language sql stable security definer set search_path = '' as $$ select id from auth.sessions where user_id = who and user_agent = 'the one that asks' $$;
create view t.drafts as select id, user_id from public.mail_drafts;
-- "closing" the suggestion of somebody else passes in silence, so look at what happened to it
create function t.done(u uuid, done text) returns text language sql volatile security definer as $$ select case when open then '-' else 'closed it' end from public.mail_drafts where user_id = u $$;
create function t.closing(org uuid, st text, asker uuid) returns integer language plpgsql volatile security definer as $$ begin
  insert into public.org_closures (org_id, org_name, status, asked_by, confirmed_by, confirmed_at, closes_on, ended_at)
    select org, name, st, coalesce(asker, t.id('left')), c, case when c is not null then now() end, case when c is not null then public.today_il() end, case when st = 'closed' then now() end
      from public.orgs, (select case when st <> 'asked' then t.id('admin') end c) q where id = org;
  if st = 'closed' then update public.orgs set active = false where id = org; end if;
  return 1;
end $$;
create view t.msgs as select id from public.support_messages;
grant usage on schema t to anon, authenticated;
grant select on t.drafts, t.msgs, t.sessions, t.cards to anon, authenticated;

do $$ declare x text; begin
  select string_agg(c.relname, ', ') into x from pg_class c where relnamespace = 'public'::regnamespace and relkind in ('r','p','v','m') and not exists (select 1 from t.tables where tab = c.relname);
  if x is not null then raise exception 'Tables without a line in supabase/tests/access.sql: %', x; end if;
  select string_agg(distinct p.proname, ', ') into x from pg_proc p where pronamespace = 'public'::regnamespace and prorettype <> 'trigger'::regtype
     and (has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute')) and not exists (select 1 from t.calls where fn = p.proname);
  if x is not null then raise exception 'Functions open to the site without a line in supabase/tests/access.sql: %', x; end if;
  -- a function that refuses by itself still looks refused below, so the permission of visitors is checked here
  select string_agg(p.proname, ', ') into x from pg_proc p where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')
     and proname not in ('today_il','html_escape','keepalive','mail_receive');
  if x is not null then raise exception 'Functions open to visitors who did not sign in: %', x; end if;
end $$;

-------------------------------------------------------------------------------
-- 3. Try everything. Every try runs with the role and the token the site has, and is always undone.
-------------------------------------------------------------------------------
create function t.try(who text, q text) returns text language plpgsql as $$
declare u t.users%rowtype; r text; o record;
begin
  select * into u from t.users where name = who;
  q := replace(replace(q, '{me}', quote_nullable(case when who <> 'visitor' then u.id end) || '::uuid'), '{else}', quote_literal(t.id(case when who = 'user' then 'removed' else 'user' end)) || '::uuid');
  for o in select name, id from t.users union all select name, id from t.orgs loop q := replace(q, '{' || o.name || '}', quote_literal(o.id) || '::uuid'); end loop;
  begin
    perform set_config('request.jwt.claims', case when who = 'visitor' then '' else jsonb_build_object('sub', u.id, 'aal', u.aal, 'role', 'authenticated', 'session_id', t.asks(u.id))::text end, true);
    execute 'set local role ' || case when who = 'visitor' then 'anon' else 'authenticated' end;
    execute q into r;
    raise exception using errcode = 'ZZ999', message = 'ok' || coalesce(r, '-');
  exception when sqlstate 'ZZ999' then return substr(sqlerrm, 3);
            when insufficient_privilege then return 'x';
            when others then return 'error: ' || split_part(sqlerrm, E'\n', 1);
  end;
end $$;

create table t.res (n serial, kind text, name text, act text, who text, got text);
insert into t.res (kind, name, act, who, got)
  select 'table', x.tab, a.act, u.name, t.try(u.name, case a.act
      when 'read'   then format('select string_agg(distinct l collate "C", '','' order by l collate "C") from (select %s l from public.%I) q', x.label, x.tab)
      when 'change' then format('with q as (update public.%2$I set %3$I = %3$I returning %1$s l) select string_agg(distinct l collate "C", '','' order by l collate "C") from q', x.label, x.tab, x.col)
      else               format('with q as (delete from public.%2$I returning %1$s l) select string_agg(distinct l collate "C", '','' order by l collate "C") from q', x.label, x.tab) end)
    from t.tables x cross join (values (1, 'read'), (3, 'change'), (4, 'delete')) a(o, act) cross join t.users u order by x.tab, a.o, u.n;
insert into t.res (kind, name, act, who, got)
  select 'table', tab, 'add', who, coalesce(string_agg(k, ',' order by k collate "C") filter (where got = 'yes'), max(got)) from (
    select x.tab, u.n, u.name who, i.key k, case when i.key = '' then t.try(u.name, format('insert into public.%I default values', x.tab)) else
        replace(t.try(u.name, format('with q as (insert into public.%I %s) select ''yes''', x.tab, i.value)), '-', 'yes') end got
      from t.tables x cross join t.users u cross join lateral (select * from jsonb_each_text(x.ins) union all select '', '' where x.ins = '{}') i) q group by tab, n, who;
insert into t.res (kind, name, act, who, got)
  select 'function', c.fn, c.about, u.name, case when r = '' then 'yes' else r end
    from t.calls c cross join t.users u cross join lateral (select t.try(u.name, 'select (' || c.q || ')::text') r) z order by c.fn, c.n, u.n;

-- Shorter words: "own" and "all" instead of lists of names
update t.res r set got = 'own' where kind = 'table' and got = who;
create table t.everything as select tab, (xpath('/row/l/text()', query_to_xml(format('select string_agg(distinct l collate "C", '','' order by l collate "C") l from (select %s l from public.%I) q', label, tab), false, true, '')))[1]::text l from t.tables;
update t.res r set got = 'all' from t.everything e where kind = 'table' and act <> 'add' and tab = name and got = l;

-------------------------------------------------------------------------------
-- 4. Rules that hold whatever access-expected.txt says, so that updating that file cannot hide a hole
-------------------------------------------------------------------------------
do $$ declare x text; begin
  select string_agg(format('%s %s %s: %s got %s', kind, name, act, who, got), E'\n' order by n) into x from t.res r
   where got not in ('x', '-') and got not like 'error:%' and (
        (who = 'visitor' and not (kind = 'function' and name in ('today_il','html_escape','keepalive','mfa_ok')))
     -- whoever is not a user right now reaches at most what is their own
     or (kind = 'table' and who in ('pending','blocked','expired','half','ended','left','removed','owner1','admin1') and got <> 'own'
         and not (name in ('orgs','org_members') and got = case who when 'left' then 'A1' when 'ended' then 'E' when 'owner1' then 'A' end))
     -- the admin's functions
     or (kind = 'function' and name like 'admin\_%' and who <> 'admin')
     -- closing an organization takes two people, and only the admin closes, or opens what was closed
     or (name = 'leave_confirm' and act like '%own request%') or (kind = 'function' and who <> 'admin' and (name = 'leave_close' or name = 'leave_cancel' and act like '%already closed%'))
     or (name = 'leave_copy' and who in ('staff','external','manager','ended'))
     -- nobody but the admin sees another user's row, or another owner's organization
     or (kind = 'table' and who <> 'admin' and exists (select 1 from t.users u where u.name = any (string_to_array(got, ',')) and u.name <> who))
     or (kind = 'table' and who <> 'admin' and got = 'all')
     or (kind = 'table' and act = 'add' and got like '%another%')
     or (kind = 'table' and who in ('staff','external','manager','owner') and got ~ '(^|,)[BE](:|,|$)')
     or (kind = 'table' and who = 'other' and got ~ '(^|,)[AE]')
     or (kind = 'table' and who in ('staff','external','manager') and got ~ '(^|,)A2')
     or (kind = 'function' and who <> 'admin' and got not in ('true','false','yes') and (who <> 'other' and got ~ '\mB\M' or who not in ('staff','external','manager','owner') and got ~ '\mA[12]?\M'))
     or (kind = 'function' and act like '%another%' and who <> 'admin')
     or (kind = 'function' and act ~ '\mB\M' and who not in ('other','admin')) or (kind = 'function' and act ~ '\mA1?\M' and who = 'other'));
  if x is not null then raise exception E'These must never be allowed:\n%', x; end if;
end $$;

\echo '# Written by scripts/test-access.sh --write. Do not edit by hand. What the words mean: the top of access.sql.'
\echo '#'
select '#   ' || rpad(name, 9) || about from t.users order by n;
\echo
select kind || ' ' || name || case when act <> '' then ', ' || act else '' end || E'\n' || string_agg('    ' || got || ': ' || whos, E'\n' order by o)
  from (select kind, r.name, act, got, min(r.n) f, min(u.n) o, string_agg(who, ' ' order by u.n) whos from t.res r join t.users u on u.name = who group by 1, 2, 3, 4) q
 group by kind, name, act order by kind desc, name collate "C", case act when 'read' then 1 when 'add' then 2 when 'change' then 3 when 'delete' then 4 else min(f) end;
\echo
\echo '# Functions that nobody can call from the site'
select 'closed ' || oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace
   and not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute') order by oid::regprocedure::text collate "C";
rollback;
