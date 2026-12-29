/* admin.js: approve join requests, view every user's data and read the audit log (admin only).
   The database itself refuses all of this unless the viewer is the admin AND signed in with two-factor. */
(function(){
"use strict";
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const STAT={pending:'ממתין לאישור',approved:'מאושר',blocked:'חסום'};
const BUILTIN={budget:'תקציב חודשי (מוכרים + שכ״ל)',vat:'אחוזים ומע״מ',loan:'הלוואה',dates:'תאריכים וימי עבודה',custom:'נושאים אישיים'};
const DTF=new Intl.DateTimeFormat('he-IL',{dateStyle:'short',timeStyle:'short'}),dt=v=>{const d=new Date(v||NaN);return isNaN(d)?'—':DTF.format(d)}; // made once: a formatter is slow to make, and it throws on a date that cannot be read
let users=[],filter='pending',openId=null,mode='data'; // mode: what the open row shows, 'data' or 'license'
/* came in with Google and has not filled in the join details yet */
const partial=u=>u.status==='pending'&&!u.org_name;

async function refreshBadge(){
  try{const n=(await Backend.adminListUsers()).filter(u=>u.status==='pending'&&!partial(u)).length;const b=$('#pendBadge');b.hidden=!n;b.textContent=n}catch(e){}
}

async function page(m){
  if(!m.isConnected)return; // the user already moved to another screen
  if(!window.MosditAuth||!MosditAuth.isAdmin()){m.innerHTML='<h1>ניהול משתמשים</h1><div class="empty">אין לך הרשאה לעמוד הזה.</div>';return}
  m.innerHTML='<h1>ניהול משתמשים</h1><p class="note">טוען…</p>';
  const wait=m.firstElementChild,gone=()=>!wait.isConnected; // another screen, or signed out, while loading
  try{users=await Backend.adminListUsers()}catch(e){
    if(gone())return;
    m.innerHTML=`<h1>ניהול משתמשים</h1><div class="empty">כדי לאשר משתמשים ולצפות בנתונים צריך אימות דו-שלבי פעיל.<br><a href="#account">הפעילו אותו בעמוד „חשבון ואבטחה”</a> וחזרו לכאן.</div>`;return}
  if(gone())return;
  if(!users.some(u=>u.status===filter)&&filter!=='all')filter=users.some(u=>u.status==='pending')?'pending':'all';
  render(m);
}

function render(m){
  const cnt=k=>k==='all'?users.length:users.filter(u=>u.status===k).length;
  const list=users.filter(u=>filter==='all'||u.status===filter);
  const pend=users.filter(u=>u.status==='pending'&&!partial(u)).length;
  const b=$('#pendBadge');b.hidden=!pend;b.textContent=pend;
  m.innerHTML=`<h1>ניהול משתמשים</h1>
  <p class="lead" id="alead" tabindex="-1">${pend?`${pend} בקשות ממתינות לאישור.`:'אין בקשות ממתינות.'} משתמש חסום מאבד מיד את הגישה לנתונים שלו.</p>
  <div class="seg" id="af" role="group" aria-label="סינון ופעולות">${['pending','approved','blocked','all'].map(k=>`<button data-f="${k}" aria-pressed="${k===filter}">${k==='all'?'הכול':STAT[k]} (${cnt(k)})</button>`).join('')}
   <button id="arf" class="btn g">רענון</button> <button id="apk" class="btn g" hidden>חבילות</button> <button id="aud" class="btn g">יומן פעולות</button> <button id="asig" class="btn g">כניסות והתראות</button> <button id="axw" class="btn g">הורדות חריגות</button> <button id="asup" class="btn g">פניות</button> <button id="aerr" class="btn g">תקלות באתר</button> <button id="aval" class="btn g">תוקף שיעורים${MosditValidity.need().length?` (${MosditValidity.need().length})`:''}</button></div>
  <ul class="ulist ${list.length>100?'long':''}">${list.map(u=>`<li class="urow">
    <div class="uinfo"><div><b>${esc(u.full_name||'ללא שם')}</b>${u.role==='admin'?' <span class="pill on">מנהל</span>':''}</div>
      ${u.org_name||u.org_role?`<span class="uorg">${esc(u.org_role||'')}${u.org_role&&u.org_name?' · ':''}${esc(u.org_name||'')}</span>`:''}
      <span class="uemail"><span dir="ltr">${esc(u.email)}</span>${u.phone?` · <a dir="ltr" href="tel:${esc(u.phone)}">${esc(u.phone)}</a>`:''}</span>
      ${u.request_note?`<span class="unote">„${esc(u.request_note)}”</span>`:''}
      ${partial(u)?'<span class="uorg">עוד לא מילא את פרטי הבקשה</span>':''}${MosditLicense.summary(u)&&u.status!=='pending'?`<span class="uemail">${esc(MosditLicense.summary(u))}</span>`:''}
      <small>נרשם ${esc(dt(u.created_at))} · כניסה אחרונה ${esc(dt(u.last_sign_in_at))} · ${Number(u.items)||0} פריטים</small></div>
    <span class="pill st-${esc(u.status)}">${esc(STAT[u.status]||u.status)}</span>
    <div class="uact">${u.role==='admin'?'':[
      u.status!=='approved'?`<button class="btn" ${MosditLicense.ready(u)?'data-s="approved" data-u':'data-lic'}="${esc(u.id)}">אישור</button>`:'',
      u.status==='pending'?'':`<button class="btn g" data-lic="${esc(u.id)}" aria-expanded="${openId===u.id&&mode==='license'}">רישיון</button>`,
      u.status!=='blocked'?`<button class="btn g" data-s="blocked" data-u="${esc(u.id)}">${u.status==='pending'?'דחייה':'חסימה'}</button>`:'',
    ].join('')}${Number(u.items)?`<button class="btn g" data-view="${esc(u.id)}" aria-expanded="${openId===u.id&&mode==='data'}">צפייה בנתונים</button>`:''}<span data-acct="${esc(u.id)}"></span></div>
    ${openId===u.id?'<div class="udata" id="udata"><p class="note">טוען…</p></div>':''}
  </li>`).join('')||'<li class="empty">אין משתמשים ברשימה הזו.</li>'}</ul>`;
  m.querySelectorAll('#af [data-f]').forEach(x=>x.onclick=()=>{filter=x.dataset.f;openId=null;render(m)});
  $('#arf').onclick=()=>page(m);
  $('#aud').onclick=()=>audit(m);
  MosditPackages.button($('#apk'),()=>{openId=null;return page(m)});
  $('#asig').onclick=()=>window.MosditSignins.page(m,()=>page(m));
  $('#axw').onclick=()=>MosditExportWatch.page(m,()=>{openId=null;return page(m)});
  $('#aerr').onclick=()=>window.MosditErrors.page(m,()=>page(m));
  $('#aval').onclick=()=>MosditValidity.page(m,()=>page(m));
  MosditAccountData.adminRows(m,users,()=>page(m));
  $('#asup').onclick=()=>{location.hash='support'};
  window.MosditErrors.recent().then(n=>{const b=$('#aerr');if(b&&n)b.textContent=`תקלות באתר (${n})`});
  MosditSupport.open().then(n=>{const b=$('#asup');if(b&&n)b.textContent=`פניות (${n})`});
  m.querySelectorAll('[data-s]').forEach(x=>x.onclick=async()=>{
    x.disabled=true;
    try{await Backend.adminSetStatus(x.dataset.u,x.dataset.s);MosditAuth.toast(x.dataset.s==='approved'?'המשתמש אושר':'הגישה נחסמה');await page(m);const l=$('#alead');if(l)l.focus()} // not on the same button of the next user
    catch(e){x.disabled=false;MosditAuth.toast(MosditAuth.heb(e))}});
  const toggle=(id,k)=>{openId=openId===id&&mode===k?null:id;mode=k;render(m);if(openId)(k==='data'?showData:showLicense)(openId,m)};
  m.querySelectorAll('[data-view]').forEach(x=>x.onclick=()=>toggle(x.dataset.view,'data'));
  m.querySelectorAll('[data-lic]').forEach(x=>x.onclick=()=>toggle(x.dataset.lic,'license'));
}

/* The list is read again first: the user may have added an institution since the page was opened. */
async function showLicense(id,m){
  try{users=await Backend.adminListUsers()}catch(e){const b=$('#udata');if(b)b.textContent=MosditAuth.heb(e);return}
  const row=users.find(x=>x.id===id);if(!row)return;
  const u=await MosditSetup.withRequest(row),box=$('#udata');if(!box||openId!==id||mode!=='license')return;
  MosditLicense.form(box,u,()=>{openId=null;return page(m)});MosditExport.adminForm(box,u);MosditPackages.attach(box,u);
  if(u.requested){const d=document.createElement('div');box.prepend(d);MosditSetup.check(d,u.institutions)}
}

async function showData(id){
  const box=$('#udata');if(!box)return;
  let items;try{items=await Backend.adminUserItems(id)}catch(e){box.textContent=MosditAuth.heb(e);return}
  const topics=items.filter(x=>x.kind==='topic'),calcs=items.filter(x=>x.kind==='calc').sort((a,b)=>b.ts-a.ts);
  const tname=t=>(topics.find(x=>'t-'+x.key===t)||{}).name||topicName(t);
  box.innerHTML=`<p class="note">צפייה בלבד. השינויים נעשים רק על ידי המשתמש עצמו.</p>
   ${topics.length?`<h3>נושאים מותאמים (${topics.length})</h3><ul class="hist">${topics.map(t=>`<li><div class="t">${esc(t.name)}<small dir="ltr">${esc(t.formula)}</small></div></li>`).join('')}</ul>`:''}
   <h3>חישובים שמורים (${calcs.length})</h3>${calcs.length?`<ul class="hist">${calcs.map(c=>`<li><div class="t">${esc(c.label)}<small>${esc(tname(c.topic))} · ${esc(dt(c.ts))}${c.detail?' · '+esc(c.detail):''}</small></div><span class="v">${esc(c.value)}</span></li>`).join('')}</ul>`:'<p class="note">אין חישובים שמורים.</p>'}`;
}

/* ---------- audit log: written by the database itself, read only ---------- */
const ACT={item_add:'שמירה בתיק',item_change:'שינוי בתיק',item_delete:'מחיקה מהתיק',account_add:'חשבון חדש',account_change:'שינוי בחשבון',account_delete:'מחיקת חשבון',export:'ייצוא (לפי דיווח)',setup_request:'בקשה לפתיחת מוסדות',delete_request:'בקשה למחיקת חשבון',delete_cancel:'ביטול בקשת מחיקה',support_add:'פנייה למנהל',support_answer:'מענה לפנייה',support_delete:'מחיקת פנייה',content_add:'פריט מידע חדש',content_change:'עריכת פריט מידע',content_expose:'חשיפת פריט ללקוחות',content_hide:'הסתרת פריט מלקוחות',content_delete:'מחיקת פריט מידע',request_add:'בקשה חדשה במוסד',request_change:'שינוי בבקשה במוסד',request_delete:'מחיקת בקשה במוסד',org_add:'פתיחת בעלות או מוסד',org_change:'שינוי בעלות או מוסד',org_delete:'מחיקת בעלות או מוסד',member_add:'הצטרפות למוסד',member_change:'שינוי הרשאות במוסד',member_delete:'הסרה ממוסד',invite_add:'הזמנה למוסד',invite_change:'עדכון הזמנה למוסד',invite_delete:'מחיקת הזמנה למוסד',org_view:'צפייה של גורם חיצוני',org_item_add:'שמירה במוסד',org_item_change:'שינוי במוסד',org_item_delete:'מחיקה במוסד',device_approve:'אישור מכשיר מנהל',device_remove:'הסרת מכשיר מנהל',package_add:'חבילת רישיון חדשה',package_change:'שינוי בחבילת רישיון',package_delete:'מחיקת חבילת רישיון',mail_open:'כתובת מייל לקליטה',mail_close:'ביטול כתובת מייל',mail_senders:'שינוי שולחים מורשים',leave_copy:'העתק של נתוני מוסד',leave_ask:'בקשה לסגור מוסד',leave_confirm:'אישור סגירת מוסד',leave_cancel:'ביטול סגירת מוסד',leave_close:'סגירת מוסד',leave_erase:'מחיקה סופית של מוסד',vault_erase:'מחיקת נתונים מוצפנים של מוסד, הכול או תחום שלם',vault_erase_ask:'בקשה למחיקת נתונים מוצפנים של מוסד, הכול או תחום שלם',vault_erase_cancel:'ביטול הבקשה למחיקת הנתונים המוצפנים'};
const KIND={calc:'חישוב',topic:'נושא אישי',task:'משימה',docs:'מסמכי מוסד'},ROLE={admin:'מנהל',user:'משתמש'};
const FIELD={email:'מייל',status:'סטטוס',role:'תפקיד',license_until:'רישיון עד',modules:'מודולים',institutions:'סמלי מוסד',max_institutions:'מספר מוסדות מרבי',notify_requests:'התראות על בקשות',export_blocked:'חסום לשימוש',
  name:'שם',label:'כותרת',value:'תוצאה',detail:'פירוט',done:'בוצע',due:'תאריך יעד',topic:'נושא',formula:'נוסחה',fields:'שדות',desc:'תיאור'};
const topicName=id=>{const t=window.MosditApp&&MosditApp.topicName&&MosditApp.topicName(id);return t||BUILTIN[id]||(/^t-/.test(id)?'נושא אישי':id)};
const val=v=>v===null||v===undefined||v===''||(Array.isArray(v)&&!v.length)?'ריק':v===true?'כן':v===false?'לא':Array.isArray(v)?v.map(x=>({download:'הורדה',copy:'העתקה',print:'הדפסה'})[x]||(typeof x==='string'?topicName(x):x)).join(', '):STAT[v]||ROLE[v]||String(v);
function what(r){const d=r.detail||{};
  if(r.action==='account_change')return Object.keys(d).map(k=>`${FIELD[k]||k}: ${val((d[k]||[])[0])} ← ${val((d[k]||[])[1])}`).join(' · ');
  if(r.action==='export')return `${d.what} (${d.how==='print'?'הדפסה':d.rows+' שורות'})${d.code?' · מספר '+d.code:''}`;
  if(/^device_/.test(r.action))return String(d.device||'');
  if(r.action==='setup_request')return `${FIELD.institutions}: ${val(d.institutions)}`;
  if(/^package_/.test(r.action))return String(d.package||'');
  if(/^content_/.test(r.action))return String(d.content||'');
  if(/^request_/.test(r.action)){const s=[].concat(d.status||[]).map(x=>MosditRequests.statusName(x,d.kind));return MosditRequests.kindName(d.kind)+' · '+s.reverse().join(' ← ')}
  if(/^(org|member|invite|leave)_/.test(r.action))return MosditOrgPeople.logText(r.action,d);
  if(/^mail_/.test(r.action))return d.inst?'סמל מוסד '+d.inst:'';
  if(/^support_/.test(r.action))return MosditSupport.topicName(d.support);
  if(/^account_/.test(r.action))return `${val(d.status)} · ${val(d.role)}`;
  return [KIND[d.kind]||d.kind,d.topic?topicName(d.topic):'',(d.fields||[]).length?'שונו: '+d.fields.map(k=>FIELD[k]||k).join(', '):''].filter(Boolean).join(' · ')}
const who=(email,id)=>email?`<span dir="ltr">${esc(email)}</span>`:id?`<span dir="ltr">${esc(String(id).slice(0,8))}</span>`:'';
const arow=r=>`<tr><td>${esc(dt(r.at))}</td><td>${r.actor?who(r.actor_email,r.actor):`המערכת <small dir="ltr">${esc(r.via)}</small>`}</td><td>${esc(ACT[r.action]||r.action)}</td><td>${r.action==='org_view'?'':r.target&&r.target===r.actor?'של עצמו':who(r.target_email,r.target)}</td><td>${esc(what(r))}</td></tr>`;
async function audit(m){
  const PAGE=200;let last=null;
  m.innerHTML=`<h1>יומן פעולות</h1><p class="lead">מי שינה מה ומתי. המסד רושם כל שינוי בעצמו, ואי אפשר לשנות או למחוק שורות מהאתר. נרשמים שמות השדות ששונו, לא התוכן שלהם. שורות ייצוא נכתבות לפי מה שהדפדפן של המשתמש דיווח, ולכן הן תיעוד ולא הוכחה שהקובץ נמסר.</p>
  <div class="seg" id="af" role="group" aria-label="סינון ופעולות"><button id="aback" class="btn g">חזרה לניהול משתמשים</button></div><div id="alist"><p class="note">טוען…</p></div>`;
  $('#aback').onclick=()=>page(m);
  const box=$('#alist'),fnd=document.createElement('div');box.after(fnd);MosditExport.finder(fnd);
  const load=async()=>{
    const rows=await Backend.auditList(last,PAGE);if(rows.length)last=rows[rows.length-1].id;return rows};
  let rows;try{rows=await load()}catch(e){box.innerHTML='<div class="empty">אי אפשר לטעון את היומן. רעננו את הדף. אם זה חוזר, ייתכן שהיומן עוד לא הופעל במסד הנתונים.</div>';return}
  if(!box.isConnected)return;
  if(!rows.length){box.innerHTML='<div class="empty">עוד אין פעולות ביומן.</div>';return}
  box.innerHTML=`<div class="scroll"><table><thead><tr><th>תאריך ושעה</th><th>מי</th><th>פעולה</th><th>בחשבון של</th><th>פרטים</th></tr></thead><tbody>${rows.map(arow).join('')}</tbody></table></div><p><button id="amore" class="btn g">הצגת פעולות ישנות יותר</button></p>`;
  const more=$('#amore');more.hidden=rows.length<PAGE;
  more.onclick=async()=>{more.disabled=true;
    try{const n=box.querySelectorAll('tbody tr').length,r=await load();box.querySelector('tbody').insertAdjacentHTML('beforeend',r.map(arow).join(''));more.hidden=r.length<PAGE;
      const row=box.querySelectorAll('tbody tr')[n];if(row){row.tabIndex=-1;row.focus()}} // the first of the added lines, so reading goes on from there
    catch(e){MosditAuth.toast(MosditAuth.heb(e))}more.disabled=false};
}

window.MosditAdmin=Object.freeze({page,refreshBadge,actionName:a=>ACT[a]||a});
})();
