/* account-data.js: export of everything kept about an account, and account deletion on request (M-112).
   The database decides who may do what (supabase/account-data.sql). If that file has not been run yet,
   the first read fails and nothing is shown. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dt=v=>v?new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'}):'',at=v=>v?new Date(v):''; // at: a real date in the Excel file
const toast=t=>MosditAuth.toast(t),heb=e=>MosditAuth.heb(e);

/* ---------- files ---------- */
const ACCOUNT={email:'מייל',full_name:'שם',org_name:'ארגון',org_role:'תפקיד',phone:'טלפון',request_note:'סיבת הבקשה',status:'סטטוס',created_at:'נרשם',approved_at:'אושר',license_until:'רישיון עד',modules:'מודולים',institutions:'מוסדות',last_sign_in_at:'כניסה אחרונה',sign_in_methods:'שיטות כניסה'};
const DATES=['created_at','approved_at','last_sign_in_at'];
const KIND={calc:'חישוב',topic:'נושא אישי',task:'משימה',docs:'מסמכי מוסד'};
const text=v=>v==null?'':Array.isArray(v)?v.map(x=>x&&typeof x==='object'?[x.name,x.code].filter(Boolean).join(' '):x).join(', '):typeof v==='object'?JSON.stringify(v):v;
const docsText=x=>MosditDocs.evaluate(x,MosditLicense.todayIL()).rows.filter(r=>r.s).map(r=>r.name+': '+({have:'יש',missing:'חסר',na:'לא רלוונטי'})[r.s]+(r.x?' עד '+r.x:'')).join('; ');
function toRows(d){
  const own={};for(const i of d.items)if(i.kind==='topic')own['t-'+i.key]=i.data.name;
  const topic=id=>own[id]||MosditApp.topicName(id)||id||'';
  const rows=[['סוג','תאריך','נושא','כותרת','תוצאה','פירוט']];
  for(const [k,n] of Object.entries(ACCOUNT))rows.push(['פרטי החשבון','','',n,DATES.includes(k)?at(d.account[k]):text(d.account[k]),'']);
  for(const i of d.items){const x=i.data;rows.push(
    i.kind==='calc'?[KIND.calc,at(i.ts),topic(x.topic),x.label,x.value,[x.detail,MosditScope.label(x)].filter(Boolean).join(' · ')]:
    i.kind==='topic'?[KIND.topic,at(i.ts),x.name,x.desc,x.formula,x.fields]:
    i.kind==='docs'?[KIND.docs,at(i.ts),topic('docs'),x.inst||x.amuta?`${x.name} (${x.inst||x.amuta})`:'סיכום במייל',x.inst||x.amuta?'':x.mail,x.inst?docsText(x):x.amuta?MosditAmuta.text(x):'']:
    [KIND[i.kind]||i.kind,at(i.ts),'',x.name,x.done?'בוצע':'פתוח',x.due?'עד '+x.due:''])}
  for(const s of d.support||[])rows.push(['פנייה למנהל',at(s.at),MosditSupport.topicName(s.topic),s.body,s.reply,s.closed?'טופלה':'פתוחה']);
  for(const b of (d.mail||{}).addresses||[])rows.push(['כתובת מייל לקליטה',at(b.created_at),'',b.inst,'',text(b.senders)]);
  for(const w of (d.mail||{}).waiting||[])rows.push(['מייל שמחכה לאישור',at(w.created_at),'',w.title,w.due?'עד '+w.due:'',w.from]);
  for(const o of d.memberships||[])rows.push(['שיוך למוסד',at(o.created_at),'',o.org,o.role,o.title]);
  for(const s of d.signins||[])rows.push(['יומן כניסות',at(s.at),'',MosditSignins.kindName(s.kind),s.agent,s.ip]); // only in an admin's export
  for(const a of d.activity)rows.push(['יומן פעילות',at(a.at),'',a.action,'',a.detail]);
  return rows}
async function download(userId,kind){
  const d=await Backend.exportAccount(userId),day=new Date().toLocaleDateString('sv-SE');
  await MosditExport.own(`mosdit-${day}.${kind}`,kind,()=>kind==='xlsx'?toRows(d):d)}
const onDownload=(b,userId)=>{b.onclick=async()=>{b.disabled=true;try{await download(userId,b.dataset.xp);toast('הקובץ ירד')}catch(e){toast(heb(e))}finally{b.disabled=false}}};
const XBTN='<button class="btn g" type="button" data-xp="xlsx">קובץ לאקסל</button><button class="btn g" type="button" data-xp="json">קובץ מלא (JSON)</button>';

/* ---------- the user's own account page ---------- */
async function account(acc,isAdmin){
  let asked;try{asked=await Backend.deletionRequest()}catch(e){return}
  if(!acc.isConnected)return;
  const x=document.createElement('section');x.className='panel';
  x.innerHTML=`<h2>הורדת הנתונים שלי</h2><p>הנתונים שלך בשרת: פרטי החשבון, החישובים, הנושאים, המשימות, הפניות למנהל, יומן הפעילות ויומן הפעולות. ${isAdmin?'כמנהל, הקובץ כולל גם את יומן הכניסות שלך.':'יומן הכניסות לא נכלל בקובץ. לקבלת הכניסות שלך אפשר <a href="#support">לפנות למנהל המערכת</a>.'} הקובץ לאקסל נוח לקריאה, והקובץ המלא מפורט יותר. מה ששמור רק בדפדפן לא נכלל, ויש לו <a href="#backup">גיבוי נפרד</a>.</p><div class="row">${XBTN}</div>`;
  x.querySelectorAll('[data-xp]').forEach(b=>onDownload(b,null));acc.appendChild(x);
  if(asked&&!isAdmin)acc.querySelector('[data-deletion] p').textContent=`ביקשת למחוק את החשבון ב-${dt(asked)}. אפשר לבטל את הבקשה במסך המחיקה.`}

/* ---------- the deletion screen (route #delete-data) ---------- */
/* Three separate steps: this screen, a button that says what to delete, and a window that holds only what will be
   deleted, cancel and delete. The focus starts on cancel. The delete button works only after QUIET ms without a press
   anywhere, so a double or repeated press on the first button never deletes. The window lives inside <main>, so it
   goes when the system locks or the screen changes. */
const QUIET=800;
function confirmDelete({title,gone,stays,yes,run},back){
  const main=document.querySelector('#main');if(main.querySelector('dialog'))return;
  const d=document.createElement('dialog');d.className='sure';d.setAttribute('aria-labelledby','sure-t');d.setAttribute('aria-describedby','sure-d');
  d.innerHTML=`<h2 id="sure-t">${esc(title)}</h2><div id="sure-d"><ul>${gone.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><p>${esc(stays)}</p></div>
    <p class="err" role="alert" hidden></p><div class="row"><button class="btn g" type="button">ביטול</button><button class="btn danger" type="button" aria-disabled="true">${esc(yes)}</button></div>`;
  const [no,go]=d.querySelectorAll('button'),err=d.querySelector('.err');
  let wait=0,busy=false;
  const hold=()=>{if(busy)return;go.setAttribute('aria-disabled','true');clearTimeout(wait);wait=setTimeout(()=>go.removeAttribute('aria-disabled'),QUIET)};
  no.onclick=()=>{if(!busy)d.close()};
  d.oncancel=e=>{if(busy)e.preventDefault()};
  d.onclose=()=>{clearTimeout(wait);d.remove();if(back.isConnected)back.focus({preventScroll:true})};
  go.onclick=async()=>{
    if(busy)return;
    if(go.hasAttribute('aria-disabled'))return hold();
    busy=true;err.hidden=true;no.disabled=go.disabled=true;
    try{await run();busy=false;if(d.isConnected)d.close()}
    catch(e){busy=false;no.disabled=go.disabled=false;err.textContent=e.user||heb(e);err.hidden=false;no.focus();hold()}};
  main.appendChild(d);d.showModal();no.focus();hold()}

async function deletionPage(m){
  const isAdmin=MosditAuth.isAdmin(),me=MosditAuth.profile();
  /* what someone submitted in an institution is the institution's record, and stays there (supabase/requests.sql) */
  const org=MosditMembers.member()?' בקשות, הוצאות ואישורים שהגשת במוסד נשארים אצל המוסד.':'';
  /* the database deletes personal data for a valid license of one's own, or for a member of an institution */
  const own=isAdmin||MosditMembers.member()||!!me&&MosditLicense.valid(me);
  m.innerHTML=`<h1>מחיקת נתונים</h1><p class="lead">כאן מוחקים את מה ששמרת, או מבקשים לסגור את החשבון. שום דבר לא נמחק לפני שאלה נוספת.</p><p><a href="#account">חזרה לחשבון ואבטחה</a></p>
  <div class="acc">${own?`<section class="panel"><h2>מחיקת כל הנתונים שלי</h2><p>מוחק את מה ששמרת במערכת. החשבון נשאר פעיל, ואפשר להמשיך לעבוד ולהתחיל מחדש. לפני המחיקה כדאי להוריד עותק, במסך „חשבון ואבטחה”, ו<a href="#backup">גיבוי של מה ששמור בדפדפן</a>.</p><div><button class="btn danger" id="wipe" type="button">מחיקת כל הנתונים שלי</button></div></section>`:''}</div>`;
  const w=m.querySelector('#wipe');
  if(w)w.onclick=()=>confirmDelete({title:'למחוק את כל הנתונים שלך?',yes:'מחיקה',run:()=>MosditAuth.wipe(),
    gone:['כל החישובים, הנושאים, המסמכים שסימנת והמשימות','הפניות למנהל המערכת ויומן הפעילות','כתובות המייל לקליטת מסמכים וההצעות שמחכות','הקבצים והנתונים ששמורים בדפדפן הזה'],
    stays:'אי אפשר לשחזר. נתונים בדפדפן של מכשיר אחר לא נמחקים מכאן.'+org},w);
  if(isAdmin)return; // an admin account cannot be deleted from the site
  let asked;try{asked=await Backend.deletionRequest()}catch(e){return}
  if(!m.isConnected)return;
  const s=document.createElement('section');s.className='panel';m.querySelector('.acc').appendChild(s);
  const draw=()=>{
    s.innerHTML='<h2>מחיקת החשבון</h2>'+(asked
      ?`<p>ביקשת למחוק את החשבון ב-${esc(dt(asked))}. מנהל המערכת יטפל בבקשה, ועד אז החשבון פעיל ואפשר לבטל.</p><div><button class="btn g" type="button">ביטול הבקשה</button></div>`
      :'<p>הבקשה עוברת למנהל המערכת, והוא מוחק את החשבון עם כל הנתונים שלו. עד אז אפשר לבטל. ביומן הפעולות נשארים כתובת המייל וסוג הפעולות, לצורכי אבטחה.</p><div><button class="btn danger" type="button">בקשה למחיקת החשבון</button></div>');
    const b=s.querySelector('button'),send=async()=>{
      if(asked)await Backend.cancelDeletion();else await Backend.requestDeletion();
      const was=asked;asked=await Backend.deletionRequest();toast(was?'הבקשה בוטלה':'הבקשה נשלחה');draw()};
    b.onclick=asked?async()=>{b.disabled=true;try{await send()}catch(e){b.disabled=false;toast(heb(e))}}
      :()=>confirmDelete({title:'לבקש למחוק את החשבון?',yes:'שליחת הבקשה',run:send,
        gone:['החשבון, ואיתו האפשרות להיכנס למערכת','כל הנתונים ששמרת במערכת'],
        stays:'המחיקה נעשית כשמנהל המערכת מטפל בבקשה. אחריה אי אפשר לשחזר.'+(own?' מה ששמור בדפדפן הזה לא נמחק עם הבקשה, ולכן כדאי למחוק אותו קודם, ב„מחיקת כל הנתונים שלי”.':'')+org},b)};
  draw()}

/* ---------- admin page ---------- */
async function adminRows(m,users,reload){
  let reqs;try{reqs=await Backend.deletionRequests()}catch(e){return}
  const list=m.querySelector('.ulist');if(!list)return;
  const at=new Map(reqs.map(r=>[r.user_id,r.requested_at])),waiting=users.filter(u=>at.has(u.id));
  if(waiting.length){const p=document.createElement('p');p.className='lead';
    p.innerHTML='ביקשו למחוק את החשבון: '+waiting.map(u=>`<span dir="ltr">${esc(u.email)}</span>`).join(', ')+'. המשתמשים מופיעים ברשימה „הכול”.';m.querySelector('.lead').after(p)}
  const byId=new Map(users.map(u=>[u.id,u]));
  list.querySelectorAll('[data-acct]').forEach(box=>{
    const u=byId.get(box.dataset.acct);if(!u)return;
    box.innerHTML=`<button class="btn g" type="button" data-more aria-expanded="false">${u.role==='admin'?'ייצוא':'ייצוא ומחיקה'}</button>`;
    box.querySelector('[data-more]').onclick=()=>{
      const li=box.closest('li'),old=li.querySelector('[data-acctbox]');box.firstChild.setAttribute('aria-expanded',!old);if(old)return old.remove();
      const d=document.createElement('div');d.className='udata';d.dataset.acctbox='';
      d.innerHTML=`${at.has(u.id)?`<p>המשתמש ביקש למחוק את החשבון ב-${esc(dt(at.get(u.id)))}.</p>`:''}
        <h3>ייצוא כל הנתונים</h3><div class="row">${XBTN}</div>${u.role==='admin'?'':`
        <h3>מחיקת החשבון</h3><p class="note">נמחקים החשבון, ${Number(u.items)||0} הפריטים השמורים, הפניות ויומן הפעילות. אי אפשר לשחזר, ולכן כדאי לייצא קודם. יומן הפעולות נשאר, עם כתובת המייל. בקשות ורשומות של מוסד נשארות אצל המוסד, בלי השם. אם המשתמש הוא המנהל היחיד של מוסד, צריך להזמין אחריו מנהל אחר. קבצים בדפדפן של המשתמש לא נמחקים מכאן.</p>
        <label class="f">כדי לאשר, הקלידו את המייל של החשבון<input type="email" dir="ltr" autocomplete="off" spellcheck="false"></label>
        <div class="row"><button class="btn danger" type="button" data-kill disabled>מחיקה סופית של החשבון</button></div>`}`;
      li.appendChild(d);d.querySelectorAll('[data-xp]').forEach(b=>onDownload(b,u.id));
      const inp=d.querySelector('input'),kill=d.querySelector('[data-kill]');if(!kill)return;
      const ok=()=>inp.value.trim().toLowerCase()===String(u.email||'').toLowerCase();
      inp.oninput=()=>{kill.disabled=!ok()};
      kill.onclick=async()=>{if(!ok())return;kill.disabled=true;
        try{await Backend.adminDeleteAccount(u.id,inp.value.trim());toast('החשבון נמחק');await reload()}catch(e){kill.disabled=!ok();toast(heb(e))}}}})}
/* a number next to "ניהול" in the top bar, like the one for join requests */
async function adminBadge(){
  const a=document.querySelector('#adminLink');if(!a)return;
  let n;try{n=(await Backend.deletionRequests()).length}catch(e){return}
  let b=document.querySelector('#delBadge');
  if(!b){b=document.createElement('span');b.id='delBadge';b.className='badge';a.appendChild(b)}
  b.hidden=!n;b.textContent=n;b.title='בקשות למחיקת חשבון'}

window.MosditAccountData=Object.freeze({account,deletionPage,confirmStep:confirmDelete,adminRows,adminBadge});
})();
