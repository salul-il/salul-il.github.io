/* What another program finds in the files that leave the site: an amount is a number that can be added up, a date is a date,
   an identity number and a bank account are text, and a wide or a cut list says so. All the data is invented.
   The rows are caught on their way into the file. That rows become a right Excel file is checked in exports.test.js.
   FILES_OUT=<folder> also keeps the files themselves, to be opened in another program. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), H = require('./harness.js');
const KEEP = process.env.FILES_OUT; let S, C, first, kept = 0;
before(async () => {
  S = await H.open(); C = await S.context({ acceptDownloads: true });
  first = await S.signIn(C, await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] }));
});
after(async () => { if (S) await S.stop(); });

/* a page whose tables are kept in window.out, on their way to the file */
async function open(id) {
  const p = await C.newPage(); await p.goto(S.HOME + '#' + id); await p.waitForSelector('#main h1'); await S.loaded(p); await S.settle(p);
  if (KEEP) p.on('download', d => d.saveAs(path.join(KEEP, `${++kept} ${d.suggestedFilename()}`)));
  await p.evaluate(keep => { const X = MosditExport; window.out = []; window.MosditExport = { ...X, file: o => { out.push(o.table || o.sheets); return keep ? X.file(o) : Promise.resolve(true); } }; }, !!KEEP);
  return p;
}
const next = async (p, press) => { const n = await p.evaluate(() => out.length); await press(); await p.waitForFunction(n => out.length > n, n); if (KEEP) await p.waitForTimeout(500); return p.evaluate(n => JSON.parse(JSON.stringify(out[n])), n); };
/* no cell that a person reads as an amount may be text, because Excel does not add up text */
const asText = t => t.flat().filter(v => typeof v === 'string' && /^-?[₪\d][\d,]*\.\d{1,2}$|^-?\d{1,3}(,\d{3})+$/.test(v.replace(/[\u200e\u200f]/g, '')));
const column = (t, name) => { const i = t[0].indexOf(name); assert.ok(i >= 0, name + ' in ' + t[0].join(', ')); return t.slice(1).map(r => r[i]); };
const csv = (name, rows) => ({ name, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n')) });

test('no screen writes a rounded amount as text into a file', () => {
  const dir = path.join(path.resolve(process.env.SITE || path.join(__dirname, '../..')), 'assets');
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.js'))) fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((l, i) => {
    const at = l.search(/\btable[:=]\s*\[/); if (at >= 0) assert.ok(!l.slice(at).includes('.toFixed('), `${f}:${i + 1}: amounts in a table go out as numbers`); });
});

test('an expense that is divided: the shares are numbers and add up to the whole', async () => {
  const p = await open('vat');
  await p.fill('#vsp [data-x=total]', '1000'); await p.fill('#vsp [data-w="0"]', '33.3'); await p.fill('#vsp [data-w="1"]', '66.7');
  const t = await next(p, () => p.click('#vsp [data-x=csv]'));
  assert.deepEqual(column(t, 'סכום'), [333, 667, 1000]); await p.close();
});

test('the report of a vacation: the hour the long day ended is a column only where it is asked for', async () => {
  const p = await open('vacation'), end = 'סיום שעת הפעלה יוח"א אוטיסטים'; await p.click('[data-tab=report]'); await p.fill('#vrate', '100');
  const cell = (i, k) => p.locator(`[data-w="${i}"][data-k="${k}"]`); assert.equal(await cell(0, 'end').count(), 0); assert.ok(await p.locator('#rlh').isHidden());
  for (const [k, v] of [['name', 'עובד א'], ['id', '000000018'], ['hours', '12.5']]) await cell(0, k).fill(v);
  let t = await next(p, () => p.click('#rcsv')); assert.equal(t[0].length, 6); assert.deepEqual(t.at(-1), ['סה"כ', '', '', '', 12.5, 1250]);
  await p.check('#rlate'); assert.match(await p.locator('#rwarn').innerText(), /חסרה שעת סיום/); assert.equal(await cell(0, 'name').inputValue(), 'עובד א');
  await cell(0, 'end').fill('16:30'); assert.doesNotMatch(await p.locator('#rwarn').innerText(), /חסרה שעת סיום/);
  t = await next(p, () => p.click('#rcsv')); assert.deepEqual(column(t, end), ['16:30', '']); assert.ok(t.every(r => r.length === 7));
  /* from a file: as text, as Excel keeps an hour (16:45 is 0.697916...), and a value that is not an hour */
  await p.reload(); await p.waitForSelector('[data-tab=report]'); await S.settle(p); await p.click('[data-tab=report]');
  await p.setInputFiles('#rf', csv('w.csv', [['שם המורה', 'מספר שעות עבודה', end], ['עובד א', '5', '16:00:00'], ['עובד ב', '6', '0.697916666666667'], ['עובד ג', '7', '25:10'], ['עובד ד', '7', 'לא']]));
  await cell(3, 'end').waitFor(); assert.ok(await p.isChecked('#rlate')); assert.deepEqual(await p.$$eval('[data-k=end]', x => x.map(i => i.value)), ['16:00', '16:45', '', '']);
  await p.close();
});

/* the Ministry's files, with the columns that the budget screen reads by their titles */
const MUC = ['חודש חישוב', 'חודש תחולה', 'סמל מוטב', 'שם מוטב', 'סמל מוסד', 'שם מוסד', 'קוד נושא', 'א', 'נושא', 'ב', 'ג', 'מספר יחידות', 'ד', 'עלות', 'סכום מחושב', 'הפרש מחושב', 'ה', 'תאור יחידה'];
const muc = (m, inst, code, topic, units, cost, unit) => [m, m, inst, 'x', inst, 'גן ' + inst, code, '', topic, '', '', units, '', cost, units * cost, units * cost, '', unit];
const SAC = ['חודש חישוב', 'סמל מוסד', 'שם מוסד', 'סוג כיתה', 'חודש תחולה', 'מקבילה/כיתה', 'מסלול', 'מגמה', '(1) מספר תלמידים', '(2) שעות לתלמיד', '(3) עלות שעה שבועית', 'סכום מחושב'];

test('one component of the budget by month: the units, the cost and the amount of every month', async () => {
  const p = await open('budget'); await p.click('[data-bt=parts]');
  await p.setInputFiles('#cf', csv('m.csv', [MUC, muc('09/2026', '111', '343', 'שילוב', 10.1, 100.33, 'שעות'), muc('09/2026', '222', '343', 'שילוב', 0.2, 100.33, 'שעות'), muc('10/2026', '111', '343', 'שילוב', 7, 100.33, 'שעות')]));
  await p.waitForSelector('#cx'); const t = await next(p, () => p.click('#cx'));
  assert.deepEqual(asText(t), []); assert.deepEqual(column(t, 'סכום').filter(Boolean), [1033.4, 702.31]);
  assert.deepEqual(column(t, 'סך היחידות').filter(Boolean).map(v => Math.round(v * 1e6) / 1e6), [10.3, 7]); await p.close();
});

test('the value of a move to another track: a month and a year as numbers, with a total', async () => {
  const p = await open('students'); await p.click('[data-st=track]');
  const s = (cls, trk, n, h) => ['09/2026', '111', 'x', '', '09/2026', cls, trk, '9999', n, h, 250.55, Math.round(n * h * 250.55 * 100) / 100];
  await p.setInputFiles('[data-tf=S]', csv('s.csv', [SAC, s('0901', '1', 30, 1.5), s('0901', '7', 3, 2.75)]));
  await p.waitForFunction(() => /נטען/.test(document.querySelector('[data-tf=S]').parentNode.textContent));
  await p.setInputFiles('[data-tf=M]', csv('m.csv', [MUC, muc('09/2026', '111', '35', 'השתלמות', 40, 18.77, 'שכל"מ')]));
  await p.waitForFunction(() => /נטען/.test(document.querySelector('[data-tf=M]').parentNode.textContent));
  for (const [k, v] of [['cls', '0901'], ['from', '1'], ['to', '7'], ['n', '4']]) {
    const i = p.locator(`[data-tr="0"][data-k=${k}]`); await (await i.evaluate(e => e.tagName) === 'SELECT' ? i.selectOption(v) : i.fill(v)); await i.dispatchEvent('change'); await p.waitForTimeout(80);
  }
  const t = await next(p, () => p.click('#tx')), one = Math.round(1.25 * (250.55 + 18.77) * 100) / 100;
  assert.deepEqual(asText(t), []); assert.deepEqual(column(t, 'לחודש לתלמיד'), [one, '']); assert.deepEqual(column(t, 'לחודש'), [1346.6, 1346.6]); await p.close();
});

test('payroll against the yearly report: hours are numbers and the share of a job is a percentage', async () => {
  const p = await open('ofek'); await p.click('[data-ot=jobs]');
  const head = ['מספר זהות', 'שם', 'תואר', 'ותק צה"ל', 'שעות משרה', 'אחוז משרה'];
  await p.setInputFiles('#jp', csv('p.csv', [head, ['000000018', 'עובד א', 'BA', 1030, 40, 100], ['000000026', 'עובד ב', 'BA', 0, 25, 62.5]]));
  await p.waitForFunction(() => /נקראו/.test(document.querySelector('#jp').parentNode.textContent));
  await p.setInputFiles('#jo', csv('o.csv', [head, ['000000018', 'עובד א', 'BA', 1045.5, 40, 100], ['000000026', 'עובד ב', 'MA', 0, 24.9, 62.25]]));
  await p.waitForFunction(() => /נקראו/.test(document.querySelector('#jo').parentNode.textContent));
  const t = await next(p, () => p.click('#jx')), row = f => t.find(r => r[2].startsWith(f)).slice(1, 5);
  assert.deepEqual(row('ותק צה'), ['000000018', 'ותק צה"ל (חודשים)', 1030, 1045.5]); assert.deepEqual(row('שעות'), ['000000026', 'שעות משרה', 25, 24.9]);
  assert.deepEqual(row('אחוז'), ['000000026', 'אחוז משרה', '62.5%', '62.25%']); assert.deepEqual(row('תואר').slice(2), ['BA', 'MA']); await p.close();
});

test('deposits to the funds: agorot become shekels, as numbers', async () => {
  const p = await C.newPage(); await p.goto(S.HOME + '?demo=1#funds'); await p.waitForSelector('.demobar'); await p.waitForSelector('#main h1'); await S.loaded(p);
  await p.evaluate(() => { const X = MosditExport; window.out = []; window.MosditExport = { ...X, file: async o => { out.push(o.table); return true; } }; });
  const t = await next(p, () => p.click('#fx')), sums = column(t, 'הופקד').filter(v => v !== '');
  assert.ok(t.length > 1); assert.deepEqual(asText(t), []); assert.ok(sums.every(v => typeof v === 'number') && column(t, 'דווח').some(v => v > 0));
  await p.close();
});

/* what the server gives for one institution: the encrypted screens are off in these tests, so their answers are written here */
const ALL = {
  team: [{ id: 'a', rev: 1, data: { name: 'רחל דוגמה', phone: '0500000000', zip: '0123456', sen: '7.5', edu: 'ba', job: 'x', start: '2026-09-01', last: {} }, hidden: { idn: '000000018', scope: '62.5', gross: '9000.50', base: '8000' } }],
  payees: [{ id: 'a', rev: 1, data: { name: 'ספק לדוגמה', kind: 'supplier', last: {} }, hidden: { id: '580000008', bank: '012', branch: '001', account: '0012345' } }],
  transfers: [{ id: 'a', rev: 1, data: { name: 'ספק לדוגמה', month: '2026-12', amount: '1234.50', ref: '00123', filed: '2026-12-10', paid: '2026-12-11', bk: '1', bd: '2026-12-12', ba: '123400', last: {} }, hidden: { id: '580000008', bank: '12', branch: '001', account: '0012345', iban: '' } }],
  budgets: [{ id: 'a', rev: 1, data: { name: 'תשפ״ז', frame: '100000.40' }, hidden: { parts: [{ name: 'אחזקה', amount: '5000' }], acts: [{ id: '1', cat: 'טיול', name: 'צפון', part: 'אחזקה', items: [{ name: 'אוטובוס', supplier: 'ספק', plan: '1500.5', actual: '' }] }] } }],
  forecasts: [{ id: 'a', rev: 1, data: { name: 'plan', year: '2027' }, hidden: { base: { students: '120', per: '9000.25' }, src: {}, list: [{ id: 's1', name: 'פחות תלמידים', stu: ['-10', '-5', '0'], cut: ['-1500.50', '', ''] }] } }],
  banks: [{ id: 'a', rev: 1, data: { name: 'accounts' }, hidden: { accounts: [{ id: 'b1', name: 'עו״ש', line: 0, bal: 1500.5, date: '2026-12-20' }], end: 'school' } }, { id: 'b', rev: 1, data: { name: 'plan' }, hidden: { plan: [{ id: 'l1', dir: 'out', kind: 'rent', name: 'שכירות', amount: '4200.70', freq: 'm', day: 1, from: '2026-09-01', to: '', step: 1, src: '' }] } }],
  fees: [{ id: 'a', rev: 1, data: { name: 'set1', title: 'הורים', year: 'תשפ״ז' }, hidden: { kids: [{ id: 'k1', name: 'תלמיד א', cls: 'ז1', parent: 'הורה' }], charges: [{ id: 'c1', name: 'טיול', type: 'רשות', ag: 45050, due: '2026-12-01', n: 1, cls: '' }], over: {} } }, { id: 'b', rev: 1, data: { name: 'set1/2026-12', month: '2026-12' }, hidden: { pays: [{ id: 'p1', kid: 'k1', c: 'c1', date: '2026-12-05', ag: 20025, how: 'cash' }] } }],
};
test('everything of an institution in one file: amounts add up, dates are dates, and choices have their Hebrew names', async () => {
  const p = await open('dashboard'), T = {};
  await p.evaluate(async ALL => {
    const orgs = Object.keys(ALL).map(module => ({ id: 'org', name: 'מוסד לדוגמה', code: '123456', module, can_write: true, manages: true }));
    window.Backend = { ...Backend, vaultState: async () => ({ on: true, need_2fa: false, waiting: [], orgs }), vaultCall: async q => ({ rows: ALL[q.module] || [] }), vaultEraseState: async () => null };
    await MosditShared.load();
  }, ALL);
  for (const id of Object.keys(ALL)) {
    await p.evaluate(id => { location.hash = id; }, id); await p.waitForSelector('#vx:enabled', { timeout: 10000 }).catch(async e => { throw new Error(id + ': ' + await p.innerText('#main')); });
    T[id] = await next(p, () => p.click('#vx')); assert.deepEqual(asText(T[id]), [], id); assert.ok(T[id].length > 1, id);
  }
  const at = (id, name, row = 0) => column(T[id], name)[row];
  assert.deepEqual([at('team', 'שכר ברוטו לחודש (₪)'), at('team', 'היקף משרה, %'), at('team', 'ותק בשנים'), at('team', 'תחילת העבודה')], [9000.5, 62.5, 7.5, '01/09/2026']);
  assert.deepEqual([at('team', 'מספר זהות'), at('team', 'טלפון'), at('team', 'מיקוד')], ['000000018', '0500000000', '0123456'], 'numbers that are names keep their zeros');
  assert.deepEqual([at('payees', 'סוג'), at('payees', 'קוד בנק'), at('payees', 'מספר חשבון')], ['ספק', '012', '0012345']);
  assert.deepEqual([at('transfers', 'סכום'), at('transfers', 'הסכום שיצא, אם שונה'), at('transfers', 'אסמכתה'), at('transfers', 'שולם'), at('transfers', 'סניף')], [1234.5, 1234, '00123', '11/12/2026', '001']);
  assert.deepEqual(column(T.budgets, 'תקציב או מתוכנן'), [100000.4, 5000, 1500.5]);
  assert.ok(T.forecasts.flat().includes(9000.25) && T.forecasts.some(r => r.slice(3).join() === '-10,-5,0' && r.slice(3).every(v => typeof v === 'number')), JSON.stringify(T.forecasts));
  assert.deepEqual(column(T.banks, 'סכום'), [1500.5, 4200.7]); assert.deepEqual(column(T.fees, 'סכום').filter(v => v !== ''), [450.5, 200.25]);
  await p.close();
});

test('a copy for somebody who leaves: the time of every line is a real time, and the amount a number', async () => {
  const p = await open('dashboard');
  const r = await p.evaluate(() => {
    const at = '2026-12-20T08:05:00Z', t = MosditOrgLeave.toRows({ organizations: [{ id: 'o', name: 'מוסד', kind: 'institution', created_at: at, active: true, modules: [] }], members: [], invites: [], records: [], log: [], sealed: {},
      requests: [{ id: 'q', kind: 'expense', org: 'o', created_at: at, created_by: 'א', status: 'paid', amount: '350.40', data: { title: 'הוצאה' }, steps: [] }] });
    MosditExport.file({ what: 'העתק', name: 'העתק.csv', count: 1, table: t });
    return t.slice(1).map(x => [x[2] instanceof Date, x[6]]);
  });
  if (KEEP) await p.waitForTimeout(500);
  assert.deepEqual(r, [[true, ''], [true, 350.4]]); await p.close();
});

test('a wide table is printed on a few pages with the first columns on each, and a narrow one on one page', async () => {
  const p = await open('vat');
  const at = n => p.evaluate(async n => { const s = await MosditSheet.xlsx([Array(n).fill('כותרת ארוכה'), Array(n).fill(1)]).text(); return [/fitToWidth="(\d+)"/.exec(s)[1], /Print_Titles"[^>]*>([^<]*)</.exec(s)[1]]; }, n);
  assert.deepEqual(await at(5), ['1', "'נתונים'!$1:$1"]);
  const [pages, titles] = await at(39); assert.ok(+pages >= 2 && +pages <= 5, pages); assert.equal(titles, "'נתונים'!$A:$C,'נתונים'!$1:$1"); await p.close();
});

test('a list that the screen cuts: the person is told that the file has only what is shown', async () => {
  const p = await open('parents');
  const add = n => p.evaluate(n => { const x = document.createElement('p'); x.id = 'cut'; x.textContent = n; document.querySelector('#cut')?.remove(); document.querySelector('#main .sec, #main .panel').append(x); }, n);
  await p.evaluate(() => { const t = document.createElement('div'); t.className = 'sec'; t.innerHTML = '<table><thead><tr><th>שם</th></tr></thead><tbody><tr><td>א</td></tr></tbody></table>'; document.querySelector('#main').append(t); });
  const said = async () => { await next(p, async () => { await p.click('.tout > button'); await p.click('.tout [data-out=xlsx]'); }); await p.waitForFunction(() => /הקובץ ירד/.test(document.querySelector('#toast').textContent)); const s = await p.textContent('#toast'); await p.evaluate(() => { document.querySelector('#toast').textContent = ''; }); return s; };
  await add('כל השורות'); assert.equal(await said(), 'הקובץ ירד');
  await add('מוצגים 300 האחרונים.'); assert.equal(await said(), 'הקובץ ירד. יש בו רק השורות שמוצגות במסך, לא כל הרשימה');
  await p.close();
});
