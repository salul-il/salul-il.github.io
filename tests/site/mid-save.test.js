/* Closing the page before the last change is kept (M-220). The two lists that are kept only in an encrypted file: what is changed while the
   file is being made is not in it, so the page still warns, and the screen says so. The screens that save in the browser a moment after
   the typing: it warns until the change is written. All the data is invented. */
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
/* the screens that save in this browser a moment after the typing. what: the change, on the screen */
const add1 = (f, b) => async () => { for (const [s, v] of Object.entries(f)) await p.fill(s, v); await p.click(b); };
const LATER = { orgbudget: ['orgbudget', add1({ '#oi': 'NEW', '#oy': 'תשפ״ט' }, '#on button')], parents: ['parents', add1({ '#pi': 'NEW', '#py': 'תשפ״ט' }, '#pn button[type=submit]')], cash: ['cash', add1({ '#can': 'NEW' }, '#ca button[type=submit]'), '[data-ct=bank]'],
  funds: ['fundtrack', add1({ '#lname': 'NEW' }, '#ln [type=submit]'), '[data-ft=list]'], monthly: ['monthly', () => p.fill('#mt', 'NEW')], scenarios: ['scenarios', () => p.fill('[data-s=name]', 'NEW')] };
/* the 300 milliseconds (900 for the staff) do not pass by themselves, so nothing depends on how fast the computer is */
const still = () => p.evaluate(() => { MosditPayments.reset(); /* the test above leaves a payment that is in no file */ if (window.real_) return; window.real_ = setTimeout; window.setTimeout = (f, n, ...a) => window.real_(f, n === 300 || n === 900 ? 1e8 : n, ...a); });
const inNote = n => p.evaluate(async n => JSON.stringify(await LocalFiles.getNote(await Backend.uid(), n) || '').includes('NEW'), n);
for (const [screen, [note, change, tab]] of Object.entries(LATER)) test(screen + ': closing right after a change warns, and the change is kept', async () => {
  await still(); await S.show(p, screen); if (tab) await p.click(tab); assert.equal(await inNote(note), false); await change(); assert.equal(await inNote(note), false, 'not written yet');
  assert.equal(await warns(), true); const end = Date.now() + 10000; while (await warns() && Date.now() < end) await p.waitForTimeout(50); assert.equal(await inNote(note), true); assert.equal(await warns(), false);
});
test('a save that failed does not go on warning, and the screen says that it was not kept', async () => {
  await still(); await S.show(p, 'monthly'); await p.evaluate(() => { const L = LocalFiles, was = L.setNote; L.setNote = async () => { throw new Error('full'); }; window.back_ = () => { L.setNote = was; }; });
  await p.fill('#mt', 'FAILED'); await warns(); await p.waitForFunction(() => /השינוי האחרון לא נשמר/.test(document.querySelector('#toast').textContent)); assert.equal(await warns(), false); await p.evaluate(() => window.back_());
});
test('deleting is not followed by a save that was still waiting, and what waits is written only while its screen owns the data', async () => {
  const r = await p.evaluate(async () => { const L = LocalFiles, u = await Backend.uid(), has = async n => await L.getNote(u, n) !== null, said = [], say = t => said.push(t), out = {}, later = (n, live = () => true) => L.later(u, n, ['WAITING'], live, say);
    const settle = async () => { L.flush(); const e = () => { const x = new Event('beforeunload', { cancelable: true }); dispatchEvent(x); return x.defaultPrevented; }; while (e()) await new Promise(r => window.real_(r, 20)); };
    later('one'); await L.delNote(u, 'one'); await settle(); out.note = await has('one');
    later('two', () => false); await settle(); out.gone = await has('two');
    later('three'); await L.delAll(u); await settle(); out.all = (await L.list(u)).length; out.said = said; return out; });
  assert.deepEqual(r, { note: false, gone: false, all: 0, said: [] });
});
/* the page goes to the background, as when moving to another app on a phone */
const hide = () => p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; });
/* the staff: sealed with a password, so what is kept is read through it */
test('the staff: a page that goes to the background saves what was typed at once, sealed', async () => {
  const note = () => p.evaluate(async w => { const u = await Backend.uid(), t = await LocalFiles.getNote(u, 'people'); return t ? { open: /"(NEW|LAST)/.test(JSON.stringify(t)), data: JSON.stringify(await MosditPayments.unseal(t, w, 'mosdit-people')) } : { data: '' }; }, PASS);
  const has = async t => { const end = Date.now() + 20000; for (;;) { const r = await note(); if (r.data.includes(t) || Date.now() > end) { assert.ok(!r.open, 'nothing readable'); return r.data.includes(t); } await p.waitForTimeout(50); } };
  const done = async () => { const end = Date.now() + 20000; while (await warns() && Date.now() < end) await p.waitForTimeout(50); };
  await still(); await S.show(p, 'people'); await p.fill('#g1', PASS); await p.fill('#g2', PASS); await p.click('#pg [type=submit]'); await p.fill('#pn', 'NEW'); await p.click('#pa');
  assert.ok(!(await note()).data.includes('NEW'), 'not written yet'); await hide(); assert.equal(await has('NEW'), true);
  /* a change while the first one is still being encrypted */
  await done(); await p.fill('#main [data-k=city]', 'NEWER'); await hold(); await hide(); await p.waitForFunction(() => window.asked === 1); await p.fill('#main [data-k=city]', 'LAST'); await hide(); await p.evaluate(() => window.go()); assert.equal(await has('LAST'), true); await done(); assert.equal(await warns(), false);
});
test('a page that goes to the background saves at once, and so does signing out', async () => {
  const has = async t => { const end = Date.now() + 10000; for (;;) { const r = await p.evaluate(async t => JSON.stringify(await LocalFiles.getNote(window.me_, 'monthly')).includes(t), t); if (r || Date.now() > end) return r; await p.waitForTimeout(50); } };
  await still(); await p.evaluate(async () => { window.me_ = await Backend.uid(); }); await S.show(p, 'monthly'); await p.fill('#mt', 'HIDDEN');
  await hide(); assert.equal(await has('HIDDEN'), true);
  await p.fill('#mt', 'LEAVING'); await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#v-login:not([hidden])'); assert.equal(await has('LEAVING'), true);
});
test('nothing went wrong in the browser', () => S.clean());
