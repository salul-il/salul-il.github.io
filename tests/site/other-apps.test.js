/* Files that other programs saved (LibreOffice, openpyxl, xlwt): the same payments, in every shape a customer may send.
   What is brought in is compared with what is in the file, and what is not clear in it is asked and not guessed.
   The files are in fixtures/other-apps, and make.py there made them. All names are invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), H = require('./harness.js');
const DIR = path.join(__dirname, 'fixtures/other-apps'), file = n => path.join(DIR, n), all = fs.readdirSync(DIR).filter(f => !f.endsWith('.py'));
let S, p, user;
before(async () => { S = await H.open(); user = await S.server.addUser({ modules: await H.modules(S.server) }, { full_name: 'משתמש לדוגמה' }); p = await S.signIn(await S.context(), user); });
after(async () => { if (S) await S.stop(); });

/* a way to pay that is not in the list of the site (העברה) is kept as another one */
const TRUE = ['דוגמני אורי|01/12/2026|180|אשראי', 'דוגמני נועה|15/01/2027|1250.5|מזומן', 'לדוגמה תמר|03/02/2027|90|אשראי', 'לדוגמה יונתן|31/03/2027|45.9|אחר'];
const KIDS = [['דוגמני אורי', 'ג1'], ['דוגמני נועה', 'ג1'], ['לדוגמה תמר', 'ד2'], ['לדוגמה יונתן', 'ד2']];
const FIRST = 'button[data-bk="0"]', SECOND = 'button[data-bk="1"]';
/* the payments part of the parents screen, with the four pupils of the files and nothing paid */
async function open(page = p) {
  await page.evaluate(async kids => { window.MosditParents.reset(); await window.LocalFiles.setNote(await window.Backend.uid(), 'parents', [{ id: 's1', name: 'מוסד לדוגמה', year: 'תשפ״ז', kids: kids.map(([name, cls], i) => ({ id: 'k' + i, name, cls, parent: '', off: {} })), charges: [], pays: [], calls: [] }]); }, KIDS);
  await S.show(page, 'parents'); await page.click('#main .btabs [data-pt=pay], #main .btabs button:has-text("תשלומים")');
  await page.waitForSelector('input[type=file][id$="-f"]');
}
/* chooses a file and answers the questions in their order: [[words that must be in the question, the button], …]. Returns what would enter, and why not */
async function bring(name, answers = [], page = p) {
  await page.setInputFiles('input[type=file][id$="-f"]', typeof name === 'string' ? file(name) : name);
  for (const [say, button] of answers) {
    const d = page.locator('dialog.sure[open]'); await d.waitFor(); const t = await d.innerText();
    for (const w of [].concat(say)) assert.match(t, w, `${name.name || name}: the question`); await d.locator(button).click();
  }
  await page.waitForFunction(() => document.querySelector('dialog.sure[open]') || document.querySelector('.intake h3') || /./.test(document.querySelector('.intake [role=status]').innerText.replace('קורא את הקובץ…', '')));
  assert.equal(await page.locator('dialog.sure[open]').count(), 0, `${name.name || name}: a question that was not expected: ${await page.locator('dialog.sure[open]').allInnerTexts()}`);
  return page.evaluate(() => ({ said: document.querySelector('.intake [role=status]').innerText, bad: [...document.querySelectorAll('.intake .vlist li')].map(x => x.innerText),
    add: [...(document.querySelector('.intake h3 + .scroll') || document.createElement('i')).querySelectorAll('tbody tr')].map(r => [...r.cells].slice(0, 4).map(c => c.innerText.trim()).join('|')) }));
}

test('the same payments from every program, and nothing is asked when all is clear', async () => {
  await open();
  for (const f of ['openpyxl.xlsx', 'openpyxl-iso.xlsx', 'xlwt.xls', 'libreoffice.xlsx', 'libreoffice.xls', 'formula-saved.xlsx', 'text-amounts.xlsx', 'hidden-sheet.xlsx', 'cover-sheet.xlsx'])
    assert.deepEqual(await bring(f), { said: '', bad: [], add: TRUE }, f);
});

test('a file that counts its dates from 1904 gives the same dates', async () => {
  for (const f of all.filter(f => f.includes('1904'))) assert.deepEqual(await bring(f), { said: '', bad: [], add: TRUE }, f);
});

test('dates with the month first are asked about, and both answers are kept', async () => {
  for (const f of ['american.csv', 'libreoffice.csv']) {
    const q = [/באיזה סדר/, /01\/15\/2027/, /12 בינואר/, /1 בדצמבר/];
    assert.deepEqual((await bring(f, [[q, SECOND]])).add, TRUE, f);
    const day = await bring(f, [[q, FIRST]]); assert.deepEqual(day.add, ['דוגמני אורי|12/01/2026|180|אשראי', 'לדוגמה תמר|02/03/2027|90|אשראי']); assert.equal(day.bad.filter(x => /תאריך לא ברור/.test(x)).length, 2);
  }
  const csv = L => ({ name: 'f.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeffשם מלא,סכום,תאריך\r\n' + L.map(d => `דוגמני אורי,10,${d}`).join('\r\n')) });
  /* the first day of every month, as an American computer writes it */
  const firsts = await bring(csv(['9/1/2026', '10/1/2026', '11/1/2026']), [[[/לא ברור אם היום או החודש/], SECOND]]);
  assert.deepEqual(firsts.add.map(x => x.split('|')[1]), ['01/09/2026', '01/10/2026', '01/11/2026']);
  assert.equal((await bring(csv(['1/9/2026', '15/9/2026', '3/10/2026']))).add.length, 3); // the usual order: nothing to ask
});

test('hidden rows, two sheets, and merged cells', async () => {
  for (const f of all.filter(f => /hidden-row|-hidden\./.test(f))) {
    const q = [/שורה מוסתרת אחת/, /נועה/];
    assert.deepEqual((await bring(f, [[q, FIRST]])).add, TRUE.filter(x => !x.includes('נועה')), f); assert.deepEqual((await bring(f, [[q, SECOND]])).add, TRUE, f);
  }
  for (const f of all.filter(f => /two/.test(f))) {
    assert.deepEqual((await bring(f, [[[/כמה גיליונות/, /תשלומים/, /ינואר/], FIRST]])).add, TRUE, f);
    assert.deepEqual((await bring(f, [[/כמה גיליונות/, SECOND]])).add, ['לדוגמה תמר|20/01/2027|70|מזומן'], f);
  }
  for (const f of all.filter(f => f.includes('merged'))) assert.deepEqual(await bring(f), { said: '', bad: [], add: TRUE }, f);
  const cancel = await bring('two-sheets.xlsx', [[/כמה גיליונות/, 'button.link']]); assert.match(cancel.said, /הקליטה בוטלה/); assert.deepEqual(cancel.add, []);
});

test('a formula that was not calculated, and a cell with a fault, are not read as empty', async () => {
  assert.match((await bring('formula.xlsx')).said, /תא אחד עם נוסחה שהתוצאה שלה לא שמורה/);
  for (const f of ['error.xlsx', 'error.xls']) { const r = await bring(f); assert.deepEqual(r.add, TRUE.slice(1), f); assert.match(r.bad.join(), /דוגמני אורי.*סכום לא תקין/); }
});

test('the questions on a phone, with the keyboard, and when leaving in the middle', async () => {
  const c = await S.context({ viewport: { width: 320, height: 640 }, colorScheme: 'dark' }), q = await S.signIn(c, user); await open(q);
  await q.setInputFiles('input[type=file][id$="-f"]', file('american.csv')); const d = q.locator('dialog.sure[open]'); await d.waitFor();
  if (process.env.SHOTS) await q.screenshot({ path: `${process.env.SHOTS}/bookcheck.png` });
  assert.ok(await q.evaluate(() => { const r = document.querySelector('dialog.sure').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }));
  await q.evaluate(fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')); assert.deepEqual((await q.evaluate(() => window.axe.run('dialog.sure', { resultTypes: ['violations'] }))).violations.map(v => v.id), []);
  await q.keyboard.press('Escape'); await q.waitForFunction(() => /הקליטה בוטלה/.test(document.querySelector('.intake [role=status]').innerText)); await c.close();
});

test('two accounts in one bank file: which one is asked', async () => {
  const x = await p.evaluate(async () => {
    const H = { readBook: async () => [100, 200, 300].map((n, i) => ({ name: 'חשבון ' + (i + 1), rows: i === 2 ? [['סיכום'], ['בלי תנועות']] : [['תאריך', 'תיאור', 'חובה', 'זכות', 'יתרה'], ['01/12/2026', 'הפקדה', '', String(n), String(n)]] })), xlDate: () => null, findCol: (h, n) => h.findIndex(v => n.includes(v)) };
    const wait = window.BankBook.read({ size: 1 }, H, { ask: true }); await new Promise(r => setTimeout(r, 50));
    const said = document.querySelector('dialog.sure').innerText; document.querySelector('[data-bk="1"]').click(); return { said, net: (await wait).rows.map(r => r.net) };
  });
  assert.match(x.said, /חשבון 1[\s\S]*חשבון 2/); assert.doesNotMatch(x.said, /חשבון 3/); assert.deepEqual(x.net, [200]);
});

test('no errors, and no request to another site', () => S.clean());
