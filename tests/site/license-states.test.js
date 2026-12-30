/* What every screen shows in each state of a license: the user's own, and that of the body where the user works.
   Every topic of the site is opened by its address, also when the menu does not offer it. The list comes from the site itself.
   The data behind the screens is checked in separation.test.js. Everything here is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), crypto = require('crypto'), H = require('./harness.js');
let S, all, root, T;
const OUT = '2020-01-01', FAR = '2099-01-01';
/* screens that open to whoever is inside, with or without a license. Known, and waits for a decision (M-207). A new one fails the test, so that it is a decision too */
const OPEN = ['institution', 'banktrial', 'payments', 'orgbudget', 'scenarios', 'monthly', 'cash', 'parents', 'people', 'funds', 'cohort', 'students', 'ids'];
/* a body with one institution, and a person who works there */
let nth = 0;
async function works(user, { role = 'staff', mods = all, inst = mods, until = FAR, active = true } = {}) {
  const add = async (kind, parent, m, end) => (await root.query('insert into public.orgs(kind,parent,name,reg_no,code,modules,license_until,active) values($1,$2,$3,$4,$5,$6,$7,$8) returning id',
    [kind, parent, 'גוף בדוי ' + ++nth, '', parent ? String(nth) : '', m, end, parent ? true : active])).rows[0].id;
  const owner = await add('owner', null, mods, until), school = await add('institution', owner, inst, null);
  await root.query('insert into public.org_members(org_id,user_id,role,perms) values($1,$2,$3,$4)', [role === 'manager' ? owner : school, user.id, role, role === 'manager' ? {} : Object.fromEntries(all.map(m => [m, 'write']))]);
  return { owner, school };
}
/* what each address gives: 'closed' (says that the license does not include it), or the title of the screen that opened */
const look = async (p, ids) => { const out = {}; for (const id of ids) { await S.show(p, id); out[id] = await p.evaluate(() => { const t = document.querySelector('#main').innerText; return /לא כלול ברישיון שלך/.test(t) ? 'closed' : document.querySelector('#main h1').textContent.trim() || 'empty'; }); } return out; };
/* no way in: only the message, and an address typed by hand changes nothing */
async function outside(p, says) {
  await p.waitForSelector('#v-pending:not([hidden])'); assert.match((await p.locator('#pe-title').innerText()) + ' ' + await p.locator('#pe-text').innerText(), says);
  for (const id of ['vat', 'budget', 'expenses', 'payees', 'cash', 'people', 'members', 'account', 'backup']) { await p.evaluate(h => { location.hash = h; }, id); await p.waitForTimeout(60); assert.ok(await p.locator('#app').isHidden(), id + ' stays closed'); }
}
const enter = async (c, u) => { const p = await c.newPage(); await p.goto(S.HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o); await p.fill('#li-email', u.email); await p.fill('#li-pass', require('./supabase-stub.js').PASSWORD); await p.click('#v-login button[type=submit]'); return p; };
/* what a body opens besides its shared screens: the documents list and the calculators. Not the strength model, and not topics that a user makes */
const BODY = ['docs', 'budget', 'mitar', 'staff', 'timetable', 'ofek', 'vacation', 'tln', 'loan', 'vat', 'dates', 'salary'];
/* the topics that should be open, from the catalog of the site: own modules, modules of the body, and what is known to be open to all */
const should = (own, org) => { const has = m => own.includes(m) || BODY.includes(m) && org.includes(m);
  return T.filter(t => t.org ? org.includes(t.id) : OPEN.includes(t.id) || has(t.needs || t.id) || T.some(x => x.inside === t.id && has(x.id))).map(t => t.id).sort(); };
/* the menu, the search and the address agree with each other and with the license */
async function inside(p, own, org, name) {
  const want = should(own, org), offered = (await H.topics(p)).map(h => h.replace(/^#/, '')).filter(id => T.some(t => t.id === id)).sort();
  const got = await look(p, T.map(t => t.id)), open = T.filter(t => got[t.id] !== 'closed').map(t => t.id).sort();
  assert.deepEqual(open, want, name + ': opened by address'); assert.deepEqual(offered.filter(id => !want.includes(id)), [], name + ': offered in search');
  const may = await p.evaluate(l => l.filter(x => window.MosditApp.canOpen(x)), T.map(t => t.id)); assert.deepEqual(may.sort(), want, name + ': canOpen');
  await S.show(p, 'dashboard'); const home = await p.locator('#main h1').textContent(); for (const id of want) assert.notEqual(got[id], home.trim(), name + ': ' + id + ' gives the first screen');
  /* nothing on the first screen leads to a closed one */
  await S.show(p, 'dashboard'); const links = await p.evaluate(() => [...document.querySelectorAll('#app a[href^="#"]')].map(a => a.hash.slice(1)).filter(Boolean));
  assert.deepEqual([...new Set(links)].filter(id => T.some(t => t.id === id) && !want.includes(id)), [], name + ': links');
  return want;
}

before(async () => {
  S = await H.open(); all = await H.modules(S.server); root = S.server.root;
  /* the shared cards are on for this file only, without changing the database that the other files run on. The function in front of
     them does not run here, so their screens say that they cannot be read */
  const d = (await root.query("select pg_get_functiondef('public.vault_state()'::regprocedure) d")).rows[0].d, off = 'not exists (select 1 from public.vault_config c where c.enabled) or ';
  assert.ok(d.includes(off)); await root.query(d.replace('public.vault_state()', 'pg_temp.state_on()').replace(off, '').replace(' STABLE SECURITY DEFINER', ' STABLE'));
  const answer = S.server.answer;
  S.server.answer = async (method, url, body, authorization) => {
    if (!/\/rpc\/vault_state$/.test(new URL(url).pathname)) return answer(method, url, body, authorization);
    const claims = Buffer.from(authorization.split(' ')[1].split('.')[1], 'base64url').toString();
    const r = (await root.query("select pg_temp.state_on() s from (select set_config('request.jwt.claims', $1, false) offset 0) x", [claims])).rows[0].s; await root.query("select set_config('request.jwt.claims', '', false)"); return [200, r];
  };
  const code = require('fs').readFileSync(require('path').join(__dirname, '../../assets/app.js'), 'utf8'), list = /^const T=(\[[\s\S]*?^\]);/m.exec(code)[1];
  T = JSON.parse(JSON.stringify(require('vm').runInNewContext('(' + list + ')')));
});
after(async () => { if (S) await S.stop(); });

test('the list of screens that need no license is the known one', () => {
  const lic = require('fs').readFileSync(require('path').join(__dirname, '../../assets/license.js'), 'utf8'), mods = JSON.parse(/const MODULES=(\[[^\]]*\])/.exec(lic)[1].replace(/'/g, '"'));
  assert.deepEqual(T.filter(t => !t.org && !mods.includes(t.needs || t.id)).map(t => t.id).sort(), [...OPEN].sort());
  assert.deepEqual(T.filter(t => t.org && !all.includes(t.id)).map(t => t.id), [], 'a shared screen is a module of the body');
});
for (const [name, mods] of [['everything', null], ['part of the modules', ['vat', 'docs', 'mitar']], ['no module', []]])
  test('personal license with ' + name, { timeout: 300000 }, async () => {
    const own = mods || all, c = await S.context(), p = await S.signIn(c, await S.server.addUser({ modules: own, license_until: FAR })); await inside(p, own, [], name);
    if (mods) { await S.show(p, 'new-topic'); assert.match(await p.locator('#main').innerText(), /לא כלול ברישיון שלך/); }
    await c.close();
  });
test('personal license that ended, or was never given, and no body: only the message', async () => {
  for (const [until, says] of [[OUT, /הרישיון הסתיים.*01\/01\/2020.*לא נמחקו/s], [null, /עוד לא נפתח/]]) { const c = await S.context(); await outside(await enter(c, await S.server.addUser({ modules: all, license_until: until })), says); await c.close(); }
});
for (const [name, o] of [['everything', {}], ['part of the modules', { mods: ['expenses', 'payees', 'fees'], inst: all }], ['less in the institution than in the owner', { inst: ['upkeep', 'banks'] }]])
  test('no personal license, and a body whose license has ' + name, { timeout: 300000 }, async () => {
    const u = await S.server.addUser({ license_until: null, modules: [] }), mods = o.mods || all; await works(u, { ...o, inst: o.inst || all });
    const org = mods.filter(m => (o.inst || all).includes(m)), c = await S.context(), p = await S.signIn(c, u);
    await inside(p, [], org, name); await c.close();
  });
test('the license of the body ended, or the body is closed: only the message, also for whoever has not turned on two-factor', { timeout: 300000 }, async () => {
  for (const [name, o] of [['ended', { until: OUT }], ['closed', { active: false }], ['nothing in it', { mods: [], inst: all }]]) for (const role of ['staff', 'manager', 'external']) {
    if (name === 'nothing in it' && role === 'manager') continue;                            // still manages the people
    const u = await S.server.addUser({ license_until: null, modules: [] }); await works(u, { ...o, role }); const c = await S.context(), p = await enter(c, u);
    await p.waitForSelector('#app:not([hidden]), #v-pending:not([hidden])'); assert.ok(await p.locator('#app').isHidden(), `${name}, ${role}`); await outside(p, /אין כרגע גישה דרך המוסד/); await c.close();
  }
});
test('two-factor is offered only for what the license opens', { timeout: 300000 }, async () => {
  for (const role of ['manager', 'external']) {
    const u = await S.server.addUser({ license_until: null, modules: [] }), mods = ['expenses', 'payees']; await works(u, { mods, inst: all, role }); const c = await S.context(), p = await S.signIn(c, u);
    await inside(p, [], mods, role); await c.close();
  }
});
test('the license of the body ended and the personal one is in force: the shared screens go, the own ones stay', { timeout: 300000 }, async () => {
  const u = await S.server.addUser({ license_until: FAR, modules: ['vat', 'docs'] }); await works(u, { until: OUT }); const c = await S.context(), p = await S.signIn(c, u); await inside(p, ['vat', 'docs'], [], 'ended'); await c.close();
});
test('a license that changes while the site is open: the next return shows the new state, and what was closed is refused at once', { timeout: 300000 }, async () => {
  const u = await S.server.addUser({ license_until: FAR, modules: ['vat', 'docs', 'loan'] }), c = await S.context(), p = await S.signIn(c, u);
  await root.query("update public.profiles set modules='{docs}' where id=$1", [u.id]);
  const put = () => p.evaluate(() => window.Backend.put({ kind: 'calc', key: 'x', topic: 'vat', label: 'x', value: '1', ts: 1 }).then(() => 'kept', e => e.message));
  assert.match(await put(), /not licensed/); await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); assert.deepEqual((await look(p, ['vat', 'loan', 'docs'])).vat, 'closed'); await c.close();
});
test('no errors in the browser', () => S.clean());
