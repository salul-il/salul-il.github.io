/* The list of documents of an ownership that already works: the numbers and order of the submission screen, the documents that only it asks
   for, and how a file finds its place by name, annex or number. Invented files. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');

let S, p;
before(async () => { S = await H.open(); const c = await S.context({ viewport: { width: 390, height: 844 } });
  p = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server), license_until: '2099-01-01' }));
  await S.show(p, 'audit'); await p.fill('#aun', 'עמותה לדוגמה'); await p.click('#aunew [type=submit]'); await p.waitForSelector('#aufs'); });
after(async () => { if (S) { const bad = S.problems; await S.stop(); assert.deepEqual([...new Set(bad)], []); } });

test('the board has the order and the numbers of the submission list, the optional documents too', async () => {
  const L = await p.$$eval('.autb tr[id^="r-"]', l => l.map(r => [r.id.slice(2), r.cells[0].textContent]));
  assert.deepEqual(L, [['register', '3'], ['bylaws', ''], ['details', '1'], ['f126x', '1'], ['undertake', '2'], ['declare', '3'], ['proper', '4'], ['vat', '5'], ['withhold', '6'], ['books', '7'], ['employees', '8'],
    ['fin24', '9'], ['fin25', '10'], ['verbal25', '11'], ['sector', '12'], ['top5', '13'], ['related', '14'], ['transfer', '15'], ['use', '16'], ['funds', '17'], ['f126', '18'], ['fin26', '19'], ['verbal26', '20']]);
  assert.deepEqual((await p.$$eval('.autb tr.hd', l => l.map(r => r.textContent))).slice(0, 2), ['מסמכי בעלות', 'מסמכי בדיקת איתנות פיננסית']);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'not wider than the phone');
});

test('the certificate and the bylaws are not counted as missing, and are checked once a file is given', async () => {
  const at = () => p.evaluate(() => { const c = { type: 'old', kind: 'amuta', docs: {} }, e = MosditAuditCheck.evaluate(c, '2026-12-01'), s = id => e.rows.find(r => r.id === id).s; c.docs.bylaws = { files: [{ fmt: 'pdf', issues: [] }] };
    return [e.need, e.missing, e.found, s('register'), s('bylaws'), s('details'), MosditAuditCheck.evaluate(c, '2026-12-01').need, MosditAuditCheck.state('register', { ...c, type: 'newfree' }, '2026-12-01').s]; });
  assert.deepEqual(await at(), [19, 19, 0, 'na', 'na', 'missing', 20, 'missing']);
  const row = await p.locator('#r-bylaws').innerText(); assert.match(row, /מגישים רק אם חל שינוי/); assert.doesNotMatch(row, /חסר/); assert.equal(await p.locator('#r-bylaws [data-na]').count(), 0);
});

test('a file finds its document by name, by annex and by the number of the list', async () => {
  const r = await p.evaluate(() => { const at = (n, t = 'old') => MOSDIT_AUDIT.identify(t, n, '').docs.join('+');
    return { x: ['126 חל"ת 2025.xlsx', 'טופס 126 כולל חופשה ללא תשלום.xlsx', 'פירוט חל״ת חודשי.xlsx'].map(n => at(n)), plain: ['טופס 126 לשנת 2025.pdf', 'נספח יא.pdf', '18.pdf'].map(n => at(n)), other: at('126 חל"ת 2025.xlsx', 'new'),
      own: ['תקנון העמותה.pdf', 'תעודת רישום.pdf'].map(n => at(n)), num: ['1.pdf', '3.pdf', '8 חתום.pdf', '17.xlsx', '19.pdf', '20.pdf'].map(n => at(n)), date: at('1.2.2026.pdf'), old: at('9.pdf', 'oldunique') }; });
  assert.deepEqual(r, { x: ['f126x', 'f126x', 'f126x'], plain: ['f126', 'f126', 'f126'], other: 'f126', own: ['bylaws', 'register'], num: ['details', 'declare', 'employees', 'funds', 'fin26', 'verbal26'], date: '', old: 'fin24' });
});

test('the file of unpaid leave is wanted in Excel, and is not kept in the browser', async () => {
  const row = () => p.locator('#r-f126x').textContent(), csv = s => Buffer.from('\ufeff' + s);
  await p.setInputFiles('[data-fa=f126x]', { name: 'דוח.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
  await p.waitForFunction(() => /חסרה גרסת Excel/.test(document.querySelector('#r-f126x').textContent));
  await p.locator('#r-f126x [data-fd]').click(); await p.locator('.ask button').first().click();
  await p.waitForFunction(() => !document.querySelector('#r-f126x [data-fd]'));
  await p.setInputFiles('[data-fa=f126x]', { name: 'דוח.csv', mimeType: 'text/csv', buffer: csv('שם,ת"ז,ברוטו\r\nדוגמה ראשון,1,100') });
  await p.waitForFunction(() => /לא נמצא בקובץ פירוט של חל״ת/.test(document.querySelector('#r-f126x').textContent));
  assert.match(await row(), /בזיכרון הדף בלבד/); assert.doesNotMatch(await row(), /PDF חתומה/);
});

test('the other kinds of audit are as they were', async () => {
  const r = await p.evaluate(() => Object.fromEntries(Object.entries(MOSDIT_AUDIT.TYPES).filter(([k]) => k !== 'old').map(([k, t]) => [k, [t.docs.includes('f126x') || t.docs.includes('bylaws'), t.docs.every((d, i) => MOSDIT_AUDIT.no(t, d) === i + 1)]])));
  assert.ok(Object.values(r).every(([extra, order]) => !extra && order), JSON.stringify(r));
});

test('a list of employees is not taken for unpaid leave, and rows of people under another document are not kept', async () => {
  const r = await p.evaluate(() => { const at = (n, x = '') => MOSDIT_AUDIT.identify('old', n, x).docs.join('+'), ids = []; for (let i = 12345600; ids.length < 3; i++) if (MosditValidate.check('id', '0' + i).ok) ids.push(i);
    const say = text => MosditAuditCheck.checkFile('f126x', { fmt: 'xlsx', text }, 'א.xlsx', '').length, people = (text, fmt = 'xlsx') => MosditAuditCheck.people({ fmt, text }, '');
    return { list: [at('רשימת עובדים לפי התחלת עבודה וחודש.xlsx'), at('דוח.xlsx', 'רשימת עובדים\nשם תאריך התחלת עבודה חודש')], leave: at('דוח.xlsx', 'שם ימי חל״ת בחודש'), warn: [say('התחלת עבודה'), say('ימי חל"ת')],
      people: [people(ids.join('\n')), people(ids.slice(1).join('\n')), people(ids.map(i => i + '.50').join('\n'))] }; });
  assert.deepEqual(r, { list: ['employees', 'employees'], leave: 'f126x', warn: [1, 0], people: [true, false, false] });
});

test('rows of people put under the wrong document stay in the memory of the page, also when Excel dropped the first zero', async () => {
  const csv = await p.evaluate(() => { const l = ['שם,מספר,סכום']; for (let i = 12345600; l.length < 5; i++) if (MosditValidate.check('id', '0' + i).ok) l.push(`בדויה${l.length},${i},100`); return l.join('\r\n'); });
  await p.setInputFiles('[data-fa=bylaws]', { name: 'בדוי-גלוי.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + csv) });
  await p.waitForFunction(() => /בזיכרון הדף בלבד/.test(document.querySelector('#r-bylaws').textContent)); await S.settle(p);
  const kept = await p.evaluate(async () => { const out = []; for (const { name } of await indexedDB.databases()) { const db = await new Promise((y, n) => { const r = indexedDB.open(name); r.onsuccess = () => y(r.result); r.onerror = n; });
    for (const s of db.objectStoreNames) for (const v of await new Promise((y, n) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => y(r.result); r.onerror = n; })) {
      const parts = [JSON.stringify(v)]; const walk = async x => { if (x instanceof Blob) parts.push(await x.text()); else if (x instanceof ArrayBuffer || ArrayBuffer.isView(x)) parts.push(new TextDecoder().decode(x)); else if (x && typeof x === 'object') for (const k of Object.values(x)) await walk(k); }; await walk(v); out.push(parts.join(' ')); } db.close(); }
    return out.concat(JSON.stringify(localStorage), JSON.stringify(sessionStorage)); });
  assert.ok(kept.some(t => t.includes('bylaws')), 'the state is kept, so the search reads the right place'); assert.ok(!kept.some(t => /בדויה|בדוי-גלוי|123456/.test(t)));
});
