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

test('no errors, and no request to another site', () => S.clean());
