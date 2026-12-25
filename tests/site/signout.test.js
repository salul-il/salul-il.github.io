/* Signing out empties the page, also when one of the files of an institution's shared screens did not arrive. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, user;
before(async () => { S = await H.open(); user = await S.server.addUser({ modules: await H.modules(S.server) }); });
after(async () => { if (S) await S.stop(); });

for (const file of ['org-money.js', 'org-school.js']) test('signing out when ' + file + ' did not arrive', async () => {
  const c = await S.context(), errs = []; await c.route(S.HOME + 'assets/' + file + '**', r => r.abort());
  const p = await S.signIn(c, user); p.on('pageerror', e => errs.push(e.message)); await p.waitForSelector('#main h1');
  await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#li-email:visible');
  assert.deepEqual(await p.evaluate(() => ['#main', '#nav'].map(q => document.querySelector(q).innerHTML)), ['', '']); assert.deepEqual(errs, []);
  await c.close();
});
