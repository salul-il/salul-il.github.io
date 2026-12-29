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

test('parents: an empty form, also before there is a pupil, and only with what the list keeps', async () => {
  await S.show(p, 'timetable'); await p.evaluate(() => MosditStudents.reset()); await S.show(p, 'students'); await p.click('[data-st=office]');
  await p.click('#ofm'); assert.equal(await p.evaluate(() => document.activeElement.dataset.o), 'kind'); await wide();
  const L = await go(); assert.equal(L.length, 1); for (const w of ['מספר זהות', 'מספר דרכון', 'שם משפחה', 'שם פרטי', 'תאריך לידה', 'נרשם לכיתה', 'תשפ״ז', 'מוסד לדוגמה', 'לשימוש המזכירות']) assert.ok(L[0].includes(w), w);
  assert.ok(!/כתובת|טלפון|אלרג|תרופ|24\/12/.test(L[0]), 'nothing else is asked for, and no day of printing'); assert.equal(await p.locator('#ltr .fbox').count(), 17); await wide(); await journal('טופס ריק לפרטי תלמיד', 1);
  if (!process.env.BROWSER || process.env.BROWSER === 'chromium') { const pdf = await p.pdf({ format: 'A4', margin: { top: '12mm', bottom: '12mm', left: '12mm', right: '12mm' } }); assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 1, 'one page'); }
  const mark = () => p.evaluate(async () => { const old = window.print, seen = []; window.print = () => { dispatchEvent(new Event('beforeprint')); seen.push(document.querySelectorAll('#pmark').length); dispatchEvent(new Event('afterprint')); };
    document.querySelector('#ltp').click(); while (!seen.length) await new Promise(r => setTimeout(r, 20)); window.print(); await MosditExport.print('רשימה', 1); window.print = old; return seen; });
  assert.deepEqual(await mark(), [0, 1, 1], 'the empty form goes to parents without the name of the user, and only it');
  await back(); await p.selectOption('[data-o=fy]', { index: 1 }); assert.match((await go())[0], /תשפ״ח/); await back();
  await p.click('[data-st=list]'); await p.click('#sfp'); assert.equal(await p.inputValue('[data-o=kind]'), 'form', 'and from the list'); await opt('kind', 'cert'); assert.equal(await p.locator('#ofm').count(), 1);
});

test('a pile of forms is typed without the mouse', async () => {
  await p.click('[data-st=list]'); await p.selectOption('[data-s=g]', '7'); await p.fill('[data-s=p]', '1'); await p.fill('[data-s=from]', '2026-09-01'); await p.check('#sq'); await wide();
  const at = () => p.evaluate(() => document.activeElement.dataset.s), k = async s => { if (s) await p.keyboard.type(s); await p.keyboard.press('Enter'); }, msg = () => p.textContent('#sfm'), list = () => p.evaluate(() => MosditStudents.list().map(({ key, docs, ...s }) => s));
  assert.deepEqual([await p.inputValue('[data-s=g]'), await p.inputValue('[data-s=p]'), await p.inputValue('[data-s=from]')], ['7', '1', '2026-09-01'], 'what was chosen before the tick stays');
  await p.focus('[data-s=id]'); await k('123456789'); assert.equal(await at(), 'id'); assert.match(await msg(), /לא תקין/); await p.fill('[data-s=id]', '');
  await k(ID); assert.equal(await at(), 'name'); await k('דוגמה א'); assert.equal(await at(), 'birth'); await k('31022014'); assert.equal(await at(), 'birth'); assert.match(await msg(), /לא ברור/); await p.fill('[data-s=birth]', ''); await k('05032014');
  assert.equal(await at(), 'id', 'ready for the next form'); assert.equal(await p.inputValue('[data-s=id]'), ''); assert.match(await msg(), /נוסף: דוגמה א\. בכיתה ז1 יש תלמיד אחד/);
  await k(ID); assert.equal(await at(), 'id'); assert.match(await msg(), /כבר ברשימה/); await p.fill('[data-s=id]', ''); await k('000000018'); await k('<b>ב</b>'); await k(); assert.match(await msg(), /<b>ב<\/b>.*יש 2 תלמידים/);
  assert.deepEqual(await list(), [{ id: ID, name: 'דוגמה א', g: 7, p: '1', raw: '', track: '', birth: '2014-03-05', from: '2026-09-01', to: '' }, { id: '000000018', name: '<b>ב</b>', g: 7, p: '1', raw: '', track: '', birth: '', from: '2026-09-01', to: '' }]);
  await wide(); await p.click('#sl [data-e]'); assert.equal(await p.locator('#sq').count(), 0); assert.equal(await p.inputValue('[data-s=birth]'), '2014-03-05'); assert.equal(await p.locator('[data-s=to]').count(), 1, 'editing shows everything');
  await p.click('#sfc'); assert.ok(await p.isChecked('#sq')); await p.uncheck('#sq'); assert.equal(await p.getAttribute('[data-s=birth]', 'type'), 'date');
  assert.deepEqual(await p.evaluate(() => ['5.3.2014', '5/3/14', '050314', '5-3-2014', '29.2.2015', '1.1.2099', '2014', ''].map(MosditStudents.typedDay)), ['2014-03-05', '2014-03-05', '2014-03-05', '2014-03-05', '', '', '', '']);
});

test('forms for the next year go into the list of this year, and keep their class when the year changes', async () => {
  const r = await p.evaluate(() => { const M = MosditStudents, s = (key, o) => ({ key, id: '', name: key, g: 1, p: '1', raw: '', track: '', birth: '', from: '', to: '', docs: {}, ...o });
    const L = [s('a', { g: 5, birth: '2016-03-01' }), s('b', { from: '2027-09-01', birth: '2021-03-01' }), s('c', { from: '2026-09-01' }), s('d', { g: 6 }), s('e', { from: '2027-09-01', g: 7 }), s('f', { from: '2027-09-05', g: 0 })];
    const R = M.promote(L, 2027, 6), left = M.promote(L, 2027, 6, { b: { act: 'left' } }), C = M.check(L, 2027);
    return { rows: R.rows.map(x => [x.s.key, x.act, x.g]), list: R.list.map(x => [x.name, x.g, x.from]), n: R.n, left: left.list.map(x => x.name), warns: C.b.warns, now: M.inOn(L[1], '2026-12-24') }; });
  assert.deepEqual(r.rows, [['a', 'up', 6], ['b', 'new', 1], ['c', 'up', 2], ['d', 'done', 6], ['e', 'new', 7], ['f', 'fix', 0]]);
  assert.deepEqual(r.list, [['a', 6, '2027-09-01'], ['b', 1, '2027-09-01'], ['c', 2, '2027-09-01'], ['e', 7, '2027-09-01']]);
  assert.deepEqual(r.n, { new: 2, up: 2, stay: 0, done: 1, left: 0, fix: 1 }); assert.deepEqual(r.left, ['a', 'c', 'e']);
  assert.deepEqual(r.warns, [], 'the year of birth is checked against the year that the pupil starts'); assert.equal(r.now, false, 'not a pupil yet');
  /* the way there: the note under the form, the note above the pile, and the tab of the next year */
  await p.click('[data-st=office]'); await opt('kind', 'form'); await p.selectOption('[data-o=fy]', { index: 0 }); assert.ok(!(await p.textContent('#sbody')).includes('1.9.2027')); await p.selectOption('[data-o=fy]', { index: 1 }); assert.match(await p.textContent('#sbody'), /לטופס של תשפ״ח.*1\.9\.2027/); await opt('kind', 'cert');
  await p.click('[data-st=list]'); await p.check('#sq'); assert.match(await p.textContent('#sf'), /הרשימה היא של תשפ״ז\. טופס של תשפ״ח/); await wide();
  await p.selectOption('[data-s=g]', '1'); await p.fill('[data-s=from]', '2027-09-01'); const n = await p.evaluate(() => MosditStudents.list().length);
  for (const again of [false, true]) { await p.focus('[data-s=id]'); await p.keyboard.press('Enter'); await p.keyboard.type('ילד חדש'); await p.keyboard.press('Enter'); await p.keyboard.type('01032021'); await p.keyboard.press('Enter');
    const x = await p.textContent('#sfm'); assert.match(x, /נוסף: ילד חדש/); assert.equal(x.includes('יש כבר תלמיד בשם הזה'), again, x); assert.ok(!x.includes('שנתון'), x); }
  await p.click('[data-st=next]'); const t = await p.textContent('#sbody'); assert.match(t, /נרשמו לשנה הבאה2/); await wide();
  const row = p.locator('#sbody tr', { hasText: 'ילד חדש' }).first(); assert.equal(await row.locator('select').inputValue(), 'new'); assert.deepEqual(await row.locator('option').allTextContents(), ['נרשם לשנה הבאה', 'עזב']); assert.equal(await row.locator('td').nth(3).textContent(), 'א');
  await p.click('[data-st=list]'); await p.uncheck('#sq'); await p.evaluate(k => MosditStudents.list().splice(k), n); await p.click('[data-st=list]');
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
  await S.body(q, 'i:111111'); await S.show(q, 'students');
  await q.setInputFiles('#sx', { name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeffמספר זהות,שם משפחה,שם פרטי,כיתה,תאריך כניסה\n' + ID + ',דוגמה,א,ז1,1.9.2026') });
  await q.click('#iy'); await q.waitForSelector('#sl table');
  for (const body of ['i:222222', '']) {
    await S.body(q, body); await S.show(q, 'students'); await q.click('[data-st=office]'); await q.click('#ogo'); await q.waitForSelector('#ltr article');
    const t = await q.innerText('#ltr'); assert.match(t, /מוסד ראשון/); assert.doesNotMatch(t, /מוסד שני/); await q.click('#ltb'); await q.waitForSelector('#ogo');
  }
  await c.close();
});
