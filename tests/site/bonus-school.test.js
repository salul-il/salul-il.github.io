/* The school role allowance (circulars to school owners 5787/4 and 5787/7): 2 to 5 whole units of 200 shekels a month, apart
   from the percents, from the staff screen to the file for payroll. Invented names only. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, p, T;
const text = async (s = '#main') => (await p.locator(s).innerText()).replace(/\s+/g, ' ');
const note = () => p.evaluate(async () => LocalFiles.getNote(await Backend.uid(), 'timetable'));
const school = (units, name = 'תפקיד בית ספרי') => ({ id: 'school', name, pct: '', hours: '', ...(units ? { units } : {}) });
const role = (id, pct = '6') => ({ id, name: 'רכז ' + id, pct, hours: '' });
const person = (id, table, roles = [], x = {}) => ({ id, name: 'דוגמה ' + id, table: String(table), base: '', others: '', roles, bagrut: [], ...x });
const go = async id => { await p.selectOption('#sw', id); await S.settle(p); };
const units = async v => { await p.fill('[data-k=units]', v); await p.locator('[data-k=units]').blur(); };
/* n frontal hours of one person, as many in a day as fit */
const lessons = (id, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${id}|${Math.floor(i / 8)}|${i % 8 + 1}`, { t: 'front', c: 'c1', b: '' }]));
const plan = (roles, table, n = 0) => p.evaluate(([v, i]) => { const r = MosditTimetable.planOf(v, v.staff[i], x => +x || 0); return { ils: r.ils, pct: r.pct, warn: r.warn.filter(w => !/^(פרטני|שהייה):/.test(w)) }; },
  [{ hours: [8, 8, 8, 8, 8, 0], classes: [{ id: 'c1', name: 'א' }], staff: [person('a', table, roles)], slots: lessons('a', n), acts: [] }, 0]);

before(async () => {
  S = await H.open(); p = await S.signIn(await S.context(), await S.server.addUser({ modules: await H.modules(S.server) }));
  T = await p.evaluate(() => { const L = MosditStaff.tables(), at = s => L.findIndex(x => x.stage === s); return { el: at('el'), mid: at('mid'), oz: at('oz') }; });
  const v = (id, from, to, staff) => ({ id, from, to, hours: [8, 8, 8, 8, 8, 0], classes: [{ id: 'c1', name: 'א1' }], acts: [], staff, slots: lessons('oz', 24) });
  await p.evaluate(async d => LocalFiles.setNote(await Backend.uid(), 'timetable', d), { v: 1, cur: 'v2', versions: [
    v('v1', '2026-09-01', '2026-11-30', [person('oz', T.oz, [role('trips')])]),
    v('v2', '2026-12-01', '2027-06-30', [person('oz', T.oz, [role('trips')]), person('el', T.el), person('mid', T.mid), person('none', -1)])] });
  await S.show(p, 'timetable'); await p.click('[data-tt=staff]');
});
after(async () => { if (S) await S.stop(); });

test('row 2: only whole units from 2 to 5 have an amount', async () => {
  const L = ['', null, '0', '1', '2', '3', '4', '5', '6', '55', '2.5', '-3', '4%', ' 4 ', 4, 'x', '1e0'];
  assert.deepEqual(await p.evaluate(l => l.map(MosditStaff.schoolPay), L), [0, 0, 0, 0, 400, 600, 800, 1000, 0, 0, 0, 0, 0, 800, 800, 0, 0]);
});
test('row 1: the role is in the list in Oz and in Ofek, and the screen says where it exists', async () => {
  for (const w of ['oz', 'el', 'mid', 'none']) { await go(w); assert.equal(await p.locator('#rs option[value=school]').count(), 1, w); }
});
test('row 2: four units are 800 shekels, and not 4 percent', async () => {
  await go('oz'); await p.selectOption('#rs', 'school'); await p.fill('#ro', 'ניהול ספרייה'); await p.click('#ra'); let t = await text();
  assert.ok(t.includes('תפקיד בית ספרי: ניהול ספרייה') && t.includes('חסר מספר יחידות'), t.slice(0, 1500));
  for (const w of ['200 ₪ לחודש ליחידה', 'רק בחינוך מיוחד מוכר שאינו רשמי', 'קרן ההשתלמות', 'מכסת היחידות', 'משליש משרה', 'מנהלים וסגנים לא זכאים']) assert.ok(t.includes(w), w);
  await units('7'); assert.ok((await text()).includes('חסר מספר יחידות')); await units('4'); t = await text(); assert.ok(/800/.test(await text('[data-ru]')), await text('[data-ru]')); assert.ok(!t.includes('חסר מספר יחידות'));
  const r = (await note()).versions[1].staff[0].roles; assert.deepEqual(r[1], { id: 'school', name: 'תפקיד בית ספרי: ניהול ספרייה', pct: '', hours: '', units: '4' }); assert.deepEqual(r[0], role('trips'), 'the other roles have no new field');
  assert.equal(await p.locator('[data-k=pct][data-r]').count(), 1, 'there is no percent to type');
});
test('it is there after a reload, in the plan and in the list of roles', async () => {
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'timetable'); await p.click('[data-tt=plan]'); const t = await text('#tb0');
  assert.match(t, /6% ועוד \D*800/); assert.match(t, /תפקיד בית ספרי: ניהול ספרייה דוגמה oz \D*800/); assert.ok(!t.includes('10%'));
});
test('row 3: below a third of a job there is a warning, and from a third the amount is whole', async () => {
  const low = await plan([school('3')], T.oz, 6), more = await plan([school('3')], T.oz, 20), full = await plan([school('3')], T.oz, 40);
  assert.ok(low.warn.some(w => w.includes('שליש משרה'))); assert.ok(!more.warn.some(w => w.includes('שליש משרה'))); assert.deepEqual([more.ils, full.ils, more.pct], [600, 600, 0]);
});
test('row 5: one such role for a teacher in Oz. In Ofek the circular does not say, so there is no warning', async () => {
  assert.ok((await plan([school('2'), school('3')], T.oz, 20)).warn.some(w => w.includes('תפקיד אחד כזה')));
  assert.deepEqual((await plan([school('2'), school('3')], T.el, 20)).warn, []);
});
test('row 6: a deputy principal in Oz is not entitled. In Ofek only principals are named', async () => {
  assert.ok((await plan([school('2'), role('dep2', '20')], T.oz, 20)).warn.some(w => w.includes('סגן מנהל לא זכאי')));
  assert.deepEqual((await plan([school('2'), role('dep2', '20')], T.el, 20)).warn, []);
});
test('rows 7 and 8: it counts as a role. In Ofek the open question about a third one is said, and in Oz it is not', async () => {
  const three = [role('class', '10'), role('trips'), school('2')], oz = await plan(three, T.oz, 20), el = await plan(three, T.el, 20), plain = await plan([role('class', '10'), role('trips'), role('eval')], T.el, 20);
  for (const r of [oz, el, plain]) assert.ok(r.warn.some(w => w.includes('יותר משני תפקידים')));
  assert.ok(el.warn.some(w => w.includes('נקטע באמצע'))); assert.ok(!oz.warn.some(w => w.includes('נקטע'))); assert.ok(!plain.warn.some(w => w.includes('נקטע')));
  assert.deepEqual((await plan([role('trips'), school('2')], T.el, 20)).warn, [], 'two roles are fine');
});
test('without a reform the role has a warning, and a person without the role has none', async () => {
  assert.ok((await plan([school('2')], -1)).warn.some(w => w.includes('לא נבחרה רפורמה'))); assert.deepEqual(await plan([role('trips')], T.oz, 20), { ils: 0, pct: 6, warn: [] });
});
test('row 10: the file for payroll has the amount in a last column, and says what changed', async () => {
  await S.show(p, 'absence'); await p.click('[data-ab=pay]'); await S.settle(p);
  const t = await text(); assert.match(t, /6% ועוד \D*800/); assert.match(t, /גמול תפקיד בית ספרי, ₪ לחודש: 800 ₪ במקום 0 ₪/); assert.ok(t.includes('סכום קבוע בשקלים'));
  await p.evaluate(() => { window.out = []; window.MosditExport = { ...MosditExport, file: o => { out.push(o.table); return Promise.resolve(true); } }; });
  await p.click('#y1'); await p.waitForFunction(() => out.length); const [head, row, was] = await p.evaluate(() => [out[0][0], ...out[0].filter(r => r[2] === 'דוגמה oz')]); assert.equal(was, undefined, 'one line for the month');
  assert.equal(head.length, row.length); assert.equal(head[head.length - 1], 'גמול תפקיד בית ספרי, ₪ לחודש'); assert.equal(row[row.length - 1], 800); assert.equal(head[head.length - 2], 'מה השתנה');
  assert.equal(row[head.indexOf('אחוז גמולי תפקיד')], 6); assert.equal(row[head.indexOf('תפקידים')], 'רכז trips 6%; תפקיד בית ספרי: ניהול ספרייה 800 ₪');
});
test('old data has no units and reads as before', async () => {
  const old = await p.evaluate(() => MosditTimetable.clean({ v: 1, cur: 'v', versions: [{ id: 'v', from: '2026-09-01', to: '2027-06-30', hours: [8, 8, 8, 8, 8, 0], classes: [], acts: [], slots: {}, staff: [{ id: 'a', name: 'א', table: '0', roles: [{ id: 'trips', name: 'ב', pct: '6', hours: '1' }] }] }] }).versions[0].staff[0].roles);
  assert.deepEqual(old, [{ id: 'trips', name: 'ב', pct: '6', hours: '1' }]);
});
