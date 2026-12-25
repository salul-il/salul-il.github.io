/* The same file a second time, a corrected file of the same month, a file of another account, and a "no" in the middle (M-223):
   nothing is counted twice, what was typed by hand is not replaced without asking, and the screen says what was added and what
   was changed. The lists that go through intake.js, the timetable and the bank screens have more of this in their own files.
   All the names, numbers and amounts are invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, C, p, user;
before(async () => {
  S = await H.open(); C = await S.context({ acceptDownloads: true });
  user = await S.server.addUser({ modules: await H.modules(S.server) }); await H.organisation(S.server, user, ['expenses']); p = await S.signIn(C, user);
  p.on('dialog', d => d.accept().catch(() => {}));   // leaving a screen with typing in it
});
after(async () => { if (S) await S.stop(); });

const csv = (name, rows) => ({ name, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(c => /[",\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\r\n')) });
const text = async (s = '#main') => (await p.locator(s).first().innerText()).replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ');
const wait = (s, re) => p.waitForFunction(([s, r]) => { const e = document.querySelector(s); return !!e && new RegExp(r).test(e.textContent.replace(/\s+/g, ' ')); }, [s, re.source]);
const note = (k, v) => p.evaluate(async ([k, v]) => { const u = await Backend.uid(); return v ? LocalFiles.setNote(u, k, v) : LocalFiles.getNote(u, k); }, [k, v]);
const fresh = async id => { await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, id); };
/* the question before a file takes the place of what is here: yes, or the link that cancels */
const answer = async yes => { await p.waitForSelector('dialog.sure'); const t = await text('dialog.sure'); await p.click(yes ? 'dialog.sure [data-bk="0"]' : 'dialog.sure .link'); await p.waitForSelector('dialog.sure', { state: 'detached' }); return t; };

test('pupils: the same list adds no one, an empty field is filled, and a field that was corrected by hand waits for a mark', async () => {
  await S.show(p, 'students');
  const HEAD = ['מספר זהות', 'שם', 'כיתה', 'מסלול', 'תאריך לידה'], load = async rows => { await p.setInputFiles('#sx', csv('list.csv', rows)); await p.waitForSelector('#iy'); return text('#sxr'); };
  const list = () => p.evaluate(() => MosditStudents.list().map(s => [s.id, s.name, s.g + '/' + s.p, s.track, s.birth].join('|')));
  await load([HEAD, ['000000018', 'אלון דנה', 'ז1', '', ''], ['', 'ברוש נועם', 'ז1', '1', ''], ['', 'גפן יעל', 'ח2', '1', '']]); await p.click('#iy');
  const first = await list(); assert.equal(first.length, 3);
  /* the same file: also the two without a number are known */
  let t = await load([HEAD, ['000000018', 'אלון דנה', 'ז1', '', ''], ['', 'ברוש נועם', 'ז1', '1', ''], ['', 'גפן יעל', 'ח2', '1', '']]);
  assert.match(t, /חדשים: 0\. כבר ברשימה בלי שינוי, ולא ייכנסו שוב: 3/); assert.ok(await p.locator('#iy').isDisabled()); await p.click('#in'); assert.deepEqual(await list(), first);
  /* a corrected file: one birth date is filled, one number is filled, one class is different, one pupil is new */
  const next = [HEAD, ['000000018', 'אלון דנה', 'ז2', '', '01/02/2014'], ['000000026', 'ברוש נועם', 'ז1', '1', ''], ['', 'גפן יעל', 'ח2', '1', '03/04/2013'], ['', 'דקל שיר', 'ז1', '1', '']];
  t = await load(next); assert.match(t, /חדשים: 1\..*יושלמו ל-2 תלמידים.*שונה ממה שכבר ברשימה: 1.*כיתה: ז1 ← ז2/); await p.click('#iy');
  assert.deepEqual(await list(), ['000000018|אלון דנה|7/1||', '000000026|ברוש נועם|7/1|1|', '|גפן יעל|8/2|1|2013-04-03', '|דקל שיר|7/1|1|']);
  t = await load(next); assert.match(t, /חדשים: 0\./); assert.ok(await p.locator('#iy').isDisabled()); await p.check('[data-idx="0"]'); await p.click('#iy');
  assert.equal((await list())[0], '000000018|אלון דנה|7/2||2014-02-01'); await wait('#toast', /נוספו 0, עודכנו 1/);
  t = await load([HEAD, ['', 'גפן יעל', 'ט1', '1', '']]); assert.match(t, /יש כבר תלמיד בשם הזה בכיתה ח2\. ייווסף תלמיד נוסף/); await p.click('#in'); assert.equal((await list()).length, 4);
  S.clean();
});

test('suppliers: a corrected amount of the same month is not a second payment', async () => {
  await S.show(p, 'payments'); const HEAD = ['שם', 'בנק', 'סניף', 'חשבון', 'סכום', 'אסמכתה'], A = ['ספק אלון', '10', '600', '123456'], B = ['ספק ברוש', '12', '600', '654321'], load = async rows => { await p.click('[data-pt=list]'); await p.setInputFiles('#sx', csv('s.csv', [HEAD, ...rows])); await p.waitForSelector('#iy'); return text('#sxr'); };
  const pays = () => p.evaluate(() => MosditPayments.pays().map(x => [x.name, x.amount, x.ref].join('|')));
  await load([[...A, '1000', ''], [...B, '500', '77']]); await p.click('#iy'); assert.deepEqual(await pays(), ['ספק אלון|1000|', 'ספק ברוש|500|77']);
  let t = await load([[...A, '1000', ''], [...B, '500', '77']]); assert.match(t, /2 תשלומים כבר רשומים/); assert.ok(await p.locator('#iy').isDisabled()); await p.click('#in');
  const next = [[...A, '1200', ''], [...B, '500', '77'], [...B, '300', '78']];
  t = await load(next); assert.match(t, /0 כרטיסים חדשים ו-1 תשלומים.*שונה ממה שכבר רשום בחודש הזה: 1.*ספק אלון ₪1,000\.00 ₪1,200\.00/); await p.click('#iy');
  assert.deepEqual(await pays(), ['ספק אלון|1000|', 'ספק ברוש|500|77', 'ספק ברוש|300|78']);
  await load(next); assert.ok(await p.locator('#iy').isDisabled()); await p.selectOption('[data-ix="0"]', 'r'); await p.click('#iy');
  assert.deepEqual(await pays(), ['ספק אלון|1200|', 'ספק ברוש|500|77', 'ספק ברוש|300|78']);
  await load([[...A, '90', '']]); await p.selectOption('[data-ix="0"]', 'a'); await p.click('#iy'); assert.equal((await pays()).filter(x => x.startsWith('ספק אלון')).length, 2);
  /* one that is already in a file for the bank keeps its amount */
  assert.equal(await p.evaluate(() => { const c = [{ key: 'a', id: '', name: 'ספק אלון', bank: '10', branch: '600', account: '123456' }]; return MosditPayments.plan([{ name: 'ספק אלון', amount: '7' }], c, [{ key: 'x', sid: 'a', month: '2026-12', amount: '5', ref: '', filed: '2026-12-01' }], '2026-12', '2026-12-24').diff[0].shut; }), true);
  S.clean();
});

test('parents: a payment of the same day with another amount replaces only when it is marked', async () => {
  await note('parents', [{ id: 's1', name: 'מוסד לדוגמה', year: 'תשפ״ז', kids: [{ id: 'a', name: 'אלמוג דניאל', cls: 'ז1', parent: '' }], over: {}, pays: [{ id: 'p1', kid: 'a', date: '2026-10-05', ag: 30000, how: 'מזומן', c: '' }, { id: 'p2', kid: 'a', date: '2026-10-06', ag: 20000, how: 'העברה בנקאית', c: '', b: 'k' }], charges: [{ id: 'h', name: 'שכר לימוד', type: 'שכר לימוד', ag: 90000, due: '2026-09-10', n: 1, cls: '' }] }]);
  await fresh('parents'); const read = rows => p.evaluate(rows => { const s = MosditParents.data().then ? null : MosditParents.data(); return s; }, rows).then(() => p.evaluate(async rows => { const s = (await LocalFiles.getNote(await Backend.uid(), 'parents'))[0], r = MosditParents.readPays(s, rows, { xlDate: () => null }); return { add: r.add.length, same: r.same, diff: r.diff.map(x => [x.o.id, x.o.ag, x.o.how, x.why]) }; }, rows));
  const row = (date, amount, how) => ({ full: 'אלמוג דניאל', date, amount, how });
  assert.deepEqual(await read([row('05/10/2026', '300', 'מזומן')]), { add: 0, same: 1, diff: [] });
  const x = await read([row('05/10/2026', '350', '')]); assert.equal(x.add, 0); assert.deepEqual(x.diff[0].slice(0, 3), ['p1', 35000, 'מזומן']); assert.match(x.diff[0][3], /יחליף תשלום שרשום באותו תאריך: 300 ₪/);
  assert.equal((await read([row('05/10/2026', '350', 'אשראי')])).add, 1, 'cash and a card on one day are two payments');
  assert.equal((await read([row('05/10/2026', '300', 'מזומן'), row('05/10/2026', '50', 'מזומן')])).add, 1, 'both are in the file');
  assert.equal((await read([row('06/10/2026', '210', '')])).add, 1, 'what came from the bank is not replaced');
  await p.locator('#main .btabs button', { hasText: 'תשלומים' }).first().click(); const f = csv('p.csv', [['שם', 'תאריך', 'סכום'], ['אלמוג דניאל', '05/10/2026', '350']]);
  await p.setInputFiles('#yi-f', f); await p.waitForSelector('#yi-y'); assert.ok(await p.locator('#yi-y').isDisabled()); await p.check('[data-qd="0"]'); await p.click('#yi-y');
  await p.waitForSelector('#yi-u'); await p.waitForTimeout(500); assert.deepEqual((await note('parents'))[0].pays.map(x => [x.id, x.ag, x.how]), [['p1', 35000, 'מזומן'], ['p2', 20000, 'העברה בנקאית']]);
  await p.click('#yi-u'); await p.waitForTimeout(500); assert.equal((await note('parents'))[0].pays[0].ag, 30000); S.clean();
});

/* SACAL and MUCARIM keep the places that the budget screen reads by */
const sacal = (name, rows) => csv(name, [['מחוז'], ...rows].map((r, i) => i ? (() => { const o = Array(21).fill(''); Object.assign(o, { 10: r[0], 11: r[1], 12: '1', 15: r[2], 16: r[3], 17: '100', 20: r[2] * r[3] * 100 }); return o; })() : Object.assign(Array(21).fill('x'), { 10: 'חודש תחולה' })));
test('budget: hours that were typed stay with the second file and with a corrected one, and not with another month', async () => {
  await S.show(p, 'budget'); const hours = () => p.$$eval('[data-h]', x => x.map(i => i.dataset.h + '=' + i.value));
  await p.setInputFiles('#bs', sacal('111_9_2026_SACAL.csv', [['01/09/2026', '0701', 20, 2], ['01/09/2026', '0801', 10, 3]])); await p.waitForSelector('[data-h]');
  await p.fill('[data-h="0701|1"]', '2.5'); await p.fill('[data-h="0801|1"]', '4');
  const muc = Array(18).fill(''); Object.assign(muc, { 1: '01/09/2026', 6: 35, 8: 'רכיב', 11: 1, 13: 1000, 14: 1000 });
  await p.setInputFiles('#bm', csv('111_9_2026_MUCARIM.csv', [Array(18).fill('x'), muc])); await wait('#bmt', /רכיב/); assert.deepEqual(await hours(), ['0701|1=2.5', '0801|1=4']); await wait('#bopen', /מה ששיניתם בטבלאות נשאר/);
  await p.setInputFiles('#bs', sacal('111_9_2026_SACAL.csv', [['01/09/2026', '0701', 22, 2]])); await wait('#bopen', /נשארו 1 מתוך 2/); assert.deepEqual(await hours(), ['0701|1=2.5']);
  await p.setInputFiles('#bs', sacal('222_9_2026_SACAL.csv', [['01/09/2026', '0701', 22, 2]])); await wait('#bopen', /חודש או מוסד אחר/); assert.deepEqual(await hours(), ['0701|1=2']); assert.match(await text('#bmix'), /שני מוסדות/);
  S.clean();
});

test('components: a calculation that is loaded again, under any name, is counted once', async () => {
  await S.show(p, 'budget'); await p.click('[data-bt=parts]');
  const HEAD = ['חודש חישוב', 'חודש תחולה', 'סמל מוטב', 'סמל מוסד', 'שם מוסד', 'קוד נושא', 'נושא', 'מספר יחידות', 'עלות', 'סכום מחושב', 'הפרש מחושב', 'תאור יחידה'], f = (name, calc, sum, inst = '111') => csv(name, [HEAD, [calc, '09/2026', '1' + inst, inst, 'גן ' + inst, '343', 'שילוב', '10', sum / 10, sum, sum, 'שעות']]);
  const big = () => text('.res .big'), load = async (x, re) => { await p.setInputFiles('#cf', x); await wait('#main [role=status]', re); };
  await load(f('a.csv', '09/2026', 1000), /קבצים שנקראו: a\.csv/); assert.equal(await big(), '₪1,000.00');
  await load(f('copy.csv', '09/2026', 1000), /copy\.csv כבר נטען, ולא נספר שוב/); assert.equal(await big(), '₪1,000.00');
  await load(f('a.csv', '09/2026', 1100), /a\.csv החליף את החישוב של 09\/2026 שנטען קודם/); assert.equal(await big(), '₪1,100.00');
  await load(f('b.csv', '09/2026', 500, '222'), /קבצים שנקראו: a\.csv, b\.csv/); assert.equal(await big(), '₪1,600.00');
  await load(f('oct.csv', '10/2026', 1200), /oct\.csv/); assert.equal(await big(), '₪1,700.00', 'the later calculation of the first one, and the other one'); S.clean();
});

test('saved reports: the same file for the same month is kept once', async () => {
  await S.show(p, 'budget'); await p.click('[data-bt=files]'); const f = csv('דוח.csv', [['א', 'ב'], ['1', '2']]), count = () => p.locator('[data-lfd]').count();
  const save = async (x, mo) => { await p.fill('#lfm', mo); await p.setInputFiles('#lff', x); await p.click('#lfs'); };
  await save(f, '2026-09'); await wait('#lfl', /דוח\.csv/); await save({ ...f, name: 'עותק.csv' }, '2026-09'); await wait('#toast', /כבר שמור.*בשם דוח\.csv/); assert.equal(await count(), 1);
  await save(f, '2026-10'); await p.waitForFunction(() => document.querySelectorAll('[data-lfd]').length === 2);
  await save(csv('דוח.csv', [['א', 'ב'], ['1', '3']]), '2026-09'); await p.waitForFunction(() => document.querySelectorAll('[data-lfd]').length === 3); S.clean();
});

test('audit: a cost report that is attached again is not summed again', async () => {
  await S.show(p, 'audit'); await p.fill('#aun', 'עמותה לדוגמה'); await p.fill('#auno', '580000008'); await p.click('#aunew [type=submit]'); await p.waitForSelector('#aufs');
  const f = csv('דוח עלות שכר 01-2026.csv', [['דוח עלות שכר לחודש 01/2026'], ['שם עובד', 'מספר זהות', 'ברוטו', 'עלות מעסיק'], ['עובד א', '000000018', '1000', '1300']]);
  const rows = () => p.evaluate(() => document.querySelectorAll('.aufl [data-fd]').length), say = async re => p.waitForFunction(r => new RegExp(r).test(document.querySelector('#main').textContent), re.source);
  const id = await p.locator('[data-fa]').first().getAttribute('data-fa'), again = async () => p.setInputFiles(`[data-fa="${id}"]`, f);
  await again(); await say(/נקרא קובץ אחד\./); assert.equal(await rows(), 1); await again(); await say(/קובץ אחד כבר היה מצורף, ולא נוסף שוב/); assert.equal(await rows(), 1);
  await p.setInputFiles(`[data-fa="${id}"]`, { ...f, buffer: Buffer.from(f.buffer.toString().replace('1300', '1400')) }); await p.waitForFunction(() => document.querySelectorAll('.aufl [data-fd]').length === 2); S.clean();
});

test('bank: a page of the same account does not become a second account, and another account is not joined', async () => {
  await note('cash', { accounts: [], plan: [], commits: [], end: 'cal', parents: false, rate: '100', supp: false, suppDay: '10' }); await fresh('banktrial');
  const page = l => csv('bank.csv', [['תאריך', 'תיאור', 'חובה', 'זכות', 'יתרה'], ...l]), J = [['15/01/2026', 'משרד החינוך', '', '9000', '10000'], ['16/01/2026', 'שכירות', '2000', '', '8000'], ['17/01/2026', 'חשמל', '500', '', '7500'], ['18/01/2026', 'תרומה', '', '100', '7600']];
  await p.setInputFiles('#bt-u', page(J)); await wait('#bt-m', /4 תנועות/); await p.setInputFiles('#bt-u', page(J)); await wait('#bt-m', /כל התנועות כבר היו, ולא נוספו שוב, לחשבון „חשבון 1”/);
  assert.match(await text('.res'), /הכנסות ₪9,100\.00/); await p.setInputFiles('#bt-u', page([...J, ['19/01/2026', 'תרומה', '', '400', '8000']])); await wait('#bt-m', /תנועה חדשה אחת מתוך 5/); assert.match(await text('.res'), /הכנסות ₪9,500\.00/);
  /* the bank screen: a sheet without headings carries the number of the account */
  await S.show(p, 'cash'); await p.evaluate(() => { const b = [...document.querySelectorAll('#main .btabs button')].find(x => /בנק|חשבונות/.test(x.textContent)); b.click(); });
  await p.fill('#can', 'עו״ש'); await p.click('#ca [type=submit]'); await p.waitForSelector('[data-f=file]');
  const own = (n, m) => csv('own.csv', [1, 2, 3, 4, 5, 6].map(d => [n, '20200' + d, 'העברה', String(d), `${d + 12}/0${m}/2026`, String(d * 100), String(10000 + 100 * d * (d + 1) / 2)]));
  await p.setInputFiles('[data-f=file]', own('12600111', 1)); await wait('[data-m]', /6 תנועות חדשות מתוך 6/); await p.setInputFiles('[data-f=file]', own('12600111', 1)); await wait('[data-m]', /0 תנועות חדשות מתוך 6/);
  await p.setInputFiles('[data-f=file]', own('12600999', 2)); await wait('[data-m]', /לא נקלט\. הקובץ הוא של חשבון 12600999, וכאן נקלטו תנועות של חשבון 12600111/); S.clean();
});

test('a file that would replace what was typed asks first, and a "no" changes nothing', async () => {
  /* workers of a vacation */
  await S.show(p, 'vacation'); await p.locator('#main .btabs button').nth(1).click(); await p.waitForSelector('#rf'); await p.fill('[data-w="0"][data-k="name"]', 'עובד שהוקלד'); await p.fill('[data-w="0"][data-k="hours"]', '7');
  const W = csv('w.csv', [['שם המורה', 'מספר שעות עבודה'], ['עובד א', '5'], ['עובד ב', '6']]), names = () => p.$$eval('[data-w][data-k="name"]', x => x.map(i => i.value).filter(Boolean));
  await p.setInputFiles('#rf', W); assert.match(await answer(false), /בטבלה עובד אחד, שהוקלד או שונה כאן\. מספר העובדים בקובץ: 2/); assert.deepEqual(await names(), ['עובד שהוקלד']);
  await p.setInputFiles('#rf', W); await answer(true); await p.waitForFunction(() => document.querySelectorAll('[data-w][data-k="name"]').length === 2); await p.setInputFiles('#rf', W); await wait('#toast', /נטענו 2/); assert.deepEqual(await names(), ['עובד א', 'עובד ב']);
  /* the profile of Ofek: the planned grade goes over to the same teacher */
  await fresh('ofek'); const R = (a, b) => csv('o.csv', [['שם משפחה', 'שם פרטי', 'ותק לחישוב פרופיל', 'דרגה ברפורמה', 'דרגת השכלה', 'היקף משרה במוסד'], ['אלון', 'דנה', a, '3', 'BA', '1'], ['ברוש', 'נועם', b, '4', 'BA', '0.5']]), plan = () => p.$$eval('#ot [data-k="plan"]', x => x.map(i => i.value));
  await p.setInputFiles('#of', R(5, 9)); await wait('#om', /נטענו 2 שורות/); await p.selectOption('#ot [data-i="0"][data-k="plan"]', '4'); await p.setInputFiles('#of', R(6, 10)); await wait('#om', /הדרגות המתוכננות נשארו/); assert.deepEqual(await plan(), ['4', '4']);
  await p.fill('#ot [data-i="1"][data-k="sen"]', '12'); await p.setInputFiles('#of', R(6, 10)); await answer(false); assert.equal(await p.inputValue('#ot [data-i="1"][data-k="sen"]'), '12');
  /* a backup of the timetable */
  await note('timetable', { v: 1, cur: 'v1', versions: [{ id: 'v1', from: '2026-09-01', year: 2027, hours: [8, 8, 8, 8, 8, 0], staff: [{ id: 'w1', name: 'עובד שהוקלד', table: '0', gm: [] }], classes: [], slots: {} }] }); await fresh('timetable'); await p.click('[data-tt=file]');
  const keep = await note('timetable'), other = JSON.parse(JSON.stringify(keep)); other.versions[0].staff[0].name = 'עובד מהגיבוי'; const J = d => ({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(d)) });
  await p.setInputFiles('#fu', J(other)); assert.match(await answer(false), /מספר הגרסאות שיש כאן: 1, ובגיבוי: 1/); await wait('#fm', /הטעינה בוטלה/); assert.equal((await note('timetable')).versions[0].staff[0].name, 'עובד שהוקלד');
  await p.setInputFiles('#fu', J(other)); await answer(true); await wait('#toast', /הגיבוי נטען/); await p.waitForTimeout(500); assert.equal((await note('timetable')).versions[0].staff[0].name, 'עובד מהגיבוי');
  S.clean();
});

test('the sample institution: a report is kept once there too', async () => {
  const d = await p.context().newPage(); await d.goto(S.HOME + '?demo=1#dashboard'); await d.waitForSelector('.demobar'); await d.waitForSelector('#main h1'); await S.loaded(d); await S.show(d, 'budget'); await d.click('[data-bt=files]');
  const f = sacal('111_9_2026_SACAL.csv', [['01/09/2026', '0701', 20, 2]]);
  for (const [say, n] of [[/./, 1], [/כבר שמור/, 1]]) { await d.fill('#lfm', '2026-08'); await d.setInputFiles('#lff', f); await d.click('#lfs'); await d.waitForFunction(([s, k]) => new RegExp(s).test(document.querySelector('#toast').textContent) && document.querySelectorAll('#lfl .panel tr').length >= k, [say.source, n]); assert.equal(await d.evaluate(async () => (await LocalFiles.list('demo')).filter(x => x.month === '2026-08').length), n); }
  await d.close(); S.clean();
});

test('scenarios and absences: the amounts that are written, and the whole list, are not replaced without a yes', async () => {
  await fresh('scenarios'); const b = k => p.locator(`#main [data-s="base.${k}"]`), f = sacal('111_9_2026_SACAL.csv', [['01/09/2026', '0701', 20, 2]]);
  await b('students').fill('30'); await b('per').fill('5000'); await p.evaluate(() => document.querySelector('#sf').closest('details').open = true);
  await p.setInputFiles('#sf', f); assert.match(await answer(false), /רשום עכשיו: 30 תלמידים, 5,000 ₪ לתלמיד\. לפי הקובץ: 20 תלמידים, 2,400 ₪/); assert.equal(await b('students').inputValue(), '30');
  await p.setInputFiles('#sf', f); await answer(true); await p.waitForFunction(() => document.querySelector('#main [data-s="base.students"]').value === '20'); await p.evaluate(() => document.querySelector('#sf').closest('details').open = true);
  await p.setInputFiles('#sf', f); await p.waitForTimeout(300); assert.equal(await p.locator('dialog.sure').count(), 0, 'the same file again has nothing to ask');

  await note('timetable', { v: 1, cur: 'v1', versions: [{ id: 'v1', from: '2026-09-01', year: 2027, hours: [8, 8, 8, 8, 8, 0], staff: [{ id: 'w1', name: 'עובד א', table: '0', gm: [] }], classes: [], slots: {} }] });
  const abs = to => ({ v: 1, rows: [{ id: 'r1', who: 'w1', from: '2026-12-01', to, why: '', st: '' }], covers: {}, ext: [], off: [], nos: {} }); await note('absence', abs('2026-12-01')); await fresh('absence'); await p.click('[data-ab=set]');
  const sealed = await p.evaluate(d => MosditPayments.seal(MosditAbsence.clean(d), 'Sisma-Bduya-9', 'mosdit-absence'), abs('2026-12-03')), g = { name: 'a.mosdit', mimeType: 'application/octet-stream', buffer: Buffer.from(sealed) }, end = async () => { await p.waitForTimeout(400); return (await note('absence')).rows[0].to; };
  await p.fill('#fp', 'Sisma-Bduya-9'); await p.setInputFiles('#fu', g); assert.match(await answer(false), /מספר ההיעדרויות שרשומות כאן: 1, ובגיבוי: 1/); assert.equal(await end(), '2026-12-01');
  await p.fill('#fp', 'Sisma-Bduya-9'); await p.setInputFiles('#fu', g); await answer(true); await wait('#toast', /הגיבוי נטען/); assert.equal(await end(), '2026-12-03'); S.clean();
});

test('an invoice does not replace what was typed before the file was chosen', { skip: H.BROWSER !== 'chromium' && 'no PDF in this browser' }, async () => {
  const q = await C.newPage(); await q.setContent('<div dir="rtl" style="font:20px Arial"><p>דפוס הדוגמה בע"מ</p><p>תאריך: 14/12/2026</p><p>חשבונית מס מספר 20418</p><p>סה"כ לתשלום: 1,770.00</p></div>'); const buffer = await q.pdf(); await q.close();
  await fresh('expenses'); await p.locator('#main [data-t=expense]').click(); await p.waitForSelector('#rf #ff'); await p.fill('#fv', '1500');
  await p.setInputFiles('#ff', { name: 'i.pdf', mimeType: 'application/pdf', buffer }); await wait('#fm', /זוהה/);
  assert.equal(await p.inputValue('#fv'), '1500'); assert.equal(await p.inputValue('#fx'), '20418'); assert.match(await text('#fm'), /מה שהקלדתם לא הוחלף, ובמסמך כתוב אחרת: ₪1,770\.00/); S.clean();
});
