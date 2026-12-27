/* rules.js: the procedures of the Ministry of Education, by subject (#rules).
   No text of a procedure is here: this file is public. The texts are items `info:r-<subject>-NN` of supabase/site-content.sql, built
   outside the repository from a knowledge base, and an item that is not exposed is not sent to a client. They are many, so info.js reads
   only a short list of the subjects, and the texts of a subject are read when it is opened.
     data: {subj, name, cat, at:[the screens it belongs to], n, rules:[{id, t, x, who, for, when, steps, cond, not, form, calc, dl: the date in words,
       by:'YYYY-MM-DD', rep:'y'|'m'|'e', loss, yr, src, u, read: when the source was read, from: not the Ministry itself ('g' another authority,
       'd' one district, 'o' any other), q: the wording is close to the source, warn: the sources disagree (1, or in words)}]}
   Nothing that a user does here is kept, except a date that is added to the tasks. */
(function(){
"use strict";
const FROM={g:'רשות אחרת, לא משרד החינוך',d:'הנחיה של מחוז בלבד',o:'לא ממקור של משרד החינוך'},MANY=60;
const ROLES={owner:['בעלות',/בעל/],manager:['מנהל',/מנהל|גננת/],office:['מזכירות',/מזכיר/],finance:['כספים ושכר',/חשב|שכר|גזבר|רואה/],teacher:['עובד הוראה',/מור[הי]|עובד|מחנ|גננת|מתמח/],parent:['הורים',/הור/],local:['רשות מקומית',/רשות|עירי/]};
const LINES=[['who','מי עושה'],['for','על מי זה חל'],['when','מתי'],['cond','תנאים'],['not','על מי זה לא חל'],['form','טופס או מערכת'],['calc','איך מחשבים'],['dl','מועד'],['loss','מה קורה אם לא'],['yr','לאיזו שנה']];
let P=new Map(),gen=0,sub='',at='',word='',role='',dated=false,every=null;
const list=v=>Array.isArray(v)?v.filter(x=>x!=null):[],obj=v=>!!v&&typeof v==='object'&&!Array.isArray(v),admin=()=>MosditAuth.isAdmin();
const rulesOf=rows=>rows.flatMap(r=>list(r.data&&r.data.rules).filter(obj).map(x=>({...x,subj:r.data.subj,name:r.data.name})));
/* the texts of one subject, or of all of them. Read once */
async function get(s){if(!P.has(s)){const p=Backend.rulesOf(s,admin()).then(rulesOf);P.set(s,p);p.catch(()=>P.delete(s))}return P.get(s)}
const words=w=>w.toLowerCase().split(/\s+/).filter(Boolean),text=r=>[r.t,r.x,r.who,r.for,r.when,r.cond,r.form,r.calc,r.dl,r.name,...list(r.steps)].join(' ').toLowerCase();
const isDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s);
function pick(all,today){const w=words(word),k=ROLES[role];
  const r=all.filter(x=>(!k||k[1].test(String(x.who||'')))&&(!dated||x.dl||isDay(x.by))&&(!w.length||(t=>w.every(i=>t.includes(i)))(text(x))));
  if(!dated)return r;const o=x=>!isDay(x.by)?'9':x.by>=today?'1'+x.by:'5'+x.by;   // what is still ahead, by date. Then what passed, then what has no day
  return r.map((x,i)=>[o(x),i,x]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:a[1]-b[1]).map(x=>x[2])}

async function page(m,t,H){
  const {esc,toast}=H,g=gen,show=MosditLicense.show,today=MosditLicense.todayIL(),alive=()=>g===gen&&m.isConnected;
  m.innerHTML='<h1>נהלי משרד החינוך</h1><p class="note">טוען…</p>';
  await MosditInfo.rules.ready();if(!alive())return;
  if(MosditInfo.rules.want){at=MosditInfo.rules.want;MosditInfo.rules.want='';word='';role='';dated=false;const one=MosditInfo.rules.list().filter(s=>s.at.includes(at));sub=one.length===1?one[0].id:''}
  const taskKey=r=>('r-'+r.id+'-'+r.by).slice(0,80);
  const card=(r,far)=>{const id=esc(r.id),ahead=isDay(r.by)&&r.by>=today,has=ahead&&MosditApp.tasks().some(k=>k.key===taskKey(r)),src=r.u&&/^https:\/\//.test(r.u)?`<a href="${esc(r.u)}" target="_blank" rel="noopener noreferrer">${esc(r.src||'המקור')}</a>`:esc(r.src||'');
    return `<details class="faq" data-r="${id}"><summary>${esc(r.t)}${isDay(r.by)?` <span class="pill ${ahead?'st-pending':''}">${ahead?'עד '+show(r.by):'המועד עבר'}</span>`:''}${FROM[r.from]?` <span class="pill st-pending">${FROM[r.from]}</span>`:''}${r.warn?' <span class="pill st-blocked">יש סתירה</span>':''}</summary>
      ${far?`<p class="note">נושא: ${esc(r.name)}</p>`:''}<p>${esc(r.x)}</p>${r.warn?`<p class="warnline">${typeof r.warn==='string'?esc(r.warn):'במקורות יש סתירה או אי-בהירות בעניין הזה. לפני שפועלים כדאי לבדוק במקור או לשאול את המפקח.'}</p>`:''}
      ${list(r.steps).length?`<ol class="vlist">${list(r.steps).map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`:''}<ul class="vlist">${LINES.filter(([k])=>r[k]).map(([k,n])=>`<li><b>${n}:</b> ${esc(r[k])}</li>`).join('')}</ul>
      ${isDay(r.by)&&!ahead&&r.rep==='y'?'<p class="note">המועד הזה חוזר כל שנה. התאריך של השנה הבאה עוד לא נבדק.</p>':''}
      <p class="note">מקור: ${src}${isDay(r.read)?`, נקרא ב-${show(r.read)}`:''}. ${r.q?'הנוסח קרוב ללשון המקור.':'הנוסח הוא סיכום. לפני שמסתמכים על סכום, אחוז או מועד, פותחים את המקור.'}</p>
      ${ahead?`<div class="row">${has?'<span class="note">במשימות שלי</span>':`<button class="btn g" type="button" data-rt="${id}">הוספה למשימות שלי</button>`}</div>`:''}</details>`};
  const failed=again=>{m.querySelector('#ru-l').innerHTML='<div class="empty" role="alert">הנהלים לא נטענו. <button class="btn g" type="button">ניסיון נוסף</button></div>';m.querySelector('#ru-l button').onclick=again};
  let now='';   // an answer of a subject that was already left is not drawn
  async function fill(s,far){const box=m.querySelector('#ru-l'),me=now=s+'|'+word;if(!P.has(s))box.innerHTML='<p class="note">טוען…</p>';let all;
    try{all=await get(s)}catch(e){if(alive()&&now===me)failed(()=>fill(s,far));return}
    if(!alive()||now!==me||!box.isConnected)return;const r=pick(all,today),R=far?r.slice(0,MANY):r;
    m.querySelector('#ru-c').textContent=r.length===1?'נמצא נוהל אחד':`${r.length} נהלים${R.length<r.length?`, מוצגים ${R.length} הראשונים. כדאי לחפש במילים מדויקות יותר`:''}`;
    box.innerHTML=R.length?`<div class="panel">${R.map(x=>card(x,far)).join('')}</div>`:'<div class="empty">לא נמצאו נהלים.</div>';
    box.onclick=async e=>{const b=e.target.closest('[data-rt]');if(!b)return;b.disabled=true;const x=all.find(i=>i.id===b.dataset.rt);
      if(await MosditApp.putTask({kind:'task',key:taskKey(x),name:String(x.t).slice(0,200),src:'ext',done:false,due:x.by,ts:Date.now()})){toast('נוסף למשימות שלך');if(b.isConnected){const n=document.createElement('span');n.className='note';n.tabIndex=-1;n.textContent='במשימות שלי';b.replaceWith(n);n.focus({preventScroll:true})}}else b.disabled=false}}
  const find=n=>`<label class="f">${n}<input id="ru-q" type="search" maxlength="100" value="${esc(word)}"></label>`,wait=f=>{clearTimeout(every);every=setTimeout(()=>{if(alive())f()},200)};
  function subject(x,focus){
    m.innerHTML=`<h1>${esc(x.name)}</h1><p class="lead">נהלים של משרד החינוך בנושא הזה, עם המקור של כל אחד.</p><div class="row"><button class="btn g" type="button" id="ru-b">לכל הנושאים</button>${x.at.filter(i=>MosditApp.canOpen(i)&&MosditApp.topicName(i)).map(i=>`<a class="btn g" href="#${esc(i)}">${esc(MosditApp.topicName(i))}</a>`).join('')}</div>
      ${admin()?`<div class="row sec"><span class="pill ${x.open?'on':''}">${x.open===x.keys.length?'נחשף ללקוחות':x.open?`נחשף בחלקו: ${x.open} מתוך ${x.keys.length} חלקים`:'פנימי'}</span><button class="btn g" type="button" id="ru-x">${x.open?'הסתרת הנושא מלקוחות':'חשיפת הנושא ללקוחות'}</button></div>`:''}
      <div class="fl sec">${find('חיפוש בנושא')}<label class="f">מי עושה<select id="ru-w"><option value="">כולם</option>${Object.entries(ROLES).map(([k,[n]])=>`<option value="${k}" ${role===k?'selected':''}>${n}</option>`).join('')}</select></label></div>
      <label class="check sec"><input type="checkbox" id="ru-d" ${dated?'checked':''}><span>רק מה שיש לו מועד, לפי התאריך</span></label><p class="note" id="ru-c" role="status"></p><div id="ru-l"></div>`;
    const q=s=>m.querySelector(s),go=()=>fill(x.id);
    q('#ru-b').onclick=()=>{sub='';at='';word='';role='';dated=false;home('#ru-q')};q('#ru-q').oninput=e=>{word=e.target.value;wait(go)};q('#ru-w').onchange=e=>{role=e.target.value;go()};q('#ru-d').onchange=e=>{dated=e.target.checked;go()};
    const b=q('#ru-x');let armed=false;if(b)b.onclick=async()=>{if(!x.open&&!armed){armed=true;b.textContent='לא אומת. ללחוץ שוב לחשיפה';return}
      b.disabled=true;let bad=null;for(const k of x.keys)try{await Backend.contentExpose(k,!x.open)}catch(e){bad=e;break}
      await MosditInfo.rules.load();if(bad)toast(MosditAuth.heb(bad));else toast(x.open?'הנושא הוסתר מלקוחות':'הנושא נחשף ללקוחות');const y=MosditInfo.rules.list().find(i=>i.id===x.id);if(alive()&&sub===x.id&&y)subject(y,'#ru-x')};
    if(focus){const e=q(focus);if(e)e.focus({preventScroll:true})}go()}
  function home(focus){const A=MosditInfo.rules.list(),L=at?A.filter(s=>s.at.includes(at)):A,cats=[...new Set(L.map(s=>s.cat))];
    if(!A.length){m.innerHTML='<h1>נהלי משרד החינוך</h1><div class="empty"><p>עוד אין כאן נהלים. כשנושא יפורסם, הוא יופיע כאן ובמסך שהוא שייך אליו.</p><a class="btn g" href="#info">למרכז המידע</a></div>';return}
    m.innerHTML=`<h1>נהלי משרד החינוך</h1><p class="lead">כללים מתוך חוזרים, נהלים ודפים של המשרד, לפי נושא. לכל כלל כתוב מאיפה הוא, ומתי המקור נקרא.</p>
      ${at?`<p class="note">${MosditApp.topicName(at)?`מוצגים הנושאים של המסך „${esc(MosditApp.topicName(at))}”.`:'מוצגים הנושאים של המסך שממנו הגעת.'}</p><div class="row"><button class="btn g" type="button" id="ru-a">לכל הנושאים</button></div>`:`<div class="fl">${find('חיפוש בכל הנושאים')}</div><p class="note" id="ru-c" role="status"></p><div id="ru-l"></div>`}
      <div id="ru-s">${cats.map(c=>`<section class="sec"><h2>${esc(c)}</h2><ul class="ulist">${L.filter(s=>s.cat===c).map(s=>`<li class="urow"><div class="uinfo"><b>${esc(s.name)}</b><small>${s.n===1?'נוהל אחד':s.n+' נהלים'}</small></div>${admin()?`<div><span class="pill ${s.open?'on':''}">${s.open===s.keys.length?'נחשף ללקוחות':s.open?'נחשף בחלקו':'פנימי'}</span></div>`:''}<div class="uact"><button class="btn g" type="button" data-rs="${esc(s.id)}" aria-label="פתיחה: ${esc(s.name)}">פתיחה</button></div></li>`).join('')}</ul></section>`).join('')}</div>`;
    m.querySelectorAll('[data-rs]').forEach(b=>b.onclick=()=>{sub=b.dataset.rs;word='';open('#ru-b')});
    const a=m.querySelector('#ru-a');if(a)a.onclick=()=>{at='';home('#ru-q')};
    /* one letter would find almost everything, and would read all the subjects for nothing */
    const q=m.querySelector('#ru-q'),look=()=>{const on=word.trim().length>1;m.querySelector('#ru-s').hidden=on;if(on)fill('',true);else{now='';m.querySelector('#ru-l').innerHTML='';m.querySelector('#ru-c').textContent=''}};
    if(q){q.oninput=()=>{word=q.value;wait(look)};if(word)look()}
    if(focus){const e=m.querySelector(focus);if(e)e.focus({preventScroll:true})}}
  function open(focus){const x=MosditInfo.rules.list().find(s=>s.id===sub);if(x){subject(x,focus);window.scrollTo(0,0)}else{sub='';home(focus)}}
  open()}
window.MosditCalcs=window.MosditCalcs||{};window.MosditCalcs.rules=page;
window.MosditRules=Object.freeze({reset(){gen++;clearTimeout(every);P=new Map();sub='';at='';word='';role='';dated=false}});
})();
