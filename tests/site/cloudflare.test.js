/* The site as Cloudflare Pages will serve it: built by scripts/build-site.sh, with the headers of _headers (pages.js).
   In GitHub all the other tests run on the same build too (SITE in test-site.yml). */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '../..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mosdit-'));
const build = (name, env) => { const out = path.join(TMP, name); execFileSync('bash', [path.join(ROOT, 'scripts/build-site.sh'), out], { env: { ...process.env, CF_PAGES_BRANCH: 'main', MOSDIT_TEST_URL: '', MOSDIT_TEST_KEY: '', ...env } }); return out; };
const LIVE = build('live');
process.env.SITE = LIVE;                                   // before harness.js, which reads it once
const H = require('./harness.js'), { pages } = require('./pages.js');
let S;
before(async () => { S = await H.open(); });
after(async () => { if (S) { await S.stop(); S.clean(); } fs.rmSync(TMP, { recursive: true, force: true }); });

/* every policy the browser refused something for. Firefox asks by itself for an icon, which the site does not have */
const watch = c => c.addInitScript(() => { window.refused_ = []; document.addEventListener('securitypolicyviolation', e => { if (!e.blockedURI.endsWith('/favicon.ico')) window.refused_.push(`${e.effectiveDirective} ${e.blockedURI}`); }); });

test('only the files of the site go up, within the limits of Cloudflare', () => {
  assert.deepEqual(fs.readdirSync(LIVE).filter(f => !/^google\w+\.html$/.test(f)).sort(), ['404.html', '_headers', 'assets', 'config.js', 'index.html', 'privacy.html']);
  const all = fs.readdirSync(LIVE, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.join(f.parentPath, f.name));
  assert.deepEqual(all.filter(f => /\.(sql|md|py|sh|map)$|\.test\./.test(f)), []);
  assert.deepEqual(all.filter(f => fs.statSync(f).size > 25 * 1024 * 1024), [], 'Cloudflare refuses a file over 25 MB');
  const lines = fs.readFileSync(path.join(LIVE, '_headers'), 'utf8').split('\n');
  assert.ok(lines.every(l => l.length <= 2000) && lines.filter(l => /^(\/|https:)/.test(l)).length <= 100);
});

test('every address has the security headers, and one that does not exist is refused', () => {
  const at = pages(LIVE), home = S.HOME.slice(0, -1), all = { 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-opener-policy': 'same-origin', 'strict-transport-security': 'max-age=31536000' };
  for (const [u, status] of [['/', 200], ['/?code=x', 200], ['/privacy', 200], ['/assets/app.js?v=1', 200], ['/privacy.html', 308], ['/index.html?demo=1', 308], ['/assets/none.js', 404], ['/a/b', 404], ['/_headers', 404], ['/supabase/schema.sql', 404], ['/..%2f..%2fetc/passwd', 404]]) {
    const a = at(home + u); assert.equal(a.status, status, u);
    for (const k in all) assert.equal(a.headers[k], all[k], `${u}: ${k}`);
  }
  for (const u of ['/', '/privacy']) assert.match(at(home + u).headers['content-security-policy'], /^default-src 'none'; .*frame-ancestors 'none'$/);
  assert.equal(at(home + '/index.html?demo=1').headers.location, '/?demo=1');
  assert.equal(at(home + '/').headers['x-robots-tag'], undefined);
  for (const h of ['mosdit.pages.dev', 'abc123.mosdit.pages.dev']) assert.equal(at(`https://${h}/`).headers['x-robots-tag'], 'noindex');
});

test('nothing is refused by the policy in any screen, and the sample institution opens in its own tab', async () => {
  const user = await S.server.addUser({ role: 'admin', modules: await H.modules(S.server), max_institutions: 3 }, { full_name: 'משתמש לדוגמה' });
  const c = await S.context(); await watch(c); const p = await S.signIn(c, { ...user, admin: true }), bad = [];
  for (const id of [...await H.topics(p), 'dashboard', 'account', 'admin', 'backup', 'license', 'info', 'calendar', 'support', 'versions']) {
    await S.show(p, id); for (const r of await p.evaluate(() => window.refused_.splice(0))) bad.push(`${id}: ${r}`);
  }
  const [demo] = await Promise.all([c.waitForEvent('page'), p.evaluate(() => { const a = document.createElement('a'); a.href = '?demo=1#dashboard'; a.target = '_blank'; a.rel = 'noopener'; document.body.append(a); a.click(); })]);
  await demo.waitForSelector('.demobar'); bad.push(...await demo.evaluate(() => window.refused_));
  await c.close(); assert.deepEqual(bad, []);
});

test('the privacy page from its old address, and the page for an address that does not exist', async () => {
  const c = await S.context({ viewport: { width: 320, height: 640 } }); await watch(c); const p = await c.newPage();
  await p.goto(S.HOME + 'privacy.html'); await p.waitForURL(S.HOME + 'privacy'); await p.waitForSelector('h1'); assert.deepEqual(await p.evaluate(() => window.refused_), []);
  assert.equal(await p.evaluate(async () => { await document.fonts.ready; return document.fonts.check('17px Assistant', 'א') && document.fonts.size > 0; }), true);
  const before = S.problems.length;
  for (const at of ['no-such-page', 'a/b/c']) {
    const r = await p.goto(S.HOME + at); assert.equal(r.status(), 404); assert.match(await p.innerText('h1'), /העמוד לא נמצא/);
    assert.deepEqual(await p.evaluate(() => window.refused_), []); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  assert.deepEqual(S.problems.splice(before).filter(x => !/^missing file: \/(no-such-page|a\/b\/c)$/.test(x)), []);
  await p.click('a'); await p.waitForSelector('#li-email');
  await c.close();
});

test('another page cannot show the site inside it', async () => {
  const c = await S.context(), p = await c.newPage(), before = S.problems.length;
  await c.route('https://other.invalid/', r => r.fulfill({ contentType: 'text/html', body: `<iframe src="${S.HOME}"></iframe>` }));
  /* auth.js empties a page that is inside another one, so what tells is that the browser did not even start to read it */
  const asked = []; c.on('request', r => asked.push(r.url())); await p.goto('https://other.invalid/'); await p.waitForTimeout(500);
  assert.ok(asked.includes(S.HOME)); assert.deepEqual(asked.filter(u => u.startsWith(S.HOME + 'assets')), []);
  const said = S.problems.splice(before); assert.ok(said.every(x => /X-Frame-Options|frame-ancestors|Framing/i.test(x)), said.join('\n'));
  await c.close();
});

test('a test copy of another branch never talks to the real database', async () => {
  const live = /supabaseUrl: "([^"]+)"/.exec(fs.readFileSync(path.join(LIVE, 'config.js'), 'utf8'))[1], c = await S.context();
  const asked = []; c.on('request', r => { if (!r.url().startsWith(S.HOME)) asked.push(r.url()); });
  try {
    S.files.root = build('empty', { CF_PAGES_BRANCH: 'some-branch' });
    const p = await c.newPage(); await p.goto(S.HOME); await p.waitForSelector('#setup:not([hidden])');
    assert.deepEqual(asked, []);
    assert.throws(() => build('real', { CF_PAGES_BRANCH: 'some-branch', MOSDIT_TEST_URL: live, MOSDIT_TEST_KEY: 'sb_publishable_example' }), /is the real project/);
    const own = 'https://example.supabase.co'; S.files.root = build('test', { CF_PAGES_BRANCH: 'some-branch', MOSDIT_TEST_URL: own, MOSDIT_TEST_KEY: 'sb_publishable_example' });
    for (const f of ['index.html', 'config.js', '_headers']) { const s = fs.readFileSync(path.join(S.files.root, f), 'utf8'); assert.ok(!s.includes(live), f); assert.ok(s.includes(own), f); }
  } finally { S.files.root = LIVE; }
  await c.close();
});
