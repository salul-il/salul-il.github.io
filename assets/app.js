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
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const pd=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const fd=d=>d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'short',year:'numeric'});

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
const ICONS={dashboard:'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',inst:'M4 21V8l8-5 8 5v13M9 21v-6h6v6',staff:'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-3.9 3.1-7 7-7s7 3.1 7 7M17 3.5a4 4 0 0 1 0 7.5M22 21c0-3-1.8-5.5-4.5-6.5',fin:'M4 20V10M10 20V4M16 20v-7M21 20H3',auth:'M6 3h9l4 4v14H6zM9 12h7M9 16h7',misc:'M5 3h14v18H5zM8 7h8M8 12h2M14 12h2M8 16h2M14 16h2',mine:'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',account:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  /* the last rows. Apart from the fields, because a topic may have the same name as a field */
  rows:{rules:'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7',info:'M12 6C10 4.6 7.5 4 4 4v14c3.5 0 6 .6 8 2 2-1.4 4.5-2 8-2V4c-3.5 0-6 .6-8 2zM12 6v14',calendar:'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M9 15.500l2 2 4-4',help:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.500a2.5 2.5 0 1 1 3.7 2.200c-.8.4-1.2 1-1.2 1.800M12 16.900v.1',
    'new-year':'M2 9l10-5 10 5-10 5zM6 11.500V16c0 1.6 2.7 3 6 3s6-1.4 6-3v-4.500M22 9v6',demo:'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',members:'M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM3 21c0-3.9 3.1-7 7-7 1.4 0 2.7.4 3.8 1.100M18 14v6M15 17h6',
    'org-move':'M12 15V4M7.5 8.5 12 4l4.5 4.500M4 15v5h16v-5',license:'M12 14a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM8.5 13 7 21l5-2.5 5 2.5-1.5-8',menu:'M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    activity:'M3.5 12A8.5 8.5 0 1 0 6 6L3.5 8.500M3.5 4v4.500H8M12 7.500V12l3 2',out:'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h9'}};
const icon=d=>`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
function renderNav(){
  const cur=location.hash.slice(1)||'dashboard',at=topicById(cur),inside=at&&at.inside?topicById(at.inside):at;
  const now=id=>cur===id||inside&&inside.id===id?'aria-current="page"':'';
  const open=inside?inside.cat:cur.startsWith('cat-')?cur.slice(4):/^(new-topic$|edit-)/.test(cur)?'mine':'';
  const main=(k,id,name)=>`<a class="field${open&&open===k?' open':''}" href="#${id}" ${now(id)}>${icon(ICONS[k])}${name}</a>`;
  const a=(id,name)=>`<a class="sub" href="#${esc(id)}" ${now(id)}>${esc(name)}</a>`,row=(id,name)=>`<a class="sub pic" href="#${id}" ${now(id)}>${icon(ICONS.rows[id])}${esc(name)}</a>`;
  const field=k=>main(k.id,'cat-'+k.id,esc(k.name))+(open===k.id?seenTopics(k.id,inside&&inside.id).map(t=>a(t.id,t.name)).join('')+(k.id==='mine'?a('new-topic','+ נושא חדש'):''):'');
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
const Tasks=window.MosditTasks,openTasks=new Set();let holdBy='',taskTab=-1; // whose tasks alone are shown: a code of who holds them up. taskTab: the open tab, 0 to 2, and -1 before the first drawing
const dayNow=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
function taskWin(){const T=tasks();if(holdBy&&!T.some(t=>Tasks.held(t,holdBy)))holdBy='';
  const extra=t=>t?{st:t.st,wait:t.wait,by:t.by,inst:t.inst,amuta:t.amuta,rep:t.rep,from:t.from,last:t.last}:{},shown=l=>holdBy?l.filter(t=>Tasks.held(t,holdBy)):l;
  const std=STD_TASKS.map((n,i)=>{const k='std-'+i,x=T.find(t=>t.key===k);return {key:k,name:n,done:!!(x&&x.done),due:x?x.due||'':'',src:'ext',std:true,...extra(x)}});
  const pick=src=>T.filter(t=>!t.key.startsWith('std-')&&(t.src||'self')===src).map(t=>({key:t.key,name:t.name,done:!!t.done,due:t.due||'',src,...extra(t)}));
  const li=x=>`<li class="${x.done?'done':''}"><label class="check"><input type="checkbox" data-tk="${esc(x.key)}" data-tn="${esc(x.name)}" data-src="${x.src}" ${x.done?'checked':''}><span>${esc(x.name)}</span></label><input type="date" class="due" data-td="${esc(x.key)}" data-tn="${esc(x.name)}" data-src="${x.src}" value="${esc(x.due)}" aria-label="תאריך יעד ל${esc(x.name)}">${x.std?'':`<button class="x" data-tdel="${esc(x.key)}" data-ask="${esc(x.name)}" aria-label="מחיקת ${esc(x.name)}">×</button>`}${x.done?'':MosditReminders.button({id:x.key,title:x.name,from:x.due,repeat:Tasks.repOf(x),first:x.from},'link')}${Tasks.details(x,openTasks.has(x.key),dayNow())}</li>`;
  const L=[['מה מחכה לי',pick('mail')],['המשימות שלי',pick('self')],['גופים אחרים',std.concat(pick('ext'))]],open=l=>l.filter(x=>!x.done).length;
  if(taskTab<0)taskTab=!open(L[0][1])&&open(L[1][1])?1:0;   // nothing waits from the mail: my own tasks
  if(holdBy&&!shown(L[taskTab][1]).length)taskTab=Math.max(0,L.findIndex(x=>shown(x[1]).length));   // the filter opens the tab that has something in it
  const win=(title,note,list,src,ph)=>{
    return `<section class="panel win" id="win-${src}" aria-label="${title}"><h2>${title} <small class="note">${open(list)} פתוחות</small></h2>${note?`<p class="note">${note}</p>`:''}<ul class="tlist">${shown(list).map(li).join('')||'<li class="note">אין משימות.</li>'}</ul><form class="tadd" data-src="${src}"><input placeholder="${ph}" aria-label="${ph}" maxlength="200"><button class="btn g" type="submit">הוספה</button></form></section>`};
  return Tasks.summary(T,dayNow(),holdBy)+`<div class="wins"><div class="ttabs" role="tablist" aria-label="המשימות">${L.map(([n,l],i)=>`<button type="button" role="tab" id="wt-${i}" aria-controls="win-${['mail','self','ext'][i]}">${n} <span class="n">${open(l)}<span class="vh"> פתוחות</span></span></button>`).join('')}</div><div class="wswipe">`+win('מה מחכה לי במייל','<a href="#mailin" data-mailin>הוספה ממייל, מ-PDF או מטקסט</a>. המועד והמוסד מזוהים, ואתם מאשרים.',L[0][1],'mail','משימה מהמייל')+
    win('משימות שקבעתי לעצמי','',L[1][1],'self','משימה חדשה')+
    win('משימות מול גופים אחרים','משרד החינוך, רואה החשבון, הביקורת ועוד.',L[2][1],'ext','משימה מול גוף אחר')+`</div></div>`}
function dashboard(m){
  const cs=calcs().filter(Scope.fits),tp=allTopics().filter(t=>allowed(t)&&!View.topicOff(t.id));
  const wk=cs.filter(c=>c.ts>Date.now()-7*864e5).length;
  m.innerHTML=`<h1><bdi lang="en">Center</bdi></h1><p class="lead">מצב המוסד, מה דורש טיפול והמשימות, במקום אחד.</p><div id="over"></div>
  <div class="strip">${[[tp.length,'נושאים'],[cs.length,'חישובים<i> שמורים</i>'],[wk,'<i>נשמרו </i>השבוע'],[cs[0]?esc(new Date(cs[0].ts).toLocaleDateString('he-IL',{day:'numeric',month:'numeric',year:'2-digit'})):'—','שמירה<i> אחרונה</i>']].map(([v,n])=>`<div><b>${v}</b> <span>${n}</span></div>`).join('')}</div>
  <div id="attn"></div><div id="steps"></div>
  <div class="dtop">${taskWin()}</div><p class="note">יש לך קובץ ולא ברור לאן הוא שייך? <a href="#file-drop">קליטת קבצים</a>. לכל המסכים נכנסים מהתפריט, או מהכרטיסים שכאן.</p>
  ${seenCats().map(k=>`<div class="sec"><h2><a class="catlink" href="#cat-${esc(k.id)}">${esc(k.name)}</a></h2><div class="grid">${drawers(seenTopics(k.id),cs)}${k.id==='mine'?'<a class="drawer add" href="#new-topic"><h3>+ נושא חדש</h3><small>מחשבון עם שדות ונוסחה משלך</small></a>':''}</div></div>`).join('')}${View.foot()}
  <div class="sec"><h2>חישובים אחרונים</h2>${histList(calcs(),true,12)}</div>`;
  Tasks.tabs(m.querySelector('.wins'),taskTab,i=>{taskTab=i});dashWait(m);
}
function dashWait(m){let drawn=false;const box=()=>!drawn&&m.isConnected&&m.querySelector('#attn');
  if(!MosditLater.done)box().innerHTML='<p class="note" role="status">בודק מה דורש טיפול…</p>';
  const ask=()=>MosditLater.run(()=>{const b=box();if(!b)return;drawn=true;b.innerHTML='';dashLater(m)},()=>{const b=box();if(!b)return;
    b.innerHTML=`<div class="empty" role="alert">חלק מהמסך הראשי לא נטען, ולכן לא נבדק מה דורש טיפול. ${NOT_LOADED}</div>`;b.querySelector('button').onclick=()=>again(ask)});
  ask()}
/* the parts of the dashboard that come from files that load later. They are added when they come, so the dashboard does not wait */
function dashLater(m){
  MosditOverview.show(m.querySelector('#over'),{open:id=>{const t=topicById(id);return allowed(t)&&(!View.topicOff(id)||View.hot(id))},items:rows(),tasks:tasks()});
  MosditAttention.show(m.querySelector('#attn'),{topics:allTopics().filter(t=>!t.custom&&allowed(t)).map(t=>({id:t.id,name:t.name})),off:View.topicOff,items:rows(),tasks:tasks()});
  MosditSteps.show(m.querySelector('#steps'),{may:id=>{const t=topicById(id);return !t||allowed(t)&&!View.topicOff(id)},items:rows(),toast});
  window.MosditErrors.notice(m.querySelector('.dtop'));
  if(allowed(topicById('cash'))&&(!View.topicOff('cash')||View.hot('cash')))MosditBankCard.show(m.querySelector('.wins'),H());
}
function drawers(tp,cs){return tp.map(t=>{const mine=cs.filter(c=>c.topic===t.id);const l=mine[0];
    return `<a class="drawer" href="#${esc(t.id)}"><h3>${esc(t.name)}</h3>${l?`<div class="v">${esc(l.value)}</div><small>${esc(l.label)}</small>`:`<small>${esc(t.desc)}</small>`}${mine.length?`<small>${mine.length===1?'חישוב שמור אחד':mine.length+' חישובים שמורים'}</small>`:''}</a>`}).join('')}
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

/* ---------- VAT & percent ---------- */
function vat(m,t){
  const st={mode:'add'};
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><h2>מע״מ</h2>
   <div class="seg" id="vm" role="group" aria-label="סוג החישוב"><button data-m="add" aria-pressed="true">הוספת מע״מ</button><button data-m="ext" aria-pressed="false">חילוץ מסכום כולל</button></div>
   <div class="fl" style="margin-top:14px"><label class="f">סכום (₪)<input id="va" type="number" inputmode="decimal"></label><label class="f">שיעור מע״מ %<input id="vr" type="number" inputmode="decimal" min="0" value="18"></label></div>
   <h2 class="sec">אחוזים</h2><div class="fl"><label class="f">כמה זה<input id="pp" type="number"></label><label class="f">אחוז מתוך<input id="pb" type="number"></label></div>
   <div class="fl" style="margin-top:14px"><label class="f">ערך ישן<input id="po" type="number"></label><label class="f">ערך חדש<input id="pn" type="number"></label></div>
   <p class="note">שיעור המע״מ בישראל: 18% (מינואר 2025). ניתן לשנות.</p></div>
   <div class="res"><div class="lab" id="vl"></div><div class="big" id="vb"></div><dl id="vd"></dl><div class="row"><button class="btn l" id="vs">שמור בתיק</button></div></div></div><div class="sec" id="vsp"></div>`+topicHist(t);
  const up=()=>{const a=num($('#va').value),r=Math.max(0,num($('#vr').value))/100;   // a rate below zero is a typing mistake
    const net=st.mode==='add'?a:a/(1+r),v=net*r,g=net+v;
    $('#vl').textContent=st.mode==='add'?'סכום כולל מע״מ':'סכום לפני מע״מ';
    const on=(...ids)=>ids.every(i=>$(i).value.trim()!=='');
    $('#vb').textContent=on('#va')?ils(st.mode==='add'?g:net):'—';
    const pp=num($('#pp').value),pb=num($('#pb').value),po=num($('#po').value),pn=num($('#pn').value);
    const ch=po?round((pn-po)/Math.abs(po)*100):0;   // from -100 to -50 is a rise
    $('#vd').innerHTML=(on('#va')?`<dt>לפני מע״מ</dt><dd>${ils(net)}</dd><dt>מע״מ</dt><dd>${ils(v)}</dd><dt>כולל מע״מ</dt><dd>${ils(g)}</dd>`:'')+(on('#pp','#pb')?`<dt>${esc(nf.format(pp))}% מתוך ${esc(nf.format(pb))}</dt><dd>${nf.format(pp*pb/100)}</dd>`:'')+(on('#po','#pn')?`<dt>שינוי מ-${esc(nf.format(po))} ל-${esc(nf.format(pn))}</dt><dd>${po?(ch>=0?'+':'')+nf.format(ch)+'%':'—'}</dd>`:'');
    st.out={net,v,g};};
  m.querySelectorAll('#vm button').forEach(b=>b.onclick=()=>{st.mode=b.dataset.m;m.querySelectorAll('#vm button').forEach(x=>x.setAttribute('aria-pressed',x===b));up()});
  m.querySelectorAll('input').forEach(i=>i.oninput=up);up();
  const typed=()=>({...formState(m),_mode:st.mode});
  $('#vs').onclick=()=>{if(!num($('#va').value)){toast('אין עדיין נתונים לשמירה');return}saveCalc(t.id,(st.mode==='add'?'הוספת מע״מ ל-':'חילוץ מע״מ מ-')+ils($('#va').value),ils(st.mode==='add'?st.out.g:st.out.net),'מע״מ '+ils(st.out.v),typed())};
  MosditSplit.mount($('#vsp'),H());
  reopen(m,t,o=>{const b=m.querySelector(`#vm [data-m="${o._mode==='ext'?'ext':'add'}"]`);b.click()},typed);
}

/* ---------- loan ---------- */
const MAXMONTHS=600; // 50 years: more is a typing mistake, and a huge number would freeze the page
function loan(m,t){
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl">
   <label class="f">סכום ההלוואה (₪)<input id="lp" type="number" min="0"></label>
   <label class="f">ריבית שנתית %<input id="lr" type="number" min="0" step="0.01"></label>
   <label class="f">תקופה (חודשים)<input id="ln" type="number" min="1" max="${MAXMONTHS}"></label></div>
   <p class="note" id="lw" role="status"></p>
   <div class="seg" style="margin-top:14px" id="lq" role="group" aria-label="תקופה מהירה">${[12,36,60,120,240,360].map(n=>`<button data-n="${n}" aria-pressed="false">${n===12?'שנה':n/12+' שנים'}</button>`).join('')}</div>
   <div class="scroll sec"><table><thead><tr><th>שנה</th><th class="n">קרן</th><th class="n">ריבית</th><th class="n">יתרה בסוף</th></tr></thead><tbody id="lt"></tbody></table></div></div>
   <div class="res"><div class="lab">החזר חודשי (שפיצר)</div><div class="big" id="lb"></div><dl id="ld"></dl><div class="bar" id="lbar"><span></span></div><div class="note">לבן: קרן · שקוף: ריבית</div><div class="row"><button class="btn l" id="ls">שמור בתיק</button></div></div></div>`+topicHist(t);
  let o={};
  const up=()=>{const P=num($('#lp').value),r=num($('#lr').value)/1200,n=Math.max(1,Math.round(num($('#ln').value))),over=n>MAXMONTHS,minus=P<0||r<0,none=minus||!P||!(num($('#ln').value)>0);
    m.querySelectorAll('#lq button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.n===n));
    $('#lw').textContent=over?`אפשר לחשב עד ${MAXMONTHS} חודשים (${MAXMONTHS/12} שנים).`:minus?'הסכום והריבית צריכים להיות אפס או יותר.':'';
    if(over||none){o={};$('#lb').textContent='—';$('#ld').innerHTML=$('#lt').innerHTML='';$('#lbar span').style.width='0';return}
    const pm=r?P*r/(1-(1+r)**-n):P/n,tot=pm*n,int=tot-P;o={P,pm,n,int,tot};
    $('#lb').textContent=ils(pm);
    $('#ld').innerHTML=`<dt>סך ריבית</dt><dd>${ils0(int)}</dd><dt>סך תשלומים</dt><dd>${ils0(tot)}</dd><dt>ריבית מתוך הכול</dt><dd>${nf.format(round(tot?int/tot*100:0))}%</dd>`;
    $('#lbar span').style.width=(tot?P/tot*100:100)+'%';
    let bal=P,rows=[];for(let y=1;y<=Math.ceil(n/12);y++){let pr=0,it=0;for(let k=0;k<12&&(y-1)*12+k<n;k++){const i=bal*r,p=pm-i;it+=i;pr+=p;bal-=p}rows.push(`<tr><td>${y}</td><td class="n">${ils0(pr)}</td><td class="n">${ils0(it)}</td><td class="n">${ils0(Math.max(0,bal))}</td></tr>`)}
    $('#lt').innerHTML=rows.join('');};
  m.querySelectorAll('#lq button').forEach(b=>b.onclick=()=>{$('#ln').value=b.dataset.n;up()});
  m.querySelectorAll('input').forEach(i=>i.oninput=up);up();
  $('#ls').onclick=()=>{if(!o.P){toast('אין עדיין נתונים לשמירה');return}saveCalc(t.id,`הלוואה ${ils0(o.P)} · ${$('#lr').value}% · ${o.n} ח׳`,ils(o.pm)+' לחודש','סך ריבית '+ils0(o.int),formState(m))};
  reopen(m,t,null,()=>formState(m));
}

/* ---------- dates ---------- */
const MAXDAYS=36500; // about 100 years
const dmy=s=>s.split('-').reverse().join('/');
function dates(m,t){
  const d0=today(),d1=new Date(),day1=d1.getDate();d1.setMonth(d1.getMonth()+3);if(d1.getDate()!==day1)d1.setDate(0); // 30.11 plus three months is the last day of February
  const s1=d1.getFullYear()+'-'+String(d1.getMonth()+1).padStart(2,'0')+'-'+String(d1.getDate()).padStart(2,'0');
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><h2>הפרש בין תאריכים</h2><div class="fl">
   <label class="f">מתאריך<input id="da" type="date" value="${d0}"></label><label class="f">עד תאריך<input id="db" type="date" value="${s1}"></label></div>
   <label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input id="dinc" type="checkbox" style="width:22px;min-height:22px;accent-color:var(--em)"> לכלול את יום הסיום</label>
   <h2 class="sec">הוספת ימים</h2><div class="fl"><label class="f">תאריך בסיס<input id="dc" type="date" value="${d0}"></label><label class="f">ימים להוספה<input id="dn" type="number" value="30" min="-${MAXDAYS}" max="${MAXDAYS}"></label>
   <label class="f">סוג<select id="dk"><option value="c">ימים קלנדריים</option><option value="w">ימי עבודה (א׳–ה׳)</option></select></label></div>
   <p class="note">ימי עבודה מחושבים כימים א׳–ה׳, ללא התחשבות בחגים.</p></div>
   <div class="res"><div class="lab">ימים בין התאריכים</div><div class="big" id="dbg"></div><dl id="dd"></dl><div class="row"><button class="btn l" id="ds">שמור בתיק</button></div></div></div>`+topicHist(t);
  let o={};
  const up=()=>{if(!$('#da').value||!$('#db').value)return;let a=pd($('#da').value),b=pd($('#db').value),sg=1;if(b<a){[a,b]=[b,a];sg=-1}
    const inc=$('#dinc').checked;const days=Math.round((b-a)/864e5)+(inc?1:0);
    let wd=Math.floor(days/7)*5;const c=new Date(a);for(let i=0;i<days%7;i++){if(c.getDay()<5)wd++;c.setDate(c.getDate()+1)}
    let r=$('#dc').value?pd($('#dc').value):new Date(),n=Math.round(num($('#dn').value));const far=Math.abs(n)>MAXDAYS;if(far)n=0;
    if($('#dk').value==='c')r.setDate(r.getDate()+n);else{const st=n<0?-1:1;let k=Math.abs(n);while(k>0){r.setDate(r.getDate()+st);if(r.getDay()<5)k--}}
    /* reversed dates: every length is negative, not only the days (|| 0 avoids "-0") */
    const sign=v=>v*sg||0;o={days:sign(days),wd:sign(wd),r};
    $('#dbg').textContent=nf0.format(o.days)+' ימים';
    $('#dd').innerHTML=`<dt>ימי עבודה (א׳–ה׳)</dt><dd>${nf0.format(o.wd)}</dd><dt>שבועות</dt><dd>${nf.format(sign(days/7))}</dd><dt>חודשים (בערך)</dt><dd>${nf.format(sign(days/30.4375))}</dd><dt>תאריך אחרי הוספה</dt><dd>${far?`אפשר להוסיף עד ${nf0.format(MAXDAYS)} ימים`:esc(fd(r))}</dd>`;};
  m.querySelectorAll('input,select').forEach(i=>i.oninput=up);up();
  $('#ds').onclick=()=>saveCalc(t.id,`${dmy($('#da').value)} עד ${dmy($('#db').value)}`,nf0.format(o.days)+' ימים',nf0.format(o.wd)+' ימי עבודה',formState(m));
  reopen(m,t,null,()=>formState(m));
}

/* ---------- custom topics ---------- */
const parseFields=txt=>txt.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{const [k,lab,def]=l.split('|').map(s=>(s||'').trim());return {k,lab:lab||k,def:def||'0'}}).filter(f=>/^[A-Za-z_]\w*$/.test(f.k));
function compile(fields,formula){const ast=Expr.parse(formula,fields.map(f=>f.k));return (...vals)=>{const env={};fields.forEach((f,i)=>env[f.k]=vals[i]);return Expr.run(ast,env)}}
function newTopic(m,edit){
  const me=edit?'edit-'+edit.key:'new-topic';
  const e=edit||{name:'',desc:'',fields:'hours|שעות עבודה|160\nrate|תעריף לשעה|85\nbonus|תוספת %|10',formula:'hours*rate*(1+bonus/100)',unit:'₪',resLabel:'שכר ברוטו'};
  m.innerHTML=`<h1>${edit?'עריכת נושא':'נושא חדש'}</h1><p class="lead">הגדירו שדות ונוסחה, וקבלו מחשבון משלך עם מגירה במסך הראשי.</p>
  <div class="calc"><form class="panel" id="nf"><div class="fl"><label class="f">שם הנושא<input id="nn" required value="${esc(e.name)}" placeholder="למשל: שכר שעתי"></label><label class="f">תיאור קצר<input id="nd" value="${esc(e.desc)}"></label></div>
   <label class="f" style="margin-top:14px">שדות: שורה לכל שדה, בפורמט <span dir="ltr">משתנה|תווית|ברירת מחדל</span><textarea id="nfl" rows="5" dir="ltr">${esc(e.fields)}</textarea></label>
   <label class="f" style="margin-top:14px">נוסחה (באנגלית, לפי שמות המשתנים)<input id="nfo" dir="ltr" value="${esc(e.formula)}"></label>
   <div class="fl" style="margin-top:14px"><label class="f">כותרת התוצאה<input id="nrl" value="${esc(e.resLabel)}"></label><label class="f">יחידה<input id="nu" value="${esc(e.unit)}"></label></div>
   <p class="note">אפשר להשתמש ב- <code>+ - * / ^ ( )</code>, בתנאי <code>a&gt;b ? x : y</code> ובפונקציות <code>round min max abs sqrt pow</code>.</p>
   <div class="row"><button class="btn" type="submit">${edit?'שמירת שינויים':'יצירת הנושא'}</button><a class="btn g" href="#dashboard" style="text-decoration:none">ביטול</a></div><p class="note" id="nerr" role="alert"></p></form>
   <div class="res"><div class="lab" id="prl">תצוגה מקדימה</div><div class="big" id="pv">—</div><div class="note">התוצאה עם ערכי ברירת המחדל</div></div></div>`;
  const prev=()=>{try{const fs=parseFields($('#nfl').value);const fn=compile(fs,$('#nfo').value);const v=fn(...fs.map(f=>num(f.def)));$('#prl').textContent=$('#nrl').value||'תוצאה';$('#pv').textContent=fmtU(v,$('#nu').value);$('#nerr').textContent=''}catch(er){$('#pv').textContent='—';$('#nerr').textContent='בדקו את הנוסחה: '+er.message}};
  m.querySelectorAll('input,textarea').forEach(i=>i.oninput=prev);prev();
  $('#nf').onsubmit=async ev=>{ev.preventDefault();const fs=parseFields($('#nfl').value);
    try{compile(fs,$('#nfo').value)}catch(er){$('#nerr').textContent='אי אפשר לשמור: '+er.message;return}
    if(!fs.length){$('#nerr').textContent='צריך לפחות שדה אחד עם שם משתנה באנגלית';return}
    const key=edit?edit.key:'t'+Date.now().toString(36),typed=MosditDrafts.mark(me);
    if(!await (edit?put:putNew)({kind:'topic',key,name:$('#nn').value.trim(),desc:$('#nd').value.trim(),fields:$('#nfl').value,formula:$('#nfo').value,unit:$('#nu').value,resLabel:$('#nrl').value,ts:edit?edit.ts:Date.now()}))return;
    MosditDrafts.saved(me,typed);location.hash='t-'+(!edit&&made?made.key:key)}; // a repeat is saved under its first key
  MosditDrafts.track($('#nf'),me,{again:route,put:o=>fillFields($('#nf'),o)});
}
const fmtU=(v,u)=>typeof v==='boolean'?(v?'כן':'לא'):(!isFinite(v)?'—':(u==='₪'?ils(v):nf.format(v)+(u?' '+u:'')));
function custom(m,t){
  const c=t.custom,fs=parseFields(c.fields);let fn;try{fn=compile(fs,c.formula)}catch(e){fn=()=>NaN}
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl">${fs.map(f=>`<label class="f">${esc(f.lab)}<input id="cf-${esc(f.k)}" type="number" inputmode="decimal" value="${esc(f.def)}"></label>`).join('')}</div>
   <p class="note" style="margin-top:14px">נוסחה: <code>${esc(c.formula)}</code></p><div class="row"><a class="btn g" href="#edit-${esc(c.key)}" style="text-decoration:none">עריכת הנושא</a><button class="btn g" type="button" id="cdel" data-ask="הנושא ${esc(t.name)} וכל החישובים השמורים בו">מחיקת הנושא</button></div></div>
   <div class="res"><div class="lab">${esc(c.resLabel||'תוצאה')}</div><div class="big" id="cb"></div><div class="row"><button class="btn l" id="cs">שמור בתיק</button></div></div></div>`+topicHist(t);
  let v;const up=()=>{try{v=fn(...fs.map(f=>num($('#cf-'+f.k).value)))}catch(e){v=NaN}$('#cb').textContent=fmtU(v,c.unit)};
  m.querySelectorAll('input').forEach(i=>i.oninput=up);up();
  $('#cs').onclick=()=>saveCalc(t.id,fs.map(f=>f.lab+' '+$('#cf-'+f.k).value).join(' · '),fmtU(v,c.unit),'',formState(m));
  reopen(m,t,null,()=>formState(m));
  $('#cdel').onclick=async()=>{for(const x of calcs().filter(x=>x.topic===t.id))await del(x.key);await del(c.key);location.hash='dashboard'};
}

/* ---------- monthly budget (MUCARIM + SACAL) ---------- */
const AFF=[35,556,557,567,568];
/* Starts empty: the institution's own SACAL and MUCARIM files are loaded in the browser and never stored. */
const B={sacal:[],muc:[],month:'',hours:{},aff:{},code:{}}; // code: the code at the start of each file's name
/* A quote opens a quoted field only at its start, so Hebrew abbreviations with an inner quote mark stay as they are. */
function csv(txt,by=','){const rows=[],G=window.MosditReaders.gauge();let r=[],f='',q=false;
  const cell=()=>{G.cells(1);r.push(G.text(f.replace(/\r$/,'')));f=''},line=()=>{if(r.some(c=>c.trim())){G.row();rows.push(r)}r=[]};
  for(let i=0;i<txt.length;i++){const ch=txt[i];
  if(q){if(ch==='"'){if(txt[i+1]==='"'){f+='"';i++}else q=false}else f+=ch}
  else if(ch==='"'&&!f)q=true;else if(ch===by)cell();else if(ch==='\n'){cell();line()}else f+=ch}
  if(f||r.length){cell();line()}return rows}
/* the character between the columns of a text file: the one that appears most in its first lines, outside quotes */
const sep=t=>{const h=t.split('\n',10).join('\n').replace(/(^|[,;\t])"[^"]*"/g,'$1'),n=c=>h.split(c).length;return [',','\t',';'].reduce((a,c)=>n(c)>n(a)?c:a)};
/* The rows of a file. What is not clear in it (which sheet, hidden rows, the order of the date) is asked first, in bookcheck.js.
   max: the most rows a screen that lists them can show. o.fits(rows): the screen can read this sheet. o.ask false: the first sheet, as it is */
async function readFile(file,max,o={}){const L=await readBook(file),r=o.ask===false?L[0].rows:await window.MosditBookCheck.one(L,o);
  if(max&&r.length>max)throw window.MosditReaders.fail('big',`בקובץ ${nf0.format(r.length)} שורות. במסך הזה אפשר לקלוט עד ${nf0.format(max)}. שמרו קובץ רק עם השורות הדרושות ונסו שוב.`);return r}
/* Every sheet of a file: [{name, rows}]. Excel (xlsx or xls), an HTML table or XML saved as xls, or text
   with commas, tabs or semicolons, in UTF-8, UTF-16 or Windows-1255. */
async function readBook(file,o){const L=(await sheets(file)).map(x=>({...x,rows:MosditExport.strip(x.rows)}));return o&&o.ask?window.MosditBookCheck.each(L):L} // a file that was downloaded from here reads like the original
async function sheets(file){const R=window.MosditReaders,buf=await R.bytes(file),k=R.kind(buf);
  if(k==='xlsx'){const s=await R.xlsx(buf);if(s.some(x=>x.rows.length))return s;throw R.fail('bad','קובץ האקסל ריק.')}
  if(k==='xls'){const s=window.MosditXls.read(buf).filter(x=>x.rows.length);if(s.length)return s;throw R.fail('bad','קובץ האקסל ריק.')}
  if(k==='pdf')throw R.fail('type','כאן צריך קובץ אקסל או CSV, ולא PDF.');
  const b=new Uint8Array(buf,0,Math.min(1000,buf.byteLength)),u16=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':'';
  if(!u16&&b.includes(0))throw R.fail('type','הקובץ אינו קובץ אקסל או CSV, או שהוא אקסל ישן מאוד. פתחו אותו באקסל, שמרו אותו כ-xlsx ונסו שוב.'); // a picture or a program: text has no zero bytes
  let t=new TextDecoder(u16||'utf-8').decode(buf);if(!u16&&t.includes(String.fromCharCode(65533)))t=new TextDecoder('windows-1255').decode(buf);
  t=t.replace(/^\uFEFF/,'');
  /* Excel 2003 XML. A cell may say in which column it is (Index) */
  if(/urn:schemas-microsoft-com:office:spreadsheet/.test(t.slice(0,3000))){const d=new DOMParser().parseFromString(R.tags(t),'application/xml'),G=R.gauge(),all=(n,x)=>[...n.getElementsByTagNameNS('*',x)],at=c=>{for(const a of c.attributes)if(a.localName==='Index')return +a.value-1;return -1};
    const s=all(d,'Worksheet').map(w=>(G.sheet(),{name:[...w.attributes].filter(a=>a.localName==='Name').map(a=>a.value)[0]||'',rows:all(w,'Row').map(r=>{const o=[];all(r,'Cell').forEach(c=>{const i=at(c);while(i>o.length&&i<16384){G.cells(1);o.push('')}G.cells(1);o.push(G.text(all(c,'Data').map(x=>x.textContent.trim()).join(' ')))});if(o.some(Boolean))G.row();return o}).filter(r=>r.some(Boolean))})).filter(x=>x.rows.length);
    if(s.length)return s;throw R.fail('bad','קובץ האקסל ריק או פגום.')}
  if(/<table[\s>]/i.test(t)){const G=R.gauge(),s=[...new DOMParser().parseFromString(R.tags(t),'text/html').querySelectorAll('table')].map(x=>{G.sheet();return{name:'',rows:[...x.rows].map(r=>{G.row();return [...r.cells].map(c=>{G.cells(1);return G.text(c.textContent.trim())})})}});
    if(s.length)return s;throw R.fail('bad','לא נמצאה טבלה בקובץ.')}
  return [{name:'',rows:csv(t,sep(t))}]}
/* Shared file helpers, passed to calculators through H(). Reuse these, do not write new copies. */
/* Excel serial date (e.g. 45658) -> Date, or null when the text is not a serial number. */
const xlDate=s=>{s=String(s??'').trim();return /^\d{5}(\.\d+)?$/.test(s)?new Date(1899,11,30+Math.floor(+s)):null};
/* Index of the first header in hdr that matches one of names (spaces normalised), or -1. */
const findCol=(hdr,names)=>{for(const n of names){const i=hdr.findIndex(h=>MosditExport.bare(h).replace(/\s+/g,' ').trim()===n);if(i>=0)return i}return -1};
function mk(s){s=String(s||'').trim();let m;const xd=xlDate(s);
  if(xd)return String(xd.getMonth()+1).padStart(2,'0')+'/'+xd.getFullYear();
  if(m=s.match(/^(\d{4})-(\d{1,2})/))return m[2].padStart(2,'0')+'/'+m[1];
  if(m=s.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})/))return m[2].padStart(2,'0')+'/'+(m[3].length===2?'20'+m[3]:m[3]);
  if(m=s.match(/^(\d{1,2})[\/.](\d{4})/))return m[1].padStart(2,'0')+'/'+m[2];return s}
const sacalRows=rows=>{const h=rows[0]||[],si=findCol(h,['סמל מוסד']),sn=findCol(h,['שם מוסד']);return rows.slice(1).map(r=>({inst:si<0?'':String(r[si]||'').trim().replace(/^0+/,''),iname:sn<0?'':String(r[sn]||'').trim(),m:mk(r[10]),cls:(r[11]||'').trim(),trk:(r[12]||'').trim(),st:num(r[15]),h:num(r[16]),cost:num(r[17]),sum:num(r[20])}))};
const mucRows=rows=>rows.slice(1).map(r=>({m:mk(r[1]),code:Math.round(num(r[6])),subj:(r[8]||'').trim(),units:num(r[11]),cost:num(r[13]),sum:num(r[14]),ud:(r[17]||'').trim()}));
function budget(m,t){
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl">
   <label class="f">קובץ SACAL (שכ״ל)<input id="bs" type="file" accept=".csv,.xlsx,.xls,text/csv"></label>
   <label class="f">קובץ MUCARIM (מוכרים)<input id="bm" type="file" accept=".csv,.xlsx,.xls,text/csv"></label>
   <label class="f">חודש תחולה<select id="bmon"></select></label></div>
   <div id="binst" style="margin-top:14px"></div>
   <p class="note" id="bsrc"></p><p class="note" id="bopen" role="status"></p><p class="note" role="status"><b id="bmix"></b></p></div>
    <div class="res"><div class="lab">תקציב כולל<span id="bml"></span>, אחרי השינויים</div><div class="big" id="btot"></div><dl id="bdl"></dl><div class="note" id="bctl"></div><div class="row"><button class="btn l" id="bsv">שמור בתיק</button><button class="btn l" id="bcp">העתקת סיכום</button></div></div></div>
   <div class="sec"><h2>שכ״ל לפי כיתה ומסלול</h2><p class="note">שנו „שעות חדש” לכל כיתה ומסלול שמשתנים. שורות עם שינוי מסומנות בצהוב.</p>
     <div class="scroll"><table><thead><tr><th>כיתה</th><th>מסלול</th><th class="n">תלמידים</th><th class="n">שעות</th><th class="n">שעות חדש</th><th class="n">עלות שעה</th><th class="n">לפני</th><th class="n">אחרי</th></tr></thead><tbody id="bst"></tbody><tfoot id="bsf"></tfoot></table></div></div>
   <div class="sec"><h2>מוכרים לחודש התחולה</h2><p class="note">סמנו אילו רכיבים מושפעים מהשינוי בשעות. ברירת מחדל: קודים ${AFF.join(', ')}. כדאי לאשר את הבחירה.</p>
    <div class="scroll"><table><thead><tr><th>מושפע</th><th class="n">קוד</th><th>נושא</th><th>יחידה</th><th class="n">יחידות</th><th class="n">עלות</th><th class="n">לפני</th><th class="n">הפרש</th><th class="n">אחרי</th></tr></thead><tbody id="bmt"></tbody><tfoot id="bmf"></tfoot></table></div></div>`+topicHist(t);
  const fill=()=>{const ms=[...new Set(B.sacal.map(r=>r.m).concat(B.muc.map(r=>r.m)))].filter(Boolean),when=x=>x.slice(3)+x.slice(0,2);ms.sort((a,b)=>when(a)<when(b)?-1:1); // 12/2026 comes before 01/2027
    if(!ms.includes(B.month))B.month=ms[ms.length-1]||'';
    $('#bmon').innerHTML=ms.map(x=>`<option ${x===B.month?'selected':''}>${esc(x)}</option>`).join('');
    $('#bsrc').textContent=!B.sacal.length&&!B.muc.length?'העלו את שני הקבצים של משרד החינוך, SACAL ו-MUCARIM, של המוסד (CSV או אקסל). הקבצים נקראים בדפדפן בלבד ולא נשמרים.':`נטענו ${B.sacal.length} שורות שכ״ל ו-${B.muc.length} שורות מוכרים. מוצגת תחולת ${B.month} בלבד, ללא רטרו.`;calc()};
  /* A saved budget keeps the changes the user made, never the rows of the files: the files are chosen again. */
  let want=null;
  let out={};
  const T1=Scope.target($('#binst'));
  /* both files are named <code>_<month>_<year>. Two codes mean the files of two institutions were mixed. */
  const codes=()=>{const {s,m}=B.code;T1.file(s||m);$('#bmix').textContent=s&&m&&s!==m?`שימו לב: לפי השמות, הקבצים שייכים לשני מוסדות (${s} ו-${m}), והסכום הכולל מערבב ביניהם. ודאו שבחרתם את הקבצים הנכונים.`:''};
  const calc=()=>{const S0=B.sacal.filter(r=>r.m===B.month),M0=B.muc.filter(r=>r.m===B.month);
    let h0=0,h1=0,s0=0,s1=0;
    $('#bst').innerHTML=S0.map((r,i)=>{const k=r.cls+'|'+r.trk,nh=B.hours[k]??r.h,ns=round(r.st*nh*r.cost);h0+=r.h;h1+=nh;s0+=r.sum;s1+=ns;
      return `<tr class="${nh!==r.h?'ch':''}"><td>${esc(r.cls)}</td><td>${esc(r.trk)}</td><td class="n">${nf.format(r.st)}</td><td class="n">${nf.format(r.h)}</td><td class="n"><input type="number" step="0.01" data-h="${esc(k)}" value="${esc(nh)}" aria-label="שעות חדש ${esc(r.cls)} מסלול ${esc(r.trk)}"></td><td class="n">${ils(r.cost)}</td><td class="n">${ils(r.sum)}</td><td class="n">${ils(ns)}</td></tr>`}).join('')||'<tr><td colspan="8" class="note">אין שורות שכ״ל לתחולה זו</td></tr>';
    $('#bsf').innerHTML=`<tr><td colspan="3">סה״כ</td><td class="n">${nf.format(h0)}</td><td class="n">${nf.format(h1)}</td><td></td><td class="n">${ils(s0)}</td><td class="n">${ils(s1)}</td></tr>`;
    const f=h0?h1/h0:1;let m0=0,md=0;
    $('#bmt').innerHTML=M0.map((r,i)=>{const k=r.code+'|'+i,a=B.aff[k]??AFF.includes(r.code),d=a?r.sum*(f-1):0;m0+=r.sum;md+=d;
      return `<tr class="${d?'ch':''}"><td><input type="checkbox" data-a="${esc(k)}" ${a?'checked':''} aria-label="מושפע ${esc(r.subj)}"></td><td class="n">${r.code}</td><td>${esc(r.subj)}</td><td>${esc(r.ud)}</td><td class="n">${nf.format(r.units)}</td><td class="n">${ils(r.cost)}</td><td class="n">${ils(r.sum)}</td><td class="n">${d?ils(d):'-'}</td><td class="n">${ils(r.sum+d)}</td></tr>`}).join('')||'<tr><td colspan="9" class="note">אין שורות מוכרים לתחולה זו</td></tr>';
    $('#bmf').innerHTML=`<tr><td colspan="6">סה״כ מוכרים</td><td class="n">${ils(m0)}</td><td class="n">${ils(md)}</td><td class="n">${ils(m0+md)}</td></tr>`;
    const before=m0+s0,after=m0+md+s1;out={before,after,m0,md,s0,s1,f};
    $('#bml').textContent=B.month?' לחודש '+B.month:'';$('#btot').textContent=B.sacal.length||B.muc.length?ils0(after):'—';
    $('#bdl').innerHTML=!B.sacal.length&&!B.muc.length?'':`<dt>מוכרים</dt><dd>${ils0(m0+md)}</dd><dt>שכ״ל</dt><dd>${ils0(s1)}</dd><dt>לפני השינוי</dt><dd>${ils0(before)}</dd><dt>הפרש</dt><dd>${after-before>=0?'\u200e+':''}${ils0(after-before)}</dd><dt>מקדם שינוי שעות</dt><dd>${f.toFixed(4)}</dd>`;
    const ctl=Math.abs(B.sacal.filter(r=>r.m===B.month).reduce((a,r)=>a+r.sum,0)-s0)+Math.abs(B.muc.filter(r=>r.m===B.month).reduce((a,r)=>a+r.sum,0)-m0);
    $('#bctl').textContent=!B.sacal.length&&!B.muc.length?'':ctl<0.01?'בקרה: סכומי השורות תואמים לקבצים (הפרש 0).':'בקרה: הפרש של '+ils(ctl)+' מול הקבצים';};
  m.addEventListener('input',e=>{const h=e.target.dataset.h,a=e.target.dataset.a;if(h!=null){B.hours[h]=num(e.target.value);calc()}else if(a!=null){B.aff[a]=e.target.checked;calc()}});
  $('#bmon').onchange=e=>{B.month=e.target.value;B.hours={};B.aff={};want=null;calc()};
  const turn={s:0,m:0};   // a newer choice wins over an older file that is still being read
  const load=async(inp,kind)=>{const f=inp.files[0],my=++turn[kind];if(!f)return;try{const take=kind==='s'?sacalRows:mucRows,dated=L=>L.some(r=>/^\d\d\/\d{4}$/.test(r.m)),got=take(await readFile(f,0,{fits:r=>dated(take(r))}));if(my!==turn[kind]||!m.isConnected)return;
      /* another file, or the two files swapped, has no month in its month column. Nothing is replaced then. */
      if(!dated(got)){inp.value='';$('#bopen').textContent=`הקובץ ${f.name} לא נקלט: לא נמצא בו חודש תחולה במבנה של קובץ ${kind==='s'?'SACAL':'MUCARIM'}. בדקו שבחרתם את הקובץ הנכון.`;return}
      $('#bopen').textContent='';
      const was={month:B.month,code:B.code[kind],hours:B.hours,aff:B.aff,muc:B.muc.filter(r=>r.m===B.month)},typed=Object.keys(was.hours).length+Object.keys(was.aff).length;
      if(kind==='s')B.sacal=got;else B.muc=got;B.hours={};B.aff={};
      B.code[kind]=(f.name.match(/^0*(\d{1,9})_\d{1,2}_\d{4}/)||[])[1]||'';codes();
      const mm=f.name.match(/_(\d{1,2})_(\d{4})/);if(mm)B.month=mm[1].padStart(2,'0')+'/'+mm[2];
      if(want){const has=B.sacal.concat(B.muc).some(r=>r.m===want._month);if(has){B.month=want._month;B.hours={...want._hours};B.aff={...want._aff}}
        fill();$('#bopen').textContent=!has?`בקובץ אין שורות לחודש ${want._month} של החישוב השמור.`:!B.sacal.length||!B.muc.length?'השינויים השמורים הוחזרו. בחרו גם את הקובץ השני, אם היה.':Math.abs(out.before-want._before)<1?'השינויים השמורים הוחזרו, והסכום לפני השינוי זהה לזה שנשמר.':'שימו לב: הסכום לפני השינוי שונה מזה שנשמר. ודאו שאלה אותם קבצים.'}
      else{fill();
        /* what was typed for this month stays when the second file, or a corrected one, comes in. Another month or institution starts clean */
        if(typed){let left=0;if(B.month===was.month&&!(was.code&&B.code[kind]&&was.code!==B.code[kind])){const S1=new Set(B.sacal.filter(r=>r.m===B.month).map(r=>r.cls+'|'+r.trk)),M1=B.muc.filter(r=>r.m===B.month);
            for(const k in was.hours)if(S1.has(k)){B.hours[k]=was.hours[k];left++}
            for(const k in was.aff){const i=+k.split('|')[1],o=was.muc[i],n=M1[i];if(o&&n&&o.code===n.code&&o.ud===n.ud){B.aff[k]=was.aff[k];left++}}calc()}
          $('#bopen').textContent=left===typed?'מה ששיניתם בטבלאות נשאר. אפשר לבדוק אותו מול הקובץ החדש.':left?`נשארו ${left} מתוך ${typed} שינויים שהקלדתם. לשאר אין שורה מתאימה בקובץ החדש.`:'הקובץ הוא של חודש או מוסד אחר, או שאין בו אותן שורות, ולכן השינויים שהקלדתם קודם לא נשארו.'}}
      toast('הקובץ נטען')}catch(er){toast(er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.')}};
  $('#bs').onchange=e=>load(e.target,'s');$('#bm').onchange=e=>load(e.target,'m');
  $('#bsv').onclick=()=>{if(!B.sacal.length&&!B.muc.length){toast('אין עדיין נתונים לשמירה');return}const tag=T1.tag();if(!tag){toast('בחרו לאיזה מוסד שייך החישוב, או „בלי מוסד”');return}saveCalc(t.id,'תקציב כולל לחודש '+B.month,ils0(out.after),'לפני '+ils0(out.before),{_month:B.month,_hours:{...B.hours},_aff:{...B.aff},_before:out.before},tag)};
  $('#bcp').onclick=async()=>{if(!B.sacal.length&&!B.muc.length){toast('אין עדיין נתונים');return}const txt=`תקציב כולל לחודש ${B.month} (ללא רטרו)\nמוכרים: לפני ${ils(out.m0)} | הפרש ${ils(out.md)} | אחרי ${ils(out.m0+out.md)}\nשכ״ל: לפני ${ils(out.s0)} | הפרש ${ils(out.s1-out.s0)} | אחרי ${ils(out.s1)}\nסה״כ: לפני ${ils(out.before)} | אחרי ${ils(out.after)}`;
    MosditExport.copy(txt,'הסיכום הועתק')};
  fill();codes();
  reopen(m,t,(o,c)=>{want=o;Object.assign(B,{sacal:[],muc:[],month:'',hours:{},aff:{},code:{}});codes();T1.use(c.inst);fill();$('#bopen').textContent=`נפתח חישוב שמור לחודש ${o._month}. בחרו שוב את הקבצים של החודש, והשינויים שעשיתם יוחזרו.`});
}

/* ---------- routing ---------- */
/* The monthly budget and מיתר share one screen, in tabs. #mitar opens the same screen on the מיתר tab. */
const BTABS=[['calc','תקציב חודשי (מוכרים + שכ״ל)'],['mitar','תשלומי מיתר'],['parts','רכיב לפי חודש'],['files','דוחות לפי חודש']];
const FTYPES={mitar:'דוח מיתר',summary:'הדפסת ריכוז תשלומים',moe:'אישור תשלום של משרד החינוך',bank:'דף בנק',other:'מסמך אחר'};
const monthName=k=>{const [y,mo]=String(k).split('-');return mo?new Date(+y,+mo-1,1).toLocaleDateString('he-IL',{month:'long',year:'numeric'}):k};
async function budgetFiles(m){
  const now=new Date(),cur=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
  m.innerHTML=`<div class="calc"><div class="panel"><h2>שמירת דוחות לפי חודש</h2>
   <div class="fl"><label class="f">חודש<input id="lfm" type="month" placeholder="למשל 09/2026" value="${cur}"></label>
   <label class="f">סוג<select id="lft">${Object.entries(FTYPES).map(([k,n])=>`<option value="${k}">${esc(n)}</option>`).join('')}</select></label>
   <label class="f">קובץ<input id="lff" type="file" accept=".csv,.xlsx,.xls,.pdf,image/*"></label></div>
   <div class="row"><button class="btn" id="lfs" type="button">שמירה</button></div>
   <p class="note">הקבצים נשמרים רק בדפדפן הזה במכשיר הזה, ולא נשלחים לשרת. במכשיר אחר הם לא יופיעו, וניקוי נתוני הגלישה מוחק אותם.</p></div>
  <div class="panel"><h2>חיבור ישיר למיתר</h2><p class="note">בפיתוח. כדי למשוך את הנתונים ישירות ממיתר צריך גישה מורשית ממשרד החינוך. עד אז מורידים את הקובץ ממיתר ושומרים אותו כאן.</p><button class="btn l" type="button" disabled>חיבור למיתר (בקרוב)</button></div></div>
  <div class="sec"><h2>הארכיון לפי חודש</h2><div id="lfl"><p class="note">טוען…</p></div></div>`;
  const q=s=>m.querySelector(s),L=window.LocalFiles;
  if(!L||!L.available()){q('#lfl').innerHTML='<div class="empty">הדפדפן הזה לא מאפשר שמירת קבצים במכשיר.</div>';q('#lfs').disabled=true;return}
  let uid;try{uid=await Backend.uid()}catch(e){q('#lfl').innerHTML='<div class="empty">כדי לשמור קבצים צריך להיכנס למערכת. רעננו את הדף והיכנסו שוב.</div>';q('#lfs').disabled=true;return}
  const size=b=>b>1048576?nf.format(b/1048576)+' MB':Math.max(1,Math.round(b/1024))+' KB';
  const draw=async()=>{let fs=[];try{fs=(await L.list(uid)).filter(f=>f.month)}catch(e){q('#lfl').innerHTML='<div class="empty">אי אפשר לקרוא את הקבצים השמורים במכשיר. רעננו את הדף ונסו שוב.</div>';return}
    if(!fs.length){q('#lfl').innerHTML='<div class="empty">עדיין לא נשמרו קבצים במכשיר הזה.</div>';return}
    const months=[...new Set(fs.map(f=>f.month))].sort().reverse();
    q('#lfl').innerHTML=months.map(mo=>`<div class="panel"><h2>${esc(monthName(mo))}</h2><div class="scroll"><table class="rt"><tbody>${fs.filter(f=>f.month===mo).sort((a,b)=>b.ts-a.ts).map(f=>`<tr><td>${esc(FTYPES[f.type]||f.type)}</td><td>${esc(f.name)}</td><td class="n">${size(f.size)}</td><td>${esc(new Date(f.ts).toLocaleDateString('he-IL'))}</td><td><button class="btn l" type="button" data-lfo="${esc(f.id)}">הורדה</button> <button class="btn g" type="button" data-lfd="${esc(f.id)}" data-ask="${esc(f.name)}">מחיקה</button></td></tr>`).join('')}</tbody></table></div></div>`).join('');
    m.querySelectorAll('[data-lfo]').forEach(b=>b.onclick=()=>L.download(uid,b.dataset.lfo));
    m.querySelectorAll('[data-lfd]').forEach(b=>b.onclick=async()=>{await L.del(uid,b.dataset.lfd);toast('הקובץ נמחק מהמכשיר');Trail.log('מחיקת קובץ מהמכשיר','','budget');draw()})};
  q('#lfs').onclick=async()=>{const f=q('#lff').files[0],mo=q('#lfm').value,ty=q('#lft').value;
    if(!f)return toast('בחרו קובץ');if(!/^\d{4}-\d{2}$/.test(mo))return toast('בחרו חודש');
    if(f.size>50*1048576)return toast('הקובץ גדול מ-50 MB. בחרו קובץ קטן יותר');
    try{const old=await L.twin(uid,{month:mo,type:ty},f);if(old){q('#lff').value='';return toast('הקובץ הזה כבר שמור ל'+monthName(mo)+(old.name===f.name?'':' בשם '+old.name))}
      await L.add(uid,{month:mo,type:ty,name:f.name},f);q('#lff').value='';toast('נשמר במכשיר: '+FTYPES[ty]+', '+monthName(mo));Trail.log('שמירת קובץ במכשיר',FTYPES[ty]+', '+monthName(mo),'budget');draw()}catch(e){toast('השמירה נכשלה. ייתכן שאין מספיק מקום במכשיר.')}};
  draw()}
function budgetPage(m,t,tab){
  const tabs=BTABS.filter(([k])=>k==='files'||Lic.has(k==='calc'||k==='parts'?'budget':k));
  if(!tabs.some(x=>x[0]===tab))tab=tabs[0][0];
  m.innerHTML=topicHead(t)+`<div class="seg btabs" role="group" aria-label="חלקי המסך">${tabs.map(([k,n])=>`<button type="button" data-bt="${k}" aria-pressed="${k===tab}">${esc(n)}</button>`).join('')}</div><div id="bbody"></div>`;
  const draw=k=>{m.querySelectorAll('[data-bt]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.bt===k));
    const o=m.querySelector('#bbody'),b=o.cloneNode(false);o.replaceWith(b);
    if(k==='calc')budget(b,Object.assign({},t,{sub:true}));
    else if(k==='mitar'&&window.MosditCalcs)window.MosditCalcs.mitar(b,Object.assign({},topicById('mitar'),{sub:true}),H());
    else if(k==='parts')MosditMucarim.componentsTab(b,H());
    else budgetFiles(b)};
  m.querySelectorAll('[data-bt]').forEach(b=>b.onclick=()=>draw(b.dataset.bt));draw(tab)}
const R={budget:(m,t)=>budgetPage(m,t,'calc'),mitar:(m,t)=>budgetPage(m,topicById('budget'),'mitar'),vat,loan,dates};
const H=()=>({fillFields,esc,num,nf,nf0,ils,ils0,toast,saveCalc,topicHead,topicHist,formState,reopen,opens:id=>!!(opening&&opening.topic===id),readFile,readBook,csv,xlDate,findCol,put,del,items:kind=>kind==='calc'?calcs():rows().filter(x=>x.kind===kind),own:kind=>S.items.filter(x=>x.kind===kind),sacalRows});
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
  try{if(MosditDemo.off(m,id));else if(id==='dashboard')dashboard(m);else if(id==='account')window.MosditAccount(m);else if(id==='delete-data')window.MosditAccountData.deletionPage(m);else if(id==='backup')window.MosditBackup.page(m);else if(id==='admin')window.MosditAdmin.page(m);else if(id==='license')Lic.page(m);
  else if((id==='new-topic'||id.startsWith('edit-'))&&!Lic.has('custom'))Lic.notIncluded(m,'נושאים אישיים');
  else if(id==='new-topic')newTopic(m);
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
  else if(id.startsWith('edit-')){const c=topicsCustom().find(x=>x.key===id.slice(5));c?newTopic(m,c):dashboard(m)}
  else{const t=topicById(id);if(!t)dashboard(m);else if(!allowed(t.inside?topicById(t.inside):t))Lic.notIncluded(m,t.name);else if(t.custom)custom(m,t);else if(R[t.id])R[t.id](m,t);else if(window.MosditCalcs&&window.MosditCalcs[t.id])window.MosditCalcs[t.id](m,t,H());else dashboard(m)}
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
  stop(timedOut){MosditDrafts.reset(timedOut);made=null;visit++;hideChanged();Trail.stop();openTasks.clear();holdBy='';taskTab=-1;clearTimeout(sayT);said='';$('#say').textContent='';S.items=[];opening=null;window.MosditExport.clear();Object.assign(B,{sacal:[],muc:[],month:'',hours:{},aff:{},code:{}}); // loaded files too
    if(window.MosditDocs)MosditDocs.clear();MosditRequests.reset();MosditMembers.reset();MosditShared.reset();
    /* the screens that hold data in memory. One that did not load yet holds nothing */
    ['MosditPayments','MosditIntake','MosditPeople','OrgBudget','MosditScenarios','MosditCash','MosditBankTrial','MosditBankCard','MosditAttention','MosditOverview','MosditSteps','MosditMonthly','MosditInstitution','MosditParents','MosditFunds','MosditStudents','MosditMucarim','MosditJobCheck','MosditStrength','MosditAudit','MosditMailIn','MosditFiles','MosditVault','MosditProcedure','MosditRules'].forEach(n=>{if(window[n])window[n].reset()});
    window.MosditSearch.clear();MosditInfo.stop();Scope.stop();View.stop();$('#main').innerHTML='';$('#nav').innerHTML='';document.title='מוסדית';first=true},
  topicName:id=>(topicById(id)||{}).name||'',fill:fillFields,
  /* may this user open the screen? used by the guide (info.js) */
  canOpen:id=>{const t=topicById(id);return id==='new-topic'?Lic.has('custom'):!t||allowed(t.inside?topicById(t.inside):t)},
  /* used by the calendar (info.js) */
  tasks:()=>tasks(),putTask:o=>put(o),newTask:o=>putNew(o),delTask:k=>del(k),
  route:()=>route()
};

})();
