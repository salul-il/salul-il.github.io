/* The money screens against what was asked for: a list of grant recipients beside the suppliers, the payments of last month and
   of the next one, and the items of an event that opens the year. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, C;
before(async () => { S = await H.open(); C = await S.context(); await (await S.signIn(C, await S.server.addUser({ modules: await H.modules(S.server) }))).close(); });
after(async () => { if (S) await S.stop(); });
const open = async id => { const p = await C.newPage(); await p.goto(S.HOME + '#' + id); await p.waitForSelector('#main h1'); await S.settle(p); return p; };
const csv = rows => ({ name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.join(',')).join('\n')) });
const load = async (p, rows) => { await p.setInputFiles('#sx', csv(rows)); await p.waitForSelector('#iy'); };
const cards = p => p.evaluate(() => MosditPayments.owner().x.suppliers.map(s => [s.name, s.kind]));
const seen = p => p.locator('#pbody tr[data-sk]:visible td:first-child').allInnerTexts();

test('a file of grant recipients opens grant cards, and each list is shown alone', async () => {
  const p = await open('payments');
  await load(p, [['שם', 'בנק', 'סניף', 'חשבון'], ['ספק א', '10', '600', '123456']]);
  assert.equal(await p.inputValue('#ik'), 'supplier'); await p.click('#iy'); assert.equal(await p.locator('#skf').count(), 0, 'one kind: nothing to choose');
  /* the title of the name says it */
  await load(p, [['שם מקבל המלגה', 'מספר זהות', 'סכום'], ['דנה אלון', '123456782', '500']]);
  assert.equal(await p.inputValue('#ik'), 'grant'); await p.click('#iy'); await p.click('[data-pt=list]');
  /* a column of kinds, and the choice for the rows without one */
  await load(p, [['שם', 'סוג', 'בנק'], ['רון ים', 'מלגה', '12'], ['ספק ב', 'ספק', '12'], ['גל נוי', '', '12'], ['טל בר', 'בע״מ', '12']]);
  await p.selectOption('#ik', 'other'); await p.click('#sxr details summary'); assert.match(await p.locator('#sxr details').innerText(), /רון ים, מלגה[\s\S]*ספק ב, ספק[\s\S]*גל נוי, אחר[\s\S]*טל בר, אחר/);
  await p.click('#iy');
  assert.deepEqual(await cards(p), [['ספק א', 'supplier'], ['דנה אלון', 'grant'], ['רון ים', 'grant'], ['ספק ב', 'supplier'], ['גל נוי', 'other'], ['טל בר', 'other']]);
  await p.selectOption('#skf', 'grant'); assert.deepEqual(await seen(p), ['דנה אלון', 'רון ים']); assert.equal(await p.innerText('#skn'), '2 מתוך 6 כרטיסים');
  /* a new card is never hidden by the choice */
  await p.fill('[data-s=name]', 'ספק ג'); await p.fill('[data-s=id]', '580000008'); await p.fill('[data-s=bank]', '10'); await p.fill('[data-s=branch]', '600'); await p.fill('[data-s=account]', '234567'); await p.click('#sf button[type=submit]'); assert.deepEqual([(await seen(p)).length, await p.innerText('#sfm')], [7, '']);
  await p.close();
});

test('the payments of every month, with the next one ready to plan', async () => {
  const at = new Date(2026, 11, 24, 10), c = await S.context({ at }); const p = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server) }));
  await S.show(p, 'payments'); await p.click('[data-pt=pay]'); assert.equal(await p.locator('#pmos').count(), 0);
  await p.evaluate(() => { const x = MosditPayments.owner().x; x.suppliers = [{ key: 'a', kind: 'supplier', name: 'ספק א', id: '', address: '', bank: '10', branch: '600', account: '123456', iban: '' }];
    const pay = (key, month, amount, o) => ({ key, sid: 'a', month, amount, ref: '', on: true, filed: '', ...o });
    x.pays = [pay('1', '2026-11', '100.50', { bk: 'k', bd: '2026-11-10' }), pay('2', '2026-11', '50'), pay('3', '2026-12', '70'), pay('4', '2026-12', '999', { on: false })]; });
  await p.click('[data-pt=pay]'); const rows = () => p.locator('#pmos tbody tr').evaluateAll(l => l.map(r => [...r.cells].slice(0, 4).map(c => c.textContent.replace(/[‎‏]/g, ''))));
  assert.deepEqual(await rows(), [['01/2027 (החודש הבא)', '0', '₪0.00', '₪0.00'], ['12/2026 (החודש)', '1', '₪70.00', '₪0.00'], ['11/2026 (החודש שעבר)', '2', '₪150.50', '₪100.50']]);
  await p.fill('[data-pk="3"] [data-pf=amount]', '80'); assert.equal((await rows())[1][2], '₪80.00', 'follows what is typed');
  await p.click('[data-pmo="2027-01"]'); assert.equal(await p.inputValue('#pm'), '2027-01'); await p.click('#pc');
  assert.deepEqual((await rows()).map(r => r[0]), ['02/2027', '01/2027 (החודש הבא)', '12/2026 (החודש)', '11/2026 (החודש שעבר)']);
  await c.close();
});

test('an event that opens the year starts with its own items', async () => {
  const p = await open('orgbudget'); await p.fill('#oi', 'מוסד לדוגמה'); await p.fill('#oy', 'תשפ״ז'); await p.click('#on button');
  for (const k of ['כנס פתיחת שנה', 'מחנה קיץ']) { await p.selectOption('#oat', k); await p.click('#oa button[type=submit], #oa button'); }
  const acts = await p.evaluate(async () => (await OrgBudget.data())[0].acts.map(a => a.items.map(i => i.name)));
  assert.deepEqual(acts, [['אולם', 'מרצה', 'כיבוד', 'הגברה', 'הסעות'], ['אולם', 'מרצה', 'הגברה', 'כיבוד', 'פרסים', 'ניקיון']]);
  await p.close();
});
