/* backup.js: one encrypted file with everything this browser keeps for the user, and a restore from it (M-196).
   Nothing is sent to the server. The file is sealed with a password the user chooses (MosditPayments.seal), and is
   handed over by MosditExport. A restore writes what is missing here, and replaces only what the user ticked and then
   approved in a separate window. What is here and not in the file is never touched.
   It also asks the browser not to delete the data, and tells the user when the browser did (M-209). */
(function(){
"use strict";
const APP='mosdit-backup',MIN=10,DAY=864e5,EVERY=14,FIRST=7,SNOOZE=7;
const MAXFILES=100*1048576,MAXREAD=300*1048576; // everything is held in memory while it is encrypted
/* A new LocalFiles note gets a line here: its name on the screen, and what its data must be */
const list=Array.isArray,obj=x=>!!x&&typeof x==='object'&&!list(x),sealed=x=>typeof x==='string';
/* what a screen goes over row by row must be rows */
const rows=(x,...keys)=>list(x)&&x.every(r=>obj(r)&&keys.every(k=>list(r[k])&&r[k].every(obj)));
const NOTES={timetable:['מערכת שעות ותכנון משרה',obj],orgbudget:['תקציב שנתי ופעילויות',x=>rows(x,'parts','acts')&&x.every(b=>rows(b.acts,'items')&&b.acts.every(a=>a.items.every(i=>typeof i.name==='string')))],cash:['מצב הבנקים ותחזית',x=>obj(x)&&rows(x.accounts||[])&&rows(x.plan||[])&&(x.accounts||[]).every(a=>rows(a.rows||[])&&(a.rows||[]).every(r=>typeof r.date==='string'))],parents:['תשלומי הורים',x=>rows(x,'kids','charges','pays')&&x.every(s=>obj(s.over))],
  people:['פרטי עובדים',sealed],'people-more':['פרטי עובדים, מעסיקים ושיוך',sealed],'strength-audit':['הכנה לביקורת איתנות',obj],'strength-accounts':['שיוך חשבונות במודל האיתנות',obj],'vacation-plan':['תכנון חופשות',x=>obj(x)&&rows(x.types)&&rows(x.vacs,'hours')&&x.vacs.length>0],'vacation-bodies':['תכנון חופשות לפי מוסד',x=>obj(x)&&rows(x.list,'types','vacs')&&x.list.every(p=>rows(p.vacs,'hours')&&p.vacs.length>0)],
  absence:['היעדרויות ומילוי מקום',obj],scenarios:['תרחישים לשלוש שנים',obj],monthly:['הערות לדוח החודשי',obj],menu:['התאמת התפריט',obj],fundtrack:['מעקב הפקדות לקופות',obj],ministryuse:['שימוש בתקציב משרד החינוך',obj],
  procedure:['סימון צעדים בתהליכים מודרכים',x=>obj(x)&&obj(x.by)],
  banktrial:['מאזן מתנועות בנק, העברות וסעיפים שנבחרו',x=>obj(x)&&obj(x.by)],
  payers:['שמות המשלמים בתשלומי ההורים של המוסד',x=>obj(x)&&Object.values(x).every(list)]};
const known=n=>Object.hasOwn(NOTES,n),label=n=>known(n)?NOTES[n][0]:'נתונים נוספים ('+n+')';
const fail=t=>Object.assign(new Error(t),{user:t});
const SKIP=['scope','backup','steps','timetable-more','absence-more','monthly-more']; // the choice at the top of the screen, when the last backup was made, whether the first steps are hidden, and what the notes themselves already hold (localfiles.js, heal)
const AUDIT='audit:'; // files of an audit go with its note, which refers to them
const L=()=>window.LocalFiles,esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day=t=>t?new Date(t).toLocaleDateString('he-IL'):'',files=n=>n===1?'קובץ אחד':n+' קבצים',mb=n=>n<1048576?Math.max(1,Math.round(n/1024))+' KB':(n/1048576).toFixed(1)+' MB';
const isAudit=f=>String(f.type).startsWith(AUDIT);
const b64=async b=>{const u=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)};
const un64=s=>{const t=atob(s),u=new Uint8Array(t.length);for(let i=0;i<t.length;i++)u[i]=t.charCodeAt(i);return u};

/* ---------- what this browser keeps ---------- */
/* {notes:[{name,ts,data}], files:[row, with its blob]} */
async function collect(uid){
  const rows=await L().all(uid),notes=[];
  for(const r of rows)if(r.type==='note'&&!SKIP.includes(r.name))try{notes.push({name:r.name,ts:r.ts,data:JSON.parse(await r.blob.text())})}catch(e){}
  const audit=notes.some(n=>n.name==='strength-audit');
  return {notes,files:rows.filter(r=>r.type!=='note'&&(audit||!isAudit(r)))}}
const weight=fs=>fs.reduce((s,f)=>s+(f.size||0),0);
async function pack(uid,have,withFiles){
  const files=[];if(withFiles)for(const {blob,uid:_,...f} of have.files)files.push({...f,data:await b64(blob)});
  return {v:1,at:Date.now(),owner:uid,left:withFiles?0:have.files.length,notes:have.notes,files}}

/* A file is input like any other: only known fields of the right kind come in. null = not a backup */
const NAME=/^[a-z][a-z0-9-]{0,39}$/,ID=/^[a-z0-9]{6,40}$/;
function clean(o,uid){
  if(!o||o.v!==1||!list(o.notes)||!list(o.files))return null;
  const time=t=>Number.isFinite(t)&&t>0?Math.min(t,Date.now()):0,seen=new Set(),other=o.owner!==uid;
  /* From another account the files get other ids, the same each time, so they never meet the files of that account here */
  const own=id=>other?id+'x'+uid.replace(/[^a-z0-9]/g,'').slice(0,12):id;
  const once=k=>!seen.has(k)&&!!seen.add(k);
  const files=o.files.filter(f=>f&&ID.test(f.id)&&typeof f.data==='string'&&f.type!=='note'&&once('f'+f.id)).map(f=>{const u=un64(f.data),mime=/^[\w.+-]+\/[\w.+-]+$/.test(f.mime)?f.mime:'';
    return {id:own(f.id),old:f.id,month:String(f.month||'').slice(0,7),type:String(f.type||'').slice(0,200),name:String(f.name||'').slice(0,255),mime,size:u.length,ts:time(f.ts),blob:new Blob([u],{type:mime})}});
  const notes=o.notes.filter(n=>n&&NAME.test(n.name)&&!SKIP.includes(n.name)&&(known(n.name)?NOTES[n.name][1](n.data):obj(n.data)||list(n.data))&&once('n'+n.name)).map(n=>{
    let s=JSON.stringify(n.data);if(other&&n.name==='strength-audit')for(const f of files)s=s.split(JSON.stringify(f.old)).join(JSON.stringify(f.id));
    return {name:n.name,ts:time(n.ts),data:JSON.parse(s)}});
  return {at:time(o.at),other,left:Number(o.left)||0,lost:o.notes.length-notes.length+o.files.length-files.length,notes,files}}

/* What a restore would do with each part of the file: 'new' (missing here), 'same', or 'differs' (it would replace) */
function compare(bk,have){
  const here=new Map(have.notes.map(n=>[n.name,n])),ids=new Set(have.files.map(f=>f.id)),miss=fs=>fs.filter(f=>!ids.has(f.id)),out=[];
  for(const n of bk.notes){const h=here.get(n.name),add=n.name==='strength-audit'?miss(bk.files.filter(isAudit)):[];
    const same=h&&JSON.stringify(h.data)===JSON.stringify(n.data);
    out.push({key:'n:'+n.name,name:label(n.name),note:same?null:n,files:add,state:!h?'new':!same?'differs':add.length?'new':'same',ts:n.ts,here:h?h.ts:0})}
  for(const [key,name,fit] of [['f:month','קבצים ששמרת במסך התקציב',f=>f.month],['f:docs','קבצים שצורפו למסמכים',f=>!f.month]]){
    const all=bk.files.filter(f=>!isAudit(f)&&fit(f)),add=miss(all);if(all.length)out.push({key,name,note:null,files:add,state:add.length?'new':'same',ts:0,here:0,all:all.length})}
  return out}
const mark=p=>p.map(x=>x.key+x.state+x.here+'/'+x.files.length).join();
/* Writes the chosen parts, all or nothing */
async function write(uid,chosen,have){
  const rows=[],gone=[];
  for(const x of chosen){if(x.note){rows.push({name:x.note.name,note:x.note.data,ts:x.note.ts||Date.now()});
      /* files of the audits that are being replaced, unless the new note uses them too */
      if(x.note.name==='strength-audit'){const s=JSON.stringify(x.note.data);have.files.filter(f=>isAudit(f)&&!s.includes(JSON.stringify(f.id))).forEach(f=>gone.push(f.id))}}
    for(const {old,...f} of x.files)rows.push(f)}
  await L().putAll(uid,rows,gone)}

/* ---------- a browser that deletes what it keeps (M-209) ---------- */
/* Safari, and every browser on an iPhone or iPad, deletes the data of a site that was not used for 7 days:
   webkit.org "Updates to Storage Policy", MDN "Storage quotas and eviction criteria", checked 24.12.2026.
   Data that the browser agreed to keep (navigator.storage.persist) is left out of that. */
const UA=navigator.userAgent,FIREFOX=/Firefox\//.test(UA),WEBKIT=/AppleWebKit/.test(UA)&&!/Chrome\/|Chromium\/|Edg\/|Android/.test(UA);
/* the kind of browser and device, without versions or anything that identifies this one */
const KIND=(/Edg(A|iOS)?\//.test(UA)?'Edge':/OPR\//.test(UA)?'Opera':/Firefox\/|FxiOS\//.test(UA)?'Firefox':/Chrome\/|CriOS\//.test(UA)?'Chrome':/Safari\//.test(UA)?'Safari':'דפדפן אחר')+', '+
  (/iPhone|iPad/.test(UA)||/Macintosh/.test(UA)&&navigator.maxTouchPoints>1?'iPhone או iPad':/Android/.test(UA)?'Android':/Windows/.test(UA)?'Windows':/Macintosh/.test(UA)?'Mac':'מחשב');
const kept=async()=>{try{return await navigator.storage.persisted()}catch(e){return false}};
/* Chrome, Edge and Safari answer by themselves. Firefox asks the user, so there it is asked only from the button on the backup screen */
const ask=async()=>{try{return await kept()||await navigator.storage.persist()}catch(e){return false}};
const MARK=6*DAY,PREF='local_data'; // the user's own details on the server: {kind of browser: the last day data was seen in it}
const marks=u=>{const v=(u&&u.user_metadata||{})[PREF],o={};if(obj(v))for(const [k,d] of Object.entries(v).slice(0,8))if(k.length<40&&/^\d{4}-\d\d-\d\d$/.test(d))o[k]=d;return o};
async function setMark(date){const o=marks(await Backend.user());if(!date&&!o[KIND])return;if(date)o[KIND]=date;else delete o[KIND];await Backend.setPrefs({[PREF]:o})}
/* after the user deleted everything here: it is not a loss */
const forget=async()=>{looked='';try{await setMark('')}catch(e){}};

/* ---------- the reminder ---------- */
/* note: {ts: last backup, seen: when data was first noticed, later: do not ask before, marked: when the server was last told
   that there is data here, gone: {at} data was here and is not any more}. newest: when the data last changed.
   risky: the browser may delete the data after a week, so the reminder comes sooner */
function due(note,newest,now,risky){const n=note||{};if(!newest||n.later>now)return '';
  if(n.ts)return newest>n.ts&&now-n.ts>=(risky?FIRST:EVERY)*DAY?'old':'';
  return n.seen&&now-n.seen>=(risky?1:FIRST)*DAY?'never':''}
const read=async uid=>{const n=await L().getNote(uid,'backup');return obj(n)?n:null},put=(uid,x)=>L().setNote(uid,'backup',x);
let looked=''; // the user whose empty browser was already compared with the server
/* for the list on the first screen: {title, why, button, later()}, when the data that was here is gone or it is time for a backup */
async function reminder(){
  if(MosditDemo.on||!L()||!L().available())return null;
  const uid=await Backend.uid(),rows=(await L().list(uid)).filter(r=>r.type!=='note'||!SKIP.includes(r.name)),now=Date.now();let n=await read(uid);
  const line=(title,why,button,done)=>({title,why,button,later:async()=>{try{await put(uid,done(await read(uid)||{}))}catch(e){}}});
  if(!rows.length&&!n){if(looked===uid)return null;looked=uid;
    const at=marks(await Backend.user())[KIND];if(!at)return null;
    await put(uid,n={gone:{at}})}
  if(n&&obj(n.gone))return line('שחזור מגיבוי',`נתונים ששמרת בדפדפן מאותו סוג (${KIND}) עד ${day(n.gone.at)} לא נמצאים כאן. אם זה אותו מכשיר, הם נמחקו ממנו, ואפשר להחזיר אותם מקובץ גיבוי.`,'זה מכשיר אחר, או שאין צורך',({gone,...x})=>x);
  if(!rows.length)return null;
  if(!n)await put(uid,n={seen:now});else if(!n.ts&&!n.seen)await put(uid,n={...n,seen:now});
  const safe=FIREFOX?await kept():await ask();
  if(!(now-n.marked<MARK)){await setMark(MosditLicense.todayIL());await put(uid,n={...(await read(uid)||n),marked:now})}
  if(!MosditExport.free('download'))return null;
  const risky=WEBKIT&&!safe,why=due(n,Math.max(...rows.map(r=>r.ts)),now,risky);
  return why?line('גיבוי הדפדפן',(why==='old'?`יש נתונים שהשתנו מאז הגיבוי האחרון, ב-${day(n.ts)}.`:'יש נתונים ששמורים רק בדפדפן הזה, בלי גיבוי.')+(risky?' הדפדפן הזה מוחק נתונים של אתר שלא השתמשו בו שבוע.':''),'להזכיר בעוד שבוע',x=>({...x,later:Date.now()+SNOOZE*DAY})):null}

/* ---------- the screen (route #backup) ---------- */
async function page(m){
  m.innerHTML='<h1>גיבוי הדפדפן ושחזור</h1><p class="note">טוען…</p>';const wait=m.firstElementChild;
  let uid,have,last,safe=false;
  try{if(!L()||!L().available()||!window.crypto||!crypto.subtle)throw 0;uid=await Backend.uid();await MosditPeople.flush();have=await collect(uid);last=await read(uid);safe=await kept()}
  catch(e){if(wait.isConnected)m.innerHTML='<h1>גיבוי הדפדפן ושחזור</h1><div class="empty">אי אפשר לקרוא את מה ששמור בדפדפן הזה, ולכן אי אפשר לגבות או לשחזר בו. רעננו את הדף ונסו שוב.</div>';return}
  if(!wait.isConnected)return;
  const size=weight(have.files),fit=size<=MAXFILES,names=have.notes.map(n=>[label(n.name),n.ts]),none=!names.length&&!have.files.length,$=s=>m.querySelector(s);
  m.innerHTML=`<h1>גיבוי הדפדפן ושחזור</h1><p class="lead">חלק מהנתונים שמורים רק בדפדפן הזה. ניקוי הדפדפן או החלפת מחשב מוחקים אותם, והגיבוי הזה מחזיר אותם, גם במכשיר אחר.</p><p><a href="#account">חזרה לחשבון ואבטחה</a></p>
  <div class="acc"><section class="panel"><h2>הורדת גיבוי</h2>${none?'<p>אין עדיין נתונים ששמורים בדפדפן הזה.</p>':`
   <p>${last&&last.ts?`הגיבוי האחרון מהדפדפן הזה: ${esc(day(last.ts))}.`:'עוד לא נעשה גיבוי מהדפדפן הזה.'} בקובץ ייכללו:</p>
   <ul>${names.map(([n,t])=>`<li>${esc(n)} <small class="note">עודכן ${esc(day(t))}</small></li>`).join('')}${have.files.length?`<li>${files(have.files.length)}, ${mb(size)}</li>`:''}</ul>
   <form id="bk" novalidate>${have.files.length?`<label class="check"><input type="checkbox" id="bk-f" ${fit?'checked':'disabled'}> לכלול גם את הקבצים</label>${fit?'':`<p class="note">הקבצים גדולים מדי לגיבוי אחד (עד ${mb(MAXFILES)}). את הקבצים מורידים במסכים שלהם.</p>`}`:''}
    <label class="f">סיסמה לגיבוי (לפחות ${MIN} תווים)<input id="bk-1" type="password" autocomplete="new-password" dir="ltr"></label>
    <label class="f">הסיסמה שוב<input id="bk-2" type="password" autocomplete="new-password" dir="ltr"></label>
    <p><b>בלי הסיסמה אי אפשר לשחזר.</b> היא לא נשמרת בשום מקום, ואף אחד לא יכול לאפס אותה, גם לא מנהל המערכת. כדאי לרשום אותה במקום בטוח, לא ליד הקובץ.</p>
    <button class="btn" type="submit">הורדת גיבוי מוצפן</button><p class="note" id="bk-m" role="alert"></p></form>`}
   ${none?'':`<h3>האם הדפדפן ישמור את הנתונים</h3><p id="bk-k"></p>`}
   <p class="note">לא נכללים: מה ששמור בשרת (מורידים במסך „חשבון ואבטחה”), ורשימות שלא נשמרות בדפדפן, כמו תשלומים ומצבת תלמידים. להן יש קובץ מוצפן במסך שלהן.</p></section>
  <section class="panel"><h2>שחזור מגיבוי</h2><p>קודם מוצג מה יש בקובץ. מה שכבר קיים כאן לא יוחלף בלי אישור שלך.</p>
   <form id="rs" novalidate><label class="f">קובץ הגיבוי<input id="rs-f" type="file" accept=".mosdit"></label><label class="f">סיסמת הגיבוי<input id="rs-p" type="password" autocomplete="off" dir="ltr"></label>
   <button class="btn g" type="submit">פתיחת הגיבוי</button><p class="note" id="rs-m" role="alert"></p></form><div id="rs-l"></div></section></div>`;
  const busy=(f,on)=>f.querySelectorAll('input,button').forEach(x=>{if(on){x.dataset.was=x.disabled?1:'';x.disabled=true}else x.disabled=!!x.dataset.was});

  if(!none){const k=$('#bk-k'),tell=t=>{if(safe){k.textContent='הדפדפן הזה אישר לשמור את הנתונים לאורך זמן. הם עדיין נמחקים כשמנקים את נתוני הגלישה, ולכן הגיבוי נחוץ.';return}
    k.innerHTML=`${esc(t||'הדפדפן הזה לא התחייב לשמור את הנתונים.')} ${WEBKIT?'הוא מוחק נתונים של אתר שלא השתמשו בו שבוע. כדאי להיכנס למערכת לפחות פעם בשבוע, ולהוריד גיבוי אחרי כל שינוי חשוב.':'הוא עלול למחוק אותם כשהמקום במכשיר נגמר.'} <button class="link" type="button">לבקש מהדפדפן לשמור</button>`;
    k.querySelector('button').onclick=async e=>{e.target.disabled=true;safe=await ask();if(!k.isConnected)return;tell('הדפדפן לא אישר את הבקשה. אפשר לנסות שוב אחרי כמה ימי שימוש.');k.tabIndex=-1;k.focus()}};tell()}
  if(!none)$('#bk').onsubmit=async e=>{e.preventDefault();const f=e.target,w=$('#bk-1').value,x=$('#bk-m'),all=!!($('#bk-f')||{}).checked;
    const no=(t,id)=>{x.textContent=t;$(id).focus()};
    if([...w].length<MIN)return no(`הסיסמה צריכה לפחות ${MIN} תווים.`,'#bk-1');if(w!==$('#bk-2').value)return no('הסיסמאות לא זהות.','#bk-2');
    busy(f,true);x.textContent='מצפין… בקבצים גדולים זה לוקח קצת זמן.';
    try{const now=await collect(uid),d=await pack(uid,now,all),body=await MosditPayments.seal(d,w,APP);
      if(!f.isConnected)return;
      const ok=await MosditExport.file({what:'גיבוי הדפדפן, קובץ מוצפן',count:d.notes.length+d.files.length,name:'mosdit-backup-'+MosditLicense.todayIL()+'.mosdit',body});
      if(!ok){x.textContent='הגיבוי לא ירד.';return}
      /* without the files it is not a full backup, so the reminder goes on */
      if(!d.left){const {later,seen,...x}=await read(uid)||{};last={...x,ts:d.at};await put(uid,last)}
      $('#bk-1').value=$('#bk-2').value='';x.textContent=`הגיבוי ירד${d.left?', בלי הקבצים':''}. כדאי לבדוק שהקובץ נמצא בהורדות, ולהעביר אותו למקום בטוח מחוץ למכשיר הזה.`;
    }catch(er){x.textContent='הגיבוי נכשל. ייתכן שאין מספיק זיכרון במכשיר. אפשר לנסות בלי הקבצים.'}
    finally{busy(f,false)}};

  $('#rs').onsubmit=async e=>{e.preventDefault();const f=e.target,x=$('#rs-m'),fl=$('#rs-f').files[0],w=$('#rs-p').value,box=$('#rs-l');box.innerHTML='';
    if(!fl){x.textContent='קודם בוחרים את קובץ הגיבוי.';return $('#rs-f').focus()}if(!w){x.textContent='צריך להקליד את סיסמת הגיבוי.';return $('#rs-p').focus()}
    busy(f,true);x.textContent='פותח…';
    try{
      let t='',app='';if(fl.size<=MAXREAD)try{t=await fl.text();app=JSON.parse(t).app}catch(er){}
      if(app!==APP){x.textContent=/^mosdit-/.test(app)?'זה גיבוי של מסך אחד, ולא של כל הדפדפן. טוענים אותו במסך שלו.':'זה לא קובץ גיבוי של המערכת. דבר לא השתנה.';return}
      let bk=null;try{bk=clean(await MosditPayments.unseal(t,w,APP),uid)}catch(er){}
      if(!f.isConnected)return;
      if(!bk){x.textContent='הקובץ לא נפתח: הסיסמה שגויה או שהקובץ פגום. דבר לא השתנה.';return}
      $('#rs-p').value='';x.textContent='';await show(bk)
    }catch(er){x.textContent='הקריאה נכשלה, ודבר לא השתנה. נסו שוב.'}finally{busy(f,false)}};

  async function show(bk){
    await MosditPeople.flush();const cur=await collect(uid),plan=compare(bk,cur),box=$('#rs-l');if(!box)return;
    const what=p=>p.state==='same'?'זהה למה שיש כאן':p.state==='new'?(p.files.length&&!p.note?`יתווספו ${files(p.files.length)}${p.all>p.files.length?`, מתוך ${p.all}`:''}`:'לא קיים כאן, יתווסף'):
      `קיים כאן ושונה. כאן עודכן ${day(p.here)}, בגיבוי ${day(p.ts)||'ללא תאריך'}.${p.here>p.ts?' מה שכאן חדש יותר.':''}`;
    const can=plan.some(p=>p.state!=='same');
    box.innerHTML=`<h3 tabindex="-1">בגיבוי מ-${esc(day(bk.at))}</h3>${bk.other?'<p><span class="pill st-pending">שימו לב</span> הגיבוי נעשה בחשבון אחר. מה שתשחזרו יישמר בחשבון הזה.</p>':''}${bk.left?'<p>הגיבוי נעשה בלי הקבצים, והם לא ישוחזרו.</p>':''}${bk.lost?'<p>חלק מהתוכן בקובץ לא מוכר למערכת, ולא ישוחזר.</p>':''}
     ${plan.length?`<ul class="bk">${plan.map((p,i)=>`<li><label class="check"><input type="checkbox" data-i="${i}" ${p.state==='new'?'checked':p.state==='same'?'disabled':''}> ${p.state==='differs'?'להחליף: ':''}${esc(p.name)}</label><small class="note">${esc(what(p))}</small></li>`).join('')}</ul>`:'<p>אין בקובץ נתונים.</p>'}
     ${can?`<p class="note">אחרי השחזור המערכת נטענת מחדש. רשימות שפתוחות ולא נשמרות בדפדפן, כמו תשלומים ומצבת תלמידים, ייסגרו, ולכן קודם שומרים אותן לקובץ. אם המערכת פתוחה גם בלשונית אחרת, סוגרים אותה.</p><button class="btn" type="button" id="rs-go">שחזור מה שסומן</button><p class="note" id="rs-e" role="alert"></p>`:plan.length?'<p>הכול כבר נמצא כאן. אין מה לשחזר.</p>':''}`;
    box.querySelector('h3').focus();if(!can)return;
    const go=$('#rs-go'),msg=t=>{$('#rs-e').textContent=t};
    const run=async chosen=>{
      await MosditPeople.flush();const now=await collect(uid);
      /* changed since it was shown, for example in another tab: nothing is written, and it is shown again */
      if(mark(compare(bk,now))!==mark(plan)){await show(bk);throw fail('הנתונים כאן השתנו בינתיים, ודבר לא שוחזר. סגרו את החלון ובדקו שוב את הרשימה.')}
      try{await write(uid,chosen,now)}catch(e){throw fail('השחזור נכשל, ודבר לא השתנה. ייתכן שאין מספיק מקום במכשיר.')}
      const full=!bk.left&&!cur.notes.length&&!cur.files.length&&chosen.length===plan.length;
      try{const {gone,...x}=await read(uid)||{};if(full||gone)await put(uid,full?{ts:bk.at,...(x.marked?{marked:x.marked}:{})}:x)}catch(e){}
      MosditAuth.toast('השחזור הושלם');await MosditAuth.restart()};
    go.onclick=async()=>{
      const chosen=[...box.querySelectorAll('[data-i]:checked')].map(c=>plan[c.dataset.i]),over=chosen.filter(p=>p.state==='differs');
      if(!chosen.length)return msg('לא סומן מה לשחזר.');msg('');
      if(over.length)return MosditAccountData.confirmStep({title:'להחליף את מה ששמור כאן?',yes:'החלפה',run:()=>run(chosen),
        gone:over.map(p=>`${p.name}: מה שכאן, מ-${day(p.here)}, יוחלף במה שבגיבוי${p.ts?', מ-'+day(p.ts):''}`),stays:'את מה שיוחלף אי אפשר להחזיר. אם הוא עוד נחוץ, קודם מורידים גיבוי של מה שיש כאן.'},go);
      go.disabled=true;try{await run(chosen)}catch(e){go.disabled=false;MosditAuth.toast(e.user||MosditAuth.heb(e))}}}
}
/* NAMES, SKIP: for the test that every note is listed (tests/site/backup.test.js) */
window.MosditBackup=Object.freeze({NAMES:Object.freeze(Object.keys(NOTES)),SKIP:Object.freeze(SKIP),page,reminder,forget,collect,pack,clean,compare,write,due,APP});
})();
