/* People who use the site through an institution and have no license of their own: a new school year is switched on by the license of the
   institution, and a call that the manager took shows the manager. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), H = require('./harness.js'), { CODE, PASSWORD } = require('./supabase-stub.js');
let S, top, school, staff, boss, A, B;
const q = async (...a) => (await S.server.root.query(...a)).rows;
const text = async (p, s) => (await p.locator(s).first().innerText()).replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ');

async function manager(user, options) {
  const f = { id: require('crypto').randomUUID(), friendly_name: 'x', factor_type: 'totp', status: 'verified', created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  if (!user.factors.length) { user.factors.push(f); await q("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified')", [f.id, user.id]); }
  const p = await (await S.context(options)).newPage(); await p.goto(S.HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o);
  await p.fill('#li-email', user.email); await p.fill('#li-pass', PASSWORD); await p.click('#v-login button[type=submit]');
  await p.fill('#v-mfa input', CODE); await p.click('#v-mfa button[type=submit]'); await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1'); await S.loaded(p); return p;
}
before(async () => {
  S = await H.open(); const mods = ['timetable', 'upkeep'];
  const add = async (kind, parent, name, until, no) => (await q('insert into public.orgs(kind,parent,name,modules,license_until,reg_no,code) values($1,$2,$3,$4,$5,$6,$7) returning id', [kind, parent, name, mods, until, parent ? '' : no, parent ? no : '']))[0].id;
  top = await add('owner', null, 'בעלות לדוגמה', '2027-08-31', '580000008'); school = await add('institution', top, 'מוסד לדוגמה', null, '111111');
  const person = async (name, org, role, perms) => { const u = await S.server.addUser({ full_name: name, modules: [], license_until: null }, { full_name: name }); await q('insert into public.org_members(org_id,user_id,role,perms) values($1,$2,$3,$4)', [org, u.id, role, JSON.stringify(perms)]); return u; };
  staff = await person('דנה לדוגמה', school, 'staff', { timetable: 'write', upkeep: 'write' }); boss = await person('אורי לדוגמה', top, 'manager', {});
  A = await S.signIn(await S.context({ at: new Date('2026-12-24T10:00:00+02:00') }), staff); B = await manager(boss, { at: new Date('2026-12-24T10:00:00+02:00') });
});
after(() => S.stop());

/* a timetable of the year before, so that there is something to copy */
const year = async (p, y) => {
  await p.evaluate(async y => { const u = await Backend.uid(), T = MosditTimetable, D = T.newData(); D.versions[0].from = `${y - 2}-09-01`; D.versions[0].to = `${y - 1}-06-30`; D.versions[0].classes = [{ id: "abcdef1", name: "א1" }]; await LocalFiles.setNote(u, 'timetable', D); }, y);
  await p.evaluate(() => { location.hash = '#dashboard'; }); await p.evaluate(() => { location.hash = '#new-year'; }); await p.waitForSelector('#nyy'); await p.selectOption('#nyy', String(y)); await S.settle(p);
};

test('someone who works in the institution switches on the year that is running, by the license of the institution', async () => {
  await year(A, 2027); assert.doesNotMatch(await text(A, '#ny'), /הרישיון/);
  await A.click('#nyc'); await A.waitForSelector('#nya'); assert.equal(await A.locator('#nya').isDisabled(), false); await A.click('#nya'); await A.waitForSelector('#nya', { state: 'detached' });
  assert.equal(await A.evaluate(async () => { const D = MosditTimetable.clean(await LocalFiles.getNote(await Backend.uid(), 'timetable')); return MosditTimetable.yearsOf(D, 2027)[0].state; }), 'on');
});

test('next year: the last day of the license is known only to the manager, and nobody is told a wrong thing', async () => {
  const say = p => p.evaluate(() => [MosditNewYear.licensed(2028), MosditNewYear.why(2028)]);
  assert.deepEqual(await say(A), [false, 'הרישיון של המוסד מנוהל אצל מנהל המוסד, ומכאן לא רואים אם הוא מגיע ל-01/09/2027']);
  assert.deepEqual(await say(B), [false, 'הרישיון שלך לא מגיע ל-01/09/2027']); assert.equal(await B.evaluate(() => MosditNewYear.licensed(2027)), true);
  await q("update public.orgs set license_until='2028-08-31' where id=$1", [top]); await B.evaluate(() => MosditMembers.load());
  assert.deepEqual(await say(B), [true, '']); assert.equal((await say(A))[0], false);
});

test('whoever has no license and no institution is told as before', async () => {
  const u = await S.server.addUser({ modules: ['timetable'], license_until: '2027-06-30' }), p = await S.signIn(await S.context({ at: new Date('2026-12-24T10:00:00+02:00') }), u);
  assert.deepEqual(await p.evaluate(() => [2027, 2028].map(y => [MosditNewYear.licensed(y), MosditNewYear.why(y)])), [[true, ''], [false, 'הרישיון שלך לא מגיע ל-01/09/2027']]);
});

test('a call that the manager took shows the manager as its handler, and can be given back', async () => {
  await S.show(A, 'upkeep'); await A.fill('#ft', 'נזילה לדוגמה'); await A.click('#rf button[type=submit]'); await S.settle(A);
  await S.show(B, 'upkeep'); await B.click('[data-t=repair]'); await S.settle(B); const row = B.locator('#rb .urow').filter({ hasText: 'נזילה לדוגמה' }), chosen = () => row.locator('[data-as]').evaluate(s => s.selectedOptions[0].textContent);
  assert.equal(await chosen(), 'עוד לא נקבע'); await row.getByRole('button', { name: 'אני מטפל' }).click(); await S.settle(B);
  assert.equal(await chosen(), 'אורי לדוגמה'); assert.match(await row.innerText(), /מטפל: אורי לדוגמה/);
  await row.locator('[data-as]').selectOption({ label: 'דנה לדוגמה' }); await S.settle(B); assert.equal(await chosen(), 'דנה לדוגמה'); assert.doesNotMatch(await row.locator('[data-as]').innerText(), /אורי/);
});

test('an answer about the requests that comes after signing out is not for the next user', async () => {
  const next = await S.server.addUser({ modules: ['timetable'] }), p = await S.signIn(await S.context({ at: new Date('2026-12-24T10:00:00+02:00') }), staff), mods = () => p.evaluate(() => MosditRequests.modules());
  assert.deepEqual(await mods(), ['upkeep']); let go, held = 0; const gate = new Promise(r => { go = r; });
  await p.route(/rpc\/req_modules/, async r => { const a = r.request(); if (a.method() !== 'POST' || held++) return r.fallback(); const [status, body] = await S.server.answer('POST', a.url(), a.postDataJSON(), a.headers().authorization); await gate; await r.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(body) }); });
  await p.evaluate(() => { MosditRequests.load(); }); await p.click('#logout'); await p.waitForSelector('#v-login:not([hidden])'); await p.fill('#li-email', next.email); await p.fill('#li-pass', PASSWORD); await p.click('#v-login button[type=submit]');
  /* on a busy computer the first user is still being let in, and that question is the one that is held. The next user is then let in only after go() */
  await p.waitForSelector('#app:not([hidden])', { timeout: 4000 }).catch(() => {}); if (await p.locator('#app').isVisible()) await S.settle(p, x => x.waitForTimeout(300)).catch(() => {});
  go(); await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1'); await p.waitForTimeout(500); assert.ok(held > 0); assert.deepEqual(await mods(), []); await p.context().close();
});
test('nothing went wrong in the browser', () => S.clean());
