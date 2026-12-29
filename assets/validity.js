/* validity.js: when every published rate, ceiling and table in the calculators expires (M-195).
   The values themselves stay in the file that uses them (contrib.js, staffrules.js...). Here: what it is, where it is used, the official
   source, the day it was checked and the last day it holds. A value that expired is never replaced by a guess: the screens that use it say
   so until the new one is published and typed in its file. Nothing here is about the strength model. */
(function(){
"use strict";
const SOON=45,OLD=365;   // days: warn before the end, and check again a rule that has no end date
const todayIL=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'});
const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
const iso=d=>{const m=/(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(d||'');return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:''};
const show=d=>d?d.split('-').reverse().map(Number).join('.'):'—';
const YEAR='2027-08-31';   // end of school year 2026-27

/* id, name, values (text), topics (ids of the screens), src (title, address), checked, until ('' = no end date was published), next: what is known about the
   following period. open: true = not confirmed in an official source. */
function rules(){
  const C=window.MosditContrib,T=C.table(C.period(C.todayIL()))||C.LAST,S=C.SRC,n=v=>v.toLocaleString('he-IL'),at='2026-12-24';
  const r=(id,name,values,topics,src,until,next,open)=>({id,name,values,topics,src,checked:iso(src.d)||at,until:until||'',next:next||'',open:!!open});
  return [
    r('ni','ביטוח לאומי ומס בריאות',`עובד ${T.ni.reg.ni.join(' / ')}%, מעסיק ${T.ni.reg.er.join(' / ')}%, עד ${n(T.low)} ₪ ועד ${n(T.top)} ₪`,['salary','people'],S.btl,C.LAST.until,
      'נכון ל-24.12.2026: פורסמה טיוטת צו להארכת השיעור המופחת עד סוף 2027, ולא נמצא אישור של ועדת העבודה והרווחה. בלי אישור, השיעור המופחת אמור לרדת. הספים ל-2027 לא פורסמו, והביטוח הלאומי מעדכן אותם בכל ינואר.'),
    r('avg','השכר הממוצע, תקרת הפנסיה בצו ההרחבה',n(T.avg)+' ₪',['salary','people'],{...S.btl,t:'ביטוח לאומי, השכר הממוצע '+T.year},C.LAST.until,'השכר הממוצע ל-2027 לא פורסם נכון ל-24.12.2026.'),
    r('pension','פנסיה, עובדי הוראה ועובדי מדינה','עובד 6% עד 7%, מעסיק 7.5%, ופיצויים 6.224% לעובדי הוראה ו-6% לעובדי מדינה. במערכת ממולאים פיצויים 8.33%, לפי קביעת המוסד',['salary','people'],{...S.pform,d:'נבדק 24.12.2026'}),
    r('order','פנסיה, המינימום לפי צו ההרחבה','עובד 6%, מעסיק 6.5%, פיצויים 6%. במערכת ממולאים פיצויים 8.33%, לפי קביעת המוסד',['salary','people','audit'],S.order,'','נוסח הצו נקרא באתר של חברת שכר, ולא במקור ממשלתי.',true),
    r('study','קרן השתלמות','עובדי הוראה 4.2% ו-8.4%, רגילה 2.5% ו-7.5%',['salary','people','audit'],{...S.circ,d:'נבדק 25.12.2026'}),
    r('scope','היקף העסקה מרבי','ללא רפורמה 140%, עוז 131.5%, אופק 42 שעות',['timetable','staff'],{...MosditStaff.SRC.scope,d:'נבדק 24.12.2026'},YEAR,'הנוהל מתפרסם לכל שנת לימודים.'),
    r('compose','הרכב משרה, עוז לתמורה ואופק חדש','בסיס 38, 36 ו-34 בעוז, ו-36, 34 ו-32 באופק',['staff','timetable'],{t:'משרד החינוך, נספחים א׳, ב׳ ו-ג׳ להסכם 23.9.2024',u:'https://meyda.education.gov.il/files/Sherut/table-a.pdf',d:'24.12.2026'},'','משרה חלקית באופק יסודי ובעוז הישן לא הושוותה לטבלה רשמית.',true),
    r('promo','קידום בדרגת אופק','חודשים ושעות לכל דרגה',['ofek'],MosditStaff.SRC.promo),
    r('weights','משקלי פרופיל באופק','טבלת דרגה וותק',['ofek'],MosditStaff.SRC.sheet,'','לא נמצאה טבלה רשמית פתוחה. משקלי תואר ראשון תואמים לטבלאות השכר בהסכם אופק. ההסכם הוא עד 31.12.2026, ונכון ל-28.12.2026 לא נמצא הסכם חדש. הסכם חדש ישנה אותם.',true),
    r('chief','משקלי מנהל וסגן ראשון באופק','טבלת השכר בנספח א׳9, חלקי 7,886 ₪',['ofek'],MosditStaff.SRC.chief,'','החלוקה ב-7,886 היא חישוב שלנו, ותואמת עד אלפית לשלושה משקלים בדוח המשרד לתשפ״ו. מי שאין לו תואר ראשון לא אומת. ההסכם הוא עד 31.12.2026, ונכון ל-28.12.2026 לא נמצא הסכם חדש.',true),
    r('roles','גמולי תפקיד','אחוז לכל תפקיד, לפי רפורמה',['timetable'],MosditStaff.SRC.ofek),
    r('schoolrole','גמול תפקיד בית ספרי','2 עד 5 יחידות, 200 ₪ ליחידה לחודש',['timetable'],{...MosditStaff.SRC.school,d:'נבדק 25.12.2026'},YEAR,'באופק חדש המקור הוא חוזר תשפ״ז/7, לחינוך מיוחד מוכר שאינו רשמי. הסעיף על תפקיד שלישי נקטע בו באמצע.',true),
    r('rolelimit','מספר תפקידים מרבי לעובד הוראה','שני תפקידים. שלישי רק באישור',['timetable'],{...MosditStaff.SRC.limit,d:'נבדק 24.12.2026'},YEAR,'הנוהל הוא לחינוך הרשמי, ובנספח שלו על אופק חדש כתוב עד שלושה גמולים. בחוזר לבעלויות תשפ״ז/1, לחינוך מיוחד מוכר שאינו רשמי, כתוב עד שניים.',true),
    r('bagrut','גמול הכנה לבגרות','1 עד 3.5 שעות ו-2%, ובמקצועות שברשימה לפי שאלון',['timetable'],{...MosditStaff.SRC.bagrut,d:'נבדק 27.12.2026'},'','החוזר לתשפ״ה. לא נמצא חוזר חדש יותר.'),
    r('tln','תל״ן: תעריפים, תקרות והפעלה אחר הצהריים','לפי הוראת קבע 0450',['tln'],{t:'משרד החינוך, הוראת קבע 0450',u:'https://apps.education.gov.il/Mankal/horaa.aspx?siduri=560',d:'24.12.2026'},YEAR,'ההוראה חלה גם על תשפ״ז. לתשפ״ח צריך לבדוק שוב.'),
    r('feecaps','תשלומי הורים: סכומים מרביים לתלמיד','לפי שכבה, לשנת תשפ״ז',['parents'],MosditFeeCaps.SRC,YEAR,'ההודעה מתפרסמת לכל שנת לימודים. ההערות בה על הפחתה בסל התרבות ועל מועד הגבייה של השאלת ספרים לא ברורות.',true),
    r('std','תל״ן: שעות תקן לשכבה','30, 32, 33. יום חינוך ארוך 41 או 39',['tln'],{t:'משרד החינוך, תקן שעות ליסודי מוכר לא חרדי, תשפ״ז',u:'https://meyda.education.gov.il/files/MinhalPedagogy/amchi/teken-muhshar-not-charedi-yesodi-tashpaz.pdf',d:'27.12.2026'},YEAR,'שעות יום חינוך ארוך (41 ו-39) לא מופיעות במסמך ולא אומתו.',true),
    r('vat','מע״מ','18%',['vat','vacation'],{t:'רשות המסים, מע״מ מ-1.1.2025',d:'24.12.2026'},'','לא נמצא פרסום על שינוי ב-2027.'),
    r('auditdocs','ביקורת איתנות: מסמכים ומועדים','הנחיות לשנת תשפ״ח',['audit'],{t:'משרד החינוך, ביקורת פיננסית',u:'https://pob.education.gov.il/institutions/main-licensing/financial-audit/',d:'24.12.2026'},'2027-05-07','הרשימה מתחלפת כל שנה.'),
    r('licdocs','רישוי מוסדות: נהלים ומסמכים','נוהלי תשפ״ז',['docs'],{t:'משרד החינוך, נוהלי רישוי תשפ״ז',u:window.MOSDIT_LICENSING?MOSDIT_LICENSING.SRC.renew.url:'',d:'24.12.2026'},YEAR,'הנהלים מתפרסמים לכל שנת לימודים.')
  ];
}
/* expired: the last day passed. soon: it passes within SOON days. old: no end date, and a year passed since the check. */
function state(r,today){const t=today||todayIL();return r.until&&t>r.until?'expired':r.until&&days(t,r.until)<=SOON?'soon':days(r.checked,t)>OLD?'old':r.open?'open':'ok'}
const NAME={expired:'פג תוקף',soon:'פג בקרוב',old:'לבדוק שוב',open:'לא אומת במלואו',ok:'בתוקף'},RANK=['expired','soon','old','open','ok'];
const need=today=>rules().filter(r=>RANK.indexOf(state(r,today))<3);

/* what a user sees on a screen whose rule expired: what, since when, and that no new value was typed instead */
function notice(topic,today){
  const L=rules().filter(r=>r.topics.includes(topic)&&state(r,today)==='expired');
  return L.length?`<div class="stale" role="note"><b>יש במסך הזה ערכים שתוקפם הסתיים.</b><ul>${L.map(r=>`<li>${r.name}: היה בתוקף עד ${show(r.until)}. הערך החדש עוד לא עודכן במערכת, ולכן בודקים במקור לפני שמסתמכים על התוצאה.</li>`).join('')}</ul></div>`:''}

/* the board, for the administrator */
function page(m,back,today){
  const L=rules().map(r=>[state(r,today),r]).sort((a,b)=>RANK.indexOf(a[0])-RANK.indexOf(b[0])||(a[1].until||'9').localeCompare(b[1].until||'9')),c=k=>L.filter(x=>x[0]===k).length;
  const cls={expired:'st-blocked',soon:'st-pending',old:'st-pending',open:'',ok:'on'},topic=id=>window.MosditApp&&MosditApp.topicName(id)||id;
  m.innerHTML=`<h1>תוקף שיעורים וכללים</h1><p class="lead">כל שיעור, תקרה וטבלה שהמחשבונים משתמשים בהם: מאיפה הם, מתי נבדקו ועד מתי הם תקפים.</p>
  <div class="seg"><button id="vback" class="btn g" type="button">חזרה לניהול משתמשים</button></div>
  <p class="note" role="status">${c('expired')?`${c('expired')} פגו, `:''}${c('soon')} יפוגו ב-${SOON} הימים הקרובים, ${c('open')} לא אומתו במלואם. ערך שפג לא מתחלף לבד: עד שמעדכנים אותו, המסכים שמשתמשים בו אומרים זאת.</p>
  <div class="scroll"><table><thead><tr><th>מצב</th><th>כלל</th><th>הערך במערכת</th><th>בתוקף עד</th><th>נבדק</th><th>מקור</th><th>איפה בשימוש</th></tr></thead><tbody>${L.map(([k,r])=>`<tr><td><span class="pill ${cls[k]}">${NAME[k]}</span></td><td>${r.name}</td><td>${r.values}${r.next?`<br><small>${r.next}</small>`:''}</td><td>${r.until?show(r.until):'לא פורסם מועד סיום'}</td><td>${show(r.checked)}</td><td>${r.src.u?`<a href="${encodeURI(decodeURI(r.src.u))}" target="_blank" rel="noopener noreferrer">${r.src.t}</a>`:r.src.t}</td><td>${r.topics.map(topic).join(', ')}</td></tr>`).join('')}</tbody></table></div>`;
  m.querySelector('#vback').onclick=back;
}
window.MosditValidity=Object.freeze({rules,state,need,notice,page});
})();
