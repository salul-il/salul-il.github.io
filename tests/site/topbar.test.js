/* The top bar (M-084): the body, the year and the search in one line on every width, a search in the list of bodies,
   and what is there before any institution was added. All the names and numbers are invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, all, user;
const inst = (code, name, amuta, amuta_name) => ({ code, name, amuta, amuta_name });
const INSTS = [inst('111111', 'תלמוד תורה <b>דוגמה</b> עם שם ארוך במיוחד', '580000008', 'עמותה ראשונה'), inst('222222', 'בית ספר אלון', '580000008', 'עמותה ראשונה'), inst('333333', 'סמינר ארז', '580000016', 'חברה שנייה')];
before(async () => { S = await H.open(); all = await H.modules(S.server); user = await S.server.addUser({ modules: all, max_institutions: 5, institutions: INSTS }); });
after(async () => { if (S) await S.stop(); });
const names = p => p.$$eval('dialog.bodies .pk-i', l => l.map(b => b.dataset.v));
/* the open registry has nothing about the invented numbers */
const registry = c => c.route('https://data.gov.il/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"success":true,"result":{"records":[]}}' }));
const chosen = p => p.getAttribute('#ctxBody', 'value');

for (const width of [320, 390, 768, 901, 1000, 1366])
  test(`one line, in the order body, year, search, at a width of ${width}`, async () => {
    const phone = width < 700, c = await S.context({ viewport: { width, height: 700 }, ...(phone ? { isMobile: true, hasTouch: true } : {}) }), p = await S.signIn(c, user);
    await S.body(p, 'i:111111');
    const at = () => p.evaluate(() => ['#ctxBody', '#ctxYear', '#q', '#logout', '#menuBtn'].map(q => { const r = document.querySelector(q).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; }));
    const [body, year, find, out, menu] = await at();
    for (const x of [year, find]) assert.ok(Math.abs((x.t + x.b) - (body.t + body.b)) <= 2, 'one line');
    assert.ok(body.l >= year.r && year.l >= find.r && find.l >= 0 && body.r <= width, 'from right to left, and nothing covers another');
    for (const x of [out, menu]) if (x.w && Math.abs(x.t - find.t) < 20) assert.ok(x.r <= find.l);
    for (const x of [body, year, find]) { assert.ok(x.w >= 44 && x.h >= (phone ? 44 : 40)); }
    assert.ok(body.w >= 100, 'enough of the name is seen');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    /* the search opens over the line, and is wide enough to type in */
    await p.click('#q'); const q = (await at())[2]; assert.ok(q.w >= 230 && q.l >= 0 && q.r <= width, JSON.stringify(q));
    await p.keyboard.type('הלוואה'); await p.waitForSelector('#sres a'); await p.locator('#sres a').first().click(); await p.waitForFunction(() => location.hash === '#loan'); S.clean(); await c.close();
  });

test('the list of bodies: search by a part of a name, by a code and by the number of the association', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await p.click('#ctxBody');
  assert.deepEqual(await names(p), ['', '-', 'a:580000008', 'a:580000016', 'i:111111', 'i:222222', 'i:333333']);
  assert.equal(await p.locator('dialog.bodies b:not([aria-hidden])').count(), 0, 'a name is text');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'cbq');
  for (const [text, want] of [['אלון', ['i:222222']], ['3333', ['i:333333']], ['580000016', ['a:580000016', 'i:333333']], ['ראשונה', ['a:580000008', 'i:111111', 'i:222222']]]) { await p.fill('#cbq', text); assert.deepEqual(await names(p), want, text); }
  assert.equal(await p.locator('#cbn').textContent(), 'נמצאו 3 גופים');
  await p.fill('#cbq', 'אין כזה'); assert.match(await p.innerText('dialog.bodies'), /לא נמצא גוף מתאים/); await p.keyboard.press('Enter'); assert.equal(await p.locator('dialog.bodies').count(), 1);
  /* Enter takes the first one. Then the arrows, and Escape changes nothing. The focus comes back to the button */
  await p.fill('#cbq', 'אלון'); await p.keyboard.press('Enter'); assert.equal(await chosen(p), 'i:222222'); assert.match(await p.innerText('#ctxBody'), /בית ספר אלון/);
  await p.waitForFunction(() => document.activeElement.id === 'ctxBody'); await p.keyboard.press('Enter'); assert.equal(await p.locator('dialog.bodies [aria-current]').getAttribute('data-v'), 'i:222222');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); assert.equal(await chosen(p), 'a:580000008');
  await p.waitForFunction(() => document.activeElement.id === 'ctxBody'); await p.keyboard.press('Enter'); await p.waitForSelector('dialog.bodies'); await p.keyboard.press('Escape'); await p.waitForSelector('dialog.bodies', { state: 'detached' });
  assert.equal(await chosen(p), 'a:580000008'); await p.waitForFunction(() => document.activeElement.id === 'ctxBody');
  /* it is remembered, and nothing of it stays after signing out with the list open */
  await p.reload(); await p.waitForSelector('#ctxBody'); await p.waitForFunction(() => document.querySelector('#ctxBody').value === 'a:580000008');
  await p.click('#ctxBody'); await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#v-login:not([hidden])'); await p.waitForSelector('dialog.bodies, #ctxBody', { state: 'detached' });   // the browser tells that a dialog was closed a moment later
  S.clean(); await c.close();
});

test('before an institution was added: the button is there, and leads to adding one', async () => {
  const c = await S.context({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }), p = await S.signIn(c, { ...await S.server.addUser({ role: 'admin', modules: all }), admin: true });
  await registry(c); assert.match(await p.innerText('#ctxBody'), /בחירת גוף/); await p.click('#ctxBody'); assert.match(await p.innerText('dialog.bodies'), /עוד לא נוספו מוסדות/);
  await p.click('dialog.bodies a'); await p.waitForSelector('#da'); await p.fill('#dac', '444444'); await p.fill('#dan', 'מוסד חדש'); await p.click('#da button');
  await p.waitForFunction(() => /כל הגופים/.test(document.querySelector('#ctxBody').textContent)); await S.body(p, 'i:444444'); assert.match(await p.innerText('#ctxBody'), /מוסד חדש/); await c.close();
  /* a user whose license allows institutions, and one who cannot have any */
  const d = await S.context(), q = await S.signIn(d, await S.server.addUser({ modules: all, max_institutions: 1 })); await registry(d); await q.click('#ctxBody'); await q.click('dialog.bodies a'); await q.waitForSelector('#li-add');
  await q.fill('[data-i=code]', '555555'); await q.fill('[data-i=name]', 'מוסד יחיד'); await q.click('#li-add button'); await q.waitForSelector('#li-add', { state: 'detached' }); await S.body(q, 'i:555555'); await d.close();
  const e = await S.context(), r = await S.signIn(e, await S.server.addUser({ modules: all, max_institutions: 0 })); assert.equal(await r.locator('#ctxBody').count(), 0); assert.equal(await r.locator('#ctxYear').count(), 1); await e.close(); S.clean();
});
