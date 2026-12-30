/* license.js: what a license includes, the user's "my license" page, and the admin's license form.
   The database is what enforces a license (items_guard, is_approved); here we only show what it allows. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* Must match the list in admin_set_license (supabase/schema.sql). A topic that is not here is open to everyone. */
const MODULES=['budget','mitar','strength','vacation','tln','staff','timetable','ofek','salary','docs','loan','vat','dates','custom'];
const MAX_INST=200,YEAR=365;
const name=id=>id==='custom'?'נושאים אישיים':(window.MosditApp&&MosditApp.topicName(id))||id;
/* Dates are yyyy-mm-dd text in Israel time, like today_il() in the database, so they compare as text. */
/* the formatter is kept: making one takes a phone about a millisecond, and the menu asks for every topic */
const IL=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem'}),todayIL=()=>IL.format(new Date());
const addDays=(d,n)=>{const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
const daysLeft=p=>Math.round((Date.parse(p.license_until)-Date.parse(todayIL()))/864e5);
const show=d=>d?String(d).slice(0,10).split('-').reverse().join('/'):'';
const valid=p=>p.role==='admin'||!!p.license_until&&p.license_until>=todayIL();
const mine=()=>window.MosditAuth&&MosditAuth.profile()||{};
/* the license is in force on that day (a new school year needs its first day, newyear.js) */
const covers=d=>{const p=mine();return p.role==='admin'||valid(p)&&p.license_until>=d};
/* own: by the personal license. has: also what an institution opened for its people (the documents list and the calculators, shared.js) */
function own(topic){const p=mine(),m=String(topic).startsWith('t-')?'custom':topic;
  return p.role==='admin'||!MODULES.includes(m)||valid(p)&&(p.modules||[]).includes(m)}
/* two-factor is missing and no other screen says what it would open: the screen of the documents says it */
const waits=()=>MosditMembers.need2fa()&&!['expenses','upkeep'].some(MosditRequests.has)&&!MosditShared.any();
const has=topic=>own(topic)||MosditShared.calc.has(topic)||topic==='docs'&&(MosditShared.docs.has()||waits());

/* ---------- institutions ---------- */
const clean=v=>String(v||'').replace(/[\s\-–\/]/g,'');
const same=c=>clean(c).replace(/^0+/,'');
/* Returns {inst} or {error}. The association number's check digit is tested by MosditValidate. */
function readInst(box){const g=k=>box.querySelector(`[data-i=${k}]`).value.trim();
  const inst={code:same(g('code')),name:g('name'),amuta:clean(g('amuta')),amuta_name:g('amuta_name')};
  if(!/^\d{1,9}$/.test(inst.code))return {error:'סמל המוסד צריך להיות מספר, עד 9 ספרות.'};
  if(inst.amuta){const r=MosditValidate.check('amuta',inst.amuta);if(!r.ok)return {error:r.msg}}
  return {inst}}
const instFields=(e={})=>`<div class="fl" data-inst>
  <label class="f">סמל מוסד<input data-i="code" inputmode="numeric" maxlength="12" dir="ltr" value="${esc(e.code)}"></label>
  <label class="f">שם המוסד<input data-i="name" maxlength="120" value="${esc(e.name)}"></label>
  <label class="f">מספר העמותה או החברה (לא חובה)<input data-i="amuta" data-check="amuta" inputmode="numeric" maxlength="12" dir="ltr" value="${esc(e.amuta)}"></label>
  <label class="f">שם העמותה או החברה<input data-i="amuta_name" maxlength="120" value="${esc(e.amuta_name)}"></label></div>`;

/* a number that was typed brings its name from the public registry */
const find=b=>{const g=k=>b.querySelector(`[data-i=${k}]`);MosditSetup.fill(g('code'),g('name'),()=>'institution');MosditSetup.fill(g('amuta'),g('amuta_name'))};

/* ---------- the user's page (#license) ---------- */
function page(m){
  const p=mine(),list=p.institutions||[],max=p.max_institutions||0,left=daysLeft(p),mods=MODULES.filter(x=>(p.modules||[]).includes(x));
  if(p.role==='admin'){m.innerHTML='<h1>הרישיון שלי</h1><div class="empty">מנהל המערכת לא צריך רישיון. רישיונות של משתמשים מנהלים <a href="#admin">בעמוד הניהול</a>.</div>';return}
  if(!valid(p)){m.innerHTML='<h1>הרישיון שלי</h1><div class="empty">אין לך רישיון אישי בתוקף. מה שפתוח לך הוא דרך המוסד או הבעלות שצירפו אותך.</div>'+MosditMembers.access();return}
  m.innerHTML=`<h1>הרישיון והמוסדות שלי</h1><p class="lead">מה כלול ברישיון שלך ועד מתי הוא בתוקף. לשינוי או לחידוש פונים למנהל המערכת.</p>
  <div class="acc"><section class="panel"><h2>תוקף</h2><p><span class="pill ${left>30?'on':'st-pending'}">בתוקף עד ${esc(show(p.license_until))}</span></p>
    <p>${left===0?'הרישיון מסתיים היום.':left===1?'נשאר יום אחד.':`נשארו ${left} ימים.`} אחרי התאריך הזה לא תהיה גישה למערכת עד לחידוש.</p></section>
   <section class="panel"><h2>מודולים</h2>${mods.length?`<p>${mods.map(x=>`<span class="pill on">${esc(name(x))}</span>`).join(' ')}</p>`:'<p>עוד לא נפתחו לך מודולים. <a href="#support">פנייה למנהל המערכת</a>.</p>'}</section></div>
  <div class="sec"><h2>המוסדות שלי (${list.length} מתוך ${Math.max(max,list.length)})</h2>
   ${list.length?`<div class="scroll"><table><thead><tr><th>סמל מוסד</th><th>שם המוסד</th><th>מספר עמותה או חברה</th><th>שם העמותה או החברה</th></tr></thead><tbody>${list.map(e=>`<tr><td>${esc(e.code)}</td><td>${esc(e.name)}</td><td>${esc(e.amuta)}${MosditValidate.badge('amuta',e.amuta)}</td><td>${esc(e.amuta_name)}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">עוד לא נוספו מוסדות.</div>'}</div>
  ${list.length<max?`<form class="panel sec" id="li-add" novalidate><h2>הוספת מוסד</h2>${instFields()}<p class="note">אחרי ההוספה רק מנהל המערכת יכול לתקן או להסיר מוסד, אז כדאי לבדוק את הפרטים.</p><div class="row"><button class="btn" type="submit">הוספה</button></div></form>`
   :'<p class="note">הגעת למספר המוסדות שהרישיון כולל. להוספת מוסד פונים למנהל המערכת.</p>'}`+MosditMembers.access();
  const f=m.querySelector('#li-add');if(!f)return;
  find(f);
  f.onsubmit=async ev=>{ev.preventDefault();
    const {inst,error}=readInst(f);if(error)return MosditAuth.toast(error);
    if(!inst.name)return MosditAuth.toast('מלאו את שם המוסד.');
    if(list.some(e=>e.code===inst.code))return MosditAuth.toast('המוסד הזה כבר ברשימה.');
    const b=f.querySelector('button');b.disabled=true;
    try{p.institutions=await Backend.addInstitution(inst);MosditAuth.toast('המוסד נוסף');page(m)}
    catch(e){b.disabled=false;MosditAuth.toast(/quota/.test(e.message)?'הגעת למספר המוסדות שהרישיון כולל.':/already/.test(e.message)?'המוסד הזה כבר ברשימה.':MosditAuth.heb(e))}};
}
const notIncluded=(m,t)=>{m.innerHTML=`<h1>${esc(t)}</h1><div class="empty">המודול הזה לא כלול ברישיון שלך. להוספה <a href="#support">פונים למנהל המערכת</a>.<br><a href="#license">מה כלול ברישיון שלי</a></div>`};
/* the last day of the license, only in its last 30 days: for the list on the first screen */
const ends=()=>{const p=mine();return p.role==='admin'||!valid(p)||daysLeft(p)>30?'':p.license_until};

/* ---------- the admin's form ---------- */
const summary=u=>u.role==='admin'?'':!u.license_until?'עוד לא נפתח רישיון':`רישיון ${valid(u)?'עד':'הסתיים ב-'} ${show(u.license_until)} · ${(u.modules||[]).length} מודולים · ${(u.institutions||[]).length} מתוך ${u.max_institutions||0} מוסדות`;
/* ready: the account can be approved as it is, without going through the form */
const ready=u=>!!u.license_until&&valid(u)&&(u.modules||[]).length>0;
/* A new license starts from a proposal: one year, every module, one institution. */
function form(box,u,done){
  const fresh=!u.license_until&&!(u.modules||[]).length,t0=todayIL();
  const approve=u.status!=='approved',mods=fresh?MODULES:u.modules||[],insts=u.institutions||[];
  box.innerHTML=`<form novalidate><h3>${fresh?'פתיחת רישיון':'עדכון הרישיון'}</h3>
   <div class="fl"><label class="f">בתוקף עד<input id="lf-until" type="date" min="${t0}" max="${addDays(t0,3650)}" value="${esc(u.license_until||addDays(t0,YEAR))}"></label>
    <label class="f">כמה מוסדות מותר<input id="lf-max" type="number" min="0" max="${MAX_INST}" step="1" value="${esc(fresh?Math.max(1,insts.length):u.max_institutions||0)}"></label></div>
   ${fresh?'':'<p><button class="link" type="button" id="lf-renew">חידוש לשנה נוספת</button></p>'}
   <h3>מודולים</h3><div class="fl">${MODULES.map(x=>`<label class="check"><input type="checkbox" data-mod="${x}" ${mods.includes(x)?'checked':''}><span>${esc(name(x))}</span></label>`).join('')}</div>
   <h3>מוסדות</h3><p class="note">אפשר להשאיר ריק: המשתמש מוסיף את המוסדות שלו בעצמו, עד המספר שקבעתם.</p><div id="lf-inst"></div>
   <div class="row"><button class="btn g" type="button" id="lf-add">הוספת מוסד</button></div>
   <div class="row"><button class="btn" type="submit">${approve?'אישור המשתמש עם הרישיון הזה':'שמירת הרישיון'}</button></div></form>`;
  const q=s=>box.querySelector(s),rows=q('#lf-inst');
  const addRow=e=>{const d=document.createElement('div');d.className='panel sec';d.innerHTML=instFields(e)+'<button class="link" type="button">הסרת המוסד</button>';
    d.querySelector('button').onclick=()=>d.remove();rows.appendChild(d);find(d)};
  insts.forEach(addRow);
  q('#lf-add').onclick=()=>addRow();
  const rn=q('#lf-renew');if(rn)rn.onclick=()=>{const v=u.license_until||t0;q('#lf-until').value=addDays(v>t0?v:t0,YEAR)};
  q('form').onsubmit=async ev=>{ev.preventDefault();const say=MosditAuth.toast;
    const until=q('#lf-until').value,max=Number(q('#lf-max').value),chosen=[...box.querySelectorAll('[data-mod]')].filter(x=>x.checked).map(x=>x.dataset.mod),list=[];
    if(!until||until<t0)return say('בחרו תאריך מהיום והלאה. לעצירת הגישה משתמשים ב„חסימה”.');
    if(until>addDays(t0,3650))return say('אפשר לתת רישיון עד 10 שנים.');
    if(!chosen.length)return say('סמנו לפחות מודול אחד.');
    for(const r of rows.querySelectorAll('[data-inst]')){const x=readInst(r);if(x.error)return say(x.error);
      if(list.some(e=>e.code===x.inst.code))return say('סמל מוסד '+x.inst.code+' מופיע פעמיים.');list.push(x.inst)}
    if(!Number.isInteger(max)||max<0||max>MAX_INST)return say('מספר המוסדות צריך להיות בין 0 ל-'+MAX_INST+'.');
    if(max<list.length)return say(`רשומים ${list.length} מוסדות, אז המספר המותר לא יכול להיות קטן יותר.`);
    const b=q('[type=submit]');b.disabled=true;
    /* license first: if the second step fails, the account is still closed rather than open without modules */
    try{await Backend.adminSetLicense(u.id,until,chosen,list,max);if(approve)await Backend.adminSetStatus(u.id,'approved');
      say(approve?'המשתמש אושר והרישיון נפתח':'הרישיון נשמר');await done()}
    catch(e){b.disabled=false;say(MosditAuth.heb(e))}};
}

window.MosditLicense=Object.freeze({MODULES,todayIL,addDays,has,own,covers,valid,show,page,notIncluded,ends,summary,ready,form});
})();
