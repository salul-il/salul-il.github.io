/* org-school.js: the timetable and the pupils' list that an institution shares on the server, encrypted (M-077, M-052), and a
   teacher's own weekly hours (M-158, first stage).
   The frame, the permissions and the manager's part come from org-vault.js. The timetable is the board of timetable.js and the
   pupils' list is the board of students.js: nothing is calculated here. What was opened and what was not saved yet are in the
   page's memory only. Pupils: no documents, no marks of documents, and nothing about health.
   A teacher gets from the server only their own hours, and the names of their own pupils when a manager allowed it: the rest of the timetable is cut out in supabase/functions/org-vault. */
(function(){
"use strict";
const SHOW=60000,BATCH=200,LIMIT=500;
let W={},P={};   // by institution: a timetable that is open, and a pupils' list that is open for work. Kept between screens until sign-out
const reset=()=>{W={};P={}};
addEventListener('beforeunload',e=>{if([...Object.values(W),...Object.values(P)].some(x=>x.dirty))e.preventDefault()});
const txt=v=>String(v??''),show=d=>txt(d).split('-').reverse().join('/'),iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const filled=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>txt(v).trim()).map(([k,v])=>[k,txt(v).trim()]));
const act=toast=>async(at,fn)=>{const z=at.querySelector('[role=alert]'),bs=[...at.querySelectorAll('button')].filter(b=>!b.disabled);if(z)z.textContent='';bs.forEach(b=>b.disabled=true);
  try{return await fn()}catch(e){if(z)z.textContent=MosditVault.heb(e);else toast(MosditVault.heb(e))}finally{bs.forEach(b=>b.disabled=false)}};
const failed=(box,esc,e)=>{if(box.isConnected)box.innerHTML=`<div class="empty">${esc(MosditVault.heb(e))}</div>`};
/* the bar above work that is saved by a click only */
const bar=(id,extra='')=>`<div class="panel vgap noprint" id="${id}"><div class="row"><button class="btn" type="button" data-b="save">שמירה בשרת</button><button class="btn g" type="button" data-b="undo" data-ask="השינויים שלא נשמרו, ולטעון את מה שבשרת">ביטול השינויים</button>${extra}</div><p class="note" data-b="say" role="status"></p><p role="alert" class="note"></p></div>`;
const barState=(b,dirty)=>{if(!b)return;b.querySelector('[data-b=save]').disabled=b.querySelector('[data-b=undo]').disabled=!dirty;b.querySelector('[data-b=say]').textContent=dirty?'יש שינויים שעוד לא נשמרו בשרת.':'הכול שמור בשרת.'};

/* ---------- the timetable ---------- */
const toRow=v=>({data:filled({name:v.from,to:v.to,lock:v.lock,pub:v.pub?'1':''}),hidden:{vid:v.id,hours:v.hours,...(v.gan?{gan:v.gan}:{}),...(v.std?{std:v.std}:{}),classes:v.classes,staff:v.staff,slots:v.slots,acts:v.acts}});
const toVersion=x=>({...x.hidden,id:x.hidden.vid,from:x.data.name,to:x.data.to,lock:x.data.lock,pub:x.data.pub==='1'});
const json=v=>JSON.stringify(toRow(v));
const blank=v=>!v.staff.length&&!v.classes.length&&!v.acts.length&&!v.std&&!(v.gan&&v.gan.gans.length);
const changed=w=>w.D.versions.filter(v=>{const b=w.base.get(v.id);return b?b.json!==json(v):!blank(v)}),gone=w=>[...w.base.keys()].filter(k=>!w.D.versions.some(v=>v.id===k));

/* the saved timetable of an institution, for the absences (org-work.js). Null when there is none */
async function read(org){const call=(action,o)=>Backend.vaultCall({action,module:'schedule',org,...o}),l=(await call('list')).rows.filter(r=>r.data);if(!l.length)return null;
  const D=window.MosditTimetable.clean({v:1,versions:(await call('open',{ids:l.map(r=>r.id),why:'view'})).rows.map(x=>toVersion({data:l.find(r=>r.id===x.id).data,hidden:x.hidden}))});
  if(D)D.versions.sort((a,b)=>a.from<b.from?-1:1);return D}

async function schedule(m,t,H){const TT=window.MosditTimetable;
  const F=MosditVault.frame('schedule',m,t,H,'מערכת השעות נשמרת מוצפנת בשרת ומשותפת למי שמנהל המוסד הרשה. מי שמורשה כאן רואה את כל העובדים, השעות ואחוזי הגמול. מורה שצריך לראות רק את עצמו מקבל הרשאה ל„המערכת שלי”. לא כותבים כאן מידע רפואי או סיבה להיעדרות.');if(!F)return;
  const {O,box}=F,{esc,toast}=H,$=s=>box.querySelector(s),run=act(toast),call=(action,o)=>Backend.vaultCall({action,module:'schedule',org:O.id,...o});
  const mine=W;   // signed out meanwhile: reset() has put another object there
  if(!W[O.id]||!W[O.id].dirty){
    try{const l=(await call('list')).rows,ids=l.filter(r=>r.data).map(r=>r.id),h=new Map(ids.length?(await call('open',{ids,why:'view'})).rows.map(x=>[x.id,x]):[]);
      const L=l.filter(r=>r.data&&h.has(r.id)).map(r=>({id:r.id,rev:h.get(r.id).rev,v:toVersion({data:r.data,hidden:h.get(r.id).hidden})}));if(L.length<l.length)toast('גרסה אחת או יותר לא נפתחה');
      const D=(L.length&&TT.clean({v:1,versions:L.map(x=>x.v)}))||TT.newData();D.versions.sort((a,b)=>a.from<b.from?-1:1);
      if(mine!==W)return;W[O.id]={D,dirty:false,base:new Map(L.map(x=>[x.v.id,{id:x.id,rev:x.rev,json:json(D.versions.find(v=>v.id===x.v.id))}]))}}
    catch(e){failed(box,esc,e);return}}
  const w=W[O.id];let local=[];
  if(O.can_write)try{const d=TT.clean(await LocalFiles.getNote(await Backend.uid(),'timetable'));local=d?d.versions.filter(v=>!v.draft&&!blank(v)):[]}catch(e){}
  if(mine!==W||!box.isConnected)return;
  const again=()=>{delete W[O.id];return schedule(m,t,H)};
  box.innerHTML=(O.can_write?bar('ob'):'<p class="note">יש לך הרשאת צפייה בלבד.</p>')+'<div id="obd"></div><div id="obi"></div>'+(O.manages?'<div class="sec panel noprint" id="obp"><h2>מורים שרואים את המערכת שלהם</h2><p role="alert" class="note"></p><div id="obl"><p class="note">טוען…</p></div></div>':'')+`<div class="noprint">${MosditVault.boss.html(O,w.base.size,'ויש בו את השעות והגמולים של כל העובדים',esc)}</div>`;
  const state=()=>{w.dirty=changed(w).length>0||gone(w).length>0;barState($('#ob'),w.dirty);if($('#vx'))$('#vx').disabled=!w.base.size};
  const start=()=>TT.board($('#obd'),t,H,{D:w.D,org:true,read:!O.can_write,heb:MosditVault.heb,store(D){w.D=D;state()},
    cards:O.can_write&&MosditVault.can('team',O.id)?async()=>(await Backend.vaultCall({action:'list',module:'team',org:O.id})).rows.filter(r=>r.data).map(r=>({id:r.id,name:r.data.name})):null});
  let B=start();state();
  /* versions of this browser that are not here. A draft of the next year is not copied, and neither are
     links to the staff cards of the browser: a card of the institution has another id */
  function bring(){const el=$('#obi'),L=local.filter(v=>!w.D.versions.some(x=>x.id===v.id||x.from===v.from&&!blank(x)));
    el.innerHTML=L.length?`<div class="sec panel noprint"><h2>העתקה מהדפדפן הזה</h2><p>במסך <a href="#timetable">מערכת שעות ותכנון משרה</a> יש ${L.length===1?'גרסה':L.length+' גרסאות'} שעוד לא כאן. ההעתקה מוסיפה אותן למערכת של ${esc(O.name)}, ומי שהורשה יראה אותן אחרי השמירה.</p><div class="row"><button class="btn g" type="button">העתקה</button></div></div>`:'';
    if(L.length)el.querySelector('button').onclick=()=>{w.D.versions=[...w.D.versions.filter(v=>!blank(v)||w.base.has(v.id)),...JSON.parse(JSON.stringify(L)).map(({inst,amuta,...v})=>({...v,staff:v.staff.map(p=>({...p,card:''}))}))].sort((a,b)=>a.from<b.from?-1:1);w.D.cur=L[L.length-1].id;B=start();state();bring();toast('הועתק. צריך עוד לשמור בשרת')}}
  bring();
  if(O.can_write){
    $('#ob [data-b=undo]').onclick=again;
    /* one version at a time, so that what was saved is known also when a later one is refused. The board waits meanwhile */
    $('#ob [data-b=save]').onclick=()=>run($('#ob'),async()=>{const b=$('#obd');b.inert=true;try{let two=false;
        for(const v of changed(w)){const o=w.base.get(v.id),r=(await call('save',{rows:[{...(o?{id:o.id,rev:o.rev}:{}),...toRow(v)}]})).rows[0];w.base.set(v.id,{id:r.id,rev:r.rev,json:json(v)});two=two||r.same>0}
        for(const k of gone(w)){await Backend.vaultDelete(O.id,'schedule',[w.base.get(k).id],[w.base.get(k).rev]);w.base.delete(k)}
        toast('נשמר בשרת');if(two&&box.isConnected)$('#ob [role=alert]').textContent='שימו לב: יש במוסד עוד גרסה מאותו תאריך. ייתכן שמישהו אחר הוסיף אותה עכשיו.'}finally{b.inert=false}
      if(box.isConnected&&O.manages)people()}).then(()=>{if(box.isConnected)state()})}

  /* who is who: a teacher sees nothing until a manager chooses here which person of the timetable they are */
  async function people(){const el=$('#obl');let L,A;try{[L,A]=await Promise.all([Backend.vaultPeople(O.id),Backend.vaultPupilsAllowed(O.id)])}catch(e){if(el.isConnected)el.innerHTML=`<p class="note">${esc(MosditVault.heb(e))}</p>`;return}
    if(!el.isConnected)return;const names=new Map();w.D.versions.filter(v=>w.base.has(v.id)).forEach(v=>v.staff.forEach(p=>names.set(p.id,p.name)));
    const all=[...names].sort((a,b)=>a[1].localeCompare(b[1],'he'));
    el.innerHTML=!L.length?`<p>עוד אין מורים. ב<a href="#members">אנשי המוסד והרשאות</a> מזמינים מורה כאיש צוות, ונותנים לו הרשאה ל„המערכת שלי” בלבד. אחר כך בוחרים כאן מי הוא במערכת.</p>`
      :`<p>לכל משתמש בוחרים את השם שלו במערכת. הוא יראה רק את השעות של השם הזה, ורק בגרסאות שפורסמו.${A?' סימון בעמודת התלמידים מראה לו גם את שמות התלמידים בכיתות שהוא מלמד היום לפי המערכת, בלי מספר זהות ובלי פרט אחר. שינוי של השם מבטל את הסימון. מי שיכול לערוך את המערכת יכול לשבץ את עצמו בכל כיתה, ולכן מסמנים אותו רק אם מותר לו לראות את כל התלמידים.':''}</p><div class="scroll"><table class="rt"><thead><tr><th>משתמש</th><th>השם במערכת</th>${A?'<th>תלמידים</th>':''}</tr></thead><tbody>${L.map(x=>`<tr><td>${esc(x.name||x.email)}<br><small class="note"><bdi>${esc(x.email)}</bdi></small></td><td><select data-u="${esc(x.user)}" aria-label="השם במערכת של ${esc(x.name||x.email)}"><option value="">לא נבחר, לא רואה כלום</option>${x.person&&!names.has(x.person)?`<option value="${esc(x.person)}" selected>מי שהוסר מהמערכת</option>`:''}${all.map(([k,n])=>`<option value="${esc(k)}" ${k===x.person?'selected':''}>${esc(n||'בלי שם')}</option>`).join('')}</select></td>${A?`<td><label class="check"><input type="checkbox" data-k="${esc(x.user)}" ${A.includes(x.user)?'checked':''} ${x.person?'':'disabled'}> רואה את התלמידים שלו<span class="vh">: ${esc(x.name||x.email)}</span></label></td>`:''}</tr>`).join('')}</tbody></table></div>`;
    who=new Map(L.map(x=>[x.user,x.name||x.email]));
    el.querySelectorAll('[data-u]').forEach(s=>s.onchange=()=>{s.disabled=true;run($('#obp'),async()=>{try{await Backend.vaultPeopleSet(O.id,s.dataset.u,s.value||null);toast(s.value?'נשמר. המורה רואה את השעות של '+names.get(s.value):'נשמר. המורה לא רואה שעות');if(A)await people()}catch(e){await people();throw e}finally{s.disabled=false}})});
    el.querySelectorAll('[data-k]').forEach(k=>k.onchange=()=>{const on=k.checked;run($('#obp'),async()=>{try{await Backend.vaultPupilsAllow(O.id,k.dataset.k,on);toast(on?'נשמר. המורה רואה את התלמידים שלו':'נשמר. המורה לא רואה תלמידים')}catch(e){k.checked=!on;throw e}})})}
  let who=new Map();if(O.manages)people();
  MosditVault.boss.wire(box,O,'schedule',{act:run,toast,esc,name:id=>{const v=w.D.versions.find(v=>(w.base.get(v.id)||{}).id===id);return v?'מ-'+show(v.from):who.get(id)||'נמחק'},title:d=>'גרסה מ-'+show(d.name),dirty:()=>w.dirty,done:again,file:async()=>{const R=(await MosditVault.boss.all(call,toast)),L=TT.clean({v:1,versions:R.map(toVersion)});
    return {what:'מערכת השעות של המוסד',name:'מערכת שעות',table:[['גרסה מתאריך','עד','עובד','יום','שעה','סוג','כיתה','מקצוע או פירוט'],...(L?L.versions:[]).flatMap(v=>{const n=new Map(v.staff.map(p=>[p.id,p.name])),c=new Map(v.classes.map(x=>[x.id,x.name]));return TT.slotsOf(v).map(s=>[show(v.from),show(v.to),n.get(s.s),TT.DAYS[s.d],s.h,TT.TN[s.t],c.get(s.c)||'',s.b]).concat(v.staff.flatMap(p=>TT.clockOf(p).days.map((h,d)=>h&&[show(v.from),show(v.to),p.name,TT.DAYS[d],p.clock[d].a+' עד '+p.clock[d].b,'לפי שעון','',+p.clock[d].r?`הפסקה ${+p.clock[d].r} דקות`:'']).filter(Boolean)),(v.gan?v.gan.gans:[]).map(g=>[show(v.from),show(v.to),'גן: '+g.name,TT.DAYS[g.off],'','היום החופשי של הסייעת הקבועה','','']))})]}}})}

/* ---------- a teacher: their own hours, and the names of their pupils ---------- */
async function myschedule(m,t,H){const TT=window.MosditTimetable;
  const F=MosditVault.frame('myschedule',m,t,H,'השעות שלך במערכת של המוסד. רק מה ששייך לך מגיע לכאן, ולא נשמר במכשיר. לשינוי או לתיקון פונים למוסד.');if(!F)return;
  const {O,box}=F,{esc}=H;let r;try{r=await Backend.vaultCall({action:'mine',org:O.id})}catch(e){failed(box,esc,e);return}
  if(!box.isConnected)return;
  if(!r.linked){box.innerHTML='<div class="empty">המוסד עוד לא קישר את המשתמש שלך לשם במערכת השעות. פונים למנהל המוסד.</div>';return}
  const L=r.rows,now=iso(new Date());if(!L.length){box.innerHTML='<div class="empty">עוד לא פורסמה מערכת שעות.</div>';return}
  box.innerHTML='<div id="mb"></div><div id="mk"></div>';const at=box.querySelector('#mb');myPupils(box.querySelector('#mk'),O,H);
  let i=L.findIndex(v=>v.from<=now&&(!v.to||now<=v.to));if(i<0)i=Math.max(0,L.findIndex(v=>v.from>now));
  const text=s=>[s.t==='front'?s.cls:TT.TN[s.t],s.b].filter(Boolean).join(', ');
  const draw=()=>{const v=L[i],n=k=>v.slots.filter(s=>s.t===k).length,ck=TT.clockOf(v).total,les=!ck||v.slots.length;
    at.innerHTML=`<div class="fl noprint">${L.length>1?`<label class="f">מערכת<select id="mv">${L.map((x,k)=>`<option value="${k}" ${k===i?'selected':''}>מ-${esc(show(x.from))}${x.to?' עד '+esc(show(x.to)):''}</option>`).join('')}</select></label>`:''}</div><div class="ttprint"><h2>המערכת השבועית שלי</h2><p class="note">בתוקף מ-${esc(show(v.from))}${v.to?' עד '+esc(show(v.to)):''}. ${les?`${v.slots.length} שעות בשבוע: ${Object.entries(TT.TN).filter(([k])=>n(k)).map(([k,l])=>n(k)+' '+l).join(', ')||'עוד לא שובצו'}.`:''}</p>
      ${!les?'':TT.gridOf(v.hours,(d,h)=>v.slots.filter(s=>s.d===d&&s.h===h).map(s=>`<div class="k-${s.t}">${esc(text(s))}</div>`).join(''))}${ck?`${les?'<h2>שעות עבודה לפי שעון</h2>':''}${TT.clockWeek([v],esc,x=>H.nf.format(x))}`:''}${v.acts.length?`<h2>פעילות מחוץ לשעות הלימודים</h2><ul class="vlist">${v.acts.map(a=>`<li>${esc(show(a.date))}: ${esc(a.name)}${a.hours?', '+esc(a.hours)+' שעות':''}</li>`).join('')}</ul>`:''}</div><div class="row noprint"><button class="btn g" type="button" id="mp">הדפסה</button></div>`;
    const s=box.querySelector('#mv');if(s)s.onchange=()=>{i=+s.value;draw();box.querySelector('#mv').focus()};
    box.querySelector('#mp').onclick=()=>MosditExport.print('המערכת שלי',1)};
  draw()}
/* opened by a click, because each opening is written in the institution's log. Not printed and not kept */
async function myPupils(el,O,{esc,toast,nf0}){if(!await Backend.vaultPupilsOn(O.id)||!el.isConnected)return;
  const closed=()=>{el.innerHTML='<div class="sec panel noprint"><h2>התלמידים שלי</h2><p>שמות התלמידים בכיתות שלך, לפי המערכת שבתוקף היום. הפתיחה נרשמת ביומן של המוסד.</p><p role="alert" class="note"></p><div class="row"><button class="btn g" type="button">הצגת התלמידים</button></div></div>';
    el.querySelector('button').onclick=()=>act(toast)(el,async()=>{const r=await Backend.vaultCall({action:'mine_pupils',org:O.id});if(!el.isConnected)return;
      el.innerHTML=`<div class="sec panel noprint"><h2 tabindex="-1">התלמידים שלי</h2>${r.broken?`<p class="note">${nf0.format(r.broken)} רישומים במצבת לא נפתחו, ולכן ייתכן שחסר תלמיד.</p>`:''}${r.classes.map(c=>`<h3>${esc(c.name)}${c.pupils.length?', '+nf0.format(c.pupils.length)+' תלמידים':''}</h3>${c.pupils.length?`<ol>${c.pupils.map(n=>`<li>${esc(n)}</li>`).join('')}</ol>`:'<p class="note">לא נמצאו תלמידים. ייתכן ששם הכיתה במצבת שונה מהשם במערכת השעות. פונים למוסד.</p>'}`).join('')||'<p class="note">אין כיתה שמשובצת לך היום, או שעוד אין מצבת לשנה הזו.</p>'}<div class="row"><button class="btn g" type="button">הסתרה</button></div></div>`;
      el.querySelector('h2').focus();el.querySelector('button').onclick=()=>{closed();el.querySelector('button').focus()}})};
  closed()}

/* ---------- the pupils' list ---------- */
const pupilRow=(s,year)=>({data:filled({name:s.name,year,g:s.g||'',p:s.p,raw:s.raw,track:s.track,from:s.from,to:s.to}),hidden:filled({id:s.id,birth:s.birth})});
const toPupil=(id,d,h)=>({key:id,id:txt(h.id),name:txt(d.name),g:+d.g||0,p:txt(d.p),raw:txt(d.raw),track:txt(d.track),birth:txt(h.birth),from:txt(d.from),to:txt(d.to),docs:{}});

function pupils(m,t,H){const ST=window.MosditStudents,HEB=MosditCohort.HEB;
  const F=MosditVault.frame('pupils',m,t,H,'המצבת נשמרת מוצפנת בשרת ומשותפת למי שמנהל המוסד הרשה. מספר זהות ותאריך לידה מוצגים רק בלחיצה או בפתיחה לעבודה, וכל הצגה נרשמת ביומן של המוסד. לא נשמרים כאן מסמכים, סימוני הצהרת בריאות, אבחונים או מידע רפואי.');if(!F)return;
  const {O,box}=F,{esc,toast,nf0}=H,$=s=>box.querySelector(s),run=act(toast),call=(action,o)=>Backend.vaultCall({action,module:'pupils',org:O.id,...o});
  const cls=d=>ST.label(+d.g||0,d.p)||d.raw||'בלי כיתה';
  let rows=[],year=MosditScope.schoolYear()||MosditCohort.schoolYear(new Date()),q='',c='',turn=0;
  const again=()=>{delete P[O.id];return refresh(true)};
  async function read(){const r=(await call('list')).rows;return r.map(x=>x.data?x:{...x,data:{name:'רישום פגום',last:{}},broken:true}).sort((a,b)=>(+a.data.g||99)-(+b.data.g||99)||(+a.data.p||0)-(+b.data.p||0)||txt(a.data.name).localeCompare(txt(b.data.name),'he'))}
  async function refresh(keep){const me=++turn;if(P[O.id])return work();
    try{const r=await read();if(me!==turn||!box.isConnected)return;rows=r}catch(e){if(me===turn)failed(box,esc,e);return}
    const ys=[...new Set(rows.map(r=>+r.data.year).filter(Boolean))];if(!keep&&ys.length&&!ys.includes(year))year=Math.max(...ys);list()}

  /* names and classes, with the last digits of the identity number */
  function list(){const L=rows.filter(r=>r.broken||+r.data.year===year),now=MosditCohort.schoolYear(new Date()),ys=[...new Set([now,year,...rows.map(r=>+r.data.year).filter(Boolean)])].filter(y=>HEB[y]).sort(),K=[...new Set(L.map(r=>cls(r.data)))],from=O.can_write?ST.list().length:0;if(!K.includes(c))c='';
    box.innerHTML=`<div class="calc"><div class="panel"><div class="fl"><label class="f">שנת לימודים<select id="py">${ys.map(y=>`<option value="${y}" ${y===year?'selected':''}>${HEB[y]}</option>`).join('')}</select></label><label class="f">כיתה<select id="pk"><option value="">כל הכיתות</option>${K.map(k=>`<option ${k===c?'selected':''}>${esc(k)}</option>`).join('')}</select></label><label class="f">חיפוש לפי שם או ארבע ספרות אחרונות<input id="pq" type="search" value="${esc(q)}" autocomplete="off"></label></div></div>
      <div class="res"><div class="lab">תלמידים במצבת של ${HEB[year]||year}</div><div class="big">${nf0.format(L.length)}</div><dl><dt>כיתות</dt><dd>${K.length}</dd></dl></div></div>
     <div class="sec panel" id="po"><h2>${O.can_write?'עבודה על המצבת':'בדיקות על המצבת'}</h2><p>${O.can_write?'הוספה, עריכה, קליטה מאקסל, בדיקת מספרי זהות, השוואה לתקצוב והכנה לדיווח.':'בדיקת מספרי זהות, השוואה לתקצוב והכנה לדיווח.'} הפתיחה מציגה את מספרי הזהות של כל התלמידים בשנה הזו, ונרשמת ביומן.</p><p role="alert" class="note"></p><div class="row"><button class="btn" type="button" id="pw">פתיחת המצבת של ${HEB[year]||year}</button>${from?`<button class="btn g" type="button" id="pb">פתיחה והוספת ${nf0.format(from)} תלמידים מהדפדפן</button>`:''}</div>${from?`<p class="note">הרשימה שפתוחה במסך <a href="#students">מצבת תלמידים ותקצוב</a>. סימוני המסמכים לא עוברים, ונשארים רק בקובץ המוצפן.</p>`:''}</div>
     <div class="sec"><h2>הרשימה</h2><ul class="hist" id="pl"></ul></div>`+MosditVault.boss.html(O,rows.length,'ויש בו מספרי זהות ותאריכי לידה של תלמידים',esc);
    const paint=()=>{const s=q.trim(),V=L.filter(r=>(!c||cls(r.data)===c)&&(!s||txt(r.data.name).includes(s)||(r.data.last||{}).id===s));
      MosditExport.fill($('#pl'),V,LIMIT,r=>{const d=r.data,n=esc(d.name),l=(d.last||{}).id;return `<li><div class="t"><b>${n}</b><small>${r.broken?'אי אפשר לפתוח אותו':[esc(cls(d)),l===undefined?'חסר מספר זהות':`מזהה <bdi>••••${esc(l)}</bdi>`,d.track&&'מסלול '+esc(d.track),d.from&&'כניסה '+esc(show(d.from)),d.to&&'עזיבה '+esc(show(d.to))].filter(Boolean).join(' · ')}</small><div data-open-at role="status"></div></div>${r.broken?'':`<button class="btn g" type="button" data-a="view" data-id="${esc(r.id)}" aria-label="הצגה: ${n}">הצגה</button>`}${O.can_write?`<button class="btn g" type="button" data-a="del" data-id="${esc(r.id)}" data-ask="${n}" aria-label="מחיקה: ${n}">מחיקה</button>`:''}</li>`},`<li>${L.length?'לא נמצא.':'עוד אין תלמידים בשנה הזו.'}</li>`);
      if(V.length>LIMIT)$('#pl').insertAdjacentHTML('beforeend',`<li data-short>מוצגים ${LIMIT} הראשונים מתוך ${nf0.format(V.length)}. בוחרים כיתה כדי לראות את השאר.</li>`)};
    paint();$('#py').onchange=e=>{year=+e.target.value;list();$('#py').focus()};$('#pk').onchange=e=>{c=e.target.value;paint()};$('#pq').oninput=e=>{q=e.target.value;paint()};
    $('#pl').onclick=e=>{const b=e.target.closest('[data-a]');if(!b)return;const li=b.closest('li'),id=b.dataset.id,at=li.querySelector('[data-open-at]');
      if(b.dataset.a==='del')return run(li,async()=>{await Backend.vaultDelete(O.id,'pupils',[id],[rows.find(r=>r.id===id).rev]);toast('הועבר לסל המחזור');await refresh(true)});
      if(at.innerHTML){at.innerHTML='';return}
      run(li,async()=>{const [x]=(await call('open',{ids:[id],why:'view'})).rows;if(!at.isConnected)return;if(!x)throw new Error('changed meanwhile');const h=x.hidden;
        at.innerHTML=`<dl class="vdl">${[h.id&&`<dt>מספר זהות או דרכון</dt><dd><bdi>${esc(h.id)}</bdi>${MosditValidate.badge('person',h.id)}</dd>`,h.birth&&`<dt>תאריך לידה</dt><dd><bdi>${esc(show(h.birth))}</bdi></dd>`].filter(Boolean).join('')||'<dt>אין פרטים נוספים</dt><dd></dd>'}</dl>`;setTimeout(()=>{if(at.isConnected)at.innerHTML=''},SHOW)})};
    $('#pw').onclick=()=>run($('#po'),()=>begin([]));if($('#pb'))$('#pb').onclick=()=>run($('#po'),()=>begin(ST.list()));
    MosditVault.boss.wire(box,O,'pupils',{act:run,toast,esc,name:id=>(rows.find(r=>r.id===id)||{data:{name:'תלמיד שנמחק'}}).data.name,done:again,file:async()=>{const X=(await MosditVault.boss.all(call,toast));
      return {what:'מצבת התלמידים של המוסד',name:'מצבת תלמידים',table:[['שנת לימודים','מספר זהות','שם','כיתה','מסלול','תאריך לידה','תאריך כניסה','תאריך עזיבה'],...X.map(({data:d,hidden:h})=>[HEB[d.year]||d.year,h.id,d.name,cls(d),d.track,show(h.birth),show(d.from),show(d.to)].map(txt))]}}})}

  /* opens one year for work, in the page's memory. add: pupils of this browser's list */
  async function begin(add){const y=year,mine=P,L=rows.filter(r=>!r.broken&&+r.data.year===y),h=new Map(L.length?(await call('open',{ids:L.map(r=>r.id),why:O.can_write?'edit':'view'})).rows.map(x=>[x.id,x]):[]);
    if(mine!==P||!box.isConnected)return;const S=ST.fresh(),base=new Map();S.year=y;
    for(const r of L){const x=h.get(r.id);if(!x)continue;if(x.rev!==r.rev)throw new Error('changed meanwhile');const s=toPupil(r.id,r.data,x.hidden);S.list.push(s);base.set(r.id,{rev:x.rev,json:JSON.stringify(pupilRow(s,y))})}
    let n=null;if(add.length)n=ST.merge(S.list,add.map(s=>({...s,docs:{}})));
    P[O.id]={S,base,dirty:!!n&&n.nw+n.up>0};work();if(n)toast(`נוספו ${n.nw}, עודכנו ${n.up}. צריך עוד לשמור בשרת`)}

  function work(){const w=P[O.id],y=w.S.year,close=()=>{delete P[O.id];year=y;refresh(true)};
    box.innerHTML=(O.can_write?bar('ob','<button class="btn g" type="button" data-b="close">סגירת המצבת</button>'):'<div class="panel vgap"><p>יש לך הרשאת צפייה בלבד. מה שמשנים כאן לא נשמר.</p><div class="row"><button class="btn g" type="button" data-b="close">סגירת המצבת</button></div></div>')+'<div id="obd"></div>';
    const state=()=>{barState($('#ob'),w.dirty);if(O.can_write)$('[data-b=close]').disabled=w.dirty};
    const rowsOf=async(L,yr,each)=>{let same=0;for(let k=0;k<L.length;k+=BATCH){const some=L.slice(k,k+BATCH),out=(await call('save',{rows:some.map(s=>{const o=w.base.get(s.key);return {...(o&&yr===y?{id:s.key,rev:o.rev}:{}),...pupilRow(s,yr)}})})).rows;out.forEach((r,i)=>{if(r.same)same++;each(some[i],r)})}return same};
    const board=()=>ST.board($('#obd'),t,H,{S:w.S,org:true,head:`<h2>המצבת של ${HEB[y]||y}, ${esc(O.name)}</h2>`,touch(){w.dirty=O.can_write;state()},
      /* the list of the next year is saved at once, as new pupils of that year. This year does not change */
      next:O.can_write?async(y2,L)=>{if(w.dirty)return 'קודם שומרים בשרת את השינויים בשנה הזו.';if(L.some(s=>!s.name))return 'יש תלמידים בלי שם. קודם משלימים במצבת.';const made=[];
        try{if((await read()).some(r=>+r.data.year===y2))return `כבר יש במוסד מצבת של ${HEB[y2]}. פותחים אותה מהרשימה.`;await rowsOf(L,y2,(s,r)=>made.push(r.id));return `המצבת של ${HEB[y2]} נשמרה, ${made.length} תלמידים. סוגרים את המצבת הזו ובוחרים את השנה החדשה.`}
        catch(e){let left=made.length;try{for(let k=0;k<made.length;k+=BATCH){const some=made.slice(k,k+BATCH);await Backend.vaultDelete(O.id,'pupils',some);left-=some.length}}catch(er){}   // half a year is not left behind
          return MosditVault.heb(e)+(left?` ${left} תלמידים כבר נשמרו ל${HEB[y2]}. מוחקים אותם ברשימה לפני שמנסים שוב.`:' דבר לא נשמר.')}}:null});
    board();state();$('[data-b=close]').onclick=close;if(!O.can_write)return;
    $('#ob [data-b=undo]').onclick=()=>{year=y;again()};
    $('#ob [data-b=save]').onclick=()=>run($('#ob'),async()=>{const S=w.S,no=S.list.filter(s=>!s.name).length;if(no){$('#ob [role=alert]').textContent=`ל-${no} תלמידים חסר שם. בלי שם אי אפשר לשמור.`;return}
      const el=$('#obd');el.inert=true;try{
        const L=S.list.filter(s=>{const o=w.base.get(s.key);return !o||o.json!==JSON.stringify(pupilRow(s,y))}),same=await rowsOf(L,y,(s,r)=>{s.key=r.id;w.base.set(r.id,{rev:r.rev,json:JSON.stringify(pupilRow(s,y))})});
        const off=[...w.base.keys()].filter(k=>!S.list.some(s=>s.key===k));for(let k=0;k<off.length;k+=BATCH){const some=off.slice(k,k+BATCH);await Backend.vaultDelete(O.id,'pupils',some,some.map(x=>w.base.get(x).rev));some.forEach(x=>w.base.delete(x))}
        w.dirty=false;toast('נשמר בשרת');if(same&&box.isConnected)$('#ob [role=alert]').textContent='שימו לב: יש מספר זהות שמופיע פעמיים בשנה הזו. ייתכן שמישהו אחר הוסיף את אותו תלמיד.'}
      finally{el.inert=false;if(box.isConnected)board()}}).then(()=>{if(box.isConnected&&P[O.id]===w)state()})}
  refresh()}

Object.assign(window.MosditCalcs,{schedule,myschedule,pupils});
window.MosditOrgSchool=Object.freeze({reset,read,toRow,toVersion,act,bar,barState,failed});
})();
