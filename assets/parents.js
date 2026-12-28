/* parents.js: what each family is charged, what was paid and what is still open.
   Names of pupils and parents are kept in this browser only (LocalFiles note 'parents') and are never sent to the
   server. A list leaves the screen only as a file the user asks for: Excel (written in the journal, without names)
   or a file encrypted with a password. All amounts are counted in agorot. */
(function(){
"use strict";
const TYPES=['תשלומי חובה','תשלומי רשות','תל״ן','רכישת שירותים מרצון','שכר לימוד','תרומה','אחר'],CREDIT='יתרת זכות משנה קודמת',OPEN='יתרת פתיחה',HOW=['העברה בנקאית','אשראי','הוראת קבע','מזומן','שיק','אחר',CREDIT];
let D=null,unsure=false,cur='',tab='st',open='';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8),str=(v,n)=>String(v??'').trim().slice(0,n||80);
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'),today=()=>iso(new Date());
const dmy=d=>d?d.split('-').reverse().join('/'):'';
const isDate=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const [y,m,d]=v.split('-').map(Number);return iso(new Date(y,m-1,d))===v};
const ag=v=>window.MosditPayments.agorot(v),zero=v=>/^0+(\.0+)?$/.test(MosditExport.signed(v));
/* the same day in a later month; a day that the month does not have becomes its last day */
const later=(date,n)=>{const [y,m,d]=date.split('-').map(Number);return iso(new Date(y,m-1+n,Math.min(d,new Date(y,m+n,0).getDate())))};
const norm=s=>String(s??'').replace(/["'״׳`]/g,'').replace(/[\s\-–]+/g,' ').trim();
const classes=c=>String(c||'').split(',').map(norm).filter(Boolean);

/* ---------- counting ---------- */
/* what one pupil owes: every charge of their class, in the amount set for them if there is one, split to its months.
   A charge marked own (the opening balance) has no regular amount: only pupils with an amount of their own owe it */
const LATER=new Map(),laterOnce=(d,n)=>{const k=d+'|'+n;let x=LATER.get(k);if(!x){if(LATER.size>2000)LATER.clear();LATER.set(k,x=later(d,n))}return x};
function dues(set,kid){
  const out=[];set.charges.forEach(c=>{const o=set.over[kid.id+'|'+c.id],cl=classes(c.cls);
    if(o==null&&(c.own||cl.length&&!cl.includes(norm(kid.cls))))return;
    const total=o==null?c.ag:o,n=c.n||1,part=Math.floor(total/n);if(!total)return;
    for(let i=0;i<n;i++)out.push({c:c.id,date:laterOnce(c.due,i),ag:i?part:total-part*(n-1)})});
  return out.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0)}
/* A payment covers the charge it was given for, and what is left of it, or a payment without a charge, covers the
   oldest debts first. A payment dated in the future (a post-dated cheque) is not counted as paid until its date. */
/* mine: the payments of this pupil, from paysOf(set), when it is asked for many pupils */
const paysOf=set=>{const m=new Map();set.pays.forEach(p=>{const l=m.get(p.kid);l?l.push(p):m.set(p.kid,[p])});return m};
function account(set,kid,now,mine=set.pays.filter(p=>p.kid===kid.id)){
  const L=dues(set,kid).map(d=>({...d,left:d.ag,bare:d.ag})),P=mine.slice().sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0),paid=P.filter(p=>p.date<=now),wait=P.filter(p=>p.date>now);
  const cover=(list,k)=>{const rest=list.map(p=>{let a=p.ag;if(p.c)for(const d of L)if(d.c===p.c&&a){const x=Math.min(a,d[k]);d[k]-=x;a-=x}return a});
    let r=rest.reduce((s,x)=>s+x,0);for(const d of L){const x=Math.min(r,d[k]);d[k]-=x;r-=x}return r};
  const credit=cover(paid,'left');L.forEach(d=>d.bare=d.left);cover(wait,'bare');
  const sum=(l,k)=>l.reduce((s,x)=>s+x[k],0);
  return{list:L,total:sum(L,'ag'),paid:sum(paid,'ag'),open:sum(L,'left'),credit,wait:sum(wait,'ag'),late:sum(L.filter(d=>d.date<now),'bare'),due:sum(L.filter(d=>d.date<now),'ag'),dueOpen:sum(L.filter(d=>d.date<now),'left')}}
/* for the bank estimate: open amounts by date, post-dated payments on their own date, and debts that are late */
function expected(sets,now){
  const by={};let late=0,due=0,got=0;const add=(d,a)=>{if(a)by[d]=(by[d]||0)+a};
  sets.forEach(s=>{const of=paysOf(s);s.kids.forEach(k=>{const own=of.get(k.id)||[],a=account(s,k,now,own);late+=a.late;due+=a.due;got+=a.due-a.dueOpen;
    a.list.forEach(d=>{if(d.date>=now)add(d.date,d.bare)});own.forEach(p=>{if(p.date>now)add(p.date,p.ag)})})});
  return{list:Object.keys(by).sort().map(date=>({date,ag:by[date]})),late,rate:due?got/due*100:null}}

/* ---------- files (intake.js) ---------- */
const NAME=[{k:'last',name:'שם משפחה',re:/^(שם )?ה?משפחה( התלמיד)?$/},{k:'first',name:'שם פרטי',re:/^(שם )?פרטי( התלמיד)?$/},{k:'cls',name:'כיתה',re:/^(שם )?ה?כי?תה$/,text:true}],FULL={k:'full',name:'שם מלא',hide:true,re:/^(שם|שם מלא|ה?תלמיד(ה)?|שם ה?תלמיד(ה)?)$/},NEED=['last+first','full'];
const AMOUNT=/^(סכום( ששולם| התשלום| לתלמיד| החיוב| \(?₪\)?)?|שולם|סה"?כ)( \(?₪\)?)?$/;
/* rows with the name of a pupil. A line of totals and the row of the example are left out */
const pupilRows=rows=>rows.map(r=>({...r,name:r.last||r.first?`${r.last||''} ${r.first||''}`.trim():r.full||''})).filter(r=>!MosditIntake.total(r.name)&&!MosditIntake.example(r.name));
const called=r=>r.name?r.name+(r.cls?', '+r.cls:''):'';
const who=k=>norm(k.name)+'\n'+norm(k.cls),same=(a,b)=>who(a)===who(b);
const HE=new Intl.Collator('he'),ORDER=new Intl.Collator('he',{numeric:true});
/* the words of a name in any order, and the pupils of each such name */
const words=n=>norm(n).split(' ').sort().join(' '),named=set=>{const m=new Map();set.kids.forEach(k=>{const w=words(k.name),l=m.get(w);l?l.push(k):m.set(w,[k])});return m};
/* finds the pupil of a row. The class is needed only when two pupils have the same name. names: named(set), for many rows */
function match(set,r,names=named(set)){const L=names.get(words(r.name))||[],M=r.cls?L.filter(k=>norm(k.cls)===norm(r.cls)):L;return M.length===1?M[0]:null}
/* what a file would add to the list. Each returns {add, same, diff, bad} as intake.js shows it, and changes nothing */
function readKids(set,rows){const R={add:[],same:0,diff:[],bad:[]},seen=new Set(),have=MosditIntake.index(set.kids,who),near1=MosditIntake.index(set.kids,k=>norm(k.name));
  pupilRows(rows).forEach(r=>{const k={id:uid(),name:str(r.name),cls:str(r.cls,20),parent:str(r.parent)};if(!k.name)return R.bad.push({who:k.cls,why:'חסר שם התלמיד'});
    if(seen.has(who(k)))return R.bad.push({who:called(k),why:'מופיע פעמיים בקובץ'});seen.add(who(k));
    const old=(have.get(who(k))||[])[0],show=[k.name,k.cls,k.parent];
    if(old)return k.parent&&norm(k.parent)!==norm(old.parent)?R.diff.push({o:{...k,id:old.id},show,why:old.parent?`שם ההורה יוחלף. רשום: ${old.parent}`:'יתווסף שם ההורה'}):R.same++;
    const near=near1.get(norm(k.name))||[];
    if(near.length)return R.diff.push({o:k,show,why:`יש כבר תלמיד באותו שם בכיתה ${near.map(x=>x.cls||'לא רשומה').join(', ')}. ייווסף תלמיד נוסף`});
    R.add.push({o:k,show})});return R}
/* A row equal to a payment that is already here (pupil, date, amount) is not added again */
const payKey=p=>[p.kid,p.date,p.ag].join('|');
function readPays(set,rows,H){const R={add:[],same:0,diff:[],bad:[]},have={},names=named(set);set.pays.forEach(p=>have[payKey(p)]=(have[payKey(p)]||0)+1);
  pupilRows(rows).forEach(r=>{const k=match(set,r,names),date=BankBook.day(r.date,H.xlDate),a=ag(r.amount),c=r.charge&&set.charges.find(x=>norm(x.name)===norm(r.charge));
    const why=!k?'לא נמצא ברשימה תלמיד אחד בשם ובכיתה האלה':!date?'תאריך לא ברור':!a?'סכום לא תקין':'';if(why)return R.bad.push({who:called(r),why});
    const p={id:uid(),kid:k.id,date,ag:a,how:HOW.find(h=>norm(h)===norm(r.how))||'אחר',c:c?c.id:''};if(have[payKey(p)]){have[payKey(p)]--;R.same++;return}
    R.add.push({o:p,told:!!r.how,show:[k.name,dmy(date),a/100,p.how],why:r.charge&&!c?`אין חיוב בשם „${str(r.charge,40)}”. התשלום יכסה את החוב הישן ביותר`:''})});
  /* a corrected file: the pupil has here a payment of the same day that the file does not, and only the amount is different */
  const left=set.pays.filter(p=>{if(p.b||p.how===CREDIT||!have[payKey(p)])return false;have[payKey(p)]--;return true}),by=MosditIntake.index(left,p=>p.kid+'|'+p.date);
  R.add=R.add.filter(x=>{const l=by.get(x.o.kid+'|'+x.o.date)||[],i=l.findIndex(p=>(!x.told||p.how===x.o.how)&&(!x.o.c||!p.c||p.c===x.o.c));if(i<0)return true;const old=l.splice(i,1)[0];
    R.diff.push({...x,o:{...x.o,id:old.id,how:x.told?x.o.how:old.how,c:x.o.c||old.c},why:`יחליף תשלום שרשום באותו תאריך: ${old.ag/100} ₪. תשלום נוסף מאותו יום מוסיפים ביד`});return false});
  /* what came from the bank has the bank's day, and the file may say the day it was given. Each such payment holds one row until the user marks it */
  const bank=MosditIntake.index(set.pays.filter(p=>p.b&&have[payKey(p)]-->0),p=>p.kid+'|'+p.ag);
  R.add=R.add.filter(x=>{const l=bank.get(x.o.kid+'|'+x.o.ag)||[],i=l.findIndex(b=>Math.abs(Date.parse(b.date)-Date.parse(x.o.date))<=5*864e5);if(i<0)return true;
    R.diff.push({...x,why:`כנראה כבר נרשם מדף הבנק ב-${dmy(l[i].date)}. לסמן רק אם זה תשלום נוסף`});l.splice(i,1);return false});return R}
function readCharges(set,rows,H){const R={add:[],same:0,diff:[],bad:[]},known=new Set(set.kids.map(k=>norm(k.cls)).filter(Boolean)),seen=new Set();
  rows.filter(r=>!MosditIntake.total(r.name)&&!MosditIntake.example(r.name)).forEach(r=>{
    const c={id:uid(),name:str(r.name),type:TYPES.find(t=>norm(t)===norm(r.type))||'אחר',ag:ag(r.amount),due:BankBook.day(r.date,H.xlDate)||'',n:r.n?+r.n:1,cls:str(String(r.cls||'').split(/[,;]/).map(x=>x.trim()).filter(Boolean).join(', '),200)};
    if(['כולן','כל הכיתות','הכל'].includes(norm(c.cls)))c.cls='';const un=known.size?classes(c.cls).filter(x=>!known.has(x)):[];
    const why=!c.name?'חסר שם החיוב':seen.has(norm(c.name))?'מופיע פעמיים בקובץ':!c.ag?'סכום לא תקין':!c.due?'תאריך לא ברור':!Number.isInteger(c.n)||c.n<1||c.n>12?'מספר התשלומים צריך להיות 1 עד 12':un.length?'אין ברשימה תלמידים בכיתות: '+un.join(', '):'';
    if(why)return R.bad.push({who:c.name,why});seen.add(norm(c.name));
    const show=[c.name,c.type,c.ag/100,dmy(c.due),c.n,c.cls||'כולן'],old=set.charges.find(x=>norm(x.name)===norm(c.name));
    if(!old)return R.add.push({o:c,show,why:r.type&&c.type==='אחר'&&norm(r.type)!=='אחר'?`הסוג „${str(r.type,40)}” לא מוכר`:''});
    if(old.own)return R.bad.push({who:c.name,why:'השם הזה שמור ליתרת הפתיחה'});
    if(!r.type)c.type=old.type;if(!r.n)c.n=old.n||1;if(!('cls' in r))c.cls=old.cls||'';
    if(old.type===c.type&&old.ag===c.ag&&old.due===c.due&&(old.n||1)===c.n&&classes(old.cls).join()===classes(c.cls).join())return R.same++;
    R.diff.push({o:{...c,id:old.id,...(old.item&&old.type===c.type?{item:old.item}:{})},show,why:`יחליף את הרשום: ${old.ag/100} ₪, עד ${dmy(old.due)}`})});return R}
/* The debt, or the credit, that a pupil brings from the year before. A debt is an amount of their own in one charge for all;
   a credit is a payment of its own kind. The same file again changes nothing, also when another date is chosen */
function readOpening(set,rows,date){const R={add:[],same:0,diff:[],bad:[]},c=set.charges.find(x=>x.own&&x.name===OPEN),seen=new Set(),names=named(set),credit=new Map();set.pays.forEach(p=>{if(p.how===CREDIT)credit.set(p.kid,(credit.get(p.kid)||0)+p.ag)});
  pupilRows(rows).forEach(r=>{const k=match(set,r,names),a=MosditIntake.agorot(r.amount);if(a===0)return;
    const why=!k?'לא נמצא ברשימה תלמיד אחד בשם ובכיתה האלה':a==null?'חסר סכום':Number.isNaN(a)?'סכום לא תקין':seen.has(k.id)?'מופיע פעמיים בקובץ':!isDate(date)?'צריך תאריך ליתרה':'';if(why)return R.bad.push({who:called(r),why});seen.add(k.id);
    const debt=c&&set.over[k.id+'|'+c.id]||0,cr=credit.get(k.id)||0,was=debt-cr,x={o:{kid:k.id,ag:a,date},show:[k.name,k.cls,a>0?'חוב':'זכות',Math.abs(a)/100]};
    if(was===a)R.same++;else if(was)R.diff.push({...x,why:`יחליף את הרשום: ${was>0?'חוב':'זכות'} ${Math.abs(was)/100} ₪`});else R.add.push(x)});return R}
function putOpening(set,list){let c=set.charges.find(x=>x.own&&x.name===OPEN);const ids=new Set(list.map(x=>x.kid));set.pays=set.pays.filter(p=>!(ids.has(p.kid)&&p.how===CREDIT));
  list.forEach(x=>{if(c)delete set.over[x.kid+'|'+c.id];
    if(x.ag<0)return set.pays.push({id:uid(),kid:x.kid,date:x.date,ag:-x.ag,how:CREDIT,c:''});
    if(!c)set.charges.unshift(c={id:uid(),name:OPEN,type:'אחר',ag:0,due:x.date,n:1,cls:'',own:true});set.over[x.kid+'|'+c.id]=x.ag})}
/* a saved file is input like any other: only known fields come in */
function load(o){if(!o||o.kind!=='parents'||!Array.isArray(o.sets))throw new Error('format');const int=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  const seen=new Set(),fresh=x=>{const v=/^[\w-]{1,40}$/.test(x)&&!seen.has(x)?x:uid();seen.add(v);return v};   // a payment keeps its id
  return o.sets.map(s=>{const kids=(s.kids||[]).map(k=>({id:str(k.id,40),name:str(k.name),cls:str(k.cls,20),parent:str(k.parent)})).filter(k=>k.id&&k.name),K=new Set(kids.map(k=>k.id));
    const charges=(s.charges||[]).filter(c=>str(c.id)&&(int(c.ag)||c.own===true)&&isDate(c.due)).map(c=>({id:str(c.id,40),name:str(c.name),type:TYPES.includes(c.type)?c.type:'אחר',ag:int(c.ag)||0,...(c.own===true?{own:true}:{}),due:c.due,n:Math.min(12,Math.max(1,int(c.n)||1)),cls:str(c.cls,200),...(MosditFeeCaps.part(c.item)?{item:c.item}:{})})),C=new Set(charges.map(c=>c.id));
    const over={};Object.entries(s.over||{}).forEach(([k,v])=>{const [a,b]=k.split('|');if(K.has(a)&&C.has(b)&&int(v)!=null)over[k]=v});
    return{id:str(s.id,40)||uid(),...MosditScope.kept(s),...MosditParentsBank.kept(s,K),...MosditCollect.kept(s,K),name:str(s.name),year:str(s.year,20),kids,charges,over,pays:(s.pays||[]).filter(p=>K.has(p.kid)&&int(p.ag)&&isDate(p.date)).map(p=>({id:fresh(p.id),kid:p.kid,date:p.date,ag:p.ag,how:HOW.includes(p.how)?p.how:'אחר',c:C.has(p.c)?p.c:'',...MosditParentsBank.key(p)}))}})}

/* ---------- screen ---------- */
const TABS=[['st','מצב הגבייה'],['fol','מעקב גבייה'],['kids','תלמידים'],['ch','חיובים'],['pay','תשלומים'],['file','קובץ מוצפן']];
/* gen: a sign-out while the browser is still reading drops what was read, so it never reaches the next user */
let gen=0;
const data=async id=>{const L=window.LocalFiles;if(!D||unsure){const g=gen,d=L&&L.available()?await L.getNote(id,'parents'):null;if(g!==gen)return [];if(!D||unsure&&d)D=Array.isArray(d)?d:[];unsure=false}else if(L)await L.again(id,'parents');return D};
async function parents(m,t,H){
  const {toast,topicHead}=H,L=window.LocalFiles;let id=null;
  m.innerHTML=topicHead(t)+'<div id="pp"><p class="note">טוען…</p></div>';
  const g=gen;try{id=await Backend.uid();if(g===gen)await data(id);if(!L||!L.available())id=null}catch(e){if(g===gen){unsure=unsure||!D;D=D||[];id=null}}
  if(g!==gen||!m.isConnected)return;
  if(id&&!L.later)throw new Error('LocalFiles is of an older release');
  board(m,{id,all:D,alive:x=>D===x,swap:x=>{D=x},store:x=>{if(id)L.later(id,'parents',x,()=>D===x,toast)},
    where:id?'השמות, החיובים והתשלומים נשמרים רק בדפדפן הזה במכשיר הזה, ולא נשלחים לשרת. ניקוי נתוני הגלישה מוחק אותם, ולכן כדאי לשמור מדי פעם קובץ מוצפן.':L.off()},H)}
/* The lists themselves, inside #pp of m. Also for the lists that an institution shares (org-work.js). X: all the lists, store(all)
   after a change, where: the line about where it is kept, org: the name of the institution. Without org: id of the user, for the
   accounts of the bank screen, and swap, for a file. alive(all): still the lists that are in use */
function board(m,X,H){
  const {esc,ils,toast,readFile}=H,money=a=>ils(a/100),MosditScope=X.org?window.MosditScope.none(X.org):window.MosditScope,tabs=X.org?TABS.filter(x=>x[0]!=='file'):TABS;let edit=null,only='',cls='';
  const part=s=>(X.org?'org|':'')+s.id;   // the same list may be open here and on the server
  let all=X.all;const store=()=>X.store(all);if(!tabs.some(x=>x[0]===tab))tab='st';
  const S=()=>all.find(s=>s.id===cur),box=()=>m.querySelector('#pb');
  /* the question before a deletion is asked by app.js (data-ask) */
  const drop=(b,fn)=>{b.onclick=()=>{fn();store();draw()}};
  const opt=(l,v)=>l.map(x=>`<option ${x===v?'selected':''}>${esc(x)}</option>`).join(''),clsOf=s=>[...new Set(s.kids.map(k=>k.cls).filter(Boolean))].sort(ORDER.compare);
  const kidOpts=(s,v)=>s.kids.slice().sort((a,b)=>HE.compare(a.name,b.name)).map(k=>`<option value="${esc(k.id)}" ${k.id===v?'selected':''}>${esc(k.name)}${k.cls?' · '+esc(k.cls):''}</option>`).join('');

  function draw(){const list=all.filter(MosditScope.mine),s=list.find(x=>x.id===cur)||list[0],free=all.map(x=>({x,name:x.name+' · '+x.year}));cur=s?s.id:'';
    m.querySelector('#pp').innerHTML=`<form class="panel" id="pn" novalidate><div class="fl">${s?`<label class="f">רשימה<select id="pc">${list.map(x=>`<option value="${esc(x.id)}" ${x.id===cur?'selected':''}>${esc(x.name)} · ${esc(x.year)}</option>`).join('')}</select></label></div><details><summary>רשימה חדשה</summary><div class="fl">`:''}<label class="f">מוסד<input id="pi" maxlength="80" list="pil" autocomplete="off" value="${s?'':esc(MosditScope.instName())}"><datalist id="pil">${MosditScope.names().map(n=>`<option value="${esc(n)}">`).join('')}</datalist></label><label class="f">שנת לימודים<input id="py" maxlength="20" placeholder="תשפ״ז"></label><button class="btn" type="submit" style="align-self:end">רשימה חדשה</button></div>${s?'</details>':''}
      <p class="note">${X.where} לא להזין מספרי זהות, כרטיסי אשראי או פרטי בנק.</p>${s?MosditScope.ownLine(s.id,s.name,s):''}</form>${MosditScope.loose(free,['רשימה אחת','רשימות','מוצגת'])}
      ${s?'':`<div class="empty sec">עוד אין רשימה. כותבים למעלה את שם המוסד ואת שנת הלימודים, ולוחצים „רשימה חדשה”. אחר כך מוסיפים תלמידים, חיובים ותשלומים.</div>${X.org?'':'<div class="row"><button class="btn g" type="button" id="pf0">פתיחת קובץ מוצפן</button></div>'}<div id="pb"></div>`}
      ${s?`<div class="seg btabs sec" role="group" aria-label="חלקי המסך">${tabs.map(([k,n])=>`<button type="button" data-qt="${k}" aria-pressed="${k===tab}">${esc(n)}</button>`).join('')}</div><div id="pb"></div>`:''}`;
    MosditScope.take(m,free,()=>{store();draw()});MosditScope.own(m.querySelector('#pp'),()=>s,()=>{store();draw()});
    m.querySelector('#pn').onsubmit=e=>{e.preventDefault();const name=str(m.querySelector('#pi').value),year=str(m.querySelector('#py').value,20);if(!name||!year){toast('צריך שם מוסד ושנת לימודים');return m.querySelector(name?'#py':'#pi').focus()}if(all.some(x=>x.name===name&&x.year===year&&(MosditScope.mine(x)||!MosditScope.bodyOf(x))))return toast('כבר יש רשימה למוסד ולשנה האלה');
      cur=uid();all.push({id:cur,...MosditScope.mark(),name,year,kids:[],charges:[],over:{},pays:[]});tab='kids';open='';store();draw()};
    if(!s){if(m.querySelector('#pf0'))m.querySelector('#pf0').onclick=()=>file(box());return}
    m.querySelector('#pc').onchange=e=>{cur=e.target.value;open='';edit=null;cls='';draw()};
    m.querySelectorAll('[data-qt]').forEach(b=>b.onclick=()=>{tab=b.dataset.qt;edit=null;draw()});
    ({st,fol,kids,ch,pay,file})[tab](box(),s)}

  /* ---- status ---- */
  function st(b,s){const now=today(),of=paysOf(s),A=s.kids.map(k=>({k,a:account(s,k,now,of.get(k.id)||[])})),sum=k=>A.reduce((x,o)=>x+o.a[k],0),$=q=>b.querySelector(q);
    if(!s.kids.length||!s.charges.length){b.innerHTML=`<div class="empty sec">${s.kids.length?'עוד אין חיובים. מוסיפים אותם בלשונית „חיובים”.':'עוד אין תלמידים. מוסיפים אותם בלשונית „תלמידים”.'}</div>`;return}
    const due=sum('due'),CL=clsOf(s);if(!CL.includes(cls))cls='';
    b.innerHTML=`<div class="calc sec"><div class="panel"><div class="fl"><label class="f">כיתה<select id="sc"><option value="">כל הכיתות</option>${opt(CL,cls)}</select></label><label class="f">להציג<select id="so"><option value="">את כולם</option><option value="open" ${only==='open'?'selected':''}>רק עם יתרה פתוחה</option><option value="late" ${only==='late'?'selected':''}>רק עם איחור</option></select></label></div>
       <div class="row"><button class="btn g" type="button" id="sx">הורדה לאקסל</button><button class="btn g" type="button" id="slt">מכתבי יתרה להדפסה</button></div><p id="sxm" role="status"></p>
       <p class="note">איחור הוא סכום שמועדו עבר ואין לו תשלום, גם לא שיק דחוי. אסור לפגוע בתלמיד בגלל חוב של הוריו, למשל בתעודה, במבחן או בפעילות (<a href="https://www.kolzchut.org.il/he/איסור_פגיעה_בתלמיד_בשל_אי_תשלום_כספים_על-ידי_הוריו" target="_blank" rel="noopener">כל זכות</a>). ההשוואה לסכומים המרביים של משרד החינוך נמצאת בלשונית „חיובים”.</p></div>
      <div class="res"><div class="lab">יתרה פתוחה</div><div class="big">${money(sum('open'))}</div><dl><dt>סך החיובים</dt><dd>${money(sum('total'))}</dd><dt>שולם</dt><dd>${money(sum('paid'))}</dd><dt>שיקים ותשלומים עתידיים</dt><dd>${money(sum('wait'))}</dd><dt>באיחור</dt><dd>${money(sum('late'))}</dd><dt>שולם ממה שהגיע מועדו</dt><dd>${due?H.nf0.format((due-sum('dueOpen'))/due*100)+'%':'—'}</dd>${sum('credit')?`<dt>שולם מעבר לחיוב</dt><dd>${money(sum('credit'))}</dd>`:''}</dl></div></div>
      <div class="sec" id="sk"></div><div class="sec" id="stt"></div>
      <div class="sec"><h2>לפי חיוב</h2><div class="scroll"><table><thead><tr><th>חיוב</th><th>סוג</th><th class="n">תלמידים</th><th class="n">סך החיוב</th><th class="n">פתוח</th></tr></thead><tbody>${s.charges.map(c=>{const R=A.map(o=>o.a.list.filter(d=>d.c===c.id)).filter(l=>l.length),f=R.flat();return `<tr><td>${esc(c.name)}</td><td>${esc(c.type)}</td><td class="n">${R.length}</td><td class="n">${money(f.reduce((x,d)=>x+d.ag,0))}</td><td class="n">${money(f.reduce((x,d)=>x+d.left,0))}</td></tr>`}).join('')}</tbody></table></div></div>`;
    const shown=()=>A.filter(o=>(!cls||o.k.cls===cls)&&(!only||o.a[only]>0)).sort((x,y)=>ORDER.compare(x.k.cls,y.k.cls)||HE.compare(x.k.name,y.k.name));
    const rows=()=>{const R=shown();$('#stt').innerHTML=`<h2>לפי תלמיד <small class="note">${R.length}</small></h2>`+(R.length?`<div class="scroll"><table><thead><tr><th>תלמיד</th><th>כיתה</th><th class="n">חיוב</th><th class="n">שולם</th><th class="n">עתידי</th><th class="n">פתוח</th><th class="n">באיחור</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${R.map(({k,a})=>`<tr class="${a.late?'ch':''}"><td>${esc(k.name)}</td><td>${esc(k.cls)}</td><td class="n">${money(a.total)}</td><td class="n">${money(a.paid)}</td><td class="n">${a.wait?money(a.wait):''}</td><td class="n">${a.credit?'זכות '+money(a.credit):money(a.open)}</td><td class="n">${a.late?money(a.late):''}</td><td><button class="btn g" type="button" data-k="${esc(k.id)}" aria-label="פירוט: ${esc(k.name)}">פירוט</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">אין תלמידים שמתאימים לסינון.</div>');
      b.querySelectorAll('[data-k]').forEach(x=>x.onclick=()=>{open=x.dataset.k;card();const h=$('#sk h2');h.scrollIntoView({block:'center'});h.focus({preventScroll:true})})};
    /* one pupil: the amount of each charge can be changed, 0 cancels it for them */
    const card=()=>{const k=s.kids.find(x=>x.id===open);if(!k){$('#sk').innerHTML='';return}const a=account(s,k,now),P=s.pays.filter(p=>p.kid===k.id).sort((x,y)=>x.date<y.date?-1:x.date>y.date?1:0);
      $('#sk').innerHTML=`<div class="panel"><h2 tabindex="-1">${esc(k.name)} <small class="note">${esc([k.cls,k.parent].filter(Boolean).join(' · '))}</small></h2><div class="scroll"><table><thead><tr><th>חיוב</th><th>הסכום הרגיל</th><th>הסכום לתלמיד הזה</th><th class="n">פתוח</th></tr></thead><tbody>${s.charges.map(c=>{const o=s.over[k.id+'|'+c.id],mine=a.list.filter(d=>d.c===c.id),cl=classes(c.cls),on=!c.own&&(!cl.length||cl.includes(norm(k.cls)));return `<tr><td>${esc(c.name)}</td><td>${on?money(c.ag):c.own?'לכל תלמיד בנפרד':'לא לכיתה הזו'}</td><td><input data-o="${esc(c.id)}" inputmode="decimal" dir="ltr" maxlength="12" value="${o==null?'':o/100}" placeholder="${on?c.ag/100:'—'}" aria-label="סכום ${esc(c.name)} לתלמיד הזה"></td><td class="n">${money(mine.reduce((x,d)=>x+d.left,0))}</td></tr>`}).join('')}</tbody></table></div>
        <p class="note">הנחה או מלגה: כותבים את הסכום אחרי ההנחה. 0 מבטל את החיוב לתלמיד, וריק מחזיר לסכום הרגיל.</p>${P.length?`<ul class="vlist">${P.map(p=>`<li>${dmy(p.date)}: ${money(p.ag)}, ${esc(p.how)}${p.date>now?' (עתידי)':''}</li>`).join('')}</ul>`:'<p class="note">עוד לא נרשמו תשלומים.</p>'}<div class="row"><button class="btn g" type="button" id="skl">מכתב יתרה להדפסה</button><button class="btn g" type="button" id="skc">סגירה</button></div></div>`;
      $('#skc').onclick=()=>{const was=b.querySelector(`[data-k="${CSS.escape(open)}"]`);open='';card();if(was)was.focus()};$('#skl').onclick=()=>letters(s,[k]);
      b.querySelectorAll('[data-o]').forEach(x=>x.onchange=()=>{const v=x.value.trim(),key=k.id+'|'+x.dataset.o,n=zero(v)?0:ag(v);if(v&&Number.isNaN(n))return toast('סכום לא תקין');if(v)s.over[key]=n;else delete s.over[key];store();draw()})};
    $('#slt').onclick=()=>{const L=shown().filter(o=>o.a.open>0);if(!L.length){$('#sxm').textContent='אין ברשימה המוצגת תלמידים עם יתרה פתוחה.';return}letters(s,L.map(o=>o.k))};
    $('#sc').onchange=e=>{cls=e.target.value;rows()};$('#so').onchange=e=>{only=e.target.value;rows()};
    $('#sx').onclick=async()=>{const R=shown(),x=$('#sxm');if(!R.length){x.textContent='אין מה להוריד.';return}
      const f=v=>v/100;if(!await MosditExport.file({what:'תשלומי הורים, מצב הגבייה',name:`תשלומי הורים ${now}.xlsx`,count:R.length,table:[['תלמיד','כיתה','הורה','סך החיוב','שולם','עתידי','פתוח','באיחור','שולם מעבר לחיוב'],...R.map(({k,a})=>[k.name,k.cls,k.parent,f(a.total),f(a.paid),f(a.wait),f(a.open),f(a.late),f(a.credit)]),['סה״כ','','',...['total','paid','wait','open','late','credit'].map(k=>f(R.reduce((x,o)=>x+o.a[k],0)))]]})){x.textContent='הקובץ לא ירד.';return}x.textContent=`הקובץ ירד, ${R.length} תלמידים. הוא לא מוצפן ויש בו שמות, אז שומרים אותו במקום מוגן.`};
    rows();card()}

  /* ---- who to contact about late payments (collect.js) ---- */
  const fol=(b,s)=>MosditCollect.panel(b,{set:s,key:part(s),H,uid,today:today(),classes:clsOf(s),save:store,letters:L=>letters(s,L)});

  /* ---- letters: what is open, for one family on each page ---- */
  function letters(s,L){const now=today(),C=Object.fromEntries(s.charges.map(c=>[c.id,c]));
    const page=k=>{const a=account(s,k,now),R=s.charges.map(c=>({c,l:a.list.filter(d=>d.c===c.id)})).filter(x=>x.l.length),left=l=>l.reduce((x,d)=>x+d.left,0),opt=R.some(x=>x.c.type==='תשלומי רשות'||x.c.type==='רכישת שירותים מרצון');
      return `<h2>יתרת תשלומי הורים, ${esc(s.year)}</h2><p>אל ${k.parent?esc(k.parent)+', ':''}הורי ${esc(k.name)}${k.cls?', כיתה '+esc(k.cls):''}</p><p>שלום רב,</p><p>${a.open?`לפי הרישום שלנו, היתרה הפתוחה היא <b>${money(a.open)}</b>.${a.late&&a.late<a.open?` מתוכה הגיע המועד של ${money(a.late)}.`:''}`:a.credit?`אין יתרה פתוחה. שולמו ${money(a.credit)} מעבר לחיוב.`:'אין יתרה פתוחה.'}</p>
        <div class="scroll"><table><thead><tr><th>חיוב</th><th>סוג</th><th class="n">סכום</th><th class="n">עוד לא שולם</th><th>מועד התשלום הבא</th></tr></thead><tbody>${R.map(({c,l})=>{const o=l.find(d=>d.left);return `<tr><td>${esc(c.name)}</td><td>${esc(c.type)}</td><td class="n">${money(l.reduce((x,d)=>x+d.ag,0))}</td><td class="n">${money(left(l))}</td><td>${o?dmy(o.date):'—'}</td></tr>`}).join('')}</tbody><tfoot><tr><td colspan="2">סה״כ</td><td class="n">${money(a.total)}</td><td class="n">${money(a.open)}</td><td></td></tr></tfoot></table></div>
        <p>שולם עד היום: ${money(a.paid)}.${a.wait?` יש אצלנו גם תשלומים עתידיים, כמו שיקים דחויים, בסך ${money(a.wait)}, והם עוד לא ירדו מהיתרה.`:''}</p>${opt?'<p>תשלומי רשות ורכישת שירותים מרצון הם לבחירת ההורים. מי שבחר שילדו לא ישתתף בשירות מסוים, לא משלם עליו, ומתבקש להודיע לנו.</p>':''}
        <p>אם שילמתם והתשלום לא מופיע כאן, או אם יש קושי לשלם, נשמח שתפנו אלינו. המכתב הזה אינו קבלה.</p>`};
    MosditLetters.open(m.querySelector('#pp'),{title:'מכתבי יתרה להורים',what:'מכתבי יתרה להורים',inst:s.name,count:L.length,page:()=>L.map(page),back:draw},H)}

  /* ---- the maximum amounts ---- */
  function limits(s){const F=MosditFeeCaps,r=F.check(s),src=`<p class="note">מקור: ${F.cite()}. נבדק ב-${F.CHECKED}. אלה סכומים מרביים לתלמיד לשנה, ולא סכומים שמותר לגבות בלי אישור: גובים רק אחרי אישור חוזר התשלומים של המוסד. לא נבדקים כאן: שכר לימוד, תרומה, „אחר”, סמינרים, שבתות, תוספות של מוסד תורני או ייחודי מלבד תל״ן, ופטורים. לסל התרבות ולהשאלת ספרים יש בהודעה הערות על הפחתה ועל מועד הגבייה, ולכן בודקים אותם מולה.</p>`;
    if(!s.charges.length)return '';
    if(r.year===false)return `<div class="panel sec"><h2>השוואה לסכומים המרביים</h2><p class="note">הסכומים שבמערכת הם של ${esc(MosditCohort.HEB[F.YEAR])}, ולכן הרשימה של ${esc(s.year)} לא נבדקה.</p></div>`;
    const bad=r.rows.filter(x=>x.level!=='ok'),P={ok:['on','בתוך הסכום'],appr:['st-pending','דורש אישור ועדה'],over:['st-blocked','מעל הסכום המרבי']};
    const tb=L=>`<div class="scroll"><table><thead><tr><th>שכבה</th><th>מה נבדק</th><th class="n">החיוב הגבוה לתלמיד</th><th class="n">מרבי</th><th>מצב</th></tr></thead><tbody>${L.map(x=>`<tr><td>${F.NAMES[x.g]}</td><td>${esc(x.name)}</td><td class="n">${money(x.got)}</td><td class="n">${money(x.cap)}</td><td><span class="pill ${P[x.level][0]}">${P[x.level][1]}</span>${s.kids.length&&x.over?` <small>${x.over===1?'תלמיד אחד':x.over+' תלמידים'}</small>`:''}${x.note?`<br><small class="note">${esc(x.note)}</small>`:''}</td></tr>`).join('')}</tbody></table></div>`;
    return `<div class="panel sec" id="clim"><h2>השוואה לסכומים המרביים</h2><p role="status">${r.none?'אין חיובים מהסוגים שיש להם סכום מרבי.':bad.length?`<b>${bad.length===1?'נמצא סכום אחד':'נמצאו '+bad.length+' סכומים'} מעל הסכום המרבי של משרד החינוך.</b>`:'כל הסכומים שנבדקו בתוך הסכום המרבי.'}</p>${bad.length?tb(bad):''}${r.rows.length>bad.length?`<details><summary>כל מה שנבדק ונמצא תקין</summary>${tb(r.rows.filter(x=>x.level==='ok'))}</details>`:''}${r.unknown.length?`<p class="note">לא נבדקו, כי לא ברור באיזו שכבה הן: ${r.unknown.slice(0,8).map(esc).join(', ')}.</p>`:''}${src}</div>`}

  /* ---- pupils ---- */
  function kids(b,s){const $=q=>b.querySelector(q),e=edit||{};
    b.innerHTML=`<form class="panel sec" id="kf" novalidate><h2>${edit?'עריכת תלמיד':'תלמיד חדש'}</h2><div class="fl"><label class="f">שם<input id="kn" maxlength="80" value="${esc(e.name||'')}"></label><label class="f">כיתה<input id="kc" maxlength="20" value="${esc(e.cls||'')}"></label><label class="f">שם ההורה (לא חובה)<input id="kp" maxlength="80" value="${esc(e.parent||'')}"></label></div><div class="row"><button class="btn" type="submit">${edit?'שמירת השינוי':'הוספה'}</button>${edit?'<button class="btn g" type="button" id="kx">ביטול</button>':''}</div></form>
     <div class="sec panel" id="kin"></div>${s.kids.length?'<div class="sec panel" id="koin"></div>':''}
     <div class="sec"><h2>הרשימה <small class="note">${s.kids.length} תלמידים</small></h2>${s.kids.length?`<div class="scroll"><table><thead><tr><th>שם</th><th>כיתה</th><th>הורה</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${s.kids.map(k=>`<tr><td>${esc(k.name)}</td><td>${esc(k.cls)}</td><td>${esc(k.parent)}</td><td><button class="btn g" type="button" data-e="${esc(k.id)}">עריכה</button> <button class="btn g" type="button" data-x="${esc(k.id)}" data-ask="${esc(k.name)}">מחיקה</button></td></tr>`).join('')}</tbody></table></div><p class="note">מחיקת תלמיד מוחקת גם את התשלומים שלו.</p>`:'<div class="empty">עוד אין תלמידים.</div>'}</div>
     <div class="row"><button class="btn g" type="button" id="kall" data-ask="הרשימה כולה, עם החיובים והתשלומים">מחיקת הרשימה כולה, עם החיובים והתשלומים</button></div>`;
    $('#kf').onsubmit=ev=>{ev.preventDefault();const k={id:edit?edit.id:uid(),name:str($('#kn').value),cls:str($('#kc').value,20),parent:str($('#kp').value)};if(!k.name)return toast('צריך שם');if(s.kids.some(x=>x.id!==k.id&&same(x,k)))return toast('כבר יש תלמיד בשם הזה בכיתה הזו');
      if(edit)s.kids[s.kids.findIndex(x=>x.id===k.id)]=k;else s.kids.push(k);edit=null;store();draw()};
    if($('#kx'))$('#kx').onclick=()=>{edit=null;draw()};
    b.querySelectorAll('[data-e]').forEach(x=>x.onclick=()=>{edit=s.kids.find(k=>k.id===x.dataset.e);draw();m.querySelector('#kn').focus()});
    b.querySelectorAll('[data-x]').forEach(x=>drop(x,()=>{const k=x.dataset.x;s.kids=s.kids.filter(y=>y.id!==k);MosditParentsBank.forget(s,k);MosditCollect.forget(s,k);s.pays=s.pays.filter(p=>p.kid!==k);Object.keys(s.over).forEach(o=>{if(o.startsWith(k+'|'))delete s.over[o]});edit=null}));
    drop($('#kall'),()=>{all.splice(all.indexOf(s),1);cur='';open=''});
    intake(s,$('#kin'),{id:'ki',title:'קליטת תלמידים מאקסל',note:'נקלטים רק שם, כיתה ושם ההורה. עמודות אחרות, כמו מספר זהות וכתובת, לא נקלטות.',what:'תלמידים לתשלומי הורים',file:'תלמידים לדוגמה',unit:'תלמידים',head:['תלמיד','כיתה','הורה'],
      cols:[...NAME,{k:'parent',name:'שם ההורה',re:/^(שם ה?(הורה|אב|אם|משלם)|ה?הורה|ה?משלם)$/},FULL],need:[NEED],sample:[['דוגמה','נועה','ג1','דוגמה יעל']],
      read:r=>readKids(s,r),put:L=>{const by=new Map(s.kids.map(x=>[x.id,x]));L.forEach(k=>{const old=by.get(k.id);if(old)old.parent=k.parent;else s.kids.push(k)})}});
    if($('#koin'))intake(s,$('#koin'),{id:'ko',title:'יתרות פתיחה מאקסל',note:'מה כל תלמיד חייב מהשנה הקודמת. סכום במינוס הוא יתרת זכות, ו-0 מדלגים עליו. כיתה דרושה רק כשיש שני תלמידים באותו שם.',what:'יתרות פתיחה של הורים',file:'יתרות פתיחה לדוגמה',unit:'יתרות',head:['תלמיד','כיתה','סוג','סכום (₪)'],
      cols:[...NAME,{k:'amount',name:'יתרה',re:/^(ה?יתרה|ה?יתרה? (פתיחה|פתוחה|משנה קודמת|לתשלום)|יתרת (פתיחה|חוב|זכות)|ה?חוב|סכום|סכום החוב)( \(?₪\)?)?$/},FULL],need:[NEED,['amount']],sample:[['דוגמה','נועה','ג1',450]],ask:[{k:'date',label:'היתרה היא מתאריך',value:today()}],
      read:(r,a)=>readOpening(s,r,a.date),put:L=>putOpening(s,L)})}

  /* ---- charges ---- */
  function ch(b,s){const $=q=>b.querySelector(q),e=edit||{type:'תשלומי רשות',n:1},known=clsOf(s);
    b.innerHTML=`<form class="panel sec" id="cf" novalidate><h2>${edit?'עריכת חיוב':'חיוב חדש'}</h2><div class="fl"><label class="f">שם החיוב<input id="cn" maxlength="80" value="${esc(e.name||'')}" placeholder="למשל: טיול שנתי"></label><label class="f">סוג<select id="ct">${opt(TYPES,e.type)}</select></label><label class="f">רכיב (לא חובה)<select id="ci"></select></label><label class="f">סכום לתלמיד (₪)<input id="ca" inputmode="decimal" dir="ltr" maxlength="12" value="${e.ag?e.ag/100:''}"></label><label class="f">לתשלום עד<input id="cd" type="date" value="${esc(e.due||'')}"></label><label class="f">מספר תשלומים חודשיים (1 עד 12)<input id="cc" inputmode="numeric" dir="ltr" maxlength="2" value="${e.n}"></label><label class="f">כיתות, עם פסיק ביניהן (ריק: כולן)<input id="cl" maxlength="200" value="${esc(e.cls||'')}" placeholder="${esc(known.slice(0,2).join(', '))}"></label></div>
      <p id="cm" role="status"></p><div class="row"><button class="btn" type="submit">${edit?'שמירת השינוי':'הוספה'}</button>${edit?'<button class="btn g" type="button" id="cx">ביטול</button>':''}</div><p class="note">כשבוחרים רכיב, נבדק גם הסכום המרבי שלו, ולא רק הסכום הכולל. לתל״ן יש <a href="#tln">מחשבון הסכום המרבי</a>.</p></form><div class="sec panel" id="cin"></div>${limits(s)}
     <div class="sec">${s.charges.length?`<div class="scroll"><table><thead><tr><th>חיוב</th><th>סוג</th><th class="n">סכום</th><th>מועד</th><th>כיתות</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${s.charges.map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.type)}</td><td class="n">${c.own?'לכל תלמיד בנפרד':money(c.ag)}</td><td>${dmy(c.due)}${c.n>1?`, ${c.n} תשלומים, אחרון ב-${dmy(later(c.due,c.n-1))}`:''}</td><td>${c.own?'':esc(c.cls||'כולן')}</td><td>${c.own?'':`<button class="btn g" type="button" data-e="${esc(c.id)}">עריכה</button> `}<button class="btn g" type="button" data-x="${esc(c.id)}" data-ask="${esc(c.name)}">מחיקה</button></td></tr>`).join('')}</tbody></table></div><p class="note">כשמוחקים חיוב, תשלום שנרשם עבורו נשאר ומכסה חיובים אחרים של התלמיד.</p>`:'<div class="empty">עוד אין חיובים.</div>'}</div>`;
    const items=v=>{const L=Object.entries(MosditFeeCaps.ITEMS).filter(([,x])=>MosditFeeCaps.TYPES[x[0]]===$('#ct').value);$('#ci').innerHTML='<option value="">כללי</option>'+L.map(([k,x])=>`<option value="${k}" ${k===v?'selected':''}>${x[1]}</option>`).join('');$('#ci').disabled=!L.length};items(e.item);$('#ct').onchange=()=>items('');
    $('#cf').onsubmit=ev=>{ev.preventDefault();const say=(x,f)=>{$('#cm').textContent=x;$(f).focus()},c={id:edit?edit.id:uid(),name:str($('#cn').value),type:$('#ct').value,ag:ag($('#ca').value),due:$('#cd').value,n:+$('#cc').value.trim(),cls:str($('#cl').value,200),...($('#ci').value?{item:$('#ci').value}:{})};
      if(!c.name)return say('צריך שם לחיוב.','#cn');if(!c.ag)return say('הסכום צריך להיות גדול מאפס.','#ca');if(!isDate(c.due))return say('צריך תאריך לתשלום.','#cd');if(!Number.isInteger(c.n)||c.n<1||c.n>12)return say('מספר התשלומים: 1 עד 12.','#cc');
      const un=classes(c.cls).filter(x=>!known.some(y=>norm(y)===x));if(un.length&&known.length)return say(`אין ברשימה תלמידים בכיתות: ${un.join(', ')}. הכיתות שיש: ${known.join(', ')}.`,'#cl');
      if(edit)s.charges[s.charges.findIndex(x=>x.id===c.id)]=c;else s.charges.push(c);edit=null;store();draw()};
    if($('#cx'))$('#cx').onclick=()=>{edit=null;draw()};
    b.querySelectorAll('[data-e]').forEach(x=>x.onclick=()=>{edit=s.charges.find(c=>c.id===x.dataset.e);draw();m.querySelector('#cn').focus()});
    b.querySelectorAll('[data-x]').forEach(x=>drop(x,()=>{const c=x.dataset.x;s.charges=s.charges.filter(y=>y.id!==c);s.pays.forEach(p=>{if(p.c===c)p.c=''});Object.keys(s.over).forEach(o=>{if(o.endsWith('|'+c))delete s.over[o]});edit=null}));
    intake(s,$('#cin'),{id:'ci0',title:'קליטת חיובים מאקסל',note:'שורה לכל חיוב. בעמודת הכיתות כותבים כמה כיתות עם פסיק ביניהן, וריק הוא כל הכיתות.',what:'חיובים להורים',file:'חיובים לדוגמה',unit:'חיובים',head:['חיוב','סוג','סכום (₪)','לתשלום עד','תשלומים','כיתות'],
      cols:[{k:'name',name:'שם החיוב',re:/^(שם ה?חיוב|ה?חיוב|תיאור|פירוט)$/},{k:'type',name:'סוג',re:/^סוג( ה?חיוב)?$/},{k:'amount',name:'סכום לתלמיד',re:AMOUNT},{k:'date',name:'לתשלום עד',re:/^(לתשלום עד|מועד( ה?תשלום)?|תאריך( ה?תשלום)?)$/},{k:'n',name:'מספר תשלומים',re:/^(מס(פר)? )?ה?תשלומים( חודשיים)?$/},{k:'cls',name:'כיתות',re:/^ה?כי?ת(ות|ה)$/,text:true}],need:[['name'],['amount'],['date']],
      sample:[['דוגמה: טיול שנתי','תשלומי רשות',180,'01/03/2027',1,'ג1, ג2']],read:r=>readCharges(s,r,H),put:L=>L.forEach(c=>{const i=s.charges.findIndex(x=>x.id===c.id);if(i<0)s.charges.push(c);else s.charges[i]=c})})}

  /* ---- payments ---- */
  /* on a phone 30 are drawn, and 30 more with each press. The sums, a file and a print are always of all of them */
  const STEP=30;let seen=STEP;
  function pay(b,s){const $=q=>b.querySelector(q),now=today(),phone=matchMedia('(max-width:640px)').matches,name=Object.fromEntries(s.kids.map(k=>[k.id,k])),cn=Object.fromEntries(s.charges.map(c=>[c.id,c.name])),P=s.pays.slice().reverse().sort((x,y)=>x.date<y.date?1:x.date>y.date?-1:0);
    b.innerHTML=`<form class="panel sec" id="yf" novalidate><h2>תשלום חדש</h2><div class="fl"><label class="f">תלמיד<select id="yk">${kidOpts(s,open)||'<option value="">עוד אין תלמידים</option>'}</select></label><label class="f">סכום (₪)<input id="ya" inputmode="decimal" dir="ltr" maxlength="12"></label><label class="f">תאריך (בשיק דחוי: מועד הפירעון)<input id="yd" type="date" value="${now}"></label><label class="f">אמצעי תשלום<select id="yh">${opt(HOW)}</select></label><label class="f">עבור<select id="yc"><option value="">החוב הישן ביותר קודם</option>${s.charges.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label></div><p id="ym" role="status"></p><div class="row"><button class="btn" type="submit">הוספה</button></div></form>
     <div class="sec panel" id="yin"></div>
      <div id="ybk"></div>
     <div class="sec"><h2>תשלומים שנרשמו <small class="note">${P.length}</small></h2><div id="yl"></div></div>`;
    const list=from=>{const n=phone?seen:300,left=P.length-n;$('#yl').innerHTML=P.length?`<div class="scroll"><table><thead><tr><th>תאריך</th><th>תלמיד</th><th class="n">סכום</th><th>אמצעי</th><th>עבור</th><th><span class="vh">פעולות</span></th></tr></thead>${MosditExport.cut('tbody',P,n,p=>`<tr><td>${dmy(p.date)}${p.date>now?' (עתידי)':''}</td><td>${esc(name[p.kid].name)}</td><td class="n">${money(p.ag)}</td><td>${esc(p.how)}</td><td>${esc(cn[p.c]||'')}</td><td><button class="btn g" type="button" data-x="${esc(p.id)}" data-ask="התשלום של ${esc(name[p.kid].name)}, ${money(p.ag)}">מחיקה</button></td></tr>`)}</table></div>${left>0?phone?`<div class="row" data-short><button class="btn g" type="button" id="ymore">${left===1?'עוד תשלום אחד':`עוד ${Math.min(STEP,left)} תשלומים`}</button><span class="note">מוצגים ${n} מתוך ${P.length}</span></div>`:'<p class="note" data-short>מוצגים 300 האחרונים.</p>':''}<p class="note">שיק שחזר: מוחקים את התשלום, והחוב נפתח מחדש.</p>`:'<div class="empty">עוד לא נרשמו תשלומים.</div>';
      $('#yl').querySelectorAll('[data-x]').forEach(x=>drop(x,()=>{MosditParentsBank.removed(s,s.pays.find(p=>p.id===x.dataset.x));s.pays=s.pays.filter(p=>p.id!==x.dataset.x)}));
      if($('#ymore'))$('#ymore').onclick=()=>{seen+=STEP;list(n)};
      if(from){const r=$('#yl').querySelectorAll('tbody tr')[from];r.tabIndex=-1;r.focus({preventScroll:true})}};list();
    $('#yf').onsubmit=ev=>{ev.preventDefault();const p={id:uid(),kid:$('#yk').value,date:$('#yd').value,ag:ag($('#ya').value),how:$('#yh').value,c:$('#yc').value},say=(x,f)=>{$('#ym').textContent=x;$(f).focus()};if(!p.kid)return say('קודם מוסיפים תלמידים.','#yk');if(!p.ag)return say('הסכום צריך להיות גדול מאפס.','#ya');if(!isDate(p.date))return say('צריך תאריך.','#yd');
      s.pays.push(p);open=p.kid;store();draw();toast('התשלום נרשם')};
    MosditParentsBank.panel($('#ybk'),{set:s,key:part(s),sets:all,id:X.id,org:!!X.org,H,uid,save(){store();draw()}});
    intake(s,$('#yin'),{id:'yi',title:'קליטת תשלומים מאקסל',note:'כיתה דרושה רק כשיש שני תלמידים באותו שם. תשלום שכבר נרשם (אותו תלמיד, תאריך וסכום) לא נקלט שוב.',what:'תשלומים של הורים',file:'תשלומים לדוגמה',unit:'תשלומים',head:['תלמיד','תאריך','סכום (₪)','אמצעי תשלום'],
      cols:[...NAME,{k:'amount',name:'סכום',re:AMOUNT},{k:'date',name:'תאריך',re:/^תאריך( ה?(תשלום|פי?רעון|ערך))?$/},{k:'how',name:'אמצעי תשלום',re:/^(אמצעי|אופן|סוג|צורת) ה?תשלום$/},{k:'charge',name:'עבור',re:/^(עבור|(שם )?ה?חיוב)$/},FULL],need:[NEED,['amount'],['date']],sample:[['דוגמה','נועה','ג1',180,'15/01/2027','אשראי','טיול שנתי']],
      read:r=>readPays(s,r,H),put:L=>{L.forEach(p=>{const i=s.pays.findIndex(x=>x.id===p.id);if(i<0)s.pays.push(p);else s.pays[i]=p})}})}
  /* a file for one part of the list. Cancelling it puts the whole list back as it was */
  function intake(s,host,x){MosditIntake.box(host,{...x,into:{x:s,name:s.name+' · '+s.year},take:L=>{const was=JSON.stringify(s);x.put(L);store();draw();return()=>{const i=all.indexOf(s);if(i<0||!X.alive(all))return;all[i]=JSON.parse(was);store();draw()}}},H)}

  /* ---- encrypted copy ---- */
  function file(b){const $=q=>b.querySelector(q);
    b.innerHTML=`<div class="panel sec"><h2>שמירה ופתיחה של קובץ מוצפן</h2><p class="note">הקובץ כולל את כל הרשימות של כל המוסדות, ומוצפן בסיסמה שתבחרו. בלי הסיסמה אי אפשר לפתוח אותו, גם לא אנחנו.</p><div class="fl"><label class="f">סיסמה לקובץ (לפחות 10 תווים)<input id="fp" type="password" autocomplete="new-password" dir="ltr"></label><label class="f">הסיסמה שוב, לשמירה<input id="fp2" type="password" autocomplete="new-password" dir="ltr"></label><label class="f">קובץ לפתיחה<input id="ff" type="file" accept=".mosdit"></label></div><div class="row"><button class="btn" type="button" id="fs">שמירת קובץ מוצפן</button><button class="btn g" type="button" id="fo">פתיחת הקובץ</button></div><p id="fm" role="status"></p></div>`;
    const say=x=>{$('#fm').textContent=x};
    $('#fs').onclick=async()=>{const p=$('#fp').value;if(!all.length)return say('אין עדיין מה לשמור.');if(p.length<10)return say('הסיסמה צריכה לפחות 10 תווים.');if(p!==$('#fp2').value)return say('הסיסמאות לא זהות.');say('מצפין…');
      try{const x=await MosditPayments.seal({kind:'parents',sets:all},p);say(await MosditExport.file({what:'תשלומי הורים, קובץ מוצפן',count:all.reduce((n,s)=>n+s.kids.length,0),name:'mosdit-parents-'+today()+'.mosdit',body:x})?'הקובץ ירד. בלי הסיסמה אי אפשר לשחזר אותו.':'הקובץ לא ירד.')}catch(e){say('ההצפנה נכשלה, ולכן הקובץ לא נשמר. נסו שוב.')}};
    let sure=false;$('#ff').onchange=()=>{sure=false};
    $('#fo').onclick=async()=>{const f=$('#ff').files[0];if(!f)return say('בחרו קובץ לפתיחה.');if(all.length&&!sure){sure=true;return say('הפתיחה תחליף את כל הרשימות, של כל המוסדות. ללחוץ שוב כדי להמשיך.')}say('פותח…');
      let n;try{n=load(await MosditPayments.unseal(await MosditReaders.textOf(f),$('#fp').value))}catch(e){return say(e.user||'הקובץ לא נפתח: הסיסמה שגויה, או שזה לא קובץ של תשלומי הורים.')}
      if(!m.isConnected||!X.alive(all))return;MosditParentsBank.reset();MosditCollect.reset();X.swap(all=n);cur='';open='';tab='st';store();draw();toast('הקובץ נפתח')}}
  draw()}
window.MosditParents={reset(){gen++;MosditLetters.reset();MosditParentsBank.reset();MosditCollect.reset();D=null;cur='';tab='st';open=''},board,data,dues,account,expected,match,CREDIT,readKids,readPays,readCharges,readOpening,putOpening,load,later};
Object.assign(window.MosditCalcs,{parents});
})();
