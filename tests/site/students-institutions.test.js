'use strict';
/* A funding file (SACAL) of an owner has several institutions. The list of pupils is compared with one of them. Invented numbers */
const test = require('node:test'), assert = require('node:assert/strict'), { open } = require('./harness');
let S;
test.before(async () => { S = await open(); });
test.after(async () => { if (S) { await S.stop(); S.clean(); } });

const HEAD = ['מחוז', 'חודש חישוב', 'סמל מוטב', 'שם מוטב', 'סמל מוסד', 'שם מוסד', 'סוג מוסד', 'סוג כיתה', 'א', 'ב', 'חודש תחולה', 'מקבילה/כיתה', 'מסלול', 'מגמה', 'ג', '(1) מספר תלמידים', '(2) שעות לתלמיד', '(3) עלות שעה שבועית', 'ד', 'ה', 'סכום מחושב'];
const row = (inst, name, cls, n) => ['', '11/2026', '1', 'בעלות', inst, name, '', '', '', '', '11/2026', cls, '1', '9999', '', n, 2, 100, '', '', n * 200];
const file = rows => ({ name: 'sacal.csv', mimeType: 'text/csv', buffer: Buffer.from('\uFEFF' + [HEAD, ...rows].map(r => r.join(',')).join('\n')) });

test('the list is compared with one institution of the file, and the other one can be chosen', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser());
  await S.show(p, 'students');
  const say = () => p.locator('#main .res').innerText().then(t => t.replace(/\s+/g, ' '));
  await p.click('[data-st=fund]');
  await p.setInputFiles('#gf', file([row('0111111', 'מוסד ראשון', '0901', 20), row('222222', 'מוסד שני', '0901', 7), row('222222', 'מוסד שני', '1001', 5)]));
  await p.waitForSelector('#gi');
  assert.match(await say(), /תלמידים שמתוקצבים 20 /);
  assert.deepEqual(await p.locator('#gi option').allTextContents(), ['מוסד ראשון 111111', 'מוסד שני 222222']);
  await p.selectOption('#gi', '222222'); await p.waitForFunction(() => /תלמידים שמתוקצבים\s+12/.test(document.querySelector('#main .res').innerText));
  await p.setInputFiles('#gf', file([row('222222', 'מוסד שני', '0901', 7)]));
  await p.waitForFunction(() => !document.querySelector('#gi') && /תלמידים שמתוקצבים\s+7/.test(document.querySelector('#main .res').innerText));
  await c.close();
});

test('the institution chosen in the file is not written as the one that the list belongs to', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser());
  await S.show(p, 'students');
  await p.setInputFiles('#sx', { name: 'pupils.csv', mimeType: 'text/csv', buffer: Buffer.from('\uFEFFמספר זהות,שם משפחה,שם פרטי,כיתה,מסלול\n,לדוגמה,תלמיד,ט1,1') });
  await p.click('#iy'); await p.waitForSelector('#sl table');
  await p.evaluate(() => { const o = window.MosditPayments.seal; window.MosditPayments.seal = (x, ...a) => { window.sealed = x; return o(x, ...a); }; });
  await p.click('[data-st=fund]'); await p.setInputFiles('#gf', file([row('111111', 'מוסד ראשון', '0901', 20), row('222222', 'מוסד שני', '0901', 7)]));
  await p.selectOption('#gi', '222222'); await p.click('[data-st=list]');
  await p.locator('#main details').evaluateAll(l => l.forEach(d => { d.open = true; }));
  await p.fill('#ep', 'a-long-password'); await p.fill('#ep2', 'a-long-password'); await p.click('#es'); await p.waitForFunction(() => window.sealed);
  const x = await p.evaluate(() => window.sealed);
  assert.equal(x.list.length, 1); assert.equal(x.inst, undefined);
  await c.close();
});
