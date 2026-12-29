/* The licensing documents as one list for the people of an institution (M-132): who sees and who marks, two people at the same
   moment, and moving a personal list without writing over anything. Invented data, on the local database only. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict');
const H = require('./harness.js');
let S, root, owner, school, second;
const REG = '580000008', A = '123456', B = '654321';
const q = async (sql, ...v) => (await root.query(sql, v)).rows;
const row = async (org, key = 'docs') => ((await q('select data from public.org_items where org_id=$1 and key=$2', org, key))[0] || {}).data;
const text = async (p, s = '#main') => (await p.locator(s).innerText()).replace(/[\u200e\u200f\u2066-\u2069]/g, '');
const until = async (p, f, say) => { for (let i = 0; i < 100; i++) { if (await f()) return; await p.waitForTimeout(50); } assert.fail(say); };
const join = (org, u, role, perms) => q('insert into public.org_members(org_id,user_id,role,perms) values($1,$2,$3,$4)', org, u.id, role, JSON.stringify(perms));
const NONE = { license_until: null, modules: [], institutions: [] };       // no personal license: everything comes from the institution
const mark = async (p, id, v) => { await p.selectOption(`[data-s="${id}"]`, v); await S.settle(p); };

before(async () => {
  S = await H.open(); root = S.server.root;
  const add = async (kind, parent, name, x) => (await q('insert into public.orgs(kind,parent,name,reg_no,code,modules,license_until) values($1,$2,$3,$4,$5,$6,$7) returning id', kind, parent, name, x.no || '', x.code || '', '{docs,expenses}', parent ? null : '2099-01-01'))[0].id;
  owner = await add('owner', null, 'רשת לדוגמה', { no: REG }); school = await add('institution', owner, 'בית ספר משותף', { code: A }); second = await add('institution', owner, 'בית ספר שני', { code: B });
});
after(async () => { if (S) await S.stop(); });

test('what the secretary marks, the owner sees, and only a type, a status and a date reach the server', async () => {
  const sec = await S.server.addUser(NONE), boss = await S.server.addUser(NONE), other = await S.server.addUser(NONE);
  await join(school, sec, 'staff', { docs: 'write' }); await join(owner, boss, 'staff', { docs: 'read' }); await join(school, other, 'staff', { expenses: 'read' });
  const p = await S.signIn(await S.context(), sec); await S.show(p, 'docs');
  assert.match(await text(p), /הרשימה משותפת לאנשי המוסד/); assert.equal(await p.locator('#mv').count(), 0);
  await mark(p, 'license', 'have'); await p.fill('[data-x="license"]', '2026-12-20'); await p.locator('[data-x="license"]').blur(); await S.settle(p);
  await p.fill('#don', 'אישור מעלית'); await p.click('#do button'); await S.settle(p);
  const d = await row(school); assert.deepEqual(Object.keys(d).sort(), ['docs', 'own', 'type', 'v']); assert.deepEqual(d.docs.license, { s: 'have', x: '2026-12-20' }); assert.deepEqual(Object.values(d.own), ['אישור מעלית']);
  assert.equal((await q("select count(*)::int n from public.items where user_id=$1 and kind='docs'", sec.id))[0].n, 0);
  await p.click('[data-dt="all"]'); assert.equal(await p.locator('#dm').count(), 0, 'the mail choice is kept in the personal file');

  const o = await S.signIn(await S.context(), boss); await o.waitForSelector('.attn'); assert.match(await text(o, '.attn'), /בית ספר משותף: מסמך שפג/);
  await S.show(o, 'docs'); await o.click('[data-dt="all"]'); assert.match(await text(o, '#db'), /בית ספר משותף[\s\S]*בית ספר שני|בית ספר שני[\s\S]*בית ספר משותף/);
  await o.click('[data-dt="docs"]'); await o.selectOption('#di', A); assert.match(await text(o), /לצפייה בלבד/);
  assert.ok(await o.locator('[data-s="license"]').isDisabled() && await o.locator('#dy').isDisabled()); assert.equal(await o.locator('#do, #rdf, #dr').count(), 0);
  await S.show(o, 'institution'); await o.click(`[data-body="i:${A}"]`); await S.settle(o); assert.match(await text(o), /אישור מעלית/);
  const no = await o.evaluate(async id => { try { await window.Backend.orgDocSave(id, 'docs', { docs: {} }, null); return 'saved'; } catch (e) { return e.message; } }, second); assert.match(no, /row-level security/);

  const x = await S.signIn(await S.context(), other); assert.equal(await x.locator('#nav a[href="#docs"]').count(), 0); await S.show(x, 'docs'); assert.doesNotMatch(await text(x), /בית ספר משותף/);
  assert.equal(await x.evaluate(async id => (await window.Backend.orgDoc(id, 'docs')), school), null);
  for (const y of [p, o, x]) await y.context().close(); S.clean();
});

test('two people at the same moment: both marks are kept', async () => {
  const a = await S.server.addUser(NONE), b = await S.server.addUser(NONE); await join(second, a, 'staff', { docs: 'write' }); await join(second, b, 'staff', { docs: 'write' });
  const [p, r] = [await S.signIn(await S.context(), a), await S.signIn(await S.context(), b)]; await S.show(p, 'docs'); await S.show(r, 'docs');
  await mark(p, 'license', 'missing'); await mark(r, 'fire', 'na'); await mark(p, 'insur', 'missing');
  const d = (await row(second)).docs; assert.deepEqual([d.license.s, d.fire.s, d.insur.s], ['missing', 'na', 'missing']); assert.equal(await p.inputValue('[data-s="fire"]'), 'na');
  /* the permission becomes read only while the screen is open */
  await q('update public.org_members set perms=\'{"docs":"read"}\' where user_id=$1', b.id); await mark(r, 'insur', 'have'); assert.match(await text(r, '#toast'), /לא נשמר/); assert.equal((await row(second)).docs.insur.s, 'missing');
  await q('delete from public.org_members where user_id=$1', b.id); await S.show(r, 'docs'); assert.doesNotMatch(await text(r), /בית ספר שני/);
  await p.context().close(); await r.context().close(); S.clean();
});

test('a personal list moves only when asked, adds what is missing and never replaces', async () => {
  const u = await S.server.addUser({ modules: ['docs'], institutions: [{ code: '777', name: 'בית ספר עובר', amuta: REG, amuta_name: 'רשת לדוגמה' }] });
  const org = (await q("insert into public.orgs(kind,parent,name,code,modules) values('institution',$1,'בית ספר עובר','777','{docs}') returning id", owner))[0].id; await join(owner, u, 'staff', { docs: 'write' });
  const mine = { topic: 'docs', inst: '777', name: 'בית ספר עובר', type: 'gan', docs: { license: { s: 'have', x: '2027-08-31' }, oq1: { s: 'missing', x: '' } }, own: { oq1: 'אישור מעלית' } };
  const own = () => q("select key,data from public.items where user_id=$1 and kind='docs' order by key", u.id);
  await q("insert into public.items(user_id,key,kind,ts,data) values($1,'docs-777','docs',1,$2)", u.id, JSON.stringify(mine));
  await q("insert into public.items(user_id,key,kind,ts,data) values($1,$2,'docs',1,$3)", u.id, 'amuta-' + REG, JSON.stringify({ topic: 'docs', amuta: REG, name: 'רשת לדוגמה', y: { 2025: { a: '2026-06-01', m: { fin: { s: 'done', d: '2026-05-20' } } } }, docs: { cert: { s: 'have', x: '2026-12-01' } }, ev: { e1: { k: 'board', on: '2026-10-01', d: '2026-10-05' } }, mt: { m1: { k: 'general', on: '2026-06-01', p: true } } }));
  const p = await S.signIn(await S.context(), u); await S.show(p, 'docs'); await p.selectOption('#di', '777');
  await mark(p, 'insur', 'missing'); assert.equal(await row(org), undefined, 'until it is moved, the marks stay in the personal file'); assert.equal((await own())[1].data.docs.insur.s, 'missing');
  await p.click('#mvg'); await S.settle(p); let d = await row(org);
  assert.equal(d.type, 'gan'); assert.deepEqual(d.docs, { license: { s: 'have', x: '2027-08-31' }, oq1: { s: 'missing', x: '' }, insur: { s: 'missing', x: '' } }); assert.deepEqual(d.own, mine.own);
  assert.match(await text(p, '#mv'), /הכול כבר נמצא ברשימת המוסד/); assert.equal((await own()).length, 2);
  /* somebody else changes the shared list; the old one is only compared */
  await mark(p, 'license', 'missing'); await mark(p, 'insur', ''); assert.match(await text(p, '#mv'), /לא סומנו ברשימת המוסד: ביטוח המוסד/); assert.match(await text(p, '#mv'), /אצלך יש עד 31\/08\/2027, ברשימת המוסד חסר/);
  await p.click('#mvg'); await S.settle(p); d = await row(org); assert.deepEqual([d.docs.license.s, d.docs.insur.s, Object.keys(d.own).length], ['missing', 'missing', 1]);
  await p.click('#mvd'); await p.click('.ask .danger'); await S.settle(p);
  assert.deepEqual((await own()).map(x => x.key), ['amuta-' + REG]); assert.equal(await p.locator('#mv').count(), 0); assert.equal((await row(org)).docs.license.s, 'missing');
  /* the file of the association */
  await p.click('[data-dt="amuta"]'); await S.settle(p); await p.click('#mvg'); await S.settle(p); d = await row(owner, 'amuta');
  assert.deepEqual(d.y, { 2025: { a: '2026-06-01', m: { fin: { s: 'done', d: '2026-05-20' } } } }); assert.deepEqual([d.docs, d.ev, d.mt], [{ cert: { s: 'have', x: '2026-12-01' } }, { e1: { k: 'board', on: '2026-10-01', d: '2026-10-05' } }, { m1: { k: 'general', on: '2026-06-01', p: true } }]);
  assert.match(await text(p, '#mv'), /הכול כבר נמצא בתיק המשותף/);
  await p.selectOption('#mk', 'board'); await p.fill('#mo', '2026-12-01'); await p.click('#mf button'); await S.settle(p); assert.equal(Object.keys((await row(owner, 'amuta')).mt).length, 2);
  await p.context().close(); S.clean();
});

test('on a small phone, light and dark: the shared list, the old one beside it and the read only list fit and are readable', async () => {
  const axe = require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'), one = { code: A, name: 'בית ספר משותף' };
  const w = await S.server.addUser({ modules: ['docs'], institutions: [one] }), r = await S.server.addUser(NONE); await join(school, w, 'staff', { docs: 'write' }); await join(school, r, 'staff', { docs: 'read' });
  await q("insert into public.items(user_id,key,kind,ts,data) values($1,$2,'docs',1,$3)", w.id, 'docs-' + A, JSON.stringify({ topic: 'docs', inst: A, name: one.name, type: 'school', docs: { license: { s: 'missing', x: '' }, insur: { s: 'have', x: '2027-01-01' } } }));
  for (const [u, colorScheme] of [[w, 'light'], [w, 'dark'], [r, 'light'], [r, 'dark']]) {
    const p = await S.signIn(await S.context({ viewport: { width: 320, height: 640 }, colorScheme }), u); await S.show(p, 'docs'); assert.equal(await p.locator('#mv').count(), u === w ? 1 : 0);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), colorScheme); await p.evaluate(axe);
    assert.deepEqual(await p.evaluate(async () => (await window.axe.run({ exclude: ['#toast'] }, { resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(v => v.id + ' ' + v.nodes[0].html.slice(0, 120))), []);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/docs-${u === w ? 'write' : 'read'}-${colorScheme}.png`, fullPage: false }); await p.context().close();
  }
  S.clean();
});

test('an outside accountant only looks, each institution is recorded once in a visit, and not when signing in', async () => {
  const u = await S.server.addUser(NONE); await join(school, u, 'external', { docs: 'read' }); u.factors = [];
  const log = async () => (await q("select count(*)::int n from public.audit_log where actor=$1 and action='org_view'", u.id))[0].n;
  const p = await S.signIn(await S.context(), u); await S.show(p, 'docs'); assert.match(await text(p), /אימות דו-שלבי/); assert.equal(await log(), 0);
  await p.evaluate(async code => { const b = window.Backend, f = await b.enrollTotp(); await b.verifyTotp(f.id, code); history.replaceState(null, '', location.pathname); }, '123456'); await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); assert.equal(await log(), 0);
  await S.show(p, 'docs'); assert.match(await text(p), /לצפייה בלבד/); assert.match(await text(p), /אישור מעלית/); assert.equal(await log(), 1);
  /* coming back to the tab checks the permission again, and what was opened stays */
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await S.settle(p); assert.ok(await p.evaluate(() => window.MosditShared.docs.over([]).length)); await S.show(p, 'dashboard'); await S.show(p, 'docs'); assert.match(await text(p), /אישור מעלית/); assert.equal(await log(), 1);
  await p.context().close(); S.clean();
});

test('what the server holds is input like any other, and without an answer nothing is marked in the wrong place', async () => {
  const u = await S.server.addUser({ modules: ['docs'], institutions: [{ code: '888', name: 'בית ספר פרטי' }] });
  const org = (await q("insert into public.orgs(kind,parent,name,code,modules) values('institution',$1,'<img src=x onerror=alert(1)>','888','{docs}') returning id", owner))[0].id; await join(org, u, 'staff', { docs: 'write' });
  await q("insert into public.org_items(org_id,key,module,data) values($1,'docs','docs',$2)", org, JSON.stringify({ type: 'constructor', docs: { license: { s: 'x', x: 'y' }, 'a"]b': { s: 'have' }, fire: { s: 'have', x: '2026-02-31' }, use: 7 }, own: { 'o"><b>': 'א', constructor: 'ב', ok1: '<b>שם</b>', ok2: { a: 1 } } }));
  const p = await S.signIn(await S.context(), u); await S.show(p, 'docs');
  assert.equal(await p.locator('#main img, #main table b b').count(), 0); assert.match(await text(p), /<b>שם<\/b>/); await mark(p, 'license', 'have');
  assert.equal((await row(org)).docs.license.s, 'have');
  await p.context().route('**/rest/v1/rpc/org_access**', r => r.abort()); await S.show(p, 'docs').catch(() => {}); assert.match(await text(p), /הרשימות לא נטענו/); assert.equal(await p.locator('[data-s]').count(), 0);
  await p.context().unroute('**/rest/v1/rpc/org_access**'); await p.click('#dag'); await S.settle(p); assert.ok(await p.locator('[data-s]').count());
  await p.context().close(); S.problems.splice(0, S.problems.length, ...S.problems.filter(x => !/ERR_FAILED|NetworkError|Load failed|access control|Cross-Origin Request Blocked/.test(x))); S.clean();
});

test('more rows than one answer holds: the lists are still shown', async () => {
  const boss = await S.server.addUser(NONE); await join(owner, boss, 'staff', { docs: 'read' });
  const was = await row(school); await q("delete from public.org_items where org_id=$1 and key='docs'", school);
  await q("insert into public.org_items(org_id,key,module) select $1,'a'||g,'docs' from generate_series(1,1100) g", school);
  await q("insert into public.org_items(org_id,key,module,data) values($1,'docs','docs',$2)", school, JSON.stringify(was));   // last in the table
  const p = await S.signIn(await S.context(), boss); await S.show(p, 'docs'); await p.click('[data-dt="docs"]'); await p.selectOption('#di', A);
  assert.match(await text(p), /אישור מעלית/); await q("delete from public.org_items where key ~ '^a[0-9]'"); await p.context().close(); S.clean();
});

test('a database without the institutions: the personal list works as before', async () => {
  S.server.absent.add('org_access');
  try {
    const u = await S.server.addUser({ modules: ['docs'], institutions: [{ code: '999', name: 'בית ספר לבד' }] }), p = await S.signIn(await S.context(), u); await S.show(p, 'docs');
    await mark(p, 'license', 'missing'); assert.equal((await q("select data->'docs'->'license'->>'s' s from public.items where user_id=$1 and key='docs-999'", u.id))[0].s, 'missing'); assert.doesNotMatch(await text(p), /משותפת/);
    await p.context().close(); S.clean();
  } finally { S.server.absent.delete('org_access'); }
});
