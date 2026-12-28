/* absence.js: who is away today, who is free to stand in by the timetable, and a monthly count of hours for payroll (M-199).
   Reads the timetable that timetable.js keeps in this browser and never changes it.
   Personal data: kept in this browser only (LocalFiles note 'absence'), never sent to the server. Staff are kept by their id
   in the timetable, without a name. Of the reason only its kind is kept: no free text, no medical detail and no document.
   Hours are only counted. What each hour is worth depends on the agreement, so no pay rule is written here. */
(function(){
"use strict";
const NOTE='absence',TT='timetable',APP='mosdit-absence',MIN=10,MAXDAYS=400;
const TYPES=[['sick','מחלה'],['family','מחלת בן משפחה'],['reserve','מילואים'],['duty','השתלמות או תפקיד מטעם המוסד'],['leave','חופשה או יום בחירה'],['parent','חופשת לידה או הורות'],['mourn','אבל'],['other','אחר']],TYN=Object.fromEntries(TYPES);
/* What a staff member does by the timetable at an hour, in the order in which they are offered. on = offered unless changed */
const STATES=[['win','חלון בין שיעורים',true],['stay','שהייה',true],['edge','נמצא באותו יום, לפני השעות שלו או אחריהן',true],['ind','שעה פרטנית',false],['role','שעת תפקיד',false],['off','לא עובד באותו יום',false]];
const STN=Object.fromEntries(STATES),KINDS={front:'פרונטלי',ind:'פרטני',stay:'שהייה',role:'תפקיד'};
const DAY=864e5,NONE='-';
const uid=()=>Math.random().toString(36).slice(2,9);
const iso=u=>new Date(u).toISOString().slice(0,10),show=d=>d?d.split('-').reverse().join('/'):'';
const today=()=>{const d=new Date();return iso(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()))};
/* a real date as a number, or null */
const parse=s=>{const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(s||'');if(!m)return null;const u=Date.UTC(+m[1],m[2]-1,+m[3]);return iso(u)===s?u:null};
const endOf=mo=>iso(Date.UTC(+mo.slice(0,4),+mo.slice(5),0));
const span=(from,to)=>{const a=parse(from),b=parse(to),out=[];if(a==null||b==null)return out;for(let u=a;u<=b&&out.length<=MAXDAYS;u+=DAY)out.push(iso(u));return out};
const fresh=()=>({v:1,rows:[],covers:{},ext:[],off:[],offer:STATES.filter(s=>s[2]).map(s=>s[0]),ind:false,admin:false,nos:{}});
/* The number of a staff member in the payroll software. An id number is refused: this file does not need it */
const empNo=n=>/^\d{1,10}$/.test(n)&&!(/^\d{9}$/.test(n)&&MosditValidate.check('id',n).ok);
/* Accept only what this screen wrote, field by field. Returns null when it is something else. */
function clean(o){
  const id=x=>/^[a-z0-9]{1,12}$/.test(x),tx=x=>String(x??'').slice(0,80),L=x=>Array.isArray(x)?x.filter(y=>y&&typeof y==='object'):[],hr=x=>Number.isInteger(x)&&x>=1&&x<=14;
  if(!o||typeof o!=='object'||o.v!==1||!Array.isArray(o.rows))return null;const d=fresh(),seen=new Set();
  for(const r of L(o.rows)){const a=parse(r.from),b=parse(r.to);if(!id(r.id)||seen.has(r.id)||!id(r.who)||a==null||b==null||b<a||b-a>MAXDAYS*DAY)continue;seen.add(r.id);
    d.rows.push({id:r.id,who:r.who,from:r.from,to:r.to,type:Object.hasOwn(TYN,r.type)?r.type:'other',...(hr(r.h1)&&hr(r.h2)&&r.h1<=r.h2?{h1:r.h1,h2:r.h2}:{})})}
  d.ext=L(o.ext).filter(x=>id(x.id)&&tx(x.name).trim()).map(x=>({id:x.id,name:tx(x.name)}));
  d.off=L(o.off).filter(x=>parse(x.from)!=null&&parse(x.to)!=null&&x.from<=x.to).map(x=>({name:tx(x.name),from:x.from,to:x.to}));
  if(Array.isArray(o.offer))d.offer=STATES.map(s=>s[0]).filter(s=>o.offer.includes(s));
  d.ind=o.ind===true;d.admin=o.admin===true;
  for(const [k,c] of Object.entries(o.covers||{})){const [a,date,h]=k.split('|');
    if(c&&seen.has(a)&&parse(date)!=null&&hr(+h)&&k===[a,date,+h].join('|')&&(c.by===NONE||id(c.by)||/^x:[a-z0-9]{1,12}$/.test(c.by)))d.covers[k]={by:c.by,st:Object.hasOwn(STN,c.st)?c.st:''}}
  for(const [k,n] of Object.entries(o.nos||{}))if(id(k)&&empNo(n))d.nos[k]=String(n);
  return d}

/* ---------- calculations (no screen). T: the timetable, A: the absences ---------- */
function book(T,A){
  const cache=new Map(),V=((T&&T.versions)||[]).filter(v=>!v.draft&&v.staff.length);
  const open=v=>{if(!cache.has(v)){const by=new Map(),days=new Map(),teach=new Set(),own=new Map();MosditTimetable.slotsOf(v).forEach(x=>{by.set(x.s+'|'+x.d+'|'+x.h,x);const k=x.s+'|'+x.d;days.set(k,(days.get(k)||[]).concat(x.h));own.set(x.s,(own.get(x.s)||[]).concat(x));if(x.t==='front'||x.t==='ind')teach.add(x.s)});cache.set(v,{v,by,days,teach,own,all:[...by.values()]})}return cache.get(v)};
  /* the timetable in force on a date, and why there are no lessons on it. Days off that are not in the calendar are typed by the user */
  function day(date){const u=parse(date),d=new Date(u).getUTCDay(),v=MosditTimetable.inForce(V,date),off=A.off.find(x=>x.from<=date&&date<=x.to),hol=MosditVacation.holiday(u);
    const rest=d===6?'שבת':hol||(off?off.name||'יום בלי לימודים':''),why=rest||(!v?'אין מערכת שעות בתוקף בתאריך הזה':!v.hours[d]?'אין שעות לימוד ביום הזה':'');
    return {date,d,why,rest,...(v?open(v):{v:null,by:new Map(),days:new Map(),teach:new Set(),own:new Map(),all:[]})}}
  /* the absences of each person, once for each book: a year has thousands of them, and every hour asks about all the staff */
  let own=null;const of=who=>{if(!own){own=new Map();A.rows.forEach(r=>{const l=own.get(r.who);l?l.push(r):own.set(r.who,[r])})}return own.get(who)||[]};
  const out=(who,date,h)=>of(who).find(r=>r.from<=date&&date<=r.to&&(!r.h1||h>=r.h1&&h<=r.h2));
  /* what a person does at an hour: 'front' is teaching */
  function status(x,who,h){const s=x.by.get([who,x.d,h].join('|'));if(s)return s.t;const l=x.days.get(who+'|'+x.d);return !l?'off':h>Math.min(...l)&&h<Math.max(...l)?'win':'edge'}
  /* The hours lost to one absence on one day. need: somebody has to be with the pupils.
     state: open, done, gone (the substitute is away too), busy (by the timetable the substitute now teaches at that hour) */
  function hoursOf(r,x){if(x.why)return [];
    return (x.own.get(r.who)||[]).filter(s=>s.d===x.d&&(!r.h1||s.h>=r.h1&&s.h<=r.h2)).map(s=>{const key=[r.id,x.date,s.h].join('|'),c=A.covers[key],need=s.t==='front'||s.t==='ind'&&A.ind;
      const state=!c?'open':c.by===NONE||c.by.startsWith('x:')?'done':out(c.by,x.date,s.h)?'gone':status(x,c.by,s.h)==='front'?'busy':'done';
      return {r,key,h:s.h,s,need:need||!!c,cover:c||null,state,with:s.t==='front'?x.all.filter(y=>y.t==='front'&&y.c===s.c&&y.d===s.d&&y.h===s.h&&y.s!==r.who&&!out(y.s,x.date,y.h)).map(y=>y.s):[]}})}
  const away=date=>A.rows.filter(r=>r.from<=date&&date<=r.to);
  const lessons=date=>{const x=day(date);return away(date).flatMap(r=>hoursOf(r,x)).sort((a,b)=>a.h-b.h)};
  /* who already stands in at an hour of a date */
  const taken=(date,h,but)=>new Set(away(date).map(r=>[r.id,date,h].join('|')).filter(k=>k!==but&&A.covers[k]).map(k=>A.covers[k].by));
  const count=mo=>{const n={};for(const [k,c] of Object.entries(A.covers))if(k.split('|')[1].startsWith(mo))n[c.by]=(n[c.by]||0)+1;return n};
  /* The staff who may stand in for one lost hour, best first: by what they do at that hour, then whoever knows the class,
     then whoever teaches the subject, then whoever stood in less this month */
  function free(l,x=day(l.key.split('|')[1]),n=count(x.date.slice(0,7))){if(!x.v)return [];const busy=taken(x.date,l.h,l.key);
    return x.v.staff.filter(p=>p.id!==l.r.who&&(A.admin||x.teach.has(p.id))&&!busy.has(p.id)&&!out(p.id,x.date,l.h)).map(p=>{const st=status(x,p.id,l.h),mine=(x.own.get(p.id)||[]).filter(y=>y.t==='front');
      return {id:p.id,name:p.name,st,cls:mine.some(y=>y.c===l.s.c),sub:!!l.s.b&&mine.some(y=>y.b===l.s.b),n:n[p.id]||0}}).filter(p=>A.offer.includes(p.st))
      .sort((a,b)=>A.offer.indexOf(a.st)-A.offer.indexOf(b.st)||b.cls-a.cls||b.sub-a.sub||a.n-b.n||(a.name<b.name?-1:1))}
  /* One substitute for every hour that is still open in an absence, wherever that substitute is free. Returns [filled, left] */
  function fill(r,by){let ok=0,left=0;for(const date of span(r.from,r.to)){const x=day(date);for(const l of hoursOf(r,x))if(l.need&&l.state!=='done'){
      const c=by.startsWith('x:')?!taken(date,l.h,l.key).has(by)&&{st:''}:free(l,x,{}).find(p=>p.id===by);if(c){A.covers[l.key]={by,st:c.st};ok++}else left++}}return [ok,left]}
  /* A month, or the part of it between two dates, for payroll: {staff: {id: {...}}, ext: {id: hours}, open} */
  function month(mo,first=mo+'-01',last=endOf(mo)){const S={},E={};let open=0;
    const of=id=>S[id]||(S[id]={full:0,part:0,front:0,ind:0,stay:0,role:0,noslots:0,types:{},free:0,onstay:0,onother:0});
    for(const r of A.rows)for(const date of span(r.from>first?r.from:first,r.to<last?r.to:last)){const x=day(date),o=of(r.who),L=hoursOf(r,x);
      for(const l of L)if(l.need&&l.state==='gone'||l.need&&l.state==='open')open++;else if(l.cover){const c=l.cover;if(c.by.startsWith('x:'))E[c.by.slice(2)]=(E[c.by.slice(2)]||0)+1;else if(c.by!==NONE){const p=of(c.by);p[c.st==='stay'?'onstay':c.st==='ind'||c.st==='role'?'onother':'free']++}}
      const ty=o.types[r.type]||(o.types[r.type]={days:0,hours:0});
      if(L.length){L.forEach(l=>o[l.s.t]++);ty.hours+=L.length;ty.days++;
        /* two part-day absences on one day are one day */
        const all=x.days.get(r.who+'|'+x.d).filter(h=>out(r.who,date,h)).length===x.days.get(r.who+'|'+x.d).length,firstOf=away(date).find(y=>y.who===r.who&&hoursOf(y,x).length);
        if(firstOf===r)o[all?'full':'part']++}
      /* a member of staff without lessons: the days of work by the clock, also when there are no lessons on that day, or else only the school days */
      else if(x.v&&!x.own.has(r.who)){const p=x.v.staff.find(y=>y.id===r.who),c=p&&MosditTimetable.clockOf(p);if(c&&(c.total?!x.rest&&c.days[x.d]:!x.why)){o.noslots++;ty.days++;if(c.total)o.clock=true}}}
    /* a stand-in for an hour that is no longer in the timetable, or that fell on a day off. An absence of a body that is not shown is not in A.rows */
    const lost=Object.keys(A.covers).filter(k=>{const [a,date,h]=k.split('|'),r=A.rows.find(y=>y.id===a);return r&&first<=date&&date<=last&&!hoursOf(r,day(date)).some(l=>l.h===+h)});
    return {staff:S,ext:E,open,lost}}
  return {day,out,status,hoursOf,away,lessons,free,fill,month}}
/* ---------- the monthly data for the payroll software (M-168): facts from the timetable and the absences, with no pay rule ---------- */
/* What the job of one person is by one version of the timetable */
function jobOf(v,p,num){const j=MosditTimetable.planOf(v,p,num),T=+p.table>=0?MosditStaff.tables()[+p.table]:null,r2=x=>Math.round(x*100)/100;
  return {reform:T?T.name:'ללא רפורמה',scope:j.scope==null?null:r2(j.scope*100),front:j.front,ind:j.ind,stay:j.stay,role:j.role,bh:r2(j.bh),
    roles:(p.roles||[]).map(x=>`${x.name} ${x.id==='school'?MosditStaff.schoolPay(x.units)+' ₪':r2(num(x.pct))+'%'}${num(x.hours)?`, ${r2(num(x.hours))} ש״ש`:''}`).join('; '),rp:r2(j.rp),bp:r2(j.bp),ils:j.ils,warn:j.warn}}
const JOB={reform:'רפורמה',scope:'היקף משרה',front:'שעות פרונטליות',ind:'שעות פרטניות',stay:'שעות שהייה',role:'שעות תפקיד',bh:'שעות גמול בגרות',roles:'תפקידים',rp:'אחוז גמולי תפקיד',bp:'אחוז גמול בגרות',ils:'גמול תפקיד בית ספרי, ₪ לחודש'};
const jobDiff=(a,b)=>Object.keys(JOB).filter(k=>a[k]!==b[k]).map(k=>{const s=x=>x[k]===null||x[k]===''?'ריק':x[k]+(['scope','rp','bp'].includes(k)?'%':k==='ils'?' ₪':'');return `${JOB[k]}: ${s(b)} במקום ${s(a)}`});
/* One row for each person and each part of the month in which the job did not change, so that nothing is counted twice:
   {rows:[{id,name,from,to,job,month,was}], ext, gaps:[[from,to]], open, lost, prev: is there a previous month to compare with} */
function payroll(T,A,mo,num){
  const K=book(T,A),last=endOf(mo),V=T.versions.filter(v=>!v.draft&&v.staff.length),at=d=>MosditTimetable.inForce(V,d),parts=[],gaps=[];
  for(const d of span(mo+'-01',last)){const v=at(d),p=parts[parts.length-1];if(p&&p.v===v)p.to=d;else parts.push({v,from:d,to:d})}
  parts.filter(p=>!p.v).forEach(p=>gaps.push([p.from,p.to]));
  const before=at(iso(parse(mo+'-01')-DAY)),rows=[],names={};V.forEach(v=>v.staff.forEach(p=>{names[p.id]=p.name}));
  const cur=new Map();let had=before?new Map(before.staff.map(p=>[p.id,jobOf(before,p,num)])):null;
  for(const {v,from,to} of parts){const now=new Map(v?v.staff.map(p=>[p.id,jobOf(v,p,num)]):[]);
    for(const [id,job] of now){const o=cur.get(id),was=had&&had.get(id),diff=!had?'':!was?'חדש במערכת השעות':jobDiff(was,job).join('; ');
      if(o&&o.to===iso(parse(from)-DAY)&&!diff)o.to=to;else{const r={id,name:names[id],from,to,job,was:diff};cur.set(id,r);rows.push(r)}}
    if(had&&v)for(const id of had.keys())if(!now.has(id))rows.push({id,name:names[id],from,to:from,job:null,was:'כבר לא במערכת השעות'});
    if(v)had=now}
  /* the absences of each person, by the same parts */
  const M=new Map();rows.forEach(r=>{const k=r.from+r.to;if(r.job&&!M.has(k))M.set(k,K.month(mo,r.from,r.to).staff);r.month=r.job&&M.get(k)[r.id]||null});
  const all=K.month(mo);
  return {rows:rows.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:a.id<b.id?-1:a.id>b.id?1:a.from<b.from?-1:1),ext:all.ext,gaps,open:all.open,lost:all.lost.length,prev:!!before}}
/* an absence of the same person that shares a day and an hour with this one */
const overlap=(A,r)=>A.rows.find(x=>x.id!==r.id&&x.who===r.who&&x.from<=r.to&&r.from<=x.to&&(!x.h1||!r.h1||x.h1<=r.h2&&r.h1<=x.h2));
/* after an absence was made shorter: stand-ins outside it go */
function trim(A){const by=new Map(A.rows.map(r=>[r.id,r]));for(const k of Object.keys(A.covers)){const [a,d,h]=k.split('|'),r=by.get(a);if(!r||d<r.from||d>r.to||r.h1&&(+h<r.h1||+h>r.h2))delete A.covers[k]}}

/* The file: fixed columns, the same every month, so that they are matched once in the payroll software */
function payTable(X,nos,ext,mo){const m=mo.slice(5)+'/'+mo.slice(0,4),z=(r,k)=>r?r[k]:0,TY=TYPES.map(t=>t[0]),J=Object.keys(JOB).filter(k=>k!=='ils');
  const head=['חודש','מספר עובד','עובד','מתאריך','עד תאריך',...J.map(k=>k==='scope'?JOB[k]+', באחוזים':JOB[k]),'ימי היעדרות מלאים','ימי היעדרות חלקיים','סה״כ שעות היעדרות',...TY.flatMap(t=>[TYN[t]+': ימים, גם חלקיים',TYN[t]+': שעות']),'מילוי מקום בשעה פנויה','מילוי מקום בשעת שהייה','מילוי מקום בשעה פרטנית או תפקיד','סה״כ שעות מילוי מקום','מה השתנה',JOB.ils]; // the newest column is last, so the ones that were matched before stay in place
  const row=r=>{const a=r.month,t=k=>a&&a.types[k]||{days:0,hours:0};return [m,nos[r.id]||'',r.name,show(r.from),r.job?show(r.to):'',...J.map(k=>r.job?r.job[k]??'':''),z(a,'full')+z(a,'noslots'),z(a,'part'),z(a,'front')+z(a,'ind')+z(a,'stay')+z(a,'role'),...TY.flatMap(k=>[t(k).days,t(k).hours]),z(a,'free'),z(a,'onstay'),z(a,'onother'),z(a,'free')+z(a,'onstay')+z(a,'onother'),r.was,r.job?r.job.ils:'']};
  return [head,...X.rows.map(row),...Object.keys(X.ext).map(i=>[m,'',ext(i)+' (מבחוץ)',show(mo+'-01'),show(endOf(mo)),...J.map(()=>''),0,0,0,...TY.flatMap(()=>[0,0]),'','','',X.ext[i],'',''])]}

/* ---------- screen ---------- */
function absence(m,t,H){
  const L=window.LocalFiles,at=()=>m.querySelector('#ab1');
  m.innerHTML=H.topicHead(t)+'<div id="ab1"></div>';
  (async()=>{let user=null,T=null,D=null,q=Promise.resolve();try{if(!L||!L.available())throw 0;user=await window.Backend.uid();const d=await L.getNote(user,TT),a=await L.getNote(user,NOTE);T=d&&MosditTimetable.clean(d);D=a&&clean(a)}catch(e){if(at()&&user&&(L.unread(user,TT)||L.unread(user,NOTE))){at().innerHTML=`<div class="empty" role="alert">${L.off()}</div>`;return}user=null}
    if(!m.isConnected||!at())return;
    if(!T||!T.versions.some(v=>!v.draft&&v.staff.length)){at().innerHTML='<div class="empty">המסך הזה עובד לפי מערכת השעות, ובדפדפן הזה עוד אין מערכת עם עובדים. <a href="#timetable">למערכת השעות</a></div>';return}
    /* one body at a time: each has a timetable of its own */
    const mine=T.versions.filter(MosditScope.mine),real=mine.filter(v=>v.staff.length);
    if(!real.length||MosditScope.bodies(real).length>1){at().innerHTML=real.length?MosditScope.ask(real):'<div class="empty">לגוף שנבחר בראש המסך אין עדיין מערכת שעות עם עובדים. <a href="#timetable">למערכת השעות</a></div>';return}
    const ids=l=>new Set(l.flatMap(v=>v.staff.map(p=>p.id))),here=ids(mine);
    board(at(),{T:{...T,versions:mine},D:D||fresh(),hidden:new Set([...ids(T.versions)].filter(i=>!here.has(i))),
      store(x){if(!user)return;const o=JSON.parse(JSON.stringify(x));q=q.then(()=>L.setNote(user,NOTE,o)).catch(()=>H.toast('השמירה בדפדפן נכשלה. כדאי להוריד גיבוי.'))},
      clear(){q=q.then(()=>user&&L.delNote(user,NOTE)).catch(()=>H.toast('המחיקה נכשלה. נסו שוב'))}},H)})();
}
/* The screen itself, in m. Also for what an institution shares (org-work.js). X: T the timetable, D the absences, hidden: staff of
   bodies that are not shown, store(D) after a change, org: shared, so without a backup file and without clear() */
function board(m,X,H){
  const {esc,toast}=H,{T,hidden}=X,$=s=>m.querySelector(s),{DAYS,slotText}=MosditTimetable;
  const TABS=[['day','מי חסר'],['month','סיכום חודשי'],['pay','קובץ לשכר'],['set',X.org?'הגדרות':'הגדרות וגיבוי']];
  let D=X.D,tab='day',date=today(),mo=today().slice(0,7),edit=null;
  const opt=(l,v)=>l.map(([k,n])=>`<option value="${esc(k)}" ${k===v?'selected':''}>${esc(n)}</option>`).join('');
  const save=()=>X.store(D);
  /* names come from the timetable: from the newest version that has the person */
  const shown=()=>({...D,rows:D.rows.filter(r=>!hidden.has(r.who))});
  const names=()=>{const n={};T.versions.forEach(v=>v.staff.forEach(p=>{n[p.id]=p.name}));return n};
  const NM=names(),name=id=>NM[id]||'עובד שהוסר מהמערכת',ext=id=>(D.ext.find(x=>x.id===id)||{}).name||'ממלא מקום שהוסר';
  const who=by=>by===NONE?'בלי מחליף':by.startsWith('x:')?ext(by.slice(2)):name(by);
  const B=()=>$('#ab0'),n2=n=>H.nf.format(n),hrs=r=>r.h1?r.h1===r.h2?`שעה ${r.h1}`:`שעות ${r.h1} עד ${r.h2}`:'יום מלא';
  const dayName=d=>{const i=new Date(parse(d)).getUTCDay();return i===6?'שבת':'יום '+DAYS[i]},cap=(n,one,many)=>n===1?one:n+' '+many,inHours=v=>n2(v)===n2(1)?'שעה אחת':n2(v)+' שעות';
  const copy=x=>window.MosditExport.copy(x,'ההודעה הועתקה');

  const P={
  day(){const K=book(T,shown()),x=K.day(date),A=K.away(date),L1=K.lessons(date),need=L1.filter(l=>l.need),left=need.filter(l=>l.state!=='done'),e=edit||{who:'',from:date,to:date,type:''},cur=x.v||T.versions.filter(v=>!v.draft).pop();
    const people=[...cur.staff].map(p=>[p.id,p.name]).sort((a,b)=>a[1]<b[1]?-1:1);if(e.who&&!people.some(p=>p[0]===e.who))people.push([e.who,name(e.who)]);
    const note={open:'',done:'',gone:'<small class="pill st-pending">המחליף חסר גם הוא</small>',busy:'<small class="pill st-pending">למחליף יש שיעור באותה שעה</small>'};
    const pickBy=l=>{const F=K.free(l,x),c=l.cover?l.cover.by:'',in0=c&&c!==NONE&&!c.startsWith('x:')&&!F.some(p=>p.id===c);
      const grp=STATES.map(([k,n])=>{const g=F.filter(p=>p.st===k);return g.length?`<optgroup label="${n}">${opt(g.map(p=>[p.id,[p.name,p.cls&&'מלמד את הכיתה',p.sub&&'אותו מקצוע',p.n&&cap(p.n,'החליף פעם אחת החודש','החלפות החודש')].filter(Boolean).join(' · ')]),c)}</optgroup>`:''}).join('');
      return `<select data-cv="${esc(l.key)}" aria-label="מחליף ל${esc(name(l.r.who))}, שעה ${l.h}"><option value="">${F.length||D.ext.length?'בחירת מחליף':'אין מי שפנוי'}</option>${in0?opt([[c,name(c)]],c):''}${grp}${D.ext.length?`<optgroup label="מבחוץ">${opt(D.ext.map(p=>['x:'+p.id,p.name]),c)}</optgroup>`:''}${opt([[NONE,'לא צריך מחליף: הכיתה אוחדה או שוחררה']],c)}</select>`};
    const subs=[...new Set(need.filter(l=>l.cover&&l.cover.by!==NONE&&l.state!=='gone').map(l=>l.cover.by))];
    B().innerHTML=`<div class="panel noprint"><div class="row abd"><button class="btn g" type="button" id="dp">היום הקודם</button><label class="f">תאריך<input type="date" id="dd" value="${date}"></label><button class="btn g" type="button" id="dn">היום הבא</button>${date===today()?'':'<button class="btn g" type="button" id="dt">היום</button>'}${A.length?'<button class="btn" type="button" id="an">רישום היעדרות</button>':''}</div>
      <p role="status"><b>${dayName(date)}, ${show(date)}.</b> ${x.why?`${esc(x.why)}. אין שעות למילוי.`:!A.length?'לא נרשמו היעדרויות.':`${cap(A.length,'חסר עובד אחד','עובדים חסרים')}. ${!need.length?'אין שעות שדורשות מחליף.':left.length?`${cap(left.length,'שעה אחת עוד בלי מחליף','שעות עוד בלי מחליף')}, מתוך ${need.length}.`:'לכל השעות יש פתרון.'}`}</p>
      ${A.length?`<ul class="vlist abl">${A.map(r=>`<li><b>${esc(name(r.who))}</b>, ${TYN[r.type]}, ${hrs(r)}${r.from===r.to?'':`, ${show(r.from)} עד ${show(r.to)}`}${!x.why&&!K.hoursOf(r,x).length?' <small class="note">אין לו שעות במערכת ביום הזה</small>':''} <button class="link" type="button" data-ed="${r.id}" aria-label="שינוי ההיעדרות של ${esc(name(r.who))}">שינוי</button> <button class="link" type="button" data-rx="${r.id}" data-ask="ההיעדרות של ${esc(name(r.who))} וכל המחליפים שנרשמו לה" aria-label="מחיקה: ההיעדרות של ${esc(name(r.who))}">מחיקה</button></li>`).join('')}</ul>`:''}</div>
     ${need.length?`<div class="sec ttprint"><h2>מילוי מקום, ${dayName(date)} ${show(date)}</h2><div class="scroll"><table class="stt abt"><thead><tr><th>שעה</th><th>כיתה ומקצוע</th><th>במקום</th><th>מחליף</th></tr></thead><tbody>${need.map(l=>`<tr class="${l.state==='done'?'':'ch'}"><td class="abh"><span class="onphone0">שעה </span>${l.h}</td><td>${esc(slotText(x.v,l.s))}${l.with.length?`<br><small class="note">יש עוד מורה בכיתה: ${l.with.map(i=>esc(name(i))).join(', ')}</small>`:''}</td><td>${esc(name(l.r.who))}</td><td><span class="noprint">${pickBy(l)} ${note[l.state]}</span><span class="onprint">${l.cover&&l.state!=='gone'?esc(who(l.cover.by)):'—'}</span></td></tr>`).join('')}</tbody></table></div>
       <div class="row noprint"><button class="btn g" type="button" id="pr">הדפסה</button>${subs.map(s=>`<button class="btn g" type="button" data-msg="${esc(s)}">הודעה ל${esc(who(s))}</button>`).join('')}</div>
       <p class="note noprint">ההצעות לפי מערכת השעות: מי שבחלון או בשהייה, ואז מי שמכיר את הכיתה, מלמד את המקצוע או החליף פחות החודש. „הודעה” מעתיקה נוסח מוכן, והמערכת לא שולחת אותו. סיבת ההיעדרות לא מופיעה בהדפסה ובהודעה.</p></div>`:''}
     ${A.filter(r=>r.from!==r.to).map(r=>`<div class="sec panel noprint"><h2>מחליף קבוע ל${esc(name(r.who))}</h2><p class="note">ממלא את כל השעות שעוד פתוחות מ-${show(r.from)} עד ${show(r.to)}, בכל שעה שבה המחליף פנוי.</p><div class="row abd"><label class="f">מחליף<select data-fs="${r.id}"><option value="">בחירה</option>${D.ext.length?`<optgroup label="מבחוץ">${opt(D.ext.map(p=>['x:'+p.id,p.name]),'')}</optgroup>`:''}<optgroup label="עובדי המוסד">${opt(people.filter(p=>p[0]!==r.who),'')}</optgroup></select></label><button class="btn g" type="button" data-fg="${r.id}">מילוי השעות</button></div></div>`).join('')}
     <form class="sec panel noprint" id="af0"><h2>${edit?'שינוי היעדרות':'רישום היעדרות'}</h2><div class="fl"><label class="f">עובד<select id="aw"><option value="">בחירה</option>${opt(people,e.who)}</select></label><label class="f">סוג<select id="at"><option value="">בחירה</option>${opt(TYPES,e.type)}</select></label><label class="f">מתאריך<input type="date" id="a1" value="${e.from}"></label><label class="f">עד תאריך<input type="date" id="a2" value="${e.to}"></label><label class="f">משעה, אם חלק מהיום<input type="number" id="h1" min="1" max="14" value="${e.h1||''}"></label><label class="f">עד שעה<input type="number" id="h2" min="1" max="14" value="${e.h2||''}"></label></div>
      <p class="warnline" id="am" role="alert"></p><div class="row"><button class="btn" type="submit">${edit?'שמירת השינוי':'רישום'}</button>${edit?'<button class="btn g" type="button" id="ax">ביטול</button>':''}</div><p class="note">רושמים סוג בלבד. פרטים רפואיים ואישורי מחלה לא נכנסים לכאן.</p></form>`;
    const go=d=>{if(parse(d)==null)return;date=d;edit=null;draw()},move=n=>go(iso(parse(date)+n*DAY));
    if($('#an'))$('#an').onclick=()=>{$('#af0').scrollIntoView({block:'start'});$('#aw').focus({preventScroll:true})};$('#dp').onclick=()=>move(-1);$('#dn').onclick=()=>move(1);$('#dd').onchange=ev=>go(ev.target.value);if($('#dt'))$('#dt').onclick=()=>go(today());
    B().querySelectorAll('[data-cv]').forEach(s=>s.onchange=()=>{const k=s.dataset.cv,v=s.value,l=need.find(y=>y.key===k);if(!v)delete D.covers[k];else D.covers[k]={by:v,st:v===NONE||v.startsWith('x:')?'':(K.free(l,x).find(p=>p.id===v)||l.cover||{}).st||''};save();draw();const again=[...B().querySelectorAll('[data-cv]')].find(y=>y.dataset.cv===k);if(again)again.focus({preventScroll:true})});
    B().querySelectorAll('[data-ed]').forEach(b=>b.onclick=()=>{edit=D.rows.find(r=>r.id===b.dataset.ed);draw();$('#af0').scrollIntoView({block:'nearest'});$('#aw').focus({preventScroll:true})});
    B().querySelectorAll('[data-rx]').forEach(b=>b.onclick=()=>{D.rows=D.rows.filter(r=>r.id!==b.dataset.rx);trim(D);edit=null;save();draw();toast('נמחק')});
    B().querySelectorAll('[data-fg]').forEach(b=>b.onclick=()=>{const v=[...B().querySelectorAll('[data-fs]')].find(s=>s.dataset.fs===b.dataset.fg).value;if(!v)return toast('בחרו מחליף');
      const [ok,no]=K.fill(D.rows.find(r=>r.id===b.dataset.fg),v);save();draw();toast(!ok&&!no?'אין שעות פתוחות בהיעדרות הזו':`${cap(ok,'מולאה שעה אחת','שעות מולאו')}${no?`. ${cap(no,'שעה אחת נשארה פתוחה','שעות נשארו פתוחות')}, כי המחליף לא פנוי בהן`:''}`)});
    B().querySelectorAll('[data-msg]').forEach(b=>b.onclick=()=>{const s=b.dataset.msg;copy([`שלום ${who(s)},`,`מילוי מקום ב${dayName(date)}, ${show(date)}:`,...need.filter(l=>l.cover&&l.cover.by===s&&l.state!=='gone').map(l=>`שעה ${l.h}: ${slotText(x.v,l.s)}, במקום ${name(l.r.who)}`)].join('\n'))});
    if($('#pr'))$('#pr').onclick=()=>window.MosditExport.print('מילוי מקום ליום',need.length);
    if($('#ax'))$('#ax').onclick=()=>{edit=null;draw()};
    $('#a1').onchange=ev=>{if($('#a2').value<ev.target.value)$('#a2').value=ev.target.value};
    $('#af0').onsubmit=ev=>{ev.preventDefault();const say=(s,f)=>{$('#am').textContent=s;$(f).focus()},r={id:edit?edit.id:uid(),who:$('#aw').value,from:$('#a1').value,to:$('#a2').value,type:$('#at').value},h1=$('#h1').value,h2=$('#h2').value||h1;
      if(!r.who||!r.type)return say('חסרים עובד או סוג.',r.who?'#at':'#aw');if(parse(r.from)==null||parse(r.to)==null)return say('חסר תאריך.',parse(r.from)==null?'#a1':'#a2');if(r.to<r.from)return say('תאריך הסיום מוקדם מתאריך ההתחלה.','#a2');
      if(parse(r.to)-parse(r.from)>MAXDAYS*DAY)return say(`אפשר לרשום עד ${MAXDAYS} ימים ברצף.`,'#a2');
      if(h1||h2){const a=+(h1||1),b=+h2;if(!(Number.isInteger(a)&&Number.isInteger(b)&&a>=1&&b<=14&&a<=b))return say('השעות לא תקינות.','#h1');r.h1=a;r.h2=b}
      const o=overlap(D,r);if(o)return say(`כבר רשומה לעובד הזה היעדרות מ-${show(o.from)} עד ${show(o.to)}, ${hrs(o)}.`,'#a1');
      if(edit&&edit.who!==r.who)for(const k in D.covers)if(k.startsWith(r.id+'|'))delete D.covers[k];
      D.rows=D.rows.filter(y=>y.id!==r.id).concat(r).sort((a,b)=>a.from<b.from?-1:1);trim(D);edit=null;if(date<r.from||date>r.to)date=r.from;save();draw();toast('נשמר')}},

  month(){const K=book(T,shown()),R=K.month(mo),ids=Object.keys(R.staff).sort((a,b)=>name(a)<name(b)?-1:1).filter(i=>{const r=R.staff[i];return r.full+r.part+r.noslots+r.free+r.onstay+r.onother});
    const first=mo+'-01',last=iso(Date.UTC(+mo.slice(0,4),+mo.slice(5),0)),rows=shown().rows.filter(r=>r.from<=last&&r.to>=first),lost=r=>r.front+r.ind+r.stay+r.role,did=r=>r.free+r.onstay+r.onother,ty=r=>Object.entries(r.types).filter(x=>x[1].days).map(([k,x])=>`${TYN[k]}: ${cap(x.days,'יום אחד','ימים')}${x.hours?', '+cap(x.hours,'שעה אחת','שעות'):''}`);
    const C=[['full','ימים מלאים'],['part','ימים חלקיים'],['front','פרונטלי'],['ind','פרטני'],['stay','שהייה'],['role','תפקיד']],S=[['free','בשעה פנויה'],['onstay','בשעת שהייה'],['onother','בשעה פרטנית או תפקיד']],v=(r,k)=>k==='full'?r.full+r.noslots:r[k],sum=f=>ids.reduce((s,i)=>s+f(R.staff[i]),0),ex=Object.keys(R.ext);
    B().innerHTML=`<div class="panel"><div class="row abd"><label class="f">חודש<input type="month" id="mm" placeholder="למשל 09/2026" value="${mo}"></label></div><p role="status">${ids.length||ex.length?`נעדרו ${inHours(sum(lost))}. מילאו מקום ${inHours(sum(did)+ex.reduce((s,i)=>s+R.ext[i],0))}.`:'אין היעדרויות בחודש הזה.'}</p>
      ${R.open?`<p class="warnline">${cap(R.open,'שעה אחת עוד בלי מחליף','שעות עוד בלי מחליף')}.</p>`:''}${R.lost.length?`<p class="warnline">${cap(R.lost.length,'מילוי מקום אחד לא נספר','מילויי מקום לא נספרו')}, כי השעה כבר לא במערכת השעות או שהיום סומן בלי לימודים: ${[...new Set(R.lost.map(k=>show(k.split('|')[1])))].join(', ')}.</p>`:''}</div>
     ${ids.length||ex.length?`<div class="sec"><h2>סיכום לכל עובד</h2><div class="scroll"><table class="stt abm tight"><thead><tr><th rowspan="2">עובד</th><th colspan="7">היעדרות</th><th colspan="4">מילוי מקום, בשעות</th></tr><tr>${C.map(c=>`<th class="n">${c[1]}</th>`).join('')}<th>לפי סוג</th><th class="n">סה״כ</th>${S.map(c=>`<th class="n">${c[1]}</th>`).join('')}</tr></thead><tbody>
       ${ids.map(i=>{const r=R.staff[i];return `<tr><td>${esc(name(i))}${r.noslots?'<br><small class="note">'+(r.clock?'עובד לפי שעון. נספרו ימי העבודה שלו':'בלי שעות במערכת. נספרו ימי לימוד')+'</small>':''}</td>${C.map(c=>`<td class="n">${v(r,c[0])||'—'}</td>`).join('')}<td>${ty(r).join('<br>')||'—'}</td><td class="n"><b>${did(r)||'—'}</b></td>${S.map(c=>`<td class="n">${r[c[0]]||'—'}</td>`).join('')}</tr>`}).join('')}
       ${ex.map(i=>`<tr><td>${esc(ext(i))}<br><small class="note">מבחוץ</small></td>${'<td class="n">—</td>'.repeat(6)}<td>—</td><td class="n"><b>${R.ext[i]}</b></td>${'<td class="n">—</td>'.repeat(3)}</tr>`).join('')}</tbody></table></div>
      <div class="row"><button class="btn" type="button" id="x1">הורדת הסיכום לאקסל</button><button class="btn g" type="button" id="x2">הורדת רשימת ההיעדרויות</button></div></div>
      <div class="sec"><h2>היעדרויות בחודש</h2><ul class="vlist">${rows.map(r=>`<li><button class="link" type="button" data-go="${r.from>first?r.from:first}">${esc(name(r.who))}</button>, ${TYN[r.type]}, ${show(r.from)}${r.from===r.to?'':' עד '+show(r.to)}, ${hrs(r)}</li>`).join('')}</ul></div>`:''}
     <p class="note">השעות הן שעות לימוד, לפי מערכת השעות שבתוקף בכל יום. שבתות, חגים וימים בלי לימודים לא נספרים. זה סיכום בלבד: מה משלמים או מנכים לפי ההסכם קובע חשב השכר.</p>`;
    $('#mm').onchange=e=>{if(/^\d{4}-\d\d$/.test(e.target.value)){mo=e.target.value;draw();$('#mm').focus()}};
    B().querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{date=b.dataset.go;tab='day';draw()});
    if($('#x1'))$('#x1').onclick=()=>window.MosditExport.file({what:'סיכום היעדרויות ומילוי מקום',name:`היעדרויות ומילוי מקום ${mo}.xlsx`,table:[['עובד','ימי היעדרות מלאים','ימי היעדרות חלקיים','שעות פרונטליות','שעות פרטניות','שעות שהייה','שעות תפקיד','סה״כ שעות היעדרות','לפי סוג','מילוי מקום בשעה פנויה','מילוי מקום בשעת שהייה','מילוי מקום בשעה פרטנית או תפקיד','סה״כ שעות מילוי מקום'],
      ...ids.map(i=>{const r=R.staff[i];return [name(i),...C.map(c=>v(r,c[0])),lost(r),ty(r).join('; '),...S.map(c=>r[c[0]]),did(r)]}),...ex.map(i=>[ext(i)+' (מבחוץ)',0,0,0,0,0,0,0,'','','','',R.ext[i]])]});
    if($('#x2'))$('#x2').onclick=()=>window.MosditExport.file({what:'רשימת היעדרויות',name:`רשימת היעדרויות ${mo}.xlsx`,table:[['עובד','סוג','מתאריך','עד תאריך','משעה','עד שעה'],...rows.map(r=>[name(r.who),TYN[r.type],show(r.from),show(r.to),r.h1||'',r.h2||''])]})},

  pay(){const num=H.num,X=payroll(T,shown(),mo,num),ex=Object.keys(X.ext),lost=r=>r?r.front+r.ind+r.stay+r.role:0,did=r=>r?r.free+r.onstay+r.onother:0,full=r=>r?r.full+r.noslots:0,pc=x=>x==null?'':x;
    const who1=[...new Map(X.rows.map(r=>[r.id,r.name])).entries()],noNo=()=>who1.filter(([id])=>!D.nos[id]).length,noScope=who1.filter(([id])=>X.rows.some(r=>r.id===id&&r.job&&r.job.scope==null)).length,warn=who1.filter(([id])=>X.rows.some(r=>r.id===id&&r.job&&r.job.warn.length)).length,twice=()=>{const n=who1.map(([id])=>D.nos[id]).filter(Boolean);return n.length!==new Set(n).size};
    const seen=new Set(),todo=()=>[X.open&&`${cap(X.open,'שעה אחת עוד בלי מחליף','שעות עוד בלי מחליף')}.`,X.lost&&`${cap(X.lost,'מילוי מקום אחד לא נספר','מילויי מקום לא נספרו')}, כי השעה כבר לא במערכת השעות. הפירוט בלשונית „סיכום חודשי”.`,
      ...X.gaps.map(g=>`אין מערכת שעות בתוקף מ-${show(g[0])} עד ${show(g[1])}, ולכן אין לימים האלה נתונים.`),noScope&&`${cap(noScope,'לעובד אחד','עובדים')} ${noScope===1?'חסרות':'שחסרות להם'} שעות למשרה מלאה, ולכן היקף המשרה ריק.`,warn&&`${cap(warn,'עובד אחד','עובדים')} עם הערה לבדיקה ב<a href="#timetable">תכנון המשרה</a>.`,noNo()&&`${cap(noNo(),'עובד אחד','עובדים')} בלי מספר עובד.`,twice()&&'אותו מספר עובד רשום לשני עובדים.'].filter(Boolean);
    B().innerHTML=`<div class="panel"><p>נתוני החודש לכל עובד, בקובץ אחד לחשב השכר: משרה, שעות, גמולים, היעדרויות ומילוי מקום. הגמולים באחוזים, חוץ מתפקיד בית ספרי, שהוא סכום קבוע בשקלים. בלי חישוב שכר.</p><div class="row abd"><label class="f">חודש<input type="month" id="mm" placeholder="למשל 09/2026" value="${mo}"></label>${X.rows.length?'<button class="btn" type="button" id="y1">הורדת הקובץ לשכר</button>':''}</div>${X.rows.length?'<div id="yt"></div>':'<p role="status">אין מערכת שעות בתוקף בחודש הזה.</p>'}</div>
     ${X.rows.length?`<div class="sec"><h2>הנתונים שבקובץ</h2><div class="scroll"><table class="stt abm tight"><thead><tr><th>עובד</th><th>מספר עובד</th><th>תקופה</th><th class="n">היקף משרה</th><th class="n">גמולים</th><th class="n">שעות היעדרות</th><th class="n">שעות מילוי מקום</th><th>מה השתנה</th></tr></thead><tbody>
      ${X.rows.map(r=>{const one=!seen.has(r.id);seen.add(r.id);return `<tr><td>${esc(r.name)}</td><td>${one?`<input data-no="${r.id}" inputmode="numeric" maxlength="10" dir="ltr" autocomplete="off" style="width:6.5em" value="${esc(D.nos[r.id]||'')}" aria-label="מספר עובד, ${esc(r.name)}">`:''}</td><td>${r.job?(r.from===mo+'-01'&&r.to===endOf(mo)?'כל החודש':`${show(r.from).slice(0,5)} עד ${show(r.to).slice(0,5)}`):`מ-${show(r.from).slice(0,5)}`}</td><td class="n">${r.job&&r.job.scope!=null?n2(r.job.scope)+'%':'—'}</td><td class="n">${r.job?n2(r.job.rp+r.job.bp)+'%'+(r.job.ils?`<br><small>ועוד ${H.ils0(r.job.ils)}</small>`:''):'—'}</td><td class="n">${lost(r.month)||'—'}</td><td class="n">${did(r.month)||'—'}</td><td style="white-space:normal;min-width:11em">${esc(r.was)||'—'}</td></tr>`}).join('')}
      ${ex.map(i=>`<tr><td>${esc(ext(i))}<br><small class="note">מבחוץ</small></td><td></td><td>כל החודש</td><td class="n">—</td><td class="n">—</td><td class="n">—</td><td class="n">${X.ext[i]}</td><td>—</td></tr>`).join('')}</tbody></table></div></div>`:''}
     <p class="note">${X.prev?'„מה השתנה” הוא לעומת סוף החודש הקודם, או לעומת התקופה הקודמת באותו חודש.':'אין מערכת שעות בתוקף בסוף החודש הקודם, ולכן אין השוואה אליו.'} עובד שהמשרה שלו השתנתה באמצע החודש מופיע בשורה לכל תקופה. מספר העובד הוא המספר בתוכנת השכר, ולא מספר זהות. ${X.org?'הוא נשמר בשרת עם ההיעדרויות של המוסד.':'הוא נשמר רק בדפדפן הזה.'} בקובץ יש שמות, ולכן שולחים אותו רק בדרך מאובטחת.</p>`;
    const list=()=>{if($('#yt')){const l=todo();$('#yt').innerHTML=l.length?`<p><b>לבדיקה לפני שמעבירים:</b></p><ul>${l.map(x=>`<li>${x}</li>`).join('')}</ul>`:'<p>לא נמצאו חוסרים.</p>'}};list();
    $('#mm').onchange=e=>{if(/^\d{4}-\d\d$/.test(e.target.value)){mo=e.target.value;draw();$('#mm').focus()}};
    B().querySelectorAll('[data-no]').forEach(i=>i.onchange=()=>{const v=i.value.trim(),k=i.dataset.no;if(v&&!empNo(v)){i.value=D.nos[k]||'';return toast(/^\d{9}$/.test(v)?'זה מספר זהות. כאן כותבים את מספר העובד בתוכנת השכר':'מספר עובד הוא עד 10 ספרות')}if(v)D.nos[k]=v;else delete D.nos[k];save();list()});
    if($('#y1'))$('#y1').onclick=()=>window.MosditExport.file({what:'נתוני שכר חודשיים',count:who1.length+ex.length,name:`נתונים לשכר ${mo}.csv`,table:payTable(X,D.nos,ext,mo)})},

  set(){const say=s=>{$('#sm').textContent=s};
    B().innerHTML=`<div class="panel"><h2>את מי להציע כמחליף</h2><div role="group" aria-label="את מי להציע כמחליף">${STATES.map(([k,n])=>`<label class="check"><input type="checkbox" data-of="${k}" ${D.offer.includes(k)?'checked':''}><span>${n}</span></label>`).join('')}<label class="check"><input type="checkbox" id="oa" ${D.admin?'checked':''}><span>גם עובדים בלי שעות הוראה במערכת</span></label></div>
      <p class="note">מי שמלמד באותה שעה, חסר או כבר מחליף לא מוצע. אם מותר להשתמש בשעת שהייה או בשעה פרטנית למילוי מקום תלוי בהסכם, ולכן זו בחירה שלך.</p><label class="check"><input type="checkbox" id="oi" ${D.ind?'checked':''}><span>לדרוש מחליף גם לשעות פרטניות של מי שחסר</span></label></div>
     <div class="sec panel"><h2>ממלאי מקום מבחוץ</h2><form class="row abd" id="xf"><label class="f">שם<input id="xn" maxlength="80" autocomplete="off"></label><button class="btn g" type="submit">הוספה</button></form><div class="chips sec">${D.ext.map(p=>`<span class="chip">${esc(p.name)} <button type="button" data-xx="${p.id}" data-ask="${esc(p.name)}" aria-label="הסרת ${esc(p.name)}">×</button></span>`).join('')||'<span class="note">עוד לא נוספו.</span>'}</div></div>
     <div class="sec panel"><h2>ימים בלי לימודים</h2><p class="note">שבתות וימי חג מזוהים לבד. חופשות, חול המועד וימים מיוחדים מוסיפים כאן, כדי שלא ייספרו כהיעדרות.</p><form id="vf0"><div class="fl"><label class="f">שם<input id="vn" maxlength="80"></label><label class="f">מתאריך<input id="v1" type="date"></label><label class="f">עד תאריך<input id="v2" type="date"></label></div><div class="row"><button class="btn g" type="submit">הוספה</button></div></form>
      ${D.off.length?`<ul class="vlist">${D.off.map((o,i)=>`<li>${esc(o.name||'בלי שם')}, ${show(o.from)}${o.from===o.to?'':' עד '+show(o.to)} <button class="link" type="button" data-vx="${i}" data-ask="${esc(o.name||show(o.from))}" aria-label="הסרה: ${esc(o.name||show(o.from))}">הסרה</button></li>`).join('')}</ul>`:''}</div>
     ${X.org?'':`<div class="sec panel"><h2>גיבוי</h2><p>ההיעדרויות נשמרות רק בדפדפן הזה. הגיבוי מוצפן בסיסמה. את מערכת השעות מגבים במסך שלה, ובמחשב אחר טוענים קודם אותה.${hidden.size?' הקובץ כולל את כל המוסדות, וטעינה מחליפה את של כולם.':''}</p><div class="fl"><label class="f">סיסמה לקובץ, לפחות ${MIN} תווים<input type="password" id="fp" autocomplete="new-password"></label></div><div class="row abd"><button class="btn g" type="button" id="fd">הורדת גיבוי</button><label class="f">טעינת גיבוי<input type="file" id="fu" accept=".mosdit"></label></div><p class="note" id="sm" role="status">טעינה מחליפה את כל מה שיש כאן עכשיו.</p></div>`}
     <div class="sec panel"><h2>מחיקת רשומות ישנות</h2><p class="note">כדאי למחוק מה שכבר לא צריך לשכר.</p><div class="row abd"><label class="f">היעדרויות שהסתיימו לפני<input type="date" id="od"></label><button class="btn g" type="button" id="ob" data-ask="כל ההיעדרויות שהסתיימו לפני התאריך שנבחר">מחיקה</button>${X.org?'':`<button class="btn g" type="button" id="oz" data-ask="${hidden.size?'כל ההיעדרויות של הגוף שמוצג כאן':'כל ההיעדרויות וההגדרות במסך הזה'}">מחיקת הכול</button>`}</div></div>`;
    B().querySelectorAll('[data-of]').forEach(c=>c.onchange=()=>{const on=new Set(D.offer);c.checked?on.add(c.dataset.of):on.delete(c.dataset.of);D.offer=STATES.map(s=>s[0]).filter(s=>on.has(s));save()});
    $('#oa').onchange=e=>{D.admin=e.target.checked;save()};$('#oi').onchange=e=>{D.ind=e.target.checked;save()};
    $('#xf').onsubmit=e=>{e.preventDefault();const n=$('#xn').value.trim();if(!n){toast('צריך שם');return $('#xn').focus()}D.ext.push({id:uid(),name:n});save();draw();$('#xn').focus()};
    B().querySelectorAll('[data-xx]').forEach(b=>b.onclick=()=>{const k='x:'+b.dataset.xx;if(Object.values(D.covers).some(c=>c.by===k))return toast('יש שעות שרשומות על השם הזה, ולכן הוא לא הוסר');D.ext=D.ext.filter(x=>x.id!==b.dataset.xx);save();draw()});
    $('#vf0').onsubmit=e=>{e.preventDefault();const a=$('#v1').value,b=$('#v2').value||a;if(parse(a)==null||parse(b)==null||b<a){toast('בדקו את התאריכים');return $(parse(a)==null?'#v1':'#v2').focus()}D.off.push({name:$('#vn').value.trim(),from:a,to:b});D.off.sort((x,y)=>x.from<y.from?-1:1);save();draw();$('#vn').focus()};
    B().querySelectorAll('[data-vx]').forEach(b=>b.onclick=()=>{D.off.splice(+b.dataset.vx,1);save();draw()});
    if(!X.org)$('#fd').onclick=async()=>{const p=$('#fp').value;if(p.length<MIN)return say(`בוחרים סיסמה של ${MIN} תווים לפחות.`);
      try{const x=await MosditPayments.seal(D,p,APP);say(await MosditExport.file({what:'היעדרויות, קובץ מוצפן',count:D.rows.length,name:'mosdit-absence-'+today()+'.mosdit',body:x})?'הקובץ ירד. בלי הסיסמה אי אפשר לשחזר אותו.':'הקובץ לא ירד.')}catch(e){say('ההצפנה נכשלה, ולכן הקובץ לא נשמר. נסו שוב.')}};
    if(!X.org)$('#fu').onchange=async e=>{const f=e.target.files[0];if(!f)return;if(!$('#fp').value){e.target.value='';return say('כותבים קודם את הסיסמה של הקובץ, ואז בוחרים אותו שוב.')}
      let d=null,big='';try{d=clean(await MosditPayments.unseal(await MosditReaders.textOf(f),$('#fp').value,APP))}catch(er){big=er.user}if(!m.isConnected||!$('#sm'))return;if(!d){e.target.value='';return say(big||'הקובץ לא נפתח: הסיסמה שגויה, או שזה לא קובץ של היעדרויות. דבר לא השתנה.')}
      if(D.rows.length&&JSON.stringify(d)!==JSON.stringify(D)&&!await MosditBookCheck.replace('להחליף את כל ההיעדרויות בגיבוי?',`מספר ההיעדרויות שרשומות כאן: ${D.rows.length}, ובגיבוי: ${d.rows.length}. כל מה שיש כאן יימחק, של כל המוסדות.`)){e.target.value='';if(m.isConnected&&$('#sm'))say('הטעינה בוטלה. דבר לא השתנה.');return}
      if(!m.isConnected)return;D=d;edit=null;save();draw();toast('הגיבוי נטען')};
    $('#ob').onclick=()=>{const d=$('#od').value;if(parse(d)==null)return toast('בחרו תאריך');const n=D.rows.length;D.rows=D.rows.filter(r=>r.to>=d||hidden.has(r.who));trim(D);edit=null;save();draw();toast(n===D.rows.length?'אין מה למחוק':cap(n-D.rows.length,'נמחקה היעדרות אחת','היעדרויות נמחקו'))};
    if(!X.org)$('#oz').onclick=()=>{edit=null;tab='day';if(hidden.size){D.rows=D.rows.filter(r=>hidden.has(r.who));for(const k in D.nos)if(!hidden.has(k))delete D.nos[k];trim(D);save();return draw()}D=fresh();X.clear();draw()}}
  };
  const draw=()=>{m.querySelectorAll('[data-ab]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.ab===tab));const o=B(),b=o.cloneNode(false);o.replaceWith(b);P[tab]()};
  m.innerHTML=`<div class="seg btabs noprint" role="group" aria-label="חלקי המסך">${TABS.map(([k,n])=>`<button type="button" data-ab="${k}">${n}</button>`).join('')}</div><div id="ab0"></div>`;
  m.querySelectorAll('[data-ab]').forEach(b=>b.onclick=()=>{tab=b.dataset.ab;edit=null;draw()});draw();
}
window.MosditCalcs.absence=absence;
/* hours of one month whose stand-in was not decided, in the timetables of the chosen body. Null without a timetable. Only a number leaves here */
async function undecided(uid,mo){const L=window.LocalFiles,t=await L.getNote(uid,TT),a=await L.getNote(uid,NOTE),T=t&&MosditTimetable.clean(t),D=a&&clean(a)||fresh();if(!T)return null;
  const by=new Map();T.versions.filter(v=>MosditScope.mine(v)&&!v.draft&&v.staff.length).forEach(v=>{const k=MosditScope.bodyOf(v);by.set(k,(by.get(k)||[]).concat(v))});
  if(!by.size)return null;
  return [...by.values()].reduce((n,versions)=>{const ids=new Set(versions.flatMap(v=>v.staff.map(p=>p.id)));return n+book({...T,versions},{...D,rows:D.rows.filter(r=>ids.has(r.who))}).month(mo).open},0)}
window.MosditAbsence={TYN,board,payroll,undecided,payTable,book,clean,overlap,trim,fresh};
})();
