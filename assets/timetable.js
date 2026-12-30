/* timetable.js: the institution's timetable: settings, staff with their roles, placing hours, four views, job planning,
   and messages about changes. Job composition uses the tables of reforms.js, and rules come from staffrules.js.
   Staff names are personal data: this screen keeps everything in this browser only (LocalFiles note), never on the server.
   board() is the timetable itself over any store. The shared, encrypted timetable of an institution uses it too (org-school.js). */
(function(){
"use strict";
const S=window.MosditStaff,NOTE='timetable',CARD=/^[a-z0-9-]{1,36}$/;
const DAYS=['ראשון','שני','שלישי','רביעי','חמישי','שישי'];
const TYPES=[['front','פרונטלי'],['ind','פרטני'],['stay','שהייה'],['role','תפקיד']],TN=Object.fromEntries(TYPES);
const TABS=[['setup','הגדרות'],['staff','עובדים וגמולים'],['load','קליטה מאקסל'],['place','שיבוץ'],['views','תצוגות'],['plan','תכנון משרה'],['gan','מערכת לגן ילדים'],['msg','הודעה על שינוי'],['file','גיבוי']];
const uid=()=>Math.random().toString(36).slice(2,9);
const opt=(L,v)=>L.map(([k,n])=>`<option value="${k}" ${String(k)===String(v)?'selected':''}>${n}</option>`).join('');
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const show=d=>d?d.split('-').reverse().join('/'):'';
const newVersion=()=>{const d=new Date(),y=d.getMonth()>=7?d.getFullYear():d.getFullYear()-1;return {id:uid(),from:y+'-09-01',to:(y+1)+'-06-30',hours:[8,8,8,8,8,0],classes:[],staff:[],slots:{},acts:[]}};
const newData=()=>{const v=newVersion();return {v:1,cur:v.id,versions:[v]}};

/* ---------- calculations on one version (no screen) ---------- */
/* Hours that are inside the current days and hours, of staff and classes that exist. */
function slotsOf(v){const st=new Set(v.staff.map(x=>x.id)),cl=new Set(v.classes.map(x=>x.id));
  return Object.entries(v.slots).map(([k,o])=>{const [s,d,h]=k.split('|');return {s,d:+d,h:+h,...o}}).filter(x=>st.has(x.s)&&x.h<=(v.hours[x.d]||0)&&(x.t!=='front'||cl.has(x.c))).sort((a,b)=>a.d-b.d||a.h-b.h)}
/* The weekly hours that were allotted to the institution (the standard hours), as typed: v.std is {h: how many, t: the kinds of
   hour that the user counts against them}. Nothing is calculated about the allotment itself. It belongs to a school year, so
   every version of the year holds the same (the setup tab writes to all of them), and a new year starts without it.
   {has, kinds, placed: hours of these kinds in this version, left: what was not placed yet, below zero when more were placed} */
const KINDS=Object.keys(TN),cleanStd=s=>{const h=Math.round((+(s||{}).h||0)*100)/100;return h>0&&h<1e6?{h:String(h),t:KINDS.filter(k=>Array.isArray(s.t)&&s.t.includes(k))}:null};
function allotted(v){const s=cleanStd(v.std);if(!s)return null;const placed=slotsOf(v).filter(x=>s.t.includes(x.t)).length;return {has:+s.h,kinds:s.t,placed,left:Math.round((+s.h-placed)*100)/100}}
const leftText=(a,f)=>!a.kinds.length?'לא נבחר איזה שעות להשוות.':a.left>0?`נותרו לשיבוץ: ${f(a.left)}`:a.left<0?`שובצו מעבר להקצאה: ${f(-a.left)}`:'שובצו בדיוק השעות שהוקצו.';
/* A class with more than one teacher in the same hour (may be on purpose, when a class is split into groups). */
function clashes(v){const by={};slotsOf(v).filter(x=>x.t==='front').forEach(x=>{const k=x.c+'|'+x.d+'|'+x.h;(by[k]=by[k]||[]).push(x)});return Object.values(by).filter(a=>a.length>1)}
/* the hours of each person. Going over all the hours again for every person froze the screen in a large institution */
function byStaff(v){const m=new Map();if(v)slotsOf(v).forEach(x=>{const l=m.get(x.s);l?l.push(x):m.set(x.s,[x])});return m}
const mins=x=>{const [h,m]=String(x||'').split(':').map(Number);return h*60+m},span=(a,b)=>Math.max(0,mins(b)-mins(a))/60||0,TIME=/^([01]\d|2[0-3]):[0-5]\d$/;
/* Staff who work by the clock and not by lessons (the office, maintenance): p.clock is six days of {a: from, b: until,
   r: minutes of a break that are not counted}. {days: hours in each day, total, bad: days whose end is not after their start} */
function clockOf(p){const C=p.clock||[],days=DAYS.map((_,d)=>{const x=C[d];return x&&x.a&&x.b?Math.max(0,span(x.a,x.b)-Math.max(0,+x.r||0)/60):0});
  return {days,total:days.reduce((s,x)=>s+x,0),bad:DAYS.map((_,d)=>d).filter(d=>C[d]&&(C[d].a||C[d].b)&&!days[d])}}
const cleanClock=(C,tx)=>DAYS.map((_,d)=>{const x=(Array.isArray(C)?C:[])[d]||{},t=y=>TIME.test(y)?y:'';return {a:t(x.a),b:t(x.b),r:/^\d{1,3}$/.test(x.r)?tx(x.r,3):''}});
const clockText=(p,d)=>{const x=(p&&p.clock||[])[d];return x&&clockOf(p).days[d]?`${x.a} עד ${x.b}${+x.r?`, הפסקה ${+x.r} דקות`:''}`:''};
/* one bagrut of the plan, as it was typed. An empty field stays empty, because empty is the rule and 0 is nothing */
const bagrut=(b,num)=>S.bagrut({...b,...Object.fromEntries(['total','hours','pupils','taught','share','pct'].map(k=>[k,String(b[k]??'').trim()===''?'':num(b[k])]))});
/* own: byStaff(v), when it is asked for many people */
function planOf(v,p,num,own=byStaff(v)){
  const L=own.get(p.id)||[],n=t=>L.filter(x=>x.t===t).length,subj={};
  L.filter(x=>x.t==='front').forEach(x=>{const k=x.b||'בלי מקצוע';subj[k]=(subj[k]||0)+1});
  const bg=(p.bagrut||[]).map(b=>bagrut(b,num)),bh=bg.reduce((s,x)=>s+x.hours,0),bp=bg.reduce((s,x)=>s+x.pct,0);
  const roles=p.roles||[],rp=roles.reduce((s,x)=>s+num(x.pct),0),rh=roles.reduce((s,x)=>s+num(x.hours),0),ils=roles.reduce((s,x)=>s+(x.id==='school'?S.schoolPay(x.units):0),0);
  /* only: the whole job is by the clock, so its scope is by those hours. A lesson and an hour are not the same unit, so a job
     with both has no scope. The maximum scope is a rule of teaching staff, and is not checked here */
  const clock=clockOf(p),both=clock.total>0&&(L.length>0||bh>0),only=clock.total>0&&!both&&+p.table<0;
  const j=S.job({table:+p.table,base:num(p.base),front:n('front'),ind:n('ind'),stay:n('stay'),role:only?clock.total:n('role'),bagrut:bh,others:num(p.others)});
  if(only)Object.assign(j,{total:0,over:0});if(both&&+p.table<0)Object.assign(j,{scope:null,all:null,over:0});
  const warn=[];
  if(clock.total&&!only)warn.push('יש גם שעות לפי שעון, והן לא נכללות בהיקף המשרה');
  if(clock.bad.length)warn.push(`שעות לפי שעון לא מלאות או הפוכות: ${clock.bad.map(d=>'יום '+DAYS[d]).join(', ')}`);
  if(j.over)warn.push(j.cap.hours?`מעל ${j.cap.hours} שעות שבועיות. נדרש אישור חריג`:`מעל היקף משרה של ${Math.round(j.cap.scope*1000)/10}%. נדרש אישור חריג`);
  warn.push(...S.roleLimit(roles),...S.schoolCheck(roles,j.kind));
  if(roles.length&&j.scope!=null&&j.scope<1/3)warn.push('גמול תפקיד מותנה בשליש משרה לפחות');
  if(rh!==n('role'))warn.push(`שעות תפקיד: הוגדרו ${rh}, שובצו ${n('role')}`);
  if(j.need&&n('ind')!==j.need.ind)warn.push(`פרטני: שובצו ${n('ind')}, לפי הטבלה ${j.need.ind}`);
  if(j.need&&n('stay')!==j.need.stay)warn.push(`שהייה: שובצו ${n('stay')}, לפי הטבלה ${j.need.stay}`);
  return {...j,front:n('front'),ind:n('ind'),stay:n('stay'),role:n('role'),subj,bh,bp,rp,rh,ils,pct:rp+bp,clock,only,warn}}
const slotText=(v,x)=>x.t==='front'?[(v.classes.find(c=>c.id===x.c)||{}).name,x.b].filter(Boolean).join(', '):TN[x.t]+(x.b?', '+x.b:'');
/* What one person sees of a version, as texts: h: hours ({'day|hour': text}), c: the clock of each day and its total (t), r: roles,
   a: activities outside the lessons. It is kept in the version (v.told) when a notice was handed over, so that a later change
   in the same version is found too. The percent of a role is pay, and is in the notice of terms (people.js) and not here */
const n100=x=>String(Math.round((+x||0)*100)/100),hoursOf=x=>+x>0?`, ${n100(x)} שעות`:'';
function told(v,p,own=byStaff(v)){return {h:Object.fromEntries((own.get(p.id)||[]).map(x=>[x.d+'|'+x.h,slotText(v,x)])),c:DAYS.map((_,d)=>clockText(p,d)),t:n100(clockOf(p).total),
  r:(p.roles||[]).map(x=>x.name+hoursOf(x.hours)),a:v.acts.filter(x=>!x.who||x.who===p.id).map(x=>`${show(x.date)}: ${x.name}${hoursOf(x.hours)}`)}}
/* The last record of a person: in this version, or in the last one before it. L: versions of the same body, by date */
function lastTold(L,v,id){const x=v.told&&v.told[id]?v:L.filter(o=>o!==v&&!o.draft&&o.from<v.from&&o.told&&o.told[id]).pop();return x?{...x.told[id],same:x===v}:null}
/* what is in one list and not in the other, one for one */
const less=(a,b)=>{const c=[...b];return a.filter(x=>{const i=c.indexOf(x);if(i<0)return true;c.splice(i,1);return false})};
/* The message to p about version b. old: what they were told, by told() or by a record of it; null for the whole of it.
   An activity that is no longer in the list was cancelled only if its date is in this version */
function notice(old,b,p,own=byStaff(b)){
  const now=told(b,p,own),O=old||{h:{},c:[],t:'',r:[],a:[]},day=x=>x.slice(6,10)+'-'+x.slice(3,5)+'-'+x.slice(0,2);
  const ch=[...new Set([...Object.keys(O.h),...Object.keys(now.h)])].filter(k=>O.h[k]!==now.h[k]).map(k=>{const [d,h]=k.split('|').map(Number);return {d,h,was:O.h[k]||'',now:now.h[k]||''}}).sort((x,y)=>x.d-y.d||x.h-y.h);
  const ck=DAYS.map((_,d)=>({d,was:O.c[d]||'',now:now.c[d]})).filter(c=>c.was!==c.now),R=[less(now.r,O.r),less(O.r,now.r)],A=[less(now.a,O.a),less(O.a,now.a).filter(x=>day(x)>=b.from)];
  const rl=R[0].length+R[1].length,ac=A[0].length+A[1].length;if(!ch.length&&!ck.length&&!rl&&!ac)return '';
  const to=c=>!old?c.now:c.was&&c.now?`${c.now} (במקום ${c.was})`:c.now?`נוסף ${c.now}`:`בוטל ${c.was}`,from=old&&old.same?'':`החל מ-${show(b.from)}`;
  const what=ch.length?'במערכת השעות שלך':ck.length?'בשעות העבודה שלך':rl?'בתפקידים שלך':'בפעילות שלך מחוץ לשעות הלימודים',all=ch.length?'זו מערכת השעות שלך':ck.length?'אלה שעות העבודה שלך':rl?'אלה התפקידים שלך':'זו הפעילות שלך מחוץ לשעות הלימודים';
  const list=(t,[x,y])=>x.length||y.length?[t,...x.map(z=>old?'נוסף: '+z:z),...y.map(z=>'בוטל: '+z)]:[];
  return [`שלום ${p.name},`,old?`${from?from+' ':''}יש שינוי ${what}:`:`${all}, ${from}:`,
    ...ch.map(c=>`יום ${DAYS[c.d]}, שעה ${c.h}: `+to(c)),...(ch.length&&ck.length?['שעות העבודה לפי שעון:']:[]),...ck.map(c=>`יום ${DAYS[c.d]}: `+to(c)),
    ...(ck.length?[`סך הכול בשבוע: ${now.t} שעות${old&&O.t!==now.t?` (במקום ${O.t})`:''}`]:[]),...list('תפקידים:',R),...list('פעילות מחוץ לשעות הלימודים:',A)].join('\n')}
/* the same, compared with another version */
function message(a,b,p,was,now){const o=a&&a.staff.find(x=>x.id===p.id);return notice(o?told(a,o,was):null,b,p,now)}
/* A new member of staff in a version. card: the id of the card in the list of staff (people.js), when it is known.
   Every way of adding someone goes through here */
const addStaff=(v,name,x={})=>{const p={id:uid(),...(CARD.test(x.card)?{card:x.card}:{}),name:String(name).slice(0,80),table:String(x.table??-1),base:'',others:'',roles:[],bagrut:[]};v.staff.push(p);return p};
/* told: only records of people of the version */
function cleanTold(T,staff,tx,day){const o={},li=(a,n)=>(Array.isArray(a)?a:[]).slice(0,n).map(x=>tx(x,200));for(const p of staff){const x=Object.hasOwn(T,p.id)?T[p.id]:null;if(!x||!day(x.on))continue;
    o[p.id]={on:x.on,h:Object.fromEntries(Object.entries(x.h||{}).filter(([k])=>/^[0-5]\|\d{1,2}$/.test(k)).map(([k,z])=>[k,tx(z,200)])),c:DAYS.map((_,d)=>tx((Array.isArray(x.c)?x.c:[])[d],60)),t:tx(x.t,8),r:li(x.r,30),a:li(x.a,300)}}
  return o}
/* Accept only a file that this screen wrote, field by field. Returns null when it is something else. */
/* ---------- a kindergarten's week ---------- */
/* The owner's template: the teacher works mornings and has education hours, the aide's week is a morning and an afternoon.
   The regular aide takes every morning but one. The second aide takes the other afternoons and that morning, and a third
   one takes the afternoon of that day. There is no afternoon on Friday. d: 0 is Sunday, 5 is Friday */
const GAN={t1:'08:00',t2:'13:30',tf:'12:00',edu:'3',a1:'07:30',a2:'13:30',a3:'16:00',af:'12:00'};
function ganWeek(g){const w=g.w,teach={day:span(w.t1,w.t2),fri:span(w.t1,w.tf),edu:Math.max(0,+w.edu||0)},aide={am:span(w.a1,w.a2),pm:span(w.a2,w.a3),fri:span(w.a1,w.af)};
  teach.total=5*teach.day+teach.fri+teach.edu;aide.total=5*(aide.am+aide.pm)+aide.fri;
  const rows=g.gans.map(x=>{const days=DAYS.map((_,d)=>({am:d===x.off?'second':'main',pm:d===5?'':d===x.off?'extra':'second'})),h={main:0,second:0,extra:0};
    days.forEach((y,d)=>{h[y.am]+=d===5?aide.fri:aide.am;if(y.pm)h[y.pm]+=aide.pm});return {...x,days,h}});
  /* a day with more than one extra afternoon needs an extra aide for each of them */
  const extra=DAYS.map((_,d)=>d===5?[]:rows.filter(x=>x.off===d).map(x=>x.name));
  return {teach,aide,rows,extra}}
function cleanGan(g,id,tx){const w={};for(const k in GAN)w[k]=k==='edu'?tx((g.w||{}).edu??GAN.edu,5):/^\d\d:\d\d$/.test((g.w||{})[k])?g.w[k]:GAN[k];
  return {w,gans:(Array.isArray(g.gans)?g.gans:[]).filter(x=>x&&id(x.id)).slice(0,60).map(x=>({id:x.id,name:tx(x.name),off:Math.min(5,Math.max(0,Math.round(+x.off)||0))}))}}

function clean(d){
  const tx=(x,n=80)=>String(x??'').slice(0,n),id=x=>/^[a-z0-9]{1,12}$/.test(x)?x:null,day=x=>/^\d{4}-\d\d-\d\d$/.test(x)?x:'';
  if(!d||d.v!==1||!Array.isArray(d.versions)||!d.versions.length)return null;
  const vs=d.versions.map(v=>{if(!id(v.id)||!Array.isArray(v.hours)||!Array.isArray(v.classes)||!Array.isArray(v.staff))return null;
    const o={id:v.id,from:day(v.from),to:day(v.to),hours:DAYS.map((_,i)=>Math.min(14,Math.max(0,Math.round(+v.hours[i]||0)))),
      classes:v.classes.filter(c=>id(c.id)).map(c=>({id:c.id,name:tx(c.name)})),
      staff:v.staff.filter(p=>id(p.id)).map(p=>({id:p.id,...(typeof p.card==='string'&&CARD.test(p.card)?{card:p.card}:{}),name:tx(p.name),table:String(Number.isInteger(+p.table)?+p.table:-1),base:tx(p.base,8),others:tx(p.others,8),...(Array.isArray(p.clock)?{clock:cleanClock(p.clock,tx)}:{}),
        roles:(p.roles||[]).map(r=>({id:tx(r.id,12),name:tx(r.name),pct:tx(r.pct,8),hours:tx(r.hours,8),...(r.units?{units:tx(r.units,2)}:{})})),bagrut:(p.bagrut||[]).map(b=>({subj:tx(b.subj),total:tx(b.total,8),taught:tx(b.taught,8),pupils:tx(b.pupils,8),share:tx(b.share,8),hours:tx(b.hours,8),pct:tx(b.pct,8)}))})),
      ...MosditScope.kept(v),...(v.draft===true?{draft:true}:{}),...(v.pub===true?{pub:true}:{}),...(day(v.lock)?{lock:v.lock}:{}),...(v.gan?{gan:cleanGan(v.gan,id,tx)}:{}),slots:{},acts:(v.acts||[]).map(a=>({name:tx(a.name),date:day(a.date),hours:tx(a.hours,8),who:id(a.who)||''}))};
    for(const [k,s] of Object.entries(v.slots||{}))if(/^[a-z0-9]{1,12}\|[0-5]\|\d{1,2}$/.test(k)&&s&&TN[s.t])o.slots[k]={t:s.t,c:id(s.c)||'',b:tx(s.b)};
    const std=cleanStd(v.std);if(std)o.std=std;if(v.told&&typeof v.told==='object')o.told=cleanTold(v.told,o.staff,tx,day);
    return o});
  if(vs.some(x=>!x))return null;return {v:1,cur:vs.some(x=>x.id===d.cur)?d.cur:vs[0].id,versions:vs}}

/* ---------- a new school year (newyear.js) ---------- */
/* the school year, by its ending year, that a version belongs to. A version from August is of the coming year */
const yearNum=v=>{const [y,m]=v.from.split('-').map(Number);return m>=8?y+1:y};
/* the version in force on a date. When the dates of two versions overlap, it is the one that started later, on every screen */
const inForce=(versions,date)=>versions.filter(v=>!v.draft&&v.from<=date&&date<=v.to).reduce((a,v)=>!a||v.from>=a.from?v:a,null);
const empty=v=>!v.staff.length&&!v.classes.length&&!(v.gan&&v.gan.gans.length);
const isClosed=v=>!!v.lock&&iso(new Date())>=v.lock;
/* key: only the versions of one body (MosditScope.bodyOf). Every body has a year of its own */
const inBody=(v,key)=>key==null||MosditScope.bodyOf(v)===key;
const yearsOf=(D,y)=>MosditScope.bodies(D.versions.filter(v=>!empty(v))).map(key=>({key,...yearOf(D,y,key)}));
function yearOf(D,y,key){const of=k=>D.versions.filter(v=>yearNum(v)===k&&!empty(v)&&inBody(v,key)),now=of(y),d=now.find(v=>v.draft),src=of(y-1).filter(v=>!v.draft).pop();
  return d?{state:'draft',v:d}:now.length?{state:'on',v:now[now.length-1]}:src?{state:'can',v:src}:{state:'none'}}
/* a draft version from 1 September, copied from the last version of the previous year, which stays as it is */
function nextYear(D,y){yearsOf(D,y).filter(x=>x.state==='can').forEach(x=>{const c=JSON.parse(JSON.stringify(x.v));delete c.lock;delete c.pub;delete c.std;delete c.told;
  Object.assign(c,{id:uid(),from:(y-1)+'-09-01',to:y+'-06-30',acts:[],draft:true});D.versions.push(c)});D.versions.sort((a,b)=>a.from<b.from?-1:1)}
function activate(D,y,date){const d=D.versions.filter(v=>v.draft&&yearNum(v)===y);if(!d.length)return;d.forEach(v=>{delete v.draft});const B=MosditScope.bodies(d);D.versions.filter(v=>yearNum(v)===y-1&&B.includes(MosditScope.bodyOf(v))).forEach(v=>{v.lock=date})}
function dropDraft(D,y){const l=D.versions.filter(v=>!(v.draft&&yearNum(v)===y));if(l.length){D.versions=l;if(!l.some(v=>v.id===D.cur))D.cur=l[l.length-1].id}}


/* rows are hours and columns are days; cell(day, hour) gives the inside. hours: how many in each day */
function gridOf(hours,cell){const mx=Math.max(1,...hours),ds=DAYS.map((n,i)=>[n,i]).filter(x=>hours[x[1]]>0);
  return `<div class="scroll"><table class="ttg"><thead><tr><th>שעה</th>${ds.map(x=>`<th>${x[0]}</th>`).join('')}</tr></thead><tbody>${Array.from({length:mx},(_,i)=>i+1).map(h=>`<tr><th>${h}</th>${ds.map(([,d])=>h<=hours[d]?`<td>${cell(d,h)}</td>`:'<td class="off"></td>').join('')}</tr>`).join('')}</tbody></table></div>`}

/* The week of staff who work by the clock: a row for each person, or for one person a row for each day */
function clockWeek(L,esc,f,names){const C=L.map(p=>[p,clockOf(p)]),ds=DAYS.map((_,d)=>d).filter(d=>C.some(x=>x[1].days[d])),br=x=>+x.r?`<br><small>הפסקה ${+x.r} דק׳</small>`:'',at=x=>`<span dir="ltr">${x.a}-${x.b}</span>${br(x)}`;
  if(!names){const [p,c]=C[0];return `<div class="scroll"><table><thead><tr><th>יום</th><th>שעות העבודה</th><th class="n">סך שעות</th></tr></thead><tbody>${ds.map(d=>`<tr><td>${DAYS[d]}</td><td>${at(p.clock[d])}</td><td class="n">${f(c.days[d])}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">סה״כ בשבוע</td><td class="n">${f(c.total)}</td></tr></tfoot></table></div>`}
  return `<div class="scroll"><table class="ttg"><thead><tr><th>עובד</th>${ds.map(d=>`<th>${DAYS[d]}</th>`).join('')}<th>סה״כ בשבוע</th></tr></thead><tbody>${C.map(([p,c])=>`<tr><th>${esc(p.name)}</th>${ds.map(d=>c.days[d]?`<td>${at(p.clock[d])}</td>`:'<td class="off"></td>').join('')}<td>${f(c.total)}</td></tr>`).join('')}</tbody></table></div>`}

/* ---------- the timetable itself, in the element m ---------- */
/* X: {D: the data, store(D): after every change, note: where it is kept, foot: under it, clear(): deletes it from the browser.
   org: kept for an institution, so there is no backup file, no summary in the personal file, and a version is published to the
   teachers. read: may not change. cards(): the staff cards of the institution, or null} */
function board(m,t,H,X){
  const {esc,num,nf,ils0,toast,saveCalc}=H,$=s=>m.querySelector(s);
  let D=X.D,who=null,tab='setup',brush={t:'front',c:'',b:''},view={k:'all',id:''},prev='';
  /* The versions of the body chosen in the top bar. Two versions are compared only inside one body. A timetable kept for an
     institution is already one body */
  const A=()=>X.org?D.versions:D.versions.filter(MosditScope.mine),near=v=>X.org?D.versions:D.versions.filter(x=>MosditScope.bodyOf(x)===MosditScope.bodyOf(v));
  const V=()=>{const l=A();return l.find(x=>x.id===D.cur)||l[0]};
  /* a body without a timetable gets an empty version. It is kept only once something was typed in it */
  let bare='';const start=()=>{if(!A().length){const v={...newVersion(),...(X.org?{}:MosditScope.mark())};D.versions.push(v);D.cur=v.id;if(!X.org)bare=v.id}};
  const n2=x=>nf.format(Math.round(x*100)/100),pc=x=>x==null?'—':n2(x*100)+'%';
  const save=()=>{if(D.cur===bare)bare='';X.store(bare?{...D,versions:D.versions.filter(v=>v.id!==bare)}:D)};
  const person=()=>{const v=V();return v.staff.find(x=>x.id===who)||v.staff[0]||null};
  const pick=(id,L0,v,l)=>`<label class="f">${l}<select id="${id}">${opt(L0.map(x=>[x.id,esc(x.name||'בלי שם')]),v)}</select></label>`;
  const B=()=>$('#tb0'),need=(ok,txt)=>ok?false:(B().innerHTML=`<div class="empty">${txt}</div>`,true);
  const grid=(v,cell)=>gridOf(v.hours,cell);

  /* Someone from the list of staff joins the version, already linked. The list is encrypted, so it is offered only after it was
     opened in this tab. Someone here by a like name is not added again: whether it is the same person is approved in the list */
  const fromList=v=>{const el=$('#sl');if(!el)return;const all=window.MosditPeople&&MosditPeople.roster();
    if(!all){el.innerHTML='<p class="note">אפשר להוסיף גם מ<a href="#people">רשימת העובדים</a>, אחרי שפותחים אותה.</p>';return}
    const L=all.filter(c=>c.name&&MosditPeople.fits(c,v)&&!v.staff.some(p=>p.card===c.id));if(!L.length)return;
    el.innerHTML=`<div class="row"><label class="f">מרשימת העובדים<select id="slc">${opt(L.map(c=>[c.id,esc(c.name)]))}</select></label><button class="btn g" id="slb" type="button">הוספה למערכת</button></div>`;
    $('#slb').onclick=()=>{const c=L.find(x=>x.id===$('#slc').value);if(!c)return;
      if(MosditPeople.match(v.staff.filter(p=>!all.some(x=>x.id===p.card)).map(p=>({...p,...MosditScope.kept(v)})),[c]).length){toast('עובד בשם דומה כבר נמצא במערכת. אם זה אותו עובד, מאשרים את ההתאמה ברשימת העובדים.');return}
      who=addStaff(v,c.name,{card:c.id}).id;save();draw()}};

  const P={
  setup(){const v=V();B().innerHTML=`<div class="panel"><h2>גרסת המערכת</h2><p class="note">המערכת משתנה במהלך השנה. לכל גרסה יש תאריך התחלה וסיום, והגרסאות הקודמות נשמרות.</p>
    <div class="fl"><label class="f">בתוקף מ-<input id="vf" type="date" value="${v.from}"></label><label class="f">עד<input id="vt" type="date" value="${v.to}"></label></div>
    <div class="row"><label class="f">גרסה חדשה מתאריך<input id="vn" type="date"></label><button class="btn g" id="va" type="button">העתקה לגרסה חדשה</button>${A().length>1?'<button class="btn g" id="vd" type="button" data-ask="גרסת המערכת הזו">מחיקה</button>':''}</div><p class="note warnline" id="vw"></p></div>
    <div class="sec panel"><h2>הקצאת שעות התקן</h2><p class="note">מספר השעות השבועיות שהוקצו למוסד ל${MosditCohort.HEB[yearNum(v)]?'שנת '+MosditCohort.HEB[yearNum(v)]:'שנה הזו'}, כפי שקיבלתם. המערכת לא מחשבת את התקן, ורק מציגה את ההפרש מול השעות ששובצו. המספר משותף לכל הגרסאות של אותה שנה.</p>
    <div class="fl"><label class="f">שעות שבועיות שהוקצו<input id="sh" inputmode="decimal" maxlength="9" value="${esc((v.std||{}).h||'')}"></label></div><div class="row" role="group" aria-label="איזה שעות ששובצו להשוות להקצאה">${TYPES.map(([k,n])=>`<label class="check"><input type="checkbox" data-sk="${k}" ${!v.std||v.std.t.includes(k)?'checked':''}><span>${n}</span></label>`).join('')}</div>
    <p id="sl0" role="status"></p><p class="note">מסמנים רק את סוגי השעות שההקצאה כוללת. שעות בגרות ושעות לפי שעון לא נספרות כאן.</p></div>
    <div class="sec panel"><h2>שעות פעילות בכל יום</h2><div class="fl">${DAYS.map((n,i)=>`<label class="f">יום ${n}<input type="number" min="0" max="14" data-hr="${i}" value="${v.hours[i]}"></label>`).join('')}</div></div>
    <div class="sec panel"><h2>כיתות (${v.classes.length})</h2><div class="row"><label class="f">שמות הכיתות, מופרדים בפסיק<input id="cn"></label><button class="btn g" id="ca" type="button">הוספה</button></div>
    <div class="chips">${v.classes.map(c=>`<span class="chip">${esc(c.name)} <button type="button" data-cd="${c.id}" data-ask="${esc(c.name)}" aria-label="הסרת ${esc(c.name)}">×</button></span>`).join('')||'<span class="note">עוד אין כיתות.</span>'}</div></div>
    <div class="sec panel"><h2>פעילות מחוץ לשעות הלימודים</h2><p class="note">מסיבות, אסיפות הורים וכדומה. מופיעה במערכת האישית, ולא נספרת בהיקף המשרה.</p>
    <div class="fl"><label class="f">שם הפעילות<input id="an"></label><label class="f">תאריך<input id="ad" type="date"></label><label class="f">שעות<input id="ah" inputmode="decimal"></label><label class="f">למי<select id="aw"><option value="">כל העובדים</option>${opt(v.staff.map(x=>[x.id,esc(x.name)]))}</select></label></div>
    <div class="row"><button class="btn g" id="aa" type="button">הוספה</button></div>${v.acts.length?`<ul class="vlist">${v.acts.map((a,i)=>`<li>${esc(a.name)}, ${show(a.date)}${num(a.hours)?', '+n2(num(a.hours))+' שעות':''}, ${a.who?esc((v.staff.find(x=>x.id===a.who)||{}).name||''):'כל העובדים'} <button class="link" type="button" data-ax="${i}" data-ask="${esc(a.name)}">הסרה</button></li>`).join('')}</ul>`:''}</div>`;
    const left=()=>{const a=allotted(v);$('#sl0').textContent=a?(a.kinds.length?`הוקצו ${n2(a.has)}, שובצו ${n2(a.placed)}. `:'')+leftText(a,n2)+(a.kinds.length&&a.left?'.':''):''};left();
    const keepStd=()=>{const s=cleanStd({h:num($('#sh').value),t:[...B().querySelectorAll('[data-sk]')].filter(x=>x.checked).map(x=>x.dataset.sk)});
      near(v).filter(x=>yearNum(x)===yearNum(v)).forEach(x=>{if(s)x.std={h:s.h,t:[...s.t]};else delete x.std});save();left()};
    $('#sh').onchange=e=>{keepStd();e.target.value=(v.std||{}).h||''};B().querySelectorAll('[data-sk]').forEach(i=>i.onchange=()=>{if(v.std)keepStd()});
    const over=()=>{const L1=near(v).filter(x=>x!==v&&x.from<=v.to&&v.from<=x.to);$('#vw').textContent=v.to<v.from?'תאריך הסיום מוקדם מתאריך ההתחלה.':L1.length?'התאריכים חופפים לגרסה אחרת. בימים האלה קובעת הגרסה שהתחילה מאוחר יותר.':''};over();
    $('#vf').onchange=e=>{if(e.target.value){v.from=e.target.value;save();head();over()}};$('#vt').onchange=e=>{if(e.target.value){v.to=e.target.value;save();head();over()}};
    $('#va').onclick=()=>{const d=$('#vn').value;if(!d||d<=v.from){toast('בחרו תאריך אחרי תחילת הגרסה הזו');return}
      const c=JSON.parse(JSON.stringify(v));c.id=uid();c.from=d;delete c.lock;delete c.pub;delete c.told;if(c.to<d)c.to=d;if(yearNum(c)!==yearNum(v))delete c.std;const [y,mo,da]=d.split('-').map(Number);v.to=iso(new Date(y,mo-1,da-1));D.versions.push(c);D.versions.sort((a,b)=>a.from<b.from?-1:1);prev='';D.cur=c.id;save();draw();toast('נוצרה גרסה חדשה')};
    if($('#vd'))$('#vd').onclick=()=>{D.versions=D.versions.filter(x=>x!==v);const l=A();D.cur=l[l.length-1].id;save();draw()};
    B().querySelectorAll('[data-hr]').forEach(i=>i.onchange=()=>{v.hours[+i.dataset.hr]=Math.min(14,Math.max(0,Math.round(num(i.value))));i.value=v.hours[+i.dataset.hr];save()});
    $('#ca').onclick=()=>{const a=$('#cn').value.split(/[,\n]/).map(x=>x.trim().slice(0,80)).filter(x=>x&&!v.classes.some(c=>c.name===x));[...new Set(a)].forEach(x=>v.classes.push({id:uid(),name:x}));if(a.length){save();draw()}};
    B().querySelectorAll('[data-cd]').forEach(b=>b.onclick=()=>{if(Object.values(v.slots).some(x=>x.t==='front'&&x.c===b.dataset.cd)){toast('יש שיבוצים בכיתה הזו. קודם מסירים אותם.');return}v.classes=v.classes.filter(c=>c.id!==b.dataset.cd);save();draw()});
    $('#aa').onclick=()=>{const n=$('#an').value.trim();if(!n||!$('#ad').value){toast('חסרים שם ותאריך');return}v.acts.push({name:n.slice(0,80),date:$('#ad').value,hours:$('#ah').value,who:$('#aw').value});v.acts.sort((a,b)=>a.date<b.date?-1:1);save();draw()};
    B().querySelectorAll('[data-ax]').forEach(b=>b.onclick=()=>{v.acts.splice(+b.dataset.ax,1);save();draw()})},

  staff(){const v=V(),p=person(),T=S.tables();
    B().innerHTML=`<div class="panel"><div class="row"><label class="f">שם העובד<input id="sn" maxlength="80"></label><button class="btn g" id="sa" type="button">הוספת עובד</button>${X.cards?'<button class="btn g" id="sk" type="button">הוספה מכרטיסי העובדים</button>':''}</div><div id="skm" role="status"></div><div id="sl"></div>${p?`<div class="fl">${pick('sw',v.staff,p.id,'עובד')}</div>`:'<p class="note">עוד אין עובדים. רשימה שלמה קולטים בלשונית „קליטה מאקסל”. עובד מינהלה מוסיפים כ„ללא רפורמה”.</p>'}</div>`+(p?`
    <div class="sec panel"><h2>פרטי המשרה</h2><div class="fl"><label class="f">שם<input data-p="name" maxlength="80" value="${esc(p.name)}"></label><label class="f">רפורמה וגיל<select data-p="table">${opt([['-1','ללא רפורמה'],...T.map((x,i)=>[i,x.name])],p.table)}</select></label>${+p.table<0?`<label class="f">שעות למשרה מלאה<input data-p="base" inputmode="decimal" value="${esc(p.base)}"></label>`:''}<label class="f">היקף משרה במוסדות אחרים, באחוזים<input data-p="others" inputmode="decimal" value="${esc(p.others)}"></label></div>${S.momNote(+p.table)?`<p class="note">${S.momNote(+p.table)}</p>`:''}
     <div class="row"><button class="btn g" id="sd" type="button" data-ask="${esc(p.name)} וכל השיבוצים שלו">מחיקה</button></div></div>
    ${byClock(p)?`<div class="sec panel"><h2>שעות עבודה לפי שעון</h2><p class="note">לעובד מינהלה ולכל מי שלא עובד לפי שיעורים. ממלאים רק את הימים שעובדים בהם.</p><div class="scroll"><table class="rt stt"><thead><tr><th>יום</th><th>משעה</th><th>עד שעה</th><th>הפסקה, דקות</th><th class="n">שעות</th></tr></thead><tbody>${DAYS.map((n,d)=>{const x=(p.clock||[])[d]||{a:'',b:'',r:''};return `<tr><td>${n}</td>${[['a','משעה'],['b','עד שעה']].map(([k,l])=>`<td><input type="time" data-ck="${d}" data-k="${k}" value="${x[k]}" aria-label="${l}, יום ${n}"></td>`).join('')}<td><input data-ck="${d}" data-k="r" inputmode="numeric" maxlength="3" style="width:5em" value="${x.r}" aria-label="הפסקה בדקות, יום ${n}"></td><td class="n" data-ch="${d}"></td></tr>`}).join('')}</tbody><tfoot><tr><td colspan="4">סה״כ בשבוע</td><td class="n" id="ckt"></td></tr></tfoot></table></div>
     <p id="ckw" role="status"></p><div class="row"><button class="btn g" id="ckc" type="button">העתקת היום הראשון שמולא עד יום חמישי</button><button class="btn g" id="ckx" type="button" data-ask="שעות העבודה לפי שעון של ${esc(p.name)}">ניקוי השעות</button></div>
     <p class="note">ההפסקה יורדת מהשעות רק אם כותבים אותה. המסך מסכם את השעות שנרשמו, ולא קובע איזו הפסקה משולמת ולא בודק שעות נוספות.</p></div>`:''}
    <div class="sec panel"><h2>תפקידים וגמולי תפקיד</h2><div class="scroll"><table class="rt stt"><thead><tr><th>תפקיד</th><th>גמול, באחוזים או ביחידות</th><th>שעות תפקיד</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${p.roles.map((r,i)=>`<tr><td>${esc(r.name)}${note(p,r)}</td><td>${r.id==='school'?`<input data-r="${i}" data-k="units" inputmode="numeric" maxlength="2" value="${esc(r.units||'')}" aria-label="יחידות גמול, ${esc(r.name)}"><br><small class="note" role="status" data-ru="${i}">${unitText(r)}</small>`:`<input data-r="${i}" data-k="pct" inputmode="decimal" value="${esc(r.pct)}" aria-label="אחוז גמול, ${esc(r.name)}">`}</td><td><input data-r="${i}" data-k="hours" inputmode="decimal" value="${esc(r.hours)}" aria-label="שעות תפקיד, ${esc(r.name)}"></td><td><button class="btn g" type="button" data-rx="${i}" data-ask="${esc(r.name)}">הסרה</button></td></tr>`).join('')||'<tr><td colspan="4" class="note">אין תפקידים.</td></tr>'}</tbody></table></div>
     ${S.roleLimit(p.roles).map(w=>`<p class="warnline" role="alert">${esc(w)}. לפי ${S.cite('limit')}. הנוהל נכתב לחינוך הרשמי, ובנספח שלו על אופק חדש כתוב עד שלושה גמולי תפקיד. לחינוך מיוחד מוכר שאינו רשמי כתוב עד שניים, ב${S.cite('owners')}. בשאר המוסדות כדאי לברר לפני שמשלמים.</p>`).join('')}
     <div id="rsc">${school(p)}</div>
     <div class="row"><label class="f">תפקיד<select id="rs">${opt([...S.ROLES.filter(r=>stage(p)==='none'||r[stage(p)]!=null).map(r=>[r.id,r.name]),['other','תפקיד אחר']])}</select></label><label class="f" id="rol" hidden>שם התפקיד<input id="ro" maxlength="80"></label><button class="btn g" id="ra" type="button">הוספת תפקיד</button></div>
     <p class="note">האחוז הוא מהשכר המשולב, ומתמלא לפי הרפורמה של העובד. אפשר לשנות אותו. ${stage(p)==='none'?'':'סכום מינימום לא מחושב כאן, ולכן צריך להשוות אותו לסכום שהאחוז נותן. '}מקורות: ${S.cite('ofek')}, ${S.cite('ofekmain')}, ${S.cite('oz')}, ${S.cite('owners')}. ${stage(p)==='none'?'<b>לעובד ללא רפורמה האחוז לא מתמלא לבד.</b>':''}</p></div>
    <div class="sec panel"><h2>גמול הכנה לבגרות</h2><div class="scroll"><table class="rt stt"><thead><tr><th>מקצוע</th><th>יח״ל<br>במקצוע</th><th>יח״ל<br>שמכינים</th><th>תלמידים<br>בקבוצה</th><th>חלק<br>בהוראה, %</th><th>שעות<br>לשאלון</th><th>אחוז<br>לשאלון</th><th class="n">שעות<br>גמול</th><th class="n">אחוז</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${p.bagrut.map((b,i)=>`<tr>${['subj','total','taught','pupils','share','hours','pct'].map((k,j)=>`<td><input data-b="${i}" data-k="${k}" ${j?'inputmode="decimal" style="width:3.1em"':'maxlength="80"'} value="${esc(b[k]??'')}"${k==='pct'?' placeholder="2"':''} aria-label="${['מקצוע','יחידות במקצוע','יחידות שמכינים','תלמידים','חלק בהוראה','שעות לשאלון','אחוז לשאלון'][j]}, שורה ${i+1}"></td>`).join('')}<td class="n" data-bh="${i}"></td><td class="n" data-bp="${i}"></td><td><button class="btn g" type="button" data-bx="${i}" data-ask="שורה ${i+1}">הסרה</button></td></tr>`).join('')||'<tr><td colspan="10" class="note">אין הכנה לבגרות.</td></tr>'}</tbody></table></div>
     <div class="row"><label class="f">מקצוע או שאלון<select id="bs"><option value="">מקצוע לפי יחידות</option>${opt(S.BEXAMS.map((x,i)=>[i,x[0]]))}</select></label><button class="btn g" id="ba" type="button">הוספת מקצוע</button></div>
     <p class="note">לפי ${S.cite('bagrut')}: 1, 1.5, 2, 3 או 3.5 שעות ל-1 עד 5 יח״ל, ועוד 2%. קבוצה של 6 עד 9 תלמידים מקבלת חצי, ועד 5 תלמידים רבע. במתמטיקה, באנגלית ובעוד כמה מקצועות הגמול שונה, ולכן בוחרים אותם ברשימה. ברוב המקצועות האחרים 70% מהגמול משולמים בשנת הבחינה החיצונית ו-30% בשנת ההערכה הבית ספרית. אם הן בשנים שונות, רושמים את החלק של השנה ב„חלק בהוראה”. לתוכנית הבגרויות הגמישה יש בחוזר חלוקה אחרת. <b>לא נמצא חוזר לתשפ״ז.</b></p></div>`:'');
    $('#sa').onclick=()=>{const n=$('#sn').value.trim();if(!n)return;who=addStaff(v,n).id;save();draw()};
    if(!X.org)fromList(v);
    /* one entry for each staff card of the institution. The same name may be another person, so a link waits for the user */
    if($('#sk'))$('#sk').onclick=async()=>{const b=$('#sk');b.disabled=true;let L0;try{L0=await X.cards()}catch(e){b.disabled=false;toast(X.heb(e));return}if(!b.isConnected)return;
      const add=c=>addStaff(v,c.name,{card:c.id}),same=c=>v.staff.filter(x=>!x.card&&x.name===c.name.slice(0,80));
      const free=L0.filter(c=>!v.staff.some(x=>x.card===c.id)),ask=free.filter(c=>same(c).length),nw=free.filter(c=>!ask.includes(c));nw.forEach(add);if(nw.length)save();draw();
      toast(nw.length?`נוספו ${nw.length} עובדים`:ask.length?'יש עובדים עם אותו שם. צריך לבחור':'כל העובדים כבר כאן');if(!ask.length)return;
      $('#skm').innerHTML=`<h3>אותו שם כבר נמצא במערכת</h3><ul class="vlist">${ask.map((c,i)=>`<li>${esc(c.name)} <button class="btn g" type="button" data-kl="${i}" aria-label="זה אותו עובד: ${esc(c.name)}">זה אותו עובד</button> <button class="btn g" type="button" data-kn="${i}" aria-label="עובד אחר, להוסיף: ${esc(c.name)}">עובד אחר, להוסיף</button></li>`).join('')}</ul>`;
      const end=z=>{save();const li=z.closest('li');li.remove();if(!$('#skm li')){draw();toast('כל ההתאמות נבחרו')}};
      B().querySelectorAll('[data-kl]').forEach(z=>z.onclick=()=>{const c=ask[+z.dataset.kl],x=same(c)[0];if(x)x.card=c.id;end(z)});
      B().querySelectorAll('[data-kn]').forEach(z=>z.onclick=()=>{add(ask[+z.dataset.kn]);end(z)})};
    if(!p)return;who=p.id;$('#sw').onchange=e=>{who=e.target.value;draw()};
    B().querySelectorAll('[data-p]').forEach(i=>i.onchange=()=>{const k=i.dataset.p;if(k==='name'&&!i.value.trim()){i.value=p.name;return}p[k]=i.value.trim();save();if(k!=='others'&&k!=='base')draw()});
    if(byClock(p)){
      const sum=()=>{const c=clockOf(p),r=planOf(v,p,num);DAYS.forEach((_,d)=>{$(`[data-ch="${d}"]`).textContent=c.days[d]?n2(c.days[d]):'—'});$('#ckt').textContent=n2(c.total);$('#ckx').hidden=!p.clock;
        $('#ckw').textContent=(c.total?`סך הכול בשבוע: ${n2(c.total)} שעות. `:'')+(c.bad.length?`לא נספר, כי חסרה שעה או ששעת הסיום אינה אחרי ההתחלה וההפסקה: ${c.bad.map(d=>'יום '+DAYS[d]).join(', ')}.`:!c.total?'':r.only?(r.scope==null?'כדי לראות היקף משרה, ממלאים „שעות למשרה מלאה”.':`היקף משרה: ${pc(r.scope)}.`):'לעובד יש גם שיעורים או רפורמה, ולכן השעות האלה לא נכללות בהיקף המשרה.')};sum();
      const set=C=>{p.clock=cleanClock(C,x=>String(x));if(!p.clock.some(x=>x.a||x.b||x.r))delete p.clock;save()};
      B().querySelectorAll('[data-ck]').forEach(i=>i.onchange=()=>{const C=cleanClock(p.clock,x=>String(x)),x=C[+i.dataset.ck],k=i.dataset.k;x[k]=k==='r'?(num(i.value)>0?String(Math.min(999,Math.round(num(i.value)))):''):i.value;if(k==='r')i.value=x.r;set(C);sum()});
      const b=$('[data-p=base]');if(b)b.addEventListener('change',sum);
      $('#ckc').onclick=()=>{const c=clockOf(p),d=c.days.findIndex(x=>x);if(d<0){toast('קודם ממלאים שעות ביום אחד');return}if(d>3){toast('אין ימים להעתיק אליהם');return}const C=cleanClock(p.clock,x=>String(x));for(let i=d+1;i<5;i++)C[i]={...C[d]};set(C);draw();$('#ckc').focus();toast('השעות הועתקו')};
      $('#ckx').onclick=()=>{delete p.clock;save();draw()}}
    $('#sd').onclick=()=>{v.staff=v.staff.filter(x=>x!==p);for(const k in v.slots)if(k.startsWith(p.id+'|'))delete v.slots[k];v.acts=v.acts.filter(a=>a.who!==p.id);if(v.told)delete v.told[p.id];who=null;save();draw()};
    $('#rs').onchange=()=>{$('#rol').hidden=!['other','school'].includes($('#rs').value)};
    $('#ra').onclick=()=>{const r=S.ROLES.find(x=>x.id===$('#rs').value),own=$('#ro').value.trim(),n=!r?own:r.units?('תפקיד בית ספרי'+(own?': '+own:'')).slice(0,80):r.name;if(!n){toast('חסר שם התפקיד');return}const s=stage(p);p.roles.push({id:r?r.id:'other',name:n,pct:r&&!r.units&&s!=='none'?String(r[s]??''):'',hours:''});save();draw()};
    B().querySelectorAll('[data-r]').forEach(i=>i.onchange=()=>{const r=p.roles[+i.dataset.r],k=i.dataset.k,x=i.value.trim();if(k==='units'&&!x)delete r.units;else r[k]=x;save();if(k==='units'){$(`[data-ru="${i.dataset.r}"]`).textContent=unitText(r);$('#rsc').innerHTML=school(p)}});
    B().querySelectorAll('[data-rx]').forEach(b=>b.onclick=()=>{p.roles.splice(+b.dataset.rx,1);save();draw()});
    const bc=()=>p.bagrut.forEach((b,i)=>{const r=bagrut(b,num);$(`[data-bh="${i}"]`).textContent=n2(r.hours);$(`[data-bp="${i}"]`).textContent=n2(r.pct)+'%'});bc();
    $('#ba').onclick=()=>{const e=S.BEXAMS[$('#bs').value||-1]||['','','',''];p.bagrut.push({subj:e[0],total:String(e[1]),taught:'',pupils:'',share:'',hours:String(e[2]),pct:String(e[3])});save();draw()};
    B().querySelectorAll('[data-b]').forEach(i=>i.oninput=()=>{p.bagrut[+i.dataset.b][i.dataset.k]=i.value.trim();save();bc()});
    B().querySelectorAll('[data-bx]').forEach(b=>b.onclick=()=>{p.bagrut.splice(+b.dataset.bx,1);save();draw()})},

  /* timetable-import.js. put: the version with what was read replaces the one on the screen, under the same id */
  load(){MosditTimetableImport.screen({box:B(),H,tables:S.tables(),v:V,put:n=>{D.versions[D.versions.indexOf(V())]=n;who=null;save();head()}})},

  place(){const v=V(),p=person();if(need(p,'קודם מוסיפים עובדים, בלשונית „עובדים וגמולים”.'))return;who=p.id;
    if(!v.classes.some(c=>c.id===brush.c))brush.c=(v.classes[0]||{}).id||'';
    const subs=[...new Set(Object.values(v.slots).map(x=>x.b).filter(Boolean))].sort();
    B().innerHTML=`<div class="panel"><div class="fl">${pick('pw',v.staff,p.id,'עובד')}<label class="f">סוג השעה<select id="pt">${opt(TYPES,brush.t)}</select></label>${brush.t==='front'?pick('pc',v.classes,brush.c,'כיתה'):''}<label class="f">${brush.t==='front'?'מקצוע':'פירוט, לא חובה'}<input id="ps" list="psl" maxlength="80" value="${esc(brush.b)}"><datalist id="psl">${subs.map(s=>`<option value="${esc(s)}">`).join('')}</datalist></label></div>
     <p class="note">לוחצים על שעה כדי לשבץ. לחיצה נוספת על אותו שיבוץ מסירה אותו.</p></div><div class="sec" id="pg"></div><div id="pn"></div>`;
    const rec=X.org?null:lastTold(near(v),v,p.id),paint=()=>{const L1=slotsOf(v),mine=L1.filter(x=>x.s===p.id),cl=clashes(v),r=planOf(v,p,num);
      $('#pg').innerHTML=grid(v,(d,h)=>{const x=mine.find(y=>y.d===d&&y.h===h),bad=x&&cl.some(a=>a.some(y=>y.s===p.id&&y.d===d&&y.h===h));
        return `<button type="button" class="cell ${x?'k-'+x.t:''}" data-d="${d}" data-h="${h}" aria-label="יום ${DAYS[d]} שעה ${h}: ${x?esc(slotText(v,x)):'פנוי'}">${x?esc(slotText(v,x)):''}${bad?'<small>יש עוד מורה בכיתה</small>':''}</button>`});
      $('#pn').innerHTML=`<p class="note">שובצו ${r.front} פרונטליות, ${r.ind} פרטניות, ${r.stay} שהייה ו-${r.role} תפקיד.${r.scope!=null?` היקף משרה: ${pc(r.scope)}.`:''}</p>`+(rec&&notice(rec,v,p)?`<p role="status">המערכת השתנתה מאז ההודעה שנמסרה ב-${show(rec.on)}. <button class="link" type="button" id="pm">להודעה על השינוי</button></p>`:'')+(cl.length?`<h2>כיתות עם יותר ממורה אחד באותה שעה</h2><p class="note">תקין כשהכיתה מחולקת לקבוצות.</p><ul class="vlist">${cl.map(a=>`<li>${esc((v.classes.find(c=>c.id===a[0].c)||{}).name)}, יום ${DAYS[a[0].d]} שעה ${a[0].h}: ${a.map(x=>esc(v.staff.find(s=>s.id===x.s).name)).join(', ')}</li>`).join('')}</ul>`:'');if($('#pm'))$('#pm').onclick=()=>{prev='told';tab='msg';draw()}};
    paint();
    $('#pg').onclick=e=>{const b=e.target.closest('[data-d]');if(!b)return;const k=[p.id,b.dataset.d,b.dataset.h].join('|'),n={t:brush.t,c:brush.t==='front'?brush.c:'',b:brush.b},o=v.slots[k];
      if(n.t==='front'&&!n.c){toast('קודם מוסיפים כיתות, בלשונית „הגדרות”');return}
      if(o&&o.t===n.t&&o.c===n.c&&o.b===n.b)delete v.slots[k];else v.slots[k]=n;save();paint();$(`[data-d="${b.dataset.d}"][data-h="${b.dataset.h}"]`).focus()};
    $('#pw').onchange=e=>{who=e.target.value;draw()};$('#pt').onchange=e=>{brush.t=e.target.value;brush.b='';draw()};if($('#pc'))$('#pc').onchange=e=>{brush.c=e.target.value};$('#ps').oninput=e=>{brush.b=e.target.value.trim()}},

  views(){const v=V(),ck=v.staff.filter(p=>clockOf(p).total),K=[...(v.classes.length?[['all','כללית: כל הכיתות'],['class','כיתתית']]:[]),['inst','מוסדית: כל העובדים'],['person','אישית']];if(need(v.staff.length&&(v.classes.length||ck.length),'צריך לפחות כיתה אחת ועובד אחד.'))return;
    if(!K.some(x=>x[0]===view.k))view={k:K[0][0],id:''};
    const L0=view.k==='class'?v.classes:view.k==='person'?v.staff:null;if(L0&&!L0.some(x=>x.id===view.id))view.id=L0[0].id;
    const L1=slotsOf(v),name=id=>esc((v.staff.find(x=>x.id===id)||{}).name),ds=DAYS.map((n,i)=>i).filter(i=>v.hours[i]);let body='',title='';
    /* rows are day and hour; one column for each class or staff member */
    const one=(cols,cell)=>`<div class="scroll"><table class="ttg"><thead><tr><th>יום</th><th>שעה</th>${cols.map(c=>`<th>${esc(c.name)}</th>`).join('')}</tr></thead>${ds.map(d=>'<tbody>'+Array.from({length:v.hours[d]},(_,i)=>`<tr class="${i?'':'day'}">${i?'':`<th rowspan="${v.hours[d]}">${DAYS[d]}</th>`}<th>${i+1}</th>${cols.map(c=>`<td>${cell(c,d,i+1)}</td>`).join('')}</tr>`).join('')+'</tbody>').join('')}</table></div>`;
    /* on paper: up to ten columns on a page, and the next ones on pages of their own */
    const wide=(cols,cell)=>{if(cols.length<=10)return one(cols,cell);const n=Math.ceil(cols.length/Math.ceil(cols.length/10));
      return `<div class="noprint">${one(cols,cell)}</div>`+Array.from({length:Math.ceil(cols.length/n)},(_,i)=>`<div class="onprint">${one(cols.slice(i*n,i*n+n),cell)}</div>`).join('')};
    const hour=new Map();L1.forEach(x=>{const k=x.d+'|'+x.h,l=hour.get(k);l?l.push(x):hour.set(k,[x])});
    const at=(f,d,h)=>(hour.get(d+'|'+h)||[]).filter(f),cls=x=>`<div class="k-front">${esc(x.b)}${x.b?'<br>':''}<small>${name(x.s)}</small></div>`,mine=x=>`<div class="k-${x.t}">${esc(slotText(v,x))}</div>`;
    if(view.k==='all'){title='מערכת כללית';body=wide(v.classes,(c,d,h)=>at(x=>x.t==='front'&&x.c===c.id,d,h).map(cls).join(''))}
    if(view.k==='inst'){title='מערכת מוסדית';const own=new Set(L1.map(x=>x.s)),T=v.staff.filter(p=>own.has(p.id)||!ck.includes(p));body=(T.length?wide(T,(c,d,h)=>at(x=>x.s===c.id,d,h).map(mine).join('')):'')+(ck.length?`<div class="sec">${T.length?'<h2>עובדים לפי שעון</h2>':''}${clockWeek(ck,esc,n2,true)}</div>`:'')}
    if(view.k==='class'){title='מערכת כיתה '+esc(v.classes.find(x=>x.id===view.id).name);body=grid(v,(d,h)=>at(x=>x.t==='front'&&x.c===view.id,d,h).map(cls).join(''))}
    if(view.k==='person'){const A=v.acts.filter(a=>!a.who||a.who===view.id);title='מערכת אישית: '+name(view.id);const p=ck.find(x=>x.id===view.id),les=!p||L1.some(x=>x.s===view.id);body=(les?grid(v,(d,h)=>at(x=>x.s===view.id,d,h).map(mine).join('')):'')+(p?`<div class="sec">${les?'<h2>שעות עבודה לפי שעון</h2>':''}${clockWeek([p],esc,n2)}</div>`:'')+(A.length?`<h2>פעילות מחוץ לשעות הלימודים</h2><ul class="vlist">${A.map(a=>`<li>${show(a.date)}: ${esc(a.name)}${num(a.hours)?', '+n2(num(a.hours))+' שעות':''}</li>`).join('')}</ul>`:'')}
    B().innerHTML=`<div class="panel noprint"><div class="fl"><label class="f">תצוגה<select id="wk">${opt(K,view.k)}</select></label>${L0?pick('wi',L0,view.id,view.k==='class'?'כיתה':'עובד'):''}</div><div class="row"><button class="btn g" id="wp" type="button">הדפסה</button></div></div><div class="sec ttprint ttland"><h2>${title}</h2><p class="note">בתוקף מ-${show(v.from)} עד ${show(v.to)}</p>${body}</div>`;
    $('#wk').onchange=e=>{view={k:e.target.value,id:''};draw()};if($('#wi'))$('#wi').onchange=e=>{view.id=e.target.value;draw()};$('#wp').onclick=()=>window.MosditExport.print('מערכת שעות',V().staff.length)},

  plan(){const v=V();if(need(v.staff.length,'קודם מוסיפים עובדים, בלשונית „עובדים וגמולים”.'))return;
    const own=byStaff(v),all=v.staff.map(p=>[p,planOf(v,p,num,own)]),R=all.filter(x=>!x[1].only),K=all.filter(x=>x[1].clock.total),ks=K.reduce((s,x)=>s+x[1].clock.total,0),subs={};R.forEach(([,r])=>Object.entries(r.subj).forEach(([k,n])=>{subs[k]=(subs[k]||0)+n}));const sum=k=>R.reduce((s,x)=>s+x[1][k],0);
    B().innerHTML=(K.length?`<h2>עובדים לפי שעון</h2><div class="scroll"><table><thead><tr><th>עובד</th><th class="n">ימים</th><th class="n">שעות בשבוע</th><th class="n">היקף משרה</th><th>לבדיקה</th></tr></thead><tbody>${K.map(([p,r])=>`<tr><td>${esc(p.name)}</td><td class="n">${r.clock.days.filter(x=>x).length}</td><td class="n">${n2(r.clock.total)}</td><td class="n">${r.only?pc(r.scope)+(num(p.others)&&r.all!=null?`<br><small>${pc(r.all)} כולל אחרים</small>`:''):'—'}</td><td class="chk">${r.only?r.warn.map(esc).join('<br>')||(r.scope==null?'חסרות שעות למשרה מלאה':'תקין'):'יש גם שיעורים, ראו בטבלה הבאה'}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">סה״כ</td><td class="n">${n2(ks)}</td><td colspan="2"></td></tr></tfoot></table></div><p class="note">היקף המשרה הוא השעות בשבוע חלקי „שעות למשרה מלאה”. ההיקף המרבי של עובדי הוראה לא נבדק כאן.</p>`:'')+(R.length?`<h2 class="sec">תכנון משרה לכל עובד</h2><div class="scroll"><table class="stt"><thead><tr><th>עובד</th><th>מקצועות</th><th class="n">פרונטלי</th><th class="n">פרטני</th><th class="n">שהייה</th><th class="n">תפקיד</th><th class="n">שעות בגרות</th><th class="n">סה״כ</th><th class="n">היקף משרה</th><th class="n">גמולים</th><th>לבדיקה</th></tr></thead><tbody>${R.map(([p,r])=>`<tr class="${r.over?'ch':''}"><td>${esc(p.name)}</td><td>${Object.entries(r.subj).map(([k,n])=>esc(k)+' '+n).join(', ')||'—'}</td><td class="n">${r.front}</td><td class="n">${r.ind}</td><td class="n">${r.stay}</td><td class="n">${r.role}</td><td class="n">${n2(r.bh)}</td><td class="n">${n2(r.total)}</td><td class="n">${pc(r.scope)}${num(p.others)?`<br><small>${pc(r.all)} כולל אחרים</small>`:''}</td><td class="n">${n2(r.pct)}%${r.ils?`<br><small>ועוד ${ils0(r.ils)}</small>`:''}</td><td class="chk">${r.warn.map(esc).join('<br>')||(r.scope==null?'חסרות שעות למשרה מלאה':'תקין')}</td></tr>`).join('')}</tbody>
     <tfoot><tr><td colspan="2">סה״כ</td>${['front','ind','stay','role','bh','total'].map(k=>`<td class="n">${n2(sum(k))}</td>`).join('')}<td colspan="3"></td></tr></tfoot></table></div>
     <p class="note">גמולים: אחוזי תפקיד ובגרות יחד. גמול תפקיד בית ספרי מוצג בנפרד, בשקלים לחודש. שעות הבגרות נכנסות לסך השעות. בעוז לתמורה הן נחשבות שעות תפקיד פרונטליות, ולכן נוספות להן גם פרטני ושהייה.</p>
     <p class="note">היקף מרבי בלי אישור, לפי ${S.cite('scope')}: ללא רפורמה 140%, עוז לתמורה 131.5%, אופק חדש 42 שעות. מי שיש לו משרה בכמה רפורמות: לבדוק בנוהל. הרכב המשרה: הטבלאות של „היקף משרה וחריגות”.</p>`:'')+`
     <div class="sec"><h2>שעות פרונטליות לפי מקצוע</h2><div class="scroll"><table><thead><tr><th>מקצוע</th><th class="n">שעות</th></tr></thead><tbody>${Object.entries(subs).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`<tr><td>${esc(k)}</td><td class="n">${n}</td></tr>`).join('')||'<tr><td colspan="2" class="note">עוד אין שיבוצים.</td></tr>'}</tbody></table></div></div>
     <div class="sec"><h2>בעלי תפקידים</h2><div class="scroll"><table><thead><tr><th>תפקיד</th><th>עובד</th><th class="n">גמול</th><th class="n">שעות</th></tr></thead><tbody>${v.staff.flatMap(p=>p.roles.map(r=>`<tr><td>${esc(r.name)}</td><td>${esc(p.name)}</td><td class="n">${r.id==='school'?ils0(S.schoolPay(r.units)):n2(num(r.pct))+'%'}</td><td class="n">${n2(num(r.hours))}</td></tr>`)).join('')||'<tr><td colspan="4" class="note">אין תפקידים.</td></tr>'}</tbody></table></div></div>
     ${X.org?'':'<div class="row"><button class="btn" id="ls" type="button">שמירת הסיכום בתיק</button><span class="note">נשמרים סיכומים בלבד, בלי שמות.</span></div>'}`;
    if(!X.org)$('#ls').onclick=()=>saveCalc(t.id,'תכנון משרה · '+show(v.from),n2(sum('total'))+' ש״ש',`${v.staff.length} עובדים · ${v.classes.length} כיתות · ${n2(sum('front'))} פרונטליות · ${R.filter(x=>x[1].over).length} חריגות${ks?` · ${n2(ks)} שעות לפי שעון`:''}`,{_ver:v.id})},

  gan(){const v=V(),g=v.gan||{w:{...GAN},gans:[]},R=ganWeek(g),WHO={main:'סייעת קבועה',second:'סייעת משלימה',extra:'סייעת נוספת',"":'—'},keep=()=>{v.gan=g;save()};
    const tm=(k,l)=>`<label class="f">${l}<input type="time" data-gw="${k}" value="${g.w[k]}"></label>`;
    B().innerHTML=`<div class="calc noprint"><div class="panel"><h2>שעות הגן</h2><div class="fl">${tm('t1','גננת, מ-')}${tm('t2','גננת, עד')}${tm('tf','גננת ביום ו, עד')}<label class="f">שעות חינוך בשבוע<input data-gw="edu" inputmode="decimal" value="${esc(g.w.edu)}"></label>${tm('a1','סייעת בוקר, מ-')}${tm('a2','סוף הבוקר ותחילת הצהרון')}${tm('a3','סוף הצהרון')}${tm('af','סייעת ביום ו, עד')}</div>
      <p class="note">השעות ההתחלתיות הן דוגמה, ומשנים אותן לפי הגן.</p>
      <div class="row"><label class="f">שם הגן<input id="gn" maxlength="80"></label><label class="f">היום החופשי של הסייעת הקבועה<select id="go">${opt(DAYS.map((n,i)=>[i,'יום '+n]),g.gans.length%5)}</select></label><button class="btn g" id="ga" type="button">הוספת גן</button></div></div>
     <div class="res"><div class="lab">שעות סייעת בשבוע, לגן</div><div class="big">${n2(R.aide.total)}</div><dl><dt>בוקר, 5 ימים</dt><dd>${n2(5*R.aide.am)}</dd><dt>צהרון, 5 ימים</dt><dd>${n2(5*R.aide.pm)}</dd><dt>יום ו</dt><dd>${n2(R.aide.fri)}</dd><dt>שעות גננת בשבוע, לגן</dt><dd>${n2(R.teach.total)}</dd><dt>מזה שעות חינוך</dt><dd>${n2(R.teach.edu)}</dd></dl></div></div>
    ${R.rows.length?`<div class="ttprint">${R.rows.map((x,i)=>`<div class="sec"><h2>${esc(x.name)}</h2><div class="scroll"><table class="ttg"><thead><tr><th><span class="vh">חלק היום</span></th>${DAYS.map(n=>`<th>${n}</th>`).join('')}</tr></thead><tbody>${[['am','בוקר'],['pm','צהרון']].map(([k,l])=>`<tr><th>${l}</th>${x.days.map((y,d)=>`<td class="${y[k]?'':'off'}"><div class="${y[k]==='main'?'k-front':y[k]==='second'?'k-ind':y[k]?'k-role':''}">${WHO[y[k]]}${y[k]?`<br><small dir="ltr">${k==='am'?g.w.a1+'-'+(d===5?g.w.af:g.w.a2):g.w.a2+'-'+g.w.a3}</small>`:''}</div></td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="note">שעות בשבוע: קבועה ${n2(x.h.main)}, משלימה ${n2(x.h.second)}, נוספת ${n2(x.h.extra)}.</p><div class="row noprint"><label class="f">היום החופשי<select data-go="${i}" aria-label="היום החופשי, ${esc(x.name)}">${opt(DAYS.map((n,j)=>[j,'יום '+n]),x.off)}</select></label><button class="btn g" type="button" data-gx="${i}" data-ask="${esc(x.name)}">הסרת הגן</button></div></div>`).join('')}</div>
     ${R.extra.some(l=>l.length>1)?`<p class="warnline" role="status">${R.extra.map((l,d)=>l.length>1?`ביום ${DAYS[d]} צריך ${l.length} סייעות נוספות בצהרון: ${esc(l.join(', '))}.`:'').filter(Boolean).join(' ')} כשהימים החופשיים שונים, סייעת נוספת אחת מספיקה לכל הגנים.</p>`:''}
     <div class="sec"><h2>סך השעות בשבוע, ${R.rows.length} גנים</h2><div class="scroll"><table><thead><tr><th>תפקיד</th><th class="n">שעות</th></tr></thead><tbody><tr><td>גננת</td><td class="n">${n2(R.teach.total*R.rows.length)}</td></tr>${['main','second','extra'].map(k=>`<tr><td>${WHO[k]}</td><td class="n">${n2(R.rows.reduce((s,x)=>s+x.h[k],0))}</td></tr>`).join('')}</tbody></table></div></div>
     <div class="row noprint"><button class="btn g" type="button" id="gp">הדפסה</button></div>`:'<div class="sec empty">עוד אין גנים. מוסיפים שם ויום חופשי, ומקבלים את המערכת השבועית.</div>'}`;
    B().querySelectorAll('[data-gw]').forEach(i=>i.onchange=()=>{if(!i.value&&i.dataset.gw!=='edu'){i.value=g.w[i.dataset.gw];return}g.w[i.dataset.gw]=i.dataset.gw==='edu'?String(Math.max(0,num(i.value))):i.value;keep();draw()});
    $('#ga').onclick=()=>{const n=$('#gn').value.trim();if(!n){toast('חסר שם הגן');return}g.gans.push({id:uid(),name:n,off:+$('#go').value});keep();draw();$('#gn').focus()};
    B().querySelectorAll('[data-go]').forEach(s=>s.onchange=()=>{g.gans[+s.dataset.go].off=+s.value;keep();draw()});
    B().querySelectorAll('[data-gx]').forEach(b=>b.onclick=()=>{g.gans.splice(+b.dataset.gx,1);keep();draw()});
    if($('#gp'))$('#gp').onclick=()=>window.MosditExport.print('מערכת שבועית לגנים',R.rows.length)},

  msg(){const v=V(),O=near(v).filter(x=>x!==v&&!x.draft&&x.from<v.from);if(need(v.staff.length,'קודם מוסיפים עובדים, בלשונית „עובדים וגמולים”.'))return;
    /* told: the records of what was handed over. Only in this browser: the shared timetable of an institution does not keep them */
    const L0=near(v),was=new Map(v.staff.map(p=>[p.id,X.org?null:lastTold(L0,v,p.id)])),T=[...was.values()].some(Boolean),now=byStaff(v);
    if(prev==='told'?!T:prev!=='-'&&!O.some(x=>x.id===prev))prev=T?'told':O.length?O[O.length-1].id:'-';
    const a=O.find(x=>x.id===prev),own=byStaff(a),M=v.staff.map(p=>[p,prev==='told'?notice(was.get(p.id),v,p,now):message(a,v,p,own,now)]).filter(x=>x[1]),on=p=>{const w=was.get(p.id);return w?'נמסר לאחרונה ב-'+show(w.on)+'.':'לא רשום שנמסרה הודעה.'};
    B().innerHTML=`<div class="panel"><p>נוסח מוכן לכל עובד שהמערכת, התפקידים או הפעילות שלו השתנו. המערכת לא שולחת את ההודעה: מעתיקים ושולחים.${X.org?'':' אחרי שמוסרים מסמנים „ההודעה נמסרה”, וכל שינוי מאותו רגע יופיע כאן, גם בלי גרסה חדשה.'}</p><label class="f">השוואה<select id="mp">${opt([...(T?[['told','למה שנמסר לכל עובד']]:[]),...O.map(x=>[x.id,'לגרסה מ-'+show(x.from)]),['-','בלי השוואה, המערכת המלאה']],prev)}</select></label>
      ${!X.org&&M.length>1?`<div class="row"><button class="btn g" type="button" id="ma" data-ask="הרישום הקודם" data-askq="לסמן שההודעות נמסרו לכל ${M.length} העובדים שמוצגים כאן?" data-asky="כולן נמסרו">כל ההודעות נמסרו</button></div>`:''}</div>
     ${M.map(([p,x],i)=>`<div class="sec panel"><h2>${esc(p.name)}</h2>${X.org?'':`<p class="note">${on(p)}</p>`}<pre class="msgt">${esc(x)}</pre><div class="row"><button class="btn g" type="button" data-cp="${i}">העתקה</button>${X.org?'':`<button class="btn g" type="button" data-md="${i}" aria-label="ההודעה נמסרה: ${esc(p.name)}">ההודעה נמסרה</button>`}</div></div>`).join('')||`<div class="sec empty" tabindex="-1">${prev==='told'?'אין שינויים מאז ההודעות שנמסרו.':'אין שינויים לעומת הגרסה שנבחרה.'}</div>`}`;
    $('#mp').onchange=e=>{prev=e.target.value;draw()};
    const mark=l=>{v.told=v.told||{};l.forEach(p=>{v.told[p.id]={on:iso(new Date()),...told(v,p,now)}});prev='told';save();draw();toast(l.length===1?'נרשם שההודעה נמסרה':'נרשם שההודעות נמסרו');const f=B().querySelector('[data-md],.empty');if(f)f.focus()};
    B().querySelectorAll('[data-md]').forEach(b=>b.onclick=()=>mark([M[+b.dataset.md][0]]));if($('#ma'))$('#ma').onclick=()=>mark(M.map(x=>x[0]));
    B().querySelectorAll('[data-cp]').forEach(b=>b.onclick=()=>copy(M[+b.dataset.cp][1]))},

  file(){B().innerHTML=`<div class="panel"><h2>גיבוי והעברה למחשב אחר</h2><p>המערכת, כולל שמות העובדים, נשמרת רק בדפדפן הזה. במחשב אחר, או אחרי ניקוי הדפדפן, היא לא תופיע. לכן כדאי להוריד גיבוי ולשמור אותו במקום מאובטח.</p><div class="row"><button class="btn" id="fd" type="button">הורדת גיבוי</button></div>
     <label class="f">טעינת גיבוי<input id="fu" type="file" accept=".json,application/json"></label><p class="note" id="fm" role="status">הקובץ כולל את כל המוסדות, וטעינה מחליפה את כל מה שיש כאן עכשיו, של כל המוסדות.</p></div><div class="sec panel"><h2>מחיקת המערכת מהדפדפן</h2>${where()?`<p class="note">תימחק רק המערכת שמוצגת כאן: ${esc(where())}.</p>`:''}<div class="row"><button class="btn g" id="fx" type="button" data-ask="${where()?`מערכת השעות שמוצגת כאן, כל הגרסאות: ${esc(where())}`:'כל מערכת השעות מהדפדפן'}">מחיקה</button></div></div>`;
    $('#fd').onclick=async()=>{await window.MosditExport.file({what:'גיבוי מערכת שעות',count:D.versions.reduce((n,v)=>n+v.staff.length,0),name:'מערכת שעות '+iso(new Date())+'.json',type:'application/json',body:JSON.stringify(D)})};
    $('#fu').onchange=async e=>{const f=e.target.files[0];if(!f)return;let d=null,big='';try{d=clean(JSON.parse(await MosditReaders.textOf(f)))}catch(er){big=er.user}if(!d){$('#fm').textContent=big||'זה לא קובץ גיבוי של מערכת שעות. דבר לא השתנה.';return}
      const n=x=>x.versions.reduce((s,v)=>s+v.staff.length,0),same=JSON.stringify(d)===JSON.stringify(D);e.target.value='';if(same){$('#fm').textContent='הגיבוי זהה למה שכבר יש כאן. דבר לא השתנה.';return}
      if(D.versions.some(v=>v.staff.length||v.classes.length)&&!await MosditBookCheck.replace('להחליף את מערכת השעות בגיבוי?',`מספר הגרסאות שיש כאן: ${D.versions.length}, ובגיבוי: ${d.versions.length}. מספר העובדים בכל הגרסאות יחד: ${n(D)} כאן, ${n(d)} בגיבוי. כל מה שיש כאן יימחק, של כל המוסדות.`)){if(m.isConnected&&$('#fm'))$('#fm').textContent='הטעינה בוטלה. דבר לא השתנה.';return}
      if(!m.isConnected)return;D=d;who=null;start();save();draw();toast('הגיבוי נטען')};
    $('#fx').onclick=()=>{who=null;tab='setup';const rest=D.versions.filter(x=>!MosditScope.mine(x)&&x.id!==bare);
      if(rest.length){D.versions=rest;D.cur=rest[0].id;X.store(D);start()}else{D={v:1,cur:'',versions:[]};X.clear();start()}draw()}}
  };
  const copy=x=>window.MosditExport.copy(x,'ההודעה הועתקה');
  /* the chosen body, when there is also something of others */
  const where=()=>MosditScope.split()&&D.versions.some(x=>!MosditScope.mine(x)&&x.id!==bare)?MosditScope.name():'';
  const byClock=p=>+p.table<0||!!p.clock;
  const stage=p=>+p.table<0?'none':(S.tables()[+p.table]||{}).stage||'none';
  const note=(p,r)=>{const x=S.ROLES.find(y=>y.id===r.id),s=stage(p);if(!x||s==='none')return '';return [x.note,x.old.includes(s)?'האחוז ממקור ישן או לא רשמי, לא אומת':''].filter(Boolean).map(y=>`<br><small class="note">${y}</small>`).join('')};
  /* the school role allowance: what the units are worth, and what to check */
  const unitText=r=>{const x=S.schoolPay(r.units);return x?'יחידות, '+ils0(x)+' לחודש':'יחידות. כותבים 2 עד 5'};
  const school=p=>{const has=p.roles.some(r=>r.id==='school'),k=stage(p),L=S.schoolCheck(p.roles,k==='none'||k==='oz'?k:'ofek');
    return has?L.map(w=>`<p class="warnline">${esc(w)}.</p>`).join('')+`<p class="note">תפקיד בית ספרי: הסכום מלא משליש משרה ומעלה, ולא גדל מעל משרה מלאה. הוא לא נכנס לחישוב קרן ההשתלמות. בעוז לתמורה מנהלים וסגנים לא זכאים, ובאופק חדש מנהלים. מכסת היחידות של בית הספר תלויה במספר הכיתות ולא נבדקת כאן. מקורות: ${S.cite('school')}, ${S.cite('schoolsp')}.</p>`:''};
  /* the body of the version, and the versions that belong to no body */
  const bodyBar=()=>{const v=V(),F=D.versions.map(x=>({x,name:`מ-${show(x.from)} עד ${show(x.to)}, ${x.staff.length} עובדים`})),b=$('#tfree');
    b.innerHTML=MosditScope.ownLine(v.id,'הגרסה מ-'+show(v.from),v)+MosditScope.loose(F,['גרסה אחת','גרסאות','מוצגת']);
    MosditScope.own(b,()=>v,()=>{save();start();draw()});
    MosditScope.take(b,F,()=>{D.versions=D.versions.filter(x=>x.id!==bare);bare='';if(!A().some(x=>x.id===D.cur))D.cur=A()[0].id;save();draw()})};
  const head=()=>{const s=$('#tv');const many=!X.org&&MosditScope.bodies(A()).length>1;s.innerHTML=opt(A().map(x=>[x.id,`${many?esc(MosditScope.label(MosditScope.kept(x))||'ללא שיוך')+' · ':''}מ-${show(x.from)} עד ${show(x.to)}${x.draft?' · טיוטה':''}`]),V().id);
    if(!X.org)bodyBar();
    const v=V(),y=MosditCohort.HEB[yearNum(v)]||'';$('#tdl').innerHTML=v.draft?`<p><span class="pill st-pending">טיוטה ל${y}</span> כאן מעדכנים מה שהשתנה מהשנה הקודמת. <a href="#new-year">הפעלה או מחיקה של הטיוטה</a></p>`:isClosed(v)?`<p>השנה הזו נסגרה לעריכה.${X.read?'':' <button class="link" type="button" id="tdo">פתיחה לעריכה</button>'}</p>`:'';
    if(X.org)$('#tdl').innerHTML+=`<p>${v.pub?'<span class="pill st-approved">פורסמה</span> כל מורה שקושר למערכת רואה את השעות שלו בגרסה הזו, אחרי השמירה בשרת.':'<span class="pill st-pending">לא פורסמה</span> המורים עוד לא רואים את הגרסה הזו.'}${X.read?'':` <button class="link" type="button" id="tpb">${v.pub?'ביטול הפרסום':'פרסום למורים'}</button>`}</p>`;
    if($('#tpb'))$('#tpb').onclick=()=>{if(v.pub)delete v.pub;else v.pub=true;save();head();$('#tpb').focus()};
    if($('#tdo'))$('#tdo').onclick=()=>{delete v.lock;save();draw()}};
  /* a closed year is for viewing: choosing whom to see still works */
  const freeze=()=>{if((X.read||isClosed(V()))&&['setup','staff','load','place','gan'].includes(tab))B().querySelectorAll('input,select,button').forEach(x=>{if(!['sw','pw'].includes(x.id))x.disabled=true})};
  const draw=()=>{m.querySelectorAll('[data-tt]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tt===tab));head();const o=B(),b=o.cloneNode(false);o.replaceWith(b);P[tab]();freeze()};
  m.innerHTML=`${X.note?`<p class="note noprint" id="tl" role="status">${X.note}</p>`:''}<div class="fl noprint"><label class="f">גרסה<select id="tv"></select></label></div><div class="noprint" id="tdl"></div><div id="tfree"></div>
   <div class="seg btabs noprint" role="group" aria-label="חלקי המסך">${TABS.filter(x=>!X.org||x[0]!=='file').map(([k,n])=>`<button type="button" data-tt="${k}">${n}</button>`).join('')}</div><div id="tb0"></div><div class="noprint">${X.foot||''}</div>`;
  start();const now=iso(new Date()),wy=MosditScope.schoolYear(),L1=wy?A().filter(v=>yearNum(v)===wy):[],c=inForce(L1.length?L1:A(),now)||L1[L1.length-1];if(c)D.cur=c.id;
  $('#tv').onchange=e=>{D.cur=e.target.value;save();draw()};m.querySelectorAll('[data-tt]').forEach(b=>b.onclick=()=>{tab=b.dataset.tt;draw()});draw();
  return {go(id,to){D.cur=id;tab=to;draw()},find:id=>D.versions.find(x=>x.id===id)}}

/* ---------- screen: the timetable that is kept in this browser ---------- */
function timetable(m,t,H){const L=window.LocalFiles;m.innerHTML=H.topicHead(t)+'<div id="ttb"></div>';
  (async()=>{let user=null,uid='',D=null;try{if(!L||!L.available())throw 0;user=uid=await window.Backend.uid();const d=await L.getNote(user,NOTE);D=d&&clean(d)}catch(e){user=null}
    if(!m.isConnected||!m.querySelector('#ttb'))return;
    /* saves are queued, so an older one never lands after a newer one */
    let q=Promise.resolve();
    const b=board(m.querySelector('#ttb'),t,H,{D:D||{v:1,cur:'',versions:[]},foot:H.topicHist(t),note:user?'שמות העובדים והמערכת נשמרים בדפדפן הזה בלבד, ולא נשלחים לשרת.':L&&L.unread(uid,NOTE)?L.off():'הדפדפן הזה לא מאפשר לשמור. אפשר לעבוד, ולהוריד גיבוי לפני שיוצאים.',
      store(x){if(!user)return;const o=JSON.parse(JSON.stringify(x));q=q.then(()=>L.setNote(user,NOTE,o)).catch(()=>H.toast('השמירה בדפדפן נכשלה. כדאי להוריד גיבוי.'))},
      clear(){q=q.then(()=>user&&L.delNote(user,NOTE)).catch(()=>H.toast('המחיקה נכשלה. נסו שוב'))}});
    /* only the version's id is saved: the timetable itself, with the names, is in this browser */
    H.reopen(m,t,o=>{const v=b.find(o._ver);if(v&&!MosditScope.mine(v))return 'המערכת הזו שייכת לגוף אחר. כדי לראות אותה, בוחרים אותו בראש המסך.';if(!v)return 'מערכת השעות עצמה לא נמצאת בדפדפן הזה. אם יש גיבוי, אפשר לטעון אותו בלשונית „גיבוי”.';
      b.go(v.id,'plan');return 'מוצגת המערכת כפי שהיא עכשיו בדפדפן הזה, גם אם השתנתה מאז השמירה.'})})();
}
Object.assign(window.MosditCalcs,{timetable});
window.MosditTimetable={board,gridOf,TN,DAYS,inForce,slotText,GAN,ganWeek,slotsOf,allotted,leftText,clashes,planOf,clockOf,clockWeek,message,notice,told,lastTold,clean,newData,addStaff,yearOf,yearsOf,nextYear,activate,dropDraft};
})();
