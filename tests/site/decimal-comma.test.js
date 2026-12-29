/* A part, a percent and a sum that are read as a number wherever they are counted, and as nothing when they are typed with a decimal comma (comma.test.js).
   All the data is invented */
'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), H = require('./harness.js');
let S, C, p;
before(async () => { S = await H.open(); C = await S.context(); p = await S.signIn(C, await S.server.addUser({ modules: await H.modules(S.server) })); });
after(async () => { if (S) await S.stop(); });

test('the allowance of a matriculation exam: a part of the units, and a part of the teaching', async () => {
  const row = more => ({ subj: 'מתמטיקה', total: '5', taught: '', pupils: '', share: '', hours: '', pct: '', ...more });
  await p.evaluate(async b => LocalFiles.setNote(await Backend.uid(), 'timetable', { v: 1, cur: 'one', versions: [{ id: 'one', from: '2026-09-01', to: '2027-06-30', hours: [8, 8, 8, 8, 8, 0], classes: [], acts: [], slots: {},
    staff: [{ id: 's1', name: 'מורה לדוגמה', table: '-1', base: '36', others: '', roles: [], bagrut: b }] }] }), [row(), row({ taught: '2.5' }), row({ share: '50%' }), row({ share: '33.3' }), row({ taught: '0' }), row({ taught: '2,5' }), row({ share: '33,3' })]);
  await S.show(p, 'timetable'); await p.click('[data-tt=staff]'); await S.settle(p);
  /* 5 units: 3.5 hours and 2 percent, by the table of the circular */
  assert.deepEqual(await p.evaluate(() => [0, 1, 2, 3, 4, 5, 6].map(i => ['bh', 'bp'].map(k => document.querySelector(`[data-${k}="${i}"]`).textContent))), [['3.5', '2%'], ['1.75', '1%'], ['1.75', '1%'], ['1.17', '0.67%'], ['0', '0%'], ['0', '0%'], ['0', '0%']]);
  assert.deepEqual(await p.locator('#main .vmsg').allInnerTexts(), ['2.5', '33.3'].map(x => 'לא נקלט. אגורות מקלידים עם נקודה: ' + x));
});

test('the file of the first grade conversion does not send 33,3 as 333', async () => {
  await S.show(p, 'ofek');
  const r = await p.evaluate(() => { const L = MosditOfek.convRows([['מספר זהות', 'אחוז המשרה ביסודי בחודש ההמרה'], ['123456782', '33,3'], ['123456782', '33.3'], ['123456782', '1,234']], { findCol: (r, n) => r.findIndex(c => n.includes(c)) }).rows;
    return L.map(x => [x[20], MosditOfek.convCheck(x, v => parseFloat(MosditExport.typed(v))).filter(e => /ביסודי בחודש ההמרה: לא מספר/.test(e)).length]); });
  assert.deepEqual(r, [['33,3', 1], ['33.3', 0], ['1234', 0]]);
});

test('the expected sum of a pension fund of teachers is between the two deductions', async () => {
  await p.evaluate(async () => LocalFiles.setNote(await Backend.uid(), 'fundtrack', { funds: [['f1', 'teach'], ['f2', 'state']].map(([id, rate]) => ({ id, name: 'קופה ' + id, kind: 'pension', rate, rate2: '', inst: '', amuta: '580000008', from: '2026-01', to: '' })), rows: { 'f1|2026-11': { rep: 221000, base: 1000000 }, 'f2|2026-11': { rep: 221000, base: 1000000 } }, pay: {} }));
  await S.show(p, 'funds'); await S.settle(p); await p.selectOption('#fm', '2026-11');
  const card = async (id, rep) => { await p.click(`[data-o=${id}]`); if (rep) { await p.fill('#fe [data-r=rep]', rep); await p.click('#fe button[type=submit]'); await p.click(`[data-o=${id}]`); } return p.innerText('#fc'); };
  /* 6 or 7, 7.5 and 8.33 percent of 10,000 */
  let t = await card('f1'); assert.match(t, /21\.83% עד 22\.83%/); assert.match(t, /2,183\.00.* עד .*2,283\.00/); assert.doesNotMatch(t, /דווח .*(פחות|יותר)\./, '2,210 is between them');
  assert.match(await card('f1', '2283.50'), /דווח .*0\.50.* יותר\./); assert.match(await card('f1', '2180'), /דווח .*3\.00.* פחות\./);
  t = await card('f2'); assert.doesNotMatch(t, /% עד /); assert.match(t, /22\.83%/); assert.match(t, /דווח .*73\.00.* פחות\./);
});
