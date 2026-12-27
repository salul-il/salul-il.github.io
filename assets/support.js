/* support.js: messages to the system admin (route #support). Users write and read answers; the admin answers.
   The rules are in the database (supabase/support.sql). Until that file is installed, the screen offers an email address. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TOPICS={bug:'תקלה',question:'שאלה',idea:'הצעה לשיפור',license:'חשבון ורישיון',other:'אחר'};
const MAIL='salulpost@gmail.com';
const dt=v=>new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'});
const missing=e=>['PGRST202','PGRST205','42P01'].includes(e&&e.code); // function or table not installed yet
const mail=`<div class="empty">אפשר לפנות למנהל המערכת במייל: <a dir="ltr" href="mailto:${MAIL}">${MAIL}</a></div>`;
const text=s=>esc(s).replace(/\n/g,'<br>');
const state=x=>`<span class="pill ${x.closed?'on':'st-pending'}">${x.closed?'טופלה':x.reply?'נענתה':'פתוחה'}</span>`;
const failed=(m,title,e)=>{m.innerHTML=`<h1>${title}</h1>`+(missing(e)?mail:`<div class="empty">אי אפשר לטעון את הפניות. נסו שוב.</div>`+mail)};

let draft='';   // text prepared for a report of a fault
async function mine(m){
  const title='פנייה למנהל המערכת';
  m.innerHTML=`<h1>${title}</h1><p class="note">טוען…</p>`;
  let list;try{
    /* someone who works only through an institution writes by mail until the database takes their messages */
    if(!MosditLicense.valid(MosditAuth.profile()||{})&&!await Backend.hasAccess()){if(m.isConnected)m.innerHTML=`<h1>${title}</h1>`+mail;return}
    list=await Backend.supportList()}catch(e){if(m.isConnected)failed(m,title,e);return}
  if(!m.isConnected)return;
  m.innerHTML=`<h1>${title}</h1><p class="lead">תקלה, שאלה או הצעה. התשובה תופיע כאן, מתחת לפנייה.</p>
  <form class="panel" id="sf" novalidate><div class="fl"><label class="f">נושא<select id="sft">${Object.entries(TOPICS).map(([k,n])=>`<option value="${k}">${n}</option>`).join('')}</select></label></div>
   <label class="f sec">מה תרצו לכתוב<textarea id="sfb" rows="5" maxlength="2000" required aria-describedby="sfn"></textarea></label>
   <p class="note" id="sfn">בלי סיסמאות, מספרי זהות או פרטים של עובדים ותלמידים. מנהל המערכת רואה את הפנייה יחד עם השם, הארגון והמייל שלך.</p>
   <div class="row"><button class="btn" type="submit">שליחה</button></div><p class="msg" id="sfe" role="alert"></p></form>
  <div class="sec"><h2>הפניות שלי</h2>${list.length?`<ul class="ulist">${list.map(x=>`<li class="urow"><div class="uinfo"><div><b>${esc(TOPICS[x.topic]||x.topic)}</b></div><div>${text(x.body)}</div>${x.reply?`<div class="unote"><b>תשובת מנהל המערכת:</b><br>${text(x.reply)}</div>`:''}<small>נשלחה ${esc(dt(x.created_at))}</small></div>${state(x)}</li>`).join('')}</ul>`:'<div class="empty">עוד לא נשלחו פניות.</div>'}</div>`;
  const $=s=>m.querySelector(s);
  if(draft){$('#sft').value='bug';$('#sfb').value=draft;draft='';$('#sfb').focus()}
  MosditDrafts.track($('#sf'),'support',{again:()=>mine(m),put:o=>MosditApp.fill($('#sf'),o)});
  let lost='';const last=Math.max(0,...list.map(x=>x.id));
  $('#sf').onsubmit=async e=>{e.preventDefault();const b=$('#sf [type=submit]'),v=$('#sfb').value.trim();
    if(v.length<5){$('#sfe').textContent='כתבו את תוכן הפנייה.';$('#sfb').focus();return}
    b.disabled=true;$('#sfe').textContent='';
    const t=$('#sft').value,sig=t+' '+v;
    try{if(lost===sig&&(await Backend.supportList()).some(x=>x.id>last&&x.topic===t&&x.body===v))await Backend.savedBefore('support');else await Backend.supportSend(t,v);MosditDrafts.saved('support');MosditAuth.toast('הפנייה נשלחה');await mine(m)}
    catch(er){b.disabled=false;if(MosditAuth.offline(er))lost=sig;$('#sfe').textContent=/limit reached/.test(er.message)?'הגעת למספר הפניות המרבי ליום. נסו שוב מחר.':MosditAuth.heb(er)}};
}

/* The messages as a tab of the first screen: subject, date and state, without the text and without names, because that screen is seen
   by whoever is near it. Asked once, and again after the screen of the messages was opened */
let seen=null,turn=0;
async function brief(box,count){const g=turn,admin=MosditAuth.isAdmin(),go='<a href="#support">'+(admin?'לכל הפניות':'לכל הפניות ולפנייה חדשה')+'</a>';
  try{if(!seen){const may=admin||MosditLicense.valid(MosditAuth.profile()||{})||await Backend.hasAccess();if(g!==turn)return; // signed out while it was asked: nothing is kept for the next user
      seen=admin?Backend.adminSupportList():may?Backend.supportList():Promise.resolve(null)}
    const l=await seen;if(g!==turn||!box.isConnected)return;
    if(!l){box.innerHTML=mail;return}
    const open=l.filter(x=>!x.closed);count(open.length);
    const L=admin?open:l;box.innerHTML=(L.length?`<ul class="tlist">${L.slice(0,6).map(x=>`<li><span class="t">${esc(TOPICS[x.topic]||x.topic)} <span class="note">${esc(dt(x.created_at))}</span></span>${state(x)}</li>`).join('')}</ul>`:`<p class="note">${admin?'אין פניות פתוחות.':'עוד לא שלחת פניות.'}</p>`)+go}
  catch(e){if(g!==turn)return;seen=null;if(box.isConnected)box.innerHTML=missing(e)?mail:'<p class="note">הפניות לא נטענו.</p>'+go}}

async function all(m){
  const title='פניות מהמשתמשים';
  m.innerHTML=`<h1>${title}</h1><p class="note">טוען…</p>`;
  let list;try{list=await Backend.adminSupportList()}catch(e){if(m.isConnected)failed(m,title,e);return}
  if(!m.isConnected)return;
  const open=list.filter(x=>!x.closed).length,who=x=>`: ${x.full_name||x.email||'ללא שם'}, ${TOPICS[x.topic]||x.topic}, ${dt(x.created_at)}`; // the same words in every line, for a screen reader
  m.innerHTML=`<h1>${title}</h1><p class="lead">${open?`${open} פניות פתוחות.`:'אין פניות פתוחות.'} המשתמש רואה את התשובה במסך הפניות שלו. לא נשלח אליו מייל.</p>
  <ul class="ulist">${list.map(x=>`<li class="urow" data-typed><div class="uinfo"><div><b>${esc(x.full_name||'ללא שם')}</b>${x.org_name?' · '+esc(x.org_name):''}</div><span class="uemail" dir="ltr">${esc(x.email||'')}</span>
    <div><b>${esc(TOPICS[x.topic]||x.topic)}:</b> ${text(x.body)}</div><small>נשלחה ${esc(dt(x.created_at))}${x.answered_at?' · עודכנה '+esc(dt(x.answered_at)):''}</small>
    <label class="f">תשובה<textarea rows="2" maxlength="2000" data-r="${Number(x.id)}">${esc(x.reply)}</textarea></label></div>${state(x)}
    <div class="uact"><button class="btn" type="button" data-a="${Number(x.id)}" data-done="1" aria-label="${esc((x.closed?'שמירת התשובה':'שמירה וסגירה')+who(x))}">${x.closed?'שמירת התשובה':'שמירה וסגירה'}</button><button class="btn g" type="button" data-a="${Number(x.id)}" aria-label="${esc((x.closed?'פתיחה מחדש':'שמירה, נשארת פתוחה')+who(x))}">${x.closed?'פתיחה מחדש':'שמירה, נשארת פתוחה'}</button></div></li>`).join('')||'<li class="empty">עוד אין פניות.</li>'}</ul>`;
  m.querySelectorAll('[data-a]').forEach(b=>b.onclick=async()=>{b.disabled=true;
    try{await Backend.adminSupportAnswer(+b.dataset.a,m.querySelector(`[data-r="${b.dataset.a}"]`).value,!!b.dataset.done);MosditAuth.toast('נשמר');await all(m)}
    catch(e){b.disabled=false;MosditAuth.toast(MosditAuth.heb(e))}});
}
window.MosditSupport=Object.freeze({mail:MAIL,
  /* opens the screen with a fault already described; the user completes and sends it */
  report(text){draft=String(text).slice(0,500);if(location.hash==='#support')window.MosditApp.route();else location.hash='support'},
  topicName:k=>TOPICS[k]||k||'',
  brief,reset(){seen=null;turn++;draft=''},
  page:m=>(seen=null,MosditAuth.isAdmin())?all(m):mine(m),
  /* number of open messages for the admin screen, or null when it is not known */
  async open(){try{return (await Backend.adminSupportList()).filter(x=>!x.closed).length}catch(e){return null}}
});
})();
