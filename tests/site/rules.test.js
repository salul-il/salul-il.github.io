/* The procedures of the Ministry by subject (assets/rules.js). The texts here are invented: the real ones are only in the database.
   The texts of a subject are read only when it is opened, a client never gets an internal subject, a rule or a date that is not from the
   Ministry says so, and a procedure of one event leaves no mark behind. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js'), { PASSWORD } = require('./supabase-stub.js');
const RULE = { id: 'a-1', t: 'כלל ראשון', x: 'הסבר של הכלל', who: 'מנהל המוסד', steps: ['צעד של הכלל'], dl: 'באמצע ינואר', by: '2027-01-15', rep: 'y', src: 'חוזר לדוגמה', u: 'https://apps.education.gov.il/x', read: '2026-12-20', q: 1 };
const part = (subj, name, at, rules) => ({ title: name, name, subj, cat: 'כספים ותשלומים', at, n: rules.length, rules });
const put = (key, kind, data, visible = true) => S.server.root.query("insert into public.site_content(key,kind,data,status,visible,sort) values($1,$2,$3,'partial',$4,1) on conflict(key) do update set data=excluded.data, visible=excluded.visible", [key, kind, JSON.stringify(data), visible]);
let S, user, admin, asked = [];
before(async () => {
  S = await H.open(); const modules = await H.modules(S.server); const answer = S.server.answer;
  /* other test files put texts in the same database: only the items of this file reach its pages */
  S.server.answer = async (m, url, ...x) => { const mine = /site_content|admin_list_content/.test(url), [s, b] = await answer(m, url, ...x); if (mine) asked.push(decodeURIComponent(url)); return [s, mine && Array.isArray(b) ? b.filter(r => /:(r-)?y-/.test(r.key)) : b]; };
  await put('info:r-y-one-01', 'info', part('y-one', 'נושא ראשון', ['loan'], [RULE, { id: 'a-2', t: 'כלל של מחוז', x: 'רק במחוז אחד', who: 'הבעלות', from: 'd', warn: 'שני מקורות שונים', src: 'מכתב' }]));
  await put('info:r-y-one-02', 'info', part('y-one', 'נושא ראשון', ['loan'], [{ id: 'a-3', t: 'כלל שעבר זמנו', x: 'תוכן', who: 'הבעלות', by: '2026-09-01', rep: 'y', from: 'o' }]));
  await put('info:r-y-one-two-01', 'info', part('y-one-two', 'נושא שני', ['vat'], [{ id: 'b-1', t: 'כלל אחר לגמרי', x: 'מילה מיוחדת' }]));
  await put('info:r-y-hidden-01', 'info', part('y-hidden', 'נושא פנימי', ['vat'], [{ id: 'c-1', t: 'כלל סודי', x: 'מילה מיוחדת' }]), false);
  const d = (title, u, more) => ({ title, from: '2027-01-10', src: u ? [{ t: 'מקור', u }] : [], ...more });
  await put('date:y-ministry', 'date', d('מועד של המשרד', 'https://meyda.education.gov.il/x')); await put('date:y-other', 'date', d('מועד של גוף אחר', 'https://education.gov.il.example.com/x'));
  await put('date:y-district', 'date', d('מועד של מחוז', 'https://example.com/x', { origin: 'd' })); await put('date:y-letter', 'date', d('מכתב של המשרד', 'https://www.gov.il/x', { origin: 'm' }));
  await put('info:y-event', 'info', { title: 'תהליך למקרה אחד', cat: 'כוח אדם ושכר', flow: { year: 2027, each: true, stages: [{ t: 'שלב', steps: [{ id: 'one', t: 'צעד', by: '2027-01-20', src: [{ t: 'מקור', u: 'https://example.com' }] }] }] } });
  user = await S.server.addUser({ modules }); admin = Object.assign(await S.server.addUser({ role: 'admin' }), { admin: true });
});
after(async () => { if (S) { await S.server.root.query("delete from public.site_content where key ~ ':(r-)?y-'"); await S.stop(); } });
const text = p => p.locator('#main').innerText(), wait = (p, re) => p.waitForFunction(r => new RegExp(r).test(document.querySelector('#main').innerText), re.source);
const until = async f => { for (const end = Date.now() + 15000; !f() && Date.now() < end;) await new Promise(r => setTimeout(r, 50)); assert.ok(f()); };
const row = (p, t) => p.locator('.urow', { hasText: t });

test('from the screen it belongs to: only the subject that is opened is read, and what is not of the Ministry says so', async () => {
  asked = []; const c = await S.context(), p = await S.signIn(c, user);
  await S.show(p, 'loan'); assert.match(await p.locator('[data-ru]').innerText(), /\(3\)/); assert.equal(asked.filter(u => /=like\.info:r-y/.test(u)).length, 0);
  assert.ok(asked.some(u => /not\.like\.info:r-%/.test(u))); assert.ok(!asked.some(u => /=like\.info:r-%/.test(u) && /select=[^&]*key,data(&|$)/.test(u)));
  await p.click('[data-ru]'); await p.waitForSelector('[data-r]'); await S.settle(p);
  assert.equal(await p.locator('#main h1').innerText(), 'נושא ראשון'); assert.equal(await p.locator('[data-r]').count(), 3);   // not the subject whose name begins the same
  const one = p.locator('[data-r="a-1"]'), two = p.locator('[data-r="a-2"]'), old = p.locator('[data-r="a-3"]');
  await one.locator('summary').click(); assert.match(await one.innerText(), /עד 15\/01\/2027[\s\S]*הסבר של הכלל[\s\S]*צעד של הכלל[\s\S]*קרוב ללשון המקור/); assert.doesNotMatch(await one.innerText(), /לא ממקור|מחוז|undefined/);
  await two.locator('summary').click(); assert.match(await two.innerText(), /הנחיה של מחוז בלבד[\s\S]*שני מקורות שונים[\s\S]*סיכום/);
  await old.locator('summary').click(); assert.match(await old.innerText(), /המועד עבר[\s\S]*לא ממקור של משרד החינוך[\s\S]*עוד לא נבדק/); assert.equal(await old.locator('[data-rt]').count(), 0);
  await one.locator('[data-rt]').click(); await one.getByText('במשימות שלי', { exact: true }).waitFor(); await S.settle(p);
  assert.deepEqual(await p.evaluate(() => MosditApp.tasks().filter(t => t.src === 'ext').map(t => [t.name, t.due])), [['כלל ראשון', '2027-01-15']]);
  S.clean(); await c.close();
});

test('filters, the search in all the subjects, and nothing internal for a client', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await S.show(p, 'rules'); assert.equal(await p.locator('[data-rs]').count(), 2); assert.doesNotMatch(await text(p), /פנימי/);
  await p.fill('#ru-q', 'מיוחדת'); await wait(p, /נמצא נוהל אחד/); assert.match(await text(p), /כלל אחר לגמרי/); assert.doesNotMatch(await text(p), /כלל סודי/);
  await p.fill('#ru-q', ''); await p.waitForSelector('[data-rs="y-one"]:visible'); await p.click('[data-rs="y-one"]'); await wait(p, /3 נהלים/);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'ru-b');
  await p.selectOption('#ru-w', 'manager'); await wait(p, /נמצא נוהל אחד/); await p.selectOption('#ru-w', '');
  await p.check('#ru-d'); await wait(p, /2 נהלים/); assert.deepEqual(await p.locator('[data-r]').evaluateAll(l => l.map(x => x.dataset.r)), ['a-1', 'a-3']);
  await p.click('#ru-b'); assert.equal(await p.locator('[data-rs]').count(), 2); S.clean(); await c.close();
});

test('the texts did not arrive: it says so, and trying again works', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await S.show(p, 'rules'); let off = true; await c.route(/site_content.*info%3Ar-y-one/, r => off ? r.abort() : r.fallback());
  await p.click('[data-rs="y-one"]'); await p.waitForSelector('#main [role=alert]'); off = false; await p.click('#main [role=alert] button'); await p.waitForSelector('[data-r]');
  S.problems.length = 0; await c.close();
});

test('an admin exposes a whole subject, after a second press', async () => {
  const c = await S.context(), p = await S.signIn(c, admin); await S.show(p, 'rules'); assert.match(await text(p), /נושא פנימי/); await p.click('[data-rs="y-hidden"]'); await p.waitForSelector('[data-r]');
  const seen = async () => (await S.server.root.query("select visible from public.site_content where key='info:r-y-hidden-01'")).rows[0].visible;
  await p.click('#ru-x'); assert.match(await p.locator('#ru-x').innerText(), /ללחוץ שוב/); assert.equal(await seen(), false);
  await p.click('#ru-x'); await wait(p, /נחשף ללקוחות/); assert.equal(await seen(), true); await p.click('#ru-x'); await wait(p, /פנימי/); await S.settle(p); assert.equal(await seen(), false);
  /* they are not in the information center, that would load all of them */
  await S.show(p, 'info'); assert.doesNotMatch(await text(p), /נושא ראשון/); S.clean(); await c.close();
});

test('the list of an admin that arrives after signing out is not kept for the next user', async () => {
  const boss = Object.assign(await S.server.addUser({ role: 'admin' }), { admin: true }), c = await S.context(), p = await S.signIn(c, boss); await S.show(p, 'rules'); await p.click('[data-rs="y-one"]'); await p.waitForSelector('#ru-x');
  const answer = S.server.answer; let free, held = false; const wait1 = new Promise(r => { free = r; });
  S.server.answer = async (m, url, ...x) => { if (!held && /admin_list_content/.test(url)) { held = true; await wait1; } return answer(m, url, ...x); };
  try {
    await p.click('#ru-x'); await until(() => held); await p.click('#logout'); await p.waitForSelector('#v-login:not([hidden])');
    await p.fill('#li-email', user.email); await p.fill('#li-pass', PASSWORD); await p.click('#v-login button[type=submit]'); await p.waitForSelector('#app:not([hidden])'); await S.show(p, 'rules');
    const late = p.waitForResponse(r => /admin_list_content/.test(r.url())); free(); await late.catch(() => {}); await p.waitForTimeout(300);
    assert.ok(!(await p.evaluate(() => MosditInfo.rules.list().map(s => s.name))).includes('נושא פנימי'));
  } finally { free(); S.server.answer = answer; await S.server.root.query("update public.site_content set visible=true where key like 'info:r-y-one-0%'"); }
  S.clean(); await c.close();
});

test('a date that is not from a site of the Ministry is marked in the calendar and on the first screen', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await S.show(p, 'calendar');
  assert.doesNotMatch(await row(p, 'מועד של המשרד').innerText(), /לא ממקור/); assert.match(await row(p, 'מועד של גוף אחר').innerText(), /לא ממקור של משרד החינוך/);
  assert.match(await row(p, 'מועד של מחוז').innerText(), /הנחיה של מחוז בלבד/); assert.doesNotMatch(await row(p, 'מכתב של המשרד').innerText(), /לא ממקור|מחוז/);
  await S.show(p, 'dashboard'); assert.match(await p.locator('[data-soon]').innerText(), /מועד של גוף אחר\s+לא ממקור/); S.clean(); await c.close();
});

test('a procedure of one event: the mark stays while the page is open, and is not kept', async () => {
  const c = await S.context(), p = await S.signIn(c, user); await S.show(p, 'procedure'); assert.match(await p.locator('[data-step=one]').innerText(), /לא ממקור של משרד החינוך/);
  await p.locator('[data-step=one] input').check(); await S.show(p, 'loan'); await S.show(p, 'procedure'); assert.match(await text(p), /1 מתוך 1/);
  await p.evaluate(() => LocalFiles.flush()); await p.waitForTimeout(200); assert.equal(await p.evaluate(async () => LocalFiles.getNote(await Backend.uid(), 'procedure')), null);
  await p.click('#pr-n'); await wait(p, /0 מתוך 1/); await p.locator('[data-step=one] input').check(); await p.reload(); await p.waitForSelector('[data-step]'); await S.settle(p); assert.match(await text(p), /0 מתוך 1/); S.clean(); await c.close();
});
