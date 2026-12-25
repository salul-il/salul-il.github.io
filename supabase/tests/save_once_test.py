"""A save that reaches the server twice (supabase/save-once.sql). Run through run.sh, after requests_together_test.py, on the
same throwaway database. All names are made up."""
import json, subprocess, sys, time, uuid

bad = ran = 0
def check(name, good, got=''):
    global bad, ran
    ran += 1
    if not good: bad += 1; print('FAIL', name, '|', got)
def psql(sql, name='save-once'):
    return subprocess.Popen(['psql', '-XqAtU', 'postgres', '-v', 'ON_ERROR_STOP=1', f'dbname={DB} application_name={name}'],
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
def run(sql):
    out, err = psql(sql).communicate(sql); return out.strip(), err.strip()
def db(sql):
    out, err = run(sql)
    if err: sys.exit(f'setup failed: {err}\n{sql}')
    return out
DB = subprocess.run(['psql', '-XqAtU', 'postgres', '-c', 'select current_database()'], capture_output=True, text=True).stdout.strip()

U = {}
def who(user): return f"set role authenticated; set request.jwt.claims = '{json.dumps({'sub': U[user], 'aal': 'aal2'})}'; "
def lit(o): return "'" + json.dumps(o, ensure_ascii=False).replace("'", "''") + "'::jsonb"
def call(what, args, key): return f"select public.save_once('{key}', '{what}', {lit(args)})"
def once(user, what, args, key):
    """The answer, or the text of the error"""
    out, err = run(who(user) + call(what, args, key)); return err or json.loads(out)
new = lambda: str(uuid.uuid4())
def account(name):
    U[name] = db(f"insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ('once-{name}@example.test', now(), '{{\"full_name\":\"{name}\"}}') returning id")
    db(f"insert into auth.mfa_factors (user_id, status) values ('{U[name]}', 'verified'); update public.profiles set status='approved', approved_at=now(), license_until=current_date + 90 where id='{U[name]}'")
for n in ('boss', 'clerk', 'clerk2', 'gone', 'sys'): account(n)
db(f"update public.profiles set role='admin' where id='{U['sys']}'")
O = db("insert into public.orgs (kind, name, modules, license_until, max_institutions, max_members) values ('owner', 'Once Owner', array['expenses','upkeep'], current_date + 90, 9, 50) returning id")
S = db(f"insert into public.orgs (kind, parent, name, modules) values ('institution', '{O}', 'Once School', array['expenses','upkeep']) returning id")
W = '{"expenses":"write","upkeep":"write"}'
db(f"insert into public.org_members (org_id, user_id, role, perms) values ('{O}', '{U['boss']}', 'manager', '{{}}'), ('{S}', '{U['clerk']}', 'staff', '{W}'), ('{S}', '{U['clerk2']}', 'staff', '{W}'), ('{S}', '{U['gone']}', 'staff', '{W}')")

EXP = {'title': 'Paint', 'amount': '100', 'date': '2026-01-05', 'doc_kind': 'none', 'pay_to': 'none'}
KINDS = {'activity': {'title': 'Trip', 'items': [{'name': 'Bus', 'plan': '10'}]}, 'expense': EXP, 'report': {'title': 'Yearly', 'supplier': 'Office'},
         'contract': {'title': 'Rent', 'supplier': 'Hall', 'file_hash': 'a' * 64}, 'order': {'items': [{'name': 'Pens'}]}, 'repair': {'title': 'Tap'}}
req = lambda kind, d, send=False, org=S: {'org': org, 'req_kind': kind, 'd': d, 'send': send}
rows = lambda title: int(db(f"select count(*) from public.org_requests where org_id = '{S}' and data->>'title' = '{title}'"))
total = lambda: db(f"select (select count(*) from public.org_requests where org_id = '{S}') || ' ' || (select count(*) from public.org_request_steps s join public.org_requests r on r.id = s.request_id where r.org_id = '{S}')")

# every kind of request: the second arrival adds neither a request nor a step, and gets the id of the first
for kind, d in KINDS.items():
    k = new(); a = once('clerk', 'request', req(kind, d), k); mid = total(); b = once('clerk', 'request', req(kind, d), k)
    check(kind + ': saved', isinstance(a, dict) and not a['again'], a)
    check(kind + ': the second arrival gets the first', isinstance(b, dict) and b['again'] and b['same'] and b['result'] == a['result'], b)
    check(kind + ': nothing was added', total() == mid, total())
    c = once('clerk', 'request', req(kind, d), new())
    check(kind + ': the same on purpose, with a new id, is another one', isinstance(c, dict) and c['result'] != a['result'], c)

# the order that a slow line makes: a corrected version arrives, and the first version only after it
k = new(); a = once('clerk', 'request', req('repair', {'title': 'Corrected'}), k); b = once('clerk', 'request', req('repair', {'title': 'First version'}), k)
check('a late first version is not saved', rows('First version') == 0 and rows('Corrected') == 1, b)
check('and the answer says that it is not the same', b['again'] and not b['same'] and b['result'] == a['result'], b)
b = once('clerk', 'request', {'send': False, 'd': {'title': 'Corrected'}, 'req_kind': 'repair', 'org': S}, k)
check('another order of the fields is the same content', b['same'], b)

# after the first was changed, paid or cancelled, a late arrival still changes nothing
k = new(); a = once('clerk', 'request', req('repair', {'title': 'Lamp'}), k)
db(who('clerk') + f"select public.req_act('{a['result']}', 1, 'cancel', '', '{{}}')"); mid = total(); once('clerk', 'request', req('repair', {'title': 'Lamp'}), k)
check('a cancelled call does not come back', total() == mid and rows('Lamp') == 1)

# a refused save leaves nothing, so the same id works after the mistake is corrected
k = new(); a = once('clerk', 'request', req('repair', {'title': ''}), k); check('a refusal is the same refusal', 'title missing' in a, a)
check('and keeps no id', db(f"select count(*) from public.save_keys where save_id = '{k}'") == '0')
a = once('clerk', 'request', req('repair', {'title': 'Fixed text'}), k); check('the same id after a correction', isinstance(a, dict) and not a['again'], a)

# ids belong to one user
b = once('clerk2', 'request', req('repair', {'title': 'Of another'}), k); check('the id of another user means nothing', isinstance(b, dict) and not b['again'] and rows('Of another') == 1, b)
b = once('clerk', 'support', {'topic': 'idea', 'body': 'made up'}, k); check('an id is for one kind of save', 'bad request' in b, b)
for args, w in ((req('repair', {'title': 'x'}, org=O), 'not allowed'), (req('repair', None), 'bad request'), ({}, 'bad request')):
    b = once('clerk', 'request', args, new()); check('refused: ' + w, w in b, b)
check('an unknown kind of save', 'bad request' in once('clerk', 'delete', {}, new()))
check('without an id', 'bad request' in run(who('clerk') + "select public.save_once(null, 'support', '{\"topic\":\"idea\",\"body\":\"made up\"}')")[1])
check('nobody signed in', 'not allowed' in run("set role authenticated; set request.jwt.claims = '{}'; " + call('support', {}, new()))[1])

# two arrivals at the same moment, with each ending of the first one
def wait(name):
    for _ in range(200):
        if db(f"select count(*) from pg_stat_activity where application_name = '{name}' and wait_event_type = 'Lock'") == '1': return True
        time.sleep(0.02)
for how, n in (('commit', 'Both'), ('rollback', 'Only second')):
    k = new(); one = who('clerk') + 'begin; ' + call('request', req('repair', {'title': n}), k) + ';\n'
    a = psql('', 'once-a'); a.stdin.write(one); a.stdin.flush(); a.stdout.readline()
    b = psql('', 'once-b'); b.stdin.write(one + 'commit;\n'); b.stdin.close(); b.stdin = None
    check(f'{how}: the second waits', wait('once-b'))
    a.communicate(how + ';\n'); out, err = b.communicate()
    check(f'{how}: one row', rows(n) == 1 and not err and json.loads(out)['again'] == (how == 'commit'), (rows(n), out, err))
k = new(); l = [psql('', f'once-{i}') for i in range(12)]
for p in l: p.stdin.write(who('clerk') + call('request', req('repair', {'title': 'Twelve'}), k) + ';'); p.stdin.close(); p.stdin = None
out = [p.communicate() for p in l]; check('twelve at once: one row, one id', rows('Twelve') == 1 and len({json.loads(o)['result'] for o, e in out}) == 1, out)

# the other saves
def twice(user, what, args, count, name):
    k = new(); was = int(db(count)); a = once(user, what, args, k); b = once(user, what, args, k)
    check(name + ': one row for two arrivals', isinstance(a, dict) and isinstance(b, dict) and b['again'] and b['result'] == a['result'] and int(db(count)) == was + 1, (a, b))
twice('clerk', 'support', {'topic': 'bug', 'body': 'made up text'}, f"select count(*) from public.support_messages where user_id = '{U['clerk']}'", 'message')
twice('boss', 'institution', {'owner_id': O, 'org_name': 'New School', 'org_code': '', 'mods': ['upkeep']}, f"select count(*) from public.orgs where parent = '{O}'", 'institution')
twice('boss', 'invite', {'target': S, 'to_email': 'once-new@example.test', 'new_role': 'staff', 'new_title': '', 'new_perms': {'upkeep': 'read'}, 'until': None}, f"select count(*) from public.org_invites where org_id = '{S}'", 'invitation')
twice('sys', 'org', {'org_kind': 'owner', 'org_parent': None, 'org_name': 'Once New Owner', 'org_reg_no': '', 'org_code': '', 'mods': ['upkeep'], 'until': '2027-06-01', 'max_inst': 2, 'max_memb': 5, 'is_active': True}, "select count(*) from public.orgs where kind = 'owner'", 'owner')
check('what was opened is what was sent', db("select modules::text || license_until || max_institutions || max_members || active from public.orgs where name = 'Once New Owner'") == '{upkeep}2027-06-0125true')
twice('sys', 'org', {'org_kind': 'institution', 'org_parent': O, 'org_name': 'Once Under', 'org_reg_no': '', 'org_code': '', 'mods': [], 'until': None, 'max_inst': 0, 'max_memb': None, 'is_active': True}, f"select count(*) from public.orgs where parent = '{O}'", 'institution by the admin')
# an invitation that was cancelled does not open again by a late arrival, which is worse than two of them
k = new(); inv = {'target': S, 'to_email': 'once-back@example.test', 'new_role': 'staff', 'new_title': '', 'new_perms': {'upkeep': 'read'}, 'until': None}; a = once('boss', 'invite', inv, k)
run(who('boss') + f"select public.org_cancel_invite('{a['result']['id']}')"); once('boss', 'invite', inv, k)
check('a cancelled invitation stays cancelled', db("select count(*) from public.org_invites where email = 'once-back@example.test' and cancelled_at is null") == '0')

# what is kept: no content, 30 days, and nothing of an account that was deleted
check('no content is kept', db("select count(*) from public.save_keys where to_jsonb(save_keys)::text ~ 'Paint|made up|once-new|New School'") == '0')
db(f"update public.save_keys set at = now() - interval '31 days' where user_id = '{U['clerk2']}'"); db(f"update public.save_keys set at = now() - interval '29 days' where user_id = '{U['sys']}'")
once('clerk', 'request', req('repair', {'title': 'Cleaner'}), new())
check('older than 30 days are removed, and younger stay', db(f"select (select count(*) from public.save_keys where user_id = '{U['clerk2']}') || ' ' || (select count(*) from public.save_keys where user_id = '{U['sys']}')") == '0 2')
once('gone', 'request', req('repair', {'title': 'Before leaving'}), new()); db(f"delete from auth.users where id = '{U['gone']}'")
check('a deleted account leaves no ids', db(f"select count(*) from public.save_keys where user_id = '{U['gone']}'") == '0')
for t in ('select * from public.save_keys', "insert into public.save_keys (user_id, save_id, what, mark) values (auth.uid(), gen_random_uuid(), 'support', '')", 'delete from public.save_keys'):
    check('the table is closed', 'permission denied' in run(who('sys') + t)[1])

print(f'save-once: {ran - bad} of {ran} passed'); sys.exit(bool(bad))
