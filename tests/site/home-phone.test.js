/* The first screen of a phone: every field of work, and the last calculations, are one line that opens with a tap (M-110). On a computer nothing is folded. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) { await S.stop(); S.clean(); } });
const person = () => S.server.addUser({ modules: all, license_until: '2099-01-01' }, { full_name: 'משתמש לדוגמה' });
const calc = i => ({ kind: 'calc', key: 'c' + i, topic: 'loan', label: 'חישוב ' + i, value: String(i), detail: '', ts: Date.now() - i * 1000 });
const line = (p, id) => p.locator(`#areas [data-tmore="fold-${id}"]`);

test('on a phone: closed lines with a number, a tap opens one, and it stays open when the screen is drawn again', async () => {
  const c = await S.context({ viewport: { width: 390, height: 844 }, hasTouch: true }), p = await S.signIn(c, await person()); await S.settle(p);
  assert.match(await line(p, 'calcs').innerText(), /חישובים אחרונים\s+אין חישובים/);
  await p.evaluate(async l => { for (const x of l) await window.Backend.put(x); }, Array.from({ length: 14 }, (_, i) => calc(i + 1)));
  await p.reload(); await p.waitForSelector('#areas .fold'); await S.settle(p);
  assert.equal(await p.locator('#areas .fold[open]').count(), 0); assert.equal(await p.locator('#areas a.drawer:visible, #areas .hist:visible').count(), 0);
  assert.match(await line(p, 'calcs').innerText(), /12 חישובים/, 'the number is what the line opens to');
  const f = p.locator('#areas .fold').first(), n = await f.locator('a.drawer').count(); assert.match(await f.innerText(), n === 1 ? /מסך אחד/ : new RegExp(n + ' מסכים'));
  for (const s of await p.locator('#areas summary').all()) assert.ok((await s.boundingBox()).height >= 44);
  await line(p, 'calcs').locator('summary').tap(); assert.equal(await line(p, 'calcs').locator('.hist li:visible').count(), 12);
  await line(p, 'calcs').locator('[data-del=c1]').click(); await p.locator('button:visible', { hasText: /^(כן, )?למחוק$|^מחיקה$/ }).first().click();
  await p.waitForFunction(() => !document.querySelector('#areas [data-del=c1]')); assert.ok(await line(p, 'calcs').evaluate(d => d.open), 'a deletion draws the screen again');
  await S.show(p, 'loan'); await S.show(p, 'dashboard'); assert.equal(await p.locator('#areas .fold[open]').count(), 1);
  /* with the keyboard, and a screen that is entered from an open line */
  await f.locator('summary').focus(); await p.keyboard.press('Enter'); assert.ok(await f.evaluate(d => d.open));
  assert.ok(!await p.evaluate(() => document.documentElement.scrollWidth > innerWidth));
  const to = await f.locator('a.drawer').first().getAttribute('href'); await f.locator('a.drawer').first().tap(); assert.equal(await p.evaluate(() => location.hash), to);
  await c.close();
});

test('on a computer everything is open, also after a narrow window is made wide, and a task being typed is not lost', async () => {
  const c = await S.context({ viewport: { width: 1280, height: 800 } }), p = await S.signIn(c, await person()); await S.settle(p);
  assert.equal(await p.locator('.fold').count(), 0); assert.ok(await p.locator('#areas a.catlink:visible').count() > 3); assert.ok(await p.locator('#areas a.drawer:visible').count() > 20);
  await p.locator('.tadd input:visible').first().fill('משימה באמצע'); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForSelector('.fold');
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForFunction(() => !document.querySelector('.fold'));
  assert.equal(await p.locator('.tadd input').evaluateAll(l => l.filter(i => i.value === 'משימה באמצע').length), 1); await c.close();
});
