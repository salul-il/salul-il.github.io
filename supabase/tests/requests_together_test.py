"""Two people on one request at the same moment (supabase/requests.sql). Run through run.sh, after requests_test.py, on the same
throwaway database. In every test one session does its step and stays open, a second one starts, and the test checks that the
second really waits. Then the first one ends, and the test looks at what the second one got. All names are made up."""
import json, subprocess, sys, time

bad = ran = 0
def check(name, good, got=''):
    global bad, ran
    ran += 1
    if not good: bad += 1; print('FAIL', name, '|', got)
def db(sql):
    r = subprocess.run(['psql', '-XqAtU', 'postgres', '-v', 'ON_ERROR_STOP=1'], input=sql, capture_output=True, text=True)
    if r.returncode: sys.exit(f'setup failed: {r.stderr}\n{sql}')
    return r.stdout.strip()

class Person:
    """One connection of one user. start() sends a statement and does not wait for the answer; end() waits for it."""
    count = 0
    def __init__(self, user, sql, hold=False):
        Person.count += 1; self.name = f'together-{Person.count}'
        self.p = subprocess.Popen(['psql', '-XqAtU', 'postgres', '-v', 'ON_ERROR_STOP=1', f'dbname={DB} application_name={self.name}'],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        who = f"set role authenticated; set request.jwt.claims = '{json.dumps({'sub': U[user], 'aal': 'aal2'})}';" if user else ''
        self.p.stdin.write(f"{who} begin; {sql};\n" + ('' if hold else 'commit;\n')); self.p.stdin.flush()
        if hold: self.until("state = 'idle in transaction'")
        else: self.p.stdin.close(); self.p.stdin = None
    def state(self, what): return db(f"select count(*) from pg_stat_activity where application_name = '{self.name}' and {what}") == '1'
    def until(self, what):
        for _ in range(200):
            if self.state(what): return True
            if self.p.poll() is not None: return False
            time.sleep(0.02)
        return False
    def waits(self): return self.until("wait_event_type = 'Lock'")
    def end(self, how='commit'):
        """The error, or None"""
        if self.p.stdin: self.p.stdin.write(how + ';\n'); self.p.stdin.flush()
        _, err = self.p.communicate(timeout=30)
        return err.strip() if self.p.returncode else None

def race(name, first, second, want, how='commit', lets=None):
    """first and second: (user, sql). want: part of the error that the second one gets, or None when it must succeed."""
    a = Person(*first, hold=True); b = Person(*second)
    check(name + ': the second one waits', b.waits())
    e1 = a.end(how); e2 = b.end()
    check(name + ': the first one', e1 is None, e1)
    check(name + ': the second one', e2 is None if want is None else want in (e2 or ''), e2)

DB = db('select current_database()')
U = {}
W = '{"expenses":"write","upkeep":"write"}'
def org(kind, parent, name):
    return db(f"""insert into public.orgs (kind, parent, name, modules, license_until, max_members) values ('{kind}', {f"'{parent}'" if parent else 'null'},
      '{name}', array['expenses','upkeep'], {'null' if parent else 'current_date + 365'}, 50) returning id""")
def member(o, who, role, perms='{}'):
    U[who] = db(f"insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ('tog-{who}@example.test', now(), '{{\"full_name\":\"{who}\"}}') returning id")
    db(f"update public.profiles set status='approved', approved_at=now() where id='{U[who]}'; insert into public.org_members (org_id, user_id, role, perms) values ('{o}', '{U[who]}', '{role}', '{perms}')")
O = org('owner', None, 'Together Owner'); S = org('institution', O, 'Together School')
member(O, 'top', 'manager'); member(O, 'top2', 'manager'); member(O, 'fin', 'staff', W); member(O, 'fin2', 'staff', W)
member(S, 'head', 'manager'); member(S, 'sec', 'staff', W)

n = 0
def save(user, kind, d, send=True, target=None, rev=None):
    t = f"'{target}'" if target else 'null'
    return user, f"select public.req_save({t}, {rev or 'null'}, '{S}', '{kind}', '{json.dumps(d)}', {str(send).lower()})"
def act(user, i, a, rev, note='', extra=None): return user, f"select public.req_act('{i}', {rev}, '{a}', '{note}', '{json.dumps(extra or {})}')"
def do(step):
    e = Person(*step).end()
    if e: sys.exit(f'setup failed: {e}\n{step}')
def new(kind, d, user='sec'):
    do(save(user, kind, d)); return db(f"select id from public.org_requests where org_id='{S}' order by created_at desc limit 1")
def activity(): return new('activity', {'title': 'Trip', 'items': [{'name': 'Bus', 'plan': '900'}]})
def exp(**more):
    global n; n += 1
    return {'title': 'Bus', 'supplier': 'Bus Ltd', 'amount': '100', 'date': '2026-01-05', 'doc_kind': 'invoice', 'doc_no': f't{n}', 'pay_to': 'supplier', **more}
def state(i): return db(f"select status || ' ' || rev || ' ' || amount from public.org_requests where id='{i}'")
def steps(i): return db(f"select string_agg(action, ' ' order by id) from public.org_request_steps where request_id='{i}'")
PAID = {'paid_on': '2026-02-01'}
def is_(name, got, want): check(name, got == want, got)

# --- the same step twice ---------------------------------------------------------------------------------------
e = new('expense', exp())
race('two owners approve', act('top', e, 'approve', 1), act('top2', e, 'approve', 1), 'changed meanwhile'); is_('approved once', steps(e), 'submit approve')
race('two people mark as paid', act('fin', e, 'pay', 2, extra=PAID), act('fin2', e, 'pay', 2, extra=PAID), 'changed meanwhile'); is_('paid once', steps(e), 'submit approve pay')
e = new('expense', exp())
race('one approves, the other rejects', act('top', e, 'approve', 1), act('top2', e, 'reject', 1, 'no'), 'changed meanwhile'); is_('the first one holds', state(e), 'approved 2 100.00')
d = exp(); race('the same document from two people', save('sec', 'expense', d), save('head', 'expense', d), 'org_requests_doc')

# --- a change against an approval ------------------------------------------------------------------------------
e = new('expense', d := exp())
race('a change, and then the approval of what was seen before it', save('sec', 'expense', {**d, 'amount': '9000'}, target=e, rev=1), act('top', e, 'approve', 1), 'changed meanwhile')
is_('the new amount waits', state(e), 'submitted 2 9000.00')
race('an approval, and then a change', act('top', e, 'approve', 2), save('sec', 'expense', {**d, 'amount': '1'}, target=e, rev=2), 'changed meanwhile')
is_('the approved amount stays', state(e), 'approved 3 9000.00')
is_('and is what the approval keeps', db(f"select seen->>'amount' || ' ' || (seen->>'rev') from public.org_request_steps where request_id='{e}' and action='approve'"), '9000.00 2')
race('the approval is taken back, and then the payment', act('top', e, 'return', 3, 'wait'), act('fin', e, 'pay', 3, extra=PAID), 'changed meanwhile')
do(save('sec', 'expense', d, target=e, rev=4)); do(act('top', e, 'approve', 5))
race('the payment, and then taking the approval back', act('fin', e, 'pay', 6, extra=PAID), act('top', e, 'return', 6, 'wait'), 'changed meanwhile'); is_('stays paid', state(e), 'paid 7 100.00')
e = new('expense', d := exp())
race('two people change it', save('sec', 'expense', d, target=e, rev=1), save('head', 'expense', d, target=e, rev=1), 'changed meanwhile')
race('cancelled, and then the approval', act('sec', e, 'cancel', 2), act('top', e, 'approve', 2), 'changed meanwhile')
e = new('expense', d := exp())
race('a change that did not end', save('sec', 'expense', {**d, 'amount': '7'}, target=e, rev=1), act('top', e, 'approve', 1), None, how='rollback'); is_('the approval is of what was seen', state(e), 'approved 2 100.00')

# --- an activity and its expenses ------------------------------------------------------------------------------
a = activity(); do(act('top', a, 'approve', 1)); e = new('expense', exp(activity=a))
race('an expense is approved, and its activity is taken back', act('top', e, 'approve', 1), act('top2', a, 'return', 2, 'no'), 'has approved expenses'); is_('the activity stays', state(a), 'approved 2 900.00')
a = activity(); do(act('top', a, 'approve', 1)); e = new('expense', exp(activity=a))
race('an activity is taken back, and its expense is approved', act('top', a, 'return', 2, 'no'), act('top2', e, 'approve', 1), 'activity not approved'); is_('the expense waits', state(e), 'submitted 1 100.00')
a = activity(); do(act('top', a, 'approve', 1))
race('an activity is taken back, and an expense is added', act('top', a, 'return', 2, 'no'), save('sec', 'expense', exp(activity=a)), 'activity not approved')
b = activity(); do(act('top', b, 'approve', 1)); e = new('expense', exp()); f = new('expense', exp())
x = Person(*save('sec', 'expense', exp(activity=b), target=e, rev=1), hold=True); y = Person(*save('sec', 'expense', exp(activity=b), target=f, rev=1))
check('two expenses of one activity do not wait for each other', y.end() is None); check('and both are kept', x.end() is None)

# --- a permission that ends in the middle ----------------------------------------------------------------------
def ends(name, sql, step, why='not allowed'):
    """The permission is removed while the step waits behind another person's step on the same request"""
    global e
    e = new('expense', exp()); r = 1
    if step == 'pay': do(act('top', e, 'approve', 1)); r = 2
    who = {'pay': 'fin', 'approve': 'top', 'change': 'sec'}[step]
    a = Person(None, f"select 1 from public.org_requests where id='{e}' for update", hold=True)
    b = Person(*(save('sec', 'expense', exp(), target=e, rev=1) if step == 'change' else act(who, e, step, r, extra=PAID)))
    check(name + ': waits', b.waits())
    before = state(e); db(sql[0].replace('$', U[who])); a.end(); err = b.end(); db(sql[1].replace('$', U[who]))
    check(name, why in (err or ''), err); is_(name + ': nothing changed', state(e), before)
UNTIL = ("update public.org_members set valid_until = public.today_il() - 1 where user_id='$'", "update public.org_members set valid_until = null where user_id='$'")
READ = ("update public.org_members set perms = '{\"expenses\":\"read\"}' where user_id='$'", f"update public.org_members set perms = '{W}' where user_id='$'")
BLOCK = ("update public.profiles set status='blocked' where id='$'", "update public.profiles set status='approved' where id='$'")
MOD = (f"update public.orgs set modules = array['upkeep'] where id='{O}'", f"update public.orgs set modules = array['expenses','upkeep'] where id='{O}'")
LIC = (f"update public.orgs set license_until = public.today_il() - 1 where id='{O}'", f"update public.orgs set license_until = current_date + 365 where id='{O}'")
ROLE = ("update public.org_members set role='staff', perms='{\"expenses\":\"write\"}' where user_id='$'", "update public.org_members set role='manager', perms='{}' where user_id='$'")
ends('approval after the membership ended', UNTIL, 'approve'); ends('payment after the membership ended', UNTIL, 'pay'); ends('change after the membership ended', UNTIL, 'change')
ends('payment with reading only', READ, 'pay'); ends('change with reading only', READ, 'change')
ends('approval by a blocked account', BLOCK, 'approve'); ends('payment by a blocked account', BLOCK, 'pay')
ends('approval after the screen was closed', MOD, 'approve'); ends('payment after the license ended', LIC, 'pay')
ends('approval after the role changed', ROLE, 'approve', 'above approves')
c = new('repair', {'title': 'Tap'})
check('a member who left is not given a call', 'no such member' in (Person(*act('head', c, 'assign', 1, extra={'handler': U['fin']})).end() or ''))

# --- everything at once: many steps on a few requests, and the record must stay in order ------------------------
a = activity(); do(act('top', a, 'approve', 1)); L = [new('expense', exp(activity=a)) for _ in range(3)]
for _ in range(4):
    P = [Person(*s) for i in L for r in [int(state(i).split()[1])] for s in (act('top', i, 'approve', r), act('top2', i, 'return', r, 'x'),
         act('fin', i, 'pay', r, extra=PAID), act('fin2', i, 'unpay', r, 'x'), save('sec', 'expense', exp(activity=a), target=i, rev=r))]
    P.append(Person(*act('top2', a, 'return', int(state(a).split()[1]), 'x')))
    errs = [x for x in (y.end() for y in P) if x]
    check('no deadlock and no unknown error', all(any(k in x for k in ('changed meanwhile', 'locked', 'has approved expenses', 'activity not approved', 'org_requests_doc')) for x in errs), errs)
is_('one step for every change', db(f"select count(*) from public.org_requests r where r.org_id='{S}' and r.rev <> (select count(*) from public.org_request_steps s where s.request_id=r.id)"), '0')
is_('no approved expense under an activity that is not approved', db(f"select count(*) from public.org_requests e join public.org_requests a on a.id=e.activity_id where e.org_id='{S}' and e.status in ('approved','paid') and a.status<>'approved'"), '0')
is_('no approval by the letter of an older version', db(f"""select count(*) from public.org_request_steps s where s.action='approve' and (s.seen->>'rev')::int <>
  (select count(*) from public.org_request_steps p where p.request_id=s.request_id and p.id < s.id) and s.request_id in (select id from public.org_requests where org_id='{S}')"""), '0')

print(f'requests, two at once: {ran - bad} of {ran} passed')
sys.exit(bad > 0)
