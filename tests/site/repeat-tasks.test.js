/* A task that repeats every month or every year: one row whose date moves on, the dates at the end of short months,
   undo, a double click, the calendar screen, the calendar file, and no second copy of a date of the calendar. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, user, other;
before(async () => { S = await H.open(); const p = { modules: ['loan', 'custom'] }; user = await S.server.addUser(p); other = await S.server.addUser(p); });
after(async () => { if (S) await S.stop(); });
const rows = async (u = user) => (await S.server.root.query("select key, data from public.items where user_id=$1 and kind='task' order by key", [u.id])).rows;
const row = async key => (await rows()).find(r => r.key === key)?.data;
const until = async (f, what) => { for (let i = 0; i < 60; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 50)); } assert.fail(what); };
const put = (p, t) => p.evaluate(t => MosditApp.putTask({ kind: 'task', src: 'self', done: false, ts: 1, ...t }), t);
const F = k => `[data-tk2="${k}"][data-tf=rep]`;

test('done moves the task to its next time, in one row, and can be undone', async () => {
  const c = await S.context({ at: '2027-01-31T10:00:00+02:00' }), p = await S.signIn(c, user);
  await put(p, { key: 'k1', name: 'דיווח שעות', due: '' }); await p.click('.ttabs [data-box=self]'); await p.waitForFunction(() => Math.abs(document.querySelector('#win-self').getBoundingClientRect().left - document.querySelector('.wswipe').getBoundingClientRect().left) < 2);
  await p.locator('[data-tmore=k1] > summary').click(); assert.ok(await p.locator(F('k1')).isDisabled(), 'no date yet');
  await p.fill('[data-td=k1]', '2027-01-31'); await p.waitForSelector(F('k1') + ':not([disabled])'); await p.selectOption(F('k1'), 'month');
  await until(async () => (await row('k1'))?.rep, 'saved'); await p.waitForFunction(() => /חוזרת כל חודש/.test(document.querySelector('[data-tmore=k1] > summary').innerText));   // the row is in the database a moment before the screen has the answer
  /* two quick clicks are one: February, not March */
  await p.evaluate(() => { const b = () => document.querySelector('[data-tk=k1]'); b().click(); setTimeout(() => b().click(), 200); });
  await until(async () => (await row('k1')).due === '2027-02-28', 'the last day of February'); await p.waitForTimeout(500);
  assert.deepEqual(await row('k1'), { name: 'דיווח שעות', src: 'self', done: false, due: '2027-02-28', last: '2027-01-31', rep: 'month', from: '2027-01-31' });
  assert.ok(!await p.locator('[data-tk=k1]').isChecked()); await p.waitForFunction(() => /המועד הבא: 28\/02\/2027/.test(document.querySelector('#toast').innerText));
  await p.click('[data-tundo=k1]'); await until(async () => (await row('k1')).due === '2027-01-31', 'undone'); assert.ok(!('last' in await row('k1')));
  await p.click('[data-tk=k1]'); await until(async () => (await row('k1')).due === '2027-02-28', 'again');
  assert.equal((await rows()).length, 1, 'one row all along');
  /* a date set by hand is the new day of the month, and without a date there is no repeat */
  await p.fill('[data-td=k1]', '2027-03-10'); await until(async () => (await row('k1')).from === '2027-03-10', 'new day');
  await p.fill('[data-td=k1]', ''); await until(async () => !('rep' in await row('k1')), 'no repeat');
  await c.close();
});

test('the dates: short months, leap years, late months one by one, and what never repeats here', async () => {
  const c = await S.context(), p = await S.signIn(c, user);
  const r = await p.evaluate(() => { const T = MosditTasks, run = (t, n) => { const out = []; for (let i = 0; i < n; i++) { t = { ...t, ...T.tick(t, true) }; out.push(t.due); } return out; };
    return { m31: run({ due: '2027-01-31', rep: 'month' }, 4), m30: run({ due: '2027-11-30', rep: 'month' }, 4), leap: run({ due: '2028-02-29', rep: 'year' }, 4), year: run({ due: '2026-12-31', rep: 'year' }, 2),
      late: T.missed({ due: '2026-09-10', rep: 'month' }, '2026-12-24'), today: T.missed({ due: '2026-12-24', rep: 'month' }, '2026-12-24'), once: T.tick({ due: '2026-12-01' }, true),
      off: ['d-x-2026-12-01', 'amuta-1-fin', 'commit-1', 'k1', 'std-0'].map(key => /data-tf="rep"/.test(T.details({ key, name: 'א', due: '2026-12-01' }))) }; });
  assert.deepEqual(r, { m31: ['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31'], m30: ['2027-12-30', '2028-01-30', '2028-02-29', '2028-03-30'], leap: ['2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29'],
    year: ['2027-12-31', '2028-12-31'], late: 4, today: 0, once: { done: true }, off: [false, false, false, true, true] });
  await c.close();
});

test('the calendar: a repeating task is one line that moves, and a date the calendar brings back is not added twice', async () => {
  await S.server.root.query("insert into public.site_content(key,kind,visible,status,data) values('date:rep','date',true,'verified',$1) on conflict(key) do update set data=excluded.data", [JSON.stringify({ title: 'דיווח חודשי בדוי', from: '2026-01-15', repeat: 'month', group: 'deadline' })]);
  const c = await S.context({ timezoneId: 'Asia/Jerusalem' }), p = await S.signIn(c, other); await p.evaluate(() => { location.hash = 'calendar'; }); await p.waitForSelector('#cf');
  const add = async (name, day, rep) => { await p.fill('#cn', name); await p.fill('#cdt', day); await p.selectOption('#crp', rep); await p.click('#cf [type=submit]'); };
  await add('דיווח חודשי בדוי', '2027-01-15', 'month'); await p.waitForFunction(() => /כבר ביומן/.test(document.querySelector('#toast').textContent)); assert.equal((await rows(other)).length, 0);
  await add('העברת שעות', '2026-10-05', 'month'); const li = p.locator('.urow', { hasText: 'העברת שעות' }); await li.waitFor();
  assert.match(await li.innerText(), /3 מועדים עברו/); assert.match(await li.innerText(), /חוזרת כל חודש/);
  await li.locator('[data-tk]').click(); await p.waitForFunction(() => /2 מועדים עברו/.test(document.querySelector('#main').innerText));
  assert.equal(await li.count(), 1); assert.match(await li.innerText(), /בוצע למועד 05\/10\/2026/); assert.equal((await rows(other))[0].data.due, '2026-11-05');
  assert.ok(await p.evaluate(() => document.activeElement.matches('[data-tk]')), 'the keyboard stays on the task');
  await li.locator('[data-tundo]').click(); await p.waitForFunction(() => /3 מועדים עברו/.test(document.querySelector('#main').innerText));
  await c.close();
});

test('the file for a calendar carries the repeat, and the last day of a short month', async () => {
  const c = await S.context(), p = await S.signIn(c, user);
  const r = await p.evaluate(() => [['2027-02-28', '2027-01-31', 'month'], ['2027-01-30', '2027-01-30', 'month'], ['2027-01-10', '2027-01-10', 'month'], ['2029-02-28', '2028-02-29', 'year'], ['2027-01-10', '', '']]
    .map(([from, first, repeat]) => { const x = { id: 'k', title: 'א', from, first, repeat }; return [(MosditReminders.ics(x).match(/RRULE:.*/) || [''])[0].trim(), new URL(MosditReminders.google(x)).searchParams.get('recur') || ''].filter((v, i, a) => a.indexOf(v) === i).join('|'); }));
  assert.deepEqual(r, ['RRULE:FREQ=MONTHLY;BYMONTHDAY=-1', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=10', 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1', '']);
  S.clean(); await c.close();
});

test('undo brings back who holds the task up', async () => {
  const c = await S.context(), p = await S.signIn(c, user);
  const r = await p.evaluate(() => { const T = MosditTasks, t = { key: 'k', name: 'א', due: '2026-12-10', from: '2026-12-10', rep: 'month', st: 'wait', wait: 'cpa' }, put = (o, ch) => JSON.parse(JSON.stringify({ ...o, ...ch }));
    const a = put(t, T.tick(t, true)), work = put(a, { st: 'work' }); return [!!a.st, put(a, T.undo(a)), put(work, T.undo(work)).st, 'was' in put(a, T.setDue(a, ''))]; });
  assert.deepEqual(r, [false, { done: false, key: 'k', name: 'א', due: '2026-12-10', from: '2026-12-10', rep: 'month', st: 'wait', wait: 'cpa' }, 'work', false]);
  await c.close();
});
