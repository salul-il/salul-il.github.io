/* Every calculator, as a person uses it, with an example whose result is known. All the data is invented.
   The expected numbers were worked out by hand from the rule written next to them, not copied from the screen.
   A new calculator must be added to EXAMPLES: the last test fails for a topic that has no example.
   The repository is public, so the scoring of the strength model (strength) is not tested here, only the reading of a file. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, C, first, server;
before(async () => {
  S = await H.open(); server = S.server; C = await S.context({ acceptDownloads: true });
  const user = await server.addUser({ modules: await H.modules(server), max_institutions: 3,
    institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] });
  await H.organisation(server, user, ['expenses', 'upkeep']);
  first = await S.signIn(C, user);
});
after(async () => { if (S) await S.stop(); });

const file = (name, rows) => ({ name, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(c => `"${c}"`).join(',')).join('\r\n')) });
/* a row of a wide file, given only by the places of its filled columns */
const wide = (n, cells) => Object.assign(Array(n).fill(''), cells);
/* what the person sees. Direction marks are dropped, and spaces are made regular */
const text = async (p, s) => (await p.locator(s).first().innerText()).replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
/* the result may appear a moment after typing */
const shows = async (p, s, want, note) => {
  const ok = v => want instanceof RegExp ? want.test(v) : v === want; let v;
  for (let i = 0; i < 50; i++) { v = await text(p, s); if (ok(v)) return; await p.waitForTimeout(100); }
  assert.fail(`${note || s}: expected ${want}, the screen shows "${v}"`);
};

const EXAMPLES = {
  async vat(p) {
    await p.fill('#va', '118'); await p.click('[data-m=ext]');
    await shows(p, '#vb', '₪100.00', 'VAT of 18% taken out of 118');
    await p.click('[data-m=add]'); await p.fill('#va', '1.25'); await shows(p, '#vd', /מע״מ ₪0\.23/, '18% of 1.25 is 0.225, and half an agora goes up');
    await p.fill('#po', '50'); await p.fill('#pn', '75'); await shows(p, '#vd', /\+50%/, 'from 50 to 75');
  },
  async loan(p) {
    await p.fill('#lp', '100000'); await p.fill('#lr', '6'); await p.fill('#ln', '12');
    await shows(p, '#lb', '₪8,606.64', '100000 * 0.005 / (1 - 1.005^-12)');
    await p.fill('#lr', '0'); await shows(p, '#lb', '₪8,333.33', '100000 / 12');
    await p.fill('#lp', '-5'); await shows(p, '#lb', '—', 'an amount below zero is not calculated');
  },
  async dates(p) {                                        // 20.12.2026 is a Sunday, 24.12.2026 a Thursday
    await p.fill('#da', '2026-12-20'); await p.fill('#db', '2026-12-27'); await p.fill('#dc', '2026-12-24');
    await p.selectOption('#dk', 'w'); await p.fill('#dn', '1');
    await shows(p, '#dbg', '7 ימים'); await shows(p, '#dd', /\(א׳–ה׳\) 5 /, 'Sunday to Thursday');
    await shows(p, '#dd', /27/, 'the workday after a Thursday is Sunday the 27th');
  },
  async ids(p) {
    /* 123456782: 1+4+3+8+5+(12→3)+7+(16→7)+2 = 40, a multiple of 10. With 9 at the end it is 47 */
    await p.fill('#vn', '123456782'); await shows(p, '#vr', 'תקין'); await p.fill('#vn', '123456789'); await shows(p, '#vr', 'לא תקין');
  },
  async cohort(p) {                                       // school year 2026/27: first grade is born in 2020
    assert.equal(await p.inputValue('#sy'), '2027');
    const rows = await p.$$eval('#ct tr', x => x.map(r => [...r.cells].map(c => c.textContent)));
    for (const [grade, year] of [['גן חובה', '2021'], ['א', '2020'], ['יב', '2009']]) assert.equal(rows.find(r => r[0] === grade)[1], year, grade);
  },
  async salary(p) {
    /* employee 10+4+5+6+2.5 = 27.5%, employer 7.5+6.5+8.33+7.5 = 29.83% */
    for (const [k, v] of Object.entries({ gr: 10000, 'e-tax': 10, 'e-ni': 4, 'e-health': 5, 'e-pen': 6, 'e-edu': 2.5, 'r-ni': 7.5, 'r-pen': 6.5, 'r-sev': 8.33, 'r-edu': 7.5 })) await p.fill('#' + k, String(v));
    await shows(p, '#nb', '₪7,250.00', 'net'); await shows(p, '#ndl', /12,983/, 'cost to the employer');
  },
  async staff(p) {
    await p.fill('[data-i="0"][data-c=h]', '12'); await p.fill('[data-i="0"][data-c=s]', '0.5'); await p.selectOption('[data-i="0"][data-c=r]', 'עוז');
    await p.fill('[data-i="1"][data-c=h]', '18'); await p.fill('[data-i="1"][data-c=s]', '0.75');
    await shows(p, '#sbig', '13.56 ש״ש', 'Oz with a job outside the reforms: (1.315 - 0.75) * 24');
    await p.selectOption('[data-i="1"][data-c=r]', 'אופק יסודי'); await shows(p, '#sbig', '24 ש״ש', 'any job in Ofek Hadash: 42 hours in all, 42 - 18');
    await p.fill('[data-i="0"][data-c=h]', '26'); await shows(p, '#sdl', /חריגה כרגע כן, 2 ש״ש/, '26 + 18 = 44');
    /* a full job in Oz and nothing else: 0.315 * 38 = 11.97 more hours, all of them frontal */
    await p.fill('[data-i="1"][data-c=h]', ''); await p.fill('[data-i="1"][data-c=s]', ''); await p.selectOption('[data-i="1"][data-c=r]', 'ללא רפורמה');
    await p.fill('[data-i="0"][data-c=h]', '38'); await p.fill('[data-i="0"][data-c=s]', '1');
    await shows(p, '#sbig', '49.97 ש״ש'); await shows(p, '#sdl', /פרונטלי מוצע \(עוז לתמורה\) 36\.97/, '25 + 11.97');
    /* 31.5% are left beside a full job: 11.97 hours, and the row of 7 frontal hours is 10.5 */
    await p.fill('[data-i="1"][data-c=h]', '38'); await p.fill('[data-i="1"][data-c=s]', '1'); await shows(p, '#sdl', /פרונטלי מוצע \(עוז לתמורה\) 7(?!\d)/);
    await p.selectOption('[data-i="0"][data-c=r]', 'מוחרג'); await shows(p, '#sbig', '0 ש״ש');
    /* the remark under the table of the ministry: 24.5 frontal, 3 individual and 10 stay hours are 37.5 / 38 = 98.68% */
    await p.selectOption('#tb', '0'); await p.fill('#fh', '24.5'); await shows(p, '#ct', /24\.5 3 10 37\.5 0\.9868/);
    await p.fill('#fh', '24'); await shows(p, '#ct', /24 3 9\.5 36\.5 0\.9605/); await p.selectOption('#tb', '3'); await shows(p, '#ct', /24 3 9\.5 36\.5 1\.0305/, 'a mother, 103.05%'); await shows(p, '#cmom', /מתחת לגיל 14 ומשרה של 79%/);
  },
  async budget(p) {
    const row = o => wide(21, o);
    await p.setInputFiles('#bs', file('SACAL_9_2026.csv', [row({ 0: 'h' }), row({ 10: '01/09/2026', 11: 'א', 12: '1', 15: 30, 16: 1.5, 17: 100, 20: 4500 }),
      row({ 10: '01/09/2026', 11: 'ב', 12: '1', 15: 20, 16: 2, 17: 100, 20: 4000 }), row({ 10: '01/08/2026', 11: 'ב', 12: '1', 15: 20, 16: 2, 17: 100, 20: 777 })]));
    await shows(p, '#btot', /8,500/, 'only the chosen month: 4500 + 4000');
    await p.setInputFiles('#bm', file('MUCARIM_9_2026.csv', [row({ 0: 'h' }), row({ 1: '01/09/2026', 6: 35, 8: 'רכיב א', 11: 1, 13: 1000, 14: 1000 }), row({ 1: '01/09/2026', 6: 99, 8: 'רכיב ב', 11: 1, 13: 500, 14: 500 })]));
    await shows(p, '#btot', '₪10,000', 'both files: 8500 + 1500');
    await p.fill('[data-h="א|1"]', '3');
    await shows(p, '#btot', '₪14,929', 'first class doubles to 9000; component א follows the hours, 1000 * (3+2)/(1.5+2)');
    await shows(p, '#bctl', /הפרש 0/, 'the control line');
  },
  async mitar(p) {
    const row = (m, topic, paid) => [m, '02/2026', '1', topic, '0', paid, paid];
    await p.setInputFiles('#mf', file('mitar.csv', [['חודש תחולה', 'חודש חישוב', 'סמל מוטב', 'תאור נושא', 'סך הכל מגיע', 'שולם', 'יתרת ביצוע החודש'],
      row('01/2026', 'שרתים', 40), row('02/2026', 'סייעות כיתתיות', 100), row('02/2026', 'נושא חדש', 5), row('12/2025', 'שרתים', 9)]));
    await shows(p, '#mbig', '₪145', '40 + 100 + 5, without the previous year');
    await shows(p, '#mdl', /מוכרים ₪100 שירותים ₪40 לא מסווג ₪5/);
    await p.selectOption('[data-k="נושא חדש"]', 'מוכרים'); await shows(p, '#mdl', /מוכרים ₪105/, 'after the person classified the new topic');
  },
  async tln(p) {
    /* 5% on top of the tuition for a school funded at 75%: 8000 * 5 / 40 */
    await p.fill('#tr', '8000'); await p.fill('#tpc', '75'); await shows(p, '#trent', /₪1,000/);
    /* first grade, five days of 08:00-15:00 = 35 hours, 30 budgeted. 2 hours at 326 (up to 24 pupils) = 652, for 20 pupils */
    for (let d = 0; d < 5; d++) await p.fill(`[data-i="0"][data-e="${d}"]`, '15:00');
    for (const [k, v] of [['reg', 2], ['p', 20], ['c', 1]]) await p.fill(`[data-i="0"][data-k="${k}"]`, String(v));
    await shows(p, '#tb', '₪13,040');
    /* until 20:00: 60 hours, 30 over the budget. 5 + 5 hours at 177 (no pupils typed) = 1,770. With 10 approved hours: 885 + 1,770 + 400 = 3,055, over the 2,020 of grades 1-4 */
    for (let d = 0; d < 5; d++) await p.fill(`[data-i="0"][data-e="${d}"]`, '20:00');
    for (const [k, v] of [['reg', 5], ['tor', 5], ['p', 40]]) await p.fill(`[data-i="0"][data-k="${k}"]`, String(v));
    assert.doesNotMatch(await p.textContent('#tmsg'), /2,020/);
    await p.fill('[data-i="0"][data-k="tor"]', '10'); await shows(p, '#tmsg', /2,020/); await shows(p, '#tb', '₪122,200', '3,055 for 40 pupils: a warning, the sum is not cut');
  },
  async vacation(p) {
    /* 22-30.4.2027: 9 days with one Saturday (24) and the first and last day of Passover (22, 28).
       2 classes with 40 hours + 5 of preparation, at 100 an hour */
    await p.fill('#vrate', '100'); await p.fill('[data-tc="0"]', '2'); await p.fill('[data-k=from]', '2027-04-22'); await p.fill('[data-k=to]', '2027-04-30');
    await p.fill('[data-v="0"][data-t="0"][data-u=basic]', '40'); await p.fill('[data-v="0"][data-t="0"][data-u=prep]', '5');
    await shows(p, '#vtot', '₪9,000'); await shows(p, '#vdl', /ימי פעילות 6 /);
  },
  async ofek(p) {
    await p.click('[data-ot=promo]'); await p.selectOption('#pg', '2'); await p.fill('#pd', '2025-09-01'); await p.fill('#ph', '100');
    await shows(p, '#pb', 'דרגה 3'); await shows(p, '#px', /נדרשים בדרגה 30 .*נדרשות 120 .*שחסרות 20 /, '30 months and 120 hours');
  },
  async strength(p) {
    /* reading of a trial balance only: which field each account goes to */
    await p.setInputFiles('#tf', file('trial.csv', [['קוד מיון', 'שם מיון', 'חשבון', 'שם חשבון', 'חובה', 'זכות'], ['1', 'מזומנים', '1001', 'בנק דוגמה', '100000', ''],
      ['3', 'ספקים', '3001', 'ספק דוגמה', '', '20000'], ['5', 'הכנסות', '5001', 'משרד החינוך שכל', '', '300000'], ['5', 'הכנסות', '5002', 'תרומות', '', '40000'],
      ['6', 'עלות הפעילות', '6001', 'משכורות', '250000', ''], ['6', 'עלות הפעילות', '6002', 'בלבול', '10000', '']]));
    await shows(p, '#ts', /נקלטו 6 חשבונות/);
    const f = await p.$$eval('[data-y=cur][data-a]', x => Object.fromEntries(x.filter(e => e.value).map(e => [e.dataset.k, +e.value])));
    assert.deepEqual(f, { cash: 100000, suppliers: 20000, inc_moe: 300000, inc_don: 40000, ex_teach: 250000 });
    await p.click('#fgo'); await shows(p, '#fb', '—', 'no score while an account has no place');
  },
  async custom(p) {
    /* the form opens with an example: 160 hours * 85 * 1.10 */
    await shows(p, '#pv', /14,960/); await p.fill('#nfo', 'hours*'); await shows(p, '#pv', '—', 'a broken formula');
    await p.fill('#nfo', 'hours>100 ? 5 : 6'); await shows(p, '#pv', /5/, 'a condition');
  },
  async orgbudget(p) {
    await p.fill('#oi', 'מוסד לדוגמה'); await p.fill('#oy', 'תשפ״ז'); await p.click('#on [type=submit], #on button');
    await p.fill('[data-o=frame]', '100000'); await p.fill('[data-o="parts.0.amount"]', '20000'); await p.fill('[data-o="parts.1.amount"]', '30000');
    await shows(p, '#ol', /50,000/, 'nothing spent yet'); await shows(p, '#od', /עוד לא חולק ₪50,000/, '100000 - 50000');
    await p.selectOption('#oap', { index: 0 }); await p.click('#oa button');
    const plan = p.locator('[data-o$=".plan"]'), actual = p.locator('[data-o$=".actual"]');
    await plan.nth(0).fill('3000'); await actual.nth(0).fill('3500'); await plan.nth(1).fill('1000');
    await shows(p, '#ol', /45,500/, '50000 less 3500 that was spent and 1000 that is only planned');
    /* the cost report of the payroll software: 10000 + 2500 and 6000 + 1500 are 20000. The same month again replaces it */
    const report = cost => file('cost.csv', [['דוח עלות שכר 09/2026-09/2026'], ['מספר עובד', 'שם עובד', 'ברוטו', 'פנסיה', 'סה״כ עלות'], ['1', 'דוגמה א', '10000', '2500', cost], ['2', 'דוגמה ב', '6000', '1500', '7500']]);
    for (const cost of ['12500', '12500']) { await p.setInputFiles('#oq', report(cost)); await shows(p, '#oqd', /₪20,000/); await p.selectOption('#oqp', { label: 'אחזקה' }); await p.click('#oqa'); await p.waitForSelector('[data-px]'); }
    assert.equal(await p.locator('[data-px]').count(), 1); await shows(p, '#ol', /25,500/, '45500 less 20000 of salaries, counted once');
  },
  async payments(p) {
    await p.waitForSelector('#sf');
    const r = await p.evaluate(() => {
      const B = window.MosditBanks, row = (bank, agorot) => ({ bank, branch: '600', account: '000123456', id: '123456782', name: 'ספק לדוגמה', agorot, ref: '1' });
      const f = window.Masav.build({ inst: '12345678', sender: '12345', name: 'מוסד לדוגמה', payDate: '2027-01-10', created: '2026-12-24', from: '2027-01', to: '2027-01', rows: [row('12', 125050), row('10', 1)] });
      const cut = f.data.slice(); cut[130 + 73] ^= 1;       // one digit of one amount
      return { codes: ['12', 'בנק הפועלים', 'לאומי', 'אין כזה'].map(B.code), bad: B.check({ bank: 99, branch: 1, account: 12345 }).errors.length > 0,
        agorot: ['1,234.50', '0', '-5', '1.005', '1,234,567.8', '1234,50', '1,5'].map(window.MosditPayments.agorot), length: f.data.length, total: f.total, count: f.count,
        amount: f.lines[2].slice(61, 74), order: f.lines[1].slice(17, 19), changed: window.Masav.read(cut).errors.length > 0 };
    });
    assert.deepEqual(r, { codes: [12, 12, 10, NaN], bad: true, agorot: [123450, NaN, NaN, NaN, 123456780, NaN, NaN], length: 5 * 130, total: 125051, count: 2, amount: '0000000125050', order: '10', changed: true });
  },
  async cash(p) {
    const r = await p.evaluate(() => {
      const C = window.MosditCash, line = { dir: 'out', kind: 'exp', amount: 10, freq: 'm', day: 31, from: '', to: '' };
      const x = C.run(100, '2026-12-24', [{ date: '2026-12-30', net: 50, kind: 'inc' }, { date: '2026-12-30', net: -170, kind: 'exp' }, { date: '2027-01-02', net: 60, kind: 'inc' }, { date: '2027-03-01', net: 9, kind: 'inc' }], '2027-01-31');
      return { dates: C.dates(line, '2027-01-30', '2027-04-29'), school: C.endOf('school', '2026-12-24'), close: x.close, low: x.low };
    });
    /* on the same day the payment is counted first: 100 - 170 = -70 at the lowest, + 50 + 60 = 40. March is after the forecast */
    assert.deepEqual(r, { dates: ['2027-01-31', '2027-02-28', '2027-03-31'], school: '2027-08-31', close: 40, low: { bal: -70, date: '2026-12-30' } });
    /* a quarterly rent from 31 January that ends on 1 August: three payments. It is offered, and does not enter the forecast alone */
    assert.deepEqual(await p.evaluate(() => {
      const c = { id: 'r', type: 'lease', name: 'דוגמה', end: '2027-08-01', after: 'no', before: 30, amount: 900, freq: '3', pay: '2027-01-31' }, data = { plan: [], commits: [c] };
      const offers = window.MosditCommit.offers(data, []);
      return [offers.length, data.plan.length, window.MosditCash.dates(offers[0].l, '2026-12-24', '2028-12-31'), window.MosditCommit.state(c, '2027-07-02', []).st, window.MosditCommit.state(c, '2027-06-01', []).st];
    }), [1, 0, ['2027-01-31', '2027-04-30', '2027-07-31'], 'now', 'ok']);
    /* rows of another shape, as from a damaged backup, are left out */
    assert.equal(await p.evaluate(() => { const c = { id: 'r', type: 'lease', name: 'דוגמה', end: '2027-08-01', after: 'no', before: 30, freq: '3' };
      return window.MosditCommit.load([c, null, 5, { ...c, type: 'x' }, { ...c, end: 'x' }, { ...c, before: 'x' }]).length + window.MosditFunds.load({ funds: [null, {}, { id: 'f', name: 'דוגמה', from: 'x' }] }).funds.length; }), 1);
  },
  async banktrial(p) {
    /* two accounts. 1: opens with 1000, +5000 from the Ministry, -2000 electricity, -700 moved to the other account = 3300.
       2: opens with 200, +700 moved from the first, -300 rent = 600. Income 5000 and expenses 2300: the 700 is neither */
    const H = ['תאריך', 'תיאור', 'חובה', 'זכות', 'יתרה'], add = async (name, rows) => { await p.fill('#bt-n', name); await p.setInputFiles('#bt-u', file(name + '.csv', [H, ...rows])); await p.waitForFunction(n => document.querySelector('#bt-m').textContent.includes(n + '”'), name); };
    await add('ראשי', [['05/01/2026', 'משרד החינוך', '', '5000', '6000'], ['10/02/2026', 'חברת חשמל', '2000', '', '4000'], ['01/03/2026', 'העברה לחשבון משנה', '700', '', '3300']]);
    await add('משנה', [['01/03/2026', 'העברה מחשבון ראשי', '', '700', '900'], ['02/12/2026', 'שכירות', '300', '', '600']]);
    await shows(p, '#main .res .big', '₪2,700.00', '5000 - 2000 - 300'); await shows(p, '#main .res', /העברה אחת מחכה לאישור/);
    assert.equal(await p.isChecked('[data-w="0"]'), true, 'the names of the two accounts are in the descriptions'); await p.click('#bt-ok');
    await shows(p, '#main .res', /הכנסות ₪5,000\.00 הוצאות ₪2,300\.00 העברות בין החשבונות, לא נספרו ₪700\.00/);
  },
  async funds(p) {
    /* the salary of November 2026 was paid on Tuesday 1 December. Seven business days, Sunday to Thursday, end on Thursday 10 December,
       before the 15th. 1000 reported and 900 deposited, one business day late: 100 is missing, and 50 came back for correction */
    const r = await p.evaluate(() => {
      const F = window.MosditFunds, row = { rep: 100000, dep: 90000, depD: '2026-12-13', acc: 85000, ret: 5000 }, x = F.check(row, '2026-11', '2026-12-01', '2026-12-24', a => a / 100);
      const list = [['קופה', 'סכום'], ['קופה א', '100.10'], ['קופה ב', '7'], ['קופה א', '0.90'], ['סה״כ', '108']];
      return [F.deadline('2026-11', ''), x.dl, x.state, x.miss, x.open, F.expected({ kind: 'study', rate2: 'reg' }, { base: 1000000 }).ag, F.totals(list).list.map(l => [l.name, l.ag])];
    });
    /* a study fund: 2.5% + 7.5% of 10000 is 1000 */
    assert.deepEqual(r, ['2026-12-15', '2026-12-10', 'late', 10000, 5000, 100000, [['קופה א', 10100], ['קופה ב', 700]]]);
  },
  async parents(p) {
    const r = await p.evaluate(() => {
      const set = { kids: [{ id: 'k', name: 'דוגמה', cls: 'ז1' }], charges: [{ id: 'c', ag: 1000, due: '2026-10-31', n: 3, cls: '' }], over: {},
        pays: [{ kid: 'k', date: '2026-11-01', ag: 400, c: '' }, { kid: 'k', date: '2027-01-05', ag: 300, c: '' }] };
      const a = window.MosditParents.account(set, set.kids[0], '2026-12-24');
      return [a.total, a.paid, a.open, a.wait, a.list.map(d => [d.date, d.ag])];
    });
    /* 1000 in three payments, 400 paid, 300 in a cheque for next month */
    assert.deepEqual(r, [1000, 400, 600, 300, [['2026-10-31', 334], ['2026-11-30', 333], ['2026-12-31', 333]]]);
    /* the ministry's table for תשפ״ז: grade ז may be charged 387 for trips and 957 for all the optional parts together */
    const caps = await p.evaluate(() => window.MosditFeeCaps.check({ year: 'תשפ״ז', kids: [{ id: 'k', cls: 'ז1' }], over: {},
      charges: [{ id: 'c', type: 'תשלומי רשות', item: 'trip', ag: 40000, due: '2026-10-31', n: 1, cls: '' }] }).rows.map(x => [x.q, x.cap, x.level]));
    assert.deepEqual(caps, [['opt', 95700, 'ok'], ['trip', 38700, 'over']]);
  },
  async students(p) {
    const r = await p.evaluate(() => [['י1', 'י״א 2', '1001', '10/2', 'אא'].map(x => { const k = window.MosditStudents.klass(x); return k ? k.g + '/' + k.p : null; }),
      ['123456782', '123456789', 'AB12345', ''].map(x => window.MosditStudents.ident(x).kind)]);
    assert.deepEqual(r, [['10/1', '11/2', '10/1', '10/2', null], ['id', 'bad', 'pass', 'none']]);
    /* three pupils in class 11/1, where the ministry funds two at 1000 each: one more may be funded */
    await p.setInputFiles('#sx', file('list.csv', [['מספר זהות', 'שם משפחה', 'שם פרטי', 'כיתה', 'תאריך כניסה'],
      ...['123456782', '000000018', '000000026'].map((id, i) => [id, 'דוגמה', 'תלמיד ' + i, 'יא1', '1.9.2026'])]));
    await p.click('#iy'); await p.waitForSelector('#sl table'); await p.click('[data-st=fund]');
    await p.fill('[data-mn="11|1"]', '2'); await p.press('[data-mn="11|1"]', 'Tab'); await S.settle(p); await p.fill('[data-mr="11|1"]', '1000'); await p.locator('[data-mr="11|1"]').blur();
    await shows(p, '#main .res', /₪1,000/);
  },
  async people(p) {
    const r = await p.evaluate(() => { const C = window.MosditContrib; return ['', '7', '6.5'].map(k => C.calc({ gross: 10000, rates: C.rates('teach', k), status: 'reg' })).map(x => [x.pen, x.edu, x.ni, x.health, x.er, x.cost]); });
    /* 2026: 7703 at the reduced rate and 2297 at the full one. ni 80.11+160.79, health 248.81+118.75, employer 347.41+174.57.
       Severance is 8.33%: pension 750, severance 833, study fund 840, so the employer pays 2944.98.
       Without a choice 6% is taken for the pension, or 7% or 6.5% by choice */
    assert.deepEqual(r, [[600, 420, 240.9, 367.56, 2944.98, 12944.98], [700, 420, 240.9, 367.56, 2944.98, 12944.98], [650, 420, 240.9, 367.56, 2944.98, 12944.98]]);
  },
  async timetable(p) {
    const r = await p.evaluate(() => {
      const T = window.MosditTimetable, d = T.newData(), v = d.versions[0], who = id => ({ id, name: 'עובד ' + id, table: '-1', base: '', others: '', roles: [], bagrut: [] });
      v.staff = [who('a'), who('b')]; v.classes = [{ id: 'c', name: 'ז1' }];
      v.slots = { 'a|0|1': { t: 'front', c: 'c', b: 'חשבון' }, 'b|0|1': { t: 'front', c: 'c', b: '' }, 'a|0|2': { t: 'stay', c: '', b: '' }, 'a|5|1': { t: 'stay', c: '', b: '' } };
      const x = T.planOf(v, v.staff[0], Number);
      const role = id => ({ id, name: id }), L = (...ids) => window.MosditStaff.roleLimit(ids.map(role)).length;
      return [T.slotsOf(v).length, T.clashes(v).length, x.front, x.stay, L('class', 'trips'), L('class', 'trips', 'lab'), L('class', 'trips', 'mentor'), L('class', 'mentor')];
    });
    /* the last four: up to two roles need no approval, and a third one does, also when it is a mentor's */
    assert.deepEqual(r, [3, 1, 1, 1, 0, 1, 1, 0], 'Friday has no hours, and two teachers share one hour of the class');
  },
  async audit(p) {
    const r = await p.evaluate(() => Object.values(window.MOSDIT_AUDIT.TYPES).map(t => [...t.docs, ...t.opt].every(d => window.MOSDIT_AUDIT.DOCS[d]) && new Set(t.docs).size === t.docs.length));
    assert.ok(r.length && r.every(Boolean), 'every list names documents that exist, each once');
    await p.fill('#aun', 'עמותה לדוגמה'); await p.fill('#auno', '580000009'); await p.click('#aunew [type=submit]'); assert.equal(await p.locator('#aunew').count(), 1, 'a wrong number is refused');
    await p.fill('#auno', '580000008'); await p.click('#aunew [type=submit]'); await p.waitForSelector('#aufs');
  },
  async docs(p) {
    /* saved to the database, for the user's own institution, and there after a reload */
    const pick = async () => { for (const b of await p.locator('#main .seg button').all()) { if (await p.locator('[data-s=license]').count()) return; await b.click(); } };
    await pick(); await p.selectOption('[data-s=license]', 'have');
    await assert.doesNotReject(async () => { for (let i = 0; ; i++) { if ((await server.root.query("select 1 from public.items where kind='docs' and key='docs-123456'")).rowCount) return; if (i > 50) throw new Error('not saved'); await p.waitForTimeout(100); } });
    await p.reload(); await p.waitForSelector('#main .seg button'); await pick(); assert.equal(await p.inputValue('[data-s=license]'), 'have');
  },
  async scenarios(p) {
    const r = await p.evaluate(() => {
      const S = window.MosditScenarios, s = S.scenario('דוגמה'); s.stu[0] = '-20'; s.sal[0] = '10';
      return S.run({ students: '100', per: '1,000', other: '', salary: '80000', each: '100', fixed: '5000' }, s).map(y => [y.students, y.income, y.salary, y.other, y.left, y.need, y.sum]);
    });
    /* today: 100000 - 80000 - (10000 + 5000) = 5000. Then 20 leave and salaries rise 10%: 80000 - 88000 - 13000 = -21000 a year,
       and 21000 / (1000 - 100) = 23.3, so 24 more pupils would balance it */
    const year = [80, 80000, 88000, 13000, -21000, 24];
    assert.deepEqual(r.map(y => y.slice(0, 6)), [[100, 100000, 80000, 15000, 5000, 0], year, year, year]);
    assert.deepEqual(r.slice(1).map(y => y[6]), [-21000, -42000, -63000], 'added up over the years');
  },
  async absence(p) {
    const r = await p.evaluate(() => {
      const T = window.MosditTimetable.newData(), v = T.versions[0], A = window.MosditAbsence.fresh(), who = id => ({ id, name: 'עובד ' + id, table: '-1', base: '', others: '', roles: [], bagrut: [] });
      v.from = '2026-09-01'; v.to = '2027-08-31'; v.staff = ['a', 'b', 'c'].map(who); v.classes = [{ id: 'z', name: 'ז1' }];
      const front = { t: 'front', c: 'z', b: '' }, stay = { t: 'stay', c: '', b: '' };
      v.slots = { 'a|0|1': front, 'a|0|2': front, 'a|0|3': stay, 'b|0|1': stay, 'b|0|3': front, 'c|1|1': front };
      A.rows.push({ id: 'r', who: 'a', from: '2026-12-27', to: '2026-12-27', type: 'sick' });
      const K = window.MosditAbsence.book(T, A), need = K.lessons('2026-12-27').filter(l => l.need).map(l => l.h);
      A.covers['r|2026-12-27|1'] = { by: 'b', st: 'stay' };
      const m = window.MosditAbsence.book(T, A).month('2026-12'), x = m.staff.a, y = m.staff.b;
      /* from 16 December b teaches one hour more, so b has two rows in the file for payroll and a has one */
      const w = JSON.parse(JSON.stringify(v)); v.to = '2026-12-15'; w.id = 'w'; w.from = '2026-12-16'; w.slots['b|1|2'] = front; T.versions.push(w);
      const X = window.MosditAbsence.payroll(T, A, '2026-12', Number), P = X.rows.map(r => [r.id, r.from.slice(8), r.to.slice(8), r.job.front, r.month ? r.month.front + r.month.stay : 0, r.month ? r.month.onstay : 0]);
      return [need, x.full, x.front, x.stay, y.onstay, m.open, P];
    });
    /* Sunday 27.12.2026: two lessons need a stand-in and the preparation hour does not. One is taken by b, in a preparation hour of b */
    assert.deepEqual(r, [[1, 2], 1, 2, 1, 1, 1, [['a', '01', '31', 2, 3, 0], ['b', '01', '15', 1, 0, 0], ['b', '16', '31', 2, 0, 1], ['c', '01', '31', 1, 0, 0]]]);
  },
  async institution(p) {
    /* one institution in the license: its page opens at once, and every subject has a tab */
    assert.deepEqual((await p.locator('[data-it]').evaluateAll(l => l.map(x => x.firstChild.textContent.trim()))), ['רישוי', 'תקציב', 'שעות', 'הורים', 'ספקים']);
  },
  async monthly(p) {
    const r = await p.evaluate(() => {
      const M = window.MosditMonthly, part = (name, budget, left) => ({ name, budget, left });
      return [M.share(part('', 1000, 250)), M.share(part('', 0, 0)), M.decisions({ body: { one: true }, bud: [{ name: 'דוגמה', parts: [part('אחזקה', 1000, -100), part('ציוד', 1000, 400)], over: 0 }], tasks: [], late: 0 }, v => '₪' + v, d => d).map(d => [d.now, d.t])];
    });
    /* 750 of 1000 is 75%. Only the part that passed its budget needs a decision */
    assert.deepEqual(r, [75, null, [[1, 'אחזקה: חריגה של ₪100 מהתקציב. לאשר תוספת או לצמצם.']]]);
    /* spent to the last agora: 0 is left in each part and in all of them, and nothing is over. Plain sums miss it by a hair, up or down */
    const x = await p.evaluate(() => {
      const spent = [['1999.71', '7079.43', '6022.14'], ['0.10', '0.20'], ['1760.17', '1823.35', '1212.24', '2711.52']], amount = ['15101.28', '0.30', '7507.28'], item = v => ({ name: 'פריט', supplier: '', plan: '', actual: v });
      const b = { name: 'דוגמה', year: '2026', frame: '22608.86', parts: amount.map((v, i) => ({ name: 'חלק ' + i, amount: v })), acts: spent.map((l, i) => ({ part: 'חלק ' + i, items: l.map(item) })) };
      const s = window.OrgBudget.summary(b), M = window.MosditMonthly, [o] = M.budgets([b], { names: null }, '2026-05');
      return { left: s.parts.map(q => q.left), all: s.left, free: s.free, part: o.parts.map(M.percent), decide: M.decisions({ body: { one: true }, bud: [o], tasks: [], late: 0 }, v => v.toFixed(2), d => d).map(d => [d.now, d.t]) };
    });
    assert.deepEqual(x, { left: [0, 0, 0], all: 0, free: 0, part: ['100%', '100%', '100%'], decide: [0, 1, 2].map(i => [0, `חלק ${i}: נוצלו או תוכננו 100% מהתקציב, ונשארו 0.00.`]) });
  },
  async expenses(p) { await p.waitForSelector('#main button'); assert.doesNotMatch(await text(p, '#main'), /לא כלול/); },
  async upkeep(p) { await p.waitForSelector('#main button'); assert.doesNotMatch(await text(p, '#main'), /לא כלול/); },
};

for (const [id, run] of Object.entries(EXAMPLES)) test('example: ' + id, async () => {
  const p = await C.newPage();
  try { await p.goto(S.HOME + '#' + (id === 'custom' ? 'new-topic' : id)); await p.waitForSelector('#main h1'); await run(p); } finally { await p.close(); }
});

/* the mothers' tables of the ministry, column by column: frontal, individual, stay, percent (table-b, 23.9.2024) */
const MOTHERS = { 3: [[19, 2.5, 8, 84.63], [20, 2.5, 8, 87.26], [21, 2.5, 8.5, 91.21], [22, 2.5, 9, 95.16], [23, 3, 9, 99.11], [24, 3, 9.5, 103.05], [25, 3, 10, 107]],
  4: [[17, 2, 7.5, 80.61], [18, 2, 8, 84.78], [19, 2.5, 8, 88.94], [20, 2.5, 8.5, 93.11], [21, 3, 9, 98.67], [22, 3, 9.5, 102.83], [23, 3, 10, 107]],
  5: [[16, 2.5, 8, 84.94], [17, 2.5, 8, 87.88], [18, 2.5, 8.5, 92.29], [19, 3, 9, 98.18], [20, 3, 9.5, 102.59], [21, 3, 10, 107]] };
test('the scope of a mother in Oz is the one in the table of the ministry', async () => {
  const p = await C.newPage(); await p.goto(S.HOME + '#staff'); await p.waitForSelector('#main h1');
  const got = await p.evaluate(M => Object.entries(M).map(([t, L]) => [t, L.map(([front]) => { const S = window.MosditStaff, c = S.composition(S.tables()[t], front);
    return [front, c.ind, c.stay, Math.round(S.job({ table: +t, front, ...c, role: 0, bagrut: 0, others: 0 }).scope * 10000) / 100]; })]), MOTHERS);
  assert.deepEqual(Object.fromEntries(got), MOTHERS);
  /* below the first column of the table nothing is added, and the 7% are above the maximum of 131.5% */
  const more = await p.evaluate(() => { const j = (table, front) => window.MosditStaff.job({ table, front, ind: 0, stay: 0, role: 0, bagrut: 0, others: 0 }); return [j(3, 18).scope, j(3, 49.97).over, j(3, 50.5).over > 0, j(0, 50.5).over > 0]; });
  assert.deepEqual(more, [18 / 38, 0, true, true]); await p.close();
});

test('a comma that is typed as a decimal point', async () => {
  const p = await C.newPage(), open = async id => { await p.goto(S.HOME + '#' + id); await p.reload(); await p.waitForSelector('#main h1'); };
  await open('orgbudget'); await p.locator('#on details').evaluateAll(l => l.forEach(d => { d.open = true; })); await p.fill('#oi', 'מוסד לדוגמה'); await p.fill('#oy', 'תשפ״ח'); await p.click('#on [type=submit], #on button'); await p.fill('[data-o=frame]', '1000,50'); await p.fill('[data-o="parts.0.amount"]', '400,25'); await shows(p, '#od', /עוד לא חולק ₪600\.25/, '1000.50 - 400.25');
  await open('vat'); await p.fill('[data-x=total]', '1234,50'); await p.fill('[data-w="0"]', '100'); await shows(p, '#vsp', /1,234\.50/, 'the sum that is divided, by num()');
  assert.deepEqual(await p.evaluate(() => ['1234,50', '(1.234,50)', '1234,50-', '7,5', '0,125', '₪ 12,5', '1,234', '1,234.5', '1,234,567', '12,345', ''].map(MosditExport.typed)), ['1234.50', '-1234.50', '-1234.50', '7.5', '0.125', '12.5', '1234', '1234.5', '1234567', '12345', '']);
  assert.equal(await p.evaluate(() => { const item = { name: 'פריט', supplier: '', plan: '', actual: '100,25' }; return OrgBudget.summary({ name: 'דוגמה', year: '2026', frame: '', parts: [{ name: 'א', amount: '1500,75' }], acts: [{ part: 'א', items: [item] }] }).parts[0].left; }), 1400.5);
  await p.close();
});

test('what is due on the day of the balance is not in the estimate, and the screen says so', async () => {
  const p = await C.newPage(); await p.goto(S.HOME + '#cash'); await p.waitForSelector('#main h1');
  const show = date => p.evaluate(async date => { const u = await Backend.uid();
    await LocalFiles.setNote(u, 'cash', { accounts: [{ id: 'a', name: 'חשבון', rows: [], manual: { bal: 1000, date }, line: 0 }], plan: [], commits: [], end: 'cal', parents: true, rate: '100', supp: false, suppDay: '10' });
    await LocalFiles.setNote(u, 'parents', [{ id: 's', name: 'דוגמה', year: 'תשפ״ז', kids: [{ id: 'k', name: 'דוגמה אחת', cls: 'א', parent: '' }], over: {}, pays: [], charges: [{ id: 'c', name: 'חיוב', type: 'אחר', ag: 30000, due: '2026-12-24', n: 1, cls: '' }] }]); }, date).then(async () => { await p.reload(); await p.waitForSelector('#cbig'); });
  await show('2026-12-24'); await shows(p, '#cbig', '₪1,000.00'); await shows(p, '#cas', /₪300\.00 שמועדם היום/, 'the clock stands on 24 December');
  await show('2026-12-23'); await shows(p, '#cbig', '₪1,300.00'); assert.doesNotMatch(await text(p, '#cas'), /שמועדם היום/);
  await p.evaluate(async () => { const u = await Backend.uid(); await LocalFiles.setNote(u, 'cash', null); await LocalFiles.setNote(u, 'parents', null); }); await p.close();
});

/* calculators that are a tab inside another one: [topic, what runs] */
const SH = ['חודש חישוב', 'סמל מוסד', 'שם מוסד', 'סוג כיתה', 'חודש תחולה', 'מקבילה/כיתה', 'מסלול', 'מגמה', '(1) מספר תלמידים', '(2) שעות לתלמיד', '(3) עלות שעה שבועית', 'סכום מחושב'];
const MH = ['חודש חישוב', 'חודש תחולה', 'סמל מוטב', 'סמל מוסד', 'שם מוסד', 'קוד נושא', 'נושא', 'מספר יחידות', 'עלות', 'סכום מחושב', 'הפרש מחושב', 'תאור יחידה'];
const TABS = {
  async students(p) {                                     // 3 more weekly hours: 3*500 + 3*30 + 3*30%*400 = 1950 a month, for 2 pupils
    await p.click('[data-st=track]');
    const row = (track, major, hours) => ['11/2026', '111', 'מוסד לדוגמה', '', '11/2026', '0901', track, major, '1', hours, '500', '0'];
    await p.setInputFiles('[data-tf=S]', file('s.csv', [SH, row('1', '0701', '2'), row('7', '9999', '5')]));
    const part = (code, n, cost, unit) => ['11/2026', '11/2026', '9', '111', 'מוסד לדוגמה', code, 'נושא', n, cost, n * cost, n * cost, unit];
    await p.setInputFiles('[data-tf=M]', file('m.csv', [MH, part('035', 200, 30, 'שכל""מ'), part('556', 60, 400, 'שעות')]));
    await p.selectOption('[data-tr="0"][data-k=cls]', '0901'); await p.fill('[data-tr="0"][data-k=n]', '2'); await p.press('[data-tr="0"][data-k=n]', 'Tab');
    await shows(p, '#main', /לחודש ₪3,900 .*₪1,950\.00/);
  },
  async budget(p) {                                     // 343: two kindergartens, 2 hours each at 400
    await p.click('[data-bt=parts]');
    await p.setInputFiles('#cf', file('m.csv', [MH, ...['21', '22'].map(g => ['11/2025', '11/2025', '9', g, 'גן ' + g, '343', 'סל שילוב', 2, 400, 800, 800, 'שש'])]));
    await shows(p, '#main', /נובמבר 2025 4 ₪1,600\.00/); },
  async timetable(p) {                                    // the default week of a kindergarten with one free day
    await p.click('[data-tt=gan]'); await p.fill('#gn', 'גן לדוגמה'); await p.selectOption('#go', '3'); await p.click('#ga');
    await shows(p, '#main', /קבועה 28\.5, משלימה 16, נוספת 2\.5/);
    /* it is written at once, but a page that is reloaded in the same moment cuts the writing off. waitForFunction does not wait for an async function */
    for (let i = 0; !await p.evaluate(async () => (JSON.stringify(await LocalFiles.getNote(await Backend.uid(), 'timetable')) || '').includes('גן לדוגמה')); i++) { assert.ok(i < 100, 'the timetable was not kept'); await p.waitForTimeout(50); } await p.reload(); await p.click('[data-tt=gan]'); await shows(p, '#main', /גן לדוגמה/, 'kept');
  },
  async ofek(p) {
    await p.click('[data-ot=jobs]');
    const head = ['ת"ז', 'שם', 'תואר', 'ותק', 'ותק צה"ל (חודשים)', 'גמולי השתלמות', 'כפל תואר', 'שעות משרה', 'אחוז משרה'].map(x => x.replace(/"/g, '""'));
    await p.setInputFiles('#jp', file('pay.csv', [head, ['000000018', 'עובד א', 'BA', 3, 35, 0, 0, 40, 100], ['000000026', 'עובד ב', 'BA', 20, 0, 16, 8.75, 25, 62.5]]));
    await p.setInputFiles('#jo', file('osher.csv', [head, ['000000018', 'עובד א', 'BA', 3, 35, 0, 8.75, 40, 1], ['000000026', 'עובד ב', 'BA', 20, 0, 16, 8.75, 24.9, 0.6225]]));
    await shows(p, '#main', /62\.5%.*62\.25%/, 'the job of the second employee differs');
  },
  async vat(p) {                                          // 1000 in shares of 50, 30 and 20 percent
    await p.fill('#vsp [data-x=total]', '1000');
    const n = await p.locator('#vsp [data-w]').count(); for (let i = n; i < 3; i++) await p.click('#vsp [data-x=add]');
    for (const [i, x] of ['50', '30', '20'].entries()) await p.fill(`#vsp [data-w="${i}"]`, x);
    await shows(p, '#vsp', /500\.00.*300\.00.*200\.00/);
  },
};
for (const [id, run] of Object.entries(TABS)) test('example of a tab: ' + id, async () => {
  const p = await C.newPage();
  try { await p.goto(S.HOME + '#' + id); await p.waitForSelector('#main h1'); await run(p); } finally { await p.close(); }
});

test('a wage after the last published rates is not calculated by the old ones, and a wage of the last year still is', async () => {
  const last = await first.evaluate(() => window.MosditContrib.LAST.year), p = await C.newPage();
  await p.goto(S.HOME + '#vat'); await p.waitForSelector('#va');
  /* only the date in Israel moves: when the whole clock moves, the site asks to sign in again */
  await p.evaluate(day => { const real = Date.prototype.toLocaleDateString; Date.prototype.toLocaleDateString = function (l, o) { return l === 'en-CA' ? day : real.call(this, l, o); }; }, `${last + 1}-01-01`);
  await S.show(p, 'salary');
  assert.equal(await p.inputValue('#cy'), 'next');
  await p.fill('#gr', '10000'); await p.selectOption('#cj', 'teach'); await p.click('#cf');
  assert.equal(await p.inputValue('#e-ni'), ''); await shows(p, '#nl', 'נטו לבנק, לפני ביטוח לאומי ומס בריאות');
  await p.selectOption('#cy', String(last)); await p.click('#cf');
  assert.notEqual(await p.inputValue('#e-ni'), ''); await shows(p, '#nl', 'נטו לבנק');
  await p.close();
});

test('a minus is read in every way that files write it', async () => {
  const p = await C.newPage(); await p.goto(S.HOME + '#mitar'); await p.waitForSelector('#mf');
  const row = v => ['09/2026', 'נושא לדוגמה', v];
  await p.setInputFiles('#mf', file('mitar.csv', [['חודש תחולה', 'תאור נושא', 'יתרת ביצוע החודש'], ...['1,000', '-1', '(20)', '300-', '\u200e-4'].map(row)]));
  await shows(p, '#mbig', '₪675', '1000 - 1 - 20 - 300 - 4');
  /* the other readers of amounts: each gets the same cell and must give the same number */
  const forms = ['-1,234.5', '1,234.5-', '(1,234.5)', '\u22121,234.5', '\u20131234.5', '\u200e-1,234.5', '\u200f1,234.5-\u200e', '\u202a(1,234.5)\u202c', '(-1,234.5)', '\u20aa -1,234.5', '1,234.5- \u20aa'];
  const got = await p.evaluate(cells => {
    const find = (h, names) => { for (const x of names) { const i = h.findIndex(c => String(c).trim() === x); if (i >= 0) return i; } return -1; };
    const read = {
      sign: v => +MosditExport.signed(v),
      balance: v => TrialBalance.parse([['מפתח', 'שם חשבון', 'חובה', 'זכות', 'יתרה'], ['1000', 'בנק', '5000', '', '5000'], ['2000', 'ספק לדוגמה', '', '1234.5', v]], find).accounts.find(a => a.code === '2000').net,
      report: v => FinReport.template([{ name: '', rows: [['סעיף', '2025'], ['מזומנים', v]] }], [['cash', 'מזומנים']]).rows[0].vals[2025],
      bank: v => BankBook.parse([['תאריך', 'תיאור', 'חובה', 'זכות', 'יתרה'], ['01/09/2026', 'העברה', '10', '', v]], { findCol: find, xlDate: () => null }).rows[0].bal,
      ministry: v => MosditMinistries.pays([['01/09/2026', v]], -1, ['date', 'amount'], () => null).rows[0].sum,
      budget: v => -1234.5 - OrgBudget.summary({ frame: v, parts: [], acts: [] }).frame,     // never below zero
    };
    return Object.entries(read).map(([k, f]) => [k, cells.map(v => { try { return f(v); } catch (e) { return String(e.message); } })]);
  }, forms);
  for (const [name, values] of got) assert.deepEqual(values, forms.map(() => -1234.5), name);
  await p.close();
});

test('amounts are cleaned in one place only', () => {
  /* a second cleaning is how a minus was lost. These only keep the text of a field, or refuse what is not a plain number */
  const own = ['exports.js', 'finreport.js', 'notice.js', 'parents.js', 'payments.js', 'people.js', 'requests.js'], fs = require('node:fs'), dir = require('node:path').join(__dirname, '../../assets');
  const found = fs.readdirSync(dir).filter(f => f.endsWith('.js') && /replace\(\/\[[^\]]*₪[^\]]*\]\/g/.test(fs.readFileSync(dir + '/' + f, 'utf8')));
  assert.deepEqual(found.filter(f => !own.includes(f)), [], 'read an amount with MosditExport.signed');
});

test('a saved calculation is kept, opens again, and can be deleted', async () => {
  const p = await C.newPage(); await p.goto(S.HOME + '#loan'); await p.waitForSelector('#lp');
  await p.fill('#lp', '100000'); await p.fill('#lr', '6'); await p.fill('#ln', '12'); await p.locator('#main .res button').first().click();
  await p.waitForSelector('.hist [data-open]'); await p.reload(); await p.waitForSelector('.hist [data-open]');
  await p.fill('#lp', '1'); await p.click('.hist [data-open]'); await shows(p, '#lb', '₪8,606.64');
  await p.click('.hist [data-del]'); await p.getByRole('button', { name: /^(מחיקה|כן)/ }).last().click();
  await p.waitForSelector('.hist [data-open]', { state: 'detached' }); await p.close();
});

test('every calculator in the menu has an example', async () => {
  const missing = (await H.topics(first)).filter(id => !EXAMPLES[id] && !id.startsWith('t-'));
  assert.deepEqual(missing, [], 'add an example with a known result to EXAMPLES in tests/site/calculators.test.js');
});
test('no errors, and no request to another site', () => S.clean());
