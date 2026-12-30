/* A long list: the screen shows only its beginning, and the file, the printed page and the number in the log hold all of it.
   Afterwards the screen is exactly as it was, with what was typed. All the data is invented.
   The shared screens of an institution are checked the same way in shared-files.test.js. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), H = require('./harness.js');
const ASSETS = path.join(path.resolve(process.env.SITE || path.join(__dirname, '../..')), 'assets');
let S, C, p;
const logged = async () => (await S.server.root.query("select detail->>'what' what,(detail->>'rows')::int n from public.audit_log where action='export' and actor=$1 order by id desc limit 1", [user.id])).rows[0];
let user;
before(async () => {
  S = await H.open(); C = await S.context({ acceptDownloads: true });
  user = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] }); p = await S.signIn(C, user);
});
after(async () => { if (S) await S.stop(); });

const note = (k, v) => p.evaluate(async ([k, v]) => LocalFiles.setNote(await Backend.uid(), k, v), [k, v]);
const again = async id => { await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); await S.show(p, id); };
const shape = () => p.evaluate(() => { const m = document.querySelector('#main').cloneNode(true); m.querySelectorAll('.tout').forEach(x => x.remove()); return m.innerHTML + [...document.querySelectorAll('#main input,#main select')].map(x => x.value + x.checked).join(); });
/* the rows of all the tables, and the text of the whole file */
async function file(kind = 'xlsx') {
  const was = await shape(); await p.click('.tout > button'); const [d] = await Promise.all([p.waitForEvent('download'), p.click(`.tout [data-out=${kind}]`)]), b = fs.readFileSync(await d.path());
  await p.waitForFunction(() => /הקובץ ירד/.test(document.querySelector('#toast').textContent)); const said = await p.textContent('#toast');
  assert.ok(await shape() === was, 'the screen is as it was');
  const sheets = kind === 'xlsx' ? await p.evaluate(async b => (await MosditReaders.xlsx(new Uint8Array(b).buffer)).map(s => s.rows), [...b]) : [], text = kind === 'xlsx' ? sheets.flat(2).join('\n') : kind === 'html' ? b.toString('utf8') : await p.evaluate(async b => MosditReaders.docText(new Uint8Array(b).buffer), [...b]);
  assert.doesNotMatch(text, /מוצג(ים|ות) [\d,]+/, 'nothing in the file says that it is a part'); assert.equal(said, 'הקובץ ירד');
  return { sheets, text, log: (await logged()).n };
}
const seen = (text, word) => new Set(text.match(new RegExp(word + ' \\d+(?!\\d)', 'g'))).size;
/* what is on the page at the moment of printing, and after it */
const printed = sel => p.evaluate(sel => { const n = () => [document.querySelectorAll(sel).length, [...document.querySelectorAll('#main [data-short]')].filter(x => x.offsetParent).length], out = [n()]; dispatchEvent(new Event('beforeprint')); out.push(n()); dispatchEvent(new Event('afterprint')); out.push(n()); return out; }, sel);
const day = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);

test('payments of parents: 450 are listed, 300 are shown', async () => {
  const kids = Array.from({ length: 150 }, (_, i) => ({ id: 'k' + i, name: 'תלמיד ' + (i + 1), cls: 'ז1', parent: 'הורה ' + (i + 1) }));
  await note('parents', [{ id: 's1', name: 'טיולים', year: 'תשפ״ז', kids, charges: [{ id: 'c1', name: 'טיול', type: 'רשות', ag: 90000, due: '2026-10-01', n: 1, cls: '' }], over: {}, pays: Array.from({ length: 450 }, (_, i) => ({ id: 'p' + i, kid: 'k' + i % 150, date: day(i % 300), ag: 10000 + i, how: 'מזומן', c: 'c1' })) }]);
  await again('parents'); await p.click('#pp .btabs button:has-text("תשלומים")'); await p.waitForSelector('#yf'); await p.fill('#ya', '77.5');
  assert.equal(await p.locator('#main table tbody tr').count(), 300);
  for (const k of ['xlsx', 'docx', 'html']) { const f = await file(k); assert.equal(f.log, 450, k);
    if (k === 'xlsx') { const T = f.sheets.find(t => t.length > 300), at = T.findIndex(r => r.includes('אמצעי')), c = T[at].indexOf('סכום'); assert.equal(T.slice(at + 1).filter(r => r.includes('מזומן')).reduce((s, r) => s + Math.round(+r[c] * 100), 0), 450 * 10000 + 450 * 449 / 2, 'every agora'); }
    else assert.equal((f.text.match(/מזומן/g) || []).length >= 450, true, k); }
  assert.equal(await p.inputValue('#ya'), '77.5'); await p.fill('#ya', '');
  assert.deepEqual(await printed('#main table tbody tr'), [[300, 1], [450, 0], [300, 1]]);
  await p.waitForFunction(() => true); await S.settle(p); assert.deepEqual(await logged(), { what: 'הדפסת מסך: תשלומי הורים', n: 450 });
});

test('families that are late: 150 are listed, 100 are shown', async () => {
  await p.click('#pp .btabs button:has-text("מעקב גבייה")'); await p.waitForSelector('#main .pbk', { timeout: 3000 }).catch(async () => assert.fail(await p.innerText('#main')));
  assert.ok(await p.locator('#main .pbk tbody tr').count() <= 100); const f = await file(); assert.equal(seen(f.text, 'הורה'), 150); assert.equal(f.log, 150);
});

/* names that differ in letters: the trial balance puts texts that differ only in a number together */
const AB = 'אבגדהזחטיכלמנסעפצקרשת', payer = i => 'גורם ' + 'ק' + AB[i % 21] + AB[i / 21 | 0] + 'ז', payers = t => new Set(t.match(/גורם ק[א-ת]{2}ז/g)).size;
test('movements of the bank: 260 are listed, 60 are shown', async () => {
  let bal = 1000; const rows = Array.from({ length: 260 }, (_, i) => ({ date: day(i), text: payer(i), net: i % 2 ? -10.5 : 20, bal: bal += i % 2 ? -10.5 : 20 }));
  await note('cash', { accounts: [{ id: 'a1', name: 'עו״ש', rows, manual: null, line: 0 }], plan: [], commits: [], end: 'cal', parents: false, rate: '100', supp: false, suppDay: '10' });
  await again('cash'); await p.locator('#main .btabs button').filter({ hasText: /חשבונות|יתרות/ }).first().click().catch(() => {});
  await p.locator('#main details:has-text("התנועות האחרונות") > summary').click();
  const f = await file(); assert.equal(payers(f.text), 260);
  assert.deepEqual((await printed('#main details tbody tr')).map(x => x[0]), [60, 260, 60]);
});

test('the trial balance from the bank: 260 accounts without a section, 200 are shown', async () => {
  await S.show(p, 'banktrial'); await p.waitForSelector('.res'); await S.settle(p);
  assert.equal(await p.locator('#main .btt').first().locator('tbody tr').count(), 200); const f = await file('html'); assert.equal(payers(f.text), 260);
});

test('pupils: 700 are listed, 300 are shown, and identity numbers stay out', async () => {
  await S.show(p, 'students'); await p.evaluate(() => { const x = MosditStudents.owner() || (MosditStudents.reset(), MosditStudents.owner()); x.x.list.push(...Array.from({ length: 700 }, (_, i) => ({ key: 'l' + i, id: String(100000000 + i), name: 'ילד ' + (i + 1), g: i % 6 + 1, p: '1', raw: '', track: '', birth: '2015-01-01', from: '', to: '', docs: {} }))); });
  await S.show(p, 'students'); await p.waitForSelector('#sl tbody tr'); assert.equal(await p.locator('#sl tbody tr').count(), 300);
  let f = await file(); assert.equal(seen(f.text, 'ילד'), 700); assert.doesNotMatch(f.text, /1000000\d\d/); assert.equal(f.log, 700);
  assert.deepEqual((await printed('#sl tbody tr')).map(x => x[0]), [300, 700, 300]);
  await p.click('[data-st=cards]'); await p.waitForSelector('#kl tbody tr'); assert.equal(await p.locator('#kl tbody tr').count(), 300); f = await file(); assert.equal(seen(f.text, 'ילד'), 700);
  /* a search makes the list short, and then the file is short too */
  await p.click('[data-st=list]'); await p.fill('#sbody input[type=search], #sbody #sq', 'ילד 70').catch(() => {}); if (await p.locator('#sl tbody tr').count() < 300) assert.equal((await file()).log, await p.locator('#sl tbody tr').count());
  await p.click('[data-st=report]'); await S.settle(p); f = await file(); assert.equal(seen(f.text, 'ילד'), 700);
});

test('a list that is cut keeps the rest for the file: no screen cuts on its own', () => {
  /* requests.js: the server itself gives 3,000. The others have no export of the list, or are not a list of the user's records */
  const other = ['requests.js', 'search.js', 'confirm.js', 'trail.js', 'audit.js', 'audit-check.js', 'org-vault.js', 'strength-import.js', 'section-picker.js', 'fin-import.js'], bad = [];
  for (const f of fs.readdirSync(ASSETS).filter(x => x.endsWith('.js') && !other.includes(x))) fs.readFileSync(path.join(ASSETS, f), 'utf8').split('\n').forEach((l, i) => {
    if (/slice\(0,(SHOW|SHOWN|LIMIT|MAXBAD|\d{3})\)(\.map|\.join)/.test(l) || /<(p class="note"|li)>מוצג(ים|ות) (\$|\d)/.test(l)) bad.push(`${f}:${i + 1}`); });
  assert.deepEqual(bad, [], 'use MosditExport.cut or fill, and data-short on the line that says how many are shown');
});

test('nothing went wrong in the browser', () => S.clean());
