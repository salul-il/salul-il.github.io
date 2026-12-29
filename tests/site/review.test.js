/* Found in the review of 1.43: what two screens do together, and what is read from the browser. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const A = 'i:111111', B = 'i:222222';
let S, p;
/* one person who teaches at the first hour, and one who has that hour free between two others */
const version = (id, inst) => ({ id, from: '2026-09-01', to: '2027-06-30', inst, amuta: '580000008', hours: [8, 8, 8, 8, 8, 0], classes: [{ id: 'c' + id, name: 'ז1' }], acts: [],
  staff: ['s', 't'].map(k => ({ id: k + id, name: 'עובד ' + k + ' ' + id, table: '-1', base: '', others: '', roles: [], bagrut: [] })),
  slots: { ['s' + id + '|4|2']: { t: 'front', c: 'c' + id, b: 'חשבון' }, ['t' + id + '|4|1']: { t: 'front', c: 'c' + id, b: 'חשבון' }, ['t' + id + '|4|3']: { t: 'front', c: 'c' + id, b: 'חשבון' } } });
const absent = id => ({ id: 'r' + id, who: 's' + id, from: '2026-12-24', to: '2026-12-24', type: 'sick' });
const NOTES = {
  timetable: { v: 1, cur: 'one', versions: [version('one', '111111'), version('two', '222222')] },
  absence: { v: 1, rows: [absent('one'), absent('two')], covers: { 'rtwo|2026-12-24|2': { by: 'ttwo', st: 'win' } }, ext: [], off: [], offer: ['win'], ind: false, admin: false, nos: { sone: '101', stwo: '202' } }
};
const note = (name, data) => p.evaluate(async ([n, d]) => { const u = await Backend.uid(); if (d) await LocalFiles.setNote(u, n, d); return LocalFiles.getNote(u, n); }, [name, data]);
const kept = name => p.waitForTimeout(450).then(() => note(name));
const choose = async v => { await S.body(p, v); await S.settle(p); };
const main = async () => (await p.locator('#main').innerText()).replace(/\s+/g, ' ');

before(async () => {
  S = await H.open();
  const own = { amuta: '580000008', amuta_name: 'עמותה לדוגמה' };
  p = await S.signIn(await S.context({ acceptDownloads: true }), await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3,
    institutions: [{ code: '111111', name: 'מוסד ראשון', ...own }, { code: '222222', name: 'מוסד שני', ...own }] }));
  for (const [k, v] of Object.entries(NOTES)) await note(k, v);
  await p.reload(); await p.waitForSelector('#main h1');
});
after(async () => { if (S) await S.stop(); });

test('absences: a stand-in in another institution does not break the month of this one', async () => {
  await S.show(p, 'absence'); await choose(A); await p.click('[data-ab=month]'); await S.settle(p);
  assert.match(await main(), /עובד s one/); assert.doesNotMatch(await main(), /two/);
  await p.click('[data-ab=pay]'); await S.settle(p);
  assert.match(await main(), /עובד s one/); assert.doesNotMatch(await main(), /לא נספר|two/);
  await choose(B); await p.click('[data-ab=month]'); await S.settle(p); assert.match(await main(), /עובד t two/);
});

test('absences: deleting everything of one institution leaves the other whole', async () => {
  const wipe = async () => { await p.click('[data-ab=set]'); await p.click('#oz'); await p.click('.ask button >> nth=0'); };
  await S.show(p, 'absence'); await choose(A); await wipe();
  let d = await kept('absence'); assert.deepEqual([d.rows.map(r => r.id), Object.keys(d.covers), d.nos], [['rtwo'], ['rtwo|2026-12-24|2'], { stwo: '202' }]);
  /* the other one has numbers of employees but no absences */
  await note('absence', { ...NOTES.absence, rows: [absent('one')], covers: {} });
  await S.show(p, 'absence'); await wipe();
  d = await kept('absence'); assert.deepEqual(d && [d.rows, d.nos], [[], { stwo: '202' }]);
});

test('what is read from the browser is not trusted: a payroll line and a fund of another shape', async () => {
  const id = 'b1', good = { part: 'שכר', from: '2026-09', to: '2026-10', n: 3, cost: 10, gross: 8 };
  await note('orgbudget', [{ id, name: 'x', year: 'תשפ״ז', inst: '', parts: [{ id: 'p', name: 'שכר', amount: '1' }], acts: [], pay: [good, { ...good, from: '2026-<i data-zz>' }, { ...good, to: '2027-<i data-zz>' }, { ...good, n: '<i data-zz>' }] }]);
  await choose(''); await p.evaluate(() => OrgBudget.reset()); await S.show(p, 'orgbudget');
  assert.equal(await p.locator('#main [data-zz]').count(), 0); assert.match(await main(), /09\/2026 עד 10\/2026/);
  assert.deepEqual(await p.evaluate(() => { const d = MosditFunds.load({ funds: [{ id: 'a', name: 'קופה', from: '2026-09', kind: 'constructor', rate: 'constructor', rate2: 'constructor' }], rows: { 'a|2026-09': { ret: 1, why: 'constructor' } } }); return [d.funds[0].kind, d.funds[0].rate, d.funds[0].rate2, d.rows['a|2026-09'].why]; }),
    ['pension', '', '', undefined]);
});

test('saving where the browser refuses a Blob, as Safari in a private window: the note and what 1.43 added to it are both kept', async () => {
  const r = await p.evaluate(async T => {
    const put = IDBObjectStore.prototype.put, u = await Backend.uid(); let no = 0;
    T.versions[0].staff[0].clock = [{ a: '08:00', b: '16:00', r: '30' }, ...Array(5).fill({ a: '', b: '', r: '' })];
    IDBObjectStore.prototype.put = function (o) { if (o && o.blob instanceof Blob) { no++; throw new DOMException('refused', 'DataCloneError'); } return put.call(this, o); };
    const mine = window.LocalFiles;
    try {
      /* the site asks once whether the browser keeps a Blob, so its file is started again */
      await new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'assets/localfiles.js'; s.onload = ok; s.onerror = bad; document.head.append(s); });
      await LocalFiles.setNote(u, 'timetable', T); const all = async () => Object.fromEntries((await LocalFiles.all(u)).filter(x => /^timetable/.test(x.name)).map(x => [x.name, x.ts]));
      const one = await all(), more = await LocalFiles.getNote(u, 'timetable-more');
      await LocalFiles.putAll(u, [{ name: 'timetable', note: T, ts: 5 }]); const two = await all();
      /* 1.42 saves the note alone, without the institution: it comes back at the next sign-in */
      const old = JSON.parse(JSON.stringify(T)); old.versions.forEach(v => { delete v.inst; delete v.amuta; }); delete old.versions[0].staff[0].clock;
      const raw = { id: 'note:' + u + ':timetable', uid: u, month: '', type: 'note', name: 'timetable', mime: 'application/json', size: 0, ts: 9, buf: new TextEncoder().encode(JSON.stringify(old)).buffer };
      await new Promise((ok, bad) => { const q = indexedDB.open('mosdit-files'); q.onerror = bad; q.onsuccess = () => { const t = q.result.transaction([...q.result.objectStoreNames], 'readwrite'); put.call(t.objectStore(q.result.objectStoreNames[0]), raw); t.oncomplete = () => { q.result.close(); ok(); }; }; });
      await LocalFiles.heal(u);
      return { no, one, two, more: Object.keys(more), back: (await LocalFiles.getNote(u, 'timetable')).versions.map(v => v.inst),
        clock: (await LocalFiles.getNote(u, 'timetable')).versions[0].staff[0].clock };
    } finally { IDBObjectStore.prototype.put = put; window.LocalFiles = mine; }
  }, NOTES.timetable);
  assert.ok(r.no > 0); assert.equal(r.one.timetable, r.one['timetable-more']); assert.deepEqual(r.two, { timetable: 5, 'timetable-more': 5 });
  assert.deepEqual(r.back, NOTES.timetable.versions.map(v => v.inst)); assert.equal(r.more.length, 2); assert.equal(r.clock[0].b, '16:00');
});

test('no errors, and no request to another site', () => S.clean());
