/* Keeps the site light on a phone: how much is downloaded before the first screen, how long the first screen and the menu
   take to draw, and that the site opens without the files that load later (assets/later.js).
   When a limit fails, first move the new file to the "later" list in index.html. Raise a limit only when the first screen
   itself needs the new code, and say in the pull request why. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), zlib = require('zlib'), H = require('./harness.js');
const KB = 1024, FIRST = 260 * KB, ALL = 830 * KB, FOR = { shared: 50 * KB, admin: 20 * KB };        // compressed, as GitHub Pages and Cloudflare send them
const DRAW = 60;                                          // milliseconds, on a computer. A slow phone takes about six times more

let S, user;
before(async () => { S = await H.open(); user = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '1', name: 'מוסד לדוגמה' }] }, { full_name: 'משתמש לדוגמה' }) });
after(async () => { if (S) await S.stop(); });

const list = () => [...fs.readFileSync(path.join(S.files.root, 'index.html'), 'utf8').matchAll(/<(script|link)\b[^>]*?\b(data-src|src|href)="((?:assets\/|config\.js)[^"?]*)[^>]*>/g)].map(m => ({ later: m[2] === 'data-src', who: (/data-for="(\w+)"/.exec(m[0]) || [])[1] || '', screen: (/data-screen="([^"]+)"/.exec(m[0]) || [])[1] || '', file: m[3], tag: m[0] }));
const size = f => { const b = fs.readFileSync(path.join(S.files.root, f)); return /\.woff2$/.test(f) ? b.length : zlib.gzipSync(b).length; };

test('download: what comes before the first screen, and everything together, stay within the limit', () => {
  const L = list(), sum = l => l.reduce((s, x) => s + size(x.file), 0) + size('index.html'), kb = n => Math.round(n / KB) + ' KB';
  const first = L.filter(x => !x.later), big = l => l.map(x => [x.file, size(x.file)]).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([f, n]) => f + ' ' + kb(n)).join(', ');
  assert.ok(L.some(x => x.later), 'no file loads later');
  assert.ok(sum(first) <= FIRST, `${kb(sum(first))} before the first screen, the limit is ${kb(FIRST)}. The largest: ${big(first)}`);
  const everyone = L.filter(x => !x.who && !x.screen), only = w => L.filter(x => x.who === w && !x.screen).reduce((s, x) => s + size(x.file), 0);
  assert.ok(sum(everyone) <= ALL, `${kb(sum(everyone))} for every user, the limit is ${kb(ALL)}. The largest: ${big(everyone)}`);
  /* the files that only some of the users download, on top of the others */
  for (const w of new Set(L.map(x => x.who).filter(Boolean))) assert.ok(only(w) <= FOR[w], `${kb(only(w))} for "${w}", the limit is ${kb(FOR[w] || 0)}`);
  for (const x of L) if (x.later) assert.match(x.tag, /^<script type="later" defer (data-for="(shared|admin)" )?(data-screen="[a-z ]+" )?data-src="[^"]+\?v=\d+">$/, 'a line that loads later is not written as the others');
});

test('drawing: the first screen, a field and the menu are drawn quickly', async () => {
  const c = await S.context(), p = await S.signIn(c, user), slow = [];
  for (const id of ['dashboard', 'cat-inst']) {
    await S.show(p, id);
    const ms = await p.evaluate(() => { const t = []; for (let i = 0; i < 15; i++) { const a = performance.now(); window.MosditApp.route(); t.push(performance.now() - a); } return t.sort((a, b) => a - b)[7]; });
    if (ms > DRAW) slow.push(`${id}: ${Math.round(ms)} milliseconds, the limit is ${DRAW}`);
  }
  await c.close(); assert.deepEqual(slow, []);
});

test('without the files that load later, the first screens work, and any other screen waits, says when it failed and tries again', async () => {
  const c = await S.context({ viewport: { width: 390, height: 800 } }), later = new Set(list().filter(x => x.later).map(x => '/' + x.file)); let blocked = true;
  await c.route(S.HOME + 'assets/**', r => blocked && later.has(new URL(r.request().url()).pathname) ? r.abort() : r.fallback());
  const p = await c.newPage(), text = () => p.locator('#main').innerText(), go = id => p.evaluate(id => { location.hash = id; }, id);
  await p.goto(S.HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o);
  await p.fill('#li-email', user.email); await p.fill('#li-pass', 'Test-only-12345'); await p.click('#v-login button[type=submit]');
  await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1');
  for (const id of ['cat-inst', 'cat-mine', 'support', 'license', 'info', 'calendar', 'help', 'dashboard']) {
    await p.evaluate(id => { document.querySelector('#main').before_ = true; location.hash = id; }, id);
    await p.waitForFunction(() => { const m = document.querySelector('#main'); return !m.before_ && m.querySelector('h1'); });
    assert.doesNotMatch(await text(), /undefined|NaN/, id);
  }
  assert.equal(await p.evaluate(() => window.MosditLater.done), false);
  const own = S.problems.filter(x => !/Failed to load resource|preload/.test(x)); assert.deepEqual(own, []);
  await go('loan'); await p.waitForSelector('#main .empty[role=alert] button'); assert.match(await text(), /המסך לא נטען/);
  /* leaving in the middle: the screen that was asked for first does not come back over the one that is open now */
  blocked = false; await p.click('#main .empty button'); await go('timetable'); await go('support');
  await S.loaded(p); await S.settle(p); assert.match(await p.locator('#main h1').innerText(), /פנייה/);
  await S.show(p, 'loan'); assert.equal(await p.locator('#main h1').innerText(), 'הלוואה');
  await S.show(p, 'dashboard'); await p.waitForSelector('#attn', { state: 'attached' });
  /* each file ran once */
  assert.equal(await p.evaluate(() => { const l = [...document.querySelectorAll('head script[src*="assets/"]')].map(s => s.src.replace(/&try=\d/, '')); return l.length - new Set(l).size; }), 0);
  S.problems.splice(0, S.problems.length, ...S.problems.filter(x => !/Failed to load resource|preload/.test(x)));
  await c.close();
});

test('signing out while the files are still loading, and a direct link to a screen that waits for them', async () => {
  const c = await S.context(); let p = await S.signIn(c, user);
  await c.route(S.HOME + 'assets/calcs.js**', async r => { await new Promise(ok => setTimeout(ok, 1500)); return r.fallback(); });
  await p.goto(S.HOME + '#loan'); await p.reload();
  await p.waitForFunction(() => /הלוואה/.test((document.querySelector('#main h1') || {}).textContent)); await S.loaded(p);
  /* the file waits until the user signed out. In another tab, because after a refresh Safari takes the file from its memory */
  let free; const held = new Promise(ok => { free = ok; }); await c.route(S.HOME + 'assets/calcs.js**', async r => { await held; return r.fallback(); });
  await p.close(); p = await c.newPage(); await p.goto(S.HOME + '#loan', { waitUntil: 'commit' }); await p.waitForSelector('#main [role=status]');
  await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#li-email:visible'); free(); await S.loaded(p);
  assert.equal(await p.locator('#main').evaluate(m => m.innerHTML), '');
  await c.close();
});

/* the site opened again by the same user, after files were blocked. After a refresh Safari takes the files from its memory, so there it is another tab */
const again = async (c, p) => { if (H.BROWSER !== 'webkit') { await p.reload(); return p; } await p.close(); const n = await c.newPage(); await n.goto(S.HOME); return n; };

/* the server says that an institution shares its data: the screens for it are loaded too */
const sharing = c => c.route(/rpc\/vault_state/, r => r.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json',
  body: JSON.stringify({ on: true, need_2fa: false, waiting: [], orgs: [{ id: 'o1', name: 'מוסד לדוגמה', code: '1', module: 'payees', can_write: true, manages: true }] }) }));
test('files for some of the users: not downloaded by others, and loaded when the user needs them', async () => {
  const c = await S.context(), p = await S.signIn(c, user), some = () => p.evaluate(() => [...document.querySelectorAll('head [src*="assets/"], head link[rel=preload]')].map(x => (x.src || x.href).match(/assets\/([\w-]+)\.js/)).filter(m => m && /^(org-(vault|money|school|work|move)|jobs|export-watch)$/.test(m[1])).map(m => m[1]));
  await S.show(p, 'loan'); assert.deepEqual(await some(), []); assert.equal(await p.evaluate(() => typeof window.MosditVault), 'undefined');
  /* sharing was turned on while the site is open: the next screen waits for the files, once */
  await sharing(c); await p.evaluate(() => window.MosditShared.load()); assert.equal(await p.evaluate(() => window.MosditLater.done), false);
  /* the screen is what asks for the files, so it is opened before show(), which waits until nothing is missing */
  await p.evaluate(() => { location.hash = 'payees'; }); await S.loaded(p); await S.show(p, 'payees'); assert.equal((await some()).length, 10); assert.equal(await p.evaluate(() => window.MosditVault.has('payees')), true);
  await c.close();
  const a = await S.context(), admin = await S.server.addUser({ role: 'admin' }), q = await S.signIn(a, { ...admin, admin: true });
  await S.show(q, 'activity'); assert.deepEqual(await q.evaluate(() => [typeof window.MosditJobs, typeof window.MosditExportWatch, typeof window.MosditVault]), ['object', 'object', 'undefined']);
  await a.close(); S.clean();
});

test('signing out when one of the shared screens of an institution did not arrive', async () => {
  const c = await S.context(), errs = []; let p = await S.signIn(c, user);
  await sharing(c); await c.route(S.HOME + 'assets/org-work.js**', r => r.abort()); p = await again(c, p); p.on('pageerror', e => errs.push(e.message)); await p.waitForSelector('#main h1');
  await p.waitForFunction(() => window.MosditVault && MosditLater.failed, null, { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#li-email:visible');
  assert.equal(await p.locator('#main').evaluate(m => m.innerHTML), ''); assert.equal(await p.locator('#nav').evaluate(m => m.innerHTML), ''); assert.deepEqual(errs, []);
  await c.close();
});

test('the files that load later are asked for only when the first screen is there, and no part of it is missing in silence', async () => {
  const later = new Set(list().filter(x => x.later).map(x => '/' + x.file)), isLater = u => later.has(new URL(u).pathname);
  const c = await S.context(); let p = await S.signIn(c, user);
  /* a refresh of a signed-in user: the user's data is asked for before the files */
  const asked = []; c.on('request', r => asked.push(r.url())); await p.reload({ waitUntil: 'commit' }); await p.waitForFunction(() => window.MosditLater && window.MosditLater.done);
  const first = asked.findIndex(isLater); assert.ok(first > 0); assert.ok(asked.slice(0, first).some(u => /\/rest\/v1\/items/.test(u)), 'the files came before the data');
  assert.match(await p.locator('#nav .ver').textContent(), /^גרסה \d/);
  /* the files do not arrive: the first screen says what was not checked. The choice at the top does not break a screen that waits */
  let blocked = true; await c.route(S.HOME + 'assets/**', r => blocked && isLater(r.request().url()) ? r.abort() : r.fallback());
  p = await again(c, p); await p.waitForSelector('#attn [role=alert] button'); assert.match(await p.locator('#attn').innerText(), /לא נבדק מה דורש טיפול/); assert.equal(await p.locator('#nav .ver').textContent(), 'גרסאות המערכת');
  await p.evaluate(() => { location.hash = 'payments'; }); await p.waitForSelector('#main > [role=alert]'); await p.selectOption('#ctxYear', { index: 2 }); await p.selectOption('#ctxYear', { index: 0 });
  assert.match(await p.locator('#main').innerText(), /המסך לא נטען/);
  /* back on the line soon after: everything comes by itself */
  await p.evaluate(() => { location.hash = 'dashboard'; }); await p.waitForSelector('#attn [role=alert] button');
  blocked = false; await p.evaluate(() => dispatchEvent(new Event('online'))); await S.loaded(p); await S.settle(p); assert.equal(await p.locator('#attn [role=alert]').count(), 0);
  /* back after a long time: there may be a new version, so files are not added to the old page, and the button refreshes it */
  /* the user chose a lock after two hours, so that an hour later the site is still open */
  await p.evaluate(() => window.Backend.setPrefs({ idle_min: 120 }));
  blocked = true; p = await again(c, p); await p.waitForSelector('#attn [role=alert] button'); await c.clock.setFixedTime(new Date('2026-12-24T11:00:00+02:00')); blocked = false;
  await p.evaluate(() => { window.same_ = true; dispatchEvent(new Event('online')); }); await S.settle(p); assert.equal(await p.evaluate(() => window.MosditLater.done), false);
  await p.click('#attn [role=alert] button'); await p.waitForFunction(() => !window.same_ && window.MosditLater && window.MosditLater.done);
  S.problems.splice(0, S.problems.length, ...S.problems.filter(x => !/Failed to load resource|preload/.test(x))); await c.close();
});

test('a file that the server does not have is reported to the admin, and a download that hangs offers a refresh', async () => {
  const c = await S.context({ realClock: true }); let p = await S.signIn(c, user); const count = async () => (await S.server.root.query("select coalesce(sum(hits),0)::int n from public.client_errors where place like 'calcs.js%'")).rows[0].n, was = await count();
  await c.route(S.HOME + 'assets/calcs.js**', r => r.fulfill({ status: 404, body: '' })); p = await again(c, p); await p.waitForSelector('#attn [role=alert] button');
  /* a browser that does not tell the answer of the server (Safari) cannot tell a missing file from a lost connection, and reports nothing */
  const told = await p.evaluate(() => 'responseStatus' in PerformanceResourceTiming.prototype) ? 1 : 0;
  for (let i = 0; i < 50 && told && await count() === was; i++) await p.waitForTimeout(100);
  assert.equal(await count(), was + told);
  await c.close();
  const d = await S.context({ realClock: true }); await S.signIn(d, user); await d.route(S.HOME + 'assets/calcs.js**', () => {});
  const q = await d.newPage(); await q.goto(S.HOME + '#loan', { waitUntil: 'commit' }); await q.waitForSelector('#main [role=status]');
  await q.waitForSelector('#main [role=status] button', { timeout: 25000 }); assert.match(await q.locator('#main').innerText(), /נמשכת יותר מהרגיל/);
  S.problems.splice(0, S.problems.length, ...S.problems.filter(x => !/Failed to load resource|preload/.test(x))); await d.close();
});

test('nothing failed in the browser', () => S.clean());
