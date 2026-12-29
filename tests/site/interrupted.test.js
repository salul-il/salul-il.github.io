/* Work that is cut in the middle: no connection, an answer that was lost, a slow answer, a double press, and the end of the
   8 hours or of the quiet time while typing. What was typed stays, and nothing is saved twice (M-135, M-220). All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), H = require('./harness.js');
const SITE = path.resolve(process.env.SITE || path.join(__dirname, '../..')), SUPABASE = /supabaseUrl: "([^"]+)"/.exec(fs.readFileSync(path.join(SITE, 'config.js'), 'utf8'))[1];
const WRITES = /\/(items|support_messages)$|\/rpc\/(save_once|admin_save_org|org_add_institution|admin_save_content)$/, own = { amuta: '580000008', amuta_name: 'עמותה לדוגמה' };
let S, all, user, admin, p, a, mode = 'ok', sent = 0;     // mode: what happens to the next saves
const n = async (sql, v = []) => +(await S.server.root.query(sql, v)).rows[0].n;
const items = kind => n('select count(*) n from public.items where user_id=$1 and kind=$2', [user.id, kind]);
const line = q => q.route(SUPABASE + '/rest/**', async r => {
  const x = r.request(); if (mode === 'ok' || !WRITES.test(new URL(x.url()).pathname) || !['POST', 'PATCH'].includes(x.method())) return r.fallback();
  if (x.url().endsWith('/save_once') && S.server.absent.has('save_once')) return r.fallback();   // ABSENT: only a question whether it is there
  sent++;
  if (mode === 'off') return r.abort('internetdisconnected');
  if (mode === 'slow') { await new Promise(d => setTimeout(d, 1200)); return r.fallback(); }
  await S.server.answer(x.method(), x.url(), x.postDataJSON(), x.headers().authorization); return r.abort('connectionreset');   // lost: written, and nobody was told
});
const settled = async (q, ms = 500) => { await q.waitForTimeout(ms); mode = 'ok'; };
const has = (q, sel, re) => q.waitForFunction(([s, t]) => [...document.querySelectorAll(s)].some(e => new RegExp(t).test(e.textContent)), [sel, re.source]);

before(async () => {
  S = await H.open(); all = await H.modules(S.server);
  user = await S.server.addUser({ modules: all, max_institutions: 2, institutions: [{ code: '111111', name: 'מוסד א', ...own }] });
  admin = { ...(await S.server.addUser({ role: 'admin' })), admin: true };
  p = await S.signIn(await S.context({ realClock: true }), user); a = await S.signIn(await S.context({ realClock: true }), admin); await line(p); await line(a);
});
after(async () => { if (S) await S.stop(); });

/* every screen that opens something new. go: fills it. b: the button. count: how many there are. typed: a field and its value */
const NEW = {
  'a calculation': { q: () => p, go: async () => { await S.show(p, 'vat'); await p.fill('#va', '100'); }, b: '#vs', count: () => items('calc'), typed: ['#va', '100'] },
  'a personal topic': { q: () => p, go: async () => { await S.show(p, 'new-topic'); await p.fill('#nn', 'נושא בדוי'); }, b: '#nf [type=submit]', count: () => items('topic'), typed: ['#nn', 'נושא בדוי'] },
  'a task': { q: () => p, go: async () => { await S.show(p, 'dashboard'); await p.locator('.tadd input').first().fill('משימה בדויה'); }, b: '.tadd button >> nth=0', count: () => items('task'), typed: ['.tadd input >> nth=0', 'משימה בדויה'] },
  'a message to the admin': { q: () => p, go: async () => { await S.show(p, 'support'); await p.fill('#sfb', 'פנייה בדויה'); }, b: '#sf [type=submit]', count: () => n('select count(*) n from public.support_messages where user_id=$1', [user.id]), typed: ['#sfb', 'פנייה בדויה'] },
  'an owner': { q: () => a, go: async () => { await S.show(a, 'members'); await a.click('#mn'); await a.fill('#me [data-k=name]', 'בעלות שנשלחה בניתוק'); }, b: '#me [type=submit]', count: () => n('select count(*) n from public.orgs where name=$1', ['בעלות שנשלחה בניתוק']), typed: ['#me [data-k=name]', 'בעלות שנשלחה בניתוק'] },
  'an institution of an owner': { q: () => a, go: async () => { await S.server.root.query("insert into public.orgs(kind,name,modules,license_until,max_institutions) select 'owner','בעלות נוספת','{expenses}','2099-01-01',9 where not exists (select 1 from public.orgs where name='בעלות נוספת')"); await a.evaluate(() => MosditMembers.load()); await S.show(a, 'members');
    await a.selectOption('#mo', { label: (await a.locator('#mo option', { hasText: 'בעלות נוספת' }).innerText()).trim() });
    await a.fill('[data-kid] [data-k=name]', 'מוסד בדוי'); }, b: '[data-kid] [type=submit]', count: () => n("select count(*) n from public.orgs where name='מוסד בדוי'"), typed: ['[data-kid] [data-k=name]', 'מוסד בדוי'] },
  'an item of the information center': { q: () => a, go: async () => { await S.show(a, 'info'); await a.locator('[data-new], #inew, button:has-text("פריט חדש")').first().click(); await a.fill('#ie-title', 'פריט בדוי'); }, b: '#ief [type=submit]', count: () => n("select count(*) n from public.site_content where data->>'title'='פריט בדוי'"), typed: ['#ie-title', 'פריט בדוי'] },
};
for (const [name, x] of Object.entries(NEW)) test(`${name}: no connection, a lost answer, and a double press on a slow line`, async () => {
  const q = x.q(), press = () => q.locator(x.b).click(); let was = await x.count();
  await x.go(); mode = 'off'; await press(); await settled(q);
  assert.equal(await x.count(), was); assert.equal(await q.locator(x.typed[0]).inputValue(), x.typed[1], 'what was typed stays');
  assert.match((await q.locator('#toast').innerText()) + (await q.locator('#main [role=alert]').allInnerTexts()).join(), /החיבור/, 'the message says that it is the connection');
  mode = 'lost'; await press(); await settled(q); assert.equal(await x.count(), was + 1); assert.equal(await q.locator(x.typed[0]).inputValue(), x.typed[1]);
  await press(); await settled(q, 1800); assert.equal(await x.count(), was + 1, 'pressing again after a lost answer');
  was = await x.count(); await x.go(); mode = 'slow'; sent = 0; await q.locator(x.b).dblclick(); await settled(q, 2600);
  assert.equal(await x.count(), was + 1, 'a double press'); assert.equal(sent, 1);
});

test('the same calculation may be saved again later, and another one at once', async () => {
  const was = await items('calc'); await S.show(p, 'vat'); await p.fill('#va', '200'); await p.click('#vs'); await settled(p, 1800); await p.click('#vs'); await settled(p, 300);
  await p.fill('#va', '300'); await p.click('#vs'); await settled(p); assert.equal(await items('calc'), was + 3);
});

test('a slow save says that it is still going on', async () => {
  await S.show(p, 'vat'); await p.fill('#va', '400'); let open; const wait = new Promise(d => { open = d; });
  await p.route(SUPABASE + '/rest/v1/items**', async r => { await wait; await r.fallback(); }); await p.click('#vs'); await has(p, '#toast', /עוד שומר/); open(); await has(p, '#toast', /נשמר בתיק/);
  await p.unroute(SUPABASE + '/rest/v1/items**');
});

test('a document of the institution that was not saved keeps its name in the field', async () => {
  await S.show(p, 'docs'); if (!await p.locator('#don').isVisible()) await p.locator('#main details:has(#don) summary').click();
  await p.fill('#don', 'מסמך בדוי'); mode = 'off'; await p.locator('#do [type=submit]').click(); await settled(p); assert.equal(await p.inputValue('#don'), 'מסמך בדוי');
  await p.locator('#do [type=submit]').click(); await settled(p); const own = async () => Object.values((await S.server.root.query("select data->'own' o from public.items where user_id=$1 and kind='docs' and key like 'docs-%'", [user.id])).rows[0].o);
  assert.deepEqual(await own(), ['מסמך בדוי']);
});

test('no connection when the sign-in is checked again: the screen and what was typed stay', async () => {
  await S.show(p, 'vat'); await p.fill('#va', '500'); await p.route(SUPABASE + '/**', r => r.abort('internetdisconnected'));
  await p.evaluate(() => document.querySelector('#pe-check').click());   // the same check as after the sign-in was renewed
  await p.waitForTimeout(12000);      // a request that failed is tried again three times first
  
  assert.ok(await p.locator('#app').isVisible()); assert.equal(await p.inputValue('#va'), '500'); await p.unroute(SUPABASE + '/**');
});

/* signs in again on the page that locked itself */
const back = async (q, u) => { await q.fill('#li-email', u.email); await q.fill('#li-pass', 'Test-only-12345'); await q.click('#v-login button[type=submit]'); await q.waitForSelector('#app:not([hidden])'); await q.waitForSelector('#main h1'); await S.settle(q); };
const later = (q, ms) => q.evaluate(ms => { const d = Date.now; Date.now = () => d() + ms; document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true })); }, ms);
const locked = q => q.waitForSelector('#v-login:not([hidden])', { timeout: 40000 });
const found = async (q, says) => {
  await has(q, '#amsg', says); assert.match(await q.locator('#amsg').innerText(), /מחכה כאן/);
  assert.equal(await q.evaluate(() => sessionStorage.getItem('mosdit-typed')), null, 'nothing is left in the storage of a locked page'); assert.equal(await q.locator('#main').innerText(), '');
};
test('the 8 hours ended while typing: the same user goes on from the same place', async () => {
  const c = await S.context({ realClock: true }), TOKEN = SUPABASE + '/auth/v1/token**', code = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  await c.route(TOKEN, async r => {                       // a sign-in that started almost 8 hours ago
    const x = r.request(); if (x.method() !== 'POST') return r.fallback();
    const [status, body] = await S.server.answer('POST', x.url(), x.postDataJSON(), x.headers().authorization), [h, b, s] = body.access_token.split('.'), claims = JSON.parse(Buffer.from(b, 'base64url'));
    claims.amr[0].timestamp = claims.iat - 8 * 3600 + 12; body.access_token = [h, code(claims), s].join('.');
    return r.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  });
  const q = await S.signIn(c, user); await has(q, '#capwarn', /המערכת תתנתק בעוד/); await S.show(q, 'salary'); await q.fill('#gr', '9000');
  await locked(q); await found(q, /עברו 8 שעות/); await c.unroute(TOKEN);
  await back(q, user); assert.equal(await q.evaluate(() => location.hash), '#salary'); assert.equal(await q.inputValue('#gr'), '9000'); await c.close();
});

test('nobody was there while typing: the same user finds it again, and another one does not', async () => {
  const c = await S.context({ realClock: true }), q = await S.signIn(c, user), other = await S.server.addUser({ modules: all, institutions: [] });
  await S.show(q, 'salary'); await q.fill('#gr', '9000'); await later(q, 31 * 6e4); await locked(q); await found(q, /ללא פעילות/);
  await back(q, user); await S.show(q, 'salary'); assert.equal(await q.inputValue('#gr'), '9000');
  await later(q, 31 * 6e4); await locked(q); await back(q, other); await S.show(q, 'salary'); assert.equal(await q.inputValue('#gr'), '');
  /* signing out by hand removes it, also for the same user */
  await q.fill('#gr', '7000'); await q.click('#logout'); await locked(q); assert.doesNotMatch(await q.locator('#amsg').innerText(), /מחכה/); await back(q, other); await S.show(q, 'salary'); assert.equal(await q.inputValue('#gr'), ''); await c.close();
});

test('no errors, and no request to another site', () => { S.problems.splice(0, S.problems.length, ...S.problems.filter(x => !/ERR_(INTERNET_DISCONNECTED|CONNECTION_RESET|FAILED)|Cross-Origin Request Blocked/.test(x))); S.clean(); });
