/* What depends on the browser more than on the site's own rules: files that go out, files that come in, printing, copying,
   and what is kept in the browser. The files in files/ hold one invented trial balance, in four formats. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { devices } = require('playwright'), H = require('./harness.js');
const phone = devices['iPhone 13'], PHONE = { viewport: phone.viewport, userAgent: phone.userAgent, isMobile: true, hasTouch: true };
const PASS = 'example-password-1';
let S, user; const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mosdit-'));
before(async () => { S = await H.open(); user = await S.server.addUser({ modules: await H.modules(S.server) }, { full_name: 'משתמש לדוגמה' }); });
after(async () => { if (S) await S.stop(); fs.rmSync(tmp, { recursive: true, force: true }); });

const until = (p, s, re, timeout = 15000) => p.waitForFunction(([s, r]) => { const e = document.querySelector(s); return e && new RegExp(r).test(e.textContent); }, [s, re.source], { timeout });
/* presses a button that gives a file, and returns the file */
async function download(p, press) {
  const [d] = await Promise.all([p.waitForEvent('download'), press()]), f = path.join(tmp, 'd' + Math.random()); await d.saveAs(f);
  return { name: d.suggestedFilename(), path: f, data: fs.readFileSync(f) };
}
const openPeople = async (p, first) => { await S.show(p, 'people'); await p.fill('#g1', PASS); if (first) await p.fill('#g2', PASS); await p.click('#pg button'); await p.waitForSelector('#main [data-pt=card]:visible'); };
const field = (p, k) => p.locator(`#main [data-k="${k}"]`).first();

for (const [size, options] of Object.entries({ computer: {}, phone: PHONE })) {
  test(size + ': files that go out', async () => {
    const c = await S.context({ ...options, acceptDownloads: true }), p = await S.signIn(c, user);
    /* the engine of Safari writes _ in place of a space in a file name.
       A list for people is an Excel file, and what another system reads stays CSV, where Hebrew needs a byte order mark at the start.
       The marks of the export are in both */
    await S.show(p, 'budget'); await p.click('[data-bt=files]'); await p.waitForSelector('#lfl .empty');
    const list = csv => download(p, () => p.evaluate(csv => window.MosditExport.file({ what: 'בדיקה', name: 'רשימה לדוגמה.csv', csv, table: [['שם', 'סכום'], ['דוגמה', '12']] }), csv));
    const x = await list(false); assert.match(x.name, /^רשימה[ _]לדוגמה\.xlsx$/); assert.equal(x.data.subarray(0, 2).toString(), 'PK'); assert.match(x.data.toString(), /דוגמה[\s\S]*הופק ממוסדית/);
    const r = await list(true); assert.match(r.name, /^רשימה[ _]לדוגמה\.csv$/); assert.equal(r.data.subarray(0, 3).toString('hex'), 'efbbbf'); assert.match(r.data.toString(), /דוגמה[\s\S]*הופק ממוסדית/);
    /* a Word document and an encrypted copy */
    await openPeople(p, true); await p.fill('#pn', 'עובד לדוגמה'); await p.click('#pa');
    await p.click('[data-pt=notice]'); const w = await download(p, () => p.click('#nw'));
    assert.match(w.name, /^הודעה[ _]לעובד[ _]עובד[ _]לדוגמה\.docx$/); assert.equal(w.data.subarray(0, 2).toString(), 'PK');
    await p.click('[data-pt=file]'); const b = await download(p, () => p.click('#bd'));
    assert.match(b.name, /^mosdit-people-2026-12-24\.mosdit$/); assert.doesNotMatch(b.data.toString(), /לדוגמה/);
    /* and back in, after everything was deleted */
    await p.click('[data-pt=card]'); await field(p, 'name').fill('שם אחר'); await p.click('[data-pt=file]');
    await p.fill('#bp', PASS); await p.setInputFiles('#bf', b.path); await p.click('dialog.sure [data-bk="0"]'); await until(p, '#toast', /הגיבוי נטען/);
    await p.click('[data-pt=card]'); assert.equal(await field(p, 'name').inputValue(), 'עובד לדוגמה');
    await c.close();
  });

  test(size + ': printing shows the document alone, with the mark', async () => {
    const c = await S.context(options), p = await S.signIn(c, user);
    await openPeople(p, true); await p.fill('#pn', 'עובד לדוגמה'); await p.click('#pa'); await p.click('[data-pt=notice]');
    /* the print window itself cannot be opened in a test. What the browser would print is looked at instead */
    await p.evaluate(() => { window.print = () => { window.dispatchEvent(new Event('beforeprint')); window.printed = document.querySelector('#pmark').textContent; }; });
    await p.click('#nr'); await p.waitForFunction(() => window.printed); await p.emulateMedia({ media: 'print' }); await p.setViewportSize({ width: 794, height: 1123 }); // an A4 page
    const r = await p.evaluate(() => { const seen = s => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; };
      return { mark: seen('#pmark'), doc: seen('#nv'), button: seen('#nr'), menu: seen('#side') || seen('nav'), text: window.printed, width: document.documentElement.scrollWidth <= document.documentElement.clientWidth }; });
    assert.match(r.text, /הופק ממוסדית.*הדפסה מספר [0-9A-Z]{8}/); delete r.text;
    assert.deepEqual(r, { mark: true, doc: true, button: false, menu: false, width: true });
    await c.close();
  });

  test(size + ': files that come in', async () => {
    const c = await S.context(options), p = await S.signIn(c, user), want = { cash: 100000, suppliers: 20000, inc_moe: 300000, inc_don: 40000, ex_teach: 250000 };
    for (const name of ['trial.xlsx', 'trial.xls', 'trial.pdf', 'trial-scanned.pdf']) {
      await p.reload(); await S.show(p, 'strength'); await p.setInputFiles('#tf', path.join(__dirname, 'files', name));
      await until(p, '#ts', /נקלטו/, 60000).catch(async () => assert.fail(`${name}: the screen shows "${await p.locator('#ts').textContent()}"`));
      const got = await p.$$eval('[data-y=cur][data-a]', x => Object.fromEntries(x.filter(e => e.value).map(e => [e.dataset.k, +e.value])));
      for (const k in want) assert.equal(got[k], want[k], `${name}, ${k}`);
    }
    /* a file of an old Windows program */
    const heb = s => Buffer.from([...s].map(x => x >= 'א' && x <= 'ת' ? x.charCodeAt(0) - 0x5d0 + 0xe0 : x.charCodeAt(0)));
    const rows = await p.evaluate(async b => { const f = new File([new Uint8Array(b)], 'a.csv'); let r; const T = window.TextDecoder; r = new T('windows-1255').decode(await f.arrayBuffer()); return r; }, [...heb('שלום,1')]);
    assert.equal(rows, 'שלום,1');
    await c.close();
  });

  test(size + ': what is kept in the browser is there after the browser was closed', async () => {
    const o = { ...options, acceptDownloads: true, profile: path.join(tmp, size) };
    let c = await S.context(o), p = await S.signIn(c, user);
    await S.show(p, 'budget'); await p.click('[data-bt=files]'); await p.waitForSelector('#lfl .empty');
    await p.setInputFiles('#lff', { name: 'דוח.csv', mimeType: 'text/csv', buffer: Buffer.from('א,1') }); await p.click('#lfs'); await p.waitForSelector('[data-lfo]');
    await openPeople(p, true); await p.fill('#pn', 'עובד לדוגמה'); await p.click('#pa');
    /* until it is in the browser, the page warns whoever leaves. The time depends on the computer: the list is encrypted first */
    const kept = await p.evaluate(async () => { const u = await window.Backend.uid(), end = Date.now() + 30000;
      for (;;) { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); if (!e.defaultPrevented) return !!await window.LocalFiles.getNote(u, 'people');
        if (Date.now() > end) return 'still saving'; await new Promise(r => setTimeout(r, 100)); } });
    assert.equal(kept, true);
    await c.close();
    c = await S.context(o); p = c.pages()[0] || await c.newPage(); await p.goto(S.HOME);
    await S.loaded(p);     // starts only after the site found whether someone is signed in; the form is seen until then
    if (await p.locator('#li-email').isVisible()) p = await S.signIn(c, user);
    await S.show(p, 'budget'); await p.click('[data-bt=files]'); await p.waitForSelector('[data-lfo]');
    const d = await download(p, () => p.click('[data-lfo]')); assert.equal(d.name, 'דוח.csv'); assert.equal(d.data.toString(), 'א,1');
    await openPeople(p); assert.equal(await field(p, 'name').inputValue(), 'עובד לדוגמה');
    await c.close();
  });
}

/* Safari left a transaction open after it refused a file in the same step as a deletion, and from then on nothing was read or saved */
test('without a profile: saving again and again does not get stuck', async () => {
  const c = await S.context(), p = await S.signIn(c, user);
  const r = await p.evaluate(async () => { const L = window.LocalFiles, u = await window.Backend.uid(), late = q => Promise.race([q, new Promise(r => setTimeout(r, 4000, 'stuck'))]);
    for (let i = 0; i < 30; i++) for (const k of ['absence', 'timetable', 'cash']) if (await late(L.setNote(u, k, { v: 1, rows: [], versions: [], accounts: [], n: i })) === 'stuck') return `stuck: ${k}, ${i}`;
    return late(Promise.all(['absence', 'timetable', 'cash'].map(async k => (await L.getNote(u, k)).n))); });
  assert.deepEqual(r, [29, 29, 29]); await c.close();
});

test('without a profile, as in a private window: files and settings are kept until the window closes', async () => {
  const c = await S.context(), p = await S.signIn(c, user);
  await S.show(p, 'budget'); await p.click('[data-bt=files]'); await p.waitForSelector('#lfl .empty');
  await p.setInputFiles('#lff', { name: 'report.csv', mimeType: 'text/csv', buffer: Buffer.from('a,1') }); await p.click('#lfs'); await p.waitForSelector('[data-lfo]');
  const kept = await p.evaluate(async () => { const L = window.LocalFiles, u = await window.Backend.uid(), f = (await L.list(u)).find(x => x.name === 'report.csv');
    await L.setNote(u, 'monthly', { a: 1 }); await L.putAll(u, [{ name: 'absence', note: { b: 2 }, ts: 1 }]);
    return [await (await L.get(u, f.id)).blob.text(), await L.getNote(u, 'monthly'), await L.getNote(u, 'absence'), (await L.all(u)).every(x => x.blob instanceof Blob), Object.keys(f).some(k => k === 'blob' || k === 'buf')]; });
  assert.deepEqual(kept, ['a,1', { a: 1 }, { b: 2 }, true, false]);
  await c.close();
});

test('copying', async () => {
  const c = await S.context(H.BROWSER === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}), p = await S.signIn(c, user);
  await S.show(p, 'budget'); const row = Array(21).fill(''); Object.assign(row, { 10: '01/09/2026', 11: 'א', 12: '1', 15: 30, 16: 1.5, 17: 100, 20: 4500 });
  await p.setInputFiles('#bs', { name: 'SACAL_9_2026.csv', mimeType: 'text/csv', buffer: Buffer.from(Array(21).fill('h').join(',') + '\n' + row.join(',')) }); await until(p, '#btot', /4,500/);
  await p.click('#bcp'); await until(p, '#toast', /הסיכום הועתק/);
  /* pasted into a field, as a person would */
  await p.evaluate(() => { const t = document.createElement('textarea'); t.id = 'paste'; t.setAttribute('aria-label', 'x'); document.querySelector('#main').append(t); t.focus(); });
  await p.keyboard.press('ControlOrMeta+V'); assert.match(await p.inputValue('#paste'), /תקציב כולל לחודש 09\/2026/);
  await c.close();
});
test('no errors, and no request to another site', () => S.clean());
