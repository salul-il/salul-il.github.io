/* The change of year and of month, with the page's clock moved to the minutes around it, in Israel time. Half past midnight in
   Israel is still the day before in UTC, so a date that is taken from UTC by mistake is found here. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const own = { amuta: '580000008', amuta_name: 'עמותה לדוגמה' }, W = { inst: '111111', amuta: own.amuta }, il = s => new Date(s + ':00+02:00');
let S, all, user;
before(async () => {
  S = await H.open(); all = await H.modules(S.server);
  user = await S.server.addUser({ modules: all, max_institutions: 1, institutions: [{ code: W.inst, name: 'מוסד לדוגמה', ...own }] });
  await H.organisation(S.server, user, ['expenses', 'upkeep']);
});
after(async () => { if (S) await S.stop(); });
/* the site, opened by the same user at another moment */
const at = async (when, run) => { const c = await S.context({ at: il(when) }), p = await S.signIn(c, user); try { return await run(p); } finally { await c.close(); } };
const text = async (p, s) => (await p.locator(s).innerText()).replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ');

/* clock, today, the month that the screens open on, the month of the monthly report (the one that ended), tax years in the list */
const MOMENTS = [
  ['2026-12-31T23:30', '2026-12-31', '2026-12', '2026-11', '2027'],
  ['2027-01-01T00:30', '2027-01-01', '2027-01', '2026-12', '2028'],
  ['2027-01-31T10:00', '2027-01-31', '2027-01', '2026-12', '2028'],
  ['2027-02-01T00:30', '2027-02-01', '2027-02', '2027-01', '2028']];
for (const [when, day, month, ended, last] of MOMENTS) test('what the screens open on at ' + when, () => at(when, async p => {
  await S.show(p, 'budget'); await p.click('[data-bt=files]'); assert.equal(await p.inputValue('#lfm'), month, 'reports by month');
  await S.show(p, 'payments'); await p.click('[data-pt=pays]').catch(() => p.locator('#main .btabs button').nth(1).click()); assert.equal(await p.inputValue('#pm'), month, 'payments');
  await S.show(p, 'students'); await p.locator('#main .btabs button').nth(1).click(); assert.equal(await p.inputValue('#gm'), month, 'pupils');
  await S.show(p, 'monthly'); assert.equal(await p.evaluate(() => [...document.querySelectorAll('#main select')].map(s => s.value).find(v => /^\d{4}-\d\d$/.test(v))), ended, 'the monthly report');
  await S.show(p, 'expenses'); await p.locator('#main .btabs button').nth(1).click(); assert.equal(await p.locator('#rf input[type=date]').first().inputValue(), day, 'expenses');
  await S.show(p, 'dates'); assert.equal(await p.inputValue('#da'), day, 'dates');
  assert.deepEqual(await p.evaluate(() => [MosditLicense.todayIL(), MosditCohort.schoolYear(new Date())]), [day, 2027], 'the school year does not change in January');
  const years = await p.locator('#ctxYear option').evaluateAll(l => l.map(o => o.value).filter(v => /^t/.test(v)).sort()); assert.equal(years[years.length - 1], 't' + last);
}));

test('a license, and a document, hold through their last day in Israel', async () => {
  const ask = p => p.evaluate(() => [MosditLicense.valid({ role: 'user', license_until: '2026-12-31' }),
    MosditDocs.evaluate({ type: 'school', docs: { license: { s: 'have', x: '2026-12-31' } } }, MosditLicense.todayIL()).expired.length]);
  const a = await at('2026-12-31T23:59', ask), b = await at('2027-01-01T00:01', ask);
  assert.equal(a[0], true); assert.equal(a[1], 0); assert.equal(b[0], false); assert.equal(b[1], 1);
});

test('the bank forecast and the monthly report cross the year', async () => {
  const seed = p => p.evaluate(async W => {
    const u = await Backend.uid(), line = (id, dir, kind, amount, day) => ({ id, dir, kind, name: id, amount, freq: 'm', day, date: '', from: '', to: '', ...W });
    await LocalFiles.setNote(u, 'cash', { accounts: [{ id: 'x', name: 'חשבון', rows: [], manual: { bal: 50000, date: '2026-12-28' }, line: 0, ...W }], plan: [line('שכר', 'out', 'salary', 30000, 31), line('תקציב', 'in', 'moe', 20000, 1)], end: 'school', parents: false, rate: '100', supp: false, suppDay: '10' });
    await LocalFiles.setNote(u, 'orgbudget', ['תשפ״ז', '2026', '2027'].map((year, i) => ({ id: 'b' + i, name: 'מוסד לדוגמה', year, frame: '1000', parts: [{ name: 'שכר', amount: '500' }], acts: [], ...W })));
    const s = await MosditCash.summary('2026-12'); return [s.end, s.close];
  }, W);
  /* 28.12: 50000. 31.12: salary. 1.1: 20000 in. 31.1: salary. 1.2: 20000 in. 28.2: salary */
  assert.deepEqual(await at('2026-12-31T23:30', seed), ['2026-12-31', 20000]); assert.deepEqual(await at('2027-01-01T00:30', seed), ['2027-01-31', 10000]);
  assert.deepEqual(await at('2027-02-01T00:30', seed), ['2027-02-28', 0]);
  /* the report about December takes the tax year 2026, also when it is written in January. The school year is the same */
  const report = async p => { await seed(p); await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'monthly'); return text(p, '#main'); };
  const jan = await at('2027-01-01T00:30', report), feb = await at('2027-02-01T00:30', report);
  assert.match(jan, /מוסד לדוגמה, 2026/); assert.doesNotMatch(jan, /מוסד לדוגמה, 2027/); assert.match(feb, /מוסד לדוגמה, 2027/); assert.doesNotMatch(feb, /מוסד לדוגמה, 2026/);
  for (const t of [jan, feb]) assert.match(t, /תשפ״ז/);
});

test('files of the ministry that hold months of two years open on the newest month', () => at('2027-01-10T10:00', async p => {
  const wide = (n, cells) => Object.assign(Array(n).fill(''), cells), row = (m, sum) => wide(21, { 10: m, 11: 'א', 12: '1', 15: 1, 16: 1, 17: sum, 20: sum });
  const file = (name, rows) => ({ name, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.join(',')).join('\r\n')) });
  await S.show(p, 'budget');   // the name of the file does not say the month, and the rows are in the order of the text: 01/2027, 11/2026, 12/2026
  await p.setInputFiles('#bs', file('sacal.csv', [wide(21, { 0: 'h' }), row('01/01/2027', 7000), row('01/11/2026', 11), row('01/12/2026', 12)]));
  await p.waitForFunction(() => document.querySelector('#bmon').options.length === 3);
  assert.deepEqual(await p.locator('#bmon option').allInnerTexts(), ['11/2026', '12/2026', '01/2027']); assert.equal(await p.inputValue('#bmon'), '01/2027'); assert.match(await text(p, '#btot'), /7,000/);
}));

test('dates at the end of a long month, years in order, and what repeats every year', () => at('2026-11-30T10:00', async p => {
  await S.show(p, 'dates'); assert.equal(await p.inputValue('#db'), '2027-02-28');
  const r = await p.evaluate(() => {
    const b = year => ({ name: 'א', year, acts: [{ cat: 'טיול', items: [{ name: 'אוטובוס', plan: '5' }] }] }), n = MosditInfo.next, day = (x, t) => (n(x, t) || {}).from;
    return [OrgBudget.compare([b('תשפ״ז'), b('תשפ"ו'), b('תש״פ')], 'א', 'טיול').years, day({ from: '2025-12-25', to: '2026-01-05', repeat: 'year' }, '2027-01-03'), day({ from: '2025-12-31', repeat: 'year' }, '2027-01-01'),
      day({ from: '2026-10-31', repeat: 'month' }, '2027-02-01'), MosditMail.dates('יש להגיש עד 15/1', '2026-12-31')[0].d, MosditMail.dates('נשלח ב-31/12', '2027-01-01')[0].d];
  });
  assert.deepEqual(r, [['תש״פ', 'תשפ"ו', 'תשפ״ז'], '2026-12-25', '2027-12-31', '2027-02-28', '2027-01-15', '2026-12-31']);
}));

test('no errors, and no request to another site', () => S.clean());
