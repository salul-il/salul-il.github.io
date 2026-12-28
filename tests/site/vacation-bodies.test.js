/* The vacation plan that is kept in the browser: one for each institution (M-007), and a table of all of them. Invented data.
   The plan of an older version has no body: it stays whole, and gets one only when the person assigns it. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js'), { PASSWORD } = require('./supabase-stub.js');
const A = 'i:111111', B = 'i:222222', own = { amuta: '580000008', amuta_name: 'עמותה לדוגמה' };
const OLD = { rate: '100', types: [{ name: 'רגשי', n: '2' }], vacs: [{ name: 'חופשה ישנה', from: '2026-11-01', to: '2026-11-03', off: '', ent: '', hours: [{ basic: '10' }], inst: {} }] };
let S, C, p, all;
const note = (name, data, q = p) => q.evaluate(async ([n, d]) => { const u = await Backend.uid(); if (d) await LocalFiles.setNote(u, n, d); return LocalFiles.getNote(u, n); }, [name, data]);
const bodies = async (q = p) => ((await note('vacation-bodies', null, q)) || { list: [] }).list.map(x => [x.inst, x.vacs[0].name, x.vacs[0].hours[0].basic]).sort();
const rows = q => q.$$eval('#vkept tbody tr', l => l.map(r => [...r.cells].slice(0, 5).map(c => c.textContent.replace(/\s+/g, ' ').trim())));
const type = async (q, name, hours, from = '2027-01-10', to = '2027-01-12') => { await q.fill('#vrate', '100'); await q.fill('[data-tc="0"]', '2'); await q.fill('[data-v="0"][data-k=name]', name); await q.fill('[data-v="0"][data-k=from]', from); await q.fill('[data-v="0"][data-k=to]', to); await q.fill('[data-v="0"][data-t="0"][data-u=basic]', hours); };
const toast = (q, re) => q.waitForFunction(s => new RegExp(s).test(document.querySelector('#toast').textContent), re.source);
const fresh = async q => { await S.show(q, 'vat'); await q.evaluate(() => MosditDrafts.saved('vacation')); await S.show(q, 'vacation'); await S.settle(q); };
const keep = async (q, re = /נשמר בדפדפן/) => { await q.click('#vkeep'); await toast(q, re); };
const choose = async v => { await S.body(p, v); await S.settle(p); };
const say = q => q.evaluate(() => { document.querySelector('#toast').textContent = ''; });

before(async () => {
  S = await H.open(); C = await S.context(); all = await H.modules(S.server);
  p = await S.signIn(C, await S.server.addUser({ modules: all, max_institutions: 3, institutions: [{ code: '111111', name: 'מוסד ראשון', ...own }, { code: '222222', name: 'מוסד שני', ...own }, { code: '333333', name: 'מוסד שלישי', ...own }] }));
  await note('vacation-plan', OLD); await p.reload(); await p.waitForSelector('#main h1');
});
after(async () => { if (S) { await S.stop(); S.clean(); } });

test('the plan of an older version: seen as it is, written by nobody, and assigned only when the person says so', async () => {
  await S.show(p, 'vacation'); await p.waitForSelector('#vkept tbody tr');
  assert.deepEqual(await rows(p), [['שיוך: ללא שיוך שינוי', '1', '20', '₪2,000.00', 'כל החופשות הסתיימו']], '2 classes, 10 hours, 100 an hour');
  assert.match(await p.innerText('#vkept > .note'), /מוסד ראשון, מוסד שני, מוסד שלישי/);
  assert.equal(await p.locator('[data-shared]').count(), 0); assert.deepEqual(await note('vacation-plan'), OLD); assert.deepEqual(await bodies(), []);
  await p.click('#vkept [data-own]'); await p.selectOption('#vkept [data-k=body]', A); await p.click('#vkept .assign button'); await toast(p, /שויך: מוסד ראשון/);
  assert.deepEqual(await bodies(), [['111111', 'חופשה ישנה', '10']]); assert.equal(await note('vacation-plan'), null);
});

test('the plan of the second institution does not touch the first, and the institution has to be chosen', async () => {
  await type(p, 'חורף', '30'); await say(p); await p.click('#vkeep'); await toast(p, /בחרו קודם את המוסד/); assert.equal((await bodies()).length, 1, 'nothing is kept without an institution');
  await p.selectOption('#vinst select', '222222'); await keep(p, /מוסד שני/);
  assert.deepEqual(await bodies(), [['111111', 'חופשה ישנה', '10'], ['222222', 'חורף', '30']]);
  await p.waitForFunction(() => document.querySelectorAll('#vkept tbody tr').length === 2);
  assert.deepEqual((await rows(p)).find(r => r[0] === 'מוסד שני'), ['מוסד שני', '1', '60', '₪6,000.00', 'חורף, 10.01.2027']);
  assert.match(await p.innerText('#vkept tfoot'), /80[\s\S]*8,000\.00/); assert.match(await p.innerText('#vkept > .note'), /בלי תכנון שמור: מוסד שלישי\./);
});

test('a kept plan is replaced only after a question, unless it was opened here', async () => {
  await fresh(p); await type(p, 'אחר', '5'); await p.selectOption('#vinst select', '222222'); await p.click('#vkeep'); await p.waitForSelector('dialog.sure');
  assert.match(await p.innerText('dialog.sure'), /מוסד שני: כבר שמור תכנון של חופשה אחת, 60 שעות/); await p.click('dialog.sure .link'); await S.settle(p);
  assert.equal((await bodies())[1][1], 'חורף');
  /* opening asks too, because what is on the screen was not kept */
  await p.click('#vload'); await p.waitForSelector('dialog.sure'); await p.click('dialog.sure [data-bk]'); await toast(p, /התכנון נפתח: מוסד שני/);
  assert.equal(await p.inputValue('[data-v="0"][data-k=name]'), 'חורף'); await p.fill('[data-v="0"][data-t="0"][data-u=basic]', '31'); await say(p); await keep(p, /מוסד שני/);
  assert.equal(await p.locator('dialog.sure').count(), 0); assert.deepEqual(await bodies(), [['111111', 'חופשה ישנה', '10'], ['222222', 'חורף', '31']]);
});

test('opening from the table goes to the institution of the plan, also when the top bar shows another', async () => {
  await fresh(p); await choose(B); await p.locator('#vkept tr', { hasText: 'מוסד ראשון' }).locator('[data-kopen]').click(); await toast(p, /נפתח: מוסד ראשון/);
  assert.equal(await p.getAttribute('#ctxBody', 'value'), A); await p.fill('[data-v="0"][data-t="0"][data-u=basic]', '11'); await keep(p, /נשמר בדפדפן הזה: מוסד ראשון/);
  assert.deepEqual(await bodies(), [['111111', 'חופשה ישנה', '11'], ['222222', 'חורף', '31']]);
  /* a calculation goes to the same institution */
  await p.click('#vsave'); await toast(p, /נשמר.*מוסד ראשון/); await choose('');
});

test('two windows: each keeps another institution, and a plan that the other window changed is not replaced in silence', async () => {
  const q = await C.newPage(); await q.goto(p.url().split('#')[0]); await q.waitForSelector('#main h1'); await fresh(p); await S.show(q, 'vacation'); await S.settle(q);
  await type(q, 'שלישי', '7'); await q.selectOption('#vinst select', '333333'); await keep(q);
  await p.locator('#vkept tr', { hasText: 'מוסד שני' }).locator('[data-kopen]').click(); await toast(p, /נפתח/);
  await q.locator('#vkept tr', { hasText: 'מוסד שני' }).locator('[data-kopen]').click(); await toast(q, /נפתח/); await q.fill('[data-v="0"][data-t="0"][data-u=basic]', '40'); await say(q); await keep(q);
  await p.fill('[data-v="0"][data-t="0"][data-u=basic]', '50'); await p.click('#vkeep'); await p.waitForSelector('dialog.sure'); await p.click('dialog.sure .link'); await S.settle(p);
  assert.deepEqual(await bodies(), [['111111', 'חופשה ישנה', '11'], ['222222', 'חורף', '40'], ['333333', 'שלישי', '7']]); await q.close();
});

test('a deletion takes one plan, and a read that failed deletes and writes nothing', async () => {
  await fresh(p); await p.locator('#vkept tr', { hasText: 'מוסד שלישי' }).locator('[data-kdel]').click(); await p.click('.ask button >> nth=0'); await toast(p, /נמחק/);
  const was = await bodies(); assert.deepEqual(was.map(x => x[0]), ['111111', '222222']);
  await type(p, 'חדש', '9'); await p.selectOption('#vinst select', '333333'); await p.evaluate(() => { const L = window.LocalFiles; window.real = L.get; L.get = () => Promise.reject(new Error('x')); });
  await p.click('#vkeep'); await toast(p, /דבר לא נמחק/); await p.evaluate(() => { window.LocalFiles.get = window.real; });
  assert.deepEqual(await bodies(), was); assert.equal(await p.inputValue('[data-v="0"][data-k=name]'), 'חדש');
});

test('one institution: the same note as before and no table', async () => {
  const c = await S.context({ viewport: { width: 320, height: 640 } }), q = await S.signIn(c, await S.server.addUser({ modules: all, institutions: [{ code: '444444', name: 'מוסד יחיד', ...own }] }));
  await S.show(q, 'vacation'); assert.equal(await q.locator('#vinst *').count(), 0); await type(q, 'קיץ', '12'); await keep(q);
  assert.equal((await note('vacation-plan', null, q)).vacs[0].name, 'קיץ'); assert.equal(await note('vacation-bodies', null, q), null); assert.equal(await q.innerText('#vkept'), '');
  await fresh(q); await q.click('#vload'); await toast(q, /נפתח/); assert.equal(await q.inputValue('[data-v="0"][data-k=name]'), 'קיץ'); await c.close();
});

test('a plan whose saving is still waiting when another user signs in is not kept for the other user', async () => {
  const c = await S.context({ realClock: true }), two = { modules: all, max_institutions: 3, institutions: [{ code: '111111', name: 'מוסד ראשון', ...own }, { code: '222222', name: 'מוסד שני', ...own }] };
  const q = await S.signIn(c, await S.server.addUser(two)), next = await S.server.addUser(two); await S.show(q, 'vacation'); await S.settle(q); await type(q, 'של הראשון', '5'); await q.selectOption('#vinst select', '111111');
  await q.evaluate(() => { const L = window.LocalFiles, f = L.get; let n = 0; const g = new Promise(r => { window.go = r; }); L.get = async (...x) => { const v = await f.apply(L, x); if (JSON.stringify(x).includes('vacation-bodies') && !n++) { window.held = true; await g; } return v; }; });
  await q.click('#vkeep'); await q.waitForFunction(() => window.held); await q.evaluate(() => document.querySelector('#logout').click()); await q.waitForSelector('#v-login:not([hidden])');
  await q.fill('#li-email', next.email); await q.fill('#li-pass', PASSWORD); await q.click('#v-login button[type=submit]'); await q.waitForSelector('#app:not([hidden])'); await q.waitForSelector('#main h1'); await S.loaded(q);
  await q.evaluate(() => window.go()); await q.waitForTimeout(400); assert.deepEqual(await bodies(q), []); assert.doesNotMatch(await q.innerText('#toast'), /מוסד ראשון/); await c.close();
});
