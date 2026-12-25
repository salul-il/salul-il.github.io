/* A token that the server says has ended is replaced once (backend.js, again). While it is on its way another tab may replace it too,
   sign out, or sign in to another account: whatever is there afterwards stays. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) await S.stop(); });
const user = (o = {}) => S.server.addUser({ modules: all, ...o });
const sess = p => p.evaluate(() => Object.entries(localStorage).filter(x => /^sb-.*auth-token$/.test(x[0])));
/* a session of this user, taken from another browser */
async function pass(u, first) { const c = await S.context({ realClock: true }), p = first ? await first(c) : await S.signIn(c, u), x = await sess(p); await c.close(); return x; }
const swap = async (c, l) => { const t = await c.newPage(); await t.route('**/*', r => r.fulfill({ contentType: 'text/html', body: '<p>' })); await t.goto(S.HOME); await t.evaluate(l => l.forEach(([k, v]) => localStorage.setItem(k, v)), l); return t; };
const isOpen = (p, u) => p.waitForFunction(m => document.querySelector('#whoName').textContent === m && !document.querySelector('#app').hidden && document.querySelector('#main h1'), u.email);
const cors = { 'access-control-allow-origin': '*' };
const tokenOf = r => r.request().headers().authorization;
/* the server refuses every token that was there before: exactly what PostgREST answers */
async function ended(c, p) {
  await p.waitForTimeout(1200); /* the stand-in gives the same token twice within one second */
  const old = 'Bearer ' + JSON.parse((await sess(p))[0][1]).access_token, n = { refused: 0, passed: [] };
  await c.route(/\/rest\/v1\//, r => { const q = r.request(); if (q.method() === 'OPTIONS') return r.fallback();
    if (tokenOf(r) === old) { n.refused++; return r.fulfill({ status: 401, headers: cors, contentType: 'application/json', body: '{"code":"PGRST303","details":null,"hint":null,"message":"JWT expired"}' }); }
    n.passed.push(q.method() + ' ' + new URL(q.url()).pathname); return r.fallback(); });
  return n;
}
const put = (p, key) => p.evaluate(k => Backend.put({ kind: 'task', key: k, src: 'self', name: 'דוגמה', done: false, ts: 1 }).then(() => 'saved', e => 'failed ' + (e.message || e.code)), key);
const rows = async u => (await S.server.root.query('select key from public.items where user_id=$1 order by key', [u.id])).rows.map(r => r.key);


test('two tabs ask for a new token at the same moment, and one answer is slower: nobody is thrown out, and both saves are kept', async () => {
  const a = await user(), c = await S.context({ realClock: true }), p = await S.signIn(c, a), q = await c.newPage(); await q.goto(S.HOME); await isOpen(q, a); await S.loaded(q); await ended(c, p); let k = 0;
  await c.route(/grant_type=refresh_token/, async r => { if (r.request().method() !== 'OPTIONS') await new Promise(d => setTimeout(d, 300 + 1200 * k++)); return r.fallback(); });
  const said = await Promise.all([put(p, 'p'), put(q, 'q')]); await p.waitForTimeout(700); console.log('asked', k, JSON.stringify(said));
  for (const x of [p, q]) assert.equal(await x.locator('#app').isVisible(), true, 'still in'); assert.equal((await sess(p)).length, 1); assert.deepEqual(said, ['saved', 'saved']); assert.deepEqual(await rows(a), ['p', 'q']); await c.close();
});

test('sign-out, and another account, while the new token is on its way', async () => {
  const a = await user(), b = await user(), pb = await pass(b), c = await S.context({ realClock: true }), p = await S.signIn(c, a); await ended(c, p);
  await c.route(/grant_type=refresh_token/, async r => { if (r.request().method() !== 'OPTIONS') await new Promise(k => setTimeout(k, 1200)); return r.fallback(); });
  const w = put(p, 'late'); await p.waitForTimeout(200); await p.click('#logout'); assert.match(await w, /^failed/); await p.waitForTimeout(1500);
  assert.equal(await p.locator('#app').isHidden(), true, 'signed out stays signed out'); assert.equal((await sess(p)).length, 0);
  await swap(c, pb); await isOpen(p, b); assert.deepEqual(await rows(b), []); await c.close();
  const pb2 = await pass(b), c2 = await S.context({ realClock: true }), p2 = await S.signIn(c2, a); await ended(c2, p2); await c2.route(/grant_type=refresh_token/, async r => { if (r.request().method() !== 'OPTIONS') await new Promise(k => setTimeout(k, 1200)); return r.fallback(); });
  const w2 = put(p2, 'late2'); await p2.waitForTimeout(200); await swap(c2, pb2); assert.match(await w2, /^failed/); await p2.waitForTimeout(2500);
  const who = JSON.parse((await sess(p2))[0][1]).user.id, seen = await p2.locator('#whoName').textContent();
  assert.equal(who, b.id); assert.equal(seen, b.email, 'the screen and the session are of the same account'); assert.ok(!(await rows(b)).includes('late2'), 'a write of the first is not in the second'); await c2.close();
});

test('no errors, and no request to another site', () => S.clean());
