/* The yearly budget (orgbudget.js): all the institutions in one table, the split of another budget, and renting or buying.
   The sums were calculated by hand. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), H = require('./harness.js');
const PHONE = { viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true };
const item = (name, plan, actual = '') => ({ name, supplier: '', plan, actual }), parts = (a, b) => [{ name: 'אחזקה', amount: a }, { name: 'פעילות חברתית', amount: b }];
const act = (id, ...items) => ({ id, cat: 'מסיבה', name: 'מסיבה ' + id, part: 'פעילות חברתית', items });
const DATA = () => [
  { id: 'a', name: 'מוסד א', year: 'תשפ״ז', frame: '30000', parts: parts('10000', '20000'), acts: [act('1', item('הגברה', '1000', '1200'), item('אולם', '3000')), act('2', item('הגברה', '800'))] },
  { id: 'b', name: 'מוסד ב', year: 'תשפ"ז', frame: '5000', parts: parts('4000', '2000'), acts: [act('1', item('אולם', '', '2500'))] },
  { id: 'c', name: 'מוסד ג', year: 'תשפ״ז', frame: '10000', parts: parts('', '').concat({ name: 'ביטוח', amount: '700' }), acts: [] },
  { id: 'd', name: 'מוסד ד', year: 'תשפ״ז', draft: true, frame: '9', parts: parts('9', ''), acts: [] },
  { id: 'e', name: 'מוסד א', year: 'תשפ״ו', frame: '100', parts: parts('30', '30'), acts: [], lock: '2026-09-01' }];
let S, user, p;
const open = async (d = DATA(), q = p) => { await S.show(q, 'dashboard'); await q.evaluate(async d => { OrgBudget.reset(); await LocalFiles.setNote(await Backend.uid(), 'orgbudget', d); }, d); await S.show(q, 'orgbudget'); };
const kept = async id => { await p.waitForTimeout(450); return p.evaluate(async id => (await LocalFiles.getNote(await Backend.uid(), 'orgbudget')).find(b => b.id === id), id); };
const rows = s => p.locator(s + ' tr').evaluateAll(l => l.map(r => [...r.cells].map(c => c.textContent.replace(/[₪,\u200e\u200f]|\.00/g, '').trim())));
const pick = id => p.selectOption('#oc', id), text = s => p.locator(s).innerText();
const shot = (n, q = p) => process.env.SHOTS ? q.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: true }) : 0;

before(async () => { S = await H.open(); user = await S.server.addUser({ modules: await H.modules(S.server) }); p = await S.signIn(await S.context(), user); });
after(() => S.stop());

test('all the institutions of the year, the one that was passed first', async () => {
  await open(); await pick('a');
  const t = await rows('#oall'), by = Object.fromEntries(t.map(r => [r[0], r.slice(1)]));
  assert.deepEqual(by['מוסד א'], ['30000', '1200', '3800', '25000']); assert.deepEqual(by['מוסד ב'], ['6000', '2500', '0', '3500']); assert.deepEqual(by['סה״כ'], ['36700', '3700', '3800', '29200']); assert.equal(t.length, 5, 'no draft and no other year');
  assert.match(await text('#oall'), /חולק מעל המסגרת השנתית: מוסד ב \(₪1,000\.00\)/); await shot('orgbudget-all');
  await p.fill('[data-o="parts.0.amount"]', '1000'); assert.equal((await rows('#oall'))[1][0], 'מוסד א', 'nothing is over'); assert.match(await text('#oall'), /₪27,700/);
  await p.selectOption('#oap0', 'אחזקה'); assert.deepEqual((await rows('#oall')).slice(-1), [['סה״כ', '5000', '0', '0', '5000']], '1000 and 4000');
  const [f] = await Promise.all([p.waitForEvent('download'), p.click('#oax')]), csv = require('fs').readFileSync(await f.path(), 'utf8'); assert.match(csv, /אחזקה/); assert.match(csv, /4000/); await p.selectOption('#oap0', { index: 0 });
  await p.click('[data-og=b]'); assert.equal(await p.inputValue('#oc'), 'b'); await p.fill('[data-o="acts.0.items.0.actual"]', '7000'); assert.deepEqual((await rows('#oall'))[1].slice(0, 2), ['מוסד ב', '6000'], 'passed by 1000, so it is first');
  await open(DATA().filter(b => b.name === 'מוסד א')); assert.equal(await p.locator('#oall').isVisible(), false, 'one institution needs no table');
});

test('the split of another budget is shown, and copied only by the button', async () => {
  await open(); await pick('c'); await p.selectOption('#ocf', 'a');
  assert.deepEqual((await rows('#oct')).slice(1), [['אחזקה', '—', '10000'], ['פעילות חברתית', '—', '20000'], ['סה״כ יחולק', '30700']]); assert.match(await text('#oct'), /יישארו כמו שהם: ביטוח[\s\S]*גבוה מהמסגרת השנתית ב-₪20,700/);
  await p.selectOption('#ocr', '1'); assert.deepEqual((await rows('#oct')).slice(1, 3), [['אחזקה', '—', '3333'], ['פעילות חברתית', '—', '6667']]); assert.equal((await kept('c')).parts[0].amount, '', 'nothing yet'); await shot('orgbudget-copy');
  await p.click('#ocb'); assert.deepEqual((await kept('c')).parts, [{ name: 'אחזקה', amount: '3333' }, { name: 'פעילות חברתית', amount: '6667' }, { name: 'ביטוח', amount: '700' }]); assert.deepEqual((await kept('c')).acts, []);
  await p.click('#ocu'); assert.deepEqual((await kept('c')).parts.map(x => x.amount), ['', '', '700']); assert.equal(await p.locator('#ocu').count(), 0); await p.click('#ocb');
  await p.fill('[data-o="parts.2.amount"]', '701'); assert.equal(await p.locator('#ocu').count(), 0, 'changed since: undoing would erase it'); await p.fill('[data-o="parts.2.amount"]', '700');
  await p.selectOption('#ocf', 'e'); assert.deepEqual((await rows('#oct')).slice(1, 3), [['אחזקה', '3333', '3000'], ['פעילות חברתית', '6667', '3000']], 'what the other one did not split stays unsplit'); assert.match(await text('#oct'), /2 סכומים שכבר כתובים כאן יוחלפו/);
  await pick('b'); await p.selectOption('#ocf', 'c'); await p.click('#ocb'); await p.selectOption('#oap', { label: 'ביטוח' }); await p.click('#oa [type=submit]'); await p.click('#ocu');
  assert.deepEqual((await kept('b')).parts, [...parts('4000', '2000'), { name: 'ביטוח', amount: '' }], 'a new part that an activity uses stays'); await pick('c');
  await p.fill('[data-o=frame]', ''); assert.match(await text('#oct'), /כתבו קודם למעלה את המסגרת/); await pick('e'); assert.equal(await p.locator('#ocp').count(), 0, 'a closed year');
});

test('after how many years buying costs less than renting', async () => {
  await open(); await pick('a'); await p.selectOption('#oyi', 'הגברה'); assert.match(await text('#oyr'), /השכירות בתקציב הזה: ₪2,000/, '1200 spent and 800 planned');
  await p.fill('[data-by=price]', '5000'); assert.match(await text('#oyr'), /משתלמת אחרי 3 שנים/); assert.deepEqual((await rows('#oyr')).slice(1), [['שנה אחת', '2000', '5000', '-3000'], ['שנתיים', '4000', '5000', '-1000'], ['3 שנים', '6000', '5000', '1000']]);
  await p.fill('[data-by=keep]', '750'); assert.match(await text('#oyr'), /משתלמת אחרי 4 שנים/, '5000 / 1250'); await p.fill('[data-by=life]', '3'); assert.match(await text('#oyr'), /לא משתלמת: היא מחזירה את עצמה רק אחרי 4 שנים, והפריט יחזיק 3 שנים/);
  await p.fill('[data-by=life]', '6'); assert.match(await text('#oyr'), /חוסכים ₪2,500/, '6 * 1250 - 5000'); await shot('orgbudget-buy');
  await p.fill('[data-by=rent]', '700'); assert.match(await text('#oyr'), /לא משתלמת: התחזוקה/); await p.fill('[data-by=rent]', '1.250,50'); assert.match(await text('#oyr'), /אחרי 10 שנים, והפריט יחזיק 6/, '5000 / 500.50');
  assert.deepEqual((await kept('a')).buy, [{ name: 'הגברה', rent: '1.250,50', price: '5000', keep: '750', life: '6' }]);
  await p.selectOption('#oyi', 'אולם'); assert.equal(await p.inputValue('[data-by=price]'), ''); await S.show(p, 'dashboard'); await p.evaluate(() => OrgBudget.reset()); await S.show(p, 'orgbudget'); await pick('a'); assert.equal(await p.inputValue('[data-by=price]'), '5000');
  for (const k of ['rent', 'price', 'keep', 'life']) await p.fill(`[data-by=${k}]`, ''); assert.equal((await kept('a')).buy, undefined);
  await p.fill('[data-o="acts.0.items.1.name"]', 'מקרן'); await p.locator('[data-o="acts.0.items.1.name"]').blur(); assert.match(await p.locator('#oyi').textContent(), /מקרן/);
});

test('hostile text, and a phone', async () => {
  const bad = '<img src=x onerror=alert(1)>', d = DATA(); d[0].name = bad; d[0].parts[0].name = bad; d[0].acts[0].items[0].name = bad; d[0].buy = [{ name: bad, price: 7 }, null, 'x']; d[1].buy = 'x';
  await open(d); await pick('c'); await p.selectOption('#ocf', 'a'); await pick('a'); assert.equal(await p.locator('#ob img').count(), 0); assert.ok((await text('#oall')).includes(bad));
  const c = await S.context(PHONE), q = await S.signIn(c, user); await open(DATA(), q); await q.selectOption('#oc', 'a'); await q.fill('[data-by=price]', '5000'); assert.ok(await q.evaluate(() => document.documentElement.scrollWidth <= 320)); await shot('orgbudget-phone', q); await c.close();
});
test('no errors in the browser', () => S.clean());
