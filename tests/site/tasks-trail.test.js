/* The details of a task (who is responsible, how it stands, who holds it up, which body), and the list of what the user did
   in each screen: only the user's own rows, with the column "topic" in the database and without it. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const INST = [{ code: '123456', name: 'מוסד א', amuta: '580000008', amuta_name: 'עמותה א' }, { code: '654321', name: 'מוסד ב', amuta: '', amuta_name: '' }];
let S, user, other;
before(async () => {
  S = await H.open(); const p = { modules: ['loan', 'vat', 'custom', 'strength', 'budget', 'mitar', 'orgbudget', 'docs'], max_institutions: 3, institutions: INST };
  user = await S.server.addUser(p); other = await S.server.addUser(p);
});
after(async () => { if (S) await S.stop(); });
const row = async key => (await S.server.root.query('select data from public.items where user_id=$1 and key=$2', [user.id, key])).rows[0]?.data;
const until = async (f, what) => { for (let i = 0; i < 60; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 50)); } assert.fail(what); };
/* on a phone the list of the task may be in another tab, and it is opened as a user does: by its tab */
const tick = async (p, k) => {
  const t = p.locator(`[data-tmore="${k}"] > summary`), tab = await t.evaluate(e => { const w = e.closest('.win'); return w && w.inert ? w.id : ''; });
  if (tab) { await p.click(`[role=tab][aria-controls="${tab}"]`); await p.waitForFunction(id => !document.getElementById(id).inert, tab); } await t.click();
};
const F = (k, f) => `[data-tk2="${k}"][data-tf="${f}"]`;

test('a task: responsible, status, who holds it up, and body', async () => {
  const c = await S.context(), p = await S.signIn(c, user);
  assert.equal(await p.locator('.twho').count(), 0, 'nobody holds anything up');
  await tick(p, 'std-0'); await p.selectOption(F('std-0', 'st'), 'wait'); await p.waitForSelector(F('std-0', 'wait'));
  await p.selectOption(F('std-0', 'wait'), 'edu'); await until(async () => (await row('std-0'))?.wait === 'edu', 'saved the holder');
  assert.ok(await p.locator('[data-tmore="std-0"]').evaluate(e => e.open), 'stays open after saving');
  /* quickly, one after the other: nothing is lost */
  await p.evaluate(([a, b, d]) => { for (const [q, v] of [[a, ' מזכירות '], [b, 'i:123456'], [d, '2026-12-01']]) { const e = document.querySelector(q); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } },
    [F('std-0', 'by'), F('std-0', 'body'), '[data-td="std-0"]']);
  await until(async () => (await row('std-0'))?.due, 'saved all');
  assert.deepEqual(await row('std-0'), { name: 'דיווח מצבת מורים', src: 'ext', st: 'wait', wait: 'edu', by: 'מזכירות', inst: '123456', amuta: '580000008', due: '2026-12-01' });
  await until(async () => /משרד החינוך \(1, אחת באיחור\)/.test(await p.locator('.twho').innerText()), 'the summary');
  assert.match(await p.locator('[data-tmore="std-0"] > summary').innerText(), /מחכה: משרד החינוך[\s\S]*אחראי: מזכירות[\s\S]*מוסד א/);
  await p.click('[data-hold=edu]'); assert.equal(await p.locator('.tlist .check').count(), 1); assert.equal(await p.locator('[data-hold=edu]').getAttribute('aria-pressed'), 'true');
  await p.click('.twho [data-hold=""]'); assert.ok(await p.locator('.tlist .check').count() > 5);
  /* back to open: the holder goes too, and so does the line above */
  await p.selectOption(F('std-0', 'st'), ''); await until(async () => !('st' in await row('std-0')), 'open again');
  assert.ok(!('wait' in await row('std-0'))); await p.waitForSelector('.twho', { state: 'detached' });
  await c.close();
});

test('what is typed in a task is text only, and a new task belongs to the chosen body', async () => {
  const c = await S.context(), p = await S.signIn(c, user);
  await S.body(p, 'i:654321'); await p.click('.ttabs [data-box=self]'); await p.fill('.tadd[data-src=self] input', '"><img src=x onerror=window.bad=1>'); await p.keyboard.press('Enter');
  const li = p.locator('.tlist li', { hasText: 'onerror' }); await li.waitFor(); await li.locator('summary').click();
  await li.locator('[data-tf=by]').fill('<b onclick=1>x"'); await li.locator('[data-tf=by]').press('Tab');
  await until(async () => /אחראי: <b onclick=1>x"/.test(await li.locator('summary').innerText()), 'shown as typed');
  assert.match(await li.locator('summary').innerText(), /מוסד ב/); assert.equal(await p.evaluate(() => window.bad), undefined);
  assert.equal(await p.locator('.tlist summary b').count(), 0); await S.body(p, ''); await c.close();
});

test('the open parts fit the narrowest phone and pass the accessibility checks', async () => {
  const axe = require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  await S.server.root.query("insert into public.items(user_id,key,kind,ts,data) values($1,'long','task',5,$2)", [other.id, JSON.stringify({ name: 'משימה עם שם ארוך מאוד '.repeat(6), src: 'ext', st: 'wait', wait: 'gov', by: 'א'.repeat(60), inst: '123456', due: '2026-12-01' })]);
  for (const colorScheme of ['light', 'dark']) {
    const c = await S.context({ viewport: { width: 320, height: 640 }, colorScheme }), p = await S.signIn(c, other); await tick(p, 'long');
    const check = async what => { assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= 320), what + ' is too wide'); await p.evaluate(axe);
      const r = await p.evaluate(() => window.axe.run({ exclude: ['#toast'] }, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })); assert.deepEqual(r.violations.map(v => v.id + ' ' + v.nodes[0].html.slice(0, 120)), [], what); };
    await check('tasks'); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/tasks-${colorScheme}.png`, fullPage: true });
    await S.server.root.query("insert into public.activity_log(user_id,action,detail,topic) values($1,'שמירת חישוב','הלוואה','loan')", [other.id]);
    await open(p, 'loan'); await check('screen'); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/trail-${colorScheme}.png`, fullPage: true }); await c.close();
  }
  if (process.env.SHOTS) { const c = await S.context(), p = await S.signIn(c, other); await tick(p, 'long'); await p.screenshot({ path: process.env.SHOTS + '/tasks-wide.png' }); await c.close(); }
});

const open = async (p, id) => { await S.show(p, id); await p.click('.trail summary'); await p.waitForSelector('.trail .note a'); return p.locator('.trail').innerText(); };
async function walk(p) {
  await S.show(p, 'loan'); await p.fill('#lp', '1000'); await p.fill('#ln', '12'); await p.click('#ls'); await p.waitForSelector('#hist li');
  await until(async () => (await S.server.root.query("select 1 from public.activity_log where user_id=$1 and action='שמירת חישוב'", [user.id])).rowCount, 'written');
}
test('each screen shows what this user did in it, and nothing else', async () => {
  await S.server.root.query("insert into public.activity_log(user_id,action,detail,topic) values($1,'של אחר','הלוואה','loan')", [other.id]);
  await S.server.root.query("insert into public.activity_log(user_id,action,detail) values($1,'פעולה ישנה','הלוואה')", [user.id]);
  const c = await S.context(), p = await S.signIn(c, user); await walk(p);
  let t = await open(p, 'loan'); assert.match(t, /שמירת חישוב/); assert.match(t, /פעולה ישנה/); assert.doesNotMatch(t, /של אחר/); assert.doesNotMatch(t, /1,?000/);
  assert.equal(await p.locator('.trail tbody tr').count(), 2, 'no row twice');
  await p.locator('#hist [data-del]').click(); await p.locator('.ask .danger').click(); await until(async () => /מחיקת חישוב/.test(await open(p, 'loan')), 'the deletion');
  t = await open(p, 'vat'); assert.match(t, /עוד לא נרשמו/);
  /* a personal topic is kept by its number, and its name is not written anywhere */
  await S.show(p, 'new-topic'); await p.fill('#nn', 'שם סודי'); await p.fill('#nfl', 'a|שדה|1'); await p.fill('#nfo', 'a*2'); await p.click('#nf button[type=submit]');
  await p.waitForFunction(() => location.hash.startsWith('#t-')); await S.settle(p); await p.click('.trail summary'); await p.waitForSelector('.trail table'); assert.match(await p.locator('.trail').innerText(), /יצירת הנושא/);
  assert.equal((await S.server.root.query("select 1 from public.activity_log where action||detail||topic like '%סודי%'")).rowCount, 0);
  /* the line stays the last one, also after the screen draws itself again; the audit screens and the system screens have none */
  for (const id of ['budget', 'mitar', 'orgbudget', 'docs']) { await S.show(p, id); assert.ok(await p.evaluate(() => document.querySelector('#main').lastElementChild.matches('.trail')), id); assert.equal(await p.locator('.trail').count(), 1); }
  for (const id of ['strength', 'audit', 'dashboard', 'activity', 'account', 'timetable']) { await S.show(p, id); assert.equal(await p.locator('.trail').count(), 0, id); }
  await c.close();
});

test('opening a screen is not an action, and a change that is kept in the browser is written once', async () => {
  const n = async () => (await S.server.root.query("select 1 from public.activity_log where user_id=$1 and topic='orgbudget'", [user.id])).rowCount;
  const c = await S.context(), p = await S.signIn(c, user); await S.show(p, 'orgbudget'); await p.waitForTimeout(500); assert.equal(await n(), 0);
  await p.evaluate(async () => { await LocalFiles.setNote(await Backend.uid(), 'orgbudget', {}); }); assert.equal(await n(), 0, 'by itself');
  await p.locator('#main h1').click(); await p.evaluate(async () => { const u = await Backend.uid(); for (let i = 0; i < 3; i++) await LocalFiles.setNote(u, 'orgbudget', {}); });
  await until(async () => await n() === 1, 'once'); await p.waitForTimeout(200); assert.equal(await n(), 1); await c.close();
});

test('requests of an institution and files that leave the site', async () => {
  const who = await S.server.addUser({ modules: ['loan'] }); await H.organisation(S.server, who, ['expenses', 'upkeep']);
  const rows = async t => (await S.server.root.query('select action, detail from public.activity_log where user_id=$1 and topic=$2 order by id', [who.id, t])).rows.map(r => r.action + '|' + r.detail);
  const c = await S.context(), p = await S.signIn(c, who); await S.show(p, 'upkeep');
  await p.locator('#main .btabs button', { hasText: 'קריאות' }).click(); await p.fill('#ft', 'תקלה סודית'); await p.fill('#fl', 'חדר 1'); await p.click('#rf button[type=submit]');
  await until(async () => (await rows('upkeep')).length, 'the call'); await p.locator('[data-a=cancel]').first().click();
  if ((await rows('upkeep')).length < 2) await p.locator('[data-a=cancel]').first().click({ timeout: 1000 }).catch(() => {}); // some actions ask twice
  await until(async () => (await rows('upkeep')).length === 2, 'the cancellation');
  assert.deepEqual(await rows('upkeep'), ['בקשה: נרשמה|', 'בקשה: בוטלה|']);
  await S.show(p, 'loan'); await p.evaluate(() => MosditExport.file({ what: 'רשימה לדוגמה', name: 'x.csv', table: [['א'], ['ערך סודי']] }));
  await until(async () => (await rows('loan')).length, 'the download'); assert.deepEqual(await rows('loan'), ['הורדת קובץ|רשימה לדוגמה']); await c.close();
});

test('before the database has the column: written and shown all the same', async () => {
  await S.server.root.query('delete from public.activity_log where user_id=$1', [user.id]); S.server.absent.add('activity_log.topic');
  try {
    const c = await S.context(), p = await S.signIn(c, user); await walk(p);
    assert.match(await open(p, 'loan'), /שמירת חישוב/); assert.match(await open(p, 'vat'), /עוד לא נרשמו/); await c.close();
  } finally { S.server.absent.delete('activity_log.topic'); }
});
test('no errors, and no request to another site', () => S.clean());
