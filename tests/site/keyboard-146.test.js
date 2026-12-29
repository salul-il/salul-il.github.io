/* The keyboard and a screen reader on the sample institution: what a check of the marks on the page (axe) does not see.
   Where the focus goes after a press, whether the wrong field gets it, and names that tell apart what repeats. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');

let S, p;
before(async () => {
  S = await H.open(); const c = await S.context();
  p = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 1, institutions: [], license_until: '2099-01-01' }));
  await p.goto(S.HOME + '?demo=1#dashboard'); await p.waitForSelector('.demobar'); await p.waitForSelector('#main h1');
  await S.show(p, 'institution'); await p.click('[data-body="i:900001"]'); await p.waitForSelector('.ipan');
});
after(async () => { if (S) { const bad = S.problems; await S.stop(); assert.deepEqual([...new Set(bad)], []); } });

test('a saved calculation can be moved to another body: with the keyboard, and with the mouse', async () => {
  for (const how of ['keyboard', 'mouse']) {
    await S.show(p, 'loan'); const b = p.locator('#hist [data-assign]').first();
    if (how === 'mouse') await b.click(); else { await b.focus(); await p.keyboard.press('Enter'); }
    await p.waitForSelector('.assign select', { timeout: 3000 });
    assert.ok(await p.evaluate(() => !!document.activeElement.closest('.assign')), how + ': the focus is in the choice'); assert.equal(await p.locator('.opened').count(), 0, how + ': the calculation was not opened');
  }
  await p.selectOption('.assign [data-k=year]', { index: 1 }); const year = await p.$eval('.assign [data-k=year]', e => e.selectedOptions[0].textContent);
  await p.focus('.assign button'); await p.keyboard.press('Enter'); await p.waitForFunction(y => !document.querySelector('.assign') && document.querySelector('#hist').innerText.includes(y), year);
  /* the words beside it still open the calculation */
  await p.click('#hist .t[data-open]', { position: { x: 5, y: 5 } }); await p.waitForSelector('.opened');
});
