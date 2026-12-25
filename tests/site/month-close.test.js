/* The closing of the month: what came in and what is missing, by the screens that keep it, and the marks of the user. Invented data. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) await S.stop(); });
const INSTS = [{ code: '111111', name: 'מוסד ראשון', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }, { code: '222222', name: 'מוסד שני', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }];
const line = async (p, id) => (await p.locator(`li:has([data-mk="${id}"])`).innerText()).replace(/[\s\u200e\u200f]+/g, ' ');
const open = async p => { await S.show(p, 'monthly'); await p.click('[data-mv=close]'); await p.waitForSelector('.mclose'); };
const saved = p => p.waitForFunction(async () => true).then(() => p.waitForTimeout(500));
/* the clock of the tests stands on 24.12.2026, so the month that has ended is November */
const rows = days => days.map((d, i) => ({ date: d, net: i % 2 ? -50 : 100, text: 'תנועה', ref: '', cat: '', bal: null }));
const account = (id, inst, days) => ({ id, name: 'חשבון ' + id, inst, rows: rows(days), manual: null, line: 0 });
const fund = (id, inst) => ({ id, name: 'קופה ' + id, kind: 'pension', rate: '', rate2: '', inst, amuta: '580000008', from: '2026-11', to: '' });
const timetable = { v: 1, cur: 'v1', versions: [{ id: 'v1', from: '2026-09-01', to: '2027-06-30', hours: [8, 8, 8, 8, 8, 0], inst: '111111', amuta: '580000008', classes: [{ id: 'c1', name: 'ז1' }], acts: [],
  staff: ['a', 'b'].map(k => ({ id: k, name: 'מורה סודי ' + k, table: '-1', base: '', others: '', roles: [], bagrut: [] })), slots: { 'a|0|1': { t: 'front', c: 'c1', b: 'חשבון' }, 'a|0|2': { t: 'front', c: 'c1', b: 'חשבון' } } }] };
const parents = (id, inst, date) => ({ id, name: 'רשימה ' + id, year: 'תשפ״ז', inst, amuta: '580000008', kids: [{ id: 'k' + id, name: 'תלמיד סודי', cls: 'ז1', parent: '' }],
  charges: [{ id: 'h' + id, name: 'טיול', type: 'אחר', ag: 10000, due: '2026-11-10', n: 1, cls: '' }], over: {}, pays: date ? [{ id: 'p' + id, kid: 'k' + id, c: '', ag: 4000, date, how: 'מזומן' }] : [] });

test('the list says what came in and what is missing, for the chosen body only', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser({ modules: all, max_institutions: 3, institutions: INSTS }));
  await p.evaluate(async d => { const u = await Backend.uid(); for (const k in d) await LocalFiles.setNote(u, k, d[k]); }, {
    /* the first account covers November, the second stops in the middle of it. The third belongs to the other institution */
    cash: { accounts: [account('x1', '111111', ['2026-10-30', '2026-11-03', '2026-11-29']), account('x2', '111111', ['2026-10-30', '2026-11-12']), account('x3', '222222', ['2026-10-30', '2026-12-02'])], plan: [], commits: [], end: 'cal', parents: false, rate: '100', supp: false, suppDay: '10' },
    timetable, parents: [parents('l1', '111111', '2026-11-12'), parents('l2', '222222', '')],
    /* Sunday 8.11: two lessons, one has a stand-in and one does not */
    absence: { v: 1, rows: [{ id: 'r1', who: 'a', from: '2026-11-08', to: '2026-11-08', h1: 0, h2: 0, type: 'sick' }], covers: { 'r1|2026-11-08|1': { by: 'b', st: 'win' } }, ext: [], use: {}, nos: {} },
    /* salary of November: the first was received whole, the second was never paid and its date (15.12) passed */
    fundtrack: { funds: [fund('f1', '111111'), fund('f2', '111111')], rows: { 'f1|2026-11': { rep: 1000, dep: 1000, depD: '2026-12-10', acc: 1000 }, 'f2|2026-11': { rep: 500 } }, pay: {} } });
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'monthly'); await p.selectOption('#ctxBody', 'i:111111'); await open(p);
  assert.equal(await p.inputValue('#mcm'), '2026-11');
  assert.match(await line(p, 'bank'), /חלקי חשבון אחד שהתנועות בו לא מכסות/);
  assert.match(await line(p, 'funds'), /חסר הפקדה אחת באיחור/);
  assert.match(await line(p, 'par'), /נקלט נרשם תשלום אחד/);
  assert.match(await line(p, 'abs'), /חלקי שעה אחת בלי החלטה/);
  assert.match(await line(p, 'mitar'), /אין נתונים/);
  assert.doesNotMatch(await p.locator('#mc').innerText(), /סודי|undefined|NaN|x3/);
  /* a mark does not hide what is missing */
  await p.check('[data-mk=funds]'); assert.match(await line(p, 'funds'), /חסר .*סומן ב-24/); assert.match(await p.innerText('#mcs'), /שורה אחת סומנה, אבל עדיין חסר/);
  await p.selectOption('#ctxBody', 'i:222222'); await p.waitForSelector('.mclose');
  assert.match(await line(p, 'bank'), /חסר בלי תנועות: חשבון x3/); assert.match(await line(p, 'par'), /חסר יש חיובים לחודש הזה/);
  assert.equal(await p.isChecked('[data-mk=funds]'), false, 'the marks are of one body'); assert.match(await line(p, 'funds'), /אין נתונים/);
  await c.close();
});

test('marks, a line of the user and a line that is not relevant are kept, and the month is closed when all are marked', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser({ modules: all, max_institutions: 1, institutions: INSTS.slice(0, 1) }));
  await S.show(p, 'monthly'); await p.fill('#ma', 'נושא מהדוח'); await open(p);
  await p.click('[data-mo=mitar]'); assert.equal(await p.locator('[data-mk=mitar]').count(), 0);
  await p.fill('#mcn', '<b>דיווח</b> לרשות'); await p.press('#mcn', 'Enter'); assert.equal(await p.locator('.mclose b').count(), 0, 'the line is text');
  const ids = await p.locator('[data-mk]').evaluateAll(l => l.map(x => x.dataset.mk));
  for (const id of ids) await p.check(`[data-mk="${id}"]`);
  assert.match(await p.innerText('#mcs'), /החודש נסגר ב-24/); await saved(p);
  await p.reload(); await p.waitForSelector('#main h1'); assert.equal((await p.locator('#main .attn').allInnerTexts()).some(t => /סגירת/.test(t)), false);
  await open(p); assert.match(await p.innerText('#mcs'), /החודש נסגר/); assert.equal(await p.locator('[data-mk=mitar]').count(), 0);
  await p.uncheck('[data-mk=rec]'); assert.match(await p.innerText('#mcs'), new RegExp(`${ids.length - 1} מתוך ${ids.length}`));
  await p.click('details summary'); await p.click('[data-mr=mitar]'); assert.equal(await p.locator('[data-mk=mitar]').count(), 1);
  const own = ids.find(k => k[0] === 'o'); await p.click(`[data-mx="${own}"]`); await p.getByRole('button', { name: /^(מחיקה|כן)/ }).last().click(); await p.waitForSelector(`[data-mk="${own}"]`, { state: 'detached' });
  await saved(p); await p.click('[data-mv=report]'); await p.waitForSelector('#ma'); assert.equal(await p.inputValue('#ma'), 'נושא מהדוח', 'the report keeps its own lines');
  /* someone who uses the list is reminded on the first screen, and the line opens the list */
  await S.show(p, 'dashboard'); await p.click('.attn a[data-tab=close]'); await p.waitForSelector('.mclose'); await c.close();
});

test('a file from elsewhere: only known fields come in', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser({ modules: ['docs'], max_institutions: 1, institutions: INSTS.slice(0, 1) }));
  const got = await p.evaluate(() => [MosditClose.clean({ marks: { all: { '2026-11': { bank: '2026-12-01', evil: '2026-12-01', rec: '<img>' }, 'x': { bank: '2026-12-01' } }, '"><b>': { '2026-11': { bank: '2026-12-01' } } }, off: { all: ['bank', 'bank', 'zz'] }, own: [{ id: 'o1', name: ' א ' }, { id: '"', name: 'ב' }, null], more: 1 }), MosditClose.clean(null), MosditClose.clean([1])]);
  assert.deepEqual(got, [{ marks: { all: { '2026-11': { bank: '2026-12-01' } } }, off: { all: ['bank'] }, own: [{ id: 'o1', name: 'א' }] }, { marks: {}, off: {}, own: [] }, { marks: {}, off: {}, own: [] }]);
  await c.close();
});
test('no errors, and no request to another site', () => S.clean());

test('a report of Mitar that is kept without an institution does not say that the chosen one is done', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser({ modules: all, max_institutions: 3, institutions: INSTS }));
  await p.evaluate(async () => { await LocalFiles.add(await Backend.uid(), { month: '2026-11', type: 'mitar', name: 'a.csv' }, new File(['x'], 'a.csv')); await LocalFiles.setNote(await Backend.uid(), 'fundtrack', { funds: 5 }); });
  await open(p); assert.match(await line(p, 'mitar'), /נקלט נשמר דוח אחד/);
  await p.selectOption('#ctxBody', 'i:222222'); await p.waitForSelector('.mclose'); assert.match(await line(p, 'mitar'), /חלקי נשמר דוח לחודש הזה, ולא רשום של איזה מוסד/); await c.close();
});
