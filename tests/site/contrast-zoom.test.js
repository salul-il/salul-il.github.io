/* High contrast themes and a large zoom. With a contrast theme (Windows) the browser replaces every colour, so the chosen
   item, the result and the focus have to show without a background of ours. A zoom of 400% on a computer leaves a window of
   320 by 256 pixels, and there nothing may stay stuck over the content. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const SYSTEM = ['dashboard', 'account', 'backup', 'calendar', 'help', 'cat-fin'];

let S, user;
before(async () => {
  S = await H.open();
  user = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] }, { full_name: 'משתמש לדוגמה' });
});
after(async () => { if (S) await S.stop(); });

for (const colorScheme of ['dark', 'light']) test('high contrast, ' + colorScheme, { skip: H.BROWSER === 'webkit' && 'Safari has no contrast themes' }, async () => {
  const c = await S.context({ viewport: { width: 1366, height: 900 }, forcedColors: 'active', colorScheme }), p = await S.signIn(c, user), bad = {};
  for (const id of [...SYSTEM, ...await H.topics(p)]) {
    await S.show(p, id);
    const f = await p.evaluate(() => {
      const out = [], css = e => getComputedStyle(e), seen = e => e.offsetParent !== null;
      for (const e of document.querySelectorAll('nav [aria-current],#main .seg [aria-pressed=true]')) {
        const other = [...e.parentElement.children].find(x => x !== e && x.tagName === e.tagName && seen(x));
        if (seen(e) && other && css(e).backgroundColor === css(other).backgroundColor) out.push('the chosen item looks like the others: ' + e.innerText);
      }
      for (const e of document.querySelectorAll('nav a:not([aria-current])')) if (seen(e) && css(e).borderInlineStartColor !== css(document.body).backgroundColor) { out.push('every item of the menu has the mark of the chosen one'); break; }
      for (const e of document.querySelectorAll('#main .res')) if (seen(e) && !parseFloat(css(e).borderTopWidth)) out.push('the result has no edge');
      return out;
    });
    if (f.length) bad[id] = f;
  }
  await S.show(p, 'loan'); await p.focus('#lp');
  const ring = await p.$eval('#lp', e => { const s = getComputedStyle(e); return [parseFloat(s.outlineWidth), s.outlineStyle, s.outlineColor !== getComputedStyle(document.body).backgroundColor]; });
  await c.close(); assert.deepEqual(ring, [3, 'solid', true]); assert.deepEqual(bad, {});
});

test('a zoom of 400%', async () => {
  const c = await S.context({ viewport: { width: 320, height: 256 } }), p = await S.signIn(c, user), bad = {};
  for (const id of [...SYSTEM, ...await H.topics(p)]) {
    await S.show(p, id); await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await S.settle(p);
    const f = await p.evaluate(() => {
      const out = [], d = document.documentElement;
      if (d.scrollWidth > d.clientWidth) out.push(`scrolls sideways by ${d.scrollWidth - d.clientWidth} pixels`);
      for (const e of document.querySelectorAll('.top,#main *')) if (e.offsetHeight > innerHeight * .4 && ['sticky', 'fixed'].includes(getComputedStyle(e).position)) out.push('stuck over the content: ' + (e.id || e.className));
      return out;
    });
    if (f.length) bad[id] = f;
  }
  await c.close(); assert.deepEqual(bad, {});
});
/* text alone twice as large, as some phones and browsers allow, without a zoom of the page */
test('text of 200% on a phone', async () => {
  const c = await S.context({ viewport: { width: 390, height: 844 } }), p = await S.signIn(c, user), bad = {};
  await p.evaluate(() => {
    const walk = list => { for (const r of list) { if (r.style && r.style.fontSize) r.style.fontSize = r.style.fontSize.replace(/([\d.]+)(px|vw)/g, (_, n, u) => n * 2 + u); if (r.cssRules) walk(r.cssRules); } };
    for (const x of document.styleSheets) walk(x.cssRules);
  });
  assert.equal(await p.evaluate(() => getComputedStyle(document.body).fontSize), '33px');
  const look = async name => { const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (over > 0) bad[name] = `scrolls sideways by ${over} pixels`; };
  for (const id of [...SYSTEM, ...await H.topics(p)]) {
    await S.show(p, id); await look(id); const tabs = p.locator('#main .btabs button:visible');
    for (let i = 1; i < await tabs.count(); i++) { await tabs.nth(i).evaluate(b => b.click()); await S.settle(p); await look(`${id}, part ${i + 1}`); }
  }
  await c.close(); assert.deepEqual(bad, {});
});
test('no errors, and no request to another site', () => S.clean());
