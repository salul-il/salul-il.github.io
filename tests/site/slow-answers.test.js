'use strict';
/* A server that answers late: the person has already gone on. What was asked before must not close or break what is there now. */
const test = require('node:test'), assert = require('node:assert/strict');
const { open } = require('./harness');
const { PASSWORD } = require('./supabase-stub');

let S;
test.before(async () => { S = await open(); });
test.after(async () => { if (S) await S.stop(); });

/* the answer to this request waits until the test lets it go. Returns: asked (a promise) and go(). body: the answer, instead of the server's */
async function hold(c, match, body) {
  let go, came; const free = new Promise(r => { go = r; }), asked = new Promise(r => { came = r; });
  await c.route(match, async r => { if (r.request().method() === 'OPTIONS') return r.fallback(); came(); await free;
    return body ? r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(body) }) : r.fallback(); });
  return { asked, go };
}

test('signed out and in again before the server answered the sign-out: the person stays in', async () => {
  const u = await S.server.addUser(), c = await S.context(), p = await S.signIn(c, u), out = await hold(c, x => x.pathname === '/auth/v1/logout');
  await p.evaluate(() => document.querySelector('#logout').click()); await out.asked;
  await p.waitForSelector('#v-login:not([hidden])'); await p.waitForFunction(() => window.turnstile.o);
  await p.fill('#li-email', u.email); await p.fill('#li-pass', PASSWORD); await p.click('#v-login button[type=submit]'); await p.waitForSelector('#app:not([hidden])'); await S.loaded(p); await S.settle(p);
  const answered = p.waitForResponse(r => /auth\/v1\/logout/.test(r.url()) && r.request().method() === 'POST'); out.go(); await answered; await S.settle(p);
  assert.ok(await p.locator('#app').isVisible(), 'the late answer did not close the system');
  /* and an ordinary sign-out still closes it */
  await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#v-login:not([hidden])'); await S.settle(p); assert.ok(await p.locator('#app').isHidden());
  await c.close();
});

test('the log of sign-ins: left before it arrived, nothing breaks', async () => {
  const u = Object.assign(await S.server.addUser({ role: 'admin' }), { admin: true }), c = await S.context(), p = await S.signIn(c, u);
  await S.show(p, 'admin'); const log = await hold(c, x => /admin_list_signins/.test(x.pathname), [{ id: 1, at: '2026-12-24T10:00:00Z', email: 'a@test.invalid', kind: 'signin', flags: [] }]);
  await p.evaluate(() => [...document.querySelectorAll('#main button')].find(b => /כניסות/.test(b.textContent)).click()); await log.asked;
  await p.click('#sback'); await p.waitForFunction(() => !document.querySelector('#slist'));
  const answered = p.waitForResponse(r => /admin_list_signins/.test(r.url())); log.go(); await answered; await S.settle(p); S.clean();                 // no error in the browser
  await c.close();
});
