/* The backup of the browser against everything that is kept in it: every note is in the backup, comes back from it and is
   deleted with the user's data; a backup of version 1.42 opens; a restore that is cut off, a full browser and a damaged file
   change nothing. The first test reads the code of the site, and fails when a new note is not in the list of backup.js. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), H = require('./harness.js');
const SITE = path.resolve(process.env.SITE || path.join(__dirname, '../..')), OLD = path.join(__dirname, 'fixtures/backup-1.42.mosdit'), PASS = 'password-for-tests';
const INST = [{ code: '900001', name: 'בית ספר לדוגמה', amuta: '589999993', amuta_name: 'עמותה לדוגמה' }, { code: '900002', name: 'תיכון לדוגמה', amuta: '589999993', amuta_name: 'עמותה לדוגמה' }];
let S, user, other;
before(async () => {
  S = await H.open(); const p = { modules: (await H.modules(S.server)).filter(m => !['expenses', 'upkeep'].includes(m)), max_institutions: 3, institutions: INST };
  user = await S.server.addUser(p); other = await S.server.addUser(p);
  const c = await S.context(), q = await S.signIn(c, user), to = temp('full.mosdit'); await fill(q); full = await dump(q);
  sealed = await download(q, to); fs.unlinkSync(to); await c.close();
});
after(async () => { if (S) await S.stop(); });

/* ---------- helpers ---------- */
/* Fills the browser with every kind of note and file: the invented data of the sample institution, and here the notes it does not
   have. A new note gets its example in demo-data.js, or here */
const fill = p => p.evaluate(async () => {
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'assets/demo-data.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
  const L = window.LocalFiles, u = await window.Backend.uid(), file = (type, name, text, month = '') => L.add(u, { month, type, name }, new Blob([text], { type: 'text/plain' }));
  await file('sacal', 'קובץ לדוגמה.csv', 'דוגמה,1', '2026-09'); await file('doc:900001:x', 'אישור לדוגמה.txt', 'אישור');
  const audit = await file('audit:case01:tb', 'מאזן לדוגמה.txt', 'מאזן');
  const all = { ...window.MosditDemoData(new Date()).notes, people: await window.MosditPayments.seal({ v: 1, emp: {}, staff: [] }, 'another-password', 'mosdit-people'),
    'people-more': await window.MosditPayments.seal({ v: 1, emps: {}, no: [], of: {} }, 'another-password', 'mosdit-people'),
    'strength-audit': { cur: 'case01', list: [{ id: 'case01', type: Object.keys(window.MOSDIT_AUDIT.TYPES)[0], kind: Object.keys(window.MOSDIT_AUDIT.KINDS)[0], docs: { tb: { files: [{ key: 'k1', name: 'מאזן לדוגמה.txt', lf: audit, issues: [], years: [] }] } } }] },
    procedure: { by: { 'i:900001|info:x|2027': { map: '2026-12-20', table: '-' } } }, 'strength-accounts': { org: { 'א|1|ב': 'x' }, any: {}, tag: {}, cats: [] }, 'vacation-plan': { rate: '100', types: [{ name: 'חופשה לדוגמה' }], vacs: [{ hours: [{}] }] }, menu: { hide: ['loan'], order: {} }, payers: { s1: [['משלם לדוגמה', ['k1']]] } };
  for (const [k, v] of Object.entries(all)) await L.setNote(u, k, v);
});
/* everything in the browser of the signed-in user, or of the id: name and content, without the notes that are not backed up */
const dump = async (p, id) => (await S.loaded(p), p.evaluate(async id => { const o = {}, hide = window.MosditBackup.SKIP;
  for (const r of await window.LocalFiles.all(id || await window.Backend.uid())) if (r.type !== 'note' || !hide.includes(r.name)) o[r.type + '/' + r.name] = await r.blob.text(); return o; }, id));
const download = async (p, to) => {
  await S.show(p, 'backup'); await p.fill('#bk-1', PASS); await p.fill('#bk-2', PASS);
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#bk button[type=submit]')]); await d.saveAs(to); return fs.readFileSync(to, 'utf8');
};
const file = body => ({ name: 'x.mosdit', mimeType: 'application/octet-stream', buffer: Buffer.from(body) });
/* opens a backup on the screen, and waits for the list or for the message */
const openFile = async (p, body, pass = PASS) => {
  await S.show(p, 'backup'); await p.setInputFiles('#rs-f', file(body)); await p.fill('#rs-p', pass); await p.click('#rs button[type=submit]');
  await p.waitForFunction(() => document.querySelector('#rs-l h3') || !/^(|פותח…)$/.test(document.querySelector('#rs-m').textContent));
};
const restored = async p => { await p.waitForFunction(() => location.hash === '#dashboard' && document.querySelector('#main h1')); await S.settle(p); };
const temp = name => path.join(require('os').tmpdir(), `mosdit-${process.pid}-${name}`);
/* the screens that read the notes: each one opens on them without an error */
const SCREENS = ['timetable', 'absence', 'people', 'cash', 'banktrial', 'parents', 'orgbudget', 'scenarios', 'monthly', 'funds', 'vacation', 'audit', 'menu', 'budget', 'docs'];
let sealed = '', full = null;                             // a backup of everything, and what was in the browser then

/* ---------- the code ---------- */
/* the names of the notes in a file of the site: getNote(user, 'name') or a constant of the same file */
function notesIn(code) {
  const out = []; code = code.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of code.matchAll(/\b(?:get|set|del)Note\(/g)) {
    let i = m.index + m[0].length, depth = 0, from = i, args = [];
    for (; i < code.length; i++) { const ch = code[i]; if ('([{'.includes(ch)) depth++; else if (')]}'.includes(ch)) { if (!depth) break; depth--; } else if (ch === ',' && !depth) { args.push(code.slice(from, i)); from = i + 1; } }
    args.push(code.slice(from, i)); const a = (args[1] || '').trim(), lit = /^'([^']+)'$/.exec(a), c = !lit && /^[\w$]+$/.test(a) && new RegExp('(?:const|let|,)\\s*' + a.replace('$', '\\$') + "='([^']+)'").exec(code);
    out.push(lit ? lit[1] : c ? c[1] : '?' + a);
  }
  return out;
}
test('every note that the site keeps in the browser is in the list of the backup', async () => {
  const c = await S.context(), p = await S.signIn(c, user), { NAMES, SKIP } = await p.evaluate(() => ({ NAMES: window.MosditBackup.NAMES, SKIP: window.MosditBackup.SKIP })); await c.close();
  const found = new Set(), odd = [];
  for (const f of fs.readdirSync(path.join(SITE, 'assets')).filter(f => f.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(SITE, 'assets', f), 'utf8');
    /* a helper that gets the name from its caller cannot be checked, so the name is written where the note is read */
    if (!['localfiles.js', 'demo.js'].includes(f)) for (const n of notesIn(code)) n[0] === '?' ? odd.push(`${f}: ${n.slice(1)}`) : found.add(n);
    /* and nothing is kept outside LocalFiles, where the backup and the deletion would miss it. Those that do: the time of the last action, the code of the device, what was typed and not saved, which belongs to one tab (drafts.js), and the random ids of saves that were not answered (backend.js) */
    if (!['localfiles.js', 'auth.js', 'signins.js', 'drafts.js', 'backend.js'].includes(f) && /\b(localStorage|sessionStorage|indexedDB)\s*[.[]|\bcaches\s*\./.test(code.replace(/\/\*[\s\S]*?\*\/|\/\/ .*$/gm, ''))) odd.push(f + ': keeps data without LocalFiles');
  }
  assert.deepEqual(odd, []);
  assert.deepEqual([...found].filter(n => !NAMES.includes(n) && !SKIP.includes(n)), [], 'a new note: add a line to NOTES in assets/backup.js (or to SKIP, when it is not data)');
  assert.deepEqual([...NAMES, ...SKIP].filter(n => !found.has(n) && !['timetable-more', 'absence-more', 'monthly-more'].includes(n)), [], 'listed, but no screen keeps it any more');
});

/* ---------- a round trip ---------- */
test('everything goes into the backup and comes back in another browser, and every screen opens on it', async () => {
  const c2 = await S.context(), p2 = await S.signIn(c2, user), names = await p2.evaluate(() => window.MosditBackup.NAMES);
  assert.deepEqual(names.filter(n => !(`note/${n}` in full)), [], 'no example for this note: add it to demo-data.js or to fill()');
  assert.ok(!/דוגמה|timetable/.test(sealed), 'nothing readable in the file'); await openFile(p2, sealed);
  assert.equal(await p2.locator('#rs-l li').count(), names.length + 2); assert.equal(await p2.locator('#rs-l').getByText('נתונים נוספים').count(), 0);
  await p2.click('#rs-go'); await restored(p2); assert.deepEqual(await dump(p2), full);
  for (const id of SCREENS) await S.show(p2, id);
  assert.deepEqual(await dump(p2), full, 'opening a screen changes nothing'); await c2.close(); S.clean();
});

test('a backup of version 1.42 is restored whole, and the screens open on it', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await openFile(p, fs.readFileSync(OLD, 'utf8'));
  assert.equal(await p.locator('#rs-l').getByText('לא מוכר למערכת').count(), 0);
  await p.click('#rs-go'); await restored(p); const got = await dump(p);
  assert.deepEqual(Object.keys(got).sort(), ['note/absence', 'note/cash', 'note/monthly', 'note/orgbudget', 'note/parents', 'note/scenarios', 'note/timetable', 'note/vacation-plan', 'sacal/קובץ לדוגמה.csv']);
  const n = k => JSON.parse(got['note/' + k]); assert.equal(n('timetable').versions[0].staff.length, 7); assert.equal(n('parents')[0].kids.length, 36); assert.equal(got['sacal/קובץ לדוגמה.csv'], 'דוגמה,1');
  for (const id of SCREENS) await S.show(p, id);
  assert.deepEqual(await dump(p), got, 'opening a screen changes nothing'); await c.close(); S.clean();
});

/* ---------- when something goes wrong ---------- */
/* a browser with no room left: the writing starts, and the browser stops it after two rows, as it does when the disk is full */
const noRoom = (p, on) => p.evaluate(on => { const P = IDBObjectStore.prototype; P.put_ = P.put_ || P.put; let n = 0;
  P.put = on ? function (x) { const r = this.put_(x), t = this.transaction; if (++n > on.after) t.abort(); return r; } : P.put_; }, on);
test('a full browser: a restore changes nothing and says so, a screen says that it did not save, and later all is well', async () => {
  const c = await S.context(), p = await S.signIn(c, user);
  await p.evaluate(async () => window.LocalFiles.setNote(await window.Backend.uid(), 'monthly', { to: 'לפני' })); const was = await dump(p);
  await openFile(p, sealed); await noRoom(p, { after: 2 }); await p.click('#rs-go');
  await p.waitForFunction(() => /ייתכן שאין מספיק מקום/.test(document.querySelector('#toast').textContent)); assert.deepEqual(await dump(p), was);
  assert.ok(await p.locator('#rs-go').isEnabled(), 'can be tried again');
  await S.show(p, 'monthly'); await noRoom(p, { after: 0 }); await p.locator('#main input[type=text]:visible, #main input:not([type]):visible, #main textarea:visible').first().fill('אחרי');
  await p.waitForFunction(() => /השמירה בדפדפן נכשלה/.test(document.querySelector('#toast').textContent));
  await noRoom(p, null); await openFile(p, sealed); await p.click('#rs-go'); await restored(p);
  assert.equal((await dump(p))['note/monthly'], was['note/monthly'], 'what differs is not replaced without a tick'); assert.equal((await dump(p))['note/parents'], full['note/parents']); await c.close(); S.clean();
});

test('a restore that is cut off leaves all or nothing', async () => {
  const c = await S.context(); let p = await S.signIn(c, user), all = 0, none = 0;
  for (const wait of [0, 0, 1, 3, 8, 20, 60]) {
    await openFile(p, sealed); await p.evaluate(ms => { document.querySelector('#rs-go').click(); return new Promise(r => setTimeout(r, ms)); }, wait).catch(() => {});
    await p.close(); p = await c.newPage(); await p.goto(S.HOME); await p.waitForSelector('#main h1'); await S.loaded(p);
    const n = Object.keys(await dump(p)).length; assert.ok(n === 0 || n === Object.keys(full).length, `after ${wait} ms: ${n}`); n ? all++ : none++;
    await p.evaluate(async () => window.LocalFiles.delAll(await window.Backend.uid()));
  }
  assert.equal(all + none, 7); await c.close(); S.clean();
});

test('a damaged file, a wrong password and a file of something else change nothing', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await fill(p); const was = await dump(p);
  const bad = async (body, says, pass) => { await openFile(p, body, pass); assert.match(await p.locator('#rs-m').innerText(), says); assert.equal(await p.locator('#rs-l').innerText(), ''); };
  const swap = i => sealed.slice(0, i) + (sealed[i] === 'A' ? 'B' : 'A') + sealed.slice(i + 1);
  for (const cut of [0, 1, 50, sealed.length >> 1, sealed.length - 1]) await bad(sealed.slice(0, cut), /לא קובץ גיבוי/);
  /* one letter in the middle, near the end, and a part that is missing from a file that still looks whole */
  for (const b of [swap(sealed.length >> 1), swap(sealed.length - 60), sealed.slice(0, 2000) + sealed.slice(4000)]) await bad(b, /שגויה או שהקובץ פגום/);
  await bad(sealed, /שגויה או שהקובץ פגום/, 'wrong-password'); await bad('null', /לא קובץ גיבוי/); await bad('שם,סכום\nדוגמה,1', /לא קובץ גיבוי/);
  await bad(JSON.parse(was['note/people']) && JSON.parse(was['note/people']), /של מסך אחד/);
  assert.deepEqual(await dump(p), was); await c.close(); S.clean();
});

test('a note from a newer version is kept, and a note of the wrong shape is left out and said', async () => {
  const c = await S.context(), p = await S.signIn(c, user);
  const body = await p.evaluate(async pass => window.MosditPayments.seal({ v: 1, at: Date.now(), owner: await window.Backend.uid(), left: 0, files: [], notes: [{ name: 'later-screen', ts: 1, data: { a: 1 } }, { name: 'parents', ts: 1, data: { not: 'a list' } }] }, pass, window.MosditBackup.APP), PASS);
  await openFile(p, body); const t = await p.locator('#rs-l').innerText(); assert.match(t, /נתונים נוספים \(later-screen\)/); assert.match(t, /לא מוכר למערכת/);
  await p.click('#rs-go'); await restored(p); assert.deepEqual(await dump(p), { 'note/later-screen': '{"a":1}' }); await c.close(); S.clean();
});

/* ---------- back to 1.42 and forward ---------- */
test('what 1.43 added to the timetable, the absences and the staff comes back after 1.42 saved them without it', async () => {
  /* a private window of Safari cannot keep what 1.42 writes, so there the test has a profile */
  const c = await S.context(H.BROWSER === 'webkit' ? { profile: fs.mkdtempSync(temp('profile-')) } : {}); let p = await S.signIn(c, user); await fill(p);
  const now = await p.evaluate(async () => {
    const L = window.LocalFiles, u = await window.Backend.uid(), seal = d => window.MosditPayments.seal(d, 'password-of-staff', 'mosdit-people');
    const t = await L.getNote(u, 'timetable'), a = await L.getNote(u, 'absence'), v = t.versions[0], more = { inst: '900001', amuta: '589999993' };
    Object.assign(v, more, { gan: { w: {}, gans: [{ id: 'g1', name: 'גן לדוגמה', off: 5 }] } }); v.staff[0].card = 'card1'; a.nos = { [v.staff[0].id]: '1001' };
    const text = JSON.stringify([t, a]); await L.setNote(u, 'timetable', t); await L.setNote(u, 'absence', a);
    await L.setNote(u, 'people', '', await seal({ v: 1, emps: { 'i:900001': { name: 'מעסיק לדוגמה' } }, no: [], of: { card1: more } }));
    /* as 1.42 does: only the note itself, without the fields that it does not know */
    delete v.inst; delete v.amuta; delete v.gan; delete v.staff[0].card; v.staff[0].name = 'שונה ב-1.42'; delete a.nos;
    const old = await seal({ v: 1, emp: {}, staff: [{ id: 'card1', name: 'עובד לדוגמה', r: {}, pays: [] }] });
    const db = await new Promise(r => { const o = indexedDB.open('mosdit-files', 1); o.onsuccess = () => r(o.result); }), tx = db.transaction('files', 'readwrite');
    for (const [name, d] of [['timetable', t], ['absence', a], ['people', old]]) tx.objectStore('files').put({ id: `note:${u}:${name}`, uid: u, month: '', type: 'note', name, mime: 'application/json', size: 0, ts: Date.now() + 5000, blob: new Blob([JSON.stringify(d)]) });
    await new Promise(r => { tx.oncomplete = r; }); db.close(); return text;
  });
  await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); const got = await dump(p), [t, a] = JSON.parse(now), T = JSON.parse(got['note/timetable']);
  assert.equal(T.versions[0].staff[0].name, 'שונה ב-1.42', 'what was changed there stays'); T.versions[0].staff[0].name = t.versions[0].staff[0].name;
  assert.deepEqual(T, t); assert.deepEqual(JSON.parse(got['note/absence']), a);
  await S.show(p, 'people'); await p.fill('#g1', 'password-of-staff'); await p.click('#pg button[type=submit]'); await p.waitForSelector('#pt0:not([hidden])'); await p.evaluate(() => window.MosditPeople.flush());
  const d = await p.evaluate(async () => window.MosditPayments.unseal(await window.LocalFiles.getNote(await window.Backend.uid(), 'people'), 'password-of-staff', 'mosdit-people'));
  assert.equal(d.emps['i:900001'].name, 'מעסיק לדוגמה'); assert.deepEqual([d.staff[0].name, d.staff[0].inst, d.staff[0].amuta], ['עובד לדוגמה', '900001', '589999993']);
  /* deleted here: the second notes go with them */
  await p.evaluate(async () => { const u = await window.Backend.uid(); for (const n of ['timetable', 'absence', 'monthly', 'people']) await window.LocalFiles.delNote(u, n); });
  assert.deepEqual(await p.evaluate(async () => (await window.LocalFiles.all(await window.Backend.uid())).filter(r => /-more$/.test(r.name)).length), 0); await c.close(); S.clean();
});

/* ---------- deletion ---------- */
test('the deletion of all the data removes every note and file of the user, and nothing of another user', async () => {
  const c = await S.context(); let p = await S.signIn(c, user); await fill(p);
  const id = await p.evaluate(async o => { await window.LocalFiles.setNote(o, 'cash', { accounts: [] }); return window.Backend.uid(); }, other.id);
  /* and what was typed and not saved goes too */
  await S.show(p, 'tln'); await p.locator('#main input[type=number], #main input[inputmode]').first().fill('7'); await p.waitForFunction(() => sessionStorage.getItem('mosdit-typed'));
  await S.show(p, 'delete-data'); await p.click('#wipe'); await p.locator('dialog[open] .danger').click({ delay: 50 });
  await p.waitForFunction(() => /כל הנתונים נמחקו/.test(document.querySelector('#toast').textContent)); await restored(p);
  await p.waitForTimeout(700);                          // nothing that waited to be saved comes back
  assert.deepEqual(await p.evaluate(async u => (await window.LocalFiles.all(u)).filter(r => r.name !== 'scope').map(r => r.name), id), []);
  assert.equal(await p.evaluate(() => sessionStorage.getItem('mosdit-typed')), null);
  assert.deepEqual(await dump(p, other.id), { 'note/cash': '{"accounts":[]}' }); await c.close(); S.clean();
});
