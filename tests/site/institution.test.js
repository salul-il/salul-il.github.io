/* The page of one institution (M-123): it gathers what the other screens keep, for that institution only. Invented data. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) await S.stop(); });
const own = { amuta: '580000008', amuta_name: 'עמותה לדוגמה' }, INSTS = [{ code: '111111', name: 'מוסד <b>ראשון</b>', ...own }, { code: '222222', name: 'מוסד שני', ...own }];
const body = async p => (await p.locator('#ib').innerText()).replace(/[\s\u200e\u200f]+/g, ' ');
const tab = async (p, id) => { await p.click(`[data-it=${id}]`); return body(p); };
/* two weekly lessons in one class at the same hour, by two teachers, and one hour of a role */
const version = (id, inst, name) => ({ id, from: '2026-09-01', to: '2027-06-30', hours: [8, 8, 8, 8, 8, 0], inst, amuta: own.amuta, classes: [{ id: 'c' + id, name: 'ז1' }], acts: [],
  staff: ['a', 'b'].map(k => ({ id: k + id, name: name + k, table: '-1', base: '', others: '', roles: [], bagrut: [] })),
  slots: { [`a${id}|1|1`]: { t: 'front', c: 'c' + id, b: 'חשבון' }, [`b${id}|1|1`]: { t: 'front', c: 'c' + id, b: 'חשבון' }, [`a${id}|1|2`]: { t: 'role', c: '', b: '' } } });
const kids = (id, inst, ag) => ({ id, name: 'רשימה ' + id, year: 'תשפ״ז', inst, amuta: own.amuta, kids: [{ id: 'k' + id, name: 'תלמיד סודי', cls: 'ז1', parent: '' }],
  charges: [{ id: 'h' + id, name: 'טיול', type: 'אחר', ag, due: '2026-11-01', n: 1, cls: '' }], over: {}, pays: [{ id: 'p' + id, kid: 'k' + id, c: '', ag: 4000, date: '2026-11-02', how: 'מזומן' }] });

test('several institutions: a list, then a page with only the data of the chosen one', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser({ modules: all, max_institutions: 3, institutions: INSTS }));
  await p.evaluate(async ([v1, v2, k1, k2]) => {
    const u = await Backend.uid(), N = LocalFiles.setNote.bind(LocalFiles), acc = (id, inst, bal) => ({ id, name: 'חשבון ' + id, inst, rows: [], manual: { bal, date: '2026-12-20' }, line: 0 });
    await Backend.put({ kind: 'docs', key: 'd1', inst: '111111', name: 'מוסד ראשון', docs: { license: { s: 'have', x: '2026-12-01' } }, ts: 1 });
    await Backend.put({ kind: 'calc', key: 'c1', topic: 'tln', label: 'חישוב של הראשון', value: '10', inst: '111111', ts: 1 });
    await Backend.put({ kind: 'calc', key: 'c2', topic: 'tln', label: 'חישוב של השני', value: '20', inst: '222222', ts: 2 });
    await N(u, 'timetable', { v: 1, cur: 'v1', versions: [v1, v2] }); await N(u, 'parents', [k1, k2]);
    await N(u, 'cash', { accounts: [acc('x1', '111111', 1000), acc('x2', '222222', 7777)], plan: [], end: 'cal', parents: false, rate: '100', supp: false, suppDay: '10' });
  }, [version('v1', '111111', 'מורה'), version('v2', '222222', 'אחר'), kids('l1', '111111', 10000), kids('l2', '222222', 990000)]);
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'institution');
  assert.equal(await p.locator('.drawer.inst').count(), 2); assert.equal(await p.locator('#main .drawer b b').count(), 0, 'the name is text');
  await p.click('[data-body="i:111111"]'); await p.waitForSelector('.ipan');
  assert.equal(await p.locator('#main h1').innerText(), 'מוסד <b>ראשון</b>'); assert.equal(await p.inputValue('#ctxBody'), 'i:111111');
  assert.match(await body(p), /דחוף .*פג התוקף/);
  let t = await tab(p, 'bud'); assert.match(t, /1,000\.00/); assert.doesNotMatch(t, /7,777/); assert.match(t, /חישוב של הראשון/); assert.doesNotMatch(t, /חישוב של השני/);
  t = await tab(p, 'hours'); assert.match(t, /2 עובדים 1 כיתה 3 שעות שבועיות/); assert.match(t, /פרונטלי 2 פרטני 0 שהייה 0 תפקיד 1/); assert.match(t, /שעה אחת שבה יותר ממורה אחד/);
  /* 100 charged, 40 paid, so 60 is open and late */
  t = await tab(p, 'par'); assert.match(t, /₪ ?40\.00 שולם|40\.00 ₪ שולם/); assert.match(t, /60\.00.*באיחור, תלמיד אחד/); assert.doesNotMatch(t, /9,9/);
  t = await tab(p, 'sup'); assert.match(t, /הרשימה|רשימת הספקים לא פתוחה/);
  for (const id of ['lic', 'bud', 'hours', 'par', 'sup']) assert.doesNotMatch(await tab(p, id), /סודי|מורהa|undefined|NaN/, id);
  /* another institution from the bar: the same tab, its own data */
  await tab(p, 'par'); await p.selectOption('#ctxBody', 'i:222222'); await p.waitForFunction(() => document.querySelector('#main h1').textContent === 'מוסד שני' && document.querySelector('.ipan'));
  assert.match(await body(p), /9,860\.00/);
  await p.click('#main [data-body=""]'); await p.waitForSelector('.drawer.inst'); await c.close();
});

test('a license without some of the screens: no tab and no link for them', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser({ modules: ['docs'], max_institutions: 1, institutions: INSTS.slice(0, 1) }));
  await S.show(p, 'institution'); await p.waitForSelector('.ipan');
  const may = await p.evaluate(() => ['orgbudget', 'budget', 'timetable', 'docs'].map(MosditApp.canOpen)), tabs = await p.locator('[data-it]').evaluateAll(l => l.map(b => b.dataset.it));
  assert.equal(tabs.includes('bud'), may[0] || may[1]); assert.equal(tabs.includes('hours'), may[2]); assert.ok(tabs.includes('lic'));
  for (const id of tabs) { await p.click(`[data-it=${id}]`); for (const h of await p.locator('.ipan a.btn').evaluateAll(l => l.map(a => a.hash.slice(1)))) assert.ok(await p.evaluate(x => MosditApp.canOpen(x), h), h); }
  await c.close();
});
