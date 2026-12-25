"""Tests for supabase/requests.sql: who sees, who approves, and what is refused. Run through run.sh, after orgs_test.py,
on the same throwaway database. All names and numbers are made up."""
import json, subprocess, sys

bad = ran = 0
U = {}
M2 = 'aal2'

def psql(sql):
    r = subprocess.run(['psql', '-XqAtU', 'postgres', '-v', 'ON_ERROR_STOP=1'], input=sql, capture_output=True, text=True)
    return (r.stdout.strip(), None) if r.returncode == 0 else (None, r.stderr.strip())

def db(sql):
    out, err = psql(sql)
    if err: sys.exit(f'setup failed: {err}\n{sql}')
    return out

HIGH = set()   # signed in with two-factor
def as_(user, sql, aal=None):
    claims = json.dumps({'sub': U[user], 'aal': aal or (M2 if user in HIGH else 'aal1')})
    return psql(f"set role authenticated; set request.jwt.claims = '{claims}'; {sql}")

def check(name, ok, got=''):
    global bad, ran
    ran += 1
    if not ok:
        bad += 1; print('FAIL', name, '|', got)

def eq(name, res, want): check(name, res == (want, None), res)
def ok(name, res): check(name, res[1] is None, res)
def no(name, res, why): check(name, res[1] is not None and why in res[1], res)

def account(name, mfa=False):
    U[name] = db(f"insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ('r-{name}@example.test', now(), '{{\"full_name\":\"{name}\"}}') returning id")
    db(f"update public.profiles set status='approved', approved_at=now() where id='{U[name]}'")
    if mfa: HIGH.add(name)

def org(kind, parent, name, code, mods="array['expenses','upkeep']"):
    p = f"'{parent}'" if parent else 'null'
    lic = 'null' if parent else 'current_date + 365'
    return db(f"insert into public.orgs (kind, parent, name, code, modules, license_until, max_members) values ('{kind}', {p}, '{name}', '{code}', {mods}, {lic}, 50) returning id")

def member(o, who, role, perms='{}', mfa=False):
    if who not in U: account(who, mfa)
    db(f"insert into public.org_members (org_id, user_id, role, perms) values ('{o}', '{U[who]}', '{role}', '{perms}')")

W = '{"expenses":"write","upkeep":"write"}'
A  = org('owner', None, 'Req Owner A', '')
A1 = org('institution', A, 'Req School A1', '501')
A2 = org('institution', A, 'Req School A2', '502')
B  = org('owner', None, 'Req Owner B', '')
B1 = org('institution', B, 'Req School B1', '501')
S  = org('institution', None, 'Req Standalone', '509')
member(A, 'top', 'manager', mfa=True)
member(A, 'fin', 'staff', '{"expenses":"write"}')
member(A1, 'head', 'manager', mfa=True)
member(A1, 'sec', 'staff', W)
member(A1, 'teacher', 'staff', '{"expenses":"write"}')
member(A1, 'clerk', 'staff', '{"expenses":"read"}')
member(A1, 'fixer', 'staff', '{"upkeep":"write"}')
member(A1, 'cpa', 'external', '{"expenses":"read"}', mfa=True)
member(A2, 'head2', 'manager', mfa=True)
member(B, 'topB', 'manager', mfa=True)
member(S, 'solo', 'manager', mfa=True)
member(S, 'soloSec', 'staff', W)
account('nobody')
account('sys', mfa=True)
db(f"update public.profiles set role='admin' where id='{U['sys']}'")

q = lambda o: json.dumps(o, ensure_ascii=False).replace("'", "''")
def save(user, o, kind, d, send=False, target=None, rev=None, aal=None):
    t = f"'{target}'" if target else 'null'
    return as_(user, f"select public.req_save({t}, {rev or 'null'}, '{o}', '{kind}', '{q(d)}', {str(send).lower()})", aal)
def rev(i): return db(f"select rev from public.org_requests where id='{i}'")
def status(i): return db(f"select status from public.org_requests where id='{i}'")
def act(user, i, a, note='', extra=None, r=None, aal=None):
    return as_(user, f"select public.req_act('{i}', {r or rev(i)}, '{a}', '{note}', '{q(extra or {})}')", aal)
def rows(user, mod='expenses', since='null', aal=None):
    out, err = as_(user, f"select public.req_list('{mod}', {since})", aal)
    return (json.loads(out), None) if not err else (None, err)
def ids(user, mod='expenses'):
    d, err = rows(user, mod)
    return {r['id'] for r in d['rows']} if d else err

ACT = {'title': 'Camp', 'category': 'c', 'part': 'p', 'date': '2027-01-10', 'note': '', 'items': [
    {'name': 'Hall', 'supplier': 'Hall Ltd', 'plan': '1000'}, {'name': 'Sound', 'supplier': '', 'plan': '250.50'}]}
EXP = {'title': 'Hall rent', 'supplier': 'Hall Ltd', 'amount': '1000.10', 'date': '2026-01-05', 'doc_kind': 'invoice', 'doc_no': '77', 'pay_to': 'supplier'}

# --- closed tables and visitors ------------------------------------------------------------------------------
for t in ('org_requests', 'org_request_steps'):
    no(f'{t} closed for reading', as_('top', f'select * from public.{t}'), 'permission denied')
    no(f'{t} closed for writing', as_('top', f'insert into public.{t} default values'), 'permission denied')
no('visitor cannot list', psql("set role anon; select public.req_list('expenses', null)"), 'permission denied')
no('helper closed', as_('top', "select * from public.req_access('expenses')"), 'permission denied')
no('outsider', rows('nobody'), 'not allowed')
MODS = "select public.req_modules()->>'%s'"
eq('menu: secretary has both', as_('sec', MODS % 'modules'), '["expenses", "upkeep"]')
eq('menu: caretaker has upkeep', as_('fixer', MODS % 'modules'), '["upkeep"]')
eq('menu: outsider has none', as_('nobody', MODS % 'modules'), '[]')
eq('menu: manager without two-factor has none', as_('head', MODS % 'modules', 'aal1'), '[]')
eq('and is told why', as_('head', MODS % 'need_2fa', 'aal1'), 'true')
eq('with two-factor nothing to tell', as_('head', MODS % 'need_2fa'), 'false')
eq('staff do not need it', as_('sec', MODS % 'need_2fa'), 'false')
eq('external without two-factor has none', as_('cpa', MODS % 'modules', 'aal1'), '[]'); eq('and is told why', as_('cpa', MODS % 'need_2fa', 'aal1'), 'true')
db(f"insert into auth.mfa_factors (user_id, status) values ('{U['head']}', 'verified')")   # has it, and has not typed the code yet
eq('a password alone does not show what the license opens', as_('head', MODS % 'need_for', 'aal1'), '[]')
eq('and nothing is offered', as_('head', MODS % 'need_2fa', 'aal1'), 'false')
db(f"delete from auth.mfa_factors where user_id = '{U['head']}'")

# --- activity: approval before it happens --------------------------------------------------------------------
a1, err = save('sec', A1, 'activity', ACT); check('secretary asks for an activity', not err, err)
eq('total computed on the server', psql(f"select amount from public.org_requests where id='{a1}'"), '1250.50')
no('not in another school', save('sec', A2, 'activity', ACT), 'not allowed')
no('not in another owner', save('top', B1, 'activity', ACT), 'not allowed')
no('read-only member', save('clerk', A1, 'activity', ACT), 'not allowed')
no('external', save('cpa', A1, 'activity', ACT), 'not allowed')
no('caretaker has no expenses', save('fixer', A1, 'activity', ACT), 'not allowed')
no('manager without two-factor', save('head', A1, 'activity', ACT, aal='aal1'), 'not allowed')
no('no title', save('sec', A1, 'activity', {**ACT, 'title': ' '}), 'title missing')
no('no items', save('sec', A1, 'activity', {**ACT, 'items': []}), 'items missing')
no('negative cost', save('sec', A1, 'activity', {**ACT, 'items': [{'name': 'x', 'plan': '-5'}]}), 'bad amount')
no('too long', save('sec', A1, 'activity', {**ACT, 'title': 'x' * 101}), 'too long')
no('unknown kind', save('sec', A1, 'gift', ACT), 'bad request')
i, _ = save('sec', A1, 'activity', {**ACT, 'bank': '12-600-1', 'status': 'approved'})
eq('unknown fields are dropped', psql(f"select data ? 'bank' or status <> 'submitted' from public.org_requests where id='{i}'"), 'f')
ok('writer cancels', act('sec', i, 'cancel'))

no('expense needs the approval first', save('sec', A1, 'expense', {**EXP, 'activity': a1}, True), 'activity not approved')
for who in ('sec', 'head', 'fin', 'head2', 'topB', 'sys', 'clerk', 'cpa'):
    no(f'{who} cannot approve an activity', act(who, a1, 'approve'), 'allowed' if who not in ('sec', 'head', 'fin') else 'above approves')
no('return needs a reason', act('top', a1, 'return'), 'note missing')
ok('owner returns', act('top', a1, 'return', 'too much'))
old = rev(a1)
ok('fixed and sent again', save('sec', A1, 'activity', {**ACT, 'items': [{'name': 'Hall', 'plan': '900'}]}, target=a1, rev=old))
no('approval of the older version is refused', act('top', a1, 'approve', r=old), 'changed meanwhile')
no('owner without two-factor', act('top', a1, 'approve', aal='aal1'), 'not allowed')
ok('owner approves', act('top', a1, 'approve'))
no('approved is locked', save('sec', A1, 'activity', ACT, target=a1, rev=rev(a1)), 'locked')
no('approved cannot be cancelled', act('sec', a1, 'cancel'), 'locked')
own, _ = save('top', A1, 'activity', ACT); ok('the owner may approve their own', act('top', own, 'approve'))
hd, _ = save('head', A1, 'activity', ACT); no('a head may not', act('head', hd, 'approve'), 'above approves')
so, _ = save('solo', S, 'activity', ACT); ok('without an owner, the manager is the top', act('solo', so, 'approve'))
ss, _ = save('soloSec', S, 'activity', ACT); no('but not the secretary there', act('soloSec', ss, 'approve'), 'above approves')

# --- expenses ------------------------------------------------------------------------------------------------
e1, err = save('sec', A1, 'expense', {**EXP, 'activity': a1}, True); check('expense sent for payment', not err, err)
no('same document twice', save('teacher', A1, 'expense', EXP, True), 'org_requests_doc')
e2, _ = save('teacher', A1, 'expense', {**EXP, 'supplier': '', 'doc_kind': 'receipt', 'doc_no': '', 'pay_to': 'me', 'amount': '45'})
eq('recorded only', (status(e2), None), 'recorded')
no('no document, no payment', save('teacher', A1, 'expense', {**EXP, 'doc_kind': 'none', 'doc_no': ''}, True), 'document missing')
no('a record only is not sent', save('teacher', A1, 'expense', {**EXP, 'doc_no': '78', 'pay_to': 'none'}, True), 'document missing')
no('supplier needed', save('teacher', A1, 'expense', {**EXP, 'supplier': '', 'doc_no': '79'}), 'supplier missing')
for v in ('-infinity', 'yesterday', '0001-01-01'): no('date ' + v, save('teacher', A1, 'expense', {**EXP, 'doc_no': '80', 'date': v}), 'bad date')
no('future date', save('teacher', A1, 'expense', {**EXP, 'doc_no': '80', 'date': '2099-01-01'}), 'bad date')
no('zero', save('teacher', A1, 'expense', {**EXP, 'doc_no': '80', 'amount': '0'}), 'bad amount')
no('activity of another school', save('head2', A2, 'expense', {**EXP, 'activity': a1}), 'activity not approved')

E = {e1, e2}
eq('teacher sees only their expense', (ids('teacher') & E, None), {e2})
eq('secretary only theirs', (ids('sec') & E, None), {e1})
for who in ('head', 'top', 'fin', 'clerk', 'cpa', 'sys'):
    eq(f'{who} sees all of the school', (ids(who) & E, None), E)
eq('other school sees none', (ids('head2') & (E | {a1}), None), set())
eq('other owner sees none', (ids('topB') & (E | {a1}), None), set())
eq('activities are seen by the module', (a1 in ids('teacher'), None), True)
no('nor by its number', act('teacher', e1, 'note', 'x'), 'not allowed')
eq('an external opening is logged', psql(f"select count(*) > 0 from public.audit_log where action='org_view' and actor='{U['cpa']}' and detail->>'org'='{A1}'"), 't')
no('teacher cannot edit another expense', save('teacher', A1, 'expense', EXP, target=e1, rev=rev(e1)), 'not allowed')

no('head cannot approve payment', act('head', e1, 'approve'), 'above approves')
no('finance cannot approve', act('fin', e1, 'approve'), 'above approves')
no('not paid before approval', act('fin', e1, 'pay', extra={'paid_on': '2026-02-01'}), 'locked')
ok('owner approves payment', act('top', e1, 'approve'))
no('the activity is held by its approved expense', act('top', a1, 'return', 'x'), 'has approved expenses')
no('school cannot mark as paid', act('head', e1, 'pay', extra={'paid_on': '2026-02-01'}), 'not allowed')
no('no future payment', act('fin', e1, 'pay', extra={'paid_on': '2099-02-01'}), 'bad date')
no('date needed', act('fin', e1, 'pay'), 'bad date')
ok('finance marks as paid', act('fin', e1, 'pay', extra={'paid_on': '2026-02-01'}))
no('paid is locked', act('top', e1, 'return', 'x'), 'locked')
no('undo needs a reason', act('fin', e1, 'unpay'), 'note missing')
ok('undo', act('fin', e1, 'unpay', 'bounced')); eq('back to approved', (status(e1), None), 'approved')
no('an invoice is already there', act('sec', e1, 'invoice', extra={'invoice_no': '5'}), 'locked')
r = rows('top')[0]
eq('activity shows what was used', ([x['used'] for x in r['rows'] if x['id'] == a1], None), [1000.10])
no('activity with expenses is not cancelled', act('top', a1, 'return', 'x'), 'has approved')

e3, _ = save('sec', A1, 'expense', {**EXP, 'doc_kind': 'demand', 'doc_no': '9'}, True)
ok('demand approved', act('top', e3, 'approve')); ok('and paid', act('top', e3, 'pay', extra={'paid_on': '2026-02-01'}))
ok('invoice added later', act('sec', e3, 'invoice', extra={'invoice_no': '1234'}))
eq('kept', psql(f"select data->>'invoice_no' || status from public.org_requests where id='{e3}'"), '1234paid')

# --- contracts and reports: approved inside, for one exact file --------------------------------------------------
F1, F2 = 'a' * 64, 'b' * 64
CON = {'title': 'Building lease', 'supplier': 'Lease Ltd', 'amount': '12000', 'date': '2026-09-01', 'until': '2027-08-31', 'file_hash': F1}
no('a contract needs its file', save('sec', A1, 'contract', {**CON, 'file_hash': ''}), 'file missing')
no('a bad fingerprint', save('sec', A1, 'contract', {**CON, 'file_hash': 'zz'}), 'bad file mark')
no('the other side', save('sec', A1, 'contract', {**CON, 'supplier': ''}), 'other side missing')
no('ends before it starts', save('sec', A1, 'contract', {**CON, 'until': '2026-01-01'}), 'bad date')
no('caretaker', save('fixer', A1, 'contract', CON), 'not allowed')
k1, err = save('sec', A1, 'contract', CON); check('contract sent', not err, err)
eq('always waits for approval', (status(k1), None), 'submitted')
eq('teacher does not see it', (k1 in ids('teacher'), None), False)
no('nor by its number', act('teacher', k1, 'done'), 'not allowed')
eq('head sees it', (k1 in ids('head'), None), True)
eq('other school does not', (k1 in ids('head2'), None), False)
W8 = "select coalesce(public.req_modules()->'waiting'->>'expenses','0')"
n0 = int(as_('top', W8)[0]); check('the owner has something waiting', n0 >= 1, n0)
eq('the head has none to decide', as_('head', W8), '0'); eq('nor the other owner', as_('topB', W8), '0'); eq('nor without two-factor', as_('top', W8, 'aal1'), '0')
no('head cannot approve', act('head', k1, 'approve'), 'above approves')
no('not signed before approval', act('sec', k1, 'done'), 'locked')
no('another file', act('top', k1, 'approve', extra={'file_hash': F2}), 'file differs'); eq('still waits', (status(k1), None), 'submitted')
ok('the same file', act('top', k1, 'approve', extra={'file_hash': F1}))
eq('one less waits', as_('top', W8), str(n0 - 1))
SEEN = "select seen->>'%s' from public.org_request_steps where request_id='%s' and action='approve' order by id desc limit 1"
eq('the approval says the file was compared', psql(SEEN % ('file_checked', k1)), 'true')
eq('and keeps what was approved', psql(f"select (seen->'data'->>'title') || (seen->>'amount') || (seen->'data'->>'file_hash' = '{F1}') from public.org_request_steps where request_id='{k1}' and action='approve'"), 'Building lease12000.00true')
no('approved contract is locked', save('sec', A1, 'contract', {**CON, 'file_hash': F2}, target=k1, rev=rev(k1)), 'locked')
ok('owner takes it back', act('top', k1, 'return', 'new text'))
ok('new file', save('sec', A1, 'contract', {**CON, 'title': 'Lease v2', 'file_hash': F2}, target=k1, rev=rev(k1)))
ok('approved without comparing', act('top', k1, 'approve')); eq('and it says so', psql(SEEN % ('file_checked', k1)), 'false')
eq('the first approval still holds the first text', psql(f"select seen->'data'->>'title' from public.org_request_steps where request_id='{k1}' and action='approve' order by id limit 1"), 'Building lease')
x = [y for y in rows('sec')[0]['rows'] if y['id'] == k1][0]
eq('the list tells which version was approved', ([(s['rev'], s['checked']) for s in x['steps'] if s['action'] == 'approve'], None), [(1, True), (4, False)])
no('reader cannot mark it', act('clerk', k1, 'done'), 'not allowed')
ok('signed with the other side', act('sec', k1, 'done', 'signed copy in the office')); no('locked after', act('top', k1, 'return', 'x'), 'locked')
no('undo needs a reason', act('sec', k1, 'reopen'), 'note missing'); ok('undo', act('sec', k1, 'reopen', 'wrong one')); eq('approved again', (status(k1), None), 'approved')
no('no payment on a contract', act('top', k1, 'pay', extra={'paid_on': '2026-02-01'}), 'not allowed')
RPT = {'title': 'Yearly report', 'supplier': 'Registrar', 'date': '2026-06-30'}
d1, err = save('head', A1, 'report', RPT); check('a report may have no file and no sum', not err, err)
no('head does not approve a report', act('head', d1, 'approve'), 'above approves')
no('no file to compare with', act('top', d1, 'approve', extra={'file_hash': F1}), 'file differs')
ok('owner approves', act('top', d1, 'approve')); ok('handed in', act('head', d1, 'done', 'ref 55'))
e4, err = save('sec', A1, 'expense', {**EXP, 'doc_no': '91', 'file_hash': F1}, True); check('an invoice may have a fingerprint', not err, err)
no('wrong invoice file', act('top', e4, 'approve', extra={'file_hash': F2}), 'file differs'); ok('right one', act('top', e4, 'approve', extra={'file_hash': F1}))

# --- orders and calls ----------------------------------------------------------------------------------------
ORD = {'items': [{'name': 'Toner', 'qty': '2'}], 'note': '', 'urgent': True}
REP = {'title': 'Broken handle', 'place': 'Class 4', 'urgent': False, 'note': ''}
o1, err = save('fixer', A1, 'order', ORD); check('caretaker orders', not err, err)
no('teacher without upkeep', save('teacher', A1, 'order', ORD), 'not allowed')
no('secretary does not approve', act('sec', o1, 'approve'), 'above approves')
no('not ordered before approval', act('sec', o1, 'ordered'), 'locked')
ok('head approves an order', act('head', o1, 'approve')); ok('ordered', act('sec', o1, 'ordered')); ok('received', act('fixer', o1, 'done'))
o2, _ = save('head', A1, 'order', ORD)
no('head does not approve their own', act('head', o2, 'approve'), 'your own request'); ok('the owner does', act('top', o2, 'approve'))
o3, _ = save('sec', A1, 'order', ORD)
ok('head edits the order', save('head', A1, 'order', {**ORD, 'items': [{'name': 'Gold', 'qty': '1'}]}, target=o3, rev=rev(o3)))
no('and then cannot approve it', act('head', o3, 'approve'), 'your own request')
c1, err = save('sec', A1, 'repair', REP); check('call opened', not err, err)
no('a call has no approval', act('head', c1, 'approve'), 'above approves')
no('assigned only to the staff there', act('head', c1, 'assign', extra={'handler': U['head2']}), 'no such member')
ok('assigned', act('sec', c1, 'assign', extra={'handler': U['fixer']}))
ok('started', act('fixer', c1, 'start')); ok('note', act('fixer', c1, 'note', 'waiting for a part')); ok('done', act('fixer', c1, 'done'))
no('reopen needs a reason', act('sec', c1, 'reopen'), 'note missing'); ok('reopened', act('sec', c1, 'reopen', 'broke again'))
r = rows('head', 'upkeep')[0]
x = [y for y in r['rows'] if y['id'] == c1][0]
eq('history with names', ([s['by'] for s in x['steps']][:4], None), ['sec', 'sec', 'fixer', 'fixer'])
eq('people to assign', ({p['name'] for p in r['people'] if p['org'] == A1}, None), {'sec', 'fixer'})
no('caretaker cannot open the expenses', rows('fixer'), 'not allowed')
no('modules do not mix', act('teacher', c1, 'done'), 'not allowed')
no('admin only reads', act('sys', c1, 'note', 'x'), 'not allowed')
ok('done again', act('fixer', c1, 'done'))
eq('old closed ones are left out by date', (c1 in {y['id'] for y in rows('head', 'upkeep', "current_date + 1")[0]['rows']}, None), False)

# --- license, module and account ------------------------------------------------------------------------------
db(f"update public.orgs set modules = array['upkeep'] where id='{A}'")
no('module removed above closes it below', rows('head'), 'not allowed'); no('and writing', act('top', hd, 'approve'), 'not allowed')
db(f"update public.orgs set modules = array['expenses','upkeep'], license_until = public.today_il() - 1 where id='{A}'")
no('expired license', rows('top'), 'not allowed')
db(f"update public.orgs set license_until = current_date + 9 where id='{A}'")
db(f"delete from auth.users where id='{U['teacher']}'")
eq('a deleted account leaves the record', (e2 in ids('head'), None), True)
eq('audit holds no names, amounts or notes', psql("select count(*) from public.audit_log where action like 'request_%' and detail::text ~ 'Hall|Toner|handle|1000\\.10|bounced|Lease|aaaaaaaa'"), '0')
eq('audit has the changes', psql(f"select detail->'status' from public.audit_log where detail->>'request'='{e1}' order by id limit 2"), '"submitted"\n["submitted", "approved"]')

print(f'requests: {ran - bad} of {ran} passed')
sys.exit(bad > 0)
