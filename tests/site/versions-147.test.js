/* The files that a screen saves by itself (not the backup of the whole browser), and calculations that were saved in the account,
   between the real version 1.42 and this one, both ways. Invented data. 1.42 is taken from the history, as in backup-versions. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), H = require('./harness.js');
const { execFileSync } = require('child_process');
const SITE = path.resolve(process.env.SITE || path.join(__dirname, '../..')), REPO = path.join(__dirname, '../..'), temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mosdit-files-')), PASS = 'password-for-tests';
const OLD = process.env.OLD_SITE ? path.resolve(process.env.OLD_SITE) : (() => {
  try { const tar = path.join(temp, 'old.tar'), to = path.join(temp, 'old'); execFileSync('git', ['-C', REPO, 'archive', '-o', tar, '69a146a05c1e3f71489e7804de5065bf9bcb7a05'], { stdio: 'ignore' }); fs.mkdirSync(to); execFileSync('tar', ['-xf', tar, '-C', to]); return to; } catch { return null; }
})(), skip = OLD ? false : 'version 1.42 is not in this copy of the repository';
const BODY = { inst: '900001', amuta: '589999993' };
let S, user, notes;
before(async () => { if (skip) return; S = await H.open(); user = await S.server.addUser({ modules: (await H.modules(S.server)).filter(m => !['expenses', 'upkeep'].includes(m)), max_institutions: 3, institutions: [{ code: '900001', name: 'בית ספר לדוגמה', amuta: '589999993', amuta_name: 'עמותה לדוגמה' }] }); });
after(async () => { if (S) await S.stop(); fs.rmSync(temp, { recursive: true, force: true }); });
const enter = async root => { S.files.root = root; const o = H.BROWSER === 'webkit' ? { profile: fs.mkdtempSync(path.join(temp, 'p-')) } : {};   // 1.42 could not save in a private window of Safari
  const p = await S.signIn(await S.context({ realClock: true, acceptDownloads: true, ...o }), user);
  if (!notes) { await p.evaluate(fs.readFileSync(path.join(SITE, 'assets/demo-data.js'), 'utf8')); notes = await p.evaluate(() => JSON.parse(JSON.stringify(window.MosditDemoData(new Date()).notes))); } return p; };
const plain = d => { (d.sets || []).forEach(x => x.pays.forEach(y => { delete y.id; })); return d; };
const APP = { absence: 'mosdit-absence', parents: 'mosdit-payments', payments: 'mosdit-payments', students: 'mosdit-students', people: 'mosdit-people' };
const sealed = (p, id, d) => id === 'timetable' ? JSON.stringify(d) : p.evaluate(([d, w, a]) => window.MosditPayments.seal(d, w, a), [d, PASS, APP[id]]);
const opened = (p, id, t) => id === 'timetable' ? JSON.parse(t) : p.evaluate(([t, w, a]) => window.MosditPayments.unseal(t, w, a), [t, PASS, APP[id]]);
const got = async (p, press) => { const [d] = await Promise.all([p.waitForEvent('download'), press()]), to = path.join(temp, Math.random() + ''); await d.saveAs(to); return fs.readFileSync(to, 'utf8'); };
const said = (p, t) => p.waitForFunction(t => document.querySelector('#toast').textContent.includes(t), t);
const sure = async p => { await p.waitForTimeout(700); const d = p.locator('dialog[open] .danger'); if (await d.count()) await d.click({ delay: 50 }); };
/* opens a file on its screen as a person does, and saves it again there */
const through = async (p, id, text) => {
  const f = { name: 'x.' + (id === 'timetable' ? 'json' : 'mosdit'), mimeType: 'application/json', buffer: Buffer.from(text) };
  /* these two show their tabs only when there is something already */
  if (id === 'absence' || id === 'parents') await p.evaluate(async ([t, k]) => { const u = await window.Backend.uid(); await window.LocalFiles.setNote(u, 'timetable', t); await window.LocalFiles.setNote(u, 'parents', k); }, [notes.timetable, [{ id: 'q', name: 'רשימה', year: '', kids: [{ id: 'k', name: 'תלמיד לדוגמה', cls: '', parent: '' }], charges: [], over: {}, pays: [] }]]).then(async () => { await p.reload(); await p.waitForSelector('#main h1'); await S.settle(p); });
  await S.show(p, id);
  if (id === 'timetable') { await p.click('[data-tt=file]'); await p.setInputFiles('#fu', f); await said(p, 'הגיבוי נטען'); await p.click('[data-tt=file]'); return got(p, () => p.click('#fd')); }
  if (id === 'absence') { await p.locator('#main .btabs button', { hasText: 'גיבוי' }).click(); await p.fill('#fp', PASS); await p.setInputFiles('#fu', f); await sure(p); await said(p, 'הגיבוי נטען'); await p.locator('#main .btabs button', { hasText: 'גיבוי' }).click(); await p.fill('#fp', PASS); return got(p, () => p.click('#fd')); }
  if (id === 'parents') { const tab = () => p.locator('#main .btabs button', { hasText: 'קובץ מוצפן' }).click(); await tab(); await p.fill('#fp', PASS); await p.setInputFiles('#ff', f); await p.click('#fo'); await p.click('#fo'); await said(p, 'הקובץ נפתח'); await tab(); await p.fill('#fp', PASS); await p.fill('#fp2', PASS); return got(p, () => p.click('#fs')); }
  if (id === 'people') { await p.fill('#g1', PASS); if (await p.locator('#g2').count()) await p.fill('#g2', PASS); await p.click('#pg button[type=submit]'); await p.waitForSelector('#pt0:not([hidden])'); const tab = () => p.click('[data-pt=file]'); await tab(); await p.fill('#bp', PASS); await p.setInputFiles('#bf', f); await said(p, 'הגיבוי נטען'); await tab(); return got(p, () => p.click('#bd')); }
  await p.setInputFiles('#ef', f); await p.fill('#ep', PASS); await p.click('#eo'); await said(p, 'הקובץ נפתח'); await S.settle(p); await p.fill('#ep', PASS); await p.fill('#ep2', PASS); return got(p, () => p.click('#es'));
};
/* what is in a and is missing or different in b */
const lost = (a, b, k = '', out = []) => { if (a && b && typeof a === 'object' && typeof b === 'object') for (const i in a) if (!(i in b)) out.push(k + '.' + i); else lost(a[i], b[i], k + '.' + (Array.isArray(a) ? '' : i), out); else if (a !== b) out.push(k + ' changed'); return [...new Set(out)]; };
/* a list whose items have an id is compared by it, and not by the order */
const byId = v => Array.isArray(v) ? (v[0] && v[0].id && new Set(v.map(x => x.id)).size === v.length ? Object.fromEntries(v.map(x => [x.id, byId(x)])) : v.map(byId)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, byId(x)])) : v;
const sample = rich => { const n = JSON.parse(JSON.stringify(notes)), t = n.timetable, sid = t.versions[0].staff[0].id;
  if (rich) { t.versions.forEach(v => Object.assign(v, BODY, { pub: true })); n.absence.nos = { [sid]: '1001' }; n.parents.forEach(s => { Object.assign(s, BODY); s.charges.unshift({ id: 'open', name: 'יתרת פתיחה', type: 'אחר', ag: 0, own: true, due: '2026-09-01', n: 1, cls: '' }); s.over[s.kids[0].id + '|open'] = 12300; }); }
  return { timetable: t, absence: n.absence, parents: { kind: 'parents', sets: n.parents },
    payments: { suppliers: [{ key: 's1', kind: 'supplier', name: 'ספק לדוגמה', id: '123456782', address: 'רחוב לדוגמה 1', bank: '12', branch: '600', account: '123456', iban: '', phone: '03-0000000' }, { key: 's2', kind: 'other', name: 'מוטב לדוגמה', id: '', bank: '10', branch: '800', account: '654321' }], pays: [{ sid: 's1', month: '2026-12', amount: '1250.50', ref: '77', on: true, req: '', filed: '2026-12-10' }, { sid: 's2', month: '2026-11', amount: '300', ref: '', on: false }], set: { inst: '12345678', sender: '54321', name: 'מוסד לדוגמה', enc: 'cp862', order: 'visual' }, ...(rich ? BODY : {}) },
    students: { year: 2027, need: undefined, list: [{ id: '123456782', name: 'תלמיד לדוגמה', g: 9, p: 2, raw: 'ט2', track: '1', birth: '2012-03-04', from: '2026-09-01', to: '', docs: {} }, { id: '', name: 'תלמידה לדוגמה', g: 14, p: 1, raw: 'גן', track: '', birth: '', from: '', to: '2026-12-01' }], ...(rich ? BODY : {}) },
    people: { v: 1, emp: {}, staff: [{ id: 'card1', name: 'עובד לדוגמה', r: { pen: '6' }, fixed: true, pays: [{ name: 'שכר יסוד', var: false, amount: '9000', when: 'חודשי' }], ...(rich ? BODY : {}) }], ...(rich ? { emps: { 'i:900001': { name: 'מעסיק לדוגמה' } }, no: [] } : {}) } }; };
const IDS = ['timetable', 'absence', 'parents', 'payments', 'students', 'people'];

for (const id of IDS) test(`${id}: a file of 1.42 opens here with everything that is in it`, { skip }, async () => {
  const a = await enter(OLD), was = await through(a, id, await sealed(a, id, sample()[id])); const A = await opened(a, id, was); await a.context().close();
  const b = await enter(SITE), B = await opened(b, id, await through(b, id, was)); assert.ok(JSON.stringify(A).length > 200);
  assert.deepEqual(lost(byId(plain(A)), byId(plain(B))).filter(x => !/pays\.\.(key|id) changed$/.test(x)), []); await b.context().close(); S.clean();
});
for (const id of IDS) test(`${id}: a file made here opens in 1.42 with all that it knows`, { skip }, async () => {
  const a = await enter(SITE), was = await through(a, id, await sealed(a, id, sample(true)[id])), A = await opened(a, id, was); await a.context().close();
  const b = await enter(OLD), B = await opened(b, id, await through(b, id, was)), gone = lost(byId(plain(A)), byId(plain(B))).filter(x => !/pays\.\.(key|id) changed$/.test(x)); await b.context().close(); S.clean();
  if (process.env.SHOW) console.log(id, JSON.stringify(gone));
  assert.deepEqual(gone.filter(x => / changed$/.test(x)), [], 'nothing that 1.42 knows has another value');
});

/* ---------- saved calculations ---------- */
const NUM = (p, s, v) => p.fill(s, String(v));
const CALCS = {
  vat: async p => { await p.click('[data-m=ext]'); await NUM(p, '#va', 118); await p.click('#vs'); },
  loan: async p => { await NUM(p, '#lp', 100000); await NUM(p, '#lr', 6); await NUM(p, '#ln', 12); await p.click('#ls'); },
  dates: async p => { await p.fill('#da', '2026-12-20'); await p.fill('#db', '2026-12-27'); await p.click('#ds'); },
  salary: async p => { for (const [k, v] of Object.entries({ gr: 10000, 'e-tax': 10, 'e-ni': 4, 'e-pen': 6, 'r-pen': 6.5, 'r-sev': 8.33 })) await NUM(p, '#' + k, v); await p.click('#nsv'); },
  staff: async p => { await p.fill('[data-i="0"][data-c=h]', '12'); await p.fill('[data-i="0"][data-c=s]', '0.5'); await p.selectOption('[data-i="0"][data-c=r]', 'עוז'); await p.click('#ssv'); },
  ofek: async p => { const n = p.locator('#main tr:has([data-i="0"]) input[inputmode]:visible'); for (let i = 0; i < await n.count(); i++) await n.nth(i).fill('12'); await p.selectOption('[data-i="0"][data-k=grade]', { index: 3 }); await p.selectOption('[data-i="0"][data-k=edu]', { index: 1 }); await p.click('#os'); },
  tln: async p => { for (let d = 0; d < 5; d++) await p.fill(`[data-i="0"][data-e="${d}"]`, '15:00'); for (const [k, v] of [['reg', 2], ['p', 20], ['c', 1]]) await p.fill(`[data-i="0"][data-k="${k}"]`, String(v)); await p.click('#tsv'); },
};
const values = p => p.evaluate(() => ({ f: Object.fromEntries([...document.querySelectorAll('#main input:not([type=file]),#main select,#main textarea')].map((x, i) => [x.id || Object.entries(x.dataset).join() || i, x.type === 'checkbox' ? x.checked : x.value])), big: [...document.querySelectorAll('#main .res .big')].map(x => x.textContent.trim()) }));
/* a rule that changed since 1.42: 12 hours that are half a job of 24, and the most in Oz is 131.5% of it and not 125%. The hours that were typed stay */
const RULE = { staff: { [OLD]: '30 ש״ש', [SITE]: '31.56 ש״ש' } };
for (const [name, from, to] of [['saved in 1.42, opened here', () => OLD, () => SITE], ['saved here, opened in 1.42', () => SITE, () => OLD]]) for (const id in CALCS) test(`${id}: ${name}, with the same values and the same result`, { skip }, async () => {
  await S.server.root.query('delete from public.items where user_id=$1', [user.id]);
  const a = await enter(from()); await S.show(a, id); await CALCS[id](a); await a.waitForSelector('#main .hist [data-open]'); await S.settle(a); const was = await values(a); await a.context().close();
  const b = await enter(to()); await S.show(b, id); await b.locator('#main .hist [data-open]').first().click(); await S.settle(b); const now = await values(b); await b.context().close(); S.clean();
  assert.ok(was.big.join('').match(/\d/), 'a result: ' + was.big); if (RULE[id]) assert.deepEqual([was.big[0], now.big[0]], [RULE[id][from()], RULE[id][to()]]); else assert.equal(now.big[0], was.big[0]); for (const k in was.f) if (k in now.f) assert.equal(now.f[k], was.f[k], k);
  if (process.env.SHOW) console.log(id, name, was.big.join(' | '), Object.keys(was.f).filter(k => !(k in now.f)).join());
});

/* another version in the same browser. Safari's engine takes files from its memory after a refresh, also of the version before, so there it is a new page */
const again = async p => { if (H.BROWSER !== 'webkit') { await p.reload(); return p; } const c = p.context(); await p.close(); const q = await c.newPage(); await q.goto(S.HOME); return q; };

/* ---------- back to 1.42, a change on every screen there, and forward ---------- */
test('after a change in 1.42 on every screen that keeps data, nothing that was there is gone here', { skip }, async () => {
  let p = await enter(SITE); const u = user.id, rich = sample(true);
  await p.evaluate(async ([u, n, pass]) => { for (const k in n) if (k !== 'people') await window.LocalFiles.setNote(u, k, n[k]); const s = d => window.MosditPayments.seal(d, pass, 'mosdit-people'), d = n.people;
    await window.LocalFiles.setNote(u, 'people', await s(d), await s({ v: 1, emps: d.emps, no: [], of: { card1: { inst: '900001', amuta: '589999993' } } })); },
  [u, { ...notes, timetable: rich.timetable, absence: rich.absence, parents: rich.parents.sets, cash: { ...notes.cash, accounts: notes.cash.accounts.map(a => ({ ...a, ...BODY, own: '12-600-123456' })) }, people: rich.people }, PASS]);
  const dump = () => p.evaluate(async ([u, w]) => { const o = {}; for (const f of await window.LocalFiles.all(u)) if (f.type === 'note' && !/^(backup|scope|steps)$|-more$/.test(f.name)) { const t = await f.blob.text(); o[f.name] = f.name === 'people' ? await window.MosditPayments.unseal(JSON.parse(t), w, 'mosdit-people') : JSON.parse(t); } return o; }, [u, PASS]);
  const move = async root => { S.files.root = root; p = await again(p); await p.waitForSelector('#main h1'); await S.settle(p); if (root === SITE) await S.loaded(p); };
  const staff = async () => { await S.show(p, 'people'); await p.fill('#g1', PASS); await p.click('#pg button[type=submit]'); await p.waitForSelector('#pt0:not([hidden])'); };
  await move(SITE); for (const id of ['timetable', 'absence', 'parents', 'cash', 'orgbudget', 'scenarios', 'monthly', 'funds']) await S.show(p, id); await staff(); await p.evaluate(() => window.MosditPeople.flush()); await p.waitForTimeout(500);
  const was = await dump(); await move(OLD);
  await S.show(p, 'parents'); await p.locator('#main .btabs button', { hasText: 'תלמידים' }).click(); await p.fill('#kn', 'נוסף ב-1.42'); await p.fill('#kc', 'א1'); await p.press('#kn', 'Enter');
  await S.show(p, 'cash'); await p.locator('#main .btabs button', { hasText: /חשבונות|בנק/ }).first().click(); await p.fill('#can', 'נוסף ב-1.42'); await p.press('#can', 'Enter');
  await S.show(p, 'scenarios'); const f = p.locator('#main input[type=text]:visible, #main input:not([type]):visible').first(); await f.fill('77'); await p.waitForTimeout(500);
  await S.show(p, 'orgbudget'); 
  await staff(); await p.fill('#pn', 'נוסף ב-1.42'); await p.click('#pa'); await p.evaluate(() => window.MosditPeople.flush()); await p.waitForTimeout(1500);
  const mid = await dump();
  const owed = () => p.evaluate(async n => { const s = n[0]; return s.kids.map(k => { const a = window.MosditParents.account(s, k, '2026-12-25'); return [k.name, a.total, a.paid, a.open, a.credit, a.late]; }); }, rich.parents.sets), oldOwed = await owed().catch(e => e.message); await move(SITE); await staff(); await p.evaluate(() => window.MosditPeople.flush()); await p.waitForTimeout(500); const now = await dump();
  for (const k of ['parents', 'cash', 'people']) assert.ok(JSON.stringify(now[k]).includes('נוסף ב-1.42'), k + ': the change of 1.42 is here');
  const newOwed = await owed().catch(e => e.message);
  assert.deepEqual(newOwed, oldOwed, 'the same debt of every pupil, with the opening balance'); assert.equal(oldOwed[0][1] - oldOwed[1][1], 12300);
  const gone = {}; for (const k in was) { const l = lost(byId(was[k]), byId(now[k] || {})); if (l.length) gone[k] = l; }
  if (process.env.SHOW) console.log('in 1.42:', JSON.stringify(Object.fromEntries(Object.keys(was).map(k => [k, lost(byId(was[k]), byId(mid[k] || {})).slice(0, 6)]))), '\nback:', JSON.stringify(gone)); await p.context().close(); S.clean();
  delete gone.scenarios; assert.deepEqual(gone, {});
});

test('what is deleted in 1.42 does not come back here', { skip }, async () => {
  let p = await enter(SITE); const u = user.id, move = async root => { S.files.root = root; p = await again(p); await p.waitForSelector('#main h1'); await S.settle(p); if (root === SITE) await S.loaded(p); };
  const rich = sample(true); await p.evaluate(async ([u, t, a, m]) => { const L = window.LocalFiles; await L.setNote(u, 'timetable', t); await L.setNote(u, 'absence', a); await L.setNote(u, 'monthly', m); }, [u, rich.timetable, rich.absence, notes.monthly]);
  await move(SITE); await move(OLD); const id = rich.timetable.versions[0].staff[0].id;
  await p.evaluate(async ([u, id]) => { const L = window.LocalFiles, t = window.MosditTimetable.clean(await L.getNote(u, 'timetable')), a = window.MosditAbsence.clean(await L.getNote(u, 'absence')); t.versions[0].staff = t.versions[0].staff.filter(s => s.id !== id); await L.setNote(u, 'timetable', t); a.rows = a.rows.filter(r => r.who !== id); await L.setNote(u, 'absence', a); await L.delNote(u, 'monthly'); }, [u, id]);
  await move(SITE); for (const s of ['timetable', 'absence', 'monthly']) await S.show(p, s);
  const now = await p.evaluate(async u => { const L = window.LocalFiles; return { t: await L.getNote(u, 'timetable'), a: await L.getNote(u, 'absence'), m: await L.getNote(u, 'monthly') }; }, u);
  assert.ok(!now.t.versions[0].staff.some(s => s.id === id)); assert.equal(now.t.versions[0].staff.length, rich.timetable.versions[0].staff.length - 1); assert.equal(now.t.versions[0].pub, true); assert.ok(!now.a.rows.some(r => r.who === id)); assert.ok(!now.m || !now.m.close || !Object.keys(now.m.close.marks || {}).length, JSON.stringify(now.m));
  await p.context().close(); S.clean();
});

test('1.42 still writes to the server after the scripts of 1.47: a request and a message', { skip }, async () => {
  const who = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '900001', name: 'בית ספר לדוגמה' }] }); await H.organisation(S.server, who, ['expenses', 'upkeep']);
  S.files.root = SITE; let c = await S.context({ realClock: true }), p = await S.signIn(c, who);
  const org = (await S.server.root.query('select org_id from public.org_members where user_id=$1', [who.id])).rows[0].org_id;
  const save = () => p.evaluate(async org => { await window.Backend.reqSave(null, null, org, 'repair', { title: 'תקלה לדוגמה' }, false); await window.Backend.supportSend('other', 'פנייה לדוגמה'); }, org);
  const count = async () => (await S.server.root.query('select (select count(*) from public.org_requests)::int r,(select count(*) from public.support_messages)::int s')).rows[0];
  const a = await count(); await save(); const b = await count(); assert.deepEqual([b.r - a.r, b.s - a.s], [1, 1], 'here');
  S.files.root = OLD; p = await again(p); await p.waitForSelector('#main h1'); await save(); const d = await count(); assert.deepEqual([d.r - b.r, d.s - b.s], [1, 1], 'in 1.42'); await c.close(); S.clean();
});
