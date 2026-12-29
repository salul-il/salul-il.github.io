/* The way of the first customer, from the request to join until the license ends and is renewed, as three people see it:
   the customer who manages an owner, the secretary invited by the customer (on a phone), and the system admin.
   Every step continues the one before it, so after a failure the rest are skipped. All the data is invented, on the local
   database only: mail is written to a table instead of being sent (supabase/tests/stub.sql), and the public registries are
   answered here. "Time passes" by moving the end date of the license, and not the clock. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), { devices } = require('playwright');
const H = require('./harness.js'), { CODE } = require('./supabase-stub.js');
const axe = require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const run = Math.random().toString(36).slice(2, 8), OWNER = 'רשת לדוגמה ' + run, SCHOOL = 'בית ספר לדוגמה ' + run, PASS = 'Example-pass-1';
const customer = { email: `owner-${run}@test.invalid`, first: 'דנה', last: 'לדוגמה', org: OWNER, role: 'מנכ״לית', phone: '050-0000001' };
const secretary = { email: `office-${run}@test.invalid`, first: 'נועם', last: 'לדוגמה', org: SCHOOL, role: 'מזכירות', phone: '050-0000002' };
let S, root, admin, broken, A, B, C;                      // pages: A the admin, B the customer, C the secretary

/* a step of the way. An error in the middle leaves nothing to check in the next ones */
const step = (name, fn) => test(name, async t => {
  if (broken) return t.skip('stopped at: ' + broken);
  try { await fn(); } catch (e) { broken = name; throw e; }
});
const one = async (sql, ...v) => (await root.query(sql, v)).rows[0];
const today = async (n = 0) => (await one('select public.today_il() + $1::int as d', n)).d;
const shown = d => d.split('-').reverse().join('/');
/* a row far down a long list has no text until it is on the screen (content-visibility in style.css) */
const text = async (p, s) => { await p.locator(s).first().scrollIntoViewIfNeeded().catch(() => 0); return (await p.locator(s).first().innerText()).replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim(); };
/* the answer of the server may arrive a moment later */
const shows = async (p, s, want) => {
  let v = '';
  for (let i = 0; i < 100; i++) { v = await p.locator(s).first().isVisible() ? await text(p, s) : '(not on the screen)'; if (want.test(v)) return v;
    if (!v) await p.locator(s).first().scrollIntoViewIfNeeded().catch(() => {});   // a list of more than 100 users writes only the rows that are on the screen
    await p.waitForTimeout(100); }
  assert.fail(`${s}: expected ${want}, the screen shows "${v}"`);
};
/* mail that would have been sent to an address, newest first */
const mail = async to => (await root.query(`select body->>'subject' s, body->>'htmlContent' html from net.sent
  where body->'to' @> jsonb_build_array(jsonb_build_object('email',$1::text)) order by id desc`, [to])).rows;
/* calls the server directly, as someone would who goes around the screens. Returns the refusal, or what came back */
const direct = (p, fn, ...a) => p.evaluate(async ([fn, a]) => { try { return { value: await window.Backend[fn](...a) }; } catch (e) { return { refused: e.message || e.code }; } }, [fn, a]);
const calc = topic => ({ kind: 'calc', key: 'direct-' + topic, topic, label: 'דוגמה', value: '1', detail: '', ts: 1 });

/* the screens on the way that screens.test.js does not reach: the same automatic accessibility check, and no sideways scroll */
const looked = async (p, name) => {
  if (!await p.evaluate(() => !!window.axe)) await p.evaluate(axe);
  const bad = await p.evaluate(async () => {
    const r = await window.axe.run({ exclude: ['#toast'] }, { resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }), d = document.documentElement;
    return [...r.violations.map(v => `${v.id}: ${v.nodes[0].html.slice(0, 140)}`), ...(d.scrollWidth > d.clientWidth ? ['scrolls sideways'] : [])];
  });
  assert.deepEqual(bad, [], name);
};

async function join(p, u) {
  await p.goto(S.HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o); await p.click('#tabs [data-v=signup]');
  await p.waitForFunction(() => document.activeElement.closest('#v-signup')); // the site moves to the first field a moment later, and would take the words typed before it
  for (const k of ['first', 'last', 'org', 'role', 'phone', 'email']) await p.fill('#su-' + k, u[k]);
  await p.fill('#su-pass', PASS); await p.fill('#su-pass2', PASS); await p.check('#su-ok'); await p.click('#v-signup button[type=submit]');
  await shows(p, '#amsg', /הבקשה נשלחה\. שלחנו מייל/);
}
async function signIn(p, u) {
  await p.goto(S.HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o);
  await p.fill('#li-email', u.email); await p.fill('#li-pass', PASS); await p.click('#v-login button[type=submit]');
}
const inside = async p => { await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1'); };
/* a new visit. The token of the earlier one is kept, as in a real browser */
const again = async p => { await p.goto(S.HOME + '#dashboard'); await p.reload(); };
const row = u => A.locator('.urow', { hasText: u.email });
/* what the secretary keeps without a personal license closes with the membership, also for someone who goes around the screens */
const closed = async () => {
  for (const f of ['list', 'supportList', 'contentList', 'logList']) assert.deepEqual((await direct(C, f)).value, [], f + ' must be empty');
  assert.ok((await direct(C, 'put', { kind: 'task', key: 'late', ts: 1 })).refused); assert.ok((await direct(C, 'supportSend', 'bug', 'after the end')).refused);
};
const screens = p => H.topics(p);
/* the admin's list, on everyone and not only those who wait */
const users = async () => { await S.show(A, 'admin'); await A.click('#af [data-f=all]'); };
const licenseEnds = d => root.query('update public.profiles set license_until=$1 where email=$2', [d, customer.email]);
const orgEnds = d => root.query('update public.orgs set license_until=$1 where name=$2', [d, OWNER]);

before(async () => {
  S = await H.open(); root = S.server.root;
  /* without these the database does not write any mail. The key is not a real one, and nothing is sent from here */
  await root.query(`insert into vault.secrets(name,secret) values('mosdit_brevo_api_key','example'),('mosdit_notify_sender','system@test.invalid'),('mosdit_site_url',$1)
    on conflict(name) do update set secret=excluded.secret`, [S.HOME]);
  admin = Object.assign(await S.server.addUser({ role: 'admin' }, { full_name: 'מנהל לדוגמה' }), { admin: true });
  A = await S.signIn(await S.context({ realClock: true }), admin);
  const cb = await S.context({ realClock: true });
  /* the public registries: one association and one school are known */
  await cb.route('https://data.gov.il/**', r => {
    const f = JSON.parse(new URL(r.request().url()).searchParams.get('filters')), known = { 'מספר עמותה': { 580000008: { 'מספר עמותה': 580000008, 'שם עמותה בעברית': OWNER, 'סטטוס עמותה': 'רשומה' } }, SEMEL_MOSAD: { 123456: { SEMEL_MOSAD: 123456, SHEM_MOSAD: SCHOOL } } };
    const [key, nos] = Object.entries(f)[0];
    return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, result: { records: nos.map(n => (known[key] || {})[n]).filter(Boolean) } }) });
  });
  await A.context().route('https://data.gov.il/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"success":false}' }));   // the registry does not answer the admin
  B = await cb.newPage(); C = await (await S.context({ realClock: true, ...devices['iPhone 13'], locale: 'he-IL' })).newPage();
});
after(async () => { if (S) await S.stop(); });

step('request to join: nothing opens before the address is verified, and the admin hears of it only then', async () => {
  await join(B, customer);
  const p = await one('select status, full_name, org_name, org_role, phone, license_until, modules from public.profiles where email=$1', customer.email);
  assert.deepEqual(p, { status: 'pending', full_name: 'דנה לדוגמה', org_name: OWNER, org_role: 'מנכ״לית', phone: '0500000001', license_until: null, modules: [] });
  assert.equal((await mail(admin.email)).length, 0, 'no notice about an address that was not verified');
  await signIn(B, { email: customer.email }); await shows(B, '#amsg', /צריך לאשר את כתובת המייל/);
  const link = await S.server.confirm(customer.email);
  assert.match((await mail(admin.email))[0].s, /בקשת הצטרפות חדשה.*דנה לדוגמה/);
  const other = await S.context({ realClock: true }), q = await other.newPage(); await q.goto(S.HOME + link);
  await shows(q, '#amsg', /אומתה, ואפשר להיכנס כאן/); assert.ok(await q.locator('#v-login').isVisible()); await other.close();   // the mail was opened on a phone
  await B.goto(S.HOME + link);                             // the browser that asked: the link also signs in
  await shows(B, '#setup-box h1', /העמותה או החברה/);
});

step('first-entry wizard: names come from the registry, a wrong number is refused, and the request is sent', async () => {
  await B.fill('#se-in', '580000009'); await B.click('#se-add button'); await shows(B, '#amsg', /580000009/); assert.equal(await B.locator('#setup-box li').count(), 0);
  await B.fill('#se-in', '580000008'); await B.click('#se-add button'); await shows(B, '#setup-box li', new RegExp(OWNER));
  await shows(B, '#setup-box', /data\.gov\.il/);   // the terms of the open data ask to name the source
  await B.click('#se-next'); await shows(B, '#setup-box h1', /המוסדות/); await shows(B, '#setup-box', /data\.gov\.il/);
  await B.fill('#se-in', '123456 654321'); await B.click('#se-add button'); await shows(B, '#setup-box li', new RegExp(SCHOOL));
  await B.fill('#setup-box [data-name]', 'גן לדוגמה');       // the second one is not in the registry: its name is typed
  await looked(B, 'wizard, institutions'); await B.click('#se-next'); await shows(B, '#setup-box', /2 מוסדות/); await looked(B, 'wizard, summary'); await B.click('#se-send');
  await shows(B, '#pe-title', /ממתינה לאישור/); await shows(B, '#pe-text', /מוסדות בבקשה: 2/); await looked(B, 'waiting for approval');
});

step('while waiting: no screen and no data, also when going around the screens', async () => {
  assert.ok(await B.locator('#app').isHidden());
  for (const [fn, ...a] of [['put', calc('vat')], ['adminListUsers'], ['addInstitution', { code: '1', name: 'x', amuta: '', amuta_name: '' }], ['exportStart', 'x', 1, 'download']]) {
    assert.ok((await direct(B, fn, ...a)).refused, fn + ' must be refused');
  }
  assert.deepEqual((await direct(B, 'list')).value, []);
});

step('the admin sees the request with its institutions, and approves it with a license', async () => {
  await S.show(A, 'admin'); await shows(A, `.urow:has-text("${customer.email}")`, /דנה לדוגמה.*מנכ״לית/);
  await row(customer).locator('[data-lic]').click(); await shows(A, '#udata', /ביקש 2 מוסדות.*לא נבדק, אין תשובה מהמאגר.*data\.gov\.il/);
  const codes = await A.$$eval('#lf-inst [data-i=code]', x => x.map(e => e.value).sort()); assert.deepEqual(codes, ['123456', '654321']);
  assert.equal(await A.inputValue('#lf-until'), await today(365), 'a year from today is proposed'); await looked(A, 'license form');
  for (const b of await A.locator('#udata [data-mod]').all()) await b.setChecked(['vat', 'loan', 'docs'].includes(await b.getAttribute('data-mod')));
  await A.fill('#lf-max', '3'); await A.getByRole('button', { name: 'אישור המשתמש עם הרישיון הזה' }).click();
  await A.waitForFunction(e => ![...document.querySelectorAll('.urow')].some(x => x.textContent.includes(e) && x.textContent.includes('ממתין')), customer.email);
  const p = await one('select status, modules, max_institutions, license_until, jsonb_array_length(institutions) n from public.profiles where email=$1', customer.email);
  assert.deepEqual(p, { status: 'approved', modules: ['docs', 'loan', 'vat'], max_institutions: 3, license_until: await today(365), n: 2 });
});

step('the customer enters, and finds only what the license includes', async () => {
  await B.click('#pe-check'); await inside(B); assert.ok(await B.locator('#adminLink').isHidden());
  const list = await screens(B); for (const x of ['vat', 'loan', 'docs']) assert.ok(list.includes(x), x + ' is in the menu');
  for (const x of ['budget', 'strength', 'salary', 'expenses', 'upkeep']) assert.ok(!list.includes(x), x + ' is not in the menu');
  await S.show(B, 'salary'); assert.match(await text(B, '#main'), /לא כלול/);
  await S.show(B, 'admin'); assert.equal(await B.locator('.urow').count(), 0);
  assert.match((await direct(B, 'put', calc('salary'))).refused, /module not licensed/);
  await S.show(B, 'license'); await shows(B, '#main', new RegExp(`בתוקף עד ${shown(await today(365))}.*2 מתוך 3`));
  await B.fill('#li-add [data-i=code]', '111222'); await B.fill('#li-add [data-i=name]', 'תלמוד תורה לדוגמה'); await B.click('#li-add button');
  await shows(B, '#main', /3 מתוך 3.*תלמוד תורה לדוגמה.*הגעת למספר המוסדות/);
  assert.match((await direct(B, 'addInstitution', { code: '333', name: 'עוד אחד', amuta: '', amuta_name: '' })).refused, /quota/);
});

step('work: a calculation is saved, and opens again on another visit with what was typed', async () => {
  await S.show(B, 'vat'); await B.fill('#va', '118'); await B.click('[data-m=ext]'); await shows(B, '#vb', /^₪100\.00$/); await B.click('#vs');
  await shows(B, '#hist', /₪100\.00/); await again(B); await inside(B);
  await S.show(B, 'vat'); assert.equal(await B.inputValue('#va'), ''); await B.click('#hist button[data-open]');
  await shows(B, '.opened', /נפתח חישוב שמור/); assert.equal(await B.inputValue('#va'), '118'); await shows(B, '#vb', /^₪100\.00$/);
});

step('the admin opens the owner and its institution, and invites the customer to manage them', async () => {
  await S.show(A, 'members'); await A.click('#mn');
  await A.fill('#me [data-k=name]', OWNER); await A.fill('#me [data-k=reg]', '580000008'); await A.fill('#me [data-k=memb]', '3'); await A.click('#me button[type=submit]');
  await shows(A, '#ms h2', new RegExp(OWNER));
  await A.selectOption('[data-inv] [data-k=role]', 'manager'); await A.fill('[data-inv] [data-k=email]', customer.email); await A.click('[data-inv] button[type=submit]');
  await shows(A, '[data-open]', new RegExp(customer.email)); assert.match((await mail(customer.email))[0].html, new RegExp(OWNER));
});

step('the customer joins as a manager, and sees the institution only after two-factor sign-in', async () => {
  await again(B); await inside(B); await shows(B, '#main', /הזמנה למוסד/); await S.show(B, 'members');
  await B.click('[data-yes]'); await shows(B, '#main', /רק עם אימות דו-שלבי/); assert.ok(!(await text(B, '#main')).includes('הזמנת משתמש'));
  await S.show(B, 'account'); await B.click('#mfa-on'); await B.fill('#mfa-box [data-in] input', PASS); await B.click('#mfa-box [type=submit]');
  await B.fill('#mfa-box .enroll input', CODE); await B.click('#mfa-box .enroll button'); await shows(B, '#main', /כיבוי אימות דו-שלבי/);
  await S.show(B, 'members'); await shows(B, '#ms h2', new RegExp(OWNER));
  await B.fill('[data-kid] [data-k=name]', SCHOOL); await B.fill('[data-kid] [data-k=code]', '123456'); await B.click('[data-kid] button');
  await B.click(`[aria-label="ניהול ${SCHOOL}"]`); await shows(B, '#ms h2', new RegExp(SCHOOL));
});

step('the customer invites the secretary, with permission to one field only', async () => {
  await B.fill('[data-inv] [data-k=email]', secretary.email); await B.fill('[data-inv] [data-k=title]', 'מזכירות'); await B.selectOption('[data-inv] [data-p=upkeep]', 'write');
  await looked(B, 'members'); await B.click('[data-inv] button[type=submit]'); await shows(B, '[data-open]', new RegExp(secretary.email));
  assert.match((await mail(secretary.email))[0].html, new RegExp(SCHOOL));
});

step('the secretary joins from a phone: no wait for the admin, and only the field that was given', async () => {
  const before_ = (await mail(admin.email)).length; await join(C, secretary);
  await S.server.confirm(secretary.email);                 // the mail was opened on another device, so here the person signs in
  assert.equal((await mail(admin.email)).length, before_, 'an invited person is not a request to the admin');
  await signIn(C, secretary); await shows(C, '#v-invite', new RegExp(`${SCHOOL}.*דנה לדוגמה.*קריאות והזמנות: עריכה`)); await looked(C, 'invitation, phone');
  await C.click('[data-yes]'); await inside(C);
  const list = await screens(C); assert.ok(list.includes('upkeep')); for (const x of ['expenses', 'vat', 'budget', 'strength']) assert.ok(!list.includes(x), x + ' is not for the secretary');
  await S.show(C, 'upkeep'); await C.click('[data-t=repair]'); await C.fill('#ft', 'ברז דולף'); await C.fill('#fl', 'חדר מורים'); await C.click('#rf button[type=submit]');
  await shows(C, '.ulist', /ברז דולף/);
  /* on a database where member-access.sql was not installed yet, the screen gives the mail address instead of a form that fails */
  S.server.absent.add('has_access');
  try { await S.show(C, 'support'); await shows(C, '#main', /אפשר לפנות למנהל המערכת במייל/); } finally { S.server.absent.delete('has_access'); }
});

step('the secretary keeps tasks, writes to the admin and reads the explanations, all without a personal license', async () => {
  await root.query(`insert into public.site_content(key,kind,data,visible) values ('screen:upkeep','screen','{"text":"הסבר לדוגמה"}',true),('screen:support','screen','{"text":"הסבר פנימי"}',false)
    on conflict(key) do update set data=excluded.data, visible=excluded.visible`);
  await S.show(C, 'dashboard'); await C.locator('.tadd input').first().fill('להזמין טכנאי'); await C.locator('.tadd input').first().press('Enter'); await shows(C, '#main', /להזמין טכנאי/);
  await again(C); await inside(C); await shows(C, '#main', /להזמין טכנאי/);                    // kept in the database, and not only on the screen
  await S.show(C, 'upkeep'); await shows(C, '#main', /הסבר לדוגמה/);
  await S.show(C, 'support'); assert.doesNotMatch(await text(C, '#main'), /הסבר פנימי/); await looked(C, 'support, phone');
  await C.fill('#sfb', 'איך סוגרים קריאה?'); await C.click('#sf button'); await shows(C, '.ulist', /איך סוגרים קריאה.*פתוחה/);
  await S.show(A, 'support'); const m = A.locator('.urow', { hasText: 'איך סוגרים קריאה?' }); assert.match(await m.innerText(), new RegExp(secretary.email));
  await m.locator('textarea').fill('לוחצים על הקריאה'); await m.locator('[data-done]').click(); await shows(A, '.urow:has-text("איך סוגרים קריאה?")', /טופלה/);
  await S.show(C, 'support'); await shows(C, '.ulist', /לוחצים על הקריאה/);
  /* the screens of the license stay closed */
  for (const x of [calc('vat'), { kind: 'topic', key: 't-x', ts: 1 }, { kind: 'docs', key: 'd-x', ts: 1 }]) assert.ok((await direct(C, 'put', x)).refused, x.kind + ' must be refused');
});

step('what one works on, the other sees only as permitted', async () => {
  await again(B); await inside(B); await S.show(B, 'upkeep'); await shows(B, '.ulist', /ברז דולף.*נועם לדוגמה/);
  const id = (await one('select id from public.profiles where email=$1', customer.email)).id;
  assert.deepEqual((await direct(C, 'adminUserItems', id)).value, [], 'the calculations of the customer are private');
  for (const [fn, ...a] of [['reqList', 'expenses'], ['put', calc('vat')], ['adminListUsers'], ['orgMembers', (await one('select id from public.orgs where name=$1', SCHOOL)).id]]) assert.ok((await direct(C, fn, ...a)).refused, fn + ' must be refused');
  /* another customer, with every module, reaches nothing here */
  const c = await S.context({ realClock: true }), p = await S.signIn(c, await S.server.addUser({ modules: ['vat', 'docs'] }));
  assert.deepEqual((await direct(p, 'adminUserItems', id)).value, []); assert.deepEqual((await direct(p, 'orgState')).value.orgs, []); assert.ok((await direct(p, 'reqList', 'upkeep')).refused);
  assert.deepEqual((await direct(p, 'adminUserItems', (await one('select id from public.profiles where email=$1', secretary.email)).id)).value, [], 'the tasks of the secretary'); assert.deepEqual((await direct(p, 'supportList')).value, []); await c.close();
});

step('before the end: a notice on the screen, and one mail in the last month and one in the last week', async () => {
  await licenseEnds(await today(31)); await again(B); await inside(B); await S.settle(B); assert.doesNotMatch(await text(B, '#main'), /הרישיון שלך/);
  const n = async () => (await mail(customer.email)).filter(m => /מסתיים/.test(m.s)).length, remind = () => root.query('select public.send_license_reminders()');
  await remind(); assert.equal(await n(), 0);
  await licenseEnds(await today(20)); await again(B); await inside(B); await shows(B, '#main', new RegExp('הרישיון שלך: .*' + shown(await today(20))));
  await remind(); await remind(); assert.equal(await n(), 1, 'once, although the job runs every day');
  await S.show(B, 'license'); await shows(B, '#main', /נשארו 20 ימים/);
  await orgEnds(await today(31)); await again(B); await inside(B); await S.settle(B); assert.ok(!(await text(B, '#main')).includes(`הרישיון של ${OWNER}`));
  await orgEnds(await today(10)); await again(B); await inside(B); await shows(B, '#main', new RegExp(`הרישיון של ${OWNER}: .*${shown(await today(10))}`));
});

step('the last day is still open, and the day after it is closed, with the data kept', async () => {
  await licenseEnds(await today()); await again(B); await inside(B); await S.show(B, 'license'); await shows(B, '#main', /הרישיון מסתיים היום/);
  await S.show(B, 'vat'); await B.fill('#va', '50'); await licenseEnds(await today(-1));       // ends while the screen is open
  await B.click('#vs'); await shows(B, '#toast', /בלי רישיון אישי בתוקף/); assert.equal((await one('select count(*) n from public.items i join public.profiles p on p.id=i.user_id where p.email=$1', customer.email)).n, 1, 'nothing is saved after the end');
  assert.doesNotMatch(await text(B, '#hist'), /₪59\.00/, 'and the screen does not show it as saved');
  /* the license of the owner is separate: the customer still enters, for the institution only */
  await again(B); await inside(B); const list = await screens(B); assert.ok(list.includes('upkeep')); assert.ok(!list.includes('vat'));
  await S.show(B, 'license'); await shows(B, '#main', /אין לך רישיון אישי בתוקף/); assert.deepEqual((await direct(B, 'list')).value, []);
});

step('the license of the owner ends too: everyone is out, and is told why', async () => {
  await S.show(C, 'dashboard'); await orgEnds(await today(-1));                                // ends while the screen is open
  await C.locator('.tadd input').first().fill('אחרי הסיום'); await C.locator('.tadd input').first().press('Enter'); await shows(C, '#toast', /בלי רישיון בתוקף/); await closed();
  await again(C); await shows(C, '#pe-title', /אין כרגע גישה דרך המוסד/); assert.ok(await C.locator('#app').isHidden()); assert.ok((await direct(C, 'reqList', 'upkeep')).refused);
  await again(B); await shows(B, '#pe-text', /לא נמחקו.*מי שמנהל את המוסד או את הבעלות פונה למנהל המערכת/); await looked(B, 'license ended'); await looked(C, 'license ended, phone'); assert.ok(await B.locator('#app').isHidden()); assert.ok((await direct(B, 'reqList', 'upkeep')).refused);
  await users(); await shows(A, `.urow:has-text("${customer.email}")`, new RegExp('הסתיים ב- ?' + shown(await today(-1))));
});

step('the admin renews both, and everything is where it was', async () => {
  await row(customer).locator('[data-lic]').click(); await A.click('#lf-renew'); assert.equal(await A.inputValue('#lf-until'), await today(365), 'a year from today, not from the day it ended');
  await A.getByRole('button', { name: 'שמירת הרישיון' }).click(); await A.waitForSelector('#udata', { state: 'detached' });
  await S.show(A, 'members'); const o = await one('select id from public.orgs where name=$1', OWNER); await A.selectOption('#mo', o.id); await shows(A, '#ms', /הרישיון הסתיים/);
  await A.click('[data-edit]'); await A.fill('[data-box] [data-k=until]', await today(365)); await A.click('[data-box] button[type=submit]'); await shows(A, '#ms', new RegExp('רישיון עד ' + shown(await today(365))));
  await B.click('#pe-check'); await inside(B); await S.show(B, 'vat'); await shows(B, '#hist', /₪100\.00/);
  await C.click('#pe-check'); await inside(C); await S.show(C, 'upkeep'); await shows(C, '.ulist', /ברז דולף/);
  await S.show(C, 'dashboard'); await shows(C, '#main', /להזמין טכנאי/); assert.doesNotMatch(await text(C, '#main'), /אחרי הסיום/);
});

step('the secretary is removed, and the access ends at once', async () => {
  await S.show(B, 'members'); await B.click(`[aria-label="ניהול ${SCHOOL}"]`); await B.click('[data-people] [data-rm]'); await B.click('.ask .danger');
  await shows(B, '[data-people]', /עוד אין כאן משתמשים/); assert.ok((await direct(C, 'reqList', 'upkeep')).refused); await closed();
  await again(C); await C.waitForSelector('#v-pending:not([hidden])'); assert.ok(await C.locator('#app').isHidden());
  await S.show(B, 'upkeep'); await shows(B, '.ulist', /ברז דולף/);                                // the work stays in the institution
});

/* reads a file that the page hands over */
const taken = async (p, press) => { const [d] = await Promise.all([p.waitForEvent('download'), press()]); return require('fs').readFileSync(await d.path(), 'utf8'); };

step('leaving: the manager takes a copy of everything, and asks to close by typing the name', async () => {
  await S.show(B, 'members'); const o = await one('select id from public.orgs where name=$1', OWNER); await B.selectOption('#mo', o.id); await shows(B, '[data-leave]', /העתק של כל הנתונים.*בקשה לסגירה/);
  const csv = await taken(B, () => B.click('[data-leave] [data-x=csv]')); for (const x of [SCHOOL, 'ברז דולף', 'נועם לדוגמה', 'קריאה', customer.email]) assert.ok(csv.includes(x), x + ' is in the copy');
  assert.doesNotMatch(csv, /undefined|\[object|מנהל לדוגמה|להזמין טכנאי/, 'no name of the admin, and no private task');
  const all = JSON.parse(await taken(B, () => B.click('[data-leave] [data-x=json]'))); assert.equal(all.counts.organizations, 2); assert.equal(all.requests[0].data.place, 'חדר מורים'); assert.ok(all.file_mark.number);
  await B.click('[data-open-ask]'); await B.fill('[data-ask-form] input', 'משהו אחר'); await B.click('[data-ask-form] button'); await shows(B, '[data-ask-form] [role=alert]', /לא זהה/); await looked(B, 'leaving, before');
  await B.fill('[data-ask-form] input', OWNER); await B.click('[data-ask-form] button'); await looked(B, 'leaving, the window'); await B.waitForTimeout(900); await B.click('dialog.sure .danger');
  await shows(B, '[data-leave]', /מחכה לאישור של אדם נוסף/); assert.equal(await B.locator('[data-confirm]').count(), 0, 'nobody confirms their own request');
  assert.match((await direct(B, 'leaveConfirm', o.id)).refused, /another person/); assert.ok((await direct(C, 'leaveCopy', o.id)).refused); assert.ok((await direct(B, 'leaveClose', o.id, OWNER)).refused);
});

step('leaving: the admin confirms, and for 30 days everything works and may be cancelled', async () => {
  await again(A); await inside(A); await shows(A, '#main', /מחכה לאישור שלך/);
  const o = await one('select id from public.orgs where name=$1', OWNER); await S.show(A, 'members'); await A.selectOption('#mo', o.id);
  await A.click('[data-confirm]'); await A.waitForTimeout(900); await A.click('dialog.sure .danger'); await shows(A, '[data-leave]', new RegExp('נסגר ב-' + shown(await today(30)))); assert.equal(await A.locator('[data-close-form]').count(), 0);
  await again(B); await inside(B); await shows(B, '#main', new RegExp('בתהליך סגירה.*' + shown(await today(30)))); await S.show(B, 'upkeep'); await shows(B, '.ulist', /ברז דולף/);
  await S.show(B, 'members'); await B.selectOption('#mo', o.id); await B.click('[data-cancel]'); await shows(B, '[data-leave]', /בקשה לסגירה/);
});

step('leaving: after the waiting time the admin closes. The access ends, the data stays, and it opens again', async () => {
  const o = await one('select id from public.orgs where name=$1', OWNER), work = async () => (await one(`select count(*) n from public.org_requests where org_id in (select id from public.orgs where parent=$1)`, o.id)).n, had = await work();
  await direct(B, 'leaveAsk', o.id, OWNER); await direct(A, 'leaveConfirm', o.id); await root.query(`update public.org_closures set closes_on=public.today_il() where org_id=$1 and status='waiting'`, [o.id]);
  await again(A); await inside(A); await S.show(A, 'members'); await A.selectOption('#mo', o.id); await shows(A, '[data-leave]', /תקופת ההמתנה הסתיימה/); await looked(A, 'closing');
  await A.fill('[data-close-form] input', OWNER); await A.click('[data-close-form] button'); await A.waitForTimeout(900); await A.click('dialog.sure .danger'); await shows(A, '[data-leave]', /הנתונים נשמרים\. שום דבר לא נמחק.*פתיחה מחדש/);
  assert.ok((await direct(B, 'reqList', 'upkeep')).refused); assert.equal(await work(), had); assert.ok((await direct(B, 'leaveCopy', o.id)).refused);
  await A.click('[data-cancel]'); await shows(A, '[data-leave]', /בקשה לסגירה/); await again(B); await inside(B); await S.show(B, 'upkeep'); await shows(B, '.ulist', /ברז דולף/);
});

test('no errors, and no request to another site', () => S.clean());
