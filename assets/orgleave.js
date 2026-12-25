/* orgleave.js: when an institution or an owner leaves (M-112): a copy of everything the institution keeps in the database,
   and an orderly closing. A section at the end of #members, and a line in the list on the first screen while a closing is open.
   Who may do what, the second person and the waiting days are decided in the database (supabase/org-leave.sql); this only
   follows it. Until that file is installed nothing of this appears. There is no button that erases, by design. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dt=v=>v?new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'}):'',day=v=>v?MosditLicense.show(v):'',toast=t=>MosditAuth.toast(t);
const ERR=[[/name does not match/,'השם שהוקלד לא זהה לשם שמופיע כאן.'],[/already closing/,'כבר יש בקשת סגירה פתוחה.'],[/another person/,'את הסגירה מאשר אדם אחר, ולא מי שביקש.'],[/no longer a manager/,'מי שביקש כבר לא מנהל כאן. מבטלים את הבקשה, ומי שמנהל עכשיו מבקש מחדש.'],
  [/nothing to/,'המצב השתנה בינתיים. רעננו את הדף.'],[/still waiting/,'תקופת ההמתנה עוד לא הסתיימה.'],[/export blocked/,'ההורדה חסומה בחשבון הזה. לשינוי פונים למנהל המערכת.'],[/limit reached/,'הורדו היום 20 העתקים. אפשר להמשיך מחר.'],[/not allowed|two-factor/,'אין לך הרשאה לפעולה הזו.']];
const heb=e=>{for(const [r,t] of ERR)if(r.test(e&&e.message||''))return t;return MosditAuth.heb(e)};
const say=fn=>async()=>{try{return await fn()}catch(e){e.user=heb(e);throw e}};

let S=[],run=0;
async function load(){const me=++run;let r=[];try{r=await Backend.leaveState()||[]}catch(e){}if(me===run)S=r}
const reset=()=>{run++;S=[]};
const of=id=>S.find(x=>x.org===id);

/* ---------- the copy as a table that people read ---------- */
const ROLE={manager:'מנהל',staff:'איש צוות',external:'גורם חיצוני'},KIND={owner:'בעלות',institution:'מוסד'};
const FIELD={title:'שם',category:'סוג',part:'על חשבון',date:'תאריך',until:'עד',supplier:'ספק או צד שני',doc_no:'מספר מסמך',invoice_no:'מספר חשבונית',place:'מקום',note:'הערה'},DOC={invoice:'חשבונית מס',demand:'דרישת תשלום',receipt:'קבלה'},PAY={supplier:'תשלום לספק',me:'החזר למי שהגיש',none:'כבר שולם'};
const money=v=>v==null||v===''?'':Number(v);
function about(d){const r=Object.keys(FIELD).filter(k=>d[k]).map(k=>FIELD[k]+': '+d[k]);
  if(DOC[d.doc_kind])r.push(DOC[d.doc_kind]);if(PAY[d.pay_to])r.push(PAY[d.pay_to]);if(d.urgent)r.push('דחוף');
  for(const i of d.items||[])r.push('פריט: '+Object.values(i).filter(x=>x!==''&&x!=null&&x!==false).join(', '));
  return r.join(' · ')}
function toRows(d){
  const R=MosditRequests,at=v=>v?new Date(v):'',A=window.MosditApp,name=Object.fromEntries(d.organizations.map(o=>[o.id,o.name])),mod=m=>A.topicName(m)||m;
  const perms=p=>Object.keys(p||{}).map(k=>mod(k)+' '+(p[k]==='write'?'עריכה':'צפייה')).join(', '),title={};
  for(const q of d.requests)title[q.id]=q.data.title||'';
  const rows=[['סוג','מוסד','תאריך','נושא','מי','מצב','סכום','פירוט']],add=(...x)=>rows.push(x.map(v=>v??''));
  for(const o of d.organizations)add(KIND[o.kind],o.name,at(o.created_at),'','',o.active?'פעיל':'סגור','',[o.code&&'סמל '+o.code,o.reg_no&&'מספר '+o.reg_no,o.license_until&&'רישיון עד '+day(o.license_until),'תחומים: '+o.modules.map(mod).join(', ')].filter(Boolean).join(' · '));
  for(const m of d.members)add('משתמש',name[m.org],at(m.created_at),m.title,m.name,ROLE[m.role],'',[m.email,perms(m.perms),m.valid_until&&'עד '+day(m.valid_until)].filter(Boolean).join(' · '));
  for(const i of d.invites)add('הזמנה',name[i.org],at(i.created_at),i.title,i.email,i.accepted_at?'אושרה':i.cancelled_at?'בוטלה':'לא נענתה','',ROLE[i.role]);
  for(const q of d.requests){add(R.kindName(q.kind),name[q.org],at(q.created_at),q.data.title,q.created_by,R.statusName(q.status,q.kind),money(q.amount),[about(q.data),q.activity&&'פעילות: '+title[q.activity],q.paid_on&&'שולם '+day(q.paid_on),q.handler&&'מטפל: '+q.handler].filter(Boolean).join(' · '));
    for(const s of q.steps)add('שלב ב'+R.kindName(q.kind),name[q.org],at(s.at),q.data.title,s.by,R.stepName(s.action,q.kind),'',s.note)}
  for(const r of d.records)add('רשומה',name[r.org],at(r.updated_at),mod(r.module),r.updated_by||r.created_by,'','',JSON.stringify(r.data));
  for(const g of d.log)add('יומן פעולות',name[g.detail.org],at(g.at),MosditAdmin.actionName(g.action),g.by,'','',g.about?'לגבי '+g.about:'');
  if(d.log_cut)add('הערה','','','','','','','יומן הפעולות ארוך, ולכן יש כאן רק את השורות האחרונות.');
  for(const m of Object.keys(d.sealed))add('כרטיסים מוצפנים','','',mod(m),'','',d.sealed[m],'לא נמצאים בקובץ. מורידים אותם מהמסך שלהם לפני הסגירה.');
  return rows}

const NOT='בקובץ אין: מה ששמור רק בדפדפן של כל משתמש (יש לו גיבוי נפרד), הקבצים המקוריים של חשבוניות וחוזים, והנתונים האישיים של המשתמשים. כל משתמש מוריד את שלו במסך החשבון.';

/* ---------- the section on the screen ---------- */
function section(b,o,again){
  const x=of(o.id),c=x&&x.close;if(!x||!x.top&&!c)return;
  const admin=MosditAuth.isAdmin(),mine=c&&c.of===o.id,whole=o.kind==='owner'?'הבעלות וכל המוסדות שלה':'המוסד';
  const other=admin?'מנהל הבעלות, או מנהל מערכת אחר':'מנהל נוסף של הבעלות, או מנהל המערכת';
  const typed='<label class="f">להמשך מקלידים את השם המלא: '+esc(o.name)+'<input data-k="sure" maxlength="120" autocomplete="off"></label><p class="msg" role="alert"></p>';
  let state='';
  if(c&&!mine)state=`<p>${c.status==='closed'?'הבעלות נסגרה.':'הבעלות כולה בתהליך סגירה'+(c.closes_on?', והמועד הוא '+esc(day(c.closes_on)):'')+'.'}</p>`;
  else if(c&&c.status==='asked')state=`<p><span class="pill st-pending">מחכה לאישור של אדם נוסף</span></p><p>הבקשה לסגור הוגשה${c.by?' על ידי '+esc(c.by):''} ב-${esc(dt(c.asked_at))}. ${x.top?c.mine?'מאשר אדם אחר: '+other+'. עד אז שום דבר לא משתנה.':'אחרי האישור מתחילות 30 ימי המתנה, שבהם הכול ממשיך לעבוד ואפשר לבטל.':''}</p>`;
  else if(c&&c.status==='waiting')state=`<p><span class="pill st-pending">${c.due?'תקופת ההמתנה הסתיימה':'נסגר ב-'+esc(day(c.closes_on))}</span></p><p>${c.due?'מנהל המערכת יכול לסגור עכשיו. עד שהוא סוגר הכול עובד, ואפשר לבטל.':'עד אז הכול עובד כרגיל, ואפשר לבטל. גם במועד הזה הסגירה לא נעשית לבד.'} ${x.top?'זה הזמן להוריד העתק של הנתונים.':''}</p>`;
  else if(c)state=`<p><span class="pill st-blocked">נסגר ב-${esc(dt(c.ended_at))}</span></p><p>אין גישה למשתמשים, והנתונים נשמרים. שום דבר לא נמחק.</p>`;
  const free=x.top&&!c&&o.active;
  b.innerHTML=`<section class="panel sec" data-leave>
    ${x.top?`<h2>העתק של כל הנתונים</h2><p>הקובץ כולל את כל מה ש${o.kind==='owner'?'הבעלות והמוסדות שלה שמרו':'המוסד שמר'} בשרת: פרטים, משתמשים, הזמנות, בקשות והוצאות עם כל השלבים שלהן, ויומן הפעולות. הקובץ לאקסל נוח לקריאה, והקובץ המלא מפורט יותר.</p><p class="note">${NOT}</p>
      <div class="row"><button class="btn g" type="button" data-x="csv">קובץ לאקסל</button><button class="btn g" type="button" data-x="json">קובץ מלא (JSON)</button></div>`:''}
    ${c||free?`<h2${x.top?' class="sec"':''}>סגירה</h2>`:''}${state}
    ${free?`<p>סוגרים כשעוזבים את המערכת. מאשרים שני אנשים, ואחרי האישור יש 30 ימי המתנה שבהם אפשר לבטל. הסגירה עוצרת את הגישה, ולא מוחקת נתונים.</p><button class="btn g" type="button" data-open-ask aria-expanded="false">בקשה לסגירה</button><form class="udata" style="margin-top:14px" data-ask-form hidden novalidate>${typed}<div class="row"><button class="btn danger" type="submit">המשך</button></div></form>`:''}
    ${mine&&x.top?`<div class="row">${c.status==='asked'&&!c.mine?'<button class="btn danger" type="button" data-confirm>אישור הסגירה</button>':''}${c.status!=='closed'?'<button class="btn g" type="button" data-cancel>ביטול הסגירה</button>':admin?'<button class="btn g" type="button" data-cancel>פתיחה מחדש</button>':''}</div>`:''}
    ${mine&&admin&&c.due?`<form class="udata" data-close-form novalidate>${typed}<div class="row"><button class="btn danger" type="submit">סגירה עכשיו</button></div></form>`:''}</section>`;
  const q=s=>b.querySelector(s),after=t=>async()=>{await MosditMembers.load();toast(t);again()};
  b.querySelectorAll('[data-x]').forEach(k=>k.onclick=async()=>{k.disabled=true;
    try{const d=await Backend.leaveCopy(o.id),csv=k.dataset.x==='csv',name=`mosdit-copy-${new Date().toLocaleDateString('sv-SE')}.${k.dataset.x}`;
      if(await MosditExport.file({what:'העתק של נתוני מוסד',name,count:d.counts.requests+d.counts.records,...(csv?{table:toRows(d)}:{json:d})}))toast('הקובץ ירד')}
    catch(e){toast(heb(e))}finally{k.disabled=false}});
  const sure=(back,t,gone,stays,yes,fn,done)=>MosditAccountData.confirmStep({title:t,gone,stays,yes,run:async()=>{await say(fn)();await after(done)()}},back);
  const form=(f,go)=>{if(f)f.onsubmit=e=>{e.preventDefault();const n=f.querySelector('[data-k=sure]').value.trim(),z=f.querySelector('[role=alert]');z.textContent='';if(n!==o.name)return z.textContent='השם שהוקלד לא זהה לשם שמופיע כאן.';go(n,f.querySelector('button'))}};
  if(q('[data-open-ask]'))q('[data-open-ask]').onclick=e=>{const f=q('[data-ask-form]');f.hidden=!f.hidden;e.currentTarget.setAttribute('aria-expanded',String(!f.hidden));if(!f.hidden)f.querySelector('input').focus()};
  form(q('[data-ask-form]'),(n,k)=>sure(k,'לבקש לסגור את '+o.name+'?',['הבקשה היא על '+whole,'מאשר אדם אחר: '+other,'אחרי האישור יש 30 ימי המתנה, ואז מנהל המערכת סוגר את הגישה'],'שום דבר לא משתנה עכשיו, ואפשר לבטל עד הסגירה.','שליחת הבקשה',()=>Backend.leaveAsk(o.id,n),'הבקשה נשמרה. עכשיו צריך אישור של אדם נוסף'));
  form(q('[data-close-form]'),(n,k)=>sure(k,'לסגור את '+o.name+'?',['הגישה של כל המשתמשים של '+whole+' נסגרת מיד','הזמנות פתוחות מתבטלות'],'הנתונים לא נמחקים, ואפשר לפתוח מחדש.','סגירה',()=>Backend.leaveClose(o.id,n),'נסגר. הנתונים נשמרים'));
  if(q('[data-confirm]'))q('[data-confirm]').onclick=e=>sure(e.currentTarget,'לאשר את הסגירה של '+o.name+'?',['הסגירה היא של '+whole,'מהיום מתחילות 30 ימי המתנה','אחריהן מנהל המערכת סוגר את הגישה'],'עד הסגירה הכול עובד, ואפשר לבטל.','אישור הסגירה',()=>Backend.leaveConfirm(o.id),'אושר. ימי ההמתנה התחילו');
  if(q('[data-cancel]'))q('[data-cancel]').onclick=async e=>{const k=e.currentTarget;k.disabled=true;try{await Backend.leaveCancel(o.id);await after(c.status==='closed'?'נפתח מחדש':'הסגירה בוטלה')()}catch(x){k.disabled=false;toast(heb(x))}}}

/* for the list on the first screen: a line for each open closing. nameOf: the name of an organization, from members.js */
const pending=nameOf=>S.filter(x=>x.close&&x.close.of===x.org&&x.close.status!=='closed').map(x=>{const c=x.close,wait=c.status==='waiting'&&!c.due;
  return {go:'members',title:'סגירת '+nameOf(x.org),level:wait?'soon':'wait',why:c.status==='asked'?(x.top&&!c.mine?'הבקשה מחכה לאישור שלך':'הבקשה מחכה לאישור של אדם נוסף'):c.due?'תקופת ההמתנה הסתיימה':'בתהליך סגירה',due:wait?c.closes_on:''}});

window.MosditOrgLeave=Object.freeze({load,reset,section,pending,toRows});
})();
