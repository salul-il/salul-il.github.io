/* A screen that fails: what the user sees, what is sent, and what the admin sees (errors.js, client-errors.sql). */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), { open, modules } = require('./harness.js');
let S, mods; const PHONE = { viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true };
before(async () => { S = await open(); mods = await modules(S.server); }); after(() => S.stop());
const rows = async () => (await S.server.root.query('select screen, place, message, hits from public.client_errors order by screen, message')).rows;
const until = async (n, what) => { for (let i = 0; i < 50 && (await rows()).length < n; i++) await new Promise(r => setTimeout(r, 100)); assert.equal((await rows()).length, n, what); };
/* the faults of these tests are made on purpose. Anything else in the browser still fails the test */
/* the same fault in the words of each browser, as the site records it: names are replaced by ~ */
const NULL = { chromium: /^TypeError: Cannot read properties of null \(reading ~\)$/, firefox: /^TypeError: can't access property ~, rec\[~\] is null$/, webkit: /^TypeError: null is not an object/ }[process.env.BROWSER || 'chromium'];
const MADE = /Cannot read properties of null \(reading 'x'\)|^#cohort: (JSHandle@object$|TypeError: null is not an object)/;
const wide = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/* as the browser reports them. A real throw from a test's own code reaches the page as "Script error", without its details */
const thrown = (p, make) => p.evaluate(f => { let e; try { e = (0, new Function('return ' + f)())(); } catch (x) { e = x; } dispatchEvent(new ErrorEvent('error', { error: e, message: 'Uncaught ' + e, filename: location.origin + '/assets/vat.js', lineno: 1, colno: 2 })); }, String(make));
const rejected = (p, text, type = 'Error') => p.evaluate(([m, t]) => { const r = new window[t](m), q = Promise.reject(r); q.catch(() => {}); dispatchEvent(new PromiseRejectionEvent('unhandledrejection', { promise: q, reason: r })); }, [text, type]);

test('a screen that throws: a message, a report that is ready to send, and nothing personal is recorded', async () => {
  const user = await S.server.addUser({ modules: mods });
  for (const size of [{}, PHONE]) {
    await S.server.root.query('delete from public.client_errors');
    const c = await S.context(size), p = await S.signIn(c, user);
    await p.evaluate(() => { const real = window.MosditCalcs.cohort; window.MosditCalcs.cohort = m => { m.innerHTML = '<h1>x</h1>'; if (window.fixed) return real.apply(null, arguments); const rec = { 'Dana Cohen 5000': null }; rec['Dana Cohen 5000'].x; }; });
    await S.show(p, 'cohort');
    const t = await p.locator('#main').innerText();
    assert.match(t, /המסך לא נפתח/); assert.match(t, /שנתונים/); assert.ok(await wide(p) <= 0, 'fits the screen');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/broken-${size.isMobile ? 'phone' : 'computer'}.png` });
    await until(1); const [r] = await rows();
    assert.equal(r.screen, 'cohort'); assert.match(r.message, NULL); assert.doesNotMatch(JSON.stringify(r), /Dana|5000/);
    await p.click('[data-write]'); await p.waitForSelector('#sfb');
    assert.equal(await p.inputValue('#sft'), 'bug'); assert.match(await p.inputValue('#sfb'), /^תקלה במסך „שנתונים.*”, גרסה [\d.]+/);
    await p.fill('#sfb', await p.inputValue('#sfb') + 'לפתוח את המסך'); await p.click('#sf button'); await p.waitForSelector('.urow');
    assert.match(await p.locator('.urow').first().innerText(), /תקלה[\s\S]*לפתוח את המסך/);
    await S.show(p, 'vat'); assert.equal(await p.locator('[data-fault]').count(), 0, 'the other screens work'); await S.show(p, 'support'); assert.equal(await p.inputValue('#sfb'), '', 'the draft is used once');
    await c.close();
  }
});

test('a fault in the middle of work: a line on top, and what was typed stays', async () => {
  await S.server.root.query('delete from public.client_errors');
  const c = await S.context({}), p = await S.signIn(c, await S.server.addUser({ modules: mods })); await S.show(p, 'vat');
  const field = p.locator('#main input').first(); await field.fill('1234');
  await thrown(p, () => window.undefinedThing.x); await p.waitForSelector('[data-fault]');
  assert.equal(await field.inputValue(), '1234');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/fault-computer.png` });
  await thrown(p, () => new Error('Dana Cohen owes 5000')); await rejected(p, 'boom דנה');
  await until(3); assert.equal(await p.locator('[data-fault]').count(), 1, 'one line');
  assert.deepEqual((await rows()).map(r => r.message.replace(/^TypeError: (Cannot read properties of undefined \(reading ~\)|can't access property ~, window\.undefinedThing is undefined|undefined is not an object.*)$/, 'TypeError: of the browser')), ['Error', 'Error', 'TypeError: of the browser'], 'the text of our own errors is not sent');
  await p.click('[data-close]'); assert.equal(await p.locator('[data-fault]').count(), 0);
  /* no network, an extension: not a fault of the site */
  await rejected(p, 'Failed to fetch', 'TypeError'); await p.waitForTimeout(200); assert.equal(await p.locator('[data-fault]').count(), 0); assert.equal((await rows()).length, 3);
  /* the database: the code only, and a refusal is not a fault */
  await p.evaluate(() => { const E = window.MosditErrors; E.server({ code: '57014', message: 'Dana' }); E.server({ code: '42501', message: 'x' }); E.server({ code: 'PGRST202' }); E.server({ code: 'invalid_credentials' }); });
  await until(4); assert.ok((await rows()).some(r => r.place === 'db:57014' && r.message === 'Database error')); await c.close();
});

test('the admin: by screen and version, a line on the dashboard, and a user sees none of it', async () => {
  await S.server.root.query("delete from public.client_errors; insert into public.client_errors(id,version,screen,place,message,hits,last_at) values ('a','1.0','vat','v.js:1:1','TypeError: x',7,'2026-12-20'),('b','99.1','cohort','c.js:1:1','TypeError: y',2,'2026-12-24 07:00+02'),('c','99.1','cohort','db:57014','Database error',3,'2026-12-24 08:00+02')");
  const admin = async () => Object.assign(await S.server.addUser({ role: 'admin' }, { full_name: 'מנהל לדוגמה' }), { admin: true });
  for (const size of [{}, PHONE]) {
    const c = await S.context(size), p = await S.signIn(c, await admin()); await S.show(p, 'dashboard'); await p.waitForSelector('[data-faults]');
    assert.match(await p.locator('[data-faults]').innerText(), /במסך אחד/); await p.click('[data-faults] a'); await p.waitForSelector('#elist table');
    const first = await p.locator('#elist tbody').first().innerText(); assert.match(first, /שנתונים[\s\S]*99\.1[\s\S]*5 פעמים[\s\S]*2[\s\S]*1\.0[\s\S]*7 פעמים/);
    assert.ok(await wide(p) <= 0); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/errors-${size.isMobile ? 'phone' : 'computer'}.png` });
    await p.click('#elist summary'); assert.match(await p.locator('#elist details').innerText(), /שגיאה במסד הנתונים/);
    if (size.isMobile) { await p.click('#eclear'); await p.locator('#main button', { hasText: /^(מחיקה|כן)/ }).first().click(); await p.waitForSelector('text=אין תקלות רשומות'); assert.equal((await rows()).length, 0); }
    await c.close();
  }
  const c = await S.context({}), p = await S.signIn(c, await S.server.addUser({ modules: mods })); await S.show(p, 'errors'); assert.match(await p.locator('#main').innerText(), /אין לך הרשאה/); await c.close();
});

test('nothing else went wrong in the browser', () => { S.problems.splice(0, S.problems.length, ...S.problems.filter(x => !MADE.test(x))); S.clean(); });

test('a name in any kind of quotes, or in an address, never leaves the browser', async () => {
  await S.server.root.query('delete from public.client_errors');
  const c = await S.context({}), p = await S.signIn(c, await S.server.addUser({ modules: mods })); await S.show(p, 'vat');
  await rejected(p, 'Bad value “Dana Cohen”', 'TypeError'); await rejected(p, 'Bad address /x?name=Dana&n=1 here', 'TypeError'); await until(2);
  assert.deepEqual((await rows()).map(r => r.message).sort(), ['TypeError: Bad address /x~ here', 'TypeError: Bad value ~']);
  await c.close();
});
