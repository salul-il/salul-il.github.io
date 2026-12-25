/* The sample institution (?demo=1) opened beside real data, in the same browser and by the same user: it shows nothing of the
   real data, and whatever is pressed or typed in it changes nothing on the server or in the browser. Every screen, every tab,
   every field and every button is tried, so a new screen is covered without adding it here. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), crypto = require('crypto'), H = require('./harness.js');
const MARK = 'רשומה-אמיתית-למעקב';                          // stands in everything that belongs to the real user
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) await S.stop(); });

/* everything that is kept: the rows of this user's tables on the server, and what the browser holds */
const tables = async () => (await S.server.root.query(`select format('%I.%I', table_schema, table_name) t from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1`)).rows.map(r => r.t);
const server = async u => { const o = {}; for (const t of await tables()) o[t] = crypto.createHash('md5').update((await S.server.root.query(`select x::text v from ${t} x where x::text like $1 or x::text like $2 order by 1`, ['%' + u.id + '%', '%' + MARK + '%'])).rows.map(r => r.v).join('\n')).digest('hex'); return o; };
const browser = p => p.evaluate(async () => {
  const o = { local: { ...localStorage }, files: {} }; delete o.local['mosdit-seen'];       // the time of the last activity is shared on purpose
  o.bases = (await indexedDB.databases()).map(d => d.name).sort();
  const db = await new Promise((y, n) => { const r = indexedDB.open('mosdit-files'); r.onsuccess = () => y(r.result); r.onerror = () => n(r.error); });
  const rows = await new Promise(y => { const r = db.transaction('files').objectStore('files').getAll(); r.onsuccess = () => y(r.result); }); db.close();
  for (const r of rows) o.files[r.id] = r.ts + ' ' + r.uid + ' ' + await (r.blob || new Blob([r.buf])).text();   // a private window of Safari keeps the bytes
  return o;
});

/* a user who already works in the system: records on the server, and notes and a file in the browser */
async function real(options) {
  const u = await S.server.addUser({ modules: all, max_institutions: 1, institutions: [{ code: '800001', name: MARK }], license_until: '2099-01-01' });
  await H.organisation(S.server, u, all);
  const c = await S.context({ acceptDownloads: true, ...options }), p = await S.signIn(c, u);
  await p.evaluate(async M => {
    const id = await Backend.uid(), L = LocalFiles, rows = [{ date: '2026-12-14', net: 777, text: M, bal: 777 }];
    await Backend.put({ kind: 'task', key: 'real1', name: M, src: 'self', done: false, due: '2026-12-30', ts: 1 });
    await Backend.put({ kind: 'calc', key: 'real2', topic: 'vat', label: M, value: '1', detail: '', ts: 1 });
    await L.setNote(id, 'cash', { accounts: [{ id: 'r', name: M, rows, line: 0 }], plan: [], commits: [] });
    await L.setNote(id, 'parents', [{ id: 'r', name: M, year: 'תשפ״ז', kids: [{ id: 'k', name: M, cls: 'א1', parent: M }], charges: [], over: {}, pays: [] }]);
    await L.setNote(id, 'orgbudget', [{ id: 'r', name: M, year: 'תשפ״ז', frame: '1', parts: [{ name: M, amount: '1' }], acts: [] }]);
    await L.setNote(id, 'timetable', { v: 1, cur: 'r', versions: [{ id: 'r', from: '2026-09-01', to: '2027-06-30', hours: [8, 8, 8, 8, 8, 0], classes: [{ id: 'c', name: M }], staff: [{ id: 'w', name: M, table: '-1', base: '36', others: '', roles: [], bagrut: [] }], slots: {}, acts: [] }] });
    await L.add(id, { month: '2026-11', type: 'mucarim', name: M + '.csv' }, new Blob([M], { type: 'text/csv' }));
  }, MARK);
  return { u, c, p };
}
/* the second tab. asked: what it asks from the server */
async function sample(c) {
  const d = await c.newPage(), asked = new Set(); d.asked = asked;
  d.on('request', r => { const u = new URL(r.url()); if (/supabase/.test(u.hostname) && r.method() !== 'OPTIONS') asked.add(r.method() + ' ' + u.pathname.replace(/.*\/v1\//, '')); });
  d.files = []; d.on('download', async x => { try { const b = require('fs').readFileSync(await x.path()); d.files.push([x.suggestedFilename(), b.subarray(0, 2).toString() === 'PK' ? 'zip' : /מוסד לדוגמה, נתונים בדויים/.test(b.toString()) ? 'marked' : 'NOT MARKED']); } catch (e) {} });
  d.on('dialog', x => x.accept().catch(() => {}));
  await d.goto(S.HOME + '?demo=1#dashboard'); await d.waitForSelector('.demobar'); await d.waitForSelector('#main h1'); await S.loaded(d); await S.settle(d); return d;
}
/* opens a screen, also when the last one asks whether to leave what was typed */
async function go(d, id) {
  const old = await d.evaluateHandle(() => document.querySelector('#main')); await d.evaluate(h => { location.hash = h; }, id);
  for (let i = 0; i < 150; i++) {
    if (await d.evaluate(([o, h]) => { const x = document.querySelector('dialog.sure[open]'); if (x) { [...x.querySelectorAll('button')].find(b => /^(לצאת|לעבור|כן)/.test(b.textContent.trim()) || b.matches('.warn'))?.click(); return false; } const m = document.querySelector('#main'); return m !== o && !!m.querySelector('h1') && location.hash === '#' + h; }, [old, id])) return S.settle(d);
    await d.waitForTimeout(100);
  }
  assert.fail('did not open: ' + id + '. ' + await d.evaluate(() => location.hash + ' ' + [...document.querySelectorAll('dialog[open]')].map(x => x.innerText).join('|')));
}
const EXTRA = ['dashboard', 'institution', 'tasks', 'history', 'info', 'help', 'new-year', 'file-drop', 'search', 'account', 'backup', 'license', 'delete-data', 'support', 'mailin', 'members', 'admin', 'org-move'];

for (const [name, options] of [['a computer', {}], ['a phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]])
  test('beside real data, on ' + name + ': nothing of it is shown, and nothing that is done is kept', { timeout: 400000 }, async () => {
    const { u, c, p } = await real(options); await S.settle(p);
    const was = [await server(u), await browser(p)]; assert.ok(Object.keys(was[1].files).length >= 5, 'there is something to protect');
    const d = await sample(c), ids = [...new Set([...(await H.topics(d)).map(h => h.replace('#', '')), ...EXTRA])]; let pressed = 0, typed = 0;
    for (const id of ids) {
      await go(d, id);
      const r = await d.evaluate(async ({ id, M }) => {
        window.print = () => {}; window.open = () => null; const wait = ms => new Promise(r => setTimeout(r, ms)), seen = new Set(), o = { pressed: 0, typed: 0, leak: '' };
        const look = () => { if (document.body.innerText.includes(M) || [...document.querySelectorAll('input,textarea,option')].some(e => (e.value + e.textContent).includes(M))) o.leak = id; };
        const type = () => { for (const e of document.querySelectorAll('#main input:not([type=file]):not([type=checkbox]):not([type=radio]),#main textarea')) if (!e.value && !e.disabled) { e.value = e.type === 'date' ? '2026-12-20' : e.type === 'month' ? '2026-11' : e.type === 'time' ? '08:00' : e.type === 'password' ? 'Sisma-Bduya-9' : '7'; o.typed++; for (const x of ['input', 'change']) e.dispatchEvent(new Event(x, { bubbles: true })); } };
        const end = performance.now() + 9000; look(); type();
        while (performance.now() < end && location.hash.slice(1).split('/')[0] === id) {
          const box = document.querySelector('dialog[open]') || document.querySelector('#main');
          const b = [...box.querySelectorAll('button')].find(e => !e.disabled && e.offsetParent && !seen.has((box.tagName + e.textContent + JSON.stringify(e.dataset)).slice(0, 200)));
          if (!b) { const x = document.querySelector('dialog[open]'); if (!x) break; x.close(); x.remove(); continue; }
          seen.add((box.tagName + b.textContent + JSON.stringify(b.dataset)).slice(0, 200)); b.click(); o.pressed++; await wait(25); look(); type();
        }
        document.querySelectorAll('dialog[open]').forEach(x => { x.close(); x.remove(); }); look(); return o;
      }, { id, M: MARK });
      assert.equal(r.leak, '', 'real data on the screen ' + id); pressed += r.pressed; typed += r.typed;
    }
    assert.ok(pressed > 300 && typed > 100, `${pressed} buttons and ${typed} fields`);
    /* only who is signed in, and the explanations of the site, come from the server */
    for (const a of d.asked) assert.match(a, /^GET (user|profiles|site_content)$|^POST token$/, a);
    assert.ok(d.files.length > 10); assert.deepEqual(d.files.filter(f => !f[0].startsWith('לדוגמה-') || f[1] === 'NOT MARKED').map(f => f[0]), [], 'a file that does not say it is invented');
    assert.deepEqual(await server(u), was[0], 'the server'); assert.deepEqual(await browser(p), was[1], 'the browser');
    /* the comparison itself notices one real change, and closing the sample leaves the real tab as it was */
    await d.close({ runBeforeUnload: false }); await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); await S.show(p, 'parents'); assert.ok((await p.locator('#main option').allTextContents()).join().includes(MARK) || (await p.innerText('#main')).includes(MARK));
    await p.evaluate(async M => { const id = await Backend.uid(); await Backend.put({ kind: 'task', key: 'real1', name: M, src: 'self', done: true, due: '', ts: 2 }); await LocalFiles.setNote(id, 'cash', { accounts: [], plan: [], commits: [] }); }, MARK);
    assert.notDeepEqual(await server(u), was[0]); assert.notDeepEqual(await browser(p), was[1]);
    S.clean(); await c.close();
  });

test('in the same tab: what was typed on the real screen is still there after the sample, and nothing typed in the sample is', async () => {
  const { c, p } = await real(); await S.show(p, 'vat'); await p.fill('#va', '4321'); await p.dispatchEvent('#va', 'input'); await S.settle(p);
  p.on('dialog', x => x.accept().catch(() => {}));
  await p.goto(S.HOME + '?demo=1#vat'); await p.waitForSelector('.demobar'); await p.waitForSelector('#va'); await S.loaded(p); await S.settle(p);
  assert.notEqual(await p.inputValue('#va'), '4321', 'the real typing is not shown in the sample');
  await p.fill('#va', '99'); await p.dispatchEvent('#va', 'input'); await S.settle(p);
  await p.click('.demobar button'); await p.waitForSelector('#main h1'); await p.waitForFunction(() => !document.querySelector('.demobar') && document.readyState === 'complete'); await S.loaded(p);
  await S.show(p, 'vat'); assert.equal(await p.inputValue('#va'), '4321');
  await c.close();
});

/* what 1.45 and 1.46 added, and lists that were empty, have data that fits the rest of the sample */
for (const day of ['2026-12-28', '2027-02-28', '2027-09-15'])
  test('the sample of 1.46, on ' + day, async () => {
    const c = await S.context(); await c.clock.setFixedTime(new Date(day + 'T10:00:00+02:00'));
    const p = await S.signIn(c, await S.server.addUser({ modules: all, max_institutions: 1, institutions: [], license_until: '2099-01-01' }));
    await p.goto(S.HOME + '?demo=1#dashboard'); await p.waitForSelector('.demobar'); await p.waitForSelector('#main h1'); await S.loaded(p);
    const text = async () => { await S.settle(p); return (await p.innerText('#main')).replace(/[\s\u200e\u200f]+/g, ' '); }, tab = name => p.locator('#main .btabs button', { hasText: name }).first().click();
    /* the deposit of the parents in the bank is what their own screen has for that month, and the school is not in debt */
    const o = await p.evaluate(async () => { const [k, m] = await Promise.all(['parents', 'cash'].map(n => LocalFiles.getNote('demo', n))), rows = m.accounts[0].rows, by = {};
      for (const x of k[0].pays) by[x.date.slice(0, 7)] = (by[x.date.slice(0, 7)] || 0) + x.ag / 100;
      return { bank: rows.filter(r => /גביית תשלומי הורים/.test(r.text)).map(r => [r.date.slice(0, 7), r.net]), by, low: Math.min(...rows.map(r => r.bal)) }; });
    assert.ok(o.bank.length); for (const [m, net] of o.bank) assert.equal(net, o.by[m], m); assert.ok(o.low > 0, 'the lowest balance: ' + o.low);
    await S.show(p, 'institution'); await p.click('[data-body="i:900001"]'); await p.waitForSelector('.ipan');
    await S.show(p, 'monthly'); await tab('סגירת חודש'); await p.waitForSelector('.mclose'); assert.match(await text(), /נשמר דוח/); assert.doesNotMatch(await text(), /לא נשמר דוח מיתר/);
    await S.show(p, 'budget'); await tab('דוחות'); assert.match(await text(), /דוח מיתר mitar/);
    await S.show(p, 'expenses'); await tab('חוזים'); assert.match(await text(), /ניקיון המבנה/); await tab('דיווחים'); assert.match(await text(), /סגורות \(1\)/); await tab('העברות'); assert.match(await text(), /הגברה לכנס הפתיחה/);
    await S.show(p, 'orgbudget'); assert.match(await text(), /כל המוסדות/); assert.match(await text(), /קנייה משתלמת אחרי 4 שנים/);
    await S.show(p, 'timetable'); await tab('מערכת לגן ילדים'); assert.match(await text(), /גן לדוגמה א/); await tab('תכנון משרה'); assert.match(await text(), /עובדים לפי שעון/);
    await S.show(p, 'banktrial'); assert.match(await text(), /2 העברות מחכות לאישור|העברות בין החשבונות/);
    S.clean(); await c.close();
  });
