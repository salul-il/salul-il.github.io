/* The certificates and class lists of the office: what is printed, and above all what is not. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, C, p;
const PASS = 'סיסמה-לדוגמה-1', ID = '123456782';
before(async () => {
  S = await H.open(); C = await S.context();
  const user = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] });
  p = await S.signIn(C, user); await p.evaluate(() => { window.printed_ = 0; window.print = () => { window.printed_++; }; });
});
after(async () => { if (S) await S.stop(); });
const pages = () => p.$$eval('#ltr article', x => x.map(a => a.innerText));
const go = async () => { await p.click('#ogo'); await p.waitForSelector('#ltr article'); return pages(); };
const back = async () => { await p.click('#ltb'); await p.waitForSelector('#ogo'); };
const opt = (k, v) => p.selectOption(`[data-o=${k}]`, v);
async function wide() { const size = p.viewportSize(); await p.setViewportSize({ width: 320, height: 700 }); const w = await p.evaluate(() => document.documentElement.scrollWidth); await p.setViewportSize(size); assert.ok(w <= 320, 'as wide as a small phone: ' + w); }
async function journal(what, count) {
  const n = await p.evaluate(() => window.printed_); await p.click('#ltp'); await p.waitForFunction(k => window.printed_ > k, n);
  const d = (await S.server.root.query("select detail from public.audit_log where detail ? 'rows' and actor=$1 order by id desc limit 1", [await p.evaluate(() => Backend.uid())])).rows[0].detail, t = JSON.stringify(d);
  assert.ok(t.includes(what), t); assert.equal(Number(d.rows), count, t); assert.ok(!/דוגמה א|<b>|123456782/.test(t), 'no name or number in the journal');
}

test('the wording of both certificates', async () => {
  const r = await p.evaluate(() => { const O = MosditOffice, s = { name: 'פלוני', cls: 'ז1', year: 'תשפ״ז', inst: 'מוסד', today: '2026-12-24' }, w = { name: 'פלונית', emp: 'עמותה', start: '2024-09-01', today: '2026-12-24' };
    return [O.studies({ ...s, lang: 'he' })[0], O.studies({ ...s, lang: 'she', id: '1', birth: '2012-03-04', cls: '', inst: '' })[0], O.work({ ...w, lang: 'she', role: 'מחנכת', scope: '50' })[0],
      O.work({ ...w, lang: 'both', end: '2026-06-30' })[0], O.work({ ...w, lang: 'he', end: '2026-12-24' })[0], O.work({ ...w, lang: 'he', start: '', end: '2026-06-30' })[0], O.studies(s)[0]]; });
  assert.deepEqual(r, ['אנו מאשרים כי פלוני, לומד במוסד בכיתה ז1, בשנת הלימודים תשפ״ז.', 'אנו מאשרים כי פלוני, מספר זהות 1, ילידת 04/03/2012, לומדת במוסד, בשנת הלימודים תשפ״ז.',
    'אנו מאשרים כי פלונית, מועסקת אצל עמותה מיום 01/09/2024, בתפקיד מחנכת, בהיקף של 50% משרה.', 'אנו מאשרים כי פלונית, הועסק/ה אצל עמותה מיום 01/09/2024 ועד 30/06/2026.',
    'אנו מאשרים כי פלונית, מועסק אצל עמותה מיום 01/09/2024.', 'אנו מאשרים כי פלונית, הועסק אצל עמותה עד 30/06/2026.', 'אנו מאשרים כי פלוני, לומד/ת במוסד בכיתה ז1, בשנת הלימודים תשפ״ז.']);
});

test('pupils: a certificate and a class list, without identity numbers until they are asked for', async () => {
  await S.show(p, 'students');
  const csv = [['מספר זהות', 'שם משפחה', 'שם פרטי', 'כיתה', 'תאריך כניסה', 'תאריך עזיבה'], [ID, 'דוגמה', 'א', 'ז1', '1.9.2026', ''], ['123456789', 'דוגמה', '<b>ב</b>', 'ז1', '1.9.2026', ''],
    ['000000018', 'דוגמה', 'עזב', 'ז1', '1.9.2026', '1.11.2026'], ['000000026', 'דוגמה', 'ג', 'ח2', '1.9.2026', '']];
  await p.setInputFiles('#sx', { name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + csv.map(r => r.join(',')).join('\n')) });
  await p.click('#iy'); await p.waitForSelector('#sl table'); await p.click('[data-st=office]'); await p.waitForSelector('#ogo'); await wide();
  assert.deepEqual(await p.$$eval('[data-o=cls] option', x => x.map(o => o.value)), ['ז1', 'ח2']);
  let L = (await go()).reverse(); assert.equal(L.length, 2, 'one page for each pupil who studies today'); assert.ok(!L.join().includes('עזב'));
  assert.match(L[0], /אישור לימודים/); assert.match(L[0], /דוגמה א, לומד\/ת במוסד לדוגמה בכיתה ז1/); assert.match(L[0], /24\/12\/2026/); assert.match(L[0], /ולא מסמך של משרד החינוך/); assert.match(L[0], /חתימה וחותמת/);
  assert.ok(!/123456/.test(L.join()), 'no identity number'); assert.ok(L.join().includes('<b>ב</b>') && !(await p.$('#ltr article p b:text("ב")')), 'a name is text');
  assert.ok(!(await p.textContent('#main')).includes('מוסרים להורים בלבד'));
  await p.fill('#lts', 'ישראל ישראלי'); await p.fill('#ltr0', 'מזכיר'); assert.match((await pages())[1], /ישראל ישראלי, מזכיר/); await wide(); await p.fill('#lti', ''); const n = await p.evaluate(() => window.printed_); await p.click('#ltp'); assert.equal(await p.evaluate(() => document.activeElement.id), 'lti'); assert.equal(await p.evaluate(() => window.printed_), n, 'a certificate without an institution is not printed');
  await p.fill('#lti', 'מוסד לדוגמה'); await journal('אישורי לימודים', 2);
  await back(); await p.check('[data-o=id]'); await opt('who', { label: 'דוגמה א' }); await p.fill('[data-o=to]', 'למי שנוגע בדבר');
  L = await go(); assert.equal(L.length, 1); assert.match(L[0], /מספר זהות 123456782/); assert.match(L[0], /לכבוד למי שנוגע בדבר/);
  await back(); assert.equal(await p.inputValue('[data-o=to]'), 'למי שנוגע בדבר'); await opt('who', ''); assert.equal(await p.inputValue('[data-o=to]'), '', 'the addressee of one pupil does not go on to another'); await opt('who', { label: 'דוגמה א' });
  assert.equal(await p.isChecked('[data-o=id]'), false, 'asked for again each time'); await p.check('[data-o=id]'); await opt('who', ''); L = await go(); assert.ok(!L.join().includes('123456789'), 'a wrong number is not certified'); assert.match(await p.textContent('#main'), /לתלמיד אחד אין מספר זהות תקין/);
  await back(); await opt('kind', 'list'); await opt('cls', '*'); await p.fill('[data-o=cols]', '3'); await p.fill('[data-o=title]', 'טיול');
  L = await go(); assert.equal(L.length, 2); assert.match(L[0], /טיול, כיתה ז1/); assert.match(L[1], /כיתה ח2/); assert.ok(!/123456|עזב/.test(L.join()));
  assert.equal(await p.locator('#ltr article').first().locator('thead th').count(), 5); assert.equal(await p.locator('#lts').count(), 0); await wide(); await journal('רשימות כיתה', 3);
  await back(); await p.fill('[data-o=cols]', '40'); await p.click('#ogo'); assert.equal(await p.locator('#ltr').count(), 0, 'too many columns');
  await p.check('[data-o=id]');   // left on: must not reach the staff screen
});

test('staff: a certificate of employment without salary, and what is missing stops it', async () => {
  const seal = c => p.evaluate(async ([c, w]) => { const uid = await Backend.uid(); MosditPeople.reset(); await LocalFiles.setNote(uid, 'people', await MosditPayments.seal(MosditPeople.clean({ v: 1, emp: { name: 'עמותה לדוגמה', num: '580000008' }, staff: [{ ...MosditPeople.blank(), ...c }] }), w, 'mosdit-people')); }, [c, PASS]);
  const at = async c => { await seal(c); await S.show(p, 'people'); await p.fill('#g1', PASS); await p.click('#pg button[type=submit]'); await p.click('[data-pt=cert]'); await p.waitForSelector('#ogo'); };
  await at({ id: 'a', name: 'דוגמה א', idn: ID, start: '2024-09-01', duties: 'מזכירות', scope: '75' }); await wide(); assert.equal(await p.isChecked('[data-o=sid]'), false);
  let [t] = await go(); assert.match(t, /דוגמה א, מועסק\/ת אצל עמותה לדוגמה \(מספר 580000008\) מיום 01\/09\/2024, בתפקיד מזכירות\./); assert.ok(!/123456782|75%|₪/.test(t)); await journal('אישור העסקה', 1);
  await back(); await p.check('[data-o=sid]'); await p.check('[data-o=scope]'); await p.fill('#orl', ''); [t] = await go(); assert.match(t, /123456782/); assert.match(t, /75% משרה/); assert.ok(!t.includes('בתפקיד'));
  await at({ id: 'b', name: 'דוגמה ב', start: '2027-09-01' }); assert.ok(await p.isDisabled('#ogo'), 'not employed yet');
  await at({ id: 'c', name: 'דוגמה ג', start: '2026-09-01', end: '2025-01-01' }); assert.ok(await p.isDisabled('#ogo'), 'the dates are the wrong way round');
});

/* only Chromium can make a PDF from a test */
test('a class of forty is one page of paper', { skip: H.BROWSER !== 'chromium' && 'no PDF in this browser' }, async () => {
  await S.show(p, 'students'); await p.click('[data-st=list]');
  const csv = [['מספר זהות', 'שם משפחה', 'שם פרטי', 'כיתה', 'תאריך כניסה'], ...Array.from({ length: 40 }, (_, i) => ['', 'לדוגמה ' + i, 'שם', 'ט3', '1.9.2026'])];
  await p.setInputFiles('#sx', { name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + csv.map(r => r.join(',')).join('\n')) });
  await p.click('#iy'); await p.waitForSelector('#sl table'); await p.click('[data-st=office]'); await opt('kind', 'list'); await opt('cls', 'ט3'); assert.match((await go())[0], /40 תלמידים/);
  await p.evaluate(() => dispatchEvent(new Event('beforeprint'))); const pdf = (await p.pdf({ format: 'A4', margin: { top: '12mm', bottom: '12mm', left: '12mm', right: '12mm' } })).toString('latin1');
  await p.evaluate(() => dispatchEvent(new Event('afterprint'))); assert.equal((pdf.match(/\/Type \/Page\b/g) || []).length, 1);
});

test('signing out empties what was chosen, and nothing broke on the way', async () => {
  assert.deepEqual(await p.evaluate(() => { MosditOffice.reset(); return Object.keys(localStorage).filter(k => /דוגמה|123456782/.test(localStorage[k])); }), []);
  S.clean();
});

test('a certificate carries the institution that the open list belongs to, and not the one chosen at the top', async () => {
  const user = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '111111', name: 'מוסד ראשון', amuta: '580000008', amuta_name: 'עמותה' }, { code: '222222', name: 'מוסד שני', amuta: '580000008', amuta_name: 'עמותה' }] });
  const c = await S.context(), q = await S.signIn(c, user);
  await q.selectOption('#ctxBody', 'i:111111'); await S.show(q, 'students');
  await q.setInputFiles('#sx', { name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeffמספר זהות,שם משפחה,שם פרטי,כיתה,תאריך כניסה\n' + ID + ',דוגמה,א,ז1,1.9.2026') });
  await q.click('#iy'); await q.waitForSelector('#sl table');
  for (const body of ['i:222222', '']) {
    await q.selectOption('#ctxBody', body); await S.show(q, 'students'); await q.click('[data-st=office]'); await q.click('#ogo'); await q.waitForSelector('#ltr article');
    const t = await q.innerText('#ltr'); assert.match(t, /מוסד ראשון/); assert.doesNotMatch(t, /מוסד שני/); await q.click('#ltb'); await q.waitForSelector('#ogo');
  }
  await c.close();
});
