/* The branch of a bank account against the list of the Bank of Israel (M-079). The list is invented, in the shape of the real answer.
   The clock is 24/12/2026. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const row = (Bank_Code, Branch_Code, Branch_Name, City, x = {}) => ({ Bank_Code, Branch_Code, Branch_Name, City, Close_Date: null, Merge_Bank: null, Merge_Branch: null, ...x });
const ROWS = [
  row(10, 600, 'סניף ראשון', 'עיר א'), row(10, 614, 'סניף סגור', 'עיר ב', { Close_Date: '14/05/2026', Merge_Branch: 688 }), row(10, 700, 'ייסגר', 'עיר א', { Close_Date: '25/12/2026' }),
  row(11, 188, 'קניון', 'עיר א', { Close_Date: '21/11/2024', Merge_Bank: 11001, Merge_Branch: 506 }), row(14, 332, 'קריה', 'עיר ג', { Close_Date: '18/02/2024', Merge_Bank: 31001, Merge_Branch: 77 }),
  row(11, 96, 'שלוחה', 'עיר א', { Close_Date: '19/09/2025' }), row(11, 96, 'הסניף', 'עיר א'), row(4, 121, 'קדם', 'עיר ד', { Merge_Branch: 497 }),
  row(12, 1, '<img src=x onerror=document.title=1>', 'עיר א'),
];
const answer = (rows, total = rows.length) => ({ success: true, result: { records: rows, total } });
const file = rows => ({ name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.join(',')).join('\r\n')) });
const HEAD = ['שם', 'ח.פ', 'בנק', 'סניף', 'חשבון', 'סכום'];
let S, sent;
/* body: what the source answers, or a function that gives it; null is no answer at all */
async function open(body) {
  const C = await S.context(), p = await S.signIn(C, await S.server.addUser({ modules: await H.modules(S.server) })); sent = [];
  await C.route('https://data.gov.il/**', async r => {
    sent.push([r.request().url(), r.request().postData(), r.request().headers()]); const b = typeof body === 'function' ? await body(sent.length) : body;
    return b ? r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(b) }) : r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  await S.show(p, 'payments'); return p;
}
const load = async (p, ...rows) => { await p.setInputFiles('#sx', file([HEAD, ...rows])); await p.waitForSelector('#iy'); await p.click('#iy'); };
const text = (p, s) => p.locator(s).innerText();
const check = async (p, bank, branch) => { await p.fill('[data-c=bank]', bank); await p.fill('[data-c=branch]', branch); await p.fill('[data-c=account]', '123456'); return (await text(p, '#cr')) + '|' + (await text(p, '#cd')); };
before(async () => { S = await H.open(); });
after(async () => { if (S) await S.stop(); });

test('the check tab: open, closed, merged, missing, and a bank without branches in the list', async () => {
  const p = await open(answer(ROWS)); assert.equal(sent.length, 0, 'nothing is downloaded before there is a branch to check');
  await p.click('[data-pt=check]'); await check(p, '10', '600'); await p.waitForFunction(() => /data\.gov\.il/.test(document.querySelector('[data-br]').textContent));
  assert.match(await check(p, '10', '600'), /^המבנה תקין\|[\s\S]*סניף 600 \(סניף ראשון, עיר א\)/);
  assert.match(await check(p, '10', '614'), /^לבדוק\|סניף 614 נסגר ב-14\/05\/2026 ומוזג לסניף 688/);
  assert.match(await check(p, '10', '700'), /^המבנה תקין/, 'a branch that closes tomorrow is open today');
  assert.match(await check(p, '11', '188'), /ומוזג לסניף 506/, 'the same bank, written 11001');
  const other = await check(p, '14', '332'); assert.match(other, /סניף 332 נסגר ב-18\/02\/2024, לפי/); assert.doesNotMatch(other, /77/, 'a branch number of another bank would mislead');
  assert.match(await check(p, '11', '096'), /^המבנה תקין\|[\s\S]*הסניף/, 'one number, a closed extension and an open branch');
  assert.match(await check(p, '4', '121'), /^לבדוק\|סניף 121 רשום בבנק ישראל כסניף שמוזג לסניף 497/);
  assert.match(await check(p, '10', '999'), /^לבדוק\|סניף 999 לא נמצא/);
  assert.match(await check(p, '9', '1'), /^המבנה תקין\|[\s\S]*לא נבדק/);
  await check(p, '12', '1'); assert.equal(await p.locator('#cd img').count(), 0);
  /* the whole list, once, and nothing of what was typed */
  assert.equal(sent.length, 1); const [url, body, headers] = sent[0], q = new URL(url).searchParams;
  assert.deepEqual([...q.keys()].sort(), ['fields', 'limit', 'resource_id']); assert.equal(body, null); assert.equal(headers.referer, undefined); assert.equal(headers.cookie, undefined);
  await p.context().close();
});

test('the list, the month and the file: a warning, and the file is still made', async () => {
  let go; const wait = new Promise(r => go = r), p = await open(async () => { await wait; return answer(ROWS); });
  await load(p, ['ספק א', '123456782', '10', '600', '123456', '100'], ['ספק ב', '', '10', '614', '222222', '50'], ['ספק ג', '000000018', '10', '999', '333333', '70']);
  await p.click('[data-pt=list]'); await p.fill('[data-s=name]', 'כרטיס שמתחילים להקליד'); assert.doesNotMatch(await text(p, '#pbody'), /נסגר|לא נמצא/);
  go(); await p.waitForFunction(() => /data\.gov\.il/.test(document.querySelector('[data-br]').textContent));
  const cells = await p.locator('[data-sc]').allInnerTexts(); assert.doesNotMatch(cells[0], /סניף/); assert.match(cells[1], /לבדוק: סניף 614 נסגר/); assert.match(cells[2], /לבדוק: סניף 999 לא נמצא/); assert.doesNotMatch(cells[2], /לתקן/);
  assert.equal(await p.inputValue('[data-s=name]'), 'כרטיס שמתחילים להקליד', 'the late list does not erase typing'); await p.fill('[data-s=name]', '');
  await p.click('[data-pt=pay]'); assert.match(await text(p, '#pbody'), /סניף 999 לא נמצא/);
  /* only the missing branch is left in the file: it is a warning there, and does not stop it */
  const boxes = p.locator('[data-pf=on]'); await boxes.nth(0).uncheck(); await boxes.nth(1).uncheck(); await p.click('[data-pt=file]');
  await p.waitForFunction(() => /סניף 999/.test(document.querySelector('#fw').textContent)); assert.equal(await text(p, '#fwn'), String(await p.locator('#fw li').count()));
  await p.fill('#fd', '2026-12-27'); await p.fill('#fi', '12345678'); await p.fill('#fs', '12345'); await p.fill('#fn', 'מוסד לדוגמה');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#fg')]); assert.match(d.suggestedFilename(), /^NISAYON-/); assert.equal(sent.length, 1);
  await p.context().close();
});

test('no answer, a cut list or an empty one: nothing is called missing, and the next visit tries again', async () => {
  const p = await open(n => [null, answer(ROWS, 1167), answer([]), { success: false }, answer(ROWS)][n - 1]);
  await load(p, ['ספק ג', '123456782', '10', '999', '333333', '70']);
  for (let i = 1; i < 5; i++) {
    await p.click('[data-pt=bank]'); await p.click('[data-pt=list]'); await p.waitForFunction(() => document.querySelector('[data-br]').textContent);
    if (sent.length < 5) { assert.match(await text(p, '[data-br]'), /קיום הסניפים לא נבדק/); assert.doesNotMatch(await text(p, '[data-sc]'), /לא נמצא/); }
  }
  await p.click('[data-pt=bank]'); await p.click('[data-pt=list]'); await p.waitForFunction(() => /סניף 999 לא נמצא/.test(document.querySelector('[data-sc]').textContent));
  assert.equal(sent.length, 5); await p.context().close();
});
