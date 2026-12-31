/* The verbal report against the other reports of an audit: the five highest paid must agree, and the number of employees is
   compared only after it is known whether it counts December or the whole year. Invented people and amounts, worked out by hand. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, p;
before(async () => { S = await H.open(); p = await S.signIn(await S.context(), await S.server.addUser({ modules: await H.modules(S.server) })); });
after(async () => { if (S) await S.stop(); });

const csv = (name, rows) => ({ name: name + '.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')) });
const run = (v, pay, annex = true) => p.evaluate(([v, pay, annex]) => { const r = MosditAuditCheck.verbal(v, pay, annex); return { bad: r.issues.filter(i => i.l === 'bad').map(i => i.t), warn: r.issues.filter(i => i.l === 'warn').map(i => i.t), marks: r.marks.map(m => m && m.ok) }; }, [v, pay, annex]);
const NONE = { paid: null, dec: null, year: null }, five = (...a) => ['א', 'ב', 'ג', 'ד', 'ה'].map((x, i) => ({ name: 'עובד ' + x, v: 300400 - i * 10000, a: a[i] ?? 300 - i * 10, unit: 1 }));

test('the five highest paid must agree with the annex, to the rounding of thousands', async () => {
  let r = await run({ rows: five(), n: 40, m: 40, basis: 'dec' }, NONE); assert.deepEqual([r.bad, r.warn], [[], []]); assert.deepEqual(r.marks, [true, true, true, true, true]);
  r = await run({ rows: five(299), n: 40, m: 40, basis: 'dec' }, NONE); assert.equal(r.bad.length, 1); assert.match(r.bad[0], /שונה מנספח ו׳: 1/); assert.equal(r.marks[0], false);
  r = await run({ rows: five(0), n: 40, m: 40, basis: 'dec' }, NONE); assert.equal(r.marks[0], false, 'not in the annex at all');
  r = await run({ rows: five().slice(0, 3), n: 40, m: 40, basis: 'dec' }, NONE); assert.match(r.warn.join(), /הושוו 3 מתוך 5/);
  r = await run({ rows: [], n: null, basis: '' }, NONE); assert.deepEqual(r.bad, []); assert.match(r.warn.join(), /חייבים להתאים/);
});

test('against the payroll report: another amount, another person, and gross in place of the cost', async () => {
  const paid = [...'אבגדהו'].map((x, i) => ({ name: x + ' עובד', c: 300400 - i * 10000, g: 200400 - i * 10000 })), pay = { ...NONE, paid }, rest = { n: 6, m: 6, basis: 'year' };
  assert.deepEqual((await run({ rows: five(), ...rest }, pay)).bad, []);
  let L = five(); L[1].v = 291400; L[1].a = 291; assert.match((await run({ rows: L, ...rest }, pay)).bad.join(), /שונה מדוח עלות השכר: 1/);
  L = five(); L[4] = { name: 'עובד ו', v: 250400, a: 250, unit: 1 }; assert.match((await run({ rows: L, ...rest }, pay)).bad.join(), /אינם בין חמשת הגבוהים.*: 1/);
  L = five(); L[0].v = 200400; L[0].a = 200; const r = await run({ rows: L, ...rest }, pay); assert.deepEqual(r.bad, []); assert.match(r.warn.join(), /שווה לברוטו ולא לעלות השכר: 1/);
});

test('the number of employees: nothing is said to differ until it is known what it counts', async () => {
  const pay = { paid: null, dec: 40, year: 55, from: 'טופס 126' }, at = async (n, basis) => (await run({ rows: five(), n, basis }, pay)).warn.join();
  assert.match(await at(55, ''), /לבדוק אם מספר העובדים בדוח המילולי מתייחס לחודש דצמבר או למצטבר השנתי/); assert.doesNotMatch(await at(55, ''), /שונה/);
  assert.equal(await at(40, 'dec'), ''); assert.equal(await at(55, 'year'), '');
  assert.match(await at(55, 'dec'), /שונה.*דצמבר.*הוא שווה למספר של מצטבר לכל השנה/); assert.match(await at(41, 'year'), /שונה/); assert.doesNotMatch(await at(41, 'year'), /הוא שווה/);
  assert.deepEqual(await p.evaluate(() => ['מספר המועסקים בשכר בעמותה בשנת הדוח (נכון לסוף שנת הדוח)', 'מספר המועסקים בשכר 146', 'מספר החברים (נכון לסוף שנת הדוח)'].map(MosditAuditCheck.verbalBasis)), ['dec', '', '']);
});

test('the screen: figures come from the reports, a mismatch reaches the board, and no name is kept', async () => {
  await S.show(p, 'audit'); await p.fill('#aun', 'עמותה לדוגמה'); await p.click('#aunew [type=submit]'); await p.waitForSelector('#aufs');
  await p.locator('#aufs').setInputFiles([
    { name: 'דוח מילולי 2025.pdf', mimeType: 'application/pdf', buffer: require('fs').readFileSync(__dirname + '/files/trial.pdf') },
    csv('טופס 126 לשנת 2025', [['ת"ז', 'שם עובד', 'ברוטו'], ['123456782', 'דנה בדויה', '900'], ['000000018', 'רון בדוי', '800']]),
    csv('דוח עלות שכר', [['12/2025 - 12/2025'], ['ת"ז', 'שם עובד', 'ברוטו', 'סה"כ עלות'], ['123456782', 'דנה בדויה', '100', '110']])]);
  const row = p.locator('#r-verbal25'); await row.getByText('חייבים להתאים').waitFor();
  assert.match(await row.innerText(), /דצמבר או למצטבר השנתי/);
  await p.click('[data-au=calc]'); const f = k => `[data-vb="verbal25|${k}"]`, out = p.locator('#vb-verbal25 [data-vr]');
  assert.equal(await p.locator('#vb-verbal26').count(), 0);
  await p.fill(f('n'), '2'); await p.selectOption(f('basis'), 'dec'); assert.equal(await p.inputValue(f('m')), '1'); assert.match(await out.innerText(), /שווה למספר של מצטבר/);
  await p.selectOption(f('basis'), 'year'); assert.equal(await p.inputValue(f('m')), '2'); assert.doesNotMatch(await out.innerText(), /שונה/);
  await p.fill(f('name|0'), 'דנה סודית'); await p.fill(f('v|0'), '312,400'); await p.fill(f('a|0'), '350'); await p.locator(f('a|0')).blur();
  assert.match(await p.locator('#vb-verbal25 [data-vm="0"]').innerText(), /שונה מנספח ו׳/);
  if (process.env.SHOT) await p.locator('#vb-verbal25').screenshot({ path: process.env.SHOT });
  await p.click('[data-au=board]'); assert.match(await row.innerText(), /לא תקין[\s\S]*שונה מנספח ו׳: 1/);
  const kept = () => p.evaluate(async () => JSON.stringify(await LocalFiles.getNote(await Backend.uid(), 'strength-audit')));
  await p.waitForFunction(async () => /שונה מנספח/.test(JSON.stringify(await LocalFiles.getNote(await Backend.uid(), 'strength-audit')))); assert.doesNotMatch(await kept(), /סודית|312/);
  /* another visit: the finding stays although what was typed is gone, also when other parts are opened */
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'audit'); await p.click('[data-au=calc]'); assert.equal(await p.inputValue(f('name|0')), ''); await p.click('[data-au=board]');
  assert.match(await row.innerText(), /שונה מנספח ו׳: 1/);
  /* a report that was uploaded before the rule: not compared yet */
  await p.evaluate(async () => { const u = await Backend.uid(), d = await LocalFiles.getNote(u, 'strength-audit'); delete d.list[0].docs.verbal25.calc; d.list[0].docs.verbal25.seen = true; await LocalFiles.setNote(u, 'strength-audit', d); });
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'audit'); assert.match(await row.innerText(), /חייבים להתאים/); S.clean();
});
