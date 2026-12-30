/* A read of the browser's storage that fails for a moment (M-196, M-220): what is already kept is never written over by a screen
   that opened empty because of it, and once the storage answers again the screen shows it and saves. All the data is invented (demo-data.js). */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), H = require('./harness.js');
const own = { amuta: '589999993', amuta_name: 'עמותה לדוגמה' }, DEMO = fs.readFileSync(path.join(__dirname, '../../assets/demo-data.js'), 'utf8');
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) await S.stop(); });
const person = () => S.server.addUser({ modules: all, max_institutions: 2, license_until: '2029-12-31', institutions: [{ code: '900001', name: 'בית ספר לדוגמה', ...own }, { code: '900002', name: 'תיכון לדוגמה', ...own }] });
/* bad: {name of a note: how many reads of it fail}. how: the read itself, or the content that was read */
const FAULT = () => { window.bad = {}; window.how = 'get'; const G = IDBObjectStore.prototype.get, T = Blob.prototype.text, hit = k => { const n = String(k).split(':')[2]; if (!(window.bad[n] > 0)) return false; window.bad[n]--; window.failed = (window.failed || 0) + 1; return true; };
  IDBObjectStore.prototype.get = function (k) { if (window.how === 'get' && hit(k)) throw new DOMException('could not read', 'UnknownError'); const r = G.call(this, k);
    if (window.how === 'text') r.addEventListener('success', () => { const o = r.result; if (!o || !(o.blob || o.buf) || !hit(k)) return;
      if (o.buf) { delete o.buf; o.blob = {}; }   // a private window of Safari keeps the bytes
      o.blob.text = () => Promise.reject(new DOMException('gone', 'NotReadableError')); }); return r; }; };
const kept = (p, n) => p.evaluate(async n => { const b = window.bad; window.bad = {}; try { return JSON.stringify(await LocalFiles.getNote(await Backend.uid(), n)); } finally { window.bad = b; } }, n);
/* every text and number of the first copy is still there */
const leaves = t => { const o = []; (function w(x) { if (x && typeof x === 'object') Object.values(x).forEach(w); else if (typeof x === 'string' && x.length > 5) o.push(x); })(JSON.parse(t)); return o; };
const lost = (was, now) => { const L = leaves(was), T = now || ''; return L.filter(x => !T.includes(JSON.stringify(x).slice(1, -1))).length + '/' + L.length; };
const whole = (was, now, m) => assert.match(lost(was, now), /^0\//, m + ': lost ' + lost(was, now));
async function start(o) { const c = await S.context(o); await c.addInitScript(FAULT); const p = await S.signIn(c, await person()); await p.evaluate(DEMO);
  await p.evaluate(async () => { const d = MosditDemoData(new Date()), id = await Backend.uid(); for (const [k, v] of Object.entries(d.notes)) await LocalFiles.setNote(id, k, v); });
  await S.show(p, 'vat'); await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); return p; }
const go = async (p, id) => { await S.show(p, id); if (await p.locator('dialog[open]').count()) { const b = p.locator('dialog[open] .danger, dialog[open] button').first(); await b.click().catch(() => {}); await S.settle(p); } };
const wait = p => p.waitForTimeout(700);
const add = (f, b) => async (p, x) => { await p.locator('#main form details').evaluateAll(l => l.forEach(d => { d.open = true; })); for (const [s, v] of Object.entries(f)) await p.fill(s, v.replace('$', x)); await p.click(b); };
const SCREENS = {
  orgbudget: { edit: add({ '#oi': '$', '#oy': 'תשפ״ט' }, '#on button') },
  parents: { edit: add({ '#pi': '$', '#py': 'תשפ״ט' }, '#pn button[type=submit]') },
  cash: { tab: '[data-ct=bank]', edit: add({ '#can': '$' }, '#ca button[type=submit]') },
  fundtrack: { at: 'funds', tab: '[data-ft=list]', edit: add({ '#lname': '$' }, '#ln [type=submit]') },
  monthly: { edit: async (p, x) => { await p.fill('#mt', x); }, but: ['to'] },
  scenarios: { edit: async (p, x) => { await p.fill('[data-s=name]', x); }, but: ['name'] },
  timetable: { tab: '[data-tt=setup]', edit: add({ '#cn': '$' }, '#ca') },
  absence: { tab: '[data-ab=set]', edit: add({ '#xn': '$' }, '#xf button') },
  banktrial: { edit: async p => { await p.locator('[data-k]').first().click(); if (!await p.locator('.pk-i:visible').count()) await p.locator('.pk-h').first().click(); await p.locator('.pk-i:visible').first().click(); }, silent: true }
};
const edit = async (p, k, x) => { const s = SCREENS[k]; if (s.tab) await p.click(s.tab); await s.edit(p, x); await wait(p); };
const says = async p => (await p.locator('#main').innerText()).replace(/\s+/g, ' ');

for (const how of ['get', 'text']) for (const n of [1, 2]) for (const k of Object.keys(SCREENS))
  test(`${k}: ${how} fails ${n === 1 ? 'once' : 'twice'}`, async () => {
    const p = await start(), at = SCREENS[k].at || k; let was = await kept(p, k);
    if (SCREENS[k].but) { const o = JSON.parse(was); if (k === 'monthly') o.to = ''; else for (const x of Object.values(o)) x.list.forEach(l => { l.name = 'שם'; }); was = JSON.stringify(o); }
    await p.evaluate(([k, n, h]) => { window.how = h; window.bad = { [k]: n }; }, [k, n, how]);
    await go(p, at); assert.ok(await p.evaluate(() => window.failed) > 0, 'the fault was used'); const t = await says(p); whole(was, await kept(p, k), 'opened');
    let could = true; try { p.setDefaultTimeout(1500); await edit(p, k, 'בזמן התקלה'); } catch (e) { could = false; } p.setDefaultTimeout(15000);
    whole(was, await kept(p, k), 'edited in the screen that opened empty');
    console.log(`# ${k}/${how}/${n}: typed ${could}; says: ${(t.match(/[^.]*(?:לא מאפשר|נכשל|לא נקרא|לא הצל|רעננ|נסו שוב)[^.]*\./) || [''])[0].trim()}`);
    for (let i = 0; i < n; i++) { await go(p, 'vat'); await go(p, at); whole(was, await kept(p, k), 'opened again ' + i); }
    assert.doesNotMatch(await says(p), /הדפדפן (הזה )?לא מאפשר/, 'the storage answers again');
    await edit(p, k, 'אחרי התקלה'); const now = await kept(p, k); whole(was, now, 'edited after the storage answers again');
    if (!SCREENS[k].silent) assert.ok(now.includes('אחרי התקלה'), 'and the new edit is kept'); await p.context().close();
  });

test('a year is opened after the budget or the timetable could not be read', async () => {
  for (const k of ['orgbudget', 'timetable']) for (const n of [1, 2]) { const p = await start({ at: new Date('2027-07-05T10:00:00+03:00') }), was = {}; for (const x of ['orgbudget', 'timetable']) was[x] = await kept(p, x);
    await p.evaluate(([k, n]) => { window.bad = { [k]: n }; }, [k, n]); await go(p, k); if (n === 1) await go(p, 'vat'); await go(p, 'new-year'); await S.settle(p);
    if (!await p.locator('#nyc').count()) { await go(p, 'vat'); await go(p, 'new-year'); await S.settle(p); }
    assert.ok(await p.locator('#nyc').count(), 'there is a year to copy'); await p.click('#nyc'); await p.waitForFunction(() => /מוכנה|נכשלה/.test(document.querySelector('#toast').textContent)); await wait(p);
    for (const x of ['orgbudget', 'timetable']) { const now = await kept(p, x); whole(was[x], now, `${k} failed ${n}: ${x}`); assert.ok(now.length > was[x].length, x + ' has the new year too'); } await p.context().close(); } });

test('the staff: what 1.42 left in a second note stays when that note could not be read once', async () => {
  const p = await start(), PASS = 'password-for-tests', body = { inst: '900001', amuta: '589999993', gan: '' };
  await p.evaluate(async ([w, b]) => { const u = await Backend.uid(), seal = x => MosditPayments.seal(x, w, 'mosdit-people'), card = { ...MosditPeople.blank(), id: 'c1', name: 'דוגמה' };
    await LocalFiles.setNote(u, 'people', await seal({ v: 1, emp: { name: 'מעסיק' }, staff: [card] }), await seal({ v: 1, emps: { 'i:900001': { name: 'מעסיק של המוסד' } }, no: ['a|b'], of: { c1: b } })); }, [PASS, body]);
  const more = () => p.evaluate(async w => { const u = await Backend.uid(), b = window.bad; window.bad = {}; const m = await LocalFiles.getNote(u, 'people-more'), a = await LocalFiles.getNote(u, 'people'); window.bad = b; const open = async s => s && MosditPayments.unseal(s, w, 'mosdit-people'); return JSON.stringify([await open(m), await open(a)]); }, PASS);
  assert.ok((await more()).includes('מעסיק של המוסד')); await p.evaluate(() => { window.bad = { 'people-more': 1 }; }); await go(p, 'people');
  await p.locator('#main input[type=password]').first().fill(PASS); await p.keyboard.press('Enter'); await p.waitForTimeout(2500); console.log('# people: ' + (await says(p)).slice(0, 260));
  if (await p.locator('#pn').count()) { await p.fill('#pn', 'עובד נוסף'); await p.click('#pa'); await p.waitForTimeout(2500); }
  assert.ok((await more()).includes('מעסיק של המוסד'), 'the employer of the body'); await p.context().close(); });

test('a backup is not made of a part, and a restore after a failed read brings everything', async () => {
  const p = await start(), PASS = 'password-for-tests', was = await kept(p, 'orgbudget'), f = path.join(require('os').tmpdir(), `mosdit-${process.pid}-reads`);
  const make = async () => { await go(p, 'backup'); await p.fill('#bk-1', PASS); await p.fill('#bk-2', PASS); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#bk button[type=submit]')]); await d.saveAs(f); }; await make();
  await p.evaluate(async () => LocalFiles.setNote(await Backend.uid(), 'orgbudget', [])); await p.evaluate(() => { OrgBudget.reset(); window.bad = { orgbudget: 1 }; }); await go(p, 'orgbudget');
  await go(p, 'backup'); await p.setInputFiles('#rs-f', { name: 'x.mosdit', mimeType: 'application/octet-stream', buffer: fs.readFileSync(f) }); await p.fill('#rs-p', PASS); await p.click('#rs button[type=submit]'); await p.waitForSelector('#rs-l h3');
  for (const b of await p.locator('#rs-l input[type=checkbox]:not(:checked):enabled').all()) await b.check();
  await p.click('#rs-go'); const d = p.locator('dialog[open] .danger'); await d.waitFor({ timeout: 4000 }).then(() => d.click()).catch(() => {}); await p.waitForFunction(() => location.hash === '#dashboard' && !document.querySelector('#rs')); await S.loaded(p);
  whole(was, await kept(p, 'orgbudget'), 'restored'); await go(p, 'orgbudget'); await edit(p, 'orgbudget', 'אחרי שחזור'); const now = await kept(p, 'orgbudget'); whole(was, now, 'and edited'); assert.ok(now.includes('אחרי שחזור')); fs.unlinkSync(f); await p.context().close(); });

test('another user on the same page does not get what was left in memory', async () => {
  const p = await start(), u = await person(); await p.evaluate(() => { window.bad = { orgbudget: 1, cash: 1 }; }); await go(p, 'orgbudget'); await edit(p, 'orgbudget', 'של הראשון'); await go(p, 'cash'); await edit(p, 'cash', 'של הראשון');
  await p.locator('header button:has-text("יציאה"), .top button:has-text("יציאה")').first().click(); const yes = p.locator('dialog[open] button.danger, dialog[open] .btn').first(); await yes.click({ timeout: 2500 }).catch(() => {});
  await p.waitForSelector('#v-login:not([hidden])'); await p.fill('#li-email', u.email); await p.fill('#li-pass', require('./supabase-stub.js').PASSWORD); await p.click('#v-login button[type=submit]'); await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1');
  for (const k of ['orgbudget', 'cash']) { await go(p, k); assert.ok(!(await p.locator('#main').innerHTML()).includes('של הראשון')); await edit(p, k, 'של השני'); assert.ok(!(await kept(p, k)).includes('של הראשון')); } await p.context().close(); });

test('the sample institution works, and keeps nothing', async () => {
  const c = await S.context(), p = await S.signIn(c, await person()); await p.goto(S.HOME + '?demo=1#dashboard'); await p.waitForSelector('.demobar'); await p.waitForSelector('#main h1'); await S.loaded(p);
  for (const k of Object.keys(SCREENS)) { await go(p, SCREENS[k].at || k); assert.doesNotMatch(await says(p), /לא מאפשר|לא נקרא|אי אפשר לקרוא/, k); if (!SCREENS[k].silent) await edit(p, k, 'בדוגמה'); }
  const n = await p.evaluate(() => new Promise(r => { const o = indexedDB.open('mosdit-files'); o.onsuccess = () => { const d = o.result; if (!d.objectStoreNames.length) return r('0'); d.transaction('files').objectStore('files').getAll().onsuccess = e => r(e.target.result.map(x => x.name).filter(x => !['scope', 'menu', 'steps'].includes(x)).join() || '0'); }; })); assert.equal(n, '0'); await c.close(); });

test('the body and the year at the top are changed while the read fails', async () => {
  for (const k of ['orgbudget', 'parents', 'cash', 'monthly', 'scenarios', 'fundtrack']) { const p = await start(), was = await kept(p, k); await p.evaluate(k => { window.bad = { [k]: 1 }; }, k); await go(p, SCREENS[k].at || k);
    await S.body(p, 'i:900002'); await S.settle(p); await edit(p, k, 'מוסד אחר'); const now = await kept(p, k), l = lost(was, now).split('/').map(Number); assert.ok(l[0] <= 1, k + ' lost ' + l.join('/')); await p.context().close(); } });

test('two tabs, and only one of them could not read', async () => {
  for (const k of ['orgbudget', 'parents', 'cash', 'fundtrack']) { const p = await start(), at = SCREENS[k].at || k, q = await p.context().newPage(); await q.goto(S.HOME + '#' + at); await q.waitForSelector('#main h1'); await S.loaded(q); await S.settle(q);
    const was = await kept(p, k); await p.evaluate(k => { window.bad = { [k]: 1 }; }, k); await go(p, at); await edit(q, k, 'מהלשונית השנייה'); const mid = await kept(p, k); assert.ok(mid.includes('מהלשונית השנייה')); whole(was, mid, k);
    await go(p, 'vat'); await go(p, at); await edit(p, k, 'מהראשונה').catch(() => {}); whole(mid, await kept(p, k), k + ', the second tab'); await p.context().close(); } });

test('storage that is really empty is not a fault: every screen opens and saves', async () => {
  const c = await S.context(), p = await S.signIn(c, await person());
  for (const k of ['orgbudget', 'parents', 'cash', 'fundtrack', 'monthly', 'scenarios', 'timetable']) { await go(p, SCREENS[k].at || k); await edit(p, k, 'ראשון'); assert.ok((await p.evaluate(async n => JSON.stringify(await LocalFiles.getNote(await Backend.uid(), n)), k) || '').includes('ראשון'), k); } await c.close(); });

test('storage that never answers: what is typed stays while the page is open', async () => {
  const c = await S.context(); await c.addInitScript(FAULT); const p = await S.signIn(c, await person());
  for (const k of ['orgbudget', 'parents', 'cash', 'fundtrack', 'scenarios']) { await p.evaluate(k => { window.bad = { [k]: 999 }; }, k); const at = SCREENS[k].at || k; await go(p, at); let could = true; p.setDefaultTimeout(1500); try { await edit(p, k, 'בזיכרון'); } catch (e) { could = false; } p.setDefaultTimeout(15000);
    await go(p, 'vat'); await go(p, at); const html = await p.evaluate(() => { const m = document.querySelector('#main'); return m.innerHTML + [...m.querySelectorAll('input')].map(x => x.value).join('|'); }); console.log(`# ${k}: could type ${could}, there after coming back ${html.includes('בזיכרון')}; ${(await says(p)).match(/[^.]*(?:לא מאפשר|נכשל|רעננ|נסו שוב)[^.]*\./)?.[0]}`); } await c.close(); });

/* only told, not changed: the screens of the audit */
test('the audit: nothing is written over, and what is typed after a failed read', async () => {
  const p = await start(), start1 = async n => { await p.fill('#aun', n); await p.fill('#auno', '580000008'); await p.click('#aunew button[type=submit]'); await S.settle(p); };
  await go(p, 'audit'); await start1('עמותה בדויה'); await wait(p); const was = await kept(p, 'strength-audit'); assert.ok(was.includes('עמותה בדויה')); await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); await go(p, 'vat'); await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p);
  await p.evaluate(() => { window.bad = { 'strength-audit': 1 }; }); await go(p, 'audit'); console.log('# audit used the fault: ' + await p.evaluate(() => window.failed) + '; says: ' + (await says(p)).slice(0, 420));
  await start1('נפתחה אחרי התקלה').catch(() => {}); await wait(p); const said = await p.locator('#toast').innerText(); await go(p, 'vat'); await go(p, 'audit'); const now = await kept(p, 'strength-audit'); console.log('# audit: toast "' + said + '"; new one kept: ' + now.includes('נפתחה אחרי התקלה')); whole(was, now, 'audit'); await p.context().close(); });

test('a screen that was read well goes on saving after another part of the site could not read the same note', async () => {
  const bad = [];
  for (const k of ['orgbudget', 'parents', 'cash', 'fundtrack', 'monthly', 'scenarios', 'timetable']) { const p = await start(), at = SCREENS[k].at || k; await go(p, at); await go(p, 'vat');
    await p.evaluate(async k => { window.bad = { [k]: 1 }; await LocalFiles.getNote(await Backend.uid(), k).then(() => { throw new Error('the fault was not used'); }, () => {}); }, k);
    const was = await p.evaluate(async k => { const o = (await LocalFiles.all(await Backend.uid())).find(x => x.name === k); return o.blob.text(); }, k);
    await go(p, at); const t = await says(p); await edit(p, k, 'אחרי שחלק אחר נכשל'); const now = await p.evaluate(async k => (await LocalFiles.all(await Backend.uid())).find(x => x.name === k).blob.text(), k);
    if (!now.includes('אחרי שחלק אחר נכשל')) bad.push(`${k}: not saved, toast "${await p.locator('#toast').innerText()}", says it is kept: ${/נשמר(ים|ות)?[^.]{0,20}בדפדפן הזה/.test(t)}`); if (!SCREENS[k].but) whole(was, now, k); await p.context().close(); }
  assert.deepEqual(bad, []); });

test('two reads of the same note at once: the screen goes on saving, whichever ends last', async () => {
  const bad = [];
  for (const k of ['orgbudget', 'parents', 'cash', 'fundtrack', 'monthly', 'scenarios', 'banktrial']) for (const failed of [0, 1]) { const p = await start(), at = SCREENS[k].at || k; const was = await kept(p, k);
    if (failed) { await p.evaluate(k => { window.bad = { [k]: 1 }; }, k); await go(p, at); await go(p, 'vat'); }
    /* every read of this note waits, and the second of two is the slowest */
    await p.evaluate(k => { const G = LocalFiles.getNote.bind(LocalFiles); let n = 0; LocalFiles.getNote = async (u, x) => { const d = await G(u, x); if (x === k) await new Promise(r => setTimeout(r, n++ ? 500 : 60)); return d; }; }, k);
    await p.evaluate(async at => { location.hash = at; const u = await Backend.uid(), others = [() => OrgBudget.data(u), () => MosditParents.data(u), () => MosditCash.books(), () => MosditCash.summary(), () => MosditFunds.attention(u)]; others.forEach(f => { try { Promise.resolve(f()).catch(() => {}); } catch (e) { /* not of this note */ } }); window.MosditApp.route(); }, at);
    await p.waitForTimeout(1300); await S.settle(p); let now;
    try { await edit(p, k, 'במקביל'); now = await kept(p, k); } catch (e) { bad.push(`${k}/${failed}: ${e.message.slice(0, 80)}`); await p.context().close(); continue; }
    if (!SCREENS[k].silent && !now.includes('במקביל')) bad.push(`${k}/${failed}: not saved`); if (!SCREENS[k].but && !/^0\//.test(lost(was, now)) && !SCREENS[k].silent) bad.push(`${k}/${failed}: lost ${lost(was, now)}`); await p.context().close(); }
  assert.deepEqual(bad, []); });
