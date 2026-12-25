/* amuta-docs.js: what an association (amuta) has to do every year and what it has to keep, with the official source of each line.
   Public rules only, no data of any association. Read on the "checked" date; when the law or the registrar's pages change, change it here.
   Fields of a line:
     due      {md} a fixed day in the year after the report year, or {before} days before the general meeting that approves the reports
     src,sec  the source and the section in it
     old      the source is from an earlier year and was not confirmed for today: the screen says so
     unsure   what was not found in an official source: the screen says so */
(function(){
"use strict";
const checked='24.12.2026';
const SRC={
  law:{name:'חוק העמותות',url:'https://www.btl.gov.il/Laws1/00_0036_000000.pdf',about:'הנוסח שבאתר הביטוח הלאומי, עם תיקונים עד 2022',checked},
  yearly:{name:'מכתב רשם העמותות על חובות הדיווח השנתיות',url:'https://www.gov.il/BlobFolder/servicequestionnaire/association_annual_reporting_obligations/he/explanation-30-05-2022.pdf',about:'מתאריך 28.5.2024',checked},
  list:{name:'רשימת המסמכים של רשם העמותות לאישור ניהול תקין',url:'https://www.gov.il/BlobFolder/policy/proper_management_guidelines/he/association-2019.pdf',about:'מתאריך 21.3.2018, לאישור לשנת 2019',checked},
  fee:{name:'עמוד האגרה השנתית לעמותה',url:'https://www.gov.il/he/service/association-annual-fee',about:'העמוד עודכן 22.11.2026, והסכומים בו לשנת 2026',checked},
  guide:{name:'הנחיות רשם העמותות להתנהלות עמותות',url:'https://www.gov.il/blobFolder/policy/associations-guidelines/he/associations-guidelines.pdf',about:'הנוסח שנמצא עודכן במרץ 2017',checked}
};
/* One round for every report year: the reports for year Y are approved and filed in Y+1. */
const YEARLY=[
  {id:'fin',name:'דוח כספי שהוועד ערך, חתום בידי שני חברי ועד',due:{before:14},src:'law',sec:'36(א), 36(ד)',rule:'כולל דין וחשבון של רואה חשבון או של הגוף המבקר, אם מונה.'},
  {id:'verbal',name:'דוח מילולי',due:{before:14},src:'law',sec:'37א',rule:'הוועד עורך אותו פעם בשנה, והוא מוגש יחד עם הדוח הכספי.'},
  {id:'toaudit',name:'מסירת הדוח הכספי לוועדת הביקורת או לגוף המבקר',due:{before:14},src:'law',sec:'36(א)',rule:'לפחות שבועיים לפני האסיפה הכללית.'},
  {id:'invite',name:'הזמנת החברים לאסיפה, עם סדר יום ומסמכים',due:{before:10},src:'guide',sec:'אסיפה כללית',old:true,rule:'לפחות עשרה ימים מראש. אם בתקנון שלכם כתוב מספר אחר, הוא הקובע.'},
  {id:'rec',name:'המלצות ועדת הביקורת לאסיפה, בכתב',due:{before:0},src:'list',sec:'רשימת המסמכים, 4',old:true,rule:'חתומות בידי חבר אחד לפחות מוועדת הביקורת.'},
  {id:'meet',name:'אסיפה כללית שמאשרת את הדוחות',due:{before:0},meet:true,src:'law',sec:'20(א), 36',rule:'אסיפה רגילה מתקיימת לפחות פעם בשנה.'},
  {id:'proto',name:'פרוטוקול האסיפה, חתום בידי יושב ראש האסיפה',due:{before:0},src:'law',sec:'23',rule:'להגשה לרשם נדרש גם פרוטוקול חתום בידי שני חברי ועד, לפי רשימת הרשם מ-2018.'},
  {id:'file',name:'הגשת הדוח הכספי והדוח המילולי לרשם',due:{md:'06-30'},src:'law',sec:'36(ד), 37א(ב)',rule:'לא יאוחר מ-30 ביוני בשנה שאחרי שנת הדוח. הרשם רשאי להאריך את המועד.'},
  {id:'top5',name:'הגשת רשימת חמשת מקבלי השכר הגבוה',due:{md:'06-30'},src:'law',sec:'36(ב)',rule:'מצורפת לדוח הכספי. את השמות לא כותבים כאן.'},
  {id:'sproto',name:'הגשת פרוטוקול האסיפה והמלצות ועדת הביקורת לרשם',due:{md:'06-30'},src:'list',sec:'רשימת המסמכים, 3 ו-4',old:true},
  {id:'fee',name:'תשלום האגרה השנתית',due:{md:'03-31'},src:'fee',sec:'סכומי האגרה',rule:'עד 31 במרץ הסכום מופחת לעמותה שהמחזור שלה מעל 300,000 ₪, ואחרי כן הוא מלא. לעמותה קטנה יותר לא מצוין בעמוד מועד אחרון.',unsure:'המועד לפי שנת 2026, וצריך לבדוק אותו בכל ינואר.'},
  {id:'cert',name:'בקשה לאישור ניהול תקין',due:{md:'06-30'},src:'yearly',sec:'2, 3',rule:'בקשה נפרדת, מקוונת. הגשת הדוחות לבדה לא מספיקה. לפי המכתב, הדוחות של 2023 שימשו לאישור לשנת 2025.'}
];
/* Kept all the time. exp: has a "valid until" date */
const KEEP=[
  {id:'cert',name:'אישור ניהול תקין',exp:true,unsure:'עד מתי האישור בתוקף: לא נמצא במקור רשמי. כותבים את התאריך שמופיע באישור.'},
  {id:'reg',name:'תעודת רישום העמותה',unsure:'לא נמצא מקור רשמי לחובה לשמור אותה, אבל גופים רבים מבקשים אותה.'},
  {id:'bylaws',name:'תקנון עדכני, כפי שנרשם אצל הרשם',src:'law',sec:'8ד, 11',rule:'שינוי בתקנון, בשם או במטרות נכנס לתוקף רק אחרי רישום.'},
  {id:'members',name:'פנקס חברים',src:'law',sec:'18'},
  {id:'board',name:'פנקס חברי ועד',src:'law',sec:'29'},
  {id:'minutes',name:'פרוטוקולים של האסיפות הכלליות',src:'law',sec:'23, 39(א)',rule:'פתוחים לעיון החברים.'},
  {id:'sign',name:'החלטה על מורשי החתימה, שהוגשה לרשם',src:'law',sec:'38(א)(2)',rule:'החלטה של הוועד או של האסיפה הכללית.',unsure:'כמה מורשי חתימה חייבים, ומי לא יכול להיות: לא אומת.'},
  {id:'two',name:'לפחות שני חברי ועד, ורובם לא קרובים מדרגה ראשונה',src:'guide',sec:'הוועד',old:true},
  {id:'audit',name:'ועדת ביקורת או גוף מבקר שמונו',src:'law',sec:'19, 31'},
  {id:'cpa',name:'מינוי רואה חשבון',src:'law',sec:'19(ג), 31א',rule:'חובה מעל מחזור שנתי שמתעדכן במדד, ובנוסח שנקרא כתוב 1,172,933 ₪ (נכון ל-2014). האסיפה השנתית ממנה.',unsure:'הסכום המעודכן לא אומת.'},
  {id:'intern',name:'מינוי מבקר פנימי',src:'law',sec:'30א',rule:'חובה כשהמחזור מעל 10 מיליון ₪.'},
  {id:'foreign',name:'פרסום תרומות מישות מדינית זרה',src:'law',sec:'36א',rule:'רק לעמותה שקיבלה תרומה כזאת ועברה את הסכומים שבחוק. לפי מכתב הרשם יש גם דיווח בכל רבעון.'}
];
/* What has to be reported to the registrar within two weeks. */
const CHANGES={board:'בחירה או סיום כהונה של חבר ועד',auditc:'בחירה או סיום כהונה בוועדת הביקורת או בגוף המבקר',cpa:'מינוי רואה חשבון',address:'שינוי כתובת או כתובת דיגיטלית',sign:'החלטה על מורשי חתימה',bylaws:'שינוי בתקנון, בשם או במטרות'};
const CHANGE={days:14,src:'law',sec:'38',rule:'מודיעים לרשם תוך שבועיים מיום ההחלטה או האירוע, בחתימת שני חברי ועד.'};
const MEETS={general:'אסיפה כללית',board:'ישיבת ועד',auditc:'ישיבת ועדת ביקורת'};
const MEETS_NOTE='אסיפה כללית: לפחות פעם בשנה (חוק העמותות, סעיף 20). כמה פעמים הוועד חייב להתכנס: לא נמצא במקור רשמי, ולכן אין כאן תזכורת. בודקים בתקנון שלכם.';
window.MOSDIT_AMUTA=Object.freeze({SRC,YEARLY,KEEP,CHANGES,CHANGE,MEETS,MEETS_NOTE});
})();
