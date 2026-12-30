/* What was typed and not saved: it waits on the screen, or leaving asks first (M-220). All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const own = { amuta: '580000008', amuta_name: 'עמותה לדוגמה' }, KEY = 'mosdit-typed';
let S, C, p, user, all;
const stored = q => q.evaluate(k => sessionStorage.getItem(k), KEY), note = q => q.locator('[data-draft]');
const go = async (q, id) => { await S.show(q, id); }, hash = q => q.evaluate(() => location.hash);
/* the answer to the browser's own question on closing or refreshing, and whether it was asked */
const refresh = async q => { let asked = false; const f = d => { asked = d.type() === 'beforeunload'; d.accept(); }; q.once('dialog', f); await q.reload(); q.off('dialog', f); await q.waitForSelector('#main h1'); await S.settle(q); return asked; };
const link = (q, id) => q.evaluate(h => { location.hash = h; }, id);

before(async () => {
  S = await H.open(); C = await S.context(); all = await H.modules(S.server);
  user = await S.server.addUser({ modules: all, max_institutions: 2, institutions: [{ code: '111111', name: 'מוסד א', ...own }, { code: '222222', name: 'מוסד ב', ...own }] });
  await H.organisation(S.server, user, ['expenses', 'upkeep']);
  p = await S.signIn(C, user);
});
after(async () => { if (S) await S.stop(); });

test('a calculator keeps what was typed: another screen, a refresh, and starting again', async () => {
  await go(p, 'staff'); await p.fill('[data-i="0"][data-c=n]', 'מוסד לדוגמה'); await p.fill('[data-i="0"][data-c=h]', '20'); await p.fill('[data-i="0"][data-c=s]', '0.5');
  const out = await p.locator('#sbig').innerText(); assert.notEqual(out, '—');
  await go(p, 'vat'); assert.equal(await note(p).count(), 0); await go(p, 'staff');
  assert.equal(await p.inputValue('[data-i="0"][data-c=n]'), 'מוסד לדוגמה'); assert.equal(await p.locator('#sbig').innerText(), out); assert.equal(await note(p).count(), 1);
  assert.equal(await refresh(p), true, 'the browser asks before the page is closed');
  assert.equal(await p.inputValue('[data-i="0"][data-c=h]'), '20'); assert.equal(await p.locator('#sbig').innerText(), out);
  await note(p).locator('button').click(); await p.locator('.ask .btn').first().click(); await S.settle(p);
  assert.equal(await p.inputValue('[data-i="0"][data-c=h]'), ''); assert.equal(await stored(p), null); assert.equal(await refresh(p), false);
});

test('saving ends it, and a saved calculation opened over typing gives the way back', async () => {
  await go(p, 'loan'); await p.fill('#lp', '100000'); await p.fill('#ln', '12'); await p.waitForTimeout(30); assert.ok(await stored(p));
  await p.click('#ls'); await p.waitForSelector('.hist [data-open]'); assert.equal(await stored(p), null);
  await go(p, 'vat'); await go(p, 'loan'); assert.equal(await p.inputValue('#lp'), '');
  await p.fill('#lp', '777'); await p.waitForTimeout(30); await p.click('.hist [data-open]'); await S.settle(p);
  assert.equal(await p.inputValue('#lp'), '100000'); assert.ok((await note(p).innerText()).includes('לפני הפתיחה'));
  await note(p).locator('button').click(); await S.settle(p); assert.equal(await p.inputValue('#lp'), '777');
  assert.equal(await refresh(p), false, 'a quick calculator does not ask when the page is closed'); assert.equal(await p.inputValue('#lp'), '777');
  await p.evaluate(() => MosditDrafts.saved('loan'));
});

test('tables that are not plain fields come back too', async () => {
  await go(p, 'tln'); await p.fill('[data-i="0"][data-e="0"]', '15:00'); await p.fill('[data-i="0"][data-k=p]', '25'); await p.waitForTimeout(30);
  await go(p, 'dates'); await go(p, 'tln'); assert.equal(await p.inputValue('[data-i="0"][data-e="0"]'), '15:00'); assert.equal(await p.inputValue('[data-i="0"][data-k=p]'), '25');
  await p.evaluate(() => MosditDrafts.saved('tln'));
  await go(p, 'ofek'); await p.fill('#ot [data-k=name]', 'מורה בדוי'); await p.fill('#ot [data-k=sen]', '7'); await p.waitForTimeout(30);
  await go(p, 'dates'); await go(p, 'ofek'); assert.equal(await p.inputValue('#ot [data-k=name]'), 'מורה בדוי');
  assert.ok(!(await stored(p)).includes('מורה בדוי'), 'a name stays in memory');
  await refresh(p); assert.equal(await p.inputValue('#ot [data-k=sen]'), '7'); assert.equal(await p.inputValue('#ot [data-k=name]'), '');
  await p.evaluate(() => MosditDrafts.saved('ofek'));
});

test('names and identity numbers of workers are never kept, so leaving asks', async () => {
  await go(p, 'vacation'); await p.fill('[data-v="0"][data-k=name]', 'חנוכה'); await p.click('[data-tab=report]');
  await p.fill('[data-w="0"][data-k=name]', 'עובד בדוי'); await p.fill('[data-w="0"][data-k=id]', '000000018'); await p.waitForTimeout(30);
  assert.ok(!/עובד בדוי|000000018/.test(await stored(p)));
  await link(p, 'vat'); await p.waitForSelector('dialog.sure'); assert.equal(await hash(p), '#vacation');
  await p.locator('dialog.sure .btn').first().click(); assert.equal(await p.inputValue('[data-w="0"][data-k=name]'), 'עובד בדוי');
  await link(p, 'vat'); await p.locator('dialog.sure .danger').click(); await p.waitForSelector('#va'); assert.equal(await hash(p), '#vat');
  await go(p, 'vacation'); assert.equal(await p.locator('[data-tab=report]').getAttribute('aria-pressed'), 'true'); assert.equal(await p.inputValue('[data-w="0"][data-k=name]'), '');
  await p.click('[data-tab=plan]'); assert.equal(await p.inputValue('[data-v="0"][data-k=name]'), 'חנוכה'); await p.evaluate(() => MosditDrafts.saved('vacation'));
});

test('a new request waits with its items, and is gone after it was sent', async () => {
  await go(p, 'upkeep'); await p.click('[data-t=order]'); await p.fill('#fi [data-c=name]', 'שולחנות'); await p.click('#fia'); await p.fill('#fi [data-i="1"][data-c=name]', 'כיסאות'); await p.fill('#fn', 'חשבון 12-345-6789012');
  await p.waitForTimeout(30); assert.ok(!(await stored(p)).includes('6789012'), 'a long number stays in memory');
  await go(p, 'vat'); await go(p, 'upkeep'); await p.click('[data-t=order]');
  assert.equal(await p.inputValue('#fi [data-i="1"][data-c=name]'), 'כיסאות'); assert.equal(await p.inputValue('#fn'), 'חשבון 12-345-6789012');
  await p.fill('#fn', ''); await p.click('#rf [type=submit]'); await p.waitForFunction(() => !document.querySelector('[data-draft]') && document.querySelector('#rl').innerText.includes('שולחנות'));
  assert.equal(await stored(p), null); assert.equal(await p.inputValue('#fi [data-c=name]'), '');
});

test('a form that is not kept: a link, the back button and a choice of institution ask first', async () => {
  await go(p, 'dashboard'); await go(p, 'cash'); await p.click('[data-ct=bank]'); await p.fill('#can', 'חשבון בדוי'); assert.equal(await stored(p), null);
  await p.goBack(); await p.waitForSelector('dialog.sure'); assert.equal(await hash(p), '#cash'); await p.locator('dialog.sure .btn').first().click(); assert.equal(await p.inputValue('#can'), 'חשבון בדוי');
  await S.body(p, 'i:222222'); await p.waitForSelector('dialog.sure'); await p.keyboard.press('Escape'); await p.waitForSelector('dialog.sure', { state: 'detached' });
  assert.equal(await p.getAttribute('#ctxBody', 'value'), ''); assert.equal(await p.inputValue('#can'), 'חשבון בדוי');
  await S.body(p, 'i:222222'); await p.locator('dialog.sure .danger').click(); await S.settle(p); assert.equal(await p.getAttribute('#ctxBody', 'value'), 'i:222222');
  /* what was sent does not ask */
  await p.click('[data-ct=bank]'); await p.fill('#can', 'חשבון בדוי'); await p.click('#ca [type=submit]'); await S.settle(p); await go(p, 'vat'); assert.equal(await p.locator('dialog').count(), 0);
  assert.equal(await refresh(p), false);
});

test('a personal topic: the form waits, and creating it does not ask', async () => {
  await go(p, 'new-topic'); await p.fill('#nn', 'נושא בדוי'); await go(p, 'vat'); await go(p, 'new-topic'); assert.equal(await p.inputValue('#nn'), 'נושא בדוי');
  await p.click('#nf [type=submit]'); await p.waitForSelector('#cb'); assert.equal(await stored(p), null); assert.equal(await p.locator('dialog').count(), 0);
});

test('another part of the same screen: an open form asks first, and nothing else does', async () => {
  const dlg = p.locator('dialog.sure'), tab = k => p.locator(`#main [data-ct=${k}]`), on = k => tab(k).getAttribute('aria-pressed');
  await go(p, 'cash'); await tab('bank').click(); await tab('plan').click(); assert.equal(await dlg.count(), 0, 'an empty form');
  await tab('bank').click(); await p.fill('#can', 'חשבון חדש'); await tab('plan').click();
  assert.match(await dlg.innerText(), /בחלק הזה של המסך/); assert.equal(await on('bank'), 'true');
  await dlg.locator('.btn').first().click(); assert.equal(await p.inputValue('#can'), 'חשבון חדש'); assert.equal(await p.evaluate(() => document.activeElement.dataset.ct), 'plan');
  await tab('bank').click(); assert.equal(await dlg.count(), 0); assert.equal(await p.inputValue('#can'), 'חשבון חדש', 'the part that is open already');
  await tab('plan').click(); await dlg.locator('.danger').click(); await p.waitForSelector('[data-ct=plan][aria-pressed=true]'); await tab('bank').click(); assert.equal(await p.inputValue('#can'), '');
  await p.fill('#can', 'חשבון שנשמר'); await p.click('#ca button[type=submit]'); await S.settle(p); await tab('plan').click(); assert.equal(await dlg.count(), 0, 'after it was saved');
  /* a form that waits by itself is not asked about */
  await go(p, 'expenses'); await p.locator('#main .btabs button').nth(1).click(); await p.locator('#rf input:not([type=file]):not([type=date]):visible').first().fill('בקשה'); await p.locator('#main .btabs button').first().click(); assert.equal(await dlg.count(), 0);
});

test('staying, and at once another link: asked again, and never moved or stuck in silence', async () => {
  const dlg = p.locator('dialog.sure');
  await go(p, 'cash'); await p.locator('#main [data-ct=bank]').click(); await p.fill('#can', 'חשבון מהיר'); await p.evaluate(() => { location.hash = 'vat'; }); await dlg.waitFor();
  /* the click on "stay" and the next link, with nothing in between */
  for (const next of ['loan', 'dates']) { await p.evaluate(h => { document.querySelector('dialog.sure .btn').click(); location.hash = h; }, next); await dlg.waitFor(); await S.settle(p); assert.equal(await dlg.count(), 1); assert.equal(await hash(p), '#cash'); }
  /* the same with a tab, and after Escape */
  await p.evaluate(() => { document.querySelector('dialog.sure .btn').click(); document.querySelector('#main [data-ct=plan]').click(); }); assert.match(await dlg.innerText(), /בחלק הזה של המסך/);
  await p.keyboard.press('Escape'); await p.evaluate(() => { location.hash = 'vat'; }); await dlg.waitFor(); assert.equal(await p.inputValue('#can'), 'חשבון מהיר');
  await dlg.locator('.danger').click(); await p.waitForSelector('#va'); assert.equal(await dlg.count(), 0); assert.equal(await hash(p), '#vat');
});

test('a calculator says for which institution it was typed', async () => {
  await go(p, 'salary'); await p.fill('#gr', '10000'); await S.body(p, 'i:111111'); assert.equal(await p.inputValue('#gr'), '10000');
  await p.waitForTimeout(30); await go(p, 'vat'); await S.body(p, 'i:222222'); await go(p, 'salary'); assert.ok((await note(p).innerText()).includes('מוסד'));
});

test('the strength form is not touched', async () => {
  await go(p, 'strength'); await p.locator('#main .calc input:not([type=file])').first().fill('גוף בדוי'); await p.waitForTimeout(30); assert.ok(!(await stored(p) || '').includes('גוף בדוי'));
  await go(p, 'vat'); assert.equal(await p.locator('dialog').count(), 0);
});

test('signing out removes everything, and another user in the same tab gets nothing', async () => {
  assert.ok(await stored(p)); const left = await stored(p);
  await p.click('#logout'); await p.waitForSelector('#v-login:not([hidden])'); assert.equal(await stored(p), null);
  await p.evaluate(([k, v]) => sessionStorage.setItem(k, v), [KEY, left]); await p.reload(); await p.waitForFunction(() => window.turnstile && window.turnstile.o);
  await p.waitForFunction(k => sessionStorage.getItem(k) === null, KEY);
  await p.evaluate(([k, v]) => sessionStorage.setItem(k, v), [KEY, left]);
  const other = await S.server.addUser({ modules: all, institutions: [] }), q = await S.signIn(await S.context(), other);
  await q.evaluate(([k, v]) => sessionStorage.setItem(k, v), [KEY, left]); await q.reload(); await q.waitForSelector('#main h1'); await S.show(q, 'salary');
  assert.equal(await q.inputValue('#gr'), ''); assert.equal(await stored(q), null);
});

test('another account signed in from another tab, without a sign-out: nothing of the first one stays on the screen', async () => {
  const mods = await H.modules(S.server), one = await S.server.addUser({ modules: mods }), two = await S.server.addUser({ modules: mods });
  await S.server.root.query("insert into public.items(user_id,key,kind,data,ts) values ($1,'c1','calc','{\"topic\":\"vat\",\"label\":\"חישוב של הראשון\",\"value\":\"5\"}',1)", [one.id]);
  const c = await S.context({ realClock: true }), p = await S.signIn(c, one), other = await S.signIn(await S.context({ realClock: true }), two);
  await S.show(p, 'dashboard'); assert.ok(await p.getByText('חישוב של הראשון').count());
  const pass = await other.evaluate(() => Object.entries(localStorage).filter(x => /^sb-/.test(x[0])));
  const tab = await c.newPage(); await tab.goto(S.HOME); await S.loaded(tab); await tab.evaluate(l => l.forEach(([k, v]) => localStorage.setItem(k, v)), pass);
  await p.waitForFunction(m => document.querySelector('#whoName').textContent === m && !document.querySelector('#app').hidden && document.querySelector('#main h1'), two.email);
  assert.equal(await p.getByText('חישוב של הראשון').count(), 0);
});
test('no errors, and no request to another site', () => S.clean());
