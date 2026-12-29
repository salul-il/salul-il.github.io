/* The allowance of questionnaires and subjects outside the general table (circular to owners 2024-25/10). Expected values were copied by hand from the circular. */
'use strict';
const { test } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const load = f => { const window = {}; new Function('window', fs.readFileSync(path.join(path.resolve(process.env.SITE || path.join(__dirname, '../..')), 'assets', f), 'utf8'))(window); return window; };
const S = load('staffrules.js').MosditStaff, r = b => { const x = S.bagrut({ total: '', taught: '', pupils: 0, share: '', hours: 0, ...b }); return [x.hours, x.pct].map(v => Math.round(v * 1e4) / 1e4); };
const of = (n, more) => { const e = S.BEXAMS.find(x => x[0].includes(n)); return r({ total: e[1], hours: +e[2] || 0, pct: e[3], ...more }); };
test('every questionnaire gives the hours and the percent of the circular', () => {
  for (const [n, h, p] of [['35173', .5, 2], ['35371', .5, 2], ['35372', 1, 2], ['35471', 2, 4], ['35472', 1, 2], ['35571', 2.25, 4], ['35572', 1.25, 2], ['שאלון A', .5, 2], ['שאלון B', .5, 2], ['שאלון C', 1, 2], ['שאלון D', 1, 2], ['שאלון E', 1, 2],
    ['שאלון F', 1.25, 2], ['שאלון G', 1.25, 2], ['בעל פה', 0, 2], ['לשון', 2, 4], ['כימיה', 3.5, 4], ['אזרחות', .4, 0], ['ביוחקר', 1.5, 0], ['גיאוטופ', 1, 0]]) assert.deepEqual(of(n), [h, p], n);
});
test('a small group and the part of one year: also from the percent of the questionnaire', () => {
  assert.deepEqual(of('35471', { pupils: 8 }), [1, 2]); assert.deepEqual(of('35471', { pupils: 5 }), [.5, 1]); assert.deepEqual(of('כימיה', { share: 70 }), [2.45, 2.8]); assert.deepEqual(of('כימיה', { share: 30 }), [1.05, 1.2]);
});
test('a row that was saved before, without a percent, gives the same result', () => {
  assert.deepEqual(r({ total: 5 }), [3.5, 2]); assert.deepEqual(r({ hours: 1.25 }), [1.25, 2]); assert.deepEqual(r({}), [0, 0]); assert.deepEqual(r({ total: 5, pct: '' }), [3.5, 2]);
});
test('on the screen: a questionnaire is chosen from the list, and is kept with its percent', async () => {
  const H = require('./harness.js'), site = await H.open(), C = await site.context();
  try {
    const p = await site.signIn(C, await site.server.addUser({ modules: await H.modules(site.server) }));
    await p.evaluate(async () => LocalFiles.setNote(await Backend.uid(), 'timetable', { v: 1, cur: 'one', versions: [{ id: 'one', from: '2026-09-01', to: '2027-06-30', hours: [8, 8, 8, 8, 8, 0], classes: [], acts: [], slots: {},
      staff: [{ id: 's1', name: 'מורה לדוגמה', table: '-1', base: '36', others: '', roles: [], bagrut: [{ subj: 'היסטוריה', total: '2', taught: '', pupils: '', share: '', hours: '' }] }] }] }));
    await site.show(p, 'timetable'); await p.click('[data-tt=staff]'); await site.settle(p);
    const row = async i => [await p.textContent(`[data-bh="${i}"]`), await p.textContent(`[data-bp="${i}"]`)];
    assert.deepEqual(await row(0), ['1.5', '2%'], 'the row that was saved before');
    await p.selectOption('#bs', { label: 'מתמטיקה 4 יח״ל, שאלון 35471' }); await p.click('#ba'); await site.settle(p); assert.deepEqual(await row(1), ['2', '4%']);
    await p.selectOption('#bs', { label: 'אנגלית, בחינה בעל פה' }); await p.click('#ba'); await site.settle(p); assert.deepEqual(await row(2), ['0', '2%']);
    await p.reload(); await p.waitForSelector('[data-tt=staff]'); await p.click('[data-tt=staff]'); await p.waitForSelector('[data-bh="2"]');
    assert.deepEqual([await row(0), await row(1), await row(2)], [['1.5', '2%'], ['2', '4%'], ['0', '2%']], 'after a reload');
  } finally { await C.close(); await site.stop(); }
});
