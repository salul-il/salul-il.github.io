/* docread.js: reads a licensing document in the browser and suggests which document it is and until when it is valid
   (M-132, M-131). Nothing is sent and nothing is saved here: docs.js shows the suggestion, and a person approves it.
   Rules only. When the rules do not agree on one answer, the answer stays empty and the user fills it in. */
(function(){
"use strict";
/* How each document names itself. The ids are those of licensing-docs.js; the requirements stay there. */
const KIND=[
  ['infra',/התאמת ה?תשתית/],
  ['safety',/אישור בטיחות\s*[\/ו,]?\s*ו?מוכנות|אישור בטיחות(?! אש)|אישור מוכנות שנתי/],
  ['elec1',/חשמלאי[ -]בודק|(?:בדיקת|תקינות) (?:מתקן|מערכת) ה?חשמל/],
  ['elec2',/בדיקה (?:חזותית|ויזואלית)|(?:בדיקת|תקינות) מכשירי ה?חשמל|מכשירי ה?חשמל.{0,40}חשמלאי מוסמך|חשמלאי מוסמך.{0,40}מכשירי ה?חשמל/],
  ['fire',/אישור (?:מוכנות ל)?כיבוי|(?:אישור|תקינות|בדיקת|תחזוקת).{0,40}(?:כיבוי|גילוי) ?(?:ו?(?:גילוי|כיבוי) )?אש|כבאות|בטיחות אש/],
  ['health',/אישור (?:בריאות|תברוא|משרד הבריאות)|תברואה|בריאות הסביבה|חוות דעת תברוא/],
  ['declare',/טופס התחייבות|התחייבות והצהר/],
  ['use',/(?:חוזה|הסכם|הארכת) שכירות|שכירות (?:בלתי|לא) מוגנת|נסח (?:רישום|טאבו)|פנקס(?:י)? ה?זכויות|הקצאת (?:ה?מבנה|ה?קרקע)|אישור הקצאה/],
  ['permit',/היתר (?:ל)?בני+ה/],
  ['teachers',/(?:רשימת|מצבת) (?:עובדי )?ה?(?:חינוך|הוראה|מורים|עובדי ה?חינוך|עובדי ה?הוראה)/],
  ['service',/רשימת עובדי ה?שירות/],
  ['pupils',/(?:רשימת|מצבת) ה?תלמידים/],
  ['plans',/תשריט/],
  ['insur',/אישור (?:קיום |עריכת )?ביטוח|פוליס(?:ה|ת)/],
  ['nihul',/ניהול תקין/],
  ['tax',/ניכוי מס(?: הכנסה)? במקור|ניהול (?:פנקסי חשבונות|ספרים)/],
  ['recog',/בקשה להכרה/],
  ['form',/טופס ה?בקשה (?:ל?רישיון|לרישוי|לקבלת רישיון)|בקשה לרישיון/],
  ['plan',/תו?כנית ה?לימודים/],
  ['timetable',/מערכת ה?שעות/],
  ['corp',/תעודת (?:רישום|התאגדות)|תעודה בדבר רישום|תקנון ה?עמותה|נסח חברה/],
  ['license',/רישיון (?:ל?הפעל|ל?קיום|לקיים|ה?מוסד|בית ה?ספר|ל?בית ספר|ה?גן|לגן)|^רישיון$|רישיון לפי חוק|תעודת רישיון/]];
/* documents that carry an end date. In the others a date in the text is only offered, never filled in */
const DATED=['use','health'];

const flat=s=>String(s).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'').replace(/[״“”]/g,'"').replace(/[׳‘’`]/g,"'").replace(/[־–—]/g,'-').replace(/\s+/g,' ').trim();
const linesOf=t=>String(t).split('\n').map(flat).filter(Boolean);
const own=d=>{const n=flat(d.name).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return n.length>3?new RegExp(n):null};

/* ---------- which document ---------- */
/* The title decides, not a mention: a declaration names half of the other documents. A title is one of the first lines, or
   the subject line of a letter. {id, maybe: the ids that were too close to choose between, by} */
const TOP=10;
function kind(lines,name,extra){
  const rules=KIND.concat((extra||[]).map(d=>[d.id,own(d)]).filter(x=>x[1])),score={},put=(id,n)=>{if(!(score[id]>=n))score[id]=n};
  lines.forEach((l,i)=>{const subject=/^(?:ה?נדון|נושא)\s*:?/.test(l);if(i>=TOP&&!subject)return;
    /* two names in one line: the first one is the title */
    const hits=rules.map(([id,re])=>[id,l.search(re)]).filter(x=>x[1]>=0).sort((a,b)=>a[1]-b[1]);
    hits.forEach(([id,at],k)=>put(id,(subject?10:9-i*.5-(at>12?2:0))-(l.length>90?3:0)-k*1.5))});
  const f=flat(String(name||'').replace(/\.[a-z0-9]{2,5}$/i,'').replace(/[_+-]/g,' '));
  const byName=f&&rules.filter(([,re])=>re.test(f)).map(x=>x[0]);
  if(byName&&byName.length===1){const id=byName[0];score[id]=(score[id]||0)+(score[id]?3:4)}
  const L=Object.entries(score).sort((a,b)=>b[1]-a[1]);
  if(!L.length)return {id:'',maybe:[]};
  const near=L.filter(x=>L[0][1]-x[1]<1).map(x=>x[0]);
  return near.length>1?{id:'',maybe:near}:{id:L[0][0],maybe:[],by:lines.length&&L[0][1]!==4?'text':'name'}}

/* ---------- until when ---------- */
const GAP='[^\\d\\n]{0,40}?';
const UNTIL=[
  [5,new RegExp('(?:בתוקף|תקף|תקפה|תוקפ[הו]|תוקף)'+GAP+'(?:^|[\\s:-])ו?עד(?=[\\s:-])','g')],
  [5,/(?:תאריך|מועד) (?:פקיעת? ?ה?תוקף|פקיעה|תפוגה|תום ה?תוקף|סיום ה?(?:תוקף|שכירות|הסכם|חוזה|ביטוח))/g],
  [5,/(?:תסתיים|יסתיים|מסתיימת|מסתיים|תפוג|יפוג|פג תוקפו|פג תוקפה|יפקע|תפקע)(?= )/g],
  [3,/(?:^|[\s:-])ו?עד (?:ל?יום|ל?תאריך|ליום|לתאריך)(?=[\s:-])/g],
  [3,/(?:^|[\s:-])ו?עד(?=\s*-?\s*(?:ה-?)?\d)/g],
  [2,/(?:בתוקף|תוקפו|תוקפה|תוקף)(?=[\s:-])/g],
  /* the next check is not an end date: it is offered, and never filled in */
  [1,/(?:בדיקה|ביקורת) הבאה/g]];
/* a deadline for the reader, an option to extend, or a date from which it is valid */
const NOT=/להגיש|הגשת|להמציא|לשלוח|להעביר|לשלם|תשלום|[ית]שול[םמ]|לחדש את|לתקן|אופצי|הארכה נוספת|לא יאוחר/;
/* the first date after the words, only when it is written with its own year: a date without a year would be a guess.
   MosditMail.dates() reads every way of writing a date, so the text is given to it one letter longer each time */
const YEAR=/\d[./-]\d{1,2}[./-](?:\d{4}|\d{2})$|\d{4}-\d{1,2}-\d{1,2}$|(?:ינואר|פברואר|מרץ|מרס|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר),?\s*\d{4}$|[א-ת]'?,?\s+(?:ה')?תש[א-ת"]{1,5}$/;
const FROM=/החל|מיום|מתאריך|מה-|(?:^|[\s:])מ-?\s*\d/;
function next(s,ref){
  for(let i=6;i<=s.length;i++){if(/[\d"א-ת]/.test(s[i]||''))continue;const t=s.slice(0,i);if(!YEAR.test(t))continue;
    const f=window.MosditMail.dates(t,ref).filter(x=>!x.calc);if(f.length)return FROM.test(t)?'':f[0].d}
  return ''}
/* {x: the date, or '' when there is none or more than one good answer, list: [{d, why}]} */
function until(lines,today){
  const found=new Map(),put=(d,n,why)=>{const o=found.get(d);if(!o||o.n<n)found.set(d,{d,n,why:why.slice(0,160)})};
  lines.forEach((l,i)=>{for(const [n,re] of UNTIL)for(const m of l.matchAll(re)){
    const end=m.index+m[0].length,before=l.slice(Math.max(0,m.index-45),m.index);let rest=l.slice(end,end+60),why=l,d=next(rest,today),k=0;
    /* the value may be written in the line below, as in a table */
    if(!d&&!/\d/.test(rest)&&lines[i+1]){rest=lines[i+1].slice(0,60);d=next(rest,today);why=l+' '+lines[i+1];k=1}
    /* "until" alone may be a deadline for the reader: it counts only in a line about validity or a period */
    const weak=n===3&&!/תוקף|תקף|תקופ|מיום|(?:^|\s)מ-?\s*\d/.test(l.slice(0,end));
    if(d)put(d,weak?(NOT.test(before)?0:1):n-k-(NOT.test(before)?4:0),why)}});
  const list=[...found.values()].filter(x=>x.n>0).sort((a,b)=>b.n-a.n||(a.d<b.d?1:-1)),top=list.filter(x=>x.n===(list[0]||{}).n);
  return {x:top.length===1&&top[0].n>=2?top[0].d:'',list:list.slice(0,4).map(({d,why})=>({d,why}))}}
/* 31 August of the school year written in the document, for documents of one school year. '' when there is none, when there
   are several, or when it is far from today, which is more likely a year that was read wrong */
function schoolYear(lines,today){const y=new Set(),t=lines.slice(0,60).join(' ').replace(/["']/g,'');
  for(const [n,h] of Object.entries(window.MosditCohort.HEB))if(new RegExp('(?<![א-ת])ה?'+h.replace(/["'׳״”“]/g,'')+'(?![א-ת])').test(t))y.add(+n);
  const n=[...y][0];return y.size===1&&Math.abs(n-today.slice(0,4))<=3?n+'-08-31':''}

/* docs: the documents of this institution (licensing-docs.js, and those the user added) */
function suggest(text,name,docs,today){
  const lines=linesOf(text),k=kind(lines,name,docs.filter(d=>d.own)),u=until(lines,today),year=schoolYear(lines,today);
  /* the date that fits a given document */
  const dateFor=d=>{if(!d)return '';if(d.annual)return year||u.x;return d.exp||DATED.includes(d.id)?u.x:''};
  return {id:docs.some(d=>d.id===k.id)?k.id:'',other:k.id&&!docs.some(d=>d.id===k.id)?k.id:'',maybe:k.maybe.filter(id=>docs.some(d=>d.id===id)),by:k.by||'',
    list:year&&!u.list.some(x=>x.d===year)?u.list.concat({d:year,why:'סוף שנת הלימודים שכתובה במסמך'}):u.list,dateFor,year,
    empty:(String(text).match(/_{4,}/g)||[]).length>=6}}

/* ---------- the file ---------- */
/* {text, scanned: pages read from a picture, blank: pages that were not read} */
async function read(file,readBook,progress){
  const R=window.MosditReaders;if(!file.size)throw R.fail('bad','הקובץ ריק. בחרו קובץ אחר.');
  /* a PDF may cut one word into pieces ("תשפ" and "ז"): pieces that touch are one word */
  const join=L=>L.map(l=>l.items.reduce((t,i,n)=>t+(n&&l.items[n-1].x0-i.x1>i.h*.12?' ':'')+i.s,'')).join('\n'),image=/^image\//.test(file.type)||/\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name);
  if(image){const L=await R.imageLines(file);return {text:join(L),scanned:1,blank:0}}
  const buf=await R.bytes(file),k=R.kind(buf);
  if(k==='pdf'){let L=await R.pdfLines(buf);if(!L.length&&L.blank)L=await R.pdfLines(buf,{scan:true,progress});return {text:join(L),scanned:L.scanned.length,blank:L.blank}}
  if(k==='xlsx'||k==='xls'||/\.csv$/i.test(file.name)){const s=await readBook(file);return {text:s.map(x=>[x.name,...x.rows.slice(0,60).map(r=>r.join(' '))].join('\n')).join('\n'),scanned:0,blank:0}}
  throw R.fail('type','אפשר לקרוא קובץ PDF, תמונה או אקסל. את הפרטים אפשר למלא ביד.')}
window.MosditDocRead=Object.freeze({read,suggest,kind,until});
})();
