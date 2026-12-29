/* A save that reaches the server late, or twice (supabase/save-once.sql, M-073, M-135). The page hears that the connection was cut,
   and the request itself arrives only afterwards, sometimes after the user already pressed again. All the data is invented.
   How the function itself behaves is checked in supabase/tests/save_once_test.py. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), H = require('./harness.js');
let S, school, owner, user, admin, p, a, seq = 0;
const n = async (sql, v = []) => +(await S.server.root.query(sql, v)).rows[0].n;
const ONCE = /\/rest\/v1\/rpc\/save_once$/;
/* the next save does not arrive now. arrive() brings it to the server, as often as it is called */
async function late(q) {
  const held = {}; await q.route(ONCE, async r => { const x = r.request(); if (x.method() !== 'POST' || held.arrive) return r.fallback(); held.arrive = () => S.server.answer('POST', x.url(), x.postDataJSON(), x.headers().authorization); return r.abort('connectionreset'); });
  return held;
}
const shows = (q, sel, re) => q.waitForFunction(([s, r]) => [...document.querySelectorAll(s)].some(e => new RegExp(r).test(e.textContent)), [sel, re.source], { timeout: 6000 }).catch(async () => assert.fail(`${sel} does not show ${re}: ${(await q.locator(sel).allTextContents()).join(' | ').slice(0, 600)}`));
const ids = q => q.evaluate(() => sessionStorage.getItem('mosdit-saves')), waiting = async q => Object.keys(JSON.parse(await ids(q)).k);

const FORMS = {
  'a call': { q: () => p, go: async t => { await S.show(p, 'upkeep'); await p.click('[data-t=repair]'); await p.fill('#ft', t); }, title: '#ft', b: '#rf [type=submit]', error: '#fz', count: t => n("select count(*) n from public.org_requests where data->>'title'=$1", [t]) },
  'a message': { q: () => p, go: async t => { await S.show(p, 'support'); await p.fill('#sfb', t); }, title: '#sfb', b: '#sf [type=submit]', error: '#sfe', count: t => n('select count(*) n from public.support_messages where body=$1', [t]) },
  'an institution': { q: () => a, go: async t => { await members(); await a.fill('[data-kid] [data-k=name]', t); }, title: '[data-kid] [data-k=name]', b: '[data-kid] [type=submit]', error: '[data-kid] [role=alert]', count: t => n('select count(*) n from public.orgs where name=$1', [t]) },
  'an owner': { q: () => a, go: async t => { await S.show(a, 'members'); await a.click('#mn'); await a.fill('#me [data-k=name]', t); }, title: '#me [data-k=name]', b: '#me [type=submit]', error: '#me [role=alert]', count: t => n('select count(*) n from public.orgs where name=$1', [t]) },
  'an invitation': { q: () => a, go: async t => { await members(); await a.selectOption('[data-inv] [data-k=role]', 'manager'); await a.fill('[data-inv] [data-k=email]', mail(t)); }, title: '[data-inv] [data-k=email]', value: t => mail(t), b: '[data-inv] [type=submit]', error: '[data-inv] [role=alert]', count: t => n('select count(*) n from public.org_invites where email=$1', [mail(t)]) },
};
const mail = t => 'm' + /\d+/.exec(t)[0] + '@example.test';
async function members() { await a.evaluate(() => MosditMembers.load()); await S.show(a, 'members'); await a.selectOption('#mo', { label: (await a.locator('#mo option', { hasText: 'בעלות לשמירה כפולה' }).first().innerText()).trim() }); await a.waitForSelector('[data-inv] [data-k=email]'); await S.settle(a); }
const saved = async (x, t) => { for (let i = 0; i < 60 && !await x.count(t); i++) await new Promise(d => setTimeout(d, 50)); await S.settle(x.q()); return x.count(t); };
const cut = async (x, t) => { await x.go(t); const h = await late(x.q()); await x.q().click(x.b); await shows(x.q(), x.error, /חיבור/); return h; };

before(async () => {
  S = await H.open(); const add = async (kind, parent, name) => (await S.server.root.query('insert into public.orgs(kind,parent,name,modules,license_until,max_institutions,max_members) values($1,$2,$3,$4,$5,$6,$7) returning id', [kind, parent, name, ['expenses', 'upkeep'], parent ? null : '2099-01-01', parent ? 0 : 50, 50])).rows[0].id;
  owner = await add('owner', null, 'בעלות לשמירה כפולה'); school = await add('institution', owner, 'מוסד לדוגמה');
  user = await S.server.addUser({ full_name: 'דנה לדוגמה', modules: ['vat'] }); await S.server.root.query("insert into public.org_members(org_id,user_id,role,perms) values($1,$2,'staff',$3)", [school, user.id, '{"expenses":"write","upkeep":"write"}']);
  admin = { ...(await S.server.addUser({ role: 'admin' })), admin: true };
  p = await S.signIn(await S.context(), user); a = await S.signIn(await S.context(), admin);
});
after(async () => { if (S) await S.stop(); });

for (const [name, x] of Object.entries(FORMS)) {
  test(`${name}: pressed again, and only then the first one arrives`, async () => {
    const t = 'בדוי ' + ++seq, h = await cut(x, t); assert.equal(await x.count(t), 0); assert.equal(await x.q().inputValue(x.title), x.value ? x.value(t) : t);
    await x.q().click(x.b); assert.equal(await saved(x, t), 1); const [status, r] = await h.arrive(); assert.equal(status, 200); assert.equal(r.again, true); await h.arrive(); assert.equal(await x.count(t), 1);
    assert.deepEqual(await waiting(x.q()), []);
  });
  test(`${name}: the first one arrives after the list was read, and then pressed again`, async () => {
    const t = 'בדוי ' + ++seq, h = await cut(x, t); await h.arrive(); assert.equal(await x.count(t), 1); await x.q().click(x.b);
    await x.q().waitForFunction(() => sessionStorage.getItem('mosdit-saves').endsWith('{}}')); await S.settle(x.q()); assert.equal(await x.count(t), 1); assert.doesNotMatch((await x.q().locator('#main [role=alert]').allInnerTexts()).join(), /חיבור|נשמר/);
  });
  test(`${name}: changed before pressing again, and the first one is already there`, async () => {
    const t = 'בדוי ' + ++seq, t2 = 'בדוי ' + ++seq, h = await cut(x, t); await h.arrive(); await x.q().fill(x.title, x.value ? x.value(t2) : t2); await x.q().click(x.b);
    await shows(x.q(), x.error, /קודם כן נשמר.*לחיצה נוספת/); assert.deepEqual([await x.count(t), await x.count(t2)], [1, 0]); assert.equal(await x.q().inputValue(x.title), x.value ? x.value(t2) : t2);
    await x.q().click(x.b); assert.equal(await saved(x, t2), 1); await h.arrive(); assert.deepEqual([await x.count(t), await x.count(t2)], [1, 1]);
  });
}

test('the page is refreshed right after the cut: what was typed comes back, and it is saved once', async () => {
  for (const x of [FORMS['a call'], FORMS['a message']]) {
    const t = 'בדוי ' + ++seq, h = await cut(x, t); await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); await h.arrive();
    if (x === FORMS['a call']) { await S.show(p, 'upkeep'); await p.click('[data-t=repair]'); } else await S.show(p, 'support');
    await p.waitForSelector(x.title); assert.equal(await p.inputValue(x.title), t); await p.click(x.b); await p.waitForFunction(() => sessionStorage.getItem('mosdit-saves').endsWith('{}}')); assert.equal(await x.count(t), 1);
  }
});

test('the page is refreshed while the save is on its way', async () => {
  const x = FORMS['a call'], t = 'בדוי ' + ++seq; await x.go(t); let body; await p.route(ONCE, async r => { if (r.request().method() !== 'POST' || body) return r.fallback(); body = r.request(); });   // no answer at all
  await p.click(x.b); while (!body) await p.waitForTimeout(20); const send = [body.url(), body.postDataJSON(), body.headers().authorization];
  await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); await S.show(p, 'upkeep'); await p.click('[data-t=repair]'); assert.equal(await p.inputValue('#ft'), t);
  await p.click(x.b); assert.equal(await saved(x, t), 1); await S.server.answer('POST', ...send); assert.equal(await x.count(t), 1);
});

test('the same text on purpose is saved again, and a refused save can be corrected', async () => {
  const x = FORMS['a call'], t = 'בדוי ' + ++seq; for (const c of [1, 2]) { await x.go(t); await p.click(x.b); await S.settle(p); assert.equal(await saved(x, t), c); }
  const bad = await p.evaluate(o => Backend.reqSave(null, null, o, 'repair', { title: '' }, true).catch(e => e.message), school); assert.match(bad, /title missing/);
  const t2 = 'בדוי ' + ++seq; await x.go(t2); await p.click(x.b); assert.equal(await saved(x, t2), 1); assert.deepEqual(await waiting(p), []);
});

test('only random ids are kept in the tab, and another user does not get them', async () => {
  const x = FORMS['a message'], t = 'בדוי ' + ++seq, h = await cut(x, t), kept = JSON.parse(await ids(p)); assert.equal(kept.uid, user.id); assert.deepEqual(Object.keys(kept.k), ['support']);
  assert.match(JSON.stringify(kept.k), /^\{"support":\["[0-9a-f-]{36}",\d+\]\}$/); await h.arrive();
  const two = await S.server.addUser({ modules: ['vat'] }), q = await S.signIn(await S.context(), two); await q.evaluate(k => sessionStorage.setItem('mosdit-saves', k), JSON.stringify(kept));
  await q.reload(); await q.waitForSelector('#main h1'); await S.loaded(q); await q.evaluate(t => Backend.supportSend('idea', t), t); assert.equal(await x.count(t), 2); assert.equal(JSON.parse(await ids(q)).uid, two.id); await q.context().close();
});

test('a database without save-once.sql, and one from which it was removed while the page is open', async () => {
  const q = await S.signIn(await S.context(), user), send = t => q.evaluate(([o, t]) => Backend.reqSave(null, null, o, 'repair', { title: t }, true), [school, t]), calls = []; q.on('request', r => { if (r.method() === 'POST' && /rpc/.test(r.url())) calls.push(r.url().split('/').pop()); });
  const count = FORMS['a call'].count, [t1, t2, t3] = [0, 0, 0].map(() => 'בדוי ' + ++seq);
  assert.match(await send(t1), /^[0-9a-f-]{36}$/); S.server.absent.add('save_once');
  try {
    assert.match(await send(t2), /^[0-9a-f-]{36}$/); assert.match(await send(t3), /^[0-9a-f-]{36}$/); assert.deepEqual([await count(t1), await count(t2), await count(t3)], [1, 1, 1]);
    assert.deepEqual(calls.filter(c => /save/.test(c)), ['save_once', 'save_once', 'req_save', 'req_save'], 'asked once whether it is there'); assert.deepEqual(await waiting(q), []);
    const t = 'בדוי ' + ++seq;   // and each of the others, saved directly
    await a.evaluate(async ([o, t]) => { await Backend.supportSend('idea', t); await Backend.orgAddInstitution(o, t, '', ['upkeep']); await Backend.orgInvite(o, 'direct@example.test', { role: 'staff', title: '', perms: { upkeep: 'read' }, until: null });
      await Backend.adminSaveOrg({ kind: 'owner', parent: null, name: t, reg_no: '', code: '', modules: ['upkeep'], until: '2030-01-01', max_inst: 1, max_memb: 5, active: true }); }, [owner, t]);
    assert.equal(await FORMS['a message'].count(t), 1); assert.equal(await FORMS['an institution'].count(t), 2); assert.equal(await n("select count(*) n from public.org_invites where email='direct@example.test'"), 1);
  } finally { S.server.absent.delete('save_once'); }
  await q.context().close();
});

test('new encrypted cards: the same ids until an answer, and other ids for anything else', async () => {
  const got = []; let mode = 'cut'; await p.route('**/functions/v1/org-vault', async r => { const x = r.request(), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; if (x.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    got.push(x.postDataJSON().rows.map(y => y.key)); if (mode === 'cut') return r.abort('connectionreset'); return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{"rows":[]}' }); });
  const save = rows => p.evaluate(([org, rows]) => Backend.vaultCall({ action: 'save', module: 'team', org, rows }).then(() => 'saved', e => e.message), [school, rows]), twins = [{ data: { name: 'x' } }, { data: { name: 'x' } }];
  assert.equal(await save(twins), 'no answer'); await save([{ data: { name: 'y' } }]); mode = 'ok'; assert.equal(await save(twins), 'saved'); assert.equal(await save(twins), 'saved'); await save([{ id: 'a', rev: 1, data: { name: 'x' } }]);
  assert.deepEqual(got[2], got[0]); assert.equal(new Set([...got[0], ...got[1], ...got[3]]).size, 5); assert.deepEqual(got[4], [null].map(() => undefined)); await p.unroute('**/functions/v1/org-vault');
});
