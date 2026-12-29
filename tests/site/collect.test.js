/* Following up on late payments of parents (M-230). All the names and amounts are invented. The clock is 24/12/2026. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, C, p;
const kid = (id, name, cls, parent = '') => ({ id, name, cls, parent });
const KIDS = [kid('a', 'אלמוג דניאל', 'ז1', 'אלמוג רותם'), kid('b', 'ברוש נועה', 'ז1'), kid('c1', 'גפן יעל', 'ז1', 'גפן אורי'), kid('c2', 'גפן עידו', 'ח1', 'גפן אורי'), kid('d', 'דקל שירה', 'ח1'), kid('e', 'הדס טל', 'ח1')];
const pay = (id, k, ag, date = '2026-09-10') => ({ id, kid: k, date, ag, how: 'שיק', c: '' });
/* 100 on 10/9, 10/10, 10/11 and 10/12. a owes all, b paid all, c1 and c2 owe the last one, d gave a cheque for next month, e owes 10 */
const list = calls => ({ id: 's1', name: 'מוסד לדוגמה', year: 'תשפ״ז', kids: KIDS, over: {}, charges: [{ id: 'h', name: 'שכר לימוד', type: 'שכר לימוד', ag: 40000, due: '2026-09-10', n: 4, cls: '' }],
  pays: [pay('1', 'b', 40000), pay('2', 'c1', 30000), pay('3', 'c2', 30000), pay('4', 'd', 30000), pay('5', 'd', 10000, '2027-01-10'), pay('6', 'e', 39000)], ...(calls ? { calls } : {}) });
const call = (id, kids, at, res, by) => ({ id, kids, at, how: 'tel', res, ...(by ? { by } : {}) });
const fam = calls => p.evaluate(s => window.MosditCollect.families(s, '2026-12-24').map(f => [f.kids.map(k => k.id).join(), f.ag, f.since, f.days, f.g]), list(calls));
const note = () => p.waitForTimeout(450).then(() => p.evaluate(async () => (await LocalFiles.getNote(await Backend.uid(), 'parents'))[0]));

before(async () => {
  S = await H.open(); C = await S.context();
  p = await S.signIn(C, await S.server.addUser({ modules: await H.modules(S.server) }));
});
after(async () => { if (S) await S.stop(); });

test('who is late, since when, and brothers and sisters as one family', async () => {
  assert.deepEqual(await fam(), [['a', 40000, '2026-09-10', 105, 'call'], ['c1,c2', 20000, '2026-12-10', 14, 'call'], ['e', 1000, '2026-12-10', 14, 'call']]);
});

test('two parents with the same name written in another way are one family, and other parents are not', async () => {
  const f = await p.evaluate(s => { s.kids = [['1', 'גפן-לוי אורי'], ['2', 'גפן לוי  אורי'], ['3', ''], ['4', ''], ['5', 'אורי'], ['6', 'אורי'], ['7', 'הורה לדוגמה 1'], ['8', 'הורה לדוגמה 2']].map(([id, parent]) => ({ id, name: 'תלמיד ' + id, cls: '', parent })); s.pays = [];
    return window.MosditCollect.families(s, '2026-12-24').map(x => x.kids.map(k => k.id).join()); }, list());
  assert.deepEqual(f.sort(), ['1,2', '3', '4', '5', '6', '7', '8']);
});

test('after a contact: waiting, a promise that did not come yet, and one that has passed', async () => {
  const g = async calls => Object.fromEntries((await fam(calls)).map(f => [f[0], f[4]]));
  assert.deepEqual(await g([call('1', ['a'], '2026-12-11', 'none'), call('2', ['c1'], '2026-12-10', 'none')]), { a: 'wait', 'c1,c2': 'call', e: 'call' }, '13 days wait, 14 do not');
  assert.deepEqual(await g([call('1', ['a'], '2026-10-01', 'pay', '2026-12-24'), call('2', ['c2'], '2026-12-20', 'pay', '2026-12-23')]), { a: 'wait', 'c1,c2': 'broken', e: 'call' }, 'the day itself has not passed');
  assert.deepEqual(await g([call('1', ['a'], '2026-12-20', 'talk'), call('2', ['a'], '2026-12-01', 'pay', '2026-12-05')]), { a: 'wait', 'c1,c2': 'call', e: 'call' }, 'the last contact counts');
});

test('a saved list: only known values come in', async () => {
  const r = await p.evaluate(s => window.MosditParents.load({ kind: 'parents', sets: [s] })[0].calls, list([call('1', ['a', 'zz'], '2026-12-20', 'pay', '2026-12-30'), { ...call('2', ['a'], '2026-12-20', '<b>'), how: 'x', note: 'טקסט' }, call('3', ['zz'], '2026-12-20', 'none'), call('4', ['a'], 'x', 'none'), call('5', ['a'], '2026-12-20', 'pay'), null]));
  assert.deepEqual(r, [call('1', ['a'], '2026-12-20', 'pay', '2026-12-30'), call('2', ['a'], '2026-12-20', 'none')]);
});

test('on the screen: write a contact, letters for all, undo, delete, Excel, and a pupil who is deleted', async () => {
  await p.evaluate(async s => LocalFiles.setNote(await Backend.uid(), 'parents', [s]), list()); await p.reload(); await p.waitForSelector('#main h1');
  await S.show(p, 'parents'); await p.click('[data-qt=fol]'); assert.equal(await p.innerText('.res .big'), '3 משפחות');
  const tr = t => p.locator('#pb tr', { hasText: t });
  assert.match(await tr('גפן אורי').innerText(), /גפן יעל · ז1, גפן עידו · ח1[\s\S]*200\.00[\s\S]*עוד לא פנו/);
  await tr('גפן אורי').locator('[data-cf]').click(); await p.click('#cor [type=submit]'); assert.match(await p.innerText('#coe'), /מה היה/);
  await p.selectOption('#cot', 'pay'); await p.click('#cor [type=submit]'); assert.match(await p.innerText('#coe'), /עד מתי/);
  await p.fill('#cob', '2026-12-31'); await p.click('#cor [type=submit]'); await p.waitForSelector('#cou'); assert.equal(await p.innerText('.res .big'), '2 משפחות');
  let n = await note(); assert.deepEqual(n.calls.map(({ id, ...c }) => c), [{ kids: ['c1', 'c2'], at: '2026-12-24', how: 'tel', res: 'pay', by: '2026-12-31' }]);
  /* letters: only for the pupils who are late, and back to this tab */
  await p.click('#col'); assert.equal(await p.locator('#ltr article').count(), 2); await p.click('#ltb'); await p.waitForSelector('#com');
  await p.click('#com'); await p.waitForSelector('#cou'); assert.equal(await p.innerText('.res .big'), '0 משפחות'); assert.equal((await note()).calls.length, 3);
  await p.click('#cou'); assert.equal(await p.innerText('.res .big'), '2 משפחות'); assert.equal((await note()).calls.length, 1);
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#cox')]); assert.match(d.suggestedFilename(), /מעקב[ _]גבייה/);   /* WebKit on Ubuntu 26.04 writes _ for a space */
  /* only one class */
  await p.selectOption('#coc', 'ח1'); assert.equal(await p.innerText('.res .big'), 'משפחה אחת'); await p.selectOption('#coc', '');
  await p.locator('#pb details summary').click(); await tr('גפן אורי').locator('[data-cf]').click(); await p.click('[data-cx]'); await p.click('.ask button >> nth=0');
  assert.equal(await p.innerText('.res .big'), '3 משפחות'); assert.equal((await note()).calls.length, 0);
  await tr('אלמוג').locator('[data-cf]').click(); await p.selectOption('#cot', 'said'); await p.click('#cor [type=submit]'); await p.waitForSelector('#cou');
  for (const w of [1280, 390, 320]) { await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(150); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'width ' + w);
    if (process.env.SHOTS) await p.locator('#pb').screenshot({ path: `${process.env.SHOTS}/co-${w}.png` }); }
  await p.setViewportSize({ width: 1280, height: 900 }); await p.click('[data-qt=kids]'); await tr('אלמוג דניאל').locator('[data-x]').click(); await p.click('.ask button >> nth=0'); n = await note(); assert.deepEqual(n.calls, []);
});

test('a large school', async () => {
  const ms = await p.evaluate(() => { const kids = Array.from({ length: 1500 }, (_, i) => ({ id: 'k' + i, name: 'תלמיד ' + i, cls: 'ז1', parent: '' })), t = performance.now();
    const f = window.MosditCollect.families({ kids, over: {}, pays: kids.flatMap(k => [1, 2, 3].map(i => ({ id: k.id + i, kid: k.id, date: '2026-09-10', ag: 100 }))), charges: [{ id: 'h', ag: 120000, due: '2026-01-10', n: 12, cls: '' }], calls: kids.map(k => ({ id: k.id, kids: [k.id], at: '2026-12-20', how: 'tel', res: 'none' })) }, '2026-12-24');
    return [performance.now() - t, f.length]; });
  assert.equal(ms[1], 1500); assert.ok(ms[0] < 2000, 'took ' + ms[0]);
});
