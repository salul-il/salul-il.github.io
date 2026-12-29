/* What a licensing document says about the institution, against the institution, the open registry and the other documents (M-132).
   All the data is invented. A detail that is wrongly called "the same" is the failure that matters here. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, C, p, user, asked = [], down = false;
const NAME = 'בית ספר אורות לדוגמה', OWNER = 'עמותת אורות לדוגמה', NO = '580000008';
const INST = [{ code: '123456', name: NAME, amuta: NO, amuta_name: OWNER }, { code: '654321', name: 'גן שקד לדוגמה' }];
before(async () => {
  S = await H.open(); C = await S.context();
  await C.route('https://data.gov.il/**', r => {
    const u = new URL(r.request().url()), f = JSON.parse(u.searchParams.get('filters')), [k, nos] = Object.entries(f)[0]; asked.push(u.searchParams.get('filters'));
    const known = { SEMEL_MOSAD: { 123456: { SEMEL_MOSAD: 123456, SHEM_MOSAD: 'אורות לדוגמה', ISV_SHEM_ISHUV: 'צפת' } }, 'מספר עמותה': { [NO]: { 'מספר עמותה': +NO, 'שם עמותה בעברית': OWNER, 'סטטוס עמותה': 'רשומה' } } };
    return down ? r.abort() : r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, result: { records: nos.map(n => (known[k] || {})[n]).filter(Boolean) } }) }); });
  user = await S.server.addUser({ modules: ['docs'], max_institutions: 3, institutions: INST }); p = await S.signIn(C, user);
});
after(async () => { if (S) await S.stop(); });

test('facts: only what is written next to its own label', async () => {
  const F = L => p.evaluate(t => { const { text, ...f } = MosditDocRead.facts(t, '2026-12-24'); return f; }, L.join('\n'));
  const none = { codes: [], name: '', owners: [], addr: '', plots: [], bad: '', audit: '' };
  assert.deepEqual(await F(['שם המוסד: בית ספר אורות לדוגמה סמל מוסד: 0123456 טלפון: 02-5555555', 'כתובת המבנה: רחוב הדקל 12, צפת, גוש 4321 חלקה 17', 'שם הבעלות: עמותת אורות לדוגמה, ע"ר 580000008', 'תאריך ביצוע המבדק: 3.11.2025']),
    { ...none, codes: ['123456'], name: 'בית ספר אורות לדוגמה', addr: 'רחוב הדקל 12, צפת', owners: [{ no: NO, strong: true, bad: false }], plots: ['4321/17'], audit: '2025-11-03' });
  assert.deepEqual(await F(['מוסד שסמלו 123456 אשר נמצא בכתובת הדקל 12 צפת בגוש: 4321 בחלקה: 17']), { ...none, codes: ['123456'], addr: 'הדקל 12 צפת', plots: ['4321/17'] });
  assert.deepEqual(await F(['שם המוסד:', 'אורות לדוגמה']), { ...none, name: 'אורות לדוגמה' }, 'the value is in the line below');
  /* an empty form, whoever wrote the letter, a person, a date, a settlement code */
  assert.deepEqual(await F(['שם המוסד: ________ סמל מוסד: ______', 'כתובת המוסד: ____________', 'כתובת: רחוב הברוש 9, חיפה', 'מספר זהות 123456782', 'סמל יישוב 7000', 'סמל המוסד תאריך 1.9.2026', 'טלפון 0580000008', 'שם המוסד ומענו: ', 'כתובת המבנה: רחוב']), none);
  assert.deepEqual((await F(['ח"פ 510000002'])).owners, [{ no: '510000002', strong: false, bad: true }], 'a wrong check digit is said');
  const bad = async t => !!(await F([t])).bad;
  for (const t of ['נמצאו ליקויים בקדימות 1', 'המתקן אינו תקין', 'ליקויים אלה יתוקנו עד 1.3.2027', 'לא נמצאו ליקויים במטבח, אך נמצאו ליקויים בחצר', 'המבנה בשלבי בנייה']) assert.ok(await bad(t), t);
  for (const t of ['לא נמצאו ליקויים', 'הציוד נבדק ולא נמצאו ליקויים', 'אין במוסד מפגעים בקדימויות 0 ו-1', 'ככל ונמצאו ליקויי בטיחות', 'ככל שנמצאו ליקויי בטיחות בקדימות 0', 'טופס למבנה בו קיימים ליקויים בקדימות 0 לא יתקבל', 'אם נמצאו ליקויים יש לתקנם', 'המתקן תקין', 'אם מסמך ימצא כלא תקין הבקשה תידחה על הסף', 'מוסד שנמצאו בו ליקויים בקדימות 0 ידחה על הסף']) assert.ok(!(await bad(t)), t);
});

test('names and addresses', async () => {
  const r = await p.evaluate(() => { const { alike: a, place: b } = MosditDocRead; return [a('בית ספר אורות לדוגמה', 'אורות לדוגמה'), a('בי"ס "אורות" לדוגמה', 'אורות לדוגמה לבנות'), a('בית ספר אורות', 'בית ספר שקד'), a('בית ספר', 'בית ספר אורות'), a('', 'אורות'),
    b('רחוב הדקל 12, צפת', 'הדקל 12'), b("רח' הדקל 12 קומה 3 צפת", 'הדקל 12, צפת'), b('הדקל 12', 'הדקל 14'), b('הדקל 12, צפת', 'הברוש 12, צפת'), b('הדקל, צפת', 'הדקל 12, צפת'), b('', 'הדקל 12')]; });
  assert.deepEqual(r, [true, true, false, false, false, 'ok', 'ok', 'diff', 'diff', '', '']);
});

const read = async (name, lines) => { await p.setInputFiles('#rdf', []); await p.setInputFiles('#rdf', { name: name + '.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + lines.map(l => '"' + l.replace(/"/g, '""') + '"').join('\n')) });
  await p.waitForSelector('#rdg'); await p.waitForFunction(() => document.querySelector('#rdv li')); return (await p.innerText('#rdv')).replace(/\s+/g, ' '); };
const approve = async () => { await p.click('#rdg [type=submit]'); await p.waitForFunction(() => !document.querySelector('#rdg')); };
const cells = () => p.$$eval('#rds tbody tr', r => r.map(x => [...x.cells].map(c => c.innerText.trim())));
const LEASE = ['חוזה שכירות בלתי מוגנת', 'השוכר: עמותת אורות לדוגמה ע"ר 580000008', 'המושכר נמצא בכתובת הדקל 12, צפת, גוש 4321 חלקה 17', 'תקופת השכירות מיום 1.9.2026 ועד ליום 31.8.2027'];

test('one document, then others against it, and the summary of the institution', async () => {
  await S.show(p, 'docs'); await p.waitForSelector('#rdf', { state: 'attached' }); await p.selectOption('#di', '123456'); assert.equal(await p.locator('#rds').count(), 0);
  let t = await read('lease', LEASE); assert.equal(await p.inputValue('#rdt'), 'use');
  assert.match(t, /תואם מספר העמותה או החברה 580000008/); assert.match(t, /לבדוק כתובת המבנה במסמך: הדקל 12, צפת\. עוד אין מסמך אחר/); assert.match(t, /לא נמצא במסמך: סמל מוסד, שם המוסד/); assert.match(t, /החוזה חתום בידי שני הצדדים/);
  assert.equal(await p.locator('#rds').count(), 0, 'not in the summary before it is approved'); await approve();
  assert.deepEqual(await cells(), [['הוכחת שימוש כדין במבנה', 'לא נמצא', 'לא נמצא', 'תואם', 'לבדוק']]);

  t = await read('safety', ['אישור בטיחות ומוכנות שנתי', 'לשנת הלימודים תשפ"ז', 'שם המוסד: אורות לדוגמה סמל מוסד: 123456', 'כתובת המוסד: רחוב הדקל 14, צפת', 'תאריך ביצוע המבדק: 5.10.2025', 'נמצאו ליקויים בקדימות 1']);
  assert.match(t, /תואם סמל המוסד 123456/); assert.match(t, /תואם שם המוסד במסמך: אורות לדוגמה/); assert.match(t, /שונה כתובת המבנה במסמך: רחוב הדקל 14, צפת\. ב„הוכחת שימוש כדין במבנה”: הדקל 12, צפת/);
  assert.match(t, /שונה המבדק נערך לפני 01\/11\/2025/); assert.match(t, /לבדוק כתוב במסמך: „נמצאו ליקויים בקדימות 1/); assert.match(t, /חתימה של עורך המבדק וגם של הבעלות/); await approve();
  let c = await cells(); assert.deepEqual(c.map(x => x[4]), ['שונה', 'שונה'], 'the difference is said on both'); assert.deepEqual(c[1].slice(1, 4), ['תואם', 'תואם', 'לא נמצא']);

  t = await read('fire', ['אישור מוכנות לכיבוי אש', 'שם המוסד: בית ספר שקד סמל המוסד 222222', 'בעלות: 580000016', 'בתוקף עד 31/08/2027']);
  assert.match(t, /שונה במסמך כתוב סמל מוסד 222222, והסמל כאן הוא 123456/); assert.match(t, /שונה שם המוסד במסמך: בית ספר שקד/); assert.match(t, /שונה במסמך כתוב מספר 580000016/); assert.ok(!/תואם/.test(t));
  await p.selectOption('#rdt', 'use'); assert.ok(!(await p.innerText('#rdv')).includes('ב„הוכחת שימוש'), 'a document is not compared to the older one of its kind'); await p.click('#rdc');
  assert.equal((await cells()).length, 2, 'cancelled: not in the summary');
});

test('text of the document is text, and not a part of the page', async () => {
  const t = await read('evil', ['אישור מוכנות לכיבוי אש', 'שם המוסד: שקד <b data-evil>א</b>', 'כתובת המבנה: הדקל <b data-evil>ב</b> 9', 'נמצאו ליקויים <b data-evil>ג</b>']);
  assert.match(t, /שקד <b data-evil>א<\/b>/); assert.equal(await p.locator('[data-evil]').count(), 0); await p.click('#rdc');
});

test('nothing of the document is saved or sent, and the registry gets only the two numbers that are saved here', async () => {
  assert.ok(asked.length === 2 && asked.every(q => /^\{"(SEMEL_MOSAD|מספר עמותה)":\[(123456|580000008)\]\}$/.test(q)), asked.join('\n'));
  const row = JSON.stringify((await S.server.root.query("select data from public.items where kind='docs' and key='docs-123456' and user_id=$1", [user.id])).rows);
  assert.match(row, /2027-08-31/); assert.ok(!/הדקל|580000008|4321|ליקויים/.test(row), row);
  /* the words in everything that is kept, and the digits without the sign-in itself: its random ids may hold 4321 by chance */
  const kept = await p.evaluate(() => [localStorage, sessionStorage].flatMap(o => Object.entries({ ...o }))), near = (l, re) => (re.exec(JSON.stringify(l)) || [''])[0];
  assert.equal(near(kept, /.{0,40}(הדקל|ליקויים).{0,40}/), '', 'in the browser'); assert.equal(near(kept.filter(([k]) => !k.endsWith('-auth-token')), /.{0,40}4321.{0,40}/), '', 'in the browser');
});

test('another institution starts empty, a registry that is down is said, and a page of 320 does not slide', async () => {
  down = true; await p.selectOption('#di', '654321'); await p.waitForFunction(() => document.querySelector('#di').value === '654321' && !document.querySelector('#rds'));
  await read('lease', LEASE); await p.waitForFunction(() => /המאגר הפתוח לא ענה/.test(document.querySelector('#rdv').innerText)); let t = await p.innerText('#rdv');
  assert.match(t, /580000008, ולמוסד הזה לא רשום במערכת מספר עמותה/); await approve(); assert.equal((await cells()).length, 1);
  await p.setViewportSize({ width: 320, height: 700 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.setViewportSize({ width: 1280, height: 900 }); await p.selectOption('#di', '123456'); await p.waitForSelector('#rds'); assert.equal((await cells()).length, 2, 'still there in this visit');
  await p.reload(); await p.waitForSelector('#rdf', { state: 'attached' }); assert.equal(await p.locator('#rds').count(), 0, 'and gone after a reload');
});
