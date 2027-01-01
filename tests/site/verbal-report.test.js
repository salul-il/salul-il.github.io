/* The verbal report against the other reports of an audit: what is read from the PDF, the five highest paid, which must agree, and
   the number of employees, which is the one of form 126. Invented people and amounts, worked out by hand. The files follow the
   form of the registrar and annex 6: files/verbal.pdf (and the same pages as a picture) and files/annex.pdf. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, p;
before(async () => { S = await H.open(); p = await S.signIn(await S.context(), await S.server.addUser({ modules: await H.modules(S.server) })); });
after(async () => { if (S) await S.stop(); });

const csv = (name, rows) => ({ name: name + '.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')) });
const run = (v, pay, annex = true) => p.evaluate(([v, pay, annex]) => { const r = MosditAuditCheck.verbal(v, pay, annex), of = l => r.issues.filter(i => i.l === l).map(i => i.t); return { bad: of('bad'), warn: of('warn'), marks: r.marks.map(m => m && m.ok) }; }, [v, pay, annex]);
/* six people: gross 210,000, 200,000 ... 160,000, and a cost of 70,400 more */
const ALL = [...'אבגדהו'].map((x, i) => ({ id: '', name: x + ' עובד', g: 210000 - i * 10000, c: 280400 - i * 10000 }));
const PAY = { gross: ALL, gFrom: 'טופס 126', paid: ALL, n: 6, nFrom: 'טופס 126' }, NONE = { gross: null, gFrom: 'דוח עלות השכר', paid: null, n: null, nFrom: '' };
const five = (...change) => { const L = ALL.slice(0, 5).map((x, i) => ({ name: 'עובד ' + x.name[0], id: '', v: x.g, a: 280 - i * 10, unit: 1 })); change.forEach(([i, o]) => Object.assign(L[i], o)); return L; };
const file = n => ({ name: n, mimeType: 'application/pdf', buffer: require('fs').readFileSync(__dirname + '/files/' + n) });
const READ = [['דנה בדויה', '123456782', 210000], ['רון בדוי', '111111118', 200500], ['מיכל לדוגמה הדגמה', '222222226', 190000], ['אורי דמיוני', '333333334', 180000], ['נועם ניסיון', '444444442', 170000]].map(([name, id, g]) => ({ name, id, g }));

test('the gross is compared with form 126 and the annex with the cost', async () => {
  let r = await run({ rows: five(), n: 6 }, PAY); assert.deepEqual(r, { bad: [], warn: [], marks: [true, true, true, true, true] });
  const one = async (change, re) => { const r = await run({ rows: five([1, change]), n: 6 }, PAY); assert.equal(r.bad.length, 1, JSON.stringify(r)); assert.match(r.bad[0], re); assert.equal(r.marks[1], false); };
  await one({ v: 200002 }, /שהברוטו שלהם בדוח המילולי שונה מטופס 126: 1/);
  await one({ a: 272 }, /שהעלות שלהם בנספח ו׳ שונה מדוח עלות השכר: 1/);
  await one({ a: 0 }, /בדוח המילולי ולא בנספח ו׳: 1/); await one({ v: 0 }, /בנספח ו׳ ולא בדוח המילולי: 1/);
  await one({ a: 270400 }, /ב-₪ ולא באלפי ₪: 1/); await one({ v: 123456782, id: '123456782' }, /רשום מספר הזהות: 1/);
  r = await run({ rows: five([4, { name: 'ו עובד', v: 160000, a: 230 }]), n: 6 }, PAY); assert.match(r.bad.join(), /אינם בין חמשת הגבוהים בטופס 126: 1/);
  assert.match((await run({ rows: five().slice(0, 3), n: 6 }, PAY)).warn.join(), /הושוו 3 מתוך 5/);
  r = await run({ rows: [], n: null }, PAY); assert.deepEqual(r.bad, []); assert.match(r.warn.join(), /חייבים להתאים/);
});

test('without the payroll reports: the cost is not under the gross, and two people of one name are not guessed', async () => {
  assert.match((await run({ rows: five([0, { a: 209 }]), n: 6 }, NONE)).bad.join(), /נמוכה מהברוטו בדוח המילולי: 1/);
  assert.match((await run({ rows: five([0, { a: 210 }]), n: 6 }, NONE)).warn.join(), /שווה לברוטו\. העלות אמורה לכלול גם הפרשות: 1/);
  const twin = { ...PAY, gross: ALL.concat({ ...ALL[0], g: 90000 }) }, r = await run({ rows: five(), n: 6 }, twin); assert.deepEqual(r.bad, []); assert.equal(r.marks[0], null);
});

test('the number of employees is the one of form 126', async () => {
  const of = async (n, pay, m = null) => { const r = await run({ rows: five(), n, m }, pay), has = L => L.filter(t => /מספר העובדים/.test(t)).join(); return [has(r.bad), has(r.warn)]; };
  assert.deepEqual(await of(6, PAY), ['', '']); assert.match((await of(5, PAY))[0], /שונה מהמספר המצטבר לשנה בטופס 126/);
  assert.match((await of(5, NONE))[1], /עוד לא הועלה טופס 126/); assert.match((await of(5, NONE, 6))[0], /שונה/); assert.deepEqual(await of(6, NONE, 6), ['', '']);
  const r = await run({ rows: [], n: 0 }, { ...NONE, n: 0, nFrom: 'טופס 126' }); assert.deepEqual([r.bad, r.warn], [[], []], 'nobody is employed');
});

test('the figures are read from the PDF, from a scan, and from a file that holds every letter apart', async () => {
  const read = (n, kind, scan) => p.evaluate(async ([b, kind, scan]) => MosditAuditRead[kind](await MosditReaders.pdfLines(Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer, { scan })), [file(n).buffer.toString('base64'), kind, scan]);
  await S.show(p, 'audit');
  assert.deepEqual(await read('verbal.pdf', 'verbal'), { year: 2025, n: 6, rows: READ }); assert.deepEqual(await read('verbal-scanned.pdf', 'verbal', true), { year: 2025, n: 6, rows: READ });
  const A = await read('annex.pdf', 'annex'); assert.deepEqual(A.map(t => [t.year, t.rows.map(r => r.a)]), [[2024, [250, 230, 220, 210, 200]], [2025, [280, 260, 250, 240, 230]]]); assert.equal(A[1].rows[2].name, 'הדגמה מיכל לדוגמה', 'a name on two lines');
  assert.deepEqual(await p.evaluate(() => { const line = (s, y) => { let x = 500; return { page: 1, y, h: 10, items: [...s].flatMap(ch => { x -= ch === ' ' ? 3 : 5; return ch === ' ' ? [] : [{ s: ch, x0: x, x1: x + 5, h: 10 }]; }) }; };
    /* numbers come whole */ const num = (s, v, y) => { const l = line(s, y), x = Math.min(...l.items.map(i => i.x0)); l.items.push({ s: v, x0: x - 40, x1: x - 5, h: 10 }); return l; };
    return MosditAuditRead.verbal([line('מועסקים', 700), num('מספר המועסקים בשכר בעמותה בשנת הדוח )נכון לסוף שנת הדוח(', '1,136', 680), line('רשימת חמשת מקבלי השכר הגבוה בעמותה', 600), line('.1 דנה בדויה', 560), num('מספר זיהוי', '123456782', 540), num('שכר ברוטו שנתי בש"ח', '135,567', 500)]); }), { year: 0, n: 1136, rows: [{ name: 'דנה בדויה', id: '123456782', g: 135567 }] });
  assert.deepEqual(await read('trial.pdf', 'verbal'), { year: 0, n: null, rows: [] }); assert.deepEqual(await read('trial.pdf', 'annex'), []);
});

test('the screen: the files fill the table, a correction stays, and nothing personal is kept', async () => {
  await S.show(p, 'audit'); await p.fill('#aun', 'עמותה לדוגמה'); await p.click('#aunew [type=submit]'); await p.waitForSelector('#aufs');
  const up = async L => { await p.locator('#aufs').setInputFiles(L); await p.locator('#aust').getByText(/^נקרא/).waitFor(); }, as = (n, to) => ({ ...file(n), name: to });
  const f126 = (...more) => csv('טופס 126 לשנת 2025', [['ת"ז', 'שם עובד', 'ברוטו'], ...READ.map(r => [r.id, r.name, r.g]), ['000000018', 'עובדת שישית', '90000'], ...more]);
  const row = p.locator('#r-verbal25'), f = k => `[data-vb="verbal25|${k}"]`, out = p.locator('#vb-verbal25 [data-vr]'), marks = () => p.locator('#vb-verbal25 [data-vm]').allInnerTexts();
  await up([as('verbal.pdf', 'דוח מילולי 2025.pdf'), as('annex.pdf', 'נספח ו.pdf'), f126()]);
  assert.doesNotMatch(await row.innerText(), /לא תקין/); await p.click('[data-au=calc]');
  assert.deepEqual(await marks(), Array(5).fill('תואם')); assert.match(await out.innerText(), /הנתונים תואמים/);
  assert.equal(await p.inputValue(f('n')), '6'); assert.equal(await p.inputValue(f('m')), '6'); assert.equal(await p.inputValue(f('a|2')), '250'); assert.equal(await p.locator('#vb-verbal26').count(), 0);
  if (process.env.SHOT) await p.locator('#vb-verbal25').screenshot({ path: process.env.SHOT });
  await p.fill(f('v|0'), '210,900'); await p.fill(f('n'), '5'); await p.locator(f('n')).blur();
  assert.match((await marks())[0], /הברוטו שונה מטופס 126/); assert.match(await out.innerText(), /לתקן: מספר העובדים/);
  await p.click('[data-au=board]'); assert.match(await row.innerText(), /לא תקין[\s\S]*שונה מטופס 126: 1/);
  const kept = () => p.evaluate(async () => JSON.stringify(await LocalFiles.getNote(await Backend.uid(), 'strength-audit')));
  await p.waitForFunction(async () => /שונה מטופס 126/.test(JSON.stringify(await LocalFiles.getNote(await Backend.uid(), 'strength-audit')))); assert.doesNotMatch(await kept(), /בדוי|דמיוני|210900|210,900|123456782/);
  /* back to what the files say, after a question */
  await p.click('[data-au=calc]'); await p.click('[data-vf]'); await p.locator('.ask button').first().click(); assert.equal(await p.inputValue(f('v|0')), '210000');
  /* another visit: nothing typed is left, and the finding stays */
  await p.fill(f('n'), '5'); await p.locator(f('n')).blur(); await p.waitForFunction(async () => /לתקן|שונה מהמספר המצטבר/.test(JSON.stringify(await LocalFiles.getNote(await Backend.uid(), 'strength-audit'))));
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'audit'); await p.click('[data-au=calc]'); assert.equal(await p.inputValue(f('name|0')), ''); await p.click('[data-au=board]'); assert.match(await row.innerText(), /שונה מהמספר המצטבר/);
  /* a scan is read by itself, and the user is told to check it */
  await p.locator('[data-fa=verbal25]').setInputFiles(as('verbal-scanned.pdf', 'סריקה.pdf')); await row.getByText('נקראו מסריקה').waitFor(); await p.click('[data-au=calc]'); assert.equal(await p.inputValue(f('v|1')), '200500');
  /* a report that was uploaded before the rule: not compared yet */
  await p.evaluate(async () => { const u = await Backend.uid(), d = await LocalFiles.getNote(u, 'strength-audit'); delete d.list[0].docs.verbal25.calc; d.list[0].docs.verbal25.seen = true; await LocalFiles.setNote(u, 'strength-audit', d); });
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'audit'); assert.match(await row.innerText(), /חייבים להתאים/); S.clean();
});
