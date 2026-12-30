/* node test/test.mjs. Invented circulars in the structure of the ministry's pages. No request to any site. */
import fs from 'node:fs';
import { home, circular, item, used, check, proposal, address, text, owners, ownersNews, HINTS, BASE, OWNERS } from '../watch.mjs';
let n = 0, bad = 0; const ok = (name, c, x) => { n++; if (!c) { bad++; console.log('FAIL', name, x === undefined ? '' : JSON.stringify(x)) } };
const fails = async f => { try { await f(); return '' } catch (e) { return e.message } };

const homePage = (ids, notes = []) => `<select id="drpdMezaheChozer"><option value=" "> </option>${ids.map(i => `<option value="${i}">תשפ&#39;&#39;ז/${i}</option>`).join('')}</select>
 <div class="LuachModaot"><ul>${notes.map(([id, title, to]) => `<li><h3>${title}</h3><div id='${id}' title='${title}'><strong>תאריך פרסום: </strong><span>01.02.2027</span><div id="x_divTochen"><p>תוקן סעיף 3<br /><a href="https://apps.education.gov.il/Mankal/Horaa.aspx?siduri=${to}">קישור</a></p></div></div></li>`).join('')}</ul></div>`;
const chozer = (no, items) => `<span id="ctl00_Main_KoteretChozer">חוזר מנכ''ל תשפ''ז/${no}</span><div id="ctl00_Main_Horaot">${items.map(i => `<strong class="TatNoseBeChozer">${i.topic}</strong>
 <a class="HoraaBeChozer" href="${i.kind}.aspx?siduri=${i.id}">${i.title}</a>&nbsp;-&nbsp;הוראת קבע&nbsp;0${i.id}</br><div id="a" class="divTakzir">${i.summary}</div>`).join('')}</div><div class="clearFooter"></div>`;
const page = ({ no = 900, title = 'הוראה לדוגמה', to = '', now = 0, body = 'נוסח', old = '', state = 'x'.repeat(50) }) => `<input id="__VIEWSTATE" value="${state}" /><div id="KoteretUc"><div class="divKoteret"><h1 id="ctl00_Main_KoteretUC_Koteret">${title}</h1>
 <h2 id="ctl00_Main_KoteretUC_Siduri"> הוראת קבע מס' 0${no} - החלפה</h2><span id="ctl00_Main_KoteretUC_lblTaarich"><strong>תאריך פרסום: </strong>1 בפברואר 2027 | <strong> הוראה תקפה מתאריך:</strong> 1.2.2027${to ? ` | <strong>תקף ההוראה עד לתאריך:</strong> ${to}` : ''}</span></div>
 <div id="ctl00_Main_KoteretUC_LoBetokef" class="LoBetokef">${now ? `<a href="horaa.aspx?siduri=${now}">מעבר</a>` : ''}</div><div id="divicons"></div></div>${to ? '<img id="ctl00_Main_notValidImg" />' : ''}
 <div id="divShinuyim">עודכנו התעריפים</div><div id="divHoraotKodmot" class="x"><ul>${old}</ul></div>${body}<div id="footer"></div>`;

/* years: [[year, [[kind, [[title, address]...]]...]]...] */
const F = 'https://meyda.education.gov.il/files/';
const ownersPage = years => `<nav><a href="/">ראשי</a><a href="${F}menu.pdf">מפה</a></nav><h1>חוזרים ונהלים לבעלויות</h1>${years.map(([y, k]) => `<h2 class="acc"><span>${y}</span></h2>${k.map(([n, l]) => `<h3>${n}</h3><ul>${l.map(([t, u]) => `<li><a target="_blank" href="${u}"><span>${t}</span></a></li>`).join('')}</ul>`).join('')}`).join('')}<a href="https://x.example/a.pdf">זר</a><a href="javascript:void(0)">שיתוף</a>`;
const Y7 = ['תשפ&quot;ז', [['חוזרים', [['חוזר לבעלויות תשפ&quot;ז/2: קרן השתלמות', F + 'Sherut/b.pdf'], ['חוזר לבעלויות תשפ&quot;ז/1', F + 'Sherut/a.pdf']]], ['נהלים', [['נוהל אישורי העסקה', F + 'CoachAdam/n.pdf']]]]], Y6 = ['תשפ״ו', [['חוזרים', [['חוזר לבעלויות תשפ״ו/1', F + 'sherut/a.pdf'], ['חוזר לבעלויות תשפ״ו/2', 'ttps://meyda.education.gov.il/files/Sherut/c.pdf']]]]];

// reading one page
let h = home(homePage([12, 11], [[5, 'תיקון', 700]]));
ok('circulars and notices', h.circulars[0].id === 12 && h.circulars[0].name === 'תשפ"ז/12' && h.notices[0].id === 5 && h.notices[0].title === 'תיקון' && h.notices[0].date === '01.02.2027' && h.notices[0].links[0].id === 700, h);
ok('an empty notice board is fine', home(homePage([1])).notices.length === 0);
ok('a home page that changed is an error', /לא נמצאו/.test(await fails(() => home('<html>חדש</html>'))) && /לא נקרא/.test(await fails(() => home(homePage([1]).replace('<ul>', '<ul><li>הודעה במבנה אחר</li>')))));
const I = [{ kind: 'Horaa', id: 800, title: 'תל&quot;ן בבתי ספר', topic: 'תשלומי הורים', summary: 'תקרות' }, { kind: 'Hodaa', id: 40, title: 'פרס', topic: 'תחרויות', summary: 'הגשה' }];
let c = circular(chozer(12, I));
ok('items, topics and summaries', c.name === 'חוזר מנכ"ל תשפ"ז/12' && c.items.length === 2 && c.items[0].title === 'תל"ן בבתי ספר' && c.items[1].topic === 'תחרויות' && c.items[1].summary === 'הגשה' && c.items[1].kind === 'hodaa', c);
ok('an item that was not read is an error', /לא כל הפריטים|קישור מוכר/.test(await fails(() => circular(chozer(12, I).replace('href="Hodaa.aspx?siduri=40"', "href='#'")))));
ok('no items is an error', !!await fails(() => circular(chozer(12, []))));
const old = '<li><a href="horaa.aspx?siduri=700"><i> הוראה קודמת</i></a><strong>מספר : </strong><i>420</i></li><li><a href="https://x.example/k.pdf"><i>ישנה</i></a><strong>מספר : </strong><i>3.7-71</i></li>';
let p = item(page({ old }));
ok('number, dates, what it replaces', p.number === '900' && p.from === '1.2.2027' && !p.ended && p.replaces[0].id === 700 && p.replaces[0].title === 'הוראה קודמת' && !p.replaces[1].id && p.replaces[1].number === '3.7-71' && p.changes === 'עודכנו התעריפים', p);
p = item(page({ to: '1.3.2027', now: 901 })); ok('an item that ended', p.ended && p.to === '1.3.2027' && p.now.id === 901, p);
ok('the hidden state of the page does not change the mark, the words do', item(page({})).mark === item(page({ state: 'y' })).mark && item(page({})).mark !== item(page({ body: 'נוסח אחר' })).mark);
ok('a page that was cut is an error', /במלואו/.test(await fails(() => item(page({}).split('<div id="footer"')[0]))));
ok('characters', text('א&#1488;&#x5d1;&nbsp;&amp;lt;<script>x</script>\u202eג&#99999999;') === 'אאב &lt; ג', text('א&#1488;&#x5d1;&nbsp;&amp;lt;<script>x</script>\u202eג&#99999999;'));

let o = owners(ownersPage([Y7, Y6]));
ok('the list for owners: year, kind, title, a broken address, and one file under two years once', o.length === 4 && o[0].year === 'תשפ"ז' && o[0].kind === 'חוזרים' && o[2].kind === 'נהלים' && o[1].title === 'חוזר לבעלויות תשפ"ז/1' && o[3].year === 'תשפ״ו' && o[3].url === F + 'Sherut/c.pdf', o);
ok('a list for owners that changed, or was cut, is an error', /לא נמצאה/.test(await fails(() => owners('<html>חדש</html>'))) && /לא נמצאה/.test(await fails(() => owners(ownersPage([Y7])))));
ok('files that disappeared from the list are an error', /חסרים/.test(await fails(() => ownersNews(o.slice(0, 2), ownersNews(o).next))));

// the whole check
const files = { 'assets/a.js': `u:'${address('horaa', 700)}'`, 'assets/b.js': 'https://apps.education.gov.il/mankal/horaa.aspx?siduri=700 https://apps.education.gov.il/Mankal/Hodaa.aspx?siduri=30' };
ok('files that rely on an item, in both spellings', used(files)['horaa/700'].join() === 'assets/a.js,assets/b.js' && used(files)['hodaa/30'].join() === 'assets/b.js');
const run = async (pages, known) => { const asked = []; const r = await check({ get: async u => { asked.push(u); if (!(u in pages)) throw new Error('no page'); return pages[u] }, known, files, today: '2027-02-02' }); return { ...r, asked, md: proposal(r, '2027-02-02') } };
const quiet = { [BASE + 'Default.aspx']: homePage([11, 10], [[5, 'תיקון', 1]]), [address('horaa', 700)]: page({ no: 700 }), [address('hodaa', 30)]: page({ no: 30 }), [OWNERS]: ownersPage([Y7, Y6]) };
let r = await run(quiet, { circulars: [10, 11], notices: [5], sources: {} });
ok('first time: the sources are only recorded', r.sources.length === 2 && r.sources.every(s => s.state === 'first'), r.sources);
ok('first time: the list for owners is recorded, and only the newest year is shown', r.owners.length === 3 && Object.keys(r.next.owners).length === 4 && /קריאה ראשונה/.test(r.md) && !r.md.includes('תשפ״ו/2'), r.md);
const known = r.next; r = await run(quiet, known);
ok('nothing new', /לא נמצא חוזר חדש/.test(r.md) && !r.errors.length && r.asked.length === 4 && JSON.stringify(r.next) === JSON.stringify(known), r.md);
r = await run({ ...quiet, [address('horaa', 700)]: page({ no: 700, body: 'תעריף אחר' }) }, known);
ok('changed without a new number', r.sources.length === 1 && r.sources[0].state === 'changed' && /הנוסח השתנה/.test(r.md) && /assets\/a\.js, assets\/b\.js/.test(r.md), r.md);
r = await run({ ...quiet, [address('horaa', 700)]: page({ no: 700, to: '1.2.2027', now: 800 }) }, known);
ok('a source that ended, once', r.sources[0].state === 'ended' && /כבר לא בתוקף \(עד 1\.2\.2027\)/.test(r.md) && r.md.includes(address('horaa', 800)) && (await run({ ...quiet, [address('horaa', 700)]: page({ no: 700, to: '1.2.2027', now: 800 }) }, r.next)).sources.length === 0, r.md);
const fresh = { ...quiet, [BASE + 'Default.aspx']: homePage([12, 11, 10], [[6, 'תיקון חשוב', 700], [5, 'תיקון', 1]]), [address('chozer', 12)]: chozer(12, I), [address('horaa', 800)]: page({ no: 800, old }), [address('hodaa', 40)]: page({ no: 40 }) };
r = await run(fresh, known);
ok('a new circular that replaces a source', r.circulars.length === 1 && r.circulars[0].items[0].files.join() === 'assets/a.js,assets/b.js' && /מבטלת הוראה שהמערכת נשענת עליה/.test(r.md) && r.next.circulars.join() === '10,11,12', r.md);
ok('a correction of a source', r.notices.length === 1 && r.notices[0].id === 6 && /\*\*המערכת נשענת על ההוראה הזו/.test(r.md) && r.next.notices.join() === '5,6');
ok('hints', r.circulars[0].items[0].hints.length === 2 && r.circulars[0].items[1].hints.length === 0 && /זה לא אומר שאין השפעה/.test(r.md));
r = await run({ ...quiet, [OWNERS]: ownersPage([[Y7[0], [['חוזרים', [['חוזר לבעלויות תשפ&quot;ז/3 [לחץ](https://x.example) &lt;img&gt;', F + 'Sherut/d(1).pdf'], ['חוזר לבעלויות תשפ&quot;ז/2 מעודכן: קרן השתלמות', F + 'sherut/b.pdf'], Y7[1][0][1][1]]], Y7[1][1]]], Y6]) }, known);
ok('a new file for owners, and one whose title changed', r.owners.map(x => x.state).join() === 'new,renamed' && r.md.includes(F + 'Sherut/d%281%29.pdf') && /השם ברשימה השתנה/.test(r.md) && /הפרשות \(assets\/contrib\.js\)/.test(r.md) && !/[^\\]\]\(https:\/\/x\.example/.test(r.md) && !/[^\\]<img/.test(r.md) && !r.errors.length, r.md);
r = await run({ ...quiet, [OWNERS]: '<html>תקלה</html>' }, known);
ok('a list for owners that was not read: said, and what was known stays', r.errors.length === 1 && !/לא נמצא חוזר חדש/.test(r.md) && JSON.stringify(r.next.owners) === JSON.stringify(known.owners), r.md);
const { [address('hodaa', 40)]: gone, ...part } = fresh; r = await run(part, known);
ok('an item that did not open: said, and offered again', r.errors.length === 1 && /הרשימה חלקית/.test(r.md) && !r.next.circulars.includes(12) && r.circulars[0].items.length === 2, r.md);
const { [address('chozer', 12)]: g2, ...none } = fresh; r = await run(none, known);
ok('a circular that did not open', r.errors.length === 1 && !r.next.circulars.includes(12) && r.md.includes(address('chozer', 12)), r.md);
const { [address('horaa', 700)]: g3, ...blind } = quiet; r = await run(blind, known);
ok('a source that did not open keeps its last mark, and is not "nothing new"', r.errors.length === 1 && !/לא נמצא חוזר חדש/.test(r.md) && r.next.sources['horaa/700'].mark === known.sources['horaa/700'].mark);
r = await run({ ...quiet, [BASE + 'Default.aspx']: homePage([11], [[5, 'תיקון', 1]]) }, known); ok('a list that became shorter', r.errors.length === 1);
r = await run({ ...fresh, [address('chozer', 12)]: chozer(12, [{ ...I[0], title: '[לחץ](https://x.example) &lt;img src=x&gt; **דחוף**' }]) }, known);
ok('words of the page cannot add a link or a tag', !/[^\\]\]\(https:\/\/x\.example/.test(r.md) && !/[^\\]<img/.test(r.md) && !/[^\\*]\*\*דחוף/.test(r.md), r.md);
ok('the files in the hints exist', HINTS.flatMap(x => x[2]).every(f => fs.existsSync(new URL('../../../' + f, import.meta.url))), HINTS.map(x => x[2]));
const saved = JSON.parse(fs.readFileSync(new URL('../known.json', import.meta.url), 'utf8')), js = {};
for (const f of fs.readdirSync(new URL('../../../assets/', import.meta.url))) if (f.endsWith('.js')) js[f] = fs.readFileSync(new URL('../../../assets/' + f, import.meta.url), 'utf8');
ok('known.json covers every item the calculators rely on', JSON.stringify(Object.keys(used(js)).sort()) === JSON.stringify(Object.keys(saved.sources).sort()), [Object.keys(used(js)), saved.sources]);
console.log(`${n - bad} of ${n} passed`); process.exit(bad ? 1 : 0);
