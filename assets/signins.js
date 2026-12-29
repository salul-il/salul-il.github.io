/* signins.js: the sign-in log, suspicious sign-ins and the approved admin browsers (admin only; supabase/signins.sql).
   The database refuses all of it for everyone else. Nothing here blocks a sign-in. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dt=v=>v?new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'}):'—';
const KIND={signin:'כניסה',password:'הסיסמה הוגדרה או שונתה',factor_on:'אימות דו-שלבי: מכשיר נוסף',factor_off:'אימות דו-שלבי: מכשיר הוסר',codes:'קודים שגויים'};
const FLAG={device:'דפדפן או מכשיר חדש',network:'רשת חדשה',password_only:'עבר שלב ראשון בלי קוד',unapproved:'מכשיר מנהל לא מאושר',codes:'קודים שגויים שוב ושוב'};
const METHOD={password:'סיסמה',otp:'קוד במייל',magiclink:'קישור במייל',oauth:'Google',recovery:'איפוס סיסמה','email/signup':'אימות הרשמה'};

/* This browser's random key. The database keeps only its hash. Deleting the browser's data makes it a new device. */
const KEY='mosdit-device';let mem='';
function key(){
  try{const k=localStorage.getItem(KEY);if(/^[0-9a-f]{64}$/.test(k||''))return k}catch(e){}
  mem=mem||[...crypto.getRandomValues(new Uint8Array(32))].map(b=>b.toString(16).padStart(2,'0')).join('');
  try{localStorage.setItem(KEY,mem)}catch(e){}
  return mem}
/* After an admin signs in. A failure (also: signins.sql is not installed yet) must never disturb the sign-in. */
let sent='';
async function checkin(){try{const s=await Backend.session(),id=s&&s.access_token;if(!id||id===sent)return;await Backend.deviceCheckin(key());sent=id}catch(e){}}

const how=r=>[r.kind==='codes'?`${Number(r.hits)||0} ניסיונות ברבע שעה`:'',(r.method||'').split(',').filter(Boolean).map(x=>METHOD[x]||x).join(', '),r.kind==='signin'&&!r.passed?'השלב השני לא הושלם':''].filter(Boolean).join(' · ');
const row=r=>`<tr><td>${esc(dt(r.at))}</td><td>${r.email?`<span dir="ltr">${esc(r.email)}</span>`:'חשבון שנמחק'}${r.is_admin_account?' <span class="pill on">מנהל</span>':''}</td>
  <td>${esc(KIND[r.kind]||r.kind)}${how(r)?`<br><small>${esc(how(r))}</small>`:''}</td>
  <td>${esc(r.device||r.agent||'')}${r.device&&r.agent?`<br><small>${esc(r.agent)}</small>`:''}${r.ip?`<br><small dir="ltr">${esc(r.ip)}</small>`:''}</td>
  <td style="min-width:170px">${(r.flags||[]).map(f=>`<span class="pill st-pending">${esc(FLAG[f]||f)}</span>`).join(' ')}${r.mailed?'<br><small>נשלח מייל</small>':''}</td></tr>`;

async function page(m,back){
  if(!MosditAuth.isAdmin()){m.innerHTML='<div class="empty">אין לך הרשאה לעמוד הזה.</div>';return}
  let only=true,last=null;
  m.innerHTML=`<h1>כניסות והתראות</h1><p class="lead">כל כניסה למערכת נשמרת 24 חודשים. כניסה חריגה מסומנת, ובמקרים החשודים נשלח מייל למשתמש, ובחשבון מנהל לכל המנהלים. היומן לא כולל ניסיונות עם סיסמה שגויה.</p>
  <div class="seg"><button id="sback" class="btn g">חזרה לניהול משתמשים</button></div>
  <section class="panel" style="margin:16px 0 24px"><h2>המכשירים של המנהלים</h2><div id="sdev"><p class="note">טוען…</p></div></section>
  <h2>יומן הכניסות</h2><div class="seg" style="margin:8px 0 12px" id="sf" role="group" aria-label="סינון היומן"><button data-o="1" aria-pressed="true">רק חריגות</button><button data-o="" aria-pressed="false">הכול</button></div>
  <div id="slist"><p class="note">טוען…</p></div>`;
  const q=s=>m.querySelector(s),box=q('#slist');
  q('#sback').onclick=back;
  const load=async()=>{const r=await Backend.signinList(last,only);if(r.length)last=r[r.length-1].id;return r};
  let turn=0;
  const list=async()=>{const my=++turn;last=null;box.innerHTML='<p class="note">טוען…</p>';
    let rows;try{rows=await load()}catch(e){if(my===turn)box.innerHTML='<div class="empty">אי אפשר לטעון את היומן. רעננו את הדף. אם זה חוזר, ייתכן שהיומן עוד לא הופעל במסד הנתונים.</div>';return}
    if(my!==turn||!box.isConnected)return; // another filter, or back to the users
    if(!rows.length){box.innerHTML=`<div class="empty">${only?'אין כניסות חריגות.':'עוד אין כניסות ביומן.'}</div>`;return}
    box.innerHTML=`<div class="scroll"><table><thead><tr><th>תאריך ושעה</th><th>חשבון</th><th>מה קרה</th><th>מכשיר וכתובת</th><th>סימון</th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div><p><button id="smore" class="btn g">הצגת כניסות ישנות יותר</button></p>`;
    const more=q('#smore');more.hidden=rows.length<200;
    more.onclick=async()=>{more.disabled=true;
      try{const r=await load();if(my!==turn)return;box.querySelector('tbody').insertAdjacentHTML('beforeend',r.map(row).join(''));more.hidden=r.length<200}
      catch(e){MosditAuth.toast(MosditAuth.heb(e))}more.disabled=false}};
  for(const b of m.querySelectorAll('[data-o]'))b.onclick=()=>{only=!!b.dataset.o;for(const x of m.querySelectorAll('[data-o]'))x.setAttribute('aria-pressed',x===b);list()};
  await Promise.all([devices(q('#sdev')),list()]);
}

async function devices(box){
  let ds;try{await Backend.deviceCheckin(key());ds=await Backend.deviceList(key())}catch(e){box.innerHTML='<p class="note">רשימת המכשירים עוד לא הופעלה במסד הנתונים.</p>';return}
  const ok=ds.filter(d=>d.approved_at),mine=ds.find(d=>d.mine),can=!!(mine&&mine.approved_at);
  const may=d=>can||(!ok.length&&d.mine);
  box.innerHTML=`<p>${!ok.length?'עוד לא אושר מכשיר. אשרו את המכשיר הזה, ואחר כך היכנסו פעם אחת מהמכשיר השני ואשרו אותו מכאן.'
      :can?(ok.length<2?'כדאי לאשר גם מכשיר שני, כדי שאפשר יהיה לנהל את הרשימה אם הראשון יאבד.':'המכשיר הזה מאושר.')
      :'המכשיר הזה עוד לא מאושר. אפשר לאשר אותו רק ממכשיר שכבר אושר.'}</p>
    <p class="note">כניסת מנהל ממכשיר שלא ברשימה לא נחסמת, אבל נשלח עליה מייל לכל המנהלים. מחיקת נתוני הדפדפן הופכת אותו למכשיר חדש.</p>
    <ul class="ulist">${ds.map((d,i)=>`<li class="urow"><div class="uinfo"><div><b>${esc(d.name||d.agent||'דפדפן')}</b>${d.mine?' <span class="pill on">המכשיר הזה</span>':''}</div><small>${d.name?esc(d.agent)+' · ':''}שימוש אחרון ${esc(dt(d.last_at))}</small></div>
      <span class="pill ${d.approved_at?'st-approved':'st-pending'}">${d.approved_at?'מאושר':'לא מאושר'}</span>
      <div class="uact" style="align-items:flex-end">${!d.approved_at&&may(d)?`<form data-ok="${esc(d.id)}" novalidate style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end"><label class="f" for="dn${i}">שם למכשיר<input id="dn${i}" maxlength="40" placeholder="למשל: הטלפון שלי"></label> <button class="btn" type="submit">אישור</button></form>`:''}${can&&!(d.approved_at&&ok.length<2)?`<button class="btn g" type="button" data-rm="${esc(d.id)}" data-ask="${esc('המכשיר „'+(d.name||d.agent||'דפדפן')+'” מהרשימה')}">הסרה</button>`:''}</div></li>`).join('')}</ul>`;
  const run=async(b,f,t)=>{b.disabled=true;try{await f();MosditAuth.toast(t);await devices(box)}catch(e){b.disabled=false;MosditAuth.toast(MosditAuth.heb(e))}};
  for(const f of box.querySelectorAll('[data-ok]'))f.onsubmit=e=>{e.preventDefault();const n=f.querySelector('input').value.trim();
    if(n.length<2)return MosditAuth.toast('כתבו שם למכשיר.');run(f.querySelector('button'),()=>Backend.deviceSet(key(),f.dataset.ok,true,n),'המכשיר אושר')};
  for(const b of box.querySelectorAll('[data-rm]'))b.onclick=()=>run(b,()=>Backend.deviceSet(key(),b.dataset.rm,false,''),'המכשיר הוסר');
}
window.MosditSignins=Object.freeze({page,checkin,kindName:k=>KIND[k]||k});
})();
