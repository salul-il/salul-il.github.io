/* Paid expenses in the yearly budget (budgetpaid.js): offered and never entered alone, counted once, and gone when the
   payment is cancelled. The sums were calculated by hand. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), H = require('./harness.js');
const A = 'מוסד לדוגמה', PHONE = { viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true };
const item = (name, supplier, plan, actual) => ({ name, supplier, plan, actual });
const budget = more => ({ id: 'b1', name: A, year: 'תשפ״ז', frame: '30000', parts: [{ name: 'אחזקה', amount: '10000' }, { name: 'פעילות חברתית', amount: '20000' }],
  acts: [{ id: 'a1', cat: 'מסיבה', name: 'מסיבת חנוכה', part: 'פעילות חברתית', items: [item('אולם', 'אולמי לדוגמה', '3000', ''), item('כיבוד', 'קייטרינג לדוגמה', '1000', '900')] }], ...more });
let S, user, p, ids;
const q = (...a) => S.server.root.query(...a);
const set = b => p.evaluate(async b => { OrgBudget.reset(); await LocalFiles.setNote(await Backend.uid(), 'orgbudget', [b]); }, b);
const kept = async () => { await p.waitForTimeout(450); return p.evaluate(async () => (await LocalFiles.getNote(await Backend.uid(), 'orgbudget'))[0]); };
const open = async () => { await S.show(p, 'dashboard'); await p.evaluate(() => OrgBudget.reset()); await S.show(p, 'orgbudget'); };
const left = () => p.locator('#ol').innerText(), box = () => p.locator('#opd').innerText();
const status = (title, s, amount) => q("update public.org_requests set status=$2, paid_on=case when $2='paid' then date '2026-11-25' end, amount=coalesce($3,amount) where data->>'title'=$1 and kind='expense' and created_by=$4", [title, s, amount || null, user.id]);   // of this user only: other files run on the same database
const shot = n => process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: true }) : 0;

before(async () => {
  S = await H.open(); const mods = await H.modules(S.server);
  user = await S.server.addUser({ modules: mods }); await H.organisation(S.server, user, ['expenses']);
  p = await S.signIn(await S.context(), user);
  await p.evaluate(async A => {
    const org = (await Backend.reqList('expenses')).orgs.find(o => o.name === A).id;
    await Backend.reqSave(null, null, org, 'activity', { title: 'מסיבת חנוכה', category: 'מסיבה', part: 'פעילות חברתית', date: '2026-12-10', items: [{ name: 'אולם', supplier: '', plan: '3000' }] }, true);
  }, A);
  await q("update public.org_requests set status='approved' where kind='activity' and created_by=$1", [user.id]);
  await p.evaluate(async A => {
    const r = await Backend.reqList('expenses'), org = r.orgs.find(o => o.name === A).id, activity = r.rows.find(x => x.kind === 'activity').id;
    const add = (title, supplier, amount, date, doc_no, more) => Backend.reqSave(null, null, org, 'expense', { title, supplier, amount, date, doc_kind: 'invoice', doc_no, pay_to: 'supplier', ...more }, true);
    await add('שכירות אולם', 'אולמי לדוגמה', '2800', '2026-11-20', '1', { activity }); await add('סופגניות', 'קייטרינג לדוגמה', '900', '2026-11-21', '2', { activity });
    await add('תיקון ברז', 'אינסטלטור לדוגמה', '450.50', '2026-11-22', '3', { part: 'אחזקה' }); await add('משנה קודמת', 'ספק לדוגמה', '77', '2026-08-10', '4', { part: 'אחזקה' });
    await add('עוד לא שולמה', 'ספק אחר לדוגמה', '66', '2026-11-22', '5', { part: 'אחזקה' });
  }, A);
  for (const t of ['שכירות אולם', 'סופגניות', 'תיקון ברז', 'משנה קודמת']) await status(t, 'paid');
  await status('עוד לא שולמה', 'approved');
});
after(() => S.stop());

test('paid expenses are offered with a place, and nothing enters alone', async () => {
  await set(budget()); await open();
  assert.match(await left(), /26,100/, '30000 less 3000 planned and 900 spent'); assert.equal((await kept()).paid, undefined);
  const t = await box(); assert.match(t, /מחכות להחלטה: 3 הוצאות, ₪4,150\.50/); assert.match(t, /עוד הוצאה אחת ששולמה שייכת לשנה אחרת/); assert.doesNotMatch(t, /עוד לא שולמה/);
  const at = async title => { const l = p.locator('[data-pr]', { hasText: title }); return [await l.locator('[data-pt]').inputValue(), await l.locator('[data-ph]').isVisible(), await l.locator('[data-po]').inputValue()]; };
  assert.deepEqual(await at('שכירות אולם'), ['i.0.0', false, 'own']); assert.deepEqual(await at('סופגניות'), ['i.0.1', true, 'own'], 'the typed 900 already holds it'); assert.equal((await at('תיקון ברז'))[0], 'p.0');
  await shot('paid-computer');
});

test('what entered counts once, everywhere', async () => {
  await p.check('[data-pa]'); await p.click('[data-pb]');
  assert.match(await left(), /25,849\.50/, '30000 less 2800, 900 and 450.50'); assert.doesNotMatch(await box(), /מחכות להחלטה/); assert.match(await box(), /כלולה בעלות שהוקלדה/);
  assert.match(await p.locator('[data-ip="0.0"]').innerText(), /₪2,800\.00 ששולמו/); assert.equal(await p.locator('[data-ip="0.1"]').innerText(), '');
  assert.match(await p.locator('[data-a="0.actual"]').innerText(), /3,700/);
  const b = await kept(); assert.equal(b.paid.length, 3); assert.equal(b.acts[0].items[0].actual, '', 'what is typed is not changed');
  assert.deepEqual(await p.evaluate(b => { const s = OrgBudget.summary(b); return s.parts.map(x => [x.actual, x.left]); }, b), [[450.5, 9549.5], [3700, 16300]]);
  await open(); assert.match(await left(), /25,849\.50/, 'opening again adds nothing'); assert.doesNotMatch(await box(), /מחכות להחלטה/);
  /* counted on top of what was typed, and back */
  await p.click('[data-pm]'); assert.match(await left(), /24,949\.50/); await p.click('[data-pm]'); assert.match(await left(), /25,849\.50/);
  await p.fill('[data-o="acts.0.items.1.actual"]', ''); assert.match(await left(), /25,849\.50/, 'the typed cost is erased: the paid expense counts instead of it'); await p.fill('[data-o="acts.0.items.1.actual"]', '900');
  assert.deepEqual(await p.evaluate(async () => { const D = await OrgBudget.data(await Backend.uid()); OrgBudget.nextYear(D, 2028); return D.map(b => (b.paid || []).length); }), [3, 0], 'a new year starts with nothing spent');
});

test('a cancelled payment, or another amount, leaves the budget', async () => {
  await set(await p.evaluate(async () => { const b = (await OrgBudget.data(await Backend.uid()))[0]; return b; }));
  await status('שכירות אולם', 'approved'); await status('סופגניות', 'approved'); await status('תיקון ברז', 'paid', 500);
  await open(); assert.match(await left(), /26,100/, 'the plan of the hall counts again, and the changed expense waits for approval');
  const t = await box(); assert.match(t, /התשלום של „שכירות אולם” בוטל/); assert.match(t, /הסכום של „תיקון ברז” השתנה/); assert.match(t, /התשלום בוטל\. לתקן את העלות שהוקלדה/); assert.match(t, /הוצאה אחת, ₪500\.00/);
  assert.deepEqual((await kept()).paid.map(x => [x.t, !!x.off]), [['סופגניות', true]]);
  await status('סופגניות', 'paid'); await status('שכירות אולם', 'paid'); await open(); assert.match(await box(), /מחכות להחלטה: 3 הוצאות/, 'paid again: offered again');
});

test('a deleted item keeps the expense in its part, and a deleted line offers it again', async () => {
  await p.locator('[data-pr]', { hasText: 'סופגניות' }).locator('[data-pt]').selectOption('n.0'); assert.match(await p.locator('[data-pr]', { hasText: 'סופגניות' }).innerText(), /אותו סכום כבר הוקלד במסיבת חנוכה, כיבוד/);
  await p.locator('[data-pr]', { hasText: 'סופגניות' }).locator('[data-pc]').check(); await p.click('[data-pb]'); assert.equal(await p.locator('[data-ix]').count(), 3); assert.match(await left(), /25,200/, '26100 less 900');
  const yes = async s => { await p.click(s); await p.locator('#main button', { hasText: /^(מחיקה|כן)/ }).first().click(); };
  await yes('[data-ix="0.2"]'); assert.match(await left(), /25,200/); await yes('[data-pd]'); assert.match(await left(), /26,100/); assert.match(await box(), /מחכות להחלטה: 3/);
});

test('a closed year is not changed', async () => {
  const [{ id }] = (await q("select id from public.org_requests where data->>'title'='תיקון ברז' and created_by=$1", [user.id])).rows, link = { id, t: 'תיקון ברז', sum: 500, on: '2026-11-25', part: 'אחזקה' };
  await status('תיקון ברז', 'approved'); await set(budget({ lock: '2020-01-01', paid: [link] })); await open();
  assert.match(await left(), /25,600/); assert.match(await box(), /בוטל[\s\S]*השנה סגורה לעריכה/); assert.equal(await p.locator('[data-pb],[data-pd],[data-pm]').count(), 0); assert.equal((await kept()).paid.length, 1);
  await status('תיקון ברז', 'paid', 500);
});

test('another name: the institution is chosen once', async () => {
  await set(budget({ name: 'שם אחר לדוגמה' })); await open(); const s = p.locator('[data-pg]'); assert.ok(await s.isVisible()); assert.equal(await p.locator('[data-pr]').count(), 0);
  await s.selectOption({ label: A }); await p.waitForSelector('[data-pr]'); assert.equal(await p.locator('[data-pr]').count(), 3); await kept(); await open(); assert.equal(await p.locator('[data-pr]').count(), 3);
});

test('on a phone, and with everything a screen reader needs', async () => {
  const c = await S.context(PHONE), old = p; p = await S.signIn(c, user); await set(budget()); await open();
  await p.check('[data-pa]'); await shot('paid-phone'); await p.locator('[data-pb]').click();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0); await shot('paid-phone-after'); await c.close(); p = old;
});

test('without the requests in the database: no offer, no error, and what entered stays', async () => {
  const link = { id: 'gone', t: 'תיקון ברז', sum: 500, on: '2026-11-25', part: 'אחזקה' };
  await q('alter function public.req_modules() rename to req_modules_off'); await q('alter function public.req_list(text,date) rename to req_list_off');
  const c = await S.context(), old = p;
  try {
    p = await S.signIn(c, user); await set(budget()); await open(); assert.equal(await p.locator('#opd').isVisible(), false); assert.match(await left(), /26,100/);
    await set(budget({ paid: [link] })); await open(); assert.match(await left(), /25,600/); assert.match(await box(), /תיקון ברז/); assert.doesNotMatch(await box(), /אי אפשר לבדוק/);
    /* the list alone fails: said, and nothing is taken out */
    await q('alter function public.req_modules_off() rename to req_modules'); const c2 = await S.context(); p = await S.signIn(c2, user); await set(budget({ paid: [link] })); await open();
    assert.match(await box(), /אי אפשר לבדוק עכשיו/); assert.match(await left(), /25,600/); await c2.close();
  } finally { p = old; await c.close(); await q('alter function public.req_modules_off() rename to req_modules').catch(() => {}); await q('alter function public.req_list_off(text,date) rename to req_list'); }
});

test('nothing else went wrong in the browser', () => S.clean());

test('two expenses for one item: only what the typed cost can hold is offered as already inside it', async () => {
  await status('שכירות אולם', 'paid', '800'); await status('סופגניות', 'paid', '800'); await status('תיקון ברז', 'approved');
  const b = budget(); b.acts[0].items = [item('אולם', 'אולמי לדוגמה', '3000', '1000')]; await set(b); await open();
  const l = t => p.locator('[data-pr]', { hasText: t }), at = async t => [await l(t).locator('[data-pt]').inputValue(), await l(t).locator('[data-po]').inputValue()];
  for (const t of ['שכירות אולם', 'סופגניות']) await l(t).locator('[data-pt]').selectOption('i.0.0');
  await p.check('[data-pa]'); const got = [await at('שכירות אולם'), await at('סופגניות')]; assert.deepEqual(got.map(x => x[0]), ['i.0.0', 'i.0.0']); assert.deepEqual(got.map(x => x[1]).sort(), ['add', 'own'], 'the typed 1,000 holds one expense of 800');
  /* a choice made by hand stays */
  const own = got[0][1] === 'own' ? 'סופגניות' : 'שכירות אולם'; await l(own).locator('[data-po]').selectOption('own'); await l(own).locator('[data-pc]').uncheck(); await l(own).locator('[data-pc]').check(); assert.equal((await at(own))[1], 'own');
  await l(own).locator('[data-po]').selectOption('add'); await p.click('[data-pb]'); assert.match(await p.locator('[data-a="0.actual"]').innerText(), /1,800/);
});

test('a cost that is typed after the expense entered is not counted on top of it', async () => {
  const link = { id: 'x1', t: 'שכירות אולם', sum: 2800, on: '2026-11-25', part: 'פעילות חברתית', item: 'i1' };
  const act = async (actual, more = {}) => p.evaluate(b => OrgBudget.summary(b).parts[1].actual, (() => { const b = budget({ paid: [{ ...link, ...more }] }); Object.assign(b.acts[0].items[0], { id: 'i1', actual }); return b; })());
  assert.equal(await act(''), 3700, '2800 paid, and 900 of the other item'); assert.equal(await act('2800'), 3700, 'the bill of the same payment'); assert.equal(await act('3000'), 3900);
  assert.equal(await act('500'), 4200, 'a smaller cost cannot hold it'); assert.equal(await act('2800', { own: false }), 6500, 'the user asked to add it');
});

test('two institutions of one name: nothing is offered before one is chosen', async () => {
  const r = await p.evaluate(b => { const row = (id, org, title) => ({ id, org, kind: 'expense', status: 'paid', amount: 10, paid_on: '2026-11-25', activity_title: '', data: { title, date: '2026-11-20' } });
    const res = { orgs: [{ id: 'o1', name: b.name }, { id: 'o2', name: b.name }], rows: [row('1', 'o1', 'א'), row('2', 'o2', 'ב')] }, offer = org => window.MosditBudgetPaid.offer([b], { ...b, org }, res, null).rows.map(x => x.id);
    const el = document.createElement('div'); window.MosditBudgetPaid.box(el, { b, all: [b], res, gone: [], range: null, closed: false, changed() {} }, { esc: x => x, ils: x => x, toast() {} });
    return [offer(), offer('o2'), [...el.querySelectorAll('[data-pg] option')].map(o => o.textContent.replace(b.name, 'שם'))]; }, budget());
  assert.deepEqual(r, [[], ['2'], ['בחירה', 'שם, הוצאה אחת ששולמה, האחרונה: א', 'שם, הוצאה אחת ששולמה, האחרונה: ב']]);
});
