/* licensing-docs.js: which documents each kind of institution keeps, with the official source of each one.
   Public rules only, no data of any institution. When a new procedure is published, change it here.
   Fields of a document:
     must    counted in the readiness meter even before the user marks it
     exp     needs a "valid until" date
     annual  prepared again for every school year (the date offered is the coming 31 August)
     rule    what the source says about it, in short
     sec     section in the source; without src the document did not come from an official procedure */
(function(){
"use strict";
const BASE='https://meyda.education.gov.il/files/MinhalRishuyBakaraAchifa/rishoy/';
const SRC={
  renew:{name:'נוהל חידוש רישיון בית ספר מוכר שאינו רשמי, תשפ״ז',url:BASE+'hidushsc26-27.pdf',checked:'24.12.2026'},
  open:{name:'נוהל רישוי והכרה למוסד מוכר שאינו רשמי (מוסד חדש), תשפ״ז',url:BASE+'newsch26-27.pdf',checked:'24.12.2026'},
  gan:{name:'נוהל חידוש רישיון לגן ילדים מוכר שאינו רשמי, תשפ״ו',url:BASE+'hidushkidgarden25-26.pdf',checked:'24.12.2026',old:true}
};
const SAFETY='נחתם בידי עורך מבדק הבטיחות והבעלות. מבדק לתשפ״ז נערך החל מ-1.11.2025, והחתימה עד שישה חודשים מהבדיקה הראשונה. ליקוי בעדיפות 0 או 1 פוסל את הטופס.';
const LEASE='נסח טאבו על שם המבקש, הקצאה מהרשות, או חוזה שכירות לכל שנת הלימודים, עד 31.8. אין תאריך סיום? משאירים את התאריך ריק.';
const STAFF='קובץ אקסל: שם, מספר זהות, תפקיד, תואר והסמכה.',SERV='קובץ אקסל: שם, מספר זהות ותפקיד.';
const CERTS=(src,sec,must,when)=>[
  {id:'infra',name:'טופס התאמת תשתית',must,src,sec,rule:when},
  {id:'fire',name:'אישור מוכנות לכיבוי אש',must,exp:true,src,sec,rule:when},
  {id:'elec1',name:'אישור חשמלאי בודק',must,exp:true,src,sec,rule:when},
  {id:'elec2',name:'אישור חשמלאי מוסמך לבדיקה חזותית של מכשירי החשמל',must,exp:true,src,sec,rule:when}];
/* Kept by many institutions, but not taken from a licensing procedure. Counted only if the user marks them. */
const EXTRA=[
  {id:'insur',name:'ביטוח המוסד',exp:true},
  {id:'nihul',name:'אישור ניהול תקין (עמותה)',exp:true},
  {id:'tax',name:'אישור ניהול ספרים וניכוי מס במקור',exp:true}];
const WHEN='נדרש בתוספת כיתות או תלמידים. מהנוהל לא ברור אם הוא נדרש גם בחידוש רגיל, ולכן הוא נספר רק אם סימנתם אותו.';
const TYPES={
  school:{name:'בית ספר מוכר שאינו רשמי, חידוש רישיון',src:'renew',apply:'03-31',yearly:'07-31',docs:[
    {id:'license',name:'רישיון המוסד',must:true,exp:true,src:'renew',sec:'4'},
    {id:'declare',name:'טופס התחייבות והצהרת המבקש',must:true,exp:true,annual:true,src:'renew',sec:'3.1, נספח 1',rule:'טופס של שנת הלימודים, בחתימת המבקש ומורשי החתימה.'},
    {id:'safety',name:'אישור בטיחות ומוכנות שנתי',must:true,exp:true,annual:true,src:'renew',sec:'3.2, נספח 2',rule:SAFETY},
    {id:'use',name:'הוכחת שימוש כדין במבנה',must:true,src:'renew',sec:'3.5',rule:LEASE},
    {id:'permit',name:'היתר בנייה',must:true,src:'renew',sec:'3.5, 4',rule:'אם ההיתר לא אותר: אישור הרשות המקומית לפי נספח 5.'},
    {id:'health',name:'אישור בריאות (תברואה)',must:true,src:'renew',sec:'3.3, 6',rule:'אישור חיובי או חיובי מותנה של משרד הבריאות, או אישור קודם שעדיין בתוקף.'},
    {id:'teachers',name:'רשימת עובדי חינוך',must:true,exp:true,annual:true,src:'renew',sec:'4',rule:STAFF},
    {id:'service',name:'רשימת עובדי שירות',must:true,exp:true,annual:true,src:'renew',sec:'4',rule:SERV},
    ...CERTS('renew','3.2, 4',false,WHEN),...EXTRA],
   more:['חוות דעת פדגוגית חיובית של הפיקוח','היעדר התנגדות מבחינת איתנות פיננסית','נגישות המבנה לפי הדין']},
  gan:{name:'גן ילדים מוכר שאינו רשמי, חידוש רישיון',src:'gan',apply:'04-10',yearly:'07-31',docs:[
    {id:'license',name:'רישיון הגן',must:true,exp:true,src:'gan',sec:'4.4'},
    {id:'declare',name:'טופס התחייבות והצהרת הבעלות',must:true,exp:true,annual:true,src:'gan',sec:'4.4, נספח 1',rule:'כולל התחייבות לפעול לפי דרישות הבטיחות והתברואה.'},
    {id:'safety',name:'אישור בטיחות ומוכנות שנתי',must:true,exp:true,annual:true,src:'gan',sec:'3.2, נספח 2',rule:'נחתם בידי עורך מבדק הבטיחות והבעלות, עד שישה חודשים מהבדיקה הראשונה.'},
    {id:'use',name:'הוכחת שימוש כדין במבנה',must:true,src:'gan',sec:'3.5',rule:LEASE},
    {id:'permit',name:'היתר בנייה',must:true,src:'gan',sec:'3.5, 4.4',rule:'אם ההיתר לא אותר: אישור הרשות המקומית לפי נספח 5.'},
    {id:'teachers',name:'רשימת עובדי חינוך',must:true,exp:true,annual:true,src:'gan',sec:'4.4',rule:STAFF},
    {id:'service',name:'רשימת עובדי שירות',must:true,exp:true,annual:true,src:'gan',sec:'4.4',rule:SERV},
    {id:'plans',name:'תשריטים',src:'gan',sec:'4.4',rule:'רק בבקשה להגדלת מספר הילדים. בחתימת מהנדס או אדריכל.'},...EXTRA],
   more:['בדיקת איתנות פיננסית, אם המשרד מבקש']},
  open:{name:'בית ספר חדש, בקשה ראשונה לרישיון',src:'open',apply:'03-31',docs:[
    {id:'form',name:'טופס הבקשה',must:true,src:'open',sec:'7, נספח 1',rule:'בחתימת מורשי החתימה.'},
    {id:'declare',name:'טופס התחייבות והצהרת המבקש',must:true,src:'open',sec:'7'},
    {id:'principal',name:'תעודות השכלה והסמכה של המנהל',must:true,src:'open',sec:'7',rule:'מנהל אחד לא מאושר לשני מוסדות או יותר.'},
    {id:'plan',name:'פירוט תוכנית הלימודים',must:true,src:'open',sec:'7, נספח 3'},
    {id:'pupils',name:'רשימת תלמידים',must:true,src:'open',sec:'7',rule:'קובץ אקסל לפי כיתה.'},
    {id:'teachers',name:'רשימת עובדי חינוך',must:true,src:'open',sec:'7',rule:STAFF},
    {id:'service',name:'רשימת עובדי שירות',must:true,src:'open',sec:'7',rule:SERV},
    {id:'plans',name:'תשריטים',must:true,src:'open',sec:'7',rule:'קובץ TIF, בחתימת מהנדס או אדריכל.'},
    {id:'use',name:'הוכחת שימוש כדין במבנה',must:true,src:'open',sec:'5.6, 7',rule:LEASE},
    {id:'permit',name:'היתר בנייה',must:true,src:'open',sec:'5.6, 7',rule:'אם ההיתר לא אותר: אישור הרשות המקומית לפי נספח 11.'},
    {id:'corp',name:'מסמכי התאגדות',must:true,src:'open',sec:'7',rule:'תקנון, מטרות, חברים ומורשי חתימה.'},
    ...CERTS('open','5.2, 7',true,'חלק מטופס התאמת התשתית, נספח 8. בלי אחד מהאישורים הבקשה נדחית.'),
    {id:'finance',name:'מסמכי איתנות פיננסית',src:'open',sec:'5.4, 7, נספח 10',rule:'לבעלות חדשה בלבד.'},
    {id:'recog',name:'טופס בקשה להכרה',src:'open',sec:'7, נספח 7',rule:'רק אם מבקשים גם הכרה.'},
    {id:'memo',name:'תזכיר הסבר לחינוך מיוחד',src:'open',sec:'7',rule:'לבית ספר לחינוך מיוחד בלבד.'},...EXTRA],
   more:['אישורי משטרה על היעדר עבירות מין לכל העובדים: נשמרים במוסד ולא מוגשים','אישור רפואי לעובדים חדשים','נגישות המבנה לפי הדין']},
  other:{name:'מוסד אחר (בלי רשימה מוכנה)',docs:[
    {id:'license',name:'רישיון או אישור הפעלה',exp:true},{id:'safety',name:'אישור בטיחות',exp:true},{id:'fire',name:'אישור כיבוי אש',exp:true},{id:'use',name:'חוזה שכירות או הוכחת שימוש במבנה'},...EXTRA],more:[]}
};
window.MOSDIT_LICENSING=Object.freeze({SRC,TYPES});
})();
