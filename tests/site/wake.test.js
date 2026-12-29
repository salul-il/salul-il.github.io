/* A computer that woke up before its network did (M-142). The session ended while it slept, and the library could not get a new one, so
   for a minute it sends every request as a visitor. What is saved once the network is back is saved, and a session that is over at the
   server still ends. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js'), { PASSWORD } = require('./supabase-stub');
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) await S.stop(); });
const put = (p, key) => p.evaluate(key => Backend.put({ kind: 'task', key, src: 'self', name: 'דוגמה', done: false, ts: 1 }).then(() => 'saved', e => e.message), key);

for (const over of [false, true]) test('the network is back a moment after the computer woke up' + (over ? ', and the sign-in is over at the server' : ': the first save goes through, once'), async () => {
  let now = Date.now(); const c = await S.context({ at: new Date(now) }), p = await S.signIn(c, await S.server.addUser({ modules: all })); await S.show(p, 'dates');
  const at = ms => c.clock.setFixedTime(new Date(now += ms));
  let net = false, asked = 0; const sent = [];
  await c.route(/\/auth\/v1\/token\?grant_type=refresh_token/, async r => {
    if (!net) { await at(31e3); return r.abort(); }   // the library stops trying after half a minute
    asked++; return over ? r.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"code":"refresh_token_not_found","message":"Invalid Refresh Token"}' }) : r.fallback();
  });
  await c.route(/\/rest\/v1\//, r => net ? r.fallback() : r.abort());
  c.on('response', r => { if (net && /\/rest\/v1\/items/.test(r.url()) && r.request().method() === 'POST') sent.push(r.status()); });
  for (let i = 0; i < 3; i++) { await at(20.5 * 6e4); await p.keyboard.press('Shift'); }   // someone works, up to the moment that the lid is closed
  assert.match(await put(p, 'w0'), /fetch|load failed/i, 'no network');
  net = true; const said = await put(p, 'w1');
  if (over) { assert.notEqual(said, 'saved'); await p.waitForSelector('#app', { state: 'hidden' }); assert.equal(await p.locator('#v-login').isVisible(), true); }
  else {
    assert.equal(said, 'saved'); assert.equal(await p.locator('#app').isVisible(), true); assert.equal(sent.filter(x => x < 300).length, 1, 'saved once');
    assert.deepEqual((await p.evaluate(() => Backend.list())).filter(x => /^w/.test(x.key)).map(x => x.key), ['w1']);
  }
  assert.equal(asked, 1, 'one new session is asked for'); S.problems.splice(0, S.problems.length, ...S.problems.filter(x => !/Failed to load resource|Cross-Origin Request Blocked|access control checks/.test(x))); S.clean(); await c.close();
});

test('a visitor who is refused is not sent again', async () => {
  const c = await S.context(), p = await c.newPage(); let n = 0; await p.goto(S.HOME); await p.waitForSelector('#v-login:not([hidden])');
  c.on('request', r => { if (/\/rest\/v1\/items/.test(r.url()) && r.method() === 'POST') n++; });
  assert.notEqual(await put(p, 'v'), 'saved'); assert.ok(n < 2); await c.close();
});
test('what one user sent as a visitor is not sent again for the next user of the page', async () => {
  const c = await S.context({ realClock: true }), a = await S.server.addUser({ modules: all }), b = await S.server.addUser({ modules: all }), p = await S.signIn(c, a);
  let go, came; const free = new Promise(r => { go = r; }), asked = new Promise(r => { came = r; }), auth = [];
  await c.route(/rpc\/submit_setup_request/, async r => { if (r.request().method() === 'OPTIONS') return r.fallback(); auth.push(r.request().headers().authorization); if (auth.length === 1) { came(); await free; return r.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"code":"42501","message":"permission denied for function submit_setup_request"}' }); } return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: 'null' }); });
  await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#v-login:not([hidden])'); await S.settle(p);
  await p.evaluate(() => { window.late = Backend.submitSetupRequest([{ name: 'של הראשון' }]).then(() => 'sent', e => e.message); }); await asked;
  await p.waitForFunction(() => window.turnstile.o); await p.fill('#li-email', b.email); await p.fill('#li-pass', PASSWORD); await p.click('#v-login button[type=submit]'); await p.waitForSelector('#app:not([hidden])'); await S.loaded(p); await S.settle(p); go(); const said = await p.evaluate(() => window.late);
  assert.equal(auth.length, 1, said); await c.close();
});
/* the real clock, for the tries of the library */
test('a computer that woke up after the quiet time, without a network, locks at once', async () => {
  const c = await S.context({ realClock: true }), p = await S.signIn(c, await S.server.addUser({ modules: all })); await S.show(p, 'dates');
  await c.route(/\/auth\/v1\//, r => r.request().method() === 'OPTIONS' ? r.fallback() : r.abort());
  await p.evaluate(() => { const D = Date.now.bind(Date); Date.now = () => D() + 3 * 36e5; }); const t = Date.now(); await p.keyboard.press('Shift');
  await p.waitForSelector('#v-login:not([hidden])', { timeout: 90000 }); assert.ok(Date.now() - t < 3000, 'locked after ' + (Date.now() - t)); await c.close();
});
