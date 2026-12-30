/* The keyboard and a screen reader on the sample institution: what a check of the marks on the page (axe) does not see.
   Where the focus goes after a press, whether the wrong field gets it, and names that tell apart what repeats. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');

let S, p;
before(async () => {
  S = await H.open(); const c = await S.context();
  p = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 1, institutions: [], license_until: '2099-01-01' }));
  await p.goto(S.HOME + '?demo=1#dashboard'); await p.waitForSelector('.demobar'); await p.waitForSelector('#main h1');
  await S.show(p, 'institution'); await p.click('[data-body="i:900001"]'); await p.waitForSelector('.ipan');
});
after(async () => { if (S) { const bad = S.problems; await S.stop(); assert.deepEqual([...new Set(bad)], []); } });

test('a saved calculation can be moved to another body: with the keyboard, and with the mouse', async () => {
  for (const how of ['keyboard', 'mouse']) {
    await S.show(p, 'loan'); const b = p.locator('#hist [data-assign]').first();
    if (how === 'mouse') await b.click(); else { await b.focus(); await p.keyboard.press('Enter'); }
    await p.waitForSelector('.assign select', { timeout: 3000 });
    assert.ok(await p.evaluate(() => !!document.activeElement.closest('.assign')), how + ': the focus is in the choice'); assert.equal(await p.locator('.opened').count(), 0, how + ': the calculation was not opened');
  }
  await p.selectOption('.assign [data-k=year]', { index: 1 }); const year = await p.$eval('.assign [data-k=year]', e => e.selectedOptions[0].textContent);
  await p.focus('.assign button'); await p.keyboard.press('Enter'); await p.waitForFunction(y => !document.querySelector('.assign') && document.querySelector('#hist').innerText.includes(y), year);
  /* the words beside it still open the calculation */
  await p.click('#hist .t[data-open]', { position: { x: 5, y: 5 } }); await p.waitForSelector('.opened');
});

/* every name that a screen reader says, without the ones that are written once */
const twice = () => p.evaluate(() => {
  const by = {}, name = e => (e.getAttribute('aria-label') || (e.labels && e.labels.length ? [...e.labels].map(l => [...l.childNodes].filter(n => !n.contains(e)).map(n => n.textContent).join(' ')).join(' ') : e.matches('input,select,textarea') ? '' : e.textContent)).replace(/\s+/g, ' ').trim();
  document.querySelectorAll('#main details').forEach(d => { d.open = true; });
  for (const e of document.querySelectorAll('#main :is(button,input:not([type=radio]),select,textarea,summary)')) if (e.checkVisibility()) (by[e.tagName + ' ' + name(e)] = by[e.tagName + ' ' + name(e)] || []).push(e);
  return Object.entries(by).filter(([k, l]) => l.length > 1 || / $/.test(k)).map(([k, l]) => k + ' x' + l.length);
});
const tab = async t => { await p.locator('#main .btabs button', { hasText: t }).first().click(); await S.settle(p); };
const place = () => p.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return { id: e.id, tag: e.tagName, k: e.dataset.k, seen: r.bottom > 0 && r.top < innerHeight }; });
const enter = async l => { await l.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(150); };

test('no two buttons or fields of a screen have the same name', async () => {
  for (const [id, ...tabs] of [['dashboard'], ['orgbudget'], ['salary'], ['mitar'], ['expenses', 'הוצאות', 'מחכה'], ['upkeep', 'קריאות'], ['cash', 'חשבונות', 'צפוי', 'התחייבויות'], ['parents', 'חיובים'], ['absence', 'הגדרות'], ['timetable', 'הגדרות'], ['monthly', 'דוח']]) {
    await S.show(p, id); for (const t of tabs.length ? tabs : ['']) { if (t) await tab(t); assert.deepEqual(await twice(), [], id + ' ' + t); }
  }
});
test('an empty form says what is missing, and the focus goes to that field', async () => {
  for (const [id, t, form, field] of [['dashboard', '', '.win.on .tadd', ''], ['cash', 'צפוי', '#cp', 'cam'], ['funds', 'הקופות', '#ln', 'lname'], ['parents', 'חיובים', '#cf', 'cn'], ['parents', 'תשלומים', '#yf', 'ya'], ['absence', 'מי חסר', '#af0', 'aw'], ['absence', 'הגדרות', '#xf', 'xn'], ['absence', 'הגדרות', '#vf0', 'v1'], ['payments', 'ספקים', '#sf', ''], ['monthly', 'סגירת', '#mcf', 'mcn']]) {
    await S.show(p, id); if (t) await tab(t); await p.evaluate(() => { document.querySelector('#toast').textContent = ''; });
    await enter(p.locator(`#main ${form} button:is([type=submit],:not([type]))`).first()); const at = await place();
    assert.equal(at.tag === 'SELECT' ? 'INPUT' : at.tag, 'INPUT', id + form); if (field) assert.equal(at.id, field, id + form); assert.ok(at.seen, id + form);
    assert.ok(await p.evaluate(f => [...document.querySelectorAll('#toast,#main [role=status],#main [role=alert]')].some(e => e.textContent.trim() && (e.id === 'toast' || document.querySelector('#main ' + f).parentElement.contains(e))), form), id + form + ' says why');
  }
});
test('choosing a section: closing the list with Esc goes back to the button', async () => {
  await S.show(p, 'banktrial'); await p.evaluate(() => document.querySelectorAll('#main details').forEach(d => { d.open = true; }));
  const b = p.locator('#main [data-k]').first(), id = await b.getAttribute('id'); await enter(b); await p.waitForSelector('dialog[open]');
  assert.ok(await p.evaluate(() => document.querySelector('dialog[open]').contains(document.activeElement))); await p.keyboard.press('Escape'); await p.waitForSelector('dialog', { state: 'detached' }); assert.equal((await place()).id, id);
});
test('the window follows the focus when a press moves it out of sight', async () => {
  await S.show(p, 'cash'); await tab('התחייבויות'); await enter(p.locator('#main tr button', { hasText: 'עריכה' }).last()); let at = await place(); assert.equal(at.id, 'kn'); assert.ok(at.seen);
  await S.show(p, 'scenarios'); await enter(p.locator('#sa')); at = await place(); assert.equal(at.tag, 'INPUT'); assert.ok(at.seen);
  /* but a page that was scrolled by hand stays where it was put */
  await S.show(p, 'cash'); await tab('התחייבויות'); await p.focus('#main h2, #main button'); await p.mouse.move(600, 500); await p.mouse.wheel(0, 700);
  const y = await p.evaluate(async () => { for (let was = -1; was !== scrollY;) { was = scrollY; await new Promise(r => setTimeout(r, 200)); } return scrollY; });   // Safari's engine is still gliding after the wheel stopped
  await p.evaluate(() => document.querySelector('#main').append(document.createElement('i'))); await p.waitForTimeout(150); assert.equal(await p.evaluate(() => scrollY), y);
});
