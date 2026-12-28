/* students.js: the pupils' list (M-052), its comparison with what the Ministry funds (M-159), and the list of updates to
   report to the Ministry (M-053). No connection to the Ministry's systems: the user downloads and uploads files.
   Pupils are minors: their details are held in memory only, never sent to the server and never written to browser storage.
   Closing the tab or signing out drops them. To keep them, the user saves one file encrypted with a password.
   The documents each pupil handed in are a tab of their own, in student-card.js: marks and dates, never a document.
   Only the fields the comparison needs are kept. Any other column of a file (address, phone, medical) is not read in. */
(function(){
"use strict";
const APP='mosdit-students';
/* the school year chosen in the top bar, when it is one of the years this screen offers */
const startYear=()=>{const n=MosditCohort.schoolYear(new Date()),w=MosditScope.schoolYear();return w&&Math.abs(w-n)<=2?w:n};
const fresh=()=>({list:[],theirs:[],theirName:'',sacal:[],sinst:'',month:'',day:5,level:'',man:{},done:new Set(),year:startYear(),draft:false,next:null,dirty:false,imp:null,need:MosditStudentCard.cleanNeed(),tab:'list'});
let turn=0;   // a number for every change, so that a file being made knows what came after it
const OWN={S:null};   // the list of this screen. The shared list of an institution has one of its own (org-school.js)
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const G=['','א','ב','ג','ד','ה','ו','ז','ח','ט','י','יא','יב','יג','יד'];
const str=(v,n)=>String(v??'').trim().slice(0,n||100);
const plain=v=>str(v).replace(/^(\d+)\.0+$/,'$1');

/* ---------- reading values ---------- */
/* "י1", "י״א 2", "10-1", "1001" (grade and two digits of the parallel class) -> {g,p}; null when it is not a class */
function klass(v){const s=plain(v).replace(/[״׳"'`”“’]/g,'').replace(/^(כיתה|שכבה)\s*/,'').replace(/\s+/g,' ').trim();let m,g=0,p='';
  if(m=s.match(/^(יא|יב|יג|יד|[א-י])[ \-\/.]*(\d{1,2})?$/)){g=G.indexOf(m[1]);p=m[2]||''}
  else if(m=s.match(/^(\d{1,2})[ \-\/.]+(\d{1,2})$/)){g=+m[1];p=m[2]}
  else if(/^\d{3,4}$/.test(s)){g=Math.floor(s/100);p=String(s%100)}
  else if(/^\d{1,2}$/.test(s))g=+s;
  return g>=1&&g<=14?{g,p:+p?String(+p):''}:null}
const label=(g,p)=>g?G[g]+(p||''):'';
const trk=v=>plain(v).replace(/^0+(?=\d)/,'');
/* identity number: 9 digits when valid. A passport is reported as 10 digits starting with 1, or kept as typed when it has letters */
function ident(v){const s=plain(v).replace(/[\s\-]/g,'').toUpperCase();if(!s)return {v:'',kind:'none'};
  if(MosditValidate.israeliId(s))return {v:s.padStart(9,'0'),kind:'id'};
  if(MosditValidate.passport(s))return {v:s,kind:'pass'};
  return {v:s,kind:'bad'}}
/* a birthday typed from a paper form: 5.3.2014, 5/3/14, 050314 or 05032014. '' when it is no day, or has not come yet */
function typedDay(v){const s=String(v??'').trim(),m=/^(\d{1,2})[.\/\- ]+(\d{1,2})[.\/\- ]+(\d{4}|\d{2})$/.exec(s)||/^(\d{2})(\d{2})(\d{4}|\d{2})$/.exec(s);if(!m)return '';
  const y=m[3].length===2?'20'+m[3]:m[3],d=new Date(+y,m[2]-1,+m[1]);return +y>1950&&d.getMonth()===m[2]-1&&d.getDate()===+m[1]&&d<=new Date()?iso(d):''}
const date=(v,H)=>BankBook.day(String(v??'').trim().replace(/[T ]\d{1,2}:.*$/,''),H.xlDate)||'';

/* ---------- list ---------- */
const FIELDS=[['','לא לקלוט'],['id','מספר זהות'],['name','שם מלא'],['last','שם משפחה'],['first','שם פרטי'],['cls','כיתה (עם מקבילה)'],['grade','שכבה'],['par','מקבילה'],['track','מסלול'],['birth','תאריך לידה'],['from','תאריך כניסה'],['to','תאריך עזיבה'],['end','סיום שיבוץ']];
/* titles of schools' lists, and the column names of the Ministry's TALMIDIM file ("ממשקים ממשרד החינוך", 1.4.2019) */
const ALIAS={id:/^((מס(פר)?\.? ?)?(ת\.? ?ז\.?|ת"ז|תז|(תעודת )?זהות|תעודת זהות)( ?(ה?תלמידה?|ילדה?))?|דרכון|ZEHUT_MISPAR|MISPAR_ZEHUT)$/i,
  last:/^(שם )?משפחה|^SHEM_MISHPACHA$/i,first:/^(שם )?פרטי|^SHEM_PRATI$/i,name:/^(שם|שם (ה?תלמידה?|ה?ילדה?|מלא)|ה?תלמידה?)$/,
  grade:/^(שכבה|שכבת (כיתה|גיל)|דרגת כיתה|SHICHVA)$/i,par:/^(מקבילה|(מס(פר)? )?(ה?כיתה ה?)?מקבילה|מס(פר)? כיתה|MAKBILA)$/i,cls:/^(ה?כיתה|כיתת אם|כיתה ומקבילה|סמל כיתה|קוד כיתה)$/,
  track:/^((קוד |סמל )?מסלול|CODE_MASLUL)$/i,birth:/^(ת(אריך|\.)? ?לידה( לועזי)?|TAARICH_LEDA)$/i,
  from:/^(ת(אריך|\.)? ?(כניסה|קליטה|רישום|תחילת (שיבוץ|לימודים)|התחלה)|TAARICH_TCHILAT_SHIBUTZ)$/i,to:/^(ת(אריך|\.)? ?(עזיבה|יציאה)|AZIVA_TAARICH)$/i,end:/^(ת(אריך|\.)? ?(סיום( שיבוץ)?)|TAARICH_SIYUM_SHIBUTZ)$/i};
/* the rows of a file as pupils, by the chosen columns only */
function pupils(rows,at,map,H){return rows.slice(at+1).map(r=>{const o={};map.forEach((k,i)=>{if(k)o[k]=String(r[i]??'').trim()});
    const c=klass(o.cls)||klass(o.grade)||{g:0,p:''},p=c.p||(+plain(o.par)?String(+plain(o.par)):''),ends=[date(o.to,H),date(o.end,H)].filter(Boolean).sort();
    return {id:ident(o.id).v,name:str(o.name||[o.last,o.first].filter(Boolean).join(' ')),g:c.g,p,raw:c.g?'':str(o.cls||o.grade,30),track:trk(o.track),birth:date(o.birth,H),from:date(o.from,H),to:ends[0]||''}})
  .filter(s=>(s.id||s.name)&&!/^(סה["״]?כ|סך הכ)/.test(s.name))}
const inOn=(s,d)=>(!s.from||s.from<=d)&&(!s.to||s.to>d);
const overlap=(a,b)=>(!a.to||!b.from||a.to>b.from)&&(!b.to||!a.from||b.to>a.from);
/* What a file would change in the list, before anything does: {add, fill, diff, same}. A pupil who is already there in the same
   period is known by the number, and by the name and grade when one of the two has no number. An empty field is filled from the
   file; a field that says something else changes only when the user marks the row. o: the pupil in the list, v: the new values */
const WHAT={id:'מספר זהות',name:'שם',track:'מסלול',birth:'תאריך לידה',from:'כניסה',to:'עזיבה'},ltr=v=>/^\d{4}-\d\d-\d\d$/.test(v)?v.split('-').reverse().join('.'):v;
const nm=s=>s.name.replace(/\s+/g,' ').trim();
function merge(list,add){const R={add:[],fill:[],diff:[],same:0},ids=new Map(),names=new Map(),put=(m,k,s)=>{if(k)m.set(k,[...(m.get(k)||[]),s])};
  list.forEach(s=>{put(ids,s.id,s);put(names,nm(s),s)});
  for(const s of add){const like=(names.get(nm(s))||[]).filter(x=>(!s.id||!x.id)&&overlap(x,s)),near=like.filter(x=>!s.g||!x.g||x.g===s.g);
    const o=s.id&&(ids.get(s.id)||[]).find(x=>overlap(x,s))||(near.length===1?near[0]:null);
    if(!o){if(like.length)R.diff.push({s,why:near.length?'יש ברשימה כמה תלמידים בשם הזה. ייווסף תלמיד נוסף':`יש כבר תלמיד בשם הזה בכיתה ${like.map(x=>label(x.g,x.p)).join(', ')}. ייווסף תלמיד נוסף`});else R.add.push(s);continue}
    const v={},over=[];for(const k of Object.keys(WHAT))if(s[k]&&s[k]!==o[k]){v[k]=s[k];if(o[k])over.push(`${WHAT[k]}: ${ltr(o[k])} ← ${ltr(s[k])}`)}
    if(s.g&&(s.g!==o.g||(s.p&&s.p!==o.p))){Object.assign(v,{g:s.g,p:s.p,raw:''});if(o.g&&(o.g!==s.g||o.p))over.push(`כיתה: ${label(o.g,o.p)} ← ${label(s.g,s.p)}`)}
    if(over.length)R.diff.push({o,v,s,why:over.join(', ')});else if(Object.keys(v).length)R.fill.push({o,v});else R.same++}
  return R}
/* marked: the rows of R.diff that the user chose */
function bring(list,R,marked){const L=[...R.fill,...marked.filter(x=>x.o)],nw=[...R.add,...marked.filter(x=>!x.o).map(x=>x.s)];
  L.forEach(x=>Object.assign(x.o,x.v));nw.forEach(s=>list.push({...s,key:uid()}));return {nw:nw.length,up:L.length}}
/* signed up for the school year after `year`: the class that is written is already the class of that year */
const coming=(s,year)=>!!s.from&&s.from>=year+'-09-01';
/* what may stop the Ministry from accepting or funding each pupil: {key:{errors,warns}} */
function check(list,year){const by={},out={};list.forEach(s=>{if(s.id)(by[s.id]=by[s.id]||[]).push(s)});
  for(const s of list){const e=[],w=[],i=ident(s.id);
    if(i.kind==='none')e.push('חסר מספר זהות');else if(i.kind==='bad')e.push('מספר זהות לא תקין');else if(i.kind==='pass')w.push('רשום לפי דרכון');
    if(s.id&&by[s.id].some(x=>x!==s&&overlap(x,s)))e.push('מופיע פעמיים');
    if(!s.g)e.push(s.raw?'הכיתה לא מזוהה: '+s.raw:'חסרה כיתה');
    if(!s.name)w.push('חסר שם');
    if(s.from&&s.to&&s.to<s.from)e.push('תאריך העזיבה לפני הכניסה');
    if(s.g&&s.birth){const d=MosditCohort.birthYear(coming(s,year)?+year+1:year,s.g+2)-s.birth.slice(0,4);if(d)w.push(`${d>0?'מבוגר':'צעיר'} ב${Math.abs(d)===1?'שנה':'-'+Math.abs(d)+' שנים'} מהשנתון של השכבה`)}
    out[s.key]={errors:e,warns:w}}
  return out}

/* ---------- comparison with the funding ---------- */
const LEVELS=[['track','כיתה ומסלול'],['class','כיתה'],['grade','שכבה']];
const keyOf=(g,p,t,lv)=>lv==='grade'?String(g):lv==='class'?g+'|'+p:g+'|'+p+'|'+t;
/* By class when both sides have the parallel class, otherwise by grade. Never by track unless the user asks: the
   Ministry moves pupils over the quota of a major from track 1 to 9, and that is not a missing pupil */
function autoLevel(list,fund){const c=fund.map(f=>klass(f.cls)).filter(Boolean),on=list.filter(s=>s.g);
  return on.some(s=>!s.p)||c.some(x=>!x.p)?'grade':'class'}
/* The Ministry funds some pupils of a class (track 7) under a parallel class higher by 50: 1253 is 12-3, not another class.
   A school that has such a class in its own list keeps it */
const real=(g,p,own)=>+p>50&&!own.has(g+'|'+p)?String(+p-50):p;
/* list: pupils, fund: SACAL rows of one month, day: yyyy-mm-dd, man: {key:{n,rate}} typed by the user.
   A gap is worth its number of pupils times the monthly amount per pupil in that class, as the Ministry's file has it */
function gaps(list,fund,day,lv,man){const by={},row=(g,p,t)=>{const k=keyOf(g,p,t,lv);return by[k]=by[k]||{k,g,p:lv==='grade'?'':p,t:lv==='track'?t:'',have:0,st:0,sum:0,file:false}};
  /* someone listed twice counts once */
  const seen=new Set(),own=new Set(list.map(s=>s.g+'|'+s.p));let odd=0;for(const s of list)if(inOn(s,day)&&!(s.id&&seen.has(s.id))){seen.add(s.id);if(s.g)row(s.g,s.p,s.track).have++;else odd++}
  const bad=[];for(const f of fund){const c=klass(f.cls);if(!c){bad.push(f.cls);continue}const r=row(c.g,real(c.g,c.p,own),trk(f.trk));r.st+=f.st;r.sum+=f.sum||f.st*f.h*f.cost;r.file=true}
  const o={rows:[],low:fund.reduce((n,f)=>n+(trk(f.trk)==='9'?f.st:0),0),have:0,st:0,miss:0,over:0,missN:0,overN:0,unknown:0,odd,bad};
  for(const r of Object.values(by)){const m=man[r.k]||{};
    if(!fund.length&&m.n!=null)r.st=m.n;r.known=fund.length>0||m.n!=null;
    r.rate=r.st&&r.sum?r.sum/r.st:m.rate||0;r.d=r.known?Math.round((r.have-r.st)*100)/100:0;r.val=r.d*r.rate;
    o.have+=r.have;o.st+=r.st;if(r.d>0){o.missN+=r.d;o.miss+=r.val}else if(r.d<0){o.overN-=r.d;o.over-=r.val}
    if(r.d&&!r.rate)o.unknown++;o.rows.push(r)}
  o.rows.sort((a,b)=>a.g-b.g||a.p-b.p||String(a.t).localeCompare(b.t,'he',{numeric:true}));return o}
const dayOf=(mo,d)=>{const [m,y]=mo.split('/').map(Number),last=new Date(y,m,0).getDate();return iso(new Date(y,m-1,Math.min(d,last)))};

/* ---------- comparison with the Ministry's list ---------- */
/* what to update there so that it matches the institution's list on the given day */
function diff(mine,theirs,day){const o={add:[],leave:[],move:[],nomatch:[],same:0},there=new Map(),here=new Set();
  theirs.filter(s=>s.id&&inOn(s,day)).forEach(s=>there.set(s.id,s));
  for(const s of mine){if(!inOn(s,day))continue;if(ident(s.id).kind==='none'||ident(s.id).kind==='bad'){o.nomatch.push(s);continue}
    if(here.has(s.id))continue;here.add(s.id);const t=there.get(s.id);if(!t){o.add.push(s);continue}
    const ch=[];if(s.g&&(s.g!==t.g||(s.p&&t.p&&s.p!==t.p)))ch.push(`כיתה: ${label(t.g,t.p)||'אין'} ← ${label(s.g,s.p)}`);
    if(s.track&&t.track&&s.track!==t.track)ch.push(`מסלול: ${t.track} ← ${s.track}`);
    if(ch.length)o.move.push({s,t,ch});else o.same++}
  for(const [id,t] of there)if(!here.has(id)){const s=mine.find(x=>x.id===id);o.leave.push({s:t,to:s&&s.to?s.to:''})}
  return o}

/* ---------- the next school year (M-157) ---------- */
const ACTS=[['new','נרשם לשנה הבאה'],['up','עולה כיתה'],['stay','נשאר בשכבה'],['done','סיים'],['left','עזב']];
const IN2=new Set(['new','up','stay']);   // who is on the next year's list
/* list: the pupils of the school year that ends in `year`; top: the highest grade of the school; by: {key:{act,p}} what the
   user decided. The list itself is not changed. A pupil who left before 15 June has left; a later date is the normal end of the
   placement, as the Ministry's files have it. Who signed up for the next year keeps the class and the day that were written. The track is not copied: it is checked against the new year's funding file */
function promote(list,year,top,by={}){const o={rows:[],list:[],n:{new:0,up:0,stay:0,done:0,left:0,fix:0}},cut=year+'-06-15',from=year+'-09-01';
  for(const s of list){const d=by[s.key]||{},auto=s.to&&s.to<cut?'left':!s.g?'fix':coming(s,year)?'new':s.g>=top?'done':'up';let act=d.act||auto;if(IN2.has(act)&&!s.g)act='fix';
    const g=act==='up'?Math.min(14,s.g+1):s.g,p=d.p??s.p;o.n[act]++;o.rows.push({s,act,g,p});
    if(IN2.has(act))o.list.push({key:uid(),id:s.id,name:s.name,g,p,raw:'',track:'',birth:s.birth,from:act==='new'?s.from:from,to:'',docs:MosditStudentCard.lasting(s.docs)})}
  return o}

/* ---------- files out ---------- */
/* a value that starts like a formula is kept as text when the file is opened in Excel */
/* every list that leaves here is numbered and recorded (exports.js) */
const csvOut=(what,count,name,rows)=>MosditExport.file({what,count,name:name+'.xlsx',table:rows});
const TPL=['מספר זהות','שם משפחה','שם פרטי','כיתה','מסלול','תאריך לידה','תאריך כניסה','תאריך עזיבה'];
/* a saved file is input like any other: only known fields come in, as text */
function load(o){const s=fresh(),d=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)?v:'';
  for(const x of (Array.isArray(o.list)?o.list:[]).slice(0,20000)){const g=+x.g;s.list.push({key:uid(),id:ident(x.id).v,name:str(x.name),g:g>=1&&g<=14?Math.round(g):0,p:+x.p?String(+x.p):'',raw:str(x.raw,30),track:str(x.track,10),birth:d(x.birth),from:d(x.from),to:d(x.to),docs:MosditStudentCard.clean(x.docs)})}
  if(MosditCohort.HEB[o.year])s.year=+o.year;s.draft=o.draft===true;s.need=MosditStudentCard.cleanNeed(o.need);return Object.assign(s,MosditScope.kept(o))}

/* ---------- screen ---------- */
const TABS=[['list','המצבת'],['fund','מול התקצוב'],['track','שווי מעבר מסלול'],['report','הכנה לדיווח'],['cards','כרטיסים ומסמכים'],['office','אישורים ורשימות'],['next','השנה הבאה']];
const SHOW=300;
const students=(m,t,H)=>{if(!OWN.S)OWN.S=fresh();board(m,t,H,OWN)};
/* X: {S: what is shown}. For the list that an institution shares, also {org: true, head: what is above, touch(): after every change,
   next(year, list): saves the list of the next year}. That list is of one year, is saved to the server and not to a file, and has
   no marks of documents: whether a pupil handed in a health declaration does not leave this browser */
function board(m,t,H,X){
  const {esc,num,nf,nf0,ils,ils0,toast,topicHead,readFile,sacalRows}=H;let S=X.S;const put=v=>{S=X.S=v};
  let edit=null,fast=false,last={g:'',p:'',track:'',from:''},filter={q:'',c:'',bad:false};
  m.innerHTML=(X.org?X.head:topicHead(t)+`<p class="note">פרטי התלמידים נמצאים בזיכרון של הדף בלבד. הם לא נשלחים לשרת ולא נשמרים בדפדפן, ונמחקים בסגירת הדף או ביציאה מהמערכת. כדי להמשיך בפעם אחרת, שמרו קובץ מוצפן בלשונית הראשונה.</p>`)+`
   <div class="seg btabs" role="group" aria-label="חלקי המסך">${TABS.filter(x=>!X.org||x[0]!=='cards').map(([k,n])=>`<button type="button" data-st="${k}">${n}</button>`).join('')}</div><div id="sbody"></div>`;
  const go=k=>{S.tab=k;m.querySelectorAll('[data-st]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.st===k));const o=m.querySelector('#sbody'),b=o.cloneNode(false);o.replaceWith(b);({list,fund,track,report,cards,office,next})[k](b)};
  const touch=()=>{if(X.org)X.touch();else S.dirty=++turn};
  const notes=c=>c.errors.map(x=>`<div><b>לתקן:</b> ${esc(x)}</div>`).join('')+c.warns.map(x=>`<div class="note">לבדוק: ${esc(x)}</div>`).join('')||'תקין';
  const dt=d=>d?d.split('-').reverse().join('.'):'';
  const years=()=>Object.keys(MosditCohort.HEB).filter(y=>Math.abs(y-MosditCohort.schoolYear(new Date()))<=2).map(y=>`<option value="${y}" ${+y===S.year?'selected':''}>${MosditCohort.HEB[y]}</option>`).join('');
  /* reads a file and shows which column is which, before anything is taken from it */
  function preview(el,done,verb,into){const I=S.imp,to=into?MosditIntake.dest({x:S}):{html:'',stop:false},wide=Math.max(...I.rows.slice(0,20).map(r=>r.length),0);while(I.map.length<wide)I.map.push('');
    const P=pupils(I.rows,I.at,I.map,H),ok=I.map.includes('id')||I.map.includes('name')||I.map.includes('last'),R=into&&ok&&!to.stop&&S.list.length?merge(S.list,P):null;
    el.innerHTML=`${to.html}<h3>${I.at<0?'הכותרות לא זוהו. בחרו מה יש בכל עמודה':'העמודות שזוהו'}</h3><div class="scroll"><table><thead><tr>${I.map.map((k,i)=>`<th><select data-ic="${i}" aria-label="תוכן עמודה ${i+1}">${FIELDS.map(([v,n])=>`<option value="${v}" ${v===k?'selected':''}>${n}</option>`).join('')}</select></th>`).join('')}</tr></thead><tbody>${I.rows.slice(Math.max(0,I.at),Math.max(0,I.at)+4).map((r,x)=>[r,Math.max(0,I.at)+x]).map(([r,ri])=>`<tr>${I.map.map((k,i)=>`<td>${esc(r[i]??'')}${k==='id'&&ri>I.at?MosditValidate.badge('person',plain(r[i])):''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p>${nf0.format(P.length)} תלמידים. עמודה שמסומנת „לא לקלוט” לא נכנסת למערכת.</p>${R?`<p>חדשים: <b>${nf0.format(R.add.length)}</b>.${R.same?` כבר ברשימה בלי שינוי, ולא ייכנסו שוב: ${nf0.format(R.same)}.`:''}${R.fill.length?` פרטים חסרים יושלמו ל-${nf0.format(R.fill.length)} תלמידים.`:''}</p>${R.diff.length?`<h3>שונה ממה שכבר ברשימה: ${nf0.format(R.diff.length)}</h3><p>השורות האלה לא ישתנו, אלא אם תסמנו אותן.</p><div class="scroll"><table><thead><tr><th><label class="check"><input type="checkbox" id="ida"><span class="vh">לסמן הכול</span></label></th><th>שם</th><th>כיתה</th><th>מה ישתנה</th></tr></thead><tbody>${R.diff.map((x,i)=>`<tr><td><input type="checkbox" data-idx="${i}" aria-label="${esc(x.s.name||x.s.id)}: ${esc(x.why)}"></td><td>${esc(x.s.name||x.o&&x.o.name||x.s.id)}</td><td>${esc(label(x.s.g,x.s.p))}</td><td>${esc(x.why)}</td></tr>`).join('')}</tbody></table></div>`:''}`:''}<div class="row"><button class="btn" type="button" id="iy" ${P.length&&ok&&!to.stop?'':'disabled'}>${verb}</button><button class="btn g" type="button" id="in">ביטול</button></div>`;
    el.querySelectorAll('[data-ic]').forEach(s=>s.onchange=()=>{const v=s.value;if(v)I.map=I.map.map(x=>x===v?'':x);I.map[+s.dataset.ic]=v;preview(el,done,verb,into)});
    el.querySelector('#in').onclick=()=>{S.imp=null;el.innerHTML=''};
    const picks=[...el.querySelectorAll('[data-idx]')],marked=()=>picks.filter(x=>x.checked).map(x=>R.diff[+x.dataset.idx]),yes=el.querySelector('#iy'),count=()=>{if(R)yes.disabled=!(R.add.length+R.fill.length+marked().length)};count();
    const all=el.querySelector('#ida');picks.forEach(x=>x.onchange=()=>{all.checked=picks.every(y=>y.checked);count()});if(all)all.onchange=()=>{picks.forEach(x=>{x.checked=all.checked});count()};
    yes.onclick=()=>{S.imp=null;done(P,R||{add:P,fill:[],diff:[]},marked())}}
  const choose=(input,el,done,verb,into)=>{input.onchange=async()=>{const f=input.files[0];if(!f)return;input.value='';
    try{const rows=await readFile(f,1e4,{fits:r=>MosditPayments.detect(r,ALIAS,'id').at>=0||MosditPayments.detect(r,ALIAS,'name').at>=0});if(!m.isConnected||!el.isConnected)return;S.imp={rows,name:f.name,...MosditPayments.detect(rows,ALIAS,'id')};preview(el,done,verb,into)}catch(er){el.textContent=er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.'}}};

  function list(b){const $=s=>b.querySelector(s),e=edit||{...last,id:'',name:'',birth:'',to:''},C=check(S.list,S.year),bad=S.list.filter(s=>C[s.key].errors.length).length,now=iso(new Date());
    const on=S.list.filter(s=>inOn(s,now)),cls={};on.forEach(s=>{const k=label(s.g,s.p)||'בלי כיתה';cls[k]=cls[k]||{n:0,o:s.g*100+ +(s.p||0)};cls[k].n++});const names=Object.keys(cls).sort((x,y)=>cls[x].o-cls[y].o);
    const F={id:`<label class="f">מספר זהות או דרכון<input data-s="id" data-check="person" dir="ltr" maxlength="15" autocomplete="off" value="${esc(e.id)}"></label>`,
      name:`<label class="f">שם משפחה ושם פרטי<input data-s="name" maxlength="100" autocomplete="off" value="${esc(e.name)}"></label>`,
      g:`<label class="f">שכבה<select data-s="g"><option value="">בחירה</option>${G.slice(1).map((g,i)=>`<option value="${i+1}" ${+e.g===i+1?'selected':''}>${g}</option>`).join('')}</select></label>`,
      p:`<label class="f">מקבילה<input data-s="p" inputmode="numeric" dir="ltr" maxlength="2" autocomplete="off" value="${esc(e.p)}"></label>`,
      track:`<label class="f">מסלול (לא חובה)<input data-s="track" dir="ltr" maxlength="10" autocomplete="off" value="${esc(e.track)}"></label>`,
      birth:`<label class="f">תאריך לידה (לא חובה)<input data-s="birth" type="date" value="${esc(e.birth)}"></label>`,
      from:`<label class="f">תאריך כניסה (לא חובה)<input data-s="from" type="date" value="${esc(e.from)}"></label>`,
      to:`<label class="f">תאריך עזיבה<input data-s="to" type="date" value="${esc(e.to)}"></label>`};
    b.innerHTML=(S.draft?`<div class="panel"><p><span class="pill st-pending">טיוטה ל${MosditCohort.HEB[S.year]}</span> המסלול לא הועתק. חסר מסלול ל-${nf0.format(S.list.filter(s=>!s.track).length)} תלמידים, וצריך לבדוק אותו מול קובץ SACAL של השנה החדשה.</p>${MosditNewYear.licensed(S.year)?'':`<p>${MosditNewYear.why(S.year)}, ולכן אי אפשר עדיין להפעיל את השנה.</p>`}<div class="row"><button class="btn g" type="button" id="sdo" ${MosditNewYear.licensed(S.year)?'':'disabled'}>הפעלת ${MosditCohort.HEB[S.year]}</button></div></div>`:'')+`<div class="calc${S.draft?' sec':''}"><div class="panel"><form id="sf" novalidate><h2>${edit?'עריכת תלמיד':'הוספת תלמיד'}</h2>${edit?'':`<label class="check"><input type="checkbox" id="sq" ${fast?'checked':''}> הקלדה מטפסים שההורים מילאו</label>`}
       ${fast&&!edit?`<div role="group" aria-label="פרטים שנשארים לכל הטפסים"><p class="note">הרשימה היא של ${MosditCohort.HEB[S.year]}.${!S.draft&&MosditCohort.HEB[S.year+1]?` טופס של ${MosditCohort.HEB[S.year+1]}: בוחרים את הכיתה של ${MosditCohort.HEB[S.year+1]} וכותבים תאריך כניסה מ-1.9.${S.year}. בלשונית „השנה הבאה” התלמיד יישאר בכיתה הזו.`:''}</p><p class="note">נשאר לכל הטפסים, עד שמשנים:</p><div class="fl">${F.g+F.p+F.track+F.from}</div></div><div class="fl sec">${F.id+F.name}<label class="f">תאריך לידה (לא חובה)<input data-s="birth" inputmode="numeric" dir="ltr" maxlength="12" autocomplete="off" placeholder="למשל 05.03.2014"></label></div>
       <p class="note">Enter עובר לשדה הבא, ואחרי תאריך הלידה מוסיף את התלמיד. את התאריך אפשר לכתוב גם בלי נקודות: 05032014.</p>`
       :'<div class="fl">'+F.id+F.name+F.g+F.p+F.track+F.birth+F.from+F.to+`</div>
       <p class="note">אחרי הוספה, השכבה, המקבילה, המסלול ותאריך הכניסה נשארים לתלמיד הבא.</p>`}<p id="sfm" role="status"></p>
       <div class="row"><button class="btn" type="submit">${edit?'שמירת השינוי':'הוספה לרשימה'}</button>${edit?'<button class="btn g" type="button" id="sfc">ביטול</button>':'<button class="btn g" type="button" id="sfp">טופס ריק להורים, להדפסה</button>'}</div></form></div>
      <div class="res"><div class="lab">תלמידים לומדים היום</div><div class="big">${nf0.format(on.length)}</div><dl><dt>כל הרשומים ברשימה</dt><dd>${nf0.format(S.list.length)}</dd><dt>עם פרט לתיקון</dt><dd>${nf0.format(bad)}</dd><dt>כיתות</dt><dd>${names.length}</dd></dl></div></div>
     <div class="sec panel tbi"><h2>קליטה מאקסל או CSV</h2><label class="f">קובץ<input id="sx" type="file" accept=".xlsx,.xls,.csv,text/csv"></label>
      <p class="note">אפשר לקלוט את הרשימה של המוסד או קובץ תלמידים ממשרד החינוך. תלמיד שכבר ברשימה לא נוסף שוב. פרט חסר מושלם, ופרט ששונה מהרשום משתנה רק אם מסמנים אותו. כתובות, טלפונים ומידע רפואי לא נקלטים.</p><div class="row"><button class="btn g" type="button" id="st">הורדת קובץ ריק למילוי</button></div><div id="sxr"></div></div>
     <div class="sec"><h2>הרשימה</h2><div class="fl">${X.org?'':`<label class="f">שנת לימודים<select id="sy">${years()}</select></label>`}<label class="f">כיתה<select id="fc"><option value="">כל הכיתות</option>${names.map(n=>`<option value="${esc(n)}" ${n===filter.c?'selected':''}>${esc(n)} (${cls[n].n})</option>`).join('')}</select></label><label class="f">חיפוש לפי שם או מספר<input id="fq" value="${esc(filter.q)}" autocomplete="off"></label><label class="check" style="align-self:end"><input type="checkbox" id="fb" ${filter.bad?'checked':''}> רק מי שיש אצלו מה לתקן או לבדוק</label></div><div id="sl" class="sec"></div></div>
     ${X.org?'':`<div class="sec panel"><h2>שמירה ופתיחה של קובץ מוצפן</h2><p class="note">הקובץ כולל את רשימת התלמידים, ומוצפן בסיסמה שתבחרו. בלי הסיסמה אי אפשר לפתוח אותו, גם לא אנחנו.</p>
      <div class="fl"><label class="f">סיסמה לקובץ (לפחות 10 תווים)<input id="ep" type="password" autocomplete="new-password" dir="ltr"></label><label class="f">הסיסמה שוב, לשמירה<input id="ep2" type="password" autocomplete="new-password" dir="ltr"></label><label class="f">קובץ לפתיחה<input id="ef" type="file" accept=".mosdit"></label></div>
      <div class="row"><button class="btn" type="button" id="es">שמירת קובץ מוצפן</button><button class="btn g" type="button" id="eo">פתיחת הקובץ</button>${S.list.length?'<button class="btn g" type="button" id="ex" data-ask="כל הרשימה מהדף">ניקוי הרשימה מהדף</button>':''}</div><p id="em" role="status"></p></div>`}`;
    const draw=()=>{const q=filter.q.trim(),L=S.list.filter(s=>(!q||s.name.includes(q)||s.id.includes(q))&&(!filter.c||(label(s.g,s.p)||'בלי כיתה')===filter.c)&&(!filter.bad||C[s.key].errors.length||C[s.key].warns.length));
      $('#sl').innerHTML=L.length?`<div class="scroll"><table><thead><tr><th>מספר זהות</th><th>שם</th><th>כיתה</th><th>מסלול</th><th>לידה</th><th>כניסה</th><th>עזיבה</th><th>בדיקה</th><th><span class="vh">פעולות</span></th></tr></thead>${MosditExport.cut('tbody',L,SHOW,s=>`<tr class="${C[s.key].errors.length?'ch':''}"><td class="n">${esc(s.id)}${MosditValidate.badge('person',s.id)}</td><td>${esc(s.name)}</td><td>${esc(label(s.g,s.p)||s.raw)}</td><td>${esc(s.track)}</td><td>${dt(s.birth)}</td><td>${dt(s.from)}</td><td>${dt(s.to)}</td><td>${notes(C[s.key])}</td><td style="white-space:nowrap"><button class="btn g" type="button" data-e="${s.key}" aria-label="עריכה: ${esc(s.name)}">עריכה</button> <button class="btn g" type="button" data-d="${s.key}" data-ask="${esc(s.name)}" aria-label="מחיקה: ${esc(s.name)}">מחיקה</button></td></tr>`)}</table></div>${L.length>SHOW?`<p class="note" data-short>מוצגים ${SHOW} מתוך ${nf0.format(L.length)}. אפשר לסנן לפי כיתה או לחפש.</p>`:''}`:`<div class="empty">${S.list.length?'אין תלמידים שמתאימים לסינון.':'עוד אין תלמידים ברשימה.'}</div>`;
      $('#sl').querySelectorAll('[data-e]').forEach(x=>x.onclick=()=>{edit=S.list.find(s=>s.key===x.dataset.e);go('list');m.querySelector('#sbody [data-s=id]').focus()});
      $('#sl').querySelectorAll('[data-d]').forEach(x=>x.onclick=()=>{S.list=S.list.filter(s=>s.key!==x.dataset.d);if(edit&&edit.key===x.dataset.d)edit=null;touch();go('list')})};
    draw();
    if($('#sdo'))$('#sdo').onclick=()=>{if(!MosditNewYear.licensed(S.year))return;S.draft=false;touch();toast('השנה הופעלה. שמרו שוב את הקובץ המוצפן');go('list')};
    let wait=0;$('#fq').oninput=ev=>{filter.q=ev.target.value;clearTimeout(wait);wait=setTimeout(()=>{if(ev.target.isConnected)draw()},150)};   // the table is drawn when the typing stops
    $('#fc').onchange=ev=>{filter.c=ev.target.value;draw()};$('#fb').onchange=ev=>{filter.bad=ev.target.checked;draw()};if(!X.org)$('#sy').onchange=ev=>{S.year=+ev.target.value;go('list')};
    const say=(x,k)=>{$('#sfm').textContent=x;if(k)$(`[data-s=${k}]`).focus()},twice=(i,k,o)=>i.v&&S.list.some(x=>x.key!==k&&x.id===i.v&&overlap(x,o)),BAD='מספר הזהות לא תקין. כדאי לבדוק מול הספח.',TWICE='התלמיד כבר ברשימה. אפשר לערוך אותו שם.';
    if($('#sq'))$('#sq').onchange=ev=>{b.querySelectorAll('[data-s]').forEach(i=>{if(i.dataset.s in last)last[i.dataset.s]=i.value.trim()});fast=ev.target.checked;go('list');m.querySelector('#sq').focus()};
    /* a pile of forms, without the mouse: a wrong number stops here, before the rest is typed */
    if(fast&&!edit)[['id','name'],['name','birth']].forEach(([k,to])=>$(`[data-s=${k}]`).onkeydown=ev=>{if(ev.key!=='Enter'||ev.isComposing)return;ev.preventDefault();
      if(k==='id'){const i=ident(ev.target.value);if(i.kind==='bad')return say(BAD);if(twice(i,'',{from:$('[data-s=from]').value,to:''}))return say(TWICE)}say('',to)});
    $('#sf').onsubmit=ev=>{ev.preventDefault();const v={to:''};b.querySelectorAll('[data-s]').forEach(i=>v[i.dataset.s]=i.value.trim());const pile=fast&&!edit;
      const i=ident(v.id);if(i.kind==='bad')return say(BAD,'id');if(!v.name&&!v.id)return say('צריך שם או מספר זהות.','name');if(!v.g)return say('צריך לבחור שכבה.','g');
      if(v.p&&!(+v.p>0))return say('מקבילה: מספר בלבד.','p');if(v.from&&v.to&&v.to<v.from)return say('תאריך העזיבה לפני תאריך הכניסה.','to');
      if(pile&&v.birth){const d=typedDay(v.birth);if(!d)return say('תאריך הלידה לא ברור. כותבים יום, חודש ושנה, למשל 05.03.2014.','birth');v.birth=d}
      const s={key:edit?edit.key:uid(),id:i.v,name:v.name,g:+v.g,p:v.p?String(+v.p):'',raw:'',track:trk(v.track),birth:v.birth,from:v.from,to:v.to,docs:edit&&edit.docs||{}};
      if(twice(i,s.key,s))return say(TWICE,'id');
      if(edit)S.list[S.list.findIndex(x=>x.key===edit.key)]=s;else{S.list.push(s);last={g:s.g,p:s.p,track:s.track,from:s.from}}
      edit=null;touch();if(!pile)toast('נשמר ברשימה');go('list');m.querySelector('#sbody [data-s=id]').focus();
      if(pile){const c=check(S.list,S.year)[s.key],like=!s.id&&s.name&&S.list.some(x=>x!==s&&x.g===s.g&&nm(x)===nm(s))?['יש כבר תלמיד בשם הזה בשכבה']:[],n=S.list.filter(x=>x.g===s.g&&x.p===s.p).length;m.querySelector('#sfm').textContent=`נוסף: ${s.name||s.id}. בכיתה ${label(s.g,s.p)} ${n===1?'יש תלמיד אחד':`יש ${n} תלמידים`}.${[...like,...c.errors,...c.warns].map(x=>` לבדוק: ${x}.`).join('')}`}};
    if($('#sfp'))$('#sfp').onclick=()=>{MosditOffice.ask('form');go('office');m.querySelector('#sbody [data-o=kind]').focus()};
    if($('#sfc'))$('#sfc').onclick=()=>{edit=null;go('list')};
    choose($('#sx'),$('#sxr'),(P,R,L)=>{const r=bring(S.list,R,L);touch();toast(`נוספו ${r.nw}, עודכנו ${r.up}`);go('list')},'קליטה לרשימה',true);
    $('#st').onclick=()=>MosditExport.file({what:'קובץ למילוי מצבת תלמידים',name:'מצבת תלמידים - קובץ למילוי.xlsx',table:[TPL],text:[0],form:true});
    if(X.org)return;
    if($('#ex'))$('#ex').onclick=()=>{const y=S.year;put(fresh());S.year=y;edit=null;go('list');MosditScope.watch(m,'students')};
    $('#es').onclick=async()=>{const p=$('#ep').value,em=$('#em');if(!S.list.length){em.textContent='אין עדיין מה לשמור.';return}if(p.length<10){em.textContent='הסיסמה צריכה לפחות 10 תווים.';return}if(p!==$('#ep2').value){em.textContent='הסיסמאות לא זהות.';return}
      em.textContent='מצפין…';const n=S.list.length,A=S,was=A.dirty;try{const f=await MosditPayments.seal({...MosditScope.kept(S),year:S.year,need:S.need,...(S.draft?{draft:true}:{}),list:S.list.map(({key,...x})=>x)},p,APP);if(!await MosditExport.file({what:'מצבת תלמידים, קובץ מוצפן',count:n,name:'mosdit-students-'+now+'.mosdit',body:f})){em.textContent='הקובץ לא ירד.';return}em.textContent='הקובץ ירד. בלי הסיסמה אי אפשר לשחזר אותו.';if(A.dirty===was)A.dirty=false;else toast('היו שינויים בזמן ההצפנה, וייתכן שהם לא בקובץ. צריך לשמור שוב.')}catch(er){em.textContent='ההצפנה נכשלה, ולכן הקובץ לא נשמר. נסו שוב.'}};
    $('#eo').onclick=async()=>{const f=$('#ef').files[0],em=$('#em');if(!f){em.textContent='בחרו קובץ לפתיחה.';return}
      if(S.list.length&&!$('#eo').dataset.ok){$('#eo').dataset.ok=1;em.textContent='הפתיחה תחליף את הרשימה שבדף. ללחוץ שוב כדי להמשיך.';return}
      em.textContent='פותח…';try{const n=load(await MosditPayments.unseal(await MosditReaders.textOf(f),$('#ep').value,APP));if(!m.isConnected||!b.isConnected)return;put(n);edit=null;toast('הקובץ נפתח');go('list');MosditScope.watch(m,'students')}catch(er){em.textContent=er.user||'הקובץ לא נפתח: הסיסמה שגויה או שהקובץ פגום.'}}}

  /* pupils whose track here is not the one that the Ministry has, counted by class. Only the counts go to that tab */
  const track=b=>{const by={};if(S.theirs.length)diff(S.list,S.theirs,iso(new Date())).move.forEach(({s,t})=>{if(!s.track||!t.track||s.track===t.track||!s.g)return;const k=[String(s.g).padStart(2,'0')+String(s.p||1).padStart(2,'0'),t.track,s.track].join('|');by[k]=(by[k]||0)+1});
    MosditMucarim.trackTab(b,S.trk=S.trk||MosditMucarim.freshTrack(),H,Object.entries(by).map(([k,n])=>{const [cls,from,to]=k.split('|');return {cls,from,to,n}}))};
  const cards=b=>MosditStudentCard.tab(b,{S,H,today:iso(new Date()),label,inOn,touch,redraw:()=>go('cards')});
  const office=b=>MosditOffice.pupils(b,{S,H,today:iso(new Date()),label,inOn,redraw:()=>go('office')});

  function fund(b){const $=s=>b.querySelector(s),file=S.sacal.length>0,insts=[...new Map(S.sacal.map(r=>[r.inst,r.iname])).entries()];
    /* a file of an owner has several institutions, and the list of pupils is of one */
    if(!insts.some(([i])=>i===S.sinst))S.sinst=(insts.find(([i])=>i&&i===(S.inst||MosditScope.inst()))||insts[0]||[''])[0];
    const mine=S.sacal.filter(r=>r.inst===S.sinst),months=[...new Set(mine.map(r=>r.m))].sort((x,y)=>x.slice(3)+x.slice(0,2)<y.slice(3)+y.slice(0,2)?-1:1);
    if(file&&!months.includes(S.month))S.month=months[months.length-1];if(!/^\d{2}\/\d{4}$/.test(S.month)){const d=iso(new Date());S.month=d.slice(5,7)+'/'+d.slice(0,4)}
    const rowsOf=mo=>mine.filter(r=>r.m===mo),lv=S.level||autoLevel(S.list,rowsOf(S.month)),D=gaps(S.list,rowsOf(S.month),dayOf(S.month,S.day),lv,S.man);
    b.innerHTML=`<div class="calc"><div class="panel"><div class="fl"><label class="f">קובץ SACAL (שכר לימוד) ממשרד החינוך<input id="gf" type="file" accept=".csv,.xlsx,.xls,text/csv"></label>
       <label class="f">חודש${file?`<select id="gm">${months.map(x=>`<option ${x===S.month?'selected':''}>${esc(x)}</option>`).join('')}</select>`:`<input id="gm" type="month" placeholder="למשל 09/2026" value="${S.month.slice(3)+'-'+S.month.slice(0,2)}">`}</label>
       ${insts.length>1?`<label class="f">מוסד<select id="gi">${insts.map(([i,n])=>`<option value="${esc(i)}" ${i===S.sinst?'selected':''}>${esc((n+' '+i).trim())}</option>`).join('')}</select></label>`:''}
       <label class="f">המצבת לפי היום בחודש<input id="gd" type="number" min="1" max="31" value="${S.day}"></label>
       <label class="f">השוואה לפי<select id="gl">${LEVELS.map(([k,n])=>`<option value="${k}" ${k===lv?'selected':''}>${n}</option>`).join('')}</select></label></div>
       <p class="note" role="status">${file?'מספר התלמידים והסכום לתלמיד נלקחו מהקובץ.':'בלי קובץ אפשר להקליד בטבלה כמה תלמידים המשרד מתקצב בכל כיתה, ומה הסכום החודשי לתלמיד. מוסד שלא מקבל קובץ SACAL ימלא כך.'} הקבצים נקראים בדפדפן בלבד.</p>
       <p class="note"><b>מועדי הדיווח בחטיבה העליונה:</b> בתחילת כל חודש המשרד לוקח לתקצוב את התלמידים שמדווחים בלי שגיאות ושהמנהל הצהיר עליהם, והדיווח צריך להיות תקין עד ה-5 בחודש. תלמיד שדווח תקין עד 31.12 מתוקצב מיום שיבוצו, ומ-1.1 רק מיום הדיווח. מקור: <a href="https://meyda.education.gov.il/files/edu-hub/sherut/H_hativa_alyuna.pdf" target="_blank" rel="noopener noreferrer">חוברת הדיווח לחטיבה העליונה, תשפ״ז, עמוד 7</a> (נבדק ב-25.12.2026).</p>
       ${D.odd?`<p class="note">${D.odd} תלמידים בלי כיתה מזוהה לא נספרו.</p>`:''}${D.bad.length?`<p class="note">שורות בקובץ עם כיתה שלא זוהתה, ולא נספרו: ${esc([...new Set(D.bad)].join(', '))}</p>`:''}</div>
      <div class="res"><div class="lab">אומדן כסף חסר לחודש, על תלמידים שלא מתוקצבים</div><div class="big">${D.rows.some(r=>r.known)&&S.list.length?ils0(D.miss):'—'}</div><dl><dt>תלמידים במצבת</dt><dd>${nf0.format(D.have)}</dd><dt>תלמידים שמתוקצבים</dt><dd>${nf.format(D.st)}</dd><dt>לומדים ולא מתוקצבים</dt><dd>${nf.format(D.missN)}</dd><dt>מתוקצבים ולא במצבת</dt><dd>${nf.format(D.overN)}</dd><dt>סכום שהמשרד עשוי לקזז</dt><dd>${ils0(D.over)}</dd>${D.low?`<dt>מתוקצבים במסלול 9, חריגה מהמכסה</dt><dd>${nf.format(D.low)}</dd>`:''}</dl>${D.unknown?`<div class="note">ב-${D.unknown} שורות עם פער חסר הסכום לתלמיד, והן לא נכללות בסכומים. אפשר להקליד אותו בטבלה.</div>`:''}<div class="row"><button class="btn l" type="button" id="gx">הורדת הטבלה, בלי שמות</button></div></div></div>
     <div class="sec"><h2>הפער לפי ${LEVELS.find(x=>x[0]===lv)[1]}, ${esc(S.month)}</h2>${D.rows.length?`<div class="scroll"><table><thead><tr><th>${lv==='grade'?'שכבה':'כיתה'}</th>${lv==='track'?'<th>מסלול</th>':''}<th class="n">במצבת</th><th class="n">מתוקצבים</th><th class="n">פער</th><th class="n">לתלמיד לחודש</th><th class="n">שווי הפער לחודש</th></tr></thead><tbody>${D.rows.map(r=>{const n=esc(label(r.g,r.p)+(r.t?' מסלול '+r.t:'')),mn=S.man[r.k]||{};return `<tr class="${r.d?'ch':''}"><td>${esc(label(r.g,r.p))}</td>${lv==='track'?`<td>${esc(r.t)}</td>`:''}<td class="n">${nf0.format(r.have)}</td><td class="n">${file?nf.format(r.st):`<input type="number" min="0" data-mn="${esc(r.k)}" value="${esc(mn.n??'')}" aria-label="מתוקצבים, ${n}">`}</td><td class="n" dir="ltr">${r.known?(r.d>0?'+':'')+nf.format(r.d):'—'}</td><td class="n">${r.st&&r.sum?ils(r.rate):`<input type="number" min="0" step="0.01" data-mr="${esc(r.k)}" value="${esc(mn.rate||'')}" aria-label="סכום לתלמיד, ${n}">`}</td><td class="n" dir="ltr">${r.d&&r.rate?ils(r.val):'—'}</td></tr>`}).join('')}</tbody></table></div>`:'<div class="empty">קולטים את המצבת בלשונית הראשונה, או בוחרים כאן קובץ SACAL.</div>'}
      <p class="note">פער חיובי: יש במוסד יותר תלמידים ממה שהמשרד מתקצב. האומדן הוא מספר התלמידים כפול הסכום לתלמיד באותה כיתה בקובץ. הוא כולל שכר לימוד בלבד, בלי מוכרים, ולא מחליף את החישוב של משרד החינוך.</p></div>
     ${months.length>1?`<div class="sec"><h2>כל החודשים שבקובץ</h2><div class="scroll"><table><thead><tr><th>חודש</th><th class="n">במצבת</th><th class="n">מתוקצבים</th><th class="n">כסף חסר</th><th class="n">עשוי להתקזז</th></tr></thead><tbody>${months.map(x=>{const g=gaps(S.list,rowsOf(x),dayOf(x,S.day),lv,S.man);return `<tr><td>${esc(x)}</td><td class="n">${nf0.format(g.have)}</td><td class="n">${nf.format(g.st)}</td><td class="n">${ils0(g.miss)}</td><td class="n">${ils0(g.over)}</td></tr>`}).join('')}</tbody></table></div><p class="note">החישוב לחודשים קודמים נכון רק אם במצבת רשומים תאריכי כניסה ועזיבה.</p></div>`:''}
     <div class="sec" id="gw"></div>`;
    const day=dayOf(S.month,S.day),C=check(S.list,S.year),W=S.list.filter(s=>inOn(s,day)&&(C[s.key].errors.length||C[s.key].warns.length));
    $('#gw').innerHTML=S.list.length?`<h2>תלמידים שכדאי לבדוק קודם <small class="note">${nf0.format(W.length)}</small></h2><p class="note">לפי אתר משרד החינוך (נקרא ב-24.12.2026): בחטיבה העליונה, על תלמיד ששובץ לשכבה שלא מתאימה לגילו המוסד לא מתוקצב עד שהחריגה מאושרת. תלמיד כפול או בלי מספר זהות הוא שגיאה קריטית במצבת.</p>${W.length?`<div class="scroll"><table><thead><tr><th>שם</th><th>כיתה</th><th>מה לבדוק</th></tr></thead>${MosditExport.cut('tbody',W,SHOW,s=>`<tr><td>${esc(s.name||s.id)}</td><td>${esc(label(s.g,s.p)||s.raw)}</td><td>${notes(C[s.key])}</td></tr>`)}</table></div>${W.length>SHOW?`<p class="note" data-short>מוצגים ${SHOW}. את כולם אפשר לראות במצבת, בסינון „רק מי שיש אצלו מה לתקן או לבדוק”.</p>`:''}`:'<div class="empty">לא נמצאה בעיה ברישום.</div>'}`:'';
    $('#gf').onchange=async e=>{const f=e.target.files[0];if(!f)return;e.target.value='';try{const R=sacalRows(await readFile(f)).filter(r=>/^\d{2}\/\d{4}$/.test(r.m)&&r.cls);if(!b.isConnected)return;if(!R.length||!R.some(r=>r.st>0))return toast('הקובץ לא נראה כמו קובץ SACAL. בחרו את הקובץ כפי שירד ממערכת המשרד');S.sacal=R;S.sinst='';S.month='';S.level='';S.man={};toast('הקובץ נטען');go('fund')}catch(er){toast(er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.')}};
    if($('#gi'))$('#gi').onchange=e=>{S.sinst=e.target.value;S.level='';S.man={};go('fund')};
    $('#gm').onchange=e=>{const v=e.target.value;if(file)S.month=v;else if(/^\d{4}-\d{2}$/.test(v))S.month=v.slice(5)+'/'+v.slice(0,4);go('fund')};
    $('#gd').onchange=e=>{S.day=Math.min(31,Math.max(1,Math.round(num(e.target.value))||1));go('fund')};
    $('#gl').onchange=e=>{S.level=e.target.value;S.man={};go('fund')};
    b.querySelectorAll('[data-mn],[data-mr]').forEach(i=>i.onchange=()=>{const k=i.dataset.mn||i.dataset.mr,f=i.dataset.mn?'n':'rate',o=S.man[k]=S.man[k]||{};if(i.value.trim()==='')delete o[f];else o[f]=Math.max(0,num(i.value));
      const a=[...b.querySelectorAll('[data-mn],[data-mr]')],x=a.indexOf(i);setTimeout(()=>{const to=a.indexOf(document.activeElement);go('fund');const n=m.querySelectorAll('#sbody [data-mn],#sbody [data-mr]')[to>=0?to:x];if(n)n.focus()},0)});
    $('#gx').onclick=()=>{if(!D.rows.length)return toast('אין עדיין נתונים');csvOut('פער מצבת ותקצוב',D.rows.length,'פער מצבת ותקצוב '+S.month.replace('/','-'),[['כיתה','מסלול','במצבת','מתוקצבים','פער','סכום לתלמיד לחודש','שווי הפער לחודש']].concat(D.rows.map(r=>[label(r.g,r.p),r.t,r.have,r.known?r.st:'',r.known?r.d:'',r.rate||'',r.d&&r.rate?r.val:'']),[['סה"כ חסר','','','',D.missN,'',D.miss],['סה"כ עשוי להתקזז','','','',D.overN,'',D.over]]))}}

  function report(b){const $=s=>b.querySelector(s),now=iso(new Date()),C=check(S.list,S.year),cmp=S.theirs.length>0;
    const D=cmp?diff(S.list,S.theirs,now):null,fix=S.list.filter(s=>inOn(s,now)&&C[s.key].errors.length),err=s=>C[s.key]&&C[s.key].errors.length;
    /* what to do in the Ministry's system: [kind, pupil, details]. A pupil with an error is fixed first */
    const n=k=>J.filter(x=>x[0]===k).length;
    const J=cmp?[...D.add.filter(s=>!err(s)).map(s=>['קליטה',s,'כיתה '+label(s.g,s.p)+(s.track?', מסלול '+s.track:'')+(s.from?', מתאריך '+dt(s.from):'')]),...D.move.filter(x=>!err(x.s)).map(x=>['עדכון שיבוץ',x.s,x.ch.join(', ')]),...D.leave.map(x=>['עדכון עזיבה',x.s,x.to?'עזב בתאריך '+dt(x.to):'לא מופיע במצבת של המוסד. צריך לברר תאריך וסיבה'])]
      :S.list.filter(s=>inOn(s,now)&&!err(s)).map(s=>['קליטה או בדיקה',s,'כיתה '+label(s.g,s.p)+(s.track?', מסלול '+s.track:'')]);
    const id=(k,s)=>k+'|'+(s.id||s.key),left=J.filter(([k,s])=>!S.done.has(id(k,s))).length;
    b.innerHTML=`<div class="calc"><div class="panel tbi"><h2>מה צריך לעדכן במשרד החינוך</h2><p>מורידים את רשימת התלמידים ממערכת המצבת (למשל ממנב״סנט), בוחרים אותה כאן, ומקבלים רק את ההבדלים מול המצבת של המוסד. את העדכון עצמו עושים במערכת של משרד החינוך.</p>
       <label class="f">רשימת התלמידים שרשומה במשרד החינוך (אקסל או CSV)<input id="tf" type="file" accept=".xlsx,.xls,.csv,text/csv"></label><div id="tr"></div>${cmp?`<p class="note">נקראו ${nf0.format(S.theirs.length)} תלמידים מהקובץ ${esc(S.theirName)}. <button class="link" type="button" id="tc">הסרת הקובץ</button></p>`:''}
       <p class="note"><b>אחרי כל עדכון שיבוץ צריך הצהרת מנהל.</b> לפי אתר משרד החינוך (נקרא ב-24.12.2026), בלי הצהרת מנהל הנתונים לא נספרים לתקן והתקצוב עלול להיפגע. <a href="https://pob.education.gov.il/students/students-list/" target="_blank" rel="noopener noreferrer">העמוד באתר המשרד</a></p></div>
      <div class="res"><div class="lab">${cmp?'עדכונים שנשארו':'תלמידים מוכנים לדיווח'}</div><div class="big">${S.list.length||cmp?nf0.format(cmp?left:J.length):'—'}</div><dl>${cmp?`<dt>לקלוט</dt><dd>${n('קליטה')}</dd><dt>לעדכן שיבוץ</dt><dd>${n('עדכון שיבוץ')}</dd><dt>לעדכן עזיבה</dt><dd>${D.leave.length}</dd><dt>זהים</dt><dd>${D.same}</dd>`:''}<dt>לתקן קודם במצבת</dt><dd>${fix.length}</dd></dl><div class="row"><button class="btn l" type="button" id="rx">הורדת הרשימה</button></div></div></div>
     ${fix.length?`<div class="sec"><h2>לתקן קודם במצבת</h2><div class="scroll"><table><thead><tr><th>שם</th><th>מספר זהות</th><th>כיתה</th><th>מה לתקן</th></tr></thead>${MosditExport.cut('tbody',fix,SHOW,s=>`<tr class="ch"><td>${esc(s.name)}</td><td class="n">${esc(s.id)}${MosditValidate.badge('person',s.id)}</td><td>${esc(label(s.g,s.p)||s.raw)}</td><td>${esc(C[s.key].errors.join(', '))}</td></tr>`)}</table></div></div>`:''}
     <div class="sec"><h2>${cmp?'רשימת העדכונים':'תלמידים מוכנים לדיווח'}</h2>${J.length?`<div class="scroll"><table><thead><tr><th>בוצע</th><th>פעולה</th><th>מספר זהות</th><th>שם</th><th>פירוט</th></tr></thead>${MosditExport.cut('tbody',J,SHOW,([k,s,x])=>`<tr><td><input type="checkbox" data-j="${esc(id(k,s))}" ${S.done.has(id(k,s))?'checked':''} aria-label="בוצע: ${esc(s.name||s.id)}"></td><td>${k}</td><td class="n">${esc(s.id)}${MosditValidate.badge('person',s.id)}</td><td>${esc(s.name)}</td><td>${esc(x)}</td></tr>`)}</table></div>${J.length>SHOW?`<p class="note" data-short>מוצגות ${SHOW} שורות מתוך ${nf0.format(J.length)}. בהורדה יש את כולן.</p>`:''}`:`<div class="empty">${!S.list.length?'קודם קולטים את המצבת בלשונית הראשונה.':cmp?'אין הבדלים לעדכן.':'אין תלמידים מוכנים.'}</div>`}</div>`;
    choose($('#tf'),$('#tr'),P=>{const W=P.filter(s=>s.id);if(!W.length)return toast('בקובץ אין מספרי זהות, ובלעדיהם אי אפשר להשוות');S.theirs=W;S.theirName=nameOf;S.done=new Set();go('report')},'השוואה למצבת');
    let nameOf='';$('#tf').addEventListener('change',e=>{if(e.target.files[0])nameOf=e.target.files[0].name},true);
    if($('#tc'))$('#tc').onclick=()=>{S.theirs=[];S.theirName='';S.done=new Set();go('report')};
    b.querySelectorAll('[data-j]').forEach(x=>x.onchange=()=>{x.checked?S.done.add(x.dataset.j):S.done.delete(x.dataset.j);if(cmp)b.querySelector('.res .big').textContent=nf0.format(J.filter(([k,s])=>!S.done.has(id(k,s))).length)});
    $('#rx').onclick=async()=>{if(!J.length)return toast('אין מה להוריד');
      await csvOut('רשימת תלמידים לדיווח',J.length,'תלמידים לדיווח '+now,[['פעולה','מספר זהות','שם','כיתה','מסלול','תאריך לידה','תאריך כניסה','פירוט','בוצע']].concat(J.map(([k,s,x])=>[k,s.id,s.name,label(s.g,s.p),s.track,dt(s.birth),dt(s.from),x,S.done.has(id(k,s))?'כן':''])))}}

  /* moving up a grade. Nothing here changes the list of this year: the result goes to a file of its own */
  function next(b){const $=s=>b.querySelector(s),h=MosditCohort.HEB,y2=S.year+1;
    if(!S.list.length||!h[y2]||S.draft){b.innerHTML=`<div class="empty">${S.draft?'הרשימה שבדף היא כבר טיוטה של שנה חדשה. קודם מפעילים אותה בלשונית הראשונה.':!S.list.length?'קודם קולטים את המצבת של השנה, או פותחים את הקובץ המוצפן, בלשונית הראשונה.':'אין שנה הבאה ברשימת השנים.'}</div>`;return}
    if(!S.next)S.next={top:0,by:{},f:''};
    const N=S.next,top=N.top||Math.max(1,...S.list.filter(s=>!coming(s,S.year)).map(s=>s.g)),R=promote(S.list,S.year,top,N.by),early=iso(new Date())<S.year+'-05-01',GF=G.slice(1).map((g,i)=>[i+1,g]);
    const L=R.rows.filter(r=>!N.f||(N.f==='c'?N.by[r.s.key]||r.act==='fix':String(r.s.g)===N.f));
    b.innerHTML=`<div class="calc"><div class="panel"><h2>העלאת כיתה ל${h[y2]}</h2><p>כל תלמיד עולה שכבה ונשאר באותה מקבילה. מתקנים רק את מי שלא, ושומרים את ${X.org?'המצבת החדשה בשרת, כשנה נפרדת':'הטיוטה בקובץ מוצפן נפרד'}. הרשימה של ${h[S.year]} לא משתנה.</p>
       <div class="fl"><label class="f">השכבה הגבוהה במוסד<select id="nt">${GF.map(([v,n])=>`<option value="${v}" ${v===top?'selected':''}>${n}</option>`).join('')}</select></label></div>
       <p class="note">תלמידי השכבה הגבוהה מסומנים „סיים”. מי שתאריך העזיבה שלו לפני 15.6 מסומן „עזב”. המסלול לא מועתק, כי בודקים אותו מול הקובץ החדש של משרד החינוך. תלמיד חדש שתאריך הכניסה שלו הוא מ-1.9 נשאר בכיתה שנרשמה. אפשר להוסיף תלמידים חדשים גם אחר כך, אחרי שפותחים את ${X.org?'השנה החדשה':'קובץ הטיוטה'}.</p></div>
      <div class="res"><div class="lab">תלמידים בטיוטה ל${h[y2]}</div><div class="big">${nf0.format(R.list.length)}</div><dl>${R.n.new?`<dt>נרשמו לשנה הבאה</dt><dd>${nf0.format(R.n.new)}</dd>`:''}<dt>עולים כיתה</dt><dd>${nf0.format(R.n.up)}</dd><dt>נשארים בשכבה</dt><dd>${nf0.format(R.n.stay)}</dd><dt>סיימו</dt><dd>${nf0.format(R.n.done)}</dd><dt>עזבו</dt><dd>${nf0.format(R.n.left)}</dd>${R.n.fix?`<dt>בלי כיתה, לתקן קודם</dt><dd>${nf0.format(R.n.fix)}</dd>`:''}<dt>סה״כ ברשימה של ${h[S.year]}</dt><dd>${nf0.format(S.list.length)}</dd></dl></div></div>
     <div class="sec"><h2>מה קורה עם כל תלמיד</h2><div class="fl"><label class="f">הצגה<select id="nf"><option value="">כל התלמידים</option><option value="c" ${N.f==='c'?'selected':''}>רק מה ששיניתי או שצריך תיקון</option>${GF.filter(([v])=>S.list.some(s=>s.g===v)).map(([v,n])=>`<option value="${v}" ${N.f===String(v)?'selected':''}>שכבה ${n}</option>`).join('')}</select></label></div>
      ${L.length?`<div class="scroll sec"><table class="rt"><thead><tr><th>שם</th><th>כיתה ב${h[S.year]}</th><th>מה קורה</th><th>שכבה חדשה</th><th>מקבילה</th></tr></thead>${MosditExport.cut('tbody',L,SHOW,r=>{const n=esc(r.s.name||r.s.id),in2=IN2.has(r.act);return `<tr class="${N.by[r.s.key]||r.act==='fix'?'ch':''}"><td>${n}</td><td>${esc(label(r.s.g,r.s.p)||r.s.raw||'—')}</td><td><select data-na="${r.s.key}" aria-label="מה קורה: ${n}">${r.act==='fix'?'<option value="" selected>חסרה כיתה</option>':''}${ACTS.filter(([k])=>coming(r.s,S.year)?k==='new'||k==='left':k!=='new'&&(r.s.g||k==='left'||k==='done')).map(([k,x])=>`<option value="${k}" ${k===r.act?'selected':''}>${x}</option>`).join('')}</select></td><td>${in2?G[r.g]:'—'}</td><td>${in2?`<input data-np="${r.s.key}" inputmode="numeric" dir="ltr" maxlength="2" value="${esc(r.p)}" aria-label="מקבילה: ${n}">`:'—'}</td></tr>`})}</table></div>${L.length>SHOW?`<p class="note" data-short>מוצגים ${SHOW} מתוך ${nf0.format(L.length)}. אפשר לבחור שכבה.</p>`:''}`:'<div class="empty sec">אין תלמידים להצגה.</div>'}</div>
     <div class="sec panel"><h2>${X.org?'שמירת המצבת החדשה בשרת':'שמירת הטיוטה בקובץ מוצפן'}</h2>${early?`<p>טיוטה ל${h[y2]} אפשר לשמור מ-${dt(S.year+'-05-01')}. עד אז אפשר לראות כאן מה יקרה.</p>`:X.org?`<div class="row"><button class="btn" type="button" id="ns" ${X.next?'':'disabled'}>יצירת המצבת של ${h[y2]}</button></div>`:`<div class="fl"><label class="f">סיסמה לקובץ (לפחות 10 תווים)<input id="np1" type="password" autocomplete="new-password" dir="ltr"></label><label class="f">הסיסמה שוב<input id="np2" type="password" autocomplete="new-password" dir="ltr"></label></div><div class="row"><button class="btn" type="button" id="ns">שמירת טיוטה ל${h[y2]}</button></div>`}<p id="nm" role="status"></p></div>`;
    const back=s=>{go('next');const x=m.querySelector('#sbody '+s);if(x)x.focus()};
    $('#nt').onchange=e=>{N.top=+e.target.value;back('#nt')};$('#nf').onchange=e=>{N.f=e.target.value;back('#nf')};
    b.querySelectorAll('[data-na]').forEach(x=>x.onchange=()=>{const k=x.dataset.na;N.by[k]={...N.by[k],act:x.value};back(`[data-na="${k}"]`)});
    b.querySelectorAll('[data-np]').forEach(x=>x.onchange=()=>{const v=x.value.trim();if(v&&!(+v>0)){toast('מקבילה: מספר בלבד');x.value=R.rows.find(r=>r.s.key===x.dataset.np).p;return}N.by[x.dataset.np]={...N.by[x.dataset.np],p:v?String(+v):''};x.closest('tr').classList.add('ch')});
    if($('#ns'))$('#ns').onclick=async()=>{const p=X.org?'':$('#np1').value,say=x=>{$('#nm').textContent=x},D=promote(S.list,S.year,top,N.by);
      if(D.n.fix)return say(`ל-${D.n.fix} תלמידים חסרה כיתה. מתקנים במצבת, או מסמנים כאן „עזב” או „סיים”.`);if(!D.list.length)return say('אין תלמידים שעוברים לשנה הבאה.');
      if(X.org){const b2=$('#ns');b2.disabled=true;say('שומר…');const x=await X.next(y2,D.list);if(b2.isConnected){say(x);b2.disabled=false}return}
      if(p.length<10)return say('הסיסמה צריכה לפחות 10 תווים.');if(p!==$('#np2').value)return say('הסיסמאות לא זהות.');
      say('מצפין…');try{const f=await MosditPayments.seal({...MosditScope.kept(S),year:y2,need:S.need,draft:true,list:D.list.map(({key,...x})=>x)},p,APP);say(await MosditExport.file({what:'מצבת תלמידים, טיוטה לשנה חדשה, קובץ מוצפן',count:D.list.length,name:`mosdit-students-draft-${y2}.mosdit`,body:f})?'הטיוטה ירדה. כדי להמשיך לעבוד עליה, פותחים אותה בלשונית הראשונה.':'הקובץ לא ירד.')}catch(er){say('ההצפנה נכשלה, ולכן הקובץ לא נשמר. נסו שוב.')}}}

  m.querySelectorAll('[data-st]').forEach(x=>x.onclick=()=>{S.imp=null;go(x.dataset.st)});
  S.imp=null;go(S.tab);
}
window.addEventListener('beforeunload',e=>{if(OWN.S&&OWN.S.dirty)e.preventDefault()});
window.MosditStudents={reset(){OWN.S=null;MosditStudentCard.reset();MosditOffice.reset()},owner:()=>OWN.S&&{x:OWN.S,empty:!OWN.S.list.length&&!OWN.S.theirs.length,touch(){OWN.S.dirty=++turn}},board,fresh,label,list:()=>OWN.S?OWN.S.list:[],year:()=>OWN.S?OWN.S.year:0,klass,ident,typedDay,pupils,merge,check,gaps,autoLevel,diff,promote,inOn,ALIAS,load};
Object.assign(window.MosditCalcs,{students});
})();
