/* The strength form and the audit screen: what was typed stays while other screens are visited, in the page's memory only, and is
   gone after sign-out. A save that the browser refused is said, and saved data that was not read is never written over.
   The board on a phone and as an Excel file. A page of bank movements that was chosen as a trial balance.
   All the data is invented. The scoring is not in this repository, so no score is tested here. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, C, p, user;
const F = (y, k) => `[data-y=${y}][data-k=${k}]`, main = () => p.locator('#main').innerText(), warns = () => p.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })));
const file = (name, rows) => ({ name, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.join(',')).join('\r\n')) });
const TRIAL = file('trial.csv', [['קוד מיון', 'שם מיון', 'חשבון', 'שם חשבון', 'חובה', 'זכות'], ['1', 'מזומנים', '1001', 'בנק דוגמה', '100000', ''], ['5', 'הכנסות', '5001', 'משרד החינוך שכל', '', '360000'], ['6', 'עלות הפעילות', '6001', 'משכורות', '250000', ''], ['6', 'עלות הפעילות', '6002', 'בלבול', '10000', '']]);
const audit = async name => { await S.show(p, 'audit'); await p.waitForSelector('#aunew, #aucs'); if (await p.locator('#aucs').count()) await p.selectOption('#aucs', '+'); await p.fill('#aun', name); await p.click('#aunew button[type=submit]'); await p.waitForSelector('[data-au=score]'); };
/* the button is offered on coming back to the screen */
const again = async () => { await S.show(p, 'vat'); await S.show(p, 'strength'); await p.getByText('התחלה מחדש').click(); await p.locator('.ask button').first().click(); await p.waitForFunction(() => !document.querySelector('.ask')); };

before(async () => { S = await H.open(); C = await S.context({ acceptDownloads: true }); user = await S.server.addUser({ modules: await H.modules(S.server) }); p = await S.signIn(C, user); });
after(async () => { if (S) await S.stop(); });

test('the strength form waits with its file while other screens are visited', async () => {
  await S.show(p, 'strength'); assert.equal(await warns(), false); await S.show(p, 'vat'); await S.show(p, 'strength'); assert.ok(!(await main()).includes('התחלה מחדש'), 'an empty form says nothing');
  await p.setInputFiles('#tf', TRIAL); await p.waitForSelector('#tr [data-ti]'); await p.fill(F('prev', 'cash'), '7654321');
  const rows = await p.locator('#tr [data-ti]').count(), cash = await p.inputValue(F('cur', 'cash')); assert.equal(cash, '100000'); assert.equal(await warns(), true);
  await S.show(p, 'vat'); assert.equal(await warns(), true, 'closing the page warns from another screen too'); await S.show(p, 'strength');
  assert.deepEqual([await p.inputValue(F('cur', 'cash')), await p.inputValue(F('prev', 'cash')), await p.locator('#tr [data-ti]').count()], [cash, '7654321', rows]);
  assert.ok((await main()).includes('הנתונים שהוקלדו כאן קודם נשארו')); assert.equal(await p.locator('#main h1').count(), 1);
  const kept = await p.evaluate(async () => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + (await Promise.all((await LocalFiles.all(await Backend.uid())).map(r => r.blob.text()))).join());
  assert.ok(!kept.includes('7654321'), 'the amounts are not written anywhere');
  await again(); assert.equal(await p.inputValue(F('prev', 'cash')), ''); assert.equal(await warns(), false);
});

test('after a save nothing is waiting, and a saved calculation that is opened does not lose what was typed', async () => {
  /* an invented answer: only what the screen does with it is tested */
  await p.evaluate(() => { const y = { year: '2025', months: 12, score: 1, level: 'א', level_name: 'בדויה', warnings: [], summary: {} }; window.__back = Backend; window.Backend = { ...Backend, strengthCalc: async () => ({ status: 'ok', cur: y }) }; });
  await S.show(p, 'strength'); await p.fill('#fn', 'גוף בדוי'); await p.fill(F('cur', 'cash'), '775000'); await p.click('#fgo'); await p.waitForFunction(() => /\d/.test(document.querySelector('#fb').textContent));
  await S.show(p, 'vat'); await S.show(p, 'strength'); assert.match(await p.textContent('#fb'), /1/, 'the result waits too'); await p.click('#fsv'); await p.waitForFunction(() => document.querySelectorAll('#hist li').length === 1); assert.equal(await warns(), false);
  await p.fill(F('cur', 'cash'), '5'); assert.equal(await warns(), true); await p.locator('#hist [data-open]').first().click(); await p.waitForFunction(() => /חזרה אליהם/.test(document.querySelector('#main').textContent)); assert.equal(await p.inputValue(F('cur', 'cash')), '775000');
  await p.getByText('חזרה אליהם').click(); await p.waitForFunction(() => document.querySelector('[data-y=cur][data-k=cash]').value === '5'); assert.equal(await warns(), true);
  await p.evaluate(() => { window.Backend = window.__back; }); await again(); assert.equal(await warns(), false);
});

test('the form of the audit screen waits for every ownership, apart from the strength screen', async () => {
  await audit('גוף ראשון בדוי'); await p.click('[data-au=score]'); await p.fill('#aus ' + F('cur', 'fixed'), '4321');
  await S.show(p, 'vat'); await S.show(p, 'audit'); await p.waitForSelector('#aus #fgo'); assert.equal(await p.inputValue('#aus ' + F('cur', 'fixed')), '4321');
  await audit('גוף שני בדוי'); await p.click('[data-au=score]'); assert.equal(await p.inputValue('#aus ' + F('cur', 'fixed')), '');
  await p.selectOption('#aucs', { label: 'גוף ראשון בדוי' }); await p.waitForFunction(() => document.querySelector('#aus #fn').value.includes('ראשון')); assert.equal(await p.inputValue('#aus ' + F('cur', 'fixed')), '4321');
  await S.show(p, 'strength'); assert.equal(await p.inputValue(F('cur', 'fixed')), ''); assert.equal(await warns(), true);
});

test('the board: an Excel file with numbers, and on a phone the state is seen without moving sideways', async () => {
  await S.show(p, 'audit'); await p.click('[data-au=board]');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#audl')]); assert.match(d.suggestedFilename(), /\.xlsx$/);
  const b = [...require('fs').readFileSync(await d.path())], rows = (await p.evaluate(async b => (await MosditReaders.xlsx(new Uint8Array(b).buffer))[0].rows, b)).map(r => r.map(c => String(c ?? '').replace(/[\u200c\u200d]/g, '')));
  assert.deepEqual(rows[0].slice(0, 5), ['מס׳', 'מסמך', 'נספח', 'מכין', 'מצב']); assert.deepEqual([1, 3, 5].map(i => rows[i][0]), ['3', '1', '2']); assert.ok(rows.length > 15);
  await p.setViewportSize({ width: 320, height: 700 }); await p.waitForTimeout(100);
  const r = await p.evaluate(() => { const w = innerWidth, e = document.querySelector('.autb').closest('.scroll'); return [document.documentElement.scrollWidth <= w, e.scrollWidth <= e.clientWidth + 1, [...document.querySelectorAll('.autb .pill')].every(x => { const q = x.getBoundingClientRect(); return q.left >= 0 && q.right <= w; })]; });
  assert.deepEqual(r, [true, true, true]); await p.setViewportSize({ width: 1280, height: 800 });
});

test('a page of bank movements chosen as a trial balance is recognised, and can be taken in as one', async () => {
  await S.show(p, 'strength');
  await p.setInputFiles('#tf', file('bank.csv', [['תאריך', 'תיאור', 'אסמכתא', 'חובה', 'זכות', 'יתרה'], ['01/01/2026', 'העברה בדויה', '1', '', '500', '1500'], ['02/01/2026', 'עמלה', '2', '20', '', '1480'], ['03/02/2026', 'חיוב בדוי', '3', '80', '', '1400']]));
  await p.waitForSelector('#tbk'); assert.ok((await p.innerText('#ts')).includes('תנועות בנק')); assert.ok(await p.locator('#tr select[data-cm]').count(), 'the columns can still be marked by hand');
  await p.click('#tbk'); await p.waitForFunction(() => /3 תנועות/.test(document.querySelector('#ks').textContent)); assert.equal(await p.inputValue(F('cur', 'cash')), '1400'); await again();
});

test('a save that the browser refused is said', async () => {
  await p.evaluate(() => { window.__set = LocalFiles.setNote; LocalFiles.setNote = async () => { throw new Error('QuotaExceededError'); }; });
  await S.show(p, 'audit'); await p.click('[data-au=board]'); await p.locator('[data-na]').first().check(); await p.waitForFunction(() => /השמירה בדפדפן נכשלה/.test(document.querySelector('#toast').textContent));
  await p.evaluate(() => { document.querySelector('#toast').textContent = ''; }); await S.show(p, 'strength'); await p.setInputFiles('#tf', TRIAL); await p.locator('#tr [data-ti]').first().click(); await p.locator('dialog.pick [data-g]').first().click().catch(() => {}); await p.locator('dialog.pick .pk-i').first().click();
  await p.waitForFunction(() => /לא נשמרו בדפדפן/.test(document.querySelector('#toast').textContent)); await p.evaluate(() => { LocalFiles.setNote = window.__set; }); await again();
});

test('saved data that was not read is not written over', async () => {
  const saved = () => p.evaluate(async () => (await LocalFiles.get(await Backend.uid(), 'note:' + await Backend.uid() + ':strength-audit')).blob.text());
  await S.show(p, 'audit'); await p.click('[data-au=board]'); await p.locator('[data-na]').first().click(); await p.waitForTimeout(200); const was = await saved(); assert.ok(was.includes('גוף ראשון בדוי'));
  await p.evaluate(() => { MosditAudit.reset(); window.__get = LocalFiles.getNote; LocalFiles.getNote = async () => { throw new Error('not read'); }; });
  await audit('גוף אחר בדוי'); assert.ok((await main()).includes('שום דבר לא נשמר בדפדפן')); await p.waitForTimeout(200); assert.equal(await saved(), was);
  await p.evaluate(() => { LocalFiles.getNote = window.__get; MosditAudit.reset(); }); await S.show(p, 'audit'); assert.ok((await p.locator('#aucs').textContent()).includes('גוף ראשון בדוי')); assert.ok(!(await main()).includes('שום דבר לא נשמר'));
});

test('nothing is left after sign-out', async () => {
  await S.show(p, 'strength'); await p.fill(F('cur', 'cash'), '55'); await S.show(p, 'audit'); await p.click('[data-au=score]'); await p.fill('#aus ' + F('cur', 'fixed'), '66');
  await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#v-login:not([hidden])'); assert.equal(await warns(), false); assert.ok(!(await p.locator('#main').innerHTML()).trim());
});

test('no errors, and no request to another site', () => S.clean());
