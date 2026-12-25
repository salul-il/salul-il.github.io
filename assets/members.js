/* members.js: owners, institutions, the people in them and their permissions (M-061, M-109). Screen #members, and the
   invitation shown at sign-in. Who may see and change what is decided in the database (supabase/orgs.sql); the buttons
   here only follow it. Until that file is installed org_state does not exist, and nothing of this appears. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ROLE={manager:'מנהל',staff:'איש צוות',external:'גורם חיצוני'},KIND={owner:'בעלות',institution:'מוסד'},PERM={read:'צפייה',write:'עריכה'};
/* What may be opened for the people of an institution: screens with shared data, and the calculators, whose results are saved for
   the institution (MosditShared.calc). The database knows other modules too, but permission for them would open nothing, so they
   are not offered here. A new shared screen is added to FIRST. */
const FIRST=['docs','expenses','upkeep'],CALC=()=>MosditShared.calc.LIST,once=m=>m==='myschedule'||MosditShared.calc.UNKEPT.includes(m); // once: one kind of permission only
const LIVE=()=>[...FIRST,...CALC(),...MosditShared.live()];
const name=id=>window.MosditApp&&MosditApp.topicName(id)||id;
const L=()=>window.MosditLicense,toast=t=>MosditAuth.toast(t);
const day=v=>v?L().show(v):'';
const ERR=[[/member quota/,'הגעת למספר המשתמשים שהרישיון כולל, יחד עם הזמנות שמחכות. אפשר להסיר משתמש או לבטל הזמנה, או לבקש ממנהל המערכת להגדיל.'],
  [/institution quota/,'הגעת למספר המוסדות שהרישיון כולל. להוספה פונים למנהל המערכת.'],[/already a member/,'האדם הזה כבר משתמש כאן. אפשר לשנות את ההרשאות שלו ברשימה.'],
  [/invited too often/,'כבר נשלחו היום 5 הזמנות לכתובת הזו. אפשר לנסות שוב מחר.'],[/too many invitations/,'נשלחו היום 50 הזמנות. אפשר להמשיך מחר.'],[/bad email/,'כתובת המייל לא תקינה.'],[/bad date/,'התאריך לא תקין.'],[/at least one module/,'בחרו הרשאה לפחות לתחום אחד.'],
  [/own permissions/,'אי אפשר לשנות את ההרשאות של עצמך.'],[/level above/,'מנהל ממונה, משתנה או מוסר רק על ידי מי שמעליו.'],[/not licensed|permission not allowed/,'התחום הזה לא פתוח כאן.'],
  [/no such member/,'המשתמש כבר לא ברשימה. רעננו את הדף.'],[/orgs_parent_code/,'כבר יש כאן מוסד עם הסמל הזה.'],[/orgs_name_check/,'השם צריך להיות באורך 2 עד 120 תווים.'],[/not found or expired/,'ההזמנה כבר לא בתוקף. בקשו ממי שהזמין לשלוח חדשה.'],
  [/organization not active/,'המוסד לא פעיל כרגע או שהרישיון שלו הסתיים. פנו למי ששלח את ההזמנה.'],[/account not allowed/,'הגישה לחשבון הזה נעצרה בעבר. פנו למנהל המערכת.'],[/^not allowed|two-factor required/,'אין לך הרשאה לפעולה הזו.']];
const heb=e=>{const m=e&&e.message||'';for(const [r,t] of ERR)if(r.test(m))return t;return MosditAuth.heb(e)};

/* ---------- what the database says about the signed-in user ---------- */
const NONE={member:false,need_2fa:false,invites:[],orgs:[]};
let S=NONE,mine=[],on=false,run=0,later=false,view='';   // on: orgs.sql is installed. view: the organization open on the screen
async function load(){const me=++run;let r=null,w=[];try{r=await Backend.orgState();if(r&&r.member)w=await Backend.myMemberships().catch(()=>[])}catch(e){}
  if(me===run){on=!!r;mine=w;S=Object.assign({},NONE,r||{});if(S.orgs.length)await MosditOrgLeave.load();else MosditOrgLeave.reset()}return has()}
const has=()=>on&&(MosditAuth.isAdmin()||S.orgs.length>0||S.need_2fa||S.invites.length>0);
const inside=()=>on&&(S.orgs.length>0||S.need_2fa);   // may enter the site without a personal license
const reset=()=>{run++;MosditOrgLeave.reset();S=NONE;mine=[];on=false;view=''};
const signedOut=()=>{reset();later=false};
const org=id=>S.orgs.find(o=>o.id===id),orgName=id=>(org(id)||{}).name||'';

/* an owner without its number, or an institution without its code: the manager fills it in (setup.js), once identify-org.sql is installed */
const missing=o=>o.active&&!(o.kind==='owner'?o.reg_no:o.code);
let asked=null;const numbers=()=>asked=asked||Backend.identifyOrg().then(()=>true,()=>{asked=null;return false});
const nameless=async()=>{const o=MosditAuth.isAdmin()?null:S.orgs.find(x=>!org(x.parent)&&missing(x));return o&&await numbers()?o:null};

/* ---------- small pieces ---------- */
const perms=(role,p)=>role==='manager'?'כל התחומים':Object.keys(p||{}).map(k=>name(k)+': '+(PERM[p[k]]||p[k])).join(' · ')||'בלי הרשאות';
const live=o=>LIVE().filter(m=>(o.modules||[]).includes(m)&&(!org(o.parent)||org(o.parent).modules.includes(m)));
const boxes=(all,chosen,key)=>`<div class="fl" role="group" aria-label="תחומים">${all.map(x=>`<label class="check"><input type="checkbox" data-${key}="${esc(x)}" ${chosen.includes(x)?'checked':''}><span>${esc(name(x))}</span></label>`).join('')||'<p class="note">עוד לא נפתחו תחומים.</p>'}</div>`;
const checked=(b,key)=>[...b.querySelectorAll(`[data-${key}]`)].filter(x=>x.checked).map(x=>x.dataset[key]);
const need2fa='<div class="empty">מנהל וגורם חיצוני נכנסים רק עם אימות דו-שלבי.<br><a href="#account">הפעלת אימות דו-שלבי</a></div>';
/* runs one action of a button or a form: locks the buttons, and on success reads everything again */
async function act(box,fn,done){const bs=[...box.querySelectorAll('button')].filter(b=>!b.disabled);bs.forEach(b=>b.disabled=true);
  try{const r=await fn();const t=typeof done==='function'?done(r):done;await load();if(t)toast(t);return true}
  catch(e){bs.forEach(b=>b.disabled=false);const z=box.querySelector('[role=alert]');if(z)z.textContent=heb(e);else toast(heb(e));return false}}

/* after an answer that was lost it may be open already: the list is read again before another try */
const opened=(box,form,same,send)=>async()=>{
  if(box.lost){const had=new Set(S.orgs.map(o=>o.id)),x=(await Backend.orgState()).orgs.find(o=>!had.has(o.id)&&same(o));if(x){await Backend.savedBefore(form);return x.id}}
  try{return await send()}catch(e){box.lost=MosditAuth.offline(e);throw e}};

/* ---------- role, title, permissions and end date: the same fields for an invitation and for a change ---------- */
function fields(o,x={}){const role=x.role||'staff',roles=['staff','external',...(o.top?['manager']:[])];
  return `<div class="fl" style="margin-top:14px"><label class="f">סוג המשתמש<select data-k="role">${roles.map(r=>`<option value="${r}" ${r===role?'selected':''}>${ROLE[r]}${r==='manager'?' של '+(o.kind==='owner'?'הבעלות':'המוסד'):''}</option>`).join('')}</select></label>
    <label class="f">תפקיד, לתצוגה בלבד (לא חובה)<input data-k="title" maxlength="80" value="${esc(x.title)}" placeholder="למשל: מזכירות"></label>
    <label class="f">בתוקף עד (לא חובה)<input data-k="until" type="date" min="${L().todayIL()}" value="${esc(x.valid_until)}"></label></div>
   <div data-perms><div class="fl" style="margin-top:14px">${live(o).map(m=>`<label class="f">${esc(name(m))}<select data-p="${m}"><option value="">בלי גישה</option>${(once(m)?['read']:['read','write']).map(p=>`<option value="${p}" ${(x.perms||{})[m]===p?'selected':''}>${PERM[p]}</option>`).join('')}</select></label>`).join('')||'<p class="note">עוד לא נפתחו כאן תחומים, ולכן אפשר להזמין רק מנהל.</p>'}</div>${live(o).some(m=>CALC().includes(m))?'<p class="note">במחשבונים, „עריכה” היא שמירה של חישובים למוסד. חישוב שכר פתוח לשימוש בלבד ולא נשמר.</p>':''}</div>
   <p class="note" data-hint></p>`}
function wireFields(b,o,x={}){const role=b.querySelector('[data-k=role]'),upd=()=>{const r=role.value;
    b.querySelector('[data-perms]').hidden=r==='manager';
    b.querySelectorAll('[data-p] option[value=write]').forEach(p=>{p.disabled=p.hidden=r==='external';if(r==='external'&&p.selected)p.parentNode.value='read'});
    b.querySelector('[data-hint]').textContent=(r==='manager'?'מנהל רואה ועורך הכול, ומנהל את המשתמשים. הוא נכנס רק עם אימות דו-שלבי.':r==='external'?'גורם חיצוני, למשל חשב שכר או רואה חשבון: צפייה בלבד, רק עם אימות דו-שלבי, וכל פתיחה נרשמת ביומן.':'איש צוות רואה רק את התחומים שנבחרו.')+(o.kind==='owner'?' ההרשאה חלה גם על כל המוסדות של הבעלות.':'')};
  role.onchange=upd;upd();
  return ()=>{const g=k=>b.querySelector(`[data-k=${k}]`).value.trim(),r=g('role'),p={};
    /* permissions for modules without a screen here stay as they were */
    if(r!=='manager'){for(const [k,v] of Object.entries(x.perms||{}))if(!LIVE().includes(k)&&o.modules.includes(k))p[k]=r==='external'?'read':v;b.querySelectorAll('[data-p]').forEach(s=>{if(s.value)p[s.dataset.p]=s.value})}
    if(r!=='manager'&&!Object.keys(p).length)return {error:'בחרו הרשאה לפחות לתחום אחד.',at:'[data-p]'};
    const u=g('until');if(u&&u<L().todayIL())return {error:'בחרו תאריך מהיום והלאה, או השאירו ריק.',at:'[data-k=until]'};
    return {role:r,title:g('title'),perms:p,until:u||null}}}

/* ---------- the screen ---------- */
async function page(m){
  const admin=MosditAuth.isAdmin(),TITLE=admin?'בעלויות, מוסדות והרשאות':'אנשי המוסד והרשאות';
  m.innerHTML=`<h1>${TITLE}</h1><p class="lead">מי נכנס למערכת מטעם המוסד, ומה כל אחד רואה ועורך.</p><div id="mb"><p class="note">טוען…</p></div>`;
  await load();const box=m.querySelector('#mb');if(!box.isConnected)return;
  if(!on){box.innerHTML='<div class="empty">המסך עוד לא הופעל.</div>';return}
  draw(box,admin)}

function draw(box,admin){
  if(!org(view))view=(S.orgs[0]||{}).id||'';
  const o=org(view),again=()=>{if(box.isConnected)draw(box,admin)};
  box.innerHTML=`<div id="mi"></div>${S.need_2fa?need2fa:''}
   ${S.orgs.length||admin?`<div class="fl">${S.orgs.length?`<label class="f">בעלות או מוסד<select id="mo">${S.orgs.map(x=>`<option value="${esc(x.id)}" ${x.id===view?'selected':''}>${x.parent&&org(x.parent)?'— ':''}${esc(x.name)} (${KIND[x.kind]}${x.active?'':', סגור'})</option>`).join('')}</select></label>`:''}</div>
   ${admin?'<div class="row"><button class="btn g" type="button" id="mn">פתיחת בעלות או מוסד</button></div>':''}<div id="me"></div>`:S.need_2fa||S.invites.length?'':'<div class="empty">אין לך כרגע מוסד לניהול.</div>'}
   <div id="ms"></div>`;
  invites(box.querySelector('#mi'),async()=>{await MosditRequests.load();MosditApp.route()});
  const sel=box.querySelector('#mo');if(sel)sel.onchange=()=>{view=sel.value;again();const s=box.querySelector('#mo');if(s)s.focus()};
  const add=box.querySelector('#mn');if(add)add.onclick=()=>orgForm(box.querySelector('#me'),null,id=>{view=id||view;again()});
  if(o)one(box.querySelector('#ms'),o,admin,again)}

/* one owner or institution: facts, its institutions, its people, open invitations, and a new invitation */
async function one(b,o,admin,again){
  const kids=S.orgs.filter(x=>x.parent===o.id),left=o.max_members-o.used,ended=!o.until||o.until<L().todayIL(),mods=live(o);
  b.innerHTML=`<section class="panel sec"><h2>${esc(o.name)}</h2>
    <p><span class="pill ${o.active&&!ended?'on':'st-blocked'}">${!o.active?'סגור':ended?'הרישיון הסתיים '+esc(day(o.until)):'רישיון עד '+esc(day(o.until))}</span> <span class="pill">${o.used} מתוך ${o.max_members} משתמשים${o.parent||kids.length?' בכל הבעלות':''}</span></p>
    <p class="note">${o.code?'סמל מוסד '+esc(o.code)+' · ':''}${o.reg_no?'מספר עמותה או חברה '+esc(o.reg_no)+' · ':''}תחומים פתוחים: ${mods.length?mods.map(x=>esc(name(x))).join(', '):'עוד לא נפתחו'}</p>
    <div class="row">${admin?'<button class="btn g" type="button" data-edit>שינוי פרטים ורישיון</button>':''}${!admin&&o.parent&&o.top?'<button class="btn g" type="button" data-mods>שינוי התחומים של המוסד</button>':''}</div><div data-num></div><div data-box></div></section>
   ${o.kind==='owner'?`<section class="sec"><h2>המוסדות של הבעלות (${kids.length<=o.max_institutions?kids.length+' מתוך '+o.max_institutions:kids.length})</h2>${kids.length?`<ul class="ulist">${kids.map(k=>`<li class="urow"><div class="uinfo"><div><b>${esc(k.name)}</b>${k.active?'':' <span class="pill st-blocked">סגור</span>'}</div><small>${k.code?'סמל '+esc(k.code)+' · ':''}${live(k).map(x=>esc(name(x))).join(', ')||'בלי תחומים'}</small></div><div class="uact"><button class="btn g" type="button" data-go="${esc(k.id)}" aria-label="ניהול ${esc(k.name)}">ניהול</button></div></li>`).join('')}</ul>`:'<div class="empty">עוד לא נוספו מוסדות.</div>'}
     ${kids.length<o.max_institutions?`<form class="panel sec" data-kid novalidate><h3>הוספת מוסד</h3><div class="fl"><label class="f">שם המוסד<input data-k="name" maxlength="120"></label><label class="f">סמל מוסד (לא חובה)<input data-k="code" inputmode="numeric" maxlength="9" dir="ltr"></label></div>${boxes(mods,mods,'m')}<p class="msg" role="alert"></p><div class="row"><button class="btn" type="submit">הוספה</button></div></form>`:'<p class="note">להוספת מוסד נוסף פונים למנהל המערכת.</p>'}</section>`:''}
   <section class="sec"><h2>משתמשים</h2><div data-people><p class="note">טוען…</p></div></section>
   <section class="sec" data-open hidden><h2>הזמנות שמחכות לתשובה</h2><div></div></section>
   <form class="panel sec" data-inv novalidate><h2>הזמנת משתמש</h2>${o.active&&!ended?`<label class="f">כתובת המייל<input data-k="email" type="email" dir="ltr" maxlength="254" autocomplete="off"></label>${fields(o)}
     <p class="note">ההזמנה בתוקף לשבעה ימים, ואפשר לאשר אותה רק בחשבון עם אותה כתובת מייל. ${left>0?(left===1?'נשאר מקום למשתמש אחד.':`נשאר מקום ל-${left} משתמשים.`):'לא נשאר מקום ברישיון.'}</p><p class="msg" role="alert"></p><div class="row"><button class="btn" type="submit">שליחת הזמנה</button></div>`:'<p class="note">אפשר להזמין רק למוסד פעיל עם רישיון בתוקף.</p>'}</form><div data-leaving></div>`;
  const q=s=>b.querySelector(s);MosditOrgLeave.section(q('[data-leaving]'),o,again);
  b.querySelectorAll('[data-go]').forEach(x=>x.onclick=()=>{view=x.dataset.go;again();scrollTo(0,0)});
  if(q('[data-edit]'))q('[data-edit]').onclick=()=>orgForm(q('[data-box]'),o,again);
  if(q('[data-mods]'))q('[data-mods]').onclick=()=>{const p=org(o.parent),bx=q('[data-box]');
    bx.innerHTML=`<form class="udata" novalidate>${boxes(LIVE().filter(x=>p&&p.modules.includes(x)),mods,'m')}<p class="note">תחום שמסירים נסגר מיד לכל המשתמשים במוסד. הנתונים לא נמחקים.</p><p class="msg" role="alert"></p><div class="row"><button class="btn" type="submit">שמירה</button></div></form>`;
    bx.firstChild.onsubmit=async e=>{e.preventDefault();if(await act(bx,()=>Backend.orgSetModules(o.id,keep(o,checked(bx,'m'),p)),'התחומים נשמרו'))again()}};
  if(!admin&&missing(o))numbers().then(ok=>{const n=q('[data-num]');if(ok&&n)MosditSetup.body(n,o,async()=>{await load();toast('המספר נשמר');again()})});
  if(q('[data-kid]'))MosditSetup.fill(q('[data-kid] [data-k=code]'),q('[data-kid] [data-k=name]'),()=>'institution');
  if(q('[data-kid]'))q('[data-kid]').onsubmit=async e=>{e.preventDefault();const f=q('[data-kid]'),n=f.querySelector('[data-k=name]').value.trim(),c=f.querySelector('[data-k=code]').value.trim(),z=f.querySelector('[role=alert]');
    if(n.length<2){z.textContent='מלאו את שם המוסד.';f.querySelector('[data-k=name]').focus();return}if(c&&!/^\d*[1-9]\d*$/.test(c)){z.textContent='סמל המוסד צריך להיות מספר.';f.querySelector('[data-k=code]').focus();return}
    if(await act(f,opened(f,'org',x=>x.parent===o.id&&x.name===n,()=>Backend.orgAddInstitution(o.id,n,c,checked(f,'m'))),'המוסד נוסף'))again()};
  const inv=q('[data-inv]');
  if(inv.querySelector('[data-k=email]')){const read=wireFields(inv,o);inv.onsubmit=async e=>{e.preventDefault();const z=inv.querySelector('[role=alert]'),em=inv.querySelector('[data-k=email]').value.trim(),v=read();
    z.textContent='';if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)){z.textContent='מלאו כתובת מייל תקינה.';inv.querySelector('[data-k=email]').focus();return}if(v.error){z.textContent=v.error;inv.querySelector(v.at).focus();return}
    if(await act(inv,()=>Backend.orgInvite(o.id,em,v),sent))again()}}
  /* people and open invitations */
  let ppl,open;try{[ppl,open]=await Promise.all([Backend.orgMembers(o.id),Backend.orgInvites(o.id)])}catch(e){const p=q('[data-people]');if(p)p.innerHTML=`<div class="empty">${ended||!o.active?'הרשימה תיפתח כשהרישיון יהיה בתוקף.':esc(heb(e))}</div>`;return}
  if(!b.isConnected||!q('[data-people]'))return;
  const me=await Backend.uid(),may=x=>x.user_id!==me&&(x.role!=='manager'||o.top),who=x=>x.full_name||x.email;
  q('[data-people]').innerHTML=ppl.length?`<ul class="ulist">${ppl.map((x,i)=>{const over=x.valid_until&&x.valid_until<L().todayIL();return `<li class="urow" data-i="${i}"><div class="uinfo"><div><b>${esc(who(x))}</b>${x.title?' · '+esc(x.title):''} <span class="pill ${x.role==='manager'?'on':''}">${esc(ROLE[x.role]||x.role)}</span>${over?' <span class="pill st-blocked">הסתיים</span>':''}</div>
     <span class="uemail" dir="ltr">${esc(x.email)}</span><small>${esc(perms(x.role,x.perms))}${x.valid_until?' · עד '+esc(day(x.valid_until)):''}</small></div>
     <div class="uact">${may(x)?`<button class="btn g" type="button" data-ch aria-label="שינוי ההרשאות: ${esc(who(x))}">שינוי</button><button class="btn g" type="button" data-rm data-ask="${esc(who(x))}" aria-label="הסרה: ${esc(who(x))}">הסרה</button>`:x.user_id===me?'<small>זה החשבון שלך</small>':'<small>מנוהל על ידי מי שמעליו</small>'}</div></li>`}).join('')}</ul>`:'<div class="empty">עוד אין כאן משתמשים.</div>';
  b.querySelectorAll('[data-people] [data-i]').forEach(li=>{const x=ppl[+li.dataset.i],ch=li.querySelector('[data-ch]'),rm=li.querySelector('[data-rm]');
    if(rm)rm.onclick=async()=>{if(await act(li,()=>Backend.orgRemoveMember(o.id,x.user_id),'המשתמש הוסר, והגישה שלו נסגרה'))again()};
    if(ch)ch.onclick=()=>{const was=li.querySelector('form');if(was)return was.remove();
      const f=document.createElement('form');f.className='udata';f.noValidate=true;f.innerHTML=fields(o,x)+'<p class="msg" role="alert"></p><div class="row"><button class="btn" type="submit">שמירת ההרשאות</button></div>';li.appendChild(f);
      const read=wireFields(f,o,x);f.querySelector('select').focus();
      f.onsubmit=async e=>{e.preventDefault();const v=read();if(v.error){f.querySelector('[role=alert]').textContent=v.error;f.querySelector(v.at).focus();return}
        if(await act(f,()=>Backend.orgSetMember(o.id,x.user_id,v),'ההרשאות נשמרו'))again()}}});
  const oi=q('[data-open]');oi.hidden=!open.length;
  oi.querySelector('div').innerHTML=open.length?`<ul class="ulist">${open.map((x,i)=>`<li class="urow" data-i="${i}"><div class="uinfo"><div><b dir="ltr">${esc(x.email)}</b>${x.title?' · '+esc(x.title):''} <span class="pill">${esc(ROLE[x.role]||x.role)}</span></div><small>${esc(perms(x.role,x.perms))} · ההזמנה בתוקף עד ${esc(new Date(x.expires_at).toLocaleDateString('he-IL'))}</small></div>
     <div class="uact">${x.role!=='manager'||o.top?`<button class="btn g" type="button" data-re aria-label="שליחה חוזרת אל ${esc(x.email)}">שליחה חוזרת</button><button class="btn g" type="button" data-rm data-ask="ההזמנה של ${esc(x.email)}" aria-label="ביטול ההזמנה של ${esc(x.email)}">ביטול</button>`:''}</div></li>`).join('')}</ul>`:'';
  oi.querySelectorAll('[data-i]').forEach(li=>{const x=open[+li.dataset.i],re=li.querySelector('[data-re]'),rm=li.querySelector('[data-rm]');
    if(re)re.onclick=async()=>{if(await act(li,()=>Backend.orgInvite(o.id,x.email,{role:x.role,title:x.title,perms:x.perms,until:x.valid_until}),sent))again()};
    if(rm)rm.onclick=async()=>{if(await act(li,()=>Backend.orgCancelInvite(x.id),'ההזמנה בוטלה'))again()}})}
const sent=r=>r&&r.emailed?'ההזמנה נשלחה במייל':'ההזמנה נשמרה, אבל המייל לא נשלח. בקשו מהמוזמן להיכנס לאתר עם הכתובת הזו';
/* modules without a screen here stay as they were, as long as the owner has them */
const keep=(o,chosen,p)=>(o.modules||[]).filter(x=>!LIVE().includes(x)&&(!p||p.modules.includes(x))).concat(chosen);

/* ---------- system admin: open or change an owner or an institution, with its license ---------- */
function orgForm(box,o,done){
  const owners=S.orgs.filter(x=>x.kind==='owner'),t0=L().todayIL(),own=!!(o&&o.parent);
  box.innerHTML=`<form class="panel sec" novalidate><h2>${o?'שינוי פרטים ורישיון':'פתיחת בעלות או מוסד'}</h2><div class="fl">
    ${o?'':`<label class="f">סוג<select data-k="kind"><option value="owner">בעלות (עמותה או חברה)</option><option value="institution">מוסד</option></select></label>`}
    <label class="f" data-only="institution">הבעלות של המוסד<select data-k="parent"><option value="">מוסד עצמאי, בלי בעלות</option>${owners.map(x=>`<option value="${esc(x.id)}" ${o&&o.parent===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label>
    <label class="f">שם<input data-k="name" maxlength="120" value="${esc(o&&o.name)}"></label>
    <label class="f">מספר עמותה או חברה (לא חובה)<input data-k="reg" data-check="amuta" inputmode="numeric" maxlength="12" dir="ltr" value="${esc(o&&o.reg_no)}"></label>
    <label class="f" data-only="institution">סמל מוסד<input data-k="code" inputmode="numeric" maxlength="9" dir="ltr" value="${esc(o&&o.code)}"></label></div>
    <h3>תחומים</h3>${boxes(LIVE(),o?o.modules:FIRST,'m')}
    <div data-top><h3>רישיון</h3><div class="fl"><label class="f">בתוקף עד<input data-k="until" type="date" max="${L().addDays(t0,3650)}" value="${esc(o&&o.until||L().addDays(t0,365))}"></label>
     <label class="f">כמה משתמשים מותר<input data-k="memb" type="number" min="1" max="1000" value="${o&&!own?o.max_members:10}"></label>
     <label class="f" data-only="owner">כמה מוסדות מותר<input data-k="inst" type="number" min="0" max="200" value="${o?o.max_institutions:1}"></label></div></div>
    <p class="note" data-under>הרישיון ומספר המשתמשים נקבעים בבעלות.</p>
    <label class="check"><input type="checkbox" data-k="active" ${!o||o.active?'checked':''}><span>פעיל. מוסד סגור לא נפתח לאף אחד, והנתונים נשמרים.</span></label>
    <p class="msg" role="alert"></p><div class="row"><button class="btn" type="submit">${o?'שמירה':'פתיחה'}</button><button class="btn g" type="button" data-x>ביטול</button></div></form>`;
  const q=k=>box.querySelector(`[data-k=${k}]`),z=box.querySelector('[role=alert]'),kind=()=>o?o.kind:q('kind').value;
  const upd=()=>{const k=kind(),under=k==='institution'&&!!q('parent').value;box.querySelectorAll('[data-only]').forEach(e=>e.hidden=e.dataset.only!==k);box.querySelector('[data-top]').hidden=under;box.querySelector('[data-under]').hidden=!under};
  MosditSetup.fill(q('reg'),q('name'),()=>kind()==='owner'?'owner':'');MosditSetup.fill(q('code'),q('name'),()=>'institution');
  if(q('kind'))q('kind').onchange=upd;q('parent').onchange=upd;upd();q('name').focus();
  box.querySelector('[data-x]').onclick=()=>{box.innerHTML=''};
  box.querySelector('form').onsubmit=async e=>{e.preventDefault();z.textContent='';
    const k=kind(),parent=k==='institution'?q('parent').value||null:null,n=q('name').value.trim(),reg=q('reg').value.replace(/[\s-]/g,''),code=k==='institution'?q('code').value.trim():'',memb=+q('memb').value,inst=k==='owner'?+q('inst').value:0;
    if(n.length<2){q('name').focus();return z.textContent='מלאו שם.'}
    if(reg){const c=MosditValidate.check('amuta',reg);if(!c.ok){q('reg').focus();return z.textContent=c.msg}}
    if(code&&!/^\d*[1-9]\d*$/.test(code))return z.textContent='סמל המוסד צריך להיות מספר.';
    if(!parent&&!q('until').value)return z.textContent='בחרו עד מתי הרישיון בתוקף.';
    if(!parent&&!(Number.isInteger(memb)&&memb>=1&&memb<=1000))return z.textContent='מספר המשתמשים צריך להיות בין 1 ל-1000.';
    if(!(Number.isInteger(inst)&&inst>=0&&inst<=200))return z.textContent='מספר המוסדות צריך להיות בין 0 ל-200.';
    let id;if(await act(box,async()=>{const send=()=>Backend.adminSaveOrg({id:o&&o.id,kind:k,parent,name:n,reg_no:reg,code,modules:o?keep(o,checked(box,'m')):checked(box,'m'),until:parent?null:q('until').value,max_inst:inst,max_memb:parent?null:memb,active:q('active').checked});id=await(o?send:opened(box,'new org',x=>x.kind===k&&(x.parent||null)===parent&&x.name===n,send))()},o?'נשמר':'נפתח. עכשיו אפשר להזמין את המנהל'))done(id)}}

/* ---------- an invitation to the signed-in user ---------- */
function invites(b,done){
  if(!S.invites.length){b.innerHTML='';return}
  b.innerHTML=S.invites.map((x,i)=>`<section class="panel sec" data-v="${i}"><h2>הזמנה להצטרף אל ${esc(x.org_name)}</h2>
    <p>${x.invited_by?'ההזמנה נשלחה על ידי '+esc(x.invited_by)+'. ':''}סוג המשתמש: ${esc(ROLE[x.role]||x.role)}${x.title?', '+esc(x.title):''}.</p><p class="note">${esc(perms(x.role,x.perms))}. ההזמנה בתוקף עד ${esc(new Date(x.expires_at).toLocaleDateString('he-IL'))}.${x.role==='staff'?'':' לתפקיד הזה צריך להפעיל אימות דו-שלבי אחרי ההצטרפות.'}</p>
    <p class="msg" role="alert"></p><div class="row"><button class="btn" type="button" data-yes>הצטרפות</button><button class="btn g" type="button" data-no data-ask="ההזמנה של ${esc(x.org_name)}">דחיית ההזמנה</button></div></section>`).join('');
  b.querySelectorAll('[data-v]').forEach(s=>{const x=S.invites[+s.dataset.v];
    s.querySelector('[data-yes]').onclick=async()=>{if(await act(s,()=>Backend.orgAcceptInvite(x.id),'הצטרפת אל '+x.org_name))done(true)};
    s.querySelector('[data-no]').onclick=async()=>{if(await act(s,()=>Backend.orgCancelInvite(x.id),'ההזמנה נדחתה'))done(false)}})}
/* at sign-in, for someone who cannot enter the site yet (auth.js). True when there is an invitation to show. */
const invited=async()=>{if(later)return false;await load();return S.invites.length>0};
function gate(box,again){box.innerHTML='<h1>קיבלת הזמנה</h1><div data-l></div><button class="link" type="button" data-later>לא עכשיו</button>';
  invites(box.querySelector('[data-l]'),()=>{box.innerHTML='';again()});box.querySelector('[data-later]').onclick=()=>{later=true;box.innerHTML='';again()}}
/* for the list on the first screen: lines {go, title, level, why, due}. The last 30 days of an owner's or an institution's
   license, for whoever manages it (the mail reminder covers personal licenses only), and what waits for the user */
const ending=()=>MosditAuth.isAdmin()?[]:S.orgs.filter(o=>o.active&&!org(o.parent)&&o.until>=L().todayIL()&&o.until<=L().addDays(L().todayIL(),30)).map(o=>({go:'members',title:'הרישיון של '+o.name,level:'soon',why:'מסתיים בקרוב',due:o.until}));
/* the same for a person's own permission, which ends on a date that only the manager saw */
const soon=()=>mine.filter(x=>x.org&&x.valid_until&&x.valid_until>=L().todayIL()&&x.valid_until<=L().addDays(L().todayIL(),30)).map(x=>({go:'license',title:'ההרשאה שלך אצל '+x.org.name,level:'soon',why:'מסתיימת בקרוב',due:x.valid_until}));
/* for the page of the license: what is open to the signed-in user through an owner or an institution, and until when */
const access=()=>{const l=mine.filter(x=>x.org&&(!x.valid_until||x.valid_until>=L().todayIL()));return l.length?`<div class="sec"><h2>הגישה שלי דרך המוסד</h2><ul class="ulist">${l.map(x=>`<li class="urow"><div class="uinfo"><div><b>${esc(x.org.name)}</b>${x.title?' · '+esc(x.title):''} <span class="pill ${x.role==='manager'?'on':''}">${esc(ROLE[x.role]||x.role)}</span></div><small>${esc(perms(x.role,x.perms))}${x.org.kind==='owner'?' · גם בכל המוסדות של הבעלות':''} · ${x.valid_until?'עד '+esc(day(x.valid_until)):'בלי תאריך סיום'}</small></div></li>`).join('')}</ul><p class="note">לשינוי או להארכה פונים למי שמנהל את המוסד או את הבעלות.</p></div>`:''};
const pending=()=>[...ending(),...soon(),...MosditOrgLeave.pending(orgName),...(S.invites.length?[{go:'members',title:'הזמנה למוסד',level:'wait',why:S.invites.length===1?'להצטרף אל '+S.invites[0].org_name:S.invites.length+' הזמנות'}]:S.need_2fa?[{go:'account',title:'אימות דו-שלבי',level:'wait',why:'בלעדיו נתוני המוסד לא נפתחים'}]:[])];

/* one row of the audit log (admin.js): roles, permissions and dates. Names are never in the log itself. */
const F={role:'תפקיד',perms:'הרשאות',valid_until:'עד',modules:'תחומים',license_until:'רישיון עד',max_members:'משתמשים',max_institutions:'מוסדות',active:'פעיל',kind:'סוג',accepted_at:'אושרה',cancelled_at:'בוטלה',until:'נסגר ב',rows:'שורות'};
const say=(k,v)=>v===null||v===undefined||v===''?'ריק':k==='role'?ROLE[v]||v:k==='kind'?KIND[v]||v:k==='perms'?Object.keys(v).map(x=>name(x)+' '+(PERM[v[x]]||v[x])).join(', ')||'ריק':k==='modules'?v.map(name).join(', ')||'ריק':v===true?'כן':v===false?'לא':/_at$/.test(k)?new Date(v).toLocaleDateString('he-IL'):/until$/.test(k)?day(v):String(v);
function logText(action,d){const ch=/_change$/.test(action);
  return [orgName(d.org),d.module?name(d.module):'',...Object.keys(F).filter(k=>k in d&&(ch||d[k]!==null)).map(k=>F[k]+': '+(ch?say(k,d[k][0])+' ← '+say(k,d[k][1]):say(k,d[k])))].filter(Boolean).join(' · ')}

window.MosditMembers=Object.freeze({load,has,inside,member:()=>on&&S.member,need2fa:()=>on&&S.need_2fa,reset,signedOut,nameless,invited,gate,pending,access,page,logText});
})();
