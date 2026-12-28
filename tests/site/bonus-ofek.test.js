/* Role allowances of Ofek Hadash against the circular to school owners 5787/1 (28.6.2026): the head of a grade by the number of
   classes, the pedagogical coordinator in special education that is recognised and not official, the minimum amounts, and how
   many roles. What was saved before stays as it was. Invented names only. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, p, T;
const text = async (s = '#main') => (await p.locator(s).innerText()).replace(/\s+/g, ' ');
const note = () => p.evaluate(async () => LocalFiles.getNote(await Backend.uid(), 'timetable'));
const person = (id, table, roles = []) => ({ id, name: 'דוגמה ' + id, table: String(table), base: '', others: '', roles, bagrut: [] });
const OLD = [{ id: 'grade', name: 'רכז שכבה', pct: '6', hours: '' }, { id: 'pedag', name: 'רכז פדגוגי', pct: '8', hours: '2' }];
const go = async id => { await p.selectOption('#sw', id); await S.settle(p); };
const choices = () => p.locator('#rs option').evaluateAll(L => L.map(o => o.value));

before(async () => {
  S = await H.open(); p = await S.signIn(await S.context(), await S.server.addUser({ modules: await H.modules(S.server) }));
  T = await p.evaluate(() => { const L = MosditStaff.tables(), at = s => L.findIndex(x => x.stage === s); return { el: at('el'), mid: at('mid'), oz: at('oz') }; });
  await p.evaluate(async staff => LocalFiles.setNote(await Backend.uid(), 'timetable', { v: 1, cur: 'v1', versions: [{ id: 'v1', from: '2026-09-01', to: '2027-06-30', hours: [8, 8, 8, 8, 8, 0], classes: [{ id: 'c1', name: 'א1' }], acts: [], staff, slots: {} }] }),
    [person('el', T.el), person('mid', T.mid), person('oz', T.oz), person('none', -1), person('old', T.el, OLD)]);
  await S.show(p, 'timetable'); await p.click('[data-tt=staff]');
});
after(async () => { if (S) await S.stop(); });

test('the table: every percent of rows 11 to 13, by reform', async () => {
  const r = await p.evaluate(() => Object.fromEntries(MosditStaff.ROLES.map(x => [x.id, [x.el, x.mid, x.oz]])));
  assert.deepEqual([r.pedag, r.pedagsp], [[8, 8, 8], [6, 6, null]]);
  assert.deepEqual([r.grade, r.grade4, r.grade5], [[null, null, 6], [7, 7, null], [6, 6, null]]);
  assert.deepEqual([r.class, r.class1], [[10, 10, 10], [11.5, null, null]]);
  const ids = await p.evaluate(() => MosditStaff.ROLES.map(x => x.id)); assert.equal(new Set(ids).size, ids.length); assert.ok(ids.every(i => i.length <= 12), 'a longer id is cut when it is read again');
});
for (const s of ['el', 'mid']) test('Ofek, ' + s + ': the head of a grade is chosen by the number of classes, and special education has its own line', async () => {
  await go(s); const c = await choices();
  assert.ok(c.includes('grade4') && c.includes('grade5') && c.includes('pedagsp') && !c.includes('grade'));
});
test('Oz: one head of a grade, 6%, and no line of Ofek', async () => {
  await go('oz'); const c = await choices(); assert.ok(c.includes('grade') && !c.includes('grade4') && !c.includes('grade5') && !c.includes('pedagsp'));
});
test('a role that is added gets its percent and its minimum', async () => {
  for (const [who, role, pct, ...words] of [['el', 'grade4', '7', '1,100 ₪'], ['el', 'grade5', '6', '1,100 ₪'], ['mid', 'grade4', '7', '1,100 ₪'], ['mid', 'grade5', '6', '1,100 ₪'], ['oz', 'grade', '6', '1,100 ₪'],
    ['el', 'pedag', '8', 'מוכר שאינו רשמי: 6%'], ['mid', 'pedagsp', '6'], ['el', 'class', '10', '1,000 ₪'], ['el', 'class1', '11.5', '1,000 ₪'], ['oz', 'class', '10', '1,000 ₪']]) {
    await go(who); const n = await p.locator('[data-k=pct][data-r]').count(); await p.selectOption('#rs', role); await p.click('#ra');
    const row = p.locator('table:has([data-r]) tbody tr').nth(n); assert.equal(await row.locator('[data-k=pct]').inputValue(), pct, who + ' ' + role);
    const t = await row.locator('td').first().innerText(); for (const w of words) assert.ok(t.includes(w), who + ' ' + role + ': ' + t);
  }
  assert.ok((await text()).includes('סכום מינימום לא מחושב כאן'));
});
test('what was saved before keeps its percent, and the remark says what the rule is', async () => {
  await go('old'); assert.deepEqual(await p.locator('[data-k=pct][data-r]').evaluateAll(L => L.map(i => i.value)), ['6', '8']);
  const t = await text(); assert.ok(t.includes('7% עד 4 כיתות בשכבה, 6% מעל 4 כיתות')); assert.ok(t.includes('מוכר שאינו רשמי: 6%'));
  assert.deepEqual((await note()).versions[0].staff.find(x => x.id === 'old').roles, OLD);
});
test('row 14: two roles are fine, and at the third the screen says for whom each rule was written', async () => {
  await go('old'); assert.equal(await p.locator('.warnline').count(), 0);
  await p.selectOption('#rs', 'trips'); await p.click('#ra'); const w = p.locator('.warnline'), t = (await w.innerText()).replace(/\s+/g, ' ');
  assert.ok(t.includes('נכתב לחינוך הרשמי') && t.includes('לחינוך מיוחד מוכר שאינו רשמי כתוב עד שניים') && !t.includes('2024'), t);
  assert.ok((await w.locator('a').evaluateAll(L => L.map(a => a.href))).some(h => h.endsWith('/hinohmuhad.pdf')));
});
test('row 15: the special education allowance is still not counted as a role', async () => {
  assert.deepEqual(await p.evaluate(() => MosditStaff.roleLimit([{ id: 'class', name: 'א' }, { id: 'trips', name: 'ב' }, { id: 'other', name: 'גמול חינוך מיוחד' }])), []);
});
