/* account-data.js: export of everything kept about an account, and account deletion on request (M-112).
   The database decides who may do what (supabase/account-data.sql). If that file has not been run yet,
   the first read fails and nothing is shown. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dt=v=>v?new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'}):'';
const toast=t=>MosditAuth.toast(t),heb=e=>MosditAuth.heb(e);

/* ---------- files ---------- */
/* Excel runs a cell that starts with = + - @ as a formula, so such text gets an apostrophe. Plain numbers do not. */
const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s)&&!/^[+-]?[\d.,]+%?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
const ACCOUNT={email:'אימייל',full_name:'שם',org_name:'ארגון',org_role:'תפקיד',phone:'טלפון',request_note:'סיבת הבקשה',status:'סטטוס',created_at:'נרשם',approved_at:'אושר',license_until:'רישיון עד',modules:'מודולים',institutions:'מוסדות',last_sign_in_at:'כניסה אחרונה',sign_in_methods:'שיטות כניסה'};
const DATES=['created_at','approved_at','last_sign_in_at'];
const KIND={calc:'חישוב',topic:'נושא אישי',task:'משימה',docs:'מסמכי מוסד'};
const text=v=>v==null?'':Array.isArray(v)?v.map(x=>x&&typeof x==='object'?[x.name,x.code].filter(Boolean).join(' '):x).join(', '):typeof v==='object'?JSON.stringify(v):v;
const docsText=x=>MosditDocs.evaluate(x,MosditLicense.todayIL()).rows.filter(r=>r.s).map(r=>r.name+': '+({have:'יש',missing:'חסר',na:'לא רלוונטי'})[r.s]+(r.x?' עד '+r.x:'')).join('; ');
function toCsv(d){
  const own={};for(const i of d.items)if(i.kind==='topic')own['t-'+i.key]=i.data.name;
  const topic=id=>own[id]||MosditApp.topicName(id)||id||'';
  const rows=[['סוג','תאריך','נושא','כותרת','תוצאה','פירוט']];
  for(const [k,n] of Object.entries(ACCOUNT))rows.push(['פרטי החשבון','','',n,DATES.includes(k)?dt(d.account[k]):text(d.account[k]),'']);
  for(const i of d.items){const x=i.data;rows.push(
    i.kind==='calc'?[KIND.calc,dt(i.ts),topic(x.topic),x.label,x.value,x.detail]:
    i.kind==='topic'?[KIND.topic,dt(i.ts),x.name,x.desc,x.formula,x.fields]:
    i.kind==='docs'?[KIND.docs,dt(i.ts),topic('docs'),x.inst?`${x.name} (${x.inst})`:'סיכום במייל',x.inst?'':x.mail,x.inst?docsText(x):'']:
    [KIND[i.kind]||i.kind,dt(i.ts),'',x.name,x.done?'בוצע':'פתוח',x.due?'עד '+x.due:''])}
  for(const s of d.support||[])rows.push(['פנייה למנהל',dt(s.at),MosditSupport.topicName(s.topic),s.body,s.reply,s.closed?'טופלה':'פתוחה']);
  for(const o of d.memberships||[])rows.push(['שיוך למוסד',dt(o.created_at),'',o.org,o.role,o.title]);
  for(const a of d.activity)rows.push(['יומן פעילות',dt(a.at),'',a.action,'',a.detail]);
  return '\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')}
function save(name,body,type){
  const u=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');a.href=u;a.download=name;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}
async function download(userId,kind){
  const d=await Backend.exportAccount(userId),day=new Date().toLocaleDateString('sv-SE');
  if(kind==='csv')save(`mosdit-${day}.csv`,toCsv(d),'text/csv;charset=utf-8');
  else save(`mosdit-${day}.json`,JSON.stringify(d,null,2),'application/json')}
const onDownload=(b,userId)=>{b.onclick=async()=>{b.disabled=true;try{await download(userId,b.dataset.xp);toast('הקובץ ירד')}catch(e){toast(heb(e))}finally{b.disabled=false}}};
const XBTN='<button class="btn g" type="button" data-xp="csv">קובץ לאקסל</button><button class="btn g" type="button" data-xp="json">קובץ מלא (JSON)</button>';

/* ---------- the user's own account page ---------- */
async function account(acc,isAdmin){
  let asked;try{asked=await Backend.deletionRequest()}catch(e){return}
  if(!acc.isConnected)return;
  const x=document.createElement('section');x.className='panel';
  x.innerHTML=`<h2>הורדת הנתונים שלי</h2><p>כל מה שהמערכת שומרת עליך: פרטי החשבון, החישובים, הנושאים, המשימות, הפניות למנהל והיומנים. הקובץ לאקסל נוח לקריאה, והקובץ המלא כולל הכול. קבצים ששמרת בדפדפן לא נכללים, ואפשר להוריד אותם במסך התקציב.</p><div class="row">${XBTN}</div>`;
  x.querySelectorAll('[data-xp]').forEach(b=>onDownload(b,null));acc.appendChild(x);
  if(isAdmin)return;
  const s=document.createElement('section');s.className='panel';acc.appendChild(s);
  const draw=()=>{
    s.innerHTML='<h2>מחיקת החשבון</h2>'+(asked
      ?`<p>ביקשת למחוק את החשבון ב-${esc(dt(asked))}. מנהל המערכת יטפל בבקשה, ועד אז החשבון פעיל ואפשר לבטל.</p><button class="btn g" type="button">ביטול הבקשה</button>`
      :'<p>הבקשה עוברת למנהל המערכת, והוא מוחק את החשבון עם כל הנתונים שלו. אחרי המחיקה אי אפשר לשחזר, ולכן כדאי להוריד קודם את הנתונים. ביומן הפעולות נשארים כתובת המייל וסוג הפעולות, לצורכי אבטחה.</p><button class="btn danger" type="button">בקשה למחיקת החשבון</button>');
    const b=s.querySelector('button');let armed=false;
    b.onclick=async()=>{
      if(!asked&&!armed){armed=true;b.textContent='ללחוץ שוב לשליחת הבקשה';return}
      b.disabled=true;
      try{if(asked)await Backend.cancelDeletion();else await Backend.requestDeletion();
        const was=asked;asked=await Backend.deletionRequest();toast(was?'הבקשה בוטלה':'הבקשה נשלחה');draw()}
      catch(e){b.disabled=false;toast(heb(e))}}};
  draw()}

/* ---------- admin page ---------- */
async function adminRows(m,users,reload){
  let reqs;try{reqs=await Backend.deletionRequests()}catch(e){return}
  const list=m.querySelector('.ulist');if(!list)return;
  const at=new Map(reqs.map(r=>[r.user_id,r.requested_at])),waiting=users.filter(u=>at.has(u.id));
  if(waiting.length){const p=document.createElement('p');p.className='lead';
    p.innerHTML='ביקשו למחוק את החשבון: '+waiting.map(u=>`<span dir="ltr">${esc(u.email)}</span>`).join(', ')+'. המשתמשים מופיעים ברשימה „הכול”.';m.querySelector('.lead').after(p)}
  list.querySelectorAll('[data-acct]').forEach(box=>{
    const u=users.find(x=>x.id===box.dataset.acct);if(!u)return;
    box.innerHTML=`<button class="btn g" type="button" data-more>${u.role==='admin'?'ייצוא':'ייצוא ומחיקה'}</button>`;
    box.querySelector('[data-more]').onclick=()=>{
      const li=box.closest('li'),old=li.querySelector('[data-acctbox]');if(old)return old.remove();
      const d=document.createElement('div');d.className='udata';d.dataset.acctbox='';
      d.innerHTML=`${at.has(u.id)?`<p>המשתמש ביקש למחוק את החשבון ב-${esc(dt(at.get(u.id)))}.</p>`:''}
        <h3>ייצוא כל הנתונים</h3><div class="row">${XBTN}</div>${u.role==='admin'?'':`
        <h3>מחיקת החשבון</h3><p class="note">נמחקים החשבון, ${Number(u.items)||0} הפריטים השמורים, הפניות ויומן הפעילות. אי אפשר לשחזר, ולכן כדאי לייצא קודם. יומן הפעולות נשאר, עם כתובת המייל. קבצים בדפדפן של המשתמש לא נמחקים מכאן.</p>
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

window.MosditAccountData=Object.freeze({account,adminRows,adminBadge});
})();
