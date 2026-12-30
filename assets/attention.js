/* attention.js: the one list "דורש טיפול" at the top of the first screen (M-210), in place of a separate line of each screen.
   It only collects: every check asks the screen that knows (documents, requests, bank forecast...), and there are no rules here.
   All the bodies are listed, whatever is chosen at the top of the screen, so a date never disappears because of the choice.
   A line has no names of people and no amounts, because the first screen is seen by whoever is near it.
   A new screen with dates or alerts adds a check to CHECKS. menuview.js uses the same checks for hidden screens. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const SOON=30,WEEK=7,MAX=6; // days before a date, days before the date of a personal task, lines before "עוד"
const LEVEL={late:['st-blocked','באיחור'],soon:['st-pending','בקרוב'],wait:['st-pending','מחכה לך']},RANK=Object.keys(LEVEL);
const today=()=>MosditLicense.todayIL(),days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5),n=(k,one,many)=>k===1?one:k+' '+many;
const first=l=>l.filter(Boolean).sort()[0]||'';

/* Each check returns lines {level, why, due, of}: due is the nearest date, of is the institution or non-profit */
const waiting=async id=>{const L=(k,tab,one,many)=>k>0?[{level:'wait',tab,why:n(k,one,many)}]:[],x=await MosditRequests.after(id);
  return [...L(MosditRequests.waiting(id),'wait','בקשה אחת לאישור שלך','בקשות לאישור שלך'),...L(x.returned,'returned','בקשה אחת הוחזרה אליך לתיקון','בקשות הוחזרו אליך לתיקון'),
    ...(id==='expenses'?L(x.approved,'pay','תשלום אחד אושר ומחכה לביצוע','תשלומים אושרו ומחכים לביצוע'):L(x.approved,'order','הזמנה אחת אושרה, ואפשר להזמין מהספק','הזמנות אושרו, ואפשר להזמין מהספק'))]};
const CHECKS={
  docs:(u,items)=>items.filter(x=>x.kind==='docs').flatMap(r=>{const t=today();
    if(r.amuta&&!r.inst){const v=MosditAmuta.evaluate(r,t),of=r.name||r.amuta,L=(l,level,many)=>l.length?[{level,of,why:l.length===1?l[0].title:l.length+' '+many,due:first(l.map(x=>x.due))}]:[];
      return v.began?[...L(v.late,'late','מועדי עמותה באיחור'),...L(v.soon,'soon','מועדי עמותה בחודש הקרוב')]:[]}
    if(!r.inst)return [];
    const v=MosditDocs.evaluate(r,t),of=r.name||r.inst,L=(l,level,one,many)=>l.length?[{level,of,why:l.length===1?one+': '+l[0].name:l.length+' '+many,due:first(l.map(x=>x.x))}]:[];
    const out=[...L(v.expired,'late','מסמך שפג','מסמכים שפגו'),...L(v.soon,'soon','מסמך שיפוג','מסמכים שיפוגו בחודש הקרוב')];
    return out.length||v.level!=='red'?out:[{level:'wait',of,why:`מוכנות נמוכה, ${v.score}%`}]}),
  expenses:()=>waiting('expenses'),upkeep:()=>waiting('upkeep'),
  async audit(u){const d=u&&await LocalFiles.getNote(u,'strength-audit'),t=today(),T=MOSDIT_AUDIT.TYPES;
    const due=first((d&&Array.isArray(d.list)?d.list:[]).filter(c=>c&&Object.hasOwn(T,c.type)&&T[c.type].due).map(c=>T[c.type].due).filter(x=>days(t,x)<=SOON));
    return !due?[]:[{level:due<t?'late':'soon',why:due<t?'מועד ההגשה עבר':'מועד ההגשה מתקרב',due}]},
  async cash(u,items){const s=await MosditCash.summary(),out=s&&s.P&&s.planned&&s.low.bal<-s.P.line?[{level:'soon',why:'לפי האומדן, צפויה יתרת חובה מעבר למסגרת',due:s.low.date}]:[];
    const R=await MosditCash.renewals(items.filter(x=>x.kind==='docs'));   // the commitments register
    return R&&R.n?[...out,{level:'wait',why:n(R.n,'התחייבות אחת לטיפול','התחייבויות לטיפול'),due:R.next||'',tab:'com'}]:out},
  async funds(u){const k=u?await MosditFunds.attention(u):0;return k?[{level:'late',why:n(k,'הפקדה אחת באיחור או לתיקון','הפקדות באיחור או לתיקון')}]:[]},
  async monthly(u){return u?[...await MosditClose.attention(u,today()),...window.MosditUse&&MosditApp.canOpen('mitar')?await MosditUse.attention(u,today()):[]]:[]},
  async parents(u){return u&&MosditParents.expected(await MosditParents.data(u),today()).late>0?[{level:'late',why:'יש תשלומים שהמועד שלהם עבר'}]:[]}
};
/* the lines of one screen. An error in one screen never hides the others */
const of=async(id,uid,items)=>Object.hasOwn(CHECKS,id)?CHECKS[id](uid,items):[];
/* one short text, for a hidden screen in the menu */
const text=L=>L.map(x=>(x.of?x.of+': ':'')+x.why).join(', ');

/* ---------- lines that belong to no screen of the list ---------- */
function general(tasks){const t=today(),out=[],e=MosditLicense.ends();
  if(e)out.push({go:'license',title:'הרישיון שלך',level:'soon',why:'מסתיים בקרוב',due:e});
  out.push(...MosditMembers.pending());
  /* d-: a task made from the calendar of dates, which has a card of its own */
  tasks.filter(x=>!x.done&&x.due&&!/^d-/.test(x.key)&&days(t,x.due)<=WEEK).forEach(x=>out.push({task:x.key,title:x.name,level:x.due<t?'late':'soon',why:'',due:x.due}));
  return out}

/* ---------- on the first screen ---------- */
let gen=0,last=[];
const order=(a,b)=>RANK.indexOf(a.level)-RANK.indexOf(b.level)||(a.due||'9').localeCompare(b.due||'9');
function when(x){if(!x.due)return '';const d=days(today(),x.due);return `${MosditLicense.show(x.due)}${d===0?', היום':d===1?', מחר':d>1&&d<=SOON?`, בעוד ${d} ימים`:''}`}
function html(L){const li=x=>`<li><span class="pill ${LEVEL[x.level][0]}">${LEVEL[x.level][1]}</span><span class="t">${x.task?`משימה: <button class="link" type="button" data-attn="${esc(x.task)}">${esc(x.title)}</button>`:`<a href="#${esc(x.go)}"${x.tab?` data-tab="${esc(x.tab)}"`:''}>${esc(x.title)}</a>`}${x.of?' · '+esc(x.of):''}${x.why?': '+esc(x.why):''}${x.hidden?' <small class="note">(מסך שהסתרת)</small>':''}</span>${x.due?`<span class="note">${when(x)}</span>`:''}${x.later?`<button class="link" type="button" data-later>${esc(x.later)}</button>`:''}</li>`;
  const more=L.length-MAX;
  return `<h2 id="attnh">דורש טיפול <small class="note">${n(L.length,'עניין אחד','עניינים')}</small></h2><ul class="tlist">${L.slice(0,MAX).map(li).join('')}</ul>${more>0?`<details><summary>${n(more,'עוד עניין אחד','עניינים נוספים')}</summary><ul class="tlist">${L.slice(MAX).map(li).join('')}</ul></details>`:''}`}
/* box: an empty element. o: {topics: the screens this user may open [{id,name}], off(id): hidden, items, tasks,
   boxed: it is a tab of the first screen, so an empty list says so, count(n): the number on that tab}.
   What is known at once is drawn at once, together with what the last visit found, so the page does not jump */
async function show(box,o){
  const g=++gen,base=general(o.tasks);let late=()=>{};
  const draw=L=>{if(g!==gen||!box.isConnected)return;L.sort(order);const s=box.firstElementChild,open=!!(s&&s.querySelector('details[open]')),a=document.activeElement,had=!!s&&s.contains(a);
    box.innerHTML=L.length?`<section class="panel attn" aria-labelledby="attnh" tabindex="-1">${html(L)}</section>`:o.boxed?'<p class="note">אין כרגע דבר שדורש טיפול.</p>':'';if(o.count)o.count(L.length);
    if(open&&box.querySelector('details'))box.querySelector('details').open=true;
    if(had&&box.querySelector('.attn'))box.firstElementChild.focus({preventScroll:true});
    box.querySelectorAll('[data-attn]').forEach(b=>b.onclick=()=>{const t=document.querySelector(`#main [data-tk="${CSS.escape(b.dataset.attn)}"]`);if(t){MosditTasks.reveal(t);t.focus();t.scrollIntoView({block:'center'})}});
    box.querySelectorAll('[data-tab]').forEach(a=>a.onclick=()=>{const go=a.hash.slice(1),own={cash:MosditCash,monthly:MosditMonthly}[go];own?own.openAt(a.dataset.tab):MosditRequests.openAt(go,a.dataset.tab)});
    const l=box.querySelector('[data-later]');if(l)l.onclick=()=>{late();last=last.filter(x=>!x.later);draw([...base,...last])}};
  if(last.length||base.length||o.boxed)draw([...base,...last]);
  let uid=null;try{uid=LocalFiles.available()?await Backend.uid():null}catch(e){}
  const got=await Promise.all([
    ...o.topics.map(t=>of(t.id,uid,o.items).then(L=>L.map(x=>({...x,go:t.id,title:t.name,hidden:o.off(t.id)}))).catch(()=>last.filter(x=>x.go===t.id))),
    MosditMailIn.waiting().then(k=>k?[{go:'mailin',title:'הוספה ממייל או ממסמך',level:'wait',why:n(k,'הצעה אחת לאישור','הצעות לאישור')}]:[]).catch(()=>[]),
    MosditBackup.reminder().then(r=>{if(!r)return [];late=r.later;return [{go:'backup',title:r.title,level:'wait',why:r.why,later:r.button}]}).catch(()=>[])]);
  if(g!==gen)return;last=got.flat();draw([...base,...last])}
window.MosditAttention=Object.freeze({show,of,text,reset(){gen++;last=[]}});
})();
