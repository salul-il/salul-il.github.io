/* The number of the body and what the public registry says about it (M-083), for everybody who got a license: directly from
   the admin, without the wizard before the approval; and as the manager of an owner or an institution. Invented data; the
   registry is answered here. The wizard of someone who waits for approval is in first-customer.test.js. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict');
const H = require('./harness.js'), stub = require('./supabase-stub.js');
const axe = require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const OWNER = 'רשת לדוגמה', SCHOOL = 'בית ספר לדוגמה', NEXT = 'גן לדוגמה';
let S, q, silent = false;
const asked = [];
const registry = c => c.route('https://data.gov.il/**', r => {
  const f = JSON.parse(new URL(r.request().url()).searchParams.get('filters')), [key, nos] = Object.entries(f)[0]; asked.push(...nos);
  const row = { 'מספר עמותה': n => n === 580000008 && { 'שם עמותה בעברית': OWNER, 'סטטוס עמותה': 'רשומה' }, SEMEL_MOSAD: n => ({ 123456: { SHEM_MOSAD: SCHOOL, SHEM_RASHUT: 'עיר לדוגמה' }, 222222: { SHEM_MOSAD: NEXT } })[n] }[key];
  return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(silent ? { success: false } : { success: true, result: { records: nos.map(n => row && row(n) && { ...row(n), [key]: n }).filter(Boolean) } }) });
});
const enter = async (user, options) => {
  const c = await S.context({ realClock: true, ...options }); await registry(c); const p = await c.newPage();
  await p.goto(S.HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o);
  await p.fill('#li-email', user.email); await p.fill('#li-pass', stub.PASSWORD); await p.click('#v-login button[type=submit]'); return { c, p };
};
const shows = (p, s, want) => p.waitForFunction(([s, w]) => { const e = [...document.querySelectorAll(s)].find(x => x.offsetParent); return e && new RegExp(w).test(e.innerText.replace(/[\u200e\u200f]/g, '')); }, [s, want]);
const inside = async p => { await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1'); await S.loaded(p); };
const insts = async u => (await q('select institutions i from public.profiles where id=$1', [u.id])).rows[0].i;
const looked = async (p, name) => { await p.evaluate(axe); assert.deepEqual(await p.evaluate(async () => { const r = await window.axe.run({ exclude: ['#toast'] }, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }), d = document.documentElement; return [...r.violations.map(v => v.id + ' ' + v.nodes[0].html.slice(0, 120)), ...(d.scrollWidth > d.clientWidth ? ['sideways'] : [])]; }), [], name); };
const org = async (kind, parent, name, o = {}) => (await q('insert into public.orgs(kind,parent,name,modules,license_until,max_institutions,reg_no,code) values($1,$2,$3,$4,$5,3,$6,$7) returning id', [kind, parent, name, ['expenses', 'upkeep'], parent ? null : '2099-01-01', o.reg || '', o.code || ''])).rows[0].id;
const manager = async (id, role = 'manager') => { const u = await S.server.addUser({ license_until: null, max_institutions: 0 }); await q('insert into public.org_members(org_id,user_id,role,perms) values($1,$2,$3,$4)', [id, u.id, role, role === 'staff' ? '{"upkeep":"write"}' : '{}']); return u; };

/* a manager works only with two-factor: turned on in the account screen, and then the site is opened again */
const connect = async (p, u) => { await p.click('#mfa-on'); await p.fill('#mfa-box input', u.password); await p.click('#mfa-box button[type=submit]'); await p.fill('#mfa-box .enroll input', stub.CODE); await p.click('#mfa-box .enroll button'); await p.waitForFunction(() => !document.querySelector('#mfa-box .enroll')); await S.settle(p); };

before(async () => { S = await H.open(); q = (s, v) => S.server.root.query(s, v); });
after(async () => { if (S) await S.stop(); });

test('a license given directly: the number is asked at the entrance, the names come from the registry, and it is saved', async () => {
  const u = await S.server.addUser({ modules: ['vat', 'docs'], max_institutions: 2, institutions: [] }), { c, p } = await enter(u, { viewport: { width: 320, height: 640 } });
  await shows(p, '#setup-box h1', 'העמותה או החברה'); assert.ok(await p.locator('#app').isHidden()); await looked(p, 'owner');
  await p.fill('#se-in', '580000008'); await p.click('#se-add button'); await shows(p, '#setup-box li', OWNER);
  await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.click('#se-next'); await shows(p, '#setup-box h1', 'המוסדות');
  await p.fill('#se-in', '123456 222222 333333'); await p.click('#se-add button'); await shows(p, '#amsg', 'עד 2 מוסדות');
  await p.fill('#se-in', '123456 0222222'); await p.click('#se-add button'); await shows(p, '#setup-box ul', SCHOOL + '[^]*' + NEXT); await p.click('#se-next');
  await shows(p, '#setup-box', 'רק מנהל המערכת יכול לתקן'); assert.doesNotMatch(await p.locator('#setup-box').innerText(), /מחיר|הבקשה/); await looked(p, 'summary');
  await p.click('#se-send'); await inside(p);
  assert.deepEqual((await insts(u)).map(i => [i.code, i.name, i.amuta, i.amuta_name]), [['123456', SCHOOL, '580000008', OWNER], ['222222', NEXT, '580000008', OWNER]]);
  await p.reload(); await inside(p); await S.show(p, 'license'); assert.match(await p.locator('#main').innerText(), new RegExp(SCHOOL)); S.clean(); await c.close();
});

test('a fault in the middle of saving: pressing again saves the rest, once', async () => {
  const u = await S.server.addUser({ modules: ['vat'], max_institutions: 2, institutions: [] }), { c, p } = await enter(u);
  await shows(p, '#setup-box h1', 'העמותה'); await p.click('#se-next'); await p.fill('#se-in', '123456 222222'); await p.click('#se-add button'); await shows(p, '#setup-box ul', NEXT); await p.click('#se-next');
  let n = 0; await c.route(/rpc\/user_add_institution/, r => ++n === 2 ? r.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"try later"}' }) : r.fallback());
  await p.click('#se-send'); await p.waitForFunction(() => document.querySelector('#amsg').textContent); assert.equal((await insts(u)).length, 1);
  await p.click('#se-send'); await inside(p); assert.deepEqual((await insts(u)).map(i => i.code), ['123456', '222222']); S.clean(); await c.close();
});

test('put off: work goes on, not asked again on a refresh, asked at the next sign-in; and the registry may be silent', async () => {
  const u = await S.server.addUser({ modules: ['vat'], max_institutions: 1, institutions: [] }), { c, p } = await enter(u);
  await p.click('#se-later'); await inside(p); await p.reload(); await inside(p); const tab = await c.newPage(); await tab.goto(S.HOME); await inside(tab); await tab.close();
  await S.show(p, 'license'); await p.fill('[data-i=code]', '123456'); await p.press('[data-i=code]', 'Tab'); await p.waitForFunction(n => document.querySelector('[data-i=name]').value === n, SCHOOL);
  assert.match(await p.locator('#li-add').innerText(), /זוהה.*data\.gov\.il/);
  silent = true; await p.fill('[data-i=name]', 'שם שהוקלד'); await p.fill('[data-i=code]', '222222'); await p.press('[data-i=code]', 'Tab'); await p.waitForFunction(() => /אין כרגע תשובה/.test(document.querySelector('#li-add').textContent));
  assert.equal(await p.inputValue('[data-i=name]'), 'שם שהוקלד'); silent = false; await looked(p, 'license page');
  await p.evaluate(() => window.Backend.signOut()); await p.waitForSelector('#v-login:not([hidden])'); await c.close();
  const again = await enter(u); await shows(again.p, '#setup-box h1', 'העמותה'); S.clean(); await again.c.close();
});

test('approved while the wizard is open: what was typed stays, and is saved in the license', async () => {
  const u = await S.server.addUser({ status: 'pending', license_until: null, org_name: OWNER, max_institutions: 0, institutions: [] }), { c, p } = await enter(u);
  await shows(p, '#setup-box h1', 'העמותה'); await p.fill('#se-in', '580000008'); await p.click('#se-add button'); await shows(p, '#setup-box li', OWNER);
  await q("update public.profiles set status='approved', license_until='2099-01-01', modules='{vat}', max_institutions=1 where id=$1", [u.id]);
  await p.reload(); await shows(p, '#setup-box h1', 'העמותה'); await p.click('#se-next'); await p.fill('#se-in', '123456'); await p.click('#se-add button'); await shows(p, '#setup-box ul', SCHOOL);
  await p.click('#se-next'); await p.click('#se-send'); await inside(p); assert.equal((await insts(u)).length, 1); S.clean(); await c.close();
});

test('nobody else is stopped: with an institution, without room for one, and staff of an institution', async () => {
  const id = await org('institution', null, 'מוסד בלי סמל ' + Date.now());
  for (const u of [await S.server.addUser({ modules: ['vat'], max_institutions: 1, institutions: [{ code: '1', name: 'א' }] }), await S.server.addUser({ modules: ['vat'], max_institutions: 0, institutions: [] }), await manager(id, 'staff')]) {
    const { c, p } = await enter(u); await inside(p); assert.ok(await p.locator('#auth').isHidden()); await c.close();
  }
  S.clean();
});

for (const [kind, number, found, name] of [['owner', '580000008', OWNER, 'בעלות'], ['institution', '0123456', SCHOOL, 'מוסד']])
  test(`the manager of an ${kind} that was opened without its number`, async () => {
    const own = kind === 'owner', id = await org(kind, null, `${name} שהמנהל פתח ${Date.now()}`), u = await manager(id), { c, p } = await enter(u);
    await inside(p); await S.show(p, 'account'); await connect(p, u); await p.reload();
    await shows(p, '#setup-box h1', own ? 'מספר העמותה או החברה' : 'סמל המוסד'); await looked(p, kind);
    await p.fill('[data-reg]', own ? '580000009' : 'abc'); await p.click('#setup-box [type=submit]'); await p.waitForFunction(() => document.querySelector('#setup-box [role=alert]').textContent);
    await p.fill('[data-reg]', number); await p.click('#setup-box [type=submit]'); await shows(p, '[data-got]', found + '[^]*אצלנו רשום'); assert.equal((await q('select reg_no||code n from public.orgs where id=$1', [id])).rows[0].n, '', 'nothing is saved before it is shown');
    await p.click('#setup-box [type=submit]'); await inside(p);
    assert.deepEqual((await q('select reg_no, code from public.orgs where id=$1', [id])).rows[0], own ? { reg_no: number, code: '' } : { reg_no: '', code: '123456' });
    await S.show(p, 'members'); await shows(p, '#ms', own ? number : 'סמל מוסד 123456'); assert.equal(await p.locator('[data-reg]').count(), 0);
    if (own) { await p.fill('[data-kid] [data-k=code]', '222222'); await p.press('[data-kid] [data-k=code]', 'Tab'); await p.waitForFunction(n => document.querySelector('[data-kid] [data-k=name]').value === n, NEXT); }
    S.clean(); await c.close();
  });

test('the admin: a number brings its name in the form of a license and of an owner', async () => {
  const c = await S.context({ realClock: true }); await registry(c); const p = await S.signIn(c, Object.assign(await S.server.addUser({ role: 'admin' }), { admin: true })); await S.show(p, 'members'); await p.click('#mn');
  await p.fill('[data-k=reg]', '580000008'); await p.press('[data-k=reg]', 'Tab'); await p.waitForFunction(n => document.querySelector('[data-k=name]').value === n, OWNER);
  await p.selectOption('[data-k=kind]', 'institution'); await p.fill('[data-k=name]', ''); await p.fill('[data-k=code]', '123456'); await p.press('[data-k=code]', 'Tab'); await p.waitForFunction(n => document.querySelector('[data-k=name]').value === n, SCHOOL); S.clean(); await c.close();
});

test('the question at the entrance is locked after a break like every screen, and is not handed to another account', async () => {
  const add = max_institutions => S.server.addUser({ modules: ['vat'], max_institutions, institutions: [] }), a = await add(5), b = await add(1), c = await S.context({ realClock: true }); await registry(c); await c.clock.install();
  const sign = async (p, u) => { await p.waitForFunction(() => window.turnstile && window.turnstile.o); await p.clock.runFor(50); await p.fill('#li-email', u.email); await p.fill('#li-pass', stub.PASSWORD); await p.click('#v-login button[type=submit]'); await p.waitForSelector('#se-later'); };
  const p = await c.newPage(); await p.goto(S.HOME); await sign(p, a); await p.fill('#se-in', '580000008'); await p.click('#se-add button'); await shows(p, '#setup-box li', OWNER);
  const tab = await c.newPage(); await tab.goto(S.HOME); await tab.waitForSelector('#se-out'); await tab.click('#se-out'); await tab.waitForSelector('#v-login:not([hidden])'); await sign(tab, b);
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForFunction(() => document.querySelector('#se-later') && !document.querySelector('#setup-box li'));
  await tab.clock.fastForward('01:30:00'); await tab.waitForSelector('#v-login:not([hidden])'); assert.equal(await tab.locator('#se-later').count(), 0); S.clean(); await c.close();
});

test('without identify-org.sql nobody is stopped', async () => {
  const id = await org('owner', null, 'בעלות בלי קובץ ' + Date.now()), u = await manager(id); const { c, p } = await enter(u); await inside(p); await S.show(p, 'account'); await connect(p, u);
  await c.route(/rpc\/identify_org/, r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"code":"PGRST202","message":"Could not find the function"}' }));
  await p.reload(); await inside(p); await S.show(p, 'members'); assert.equal(await p.locator('[data-reg]').count(), 0); S.clean(); await c.close();
});
test('only numbers went to the registry', () => assert.ok(asked.length && asked.every(Number.isInteger)));
