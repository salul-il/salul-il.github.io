/* Every screen, on a computer, on a phone and on the narrowest width that is supported (320 pixels):
   it opens, has a heading, shows no broken value, does not scroll sideways, and passes the automatic accessibility
   checks of axe-core (WCAG 2.1, levels A and AA). An automatic check finds only part of the accessibility problems.
   The list of screens comes from the site's own menu, so a new calculator is checked without adding it here. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), { devices } = require('playwright'), H = require('./harness.js');
const axe = require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const phone = devices['iPhone 13'];
const SIZES = {
  computer: { viewport: { width: 1366, height: 900 }, colorScheme: 'light' },
  phone: { viewport: phone.viewport, userAgent: phone.userAgent, isMobile: true, hasTouch: true, colorScheme: 'dark' },
  narrow: { viewport: { width: 320, height: 640 }, colorScheme: 'light' },
};
/* screens that are not calculators, and so are not in the menu's list of topics */
const SYSTEM = ['dashboard', 'new-topic', 'new-year', 'license', 'account', 'activity', 'versions', 'support', 'search', 'mailin', 'info', 'calendar', 'help', 'delete-data',
  'cat-inst', 'cat-staff', 'cat-fin', 'cat-auth', 'cat-misc', 'cat-mine'];
/* problems that were already there when this test was written, by screen and rule. Remove a line when it is fixed. Never add
   a line for a new problem: fix the screen */
const KNOWN = {
  'ofek label-content-name-mismatch': 'the button shows "הסרה" and its hidden label is "הסרת שורה 1"',
};

let S, user, admin;
before(async () => {
  S = await H.open(); const all = await H.modules(S.server);
  user = await S.server.addUser({ modules: all, max_institutions: 3, institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] }, { full_name: 'משתמש לדוגמה' });
  await H.organisation(S.server, user, ['expenses', 'upkeep']);
  admin = Object.assign(await S.server.addUser({ role: 'admin' }, { full_name: 'מנהל לדוגמה' }), { admin: true });
});
after(async () => { if (S) await S.stop(); });

/* everything that is wrong with what is on the page now, as readable lines */
async function faults(p, screen, root = '#main') {
  const found = await p.evaluate(root => {
    const m = document.querySelector(root), t = m.innerText, out = [], d = document.documentElement;
    if (!m.querySelector('h1')) out.push('no heading');
    if (t.trim().length < 20) out.push('the screen is empty');
    const bad = t.match(/.{0,30}(undefined|NaN|\[object|Infinity).{0,20}/); if (bad) out.push('a broken value: ' + bad[0]);
    if (d.scrollWidth > d.clientWidth) out.push(`scrolls sideways by ${d.scrollWidth - d.clientWidth} pixels`);
    return out;
  }, root);
  if (!await p.evaluate(() => !!window.axe)) await p.evaluate(axe);
  /* #toast is a message that fades away, so its contrast depends on the moment */
  const r = await p.evaluate(() => window.axe.run({ exclude: ['#toast'] }, { resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }));
  for (const v of r.violations) if (!KNOWN[screen + ' ' + v.id]) for (const n of v.nodes.slice(0, 3)) found.push(`accessibility, ${v.id}: ${n.target.join(' ')} ${n.html.slice(0, 140)}`);
  return found;
}

for (const [size, options] of Object.entries(SIZES)) test('screens: ' + size, async () => {
  const c = await S.context(options), p = await S.signIn(c, user), bad = {};
  const list = [...SYSTEM, ...await H.topics(p)]; assert.ok(['loan', 'strength', 'expenses'].every(x => list.includes(x)), 'the list of screens is not complete');
  for (const id of list) {
    await S.show(p, id); const f = await faults(p, id);
    if (/לא כלול/.test(await p.locator('#main').innerText()) && id !== 'license') f.push('closed, although the license includes it');
    if (f.length) bad[id] = f;
    if (id === 'people') { for (const x of ['#g1', '#g2']) await p.fill(x, 'example-password-1'); await p.click('#pg button'); await p.waitForSelector('#main .btabs button'); } // locked until a password is chosen
    const tabs = p.locator('#main .btabs button:visible');
    for (let i = 1; i < await tabs.count(); i++) {
      await tabs.nth(i).click(); await S.settle(p);
      const g = await faults(p, id); if (g.length) bad[`${id}, part ${i + 1}`] = g;
    }
  }
  await c.close(); assert.deepEqual(bad, {});
});

test('before signing in: the sign-in form, the request to join, and the privacy page', async () => {
  const bad = {};
  for (const [size, options] of Object.entries(SIZES)) {
    const c = await S.context(options), p = await c.newPage(); await p.goto(S.HOME); await p.waitForSelector('#li-email');
    let f = await faults(p, 'sign-in', '#auth'); if (f.length) bad[size + ' sign-in'] = f;
    await p.click('#tabs [data-v=signup]'); f = await faults(p, 'sign-in', '#auth'); if (f.length) bad[size + ' join'] = f;
    await p.goto(S.HOME + 'privacy.html'); f = await faults(p, 'privacy', 'body'); if (f.length) bad[size + ' privacy'] = f;
    await c.close();
  }
  assert.deepEqual(bad, {});
});

test('the manager screens open after two-factor sign-in, and stay closed to other users', async () => {
  const c = await S.context(SIZES.computer), p = await S.signIn(c, admin), bad = {};
  await S.show(p, 'admin'); await p.waitForSelector('.urow'); const f = await faults(p, 'admin'); if (f.length) bad.admin = f;
  for (const id of ['#aud', '#asup', '#aerr', '#asig']) {
    await S.show(p, 'dashboard'); await S.show(p, 'admin'); await p.waitForSelector('.urow'); await p.click(id); await S.settle(p);
    const g = await faults(p, 'admin ' + id); if (g.length) bad['admin ' + id] = g;
  }
  await c.close(); assert.deepEqual(bad, {});
  const c2 = await S.context(SIZES.computer), q = await S.signIn(c2, user);
  await q.evaluate(() => { location.hash = 'admin'; }); await S.settle(q); assert.equal(await q.locator('.urow').count(), 0); await c2.close();
});

test('a topic outside the license is closed', async () => {
  const c = await S.context(SIZES.computer), p = await S.signIn(c, await S.server.addUser({ modules: ['loan'] }));
  await S.show(p, 'budget'); assert.match(await p.locator('#main').innerText(), /לא כלול/);
  await S.show(p, 'loan'); assert.ok(await p.locator('#lp').isVisible()); await c.close();
});
test('no errors, and no request to another site', () => S.clean());
