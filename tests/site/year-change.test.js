/* 1/1/2027, the opening of a school year, and the clock of the computer (M-157), beside new-year.test.js: a page that stayed open
   past midnight, tasks that repeat, closing a month, opening a year when the one before is closed, and a computer whose clock is
   ahead. All the data is invented (demo-data.js). */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), H = require('./harness.js');
const own = { amuta: '589999993', amuta_name: 'עמותה לדוגמה' }, il = (s, z = '+02:00') => new Date(s + ':00' + z);
const DEMO = fs.readFileSync(path.join(__dirname, '../../assets/demo-data.js'), 'utf8');
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) await S.stop(); });
const person = () => S.server.addUser({ modules: all, max_institutions: 2, license_until: '2029-12-31', institutions: [{ code: '900001', name: 'בית ספר לדוגמה', ...own }, { code: '900002', name: 'תיכון לדוגמה', ...own }] });
const text = async (p, s = '#main') => (await p.locator(s).innerText()).replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ');
/* the data of the sample, as if it was saved on that day in the browser of this user */
const seed = async p => { await p.evaluate(DEMO); await p.evaluate(async () => { const d = MosditDemoData(new Date()), id = await Backend.uid(); for (const [k, v] of Object.entries(d.notes)) await LocalFiles.setNote(id, k, v); }); };
/* the same browser on a later day. After a long time a new sign-in is asked for */
async function later(c, u, when) {
  await c.clock.setFixedTime(when); const p = await c.newPage(); await p.goto(S.HOME); await p.waitForSelector('#main h1, #v-login:not([hidden])');
  await p.waitForFunction(() => !document.body.classList.contains('locked') || !document.querySelector('#v-login').hidden);
  if (await p.locator('#v-login').isVisible()) { await p.close(); return S.signIn(c, u); }
  await S.loaded(p); return p;
}

/* before the fix: some hundred requests for a new session in every second, without end */
for (const [name, minutes] of [['an hour and a minute ahead', 61], ['a day ahead', 1440], ['an hour behind', -61]])
  test('a computer whose clock is ' + name + ' does not ask for a new session again and again', async () => {
    const c = await S.context({ at: new Date(Date.now() + minutes * 6e4) }); let asked = 0;
    c.on('request', r => { if (/\/auth\/v1\/token/.test(r.url())) asked++; });
    const p = await S.signIn(c, await person()); await S.show(p, 'license'); await S.show(p, 'dates'); await p.waitForTimeout(1500);
    assert.equal(asked, 1, 'only the sign-in itself');
    /* the session still ends by the clock of this computer, an hour after it came, and is then replaced once */
    await c.clock.setFixedTime(new Date(Date.now() + (minutes + 59.5) * 6e4)); await p.evaluate(() => Backend.session()); await p.waitForTimeout(800); assert.equal(asked, 2, 'one replacement');
    await c.close();
  });

test('with two-factor sign-in too, on a computer whose clock is ahead', async () => {
  const c = await S.context({ at: new Date(Date.now() + 61 * 6e4) }); let asked = 0; c.on('request', r => { if (/\/auth\/v1\/token/.test(r.url())) asked++; });
  const p = await S.signIn(c, Object.assign(await S.server.addUser({ role: 'admin' }), { admin: true })); await S.show(p, 'dates'); await p.waitForTimeout(1500); assert.equal(asked, 1); await c.close();
});

/* the clock was set back during the visit: the page takes the token for a good one, and the server says that it ended */
for (const over of [false, true]) test('the clock of the computer was set right during the visit' + (over ? ', and the sign-in is over at the server' : ': what is saved is saved once, with a new session'), async () => {
  const c = await S.context({ at: new Date(Date.now() + 61 * 6e4) }), p = await S.signIn(c, await person()); await S.show(p, 'dates'); await p.waitForTimeout(1200); /* the stand-in gives the same token twice within one second */
  let refused = 0, asked = 0, fresh = false;
  await c.route(/\/auth\/v1\/token\?grant_type=refresh_token/, r => { asked++; if (over) return r.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"code":"refresh_token_not_found","message":"Invalid Refresh Token"}' }); fresh = true; return r.fallback(); });
  await c.route(/\/rest\/v1\//, r => { if (fresh || r.request().method() === 'OPTIONS') return r.fallback(); refused++; return r.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"code":"PGRST301","message":"JWT expired"}' }); });
  await c.clock.setFixedTime(new Date());
  const said = await p.evaluate(() => Backend.put({ kind: 'task', key: 'back', src: 'self', name: 'דוגמה', done: false, ts: 1 }).then(() => 'saved', e => e.message));
  assert.equal(asked, 1); assert.equal(refused, 1);
  if (over) { assert.notEqual(said, 'saved'); await p.waitForSelector('#app', { state: 'hidden' }); assert.equal(await p.locator('#v-login').isVisible(), true); }
  else { assert.equal(said, 'saved'); assert.equal(await p.locator('#app').isVisible(), true); assert.equal((await p.evaluate(() => Backend.list())).filter(x => x.key === 'back').length, 1); }
  S.clean(); await c.close();
});

test('a page that stayed open past midnight goes on to the new year without a reload', async () => {
  const c = await S.context({ at: il('2026-12-31T23:50') }), p = await S.signIn(c, await person()); await seed(p);
  await p.evaluate(() => Backend.put({ kind: 'task', key: 'k1', src: 'self', name: 'משימה לדוגמה', due: '2026-12-31', done: false, ts: 1 })); await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p);
  await S.show(p, 'dates'); assert.equal(await p.inputValue('#da'), '2026-12-31'); await S.show(p, 'salary'); assert.equal(await p.locator('#cy').count(), 0);
  await S.show(p, 'dashboard'); await p.waitForFunction(() => /משימה לדוגמה[^]*היום/.test(document.querySelector('.attn').innerText));
  await c.clock.setFixedTime(il('2027-01-01T00:10'));
  await S.show(p, 'dashboard'); await p.waitForFunction(() => /באיחור\s*משימה: משימה לדוגמה/.test(document.querySelector('.attn').innerText));
  await S.show(p, 'dates'); assert.equal(await p.inputValue('#da'), '2027-01-01');
  /* the wage of 2027 does not get the rates of 2026 */
  await S.show(p, 'salary'); assert.match(await p.locator('#cy option:checked').textContent(), /ינואר 2027/);
  assert.ok((await p.locator('#ctxYear option').evaluateAll(l => l.map(o => o.value))).includes('t2028'));
  await c.close();
});

test('a task of the last day of the month goes over the end of the year and comes back to the 31st', async () => {
  const c = await S.context({ at: il('2027-01-01T00:30') }), p = await S.signIn(c, await person());
  const dues = await p.evaluate(() => { let t = { key: 'a', due: '2026-12-31', rep: 'month', done: false }, l = []; for (let i = 0; i < 4; i++) { t = { ...t, ...MosditTasks.tick(t, true) }; l.push(t.due); } return [l, MosditTasks.tick({ key: 'b', due: '2026-12-31', rep: 'year', done: false }, true).due]; });
  assert.deepEqual(dues, [['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'], '2027-12-31']); await c.close();
});

test('December is closed in January, and only what is marked is closed', async () => {
  const u = await person(), c = await S.context({ at: il('2026-12-31T23:30') }); let p = await S.signIn(c, u); await seed(p); await p.close();
  const see = async when => { const q = await later(c, u, il(when)); await S.show(q, 'monthly'); await q.locator('#main .btabs button', { hasText: 'סגירת חודש' }).first().click(); await q.waitForSelector('.mclose'); return q; };
  p = await see('2027-01-01T00:30'); assert.equal(await p.inputValue('#mcm'), '2026-12'); await p.check('[data-mk="tax"]'); assert.match(await text(p, '#mcs'), /^1 מתוך/); await S.settle(p); await p.waitForTimeout(500); await p.close();
  p = await see('2027-02-01T00:30'); assert.equal(await p.inputValue('#mcm'), '2027-01'); assert.match(await text(p, '#mcs'), /^0 מתוך/);
  await p.selectOption('#mcm', '2026-12'); await p.waitForFunction(() => /^1 מתוך/.test(document.querySelector('#mcs').textContent)); await c.close();
});

/* the timetable and the budgets: what is there for a year, and what may be changed */
const state = p => p.evaluate(async () => { const u = await Backend.uid(), t = MosditTimetable.clean(await LocalFiles.getNote(u, 'timetable')), b = await LocalFiles.getNote(u, 'orgbudget');
  return { tt: t.versions.map(v => [v.from, !!v.draft, v.lock || '', v.staff.length]), bud: b.map(x => [x.name, x.year, !!x.draft, x.lock || '']), now: (MosditTimetable.inForce(t.versions, MosditLicense.todayIL()) || {}).from || '' }; });
test('a year is opened from the one before it, also when that one is already closed, and the next year after it', async () => {
  const u = await person(), c = await S.context({ at: il('2026-12-24T10:00') }); let p = await S.signIn(c, u); await seed(p);
  const first = await state(p), n = first.bud.filter(b => b[1] === 'תשפ״ז').length; assert.ok(n > 0 && first.tt.length > 0);
  await p.close();
  const open = async (when, name) => { const q = await later(c, u, when); await S.show(q, 'new-year'); assert.match(await q.locator('#nyy option:checked').textContent(), new RegExp('^' + name)); await q.click('#nyc'); await q.waitForSelector('#nya'); await q.click('#nya'); await q.waitForFunction(() => !document.querySelector('#nya')); return q; };
  p = await later(c, u, il('2027-04-30T23:30', '+03:00')); await S.show(p, 'new-year'); assert.match(await p.locator('#nyy option:checked').textContent(), /^תשפ״ז/); await p.close();
  p = await open(il('2027-05-01T00:30', '+03:00'), 'תשפ״ח'); let s = await state(p);
  assert.equal(s.bud.filter(b => b[1] === 'תשפ״ח' && !b[2] && !b[3]).length, n); assert.ok(s.bud.filter(b => b[1] === 'תשפ״ז').every(b => b[3] === '2027-09-01'));
  assert.ok(s.tt.some(v => v[0] === '2027-09-01' && !v[1] && !v[2])); await p.close();
  /* the last evening of the old year, and the first minutes of the new one */
  const closed = async q => { await S.show(q, 'timetable'); const a = /סגור|נסגר/.test(await text(q)); return a; };
  p = await later(c, u, il('2027-08-31T23:30', '+03:00')); assert.equal(await p.evaluate(() => MosditCohort.schoolYear(new Date())), 2027); await p.close();
  p = await later(c, u, il('2027-09-01T00:30', '+03:00')); assert.equal(await p.evaluate(() => MosditCohort.schoolYear(new Date())), 2028); s = await state(p); assert.equal(s.now, '2027-09-01');
  assert.equal(await closed(p), false, 'the new year is open for changes');
  await S.show(p, 'absence'); assert.doesNotMatch(await text(p), /אין מערכת שעות בתוקף/); await S.show(p, 'dashboard'); await p.waitForFunction(() => { const a = document.querySelector('[data-ov=orgbudget]'); return a && !/בודק/.test(a.innerText); }); assert.doesNotMatch(await text(p, '[data-ov=orgbudget]'), /עוד לא הוזן/);
  /* the year before is closed by now (lock), and nothing of the lock passes on to the copy */
  await S.show(p, 'new-year'); assert.match(await p.locator('#nyy option:checked').textContent(), /^תשפ״ח/); assert.equal(await p.locator('#nyc').count(), 0); await p.close();
  p = await open(il('2028-05-01T10:00', '+03:00'), 'תשפ״ט'); s = await state(p); assert.ok(s.tt.some(v => v[0] === '2028-09-01' && !v[1] && !v[2])); assert.equal(s.bud.filter(b => b[1] === 'תשפ״ט' && !b[3]).length, n); await c.close();
});
test('a year whose previous one was closed long ago is still copied, and stays open', async () => {
  const u = await person(), c = await S.context({ at: il('2026-12-24T10:00') }); let p = await S.signIn(c, u); await seed(p);
  await p.evaluate(async () => { const id = await Backend.uid(), t = await LocalFiles.getNote(id, 'timetable'), b = await LocalFiles.getNote(id, 'orgbudget'); t.versions.forEach(v => { v.lock = '2027-07-01'; }); b.forEach(x => { x.lock = '2027-07-01'; }); await LocalFiles.setNote(id, 'timetable', t); await LocalFiles.setNote(id, 'orgbudget', b); }); await p.close();
  p = await later(c, u, il('2027-09-01T00:30', '+03:00')); await S.show(p, 'new-year'); await p.click('#nyc'); await p.waitForSelector('#nya'); await p.click('#nya'); await p.waitForFunction(() => !document.querySelector('#nya'));
  const s = await state(p); assert.ok(s.tt.some(v => v[0] === '2027-09-01' && !v[1] && !v[2])); assert.ok(s.bud.some(b => b[1] === 'תשפ״ח' && !b[3])); await c.close();
});

test('a school license that ended is said to have ended, also in the first days of the next school year', async () => {
  const c = await S.context({ at: il('2027-09-01T00:30', '+03:00') }), p = await S.signIn(c, await person());
  const say = (x, day) => p.evaluate(([x, day]) => MosditDocs.evaluate({ type: 'school', docs: { license: { s: 'have', x } } }, day).notes.find(n => /הרישיון/.test(n)), [x, day]);
  assert.match(await say('2027-08-31', '2027-08-31'), /הרישיון מסתיים ב-31\/08\/2027/); assert.match(await say('2027-08-31', '2027-09-01'), /הרישיון הסתיים ב-31\/08\/2027.*31\/03\/2028/); assert.match(await say('2027-08-31', '2027-01-01'), /מסתיים.*31\/03\/2027/); await c.close();
});

/* the sample opens well in the first minutes of a year and of a school year */
for (const when of [il('2027-01-01T00:30'), il('2027-09-01T00:30', '+03:00')]) test('the sample at ' + when.toISOString(), async () => {
  const c = await S.context({ at: when }), p = await S.signIn(c, await person()); await p.goto(S.HOME + '?demo=1#dashboard'); await p.waitForSelector('.demobar'); await p.waitForSelector('#main h1');
  for (const id of ['dashboard', 'cash', 'timetable', 'absence', 'parents', 'orgbudget', 'funds', 'monthly', 'docs', 'new-year']) { await S.show(p, id); assert.doesNotMatch(await text(p), /undefined|NaN|Invalid|אין מערכת שעות בתוקף/, id); }
  await c.close();
});
test('no errors, and no request to another site', () => S.clean());
