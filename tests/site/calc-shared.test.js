/* Calculators that an institution opened for its people (M-061): who may open which, that a result is saved for the institution and
   not in a personal file, that read-only and pay are not saved, and that text typed by somebody else never becomes a part of the
   page. Invented data, on the local database only. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict');
const H = require('./harness.js');
let S, root, owner, school, second;
const A = '123456', B = '654321', NONE = { license_until: null, modules: [], institutions: [] };   // no personal license
const q = async (sql, ...v) => (await root.query(sql, v)).rows;
const rows = org => q('select module,key,data,created_by from public.org_items where org_id=$1 order by created_at', org);
const text = async (p, s = '#main') => (await p.locator(s).innerText()).replace(/[\u200e\u200f\u2066-\u2069]/g, '');
const join = (org, u, role, perms) => q('insert into public.org_members(org_id,user_id,role,perms) values($1,$2,$3,$4)', org, u.id, role, JSON.stringify(perms));
const enter = async u => S.signIn(await S.context(), u);
const links = p => p.evaluate(() => ['loan', 'vat', 'dates', 'salary', 'strength', 'budget', 'custom', 'tln', 'staff'].filter(x => x === 'custom' ? window.MosditApp.canOpen('new-topic') : window.MosditApp.canOpen(x)));
const loan = async (p, sum) => { await S.show(p, 'loan'); await p.fill('#lp', String(sum)); await p.fill('#lr', '4'); await p.fill('#ln', '12'); };
/* requests that the test itself cut */
const offline = () => S.problems.splice(0, S.problems.length, ...S.problems.filter(x => !/ERR_FAILED|NetworkError|Load failed|access control|Cross-Origin Request Blocked/.test(x)));
const wipe = () => q('delete from public.org_items where org_id = any($1)', [owner, school, second]);
const personal = async u => (await q('select count(*)::int n from public.items where user_id=$1', u.id))[0].n;

before(async () => {
  S = await H.open(); root = S.server.root;
  const add = async (kind, parent, name, code, mods) => (await q('insert into public.orgs(kind,parent,name,code,modules,license_until) values($1,$2,$3,$4,$5,$6) returning id', kind, parent, name, code, mods, parent ? null : '2099-01-01'))[0].id;
  owner = await add('owner', null, 'רשת לדוגמה', '', '{loan,vat,dates,salary,tln,staff,strength,vacation}'); school = await add('institution', owner, 'בית ספר משותף', A, '{loan,vat,salary,tln,staff,strength,vacation}'); second = await add('institution', owner, 'בית ספר שני', B, '{loan,dates}');
});
after(async () => { if (S) await S.stop(); });

test('only what was opened is open, and a result is saved for the institution', async () => {
  const a = await S.server.addUser(NONE), b = await S.server.addUser(NONE), c = await S.server.addUser(NONE);
  await join(school, a, 'staff', { loan: 'write', strength: 'write' }); await join(school, b, 'staff', { loan: 'read' }); await join(school, c, 'staff', { vat: 'write' });
  const p = await enter(a), l = await links(p); assert.ok(l.includes('loan')); for (const x of ['vat', 'salary', 'strength', 'budget', 'custom']) assert.ok(!l.includes(x), x);
  for (const x of ['vat', 'strength', 'salary']) { await S.show(p, x); assert.match(await text(p), /לא כלול ברישיון/, x); }
  await loan(p, 120000); assert.match(await text(p, '[data-orgcalc]'), /נשמר למוסד „בית ספר משותף”/);
  await p.click('#ls'); await S.settle(p); assert.match(await text(p, '#toast'), /נשמר למוסד: בית ספר משותף/);
  const r = await rows(school); assert.equal(r.length, 1); assert.deepEqual([r[0].module, r[0].created_by], ['loan', a.id]); assert.deepEqual(Object.keys(r[0].data).sort(), ['detail', 'inputs', 'label', 'value']);
  assert.equal(await personal(a), 0); assert.match(await text(p, '#hist'), /משותף לאנשי בית ספר משותף/); assert.equal(await p.locator('#hist [data-assign]').count(), 0);
  /* a colleague who may only look: opens it, calculates, and does not save or delete */
  const o = await enter(b); assert.match(await text(o), /120,000/); await S.show(o, 'loan'); await o.click('#hist .btn[data-open]'); await S.settle(o); assert.equal(await o.inputValue('#lp'), '120000');
  assert.match(await text(o, '[data-orgcalc]'), /לחשב, אבל לא לשמור/); await o.click('#ls'); await S.settle(o); assert.match(await text(o, '#toast'), /לצפייה בלבד/); assert.equal((await rows(school)).length, 1); assert.equal(await o.locator('#hist [data-del]').count(), 0);
  const no = await o.evaluate(async id => { try { await window.Backend.orgCalcSave(id, 'loan', 'x1', {}); return 'saved'; } catch (e) { return e.message; } }, school); assert.match(no, /row-level security/);
  assert.match(await o.evaluate(async ([id, k]) => { try { await window.Backend.orgCalcDel(id, k); return 'deleted'; } catch (e) { return e.message; } }, [school, r[0].key]), /row-level/);
  /* another calculator only: nothing of the loan arrives */
  const x = await enter(c); assert.doesNotMatch(await text(x), /120,000/); assert.deepEqual(await x.evaluate(id => window.Backend.orgCalcRows([id], ['loan', 'vat'], 9), school), []);
  /* the one who may write deletes, after a question that says it is for all */
  await p.click('#hist [data-del]'); assert.match(await text(p, '#hist'), /למחוק לכל אנשי בית ספר משותף/); await p.click('.ask .danger'); await S.settle(p); assert.equal((await rows(school)).length, 0);
  for (const y of [p, o, x]) await y.context().close(); S.clean();
});

test('pay opens and is never saved', async () => {
  const u = await S.server.addUser(NONE); await join(school, u, 'staff', { salary: 'write' }); const p = await enter(u);
  await S.show(p, 'salary'); assert.match(await text(p, '[data-orgcalc]'), /לא נשמר/); await p.fill('#gr', '9000'); await p.click('#nsv'); await S.settle(p);
  assert.match(await text(p, '#toast'), /שכר לא נשמר/); assert.equal((await q("select count(*)::int n from public.org_items where module='salary' and org_id=$1", school))[0].n, 0); assert.equal(await personal(u), 0);
  /* a row that came some other way is not shown */
  await q('set session_replication_role=replica');   // a row from before the database refused pay (org-items-limits.sql)
  await q("insert into public.org_items(org_id,key,module,data) values($1,'s1','salary',$2)", school, JSON.stringify({ label: 'שכר סודי', value: '1' })); await q('set session_replication_role=default');
  await p.reload(); await S.settle(p); assert.doesNotMatch(await text(p), /שכר סודי/); await q("delete from public.org_items where key='s1' and org_id=$1", school); await p.context().close(); S.clean();
});

test('several institutions: the choice at the top decides, and nothing is saved without it', async () => {
  const u = await S.server.addUser(NONE); await join(owner, u, 'staff', { loan: 'write', dates: 'write' }); const p = await enter(u);
  await loan(p, 50000); await p.click('#ls'); await S.settle(p); assert.match(await text(p, '#toast'), /בחרו בראש המסך/); assert.equal((await rows(second)).length, 0);
  await p.click('#ctxBody'); await p.click(`dialog [data-v="i:${B}"]`); await S.settle(p); assert.equal(await p.inputValue('#lp'), '50000');
  await p.click('#ls'); await S.settle(p); assert.equal((await rows(second)).length, 1); assert.equal((await rows(school)).length, 0); assert.match(await text(p, '#hist'), /בית ספר שני/);
  await S.show(p, 'dates'); await p.click('#ds'); await S.settle(p); assert.deepEqual((await rows(second)).map(r => r.module), ['loan', 'dates']);
  await p.click('#ctxBody'); await p.click(`dialog [data-v="i:${A}"]`); await S.settle(p); await p.click('#ds'); await S.settle(p); assert.match(await text(p, '#toast'), /אין לך הרשאה לשמור/); assert.equal((await rows(school)).length, 0);
  await S.show(p, 'loan'); assert.doesNotMatch(await text(p, '#hist'), /בית ספר שני/);
  await wipe(); await p.context().close(); S.clean();
});

test('a personal license goes on saving in the personal file, and the permission ends at once', async () => {
  const u = await S.server.addUser({ modules: ['loan'], institutions: [] }); await join(school, u, 'staff', { loan: 'write', vat: 'write' }); const p = await enter(u);
  await loan(p, 7000); assert.equal(await p.locator('[data-orgcalc]').count(), 0); await p.click('#ls'); await S.settle(p); assert.equal(await personal(u), 1); assert.equal((await rows(school)).length, 0);
  await S.show(p, 'vat'); await p.fill('#va', '100'); await p.click('#vs'); await S.settle(p); assert.equal((await rows(school)).length, 1); assert.equal(await personal(u), 1);
  await q('delete from public.org_members where user_id=$1', u.id); await p.fill('#va', '200'); await p.click('#vs'); await S.settle(p); assert.match(await text(p, '#toast'), /ההרשאה שלך במוסד השתנתה/); assert.equal((await rows(school)).length, 1);
  await p.reload(); await S.settle(p); assert.ok(!(await links(p)).includes('vat')); assert.ok((await links(p)).includes('loan')); await wipe(); await p.context().close(); S.clean();
});

test('text of a colleague is text, and an answer that was lost does not save twice', async () => {
  const u = await S.server.addUser(NONE); await join(school, u, 'staff', { loan: 'write', tln: 'write', staff: 'read', vacation: 'read' });
  const X = '<img src=x onerror="window.bad=1">"\'', put = (key, module, data) => q('insert into public.org_items(org_id,key,module,data) values($1,$2,$3,$4)', school, key, module, JSON.stringify(data));
  await put(X, 'loan', { label: X, value: X, detail: X, year: X, inst: X, topic: 'budget', org: X, inputs: { lp: X, lr: X, __rows: [X] } });
  await put('t1', 'tln', { label: 'ת', value: '1', inputs: { _rows: Array(12).fill({ e: Array(6).fill(X), s: X, reg: X, tor: X, p: X, c: X }) } });
  await put('t2', 'staff', { label: ['x'], value: { a: 1 }, inputs: 'x' });
  await put('t3', 'vacation', { label: 'שנה', value: '1', inputs: { _tab: 'cal', _cal: { y: 3e7, off: [] } } });
  const p = await enter(u); assert.match(await text(p), /<img/); await p.fill('#q', 'img'); await S.settle(p); await p.fill('#q', '');
  await S.show(p, 'loan'); await p.click('#hist .btn[data-open]'); await S.settle(p); await p.click('#hist [data-del]'); assert.match(await text(p, '.ask'), /למחוק לכל אנשי/);
  await S.show(p, 'tln'); await p.click('#hist .btn[data-open]'); await S.settle(p); await S.show(p, 'staff');
  await S.show(p, 'vacation'); await p.click('#hist .btn[data-open]'); await S.settle(p); assert.ok(await p.locator('#cy option').count() < 20, 'a year that is not one does not fill the page');
  assert.equal(await p.evaluate(() => window.bad), undefined); assert.equal(await p.locator('#app img[src="x"]').count(), 0);
  await wipe();
  /* the row arrives and the answer does not */
  await p.reload(); await S.settle(p); await loan(p, 3000); let n = 0;
  await p.route('**/rest/v1/org_items*', async r => { if (r.request().method() !== 'POST' || n++) return r.fallback(); await r.fetch().catch(() => {}); await r.abort(); });
  await p.click('#ls'); await S.settle(p); await p.waitForTimeout(1600); await p.click('#ls'); await S.settle(p); assert.ok(n >= 1); assert.equal((await rows(school)).length, 1); await wipe(); await p.context().close(); offline(); S.clean();
});

const twoStep = async p => { await p.evaluate(async code => { const b = window.Backend, f = await b.enrollTotp(); await b.verifyTotp(f.id, code); history.replaceState(null, '', location.pathname); }, '123456'); await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); };
test('an outside accountant looks only with two-factor, and each calculator that is opened is recorded once in a visit', async () => {
  const u = await S.server.addUser(NONE); await join(school, u, 'external', { loan: 'read' });
  await q("insert into public.org_items(org_id,key,module,data) values($1,'e1','loan',$2)", school, JSON.stringify({ label: 'הלוואה של המוסד', value: '5', inputs: { lp: '5' } }));
  const log = async () => (await q("select count(*)::int n from public.audit_log where actor=$1 and action='org_view'", u.id))[0].n;
  const p = await enter(u); assert.ok(!(await links(p)).includes('loan')); await twoStep(p); assert.ok((await links(p)).includes('loan')); assert.equal(await log(), 0);
  await S.show(p, 'loan'); await S.settle(p); assert.match(await text(p, '#hist'), /הלוואה של המוסד/); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await S.settle(p); assert.equal(await p.evaluate(() => window.MosditShared.calc.all().length), 1, 'coming back to the tab keeps the list'); assert.match(await text(p, '[data-orgcalc]'), /לחשב, אבל לא לשמור/); assert.equal(await log(), 1);
  await S.show(p, 'dashboard'); await S.show(p, 'loan'); await S.settle(p); assert.equal(await log(), 1); await wipe(); await p.context().close(); S.clean();
});

test('a manager gives a calculator to a member, and pay has one kind of permission', async () => {
  const boss = await S.server.addUser(NONE), u = await S.server.addUser(NONE); await join(school, boss, 'manager', {}); await join(school, u, 'staff', { loan: 'read' });
  const p = await enter(boss); await twoStep(p); await S.show(p, 'members'); const li = p.locator('[data-people] li', { hasText: u.email }); await li.locator('[data-ch]').click();
  assert.deepEqual(await li.locator('[data-p]').evaluateAll(l => l.map(x => x.dataset.p).sort()), ['loan', 'salary', 'staff', 'tln', 'vacation', 'vat'], 'the strength model is not offered'); assert.equal(await li.locator('[data-p=salary] option').count(), 2);
  await li.locator('[data-p=vat]').selectOption('write'); await li.locator('[data-p=salary]').selectOption('read'); await li.locator('form button[type=submit]').click(); await S.settle(p);
  assert.deepEqual((await q('select perms from public.org_members where user_id=$1', u.id))[0].perms, { loan: 'read', salary: 'read', vat: 'write' });
  const o = await enter(u); assert.deepEqual(await links(o), ['loan', 'vat', 'salary']); await o.context().close(); await p.context().close(); S.clean();
});

test('somebody who saves without end does not hide or slow what others have, a list that did not load, and a small phone in light and dark', async () => {
  const axe = require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'), u = await S.server.addUser(NONE); await join(school, u, 'staff', { loan: 'write' });
  await q("insert into public.org_items(org_id,key,module,data) select $1,'m'||i,'loan',jsonb_build_object('label','הלוואה '||i,'value','1','inputs','{}'::jsonb) from generate_series(1,1205) i", school);
  await q('insert into public.org_members(org_id,user_id,role,perms) values($1,$2,$3,$4)', second, u.id, 'staff', { loan: 'read' }); await q("insert into public.org_items(org_id,key,module,data) values($1,'old','loan',$2)", second, JSON.stringify({ label: 'החישוב של בית הספר השני', value: '2' }));
  /* the time is set by a trigger, which is off for this connection only */
  await q('set session_replication_role=replica'); await q("update public.org_items set created_at=now()-interval '1 year' where key='old' and org_id=$1", second); await q('set session_replication_role=default');
  const p = await enter(u), n = () => p.evaluate(() => window.MosditShared.calc.all().length); assert.equal(await n(), 100, 'the entrance reads the newest only');
  await S.show(p, 'loan'); await S.settle(p); assert.equal(await n(), 501); assert.match(await text(p, '#hist'), /החישוב של בית הספר השני/); assert.match(await text(p, '#hist'), /כאן 500 החישובים האחרונים/);
  await p.context().route('**/rest/v1/org_items**', r => r.abort()); await p.reload(); await p.waitForSelector('#main h1'); await S.settle(p); assert.match(await text(p), /ששמורים למוסד לא נטענו/); await p.context().close();
  await q("delete from public.org_items where key<>'m1' and org_id=$1", school);
  for (const colorScheme of ['light', 'dark']) {
    const f = await S.signIn(await S.context({ viewport: { width: 320, height: 640 }, colorScheme }), u); await S.show(f, 'loan');
    assert.ok(await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth), colorScheme); await f.evaluate(axe);
    assert.deepEqual(await f.evaluate(async () => (await window.axe.run({ exclude: ['#toast'] }, { resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(v => v.id + ' ' + v.nodes[0].html.slice(0, 120))), []);
    if (process.env.SHOTS) await f.screenshot({ path: `${process.env.SHOTS}/calc-${colorScheme}.png`, fullPage: true }); await f.context().close();
  }
  await wipe(); offline(); S.clean();
});
