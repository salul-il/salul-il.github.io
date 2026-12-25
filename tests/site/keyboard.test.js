/* What a person without a mouse, or without sight, needs after a screen is drawn again (assets/a11y.js): the focus stays
   on the control that was pressed or next to it, the message is read, and buttons that repeat in a list say which line. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');

let S, c, p;
before(async () => {
  S = await H.open(); const user = await S.server.addUser({ modules: await H.modules(S.server) }, { full_name: 'משתמש לדוגמה' });
  c = await S.context(); p = await S.signIn(c, user);
});
after(async () => { if (S) await S.stop(); });
const press = async (sel, key = 'Enter') => { await p.focus(sel); await p.keyboard.press(key); await p.waitForTimeout(120); };
const on = () => p.evaluate(() => { const e = document.activeElement; return e === document.body ? 'lost' : e.id || e.getAttribute('aria-label') || e.textContent.trim(); });

test('the focus stays when the screen is drawn again', async () => {
  await S.show(p, 'timetable'); await p.click('[data-tt=staff]'); await S.settle(p);
  await p.fill('#sn', 'עובד לדוגמה'); await press('#sa'); assert.equal(await on(), 'sa');
  await press('#ra'); assert.equal(await on(), 'ra');
  await press('#ba'); await press('#ba'); assert.equal(await on(), 'ba');
  /* deleting a line, with the question in between, goes to the next line's button */
  await press('[data-bx="0"]'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  assert.equal(await p.locator('[data-bx]').count(), 1); assert.equal(await p.evaluate(() => document.activeElement.dataset.bx), '0');
});
test('Tab goes on to the next field after a change that draws the screen again', async () => {
  await p.focus('[data-p=table]'); await p.selectOption('[data-p=table]', { index: 1 }); await p.waitForTimeout(120);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.p), 'table');
  await p.keyboard.press('Tab'); await p.waitForTimeout(120); assert.equal(await p.evaluate(() => document.activeElement.dataset.p), 'others');
});
test('a press on an empty place does not bring the focus back', async () => {
  await p.focus('#sn'); await p.mouse.click(3, 700); await p.waitForTimeout(100); assert.notEqual(await on(), 'sn');
});
test('buttons that repeat say which line they belong to', async () => {
  await S.show(p, 'orgbudget'); await p.fill('#oi', 'מוסד לדוגמה'); await p.fill('#oy', 'תשפ״ז'); await press('#on button');
  for (const name of ['טיול', 'מסיבה']) { await p.fill('#oan', name); await press('#oa button'); }
  const names = await p.$$eval('#main [data-ad]', l => l.map(b => b.getAttribute('aria-label')));
  assert.equal(names.length, 2); assert.equal(new Set(names).size, 2); assert.match(names[0], /טיול/); assert.match(names[1], /מסיבה/);
});
test('the day that was drawn again is read aloud', async () => {
  await S.show(p, 'timetable'); await p.fill('#cn', 'א1'); await press('#ca');
  await S.show(p, 'absence'); await press('#dn'); assert.equal(await on(), 'dn'); assert.match(await p.textContent('#say'), /25\/12\/2026/);
});
test('the manager screens: the focus after approving a user, refreshing, and answering a message', async () => {
  const q = (x, v) => S.server.root.query(x, v), admin = Object.assign(await S.server.addUser({ role: 'admin' }, { full_name: 'מנהל לדוגמה' }), { admin: true });
  const two = [], one = 'ממתין ' + Date.now(); for (const n of [one, one + ' שני']) { const u = await S.server.addUser({ modules: ['loan'] }, { full_name: n }); await q("update public.profiles set status='pending' where id=$1", [u.id]); two.push(u); }
  await q("insert into public.support_messages(user_id,topic,body) values($1,'bug','שאלה ראשונה'),($1,'idea','שאלה שנייה')", [two[0].id]);
  const c2 = await S.context(), a = await S.signIn(c2, admin), at = () => a.evaluate(() => { const e = document.activeElement; return e.id || e.dataset.a || e.tagName; });
  const go = async sel => { await a.focus(sel); await a.keyboard.press('Enter'); await a.waitForTimeout(700); };
  await S.show(a, 'admin'); await a.waitForSelector('.urow'); await go('#arf'); assert.equal(await at(), 'arf');
  /* not on the same button of the next user, where a second press would refuse somebody else */
  await go(`[data-s=blocked][data-u="${two[0].id}"]`); assert.equal(await at(), 'alead');
  assert.equal((await q('select status from public.profiles where id=$1', [two[1].id])).rows[0].status, 'pending');
  await S.show(a, 'support'); const names = await a.$$eval('[data-a]', (l, one) => l.map(b => b.getAttribute('aria-label')).filter(x => x.includes(one)), one); assert.equal(names.length, 4); assert.equal(new Set(names).size, 4);
  const id = await a.locator('[data-a]').first().getAttribute('data-a'); await go(`[data-a="${id}"][data-done]`); assert.equal(await at(), id); await c2.close();
});
test('no errors, and no request to another site', () => S.clean());
