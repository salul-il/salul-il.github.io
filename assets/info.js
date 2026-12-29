/* info.js: the explanation at the top of each screen, the information center (#info), the yearly calendar (#calendar)
   and the help page (#help). M-125, M-173, M-128, M-009, M-115, M-011.
   No text of an item is written here: this file is public. Everything comes from the database (supabase/site-content.sql),
   which sends a client only what the admin exposed. Until that file is installed, nothing of this appears. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CATS=['כוח אדם ושכר','תלמידים ושילוב','כספים ותשלומים','רישוי ובקרה','ניהול תקין'];
const TYPES={maon:'מעונות יום',gan:'גני ילדים',yesodi:'יסודי',high:'על יסודי',special:'חינוך מיוחד',amuta:'עמותה או חל״צ'};
const ROLES={owner:'בעלות',manager:'מנהל',office:'מזכירות',finance:'כספים ושכר',maint:'מנהל משק',counselor:'יועצת',teacher:'עובד הוראה'};
const STATUS={verified:'אומת',partial:'אומת חלקית',unverified:'לא אומת'};
const PARTS={faq:'שאלות נפוצות',guide:'מדריך שימוש'},GROUPS={deadline:'מועד הגשה או דיווח',vacation:'חופשה'},REPEAT={none:'חד-פעמי',year:'חוזר כל שנה',month:'חוזר כל חודש'};
const SOON=30,WEEK=7;
let C=[],ready=Promise.resolve(),onLoad=()=>{},pref={types:[],roles:[]},run=0;
const admin=()=>MosditAuth.isAdmin(),of=k=>C.filter(x=>x.kind===k),toast=t=>MosditAuth.toast(t);
const fail=e=>toast(MosditAuth.heb(e));
const list=v=>Array.isArray(v)?v:[];

/* ---------- dates: all in 'YYYY-MM-DD', counted in UTC so that daylight saving never moves a day ---------- */
const p2=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())};
const parts=s=>s.split('-').map(Number),utc=s=>{const [y,m,d]=parts(s);return Date.UTC(y,m-1,d)};
const isDay=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&new Date(utc(s)).toISOString().slice(0,10)===s;
const days=(a,b)=>Math.round((utc(b)-utc(a))/864e5);
const on=(y,m,d)=>{const t=new Date(Date.UTC(y,m-1,1)),last=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,0)).getUTCDate();
  return t.getUTCFullYear()+'-'+p2(t.getUTCMonth()+1)+'-'+p2(Math.min(d,last))}; // the 31st becomes the last day of a short month
const show=s=>{const [y,m,d]=parts(s);return new Date(y,m-1,d).toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'numeric',year:'numeric'})};
/* the next time an item falls on or after a day, or null when it is over */
function next(x,day){
  if(!isDay(x.from))return null;
  const [y,m,d]=parts(x.from),len=isDay(x.to)?Math.max(0,days(x.from,x.to)):0;
  const end=f=>new Date(utc(f)+len*864e5).toISOString().slice(0,10),hit=f=>end(f)>=day?{from:f,to:end(f)}:null;
  if(x.repeat==='year'){for(let i=Math.max(0,parts(day)[0]-y-1);;i++){const h=hit(on(y+i,m,d));if(h)return h}}
  if(x.repeat==='month'){const [ty,tm]=parts(day);for(let i=Math.max(0,(ty-y)*12+tm-m-1);;i++){const h=hit(on(y,m+i,d));if(h)return h}}
  return hit(x.from)}
const left=(n,day)=>{const a=days(day,n.from);return a<0||(a===0&&n.to>n.from)?'עכשיו, עד '+show(n.to):a===0?'היום':a===1?'מחר':'בעוד '+a+' ימים'};

/* ---------- shared pieces ---------- */
const state=x=>`<span class="pill ${x.status==='verified'?'on':'st-pending'}">${esc(STATUS[x.status]||STATUS.unverified)}</span>`;
const exposed=x=>admin()?` <span class="pill ${x.visible?'on':''}">${x.visible?'נחשף ללקוחות':'פנימי'}</span>`:'';
const noteOf=x=>admin()&&x.note?`<span class="unote"><b>למנהל בלבד:</b> ${esc(x.note)}</span>`:'';
const links=d=>{const s=list(d.src).filter(l=>l&&l.t);return s.length?`<small>מקור: ${s.map(l=>/^https:\/\//.test(l.u||'')?`<a href="${esc(l.u)}" target="_blank" rel="noopener noreferrer">${esc(l.t)}</a>`:esc(l.t)).join(', ')}</small>`:''};
const tools=x=>admin()?`<button class="btn g" type="button" data-ix="${esc(x.key)}">${x.visible?'הסתרה מלקוחות':'חשיפה ללקוחות'}</button><button class="btn g" type="button" data-ie="${esc(x.key)}">עריכה</button>`:'';
const find=k=>C.find(x=>x.key===k);
/* an item that is also a procedure with steps to mark (procedure.js) */
const isFlow=x=>x.kind==='info'&&!!x.data.flow&&list(x.data.flow.stages).length>0;
const lead=t=>`<p class="lead">${t}${admin()?' פריט חדש הוא פנימי, ולקוחות רואים רק מה שחשפת.':''}</p>`;
/* a date or a step whose source is not on a site of the Ministry of Education says so. data.origin: 'm' when it is the Ministry all the same, 'd' for one district only */
const MINISTRY=/^https:\/\/([a-z0-9-]+\.)*(education|edu)\.gov\.il\//i;
const far=d=>d.origin==='m'?'':d.origin==='d'?'הנחיה של מחוז בלבד':list(d.src).some(l=>l&&MINISTRY.test(l.u||''))?'':'לא ממקור של משרד החינוך';
const farPill=d=>far(d)?` <span class="pill st-pending">${far(d)}</span>`:'';
/* the subjects of rules.js, without their texts. Without them the rest works as before */
let subjects=[];
async function loadRules(me){let r=[];try{r=await Backend.rulesIndex(admin())}catch(e){}
  if(me!==undefined&&me!==run)return;const by=new Map();
  for(const x of r||[]){if(!x||!x.subj)continue;const s=by.get(x.subj)||{id:x.subj,name:x.name||x.subj,cat:x.cat||'כללי',at:list(x.at),n:0,keys:[],open:0};s.n+=+x.n||0;s.keys.push(x.key);if(x.visible)s.open++;by.set(x.subj,s)}
  subjects=[...by.values()]}
const rulesAt=k=>subjects.filter(s=>s.at.includes(k)).reduce((a,s)=>a+s.n,0);
async function load(){const me=++run;let r=[];[r]=await Promise.all([Backend.contentList(admin()).catch(()=>null),loadRules(me)]);
  if(me!==run)return;C=(r||[]).filter(x=>x&&x.data&&typeof x.data==='object');api.installed=!!r}
/* what every management button does: change, read again, draw again */
function wire(m,draw){
  m.querySelectorAll('[data-fl]').forEach(b=>b.onclick=()=>{api.flowAt=b.dataset.fl});
  m.querySelectorAll('[data-ie]').forEach(b=>b.onclick=()=>edit(m,find(b.dataset.ie),draw));
  m.querySelectorAll('[data-in]').forEach(b=>b.onclick=()=>edit(m,{kind:b.dataset.in,data:{},status:'unverified',note:''},draw));
  m.querySelectorAll('[data-ix]').forEach(b=>{let armed=false;b.onclick=async()=>{const x=find(b.dataset.ix);
    if(!x.visible&&!armed){armed=true;b.textContent=(x.status==='verified'?'':STATUS[x.status]+'. ')+'ללחוץ שוב לחשיפה';return}
    b.disabled=true;try{await Backend.contentExpose(x.key,!x.visible);toast(x.visible?'הפריט הוסתר מלקוחות':'הפריט נחשף ללקוחות');await load();draw()}catch(e){b.disabled=false;fail(e)}}})}

/* ---------- edit form (admin) ---------- */
const lines=v=>String(v||'').split('\n').map(s=>s.trim()).filter(Boolean);
const SRC=['src','מקורות, אחד בכל שורה: שם | כתובת','src'];
const FORM={
  screen:[['text','שורת הסבר','area'],['prep','מה צריך להכין, פריט בכל שורה','lines']],
  info:[['title','כותרת','text',1],['cat','קטגוריה','pick',CATS],['text','תקציר','area'],['who','למי זה נוגע','text'],['steps','פירוט וצעדים, אחד בכל שורה','lines'],SRC,['checked','המקור נבדק לאחרונה','date']],
  date:[['title','מה המועד','text',1],['group','סוג','pick',GROUPS],['from','מתאריך','date',1],['to','עד תאריך (אם זו תקופה)','date'],['repeat','חזרה','pick',REPEAT],['when','איך לכתוב את המועד, אם אין יום מדויק','text'],
    ['who','למי זה נוגע','text'],['types','סוגי מוסד (ריק: כולם)','many',TYPES],['roles','תפקידים (ריק: כולם)','many',ROLES],['caution','הערה שמופיעה ליד המועד','text'],SRC],
  faq:[['q','שאלה, או שם הפעולה במדריך','text',1],['group','איפה זה מופיע','pick',PARTS],['cat','קטגוריה','text'],['a','תשובה, או מה עושים כאן','area',1],['steps','צעדים, אחד בכל שורה','lines'],['go','מזהה המסך, לכפתור שפותח אותו (למשל budget)','text'],['tip','כדאי לדעת','text']]};
const opts=o=>Array.isArray(o)?o.map(v=>[v,v]):Object.entries(o);
function edit(m,x,back){
  const F=FORM[x.kind],d=x.data,val=([k,,t])=>t==='lines'?list(d[k]).join('\n'):t==='src'?list(d[k]).map(l=>l.t+(l.u?' | '+l.u:'')).join('\n'):d[k]||'';
  const field=f=>{const [k,n,t,o]=f,id='ie-'+k;
    if(t==='many')return `<div role="group" aria-label="${esc(n)}"><span class="note">${esc(n)}</span><div class="row">${opts(o).map(([v,l])=>`<label class="check"><input type="checkbox" data-many="${k}" value="${esc(v)}" ${list(d[k]).includes(v)?'checked':''}><span>${esc(l)}</span></label>`).join('')}</div></div>`;
    const c=t==='pick'?`<select id="${id}">${opts(o).map(([v,l])=>`<option value="${esc(v)}" ${val(f)===v?'selected':''}>${esc(l)}</option>`).join('')}</select>`
      :['area','lines','src'].includes(t)?`<textarea id="${id}" rows="${t==='area'?3:5}" maxlength="6000">${esc(val(f))}</textarea>`:`<input id="${id}" type="${t}" maxlength="300" value="${esc(val(f))}">`;
    return `<label class="f">${esc(n)}${c}</label>`};
  m.innerHTML=`<h1>${x.key?'עריכת פריט':'פריט חדש'}</h1><p class="lead">${x.visible?'הפריט גלוי ללקוחות, וכל שינוי יופיע אצלם מיד.':'הפריט פנימי. לקוחות לא רואים אותו עד שחושפים אותו ברשימה.'}${d.flow?' הצעדים של התהליך לא נערכים כאן, ונשארים כמו שהם.':''}</p>
  <form class="panel info-form" id="ief" novalidate>${F.map(field).join('')}
   <label class="f">מצב אימות<select id="ie-status">${opts(STATUS).map(([v,l])=>`<option value="${v}" ${x.status===v?'selected':''}>${l}</option>`).join('')}</select></label>
   <label class="f">הערה למנהל בלבד<textarea id="ie-note" rows="2" maxlength="2000">${esc(x.note)}</textarea></label>
   <div class="row"><button class="btn" type="submit">שמירה</button><button class="btn g" type="button" id="iec">ביטול</button>${x.key&&x.kind!=='screen'?'<button class="btn g" type="button" id="ied" data-ask="הפריט">מחיקה</button>':''}</div><p class="msg" id="iem" role="alert"></p></form>`;
  const q=s=>m.querySelector(s),bad=(t,k)=>{q('#iem').textContent=t;const e=q('#ie-'+k);if(e)e.focus()};
  const fresh=x.kind+':'+Date.now().toString(36); // sending again is the same item
  window.scrollTo(0,0);q('#iec').onclick=back;
  const del=q('#ied');if(del)del.onclick=async()=>{
    del.disabled=true;try{await Backend.contentDelete(x.key);await load();toast('הפריט נמחק');back()}catch(e){del.disabled=false;fail(e)}};
  q('#ief').onsubmit=async e=>{e.preventDefault();const out=d.flow?{flow:d.flow}:{}; // the steps of a procedure have no field here, and stay
    for(const [k,n,t,must] of F){
      if(t==='many'){out[k]=[...m.querySelectorAll(`[data-many="${k}"]:checked`)].map(c=>c.value);continue}
      const v=q('#ie-'+k).value.trim();
      if(must===1&&!v)return bad('חסר: '+n,k);
      if(t==='date'&&v&&!isDay(v))return bad('תאריך לא תקין: '+n,k);
      if(t==='src'){out[k]=lines(v).map(l=>{const i=l.lastIndexOf('|');return i<0?{t:l}:{t:l.slice(0,i).trim(),u:l.slice(i+1).trim()}});
        if(out[k].some(l=>!l.t||(l.u&&!/^https:\/\/\S+$/.test(l.u))))return bad('כתובת של מקור צריכה להתחיל ב-https://',k)}
      else out[k]=t==='lines'?lines(v):v}
    if(x.kind==='date'&&out.to&&out.to<out.from)return bad('תאריך הסיום לפני תאריך ההתחלה','to');
    const b=q('#ief [type=submit]');b.disabled=true;
    try{await Backend.contentSave({key:x.key||fresh,kind:x.kind,data:out,status:q('#ie-status').value,note:q('#ie-note').value.trim()});await load();toast('נשמר');back()}
    catch(er){b.disabled=false;fail(er)}}}

/* ---------- information center ---------- */
const SCREENS={dashboard:'Center',budget:'תקציב חודשי',mitar:'תשלומי מיתר',files:'דוחות לפי חודש',parts:'רכיב לפי חודש',menu:'התאמת התפריט',account:'חשבון ואבטחה',activity:'היסטוריה',admin:'ניהול','new-topic':'נושא אישי',license:'הרישיון והמוסדות שלי',support:'פנייה למנהל המערכת',mailin:'קליטת מייל ומסמכים','file-drop':'קליטת קבצים',members:'אנשי המוסד והרשאות',backup:'גיבוי הדפדפן ושחזור','delete-data':'מחיקת נתונים',rules:'נהלי משרד החינוך'};
const screenName=x=>{const id=x.key.replace(/^screen:/,'');return SCREENS[id]||MosditApp.topicName(id)||id};
const card=x=>{const d=x.data;return `<li class="urow"><div class="uinfo"><h3>${esc(d.title)}</h3>${d.text?`<div>${esc(d.text)}</div>`:''}${d.who?`<small>למי זה נוגע: ${esc(d.who)}</small>`:''}
  ${list(d.steps).length?`<ul class="vlist">${d.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ul>`:''}${links(d)}${isDay(d.checked)?`<small>המקור נבדק לאחרונה: ${esc(show(d.checked))}</small>`:''}${isFlow(x)?`<div class="row"><a class="btn" href="#procedure" data-fl="${esc(x.key)}">פתיחת התהליך, צעד אחר צעד</a></div>`:''}${noteOf(x)}</div>
  <div>${state(x)}${exposed(x)}</div>${admin()?`<div class="uact">${tools(x)}</div>`:''}</li>`};
let infoTab='info',word='';
function infoPage(m){
  const draw=()=>{if(!m.isConnected)return;
    const tabs=admin()?`<div class="seg btabs" role="group" aria-label="חלקי המסך">${[['info','מידע ונהלים'],['screen','הסברים למסכים']].map(([k,n])=>`<button type="button" data-it="${k}" aria-pressed="${infoTab===k}">${n} (${of(k).length})</button>`).join('')}</div>`:'';
    m.innerHTML=`<h1>מרכז מידע</h1>${lead('נהלים, כללים ומקורות רשמיים, לפי נושא. ליד כל פריט כתוב אם הוא אומת מול המקור.')}${tabs}<div id="ibody"></div>`;
    const body=m.querySelector('#ibody');
    if(admin()&&infoTab==='screen')body.innerHTML=`<ul class="ulist">${of('screen').map(x=>`<li class="urow"><div class="uinfo"><h3>${esc(screenName(x))}</h3><div>${esc(x.data.text)}</div>${list(x.data.prep).length?`<small>מה צריך להכין: ${x.data.prep.map(esc).join(' · ')}</small>`:''}${noteOf(x)}</div><div>${exposed(x)}</div><div class="uact">${tools(x)}</div></li>`).join('')||'<li class="empty">עוד אין הסברים.</li>'}</ul>`;
    else{
      body.innerHTML=`<div class="fl"><label class="f">חיפוש במרכז המידע<input id="iq" type="search" value="${esc(word)}"></label></div>${admin()?'<div class="row"><button class="btn g" type="button" data-in="info">+ פריט חדש</button></div>':''}<div id="ilist"></div>`;
      const fill=()=>{const w=word.toLowerCase().split(/\s+/).filter(Boolean),hit=of('info').filter(x=>{const d=x.data,s=[d.title,d.text,d.who,d.cat,...list(d.steps)].join(' ').toLowerCase();return w.every(k=>s.includes(k))});
        const cats=[...new Set(CATS.concat(hit.map(x=>x.data.cat||'')))];
        body.querySelector('#ilist').innerHTML=cats.map(c=>{const r=hit.filter(x=>(x.data.cat||'')===c);return r.length?`<div class="sec"><h2>${esc(c||'כללי')}</h2><ul class="ulist">${r.map(card).join('')}</ul></div>`:''}).join('')||'<div class="sec empty">לא נמצאו פריטים.</div>';
        wire(m,draw)};
      body.querySelector('#iq').oninput=e=>{word=e.target.value;fill()};fill()}
    m.querySelectorAll('[data-it]').forEach(b=>b.onclick=()=>{infoTab=b.dataset.it;draw()});wire(m,draw)};
  draw()}

/* ---------- help: the guide, by screen, and the questions. Only parts of screens that this user can open ---------- */
const inGuide=x=>x.data.group==='guide',usable=x=>!x.data.go||(x.data.go==='admin'?admin():x.data.go==='members'?MosditMembers.has():MosditApp.canOpen(x.data.go));
let helpTab='',helpWord='',helpAt='';
function helpPage(m){
  const item=x=>{const d=x.data;return `<details class="faq" data-h="${esc(x.key)}"><summary>${esc(d.q)}${exposed(x)}</summary><p>${esc(d.a).replace(/\n/g,'<br>')}</p>${list(d.steps).length?`<ol class="vlist">${d.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`:''}${d.tip?`<p class="note"><b>כדאי לדעת:</b> ${esc(d.tip)}</p>`:''}${noteOf(x)}${d.go||admin()?`<div class="row">${d.go?`<a class="btn g" href="#${esc(d.go)}">פתיחת המסך</a>`:''}${tools(x)}</div>`:''}</details>`};
  const fill=()=>{const w=helpWord.toLowerCase().split(/\s+/).filter(Boolean),A=of('faq').filter(usable),
      R=A.filter(x=>w.length?w.every(k=>[x.data.q,x.data.a,x.data.cat,x.data.tip,...list(x.data.steps)].join(' ').toLowerCase().includes(k)):inGuide(x)===(helpTab==='guide')),cats=[...new Set(R.map(x=>x.data.cat||'כללי'))];
    m.querySelector('#hlist').innerHTML=cats.map(c=>`<div class="sec panel"><h2>${esc(c)}</h2>${R.filter(x=>(x.data.cat||'כללי')===c).map(item).join('')}</div>`).join('')||`<div class="sec empty">${w.length?'לא נמצאה תשובה.':'עוד אין כאן תוכן.'}</div>`;
    m.querySelector('#hcount').textContent=w.length?(R.length===1?'נמצאה תשובה אחת':'נמצאו '+R.length+' תשובות'):'';wire(m,draw)};
  const draw=()=>{if(!m.isConnected)return;const A=of('faq').filter(usable),n=k=>A.filter(x=>inGuide(x)===(k==='guide')).length;
    const at=helpAt&&A.find(x=>x.key===helpAt);helpAt='';if(at){helpTab=inGuide(at)?'guide':'faq';helpWord=''}else if(!helpTab||!n(helpTab))helpTab=n('guide')?'guide':'faq';
    m.innerHTML=`<h1>עזרה</h1>${lead('איך עובדים עם כל מסך, ותשובות לשאלות נפוצות. לא מצאתם? <a href="#support">פנייה למנהל המערכת</a>.')}
    <div class="fl"><label class="f">חיפוש בעזרה<input id="hq" type="search" value="${esc(helpWord)}"></label></div><p class="note" id="hcount" role="status"></p>
    ${n('guide')&&n('faq')?`<div class="seg btabs" role="group" aria-label="חלקי העזרה">${['guide','faq'].map(k=>`<button type="button" data-ht="${k}" aria-pressed="${helpTab===k}">${PARTS[k]} (${n(k)})</button>`).join('')}</div>`:''}${admin()?'<div class="row"><button class="btn g" type="button" data-in="faq">+ פריט חדש</button></div>':''}<div id="hlist"></div>`;
    m.querySelector('#hq').oninput=e=>{helpWord=e.target.value;fill()};
    m.querySelectorAll('[data-ht]').forEach(b=>b.onclick=()=>{helpTab=b.dataset.ht;helpWord='';draw();m.querySelector(`[data-ht="${helpTab}"]`).focus()});fill();
    if(at){const d=[...m.querySelectorAll('[data-h]')].find(e=>e.dataset.h===at.key);if(d){d.open=true;d.scrollIntoView({block:'center'});d.querySelector('summary').focus({preventScroll:true})}}};
  draw()}

/* ---------- calendar ---------- */
/* a date of day-care centres only is shown to who marked that kind, and to the administrator, who edits it. With nothing marked every other date is shown */
const daycare=x=>String(list(x.data.types))==='maon'&&!pref.types.includes('maon')&&!admin();
const fits=x=>!daycare(x)&&[['types',TYPES],['roles',ROLES]].every(([k,all])=>{const v=list(x.data[k]).filter(c=>all[c]);return !pref[k].length||!v.length||v.some(c=>pref[k].includes(c))});
const mine=()=>MosditApp.tasks().filter(t=>isDay(t.due));
const taskKey=(x,n)=>('d-'+x.key.replace(/^date:/,'').slice(0,50)+'-'+n.from);
/* the dates to report by, without those that the user marked as done */
const due=(day,span)=>upcoming(day,span).filter(r=>(r.x.data.group||'deadline')==='deadline'&&!MosditApp.tasks().some(t=>t.key===taskKey(r.x,r.n)&&t.done));
function upcoming(day,span){const r=[];
  for(const x of of('date'))if(fits(x)){const n=next(x.data,day);if(n&&(span==null||days(day,n.from)<=span))r.push({x,n,at:n.from<day?day:n.from})}
  return r.sort((a,b)=>a.at<b.at?-1:a.at>b.at?1:0)}
const taskRow=(t,day)=>{const n=days(day,t.due);return `<li class="urow"><div class="uinfo"><label class="check"><input type="checkbox" data-tk="${esc(t.key)}" data-tn="${esc(t.name)}" data-src="${esc(t.src||'self')}" ${t.done?'checked':''}><span><b>${esc(t.name)}</b></span></label>
  <small>${esc(show(t.due))} · ${t.done?'בוצע':n<0?'באיחור של '+(-n===1?'יום':-n+' ימים'):left({from:t.due,to:t.due},day)}${MosditTasks.missed(t,day)>1?` · ${MosditTasks.missed(t,day)} מועדים עברו`:''}</small>${MosditTasks.lastLine(t)}</div><div><span class="pill ${!t.done&&n<0?'st-blocked':''}">משימה שלי</span>${MosditTasks.repOf(t)?` <span class="pill">חוזרת ${MosditTasks.REP[t.rep]}</span>`:''}</div><div class="uact">${t.done?'':MosditReminders.button({id:t.key,title:t.name,from:t.due,repeat:MosditTasks.repOf(t),first:t.from})}<button class="btn g" type="button" data-cd="${esc(t.key)}" data-ask="${esc(t.name)}">מחיקה</button></div></li>`};
/* an approximate date goes to the calendar as its last day, the same day that becomes a task */
const calItem=(x,n)=>({id:taskKey(x,n),title:x.data.title,from:x.data.when?n.to:n.from,to:n.to,note:[x.data.when,far(x.data)&&far(x.data)+'.',x.status==='verified'?'':'המועד לא אומת מול המקור. כדאי לבדוק לפני שמסתמכים עליו.',x.data.caution].filter(Boolean).join(' ')});
const dateRow=({x,n},day)=>{const d=x.data,a=n?days(day,n.from):0,has=n&&MosditApp.tasks().some(t=>t.key===taskKey(x,n));
  return `<li class="urow"><div class="uinfo"><h3>${esc(d.title)}</h3><div>${esc(d.when||(n||d).from&&show((n||d).from)+((n?n.to>n.from:d.to)?' עד '+show((n||d).to):''))}${n?' · <b>'+esc(d.when&&a>WEEK?'בקירוב '+left(n,day):left(n,day))+'</b>':''}</div>
  ${d.who?`<small>למי זה נוגע: ${esc(d.who)}</small>`:''}${d.caution?`<span class="unote">${esc(d.caution)}</span>`:''}${links(d)}${noteOf(x)}</div>
  <div>${n&&a<=WEEK?'<span class="pill st-blocked">קרוב</span> ':''}${d.repeat&&d.repeat!=='none'?`<span class="pill">${esc(REPEAT[d.repeat]||'')}</span> `:''}${state(x)}${farPill(d)}${exposed(x)}</div>
  <div class="uact">${n&&d.group!=='vacation'?has?'<span class="note">במשימות שלי</span>':`<button class="btn g" type="button" data-ca="${esc(x.key)}">הוספה למשימות שלי</button>`:''}${n?MosditReminders.button(calItem(x,n)):''}${tools(x)}</div></li>`};
/* The kinds of the user's institutions, by the open list of the Ministry of Education. It only adds marks. When one institution did not
   get an answer nothing is marked, because a mark hides the dates of every other kind. {add: kinds, say: what to tell the user} */
const myInsts=()=>window.MosditDemo&&MosditDemo.on?[]:MosditScope.insts().filter(i=>/^\d{4,9}$/.test(i.code));
async function kindsOfMine(L){const R=window.MosditRegistry,r=await R.schools(L.map(i=>i.code)),add=new Set(),miss=[];
  if([...r.values()].some(v=>v.status==='error'))return {add:[],say:'המאגר של משרד החינוך לא ענה, ולא סומן דבר. אפשר לנסות שוב או לסמן ביד.'};
  for(const i of L){const k=R.kinds(r.get(i.code));if(!k.length)miss.push(i.name||i.code);k.forEach(x=>add.add(x))}
  if(!add.size)return {add:[],say:'סוג המוסד לא נמצא במאגר, ולא סומן דבר. מסמנים ביד.'};
  if(L.some(i=>/^58/.test(i.amuta)))add.add('amuta');
  return {add:[...add],say:`סומן לפי המאגר של משרד החינוך: ${[...add].map(k=>TYPES[k]).join(', ')}.${miss.length?` לא נמצא סוג ל: ${miss.join(', ')}. אם הסוג שלהם לא מסומן, מסמנים אותו ביד, אחרת המועדים שלו לא יוצגו.`:''}${add.has('amuta')?'':' מי שפועל כעמותה או חל״צ מסמן גם את זה.'} סימון שלא מתאים אפשר להוריד.`}}
function calendarPage(m){
  let group='deadline',said='';
  const draw=()=>{if(!m.isConnected)return;const day=today(),near=upcoming(day),D=of('date');
    const rows=group==='tasks'?[]:near.filter(r=>(r.x.data.group||'deadline')===group),T=group==='vacation'?[]:mine().filter(t=>group==='tasks'||(!t.done&&!/^d-/.test(t.key)));
    const all=rows.map(r=>({at:r.at,h:dateRow(r,day)})).concat(T.map(t=>({at:t.due,h:taskRow(t,day)}))).sort((a,b)=>a.at<b.at?-1:a.at>b.at?1:0);
    const month=s=>{const [y,mo]=parts(s);return new Date(y,mo-1,1).toLocaleDateString('he-IL',{month:'long',year:'numeric'})},months=[...new Set(all.map(r=>r.at.slice(0,7)))];
    const past=D.filter(x=>!next(x.data,day)&&fits(x)&&(x.data.group||'deadline')===group).sort((a,b)=>a.data.from<b.data.from?1:-1);
    const picks=(k,o,n)=>`<div role="group" aria-label="${n}"><span class="note">${n}</span><div class="row">${opts(o).map(([v,l])=>`<label class="check"><input type="checkbox" data-cp="${k}" value="${v}" ${pref[k].includes(v)?'checked':''}><span>${esc(l)}</span></label>`).join('')}</div></div>`;
    /* on a phone the dates come first, and the form and the choice are closed above them */
    const small=matchMedia('(max-width:640px)').matches,filter=`<details class="panel"${small?' style="margin-top:12px"':''}${pref.types.length||pref.roles.length||small?'':' open'}><summary>מה מוצג לי${small&&!pref.types.length&&!pref.roles.length?': הכול':''}</summary>${picks('types',TYPES,'סוג המוסד')}${myInsts().length?`<div class="row"><button class="btn g" type="button" id="ckm">סימון לפי המוסדות שלי</button></div><p class="note" id="cks" role="status">${esc(said)||'הסוג נבדק לפי סמל המוסד במאגר הפתוח של משרד החינוך. נשלחים רק סמלי המוסדות.'}</p>`:''}${picks('roles',ROLES,'התפקיד שלי')}<p class="note">בלי סימון מוצגים כל המועדים, חוץ ממועדים של מעונות יום, שמוצגים רק כשמסמנים „מעונות יום”. הבחירה נשמרת בחשבון שלך.</p></details>`,
      add=`${small?'<details class="panel"><summary>הוספת משימה או אירוע</summary>':''}<form class="${small?'':'panel sec '}fl" id="cf" novalidate><label class="f">משימה או אירוע שלי<input id="cn" maxlength="200"></label><label class="f">תאריך<input id="cdt" type="date"></label><label class="f">חזרה<select id="crp"><option value="">לא חוזרת</option>${opts(MosditTasks.REP).map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select></label><div class="row"><button class="btn" type="submit">הוספה</button>${admin()?'<button class="btn g" type="button" data-in="date">+ מועד רשמי</button>':''}</div></form>${small?'</details>':''}`,
      tabs=`<div class="seg btabs sec" role="group" aria-label="מה להציג">${[['deadline','מועדים ומשימות'],['vacation','חופשות'],['tasks','רק המשימות שלי']].map(([k,n])=>`<button type="button" data-cg="${k}" aria-pressed="${group===k}">${n}</button>`).join('')}</div>`;
    m.innerHTML=`<h1>מועדים ומשימות</h1>${lead('המועדים של משרד החינוך ושל הרשויות, יחד עם המשימות שלך. מועד שלא אומת מסומן, וכדאי לבדוק אותו במקור.')}
    ${small?tabs+add+filter:filter+add+tabs}
    ${months.map(k=>`<div class="sec"><h2>${esc(month(k))}</h2><ul class="ulist">${all.filter(r=>r.at.startsWith(k)).map(r=>r.h).join('')}</ul></div>`).join('')||'<div class="empty">אין מועדים להצגה.</div>'}
    ${past.length?`<details class="sec"><summary>מועדים שעברו (${past.length})</summary><ul class="ulist">${past.map(x=>dateRow({x,n:null},day)).join('')}</ul></details>`:''}`;
    m.querySelectorAll('[data-cg]').forEach(b=>b.onclick=()=>{group=b.dataset.cg;draw()});
    m.querySelectorAll('[data-cp]').forEach(c=>c.onchange=async()=>{said='';for(const k of ['types','roles'])pref[k]=[...m.querySelectorAll(`[data-cp="${k}"]:checked`)].map(i=>i.value);
      const cp=c.dataset.cp,v=c.value;draw();const d=m.querySelector('[data-cp]').closest('details');d.open=true;const again=m.querySelector(`[data-cp="${cp}"][value="${v}"]`);if(again)again.focus();
      try{await Backend.setPrefs({cal_types:pref.types,cal_roles:pref.roles})}catch(e){fail(e)}});
    const km=m.querySelector('#ckm');if(km)km.onclick=async()=>{km.disabled=true;const me=run,st=m.querySelector('#cks');st.textContent='בודק…';let r;
      try{r=await kindsOfMine(myInsts())}catch(e){r={add:[],say:'הבדיקה לא הצליחה, ולא סומן דבר. אפשר לסמן ביד.'}}
      if(me!==run)return;const add=r.add.filter(k=>!pref.types.includes(k));said=r.say;
      if(add.length){pref.types=pref.types.concat(add);try{await Backend.setPrefs({cal_types:pref.types,cal_roles:pref.roles})}catch(e){fail(e)}if(me!==run)return}
      if(!m.isConnected||!m.querySelector('#ckm'))return;draw();const b=m.querySelector('#ckm');b.closest('details').open=true;b.focus();const t=m.querySelector('#cks');t.textContent='';t.textContent=said};
    m.querySelectorAll('[data-ca]').forEach(b=>b.onclick=async()=>{b.disabled=true;const x=find(b.dataset.ca),n=next(x.data,day);
      if(await MosditApp.putTask({kind:'task',key:taskKey(x,n),name:x.data.title.slice(0,200),src:'ext',done:false,due:x.data.when?n.to:n.from>=day?n.from:n.to,ts:Date.now()}))toast('נוסף למשימות שלך');draw()});
    m.querySelectorAll('[data-cd]').forEach(b=>b.onclick=async()=>{await MosditApp.delTask(b.dataset.cd);draw()});
    m.querySelector('#cf').onsubmit=async e=>{e.preventDefault();const name=m.querySelector('#cn').value.trim(),due=m.querySelector('#cdt').value,rep=m.querySelector('#crp').value,same=s=>s.trim().replace(/\s+/g,' ');
      if(!name||!isDay(due))return toast(name?'בחרו תאריך':'כתבו מה צריך לעשות');
      /* the calendar already brings this date back by itself */
      if(rep&&of('date').some(x=>!daycare(x)&&x.data.repeat===rep&&same(x.data.title)===same(name)))return toast('המועד הזה כבר ביומן וחוזר לבד. מוסיפים אותו למשימות מהשורה שלו.');
      if(await MosditApp.newTask({kind:'task',key:'k'+Date.now().toString(36),name,src:'self',done:false,due,...(rep?{rep,from:due}:{}),ts:Date.now()})){toast('נוסף');draw()}};
    wire(m,draw)};
  /* a task that moved to its next time is drawn again in its new place */
  api.tasksChanged=k=>{const t=MosditApp.tasks().find(x=>x.key===k);if(!t||!t.rep||!m.isConnected)return;draw();const b=m.querySelector(`[data-tk="${CSS.escape(k)}"]`);if(b)b.focus({preventScroll:true})};
  draw()}

/* ---------- the top of every screen, and the reminders on the dashboard ---------- */
const own=id=>id.startsWith('edit-')?'new-topic':id;
function head(m){
  const id=location.hash.slice(1)||'dashboard',tab=m.querySelector('[data-bt][aria-pressed=true]'),h=m.querySelector('h1');if(!h)return;
  const key=tab&&tab.dataset.bt!=='calc'?tab.dataset.bt:own(id)==='mitar'?'budget':own(id);
  let box=m.querySelector('[data-info-head]');
  if(!box||box.dataset.infoHead!==key){const x=find('screen:'+key),rn=rulesAt(key);
    let l=m.querySelector('.lead');if(box)box.remove();
    if(l&&l.dataset.was!==undefined){l.textContent=l.dataset.was;delete l.dataset.was}
    if(x||rn){const prep=x?list(x.data.prep):[],say=x&&x.data.text;
      if(!l&&x){l=document.createElement('p');l.className='lead';h.after(l)}
      /* on the screens of the system the line under the title holds live details, so it stays and the text is added below */
      const live=['admin','account','activity','support','license','members'].includes(key);
      if(say&&!live){l.dataset.was=l.textContent;l.textContent=x.data.text}
      box=document.createElement('div');box.dataset.infoHead=key;box.className='info-head';
      /* a tab may have a guide of its own, by its key. It links to the screen, because a tab has no address */
      const G=of('faq').filter(y=>inGuide(y)&&usable(y)),g=x&&G.find(y=>y.key==='faq:g-'+key)||x&&G.find(y=>y.data.go===key);
      box.innerHTML=`${live&&say?`<p class="note">${esc(x.data.text)}</p>`:''}${prep.length||g||rn||admin()?`<div class="row">${prep.length?'<button class="btn g" type="button" aria-expanded="false">מה צריך להכין</button>':''}${g?'<a class="btn g" href="#help" data-gd>איך משתמשים</a>':''}${rn?`<a class="btn g" href="#rules" data-ru>נהלי משרד החינוך (${rn})</a>`:''}${x&&admin()?`<small>${exposed(x)}</small>`:''}</div>`:''}${prep.length?`<div class="panel" hidden><h2>מה צריך להכין</h2><ul class="vlist">${prep.map(p=>`<li>${esc(p)}</li>`).join('')}</ul></div>`:''}`;
      const b=box.querySelector('button');if(b)b.onclick=()=>{const p=box.querySelector('.panel');p.hidden=!p.hidden;b.setAttribute('aria-expanded',!p.hidden)};
      const gd=box.querySelector('[data-gd]');if(gd)gd.onclick=()=>{helpAt=g.key};
      const ru=box.querySelector('[data-ru]');if(ru)ru.onclick=()=>{api.rules.want=key};
      (l||h).after(box)}}
  if(id==='dashboard'&&!m.querySelector('[data-soon]')&&of('date').length){const day=today();
    const up=due(day,SOON);
    const s=document.createElement('section');s.className='panel info-soon';s.dataset.soon='1';
    const li=(name,at,hot,note,d)=>`<li><span class="t">${esc(name)}${note?` <span class="pill st-pending">${esc(note)}</span>`:''}${farPill(d)}</span><span class="${hot?'pill st-blocked':'note'}">${esc(at)}</span></li>`;
    const R=up.map(({x,n})=>li(x.data.title,left(n,day),days(day,n.from)<=WEEK,x.status==='unverified'?STATUS.unverified:'',x.data));
    s.innerHTML=`<h2>מועדים קרובים</h2>${R.length?`<ul class="tlist">${R.slice(0,8).join('')}</ul>`:'<p class="note">אין מועדים ב-30 הימים הקרובים.</p>'}<a href="#calendar">${R.length>8?`לכל המועדים (עוד ${R.length-8} בקרוב)`:'לכל המועדים'}</a>`;
    /* the user may have it as a tab of the box (M-239), instead of under it */
    const w=m.querySelector('.wins'),t=m.querySelector('[data-dates]');if(t){t.replaceChildren(...s.childNodes);t.dataset.soon='1';const n=m.querySelector('[data-box=dates] .n');n.hidden=false;n.innerHTML=R.length+'<span class="vh"> מועדים</span>'}else if(w)w.after(s)}}
let eye=null;
/* a screen may draw itself again (tabs, a saved item, data that arrived), so the top is put back when that happens */
function watch(m){if(eye)eye.disconnect();eye=new MutationObserver(()=>head(m));eye.observe(m,{childList:true});head(m)}

const PAGES={info:['info','מרכז מידע',infoPage],calendar:['date','מועדים ומשימות',calendarPage],help:['faq','עזרה',helpPage]};
/* the calendar is open also before any date was published, since it holds the user's own tasks */
const open=()=>Object.entries(PAGES).filter(([id,[k]])=>api.installed&&(admin()||id==='calendar'||of(k).length));
const api=window.MosditInfo={
  installed:false,next,tasksChanged(){},
  /* for procedure.js. flowAt: the one that was asked for. dateOf: the last day of an official date, and the key of its task */
  flowAt:'',links,farPill,
  /* for rules.js. want: the screen it was opened from */
  rules:{want:'',list:()=>subjects,ready:()=>ready,load:()=>loadRules(run)},badge:x=>state(x)+exposed(x),async flows(){await ready;return of('info').filter(isFlow)},
  dateOf(k){const x=find(k);if(!x||x.kind!=='date'||!isDay(x.data.from))return null;const n={from:x.data.from,to:isDay(x.data.to)?x.data.to:x.data.from};return {at:n.to,task:taskKey(x,n),far:farPill(x.data)}},
  /* not awaited: the site opens at once, and the texts join when they arrive */
  start(redraw){C=[];subjects=[];api.installed=false;onLoad=redraw;const me=run+1;
    ready=Promise.all([load(),Backend.user().then(u=>{const v=(u&&u.user_metadata)||{};if(me===run)pref={types:list(v.cal_types).filter(k=>TYPES[k]),roles:list(v.cal_roles).filter(k=>ROLES[k])}}).catch(()=>{})]).then(()=>{if(me===run)onLoad()})},
  stop(){run++;C=[];subjects=[];api.rules.want='';api.installed=false;api.flowAt='';pref={types:[],roles:[]};word='';infoTab='info';helpTab='';helpWord='';helpAt='';if(eye)eye.disconnect()},
  watch,head,has:id=>Object.hasOwn(PAGES,id),
  /* the nearest date to report by, for the first screen: {title, from, left}. page: the calendar is open to this user */
  async nearest(){await ready;const day=today(),r=due(day)[0];return {page:open().some(([id])=>id==='calendar'),next:r?{title:r.x.data.title,from:r.at,left:left(r.n,day)}:null}},
  nav:a=>open().map(([id,[,n]])=>a(id,n)+(id==='info'&&subjects.length?a('rules','נהלי משרד החינוך'):'')).join('')+(subjects.length&&!open().some(([id])=>id==='info')?a('rules','נהלי משרד החינוך'):''),
  async page(m,id){m.innerHTML=`<h1>${PAGES[id][1]}</h1><p class="note">טוען…</p>`;await ready;if(!m.isConnected)return;
    if(!api.installed)m.innerHTML=`<h1>${PAGES[id][1]}</h1><div class="empty">המסך הזה עוד לא פעיל.</div>`;else PAGES[id][2](m)},
  search(){return open().length?[{name:'מידע, מועדים ועזרה',entries:open().map(([id,[,n]])=>({href:id,title:n,more:''})).concat(subjects.length?[{href:'rules',title:'נהלי משרד החינוך',note:'לפי נושא',more:subjects.map(s=>s.name).join(' ')}]:[],of('info').map(x=>({href:'info',title:x.data.title,note:x.data.cat,more:[x.data.text,x.data.who,...list(x.data.steps)].join(' ')})))
    .concat(of('date').filter(x=>!daycare(x)).map(x=>{const n=next(x.data,today());return {href:'calendar',title:x.data.title,note:x.data.when||(n?show(n.from):'עבר'),more:x.data.who||''}}),of('faq').filter(usable).map(x=>({href:'help',title:x.data.q,note:x.data.cat,more:[x.data.a,...list(x.data.steps)].join(' ')})))}]:[]}
};
})();
