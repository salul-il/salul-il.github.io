'use strict';
/* The study fund of a teacher, by the Ministry's circular 5 of 5787: without a signed form the employer has to contribute. Invented data */
const test = require('node:test'), assert = require('node:assert/strict'), { open } = require('./harness');
let S;
test.before(async () => { S = await open(); });
test.after(async () => { if (S) { await S.stop(); S.clean(); } });

test('a teacher without a study fund gets a warning, and nobody else does', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser());
  await p.setViewportSize({ width: 320, height: 720 });
  await S.show(p, 'people'); for (const x of ['#g1', '#g2']) await p.fill(x, 'example-password-1'); await p.click('#pg button');
  await p.click('#main [data-pt=card]'); await p.fill('#pn', 'עובד לדוגמה'); await p.click('#pa'); await p.click('#main [data-pt=contrib]');
  const warn = () => p.locator('#cn .warnline'), note = () => p.locator('#cn').innerText();
  await p.selectOption('#pj', 'teach'); await p.fill('[data-k=gross]', '10000');
  assert.equal(await p.inputValue('[data-r=edu]'), '4.2'); assert.equal(await p.inputValue('[data-r=redu]'), '8.4');
  assert.equal(await warn().count(), 0); assert.match(await note(), /תשפ״ז\/5/); const cost = await p.innerText('#cc');
  await p.fill('[data-r=redu]', '0'); assert.match(await warn().innerText(), /רק צד אחד/);
  await p.fill('[data-r=edu]', ''); assert.match(await warn().innerText(), /אין הפרשה לקרן השתלמות/);
  assert.equal(await p.locator('#cn .warnline a').first().getAttribute('href'), 'https://meyda.education.gov.il/files/sherut/topeskeren.pdf');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 320, 'fits a phone');
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT, fullPage: true });
  await p.selectOption('#pj', 'teachreg'); assert.equal(await warn().count(), 0); assert.equal(await p.inputValue('[data-r=redu]'), '7.5');
  await p.selectOption('#pj', 'admin'); assert.equal(await warn().count(), 0); assert.ok(!/תשפ״ז\/5/.test(await note()));
  await p.selectOption('#pj', 'wait'); assert.equal(await warn().count(), 0); assert.match(await note(), /ההמתנה כאן היא לפנסיה בלבד/);
  await p.selectOption('#pj', 'teach'); assert.equal(await p.innerText('#cc'), cost);
  await c.close();
});
