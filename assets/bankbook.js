/* bankbook.js: reads a bank account's movements (xlsx, xls, CSV), builds a cash-basis trial balance from them
   and matches them to amounts that should have arrived. No screen here. Runs in the browser only: descriptions may
   hold names and are never sent. Two layouts are known: the bank's own export (with headings) and a sheet without
   headings where each movement has a debit account and a credit account. Anything else is refused, not guessed. */
(function(){
"use strict";
const r2=n=>Math.round(n*100)/100,flat=s=>String(s??'').replace(/["'״׳]/g,'').replace(/\s+/g,' ').trim();
const amt=v=>{const s=MosditExport.signed(v);if(!s)return null;const n=MosditExport.thousands(v)?Number(s):NaN;return isFinite(n)?n:NaN};
const iso=(y,m,d)=>{const x=new Date(y,m-1,d);return x.getMonth()===m-1&&x.getDate()===d?`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`:''};
/* a date in any usual form (Excel serial, 2026-09-01, 1.9.26) as yyyy-mm-dd, or '' */
function day(v,xlDate){const s=String(v??'').trim(),x=xlDate(s);if(x)return iso(x.getFullYear(),x.getMonth()+1,x.getDate());
  let m=/^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);if(m)return iso(+m[1],+m[2],+m[3]);
  m=/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})(?!\d)/.exec(s);return m?iso(+m[3]<100?2000+ +m[3]:+m[3],+m[2],+m[1]):''}
const COLS={date:['תאריך','תאריך פעולה','תאריך הפעולה'],vdate:['תאריך ערך','יום ערך'],debit:['חובה','בחובה'],credit:['זכות','בזכות'],text:['תאור','תיאור','תאור פעולה','תיאור פעולה','תיאור הפעולה','פרטים','הפעולה'],bal:['יתרה','יתרה בשח','יתרה מצטברת'],ref:['אסמכתא','אסמכתה'],cat:['סיווג','קטגוריה','סעיף']};

/* does the running balance follow from the movements? returns the opening balance and the number of breaks */
function follow(rows,open){
  let at=open,sum=0,seen=0;const gaps=[];
  rows.forEach(r=>{sum=r2(sum+r.net);if(r.bal==null)return;seen++;if(at==null){at=r2(r.bal-sum);open=at}else if(Math.abs(at+sum-r.bal)>.02)gaps.push(r.date);at=r.bal;sum=0});
  return{open,breaks:gaps.length,gaps,seen,close:at==null?null:r2(at+sum)}}
/* another file of the same account. Files overlap, so each day is taken whole from the file that has more movements
   on it (a day may be cut in the middle at the edge of a file), and nothing is counted twice */
function merge(a,b){
  const by=l=>{const m=new Map();l.forEach(r=>{if(!m.has(r.date))m.set(r.date,[]);m.get(r.date).push(r)});return m},A=by(a),B=by(b);
  B.forEach((l,d)=>{if(!A.has(d)||l.length>=A.get(d).length)A.set(d,l)});
  return [...A.keys()].sort().flatMap(d=>A.get(d))}

function finish(rows,open,kind,warn){
  let f=follow(rows,open);
  if(f.breaks){const b=rows.slice().reverse(),g=follow(b,open);if(g.breaks<f.breaks){rows=b;f=g}}
  if(f.breaks)warn.push(`ב-${f.breaks} מקומות היתרה בדף הבנק לא ממשיכה את השורה הקודמת. ייתכן שחסרות תנועות.`);
  else if(!f.seen)warn.push('אין בקובץ יתרות, ולכן אי אפשר לבדוק שלא חסרות תנועות.');
  const years={};rows.forEach(r=>{const y=+r.date.slice(0,4);years[y]=(years[y]||0)+1});
  return{kind,rows,open:f.open,close:f.close,breaks:f.breaks,checked:f.seen,warn,years}}

function parse(rows,{findCol,xlDate}){
  const warn=[];let bad=0,comma=0,open=null;const out=[];
  const hi=rows.findIndex(r=>{const h=Array.from(r,flat);return findCol(h,COLS.debit)>=0&&findCol(h,COLS.credit)>=0&&findCol(h,COLS.text)>=0&&(findCol(h,COLS.date)>=0||findCol(h,COLS.vdate)>=0)});
  if(hi>=0){
    const h=Array.from(rows[hi],flat),c={};Object.keys(COLS).forEach(k=>c[k]=findCol(h,COLS[k]));const get=(r,k)=>c[k]>=0?r[c[k]]:'';
    rows.slice(hi+1).forEach(r=>{if(['debit','credit','bal'].some(k=>MosditExport.point(get(r,k)))){comma++;return}
      const text=String(get(r,'text')??'').trim(),d=amt(get(r,'debit')),k=amt(get(r,'credit')),b=amt(get(r,'bal')),date=day(get(r,'date'),xlDate)||day(get(r,'vdate'),xlDate);
      if(!date){if(/יתרת? פתיחה/.test(text)&&b!=null&&!isNaN(b)&&!out.length)open=b;else if(text&&(d||k)&&!/^סה/.test(flat(text)))bad++;return}
      if(Number.isNaN(d)||Number.isNaN(k)||Number.isNaN(b)||!d&&!k){if(d||k||Number.isNaN(b))bad++;return}
      out.push({date,net:r2((k||0)-(d||0)),text,ref:String(get(r,'ref')??'').trim(),cat:String(get(r,'cat')??'').trim(),bal:b})});
    if(!out.length&&comma)throw window.MosditReaders.fail('comma','דף הבנק לא נקלט. '+MosditExport.pointNote(comma));
    if(!out.length)return null;if(out.length>5e4)throw window.MosditReaders.fail('big','בקובץ יותר מ-50,000 תנועות. שמרו קובץ לתקופה קצרה יותר ונסו שוב.');
    if(comma)warn.push(MosditExport.pointNote(comma));if(bad)warn.push(`${bad} שורות עם סכום לא נקלטו, כי התאריך או הסכום לא ברור.`);
    return finish(out,open,'bank',warn)}
  /* debit account, credit account, description, reference, date, amount, balance. Accepted only when the balance proves it */
  const L=rows.filter(r=>/^\d+$/.test(flat(r[0]))&&/^\d+$/.test(flat(r[1]))&&day(r[4],xlDate)&&amt(r[5])>0&&!Number.isNaN(amt(r[6])));
  if(L.length<3||L.length<rows.filter(r=>r.filter(x=>flat(x)).length>3).length*.9)return null;
  const n={};L.forEach(r=>{[...new Set([flat(r[0]),flat(r[1])])].forEach(a=>n[a]=(n[a]||0)+1)});
  const own=Object.keys(n).sort((a,b)=>n[b]-n[a])[0];if(n[own]<L.length)return null;
  const o=rows.find(r=>/יתרת? פתיחה/.test(flat(r[2])));if(o&&amt(o[6])!=null&&!isNaN(amt(o[6])))open=amt(o[6]);
  const k=finish(L.map(r=>{const into=flat(r[0])===own;return{date:day(r[4],xlDate),net:into?amt(r[5]):-amt(r[5]),text:String(r[2]??'').trim(),ref:flat(r[3]),cat:'',acct:into?flat(r[1]):flat(r[0]),bal:amt(r[6])}}),open,'accounts',warn);
  return k.checked&&k.breaks<=k.checked*.05?Object.assign(k,{own}):null;
}
/* ask: what is not clear in the file is asked (bookcheck.js), also which of two accounts in two sheets */
async function read(file,H,{ask}={}){
  const F=window.MosditReaders.fail;if(file.size>window.MosditReaders.MAX)throw F('big','הקובץ גדול מדי.');
  let best=null,L=await H.readBook(file);if(ask)L=[{rows:await window.MosditBookCheck.one(L,{fits:r=>parse(r,H)})}];
  for(const s of L){const b=parse(s.rows,H);if(b&&(!best||b.rows.length>best.rows.length))best=b}
  if(!best)throw F('layout','לא זוהו בקובץ תנועות בנק. צריך קובץ אקסל או CSV שמורידים מאתר הבנק, עם העמודות תאריך, תיאור, חובה וזכות.');
  return best}

/* ---- trial balance on a cash basis ---- */
/* bank wording that the general account rules read wrongly or not at all */
const RULES=[[/ריבית|עמל(ה|ת|ות)|דמי ניהול/,{k:'finance'}],[/הלו+אה|הלוואות/,{k:'bank',why:'קבלה או החזר של הלוואה. היתרה מתחילת השנה לא מופיעה בדף הבנק'}],
  [/פי?קדו|^פקמ/,{k:'deposits',why:'הפקדה לפיקדון או פירעון שלו. היתרה מתחילת השנה לא מופיעה בדף הבנק'}],[/משכורות/,{k:'ex_teach',why:'אם כלול כאן שכר מינהלה, להעביר את חלקו לשורת שכר מינהלה'}],
  [/^(משיכת שיק|שיק|העברה|העברת|הפקדה|משיכה|זיכוי|חיוב)/,{k:'',why:'לפי התיאור בבנק אי אפשר לדעת על מה התשלום'}]];
/* a description without numbers and dates, so the same payment gets the same name every month */
const plain=s=>flat(s).replace(/[\d\/().,:*\-]+/g,' ').replace(/\s+/g,' ').trim()||'ללא תיאור';
function toTrial(book){
  const TB=window.TrialBalance,year=+Object.keys(book.years).sort((a,b)=>book.years[b]-book.years[a])[0],R=book.rows.filter(r=>+r.date.slice(0,4)===year),early=book.rows.filter(r=>+r.date.slice(0,4)<year);
  const G=new Map();
  R.forEach(r=>{const name=plain(r.text);
    /* without the user's own account or category, money in and money out are never set off against each other */
    const key=r.acct?'a'+r.acct:r.cat?'c'+r.cat:(r.net>0?'+':'-')+name;let g=G.get(key);
    if(!g)G.set(key,g={code:r.acct||'',net:0,n:0,cat:r.acct?'':r.cat,names:Object.create(null)});g.net-=r.net;g.n++;g.names[name]=(g.names[name]||0)+1});
  const accounts=[];let sum=0;
  G.forEach(g=>{const net=r2(g.net);sum+=net;if(!net)return;const name=g.cat||Object.keys(g.names).sort((a,b)=>g.names[b]-g.names[a])[0],a={code:g.code,name,net,sec:net<0?'inc':'act',srt:''},r=RULES.find(x=>x[0].test(name));
    Object.assign(a,r?r[1]:TB.classify(a));if(a.k&&!a.why)a.why='שויך לפי התיאור בבנק בלבד';accounts.push(a)});
  accounts.sort((a,b)=>Math.abs(b.net)-Math.abs(a.net));
  const warn=book.warn.slice(),skipped=book.rows.length-R.length;
  if(book.open!=null){const open=r2(book.open+early.reduce((s,r)=>s+r.net,0)),close=r2(open-sum);
    if(close)accounts.unshift({code:'',name:'יתרת הבנק בסוף התקופה',net:close,sec:'cash',srt:'',k:close>0?'cash':'bank',why:''});
    if(open)accounts.push({code:'',name:'יתרת הבנק בתחילת התקופה',net:-open,sec:'bal',srt:'',k:'skip',why:''})}
  else warn.push('אין בקובץ יתרה, ולכן יתרת הבנק לא נכנסה למאזן.');
  if(skipped)warn.push(`נקלטו רק התנועות של ${year}. ${skipped} תנועות משנים אחרות לא נספרו.`);
  const ms=R.map(r=>+r.date.slice(5,7));
  return{accounts,warn,flip:false,printed:[],bad:0,columns:null,name:'',year,months:Math.max(...ms)-Math.min(...ms)+1,
    confirm:['המאזן נבנה רק מהתנועות של חשבון בנק אחד. ידוע לי שהוא לא כולל חובות לספקים ולעובדים, הכנסות לקבל, פחת וחשבונות אחרים']};
}

/* ---- matching expected monthly amounts to deposits ----
   due: [{y,m,total}], credits: bank rows with net>0. The Ministry pays a month at its end or early in the next one.
   Only an exact amount (one deposit, or up to four together) counts as a match. */
const mi=(y,m)=>y*12+m-1,rm=r=>mi(+r.date.slice(0,4),+r.date.slice(5,7));
function match(due,credits,tol){
  const T=tol||1,used=new Set(),free=()=>credits.filter(c=>!used.has(c)),out=due.slice().sort((a,b)=>mi(a.y,a.m)-mi(b.y,b.m)).map(d=>({...d,hits:[],ok:false}));
  const span=d=>free().filter(c=>rm(c)>=mi(d.y,d.m)&&rm(c)<=mi(d.y,d.m)+2),take=(d,h)=>{d.hits=h;d.ok=true;h.forEach(c=>used.add(c))};
  out.forEach(d=>{if(d.total<=0)return;const c=span(d).filter(x=>Math.abs(x.net-d.total)<=T)[0];if(c)take(d,[c])});
  const combo=(L,left,n,i)=>{if(Math.abs(left)<=T)return [];if(!n)return null;for(;i<L.length;i++){if(L[i].net>left+T)continue;const r=combo(L,left-L[i].net,n-1,i+1);if(r)return [L[i],...r]}return null};
  out.forEach(d=>{if(d.ok||d.total<=0)return;const h=combo(span(d).slice(0,14),d.total,4,0);if(h&&h.length)take(d,h)});
  /* not matched: the deposits that arrived when this month is usually paid, for the user to look at */
  out.forEach(d=>{if(d.ok||d.total<=0)return;const a=mi(d.y,d.m),near=free().filter(c=>{const x=rm(c),q=+c.date.slice(8);return x===a&&q>=20||x===a+1&&q<20});d.hits=near;near.forEach(c=>used.add(c))});
  return{months:out,rest:free()}}
window.BankBook={read,parse,toTrial,match,merge,follow,day,plain};
})();
