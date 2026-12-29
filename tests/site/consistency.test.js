/* The same figure has to be the same number on every screen. One invented institution works through a whole month: the files of
   the ministry and of the payroll, the yearly budget, the timetable, absences, parents, suppliers and the bank, up to the monthly
   report and the page of the institution. Every figure here was calculated by hand from the data below, not copied from a screen.
   A second institution of the same user is there so that a figure that leaks from it is found.
   A new screen that shows a figure another screen already shows is added here. The strength model is not checked here. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict');
const H = require('./harness.js');
const A = 'מוסד לדוגמה', B = 'מוסד שני לדוגמה', CA = '900001', CB = '900002', Y = 'תשפ״ז';
let S, p;

/* ---------- the data ---------- */
const it = (name, plan, actual) => ({ name, supplier: '', plan: String(plan), actual: String(actual) });
/* party: 9,200.40 spent, the sound that was planned at 4,000 cost 0, refreshments are still a plan of 9,720. Left: 20,000 - 18,920.40.
   repairs: 30,500.35 of 30,000 */
const orgbudget = [
  { id: 'b0', name: A, year: 'תשפ״ו', frame: '500000', parts: [{ name: 'פעילות חברתית', amount: '50000' }], acts: [{ id: 'x0', cat: 'מסיבה', name: 'מסיבת סיום', part: 'פעילות חברתית', items: [it('הגברה', 3000, '')] }] },
  { id: 'b1', name: A, year: Y, frame: '600000', parts: [{ name: 'שכר', amount: '500000' }, { name: 'פעילות חברתית', amount: '20000' }, { name: 'אחזקה', amount: '30000' }],
    acts: [{ id: 'x1', cat: 'מסיבה', name: 'מסיבת חנוכה', part: 'פעילות חברתית', items: [it('אולם', 9000, 9200.4), it('הגברה', 4000, 0), it('כיבוד', 9720, '')] },
      { id: 'x2', cat: 'אחר', name: 'תיקון מזגנים', part: 'אחזקה', items: [it('תיקון', 31000, 30500.35)] }] },
  { id: 'b2', name: B, year: Y, frame: '100000', parts: [{ name: 'שונות', amount: '100000' }], acts: [] }];
/* two teachers with 20 hours each and a third with 10, of a week of 36 without a reform: 55.56% and 27.78% */
const staff = ['t1', 't2', 't3'].map((id, i) => ({ id, name: 'מורה לדוגמה ' + (i + 1), table: '12', base: '', others: '', roles: [], bagrut: [] }));
const classes = [{ id: 'c1', name: 'ז1' }, { id: 'c2', name: 'ח1' }], slots = {};
for (let d = 0; d < 5; d++) for (let h = 1; h <= 4; h++) staff.forEach((s, i) => {
  if (i < 2) slots[`${s.id}|${d}|${h}`] = { t: 'front', c: classes[(i + h) % 2].id, b: 'מתמטיקה' };
  else if (h <= 2) slots[`${s.id}|${d}|${h}`] = { t: h === 1 ? 'ind' : 'stay', c: '', b: '' };
});
let version = (id, from, to) => ({ id, from, to, hours: [8, 8, 8, 8, 8, 0], classes, staff, slots, acts: [] });
const timetable = { v: 1, cur: 'v1', versions: [version('v1', '2026-09-01', '2027-06-30')] };
/* teacher 1 is away on Sunday and Monday, 8 and 9 November: 8 hours. Teacher 3 covers 3 of them, someone from outside 2, 3 stay open */
const cover = (day, h, by) => [`a1|2026-11-0${day}|${h}`, { by, st: '' }];
const absence = { v: 1, rows: [{ id: 'a1', who: 't1', from: '2026-11-08', to: '2026-11-09', type: 'sick' }], ext: [{ id: 'e1', name: 'מחליף לדוגמה' }], off: [], offer: ['win', 'stay', 'edge'],
  covers: Object.fromEntries([cover(8, 3, 't3'), cover(8, 4, 't3'), cover(9, 3, 't3'), cover(8, 1, 'x:e1'), cover(8, 2, 'x:e1')]) };
/* 1,000 in ten payments from 10 September: four are due by 24 December. The first pupil pays 500 and paid 50, the second paid 200.
   A: 5 pupils, late 150 + 200 + 3 x 400 = 1,550, open 4,550.03. B: 3 pupils, late 150 + 200 + 400 = 750, open 2,450.02 */
const list = (id, name, n) => ({ id, name, year: Y, kids: Array.from({ length: n }, (_, i) => ({ id: id + 'k' + i, name: 'תלמיד לדוגמה ' + (i + 1), cls: i % 2 ? 'ח1' : 'ז1', parent: '' })),
  charges: [{ id: 'c1', name: 'תל״ן', type: 'תל״ן', ag: 100000, due: '2026-09-10', n: 10, cls: '' }, { id: 'c2', name: 'טיול', type: 'תשלומי רשות', ag: 10001, due: '2027-01-10', n: 1, cls: 'ז1' }],
  over: { [id + 'k0|c1']: 50000 }, pays: [{ id: 'p1', kid: id + 'k1', date: '2026-11-05', ag: 20000, how: 'אשראי', c: 'c1' }, { id: 'p2', kid: id + 'k0', date: '2026-11-05', ag: 5000, how: 'שיק', c: 'c1' }] });
const cash = { accounts: [], plan: [], end: 'school', parents: true, rate: '100', supp: true, suppDay: '28', commits: [] };
const NOTES = { orgbudget, timetable, absence, parents: [list('la', A, 5), list('lb', B, 3)], cash };

const csv = (name, rows) => ({ name, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(c => `"${c}"`).join(',')).join('\r\n')) });
const wide = (n, c) => Object.assign(Array(n).fill(''), c);
/* 3 pupils in seventh grade and 2 in eighth. The ministry's own sums: 1,196.99 + 866.29 = 2,063.28 */
const SACAL = csv(CA + '_11_2026SACAL.csv', [wide(21, { 0: 'h' }), wide(21, { 10: '01/11/2026', 11: '701', 12: '1', 15: 3, 16: 1.87, 17: 213.37, 20: 1196.99 }), wide(21, { 10: '01/11/2026', 11: '801', 12: '1', 15: 2, 16: 2.03, 17: 213.37, 20: 866.29 })]);
const mt = (paid, of, what, sum) => [CA, paid, of, what, sum, sum, sum];
/* paid in 11/2026: 9,000.55 + 100 for 12/2025 + 5,000 = 14,100.55, as in the bank. For 2026: 9,000 + 9,000.55 + 5,000 = 23,000.55 */
const MITAR = csv('mitar.csv', [['סמל מוטב', 'חודש חישוב', 'חודש תחולה', 'תאור נושא', 'סך הכל מגיע', 'שולם', 'יתרת ביצוע החודש'],
  mt('10/2026', '10/2026', 'שרתים', 9000), mt('11/2026', '11/2026', 'שרתים', 9000.55), mt('11/2026', '12/2025', 'שרתים', 100), mt('11/2026', '11/2026', 'סייעות כיתתיות', 5000)]);
const BANK = csv('bank.csv', [['תאריך', 'תיאור', 'חובה', 'זכות', 'יתרה'], ['01/11/2026', 'יתרה קודמת', '', '', '10000'], ['02/11/2026', 'משכורות', '20000.10', '', '-10000.10'],
  ['20/11/2026', 'משרד החינוך', '', '14100.55', '4100.45'], ['30/11/2026', 'ספק ניקיון', '1000', '', '3100.45'], ['10/12/2026', 'תשלומי הורים', '', '500', '3600.45']]);
const COST = csv('cost.csv', [['דוח עלות שכר 11/2026-11/2026'], ['מספר עובד', 'שם עובד', 'ברוטו', 'פנסיה', 'סה״כ עלות'], ['1', 'דוגמה א', '10000.33', '2500.22', '12500.55'], ['2', 'דוגמה ב', '6000', '1500.1', '7500.10'], ['', 'סה״כ', '16000.33', '4000.32', '20000.65']]);
const PAY = csv('pay.csv', [['שם ספק', 'מספר מזהה', 'סכום', 'אסמכתה'], ['ספק א', '', '1200.40', '5'], ['ספק ב', '', '300.10', '6']]);
const ROSTER = csv('list.csv', [['מספר זהות', 'שם משפחה', 'שם פרטי', 'כיתה', 'תאריך כניסה'], ...['123456782', '000000018', '000000026', '000000034', '000000042'].map((id, i) => [id, 'דוגמה', 'תלמיד ' + i, i % 2 ? 'ח1' : 'ז1', '1.9.2026'])]);

/* ---------- helpers ---------- */
const plain = s => s.replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
/* with the options of the lists: Firefox leaves them out of innerText */
const text = async (s = '#main') => plain(await p.locator(s).first().evaluate(e => e.innerText + ' ' + [...e.querySelectorAll('option')].map(o => o.textContent).join(' ')));
const has = async (s, ...want) => { let v = ''; for (let i = 0; i < 30; i++) { v = await text(s); if (want.every(w => v.includes(w))) return v; await p.waitForTimeout(100); } assert.fail(`${s}: missing ${want.filter(w => !v.includes(w)).join(' | ')} in: ${v.slice(0, 1500)}`); };
const row = async (s, first) => { let r; for (let i = 0; i < 30 && !r; i++) { if (i) await p.waitForTimeout(100); r = (await p.$$eval(s + ' tr', r => r.map(x => [...x.children].map(c => c.innerText)))).find(x => plain(x[0] || '') === first); } assert.ok(r, `${s}: no row ${first}`); return r.map(plain); };
const body = async v => { await S.body(p, v); await S.settle(p); };
const exists = id => p.evaluate(id => !!window.MosditApp.searchIndex().flatMap(g => g.entries).find(e => e.href === id), id);
const report = async (m = '2026-11') => { await S.show(p, 'monthly'); await p.selectOption('#mm', m); await S.settle(p); return text('#mr'); };

before(async () => {
  S = await H.open();
  const inst = (code, name) => ({ code, name, amuta: '580000008', amuta_name: 'עמותה לדוגמה' });
  const user = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [inst(CA, A), inst(CB, B)] });
  await H.organisation(S.server, user, ['expenses', 'upkeep']);
  /* at the owner as well, where the transfers are made */
  await S.server.root.query("insert into public.org_members(org_id,user_id,role,perms) select o.parent,$1,'staff',m.perms from public.orgs o join public.org_members m on m.org_id=o.id where m.user_id=$1", [user.id]);
  p = await S.signIn(await S.context(), user);
  /* a site that keeps the browser data apart for every institution marks each record with its code */
  if (await p.evaluate(() => !!MosditScope.bodyOf)) {
    [...timetable.versions, ...NOTES.orgbudget, ...NOTES.parents].forEach(x => { x.inst = x.name === B ? CB : CA; });
    version = (f => (...a) => ({ ...f(...a), inst: CA }))(version);
  }
  await p.evaluate(async n => { const u = await Backend.uid(); for (const [k, v] of Object.entries(n)) await LocalFiles.setNote(u, k, v); }, NOTES);
  await p.reload(); await p.waitForSelector('#main h1');
});
after(async () => { if (S) await S.stop(); });

/* ---------- the month, screen after screen ---------- */
test('the files of the ministry: budget, pupils and scenarios count the same pupils', async () => {
  await S.show(p, 'budget'); await p.setInputFiles('#bs', SACAL);
  await has('#bst', '701', '801'); await has('#bsf', '₪2,063.28');
  /* hours that did not change keep the ministry's sum: by the formula it would be 1,197.01 + 866.28 = 2,063.29 */
  assert.deepEqual((await row('#bsf', 'סה״כ')).slice(-2), ['₪2,063.28', '₪2,063.28']);
  await S.show(p, 'students'); await p.setInputFiles('#sx', ROSTER); await p.click('#iy'); await p.waitForSelector('#sl table');
  await has('#main', 'ז1 (3)', 'ח1 (2)');
  await p.click('[data-st=fund]'); await p.setInputFiles('#gf', SACAL); await has('#main', 'הפער לפי כיתה');
  await p.waitForFunction(() => [...document.querySelectorAll('#main table tr')].some(r => r.cells[0].textContent.trim() === 'ז1' && r.cells[2].textContent.trim()));   // the file was read
  assert.deepEqual((await row('#main table', 'ז1')).slice(1, 4), ['3', '3', '0']); assert.deepEqual((await row('#main table', 'ח1')).slice(1, 4), ['2', '2', '0']);
  await S.show(p, 'scenarios'); await p.locator('#main details').evaluateAll(l => l.forEach(d => { d.open = true; })); await p.setInputFiles('#sf', SACAL);
  await p.waitForFunction(() => document.querySelector('[data-s="base.students"]').value === '5');
});

test('what Mitar paid in the month is what entered the bank, and each total says by which month it is', async () => {
  await S.show(p, 'mitar'); await p.setInputFiles('#mf', MITAR); await p.waitForSelector('#mft td');
  await has('#mft', '₪23,000.55'); await has('#main .res', 'לפי חודש תחולה', '₪23,001');
  await p.setInputFiles('#rb', BANK); await has('#rout', 'לפי חודש חישוב', '₪23,100.55', 'הפקדה אחת בשנה', '₪14,100.55');
  assert.deepEqual((await row('#rout table', '11/2026')).slice(1, 4), ['₪14,100.55', '₪14,100.55', '₪0.00']);
});

test('the payroll file enters the yearly budget as it is', async () => {
  await S.show(p, 'orgbudget'); await p.selectOption('#oc', 'b1'); await p.setInputFiles('#oq', COST); await p.waitForSelector('#oqa');
  await has('#oqd', '₪20,000.65', '₪16,000.33', '2 עובדים'); await p.click('#oqa');
  /* 479,999.35 + 1,079.60 - 500.35 */
  await has('#ol', '₪480,578.60'); assert.equal(await text('[data-p="0.actual"]'), '₪20,000.65'); assert.equal(await text('[data-p="1.left"]'), '₪1,079.60');
  /* the comparison counts an item as the budget does: the sound cost nothing, and is not back at its plan */
  await p.selectOption('#ox', 'מסיבה');
  assert.deepEqual((await row('#oxr table', 'הגברה')).slice(1), ['₪3,000.00', '₪0.00']); assert.deepEqual((await row('#oxr table', 'כיבוד')).slice(1), ['—', '₪9,720.00']);
  await p.waitForTimeout(500);                             // the browser keeps it a moment after the change
});

test('a second budget for the same year is refused, however the marks of the year are typed', async () => {
  await S.show(p, 'orgbudget'); const n = await p.locator('#oc option').count();
  await p.click('#on summary'); await p.fill('#oi', A); await p.fill('#oy', 'תשפ"ז'); await p.click('#on button[type=submit]');
  await has('#toast', 'כבר יש תקציב'); assert.equal(await p.locator('#oc option').count(), n);
});

test('suppliers: the list, the month and the file have one total, and the bank forecast uses it', async () => {
  await S.show(p, 'cash'); await p.click('[data-ct=bank]'); await p.fill('#can', 'ראשי'); await p.click('#can >> xpath=ancestor::form//button'); await p.waitForSelector('[data-f=file]');
  await p.setInputFiles('[data-f=file]', BANK); await has('#main', '₪3,600.45');
  await S.show(p, 'payments'); await p.click('[data-pt=list]'); await p.setInputFiles('#sx', PAY); await p.click('#iy');
  assert.deepEqual(await p.evaluate(() => MosditPayments.byMonth()), { '2026-12': 150050 });
  await p.click('[data-pt=pay]'); await has('#main', '₪1,500.50'); await p.click('[data-pt=file]'); await has('#main', '₪1,500.50');
  /* until the end of the school year: 3,600.45, with 3,000.03 and 1,700.02 of parents that are not due yet, less the suppliers */
  await S.show(p, 'cash'); await p.click('[data-ct=fc]'); await has('#main', '₪4,700.05', '₪1,500.50'); await has('#cbig', '₪6,800.00');
  await p.selectOption('#cend', 'cal'); await has('#cbig', '₪2,099.95'); await p.waitForTimeout(500);
});

test('the timetable, absences and the payroll file have the same hours', async () => {
  await S.show(p, 'timetable'); await p.click('[data-tt=plan]'); await has('#main', '55.56%', '27.78%');
  await S.show(p, 'absence');
  const open = async name => { await p.locator('#main .btabs button', { hasText: name }).click(); const i = p.locator('#main input[type=month]').first(); await i.fill('2026-11'); await i.blur(); await S.settle(p); };
  const r = await p.evaluate(async () => { const u = await Backend.uid(), T = MosditTimetable.clean(await LocalFiles.getNote(u, 'timetable')), A = MosditAbsence.clean(await LocalFiles.getNote(u, 'absence')); return MosditAbsence.book(T, A).lessons('2026-11-08').length + MosditAbsence.book(T, A).lessons('2026-11-09').length; });
  assert.equal(r, 8);
  await open('סיכום'); const sum = await text(); assert.match(sum, /מורה לדוגמה 1.{0,80}\b8\b/); assert.match(sum, /מורה לדוגמה 3.{0,80}\b3\b/);
  await open('קובץ לשכר'); await has('#main', '55.56', '27.78');
});

test('when two versions of the timetable overlap, every screen uses the one that started later', async () => {
  const day = '2026-12-24', two = { v: 1, cur: '', versions: [version('late', '2026-12-01', '2027-06-30'), version('early', '2026-09-01', '2026-12-31')] };
  await p.evaluate(async n => LocalFiles.setNote(await Backend.uid(), 'timetable', n), two);
  await S.show(p, 'timetable'); assert.equal(await p.inputValue('#tv'), 'late');
  assert.equal(await p.evaluate(([T, d]) => MosditAbsence.book(MosditTimetable.clean(T), MosditAbsence.clean({ v: 1, rows: [] })).day(d).v.id, [two, day]), 'late');
  if (await exists('institution')) { await body('i:' + CA); await S.show(p, 'institution'); if (await p.locator('[data-it=hours]').count()) { await p.click('[data-it=hours]'); await has('#ib', '01/12/2026'); } await body(''); }
  await p.evaluate(async n => LocalFiles.setNote(await Backend.uid(), 'timetable', n), timetable);
});

test('expenses: waiting, approved and paid', async () => {
  await p.evaluate(async () => {
    const org = (await Backend.reqList('expenses')).orgs.find(o => o.name === 'מוסד לדוגמה').id;
    const add = (title, amount, no) => Backend.reqSave(null, null, org, 'expense', { title, supplier: 'ספק לדוגמה', amount, date: '2026-11-20', doc_kind: 'invoice', doc_no: no, pay_to: 'supplier' }, true);
    await add('ממתינה', '1200.40', '5'); await add('אושרה', '800.10', '6'); await add('שולמה', '640.30', '7');
  });
  /* the approval needs two-factor of a manager and is checked in supabase/tests; here only what the screens show after it */
  await S.server.root.query("update public.org_requests set status=case when data->>'title'='שולמה' then 'paid' else 'approved' end, paid_on=case when data->>'title'='שולמה' then date '2026-11-25' end where data->>'title' in ('אושרה','שולמה')");
  await report(); assert.deepEqual((await row('#mr table', 'מחכות לאישור')).slice(1), ['1', '₪1,200.40']);
  assert.deepEqual((await row('#mr table', 'הוצאות שאושרו ועוד לא שולמו')).slice(1), ['1', '₪800.10']); assert.deepEqual((await row('#mr table', 'הוצאות ששולמו בנובמבר 2026')).slice(1), ['1', '₪640.30']);
  await S.show(p, 'expenses'); await p.locator('#main .btabs button', { hasText: 'העבר' }).first().click(); await has('#main', '₪800.10', '₪640.30');
});

test('parents: what is late on their screen is what the monthly report says', async () => {
  await S.show(p, 'parents'); await has('#main', '₪1,550.00', '₪4,550.03');
  assert.match(await report(), /תשלומי הורים באיחור: ₪2,300\.00/);
  await body('i:' + CA); assert.match(await report(), /תשלומי הורים באיחור: ₪1,550\.00/); await body('');
});

test('the monthly report repeats the budget and the bank, and one share is one number', async () => {
  await body('i:' + CA); const t = await report();
  assert.deepEqual((await row('#mr table', 'שכר')).slice(1), ['₪500,000.00', '₪20,000.65', '₪0.00', '₪479,999.35', '4%']);
  assert.deepEqual((await row('#mr table', 'פעילות חברתית')).slice(1), ['₪20,000.00', '₪9,200.40', '₪9,720.00', '₪1,079.60', '95%']); assert.match(t, /פעילות חברתית: נוצלו או תוכננו 95% מהתקציב, ונשארו ₪1,079\.60/);
  assert.deepEqual((await row('#mr table', 'סה״כ')).slice(1), ['₪550,000.00', '₪59,701.40', '₪9,720.00', '₪480,578.60', '13%']);
  await body(''); const all = await report();
  assert.equal((await row('#mr table', A))[4], '₪480,578.60'); assert.equal((await row('#mr table', B))[4], '₪100,000.00');
  for (const x of ['₪3,600.45', '₪14,100.55', '₪21,000.10']) assert.ok(all.includes(x), x + ' is missing from the report');
  /* never "100%" while something is left, and never when it was passed */
  assert.deepEqual(await p.evaluate(() => [[100, 0.4], [100, 0], [100, -0.4], [100, 60], [0, 0]].map(([budget, left]) => MosditMonthly.percent({ budget, left }))), ['99%', '100%', '101%', '40%', '—']);
});

test('the first screen shows the balance and the estimate of the bank screen', async () => {
  await S.show(p, 'dashboard'); await p.waitForSelector('#bkb'); await p.click('#bkb'); await has('#bkt', '₪3,600.45'); await has('#bke', '₪2,099.95');
  assert.match(await report('2026-12'), /אומדן יתרה ל-31\/12\/2026 ₪2,099\.95/);
});

test('documents: one readiness score on every screen', async () => {
  const score = await p.evaluate(async code => {
    const D = MOSDIT_LICENSING.TYPES.school.docs.filter(d => d.must), docs = {}; D.forEach((d, i) => { docs[d.id] = i % 2 ? { s: 'missing', x: '' } : { s: 'have', x: '2027-08-31' }; });
    const r = { kind: 'docs', key: 'docs-' + code, topic: 'docs', inst: code, name: 'מוסד לדוגמה', type: 'school', docs, own: {}, ts: Date.now() }; await Backend.put(r); return MosditDocs.evaluate(r, '2026-12-24').score;
  }, CA);
  assert.ok(score > 0 && score < 100); await p.reload(); await p.waitForSelector('#main h1');
  await report(); await has('#mr', score + '%');
  await S.show(p, 'docs'); await p.locator('#main .btabs button', { hasText: 'כל המוסדות' }).click(); await has('#main', score + '%');
  if (await exists('institution')) { await body('i:' + CA); await S.show(p, 'institution'); await p.click('[data-it=lic]'); await has('#ib', score + '%'); await body(''); }
});

test('the page of the institution, when the site has it, repeats the figures of its screens', async t => {
  if (!await exists('institution')) return t.skip('no such screen yet');
  await body('i:' + CA); await S.show(p, 'institution');
  await p.click('[data-it=bud]'); await has('#ib', '₪480,578.60', '₪59,701.40', '95%');
  await p.click('[data-it=sup]'); await has('#ib', '₪1,200.40', '₪800.10'); await body('');
});

/* ---------- the month goes on (version 1.44): what is recorded from the bank, the paid expense and the closing of the month ---------- */
/* 15 December: supplier A was paid from the bank. 3,600.45 - 1,200.40 = 2,400.05 */
const BANK2 = csv('bank2.csv', [['תאריך', 'תיאור', 'חובה', 'זכות', 'יתרה'], ['15/12/2026', 'ספק א', '1200.40', '', '2400.05']]);
const estimate = async (dec, aug) => { await S.show(p, 'cash'); await p.click('[data-ct=fc]'); await p.selectOption('#cend', 'cal'); await has('#cbig', dec); await p.selectOption('#cend', 'school'); await has('#cbig', aug); await p.waitForTimeout(500); };
test('a payment that already left the bank is not taken from the forecast once more', async () => {
  await S.show(p, 'payments'); await p.click('[data-pt=list]'); await p.setInputFiles('#sx', PAY); await p.click('#iy');
  await S.show(p, 'cash'); await p.click('[data-ct=bank]'); await p.setInputFiles('[data-f=file]', BANK2); await has('#main', '₪2,400.05'); await p.waitForTimeout(500);
  await S.show(p, 'payments'); await p.click('[data-pt=bank]'); await p.waitForSelector('#sbd'); if (await p.inputValue('#sba') === '') await p.selectOption('#sba', { index: 1 });
  await p.waitForSelector('#sbs'); assert.equal(await text('#sbs'), 'שמירת תנועה אחת'); assert.match(await text(), /15\/12\/2026 ספק א ₪1,200\.40/); await p.click('#sbs'); await p.waitForSelector('#sbu');
  /* the bank has it and the forecast had it: the same estimate as before it was paid */
  await estimate('₪2,099.95', '₪6,800.00'); await has('#main', '₪300.10');
  assert.match(await report('2026-12'), /אומדן יתרה ל-31\/12\/2026 ₪2,099\.95/); await S.show(p, 'dashboard'); await p.waitForSelector('#bkb'); await p.click('#bkb'); await has('#bkt', '₪2,400.05'); await has('#bke', '₪2,099.95');
  /* the month of the payments keeps its total, and a balance that is older than the movement still expects the payment */
  assert.deepEqual(await p.evaluate(() => [MosditPayments.byMonth(), MosditPayments.byMonth('2026-12-15'), MosditPayments.byMonth('2026-12-14')]), [{ '2026-12': 150050 }, { '2026-12': 30010 }, { '2026-12': 150050 }]);
  await p.evaluate(c => { MosditPayments.owner().x.inst = c; }, CA); await body('i:' + CA); await S.show(p, 'institution'); await p.click('[data-it=sup]'); await has('#ib', '₪1,500.50', '₪1,200.40'); await body('');
  /* everything left: the forecast says so, and does not say that no payments are open */
  await p.evaluate(() => MosditPayments.owner().x.pays.forEach(y => { y.bk = y.bk || 'x'; y.bd = y.bd || '2026-12-15'; })); await S.show(p, 'cash'); await p.click('[data-ct=fc]');
  assert.doesNotMatch(await text(), /אין עכשיו תשלומים טעונים/); assert.match(await text(), /₪1,500\.50 סומנו שכבר יצאו מהבנק/); await p.evaluate(() => MosditPayments.owner().x.pays.forEach(y => { if (y.bk === 'x') { delete y.bk; delete y.bd; } }));
});

test('a deposit that is recorded for a pupil changes every screen by the same sum', async () => {
  /* 500 of 10 December for the third pupil of A, who is late by 400: late 1,150, open 4,050.03, and 100 less are still to come */
  await S.show(p, 'parents'); await p.click('[data-qt=pay]'); await p.waitForSelector('#pbk'); if (await p.inputValue('#pba') === '') { await p.selectOption('#pba', { index: 1 }); }
  await p.waitForSelector('#pbk [data-r]', { state: 'attached' }); for (const d of await p.locator('#pbk details').all()) await d.evaluate(x => { x.open = true; });
  const r = p.locator('#pbk tr', { hasText: '500.00' }).filter({ hasText: '10/12/2026' }); await r.locator('select').selectOption('other'); await r.locator('input').fill('תלמיד לדוגמה 3 · ז1'); await p.click('#pbs'); await p.waitForSelector('#pbu'); await p.waitForTimeout(500);
  await p.click('[data-qt=st]'); await has('#main', '₪1,150.00', '₪4,050.03'); await p.click('[data-qt=fol]'); await has('#main .res', '4 משפחות', '₪1,150.00');
  await body('i:' + CA); assert.match(await report(), /תשלומי הורים באיחור: ₪1,150\.00/); await S.show(p, 'institution'); await p.click('[data-it=par]'); await has('#ib', '₪1,150.00', '₪4,050.03', '4 תלמידים');
  await body(''); assert.match(await report(), /תשלומי הורים באיחור: ₪1,900\.00/); await estimate('₪2,099.95', '₪6,700.00');
});

test('a paid expense enters the yearly budget once, with one sum on every screen', async () => {
  /* maintenance: 30,500.35 + 640.30 = 31,140.65 of 30,000. All: 59,701.40 + 640.30, and 480,578.60 - 640.30 are left */
  await body('i:' + CA); await S.show(p, 'orgbudget'); await p.waitForSelector('[data-pr]'); await has('#opd', '₪640.30'); assert.doesNotMatch(await text('#opd'), /800\.10|1,200\.40/);
  await p.selectOption('[data-pt]', 'p.2'); await p.check('[data-pc]'); await p.click('[data-pb]'); await has('#ol', '₪479,938.30'); assert.equal(await text('[data-p="2.actual"]'), '₪31,140.65'); await p.waitForTimeout(500);
  await report(); assert.deepEqual((await row('#mr table', 'אחזקה')).slice(1, 5), ['₪30,000.00', '₪31,140.65', '₪0.00', '-₪1,140.65']);
  assert.deepEqual((await row('#mr table', 'סה״כ')).slice(1, 5), ['₪550,000.00', '₪60,341.70', '₪9,720.00', '₪479,938.30']); assert.deepEqual((await row('#mr table', 'הוצאות ששולמו בנובמבר 2026')).slice(1), ['1', '₪640.30']);
  await S.show(p, 'institution'); await p.click('[data-it=bud]'); await has('#ib', '₪479,938.30', '₪60,341.70'); await body('');
  await report(); assert.equal((await row('#mr table', A))[4], '₪479,938.30'); assert.equal((await row('#mr table', B))[4], '₪100,000.00');
});

test('the closing of the month says what the screens say, for each institution', async () => {
  const line = async id => plain(await p.locator(`li:has([data-mk="${id}"])`).innerText()), open = async m => { await S.show(p, 'monthly'); await p.click('[data-mv=close]'); await p.waitForSelector('.mclose'); await p.selectOption('#mcm', m); await p.waitForSelector('.mclose'); await S.settle(p); };
  await body('i:' + CA); await open('2026-11');
  assert.match(await line('req'), /חלקי בקשה אחת מחכה לאישור\. הוצאה אחת אושרה ועוד לא שולמה/); assert.match(await line('abs'), /חלקי 3 שעות בלי החלטה/); assert.match(await line('par'), /נקלט 2 תשלומים/);
  await open('2026-12'); assert.match(await line('par'), /נקלט נרשם תשלום אחד/);
  await body('i:' + CB); await open('2026-12'); assert.match(await line('par'), /חסר יש חיובים לחודש הזה/); await open('2026-11'); assert.match(await line('par'), /נקלט 2 תשלומים/); assert.doesNotMatch(await line('abs'), /3 שעות/); assert.match(await line('req'), /נקלט אין בקשה/);
  await body(''); await open('2026-11'); assert.match(await line('par'), /נקלט 4 תשלומים/); assert.match(await line('bank'), /נקלט יש תנועות לכל החודש/); await p.click('[data-mv=report]');
});

test('the class lists of the office have the pupils of the roster', async () => {
  await S.show(p, 'students'); await p.setInputFiles('#sx', ROSTER); await p.click('#iy'); await p.waitForSelector('#sl table'); await has('#main', 'ז1 (3)', 'ח1 (2)');
  await p.click('[data-st=office]'); await p.waitForSelector('#ogo'); await p.selectOption('[data-o=kind]', 'list'); await p.selectOption('[data-o=cls]', '*'); await p.click('#ogo'); await p.waitForSelector('#ltr article');
  assert.deepEqual(await p.$$eval('#ltr article', l => l.map(a => a.querySelectorAll('tbody tr').length)), [3, 2]); await p.click('#ltb');
});

test('a file that is dropped gives the same figure as in its own screen', async () => {
  const drop = async (f, kind) => { await p.evaluate(() => MosditFiles.reset()); await S.show(p, 'file-drop'); await p.setInputFiles('#fdi', [f]); await p.waitForSelector('#fdl [data-id]'); await S.settle(p); if (kind) await p.selectOption('[data-fk]', kind); await p.click('[data-fgo]'); };
  await drop(MITAR); await has('#mft', '₪23,000.55');
  /* the headings of this one are not those of the ministry, so it is asked and not guessed */
  await drop(SACAL, 'sacal'); await has('#bsf', '₪2,063.28');
});

test('no errors in the browser', async () => S.clean());
