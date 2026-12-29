/* The first customer's people, each of them until the end of one real piece of work: the manager of the owner, the manager
   of an institution, a secretary, a bookkeeper and an outside accountant. None has a personal license: everybody comes by an
   invitation. Then a permission ends, changes and is renewed. The whole way runs twice, on a computer and at the size of a
   phone. The request to join, the license and leaving are in first-customer.test.js. Invented data, on the local database only. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), { devices } = require('playwright');
const H = require('./harness.js'), { CODE } = require('./supabase-stub.js');
const axe = require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const PASS = 'Example-pass-1', REG = '580000008', SEMEL = '123456', FOUND = 'בית ספר מהמאגר';
let S, root, A;
const one = async (sql, ...v) => (await root.query(sql, v)).rows[0];
const today = async (n = 0) => (await one('select public.today_il() + $1::int as d', n)).d, shown = d => d.split('-').reverse().join('/');
/* a row far down a long list has no text until it is on the screen (content-visibility in style.css) */
const text = async (p, s) => { await p.locator(s).first().scrollIntoViewIfNeeded().catch(() => 0); return (await p.locator(s).first().innerText()).replace(/[\u200e\u200f\u2066-\u2069]/g, ''); };
const shows = async (p, s, want) => {
  let v = '';
  for (let i = 0; i < 100; i++) { v = await p.locator(s).first().isVisible().catch(() => false) ? await text(p, s).catch(() => '') : '(not on the screen)'; if (want.test(v)) return v; await p.waitForTimeout(100); }
  assert.fail(`${s}: expected ${want}, the screen shows "${v}"`);
};
const direct = (p, fn, ...a) => p.evaluate(async ([fn, a]) => { try { return { value: await window.Backend[fn](...a) }; } catch (e) { return { refused: e.message || e.code }; } }, [fn, a]);
const looked = async (p, name) => {
  if (!await p.evaluate(() => !!window.axe)) await p.evaluate(axe);
  assert.deepEqual(await p.evaluate(async () => {
    const r = await window.axe.run({ exclude: ['#toast'] }, { resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }), d = document.documentElement;
    return [...r.violations.map(v => `${v.id}: ${v.nodes[0].html.slice(0, 140)}`), ...(d.scrollWidth > d.clientWidth ? ['scrolls sideways'] : [])];
  }), [], name);
};
const inside = async p => { await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1'); await S.loaded(p); };
const again = async p => { await p.goto(S.HOME + '#dashboard'); await p.reload(); };
const item = (p, what) => p.locator('#main .ulist > li', { hasText: what }).first();
const act = async (p, what, a) => { await item(p, what).locator(`[data-a="${a}"]`).click(); };
const registry = c => c.route('https://data.gov.il/**', r => {
  const [key, nos] = Object.entries(JSON.parse(new URL(r.request().url()).searchParams.get('filters')))[0];
  const row = n => key === 'SEMEL_MOSAD' && n === +SEMEL ? { SHEM_MOSAD: FOUND } : key === 'מספר עמותה' && n === +REG ? { 'שם עמותה בעברית': 'עמותה מהמאגר', 'סטטוס עמותה': 'רשומה' } : null;
  return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, result: { records: nos.filter(row).map(n => ({ ...row(n), [key]: n })) } }) });
});

before(async () => {
  S = await H.open(); root = S.server.root;
  const c = await S.context({ realClock: true }); await registry(c);
  A = await S.signIn(c, Object.assign(await S.server.addUser({ role: 'admin' }, { full_name: 'מנהל לדוגמה' }), { admin: true }));
});
after(async () => { if (S) await S.stop(); });

function way(where, size) {
  const run = Math.random().toString(36).slice(2, 8), OWNER = 'רשת לדוגמה ' + run, P = {};
  const PEOPLE = { boss: ['דנה', 'מנכ״לית'], head: ['אורי', 'מנהל בית הספר'], office: ['נועם', 'מזכירות'], books: ['טל', 'הנהלת חשבונות'], outside: ['רון', 'רואה חשבון'] };
  const mailOf = k => `${k}-${run}@test.invalid`, ids = {};
  let broken;
  const step = (name, fn) => test(`${where}: ${name}`, async t => { if (broken) return t.skip('stopped at: ' + broken); try { await fn(); } catch (e) { broken = name; throw e; } });

  /* someone who never had an account: joins with the address that was invited, and accepts */
  async function arrive(k) {
    const c = await S.context({ realClock: true, ...size, locale: 'he-IL' }); await registry(c); const p = P[k] = await c.newPage();
    await p.goto(S.HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o); await p.click('#tabs [data-v=signup]');
    await p.waitForFunction(() => document.activeElement.closest('#v-signup')); // the site moves to the first field a moment later, and would take the words typed before it
    for (const [f, v] of Object.entries({ first: PEOPLE[k][0], last: 'לדוגמה', org: OWNER, role: PEOPLE[k][1], phone: '050-0000001', email: mailOf(k), pass: PASS, pass2: PASS })) await p.fill('#su-' + f, v);
    await p.check('#su-ok'); await p.click('#v-signup button[type=submit]'); await shows(p, '#amsg', /הבקשה נשלחה/);
    await p.goto(S.HOME + await S.server.confirm(mailOf(k)));
    await shows(p, '#v-invite', new RegExp('לדוגמה')); await looked(p, k + ', invitation'); await p.click('[data-yes]'); await inside(p);
    ids[k] = (await one('select id from public.profiles where email=$1', mailOf(k))).id; return p;
  }
  async function twoFactor(p) {
    await S.show(p, 'account'); await p.click('#mfa-on'); await p.fill('#mfa-box [data-in] input', PASS); await p.click('#mfa-box [type=submit]');
    await p.fill('#mfa-box .enroll input', CODE); await p.click('#mfa-box .enroll button'); await shows(p, '#main', /כיבוי אימות דו-שלבי/);
  }
  /* the manager's form */
  async function invite(p, k, role, perms = {}, until) {
    await p.fill('[data-inv] [data-k=email]', mailOf(k)); await p.selectOption('[data-inv] [data-k=role]', role); await p.fill('[data-inv] [data-k=title]', PEOPLE[k][1]);
    for (const [m, v] of Object.entries(perms)) await p.selectOption(`[data-inv] [data-p=${m}]`, v);
    if (until) await p.fill('[data-inv] [data-k=until]', until);
    await p.click('[data-inv] button[type=submit]'); await p.waitForFunction(e => { const o = document.querySelector('[data-open]'); return o && !o.hidden && o.innerText.includes(e); }, mailOf(k));
  }
  const members = async (p, name) => { await S.show(p, 'members'); await p.selectOption('#mo', { label: (await p.locator('#mo option').allTextContents()).find(x => x.includes(name)) }); await shows(p, '#ms h2', new RegExp(name)); await S.settle(p); };
  const tab = async (p, id, t) => { await S.show(p, id); await p.click(`[data-t="${t}"]`); };

  step('the manager of the owner: invited, two-factor, and the number that was missing brings the name', async () => {
    await S.show(A, 'members'); await A.click('#mn'); await A.fill('#me [data-k=name]', OWNER); await A.fill('#me [data-k=memb]', '8'); await A.click('#me button[type=submit]'); await shows(A, '#ms h2', new RegExp(OWNER));
    await invite(A, 'boss', 'manager');
    const p = await arrive('boss'); await shows(p, '#main', /אימות דו-שלבי/); await twoFactor(p);
    await again(p); await shows(p, '#setup-box h1', /מספר העמותה או החברה/); await looked(p, 'the number of the owner');
    await p.fill('[data-reg]', REG); await p.click('#setup-box [type=submit]'); await shows(p, '[data-got]', /עמותה מהמאגר/); await p.click('#setup-box [type=submit]'); await inside(p);
    await S.show(p, 'members'); await p.fill('[data-kid] [data-k=code]', SEMEL); await p.press('[data-kid] [data-k=code]', 'Tab');
    await p.waitForFunction(n => document.querySelector('[data-kid] [data-k=name]').value === n, FOUND); await p.click('[data-kid] button[type=submit]');
    await p.click(`[aria-label="ניהול ${FOUND}"]`); await shows(p, '#ms h2', new RegExp(FOUND));
    assert.deepEqual(await one('select o.reg_no, k.code, k.name from public.orgs o join public.orgs k on k.parent=o.id where o.name=$1', OWNER), { reg_no: REG, code: SEMEL, name: FOUND });
  });

  step('everybody else is invited by the manager, and joins alone', async () => {
    const p = P.boss; await invite(p, 'head', 'manager'); await invite(p, 'office', 'staff', { expenses: 'write', upkeep: 'write' }); await invite(p, 'outside', 'external', { expenses: 'read' }); await looked(p, 'members of the institution');
    await members(p, OWNER); await invite(p, 'books', 'staff', { expenses: 'write' }, await today(1));
    for (const k of ['head', 'office', 'books', 'outside']) await arrive(k);
    for (const k of ['head', 'outside']) { await shows(P[k], '#main', /אימות דו-שלבי/); await twoFactor(P[k]); await again(P[k]); await inside(P[k]); }
    const menu = async k => (await H.topics(P[k])).filter(x => ['expenses', 'upkeep'].includes(x)).sort();
    assert.deepEqual([await menu('head'), await menu('office'), await menu('books'), await menu('outside')], [['expenses', 'upkeep'], ['expenses', 'upkeep'], ['expenses'], ['expenses']]);
    assert.equal(await P.office.evaluate(() => !!document.querySelector('nav a[href="#members"]')), false, 'the secretary manages nobody');
  });

  step('the secretary sends an order and an invoice', async () => {
    const p = P.office; await tab(p, 'upkeep', 'order'); await p.fill('#fi [data-c=name]', 'נייר A4'); await p.fill('#fi [data-c=qty]', '10'); await p.click('#rf button[type=submit]'); await shows(p, '#rl .ulist', /נייר A4.*מחכה לאישור/s);
    await tab(p, 'expenses', 'expense'); await p.fill('#ft', 'תיקון מזגן'); await p.fill('#fs', 'ספק לדוגמה'); await p.fill('#fv', '1,250.50'); await p.selectOption('#fk', 'invoice'); await p.fill('#fx', '7001'); await looked(p, 'expense form');
    await p.click('#rf [data-send]'); await shows(p, '#rl .ulist', /תיקון מזגן.*1,250\.50.*מחכה לאישור/s); assert.equal(await item(p, 'תיקון מזגן').locator('[data-a=approve]').count(), 0);
  });

  step('the manager of the institution approves the order, and does not approve the payment', async () => {
    const p = P.head; await again(p); await inside(p); await S.show(p, 'upkeep'); await shows(p, '#main', /מחכה לאישור \(1\)/); await looked(p, 'waiting for the manager'); await act(p, 'נייר A4', 'approve');
    await p.waitForFunction(() => /מחכה לאישור \(0\)/.test(document.querySelector('#main').innerText));
    await tab(p, 'expenses', 'expense'); await shows(p, '#rl .ulist', /תיקון מזגן/); assert.equal(await item(p, 'תיקון מזגן').locator('[data-a=approve]').count(), 0);
    const r = (await direct(p, 'reqList', 'expenses')).value.rows[0]; assert.match((await direct(p, 'reqAct', r.id, r.rev, 'approve', '', {})).refused, /only a manager above/);
    await members(p, FOUND); assert.ok(await p.locator('[data-people]').innerText().then(x => x.includes('נועם') && !x.includes('טל לדוגמה')), 'the people of this institution, and not those of the owner'); await looked(p, 'members, manager of an institution');
  });

  step('the secretary marks that the order was sent, and that it came', async () => {
    const p = P.office; await tab(p, 'upkeep', 'order'); await act(p, 'נייר A4', 'ordered'); await shows(p, '#rl .ulist', /הוזמנה/); await act(p, 'נייר A4', 'done');
    await p.waitForFunction(() => /סגורות \(1\)/.test(document.querySelector('#rl').textContent));
  });

  step('the manager of the owner approves the payment', async () => {
    const p = P.boss; await again(p); await inside(p); await S.show(p, 'expenses'); await shows(p, '#main', /מחכה לאישור \(1\)/); await act(p, 'תיקון מזגן', 'approve'); await shows(p, '.ask', /1,250\.50/); await p.click('.ask button:has-text("אישור")');
    await p.waitForFunction(() => /מחכה לאישור \(0\)/.test(document.querySelector('#main').innerText));
  });

  step('the bookkeeper pays, and nothing else', async () => {
    const p = P.books; await tab(p, 'expenses', 'pay'); await shows(p, '#main .kpis', /1,250\.50.*עוד לא שולם/s); await looked(p, 'transfers'); assert.equal(await item(p, 'תיקון מזגן').locator('[data-a=approve]').count(), 0);
    await act(p, 'תיקון מזגן', 'pay'); await shows(p, '#main table', /ספק לדוגמה.*תיקון מזגן.*7001.*1,250\.50/s); assert.equal((await direct(p, 'reqList', 'upkeep')).refused && true, true);
    const e = await one("select status, paid_on::text d from public.org_requests where data->>'doc_no'='7001' and org_id in (select id from public.orgs where parent=(select id from public.orgs where name=$1))", OWNER); assert.deepEqual(e, { status: 'paid', d: await today() });
    await tab(P.office, 'expenses', 'expense'); await shows(P.office, '#rl .ulist', /תיקון מזגן.*שולמה/s);
  });

  step('the outside accountant reads, changes nothing, and is recorded', async () => {
    const p = P.outside; await tab(p, 'expenses', 'pay'); await shows(p, '#main table', /ספק לדוגמה/); await p.click('[data-t=expense]'); await shows(p, '#rl .ulist', /תיקון מזגן/); await looked(p, 'outside accountant');
    assert.equal(await p.locator('#rf').count(), 0); assert.deepEqual(await item(p, 'תיקון מזגן').locator('[data-a]').evaluateAll(b => b.map(x => x.dataset.a).filter(x => x !== 'record')), []);
    const r = (await direct(p, 'reqList', 'expenses')).value.rows[0]; assert.ok((await direct(p, 'reqAct', r.id, r.rev, 'unpay', 'x', {})).refused);
    assert.ok((await one("select count(*)::int n from public.audit_log where actor=$1 and action='org_view'", ids.outside)).n > 0);
  });

  step('without a personal license: every screen of the menu opens, and the own things are kept', async () => {
    for (const k of ['office', 'books']) { const p = P[k];
      const list = [...await H.topics(p), 'dashboard', 'support', 'account', 'activity', 'license', 'delete-data'];
      for (const id of list) { await S.show(p, id); const t = await text(p, '#main'); assert.doesNotMatch(t, /undefined|NaN|\[object/, k + ' ' + id); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${k} ${id} scrolls sideways`); }
    }
    const p = P.office; await S.show(p, 'dashboard'); await p.locator('.tadd input').first().fill('להתקשר לספק'); await p.locator('.tadd input').first().press('Enter'); await shows(p, '#main', /להתקשר לספק/); await again(p); await inside(p); await shows(p, '#main', /להתקשר לספק/);
    /* out, and in again with the password. Not in the middle of the check that the last sign-in began */
    await S.settle(p); await p.evaluate(() => window.Backend.signOut()); await p.waitForSelector('#v-login:not([hidden])'); await p.goto(S.HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o);
    await p.fill('#li-email', mailOf('office')); await p.fill('#li-pass', PASS); await p.click('#v-login button[type=submit]'); await inside(p); await shows(p, '#main', /להתקשר לספק/);
  });

  step('each one sees what is open to them and until when, and a permission that is about to end is announced', async () => {
    const p = P.books; await S.show(p, 'license'); await shows(p, '#main .ulist', new RegExp(`${OWNER} · הנהלת חשבונות.*אישורים והוצאות: עריכה · גם בכל המוסדות של הבעלות · עד ${shown(await today(1))}`, 's')); await looked(p, 'my access');
    await again(p); await inside(p); await shows(p, '#main .attn', new RegExp(`ההרשאה שלך אצל ${OWNER}: מסתיימת בקרוב.*מחר`, 's'));
    const o = P.office; await S.show(o, 'license'); await shows(o, '#main .ulist', /קריאות והזמנות: עריכה.*בלי תאריך סיום/s); await S.show(o, 'dashboard'); await S.settle(o); assert.doesNotMatch(await text(o, '#main'), /ההרשאה שלך/);
    assert.equal(await o.locator('#main').innerText().then(t => t.includes(OWNER)), false); await S.show(P.boss, 'license'); await shows(P.boss, '#main .ulist', /מנהל.*כל התחומים/s);
    assert.deepEqual((await direct(o, 'myMemberships')).value.map(x => [x.role, x.org.name]), [['staff', FOUND]], 'only the own row');
  });

  step('a permission with an end date: open on the last day, closed on the next, and renewed by the manager', async () => {
    const p = P.books, until = d => root.query('update public.org_members set valid_until=$1 where user_id=$2', [d, ids.books]);
    await until(await today()); await tab(p, 'expenses', 'pay'); await shows(p, '#main table', /ספק לדוגמה/); await until(await today(-1));       // ends while the screen is open
    await S.show(p, 'expenses'); await shows(p, '#main', /אין לך הרשאה/); await again(p); await shows(p, '#pe-title', /אין כרגע גישה דרך המוסד/); assert.ok(await p.locator('#app').isHidden()); await looked(p, 'the permission ended');
    const b = P.boss; await members(b, OWNER); await shows(b, '[data-people]', new RegExp('טל לדוגמה.*הסתיים', 's')); const li = b.locator('[data-people] li', { hasText: 'טל לדוגמה' });
    await li.locator('[data-ch]').click(); await li.locator('[data-k=until]').fill(await today(30)); await looked(b, 'changing a permission'); await li.locator('form button[type=submit]').click(); await shows(b, '[data-people]', new RegExp(shown(await today(30))));
    await p.click('#pe-check'); await inside(p); await tab(p, 'expenses', 'pay'); await shows(p, '#main table', /ספק לדוגמה/);
  });

  step('a permission that is reduced, and people who are removed', async () => {
    const h = P.head; await members(h, FOUND); const li = h.locator('[data-people] li', { hasText: 'נועם לדוגמה' });
    await li.locator('[data-ch]').click(); await li.locator('[data-p=expenses]').selectOption(''); await li.locator('[data-p=upkeep]').selectOption('read'); await li.locator('form button[type=submit]').click(); await shows(h, '[data-people]', /קריאות והזמנות: צפייה/);
    const p = P.office; await again(p); await inside(p); assert.ok(!(await H.topics(p)).includes('expenses')); await tab(p, 'upkeep', 'order'); assert.equal(await p.locator('#rf').count(), 0); assert.ok((await direct(p, 'reqList', 'expenses')).refused);
    const b = P.boss; await members(b, FOUND);
    for (const who of ['אורי לדוגמה', 'רון לדוגמה']) { await b.locator('[data-people] li', { hasText: who }).locator('[data-rm]').click(); await b.click('.ask .danger'); await b.waitForFunction(w => { const x = document.querySelector('[data-people]'); return x && x.querySelector('li') && !x.innerText.includes(w); }, who); }
    for (const k of ['head', 'outside']) { assert.ok((await direct(P[k], 'reqList', 'expenses')).refused); await again(P[k]); await P[k].waitForSelector('#v-pending:not([hidden])'); assert.ok(await P[k].locator('#app').isHidden()); }
    await tab(b, 'expenses', 'expense'); await shows(b, '#rl .ulist', /תיקון מזגן.*שולמה/s);                    // the work stays
  });

  test(`${where}: no errors, and no request to another site`, async () => { S.clean(); for (const p of Object.values(P)) await p.context().close(); });
}
way('computer', {});
way('phone', devices['iPhone 13']);
