/* A scanned certificate 857 (reconcile.js): every number waits for a person, and nothing scanned enters the comparison
   alone. The certificates are drawn here, with invented numbers. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), H = require('./harness.js');
const PHONE = { viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true };
let S, user, p;
const CERT = { year: '2025', amount: '1,234,567.89', supplier: '41234567', type: '06' };
/* a page as a scanner gives it: a picture, a little crooked */
const picture = (d, turn = .01) => p.evaluate(async ([d, turn]) => {
  await document.fonts.load('30px Assistant', 'אב'); const c = document.createElement('canvas'); c.width = 1700; c.height = 1500; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 1700, 1500); x.rotate(turn); x.fillStyle = '#111'; x.font = '34px Assistant'; x.direction = 'rtl'; x.textAlign = 'right';
  x.fillText(d.title || 'אישור על תשלום מס הכנסה לתשלומים החייבים בניכוי מס המקור', 1400, 200);
  if (!d.title) { x.fillText(`שנת מס ${d.year} בין תאריכים 01.01.${d.year} - 31.12.${d.year}`, 1400, 280);
    [['שם הספק', 'מוסד לדוגמה'], ['מספר ספק בחשב הכללי', d.supplier], ['סוג תשלום', d.type], ['תשלומים שבוצעו', d.amount], ['ניכוי מס הכנסה', '0.00']].forEach(([a, b], i) => { x.fillText(a, 1500, 420 + i * 90); x.fillText(b, 900, 420 + i * 90); }); }
  return c.toDataURL('image/jpeg', .8).split(',')[1]; }, [d, turn]).then(b => Buffer.from(b, 'base64'));
/* a PDF that holds only pictures, one on each page */
const pdf = pics => { const out = [], at = []; let n = 0; const add = b => { out.push(Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1')); n += out[out.length - 1].length; }, obj = (i, ...b) => { at[i] = n; add(`${i} 0 obj\n`); b.forEach(add); add('\nendobj\n'); };
  add('%PDF-1.4\n'); obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, `<</Type/Pages/Count ${pics.length}/Kids[${pics.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
  pics.forEach((b, i) => { const k = 3 + i * 3, draw = 'q 612 0 0 540 0 200 cm /I Do Q'; obj(k, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents ${k + 1} 0 R/Resources<</XObject<</I ${k + 2} 0 R>>>>>>`);
    obj(k + 1, `<</Length ${draw.length}>>stream\n${draw}\nendstream`); obj(k + 2, `<</Type/XObject/Subtype/Image/Width 1700/Height 1500/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${b.length}>>stream\n`, b, '\nendstream'); });
  const x = n; add(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${at.length}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`); return Buffer.concat(out); };
const give = async (name, buffer) => { await p.setInputFiles('#r8', [].concat(buffer).map((b, i) => ({ name: i ? i + name : name, mimeType: /pdf$/.test(name) ? 'application/pdf' : 'image/jpeg', buffer: b })));
  await p.waitForFunction(() => { const t = document.querySelector('#rst').textContent; return t && !/^קורא|קורא עמוד/.test(t); }, null, { timeout: 90000 }); return p.locator('#rst').innerText(); };
const values = (i = 0) => p.locator(`[data-w8="${i}"] input`).evaluateAll(l => l.map(x => x.value));
const table = () => p.locator('#rout').innerText();
const shot = (n, q = p) => process.env.SHOTS ? q.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: true }) : 0;

before(async () => { S = await H.open(); user = await S.server.addUser({ modules: await H.modules(S.server) }); p = await S.signIn(await S.context(), user); });
after(() => S.stop());

test('a scanned PDF is read, waits, and enters only after it is approved', async () => {
  await S.show(p, 'mitar'); assert.match(await give('scan.pdf', pdf([await picture(CERT)])), /אישור סרוק אחד מחכה/);
  assert.deepEqual(await values(), [CERT.year, CERT.amount, CERT.supplier, CERT.type]); assert.equal(await table(), '', 'nothing is used yet'); await shot('scan857');
  await p.click('[data-w8] [type=submit]'); assert.match(await table(), /אישור 857[\s\S]*₪1,234,567\.89[\s\S]*מסריקה, אושר ידנית/); assert.equal(await p.locator('[data-w8]').count(), 0); assert.equal(await p.inputValue('#ry'), '2025');
});

test('two certificates in one file, one corrected and one refused', async () => {
  assert.match(await give('two.pdf', pdf([await picture(CERT), await picture({ ...CERT, year: '2024', amount: '500.00' })])), /2 אישורים סרוקים מחכים/); assert.equal(await table(), '', 'a new choice replaces the old one');
  await p.fill('[data-w8="1"] [name=supplier]', '777'); await p.fill('[data-w8="0"] [name=amount]', 'abc'); await p.click('[data-w8="0"] [type=submit]'); assert.match(await p.locator('[data-w8="0"] [role=alert]').innerText(), /הסכום לא תקין/); assert.equal(await table(), '');
  await p.fill('[data-w8="0"] [name=amount]', '1234,50'); await p.click('[data-w8="0"] [type=submit]'); assert.match(await p.innerText('[data-w8="0"] .vmsg'), /1234\.50$/); await p.fill('[data-w8="0"] [name=amount]', '1,234.50'); await p.click('[data-w8="0"] [type=submit]'); assert.match(await table(), /₪1,234\.50/);
  assert.equal((await values())[2], '777', 'what was typed in the other one stays'); await p.click('[data-w8x]'); assert.equal(await p.locator('[data-w8]').count(), 0); assert.doesNotMatch(await p.locator('#ry').innerText(), /2024/);
});

test('a photo, the same certificate twice, and another page', async () => {
  const a = await picture(CERT), b = await picture({ title: 'דף אחר לגמרי בלי שום סכום' });
  assert.match(await give('photo.jpg', [a, a, b]), /2 אישורים סרוקים[\s\S]*לא זוהה כאן אישור 857/);
  await p.click('[data-w8="0"] [type=submit]'); await p.click('[data-w8="0"] [type=submit]'); assert.match(await p.locator('#rst').innerText(), /כבר נמצא בהשוואה/); assert.match(await table(), /אישור אחד/);
});

test('what is missing or uncertain is marked, and never filled in', async () => {
  const line = (...w) => ({ page: 1, items: w.map(([s, conf]) => ({ s, conf })) }), T = line(['אישור על תשלום', 90]), sure = 95;
  const read = l => p.evaluate(l => MitarReconcile.scan857(l), l);
  assert.deepEqual(await read([T, line(['שנת מס', 90], ['2025', 60]), line(['תשלומים שבוצעו', 90])]), { year: '2025', amount: '', supplier: '', type: '', low: ['year'] });
  assert.deepEqual(await read([T, line(['שנת מס', 90], ['01.01.2025', sure], ['31.12.2025', sure])]).then(d => [d.year, d.low]), ['2025', ['year']], 'only the dates were read');
  assert.deepEqual((await read([T, line(['שנת מס', 90], ['2025', sure], ['01.01.2023', sure])])).low, ['year'], 'the dates of the line say another year');
  assert.equal((await read([T, line(['תשלומים שבוצעו', 90]), line(['ניכוי מס הכנסה', 90], ['0.00', sure])])).amount, '', 'the tax below is not the amount');
  assert.equal((await read([T, line(['תשלומים שבוצעו', 90]), line(['-12.30', sure])])).amount, '-12.30');
  assert.equal(await read([T, line(['12.30', sure])]), null);
});

test('on a phone', async () => {
  const c = await S.context(PHONE), q = await S.signIn(c, user), old = p, pic = await picture({ ...CERT, amount: '' }); await S.show(q, 'mitar'); p = q; await give('a.jpg', pic); p = old;
  assert.match(await q.locator('[data-w8]').innerText(), /לא נמצא בסריקה/); assert.ok(await q.evaluate(() => document.documentElement.scrollWidth <= 320)); await shot('scan857-phone', q); await c.close();
});
test('no errors in the browser', () => S.clean());
