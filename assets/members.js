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
let S=NONE,mine=[],on=false,run=0,later=false;const at={view:''};   // on: orgs.sql is installed. at.view: the organization open on the screen
async function load(){const me=++run;let r=null,w=[];try{r=await Backend.orgState();if(r&&r.member)w=await Backend.myMemberships().catch(()=>[])}catch(e){}
  if(me===run){on=!!r;mine=w;S=Object.assign({},NONE,r||{});if(S.orgs.length)await loadClosing();else{crun++;closing=[]}}return has()}
const has=()=>on&&(MosditAuth.isAdmin()||S.orgs.length>0||S.need_2fa||S.invites.length>0);
const inside=()=>on&&(S.orgs.length>0||S.need_2fa);   // may enter the site without a personal license
const reset=()=>{run++;crun++;closing=[];S=NONE;mine=[];on=false;at.view=''};
const signedOut=()=>{reset();later=false};
/* the owners and institutions that are closing (supabase/org-leave.sql); the section on the screen is orgleave.js */
let closing=[],crun=0;
async function loadClosing(){const me=++crun;let r=[];try{r=await Backend.leaveState()||[]}catch(e){}if(me===crun)closing=r}
const leaving=id=>closing.find(x=>x.org===id);
const org=id=>S.orgs.find(o=>o.id===id),orgName=id=>(org(id)||{}).name||'';

/* an owner without its number, or an institution without its code: the manager fills it in (setup.js), once identify-org.sql is installed */
const missing=o=>o.active&&!(o.kind==='owner'?o.reg_no:o.code);
let asked=null;const numbers=()=>asked=asked||Backend.identifyOrg().then(()=>true,()=>{asked=null;return false});
const nameless=async()=>{const o=MosditAuth.isAdmin()?null:S.orgs.find(x=>!org(x.parent)&&missing(x));return o&&await numbers()?o:null};

/* ---------- small pieces ---------- */
const perms=(role,p)=>role==='manager'?'כל התחומים':Object.keys(p||{}).map(k=>name(k)+': '+(PERM[p[k]]||p[k])).join(' · ')||'בלי הרשאות';
const need2fa='<div class="empty">מנהל וגורם חיצוני נכנסים רק עם אימות דו-שלבי.<br><a href="#account">הפעלת אימות דו-שלבי</a></div>';
/* runs one action of a button or a form: locks the buttons, and on success reads everything again */
async function act(box,fn,done){const bs=[...box.querySelectorAll('button')].filter(b=>!b.disabled);bs.forEach(b=>b.disabled=true);
  try{const r=await fn();const t=typeof done==='function'?done(r):done;await load();if(t)toast(t);return true}
  catch(e){bs.forEach(b=>b.disabled=false);const z=box.querySelector('[role=alert]');if(z)z.textContent=heb(e);else toast(heb(e));return false}}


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
/* for the list on the first screen: a line for each open closing */
const closings=()=>closing.filter(x=>x.close&&x.close.of===x.org&&x.close.status!=='closed').map(x=>{const c=x.close,wait=c.status==='waiting'&&!c.due;
  return {go:'members',title:'סגירת '+orgName(x.org),level:wait?'soon':'wait',why:c.status==='asked'?(x.top&&!c.mine?'הבקשה מחכה לאישור שלך':'הבקשה מחכה לאישור של אדם נוסף'):c.due?'תקופת ההמתנה הסתיימה':'בתהליך סגירה',due:wait?c.closes_on:''}});
/* for the page of the license: what is open to the signed-in user through an owner or an institution, and until when */
const access=()=>{const l=mine.filter(x=>x.org&&(!x.valid_until||x.valid_until>=L().todayIL()));return l.length?`<div class="sec"><h2>הגישה שלי דרך המוסד</h2><ul class="ulist">${l.map(x=>`<li class="urow"><div class="uinfo"><div><b>${esc(x.org.name)}</b>${x.title?' · '+esc(x.title):''} <span class="pill ${x.role==='manager'?'on':''}">${esc(ROLE[x.role]||x.role)}</span></div><small>${esc(perms(x.role,x.perms))}${x.org.kind==='owner'?' · גם בכל המוסדות של הבעלות':''} · ${x.valid_until?'עד '+esc(day(x.valid_until)):'בלי תאריך סיום'}</small></div></li>`).join('')}</ul><p class="note">לשינוי או להארכה פונים למי שמנהל את המוסד או את הבעלות.</p></div>`:''};
const pending=()=>[...ending(),...soon(),...closings(),...(S.invites.length?[{go:'members',title:'הזמנה למוסד',level:'wait',why:S.invites.length===1?'להצטרף אל '+S.invites[0].org_name:S.invites.length+' הזמנות'}]:S.need_2fa?[{go:'account',title:'אימות דו-שלבי',level:'wait',why:'בלעדיו נתוני המוסד לא נפתחים'}]:[])];

window.MosditMembers=Object.freeze({load,has,inside,member:()=>on&&S.member,need2fa:()=>on&&S.need_2fa,reset,signedOut,nameless,invited,gate,pending,access,leaving,
  /* for org-people.js, which loads later and holds the screen */
  base:{esc,ROLE,KIND,PERM,FIRST,CALC,once,LIVE,name,L,toast,day,heb,state:()=>S,on:()=>on,at,load,org,orgName,missing,numbers,perms,need2fa,act,invites}});
})();
