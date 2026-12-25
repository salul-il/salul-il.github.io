/* Staff who work by the clock (assets/timetable.js): hours of each day, the total of the week, the personal view, the job, the
   message about a change, the backup file, and days of absence. Invented names only. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');

let S, c, p;
before(async () => {
  S = await H.open(); const user = await S.server.addUser({ modules: await H.modules(S.server) }, { full_name: 'משתמש לדוגמה' });
  c = await S.context(); p = await S.signIn(c, user);
});
after(async () => { if (S) await S.stop(); });
const text = async (s = '#main') => (await p.locator(s).innerText()).replace(/\s+/g, ' ');
const has = async (s, ...L) => { const t = await text(s); for (const x of L) x instanceof RegExp ? assert.match(t, x) : assert.ok(t.includes(x), x + ' is not in: ' + t.slice(0, 1500)); };
const type = async (d, a, b, r) => { for (const [k, v] of [['a', a], ['b', b], ['r', r]]) { await p.fill(`[data-ck="${d}"][data-k=${k}]`, v); await p.locator(`[data-ck="${d}"][data-k=${k}]`).dispatchEvent('change'); } };
const note = () => p.evaluate(async () => LocalFiles.getNote(await Backend.uid(), 'timetable'));

test('hours of each day are typed, copied and summed, and give the scope of the job', async () => {
  await S.show(p, 'timetable'); await p.click('[data-tt=staff]'); await p.fill('#sn', 'דוגמה מינהלה'); await p.click('#sa');
  assert.ok(await p.locator('#ckx').isHidden());
  await type(0, '08:00', '16:00', '30'); await has('[data-ch="0"]', '7.5'); await has('#ckw', 'שעות למשרה מלאה');
  await p.click('#ckc'); await has('#ckt', '37.5');
  await type(5, '08:00', '', ''); await has('#ckw', 'יום שישי'); await has('#ckt', '37.5'); await type(5, '12:00', '08:00', ''); await has('#ckw', 'יום שישי');
  await type(5, '', '', ''); await type(3, '08:00', '13:00', ''); await has('#ckt', '35');
  await p.fill('[data-p=base]', '40'); await p.locator('[data-p=base]').dispatchEvent('change'); await has('#ckw', '87.5%');
});
test('the personal view and the view of all the staff work also before there are classes', async () => {
  await p.click('[data-tt=views]'); await has('#tb0', 'מערכת מוסדית', 'דוגמה מינהלה', '08:00-16:00', '35');
  await p.selectOption('#wk', 'person'); await has('#tb0', 'מערכת אישית: דוגמה מינהלה', /רביעי 08:00-13:00 5/, 'סה״כ בשבוע 35');
  assert.equal(await p.locator('#tb0 .ttg').count(), 0, 'no empty grid of lessons');
  await p.click('[data-tt=plan]'); await has('#tb0', 'עובדים לפי שעון', /דוגמה מינהלה 5 35 87\.5% תקין/);
});
test('lessons and clock hours of one person are never added together', async () => {
  await p.click('[data-tt=setup]'); await p.fill('#cn', 'א1'); await p.click('#ca'); await p.click('[data-tt=place]'); await p.click('[data-d="0"][data-h="1"]');
  await p.click('[data-tt=plan]'); await has('#tb0', 'יש גם שעות לפי שעון', /סה״כ 1 0 0 0 0 1/);
  await p.click('[data-tt=views]'); await p.selectOption('#wk', 'person'); await has('#tb0', 'שעות עבודה לפי שעון', '08:00-13:00', 'א1');
  await p.click('[data-tt=place]'); await p.click('[data-d="0"][data-h="1"]');
});
test('a new version keeps the hours, and the message says only what changed', async () => {
  const v = (await note()).versions[0], y = v.from.slice(0, 4);
  await p.click('[data-tt=setup]'); await p.fill('#vn', y + '-11-01'); await p.click('#va'); await p.click('[data-tt=msg]'); await has('#tb0', 'אין שינויים');
  await p.click('[data-tt=staff]'); await type(3, '08:00', '16:00', '30'); await type(4, '', '', '');
  await p.click('[data-tt=msg]'); const m = await p.locator('.msgt').innerText();
  assert.equal(m, ['שלום דוגמה מינהלה,', `החל מ-01/11/${y} יש שינוי בשעות העבודה שלך:`, 'יום רביעי: 08:00 עד 16:00, הפסקה 30 דקות (במקום 08:00 עד 13:00)', 'יום חמישי: בוטל 08:00 עד 16:00, הפסקה 30 דקות', 'סך הכול בשבוע: 30 שעות (במקום 35)'].join('\n'));
  await p.selectOption('#mp', '-'); assert.match(await p.locator('.msgt').innerText(), /אלה שעות העבודה שלך/);
});
test('the hours are kept after a reload and in a backup file, and a broken value is refused', async () => {
  await p.reload(); await S.loaded(p); await S.show(p, 'timetable'); await p.click('[data-tt=staff]'); await p.waitForSelector('#ckt');
  const r = await p.evaluate(async () => { const T = MosditTimetable, d = await LocalFiles.getNote(await Backend.uid(), 'timetable'), x = d.versions[0].staff[0];
    const bad = JSON.parse(JSON.stringify(d)); bad.versions[0].staff[0].clock = [{ a: '<b>', b: '25:00', r: 'x' }, null, 7];
    return { was: T.clockOf(x).total, now: T.clockOf(T.clean(d).versions[0].staff[0]).total, bad: T.clean(bad).versions[0].staff[0].clock }; });
  assert.equal(r.was, 35); assert.equal(r.now, 35); assert.equal(r.bad.length, 6); assert.ok(r.bad.every(x => x.a === '' && x.b === '' && x.r === ''));
});
test('an absence counts the days that the person works, also on a day without lessons', async () => {
  const r = await p.evaluate(() => { const T = MosditTimetable, v = { id: 'v', from: '2026-09-01', to: '2027-06-30', hours: [8, 8, 8, 8, 8, 0], classes: [], slots: {}, acts: [], staff: [] };
    T.addStaff(v, 'דוגמה'); T.addStaff(v, 'אחרת'); const [a, b] = v.staff, D = { a: '08:00', b: '12:00', r: '' }, N = { a: '', b: '', r: '' }; a.clock = [D, N, N, N, N, D];
    const A = MosditAbsence.clean({ v: 1, rows: [a, b].map((p, i) => ({ id: 'r' + i, who: p.id, from: '2026-11-01', to: '2026-11-07', type: 'sick' })), covers: {}, ext: [], off: [] });
    const S = MosditAbsence.book({ versions: [v] }, A).month('2026-11').staff; return [S[a.id].noslots, S[b.id].noslots]; });
  assert.deepEqual(r, [2, 5], 'Sunday and Friday; five school days');
});
test('the screen fits a phone of 320 pixels, and nothing went wrong on the way', async () => {
  await p.setViewportSize({ width: 320, height: 700 }); await S.show(p, 'timetable');
  for (const t of ['staff', 'views', 'plan', 'msg']) { await p.click(`[data-tt=${t}]`); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= 320), t); }
  await p.click('[data-tt=staff]'); await p.click('#ckx'); await p.keyboard.press('Tab');
  assert.equal(await p.locator('#ckt').innerText(), '30', 'clearing asks first'); S.clean();
});
