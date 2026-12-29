/* A procedure that is gone through step by step (assets/procedure.js). The texts here are invented: the real ones are only in the database.
   What was marked belongs to one institution and one year, no detail of a pupil can be written, a corrected date in the calendar is
   enough, and an editor of the item does not lose its steps. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const A = '900001', B = '900002', INST = [{ code: A, name: 'מוסד ראשון' }, { code: B, name: 'מוסד שני' }];
const FLOW = { year: 2027, stages: [
  { t: 'הכנה', steps: [{ id: 'one', t: 'צעד ראשון', more: ['פירוט של הצעד'], who: 'מנהל', by: '2027-01-15', scope: 'מחוז לדוגמה', note: 'הערה לצעד' }, { id: 'two', t: 'צעד שני', by: '2026-12-20' }] },
  { t: 'הגשה', steps: [{ id: 'three', t: 'צעד שלישי', date: 'date:x-send', by: '2027-03-01', src: [{ t: 'מקור לדוגמה', u: 'https://example.com/x' }] }, { id: 'four', t: 'צעד בלי מועד', go: 'loan' }, { id: 'BAD ID', t: 'לא מוצג' }] }],
  cases: { ask: 'איזה מקרה', list: [{ id: 'a', t: 'מקרה ראשון', when: ['מתי'], how: 'דיון מלא', docs: [{ t: 'מסמך אלף', more: 'הסבר' }] }, { id: 'b', t: 'מקרה שני', docs: [{ t: 'מסמך בית' }] }] } };
let S, user, single, admin;
const put = (key, kind, data, visible = true) => S.server.root.query("insert into public.site_content(key,kind,data,status,visible,sort) values($1,$2,$3,'partial',$4,1) on conflict(key) do update set data=excluded.data", [key, kind, JSON.stringify(data), visible]);
const item = (title, flow) => ({ title, text: 'תקציר לדוגמה', cat: 'תלמידים ושילוב', checked: '2026-12-20', ...(flow ? { flow } : {}) });
before(async () => {
  S = await H.open(); const modules = await H.modules(S.server); /* other test files put texts in the same database: only the items of this file reach its pages */
  const answer = S.server.answer; S.server.answer = async (m, url, ...x) => { const [s, b] = await answer(m, url, ...x); return [s, m === 'GET' && /site_content/.test(url) && Array.isArray(b) ? b.filter(r => /:x-/.test(r.key)) : b]; };
  await put('info:x-steps', 'info', item('תהליך לדוגמה', FLOW)); await put('info:x-plain', 'info', item('פריט רגיל'));
  await put('info:x-hidden', 'info', item('תהליך פנימי', FLOW), false);
  await put('date:x-send', 'date', { title: 'מועד הגשה', from: '2027-03-31', repeat: 'year' });
  user = await S.server.addUser({ modules, max_institutions: 3, institutions: INST }); single = await S.server.addUser({ modules, max_institutions: 1, institutions: [INST[0]] });
  admin = Object.assign(await S.server.addUser({ role: 'admin' }), { admin: true });
});
after(async () => { if (S) { await S.server.root.query("delete from public.site_content where key like '%:x-%'"); await S.stop(); } });
const text = p => p.locator('#main').innerText(), row = (p, id) => p.locator(`[data-step=${id}]`), kept = p => p.evaluate(async () => LocalFiles.getNote(await Backend.uid(), 'procedure'));
const later = p => p.evaluate(() => LocalFiles.flush()).then(() => p.waitForTimeout(200));

test('from the information center: the steps, what is next, and what to attach in each case', async () => {
  const c = await S.context(), p = await S.signIn(c, user);
  await S.show(p, 'info'); assert.equal(await p.locator('[data-fl]').count(), 1);   // an ordinary item has no steps, and an internal one is not sent
  await p.click('[data-fl]'); await p.waitForSelector('[data-step]'); await S.settle(p);
  assert.equal(await p.locator('#main h1').innerText(), 'תהליך לדוגמה'); assert.equal(await p.locator('[data-step]').count(), 4);
  const t = await text(p); assert.match(t, /0 מתוך 4/); assert.match(t, /צעד שהמועד שלו עבר/); assert.match(t, /המועד הבא: צעד ראשון/); assert.match(t, /תשפ״ז/); assert.doesNotMatch(t, /לא מוצג|תהליך פנימי|undefined/);
  assert.match(await row(p, 'one').innerText(), /מחוז לדוגמה[\s\S]*15\/01\/2027/); assert.match(await row(p, 'two').innerText(), /המועד עבר/);
  /* the calendar decides, and not the date that was written in the step */
  assert.match(await row(p, 'three').innerText(), /31\/03\/2027/); assert.doesNotMatch(await row(p, 'three').innerText(), /01\/03\/2027/);
  assert.equal(await row(p, 'four').locator('a[href="#loan"]').count(), 1);
  assert.match(await p.locator('#pr-k').innerText(), /בחרו מקרה/); await p.click('[data-pc=a]'); assert.match(await p.locator('#pr-k').innerText(), /דיון מלא[\s\S]*מסמך אלף/);
  await p.click('[data-pc=b]'); assert.doesNotMatch(await p.locator('#pr-k').innerText(), /מסמך אלף/); assert.equal(await p.locator('[data-pc=b]').getAttribute('aria-pressed'), 'true');
  /* there is nowhere to write a detail of a pupil */
  assert.equal(await p.locator('#main :is(textarea,input:not([type=checkbox]))').count(), 0);
  S.clean(); await c.close();
});

test('marks belong to one institution, stay after a refresh, and hold only a step and a day', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await S.body(p, 'i:' + A); await S.show(p, 'procedure');
  await row(p, 'one').locator('input').check(); assert.match(await row(p, 'one').innerText(), /סומן ב/); assert.match(await p.locator('#pr-s').innerText(), /1 מתוך 4/);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.pd), 'one');
  await row(p, 'two').locator('[data-pn]').click(); assert.match(await p.locator('#pr-s').innerText(), /1 מתוך 3/); assert.doesNotMatch(await p.locator('#pr-s').innerText(), /עבר/);
  await p.click('[data-pc=b]'); await later(p);
  assert.deepEqual(await kept(p), { by: { [`i:${A}|info:x-steps|2027`]: { one: '2026-12-24', two: '-' } } });
  await S.body(p, 'i:' + B); await p.waitForFunction(() => /0 מתוך 4/.test(document.querySelector('#main').innerText)); assert.match(await text(p), /מוסד שני/);
  await S.body(p, 'i:' + A); await p.waitForFunction(() => /1 מתוך 3/.test(document.querySelector('#main').innerText));
  await p.reload(); await p.waitForSelector('[data-step]'); await S.settle(p); assert.match(await text(p), /1 מתוך 3/);
  await row(p, 'two').locator('[data-pn]').click(); await row(p, 'one').locator('input').uncheck(); await later(p); assert.deepEqual(await kept(p), { by: {} });
  S.clean(); await c.close();
});

test('all the institutions in one table: how far each one is, and one step that is marked in all of them', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await S.show(p, 'procedure');
  const tr = i => p.locator(`#pr-all [data-pi="${i}"]`); assert.equal(await p.locator('#pr-all [data-pi]').count(), 2);
  for (const i of [A, B]) assert.match(await tr(i).innerText(), /0 מתוך 4[\s\S]*צעד אחד[\s\S]*15\/01\/2027, צעד ראשון/);
  /* one step, in each institution */
  await p.selectOption('#pr-w', 'one'); assert.match(await p.locator('#pr-al').innerText(), /נשארו 2 מוסדות מתוך 2[\s\S]*15\/01\/2027/);
  await tr(A).locator('input').check(); assert.match(await tr(A).innerText(), /סומן ב/); assert.match(await p.locator('#pr-al').innerText(), /נשאר מוסד אחד מתוך 2/);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.pa), A);
  assert.match(await p.locator('#pr-s').innerText(), /0 מתוך 4/);   // the list of all the bodies together is a list of its own
  await later(p); assert.deepEqual(await kept(p), { by: { [`i:${A}|info:x-steps|2027`]: { one: '2026-12-24' } } });
  await p.selectOption('#pr-w', ''); assert.match(await tr(A).innerText(), /1 מתוך 4[\s\S]*31\/03\/2027, צעד שלישי/); assert.match(await tr(B).innerText(), /0 מתוך 4/);
  /* the same mark is in the list of the institution, and what is written there comes back to the table */
  await tr(A).locator('[data-po]').click(); await p.waitForFunction(() => /1 מתוך 4/.test((document.querySelector('#pr-s') || {}).textContent)); assert.equal(await p.locator('#pr-all').count(), 0);
  await row(p, 'one').locator('input').uncheck(); await row(p, 'one').locator('[data-pn]').click(); await S.body(p, ''); await p.waitForSelector('#pr-all');
  await p.selectOption('#pr-w', 'one'); assert.match(await tr(A).innerText(), /לא נוגע לנו/); assert.equal(await tr(A).locator('input').count(), 0); assert.match(await p.locator('#pr-al').innerText(), /נשאר מוסד אחד מתוך 1/);
  await p.setViewportSize({ width: 320, height: 700 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= 320));
  S.clean(); await c.close();
  const c2 = await S.context(), q = await S.signIn(c2, single); await S.show(q, 'procedure'); assert.equal(await q.locator('#pr-all').count(), 0); S.clean(); await c2.close();
});

test('one institution is the same list, whether it was chosen at the top or not', async () => {
  const c = await S.context(), p = await S.signIn(c, single); await S.show(p, 'procedure'); await row(p, 'one').locator('input').check(); await later(p);
  await S.body(p, 'i:' + A); await p.waitForFunction(() => /1 מתוך 4/.test(document.querySelector('#main').innerText)); S.clean(); await c.close();
});

test('a step becomes a task once, and an official date is the same task as in the calendar', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await S.body(p, 'i:' + A); await S.show(p, 'procedure');
  for (const id of ['one', 'three']) { await row(p, id).locator('[data-pt]').click(); await row(p, id).getByText('במשימות שלי', { exact: true }).waitFor(); }
  assert.equal(await row(p, 'two').locator('[data-pt]').count(), 0); await S.settle(p);
  const T = await p.evaluate(() => MosditApp.tasks().filter(t => t.src === 'ext').map(t => ({ name: t.name, due: t.due, inst: t.inst || '' })).sort((a, b) => a.due < b.due ? -1 : 1));
  assert.deepEqual(T, [{ name: 'צעד ראשון, מוסד ראשון', due: '2027-01-15', inst: A }, { name: 'צעד שלישי', due: '2027-03-31', inst: '' }]);
  await S.show(p, 'calendar'); assert.equal(await p.locator('[data-ca="date:x-send"]').count(), 0); S.clean(); await c.close();
});

test('another school year: the page says that the dates were not checked', async () => {
  const c = await S.context({ at: new Date('2027-10-10T10:00:00+03:00') }), p = await S.signIn(c, user); await S.show(p, 'procedure');
  assert.match(await text(p), /נכתב לשנת תשפ״ז/); S.clean(); await c.close();
});

test('an admin who edits the text does not lose the steps', async () => {
  const c = await S.context(), p = await S.signIn(c, admin); await S.show(p, 'info'); await p.click('[data-ie="info:x-steps"]'); assert.match(await text(p), /הצעדים של התהליך לא נערכים כאן/);
  await p.fill('#ie-title', 'שם חדש לתהליך'); await p.click('#ief [type=submit]'); await p.waitForSelector('#ilist'); await S.settle(p);
  const d = (await S.server.root.query("select data from public.site_content where key='info:x-steps'")).rows[0].data; assert.equal(d.title, 'שם חדש לתהליך'); assert.deepEqual(d.flow, FLOW);
  await put('info:x-steps', 'info', item('תהליך לדוגמה', FLOW));
  await S.show(p, 'procedure'); assert.equal(await p.locator('#pr-i option[value*=":x-"]').count(), 2); await p.selectOption('#pr-i', 'info:x-hidden'); await p.waitForFunction(() => document.querySelector('#main h1').textContent === 'תהליך פנימי'); S.clean(); await c.close();
});

test('a page of an older release, that could not save a mark, does not open the steps', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await S.loaded(p);
  await c.route('**/rpc/log_client_error', r => r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }));   // the table is shared with errors.test.js, which counts its rows
  await p.evaluate(() => { delete LocalFiles.later; location.hash = '#procedure'; });
  await p.waitForSelector('#main [role=alert]'); assert.equal(await p.locator('#main [data-step], #main input').count(), 0);
  S.problems.length = 0; await p.reload(); await p.waitForSelector('[data-step]'); assert.equal(await p.locator('[data-step]').count(), 4); S.clean(); await c.close();
});

test('nothing was published: the page says so', async () => {
  await S.server.root.query("update public.site_content set visible=false where key='info:x-steps'"); const c = await S.context(), p = await S.signIn(c, user);
  await S.show(p, 'procedure'); assert.match(await text(p), /עוד אין כאן תהליכים/); S.clean(); await c.close(); await S.server.root.query("update public.site_content set visible=true where key='info:x-steps'");
});

test('a date of day-care centres is shown only to who marked that kind, in the calendar, the search and the home screen', async () => {
  const at = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);   // the nearest one, whenever this runs
  await put('date:x-daycare', 'date', { title: 'מועד של מעונות', from: at(1), types: ['maon'] }); await put('date:x-both', 'date', { title: 'מועד משותף', from: at(5), types: ['maon', 'gan'] });
  const c = await S.context(), p = await S.signIn(c, single), n = t => p.getByText(t, { exact: true }).count(), pick = async (k, on) => { await p.locator(`[data-cp="types"][value="${k}"]`).setChecked(on); await S.settle(p); };
  const found = () => p.evaluate(() => MosditInfo.search()[0].entries.filter(x => x.title === 'מועד של מעונות').length), due = () => p.evaluate(async () => +((await MosditInfo.nearest()).next.title === 'מועד של מעונות')), all = async () => [await n('מועד של מעונות'), await found(), await due()];
  await S.show(p, 'calendar'); assert.deepEqual(await all(), [0, 0, 0]); assert.equal(await n('מועד משותף'), 1); assert.match(await text(p), /חוץ ממועדים של מעונות יום/);
  await p.locator('[data-cp="roles"]').first().setChecked(true); await S.settle(p); assert.deepEqual(await all(), [0, 0, 0]); await p.locator('[data-cp="roles"]').first().setChecked(false); await S.settle(p);
  await pick('gan', true); assert.deepEqual(await all(), [0, 0, 0]); assert.equal(await n('מועד משותף'), 1);
  await pick('maon', true); assert.deepEqual(await all(), [1, 1, 1]);
  await pick('maon', false); await pick('gan', false); assert.deepEqual(await all(), [0, 0, 0]); S.clean(); await c.close();
  const k = await S.context(), q = await S.signIn(k, Object.assign(await S.server.addUser({ role: 'admin' }), { admin: true })); await S.show(q, 'calendar'); assert.equal(await q.getByText('מועד של מעונות', { exact: true }).count(), 1); S.clean(); await k.close();   // who edits it sees it
});
