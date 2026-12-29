/* The first screen: the one list of what needs attention, and the first steps of a new institution. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) { await S.stop(); S.clean(); } });
const text = (p, s) => p.locator(s).allInnerTexts().then(l => l.join('\n').replace(/\s+/g, ' '));
const person = o => S.server.addUser({ modules: all, max_institutions: 3, institutions: [{ code: '123456', name: 'מוסד לדוגמה' }], ...o }, { full_name: 'משתמש לדוגמה' });
const again = async p => { await S.show(p, 'loan'); await S.show(p, 'dashboard'); };

test('a new user: no list of problems, and the first steps', async () => {
  const c = await S.context(), p = await S.signIn(c, await person()); await S.settle(p);
  assert.equal(await p.locator('#attn section').count(), 0);
  assert.match(await text(p, '#steps'), /צעדים ראשונים 1 מתוך 7 הושלמו .*הצעד הבא: לסמן אילו מסמכי רישוי כבר יש/);
  /* each step is found by itself */
  await p.evaluate(async () => { const u = await window.Backend.uid(); await window.LocalFiles.setNote(u, 'backup', { ts: 1 });
    await window.Backend.put({ kind: 'docs', key: 'd1', inst: '123456', name: 'מוסד לדוגמה', docs: { license: { s: 'have', x: '2027-08-31' } }, ts: 1 }); });
  await p.reload(); await p.waitForSelector('#steps section'); await S.settle(p);
  assert.match(await text(p, '#steps'), /3 מתוך 7 הושלמו .*הצעד הבא: להקליד את התקציב השנתי/);
  /* hidden, stays hidden, and can be brought back */
  await p.click('#stpx'); await again(p); assert.equal(await p.locator('#steps section').count(), 0);
  await S.show(p, 'menu'); await p.click('#msteps'); await p.waitForSelector('#steps section');
  await c.close();
});

test('the list: late first and then by date, one line for each matter, and the task opens', async () => {
  const c = await S.context(); let soon = '2027-01-10';
  /* the license ends soon only in what the site reads. The database goes by the real date, and once this one has passed it refuses to save and to show */
  await c.route(u => u.pathname === '/rest/v1/profiles', async r => {
    const q = r.request(); if (q.method() !== 'GET') return r.fallback();
    const [status, body] = await S.server.answer('GET', q.url(), null, q.headers().authorization); for (const x of [body].flat()) if (soon) x.license_until = soon;
    return r.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  });
  const p = await S.signIn(c, await person());
  await p.evaluate(async () => {
    const u = await window.Backend.uid(), put = window.Backend.put, N = window.LocalFiles.setNote.bind(window.LocalFiles), T = window.MOSDIT_AUDIT.TYPES;
    await put({ kind: 'docs', key: 'd1', inst: '123456', name: 'מוסד <b>א</b>', docs: { license: { s: 'have', x: '2026-12-01' } }, ts: 1 });
    await put({ kind: 'task', key: 'k1', name: 'משימה שעברה', src: 'self', done: false, due: '2026-12-20', ts: 1 });
    await put({ kind: 'task', key: 'k2', name: 'משימה רחוקה', src: 'self', done: false, due: '2027-03-01', ts: 1 });
    await put({ kind: 'task', key: 'k3', name: 'משימה שבוצעה', src: 'self', done: true, due: '2026-12-20', ts: 1 });
    await N(u, 'parents', [{ id: 's', name: 'x', year: 'תשפ״ז', kids: [{ id: 'k', name: 'שם של ילד', cls: 'ז1' }], charges: [{ id: 'c', name: 'א', type: 'אחר', ag: 100, due: '2026-10-01', n: 1, cls: '' }], over: {}, pays: [] }]);
    await N(u, 'backup', { seen: 1 });
  });
  await p.reload(); await p.waitForSelector('#attn section'); await S.settle(p);
  const rows = (await p.locator('#attn li').allInnerTexts()).map(x => x.replace(/\s+/g, ' '));
  assert.equal(rows.length, 5, rows.join('\n'));
  assert.match(rows[0], /באיחור מסמכים.* · מוסד <b>א<\/b>: מסמך שפג: .* 01\/12\/2026/);
  assert.match(rows[1], /באיחור משימה: משימה שעברה 20\/12\/2026/);
  assert.match(rows[2], /באיחור תשלומי הורים/);
  assert.match(rows[3], /בקרוב הרישיון שלך: .* 10\/01\/2027, בעוד 17 ימים/);
  assert.match(rows[4], /מחכה לך גיבוי הדפדפן/); assert.doesNotMatch(rows.join(), /\$\{/, 'code that is shown as text');
  assert.doesNotMatch(rows.join(), /שם של ילד|₪|רחוקה|שבוצעה/);
  await p.click('[data-attn=k1]'); assert.equal(await p.evaluate(() => document.activeElement.dataset.tk), 'k1');
  await p.keyboard.press('Space'); await p.waitForFunction(() => !/משימה שעברה/.test(document.querySelector('#attn').innerText));
  await p.click('#attn [data-later]'); await again(p); assert.doesNotMatch(await text(p, '#attn'), /גיבוי/);
  /* a hidden screen stays in the list, and says so */
  await p.evaluate(async () => window.LocalFiles.setNote(await window.Backend.uid(), 'menu', { hide: ['parents'], order: {} }));
  await p.reload(); await p.waitForSelector('#attn section'); await S.settle(p);
  assert.match(await text(p, '#attn'), /תשלומי הורים: .*מסך שהסתרת/); assert.match(await text(p, '.navhot'), /תשלומי הורים/);
  /* an error in one screen does not hide the rest */
  await p.evaluate(() => { window.MosditParents.expected = () => { throw new Error('test'); }; window.MosditAttention.reset(); });
  await again(p); assert.match(await text(p, '#attn'), /מסמך שפג/);
  /* the list of one user is gone for the next one on the same computer */
  await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#li-email', { state: 'visible' });
  soon = ''; const q = await S.signIn(c, await person()); await S.settle(q);
  assert.equal(await q.locator('#attn section').count(), 0);
  await c.close();
});
