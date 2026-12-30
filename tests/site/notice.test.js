/* The notice of a change in the terms: what differs from the terms that were handed over, and only that. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('node:fs'), H = require('./harness.js');
let S, C, p;
const PASS = 'סיסמה-לדוגמה-1', ID = '123456782';
const EMP = { name: 'עמותה לדוגמה', num: '580000008', addr: 'הדוגמה 1' };
const CARD = { id: 'a', name: 'דוגמה <b>א</b>', idn: ID, start: '2024-09-01', duties: 'מזכירות', boss: 'המנהל', gross: '7000', scope: '50', dayh: '8', given: '2024-09-10', pays: [{ name: 'שכר יסוד', var: false, amount: '6000', when: 'עד 9 לחודש' }, { name: 'נסיעות', var: true, amount: 'לפי צו', when: 'עד 9 לחודש' }] };
before(async () => { S = await H.open(); C = await S.context(); p = await S.signIn(C, await S.server.addUser({ modules: await H.modules(S.server) })); await p.evaluate(() => { window.printed_ = 0; window.print = () => { window.printed_++; }; }); });
after(async () => { if (S) await S.stop(); });
const unlock = async () => { await S.show(p, 'people'); await p.fill('#g1', PASS); await p.click('#pg button[type=submit]'); await p.click('[data-pt=notice]'); await p.waitForSelector('#nk #pw'); };
const at = async c => { await p.evaluate(async ([c, e, w]) => { const uid = await Backend.uid(); await MosditPeople.flush(); MosditPeople.reset(); await LocalFiles.setNote(uid, 'people', await MosditPayments.seal(MosditPeople.clean({ v: 1, emp: e, staff: [{ ...MosditPeople.blank(), ...c }] }), w, 'mosdit-people')); }, [c, EMP, PASS]); await unlock(); };
const table = () => p.$$eval('#nv table', t => [...t[1].tBodies[0].rows].map(r => [...r.cells].map(c => c.textContent)));
const sure = async id => { await p.click(id); await p.click('.ask button:first-of-type'); };
async function wide() { const size = p.viewportSize(); await p.setViewportSize({ width: 320, height: 700 }); const w = await p.evaluate(() => document.documentElement.scrollWidth); await p.setViewportSize(size); assert.ok(w <= 320, 'as wide as a small phone: ' + w); }

test('what counts as a change, and what stays for the next notice', async () => {
  const r = await p.evaluate(([c, e]) => {
    const N = MosditNotice, d = MosditPeople.clean({ v: 1, emp: e, staff: [{ ...MosditPeople.blank(), ...c }] }), E = d.emp, a = d.staff[0], s = N.snap(E, a, '2024-09-10');
    const same = N.diff(s, E, a).length; a.pays[0].name = ' שכר יסוד '; a.gross = '7,000'; const spelled = N.diff(s, E, a).length;
    a.phone = '1'; a.street = 'רחוב'; a.base = '1'; const personal = N.diff(s, E, a).length;
    a.scope = '75'; a.pays.splice(1, 1); a.pays.push({ name: 'טלפון', var: false, amount: '50', when: '' }); a.r.pen = '7'; a.r.rpen = '7.5'; a.r.sev = '6'; a.fixed = true; a.end = '2027-08-31';
    const L = N.diff(s, E, a), next = N.told(s, E, a, '2026-12-24', ['scope', 'pay:נסיעות', 'pfund%', 'pay:טלפון']);
    return { same, spelled, personal, L: L.map(x => [x.k, x.was, x.now]), left: N.diff(next, E, a).map(x => x.k).sort(), untouched: s.p.scope };
  }, [CARD, EMP]);
  assert.equal(r.same, 0); assert.equal(r.spelled, 0, 'another way to write the same terms'); assert.equal(r.personal, 0, 'details that are not terms');
  assert.deepEqual(r.L, [['term', 'תקופה שאינה קצובה', 'תקופה קצובה, עד 31/08/2027'], ['scope', '50%', '75%'], ['pay:טלפון', 'לא שולם', '50 ₪, קבוע'], ['pfund%', 'לא נרשם', 'עובד 7%, מעסיק 7.5%, פיצויים 6%'], ['pay:נסיעות', 'לפי צו, לא קבוע, מועד התשלום: עד 9 לחודש', 'לא משולם עוד']]);
  assert.deepEqual(r.left, ['pay:טלפון', 'pay:נסיעות', 'pfund%', 'scope'].sort()); assert.equal(r.untouched, '50');
});

test('a file cannot bring in anything that is not a term', async () => {
  const r = await p.evaluate(c => { const f = s => MosditPeople.clean({ v: 1, staff: [{ ...c, sent: s }] }).staff[0].sent;
    return [f('x'), f({ on: 'x', p: {}, e: {} }), f({ on: '2024-09-10', p: { scope: 'x'.repeat(50), secret: 1, basis: '<b>', pays: 'x', start: 'x' }, e: { name: 1, more: 2 }, z: 1 })]; }, CARD);
  assert.equal(r[0], null); assert.equal(r[1], null); assert.deepEqual(Object.keys(r[2]).sort(), ['e', 'on', 'p']);
  assert.equal(r[2].p.scope.length, 6); assert.equal(r[2].p.secret, undefined); assert.equal(r[2].p.basis, 'month'); assert.deepEqual(r[2].p.pays, []); assert.equal(r[2].p.start, ''); assert.equal(r[2].e.more, undefined);
});

test('the notice was handed over, the terms changed, and the notice of the change shows only that', async () => {
  await at(CARD); assert.match(await p.textContent('#ng'), /מסמנים אחרי המסירה/);
  await p.click('#gs'); assert.match(await p.textContent('#ng'), /נמסרו לעובד ב-10\/09\/2024.*לא השתנה דבר/);
  await p.fill('[data-k=scope]', '80'); await p.fill('[data-k=boss]', '<i>הסגן</i>'); assert.match(await p.textContent('#ng'), /השתנו 2 פרטים/);
  await p.click('#gc'); await p.waitForSelector('#ck');
  assert.deepEqual(await table(), [['הממונה הישיר', 'המנהל', '<i>הסגן</i>'], ['היקף המשרה', '50%', '80%']]); assert.equal(await p.locator('#nv i, #nv b').count(), 0, 'what was typed is text'); await wide();
  const doc = () => p.innerText('#nv'); assert.match(await doc(), /שינוי בתנאי העבודה/); assert.match(await doc(), /מצטרפת להודעה על תנאי העבודה מיום 10\/09\/2024/); assert.ok(!/7,000|מזכירות/.test(await doc()), 'what did not change is not in it');
  assert.match(await p.textContent('#nm'), /תאריך תחילת השינוי/); await p.fill('[data-k=cfrom]', '2026-12-01'); await p.fill('[data-k=cknown]', '2026-12-02');
  assert.match(await doc(), /השינוי חל מיום: 01\/12\/2026/); assert.match(await p.textContent('#nd'), /עד 01\/01\/2027/); assert.match(await p.textContent('#nm'), /כל הפרטים מלאים/);
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#nw')]); assert.match(d.suggestedFilename(), /^הודעה[ _]לעובד[ _]על[ _]שינוי[ _].*\.docx$/); const x = fs.readFileSync(await d.path()).toString('utf8'); assert.ok(x.startsWith('PK')); assert.match(x, /80%/); assert.match(x, /&lt;i&gt;/);
  const n = await p.evaluate(() => window.printed_); await p.click('#nr'); await p.waitForFunction(k => window.printed_ > k, n);
  const log = JSON.stringify((await S.server.root.query("select detail from public.audit_log where detail ? 'rows' and actor=$1 order by id desc limit 2", [await p.evaluate(() => Backend.uid())])).rows); assert.match(log, /הודעה לעובד על שינוי/); assert.ok(!/דוגמה|123456782|80%/.test(log), 'nothing personal in the journal');
  await p.uncheck('[data-in="1"]'); assert.equal((await table()).length, 1); await sure('#ck'); await p.waitForFunction(() => document.querySelectorAll('[data-in]').length === 1);
  assert.deepEqual(await table(), [['היקף המשרה', '50%', '80%']], 'what was left out waits for the next notice'); assert.equal(await p.inputValue('[data-k=cfrom]'), '');
  await p.evaluate(() => MosditPeople.flush()); await p.reload(); await unlock(); await p.click('[data-nk=change]'); assert.deepEqual(await table(), [['היקף המשרה', '50%', '80%']]);
  await sure('#ck'); await p.waitForSelector('#ck', { state: 'detached' }); assert.match(await p.textContent('#nk'), /אין הבדל/);
  await p.click('[data-nk=first]'); await sure('#gx'); await p.waitForSelector('#gs');
});

test('nothing is recorded: either the terms are saved before the change, or the user writes what was', async () => {
  await at({ ...CARD, status: 'young', given: '' }); await p.click('[data-nk=change]'); assert.equal(await p.locator('#nv').count(), 0); await wide();
  await p.selectOption('#ch', 'gross'); assert.deepEqual(await table(), [['השכר הקבוע, ברוטו לחודש', '____________', '7,000 ₪']]); assert.match(await p.textContent('#nm'), /מה היה לפני השינוי/);
  await p.keyboard.type('6,500 ₪'); assert.deepEqual(await table(), [['השכר הקבוע, ברוטו לחודש', '6,500 ₪', '7,000 ₪']]); assert.equal(await p.locator('#ch option[value=gross]').count(), 0); await wide();
  await p.fill('[data-k=cknown]', '2026-12-20'); assert.match(await p.textContent('#nd'), /עד 27\/12\/2026/, 'seven days for a worker under 18');
  await p.click('[data-hx="0"]'); assert.equal(await p.locator('#nv').count(), 0);
  await p.click('#cs'); assert.match(await p.textContent('#nk'), /אין הבדל/); await p.click('[data-nk=first]'); await p.fill('[data-p=amount][data-i="0"]', '6500'); await p.click('#gc');
  assert.deepEqual(await table(), [['רכיב שכר: שכר יסוד', '6,000 ₪, קבוע, מועד התשלום: עד 9 לחודש', '6,500 ₪, קבוע, מועד התשלום: עד 9 לחודש']]);
});

test('nothing broke on the way', () => S.clean());
