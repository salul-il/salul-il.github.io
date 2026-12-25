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

/* fills the sign-in form of a user whose system does not open: S.signIn waits for one that does */
async function form(p, u) {
  await p.goto(S.HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o); await p.fill('#li-email', u.email); await p.fill('#li-pass', PASSWORD); await p.click('#v-login button[type=submit]');
}
const views = p => p.evaluate(() => [...document.querySelectorAll('.view:not([hidden])')].map(x => x.id).filter(x => x !== 'setup-box'));

test('signed out while the system still checks who signed in: the sign-in form, and not "no license yet"', async () => {
  const u = await S.server.addUser({ license_until: null }), c = await S.context(), p = await c.newPage(), orgs = await hold(c, x => x.pathname === '/rest/v1/rpc/org_state');
  await form(p, u); await orgs.asked; await p.evaluate(() => window.Backend.signOut());
  orgs.go(); await S.settle(p); await p.waitForSelector('#v-login:not([hidden])', { timeout: 5000 }); await S.settle(p);
  assert.deepEqual(await views(p), ['v-login']); assert.ok(await p.locator('#app').isHidden());
  await c.close();
});

for (const [name, profile, view] of [
  ['no license yet', { license_until: null }, 'v-pending'], ['the request waits for an approval', { status: 'pending', org_name: 'מוסד לדוגמה', license_until: null }, 'v-setup'],
  ['the details of the request', { status: 'pending', org_name: '', license_until: null }, 'v-signup'], ['two-factor of an admin', { role: 'admin' }, 'v-enroll'], ['the code of an admin', { role: 'admin', coded: true }, 'v-mfa']])
  test('signed out in another tab: this one goes back to the sign-in form (' + name + ')', async () => {
    const { coded, ...rest } = profile, u = await S.server.addUser(rest);
    if (coded) { const first = await S.context(); await S.signIn(first, { ...u, admin: true }); await first.close(); }   // turns two-factor on
    const c = await S.context(), p = await c.newPage(); await form(p, u); await p.waitForSelector(`#${view}:not([hidden])`); await S.settle(p);
    const other = await c.newPage(); await other.goto(S.HOME); await other.waitForSelector(`#${view}:not([hidden])`); await S.settle(other);
    await other.evaluate(() => window.Backend.signOut()); await p.waitForSelector('#v-login:not([hidden])', { timeout: 5000 }); await S.settle(p);
    assert.deepEqual(await views(p), ['v-login']); assert.ok(await p.locator('#su-out').isHidden());
    await c.close();
  });

/* the token is old and has to be renewed, and another tab wrote it. A real clock: the library tries for half a minute before it gives up */
test('no network when the session has to be renewed: the page of who signed in stays, with the code to scan', async () => {
  const u = await S.server.addUser({ role: 'admin' }), c = await S.context({ realClock: true }), p = await c.newPage(); await form(p, u); await p.waitForSelector('#v-enroll:not([hidden])'); await S.settle(p);
  await p.click('#en-start'); await p.waitForFunction(() => document.querySelector('#en-box').children.length); let tries = 0, last = 0;
  await c.route(x => x.pathname.endsWith('/auth/v1/token'), r => { tries++; last = Date.now(); return r.abort(); }); await c.route(S.HOME + 'blank.html', r => r.fulfill({ contentType: 'text/html', body: '<p>-' }));
  const o = await c.newPage(); await o.goto(S.HOME + 'blank.html');
  await o.evaluate(() => { const k = Object.keys(localStorage).find(x => /^sb-.+-auth-token$/.test(x)), s = JSON.parse(localStorage[k]); s.expires_at = Math.floor(Date.now() / 1000) - 60; localStorage.setItem(k, JSON.stringify(s)); });
  for (const end = Date.now() + 60000; Date.now() < end && !(tries > 5 && Date.now() - last > 15000);) await p.waitForTimeout(500);
  assert.ok(tries > 5); assert.ok(await p.locator('#v-enroll').isVisible()); assert.ok(await p.evaluate(() => document.querySelector('#en-box').children.length)); await c.close();
});

test('a link to a new password that waits for the code, and signed out in another tab: the next user is not asked for a new password', async () => {
  const a = await S.server.addUser({ role: 'admin' }), b = await S.server.addUser({ modules: ['budget'] }), first = await S.context(); await S.signIn(first, { ...a, admin: true }); await first.close();
  const c = await S.context(), q = await c.newPage(), p = await c.newPage(); await form(q, a); await q.waitForSelector('#v-mfa:not([hidden])');
  await p.goto(S.HOME + '#type=recovery'); await p.waitForSelector('#v-mfa:not([hidden])'); await S.settle(p); await q.evaluate(() => window.Backend.signOut()); await p.waitForSelector('#v-login:not([hidden])');
  await p.waitForFunction(() => window.turnstile && window.turnstile.o); await p.fill('#li-email', b.email); await p.fill('#li-pass', PASSWORD); await p.click('#v-login button[type=submit]');
  await p.waitForSelector('#app:not([hidden])', { timeout: 15000 }); await c.close();
});
