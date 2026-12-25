/* Shapes of files that programs really write and that a file made for a test does not have. Each one was found in public files
   (a circular of a ministry, the test files of Apache POI) and is built here again with invented content. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, c, p;
before(async () => { S = await H.open(); const user = await S.server.addUser({ modules: await H.modules(S.server) }, { full_name: 'משתמש לדוגמה' }); c = await S.context(); p = await S.signIn(c, user); });
after(async () => { if (S) await S.stop(); });

const u16 = (...n) => { const b = Buffer.alloc(n.length * 2); n.forEach((x, i) => b.writeUInt16LE(x, i * 2)); return b; }, u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
/* one page. Every piece of text is [x, y, text], and pieces take turns with two fonts whose digits have one width, so none are joined by the reader of the PDF */
function pdf(pieces) {
  const text = pieces.map(([x, y, t], i) => `BT /F${i % 2 + 1} 10 Tf 1 0 0 1 ${x} ${y} Tm (${t}) Tj ET`).join('\n');
  const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 6 0 R /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>', `<< /Length ${text.length} >>\nstream\n${text}\nendstream`];
  let out = '%PDF-1.4\n'; const at = parts.map((x, i) => { const n = out.length; out += `${i + 1} 0 obj\n${x}\nendobj\n`; return n; }), end = out.length;
  return Buffer.from(out + `xref\n0 7\n0000000000 65535 f \n${at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size 7 /Root 1 0 R >>\nstartxref\n${end}\n%%EOF`, 'latin1');
}
/* an old Excel workbook with one text in its first cell. more: a formula whose saved text goes on in a second record */
function book(text, more) {
  const rec = (t, ...b) => { const x = Buffer.concat(b); return Buffer.concat([u16(t, x.length), x]); }, str = s => Buffer.concat([u16(s.length), Buffer.from([1]), Buffer.from(s, 'utf16le')]);
  const bof = k => rec(0x809, u16(0x600, k, 0, 0), u32(0), u32(0)), sheet = [bof(16), rec(0x204, u16(0, 0, 0), str(text))];
  if (more) { const s = str(more), cut = 3 + 2 * 10; sheet.push(rec(6, u16(1, 0, 0), Buffer.from([0, 0, 0, 0, 0, 0, 255, 255]), u16(0), u32(0), u16(0)), rec(0x207, s.subarray(0, cut)), rec(0x3C, Buffer.from([1]), s.subarray(cut))); }
  const name = Buffer.concat([Buffer.from([0, 0, 1, 0]), Buffer.from('A')]), head = bof(5).length + 4 + 4 + name.length + 4;
  return Buffer.concat([bof(5), rec(0x85, u32(head), name), rec(10), ...sheet, rec(10)]);
}
/* the outer file of old Excel: entries are [name, content, kind, left, right, child], each content in sectors of its own */
function compound(entries) {
  const pad = (b, n) => Buffer.concat([b, Buffer.alloc((n - b.length % n) % n)]), fat = [], body = [], put = b => { const x = pad(b, 512), n = x.length / 512, s = fat.length; for (let i = 0; i < n; i++) fat.push(i === n - 1 ? 0xFFFFFFFE : s + i + 1); body.push(x); return s; };
  const rows = entries.map(([name, data, kind, left = -1, right = -1, child = -1]) => { const e = Buffer.alloc(128); e.write(name, 0, 'utf16le'); e.writeUInt16LE(name.length * 2 + 2, 64); e[66] = kind;
    e.writeInt32LE(left, 68); e.writeInt32LE(right, 72); e.writeInt32LE(child, 76); if (data) { e.writeUInt32LE(put(data), 116); e.writeUInt32LE(data.length, 120); } return e; });
  const dir = put(Buffer.concat(rows)), at = fat.length; fat.push(0xFFFFFFFD); while (fat.length < 128) fat.push(0xFFFFFFFF);
  const h = Buffer.alloc(512, 0); Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(h); u16(0x3E, 3, 0xFFFE, 9, 6).copy(h, 24); h.writeUInt32LE(1, 44); h.writeUInt32LE(dir, 48); h.writeInt32LE(-2, 60); h.writeInt32LE(-2, 68);
  h.fill(255, 76); h.writeUInt32LE(at, 76); return Buffer.concat([h, ...body, Buffer.concat(fat.map(u32))]);
}
/* a file read on the page: by the Excel reader, the PDF reader or the reader of documents */
const read = (how, name, data) => p.evaluate(async ([how, name, b]) => {
  const f = new File([Uint8Array.from(atob(b), x => x.charCodeAt(0))], name), sheets = window.MosditApp && window.MosditApp.readBook;
  try {
    if (how === 'pdf') return (await window.MosditReaders.pdfLines(await f.arrayBuffer())).map(l => l.items.map(i => i.s));
    if (how === 'xls') return window.MosditXls.read(await f.arrayBuffer()).map(s => s.rows);
    return (await window.MosditDocRead.read(f, sheets)).text;
  } catch (e) { return 'refused: ' + (e.user || e.stack); }
}, [how, name, data.toString('base64')]);
const W = 5.56; // the width of a digit at size 10

test('a number that a PDF cut into pieces is read as it is printed', async () => {
  const lines = await read('pdf', 'a.pdf', pdf([
    [100, 700, '39351'], [100 + 5 * W, 700, '80'],                                  // 3935180
    [100, 680, '31.8.'], [100 + 3 * W + 2 * 2.78, 680, '2026'],                      // 31.8.2026
    [100, 660, '1'], [100 + W, 660, '2'], [100 + 2 * W, 660, '3'], [100 + 3 * W, 660, '4'],
    [100, 640, '100.00'], [100 + 5 * W + 2.78, 640, '250.00'],                      // two whole amounts are two columns
    [100, 620, '15'], [100 + 2 * W + 6, 620, '27'],                                 // a space between them
  ]));
  assert.deepEqual(lines, [['3935180'], ['31.8.2026'], ['1234'], ['250.00', '100.00'], ['27', '15']]);
});

test('old Excel: the workbook of the file, and not one that was put inside it', async () => {
  const inside = book('הקובץ הפנימי'), own = book('הקובץ עצמו');
  /* the folder of the inner file comes after the workbook in the list, and holds a workbook of the same name */
  assert.deepEqual(await read('xls', 'a.xls', compound([['Root Entry', null, 5, -1, -1, 1], ['Workbook', own, 2, -1, 2], ['MBD0001', null, 1, -1, -1, 3], ['Workbook', inside, 2]])), [[['הקובץ עצמו']]]);
  const long = 'טקסט ארוך שממשיך ברשומה שנייה';
  assert.deepEqual(await read('xls', 'a.xls', compound([['Root Entry', null, 5, -1, -1, 1], ['Workbook', book('כותרת', long), 2]])), [[['כותרת'], [long]]]);
});

test('a file that cannot be read says why', async () => {
  const locked = compound([['Root Entry', null, 5, -1, -1, 1], ['EncryptedPackage', Buffer.alloc(600, 7), 2]]);
  assert.match(await read('xls', 'a.xlsx', locked), /^refused: הקובץ נעול בסיסמה/);
  assert.match(await read('doc', 'מכתב.docx', Buffer.from('PK\x03\x04 not a workbook', 'latin1')), /^refused: קובץ Word לא נקרא כאן\. שמרו אותו כ-PDF/);
  /* a picture in the place of an Excel file, on a real screen */
  await S.show(p, 'budget');
  await p.setInputFiles('#bs', { name: 'צילום.csv', mimeType: 'text/csv', buffer: Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.alloc(300)]) });
  await p.waitForFunction(() => /אינו קובץ אקסל או CSV/.test(document.body.innerText));
  assert.doesNotMatch(await p.locator('#main').innerText(), /PNG|IHDR/);
  S.clean();
});
