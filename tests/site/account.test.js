/* The account page: nobody changes the password or removes the two-factor protection from an open computer without
   proving who they are, nobody is left outside of their own account, and the list of signed-in devices. */
'use strict';
const { test, before, after, afterEach } = require('node:test'), assert = require('assert/strict');
const H = require('./harness.js'), { CODE, MAIL_CODE, PASSWORD } = require('./supabase-stub.js');
const NEW = 'Another-password-77';
let S;
before(async () => { S = await H.open(); });
after(async () => { if (S) await S.stop(); });
afterEach(() => S.clean());

const count = async (table, u) => (await S.server.root.query(`select count(*)::int n from auth.${table} where user_id=$1`, [u.id])).rows[0].n;
const toast = p => p.locator('#toast').innerText();
const account = async (u, options) => { const c = await S.context(options), p = await S.signIn(c, u); await S.show(p, 'account'); return p; };
const newPassword = async (p, pw = NEW) => { await p.fill('#cp1', pw); await p.fill('#cp2', pw); await p.click('#cp button[type=submit]'); };
const until = (p, text) => p.waitForFunction(t => document.querySelector('#toast').textContent.includes(t), text);
const alert = (p, box, text) => p.waitForFunction(([b, t]) => { const e = document.querySelector(b + ' [role=alert]'); return e && e.textContent.includes(t); }, [box, text]);
const answer = async (p, box, v) => { await p.fill(box + ' [data-in] input', v); await p.click(box + ' [type=submit]'); };
async function connect(p, u) { // an authenticator app from the account page
  await p.click('#mfa-on'); await answer(p, '#mfa-box', u.factors.some(f => f.status === 'verified') ? CODE : u.password);
  await p.fill('#mfa-box .enroll input', CODE); await p.click('#mfa-box .enroll button');
  await p.waitForFunction(() => !document.querySelector('#mfa-box .enroll')); await S.settle(p);
}

test('password: asks for the current one, and signs the other devices out', async () => {
  const u = await S.server.addUser(), other = await account(u), p = await account(u); assert.equal(await count('sessions', u), 2);
  await newPassword(p); assert.equal(u.password, PASSWORD, 'nothing changed before the proof');
  await answer(p, '#cp-box', 'not-the-password-1'); await alert(p, '#cp-box', 'הסיסמה שגויה');
  assert.equal(u.password, PASSWORD); assert.equal(await p.locator('#app').isVisible(), true);
  await p.click('#cp-box [data-x]'); assert.equal(await p.locator('#cp-box form').count(), 0); assert.equal(u.password, PASSWORD);
  await newPassword(p); await answer(p, '#cp-box', PASSWORD); await until(p, 'הסיסמה עודכנה');
  assert.equal(u.password, NEW); assert.equal(u.sentCurrent, PASSWORD);
  assert.equal(await count('sessions', u), 1, 'the sign-in used for the proof and the other device are gone');
  assert.equal(await p.locator('#app').isVisible(), true, 'this device stays in');
  await other.evaluate(() => window.Backend.mySessions().catch(() => {}));
});

test('password: whoever forgot it uses a code from the mail', async () => {
  const u = await S.server.addUser(), p = await account(u);
  await newPassword(p); await p.click('#cp-box [data-mode]'); await p.click('#cp-box [type=submit]');
  await p.waitForSelector('#cp-box .code'); await answer(p, '#cp-box', '111111'); await alert(p, '#cp-box', 'הקוד שגוי'); assert.equal(u.password, PASSWORD);
  await answer(p, '#cp-box', MAIL_CODE); await until(p, 'הסיסמה עודכנה'); assert.equal(u.password, NEW); assert.equal(await count('sessions', u), 1);
});

test('two-factor: turning on, changing the password and turning off all need proof', async () => {
  const u = await S.server.addUser(), p = await account(u);
  await p.click('#mfa-on'); await p.waitForSelector('#mfa-box form'); assert.equal(u.factors.length, 0, 'no device before the proof'); await p.click('#mfa-box [data-x]');
  await connect(p, u); assert.equal(await count('mfa_factors', u), 1);
  await newPassword(p); assert.equal(await p.locator('#cp-box input[type=password]').count(), 0, 'the password alone is not accepted');
  await answer(p, '#cp-box', '999999'); await alert(p, '#cp-box', 'הקוד מהאפליקציה שגוי'); assert.equal(u.password, PASSWORD);
  await answer(p, '#cp-box', CODE); await until(p, 'הסיסמה עודכנה'); assert.equal(u.password, NEW);
  await p.click('#mfa-off'); await answer(p, '#mfa-box', '999999'); await alert(p, '#mfa-box', 'שגוי'); assert.equal(await count('mfa_factors', u), 1);
  await answer(p, '#mfa-box', CODE); await until(p, 'כובה'); assert.equal(await count('mfa_factors', u), 0);
});

test('admin: the last device cannot be removed, and a removal needs a code from a device that stays', async () => {
  const u = Object.assign(await S.server.addUser({ role: 'admin' }), { admin: true }), p = await account(u);
  assert.equal(await p.locator('#mfa-off, [data-rm]').count(), 0, 'one device: nothing to remove');
  await connect(p, u); assert.equal(await p.locator('[data-rm]').count(), 2);
  const [a, b] = u.factors; b.code = '222222';
  await p.click(`[data-rm="${a.id}"]`); await answer(p, '#mfa-box', CODE); await alert(p, '#mfa-box', 'שגוי'); assert.equal(u.factors.length, 2, 'the code of the device being removed is not enough');
  await answer(p, '#mfa-box', '222222'); await until(p, 'המכשיר הוסר'); assert.deepEqual(u.factors.map(f => f.id), [b.id]);
  await S.settle(p); assert.equal(await p.locator('[data-rm]').count(), 0); assert.equal(await p.locator('#app').isVisible(), true);
  /* removed meanwhile in another window: the only device left stays */
  await connect.call(null, p, { factors: [], password: '222222' }); const keep = u.factors[0].id;
  u.factors = u.factors.slice(0, 1); await p.click(`[data-rm="${keep}"]`); await until(p, 'השתנתה'); assert.equal(u.factors.length, 1);
  /* and signs in again with it */
  await p.click('#logout'); await p.waitForSelector('#v-login:not([hidden])'); await S.settle(p); await p.waitForFunction(() => window.turnstile.o); await p.fill('#li-email', u.email); await p.fill('#li-pass', PASSWORD); await p.click('#v-login button[type=submit]');
  await p.waitForSelector('#v-mfa:not([hidden])'); await p.fill('#mf-code', '222222'); await p.click('#v-mfa button[type=submit]'); await p.waitForSelector('#app:not([hidden])');
});

test('reset mail: works as before for someone who is outside, without another question', async () => {
  const u = await S.server.addUser(), c = await S.context(), p = await S.signIn(c, u);
  await p.goto('about:blank'); await p.goto(S.HOME + '#type=recovery'); await p.waitForSelector('#v-newpass:not([hidden])');
  await p.fill('#np-pass', NEW); await p.fill('#np-pass2', NEW); await p.click('#v-newpass button[type=submit]'); await p.waitForSelector('#app:not([hidden])'); assert.equal(u.password, NEW);
});

test('devices: the list, one out, and all the others out', async () => {
  const u = await S.server.addUser(), first = await account(u); await account(u); const p = await account(u, { viewport: { width: 320, height: 640 } });
  await p.waitForSelector('#devices li'); assert.equal(await p.locator('#devices li').count(), 3); assert.equal(await p.locator('#devices .pill').count(), 1);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= 320), true);
  await p.locator('#devices [data-end]').first().click(); await until(p, 'המכשיר נותק'); await S.settle(p); assert.equal(await count('sessions', u), 2);
  await p.click('#devices [data-others]'); await until(p, 'כל שאר'); await S.settle(p); assert.equal(await p.locator('#devices li').count(), 1); assert.equal(await count('sessions', u), 1);
  assert.equal(await p.locator('#app').isVisible(), true);
  await first.evaluate(() => { const k = Object.keys(localStorage).find(x => /auth-token/.test(x)), v = JSON.parse(localStorage[k]); v.expires_at = 1; localStorage[k] = JSON.stringify(v); });
  await first.reload(); await first.waitForSelector('#auth:not([hidden])');
});

test('devices: before the script was run, only "sign out everywhere" is offered', async () => {
  const u = await S.server.addUser();
  await S.server.root.query('alter function public.my_sessions() rename to my_sessions_off');
  try { const p = await account(u); await S.settle(p); assert.equal(await p.locator('#devices li').count(), 0); assert.equal(await p.locator('#all-out').count(), 1); }
  finally { await S.server.root.query('alter function public.my_sessions_off() rename to my_sessions'); }
});
