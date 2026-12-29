/* Payments of parents out of the bank's movements (M-225). All the names, amounts and movements are invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, C, p;
const kid = (id, name, cls, parent = '') => ({ id, name, cls, parent });
const KIDS = [kid('a', 'אלמוג דניאל', 'ז1', 'אלמוג רותם'), kid('b', 'ברוש נועה', 'ז1'), kid('c1', 'גפן יעל', 'ז1', 'גפן אורי'), kid('c2', 'גפן עידו', 'ח1', 'גפן אורי'), kid('d', 'דקל שירה', 'ח1'), kid('e', 'הדס טל', 'ח1')];
/* 100 a month for four months, from 10.9: at 24.12 all four are due */
const list = () => ({ id: 's1', name: 'מוסד לדוגמה', year: 'תשפ״ז', kids: KIDS, over: {}, pays: [], charges: [{ id: 'h', name: 'שכר לימוד', type: 'שכר לימוד', ag: 40000, due: '2026-09-10', n: 4, cls: '' }] });
const row = (date, text, net) => ({ date, text, net, bal: null });
const suggest = (set, rows, from = '2026-08-10') => p.evaluate(([s, r, f]) => { const x = window.MosditParentsBank.suggest(s, [s], r, f, '2026-12-24');
  return { rows: x.rows.map(o => ({ g: o.g, opts: o.opts, why: o.why, key: o.key })), back: x.back.map(o => [o.date, o.ag, o.who.map(k => k.id)]) }; }, [set, rows, from]);
const note = () => p.waitForTimeout(450).then(() => p.evaluate(async () => (await LocalFiles.getNote(await Backend.uid(), 'parents'))[0]));

before(async () => {
  S = await H.open(); C = await S.context();
  p = await S.signIn(C, await S.server.addUser({ modules: await H.modules(S.server) }));
});
after(async () => { if (S) await S.stop(); });

test('chosen in advance only when there is one family by name and the amount is owed', async () => {
  const { rows } = await suggest(list(), [
    row('2026-09-11', 'העברה מאלמוג רותם 12-345-6789', 100),  // the parent, one payment
    row('2026-09-12', 'זיכוי ברוש נועה', 200),                 // the pupil, two payments together
    row('2026-09-13', 'זיכוי ברוש נועה', 300),                 // only 200 are left
    row('2026-09-14', 'זיכוי ברוש נועה', 50),                  // not an amount that is owed
    row('2026-09-15', 'העברה מדקל אבי', 100),                  // only the family name
    row('2026-09-16', 'משרד החינוך', 163500), row('2026-09-17', 'ספק', -100), row('2026-08-01', 'זיכוי ברוש נועה', 100)]);
  assert.deepEqual(rows.map(r => r.g), ['sure', 'sure', 'pick', 'pick', 'pick', 'none']);
  assert.deepEqual(rows[0].opts, [[['a', 10000]]]); assert.deepEqual(rows[1].opts, [[['b', 20000]]]);
  assert.match(rows[2].why, /גבוה מהיתרה/); assert.match(rows[3].why, /שונה מהחיוב/); assert.deepEqual(rows[4].opts, [[['d', 10000]]]);
  assert.deepEqual(rows[5].opts, []);
});

test('a name of someone else, a wording that names no one, and a payment written by hand are left for the user', async () => {
  const s = list(); s.kids = [...KIDS, kid('f', 'רון כהן', 'ז1', 'משה כהן'), kid('g', 'ערבה גל', 'ז1'), kid('h', 'ערבה גלי', 'ח1')];
  const g = async (text, x = s) => { const [r] = (await suggest(x, [row('2026-09-11', text, 100)])).rows; return [r.g, r.why, r.opts.map(o => o[0][0])]; };
  for (const t of ['העברה מרון כהן', 'כהן רון 12-345-6789', 'העברה מכהן משה שכר לימוד', 'העברה מסבתא פלונית עבור רון כהן', 'ןהכ השמ תאמ הרבעה']) assert.deepEqual(await g(t), ['sure', 'לפי השם', ['f']], t);
  /* one more word is one more name, also when only a letter of it is left */
  for (const t of ['העברה מכהן משה לוי', 'כהן משה ל', 'כהן מרון', 'העברה מכהן אבי עבור לוי רון']) assert.notEqual((await g(t))[0], 'sure', t);
  assert.match((await g('העברה מכהן משה לוי'))[1], /יש גם מילים אחרות/);
  /* what may be the beginning of another name in the list */
  let r = await g('העברה מערבה גל'); assert.equal(r[0], 'pick'); assert.match(r[1], /שם דומה/); assert.deepEqual(r[2], ['g', 'h']); assert.equal((await g('העברה מערבה גלי'))[0], 'sure'); assert.equal((await g('ערבה גל תשלום'))[0], 'sure');
  assert.deepEqual(await g('ערבהגלי'), ['pick', 'חלק מהשם, והסכום מתאים', ['h']], 'without a space');
  /* a wording that names no one is not remembered, and a grandmother is, whatever she pays for */
  const keep = t => p.evaluate(([s, t]) => { let i = 0; MosditParentsBank.record(s, [{ r: { text: t, ids: [], key: 'k', date: '2026-08-20', why: '' }, p: [['f', 100]] }], () => 'z' + i++); s.pays = []; return s; }, [s, t]);
  assert.equal((await keep('תשלום שכר לימוד ספטמבר')).payers, undefined); assert.deepEqual((await g('סבתא פלונית שכר לימוד אוקטובר', await keep('העברה מאת סבתא פלונית'))).slice(0, 2), ['sure', 'שילם כך גם קודם']);
  /* written by hand a week before: may be the same money */
  r = await g('העברה מרון כהן', { ...s, pays: [{ id: 'x', kid: 'f', date: '2026-09-03', ag: 10000, how: 'מזומן', c: '' }] }); assert.equal(r[0], 'pick'); assert.match(r[1], /נרשם ביד תשלום באותו סכום ב-03\/09\/2026/);
});

test('brothers and sisters: one deposit is divided only when the sum is exactly what they owe', async () => {
  const g = (net, day = '2026-09-11') => suggest(list(), [row(day, 'העברה מגפן אורי', net)]).then(x => x.rows[0]);
  /* 800 is all that the two owe, and more than one of them owes */
  let r = await g(800); assert.equal(r.g, 'sure'); assert.deepEqual(r.opts[0], [['c1', 40000], ['c2', 40000]]);
  /* 200 may be one payment of each, or two payments of one: the user chooses */
  r = await g(200); assert.equal(r.g, 'pick'); assert.deepEqual(r.opts, [[['c1', 10000], ['c2', 10000]], [['c1', 20000]], [['c2', 20000]]]);
  r = await g(170); assert.equal(r.g, 'pick'); assert.deepEqual(r.opts.map(o => o.length), [1, 1]);
});

test('a payment that was written by hand, one deposit for each', async () => {
  const s = list(); s.pays = [{ id: 'x', kid: 'b', date: '2026-09-10', ag: 10000, how: 'שיק', c: '' }];
  const r = (await suggest(s, [row('2026-09-11', 'הפקדת שיק', 100), row('2026-09-12', 'הפקדת שיק', 100), row('2026-09-30', 'זיכוי ברוש נועה', 100)])).rows;
  assert.deepEqual(r.map(x => x.g), ['have', 'none', 'sure']); assert.deepEqual(r[0].opts, [[['b', 10000]]]);
  /* a movement without a description says nothing, also about pupils whose parent is not written */
  assert.deepEqual((await suggest(s, [row('2026-09-30', '', 77), row('2026-09-30', '123', 77)])).rows.map(x => x.g), ['none', 'none']);
  /* a deposit with the name of another family is not taken for it */
  assert.equal((await suggest(s, [row('2026-09-11', 'זיכוי הדס טל', 100)])).rows[0].g, 'sure');
});

test('the same movement twice is two payments, and a returned one is shown', async () => {
  const s = list(), rows = [row('2026-09-11', 'זיכוי הדס טל', 100), row('2026-09-11', 'זיכוי הדס טל', 100), row('2026-09-20', 'החזרת שיק 123', -100), row('2026-09-21', 'החזר הלוואה', -100)];
  const r = (await suggest(s, rows)).rows; assert.notEqual(r[0].key, r[1].key); assert.deepEqual(r.map(x => x.g), ['sure', 'sure']);
  s.pays = [{ id: 'x', kid: 'e', date: '2026-09-11', ag: 10000, how: 'שיק', c: '', b: r[0].key }];
  const q = await suggest(s, rows); assert.equal(q.rows.length, 1); assert.deepEqual(q.back, [['2026-09-20', 10000, ['e']]]);
});

test('on the screen: from the bank screen, recorded once, undone, a payer who is remembered, and a deleted payment', async () => {
  const cash = rows => ({ accounts: [{ id: 'ac', name: 'חשבון ראשי', rows, manual: null, line: 0 }], plan: [], commits: [], end: 'school', parents: false, rate: '100', supp: false, suppDay: '10' });
  const put = (rows, set) => p.evaluate(async ([c, s]) => { const u = await Backend.uid(); await LocalFiles.setNote(u, 'cash', c); if (s) await LocalFiles.setNote(u, 'parents', [s]); }, [cash(rows), set]);
  const go = async () => { await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'parents'); await p.click('[data-qt=pay]'); await p.waitForSelector('#pbk'); };
  const R = [row('2026-09-11', 'העברה מאלמוג רותם', 100), row('2026-09-12', 'העברה מסבתא פלונית כלשהי', 100)];
  await put(R, list()); await go();
  assert.match(await p.innerText('#pbs'), /רישום הפקדה אחת, .*100\.00/);
  assert.equal((await note()).pays.length, 0, 'nothing is written by looking');
  /* the grandmother: chosen by hand */
  await p.locator('#pbk details summary').click(); const s = p.locator('#pbk tr', { hasText: 'סבתא' }).locator('select'); await s.selectOption('other');
  await p.click('#pbs'); assert.match(await p.innerText('#pbe'), /בחרו שם/);
  await p.locator('#pbk tr', { hasText: 'סבתא' }).locator('input').fill('דקל שירה · ח1'); await p.click('#pbs'); await p.waitForSelector('#pbu');
  let n = await note(); assert.deepEqual(n.pays.map(x => [x.kid, x.date, x.ag, x.how]), [['a', '2026-09-11', 10000, 'העברה בנקאית'], ['d', '2026-09-12', 10000, 'העברה בנקאית']]);
  assert.match(await p.innerText('#pbk'), /אין הפקדות חדשות/);
  await p.click('#pbu'); await p.waitForSelector('#pbs'); n = await note(); assert.equal(n.pays.length, 0); assert.equal(n.payers, undefined);
  await p.locator('#pbk details summary').click(); await p.locator('#pbk tr', { hasText: 'סבתא' }).locator('select').selectOption('other');
  await p.locator('#pbk tr', { hasText: 'סבתא' }).locator('input').fill('דקל שירה · ח1'); await p.click('#pbs'); await p.waitForSelector('#pbu'); await note();
  /* a month later the same grandmother is known, and what was recorded does not return */
  await put([...R, row('2026-10-12', 'העברה מסבתא פלונית כלשהי', 100)]); await go();
  assert.equal(await p.locator('#pbk [data-r]').count(), 1); assert.match(await p.innerText('#pbk tbody'), /שילם כך גם קודם/); assert.equal(await p.locator('#pbk [data-r]').inputValue(), '0');
  /* a payment that is deleted, a returned cheque for example, is offered again but not chosen */
  await p.locator('tr', { hasText: 'אלמוג דניאל' }).locator('[data-x]').click(); await p.click('.ask button >> nth=0'); await p.waitForTimeout(400);
  const back = p.locator('#pbk tr', { hasText: 'אלמוג רותם' }); assert.match(await back.innerText(), /נמחק קודם/); assert.equal(await back.locator('select').inputValue(), '');
  /* the encrypted file keeps all of it */
  n = await note(); const L = await p.evaluate(x => window.MosditParents.load({ kind: 'parents', sets: [x] })[0], n);
  assert.deepEqual([L.payers, L.off, L.pays.map(x => x.b)], [n.payers, n.off, n.pays.map(x => x.b)]); assert.equal(L.off.length, 1);
  /* deleting the pupil deletes the name of the payer too */
  await p.click('[data-qt=kids]'); await p.locator('tr', { hasText: 'דקל שירה' }).locator('[data-x]').click(); await p.click('.ask button >> nth=0');
  assert.deepEqual((await note()).payers, []);
});

test('a large school: 1,500 pupils and two years of movements', async () => {
  const ms = await p.evaluate(() => { const kids = Array.from({ length: 1500 }, (_, i) => ({ id: 'k' + i, name: 'משפחה' + String.fromCharCode(1488 + i % 27, 1488 + (i / 27 | 0) % 27, 1488 + (i / 729 | 0)) + ' ילד', cls: 'ז1', parent: '' }));
    const s = { id: 's', kids, over: {}, pays: [], charges: [{ id: 'h', ag: 120000, due: '2025-01-10', n: 12, cls: '' }] };
    const rows = Array.from({ length: 12000 }, (_, i) => ({ date: '2026-0' + (1 + i % 9) + '-11', text: 'העברה מ' + kids[i % 1500].name, net: 100, bal: null })), t = performance.now();
    const r = window.MosditParentsBank.suggest(s, [s], rows, '', '2026-12-24'); return [performance.now() - t, r.rows.length]; });
  assert.equal(ms[1], 12000); assert.ok(ms[0] < 3000, 'took ' + ms[0]);
});

const INSTS = [{ code: '111111', name: 'מוסד ראשון', amuta: '580000008', amuta_name: 'עמותה' }, { code: '222222', name: 'מוסד שני', amuta: '580000008', amuta_name: 'עמותה' }];
const screen = async (sets, accounts) => { const c = await S.context(), q = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: INSTS }));
  await q.evaluate(async ([s, a]) => { const u = await Backend.uid(); await LocalFiles.setNote(u, 'parents', s); await LocalFiles.setNote(u, 'cash', { accounts: a, plan: [], commits: [], end: 'school', parents: false, rate: '100', supp: false, suppDay: '10' }); }, [sets, accounts]);
  await q.reload(); await q.waitForSelector('#main h1'); await S.show(q, 'parents'); await q.click('[data-qt=pay]'); await q.waitForSelector('#pbk'); return { c, q }; };
const acc = (id, inst, rows) => ({ id, name: 'חשבון ' + id, rows, manual: null, line: 0, amuta: '580000008', ...(inst ? { inst } : {}) });

test('two pupils of one name and class are told apart, and the chosen one is written', async () => {
  const s = list(); s.kids = [kid('t1', 'תאנה גל', 'ז1', 'תאנה רון'), kid('t2', 'תאנה גל', 'ז1', 'תאנה מור')];
  const { c, q } = await screen([s], [acc('x', '', [row('2026-09-12', 'העברה מסבתא פלונית כלשהי', 100)])]);
  await q.locator('#pbk details summary').click(); const L = await q.$$eval('#pbl option', x => x.map(o => o.value)); assert.equal(new Set(L).size, 2); assert.match(L[0], /רון/);
  await q.locator('#pbk [data-r]').selectOption('other'); await q.locator('#pbk [data-n]').fill(L[0]); await q.click('#pbs'); await q.waitForSelector('#pbu'); await q.waitForTimeout(450);
  assert.deepEqual(await q.evaluate(async () => (await LocalFiles.getNote(await Backend.uid(), 'parents'))[0].pays.map(x => x.kid)), ['t1']); await c.close();
});

test('the account of another institution is not taken by itself', async () => {
  const one = { ...list(), inst: '111111', amuta: '580000008' }, R = [row('2026-09-11', 'העברה מאלמוג רותם', 100)];
  let { c, q } = await screen([one], [acc('other', '222222', R)]); assert.equal(await q.inputValue('#pba'), ''); assert.equal(await q.locator('#pbk [data-r]').count(), 0);
  await q.selectOption('#pba', 'other'); await q.waitForSelector('#pbk [data-r]'); await c.close();
  ({ c, q } = await screen([one], [acc('other', '222222', R), acc('shared', '', R)])); assert.equal(await q.inputValue('#pba'), 'shared', 'the account of the association'); await c.close();
});

test('a file of payments does not write again what came from the bank, and undo ends when another list is opened', async () => {
  const s = list(); s.pays = [{ id: 'x', kid: 'b', date: '2026-09-11', ag: 10000, how: 'שיק', c: '', b: 'k1' }, { id: 'y', kid: 'e', date: '2026-09-11', ag: 10000, how: 'שיק', c: '' }];
  const r = await p.evaluate(s => { const f = (full, date) => ({ full, cls: '', amount: '100', date }), x = MosditParents.readPays(s, [f('ברוש נועה', '10/09/2026'), f('ברוש נועה', '10/10/2026'), f('הדס טל', '10/09/2026')], { xlDate: () => null, num: v => +v }); return [x.add.map(p => [p.o.kid, p.o.date]), x.diff.map(p => [p.o.kid, p.why]), x.bad]; }, s);
  assert.deepEqual(r[0], [['b', '2026-10-10'], ['e', '2026-09-10']]); assert.deepEqual(r[1].map(x => x[0]), ['b']); assert.match(r[1][0][1], /מדף הבנק ב-11\/09\/2026/); assert.deepEqual(r[2], []);
  const { c, q } = await screen([list()], [acc('x', '', [row('2026-09-11', 'העברה מאלמוג רותם', 100)])]);
  await q.click('#pbs'); await q.waitForSelector('#pbu'); await q.waitForTimeout(450);
  const body = await q.evaluate(async () => MosditPayments.seal({ kind: 'parents', sets: await LocalFiles.getNote(await Backend.uid(), 'parents') }, 'סיסמה-לדוגמה-1').then(x => typeof x === 'string' ? x : JSON.stringify(x)));
  await q.click('[data-qt=file]'); await q.setInputFiles('#ff', { name: 'a.mosdit', mimeType: 'text/plain', buffer: Buffer.from(body) }); await q.fill('#fp', 'סיסמה-לדוגמה-1');
  await q.evaluate(() => document.querySelector('#fo').click()); await q.waitForTimeout(300); if (await q.locator('#fo').count()) await q.evaluate(() => document.querySelector('#fo').click()); await q.waitForSelector('[data-qt=st][aria-pressed=true]');
  await q.click('[data-qt=pay]'); await q.waitForSelector('#pbk'); assert.equal(await q.locator('#pbu').count(), 0); await c.close();
});

test('the same movement in two accounts is shown, and half of a division that was deleted is offered again', async () => {
  const run = (s, acc) => p.evaluate(([s, acc]) => { const rows = [{ date: '2026-09-11', text: 'העברה מגפן אורי', net: 200, bal: null }], B = window.MosditParentsBank, r = B.suggest(s, [s], rows, '2026-08-10', '2026-12-24', acc).rows; return r.map(x => [x.g, x.ag, x.why]); }, [s, acc]);
  const k = (await suggest(list(), [row('2026-09-11', 'העברה מגפן אורי', 200)])).rows[0].key, s = list();
  const paid = (id, ag, bc) => ({ id, kid: s.kids.find(x => x.parent === 'גפן אורי').id, date: '2026-09-11', ag, how: 'העברה בנקאית', c: '', b: k, ...(bc ? { bc } : {}) });
  s.pays = [paid('1', 20000, 'A')]; assert.deepEqual(await run(s, 'A'), []); assert.deepEqual(await run(s, ''), [], 'a file may be the same account');
  assert.deepEqual(await run(s, 'B'), [['have', 20000, 'הפקדה זהה כבר נרשמה מחשבון בנק אחר']]);
  s.pays = [paid('1', 10000, 'A')]; const [r] = await run(s, 'A'); assert.deepEqual(r.slice(0, 2), ['pick', 10000]); assert.match(r[2], /חלק מההפקדה כבר רשום/);
  assert.deepEqual(await p.evaluate(b => window.MosditParentsBank.key(b), paid('1', 1, 'A')), { b: k, bc: 'A' });
});
