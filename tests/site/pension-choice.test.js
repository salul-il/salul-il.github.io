'use strict';
/* The pension deduction of a teacher: 6% or 7% by the Ministry's form א׳1, or a percent between them, and 6% when nothing was chosen. The severance is
   8.33% in every kind of job that has it, by the decision of the institution. Invented data */
const test = require('node:test'), assert = require('node:assert/strict'), { open, modules } = require('./harness');
let S;
test.before(async () => { S = await open(); });
test.after(async () => { if (S) { await S.stop(); S.clean(); } });

const rates = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#main [data-r]')].map(e => [e.dataset.r, e.value])));
const card = async (p, name) => { await p.click('#main [data-pt=card]'); await p.fill('#pn', name); await p.click('#pa'); await p.click('#main [data-pt=contrib]'); };

test('the card of a teacher: the choice, and nobody else is asked', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser({ modules: await modules(S.server) }));
  await p.setViewportSize({ width: 320, height: 720 });
  await S.show(p, 'people'); for (const x of ['#g1', '#g2']) await p.fill(x, 'example-password-1'); await p.click('#pg button');
  await card(p, 'עובד לדוגמה');
  const ask = p.getByLabel('ניכוי הפנסיה שהעובד בחר');
  assert.equal(await ask.isVisible(), false, 'no job yet');
  await p.selectOption('#pj', 'teach'); await p.fill('[data-k=gross]', '10000');
  assert.equal(await ask.inputValue(), '6');
  assert.deepEqual(await rates(p), { pen: '6', edu: '4.2', rpen: '7.5', sev: '8.33', redu: '8.4' });
  assert.match(await p.innerText('#cn'), /פיצויים: 8\.33%, לפי קביעת המוסד\. במקורות שכאן כתוב 6\.224%/);
  assert.match(await p.innerText('#cd'), /600\.00/); const cost = await p.innerText('#cc');
  await ask.selectOption('7');
  assert.equal((await rates(p)).pen, '7'); assert.match(await p.innerText('#cd'), /700\.00/);
  assert.equal(await p.innerText('#cc'), cost, 'the deduction is not a cost of the employer');
  await p.fill('[data-r=edu]', '0'); const mid = p.getByLabel('האחוז שהעובד בחר, בין 6 ל-7'); assert.equal(await mid.isVisible(), false);
  await ask.selectOption('mid'); assert.equal((await rates(p)).pen, '7', 'nothing changes before a percent is typed');
  await mid.fill('8'); await mid.press('Tab'); assert.equal((await rates(p)).pen, '7', 'above the range'); await mid.fill('6,5'); await mid.press('Tab'); assert.equal((await rates(p)).pen, '7', 'a comma is not read as a percent'); assert.match(await p.innerText('.vmsg'), /6\.5$/); await mid.fill('6.5'); await mid.press('Tab');
  assert.deepEqual(await rates(p), { pen: '6.5', edu: '0', rpen: '7.5', sev: '8.33', redu: '8.4' }, 'a percent between, and the study fund stays as typed');
  assert.match(await p.innerText('#cd'), /650\.00/); assert.equal(await ask.inputValue(), 'mid'); assert.equal(await mid.inputValue(), '6.5');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 320, 'fits a phone');
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT, fullPage: true });
  await p.selectOption('#pj', 'teachreg'); assert.equal(await mid.inputValue(), '6.5', 'the choice stays when only the study fund changes'); assert.equal((await rates(p)).pen, '6.5');
  await p.fill('[data-r=pen]', '6.25'); assert.equal(await mid.inputValue(), '6.25', 'typed below, and read as the choice');
  await p.fill('[data-r=pen]', '5'); assert.equal(await ask.inputValue(), ''); assert.equal(await mid.isVisible(), false); assert.match(await ask.locator('option:checked').textContent(), /שהוקלדו/);
  await p.fill('[data-r=pen]', '7'); assert.equal(await ask.inputValue(), '7');
  for (const [job, pen, sev] of [['adminst', '7', '8.33'], ['admin', '6', '8.33'], ['teachold', '2', '0'], ['wait', '0', '0']]) {
    await p.selectOption('#pj', job); assert.equal(await ask.isVisible(), false, job);
    const r = await rates(p); assert.deepEqual([r.pen, r.sev], [pen, sev], job);
  }
  await p.selectOption('#pj', 'adminst'); await p.selectOption('#pj', 'teach'); assert.equal(await ask.inputValue(), '6', 'the 7% of another job is not a choice');
  await c.close();
});

test('a card that was saved before keeps its percentages', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser({ modules: await modules(S.server) }));
  await S.show(p, 'people'); for (const x of ['#g1', '#g2']) await p.fill(x, 'example-password-1'); await p.click('#pg button');
  /* what the version before this one wrote for a teacher: 7% with nothing about a choice */
  await card(p, 'עובד ישן'); await p.selectOption('#pj', 'teach');
  for (const [k, v] of Object.entries({ pen: '7', sev: '6.224' })) await p.fill(`[data-r=${k}]`, v);
  await p.fill('[data-k=gross]', '10000');
  await p.evaluate(() => window.MosditPeople.flush());
  const before = await p.evaluate(() => JSON.stringify(window.MosditPeople.list()));
  assert.ok(!/pick|choice/.test(before), 'nothing new is kept in the card');
  await p.reload(); await S.show(p, 'people'); await p.fill('#g1', 'example-password-1'); await p.click('#pg button');
  await p.click('#main [data-pt=contrib]'); await p.locator('#pc').waitFor();
  assert.equal(await p.inputValue('#pc'), '7'); assert.equal((await rates(p)).pen, '7');
  assert.equal((await rates(p)).sev, '6.224'); assert.equal(await p.evaluate(() => JSON.stringify(window.MosditPeople.list())), before);
  /* a percent between the two is kept, and is there again as the choice */
  await p.selectOption('#pc', 'mid'); await p.fill('#pc1', '6.5'); await p.press('#pc1', 'Tab'); assert.equal((await rates(p)).sev, '6.224', 'the choice is of the deduction only');
  await p.evaluate(() => window.MosditPeople.flush()); await p.reload(); await S.show(p, 'people'); await p.fill('#g1', 'example-password-1'); await p.click('#pg button');
  await p.click('#main [data-pt=contrib]'); await p.locator('#pc').waitFor(); assert.equal(await p.inputValue('#pc'), 'mid'); assert.equal(await p.inputValue('#pc1'), '6.5'); assert.equal((await rates(p)).pen, '6.5');
  await c.close();
});

test('the salary calculator fills by the choice', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser({ modules: await modules(S.server) }));
  await S.show(p, 'salary'); await p.fill('#gr', '10000');
  const ask = p.getByLabel('ניכוי הפנסיה שהעובד בחר'), got = async () => { await p.click('#cf'); return [await p.inputValue('#e-pen'), await p.inputValue('#r-pen'), await p.inputValue('#r-sev')]; };
  assert.equal(await ask.isVisible(), false);
  await p.selectOption('#cj', 'teach'); assert.equal(await ask.isVisible(), true);
  assert.deepEqual(await got(), ['6', '7.5', '8.33']);
  await ask.selectOption('7'); assert.equal(await p.inputValue('#e-pen'), '6', 'nothing moves before the button'); assert.deepEqual(await got(), ['7', '7.5', '8.33']);
  const mid = p.getByLabel('האחוז שהעובד בחר, בין 6 ל-7'); assert.equal(await mid.isVisible(), false); await ask.selectOption('mid');
  assert.deepEqual(await got(), ['7', '7.5', '8.33'], 'nothing is filled without the percent'); await mid.fill('6,5'); assert.deepEqual(await got(), ['7', '7.5', '8.33'], 'a comma'); await mid.fill('6.5'); assert.deepEqual(await got(), ['6.5', '7.5', '8.33']);
  await p.selectOption('#cj', 'adminst'); assert.equal(await ask.isVisible(), false); assert.equal(await mid.isVisible(), false); assert.deepEqual(await got(), ['7', '7.5', '8.33']);
  await p.selectOption('#cj', 'admin'); await ask.waitFor({ state: 'hidden' }); assert.deepEqual(await got(), ['6', '6.5', '8.33']);
  await c.close();
});

test('the severance: the minimum of the law stays in the audit and in the table of rates, and the notice to an employee writes the percent of the card', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser({ modules: await modules(S.server) }));
  await S.show(p, 'people'); await S.show(p, 'funds');
  const r = await p.evaluate(() => { const C = MosditContrib, E = { name: 'עמותה לדוגמה' }, told = (job, sev) => { const r = C.rates(job), x = { ...MosditPeople.blank(), job, r: { pen: r.pen, rpen: r.rpen, sev: sev ?? r.sev, edu: '', redu: '' } };
      return MosditNotice.build(E, x).blocks.flatMap(b => b.rows || []).find(r => r[0] === 'פנסיה')[3]; };
    return { sev: Object.values(C.PENSION).map(x => [x.sev, x.law ?? null]), fund: MosditFunds.expected({ kind: 'pension', rate: 'teach' }, { base: 1000000 }),
      told: [told('adminst'), told('admin'), told('teach'), told('admin', 6)] }; });
  assert.deepEqual(r.sev, [[8.33, 6], [8.33, 6.224], [8.33, 6], [0, null], [0, null]]);
  assert.deepEqual(r.told, ['7.5%, ועוד פיצויים 8.33%', '6.5%, ועוד פיצויים 8.33%', '7.5%, ועוד פיצויים 8.33%', '6.5%, ועוד פיצויים 6%']);
  /* 7 + 7.5 + 8.33 percent of 10,000 */
  assert.equal(r.fund.ag, 228300);
  /* the audit: 13% of the pensionable wage is above the 12.5% of the order, and 12% is below it */
  await S.show(p, 'audit'); await p.waitForFunction(() => window.MosditAuditCheck);
  const low = await p.evaluate(() => [13, 12].map(v => MosditAuditCheck.fundsReport([{ name: 'א', rows: [['מספר זהות', 'שם העובד', 'שכר ברוטו', 'שכר לתגמולים', 'הועבר לגמל'], ['123456782', 'עובד לדוגמה', 10000, 10000, v * 100]] }], '2025')).map(r => [r.rows.length, JSON.stringify(r.issues).match(/נמוכה מ-[\d.]+%/)?.[0] || '']));
  assert.deepEqual(low, [[1, ''], [1, 'נמוכה מ-12.5%']]); await c.close();
});
