/* What waits for the user after a decision (supabase/requests-next.sql), in the list on the first screen: who is told, who is not,
   and that the line opens the right part of the screen. A asks, B approves and C pays, each in a browser of their own. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), H = require('./harness.js'), { CODE, PASSWORD } = require('./supabase-stub.js');
let S, school, asker, owner, payer, A, B, C, n = 0;   // A asks, B approves, C pays
const q = async (...a) => (await S.server.root.query(...a)).rows, one = async (...a) => (await q(...a))[0];

async function signIn(user) {
  if (user !== owner) return S.signIn(await S.context(), user);
  const f = { id: require('crypto').randomUUID(), friendly_name: 'x', factor_type: 'totp', status: 'verified', created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  user.factors.push(f); await q("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified')", [f.id, user.id]);
  const p = await (await S.context()).newPage(); await p.goto(S.HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o);
  await p.fill('#li-email', user.email); await p.fill('#li-pass', PASSWORD); await p.click('#v-login button[type=submit]');
  await p.fill('#v-mfa input', CODE); await p.click('#v-mfa button[type=submit]'); await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1'); await S.loaded(p); return p;
}
const tab = async (p, t, id = 'expenses') => { await S.show(p, id); await p.click(`[data-t=${t}]`); await S.settle(p); };
const item = (p, title) => p.locator('#rb .urow').filter({ hasText: title });
const press = async (p, title, a) => { await item(p, title).locator(`[data-a=${a}]`).click(); if (a === 'approve') await item(p, title).locator('.ask button').first().click(); };
const shows = (p, sel, re) => p.waitForFunction(([s, r]) => [...document.querySelectorAll(s)].some(e => new RegExp(r).test(e.textContent)), [sel, re.source], { timeout: 6000 }).catch(async () => assert.fail(`${sel} does not show ${re}: ${(await p.locator(sel).allTextContents()).join(' | ').slice(0, 900)}`));
const now = t => one("select id,status,rev,amount::float amount from public.org_requests where data->>'title'=$1 and org_id=$2 order by created_at desc", [t, school]);
async function fill(p, title, amount, more = {}) {
  await p.fill('#ft', title); await p.fill('#fs', 'ספק לדוגמה'); await p.fill('#fv', String(amount)); await p.selectOption('#fk', 'invoice'); await p.fill('#fx', more.doc || 'd' + ++n);
}
const send = p => p.click('#rf [data-send]');
/* an expense that waits for approval, sent from the form */
async function expense(title, amount) { await tab(A, 'expense'); await fill(A, title, amount); await send(A); await shows(A, '#rl', new RegExp(title)); }

before(async () => {
  S = await H.open(); const add = async (kind, parent, name) => (await one('insert into public.orgs(kind,parent,name,modules,license_until) values($1,$2,$3,$4,$5) returning id', [kind, parent, name, ['expenses', 'upkeep'], parent ? null : '2099-01-01'])).id;
  const top = await add('owner', null, 'בעלות לדוגמה'); school = await add('institution', top, 'מוסד לדוגמה');
  const person = async (name, org, role, perms) => { const u = await S.server.addUser({ full_name: name, modules: [] }, { full_name: name }); await q('insert into public.org_members(org_id,user_id,role,perms) values($1,$2,$3,$4)', [org, u.id, role, JSON.stringify(perms)]); return u; };
  asker = await person('דנה לדוגמה', school, 'staff', { expenses: 'write', upkeep: 'write' }); owner = await person('אורי לדוגמה', top, 'manager', {}); payer = await person('גיל לדוגמה', top, 'staff', { expenses: 'write' });
  [A, B, C] = await Promise.all([asker, owner, payer].map(signIn));
});
after(() => S.stop());

const line = async (p, id) => { await S.show(p, 'loan').catch(() => {}); await S.show(p, 'dashboard'); await S.settle(p); return (await p.locator(`#attn li:has(a[href="#${id}"])`).allInnerTexts()).map(x => x.replace(/\s+/g, ' ').trim()); };
/* a new entrance: what somebody else decided is asked for again */
const again = async (p, id) => { await p.reload(); await p.waitForSelector('#main h1'); await S.settle(p); return line(p, id); };
const open = async (p, id, re) => { await p.locator('#attn li', { hasText: re }).locator(`a[href="#${id}"]`).click(); await p.waitForSelector('#rb'); await S.settle(p); };

test('an expense that came back is on the first screen of whoever wrote it, and opens at the right place', async () => {
  assert.deepEqual(await line(A, 'expenses'), []); await expense('סוד של בקשה', 321); await tab(B, 'wait'); await item(B, 'סוד של בקשה').locator('[data-n]').fill('חסר מסמך'); await press(B, 'סוד של בקשה', 'return'); await shows(B, '#rb', /אין בקשות/);
  const l = await again(A, 'expenses'); assert.equal(l.length, 1); assert.match(l[0], /^מחכה לך.*: בקשה אחת הוחזרה אליך לתיקון$/); assert.doesNotMatch(l[0], /סוד|321|לדוגמה/);
  assert.deepEqual(await again(C, 'expenses'), [], 'nobody else is told'); assert.deepEqual(await line(B, 'expenses'), []);
  await tab(A, 'contract'); await line(A, 'expenses'); await open(A, 'expenses', /הוחזרה/); assert.equal(await A.locator('[data-t=expense]').getAttribute('aria-pressed'), 'true'); await item(A, 'סוד של בקשה').locator('[data-a=edit]').click(); await A.fill('#fv', '322'); await send(A); await shows(A, '#rl', /322/);
  assert.deepEqual(await line(A, 'expenses'), [], 'sent again, so it does not wait for the writer');
});

test('an approved payment waits on the first screen of whoever pays', async () => {
  const w = await again(B, 'expenses'); assert.match(w.join(), /בקשה אחת לאישור שלך/); await open(B, 'expenses', /לאישור שלך/); assert.equal(await B.locator('[data-t=wait]').getAttribute('aria-pressed'), 'true'); await press(B, 'סוד של בקשה', 'approve'); await shows(B, '#rb', /אין בקשות/);
  assert.deepEqual(await again(A, 'expenses'), [], 'the writer has nothing to do'); const l = await again(C, 'expenses'); assert.equal(l.length, 1); assert.match(l[0], /: תשלום אחד אושר ומחכה לביצוע$/);
  await expense('תשלום שני', 50); await tab(B, 'wait'); await press(B, 'תשלום שני', 'approve'); await shows(B, '#rb', /אין בקשות/);
  assert.match((await line(C, 'expenses'))[0], /תשלום אחד/, 'not asked again on every visit');
  await C.evaluate(() => { const now = Date.now; Date.now = () => now() + 6 * 6e4; }); assert.match((await line(C, 'expenses'))[0], /2 תשלומים אושרו ומחכים לביצוע/, 'after some minutes it is');
  await open(C, 'expenses', /תשלומים/); assert.equal(await C.locator('[data-t=pay]').getAttribute('aria-pressed'), 'true');
  for (const t of ['סוד של בקשה', 'תשלום שני']) { await press(C, t, 'pay'); await shows(C, '#toast', /שולמה/); await S.settle(C); } assert.deepEqual(await line(C, 'expenses'), []);
});

test('an order that was approved goes back to whoever asked for it', async () => {
  await tab(A, 'order', 'upkeep'); await A.fill('#fi [data-c=name]', 'טונר'); await A.click('#rf button[type=submit]'); await shows(A, '#rl', /טונר/); await again(B, 'upkeep'); await open(B, 'upkeep', /לאישור שלך/); await item(B, 'טונר').locator('[data-a=approve]').click(); await shows(B, '#rb', /אין בקשות/);
  assert.match((await again(A, 'upkeep')).join(), /: הזמנה אחת אושרה, ואפשר להזמין מהספק$/); assert.deepEqual(await line(B, 'upkeep'), []);
  await open(A, 'upkeep', /הזמנה אחת/); assert.equal(await A.locator('[data-t=order]').getAttribute('aria-pressed'), 'true'); await press(A, 'טונר', 'ordered'); await shows(A, '#toast', /הוזמנה/); await S.settle(A); assert.deepEqual(await line(A, 'upkeep'), []);
});

test('the first screen says it by itself: right after the page opened, and what came in during the visit', async () => {
  const now = (p, id) => p.locator(`#attn li:has(a[href="#${id}"])`).allInnerTexts();   // without going to another screen and back, which draws the list again
  await expense('מיד בכניסה', 90); await again(B, 'expenses'); await tab(B, 'wait'); await item(B, 'מיד בכניסה').locator('[data-n]').fill('חסר מסמך'); await press(B, 'מיד בכניסה', 'return'); await shows(B, '#rb', /אין בקשות/);
  await S.show(A, 'dashboard'); await A.reload(); await A.waitForSelector('#main h1'); await S.loaded(A); await S.settle(A);
  /* the sign-in is checked again while the first screen is drawn. It also happens by itself when a page opens, but not on every computer at the same moment */
  await A.evaluate(() => { window.MosditRequests.load(); window.MosditApp.route(); }); await S.settle(A); assert.match((await now(A, 'expenses')).join(), /בקשה אחת הוחזרה אליך לתיקון/);
  await line(B, 'expenses'); await expense('באמצע היום', 80); assert.deepEqual(await line(B, 'expenses'), [], 'not asked again on every visit');
  await B.evaluate(() => { const now = Date.now; Date.now = () => now() + 6 * 6e4; }); assert.match((await line(B, 'expenses')).join(), /בקשה אחת לאישור שלך/, 'after some minutes it is');
  await tab(B, 'wait'); await item(B, 'באמצע היום').locator('[data-n]').fill('x'); await press(B, 'באמצע היום', 'reject'); await shows(B, '#rb', /אין בקשות/);
  await tab(A, 'expense'); for (let i = 0; i < 2; i++) await item(A, 'מיד בכניסה').locator('[data-a=cancel]').click(); await S.settle(A);
});

test('a database without the new function: what waits for an approval is shown as before, and nothing else breaks', async () => {
  await expense('בלי הסקריפט', 70); S.server.absent.add('my_requests_next'); await S.show(A, 'dashboard');   // the requests screen itself counts what it shows
  assert.match((await again(B, 'expenses')).join(), /בקשה אחת לאישור שלך/); await tab(B, 'wait'); await item(B, 'בלי הסקריפט').locator('[data-n]').fill('x'); await press(B, 'בלי הסקריפט', 'return'); await shows(B, '#rb', /אין בקשות/);
  assert.deepEqual(await again(A, 'expenses'), []); assert.equal(await A.locator('.error, [role=alert]:visible').count(), 0); S.server.absent.delete('my_requests_next');
});

test('nothing went wrong in the browser', () => { S.problems.splice(0, S.problems.length, ...S.problems.filter(x => !/Failed to load resource/.test(x))); S.clean(); });   // the function that is not there
