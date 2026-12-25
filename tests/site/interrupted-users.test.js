/* A window that belongs to one user never goes on under another: the second user signed in from another window while this one
   slept, or an answer came late. And a new personal topic that was sent twice opens on its own screen. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js'), { PASSWORD } = require('./supabase-stub.js');
let S, mods;
before(async () => { S = await H.open(); mods = await H.modules(S.server); });
after(async () => { if (S) await S.stop(); });
const user = () => S.server.addUser({ modules: mods, license_until: '2099-01-01', max_institutions: 3, institutions: [{ code: '111111', name: 'מוסד לדוגמה' }] });
const rows = async (u, kind) => (await S.server.root.query('select key,data from public.items where user_id=$1 and kind=$2', [u.id, kind])).rows;
const items = u => /\/rest\/v1\/items/.test(u.href);

test('another user signed in while this window slept: its screens close, also without a connection', async () => {
  for (const cut of [false, true]) {
    const a = await user(), b = await user(), c = await S.context({ realClock: true }), p = await S.signIn(c, a), other = await S.context({ realClock: true }), q = await S.signIn(other, b);
    await S.show(p, 'staff'); await p.fill('[data-i="0"][data-c=n]', 'הוקלד קודם'); await p.waitForTimeout(60);
    const kept = await q.evaluate(() => { const k = Object.keys(localStorage).find(x => /^sb-.+-auth-token$/.test(x)); return [k, localStorage.getItem(k)]; });
    if (cut) await c.route(u => /\/rest\/v1\//.test(u.href), r => r.abort());
    await p.evaluate(([k, v]) => { localStorage.setItem(k, v); dispatchEvent(new StorageEvent('storage', { key: k })); }, kept);
    await p.waitForFunction(() => { const f = document.querySelector('[data-i="0"][data-c=n]'); return document.querySelector('#app').hidden || !f || !f.value; });
    assert.ok(!(await p.evaluate(() => JSON.stringify({ ...sessionStorage }))).includes('הוקלד קודם')); await other.close(); await c.close();
  }
});
test('an answer that comes after the system locked does not reach the next user', async () => {
  const a = await user(), b = await user(), c = await S.context({ realClock: true }), p = await S.signIn(c, a); let go; const gate = new Promise(r => { go = r; });
  await c.route(items, async r => { if (r.request().method() === 'POST') await gate; return r.fallback(); });
  await p.locator('.tadd input').first().fill('משימה של הראשון'); await p.locator('.tadd button').first().click(); await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#v-login:not([hidden])');
  await p.fill('#li-email', b.email); await p.fill('#li-pass', PASSWORD); await p.click('#v-login button[type=submit]'); await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1'); await S.loaded(p);
  const done = p.waitForResponse(r => r.url().includes('/rest/v1/items') && r.request().method() === 'POST'); go(); await done; await p.waitForTimeout(150);
  assert.ok(!(await p.evaluate(() => JSON.stringify(MosditApp.tasks()))).includes('משימה של הראשון')); await c.close();
});
test('a new topic that was sent twice, or again after a lost answer, opens on its own screen', async () => {
  for (const lost of [false, true]) {
    const u = await user(), c = await S.context({ realClock: true }), p = await S.signIn(c, u); await S.show(p, 'new-topic'); await p.fill('#nn', 'נושא לדוגמה'); let n = 0;
    if (lost) { await c.route(items, async r => { const q = r.request(); if (q.method() !== 'POST' || n++) return r.fallback(); await S.server.answer(q.method(), q.url(), q.postDataJSON(), q.headers().authorization); return r.abort(); });
      await p.click('#nf [type=submit]'); await p.waitForFunction(() => /אין תשובה/.test(document.querySelector('#toast').textContent)); await p.click('#nf [type=submit]');
    } else await p.evaluate(() => new Promise(r => { const f = document.querySelector('#nf'); f.requestSubmit(); setTimeout(() => { f.requestSubmit(); r(); }, 5); }));
    await p.waitForFunction(() => document.querySelector('#main h1').textContent === 'נושא לדוגמה'); await p.waitForTimeout(300);
    const l = await rows(u, 'topic'); assert.equal(l.length, 1); assert.equal(await p.evaluate(() => location.hash), '#t-' + l[0].key); assert.equal(await p.locator('#main h1').innerText(), 'נושא לדוגמה'); await c.close();
  }
});
test('signing out while the sample is open in this tab leaves nothing that was typed before it', async () => {
  const c = await S.context({ realClock: true }), p = await S.signIn(c, await user()); p.on('dialog', d => d.accept());
  await S.show(p, 'staff'); await p.fill('[data-i="0"][data-c=n]', 'הוקלד קודם'); await p.waitForTimeout(60); await p.goto(S.HOME + '?demo=1#dashboard'); await p.waitForSelector('.demobar'); await p.waitForSelector('#main h1'); await S.loaded(p);
  await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#v-login:not([hidden])');
  assert.ok(!(await p.evaluate(() => JSON.stringify({ ...sessionStorage }))).includes('הוקלד קודם')); await c.close();
});
