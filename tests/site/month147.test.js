/* What version 1.47 changed in the money screens, against a second calculation in whole agorot that is written here and apart from
   the code of the site: a file that comes again and a corrected file (parents, suppliers, components of the ministry), pages of the
   bank that overlap, and one correction that has to reach every screen with the same sum, also after a read of the browser that failed.
   Random invented data. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), H = require('./harness.js');
let S, p, seed = 20261247;
const R = () => (seed = (seed * 48271) % 2147483647) / 2147483647, ri = (a, b) => a + Math.floor(R() * (b - a + 1)), pick = l => l[ri(0, l.length - 1)], mix = l => l.map(x => [R(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
const money = a => (a / 100).toFixed(2), sum = (l, f = x => x) => l.reduce((s, x) => s + f(x), 0), ils = a => (a < 0 ? '-' : '') + '₪' + Math.abs(a / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const CODE = '900001', NAME = 'מוסד אלון';
before(async () => {
  S = await H.open(); const user = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: CODE, name: NAME, amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] });
  p = await S.signIn(await S.context({ acceptDownloads: true, at: new Date('2026-12-24T10:00:00+02:00') }), user); p.on('dialog', d => d.accept().catch(() => {}));
});
after(async () => { if (S) await S.stop(); });
const note = (k, v) => p.evaluate(async ([k, v]) => { const u = await Backend.uid(); return v ? LocalFiles.setNote(u, k, v) : LocalFiles.getNote(u, k); }, [k, v]);
const again = async id => { await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); await S.show(p, id); await S.settle(p); };
const plain = s => s.replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim(), text = async (s = '#main') => plain(await p.locator(s).first().innerText());
const has = async (s, ...want) => { let t = ''; for (let i = 0; i < 50; i++) { t = await text(s).catch(() => ''); if (want.every(w => t.includes(w))) return t; await p.waitForTimeout(100); } assert.fail(`${s}: missing ${want.filter(w => !t.includes(w)).join(' | ')} in: ${t.slice(0, 1500)}`); };
const csv = (name, rows) => ({ name, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.join(',')).join('\r\n')) }), dmy = d => d.split('-').reverse().join('/'), date = () => `2026-${pick(['10', '11', '12'])}-${String(ri(1, 20)).padStart(2, '0')}`;

/* one payment of a pupil on a day, so what a corrected row stands for is known here */
test('parents: a corrected file brings the list to the sums of the file, and without a mark only what is new is added', async () => {
  const cases = Array.from({ length: 300 }, () => {
    const kids = Array.from({ length: ri(2, 12) }, (_, i) => ({ id: 'k' + i, name: 'תלמיד ' + 'אבגדהוזחטיכל'[i], cls: 'ז1', parent: '' })), seen = new Set(), first = [];
    for (let i = ri(3, 30); i--;) { const k = pick(kids), d = date(); if (!seen.has(k.id + d)) { seen.add(k.id + d); first.push({ kid: k, d, ag: ri(1, 200000), how: pick(['מזומן', 'אשראי']) }); } }
    const second = first.map(x => R() < .3 ? { ...x, ag: x.ag + ri(1, 5000), was: x.ag } : x);
    for (let i = ri(0, 5); i--;) { const k = pick(kids), d = date(); if (!seen.has(k.id + d)) { seen.add(k.id + d); second.push({ kid: k, d, ag: ri(1, 200000), how: 'מזומן', fresh: true }); } }
    const told = R() < .5, rows = l => mix(l).map(x => ({ full: x.kid.name, date: dmy(x.d), amount: money(x.ag), ...(told ? { how: x.how } : {}) }));
    return { kids, a: rows(first), b: rows(second), first: sum(first, x => x.ag), second: sum(second, x => x.ag), left: sum(second, x => x.was || x.ag), n: [first.length, second.length], fixed: second.filter(x => x.was).length, fresh: second.filter(x => x.fresh).length };
  });
  const got = await p.evaluate(cases => cases.map(c => { const s = { kids: c.kids, charges: [], over: {}, pays: [] }, X = { xlDate: () => null }, tot = () => s.pays.reduce((a, x) => a + x.ag, 0), read = r => MosditParents.readPays(s, r, X);
    const put = L => L.forEach(({ o }) => { const i = s.pays.findIndex(x => x.id === o.id); if (i < 0) s.pays.push(o); else s.pays[i] = o; }), out = [];
    put(read(c.a).add); out.push(tot(), s.pays.length); let r = read(c.a); out.push(r.add.length + r.diff.length); r = read(c.b); out.push(r.diff.length, r.add.length); put(r.add); out.push(tot()); r = read(c.b); out.push(r.add.length); put(r.diff); out.push(tot(), s.pays.length); r = read(c.b); out.push(r.add.length + r.diff.length); return out; }), cases);
  cases.forEach((c, i) => assert.deepEqual(got[i], [c.first, c.n[0], 0, c.fixed, c.fresh, c.left, 0, c.second, c.n[1], 0], 'case ' + i));
});

test('suppliers: a corrected file, replaced, left or added as another payment, and what was sent is not changed', async () => {
  const cases = Array.from({ length: 300 }, () => {
    const S = Array.from({ length: ri(2, 15) }, (_, i) => ({ name: 'ספק ' + 'אבגדהוזחטיכלמנס'[i], bank: '10', branch: '600', account: String(100000 + i * 37), ag: ri(1, 5e6), ref: R() < .5 ? String(ri(1, 9999)) : '', shut: R() < .2 }));
    const T = S.map(x => R() < .35 ? { ...x, ag: x.ag + ri(1, 9000), was: x.ag } : x), row = x => ({ name: x.name, bank: x.bank, branch: x.branch, account: x.account, amount: money(x.ag), ref: x.ref }), F = T.filter(x => x.was);
    return { a: S.map(row), b: mix(T).map(row), shut: S.filter(x => x.shut).map(x => x.name), first: sum(S, x => x.ag), n: F.length, stop: F.filter(x => x.shut).length, swap: sum(T, x => x.was && x.shut ? x.was : x.ag), more: sum(S, x => x.ag) + sum(F, x => x.ag) };
  });
  const got = await p.evaluate(cases => cases.map(c => { const cards = [], pays = [], M = '2026-12', at = '2026-12-24', ag = v => Math.round(+v * 100), tot = l => l.reduce((a, x) => a + ag(x.amount), 0), plan = r => MosditPayments.plan(r, cards, pays, M, at);
    let r = plan(c.a); cards.push(...r.cards); pays.push(...r.pays); pays.forEach(x => { if (c.shut.includes(cards.find(s => s.key === x.sid).name)) x.filed = '2026-12-01'; }); const out = [tot(pays)]; r = plan(c.a); out.push(r.pays.length + r.diff.length + r.cards.length, r.dup);
    r = plan(c.b); out.push(r.pays.length, r.diff.length, r.diff.filter(x => x.shut).length); const by = new Map(r.diff.filter(x => !x.shut).map(x => [x.old.key, x.p])); out.push(tot(pays.map(x => by.get(x.key) || x)), tot([...pays, ...r.diff.map(x => x.p)])); return out; }), cases);
  cases.forEach((c, i) => assert.deepEqual(got[i], [c.first, 0, c.a.length, 0, c.n, c.stop, c.swap, c.more], 'case ' + i));
});

/* every calculation holds the months from September until it, and only the last calculation of a beneficiary for a month counts */
test('components of the ministry: files in any order, again and corrected, on the screen and in its file', async () => {
  const HEAD = ['חודש חישוב', 'חודש תחולה', 'סמל מוטב', 'סמל מוסד', 'שם מוסד', 'קוד נושא', 'נושא', 'מספר יחידות', 'עלות', 'סכום מחושב', 'הפרש מחושב', 'תאור יחידה'], MON = ['09/2026', '10/2026', '11/2026', '12/2026'], B = [['1111', '111'], ['1222', '222']];
  await S.show(p, 'budget'); await p.click('[data-bt=parts]');
  for (let k = 0; k < 6; k++) {
    if (k) { await p.click('#cz'); await p.waitForFunction(() => document.querySelector('.res .big').textContent.trim() === '—'); }
    const cells = {}, calcs = B.flatMap(([w]) => MON.map((c, i) => ({ w, c, i }))).filter(x => R() < .8), use = calcs.length ? calcs : [{ w: '1111', c: MON[0], i: 0 }];
    const make = (x, name) => { const inst = B.find(b => b[0] === x.w)[1], L = MON.slice(0, x.i + 1).flatMap(m => [343, 3].map(code => ({ m, code, ag: ri(0, 9e6) }))); cells[x.w + x.c] = { ...x, L }; return csv(name, [HEAD, ...L.map(r => [x.c, r.m, x.w, inst, 'גן ' + inst, r.code, r.code === 343 ? 'שילוב' : 'שכר לימוד', '10', '1', money(r.ag), money(r.ag), 'שעות'])]); };
    const files = mix(use).map((x, i) => make(x, `f${i}.csv`)), copy = { ...pick(files), name: 'copy.csv' }, fixed = make(pick(use), 'fixed.csv');
    for (const f of [...files, copy, fixed]) { await p.setInputFiles('#cf', f); await p.waitForFunction(n => new RegExp(n.replace('.', '\\.')).test(document.querySelector('#main [role=status]').textContent), f.name); }
    /* the copy was of the first form of a file, and the corrected one came last */
    const total = code => sum(B, ([w]) => sum(MON, m => { const c = [...MON].reverse().find(c => cells[w + c] && MON.indexOf(c) >= MON.indexOf(m)); return c ? sum(cells[w + c].L.filter(r => r.m === m && r.code === code), r => r.ag) : 0; }));
    for (const code of [343, 3]) { await p.selectOption('#cc', String(code)); await p.waitForFunction(v => document.querySelector('.res .big').textContent.replace(/[\u200e\u200f]/g, '').trim() === v, ils(total(code)), { timeout: 4000 }).catch(async () => assert.fail(`${k} ${code}: ${await text('.res .big')} is not ${ils(total(code))}`));
      const [d] = await Promise.all([p.waitForEvent('download'), p.click('#cx')]), T = await p.evaluate(async b => (await MosditReaders.xlsx(new Uint8Array(b).buffer))[0].rows, [...fs.readFileSync(await d.path())]), c = T[0].findIndex(x => String(x).startsWith('סכום')); assert.equal(sum(T.filter(r => /\d\d\/\d{4}$/.test(String(r[0] || ''))), r => Math.round(+r[c] * 100)), total(code), 'the file'); }
    const all = await p.locator('#main tfoot tr td').last().innerText(); assert.equal(plain(all), ils(total(343) + total(3)));
  }
});

/* a page of the bank holds whole days, and equal movements of one day are not a repetition */
test('the bank: pages that overlap, in any order and again, give every movement once', async () => {
  const cases = Array.from({ length: 200 }, () => { const L = []; let bal = ri(0, 5e6); const open = bal;
    for (let d = 1; d <= 28; d++) for (let i = ri(0, 3); i--;) { const net = pick([-2500, -2500, 10000, ri(-9e5, 9e5) || 1]); bal += net; L.push({ date: `2026-12-${String(d).padStart(2, '0')}`, text: pick(['עמלה', 'העברה']), net: net / 100, bal: bal / 100 }); }
    const cut = Array.from({ length: ri(2, 5) }, () => { const a = ri(1, 28), b = ri(a, 28); return [a, b]; }), day = r => +r.date.slice(8), on = L.filter(r => cut.some(([a, b]) => day(r) >= a && day(r) <= b)); return { pages: mix([...cut, cut[0]]).map(([a, b]) => L.filter(r => day(r) >= a && day(r) <= b)), n: on.length, net: sum(on, r => Math.round(r.net * 100)), open, last: on.length ? Math.round(on.at(-1).bal * 100) : null }; });
  const got = await p.evaluate(cases => cases.map(c => { const r = c.pages.reduce((a, b) => BankBook.merge(a, b), []); return [r.length, r.reduce((s, x) => s + Math.round(x.net * 100), 0), r.length ? Math.round(r.at(-1).bal * 100) : null, c.pages.some((b, i) => i && MosditCash.foreign(c.pages.slice(0, i).reduce((x, y) => BankBook.merge(x, y), []), b))]; }), cases);
  cases.forEach((c, i) => assert.deepEqual(got[i], [c.n, c.net, c.last, false], 'case ' + i));
});

/* 3 pupils, 4 payments of 100 from 10 September: 40,000 agorot each, and 120,000 together. By 24 December all of it is due */
const mark = { inst: CODE, amuta: '580000008', year: 'תשפ״ז' };
const late = async v => { await S.show(p, 'monthly'); if (await p.locator('#mm').count() === 0) await p.click('[data-mv=report]'); await p.waitForSelector('#mm'); await p.selectOption('#mm', '2026-12'); await S.settle(p); await has('#mr', 'תשלומי הורים באיחור: ' + ils(v)); };
const every = async (paid, left) => { await S.show(p, 'parents'); await p.click('[data-qt=st]'); await has('#main', 'שולם ' + ils(paid), 'יתרה פתוחה ' + ils(left), 'באיחור ' + ils(left)); await late(left); await S.show(p, 'institution'); await p.click('[data-it=par]'); await has('#ib', ils(paid), ils(left)); };
test('one correction of a payment is the same sum on every screen, and after the browser did not answer once', async () => {
  const kids = ['אלון דוגמה', 'ברוש דוגמה', 'גפן דוגמה'].map((name, i) => ({ id: 'k' + i, name, cls: 'ז1', parent: '' })), pay = (id, kid, d, ag, how) => ({ id, kid, date: d, ag, how, c: 'c1' });
  await note('parents', [{ id: 'la', name: NAME, ...mark, kids, charges: [{ id: 'c1', name: 'תל״ן', type: 'תל״ן', ag: 40000, due: '2026-09-10', n: 4, cls: '' }], over: {}, pays: [pay('p1', 'k0', '2026-11-02', 10010, 'מזומן'), pay('p2', 'k1', '2026-11-03', 5005, 'מזומן')] }]);
  await again('parents'); await every(15015, 104985);
  /* 100.10 becomes 100.90 and a third pupil paid 20.05: 100.90 + 50.05 + 20.05 = 171.00 */
  const f = csv('fix.csv', [['שם', 'תאריך', 'סכום'], ['אלון דוגמה', '02/11/2026', '100.90'], ['ברוש דוגמה', '03/11/2026', '50.05'], ['גפן דוגמה', '04/11/2026', '20.05']]);
  await S.show(p, 'parents'); await p.locator('#main .btabs button', { hasText: 'תשלומים' }).first().click(); await p.setInputFiles('#yi-f', f); await p.waitForSelector('#yi-y'); await p.check('[data-qd="0"]'); await p.click('#yi-y'); await p.waitForSelector('#yi-u'); await p.waitForTimeout(500); await every(17100, 102900);
  /* the same file once more changes nothing, and neither does a visit in which the first read fails */
  await S.show(p, 'parents'); await p.locator('#main .btabs button', { hasText: 'תשלומים' }).first().click(); await p.setInputFiles('#yi-f', f); await p.waitForSelector('#yi-y'); assert.ok(await p.locator('#yi-y').isDisabled()); assert.equal(await p.locator('[data-qd]').count(), 0);
  await p.addInitScript(() => { const g = IDBObjectStore.prototype.get; let n = 0; window.failed = () => n; IDBObjectStore.prototype.get = function (k) { if (!n && String(k).endsWith(':parents')) { n++; throw new DOMException('could not read', 'UnknownError'); } return g.call(this, k); }; });
  await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p);
  await S.show(p, 'parents'); await S.settle(p); await p.waitForTimeout(500); assert.equal(await p.evaluate(() => failed()), 1, 'the read failed'); await S.show(p, 'dashboard'); await every(17100, 102900); assert.equal((await note('parents'))[0].pays.length, 3);
});
test('nothing went wrong in the pages', () => S.clean());
