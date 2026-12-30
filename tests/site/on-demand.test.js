/* A large file that only one screen uses is downloaded when the screen is opened (data-screen in index.html, assets/later.js).
   The connection may be lost in the middle, and a new version may be published while the page is open. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), H = require('./harness.js');

let S, user;
before(async () => { S = await H.open(); const mods = await H.modules(S.server); user = await S.server.addUser({ modules: mods, max_institutions: 3, institutions: [{ code: '1', name: 'מוסד לדוגמה' }] }, { full_name: 'משתמש לדוגמה' }); await H.organisation(S.server, user, mods); });
after(async () => { if (S) await S.stop(); });

const lines = () => [...fs.readFileSync(path.join(S.files.root, 'index.html'), 'utf8').matchAll(/<script type="later" defer (?:data-for="(\w+)" )?data-screen="([^"]+)" data-src="assets\/([\w-]+)\.js/g)].map(m => ({ who: m[1] || '', screens: m[2].split(' '), name: m[3] }));
const code = f => fs.readFileSync(path.join(S.files.root, 'assets', f), 'utf8');
const here = (p, name) => p.evaluate(n => document.querySelectorAll(`head script[src*="assets/${n}.js"]`).length, name);
const go = (p, id) => p.evaluate(id => { location.hash = id; }, id);
const quiet = () => S.problems.splice(0, S.problems.length, ...S.problems.filter(x => !/Failed to load resource|preload/.test(x)));

/* the code of the screen itself is in a file of everyone, and it runs only when that screen is open, after its files are here */
const SCREEN = { 'timetable-import': { file: 'timetable.js', screens: 'timetable' }, reconcile: { file: 'calcs.js', screens: 'budget mitar' }, ministries: { file: 'calcs.js', screens: 'budget mitar' } };
test('no other file uses what such a file gives, except to empty it at the sign-out', () => {
  const L = lines(), all = fs.readdirSync(path.join(S.files.root, 'assets')).filter(f => f.endsWith('.js')), shared = f => /^org-/.test(f); assert.ok(L.length >= 5);
  for (const x of L) for (const m of code(x.name + '.js').matchAll(/window\.(\w+)\s*=(?!=)/g)) if (m[1] !== 'MosditCalcs') for (const f of all) {
    if (f === x.name + '.js' || x.who === 'shared' && shared(f) || (SCREEN[x.name] || {}).file === f) continue;
    const uses = code(f).split('\n').filter(l => new RegExp(`\\b${m[1]}\\b`).test(l) && !/forEach\(n=>\{if\(window\[n\]\)window\[n\]\.reset\(\)\}\)/.test(l) && !x.screens.some(id => l.includes(`MosditLater.open('${id}',`) && l.indexOf(`MosditLater.open('${id}',`) < l.indexOf(m[1])));   // a part of the first screen that asks for its file itself
    assert.deepEqual(uses, [], `${f} uses ${m[1]}, which may not be there: ${x.name}.js loads only with its screen`);
  }
});

test('a screen whose code is in a file of everyone: its files come with it, and nothing else opens that part', () => {
  for (const [name, w] of Object.entries(SCREEN)) assert.equal((lines().find(x => x.name === name) || { screens: [] }).screens.join(' '), w.screens, name);
  /* the part of mitar is drawn only by the screen of the budget, and the import of a timetable only by the button of its screen */
  const calls = re => fs.readdirSync(path.join(S.files.root, 'assets')).filter(f => f.endsWith('.js')).flatMap(f => code(f).split('\n').filter(l => re.test(l)).map(() => f));
  assert.deepEqual(calls(/MosditCalcs\.mitar\(/), ['budget.js']); assert.deepEqual(calls(/MosditTimetableImport\.\w/), ['timetable.js']); assert.deepEqual(calls(/(MitarReconcile|MosditMinistries)\.\w/), ['calcs.js']);
});

test('each such screen opens, and its file is downloaded then, once', async () => {
  const c = await S.context(), p = await S.signIn(c, user);
  for (const x of lines()) assert.equal(await here(p, x.name), 0, x.name);
  assert.equal(await p.evaluate(() => window.MosditLater.done), true);
  for (const x of lines()) for (const id of x.screens) { await S.show(p, id); await p.waitForFunction(() => ![...document.querySelectorAll('#main > [role=status]')].some(e => /^(טוען|הטעינה)/.test(e.textContent))); assert.equal(await here(p, x.name), 1, id); assert.ok((await p.locator('#main').innerText()).length > 60, id); }
  /* a direct link, and signing out from the screen */
  await go(p, 'ofek'); await p.reload(); await p.waitForFunction(() => /אופק/.test((document.querySelector('#main h1') || {}).textContent)); assert.equal(await here(p, 'scenarios'), 0);
  await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#li-email:visible'); await c.close(); S.clean();
});

test('the connection is lost while the file is on its way: only that screen says so, and the button tries again without a refresh', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await S.loaded(p); let blocked = true, free; const held = new Promise(ok => { free = ok; });
  await c.route(S.HOME + 'assets/ofek.js**', r => blocked ? r.abort() : r.fallback()); await p.evaluate(() => { window.same_ = true; });
  await go(p, 'ofek'); await p.waitForSelector('#main .empty[role=alert] button', { timeout: 20000 }); assert.match(await p.locator('#main').innerText(), /המסך לא נטען/);
  assert.equal(await p.evaluate(() => window.MosditLater.done), true); await S.show(p, 'loan'); assert.equal(await p.locator('#main h1').innerText(), 'הלוואה');
  await go(p, 'ofek'); await p.waitForSelector('#main .empty[role=alert] button', { timeout: 20000 }); blocked = false; await p.click('#main .empty button');
  await p.waitForFunction(() => /אופק/.test((document.querySelector('#main h1') || {}).textContent)); assert.equal(await p.evaluate(() => window.same_), true);
  /* a download that hangs does not hold up another screen, and does not come back over it when it ends */
  await c.route(S.HOME + 'assets/bank-trial.js**', async r => { await held; return r.fallback(); }); await go(p, 'banktrial'); await p.waitForSelector('#main > [role=status]');
  await S.show(p, 'loan'); free(); await p.waitForFunction(() => window.MosditBankTrial); await S.settle(p); assert.equal(await p.locator('#main h1').innerText(), 'הלוואה');
  assert.equal(await here(p, 'bank-trial'), 1); await S.show(p, 'banktrial'); quiet(); await c.close(); S.clean();
});

test('a page that was open while a new version was published does not take a file of that version, and says what to do', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await S.loaded(p); let next = false; const asked = [];
  c.on('request', r => { if (/assets\/ofek/.test(r.url())) asked.push(r.url()); });
  await c.route(S.HOME + 'assets/errors.js**', r => next ? r.fulfill({ contentType: 'text/javascript', body: code('errors.js').replace(/BUILD=(\d+)/, (_, n) => 'BUILD=' + (+n + 1)) }) : r.fallback());
  await p.evaluate(() => { window.same_ = true; }); await c.clock.setFixedTime(new Date('2026-12-24T10:20:00+02:00'));
  /* the same version: the file is taken as usual, and errors.js, which was only asked, did not run again */
  const own = await p.evaluate(() => { window.own_ = window.MosditErrors; return !!window.own_; }); assert.equal(own, true);
  await S.show(p, 'institution'); await p.waitForFunction(() => window.MosditInstitution); assert.equal(await p.evaluate(() => window.own_ === window.MosditErrors), true);
  next = true; await go(p, 'ofek'); await p.waitForSelector('#main .empty[role=alert] button'); assert.match(await p.locator('#main').innerText(), /יש גרסה חדשה/); assert.deepEqual(asked, []);
  /* what is already open goes on, and nothing refreshes the page by itself */
  await S.show(p, 'loan'); assert.equal(await p.evaluate(() => window.same_), true);
  next = false; await go(p, 'ofek'); await p.waitForFunction(() => /אופק/.test((document.querySelector('#main h1') || {}).textContent)); assert.equal(asked.length, 1);
  await c.close(); S.clean();
});

test('a page of an older release took newer screens: one that could not save what is typed does not open, and a refresh brings it back', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await S.loaded(p); await p.evaluate(() => { delete LocalFiles.later; });
  await c.route('**/rpc/log_client_error', r => r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }));   // the table is shared with errors.test.js, which counts its rows
  for (const id of ['cash', 'parents', 'orgbudget', 'funds', 'monthly', 'scenarios']) { await go(p, id); await p.waitForSelector('#main [role=alert]', { timeout: 8000 }).catch(() => assert.fail(id + ' opened')); assert.equal(await p.locator('#main input, #main textarea').count(), 0, id); await S.show(p, 'loan'); }
  S.problems.length = 0; await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); await S.show(p, 'monthly'); assert.equal(await p.locator('#ma').count(), 1); await c.close(); S.clean();
});

test('an older page (index.html) that took a newer app.js: the screens say that there is a new version, and a refresh opens them', async () => {
  const c = await S.context(), names = /<script type="later"[^>]*assets\/(readfile|topics|budget)\.js[^>]*><\/script>\n/g; let old = true;
  const page = fs.readFileSync(path.join(S.files.root, 'index.html'), 'utf8'), older = page.replace(names, ''); assert.equal(page.match(names).length, 3);
  await c.route(u => u.href.split(/[?#]/)[0] === S.HOME, r => old ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: older }) : r.fallback());
  const p = await S.signIn(c, user); await S.loaded(p); assert.equal(await p.evaluate(() => typeof window.MosditTopics), 'undefined');
  for (const id of ['loan', 'budget', 'mitar', 'new-topic', 'payments', 'students']) { await go(p, id); await p.waitForFunction(() => /יש גרסה חדשה/.test(document.querySelector('#main').textContent), null, { timeout: 8000 }).catch(() => assert.fail(id + ' opened')); assert.equal(await p.locator('#main input').count(), 0, id); }
  await go(p, 'dashboard'); await p.waitForSelector('#main .wins'); await go(p, 'support'); await p.waitForSelector('#main textarea'); S.clean();
  await go(p, 'loan'); await p.waitForSelector('#main .empty button'); old = false; await p.click('#main .empty button');
  await p.waitForSelector('#lp'); assert.equal(await p.locator('#main h1').innerText(), 'הלוואה'); await c.close(); S.clean();
});

test('leaving the budget and signing out empties what was read from the files, and the next user starts with an empty screen', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await S.show(p, 'budget');
  const row = Array(21).fill(''); Object.assign(row, { 10: '09/2026', 11: 'א1', 12: 'רגיל', 15: '20', 16: '30', 17: '10', 20: '6000' });
  await p.setInputFiles('#bs', { name: 'sacal.csv', mimeType: 'text/csv', buffer: Buffer.from([Array(21).fill('כותרת').join(','), row.join(',')].join('\n')) });
  await p.waitForFunction(() => /6,000/.test(document.querySelector('#btot').textContent)); await S.show(p, 'loan'); await S.show(p, 'budget'); assert.match(await p.locator('#btot').textContent(), /6,000/);
  await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#li-email:visible');
  await p.fill('#li-email', user.email); await p.fill('#li-pass', 'Test-only-12345'); await p.click('#v-login button[type=submit]'); await p.waitForSelector('#app:not([hidden])');
  await S.show(p, 'budget'); assert.doesNotMatch(await p.locator('#main').innerText(), /6,000|09\/2026/); await c.close(); S.clean();
});
