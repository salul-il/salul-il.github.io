/* What leaves the site: Excel files, a CSV that comes back in, and paper. All the data is invented.
   A file is opened again and compared with what was put into it, and with what the screen shows.
   Every screen of the menu is laid out as on an A4 page, so a new screen is checked without adding it here. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), H = require('./harness.js');
let S, C, first;
before(async () => {
  S = await H.open(); C = await S.context({ acceptDownloads: true });
  const user = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] });
  await H.organisation(S.server, user, ['expenses', 'upkeep']);
  first = await S.signIn(C, user);
});
after(async () => { if (S) await S.stop(); });

const open = async id => { const p = await C.newPage(); await p.goto(S.HOME + '#' + id); await p.waitForSelector('#main h1'); await S.settle(p); return p; };
const clean = s => s.replace(/[\u200b-\u200f\u2066-\u2069]/g, '');
const amount = s => Number(clean(s).replace(/[₪,\s]/g, ''));
/* presses a button and opens the file it gives: the first sheet as rows, with a letter for the type of every cell */
async function download(p, press) {
  const [d] = await Promise.all([p.waitForEvent('download'), press()]);
  const bytes = [...fs.readFileSync(await d.path())];
  return { name: d.suggestedFilename(), ...await p.evaluate(read, bytes) };
}
async function read(bytes) {                              // runs in the page, with the site's own reader of zip files
  const u = new Uint8Array(bytes), text = new TextDecoder(), v = new DataView(u.buffer), files = {};
  for (let i = 0; v.getUint32(i, true) === 0x04034b50;) {
    const size = v.getUint32(i + 18, true), n = v.getUint16(i + 26, true), start = i + 30 + n + v.getUint16(i + 28, true), way = v.getUint16(i + 8, true), part = u.slice(start, start + size);
    files[text.decode(u.slice(i + 30, i + 30 + n))] = text.decode(way ? await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : part);
    i = start + size;
  }
  const xml = s => new DOMParser().parseFromString(s, 'text/xml'), sheet = xml(files['xl/worksheets/sheet1.xml']), styles = xml(files['xl/styles.xml']);
  const formats = Object.fromEntries([...styles.querySelectorAll('numFmt')].map(f => [f.getAttribute('numFmtId'), f.getAttribute('formatCode')])), xfs = [...styles.querySelectorAll('cellXfs > xf')].map(x => x.getAttribute('numFmtId'));
  const place = c => [...c.getAttribute('r').replace(/\d/g, '')].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1;
  const rows = [...sheet.querySelectorAll('row')].map(r => [...r.querySelectorAll('c')].reduce((row, c) => { row[place(c)] = cell(c); return row; }, []));
  function cell(c) {
    const t = c.getAttribute('t'), id = xfs[c.getAttribute('s') || 0], f = formats[id] || id;
    if (t === 'inlineStr') return ['s', c.textContent];
    return c.textContent === '' ? null : [/y/.test(f) || f === '14' ? 'd' : /%/.test(f) || f === '9' || f === '10' ? '%' : 'n', Number(c.textContent)];
  }
  return { rows, rtl: sheet.querySelector('sheetView').getAttribute('rightToLeft'), formulas: sheet.querySelectorAll('f').length };
}
const serial = (y, m, d) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5;

test('an Excel file keeps numbers, dates, leading zeros and text as they are', async () => {
  const p = await open('vat');
  const f = await download(p, () => p.evaluate(() => MosditExport.file({ what: 'בדיקה', name: 'בדיקה.csv',
    table: [['שם', 'מספר זהות', 'סכום', 'תאריך', 'אחוז', 'הערה'], ['דוגמה', '012345678', 1234.5, '05/03/2027', '7.5%', '=1+1'], ['א', '000000018', -3, '31.12.2026', '', '-5'], ['ב', '1', 0, '31/02/2026', '', '<b>&"']] })));
  assert.equal(f.name, 'בדיקה.xlsx'); assert.equal(f.rtl, '1', 'right to left'); assert.equal(f.formulas, 0);
  assert.deepEqual(f.rows[1], [['s', 'דוגמה'], ['s', '012345678'], ['n', 1234.5], ['d', serial(2027, 3, 5)], ['%', 0.075], ['s', '=1+1']]);
  assert.deepEqual(f.rows[2].slice(0, 4), [['s', 'א'], ['s', '000000018'], ['n', -3], ['d', serial(2026, 12, 31)]]);
  assert.deepEqual(f.rows[2][5], ['s', '-5'], 'text stays text');
  assert.deepEqual([f.rows[3][2], f.rows[3][3], f.rows[3][5]], [['n', 0], ['s', '31/02/2026'], ['s', '<b>&"']], 'a date that does not exist stays as it was typed');
  /* the same file comes back in through the site's own reader, without the mark and without the last line */
  const back = await p.evaluate(async () => { const k = { at: new Date(), code: 'ABCD1234' }, rows = [['שם', 'מספר זהות'], ['דוגמה', '012345678']], b = MosditExport.book(rows, k); return MosditExport.strip((await MosditReaders.xlsx(await new Response(b).arrayBuffer()))[0].rows); });
  assert.deepEqual(back, [['שם', 'מספר זהות'], ['דוגמה', '012345678']]);
  await p.close();
});

test('payments of parents: the file and its totals are what the screen shows', async () => {
  const p = await open('parents'); await p.evaluate(async () => {
    const uid = await Backend.uid(), kid = (id, name) => ({ id, name, cls: 'ז1', parent: '' });
    await LocalFiles.setNote(uid, 'parents', [{ id: 's', name: 'מוסד לדוגמה', year: 'תשפ״ז', kids: [kid('a', 'דוגמה א'), kid('b', 'דוגמה ב')], over: {},
      charges: [{ id: 'c', name: 'חיוב', type: 'אחר', ag: 100010, due: '2026-10-31', n: 1, cls: '' }], pays: [{ id: 'p', kid: 'a', date: '2026-11-01', ag: 40005, c: '', way: '' }] }]);
  });
  await p.reload(); await p.waitForSelector('#sx');
  const f = await download(p, () => p.click('#sx')), rows = f.rows.filter(r => r[3] && r[3][0] === 'n'), screen = await p.$$eval('#stt tbody tr', x => x.map(r => [...r.cells].map(c => c.textContent)));
  assert.equal(rows.length, 3); assert.match(f.name, /^תשלומי הורים .*\.xlsx$/);
  for (const i of [0, 1]) assert.deepEqual(rows[i].slice(3, 8).map(c => c[1]), screen[i].slice(2, 7).map(amount), 'row ' + i);
  assert.deepEqual(rows[2].slice(3, 9).map(c => c[1]), [2000.2, 400.05, 0, 1600.15, 1600.15, 0], 'the totals');
  await p.close();
});

/* ---------- paper ---------- */
/* the site is laid out as on an A4 page with margins of 12 mm */
async function paper(p) {
  await p.evaluate(() => dispatchEvent(new Event('beforeprint')));
  const width = await p.evaluate(() => document.body.classList.contains('pwide') || !!document.querySelector('.ttland')) ? 1031 : 703;
  const size = p.viewportSize(); await p.emulateMedia({ media: 'print' }); await p.setViewportSize({ width, height: 900 });
  const bad = await p.evaluate(w => {
    const seen = e => e.checkVisibility() && e.getClientRects().length, out = [], light = c => { const [r, g, b] = c.match(/[\d.]+/g).map(Number); return (r * 299 + g * 587 + b * 114) / 1000; };
    for (const e of document.querySelectorAll('#main table, #main .res, #main input, #main .big')) if (seen(e)) { const r = e.getBoundingClientRect(); if (r.left < -2 || r.right > w + 2) out.push(`cut: ${e.tagName}.${e.className} ${Math.round(r.left)}..${Math.round(r.right)} of ${w}`); }
    for (const e of document.querySelectorAll('.top, nav, .btn, .toast')) if (seen(e)) out.push('printed: ' + e.className + ' ' + e.textContent.slice(0, 20));
    for (const e of document.querySelectorAll('#main .res *, #main h1, #main td, #main p')) if (seen(e) && e.textContent.trim() && light(getComputedStyle(e).color) > 130) { out.push(`too light on paper: ${e.className || e.tagName}`); break; }
    return out;
  }, width);
  await p.emulateMedia({ media: null }); await p.setViewportSize(size); await p.evaluate(() => dispatchEvent(new Event('afterprint')));
  assert.deepEqual(await p.evaluate(() => [document.querySelectorAll('#pmark').length, document.body.classList.contains('pwide'), document.querySelectorAll('[style*="--pz"]').length]), [0, false, 0], 'nothing is left after printing');
  return bad;
}
for (const theme of ['light', 'dark']) test(`every screen fits on paper and is readable, ${theme} colours`, async () => {
  const p = await open('vat'), bad = {}; await p.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
  for (const id of await H.topics(first)) { await S.show(p, id); const b = await paper(p); if (b.length) bad[id] = b.slice(0, 4); }
  assert.deepEqual(bad, {}); await p.close();
});

test('a name that opens something is printed, and an action is not', async () => {
  const p = await open('vat'); await p.emulateMedia({ media: 'print' });
  const seen = await p.evaluate(() => { const d = document.createElement('div'); document.querySelector('#main').append(d);
    d.innerHTML = ['class="link" data-fo="1"', 'class="link" data-sv="1"', 'class="link" data-go="1"', 'class="link" data-ko="1"', 'class="link" id="act"', 'class="x"'].map(a => `<button ${a}>a</button>`).join('');
    const out = [...d.children].map(e => e.getClientRects().length); d.remove(); return out; });
  await p.close();
  assert.deepEqual(seen, [1, 1, 1, 1, 0, 0]);
});
test('a timetable of many employees is printed in full, ten columns on a page', async () => {
  const p = await open('timetable'); await p.evaluate(async () => {
    const d = MosditTimetable.newData(), v = d.versions[0]; v.classes = Array.from({ length: 12 }, (_, i) => ({ id: 'c' + i, name: 'ז' + (i + 1) }));
    v.staff = Array.from({ length: 23 }, (_, i) => ({ id: 's' + i, name: 'עובדת לדוגמה ' + (i + 1), table: '-1', base: '', others: '', roles: [], bagrut: [] }));
    v.staff.forEach((s, i) => { for (let day = 0; day < 5; day++) for (let h = 1; h < 7; h++) v.slots[[s.id, day, h].join('|')] = { t: 'front', c: 'c' + (i + h) % 12, b: 'מתמטיקה' }; });
    await LocalFiles.setNote(await Backend.uid(), 'timetable', d);
  });
  await p.reload(); await p.click('[data-tt=views]'); await p.selectOption('#wk', 'inst');
  const seen = await p.$$eval('.ttprint .onprint thead tr', x => x.map(r => [...r.cells].slice(2).map(c => c.textContent)));
  assert.deepEqual(seen.map(x => x.length), [8, 8, 7]); assert.equal(new Set(seen.flat()).size, 23, 'every employee once');
  assert.deepEqual(await paper(p), []);
  if (process.env.OUT) await p.pdf({ path: process.env.OUT + '/timetable-23.pdf', format: 'A4' });
  /* the button gives the printer a clear name, and puts the title of the tab back */
  const t = await p.evaluate(async () => { let name; window.print = () => { name = document.title; }; const old = document.title; await MosditExport.print('מערכת שעות', 1); return [name, document.title === old]; });
  assert.match(t[0], /^מערכת שעות \d+-\d+-\d{4}$/); assert.equal(t[1], true);
  await p.close();
});
test('no errors, and no request to another site', () => S.clean());
