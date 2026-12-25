/* The sample institution (?demo=1) as it is shown to somebody who sees the system for the first time: one school chosen at the
   top, no screen left empty by that choice, the same numbers on every screen, and the sample works on any day of the year. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, all;
before(async () => { S = await H.open(); all = await H.modules(S.server); });
after(async () => { if (S) await S.stop(); });
const text = async p => (await p.locator('#main').innerText()).replace(/[\s\u200e\u200f]+/g, ' ');
/* opens the sample on a date, with the school chosen on its page */
async function sample(day, options) {
  const c = await S.context(options); await c.clock.setFixedTime(new Date(day + 'T10:00:00+02:00'));
  const p = await S.signIn(c, await S.server.addUser({ modules: all, max_institutions: 1, institutions: [], license_until: '2099-01-01' }));
  await p.goto(S.HOME + '?demo=1#dashboard'); await p.waitForSelector('.demobar'); await p.waitForSelector('#main h1');
  await S.show(p, 'institution'); await p.click('[data-body="i:900001"]'); await p.waitForSelector('.ipan');
  return { c, p };
}
/* the choices of the lists: outside Chromium they are not part of innerText */
const choices = async p => (await p.locator('#main option').allTextContents()).join(' ');
const tab = (p, name) => p.locator('#main .btabs button', { hasText: name }).first().click();
/* one press loads the invented file; done: what the screen itself shows when it has read it */
const load = async (p, done) => { await p.click('.demorow button'); await p.waitForFunction(r => new RegExp(r).test(document.querySelector('#main').innerText), done); };

/* the start and the middle of a school year, the turn of a year, a holiday month and a Saturday */
for (const day of ['2026-12-28', '2027-01-01', '2027-02-28', '2027-05-31', '2027-07-15', '2027-09-05', '2027-10-16'])
  test('nothing is empty after a school is chosen, on ' + day, async () => {
    const { c, p } = await sample(day);
    for (const id of ['hours', 'par', 'bud', 'lic']) { await p.click(`[data-it=${id}]`); assert.doesNotMatch(await text(p), /אין מערכת|אין רשימת|אין תקציב|אין חשבון|undefined|NaN/, id); }
    for (const id of ['cash', 'timetable', 'absence', 'parents', 'orgbudget', 'scenarios', 'funds', 'monthly', 'docs', 'expenses']) {
      await S.show(p, id); const t = await text(p);
      assert.doesNotMatch(t, /בלי שיוך|undefined|NaN|Invalid|עוד אין|קודם מוסיפים/, `${id}: ${t.slice(0, 300)}`);
    }
    await S.show(p, 'monthly'); assert.doesNotMatch(await text(p), /לא מכסים|אין יתרת בנק|אין תנועות/);
    await S.show(p, 'cash'); assert.match(await text(p), /אומדן יתרה ב-/);
    /* closing a month: the month before last is closed. The sample stays right on the first days of a month, when little was marked */
    await S.show(p, 'monthly'); await tab(p, 'סגירת חודש'); await p.waitForSelector('.mclose'); assert.match(await choices(p), /, נסגר/); assert.match(await text(p), /מתוך 13 סומנו/);
    S.clean(); await c.close();
  });

test('the same story on every screen: pupils, what the Ministry pays, and the month it paid less', async () => {
  const { c, p } = await sample('2026-12-28');
  await S.show(p, 'budget'); await load(p, 'הפרש 0'); let t = await text(p);
  assert.match(t, /88,382/); assert.match(t, /הפרש 0/);
  await tab(p, 'תשלומי מיתר'); await load(p, 'ירידה של'); t = await text(p);
  assert.match(t, /ירידה של ₪?5,010/); assert.match(t, /סייעות כיתתיות ירד/); assert.doesNotMatch(t, /נעלמו: [1-9]/);
  await S.show(p, 'students'); await load(p, 'קליטה לרשימה'); await p.click('#main button:has-text("קליטה לרשימה")'); await p.waitForFunction(() => /157/.test(document.querySelector('#main').innerText));
  await tab(p, 'מול התקצוב'); await load(p, 'נלקחו מהקובץ'); t = await text(p);
  assert.match(t, /תלמידים במצבת 157/); assert.match(t, /תלמידים שמתוקצבים 156/); assert.match(t, /לומדים ולא מתוקצבים 1 /);
  await S.show(p, 'parents'); assert.match(await text(p), /לפי תלמיד 157/);
  await S.show(p, 'scenarios'); assert.match(await text(p), /תלמידים 157/);
  /* the bank of last month got what the Ministry's file says */
  assert.equal(await p.evaluate(async () => { const r = (await LocalFiles.getNote('demo', 'cash')).accounts[0].rows.filter(x => /משרד החינוך/.test(x.text)).pop(); return r.date.slice(0, 7) + ' ' + r.net; }), '2026-11 83192');
  S.clean(); await c.close();
});

for (const [name, options] of [['a computer', {}], ['a phone', { viewport: { width: 390, height: 844 } }]])
  test('the ten-minute tour on ' + name, async () => {
    const { c, p } = await sample('2026-12-28', options);
    const narrow = async w => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ' is wider than the screen');
    const go = async id => { await S.show(p, id); await narrow(id); };
    await go('budget'); await load(p, 'הפרש 0'); const hours = p.locator('#main table input').first(); await hours.fill('2'); await hours.dispatchEvent('change');
    await p.waitForFunction(() => /הפרש\s*[+\u200e₪\s]*[1-9]/.test(document.querySelector('.res').innerText)); await narrow('budget with a change');
    await go('cash');
    await go('absence'); const open = p.locator('#main select').filter({ hasText: 'מחליפה לדוגמה' });
    assert.match(await text(p), /אלון דוגמה/); assert.ok(await open.count() > 0, 'someone to choose as a substitute');
    assert.ok(await open.filter({ hasText: 'שחר דוגמה' }).count() > 1, 'one of the staff is offered too');
    await open.filter({ hasText: 'שחר דוגמה' }).first().selectOption({ label: await open.filter({ hasText: 'שחר דוגמה' }).first().locator('option', { hasText: 'שחר דוגמה' }).innerText() }); await p.waitForFunction(() => /4 שעות עוד בלי מחליף/.test(document.querySelector('#main').innerText));
    await go('monthly'); assert.match(await text(p), /בקשה אחת מחכה לאישור/);
    await go('expenses'); await p.click('#main button:has-text("אישור לתשלום")'); await p.click('.ask button:has-text("אישור")');
    await p.waitForFunction(() => !/מקדמה לאולם/.test(document.querySelector('#main').innerText));
    /* what was approved a moment ago is no longer waiting in the report */
    await go('monthly'); const t = await text(p); assert.doesNotMatch(t, /מחכה לאישור/); assert.match(t, /הוצאות שאושרו ועוד לא שולמו 1 /); assert.match(t, /3,000 ₪ לפעילות החורף/);
    S.clean(); await c.close();
  });

for (const [name, options] of [['a computer', {}], ['a small phone', { viewport: { width: 320, height: 700 } }]])
test('what was added in 1.44 has data that fits the rest of the sample, on ' + name, async () => {
  const { c, p } = await sample('2026-12-28', options);
  const narrow = async w => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ' is wider than the screen');
  /* closing a month: some lines marked, some open, and the open ones are open on the other screens as well */
  await S.show(p, 'monthly'); await tab(p, 'סגירת חודש'); await p.waitForSelector('.mclose'); let t = await text(p);
  assert.match(t, /סגירת נובמבר 2026/); assert.match(t, /6 מתוך 13 סומנו/); assert.match(await choices(p), /אוקטובר 2026, נסגר/); assert.match(t, /בקשה אחת מחכה לאישור/); await narrow('closing a month');
  /* the suppliers of the file against the bank: found, a wrong sum, not paid yet */
  await S.show(p, 'payments'); await load(p, 'קייטרינג לדוגמה'); await p.click('#iy'); await tab(p, 'מול הבנק'); await p.waitForSelector('#sbs'); t = await text(p);
  assert.match(t, /נמצא תשלום מתאים 2/); assert.match(t, /צריך לבחור 1/); assert.match(t, /רשום ₪5,020.00, יצא ₪5,200.00|ספק ניקיון לדוגמה, ₪5,020.00/); assert.match(t, /אולמי לדוגמה, ₪3,000.00/);
  await p.click('#sbs'); await p.waitForFunction(() => /2 תשלומים סומנו שיצאו מהבנק/.test(document.querySelector('#main').innerText)); assert.match(await text(p), /סומן שיצא ₪6,650.50/); await narrow('suppliers and the bank');
  /* the same catering bill is offered to the yearly budget, and it enters once */
  await S.show(p, 'orgbudget'); t = await text(p); assert.match(t, /מחכות להחלטה: הוצאה אחת, ₪2,450.50/); assert.match(t, /נייר וטונר ציוד משרדי, נייר וטונר ₪1,240.00 כלולה בעלות שהוקלדה/); assert.match(t, /פעילות חברתית ₪34,500.00 ₪6,360.00/);
  await p.check('[data-pc]'); await p.click('[data-pb]'); await p.waitForFunction(() => /8,810\.50/.test(document.querySelector('#main').innerText)); assert.doesNotMatch(await text(p), /מחכות להחלטה/); await narrow('the yearly budget');
  /* parents: a deposit in the bank, and one line for a family with two children */
  await S.show(p, 'parents'); await tab(p, 'מעקב גבייה'); t = await text(p); assert.match(t, /שקדי לדוגמה איילה דוגמה 43 · ב1, אביגיל דוגמה 121 · ה1 ₪320.00/); assert.match(t, /הבטיחו, והתאריך עבר 1/); assert.match(t, /סך האיחור ₪1,600.00/); await narrow('collection');
  /* the letters of the office, for the pupils and for the staff */
  await S.show(p, 'students'); await load(p, 'קליטה לרשימה'); await p.click('#main button:has-text("קליטה לרשימה")'); await tab(p, 'אישורים ורשימות'); await p.waitForSelector('#ogo'); await p.click('#ogo'); await p.waitForSelector('#ltr article'); assert.match(await p.innerText('#ltr article'), /בית ספר לדוגמה/);
  await S.show(p, 'people'); await p.click('.demorow button'); assert.match(await p.innerText('.demorow'), /קודם בוחרים כאן סיסמה/);
  for (const i of [0, 1]) await p.locator('#main input[type=password]').nth(i).fill('סיסמה-לדוגמה-1'); await p.click('#main button:has-text("התחלה")'); await p.waitForSelector('#px-f', { state: 'attached' });
  await load(p, 'ייכנסו: 8'); await p.click('#main button:has-text("הכנסת 8")'); await tab(p, 'אישור העסקה'); await p.waitForSelector('#main select'); assert.match(await choices(p), /שחר דוגמה/); await narrow('letters');
  S.clean(); await c.close();
});

test('the invented files find their screens, and the bank file adds one day to the account', async () => {
  const { c, p } = await sample('2026-12-28');
  await S.show(p, 'file-drop'); await p.click('.demorow button'); await p.waitForFunction(() => (document.querySelector('#main').innerText.match(/זוהה:/g) || []).length === 5);
  assert.doesNotMatch(await text(p), /לא ברור/);
  await p.click('#main button:has-text("מצב הבנקים")'); await p.click('[data-handed] button:has-text("חשבון שוטף לדוגמה")'); await p.waitForFunction(() => /1 תנועות חדשות מתוך 7/.test(document.querySelector('#main').innerText));
  S.clean(); await c.close();
});
