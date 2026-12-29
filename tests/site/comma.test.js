/* Agorot are typed with a point. 1234,50 is neither changed to 1234.50 nor read as 123,450: the field says so, nothing is counted or saved until it is
   corrected, and a file that holds such an amount does not enter it. 1,234 and 1,234.50 are read as always. All the data is invented */
'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), H = require('./harness.js');
let S, C, p;
before(async () => { S = await H.open(); C = await S.context(); const mods = await H.modules(S.server), u = await S.server.addUser({ modules: mods }); if (H.organisation) await H.organisation(S.server, u, mods); p = await S.signIn(C, u); });
after(async () => { if (S) await S.stop(); });

/* the message under the field that the person stands in, with what the field holds */
const field = p => p.evaluate(() => { const e = document.activeElement, m = e.nextElementSibling; return { value: e.value, type: e.type, told: m && m.dataset.point ? m.textContent : '', invalid: e.getAttribute('aria-invalid') === 'true' }; });
const write = async (p, sel, text) => { await p.click(sel); await p.press(sel, 'ControlOrMeta+a'); await p.keyboard.type(text); };

test('every number field of every screen: a comma is told, and nothing is counted with it', async () => {
  const seen = [], wrong = [];
  for (const id of (await H.topics(p)).map(h => h.replace('#', ''))) {
    await S.show(p, id);
    const n = await p.evaluate(() => { let i = 0; for (const d of document.querySelectorAll('#main details')) d.open = true; for (const e of document.querySelectorAll('#main input')) if ((e.type === 'number' || e.inputMode === 'decimal') && !e.disabled && !e.readOnly && !e.dataset.check && e.offsetParent) e.dataset.probe = i++; return i; });
    for (let i = 0; i < Math.min(n, 12); i++) {
      const at = `[data-probe="${i}"]`; if (!await p.locator(at).count() || !await p.locator(at).isVisible()) continue;      // the screen drew its fields again
      await write(p, at, '7,5'); await p.evaluate(() => document.activeElement.dispatchEvent(new Event('change', { bubbles: true })));
      const f = await field(p); if (f.value !== '7,5' || !f.invalid || !/עם נקודה: 7\.5$/.test(f.told)) { wrong.push([id, i, f]); continue; }
      if (await p.evaluate(() => /NaN/.test(document.querySelector('#main').innerText))) wrong.push([id, i, 'NaN']);
      await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.type('1,234'); const g = await field(p); if (g.told) wrong.push([id, i, 'thousands', g]);
      await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.type('7.5'); const h = await field(p); if (h.told || h.invalid) wrong.push([id, i, 'corrected', h]);
      seen.push(id);
    }
  }
  assert.deepEqual(wrong, []); assert.ok(seen.length > 60 && new Set(seen).size > 10, `${seen.length} fields in ${new Set(seen).size} screens`);
});

test('payments: a new one, an amount that is changed in the table, and a file', async () => {
  assert.deepEqual(await p.evaluate(() => ['1234,50', '7,5', '0,500', '1.234,50', '1234,567', '12,34,567'].map(v => MosditPayments.agorot(v))), Array(6).fill(NaN));
  assert.deepEqual(await p.evaluate(() => ['1,234', '1,234.50', '1234.50', '₪ 80', '1,234,567.8'].map(v => MosditPayments.agorot(v))), [123400, 123450, 123450, 8000, 123456780]);
  await S.show(p, 'payments'); const file = (name, rows) => ({ name, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(x => `"${x}"`).join(',')).join('\r\n')) });
  await p.click('[data-pt=list]'); await p.setInputFiles('#pbody input[type=file][accept*=csv]', file('suppliers.csv', [['שם מוטב', 'מספר זהות', 'בנק', 'סניף', 'חשבון', 'סכום'], ['ספק ראשון', '580000008', '12', '600', '123456', '1234,50'], ['ספק שני', '123456782', '12', '600', '654321', '1,234.50']]));
  await p.waitForSelector('#iy'); assert.match(await p.innerText('#pbody'), /ספק ראשון: .*סכום לא תקין/); await p.click('#iy'); await p.waitForSelector('#pf');
  const total = () => p.innerText('#pt'); assert.match(await total(), /₪1,234\.50/, 'only the clear amount'); assert.deepEqual(await p.locator('[data-pf=amount]').evaluateAll(l => l.map(e => e.value)), ['1234.50'], 'the other row stays out of the list until the file is corrected');
  await write(p, '#pa', '100,25'); await p.keyboard.press('Enter'); assert.match((await field(p)).told, /100\.25$/); assert.equal(await p.locator('[data-pk]').count(), 1);
  await write(p, '#pa', '100.25'); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.querySelectorAll('[data-pk]').length === 2); assert.match(await total(), /₪1,334\.75/);
  await p.locator('[data-pf=amount]').last().fill('7,5'); assert.match(await total(), /₪1,234\.50/); await p.locator('[data-pf=amount]').last().fill('7.5'); assert.match(await total(), /₪1,242\.00/);
});

test('parents: a charge and a payment', async () => {
  await p.evaluate(async () => { const u = await Backend.uid(); await LocalFiles.setNote(u, 'parents', [{ id: 's', name: 'דוגמה', year: 'תשפ״ז', kids: [{ id: 'k', name: 'תלמיד לדוגמה', cls: 'א', parent: '' }], over: {}, pays: [], charges: [] }]); });
  await S.show(p, 'dashboard'); await p.evaluate(() => MosditParents.reset()); await S.show(p, 'parents');
  await p.click('#main .btabs button:has-text("חיובים")'); await p.fill('#cn', 'חיוב לדוגמה'); await p.fill('#cd', '2026-12-30'); await write(p, '#ca', '1234,50'); await p.keyboard.press('Enter');
  let f = await field(p); assert.equal(f.told, 'לא נקלט. אגורות מקלידים עם נקודה: 1234.50'); assert.equal(f.value, '1234,50'); assert.doesNotMatch(await p.innerText('#main'), /חיוב לדוגמה/);
  await write(p, '#ca', '1,234.50'); assert.equal((await field(p)).told, ''); await p.keyboard.press('Enter');
  await p.waitForFunction(() => /1,234\.50/.test(document.querySelector('#main').innerText));
});

test('cash: an expected amount, and a balance that is saved on leaving the field', async () => {
  await S.show(p, 'cash'); await p.click('#main .btabs button:has-text("חשבונות")'); await p.fill('#can', 'חשבון לדוגמה'); await p.click('#ca button[type=submit]');
  await p.fill('[data-f=date]', '2026-12-20'); await write(p, '[data-f=bal]', '1234,50'); await p.keyboard.press('Tab');
  assert.match(await p.innerText('#main'), /אין עדיין יתרה/); assert.match(await p.innerText('#main .vmsg'), /1234\.50$/); assert.equal(await p.inputValue('[data-f=bal]'), '1234,50');
  await write(p, '[data-f=bal]', '1,234.50'); await p.keyboard.press('Tab'); await p.waitForFunction(() => /1,234\.50/.test(document.querySelector('#main').innerText)); assert.equal(await p.locator('#main .vmsg').count(), 0);
});

test('a calculator with a number field: typed, pasted, and corrected', async () => {
  await S.show(p, 'loan'); const at = '#main input[type=number]'; await p.locator(at).first().evaluate(e => { e.id = e.id || 'one'; }); const id = '#' + await p.locator(at).first().evaluate(e => e.id);
  await write(p, id, '1234,5'); assert.equal((await field(p)).value, '1234,5', 'the comma is not dropped, which made it 12345'); await p.keyboard.press('Tab');
  assert.match(await p.innerText('#main .vmsg'), /1234\.5$/);
  await write(p, id, '1,234'); await p.keyboard.press('Tab'); assert.deepEqual(await p.locator(id).evaluate(e => [e.type, e.value]), ['number', '1234']); assert.equal(await p.locator('#main .vmsg').count(), 0);
  await write(p, id, '1,234.5'); await p.keyboard.press('Tab'); assert.deepEqual(await p.locator(id).evaluate(e => [e.type, e.value]), ['number', '1234.5']);
});

test('a comma that does not come from a key: pasted, or from a phone keyboard that does not name it', async () => {
  await S.show(p, 'loan'); const at = '#lp', is = () => p.locator(at).evaluate(e => [e.type, e.value, (e.nextElementSibling || {}).textContent || '']);
  const paste = t => p.locator(at).evaluate((e, t) => { e.focus(); const d = new DataTransfer(); d.setData('text/plain', t); const ev = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(ev, 'clipboardData', { value: d }); e.dispatchEvent(ev); }, t);
  await p.fill(at, '500'); await paste('1,234.50'); assert.deepEqual(await is(), ['text', '1,234.50', '']); await p.press(at, 'Tab'); assert.deepEqual(await is(), ['number', '1234.50', '']);
  await paste('1234,50'); await p.press(at, 'Tab'); assert.deepEqual(await is(), ['text', '1234,50', 'לא נקלט. אגורות מקלידים עם נקודה: 1234.50']);
  await p.fill(at, '77'); await p.press(at, 'Tab'); assert.deepEqual(await is(), ['number', '77', '']);
  await p.locator(at).evaluate(e => { e.focus(); e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Unidentified', bubbles: true })); e.dispatchEvent(new InputEvent('input', { data: ',', inputType: 'insertText', bubbles: true })); }); assert.deepEqual(await is(), ['text', '77,', '']);
  await p.press(at, 'Tab'); assert.match((await is())[2], /עם נקודה/); await p.fill(at, ''); await p.press(at, 'Tab');
});

test('the notice to an employee: a comma leaves the place empty', async () => {
  const r = await p.evaluate(() => { const card = (c, r) => JSON.stringify(MosditNotice.build({ name: 'עמותה לדוגמה', num: '580000008', addr: 'הדוגמה 1' }, { ...MosditPeople.blank(), name: 'עובד לדוגמה', ...c, r: { ...MosditPeople.blank().r, ...r } }));
    return [card({ gross: '7234,50', scope: '33,3' }, { pen: '6,5', rpen: '7.5' }), card({ gross: '7,234.50', scope: '33.3' }, { pen: '6.5', rpen: '7.5' })]; });
  assert.doesNotMatch(r[0], /NaN|7,?234|723,?450|33|6,5/); assert.match(r[0], /7\.5%/); assert.match(r[1], /7,234\.5 ₪/); assert.match(r[1], /33\.3%/); assert.match(r[1], /"6\.5%"/);
});

test('a request of an expense is not sent', async () => {
  const q = async (...a) => (await S.server.root.query(...a)).rows, org = async (kind, parent) => (await q('insert into public.orgs(kind,parent,name,modules,license_until) values($1,$2,$3,$4,$5) returning id', [kind, parent, 'גוף לדוגמה', ['expenses'], parent ? null : '2099-01-01']))[0].id;
  const school = await org('institution', await org('owner', null)), u = await S.server.addUser({ full_name: 'דנה לדוגמה', modules: [] }, { full_name: 'דנה לדוגמה' });
  await q("insert into public.org_members(org_id,user_id,role,perms) values($1,$2,'staff',$3)", [school, u.id, JSON.stringify({ expenses: 'write' })]);
  const c = await S.context(), a = await S.signIn(c, u), saved = async () => (await q('select amount::float a from public.org_requests where org_id=$1', [school])).map(x => x.a);
  await S.show(a, 'expenses'); await a.click('[data-t=expense]'); await S.settle(a);
  await a.fill('#ft', 'קנייה לדוגמה'); await a.fill('#fs', 'ספק לדוגמה'); await a.fill('#fv', '1234,50'); await a.selectOption('#fk', 'invoice'); await a.fill('#fx', '17'); await a.click('#rf [data-send]'); await S.settle(a);
  assert.deepEqual(await saved(), []); assert.match(await a.innerText('#rf .vmsg'), /1234\.50$/);
  await a.fill('#fv', '1234.50'); await a.click('#rf [data-send]'); await a.waitForFunction(() => /קנייה לדוגמה/.test((document.querySelector('#rl') || {}).textContent)); assert.deepEqual(await saved(), [1234.5]); await c.close();
});

test('files: such an amount does not enter, and the screen says so', async () => {
  const r = await p.evaluate(async () => {
    const H = await new Promise(done => { const o = MosditCalcs.strength; MosditCalcs.strength = function (m, t, h) { MosditCalcs.strength = o; done(h); return o.apply(this, arguments); }; location.hash = ''; setTimeout(() => { location.hash = 'strength'; }, 50); });
    const tb = v => { const t = TrialBalance.parse([['חשבון', 'שם חשבון', 'יתרה'], ['1', 'קופה', '5000'], ['2', 'אחזקת מבנה', '700'], ['3', 'ספקים', v]], H.findCol); return [t.accounts.map(a => a.net), (t.warn || []).join()]; };
    const bb = v => { const b = BankBook.parse([['תאריך', 'תיאור', 'חובה', 'זכות', 'יתרה'], ['01/01/2026', 'הפקדה', '', '100', ''], ['02/01/2026', 'הפקדה', '', v, '']], H); return [b.rows.map(x => x.net ?? x.credit), (b.warn || []).join()]; };
    const mi = v => { try { return MitarData.rows([['חודש תחולה', 'תאור נושא', 'יתרת ביצוע החודש'], ['01/2026', 'שכ"ל', v]], H)[0].exec; } catch (e) { return e.code; } };
    return { tb: [tb('1234,50'), tb('1,234.50')], bb: [bb('1234,50'), bb('1,234.50')], mi: [mi('1234,50'), mi('1,234.50'), mi('1,234')] };
  });
  assert.deepEqual([r.tb[0][0], r.tb[1][0]], [[5000, 700], [5000, 700, 1234.5]]); assert.match(r.tb[0][1], /1/);
  assert.deepEqual([r.bb[0][0], r.bb[1][0]], [[100], [100, 1234.5]]); assert.match(r.bb[0][1], /לא ברור|פסיק במקום נקודה/);
  assert.deepEqual(r.mi, ['comma', 1234.5, 1234]);
});

test('no errors, and no request to another site', () => S.clean());
