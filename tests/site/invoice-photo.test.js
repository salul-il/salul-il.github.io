/* A photo of an invoice in the expense form (requests.js): the camera button on a phone, what is read from the picture,
   the comparison that is asked for before it is sent, and a second photo or typing that comes meanwhile.
   The invoices are drawn here and are not real. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, user, p, photo, other, plain;

before(async () => {
  S = await H.open(); user = await S.server.addUser({ modules: ['loan'] }); await H.organisation(S.server, user, ['expenses']);
  p = await S.signIn(await S.context({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } }), user);
  const draw = (lines, font) => p.evaluate(async ({ lines, font }) => {
    const c = document.createElement('canvas'); c.width = 1200; c.height = 1600; const x = c.getContext('2d');
    x.fillStyle = '#8a6f55'; x.fillRect(0, 0, 1200, 1600); x.translate(600, 800); x.rotate(.02); x.fillStyle = '#fbfaf5'; x.fillRect(-520, -720, 1040, 1440);
    x.fillStyle = '#222'; x.direction = 'rtl'; x.textAlign = 'right'; x.font = font; lines.forEach((l, i) => x.fillText(l, 460, -600 + i * 110));
    return c.toDataURL('image/jpeg', .85).split(',')[1];
  }, { lines, font }).then(b => ({ name: 'image.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b, 'base64') }));
  photo = await draw(['דפוס הדוגמה בע"מ', 'תאריך: 14/12/2026', 'חשבונית מס מספר 20418', 'סה"כ לפני מע"מ: 1,500.00', 'מע"מ 18%: 270.00', 'סה"כ לתשלום: 1,770.00'], '44px Arial');
  other = await draw(['דפוס הדוגמה בע"מ', 'תאריך: 20/12/2026', 'דרישת תשלום', 'לתשלום: 850.50'], '44px Arial');
  plain = await draw([], '44px Arial');
});
after(async () => { if (S) await S.stop(); });

const form = async () => { await S.show(p, 'expenses'); await p.locator('#main [data-t=expense]').click(); await p.waitForSelector('#rf #ff'); };
const done = t => p.waitForFunction(t => document.querySelector('#fm').textContent.includes(t), t, { timeout: 90000 });
const val = s => p.inputValue(s);

test('a photo from the camera fills the form, and waits for a comparison before it is sent', async () => {
  await form(); assert.equal(await p.getAttribute('#fq', 'capture'), 'environment'); assert.ok(await p.locator('.rqcam').isVisible());
  await p.setInputFiles('#fq', photo); await done('זוהה');
  assert.deepEqual([await val('#fk'), await val('#fx'), await val('#fd'), await val('#fv')], ['invoice', '20418', '2026-12-14', '1770.00']);
  assert.ok(await p.locator('.rqph').evaluate(i => i.complete && i.naturalWidth > 500), 'the photo is shown');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing is wider than the screen');
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('#fsv')]), fs = require('fs');
  assert.ok(fs.readFileSync(await file.path()).equals(photo.buffer), 'the very same file is saved, so its fingerprint fits'); assert.match(file.suggestedFilename(), /\.jpg$/);
  await p.fill('#ft', 'חוברות'); await p.fill('#fs', 'דפוס הדוגמה');
  await p.click('#rf [data-send]'); assert.match(await p.innerText('#fz'), /השוו/); assert.equal(await p.evaluate(() => document.activeElement.id), 'fok');
  await p.check('#fok'); await p.click('#rf [data-send]'); await p.waitForFunction(() => /₪1,770/.test(document.querySelector('#rl').textContent));
  const r = await p.evaluate(async () => (await Backend.reqList('expenses')).rows.find(x => x.data.doc_no === '20418'));
  assert.equal(r.status, 'submitted'); assert.equal(r.amount, 1770); assert.equal(r.data.file_hash, require('crypto').createHash('sha256').update(photo.buffer).digest('hex'));
  assert.ok(await p.locator('#fokl').isHidden(), 'the next form starts clean');
});

test('another photo takes back what the first one filled in, and typing is not replaced', async () => {
  await form(); await p.setInputFiles('#ff', photo); await done('זוהה'); assert.equal(await val('#fx'), '20418'); assert.equal(await p.locator('#fsv').count(), 0, 'a file that was chosen is already kept somewhere');
  await p.setInputFiles('#fq', other); await p.waitForSelector('#fpv img'); await p.fill('#fv', '900'); await done('דרישת תשלום');
  assert.equal(await val('#fx'), '', 'the number of the first document is gone'); assert.equal(await val('#fd'), '2026-12-20'); assert.equal(await val('#fv'), '900'); assert.match(await p.innerText('#fm'), /לא הוחלף/);
  assert.equal(await p.evaluate(() => document.querySelector('#ff').files.length), 0);
  await S.show(p, 'loan'); await form(); assert.ok(await p.locator('#fokl').isVisible(), 'still asked for after another screen');
});

test('a picture without details, and a file that is not a picture, are explained', async () => {
  await form(); await p.setInputFiles('#ff', plain); await done('לא זוהו פרטים בתמונה'); assert.equal(await p.locator('#fok').isChecked(), false);
  await p.setInputFiles('#ff', { name: 'image.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture') }); await done('אי אפשר לפתוח את התמונה');
  await p.setInputFiles('#ff', { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('text') }); await done('PDF או תמונה');
  S.clean();
});

test('on a computer there is no camera button', async () => {
  const q = await S.signIn(await S.context(), user); await S.show(q, 'expenses'); await q.locator('#main [data-t=expense]').click(); await q.waitForSelector('#ff');
  assert.equal(await q.locator('#fq').count(), 0); assert.match(await q.getAttribute('#ff', 'accept'), /image\/jpeg/); S.clean();
});
