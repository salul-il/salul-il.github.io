/* The export button of every working screen: what is in the Word file, the Excel file and the page, what must never be in them,
   and that they pass through the same permission, log and mark as every other file. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), H = require('./harness.js');
let S, C, first, user;
before(async () => {
  S = await H.open(); C = await S.context({ acceptDownloads: true });
  user = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] });
  await H.organisation(S.server, user, ['expenses', 'upkeep']); first = await S.signIn(C, user); await S.loaded(first);
});
after(async () => { if (S) await S.stop(); });

const open = async id => { const p = await C.newPage(); await p.goto(S.HOME + '#' + id); await p.waitForSelector('#main h1'); await S.loaded(p); await S.settle(p); return p; };
const clean = s => s.replace(/[\u200b-\u200f\u2066-\u2069]/g, '');
/* presses the button and one kind. Gives the name, the raw text, and for Excel the sheets */
async function out(p, kind) {
  await p.click('.tout > button'); const [d] = await Promise.all([p.waitForEvent('download'), p.click(`[data-out=${kind}]`)]);
  const bytes = [...fs.readFileSync(await d.path())];
  return { name: d.suggestedFilename(), ...await p.evaluate(async ([kind, bytes]) => {
    const buf = new Uint8Array(bytes).buffer, raw = new TextDecoder().decode(buf);
    if (kind === 'xlsx') { const book = await MosditReaders.xlsx(buf); return { text: JSON.stringify(book), marks: MosditExport.decode(raw), sheets: book.map(s => ({ name: s.name, rows: MosditExport.strip(s.rows) })) }; }
    const text = kind === 'docx' ? await MosditReaders.docText(buf) : raw; return { text, marks: MosditExport.decode(text), raw };
  }, [kind, bytes]) };
}

test('every working screen has one button, and the screens of the system have none', async () => {
  const p = await open('dashboard'); assert.equal(await p.locator('.tout').count(), 0);
  for (const id of await H.topics(p)) { await S.show(p, id); assert.equal(await p.locator('.tout').count(), ['strength', 'audit'].includes(id) ? 0 : 1, id); }
  for (const id of ['account', 'support', 'license', 'versions', 'activity', 'delete-data', 'backup', 'menu', 'new-topic', 'members', 'search']) { await S.show(p, id); assert.equal(await p.locator('.tout').count(), 0, id); }
  await p.close();
});

test('a calculator: Word, Excel and a page hold what was typed and the result, with the same mark as any file', async () => {
  const p = await open('vat'); await p.fill('#va', '1000').catch(async () => p.locator('#main input').first().fill('1000')); await p.waitForFunction(() => /1,180/.test(document.querySelector('#main .big').textContent));
  const seen = clean(await p.locator('#main .big').first().textContent()).trim(), what = [];
  for (const kind of ['docx', 'xlsx', 'html']) {
    const f = await out(p, kind); assert.match(f.name, new RegExp(`^אחוזים[ _]ומע״מ[ _].*\\.${kind}$`)); assert.equal(f.marks.length, 1, kind + ' has the hidden number');
    assert.match(clean(f.text), new RegExp('הופק ממוסדית.*' + f.marks[0])); assert.doesNotMatch(f.text, /שמורים בנושא/);
    if (kind === 'xlsx') { const r = f.sheets[0].rows.find(x => /סכום כולל/.test(x[0])); assert.equal(Number(r[1]), 1180, 'a number, not text: ' + r); } else assert.ok(clean(f.text).includes(seen), kind);
    if (kind === 'html') { assert.doesNotMatch(f.raw, /<script|https?:|src=/); assert.match(f.raw, /dir="rtl"/); assert.match(f.raw, /default-src 'none'/); }
    what.push(f.marks[0]);
  }
  assert.equal(new Set(what).size, 3, 'each file has a number of its own'); await p.close();
});

test('tables: a sheet for each, amounts as numbers, and codes, years and zeros in front as they are', async () => {
  const p = await open('vat');
  const r = await p.evaluate(() => {
    const m = document.createElement('div'); document.querySelector('#main').appendChild(m);
    m.innerHTML = `<h2>ספקים</h2><div class="scroll"><table><thead><tr><th rowspan="2">שם</th><th colspan="2">סכומים</th><th rowspan="2">קוד</th><th rowspan="2">שנת לימודים</th><th rowspan="2"><span class="vh">פעולות</span></th></tr><tr><th>מתוכנן</th><th>בפועל</th></tr></thead>
      <tbody><tr><td>&lt;b&gt;א</td><td><input value="1234.50"></td><td>₪\u200e-1,234.50</td><td>007</td><td>2027</td><td><button class="btn">מחיקה</button></td></tr><tr><td>=1+1</td><td><select><option value="">בחירה</option></select></td><td>12</td><td>12</td><td>2026</td><td><button class="btn">מחיקה</button></td></tr></tbody></table></div>
      <h2>ספקים</h2><table><tr><th>א</th><th>מספר זהות</th></tr><tr><td>1</td><td>123456782</td></tr></table><h2>ריק</h2><p hidden>נסתר</p>`;
    const B = MosditTakeout.collect(m, 'vat'), out = { B, sheets: MosditTakeout.sheets('בדיקה', B), page: MosditTakeout.page('בדיקה', B, 'שורה', '') }; m.remove(); return out;
  });
  assert.deepEqual(r.sheets[0], { name: 'ספקים', rows: [['שם', 'סכומים מתוכנן', 'בפועל', 'קוד', 'שנת לימודים'], ['<b>א', 1234.5, -1234.5, '007', '2027'], ['=1+1', '', 12, '12', '2026']] });
  assert.deepEqual(r.sheets[1].rows, [['א'], [1]]); assert.doesNotMatch(JSON.stringify(r), /123456782|ריק|נסתר|מחיקה/); assert.ok(r.page.includes('&lt;b&gt;א') && !r.page.includes('<b>'));
  /* two tables of one name open in Excel under two names */
  const names = await p.evaluate(async () => { const b = MosditSheet.pages([{ name: 'ספקים', rows: [['א']] }, { name: 'ספקים', rows: [['ב']] }, { name: "'a/b:c'", rows: [['ג']] }]); return (await MosditReaders.xlsx(await b.arrayBuffer())).map(s => s.name); });
  assert.deepEqual(names, ['ספקים', 'ספקים 2', 'a b c']); await p.close();
});

test('bank details and identity numbers never leave in such a file', async () => {
  const p = await open('payments'), put = async (acc) => { for (const [k, v] of Object.entries({ name: 'ספק לדוגמה', id: '123456782', bank: '12', branch: '613', account: acc })) await p.fill(`[data-s=${k}]`, v); };
  await put('7654321'); await p.click('#sf [type=submit]'); await p.waitForSelector('[data-se]');
  await p.click('[data-se]'); await put('7654322'); await p.click('#sf [type=submit]'); await p.waitForSelector('[data-sv]');       // a change that waits to be checked is shown in words
  await p.click('[data-sv]'); await p.evaluate(() => document.querySelectorAll('#main details').forEach(d => { d.open = true; }));
  assert.match(await p.locator('#main').innerText(), /7654322/);
  for (const kind of ['docx', 'xlsx', 'html']) { const f = await out(p, kind), t = f.text.replace(/<[^>]*>/g, ' '); assert.match(t, /ספק לדוגמה/); assert.doesNotMatch(t, /123456782|765432|\b613\b/, kind); }
  await p.close();
});

test('private details of a person stay out of sentences and tables too', async () => {
  const p = await open('vat');
  for (const id of ['students', 'people', 'vat']) {
    const t = await p.evaluate(id => { const m = document.createElement('div'); document.querySelector('#main').append(m);
      m.innerHTML = '<p>דוגמה, מספר זהות 000001008, passport number AB123456, עמותה 580000008</p><table><tr><th>שם</th><th>לידה</th></tr><tr><td>דוגמה 000001008</td><td>01/02/2015</td></tr></table><label class="f">טלפון<input value="0501234567"></label><label class="f">סכום<input value="1,234,567"></label>';
      const r = JSON.stringify(MosditTakeout.collect(m, id)); m.remove(); return r; }, id);
    assert.doesNotMatch(t, /000001008|AB123456/, id); assert.match(t, /580000008/); assert.match(t, /1,234,567/); if (id !== 'vat') assert.doesNotMatch(t, /2015|0501234567/, id);
  }
  await p.close();
});

test('a minus stays in front of its number, Hebrew is read from the right, and a count is a number', async () => {
  const p = await open('vat');
  const r = await p.evaluate(async () => { const T = MosditTakeout, B = [{ p: 'ירידה של -12.5% (-3)' }, { head: ['מספר תלמידים', 'מספר חשבונית', 'שנה קודמת', 'סכום', 'הערה'], rows: [['25', '1234', '500', '1950', 'Excel -5 בעברית'], ['-7', '-7', '-0.5', '0', '-1,234.5']] }];
    const S = T.sheets('א', B), bytes = await MosditSheet.pages(S).arrayBuffer(), html = T.page('א', B, '', ''), docx = new TextDecoder().decode(await MosditNotice.docx([{ p: '-5' }, { p: 'חמש 5' }]).arrayBuffer());
    const d = document.createElement('div'); d.innerHTML = '<h2>א</h2><label>חודש<input type="month"></label><details><summary>סגור</summary><p>נסתר</p></details>'; d.querySelector('input').value = '2026-11'; const see = Element.prototype.checkVisibility; document.querySelector('#main').appendChild(d);
    const now = JSON.stringify(T.collect(d, 'vat')); Element.prototype.checkVisibility = undefined; const old = JSON.stringify(T.collect(d, 'vat')); Element.prototype.checkVisibility = see; d.remove();
    return { S, xml: new TextDecoder().decode(bytes), html, docx, now, old }; });
  assert.deepEqual(r.S[0].rows[1], ['ירידה של \u200e-12.5% (\u200e-3)', '']);
  assert.deepEqual(r.S[1].rows.slice(1), [[25, '1234', 500, 1950, 'Excel \u200e-5 בעברית'], [-7, -7, -0.5, 0, -1234.5]]);
  assert.match(r.xml, /s="10" t="inlineStr"><is><t xml:space="preserve">Excel/); assert.equal((r.xml.match(/readingOrder="2"/g) || []).length, 4);
  assert.match(r.html, /<bdi dir="ltr">-7<\/bdi>/); assert.equal((r.docx.match(/<w:rtl\/>/g) || []).length, 1);
  for (const x of [r.now, r.old]) { assert.match(x, /11\/2026/); assert.doesNotMatch(x, /נסתר/); }
  await p.close();
});

test('PDF and print open the print window once, and a screen with a page of its own prints that page', async () => {
  const p = await open('monthly'); await p.waitForSelector('#mpr:not([disabled])'); await p.evaluate(() => { window.n = 0; window.print = () => { window.n++; window.t = document.title; }; document.querySelector('#mpr').addEventListener('click', () => { window.own = (window.own || 0) + 1; }); });
  await p.click('.tout > button'); await p.click('[data-out=pdf]'); await p.waitForFunction(() => window.n === 1); assert.equal(await p.evaluate(() => window.own), 1);
  await S.show(p, 'loan'); await p.locator('#main input').first().fill('1000'); await p.click('.tout > button'); await p.click('[data-out=print]'); await p.waitForFunction(() => window.n === 2); assert.match(await p.evaluate(() => window.t), /^הלוואה /);
  await p.close();
});

test('the closing of a month goes to Excel too, although it shares a screen with the monthly report', async () => {
  const p = await open('monthly'); await p.locator('#main .seg button', { hasText: 'סגירת חודש' }).click(); await p.waitForSelector('#mcl table, #mcl li'); await S.settle(p);
  const f = await out(p, 'xlsx'); assert.match(f.text, /סגירת/); await p.close();
});

test('the list opens and closes from the keyboard, and stays inside a phone', async () => {
  const p = await open('salary'); await p.setViewportSize({ width: 320, height: 640 }); await p.focus('.tout > button'); await p.keyboard.press('Enter');
  assert.equal(await p.getAttribute('.tout > button', 'aria-expanded'), 'true'); const b = await p.locator('#tout-list').boundingBox(); assert.ok(b.x >= 0 && b.x + b.width <= 320, JSON.stringify(b));
  await p.keyboard.press('Tab'); assert.equal(await p.evaluate(() => document.activeElement.dataset.out), 'docx'); await p.keyboard.press('Escape');
  assert.equal(await p.locator('#tout-list').isVisible(), false); assert.equal(await p.evaluate(() => document.activeElement.textContent), 'ייצוא');
  await p.click('.tout > button'); await p.click('#main h1'); assert.equal(await p.locator('#tout-list').isVisible(), false); await p.close();
});

test('whoever may not download gets no file, and every export is in the log by kind and without names', async () => {
  const log = (await S.server.root.query("select detail->>'what' as w from audit_log where detail->>'what' is not null")).rows.map(r => r.w);
  assert.ok(log.includes('אחוזים ומע״מ, Word') && log.includes('תשלומים וקובץ מס״ב, דף HTML'), JSON.stringify(log)); assert.ok(!log.some(w => /ספק לדוגמה/.test(w)));
  await S.server.root.query("update public.profiles set export_blocked='{download}' where id=$1", [user.id]);
  const p = await open('vat'); await p.locator('#main input').first().fill('1000'); await p.evaluate(() => { window.files_ = 0; const make = URL.createObjectURL; URL.createObjectURL = b => { window.files_++; return make.call(URL, b); }; });
  for (const kind of ['docx', 'xlsx', 'html']) { await p.evaluate(() => { document.querySelector('#toast').textContent = ''; }); await p.click('.tout > button'); await p.click(`[data-out=${kind}]`); await p.waitForFunction(() => /ההורדה חסומה/.test(document.querySelector('#toast').textContent)); }
  assert.equal(await p.evaluate(() => window.files_), 0); await p.close(); await S.server.root.query("update public.profiles set export_blocked='{}' where id=$1", [user.id]);
});

test('no errors, and no request to another site', () => S.clean());
