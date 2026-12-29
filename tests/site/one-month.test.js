/* One institution, one month, and the month after it (M-179). The people of the institution work on their own computers: a secretary sends
   requests, the manager of the owner approves, the bookkeeper pays, reads the files, keeps the budget and closes the month. The
   same sum must be on every screen that shows it, for everybody, and going from one screen, month or computer to the next must not
   count anything twice or lose it. A second institution of the same owner is there so that a sum that leaks from it is found.
   consistency.test.js compares the screens inside one month; here are the roles, two months that touch and overlap, and the
   ways between the screens. Every sum was calculated by hand from the data below. The strength model is not opened. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs');
const H = require('./harness.js'), stub = require('./supabase-stub.js');
const A = 'מוסד לדוגמה', B = 'מוסד שני לדוגמה', CA = '900001', CB = '900002', PASS = 'Example-pass-1';
const P = {}, users = {};
let S, q, broken, sealed;

/* ---------- the files. The balance of the main account goes on from one file to the next ---------- */
const csv = (name, rows) => ({ name, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(c => `"${c}"`).join(',')).join('\r\n')) });
const bank = (name, open, l) => { let bal = open; return csv(name, [['תאריך', 'תיאור', 'חובה', 'זכות', 'יתרה'], ...l.map(([d, t, n]) => { bal = Math.round((bal + n) * 100) / 100; return [d, t, n < 0 ? -n : '', n > 0 ? n : '', bal]; })]); };
const PAID = ['26/11/2026', 'ספק ניקיון לדוגמה', -1170.5], MOVE = ['30/11/2026', 'העברה לחשבון חיסכון', -5000];
/* 50,000 - 20,000.20 + 31,000.40 + 300 + 300 - 1,170.50 - 5,000 = 55,429.70 */
const NOV = bank('nov.csv', 50000, [['05/11/2026', 'משכורות', -20000.2], ['10/11/2026', 'משרד החינוך', 31000.4], ['12/11/2026', 'העברה אלון דוגמה', 300], ['12/11/2026', 'העברה ברוש דוגמה', 300], PAID, MOVE]);
/* from 26 November, so the last two movements are in both files: 61,600.20 before them.
   55,429.70 - 21,000.30 + 32,500.55 + 400 - 3,000.10 - 120.30 - 25 = 64,184.55 */
const DEC = bank('dec.csv', 61600.2, [PAID, MOVE, ['05/12/2026', 'משכורות', -21000.3], ['10/12/2026', 'משרד החינוך', 32500.55], ['12/12/2026', 'העברה אלון דוגמה', 400], ['15/12/2026', 'אולמי לדוגמה', -3000.1], ['16/12/2026', 'העברה נועם לדוגמה', -120.3], ['31/12/2026', 'עמלת ניהול חשבון', -25]]);
const SAVE = bank('save.csv', 0, [['30/11/2026', 'זיכוי מהחשבון הראשי', 5000], ['31/12/2026', 'ריבית זכות', 12.34]]);
const HEAD = ['סמל מוטב', 'חודש חישוב', 'חודש תחולה', 'תאור נושא', 'סך הכל מגיע', 'שולם', 'יתרת ביצוע החודש'], mt = (paid, of, what, sum) => [CA, paid, of, what, sum, sum, sum];
/* paid in 11: 30,000.15 + 1,000.25 for 10 = 31,000.40. Paid in 12: 31,500.55 + 1,000 for 11 = 32,500.55, as in the bank */
const M11 = [mt('11/2026', '11/2026', 'שרתים', 30000.15), mt('11/2026', '10/2026', 'שרתים', 1000.25)], M12 = [mt('12/2026', '12/2026', 'שרתים', 31500.55), mt('12/2026', '11/2026', 'שרתים', 1000)];
const cost = (m, a, b) => csv('cost' + m + '.csv', [[`דוח עלות שכר ${m}/2026-${m}/2026`], ['מספר עובד', 'שם עובד', 'ברוטו', 'פנסיה', 'סה״כ עלות'], ['1', 'דוגמה א', a[0], a[1], a[2]], ['2', 'דוגמה ב', b[0], b[1], b[2]]]);
const PAY11 = cost('11', [12000.1, 3000.05, 15000.15], [9000.1, 2000.1, 11000.2]), PAY12 = cost('12', [12500.2, 3100.05, 15600.25], [9200.1, 2300.1, 11500.2]);   // 26,000.35 and 27,100.45

/* ---------- helpers ---------- */
const plain = s => s.replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
const text = async (p, s = '#main') => plain(await p.locator(s).first().evaluate(e => e.innerText + ' ' + [...e.querySelectorAll('option')].map(o => o.textContent).join(' ')).catch(() => ''));
const has = async (p, s, ...want) => { let v = ''; for (let i = 0; i < 50; i++) { v = await text(p, s); if (want.every(w => w instanceof RegExp ? w.test(v) : v.includes(w))) return v; await p.waitForTimeout(100); } assert.fail(`${s}: missing ${want.filter(w => !(w instanceof RegExp ? w.test(v) : v.includes(w))).join(' | ')} in: ${v.slice(0, 1800)}`); };
const row = async (p, s, first) => { let r; for (let i = 0; i < 50 && !r; i++) { if (i) await p.waitForTimeout(100); r = (await p.$$eval(s + ' tr', l => l.map(x => [...x.children].map(c => c.innerText)))).find(x => plain(x[0] || '') === first); } assert.ok(r, `${s}: no row ${first}`); return r.map(plain); };
const body = async (p, v) => { await S.body(p, v); await S.settle(p); };
const report = async (p, m) => { await S.show(p, 'monthly'); if (await p.locator('#mm').count() === 0) await p.click('[data-mv=report]'); await p.waitForSelector('#mm'); await p.selectOption('#mm', m); await S.settle(p); return text(p, '#mr'); };
const kept = p => p.waitForTimeout(500);                  // the browser keeps a change a moment after it was made
const file = async (p, press) => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(press)]); return fs.readFileSync(await d.path()); };
const act = async (p, what, a, on) => { const li = p.locator('#main .ulist > li', { hasText: what }).first(); if (on) await li.locator('[data-x=paid_on]').fill(on); await li.locator(`[data-a="${a}"]`).click(); if (a === 'approve') { const yes = p.locator('.ask button', { hasText: 'אישור' }).first(); await yes.click(); } await p.waitForFunction(([w, a]) => ![...document.querySelectorAll('#main .ulist > li')].some(l => l.innerText.includes(w) && l.querySelector(`[data-a="${a}"]`)), [what, a]); };
const expenses = async (p, tab) => { await S.show(p, 'expenses'); await p.click(`[data-t="${tab}"]`); await S.settle(p); };

/* another day on the computer of this person. After more than 8 hours the site asks to sign in again, as it does every morning */
async function day(k, at) {
  let p = P[k]; const u = users[k];
  if (!p) return P[k] = await S.signIn(await S.context({ at: new Date(at), acceptDownloads: true }), u);
  await p.context().clock.setFixedTime(new Date(at)); await p.goto(S.HOME); await p.reload(); await p.waitForSelector('#app:not([hidden]), #v-login:not([hidden])');
  if (await p.locator('#v-login').isVisible()) { await p.waitForFunction(() => window.turnstile && window.turnstile.o); await p.fill('#li-email', u.email); await p.fill('#li-pass', stub.PASSWORD); await p.click('#v-login button[type=submit]'); }
  await p.waitForSelector('#app:not([hidden]), #v-mfa:not([hidden])'); if (await p.locator('#v-mfa').isVisible()) { await p.locator('#v-mfa input').first().fill(stub.CODE); await p.locator('#v-mfa button').first().click(); }
  await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1'); await S.loaded(p); return p;
}
const step = (name, fn) => test(name, async t => { if (broken) return t.skip('stopped at: ' + broken); try { await fn(); } catch (e) { broken = name; throw e; } });

before(async () => {
  S = await H.open(); q = (...a) => S.server.root.query(...a); const mods = await H.modules(S.server);
  const inst = [[CA, A], [CB, B]].map(([code, name]) => ({ code, name, amuta: '580000008', amuta_name: 'עמותה לדוגמה' }));
  const org = async (kind, parent, name) => (await q('insert into public.orgs(kind,parent,name,modules,license_until) values($1,$2,$3,$4,$5) returning id', [kind, parent, name, ['expenses', 'upkeep'], parent ? null : '2099-01-01'])).rows[0].id;
  const owner = await org('owner', null, 'בעלות לדוגמה'), a = await org('institution', owner, A), b = await org('institution', owner, B);
  const join = async (k, name, role, l) => { users[k] = await S.server.addUser({ modules: mods, max_institutions: 3, institutions: inst }, { full_name: name });
    for (const o of l) await q('insert into public.org_members(org_id,user_id,role,perms) values($1,$2,$3,$4)', [o, users[k].id, role, JSON.stringify(role === 'staff' ? { expenses: 'write' } : {})]); };
  await join('office', 'נועם לדוגמה', 'staff', [a, b]); await join('boss', 'דנה לדוגמה', 'manager', [owner]); await join('books', 'טל לדוגמה', 'staff', [owner]);
});
after(async () => { if (S) await S.stop(); });

/* ---------- November ---------- */
step('the secretary asks, the manager approves, and the bookkeeper sees the same sums', async () => {
  const p = await day('office', '2026-11-22T10:00:00+02:00');
  await expenses(p, 'activity'); const sel = await p.locator('#fo').count(); if (sel) await p.selectOption('#fo', { label: A });
  await p.fill('#ft', 'מסיבת חנוכה'); await p.fill('#fp', 'פעילות חברתית'); await p.fill('#fd', '2026-12-10'); await p.fill('#fi [data-c=name]', 'אולם'); await p.fill('#fi [data-c=supplier]', 'אולמי לדוגמה'); await p.fill('#fi [data-c=plan]', '3,000'); await p.click('#rf button[type=submit]'); await has(p, '#rl', 'מסיבת חנוכה');
  const spend = async (org, title, supplier, sum, no, part, on = '2026-11-20', to = 'supplier', activity = '') => { await expenses(p, 'expense'); await p.selectOption('#fo', { label: org }); if (activity) await p.selectOption('#fa', await p.locator('#fa option', { hasText: activity }).getAttribute('value')); await p.fill('#ft', title); await p.fill('#fs', supplier); await p.fill('#fv', sum); await p.fill('#fd', on); await p.selectOption('#fk', 'invoice'); await p.fill('#fx', no); await p.selectOption('#fy', to); await p.fill('#fp', part); await p.click('#rf [data-send]'); await has(p, '#rl', title); };
  P.spend = spend;
  await spend(A, 'ניקיון נובמבר', 'ספק ניקיון לדוגמה', '1,170.50', '7001', 'אחזקה'); await spend(A, 'תיקון ברז', 'אינסטלטור לדוגמה', '450.25', '7002', 'אחזקה'); await spend(A, 'הצעה שנדחתה', 'ספק אחר לדוגמה', '999.99', '7003', 'אחזקה'); await spend(B, 'חשמל לשני', 'חברת חשמל לדוגמה', '77.70', '7004', 'שונות');
  const m = await day('boss', '2026-11-23T10:00:00+02:00');
  await S.show(m, 'account'); await m.click('#mfa-on'); await m.fill('#mfa-box [data-in] input', stub.PASSWORD); await m.click('#mfa-box [type=submit]'); await m.fill('#mfa-box .enroll input', stub.CODE); await m.click('#mfa-box .enroll button'); await has(m, '#main', 'כיבוי אימות דו-שלבי'); await m.reload(); await m.waitForSelector('#app:not([hidden])'); await m.waitForSelector('#main h1'); await S.loaded(m);
  await expenses(m, 'expense'); await has(m, '#rl', '₪1,170.50', '₪450.25', '₪999.99', '₪77.70');
  for (const t of ['ניקיון נובמבר', 'תיקון ברז', 'חשמל לשני']) { await act(m, t, 'approve'); }
  const li = m.locator('#main .ulist > li', { hasText: 'הצעה שנדחתה' }); await li.locator('[data-n]').fill('יקר מדי'); await li.locator('[data-a=reject]').click(); await has(m, '#rl', 'נדחתה');
  await expenses(m, 'activity'); await act(m, 'מסיבת חנוכה', 'approve');
  /* 1,170.50 + 450.25 + 77.70 = 1,698.45 */
  const b = await day('books', '2026-11-26T10:00:00+02:00'); await expenses(b, 'pay'); await has(b, '#main .kpis', '₪1,698.45'); await expenses(m, 'pay'); await has(m, '#main .kpis', '₪1,698.45');
  assert.equal((await row(b, '#main table', A))[1], '₪1,620.75'); assert.equal((await row(b, '#main table', B))[1], '₪77.70');
});

step('what was approved goes to the payments once, also after the encrypted file was closed and opened', async () => {
  const b = P.books; await body(b, 'i:' + CA); await expenses(b, 'pay'); await b.click('#ra'); await has(b, '#rb [data-tell]', 'הועתקו 2 תשלומים. תשלום אחד שייך למוסד אחר ולא הועתק'); await b.click('#ra'); await has(b, '#rb [data-tell]', 'כל התשלומים כבר הועתקו'); await S.show(b, 'payments'); await b.click('[data-pt=pay]');
  /* the list of payments is of the institution that is chosen: 1,170.50 + 450.25, without the 77.70 of the other one */
  await has(b, '#main .res', '₪1,620.75');
  await b.click('[data-pt=list]'); await b.fill('#ep', PASS); await b.fill('#ep2', PASS); sealed = await file(b, '#es');
  await expenses(b, 'pay'); await act(b, 'ניקיון נובמבר', 'pay', '2026-11-26'); await expenses(b, 'pay'); await act(b, 'חשמל לשני', 'pay', '2026-11-26'); await has(b, '#main .kpis', '₪450.25', '₪1,248.20');
});

step('the yearly budget, and what was paid in November enters it once', async () => {
  const b = P.books;
  await b.evaluate(async ([A, B, CA, CB]) => { const id = await Backend.uid(), n = (o, l) => ({ ...o, amuta: '580000008', year: 'תשפ״ז', parts: l.map(([name, amount]) => ({ name, amount })) }), kid = (id, name, cls) => ({ id, name, cls, parent: '' });
    await LocalFiles.setNote(id, 'orgbudget', [
      n({ id: 'b1', name: A, inst: CA, frame: '270000', acts: [{ id: 'x1', cat: 'מסיבה', name: 'מסיבת חנוכה', part: 'פעילות חברתית', items: [{ name: 'אולם', supplier: 'אולמי לדוגמה', plan: '3000', actual: '' }, { name: 'הגברה', supplier: '', plan: '800', actual: '' }] }] }, [['שכר', '240000'], ['אחזקה', '20000'], ['פעילות חברתית', '10000']]),
      n({ id: 'b2', name: B, inst: CB, frame: '100000', acts: [] }, [['שונות', '100000']])]);
    /* 100 a month from 10 September */
    const list = (id, name, inst, kids) => ({ id, name, inst, amuta: '580000008', year: 'תשפ״ז', kids, charges: [{ id: 'c1', name: 'תל״ן', type: 'תל״ן', ag: 100000, due: '2026-09-10', n: 10, cls: '' }], over: {}, pays: [] });
    await LocalFiles.setNote(id, 'parents', [list('la', A, CA, [kid('k1', 'אלון דוגמה', 'ז1'), kid('k2', 'ברוש דוגמה', 'ז1'), kid('k3', 'גפן דוגמה', 'ח1')]), list('lb', B, CB, [kid('m1', 'דקל דוגמה', 'ז1')])]);
  }, [A, B, CA, CB]);
  await b.reload(); await b.waitForSelector('#main h1'); await S.loaded(b); await S.show(b, 'orgbudget'); await b.waitForSelector('[data-pr]');
  /* only the paid one of this institution. Left: 270,000 - 3,800 - 1,170.50 */
  await has(b, '#opd', 'מחכות להחלטה: הוצאה אחת, ₪1,170.50'); assert.equal(await b.inputValue('[data-pt]'), 'p.1'); await b.check('[data-pc]'); await b.click('[data-pb]'); await has(b, '#ol', '₪265,029.50');
  await b.setInputFiles('#oq', PAY11); await b.waitForSelector('#oqa'); await has(b, '#oqd', '₪26,000.35'); await b.click('#oqa'); await has(b, '#ol', '₪239,029.15'); await kept(b);
});

step('the bank of November: two accounts and a transfer between them, and the second institution apart', async () => {
  const b = await day('books', '2026-12-06T10:00:00+02:00');
  const add = async (org, name, f, bal) => { await body(b, 'i:' + org); await S.show(b, 'cash'); await b.click('[data-ct=bank]'); await b.fill('#can', name); await b.click('#ca button[type=submit]'); const at = b.locator('.panel[data-a]').filter({ has: b.locator('h2', { hasText: name }) }); await at.locator('[data-f=file]').setInputFiles(f); await has(b, '#main', bal); };
  await add(CA, 'עו״ש ראשי', NOV, '₪55,429.70'); await add(CA, 'חיסכון', bank('s1.csv', 0, [['30/11/2026', 'זיכוי מהחשבון הראשי', 5000]]), '₪5,000.00'); await add(CB, 'עו״ש שני', bank('o1.csv', 1000, [['02/11/2026', 'תרומה', 50], ['26/11/2026', 'חשמל', -77.7], ['30/11/2026', 'ריבית', 0.01]]), '₪972.31'); await kept(b);
  await body(b, 'i:' + CA); const t = await report(b, '2026-11');
  assert.match(t, /יתרה בכל החשבונות ₪60,429\.70/);
});

/* the sheet of the report as it was downloaded: its rows after the heading */
const sheet = async (p, press) => { const buf = [...await file(p, press)]; return p.evaluate(async b => (await MosditReaders.xlsx(new Uint8Array(b).buffer))[0].rows, buf); };
const line = async (p, id) => plain(await p.locator(`li:has([data-mk="${id}"])`).innerText());
const closing = async (p, m) => { await S.show(p, 'monthly'); await p.click('[data-mv=close]'); await p.waitForSelector('.mclose'); await p.selectOption('#mcm', m); await p.waitForSelector('.mclose'); await S.settle(p); };
const closeAll = async p => { for (const id of await p.locator('[data-mk]').evaluateAll(l => l.map(x => x.dataset.mk))) await p.check(`[data-mk="${id}"]`); await kept(p); };
const deposits = async (p, account) => { await S.show(p, 'parents'); await p.click('[data-qt=pay]'); await p.waitForSelector('#pba'); await p.selectOption('#pba', { label: account }); await p.waitForSelector('#pbk [data-r]', { state: 'attached' }); };
const openList = async (p, f) => { await S.show(p, 'payments'); await p.click('[data-pt=list]'); await p.setInputFiles('#ef', { name: 'p.mosdit', mimeType: 'text/plain', buffer: f }); await p.fill('#ep', PASS); await p.click('#eo'); await has(p, '#main', 'ספק ניקיון לדוגמה'); };
const saveList = async p => { await p.click('[data-pt=list]'); await p.fill('#ep', PASS); await p.fill('#ep2', PASS); return file(p, '#es'); };
const months = p => p.evaluate(() => [MosditPayments.byMonth(), MosditPayments.byMonth('2099-12-31')]);
const tables = p => p.$$eval('#mr table', l => l.map(t => t.innerText.replace(/\s+/g, ' ').trim()));

step('the parents and the payment to the supplier are recorded from the bank, once', async () => {
  const b = P.books; await deposits(b, 'עו״ש ראשי'); await has(b, '#pbs', 'רישום 2 הפקדות, ₪600.00'); await b.click('#pbs'); await b.waitForSelector('#pbu'); await kept(b);
  /* three pupils, 100 a month of September, October and November: 900 - 600 */
  await b.click('[data-qt=st]'); await has(b, '#main', 'יתרה פתוחה ₪2,400.00', 'שולם ₪600.00', 'באיחור ₪300.00');
  await deposits(b, 'עו״ש ראשי'); assert.doesNotMatch(await text(b, '#pbk'), /רישום 2 הפקדות/, 'what was recorded is not offered again');
  await openList(b, sealed); assert.deepEqual(await months(b), [{ '2026-11': 162075 }, { '2026-11': 162075 }]);
  await b.click('[data-pt=bank]'); await b.waitForSelector('#sbd'); await b.fill('#sbd', '2026-11'); await b.locator('#sbd').blur(); await b.selectOption('#sba', { label: 'עו״ש ראשי' }); await b.waitForSelector('#sbs'); assert.equal(await text(b, '#sbs'), 'שמירת תנועה אחת'); await b.click('#sbs'); await b.waitForSelector('#sbu');
  assert.deepEqual(await months(b), [{ '2026-11': 162075 }, { '2026-11': 45025 }]); sealed = await saveList(b);
});

step('November on every screen: the report, its file, the page of the institution, the budget and the trial balance of the bank', async () => {
  const b = P.books; let t = await report(b, '2026-11');
  const say = async p => { assert.deepEqual((await row(p, '#mr table', 'סה״כ')).slice(1, 5), ['₪270,000.00', '₪27,170.85', '₪3,800.00', '₪239,029.15']); assert.deepEqual((await row(p, '#mr table', 'שכר')).slice(1, 5), ['₪240,000.00', '₪26,000.35', '₪0.00', '₪213,999.65']); assert.deepEqual((await row(p, '#mr table', 'אחזקה')).slice(1, 5), ['₪20,000.00', '₪1,170.50', '₪0.00', '₪18,829.50']);
    assert.deepEqual((await row(p, '#mr table', 'הוצאות שאושרו ועוד לא שולמו')).slice(1), ['1', '₪450.25']); assert.deepEqual((await row(p, '#mr table', 'הוצאות ששולמו בנובמבר 2026')).slice(1), ['1', '₪1,170.50']); };
  await say(b); assert.match(t, /תשלומי הורים באיחור: ₪300\.00/); assert.match(t, /יתרה בכל החשבונות ₪60,429\.70/);
  /* with the transfer to the savings on both sides: 31,600.40 + 5,000 and 21,170.70 + 5,000 */
  assert.match(t, /נכנס בנובמבר 2026 ₪36,600\.40 יצא בנובמבר 2026 ₪26,170\.70/);
  const r = await sheet(b, '#mcs'), cell = (...k) => { const x = r.filter(l => k.every(w => l.some(c => w[0] === ':' ? String(c ?? '').endsWith(w) : c === w))); assert.equal(x.length, 1, `${k}: ${JSON.stringify(x)}`); return +String(x[0].filter(c => c !== '' && c != null).at(-1)).replace(/[^\d.-]/g, ''); };
  assert.deepEqual([cell(': שכר', 'בוצע'), cell(': אחזקה', 'נשאר'), cell('יתרה בכל החשבונות'), cell('ניקיון נובמבר'), cell('תיקון ברז'), cell('נובמבר 2026', 'נכנס')], [26000.35, 18829.5, 60429.7, 1170.5, 450.25, 36600.4]);
  assert.ok(!r.some(l => l.join(' ').includes('הצעה שנדחתה') || l.join(' ').includes('חשמל לשני')), 'what was rejected, and what belongs to the other institution');
  await S.show(b, 'institution'); await b.click('[data-it=bud]'); await has(b, '#ib', '₪239,029.15', '₪27,170.85'); await has(b, '#ib', '₪60,429.70'); await b.click('[data-it=par]'); await has(b, '#ib', '₪600.00', '₪2,400.00', '₪300.00'); await b.click('[data-it=sup]'); await has(b, '#ib', '₪450.25');
  await S.show(b, 'dashboard'); await b.waitForSelector('#bkb'); await b.click('#bkb'); await has(b, '#bkt', '₪60,429.70');
  await S.show(b, 'banktrial'); await b.waitForSelector('.res'); await b.click('#bt-ok');
  /* the 600 of the parents wait for a section, beside the income. The transfer is on neither side */
  await has(b, '#main .res', /הכנסות ₪31,000\.40 הוצאות ₪21,170\.70 העברות בין החשבונות, לא נספרו ₪5,000\.00 עוד לא שויך \(2\) ₪600\.00/); await kept(b);
  /* the other institution, and both together: 1,170.50 + 77.70, 60,429.70 + 972.31, 239,029.15 + 100,000 */
  await body(b, 'i:' + CB); t = await report(b, '2026-11'); assert.deepEqual((await row(b, '#mr table', 'הוצאות ששולמו בנובמבר 2026')).slice(1), ['1', '₪77.70']); assert.match(t, /₪972\.31/); assert.doesNotMatch(t, /1,170\.50|60,429\.70|450\.25/); assert.match(t, /באיחור: ₪300\.00/);
  await body(b, ''); t = await report(b, '2026-11'); assert.deepEqual((await row(b, '#mr table', 'הוצאות ששולמו בנובמבר 2026')).slice(1), ['2', '₪1,248.20']); assert.match(t, /יתרה בכל החשבונות ₪61,402\.01/); assert.match(t, /באיחור: ₪600\.00/); assert.equal((await row(b, '#mr table', A))[4], '₪239,029.15'); assert.equal((await row(b, '#mr table', B))[4], '₪100,000.00');
  await body(b, 'i:' + CA);
});

step('the month is closed, and the manager reads the same report on another computer from the backup', async () => {
  const b = P.books; await closing(b, '2026-11'); assert.match(await line(b, 'req'), /הוצאה אחת אושרה ועוד לא שולמה/); assert.match(await line(b, 'par'), /2 תשלומים/); await closeAll(b); await has(b, '#mcs', 'החודש נסגר');
  await b.click('[data-mv=report]'); await report(b, '2026-11'); const mine = await tables(b);
  await S.show(b, 'backup'); await b.fill('#bk-1', PASS); await b.fill('#bk-2', PASS); const copy = await file(b, '#bk button[type=submit]');
  const m = await day('boss', '2026-12-06T12:00:00+02:00'); await S.show(m, 'backup'); await m.setInputFiles('#rs-f', { name: 'b.mosdit', mimeType: 'application/octet-stream', buffer: copy }); await m.fill('#rs-p', PASS); await m.click('#rs button[type=submit]'); await m.waitForSelector('#rs-go'); await m.click('#rs-go');
  await m.waitForFunction(() => location.hash === '#dashboard' && document.querySelector('#main h1')); await S.settle(m); await body(m, 'i:' + CA); const t = await report(m, '2026-11'); assert.deepEqual(await tables(m), mine); assert.match(t, /תשלומי הורים באיחור: ₪300\.00/);
});

/* ---------- December ---------- */
step('December: an expense of the activity and a refund go the same way, and November does not move', async () => {
  const p = await day('office', '2026-12-13T10:00:00+02:00');
  await P.spend(A, 'אולם למסיבה', 'אולמי לדוגמה', '3,000.10', '7101', '', '2026-12-08', 'supplier', 'מסיבת חנוכה'); await P.spend(A, 'החזר על ציוד', 'חנות לדוגמה', '120.30', '7102', 'אחזקה', '2026-12-09', 'me');
  const m = await day('boss', '2026-12-13T12:00:00+02:00'); await expenses(m, 'expense'); await act(m, 'אולם למסיבה', 'approve'); await act(m, 'החזר על ציוד', 'approve');
  /* 450.25 of November waits with them */
  const b = await day('books', '2026-12-14T10:00:00+02:00'); await body(b, 'i:' + CA); await openList(b, sealed); await expenses(b, 'pay'); await has(b, '#main .kpis', '₪3,570.65'); await b.click('#ra'); await has(b, '#rb [data-tell]', 'הועתקו 2 תשלומים');
  assert.deepEqual(await months(b), [{ '2026-11': 162075, '2026-12': 312040 }, { '2026-11': 45025, '2026-12': 312040 }]); await S.show(b, 'payments'); await b.click('[data-pt=pay]'); await has(b, '#main .res', '₪3,120.40'); sealed = await saveList(b);
  await expenses(b, 'pay'); await act(b, 'אולם למסיבה', 'pay', '2026-12-15'); await expenses(b, 'pay'); await act(b, 'החזר על ציוד', 'pay', '2026-12-16');
});

step('January opens: the files of December overlap November, and nothing is counted twice', async () => {
  const b = await day('books', '2027-01-05T10:00:00+02:00'); await body(b, 'i:' + CA); await S.show(b, 'cash'); await b.click('[data-ct=bank]');
  for (const [name, f, bal] of [['עו״ש ראשי', DEC, '₪64,184.55'], ['חיסכון', SAVE, '₪5,012.34']]) { await b.locator('.panel[data-a]').filter({ has: b.locator('h2', { hasText: name }) }).locator('[data-f=file]').setInputFiles(f); await has(b, '#main', bal); } await kept(b);
  await S.show(b, 'orgbudget'); await b.waitForSelector('[data-pr]'); await has(b, '#opd', 'מחכות להחלטה: 2 הוצאות, ₪3,120.40'); assert.doesNotMatch(await text(b, '#opd'), /₪1,170\.50.*מחכ|450\.25/);
  assert.deepEqual((await b.$$eval('[data-pt]', l => l.map(x => x.value))).sort(), ['i.0.0', 'p.1']); for (const c of await b.locator('[data-pc]').all()) await c.check(); await b.click('[data-pb]');
  /* 239,029.15 - (3,000.10 - 3,000 that was planned) - 120.30 = 238,908.75, and - 27,100.45 = 211,808.30 */
  await has(b, '#ol', '₪238,908.75'); await b.setInputFiles('#oq', PAY12); await b.waitForSelector('#oqa'); await b.click('#oqa'); await has(b, '#ol', '₪211,808.30'); await kept(b);
  await deposits(b, 'עו״ש ראשי'); await has(b, '#pbs', '₪400.00'); await b.click('#pbs'); await b.waitForSelector('#pbu'); await kept(b); await b.click('[data-qt=st]'); await has(b, '#main', 'יתרה פתוחה ₪2,000.00', 'שולם ₪1,000.00', 'באיחור ₪500.00');
  await openList(b, sealed); await b.click('[data-pt=bank]'); await b.waitForSelector('#sbd'); await b.fill('#sbd', '2026-12'); await b.locator('#sbd').blur(); await b.selectOption('#sba', { label: 'עו״ש ראשי' }); await b.waitForSelector('#sbs'); assert.equal(await text(b, '#sbs'), 'שמירת 2 תנועות'); await b.click('#sbs'); await b.waitForSelector('#sbu');
  assert.deepEqual(await months(b), [{ '2026-11': 162075, '2026-12': 312040 }, { '2026-11': 45025, '2026-12': 0 }]);
});

step('what Mitar paid in both months is what entered the bank', async () => {
  const b = P.books; await S.show(b, 'mitar'); await b.setInputFiles('#mf', [csv('m11.csv', [HEAD, ...M11]), csv('m12.csv', [HEAD, ...M12])]); await b.waitForSelector('#mft td'); await has(b, '#mft', '₪63,500.95'); /* one file is taken here at a time: a file of the two months */
  await b.setInputFiles('#rb', bank('both.csv', 100, [['10/11/2026', 'משרד החינוך', 31000.4], ['12/11/2026', 'העברה אלון דוגמה', 300], ['10/12/2026', 'משרד החינוך', 32500.55], ['31/12/2026', 'עמלת ניהול חשבון', -25]])); await has(b, '#rout', '₪63,500.95');
  assert.deepEqual((await row(b, '#rout table', '11/2026')).slice(1, 4), ['₪31,000.40', '₪31,000.40', '₪0.00']); assert.deepEqual((await row(b, '#rout table', '12/2026')).slice(1, 4), ['₪32,500.55', '₪32,500.55', '₪0.00']);
});

step('December on every screen, November as it was, and the closing of both', async () => {
  const b = P.books; let t = await report(b, '2026-12');
  assert.deepEqual((await row(b, '#mr table', 'סה״כ')).slice(1, 5), ['₪270,000.00', '₪57,391.70', '₪800.00', '₪211,808.30']); assert.deepEqual((await row(b, '#mr table', 'שכר')).slice(1, 3), ['₪240,000.00', '₪53,100.80']); assert.deepEqual((await row(b, '#mr table', 'אחזקה')).slice(1, 3), ['₪20,000.00', '₪1,290.80']); assert.deepEqual((await row(b, '#mr table', 'פעילות חברתית')).slice(1, 5), ['₪10,000.00', '₪3,000.10', '₪800.00', '₪6,199.90']);
  assert.deepEqual((await row(b, '#mr table', 'הוצאות ששולמו בדצמבר 2026')).slice(1), ['2', '₪3,120.40']); assert.deepEqual((await row(b, '#mr table', 'הוצאות שאושרו ועוד לא שולמו')).slice(1), ['1', '₪450.25']);
  /* 60,429.70 + 32,912.89 - 24,145.70 = 69,196.89 */
  assert.match(t, /יתרה בכל החשבונות ₪69,196\.89 נכנס בדצמבר 2026 ₪32,912\.89 יצא בדצמבר 2026 ₪24,145\.70/); assert.match(t, /באיחור: ₪500\.00/);
  t = await report(b, '2026-11'); assert.match(t, /נכנס בנובמבר 2026 ₪36,600\.40 יצא בנובמבר 2026 ₪26,170\.70/); assert.deepEqual((await row(b, '#mr table', 'הוצאות ששולמו בנובמבר 2026')).slice(1), ['1', '₪1,170.50']);
  await S.show(b, 'institution'); await b.click('[data-it=bud]'); await has(b, '#ib', '₪211,808.30', '₪57,391.70'); await has(b, '#ib', '₪69,196.89'); await b.click('[data-it=par]'); await has(b, '#ib', '₪1,000.00', '₪2,000.00', '₪500.00');
  await S.show(b, 'dashboard'); await b.waitForSelector('#bkb'); await b.click('#bkb'); await has(b, '#bkt', '₪69,196.89');
  /* the year on the bank, still without the transfer. Mitar 63,500.95. Out 45,316.40, less the interest 12.34 that is set off against the fees and the
     3,120.40 of two names without a section. With the parents, 1,000, they wait. 21,317.29 + 1,000 - 3,120.40 is what the two accounts grew by: 69,196.89 - 50,000 */
  await S.show(b, 'banktrial'); await b.waitForSelector('.res'); assert.match(await text(b, '#main .res'), /2026 ₪21,317\.29 הכנסות ₪63,500\.95 הוצאות ₪42,183\.66 העברות בין החשבונות, לא נספרו ₪5,000\.00 עוד לא שויך \(4\) ₪4,120\.40/);
  await closing(b, '2026-12'); assert.equal(await b.locator('[data-mk]:checked').count(), 0, 'the marks of November are not those of December'); assert.match(await line(b, 'req'), /הוצאה אחת אושרה ועוד לא שולמה/); assert.match(await line(b, 'par'), /תשלום אחד/); await closeAll(b); await has(b, '#mcs', 'החודש נסגר');
  await closing(b, '2026-11'); await has(b, '#mcs', 'החודש נסגר'); await closing(b, '2027-01'); assert.equal(await b.locator('[data-mk]:checked').count(), 0); t = (await b.click('[data-mv=report]'), await report(b, '2027-01')); assert.deepEqual((await row(b, '#mr table', 'הוצאות ששולמו בינואר 2027')).slice(1), ['0', '₪0.00']); assert.match(t, /יתרה בכל החשבונות ₪69,196\.89/);
});
test('no errors in the browser', async () => S.clean());
