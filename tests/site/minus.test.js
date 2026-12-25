/* Amounts below zero, as people and programs write them: (500), 500-, a long dash, hidden direction marks.
   A bracket that is lost turns an expense into an income without a word, so every reader of files is checked. Invented numbers only. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const FORMS = ['-1,234.50', '(1,234.50)', '1,234.50-', '₪(1,234.50)', '(₪1,234.50)', '-₪1,234.50', '\u200e-1,234.50', '\u202a-1,234.50\u202c', '\u22121,234.50', '\u20131,234.50', '(-1,234.50)', '1234.5-'];
let S, p;
before(async () => {
  S = await H.open(); p = await S.signIn(await S.context(), await S.server.addUser({ modules: await H.modules(S.server) }));
});
after(async () => { if (S) await S.stop(); });

test('a minus in a file is never lost', async () => {
  const got = await p.evaluate(async forms => {
    const need = ['TrialBalance', 'FinReport', 'BankBook', 'MitarData', 'MosditAuditCheck'].filter(k => !window[k]); if (need.length) return { need };
    /* the helpers that every calculator gets */
    const H = await new Promise(done => { const o = window.MosditCalcs.strength; window.MosditCalcs.strength = function (m, t, h) { window.MosditCalcs.strength = o; done(h); return o.apply(this, arguments); }; location.hash = 'strength'; });
    const out = {};
    for (const f of forms) {
      const t = window.TrialBalance.parse([['חשבון', 'שם חשבון', 'יתרה'], ['1', 'קופה', '5000'], ['2', 'אחזקת מבנה', '700'], ['3', 'ספקים', f]], H.findCol);
      const b = window.BankBook.parse([['תאריך', 'תיאור', 'חובה', 'זכות', 'יתרה'], ['01/01/2026', 'הפקדה', '', '100', f]], H);
      const m = window.MitarData.rows([['חודש תחולה', 'תאור נושא', 'יתרת ביצוע החודש'], ['01/2026', 'שכ"ל', f]], H);
      const r = window.FinReport.template([{ name: '', rows: [['סעיף', '2025'], ['מזומנים', f]] }], [['cash', 'מזומנים']]);
      out[f] = [t.accounts.find(a => a.code === '3')?.net, b?.rows[0]?.bal, m[0].exec, r?.rows[0]?.vals[2025], H.num(f)];
    }
    return out;
  }, FORMS);
  assert.deepEqual(got, Object.fromEntries(FORMS.map(f => [f, Array(5).fill(-1234.5)])));
});

test('a number that a PDF holds in pieces keeps its brackets', async () => {
  const joined = await p.evaluate(() => [[')', '1,234.50', '('], ['(', '₪', '500', ')'], ['1,234', '-']].map(t => window.TrialBalance.tokens(t.map((s, i) => ({ s, x0: 100 - i * 10, x1: 110 - i * 10, h: 10 }))).map(i => i.s)));
  assert.deepEqual(joined, [['(1,234.50)'], [')500₪('], ['-1,234']]);
  /* pieces with a space between them are different numbers */
  assert.equal(await p.evaluate(() => window.TrialBalance.tokens([{ s: '12', x0: 100, x1: 110, h: 10 }, { s: '1,500.00', x0: 50, x1: 90, h: 10 }]).length), 2);
});

test('agorot after a comma are never read as 100 times the amount, and the reason is told', async () => {
  const r = await p.evaluate(async () => {
    const H = await new Promise(done => { const o = window.MosditCalcs.strength; window.MosditCalcs.strength = function (m, t, h) { window.MosditCalcs.strength = o; done(h); return o.apply(this, arguments); }; location.hash = ''; setTimeout(() => { location.hash = 'strength'; }, 50); });
    const book = rows => ({ readBook: async () => [{ name: '', rows }], findCol: H.findCol, xlDate: H.xlDate, labels: [['cash', 'מזומנים']], progress() {} }), file = new File(['a'], 'a.csv'), P = window.MosditExport.point;
    const why = async f => { try { return await f(); } catch (e) { return e.user || String(e); } }, tb = (a, b, c) => [['חשבון', 'שם חשבון', 'חובה', 'זכות'], ['1', 'קופה', a, ''], ['2', 'ספקים', '', b], ['3', 'אחזקת מבנה', c, ''], ['4', 'תרומות', '', c]];
    const some = await window.TrialBalance.read(file, book(tb('1234,50', '1234,50', '700')));
    const year = [['מאזן ליום 31 בדצמבר 2025'], ['', '2025', '2024'], ['רכוש שוטף'], ['מזומנים', '1234,50', '700'], ['חייבים', '300', '200'], ['סה"כ', '1534.5', '900']];
    const fin = await why(() => window.FinReport.read(file, book(year)));
    const bank = window.BankBook.parse([['תאריך', 'תיאור', 'חובה', 'זכות', 'יתרה'], ['01/01/2026', 'הפקדה', '', '100', '100'], ['02/01/2026', 'הפקדה', '', '50,25', '150,25']], H);
    const cost = window.MosditAuditCheck.costReport([{ name: '', rows: [['מספר עובד', 'שם עובד', 'ברוטו', 'סך העלות'], ['1', 'עובד א', '1000', '1200'], ['2', 'עובד ב', '1000,50', '1200']] }]);
    return { point: ['1234,50', '(1.234,50)', '₪5,00-', '1,234.50', '1,234', '1,2', '1,234,567', '12,345'].map(P),
      some: [some.accounts.map(a => a.code), some.warn[0]], all: await why(() => window.TrialBalance.read(file, book(tb('1234,50', '1234,50', '7,00')))),
      fin: fin.rows ? fin.rows.filter(x => x.name === 'מזומנים').map(x => [x.vals, x.why]) : fin, bank: [bank.rows.length, bank.warn[0]], cost: [cost.sum.gross, cost.issues[0].t],
      mitar: await why(() => window.MitarData.load([new File(['חודש תחולה,תאור נושא,יתרת ביצוע החודש\n01/2026,דוגמה,"500,25"'], 'm.csv')], H)) };
  });
  assert.deepEqual(r.point, [true, true, true, false, false, false, false, false]);
  assert.deepEqual(r.some[0], ['3', '4']); assert.match(r.some[1], /פסיק במקום נקודה.*לא נקלטו: 2/); assert.match(r.all, /המאזן לא נקלט.*לא נקלטו: 4/);
  assert.equal(r.fin.length, 1, JSON.stringify(r.fin)); assert.deepEqual(r.fin[0][0], { 2024: 700, 2025: 0 }); assert.match(r.fin[0][1], /2025 כתוב עם פסיק/);
  assert.equal(r.bank[0], 1); assert.match(r.bank[1], /פסיק/); assert.equal(r.cost[0], 1000); assert.match(r.cost[1], /פסיק.*: 1\./);
  assert.equal(r.mitar.files, 0); assert.match(r.mitar.bad[0], /פסיק/);
});

test('no errors, and no request to another site', () => S.clean());
