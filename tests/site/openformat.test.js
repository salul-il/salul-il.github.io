/* The uniform file (BKMVDATA) of bookkeeping programs. Every file here is built by the test from the positions printed in the
   instructions of the Tax Authority, with invented names and numbers. No real file has been tried. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), zlib = require('zlib'), H = require('./harness.js');
let S, p;
before(async () => { S = await H.open(); p = await S.signIn(await S.context(), await S.server.addUser({ modules: await H.modules(S.server) })); await S.loaded(p);
  /* the site downloads this file only with a screen that reads such a file, and until a screen does, not at all */
  if (!await p.evaluate(() => !!window.MosditOpenFormat)) await p.addScriptTag({ url: S.HOME + 'assets/openformat.js' }); });
after(async () => { if (S) await S.stop(); });

/* ---- building a file ---- */
const enc = { win: c => c >= 0x5d0 && c <= 0x5ea ? [c - 0x5d0 + 0xe0] : [c], dos: c => c >= 0x5d0 && c <= 0x5ea ? [c - 0x5d0 + 0x80] : [c], utf8: c => [...Buffer.from(String.fromCharCode(c))] };
const bytes = (s, e = 'win') => Buffer.from([...s].flatMap(c => enc[e](c.charCodeAt(0))));
/* a record of n characters, with each value at its place, from 1 */
const rec = (n, parts) => { const a = Array(n).fill(' '); for (const [at, s] of parts) [...String(s)].forEach((c, i) => { a[at - 1 + i] = c; }); return a.join(''); };
const no = (v, n) => String(v).padStart(n, '0'), txt = (s, n) => String(s).padEnd(n).slice(0, n), sum = v => (v < 0 ? '-' : '+') + no(Math.round(Math.abs(v) * 100), 14);
const ID = no(1, 9), MAIN = no(777, 15), MARK = '&OF1.31&';
const A100 = () => rec(95, [[1, 'A100'], [5, no(1, 9)], [14, ID], [23, MAIN], [38, MARK]]);
const Z900 = n => rec(110, [[1, 'Z900'], [5, no(n, 9)], [14, ID], [23, MAIN], [38, MARK], [46, no(n, 15)]]);
const B110 = (a, minus = true) => rec(376, [[1, 'B110'], [5, no(2, 9)], [14, ID], [23, txt(a.code, 15)], [38, txt(a.name, 50)], [88, txt(a.sort || '', 15)], [103, txt(a.sortname || '', 30)], [133, txt('רחוב סודי', 50)], [278, sum(a.open || 0)], [293, sum(a.debit || 0)], [308, sum(minus ? -(a.credit || 0) : a.credit || 0)], [323, no(a.f || 0, 4)]]);
const B100 = (code, side, v, date = '20250310') => rec(317, [[1, 'B100'], [14, ID], [157, date], [165, date], [173, txt(code, 15)], [203, side], [207, sum(v)]]);
const INI = (o = {}) => [rec(466, [[1, 'A000'], [10, no(o.total || 9, 15)], [25, ID], [34, o.main || MAIN], [49, MARK], [65, txt('תוכנה לדוגמה', 20)], [185, o.kind || 2], [215, txt('מוסד לדוגמה', 50)], [363, '2025'], [367, o.from || '20250101'], [375, o.to || '20251231'], [396, o.chars || 1], [417, o.cur || 'ILS']]), 'B110' + no(o.cards ?? 4, 15), ''].join('\r\n');
const CARDS = [
  { code: '1001', name: 'בנק לדוגמה', sort: '10', sortname: 'בנקים', open: 1000.5, debit: 5000, credit: 2000.25 },
  { code: '2001', name: 'ספק (דמיוני) 24/7', sort: '20', sortname: 'ספקים', open: -1000.5, debit: 0, credit: 300 },
  { code: '4001', name: 'תרומות', sort: '40', sortname: 'הכנסות', credit: 5000 },
  { code: '6001', name: 'אחזקת מבנים', sort: '60', sortname: 'הוצאות', debit: 2300.25, f: 3510 }];
const NET = [4000.25, -1300.5, -5000, 2300.25];
const MOVES = CARDS.flatMap(a => [a.debit && B100(a.code, 1, a.debit), a.credit && B100(a.code, 2, a.credit)].filter(Boolean));
const body = (rows, total) => [A100(), ...rows, Z900(total ?? rows.length + 2), ''].join('\r\n');
const cards = (minus, list = CARDS) => list.map(a => B110(a, minus));
const zip = files => { const P = [], C = []; let at = 0;
  for (const [name, data, flag = 0] of files) { const n = Buffer.from(name), z = zlib.deflateRawSync(data), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(flag, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(flag, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    P.push(h, n, z); C.push(c, n); at += 30 + n.length + z.length; }
  const dir = Buffer.concat(C), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...P, dir, e]); };
/* reads in the page. files: Buffers. Gives the result, or {error} with the words that the person sees */
const read = (...files) => p.evaluate(async L => { const F = L.map((b, i) => new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'BKMVDATA' + i)); const is = await window.MosditOpenFormat.is(F);
  try { return { is, ...await window.MosditOpenFormat.read(F) }; } catch (e) { return { is, error: e.user || 'no words: ' + e }; } }, files.map(b => b.toString('base64')));
const nets = r => r.accounts.map(a => a.net), names = CARDS.map(a => a.name);

/* ---- tests ---- */
test('the data and the INI together: names, balances, period, and nothing to warn of', async () => {
  const r = await read(bytes(body([...cards(true), ...MOVES])), bytes(INI()));
  assert.equal(r.error, undefined); assert.equal(r.is, true); assert.deepEqual(r.warn, []); assert.deepEqual(r.confirm, []);
  assert.deepEqual(r.accounts.map(a => a.name), names); assert.deepEqual(nets(r), NET);
  assert.deepEqual(r.accounts[0], { code: '1001', name: 'בנק לדוגמה', sort: '10', sortname: 'בנקים', f6111: '', open: 1000.5, debit: 5000, credit: 2000.25, net: 4000.25 }); assert.equal(r.accounts[3].f6111, '3510');
  assert.deepEqual([r.name, r.soft, r.from, r.to, r.year, r.months, r.moves, r.ini], ['מוסד לדוגמה', 'תוכנה לדוגמה', '2025-01-01', '2025-12-31', 2025, 12, 5, true]);
  assert.doesNotMatch(JSON.stringify(r), /סודי/);        // an address in the file is never taken
});

test('the letters of DOS, UTF-8 by letters and by bytes, and names written backwards', async () => {
  assert.deepEqual((await read(bytes(body(cards(true)), 'dos'), bytes(INI({ chars: 2 }), 'dos'))).accounts.map(a => a.name), names);
  assert.deepEqual((await read(bytes(body(cards(true)), 'dos'))).accounts.map(a => a.name), names, 'without INI');
  assert.deepEqual((await read(bytes(body(cards(true)), 'dos'), bytes(INI({ chars: 1 }), 'dos'))).accounts.map(a => a.name), names, 'the INI says otherwise');
  const wide = await read(bytes(body(cards(true)), 'utf8')); assert.deepEqual([wide.accounts.map(a => a.name), nets(wide)], [names, NET]);
  /* each field padded to its length in bytes: latin1 text that already holds the two bytes of each letter */
  const two = s => Buffer.from(s, 'utf8').toString('latin1'), inBytes = Buffer.from(body(CARDS.map(a => B110({ ...a, name: two(a.name), sortname: two(a.sortname) }).replace(txt('רחוב סודי', 50), txt('', 50)))), 'latin1');
  const b = await read(inBytes); assert.deepEqual([b.accounts.map(a => a.name), nets(b)], [names, NET]);
  const back = s => [...s].reverse().join(''), M = [{ code: '1', name: 'בנק הפועלים', debit: 10 }, { code: '2', name: 'שכר עובדים 2025', credit: 4 }, { code: '3', name: 'ספקים בארץ', credit: 6 }];
  const m = await read(bytes(body(cards(true, M.map(a => ({ ...a, name: back(a.name).replace('5202', '2025') }))))));
  assert.deepEqual(m.accounts.map(a => a.name), M.map(a => a.name)); assert.ok(m.confirm.some(t => /הפוך/.test(t)));
});

test('credit totals with a minus, as the instructions say, and without: the same balances', async () => {
  for (const moves of [[], MOVES]) for (const minus of [true, false]) assert.deepEqual(nets(await read(bytes(body([...cards(minus), ...moves])), bytes(INI()))), NET, `${moves.length} movements, minus ${minus}`);
  /* a credit that was cancelled has the other sign, and stays so */
  const L = [{ code: '1', name: 'א', debit: 70 }, { code: '2', name: 'ב', credit: 100 }, { code: '3', name: 'ג', credit: -30 }];
  for (const minus of [true, false]) assert.deepEqual(nets(await read(bytes(body(cards(minus, L))))), [70, -100, 30]);
});

test('a zip of the whole folder, a zip inside it, and a locked zip', async () => {
  const d = bytes(body(cards(true))), i = bytes(INI());
  assert.deepEqual(nets(await read(zip([['OPENFRMT/1.25/INI.TXT', i], ['OPENFRMT/1.25/BKMVDATA.TXT', d]]))), NET);
  assert.equal((await read(zip([['INI.TXT', i], ['BKMVDATA.zip', zip([['BKMVDATA.TXT', d]])]]))).year, 2025);
  assert.deepEqual(nets(await read(zip([['BKMVDATA.TXT', d]]), i)), NET);
  assert.match((await read(zip([['BKMVDATA.TXT', d, 1]]))).error, /מוגן בסיסמה/);
  assert.match((await read(zip([['BKMVDATA.TXT', d]]).subarray(0, 200))).error, /פגום/);
});

test('a file that is cut, mixed, empty or something else is refused with a reason', async () => {
  const d = bytes(body(cards(true)));
  assert.match((await read(d.subarray(0, 900))).error, /קטוע/);
  assert.match((await read(d, bytes(INI({ main: no(5, 15) })))).error, /לאותה הפקה/);
  assert.match((await read(bytes(INI()))).error, /קובץ INI/); assert.match((await read(d, d)).error, /הפקה אחת/);
  assert.match((await read(bytes(body([])))).error, /אין בקובץ חשבונות/); assert.match((await read(bytes(body([])), bytes(INI({ kind: 1, cards: 0 })))).error, /חד-צידית/);
  for (const b of [bytes('חשבון,שם,יתרה\n1,קופה,5'), Buffer.alloc(0), Buffer.from([0x50, 0x4b, 3, 4, 0]), Buffer.alloc(5000, 65)]) { const r = await read(b); assert.equal(r.is, false); assert.match(r.error, /[א-ת]/); }
  const x = await read(zip([['xl/workbook.xml', Buffer.from('<a/>')], ['[Content_Types].xml', Buffer.from('<a/>')]])); assert.equal(x.is, false); assert.match(x.error, /לא קובץ במבנה אחיד/);
});

test('what does not add up is told, and not corrected', async () => {
  const has = async (re, ...f) => { const r = await read(...f); assert.ok(r.warn && r.warn.some(t => re.test(t)), `${re}: ${JSON.stringify(r.warn || r)}`); return r; };
  await has(/20 רשומות, ונקראו 6/, bytes(body(cards(true), 20))); await has(/לפי קובץ INI יש 9/, bytes(body(cards(true))), bytes(INI({ cards: 9 })));
  const u = await has(/לא מאוזן.*300/, bytes(body(cards(true, CARDS.map(a => a.code === '2001' ? { ...a, credit: 0 } : a))))); assert.equal(u.accounts[1].net, -1000.5);
  const s = await has(/חשבון אחד מופיע יותר מפעם אחת/, bytes(body(cards(true, [CARDS[0], { ...CARDS[0], open: 0, debit: 1, credit: 0 }, ...CARDS.slice(1)])))); assert.equal(s.accounts[0].net, 4001.25);
  const bad = B110(CARDS[3]).replace('+00000000230025', '+000000002300x5'); assert.equal((await has(/חשבון אחד לא נקלט/, bytes(body([...cards(true).slice(0, 3), bad])))).accounts.length, 3);
  await has(/לא שווה לתנועות/, bytes(body([...cards(true), ...MOVES, B100('6001', 1, 5)]))); await has(/בתנועות ולא ברשימת/, bytes(body([...cards(true), ...MOVES, B100('9999', 1, 5)])));
  await has(/תנועה אחת לא ברורה/, bytes(body([...cards(true), ...MOVES, B100('6001', 7, 5)]))); await has(/במטבע USD/, bytes(body(cards(true))), bytes(INI({ cur: 'USD' })));
  await has(/יותר משנה אחת/, bytes(body(cards(true))), bytes(INI({ from: '20240101' })));
});

test('without an INI file the period comes from the movements, and has to be confirmed', async () => {
  const r = await read(bytes(body([...cards(true), ...MOVES, B100('6001', 1, 0, '20250901'), B100('6001', 1, 0, '20251399')])));
  assert.deepEqual([r.from, r.to, r.year, r.months], ['2025-03-10', '2025-09-01', 2025, 7]); assert.ok(r.confirm.some(t => /01\/09\/2025/.test(t)));
  const n = await read(bytes(body(cards(true)))); assert.deepEqual([n.year, n.months], [0, 0]);
});

test('text in a file stays text, and a file of 40 MB is read', async () => {
  const evil = [{ code: '__proto__', name: '<img src=x onerror=alert(1)>', debit: 1 }, { code: 'constructor', name: '=cmd()', credit: 1 }], r = await read(bytes(body([...cards(true, evil), B100('__proto__', 1, 1), B100('constructor', 2, 1)])));
  assert.deepEqual(r.accounts.map(a => [a.code, a.name, a.net]), [['__proto__', '<img src=x onerror=alert(1)>', 1], ['constructor', '=cmd()', -1]]); assert.deepEqual(r.warn, []);
  const big = await p.evaluate(async ([head, move, tail]) => { const many = new Blob(Array(1000).fill(move)), f = new File([head, ...Array(130).fill(many), tail], 'b'), t = performance.now(); const r = await window.MosditOpenFormat.read(f); return [f.size > 40e6, r.moves, r.accounts[0].net, r.warn, performance.now() - t]; },
    [[A100(), ...cards(true, [{ code: '1', name: 'A', debit: 130000 }, { code: '2', name: 'B', credit: 130000 }]), ''].join('\r\n'), B100('1', 1, 1) + '\r\n', B100('2', 2, 130000) + '\r\n' + Z900(130005) + '\r\n']);
  assert.deepEqual(big.slice(0, 4), [true, 130001, 130000, []]); assert.ok(big[4] < 60000, `took ${big[4]}`);
});

test('no errors, and no request to another site', () => S.clean());
