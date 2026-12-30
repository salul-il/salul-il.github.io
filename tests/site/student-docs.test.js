/* The documents of a pupil and the official source of each one: what is shown, what goes into the letter to the parents, and marks that were
   saved before the list grew. Invented pupils. The addresses are only read here, never opened. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');

let S, p, c;
before(async () => { S = await H.open(); c = await S.context({ viewport: { width: 390, height: 844 } });
  p = await S.signIn(c, await S.server.addUser({ modules: await H.modules(S.server), license_until: '2099-01-01' }));
  const id = n => { let t = 0; for (let i = 0; i < 8; i++) { const d = +n[i] * (i % 2 + 1); t += d > 9 ? d - 9 : d; } return n + (10 - t % 10) % 10; };
  await S.show(p, 'students'); await p.setInputFiles('#sx', { name: 'תלמידים.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeffמספר זהות,שם משפחה,שם פרטי,כיתה,תאריך כניסה\r\n' + id('10000001') + ',דוגמה,ראשון,א1,1.9.2026\r\n' + id('10000002') + ',דוגמה,שני,ב1,1.9.2026') });
  await p.click('#iy'); await p.waitForSelector('#sl table'); await p.locator('[data-st]', { hasText: 'כרטיסים' }).click(); await p.waitForSelector('[data-kr]'); });
after(async () => { if (S) { const bad = S.problems; await S.stop(); assert.deepEqual([...new Set(bad)], []); } });

test('every document says who asks for it, and only the health declaration and its report are counted from the start', async () => {
  const L = await p.$$eval('[data-kr]', l => l.map(e => { const n = document.getElementById(e.getAttribute('aria-describedby')); return { id: e.dataset.kr, on: e.checked, text: n.textContent, links: [...n.querySelectorAll('a')].map(a => [a.href, a.rel]) }; }));
  assert.deepEqual(L.map(d => d.id), ['health', 'moe', 'reg', 'own', 'mov', 'con', 'idc', 'prev']); assert.deepEqual(L.filter(d => d.on).map(d => d.id), ['health', 'moe']);
  for (const d of L) { assert.ok(d.text.length > 30, d.id);
    if (d.id === 'prev') assert.match(d.text, /לא מצאנו/); else assert.ok(d.links.length, d.id);
    for (const [u, rel] of d.links) { assert.match(u, /^https:\/\/(meyda|apps)\.education\.gov\.il\//); assert.match(rel, /noopener/); } }
  assert.equal(await p.locator('#sbody [data-ks=com], #kq').count(), 0, 'special education stays off');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'not wider than the phone');
});

test('the list also answers for middle and high schools, with the standing order of the ministry', async () => {
  const of = async d => p.evaluate(d => { const n = document.getElementById(document.querySelector(`[data-kr=${d}]`).getAttribute('aria-describedby')); return { text: n.textContent, links: [...n.querySelectorAll('a')].map(a => a.href) }; }, d);
  for (const d of ['reg', 'own', 'mov', 'idc']) { const x = await of(d); assert.match(x.text, /על־יסודי/, d); assert.ok(x.links.some(u => u.endsWith('siduri=485')), d); }
  assert.match((await of('con')).text, /רק לשנת הלימודים שבה ניתן/); assert.match((await of('prev')).text, /רק עם הסכמת ההורים/);
});

test('the letter asks the parents only for what they bring, not for what the institution does', async () => {
  for (const d of ['own', 'reg', 'con']) await p.check(`[data-kr=${d}]`);
  await p.locator('[data-ko]').first().click(); await p.waitForSelector('#kc'); await p.click('#kp');
  await p.waitForFunction(() => /עוד לא התקבלו/.test(document.querySelector('#main').textContent));
  const li = (await p.$$eval('#main ul li', l => l.map(e => e.textContent.trim()))).filter(t => /הצהרת|טופס|אישור|הסכמת/.test(t));
  assert.deepEqual(li, ['הצהרת בריאות שנתית מההורים', 'טופס רישום חתום', 'הסכמת הורים להעברת מידע מהמוסד הקודם']);
  assert.match(await p.textContent('#main'), /על הטופס העדכני של המשרד/);
});

test('marks that were saved before the list grew are read as they were', async () => {
  const r = await p.evaluate(() => { const C = MosditStudentCard, old = { health: { s: 'have', d: '2026-09-01', y: 2027 }, reg: { s: 'have', d: '2026-02-01' }, idc: { s: 'na' }, prev: { s: 'missing' }, com: { s: 'have' } };
    return { docs: C.clean(old), next: Object.keys(C.lasting({ ...old, own: { s: 'have', d: '2026-02-01' } })), need: C.cleanNeed(['health', 'idc', 'com']), miss: C.lacking({ docs: old }, ['health', 'reg', 'idc', 'prev', 'own'], 2027).map(d => d.id) }; });
  assert.deepEqual(r, { docs: { health: { s: 'have', d: '2026-09-01', y: 2027 }, reg: { s: 'have', d: '2026-02-01' }, idc: { s: 'na' }, prev: { s: 'missing' } }, next: ['reg', 'own', 'idc', 'prev'], need: ['health', 'idc'], miss: ['own', 'prev'] });
});
