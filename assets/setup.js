/* setup.js: the first-entry wizard (M-083). A new user, while waiting for approval, types association numbers and
   school codes; names come from the open government registries (registry.js), and the summary goes to the admin.
   It opens nothing: the admin gets the list inside the license form (license.js), and approves there.
   Needs supabase/setup-request.sql. Until it is installed, Backend.setupRequest fails and the wizard is not shown. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MAX=200;
/* Prices are not decided yet (M-116). When they are, this is the only place to change. */
const PRICE='המחיר ייקבע לפי מספר המוסדות, ויימסר לך לפני שהרישיון נפתח.';
let st=null; // {uid,step,owners:[{no,name,found,info}],list:[{code,name,amuta,found,info}]}
const box=()=>document.querySelector('#setup-box');
const say=t=>{document.querySelector('#amsg').textContent=t||''};
const words=s=>[...new Set(String(s).replace(/[\-–\/]/g,'').split(/[\s,;]+/).filter(Boolean))];
const info=r=>r.status==='found'?[r.type,r.city,r.state].filter(Boolean).join(' · '):r.status==='none'?'לא נמצא במאגר הציבורי. בדקו את המספר, או כתבו את השם.':'אין כרגע תשובה מהמאגר הציבורי. כתבו את השם.';

/* Two steps with the same shape: numbers in, identified rows out. */
const STEPS={
  owners:{title:'1. העמותה או החברה',lead:'מספר העמותה או החברה שמפעילה את המוסדות. אפשר להקליד כמה מספרים, עם רווח או פסיק ביניהם.',label:'מספר עמותה או חברה',key:'no',
    read:v=>{const r=MosditValidate.check('amuta',v);return r.ok&&!r.empty?{no:r.value}:{error:v+': '+(r.msg||'מספר לא תקין')}},
    find:nos=>MosditRegistry.owners(nos)},
  list:{title:'2. המוסדות',lead:'סמלי המוסד ממשרד החינוך. אפשר להדביק כמה סמלים בבת אחת.',label:'סמל מוסד',key:'code',
    read:v=>{const c=v.replace(/^0+/,'');return /^\d{1,9}$/.test(c)?{code:c,amuta:st.owners[0]?st.owners[0].no:''}:{error:v+': סמל מוסד הוא מספר, עד 9 ספרות'}},
    find:nos=>MosditRegistry.schools(nos)}
};
const row=(k,e,i)=>`<li data-i="${i}"><div class="t">${e.found?esc(e.name):`<label class="f">שם<input data-name maxlength="120" value="${esc(e.name)}"></label>`}
  <small><span dir="ltr">${esc(e[STEPS[k].key])}</span>${k==='owners'?MosditValidate.badge('amuta',e.no):''}${e.info?' · '+esc(e.info):''}</small>
  ${k==='list'&&st.owners.length>1?`<label class="f">שייך ל<select data-owner>${st.owners.map(o=>`<option value="${esc(o.no)}" ${o.no===e.amuta?'selected':''}>${esc(o.name||o.no)}</option>`).join('')}</select></label>`:''}</div>
  <button class="link" type="button" data-del data-ask="${esc(e.name||e[STEPS[k].key])}" aria-label="הסרה: ${esc(e.name||e[STEPS[k].key])}">הסרה</button></li>`;

function picker(k){
  const s=STEPS[k],rows=st[k],b=box();
  b.innerHTML=`<h1>${s.title}</h1><p class="note">${s.lead}</p>
   <form class="view" id="se-add" novalidate><label class="f">${s.label}<textarea id="se-in" rows="1" maxlength="3000" dir="ltr" inputmode="numeric"></textarea></label>
   <button class="btn g wide" type="submit">זיהוי</button></form>
   ${rows.length?`<ul class="hist">${rows.map((e,i)=>row(k,e,i)).join('')}</ul>`:''}
   <button class="btn wide" type="button" id="se-next" ${rows.length||k==='owners'?'':'disabled'}>${k==='owners'&&!rows.length?'המשך בלי מספר עמותה':'המשך'}</button>
   ${k==='list'?'<button class="link" type="button" id="se-back">חזרה</button>':'<button class="link" type="button" id="se-later">אמלא אחר כך</button>'}`;
  const q=x=>b.querySelector(x),inp=q('#se-in');inp.focus();
  inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();q('#se-add').requestSubmit()}};
  const add=async()=>{
    const fresh=[],errors=[];
    for(const w of words(inp.value)){const r=s.read(w);
      if(r.error)errors.push(r.error);else if(![...rows,...fresh].some(e=>e[s.key]===r[s.key]))fresh.push(r)}
    if(rows.length+fresh.length>MAX){say('אפשר לבקש עד '+MAX+' מוסדות.');return false}
    if(fresh.length){const mine=st;say('');q('#se-add button').disabled=q('#se-next').disabled=true;q('#se-add button').textContent='מזהה…';
      const got=await s.find(fresh.map(e=>e[s.key]));
      if(st!==mine||st.step!==k||!b.contains(inp))return false; // signed out or moved on meanwhile
      for(const e of fresh){const r=got.get(e[s.key])||{status:'error'};rows.push(Object.assign(e,{found:r.status==='found',name:r.name||'',info:info(r)}))}
      picker(k)}
    if(errors.length){if(fresh.length)box().querySelector('#se-in').value='';say(errors.slice(0,5).join(' | '))}
    return !errors.length};
  q('#se-add').onsubmit=e=>{e.preventDefault();if(!inp.value.trim())return say('הקלידו מספר.');add()};
  for(const li of b.querySelectorAll('li')){const e=rows[+li.dataset.i],n=li.querySelector('[data-name]'),o=li.querySelector('[data-owner]');
    if(n)n.oninput=()=>{e.name=n.value};
    if(o)o.onchange=()=>{e.amuta=o.value};
    li.querySelector('[data-del]').onclick=()=>{rows.splice(rows.indexOf(e),1);
      if(k==='owners')for(const x of st.list)if(x.amuta===e.no)x.amuta=rows[0]?rows[0].no:'';
      say('');picker(k)}}
  q('#se-next').onclick=async()=>{
    if(inp.value.trim()){await add();return} // typed but not identified yet: show the result before moving on
    if(k==='list'&&!rows.length)return say('הוסיפו לפחות מוסד אחד.');
    const miss=rows.find(e=>e.name.trim().length<2);if(miss)return say('כתבו את השם של '+miss[s.key]+'.');
    if(k==='owners'&&rows.length)for(const x of st.list)if(!rows.some(o=>o.no===x.amuta))x.amuta=rows[0].no;
    go(k==='owners'?'list':'sum')};
  const back=q('#se-back'),later=q('#se-later');
  if(back)back.onclick=()=>go('owners');
  if(later)later.onclick=()=>st.done(false);
}

function sum(){
  const b=box(),own=no=>st.owners.find(o=>o.no===no),groups=[...new Set(st.list.map(e=>e.amuta))];
  b.innerHTML=`<h1>3. סיכום הבקשה</h1>
   ${groups.map(g=>{const o=own(g);return `<div><h3>${o?`${esc(o.name)} <span dir="ltr">${esc(o.no)}</span>${MosditValidate.badge('amuta',o.no)}`:'בלי מספר עמותה'}</h3>
     <ul class="hist">${st.list.filter(e=>e.amuta===g).map(e=>`<li><div class="t">${esc(e.name)}<small><span dir="ltr">${esc(e.code)}</span>${e.info&&e.found?' · '+esc(e.info):e.found?'':' · השם הוקלד ידנית'}</small></div></li>`).join('')}</ul></div>`}).join('')}
   <p><b>${st.list.length===1?'מוסד אחד':st.list.length+' מוסדות'}.</b> ${PRICE}</p>
   <p class="note">הבקשה עוברת למנהל המערכת. הרישיון נפתח רק אחרי אישור שלו.</p>
   <button class="btn wide" type="button" id="se-send">שליחת הבקשה</button><button class="link" type="button" id="se-back">חזרה לתיקון</button>`;
  b.querySelector('#se-back').onclick=()=>go('list');
  b.querySelector('#se-send').onclick=async ev=>{const btn=ev.currentTarget,mine=st;btn.disabled=true;say('');
    try{await Backend.submitSetupRequest(st.list.map(e=>({code:e.code,name:e.name.trim(),amuta:e.amuta,amuta_name:(own(e.amuta)||{name:''}).name.trim()})));
      if(st===mine)st.done(true)}
    catch(e){btn.disabled=false;say(/limit/.test(e.message)?'שינית את הבקשה יותר מדי פעמים. פנו למנהל המערכת.':MosditAuth.heb(e))}};
}
function go(step){st.step=step;say('');step==='sum'?sum():picker(step);const h=box().querySelector('h1');h.tabIndex=-1;if(step==='sum')h.focus()}

/* request: what was sent before, or null. done(sent) is called when the user finished or put it off. */
function open(request,done){
  const list=(request||[]).map(e=>({code:e.code,name:e.name,amuta:e.amuta,found:false,info:''})),owners=[];
  for(const e of request||[])if(e.amuta&&!owners.some(o=>o.no===e.amuta))owners.push({no:e.amuta,name:e.amuta_name,found:false,info:''});
  st={step:'owners',owners,list,done};go('owners');
}
/* Nothing typed here stays on the screen for the next person who signs in on this computer. */
function reset(){st=null;const b=box();if(b)b.innerHTML=''}

/* ---------- the admin's side ---------- */
/* Fills the license form of a pending user with what they asked for. Without a request, or before the SQL file runs: as is. */
async function withRequest(u){
  if(u.status==='approved'||(u.institutions||[]).length)return u;
  let r=null;try{r=await Backend.setupRequest(u.id)}catch(e){}
  return r?Object.assign({},u,{institutions:r,requested:true}):u}
/* Compares the requested names with the registry, from the admin's own browser: what the user sent is not proof. */
async function check(el,list){
  el.innerHTML=`<p><b>המשתמש ביקש ${list.length===1?'מוסד אחד':list.length+' מוסדות'}.</b> הפרטים כבר בטופס, ואפשר לשנות אותם.</p><p class="note">בודק מול המאגרים הציבוריים…</p>`;
  const nos=[...new Set(list.map(e=>e.amuta).filter(Boolean))],norm=s=>String(s||'').replace(/["'״׳~.,\-–()]/g,'').replace(/\s+/g,' ').trim();
  const [own,sch]=await Promise.all([MosditRegistry.owners(nos),MosditRegistry.schools(list.map(e=>e.code))]);
  const line=(no,name,r,tag='')=>`<li><div class="t">${esc(name||no)}<small><span dir="ltr">${esc(no)}</span>${tag} · ${esc(r.status==='found'?(norm(r.name)===norm(name)?['תואם למאגר',r.type,r.city,r.state].filter(Boolean).join(' · '):'במאגר רשום שם אחר: '+r.name):r.status==='none'?'לא נמצא במאגר':'לא נבדק, אין תשובה מהמאגר')}</small></div></li>`;
  const out=nos.map(n=>line(n,list.find(e=>e.amuta===n).amuta_name,own.get(n),MosditValidate.badge('amuta',n))).concat(list.map(e=>line(e.code,e.name,sch.get(e.code))));
  el.querySelector('.note').outerHTML=`<ul class="hist">${out.join('')}</ul>`;
}
window.MosditSetup=Object.freeze({open,reset,withRequest,check});
})();
