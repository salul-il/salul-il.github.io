/* The two lists that are kept only in an encrypted file: what is changed while the file is being made is not in it, so the page
   still warns whoever closes it, and the screen says so. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const PASS = 'example-pass-1'; let S, p;
before(async () => { S = await H.open(); p = await S.signIn(await S.context({ acceptDownloads: true }), await S.server.addUser({ modules: await H.modules(S.server) })); });
after(async () => { if (S) await S.stop(); });

const warns = () => p.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; });
/* the encryption waits until go() */
const hold = () => p.evaluate(() => { const s = crypto.subtle, was = s.encrypt; window.asked = 0; s.encrypt = async (...a) => { window.asked++; await new Promise(r => { window.go = r; }); delete s.encrypt; return was.apply(s, a); }; });
const FORM = { payments: { bank: '10', branch: '600', account: '234567' }, students: { g: '1' } }, LIST = { payments: '#pbody table', students: '#sl' };
const add = async (screen, n) => { await p.fill('#sf [data-s=name]', n); if (screen === 'payments') await p.fill('#sf [data-s=id]', n.startsWith('ראשון') ? '580000008' : '000000018'); for (const [k, v] of Object.entries(FORM[screen])) await (k === 'g' ? p.selectOption('#sf [data-s=g]', v) : p.fill(`#sf [data-s=${k}]`, v));
  await p.click('#sf [type=submit]'); await p.waitForFunction(([s, n]) => { const e = document.querySelector(s); return e && e.textContent.includes(n); }, [LIST[screen], n]); };
const start = async () => { await p.fill('#ep', PASS); await p.fill('#ep2', PASS); await hold(); await p.click('#es'); await p.waitForFunction(() => window.asked === 1); };

for (const screen of ['payments', 'students']) test(screen + ': a change in the middle of the encryption is not marked as saved', async () => {
  await S.show(p, screen); await p.waitForSelector('#sf'); assert.equal(await warns(), false); await add(screen, 'ראשון לדוגמה'); assert.equal(await warns(), true);
  /* nothing changed meanwhile: it warns until the file is there, and not after */
  await start(); assert.equal(await warns(), true); let [d] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => window.go())]); await d.path();
  await p.waitForFunction(() => /הקובץ ירד/.test(document.querySelector('#em').textContent)); assert.equal(await warns(), false);
  /* somebody was added while the file was being made */
  await start(); await add(screen, 'שני לדוגמה'); [d] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => window.go())]); await d.path(); await p.waitForTimeout(300);
  assert.equal(await warns(), true, 'the second one is in no file'); assert.match(await p.textContent('#toast'), /שינויים בזמן ההצפנה.*לשמור שוב/);
  await start(); [d] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => window.go())]); await d.path(); await p.waitForFunction(() => /הקובץ ירד/.test(document.querySelector('#em').textContent)); assert.equal(await warns(), false);
});
test('payments that come from another screen in the middle of the encryption are not marked as saved either', async () => {
  const more = n => p.evaluate(n => MosditPayments.add([{ id: 'r' + n, name: 'ראשון לדוגמה', kind: 'supplier', amount: 100, ref: '' }]), n);
  await S.show(p, 'payments'); await p.waitForSelector('#sf'); assert.equal(await more(1), 1); assert.equal(await warns(), true);
  await start(); assert.equal(await more(2), 1); const [d] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => window.go())]); await d.path(); await p.waitForFunction(() => /הקובץ ירד/.test(document.querySelector('#em').textContent));
  assert.equal(await warns(), true, 'the second payment is in no file');
});
test('nothing went wrong in the browser', () => S.clean());
