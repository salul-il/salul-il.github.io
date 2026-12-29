/* The preparation for an audit, when the browser does not answer once or has no room left: nothing that was kept is
   written over, and the screen says that the change was not saved. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');

let S, p;
const KEPT = { cur: 'x1', list: [{ id: 'x1', name: 'בעלות לדוגמה', no: '580000001', type: 'old', kind: 'amuta', docs: {} }] };
const get = () => p.evaluate(async () => LocalFiles.getNote(await Backend.uid(), 'strength-audit')), set = (k, v) => p.evaluate(([k, v]) => { window[k] = v; }, [k, v]);
const text = async () => (await p.locator('#main').innerText()).replace(/\s+/g, ' '), open = async () => { await p.reload(); await p.waitForSelector('#main h1'); };
const begin = async name => { await p.fill('#aun', name); await p.click('#aunew button[type=submit]'); await p.waitForSelector('[data-na]'); await p.waitForTimeout(300); };

before(async () => {
  S = await H.open(); const c = await S.context();
  /* bad_: a note cannot be read. full_: there is no room for a write */
  await c.addInitScript(() => { const P = IDBObjectStore.prototype, get = P.get, put = P.put; try { if (sessionStorage.bad_) window.bad_ = true; } catch (e) { /* the empty page before the first one */ }
    P.get = function (k) { if (window.bad_ && String(k).startsWith('note:')) throw new DOMException('no answer', 'UnknownError'); return get.call(this, k); };
    P.put = function (o, k) { if (window.full_ && o && o.id) { this.transaction.abort(); throw new DOMException('no room', 'QuotaExceededError'); } return put.call(this, o, k); }; });
  p = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server) }));
});
after(async () => { if (S) await S.stop(); });

test('what is kept could not be read: the screen says so, a new start does not replace it, and a refresh shows it', async () => {
  await p.evaluate(async d => LocalFiles.setNote(await Backend.uid(), 'strength-audit', d), KEPT); await p.evaluate(() => { sessionStorage.bad_ = 1; });
  await open(); await S.show(p, 'audit'); assert.match(await text(), /בביקור הזה שום דבר לא נשמר בדפדפן[\s\S]*מה שנשמר קודם לא נמחק[\s\S]*לרענן את הדף/);
  /* the browser answers again, and the user goes on without a refresh */
  await p.evaluate(() => { delete sessionStorage.bad_; window.bad_ = false; }); await begin('אחרת'); await p.locator('[data-na]').first().click(); await p.waitForTimeout(300); assert.deepEqual(await get(), KEPT);
  await S.show(p, 'loan'); await S.show(p, 'audit'); assert.match(await text(), /בביקור הזה שום דבר לא נשמר/); assert.deepEqual(await get(), KEPT);
  await open(); await S.show(p, 'audit'); assert.match(await p.locator('#main').textContent(), /בעלות לדוגמה/); assert.doesNotMatch(await text(), /שום דבר לא נשמר/);
});

test('no room left: what was kept stays whole, the screen says that it was not saved, and the next change saves everything', async () => {
  const toast = () => p.locator('#toast').innerText(), box = i => p.locator('[data-na]').nth(i);
  await set('full_', true); await box(0).click(); await p.waitForFunction(() => /השמירה בדפדפן נכשלה/.test(document.querySelector('#toast').textContent)); assert.match(await toast(), /השינוי האחרון לא נשמר/); assert.deepEqual(await get(), KEPT);
  await set('full_', false); await box(1).click(); await p.waitForTimeout(300); const now = await get(); assert.equal(now.list[0].name, 'בעלות לדוגמה'); assert.equal(Object.values(now.list[0].docs).filter(d => d.na).length, 2);
  await open(); await S.show(p, 'audit'); assert.equal(await p.locator('[data-na]:checked').count(), 2); S.clean();
});
