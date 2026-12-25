/* The trial balance from several bank accounts (bank-trial.js, M-119). All the data is invented, and the numbers were worked out by hand.
   The last test compares many invented bodies with a calculation written here, apart from the code of the screen. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, C, p, user;
const A = { inst: '111111', amuta: '580000008' }, B = { inst: '222222', amuta: '580000016' };
before(async () => {
  S = await H.open(); C = await S.context({ acceptDownloads: true });
  user = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '111111', name: 'מוסד אלון', amuta: '580000008', amuta_name: 'עמותת אלון ירוק' }, { code: '222222', name: 'מוסד ברוש', amuta: '580000016', amuta_name: 'עמותת ברוש' }] });
  p = await S.signIn(C, user);
});
after(async () => { if (S) await S.stop(); });

/* [date, text, net], with a running balance */
const moves = (open, l) => l.map(([date, text, net]) => ({ date, text, net, bal: open = Math.round((open + net) * 100) / 100 }));
const file = (name, open, l) => ({ name, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + [['תאריך', 'תיאור', 'חובה', 'זכות', 'יתרה'], ...moves(open, l).map(r => [r.date.split('-').reverse().join('/'), r.text, r.net < 0 ? -r.net : '', r.net > 0 ? r.net : '', r.bal])].map(r => r.map(c => `"${c}"`).join(',')).join('\r\n')) });
const note = (k, v) => p.evaluate(async ([k, v]) => { const u = await Backend.uid(); if (v == null) return LocalFiles.getNote(u, k); return v ? LocalFiles.setNote(u, k, v) : LocalFiles.delNote(u, k); }, [k, v === null ? 0 : v]);
const cash = accounts => ({ accounts: accounts.map((a, i) => ({ id: 'a' + i, manual: null, line: 0, ...a })), plan: [], commits: [], end: 'cal', parents: false, rate: '100', supp: false, suppDay: '10' });
const main = async (s = '#main') => (await p.locator(s).first().innerText()).replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ');
const start = async (accounts, body = '') => { await note('cash', accounts ? cash(accounts) : null); await note('banktrial', null); await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'banktrial');
  await p.evaluate(b => { const e = document.querySelector('#ctxBody'); if (e.value !== b) { e.value = b; e.onchange(); } }, body); await p.waitForSelector('#bt-f'); };
const pairs = (accounts, names = []) => p.evaluate(([a, n]) => window.MosditBankTrial.pairs(a, n).map(x => [x.from.name, x.to.name, x.amount, x.sure]), [accounts, names]);

const ONE = { name: 'עו״ש ראשי', ...A, rows: moves(1000, [['2026-01-05', 'משרד החינוך', 9000], ['2026-02-01', 'העברה לחשבון גיוס', -2500], ['2026-03-01', 'משכורות', -4000], ['2026-12-28', 'שכירות', -500]]) };
const TWO = { name: 'חשבון גיוס', ...A, rows: moves(300, [['2026-01-20', 'תרומה', 800], ['2026-02-02', 'זיכוי', 2500], ['2026-12-27', 'חברת חשמל', -600]]) };

test('a transfer is counted until it is approved, and the approval stays', async () => {
  await start([ONE, TWO], 'i:111111');
  assert.match(await main('.res'), /הכנסות ₪9,800\.00 הוצאות ₪5,100\.00 .*2,500\.00 נספרים כתנועות רגילות/);
  await p.click('#bt-ok'); assert.match(await main('.res'), /עודף לפי הבנק, 2026 ₪4,700\.00 .*העברות בין החשבונות, לא נספרו ₪2,500\.00/);
  assert.equal(await p.locator('[data-w]').count(), 0); assert.doesNotMatch(await main(), /לא מאוזן/);
  await p.waitForTimeout(200); await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'banktrial'); await p.waitForSelector('.res');
  assert.match(await main('.res'), /לא נספרו ₪2,500\.00/, 'after the page was opened again');
  await p.click('#bt-dd summary'); await p.click('[data-un]'); assert.equal(await p.locator('[data-w]').count(), 1, 'the approval was taken back');
  await p.click('[data-no]'); assert.doesNotMatch(await main('.res'), /לאישור|לא נספרו/); assert.match(await main('#bt-dd'), /לא העברה|כבר הוחלט \(1\)/);
});

test('the balance of every account is in the trial balance, and the file is read again as a trial balance', async () => {
  await start([ONE, { ...TWO, rows: moves(-1000, TWO.rows.map(r => [r.date, r.text, r.net - 0])).map(r => ({ ...r, bal: r.bal - 2000 })) }], 'i:111111'); await p.click('#bt-ok');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#bt-x')]), buf = require('fs').readFileSync(await d.path());
  const r = await p.evaluate(async b => { const f = new File([new Uint8Array(b)], 'a.xlsx'), h = await new Promise(ok => { const C = window.MosditCalcs, o = C.banktrial; C.banktrial = (m, t, H) => { C.banktrial = o; ok(H); }; MosditScope.choose('i:222222'); }); const t = await TrialBalance.read(f, { ...h, progress() {} });
    return { off: Math.round(t.accounts.reduce((s, a) => s + a.net, 0) * 100), warn: t.warn, by: t.accounts.map(a => [a.name, a.sec, a.net, a.k]) }; }, [...buf]).catch(e => e.message);
  /* 1: 1000 + 9000 - 2500 - 4000 - 500 = 3000. 2: opens with -3000, + 800 + 2500 - 600 = -300, which is a debt to the bank and is not set off */
  assert.equal(r.off, 0, JSON.stringify(r)); assert.deepEqual(r.warn, []);
  assert.deepEqual(r.by.filter(x => /^בנק/.test(x[0])), [['בנק, עו״ש ראשי', 'cash', 3000, 'cash'], ['בנק, חשבון גיוס', 'cash', -300, 'bank']]);
  assert.deepEqual(r.by.filter(x => /^יתרת פתיחה/.test(x[0])).map(x => [x[2], x[3]]), [[-1000, 'skip'], [3000, 'skip']]);
});

test('what is marked in advance, and what is not', async () => {
  const pair = (out, into, d2 = '2026-02-01', names) => pairs([{ name: 'ראשי', rows: [{ date: '2026-02-01', text: out, net: -500 }] }, { name: 'קרן מלגות', rows: [{ date: d2, text: into, net: 500 }] }], names).then(l => l.length ? l[0][3] : null);
  assert.equal(await pair('העברה', 'זיכוי'), true, 'both are transfers and name nobody');
  assert.equal(await pair('העברה לקרן מלגות', 'זיכוי 123', '2026-02-04'), true, 'the name of the other account');
  assert.equal(await pair('העברה', 'זיכוי מאת אלון ירוק', '2026-02-02', ['עמותת אלון ירוק']), true, 'the name of the body');
  assert.equal(await pair('העברה לחשבון מלגות', 'זיכוי מאת דני לוי', '2026-02-03'), true, 'to the account, by one word of its name');
  assert.equal(await pair('העברה לחשבון יוסי', 'זיכוי'), false, 'to the account of somebody else');
  assert.equal(await pair('העברה ליוסי כהן', 'זיכוי מדני לוי'), false, 'other people, and the same amount by chance');
  assert.equal(await pair('העברה ליוסי כהן', 'זיכוי'), false); assert.equal(await pair('שיק 40012', 'הפקדת שיק'), false);
  assert.equal(await pair('חברת חשמל', 'תרומה'), false); assert.equal(await pair('העברה', 'זיכוי', '2026-02-04'), false, 'three days, and no name');
  assert.equal(await pair('העברה', 'זיכוי', '2026-02-20'), null, 'too far apart'); assert.equal(await pair('העברה', 'זיכוי', '2026-01-25'), null, 'entered long before it left');
  /* two deposits of the same amount: not known which of them, so the user looks */
  const two = await pairs([{ name: 'א', rows: [{ date: '2026-02-01', text: 'העברה', net: -500 }] }, { name: 'ב', rows: [{ date: '2026-02-01', text: 'זיכוי', net: 500 }, { date: '2026-02-02', text: 'זיכוי', net: 500 }] }]);
  assert.deepEqual(two, [['א', 'ב', 500, false]]);
  assert.deepEqual(await pairs([{ name: 'א', rows: [{ date: '2026-02-01', text: 'העברה', net: -500 }, { date: '2026-02-01', text: 'ביטול העברה', net: 500 }] }]), [], 'inside one account it is not a transfer between accounts');
});

test('a transfer over the end of a year', async () => {
  const r = await p.evaluate(([one, two]) => { const T = window.MosditBankTrial, L = [one, two], done = T.pairs(L);
    return [2025, 2026].map(y => { const b = T.build(L.map(a => T.part(a, y)).filter(Boolean), y, done); return [b.off, b.sum.inc, b.sum.exp, b.accounts.filter(a => /בדרך/.test(a.name)).map(a => [a.name, a.net, a.k])]; }); },
  [{ name: 'א', rows: moves(1000, [['2025-12-31', 'העברה', -400], ['2026-01-10', 'חשמל', -100]]) }, { name: 'ב', rows: moves(50, [['2025-12-01', 'תרומה', 70], ['2026-01-01', 'זיכוי', 400]]) }]);
  assert.deepEqual(r, [[0, 70, 0, [['העברה בדרך בין חשבונות הבנק', 400, 'cash']]], [0, 0, 100, [['יתרת פתיחה, העברה בדרך', -400, 'skip']]]]);
});

test('files that are chosen here: two of one account, a file of another one, and an account without balances', async () => {
  await start(null, 'i:111111'); const add = async (name, ...f) => { await p.fill('#bt-n', name); await p.setInputFiles('#bt-u', f); await p.waitForFunction(() => /\.csv/.test(document.querySelector('#bt-m').textContent)); await p.waitForSelector('.res'); };
  const L = ONE.rows.map(r => [r.date, r.text, r.net]);
  await add('ראשי', file('a.csv', 1000, L.slice(0, 3)), file('b.csv', 7500, L.slice(2)));
  assert.match(await main('#bt-f >> xpath=..'), /ראשי מקובץ שנבחר כאן, 4 תנועות/, 'the day that both files have is taken once');
  await add('ראשי', file('c.csv', 0, [['2026-02-01', 'אחר', 70], ['2026-03-01', 'אחר', 80]])); assert.match(await main('#bt-m'), /דף של חשבון אחר/);
  const bare = [['תאריך', 'תיאור', 'חובה', 'זכות'], ['20/01/2026', 'תרומה', '', '800']].map(r => r.join(',')).join('\n');
  await p.fill('#bt-n', 'משנה'); await p.setInputFiles('#bt-u', { name: 'd.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + bare) }); await p.waitForSelector('[data-b]');
  assert.match(await main(), /ל„משנה” אין יתרה/); await p.fill('[data-b]', '900'); await p.locator('[data-b]').blur(); await p.waitForFunction(() => !/אין יתרה/.test(document.querySelector('#main').textContent));
  assert.match(await main(), /משנה 20\/01\/2026 עד 20\/01\/2026 ₪100\.00 ₪800\.00 ₪0\.00 ₪900\.00/);
  assert.equal(JSON.stringify(await note('banktrial') || {}).includes('תרומה'), false); assert.equal(await note('cash') ?? null, null, 'the movements are not kept');
  await p.click('[data-del]'); assert.equal(await p.locator('[data-del]').count(), 2, 'asks before removing'); await p.locator('button:has-text("מחיקה"):visible, button:has-text("הסרה"):visible').first().waitFor();
});

test('two associations are not joined, an account taken twice is reported, and a section that was chosen is kept', async () => {
  await start([ONE, { ...TWO, ...B }]); assert.match(await main(), /ליותר מעמותה אחת/); assert.equal(await p.locator('.res').count(), 0);
  await start([ONE, { ...ONE, name: 'עותק' }], 'i:111111'); assert.match(await main(), /נראים כמו אותו חשבון/);
  await start([{ ...ONE, rows: moves(0, [['2026-01-01', 'העברה 4411', 60], ['2026-12-30', 'חשמל', -10]]) }], 'i:111111');
  assert.match(await main('.res'), /עוד לא שויך \(1\) ₪60\.00/); await p.click('tr.ch [data-k]'); await p.waitForSelector('dialog.pick'); await p.click('dialog.pick [data-k=inc_don]');
  await p.waitForFunction(() => /₪50/.test(document.querySelector('.res .big').textContent)); await p.waitForTimeout(200); await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'banktrial'); await p.waitForSelector('.res');
  assert.match(await main('.res'), /הכנסות ₪60\.00/); assert.equal((await note('banktrial')).by['i:111111'].sec['-העברה'] || (await note('banktrial')).by['i:111111'].sec['+העברה'], 'inc_don');
});

test('many invented bodies: nothing is lost, and only what was approved is out of income and expenses', async () => {
  let seed = 7; const rnd = n => (seed = seed * 48271 % 2147483647) % n, pick = l => l[rnd(l.length)], day = () => new Date(Date.UTC(2025, 10, 1) + rnd(450) * 864e5).toISOString().slice(0, 10);
  const IN = ['משרד החינוך', 'תרומה', 'זיכוי', 'הכנסות מהורים'], OUT = ['חשמל', 'משכורות', 'העברה', 'עמלת ניהול', 'שכירות', 'שיק'], cases = [];
  for (let c = 0; c < 150; c++) { const n = 2 + rnd(3), acc = [...Array(n)].map(() => []);
    for (let i = 0; i < 40; i++) { const plus = rnd(2); acc[rnd(n)].push([day(), pick(plus ? IN : OUT), (plus ? 1 : -1) * (100 + rnd(100000)) / 100]); }
    for (let i = 0; i < 6; i++) { const a = rnd(n), b = (a + 1 + rnd(n - 1)) % n, d = day(), v = (1000 + rnd(9)) * 10; acc[a].push([d, 'העברה', -v]); acc[b].push([d, 'זיכוי', v]); }
    cases.push(acc.map((l, i) => ({ name: 'חשבון ' + 'אבגד'[i], open: rnd(50000) / 100 - 100, rows: moves(0, l.sort((x, y) => x[0] < y[0] ? -1 : 1)) }))); }
  for (const L of cases) for (const a of L) { let b = a.open; for (const r of a.rows) r.bal = b = Math.round((b + r.net) * 100) / 100; delete a.open; }
  const got = await p.evaluate(cases => cases.map(L => { const T = window.MosditBankTrial, done = T.pairs(L); return [2025, 2026, 2027].map(y => { const P = L.map(a => T.part(a, y)).filter(Boolean); if (!P.length) return null; const b = T.build(P, y, done);
    return { off: b.off, pl: b.accounts.filter(a => !a.bank).reduce((s, a) => s + a.net, 0), bank: b.accounts.filter(a => /^בנק, /.test(a.name)).reduce((s, a) => s + a.net, 0), n: done.length, taken: done.map(p => [p.from.name, p.to.name, p.o.date, p.n.date, p.amount]) }; }); }), cases);
  let seen = 0; const near = (a, b, m) => assert.ok(Math.abs(a - b) < .02, `${m}: ${a} ${b}`);
  got.forEach((G, c) => G.forEach((g, i) => { if (!g) return; const y = String(2025 + i), L = cases[c]; seen++;
    near(g.off, 0, 'balanced'); let pl = 0, bank = 0;
    for (const a of L) { const R = a.rows.filter(r => r.date.startsWith(y)); R.forEach(r => { pl -= r.net; }); if (R.length) bank += R.at(-1).bal; }
    for (const [, , o, n, v] of g.taken) { if (o.startsWith(y)) pl -= v; if (n.startsWith(y)) pl += v; }
    near(g.pl, pl, 'income and expenses'); near(g.bank, bank, 'the banks'); assert.ok(g.n >= 6); }));
  assert.ok(seen > 400, String(seen));
});

test('a phone: nothing is wider than the screen, and the table scrolls by itself', async () => {
  const c = await S.context({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }), q = await S.signIn(c, user);
  await q.evaluate(async d => LocalFiles.setNote(await Backend.uid(), 'cash', d), cash([ONE, TWO])); await q.reload(); await q.waitForSelector('#main h1'); await S.show(q, 'banktrial'); await q.waitForSelector('.res');
  assert.equal(await q.evaluate(() => document.documentElement.scrollWidth), 320); await c.close();
});
test('nothing went wrong in the pages', () => { assert.deepEqual(S.problems || [], []); });
