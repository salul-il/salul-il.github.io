/* What was asked for in the menu and is easy to lose: the field of reports to authorities lists the screens that prepare one
   (M-123), and the user's own dates are one press away also before any date of the ministry was published (M-009). */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, full, one;
before(async () => { S = await H.open(); full = await S.server.addUser({ modules: ['strength', 'docs', 'students', 'vacation'] }); one = await S.server.addUser({ modules: ['loan'] }); });
after(async () => { if (S) await S.stop(); });

test('reports to authorities: every screen that prepares a report, by the license, and each still in its own field', async () => {
  const c = await S.context(), p = await S.signIn(c, full);
  const at = async cat => { await S.show(p, cat); return p.locator('#main a.drawer').evaluateAll(l => l.map(a => a.getAttribute('href').slice(1))); };
  const auth = await at('cat-auth'), inst = await at('cat-inst');
  assert.deepEqual(auth.sort(), ['audit', 'docs', 'students', 'vacation']);
  for (const id of ['docs', 'students', 'vacation']) assert.ok(inst.includes(id), id);
  /* opening it from there marks its own field, so there is one place marked in the menu */
  await S.show(p, 'docs'); assert.equal(await p.locator('#nav [aria-current=page]').count(), 1);
  await c.close();
  const c2 = await S.context(), p2 = await S.signIn(c2, one); await S.show(p2, 'cat-auth'); assert.deepEqual(await p2.locator('#main a.drawer').evaluateAll(l => l.map(a => a.getAttribute('href'))), ['#students'], 'the only one that is open without a license'); await c2.close();
});

test('my own dates: in the menu and in the search, with no published date', async () => {
  const c = await S.context(), p = await S.signIn(c, one);
  await p.waitForSelector('#nav a[href="#calendar"]'); await p.click('#nav a[href="#calendar"]'); await p.waitForSelector('#cf');
  await p.fill('#cn', 'פגישה עם היועץ'); await p.fill('#cdt', '2027-02-10'); await p.click('#cf [type=submit]');
  await p.waitForSelector('#main .ulist >> text=פגישה עם היועץ');
  await p.fill('#q', 'מועדים ומשימות'); await p.waitForSelector('#sres a[href="#calendar"]');
  await c.close();
});
