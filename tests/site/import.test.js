/* Staff and timetable from a file (timetable-import.js): the shapes that are read, what is asked, and what is refused.
   All names are invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, p;
before(async () => { S = await H.open(); const u = await S.server.addUser({ modules: await H.modules(S.server) }, { full_name: 'משתמש לדוגמה' }); p = await S.signIn(await S.context(), u); });
after(async () => { if (S) await S.stop(); });

const csv = rows => ({ name: 'f.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(c => /[",\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\r\n')) });
/* a small xlsx without compression. sheets: [{name, rows, merges:['A1:B2']}] */
function xlsx(sheets) {
  const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'), col = i => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + i % 26), NS = 'http://schemas.openxmlformats.org/';
  const files = {
    'xl/workbook.xml': `<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="r${i}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${NS}package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="r${i}" Target="s${i}.xml"/>`).join('')}</Relationships>`,
    ...Object.fromEntries(sheets.map((s, i) => [`xl/s${i}.xml`, `<worksheet xmlns="${NS}spreadsheetml/2006/main"><sheetData>${s.rows.map((r, y) => r.some(c => c !== '') ? `<row r="${y + 1}">${r.map((c, k) => c === '' ? '' : `<c r="${col(k)}${y + 1}" t="inlineStr"><is><t>${x(c)}</t></is></c>`).join('')}</row>` : '').join('')}</sheetData><mergeCells>${(s.merges || []).map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells></worksheet>`])) };
  const body = [], dir = []; let at = 0;
  for (const [n, t] of Object.entries(files)) {
    const name = Buffer.from(n), data = Buffer.from(t), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42);
    body.push(h, name, data); dir.push(c, name); at += 30 + name.length + data.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(sheets.length + 2, 8); e.writeUInt16LE(sheets.length + 2, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return { name: 'f.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.concat([...body, d, e]) };
}
const note = () => p.evaluate(async () => { await new Promise(r => setTimeout(r, 150)); return window.LocalFiles.getNote(await window.Backend.uid(), 'timetable'); });
/* the saved timetable as lines: name, day, hour, class or type, subject */
const lines = async () => { const v = (await note()).versions[0]; return Object.entries(v.slots).map(([k, s]) => { const [w, d, h] = k.split('|'); return [v.staff.find(x => x.id === w).name, +d, +h, s.t === 'front' ? v.classes.find(c => c.id === s.c).name : s.t, s.b].join('|'); }).sort(); };
async function open(empty = true) {
  if (empty) await p.evaluate(async () => window.LocalFiles.delNote(await window.Backend.uid(), 'timetable'));
  await S.show(p, 'timetable'); await p.click('[data-tt=load]');
}
const load = async f => { await p.setInputFiles('#xf', f); await p.waitForSelector('#x1 .panel'); };
const said = () => p.locator('#xs').innerText();

test('a list with a row for each hour, then the same file again, and undo', async () => {
  await open();
  const f = csv([['מערכת שעות'], ['שם המורה', 'טלפון', 'יום', 'שעה', 'כיתה', 'מקצוע'], ['כהן דנה', '0500000000', 'א', '1', "ט'1", 'מתמטיקה'], ['כהן דנה', '', 'יום ב\'', '2-3', 'ט 1', 'מתמטיקה'],
    ['לוי רון', '', 'ראשון', '1', 'ט2', 'שהייה'], ['לוי רון', '', 'שלישי', '08:00', 'ט2', 'אנגלית'], ['לוי רון', '', 'שבת', '1', 'ט2', 'אנגלית'], ['כהן דנה', '', 'א', '1', 'ט2', 'מתמטיקה'], ['לוי רון', '', 'ד', '9', '', 'ישיבה'], ['לוי רון', '', 'ה', '15', 'ט2', 'אנגלית']]);
  await load(f); assert.equal(await said(), '2 עובדים חדשים, 2 כיתות חדשות, 4 שעות.');
  const bad = await p.locator('#x2 tbody').innerText();
  for (const x of ['08:00', 'שבת', 'יותר משיעור אחד ביום ראשון בשעה 1', 'שעה 15 לא נתמכת']) assert.ok(bad.includes(x), x + ' is not explained');
  await p.selectOption('#xr', 'role'); assert.match(await said(), /5 שעות/);
  await p.click('#xa'); await p.waitForSelector('#xb');
  assert.deepEqual(await lines(), ["כהן דנה|0|1|ט'1|מתמטיקה", "כהן דנה|1|2|ט'1|מתמטיקה", "כהן דנה|1|3|ט'1|מתמטיקה", 'לוי רון|0|1|stay|', 'לוי רון|3|9|role|ישיבה']);
  const v = (await note()).versions[0]; assert.deepEqual(v.hours, [8, 8, 8, 9, 8, 0]); assert.ok(!JSON.stringify(v).includes('0500000000'), 'a column that is not needed was kept');
  await load(f); await p.selectOption('#xr', 'role'); assert.match(await said(), /^0 עובדים חדשים, 0 כיתות חדשות, 0 שעות\. כבר נמצאות במערכת: 5/); assert.ok(await p.locator('#xa').isDisabled());
  await load(csv([['שם מלא', 'יום', 'שעה', 'כיתה', 'מקצוע'], ['כהן דנה', 'א', '1', 'ט1', 'אנגלית']]));
  assert.match(await said(), /לא ייכנסו.*: 1/); await p.selectOption('#xp', '0'); await p.click('#xa'); await p.waitForSelector('#xb');
  assert.ok((await lines()).includes("כהן דנה|0|1|ט'1|אנגלית")); await p.click('#xb'); assert.ok((await lines()).includes("כהן דנה|0|1|ט'1|מתמטיקה"), 'undo did not bring back the hour');
  S.clean();
});

test('names only, a similar name is asked, and the reform of new staff', async () => {
  await open(); await load(csv([['משפחה', 'שם פרטי', 'מספר זהות'], ['כהן', 'דנה', '000000018'], ['לוי', 'רון', '']]));
  await p.selectOption('#xe', '0'); await p.click('#xa'); await p.waitForSelector('#xb');
  let v = (await note()).versions[0]; assert.deepEqual(v.staff.map(x => [x.name, x.table]), [['כהן דנה', '0'], ['לוי רון', '0']]); assert.ok(!JSON.stringify(v).includes('000000018'));
  await load(csv([['שם מלא', 'יום', 'שעה', 'כיתה', 'מקצוע'], ['דנה כהן', 'ב', '1', 'י1', 'היסטוריה']]));
  assert.ok(await p.locator('#xa').isDisabled(), 'a similar name was joined without asking');
  await p.selectOption('#xq0', 'new'); assert.match(await said(), /^עובד חדש אחד/); await p.selectOption('#xq0', 'same'); assert.match(await said(), /^0 עובדים חדשים, כיתה חדשה אחת, שעה אחת/);
  await p.click('#xa'); await p.waitForSelector('#xb'); assert.deepEqual(await lines(), ['כהן דנה|1|1|י1|היסטוריה']); S.clean();
});

test('an Excel file with a table for each class: merged double lessons, two tables in a sheet', async () => {
  await open();
  const days = ['שעה', 'ראשון', 'שני', 'שלישי'];
  await load(xlsx([{ name: 'חטיבה', merges: ['A1:D1', 'B3:B4'], rows: [['מערכת שעות כיתה ט1', '', '', ''], days, ['1 (08:00-08:45)', 'מתמטיקה\nכהן דנה', 'אנגלית - לוי רון', 'תנ"ך\nבר-לב נעה\nחדר 12'], ['2', '', 'אנגלית, לוי רון', 'ספורט'], ['', '', '', ''],
    ['כיתה ט2', '', '', ''], days, ['1', 'אנגלית\nלוי רון', '', ''], ['2', 'אנגלית\nלוי רון\nמתמטיקה\nגל אור', '', '']] }]));
  assert.equal(await p.inputValue('#xk'), 'cls'); assert.equal(await p.inputValue('#xo'), '', 'the order inside a cell was guessed'); assert.ok(!await p.locator('#xs').count());
  await p.selectOption('#xo', 'second'); assert.deepEqual(await p.locator('[data-tn]').evaluateAll(a => a.map(x => x.value)), ['ט1', 'ט2']);
  assert.match(await p.locator('#x2 tbody').innerText(), /ספורט.*חסר שם המורה/); await p.click('#xa'); await p.waitForSelector('#xb');
  assert.deepEqual(await lines(), ['בר-לב נעה|2|1|ט1|תנ"ך', 'גל אור|0|2|ט2|מתמטיקה', 'כהן דנה|0|1|ט1|מתמטיקה', 'כהן דנה|0|2|ט1|מתמטיקה', 'לוי רון|0|1|ט2|אנגלית', 'לוי רון|0|2|ט2|אנגלית', 'לוי רון|1|1|ט1|אנגלית', 'לוי רון|1|2|ט1|אנגלית']);
  S.clean();
});

test('a table for each staff member, and one general table in both directions', async () => {
  await open();
  await load(xlsx([{ name: 'כהן דנה', rows: [['שעה', 'א', 'ב', 'ג'], ['1', 'ט1\nמתמטיקה', 'שהייה', 'פרטני'], ['2', 'ט2\nמתמטיקה', '', 'ישיבת צוות']] }]));
  await p.selectOption('#xk', 'who'); assert.equal(await p.inputValue('#xo'), 'first', 'a class is recognised by its name'); await p.click('#xa'); await p.waitForSelector('#xb');
  assert.deepEqual(await lines(), ['כהן דנה|0|1|ט1|מתמטיקה', 'כהן דנה|0|2|ט2|מתמטיקה', 'כהן דנה|1|1|stay|', 'כהן דנה|2|1|ind|']);
  const general = [['יום', 'שעה', 'ט1', 'ט2'], ['ראשון', '1', 'מתמטיקה\nכהן דנה', 'אנגלית\nלוי רון'], ['', '2', 'אנגלית\nלוי רון', ''], ['שני', '1', '', 'מתמטיקה\nכהן דנה']], want = ['כהן דנה|0|1|ט1|מתמטיקה', 'כהן דנה|1|1|ט2|מתמטיקה', 'לוי רון|0|1|ט2|אנגלית', 'לוי רון|0|2|ט1|אנגלית'];
  for (const rows of [general, general[0].map((_, i) => general.map(r => r[i]))]) {
    await open(); await load(xlsx([{ name: 'גיליון1', rows }])); assert.equal(await p.inputValue('#xk'), 'cls'); await p.selectOption('#xo', 'second'); await p.click('#xa'); await p.waitForSelector('#xb'); assert.deepEqual(await lines(), want);
  }
  S.clean();
});

test('a large file, and the screen with everything on it on the narrowest phone', async () => {
  await open(); const rows = [['שם מלא', 'יום', 'שעה', 'כיתה', 'מקצוע']], D = 'אבגדה';
  for (let w = 0; w < 300; w++) for (let d = 0; d < 5; d++) for (let h = 1; h <= 7; h++) rows.push([`עובד לדוגמה מספר ${w}`, D[d], h, 'ט' + (w % 40), 'מקצוע ' + (w % 9)]);
  rows.push(['מספר 5 לדוגמה עובד', 'ו', 1, 'ט1', 'x'], ['עובד לדוגמה מספר 1', 'ו', 1, '', 'ישיבה'], ['עובד לדוגמה מספר 1', 'ק', 1, '', '']);
  const t = Date.now(); await load(csv(rows)); await p.waitForSelector('#xs'); assert.ok(Date.now() - t < 5000, 'reading took ' + (Date.now() - t)); assert.match(await said(), /^300 עובדים חדשים, 40 כיתות חדשות, 10501 שעות/);
  await p.setViewportSize({ width: 320, height: 640 }); await p.evaluate(require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'));
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'scrolls sideways');
  const r = await p.evaluate(() => window.axe.run({ exclude: ['#toast'] }, { resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })); assert.deepEqual(r.violations.map(v => v.id), []);
  await p.setViewportSize({ width: 1366, height: 900 }); S.clean();
});

test('a file that is not a timetable changes nothing, and text from a file is not run as code', async () => {
  await open(); await load(csv([['סכום', 'תאריך'], ['100', '01/01/2026']])); assert.match(await p.locator('#x2').innerText(), /סמנו באיזו עמודה/);
  await load(csv([['שם מלא', 'יום', 'שעה', 'כיתה', 'מקצוע'], ['<img src=x onerror=window.bad=1>', 'א', '1', '<b>ט</b>', '<i>x</i>'], ['ב', 'ק"ק<img src=x onerror=window.bad=1>', '1', '', '']]));
  assert.equal(await p.locator('#x2 img').count(), 0); assert.equal(await p.evaluate(() => window.bad), undefined);
  assert.equal((await note() || { versions: [{ staff: [] }] }).versions[0].staff.length, 0, 'something was saved before it was approved'); S.clean();
});

test('with two institutions, only the timetable of the chosen one changes', async () => {
  const inst = c => ({ code: c, name: 'מוסד ' + c, amuta: '580000008', amuta_name: 'עמותה לדוגמה' });
  const u = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [inst('123456'), inst('654321')] }, { full_name: 'משתמש לדוגמה' }), was = p;
  p = await S.signIn(await S.context(), u);
  const choose = c => p.evaluate(c => { const s = [...document.querySelectorAll('header select, .top select')].find(s => [...s.options].some(o => o.value.includes(c))); s.value = [...s.options].find(o => o.value.includes(c)).value; s.dispatchEvent(new Event('change', { bubbles: true })); }, c);
  for (const [c, n] of [['123456', 'כהן דנה'], ['654321', 'לוי רון']]) {
    await choose(c); await open(false); await load(csv([['שם מלא', 'יום', 'שעה', 'כיתה', 'מקצוע'], [n, 'א', '1', 'ט1', 'אנגלית']])); await p.click('#xa'); await p.waitForSelector('#xb');
  }
  const v = (await note()).versions; assert.deepEqual(v.map(x => [x.inst, x.staff.map(s => s.name)]).sort(), [['123456', ['כהן דנה']], ['654321', ['לוי רון']]]); p = was; S.clean();
});
