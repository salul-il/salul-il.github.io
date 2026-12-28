/* licensing-docs.js: which documents each kind of institution keeps, with the official source of each one.
   Public rules only, no data of any institution. When a new procedure is published, change it here.
   Read with the appendices on the "checked" date (the financial guidelines they link to were not). ends = the calendar year in which the procedure's school year ends:
   an application for a later year shows a note to look for the newer procedure.
   Fields of a document:
     must    counted in the readiness meter even before the user marks it
     exp     needs a "valid until" date
     annual  prepared again for every school year (the date offered is the coming 31 August)
     rule    what the source says about it, in short
     eye     what makes the document rejected and only a person can see in it
     since   the first day (MM-DD) of a safety audit that counts for a school year
     sec     section in the source; without src the document did not come from an official procedure */
(function(){
"use strict";
const BASE='https://meyda.education.gov.il/files/MinhalRishuyBakaraAchifa/rishoy/';
const SRC={
  renew:{name:'נוהל חידוש רישיון בית ספר מוכר שאינו רשמי, תשפ״ז',url:BASE+'hidushsc26-27.pdf',checked:'24.12.2026',ends:2027},
  open:{name:'נוהל רישוי והכרה למוסד מוכר שאינו רשמי (מוסד חדש), תשפ״ז',url:BASE+'newsch26-27.pdf',checked:'24.12.2026',ends:2027},
  gan:{name:'נוהל חידוש רישיון לגן ילדים מוכר שאינו רשמי, תשפ״ז',url:BASE+'hidushkidgarden26-27.pdf',checked:'24.12.2026',ends:2027}
};
const SAFETY='נחתם בידי עורך מבדק הבטיחות והבעלות. המבדק נערך החל מנובמבר שלפני שנת הלימודים (לתשפ״ז: מ-1.11.2025), והחתימה עד שישה חודשים מהבדיקה הראשונה. ליקוי בקדימות 0 או 1, או מבנה בשיפוצים, פוסלים את הטופס.';
const LEASE='נסח טאבו על שם המבקש, הקצאה מהרשות, או חוזה שכירות לכל שנת הלימודים, עד 31.8, עם נסח טאבו של המשכיר. אישור שהוגש ועדיין בתוקף לא מגישים שוב. אין תאריך סיום? משאירים את התאריך ריק.';
/* What to look for in the document itself: 3.2 ד and 3.5 of the two renewal procedures, 5.2 and 5.6 of the one for a new school. */
const EYE={
  safety:['חתימה של עורך המבדק וגם של הבעלות','אין ליקוי בקדימות 0 או 1, והמבנה לא בבנייה או בשיפוצים','תאריך תחילת המבדק ותאריך סיומו כתובים ליד החתימה'],
  infra:['אין ליקוי בקדימות 0 או 1, והמבנה לא בבנייה או בשיפוצים','שלושת האישורים מצורפים: כיבוי אש, חשמלאי בודק וחשמלאי מוסמך'],
  use:['החוזה חתום בידי שני הצדדים, ומכסה את כל שנת הלימודים','גוש, חלקה וכתובת כתובים בו','אופציה להארכה לא מספיקה: צריך אישור חתום של שני הצדדים שהיא מומשה','מצורף נסח טאבו של המשכיר']};
const STAFF='קובץ אקסל: שם, מספר זהות, תפקיד, תואר והסמכה.',SERV='קובץ אקסל: שם, מספר זהות ותפקיד.';
const PERMIT=n=>'אם ההיתר לא אותר: אישור הרשות המקומית לפי נספח '+n+'.';
const PERMIT_RENEW='מי שכבר הגיש היתר ונסח על שמו לא מגיש שוב. '+PERMIT(5);
const HEALTH='אישור חיובי או חיובי מותנה של משרד הבריאות או של יחידת בריאות הסביבה במשרד החינוך, או אישור קודם שעדיין בתוקף.';
/* The periods are from the table of checks in the safety appendix. */
const CERTS=(src,sec,must,when)=>[
  {id:'infra',name:'טופס התאמת תשתית',must,src,sec,rule:when},
  {id:'fire',name:'אישור מוכנות לכיבוי אש',must,exp:true,src,sec,rule:'בדיקה שנתית. '+when},
  {id:'elec1',name:'אישור חשמלאי בודק',must,exp:true,src,sec,rule:'בדיקה אחת לחמש שנים. '+when},
  {id:'elec2',name:'אישור חשמלאי מוסמך לבדיקה חזותית של מכשירי החשמל',must,exp:true,src,sec,rule:'בדיקה שנתית. '+when}];
/* Kept by many institutions, but not taken from a licensing procedure. Counted only if the user marks them. */
const EXTRA=[
  {id:'insur',name:'ביטוח המוסד',exp:true},
  {id:'nihul',name:'אישור ניהול תקין (עמותה)',exp:true},
  {id:'tax',name:'אישור ניהול ספרים וניכוי מס במקור',exp:true}];
/* 3.2 and 4 ask for them in a renewal "with added classes and pupils", a separate kind of application (1 ד). The renewal of a
   kindergarten does not ask for them at all. The ministry was not asked, so they still count only if the user marks them. */
const WHEN='לפי נוסח הנוהל, מוגש רק בבקשה לחידוש עם תוספת כיתות או תלמידים. בחידוש רגיל מגישים את אישור הבטיחות השנתי. נספר רק אם סימנתם אותו.';
/* Kept by the owner and not sent with the application: the declaration in appendix 1, the law on employing sex offenders (3), the Supervision of Schools Law (16, 27). */
const KEPT=['אישורי משטרה על היעדר עבירות מין: נשמרים במוסד, והבעלות מצהירה שהם בידיה','אישור העסקה ממשרד החינוך לכל עובד הוראה: עותק נשמר אצל הבעלות','אישור בריאות לכל עובד הוראה ועובד שירות: נשמר אצל הבעלות'];
const TYPES={
  school:{name:'בית ספר מוכר שאינו רשמי, חידוש רישיון',src:'renew',apply:'03-31',yearly:'07-31',docs:[
    {id:'license',name:'רישיון המוסד',must:true,exp:true,src:'renew',sec:'4'},
    {id:'declare',name:'טופס התחייבות והצהרת המבקש',must:true,exp:true,annual:true,src:'renew',sec:'3.1, נספח 1',rule:'טופס של שנת הלימודים, בחתימת המבקש ומורשי החתימה.'},
    {id:'safety',name:'אישור בטיחות ומוכנות שנתי',must:true,exp:true,annual:true,src:'renew',sec:'3.2, נספח 2',rule:SAFETY},
    {id:'use',name:'הוכחת שימוש כדין במבנה',must:true,src:'renew',sec:'3.5',rule:LEASE},
    {id:'permit',name:'היתר בנייה',must:true,src:'renew',sec:'3.5, 4',rule:PERMIT_RENEW},
    {id:'health',name:'אישור בריאות (תברואה)',must:true,src:'renew',sec:'3.3, 6',rule:HEALTH},
    {id:'teachers',name:'רשימת עובדי חינוך',must:true,exp:true,annual:true,src:'renew',sec:'4',rule:STAFF},
    {id:'service',name:'רשימת עובדי שירות',must:true,exp:true,annual:true,src:'renew',sec:'4',rule:SERV},
    {id:'plans',name:'תשריטים',src:'renew',sec:'4',rule:'רק בבקשה לתוספת כיתות או תלמידים. קובץ TIF, בחתימת מהנדס או אדריכל.'},
    ...CERTS('renew','3.2, 4, נספח 2',false,WHEN),...EXTRA],
   more:['חוות דעת פדגוגית חיובית של הפיקוח','היעדר התנגדות מבחינת איתנות פיננסית','נגישות המבנה לפי הדין',...KEPT]},
  gan:{name:'גן ילדים מוכר שאינו רשמי, חידוש רישיון',src:'gan',apply:'03-31',yearly:'07-31',docs:[
    {id:'license',name:'רישיון הגן',must:true,exp:true,src:'gan',sec:'4'},
    {id:'declare',name:'טופס התחייבות והצהרת הבעלות',must:true,exp:true,annual:true,src:'gan',sec:'4, נספח 1',rule:'כולל התחייבות לפעול לפי דרישות הבטיחות והתברואה.'},
    {id:'safety',name:'אישור בטיחות ומוכנות שנתי',must:true,exp:true,annual:true,src:'gan',sec:'3.2, נספח 2',rule:SAFETY},
    {id:'use',name:'הוכחת שימוש כדין במבנה',must:true,src:'gan',sec:'3.5',rule:LEASE},
    {id:'permit',name:'היתר בנייה',must:true,src:'gan',sec:'3.5, 4',rule:PERMIT_RENEW},
    {id:'health',name:'אישור בריאות (תברואה)',must:true,src:'gan',sec:'3.3, 6',rule:HEALTH},
    {id:'teachers',name:'רשימת עובדי חינוך',must:true,exp:true,annual:true,src:'gan',sec:'4',rule:STAFF},
    {id:'service',name:'רשימת עובדי שירות',must:true,exp:true,annual:true,src:'gan',sec:'4',rule:SERV},
    {id:'plans',name:'תשריטים',src:'gan',sec:'4',rule:'רק בבקשה להגדלת מספר הילדים. קובץ TIF, בחתימת מהנדס או אדריכל.'},...EXTRA],
   more:['חוות דעת פדגוגית חיובית של הפיקוח','היעדר התנגדות מבחינת איתנות פיננסית','נגישות המבנה לפי הדין',...KEPT,'לפחות 11 ילדים בגן']},
  open:{name:'בית ספר חדש, בקשה ראשונה לרישיון',src:'open',apply:'03-31',docs:[
    {id:'form',name:'טופס הבקשה',must:true,src:'open',sec:'7, נספח 1',rule:'בחתימת מורשי החתימה. בעלות חדשה מגיעה קודם לאגף הרישוי, עד 25.3, לקבל שם משתמש וסיסמה (סעיף 5.5).'},
    {id:'declare',name:'טופס התחייבות והצהרת המבקש',must:true,src:'open',sec:'7'},
    {id:'principal',name:'תעודות השכלה והסמכה של המנהל',must:true,src:'open',sec:'7',rule:'מנהל אחד לא מאושר לשני מוסדות או יותר.'},
    {id:'plan',name:'פירוט תוכנית הלימודים',must:true,src:'open',sec:'7, נספח 3'},
    {id:'timetable',name:'מערכת שעות וסדר יום',must:true,src:'open',sec:'5.1',rule:'מערכת שעות לכל שכבת גיל. הפיקוח הפדגוגי יכול לבקש מסמכים נוספים.'},
    {id:'pupils',name:'רשימת תלמידים',must:true,src:'open',sec:'5.1, 7',rule:'קובץ אקסל לפי כיתה.'},
    {id:'teachers',name:'רשימת עובדי חינוך',must:true,src:'open',sec:'7',rule:STAFF},
    {id:'tcerts',name:'תעודות השכלה והסמכה של עובדי ההוראה',must:true,src:'open',sec:'5.1',rule:'נבדקות בידי הפיקוח הפדגוגי. שומרים אותן גם במוסד.'},
    {id:'service',name:'רשימת עובדי שירות',must:true,src:'open',sec:'7',rule:SERV},
    {id:'plans',name:'תשריטים',must:true,src:'open',sec:'7',rule:'קובץ TIF, בחתימת מהנדס או אדריכל.'},
    {id:'use',name:'הוכחת שימוש כדין במבנה',must:true,src:'open',sec:'5.6, 7',rule:LEASE},
    {id:'permit',name:'היתר בנייה',must:true,src:'open',sec:'5.6, 7',rule:PERMIT(11)},
    {id:'corp',name:'מסמכי התאגדות',must:true,src:'open',sec:'5.5, 7',rule:'תקנון, מטרות (אחת מהן בתחום החינוך), חברים ומורשי חתימה, ואישור של רשם התאגידים שהתאגיד קיים ופועל כתקין.'},
    ...CERTS('open','5.2, 7, נספח 8',true,'טופס התאמת התשתית ושלושת האישורים מוגשים יחד. בלי אחד מהם הבקשה נדחית.'),
    {id:'finance',name:'מסמכי איתנות פיננסית',src:'open',sec:'5.4, 7, נספח 10',rule:'לבעלות חדשה בלבד.'},
    {id:'recog',name:'טופס בקשה להכרה',must:true,src:'open',sec:'2, 7, 8, נספח 7',rule:'חובה למוסד לגילאי 3 עד 17, למעט מוסד פטור לפי חוק לימוד חובה.'},
    {id:'memo',name:'תזכיר הסבר לחינוך מיוחד',src:'open',sec:'7',rule:'לבית ספר לחינוך מיוחד בלבד.'},...EXTRA],
   more:[...KEPT,'אישור בריאות (תברואה)','נגישות המבנה לפי הדין']},
  other:{name:'מוסד אחר (בלי רשימה מוכנה)',docs:[
    {id:'license',name:'רישיון או אישור הפעלה',exp:true},{id:'safety',name:'אישור בטיחות',exp:true},{id:'fire',name:'אישור כיבוי אש',exp:true},{id:'use',name:'חוזה שכירות או הוכחת שימוש במבנה'},...EXTRA],more:[]}
};
for(const t of Object.values(TYPES))for(const d of t.docs)if(d.src&&EYE[d.id]){d.eye=EYE[d.id];if(d.id==='safety')d.since='11-01'}
window.MOSDIT_LICENSING=Object.freeze({SRC,TYPES});
})();
