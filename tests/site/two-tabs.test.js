/* The same user works in two tabs. What is saved on the server: a save never writes over what the other tab saved meanwhile. A mark in a list
   of documents is made again on top of it, and for a task the user is told. What is kept only in the browser: the other tab says that it changed.
   And a file that has no room in the browser. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), H = require('./harness.js');
let S, C, p, q, user;
const again = async x => { await x.reload(); await x.waitForSelector('#main h1'); await S.loaded(x); };
before(async () => {
  S = await H.open(); user = await S.server.addUser({ modules: await H.modules(S.server), institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] });
  C = await S.context(); p = await S.signIn(C, user); q = await C.newPage(); await q.goto(p.url().split('#')[0]); await q.waitForSelector('#main h1'); await S.loaded(q);
});
after(async () => { if (S) await S.stop(); });
const row = async key => ((await S.server.root.query('select data from public.items where user_id=$1 and key=$2', [user.id, key])).rows[0] || {}).data;
const bar = async x => await x.locator('#changed').isVisible() ? x.locator('#changed-t').innerText() : '';
const put = (x, ch, key = 'kx') => x.evaluate(([k, ch]) => MosditApp.putTask({ ...(MosditApp.tasks().find(t => t.key === k) || { kind: 'task', key: k, name: 'משימה לדוגמה', src: 'self', done: false, due: '', ts: 1766000000000 }), ...ch }), [key, ch]);
/* the request reaches the server, and its answer does not come back. n: how many times */
const lose = (x, n) => x.route(u => u.pathname.endsWith('/rest/v1/items'), async r => { const a = r.request(); if (a.method() === 'GET' || n-- < 1) return r.fallback(); await S.server.answer(a.method(), a.url(), a.postDataJSON(), a.headers().authorization); await r.fulfill({ status: 408, headers: { 'access-control-allow-origin': '*' }, body: '' }); });
const free = x => x.unrouteAll({ behavior: 'wait' });

test('the documents of an institution: both tabs opened an empty list, and then a list that exists, and every mark is kept', async () => {
  await S.show(p, 'docs'); await S.show(q, 'docs'); const ids = await p.locator('[data-s]').evaluateAll(l => l.map(x => x.dataset.s));
  const mark = async (x, id, v) => { await x.selectOption(`[data-s="${id}"]`, v); await S.settle(x); }, now = async () => Object.fromEntries(Object.entries((await row('docs-123456')).docs).map(([k, v]) => [k, v.s]));
  await mark(p, ids[0], 'missing'); await mark(q, ids[1], 'na'); assert.deepEqual(await now(), { [ids[0]]: 'missing', [ids[1]]: 'na' });
  await mark(p, ids[2], 'missing'); await mark(q, ids[0], 'have'); assert.deepEqual(await now(), { [ids[0]]: 'have', [ids[1]]: 'na', [ids[2]]: 'missing' });
  assert.equal(await q.locator(`[data-s="${ids[2]}"]`).inputValue(), 'missing', 'the screen shows what the other tab marked'); assert.equal(await bar(q), '');
});
test('the file of an association: a mark in each tab, and both are kept', async () => {
  for (const x of [p, q]) { await S.show(x, 'docs'); await x.click('[data-dt=amuta]'); await S.settle(x); }
  const ids = await p.locator('[data-ks]').evaluateAll(l => l.map(x => x.dataset.ks)); assert.ok(ids.length > 1);
  await p.selectOption(`[data-ks="${ids[0]}"]`, 'missing'); await S.settle(p); await q.selectOption(`[data-ks="${ids[1]}"]`, 'missing'); await S.settle(q);
  assert.deepEqual(Object.keys((await row('amuta-580000008')).docs).sort(), [ids[0], ids[1]].sort());
});
test('a task: the later save is refused, the screen says so and has the newer task, and the change can be made again', async () => {
  assert.equal(await put(p, {}), true); await again(q); assert.equal(await put(p, { due: '2027-01-01' }), true);
  assert.equal(await put(q, { done: true }), false); assert.equal((await row('kx')).due, '2027-01-01'); assert.equal((await row('kx')).done, false);
  assert.match(await bar(q), /השינוי האחרון לא נשמר/); assert.ok(await q.locator('#changed-go').isHidden()); await q.click('#changed-x');
  assert.equal(await put(q, { done: true }), true); const r = await row('kx'); assert.deepEqual([r.due, r.done], ['2027-01-01', true]); assert.equal(await bar(q), '');
});
test('a task that the other tab deleted does not come back', async () => {
  await put(p, {}, 'kd'); await again(q); await p.evaluate(() => MosditApp.delTask('kd')); assert.equal(await put(q, { done: true }, 'kd'), false); assert.equal(await row('kd'), undefined);
  assert.equal(await q.evaluate(() => MosditApp.tasks().some(t => t.key === 'kd')), false); await q.click('#changed-x');
  /* deleted and written again in the same tab is not a conflict */
  assert.equal(await put(q, {}, 'kd'), true); await q.evaluate(() => MosditApp.delTask('kd')); assert.equal(await put(q, {}, 'kd'), true);
});
test('an answer that was lost is not another tab: the same change is saved, and so is a different one', async () => {
  await again(q);
  for (const key of ['kx', 'knew']) {
    await lose(q, 1); assert.equal(await put(q, { name: 'א' }, key), false); assert.equal((await row(key)).name, 'א'); assert.equal(await put(q, { name: 'א' }, key), true); await free(q);
    await lose(q, 1); assert.equal(await put(q, { name: 'ב' }, key), false); assert.equal(await put(q, { name: 'ג' }, key), true); assert.equal((await row(key)).name, 'ג'); await free(q); }
  assert.equal(await bar(q), '');
});
test('a save here does not hide what was changed elsewhere before it', async () => {
  await again(p); await again(q); assert.equal(await put(p, { name: 'אחר' }, 'kd'), true); await put(q, { name: 'שלי' }, 'knew'); await q.evaluate(() => MosditApp.checkChanges(true)); assert.match(await bar(q), /שונו במכשיר אחר/); await q.click('#changed-x');
  /* and what this tab saved itself is not announced to it */
  await again(q); await put(q, { name: 'שלי שוב' }, 'knew'); await q.evaluate(() => MosditApp.checkChanges(true)); assert.equal(await bar(q), '');
});
test('a license that ended: the refusal is told as before, and not as a change elsewhere', async () => {
  await again(q); await S.server.root.query("update public.profiles set license_until='2020-01-01' where id=$1", [user.id]);
  try { assert.equal(await put(q, { name: 'ד' }), false); assert.match(await q.textContent('#toast'), /בלי רישיון/); assert.equal(await bar(q), ''); }
  finally { await S.server.root.query("update public.profiles set license_until='2099-01-01' where id=$1", [user.id]); }
});
const NOTES = { cash: 'cash', parents: 'parents', orgbudget: 'orgbudget', funds: 'fundtrack', monthly: 'monthly', scenarios: 'scenarios', banktrial: 'banktrial', timetable: 'timetable', absence: 'absence', people: 'people', 'new-year': 'timetable', audit: 'strength-audit' };
test('every screen that keeps its data in the browser: the other tab says that it changed there, and only looking changes nothing', async () => {
  await p.evaluate(fs.readFileSync(path.join(process.env.SITE || path.join(__dirname, '../..'), 'assets/demo-data.js'), 'utf8'));
  await p.evaluate(async () => { const u = await Backend.uid(), n = { ...MosditDemoData(new Date()).notes, banktrial: { by: {} }, people: 'sealed', 'strength-audit': { cur: '', list: [] } }; delete n.scope; for (const k of Object.keys(n)) if (!['backup', 'steps', 'menu'].includes(k)) await LocalFiles.setNote(u, k, n[k]); });
  const silent = [], wrote = [];
  for (const [id, note] of Object.entries(NOTES)) {
    await again(q); await q.evaluate(() => { const L = LocalFiles, was = L.setNote; window.wrote_ = []; L.setNote = function (u, n, ...a) { window.wrote_.push(n); return was.call(L, u, n, ...a); }; });
    await S.show(q, id); await q.waitForTimeout(400); wrote.push(...(await q.evaluate(() => window.wrote_)).map(n => id + ': ' + n)); assert.equal(await bar(q), '', id);
    await p.evaluate(async n => { const u = await Backend.uid(); await LocalFiles.setNote(u, n, await LocalFiles.getNote(u, n)); }, note);
    await q.waitForSelector('#changed:not([hidden])', { timeout: 3000 }).catch(() => silent.push(id)); if (await bar(q) && !/בלשונית אחרת/.test(await bar(q))) silent.push(id + ' text');
  }
  assert.deepEqual({ silent, wrote }, { silent: [], wrote: [] });
});
test('no room for a file: every screen that takes one says so, and does not list it', async () => {
  await again(q); await q.evaluate(() => { const P = IDBObjectStore.prototype, put = P.put; P.put = function (o, k) { if (o && o.id) { this.transaction.abort(); throw new DOMException('no room', 'QuotaExceededError'); } return put.call(this, o, k); }; });
  const file = { name: 'example.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2') }, said = {}, kept = () => q.evaluate(async () => (await LocalFiles.list(await Backend.uid())).filter(f => f.name === 'example.csv').length);
  const after = async (id, go) => { await q.evaluate(() => { document.querySelector('#toast').textContent = ''; }); await go(); await q.waitForFunction(() => document.querySelector('#toast').textContent).catch(() => {}); said[id] = await q.textContent('#toast'); };
  await S.show(q, 'docs'); await q.click('[data-dt=docs]'); await after('docs', () => q.locator('[data-fa]').first().setInputFiles(file));
  await q.click('[data-dt=amuta]'); await S.settle(q); await after('amuta', () => q.locator('[data-fa]').first().setInputFiles(file));
  await S.show(q, 'budget'); await q.click('[data-bt=files]'); await q.setInputFiles('#lff', file); await q.fill('#lfm', '2026-11'); await after('budget', () => q.click('#lfs'));
  for (const [id, t] of Object.entries(said)) assert.match(t, /השמירה נכשלה. ייתכן שאין מספיק מקום/, id); assert.equal(await kept(), 0);
});
/* the strip of tabs is in place, and stays there. A click that scrolls to its target while the strip still moves can leave it on another tab */
const still = async x => { for (let n = 0, i = 0; n < 4; i++) { assert.ok(i < 100, 'the strip did not stop'); n = await x.evaluate(() => { const w = document.querySelector('.wswipe'); return Math.abs(Math.abs(w.scrollLeft) - 2 * w.clientWidth) < 1; }) ? n + 1 : 0; await x.waitForTimeout(100); } };
test('changes that still wait when the user signs out are not saved for the next user', async () => {
  const mods = await H.modules(S.server), inst = [{ code: '123456', name: 'מוסד לדוגמה' }], PASS = require('./supabase-stub.js').PASSWORD, count = async u => (await S.server.root.query('select count(*)::int n from public.items where user_id=$1', [u.id])).rows[0].n;
  for (const screen of ['docs', 'dashboard']) {
    const a = await S.server.addUser({ modules: mods, institutions: inst }), b = await S.server.addUser({ modules: mods, institutions: inst }), c = await S.context(), x = await S.signIn(c, a); await S.show(x, screen);
    let go, asked = 0; const gate = new Promise(r => { go = r; }); await x.route(u => u.pathname.endsWith('/rest/v1/items'), async r => { if (r.request().method() !== 'GET' && !asked++) await gate; return r.fallback(); });
    if (screen === 'docs') { await x.locator('[data-s]').nth(0).selectOption('missing'); await x.locator('[data-s]').nth(1).selectOption('na'); } else { await x.click('.ttabs [data-box=ext]'); await still(x); await x.locator('#win-ext [data-tk]').nth(0).click(); await x.locator('#win-ext [data-tk]').nth(1).click(); }
    await x.click('#logout'); await x.waitForSelector('#v-login:not([hidden])'); await x.fill('#li-email', b.email); await x.fill('#li-pass', PASS); await x.click('#v-login button[type=submit]'); await x.waitForSelector('#app:not([hidden])'); await x.waitForSelector('#main h1');
    go(); await x.waitForTimeout(1000); await S.settle(x); assert.deepEqual([asked, await count(a), await count(b)], [1, 1, 0], screen); await c.close(); }
});
test('no errors, and no request to another site', () => S.clean());
