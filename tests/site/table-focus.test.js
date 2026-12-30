/* Wide tables (acceptance of 1.47): a field reached with the keyboard is not left behind the column of actions, the reform of a job is
   readable, and a request on a phone has no stray line. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, u;
before(async () => { S = await H.open(); u = await S.server.addUser({ modules: await H.modules(S.server) }); await H.organisation(S.server, u, ['expenses', 'upkeep']); });
after(() => S && S.stop());
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true };

for (const [name, o] of [['phone', phone], ['computer', {}]]) test(`${name}: a field that got the focus is not covered`, async () => {
  const c = await S.context(o), p = await S.signIn(c, u); let seen = 0;
  for (const [id, tab] of [['ofek'], ['vacation', 1], ['vacation', 2]]) {
    await S.show(p, id); if (tab) { await p.locator('#main .btabs button:visible').nth(tab).click(); await S.settle(p); }
    /* with the Tab key, as a person does it */
    const bad = { n: 0, bad: [] }, row = '#main .scroll table:has(thead th:last-child>.vh) tbody tr';
    await p.locator(row + ' td:not(:last-child) :is(input,select)').first().focus();
    for (let i = 0; i < 40; i++) {
      const x = await p.evaluate(async row => { const e = document.activeElement, r = e.closest(row); if (!r || r !== document.querySelector(row) || e.closest('td') === r.lastElementChild) return null;
        const frame = () => new Promise(k => requestAnimationFrame(() => requestAnimationFrame(k))); await frame(); await frame();
        const a = e.getBoundingClientRect(), b = r.lastElementChild.getBoundingClientRect();
        return { name: e.getAttribute('aria-label') || e.outerHTML.slice(0, 60), covered: Math.round(Math.min(a.right, b.right) - Math.max(a.left, b.left)) }; }, row);
      if (!x) break; bad.n++; if (x.covered > 2) bad.bad.push(x.name + ' ' + x.covered); await p.keyboard.press('Tab');
    }
    seen += bad.n; assert.deepEqual(bad.bad, [], id + ' ' + (tab || 0));
  }
  assert.ok(seen > 10, 'only ' + seen + ' fields'); await c.close();
});

test('the reform that was chosen is read in full, and the table still fits a computer', async () => {
  const c = await S.context(), p = await S.signIn(c, u); await S.show(p, 'staff');
  const x = await p.evaluate(() => { const s = document.querySelector('[data-i="0"][data-c="r"]'), t = document.createElement('span'), b = s.closest('.scroll'), cs = getComputedStyle(s); t.textContent = s.options[0].text; t.style.font = cs.font; document.body.append(t);
    const need = t.getBoundingClientRect().width; t.remove(); return { need, room: s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), side: b.scrollWidth - b.clientWidth }; });
  assert.ok(x.room >= x.need - 1, JSON.stringify(x)); assert.ok(x.side <= 1, JSON.stringify(x)); await c.close();
});

test('phone: no line beside the button that removes an item of a request', async () => {
  const c = await S.context(phone), p = await S.signIn(c, u); await S.show(p, 'expenses');
  assert.equal(await p.locator('.rqi td:last-child').first().evaluate(e => getComputedStyle(e).boxShadow), 'none'); await c.close();
});
test('no errors', () => S.clean());
