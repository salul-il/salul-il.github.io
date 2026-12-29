/* The notice about a change in the timetable (M-054, part 7): what was handed over is recorded, and a later change is found also
   inside the same version, with roles and activities outside the lessons. Invented names only. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, c, p;
before(async () => { S = await H.open(); c = await S.context({ viewport: { width: 320, height: 720 }, at: new Date('2026-12-24T10:00:00+02:00') }); p = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server) }));
  await p.evaluate(async () => { const T = MosditTimetable, v = { id: 'v1', from: '2026-09-01', to: '2027-06-30', hours: [8, 8, 8, 8, 8, 0], classes: [{ id: 'c1', name: 'א1' }, { id: 'c2', name: 'ב1' }], staff: [], slots: {}, acts: [] };
    const a = T.addStaff(v, 'דוגמה א'), b = T.addStaff(v, 'דוגמה ב'); a.id = 'a'; b.id = 'b'; v.slots['a|0|1'] = { t: 'front', c: 'c1', b: 'חשבון' }; v.slots['b|1|2'] = { t: 'front', c: 'c2', b: 'עברית' };
    await LocalFiles.setNote(await Backend.uid(), 'timetable', { v: 1, cur: 'v1', versions: [v] }); });
  await S.show(p, 'timetable'); });
after(async () => { if (S) { await S.stop(); S.clean(); } });
const tab = k => p.click(`[data-tt=${k}]`), msgs = () => p.locator('.msgt').allInnerTexts(), note = () => p.evaluate(async () => LocalFiles.getNote(await Backend.uid(), 'timetable'));
const main = async () => (await p.locator('#tb0').innerText()).replace(/\s+/g, ' ');

test('before anything is recorded everyone gets the whole timetable, and all are marked together after a question', async () => {
  await tab('msg'); assert.equal((await msgs()).length, 2); assert.match(await main(), /לא רשום שנמסרה הודעה/);
  await p.click('#ma'); assert.equal((await msgs()).length, 2, 'it asks first'); await p.getByRole('button', { name: 'כולן נמסרו' }).click();
  await p.waitForSelector('#tb0 .empty'); assert.match(await main(), /אין שינויים מאז ההודעות שנמסרו/); assert.equal(await p.inputValue('#mp'), 'told');
  assert.deepEqual(Object.keys((await note()).versions[0].told), ['a', 'b']);
});

test('a change inside the same version: hours, a role and an activity, only for the one it touches', async () => {
  await tab('place'); await p.selectOption('#pw', 'a'); await p.selectOption('#pc', 'c2'); await p.fill('#ps', 'חשבון'); await p.click('[data-d="0"][data-h="1"]');
  await p.waitForSelector('#pm'); await tab('staff'); await p.selectOption('#sw', 'a'); await p.selectOption('#rs', 'subject'); await p.click('#ra'); await p.fill('[data-r="0"][data-k=hours]', '2'); await p.keyboard.press('Tab');
  await tab('setup'); await p.fill('#an', 'מסיבה'); await p.fill('#ad', '2027-01-05'); await p.fill('#ah', '3'); await p.selectOption('#aw', 'a'); await p.click('#aa');
  await tab('place'); await p.click('#pm');
  assert.deepEqual(await msgs(), [['שלום דוגמה א,', 'יש שינוי במערכת השעות שלך:', 'יום ראשון, שעה 1: ב1, חשבון (במקום א1, חשבון)', 'תפקידים:', 'נוסף: רכז מקצוע, 2 שעות', 'פעילות מחוץ לשעות הלימודים:', 'נוסף: 05/01/2027: מסיבה, 3 שעות'].join('\n')]);
  assert.match(await main(), /נמסר לאחרונה ב-24\/12\/2026/); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.click('[data-md="0"]'); await p.waitForSelector('#tb0 .empty');
  /* and taking it back is a change too */
  await tab('setup'); await p.click('[data-ax="0"]'); await p.locator('.ask .danger').click(); await tab('msg');
  assert.deepEqual(await msgs(), [['שלום דוגמה א,', 'יש שינוי בפעילות שלך מחוץ לשעות הלימודים:', 'פעילות מחוץ לשעות הלימודים:', 'בוטל: 05/01/2027: מסיבה, 3 שעות'].join('\n')]);
});

test('after a reload the records are there, a new version is compared with them, and gives its date', async () => {
  await p.reload(); await S.loaded(p); await S.show(p, 'timetable'); await tab('msg'); assert.equal((await msgs()).length, 1); await p.click('[data-md="0"]'); await p.waitForSelector('#tb0 .empty');
  await tab('setup'); await p.fill('#vn', '2027-02-01'); await p.click('#va'); await tab('msg'); assert.match(await main(), /אין שינויים מאז/);
  await tab('place'); await p.selectOption('#pw', 'b'); await p.selectOption('#pt', 'stay'); await p.click('[data-d="2"][data-h="3"]'); await tab('msg');
  assert.deepEqual(await msgs(), ['שלום דוגמה ב,\nהחל מ-01/02/2027 יש שינוי במערכת השעות שלך:\nיום שלישי, שעה 3: נוסף שהייה']);
  const v = (await note()).versions; assert.ok(v[0].told && !v[1].told);
});

test('a new school year starts without records, past activities are not cancelled, and a broken record is refused', async () => {
  const r = await p.evaluate(() => { const T = MosditTimetable, v = { id: 'v', from: '2025-09-01', to: '2026-06-30', hours: [8, 8, 8, 8, 8, 0], classes: [], slots: {}, staff: [], acts: [{ name: 'מסיבה', date: '2026-03-01', hours: '2', who: '' }] };
    const a = T.addStaff(v, 'דוגמה'); v.told = { [a.id]: { on: '2025-09-02', ...T.told(v, a) }, zz: { on: '2025-09-02' }, __proto__: {} }; const D = { v: 1, cur: 'v', versions: [v] }; T.nextYear(D, 2027);
    const n = D.versions[1], bad = JSON.parse(JSON.stringify(D)); bad.versions[0].told[a.id].h = { '9|1': 'x', '0|1': 'y'.repeat(900) }; bad.versions[0].told[a.id].r = 'x'; const C = T.clean(bad).versions[0].told;
    const day = JSON.parse(JSON.stringify(D)); day.versions[0].told[a.id].on = '<b>';
    return { told: 'told' in n, msg: T.notice(T.lastTold(D.versions, n, a.id), n, a), keys: Object.keys(C).length, h: C[a.id].h['0|1'].length, nine: '9|1' in C[a.id].h, r: C[a.id].r, day: Object.keys(T.clean(day).versions[0].told).length }; });
  assert.deepEqual(r, { told: false, msg: '', keys: 1, h: 200, nine: false, r: [], day: 0 });
});
