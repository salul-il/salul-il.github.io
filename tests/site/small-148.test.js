/* Small things that a person sees every day: the side of a minus, one hour in words, the order of payments of one day, and the first tab of the tasks. Invented data. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');

let S, p;
const user = async () => S.signIn(await S.context({ viewport: { width: 390, height: 844 } }), await S.server.addUser({ modules: await H.modules(S.server), license_until: '2099-01-01' }));
before(async () => { S = await H.open(); p = await user(); });
after(async () => { if (S) { const bad = S.problems; await S.stop(); assert.deepEqual([...new Set(bad)], []); } });

test('a sum below zero: the minus is left of the ₪ in every place, and a zero has none', async () => {
  await S.show(p, 'vat'); await p.click('[data-m=add]'); await p.fill('#va', '-1234.5');
  await p.waitForFunction(() => /1,456\.71/.test(document.querySelector('#vd').textContent));
  const cell = await p.$$eval('#vd dd', l => l.map(e => e.textContent)); assert.deepEqual(cell, ['\u200e-₪1,234.50', '\u200e-₪222.21', '\u200e-₪1,456.71']);
  /* where the browser really draws each sign: alone, in a Hebrew sentence, and in a cell that goes from left to right */
  const x = await p.evaluate(sum => ['<p>%</p>', '<p>נשארו % בתקציב</p>', '<p dir="ltr">%</p>'].map(h => {
    const d = document.createElement('div'); d.innerHTML = h.replace('%', sum); document.querySelector('#main').append(d);
    const t = d.firstChild.firstChild, at = c => { const r = document.createRange(), i = t.data.indexOf(c); r.setStart(t, i); r.setEnd(t, i + 1); return r.getBoundingClientRect().left; };
    const out = [at('-'), at('₪'), at('1'), at('4')]; d.remove(); return out; }), cell[0]);
  for (const [minus, sign, first, last] of x) assert.ok(minus < sign && sign < first && first < last, JSON.stringify(x));
  await p.fill('#va', '-0.001'); await p.waitForFunction(() => /0\.00/.test(document.querySelector('#vd').textContent) && !/1,234/.test(document.querySelector('#vd').textContent));
  assert.doesNotMatch(await p.textContent('#vd'), /-/);
});

test('payments of one day keep the order in which they were written, in every browser', async () => {
  await p.evaluate(async () => { const pay = (id, date, ag) => ({ id, kid: 'k', date, ag, how: 'מזומן', c: '' });
    await LocalFiles.setNote(await Backend.uid(), 'parents', [{ id: 's', name: 'דוגמה', year: 'תשפ״ז', kids: [{ id: 'k', name: 'דוגמה אחת', cls: 'א', parent: '' }], over: {}, charges: [{ id: 'c', name: 'חיוב', type: 'אחר', ag: 90000, due: '2026-10-01', n: 1, cls: '' }],
      pays: [pay('1', '2026-11-05', 1000), pay('2', '2026-11-05', 2000), pay('3', '2026-10-05', 3000), pay('4', '2026-11-05', 4000), pay('5', '2026-11-05', 5000)] }]); });
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'parents'); await p.click('[data-qt=pay]'); await p.waitForSelector('[data-x]');
  assert.deepEqual(await p.$$eval('[data-x]', l => l.map(e => e.dataset.x)), ['5', '4', '2', '1', '3'], 'the last one that was written is first');
  await p.click('[data-qt=st]'); await p.click('[data-k]'); await p.waitForSelector('#sk .vlist');
  assert.deepEqual(await p.$$eval('#sk .vlist li', l => l.map(e => +/₪(\d+)/.exec(e.textContent)[1])), [30, 10, 20, 40, 50]);
});

test('one hour of absence is written in words', async () => {
  await p.evaluate(async () => { await new Promise(ok => { const s = document.createElement('script'); s.src = 'assets/demo-data.js'; s.onload = ok; document.head.append(s); }); const u = await Backend.uid(), d = window.MosditDemoData(new Date()).notes, r = d.absence.rows[0]; await LocalFiles.setNote(u, 'timetable', d.timetable);
    await LocalFiles.setNote(u, 'absence', { ...d.absence, rows: [{ ...r, who: 't1', h1: 1, h2: 1 }], covers: {} }); sessionStorage.m = r.from.slice(0, 7); });
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'absence'); await p.getByRole('button', { name: 'סיכום חודשי' }).or(p.getByRole('tab', { name: 'סיכום חודשי' })).click(); await p.waitForSelector('#mm');
  await p.fill('#mm', await p.evaluate(() => sessionStorage.m)); await p.locator('#mm').dispatchEvent('change');
  await p.waitForFunction(() => /נעדרו שעה אחת\. מילאו מקום 0 שעות\./.test(document.querySelector('#main').textContent));
});

test('the tasks open on my own when nothing waits from the mail, and stay where the person went', async () => {
  const q = await user(), on = () => q.$eval('.ttabs [aria-selected=true]', e => e.id);
  await S.show(q, 'dashboard'); assert.equal(await on(), 'wt-0', 'no tasks at all');
  await q.evaluate(() => Backend.put({ kind: 'task', key: 'z1', name: 'משימה לדוגמה', src: 'self', done: false, ts: 1 })); await q.reload(); await q.waitForSelector('.ttabs [aria-selected=true]');
  assert.equal(await on(), 'wt-1'); await q.click('#wt-2'); await S.show(q, 'loan'); await S.show(q, 'dashboard'); assert.equal(await on(), 'wt-2');
  await q.evaluate(() => Backend.put({ kind: 'task', key: 'z2', name: 'משימה מהמייל', src: 'mail', done: false, ts: 1 })); await q.reload(); await q.waitForSelector('.ttabs [aria-selected=true]'); assert.equal(await on(), 'wt-0');
});
