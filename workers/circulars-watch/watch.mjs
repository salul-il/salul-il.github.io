/* Finds what is new in the Director General circulars (M-175) and writes a proposal for a person to read. It never changes a rule,
   a rate or the database. Not scheduled anywhere: README.md says what has to happen first.
   Four signs: a circular that was not seen, a correction on the notice board of the home page, a published item our calculators
   rely on that ended or was replaced, and one whose text changed without a new number.
   A second list is read too: the circulars and procedures for the owners of schools ("חוזר לבעלויות"), which are not in the
   Director General's site at all.
   A page that does not look as expected is an error, never "nothing new". */
import { createHash } from 'node:crypto';

export const BASE = 'https://apps.education.gov.il/Mankal/';
const PAGE = { horaa: 'Horaa.aspx', hodaa: 'Hodaa.aspx', chozer: 'Chozer.aspx' };
export const address = (kind, id) => `${BASE}${PAGE[kind]}?siduri=${id}`;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '–' };
const char = n => n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
export const text = h => h.replace(/<(script|style|select)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ')
  .replace(/&#x([0-9a-f]+);/gi, (m, x) => char(parseInt(x, 16))).replace(/&#(\d+);/g, (m, x) => char(+x)).replace(/&([a-z]+);/gi, (m, x) => ENT[x.toLowerCase()] ?? ' ')
  .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/''/g, '"').replace(/[\x00-\x1f\s]+/g, ' ').trim();
const after = (h, mark) => { const i = h.indexOf(mark); return i < 0 ? '' : h.slice(i) };
const between = (h, a, b) => { const s = after(h, a), j = b ? s.indexOf(b, a.length) : -1; return j < 0 ? s : s.slice(0, j) };
const inside = (h, mark, tag) => { const m = new RegExp(`${mark}[^>]*>([\\s\\S]*?)</${tag}>`).exec(h); return m ? text(m[1]) : '' };
const links = h => [...h.matchAll(/\b(horaa|hodaa)\.aspx\?siduri=(\d+)/gi)].map(m => ({ kind: m[1].toLowerCase(), id: +m[2] }));
const number = s => (/\d+/.exec(s || '') || [''])[0].replace(/^0+/, '');

/* the home page: every circular there is, and the notice board where corrections inside a published item are announced */
export function home(h) {
  const list = between(h, 'id="drpdMezaheChozer"', '</select>');
  const circulars = [...list.matchAll(/<option value="(\d+)"[^>]*>([\s\S]*?)<\/option>/g)].map(m => ({ id: +m[1], name: text(m[2]) }));
  if (!circulars.length || !h.includes('class="LuachModaot"')) throw new Error('רשימת החוזרים או לוח המודעות לא נמצאו בדף הבית');
  const board = after(h, 'class="LuachModaot"');
  const notices = board.split(/<div id=(?=['"]\d+['"] title=)/).slice(1).map(p => {
    const b = p.split('</li>')[0];
    return { id: +/\d+/.exec(b)[0], title: text((/title=(?:'([^']*)'|"([^"]*)")/.exec(b) || []).slice(1).find(Boolean) || ''),
      date: (/\d{1,2}\.\d{1,2}\.\d{4}/.exec(text(b)) || [''])[0], body: inside(b, 'divTochen"', 'div'), links: links(b) };
  });
  if (!notices.length && /<li\b/.test(board.split('</ul>')[0])) throw new Error('לוח המודעות בדף הבית לא נקרא');
  return { circulars, notices };
}

/* one circular: its items, each with a topic and a summary */
export function circular(h) {
  const name = inside(h, 'id="ctl00_Main_KoteretChozer"', 'span'), items = [];
  let topic = '';
  for (const m of between(h, 'id="ctl00_Main_Horaot"', 'class="clearFooter"').matchAll(
    /<strong class="TatNoseBeChozer">([\s\S]*?)<\/strong>|<a class="HoraaBeChozer" href="([^"]*)">([\s\S]*?)<\/a>([\s\S]*?)<\/?br|class="divTakzir">([\s\S]*?)<\/div>/g)) {
    if (m[1] != null) topic = text(m[1]);
    else if (m[2] != null) { const l = links(m[2])[0]; if (!l) throw new Error('בחוזר יש פריט בלי קישור מוכר'); items.push({ ...l, title: text(m[3]), label: text(m[4]).replace(/^[-\s]+/, ''), topic, summary: '' }) }
    else if (items.length) items[items.length - 1].summary = text(m[5]);
  }
  if (!name || !items.length) throw new Error('הכותרת או הפריטים של החוזר לא נמצאו');
  if (items.length !== (h.match(/class="HoraaBeChozer"/g) || []).length) throw new Error('לא כל הפריטים בחוזר נקראו');
  return { name, items };
}

/* one item. mark: a fingerprint of the words of the page, to see a change that was not announced */
export function item(h) {
  const head = between(h, 'class="divKoteret"', 'id="divicons"');
  if (!head || !h.includes('id="footer"')) throw new Error('הדף לא הגיע במלואו');
  const dates = inside(head, 'id="ctl00_Main_KoteretUC_lblTaarich"', 'span'), label = inside(head, 'id="ctl00_Main_KoteretUC_Siduri"', 'h2');
  const to = (/תקף ההוראה עד לתאריך:\s*([\d.]+)/.exec(dates) || [])[1] || '', now = links(between(head, 'KoteretUC_LoBetokef"', '</div>'))[0] || null;
  const old = between(h, '<div id="divHoraotKodmot"', '</ul>');
  const title = inside(head, 'id="ctl00_Main_KoteretUC_Koteret"', 'h1');
  if (!title || !label) throw new Error('הכותרת של הפריט לא נמצאה');
  return {
    title, label, number: number(label),
    published: (/תאריך פרסום[^:]*:\s*([^|]*)/.exec(dates) || ['', ''])[1].trim(), from: (/תקפה מתאריך:\s*([\d.]+)/.exec(dates) || [])[1] || '', to,
    ended: h.includes('id="ctl00_Main_notValidImg"') || !!now || /אינה בתוקף/.test(text(head)), now,
    changes: inside(h, 'id="divShinuyim"', 'div'),
    replaces: old.split('<li').slice(1).map(l => ({ ...(links(l)[0] || {}), title: inside(l, '<a ', 'a'), number: (/מספר\s*:\s*([\d.\-]+)/.exec(text(l)) || ['', ''])[1] })),
    mark: createHash('sha256').update(text(between(h, 'id="KoteretUc"', 'id="footer"'))).digest('hex').slice(0, 24)
  };
}

/* The circulars for the owners of schools: one page with a link to a file for each, under a title of the year and a title of the kind.
   Only titles and links are read, so a change of the page's look does no harm. A file is known by its address, in small letters,
   because the page writes the same folder in both ways. The same file under two years is one file. */
export const OWNERS = 'https://terms-service.education.gov.il/repeating-procedures-for-costs/';
export function owners(h) {
  const out = new Map(); let year = '', kind = '';
  for (const m of h.replace(/<!--[\s\S]*?-->/g, ' ').matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>|<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi)) {
    if (m[1]) { const t = text(m[2]), y = /^(?:שנת הלימודים )?(תש[א-ת"׳״']{1,4})$/.exec(t); if (y) { year = y[1]; kind = '' } else if (/^(חוזרים|נהלים)$/.test(t)) kind = t; continue }
    let u; try { u = new URL(text(m[3] ?? m[4]).replace(/^ttps:/, 'https:'), OWNERS) } catch { continue }
    if (!year || !/^https?:$/.test(u.protocol) || !/(^|\.)education\.gov\.il$/.test(u.hostname) || !/\.(pdf|docx?|xlsx?)$/i.test(u.pathname)) continue;
    const key = (u.hostname + u.pathname).toLowerCase(), was = out.get(key), title = text(m[5]);
    if (!was) out.set(key, { key, url: 'https://' + u.hostname + u.pathname, title, year, kind }); else if (!was.title) was.title = title;
  }
  const list = [...out.values()];
  if (new Set(list.map(x => x.year)).size < 2 || !list.some(x => x.kind === 'חוזרים')) throw new Error('הרשימה לא נמצאה בדף');
  return list;
}
/* known: {address: a short mark of its title}. The first time everything is recorded, and only the newest year is shown. */
const sign = s => createHash('sha256').update(s).digest('hex').slice(0, 8);
export function ownersNews(list, known) {
  const had = Object.keys(known || {}), now = new Set(list.map(x => x.key)), gone = had.filter(k => !now.has(k)).length;
  if (gone > had.length / 10) throw new Error(`${gone} מתוך ${had.length} הקבצים שכבר ראינו חסרים ברשימה. לבדוק שהדף נקרא במלואו.`);
  const items = had.length ? list.filter(x => known[x.key] !== sign(x.title)).map(x => ({ ...x, state: known[x.key] ? 'renamed' : 'new' })) : list.filter(x => x.year === list[0].year).map(x => ({ ...x, state: 'first' }));
  return { items: items.map(x => ({ ...x, hints: hints(x.title) })), next: Object.fromEntries(list.map(x => [x.key, sign(x.title)]).sort((a, b) => a[0] < b[0] ? -1 : 1)) };
}

/* which of our files rely on which item. files: {name: content}. The links in the code are the list, so there is no second list to keep. */
export function used(files) {
  const out = {};
  for (const [name, s] of Object.entries(files)) for (const l of links(s)) { const k = l.kind + '/' + l.id; (out[k] ||= new Set()).add(name) }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort()]));
}

/* a hint where to look, by words in the title, the topic and the summary. Only a hint: "nothing found" does not mean nothing changed. */
export const HINTS = [
  [/תל"?ן|תוכנית לימודים נוספת|תכניות תוספתיות|קרב/, 'תל"ן', ['assets/tln.js']],
  [/תשלומי ה?הורים|תשלומי הורים|מלגות|השאלת ספרי/, 'תשלומי הורים', ['assets/feecaps.js']],
  [/שכר לימוד|תקצוב|תקציב|שעות תקן/, 'תקציב ושכר לימוד', ['assets/validity.js']],
  [/עובדי הוראה|עובד הוראה|מורים|גננות|פרישה|גמול|היקף משרה|אופק חדש|עוז לתמורה/, 'כוח אדם', ['assets/staffrules.js']],
  [/קרן ה?השתלמות|קרנות ה?השתלמות|קופות? גמל|הפרשות/, 'הפרשות', ['assets/contrib.js']],
  [/רישיון ל?מוסד|רישוי|חוק פיקוח/, 'רישוי', ['assets/licensing-docs.js']],
  [/חופשות|לוח ה?מועדים|לוח ה?זמנים|עדכון מועדים/, 'מועדים', ['assets/info.js']],
  [/אבטחת מידע|פרטיות|מאגרי מידע/, 'פרטיות', ['privacy.html']],
];
const hints = s => HINTS.filter(([re]) => re.test(s.replace(/[״”“]/g, '"')));

/* get(address) gives a page. known: what was already seen (known.json). Returns what was found and the next known. */
export async function check({ get, known, files, today }) {
  const h = home(await get(BASE + 'Default.aspx')), seen = new Set(known.circulars), told = new Set(known.notices), uses = used(files), errors = [];
  if (known.circulars.some(id => !h.circulars.some(c => c.id === id))) errors.push('חוזר שכבר ראינו חסר ברשימה באתר. לבדוק שהרשימה נקראה במלואה.');
  const next = { circulars: [...known.circulars], notices: [...told, ...h.notices.map(n => n.id).filter(id => !told.has(id))].sort((a, b) => a - b), sources: { ...known.sources }, checked: today };
  const out = { circulars: [], notices: h.notices.filter(n => !told.has(n.id)).map(n => ({ ...n, files: [...new Set(n.links.flatMap(l => uses[l.kind + '/' + l.id] || []))] })), sources: [], errors };

  for (const c of h.circulars.filter(c => !seen.has(c.id)).sort((a, b) => a.id - b.id)) {
    let whole = true, page;
    try { page = circular(await get(address('chozer', c.id))) } catch (e) { errors.push(`חוזר ${c.name}: ${e.message}`); out.circulars.push({ ...c, items: [] }); continue }
    for (const i of page.items) {
      try { i.page = item(await get(address(i.kind, i.id))) } catch (e) { whole = false; errors.push(`${i.label}, ${i.title}: ${e.message}`) }
      i.files = [...new Set((i.page?.replaces || []).flatMap(r => r.id && uses[r.kind + '/' + r.id] || []))];
      i.hints = hints([i.title, i.topic, i.summary, i.page?.changes || ''].join(' '));
    }
    out.circulars.push({ ...c, name: page.name, items: page.items });
    if (whole) next.circulars.push(c.id);   // an item that was not read is offered again next time
  }

  for (const [k, where] of Object.entries(uses)) {
    const [kind, id] = k.split('/'), was = known.sources[k];
    let p; try { p = item(await get(address(kind, id))) } catch (e) { errors.push(`מקור שהמערכת נשענת עליו, ${kind} ${id}: ${e.message}`); continue }
    const state = p.ended && !was?.ended ? 'ended' : was && was.mark !== p.mark ? 'changed' : was ? '' : 'first';
    if (state) out.sources.push({ kind, id: +id, state, files: where, page: p });
    next.sources[k] = { mark: p.mark, ended: p.ended };
  }
  for (const k of Object.keys(next.sources)) if (!uses[k]) delete next.sources[k];
  next.circulars.sort((a, b) => a - b);
  let more = { items: [], next: known.owners };   // not read: what was known stays, and it is offered next time
  try { more = ownersNews(owners(await get(OWNERS)), known.owners) } catch (e) { errors.push('חוזרים ונהלים לבעלויות: ' + e.message) }
  if (more.next) next.owners = more.next;
  return { ...out, owners: more.items, next };
}

/* the proposal, in Hebrew. The words come from the ministry's pages, so they are written as plain text and every link is built here. */
const plain = s => String(s || '').replace(/[\\`*_[\]<>|#]/g, m => '\\' + m);
const short = s => s.length > 400 ? s.slice(0, 400).replace(/\s\S*$/, '') + '…' : s;
const link = (s, kind, id) => `[${plain(s)}](${address(kind, id)})`;
export function proposal(r, today) {
  const L = [`# חוזרי מנכ"ל: מה חדש, ${today.split('-').reverse().map(Number).join('.')}`, '', 'הצעה לבדיקה בלבד. שום כלל, תעריף או מועד לא שונה.', ''];
  const add = (t, rows) => rows.length && L.push('## ' + t, '', ...rows, '');
  if (r.errors.length) add('לא נקרא במלואו, ולכן הרשימה חלקית', r.errors.map(e => '- ' + plain(e)));
  add('מקור שהמערכת נשענת עליו', r.sources.map(s => `- ${link(s.page.label + ', ' + s.page.title, s.kind, s.id)}: ${s.state === 'ended' ? `**כבר לא בתוקף${s.page.to ? ` (עד ${plain(s.page.to)})` : ''}.**${s.page.now ? ` במקומה: ${link('ההוראה שבתוקף', s.page.now.kind, s.page.now.id)}.` : ''}` : s.state === 'changed' ? '**הנוסח השתנה מאז הבדיקה הקודמת**, בלי מספר חדש.' : 'נבדק לראשונה, ואין עדיין עם מה להשוות.'} לבדוק: ${s.files.join(', ')}.`));
  add('תיקונים שפורסמו בלוח המודעות', r.notices.flatMap(n => [`- **${plain(n.title)}** (${plain(n.date)}): ${plain(short(n.body))}`, ...n.links.map(l => `  - ${link('לקריאה', l.kind, l.id)}`), ...(n.files.length ? [`  - **המערכת נשענת על ההוראה הזו.** לבדוק: ${n.files.join(', ')}.`] : [])]));
  for (const c of r.circulars) add(plain(c.name), !c.items.length ? [`- ${link('לא נקרא. לפתיחה', 'chozer', c.id)}`] : c.items.flatMap(i => [
    `- ${link(i.title, i.kind, i.id)} (${plain(i.page?.label || i.label)})`,
    ...(i.summary ? ['  - תמצית: ' + plain(short(i.summary))] : []),
    ...(i.page?.changes ? ['  - מה השתנה: ' + plain(short(i.page.changes))] : []),
    ...(i.page?.from ? ['  - בתוקף מ-' + plain(i.page.from) + (i.page.to ? ' עד ' + plain(i.page.to) : '')] : []),
    ...(i.page?.replaces.length ? ['  - מבטלת: ' + i.page.replaces.map(x => plain(x.title) + (x.number ? ` (${x.number})` : '')).join('; ')] : []),
    ...(i.files.length ? [`  - **מבטלת הוראה שהמערכת נשענת עליה.** לבדוק: ${i.files.join(', ')}.`] : []),
    i.hints.length ? `  - אולי נוגע ל: ${i.hints.map(x => `${x[1]} (${x[2].join(', ')})`).join('; ')}. לפי מילים בלבד.` : '  - לא נמצאה מילה שקשורה למחשבון. זה לא אומר שאין השפעה.'
  ]));
  add('חוזרים ונהלים לבעלויות', r.owners.length ? [`הרשימה המלאה: ${OWNERS}`, ...(r.owners[0].state === 'first' ? ['', `קריאה ראשונה של הרשימה: כל הקבצים נרשמו, ומוצגים רק אלה של ${plain(r.owners[0].year)}. מכאן והלאה יוצג רק מה שנוסף או שונה.`] : []), '',
    ...r.owners.flatMap(x => [`- [${plain(short(x.title) || 'קובץ בלי שם')}](${x.url.replace(/\(/g, '%28').replace(/\)/g, '%29')}) (${plain([x.kind, x.year].filter(Boolean).join(', '))})${x.state === 'renamed' ? ': **השם ברשימה השתנה**, אולי גם הקובץ.' : ''}`,
      ...(x.hints.length ? [`  - אולי נוגע ל: ${x.hints.map(y => `${y[1]} (${y[2].join(', ')})`).join('; ')}. לפי מילים בשם בלבד.`] : [])])] : []);
  if (!r.errors.length && !r.circulars.length && !r.notices.length && !r.sources.length && !r.owners.length) L.push('לא נמצא חוזר חדש, תיקון, או שינוי במקור שהמערכת נשענת עליו.', '');
  return L.join('\n');
}
