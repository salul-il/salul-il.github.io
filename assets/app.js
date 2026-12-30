/* מוסדית app: topics, dashboard, calculators. Storage goes through window.Backend. */
(function(){
"use strict";

const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf=new Intl.NumberFormat('he-IL',{maximumFractionDigits:2});
const nf2=new Intl.NumberFormat('he-IL',{minimumFractionDigits:2,maximumFractionDigits:2}); // money: always two decimals, so that a column lines up
const nf0=new Intl.NumberFormat('he-IL',{maximumFractionDigits:0});
/* rounds half up as money is rounded, the same for a plus and a minus. 1.25*18/100 is 0.22499999999999998 in a computer, so a plain Math.round
   loses an agora; a zero never comes out as "-0" */
const round=(v,d=2)=>{const k=10**d,c=Math.round(Math.abs(v)*k*(1+1e-13))/k;return v<0&&c?-c:c};
/* a minus stands before the ₪, and a mark that is not seen keeps both on the left in a Hebrew sentence too. Never a minus on zero */
const shekels=(f,n)=>(n<0?'\u200e-':'')+'₪'+f.format(Math.abs(n));
const ils=v=>shekels(nf2,round(v));
const ils0=v=>shekels(nf0,round(v,0));
/* a number as people and files write it: 1,234.5, ₪100, and a minus as -5, 5-, (5) or with the marks that Hebrew Excel adds around it.
   1234,50 is 1,234.50, as it is meant when it is typed */
const num=v=>{const x=parseFloat(MosditExport.typed(v));return isFinite(x)?x:0};
const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('on'),1800)};
const pd=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};

/* ---------- storage: everything goes through Backend (assets/backend.js) ---------- */
const S={items:[]},Trail=window.MosditTrail;
/* the user's own rows, with the documents lists that the user's institutions share (shared.js) */
const rows=()=>MosditShared.docs.over(S.items);
const tasks=()=>S.items.filter(x=>x.kind==='task');
/* Recurring tasks of an institution manager. Each user can tick them, and add tasks of their own. */
const STD_TASKS=['דיווח מצבת מורים','דיווח מצבת תלמידים','ציוד מורים לאופק חדש','קביעת דרגות למורים','סגירת דוחות שנתיים','הכנת מסמכים לביקורת פיננסית'];
/* with what was saved for an institution that opened the calculator to the user (shared.js): such a row has org */
const calcs=()=>S.items.filter(x=>x.kind==='calc').concat(MosditShared.calc.all()).sort((a,b)=>b.ts-a.ts);
const topicsCustom=()=>S.items.filter(x=>x.kind==='topic').sort((a,b)=>a.ts-b.ts);
/* again: builds the same change on top of what was saved elsewhere meanwhile, for a change of one field that may simply be made once more */
async function put(obj,again){
  const mine=visit,slow=setInterval(()=>toast('עוד שומר. כדאי לחכות.'),3000);
  try{await (obj.org?MosditOrgSave.put(obj):Backend.put(obj))}catch(e){if(e.code==='CHANGED'){clearInterval(slow);return elsewhere(mine,again)}toast(MosditAuth.offline(e)?'אין תשובה מהשרת. בדקו את החיבור ונסו שוב.':obj.org&&/row-level security/.test(e.message)?'ההרשאה שלך במוסד השתנתה, והחישוב לא נשמר.':/items_kind_check/.test(e.message)?'השמירה של מסמכים עוד לא הופעלה במערכת.':/not licensed/.test(e.message)?'הרישיון שלך לא כולל את זה.':/row-level security/.test(e.message)?`אי אפשר לשמור בלי רישיון ${obj.kind==='task'?'':'אישי '}בתוקף. לפתיחה או לחידוש פונים למנהל המערכת.`:/daily limit/.test(e.message)?'הגעת למספר השמירות המרבי ביום. אפשר להמשיך מחר.':'השמירה נכשלה. נסו שוב.');return false}finally{clearInterval(slow)}
  if(mine!==visit)return true;
  if(obj.org){refresh();return true}
  const i=S.items.findIndex(x=>x.key===obj.key);if(i>=0)S.items[i]=obj;else S.items.push(obj);
  /* a new calculation is written in the journal by saveCalc */
  if(obj.kind==='docs')Trail.once('עדכון מסמכים','','docs');else if(obj.kind==='topic')Trail.log(i>=0?'עדכון הנושא':'יצירת הנושא','','t-'+obj.key);else if(obj.kind==='calc'&&i>=0)Trail.log('שינוי השיוך של חישוב','',obj.topic);
  refresh();changes();return true;
}
/* another tab or device saved this item first: nothing was written over it. What it saved is loaded, and the change is made on it, or the user is told */
async function elsewhere(mine,again){let l;try{l=await Backend.list()}catch(e){if(mine===visit)toast('השמירה נכשלה. נסו שוב.');return false}
  if(mine!==visit)return false;S.items=l;if(again)return put(again());refresh();tellChanged('late');return false}
/* A new row: the same content again (a double press, or after an answer that was lost) is the same row, under its first key.
   A repeat gives 'again'. */
let made=null,visit=0; // visit: grows when the system is locked, so that a late answer does not reach the next user
async function putNew(o){const {key,ts,...c}=o,sig=JSON.stringify(c),w=made;
  if(w&&w.sig===sig&&w.wait)return await w.wait&&'again';
  if(w&&w.sig===sig&&w.ok&&performance.now()-w.at<1500)return 'again';
  const n=made={sig,key:w&&w.sig===sig&&!w.ok?w.key:key};n.wait=put({...o,key:n.key});n.ok=await n.wait;n.wait=null;n.at=performance.now();return n.ok}
async function del(key){
  const sh=MosditShared.calc.all().find(x=>x.key===key);
  if(sh){try{await MosditShared.calc.del(key)}catch(e){toast(/row-level security/.test(e.message)?'אין לך הרשאה למחוק את החישוב הזה.':'המחיקה נכשלה. נסו שוב');return false}Trail.log('מחיקת חישוב','',sh.topic);refresh();return true}
  try{await Backend.del(key)}catch(e){toast('המחיקה נכשלה. נסו שוב');return false}
  const o=S.items.find(x=>x.key===key);if(o&&o.kind!=='task')Trail.log(o.kind==='calc'?'מחיקת חישוב':o.kind==='docs'?'מחיקת מסמכים':'מחיקת הנושא','',o.kind==='calc'?o.topic:o.kind==='docs'?'docs':'t-'+o.key);
  S.items=S.items.filter(x=>x.key!==key);refresh();return true;
}
/* ---------- changed in another place ---------- */
/* The same user may have the system open twice. When the page is looked at again, and after a save, one small request asks
   whether another device changed an item; another tab that saves data of this browser says so itself (localfiles.js).
   Only a message: nothing is blocked, and nothing on the screen changes before the button is pressed. */
let asked=0,how='';
const LATE='השינוי האחרון לא נשמר, כי הנתון הזה שונה בלשונית אחרת או במכשיר אחר. הוא נטען מחדש, ואפשר לחזור על השינוי.';
function tellChanged(kind){if(how==='tab'){if(kind==='late')toast(LATE);return}how=kind;$('#changed-go').hidden=kind==='late';
  if(kind==='late'){$('#changed-t').textContent=LATE;$('#changed').hidden=false;return}
  $('#changed-t').textContent=kind==='tab'?'הנתונים ששמורים בדפדפן שונו בלשונית אחרת. שמירה כאן תחליף את מה שנשמר שם. כדאי לרענן לפני שממשיכים.':'נתונים בתיק שלך שונו במכשיר אחר או בלשונית אחרת. כדאי לטעון אותם לפני שמעדכנים כאן.';
  $('#changed-go').textContent=kind==='tab'?'רענון הדף':'טעינת השינויים';$('#changed').hidden=false}
function hideChanged(){how='';$('#changed').hidden=true}
async function changes(now){if(document.body.classList.contains('locked')||!now&&Date.now()-asked<60000)return;asked=Date.now();
  try{if(await Backend.changed()&&!document.body.classList.contains('locked'))tellChanged('device')}catch(e){}} // no connection: the next save says so
document.addEventListener('visibilitychange',()=>{if(!document.hidden)changes()});
addEventListener('mosdit-changed',()=>{if(!document.body.classList.contains('locked'))tellChanged('tab')});
$('#changed-x').addEventListener('click',hideChanged);
$('#changed-go').addEventListener('click',async()=>{if(how==='tab')return location.reload();
  try{S.items=await Backend.list()}catch(e){return toast('הטעינה נכשלה. נסו שוב.')}hideChanged();refresh();toast('הנתונים עודכנו')});
/* ---------- deleting asks first ---------- */
/* A delete button that has data-ask="what is deleted" does nothing on the first press: a question opens in its place,
   with the cancel button where the finger already is. Only the delete button of the question runs the button's own
   action. Works on every screen, so a new delete button needs only the attribute. A button that does something else
   but must also ask first (approving a payment) adds data-askq, the question, and data-asky, the word on its button. */
const unask=()=>{let b=null;document.querySelectorAll('.ask').forEach(a=>{b=a.previousElementSibling;if(b)b.hidden=false;a.remove()});return b};
document.addEventListener('click',e=>{const b=e.target.closest('[data-ask]');if(!b||b.dataset.sure)return;
  e.preventDefault();e.stopImmediatePropagation();unask();
  const a=document.createElement('span');a.className='ask';a.setAttribute('role','group');a.setAttribute('aria-label',b.dataset.askq||`למחוק את ${b.dataset.ask}?`);
  a.innerHTML=`<span>${esc(b.dataset.askq||'למחוק?')}</span><button class="btn ${b.dataset.asky?'':'danger'}" type="button">${esc(b.dataset.asky||'מחיקה')}</button><button class="btn g" type="button">ביטול</button>`;
  const [yes,no]=a.querySelectorAll('button');
  yes.onclick=()=>{unask();b.focus({preventScroll:true});b.dataset.sure=1;b.click();delete b.dataset.sure};
  no.onclick=()=>{unask();b.focus({preventScroll:true})};
  a.onkeydown=k=>{if(k.key==='Escape'){k.stopPropagation();no.click()}};
  b.after(a);b.hidden=true;no.focus({preventScroll:true});a.scrollIntoView({block:'nearest'})},true);
async function saveCalc(topic,label,value,detail,inputs,tag=Scope.tag()){
  /* a copy, so that typing goes on without changing what was saved. The database refuses very large rows. */
  const at=Lic.own(topic)?null:MosditOrgSave.to(topic,tag);if(at&&at.no){toast(at.no);return false}
  const typed=MosditDrafts.mark(topic);let big=false;if(inputs){const j=JSON.stringify(inputs);big=new Blob([j]).size>15000;inputs=big?null:JSON.parse(j)}
  const ok=await putNew({kind:'calc',key:'c'+Date.now()+Math.random().toString(36).slice(2,6),topic,label,value,detail:detail||'',...(inputs?{inputs}:{}),...tag,...(at?{org:at.id}:{}),ts:Date.now()});if(ok==='again')return true;
  if(ok){
    /* the journal gets the kind of calculation only: labels hold amounts and names, and so may a custom topic's name */
    Trail.log('שמירת חישוב',topic.startsWith('t-')?'נושא אישי':(topicById(topic)||{}).name,topic);
    MosditDrafts.saved(topic,typed);const w=at?at.name:Scope.label(tag);toast((big?'נשמרה התוצאה בלבד. החישוב גדול מדי לפתיחה מחדש':at?'נשמר למוסד':'נשמר בתיק')+(w?': '+w:''));return true}
  return false
}
const Scope=window.MosditScope;
/* ---------- opening a saved calculation again ---------- */
/* What the user typed under root, to pass to saveCalc: {field: value}. Files are never included, and empty fields
   are left out. Keys that start with _ are free for the calculator's own state (for example which button is pressed). */
const fieldKey=e=>e.id||(e.dataset.y?e.dataset.y+'.'+e.dataset.k:e.dataset.i!=null?e.dataset.i+'.'+e.dataset.c:'');
const fieldsIn=root=>[...root.querySelectorAll('input:not([type=file]),select,textarea')].filter(fieldKey);
function formState(root){const o={};fieldsIn(root).forEach(e=>{const box=e.type==='checkbox',v=box?e.checked:e.value,d=box?e.defaultChecked:e.defaultValue||'';
  if(v!==d||(v&&!box))o[fieldKey(e)]=v});return o}
/* Called by a calculator when its screen is ready. If the user opened a saved calculation, fills the fields the same
   way typing does, and then calls after(saved, calc) for whatever is not a plain field. A text that after returns is
   added to the line at the top of the screen that says which calculation is open.
   read(): the same values that go to saveCalc. With it, what was typed and not saved waits on the screen (drafts.js), and is put
   back the same way, without calc. lose(): true when the screen holds something that is not kept, and leaving must ask. */
let opening=null;
function reopen(root,t,after,read,lose){
  const c=opening&&opening.topic===t.id?opening:null;
  if(c){opening=null;const o=JSON.parse(JSON.stringify(c.inputs));fillFields(root,o);openedNote(c,after&&after(o,c))}
  if(read)MosditDrafts.track(root,t.id,{read,lose,opened:!!c,again:route,put:o=>{fillFields(root,o);return after&&after(o)}})}
function fillFields(root,o){fieldsIn(root).forEach(e=>{const k=fieldKey(e);if(!(k in o))return;
    if(e.type==='checkbox')e.checked=!!o[k];else if(e.tagName==='SELECT'&&![...e.options].some(x=>x.value===String(o[k])))return;else e.value=o[k];
    e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})}
function openedNote(c,more){const main=$('#main'),p=document.createElement('p');p.className='unote opened';p.setAttribute('role','status');
  p.innerHTML=`<b>נפתח חישוב שמור:</b> ${esc(c.label)}, <bdi>${esc(c.value)}</bdi>. ${typeof more==='string'?esc(more):'אפשר לשנות ולשמור שוב.'}`;
  const h=main.querySelector('.lead')||main.querySelector('h1');if(h)h.after(p);else main.prepend(p)}
function openCalc(key){const c=calcs().find(x=>x.key===key);if(!c||!c.inputs)return;opening=c;
  if(location.hash==='#'+c.topic)route();else location.hash=c.topic}

/* ---------- built-in topics ---------- */
/* Categories: each has its own screen (#cat-<id>) listing its topics; each topic has its own screen. */
const CATS=[
 {id:'inst',name:'מוסדות ובעלויות',desc:'תקציב, רישוי ומסמכים, תלמידים, ספקים ותשלומים, אישורים ואחזקה.'},
 {id:'staff',name:'כוח אדם ושכר',desc:'היקפי משרה וחריגות לפי רפורמה, מערכת שעות, פרטי עובדים, ושכר ברוטו, נטו ועלות למעסיק.'},
 {id:'fin',name:'כספים ואיתנות',desc:'מודל האיתנות והכנה לביקורת, מצב הבנקים ותחזית, והלוואות.'},
 {id:'auth',name:'דיווחים לרשויות',desc:'הכנת החומר שמגישים למשרד החינוך ולרשויות אחרות.'},
 {id:'misc',name:'מחשבונים שונים',desc:'אחוזים ומע״מ, תאריכים וימי עבודה, ובדיקת מספרי זהות.'},
 {id:'mine',name:'נושאים אישיים',desc:'מחשבונים שהגדרתם בעצמכם, עם שדות ונוסחה משלך.'}
];
const T=[
 {id:'institution',cat:'inst',name:'עמוד המוסד',desc:'כל מוסד בעמוד אחד: רישוי, תקציב, שעות, הורים וספקים. העמוד מתמלא לבד ממה שהוזן במסכים האחרים.'},
 {id:'loan',cat:'fin',name:'הלוואה',desc:'החזר חודשי בשיטת שפיצר, סך ריבית ועלות כוללת.'},
 {id:'vat',cat:'misc',name:'אחוזים ומע״מ',desc:'הוספה וחילוץ מע״מ, אחוז מסכום ושינוי באחוזים.'},
 {id:'budget',cat:'inst',name:'תקציב חודשי ומיתר',desc:'תקציב כולל לחודש תחולה מקובצי MUCARIM ו-SACAL, תשלומי מיתר, ושמירה של הדוחות לפי חודש.'},
 {id:'mitar',cat:'inst',inside:'budget',name:'ניתוח תשלומי מיתר',desc:'סיכום התשלומים ממיתר לפי שנה ולפי סיווג, והתאמה לאישור 857, למאזן ולבנק.'},
 {id:'vacation',cat:'inst',also:'auth',name:'חופשות וימי פעילות',desc:'חינוך מיוחד: תכנון ההפעלה בחופשות ודוח ביצוע. חינוך טכנולוגי: ימי הזנה והסעה ועלותם.'},
 {id:'tln',cat:'inst',name:'תל״ן',desc:'שעות מעבר לתקן לפי שעות הסיום, צורך בוועדת חריגים, וסכום מרבי לגבייה מההורים.'},
 {id:'strength',cat:'fin',name:'מודל איתנות',desc:'ציון, רמה וסיכומים לפי נתוני המאזן ודוח הפעילות, לשנה האחרונה ולשנה שלפניה. אפשר לקלוט מאזן בוחן והשדות מתמלאים לבד. התוצאה היא אומדן.'},
 /* needs: the module of the license that opens the screen, when it is not a module of its own. also: a second field that lists it */
 {id:'audit',cat:'fin',also:'auth',needs:'strength',name:'הכנה לביקורת איתנות',desc:'מעלים את המסמכים לבדיקת האיתנות של משרד החינוך, ורואים מה נמצא, מה חסר, מה תקין ומה לא. כולל חישובי משרות, עלות שכר והפקדות.'},
 {id:'payments',cat:'inst',name:'תשלומים וקובץ מס״ב',desc:'כרטיסי ספקים ומוטבים, תשלומים לפי חודש, בדיקת פרטי בנק, וקובץ מס״ב לניסיון.'},
 /* org: opened by the user's role in an organization (requests.js, org-vault.js), not by the personal license */
 {id:'expenses',cat:'inst',org:true,name:'אישורים והוצאות',desc:'אישור פעילות לפני ביצוע, רישום הוצאות, אישור לתשלום, אישור פנימי לחוזים ולדיווחים, ומעקב העברות לפי מוסדות.'},
 {id:'upkeep',cat:'inst',org:true,name:'קריאות והזמנות',desc:'קריאות לאב הבית ובקשות הזמנה של ציוד, עם מעקב עד לסיום.'},
 {id:'payees',cat:'inst',org:true,name:'ספקים ומוטבים של המוסד',desc:'כרטיסי ספקים ומוטבים משותפים לאנשי המוסד, שמורים מוצפנים בשרת.'},
 {id:'team',cat:'staff',org:true,name:'עובדי המוסד',desc:'פרטי העובדים, משותפים למי שהורשה במוסד ושמורים מוצפנים בשרת.'},
 {id:'transfers',cat:'inst',org:true,name:'העברות המוסד',desc:'ההעברות לספקים ולמוטבים לפי חודש, עם היסטוריה משותפת לאנשי המוסד, שמורות מוצפנות בשרת.'},
 {id:'budgets',cat:'inst',org:true,name:'תקציבי המוסד',desc:'התקציב השנתי והפעילויות של המוסד, משותפים למי שהורשה ושמורים מוצפנים בשרת.'},
 {id:'pupils',cat:'inst',org:true,also:'auth',name:'מצבת התלמידים של המוסד',desc:'רשימת התלמידים לפי שנה, משותפת למי שהורשה במוסד ושמורה מוצפנת בשרת, עם הבדיקות וההשוואה לתקצוב.'},
 {id:'schedule',cat:'staff',org:true,name:'מערכת השעות של המוסד',desc:'מערכת השעות ותכנון המשרה, משותפים למי שהורשה במוסד ושמורים מוצפנים בשרת. מכאן מפרסמים למורים.'},
 {id:'absences',cat:'staff',org:true,name:'היעדרויות של המוסד',desc:'היעדרויות ומילוי מקום לפי מערכת השעות של המוסד, משותפים למי שהורשה ושמורים מוצפנים בשרת.'},
 {id:'forecasts',cat:'inst',org:true,also:'fin',name:'תרחישי המוסד',desc:'התרחישים לשלוש שנים של המוסד, משותפים למי שהורשה ושמורים מוצפנים בשרת.'},
 {id:'banks',cat:'fin',org:true,name:'בנקים והתחייבויות של המוסד',desc:'יתרות, מה שצפוי להיכנס ולצאת והתחייבויות, משותפים למי שהורשה במוסד ושמורים מוצפנים בשרת. בלי תנועות ובלי מספרי חשבון.'},
 {id:'fees',cat:'inst',org:true,name:'תשלומי ההורים של המוסד',desc:'חיובים, תשלומים ויתרה לכל תלמיד, משותפים למי שהורשה במוסד ושמורים מוצפנים בשרת.'},
 {id:'myschedule',cat:'staff',org:true,name:'המערכת שלי',desc:'מערכת השעות השבועית האישית של מורה. כל מורה רואה רק את עצמו.'},
 {id:'orgbudget',cat:'inst',name:'תקציב שנתי ופעילויות',desc:'תקציב שנתי למוסד לפי חלקים, ועלות של כל פעילות לפי פריטים וספקים, עם השוואה בין שנים.'},
 {id:'scenarios',cat:'inst',also:'fin',needs:'orgbudget',name:'תרחישים לשלוש שנים',desc:'מה קורה לתקציב אם יש פחות תלמידים, נפתחת כיתה או עולה השכר. מקלידים את ההנחות ומשווים בין התרחישים.'},
 {id:'monthly',cat:'inst',also:'fin',name:'דוח חודשי לבעלות',desc:'דף אחד לכל חודש: מה דורש החלטה, תקציב מול ביצוע, מצב הבנקים ומוכנות המסמכים. מתמלא לבד ממה שכבר הוזן במסכים האחרים. יש גם רשימה לסגירת חודש: מה כבר נקלט ומה חסר.'},
 {id:'cash',cat:'fin',name:'מצב הבנקים ותחזית',desc:'היתרה בכל חשבון לפי דפי הבנק, מה צפוי להיכנס ולצאת, ואומדן יתרה לסוף החודש ולסוף השנה. גם מרשם של שכירות, חוזים, ביטוחים והלוואות עם מועדי חידוש.'},
 {id:'banktrial',cat:'fin',needs:'cash',name:'מאזן מתנועות בנק',desc:'הכנסות, הוצאות ומאזן מדפי הבנק של כמה חשבונות יחד. העברה בין חשבונות של אותו גוף לא נספרת, אחרי אישור.'},
 {id:'parents',cat:'inst',name:'תשלומי הורים',desc:'חיובים, תשלומים ויתרה לכל תלמיד, כולל שיקים דחויים. השמות נשארים בדפדפן בלבד.'},
 {id:'staff',cat:'staff',name:'היקף משרה וחריגות',desc:'כמה עוד אפשר לשבץ מורה בלי לחרוג מההיקף המרבי, והרכב המשרה (פרונטלי, פרטני, שהייה) לפי טבלאות עוז לתמורה ואופק חדש.'},
 {id:'timetable',cat:'staff',name:'מערכת שעות ותכנון משרה',desc:'שיבוץ עובדים לכיתות ולשעות, תצוגה כללית, כיתתית, מוסדית ואישית, תפקידים וגמולים, ותכנון המשרה לפי הרפורמה. שמות העובדים נשארים בדפדפן בלבד.'},
 {id:'absence',cat:'staff',needs:'timetable',name:'היעדרויות ומילוי מקום',desc:'מי חסר היום, מי פנוי להחליף לפי מערכת השעות, וסיכום שעות חודשי לשכר. נשמר בדפדפן בלבד.'},
 {id:'ofek',cat:'staff',name:'אופק חדש: פרופיל ודרגות',desc:'משקל הפרופיל של המוסד היום ולפי תכנון, תנאי הקידום בדרגה, והכנת הקובץ לקביעת דרגה למורה שמצטרף.'},
 {id:'people',cat:'staff',name:'פרטי עובדים והודעה לעובד',desc:'פרטים אישיים, דירוג, פנסיה וקרן השתלמות, הפרשות לפי סוג המשרה, והודעה לעובד על תנאי העבודה להורדה. מוצפן ונשמר בדפדפן בלבד.'},
 {id:'salary',cat:'staff',name:'שכר ברוטו, נטו ועלות',desc:'מברוטו לנטו ולעלות השכר למעסיק, ומילוי אחוזי ההפרשות לפי סוג המשרה.'},
 {id:'funds',cat:'staff',also:'fin',name:'מעקב הפקדות לקופות',desc:'לכל קופה ולכל חודש: מה דווח, מה הופקד, מה נקלט ומה חזר לתיקון, עם סימון איחורים. מעקב בלבד, בלי פרטי עובדים.'},
 {id:'docs',cat:'inst',also:'auth',name:'מסמכים, רישוי ומוכנות',desc:'אילו מסמכים יש לכל מוסד ועד מתי הם בתוקף, מה חסר לפי נוהל הרישוי, ומד מוכנות להשוואה בין המוסדות. כולל תיק עמותה: אסיפה, פרוטוקולים והדיווח לרשם העמותות.'},
 {id:'cohort',cat:'inst',name:'שנתונים לפי שכבה',desc:'שנת הלידה של כל שכבה, מגן טרום חובה ועד יד, לפי שנת הלימודים.'},
 {id:'students',cat:'inst',also:'auth',name:'מצבת תלמידים ותקצוב',desc:'קליטת המצבת מאקסל או בהקלדה, השוואה למספר התלמידים שמשרד החינוך מתקצב, רשימת העדכונים לדיווח, ומעקב אחרי הצהרות בריאות ומסמכים שחסרים. פרטי התלמידים נשארים בדף בלבד.'},
 {id:'ids',cat:'misc',name:'בדיקת מספרי זהות, חברה ועמותה',desc:'בדיקת ספרת ביקורת למספר זהות, ח״פ וע״ר. אותה בדיקה רצה בכל שדה במערכת שמזינים בו מספר כזה.'},
 {id:'dates',cat:'misc',name:'תאריכים וימי עבודה',desc:'הפרש בין תאריכים, ימי עבודה (א׳–ה׳) והוספת ימים לתאריך.'}
];
const allTopics=()=>T.concat(topicsCustom().map(t=>({id:'t-'+t.key,cat:'mine',name:t.name,desc:t.desc||'נושא מותאם אישית',custom:t})));
const version=()=>((window.MOSDIT_VERSIONS||[])[0]||{v:''}).v;
async function activity(m){
  m.innerHTML=`<h1>היסטוריה</h1><p class="lead">מה נעשה בחשבון שלך באתר, עם תאריך ושעה.</p><div id="jobs"></div><div id="alog"><p class="note">טוען…</p></div>`;
  if(MosditAuth.isAdmin())MosditJobs.panel($('#jobs'));
  let rows=[];try{rows=await Backend.logList(300)}catch(e){$('#alog').innerHTML='<div class="empty">אי אפשר לטעון את היומן. רעננו את הדף ונסו שוב.</div>';return}
  const el=document.getElementById('alog');if(!el)return;
  el.innerHTML=rows.length?Trail.table(rows):'<div class="empty">עוד אין פעולות ביומן.</div>'}
function versions(m){const V=window.MOSDIT_VERSIONS||[];
  m.innerHTML=`<h1>גרסאות המערכת</h1><p class="lead">הגרסה הנוכחית: ${esc(version())}. ${V.length} גרסאות, ${V.reduce((s,x)=>s+x.items.length,0)} שינויים. מספר גרסה: ראשי.תוספת.תיקון.</p>`+
  V.map(x=>`<div class="sec panel"><h2>גרסה ${esc(x.v)} <small class="note">${esc(x.date)}</small></h2><ul class="vlist">${x.items.map(i=>`<li>${esc(i)}</li>`).join('')}</ul></div>`).join('')}
/* Topics outside the user's license are not listed. A screen with tabs opens if the license has any of them. */
const Lic=window.MosditLicense,View=window.MosditMenu;
const allowed=t=>t.org?MosditRequests.has(t.id)||MosditShared.has(t.id):Lic.has(t.needs||t.id)||T.some(x=>x.inside===t.id&&Lic.has(x.id));
const catTopics=id=>allTopics().filter(t=>(t.cat===id||t.also===id)&&!t.inside&&allowed(t));
const cats=()=>CATS.filter(k=>k.id==='mine'?Lic.has('custom'):catTopics(k.id).length);
/* What the user chose to see, out of what is allowed (menuview.js). own: the two fields under the line in the menu.
   The open field and the open topic are always listed, so the menu shows where one is. */
const ownField=k=>k.id==='misc'||k.id==='mine';
const seenCats=open=>{const l=cats().filter(k=>!View.fieldOff(k.id)||k.id===open);return [...View.arrange(l.filter(k=>!ownField(k)),'#main'),...View.arrange(l.filter(ownField),'#own')]};
const seenTopics=(id,open)=>View.arrange(catTopics(id).filter(t=>!View.off(t.id)||t.id===open),id);
const topicById=id=>allTopics().find(t=>t.id===id);

/* The side menu: the fields of work, and the topics of the open field only. On a phone it opens from a button. */
const ICONS={inst:'M4 21V8l8-5 8 5v13M9 21v-6h6v6',staff:'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-3.9 3.1-7 7-7s7 3.1 7 7M17 3.5a4 4 0 0 1 0 7.5M22 21c0-3-1.8-5.5-4.5-6.5',fin:'M4 20V10M10 20V4M16 20v-7M21 20H3',auth:'M6 3h9l4 4v14H6zM9 12h7M9 16h7',misc:'M5 3h14v18H5zM8 7h8M8 12h2M14 12h2M8 16h2M14 16h2',mine:'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',account:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  /* the last rows. Apart from the fields, because a topic may have the same name as a field */
  rows:{rules:'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7',info:'M12 6C10 4.6 7.5 4 4 4v14c3.5 0 6 .6 8 2 2-1.4 4.5-2 8-2V4c-3.5 0-6 .6-8 2zM12 6v14',calendar:'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M9 15.500l2 2 4-4',help:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.500a2.5 2.5 0 1 1 3.7 2.200c-.8.4-1.2 1-1.2 1.800M12 16.900v.1',
    'new-year':'M2 9l10-5 10 5-10 5zM6 11.500V16c0 1.6 2.7 3 6 3s6-1.4 6-3v-4.500M22 9v6',demo:'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',members:'M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM3 21c0-3.9 3.1-7 7-7 1.4 0 2.7.4 3.8 1.100M18 14v6M15 17h6',
    'org-move':'M12 15V4M7.5 8.5 12 4l4.5 4.500M4 15v5h16v-5',license:'M12 14a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM8.5 13 7 21l5-2.5 5 2.5-1.5-8',menu:'M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    activity:'M3.5 12A8.5 8.5 0 1 0 6 6L3.5 8.500M3.5 4v4.500H8M12 7.500V12l3 2',out:'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h9'},
  /* one for each topic of T. A topic of an institution that is the shared side of another one has the same picture (SAME) */
  topics:{institution:'M3 21h18M5 21V5h9v16M14 10h5v11M8 9h3M8 13h3M8 17h3',loan:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15 9l-6 6M9.500 9.500v.1M14.500 14.500v.1',vat:'M19 5 5 19M7 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM17 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
    budget:'M11 4a8.500 8.500 0 1 0 9 9h-9zM15 3.500A7 7 0 0 1 20.500 9H15z',vacation:'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400',tln:'M20.500 12A8.500 8.500 0 1 0 12 20.500M12 7.500V12l3 2M18 15v6M15 18h6',
    strength:'M12 3l8 3v6c0 4.500-3.200 7.700-8 9-4.800-1.300-8-4.500-8-9V6zM8.500 12l2.500 2.500 4.500-5',audit:'M19 10V7l-4-4H5v18h6M15 3v4h4M16 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18.200 18.200 21 21',payments:'M3 6h18v13H3zM3 10h18M7 15h4',
    expenses:'M5 3h14v18l-2.300-1.500L14.300 21 12 19.500 9.700 21l-2.400-1.500L5 21zM9 10.500l2 2 4-4',upkeep:'M20 6.500 16.500 10 14 7.500 17.500 4A5 5 0 0 0 11 10L4 17l3 3 7-7a5 5 0 0 0 6-6.500z',payees:'M3 5h18v14H3zM9 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5.500 16c.5-1.800 1.800-2.500 3.500-2.500s3 .7 3.500 2.500M15.500 10H18M15.500 14H18',
    transfers:'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4',myschedule:'M4 5h16v16H4zM8 3v4M16 3v4M12 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8.500 18c.3-2 1.700-3 3.500-3s3.200 1 3.500 3',orgbudget:'M4 4h16v16H4zM4 9h16M10 9v11M13 13h4M13 16.500h4',scenarios:'M4 12h16M9 12c4 0 4-6 8-6h3M9 12c4 0 4 6 8 6h3',
    monthly:'M6 3h12v18H6zM9.500 17v-3M12 17V9M14.500 17v-5',cash:'M3 9l9-5 9 5zM5 9v8M10 9v8M14 9v8M19 9v8M3 20h18',banktrial:'M12 4v16M8 20h8M5 7h14M5 7l-3 6a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z',parents:'M8 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-4 2-7 5-7s5 3 5 7M17.500 13.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM15.500 16.500c.6-.4 1.200-.5 2-.5 2 0 3.500 1.500 3.500 4',
    staff:'M4 18a9 9 0 1 1 16 0zM12 14l3.500-5',timetable:'M4 5h16v15H4zM4 10h16M4 15h16M9.300 5v15M14.700 5v15',absence:'M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM3 21c0-3.900 3.100-7 7-7 1.400 0 2.700.4 3.800 1.100M16 16l4 4M20 16l-4 4',ofek:'M3 20h5v-5h5v-5h5V5h3',people:'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 21c0-3.900 3.100-7 7-7s7 3.100 7 7',
    salary:'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6.500 12v.1M17.500 12v.1',funds:'M3 12a9 9 0 0 1 18 0zM12 12v6.500a2 2 0 0 1-4 0M12 3V2',docs:'M3 6h6l2 2.500h10V19H3zM9 13.500l2 2 4-4',cohort:'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M8 14h3M8 17.500h6',
    students:'M12 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM7 20c0-4 2-6.500 5-6.500s5 2.500 5 6.500M4.500 12a2 2 0 1 1 0-4M2 18c0-2 .8-3.500 2-4M19.500 12a2 2 0 1 0 0-4M22 18c0-2-.8-3.500-2-4',ids:'M9 4 7 20M17 4l-2 16M4 9h16M4 15h16',dates:'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M8 15.500h8M13.500 13l2.500 2.500-2.500 2.500',
    'new-topic':'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',own:'M5 3h14v18H5zM8.500 8h7M12 11.500v5M9.500 14h5'}};
const SAME={team:'people',budgets:'orgbudget',pupils:'students',schedule:'timetable',absences:'absence',forecasts:'scenarios',banks:'cash',fees:'parents'};
const topicIcon=id=>icon(Object.hasOwn(ICONS.topics,SAME[id]||id)?ICONS.topics[SAME[id]||id]:ICONS.topics.own);   // own: a topic that the user made
/* The mark of the home screen: four parts that meet around one point. Filled, and not a line drawing as the others */
const HOME=n=>`<svg class="hub" width="${n}" height="${n}" viewBox="0 0 24 24" aria-hidden="true"><path d="M13.1 17.6V19.2A2.8 2.8 0 0 0 15.9 22H19.2A2.8 2.8 0 0 0 22 19.2V15.9A2.8 2.8 0 0 0 19.2 13.1H17.6A5.7 5.7 0 0 1 13.1 17.6zM10.9 17.6V19.2A2.8 2.8 0 0 1 8.1 22H4.8A2.8 2.8 0 0 1 2 19.2V15.9A2.8 2.8 0 0 1 4.8 13.1H6.4A5.7 5.7 0 0 0 10.9 17.6zM13.1 6.4V4.8A2.8 2.8 0 0 1 15.9 2H19.2A2.8 2.8 0 0 1 22 4.8V8.1A2.8 2.8 0 0 1 19.2 10.9H17.6A5.7 5.7 0 0 0 13.1 6.4zM10.9 6.4V4.8A2.8 2.8 0 0 0 8.1 2H4.8A2.8 2.8 0 0 0 2 4.8V8.1A2.8 2.8 0 0 0 4.8 10.9H6.4A5.7 5.7 0 0 1 10.9 6.4z"/><circle cx="12" cy="12" r="3.2"/></svg>`;
const icon=d=>`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
function renderNav(){
  const cur=location.hash.slice(1)||'dashboard',at=topicById(cur),inside=at&&at.inside?topicById(at.inside):at;
  const now=id=>cur===id||inside&&inside.id===id?'aria-current="page"':'';
  const open=inside?inside.cat:cur.startsWith('cat-')?cur.slice(4):/^(new-topic$|edit-)/.test(cur)?'mine':'';
  const main=(k,id,name)=>`<a class="field${open&&open===k?' open':''}" href="#${id}" ${now(id)}>${k==='dashboard'?HOME(21):icon(ICONS[k])}${name}</a>`;
  const a=(id,name)=>`<a class="sub tp" href="#${esc(id)}" ${now(id)}>${topicIcon(id)}${esc(name)}</a>`,row=(id,name)=>`<a class="sub pic" href="#${id}" ${now(id)}>${icon(ICONS.rows[id])}${esc(name)}</a>`;
  const field=k=>main(k.id,'cat-'+k.id,esc(k.name))+(open===k.id?seenTopics(k.id,inside&&inside.id).map(t=>a(t.id,t.name)).join('')+(k.id==='mine'?a('new-topic','נושא חדש'):''):'');
  const list=seenCats(open),own=ownField;
  Scope.draw();
  $('#nav').innerHTML=main('dashboard','dashboard','<bdi lang="en">Center</bdi>')+list.filter(k=>!own(k)).map(field).join('')+'<hr>'+list.filter(own).map(field).join('')+(list.some(own)?'<hr>':'')+View.nav(a)+
    MosditInfo.nav(row)+row('new-year','פתיחת שנת לימודים')+MosditDemo.link('sub pic',icon(ICONS.rows.demo))+(MosditMembers.has()?row('members',MosditAuth.isAdmin()?'בעלויות, מוסדות והרשאות':'אנשי המוסד והרשאות'):'')+(MosditShared.moves().length?row('org-move','העברה מהדפדפן לשרת'):'')+(MosditAuth.isAdmin()?'':row('license','הרישיון והמוסדות שלי'))+row('menu','התאמת התפריט')+main('account','account','חשבון ואבטחה')+`<div class="onphone">${row('activity','היסטוריה')}<hr><button class="btn g" type="button" id="navOut">${icon(ICONS.rows.out)}יציאה</button></div><a class="ver" href="#versions" ${now('versions')}>${version()?'גרסה '+esc(version()):'גרסאות המערכת'}</a>`;
}
const menu=on=>{document.body.classList.toggle('menu',on);$('#menuBtn').setAttribute('aria-expanded',on)};
$('#menuBtn').onclick=()=>{menu(!document.body.classList.contains('menu'));scrollTo(0,0)};
$('#nav').addEventListener('click',e=>{const out=e.target.closest('#navOut');if(out||e.target.closest('a'))menu(false);if(out)$('#logout').click()});
/* On a phone the top bar takes two rows. Scrolling down leaves only the row of the logo and the menu; scrolling up,
   or moving into the bar, brings the rest back. The bar is clipped and not resized, so the page under it never jumps. */
(()=>{const bar=document.querySelector('.top'),cls=on=>bar.classList.toggle('slim',on);let last=0,turn=0,down=false;
  addEventListener('scroll',()=>{const y=Math.max(0,scrollY),d=y>last;
    if(y!==last&&d!==down){down=d;turn=last}
    last=y;
    if(y<=bar.offsetHeight||bar.contains(document.activeElement))return cls(false);
    if(Math.abs(y-turn)>24){const b=$('#menuBtn');bar.style.setProperty('--row1',b.offsetTop+b.offsetHeight+8+'px');cls(down)}},{passive:true});
  bar.addEventListener('focusin',()=>cls(false))})();
/* Firefox and Safari on a computer show a month field as plain text: 9/2026, 09.2026 and 2026-9 all become 2026-09 */
document.addEventListener('change',e=>{const x=e.target;if(x.getAttribute('type')!=='month'||x.type==='month')return;
  const v=x.value.trim(),r=/^(\d{1,2})[./-](\d{4})$/.exec(v),l=/^(\d{4})[./-](\d{1,2})$/.exec(v),y=r?r[2]:l&&l[1],n=r?+r[1]:l&&+l[2];
  if(y&&n>0&&n<13)x.value=y+'-'+String(n).padStart(2,'0')},true);
/* a screen reader hears the result once the person stops typing, and only when it changed */
let sayT=0,said='';
const sayResult=()=>{clearTimeout(sayT);sayT=setTimeout(()=>{const r=$('#main .res'),b=r&&r.querySelector('.big'),l=r&&r.querySelector('.lab');if(!b)return;
  const v=(l?l.textContent.trim()+': ':'')+b.textContent.trim();if(v===said||/(^|: )—?$/.test(v))return;said=v;$('#say').textContent=v},900)};
for(const k of ['input','click'])document.addEventListener(k,e=>{if(e.target.closest&&e.target.closest('#main'))sayResult()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('menu')){menu(false);$('#menuBtn').focus()}});

/* ---------- dashboard ---------- */
const Tasks=window.MosditTasks,openTasks=new Set();let holdBy='',taskTab='',tabsOpen=false; // whose tasks alone are shown: a code of who holds them up. taskTab: the open tab, by its id, and '' before the first drawing. tabsOpen: the tabs are being arranged
/* The tabs in the box of the first screen, in the default order. The three lists of tasks are always there, so a task never disappears.
   The others are there only if the user added them, and then they are not also in their usual place on the page (M-239) */
const BOX=[{id:'mail',name:'מה מחכה לי',core:true},{id:'self',name:'המשימות שלי',core:true},{id:'ext',name:'גופים אחרים',core:true},
  {id:'dates',name:'מועדים קרובים',desc:'המועדים שפורסמו ל-30 הימים הקרובים'},{id:'attn',name:'דורש טיפול',desc:'הרשימה שמופיעה בראש המסך תעבור לכאן'},{id:'calcs',name:'חישובים שמורים',desc:'החישובים האחרונים, במקום בתחתית המסך'},{id:'support',name:'פניות',desc:'פניות למנהל המערכת והתשובות להן'}];
const dayNow=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
function taskWin(){const T=tasks();if(holdBy&&!T.some(t=>Tasks.held(t,holdBy)))holdBy='';
  const extra=t=>t?{st:t.st,wait:t.wait,by:t.by,inst:t.inst,amuta:t.amuta,rep:t.rep,from:t.from,last:t.last}:{},shown=l=>holdBy?l.filter(t=>Tasks.held(t,holdBy)):l;
  const std=STD_TASKS.map((n,i)=>{const k='std-'+i,x=T.find(t=>t.key===k);return {key:k,name:n,done:!!(x&&x.done),due:x?x.due||'':'',src:'ext',std:true,...extra(x)}});
  const pick=src=>T.filter(t=>!t.key.startsWith('std-')&&(t.src||'self')===src).map(t=>({key:t.key,name:t.name,done:!!t.done,due:t.due||'',src,...extra(t)}));
  const li=x=>`<li class="${x.done?'done':''}"><label class="check"><input type="checkbox" data-tk="${esc(x.key)}" data-tn="${esc(x.name)}" data-src="${x.src}" ${x.done?'checked':''}><span>${esc(x.name)}</span></label><input type="date" class="due" data-td="${esc(x.key)}" data-tn="${esc(x.name)}" data-src="${x.src}" value="${esc(x.due)}" aria-label="תאריך יעד ל${esc(x.name)}">${x.std?'':`<button class="x" data-tdel="${esc(x.key)}" data-ask="${esc(x.name)}" aria-label="מחיקת ${esc(x.name)}">×</button>`}${x.done?'':MosditReminders.button({id:x.key,title:x.name,from:x.due,repeat:Tasks.repOf(x),first:x.from},'link')}${Tasks.details(x,openTasks.has(x.key),dayNow())}</li>`;
  const L={mail:pick('mail'),self:pick('self'),ext:std.concat(pick('ext'))},open=l=>l.filter(x=>!x.done).length,B=View.tabs(BOX);
  if(!B.some(b=>b.id===taskTab))taskTab=View.tabsChosen()?B[0].id:!open(L.mail)&&open(L.self)?'self':'mail';   // nothing waits from the mail: my own tasks. Whoever chose an order gets the first one
  if(holdBy&&!(L[taskTab]&&shown(L[taskTab]).length))taskTab=(B.find(b=>L[b.id]&&shown(L[b.id]).length)||{id:'mail'}).id;   // the filter opens the tab that has something in it
  const win=(title,note,list,src,ph)=>{
    return `<section class="panel win" id="win-${src}" aria-label="${title}"><h2>${title} <small class="note">${open(list)} פתוחות</small></h2>${note?`<p class="note">${note}</p>`:''}<ul class="tlist">${shown(list).map(li).join('')||'<li class="note">אין משימות.</li>'}</ul><form class="tadd" data-src="${src}"><input placeholder="${ph}" aria-label="${ph}" maxlength="200"><button class="btn g" type="submit">הוספה</button></form></section>`};
  const more=(b,inner)=>`<section class="panel win" id="win-${b.id}" aria-label="${b.name}"><h2>${b.name}</h2>${inner}</section>`;
  const of={mail:()=>win('מה מחכה לי במייל','<a href="#mailin" data-mailin>הוספה ממייל, מ-PDF או מטקסט</a>. המועד והמוסד מזוהים, ואתם מאשרים.',L.mail,'mail','משימה מהמייל'),
    self:()=>win('משימות שקבעתי לעצמי','',L.self,'self','משימה חדשה'),ext:()=>win('משימות מול גופים אחרים','משרד החינוך, רואה החשבון, הביקורת ועוד.',L.ext,'ext','משימה מול גוף אחר'),
    attn:b=>more(b,'<div id="attn"></div>'),calcs:b=>more(b,histList(calcs(),true,12)),dates:b=>more(b,'<div data-dates><p class="note">אין מועדים קרובים.</p><a href="#calendar">לכל המועדים</a></div>'),support:b=>more(b,'<div data-support><p class="note" role="status">טוען…</p></div>')};
  return Tasks.summary(T,dayNow(),holdBy)+`<div class="wins"><div class="tabrow"><div class="ttabs${B.length>3?' many':''}" role="tablist" aria-label="הכרטיסיות במסך הבית">${B.map((b,i)=>`<button type="button" role="tab" id="wt-${i}" data-box="${b.id}" aria-controls="win-${b.id}">${b.name} <span class="n"${L[b.id]?'':' hidden'}>${L[b.id]?open(L[b.id])+'<span class="vh"> פתוחות</span>':''}</span></button>`).join('')}</div><button type="button" class="tedit" id="tabsEdit" aria-label="עריכה: הוספה וסידור של כרטיסיות" aria-expanded="${tabsOpen}" aria-controls="tabsBox">${icon(ICONS.rows.menu)}<span aria-hidden="true">עריכה</span></button></div><div id="tabsBox"${tabsOpen?'':' hidden'}></div><div class="wswipe">${B.map(b=>of[b.id](b)).join('')}</div></div>`}
/* the fields of work and the last calculations, under the tasks. On a phone each is one line that opens with a tap, and what is open stays open
   when the page is drawn again: openTasks */
const PHONE=matchMedia('(max-width:640px)');
function areas(){const cs=calcs().filter(Scope.fits),n=Math.min(cs.length,12),
  part=(id,name,head,count,inner,open)=>PHONE.matches?`<details class="fold" data-tmore="fold-${esc(id)}"${open||openTasks.has('fold-'+id)?' open':''}><summary><h2>${id==='calcs'?'':icon(ICONS[id])}${esc(name)}</h2><small>${count}</small></summary>${inner}</details>`:`<div class="sec"><h2>${head}</h2>${inner}</div>`;
  return seenCats().map(k=>{const l=seenTopics(k.id);return part(k.id,k.name,`<a class="catlink" href="#cat-${esc(k.id)}">${icon(ICONS[k.id])}${esc(k.name)}</a>`,l.length?l.length===1?'מסך אחד':l.length+' מסכים':'',`<div class="grid">${drawers(l,cs)}${k.id==='mine'?'<a class="drawer add" href="#new-topic"><h3>+ נושא חדש</h3><small>מחשבון עם שדות ונוסחה משלך</small></a>':''}</div>`)}).join('')+View.foot()
    +(boxed('calcs')?'':part('calcs','חישובים אחרונים','חישובים אחרונים',n?n===1?'חישוב אחד':n+' חישובים':'אין חישובים',histList(calcs(),true,12),MosditShared.calc.missing()))}
PHONE.addEventListener('change',()=>{const b=$('#areas');if(b)b.innerHTML=areas()});
function dashboard(m){
  const cs=calcs().filter(Scope.fits),tp=allTopics().filter(t=>allowed(t)&&!View.topicOff(t.id));
  const wk=cs.filter(c=>c.ts>Date.now()-7*864e5).length;
  m.innerHTML=`<h1 class="home">${HOME(34)}<bdi lang="en">Center</bdi></h1><p class="lead">מצב המוסד, מה דורש טיפול והמשימות, במקום אחד.</p><div id="over"></div>
  <div class="strip">${[[tp.length,'נושאים'],[cs.length,'חישובים<i> שמורים</i>'],[wk,'<i>נשמרו </i>השבוע'],[cs[0]?esc(new Date(cs[0].ts).toLocaleDateString('he-IL',{day:'numeric',month:'numeric',year:'2-digit'})):'—','שמירה<i> אחרונה</i>']].map(([v,n])=>`<div><b>${v}</b> <span>${n}</span></div>`).join('')}</div>
  ${boxed('attn')?'':'<div id="attn"></div>'}<div id="steps"></div>
  <div class="dtop">${taskWin()}</div><p class="note">יש לך קובץ ולא ברור לאן הוא שייך? <a href="#file-drop">קליטת קבצים</a>. לכל המסכים נכנסים מהתפריט, או מהכרטיסים שכאן.</p>
  <div id="areas">${areas()}</div>`;
  const w=m.querySelector('.wins'),ids=View.tabs(BOX).map(b=>b.id);
  if(boxed('calcs'))boxCount('calcs',cs.length,'שמורים');
  Tasks.tabs(w,ids.indexOf(taskTab),i=>{taskTab=ids[i];if(taskTab==='support')MosditLater.run(()=>{const b=w.isConnected&&w.querySelector('[data-support]');if(b)MosditSupport.brief(b,k=>boxCount('support',k,'פתוחות'))},()=>{})});dashWait(m);
  $('#tabsEdit').onclick=()=>{tabsOpen=!tabsOpen;tabsDraw(m);if(tabsOpen)$('#tabsBox').scrollIntoView({block:'nearest'})};if(tabsOpen)tabsDraw(m);
}
const boxed=id=>View.tabs(BOX).some(b=>b.id===id);
/* the number on a tab that is filled later than the page. k: null when it is not known */
function boxCount(id,k,word){const n=document.querySelector(`#main .ttabs [data-box="${id}"] .n`);if(!n)return;n.hidden=k==null;n.innerHTML=k==null?'':`${k}<span class="vh"> ${word}</span>`;const t=n.parentNode;if(t.getAttribute('aria-selected')==='true')Tasks.inSight(t)}
/* adding tabs and changing their order: the screen of it is in hometabs.js, and it is downloaded when it is opened. Every change is saved and drawn at once */
function tabsDraw(m,focus){const b=$('#tabsEdit'),box=$('#tabsBox');b.setAttribute('aria-expanded',tabsOpen);box.hidden=!tabsOpen;if(!tabsOpen){box.innerHTML='';return}
  /* also when the page itself is from an older release, and has no tag for that file */
  const failed=()=>{if(box.isConnected)box.innerHTML='<div class="empty" role="alert">העריכה לא נטענה. רעננו את הדף ונסו שוב.</div>'};
  MosditLater.open('hometabs',()=>{if(!box.isConnected||!tabsOpen)return;if(!window.MosditHomeTabs)return failed();MosditHomeTabs.draw(box,{all:BOX,shown:View.tabs(BOX).map(x=>x.id),chosen:View.tabsChosen(),kept:View.kept(),focus,
    save(ids,to,say){View.setTabs(ids,BOX);const y=box.getBoundingClientRect().top;dashboard(m);const now=$('#tabsBox');scrollBy({top:now.getBoundingClientRect().top-y,behavior:'instant'});tabsDraw(m,to);$('#say').textContent=say},
    close(){tabsOpen=false;tabsDraw(m);$('#tabsEdit').focus({preventScroll:true})}})},failed)}
function dashWait(m){let drawn=false;const box=()=>!drawn&&m.isConnected&&m.querySelector('#attn');
  if(!MosditLater.done)box().innerHTML='<p class="note" role="status">בודק מה דורש טיפול…</p>';
  const ask=()=>MosditLater.run(()=>{const b=box();if(!b)return;drawn=true;b.innerHTML='';dashLater(m)},()=>{const a=box(),b=a&&(a.closest('.win')?m.querySelector('#steps'):a);if(!b)return; // not inside a tab, where it may be out of sight
    b.innerHTML=`<div class="empty" role="alert">חלק מהמסך הראשי לא נטען, ולכן לא נבדק מה דורש טיפול. ${NOT_LOADED}</div>`;b.querySelector('button').onclick=()=>again(ask)});
  ask()}
/* the parts of the dashboard that come from files that load later. They are added when they come, so the dashboard does not wait */
function dashLater(m){
  MosditOverview.show(m.querySelector('#over'),{open:id=>{const t=topicById(id);return allowed(t)&&(!View.topicOff(id)||View.hot(id))},items:rows(),tasks:tasks()});
  MosditAttention.show(m.querySelector('#attn'),{topics:allTopics().filter(t=>!t.custom&&allowed(t)).map(t=>({id:t.id,name:t.name})),off:View.topicOff,items:rows(),tasks:tasks(),boxed:boxed('attn'),count:k=>boxCount('attn',k,'עניינים')});
  MosditSteps.show(m.querySelector('#steps'),{may:id=>{const t=topicById(id);return !t||allowed(t)&&!View.topicOff(id)},items:rows(),toast});
  window.MosditErrors.notice(m.querySelector('.dtop'));
  if(allowed(topicById('cash'))&&(!View.topicOff('cash')||View.hot('cash')))MosditBankCard.show(m.querySelector('.wins'),H());
}
function drawers(tp,cs){return tp.map(t=>{const mine=cs.filter(c=>c.topic===t.id);const l=mine[0];
    return `<a class="drawer" href="#${esc(t.id)}"><h3>${topicIcon(t.id)}${esc(t.name)}</h3>${l?`<div class="v">${esc(l.value)}</div><small>${esc(l.label)}</small>`:`<small>${esc(t.desc)}</small>`}${mine.length?`<small>${mine.length===1?'חישוב שמור אחד':mine.length+' חישובים שמורים'}</small>`:''}</a>`}).join('')}
function catPage(m,k){const cs=calcs().filter(Scope.fits);
  m.innerHTML=`<h1>${esc(k.name)}</h1><p class="lead">${esc(k.desc)}</p><h2 class="vh">נושאים</h2><div class="grid">${drawers(seenTopics(k.id),cs)}${k.id==='mine'?'<a class="drawer add" href="#new-topic"><h3>+ נושא חדש</h3><small>מחשבון עם שדות ונוסחה משלך</small></a>':''}</div>${View.foot(k.id)}
  <div class="sec"><h2>חישובים אחרונים בקטגוריה</h2>${histList(calcs().filter(c=>{const t=topicById(c.topic);return t&&t.cat===k.id}),true,12)}</div>`}
/* Only what belongs to the body and year chosen in the top bar, and a line that says how many others there are. */
function histList(all,showTopic,limit,none){
  const fit=all.filter(Scope.fits),list=limit?fit.slice(0,limit):fit,n=all.length-fit.length;
  const rest=n?`<p class="note">${n===1?'חישוב אחד לא מוצג':n+' חישובים לא מוצגים'}, לפי הבחירה של הגוף והשנה בראש המסך. <button class="link" type="button" data-scope-all>הצגת הכול</button></p>`:'';
  const miss=MosditShared.calc.missing()?'<p class="warnline">החישובים ששמורים למוסד לא נטענו. כדי לראות אותם, רעננו את הדף.</p>':'';
  if(!list.length)return miss+(n?'<div class="empty">אין חישובים שמורים לבחירה הזו.</div>':`<div class="empty">${none||'עוד לא נשמרו חישובים. פתחו נושא ולחצו „שמור בתיק”.'}</div>`)+rest;
  return miss+'<ul class="hist">'+list.map(c=>{const t=topicById(c.topic);const op=c.inputs&&t;return `<li><div class="t"${op?` data-open="${esc(c.key)}"`:''}>${esc(c.label)}<small>${showTopic&&t?esc(t.name)+' · ':''}${esc(new Date(c.ts).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'}))}${c.detail?' · '+esc(c.detail):''}${op?'':' · נשמרה רק התוצאה, בלי הנתונים לפתיחה'}</small><small>${c.org?esc(['משותף לאנשי '+c.orgName,Scope.label({year:c.year})].filter(Boolean).join(' · ')):`${esc(Scope.label(c)||'ללא שיוך')} <button class="link" type="button" data-assign="${esc(c.key)}" aria-label="שינוי השיוך: ${esc(c.label)}">שינוי</button>`}</small></div><span class="v">${esc(c.value)}</span>${op?`<button class="btn g" type="button" data-open="${esc(c.key)}" aria-label="פתיחה: ${esc(c.label)}">פתיחה</button>`:''}${c.org&&!c.can?'':`<button class="x" data-del="${esc(c.key)}" data-ask="${esc(c.label)}"${c.org?` data-askq="${esc('למחוק לכל אנשי '+c.orgName+'?')}"`:''} aria-label="מחיקת ${esc(c.label)}">×</button>`}</li>`}).join('')+'</ul>'+rest;
}
function topicHead(t){if(t.sub)return '';return `<h1>${esc(t.name)}</h1><p class="lead">${esc(t.desc)}</p>${Lic.own(t.id)||!MosditShared.calc.has(t.id)?'':`<p class="note" data-orgcalc>${esc(MosditOrgSave.note(t.id))}</p>`}${MosditValidity.notice(t.id)}`}
const topicList=id=>{const n=MosditShared.calc.cut(id);return histList(calcs().filter(c=>c.topic===id),false,0,'עוד לא נשמרו חישובים בנושא הזה.')+(n?`<p class="note">כאן ${n} החישובים האחרונים של כל מוסד. לישנים יותר, מוחקים חישובים שכבר לא צריך.</p>`:'')};
function topicHist(t){return `<div class="sec"><h2>שמורים בנושא</h2><div id="hist" data-t="${esc(t.id)}">${topicList(t.id)}</div></div>`}
/* A screen that is drawn again keeps the keyboard focus: on the same control, or on the screen itself if it is gone. */
function refresh(){const a=document.activeElement,inMain=!!(a&&a.closest&&a.closest('#main')),d=a&&a.dataset||{},f=a&&a.closest&&a.closest('.tadd');
  redraw();
  if(!inMain||a.isConnected)return;
  const same=d.tf?`[data-tk2="${CSS.escape(d.tk2)}"][data-tf="${d.tf}"]`:d.hold!=null?`[data-hold="${d.hold}"]`:d.tk?`[data-tk="${CSS.escape(d.tk)}"]`:d.tundo?`[data-tk="${CSS.escape(d.tundo)}"]`:d.td?`[data-td="${CSS.escape(d.td)}"]`:f?`.tadd[data-src="${CSS.escape(f.dataset.src)}"] input`:'';
  const e=(same&&$('#main '+same))||$('#main');e.focus({preventScroll:true});if(d.tundo)e.scrollIntoView({block:'nearest'})} // the task went back to its old date, and to another place in the list
function redraw(){renderNav();const id=location.hash.slice(1)||'dashboard';if(id==='dashboard')return dashboard($('#main'));if(id.startsWith('cat-')){const k=CATS.find(x=>'cat-'+x.id===id);if(k&&cats().includes(k))return catPage($('#main'),k)}const h=$('#hist');if(h)h.innerHTML=topicList(h.dataset.t)}

/* ---------- routing ---------- */
/* What every calculator gets. The part that reads files is in readfile.js. add: put() for a new row, and its key (the first one, when the same row was sent twice) */
let files=null;const F=()=>files||(window.MosditReadFile?files=MosditReadFile({num,nf0}):{});
const H=()=>({...F(),fillFields,esc,num,round,nf,nf0,ils,ils0,toast,saveCalc,topicHead,topicHist,formState,reopen,opens:id=>!!(opening&&opening.topic===id),topic:topicById,put,del,add:async o=>await putNew(o)&&(made?made.key:o.key),items:kind=>kind==='calc'?calcs():rows().filter(x=>x.kind===kind),own:kind=>S.items.filter(x=>x.kind===kind)});
window.MosditDrafts.init({formState,fieldKey,route,toast});MosditLater.when(()=>{MosditDocs.init(H());MosditNewYear.init(H());const v=$('#nav .ver');if(v)v.textContent='גרסה '+version();MosditFiles.init(H())});
/* Screens whose code is all in the files that load first. Every other screen waits for the files that load later */
const AT_ONCE=['dashboard','support','license'],atOnce=id=>AT_ONCE.includes(id)||id.startsWith('cat-')||MosditInfo.has(id);
const NOT_LOADED='כדאי לבדוק את החיבור לאינטרנט. אם הוא תקין, לנסות שוב בעוד כמה דקות. <button class="btn g" type="button">ניסיון נוסף</button>';
const NEWER='<div class="empty" role="alert">יש גרסה חדשה של המערכת, וכדי לפתוח את המסך הזה צריך לרענן את הדף. לפני הרענון כדאי לחזור למסכים הפתוחים ולשמור מה שעוד לא נשמר. <button class="btn g" type="button">רענון הדף</button></div>';
const again=f=>MosditLater.old?location.reload():f();
const SLOW=20000;                                      // a download may hang without failing
function wait(m,id){
  const here=()=>m.isConnected&&(location.hash.slice(1)||'dashboard')===id;
  m.innerHTML='<p class="note" role="status">טוען את המסך…</p>';const line=m.firstChild;
  setTimeout(()=>{if(!line.isConnected||!here())return;line.innerHTML='הטעינה נמשכת יותר מהרגיל. אפשר להמתין, או לרענן את הדף. <button class="btn g" type="button">רענון הדף</button>';line.querySelector('button').onclick=()=>location.reload()},SLOW);
  MosditLater.open(id,()=>{if(here()&&!document.body.classList.contains('locked'))route()},fresh=>{if(!here())return;
    m.innerHTML=fresh?NEWER:'<div class="empty" role="alert">המסך לא נטען. '+NOT_LOADED+'</div>';
    m.querySelector('button').onclick=()=>fresh?location.reload():MosditLater.done?wait(m,id):again(()=>wait(m,id))})}
function route(){const id=location.hash.slice(1)||'dashboard';MosditDrafts.leave(id);renderNav();if(opening&&opening.topic!==id)opening=null;
  /* a fresh <main> on every screen, so listeners of the previous calculator do not stay attached */
  const old=$('#main'),m=old.cloneNode(false);old.replaceWith(m);
  if(!(MosditLater.done&&MosditLater.has(id))&&!atOnce(id)){menu(false);wait(m,id);scrollTo(0,0);return}
  /* a page of an older version (index.html) that took this file from a newer one: nothing asked for the files that the screens need */
  if(!atOnce(id)&&!(window.MosditTopics&&window.MosditReadFile)){menu(false);m.innerHTML=NEWER;m.querySelector('button').onclick=()=>location.reload();scrollTo(0,0);return}
  try{if(MosditDemo.off(m,id));else if(id==='dashboard')dashboard(m);else if(id==='account')window.MosditAccount(m);else if(id==='delete-data')window.MosditAccountData.deletionPage(m);else if(id==='backup')window.MosditBackup.page(m);else if(id==='admin')window.MosditAdmin.page(m);else if(id==='license')Lic.page(m);
  else if((id==='new-topic'||id.startsWith('edit-'))&&!Lic.has('custom'))Lic.notIncluded(m,'נושאים אישיים');
  else if(id==='new-topic')MosditTopics.edit(m,null,H());
  else if(id==='versions')versions(m);
  else if(id==='search')window.MosditSearch.page(m);
  else if(id==='support')window.MosditSupport.page(m);
  else if(id==='members'&&MosditMembers.has())MosditOrgPeople.page(m);
  else if(id==='org-move'&&MosditShared.moves().length)MosditOrgMove.page(m,H());
  else if(id==='mailin')window.MosditMailIn.page(m);
  else if(id==='file-drop')window.MosditFiles.page(m);
  else if(MosditInfo.has(id))MosditInfo.page(m,id);
  else if(id==='procedure')window.MosditCalcs.procedure(m,null,H());
  else if(id==='rules')window.MosditCalcs.rules(m,null,H());
  else if(id==='new-year')window.MosditNewYear.page(m);
  else if(id==='activity')activity(m);
  else if(id==='errors')window.MosditErrors.page(m);
  else if(id==='menu')View.page(m);
  else if(id.startsWith('cat-')){const k=CATS.find(x=>'cat-'+x.id===id);k?cats().includes(k)?catPage(m,k):Lic.notIncluded(m,k.name):dashboard(m)}
  else if(id.startsWith('edit-')){const c=topicsCustom().find(x=>x.key===id.slice(5));c?MosditTopics.edit(m,c,H()):dashboard(m)}
  else{const t=topicById(id);if(!t)dashboard(m);else if(!allowed(t.inside?topicById(t.inside):t))Lic.notIncluded(m,t.name);else if(t.custom)MosditTopics.custom(m,t,H());else{const f=(window.MosditCalcs||{})[t.id==='mitar'?'budget':t.id];if(f)f(m,t,H());else dashboard(m)}}
  }catch(e){window.MosditErrors.failed(m,e)}
  arrived(m);MosditDemo.screen(m,id);if(window.MosditFiles)MosditFiles.arrived(m,id);if(window.MosditTakeout)MosditTakeout.watch(m,topicById(id));MosditInfo.watch(m);Scope.watch(m,id);
  View.check().then(x=>{if(!x)return;if(location.hash.slice(1)==='dashboard'||!location.hash.slice(1))refresh();else renderNav()});
  if(MosditShared.calc.has(id))MosditOrgSave.open(id).then(x=>{const h=x&&m.isConnected&&$('#hist');if(h)h.innerHTML=topicList(h.dataset.t)}).catch(()=>{const h=m.isConnected&&$('#hist');if(h)h.insertAdjacentHTML('afterbegin','<p class="warnline">מה שאנשים אחרים שמרו למוסד לא נטען. כדי לנסות שוב, פתחו את המסך מחדש.</p>')});
  const t=topicById(id),top=t&&(t.inside?topicById(t.inside):t),own=t&&allowed(top)?[top,...T.filter(x=>x.inside===top.id)]:null;
  Trail.show(m,id,own&&{ids:own.map(x=>x.id),names:own.filter(x=>!x.custom).map(x=>x.name)});
  window.scrollTo(0,0)}
/* Another body or year was chosen. Screens that keep what is typed as it is typed open again on the choice. Any other
   screen only gets its lists drawn again, so that nothing typed in a calculator is lost. */
const FOLLOW=['org-move','procedure','institution','absence','people','cash','banktrial','parents','monthly','funds','docs','orgbudget','scenarios','timetable','search'];
function scopeChanged(){const id=location.hash.slice(1)||'dashboard';if(FOLLOW.includes(id))route();else if(MosditLater.done||atOnce(id)){redraw();Scope.watch($('#main'),id)}}
/* After every change of screen: the phone menu closes, the tab title and the keyboard focus. */
let first=true;
function arrived(m){menu(false);
  const h=m.querySelector('h1');document.title=h?h.textContent+' · מוסדית':'מוסדית';
  if(!first&&document.activeElement!==$('#q'))m.focus({preventScroll:true});first=false; // typing in the search box goes on
}
/* A table wider than the screen can be scrolled with the keyboard too. */
function wideTables(){document.querySelectorAll('#main .scroll').forEach(e=>{
  if(e.scrollWidth<=e.clientWidth+1){if(e.dataset.wide){['tabindex','role','aria-label','data-wide'].forEach(x=>e.removeAttribute(x))}return}
  if(!e.dataset.wide){e.dataset.wide='1';e.tabIndex=0;e.setAttribute('role','group');e.setAttribute('aria-label','טבלה, אפשר לגלול לצדדים')}})}
let wideWait=0;const wideSoon=()=>{cancelAnimationFrame(wideWait);wideWait=requestAnimationFrame(wideTables)};
new MutationObserver(wideSoon).observe($('#app'),{childList:true,subtree:true});addEventListener('resize',wideSoon);
document.addEventListener('click',e=>{const gone=ok=>{if(ok)toast('נמחק')},b=e.target.closest('.hist [data-del]');if(b)del(b.dataset.del).then(gone);const o=!e.target.closest('[data-assign]')&&e.target.closest('[data-open]');if(o)openCalc(o.dataset.open); // the button that changes the body sits inside the words that open
  if(e.target.closest('[data-scope-all]'))Scope.all();const wb=e.target.closest('[data-body]');if(wb)Scope.choose(wb.dataset.body);const g=e.target.closest('[data-assign]'),x=g&&calcs().find(c=>c.key===g.dataset.assign);if(x)Scope.assign(g.closest('li'),x,async v=>{if(await put(v))toast('השיוך נשמר')});
  const t=e.target.closest('[data-tdel]');if(t)del(t.dataset.tdel).then(gone)});
const taskOf=k=>tasks().find(x=>x.key===k);
/* One change after the other, each on the task as the one before it left it: two fields changed quickly are both kept. */
let taskQ=Promise.resolve();
function editTask(k,d,ch){const mine=visit;taskQ=taskQ.then(()=>{if(mine!==visit)return false;const o={...(taskOf(k)||{kind:'task',key:k,name:d.tn,src:d.src||'',ts:Date.now()})};Object.assign(o,typeof ch==='function'?ch(o):ch);
  Object.keys(o).forEach(x=>{if(o[x]===undefined)delete o[x]});return put(o).then(ok=>{if(!ok)refresh();else if(location.hash==='#calendar')MosditInfo.tasksChanged(k);return ok&&o})});return taskQ}
let ticked={k:'',at:0}; // a double click is one tick: the same box already stands for the next time
function tickTask(el){const k=el.dataset.tk,t=taskOf(k),r=t&&Tasks.repOf(t);
  if(r&&(!el.checked||ticked.k===k&&Date.now()-ticked.at<1500)){el.checked=false;return}
  if(r)ticked={k,at:Date.now()};
  const on=el.checked;editTask(k,el.dataset,x=>Tasks.tick(x,on)).then(o=>{if(o&&r)toast('בוצע. המועד הבא: '+o.due.split('-').reverse().join('/'))})}
document.addEventListener('change',e=>{const el=e.target;
  if(el.dataset.tk)tickTask(el);
  else if(el.dataset.td)editTask(el.dataset.td,el.dataset,t=>Tasks.setDue(t,el.value));
  else if(el.dataset.tf)editTask(el.dataset.tk2,el.dataset,t=>Tasks.change(el.dataset.tf,el.value,t))});
document.addEventListener('click',e=>{const b=e.target.closest('[data-tundo]');if(b){ticked.k='';editTask(b.dataset.tundo,b.dataset,Tasks.undo)}});
document.addEventListener('toggle',e=>{const k=e.target.dataset&&e.target.dataset.tmore;if(k&&e.target.isConnected)openTasks[e.target.open?'add':'delete'](k)},true);
document.addEventListener('click',e=>{const b=e.target.closest('[data-hold]');if(b){const id=b.dataset.hold;holdBy=id===holdBy?'':id;refresh()}});
document.addEventListener('submit',e=>{const f=e.target.closest('.tadd');if(!f)return;e.preventDefault();const i=f.querySelector('input'),v=i.value.trim();if(!v){toast('כותבים קודם את המשימה');return i.focus()}
  putNew({kind:'task',key:'k'+Date.now().toString(36),name:v,src:f.dataset.src||'self',done:false,due:'',...Scope.bodyTag(),ts:Date.now()})});



/* ---------- entry points used by auth.js ---------- */
window.MosditApp={
  async start(){S.items=[];const rules=window.MosditExport.load();$('#main').innerHTML='<p class="note">טוען את הנתונים שלך…</p>';
    if(!this.bound){addEventListener('hashchange',()=>{if(!document.body.classList.contains('locked')&&!MosditDrafts.hold())route()});this.bound=true}
    const org=Promise.all([MosditRequests.load(),MosditMembers.load(),MosditShared.load(),MosditShared.docs.load().catch(()=>{}),MosditShared.calc.load().then(MosditShared.calc.rows).catch(()=>{})]);
    asked=Date.now();try{S.items=await Backend.list()}catch(e){$('#main').innerHTML='<div class="empty">אי אפשר לטעון את הנתונים. רעננו את הדף.</div>';return}
    await org;   // the institutions of the shared lists are in the choice at the top
    await Scope.start({items:()=>S.items.concat(MosditShared.calc.all()),changed:scopeChanged,
      hold:(go,stay)=>FOLLOW.includes(location.hash.slice(1))&&MosditDrafts.guard(go,stay)});
    try{MosditDrafts.start(await Backend.uid())}catch(e){MosditDrafts.start(null)}
    await View.start({fields:()=>cats().map(k=>({id:k.id,name:k.name,own:ownField(k),topics:catTopics(k.id).map(t=>({id:t.id,name:t.name}))})),items:rows,changed:renderNav,toast});
    MosditInfo.start(()=>{renderNav();MosditInfo.head($('#main'))});await Promise.all([org,rules]);route()},
  /* what search.js looks in: only this user's rows, and only topics their license includes */
  searchIndex(){const may=t=>allowed(t.inside?topicById(t.inside):t),cat=t=>(CATS.find(k=>k.id===t.cat)||{}).name||'',when=x=>new Date(x.ts).toLocaleDateString('he-IL');
    return [{name:'מחשבונים ונושאים',entries:allTopics().filter(may).map(t=>({href:t.id,title:t.name,note:t.desc,more:t.desc+' '+cat(t)}))},
      {name:'חישובים שמורים',entries:calcs().filter(Scope.fits).map(c=>{const n=(topicById(c.topic)||{}).name||'';return {href:c.topic,open:c.inputs?c.key:'',title:c.label,value:c.value,note:[n,Scope.label(c),when(c),c.detail].filter(Boolean).join(' · '),more:[n,c.value,c.detail,when(c),Scope.label(c)].join(' '),ts:c.ts}})},
      {name:'מסמכים ורישוי',entries:Lic.has('docs')?rows().filter(x=>x.kind==='docs'&&x.inst).map(r=>({href:'docs',title:r.name||r.inst,note:'מסמכים ומוכנות, סמל '+r.inst,more:r.inst,ts:r.ts})).concat(rows().filter(x=>x.kind==='docs'&&x.amuta&&!x.inst).map(r=>({href:'docs',title:r.name||r.amuta,note:'תיק עמותה, מספר '+r.amuta,more:r.amuta,ts:r.ts}))):[]},
      {name:'משימות',entries:STD_TASKS.map((n,i)=>({key:'std-'+i,name:n})).filter(s=>!tasks().some(t=>t.key===s.key)).concat(tasks()).map(t=>({href:'dashboard',title:t.name,note:Tasks.note(t)+(t.due?' · עד '+pd(t.due).toLocaleDateString('he-IL'):''),more:Tasks.note(t),ts:t.ts}))},
      {name:'המערכת',entries:[['new-year','פתיחת שנת לימודים'],['activity','היסטוריה, יומן פעילות'],['menu','התאמת התפריט, הסתרה וסדר של מסכים'],['account','חשבון ואבטחה'],['backup','גיבוי הדפדפן ושחזור'],['delete-data','מחיקת נתונים'],['mailin','קליטת מייל ומסמכים'],['file-drop','קליטת קבצים, זיהוי קובץ אקסל או CSV'],['support','פנייה למנהל המערכת'],...(MosditMembers.has()?[['members','אנשי המוסד והרשאות']]:[]),...(MosditShared.moves().length?[['org-move','העברה מהדפדפן לשרת']]:[]),...(MosditAuth.isAdmin()?[]:[['license','הרישיון והמוסדות שלי']]),['versions','גרסאות המערכת']].map(([href,title])=>({href,title,more:''}))}].concat(MosditInfo.search())},
  checkChanges:changes,
  stop(timedOut){MosditDrafts.reset(timedOut);made=null;visit++;hideChanged();Trail.stop();openTasks.clear();holdBy='';taskTab='';tabsOpen=false;clearTimeout(sayT);said='';$('#say').textContent='';S.items=[];opening=null;window.MosditExport.clear();
    if(window.MosditDocs)MosditDocs.clear();MosditRequests.reset();MosditMembers.reset();MosditShared.reset();
    /* the screens that hold data in memory. One that did not load yet holds nothing */
    ['MosditPayments','MosditIntake','MosditPeople','OrgBudget','MosditScenarios','MosditCash','MosditBankTrial','MosditBankCard','MosditAttention','MosditOverview','MosditSteps','MosditMonthly','MosditUse','MosditInstitution','MosditParents','MosditFunds','MosditStudents','MosditMucarim','MosditJobCheck','MosditStrength','MosditAudit','MosditMailIn','MosditFiles','MosditVault','MosditProcedure','MosditRules','MosditBudget','MosditSupport'].forEach(n=>{if(window[n])window[n].reset()});
    window.MosditSearch.clear();MosditInfo.stop();Scope.stop();View.stop();$('#main').innerHTML='';$('#nav').innerHTML='';document.title='מוסדית';first=true},
  topicName:id=>(topicById(id)||{}).name||'',fill:fillFields,
  /* may this user open the screen? used by the guide (info.js) */
  canOpen:id=>{const t=topicById(id);return id==='new-topic'?Lic.has('custom'):!t||allowed(t.inside?topicById(t.inside):t)},
  /* used by the calendar (info.js) */
  tasks:()=>tasks(),putTask:o=>put(o),newTask:o=>putNew(o),delTask:k=>del(k),
  route:()=>route()
};

})();
