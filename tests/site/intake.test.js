/* Files that take the place of typing: payees, pupils, charges, opening balances, payments, a yearly budget, commitments
   and staff. All the data is invented. For every screen: the example file comes back in and adds nothing, the preview says
   what will not enter and why, nothing changes before the button, the same file again adds nothing, and it can be cancelled. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), H = require('./harness.js');
let S, C;
before(async () => {
  S = await H.open(); C = await S.context({ acceptDownloads: true });
  const user = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] });
  await (await S.signIn(C, user)).close();
});
after(async () => { if (S) await S.stop(); });

const open = async id => { const p = await C.newPage(); await p.goto(S.HOME + '#' + id); await p.waitForSelector('#main h1'); await S.settle(p); return p; };
const file = (name, rows) => ({ name, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n')) });
const pick = async (p, id, rows) => { await p.setInputFiles(`#${id}-f`, file('x.csv', rows)); await p.waitForSelector(`#${id}-n`); };
const text = (p, q) => p.locator(q).innerText();
const preview = (p, id) => text(p, `#${id}-r`);
/* the example is downloaded, and goes back in as it is: its own row is not taken as data */
async function example(p, id, find) {
  const [d] = await Promise.all([p.waitForEvent('download'), p.click(`#${id}-s`)]);
  assert.match(d.suggestedFilename(), /לדוגמה\.xlsx$/);
  await p.setInputFiles(`#${id}-f`, { name: 'x.xlsx', mimeType: 'application/octet-stream', buffer: fs.readFileSync(await d.path()) });
  await p.waitForSelector(`#${id}-n`);
  assert.equal(await p.locator(`#${id}-r .warnline`).count(), 0, 'every column of the example is known');
  assert.match(await preview(p, id), /ייכנסו: 0/); assert.match(await preview(p, id), /שורת הדוגמה שבקובץ לא נכנסת/, 'and says why'); assert.doesNotMatch(await preview(p, id), /לא ייכנסו/);
  for (const k of find) assert.notEqual(await p.locator(`#${id}-r [data-qc="${k}"]`).inputValue(), '', k);
  await p.click(`#${id}-n`);
}

test('payments of parents: pupils, charges, opening balances and payments from files', async () => {
  const p = await open('parents'); await p.fill('#pi', 'מוסד לדוגמה'); await p.fill('#py', 'תשפ״ז'); await p.click('#pn [type=submit]');
  const set = () => p.evaluate(async () => (await MosditParents.data())[0]);
  await example(p, 'ki', ['last', 'first', 'cls', 'parent']);
  const kids = [['שם משפחה', 'שם פרטי', 'כיתה', 'שם ההורה', 'ת"ז'], ['אלון', 'דנה', 'ג1', 'הורה א', '123456782'], ['ברק', 'יואב', 'ג2', '', '1'], ['ברק', 'יואב', 'ג2', '', '1'], ['', '', 'ג2', '', ''], ['סה"כ', '', '', '', '']];
  await pick(p, 'ki', kids); let t = await preview(p, 'ki');
  assert.match(t, /ייכנסו: 2/); assert.match(t, /לא ייכנסו: 2/); assert.match(t, /מופיע פעמיים בקובץ/); assert.match(t, /חסר שם התלמיד/);
  assert.equal((await set()).kids.length, 0, 'nothing before the button');
  await p.click('#ki-y'); assert.deepEqual((await set()).kids.map(k => [k.name, k.cls, k.parent]), [['אלון דנה', 'ג1', 'הורה א'], ['ברק יואב', 'ג2', '']]);
  assert.doesNotMatch(JSON.stringify(await set()), /123456782/, 'an identity number is not taken');
  await p.click('#ki-u'); assert.equal((await set()).kids.length, 0, 'cancelled');
  await pick(p, 'ki', kids); await p.click('#ki-y');
  await pick(p, 'ki', kids); assert.match(await preview(p, 'ki'), /ייכנסו: 0[\s\S]*2 שורות כבר רשומות/); assert.equal(await p.locator('#ki-y').isDisabled(), true);
  /* another parent, and a pupil of the same name in another class, wait for a mark */
  await pick(p, 'ki', [['שם מלא', 'כיתה', 'הורה'], ['אלון דנה', 'ג1', 'הורה ב'], ['ברק יואב', 'ד1', '']]);
  assert.match(await preview(p, 'ki'), /ייכנסו: 0[\s\S]*שונה ממה שכבר רשום: 2/); await p.check('#ki-r [data-qd="0"]'); await p.click('#ki-y');
  assert.deepEqual((await set()).kids.map(k => k.parent), ['הורה ב', '']);

  /* opening balances: 450 owed, 100 in credit. 0 is left out. Again, and with another date: nothing */
  const bal = [['שם מלא', 'יתרת פתיחה'], ['אלון דנה', '450'], ['ברק יואב', '-100'], ['לא קיים', '5'], ['אלון דנה', 'אבג']];
  await pick(p, 'ko', bal); t = await preview(p, 'ko'); assert.match(t, /ייכנסו: 2/); assert.match(t, /לא קיים: לא נמצא/); assert.match(t, /סכום לא תקין/);
  await p.fill('[data-qa=date]', '2026-09-01'); await p.press('[data-qa=date]', 'Tab'); await p.click('#ko-y');
  const accounts = () => p.evaluate(async () => { const s = (await MosditParents.data())[0]; return s.kids.map(k => { const a = MosditParents.account(s, k, '2026-12-24'); return [a.total, a.paid, a.open, a.credit, a.late]; }); });
  assert.deepEqual(await accounts(), [[45000, 0, 45000, 0, 45000], [0, 10000, 0, 10000, 0]]);
  await pick(p, 'ko', bal); assert.match(await preview(p, 'ko'), /ייכנסו: 0[\s\S]*2 שורות כבר רשומות/);
  await pick(p, 'ko', [['שם מלא', 'יתרה'], ['אלון דנה', '-20']]); assert.match(await preview(p, 'ko'), /יחליף את הרשום: חוב 450 ₪/); await p.check('#ko-all'); await p.click('#ko-y');
  assert.deepEqual((await accounts())[0], [0, 2000, 0, 2000, 0], 'the debt became a credit, and is not kept beside it');
  await p.click('#ko-u'); assert.deepEqual((await accounts())[0], [45000, 0, 45000, 0, 45000]);
  /* the encrypted file keeps the opening balance */
  assert.equal(await p.evaluate(async () => { const s = (await MosditParents.data())[0], x = MosditParents.load({ kind: 'parents', sets: JSON.parse(JSON.stringify([s])) })[0]; return MosditParents.account(x, x.kids[0], '2026-12-24').open; }), 45000);

  await p.click('[data-qt=ch]'); await example(p, 'ci0', ['name', 'type', 'amount', 'date', 'n', 'cls']);
  const ch = [['שם החיוב', 'סוג', 'סכום', 'תאריך', 'תשלומים', 'כיתות'], ['טיול', 'תשלומי רשות', '180', '1.3.2027', '', 'ג1'], ['תל"ן', 'תל״ן', '1,200', '10/01/2027', '10', ''], ['מסיבה', 'משהו', '20', '1/2/2027', '', ''], ['א', '', '10', '1/2/2027', '13', ''], ['ב', '', '10', '1/2/2027', '', 'ח9'], ['ג', '', '10', '31/02/2027', '', '']];
  await pick(p, 'ci0', ch); t = await preview(p, 'ci0'); assert.match(t, /ייכנסו: 3/); assert.match(t, /הסוג „משהו” לא מוכר/); assert.match(t, /1 עד 12/); assert.match(t, /ח9/); assert.match(t, /תאריך לא ברור/);
  await p.click('#ci0-y'); assert.deepEqual((await set()).charges.slice(1).map(c => [c.name, c.type, c.ag, c.due, c.n, c.cls]), [['טיול', 'תשלומי רשות', 18000, '2027-03-01', 1, 'ג1'], ['תל"ן', 'תל״ן', 120000, '2027-01-10', 10, ''], ['מסיבה', 'אחר', 2000, '2027-02-01', 1, '']]);
  await pick(p, 'ci0', ch); assert.match(await preview(p, 'ci0'), /ייכנסו: 0[\s\S]*3 שורות כבר רשומות/);

  await p.click('[data-qt=pay]'); await example(p, 'yi', ['last', 'first', 'amount', 'date', 'how', 'charge']);
  const pays = [['תלמיד', 'סכום', 'תאריך', 'אמצעי תשלום', 'עבור'], ['דנה אלון', '180', '15/12/2026', 'אשראי', 'טיול'], ['דנה אלון', '180', '15/12/2026', 'אשראי', 'טיול'], ['ברק יואב', '0', '15/12/2026', '', '']];
  await pick(p, 'yi', pays); assert.match(await preview(p, 'yi'), /ייכנסו: 2[\s\S]*לא ייכנסו: 1/); await p.click('#yi-y');
  assert.equal((await set()).pays.length, 3, 'two equal payments of one file are two payments'); await pick(p, 'yi', pays); assert.match(await preview(p, 'yi'), /ייכנסו: 0[\s\S]*2 שורות כבר רשומות/);
  await p.close();
});

/* files and the bank's movements write to the same lists (M-225, M-226, M-230) */
test('opening balances and files beside the bank movements and the follow-up of late payments', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server) })); await S.show(p, 'parents'); await p.fill('#pi', 'מוסד לדוגמה'); await p.fill('#py', 'תשפ״ז'); await p.click('#pn [type=submit]');
  await pick(p, 'ki', [['שם מלא', 'כיתה', 'הורה'], ['אלון דנה', 'ג1', 'אלון רותם'], ['ברק יואב', 'ג2', 'ברק נעם']]); await p.click('#ki-y');
  await pick(p, 'ko', [['שם מלא', 'יתרת פתיחה'], ['אלון דנה', '450'], ['ברק יואב', '-100']]); await p.fill('[data-qa=date]', '2026-12-10'); await p.press('[data-qa=date]', 'Tab'); await p.click('#ko-y');
  const set = () => p.evaluate(async () => (await MosditParents.data())[0]);
  const move = (date, text, net) => ({ date, text, net, bal: null });
  const suggest = rows => p.evaluate(async r => { const s = (await MosditParents.data())[0]; return MosditParentsBank.suggest(s, [s], r, '2026-11-01', '2026-12-24').rows.map(x => [x.g, x.opts.length]); }, rows);
  /* the credit of last year is written as a payment of the same day and amount, but no money came in then */
  assert.equal((await suggest([move('2026-12-11', 'זיכוי ברק נעם', 100)]))[0][0], 'pick');
  assert.deepEqual(await suggest([move('2026-12-11', 'העברה מאלון רותם', 450)]), [['sure', 1]], 'the debt of last year is owed like any other');
  /* the debt of last year is in the follow-up, and a credit is not */
  assert.deepEqual(await p.evaluate(async () => MosditCollect.families((await MosditParents.data())[0], '2026-12-24').map(f => [f.kids.map(k => k.name).join(), f.ag, f.since])), [['אלון דנה', 45000, '2026-12-10']]);
  /* a payment of the bank that is in the file as well: not twice. Cancelling the file leaves the payment of the bank with its key */
  await p.click('[data-qt=pay]'); await p.waitForSelector('#pbk'); await p.waitForTimeout(450);
  await p.evaluate(async () => { const id = await Backend.uid(), l = await LocalFiles.getNote(id, 'parents'), s = l[0]; MosditParentsBank.record(s, MosditParentsBank.suggest(s, [s], [{ date: '2026-12-11', text: 'העברה מאלון רותם', net: 450, bal: null }], '2026-11-01', '2026-12-24').rows.map(r => ({ r, p: r.opts[0] })), () => 'bank1'); await LocalFiles.setNote(id, 'parents', l); });
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'parents'); await p.click('[data-qt=pay]');
  await pick(p, 'yi', [['תלמיד', 'סכום', 'תאריך'], ['אלון דנה', '450', '11/12/2026'], ['אלון דנה', '30', '12/12/2026']]); assert.match(await preview(p, 'yi'), /ייכנסו: 1[\s\S]*שורה אחת כבר רשומה/);
  await p.click('#yi-y'); assert.equal((await set()).pays.length, 3); await p.click('#yi-u');
  assert.deepEqual((await set()).pays.map(x => [x.ag, !!x.b]).sort(), [[10000, false], [45000, true]]);
  await c.close();
});

test('payees: a payment that left the bank is not brought in again from the file', async () => {
  const p = await open('payments'), rows = [['שם', 'ח.פ', 'בנק', 'סניף', 'חשבון', 'סכום', 'אסמכתה'], ['ספק א', '123456782', '10', '600', '123456', '100', '1']];
  const load = async () => { await p.setInputFiles('#sx', file('s.csv', rows)); await p.waitForSelector('#iy'); return text(p, '#sxr'); };
  await load(); await p.click('#iy'); await p.click('[data-pt=bank]');
  await p.setInputFiles('#sbf', file('b.csv', [['תאריך', 'תיאור', 'חובה', 'זכות'], ['05/12/2026', 'העברה לספק א', '100', ''], ['06/12/2026', 'עמלה', '5', '']]));
  await p.waitForSelector('#sbs'); await p.click('#sbs'); await p.waitForSelector('#sbu');
  await p.click('[data-pt=pay]'); assert.match(await text(p, '#pbody'), /כבר יצא מהבנק ב-05\/12\/2026/);
  await p.click('[data-pt=list]'); assert.match(await load(), /ייכנסו: 0 כרטיסים חדשים ו-0 תשלומים/);
  await p.close();
});

test('a yearly budget: the division and the activities', async () => {
  const p = await open('orgbudget'); await p.fill('#oi', 'מוסד לדוגמה'); await p.fill('#oy', 'תשפ״ז'); await p.click('#on button');
  const B = () => p.evaluate(async () => (await OrgBudget.data())[0]);
  await example(p, 'op', ['name', 'amount']); await example(p, 'oa0', ['act', 'cat', 'part', 'name', 'supplier', 'plan', 'actual']);
  const parts = [['סעיף', 'תקציב'], ['אחזקה', '20,000'], ['הסעות', '5000'], ['כיבוד', '-3'], ['ציוד', '1234,50'], ['סה"כ', '25000']];
  await pick(p, 'op', parts); assert.match(await preview(p, 'op'), /ייכנסו: 2[\s\S]*סעיף חדש[\s\S]*כיבוד: סכום לא תקין[\s\S]*ציוד: סכום לא תקין/, 'a comma for agorot is not read as thousands'); await p.click('#op-y');
  assert.deepEqual((await B()).parts.filter(x => x.amount).map(x => [x.name, x.amount]), [['אחזקה', '20000'], ['הסעות', '5000']]); assert.match(await text(p, '#ol'), /25,000/);
  await pick(p, 'op', parts); assert.match(await preview(p, 'op'), /ייכנסו: 0/);
  await pick(p, 'op', [['סעיף', 'תקציב'], ['אחזקה', '30000']]); assert.match(await preview(p, 'op'), /יחליף את הרשום: 20000 ₪/); await p.check('#op-all'); await p.click('#op-y'); assert.match(await text(p, '#ol'), /35,000/);
  const items = [['פעילות', 'על חשבון', 'פריט', 'ספק', 'מתוכנן', 'בפועל'], ['מחנה קיץ א', 'הסעות', 'אוטובוס', 'ספק א', '1000', ''], ['מחנה קיץ א', '', 'אולם', '', '500', '600'], ['כנס', 'סעיף חדש', 'מרצה', '', '300', ''], ['כנס', '', '', '', '1', '']];
  await pick(p, 'oa0', items); const t = await preview(p, 'oa0'); assert.match(t, /ייכנסו: 3/); assert.match(t, /חסר שם הפריט/); assert.match(t, /סעיף חדש בתקציב/); await p.click('#oa0-y');
  let b = await B(); assert.deepEqual(b.acts.map(a => [a.name, a.cat, a.part, a.items.length]), [['מחנה קיץ א', 'מחנה קיץ', 'הסעות', 2], ['כנס', 'אחר', 'סעיף חדש', 1]]);
  assert.match(await text(p, '#ol'), /33,100/, '35000 less 1000, 600 and 300'); await pick(p, 'oa0', items); assert.match(await preview(p, 'oa0'), /ייכנסו: 0[\s\S]*3 שורות כבר רשומות/);
  /* what was spent is filled in beside the plan */
  await pick(p, 'oa0', [['פעילות', 'פריט', 'ספק', 'בפועל'], ['מחנה קיץ א', 'אוטובוס', 'ספק א', '1100'], ['מחנה קיץ א', 'אולם', '', '700']]); assert.match(await preview(p, 'oa0'), /השלמה של פריט קיים[\s\S]*יחליף את הרשום: בפועל 600 ₪/);
  await p.click('#oa0-y'); b = await B(); assert.deepEqual(b.acts[0].items.map(i => [i.plan, i.actual]), [['1000', '1100'], ['500', '600']]);
  /* typing after the file: going back would lose it, so it is no longer offered */
  assert.equal(await p.locator('#oa0-u').count(), 1); await p.fill('[data-o=frame]', '99'); assert.equal(await p.locator('#oa0-u').count(), 0);
  await p.close();
});

test('payees: known ones are not doubled, and another bank account waits for verification', async () => {
  const p = await open('payments'); const cards = [['שם', 'ח.פ', 'בנק', 'סניף', 'חשבון', 'סכום', 'אסמכתה'], ['ספק א', '123456782', '10', '600', '123456', '100', '1'], ['ספק ב', '', '12', '600', '654321', '50', '']];
  const load = async rows => { await p.setInputFiles('#sx', file('s.csv', rows)); await p.waitForSelector('#iy'); return text(p, '#sxr'); };
  const list = () => p.locator('#pbody tbody tr').count();
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#sxs')]); await p.setInputFiles('#sx', { name: 'x.xlsx', mimeType: 'application/octet-stream', buffer: fs.readFileSync(await d.path()) });
  await p.waitForSelector('#iy'); assert.match(await text(p, '#sxr'), /שורת הדוגמה שבקובץ לא נכנסת[\s\S]*בקובץ 0 שורות/); await p.click('#in');
  assert.match(await load(cards), /ייכנסו: 2 כרטיסים חדשים ו-2 תשלומים/); await p.click('#iy'); await p.click('[data-pt=list]');
  const again = await load(cards); assert.match(again, /ייכנסו: 0 כרטיסים חדשים ו-0 תשלומים/); assert.match(again, /2 תשלומים כבר רשומים/); assert.equal(await p.locator('#iy').isDisabled(), true); await p.click('#in');
  const other = [cards[0], ['ספק א', '123456782', '10', '600', '999999', '70', '9']], t = await load(other);
  assert.match(t, /החשבון בקובץ שונה/); await p.click('#iy');
  /* the payment to the new account is not in the file for the bank until it is verified */
  await p.click('[data-pt=list]'); assert.match(await text(p, '#pbody'), /עוד לא אומת/); assert.equal(await p.locator('[data-sv]').count() > 0, true);
  assert.match(await load(other), /ייכנסו: 0 כרטיסים חדשים ו-0 תשלומים/); await p.click('#in'); assert.equal(await p.locator('#pbody [data-se]').count(), 3); assert.ok(await list() >= 3);
  /* now the payee has two accounts. A row that names none must not be paid to the first card, which holds the old account */
  const none = await load([['שם', 'ח.פ', 'סכום', 'אסמכתה'], ['ספק א', '123456782', '80', '7'], ['ספק ב', '', '60', '8']]);
  /* the second payee has a payment this month without a reference, so another amount waits for the user's choice */
  assert.match(none, /ייכנסו: 0 כרטיסים חדשים ו-0 תשלומים/); assert.match(none, /שונה ממה שכבר רשום בחודש הזה: 1/); assert.match(none, /ספק א: יש ברשימה כמה כרטיסים מתאימים עם חשבונות שונים/); await p.click('#in');
  await p.close();
});

test('payees: another spelling of a known name is the same payee', async () => {
  const p = await open('payments'), load = async rows => { await p.setInputFiles('#sx', file('s.csv', [['שם', 'בנק', 'סניף', 'חשבון'], ...rows])); await p.waitForFunction(l => { const c = [...document.querySelectorAll('#sxr td')].map(x => x.textContent); return document.querySelector('#iy') && l.every(x => c.includes(x)); }, rows[0]); return text(p, '#sxr'); };
  await load([['ספק בדוי', '10', '600', '123456']]); await p.click('#iy'); await p.click('[data-pt=list]');
  for (const name of ['ספק\u200f בדוי', 'ספק\u200b בדוי', 'ספק-בדוי', 'סֵפק  בדוי.']) {
    assert.match(await load([[name, '10', '600', '654321']]), /החשבון בקובץ שונה/, escape(name));
    assert.match(await load([[name, '10', '600', '123456']]), /ייכנסו: 0 כרטיסים/, escape(name));
  }
  assert.doesNotMatch(await load([['ספק בדוי אחר', '10', '600', '654321']]), /החשבון בקובץ שונה/); await p.close();
});

test('commitments and staff', async () => {
  let p = await open('cash'); await p.click('[data-ct=com]'); await example(p, 'kx0', ['type', 'name', 'end', 'after', 'before', 'amount', 'freq', 'pay']);
  const rows = [['סוג', 'שם', 'תאריך סיום', 'סכום', 'תדירות', 'תשלום קרוב'], ['שכירות', 'מבנה', '31/08/2027', '9000', 'רבעוני', '1/1/2027'], ['ביטוח', 'רכב הסעות', '1/3/2027', '', '', ''], ['אבג', 'א', '', '', '', ''], ['ביטוח', 'ב', '', '10', '', ''], ['ביטוח', 'ג', '40/1/2027', '', '', '']];
  await pick(p, 'kx0', rows); const t = await preview(p, 'kx0'); assert.match(t, /ייכנסו: 2/); assert.match(t, /הסוג לא מוכר/); assert.match(t, /חסר תאריך התשלום הקרוב/); assert.match(t, /תאריך לא ברור/);
  await p.click('#kx0-y'); assert.equal(await p.locator('[data-ke]').count(), 2); await pick(p, 'kx0', rows); assert.match(await preview(p, 'kx0'), /ייכנסו: 0[\s\S]*2 שורות כבר רשומות/); await p.click('#kx0-n');
  await pick(p, 'kx0', rows.slice(0, 2).map((r, i) => i ? [...r.slice(0, 3), '9500', ...r.slice(4)] : r)); assert.match(await preview(p, 'kx0'), /שונה ממה שכבר רשום: 1/); await p.check('#kx0-all'); await p.click('#kx0-y'); assert.match(await text(p, '#pbody, #main'), /9,500/); await p.close();

  p = await open('people'); await p.fill('#g1', 'sisma-ledugma'); await p.fill('#g2', 'sisma-ledugma'); await p.click('#pg [type=submit]');
  await example(p, 'px', ['last', 'first', 'idn', 'phone', 'mail', 'street', 'city', 'zip', 'marital', 'kids', 'start', 'rank', 'grade', 'sen', 'scope', 'gross', 'pfund', 'efund']);
  const staff = [['שם מלא', 'ת.ז.', 'טלפון', 'תחילת עבודה', 'היקף משרה', 'ברוטו', 'הערה רפואית'], ['עובד א', '18', '0500000000', '1/9/2026', '80%', '9,000', 'סוד'], ['עובד ב', '123456789', '', '', '', '', ''], ['עובד ג', '', '', '', '', '', '']];
  staff[1][1] = '000000018'; await pick(p, 'px', staff); assert.match(await preview(p, 'px'), /ייכנסו: 2[\s\S]*עובד ב: ספרת הביקורת/); await p.click('#px-y');
  assert.deepEqual(await p.locator('#pw option').allInnerTexts(), ['עובד א', 'עובד ג']); assert.equal(await p.inputValue('[data-k=idn]'), '000000018');
  await pick(p, 'px', staff); assert.match(await preview(p, 'px'), /ייכנסו: 0[\s\S]*2 שורות כבר רשומות/);
  await pick(p, 'px', [['שם מלא', 'טלפון', 'עיר'], ['עובד א', '0521111111', ''], ['עובד ג', '0522222222', 'חיפה']]); assert.match(await preview(p, 'px'), /ייכנסו: 1[\s\S]*השלמה בכרטיס קיים[\s\S]*יחליף את הרשום: טלפון/); await p.click('#px-y');
  assert.equal(await p.inputValue('[data-k=phone]'), '0500000000', 'not changed without a mark'); await p.close();
});

/* two institutions of one owner (M-084): a file enters the institution chosen in the top bar, and touches nothing of the other */
test('the same file for two institutions, and what has no institution', async () => {
  const c = await S.context(), own = { amuta: '580000008', amuta_name: 'עמותה לדוגמה' }, A = 'i:111111', B = 'i:222222';
  const p = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '111111', name: 'מוסד ראשון', ...own }, { code: '222222', name: 'מוסד שני', ...own }] }));
  const choose = async v => { await S.body(p, v); await S.settle(p); };
  const note = k => p.waitForTimeout(450).then(() => p.evaluate(async n => LocalFiles.getNote(await Backend.uid(), n), k));

  /* staff: a card without an institution is assigned only when it is marked, and the other institution gets a card of its own */
  await S.show(p, 'people'); await p.fill('#g1', 'sisma-ledugma'); await p.fill('#g2', 'sisma-ledugma'); await p.click('#pg [type=submit]');
  const cards = async () => { await p.evaluate(() => MosditPeople.flush()); return p.evaluate(() => MosditPeople.roster().map(x => [x.name, x.inst || ''])); };
  await pick(p, 'px', [['שם מלא'], ['עובד ישן']].map(r => [...r, r[0] === 'שם מלא' ? 'טלפון' : ''])); assert.match(await preview(p, 'px'), /ללא שיוך למוסד/); await p.click('#px-y'); assert.deepEqual(await cards(), [['עובד ישן', '']]);
  const staff = [['שם משפחה', 'שם פרטי', 'טלפון'], ['ישן', 'עובד', ''], ['חדש', 'עובד', '0500000000']];
  await choose(A); await pick(p, 'px', staff); let t = await preview(p, 'px'); assert.match(t, /ייכנס אל: מוסד ראשון/); assert.match(t, /ייכנסו: 1[\s\S]*כבר רשום ללא שיוך, וישויך למוסד ראשון/);
  await p.click('#px-y'); assert.deepEqual(await cards(), [['עובד ישן', ''], ['חדש עובד', '111111']], 'without a mark the old card stays as it is');
  await pick(p, 'px', staff); await p.check('#px-all'); await p.click('#px-y'); assert.deepEqual(await cards(), [['עובד ישן', '111111'], ['חדש עובד', '111111']]);
  await choose(B); await pick(p, 'px', staff); t = await preview(p, 'px'); assert.match(t, /ייכנסו: 2[\s\S]*יש לו כרטיס גם אצל מוסד ראשון/); await p.click('#px-y');
  assert.deepEqual((await cards()).map(x => x[1]), ['111111', '111111', '222222', '222222']); await p.click('#px-u'); assert.deepEqual((await cards()).map(x => x[1]), ['111111', '111111'], 'cancelled in one, whole in the other');
  await pick(p, 'px', staff); await p.click('#px-y'); await pick(p, 'px', staff); assert.match(await preview(p, 'px'), /ייכנסו: 0[\s\S]*2 שורות כבר רשומות/);
  await choose(''); await pick(p, 'px', staff); assert.match(await preview(p, 'px'), /לא ייכנסו: 2[\s\S]*רשום ביותר ממוסד אחד/);

  /* someone who is already in the timetable: a link is offered, and made only when it is approved */
  await choose(A); const slot = () => p.evaluate(async () => (await LocalFiles.getNote(await Backend.uid(), 'timetable')).versions[0].staff.map(s => s.card || ''));
  await p.evaluate(async () => LocalFiles.setNote(await Backend.uid(), 'timetable', { v: 1, cur: 'one', versions: [{ id: 'one', inst: '111111', amuta: '580000008', from: '2026-09-01', to: '2027-06-30', hours: [8, 8, 8, 8, 8, 0], classes: [], acts: [], slots: {}, staff: [{ id: 'sone', name: 'דנה דוגמן', table: '-1', base: '', others: '', roles: [], bagrut: [] }] }] }));
  await pick(p, 'px', [['שם משפחה', 'שם פרטי'], ['דוגמן', 'דנה']]); await p.click('#px-y'); await p.waitForSelector('#pxl'); assert.deepEqual(await slot(), ['']);
  await p.click('#pxl'); await p.waitForSelector('[data-ok]'); await p.click('[data-ok]'); await S.settle(p); assert.notEqual((await slot())[0], '');

  /* commitments */
  const com = [['סוג', 'שם', 'תאריך סיום'], ['שכירות', 'מבנה', '31/08/2027']], list = async () => (await note('cash')).commits.map(x => [x.name, x.end, x.inst || '']);
  await choose(''); await S.show(p, 'cash'); await p.click('[data-ct=com]'); await pick(p, 'kx0', com); await p.click('#kx0-y'); await choose(A); await p.click('[data-ct=com]');
  await pick(p, 'kx0', com); assert.match(await preview(p, 'kx0'), /ייכנסו: 0[\s\S]*כבר רשומה ללא שיוך, ותשויך למוסד ראשון/); await p.check('#kx0-all'); await p.click('#kx0-y'); assert.deepEqual(await list(), [['מבנה', '2027-08-31', '111111']]);
  await choose(B); await p.click('[data-ct=com]'); await pick(p, 'kx0', com); assert.match(await preview(p, 'kx0'), /ייכנסו: 1/); await p.click('#kx0-y'); assert.deepEqual((await list()).map(x => x[2]), ['111111', '222222']);
  await p.click('#kx0-u'); assert.deepEqual((await list()).map(x => x[2]), ['111111']); await pick(p, 'kx0', [com[0], ['שכירות', 'מבנה', '31/08/2028']]); await p.click('#kx0-y');
  assert.deepEqual(await list(), [['מבנה', '2027-08-31', '111111'], ['מבנה', '2028-08-31', '222222']]); assert.equal(await p.locator('[data-ke]').count(), 1);
  await S.show(p, 'dashboard'); await S.show(p, 'cash'); await p.click('[data-ct=com]'); assert.equal(await p.locator('[data-ke]').count(), 1, 'also after coming back');

  /* pupils: each list has its own institution */
  const kids = [['שם מלא', 'כיתה'], ['אלון דנה', 'ג1']];
  for (const [b, n] of [[A, 'מוסד ראשון'], [B, 'מוסד שני']]) { await choose(b); await S.show(p, 'parents'); await p.fill('#pi', n); await p.fill('#py', 'תשפ״ז'); await p.click('#pn [type=submit]');
    await pick(p, 'ki', kids); assert.match(await preview(p, 'ki'), new RegExp('ייכנס אל: ' + n + '[\\s\\S]*ייכנסו: 1')); await p.click('#ki-y'); }
  assert.deepEqual((await note('parents')).map(s => [s.inst, s.kids.length]), [['111111', 1], ['222222', 1]]);

  /* payees and the list of pupils: the open list belongs to one institution, and a file does not enter it from another */
  await choose(A); await S.show(p, 'payments'); const pay = file('s.csv', [['שם', 'בנק', 'סניף', 'חשבון'], ['ספק א', '10', '600', '123456']]);
  await p.setInputFiles('#sx', pay); await p.waitForSelector('#iy'); assert.match(await text(p, '#sxr'), /ייכנס אל: מוסד ראשון/); await p.click('#iy');
  assert.equal(await p.evaluate(() => MosditPayments.owner().x.inst), '111111');
  await choose(B); await S.show(p, 'payments'); await p.setInputFiles('#sx', file('s.csv', [['שם', 'בנק', 'סניף', 'חשבון'], ['ספק ב', '10', '600', '654321']])); await p.waitForSelector('#iy');
  assert.match(await text(p, '#sxr'), /הרשימה הפתוחה שייכת למוסד ראשון/); assert.equal(await p.locator('#iy').isDisabled(), true);
  await choose(A); await S.show(p, 'students'); const roll = file('r.csv', [['מספר זהות', 'שם', 'כיתה'], ['000000018', 'אלון דנה', 'ג1']]);
  await p.setInputFiles('#sx', roll); await p.waitForSelector('#iy'); assert.match(await text(p, '#sxr'), /ייכנס אל: מוסד ראשון/); await p.click('#iy');
  await choose(B); await S.show(p, 'students'); await p.setInputFiles('#sx', roll); await p.waitForSelector('#iy'); assert.equal(await p.locator('#iy').isDisabled(), true);

  /* a budget is known by its name: the screen says which one the file enters */
  await S.show(p, 'orgbudget'); await p.fill('#oy', 'תשפ״ז'); await p.click('#on button'); await pick(p, 'op', [['סעיף', 'תקציב'], ['אחזקה', '7000']]); assert.match(await preview(p, 'op'), /ייכנס אל: התקציב של מוסד שני/);
  await c.close();
});

test('a column with another title is chosen by hand, and the screen fits a phone', async () => {
  const c = await S.context({ viewport: { width: 320, height: 700 } }), p = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server) }));
  await S.show(p, 'orgbudget'); await p.fill('#oi', 'א'); await p.fill('#oy', 'תשפ״ז'); await p.press('#oy', 'Enter');   // not a click: Firefox here loses the first mousedown of a page once in some 40 times
  await pick(p, 'op', [['כותרת', 'משהו אחר', 'תקציב'], ['אחזקה', 'x', '7000']]); assert.match(await preview(p, 'op'), /חסרה בקובץ עמודה: „סעיף”/); assert.equal(await p.locator('#op-y').count(), 0);
  await p.selectOption('#op-r [data-qc=name]', '0'); assert.match(await preview(p, 'op'), /ייכנסו: 1/);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 320); await p.click('#op-y'); assert.match(await text(p, '#ol'), /7,000/);
  await p.setInputFiles('#op-f', { name: 'x.xlsx', mimeType: 'x', buffer: Buffer.from('PK\x03\x04 broken') }); await S.settle(p); assert.notEqual(await text(p, '#op-m'), ''); assert.match(await text(p, '#ol'), /7,000/, 'a broken file changes nothing');
  await c.close();
});
test('no screen reported an error', () => assert.deepEqual(S.problems, []));
