/* The button "איך משתמשים" opens the guide of the screen, also of a tab that has a guide of its own, and a guide of a screen
   that the user cannot open is not listed. The texts here are invented: the real ones are only in the database. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, all;
const put = (key, kind, data) => S.server.root.query('insert into public.site_content(key,kind,data,status,visible,sort) values($1,$2,$3,$4,true,$5)', [key, kind, JSON.stringify(data), 'partial', 1]);
const guide = (id, go) => put('faq:g-' + id, 'faq', { q: 'מדריך ' + id, a: 'הסבר', group: 'guide', steps: ['צעד'], go });
before(async () => {
  S = await H.open(); all = await H.modules(S.server); await S.server.root.query('delete from public.site_content');
  for (const k of ['budget', 'mitar', 'parts', 'files']) await put('screen:' + k, 'screen', { text: 'הסבר ' + k });
  for (const [k, go] of [['budget', 'budget'], ['mitar', 'mitar'], ['parts', 'budget'], ['files', 'budget'], ['members', 'members']]) await guide(k, go);
});
after(async () => { if (S) { await S.server.root.query('delete from public.site_content'); await S.stop(); } });

test('every tab of the budget screen opens its own guide', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser({ modules: all }));
  for (const [tab, key] of [['', 'budget'], ['mitar', 'mitar'], ['parts', 'parts'], ['files', 'files']]) {
    await S.show(p, 'budget'); if (tab) { await p.click(`#main [data-bt=${tab}]`); await S.settle(p); }
    await p.click('#main [data-gd]'); await p.waitForSelector('#main [data-h][open]');
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#main [data-h][open]')].map(x => x.dataset.h)), ['faq:g-' + key]);
  }
  S.clean(); await c.close();
});

test('the guide for inviting people is listed only for who can invite', async () => {
  for (const [who, shown] of [[{ modules: all }, 0], [{ role: 'admin' }, 1]]) {
    const u = Object.assign(await S.server.addUser(who), { admin: who.role === 'admin' }), c = await S.context(), p = await S.signIn(c, u);
    await S.show(p, 'help'); assert.equal(await p.locator('#main [data-h="faq:g-members"]').count(), shown); await c.close();
  }
  S.clean();
});
