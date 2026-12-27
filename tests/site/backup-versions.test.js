/* A backup between the real version 1.42 and this one, both ways, each time in another browser; going back to 1.42, working there
   and coming forward; and the deletion afterwards. 1.42 is taken from the history of the repository (or from OLD_SITE, a folder with
   the site). A copy of the repository without its history skips these tests, and then only backup.test.js checks an old backup. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), H = require('./harness.js');
const { execFileSync } = require('child_process');
const SITE = path.resolve(process.env.SITE || path.join(__dirname, '../..')), REPO = path.join(__dirname, '../..'), OLD_COMMIT = '69a146a05c1e3f71489e7804de5065bf9bcb7a05', PASS = 'password-for-tests', STAFF = 'password-of-staff';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mosdit-versions-'));
const OLD = process.env.OLD_SITE ? path.resolve(process.env.OLD_SITE) : (() => {
  try { const tar = path.join(temp, 'old.tar'), to = path.join(temp, 'old'); execFileSync('git', ['-C', REPO, 'archive', '-o', tar, OLD_COMMIT], { stdio: 'ignore' }); fs.mkdirSync(to); execFileSync('tar', ['-xf', tar, '-C', to]); return to; } catch { return null; }
})(), skip = OLD ? false : 'version 1.42 is not in this copy of the repository';
const INST = [{ code: '900001', name: 'בית ספר לדוגמה', amuta: '589999993', amuta_name: 'עמותה לדוגמה' }], BODY = { inst: '900001', amuta: '589999993' };
const SCREENS = ['timetable', 'absence', 'people', 'cash', 'parents', 'orgbudget', 'scenarios', 'monthly', 'vacation', 'audit', 'budget', 'docs'], NEW = [...SCREENS, 'funds', 'menu'];
let S, user, other;
before(async () => { if (skip) return; S = await H.open(); const p = { modules: (await H.modules(S.server)).filter(m => !['expenses', 'upkeep'].includes(m)), max_institutions: 3, institutions: INST }; user = await S.server.addUser(p); other = await S.server.addUser(p); });
after(async () => { if (S) await S.stop(); fs.rmSync(temp, { recursive: true, force: true }); });

/* ---------- helpers ---------- */
/* the real clock: a note that 1.42 saved is known by its time */
const enter = async (root, who = user) => { S.files.root = root; const c = await S.context({ realClock: true, ...(H.BROWSER === 'webkit' ? { profile: fs.mkdtempSync(path.join(temp, 'p-')) } : {}) }); return S.signIn(c, who); };
/* gives the page to go on with. After a refresh Safari takes files from its memory, and as both versions have the same addresses here
   it would mix them, so there it is another tab */
const move = async (p, root) => {
  S.files.root = root; if (H.BROWSER === 'webkit') { const c = p.context(); await p.close(); p = await c.newPage(); await p.goto(S.HOME); } else await p.reload();
  await p.waitForSelector('#main h1'); await S.settle(p); if (root === SITE) await S.loaded(p); return p;
};
/* what 1.42 knows, as an institution that worked in it; and with later: what was added since, in every note that has something new */
const fill = async (p, later) => { await p.evaluate(fs.readFileSync(path.join(SITE, 'assets/demo-data.js'), 'utf8')); return p.evaluate(async ([later, BODY, STAFF]) => {
  const L = window.LocalFiles, u = await window.Backend.uid(), n = window.MosditDemoData(new Date()).notes, t = n.timetable;
  const card = { id: 'card1', name: 'עובד לדוגמה' }, people = { v: 1, emp: {}, staff: [card] };
  if (later) {
    t.versions.forEach(v => { Object.assign(v, BODY, { pub: true }); v.staff.forEach((s, i) => { s.card = 'card' + i; }); });
    n.absence.nos = { [t.versions[0].staff[0].id]: '1001' }; n.monthly = { to: 'לדוגמה', hide: {}, text: {}, close: { marks: { i900001: { '2026-11': { inv: '2026-12-02' } } }, off: {}, own: [{ id: 'o1', name: 'שורה שלי' }] } };
    n.parents.forEach(s => Object.assign(s, BODY)); n.cash.accounts.forEach(a => Object.assign(a, BODY)); Object.assign(card, BODY); people.emps = { 'i:900001': { name: 'מעסיק לדוגמה' } }; people.no = [];
  } else for (const k of ['fundtrack', 'menu', 'payers', 'ministryuse']) delete n[k];
  for (const k in n) await L.setNote(u, k, n[k]);
  const seal = d => window.MosditPayments.seal(d, STAFF, 'mosdit-people');
  await L.setNote(u, 'people', await seal(people), later ? await seal({ v: 1, emps: people.emps, no: [], of: { card1: BODY } }) : undefined);
  await L.add(u, { month: '2026-09', type: 'sacal', name: 'קובץ לדוגמה.csv' }, new Blob(['דוגמה,1'])); await L.add(u, { month: '', type: 'doc:900001:x', name: 'אישור לדוגמה.txt' }, new Blob(['אישור']));
}, [later, BODY, STAFF]); };
/* the notes and files of the user. The settings of the display and the reminder are left out, and so are the second notes */
const dump = (p, who) => p.evaluate(async who => { const out = {};
  for (const f of await window.LocalFiles.all(who || await window.Backend.uid())) if (!/^(scope|backup|steps|timetable-more|absence-more|monthly-more)$/.test(f.name)) out[f.type + '/' + f.name] = await f.blob.text(); return out; }, who);
const download = async p => { await S.show(p, 'backup'); await p.fill('#bk-1', PASS); await p.fill('#bk-2', PASS);
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#bk button[type=submit]')]), to = path.join(temp, Date.now() + '.mosdit'); await d.saveAs(to); return fs.readFileSync(to); };
const openFile = async (p, buffer) => { await S.show(p, 'backup'); await p.setInputFiles('#rs-f', { name: 'b.mosdit', mimeType: 'application/octet-stream', buffer }); await p.fill('#rs-p', PASS); await p.click('#rs button[type=submit]'); await p.waitForSelector('#rs-l h3'); };
const restored = async p => { await p.waitForFunction(() => location.hash === '#dashboard' && document.querySelector('#main h1')); await S.settle(p); };
const staffIn = p => p.evaluate(async w => window.MosditPayments.unseal(await window.LocalFiles.getNote(await window.Backend.uid(), 'people'), w, 'mosdit-people'), STAFF);
const openStaff = async p => { await S.show(p, 'people'); await p.fill('#g1', STAFF); await p.click('#pg button[type=submit]'); await p.waitForSelector('#pt0:not([hidden])'); await p.evaluate(() => window.MosditPeople.flush()); };

/* ---------- a backup from one version in the other ---------- */
test('made by 1.42, opened here in another browser: everything comes back, and every screen opens on it', { skip }, async () => {
  const a = await enter(OLD); assert.equal(await a.evaluate(() => window.MOSDIT_VERSIONS[0].v), '1.42'); await fill(a); const was = await dump(a), file = await download(a); await a.context().close();
  const b = await enter(SITE); await openFile(b, file); assert.equal(await b.getByText('לא מוכר למערכת').count(), 0); await b.click('#rs-go'); await restored(b);
  assert.deepEqual(await dump(b), was); for (const id of NEW) await S.show(b, id); assert.deepEqual(await dump(b), was, 'opening a screen changes nothing');
  await openStaff(b); assert.equal((await staffIn(b)).staff[0].name, 'עובד לדוגמה'); await b.context().close(); S.clean();
});

test('made here, opened by 1.42 in another browser: what 1.42 knows opens there, and all the rest is back after coming forward', { skip }, async () => {
  const a = await enter(SITE); await fill(a, true); const was = await dump(a), file = await download(a); await a.context().close();
  let b = await enter(OLD); await openFile(b, file); assert.equal(await b.getByText('לא מוכר למערכת').count(), 1, 'the second note of the staff, and 1.42 says so'); await b.click('#rs-go'); await restored(b);
  const { 'note/people-more': _, ...rest } = was; assert.deepEqual(await dump(b), rest); for (const id of SCREENS) await S.show(b, id);
  b = await move(b, SITE); assert.deepEqual(await dump(b), rest); for (const id of NEW) await S.show(b, id);
  await openStaff(b); const d = await staffIn(b); assert.equal(d.emps['i:900001'].name, 'מעסיק לדוגמה'); assert.equal(d.staff[0].inst, '900001'); await b.context().close(); S.clean();
});

test('an old backup over newer data: nothing is replaced without a tick and a second question, and then only what was ticked', { skip }, async () => {
  const a = await enter(OLD); await fill(a); const file = await download(a), old = await dump(a); await a.context().close();
  const b = await enter(SITE); await fill(b, true); const was = await dump(b); await openFile(b, file);
  assert.equal(await b.locator('#rs-l li', { hasText: 'להחליף' }).locator('input:checked').count(), 0); assert.ok(await b.locator('#rs-l li', { hasText: 'להחליף' }).count() >= 4);
  /* the files of the other browser are only added */
  if (await b.locator('#rs-l input:checked').count()) { await b.click('#rs-go'); await restored(b); } const after = await dump(b); for (const k in was) assert.equal(after[k], was[k], k);
  await openFile(b, file); await b.locator('#rs-l li', { hasText: 'מערכת שעות' }).locator('input').check(); await b.click('#rs-go');
  const d = b.locator('dialog[open]'); await d.waitFor(); assert.match(await d.innerText(), /מערכת שעות/); await d.locator('button', { hasText: 'ביטול' }).click(); await d.waitFor({ state: 'detached' }); assert.deepEqual(await dump(b), after, 'cancelled');
  await b.click('#rs-go'); await b.locator('dialog[open] .danger').click({ delay: 50 }); await b.waitForSelector('dialog[open]', { state: 'detached' }); await restored(b);
  assert.deepEqual(await dump(b), { ...after, 'note/timetable': old['note/timetable'] }, 'and nothing of the newer one is mixed into it'); await b.context().close(); S.clean();
});

/* ---------- back to 1.42, work there, and forward ---------- */
test('what was added since 1.42 comes back after 1.42 saved the same notes without it', { skip }, async () => {
  let p = await enter(SITE); await fill(p, true); const was = await dump(p); p = await move(p, OLD);
  /* each screen of 1.42 saves its note as it knows it */
  await S.show(p, 'timetable'); await p.click('[data-tt=staff]'); await p.fill('#sn', 'נוסף ב-1.42'); await p.click('#sa');
  await S.show(p, 'monthly'); await p.locator('#main input[type=text]:visible, #main input:not([type]):visible').first().fill('שונה ב-1.42');
  await S.show(p, 'absence'); await p.evaluate(async () => { const u = await window.Backend.uid(), L = window.LocalFiles; await L.setNote(u, 'absence', window.MosditAbsence.clean(await L.getNote(u, 'absence'))); });
  await p.waitForTimeout(1200); const mid = await dump(p); assert.ok(!/"close"/.test(mid['note/monthly']) && !/"pub"/.test(mid['note/timetable']) && !/"nos"/.test(mid['note/absence']), 'otherwise this checks nothing');
  p = await move(p, SITE); const got = await dump(p), n = (x, k) => JSON.parse(x['note/' + k]);
  assert.deepEqual(n(got, 'monthly').close, n(was, 'monthly').close); assert.match(got['note/monthly'], /שונה ב-1\.42/); assert.deepEqual(n(got, 'absence').nos, n(was, 'absence').nos);
  const v = n(got, 'timetable').versions[0]; assert.deepEqual([v.pub, v.inst, v.staff[0].card], [true, '900001', 'card0']); assert.ok(n(got, 'timetable').versions.some(x => x.staff.some(s => s.name === 'נוסף ב-1.42')));
  for (const k of ['cash', 'parents', 'orgbudget', 'scenarios', 'fundtrack', 'ministryuse']) assert.equal(got['note/' + k], was['note/' + k], k); await p.context().close(); S.clean();
});

/* ---------- deletion ---------- */
test('after a restore, going back and forward, the deletion leaves no row of the user', { skip }, async () => {
  let p = await enter(SITE); await fill(p, true); p = await move(p, OLD); p = await move(p, SITE); await p.evaluate(async o => window.LocalFiles.setNote(o, 'cash', { accounts: [] }), other.id);
  await S.show(p, 'delete-data'); await p.click('#wipe'); await p.locator('dialog[open] .danger').click({ delay: 50 }); await p.waitForFunction(() => /כל הנתונים נמחקו/.test(document.querySelector('#toast').textContent)); await restored(p); await p.waitForTimeout(1200);
  assert.deepEqual(await p.evaluate(async () => (await window.LocalFiles.all(await window.Backend.uid())).filter(r => r.name !== 'scope').map(r => r.name)), []); assert.deepEqual(await dump(p, other.id), { 'note/cash': '{"accounts":[]}' }); await p.context().close(); S.clean();
});

/* the list of staff is encrypted before it is written, and on a slow phone that takes longer than the way to the deletion */
test('a change in the staff that is still being encrypted does not come back after the deletion', { skip }, async () => {
  const p = await enter(SITE); await fill(p, true); await openStaff(p);
  await p.evaluate(() => { const real = SubtleCrypto.prototype.deriveKey; SubtleCrypto.prototype.deriveKey = async function (...a) { await new Promise(r => setTimeout(r, 4000)); return real.apply(this, a); }; });
  await p.fill('#pn', 'עובד נוסף'); await p.click('#pa'); await S.show(p, 'delete-data'); await p.click('#wipe'); await p.locator('dialog[open] .danger').click({ delay: 50 });
  await p.waitForFunction(() => /כל הנתונים נמחקו/.test(document.querySelector('#toast').textContent)); await restored(p); await p.waitForTimeout(8500);
  assert.deepEqual(await p.evaluate(async () => (await window.LocalFiles.all(await window.Backend.uid())).filter(r => r.name !== 'scope').map(r => r.name)), []); await p.context().close(); S.clean();
});
