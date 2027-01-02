/* "חיבור טפסים": the screen over the real function and database, with a make-believe Google (supabase/tests/fake_sheet.mjs).
   Every expected number was worked out by hand from the rows there. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const H = require('./harness.js');
const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'), SHOTS = process.env.SHOTS;
let S, me; test.before(async () => { S = await H.open(); }); test.after(() => S.stop());
const plain = s => s.replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/[\s\u00a0]+/g, ' ').trim();
const rows = async (p, at = 0) => (await p.locator('#fk table.fk').nth(at).evaluate(t => [...t.rows].map(r => [...r.cells].map(c => c.innerText)))).map(r => r.map(plain));
const kpis = async p => Object.fromEntries((await p.$$eval('#fk .kpis div', l => l.map(d => [d.querySelector('span').textContent, d.querySelector('b').textContent]))).map(x => x.map(plain)));
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: true }); };
const ready = p => p.waitForSelector('#fk :is(.kpis,select)');
const opened = async (o = {}) => {
  me = await S.server.addUser({ role: 'admin', full_name: 'בודק לדוגמה' }); me.admin = true;
  await S.server.root.query("insert into public.form_links(user_id,title,sheet,can_write) values($1,'גיליון לדוגמה','made-up-sheet-number-0001',true)", [me.id]);
  const c = await S.context(o), p = await S.signIn(c, me); await S.show(p, 'forms'); await ready(p); return p; };

test('another admin has no such screen, in the menu or by the address', async () => {
  const other = await S.server.addUser({ role: 'admin' }); other.admin = true;
  const p = await S.signIn(await S.context(), other);
  assert.equal(await p.evaluate(() => MosditApp.searchIndex().some(g => g.entries.some(e => e.href === 'forms'))), false);
  await p.evaluate(() => { location.hash = 'forms'; }); await p.waitForTimeout(400);
  assert.equal(await p.locator('#fk').count(), 0); assert.equal(await p.evaluate(() => MosditShared.links().length), 0);
});

test('a month, a person and all the months', async () => {
  const p = await opened();
  assert.match(plain(await p.innerText('#fk-up')), /עודכן מנדרים פלוס: 09\/11\/2026 בשעה 00:18 · הושלם: 10 דיווחים · העדכון הבא/);
  assert.equal(await p.inputValue('#fk-m'), 'חודש שני', 'opens on the month of the last report');
  let t = await rows(p); assert.deepEqual(t[0].slice(0, 4), ['אברך', 'שבת מוקדמת', 'שבת מאוחרת', 'תוספות ידניות'], 'without numbers, by the date of the first report');
  assert.deepEqual(t[2].slice(0, 7), ['אלמוני גד', '60 ₪', '', '-10 ₪', '50 ₪', '0 ₪', '50 ₪']);

  await p.selectOption('#fk-m', 'חודש ראשון'); t = await rows(p); await shot(p, 'month');
  assert.deepEqual(t[0].slice(0, 9), ['אברך', '1. שבת ראשונה', '2. שבת שנייה', '10. שבת עשירית', 'תוספת חג', 'לתשלום', 'שולם', 'יתרה', 'זמן לימוד']);
  /* 100+80+100 = 280, and half of it 140. 420 = 200+200+20 */
  assert.deepEqual(t[1], ['אלמוני אהרן', '100 ₪', '80 ₪', '100 ₪', '140 ₪', '420 ₪', '420 ₪', '0 ₪', "170 דק\'", '2', '', '', '1']);
  /* 60+40 = 100, and half of it 50. 150 = 100+50 */
  assert.deepEqual(t[2], ['אלמוני ברוך', '60 ₪', '40 ₪', '', '50 ₪', '150 ₪', '100 ₪', '50 ₪', '70 דק\'', '', '1', '1', '']);
  assert.deepEqual(t[3], ['סה״כ', '160 ₪', '120 ₪', '100 ₪', '190 ₪', '570 ₪', '520 ₪', '50 ₪', '240 דק\'', '2', '1', '1', '1']);
  assert.deepEqual(await kpis(p), { 'לתשלום': '570 ₪', 'שולם': '520 ₪', 'יתרה': '50 ₪', 'זמן לימוד': '240 דק\'', 'אברכים': '2' });

  await p.selectOption('#fk-m', 'חוהמ לדוגמה'); t = await rows(p); await shot(p, 'holiday');
  assert.deepEqual(t[0].slice(0, 7), ['אברך', 'א דחול המועד', 'ב דחול המועד', 'סה״כ זמן', 'תוספות ידניות', 'לתשלום', 'שולם']);
  assert.deepEqual(t[1].slice(0, 8), ['אלמוני אהרן', '170 דק\'', '30 דק\'', '200 דק\'', '50 ₪', '50 ₪', '50 ₪', '0 ₪']);
  assert.deepEqual(t[3].slice(0, 6), ['סה״כ', '170 דק\'', '120 דק\'', '290 דק\'', '50 ₪', '50 ₪']);
  assert.equal(await p.locator('#fk :text("שימו לב")').count(), 0, 'an amount of 0 is not a fault in חוהמ');

  await p.click('[data-ft=who]'); await p.selectOption('#fk-w', 'אלמוני אהרן'); await shot(p, 'person');
  assert.deepEqual(await kpis(p), { 'לתשלום': '570 ₪', 'שולם': '470 ₪', 'יתרה': '100 ₪', 'זמן לימוד': '430 דק\'', 'דיווחים': '6' });
  await p.click('[data-ft=all]'); t = await rows(p); await shot(p, 'all');
  assert.deepEqual(t[4], ['סה״כ', '10', '', '630 דק\'', '', '190 ₪', '40 ₪', '770 ₪', '570 ₪', '200 ₪']);
  assert.match(await p.innerText('#fk'), /כל הסכומים זהים ללשונית סיכום/);
  /* the choice here is not written to the spreadsheet */
  assert.equal(S.server.google.log.filter(x => x.startsWith('write')).length, 0);
  assert.equal(await p.evaluate(() => JSON.stringify([...Object.entries(localStorage), ...Object.entries(sessionStorage)]).includes('אלמוני')), false, 'nothing is kept in the browser');
  await p.evaluate(axe); for (const k of ['month', 'who', 'all']) { await p.click(`[data-ft=${k}]`);
    const v = await p.evaluate(async () => (await axe.run('#main', { resultTypes: ['violations'] })).violations.map(x => x.id + ': ' + x.nodes[0].html.slice(0, 120))); assert.deepEqual(v, [], k); }
});

test('payments, additions and the holiday percent are written to the spreadsheet', async () => {
  const p = await opened(), G = S.server.google, said = t => p.waitForFunction(x => document.querySelector('.toast') && document.querySelector('.toast').textContent.includes(x), t);
  await p.selectOption('#fk-m', 'חודש ראשון'); await p.click('[data-fa=pay]');
  await p.selectOption('#fk form [name=who]', 'אלמוני ברוך'); assert.match(plain(await p.innerText('[data-left]')), /היתרה לתשלום לחודש הזה: 50 ₪/); await shot(p, 'form');
  await p.fill('#fk form [name=sum]', '50,5'); await p.click('#fk [data-ff] [type=submit]'); await p.fill('#fk form [name=sum]', '0'); await p.click('#fk [data-ff] [type=submit]'); await said('הסכום הוא מספר'); assert.equal(G.tabs['תשלומים'].length, 4);
  await p.fill('#fk form [name=sum]', '30'); await p.click('#fk [data-ff] [type=submit]'); await said('התשלום נוסף'); await p.waitForFunction(() => document.querySelector('#fk .kpis') && document.querySelector('#fk .kpis').textContent.includes('550'));
  assert.deepEqual(G.tabs['תשלומים'][4].filter((_, i) => i !== 1), ['חודש ראשון', 'אלמוני ברוך', 30, '']); assert.equal((await kpis(p))['יתרה'], '20 ₪');
  await p.click('[data-fk=pay] [data-fe="5"]'); assert.equal(await p.inputValue('#fk form [name=at]'), '2026-12-24');
  /* meanwhile someone changes the row in Google */
  G.tabs['תשלומים'][4][3] = 31; await p.fill('#fk form [name=sum]', '40'); await p.click('#fk [data-ff] [type=submit]'); await said('השתנתה בגיליון בינתיים');
  await p.waitForFunction(() => /31/.test((document.querySelector('[data-fk=pay] table') || {}).textContent)); assert.equal(G.tabs['תשלומים'][4][3], 31);
  /* deleting asks first */
  await p.click('[data-fk=pay] [data-fd="5"]'); assert.equal(G.tabs['תשלומים'][4][3], 31); await p.click('#main .ask .danger'); await said('נמחק');
  assert.deepEqual(G.tabs['תשלומים'][4], ['', '', '', '', '']);
  await ready(p); await p.click('[data-fa=extra]'); await p.selectOption('#fk [data-ff] [name=who]', 'אלמוני אהרן'); await p.fill('#fk [data-ff] [name=sum]', '-20'); await p.click('#fk [data-ff] [type=submit]'); await said('התוספת נוספה');
  assert.deepEqual(G.tabs['תוספות'][3], ['חודש ראשון', 'אלמוני אהרן', -20, '']); G.tabs['תוספות'].pop();
  await ready(p); await p.fill('#fk-h input', '25'); await p.click('#fk-h button'); await said('תוספת החג נשמר'); assert.equal(G.percent['חודש ראשון'], .25); G.percent['חודש ראשון'] = .5;
  /* typing that was not saved is asked about */
  await ready(p); await p.click('[data-fa=pay]'); await p.fill('#fk [data-ff] [name=sum]', '7'); await p.click('[data-ft=all]'); await p.waitForSelector('dialog.sure'); await p.click('dialog.sure .btn:not(.danger)');
  assert.equal(await p.inputValue('#fk [data-ff] [name=sum]'), '7');
});

test('the page for printing: one PDF, A4 upright, in a new tab, and recorded', async () => {
  const p = await opened(); await p.selectOption('#fk-m', 'חודש ראשון');
  /* this browser for tests has no viewer of PDF, so the document is taken from the address that the tab was given */
  await p.evaluate(() => { const o = URL.createObjectURL; URL.createObjectURL = b => { window.made = b; return o.call(URL, b); }; });
  const [tab] = await Promise.all([p.context().waitForEvent('page'), p.click('#fk-pdf')]); await p.waitForFunction(() => window.made);
  assert.equal(await p.evaluate(() => made.type), 'application/pdf'); void tab;
  const bytes = Buffer.from(await p.evaluate(async () => Array.from(new Uint8Array(await made.arrayBuffer()))));
  const s = bytes.toString('latin1'); assert.match(s, /\/Count 1\//); assert.match(s, /MediaBox\[0 0 595 842\]/);
  assert.equal(+/startxref\n(\d+)/.exec(s)[1], s.indexOf('xref\n0'));
  if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'month.pdf'), bytes);
  const t = await p.evaluate(async () => { const F = MosditFormsLink, link = MosditShared.links()[0].id, d = await Backend.formsCall({ action: 'read', link }); return ['חודש ראשון', 'חוהמ לדוגמה', 'חודש שני'].map(m => F.sheetOf(F.month(d, m))); });
  const P = t.map(x => [x.head, ...x.rows, x.foot].map(r => r.map(plain)));
  assert.deepEqual(P[0], [['אברך', '1. שבת ראשונה', '2. שבת שנייה', '10. שבת עשירית', 'תוספת חג', 'לתשלום'], ['אלמוני אהרן', '100 ₪', '80 ₪', '100 ₪', '140 ₪', '420 ₪'], ['אלמוני ברוך', '60 ₪', '40 ₪', '', '50 ₪', '150 ₪'], ['סה״כ', '160 ₪', '120 ₪', '100 ₪', '190 ₪', '570 ₪']]);
  assert.deepEqual(P[1][1], ['אלמוני אהרן', '170 דק\'', '30 דק\'', '200 דק\'', '50 ₪']); assert.deepEqual(P[1][3], ['סה״כ', '170 דק\'', '120 דק\'', '290 דק\'', '50 ₪']);
  const log = (await S.server.root.query("select detail from public.audit_log where action='export' and actor=$1 order by at desc limit 1", [me.id])).rows[0].detail;
  assert.equal(log.what, 'דף חודשי מחיבור טפסים'); assert.equal(JSON.stringify(log).includes('אלמוני'), false);
  /* a big month: 60 people and 7 occasions */
  const big = await p.evaluate(async () => { const F = MosditFormsLink, reports = []; for (let i = 0; i < 60; i++) for (let k = 1; k < 8; k++) reports.push({ who: 'משפחה ארוכה מאוד ' + i, sum: 100, at: 46000 + k, month: 'מ', day: k + '. שבת פרשת אחרי מות קדושים', min: 60 });
    const x = F.month({ months: [{ name: 'מ', row: 3, holiday: .5 }], reports, pay: [], extra: [], names: [] }, 'מ'), pics = await F.draw('כותרת · מ', F.sheetOf(x), 'שורה'); return { n: pics.length, b: Array.from(new Uint8Array(await F.pdf('כ', pics).arrayBuffer())) }; });
  assert.equal(big.n, 2); if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'big.pdf'), Buffer.from(big.b));
});

test('on a phone nothing is wider than the screen', async () => {
  const p = await opened({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  await p.selectOption('#fk-m', 'חודש ראשון');
  for (const k of ['month', 'who', 'all']) { await p.click(`[data-ft=${k}]`); if (k === 'who') await p.selectOption('#fk-w', 'אלמוני אהרן');
    await shot(p, 'phone-' + k); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 320, k);
    assert.deepEqual(await p.$$eval('#fk button:not(.link)', l => l.filter(b => b.offsetHeight && b.offsetHeight < 44).map(b => b.textContent)), []); }
  await p.click('#fk-re'); await ready(p); S.server.google.shared = false; await p.click('#fk-re'); await p.waitForSelector('#fk .empty:has-text("לא משותף")'); S.server.google.shared = true;
  await p.click('#fk-re'); await ready(p); S.clean();
});

test('signing out leaves nothing in the memory of the page', async () => {
  const p = await opened(); await p.evaluate(() => MosditApp.stop()); assert.equal(await p.evaluate(() => MosditShared.links().length + document.querySelector('#main').textContent.length), 0);
});
