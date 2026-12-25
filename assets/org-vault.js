/* org-vault.js: working data that an institution keeps on the server, encrypted, and shares between its people (M-077).
   Two screens are here: payees (suppliers and payees) and team (staff). The others are in org-money.js (budgets,
   transfers), in org-school.js (timetable, pupils, a teacher's own hours) and in org-work.js (absences, estimates, banks,
   parents' payments), and use frame() and boss() of this file. Encryption, permissions and the log are on the server:
   supabase/functions/org-vault and supabase/org-vault.sql. Until both are on, vault_state says off and nothing appears.
   The list holds only the last digits of identity and account numbers. The rest comes by a click, is logged, and is
   hidden again after a minute. Nothing from here is written to the browser's storage. */
(function(){
"use strict";
const SHOW=60000,BATCH=100;
const KIND={supplier:'ספק',grant:'מלגה',other:'אחר'};
/* [field, label, longest, attributes, hidden]. The same fields as in supabase/functions/org-vault/core.mjs, which drops any other */
const LTR='dir="ltr" inputmode="numeric"',opt=()=>MosditStaff.EDU.map(x=>[x[0],x[1]]);
const DEF={
  payees:{one:'כרטיס',many:'כרטיסים',id:'id',f:[['name','שם המוטב',100],['kind','סוג',10,()=>Object.entries(KIND)],['phone','טלפון מוכר של המוטב',20,'dir="ltr" inputmode="tel"'],['address','כתובת',150],
    ['id','מספר זהות, ח״פ או ע״ר',12,LTR+' data-check="any"',1],['bank','קוד בנק',3,LTR,1],['branch','סניף',4,LTR,1],['account','מספר חשבון',14,LTR,1],['iban','IBAN',30,'dir="ltr"',1]]},
  team:{one:'עובד',many:'עובדים',id:'idn',f:[['name','שם מלא',80],['phone','טלפון',20,'dir="ltr" inputmode="tel"'],['mail','מייל',120,'dir="ltr" inputmode="email"'],['street','רחוב ומספר',120],['city','יישוב',60],['zip','מיקוד',10,LTR],
    ['rank','דירוג',60],['grade','דרגה',20],['sen','ותק בשנים',5,'inputmode="decimal"'],['edu','השכלה',10,opt],['job','סוג המשרה',20,()=>MosditContrib.JOBS.map(j=>[j.id,j.name])],['start','תחילת העבודה',10,'type="date"'],['end','סיום העבודה',10,'type="date"'],['pfund','קופת הפנסיה',100],['efund','קרן ההשתלמות',100],
    ['idn','מספר זהות',9,LTR+' data-check="id"',1],['scope','היקף משרה, %',6,'inputmode="decimal"',1],['gross','שכר ברוטו לחודש (₪)',12,'inputmode="decimal"',1],['base','שכר קובע לפנסיה (₪)',12,'inputmode="decimal"',1]]}};
const ACT={list:'פתיחת הרשימה',view:'הצגת פרטים מלאים',edit:'פתיחה לעריכה',pay:'העתקה למסך התשלומים',export:'הורדת כל הנתונים',link:'קישור מורה לשם במערכת',unlink:'ביטול קישור של מורה',add:'הוספה',change:'שינוי',delete:'מחיקה',erase:'מחיקת כל נתוני המוסד',erase_ask:'בקשה למחוק את כל נתוני המוסד',erase_cancel:'ביטול הבקשה למחיקה',bin:'פתיחת סל המחזור',restore:'שחזור מסל המחזור',whole:'מחיקת כל התחום, לסל המחזור',whole_ask:'בקשה למחוק את כל התחום',whole_cancel:'ביטול הבקשה למחוק את כל התחום',purge:'מחיקה סופית מסל המחזור'};
const ERR=[[/changed meanwhile/,'מישהו אחר שינה את זה בינתיים, והשינוי שלך לא נשמר. בדקו את המצב העדכני ונסו שוב.'],[/daily limit/,'הגעת למספר הפתיחות המרבי ליום. נסו שוב מחר, או פנו למנהל המוסד.'],[/vault closed/,'השמירה בשרת כבויה כרגע.'],[/too long/,'אחד השדות ארוך מדי.'],
  [/name missing/,'חסר שם.'],[/row limit/,'הגעת למספר הכרטיסים המרבי.'],[/already linked/,'השם הזה כבר מקושר למשתמש אחר. קודם מבטלים את הקישור הקודם.'],[/no such member/,'המשתמש כבר לא מורשה ל„המערכת שלי”. רעננו את הדף.'],[/name does not match/,'השם שהוקלד אינו שם המוסד.'],[/export blocked/,'הורדת קבצים חסומה למשתמש הזה.'],[/wrong master key/,'השמירה נעצרה: מפתח ההצפנה בשרת אינו המפתח הקודם. פונים למנהל המערכת.'],[/no answer/,'השרת לא השיב, וייתכן שהשמירה כן נקלטה. פתחו את המסך בלשונית נוספת ובדקו לפני ששומרים שוב.'],[/key changed|failed/,'הפעולה לא הושלמה. רעננו את הדף ונסו שוב.'],[/another person/,'מי שביקש את המחיקה לא יכול לאשר אותה. צריך אדם נוסף.'],[/already asked/,'כבר יש בקשה למחיקה. רעננו את הדף.'],[/nothing to confirm/,'הבקשה למחיקה כבר לא בתוקף. רעננו את הדף.'],[/two people needed/,'משתמש אחד לא יכול למחוק ביום אחד חלק גדול מהרשומות, ולכן דבר לא נמחק. אפשר להמשיך מחר. למחיקה של הכול, מנהל המוסד מבקש בתחתית המסך ומנהל נוסף מאשר.'],
  [/already there/,'לא שוחזר: כבר יש כאן רשומה חדשה במקום מה שנמחק. כדי לשחזר, מוחקים קודם את החדשה.'],[/bin full/,'סל המחזור מלא, ולכן אי אפשר לשמור עוד. פונים למנהל המערכת.'],[/unsaved/,'יש במסך שינויים שעוד לא נשמרו. קודם שומרים או מבטלים אותם.'],[/not allowed/,'אין לך הרשאה לפעולה הזו.']];
const heb=e=>{const m=e&&e.message||'',x=ERR.find(([r])=>r.test(m));return x?x[1]:MosditAuth.heb(e)};

/* ---------- what the database says about the signed-in user ---------- */
const OFF={on:false,need_2fa:false,waiting:[],orgs:[]};
let S=OFF,run=0,view={};
async function load(){const me=++run;let r=null;try{r=await Backend.vaultState()}catch(e){}if(me===run)S=Object.assign({},OFF,r||{});return S.on}
const orgsOf=mod=>S.orgs.filter(o=>o.module===mod&&(mod!=='myschedule'||!o.manages));
const MODS=['payees','team','budgets','transfers','schedule','pupils','myschedule','absences','forecasts','banks','fees'];
/* waiting: what two-factor would open. A manager sees every teacher's hours in the timetable, so „my hours” is not for managers */
const has=id=>MODS.includes(id)&&S.on&&(S.need_2fa&&S.waiting.includes(id)||orgsOf(id).length>0);
const can=(id,org)=>orgsOf(id).some(o=>o.id===org);
/* what the other files of the shared screens hold in memory */
const forget=()=>['MosditOrgMoney','MosditOrgSchool','MosditOrgWork','MosditOrgMove'].forEach(k=>window[k].reset());
const reset=()=>{run++;S=OFF;view={};forget()};

const names=d=>d.f.filter(x=>!x[4]).map(x=>x[0]),secret=d=>d.f.filter(x=>x[4]).map(x=>x[0]);
const today=()=>{const x=new Date();return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
const only=(o,keys)=>Object.fromEntries(keys.filter(k=>String(o[k]??'').trim()).map(k=>[k,String(o[k]).trim()]));
const tail=v=>{v=String(v??'').replace(/[\s\-–\/]/g,'');return v.length>5?v.slice(-4):''};

/* the head of a screen, and the choice of an institution. Returns the institution and the place for the rest, or null when
   the user has to sign in with two-factor first. Another institution draws the screen again */
function frame(mod,m,t,H,text){const {esc,topicHead}=H,mine=orgsOf(mod);
  if(!mine.length){m.innerHTML=topicHead(t)+'<div class="empty">המידע כאן נפתח רק עם אימות דו-שלבי.<br><a href="#account">הפעלת אימות דו-שלבי</a></div>';return null}
  const O=mine.find(o=>o.id===view[mod])||mine[0];
  m.innerHTML=topicHead(t)+`<p class="note">${text}</p>
   ${mine.length>1?`<label class="f vgap">מוסד<select id="vo">${mine.map(o=>`<option value="${esc(o.id)}" ${o===O?'selected':''}>${esc(o.name)}</option>`).join('')}</select></label>`:`<p><b>${esc(O.name)}</b></p>`}<div id="vb"><p class="note">טוען…</p></div>`;
  const o=m.querySelector('#vo');if(o)o.onchange=()=>{view[mod]=o.value;window.MosditCalcs[mod](m,t,H);m.querySelector('#vo').focus()};
  return {O,box:m.querySelector('#vb')}}

/* Erasing by two people. [form, field, line, cancel button, title, what it does, once erased] by what is erased: one kind, or everything */
const TWO=[
  {all:false,f:'vek',n:'vekn',w:'vekw',c:'vekc',h:'מחיקת כל מה שבמסך הזה',t:()=>'כל מה ששמור במסך הזה בשרת עובר לסל המחזור, ואפשר לשחזר אותו משם.',go:'אישור והעברת הכול לסל',ask:'למחוק את כל מה שבמסך הזה',then:'אישור שלך מעביר הכול לסל המחזור.',done:c=>`${c} רשומות הועברו לסל המחזור`},
  {all:true,f:'ve',n:'vne',w:'vew',c:'vec',h:'מחיקת כל נתוני המוסד מהשרת',t:n=>`מוחק את כל מה ש${n} שמר כאן: ספקים, מוטבים, עובדים, תקציבים, תרחישים, העברות, בנקים והתחייבויות, מערכת שעות, היעדרויות, תלמידים ותשלומי הורים, גם את מה שבסל המחזור, ואת המפתח שפותח אותם. אי אפשר לשחזר. היומן נשאר.`,go:'אישור ומחיקת הכול',ask:'למחוק הכול',then:'אישור שלך מוחק מיד, ואי אפשר לשחזר.',done:c=>`נמחקו ${c} כרטיסים`}];
const NEED='המחיקה דורשת שני אנשים: אחד מבקש, ומנהל נוסף מאשר תוך 14 ימים.';

/* The part that every shared screen has. For whoever may write: the recycle bin. For a manager of the institution also: who saw and
   changed, everything in one file, and erasing */
const boss={
  html:(O,n,holds,esc)=>(O.can_write?`<div class="sec panel" id="vbin"><h2>סל המחזור</h2><p class="note">מה שנמחק מהמסך הזה נשמר כאן מוצפן, 30 יום לפחות, ואפשר לשחזר אותו. עריכה לא נשמרת כאן, רק מחיקה.${O.module==='payees'&&!O.manages?' שחזור של ספק או מוטב: רק מנהל המוסד.':''}</p><p role="alert" class="note"></p><div class="row"><button class="btn g" type="button" id="vbinb">הצגת מה שנמחק</button></div><div id="vbinl"></div></div>`:'')
    +(O.manages?`<div class="sec panel" id="vgm"><h2>למנהל המוסד</h2><div class="row"><button class="btn g" type="button" id="vgh">מי ראה ושינה</button><button class="btn g" type="button" id="vx" ${n?'':'disabled'}>הורדת כל הנתונים</button></div><p class="note">הקובץ שיורד לא מוצפן ${holds}, ולכן מוחקים אותו מהמחשב אחרי השימוש.</p><div id="vhl"></div>
       ${TWO.map(x=>`<form class="sec" id="${x.f}" novalidate><h3>${x.h}</h3><p class="note">${x.t(esc(O.name))}</p><p id="${x.w}">${NEED}</p><label class="f">לאישור, מקלידים את שם המוסד<input id="${x.n}" autocomplete="off"></label><p role="alert" class="note"></p><div class="row"><button class="btn g" type="submit" disabled>בקשה למחיקה</button><button class="btn g" type="button" id="${x.c}" hidden>ביטול הבקשה</button></div></form>`).join('')}</div>`:''),
  /* everything, for the file. A damaged card cannot be in it, and the user is told */
  async all(call,toast){const r=await call('open',{why:'export'});if(r.broken)toast(`${r.broken} כרטיסים פגומים לא נכללו בקובץ`);return r.rows},
  /* title(data): what to call a deleted card. dirty(): there are changes on the screen that drawing it again would lose */
  wire(box,O,mod,{act,name,toast,esc,done,file,title=d=>d.name,dirty=()=>false}){const $=s=>box.querySelector(s),calm=()=>{if(dirty())throw new Error('unsaved')};
    const when=x=>new Date(x).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'});
    if(O.can_write){const call=(action,o)=>Backend.vaultCall({action,module:mod,org:O.id,...o}),may=mod!=='payees'||O.manages;
      $('#vbinb').onclick=()=>act($('#vbin'),async()=>{const L=(await call('bin')).rows,at=$('#vbinl');if(!at)return;
        at.innerHTML=L.length?`<ul class="hist sec">${L.map((g,i)=>{const c=g.cards.map(title),more=g.n-c.length,what=(c.join(', ')||'רשומה פגומה')+(more>0&&c.length?` ועוד ${more}`:'');
          return `<li><div class="t"><b>${esc(what)}</b><small>${g.whole?'כל המסך נמחק, ':''}נמחק ב-${esc(when(g.at))} · ${esc(g.by||'משתמש שעזב')} · נשמר לפחות עד ${esc(new Date(g.until).toLocaleDateString('he-IL'))}</small></div>${may?`<button class="btn g" type="button" data-i="${i}" aria-label="שחזור: ${esc(what)}">שחזור</button>`:''}</li>`}).join('')}</ul>${L.length===200?'<p class="note">מוצגות 200 המחיקות האחרונות.</p>':''}`:'<p class="note">הסל ריק.</p>';
        at.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>act($('#vbin'),async()=>{calm();const r=await call('restore',{batch:L[+b.dataset.i].batch});
          toast([r.n===1?'שוחזרה רשומה אחת':`שוחזרו ${r.n} רשומות`,r.left?`${r.left} נשארו בסל, כי כבר יש במקומן רשומות חדשות`:'',r.waits?`ב-${r.waits} החשבון שונה מהכרטיס שקיים היום, וצריך לאמת אותו בטלפון`:''].filter(Boolean).join('. '));await done()}))})}
    if(!O.manages)return;
    const history=before=>act($('#vgm'),async()=>{const L=await Backend.vaultHistory(O.id,mod,before),at=$('#vhl');if(!at)return;
      at.innerHTML=L.length?`<div class="scroll"><table><thead><tr><th>מתי</th><th>מי</th><th>מה</th><th>כרטיסים</th></tr></thead><tbody>${L.map(x=>`<tr><td>${esc(when(x.at))}</td><td>${esc(x.by||(x.action==='purge'?'אוטומטי':'משתמש שעזב'))}</td><td>${esc(ACT[x.action]||x.action)}</td><td>${x.records.length&&x.records.length<=3?x.records.map(i=>esc(name(i))).join(', '):+x.n}</td></tr>`).join('')}</tbody></table></div>${L.length===500?'<div class="row"><button class="btn g" type="button" id="vho">רישומים קודמים</button></div>':''}`:`<p class="note">${before?'אין רישומים קודמים.':'עוד אין רישומים.'}</p>`;
      const o=$('#vho');if(o)o.onclick=()=>history(L[L.length-1].id)});$('#vgh').onclick=()=>history(null);
    $('#vx').onclick=()=>act($('#vgm'),async()=>{const f=await file();await MosditExport.file({...f,name:f.name+' '+O.name.replace(/[\\/:*?"<>|]/g,'')+'.csv'})});
    /* the form asks, and for another manager it confirms */
    TWO.forEach(x=>{const F=$('#'+x.f),field=$('#'+x.n),kind=x.all?'':mod;let asked=null;
      const look=async()=>{const go=F.querySelector('[type=submit]');if(!F.isConnected)return;try{asked=await Backend.vaultEraseState(O.id,kind)}catch(e){F.querySelector('[role=alert]').textContent=heb(e);return}
        const mine=asked&&asked.mine,day=asked&&new Date(asked.at).toLocaleDateString('he-IL');go.disabled=!!mine;go.textContent=asked&&!mine?x.go:'בקשה למחיקה';$('#'+x.c)&&($('#'+x.c).hidden=!asked);
        F.querySelector('#'+x.w).textContent=!asked?NEED:mine?`ביקשת ${x.ask} ב-${day}. הבקשה מחכה לאישור של מנהל נוסף, ועד אז דבר לא נמחק.`:`יש בקשה ${x.ask}, של ${asked.by||'מנהל אחר'}, מ-${day}. ${x.then}`};look();
      $('#'+x.c).onclick=()=>act(F,async()=>{await Backend.vaultEraseCancel(O.id,kind);toast('הבקשה בוטלה')}).then(look);
      F.onsubmit=ev=>{ev.preventDefault();const n=field.value;act(F,async()=>{if(!asked){await Backend.vaultEraseAsk(O.id,n,kind);field.value='';toast('הבקשה נרשמה. מנהל נוסף צריך לאשר');return}
        calm();const c=await Backend.vaultErase(O.id,n,kind);toast(x.done(c));if(x.all)forget();await done()}).then(look)}})}};

function screen(mod,m,t,H){
  const {esc,toast}=H,d=DEF[mod],pay=mod==='payees',G=window.MosditPayGuard;
  const F=frame(mod,m,t,H,`נשמר מוצפן בשרת ומשותף למי שמנהל המוסד הרשה. מספרי זהות${pay?' ופרטי בנק':' ושכר'} מוצגים רק בלחיצה, וכל הצגה נרשמת ביומן של המוסד. לא רושמים כאן מידע רפואי, פרטי אשראי או סיסמאות.`);if(!F)return;
  const {O,box}=F;let rows=[],edit=null,ver=null,q='',turn=0,warn='';
  const $=s=>box.querySelector(s),call=(action,o)=>Backend.vaultCall({action,module:mod,org:O.id,...o});
  /* the hidden part of a card. A payee also carries the change of account that waits, and the history (payguard.js) */
  const guarded=x=>{const {log,chg}=G.load(x);return {log,chg}};
  const part=v=>({...only(v,secret(d)),...(pay?guarded(v):{})}),full=(r,x)=>({...r.data,...x.hidden,...(pay?guarded(x.hidden):{}),key:r.id});
  /* cards here that may be the same person as one of L, opened so that their accounts can be compared */
  const alike=async L=>{const ids=rows.filter(r=>r.data&&L.some(s=>s.key!==r.id&&(s.id&&r.data.last.id===tail(s.id)||G.nameKey(s)===G.nameKey(r.data)))).map(r=>r.id);
    return ids.length?(await hidden(ids,'edit')).map(x=>full(row(x.id),x)):[]};
  const row=id=>rows.find(r=>r.id===id),name=id=>{const r=row(id);return r&&r.data?r.data.name:'כרטיס שנמחק'};
  /* every action locks its buttons; the message goes beside them */
  const act=async(at,fn)=>{const was=at.querySelector('[role=alert]');if(was)was.textContent='';const bs=[...at.querySelectorAll('button')].filter(b=>!b.disabled);bs.forEach(b=>b.disabled=true);
    try{return await fn()}catch(e){const z=at.querySelector('[role=alert]');if(z)z.textContent=heb(e);else toast(heb(e));if(/changed meanwhile/.test(e.message)){edit=ver=null;warn=heb(e);refresh()}}finally{bs.forEach(b=>b.disabled=false)}};
  async function refresh(){const me=++turn;let r;try{r=await call('list')}catch(e){if(me===turn&&box.isConnected)box.innerHTML=`<div class="empty">${esc(heb(e))}</div>`;return}
    if(me!==turn||!box.isConnected)return;rows=r.rows.sort((a,b)=>(a.data?a.data.name:'').localeCompare(b.data?b.data.name:'','he'));draw()}
  const field=([k,l,max,x],v)=>typeof x==='function'?`<label class="f">${l}<select data-v="${k}">${(pay?[]:[['','—']]).concat(x()).map(([a,b])=>`<option value="${esc(a)}" ${a===v?'selected':''}>${esc(b)}</option>`).join('')}</select></label>`
    :`<label class="f">${l}<input data-v="${k}" maxlength="${max}" value="${esc(v||'')}" autocomplete="off" ${x||''}></label>`;
  const last=(r,k)=>{const v=r.data.last&&r.data.last[k];return v===undefined?'<span class="note">חסר</span>':`<bdi>••••${esc(v)}</bdi>`};
  /* cards on the other screen of this browser that are not here yet */
  const other=()=>{const L=pay?MosditPayments.cards():MosditPeople.list();if(!L)return null;
    return L.filter(x=>x.name&&!rows.some(r=>r.data&&r.data.name===x.name.trim()&&(r.data.last[d.id]??'')===tail(x[d.id])&&(!pay||(r.data.last.account??'')===tail(x.account))))};

  function draw(){const w=O.can_write,from=w?other():[],e=edit;
    box.innerHTML=(warn?`<p class="unote" role="alert">${esc(warn)}</p>`:'')+(w&&ver?`<div id="vv">${MosditPayments.verifyBox(ver.s,esc)}</div>`:w?`<form class="panel" id="vf" novalidate><h2>${e&&e.id?'עריכת '+d.one:d.one+' חדש'}</h2><div class="fl">${d.f.map(x=>field(x,e?e.v[x[0]]:'')).join('')}</div>${pay?'<p class="note">כשהחשבון של מוטב משתנה, עורכים את הכרטיס שלו ולא מוסיפים חדש. השינוי מסומן עד שמאמתים אותו בטלפון, והתשלומים לא נכנסים לקובץ.'+(O.manages?'':' מחיקת כרטיס: רק מנהל המוסד.')+'</p>':''}<p role="alert" class="note"></p><div class="row"><button class="btn" type="submit">${e&&e.id?'שמירת השינוי':'שמירה'}</button>${e&&e.id?'<button class="btn g" type="button" id="vc">ביטול</button>':''}</div></form>
      ${from===null?'<p class="note">כדי להעביר לכאן עובדים מהדפדפן, פותחים קודם את המסך <a href="#people">פרטי עובדים</a> עם הסיסמה.</p>':from.length?`<div class="sec panel" id="vi"><h2>העברה מהדפדפן הזה</h2><p>במסך <a href="#${pay?'payments':'people'}">${pay?'תשלומים':'פרטי עובדים'}</a> יש ${from.length} ${d.many} שעוד לא כאן. ההעברה שומרת אותם בשרת של מוסדית עבור ${esc(O.name)}, ומי שהורשה במוסד יראה אותם.</p><p role="alert" class="note"></p><div class="row"><button class="btn g" type="button">העברת ${from.length} ${d.many} לשרת</button></div></div>`:''}`:'')
     +`<div class="sec"><h2>הרשימה <small class="note">${rows.length} ${d.many}</small></h2>${rows.length?`<label class="f vgap">חיפוש לפי שם או ארבע ספרות אחרונות<input id="vq" type="search" value="${esc(q)}" autocomplete="off"></label><ul class="hist" id="vl"></ul>`:'<div class="empty">עוד אין כאן כרטיסים.</div>'}</div>`
     +(pay&&rows.length?`<div class="sec panel" id="vp"><h2>תשלומים</h2><p>העתקת הכרטיסים שברשימה, עם פרטי הבנק, למסך <a href="#payments">תשלומים</a> בדפדפן הזה, להכנת קובץ מס״ב.</p><p role="alert" class="note"></p><div class="row"><button class="btn g" type="button">העתקה למסך התשלומים</button></div></div>`:'')
     +boss.html(O,rows.length,`ויש בו מספרי זהות${pay?' ופרטי בנק':' ושכר'}`,esc);
    if(rows.length){$('#vq').oninput=x=>{q=x.target.value;list()};list()}wire(from);warn=''}

  const shown=()=>{const s=q.trim();return rows.filter(r=>!s||r.data&&(r.data.name.includes(s)||Object.values(r.data.last||{}).some(x=>x&&x===s)))};
  function list(){const el=$('#vl'),L=shown();
    el.innerHTML=L.map(r=>{const n=r.data?esc(r.data.name):'',b=(a,l,x='')=>`<button class="btn g" type="button" data-a="${a}" data-id="${esc(r.id)}" aria-label="${l}: ${n}" ${x}>${l}</button>`;
      const del=O.can_write&&(!pay||O.manages)?b('del','מחיקה',`data-ask="${n||'הכרטיס הפגום'}"`):'';
      if(!r.data)return `<li><div class="t">כרטיס פגום, אי אפשר לפתוח אותו</div>${del}</li>`;
      return `<li><div class="t"><b>${n}</b><small>${[pay?esc(KIND[r.data.kind]||KIND.other):esc(r.data.rank||''),'מזהה '+last(r,d.id),pay?'חשבון '+last(r,'account'):'',r.data.last.chg?'<b>החשבון השתנה ועוד לא אומת</b>':'','עודכן '+new Date(r.at).toLocaleDateString('he-IL')+(r.by?', '+esc(r.by):'')].filter(Boolean).join(' · ')}</small><div data-open-at="${esc(r.id)}" role="status"></div></div>${b('view','הצגה')}${O.can_write&&r.data.last.chg?b('ver','אימות'):''}${O.can_write?b('edit','עריכה'):''}${del}</li>`}).join('')||'<li>לא נמצא.</li>';
    el.onclick=e=>{const b=e.target.closest('[data-a]');if(b)({view:reveal,edit:change,ver:verify,del:drop})[b.dataset.a](b.dataset.id,b.closest('li'))}}

  const hidden=async(ids,why)=>(await call('open',{ids,why})).rows;
  async function reveal(id,li){const at=li.querySelector('[data-open-at]');if(at.innerHTML){at.innerHTML='';return}
    await act(li,async()=>{const [x]=await hidden([id],'view'),r=row(id);if(!at.isConnected)return;if(!x)throw new Error('changed meanwhile');
      const v=full(r,x),lab=(k,f)=>typeof f==='function'?(f().find(o=>o[0]===v[k])||[0,v[k]])[1]:v[k];
      at.innerHTML=`<dl class="vdl">${d.f.filter(f=>f[0]!=='name'&&v[f[0]]).map(([k,l,,f])=>`<dt>${l}</dt><dd><bdi>${esc(lab(k,f))}</bdi>${k===d.id?MosditValidate.badge(pay?'any':'id',v[k]):''}</dd>`).join('')||'<dt>אין פרטים נוספים</dt><dd></dd>'}</dl>${v.chg?`<p class="note">החשבון הקודם: ${esc(G.show(v.chg.from))}</p>`:''}${pay&&v.log.length?`<p class="note">שינויים בחשבון ובטלפון:</p><ul class="vlist">${v.log.map(l=>`<li>${esc(G.line(l))}</li>`).join('')}</ul>`:''}`;
      setTimeout(()=>{if(at.isConnected)at.innerHTML=''},SHOW)})}
  const change=(id,li)=>act(li,async()=>{const [x]=await hidden([id],'edit'),r=row(id);if(!box.isConnected)return;if(!x||x.rev!==r.rev)throw new Error('changed meanwhile');
    edit={id,rev:r.rev,last:r.data.last,v:full(r,x)};ver=null;draw();$('[data-v=name]').focus()});
  const verify=(id,li)=>act(li,async()=>{const [x]=await hidden([id],'edit'),r=row(id);if(!box.isConnected)return;if(!x||x.rev!==r.rev)throw new Error('changed meanwhile');
    const s=full(r,x);if(!s.chg)throw new Error('changed meanwhile');ver={rev:r.rev,s};edit=null;draw();$('#vh').focus()});
  const drop=(id,li)=>act(li,async()=>{await Backend.vaultDelete(O.id,mod,[id],[row(id).rev]);if(edit&&edit.id===id)edit=null;toast('הועבר לסל המחזור');await refresh()});

  function wire(from){
    if($('#vv'))MosditPayments.bindVer($('#vv'),ver.s,()=>{ver=null;draw()},t=>{const {s,rev}=ver;ver=null;
      act($('#vv'),async()=>{try{await call('save',{rows:[{id:s.key,rev,data:only(s,names(d)),hidden:part(s)}]})}catch(e){ver=null;draw();toast(heb(e));throw e}toast(t);await refresh()})});
    const f=$('form#vf');if(f&&!$('#vv')){f.onsubmit=ev=>{ev.preventDefault();const v={};f.querySelectorAll('[data-v]').forEach(i=>v[i.dataset.v]=i.value.trim());const z=f.querySelector('[role=alert]');
        const no=!v.name?'חסר שם.':v[d.id]&&!MosditValidate.check(pay?'any':'id',v[d.id]).ok?'מספר מזהה: ספרת הביקורת לא מתאימה.':pay&&(v.bank||v.branch||v.account||v.iban)?MosditBanks.check(v).errors.join(' '):'';if(no){z.textContent=no;return}
        act(f,async()=>{let held=false;if(pay){v.key=edit?edit.id:'';held=G.track(v,edit&&edit.v,edit&&G.acc(edit.v)?[]:await alike([v]),today())}
          const h=part(v),same=edit&&JSON.stringify(h)===JSON.stringify(part(edit.v));
          const r=await call('save',{rows:[{...(edit?{id:edit.id,rev:edit.rev,last:edit.last}:{}),data:only(v,names(d)),hidden:same?null:h}]});
          edit=null;toast(held||r.rows[0].waits?'נשמר. החשבון שונה מהקודם, וצריך לאמת אותו בטלפון':r.rows[0].same?'נשמר. שימו לב: אותו מספר מזהה מופיע בעוד כרטיס':'נשמר בשרת');await refresh()})};
      if($('#vc'))$('#vc').onclick=()=>{edit=null;draw()}}
    const i=$('#vi button');if(i)i.onclick=()=>act($('#vi'),async()=>{let n=0,wait=0;const L=from.map(x=>({...x,key:''}));if(pay){const near=await alike(L);for(const s of L)G.arrive(s,near,today())}
      try{for(let k=0;k<L.length;k+=BATCH){const some=L.slice(k,k+BATCH);const r=await call('save',{rows:some.map(x=>({data:only(x,names(d)),hidden:part(x)}))});n+=some.length;wait+=r.rows.filter(x=>x.waits).length}}
      catch(e){if(n){toast(`הועברו ${n} מתוך ${from.length}. ${heb(e)}`);return refresh()}throw e}
      toast(`הועברו ${n} ${d.many}${wait?`. ב-${wait} מהם צריך לאמת את החשבון בטלפון`:''}`);await refresh()});
    const p=$('#vp button');if(p)p.onclick=()=>act($('#vp'),async()=>{const L=shown().filter(r=>r.data);if(!L.length)return toast('אין כרטיסים ברשימה');
      const by=new Map((await hidden(L.map(r=>r.id),'pay')).map(x=>[x.id,x.hidden]));const n=MosditPayments.take(L.filter(r=>by.has(r.id)).map(r=>({...only(r.data,names(d)),...by.get(r.id)})));toast(n?`הועתקו ${n} כרטיסים למסך התשלומים`:'כל הכרטיסים כבר במסך התשלומים')});
    boss.wire(box,O,mod,{act,name,toast,esc,done:()=>{edit=null;return refresh()},file:async()=>{const L=await boss.all(call,toast);
      return {what:pay?'ספקים ומוטבים של המוסד':'עובדים של המוסד',name:pay?'ספקים ומוטבים':'עובדים',table:[[...d.f.map(x=>x[1]),...(pay?['החשבון מחכה לאימות','שינויים בחשבון ובטלפון']:[])],...L.map(x=>{const v=full(x,x);return [...d.f.map(([k])=>v[k]||''),...(pay?[v.chg?'כן':'',v.log.map(G.line).join(' | ')]:[])]})]}}})}

  refresh()}

Object.assign(window.MosditCalcs,{payees:(m,t,H)=>screen('payees',m,t,H),team:(m,t,H)=>screen('team',m,t,H)});
/* institutions where the user may write, each with what may be written there: for the move from the browser (org-move.js) */
const writable=()=>{const by=new Map();S.orgs.filter(o=>o.can_write&&o.module!=='myschedule').forEach(o=>{if(!by.has(o.id))by.set(o.id,{id:o.id,name:o.name,code:o.code||'',mods:[]});by.get(o.id).mods.push(o.module)});return [...by.values()]};
window.MosditVault=Object.freeze({load,has,writable,any:()=>MODS.some(has),can,reset,live:()=>S.on?MODS:[],frame,boss,heb});
})();
