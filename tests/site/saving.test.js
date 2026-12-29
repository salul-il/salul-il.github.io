/* Saved items arrive whole also above the 1,000 rows that Supabase returns for one request, and a change made in another
   tab or on another device is announced before it is written over (M-208). All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const N = 2350; let S, C, p, user;
const fill = (id, n) => S.server.root.query(`insert into public.items(user_id,key,kind,data,ts)
  select $1::uuid, 'c'||i, 'calc', jsonb_build_object('topic','vat','label','חישוב '||i,'value',i::text), 1700000000000+i from generate_series(1,$2::int) i`, [id, n]);

before(async () => {
  S = await H.open(); C = await S.context();
  user = await S.server.addUser({ modules: await H.modules(S.server) }); await fill(user.id, N);
  p = await S.signIn(C, user);
});
after(async () => { if (S) await S.stop(); });

test('every saved item is loaded once, oldest first, and the newest is there', async () => {
  const l = await p.evaluate(() => Backend.list().then(l => l.map(x => x.ts - 1700000000000)));
  assert.equal(l.length, N); assert.deepEqual(l, Array.from({ length: N }, (_, i) => i + 1));
  await S.show(p, 'vat'); assert.ok((await p.locator('#main').innerText()).includes('חישוב ' + N));
});

test('an admin sees all the items of a user, and all the users', async () => {
  const many = (await S.server.root.query(`insert into auth.users(id,email) select gen_random_uuid(), 'many'||i||'-'||gen_random_uuid()||'@example.com' from generate_series(1,1100) i returning id`)).rows.map(x => x.id);
  const c = await S.context(), a = await S.signIn(c, { ...(await S.server.addUser({ role: 'admin' })), admin: true });
  /* other files of tests add and delete users in the same database meanwhile. One that comes between two pages moves the list by a row, so the
     list is read again until the users were the same before it and after it. Only the users of this test are looked for */
  const users = async () => JSON.stringify((await S.server.root.query('select id from auth.users order by id')).rows);
  let r, was; do { was = await users();
    r = await a.evaluate(async id => { const u = await Backend.adminListUsers(), t = u.map(x => x.id); return [(await Backend.adminUserItems(id)).length, t, t.includes(id)]; }, user.id);
  } while (was !== await users());
  const all = new Set(r[1]); assert.deepEqual([r[0], r[2], all.size, many.filter(x => !all.has(x)).length], [N, true, r[1].length, 0]); await c.close();
});

test('a change on another device is announced, and shown without a new sign-in', async () => {
  const c2 = await S.context(), q = await S.signIn(c2, user), bar = p.locator('#changed');
  const look = () => p.evaluate(() => MosditApp.checkChanges(true));
  await q.evaluate(() => MosditApp.putTask({ kind: 'task', key: 'kshared', name: 'משימה משותפת', src: 'self', done: false, due: '', ts: 1766000000000 }));
  await look(); assert.ok((await bar.innerText()).includes('במכשיר אחר'));
  await bar.locator('button').first().click(); await p.waitForSelector('#changed[hidden]', { state: 'attached' });
  assert.ok(await p.evaluate(() => MosditApp.tasks().some(t => t.key === 'kshared')));
  /* what this device saves itself is not announced */
  await p.evaluate(() => MosditApp.putTask({ ...MosditApp.tasks().find(t => t.key === 'kshared'), done: true }));
  await look(); assert.ok(await bar.isHidden());
  await q.evaluate(() => MosditApp.checkChanges(true)); assert.ok(await q.locator('#changed').isVisible());
  await c2.close();
});

test('data of this browser: another tab that wrote over what is open here is announced', async () => {
  const q = await C.newPage(); await q.goto(p.url().split('#')[0] + '#cash'); await q.waitForSelector('#main h1'); await S.settle(q);
  await S.show(p, 'cash'); await p.click('[data-ct=bank]'); await p.fill('#can', 'חשבון ראשון'); await p.click('#ca button[type=submit]');
  await q.waitForSelector('#changed:not([hidden])'); assert.ok((await q.locator('#changed').innerText()).includes('בלשונית אחרת'));
  assert.ok(await p.locator('#changed').isHidden(), 'the tab that wrote is not warned');
  await Promise.all([q.waitForEvent('load'), q.locator('#changed button').first().click()]); await q.waitForSelector('[data-ct=bank]'); await q.click('[data-ct=bank]');
  assert.ok((await q.locator('#main').innerText()).includes('חשבון ראשון')); assert.ok(await q.locator('#changed').isHidden());
  /* a choice of institution or a display setting in another tab is not a conflict */
  await p.evaluate(async () => LocalFiles.setNote(await Backend.uid(), 'scope', { body: '-', year: '' })); await q.waitForTimeout(400); assert.ok(await q.locator('#changed').isHidden());
  await q.close();
});

test('looking at another scenario does not save, so the backup is not said to be out of date', async () => {
  const at = () => p.evaluate(async () => { const l = await LocalFiles.all(await Backend.uid()); return (l.find(x => x.type === 'note' && x.name === 'scenarios') || {}).ts; });
  await S.show(p, 'scenarios'); await p.click('#sa'); await p.fill('[data-s="base.students"]', '100'); await p.waitForTimeout(600); const was = await at(); assert.ok(was);
  await p.clock.setFixedTime(new Date('2026-12-24T10:01:00+02:00'));
  for (const i of [0, 1]) await p.click(`[data-sc="${i}"]`); await p.waitForTimeout(600); assert.equal(await at(), was);
  await p.fill('[data-s="base.students"]', '101'); await p.waitForTimeout(600); assert.ok(await at() > was, 'a change is saved');
});

test('no errors, and no request to another site', () => S.clean());
