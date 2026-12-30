/* org-vault: encrypts and decrypts the working data that an institution keeps on the server (M-077).
   It stands between the site and supabase/org-vault.sql and has no rights of its own: every call to the database is made with
   the signed-in user's token, and the database decides and logs. The service key is never used here.
   Nothing that was typed, and no key, is written to the function's log or put in an error. */
import {keyring,toolsOf,newKey} from './keys.mjs';

/* What may be kept, and nothing else: field -> longest text. A field that is not here is dropped. No medical details,
   documents, family details, card numbers or passwords. list: shown in the list. hidden: opened by a click, and logged.
   more: guard: the card also keeps the change of account that waits for a phone call, and the history of changes (assets/payguard.js).
   plan: the parts and activities of a yearly budget (assets/orgbudget.js). hours: a version of the timetable (assets/timetable.js).
   index: the field, or the fields together, that find the same card twice. */
export const FIELDS={
  payees:{list:{name:100,kind:10,phone:20,address:150},hidden:{id:12,bank:3,branch:4,account:14,iban:30},mask:{id:4,account:4},index:'id',more:'guard'},
  team:{list:{name:80,phone:20,mail:120,street:120,city:60,zip:10,rank:60,grade:20,sen:5,edu:10,job:20,start:10,end:10,pfund:100,efund:100},
    hidden:{idn:9,scope:6,gross:12,base:12},mask:{idn:4},index:'idn'},
  /* one record for a year. name: the year */
  budgets:{list:{name:20,frame:20,draft:1,lock:10},hidden:{},mask:{},index:'name',more:'plan'},
  /* one payment to a payee. src: its key in the browser it came from. bk, bd, ba, bc: that it left the bank (assets/suppliers-bank.js):
     a mark made of the day, the sum and a hash, without the wording of the bank. The hidden part is the account as it was then */
  transfers:{list:{name:100,kind:10,month:7,amount:15,ref:20,filed:10,paid:10,note:200,src:40,bk:60,bd:10,ba:15,bc:40},hidden:{id:12,bank:3,branch:4,account:14,iban:30},mask:{id:4,account:4},index:'src',days:['bd']},
  /* one version of the timetable. name: the day it starts. pub: teachers may see their own hours in it */
  schedule:{list:{name:10,to:10,lock:10,pub:1},hidden:{},mask:{},index:'name',more:'hours',days:['name','to','lock']},
  /* one pupil in one school year (its ending year). g, p: grade and parallel class. No address, phone, family, documents or health */
  pupils:{list:{name:100,year:4,g:2,p:2,raw:30,track:10,from:10,to:10},hidden:{id:15,birth:10},mask:{id:4},index:['year','id']},
  /* absences and stand-ins. name: the month (yyyy-mm) in which they start, or set: the choices of the screen. The kind of
     absence only: no reason, no medical detail. Staff are the ids of the timetable, without a name */
  absences:{list:{name:7},hidden:{},mask:{},index:'name',more:'away'},
  /* the estimates for three years. One record, name: plan */
  forecasts:{list:{name:4,year:4},hidden:{},mask:{},index:'name',more:'whatif'},
  /* name: accounts, plan or commits. Balances only: no account numbers and no bank movements */
  banks:{list:{name:8},hidden:{},mask:{},index:'name',more:'money'},
  /* what parents were charged and paid. name: the id of a list, or the id/yyyy-mm of the payments and the contacts of one month in it.
     The names of payers as the bank writes them stay in the browser */
  fees:{list:{name:50,title:80,year:20,month:7},hidden:{},mask:{},index:'name',more:'fees'}};
const UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,WHY=['view','edit','pay','export'];
const day0=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'});   // today, in Israel
/* M-157: a year that did not start yet is opened only by an institution whose license covers its first day. The first day of the
   year that a row belongs to, or '' when it has none. A year is typed as text, and text that is not a year is not guessed */
const school=y=>`${y-1}-09-01`,GEM=Object.fromEntries([...'אבגדהוזחטיכלמנסעפצקרשת'].map((c,i)=>[c,i<9?i+1:i<18?(i-8)*10:(i-17)*100]).concat([['ך',20],['ם',40],['ן',50],['ף',80],['ץ',90]]));
const yearStart=v=>{const t=String(v||'').normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim(),n=t.match(/20\d\d/g)||[],h=/^(?:ה ?)?ת([א-ת ]{1,6})$/.exec(t.replace(/ (?=\S$)/,''));
  if(n.length)return n.length>1||/^20\d\d \d\d$/.test(t)?`${n[0]}-09-01`:`${n[0]}-01-01`;
  if(!h)return '';const sum=400+[...h[1].replace(/ /g,'')].reduce((a,c)=>a+GEM[c],0);return sum>=700&&sum<900?school(sum+1240):''};
const STARTS={schedule:d=>d.name?school(+d.name.slice(0,4)+(d.name.slice(5,7)>='09'?1:0)):'',pupils:d=>/^20\d\d$/.test(d.year)?school(+d.year):'',budgets:d=>yearStart(d.name),fees:d=>yearStart(d.year)};
const digits=v=>String(v??'').replace(/[\s\-–\/\p{Cf}]/gu,'');
export class Refuse extends Error{constructor(message,status=400){super(message);this.status=status}}
/* a value longer than its field is refused, never cut: a cut account number is a wrong account number */
const pick=(o,spec)=>{const r={};for(const k in spec){const v=String(o[k]??'').trim();if(v.length>spec[k])throw new Refuse('too long');if(v)r[k]=v}return r};
/* the last digits of the hidden fields, for the list. A short value shows nothing, so that it is not given away whole */
const masks=(o,spec)=>{const r={};for(const k in spec){const v=digits(o[k]);if(v)r[k]=v.length>spec[k]+1?v.slice(-spec[k]):''}return r};

/* chg and log of a payee: known parts only, and anything else in them is refused. They hold account numbers, so they are hidden */
const DAY=/^(2[01]\d{2}-\d{2}-\d{2})?$/,BANK={bank:40,branch:10,account:20,iban:40},MAXLOG=20;
const bad=()=>{throw new Refuse('bad request')},obj=o=>o&&typeof o==='object'&&!Array.isArray(o)?o:bad(),day=v=>DAY.test(v??'')?v||'':bad();
const change=o=>{obj(o);if(o.t==='phone')return {t:'phone',at:day(o.at),...pick(o,{from:30,to:30})};
  if(o.t!=='ok'&&o.t!=='no'||o.src!=null&&!/^[a-z]{1,10}$/.test(o.src))bad();
  return {t:o.t,at:day(o.at),from:pick(obj(o.from),BANK),to:pick(obj(o.to),BANK),...pick(o,{by:60,src:10,phone:30,who:60,second:60})}};
/* The rule against payment fraud (assets/payguard.js), kept here too, so that it does not depend on the browser: when the account of an
   existing card changes, the last account that was not in doubt stays beside it until a verification is recorded. The history only
   grows, and the name and the date in it are of whoever is signed in. An emptied account counts as a change. */
const strip=v=>digits(v).replace(/^0+/,''),accounts=o=>{const r=[],i=digits(o.iban).toUpperCase(),m=/^IL\d\d(\d{3})(\d{3})(\d{13})$/.exec(i);
  if(strip(o.account))r.push([o.bank,o.branch,o.account].map(strip).join('-'));if(i)r.push(m?m.slice(1).map(strip).join('-'):i);return r};
const sameAccount=(a,b)=>{const x=accounts(a),y=accounts(b);return x.length>0&&x.every(k=>y.includes(k))};
const guard=(next,phone,old,oldPhone,by,today)=>{const base=old.chg?old.chg.from:old,was=old.log||[],left=was.map(x=>JSON.stringify(x)),added=[];
  for(const x of next.log||[]){const i=left.indexOf(JSON.stringify(x));if(i>=0)left.splice(i,1);else if(x.t==='no'||x.t==='ok'&&sameAccount(next,x.to))added.push({...x,at:today,by,from:pick(base,BANK)})}
  if(strip(oldPhone)!==strip(phone))added.unshift({t:'phone',at:today,...(oldPhone?{from:oldPhone}:{}),...(phone?{to:phone}:{})});
  const r={...next},log=[...was,...added].slice(-MAXLOG);delete r.log;if(log.length)r.log=log;
  if(accounts(base).length&&!sameAccount(next,base)){
    if(added.some(x=>x.t==='ok'&&x.who&&x.phone))delete r.chg;
    else r.chg={at:old.chg&&old.chg.at||today,from:pick(base,BANK),...pick({phone:old.chg?old.chg.phone:oldPhone},{phone:30}),other:!!(old.chg&&old.chg.other)}}
  return r};
/* A card that gets its first account, or comes back from the recycle bin: is this a payee that has another account here? twins: the
   other cards of the same payee, {data, hidden}, the latest first. Then the card waits for a phone call, as after a change of account.
   mine: a verification that is written in the card itself is enough. Not for a card from the bin: it was written before the other one */
/* names that look the same are the same: hidden direction marks, vowel points, punctuation and spaces do not make another payee */
const nameKey=v=>String(v||'').normalize('NFKC').replace(/["'״׳”“’‘`\p{Cf}\p{M}]/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim().toLowerCase();
const waits=(card,twins,today,mine)=>{if(card.chg||!accounts(card).length)return card;const L=twins.map(x=>({base:x.hidden.chg?x.hidden.chg.from:x.hidden,phone:x.hidden.chg?x.hidden.chg.phone:x.data.phone})).filter(x=>accounts(x.base).length);
  if(!L.length||L.some(x=>sameAccount(card,x.base))||mine&&(card.log||[]).some(x=>x.t==='ok'&&x.who&&x.phone&&sameAccount(card,x.to)))return card;
  return {...card,chg:{at:today,from:pick(L[0].base,BANK),...pick(L[0],{phone:30}),other:true}}};
const MORE={guard:o=>{const r={};if(o.chg!=null){const c=obj(o.chg);r.chg={at:day(c.at),from:pick(obj(c.from),BANK),...pick(c,{phone:30}),other:c.other===true}}
  if(o.log!=null){if(!Array.isArray(o.log)||o.log.length>MAXLOG)bad();if(o.log.length)r.log=o.log.map(change)}return r},
  /* pay: what salaries cost for a part in some months, as totals. paid: expenses that were paid, by the id of the request (assets/budgetpaid.js) */
  plan:o=>small({...(o.pay?{pay:many(o.pay,2000,p=>({...pick(p,{part:60}),from:has(MONTH,p.from)||bad(),to:has(MONTH,p.to)||bad(),cost:num(p.cost),gross:num(p.gross),n:whole(p.n,1e5)}))}:{}),
    ...(o.paid?{paid:many(o.paid,5000,x=>({id:id(x.id),...pick(x,{t:100,part:60}),sum:num(x.sum),on:day(x.on),...(x.item?{item:id(x.item)}:{}),...(typeof x.own==='boolean'?{own:x.own}:{}),...(x.off===true?{off:true}:{})}))}:{}),
    ...(o.buy?{buy:many(o.buy,300,x=>pick(x,{name:100,rent:20,price:20,keep:20,life:20}))}:{}),   // renting or buying an item, as typed
    parts:many(o.parts,60,p=>pick(p,{name:60,amount:20})),acts:many(o.acts,300,a=>({...pick(a,{id:20,cat:60,name:100,part:60}),items:many(a.items,200,i=>pick(i,{id:40,name:100,supplier:100,plan:20,actual:20}))}))})};

const KEY=/^[a-z0-9]{1,12}$/,CARD=/^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})?$/,LARGEST=290000;
const many=(l,max,f)=>{if(!Array.isArray(l)||l.length>max)bad();return l.map(x=>f(obj(x)))},small=r=>{if(new TextEncoder().encode(JSON.stringify(r)).length>LARGEST)throw new Refuse('too long');return r};
const key=(v,none)=>KEY.test(v??'')||none&&(v??'')===''?v||'':bad();
/* the week of a kindergarten in a version: its hours, and the kindergartens by name */
const gan=o=>{const w=obj(obj(o).w),r={};for(const k of ['t1','t2','tf','a1','a2','a3','af'])r[k]=/^\d\d:\d\d$/.test(w[k])?w[k]:bad();r.edu=String(w.edu??'');if(r.edu.length>5)bad();
  return {w:r,gans:many(o.gans,60,x=>({id:key(x.id),...pick(x,{name:80}),off:whole(x.off,5)}))}};
/* the days of somebody who works by the clock (clockOf in assets/timetable.js): from, until, and the break in minutes */
const TIME=/^(([01]\d|2[0-3]):[0-5]\d)?$/,clock=l=>{if(!Array.isArray(l)||l.length!==6)bad();return l.map(x=>({a:has(TIME,obj(x).a),b:has(TIME,x.b),r:has(/^\d{0,3}$/,x.r)}))};
/* the weekly hours that were allotted to the institution, as typed (allotted in assets/timetable.js), and the kinds counted against them */
const std=o=>({h:/^\d{1,6}(\.\d{1,2})?$/.test(obj(o).h)?String(o.h):bad(),t:Array.isArray(o.t)&&o.t.length<=4&&o.t.every(k=>/^(front|ind|stay|role)$/.test(k))?o.t.map(String):bad()});
/* a whole version of the timetable, field by field */
MORE.hours=o=>{if(!Array.isArray(o.hours)||o.hours.length!==6||!o.hours.every(h=>Number.isInteger(h)&&h>=0&&h<=14))bad();
  const slots=Object.entries(obj(o.slots));if(slots.length>12000)bad();
  return small({vid:key(o.vid),hours:o.hours,...(o.gan?{gan:gan(o.gan)}:{}),...(o.std?{std:std(o.std)}:{}),classes:many(o.classes,200,c=>({id:key(c.id),...pick(c,{name:80})})),
    staff:many(o.staff,400,p=>({id:key(p.id),card:CARD.test(p.card??'')?p.card||'':bad(),...pick(p,{name:80,table:3,base:8,others:8}),...(p.clock?{clock:clock(p.clock)}:{}),
      roles:many(p.roles,30,r=>pick(r,{id:12,name:80,pct:8,hours:8,units:2})),bagrut:many(p.bagrut,30,b=>pick(b,{subj:80,total:8,taught:8,pupils:8,share:8,hours:8,pct:8}))})),
    slots:Object.fromEntries(slots.map(([k,s])=>{if(!/^[a-z0-9]{1,12}\|[0-5]\|\d{1,2}$/.test(k)||!/^(front|ind|stay|role)$/.test(obj(s).t))bad();return [k,{t:s.t,c:key(s.c,true),...pick(s,{b:80})}]})),
    acts:many(o.acts,300,a=>({...pick(a,{name:80,hours:8}),date:day(a.date),who:key(a.who,true)}))})};
/* the documents that are kept whole, in parts. Every value has its kind: a number stays a number, and anything unknown is refused or dropped */
const ID=/^[\w-]{1,40}$/,MONTH=/^(\d{4}-(0[1-9]|1[0-2]))?$/,has=(re,v)=>re.test(v??'')?v||'':bad(),id=v=>ID.test(v??'')?v:bad(),yes=v=>v===true;
const num=(v,max=1e12)=>typeof v==='number'&&Math.abs(v)<=max?v:bad(),whole=(v,max=1e14)=>Number.isInteger(v)&&v>=0&&v<=max?v:bad(),when=v=>day(v)||bad();
const dict=(o,max,ok,f)=>{const l=Object.entries(obj(o??{}));if(l.length>max)bad();return Object.fromEntries(l.map(([k,v])=>ok.test(k)?[k,f(v)]:bad()))};
const KINDS=/^(sick|family|reserve|duty|leave|parent|mourn|other)$/,STATE=/^(win|stay|edge|ind|role|off)?$/;
MORE.away=o=>{if(o.set!=null){const s=obj(o.set);if(!Array.isArray(s.offer)||s.offer.length>6)bad();
    return small({set:{ext:many(s.ext,500,x=>({id:key(x.id),...pick(x,{name:80})})),off:many(s.off,500,x=>({...pick(x,{name:80}),from:when(x.from),to:when(x.to)})),
      offer:s.offer.map(x=>has(STATE,x)),ind:yes(s.ind),admin:yes(s.admin),...(s.nos?{nos:dict(s.nos,1000,KEY,v=>/^[\w-]{1,20}$/.test(v)?v:bad())}:{})}})}
  return small({rows:many(o.rows,3000,r=>({id:key(r.id),who:key(r.who),from:when(r.from),to:when(r.to),type:has(KINDS,r.type)||bad(),...(r.h1!=null?{h1:whole(r.h1,14),h2:whole(r.h2,14)}:{})})),
    covers:dict(o.covers,20000,/^[a-z0-9]{1,12}\|\d{4}-\d\d-\d\d\|\d{1,2}$/,c=>({by:/^(-|(x:)?[a-z0-9]{1,12})$/.test(obj(c).by)?c.by:bad(),st:has(STATE,c.st)}))})};
const YEARLY=['stu','cls','sal','cut','inc','oth','exp'];
MORE.whatif=o=>small({base:pick(obj(o.base),{students:300,per:300,other:300,salary:300,each:300,fixed:300}),...pick(o,{src:300}),
  list:many(o.list,6,s=>({...pick(s,{name:40,size:300,cost:300,once:300}),...Object.fromEntries(YEARLY.map(k=>[k,Array.isArray(s[k])&&s[k].length===3?s[k].map(v=>pick({v},{v:300}).v||''):bad()]))}))});
const FLOW=/^(moe|parents|inc|salary|supp|loan|exp)$/;
MORE.money=o=>o.accounts!=null?small({accounts:many(o.accounts,100,a=>({id:id(a.id),...pick(a,{name:60}),line:num(a.line??0),...(a.date?{bal:num(a.bal),date:when(a.date)}:{})})),...pick(o,{end:10})})
  :o.plan!=null?small({plan:many(o.plan,2000,l=>({id:id(l.id),dir:has(/^(in|out)$/,l.dir)||bad(),kind:has(FLOW,l.kind)||bad(),...pick(l,{name:120}),amount:num(l.amount),freq:has(/^[mo]$/,l.freq)||bad(),src:has(/^(c:[\w-]{1,40}|mitar)$|^$/,l.src),
      ...(l.freq==='o'?{date:when(l.date)}:{day:whole(l.day,31),from:has(MONTH,l.from),to:has(MONTH,l.to),...(l.step!=null?{step:whole(l.step,12)}:{})})}))})
  :small({commits:many(o.commits,1000,c=>({id:id(c.id),type:has(/^(lease|contract|ins|loan|other)$/,c.type)||bad(),...pick(c,{name:80}),end:day(c.end),after:has(/^(no|auto|ask)$/,c.after)||bad(),before:whole(c.before,999),amount:num(c.amount??0),freq:has(/^(1|2|3|6|12|o)$/,c.freq)||bad(),pay:day(c.pay)}))});
MORE.fees=o=>o.pays!=null?small({pays:many(o.pays,5000,p=>({id:id(p.id),kid:id(p.kid),date:when(p.date),ag:whole(p.ag),...pick(p,{how:20,b:60,bc:40}),c:p.c?id(p.c):''})),
    ...(o.calls?{calls:many(o.calls,5000,c=>({id:id(c.id),kids:Array.isArray(c.kids)&&c.kids.length<=60?c.kids.map(id):bad(),at:when(c.at),how:has(/^(tel|msg|let|meet)$/,c.how)||bad(),res:has(/^(pay|none|told|said|talk)$/,c.res)||bad(),...(c.by?{by:when(c.by)}:{})}))}:{}),
    ...(o.off?{off:Array.isArray(o.off)&&o.off.length<=5000?o.off.map(x=>typeof x==='string'&&x&&x.length<=60?x:bad()):bad()}:{})})
  :small({kids:many(o.kids,5000,k=>({id:id(k.id),...pick(k,{name:80,cls:20,parent:80})})),
    charges:many(o.charges,300,c=>({id:id(c.id),...pick(c,{name:80,type:30,cls:200,item:40}),ag:whole(c.ag),due:when(c.due),n:whole(c.n,12)})),
    over:dict(o.over,50000,/^[\w-]{1,40}\|[\w-]{1,40}$/,v=>whole(v))});
/* what one person may see of a version: their own hours and activities. No name, no hours and no details of anybody else */
const ownHours=(data,v,person)=>{const me=v.staff.find(p=>p.id===person);if(!me)return null;const cl=new Map(v.classes.map(c=>[c.id,c.name||'']));
  return {from:data.name,to:data.to||'',hours:v.hours,...(me.clock?{clock:me.clock}:{}),
    slots:Object.entries(v.slots).map(([k,s])=>[k.split('|'),s]).filter(([[who,d,h],s])=>who===person&&+h<=v.hours[d]&&+h>0&&(s.t!=='front'||cl.has(s.c)))
      .map(([[,d,h],s])=>({d:+d,h:+h,t:s.t,...(s.t==='front'?{cls:cl.get(s.c)}:{}),b:s.b||''})).sort((a,b)=>a.d-b.d||a.h-b.h),
    acts:v.acts.filter(a=>!a.who||a.who===person).map(a=>({name:a.name||'',date:a.date,hours:a.hours||''}))}};

/* The pupils of one person: names and classes only, of the classes this person teaches in the published version that is in force today,
   and only pupils of this school year who are there today. klass is the rule of assets/students.js; a class that is not „grade and
   parallel” is matched by its name. Not sure = not matched, so that a teacher is never shown another class */
const GRADE=['','א','ב','ג','ד','ה','ו','ז','ח','ט','י','יא','יב','יג','יד'];
const klass=v=>{const s=String(v??'').replace(/[״׳"'`”“’]/g,'').replace(/^(כיתה|שכבה)\s*/,'').replace(/\s+/g,' ').trim();let m,g=0,p='';
  if(m=s.match(/^(יא|יב|יג|יד|[א-י])[ \-\/.]*(\d{1,2})?$/)){g=GRADE.indexOf(m[1]);p=m[2]||''}
  else if(m=s.match(/^(\d{1,2})[ \-\/.]+(\d{1,2})$/)){g=+m[1];p=m[2]}
  else if(/^\d{3,4}$/.test(s)){g=Math.floor(s/100);p=String(s%100)}
  else if(/^\d{1,2}$/.test(s))g=+s;
  return g>=1&&g<=14?g+'|'+(+p||''):nameKey(s)&&'='+nameKey(s)};
const inForce=(L,today)=>L.filter(x=>x.name<=today&&(!x.to||today<=x.to)).reduce((a,x)=>!a||x.name>=a.name?x:a,null);
const ownPupils=(v,pupils,today)=>{if(!v)return {from:'',classes:[]};
  const names=[...new Set(v.slots.filter(s=>s.t==='front').map(s=>s.cls).filter(Boolean))],year=String(+today.slice(0,4)+(+today.slice(5,7)>=9?1:0)),by=new Map();
  for(const d of pupils)if(d.year===year&&(!d.from||d.from<=today)&&(!d.to||today<=d.to)){const k=+d.g?d.g+'|'+(+d.p||''):klass(d.raw);if(k)by.set(k,[...by.get(k)||[],d.name])}
  return {from:v.from,classes:names.map(name=>({name,pupils:(by.get(klass(name))||[]).slice().sort((a,b)=>a.localeCompare(b,'he'))})).sort((a,b)=>a.name.localeCompare(b.name,'he',{numeric:true}))}};

/* env: {url, apikey, master, gate, origins[]}. rpc is replaced in the tests. */
export function service(env,send=fetch){
  let ring=null;
  const rpc=async(token,name,args)=>{
    const r=await send(`${env.url}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:env.apikey,Authorization:token,'Content-Type':'application/json'},body:JSON.stringify(args)});
    const text=await r.text();let j=null;try{j=text?JSON.parse(text):null}catch(e){}
    if(!r.ok)throw new Refuse(known(j&&j.message),r.status===401||r.status===403||j&&j.code==='42501'?403:400);
    return j};
  /* only sentences we wrote ourselves go back; anything else could quote a value */
  const KNOWN=['vault closed','not allowed','daily limit reached','changed meanwhile','key changed','row limit reached','bad request','export blocked','wrong master key','already there','bin full','license ends first'];
  const known=m=>KNOWN.includes(m)?m:'database refused';

  async function run(token,q){
    const org=String(q.org||''),mod=String(q.module||''),spec=Object.hasOwn(FIELDS,mod)?FIELDS[mod]:null,g=env.gate,own=q.action==='mine',kids=q.action==='mine_pupils';
    if(!UUID.test(org)||!spec&&!own&&!kids)throw new Refuse('bad request');
    ring=ring||keyring(env.master);const R=await ring;
    /* a teacher's own hours, from the versions that were published. The rest of the timetable is opened here and never returned */
    if(own){const r=await rpc(token,'vault_mine',{gate_secret:g,target:org});if(!r.person)return {linked:false,rows:[]};if(!r.rows.length)return {linked:true,rows:[]};
      const T=await toolsOf(await R.unwrapKey(r.wrapped,org)),out=[];
      for(const x of r.rows)try{const at={org,mod:'schedule',id:x.id},data=await T.open(x.body,at,'body');if(data.pub!=='1')continue;
        const v=ownHours(data,await T.open(x.secret,at,'secret'),r.person);if(v)out.push(v)}catch(e){}   // one damaged version does not hide the others
      return {linked:true,rows:out.sort((a,b)=>a.from<b.from?-1:1)}}
    /* and the pupils of a teacher whom a manager allowed it. The other names are opened here and never returned */
    if(kids){const r=await rpc(token,'vault_mine_pupils',{gate_secret:g,target:org});if(!r.rows.length||!r.pupils.length)return {from:'',classes:[]};
      const T=await toolsOf(await R.unwrapKey(r.wrapped,org)),pub=[];
      for(const x of r.rows)try{const data=await T.open(x.body,{org,mod:'schedule',id:x.id},'body');if(data.pub==='1')pub.push({...data,x})}catch(e){}
      /* first the version of today, and only then the person: who is not in it sees nobody, also when an older version was left open */
      const now=inForce(pub,day0()),v=now&&ownHours(now,await T.open(now.x.secret,{org,mod:'schedule',id:now.x.id},'secret'),r.person);
      const L=(await Promise.all(r.pupils.map(x=>T.open(x.body,{org,mod:'pupils',id:x.id},'body').catch(()=>null)))),good=L.filter(Boolean);
      return {...ownPupils(v,good,day0()),...(good.length<L.length?{broken:L.length-good.length}:{})}}
    const base={gate_secret:g,target:org,mod};
    const tools=async w=>{const raw=await R.unwrapKey(w,org);
      if(!R.isCurrent(w))await rpc(token,'vault_rewrap',{...base,was:w,fresh:await R.wrapKey(raw,org),mark:R.mark()});return toolsOf(raw)};
    const place=id=>({org,mod,id});

    if(q.action==='list'){
      const r=await rpc(token,'vault_list',base);if(!r.rows.length)return {rows:[]};
      const T=await tools(r.wrapped);
      return {rows:await Promise.all(r.rows.map(async x=>({id:x.id,rev:x.rev,at:x.at,by:x.by,
        ...await T.open(x.body,place(x.id),'body').then(data=>({data}),()=>({broken:true}))})))}}   // one damaged card does not hide the others

    if(q.action==='open'){
      const ids=q.why==='export'?[]:q.ids;
      if(!WHY.includes(q.why)||!Array.isArray(ids)||ids.length>5000||!ids.every(x=>UUID.test(x)))throw new Refuse('bad request');
      const r=await rpc(token,'vault_open',{...base,ids,why:q.why});if(!r.rows.length)return {rows:[]};
      const T=await tools(r.wrapped);
      const all=await Promise.all(r.rows.map(async x=>{try{return {id:x.id,rev:x.rev,hidden:await T.open(x.secret,place(x.id),'secret'),...(x.body?{data:await T.open(x.body,place(x.id),'body')}:{})}}catch(e){return null}}));
      const rows=all.filter(Boolean),broken=all.length-rows.length;if(!rows.length)throw new Error('nothing opens');   // one damaged card does not stop the others, and is counted
      return broken?{rows,broken}:{rows}}

    if(q.action==='save'){
      /* a row: {id, rev} of an existing card or neither for a new one, data, and hidden. hidden null = did not change. What the
         list shows of the hidden part is made here, from the card itself, and never taken from the browser */
      if(!Array.isArray(q.rows)||!q.rows.length||q.rows.length>200)throw new Refuse('bad request');
      const rows=q.rows.map(x=>{if(!x||typeof x!=='object'||!x.data||typeof x.data!=='object')throw new Refuse('bad request');
        const old=x.id!=null;if(old&&(!UUID.test(x.id)||!Number.isInteger(x.rev))||!old&&!x.hidden)throw new Refuse('bad request');
        const data=pick(x.data,spec.list),hidden=x.hidden?{...pick(x.hidden,spec.hidden),...(spec.more?MORE[spec.more](x.hidden):{})}:null;if(!data.name)throw new Refuse('name missing');
        for(const k of spec.days||[])day(data[k]);
        /* key: made by the browser, and the same when it tries again. A card that was already saved under it is refused as changed meanwhile */
        return {id:old?x.id:typeof x.key==='string'&&UUID.test(x.key)?x.key:crypto.randomUUID(),rev:old?x.rev:null,data,hidden}});
      const late=STARTS[mod]?rows.map(x=>STARTS[mod](x.data)).filter(d=>d>day0()).sort().pop():'';
      if(late&&!await rpc(token,'org_covers',{target:org,day:late}))throw new Refuse('license ends first',403);
      const same=x=>{const v=[].concat(spec.index).map(k=>digits(x.hidden[k]??x.data[k]));return v.every(Boolean)?v.join('|').replace(/^0+/,''):''};
      const w=await rpc(token,'vault_key',{...base,fresh:await R.wrapKey(newKey(),org),mark:R.mark()}),T=await tools(w);
      const now=R.isCurrent(w)?w:await rpc(token,'vault_key',{...base,fresh:await R.wrapKey(newKey(),org),mark:R.mark()});   // tools() has just re-encrypted it
      const need=rows.filter(x=>x.rev!==null&&(spec.more==='guard'||!x.hidden)).map(x=>x.id);
      if(need.length){const b=await rpc(token,'vault_before',{...base,ids:need}),by=new Map(b.rows.map(x=>[x.id,x])),today=day0();
        for(const x of rows)if(need.includes(x.id)){const o=by.get(x.id);if(!o||o.rev!==x.rev)throw new Refuse('changed meanwhile');
          const was=await T.open(o.body,place(x.id),'body');if(spec.more!=='guard'){x.last=was.last||{};continue}
          const h=await T.open(o.secret,place(x.id),'secret');x.had=accounts(h.chg?h.chg.from:h).length>0&&nameKey(was.name)===nameKey(x.data.name)&&(!x.hidden||digits(h.id)===digits(x.hidden.id));x.hidden=guard(x.hidden||h,x.data.phone||'',h,was.phone||'',pick({by:String(b.me||'').slice(0,60)},{by:60}).by||'',today)}}
      for(const x of rows){x.idx=x.hidden?await T.index(same(x),mod):null;x.nidx=spec.more==='guard'?await T.index(nameKey(x.data.name),mod+'/name'):''}
      const first=spec.more==='guard'?rows.filter(x=>!x.had&&!x.hidden.chg&&accounts(x.hidden).length):[];   // an account that was not compared with anything yet, or a card that became another payee
      if(first.length){const some=k=>[...new Set(first.map(x=>x[k]).filter(Boolean))],L=await rpc(token,'vault_twins',{...base,idxs:some('idx'),nidxs:some('nidx')}),seen=[];
        for(const t of L)try{seen.push({...t,data:await T.open(t.body,place(t.id),'body'),hidden:await T.open(t.secret,place(t.id),'secret')})}catch(e){}   // a damaged card cannot be compared
        for(const x of first){x.hidden=waits(x.hidden,seen.filter(t=>t.id!==x.id&&(t.idx&&t.idx===x.idx||t.nidx&&t.nidx===x.nidx)),day0(),true);x.known=L.map(t=>t.id);seen.push(x)}}   // also with the others of this request
      for(const x of rows)x.data={...x.data,last:x.hidden?{...masks(x.hidden,spec.mask),...(x.hidden.chg?{chg:'1'}:{})}:x.last};   // chg: the list marks a card that waits for verification
      const out=await rpc(token,'vault_save',{...base,wrapped_seen:now,rows_in:await Promise.all(rows.map(async x=>({id:x.id,rev:x.rev,body:await T.seal(x.data,place(x.id),'body'),
        secret:x.hidden?await T.seal(x.hidden,place(x.id),'secret'):null,idx:x.idx,nidx:x.nidx,...(x.known?{known:x.known}:{})})))});
      return {rows:out.map((o,i)=>rows[i].data.last&&rows[i].data.last.chg?{...o,waits:true}:o)}}

    /* the recycle bin: what was deleted, by deletion, with the list fields of the first cards of each */
    if(q.action==='bin'){
      const r=await rpc(token,'vault_bin',base);if(!r.rows.length)return {rows:[]};
      const T=await tools(r.wrapped);
      return {rows:await Promise.all(r.rows.map(async g=>({...g,cards:(await Promise.all(g.cards.map(c=>T.open(c.body,place(c.id),'body').catch(()=>null)))).filter(Boolean)})))}}

    if(q.action==='restore'){
      if(!UUID.test(q.batch))throw new Refuse('bad request');
      const s=await rpc(token,'vault_restore_see',{...base,batch_:q.batch});if(!s.wrapped)throw new Refuse('changed meanwhile');
      const T=await tools(s.wrapped),now=R.isCurrent(s.wrapped)?s.wrapped:await rpc(token,'vault_key',{...base,fresh:await R.wrapKey(newKey(),org),mark:R.mark()}),again=[];
      for(const x of s.rows){const twins=[];
        for(const t of x.twins)try{twins.push({data:await T.open(t.body,place(t.id),'body'),hidden:await T.open(t.secret,place(t.id),'secret')})}catch(e){}
        const data=await T.open(x.body,place(x.id),'body'),was=await T.open(x.secret,place(x.id),'secret'),h=waits(was,twins,day0(),false);
        if(h!==was)again.push({id:x.id,body:await T.seal({...data,last:{...data.last,chg:'1'}},place(x.id),'body'),secret:await T.seal(h,place(x.id),'secret')})}
      return {...await rpc(token,'vault_restore',{...base,batch_:q.batch,wrapped_seen:now,seen:s.seen,rows_in:again}),waits:again.length}}
    throw new Refuse('bad request')}

  return async function handle(req){
    const origin=req.headers.get('origin')||'',ok=env.origins.includes(origin);
    const head={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',Vary:'Origin',...(ok?{'Access-Control-Allow-Origin':origin}:{})};
    const answer=(status,o)=>new Response(JSON.stringify(o),{status,headers:head});
    if(req.method==='OPTIONS')return new Response(null,{status:ok?204:403,headers:{...head,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type, x-region','Access-Control-Max-Age':'600'}});
    if(req.method!=='POST'||!ok)return answer(403,{error:'not allowed'});
    const token=req.headers.get('authorization')||'';if(!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(token))return answer(401,{error:'not allowed'});
    try{
      if(!env.master||!env.gate)throw new Refuse('vault closed',403);
      const text=await req.text();if(text.length>1500000)throw new Refuse('too long',413);
      let q;try{q=JSON.parse(text)}catch(e){throw new Refuse('bad request')}
      return answer(200,await run(token,q||{}))}
    catch(e){if(e instanceof Refuse)return answer(e.status,{error:e.message});
      console.error('org-vault failed: '+(e&&e.name||'error'));   // the kind only
      return answer(500,{error:'failed'})}}}
