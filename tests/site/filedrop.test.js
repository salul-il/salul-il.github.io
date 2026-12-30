/* One place for files (filekind.js, filedrop.js): what is recognised, what is asked, and where each file goes.
   Every name and number is invented; the identity numbers only have a valid check digit. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, p, user;
before(async () => { S = await H.open(); user = await S.server.addUser({ modules: await H.modules(S.server) }, { full_name: 'משתמש לדוגמה' }); p = await S.signIn(await S.context(), user); });
after(async () => { if (S) await S.stop(); });

const buf = rows => Buffer.from('\ufeff' + rows.map(r => r.map(c => /[",\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\r\n'));
const file = (name, rows) => ({ name, mimeType: 'text/csv', buffer: buf(rows) });
const id = n => { const s = String(10000000 + n * 137), d = [...s].reduce((a, c, i) => { const v = +c * (i % 2 + 1); return a + (v > 9 ? v - 9 : v); }, 0); return s + (10 - d % 10) % 10; };
const N = (n, f) => Array.from({ length: n }, (_, i) => f(i));
/* SACAL and MUCARIM keep the places that the budget screen reads by */
const sac = ['מחוז', 'חודש חישוב', 'סמל מוטב', 'שם מוטב', 'סמל מוסד', 'שם מוסד', 'סוג מוסד', 'סוג כיתה', 'א', 'ב', 'חודש תחולה', 'מקבילה/כיתה', 'מסלול', 'מגמה', 'ג', '(1) מספר תלמידים', '(2) שעות לתלמיד', '(3) עלות שעה שבועית', 'ד', 'ה', 'סכום מחושב'];
const muc = ['חודש חישוב', 'חודש תחולה', 'סמל מוטב', 'שם מוטב', 'סמל מוסד', 'שם מוסד', 'קוד נושא', 'א', 'נושא', 'ב', 'ג', 'מספר יחידות', 'ד', 'עלות', 'סכום מחושב', 'הפרש מחושב', 'ה', 'תאור יחידה'];
const F = {
  sacal: [sac, ...N(3, i => ['1', '09/2026', '1', 'x', '111', 'x', '', '', '', '', '09/2026', '100' + (i + 1), '1', '', '', '30', '1.5', '100', '', '', '4500'])],
  mucarim: [muc, ['09/2026', '09/2026', '1', 'x', '111', 'x', '35', '', 'רכיב א', '', '', '1', '', '1000', '1000', '1000', '', 'תלמידים']],
  mitar: [['חודש חישוב', 'חודש תחולה', 'סמל מוטב', 'תאור נושא', 'סך הכל מגיע', 'שולם', 'יתרת ביצוע החודש'], ['09/2026', '09/2026', '1', 'מזכירים', '1000', '0', '1000'], ['10/2026', '10/2026', '1', 'מזכירים', '1000', '0', '1000']],
  bank: [['תאריך', 'תיאור', 'אסמכתא', 'חובה', 'זכות', 'יתרה'], ['01/09/2026', 'העברה', '1', '', '500', '1500'], ['02/09/2026', 'שיק', '2', '200', '', '1300'], ['03/09/2026', 'הפקדה', '3', '', '100', '1400']],
  pupils: [['מספר זהות', 'שם משפחה', 'שם פרטי', 'כיתה', 'מסלול'], ...N(5, i => [id(i + 1), 'דוגמה', 'תלמיד ' + i, 'ט' + (i % 2 + 1), '1'])],
  salary: [['דוח עלות שכר 09/2026-09/2026'], ['מס עובד', 'שם עובד', 'סה"כ ברוטו', 'ביטוח לאומי מעסיק', 'סה"כ עלות'], ...N(4, i => [i + 1, 'עובד ' + i, '10000', '700', '10700'])],
  suppliers: [['שם ספק', 'ח.פ', 'בנק', 'סניף', 'מספר חשבון', 'סכום'], ['ספק לדוגמה', '512345674', '12', '600', '123456', '250']],
  trial: [['מספר חשבון', 'שם חשבון', 'חובה', 'זכות'], ['1000', 'בנק', '5000', ''], ['4000', 'תרומות', '', '9000'], ['6000', 'שכר עובדי הוראה', '4000', '']],
};
const open = async (files, page = p) => { await page.evaluate(() => window.MosditFiles.reset()); await S.show(page, 'file-drop'); await page.setInputFiles('#fdi', files); await page.waitForFunction(n => document.querySelectorAll('#fdl [data-id]').length === n && !/קורא את/.test(document.querySelector('#fds').textContent), files.length); await S.settle(page); };
const chosen = (page = p) => page.$$eval('[data-fk]', e => e.map(x => x.value));

test('each kind is recognised by its contents, whatever the name of the file is', async () => {
  for (const k of Object.keys(F)) { await open([file('קובץ.csv', F[k])]); assert.deepEqual(await chosen(), [k], k); assert.match(await p.locator('#fdl').innerText(), /זוהה/, k); }
  await open([file('a.csv', F.mitar)]); assert.match(await p.locator('#fdl').innerText(), /חישוב 09\/2026 עד 10\/2026/);
  await open([file('a.csv', F.bank)]); assert.match(await p.locator('#fdl').innerText(), /01\/09\/2026 עד 03\/09\/2026 · 3 שורות/); S.clean();
});

test('what is not clear is asked, and never opened before the user chose', async () => {
  const ask = {
    'pupils without an identity number': [['שם התלמיד', 'כיתה'], ['דוגמה א', 'ט1'], ['דוגמה ב', 'ט2']],
    'pupils with amounts': [['שם התלמיד', 'כיתה', 'סכום', 'תאריך'], ['דוגמה א', 'ט1', '100', '01/09/2026']],
    'names and numbers only': [['שם', 'מספר זהות'], ['דוגמה א', id(1)], ['דוגמה ב', id(2)]],
    'employees': [['מספר זהות', 'שם עובד', 'תפקיד', 'אחוז משרה'], [id(1), 'דוגמה א', 'מורה', '50']],
    'bank details of employees': [['שם עובד', 'מספר זהות', 'בנק', 'סניף', 'חשבון'], ['דוגמה א', id(1), '12', '600', '123456']],
    'salary without the employer cost': [['שם עובד', 'מספר זהות', 'ברוטו', 'נטו'], ['דוגמה א', id(1), '9000', '7000']],
    'an account card of the bookkeeping': [['כרטסת הנהלת חשבונות'], ...F.bank],
    'a bank file without balances': F.bank.map(r => r.slice(0, 5)),
    'another file of the Ministry': [['חודש חישוב', 'סמל מוטב', 'שם מוטב', 'סמל מוסד', 'שם מוסד', 'סכום מחושב', 'הפרש'], ['09/2026', '1', 'x', '111', 'x', '100', '0']],
    'nothing known': [['צבע', 'מידה'], ['אדום', '3']],
  };
  for (const [k, rows] of Object.entries(ask)) {
    await open([file('קובץ.csv', rows)]); assert.deepEqual(await chosen(), [''], k); assert.equal(await p.locator('[data-fgo]').count(), 0, k);
    assert.match(await p.locator('#fdl').innerText(), /לא ברור/, k); assert.match(await p.locator('#fds').innerText(), /צריך לבחור/, k);
  }
  /* the name of the file is a hint and not an answer */
  await open([file('SACAL_9_2026.csv', [['צבע', 'מידה'], ['אדום', '3']])]); assert.deepEqual(await chosen(), ['']); assert.match(await p.locator('#fdl').innerText(), /ייתכן שזה: שכר לימוד/);
  await p.selectOption('[data-fk]', 'pupils'); assert.match(await p.locator('[data-fgo]').innerText(), /מצבת תלמידים/); S.clean();
});

test('a file that the screen cannot read as it is, is stopped with the reason', async () => {
  await open([file('a.csv', [['דוח תשלומים', ''], ...F.mitar])]); assert.match(await p.locator('#fdl').innerText(), /מעל שורת הכותרות/); assert.equal(await p.locator('[data-fgo]').count(), 0);
  await open([{ name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') }, { name: 'b.mosdit', mimeType: '', buffer: Buffer.from('x') }, file('ריק.csv', [])]);
  const t = await p.locator('#fdl').innerText(); assert.match(t, /PDF/); assert.match(t, /מוצפן/); assert.equal(await p.locator('[data-fk]').count(), 0); S.clean();
});

test('the two files of a month open together in the budget; another institution stays apart', async () => {
  await open([file('111_9_2026_SACAL.csv', F.sacal), file('111_9_2026_MUCARIM.csv', F.mucarim), file('222_9_2026_MUCARIM.csv', F.mucarim)]);
  assert.equal(await p.locator('[data-fgo]').count(), 2); await p.locator('[data-fgo]').first().click();
  await p.waitForFunction(() => /13,500|14,500/.test((document.querySelector('#btot') || {}).textContent)); assert.match(await p.locator('[data-handed]').innerText(), /111_9_2026_SACAL/);
  assert.equal(await p.locator('#btot').innerText().then(t => t.replace(/[^\d]/g, '')), '14500');
  await p.click('[data-handed] a'); await p.waitForSelector('#fdl'); assert.match(await p.locator('#fdl').innerText(), /הועבר למסך/); assert.equal(await p.locator('[data-fgo]').count(), 1); S.clean();
});

test('pupils and suppliers wait in the preview of their own screen', async () => {
  await open([file('a.csv', F.pupils)]); await p.click('[data-fgo]'); await p.waitForSelector('#iy'); assert.match(await p.locator('#sxr').innerText(), /5 תלמידים/); assert.match(await p.locator('.res .big').innerText(), /^0$/, 'nothing entered');
  await open([file('a.csv', F.suppliers)]); await p.click('[data-fgo]'); await p.waitForFunction(() => /ספק לדוגמה/.test((document.querySelector('#sxr') || {}).textContent));
  await open([file('a.csv', F.mitar)]); await p.click('[data-fgo]'); await p.waitForFunction(() => /2,000/.test((document.querySelector('#mbig') || {}).textContent)); S.clean();
});

test('an account that was there before the bank screen was ever opened is offered at once', async () => {
  const c = await S.context(), q = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 1, institutions: [] }));
  await q.evaluate(async () => LocalFiles.setNote(await Backend.uid(), 'cash', { accounts: [{ id: 'a', name: 'קיים', rows: [], manual: null, line: 0 }], plan: [] }));
  await S.show(q, 'file-drop'); await q.setInputFiles('#fdi', file('a.csv', F.bank)); await q.click('[data-fgo]'); await q.locator('[data-in]', { hasText: 'קיים' }).click();
  await q.waitForFunction(() => /3 תנועות חדשות/.test(document.querySelector('#main').textContent)); await c.close();
});

const accounts = () => p.evaluate(async () => { await new Promise(r => setTimeout(r, 900)); const n = await window.LocalFiles.getNote(await window.Backend.uid(), 'cash'); return ((n || {}).accounts || []).map(a => [a.name, a.rows.length]); });
test('a bank file waits for an account, and enters only the one that was chosen', async () => {
  await open([file('a.csv', F.bank)]); await p.click('[data-fgo]'); await p.waitForSelector('[data-handed]'); assert.match(await p.locator('[data-handed]').innerText(), /קודם מוסיפים/);
  for (const n of ['ראשון', 'שני']) { await p.fill('#can', n); await p.click('#ca button'); await p.waitForFunction(x => [...document.querySelectorAll('[data-in]')].some(b => b.textContent.includes(x)), n); }
  assert.deepEqual((await accounts()).map(a => a[1]), [0, 0], 'nothing entered yet');
  await p.locator('[data-in]', { hasText: 'שני' }).click(); await p.waitForFunction(() => /3 תנועות חדשות/.test(document.querySelector('#main').textContent)); await S.settle(p);
  assert.deepEqual((await accounts()).sort(), [['ראשון', 0], ['שני', 3]].sort()); S.clean();
});

test('the salary report waits for a budget, and is approved there', async () => {
  await open([file('a.csv', F.salary)]); await p.click('[data-fgo]'); await p.waitForSelector('[data-handed]'); assert.match(await p.locator('[data-handed]').innerText(), /קודם פותחים/);
  await p.fill('#oi', 'מוסד לדוגמה'); await p.fill('#oy', '2026'); await p.click('#on button[type=submit]'); await p.waitForSelector('#oqa');
  assert.match(await p.locator('#oqd').innerText(), /42,800/); assert.equal(await p.locator('[data-px]').count(), 0, 'nothing entered'); S.clean();
});

test('staff and payments of parents, once chosen, wait in the preview of their own tab', async () => {
  await open([file('a.csv', [['שם עובד', 'תפקיד'], ['ישראלה א', 'מורה'], ['ישראלה ב', 'מורה']])]); await p.selectOption('[data-fk]', 'staff'); await p.click('[data-fgo]');
  await p.waitForSelector('#g2'); assert.match(await p.locator('[data-handed]').innerText(), /קודם פותחים/); for (const i of ['#g1', '#g2']) await p.fill(i, 'password-of-staff'); await p.click('#pg button[type=submit]');
  await p.waitForSelector('#px-y'); assert.equal(await p.locator('#px-y').innerText(), 'הכנסת 2 שורות');
  await open([file('a.csv', [['שם התלמיד', 'כיתה', 'סכום', 'תאריך'], ['תלמיד א', 'ט1', '100', '01/09/2026']])]); await p.selectOption('[data-fk]', 'parents'); await p.click('[data-fgo]');
  await p.waitForSelector('[data-handed]'); assert.match(await p.locator('[data-handed]').innerText(), /קודם פותחים/);
  await p.fill('#pi', 'מוסד לדוגמה'); await p.fill('#py', 'תשפ״ז'); await p.locator('#pn button[type=submit]').click(); await p.waitForSelector('#yi-n');
  assert.match(await p.locator('#yi-r').innerText(), /תלמיד א/); S.clean();
});

/* a drop with real files. on: the element under the pointer */
const drop = (page, on, name, rows) => page.evaluate(([s, n, t]) => { const d = new DataTransfer(); d.items.add(new File([t], n)); const e = new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true }); document.querySelector(s).dispatchEvent(e); return e.defaultPrevented; }, [on, name, buf(rows).toString()]);
test('a drop anywhere: recognised, asked before typing is lost, and a field keeps its own', async () => {
  await p.evaluate(() => window.MosditFiles.reset()); await S.show(p, 'vat');
  assert.equal(await drop(p, '#main', 'a.csv', F.pupils), true); await p.waitForFunction(() => /זוהה: מצבת/.test((document.querySelector('#fdl') || {}).textContent));
  /* on the label of a field: goes into that field, on the same screen */
  await S.show(p, 'mitar'); await drop(p, '#mf', 'x.csv', F.bank); await p.evaluate(() => document.querySelector('#mf').closest('label').id = 'lb'); await drop(p, '#lb', 'a.csv', F.mitar);
  await p.waitForFunction(() => /2,000/.test((document.querySelector('#mbig') || {}).textContent)); assert.equal(await p.evaluate(() => location.hash), '#mitar');
  /* what was typed in a form that is not kept */
  await S.show(p, 'orgbudget'); await p.fill('#oan', 'טיול'); await drop(p, 'h1', 'a.csv', F.pupils); await p.waitForSelector('dialog.sure'); assert.match(await p.locator('dialog.sure').innerText(), /לא נשמרה/);
  await p.locator('dialog.sure button').first().click(); assert.equal(await p.inputValue('#oan'), 'טיול'); await p.fill('#oan', '');
  /* the strength screen does not keep what was typed, so nothing moves */
  await S.show(p, 'strength'); assert.equal(await drop(p, 'h1', 'a.csv', F.trial), true); await p.waitForTimeout(150); assert.equal(await p.evaluate(() => location.hash), '#strength'); S.clean();
});

test('a screen that is not in the license is not opened, and signing out forgets the files', async () => {
  const c = await S.context(), q = await S.signIn(c, await S.server.addUser({ modules: ['vat'] })); await open([file('a.csv', F.mitar)], q);
  assert.match(await q.locator('#fdl').innerText(), /לא כלול ברישיון/); assert.equal(await q.locator('[data-fgo]').count(), 0); await c.close();
  await open([file('a.csv', F.bank)]); await p.evaluate(() => { window.MosditApp.stop(); window.MosditFiles.page(document.querySelector('#main')); }); assert.equal(await p.locator('[data-id]').count(), 0); S.clean();
});

test('phone: the page fits, and one button leads on', async () => {
  const c = await S.context({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), q = await S.signIn(c, user);
  await open([file('מצבת לדוגמה.csv', F.pupils), file('שמות.csv', [['שם', 'מספר זהות'], ['דוגמה א', id(1)], ['דוגמה ב', id(2)]])], q);
  assert.ok(await q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 0); assert.equal(await q.locator('[data-fgo]').count(), 1);
  if (process.env.SHOTS) { await q.screenshot({ path: `${process.env.SHOTS}/drop-phone.png`, fullPage: true });
    const c2 = await S.context({ deviceScaleFactor: 2 }), r = await S.signIn(c2, user); await open([file('111_9_2026_SACAL.csv', F.sacal), file('111_9_2026_MUCARIM.csv', F.mucarim), file('שמות.csv', [['שם', 'מספר זהות'], ['דוגמה א', id(1)], ['דוגמה ב', id(2)]])], r); await r.screenshot({ path: `${process.env.SHOTS}/drop-computer.png`, fullPage: true }); await c2.close(); }
  await c.close(); S.clean();
});

test('a file that was corrected and saved under the same name is read when it is chosen again, and closing the window without a choice keeps the file', async () => {
  const fs = require('fs'), path = require('path'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mosdit-')), f = path.join(dir, 'ספקים.csv');
  const write = name => fs.writeFileSync(f, buf([F.suppliers[0], [name, ...F.suppliers[1].slice(1)]])), shown = t => p.waitForFunction(t => document.querySelector('#main').innerText.includes(t), t, { timeout: 5000 });
  /* The way a person chooses: a click on the field, and the window of the browser. In Firefox the test driver sometimes misses the window once
     a field was emptied, also when the page empties it by itself after a choice, so there it is a click and then the choice */
  const pick = async (sel, choose = true) => {
    if (process.env.BROWSER === 'firefox') { await p.click(sel); if (choose) await p.setInputFiles(sel, f); return; }
    const [c] = await Promise.all([p.waitForEvent('filechooser'), p.click(sel)]); if (choose) await c.setFiles(f);
  };
  await S.show(p, 'payments'); write('ספק ראשון'); await pick('#sx'); await shown('ספק ראשון');
  write('ספק מתוקן'); await pick('#sx'); await shown('ספק מתוקן');
  await pick('#sx', false); assert.equal(await p.evaluate(() => document.querySelector('#sx').files.length), 0);
  await p.evaluate(() => document.querySelector('#sx').dispatchEvent(new Event('cancel', { bubbles: true }))); assert.deepEqual(await p.evaluate(() => [...document.querySelector('#sx').files].map(x => x.name)), ['ספקים.csv']);
  fs.rmSync(dir, { recursive: true });
});
