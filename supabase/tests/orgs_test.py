"""Separation tests for supabase/orgs.sql. Run through run.sh. All names and numbers are made up."""
import json, subprocess, sys

bad = ran = 0

def psql(sql):
    r = subprocess.run(['psql', '-XqAtU', 'postgres', '-v', 'ON_ERROR_STOP=1'], input=sql, capture_output=True, text=True)
    return (r.stdout.strip(), None) if r.returncode == 0 else (None, r.stderr.strip())

def db(sql):
    out, err = psql(sql)
    if err: sys.exit(f'setup failed: {err}\n{sql}')
    return out

def as_(user, sql, aal='aal1'):
    """Runs sql the way the site does: role authenticated, with this user's token."""
    claims = json.dumps({'sub': U[user], 'aal': aal})
    return psql(f"set role authenticated; set request.jwt.claims = '{claims}'; {sql}")

def check(name, ok, got=''):
    global bad, ran
    ran += 1
    if not ok:
        bad += 1; print('FAIL', name, '|', got)

def eq(name, res, want): check(name, res == (want, None), res)
def no(name, res, why): check(name, res[1] is not None and why in res[1], res)

def account(name, confirmed=True, mfa=False):
    uid = db(f"insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ('{name}@example.test', {'now()' if confirmed else 'null'}, jsonb_build_object('org_name', 'Org')) returning id")
    if mfa: db(f"insert into auth.mfa_factors (user_id, status) values ('{uid}', 'verified')")
    U[name] = uid

M2 = 'aal2'
U = {}
account('admin', mfa=True)
db(f"update public.profiles set status='approved', approved_at=now(), role='admin' where id='{U['admin']}'")

def save_org(kind, parent, name, code, mods, until, inst=5, memb=20, target='null', active='true'):
    p = f"'{parent}'" if parent else 'null'
    return (f"select public.admin_save_org({target}, '{kind}', {p}, '{name}', '', '{code}', array{mods}::text[], {until}, {inst}, {memb}, {active})")

YEAR = 'current_date + 365'
A  = as_('admin', save_org('owner', None, 'Owner A', '', ['budget','staff','salary'], YEAR), M2)[0]
B  = as_('admin', save_org('owner', None, 'Owner B', '', ['budget','staff','salary'], YEAR), M2)[0]
A1 = as_('admin', save_org('institution', A, 'School A1', '001', ['budget','staff'], 'null'), M2)[0]
A2 = as_('admin', save_org('institution', A, 'School A2', '002', ['budget','salary'], 'null'), M2)[0]
B1 = as_('admin', save_org('institution', B, 'School B1', '001', ['budget','staff'], 'null'), M2)[0]
S  = as_('admin', save_org('institution', None, 'Standalone', '009', ['budget'], YEAR), M2)[0]
check('admin opens organizations', all([A, B, A1, A2, B1, S]))
no('admin needs two-factor', as_('admin', save_org('owner', None, 'X Y', '', ['budget'], YEAR)), 'two-factor')
no('unknown module', as_('admin', save_org('owner', None, 'X Y', '', ['nope'], YEAR), M2), 'unknown module')

def invite(by, org, who, role, perms='{}', aal=M2, until='null'):
    return as_(by, f"select public.org_invite('{org}', '{who}@example.test', '{role}', 'title', '{perms}', {until})->>'id'", aal)

def join(by, org, who, role, perms='{}', mfa=False):
    if who not in U: account(who, mfa=mfa)
    i, err = invite(by, org, who, role, perms)
    if err: sys.exit(f'invite {who}: {err}')
    out, err = as_(who, f"select public.org_accept_invite('{i}')", M2 if mfa else 'aal1')
    if err: sys.exit(f'accept {who}: {err}')

# --- people -------------------------------------------------------------------------------------------------
join('admin', A, 'ownerA', 'manager', mfa=True)
join('admin', B, 'ownerB', 'manager', mfa=True)
join('ownerA', A1, 'headA1', 'manager', mfa=True)
join('ownerA', A2, 'headA2', 'manager', mfa=True)
join('ownerB', B1, 'headB1', 'manager', mfa=True)
join('headA1', A1, 'secA1', 'staff', '{"budget":"read","staff":"write"}')
join('ownerA', A, 'finA', 'staff', '{"budget":"write"}')
join('headA1', A1, 'cpaA1', 'external', '{"budget":"read"}', mfa=True)
account('stranger')

def add(user, org, key, module, aal='aal1'):
    return as_(user, f"insert into public.org_items (org_id, key, module, data) values ('{org}', '{key}', '{module}', '{{\"v\":1}}') returning key", aal)

eq('head writes in own school', add('headA1', A1, 'b1', 'budget', M2), 'b1')
eq('head writes staff module', add('headA1', A1, 's1', 'staff', M2), 's1')
eq('other head writes', add('headA2', A2, 'b2', 'budget', M2), 'b2')
eq('other head writes salary', add('headA2', A2, 'p2', 'salary', M2), 'p2')
eq('owner B head writes', add('headB1', B1, 'b3', 'budget', M2), 'b3')
eq('owner writes at owner level', add('ownerA', A, 'top', 'budget', M2), 'top')

# --- reading ------------------------------------------------------------------------------------------------
KEYS = "select coalesce(string_agg(key, ',' order by key), '') from public.org_items"
eq('owner A sees all of A and nothing of B', as_('ownerA', KEYS, M2), 'b1,b2,p2,s1,top')
eq('owner B sees only B', as_('ownerB', KEYS, M2), 'b3')
eq('head A1 sees only A1', as_('headA1', KEYS, M2), 'b1,s1')
eq('head A2 sees only A2', as_('headA2', KEYS, M2), 'b2,p2')
eq('secretary sees A1 modules given', as_('secA1', KEYS), 'b1,s1')
eq('owner-level staff: one module, all schools', as_('finA', KEYS), 'b1,b2,top')
eq('external sees nothing directly', as_('cpaA1', KEYS, M2), '')
eq('stranger sees nothing', as_('stranger', KEYS), '')
eq('admin sees all', as_('admin', KEYS, M2), 'b1,b2,b3,p2,s1,top')
eq('admin without two-factor sees nothing', as_('admin', KEYS), '')
eq('manager without two-factor sees nothing', as_('headA1', KEYS), '')
ORGS = "select string_agg(name, ',' order by name) from public.orgs"
eq('head sees own school only', as_('headA1', ORGS, M2), 'School A1')
eq('owner sees owner and its schools', as_('ownerA', ORGS, M2), 'Owner A,School A1,School A2')
eq('stranger sees no organization', as_('stranger', ORGS), '')
no('visitor cannot read', psql('set role anon; select * from public.org_items'), 'permission denied')
no('visitor cannot call', psql(f"set role anon; select * from public.org_open('{A1}', 'budget')"), 'permission denied')
eq('personal files stay private', as_('ownerA', "select count(*) from public.items", M2), '0')

# --- writing ------------------------------------------------------------------------------------------------
DENY = 'row-level security'
no('read-only module refuses insert', add('secA1', A1, 'x', 'budget'), DENY)
eq('write module accepts insert', add('secA1', A1, 's2', 'staff'), 's2')
eq('read-only update changes nothing', as_('secA1', "with u as (update public.org_items set data='{}' where key='b1' returning 1) select count(*) from u"), '0')
eq('read-only delete removes nothing', as_('secA1', "with u as (delete from public.org_items where key='b1' returning 1) select count(*) from u"), '0')
no('cannot turn a record into a read-only module', as_('secA1', "update public.org_items set module='budget' where key='s2'"), DENY)
no('no insert in a sister school', add('headA1', A2, 'x', 'budget', M2), DENY)
no('no insert at the owner', add('headA1', A, 'x', 'budget', M2), DENY)
no('no insert in another owner', add('ownerA', B1, 'x', 'budget', M2), DENY)
no('module the school does not have', add('ownerA', A1, 'x', 'salary', M2), DENY)
no('external cannot insert', add('cpaA1', A1, 'x', 'budget', M2), DENY)
no('a record cannot change school', as_('ownerA', f"update public.org_items set org_id='{A2}' where key='b1'", M2), 'cannot move')
as_('ownerA', f"update public.org_items set created_by='{U['headB1']}', updated_by='{U['headB1']}', data='{{\"v\":2}}' where key='b1'", M2)
eq('author cannot be faked', psql("select created_by || ' ' || updated_by from public.org_items where key='b1'"), f"{U['headA1']} {U['ownerA']}")
for t in ('orgs', 'org_members', 'org_invites'):
    no(f'{t}: no direct change even for the owner', as_('ownerA', f'delete from public.{t}', M2), 'permission denied')
    no(f'{t}: no direct insert', as_('ownerA', f'insert into public.{t} default values', M2), 'permission denied')

# --- external users: only through org_open, and logged ---------------------------------------------------------
VIEWS = "select count(*) from public.audit_log where action='org_view'"
no('external without two-factor opens nothing', as_('cpaA1', f"select * from public.org_open('{A1}', 'budget')"), 'not allowed')
eq('external opens the module', as_('cpaA1', f"select string_agg(key, ',') from public.org_open('{A1}', 'budget')", M2), 'b1')
eq('the opening is logged', psql(VIEWS + f" and actor='{U['cpaA1']}' and detail->>'module'='budget'"), '1')
no('external: other module', as_('cpaA1', f"select * from public.org_open('{A1}', 'staff')", M2), 'not allowed')
no('external: other school', as_('cpaA1', f"select * from public.org_open('{A2}', 'budget')", M2), 'not allowed')
eq('staff opens too', as_('secA1', f"select count(*) from public.org_open('{A1}', 'budget')"), '1')
eq('without a log row', psql(VIEWS), '1')

# --- who may appoint whom -----------------------------------------------------------------------------------
no('head cannot appoint a head', invite('headA1', A1, 'n1', 'manager'), 'level above')
no('owner manager cannot appoint an owner manager', invite('ownerA', A, 'n1', 'manager'), 'level above')
no('head cannot invite elsewhere', invite('headA1', A2, 'n1', 'staff', '{"budget":"read"}'), 'not allowed')
no('owner cannot invite to another owner', invite('ownerA', B1, 'n1', 'staff', '{"budget":"read"}'), 'not allowed')
no('staff cannot invite', invite('secA1', A1, 'n1', 'staff', '{"budget":"read"}', 'aal1'), 'not allowed')
no('head without two-factor cannot invite', invite('headA1', A1, 'n1', 'staff', '{"budget":"read"}', 'aal1'), 'not allowed')
no('cannot give a module the school lacks', invite('headA1', A1, 'n1', 'staff', '{"salary":"read"}'), 'not allowed')
no('external cannot get write', invite('headA1', A1, 'n1', 'external', '{"budget":"write"}'), 'not allowed')
no('staff without modules', invite('headA1', A1, 'n1', 'staff'), 'at least one module')
no('bad email', as_('headA1', f"select public.org_invite('{A1}', 'a@b.c,d@e.f', 'staff', '', '{{\"budget\":\"read\"}}', null)", M2), 'bad email')

def set_member(by, org, who, role, perms='{}'):
    return as_(by, f"select public.org_set_member('{org}', '{U[who]}', '{role}', '', '{perms}', null)", M2)
no('head cannot promote', set_member('headA1', A1, 'secA1', 'manager'), 'level above')
no('head cannot change self', set_member('headA1', A1, 'headA1', 'staff', '{"budget":"read"}'), 'own permissions')
no('head cannot reach another school', set_member('headA1', A2, 'headA2', 'staff', '{"budget":"read"}'), 'not allowed')
eq('head changes a secretary', set_member('headA1', A1, 'secA1', 'staff', '{"budget":"read"}'), '')
eq('the change applies at once', as_('secA1', KEYS), 'b1')
LIST = "select string_agg(split_part(email, '@', 1), ',' order by email) from public.org_list_members('%s')"
eq('head lists own staff', as_('headA1', LIST % A1, M2), 'cpaA1,headA1,secA1')
no('head cannot list another school', as_('headA1', LIST % A2, M2), 'not allowed')
no('staff cannot list', as_('secA1', LIST % A1), 'not allowed')
eq('staff sees only own membership', as_('secA1', 'select count(*) from public.org_members'), '1')
eq('profiles stay closed', as_('headA1', 'select count(*) from public.profiles', M2), '1')

# --- institutions and modules by the owner ---------------------------------------------------------------------
A3 = as_('ownerA', f"select public.org_add_institution('{A}', 'School A3', '3', array['budget'])", M2)
check('owner adds a school', A3[1] is None, A3)
no('not beyond the license modules', as_('ownerA', f"select public.org_add_institution('{A}', 'School A4', '4', array['loan'])", M2), 'not licensed')
no('head cannot add a school', as_('headA1', f"select public.org_add_institution('{A}', 'School A4', '4', array['budget'])", M2), 'not allowed')
no('head cannot give own school modules', as_('headA1', f"select public.org_set_modules('{A1}', array['budget','staff','salary'])", M2), 'not allowed')
db(f"update public.orgs set max_institutions = 3 where id = '{A}'")
no('institution quota', as_('ownerA', f"select public.org_add_institution('{A}', 'School A4', '4', array['budget'])", M2), 'quota')
eq('owner removes a module', as_('ownerA', f"select public.org_set_modules('{A1}', array['staff'])", M2), '')
eq('and it closes below', as_('secA1', KEYS), '')
eq('owner restores it', as_('ownerA', f"select public.org_set_modules('{A1}', array['budget','staff'])", M2), '')
db(f"update public.orgs set modules = array['staff','salary'] where id = '{A}'")
eq('a module removed from the license closes everywhere', as_('ownerA', KEYS, M2), 'p2,s1,s2')
db(f"update public.orgs set modules = array['budget','staff','salary'] where id = '{A}'")

# --- license, suspension, dates --------------------------------------------------------------------------------
db(f"update public.orgs set license_until = public.today_il() - 1 where id = '{A}'")
eq('expired license closes the data', as_('headA1', KEYS, M2), '')
no('and managing', invite('headA1', A1, 'n1', 'staff', '{"budget":"read"}'), 'not allowed')
eq('but the other owner works', as_('ownerB', KEYS, M2), 'b3')
db(f"update public.orgs set license_until = public.today_il() where id = '{A}'")
eq('last day still works', as_('headA1', KEYS, M2), 'b1,s1,s2')
db(f"update public.orgs set active = false where id = '{A}'")
eq('closed owner closes its schools', as_('headA1', KEYS, M2), '')
db(f"update public.orgs set active = true, license_until = current_date + 365 where id = '{A}'")
db(f"update public.org_members set valid_until = public.today_il() - 1 where user_id = '{U['cpaA1']}'")
no('external after the end date', as_('cpaA1', f"select * from public.org_open('{A1}', 'budget')", M2), 'not allowed')
db(f"update public.org_members set valid_until = null where user_id = '{U['cpaA1']}'")
as_('admin', f"select public.admin_set_status('{U['secA1']}', 'blocked')", M2)
eq('blocked account loses the organization', as_('secA1', KEYS), '')
db(f"update public.profiles set status = 'approved' where id = '{U['secA1']}'")
db(f"insert into auth.mfa_factors (user_id, status) values ('{U['secA1']}', 'verified')")
eq('staff with two-factor on needs the second step', as_('secA1', KEYS), '')
eq('and works after it', as_('secA1', KEYS, M2), 'b1')

# --- invitations ------------------------------------------------------------------------------------------------
P = '{"budget":"read"}'
i1 = invite('headA1', A1, 'newbie', 'staff', P)[0]
sent = lambda: int(db('select count(*) from net.sent'))
eq('one email to the invited address', psql("select body->'to'->0->>'email' from net.sent order by id desc limit 1"), 'newbie@example.test')
before = sent()
account('newbie', confirmed=False)
no('unverified address cannot join', as_('newbie', f"select public.org_accept_invite('{i1}')"), 'not found')
eq('and does not see the invitation', as_('newbie', 'select count(*) from public.org_my_invites()'), '0')
db(f"update auth.users set email_confirmed_at = now() where id = '{U['newbie']}'")
check('no join-request email about an invited person', sent() == before, sent() - before)
account('walkin')
check('a regular request still emails the admin', sent() == before + 1, sent() - before)
no('someone else cannot use the invitation', as_('stranger', f"select public.org_accept_invite('{i1}')"), 'not found')
eq('invited person sees it', as_('newbie', "select org_name || ' ' || role from public.org_my_invites()"), 'School A1 staff')
eq('before joining nothing is open', as_('newbie', KEYS), '')
eq('joins', as_('newbie', f"select public.org_accept_invite('{i1}')"), A1)
eq('and reaches the module', as_('newbie', KEYS), 'b1')
eq('approved, without a personal license', psql(f"select status || ' ' || coalesce(license_until::text, 'none') from public.profiles where id='{U['newbie']}'"), 'approved none')
no('so calculations in the personal file stay closed', as_('newbie', "insert into public.items (key, kind, data, ts) values ('k', 'calc', '{}', 1)"), 'module not licensed')
no('an invitation works once', as_('newbie', f"select public.org_accept_invite('{i1}')"), 'not found')
no('already a member', invite('headA1', A1, 'newbie', 'staff', P), 'already a member')

account('late'); i = invite('headA1', A1, 'late', 'staff', P)[0]
db(f"update public.org_invites set expires_at = now() - interval '1 minute' where id = '{i}'")
no('expired invitation', as_('late', f"select public.org_accept_invite('{i}')"), 'expired')
i = invite('headA1', A1, 'late', 'staff', P)[0]
eq('can be declined', as_('late', f"select public.org_cancel_invite('{i}')"), '')
no('declined is final', as_('late', f"select public.org_accept_invite('{i}')"), 'not found')
i = invite('headA1', A1, 'late', 'staff', P)[0]
no('another school cannot cancel it', as_('headA2', f"select public.org_cancel_invite('{i}')", M2), 'not allowed')
db(f"update public.profiles set status = 'blocked' where id = '{U['late']}'")
no('blocked account cannot join', as_('late', f"select public.org_accept_invite('{i}')"), 'account not allowed')
db(f"update public.profiles set status = 'pending', approved_at = now(), license_until = current_date + 9 where id = '{U['late']}'")
no('suspended account is not reopened', as_('late', f"select public.org_accept_invite('{i}')"), 'account not allowed')

account('extra'); i = invite('headA1', A1, 'extra', 'staff', P)[0]
eq('owner removes the head', as_('ownerA', f"select public.org_remove_member('{A1}', '{U['headA1']}')", M2), '')
eq('who loses everything', as_('headA1', KEYS, M2), '')
no('and whose open invitations stop', as_('extra', f"select public.org_accept_invite('{i}')"), 'not found')
used = int(db(f"select count(*) from public.org_members m join public.orgs o on o.id=m.org_id where '{A}' in (o.id, o.parent)"))
db(f"update public.orgs set max_members = {used} where id = '{A}'")
no('member quota covers the whole owner', invite('ownerA', A2, 'n1', 'staff', P), 'quota')
db(f"update public.orgs set max_members = 1 where id = '{S}'")
join('admin', S, 'headS', 'manager', mfa=True)
eq('standalone head reaches only it', as_('headS', ORGS, M2), 'Standalone')

# --- org_state: everything the site asks at sign-in -----------------------------------------------------------------
ST = "select %s from (select public.org_state() s) x"
NAMES = ST % "(select string_agg(o->>'name', ',') from jsonb_array_elements(s->'orgs') o)"
FLAGS = ST % "concat_ws(' ', s->>'member', s->>'need_2fa', jsonb_array_length(s->'invites'), jsonb_array_length(s->'orgs'))"
eq('state: owner manages the owner and its schools', as_('ownerA', NAMES, M2), 'Owner A,School A1,School A2,School A3')
eq('state: a head only the school', as_('headA2', NAMES, M2), 'School A2')
eq('state: a manager who skipped the second step gets nothing', as_('ownerB', "select (s->>'member') || (s->>'need_2fa') || (s->'orgs')::text from (select public.org_state() s) x"), 'falsefalse[]')
account('cpaB'); i = invite('headB1', B1, 'cpaB', 'external', P)[0]
eq('state: invited, still waiting for approval', as_('cpaB', FLAGS), 'false false 1 0')
as_('cpaB', f"select public.org_accept_invite('{i}')")
eq('state: external without two-factor is told so', as_('cpaB', FLAGS), 'true true 0 0')
eq('state: external with it manages nothing', as_('cpaB', FLAGS, M2), 'true false 0 0')
eq('state: staff', as_('finA', FLAGS), 'true false 0 0')
eq('state: stranger', as_('stranger', FLAGS), 'false false 0 0')
eq('state: seats counted over the whole owner', as_('headA2', ST % "s->'orgs'->0->>'used'", M2),
   db(f"select (select count(*) from public.org_members m join public.orgs o on o.id=m.org_id where '{A}' in (o.id,o.parent)) + (select count(*) from public.org_invites i join public.orgs o on o.id=i.org_id where '{A}' in (o.id,o.parent) and accepted_at is null and cancelled_at is null and expires_at>now())"))
no('state: closed to visitors', psql('set role anon; select public.org_state()'), 'permission denied')

# --- internal helpers, audit, account deletion -----------------------------------------------------------------------
for f in (f"org_send_invite('{i}')", f"org_check_quota('{A}', 1)", f"org_drop_invites_of('{U['ownerB']}', '{B}')", 'org_my_email()',
          f"org_check_grant('{A1}', 'staff', '{P}', null)", "org_check_modules(array['budget'])"):
    no(f'helper closed: {f[:20]}', as_('ownerA', f'select public.{f}', M2), 'permission denied')
eq('nothing is open to visitors', psql(r"select count(*) from pg_proc p where p.pronamespace='public'::regnamespace and (p.proname like 'org\_%' or p.proname in ('admin_save_org','audit_orgs')) and has_function_privilege('anon', p.oid, 'execute')"), '0')
for _ in range(5): invite('headB1', B1, 'often', 'staff', P)
no('one address gets at most five invitations a day', invite('headB1', B1, 'often', 'staff', P), 'invited too often')
eq('the last invitation stays open', psql("select count(*) from public.org_invites where email='often@example.test' and accepted_at is null and cancelled_at is null"), '1')
old = db(f"select name from public.orgs where id='{B1}'")
db(f"update public.orgs set name='go https://evil.test/x a@b.test' where id='{B1}'")
invite('headB1', B1, 'plain', 'staff', P)
eq('typed names do not become links in the mail', psql("select body->>'htmlContent' like '%go https evil test x a b test%' and body->>'htmlContent' not like '%evil.test%' from net.sent order by id desc limit 1"), 't')
db(f"update public.orgs set name='{old}' where id='{B1}'")
eq('audit has every kind', psql("select string_agg(distinct action, ',' order by action) from public.audit_log where action ~ '^(org|member|invite)_'"),
   'invite_add,invite_change,member_add,member_change,member_delete,org_add,org_change,org_item_add,org_item_change,org_view')
eq('audit holds no typed names or values', psql("select count(*) from public.audit_log where detail::text ~ 'School|Owner A|\"v\": *[0-9]'"), '0')
eq('managers cannot read the audit log', as_('ownerA', 'select count(*) from public.audit_log', M2), '0')
db(f"delete from auth.users where id = '{U['secA1']}'")
eq('deleting an account keeps the school data', psql("select count(*) from public.org_items where key='s2'"), '1')
eq('and removes the membership', psql(f"select count(*) from public.org_members where user_id='{U['secA1']}'"), '0')

print(f'{ran - bad} of {ran} passed')
sys.exit(bad > 0)
