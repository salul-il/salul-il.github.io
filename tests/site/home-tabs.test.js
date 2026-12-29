/* The box of the first screen: the user adds tabs and changes their order (M-239, assets/hometabs.js), and nothing that was arranged is lost. */
'use strict';
const fs = require('fs'), path = require('path');
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) { await S.stop(); S.clean(); } });
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true };
const person = () => S.server.addUser({ modules: all, max_institutions: 3, license_until: '2099-01-01', institutions: [{ code: '123456', name: 'מוסד לדוגמה' }] }, { full_name: 'משתמש לדוגמה' });
const ids = p => p.$$eval('.ttabs [role=tab]', l => l.map(b => b.dataset.box).join());
const rows = p => p.$$eval('[data-list] li', l => l.map(b => b.dataset.id).join());
const open = p => p.$eval('.ttabs [aria-selected=true]', b => b.dataset.box);
const edit = async p => { if (await p.getAttribute('#tabsEdit', 'aria-expanded') !== 'true') await p.click('#tabsEdit'); await p.waitForSelector('[data-list] li'); };
/* asked from here again and again: the browser's own waiting takes a promise for a yes and does not wait for its answer */
const kept = async (p, ok) => { for (let i = 0; i < 100; i++) { if (ok(await p.evaluate(async () => window.LocalFiles.getNote(await window.Backend.uid(), 'menu')))) return; await p.waitForTimeout(50); } assert.fail('not saved'); };
const saved = (p, f) => kept(p, n => ((n && n.order && n.order['#tabs']) || []).join() === f);
const reload = async p => { await p.reload(); await p.waitForSelector('.ttabs'); await S.settle(p); };
const wide = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);

test('adding and removing: a list that became a tab is not also in its old place, and it is there after a refresh', async () => {
  const u = await person(), c = await S.context(), p = await S.signIn(c, u);
  await p.evaluate(async () => { const P = window.Backend.put; await P({ kind: 'task', key: 's1', name: 'משימה קרובה', src: 'self', done: false, due: '2026-12-26', ts: 1 }); await P({ kind: 'calc', key: 'c1', topic: 'loan', label: 'חישוב שמור', value: '5', detail: '', ts: 2 }); });
  await reload(p); assert.equal(await ids(p), 'mail,self,ext'); assert.equal(await p.locator('.wins #attn').count(), 0); await p.waitForSelector('#attn section');
  await edit(p); assert.equal(await p.locator('[data-off]').count(), 0, 'the lists of tasks are always there');
  for (const k of ['attn', 'calcs', 'dates', 'support']) await p.click(`[data-on=${k}]`);
  assert.equal(await ids(p), 'mail,self,ext,attn,calcs,dates,support'); assert.equal(await p.evaluate(() => document.activeElement.dataset.off), 'support');
  assert.equal(await p.locator('#attn').count(), 1); assert.equal(await p.locator('.hist').count(), 1);
  await saved(p, 'mail,self,ext,attn,calcs,dates,support'); await p.click('[data-close]'); assert.equal(await p.evaluate(() => document.activeElement.id), 'tabsEdit'); assert.ok(!await p.isVisible('#tabsBox'));
  await reload(p); assert.equal(await ids(p), 'mail,self,ext,attn,calcs,dates,support');
  await p.click('[data-box=calcs]'); assert.match(await p.innerText('#win-calcs'), /חישוב שמור/); assert.match(await p.innerText('[data-box=calcs]'), /1/);
  await p.click('[data-box=support]'); await p.waitForFunction(() => /עוד לא שלחת פניות/.test(document.querySelector('#win-support').innerText));
  await p.click('[data-box=dates]'); await p.waitForSelector('#win-dates a[href="#calendar"]');
  /* a task that is opened from the list goes to its own tab */
  await p.click('[data-box=attn]'); await p.waitForFunction(() => Math.abs(document.querySelector('#win-attn').getBoundingClientRect().left - document.querySelector('.wswipe').getBoundingClientRect().left) < 2); await p.click('#win-attn [data-attn=s1]'); assert.equal(await open(p), 'self'); assert.equal(await p.evaluate(() => document.activeElement.dataset.tk), 's1');
  await edit(p); await p.click('[data-off=attn]'); assert.equal(await p.evaluate(() => document.activeElement.dataset.on), 'attn'); assert.equal(await p.locator('.wins #attn').count(), 0); await p.waitForSelector('#attn section');
  await p.click('[data-fresh]'); assert.equal(await ids(p), 'mail,self,ext'); await saved(p, ''); await c.close();
});

test('the order: with the buttons and the keyboard, and the first tab is the one that opens', async () => {
  const c = await S.context(PHONE), p = await S.signIn(c, await person()); await S.settle(p); await edit(p);
  assert.equal(await p.getAttribute('[data-mv="-1"][data-id=mail]', 'aria-disabled'), 'true'); await p.click('[data-mv="-1"][data-id=mail]', { force: true }); assert.equal(await ids(p), 'mail,self,ext');
  await p.focus('[data-mv="-1"][data-id=ext]'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); assert.equal(await ids(p), 'ext,mail,self');
  assert.equal(await p.evaluate(() => document.activeElement.dataset.id + document.activeElement.dataset.mv), 'ext-1'); assert.match(await p.locator('#say').textContent(), /גופים אחרים: מקום 1 מתוך 3/);
  await saved(p, 'ext,mail,self'); await reload(p); assert.equal(await open(p), 'ext');
  await p.setViewportSize({ width: 320, height: 640 }); await edit(p); for (const k of ['dates', 'attn', 'calcs', 'support']) await p.click(`[data-on=${k}]`); assert.ok(!await wide(p));
  /* every button is large enough for a finger, and the open tab is in sight also at the end of a long row */
  assert.deepEqual(await p.$$eval('#tabsBox button, .grip, #tabsEdit, .ttabs button', l => l.map(b => b.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44).length), 0);
  await p.click('[data-close]'); for (const k of ['support', 'ext', 'calcs']) { await p.evaluate(k => document.querySelector(`.ttabs [data-box=${k}]`).click(), k); await p.waitForTimeout(500);
    assert.ok(await p.evaluate(k => { const b = document.querySelector(`.ttabs [data-box=${k}]`).getBoundingClientRect(), r = document.querySelector('.ttabs').getBoundingClientRect(); return b.left >= r.left - 1 && b.right <= r.right + 1; }, k), k); }
  assert.ok(!await wide(p)); await c.close();
});

test('dragging a row by its handle, with a mouse and with a finger. A drag that was cut leaves the order', async () => {
  const c = await S.context(PHONE), p = await S.signIn(c, await person()); await S.settle(p); await edit(p);
  const mid = async s => { await p.locator(s).scrollIntoViewIfNeeded(); const b = await p.locator(s).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  await p.evaluate(() => document.querySelector('[data-list]').scrollIntoView({ block: 'center' }));
  let a = await mid('li[data-id=mail] .grip'), b = await mid('li[data-id=ext] .grip');
  await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x, (a.y + b.y) / 2 + 5, { steps: 5 }); assert.equal(await rows(p), 'self,mail,ext'); await p.mouse.move(a.x, b.y + 5, { steps: 5 }); assert.equal(await ids(p), 'mail,self,ext', 'saved only when it is let go');
  await p.mouse.up(); assert.equal(await ids(p), 'self,ext,mail'); await saved(p, 'self,ext,mail');
  if (H.BROWSER === 'chromium') {
    const t = await c.newCDPSession(p), send = (type, q) => t.send('Input.dispatchTouchEvent', { type, touchPoints: q ? [q] : [] }), y0 = await p.evaluate(() => scrollY);
    a = await mid('li[data-id=mail] .grip'); b = await mid('li[data-id=self] .grip');
    await send('touchStart', a); for (let i = 1; i <= 8; i++) await send('touchMove', { x: a.x, y: a.y + (b.y - 5 - a.y) * i / 8 }); await send('touchEnd'); assert.equal(await ids(p), 'mail,self,ext'); assert.equal(await p.evaluate(() => scrollY), y0, 'the page did not move under the finger');
    a = await mid('li[data-id=mail] .grip'); await send('touchStart', a); for (let i = 1; i <= 8; i++) await send('touchMove', { x: a.x, y: a.y + 20 * i }); assert.notEqual(await rows(p), 'mail,self,ext'); await send('touchCancel'); assert.equal(await rows(p), 'mail,self,ext'); assert.equal(await ids(p), 'mail,self,ext');
  }
  await c.close();
});

test('what was arranged is kept: the menu and the tabs do not take each other back, also from another window, and a tab of a newer version stays', async () => {
  const u = await person(), c = await S.context(), p = await S.signIn(c, u);
  await p.evaluate(async () => { await window.LocalFiles.setNote(await window.Backend.uid(), 'menu', { hide: ['loan'], order: { fin: ['cash', 'strength'], '#tabs': ['ext', 'later-one', 'self'] } }); });
  await reload(p); assert.equal(await ids(p), 'mail,ext,self', 'a list of tasks that is missing in what was saved is still there');
  const q = await c.newPage(); await q.goto(p.url()); await q.waitForSelector('.ttabs'); await S.settle(q);   // the other window, open from before
  await edit(p); await p.click('[data-on=calcs]'); await saved(p, 'mail,ext,self,calcs,later-one');
  await S.show(q, 'menu'); await q.uncheck('[data-show=vat]'); await saved(q, 'mail,ext,self,calcs,later-one');
  const note = await q.evaluate(async () => window.LocalFiles.getNote(await window.Backend.uid(), 'menu')); assert.deepEqual(note.hide.sort(), ['loan', 'vat']); assert.deepEqual(note.order.fin, ['cash', 'strength']);
  await p.click('[data-on=dates]'); await saved(p, 'mail,ext,self,calcs,dates,later-one'); assert.deepEqual((await p.evaluate(async () => window.LocalFiles.getNote(await window.Backend.uid(), 'menu'))).hide.sort(), ['loan', 'vat'], 'what the other window hid');
  /* the menu goes back to the default, and the tabs stay */
  await S.show(q, 'menu'); await q.click('#mreset'); await kept(q, n => !n.hide.length); await saved(q, 'mail,ext,self,calcs,dates,later-one');
  await c.close();
});

test('another user of the same browser gets the usual tabs, and a browser that cannot save says so', async () => {
  const c = await S.context(), p = await S.signIn(c, await person()); await S.settle(p); await edit(p); await p.click('[data-on=support]'); await saved(p, 'mail,self,ext,support');
  await p.evaluate(() => { window.MosditApp.stop(); }); assert.equal(await p.locator('.ttabs').count(), 0); await c.close();
  const c2 = await S.context(), q = await S.signIn(c2, await person()); await S.settle(q); assert.equal(await ids(q), 'mail,self,ext');
  await q.evaluate(() => { window.LocalFiles.setNote = () => Promise.reject(new Error('full')); }); await edit(q); await q.click('[data-on=calcs]'); await q.waitForFunction(() => /השמירה בדפדפן נכשלה/.test(document.body.innerText)); assert.equal(await ids(q), 'mail,self,ext,calcs'); await c2.close();
});

test('every calculator has a picture of its own, in the menu and on its card', async () => {
  const c = await S.context(), p = await S.signIn(c, await person()); await S.settle(p);
  const pic = s => p.$$eval(s, l => l.map(a => [(a.getAttribute('href') || '').slice(1), a.querySelector('svg') ? a.querySelector('svg').innerHTML : '']));
  const cards = await pic('main a.drawer:not([href="#new-topic"])'); assert.ok(cards.length > 20, String(cards.length)); assert.deepEqual(cards.filter(x => !x[1]), []);
  const by = {}; for (const [id, svg] of cards) by[id] = svg;
  for (const id of ['cat-fin', 'cat-inst', 'cat-staff']) { await S.show(p, id).catch(() => 0); for (const [t, svg] of await pic('nav a.sub.tp')) { assert.ok(svg, t); if (by[t]) assert.equal(svg, by[t], t + ': the same picture in both places'); } }
  await c.close();
});

test('the list of the open tab stays in its place, also after the browser moved the strip by itself', async () => {
  const c = await S.context(), p = await S.signIn(c, await person()); await S.settle(p);
  const at = p => p.evaluate(() => { const s = document.querySelector('.wswipe'), i = [...document.querySelectorAll('.ttabs [role=tab]')].findIndex(b => b.getAttribute('aria-selected') === 'true'); return Math.abs(Math.abs(s.scrollLeft) - i * s.clientWidth) <= 2; });
  await p.click('.ttabs [data-box=self]'); await p.waitForFunction(() => document.querySelector('.wswipe').scrollLeft < -500); await p.waitForTimeout(1000); assert.ok(await at(p));
  await p.screenshot({ fullPage: true }); await p.waitForTimeout(500); assert.ok(await at(p)); assert.equal(await open(p), 'self');
  /* a scroll of the user is not taken back */
  const b = await p.locator('.wswipe').boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + 20); await p.mouse.wheel(-b.width, 0); await p.waitForFunction(() => document.querySelector('.ttabs [aria-selected=true]').dataset.box === 'ext'); await p.waitForTimeout(600); assert.equal(await open(p), 'ext'); assert.ok(await at(p));
  await c.close();
});

test('the screen of the editing is downloaded only when it is opened, and a download that failed says so', async () => {
  const c = await S.context(), p = await S.signIn(c, await person()); await S.settle(p); assert.ok(await p.evaluate(() => window.MosditLater.done && !window.MosditHomeTabs));
  let off = true; await c.route('**/assets/hometabs.js*', r => off ? r.abort() : r.fallback());
  await p.click('#tabsEdit'); await p.waitForSelector('#tabsBox [role=alert]'); assert.match(await p.innerText('#tabsBox'), /העריכה לא נטענה/);
  off = false; await p.click('#tabsEdit'); await p.click('#tabsEdit'); await p.waitForSelector('[data-list] li'); await c.close();
  S.problems.splice(0, S.problems.length, ...S.problems.filter(x => !/Failed to load resource|ERR_FAILED|hometabs/.test(x)));
});

test('the page itself is from an older release, without this file: the editing says so and does not stay empty', async () => {
  const c = await S.context(), page = fs.readFileSync(path.join(S.files.root, 'index.html'), 'utf8'), older = page.replace(/<script[^>]*hometabs\.js[^>]*><\/script>/, ''); assert.notEqual(older, page);
  await c.route(u => u.href.split(/[?#]/)[0] === S.HOME, r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: older }));
  const p = await S.signIn(c, await person()); await S.settle(p); assert.equal(await p.locator('script[data-src*=hometabs]').count(), 0);
  await p.click('#tabsEdit'); await p.waitForSelector('#tabsBox [role=alert]'); assert.match(await p.innerText('#tabsBox'), /רעננו את הדף/); assert.equal(await ids(p), 'mail,self,ext'); await c.close();
});

test('a sign-out while the tab of the messages still asks: nothing of the first user is kept for the next one', async () => {
  const c = await S.context(), p = await S.signIn(c, await person()); await S.settle(p);
  const r = await p.evaluate(async () => {
    const keep = [window.Backend, window.MosditLicense], box = () => document.body.appendChild(document.createElement('div')); let go, who = 'first';
    /* no license of one's own, so the server is asked first, and its answer comes only after the sign-out */
    window.MosditLicense = { ...keep[1], valid: () => false };
    window.Backend = { ...keep[0], hasAccess: () => who === 'first' ? new Promise(f => { go = f; }) : Promise.resolve(true), supportList: async () => [{ topic: 'of-the-' + who, created_at: '2026-12-20T10:00:00Z' }] };
    window.MosditSupport.reset(); const a = box(), b = box(), asked = window.MosditSupport.brief(a, () => {}); window.MosditSupport.reset(); go(true); await asked;
    who = 'next'; await window.MosditSupport.brief(b, () => {}); [window.Backend, window.MosditLicense] = keep; const t = [a.innerText, b.innerText]; a.remove(); b.remove(); return t; });
  assert.equal(r[0], ''); assert.match(r[1], /of-the-next/); assert.doesNotMatch(r[1], /of-the-first/); await c.close();
});

test('a press decides also when the strip is slow: the end of the move before it does not open the old list', async () => {
  const c = await S.context(PHONE), p = await S.signIn(c, await person()); await S.settle(p); await p.waitForTimeout(500);
  /* a busy computer: the smooth move that the press asked for has not started yet, and the browser tells of the end of an earlier one */
  await p.evaluate(() => { const s = document.querySelector('.wswipe'), f = s.scrollTo; s.scrollTo = function (o) { if (o.behavior === 'instant') f.call(s, o); }; });
  await p.evaluate(() => { document.querySelector('[data-box=ext]').click(); document.querySelector('.wswipe').dispatchEvent(new Event('scrollend')); });
  assert.equal(await open(p), 'ext'); await p.waitForTimeout(1300); assert.equal(await open(p), 'ext', 'the list that was pressed stays open');
  assert.ok(await p.evaluate(() => Math.abs(document.querySelector('#win-ext').getBoundingClientRect().left - document.querySelector('.wswipe').getBoundingClientRect().left) < 2), 'and it is the one in sight');
  await S.show(p, 'loan'); await S.show(p, 'dashboard'); assert.equal(await open(p), 'ext'); await c.close();
});
