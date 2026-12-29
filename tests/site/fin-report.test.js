/* An audited report in PDF: a unit or a digit that is not read makes an amount wrong without a word. Invented numbers only. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, p;
before(async () => {
  S = await H.open(); p = await S.signIn(await S.context(), await S.server.addUser({ modules: await H.modules(S.server) }));
});
after(async () => { if (S) await S.stop(); });

/* a small balance sheet. fixed: the pieces of the line of the fixed assets, each [text, right edge, left edge] */
const read = (unit, fixed, more) => p.evaluate(([unit, fixed, more]) => {
  const L = (...c) => ({ page: 1, items: c.map(([s, x1, x0]) => ({ s, x1, x0, h: 10 })) });
  const r = window.FinReport.parse([L(['מאזן', 500, 460]), L([unit, 500, 420]), L([more, 500, 420]), L(['2025', 300, 270], ['2024', 200, 170]),
    L(['רכוש שוטף', 500, 440]), L(['מזומנים', 500, 450], ['1,000', 300, 270], ['900', 200, 180]), L(['1,000', 300, 270], ['900', 200, 180]),
    L(['רכוש קבוע, נטו', 500, 430], ...fixed)]);
  const f = r.rows.find(x => /קבוע/.test(x.name));
  return { unit: r.unit, unsure: r.unsure, cash: r.rows.find(x => /מזומנים/.test(x.name)).vals[2025], fixed: f && f.vals, why: f && f.why };
}, [unit, fixed, more || 'עמותת דוגמה']);
const WHOLE = [['505,000', 300, 260], ['480,000', 200, 160]];

test('thousands are multiplied only by a heading, and any other mention is said', async () => {
  for (const u of ['באלפי ש"ח', 'אלפי ש״ח', 'באלפי שקלים חדשים', 'באלפי ₪', 'אלפי ₪', 'באש"ח', 'אש״ח', "א' ש\"ח", 'ש"ח באלפים', '₪ באלפים', 'ליום 31.12.2025 אלפי ש״ח', 'באור 3 אלפי ש״ח', 'אלפי ש״ח אלפי ש״ח', 'ליום 31 באוגוסט 2025 אלפי ש״ח', '30 ביוני 2025 אלפי ש״ח', 'עמותת דוגמה (ע״ר) אלפי ש״ח', '(המשך) אלפי ש״ח', '1. אלפי ש״ח', 'ביאור 3א אלפי ש״ח', 'הסכומים מוצגים באלפי ש״ח, אלא אם כן צוין אחרת']) {
    const r = await read(u, WHOLE); assert.deepEqual([u, r.unit, r.cash, r.unsure], [u, 1000, 1000000, '']);
  }
  for (const u of ['ערבות בסך 500 אלפי ₪', 'ערבות בסך 500 אלפי ש״ח', 'ערבות בסך 500 אש״ח', "הלוואה של 250 א' ש״ח", '500 ש״ח באלפים', 'סניף א׳ ש״ח', 'ביאור א׳ ש״ח', 'הדוח בשקלים ולא באלפי ש״ח', 'הסכומים אינם באלפי ש״ח', 'הסכומים שלא באלפי ש״ח']) {
    const r = await read(u, WHOLE); assert.deepEqual([u, r.unit, r.unsure], [u, 1, 'ask']);
  }
  for (const u of ['ש"ח', 'בשקלים חדשים', '₪']) { const r = await read(u, WHOLE); assert.deepEqual([u, r.unit, r.unsure], [u, 1, '']); }
  /* one table in thousands, in a report that says shekels */
  const both = await read('נתוני התקציב באלפי ש״ח', WHOLE, 'בשקלים חדשים'); assert.deepEqual([both.unit, both.unsure], [1, 'ask']);
  assert.equal((await read('אשחר בע"מ', WHOLE)).unsure, 'none');
});

test('an amount that was cut or is missing never looks fine', async () => {
  assert.doesNotMatch((await read('ש"ח', WHOLE)).why, /חתוך|לא נמצא סכום/);
  /* the last digit is a piece of its own */
  const cut = await read('ש"ח', [['0', 300, 294], ['505,00', 294, 260], ['480,000', 200, 160]]);
  assert.match(cut.why, /חתוך/); assert.equal(cut.fixed[2024], 480000);
  assert.match((await read('ש"ח', [['480,000', 200, 160]])).why, /לא נמצא סכום לשנת 2025/);
  /* pieces with a space between them, and a line with no amount at all */
  assert.match((await read('ש"ח', [['000', 300, 285], ['505,', 279, 259], ['480,000', 200, 160]])).why, /חתוך/);
  const none = await read('ש"ח', []); assert.match(none.why, /לא נמצא סכום/); assert.deepEqual(none.fixed, { 2024: 0, 2025: 0 });
  assert.match((await read('ש"ח', [['0,000', 300, 275], ['480,000', 200, 160]])).why, /חתוך/);
  /* a zero that is printed is an amount */
  assert.doesNotMatch((await read('ש"ח', [['-', 285, 280], ['480,000', 200, 160]])).why, /לא נמצא סכום/);
});

test('a long line of heading words is read at once', { timeout: 20000 }, async () => {
  for (const u of ['בדוחות '.repeat(40) + 'קק', 'בדוח'.repeat(40) + 'ק ש״ח']) assert.deepEqual((await read(u, WHOLE)).unsure, 'none');
  for (const u of ['לדוחות כספיים ש״ח', 'ליום 31 בדצמבר 2025, לדוחות כספיים בש״ח']) assert.equal((await read(u, WHOLE)).unsure, '');
});

test('no errors, and no request to another site', () => S.clean());
