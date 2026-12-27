/* What came in from the Ministry against the cost of the salaries, month by month (M-241). Invented data. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) await S.stop(); });
const INSTS = [{ code: '111111', name: 'מוסד ראשון', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }, { code: '222222', name: 'מוסד שני', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }];
const csv = (name, rows) => ({ name, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')) });
const mitar = (name, rows) => csv(name, [['חודש חישוב', 'חודש תחולה', 'סמל מוטב', 'תאור נושא', 'סך הכל מגיע', 'שולם', 'יתרת ביצוע החודש'], ...rows.map(([c, m, s, t, v]) => [c, m, s, t, v, 0, v])]);
const cost = (month, rows, title = `דוח עלות שכר ${month}-${month}`) => csv('cost.csv', [[title], ['מספר עובד', 'שם עובד', 'ברוטו', 'פנסיה', 'ביטוח לאומי', 'סה״כ עלות'], ...rows.map((r, i) => [i + 1, 'עובד סודי ' + i, ...r])]);
const PAY = [[10000, 1000, 500, 11500], [20000, 2000, 1000, 23000], [10000, 1000, 500, 11500]];   // gross 40,000, cost 46,000
const text = async (p, s) => (await p.locator(s).innerText()).replace(/[\s\u200e\u200f]+/g, ' ');
const open = async p => { await S.show(p, 'monthly'); await p.click('[data-mv=use]'); await p.waitForSelector('#muo > *'); };
const add = async (p, sel, f) => { await p.setInputFiles(sel, f); await p.waitForSelector('#muy:not([disabled])'); await p.click('#muy'); await p.waitForSelector('#muy', { state: 'detached' }); };
/* what is kept, once it is: the writing itself takes a moment, and longer in Safari */
const note = async (p, there = () => true) => { for (let i = 0; ; i++) { const d = await p.evaluate(async () => LocalFiles.getNote(await Backend.uid(), 'ministryuse')); if (there(d)) return d; assert.ok(i < 100, 'was not kept: ' + JSON.stringify(d)); await p.waitForTimeout(50); } };
const user = (o = {}) => S.server.addUser({ modules: all, max_institutions: 3, institutions: INSTS, ...o });

test('two files of one month: what came in, what the salaries cost, the share and where the money went', async () => {
  const c = await S.context(), p = await S.signIn(c, await user()); await S.show(p, 'monthly'); await S.body(p, 'i:111111'); await open(p);
  assert.match(await text(p, '#muo'), /עוד אין נתונים/); assert.match(await text(p, '#mun'), /בלי מספר אין התראה/);
  /* the other institution is in the same file and does not count, and the leading zero that Excel drops does not matter */
  await p.setInputFiles('#muf', mitar('m.csv', [['11/2026', '11/2026', '0111111', 'שכר מורים', 45000], ['11/2026', '10/2026', '0111111', 'הפרשים', 5000], ['11/2026', '11/2026', '222222', 'שכר מורים', 900000]]));
  await p.waitForSelector('#muy'); assert.match(await text(p, '#mur'), /נכנס ₪50,000\.00, מתוכו ₪5,000\.00 עבור חודשים אחרים/); assert.deepEqual(await p.locator('[data-mus]').evaluateAll(l => l.map(x => x.checked)), [true, false]);
  assert.equal(await note(p), null, 'nothing is kept before the user agrees'); await p.click('#muy');
  assert.match(await text(p, '#muo'), /עוד לא נקלט דוח עלות שכר/); assert.equal(await text(p, '#mub'), '—');
  await add(p, '#mup', cost('11/2026', PAY));
  if (process.env.SHOT) { await p.fill('#mul', '90'); await p.screenshot({ path: process.env.SHOT + '-wide.png', fullPage: true }); await p.fill('#mul', ''); }
  assert.equal(await text(p, '#mub'), '92%'); assert.match(await text(p, '#muo .res'), /עלות השכר ₪46,000\.00 נשאר ₪4,000\.00/);
  const went = await text(p, '#muo .calc .panel > .scroll'); assert.match(went, /ברוטו ₪40,000\.00 80%/); assert.match(went, /פנסיה ₪4,000\.00 8%/); assert.match(went, /ביטוח לאומי ₪2,000\.00 4%/); assert.match(went, /נשאר אחרי השכר ₪4,000\.00 8%/);
  /* the warning is only from the number that the user typed, and at that number itself */
  assert.equal(await p.locator('#mua').count(), 0); await p.fill('#mul', '92.1'); assert.equal(await p.locator('#mua').count(), 0); await p.fill('#mul', '92'); assert.match(await text(p, '#mua'), /הגיע ל-92%\. ביקשת התראה מ-92%/);
  await p.fill('#mul', 'abc'); assert.match(await text(p, '#mun'), /צריך מספר/); assert.equal(await p.locator('#mua').count(), 0); await p.fill('#mul', '90%');
  const kept = JSON.stringify(await note(p, d => d && d.bodies.i111111.from === 90)); assert.doesNotMatch(kept, /סודי|undefined|null,/); assert.deepEqual(Object.keys(JSON.parse(kept).bodies), ['i111111']);
  /* kept after a refresh, apart for each institution, and the first screen says so without an amount */
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'dashboard'); await p.waitForSelector('#main .attn'); await p.waitForFunction(() => /תקציב משרד החינוך/.test(document.querySelector('#main .attn').innerText));
  const line = p.locator('#main .attn li', { hasText: 'תקציב משרד החינוך' }); assert.match(await line.innerText(), /מוסד ראשון/); assert.doesNotMatch(await line.innerText(), /₪|46|92/);
  await line.locator('a').click(); await p.waitForSelector('#mub'); assert.equal(await text(p, '#mub'), '92%'); assert.equal(await p.inputValue('#mul'), '90');
  await S.body(p, 'i:222222'); await p.waitForFunction(() => /עוד אין נתונים/.test((document.querySelector('#muo') || {}).innerText)); assert.equal(await p.inputValue('#mul'), ''); await c.close(); S.clean();
});

test('months together, a file again, a cost above what came in, and a month that is deleted', async () => {
  const c = await S.context(), p = await S.signIn(c, await user({ max_institutions: 1, institutions: INSTS.slice(0, 1) })); await open(p);
  await add(p, '#muf', [mitar('a.csv', [['10/2026', '10/2026', '111111', 'שכר', 100000]]), mitar('b.csv', [['11/2026', '11/2026', '111111', 'שכר', 40000]])]);
  await add(p, '#mup', cost('10/2026', PAY)); assert.equal(await text(p, '#mub'), '46%'); await add(p, '#mup', cost('11/2026', PAY));
  assert.equal(await text(p, '#mub'), '115%'); assert.match(await text(p, '#muo .calc .panel > .scroll'), /חסר לכיסוי השכר ₪6,000\.00 15%/);
  assert.match(await text(p, '#muo tfoot'), /2 חודשים .* ₪140,000\.00 ₪92,000\.00 ₪48,000\.00 65\.7%/, 'the share of the sums, and not an average of 46 and 115');
  await p.setInputFiles('#muf', mitar('b.csv', [['11/2026', '11/2026', '111111', 'שכר', 50000]])); await p.waitForSelector('#muy'); assert.match(await text(p, '#mur'), /יחליף את מה שכבר נקלט: נובמבר 2026/);
  await p.click('#muc'); assert.equal(await text(p, '#mub'), '115%'); await add(p, '#muf', mitar('b.csv', [['11/2026', '11/2026', '111111', 'שכר', 50000]])); assert.equal(await text(p, '#mub'), '92%');
  const down = p.waitForEvent('download'); await p.click('#mux'); assert.match((await down).suggestedFilename(), /שימוש-בתקציב/);
  await p.click('[data-mud="2026-11"]'); await p.click('.ask .btn'); await p.waitForSelector('[data-mud="2026-11"]', { state: 'detached' }); assert.equal(await text(p, '#mub'), '46%');
  await note(p, d => d && Object.keys(Object.values(d.bodies)[0].m).join() === '2026-10'); await c.close(); S.clean();
});

test('files that do not fit are refused, and a report without a month asks for it', async () => {
  const c = await S.context(), p = await S.signIn(c, await user()); await S.show(p, 'monthly'); await S.body(p, 'i:111111'); await open(p);
  const says = async (sel, f, re) => { await p.setInputFiles(sel, f); await p.waitForFunction(() => document.querySelector('#mur .warnline')); assert.match(await text(p, '#mur'), re); };
  await says('#muf', csv('x.csv', [['א', 'ב'], ['1', '2']]), /הכותרות של מיתר/);
  await says('#muf', csv('x.csv', [['חודש תחולה', 'תאור נושא', 'יתרת ביצוע החודש'], ['11/2026', 'שכר', '100']]), /חסר חודש חישוב/);
  await says('#mup', csv('x.csv', [['א', 'ב'], ['1', '2']]), /לא נמצאה בקובץ טבלת שכר/);
  await says('#mup', cost('', PAY, 'דוח עלות שכר 10/2026-11/2026'), /2 חודשים יחד/);
  /* a payee that is not the institution: only when the user marks it */
  await says('#muf', mitar('m.csv', [['11/2026', '11/2026', '999999', 'שכר', 50000]]), /אין שורות עם הסמל/); assert.equal(await p.isDisabled('#muy'), true); await p.check('[data-mus="0"]'); assert.equal(await p.isDisabled('#muy'), false); await p.click('#muc');
  await p.setInputFiles('#mup', cost('', PAY, 'דוח עלות שכר')); await p.waitForSelector('#muw'); assert.equal(await p.isDisabled('#muy'), true); await p.fill('#muw', '2026-11'); await p.dispatchEvent('#muw', 'change'); await p.waitForSelector('#muy:not([disabled])');
  await p.click('#muc'); assert.equal(await note(p), null); await c.close(); S.clean();
});

test('the sums by themselves, and what was kept in a broken form', async () => {
  const c = await S.context(), p = await S.signIn(c, await user()); await S.loaded(p);
  const r = await p.evaluate(() => { const U = MosditUse, m = (a, b) => ({ in: { sum: a, back: 0, list: [] }, pay: { cost: b, gross: b, n: 9, list: [] } });
    const rep = n => ({ rows: Array.from({ length: n }, (_, i) => ({ no: String(i), g: 100, c: 120, parts: [['פנסיה', 20]] })) });
    return { none: U.look(m(0, 50), 80), noneOff: U.look(m(0, 50), null).over, minus: U.look(m(-10, 50), 80).pct, near: U.look(m(100000, 89960), 90), few: U.wages(rep(2), '', '').list.length, many: U.wages(rep(3), '', '').list,
      limit: ['85', '85,5', '%90', '0', '-5', '1e3', ''].map(U.limit), broken: [null, 5, [], { bodies: { constructor: { m: {} }, i1: 5, i2: { from: 'x', m: { '2026-13': {}, '2026-11': { in: { sum: 'x' }, pay: { cost: 1 } } } } } }].map(d => Object.keys(U.load(d).bodies).length) }; });
  assert.deepEqual(r.none, { pct: null, left: -50, over: true }); assert.equal(r.noneOff, false); assert.equal(r.minus, null); assert.deepEqual(r.near, { pct: 90, left: 10040, over: true }, 'the number on the screen is the number that is compared');
  assert.equal(r.few, 0, 'the parts of the salary of one or two people are not kept'); assert.deepEqual(r.many, [['פנסיה', 60]]); assert.deepEqual(r.limit, [85, 85.5, 90, null, null, null, null]); assert.deepEqual(r.broken, [0, 0, 0, 0]);
  await c.close(); S.clean();
});

test('a narrow phone: the tab fits, and a user without the Mitar screen does not see it', async () => {
  const c = await S.context({ viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true }), p = await S.signIn(c, await user({ max_institutions: 1, institutions: INSTS.slice(0, 1) })); await open(p);
  await add(p, '#muf', mitar('a.csv', [['11/2026', '10/2026', '111111', 'נושא עם שם ארוך מאוד שלא נגמר בשורה אחת', 1234567.89]])); await add(p, '#mup', cost('11/2026', PAY)); await p.fill('#mul', '1');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-320.png', fullPage: true });
  await c.close();
  const d = await S.context(), q = await S.signIn(d, await user({ modules: all.filter(m => m !== 'budget' && m !== 'mitar') }));
  await S.show(q, 'monthly'); assert.equal(await q.locator('[data-mv=use]').count(), 0); await d.close(); S.clean();
});

test('a page of 1.53 that is still open gets the new screens without the new file: no empty tab, and the month that was not closed is still told', async () => {
  const c = await S.context(), p = await S.signIn(c, await user()); await S.show(p, 'monthly'); assert.equal(await p.locator('[data-mv=use]').count(), 1);
  const told = await p.evaluate(async () => { window.MosditUse = undefined; window.MosditClose = { ...window.MosditClose, attention: async () => [{ level: 'soon', why: 'חודש לבדיקה' }] };
    return (await MosditAttention.of('monthly', await Backend.uid(), [])).map(x => x.why); });
  assert.deepEqual(told, ['חודש לבדיקה']);
  await S.show(p, 'dashboard'); await S.show(p, 'monthly'); assert.deepEqual(await p.locator('[data-mv]').evaluateAll(l => l.map(x => x.dataset.mv)), ['report', 'close']); await c.close(); S.clean();
});
