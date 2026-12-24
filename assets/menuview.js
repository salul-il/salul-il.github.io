/* menuview.js: which screens each user sees in the menu and on the first screen, and in what order (M-189, first step).
   A display choice only. It is applied to the list that the license and the roles already allow (app.js), so it can
   never open a screen, and a hidden screen still opens from the search and from a link. Nothing in it is deleted.
   Kept in this browser only (LocalFiles note 'menu'), as ids without names:
     hide: ids of topics, and 'cat-<id>' for a whole field
     order: {list: [ids]}, where list is a field id, or '#main' / '#own' for the two groups of fields */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const NOTE='menu',SOON=30,strs=l=>Array.isArray(l)?l.filter(x=>typeof x==='string').slice(0,300):[];
const fresh=()=>({hide:[],order:{}});
let S=fresh(),app=null,uid=null,gen=0,hot=new Map(),before=null;

function clean(d){const o=fresh();if(!d||typeof d!=='object')return o;o.hide=strs(d.hide);
  for(const [k,v] of Object.entries(d.order&&typeof d.order==='object'?d.order:{}))if(strs(v).length&&!/^__/.test(k))o.order[k]=strs(v);return o}
const changed=()=>S.hide.length>0||Object.keys(S.order).length>0;
/* The chosen order. An item that the saved order does not know (a new screen, a new license) comes after the one that
   precedes it by default, and not at the end. */
function arrange(list,key){const saved=Object.hasOwn(S.order,key)?S.order[key]:null;if(!saved)return list;
  const out=saved.map(id=>list.find(x=>x.id===id)).filter((x,i,a)=>x&&a.indexOf(x)===i);
  list.forEach((x,i)=>{if(!out.includes(x))out.splice(i?out.indexOf(list[i-1])+1:0,0,x)});return out}
/* the first screen may be drawn once more just after sign-out, when there is nothing to list */
const fields=()=>app?app.fields():[];
const off=id=>S.hide.includes(id);
const fieldOff=id=>off('cat-'+id);
/* a topic that is listed in two fields is hidden only when neither shows it */
const topicOff=id=>off(id)||(l=>l.length>0&&l.every(f=>fieldOff(f.id)))(fields().filter(f=>f.topics.some(t=>t.id===id)));
function hidden(){const seen=new Map();if(S.hide.length)fields().forEach(f=>f.topics.forEach(t=>{if(topicOff(t.id))seen.set(t.id,t)}));return [...seen.values()]}
const urgent=()=>hidden().filter(t=>hot.has(t.id)).map(t=>({id:t.id,name:t.name,why:hot.get(t.id)}));

/* ---------- a hidden screen that needs attention ---------- */
/* Each check is one short text without names, or ''. A screen with its own dates or alerts adds a line here. */
const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5),n=(k,one,many)=>k===1?one:k+' '+many;
const CHECKS={
  docs(){const t=MosditLicense.todayIL();let e=0,s=0,l=0,d=0;app.items().filter(x=>x.kind==='docs'&&x.inst).forEach(r=>{const v=MosditDocs.evaluate(r,t);e+=v.expired.length;s+=v.soon.length});
    app.items().filter(x=>x.kind==='docs'&&x.amuta&&!x.inst).forEach(r=>{const v=MosditAmuta.evaluate(r,t);if(v.began){l+=v.late.length;d+=v.soon.length}});
    return [e?n(e,'מסמך אחד פג','מסמכים פגו'):'',s?n(s,'מסמך אחד יפוג בחודש הקרוב','מסמכים יפוגו בחודש הקרוב'):'',l?n(l,'מועד עמותה אחד באיחור','מועדי עמותה באיחור'):'',d?n(d,'מועד עמותה אחד בחודש הקרוב','מועדי עמותה בחודש הקרוב'):''].filter(Boolean).join(', ')},
  expenses:()=>waiting('expenses'),upkeep:()=>waiting('upkeep'),
  async audit(u){const d=await LocalFiles.getNote(u,'strength-audit'),t=MosditLicense.todayIL(),T=MOSDIT_AUDIT.TYPES;
    const L=(d&&Array.isArray(d.list)?d.list:[]).filter(c=>c&&T[c.type]&&T[c.type].due).map(c=>days(t,T[c.type].due)).filter(x=>x<=SOON).sort((a,b)=>a-b);
    return !L.length?'':L[0]<0?'מועד ההגשה עבר':L[0]===0?'מועד ההגשה היום':L[0]===1?'נשאר יום אחד להגשה':`נשארו ${L[0]} ימים להגשה`},
  async cash(){const s=await MosditCash.summary(),r=await MosditCash.renewals(app.items().filter(x=>x.kind==='docs'));
    return [s&&s.P&&s.planned&&s.low.bal<-s.P.line?'צפויה יתרת חובה מעבר למסגרת':'',r&&r.n?n(r.n,'התחייבות אחת שהגיע הזמן לטפל בה','התחייבויות שהגיע הזמן לטפל בהן'):''].filter(Boolean).join(', ')},
  async funds(u){const k=await MosditFunds.attention(u);return k?n(k,'הפקדה אחת באיחור או לתיקון','הפקדות באיחור או לתיקון'):''},
  async parents(u){return MosditParents.expected(await MosditParents.data(u),MosditLicense.todayIL()).late>0?'יש תשלומים באיחור':''}
};
function waiting(id){const k=MosditRequests.waiting(id);return k>0?n(k,'בקשה אחת מחכה לאישור שלך','בקשות מחכות לאישור שלך'):''}
/* only for screens that are hidden, so whoever hid nothing pays nothing */
async function check(){const g=gen,out=new Map();
  for(const t of hidden()){if(!Object.hasOwn(CHECKS,t.id))continue;
    try{const w=await CHECKS[t.id](uid);if(g!==gen)return false;if(w)out.set(t.id,w)}catch(e){if(g!==gen)return false;if(hot.has(t.id))out.set(t.id,hot.get(t.id))}}
  const same=out.size===hot.size&&[...out].every(([k,v])=>hot.get(k)===v);hot=out;return !same}

/* ---------- lines for the menu and for the screens ---------- */
const nav=a=>{const l=urgent();return l.length?`<div class="navhot" role="group" aria-label="מסכים מוסתרים שדורשים טיפול"><small>מוסתרים שדורשים טיפול</small>${l.map(t=>a(t.id,t.name)).join('')}</div>`:''};
/* these have a line of their own on the first screen, hidden or not */
const OWN_LINE=['docs','expenses','upkeep'];
const alerts=()=>urgent().filter(t=>!OWN_LINE.includes(t.id)).map(t=>`<div class="unote"><a href="#${esc(t.id)}">${esc(t.name)}</a>, מסך שהסתרת: ${esc(t.why)}</div>`).join('');
function foot(field){const k=field?fields().filter(f=>f.id===field).flatMap(f=>f.topics).filter(t=>off(t.id)).length:hidden().length;
  const empty=!field&&!k&&fields().some(f=>fieldOff(f.id)); // a hidden field with no screens in it
  return k||empty?`<p class="note noprint">${empty?'יש תחום מוסתר':n(k,'מסך אחד מוסתר','מסכים מוסתרים')} לפי הבחירה שלך. <a href="#menu">שינוי</a></p>`:''}

/* ---------- the screen ---------- */
function set(d){S=clean(d);const g=gen;
  if(uid)LocalFiles.setNote(uid,NOTE,S).catch(()=>{if(g===gen)app.toast('השמירה בדפדפן נכשלה')});
  app.changed();return check().then(x=>{if(x&&g===gen)app.changed()})}
const groups=()=>{const F=fields();return ['#main','#own'].map(k=>[k,arrange(F.filter(f=>(k==='#own')===!!f.own),k)])};
function page(m){
  const move=(key,id,name,i,len)=>`<span class="mv" role="group" aria-label="שינוי מקום: ${esc(name)}">${[['-1','↑','למעלה',i===0],['1','↓','למטה',i===len-1]].map(([d,s,w,end])=>`<button class="btn g" type="button" data-mv="${d}" data-list="${esc(key)}" data-id="${esc(id)}" aria-label="${esc(name)}: הזזה ${w}" ${end?'aria-disabled="true"':''}>${s}</button>`).join('')}</span>`;
  const box=(id,name,on,dis)=>`<label class="check"><input type="checkbox" data-show="${esc(id)}" ${on?'checked':''} ${dis?'disabled':''}><span>${esc(name)}</span></label>`;
  const row=(f,t,i,len)=>{const w=topicOff(t.id)&&hot.get(t.id),also=fields().filter(x=>x.id!==f.id&&x.topics.some(y=>y.id===t.id)).map(x=>x.name);
    return `<li>${box(t.id,t.name,!off(t.id),fieldOff(f.id))}${also.length?`<small class="note">מופיע גם בתחום ${esc(also.join(', '))}</small>`:''}${w?`<span class="pill st-pending">${esc(w)}</span>`:''}${len>1?move(f.id,t.id,t.name,i,len):''}</li>`};
  const draw=focus=>{
    m.innerHTML=`<h1>התאמת התפריט</h1><p class="lead">כאן בוחרים אילו מסכים יופיעו בתפריט ובמסך הראשי, ובאיזה סדר.</p>
    <div class="panel"><ul class="vlist"><li>הסתרה לא מוחקת דבר, ולא משנה הרשאות או חישובים. מסך מוסתר נפתח מהחיפוש ומכאן.</li><li>אם במסך מוסתר יש מועד קרוב או משהו שמחכה לך, הוא יופיע בתפריט ובמסך הראשי עם הסבר.</li><li>${uid?'הבחירה נשמרת בדפדפן הזה בלבד. במכשיר אחר התפריט יופיע כרגיל.':'הדפדפן לא מאפשר שמירה, ולכן הבחירה תישמר רק עד סגירת הדף.'}</li></ul>
     <div class="row"><button class="btn g" type="button" id="mreset" ${changed()?'':'hidden'}>חזרה לברירת המחדל</button><button class="btn g" type="button" id="mundo" ${before?'':'hidden'}>ביטול החזרה</button></div></div>
    ${groups().map(([key,L])=>L.map((f,i)=>{const T=arrange(f.topics,f.id);
      return `<section class="panel sec mfield" aria-labelledby="mf-${esc(f.id)}"><h2 id="mf-${esc(f.id)}">${esc(f.name)}</h2><div class="mhead">${box('cat-'+f.id,'להציג את התחום',!fieldOff(f.id))}${L.length>1?move(key,f.id,f.name,i,L.length):''}</div>
       ${T.length?`<ul class="mlist">${T.map((t,j)=>row(f,t,j,T.length)).join('')}</ul>`:''}</section>`}).join('')).join('')}`;
    m.querySelectorAll('[data-show]').forEach(c=>c.onchange=()=>{const id=c.dataset.show;before=null;
      save({hide:c.checked?S.hide.filter(x=>x!==id):[...S.hide,id],order:S.order},`[data-show="${CSS.escape(id)}"]`)});
    m.querySelectorAll('[data-mv]').forEach(b=>b.onclick=()=>{if(b.getAttribute('aria-disabled'))return;
      const {id,list:key,mv}=b.dataset,src=key[0]==='#'?groups().find(g=>g[0]===key)[1]:arrange(fields().find(f=>f.id===key).topics,key);
      const ids=src.map(x=>x.id),i=ids.indexOf(id),j=i+ +mv,name=src[i].name;[ids[i],ids[j]]=[ids[j],ids[i]];before=null;
      save({hide:S.hide,order:{...S.order,[key]:ids}},`[data-mv="${mv}"][data-list="${CSS.escape(key)}"][data-id="${CSS.escape(id)}"]`,`${name}: מקום ${j+1} מתוך ${ids.length}`)});
    m.querySelector('#mreset').onclick=()=>{before=S;save(fresh(),'#mundo','התפריט חזר לברירת המחדל')};
    m.querySelector('#mundo').onclick=()=>{const b=before;before=null;save(b,'#mreset','הבחירה שלך הוחזרה')};
    const el=focus&&m.querySelector(focus);if(el)el.focus({preventScroll:true})};
  const save=(d,focus,say)=>{const p=set(d);draw(focus);if(say)document.querySelector('#say').textContent=say;
    /* the reason next to a screen that was hidden just now comes when it is known */
    p.then(()=>{if(!m.isConnected)return;const a=document.activeElement,id=a&&m.contains(a)&&(a.id?'#'+a.id:a.dataset.show?`[data-show="${CSS.escape(a.dataset.show)}"]`:a.dataset.mv?`[data-mv="${a.dataset.mv}"][data-list="${CSS.escape(a.dataset.list)}"][data-id="${CSS.escape(a.dataset.id)}"]`:'');draw(id)})};
  before=null;draw()}

window.MosditMenu=Object.freeze({
  /* a: {fields(): [{id,name,own,topics}] that this user may open, items(): the saved rows, changed(): draw again, toast} */
  async start(a){const g=++gen;app=a;S=fresh();uid=null;hot=new Map();before=null;
    try{if(!LocalFiles.available())return;const u=await Backend.uid(),d=await LocalFiles.getNote(u,NOTE);if(g!==gen)return;uid=u;S=clean(d)}catch(e){}},
  stop(){gen++;app=null;uid=null;S=fresh();hot=new Map();before=null},
  /* read again on every change of screen; true if something changed */
  check,arrange,fieldOff,topicOff,off,hot:id=>hot.has(id),nav,alerts,foot,page
});
})();
