/* The new amounts of version 1.46 against a second calculation, written here in whole agorot and whole minutes and apart from the code
   of the site: the table of all the institutions, copying a split, renting against buying, hours by the clock, the trial balance from
   several bank accounts and the amount of a scanned 857. Random invented data, with amounts of zero, a minus, two years and two bodies. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), H = require('./harness.js');
let S, p, seed = 20261225;
const R = () => (seed = (seed * 48271) % 2147483647) / 2147483647, ri = (a, b) => a + Math.floor(R() * (b - a + 1)), pick = l => l[ri(0, l.length - 1)];
const ag = v => Math.round(Number(v) * 100), money = a => (a / 100).toFixed(2), sum = (l, f = x => x) => l.reduce((s, x) => s + f(x), 0);
const INST = [['900001', 'מוסד אלון'], ['900002', 'מוסד ברוש'], ['900003', 'מוסד גפן']];
before(async () => {
  S = await H.open(); const user = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: INST.map(([code, name]) => ({ code, name, amuta: '580000008', amuta_name: 'עמותה לדוגמה' })) });
  p = await S.signIn(await S.context({ acceptDownloads: true }), user);
});
after(async () => { if (S) await S.stop(); });
const note = (k, v) => p.evaluate(async ([k, v]) => LocalFiles.setNote(await Backend.uid(), k, v), [k, v]);
/* what a cell shows, in agorot */
const shown = t => { const s = t.replace(/[^\d.\-−]/g, ''); return Math.round(Number(s.replace(/[-−]/g, '')) * 100) * (/[-−]/.test(s) ? -1 : 1); };
const cells = s => p.locator(s).evaluateAll(L => L.map(r => [...r.cells].map(c => c.innerText.trim())));
const sheet = async button => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(button)]), b = fs.readFileSync(await d.path()); return p.evaluate(async b => (await MosditReaders.xlsx(new Uint8Array(b).buffer))[0].rows, [...b]); };
const differ = []; let count = 0;
const same = (a, b, what) => { count++; if (JSON.stringify(a) !== JSON.stringify(b)) differ.push([what, a, b]); };
const done = least => { const n = count; count = 0; assert.deepEqual(differ.splice(0).slice(0, 5), []); assert.ok(n >= least, `only ${n} comparisons`); };

/* ---------- yearly budgets ---------- */
const form = a => pick([money(a), '₪' + money(a), Number(money(a)).toLocaleString('en-US', { minimumFractionDigits: 2 }), ' ' + money(a)]);
function budget(id, name, year) {
  const parts = Array.from({ length: ri(1, 6) }, (_, i) => ({ name: 'חלק ' + (i + 1), amount: pick(['', '0', form(ri(1, 9e6)), form(ri(1, 9e6))]) }));
  const acts = Array.from({ length: ri(0, 6) }, (_, i) => ({ id: id + i, cat: 'אחר', name: 'פעילות ' + i, part: pick(parts).name, items: Array.from({ length: ri(1, 5) }, (_, j) => ({ name: 'פריט ' + ri(1, 4), supplier: '', plan: pick(['', '0', form(ri(1, 9e5))]), actual: pick(['', '', '0', form(ri(1, 9e5))]) })) }));
  const pay = R() < .4 ? [{ part: pick(parts).name, from: '2026-10', to: '2026-10', cost: ri(1, 5e6) / 100, gross: 1, n: 2 }] : [];
  return { id, name, year, frame: form(ri(1, 3e7)), parts, acts, pay };
}
const read = v => { const s = String(v).replace(/[₪, ]/g, ''); return s ? ag(s) : 0; }, typed = v => String(v).trim() !== '';
/* {budget, actual, plan, left} of one budget, or of one part of it. A cost that was typed, even 0, replaces the plan */
function count1(b, part) {
  const P = b.parts.filter(x => !part || x.name === part), inP = n => P.some(x => x.name === n), I = b.acts.filter(a => inP(a.part)).flatMap(a => a.items), pay = sum(b.pay.filter(x => inP(x.part)), x => ag(x.cost));
  const o = { budget: sum(P, x => read(x.amount)), actual: pay + sum(I.filter(i => typed(i.actual)), i => read(i.actual)), plan: sum(I.filter(i => !typed(i.actual)), i => read(i.plan)) };
  return { ...o, left: o.budget - o.actual - o.plan };
}
const YEARS = ['תשפ״ו', 'תשפ״ז'];
const many = () => YEARS.flatMap((y, k) => INST.map(([, name], i) => budget(`b${k}${i}`, name, k && i === 1 ? y.replace('״', '"') : y)));

test('all the institutions: every sum of every year and every part', async () => {
  const sets = Array.from({ length: 400 }, many), names = ['', 'חלק 1', 'חלק 2', 'חלק 3'];
  const got = await p.evaluate(([sets, names, years]) => sets.map(l => years.map(y => names.map(n => OrgBudget.overview(l, y, n)))), [sets, names, YEARS]);
  sets.forEach((l, s) => YEARS.forEach((y, k) => names.forEach((n, i) => { const L = l.filter(b => b.id[1] === String(k)), G = got[s][k][i]; same(G.length, L.length, 'institutions');
    L.forEach(b => { const g = G.find(x => x.id === b.id), w = count1(b, n); for (const f of Object.keys(w)) same(ag(g[f]), w[f], `${f} ${b.id} ${n}`); same(String(g.left).length < 14, true, 'whole agorot');
      if (!n) same(ag(g.over), Math.max(0, w.budget - read(b.frame)), 'over the frame'); }); })));
  done(30000);
});

test('all the institutions: the screen, its total and the file show those sums', async () => {
  for (let i = 0; i < 6; i++) {
    const L = many(); await note('orgbudget', L); await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'orgbudget'); await p.waitForSelector('#oall:not([hidden])');
    const head = await p.locator('#oall h2').innerText(), k = head.includes('ז') ? 1 : 0, mine = L.filter(b => b.id[1] === String(k));
    for (const part of ['', 'חלק 1']) {
      if (part) await p.selectOption('#oap0', { label: part });
      const rows = await cells('#oall tbody tr'), foot = (await cells('#oall tfoot tr'))[0], K = ['budget', 'actual', 'plan', 'left'], W = mine.map(b => count1(b, part));
      same(rows.length, 3, 'rows'); rows.forEach(r => { const w = count1(mine.find(b => b.name === r[0]), part); K.forEach((f, j) => same(shown(r[j + 1]), w[f], `${f} on the screen, ${r[0]}`)); });
      K.forEach((f, j) => same(shown(foot[j + 1]), sum(W, w => w[f]), f + ' of all'));
      const T = await sheet('#oax');
      mine.forEach(b => { const r = T.find(x => x[0] === b.name), w = count1(b, part); assert.ok(r, 'in the file'); K.forEach((f, j) => same(ag(r[j + 3]), w[f], `${f} in the file`)); });
    }
  }
  done(300);
});

test('copying a split by its shares: what was split to the last agora stays so, and no part is below zero', async () => {
  const cases = Array.from({ length: 6000 }, () => { const parts = Array.from({ length: ri(1, 9) }, (_, i) => ({ name: 'ח' + i, amount: money(ri(1, 9e6)) })), all = sum(parts, x => ag(x.amount));
    return [{ frame: money(pick([all, all, all + ri(1, 9e6)])), parts }, { frame: money(ri(5e4, 4e7)), parts: [] }]; });
  const got = await p.evaluate(C => C.map(([a, b]) => OrgBudget.splitFrom(a, b, true)), cases);
  got.forEach((g, i) => { const [a, b] = cases[i], all = sum(a.parts, x => ag(x.amount)), F = ag(a.frame), to = ag(b.frame), t = sum(g, x => ag(x.amount));
    if (F === all) same(t, to, `split to the last agora ${JSON.stringify(cases[i])}`); else same(Math.abs(t - to * all / F) <= 50 * g.length + 1, true, 'the same share');
    same(g.every(x => x.amount >= 0), true, 'below zero');
    /* one part, the largest, takes the rounding */
    same(g.filter((x, j) => Math.abs(ag(x.amount) - ag(a.parts[j].amount) * to / Math.max(F, all)) > 51).length <= 1, true, 'the shares of the parts'); });
  done(15000);
});

test('renting or buying: the first year, the saving and the rows, counted year after year', async () => {
  const cases = Array.from({ length: 5000 }, () => { const rent = ri(1, 3e6); return { rent, price: pick([ri(1, 2e7), rent * ri(1, 9)]), keep: pick([0, 0, ri(0, 1e6), rent]), life: pick([0, ri(1, 15)]) }; });
  const got = await p.evaluate(C => C.map(q => OrgBudget.payback({ rent: q.rent / 100, price: q.price / 100, keep: q.keep / 100, life: q.life })), cases);
  got.forEach((g, i) => { const q = cases[i]; let year = 0, r = 0, b = q.price; const past = q.life || 1e5; for (let y = 1; y <= past; y++) { r += q.rent; b += q.keep; if (b <= r) { year = y; break; } if (q.rent <= q.keep) break; }
    same(g.year, year, 'the first year ' + JSON.stringify(q)); same(g.net == null ? null : ag(g.net), q.life ? q.life * (q.rent - q.keep) - q.price : null, 'saving');
    g.rows.forEach(([y, a, c]) => { same([ag(a), ag(c)], [q.rent * y, q.price + q.keep * y], 'row'); }); if (year && year <= 10) same(g.rows.length >= year, true, 'the year is in the table'); });
  done(20000);
});

/* ---------- hours by the clock ---------- */
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), D = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי'];
test('hours by the clock: each day, the week, the scope and the screen, in minutes', async () => {
  const person = () => { const C = [], M = []; for (let d = 0; d < 6; d++) { const a = ri(0, 1439), b = ri(0, 1439), r = pick(['', '0', '15', '30', '45', '999']), on = R() < .8; C.push(on ? { a: hm(a), b: pick([hm(b), hm(b), '']), r } : { a: '', b: '', r }); const x = C[d]; M.push(x.a && x.b ? Math.max(0, b - a - (b > a ? Number(r) : 0)) : 0); } return { C, M }; };
  const L = Array.from({ length: 3000 }, person), got = await p.evaluate(L => L.map(x => MosditTimetable.clockOf({ clock: x.C })), L);
  L.forEach((x, i) => { const g = got[i], t = sum(x.M); g.days.forEach((h, d) => same(Math.round(h * 60 * 1e6) / 1e6, x.M[d], 'a day')); same(Math.round(g.total * 60 * 1e6) / 1e6, t, 'the week');
    same(g.bad, D.map((_, d) => d).filter(d => (x.C[d].a || x.C[d].b) && !x.M[d]), 'days that are not counted'); });
  /* the screen: two people, one works by thirds of an hour. 5 days of 7:20 are 36:40, which is 36.67 and not 5 times 7.33 */
  await S.show(p, 'timetable'); await p.click('[data-tt=staff]');
  const add = async (n, base, rows) => { await p.fill('#sn', n); await p.click('#sa'); for (const [d, a, b, r] of rows) for (const [k, v] of [['a', a], ['b', b], ['r', r]]) { const s = `[data-ck="${d}"][data-k=${k}]`; await p.fill(s, v); await p.locator(s).dispatchEvent('change'); } await p.fill('[data-p=base]', base); await p.locator('[data-p=base]').dispatchEvent('change'); };
  await add('עובד אלף', '42', [0, 1, 2, 3, 4].map(d => [d, '08:10', '16:00', '30'])); same((await p.locator('#ckt').innerText()).trim(), '36.67', 'total'); assert.match(await p.locator('#ckw').innerText(), /87\.3\d?%/);
  await add('עובד בית', '40', [[5, '07:35', '12:00', '']]); same((await p.locator('#ckt').innerText()).trim(), '4.42', 'total of the second');
  await p.click('[data-tt=plan]'); const foot = (await cells('#tb0 table >> nth=0 >> tfoot tr'))[0]; same(foot[1], '41.08', '36:40 and 4:25 are 41:05');
  done(20000);
});

/* ---------- several bank accounts ---------- */
const at = (o) => new Date(Date.UTC(2025, 9, 1) + o * 864e5).toISOString().slice(0, 10);
test('the trial balance of several accounts: every year, with transfers over its end and debts to the bank', async () => {
  /* income and expenses have names that the site knows, and amounts of a transfer appear nowhere else */
  const cases = Array.from({ length: 200 }, (_, c) => { const n = ri(2, 4), acc = Array.from({ length: n }, () => []), T = []; let t = 0;
    for (let i = 0; i < 50; i++) { const plus = R() < .5; acc[ri(0, n - 1)].push([at(ri(0, 500)), plus ? pick(['תרומה', 'משרד החינוך']) : pick(['חברת חשמל', 'שכירות']), (plus ? 1 : -1) * ri(1, 5e6), plus ? 'in' : 'out']); }
    for (let i = 0; i < 5; i++) { const a = ri(0, n - 1), b = (a + ri(1, n - 1)) % n, o = pick([ri(0, 500), 90, 91, 456]), v = 6e6 + c * 100 + (++t); acc[a].push([at(o), 'העברה', -v, 'move']); acc[b].push([at(o + ri(0, 1)), 'זיכוי', v, 'move']); T.push(v); }
    return acc.map((l, i) => { const open = ri(-2e6, 2e6); let bal = open; return { name: 'חשבון ' + 'אבגד'[i], open, rows: l.sort((x, y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0).map(([date, text, net, kind]) => ({ date, text, ag: net, kind, net: net / 100, bal: (bal += net) / 100 })) }; }); });
  await S.show(p, 'banktrial'); // its file loads with the screen
  const got = await p.evaluate(C => C.map(L => { const T = MosditBankTrial, done = T.pairs(L); return { n: done.length, by: [2025, 2026, 2027].map(y => { const P = L.map(a => T.part(a, y)).filter(Boolean); if (!P.length) return null; const b = T.build(P, y, done), t = T.table(b.accounts);
    return { P: P.map(q => [q.a.name, q.open, q.in, q.out, q.close]), sum: b.sum, off: b.off, bank: b.accounts.filter(a => /^בנק, /.test(a.name)).map(a => [a.name, a.net, a.k]), last: t.at(-1), rows: t.slice(1, -1).map(r => [r[3], r[4]]) }; }) }; }), cases.map(L => L.map(a => ({ name: a.name, rows: a.rows.map(({ date, text, net, bal }) => ({ date, text, net, bal })) }))));
  cases.forEach((L, c) => { same(got[c].n, 5, 'transfers'); got[c].by.forEach((g, i) => { const y = String(2025 + i), A = L.filter(a => a.rows.some(r => r.date.startsWith(y))); if (!g) return same(A.length, 0, 'no movements');
    const of = (a, f) => sum(a.rows.filter(f), r => r.ag), inY = r => r.date.startsWith(y);
    same(g.P.map(q => [q[0], ...q.slice(1).map(ag)]), A.map(a => { const open = a.open + of(a, r => r.date < y); return ['' + a.name, open, of(a, r => inY(r) && r.ag > 0), -of(a, r => inY(r) && r.ag < 0), open + of(a, inY)]; }), 'the accounts');
    same(ag(g.sum.inc), sum(A, a => of(a, r => inY(r) && r.kind === 'in')), 'income'); same(ag(g.sum.exp), -sum(A, a => of(a, r => inY(r) && r.kind === 'out')), 'expenses'); same(ag(g.sum.none), 0, 'all are assigned'); same(ag(g.off), 0, 'balanced');
    same(g.bank.map(x => [x[0], ag(x[1]), x[2]]), A.map(a => ['בנק, ' + a.name, a.open + of(a, r => r.date < String(+y + 1))]).filter(x => x[1]).map(x => [...x, x[1] > 0 ? 'cash' : 'bank']), 'balances at the end of the year');
    same(ag(g.last[3]), ag(g.last[4]), 'debit and credit'); same(ag(g.last[3]), sum(g.rows, r => ag(r[0] || 0)), 'the total of the column'); }); });
  done(4000);
});

test('the trial balance on the screen and in its file: two institutions, each year, together and apart', async () => {
  for (let k = 0; k < 3; k++) {
    const accounts = INST.slice(0, 2).map(([inst, name], i) => { let bal = ri(-9e5, 9e5); const open = bal, l = Array.from({ length: 40 }, () => { const plus = R() < .5; return [at(ri(0, 400)), plus ? 'תרומה' : 'חברת חשמל', (plus ? 1 : -1) * ri(1, 3e6)]; });
      l.push([at(ri(0, 20)), 'תרומה', 1], [at(ri(100, 120)), 'תרומה', 1]);
      return { id: 'n' + i, inst, amuta: '580000008', name: 'עו״ש ' + name, manual: null, line: 0, open: null, start: open, rows: l.sort((x, y) => x[0] < y[0] ? -1 : 1).map(([date, text, net]) => ({ date, text, ag: net, net: net / 100, ref: '', cat: '', bal: (bal += net) / 100 })) }; });
    await note('cash', { accounts, plan: [], commits: [], end: 'cal', parents: false, rate: '100', supp: false, suppDay: '10' }); await p.reload(); await p.waitForSelector('#main h1');
    for (const body of ['i:900001', 'i:900002', '']) for (const y of ['2025', '2026']) {
      await S.body(p, body); await S.show(p, 'banktrial'); await p.waitForSelector('#bt-y'); await p.selectOption('#bt-y', y);
      const A = accounts.filter(a => !body || a.inst === body.slice(2)), all = f => sum(A, a => sum(a.rows.filter(f), r => r.ag)), inY = r => r.date.startsWith(y), inc = all(r => inY(r) && r.ag > 0), exp = -all(r => inY(r) && r.ag < 0), what = `${body} ${y}`;
      const dd = await p.locator('.res dd').allInnerTexts(); same([shown(await p.locator('.res .big').innerText()), shown(dd[0]), shown(dd[1])], [inc - exp, inc, exp], 'result ' + what);
      const rows = (await cells('.calc table >> nth=0 >> tbody tr')); same(rows.map(r => [r[0], shown(r[2]), shown(r[3]), shown(r[4]), shown(r[5])]), A.map(a => { const of = f => sum(a.rows.filter(f), r => r.ag), o = a.start + of(r => r.date < y); return [a.name, o, of(r => inY(r) && r.ag > 0), -of(r => inY(r) && r.ag < 0), o + of(inY)]; }), 'accounts ' + what);
      const T = await sheet('#bt-x'), h = T.findIndex(r => r[0] === 'שם קבוצה'), L = T.slice(h + 1).filter(r => /^\d+$/.test(r[1])), end = T.find(r => /^סה/.test(r[0])), n = v => ag(v || 0);
      same([sum(L.filter(r => r[0] === 'הכנסות'), r => n(r[4])), sum(L.filter(r => r[0] === 'הוצאות'), r => n(r[3]))], [inc, exp], 'file ' + what); same([n(end[3]), n(end[4])], [sum(L, r => n(r[3])), sum(L, r => n(r[3]))], 'total of the file ' + what);
    }
  }
  done(70);
});

test('money that came back reduces the expenses, and income that was returned reduces the income', async () => {
  const rows = [['תרומה', 1000.10], ['העברה', -200.05], ['חברת חשמל', -600.30], ['זיכוי', 100.15]].map(([text, net], i) => ({ date: '2026-03-0' + (i + 1), text, net, bal: null }));
  const r = await p.evaluate(rows => { const T = MosditBankTrial, a = { name: 'א', rows, manual: { bal: 0, date: '2026-12-31' } }, s = T.build([T.part(a, 2026)], 2026, [], { '+העברה': 'inc_don', '-זיכוי': 'ex_other' }); return [s.sum.inc, s.sum.exp, s.sum.none, s.off, T.part(a, 2026).open]; }, rows);
  same(r, [800.05, 500.15, 0, 0, -299.9], '1,000.10 - 200.05, 600.30 - 100.15, and the balance before them'); done(1);
});

/* ---------- a scanned 857 ---------- */
test('the amount of a scanned 857: as it is printed, with a minus, and alone in the next line', async () => {
  const cases = Array.from({ length: 2000 }, () => { const a = pick([ri(1, 99), ri(100, 5e7), ri(1e8, 9e9), -ri(1, 5e6), 0]), s = (a < 0 ? '-' : '') + (Math.abs(a) / 100).toLocaleString('en-US', { minimumFractionDigits: 2 }); return { a, s, y: ri(2020, 2027), below: R() < .3 }; });
  await S.show(p, 'mitar');   // the file that reads it is downloaded with its screen
  const got = await p.evaluate(C => C.map(({ s, y, below }) => { const l = (...t) => ({ items: t.map(s => ({ s, conf: 95 })) }); return MitarReconcile.scan857([l('אישור על תשלום'), l('שנת מס', String(y)), l('מספר ספק בחשב הכללי', '40012345'), l('סוג תשלום', '12'), ...(below ? [l('תשלומים שבוצעו'), l(s)] : [l('תשלומים שבוצעו', s)])]); }), cases);
  got.forEach((g, i) => { const c = cases[i]; same([ag(g.amount.replace(/,/g, '')) + 0, g.year, g.supplier, g.type, g.low], [c.a, String(c.y), '40012345', '12', []], c.s); });
  done(2000);
});
test('nothing went wrong in the pages', () => S.clean());
