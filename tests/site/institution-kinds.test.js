/* The kind of an institution comes from the open list of the Ministry of Education (assets/registry.js): it marks the kinds in the calendar
   (M-128), and says when the list of licensing documents is of another kind (M-132). All the data is invented.
   A mark hides the dates of every other kind, so a partial answer must not mark anything. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const ROW = (n, type, stage, special = 'רגיל') => ({ SEMEL_MOSAD: n, SHEM_MOSAD: 'מוסד ' + n, TEUR_TAT_SUG_MISGERET: type, TEUR_SHLAV_HINUH: stage, TEUR_SUG_CHINUCH: special });
const ALL = [ROW(111111, 'בית ספר', 'יסודי ועליונה', 'מיוחד'), ROW(222222, 'גן ילדים', 'גן ילדים בלבד'), ROW(333333, 'מרכז פסגה', 'לא רלוונטי')];
const own = { amuta: '580000008', amuta_name: 'עמותה לדוגמה' }, inst = (code, name, more) => ({ code, name, ...more });
let S, asked, down = false, all;
const open = async (institutions, u) => { const c = await S.context();
  await c.route('https://data.gov.il/**', r => { const q = new URL(r.request().url()).searchParams; if (down) return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"success":false}' }); const f = JSON.parse(q.get('filters') || '{}'); if (f.SEMEL_MOSAD) asked.push(r.request().url());
    return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, result: { records: ALL.filter(x => (f.SEMEL_MOSAD || []).includes(x.SEMEL_MOSAD)) } }) }); });
  return [c, await S.signIn(c, u || await S.server.addUser({ modules: all, max_institutions: 5, institutions }))]; };
const marks = p => p.evaluate(() => [...document.querySelectorAll('[data-cp=types]:checked')].map(x => x.value).sort());
const press = async (p, re) => { await p.evaluate(() => { document.querySelector('#ckm').closest('details').open = true; }); await p.click('#ckm'); await p.waitForFunction(s => new RegExp(s).test(document.querySelector('#cks').textContent), re.source); };
const put = (key, data) => S.server.root.query("insert into public.site_content(key,kind,data,status,visible,sort) values($1,'date',$2,'partial',true,1) on conflict(key) do update set data=excluded.data", [key, JSON.stringify(data)]);
before(async () => { S = await H.open(); all = await H.modules(S.server); asked = []; const d = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  await put('date:k-day', { title: 'מועד בדיקה של מעונות', from: d, types: ['maon'] }); await put('date:k-special', { title: 'מועד בדיקה מיוחד', from: d, types: ['special'] }); await put('date:k-gan', { title: 'מועד בדיקה של גנים', from: d, types: ['gan'] }); });
after(async () => { if (S) { await S.server.root.query("delete from public.site_content where key like 'date:k-%'"); await S.stop(); } });

test('what each row of the registry is', async () => {
  const [c, p] = await open([inst('111111', 'א')]);
  const k = await p.evaluate(() => [['בית ספר', 'יסודי ועליונה', 'מיוחד'], ['בית ספר', 'חט"ב בלבד', 'רגיל'], ['ישיבה קטנה', 'עליונה בלבד', 'רגיל'], ['מעון יום', 'לא רלוונטי', 'רגיל'], ['אשכול גנים', 'יסודי בלבד', 'מיוחד'], ['מרכז פסגה', 'לא רלוונטי', ''], ['', '', '']]
    .map(([type, stage, special]) => MosditRegistry.kinds({ status: 'found', type, stage, special }).join()).concat(MosditRegistry.kinds({ status: 'none' }).join(), MosditRegistry.kinds().join()));
  assert.deepEqual(k, ['yesodi,high,special', 'high', 'high', 'maon', 'gan,yesodi,special', '', '', '', '']); S.clean(); await c.close();
});

test('the calendar is marked by the institutions, keeps what was marked, and stays after a refresh', async () => {
  asked = []; const [c, p] = await open([inst('111111', 'בית ספר לדוגמה', own), inst('333333', 'מרכז <b>לדוגמה</b>', own)]); const n = t => p.getByText(t, { exact: true }).count();
  await S.show(p, 'calendar'); assert.equal(await n('מועד בדיקה של גנים'), 1); assert.equal(asked.length, 0);   // nothing is asked before the press
  await p.evaluate(() => { document.querySelector('#ckm').closest('details').open = true; }); await p.locator('[data-cp=types][value=maon]').setChecked(true);
  await press(p, /סומן לפי/); assert.deepEqual(await marks(p), ['amuta', 'high', 'maon', 'special', 'yesodi']);
  assert.match(await p.innerText('#cks'), /לא נמצא סוג ל: מרכז <b>לדוגמה<\/b>/); assert.equal(await p.evaluate(() => document.activeElement.id), 'ckm');
  assert.deepEqual([await n('מועד בדיקה מיוחד'), await n('מועד בדיקה של גנים'), await n('מועד בדיקה של מעונות')], [1, 0, 1]);
  assert.equal(asked.length, 1); assert.deepEqual(JSON.parse(new URL(asked[0]).searchParams.get('filters')), { SEMEL_MOSAD: [111111, 333333] }); assert.doesNotMatch(decodeURIComponent(asked[0]), /לדוגמה|@/);
  await p.reload(); await p.waitForSelector('#app:not([hidden])'); await S.show(p, 'calendar'); assert.deepEqual(await marks(p), ['amuta', 'high', 'maon', 'special', 'yesodi']); S.clean(); await c.close();
});

test('no answer, or no kind that is known: nothing is marked and it is said', async () => {
  down = true; const [c, p] = await open([inst('111111', 'א', own)]); await S.show(p, 'calendar'); await press(p, /לא ענה/); assert.deepEqual(await marks(p), []);
  down = false; await press(p, /סומן לפי/); assert.ok((await marks(p)).includes('special')); await c.close();   // a failure is not kept
  const [d, q] = await open([inst('333333', 'ב', own)]); await S.show(q, 'calendar'); await press(q, /לא נמצא במאגר/); assert.deepEqual(await marks(q), []); S.clean(); await d.close();
  const [e, r] = await open([]); await S.show(r, 'calendar'); assert.equal(await r.locator('#ckm').count(), 0); S.clean(); await e.close();
});

test('an answer that comes after another user signed in marks nothing for the other user', async () => {
  const [c, p] = await open([inst('111111', 'א', own)]), next = await S.server.addUser({ modules: all, max_institutions: 2, institutions: [inst('222222', 'ב')] }), { PASSWORD } = require('./supabase-stub.js');
  await S.show(p, 'calendar'); let go; const gate = new Promise(r => { go = r; }), held = []; await c.unroute('https://data.gov.il/**');
  await c.route('https://data.gov.il/**', async r => { held.push(1); await gate; return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, result: { records: ALL } }) }).catch(() => {}); });
  await p.evaluate(() => { document.querySelector('#ckm').closest('details').open = true; }); await p.click('#ckm'); while (!held.length) await p.waitForTimeout(20);
  await p.evaluate(() => document.querySelector('#logout').click()); await p.waitForSelector('#v-login:not([hidden])'); await p.fill('#li-email', next.email); await p.fill('#li-pass', PASSWORD); await p.click('#v-login button[type=submit]'); await p.waitForSelector('#app:not([hidden])');
  await S.show(p, 'calendar'); go(); await p.waitForTimeout(400); assert.deepEqual(await marks(p), []); assert.deepEqual(await p.evaluate(async () => ((await Backend.user()).user_metadata || {}).cal_types || []), []); await c.close();
});

test('licensing: a kindergarten whose list is of a school is said, and only then', async () => {
  const [c, p] = await open([inst('222222', 'מוסד 222222'), inst('111111', 'מוסד 111111')]); await S.show(p, 'docs');
  const read = async () => { await p.setInputFiles('#rdf', []); await p.setInputFiles('#rdf', { name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff"שם המוסד: מוסד 222222"') }); await p.waitForSelector('#rdg'); await p.waitForFunction(() => document.querySelector('#rdv li')); await p.waitForTimeout(300); return p.innerText('#rdv'); };
  assert.match(await read(), /המוסד הוא גן ילדים, ורשימת המסמכים שנבחרה היא של בית ספר/);
  await p.selectOption('#dy', 'gan'); await S.settle(p); assert.doesNotMatch(await read(), /ורשימת המסמכים שנבחרה/);
  await p.selectOption('#di', '111111'); await S.settle(p); assert.doesNotMatch(await read(), /ורשימת המסמכים שנבחרה/); S.clean(); await c.close();
});
