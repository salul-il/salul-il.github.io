/* audit-docs.js: what the Ministry of Education asks for in a financial-stability audit, by kind of ownership.
   The only place for these lists. Everything here is copied from the official instructions for school year 2027-28
   and from the official procedure, with a link and the date it was read. No scoring rules here: they are on the server. */
(function(){
"use strict";
const BASE='https://meyda.education.gov.il/files/PortalBaaluyot/POB/finance/',CHECKED='28.12.2026';
const PAGE='https://pob.education.gov.il/institutions/main-licensing/financial-audit/';
const PROC='https://meyda.education.gov.il/files/MinhalRishuyBakaraAchifa/minhal/nohalaitanot.pdf';
/* who prepares: org, cpa (accountant), gov (an authority). sign: who signs it, apart from the bottom of each page.
   both: Excel and PDF. excel: Excel only. exp: has an expiry date. mem: holds personal rows or bank details, so the file is never kept.
   years: every one of them must be covered. only: kinds of corporation that need it. */
const NEW='אם הגוף הוקם אחרי השנה הזאת, מצרפים הצהרה על כך.';
const DOCS={
  details:{name:'פרטי הבעלות ותיאור מילולי של הפעילות',annex:'א',by:'org',sign:['מורשי חתימה'],mem:true,rule:'ממלאים את סעיפים א׳ עד ד׳ בנספח ומוסיפים תיאור מילולי של כל הפעילויות.'},
  undertake:{name:'כתב התחייבות של מנהלי הבעלות',annex:'ב',by:'org',sign:['כל מורשי החתימה','אישור עו״ד או רו״ח'],mem:true,rule:'חייבים לחתום כל מורשי החתימה, ולא רק חלק מהם.'},
  declare:{name:'הצהרת שכר והפרשות וחוות דעת רו״ח',annex:'ג',by:'cpa',sign:['מורשי חתימה','אימות עו״ד','רו״ח'],mem:true,years:[2023,2024,2025],rule:'שלושה חלקים: ההצהרה, חוות דעת רו״ח על ההצהרה, וחוות דעת רו״ח נפרדת בדבר איתנות פיננסית (עסק חי). '+NEW},
  register:{name:'תעודת רישום של העמותה או החברה',by:'gov'},
  bylaws:{name:'תקנון של העמותה או החברה',by:'org'},
  proper:{name:'אישור ניהול תקין',by:'gov',exp:true,only:['amuta','chalatz','hekdesh'],rule:'גוף שפועל פחות משנתיים מצרף אישור חלופי מרשם התאגידים.'},
  vat:{name:'אישור על מעמד הגוף במע״מ',by:'gov',rule:'מלכ״ר או עוסק מורשה.'},
  withhold:{name:'אישור ניכוי מס במקור',by:'gov',exp:true},
  books:{name:'אישור ניהול ספרים',by:'gov',exp:true},
  employees:{name:'רשימת כל העובדים בתשפ״ה',annex:'ד',by:'org',sign:['מורשי חתימה'],both:true,mem:true,rule:'לפי מוסד ותפקיד: תפקיד, שם, ת״ז, השכלה ואחוז משרה, באותו סדר כמו בטופס 126 חלק ב׳ לשנת 2025. גוף שלא פעל בתשפ״ה מצהיר על כך.'},
  fin24:{name:'דוח כספי מבוקר 2024',by:'cpa',sign:['רו״ח'],years:[2024],rule:NEW},
  fin25:{name:'דוח כספי מבוקר 2025',by:'cpa',sign:['רו״ח'],years:[2025],rule:'עם פירוט מלא של הפעילויות ומקורות ההכנסה, כולל כל משרד ממשלתי. '+NEW},
  verbal25:{name:'דוח מילולי 2025',by:'org',sign:['מורשי חתימה'],years:[2025],only:['amuta','chalatz'],rule:'לפי סעיף 37א לחוק העמותות. מי שאינו עמותה או חל״צ מציין שאינו חייב.'},
  tb26:{name:'מאזן בוחן מלא 2026',by:'cpa',years:[2026],mem:true,rule:NEW},
  sector:{name:'דוח מיוחד: הכנסות והוצאות לפי מגזרי פעילות',annex:'ה',by:'cpa',sign:['רו״ח, על כל עמוד'],years:[2024,2025],rule:'דוח נפרד לכל שנה, עם כל המוסדות של הבעלות, גם אלה שלא מתוקצבים.'},
  top5:{name:'דוח מיוחד: שכר והנהלה וכלליות',annex:'ו',by:'cpa',sign:['רו״ח, על כל עמוד','האחראי לכספים בבעלות'],years:[2024,2025],mem:true,rule:'חמשת מקבלי השכר הגבוה והוצאות הנהלה וכלליות.'},
  related:{name:'דוח מיוחד: עסקאות עם צדדים קשורים',annex:'ז',by:'cpa',sign:['רו״ח, על כל עמוד'],years:[2024,2025],mem:true,rule:'מגישים דוח חתום גם כשאין צדדים קשורים.'},
  transfer:{name:'הצהרת מורשי החתימה על העברת כספים',annex:'ח',by:'org',sign:['מורשי חתימה'],mem:true,rule:'הצהרה שהבעלות לא מעבירה לאחרים כספים שנגבו מהתלמידים.'},
  use:{name:'התחייבות לאופן השימוש בכספי המשרד',annex:'ט',by:'org',sign:['מורשי חתימה','אימות עו״ד'],mem:true},
  funds:{name:'דוח מיוחד: תשלומים לקופות וקרנות',annex:'י',by:'cpa',sign:['רו״ח, על כל עמוד'],both:true,years:[2024,2025],mem:true,rule:'הפרשות מעביד בלבד. העובדים באותו סדר כמו בטופס 126 חלק ב׳ של אותה שנה.'},
  f126:{name:'טופס 126, חלקים א׳ וב׳',by:'cpa',both:true,years:[2024,2025],mem:true,rule:'גוף שלא פעל בשנה מסוימת מצהיר על כך.'},
  f126x:{name:'טופס 126, חלקים א׳ וב׳, עם פירוט חודשי של חל״ת לכל עובד',by:'cpa',excel:true,mem:true,rule:'קובץ נפרד מטופס 126 הרגיל. חל״ת היא חופשה ללא תשלום. ברשימה לא כתוב לאילו שנים. סביר שמדובר בשנים 2024 ו-2025, כמו בטופס הרגיל, וכדאי לוודא במוקד.'},
  invest:{name:'תקציב השקעות תשפ״ח ומקורות המימון',by:'org',sign:['מורשי חתימה']},
  current:{name:'תקציב שוטף תשפ״ז',by:'org',sign:['מורשי חתימה'],rule:'בעלות שפותחת מוסד ראשון מגישה תקציב לשנה הראשונה.'},
  guarantee:{name:'ערבות בנקאית',by:'org',rule:'לפי נוהל הערבות הבנקאית מיום 12.11.2024.'},
  fin26:{name:'דוח כספי מבוקר 2026',by:'cpa',sign:['רו״ח'],years:[2026]},
  verbal26:{name:'דוח מילולי 2026',by:'org',sign:['מורשי חתימה'],years:[2026],only:['amuta','chalatz']},
  /* the procedure, section 39 */
  forecast:{name:'תזרים צפוי לשלושה חודשים',by:'org',rule:'הכנסות והוצאות צפויות.'},
  budget:{name:'תקציב לשנת הלימודים',by:'org'},
  tbnow:{name:'מאזן בוחן עד יום הבדיקה, עם יתרות פתיחה',by:'cpa',mem:true},
  planned:{name:'רשימת העובדים הצפויים ועלות השכר שלהם',by:'org',mem:true},
  lease:{name:'חוזה שכירות עדכני',by:'org',exp:true},
  bank:{name:'דפי בנק לשלושה חודשים, כל החשבונות',by:'org',mem:true},
  balances:{name:'אישורי יתרות בחשבונות הבנק',by:'gov',mem:true},
  finlast:{name:'דוח כספי מבוקר לשנת הפעילות האחרונה',by:'cpa',sign:['רו״ח']},
  pupils:{name:'מספר התלמידים במוסדות הבעלות',by:'org',mem:true,rule:'מספרים בלבד. אין צורך להעלות לכאן רשימת שמות.'},
  gifts:{name:'אישורים על תרומות ומטרתן',by:'org',mem:true},
  cost3:{name:'דוח עלות שכר לשלושה חודשים, כל העובדים',by:'cpa',mem:true},
  v102:{name:'שוברי 102 משולמים, שלושה חודשים',by:'cpa',mem:true},
  dep3:{name:'אישורי תשלום לפנסיה ולהשתלמות, שלושה חודשים',by:'cpa',mem:true},
  paid3:{name:'אופן תשלום השכר ואסמכתאות, שלושה חודשים',by:'org',mem:true},
  /* not submitted by themselves: the source for the calculations */
  cost:{name:'דוח עלות שכר',by:'cpa',mem:true,aux:true,rule:'מתוכנת השכר, באקסל או CSV: שם, ברוטו, הפרשות מעביד וסך העלות.'},
  scope:{name:'דוח נתוני משרה',by:'org',mem:true,aux:true,rule:'אקסל או CSV: שם או ת״ז, ואחוז משרה.'},
  /* for a kind of audit that does not ask for a trial balance (tb26, tbnow) */
  tb:{name:'מאזן בוחן',by:'cpa',mem:true,aux:true,pdf:true,rule:'PDF, אקסל או CSV. משמש להשוואת השכר ולחישוב האיתנות.'}
};
const HEAD=['details','undertake','declare'],GOV=['proper','vat','withhold','books'],CPA=['sector','top5','related','transfer'],REST=['use','funds','f126'],OPT=['fin26','verbal26'];
const FIN=['employees','fin24','fin25','verbal25'],OLD=[...HEAD,...GOV,...FIN,...CPA,...REST];
/* an ownership that already works: the list of the submission screen, as the owner of this system gave it on 28.12.2026. It has three
   documents that the instructions do not mention, and its own numbers: two of them appear twice.
   held: documents that are there from the time the ownership was new. They are not missing, and are given again only after a change */
const SCREEN=['register','bylaws','details','f126x',...OLD.slice(1)],ASIS='בבעלות ותיקה המסמך בדרך כלל כבר תקין במערכת ההגשה, ומגישים אותו שוב רק אם חל בו שינוי.';
const NOS={...Object.fromEntries([...OLD,...OPT].map((id,i)=>[id,i+1])),register:3,bylaws:'',f126x:1};
const type=(file,name,due,early,docs,more)=>({name,url:BASE+file+'-tashpach.docx',due,early,docs,opt:OPT,...more});
const TYPES={
  old:type('baalutvatika','בעלות ותיקה, מוכר שאינו רשמי','2026-12-31','',SCREEN,{nos:NOS,annex:{f126:'יא',f126x:'יא'},heads:{register:'מסמכי בעלות',details:'מסמכי בדיקת איתנות פיננסית'},rules:{register:ASIS,bylaws:ASIS},held:['register','bylaws'],note:'תעודת הרישום, התקנון וקובץ 126 עם החל״ת, וגם הסדר והמספרים, הם לפי רשימת המסמכים להגשה מ-28.12.2026. שלושת המסמכים האלה לא מופיעים בקובץ ההנחיות.'}),
  oldunique:type('baalutvatikaunique','בעלות ותיקה, תרבותי ייחודי או פטור','2026-12-31','',OLD,{annex:{f126:'יא'},hours:true,rules:{undertake:'הנוסח כאן שונה מזה של מוכר שאינו רשמי, ולכן חותמים רק על הטופס מהקובץ של תרבותי ייחודי ופטור.',declare:'הנוסח כאן שונה מזה של מוכר שאינו רשמי, ולכן חותמים רק על הטופס מהקובץ של תרבותי ייחודי ופטור.',use:'הנוסח כאן שונה מזה של מוכר שאינו רשמי, ולכן חותמים רק על הטופס מהקובץ של תרבותי ייחודי ופטור.',employees:'בטבלה שבנספח יש עמודה של שעות העסקה שבועיות, ובהנחיות כתוב אחוז משרה. כדאי לכלול את שתיהן.'}}),
  new:type('newbaalut','בעלות חדשה, מוכר שאינו רשמי','2027-03-31','2027-02-26',[...OLD,'tb26','guarantee']),
  newpetor:type('newpetor','בעלות חדשה, מוסד פטור','2027-03-31','2027-02-26',[...HEAD,...GOV,...FIN,'tb26',...CPA,...REST,'guarantee']),
  newunique:type('baalutunique','בעלות חדשה, תרבותי ייחודי','2027-05-07','2027-04-30',[...HEAD,...GOV,...FIN,'tb26',...CPA,...REST,'guarantee']),
  newfree:type('newnobudgeting','בעלות חדשה שאינה מבקשת תקצוב','2027-03-31','2027-02-26',[...HEAD,'register',...GOV,...FIN,'tb26',...CPA,'f126','funds','invest','current'],{annex:{funds:'ט',invest:'י',current:'יא'}}),
  start:{name:'עתודות פיננסיות, גוף שעוד לא התחיל לפעול',url:PROC,sec:'39(1)',docs:['forecast','budget','tbnow','planned','lease','bank','balances','finlast','pupils','gifts'],opt:[]},
  running:{name:'עתודות פיננסיות, גוף שכבר פועל',url:PROC,sec:'39(2)',docs:['forecast','budget','tbnow','cost3','v102','dep3','lease','paid3','bank','balances','finlast','pupils','gifts'],opt:[]}
};
const KINDS={amuta:'עמותה',chalatz:'חברה לתועלת הציבור (חל״צ)',hekdesh:'הקדש',company:'חברה או גוף אחר'};
/* general rules of the instructions, for every kind */
const RULES=['ההגשה היא במערכת הממוחשבת של משרד החינוך, ולא דרך מוסדית.','מורשי החתימה חותמים בתחתית כל עמוד. מסמך לא חתום לא מתקבל.','לא מגישים בכתב יד. מדפיסים את הטופס, חותמים וסורקים.','הגשה חלקית או באיחור נחשבת כאילו לא הוגשה.','סורקים כל נספח למקום שלו במערכת. לפי נוהלי הרישוי לתשפ״ז, שם המשתמש ניתן רק למורשה חתימה, ובלי ״סיום קליטה״ הבקשה לא עוברת לבדיקה.','שאלות על מילוי המסמכים, לפי ההנחיות: 073-3904616, ימים א׳ עד ה׳, 09:30 עד 12:00.'];

/* ---------- which document a file is ---------- */
const flat=s=>String(s??'').replace(/[\u200c-\u200f\u202a-\u202e]/g,'').replace(/["'״׳”“’‘`]/g,'').replace(/[_\-–.,()]+/g,' ').replace(/\s+/g,' ').trim();
const W=(s)=>new RegExp('(^|[^א-ת])[והלב]?(?:'+s+')(?![א-ת])');
/* unpaid leave, and not the end of the word for a beginning (of work), which is in most lists of employees */
const HALAT='(?<![א-ת])[והלב]?חלת(?![א-ת])',LEAVE=new RegExp(HALAT+'|ללא תשלום');
/* from the most specific to the least. y: the year is part of the name of the document */
const NAMES=[
  ['f126x',new RegExp(`126.*(${HALAT}|ללא תשלום)|(${HALAT}|ללא תשלום).*126|פי?רוט.*${HALAT}|${HALAT}.*חודש`)],['f126',/(^|\D)126(\D|$)/],['v102',/(^|\D)102(\D|$)/],['funds',/קופות וקרנות|לקופות|קרנות|קופות גמל/],
  ['employees',/רשימת (כל )?ה?(עובדים|מועסקים)/],['cost',/עלות (ה)?(שכר|עבודה|העסקה|מעביד)|עלויות שכר/],['scope',/נתוני (ה)?משרה|היקפי משרה/],
  ['register',/תעודת (ה)?(רישום|התאגדות)/],['proper',/ניהול תקין/],['withhold',/ניכוי (ה)?מס|ניכוי במקור|ניכוי מס/],['books',/ניהול (ה)?(ספרים|פנקסים|פנקסי)/],['vat',W('מעמ|מלכר|עוסק מורשה')],
  ['details',/תיאור מילולי|פרטי (ה)?(בעלות|גוף)|פרטים לגבי/],['verbal',/מילולי/],['use',/שימוש בכספ/],['transfer',/העבר(ת|ות) (ה)?כספ/],['undertake',/כתב (ה)?התחייבות/],
  ['declare',/הצהר.*(שכר|הפרשות)|תשלום שכר/],['sector',/מגזר/],['top5',/חמשת|הנהלה וכלליות|מקבלי (ה)?שכר/],['related',/צדדים קשורים|צד קשור/],
  ['guarantee',W('ערבות')],['invest',/תקציב (ה)?השקעות/],['current',/תקציב שוטף/],['budget',/תקציב/],['forecast',/תזרים/],['lease',W('שכירות')],['balances',/אישור.? יתר/],['bank',/דפי (ה)?(בנק|חשבון)/],
  ['pupils',W('תלמידים')],['gifts',W('תרומות|תרומה')],['tb',/מאזן( ה)? ?בוחן|בוחן/],['fin',/דוח(ות)?( ה)? ?כספי|מבוקר|כספיים/],['bylaws',W('תקנון')]
];
const years=s=>[...new Set((String(s).match(/(?<!\d)20[23]\d(?!\d)/g)||[]).map(Number))].sort();
/* the general names, for one kind of audit */
function settle(k,ids,ys){
  const y=ys.filter(v=>v>=2023&&v<=2026).pop(),has=d=>ids.includes(d)?d:'';
  if(k==='fin')return has('finlast')||(y===2024||y===2025||y===2026?has('fin'+String(y).slice(2)):'');
  if(k==='verbal')return has(y===2026?'verbal26':'verbal25');
  if(k==='tb')return has('tb26')||has('tbnow')||k;
  if(k==='cost')return has('cost3')||'cost';
  if(k==='employees'&&!ids.includes(k))return has('planned');
  if(k==='f126x')return has(k)||has('f126');
  return k==='scope'?k:has(k)}
/* returns {docs, how}. The name of the file comes first, then the letter of the annex, the number in front, and the text. */
function identify(typeId,fileName,text){
  const t=TYPES[typeId],ids=[...t.docs,...t.opt],n=flat(String(fileName).replace(/\.[a-z0-9]{2,5}$/i,'')),ys=years(n);
  const find=(s,y)=>{for(const [k,re] of NAMES)if(re.test(s)){const d=settle(k,ids,y);if(d)return d==='withhold'&&/ניהול (ה)?(ספרים|פנקס)/.test(s)&&ids.includes('books')?['withhold','books']:[d]}return null};
  let d=find(n,ys);if(d)return {docs:d,how:'name'};
  const a=n.match(/(?:^| )נספח (יא|[א-י])(?= |$)/);
  if(a){const id=ids.filter(i=>annex(t,i)===a[1]).pop();if(id)return {docs:[id],how:'annex'}}
  const lead=n.match(/^(\d{1,2})(?=\D|$)/);const at=lead&&ids.filter(i=>i!=='f126x'&&no(t,i)===+lead[1]).pop();if(at&&!/\d{1,2} \d{1,2} (20)?\d\d/.test(n))return {docs:[at],how:'number'};
  /* the title of a document is near its beginning. A trial balance also holds words that are titles of other documents */
  for(const n of [200,1500]){const top=flat(String(text||'').slice(0,n));if(top&&(d=find(top,years(top))))return {docs:d,how:'text'}}
  return {docs:[],how:''}}
/* what to say about a document: the common rule, and what is different for this type */
const rule=(t,id)=>[DOCS[id].rule,t.rules&&t.rules[id]].filter(Boolean).join(' ');
const annex=(t,id)=>(t.annex&&t.annex[id])||(DOCS[id].annex||'');
/* the number of a document in the list of the ministry. '' when it has none */
const no=(t,id)=>t.nos?t.nos[id]:t.docs.indexOf(id)+1||'';
window.MOSDIT_AUDIT=Object.freeze({DOCS,TYPES,KINDS,RULES,PAGE,PROC,CHECKED,annex,rule,no,identify,years,flat,LEAVE});
})();
