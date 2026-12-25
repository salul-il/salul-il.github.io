/* Lists of the size of a real institution (M-215): a list with hundreds of lines opens without asking the browser about each
   line, and a search in 600 pupils is drawn when the typing stops and not at every letter. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');

let S, c, p;
before(async () => {
  S = await H.open(); const q = (t, v) => S.server.root.query(t, v), mods = await H.modules(S.server), user = await S.server.addUser({ modules: mods, max_institutions: 1, institutions: [{ code: '900001', name: 'מוסד לדוגמה' }] }, { full_name: 'משתמש לדוגמה' });
  await H.organisation(S.server, user, mods); const org = (await q('select org_id from public.org_members where user_id=$1', [user.id])).rows[0].org_id;
  await q(`insert into public.org_requests(org_id,kind,status,rev,amount,data,created_by,changed_by,created_at,updated_at) select $1,'expense',case when j%2=0 then 'recorded' else 'submitted' end,1,100+j,
    jsonb_build_object('title','קנייה '||j,'supplier','ספק '||j%20,'doc_kind','invoice','doc_no','N'||j),$2,$2,now()-(j||' minutes')::interval,now()-(j||' minutes')::interval from generate_series(1,400) j`, [org, user.id]);
  c = await S.context(); p = await S.signIn(c, user);
});
after(async () => { if (S) await S.stop(); });

test('hundreds of expenses: the lines that are out of sight are not laid out one by one', async () => {
  await S.show(p, 'expenses');
  await p.evaluate(() => { window.asked_ = 0; for (const k of ['getClientRects', 'getBoundingClientRect']) { const real = Element.prototype[k]; Element.prototype[k] = function () { if (this.closest('.ulist.long')) window.asked_++; return real.call(this); }; } });
  await p.click('[data-t=expense]'); await S.settle(p); assert.equal(await p.locator('#rl .urow').count(), 400);
  assert.ok(await p.evaluate(() => window.asked_) < 10, 'the browser was asked about every line');
});

test('in such a list the focus still goes to the same button, and not to one inside a closed part', async () => {
  const state = () => p.evaluate(() => { const e = document.activeElement; return [e.tagName, e.closest('.urow') ? e.closest('.urow').dataset.r : '', !!e.closest('details:not([open])')]; });
  const first = p.locator('#rl .urow summary').first(); await first.focus(); const [, id] = await state();
  /* the list is drawn again, as after an action */
  await p.evaluate(() => { const l = document.querySelector('#rl'); l.innerHTML = l.innerHTML; }); await S.settle(p);
  const now = await state(); assert.equal(now[0], 'SUMMARY'); assert.equal(now[1], id);
  await p.evaluate(() => document.querySelectorAll('#rl .urow summary')[5].focus()); const want = await state();
  await p.evaluate(() => { const l = document.querySelector('#rl'); l.innerHTML = l.innerHTML; }); await S.settle(p); assert.deepEqual(await state(), want);
});

test('a search in 600 pupils: the letters are not held up, and the table is right when the typing stops', async () => {
  const L = 'אבגדהוזחטיכלמנסעפצקרשת', id = n => { const s = String(10000000 + n * 37); let t = 0; for (let i = 0; i < 8; i++) { const d = +s[i] * (i % 2 + 1); t += d > 9 ? d - 9 : d; } return s + (10 - t % 10) % 10; };
  const rows = [['מספר זהות', 'שם משפחה', 'שם פרטי', 'כיתה', 'תאריך כניסה'], ...Array.from({ length: 600 }, (_, i) => [id(i), 'דוגמה' + L[i % 22] + L[i / 22 | 0], 'תלמיד', 'אבגדהו'[i % 6] + (1 + i % 3), '1.9.2026'])];
  await S.show(p, 'students'); await p.setInputFiles('#sx', { name: 'תלמידים.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.join(',')).join('\r\n')) }); await p.click('#iy'); await p.waitForSelector('#sl table');
  const search = async (sel, list, text) => {
    await p.evaluate(list => { window.drawn_ = 0; new MutationObserver(() => window.drawn_++).observe(document.querySelector(list), { childList: true }); }, list);
    await p.evaluate(([sel, text]) => { const e = document.querySelector(sel); e.focus(); for (const ch of text) { e.value += ch; e.dispatchEvent(new Event('input', { bubbles: true })); } }, [sel, text]);
    await S.settle(p); await p.waitForFunction(() => window.drawn_ > 0); assert.equal(await p.evaluate(() => window.drawn_), 1); assert.equal(await p.locator(list + ' tbody tr').count(), 1);
    assert.match(await p.locator(list).innerText(), new RegExp(text)); assert.equal(await p.evaluate(() => document.activeElement.id), sel.slice(1));
  };
  await search('#fq', '#sl', 'דוגמהגב'); await p.locator('[data-st]', { hasText: 'כרטיסים' }).click(); await S.settle(p); await search('#kw', '#kl', 'דוגמהדא');
});

test('nothing failed in the browser', async () => { await c.close(); S.clean(); });
