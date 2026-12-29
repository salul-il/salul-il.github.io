/* The payments to suppliers against what left the bank (M-226). All the names, amounts and movements are invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, C, p;
const sup = (key, name, x = {}) => ({ key, kind: 'supplier', name, id: '', address: '', bank: '', branch: '', account: '', iban: '', ...x });
const SUP = [sup('h', 'הסעות דקל בע״מ'), sup('g', 'גן ירק שיווק'), sup('n', 'ניקיון אלון'), sup('m', 'משה ברוש')];
const pay = (key, sid, amount, x = {}) => ({ key, sid, month: '2026-11', amount: String(amount), ref: '', on: true, filed: '', ...x });
const row = (date, text, net) => ({ date, text, net, bal: null });
const compare = (pays, rows, x = {}) => p.evaluate(([P, r, m]) => { const x = window.MosditSuppliersBank.compare(P, r, m, window.MosditPayments.agorot);
  return { rows: x.rows.map(o => ({ g: o.g, opts: o.opts, why: o.why, key: o.key, date: o.date })), open: x.open, back: x.back.map(o => [o.date, o.ag, o.who.map(k => k.key)]), last: x.last }; }, [{ suppliers: x.sup || SUP, pays, skip: x.skip }, rows, x.month || '2026-11']);

before(async () => {
  S = await H.open(); C = await S.context();
  p = await S.signIn(C, await S.server.addUser({ modules: await H.modules(S.server) }));
});
after(async () => { if (S) await S.stop(); });

test('chosen in advance only when the supplier and the amount are certain', async () => {
  const r = await compare([pay('1', 'h', 4200), pay('2', 'g', '1,250.50'), pay('3', 'n', 800, { ref: '0010425' }), pay('4', 'm', 300), pay('5', 'm', 90)], [
    row('2026-11-03', 'העברה להסעות דקל בע"מ', -4200),
    row('2026-11-04', 'העברה לגן ירק 12-345-6789', -1250.5),    // the bank left out a word that says nothing
    row('2026-11-05', 'שיק 10425', -800),                        // by the reference
    row('2026-11-06', 'העברה למשה ברוש', -310),                  // another amount
    row('2026-11-07', 'תשלום כלשהו', -300),                      // only the amount
    row('2026-11-08', 'עמלת פעולות', -90),                       // a fee, though the amount fits
    row('2026-11-09', 'חנות לדוגמה', -77), row('2026-11-10', 'משרד החינוך', 4200)]);
  assert.deepEqual(r.rows.map(x => x.g), ['sure', 'sure', 'sure', 'pick', 'pick', 'other', 'none']);
  assert.deepEqual(r.rows.slice(0, 3).map(x => x.opts), [[['1']], [['2']], [['3']]]);
  assert.match(r.rows[3].why, /הסכום שונה/); assert.deepEqual(r.rows[3].opts[0], ['4']); assert.match(r.rows[4].why, /רק הסכום/);
  assert.deepEqual(r.open, ['4', '5']); assert.equal(r.last, '2026-11-10');
});

test('another payee, a salary and a number that is not a reference are left for the user', async () => {
  const L = [...SUP, sup('z', 'הסעות זהב'), sup('k', 'כהן'), sup('o', 'ספק א'), sup('d', 'אורן שיווק'), sup('e', 'אורן ובניו'), sup('b', 'חברת בן דוד בע"מ')];
  const g = async (sid, text, x = {}) => { const r = (await compare([pay('1', sid, 500, x)], [row('2026-11-03', text, -500)], { sup: L })).rows[0]; return [r.g, r.why]; };
  for (const [s, t, x] of [['z', 'העברה להסעות זהב'], ['k', 'העברה לכהן'], ['o', 'ספק א'], ['d', 'אורן שיווק בע"מ'], ['h', 'חיוב 10425', { ref: '10425' }], ['h', 'הסעות דקל 03/11/2026 10425', { ref: '10425' }], ['b', 'העברה לבן דוד']]) assert.equal((await g(s, t, x))[0], 'sure', t);
  for (const [s, t, why, x] of [['z', 'העברה להסעות אלון', /./], ['k', 'העברה לכהן משה', /מילים אחרות/], ['k', 'משכורת כהן', /שכר, עמלה או מס/], ['k', 'משכורות כהן', /שכר, עמלה או מס/], ['d', 'העברה לאורן', /שם דומה/], ['o', 'ספק', /./], ['b', 'הפקדת שיק הסעות בן דוד', /מילים אחרות/], ['z', 'העברה דרך ביט זהב הסעות', /שם של בנק/],
    ['h', 'העברה לחשבון 12-345-10425', /רק הסכום/, { ref: '10425' }], ['h', 'העברה לכהן 10425', /./, { ref: '10425' }]]) { const r = await g(s, t, x); assert.equal(r[0], 'pick', t); assert.match(r[1], why, t); }
});

test('one sum for some payments: to one supplier, and a MASAV file', async () => {
  const f = { filed: '2026-11-08' };
  let r = await compare([pay('1', 'h', 100), pay('2', 'h', 250)], [row('2026-11-03', 'העברה להסעות דקל', -350)]);
  assert.equal(r.rows[0].g, 'sure'); assert.deepEqual(r.rows[0].opts, [['1', '2']]);
  r = await compare([pay('1', 'h', 100, f), pay('2', 'g', 250, f), pay('3', 'n', 40)], [row('2026-11-10', 'חיוב מס"ב', -350)]);
  assert.equal(r.rows[0].g, 'sure'); assert.deepEqual(r.rows[0].opts, [['1', '2']]); assert.deepEqual(r.open, ['3']);
  /* the same sum without the word: the user decides */
  r = await compare([pay('1', 'h', 100, f), pay('2', 'g', 250, f)], [row('2026-11-10', 'העברה מרוכזת', -350)]); assert.equal(r.rows[0].g, 'pick');
});

test('months: rent of the same amount every month, and a payment that left late', async () => {
  const rent = m => pay('r' + m, 'm', 5000, { month: '2026-' + m }), rows = [row('2026-10-01', 'העברה למשה ברוש', -5000), row('2026-11-01', 'העברה למשה ברוש', -5000), row('2026-12-01', 'העברה למשה ברוש', -5000)];
  let r = await compare([rent('10'), rent('11'), rent('12')], rows);
  assert.deepEqual(r.rows.map(x => [x.date, x.g, x.opts]), [['2026-11-01', 'sure', [['r11']]]]); assert.deepEqual(r.open, []);
  /* left on the first of the next month, and nothing is written there */
  r = await compare([rent('11')], [rows[2]]); assert.deepEqual(r.rows.map(x => [x.g, x.opts]), [['sure', [['r11']]]]);
  /* late in the next month it is not certain */
  r = await compare([pay('x', 'm', 5000, { month: '2026-10' })], [row('2026-11-25', 'העברה למשה ברוש', -5000)]); assert.equal(r.rows[0].g, 'pick'); assert.match(r.rows[0].why, /חודש אחר/);
});

test('an account that was not verified is never chosen, and one payment is not used twice', async () => {
  const held = [sup('h', 'הסעות דקל', { chg: { from: {} } })];
  let r = await compare([pay('1', 'h', 100)], [row('2026-11-03', 'העברה להסעות דקל', -100)], { sup: held });
  assert.equal(r.rows[0].g, 'pick'); assert.match(r.rows[0].why, /לא אומת/);
  r = await compare([pay('1', 'h', 100)], [row('2026-11-03', 'העברה להסעות דקל', -100), row('2026-11-04', 'העברה להסעות דקל', -100)]);
  assert.deepEqual(r.rows.map(x => x.g), ['sure', 'none'], 'the second one left without being written');
  /* what was marked does not return, a switched-off payment is not looked for, and money that came back is shown */
  const rows = [row('2026-11-03', 'העברה להסעות דקל', -100), row('2026-11-12', 'החזר העברה', 100)];
  const k = (await compare([], rows)).rows[0].key;
  r = await compare([pay('1', 'h', 100, { bk: k, bd: '2026-11-03' }), pay('2', 'h', 100, { on: false })], rows);
  assert.deepEqual([r.rows, r.open, r.back], [[], [], [['2026-11-12', 10000, ['1']]]]);
});

test('a payee whose new account was not verified is said in every choice', async () => {
  const sup2 = [sup('h', 'הסעות דקל', { chg: { from: {} } }), sup('g', 'גן ירק שיווק')];
  const r = await compare([pay('1', 'h', 100), pay('2', 'g', 250)], [row('2026-11-03', 'דקל מערכות', -100), row('2026-11-05', 'העברה מרוכזת', -350)], { sup: sup2 });
  assert.deepEqual(r.rows.map(x => x.g), ['pick', 'pick']); r.rows.forEach(x => assert.match(x.why, /עוד לא אומת/));
});

test('on the screen: mark, add what was not written, leave out, undo, and the encrypted file', async () => {
  await p.evaluate(async rows => { await LocalFiles.setNote(await Backend.uid(), 'cash', { accounts: [{ id: 'ac', name: 'חשבון ראשי', rows, manual: null, line: 0 }], plan: [], commits: [], end: 'school', parents: false, rate: '100', supp: false, suppDay: '10' }); },
    [row('2026-11-03', 'העברה להסעות דקל', -4200), row('2026-11-06', 'העברה למשה ברוש', -310), row('2026-11-09', 'חנות לדוגמה', -77.5), row('2026-11-11', 'שיק 5', -60), row('2026-11-12', 'שיק 6', -61)]);
  await S.show(p, 'payments');
  const state = () => p.evaluate(() => { const x = window.MosditPayments.owner().x; return { pays: x.pays.map(y => [y.sid, y.amount, y.bd || '', y.ba || 0]), skip: x.skip || [] }; });
  await p.evaluate(([s, l]) => { const x = window.MosditPayments.owner().x; x.suppliers = s; x.pays = l; x.month = '2026-11'; }, [SUP, [pay('1', 'h', 4200), pay('4', 'm', 300), pay('5', 'g', 20)]]);
  await p.click('[data-pt=bank]'); await p.waitForSelector('#sbs');
  assert.match(await p.innerText('.res .big'), /4,520\.00/); assert.match(await p.innerText('#pbk'), /רק עד 12\/11\/2026/);
  assert.equal(await p.innerText('#sbs'), 'שמירת תנועה אחת'); assert.ok((await state()).pays.every(x => !x[2]), 'nothing is marked by looking');
  const tr = t => p.locator('#pbk tr', { hasText: t });
  await tr('משה ברוש').locator('select').selectOption('0'); assert.match(await tr('משה ברוש').locator('small').innerText(), /רשום .*300\.00.*יצא .*310\.00/);
  await tr('חנות').locator('select').selectOption('new'); await p.click('#sbs'); assert.match(await p.innerText('#sbe'), /בחרו מוטב/);
  await tr('חנות').locator('input').fill('גן ירק שיווק'); await tr('שיק 5').locator('select').selectOption('skip'); await p.click('#sbs'); await p.waitForSelector('#sbu');
  let s = await state(); assert.deepEqual(s.pays, [['h', '4200', '2026-11-03', 0], ['m', '300', '2026-11-06', 31000], ['g', '20', '', 0], ['g', '77.5', '2026-11-09', 0]]);
  /* a cheque says nothing about who it is for, so only this one is left out */
  assert.equal(s.skip.length, 1); assert.equal(await tr('שיק').count(), 1); assert.match(await p.locator('#pbody').textContent(), /תנועה אחת מ-11\/11\/2026, 60 ₪/);
  assert.match(await p.innerText('.res .big'), /^\D*20\.00/);
  /* a payment that left is marked in the file tab, so that it is not paid again */
  await p.click('[data-pt=file]'); assert.match(await p.innerText('#pbody'), /הסעות דקל.*כבר יצא מהבנק ב-03\/11\/2026/); assert.match(await p.innerText('.res .big'), /^\D*20\.00/); assert.match(await p.innerText('.res dl'), /תשלומים\s*1\b/); await p.click('[data-pt=bank]'); await p.waitForSelector('#sbu');
  /* the file keeps it, and copying to the next month does not */
  const L = await p.evaluate(() => { const x = window.MosditPayments.owner().x, y = window.MosditPayments.load(JSON.parse(JSON.stringify(x))); return [y.pays.map(q => [q.sid, q.amount, q.bd || '', q.ba || 0]), y.skip]; }); assert.deepEqual(L, [s.pays, s.skip]);
  await p.click('#sbu'); await p.waitForSelector('#sbs'); s = await state(); assert.deepEqual(s, { pays: [['h', '4200', '', 0], ['m', '300', '', 0], ['g', '20', '', 0]], skip: [] });
  await p.click('#sbs'); await p.waitForSelector('#sbu'); await p.click('[data-pt=pay]'); await p.fill('#pm', '2026-12'); await p.locator('#pm').dispatchEvent('change'); await p.click('#pc');
  assert.deepEqual((await state()).pays.slice(3).map(x => x[2]), ['', '', '']);
  /* unmark one by hand */
  await p.evaluate(() => { window.MosditPayments.owner().x.month = '2026-11'; }); await p.click('[data-pt=bank]'); await p.waitForSelector('[data-un]', { state: 'attached' }); await p.locator('summary', { hasText: 'סומן שיצא' }).click(); await p.click('[data-un]'); await p.waitForSelector('#sbs');
  assert.equal((await state()).pays.filter(x => x[2]).length, 0);
  assert.deepEqual(await p.evaluate(async () => JSON.stringify(await LocalFiles.getNote(await Backend.uid(), 'cash')).includes('שיווק')), false, 'suppliers are not written to the browser');
});

test('no sideways overflow, and many suppliers and movements', async () => {
  await p.evaluate(() => { const x = window.MosditPayments.owner().x; x.pays.forEach(q => window.MosditSuppliersBank.unlink(q)); });
  for (const w of [1280, 390, 320]) { await p.setViewportSize({ width: w, height: 900 }); await p.click('[data-pt=bank]'); await p.waitForSelector('#sbs'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'width ' + w);
    if (process.env.SHOTS) await p.locator('#pbody').screenshot({ path: `${process.env.SHOTS}/sb-${w}.png` }); }
  const ms = await p.evaluate(() => { const suppliers = Array.from({ length: 800 }, (_, i) => ({ key: 's' + i, name: 'ספקשל' + String.fromCharCode(1488 + i % 27, 1488 + (i / 27 | 0) % 27, 1488 + (i / 729 | 0)) }));
    const pays = Array.from({ length: 9600 }, (_, i) => ({ key: 'p' + i, sid: 's' + i % 800, month: '2026-' + String(1 + (i / 800 | 0)).padStart(2, '0'), amount: String(100 + i % 50), on: true, ref: '', filed: '' }));
    const rows = pays.map((q, i) => ({ date: q.month + '-12', text: 'העברה ל' + suppliers[i % 800].name, net: -q.amount, bal: null })), t = performance.now(), r = window.MosditSuppliersBank.compare({ suppliers, pays }, rows, '2026-06', window.MosditPayments.agorot);
    return [performance.now() - t, r.rows.filter(x => x.g === 'sure').length, r.open.length]; });
  assert.deepEqual(ms.slice(1), [800, 0]); assert.ok(ms[0] < 3000, 'took ' + ms[0]); console.log('# ms', Math.round(ms[0]));
});

test('the same movement in two accounts: marked in one, and in the other the user decides', async () => {
  const rows = [row('2026-11-03', 'העברה להסעות דקל', -100)], k = (await compare([], rows)).rows[0].key;
  const run = acc => p.evaluate(([r, k, acc]) => window.MosditSuppliersBank.compare({ suppliers: [{ key: 'h', name: 'הסעות דקל' }], pays: [{ key: '1', sid: 'h', month: '2026-11', amount: '100', on: true, bk: k, bc: 'A', bd: '2026-11-03' }, { key: '2', sid: 'h', month: '2026-11', amount: '100', on: true }] }, r, '2026-11', window.MosditPayments.agorot, acc).rows.map(x => [x.g, x.opts, x.why]), [rows, k, acc]);
  assert.deepEqual(await run('A'), []); assert.deepEqual(await run(''), []);
  const [r] = await run('B'); assert.equal(r[0], 'pick'); assert.deepEqual(r[1], [['2']]); assert.match(r[2], /כבר סומנה בחשבון בנק אחר/);
});
