/* The file for the first grade of a teacher who joins Ofek Hadash, against the Ministry circular of 18/7/2023: 54 fields, | between
   them, 0 in an empty field, and the values each field may hold. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), H = require('./harness.js');
let S, C, heads;
before(async () => {
  S = await H.open(); C = await S.context({ acceptDownloads: true });
  await S.signIn(C, await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] }));
});
after(async () => { if (S) await S.stop(); });

const csv = rows => ({ name: 'ממשק.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n')) });
const good = { 0: '580000008', 1: '12345674', 2: "ג'ורג' לדוגמה", 3: 'רחוב 1', 4: 'עיר', 6: '201903', 7: '201909', 8: '123456', 9: "בי'ס", 10: '123456', 11: '7', 14: 'לא', 15: 'כן', 16: '3', 17: '3', 18: '2', 20: '80.5', 25: '80.33333333', 28: '12.5', 33: '5,120.456', 34: '0.1' };
const row = change => { const r = Array(54).fill(''); for (const [i, v] of Object.entries({ ...good, ...change })) r[i] = v; return r; };
async function open() {
  const p = await C.newPage(); await p.goto(S.HOME + '#ofek'); await p.waitForSelector('#main h1'); await S.loaded(p); await p.click('[data-ot=conv]');
  heads = heads || await p.evaluate(() => { let t; const X = MosditExport; window.MosditExport = { ...X, file: o => { t = o.table[0]; return Promise.resolve(true); } }; document.querySelector('#ct').click(); window.MosditExport = X; return t; });
  return p;
}
const load = async (p, rows) => { await p.setInputFiles('#cf', csv([heads, ...rows])); await p.waitForFunction(() => /מורים בקובץ/.test(document.querySelector('#cm').textContent)); };

test('the file: a header, the 54 fields in the order of the circular, and 0 where nothing was typed', async () => {
  const p = await open(); assert.equal(heads.length, 54); await load(p, [row({})]);
  assert.equal(await p.locator('#cr').innerText(), ''); assert.match(await p.innerText('#cm'), /1 מורים בקובץ, 1 תקינים/);
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#cd')]); assert.match(d.suggestedFilename(), /\.csv$/);
  const [h, r, end] = fs.readFileSync(await d.path(), 'utf8').replace(/^\uFEFF/, '').split('\r\n'), f = r.split('|');
  assert.equal(end, undefined); assert.deepEqual(h.split('|'), heads); assert.equal(f.length, 54); assert.ok(f.every(v => v !== ''));
  assert.deepEqual([1, 2, 5, 9, 12, 14, 15, 19, 20, 25, 28, 32, 33, 34, 53].map(i => f[i]), ['012345674', 'גורג לדוגמה', '0', 'ביס', '0', '0', '1', '0', '80.5', '80.333', '12.5', '0', '5120.46', '0.1', '0']);
  await p.close();
});

test('each rule of the circular that is broken is named, and the teacher stays out of the file', async () => {
  const p = await open(), bad = [[{ 2: 'א'.repeat(31) }, /שם מורה: ארוך מדי, עד 30/], [{ 3: 'רחוב|1' }, /הסימן \|/], [{ 3: 'רחוב 1, =1+1' }, /כנוסחה/], [{ 8: '1234567' }, /ארוך מדי, עד 6/], [{ 14: '2' }, /קביעות בניהול.*כן או לא/], [{ 16: '14' }, /דרגות ההשכלה/], [{ 17: '' }, /חסר: דרגת השכלה/],
    [{ 19: '2' }, /רשימת התפקידים/], [{ 26: '10' }, /הדרכה.*צריך 0/], [{ 28: '25' }, /24\.75/], [{ 11: '7.5' }, /שנים שלמות/], [{ 12: '100' }, /חודשים שלמים/], [{ 25: '1000' }, /שלוש ספרות/], [{ 33: '100000' }, /חמש ספרות/], [{ 34: '-5' }, /ערך חיובי/], [{ 35: 'אבג' }, /לא מספר/]];
  await load(p, [row({}), ...bad.map(x => row(x[0]))]);
  assert.match(await p.innerText('#cm'), new RegExp(`${bad.length + 1} מורים בקובץ, 1 תקינים`));
  const said = await p.locator('#cr tbody tr').evaluateAll(l => l.map(r => r.cells[1].innerText)); assert.equal(said.length, bad.length);
  bad.forEach(([v, re], i) => { assert.match(said[i], re); assert.equal(said[i].split('\n').length, 1, JSON.stringify(v) + ' ' + said[i]); });
  await p.close();
});

test('the screen fits a phone and says where the structure comes from', async () => {
  const p = await open(); await p.setViewportSize({ width: 320, height: 700 }); await p.locator('#obody summary').click();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= 320));
  assert.match(await p.innerText('#obody'), /תוכנת השכר/); assert.equal(await p.locator('#obody a[href*="xozerhamarot"]').count(), 1); await p.close();
});
