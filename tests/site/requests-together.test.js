/* One request in three windows at once: the person who asks, the owner who approves, and the person who pays.
   Each has their own browser, and the database is the real one from supabase/. What two connections do at the same moment inside the
   database is checked in supabase/tests/requests_together_test.py; here it is what each of them sees, and a connection that is cut. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), H = require('./harness.js'), { CODE, PASSWORD } = require('./supabase-stub.js');
let S, school, asker, owner, payer, A, B, C, n = 0;   // A asks, B approves, C pays
const q = async (...a) => (await S.server.root.query(...a)).rows, one = async (...a) => (await q(...a))[0];
const RPC = f => new RegExp(`/rest/v1/rpc/(${f === 'req_save' ? 'req_save|save_once' : f})$`);   // a new request goes through save_once when it is installed

async function signIn(user) {
  if (user !== owner) return S.signIn(await S.context(), user);
  const f = { id: require('crypto').randomUUID(), friendly_name: 'x', factor_type: 'totp', status: 'verified', created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  user.factors.push(f); await q("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified')", [f.id, user.id]);
  const p = await (await S.context()).newPage(); await p.goto(S.HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o);
  await p.fill('#li-email', user.email); await p.fill('#li-pass', PASSWORD); await p.click('#v-login button[type=submit]');
  await p.fill('#v-mfa input', CODE); await p.click('#v-mfa button[type=submit]'); await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1'); await S.loaded(p); return p;
}
/* the answer never arrives. done: whether the server did what was asked */
const cut = (p, f, done, times = 1) => p.route(RPC(f), async r => { if (r.request().method() === 'POST' && done) { const x = r.request(); await S.server.answer('POST', x.url(), x.postDataJSON(), x.headers().authorization); } return r.request().method() === 'OPTIONS' ? r.fallback() : r.abort(); }, { times });
const offline = async p => { for (const f of ['req_list', 'req_save', 'req_act']) await cut(p, f, false, 1000); }, online = p => p.unroute(/./).catch(() => {}).then(async () => { for (const f of ['req_list', 'req_save', 'req_act']) await p.unroute(RPC(f)); });
const tab = async (p, t, id = 'expenses') => { await S.show(p, id); await p.click(`[data-t=${t}]`); await S.settle(p); };
const item = (p, title) => p.locator('#rb .urow').filter({ hasText: title });
const press = async (p, title, a) => { await item(p, title).locator(`[data-a=${a}]`).click(); if (a === 'approve') await item(p, title).locator('.ask button').first().click(); };
const shows = (p, sel, re) => p.waitForFunction(([s, r]) => [...document.querySelectorAll(s)].some(e => new RegExp(r).test(e.textContent)), [sel, re.source], { timeout: 6000 }).catch(async () => assert.fail(`${sel} does not show ${re}: ${(await p.locator(sel).allTextContents()).join(' | ').slice(0, 900)}`));
const now = t => one("select id,status,rev,amount::float amount from public.org_requests where data->>'title'=$1 and org_id=$2 order by created_at desc", [t, school]);
const steps = async t => (await q("select action from public.org_request_steps s join public.org_requests r on r.id=s.request_id where r.data->>'title'=$1 and r.org_id=$2 order by s.id", [t, school])).map(x => x.action).join(' ');
const many = async t => +(await one("select count(*) c from public.org_requests where data->>'title'=$1 and org_id=$2", [t, school])).c;
async function fill(p, title, amount, more = {}) {
  await p.fill('#ft', title); await p.fill('#fs', 'ספק לדוגמה'); await p.fill('#fv', String(amount)); await p.selectOption('#fk', 'invoice'); await p.fill('#fx', more.doc || 'd' + ++n);
}
const send = p => p.click('#rf [data-send]');
/* an expense that waits for approval, sent from the form */
async function expense(title, amount) { await tab(A, 'expense'); await fill(A, title, amount); await send(A); await shows(A, '#rl', new RegExp(title)); }
const direct = (p, f, ...a) => p.evaluate(([f, a]) => Backend[f](...a).then(() => 'done', e => e.message), [f, a]);

before(async () => {
  S = await H.open(); const add = async (kind, parent, name) => (await one('insert into public.orgs(kind,parent,name,modules,license_until) values($1,$2,$3,$4,$5) returning id', [kind, parent, name, ['expenses', 'upkeep'], parent ? null : '2099-01-01'])).id;
  const top = await add('owner', null, 'בעלות לדוגמה'); school = await add('institution', top, 'מוסד לדוגמה');
  const person = async (name, org, role, perms) => { const u = await S.server.addUser({ full_name: name, modules: [] }, { full_name: name }); await q('insert into public.org_members(org_id,user_id,role,perms) values($1,$2,$3,$4)', [org, u.id, role, JSON.stringify(perms)]); return u; };
  asker = await person('דנה לדוגמה', school, 'staff', { expenses: 'write', upkeep: 'write' }); owner = await person('אורי לדוגמה', top, 'manager', {}); payer = await person('גיל לדוגמה', top, 'staff', { expenses: 'write' });
  [A, B, C] = await Promise.all([asker, owner, payer].map(signIn));
});
after(() => S.stop());

test('from the request to the payment, in three windows', async () => {
  await expense('מסלול מלא', 120); await tab(B, 'wait'); await press(B, 'מסלול מלא', 'approve'); await B.waitForSelector('#rb .empty');
  await tab(C, 'pay'); await press(C, 'מסלול מלא', 'pay'); await shows(C, '#rb', /שולם ב-/);
  assert.equal(await steps('מסלול מלא'), 'submit approve pay'); await tab(A, 'expense'); assert.match(await item(A, 'מסלול מלא').innerText(), /שולמה/);
});

test('a change while the approver looks at the older one: not approved, and the new amount is shown', async () => {
  await expense('שינוי לפני אישור', 100); await tab(B, 'wait');
  await item(A, 'שינוי לפני אישור').locator('[data-a=edit]').click(); await A.fill('#fv', '900'); await send(A); await shows(A, '#rl', /900/);
  await press(B, 'שינוי לפני אישור', 'approve'); await shows(B, '#rb [data-tell]', /השתנתה בינתיים/); assert.match(await item(B, 'שינוי לפני אישור').innerText(), /900/);
  assert.equal((await now('שינוי לפני אישור')).status, 'submitted'); await press(B, 'שינוי לפני אישור', 'approve'); await shows(B, '#rb', /אין בקשות/); assert.equal((await now('שינוי לפני אישור')).amount, 900);
});

test('an approval while the form of the change is open: what was typed stays, and nothing is changed', async () => {
  await expense('אישור בזמן עריכה', 100); await tab(B, 'wait');
  await item(A, 'אישור בזמן עריכה').locator('[data-a=edit]').click(); await A.fill('#fv', '777'); await press(B, 'אישור בזמן עריכה', 'approve'); await shows(B, '#rb', /אין בקשות/);
  await send(A); await shows(A, '#fz', /לא נשמר, כי הבקשה כבר במצב „אושרה” \(אושרה, אורי לדוגמה/); assert.equal(await A.inputValue('#fv'), '777'); assert.match(await item(A, 'אישור בזמן עריכה').innerText(), /אושרה/);
  await send(A); await shows(A, '#fz', /כבר במצב „אושרה”/); assert.deepEqual([(await now('אישור בזמן עריכה')).amount, await steps('אישור בזמן עריכה')], [100, 'submit approve']);
  await A.click('#fe');
});

test('returned while the form of the change is open: told what happened, and a second press saves', async () => {
  await expense('הוחזרה בזמן עריכה', 100); await tab(B, 'wait'); await item(A, 'הוחזרה בזמן עריכה').locator('[data-a=edit]').click(); await A.fill('#fv', '555');
  await item(B, 'הוחזרה בזמן עריכה').locator('[data-n]').fill('חסר פירוט'); await press(B, 'הוחזרה בזמן עריכה', 'return'); await shows(B, '#rb', /אין בקשות/);
  await send(A); await shows(A, '#fz', /עוד לא נשמר.*הוחזרה לתיקון, אורי לדוגמה/); assert.match(await item(A, 'הוחזרה בזמן עריכה').textContent(), /חסר פירוט/); assert.equal((await now('הוחזרה בזמן עריכה')).amount, 100);
  await send(A); await A.waitForSelector('#fe', { state: 'detached' }); assert.equal((await now('הוחזרה בזמן עריכה')).amount, 555);
});

test('two windows of the approver, and two people who pay: once', async () => {
  await expense('אישור כפול', 60); await tab(B, 'wait'); const B2 = await B.context().newPage(); await B2.goto(S.HOME); await B2.waitForSelector('#main h1'); await S.loaded(B2); await tab(B2, 'wait'); await tab(C, 'expense');
  await press(B, 'אישור כפול', 'approve'); await item(B, 'אישור כפול').waitFor({ state: 'detached' }); await press(B2, 'אישור כפול', 'approve'); await shows(B2, '#rb [data-tell]', /אישור כפול: הבקשה השתנתה/); await B2.close();
  await tab(B, 'pay'); await tab(C, 'pay'); await press(B, 'אישור כפול', 'pay'); await shows(B, '#rb', /שולם ב-/); await press(C, 'אישור כפול', 'pay'); await shows(C, '#rb [data-tell]', /השתנתה בינתיים/);
  assert.equal(await steps('אישור כפול'), 'submit approve pay');
});

test('the approval is taken back while the list of payments is open: it is not copied and not marked as paid', async () => {
  await expense('אישור שבוטל', 5000); await expense('אישור שנשאר', 40); await tab(B, 'wait'); for (const t of ['אישור שבוטל', 'אישור שנשאר']) { await press(B, t, 'approve'); await item(B, t).waitFor({ state: 'detached' }); }
  await tab(C, 'pay'); await tab(B, 'expense'); await item(B, 'אישור שבוטל').locator('[data-n]').fill('לבדוק'); await press(B, 'אישור שבוטל', 'return'); await shows(B, '#rl', /הוחזרה לתיקון/);
  const others = await C.locator('#rb .urow').count() - 2;
  await C.click('#ra'); await shows(C, '#rb [data-tell]', /הועתק.*תשלום אחד לא הועתק, כי הוא כבר לא מחכה לתשלום/); assert.equal(await item(C, 'אישור שבוטל').count(), 0);
  const month = await C.evaluate(() => MosditPayments.month().slice()).catch(() => null); if (Array.isArray(month)) assert.equal(month.length, others + 1);
  const r = await now('אישור שבוטל'); assert.match(await direct(C, 'reqAct', r.id, r.rev, 'pay', '', { paid_on: '2026-12-01' }), /locked/);
});

test('a permission that was removed closes the open window at the next step, also directly', async () => {
  await expense('הרשאה שהוסרה', 70); await tab(B, 'wait'); await press(B, 'הרשאה שהוסרה', 'approve'); await tab(C, 'pay'); const r = await now('הרשאה שהוסרה');
  await q("update public.org_members set valid_until=public.today_il()-1 where user_id=$1", [payer.id]);
  await press(C, 'הרשאה שהוסרה', 'pay'); await shows(C, '#rq', /אין לך הרשאה/); assert.equal(await C.locator('#rq .urow').count(), 0); assert.match(await direct(C, 'reqAct', r.id, r.rev, 'pay', '', { paid_on: '2026-12-01' }), /not allowed/); assert.match(await direct(C, 'reqList', 'expenses'), /not allowed/);
  await q("update public.org_members set valid_until=null, perms='{\"expenses\":\"read\"}' where user_id=$1", [payer.id]); assert.match(await direct(C, 'reqAct', r.id, r.rev, 'pay', '', { paid_on: '2026-12-01' }), /not allowed/);
  await q("update public.org_members set perms='{\"expenses\":\"write\"}' where user_id=$1", [payer.id]);
  await tab(A, 'expense'); await fill(A, 'אחרי הסרה', 10); await q("update public.org_members set perms='{\"expenses\":\"read\"}' where user_id=$1", [asker.id]); await send(A); await shows(A, '#fz', /אין לך הרשאה/); assert.equal(await A.inputValue('#ft'), 'אחרי הסרה'); assert.equal(await many('אחרי הסרה'), 0);
  await q("update public.org_members set perms='{\"expenses\":\"write\",\"upkeep\":\"write\"}' where user_id=$1", [asker.id]); await send(A); await shows(A, '#rl', /אחרי הסרה/);
  assert.equal((await now('הרשאה שהוסרה')).status, 'approved');
});

test('the answer to an approval and to a payment is lost: shown as done, once', async () => {
  await expense('תשובה שאבדה', 80); await tab(B, 'wait'); await cut(B, 'req_act', true); await press(B, 'תשובה שאבדה', 'approve'); await item(B, 'תשובה שאבדה').waitFor({ state: 'detached' }); assert.equal(await B.locator('[data-tell]').count(), 0);
  await tab(C, 'pay'); await offline(C); await press(C, 'תשובה שאבדה', 'pay'); await shows(C, '#rb [data-tell]', /לא ידוע אם הפעולה נקלטה/); assert.equal((await now('תשובה שאבדה')).status, 'approved');
  await online(C); await cut(C, 'req_act', true); await cut(C, 'req_list', false); await press(C, 'תשובה שאבדה', 'pay'); await shows(C, '#rb [data-tell]', /לא ידוע אם הפעולה נקלטה/); assert.equal((await now('תשובה שאבדה')).status, 'paid');
  await press(C, 'תשובה שאבדה', 'pay'); await shows(C, '#rb table', /תשובה שאבדה/); assert.equal(await C.locator('[data-tell]').count(), 0); assert.equal(await steps('תשובה שאבדה'), 'submit approve pay');
});

test('a step that did not reach the server is said not to be done', async () => {
  await expense('לא הגיע', 81); await tab(B, 'wait'); await cut(B, 'req_act', false); await press(B, 'לא הגיע', 'approve'); await shows(B, '#rb [data-tell]', /אין חיבור לשרת/); assert.equal((await now('לא הגיע')).status, 'submitted');
  /* somebody else's step in the meantime is not taken for mine */
  await B.locator('#ba').count(); const r = await now('לא הגיע'); assert.equal(await direct(A, 'reqAct', r.id, r.rev, 'cancel', '', {}), 'done'); await press(B, 'לא הגיע', 'approve'); await shows(B, '#rb [data-tell]', /לא הגיע: הבקשה השתנתה/);
});

test('several approvals at once, and one answer is lost', async () => {
  await expense('כמה א', 11); await expense('כמה ב', 12); await expense('כמה ג', 13); await tab(B, 'wait'); const r = await now('כמה ג'); await direct(A, 'reqAct', r.id, r.rev, 'cancel', '', {});
  for (const t of ['כמה א', 'כמה ב', 'כמה ג']) await item(B, t).locator('[data-pick]').check();
  await cut(B, 'req_act', true); await B.click('#bg'); await B.click('#bg'); await shows(B, '#rb .msg', /לא אושרו: כמה ג: הבקשה השתנתה/); assert.doesNotMatch(await B.locator('#rb .msg').first().innerText(), /כמה [אב]/);
  assert.deepEqual([(await now('כמה א')).status, (await now('כמה ב')).status, (await now('כמה ג')).status], ['approved', 'approved', 'cancelled']);
});

test('the answer to a new request is lost: it is not saved twice', async () => {
  await tab(A, 'repair', 'upkeep'); await A.fill('#ft', 'ברז  דולף'); await A.fill('#fl', 'חדר 4'); await cut(A, 'req_save', true); await A.click('#rf button[type=submit]'); await shows(A, '#rl', /ברז  דולף/); assert.equal(await many('ברז  דולף'), 1); assert.equal(await A.inputValue('#ft'), '');
  /* and when the list cannot be read either: the next press asks the list first */
  await A.fill('#ft', 'חלון שבור'); await cut(A, 'req_save', true); await cut(A, 'req_list', false); await A.click('#rf button[type=submit]'); await shows(A, '#fz', /לא ידוע אם הפעולה נקלטה/); assert.equal(await A.inputValue('#ft'), 'חלון שבור');
  await A.click('#rf button[type=submit]'); await shows(A, '#rl', /חלון שבור/); assert.equal(await many('חלון שבור'), 1);
  /* what was sent before was saved, and the form says something else now */
  await A.fill('#ft', 'מנורה'); await cut(A, 'req_save', true); await cut(A, 'req_list', false); await A.click('#rf button[type=submit]'); await shows(A, '#fz', /לא ידוע/); await A.fill('#ft', 'מנורה בכניסה'); await A.click('#rf button[type=submit]');
  await shows(A, '#fz', /כן נשמרה/); assert.equal(await many('מנורה בכניסה'), 0); await A.click('#rf button[type=submit]'); await shows(A, '#rl', /מנורה בכניסה/); assert.deepEqual([await many('מנורה'), await many('מנורה בכניסה')], [1, 1]);
  /* nothing reached the server: sent once when the connection is back */
  await A.fill('#ft', 'דלת'); await offline(A); await A.click('#rf button[type=submit]'); await shows(A, '#fz', /לא ידוע/); await A.click('#rf button[type=submit]'); await shows(A, '#fz', /לא ידוע/); await online(A); await A.click('#rf button[type=submit]'); await shows(A, '#rl', /דלת/); assert.equal(await many('דלת'), 1);
  /* two equal requests on purpose are still two */
  await A.fill('#ft', 'דלת'); await A.click('#rf button[type=submit]'); await A.waitForFunction(() => document.querySelector('#ft').value === ''); assert.equal(await many('דלת'), 2);
});

test('an activity with items: a lost answer is recognised, and so is a lost change', async () => {
  await tab(A, 'activity'); await A.fill('#ft', 'טיול'); await A.fill('#fi [data-c=name]', 'אוטובוס'); await A.fill('#fi [data-c=plan]', '1,250.50'); await cut(A, 'req_save', true); await A.click('#rf button[type=submit]'); await shows(A, '#rl', /טיול/); assert.equal(await many('טיול'), 1);
  await item(A, 'טיול').locator('[data-a=edit]').click(); await A.fill('#fi [data-c=plan]', '1300'); await cut(A, 'req_save', true); await cut(A, 'req_list', false); await A.click('#rf button[type=submit]'); await shows(A, '#fz', /לא ידוע/); await A.click('#rf button[type=submit]');
  await A.waitForSelector('#fe', { state: 'detached' }); assert.deepEqual([(await now('טיול')).amount, await steps('טיול')], [1300, 'submit change']);
});

test('the list could not be read after a step: the old one stays with a warning, and a button to try again', async () => {
  await expense('רשימה ישנה', 90); await tab(B, 'wait'); await cut(B, 'req_list', false); await press(B, 'רשימה ישנה', 'approve'); await shows(B, '.rqold', /הרשימה לא עודכנה/); assert.equal((await now('רשימה ישנה')).status, 'approved');
  await B.click('[data-again]'); await item(B, 'רשימה ישנה').waitFor({ state: 'detached' }); assert.equal(await B.locator('.rqold').count(), 0);
  await S.show(B, 'vat'); await cut(B, 'req_list', false); await S.show(B, 'expenses'); await shows(B, '#rq', /אין חיבור לשרת/); await B.click('[data-again]'); await B.waitForSelector('#rb');
});

test('nothing went wrong in the browser', () => {
  S.problems.splice(0, S.problems.length, ...S.problems.filter(x => !/Failed to load resource|NetworkError|Load failed|ERR_FAILED|Cross-Origin Request Blocked/.test(x))); S.clean();   // the connection was cut on purpose
});
