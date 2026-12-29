/* The files of the timetable, the pupils and the absences that an institution shares, from beginning to end: the site, the real
   function of supabase/functions/org-vault, and a real database where the shared records are switched on. The switch is one for the
   whole database, so this file builds a database of its own and removes it. All the data is invented.
   FILES_OUT=<folder> keeps the files, to be opened in another program. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '../..'), DB = 'mosdit_shared_' + process.pid; process.env.MOSDIT_DB = DB;
const H = require('./harness.js'), { CODE, PASSWORD } = require('./supabase-stub.js'), KEEP = process.env.FILES_OUT;
let S, p, school;
const q = async (...a) => (await S.server.root.query(...a)).rows;
const drop = () => execFileSync('psql', ['-qX', '-d', 'postgres', '-c', `drop database if exists ${DB}`], { env: { PGUSER: 'postgres', PGHOST: 'localhost', ...process.env, PGOPTIONS: '-c client_min_messages=warning' } });

before(async () => {
  execFileSync('bash', [path.join(ROOT, 'scripts/test-db.sh'), '--keep'], { stdio: ['ignore', 'ignore', 'inherit'] });
  S = await H.open(); const MODS = ['schedule', 'pupils', 'absences', 'team', 'transfers', 'budgets', 'forecasts'];
  const org = async (kind, parent, name) => (await q('insert into public.orgs(kind,parent,name,modules,license_until) values($1,$2,$3,$4,$5) returning id', [kind, parent, name, MODS, parent ? null : '2099-01-01']))[0].id;
  const top = await org('owner', null, 'בעלות לדוגמה'); school = await org('institution', top, 'מוסד לדוגמה');
  const user = await S.server.addUser({ modules: [] }, { full_name: 'מנהל לדוגמה' }), now = new Date().toISOString();
  await q("insert into public.org_members(org_id,user_id,role) values($1,$2,'manager')", [school, user.id]);
  const f = { id: crypto.randomUUID(), friendly_name: 'x', factor_type: 'totp', status: 'verified', created_at: now, updated_at: now };
  user.factors.push(f); await q("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified')", [f.id, user.id]);

  const core = await import(path.join(ROOT, 'supabase/functions/org-vault/core.mjs')), keys = await import(path.join(ROOT, 'supabase/functions/org-vault/keys.mjs')), gate = keys.b64(keys.newKey());
  await q("insert into public.vault_config(enabled,gate) values(true,encode(sha256(convert_to($1,'UTF8')),'hex'))", [gate]);
  /* the function asks the database through the stand-in, with the token of the user, as it does on Supabase */
  const rest = async (url, o) => { const [status, body] = await S.server.answer('POST', url, JSON.parse(o.body), o.headers.Authorization); return new Response(status === 204 ? 'null' : JSON.stringify(body), { status: status === 204 ? 200 : status }); };
  const run = core.service({ url: 'http://database', apikey: 'x', master: 't1:' + keys.b64(keys.newKey()), gate, origins: [new URL(S.HOME).origin] }, rest);
  const c = await S.context({ acceptDownloads: true });
  await c.route('**/functions/v1/org-vault', async r => { const x = r.request(), head = { ...x.headers(), origin: new URL(S.HOME).origin };
    const a = await run(new Request(x.url(), { method: x.method(), headers: head, body: x.method() === 'POST' ? x.postData() : undefined })); return r.fulfill({ status: a.status, headers: Object.fromEntries(a.headers), body: await a.text() }); });
  p = await c.newPage(); await p.goto(S.HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o);
  await p.fill('#li-email', user.email); await p.fill('#li-pass', PASSWORD); await p.click('#v-login button[type=submit]');
  await p.fill('#v-mfa input', CODE); await p.click('#v-mfa button[type=submit]'); await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1'); await S.loaded(p);
});
after(async () => { if (S) await S.stop(); drop(); });

/* how many lines the last file has, by the log of the server */
const logged = async () => (await q("select (detail->>'rows')::int n from public.audit_log where action='export' order by id desc limit 1"))[0].n;
const save = (module, rows) => p.evaluate(async ([org, module, rows]) => { for (let i = 0; i < rows.length; i += 100) await Backend.vaultCall({ action: 'save', module, org, rows: rows.slice(i, i + 100) }); }, [school, module, rows]);
/* the rows of the file that the button gives, as they are read back from the file itself, and what was written in the log */
let kept = 0;
async function file(screen) {
  await S.show(p, screen); await p.waitForSelector('#vx:enabled'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#vx')]), b = fs.readFileSync(await d.path());
  if (KEEP) fs.copyFileSync(await d.path(), path.join(KEEP, `shared ${++kept} ${d.suggestedFilename()}`));
  const [head, ...cells] = await p.evaluate(async b => MosditExport.strip((await MosditReaders.xlsx(new Uint8Array(b).buffer))[0].rows), [...b]);
  /* a date in the file is a real one, a number of days: here it is written as a person sees it */
  const date = v => { if (!v) return ''; assert.match(String(v), /^\d{5}$/, 'a real date'); return new Date(Date.UTC(1899, 11, 30 + +v)).toISOString().slice(0, 10).split('-').reverse().join('/'); };
  const rows = [head, ...cells.map(r => head.map((h, i) => /תאריך|^עד$/.test(h) ? date(r[i]) : r[i] ?? ''))];
  return { rows, name: d.suggestedFilename(), log: await logged() };
}
const N = 640, id = i => { const s = String(i).padStart(8, '0'), t = [...s].reduce((a, c, k) => { const x = +c * (k % 2 + 1); return a + (x > 9 ? x - 9 : x); }, 0); return s + (10 - t % 10) % 10; };

const HOURS = [8, 8, 8, 8, 8, 4];
const version = (vid, from, to, staff) => { const slots = {}; for (let s = 0; s < staff; s++) for (let d = 0; d < 5; d++) for (let h = 1; h <= 6; h++) slots[`w${s}|${d}|${h}`] = h < 5 ? { t: 'front', c: 'c' + s % 20, b: h === 1 ? '=1+1' : 'חשבון' } : { t: h === 5 ? 'ind' : 'stay', c: '', b: '' };
  return { data: { name: from, to }, hidden: { vid, hours: HOURS, classes: Array.from({ length: 20 }, (_, i) => ({ id: 'c' + i, name: 'כיתה ' + (i + 1) })), staff: Array.from({ length: staff }, (_, i) => ({ id: 'w' + i, name: 'עובד ' + (i + 1), table: '-1', roles: [], bagrut: [] })), slots, acts: [] } }; };

test('the timetable: every hour of every version is in the file', async () => {
  await save('schedule', [version('v1', '2026-09-01', '2027-01-31', 80), version('v2', '2027-02-01', '2027-06-20', 30)]);
  const f = await file('schedule'), [head, ...rows] = f.rows; assert.deepEqual(head, ['גרסה מתאריך', 'עד', 'עובד', 'יום', 'שעה', 'סוג', 'כיתה', 'מקצוע או פירוט']);
  assert.equal(rows.length, (80 + 30) * 30); assert.equal(f.log, rows.length); assert.match(f.name, /^מערכת[ _]שעות[ _]מוסד[ _]לדוגמה\.xlsx$/);
  assert.equal(new Set(rows.map(r => r.slice(0, 5).join('|'))).size, rows.length, 'no hour twice');
  const one = rows.filter(r => r[2] === 'עובד 30' && r[0] === '01/02/2027'); assert.equal(one.length, 30);
  assert.deepEqual(one.find(r => r[3] === 'שני' && String(r[4]) === '2').map(String), ['01/02/2027', '20/06/2027', 'עובד 30', 'שני', '2', 'פרונטלי', 'כיתה 10', 'חשבון']);
  assert.ok(rows.some(r => /=1\+1/.test(r[7])), 'what was typed like a formula stays text');
});

test('the pupils: more than the screen shows, and the zeros of an identity number stay', async () => {
  await save('pupils', Array.from({ length: N }, (_, i) => ({ data: { name: 'תלמיד ' + (i + 1), year: '2027', g: String(i % 6 + 1), p: '1', track: '1070', from: '2026-09-01', ...(i % 9 ? {} : { to: '2026-12-01' }) }, hidden: { id: id(i + 1), birth: '2015-03-0' + (i % 9 + 1) } })));
  const f = await file('pupils'), [head, ...rows] = f.rows; assert.equal(rows.length, N); assert.equal(f.log, N);
  const by = new Map(rows.map(r => [r[1], r])); assert.equal(by.size, N);
  for (let i = 0; i < N; i++) assert.deepEqual(by.get(id(i + 1)), ['תשפ״ז', id(i + 1), 'תלמיד ' + (i + 1), 'אבגדהו'[i % 6] + '1', '1070', `0${i % 9 + 1}/03/2015`, '01/09/2026', i % 9 ? '' : '01/12/2026'], head.join());
  /* the list on the screen stops at 500. The file of the screen, and its record, do not */
  assert.equal(await p.locator('#pl li').count(), 501); await p.click('.tout > button'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('.tout [data-out=html]')]);
  const t = fs.readFileSync(await d.path(), 'utf8'); if (KEEP) fs.copyFileSync(await d.path(), path.join(KEEP, 'shared pupils screen.html'));
  assert.equal(new Set(t.match(/תלמיד \d+/g)).size, N); assert.doesNotMatch(t, /הראשונים/); assert.ok(!/\d{9}/.test(t.replace(/<style>.*?<\/style>/s, '')), 'no identity number');
  assert.equal(await logged(), N); assert.equal(await p.locator('#pl li').count(), 501, 'the screen is as it was');
});

test('the absences: names come from the shared timetable, with the stand-ins and the days off', async () => {
  const day = i => '2026-' + String(9 + i % 4).padStart(2, '0') + '-' + String(i % 27 + 1).padStart(2, '0');
  const S1 = { v: 1, rows: Array.from({ length: 700 }, (_, i) => ({ id: 'r' + i, who: 'w' + i % 80, from: day(i), to: day(i), type: 'other', ...(i % 5 ? {} : { h1: 1, h2: 3 }) })), covers: {}, ext: [{ id: 'e1', name: 'מחליפה לדוגמה' }], off: [{ name: 'טיול', from: '2026-11-10', to: '2026-11-11' }], offer: ['win'], ind: false, admin: false, nos: {} };
  for (let i = 0; i < 40; i++) S1.covers[`r${i}|${day(i)}|2`] = { by: ['x:e1', '-', 'w' + (i + 1) % 80][i % 3], st: '' };
  await save('absences', await p.evaluate(s => MosditOrgWork.K.absences.parts(s).map(x => ({ data: { ...x.data, name: x.key }, hidden: x.hidden })), S1));
  const f = await file('absences'), [, ...rows] = f.rows, kind = k => rows.filter(r => r[0] === k); assert.equal(f.log, rows.length);
  assert.deepEqual([kind('היעדרות').length, kind('מילוי מקום').length, kind('יום בלי לימודים').length, rows.length], [700, 40, 1, 741]);
  assert.ok(rows.every(r => !/שהוסר|undefined|null/.test(r.join())));
  const by = kind('מילוי מקום').map(r => r[7]); assert.deepEqual(['מחליפה לדוגמה (מבחוץ)', 'בלי מחליף', 'עובד 4'].map(n => by.filter(x => x === n).length), [14, 13, 1]);
  const show = d => d.split('-').reverse().join('/'), want = S1.rows.map(r => ['עובד ' + (+r.who.slice(1) + 1), show(r.from), String(r.h1 || '')].join('|')).sort();
  assert.deepEqual(kind('היעדרות').map(r => [r[1], r[3], String(r[5])].join('|')).sort(), want);
});

/* A save takes a moment: it is encrypted and written on the server. Until the answer arrives, the page has to warn whoever closes it */
const warns = () => p.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; });
let held = null;   // set: a save or a deletion waits before it reaches the server
const hold = async r => { const x = r.request(); if (held && x.method() === 'POST' && (/vault_delete/.test(x.url()) || x.postDataJSON().action === 'save')) { held.asked(); await held.wait; } return r.fallback(); };
async function during(click) {
  let go; const wait = new Promise(r => { go = r; }), came = new Promise(asked => { held = { asked, wait }; });
  try {
    await click(); await came; const w = await warns(), back = p.waitForResponse(r => r.request().method() === 'POST' && /org-vault|vault_delete/.test(r.url())); go(); await back;
    const end = Date.now() + 20000; let left; while ((left = await warns()) && Date.now() < end) await p.waitForTimeout(50); return { warned: w, after: left };
  } finally { go(); held = null; }
}
const count = async m => (await q('select count(*)::int n from public.vault_records where module=$1 and deleted_at is null', [m]).catch(() => q('select count(*)::int n from public.vault_records where module=$1', [m])))[0].n;
const SAFE = { warned: true, after: false };

test('closing the page in the middle of a save warns, in every kind of shared screen', async () => {
  const seen = {}; for (const x of ['**/functions/v1/org-vault', '**/rest/v1/rpc/vault_delete']) await p.route(x, hold);
  await S.show(p, 'team'); await p.waitForSelector('#vf'); await p.fill('#vf [data-v=name]', 'עובדת לדוגמה'); seen['a new card'] = await during(() => p.click('#vf [type=submit]')); assert.equal(await count('team'), 1);
  await p.waitForSelector('#vl [data-a=edit]'); await p.click('#vl [data-a=edit]'); await p.waitForSelector('#vc'); await p.fill('#vf [data-v=name]', 'עובדת אחרת'); seen['a changed card'] = await during(() => p.click('#vf [type=submit]'));
  await p.waitForSelector('#vl [data-a=del]'); await p.click('#vl [data-a=del]'); seen['a deleted card'] = await during(() => p.click('#vl .ask .danger')); await p.waitForSelector('#vf ~ .sec .empty'); assert.equal(await p.locator('#vl li').count(), 0);

  await save('transfers', [{ data: { name: 'ספק לדוגמה', month: '2026-12', amount: '100' }, hidden: {} }]);
  await S.show(p, 'transfers'); await p.click('#tl [data-a=edit]'); await p.fill('#tf [data-v=note]', 'הערה'); seen['a transfer'] = await during(() => p.click('#tf [type=submit]'));

  await S.show(p, 'budgets'); await p.fill('#oy', 'תשפ״ז'); await p.click('#on [type=submit]'); seen['a budget'] = await during(() => p.click('#bsv')); assert.equal(await count('budgets'), 1);
  await S.show(p, 'forecasts'); await p.click('#sa'); seen['a forecast'] = await during(() => p.click('#ob [data-b=save]')); assert.ok(await count('forecasts'));
  await S.show(p, 'schedule'); await p.click('[data-tt=staff]'); await p.fill('#sn', 'עובד נוסף'); await p.click('#sa'); seen['a timetable'] = await during(() => p.click('#ob [data-b=save]'));
    assert.deepEqual(seen, Object.fromEntries(Object.keys(seen).map(k => [k, SAFE])));
});

test('nothing went wrong in the browser', () => S.clean());

test('a school year that the license does not cover is not opened, and the screen says why', async () => {
  const said = await p.evaluate(async ([org, row]) => Backend.vaultCall({ action: 'save', module: 'schedule', org, rows: [row] }).then(() => 'saved', e => MosditVault.heb(e)), [school, version('v9', '2099-09-01', '', 1)]);
  assert.match(said, /הרישיון של המוסד לא מכסה את תחילת השנה הזו/);
  assert.equal((await q("select count(*)::int n from public.vault_records where module='schedule'"))[0].n, 2, 'only the two versions of before');
});
