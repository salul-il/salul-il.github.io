/* admin.js: approve join requests and view every user's data (admin only).
   The database itself refuses all of this unless the viewer is the admin AND signed in with two-factor. */
(function(){
"use strict";
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const STAT={pending:'ממתין לאישור',approved:'מאושר',blocked:'חסום'};
const BUILTIN={budget:'תקציב חודשי (מוכרים + שכ״ל)',vat:'אחוזים ומע״מ',loan:'הלוואה',dates:'תאריכים וימי עבודה'};
const dt=v=>v?new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'}):'—';
let users=[],filter='pending',openId=null;

async function refreshBadge(){
  try{const n=(await Backend.adminListUsers()).filter(u=>u.status==='pending').length;const b=$('#pendBadge');b.hidden=!n;b.textContent=n}catch(e){}
}

async function page(m){
  if(!window.MosditAuth||!MosditAuth.isAdmin()){m.innerHTML='<div class="empty">אין לך הרשאה לעמוד הזה.</div>';return}
  m.innerHTML='<h1>ניהול משתמשים</h1><p class="note">טוען…</p>';
  try{users=await Backend.adminListUsers()}catch(e){
    m.innerHTML=`<h1>ניהול משתמשים</h1><div class="empty">כדי לאשר משתמשים ולצפות בנתונים צריך אימות דו-שלבי פעיל.<br><a href="#account">הפעילו אותו בעמוד „חשבון ואבטחה”</a> וחזרו לכאן.</div>`;return}
  if(!users.some(u=>u.status===filter)&&filter!=='all')filter=users.some(u=>u.status==='pending')?'pending':'all';
  render(m);
}

function render(m){
  const cnt=k=>k==='all'?users.length:users.filter(u=>u.status===k).length;
  const list=users.filter(u=>filter==='all'||u.status===filter);
  const pend=cnt('pending');
  const b=$('#pendBadge');b.hidden=!pend;b.textContent=pend;
  m.innerHTML=`<h1>ניהול משתמשים</h1>
  <p class="lead">${pend?`${pend} בקשות ממתינות לאישור.`:'אין בקשות ממתינות.'} משתמש חסום מאבד מיד את הגישה לנתונים שלו.</p>
  <div class="seg" id="af">${['pending','approved','blocked','all'].map(k=>`<button data-f="${k}" aria-pressed="${k===filter}">${k==='all'?'הכול':STAT[k]} (${cnt(k)})</button>`).join('')}
   <button id="arf" class="btn g">רענון</button></div>
  <ul class="ulist">${list.map(u=>`<li class="urow">
    <div class="uinfo"><div><b>${esc(u.full_name||'ללא שם')}</b>${u.role==='admin'?' <span class="pill on">מנהל</span>':''}</div>
      ${u.org_name||u.org_role?`<span class="uorg">${esc(u.org_role||'')}${u.org_role&&u.org_name?' · ':''}${esc(u.org_name||'')}</span>`:''}
      <span class="uemail"><span dir="ltr">${esc(u.email)}</span>${u.phone?` · <a dir="ltr" href="tel:${esc(u.phone)}">${esc(u.phone)}</a>`:''}</span>
      ${u.request_note?`<span class="unote">„${esc(u.request_note)}”</span>`:''}
      <small>נרשם ${esc(dt(u.created_at))} · כניסה אחרונה ${esc(dt(u.last_sign_in_at))} · ${Number(u.items)||0} פריטים</small></div>
    <span class="pill st-${esc(u.status)}">${esc(STAT[u.status]||u.status)}</span>
    <div class="uact">${u.role==='admin'?'':[
      u.status!=='approved'?`<button class="btn" data-s="approved" data-u="${esc(u.id)}">אישור</button>`:'',
      u.status!=='blocked'?`<button class="btn g" data-s="blocked" data-u="${esc(u.id)}">${u.status==='pending'?'דחייה':'חסימה'}</button>`:'',
    ].join('')}${Number(u.items)?`<button class="btn g" data-view="${esc(u.id)}">צפייה בנתונים</button>`:''}</div>
    ${openId===u.id?'<div class="udata" id="udata"><p class="note">טוען…</p></div>':''}
  </li>`).join('')||'<li class="empty">אין משתמשים ברשימה הזו.</li>'}</ul>`;
  m.querySelectorAll('#af [data-f]').forEach(x=>x.onclick=()=>{filter=x.dataset.f;openId=null;render(m)});
  $('#arf').onclick=()=>page(m);
  m.querySelectorAll('[data-s]').forEach(x=>x.onclick=async()=>{
    x.disabled=true;
    try{await Backend.adminSetStatus(x.dataset.u,x.dataset.s);MosditAuth.toast(x.dataset.s==='approved'?'המשתמש אושר':'הגישה נחסמה');await page(m)}
    catch(e){x.disabled=false;MosditAuth.toast(MosditAuth.heb(e))}});
  m.querySelectorAll('[data-view]').forEach(x=>x.onclick=()=>{openId=openId===x.dataset.view?null:x.dataset.view;render(m);if(openId)showData(openId)});
}

async function showData(id){
  const box=$('#udata');if(!box)return;
  let items;try{items=await Backend.adminUserItems(id)}catch(e){box.textContent=MosditAuth.heb(e);return}
  const topics=items.filter(x=>x.kind==='topic'),calcs=items.filter(x=>x.kind==='calc').sort((a,b)=>b.ts-a.ts);
  const tname=t=>BUILTIN[t]||(topics.find(x=>'t-'+x.key===t)||{}).name||t;
  box.innerHTML=`<p class="note">צפייה בלבד. השינויים נעשים רק על ידי המשתמש עצמו.</p>
   ${topics.length?`<h3>נושאים מותאמים (${topics.length})</h3><ul class="hist">${topics.map(t=>`<li><div class="t">${esc(t.name)}<small dir="ltr">${esc(t.formula)}</small></div></li>`).join('')}</ul>`:''}
   <h3>חישובים שמורים (${calcs.length})</h3>${calcs.length?`<ul class="hist">${calcs.map(c=>`<li><div class="t">${esc(c.label)}<small>${esc(tname(c.topic))} · ${esc(dt(c.ts))}${c.detail?' · '+esc(c.detail):''}</small></div><span class="v">${esc(c.value)}</span></li>`).join('')}</ul>`:'<p class="note">אין חישובים שמורים.</p>'}`;
}

window.MosditAdmin=Object.freeze({page,refreshBadge});
})();
