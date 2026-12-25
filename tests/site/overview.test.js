/* The top of the first screen (assets/overview.js) and the tabs of the tasks under it (tabs in assets/tasks.js): what each card
   says, and moving between the lists with a finger, with the keyboard and by a link from another part of the page. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) { await S.stop(); S.clean(); } });
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true };
const person = o => S.server.addUser({ modules: all, max_institutions: 3, license_until: '2099-01-01', institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000001', amuta_name: 'עמותה לדוגמה' }, { code: '654321', name: 'מוסד שני' }], ...o }, { full_name: 'משתמש לדוגמה' });
const again = async p => { await S.show(p, 'loan'); await S.show(p, 'dashboard'); };
/* the published dates are one list for all the tests that run now, so here they are given by the test. The screen is drawn again */
const dates = async (p, next = null) => { await p.evaluate(n => { window.MosditInfo.nearest = async () => ({ page: true, next: n }); }, next); await again(p); };
const card = async (p, k) => { await p.waitForFunction(k => { const a = document.querySelector(`[data-ov="${k}"]`); return a && a.className !== 'wait'; }, k); return (await p.locator(`[data-ov="${k}"]`).innerText()).replace(/\s+/g, ' ').trim(); };
const state = p => p.evaluate(() => { const s = document.querySelector('.wswipe'), w = [...document.querySelectorAll('.win')];
  return { sel: [...document.querySelectorAll('.ttabs [role=tab]')].findIndex(b => b.getAttribute('aria-selected') === 'true'), at: Math.round(Math.abs(s.scrollLeft) / s.clientWidth * 100) / 100, free: w.map(x => !x.inert), focus: document.activeElement.id || document.activeElement.dataset.tk || '' }; });
const until = async (p, i) => { for (let k = 0; k < 40; k++) { const s = await state(p); if (s.sel === i && s.at === i) return s; await p.waitForTimeout(75); } assert.fail('list ' + i + ' is not open: ' + JSON.stringify(await state(p))); };

test('a new user: every card says that there is nothing yet, and opens its screen', async () => {
  const c = await S.context(), p = await S.signIn(c, await person()); await S.settle(p); await dates(p);
  for (const [k, t, to] of [['cash', /אין נתונים עוד לא הוזנה יתרה/, 'cash'], ['docs', /אין נתונים/, 'docs'], ['amuta', /תיק העמותה עוד לא מולא/, 'docs'], ['orgbudget', /עוד לא הוזן תקציב/, 'orgbudget']]) {
    assert.match(await card(p, k), t); assert.equal(await p.locator(`[data-ov="${k}"]`).getAttribute('href'), '#' + to); }
  assert.match(await card(p, 'dates'), /אין מועד קרוב/);
  await p.click('[data-ov=amuta]'); await p.waitForSelector('[data-dt=amuta][aria-pressed=true]');
  assert.equal(await p.locator('.strip > div').count(), 0); await S.show(p, 'dashboard'); assert.equal(await p.locator('.strip > div').count(), 4);
  await c.close();
});

test('the state of each subject, by the rules of its own screen, without amounts', async () => {
  const c = await S.context(), p = await S.signIn(c, await person());
  await p.evaluate(async () => {
    const u = await window.Backend.uid(), put = window.Backend.put, N = window.LocalFiles.setNote.bind(window.LocalFiles);
    await put({ kind: 'docs', key: 'd1', inst: '123456', name: 'מוסד לדוגמה', docs: { license: { s: 'have', x: '2026-12-01' } }, ts: 1 });
    await put({ kind: 'docs', key: 'amuta-580000001', amuta: '580000001', name: 'עמותה לדוגמה', y: {}, docs: {}, ev: { e1: { k: 'board', on: '2026-10-01' } }, mt: {}, ts: 1 });
    await put({ kind: 'task', key: 'e1', name: 'דיווח <b>לגוף</b>', src: 'ext', done: false, due: '2027-01-05', ts: 1 });
    await N(u, 'cash', { accounts: [{ id: 'a', name: 'ראשי', rows: [], manual: { bal: 5000, date: '2026-12-01' }, line: 0 }], plan: [], commits: [] });
    await N(u, 'orgbudget', [{ id: 'b', name: 'מוסד לדוגמה', year: 'תשפ״ז', frame: 1000, parts: [{ name: 'פעילות', amount: 1000 }], acts: [{ id: 'x', name: 'טיול', part: 'פעילות', items: [{ id: 'i', name: 'אוטובוס', cat: '', plan: 950, qty: 1, price: 950, actual: 950 }] }] }]);
  });
  await p.reload(); await p.waitForSelector('.ocards'); await S.settle(p); await dates(p);
  assert.match(await card(p, 'docs'), /דורש טיפול מוכנות 0%\. מסמך אחד פג$/);
  assert.match(await card(p, 'amuta'), /דורש טיפול מועד אחד באיחור/);
  assert.match(await card(p, 'cash'), /לשים לב היתרה בת 23 ימים/);
  assert.match(await card(p, 'dates'), /לשים לב דיווח <b>לגוף<\/b>, בעוד 12 ימים/);
  await dates(p, { title: 'מועד רשמי', from: '2026-12-25' }); assert.match(await card(p, 'dates'), /מועד רשמי, מחר/); await dates(p);
  assert.doesNotMatch(await p.locator('.over').innerText(), /₪|5,?000|ראשי/);
  assert.match(await card(p, 'orgbudget'), /לשים לב נוצל או תוכנן 95%/);
  /* it follows the body chosen at the top: the other institution has none of these */
  await S.body(p, 'i:654321'); await S.settle(p); assert.match(await p.locator('#ovh').innerText(), /מוסד שני/); assert.match(await card(p, 'docs'), /אין נתונים/);
  /* a hidden screen, and one that fails, do not take the other cards with them */
  await p.evaluate(async () => { await window.LocalFiles.setNote(await window.Backend.uid(), 'menu', { hide: ['orgbudget'], order: {} }); });
  await p.reload(); await p.waitForSelector('.ocards'); await S.settle(p); assert.equal(await p.locator('[data-ov=orgbudget]').count(), 0);
  await p.evaluate(() => { window.MosditCash.summary = () => Promise.reject(new Error('test')); }); await dates(p);
  assert.match(await card(p, 'cash'), /לא נטען/); assert.match(await card(p, 'dates'), /בעוד 12 ימים/);
  await c.close();
});

test('the readiness score is on the card in every state, and of several institutions the lowest with its name', async () => {
  const c = await S.context({ viewport: { width: 320, height: 700 } }), p = await S.signIn(c, await person());
  /* four documents of their own, so the score is known by hand: have = how many of the four are there */
  const put = (code, name, have, x) => p.evaluate(([code, name, have, x]) => { const own = { o1: 'א', o2: 'ב', o3: 'ג', o4: 'ד' }, docs = {};
    Object.keys(own).forEach((k, i) => { docs[k] = i < have ? { s: 'have', x: x || '2027-08-31' } : { s: 'missing', x: '' }; });
    return window.Backend.put({ kind: 'docs', key: 'docs-' + code, inst: code, name, type: 'other', own, docs, ts: 1 }); }, [code, name, have, x]);
  const now = async () => { await p.reload(); await p.waitForSelector('.ocards'); await S.settle(p); await dates(p); return card(p, 'docs'); };
  await put('123456', 'מוסד לדוגמה', 3); assert.match(await now(), /לשים לב מוכנות 75%\. מסמך אחד חסר או לא סומן$/);
  await put('654321', 'מוסד שני', 4); assert.match(await now(), /לשים לב הציון הנמוך 75%, מוסד לדוגמה\. מסמך אחד חסר או לא סומן$/);
  await put('123456', 'מוסד לדוגמה', 4); assert.match(await now(), /תקין מוכנות 100%\. כל המסמכים בתוקף$/);
  await put('654321', 'מוסד שני', 4, '2027-01-05'); assert.match(await now(), /לשים לב מוכנות 100%\. 4 מסמכים יפוגו בחודש הקרוב$/);
  await put('654321', 'מוסד שני', 1); assert.match(await now(), /דורש טיפול הציון הנמוך 25%, מוסד שני\. מוכנות נמוכה במוסד אחד$/);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await S.body(p, 'i:654321'); await S.settle(p); assert.match(await card(p, 'docs'), /מוכנות נמוכה, 25%$/);
  await p.locator('.over').screenshot({ path: process.env.OUT98 || '/dev/null' }).catch(() => {});
  await c.close();
});

test('on a phone: a press, the arrows and a swipe open the same three lists', async () => {
  const c = await S.context(PHONE), p = await S.signIn(c, await person({ institutions: [] }));
  await p.evaluate(async () => { const put = window.Backend.put; for (let i = 0; i < 6; i++) await put({ kind: 'task', key: 's' + i, name: 'משימה ' + i, src: 'self', done: false, due: i ? '' : '2026-12-20', ts: i }); });
  await p.reload(); await p.waitForSelector('#attn section'); await S.settle(p);
  assert.deepEqual((await p.locator('.ttabs [role=tab]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()), ['מה מחכה לי 0 פתוחות', 'המשימות שלי 6 פתוחות', 'גופים אחרים 6 פתוחות']);
  let s = await until(p, 1); await p.click('#wt-0'); s = await until(p, 0); assert.deepEqual(s.free, [true, false, false]);
  await p.click('#wt-1'); s = await until(p, 1); assert.deepEqual(s.free, [false, true, false]);
  /* right to left: the left arrow goes on, and it goes around */
  await p.focus('#wt-1'); await p.keyboard.press('ArrowLeft'); assert.equal((await until(p, 2)).focus, 'wt-2');
  await p.keyboard.press('ArrowLeft'); await until(p, 0); await p.keyboard.press('End'); await until(p, 2); await p.keyboard.press('ArrowRight'); await until(p, 1); await p.keyboard.press('Home'); await until(p, 0);
  /* the end of the last scroll is told after the next press: the press decides. With nothing after it, the place decides */
  assert.equal(await p.evaluate(() => { document.querySelector('#wt-1').click(); document.querySelector('.wswipe').dispatchEvent(new Event('scrollend')); return document.querySelector('#wt-1').getAttribute('aria-selected'); }), 'true'); await until(p, 1);
  await p.evaluate(() => { const s = document.querySelector('.wswipe'); s.scrollTo({ left: -2 * s.clientWidth, behavior: 'instant' }); }); await until(p, 2); await p.click('#wt-0'); await until(p, 0); await p.focus('#wt-0');
  /* Tab goes from the tab into the open list, and never into a list that is out of sight */
  for (let i = 0; i < 4; i++) { await p.keyboard.press('Tab'); assert.ok(await p.evaluate(() => { const a = document.activeElement, w = a.closest('.win'); return !w || w.id === 'win-mail'; })); }
  /* a screen reader gets one named list */
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.win')].map(w => [w.getAttribute('role'), !!w.getAttribute('aria-label'), !!document.querySelector(`[aria-controls="${w.id}"]`)])), Array(3).fill(['tabpanel', true, true]));
  /* a finger: only Chromium lets a test touch */
  if (H.BROWSER === 'chromium') {
    const t = await c.newCDPSession(p), swipe = async d => { await p.evaluate(() => document.querySelector('.wins').scrollIntoView({ block: 'center' })); const b = await p.locator('.win.on').boundingBox(), y = b.y + 30;
      await t.send('Input.synthesizeScrollGesture', { x: 195, y, xDistance: d, yDistance: 0, speed: 1200 }); };
    await p.waitForTimeout(400);   // the last press still scrolls
    await swipe(260); await until(p, 1); await swipe(260); await until(p, 2); await swipe(-260); await until(p, 1);
  }
  /* the open list stays after a change, and a task that is opened from the list above opens its tab */
  await p.click('#wt-1'); await until(p, 1); await p.check('[data-tk=s3]'); await p.waitForFunction(() => /המשימות שלי\s*5/.test(document.querySelector('.ttabs').innerText)); await until(p, 1);
  await p.click('#wt-2'); await until(p, 2); await p.click('[data-attn=s0]'); assert.equal((await until(p, 1)).focus, 's0');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await c.close();
});

test('on a wide screen the three lists are side by side, without tabs, and turning a tablet changes that', async () => {
  const c = await S.context({ viewport: { width: 1366, height: 900 } }), p = await S.signIn(c, await person()); await S.settle(p);
  assert.ok(!await p.isVisible('.ttabs')); assert.deepEqual((await state(p)).free, [true, true, true]); assert.equal(await p.locator('.win[role]').count(), 0);
  assert.equal(new Set(await p.$$eval('.win', l => l.map(w => Math.round(w.getBoundingClientRect().top)))).size, 1);
  await p.setViewportSize({ width: 800, height: 1100 }); await p.waitForSelector('.win[inert]', { state: 'attached' }); await until(p, 0); assert.ok(await p.isVisible('.ttabs')); assert.deepEqual((await state(p)).free, [true, false, false]);
  await p.click('#wt-2'); await until(p, 2); await p.setViewportSize({ width: 700, height: 1100 }); await until(p, 2); await p.setViewportSize({ width: 1366, height: 900 });
  await p.waitForFunction(() => ![...document.querySelectorAll('.win')].some(w => w.inert)); await c.close();
});
