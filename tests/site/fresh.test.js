/* For some minutes after a new version is published, the browser may still open the page of the previous one from its cache
   and receive new files for it, and then the site does not start. The start of errors.js loads such a page again, once, before
   anything is typed in it, and never in a loop. The version of the page is the ?v= in index.html, which is changed here on its way. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), { open } = require('./harness.js');
let S; before(async () => { S = await open(); }); after(() => S.stop());
const html = () => fs.readFileSync(path.join(S.files.root, 'index.html'), 'utf8'), now = () => +/\?v=(\d+)/.exec(html())[1];

/* opens the site when the first `times` answers for the page are of version v. How many times was the page loaded? */
async function loads(v, times) {
  const c = await S.context(); let n = 0;
  await c.route(u => u.href === S.HOME, r => r.fulfill({ contentType: 'text/html', body: n++ < times ? html().replace(/\?v=\d+/g, '?v=' + v) : html() }));
  const p = await c.newPage(); await p.goto(S.HOME).catch(() => {});      // the page may leave while it is still loading
  await p.waitForTimeout(1500); await p.waitForSelector('#li-email', { state: 'visible' });
  const shown = await p.evaluate(() => /v=(\d+)/.exec(document.querySelector('script[src*="errors.js"]').src)[1]);
  await c.close(); return [n, +shown];
}
test('an old page with new files is loaded again, once', async () => {
  assert.deepEqual(await loads(now() - 1, 1), [2, now()], 'the new page arrived');
  assert.deepEqual(await loads(now() - 1, 99), [2, now() - 1], 'the old page is still what the server gives: no loop');
  assert.deepEqual(await loads(now(), 0), [1, now()], 'the page and the files of one version');
  assert.deepEqual(await loads(now() + 1, 99), [1, now() + 1], 'an older file does not send a newer page away');
  S.clean();
});
