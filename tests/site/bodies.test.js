/* What each institution keeps in the browser is apart from the others (M-084). All the data is invented.
   The first notes are written as an older version of the site wrote them, without a body: they must stay whole, stay
   visible, and get a body only when the person assigns them. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const A = 'i:111111', B = 'i:222222', OWNER = 'a:580000008';
let S, C, p;
const version = (id, from, name) => ({ id, from, to: from.slice(0, 4) * 1 + 1 + '-06-30', hours: [8, 8, 8, 8, 8, 0], classes: [{ id: 'c' + id, name: 'ז1' }], acts: [],
  staff: [{ id: 's' + id, name, table: '-1', base: '', others: '', roles: [], bagrut: [] }], slots: { ['s' + id + '|4|1']: { t: 'front', c: 'c' + id, b: 'חשבון' } } });
const parentsOf = (id, name) => ({ id, name, year: 'תשפ״ז', kids: [{ id: 'k' + id, name: 'תלמיד ' + id, cls: 'ז1', parent: '' }], charges: [{ id: 'h' + id, name: 'טיול', type: 'אחר', ag: 10000, due: '2026-11-01', n: 1, cls: '' }], over: {}, pays: [] });
const OLD = {
  timetable: { v: 1, cur: 'one', versions: [version('one', '2026-09-01', 'עובד ישן')] },
  cash: { accounts: [{ id: 'acc1', name: 'ראשי', rows: [], manual: { bal: 1000, date: '2026-12-20' }, line: 0 }, { id: 'acc2', name: 'משני', rows: [], manual: { bal: 500, date: '2026-12-20' }, line: 0 }],
    plan: [{ id: 'pl1', dir: 'out', kind: 'salary', name: 'שכר', amount: 100, freq: 'm', day: 28, from: '', to: '', src: '' }],
    commits: [{ id: 'ct1', type: 'ins', name: 'ביטוח ישן', end: '2027-08-31', after: 'ask', before: 30, amount: 0, freq: '1', pay: '' }], end: 'cal', parents: false, rate: '100', supp: false, suppDay: '10' },
  parents: [parentsOf('p1', 'רשימה ישנה')],
  absence: { v: 1, rows: [{ id: 'r1', who: 'sone', from: '2026-12-24', to: '2026-12-24', type: 'sick' }], covers: {}, ext: [], off: [], offer: ['win'], ind: false, admin: false }
};
const note = (name, data) => p.evaluate(async ([n, d]) => { const u = await Backend.uid(); if (d) await LocalFiles.setNote(u, n, d); return LocalFiles.getNote(u, n); }, [name, data]);
const kept = name => p.waitForTimeout(450).then(() => note(name));
const choose = async v => { await p.selectOption('#ctxBody', v); await S.settle(p); };
/* with the options of the lists: Firefox leaves them out of innerText */
const main = async () => (await p.locator('#main').evaluate(e => e.innerText + ' ' + [...e.querySelectorAll('option')].map(o => o.textContent).join(' '))).replace(/\s+/g, ' ');
const free = async () => (await p.locator('[data-loose]').count()) ? p.locator('[data-loose] summary').first().innerText() : '';
const assign = async () => { await p.locator('[data-loose] summary').first().click(); await p.locator('[data-take]').first().click(); await S.settle(p); };

before(async () => {
  S = await H.open(); C = await S.context({ acceptDownloads: true });
  const own = { amuta: '580000008', amuta_name: 'עמותה לדוגמה' };
  p = await S.signIn(C, await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3,
    institutions: [{ code: '111111', name: 'מוסד ראשון', ...own }, { code: '222222', name: 'מוסד שני', ...own }] }));
  for (const [k, v] of Object.entries(OLD)) await note(k, v);
  await p.reload(); await p.waitForSelector('#main h1');
});
after(async () => { if (S) await S.stop(); });

test('old data: all of it shows as before, and nothing is written by looking at it', async () => {
  for (const [id, text] of [['timetable', 'ללא שיוך'], ['cash', 'ראשי'], ['parents', 'רשימה ישנה'], ['absence', 'עובד ישן']]) {
    await S.show(p, id); if (id === 'cash') await p.click('[data-ct=bank]');
    let seen = ''; for (let i = 0; i < 50 && !(seen = await main()).includes(text); i++) await p.waitForTimeout(100);   // the screen reads the browser's own storage first
    assert.ok(seen.includes(text), id); assert.equal(await free(), '', id);
  }
  for (const b of [A, B, OWNER, '-', '']) { await choose(b); for (const id of Object.keys(OLD)) await S.show(p, id); }
  for (const k of Object.keys(OLD)) assert.deepEqual(await kept(k), OLD[k], k);
});

test('bank accounts: assigned one by one, and each body has its own balance', async () => {
  await S.show(p, 'cash'); await p.click('[data-ct=bank]'); await choose(A); await p.click('[data-ct=bank]');
  assert.equal(await free(), '2 חשבונות בלי שיוך לא מוצגים כאן');
  await assign();
  let d = await kept('cash');
  assert.deepEqual(d.accounts.map(a => [a.id, a.inst, a.amuta]), [['acc1', '111111', '580000008'], ['acc2', undefined, undefined]]);
  assert.deepEqual(d.plan, OLD.cash.plan);
  await choose(B); await p.click('[data-ct=bank]');
  assert.ok(!(await main()).includes('1,000.00'), 'the account of the first body is not shown');
  await p.fill('#can', 'חדש'); await p.click('#ca button[type=submit]');
  d = await kept('cash'); assert.deepEqual(d.accounts.map(a => a.inst), ['111111', undefined, '222222'], 'nothing is lost, and a new account belongs to the chosen body');
  const sums = () => p.evaluate(async () => { const s = await MosditCash.summary('', true); return [s.all, s.P && s.P.bal]; });
  await choose(A); assert.deepEqual(await sums(), [false, 1000]);
  await choose(''); assert.deepEqual(await sums(), [true, 1500], 'all bodies together');
  await choose(OWNER); assert.deepEqual(await sums(), [false, 1000]);
  await choose('-'); assert.deepEqual(await sums(), [false, 500]);
  /* a deletion in one body leaves the others */
  await choose(B); await p.click('[data-ct=bank]'); await p.click('[data-w=all]'); await p.click('.ask button >> nth=0');
  assert.deepEqual((await kept('cash')).accounts.map(a => a.id), ['acc1', 'acc2']);
});

test('everything without a body is assigned in one action, after a question', async () => {
  const d = await note('cash'); await note('cash', { ...d, accounts: [1, 2, 3].map(i => ({ ...OLD.cash.accounts[0], id: 'b' + i, name: 'חשבון ' + i })) });
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'cash'); await choose(A); await p.click('[data-ct=bank]');
  assert.equal(await free(), '3 חשבונות בלי שיוך לא מוצגים כאן');
  const inst = async () => (await kept('cash')).accounts.map(a => a.inst);
  await p.click('[data-take=all]'); await p.locator('.ask button').last().click();
  assert.deepEqual(await inst(), [undefined, undefined, undefined], 'cancel changes nothing');
  await p.click('[data-take=all]'); await p.click('.ask button >> nth=0');
  assert.deepEqual(await inst(), ['111111', '111111', '111111']); assert.equal(await free(), '');
  await note('cash', d); await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'cash');
});

test('expected amounts: a new line belongs to the chosen body, and an edit keeps its body', async () => {
  await choose(A); await p.click('[data-ct=plan]'); assert.equal(await free(), 'שורה אחת בלי שיוך לא מוצגת כאן');
  await p.fill('#cam', '70'); await p.fill('#cd', '5'); await p.click('#cp button[type=submit]');
  await choose(''); await p.click('[data-ct=plan]');
  const row = p.locator('#main tr', { hasText: 'מוסד ראשון' }); await row.locator('[data-e]').click(); await p.fill('#cam', '80'); await p.click('#cp button[type=submit]');
  assert.deepEqual((await kept('cash')).plan.map(l => [l.amount, l.inst]), [[100, undefined], [80, '111111']]);
});

test('commitments: each body has its own, an edit and a deletion leave the others, and an accepted payment gets the same body', async () => {
  await choose(A); await p.click('[data-ct=com]'); assert.equal(await free(), 'התחייבות אחת בלי שיוך לא מוצגת כאן');
  await p.fill('#kn', 'שכירות'); await p.fill('#km', '900'); await p.fill('#kp', '2027-01-10'); await p.click('#kf button[type=submit]');
  const list = async () => (await kept('cash')).commits.map(c => [c.name, c.inst]);
  assert.deepEqual(await list(), [['ביטוח ישן', undefined], ['שכירות', '111111']]);
  await choose(B); await p.click('[data-ct=com]'); assert.ok(!(await main()).includes('שכירות 10') && await p.locator('[data-kr]').count() === 0, 'nothing of the other bodies');
  await choose(''); await p.click('[data-ct=com]'); assert.equal(await p.locator('[data-kr]').count(), 2);
  await p.locator('#main tr', { hasText: 'שכירות' }).locator('[data-ke]').click(); await p.fill('#kn', 'שכירות חדשה'); await p.click('#kf button[type=submit]');
  await p.click('[data-ct=plan]'); await p.click('[data-sc]'); await kept('cash');
  let d = await kept('cash'); assert.deepEqual(d.commits.map(c => [c.name, c.inst]), [['ביטוח ישן', undefined], ['שכירות חדשה', '111111']]);
  assert.deepEqual(d.plan.filter(l => l.src.startsWith('c:')).map(l => [l.amount, l.inst]), [[900, '111111']]);
  await choose(A); await p.click('[data-ct=com]'); await p.click('[data-kr]'); await p.click('.ask button >> nth=0'); assert.deepEqual(await list(), [['ביטוח ישן', undefined]]);
});

test('timetable: an institution without one starts empty, and is kept only when something was typed', async () => {
  await S.show(p, 'timetable'); await choose(B);
  assert.equal(await free(), 'גרסה אחת בלי שיוך לא מוצגת כאן');
  await p.click('[data-tt=staff]'); assert.ok((await main()).includes('עוד אין עובדים'));
  assert.deepEqual((await kept('timetable')).versions, OLD.timetable.versions);
  await p.fill('#sn', 'עובד של השני'); await p.click('#sa');
  let d = await kept('timetable'); assert.deepEqual(d.versions.map(v => [v.inst, v.staff[0].name]), [[undefined, 'עובד ישן'], ['222222', 'עובד של השני']]);
  await choose(A); await assign();
  d = await kept('timetable'); assert.deepEqual(d.versions.map(v => [v.inst, v.staff.length]), [['111111', 1], ['222222', 1]], 'the empty version was not kept');
  assert.ok(!(await main()).includes('עובד של השני'));
  /* deleting the timetable of one institution */
  await choose(B); await p.click('[data-tt=file]'); await p.click('#fx'); await p.click('.ask button >> nth=0');
  d = await kept('timetable'); assert.deepEqual(d.versions.map(v => v.inst), ['111111']);
});

test('absences follow the timetable of the chosen institution', async () => {
  const d = await note('timetable'); d.versions.push({ ...version('two', '2026-09-01', 'עובדת ב'), inst: '222222', amuta: '580000008' }); await note('timetable', d);
  await S.show(p, 'absence'); await choose(A); assert.ok((await main()).includes('חסר עובד אחד'));
  await choose(B); assert.ok((await main()).includes('לא נרשמו היעדרויות')); assert.ok(!(await main()).includes('עובד שהוסר'));
  await choose(''); assert.ok((await main()).includes('את מי להציג'));
  await p.click('[data-body="' + A + '"]'); await S.settle(p); assert.equal(await p.inputValue('#ctxBody'), A); assert.ok((await main()).includes('חסר עובד אחד'));
  /* deleting everything of one institution leaves the absences of the other */
  await choose(B); await p.click('[data-ab=set]'); await p.click('#oz'); await p.click('.ask button >> nth=0');
  assert.equal((await kept('absence')).rows.length, 1);
});

test('a new school year is prepared for every institution apart', async () => {
  const r = await p.evaluate(async () => { const T = MosditTimetable, D = T.clean(await LocalFiles.getNote(await Backend.uid(), 'timetable')), out = [];
    out.push(T.yearsOf(D, 2028).map(x => x.state)); T.nextYear(D, 2028); out.push(D.versions.map(v => [v.inst, v.from, !!v.draft])); T.activate(D, 2028, '2027-09-01'); out.push(D.versions.map(v => !!v.lock)); return out; });
  assert.deepEqual(r[0], ['can', 'can']);
  assert.deepEqual(r[1].sort(), [['111111', '2026-09-01', false], ['111111', '2027-09-01', true], ['222222', '2026-09-01', false], ['222222', '2027-09-01', true]]);
  assert.equal(r[2].filter(Boolean).length, 2);
});

test('lists of parents', async () => {
  await S.show(p, 'parents'); await choose(A); assert.equal(await free(), 'רשימה אחת בלי שיוך לא מוצגת כאן');
  await p.fill('#pi', 'מוסד ראשון'); await p.fill('#py', 'תשפ״ז'); await p.click('#pn button[type=submit]');
  assert.deepEqual((await kept('parents')).map(x => x.inst), [undefined, '111111']);
  await choose(B); await assign(); assert.deepEqual((await kept('parents')).map(x => x.inst), ['222222', '111111']);
  /* back to no body, with the button next to the item */
  await p.click('[data-own]'); await p.selectOption('.assign select', ''); await p.click('.assign button'); await S.settle(p);
  assert.deepEqual((await kept('parents'))[0], OLD.parents[0], 'as it was');
});

test('staff: encrypted, each institution sees its own, with its own employer', async () => {
  await choose(''); await S.show(p, 'people'); await p.fill('#g1', 'סיסמה-לדוגמה-1'); await p.fill('#g2', 'סיסמה-לדוגמה-1'); await p.click('#pg button[type=submit]');
  await p.fill('#pn', 'עובד כללי'); await p.click('#pa'); await p.click('[data-pt=file]'); await p.fill('[data-e=name]', 'מעסיק כללי');
  await choose(A); await p.click('[data-pt=file]'); assert.equal(await p.inputValue('[data-e=name]'), 'מעסיק כללי'); await p.fill('[data-e=name]', 'מעסיק ראשון');
  await p.click('[data-pt=card]'); assert.equal(await free(), 'עובד אחד בלי שיוך לא מוצג כאן');
  await p.click('#pi'); await S.settle(p); assert.deepEqual(await p.locator('#pw option').allInnerTexts(), ['עובד ישן']);
  await choose(B); await p.click('[data-pt=file]'); assert.equal(await p.inputValue('[data-e=name]'), 'מעסיק כללי');
  await choose(''); await p.click('[data-pt=card]'); assert.deepEqual(await p.locator('#pw option').allInnerTexts(), ['עובד כללי', 'עובד ישן']);
  await p.selectOption('#pw', { label: 'עובד ישן' }); await p.click('[data-pt=notice]'); assert.ok((await main()).includes('מעסיק ראשון'));
  await p.evaluate(() => MosditPeople.flush()); assert.equal(typeof await note('people'), 'string');
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'people'); await p.fill('#g1', 'סיסמה-לדוגמה-1'); await p.click('#pg button[type=submit]'); await p.waitForSelector('#pw');
  await choose(A); assert.deepEqual(await p.locator('#pw option').allInnerTexts(), ['עובד ישן']);
});

test('payments and pupils: the open list belongs to one body, and says so', async () => {
  await choose(A); await S.show(p, 'payments');
  await p.evaluate(() => MosditPayments.add([{ kind: 'supplier', name: 'ספק לדוגמה', amount: '10' }]));
  await choose(B); assert.ok((await main()).includes('הרשימה הפתוחה כאן שייכת למוסד ראשון'));
  await p.evaluate(() => MosditPayments.reset());
  const r = await p.evaluate(() => { const o = MosditPayments.load({ suppliers: [], pays: [], inst: '111111', amuta: '580000008' }), x = MosditPayments.load({ suppliers: [], pays: [], inst: '<b>' }), s = MosditStudents.load({ list: [], inst: '222222' }); return [o.inst, x.inst, s.inst]; });
  assert.deepEqual(r, ['111111', undefined, '222222']);
});

test('an old backup is restored whole, without a body', async () => {
  await choose('');
  for (const k of ['cash', 'parents', 'timetable']) await p.evaluate(async n => LocalFiles.delNote(await Backend.uid(), n), k);
  await p.reload(); await p.waitForSelector('#main h1');
  const file = await p.evaluate(async d => MosditPayments.seal({ v: 1, at: 1, owner: await Backend.uid(), left: 0, notes: Object.keys(d).filter(n => n !== 'absence').map(name => ({ name, ts: 1, data: d[name] })), files: [] }, 'סיסמה-לדוגמה-1', 'mosdit-backup'), OLD);
  await S.show(p, 'backup'); await p.setInputFiles('#rs-f', { name: 'old.mosdit', mimeType: 'text/plain', buffer: Buffer.from(file) }); await p.fill('#rs-p', 'סיסמה-לדוגמה-1'); await p.click('#rs button'); await p.click('#rs-go');
  await p.waitForFunction(() => location.hash === '#dashboard'); await p.waitForSelector('#main h1');
  for (const k of ['cash', 'parents', 'timetable']) assert.deepEqual(await kept(k), OLD[k], k);
  await S.show(p, 'cash'); await choose(A); await p.click('[data-ct=bank]'); assert.equal(await free(), '2 חשבונות בלי שיוך לא מוצגים כאן');
});

test('with one institution nothing is hidden and nothing asks', async () => {
  const c = await S.context(), was = p; p = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server), institutions: [{ code: '111111', name: 'מוסד יחיד', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] }));
  for (const [k, v] of Object.entries(OLD)) await note(k, v);
  await p.reload(); await p.waitForSelector('#main h1'); await choose(A);
  await S.show(p, 'cash'); await p.click('[data-ct=bank]'); assert.ok((await main()).includes('ראשי')); assert.equal(await free(), '');
  await S.show(p, 'absence'); assert.ok((await main()).includes('חסר עובד אחד'));
  assert.deepEqual(await kept('timetable'), OLD.timetable);
  await c.close(); p = was;
});

test('no errors, and no request to another site', () => S.clean());
