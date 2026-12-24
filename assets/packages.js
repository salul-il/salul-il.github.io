/* packages.js: license packages (admin only). A package holds a duration, modules and a number of institutions.
   Choosing one only fills the license form in license.js; the admin can still change every field before saving.
   No prices here. Until supabase/license-packages.sql is installed nothing of this is shown. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const say=t=>MosditAuth.toast(t),name=id=>id==='custom'?'נושאים אישיים':MosditApp.topicName(id)||id;
const MAX_MONTHS=119,MAX_INST=200;
const long=n=>n===12?'שנה':n===24?'שנתיים':n%12===0?`${n/12} שנים`:n===1?'חודש':n===2?'חודשיים':`${n} חודשים`;
const inst=n=>n===1?'מוסד אחד':n===0?'בלי מוסדות':`עד ${n} מוסדות`;
const heb=e=>/name taken/.test(e.message)?'כבר יש חבילה בשם הזה.':/too many/.test(e.message)?'אפשר להגדיר עד 50 חבילות.':/no such package/.test(e.message)?'החבילה כבר נמחקה. חזרו לרשימה.':MosditAuth.heb(e);
/* yyyy-mm-dd plus whole months. 31/01 plus one month is the last day of February. */
function addMonths(d,n){const [y,m,day]=d.split('-').map(Number),last=new Date(Date.UTC(y,m+n,0));
  last.setUTCDate(Math.min(day,last.getUTCDate()));return last.toISOString().slice(0,10)}

/* ---------- the button on the admin page ---------- */
async function button(b,back){try{await Backend.packageList()}catch(e){return}
  if(b.isConnected){b.hidden=false;b.onclick=()=>page(document.querySelector('#main'),back)}}

/* ---------- the packages screen ---------- */
async function page(m,back,edit){
  let list;try{list=await Backend.packageList()}catch(e){say(heb(e));return}
  m.innerHTML=`<h1>חבילות רישיון</h1>
   <p class="lead">חבילה קובעת תוקף, מודולים ומספר מוסדות. בחירת חבילה ברישיון של משתמש ממלאת את הטופס, ואפשר עדיין לשנות כל שדה ביד.</p>
   <div class="seg" role="group" aria-label="פעולות"><button id="pk-back" class="btn g">חזרה לניהול משתמשים</button> <button id="pk-new" class="btn g">חבילה חדשה</button></div>
   <p class="note">שינוי או מחיקה של חבילה לא משנים רישיונות שכבר ניתנו. לקוחות לא רואים את הרשימה הזו.</p>
   <div id="pk-form"></div>
   <ul class="ulist">${list.map(p=>`<li class="urow"><div class="uinfo"><div><b>${esc(p.name)}</b></div>
     <span class="uorg">${esc(long(p.months))} · ${esc(inst(p.max_institutions))} · ${p.modules.length===1?'מודול אחד':p.modules.length+' מודולים'}</span>
     <small>${esc(p.modules.map(name).join(', '))}</small></div>
     <span class="pill ${p.ready?'on':'st-pending'}">${p.ready?'מוכנה לשימוש':'טיוטה'}</span>
     <div class="uact"><button class="btn g" data-edit="${esc(p.id)}">עריכה</button><button class="btn g" data-ask="החבילה ${esc(p.name)}" data-del="${esc(p.id)}">מחיקה</button></div></li>`).join('')||'<li class="empty">עוד לא הוגדרו חבילות.</li>'}</ul>`;
  const q=s=>m.querySelector(s),open=p=>form(q('#pk-form'),p,()=>page(m,back));
  q('#pk-back').onclick=back;q('#pk-new').onclick=()=>open(null);
  m.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>open(list.find(p=>p.id===b.dataset.edit)));
  m.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{b.disabled=true;
    try{await Backend.packageDelete(b.dataset.del);say('החבילה נמחקה');await page(m,back)}catch(e){b.disabled=false;say(heb(e))}});
}

function form(box,p,done){
  const MODULES=MosditLicense.MODULES,mods=p?p.modules:[];
  box.innerHTML=`<form class="panel sec" novalidate><h2>${p?'עריכת חבילה':'חבילה חדשה'}</h2>
   <div class="fl"><label class="f">שם החבילה<input id="pk-name" maxlength="60" value="${esc(p?p.name:'')}"></label>
    <label class="f">תוקף בחודשים<input id="pk-months" type="number" min="1" max="${MAX_MONTHS}" step="1" value="${esc(p?p.months:12)}"></label>
    <label class="f">כמה מוסדות מותר<input id="pk-max" type="number" min="0" max="${MAX_INST}" step="1" value="${esc(p?p.max_institutions:1)}"></label></div>
   <h3>מודולים</h3><div class="fl">${MODULES.map(x=>`<label class="check"><input type="checkbox" data-pmod="${x}" ${mods.includes(x)?'checked':''}><span>${esc(name(x))}</span></label>`).join('')}</div>
   <h3>מצב</h3><label class="check"><input type="checkbox" id="pk-ready" ${p&&p.ready?'checked':''}><span>מוכנה לשימוש. בלי הסימון החבילה נשמרת כטיוטה ולא מופיעה בטופס הרישיון.</span></label>
   <div class="row"><button class="btn" type="submit">שמירת החבילה</button><button class="btn g" type="button" id="pk-cancel">ביטול</button></div></form>`;
  const q=s=>box.querySelector(s);q('#pk-cancel').onclick=()=>{box.innerHTML=''};
  box.scrollIntoView({block:'nearest'});q('#pk-name').focus();
  q('form').onsubmit=async ev=>{ev.preventDefault();
    const x={id:p?p.id:null,name:q('#pk-name').value.trim(),months:Number(q('#pk-months').value),max:q('#pk-max').value===''?NaN:Number(q('#pk-max').value),ready:q('#pk-ready').checked,
      modules:[...box.querySelectorAll('[data-pmod]')].filter(c=>c.checked).map(c=>c.dataset.pmod)};
    if(!x.name)return say('כתבו שם לחבילה.');
    if(!Number.isInteger(x.months)||x.months<1||x.months>MAX_MONTHS)return say(`התוקף צריך להיות בין 1 ל-${MAX_MONTHS} חודשים.`);
    if(!Number.isInteger(x.max)||x.max<0||x.max>MAX_INST)return say(`מספר המוסדות צריך להיות בין 0 ל-${MAX_INST}.`);
    if(x.ready&&!x.modules.length)return say('כדי שהחבילה תהיה מוכנה לשימוש צריך לסמן לפחות מודול אחד.');
    const b=q('[type=submit]');b.disabled=true;
    try{await Backend.packageSave(x);say('החבילה נשמרה');await done()}catch(e){b.disabled=false;say(heb(e))}};
}

/* ---------- choosing a package inside the license form (MosditLicense.form) ---------- */
async function attach(box,u){
  let list;try{list=(await Backend.packageList()).filter(p=>p.ready)}catch(e){return}
  const until=box.querySelector('#lf-until'),max=box.querySelector('#lf-max');
  if(!until||!list.length)return;
  const {todayIL,show}=MosditLicense,t0=todayIL(),end=u.license_until&&u.license_until>t0?u.license_until:null;
  const d=document.createElement('div');
  d.innerHTML=`<div class="fl"><label class="f">מילוי לפי חבילה<select id="pk-pick"><option value="">בחירה ידנית, בלי חבילה</option>${list.map(p=>`<option value="${esc(p.id)}">${esc(p.name)} (${esc(long(p.months))}, ${esc(inst(p.max_institutions))})</option>`).join('')}</select></label>
   ${end?`<label class="f">התוקף נספר<select id="pk-from"><option value="${esc(end)}">מסוף הרישיון הנוכחי (${esc(show(end))})</option><option value="${t0}">מהיום</option></select></label>`:''}</div>
   <p class="note" id="pk-note" role="status">בחירת חבילה ממלאת תוקף, מודולים ומספר מוסדות. אפשר לשנות הכול ביד לפני השמירה.</p>`;
  box.querySelector('form h3').after(d);
  const pick=d.querySelector('#pk-pick'),from=d.querySelector('#pk-from'),note=d.querySelector('#pk-note');
  const fill=()=>{const p=list.find(x=>x.id===pick.value);if(!p)return;
    const want=addMonths(from?from.value:t0,p.months);until.value=want>until.max?until.max:want;max.value=p.max_institutions;
    box.querySelectorAll('[data-mod]').forEach(c=>{c.checked=p.modules.includes(c.dataset.mod)});
    const have=box.querySelectorAll('#lf-inst [data-inst]').length;
    note.textContent=`הטופס מולא לפי „${p.name}”. עוד לא נשמר: בודקים, משנים אם צריך ושומרים למטה.${want>until.max?' התוקף קוצר ל-10 שנים מהיום, המקסימום המותר.':''}${have>p.max_institutions?` שימו לב: רשומים ${have} מוסדות, יותר ממה שהחבילה כוללת.`:''}`};
  pick.onchange=fill;if(from)from.onchange=fill;
}

window.MosditPackages=Object.freeze({button,attach,addMonths});
})();
