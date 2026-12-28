/* The payments of parents on a phone: 30 are shown, and a button adds 30 more (M-110). The number, the balances, a file, a print and a deletion are of all of them. Invented data. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), H = require('./harness.js');
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) { await S.stop(); S.clean(); } });
const day = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
async function open(n, view) {
  const c = await S.context({ ...view, acceptDownloads: true }), p = await S.signIn(c, await S.server.addUser({ modules: all, license_until: '2099-01-01' }, { full_name: 'משתמש לדוגמה' })); await S.settle(p);
  await p.evaluate(async pays => LocalFiles.setNote(await Backend.uid(), 'parents', [{ id: 's1', name: 'טיולים', year: 'תשפ״ז', kids: [{ id: 'k1', name: 'נועה דוגמה', cls: 'ז1', parent: 'הורה' }], charges: [{ id: 'c1', name: 'טיול', type: 'רשות', ag: 90000, due: '2026-10-01', n: 1, cls: '' }], over: {}, pays }]),
    Array.from({ length: n }, (_, i) => ({ id: 'p' + i, kid: 'k1', date: day(i), ag: 1000 + i, how: 'מזומן', c: '' })));
  await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); await S.show(p, 'parents'); await p.click('#pp .btabs [data-qt=pay]'); await p.waitForSelector('#yf'); return { c, p };
}
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true }, rows = p => p.locator('#yl tbody tr').count(), heading = p => p.locator('#pb h2', { hasText: 'תשלומים שנרשמו' }).innerText();

test('on a phone: 30 of 95, 30 more with a press, and the file and the print hold all of them', async () => {
  const { c, p } = await open(95, PHONE), more = p.locator('#ymore');
  assert.equal(await rows(p), 30); assert.match(await heading(p), /95/); assert.match(await p.locator('#yl').innerText(), /מוצגים 30 מתוך 95/); assert.match(await more.innerText(), /^עוד 30 תשלומים$/);
  assert.ok((await more.boundingBox()).height >= 44); assert.ok(!await p.evaluate(() => document.documentElement.scrollWidth > innerWidth));
  /* what is typed above stays, and the focus goes to the first payment that was added */
  await p.fill('#ya', '77.5'); await more.tap(); assert.equal(await rows(p), 60); assert.equal(await p.inputValue('#ya'), '77.5');
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('#yl tbody tr')].indexOf(document.activeElement)), 30);
  await p.click('.tout > button'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('.tout [data-out=xlsx]')]), b = fs.readFileSync(await d.path());
  const T = (await p.evaluate(async b => (await MosditReaders.xlsx(new Uint8Array(b).buffer)).map(s => s.rows), [...b])).find(t => t.filter(r => r.includes('מזומן')).length > 1);
  assert.equal(T.filter(r => r.includes('מזומן')).length, 95);
  assert.deepEqual(await p.evaluate(() => { const n = () => document.querySelectorAll('#yl tbody tr').length, o = [n()]; dispatchEvent(new Event('beforeprint')); o.push(n(), document.querySelector('#ymore').getClientRects().length); dispatchEvent(new Event('afterprint')); o.push(n()); return o; }), [60, 95, 0, 60]);
  /* a payment that a press added is deleted, and as many stay on the screen */
  await p.fill('#ya', ''); await p.locator('#yl [data-x=p60]').click(); await p.locator('.ask button').first().click();
  await p.waitForFunction(() => !document.querySelector('[data-x=p60]')); assert.match(await heading(p), /94/); assert.equal(await rows(p), 60);
  await more.tap(); assert.equal(await rows(p), 90); assert.match(await more.innerText(), /^עוד 4 תשלומים$/); await more.tap(); assert.equal(await rows(p), 94); assert.equal(await more.count(), 0);
  /* the balance counts the payments that were never shown: 95 payments of 10 to 10.94, without the one of 10.60 */
  await p.click('#pp .btabs [data-qt=st]'); assert.match((await p.locator('#pb').innerText()).replace(/[\u200e\u200f]/g, ''), /984\.05/);
  await c.close();
});

test('30 on a phone have no button, and a computer shows them all', async () => {
  const a = await open(30, PHONE); assert.equal(await rows(a.p), 30); assert.equal(await a.p.locator('#ymore').count(), 0); await a.c.close();
  const b = await open(95, { viewport: { width: 1280, height: 900 } }); assert.equal(await rows(b.p), 95); assert.equal(await b.p.locator('#ymore').count(), 0); await b.c.close();
});
