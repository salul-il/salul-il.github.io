/* A computer that woke up before its network did (M-142). The session ended while it slept, and the library could not get a new one, so
   for a minute it sends every request as a visitor. What is saved once the network is back is saved, and a session that is over at the
   server still ends. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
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
