/* The weekly hours that were allotted to an institution for a year (assets/timetable.js, allotted): typed, compared with the hours
   that were placed, the same in every version of the year, and shown in the page of the institution. Invented data only. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const own = { amuta: '580000008', amuta_name: 'עמותה לדוגמה' }, INSTS = [{ code: '111111', name: 'מוסד ראשון', ...own }, { code: '222222', name: 'מוסד שני', ...own }];
const version = (id, inst, from, to) => ({ id, from, to, hours: [8, 8, 8, 8, 8, 0], inst, amuta: own.amuta, classes: [{ id: 'c1', name: 'ז1' }], acts: [],
  staff: [{ id: 'a1', name: 'מורה', table: '-1', base: '', others: '', roles: [], bagrut: [] }],
  slots: { 'a1|1|1': { t: 'front', c: 'c1', b: 'חשבון' }, 'a1|1|2': { t: 'front', c: 'c1', b: 'חשבון' }, 'a1|1|3': { t: 'ind', c: '', b: '' }, 'a1|2|1': { t: 'role', c: '', b: '' } } });
let S, c, p;
before(async () => {
  S = await H.open(); c = await S.context();
  p = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: INSTS }));
  await p.evaluate(async V => LocalFiles.setNote(await Backend.uid(), 'timetable', { v: 1, cur: 'v1', versions: V }),
    [version('v1', '111111', '2026-09-01', '2027-01-31'), version('v2', '111111', '2027-02-01', '2027-06-30'), version('v9', '222222', '2026-09-01', '2027-06-30')]);
  await p.reload(); await S.loaded(p); await S.body(p, 'i:111111');
});
after(async () => { if (S) await S.stop(); });
const text = async s => (await p.locator(s).innerText()).replace(/[\s\u200e\u200f]+/g, ' ').trim();
const stds = async () => Object.fromEntries((await p.evaluate(async () => (await LocalFiles.getNote(await Backend.uid(), 'timetable')).versions)).map(v => [v.id, v.std]));
const set = async (s, v) => { await p.fill(s, v); await p.locator(s).dispatchEvent('change'); };
const says = t => p.waitForFunction(x => document.querySelector('#sl0').textContent.includes(x), t);
const page = async () => { await S.show(p, 'institution'); await p.waitForSelector('.ipan'); await p.click('[data-it=hours]'); return text('#ib'); };

test('before anything was typed, the page of the institution says so and sends to the timetable', async () => {
  assert.match(await page(), /הקצאת שעות התקן עוד לא הוקלד/); assert.equal(await p.locator('#ib .note a[href="#timetable"]').count(), 1);
});
test('the difference from the placed hours, by the kinds that were chosen', async () => {
  await S.show(p, 'timetable'); assert.equal(await text('#sl0'), '');
  await set('#sh', '10.5'); await says('הוקצו 10.5, שובצו 4. נותרו לשיבוץ: 6.5.');
  await p.uncheck('[data-sk=role]'); await says('שובצו 3. נותרו לשיבוץ: 7.5.');
  await set('#sh', '3'); await says('שובצו בדיוק השעות שהוקצו.'); await set('#sh', '2'); await says('שובצו מעבר להקצאה: 1.');
  for (const k of ['front', 'ind', 'stay']) await p.uncheck(`[data-sk=${k}]`); assert.equal(await text('#sl0'), 'לא נבחר איזה שעות להשוות.');
  await p.check('[data-sk=front]'); await p.check('[data-sk=ind]'); await says('מעבר להקצאה: 1.');
});
test('kept for every version of the year, and not for another institution', async () => {
  const x = { h: '2', t: ['front', 'ind'] }; assert.deepEqual(await stds(), { v1: x, v2: x, v9: undefined });
  await p.reload(); await S.loaded(p); await S.show(p, 'timetable'); assert.equal(await p.inputValue('#sh'), '2'); assert.equal(await p.isChecked('[data-sk=role]'), false);
  const t = await page(); assert.match(t, /2 שעות שבועיות שהוקצו 3 מהן שובצו 1 שובצו מעבר להקצאה נספרו רק: פרונטלי, פרטני/); assert.doesNotMatch(t, /undefined|NaN/);
  await S.body(p, 'i:222222'); await p.waitForFunction(() => document.querySelector('#main h1').textContent === 'מוסד שני' && document.querySelector('.ipan'));
  assert.match(await text('#ib'), /עוד לא הוקלד/); await S.body(p, 'i:111111');
});
test('a new version of the same year keeps it, and a new year starts without it', async () => {
  const r = await p.evaluate(async () => { const T = MosditTimetable, D = T.clean(await LocalFiles.getNote(await Backend.uid(), 'timetable')); T.nextYear(D, 2028); return D.versions.filter(v => v.draft).map(v => [v.inst, v.std]); });
  assert.deepEqual(r.sort(), [['111111', undefined], ['222222', undefined]].sort());
  await S.show(p, 'timetable'); await p.selectOption('#tv', 'v2'); await p.fill('#vn', '2027-04-01'); await p.click('#va'); await p.waitForFunction(() => document.querySelector('#vf').value === '2027-04-01');
  assert.equal(await p.inputValue('#sh'), '2');
  await p.fill('#vn', '2027-09-01'); await p.click('#va'); await p.waitForFunction(() => document.querySelector('#vf').value === '2027-09-01');
  assert.equal(await p.inputValue('#sh'), ''); await set('#sh', '50'); await says('הוקצו 50'); const s = await stds(); assert.equal(s.v1.h, '2'); assert.equal(s.v2.h, '2');
});
test('emptied: nothing is kept. A broken value in a file is dropped, and an older file is accepted', async () => {
  await set('#sh', ''); assert.equal(await text('#sl0'), '');
  const r = await p.evaluate(() => { const T = MosditTimetable, v = { id: 'v', from: '2026-09-01', to: '2027-06-30', hours: [8, 8, 8, 8, 8, 0], classes: [], staff: [], slots: {}, acts: [] };
    const f = std => T.clean({ v: 1, cur: 'v', versions: [{ ...v, ...(std === undefined ? {} : { std }) }] }).versions[0].std;
    return [f(), f(null), f({ h: '<b>', t: ['front'] }), f({ h: '-4', t: [] }), f({ h: '12.345', t: ['front', '<b>', 7] }), f({ h: 9 })]; });
  assert.deepEqual(r, [undefined, undefined, undefined, undefined, { h: '12.35', t: ['front'] }, { h: '9', t: [] }]);
});
test('the version goes to the shared timetable and back with it', async () => {
  await p.addScriptTag({ url: await p.evaluate(() => document.querySelector('script[data-src*="assets/org-school.js"]').dataset.src) }); // it loads only for somebody who has a shared screen
  const r = await p.evaluate(async () => { const v = MosditTimetable.clean(await LocalFiles.getNote(await Backend.uid(), 'timetable')).versions.find(x => x.id === 'v1'), R = MosditOrgSchool.toRow(v);
    return [R.hidden.std, MosditTimetable.clean({ v: 1, versions: [MosditOrgSchool.toVersion(R)] }).versions[0].std]; });
  assert.deepEqual(r[0], { h: '2', t: ['front', 'ind'] }); assert.deepEqual(r[1], r[0]);
});
test('a closed year is for viewing, the screens fit 320 pixels, and nothing went wrong', async () => {
  await p.evaluate(async () => { const u = await Backend.uid(), D = await LocalFiles.getNote(u, 'timetable'); D.versions.find(v => v.id === 'v1').lock = '2026-01-01'; await LocalFiles.setNote(u, 'timetable', D); });
  await p.reload(); await S.loaded(p); await S.show(p, 'timetable'); await p.selectOption('#tv', 'v1'); assert.ok(await p.isDisabled('#sh')); assert.ok(await p.isDisabled('[data-sk=front]'));
  await p.setViewportSize({ width: 320, height: 800 }); const wide = () => p.evaluate(() => document.documentElement.scrollWidth); assert.ok(await wide() <= 320);
  await page(); assert.ok(await wide() <= 320); S.clean();
});
