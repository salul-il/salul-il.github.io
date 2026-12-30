/* What is kept only in the browser, when the browser cannot read it, has no room left, or does not keep anything.
   A note that was not read is not an empty note: nothing may be written over it, and the screen has to say so. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), H = require('./harness.js');

let S, C, p, user;
before(async () => {
  S = await H.open(); user = await S.server.addUser({ modules: await H.modules(S.server) }); C = await S.context();
  /* bad_: reading a note fails, as when the disk does not answer. full_: there is no room for a write */
  await C.addInitScript(() => { const P = IDBObjectStore.prototype, get = P.get, put = P.put, note = k => String(k).startsWith('note:');
    P.get = function (k) { if (window.bad_ && note(k)) throw new DOMException('no answer', 'UnknownError'); return get.call(this, k); };
    P.put = function (o, k) { if (window.full_ && o && o.id) { this.transaction.abort(); throw new DOMException('no room', 'QuotaExceededError'); } return put.call(this, o, k); }; });
  p = await S.signIn(C, user);
});
after(async () => { if (S) await S.stop(); });

/* the screen, and the note that it keeps */
const SCREENS = { cash: 'cash', parents: 'parents', orgbudget: 'orgbudget', funds: 'fundtrack', monthly: 'monthly', scenarios: 'scenarios', banktrial: 'banktrial', timetable: 'timetable', absence: 'absence', audit: 'strength-audit' };
const EXTRA = { banktrial: { by: { '-': { own: { 'x|y': true }, sec: { z: 'income' } } } }, 'strength-audit': { cur: 'x1', list: [{ id: 'x1', name: 'בעלות לדוגמה', no: '', type: 'old', kind: 'amuta', docs: {} }] } };
/* the invented data of the sample institution, under this user. Without the body it belongs to, so that every screen shows it */
const DEMO = fs.readFileSync(path.join(process.env.SITE || path.join(__dirname, '../..'), 'assets/demo-data.js'), 'utf8');
const seed = async () => { await p.evaluate(DEMO); return p.evaluate(async x => { const u = await Backend.uid(), n = { ...MosditDemoData(new Date()).notes, ...x }; await LocalFiles.setNote(u, 'scope', { body: '', year: '' });
  for (const k of Object.keys(n)) if (!['scope', 'backup', 'steps', 'menu'].includes(k)) await LocalFiles.setNote(u, k, n[k]); }, EXTRA); };
const all = () => p.evaluate(async () => Object.fromEntries((await Promise.all((await LocalFiles.all(await Backend.uid())).filter(r => r.type === 'note' && !['scope', 'steps', 'backup'].includes(r.name)).map(async r => [r.name, await r.blob.text()]))).sort()));
const set = (k, v) => p.evaluate(([k, v]) => { window[k] = v; }, [k, v]), text = async () => (await p.locator('#main').innerText()).replace(/\s+/g, ' ');
const start = async () => { await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); await S.show(p, 'loan'); };
/* the part of the screen where the change is. The screen remembers it */
const TAB = { parents: '[data-qt=kids]', cash: '[data-ct=bank]', funds: '[data-ft=list]', timetable: '[data-tt=setup]' };
/* one ordinary change in each screen, the way a person does it */
const fill = (sel, v) => p.locator(sel).first().fill(v), press = sel => p.click(sel), n = () => 'חדש ' + ++edits; let edits = 0;
const EDIT = { cash: async () => { await press(TAB.cash); await fill('#can', n()); await press('#ca button[type=submit]'); },
  parents: async () => { await p.locator('#main form').evaluateAll(l => l.forEach(f => { const d = f.closest('details'); if (d) d.open = true; })); await add(); }, orgbudget: () => add(),
  funds: async () => { await press(TAB.funds); await fill('#lname', n()); await press('#ln button[type=submit]'); },
  monthly: () => p.locator('#main input[type=text]:visible, #main input:not([type]):visible').first().fill(n()),
  scenarios: async () => { if (await p.locator('#sa').count()) await press('#sa'); await fill('[data-s="base.students"]', String(100 + ++edits)); },
  timetable: async () => { await press(TAB.timetable); await fill('#cn', n()); await press('#ca'); } };
/* the form of a new list, or of a new budget */
const add = async () => { const f = p.locator('#main form:visible').first(); await f.locator('details').evaluateAll(l => l.forEach(d => { d.open = true; })); const l = await f.locator('input:visible').all(); for (const i of l) if (!/checkbox|radio|file/.test(await i.getAttribute('type') || '')) await i.fill(n()); await f.locator('button').first().click(); };
const edit = async id => { if (EDIT[id]) await EDIT[id](); await p.waitForTimeout(450); };

test('a note that was not read once: the screen says so, nothing is written over it, and the next visit shows it', async () => {
  await seed(); const was = await all(), silent = [], lost = [], hidden = [], stuck = [];
  for (const [id, note] of Object.entries(SCREENS)) assert.ok(was[note], note);
  for (const [id, note] of Object.entries(SCREENS)) {
    await start(); await S.show(p, id); if (TAB[id]) { await p.click(TAB[id]); await S.show(p, 'loan'); await S.show(p, id); } const good = await text();
    /* only the parts that kept their own copy forget it: as if this is the first screen after the sign-in */
    await p.reload(); await p.evaluate(() => { window.bad_ = true; }); await p.waitForSelector('#main h1'); await S.loaded(p); await S.show(p, id);
    if (!/לא נקרא הפעם|אי אפשר היה לקרוא/.test(await text())) silent.push(id);
    await edit(id); await set('bad_', false); await S.show(p, 'loan'); await S.show(p, id); await p.waitForTimeout(400);
    if ((await all())[note] !== was[note]) lost.push(id);
    if (await text() !== good) hidden.push(id);
    /* and then an ordinary change is saved again, next to what was there */
    if (EDIT[id]) { await edit(id); const now = (await all())[note]; if (now === was[note] || now.length < was[note].length * .8) stuck.push(id); await start(); await seed(); }
  }
  /* the preparation for an audit stays empty, and says that nothing is kept, until the page is refreshed */
  assert.deepEqual({ lost, silent, hidden, stuck }, { lost: [], silent: [], hidden: ['audit'], stuck: [] });
});

test('every note, also of a screen that is not known here: no write until it is read', async () => {
  await start(); const r = await p.evaluate(async () => { const u = await Backend.uid(), L = LocalFiles, no = q => q.then(() => false, () => true), out = [];
    await L.setNote(u, 'some-note', { a: 1 }); window.bad_ = true; out.push(await no(L.getNote(u, 'some-note')), await no(L.setNote(u, 'some-note', { a: 2 })), L.unread(u, 'some-note'));
    window.bad_ = false; out.push(await no(L.setNote(u, 'some-note', { a: 2 })), (await L.getNote(u, 'some-note')).a === 1, !L.unread(u, 'some-note'), !await no(L.setNote(u, 'some-note', { a: 3 })), (await L.getNote(u, 'some-note')).a === 3);
    /* a restore from a backup, or a deletion, does not need what was there */
    window.bad_ = true; await no(L.getNote(u, 'some-note')); window.bad_ = false; await L.putAll(u, [{ name: 'some-note', note: { a: 4 }, ts: 1 }]); out.push(!L.unread(u, 'some-note'), (await L.getNote(u, 'some-note')).a === 4);
    window.bad_ = true; await no(L.getNote(u, 'some-note')); window.bad_ = false; await L.delNote(u, 'some-note'); out.push(!L.unread(u, 'some-note'), await L.getNote(u, 'some-note') === null); return out; });
  assert.deepEqual(r, r.map(() => true));
});

test('no room left: what was kept stays whole, the screen says that the change was not saved, and the next save brings it', async () => {
  await seed(); const was = await all(), silent = [], broken = [], late = [];
  for (const [id, note] of Object.entries(SCREENS)) { if (!EDIT[id]) continue;
    await start(); await S.show(p, id); await p.evaluate(() => { window.said_ = ''; new MutationObserver(() => { for (const e of document.querySelectorAll('[role=status],.toast,#toast')) if (/השמירה בדפדפן נכשלה/.test(e.textContent)) window.said_ = e.textContent; }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
    await set('full_', true); await edit(id); if (!await p.evaluate(() => window.said_)) silent.push(id);
    if ((await all())[note] !== was[note]) broken.push(id);
    await set('full_', false); await edit(id); if ((await all())[note] === was[note]) late.push(id);
    await seed(); }
  assert.deepEqual({ silent, broken, late }, { silent: [], broken: [], late: [] });
});

test('a browser that keeps nothing: every screen that needs it opens and says so', async () => {
  const c = await S.context(); await c.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { value: undefined }); }); const q = await S.signIn(c, user), silent = [];
  for (const id of ['cash', 'parents', 'orgbudget', 'funds', 'monthly', 'scenarios', 'banktrial', 'timetable']) { await S.show(q, id); if (!/לא מאפשר/.test(await q.locator('#main').innerText())) silent.push(id); }
  assert.deepEqual(silent, []); await c.close(); S.clean();
});

test('another part of the site read the note meanwhile: the screen that did not still reads it before it saves', async () => {
  await seed(); const was = await all(), lost = [];
  for (const id of Object.keys(EDIT)) { const note = SCREENS[id]; await start(); await set('bad_', true); await S.show(p, id); await set('bad_', false);
    /* the start screen, the backup and a second tab read the same notes */
    await p.evaluate(async n => LocalFiles.getNote(await Backend.uid(), n), note); await S.show(p, 'dashboard'); await S.show(p, id); await edit(id);
    const now = (await all())[note]; if (now === was[note] || now.length < was[note].length * .8) lost.push(id); await start(); await seed(); }
  assert.deepEqual(lost, []);
});

test('two parts of the site read the same note together: the later answer does not take away what the screen works on', async () => {
  await seed(); const lost = [];
  for (const [id, mod] of [['parents', 'MosditParents'], ['orgbudget', 'OrgBudget']]) { const was = await all(); await start();
    await p.evaluate(async ([mod, note]) => { const u = await Backend.uid(), get = LocalFiles.getNote; let first = true;
      LocalFiles.getNote = async function (a, n) { const slow = n === note && first; if (slow) first = false; const d = await get.call(this, a, n); if (slow) await new Promise(go => { window.late_ = go; }); return d; };
      window.other_ = window[mod].data(u); }, [mod, SCREENS[id]]);
    await S.show(p, id); await p.evaluate(async () => { window.late_(); await window.other_; }); await edit(id);
    if ((await all())[SCREENS[id]] === was[SCREENS[id]]) lost.push(id); }
  assert.deepEqual(lost, []);
});
