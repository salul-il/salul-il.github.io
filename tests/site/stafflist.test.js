/* One list of staff (M-213): the cards, and whoever is in the timetable linked to them. Links are suggested and never made
   without approval, nothing that was kept is lost, and old data and old backups work as they are. All the data is invented. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
const PASS = 'סיסמה-לדוגמה-1', A = 'i:111111', B = 'i:222222', OWN = { amuta: '580000008' };
let S, C, p;
const person = (id, name, x = {}) => ({ id, name, table: '-1', base: '', others: '', roles: [], bagrut: [], ...x });
const version = (id, from, staff, x = {}) => ({ id, from, to: from.slice(0, 4) * 1 + 1 + '-06-30', hours: [8, 8, 8, 8, 8, 0], classes: [{ id: 'c1', name: 'ז1' }], acts: [], staff,
  slots: { [staff[0].id + '|4|1']: { t: 'front', c: 'c1', b: 'חשבון' } }, ...x });
const role = { id: 'other', name: 'רכזת', pct: '5', hours: '2' };
/* as an older version of the site wrote it: no links anywhere */
const OLD = { v: 1, cur: 'v2', versions: [version('v1', '2025-09-01', [person('e1', 'דנה כהן')], { lock: '2026-09-01' }),
  version('v2', '2026-09-01', [person('e1', 'דנה כהן', { roles: [role] }), person('e2', 'לוי יוסי'), person('e3', 'מיכל אברהמי'), person('e4', 'רון ישראלי')])] };
const get = name => p.evaluate(async n => LocalFiles.getNote(await Backend.uid(), n), name);
const set = (name, d) => p.evaluate(async ([n, x]) => LocalFiles.setNote(await Backend.uid(), n, x), [name, d]);
const cards = async () => { await p.evaluate(() => MosditPeople.flush()); const s = await get('people'); return p.evaluate(async ([t, w]) => MosditPayments.unseal(t, w, 'mosdit-people'), [s, PASS]); };
const main = async () => (await p.locator('#main').innerText()).replace(/\s+/g, ' ');
const tab = async k => { await p.click(`[data-pt=${k}]`); await S.settle(p); };
const press = async (sel, n = 0) => { await p.locator(sel).nth(n).click(); await S.settle(p); };
const links = async () => (await get('timetable')).versions.map(v => v.staff.map(x => x.card || ''));
const unlinked = d => JSON.parse(JSON.stringify(d, (k, v) => k === 'card' ? undefined : v));
const choose = async v => { await p.selectOption('#ctxBody', v); await S.settle(p); };

before(async () => {
  S = await H.open(); C = await S.context();
  p = await S.signIn(C, await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3,
    institutions: [{ code: '111111', name: 'מוסד ראשון', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }, { code: '222222', name: 'מוסד שני', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] }));
  await set('timetable', OLD); await S.show(p, 'people');
  await p.fill('#g1', PASS); await p.fill('#g2', PASS); await p.click('#pg button[type=submit]');
  for (const [n, k] of [['דנה כהן', '000000018'], ['יוסי לוי', ''], ['מיכל אברהמי', ''], ['מיכל אברהמי', '']]) { await p.fill('#pn', n); await p.click('#pa'); if (k) await p.fill('[data-k=idn]', k); }
});
after(async () => { if (S) await S.stop(); });

test('names: what counts as alike', async () => {
  const r = await p.evaluate(() => [['דנה כהן', ' דנה  כהן '], ["ג'ני בן־דוד", 'ג׳ני בן-דוד'], ['לוי יוסי', 'יוסי לוי'], ['דנה כהן', 'דנה רחל כהן'], ['דנה כהן', 'דינה כהן'], ['דנה כהן', 'דנה לוי'], ['דנה', 'דנה כהן'], ['רן', 'דן'], ['', '']].map(x => MosditPeople.alike(...x)));
  assert.deepEqual(r, ['same', 'same', 'order', 'near', 'near', '', '', '', '']);
});

test('opening the list suggests and changes nothing', async () => {
  await tab('list'); const t = await main();
  assert.equal(await p.locator('[data-ok]').count(), 3); assert.ok(t.includes('שם זהה') || await p.locator('[data-mc] option', { hasText: 'שם זהה' }).count());
  assert.equal(await p.locator('[data-ad]').count(), 1, 'one person of the timetable has no card'); assert.ok(t.includes('רון ישראלי'));
  assert.deepEqual(await get('timetable'), OLD); assert.equal((await cards()).staff.length, 4);
});

test('an approved link is written in every version, and nothing else in the timetable changes', async () => {
  await press('[data-ok]', 0); const d = await get('timetable'), id = (await cards()).staff[0].id;
  assert.deepEqual(d.versions.map(v => v.staff[0].card), [id, id]); assert.deepEqual(unlinked(d), OLD);
  assert.ok((await main()).includes('2 גרסאות, רכזת'));
});

test('a refused pair is not suggested again, also after locking', async () => {
  await press('[data-no]', 0); assert.equal(await p.locator('[data-ok]').count(), 1);
  assert.equal(await p.locator('[data-ad]').count(), 2, 'whoever was refused can be added as someone else');
  await p.evaluate(() => MosditPeople.flush()); await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'people');
  await p.fill('#g1', PASS); await p.click('#pg button[type=submit]'); await p.waitForSelector('#pw'); await tab('list');
  assert.equal(await p.locator('[data-ok]').count(), 1); assert.equal((await cards()).no.length, 1);
});

test('two cards of one person: joined only when nothing is lost', async () => {
  let d = await cards(); const [a, b] = d.staff.filter(x => x.name === 'מיכל אברהמי');
  await p.selectOption('[data-mc]', b.id); await press('[data-ok]');           // the timetable is linked to the second card
  await tab('card'); await p.selectOption('#pw', a.id); await p.fill('[data-k=phone]', '0500000001'); await p.selectOption('#pw', b.id); await p.fill('[data-k=phone]', '0500000002'); await p.fill('[data-k=city]', 'עיר לדוגמה');
  await tab('list'); assert.equal(await p.locator('[data-tw]').count(), 0); assert.ok((await main()).includes('הפרטים שונים בשני הכרטיסים: טלפון'));
  await tab('card'); await p.selectOption('#pw', b.id); await p.fill('[data-k=phone]', ''); await tab('list');
  await p.click('[data-tw]'); assert.equal((await cards()).staff.length, 4, 'asks first'); await press('.ask button');
  d = await cards(); const m = d.staff.filter(x => x.name === 'מיכל אברהמי'); assert.equal(m.length, 1); assert.deepEqual([m[0].id, m[0].phone, m[0].city], [a.id, '0500000001', 'עיר לדוגמה']);
  assert.equal((await get('timetable')).versions[1].staff[2].card, a.id, 'the link follows');
});

test('a person of the timetable joins the list, and a new name is changed only on request', async () => {
  const n = await p.locator('[data-ad]').count(); assert.equal(n, 2); await press('#la'); assert.equal(await p.locator('[data-ad]').count(), 0);
  let d = await cards(); assert.equal(d.staff.length, 5); assert.ok((await links())[1].every(x => d.staff.some(c => c.id === x)));
  const ron = d.staff.find(x => x.name === 'רון ישראלי'); await tab('card'); await p.selectOption('#pw', ron.id); await p.fill('[data-k=name]', 'רון ישראלי לוי');
  await tab('list'); assert.ok((await main()).includes('שם במערכת: רון ישראלי')); assert.equal((await get('timetable')).versions[1].staff[3].name, 'רון ישראלי');
  await press('[data-nm]'); assert.equal((await get('timetable')).versions[1].staff[3].name, 'רון ישראלי לוי');
});

test('unlinking, and deleting a card, leave the timetable whole', async () => {
  const names = (await get('timetable')).versions.map(v => v.staff.map(x => x.name));
  await p.click('[data-un]'); await press('.ask button'); assert.equal((await links())[1].filter(Boolean).length, 3);
  const id = (await cards()).staff.find(x => x.name === 'רון ישראלי לוי').id; await tab('card'); await p.selectOption('#pw', id); await p.click('#pd'); await press('.ask button');
  assert.deepEqual((await get('timetable')).versions.map(v => v.staff.map(x => x.name)), names); await tab('list'); assert.equal(await p.locator('[data-ad]').count(), 1);
});

test('the timetable adds from the open list, linked', async () => {
  await tab('card'); await p.fill('#pn', 'עובדת חדשה'); await p.click('#pa'); const id = (await cards()).staff.pop().id;
  await S.show(p, 'timetable'); await p.click('[data-tt=staff]'); await p.selectOption('#slc', id); await p.click('#slb'); await p.waitForTimeout(400);
  const l = (await get('timetable')).versions[1].staff.pop(); assert.deepEqual([l.name, l.card], ['עובדת חדשה', id]);
  assert.equal(await p.locator('#slc option', { hasText: 'עובדת חדשה' }).count(), 0);
});

test('two institutions: a card of one is not suggested for the other', async () => {
  const d = await get('timetable'); d.versions[1] = { ...d.versions[1], inst: '111111', ...OWN }; d.versions.push(version('v3', '2026-09-01', [person('f1', 'דנה כהן')], { inst: '222222', ...OWN })); await set('timetable', d);
  await S.show(p, 'people'); await tab('card'); const c = (await cards()).staff.find(x => x.name === 'דנה כהן'); await p.selectOption('#pw', c.id);
  await p.click('[data-own]'); await p.selectOption('.assign select', A); await p.click('.assign button'); await tab('list');
  assert.ok(!(await p.locator('[data-ok]').allInnerTexts()).length || !(await p.locator('.vlist li', { hasText: 'מוסד שני' }).locator('[data-ok]').count()));
  await choose(B); await tab('list'); assert.equal(await p.locator('[data-ok]').count(), 0); assert.equal(await p.locator('[data-ad]').count(), 1);
  await press('[data-ad]'); const n = (await cards()).staff.filter(x => x.name === 'דנה כהן'); assert.deepEqual(n.map(x => x.inst), ['111111', '222222']);
  await choose(''); await tab('list'); assert.equal(await p.locator('[data-tw]').count(), 0, 'a card in each institution is not a double');
});

test('an old backup of both is restored as it is, and the suggestions come back', async () => {
  const file = await p.evaluate(async ([tt, w]) => { const b = n => ({ ...MosditPeople.blank(n) }), old = { v: 1, emp: {}, staff: [b('דנה כהן')] };
    return MosditPayments.seal({ v: 1, at: 1, owner: await Backend.uid(), left: 0, notes: [{ name: 'timetable', ts: 1, data: tt }, { name: 'people', ts: 1, data: await MosditPayments.seal(old, w, 'mosdit-people') }], files: [] }, w, 'mosdit-backup'); }, [OLD, PASS]);
  await p.evaluate(() => MosditPeople.flush()); for (const k of ['timetable', 'people']) await p.evaluate(async n => LocalFiles.delNote(await Backend.uid(), n), k);
  await p.reload(); await p.waitForSelector('#main h1'); await S.show(p, 'backup'); await p.setInputFiles('#rs-f', { name: 'old.mosdit', mimeType: 'text/plain', buffer: Buffer.from(file) }); await p.fill('#rs-p', PASS); await p.click('#rs button'); await p.click('#rs-go');
  await p.waitForFunction(() => location.hash === '#dashboard'); await p.waitForSelector('#main h1'); assert.deepEqual(await get('timetable'), OLD);
  await S.show(p, 'people'); await p.fill('#g1', PASS); await p.click('#pg button[type=submit]'); await p.waitForSelector('#pw'); await tab('list');
  assert.equal(await p.locator('[data-ok]').count(), 1); assert.equal(await p.locator('[data-ad]').count(), 3); assert.deepEqual(await get('timetable'), OLD);
});

test('no errors, and no request to another site', () => S.clean());
