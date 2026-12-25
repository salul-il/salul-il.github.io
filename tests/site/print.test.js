/* What reaches the paper: no empty page, no name that is on the screen and missing in print, and nothing cut. In the sample institution. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, all, C, p;
const PDF = { skip: H.BROWSER !== 'chromium' && 'no PDF in this browser' };
before(async () => {
  S = await H.open(); all = await H.modules(S.server); C = await S.context(); await C.clock.setFixedTime(new Date('2026-12-28T10:00:00+02:00'));
  p = await S.signIn(C, await S.server.addUser({ modules: all, max_institutions: 1, institutions: [], license_until: '2099-01-01' }));
  await p.goto(S.HOME + '?demo=1#dashboard'); await p.waitForSelector('.demobar'); await p.waitForSelector('#main h1');
  await S.show(p, 'institution'); await p.click('[data-body="i:900001"]'); await p.waitForSelector('.ipan');
});
after(async () => { if (S) await S.stop(); });
const tab = async n => { await p.locator('#main .btabs button', { hasText: n }).first().click(); await S.settle(p); };
/* runs a check as the page looks on paper */
const paper = async (fn, arg) => { await p.evaluate(() => dispatchEvent(new Event('beforeprint'))); await p.emulateMedia({ media: 'print' });
  try { return await p.evaluate(fn, arg); } finally { await p.emulateMedia({ media: null }); await p.evaluate(() => dispatchEvent(new Event('afterprint'))); } };
const sheets = async () => { const s = (await p.pdf({ format: 'A4', preferCSSPageSize: true })).toString('latin1'), box = [...s.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/g)].map(m => +m[1] > +m[2]); return { n: (s.match(/\/Type\s*\/Page\b/g) || []).length, side: box.every(Boolean) }; };

test('a page on its side comes without an empty page before it or after it', PDF, async () => {
  await S.show(p, 'timetable'); await tab('תצוגות');
  await p.selectOption('#wk', 'class'); await S.settle(p); assert.deepEqual(await sheets(), { n: 1, side: true });
  await p.selectOption('#wk', 'all'); await S.settle(p); assert.deepEqual(await sheets(), { n: 3, side: true });
  /* a very wide table turns the whole print */
  await S.show(p, 'vat'); await p.evaluate(() => { const d = document.createElement('div'); d.className = 'scroll'; d.innerHTML = '<table><tr>' + '<td>עמודה-ארוכה</td>'.repeat(16) + '</tr></table>'; document.querySelector('#main').append(d); });
  assert.equal((await sheets()).side, true);
});

test('the name in a row is printed also when it is a button', async () => {
  for (const id of await H.topics(p)) {
    await S.show(p, id);
    await p.evaluate(() => { window.rows_ = [...document.querySelectorAll('#main tbody tr')].map(r => r.cells[0]).filter(c => c && c.checkVisibility() && !c.closest('.noprint') && c.innerText.trim()); });
    const gone = await paper(() => window.rows_.filter(c => c.isConnected && !c.closest('.noprint') && !c.innerText.trim()).map(c => c.textContent.trim().slice(0, 30)));
    assert.deepEqual(gone, [], id);
  }
});

test('the balance from the bank is printed with the section of each account', async () => {
  await S.show(p, 'banktrial'); await p.evaluate(() => document.querySelectorAll('#main details').forEach(d => { d.open = true; }));
  const r = await paper(() => [...document.querySelectorAll('#main [id^=bt-k]')].filter(b => b.closest('td').getClientRects().length).map(b => [b.innerText.trim(), getComputedStyle(b).borderTopWidth]));
  assert.ok(r.length > 5); assert.ok(r.every(([t, w]) => t && w === '0px'), JSON.stringify(r)); assert.ok(r.some(([t]) => t === 'אחזקה'));
});

test('a total is printed once at the end, a yellow row stays yellow, and a long supplier is not cut', async () => {
  await S.show(p, 'scenarios'); assert.deepEqual(await paper(() => [...document.querySelectorAll('#main tr.ch td')].map(e => getComputedStyle(e).printColorAdjust || getComputedStyle(e).webkitPrintColorAdjust).filter(x => x !== 'exact')), []);
  assert.ok(await p.locator('#main tr.ch').count());
  await S.show(p, 'orgbudget'); assert.deepEqual(await paper(() => [...new Set([...document.querySelectorAll('#main tfoot')].map(e => getComputedStyle(e).display))]), ['table-row-group']);
  if (await p.evaluate(() => CSS.supports('field-sizing', 'content'))) assert.deepEqual(await paper(() => [...document.querySelectorAll('#main td input:not([type])')].filter(e => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1).map(e => e.value)), []);
  assert.ok(await paper(() => [...document.querySelectorAll('#main .scroll')].every(e => e.scrollWidth <= e.clientWidth + 1)));
});

test('the line across the page is whole, also with a long address, so its number can be read', async () => {
  const c = await S.context({ viewport: { width: 703, height: 1000 } })/* the address of the invented user has 54 letters */, q = await S.signIn(c, await S.server.addUser({ modules: all }));
  await S.show(q, 'vat'); await q.emulateMedia({ media: 'print' });
  const r = await q.evaluate(async () => { let out; window.print = () => { dispatchEvent(new Event('beforeprint')); out = [...document.querySelectorAll('#pmark span')].map(e => { const b = e.getBoundingClientRect(); return [e.textContent, Math.round(b.left), Math.round(b.right)]; }); }; await MosditExport.print('בדיקה', 1); return out; });
  assert.equal(r.length, 3); for (const [t, a, b] of r) { assert.match(t, /הדפסה מספר/); assert.ok(a >= 0 && b <= 703, t + ' ' + a + ' ' + b); }
  await c.close(); S.clean();
});
