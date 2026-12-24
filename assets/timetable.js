/* timetable.js: the institution's timetable: settings, staff with their roles, placing hours, four views, job planning,
   and messages about changes. Job composition uses the tables of reforms.js, and rules come from staffrules.js.
   Staff names are personal data: this screen keeps everything in this browser only (LocalFiles note), never on the server.
   board() is the timetable itself over any store. The shared, encrypted timetable of an institution uses it too (org-school.js). */
(function(){
"use strict";
const S=window.MosditStaff,NOTE='timetable';
const DAYS=['ראשון','שני','שלישי','רביעי','חמישי','שישי'];
const TYPES=[['front','פרונטלי'],['ind','פרטני'],['stay','שהייה'],['role','תפקיד']],TN=Object.fromEntries(TYPES);
const TABS=[['setup','הגדרות'],['staff','עובדים וגמולים'],['place','שיבוץ'],['views','תצוגות'],['plan','תכנון משרה'],['msg','הודעה על שינוי'],['file','גיבוי']];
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
/* A class with more than one teacher in the same hour (may be on purpose, when a class is split into groups). */
function clashes(v){const by={};slotsOf(v).filter(x=>x.t==='front').forEach(x=>{const k=x.c+'|'+x.d+'|'+x.h;(by[k]=by[k]||[]).push(x)});return Object.values(by).filter(a=>a.length>1)}
function planOf(v,p,num){
  const L=slotsOf(v).filter(x=>x.s===p.id),n=t=>L.filter(x=>x.t===t).length,subj={};
  L.filter(x=>x.t==='front').forEach(x=>{const k=x.b||'בלי מקצוע';subj[k]=(subj[k]||0)+1});
  const bg=(p.bagrut||[]).map(b=>S.bagrut({...b,total:num(b.total),hours:num(b.hours),pupils:num(b.pupils)})),bh=bg.reduce((s,x)=>s+x.hours,0),bp=bg.reduce((s,x)=>s+x.pct,0);
  const roles=p.roles||[],rp=roles.reduce((s,x)=>s+num(x.pct),0),rh=roles.reduce((s,x)=>s+num(x.hours),0);
  const j=S.job({table:+p.table,base:num(p.base),front:n('front'),ind:n('ind'),stay:n('stay'),role:n('role'),bagrut:bh,others:num(p.others)});
  const warn=[],real=roles.filter(x=>x.id!=='mentor').length;
  if(j.over)warn.push(j.cap.hours?`מעל ${j.cap.hours} שעות שבועיות. נדרש אישור חריג`:`מעל היקף משרה של ${Math.round(j.cap.scope*1000)/10}%. נדרש אישור חריג`);
  if(real>2)warn.push('יותר משני תפקידים. תפקיד שלישי דורש אישור של מנהל המחוז');
  if(roles.length&&j.scope!=null&&j.scope<1/3)warn.push('גמול תפקיד מותנה בשליש משרה לפחות');
  if(rh!==n('role'))warn.push(`שעות תפקיד: הוגדרו ${rh}, שובצו ${n('role')}`);
  if(j.need&&n('ind')!==j.need.ind)warn.push(`פרטני: שובצו ${n('ind')}, לפי הטבלה ${j.need.ind}`);
  if(j.need&&n('stay')!==j.need.stay)warn.push(`שהייה: שובצו ${n('stay')}, לפי הטבלה ${j.need.stay}`);
  return {...j,front:n('front'),ind:n('ind'),stay:n('stay'),role:n('role'),subj,bh,bp,rp,rh,pct:rp+bp,warn}}
const slotText=(v,x)=>x.t==='front'?[(v.classes.find(c=>c.id===x.c)||{}).name,x.b].filter(Boolean).join(', '):TN[x.t]+(x.b?', '+x.b:'');
/* What changed for one person between two versions: [{d,h,was,now}] */
function changes(a,b,id){const m=v=>Object.fromEntries((v?slotsOf(v):[]).filter(x=>x.s===id).map(x=>[x.d+'|'+x.h,slotText(v,x)])),A=m(a),B=m(b);
  return [...new Set([...Object.keys(A),...Object.keys(B)])].filter(k=>A[k]!==B[k]).map(k=>{const [d,h]=k.split('|').map(Number);return {d,h,was:A[k]||'',now:B[k]||''}}).sort((x,y)=>x.d-y.d||x.h-y.h)}
function message(a,b,p){
  const ch=changes(a,b,p.id),old=a&&a.staff.some(x=>x.id===p.id);if(!ch.length)return '';
  return [`שלום ${p.name},`,old?`החל מ-${show(b.from)} יש שינוי במערכת השעות שלך:`:`זו מערכת השעות שלך, החל מ-${show(b.from)}:`,
    ...ch.map(c=>`יום ${DAYS[c.d]}, שעה ${c.h}: `+(!old?c.now:c.was&&c.now?`${c.now} (במקום ${c.was})`:c.now?`נוסף ${c.now}`:`בוטל ${c.was}`))].join('\n')}
/* Accept only a file that this screen wrote, field by field. Returns null when it is something else. */
function clean(d){
  const tx=(x,n=80)=>String(x??'').slice(0,n),id=x=>/^[a-z0-9]{1,12}$/.test(x)?x:null,day=x=>/^\d{4}-\d\d-\d\d$/.test(x)?x:'';
  if(!d||d.v!==1||!Array.isArray(d.versions)||!d.versions.length)return null;
  const vs=d.versions.map(v=>{if(!id(v.id)||!Array.isArray(v.hours)||!Array.isArray(v.classes)||!Array.isArray(v.staff))return null;
    const o={id:v.id,from:day(v.from),to:day(v.to),hours:DAYS.map((_,i)=>Math.min(14,Math.max(0,Math.round(+v.hours[i]||0)))),
      classes:v.classes.filter(c=>id(c.id)).map(c=>({id:c.id,name:tx(c.name)})),
      staff:v.staff.filter(p=>id(p.id)).map(p=>({id:p.id,...(/^[0-9a-f-]{36}$/.test(p.card)?{card:p.card}:{}),name:tx(p.name),table:String(Number.isInteger(+p.table)?+p.table:-1),base:tx(p.base,8),others:tx(p.others,8),
        roles:(p.roles||[]).map(r=>({id:tx(r.id,12),name:tx(r.name),pct:tx(r.pct,8),hours:tx(r.hours,8)})),bagrut:(p.bagrut||[]).map(b=>({subj:tx(b.subj),total:tx(b.total,8),taught:tx(b.taught,8),pupils:tx(b.pupils,8),share:tx(b.share,8),hours:tx(b.hours,8)}))})),
      ...MosditScope.kept(v),...(v.draft===true?{draft:true}:{}),...(v.pub===true?{pub:true}:{}),...(day(v.lock)?{lock:v.lock}:{}),slots:{},acts:(v.acts||[]).map(a=>({name:tx(a.name),date:day(a.date),hours:tx(a.hours,8),who:id(a.who)||''}))};
    for(const [k,s] of Object.entries(v.slots||{}))if(/^[a-z0-9]{1,12}\|[0-5]\|\d{1,2}$/.test(k)&&s&&TN[s.t])o.slots[k]={t:s.t,c:id(s.c)||'',b:tx(s.b)};
    return o});
  if(vs.some(x=>!x))return null;return {v:1,cur:vs.some(x=>x.id===d.cur)?d.cur:vs[0].id,versions:vs}}

/* ---------- a new school year (newyear.js) ---------- */
/* the school year, by its ending year, that a version belongs to. A version from August is of the coming year */
const yearNum=v=>{const [y,m]=v.from.split('-').map(Number);return m>=8?y+1:y};
const empty=v=>!v.staff.length&&!v.classes.length;
const isClosed=v=>!!v.lock&&iso(new Date())>=v.lock;
/* key: only the versions of one body (MosditScope.bodyOf). Every body has a year of its own */
const inBody=(v,key)=>key==null||MosditScope.bodyOf(v)===key;
const yearsOf=(D,y)=>MosditScope.bodies(D.versions.filter(v=>!empty(v))).map(key=>({key,...yearOf(D,y,key)}));
function yearOf(D,y,key){const of=k=>D.versions.filter(v=>yearNum(v)===k&&!empty(v)&&inBody(v,key)),now=of(y),d=now.find(v=>v.draft),src=of(y-1).filter(v=>!v.draft).pop();
  return d?{state:'draft',v:d}:now.length?{state:'on',v:now[now.length-1]}:src?{state:'can',v:src}:{state:'none'}}
/* a draft version from 1 September, copied from the last version of the previous year, which stays as it is */
function nextYear(D,y){yearsOf(D,y).filter(x=>x.state==='can').forEach(x=>{const c=JSON.parse(JSON.stringify(x.v));delete c.lock;delete c.pub;
  Object.assign(c,{id:uid(),from:(y-1)+'-09-01',to:y+'-06-30',acts:[],draft:true});D.versions.push(c)});D.versions.sort((a,b)=>a.from<b.from?-1:1)}
function activate(D,y,date){const d=D.versions.filter(v=>v.draft&&yearNum(v)===y);if(!d.length)return;d.forEach(v=>{delete v.draft});const B=MosditScope.bodies(d);D.versions.filter(v=>yearNum(v)===y-1&&B.includes(MosditScope.bodyOf(v))).forEach(v=>{v.lock=date})}
function dropDraft(D,y){const l=D.versions.filter(v=>!(v.draft&&yearNum(v)===y));if(l.length){D.versions=l;if(!l.some(v=>v.id===D.cur))D.cur=l[l.length-1].id}}


/* rows are hours and columns are days; cell(day, hour) gives the inside. hours: how many in each day */
function gridOf(hours,cell){const mx=Math.max(1,...hours),ds=DAYS.map((n,i)=>[n,i]).filter(x=>hours[x[1]]>0);
  return `<div class="scroll"><table class="ttg"><thead><tr><th>שעה</th>${ds.map(x=>`<th>${x[0]}</th>`).join('')}</tr></thead><tbody>${Array.from({length:mx},(_,i)=>i+1).map(h=>`<tr><th>${h}</th>${ds.map(([,d])=>h<=hours[d]?`<td>${cell(d,h)}</td>`:'<td class="off"></td>').join('')}</tr>`).join('')}</tbody></table></div>`}

/* ---------- the timetable itself, in the element m ---------- */
/* X: {D: the data, store(D): after every change, note: where it is kept, foot: under it, clear(): deletes it from the browser.
   org: kept for an institution, so there is no backup file, no summary in the personal file, and a version is published to the
   teachers. read: may not change. cards(): the staff cards of the institution, or null} */
function board(m,t,H,X){
  const {esc,num,nf,toast,saveCalc}=H,$=s=>m.querySelector(s);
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

  const P={
  setup(){const v=V();B().innerHTML=`<div class="panel"><h2>גרסת המערכת</h2><p class="note">המערכת משתנה במהלך השנה. לכל גרסה יש תאריך התחלה וסיום, והגרסאות הקודמות נשמרות.</p>
    <div class="fl"><label class="f">בתוקף מ-<input id="vf" type="date" value="${v.from}"></label><label class="f">עד<input id="vt" type="date" value="${v.to}"></label></div>
    <div class="row"><label class="f">גרסה חדשה מתאריך<input id="vn" type="date"></label><button class="btn g" id="va" type="button">העתקה לגרסה חדשה</button>${A().length>1?'<button class="btn g" id="vd" type="button" data-ask="גרסת המערכת הזו">מחיקה</button>':''}</div><p class="note warnline" id="vw"></p></div>
    <div class="sec panel"><h2>שעות פעילות בכל יום</h2><div class="fl">${DAYS.map((n,i)=>`<label class="f">יום ${n}<input type="number" min="0" max="14" data-hr="${i}" value="${v.hours[i]}"></label>`).join('')}</div></div>
    <div class="sec panel"><h2>כיתות (${v.classes.length})</h2><div class="row"><label class="f">שמות הכיתות, מופרדים בפסיק<input id="cn"></label><button class="btn g" id="ca" type="button">הוספה</button></div>
    <div class="chips">${v.classes.map(c=>`<span class="chip">${esc(c.name)} <button type="button" data-cd="${c.id}" data-ask="${esc(c.name)}" aria-label="הסרת ${esc(c.name)}">×</button></span>`).join('')||'<span class="note">עוד אין כיתות.</span>'}</div></div>
    <div class="sec panel"><h2>פעילות מחוץ לשעות הלימודים</h2><p class="note">מסיבות, אסיפות הורים וכדומה. מופיעה במערכת האישית, ולא נספרת בהיקף המשרה.</p>
    <div class="fl"><label class="f">שם הפעילות<input id="an"></label><label class="f">תאריך<input id="ad" type="date"></label><label class="f">שעות<input id="ah" inputmode="decimal"></label><label class="f">למי<select id="aw"><option value="">כל העובדים</option>${opt(v.staff.map(x=>[x.id,esc(x.name)]))}</select></label></div>
    <div class="row"><button class="btn g" id="aa" type="button">הוספה</button></div>${v.acts.length?`<ul class="vlist">${v.acts.map((a,i)=>`<li>${esc(a.name)}, ${show(a.date)}${num(a.hours)?', '+n2(num(a.hours))+' שעות':''}, ${a.who?esc((v.staff.find(x=>x.id===a.who)||{}).name||''):'כל העובדים'} <button class="link" type="button" data-ax="${i}" data-ask="${esc(a.name)}">הסרה</button></li>`).join('')}</ul>`:''}</div>`;
    const over=()=>{const L1=near(v).filter(x=>x!==v&&x.from<=v.to&&v.from<=x.to);$('#vw').textContent=v.to<v.from?'תאריך הסיום מוקדם מתאריך ההתחלה.':L1.length?'התאריכים חופפים לגרסה אחרת.':''};over();
    $('#vf').onchange=e=>{if(e.target.value){v.from=e.target.value;save();head();over()}};$('#vt').onchange=e=>{if(e.target.value){v.to=e.target.value;save();head();over()}};
    $('#va').onclick=()=>{const d=$('#vn').value;if(!d||d<=v.from){toast('בחרו תאריך אחרי תחילת הגרסה הזו');return}
      const c=JSON.parse(JSON.stringify(v));c.id=uid();c.from=d;delete c.lock;delete c.pub;if(c.to<d)c.to=d;const [y,mo,da]=d.split('-').map(Number);v.to=iso(new Date(y,mo-1,da-1));D.versions.push(c);D.versions.sort((a,b)=>a.from<b.from?-1:1);prev=v.id;D.cur=c.id;save();draw();toast('נוצרה גרסה חדשה')};
    if($('#vd'))$('#vd').onclick=()=>{D.versions=D.versions.filter(x=>x!==v);const l=A();D.cur=l[l.length-1].id;save();draw()};
    B().querySelectorAll('[data-hr]').forEach(i=>i.onchange=()=>{v.hours[+i.dataset.hr]=Math.min(14,Math.max(0,Math.round(num(i.value))));i.value=v.hours[+i.dataset.hr];save()});
    $('#ca').onclick=()=>{const a=$('#cn').value.split(/[,\n]/).map(x=>x.trim().slice(0,80)).filter(x=>x&&!v.classes.some(c=>c.name===x));[...new Set(a)].forEach(x=>v.classes.push({id:uid(),name:x}));if(a.length){save();draw()}};
    B().querySelectorAll('[data-cd]').forEach(b=>b.onclick=()=>{if(Object.values(v.slots).some(x=>x.t==='front'&&x.c===b.dataset.cd)){toast('יש שיבוצים בכיתה הזו. קודם מסירים אותם.');return}v.classes=v.classes.filter(c=>c.id!==b.dataset.cd);save();draw()});
    $('#aa').onclick=()=>{const n=$('#an').value.trim();if(!n||!$('#ad').value){toast('חסרים שם ותאריך');return}v.acts.push({name:n.slice(0,80),date:$('#ad').value,hours:$('#ah').value,who:$('#aw').value});v.acts.sort((a,b)=>a.date<b.date?-1:1);save();draw()};
    B().querySelectorAll('[data-ax]').forEach(b=>b.onclick=()=>{v.acts.splice(+b.dataset.ax,1);save();draw()})},

  staff(){const v=V(),p=person(),T=S.tables();
    B().innerHTML=`<div class="panel"><div class="row"><label class="f">שם העובד<input id="sn" maxlength="80"></label><button class="btn g" id="sa" type="button">הוספת עובד</button>${X.cards?'<button class="btn g" id="sk" type="button">הוספה מכרטיסי העובדים</button>':''}</div><div id="skm" role="status"></div>${p?`<div class="fl">${pick('sw',v.staff,p.id,'עובד')}</div>`:'<p class="note">עוד אין עובדים. עובד מינהלה מוסיפים כ„ללא רפורמה”.</p>'}</div>`+(p?`
    <div class="sec panel"><h2>פרטי המשרה</h2><div class="fl"><label class="f">שם<input data-p="name" maxlength="80" value="${esc(p.name)}"></label><label class="f">רפורמה וגיל<select data-p="table">${opt([['-1','ללא רפורמה'],...T.map((x,i)=>[i,x.name])],p.table)}</select></label>${+p.table<0?`<label class="f">שעות למשרה מלאה<input data-p="base" inputmode="decimal" value="${esc(p.base)}"></label>`:''}<label class="f">היקף משרה במוסדות אחרים, באחוזים<input data-p="others" inputmode="decimal" value="${esc(p.others)}"></label></div>
     <div class="row"><button class="btn g" id="sd" type="button" data-ask="${esc(p.name)} וכל השיבוצים שלו">מחיקה</button></div></div>
    <div class="sec panel"><h2>תפקידים וגמולי תפקיד</h2><div class="scroll"><table class="rt stt"><thead><tr><th>תפקיד</th><th>אחוז גמול</th><th>שעות תפקיד</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${p.roles.map((r,i)=>`<tr><td>${esc(r.name)}${note(p,r)}</td><td><input data-r="${i}" data-k="pct" inputmode="decimal" value="${esc(r.pct)}" aria-label="אחוז גמול, ${esc(r.name)}"></td><td><input data-r="${i}" data-k="hours" inputmode="decimal" value="${esc(r.hours)}" aria-label="שעות תפקיד, ${esc(r.name)}"></td><td><button class="btn g" type="button" data-rx="${i}" data-ask="${esc(r.name)}">הסרה</button></td></tr>`).join('')||'<tr><td colspan="4" class="note">אין תפקידים.</td></tr>'}</tbody></table></div>
     <div class="row"><label class="f">תפקיד<select id="rs">${opt([...S.ROLES.filter(r=>stage(p)==='none'||r[stage(p)]!=null).map(r=>[r.id,r.name]),['other','תפקיד אחר']])}</select></label><label class="f" id="rol" hidden>שם התפקיד<input id="ro" maxlength="80"></label><button class="btn g" id="ra" type="button">הוספת תפקיד</button></div>
     <p class="note">האחוז הוא מהשכר המשולב, ומתמלא לפי הרפורמה של העובד. אפשר לשנות אותו. מקורות: ${S.cite('ofek')}, ${S.cite('oz')}. ${stage(p)==='none'?'<b>לעובד ללא רפורמה האחוז לא מתמלא לבד.</b>':''}</p></div>
    <div class="sec panel"><h2>גמול הכנה לבגרות</h2><div class="scroll"><table class="rt stt"><thead><tr><th>מקצוע</th><th>יח״ל במקצוע</th><th>יח״ל שמכינים</th><th>תלמידים בקבוצה</th><th>חלק בהוראה, %</th><th>שעות לשאלון</th><th class="n">שעות גמול</th><th class="n">אחוז</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${p.bagrut.map((b,i)=>`<tr>${['subj','total','taught','pupils','share','hours'].map((k,j)=>`<td><input data-b="${i}" data-k="${k}" ${j?'inputmode="decimal" style="width:5em"':'maxlength="80"'} value="${esc(b[k])}" aria-label="${['מקצוע','יחידות במקצוע','יחידות שמכינים','תלמידים','חלק בהוראה','שעות לשאלון'][j]}, שורה ${i+1}"></td>`).join('')}<td class="n" data-bh="${i}"></td><td class="n" data-bp="${i}"></td><td><button class="btn g" type="button" data-bx="${i}" data-ask="שורה ${i+1}">הסרה</button></td></tr>`).join('')||'<tr><td colspan="9" class="note">אין הכנה לבגרות.</td></tr>'}</tbody></table></div>
     <div class="row"><button class="btn g" id="ba" type="button">הוספת מקצוע</button></div>
     <p class="note">לפי ${S.cite('bagrut')}: 1, 1.5, 2, 3 או 3.5 שעות ל-1 עד 5 יח״ל, ועוד 2%. קבוצה של 6 עד 9 תלמידים מקבלת חצי, ועד 5 תלמידים רבע. במתמטיקה ובאנגלית הגמול הוא לפי שאלון, ולכן ממלאים „שעות לשאלון”. <b>לא אומת שהטבלה בתוקף גם השנה.</b></p></div>`:'');
    $('#sa').onclick=()=>{const n=$('#sn').value.trim();if(!n)return;const x={id:uid(),name:n,table:'-1',base:'',others:'',roles:[],bagrut:[]};v.staff.push(x);who=x.id;save();draw()};
    /* one entry for each staff card of the institution. The same name may be another person, so a link waits for the user */
    if($('#sk'))$('#sk').onclick=async()=>{const b=$('#sk');b.disabled=true;let L0;try{L0=await X.cards()}catch(e){b.disabled=false;toast(X.heb(e));return}if(!b.isConnected)return;
      const add=c=>v.staff.push({id:uid(),card:c.id,name:c.name.slice(0,80),table:'-1',base:'',others:'',roles:[],bagrut:[]}),same=c=>v.staff.filter(x=>!x.card&&x.name===c.name.slice(0,80));
      const free=L0.filter(c=>!v.staff.some(x=>x.card===c.id)),ask=free.filter(c=>same(c).length),nw=free.filter(c=>!ask.includes(c));nw.forEach(add);if(nw.length)save();draw();
      toast(nw.length?`נוספו ${nw.length} עובדים`:ask.length?'יש עובדים עם אותו שם. צריך לבחור':'כל העובדים כבר כאן');if(!ask.length)return;
      $('#skm').innerHTML=`<h3>אותו שם כבר נמצא במערכת</h3><ul class="vlist">${ask.map((c,i)=>`<li>${esc(c.name)} <button class="btn g" type="button" data-kl="${i}" aria-label="זה אותו עובד: ${esc(c.name)}">זה אותו עובד</button> <button class="btn g" type="button" data-kn="${i}" aria-label="עובד אחר, להוסיף: ${esc(c.name)}">עובד אחר, להוסיף</button></li>`).join('')}</ul>`;
      const end=z=>{save();const li=z.closest('li');li.remove();if(!$('#skm li')){draw();toast('כל ההתאמות נבחרו')}};
      B().querySelectorAll('[data-kl]').forEach(z=>z.onclick=()=>{const c=ask[+z.dataset.kl],x=same(c)[0];if(x)x.card=c.id;end(z)});
      B().querySelectorAll('[data-kn]').forEach(z=>z.onclick=()=>{add(ask[+z.dataset.kn]);end(z)})};
    if(!p)return;who=p.id;$('#sw').onchange=e=>{who=e.target.value;draw()};
    B().querySelectorAll('[data-p]').forEach(i=>i.onchange=()=>{const k=i.dataset.p;if(k==='name'&&!i.value.trim()){i.value=p.name;return}p[k]=i.value.trim();save();if(k!=='others'&&k!=='base')draw()});
    $('#sd').onclick=()=>{v.staff=v.staff.filter(x=>x!==p);for(const k in v.slots)if(k.startsWith(p.id+'|'))delete v.slots[k];v.acts=v.acts.filter(a=>a.who!==p.id);who=null;save();draw()};
    $('#rs').onchange=()=>{$('#rol').hidden=$('#rs').value!=='other'};
    $('#ra').onclick=()=>{const r=S.ROLES.find(x=>x.id===$('#rs').value),n=r?r.name:$('#ro').value.trim();if(!n){toast('חסר שם התפקיד');return}const s=stage(p);p.roles.push({id:r?r.id:'other',name:n,pct:r&&s!=='none'?String(r[s]??''):'',hours:''});save();draw()};
    B().querySelectorAll('[data-r]').forEach(i=>i.onchange=()=>{p.roles[+i.dataset.r][i.dataset.k]=i.value.trim();save()});
    B().querySelectorAll('[data-rx]').forEach(b=>b.onclick=()=>{p.roles.splice(+b.dataset.rx,1);save();draw()});
    const bc=()=>p.bagrut.forEach((b,i)=>{const r=S.bagrut({...b,total:num(b.total),hours:num(b.hours),pupils:num(b.pupils)});$(`[data-bh="${i}"]`).textContent=n2(r.hours);$(`[data-bp="${i}"]`).textContent=n2(r.pct)+'%'});bc();
    $('#ba').onclick=()=>{p.bagrut.push({subj:'',total:'',taught:'',pupils:'',share:'',hours:''});save();draw()};
    B().querySelectorAll('[data-b]').forEach(i=>i.oninput=()=>{p.bagrut[+i.dataset.b][i.dataset.k]=i.value.trim();save();bc()});
    B().querySelectorAll('[data-bx]').forEach(b=>b.onclick=()=>{p.bagrut.splice(+b.dataset.bx,1);save();draw()})},

  place(){const v=V(),p=person();if(need(p,'קודם מוסיפים עובדים, בלשונית „עובדים וגמולים”.'))return;who=p.id;
    if(!v.classes.some(c=>c.id===brush.c))brush.c=(v.classes[0]||{}).id||'';
    const subs=[...new Set(Object.values(v.slots).map(x=>x.b).filter(Boolean))].sort();
    B().innerHTML=`<div class="panel"><div class="fl">${pick('pw',v.staff,p.id,'עובד')}<label class="f">סוג השעה<select id="pt">${opt(TYPES,brush.t)}</select></label>${brush.t==='front'?pick('pc',v.classes,brush.c,'כיתה'):''}<label class="f">${brush.t==='front'?'מקצוע':'פירוט, לא חובה'}<input id="ps" list="psl" maxlength="80" value="${esc(brush.b)}"><datalist id="psl">${subs.map(s=>`<option value="${esc(s)}">`).join('')}</datalist></label></div>
     <p class="note">לוחצים על שעה כדי לשבץ. לחיצה נוספת על אותו שיבוץ מסירה אותו.</p></div><div class="sec" id="pg"></div><div id="pn"></div>`;
    const paint=()=>{const L1=slotsOf(v),mine=L1.filter(x=>x.s===p.id),cl=clashes(v),r=planOf(v,p,num);
      $('#pg').innerHTML=grid(v,(d,h)=>{const x=mine.find(y=>y.d===d&&y.h===h),bad=x&&cl.some(a=>a.some(y=>y.s===p.id&&y.d===d&&y.h===h));
        return `<button type="button" class="cell ${x?'k-'+x.t:''}" data-d="${d}" data-h="${h}" aria-label="יום ${DAYS[d]} שעה ${h}: ${x?esc(slotText(v,x)):'פנוי'}">${x?esc(slotText(v,x)):''}${bad?'<small>יש עוד מורה בכיתה</small>':''}</button>`});
      $('#pn').innerHTML=`<p class="note">שובצו ${r.front} פרונטליות, ${r.ind} פרטניות, ${r.stay} שהייה ו-${r.role} תפקיד.${r.scope!=null?` היקף משרה: ${pc(r.scope)}.`:''}</p>`+(cl.length?`<h2>כיתות עם יותר ממורה אחד באותה שעה</h2><p class="note">תקין כשהכיתה מחולקת לקבוצות.</p><ul class="vlist">${cl.map(a=>`<li>${esc((v.classes.find(c=>c.id===a[0].c)||{}).name)}, יום ${DAYS[a[0].d]} שעה ${a[0].h}: ${a.map(x=>esc(v.staff.find(s=>s.id===x.s).name)).join(', ')}</li>`).join('')}</ul>`:'')};
    paint();
    $('#pg').onclick=e=>{const b=e.target.closest('[data-d]');if(!b)return;const k=[p.id,b.dataset.d,b.dataset.h].join('|'),n={t:brush.t,c:brush.t==='front'?brush.c:'',b:brush.b},o=v.slots[k];
      if(n.t==='front'&&!n.c){toast('קודם מוסיפים כיתות, בלשונית „הגדרות”');return}
      if(o&&o.t===n.t&&o.c===n.c&&o.b===n.b)delete v.slots[k];else v.slots[k]=n;save();paint();$(`[data-d="${b.dataset.d}"][data-h="${b.dataset.h}"]`).focus()};
    $('#pw').onchange=e=>{who=e.target.value;draw()};$('#pt').onchange=e=>{brush.t=e.target.value;brush.b='';draw()};if($('#pc'))$('#pc').onchange=e=>{brush.c=e.target.value};$('#ps').oninput=e=>{brush.b=e.target.value.trim()}},

  views(){const v=V(),K=[['all','כללית: כל הכיתות'],['class','כיתתית'],['inst','מוסדית: כל העובדים'],['person','אישית']];if(need(v.staff.length&&v.classes.length,'צריך לפחות כיתה אחת ועובד אחד.'))return;
    const L0=view.k==='class'?v.classes:view.k==='person'?v.staff:null;if(L0&&!L0.some(x=>x.id===view.id))view.id=L0[0].id;
    const L1=slotsOf(v),name=id=>esc((v.staff.find(x=>x.id===id)||{}).name),ds=DAYS.map((n,i)=>i).filter(i=>v.hours[i]);let body='',title='';
    /* rows are day and hour; one column for each class or staff member */
    const wide=(cols,cell)=>`<div class="scroll"><table class="ttg"><thead><tr><th>יום</th><th>שעה</th>${cols.map(c=>`<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${ds.map(d=>Array.from({length:v.hours[d]},(_,i)=>`<tr class="${i?'':'day'}">${i?'':`<th rowspan="${v.hours[d]}">${DAYS[d]}</th>`}<th>${i+1}</th>${cols.map(c=>`<td>${cell(c,d,i+1)}</td>`).join('')}</tr>`).join('')).join('')}</tbody></table></div>`;
    const at=(f,d,h)=>L1.filter(x=>x.d===d&&x.h===h&&f(x)),cls=x=>`<div class="k-front">${esc(x.b)}${x.b?'<br>':''}<small>${name(x.s)}</small></div>`,mine=x=>`<div class="k-${x.t}">${esc(slotText(v,x))}</div>`;
    if(view.k==='all'){title='מערכת כללית';body=wide(v.classes,(c,d,h)=>at(x=>x.t==='front'&&x.c===c.id,d,h).map(cls).join(''))}
    if(view.k==='inst'){title='מערכת מוסדית';body=wide(v.staff,(c,d,h)=>at(x=>x.s===c.id,d,h).map(mine).join(''))}
    if(view.k==='class'){title='מערכת כיתה '+esc(v.classes.find(x=>x.id===view.id).name);body=grid(v,(d,h)=>at(x=>x.t==='front'&&x.c===view.id,d,h).map(cls).join(''))}
    if(view.k==='person'){const A=v.acts.filter(a=>!a.who||a.who===view.id);title='מערכת אישית: '+name(view.id);body=grid(v,(d,h)=>at(x=>x.s===view.id,d,h).map(mine).join(''))+(A.length?`<h2>פעילות מחוץ לשעות הלימודים</h2><ul class="vlist">${A.map(a=>`<li>${show(a.date)}: ${esc(a.name)}${num(a.hours)?', '+n2(num(a.hours))+' שעות':''}</li>`).join('')}</ul>`:'')}
    B().innerHTML=`<div class="panel noprint"><div class="fl"><label class="f">תצוגה<select id="wk">${opt(K,view.k)}</select></label>${L0?pick('wi',L0,view.id,view.k==='class'?'כיתה':'עובד'):''}</div><div class="row"><button class="btn g" id="wp" type="button">הדפסה</button></div></div><div class="sec ttprint"><h2>${title}</h2><p class="note">בתוקף מ-${show(v.from)} עד ${show(v.to)}</p>${body}</div>`;
    $('#wk').onchange=e=>{view={k:e.target.value,id:''};draw()};if($('#wi'))$('#wi').onchange=e=>{view.id=e.target.value;draw()};$('#wp').onclick=()=>window.MosditExport.print('מערכת שעות',V().staff.length)},

  plan(){const v=V();if(need(v.staff.length,'קודם מוסיפים עובדים, בלשונית „עובדים וגמולים”.'))return;
    const R=v.staff.map(p=>[p,planOf(v,p,num)]),subs={};R.forEach(([,r])=>Object.entries(r.subj).forEach(([k,n])=>{subs[k]=(subs[k]||0)+n}));const sum=k=>R.reduce((s,x)=>s+x[1][k],0);
    B().innerHTML=`<h2>תכנון משרה לכל עובד</h2><div class="scroll"><table class="stt"><thead><tr><th>עובד</th><th>מקצועות</th><th class="n">פרונטלי</th><th class="n">פרטני</th><th class="n">שהייה</th><th class="n">תפקיד</th><th class="n">שעות בגרות</th><th class="n">סה״כ</th><th class="n">היקף משרה</th><th class="n">גמולים</th><th>לבדיקה</th></tr></thead><tbody>${R.map(([p,r])=>`<tr class="${r.over?'ch':''}"><td>${esc(p.name)}</td><td>${Object.entries(r.subj).map(([k,n])=>esc(k)+' '+n).join(', ')||'—'}</td><td class="n">${r.front}</td><td class="n">${r.ind}</td><td class="n">${r.stay}</td><td class="n">${r.role}</td><td class="n">${n2(r.bh)}</td><td class="n">${n2(r.total)}</td><td class="n">${pc(r.scope)}${num(p.others)?`<br><small>${pc(r.all)} כולל אחרים</small>`:''}</td><td class="n">${n2(r.pct)}%</td><td class="chk">${r.warn.map(esc).join('<br>')||(r.scope==null?'חסרות שעות למשרה מלאה':'תקין')}</td></tr>`).join('')}</tbody>
     <tfoot><tr><td colspan="2">סה״כ</td>${['front','ind','stay','role','bh','total'].map(k=>`<td class="n">${n2(sum(k))}</td>`).join('')}<td colspan="3"></td></tr></tfoot></table></div>
     <p class="note">גמולים: אחוזי תפקיד ובגרות יחד. שעות הבגרות נכנסות לסך השעות. בעוז לתמורה הן נחשבות שעות תפקיד פרונטליות, ולכן נוספות להן גם פרטני ושהייה.</p>
     <p class="note">היקף מרבי בלי אישור, לפי ${S.cite('scope')}: ללא רפורמה 140%, עוז לתמורה 131.5%, אופק חדש 42 שעות. מי שיש לו משרה בכמה רפורמות: לבדוק בנוהל. הרכב המשרה: הטבלאות של „היקף משרה וחריגות”.</p>
     <div class="sec"><h2>שעות פרונטליות לפי מקצוע</h2><div class="scroll"><table><thead><tr><th>מקצוע</th><th class="n">שעות</th></tr></thead><tbody>${Object.entries(subs).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`<tr><td>${esc(k)}</td><td class="n">${n}</td></tr>`).join('')||'<tr><td colspan="2" class="note">עוד אין שיבוצים.</td></tr>'}</tbody></table></div></div>
     <div class="sec"><h2>בעלי תפקידים</h2><div class="scroll"><table><thead><tr><th>תפקיד</th><th>עובד</th><th class="n">אחוז</th><th class="n">שעות</th></tr></thead><tbody>${v.staff.flatMap(p=>p.roles.map(r=>`<tr><td>${esc(r.name)}</td><td>${esc(p.name)}</td><td class="n">${n2(num(r.pct))}%</td><td class="n">${n2(num(r.hours))}</td></tr>`)).join('')||'<tr><td colspan="4" class="note">אין תפקידים.</td></tr>'}</tbody></table></div></div>
     ${X.org?'':'<div class="row"><button class="btn" id="ls" type="button">שמירת הסיכום בתיק</button><span class="note">נשמרים סיכומים בלבד, בלי שמות.</span></div>'}`;
    if(!X.org)$('#ls').onclick=()=>saveCalc(t.id,'תכנון משרה · '+show(v.from),n2(sum('total'))+' ש״ש',`${v.staff.length} עובדים · ${v.classes.length} כיתות · ${n2(sum('front'))} פרונטליות · ${R.filter(x=>x[1].over).length} חריגות`,{_ver:v.id})},

  msg(){const v=V(),O=near(v).filter(x=>x!==v&&!x.draft&&x.from<v.from);if(need(v.staff.length,'קודם מוסיפים עובדים, בלשונית „עובדים וגמולים”.'))return;
    if(prev!=='-'&&!O.some(x=>x.id===prev))prev=O.length?O[O.length-1].id:'-';const a=O.find(x=>x.id===prev),M=v.staff.map(p=>[p,message(a,v,p)]).filter(x=>x[1]);
    B().innerHTML=`<div class="panel"><p>נוסח מוכן לכל עובד שהמערכת שלו השתנתה לעומת גרסה קודמת. המערכת לא שולחת את ההודעה: מעתיקים ושולחים.</p><label class="f">השוואה לגרסה<select id="mp">${opt([...O.map(x=>[x.id,'מ-'+show(x.from)]),['-','בלי השוואה, המערכת המלאה']],prev)}</select></label></div>
     ${M.map(([p,x],i)=>`<div class="sec panel"><h2>${esc(p.name)}</h2><pre class="msgt">${esc(x)}</pre><div class="row"><button class="btn g" type="button" data-cp="${i}">העתקה</button></div></div>`).join('')||'<div class="sec empty">אין שינויים לעומת הגרסה שנבחרה.</div>'}`;
    $('#mp').onchange=e=>{prev=e.target.value;draw()};
    B().querySelectorAll('[data-cp]').forEach(b=>b.onclick=()=>copy(M[+b.dataset.cp][1]))},

  file(){B().innerHTML=`<div class="panel"><h2>גיבוי והעברה למחשב אחר</h2><p>המערכת, כולל שמות העובדים, נשמרת רק בדפדפן הזה. במחשב אחר, או אחרי ניקוי הדפדפן, היא לא תופיע. לכן כדאי להוריד גיבוי ולשמור אותו במקום מאובטח.</p><div class="row"><button class="btn" id="fd" type="button">הורדת גיבוי</button></div>
     <label class="f">טעינת גיבוי<input id="fu" type="file" accept=".json,application/json"></label><p class="note" id="fm" role="status">הקובץ כולל את כל המוסדות, וטעינה מחליפה את כל מה שיש כאן עכשיו, של כל המוסדות.</p></div><div class="sec panel"><h2>מחיקת המערכת מהדפדפן</h2>${where()?`<p class="note">תימחק רק המערכת שמוצגת כאן: ${esc(where())}.</p>`:''}<div class="row"><button class="btn g" id="fx" type="button" data-ask="${where()?`מערכת השעות שמוצגת כאן, כל הגרסאות: ${esc(where())}`:'כל מערכת השעות מהדפדפן'}">מחיקה</button></div></div>`;
    $('#fd').onclick=async()=>{await window.MosditExport.file({what:'גיבוי מערכת שעות',count:D.versions.reduce((n,v)=>n+v.staff.length,0),name:'מערכת שעות '+iso(new Date())+'.json',type:'application/json',body:JSON.stringify(D)})};
    $('#fu').onchange=async e=>{const f=e.target.files[0];if(!f)return;let d=null;try{d=clean(JSON.parse(await f.text()))}catch(er){}if(!d){$('#fm').textContent='זה לא קובץ גיבוי של מערכת שעות. דבר לא השתנה.';return}D=d;who=null;start();save();draw();toast('הגיבוי נטען')};
    $('#fx').onclick=()=>{who=null;tab='setup';const rest=D.versions.filter(x=>!MosditScope.mine(x)&&x.id!==bare);
      if(rest.length){D.versions=rest;D.cur=rest[0].id;X.store(D);start()}else{D={v:1,cur:'',versions:[]};X.clear();start()}draw()}}
  };
  const copy=x=>window.MosditExport.copy(x,'ההודעה הועתקה');
  /* the chosen body, when there is also something of others */
  const where=()=>MosditScope.split()&&D.versions.some(x=>!MosditScope.mine(x)&&x.id!==bare)?MosditScope.name():'';
  const stage=p=>+p.table<0?'none':(S.tables()[+p.table]||{}).stage||'none';
  const note=(p,r)=>{const x=S.ROLES.find(y=>y.id===r.id),s=stage(p);if(!x||s==='none')return '';return [x.note,x.old.includes(s)?'האחוז ממקור ישן או לא רשמי, לא אומת':''].filter(Boolean).map(y=>`<br><small class="note">${y}</small>`).join('')};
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
  const freeze=()=>{if((X.read||isClosed(V()))&&['setup','staff','place'].includes(tab))B().querySelectorAll('input,select,button').forEach(x=>{if(!['sw','pw'].includes(x.id))x.disabled=true})};
  const draw=()=>{m.querySelectorAll('[data-tt]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tt===tab));head();const o=B(),b=o.cloneNode(false);o.replaceWith(b);P[tab]();freeze()};
  m.innerHTML=`${X.note?`<p class="note noprint" id="tl" role="status">${X.note}</p>`:''}<div class="fl noprint"><label class="f">גרסה<select id="tv"></select></label></div><div class="noprint" id="tdl"></div><div id="tfree"></div>
   <div class="seg btabs noprint" role="group" aria-label="חלקי המסך">${TABS.filter(x=>!X.org||x[0]!=='file').map(([k,n])=>`<button type="button" data-tt="${k}">${n}</button>`).join('')}</div><div id="tb0"></div><div class="noprint">${X.foot||''}</div>`;
  start();const now=iso(new Date()),wy=MosditScope.schoolYear(),L1=wy?A().filter(v=>yearNum(v)===wy):[],c=(L1.length?L1:A()).find(v=>v.from<=now&&now<=v.to&&!v.draft)||L1[L1.length-1];if(c)D.cur=c.id;
  $('#tv').onchange=e=>{D.cur=e.target.value;save();draw()};m.querySelectorAll('[data-tt]').forEach(b=>b.onclick=()=>{tab=b.dataset.tt;draw()});draw();
  return {go(id,to){D.cur=id;tab=to;draw()},find:id=>D.versions.find(x=>x.id===id)}}

/* ---------- screen: the timetable that is kept in this browser ---------- */
function timetable(m,t,H){const L=window.LocalFiles;m.innerHTML=H.topicHead(t)+'<div id="ttb"></div>';
  (async()=>{let user=null,D=null;try{if(!L||!L.available())throw 0;user=await window.Backend.uid();const d=await L.getNote(user,NOTE);D=d&&clean(d)}catch(e){user=null}
    if(!m.isConnected||!m.querySelector('#ttb'))return;
    /* saves are queued, so an older one never lands after a newer one */
    let q=Promise.resolve();
    const b=board(m.querySelector('#ttb'),t,H,{D:D||{v:1,cur:'',versions:[]},foot:H.topicHist(t),note:user?'שמות העובדים והמערכת נשמרים בדפדפן הזה בלבד, ולא נשלחים לשרת.':'הדפדפן הזה לא מאפשר לשמור. אפשר לעבוד, ולהוריד גיבוי לפני שיוצאים.',
      store(x){if(!user)return;const o=JSON.parse(JSON.stringify(x));q=q.then(()=>L.setNote(user,NOTE,o)).catch(()=>H.toast('השמירה בדפדפן נכשלה. כדאי להוריד גיבוי.'))},
      clear(){q=q.then(()=>user&&L.delNote(user,NOTE)).catch(()=>H.toast('המחיקה נכשלה'))}});
    /* only the version's id is saved: the timetable itself, with the names, is in this browser */
    H.reopen(m,t,o=>{const v=b.find(o._ver);if(v&&!MosditScope.mine(v))return 'המערכת הזו שייכת לגוף אחר. כדי לראות אותה, בוחרים אותו בראש המסך.';if(!v)return 'מערכת השעות עצמה לא נמצאת בדפדפן הזה. אם יש גיבוי, אפשר לטעון אותו בלשונית „גיבוי”.';
      b.go(v.id,'plan');return 'מוצגת המערכת כפי שהיא עכשיו בדפדפן הזה, גם אם השתנתה מאז השמירה.'})})();
}
Object.assign(window.MosditCalcs,{timetable});
window.MosditTimetable={board,gridOf,DAYS,TN,slotText,slotsOf,clashes,planOf,changes,message,clean,newData,yearOf,yearsOf,nextYear,activate,dropDraft};
})();
