/* docs.js: documents with expiry dates, licensing documents, the readiness meter and the owner's view of all institutions.
   The server keeps one row per institution (kind 'docs'): its code, name and list type, and for each document its type,
   status and expiry date. The files themselves stay in this browser (LocalFiles) and are never sent. A chosen file can be
   read here (docread.js) to suggest its type and expiry date; nothing is written until the user approves.
   Everything on screen is computed from that row; nothing computed is stored.
   An institution whose people share its list (shared.js, MosditShared.docs) has that row in org_items instead, and there every
   person with permission sees and marks the same list. A list that was in the personal file moves there only when asked. */
(function(){
"use strict";
const SOON=30,LOW=60,L=window.MOSDIT_LICENSING;
const ST={'':'לא סומן',have:'יש',missing:'חסר',na:'לא רלוונטי'};
const MAIL={off:'בלי מייל',alert:'רק לפני שמסמך פג (חודש, שבוע, ואחרי שפג)',day:'סיכום פעם ביום (לא בשבת)',week:'סיכום פעם בשבוע, ביום ראשון',month:'סיכום פעם בחודש'};
const VIEW={ok:['בתוקף','on'],soon:['פג בקרוב','st-pending'],expired:['פג','st-blocked'],missing:['חסר','st-blocked'],unset:['לא סומן','st-pending'],nodate:['חסר תאריך','st-pending'],na:['לא רלוונטי',''],skip:['לא נספר','']};
const LEVEL={green:['ירוק','on'],yellow:['צהוב','st-pending'],red:['אדום','st-blocked'],none:['עוד לא מולא','']};
const Lic=()=>window.MosditLicense,show=d=>Lic().show(d);
const typeOf=r=>r&&Object.hasOwn(L.TYPES,r.type)?L.TYPES[r.type]:L.TYPES.other;
const docsOf=r=>typeOf(r).docs.concat(Object.entries(r&&r.own||{}).map(([id,name])=>({id,name,own:true})));
const nextAug=t=>{const y=+t.slice(0,4);return (t<=y+'-08-31'?y:y+1)+'-08-31'};

/* Pure: a row and today's date (yyyy-mm-dd) in, everything the screens show out. */
function evaluate(r,today){
  const lim=Lic().addDays(today,SOON),marks=r&&r.docs||{};
  const rows=docsOf(r).map(d=>{const m=marks[d.id]||{},s=m.s||'',x=m.x||'';
    const st=s==='na'||s==='missing'?s:s==='have'?(!x?(d.exp?'nodate':'ok'):x<today?'expired':x<=lim?'soon':'ok'):d.must?'unset':'skip';
    return {...d,s,x,st}});
  const counted=rows.filter(d=>d.st!=='na'&&d.st!=='skip'),good=counted.filter(d=>d.st==='ok'||d.st==='soon');
  const is=k=>counted.filter(d=>d.st===k),started=rows.some(d=>d.s);
  const score=counted.length&&started?Math.floor(good.length/counted.length*100):null;
  const level=score===null?'none':counted.some(d=>d.must&&d.st==='expired')||score<LOW?'red':score===100&&!is('soon').length?'green':'yellow';
  const next=good.map(d=>d.x).filter(Boolean).sort()[0]||'';
  return {rows,counted,good,score,level,next,expired:is('expired'),soon:is('soon'),missing:is('missing'),unset:is('unset'),nodate:is('nodate'),na:rows.filter(d=>d.must&&d.st==='na'),notes:notes(r,rows,today)}}
/* Checks of the dates against the procedure of this kind of institution. */
function notes(r,rows,today){
  const t=typeOf(r),up=nextAug(today),y=up.slice(0,4),out=[],by=id=>rows.find(d=>d.id===id)||{},src=t.src&&L.SRC[t.src];
  const lic=by('license'),use=by('use');
  /* The next application is for the school year after the coming 31 August (a deadline that has passed moves to the year after). */
  if(src){const a=today.slice(5)<=t.apply?+today.slice(0,4):+today.slice(0,4)+1;
    if(a+1>src.ends)out.push(`הרשימה לפי הנוהל לשנת הלימודים ${src.ends-1}/${src.ends}, האחרון שנמצא. לפני הגשת בקשה לשנה שאחריה יש לבדוק אם פורסם נוהל חדש.`)}
  if(t.yearly&&lic.s==='have'&&lic.x){const by1=y+'-'+t.apply,by2=y+'-'+t.yearly,end=lic.x<today?'הסתיים':'מסתיים';
    if(lic.x<=up)out.push(today<=by1?`הרישיון ${end} ב-${show(lic.x)}. לפי הנוהל מגישים בקשה לחידוש עד ${show(by1)}.`:`הרישיון ${end} ב-${show(lic.x)}, והמועד להגשת הבקשה לפי הנוהל (${show(by1)}) עבר.`);
    else if(today<=by2)out.push(`גם כשהרישיון בתוקף, מגישים עד ${show(by2)} אישור בטיחות שנתי, טופס התחייבות ואישור שימוש כדין.`)}
  if(!t.yearly&&t.apply){const a=(today.slice(5)<=t.apply?+today.slice(0,4):+today.slice(0,4)+1)+'-'+t.apply;out.push(`לפי הנוהל, הבקשה וכל הצרופות נסרקות עד ${show(a)}. בקשה שחסר בה מסמך נדחית.`)}
  if(src&&use.s==='have'&&use.x&&use.x>=today&&use.x<up)out.push(`הוכחת השימוש במבנה מסתיימת ב-${show(use.x)}, לפני סוף שנת הלימודים. הנוהל דורש חוזה עד 31.8.`);
  rows.filter(d=>d.s==='have'&&d.x>Lic().addDays(today,3650)).forEach(d=>out.push(`${d.name}: התאריך ${show(d.x)} רחוק מעשר שנים. כדאי לבדוק שהוא נכון.`));
  return out}

/* ---------- saved rows ---------- */
let H=null;
const all=()=>H?H.items('docs'):[],mine=()=>H?H.own('docs'):[],Sh=()=>MosditShared.docs; // mine: the personal file only
const recs=()=>all().filter(x=>x.inst);
const prefs=()=>mine().find(x=>x.key==='docs-mail')||{};
/* The institutions in the license, and whatever was saved. The admin has no license, so adds institutions by hand. */
function insts(){
  const p=MosditAuth.profile()||{},list=(MosditAuth.isAdmin()?[]:p.institutions||[]).map(i=>({inst:i.code,name:i.name,amuta:String(i.amuta||''),owner:i.amuta_name||''}));
  recs().forEach(r=>{if(!list.some(i=>i.inst===r.inst))list.push({inst:r.inst,name:r.name})});
  const O=Sh().orgs('institution').filter(o=>o.no);O.forEach(o=>{if(!list.some(i=>i.inst===o.no))list.push({inst:o.no,name:o.name})});
  /* org: the list on the screen is the shared one. ro: only to look at. old: the personal list, which the shared one replaced */
  return list.map(i=>{const rec=recs().find(r=>r.inst===i.inst),own=mine().find(r=>r.inst===i.inst),o=O.find(x=>x.no===i.inst),org=!!o&&(!!rec&&!!rec.org||!own);
    return {...i,name:i.name||'מוסד '+i.inst,rec,o,org,ro:org&&!o.can,old:org?own:null}})}
/* Edits are saved one after the other, each on top of the previous one. One that still waited when the user signed out is not saved for the next user. */
let line=Promise.resolve(),cur='';
function save(i,change){const make=()=>{const old=recs().find(r=>r.inst===i.inst)||{kind:'docs',key:'docs-'+i.inst,topic:'docs',inst:i.inst,name:i.name,type:'school',docs:{},own:{}};
    const r={...old,docs:{...old.docs},own:{...old.own},ts:Date.now()};change(r);return r},me=MosditShared.visit(),run=async()=>me!==MosditShared.visit()?false:i.org?MosditOrgSave.doc(i.o.id,change):H.put(make(),make);
  return line=line.then(run,run)}
/* The personal list into the shared one: only what is not marked there yet. L: what was added, D: what is different and stays as it is */
function merge(r,p){const L0=window.MOSDIT_LICENSING,L=[],D=[],names=Object.fromEntries(Object.values(L0.TYPES).flatMap(t=>t.docs).concat(docsOf(p)).map(d=>[d.id,d.name])),as=x=>ST[x.s]+(x.x?' עד '+show(x.x):'');
  Object.entries(p.own||{}).forEach(([id,n])=>{if(!Object.values(r.own).includes(n)&&!r.own[id]){r.own[id]=n;if(!(p.docs||{})[id])L.push(n)}});
  Object.entries(p.docs||{}).forEach(([id,m])=>{if(!m||!m.s)return;const n=(p.own||{})[id],to=n?(Object.entries(r.own).find(e=>e[1]===n)||[id])[0]:id,had=r.docs[to],name=n||names[id]||id;
    if(!had){r.docs[to]={s:m.s,x:m.x||''};L.push(name)}else if(had.s!==m.s||(had.x||'')!==(m.x||''))D.push(`${name}: אצלך ${as(m)}, ברשימת המוסד ${as(had)}`)});
  return {L,D}}
const copyOf=r=>({type:r&&r.type||'school',docs:{...(r&&r.docs)},own:{...(r&&r.own)}});
function moveHtml(i){const esc=H.esc,two=i.o&&i.o.twice?'<p class="note">יש עוד גוף במערכת עם אותו סמל מוסד, והרשימה שלו לא מוצגת כאן. פנו למנהל המערכת.</p>':'';
  if(i.org)return `<p class="note">הרשימה משותפת לאנשי המוסד: כל מי שהורשה רואה אותה${i.ro?'. ההרשאה שלך היא לצפייה בלבד.':', וכל סימון כאן מתעדכן אצל כולם.'}</p>`+two+oldHtml(i);
  return i.o&&i.o.can&&i.rec?`<div class="panel sec" id="mv"><h2>רשימה משותפת לאנשי המוסד</h2><p>הרשימה הזו שמורה רק בתיק האישי שלך, ואנשים אחרים במוסד לא רואים אותה. בהעברה עולים סוג, סטטוס ותאריך בלבד. הקבצים נשארים בדפדפן.</p><div class="row"><button class="btn" type="button" id="mvg">העברה לרשימה של המוסד</button></div></div>`+two:two}
function oldHtml(i){if(!i.old)return '';const esc=H.esc,{L,D}=merge(copyOf(i.rec),i.old);
  return `<div class="panel sec" id="mv"><h2>הרשימה הקודמת שלך</h2><p>בתיק האישי שלך נשארה רשימה של המוסד הזה. מוצגת כאן הרשימה המשותפת.</p>
   ${L.length?`<p>לא סומנו ברשימת המוסד: ${esc(L.join(', '))}.</p>`:''}${D.length?`<p>סומנו אחרת, ולא ישתנו מכאן:</p><ul class="vlist">${D.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`:''}${L.length||D.length?'':'<p>הכול כבר נמצא ברשימת המוסד.</p>'}
   <div class="row">${L.length&&!i.ro?'<button class="btn" type="button" id="mvg">הוספת מה שחסר לרשימת המוסד</button>':''}<button class="btn g" type="button" id="mvd" data-ask="הרשימה הקודמת של ${esc(i.name)}, מהתיק האישי שלך בלבד">מחיקת הרשימה הקודמת</button></div></div>`}
function bindMove(box,i,redraw){const g=box.querySelector('#mvg'),d=box.querySelector('#mvd'),p=i.old||i.rec;
  if(g)g.onclick=async()=>{g.disabled=true;await line;const now=mine().find(r=>r.inst===i.inst)||p,first=!Sh().saved(i.o.id);
    if(await MosditOrgSave.doc(i.o.id,r=>{if(first&&!Sh().saved(i.o.id))r.type=now.type||r.type;merge(r,now)}))H.toast('הרשימה עודכנה אצל כל אנשי המוסד');redraw('#di')};
  if(d)d.onclick=async()=>{if(await H.del('docs-'+i.inst)!==false)H.toast('הרשימה הקודמת נמחקה מהתיק האישי');redraw('#di')}}

/* ---------- files on this device ---------- */
const ftype=(inst,id)=>'docs:'+inst+':'+id;
let uid='',files=[];
async function loadFiles(){files=[];const F=window.LocalFiles;if(!F||!F.available())return;
  try{uid=await Backend.uid();files=(await F.list(uid)).filter(f=>String(f.type).startsWith('docs:'))}catch(e){uid=''}}

async function dropFiles(which){for(const f of files.filter(which))await LocalFiles.del(uid,f.id);await loadFiles()}

/* ---------- screens ---------- */
const pill=([t,c])=>`<span class="pill ${c}">${t}</span>`;
const srcLink=(d,esc)=>{const s=L.SRC[d.src];return s?`<a href="${esc(s.url)}" target="_blank" rel="noopener">הנוהל</a>, סעיף ${esc(d.sec)}`:d.own?'מסמך שהוספתם':'לא מנוהל הרישוי, לא אומת מול מקור רשמי'};
const TABS=[['docs','מסמכים ותוקף'],['ready','מד מוכנות'],['all','כל המוסדות'],['amuta','תיק עמותה']];
let tab='docs';

async function page(m,t,h){
  H=h;const esc=H.esc;m.innerHTML=H.topicHead(t)+'<p class="note">טוען…</p>';
  /* without the shared lists the personal one would open in their place, and marks would go to the wrong list */
  try{await line;await Promise.all([loadFiles(),Sh().load().then(()=>Sh().open())])}catch(e){if(m.isConnected){m.innerHTML=H.topicHead(t)+'<div class="empty"><p role="alert">הרשימות לא נטענו. בדקו את החיבור.</p><button class="btn g" type="button" id="dag">ניסיון נוסף</button></div>';m.querySelector('#dag').onclick=()=>page(m,t,h)}return}
  if(!m.isConnected)return;
  if(insts().some(i=>i.inst===MosditScope.inst()))cur=MosditScope.inst();
  const draw=focus=>{const L0=insts();if(!L0.some(i=>i.inst===cur))cur=L0[0]?L0[0].inst:'';
    m.innerHTML=H.topicHead(t)+`<div class="seg btabs" role="group" aria-label="חלקי המסך">${TABS.map(([k,n])=>`<button type="button" data-dt="${k}" aria-pressed="${k===tab}">${n}</button>`).join('')}</div>
     ${L0.length&&tab!=='all'&&tab!=='amuta'?`<div class="panel"><div class="fl"><label class="f">מוסד<select id="di">${L0.map(i=>`<option value="${esc(i.inst)}" ${i.inst===cur?'selected':''}>${esc(i.name)} (${esc(i.inst)})</option>`).join('')}</select></label>
      <label class="f">רשימת המסמכים<select id="dy" ${L0.find(i=>i.inst===cur).ro?'disabled':''}>${Object.entries(L.TYPES).map(([k,y])=>`<option value="${k}" ${k===((L0.find(i=>i.inst===cur).rec||{}).type||'school')?'selected':''}>${esc(y.name)}</option>`).join('')}</select></label></div></div>`:''}
     ${MosditMembers.need2fa()?'<p class="note sec">הרשימות שמשותפות במוסד נפתחות לך אחרי כניסה עם אימות דו-שלבי. <a href="#account">הפעלת אימות דו-שלבי</a></p>':''}<div class="sec" id="db"></div>`;
    m.querySelectorAll('[data-dt]').forEach(b=>b.onclick=()=>{tab=b.dataset.dt;draw(`[data-dt="${tab}"]`)});
    const di=m.querySelector('#di');if(di)di.onchange=()=>{cur=di.value;draw('#di')};
    const dy=m.querySelector('#dy');if(dy)dy.onchange=async()=>{const v=dy.value;await save(L0.find(i=>i.inst===cur),r=>{r.type=v});draw('#dy')};
    const box=m.querySelector('#db'),i=L0.find(x=>x.inst===cur);
    if(tab==='amuta')MosditAmuta.page(box,H);else if(tab==='all')network(box,draw);else if(!i)empty(box,draw);else if(tab==='ready')meter(box,i);else list(box,i,draw);
    const f=focus&&m.querySelector(focus);if(f)f.focus({preventScroll:true})};
  draw()}

const addForm=()=>MosditAuth.isAdmin()?`<form class="panel sec" id="da" novalidate><h2>הוספת מוסד</h2><div class="fl"><label class="f">סמל מוסד<input id="dac" inputmode="numeric" maxlength="9" dir="ltr"></label><label class="f">שם המוסד<input id="dan" maxlength="120"></label></div><div class="row"><button class="btn" type="submit">הוספה</button></div></form>`:'';
function bindAdd(box,draw){const f=box.querySelector('#da');if(!f)return;
  f.onsubmit=async e=>{e.preventDefault();const code=box.querySelector('#dac').value.trim().replace(/^0+/,''),name=box.querySelector('#dan').value.trim();
    if(!/^\d{1,9}$/.test(code))return H.toast('סמל המוסד צריך להיות מספר, עד 9 ספרות.');
    if(!name)return H.toast('מלאו את שם המוסד.');
    if(insts().some(i=>i.inst===code))return H.toast('המוסד הזה כבר ברשימה.');
    if(await save({inst:code,name},()=>{})){cur=code;tab='docs';draw('#di')}}}
function empty(box,draw){const no=Sh().orgs('institution').filter(o=>!o.no).map(o=>o.name);box.innerHTML='<div class="empty">'+(no.length?`חסר סמל מוסד: ${H.esc(no.join(', '))}. מנהל המוסד משלים אותו במסך „אנשי המוסד והרשאות”, ואז נפתחת הרשימה.`:'עוד אין מוסדות. '+(MosditAuth.isAdmin()?'הוסיפו מוסד כדי להתחיל.':'מוסיפים מוסד בעמוד <a href="#license">הרישיון והמוסדות שלי</a>.'))+'</div>'+addForm();bindAdd(box,draw)}

/* ---------- what the documents say (docread.js), against the institution, the open registry and each other ---------- */
/* What was read in this visit: institution -> document -> its facts. In the memory of the page only: never saved and never sent.
   To the registry (data.gov.il) go the code of the institution and the number of its association as they are saved here, and nothing of the file. */
let seen=new Map(),regs=new Map();
const readOf=i=>seen.get(i.inst)||new Map();
const WHAT={code:'סמל מוסד',name:'שם המוסד',owner:'עמותה או חברה',addr:'כתובת',plot:'גוש וחלקה',bad:'ליקויים',audit:'מועד המבדק'},COLS=['code','name','owner','addr'];
const SAY={ok:['תואם','on'],diff:['שונה','st-blocked'],ask:['לבדוק','st-pending'],none:['לא נמצא','']};
async function registry(i){if(regs.has(i.inst))return;const R=window.MosditRegistry,mark=regs,v={};if(!R||window.MosditDemo&&MosditDemo.on)return;
  await Promise.all([/^\d{4,9}$/.test(i.inst)&&R.schools([i.inst]).then(m=>v.school=m.get(i.inst)),i.amuta&&R.owners([i.amuta]).then(m=>v.body=m.get(i.amuta))]).catch(()=>{});
  if([v.school,v.body].some(x=>x&&x.status==='error'))v.failed=true;if(mark===regs&&!v.failed)regs.set(i.inst,v);return v}
const compare=(i,f,d,reg)=>MosditDocRead.check(f,{code:i.inst,name:i.name,amuta:i.amuta,owner:i.owner,...(reg||regs.get(i.inst))},[...readOf(i)].filter(([id])=>!d||id!==d.id).map(([,x])=>x),d);
/* what the registry itself says about the institution, before any document */
function regNotes(i,reg){const r=reg||regs.get(i.inst)||{},s=r.school,b=r.body,out=[];
  if(r.failed)out.push('המאגר הפתוח לא ענה עכשיו, ולכן ההשוואה היא רק למה שרשום במערכת.');
  if(s&&s.status==='none')out.push(`הסמל ${i.inst} לא נמצא ברשימת המוסדות של משרד החינוך.`);
  if(s&&s.status==='found'&&!MosditDocRead.alike(s.name,i.name))out.push(`שם המוסד במאגר של משרד החינוך: ${s.name}. במערכת: ${i.name}.`);
  /* the list of a kindergarten and the list of a school are different, and a new row starts as a school */
  const k=window.MosditRegistry&&MosditRegistry.kinds?MosditRegistry.kinds(s):[],as=i.rec&&i.rec.type||'school',gan=k.includes('gan'),sch=k.includes('yesodi')||k.includes('high');
  if(gan!==sch&&(gan&&as==='school'||sch&&as==='gan'))out.push(`לפי המאגר המוסד הוא ${as==='gan'?'בית ספר':'גן ילדים'}, ורשימת המסמכים שנבחרה היא של ${as==='gan'?'גן ילדים':'בית ספר'}. מחליפים ב„רשימת המסמכים”.`);
  if(b&&b.status==='none')out.push(`המספר ${i.amuta} לא נמצא במאגר העמותות והחברות.`);
  if(b&&b.status==='found'&&b.state&&!/^(?:רשומה|פעילה)$/.test(b.state))out.push(`${b.name}: הסטטוס במאגר הוא „${b.state}”.`);
  return out}
const checkHtml=(l,d)=>{const esc=H.esc,none=l.filter(x=>x.st==='none').map(x=>WHAT[x.k]);
  return `<h3 class="sec">מה כתוב במסמך על המוסד</h3><ul class="vlist">${l.filter(x=>x.st!=='none').map(x=>`<li>${pill(SAY[x.st])} ${esc(x.t)}</li>`).join('')}${none.length?`<li>לא נמצא במסמך: ${none.join(', ')}. ייתכן שזה כתוב בצורה אחרת, ולכן כדאי להסתכל.</li>`:''}</ul>
   ${d&&d.eye?`<h3 class="sec">לבדוק בעין</h3><p class="note">דרישות של הנוהל שהמערכת לא יכולה לבדוק במקומכם:</p><ul class="vlist">${d.eye.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}`};
/* the summary of one institution: every document that was read and approved in this visit */
function summary(i,rows){const m=readOf(i);if(!m.size)return null;
  const L=[...m].map(([id,x])=>{const d=rows.find(r=>r.id===id)||{id,name:x.name};return {name:d.name,list:compare(i,x.f,{...d,end:x.end})}});
  const left=rows.filter(d=>d.s==='have'&&!m.has(d.id)).map(d=>d.name);
  return {L,left,todo:L.reduce((n,x)=>n+x.list.filter(c=>c.st==='diff'||c.st==='ask').length,0)}}
const sumHtml=(i,rows)=>{const s=summary(i,rows),esc=H.esc;if(!s)return '';const extra=regNotes(i);
  return `<div class="panel sec" id="rds"><h2>בדיקת התוכן: ${esc(i.name)}</h2><p class="note">המסמכים שקראתם ואישרתם בביקור הזה. מה שכתוב בהם נשאר בזיכרון הדף ונמחק ביציאה. „תואם” אומר שהפרט זהה, ולא שהמסמך תקין או חתום.</p>
   <div class="scroll"><table><thead><tr><th>מסמך</th>${COLS.map(k=>`<th>${WHAT[k]}</th>`).join('')}</tr></thead><tbody>${s.L.map(x=>`<tr><td>${esc(x.name)}</td>${COLS.map(k=>`<td>${pill(SAY[(x.list.find(c=>c.k===k)||{st:'none'}).st])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
   ${s.todo||extra.length?`<h3 class="sec">לבדוק</h3><ul class="vlist">${extra.map(t=>`<li>${esc(t)}</li>`).join('')}${s.L.map(x=>x.list.filter(c=>c.st==='diff'||c.st==='ask').map(c=>`<li><b>${esc(x.name)}:</b> ${esc(c.t)}</li>`).join('')).join('')}</ul>`:'<p>לא נמצאו הבדלים בפרטים שנקראו.</p>'}
   ${s.left.length?`<p class="note">סומנו „יש” ולא נקראו בביקור הזה: ${esc(s.left.join(', '))}.</p>`:''}</div>`};

/* ---------- reading one document, to suggest its type and expiry date ---------- */
const readPanel=()=>window.MosditDocRead?`<div class="panel sec"><h2>קריאת מסמך</h2>
  <p class="note" id="rdh">בוחרים קובץ PDF, תמונה או אקסל, והמערכת מציעה איזה מסמך זה ועד מתי הוא בתוקף, ומשווה את הפרטים שכתובים בו למה שידוע על המוסד. הקובץ נקרא בדפדפן הזה ולא נשלח לשרת. למאגר הפתוח של המדינה נשלחים רק סמל המוסד ומספר העמותה שרשומים כאן. שום דבר לא נרשם לפני שמאשרים.</p>
  <div class="fl"><label class="f">קובץ<input type="file" id="rdf" accept=".pdf,.xlsx,.xls,.csv,image/jpeg,image/png,image/webp" aria-describedby="rdh"></label></div>
  <p class="note" id="rdm" role="status"></p><div id="rdo"></div></div>`:'';
function bindRead(box,i,rows,redraw){const inp=box.querySelector('#rdf');if(!inp)return;
  const esc=H.esc,out=box.querySelector('#rdo'),msg=box.querySelector('#rdm'),today=Lic().todayIL();let turn=0;
  inp.onchange=async()=>{const f=inp.files[0],me=++turn;out.innerHTML='';msg.textContent='';if(!f)return;
    const live=()=>me===turn&&out.isConnected;msg.textContent='קורא את הקובץ…';
    let r={text:'',scanned:0,blank:0},err='';
    try{r=await MosditDocRead.read(f,H.readBook,(n,all)=>{if(live())msg.textContent=`הקובץ סרוק. קורא עמוד ${n} מתוך ${all}…`})}
    catch(e){err=e&&e.user||'אי אפשר לקרוא את הקובץ. ייתכן שהוא פגום. נסו קובץ אחר, או מלאו את הפרטים ביד.'}
    if(!live())return;
    const g=MosditDocRead.suggest(r.text,f.name,rows,today),all=insts(),w=MosditMail.institutions(r.text,all.map(x=>({code:x.inst,name:x.name}))).list;
    const name=id=>(rows.find(d=>d.id===id)||{}).name||'',notes=[];
    if(err)notes.push(err);
    else if(!r.text.trim())notes.push('לא נמצא טקסט בקובץ. מלאו את הפרטים ביד.');
    if(!g.id)notes.push(g.maybe.length?`לא ברור איזה מסמך זה: ${g.maybe.map(name).join(', או ')}.`:g.other?'נראה שזה מסמך שלא נמצא ברשימה של המוסד הזה. אפשר להוסיף אותו למטה, ב„מסמך נוסף”.':'סוג המסמך לא זוהה. בחרו אותו ברשימה.');
    else if(g.by==='name')notes.push('הסוג זוהה לפי שם הקובץ בלבד, ולא לפי התוכן.');
    if(r.scanned)notes.push('הקובץ סרוק או מצולם, ובזיהוי כזה ייתכנו טעויות. השוו את התאריך למסמך עצמו.');
    if(r.blank)notes.push(`${r.blank===1?'עמוד אחד סרוק ולא נקרא':r.blank+' עמודים סרוקים ולא נקראו'}.`);
    if(g.empty)notes.push('נראה שזה טופס שלא מולא עד הסוף.');
    if(w.length&&!w.some(x=>x.code===i.inst))notes.push(`במסמך מופיע מוסד אחר: ${w.map(x=>x.name).join(', ')}. הרישום יהיה אצל ${i.name}.`);
    msg.textContent=g.id?'זו הצעה בלבד. בדקו ואשרו.':'מלאו ביד ואשרו.';
    out.innerHTML=`<form id="rdg" novalidate>${notes.length?`<ul class="vlist">${notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>`:''}
     <div class="fl"><label class="f">סוג המסמך<select id="rdt"><option value="">לבחור</option>${rows.map(d=>`<option value="${esc(d.id)}" ${d.id===g.id?'selected':''}>${esc(d.name)}</option>`).join('')}</select></label>
      <label class="f">בתוקף עד<input type="date" id="rdx" min="2000-01-01" max="2099-12-31" aria-describedby="rdw"></label></div>
     <p class="note" id="rdw"></p>
     <div id="rdv"></div>
     ${g.list.length?`<div role="group" aria-label="תאריכים שנמצאו במסמך"><p class="note">תאריכים שנמצאו במסמך:</p><ul class="vlist">${g.list.map(x=>`<li><button class="link" type="button" data-rd="${x.d}">${esc(show(x.d))}</button> <span class="note">${esc(x.why)}</span></li>`).join('')}</ul></div>`:''}
     ${uid?`<label class="check"><input type="checkbox" id="rdk" checked> לצרף את הקובץ למסמך הזה, במכשיר הזה בלבד</label>`:''}
     <div class="row"><button class="btn" type="submit">אישור ורישום</button><button class="btn g" type="button" id="rdc">ביטול</button></div></form>`;
    const T=out.querySelector('#rdt'),X=out.querySelector('#rdx'),W=out.querySelector('#rdw'),row=()=>rows.find(d=>d.id===T.value),V=out.querySelector('#rdv');let typed=false,reg;
    const fx=r.text.trim()?MosditDocRead.facts(r.text,today):null,verify=()=>{if(!fx)return;const d=row(),more=regNotes(i,reg);V.innerHTML=checkHtml(compare(i,fx,d&&{...d,end:g.year},reg),d)+(more.length?`<ul class="vlist">${more.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>`:'')};
    if(fx&&!regs.has(i.inst))registry(i).then(v=>{if(v&&live()&&V.isConnected){reg=v;verify()}});
    const tell=()=>{const d=row(),p=[],from=g.list.find(x=>x.d===X.value);
      if(X.value&&from&&!typed)p.push('לפי השורה: „'+from.why+'\u200f”.');if(X.value&&X.value<today)p.push('התאריך הזה כבר עבר.');
      if(!X.value)p.push(g.list.length>1?'נמצאו כמה תאריכים. בחרו את הנכון או מלאו ביד.':d&&(d.exp||d.annual)?'לא נמצא תאריך תוקף ברור. מלאו אותו ביד.':'אפשר להשאיר ריק אם אין למסמך תאריך תוקף.');
      if(d&&d.s==='have'&&d.x&&d.x!==X.value)p.push(`היום רשום למסמך הזה ${show(d.x)}, והאישור ${X.value?'יחליף':'ימחק'} אותו.`);W.textContent=p.join(' ')};
    const fill=()=>{if(!typed)X.value=g.dateFor(row());tell();verify()};
    T.onchange=fill;X.oninput=()=>{typed=true;tell()};fill();
    out.querySelectorAll('[data-rd]').forEach(b=>b.onclick=()=>{typed=false;X.value=b.dataset.rd;tell();typed=true;X.focus()});
    out.querySelector('#rdc').onclick=()=>{turn++;inp.value='';out.innerHTML='';msg.textContent='';inp.focus()};
    out.querySelector('#rdg').onsubmit=async ev=>{ev.preventDefault();const d=row(),x=X.value;
      if(!d){H.toast('בחרו את סוג המסמך.');return T.focus()}
      if(X.validity.badInput||x&&!/^20\d\d-/.test(x)){H.toast('התאריך לא תקין.');return X.focus()}
      const b=out.querySelector('[type=submit]'),keep=uid&&out.querySelector('#rdk').checked;b.disabled=true;
      if(await save(i,r=>{r.docs[d.id]={s:'have',x}})===false){b.disabled=false;return}
      if(fx){if(!seen.has(i.inst))seen.set(i.inst,new Map());seen.get(i.inst).set(d.id,{name:d.name,f:fx,end:g.year})}
      let kept=true;if(keep)try{await LocalFiles.add(uid,{month:'',type:ftype(i.inst,d.id),name:f.name},f);await loadFiles()}catch(e){kept=false}
      H.toast(kept?'נרשם: '+d.name:'הסוג והתאריך נרשמו, אבל הקובץ לא נשמר במכשיר. ייתכן שאין מספיק מקום.');redraw('#rdf')}}}

function list(box,i,draw){const esc=H.esc,e=evaluate(i.rec||{type:'school'},Lic().todayIL()),t=typeOf(i.rec||{type:'school'}),src=L.SRC[t.src];
  const fileCell=d=>{const fs=files.filter(f=>f.type===ftype(i.inst,d.id));
    return fs.map(f=>`<div><button class="link" type="button" data-fo="${esc(f.id)}">${esc(f.name)}</button> <button class="x" type="button" data-fd="${esc(f.id)}" data-ask="${esc(f.name)}" aria-label="מחיקת הקובץ ${esc(f.name)} מהמכשיר">×</button></div>`).join('')+
      (uid?`<label class="link">צירוף קובץ<input class="vh" type="file" data-fa="${esc(d.id)}" aria-label="צירוף קובץ: ${esc(d.name)}"></label>`:'')};
  box.innerHTML=`${moveHtml(i)}<p class="note">במערכת נשמרים רק סוג המסמך, הסטטוס ותאריך התוקף. קובץ שמצרפים נשאר בדפדפן הזה במכשיר הזה בלבד: הוא לא נשלח לשרת, במכשיר אחר הוא לא יופיע, וניקוי נתוני הגלישה מוחק אותו.</p>
  ${src?`<p class="note">הרשימה לפי <a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.name)}</a>, נבדק ${esc(src.checked)}. הנוהל מתחלף כל שנה, והקובע הוא הנוהל העדכני של משרד החינוך.</p>`:''}
  ${i.ro?'':readPanel()}${sumHtml(i,e.rows)}
  <div class="scroll sec"><table class="rt dct"><thead><tr><th>מסמך</th><th>סטטוס</th><th>בתוקף עד</th><th>מצב</th><th>קובץ במכשיר</th></tr></thead><tbody>
  ${e.rows.map(d=>`<tr><td><b>${esc(d.name)}</b>${d.own&&!i.ro?` <button class="x" type="button" data-od="${esc(d.id)}" data-ask="${esc(d.name)}" aria-label="הסרת ${esc(d.name)}">×</button>`:''}<div class="note">${d.rule?esc(d.rule)+' ':''}${srcLink(d,esc)}</div></td>
   <td><select data-s="${esc(d.id)}" aria-label="סטטוס: ${esc(d.name)}" ${i.ro?'disabled':''}>${Object.entries(ST).map(([k,n])=>`<option value="${k}" ${k===d.s?'selected':''}>${n}</option>`).join('')}</select></td>
   <td><input type="date" data-x="${esc(d.id)}" value="${esc(d.x)}" min="2000-01-01" max="2099-12-31" aria-label="בתוקף עד: ${esc(d.name)}" ${d.s==='have'&&!i.ro?'':'disabled'}></td>
   <td>${pill(d.st==='ok'&&!d.x?['קיים','on']:VIEW[d.st])}</td><td>${fileCell(d)}</td></tr>`).join('')}</tbody></table></div>
  ${i.ro?'':`<form class="panel sec" id="do" novalidate><h2>מסמך נוסף</h2><div class="fl"><label class="f">סוג המסמך<input id="don" maxlength="60" aria-describedby="doh"></label></div><p class="note" id="doh">סוג בלבד, למשל „אישור מעלית”. בלי שמות של אנשים.</p><div class="row"><button class="btn" type="submit">הוספה</button></div></form>`}${i.rec&&!i.org?`<div class="row"><button class="btn g" type="button" id="dr" data-ask="רשימת המסמכים של ${esc(i.name)}">מחיקת רשימת המסמכים של המוסד</button></div>`:''}${addForm()}`;
  bindAdd(box,draw);
  const redraw=f=>draw(f);
  bindRead(box,i,e.rows,redraw);bindMove(box,i,redraw);
  box.querySelectorAll('[data-s]').forEach(s=>s.onchange=async()=>{const id=s.dataset.s,v=s.value,d=e.rows.find(x=>x.id===id);
    await save(i,r=>{const old=r.docs[id]||{};if(!v)delete r.docs[id];else r.docs[id]=v==='have'?{s:v,x:old.x||(d.annual?nextAug(Lic().todayIL()):'')}:{s:v,x:''}});redraw(`[data-s="${id}"]`)});
  box.querySelectorAll('[data-x]').forEach(x=>x.onchange=async()=>{const id=x.dataset.x,v=x.value;if(v&&!/^20\d\d-/.test(v))return; // a year still being typed
    await save(i,r=>{r.docs[id]={s:'have',x:v}});redraw(`[data-x="${id}"]`)});
  box.querySelectorAll('[data-od]').forEach(b=>b.onclick=async()=>{
    const id=b.dataset.od;if(await save(i,r=>{delete r.own[id];delete r.docs[id]}))await dropFiles(f=>f.type===ftype(i.inst,id));redraw('#don')});
  const rm=box.querySelector('#dr');if(rm)rm.onclick=async()=>{
    await line;if(await H.del('docs-'+i.inst)===false)return;seen.delete(i.inst);await dropFiles(f=>f.type.startsWith(ftype(i.inst,'')));H.toast('הנתונים נמחקו');redraw('#di')};
  if(!i.ro)box.querySelector('#do').onsubmit=async ev=>{ev.preventDefault();const n=box.querySelector('#don').value.trim();if(!n){H.toast('כתבו את סוג המסמך.');return box.querySelector('#don').focus()}
    if(Object.keys(i.rec&&i.rec.own||{}).length>=60)return H.toast('אפשר להוסיף עד 60 מסמכים למוסד.');
    const id='o'+Date.now().toString(36);if(!await save(i,r=>{if(Object.values(r.own).includes(n))return;r.own[id]=n;r.docs[id]={s:'missing',x:''}}))return;redraw(`[data-s="${id}"]`)};
  box.querySelectorAll('[data-fa]').forEach(a=>a.onchange=async()=>{const f=a.files[0];if(!f)return;if(f.size>50*1048576)return H.toast('הקובץ גדול מ-50 MB. בחרו קובץ קטן יותר');
    try{if(await LocalFiles.twin(uid,{month:'',type:ftype(i.inst,a.dataset.fa)},f)){a.value='';return H.toast('הקובץ הזה כבר מצורף')}
      await LocalFiles.add(uid,{month:'',type:ftype(i.inst,a.dataset.fa),name:f.name},f);await loadFiles();H.toast('הקובץ נשמר במכשיר הזה');redraw(`[data-fa="${a.dataset.fa}"]`)}
    catch(er){H.toast('השמירה נכשלה. ייתכן שאין מספיק מקום במכשיר.')}});
  box.querySelectorAll('[data-fo]').forEach(b=>b.onclick=()=>LocalFiles.download(uid,b.dataset.fo));
  box.querySelectorAll('[data-fd]').forEach(b=>b.onclick=async()=>{
    await LocalFiles.del(uid,b.dataset.fd);await loadFiles();H.toast('הקובץ נמחק מהמכשיר');redraw()})}

const GROUPS=[['expired','פג תוקף'],['missing','חסר'],['nodate','חסר תאריך תוקף'],['unset','עוד לא סומן'],['soon','פג בחודש הקרוב'],['na','מסמך חובה שסומן כלא רלוונטי, ולא נספר']];
const scoreText=e=>e.score===null?'—':e.score+'%';
function meter(box,i){const esc=H.esc,today=Lic().todayIL(),rec=i.rec||{type:'school'},e=evaluate(rec,today),t=typeOf(rec);
  const li=d=>`<li>${esc(d.name)}${d.x?' · '+esc(show(d.x)):''}</li>`;
  box.innerHTML=`<div class="calc"><div class="panel"><h2>מה צריך כדי להגיע לירוק</h2>
   ${GROUPS.map(([k,n])=>e[k].length?`<h3>${n} (${e[k].length})</h3><ul class="vlist">${e[k].map(li).join('')}</ul>`:'').join('')||(e.score===null?'<p>סמנו את המסמכים בלשונית „מסמכים ותוקף”.</p>':'<p>כל המסמכים שנספרים קיימים ובתוקף.</p>')}
   ${e.notes.length?`<h2 class="sec">הערות</h2><ul class="vlist">${e.notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>`:''}
   ${t.more.length?`<h2 class="sec">נבדק ברישוי ולא נמדד כאן</h2><ul class="vlist">${t.more.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>`:''}</div>
   <div class="res"><div class="lab">מסמכים מוכנים, ${esc(i.name)}</div><div class="big">${scoreText(e)}</div><dl><dt>מצב</dt><dd>${LEVEL[e.level][0]}</dd><dt>קיימים ובתוקף</dt><dd><bdi dir="rtl">${e.good.length} מתוך ${e.counted.length}</bdi></dd><dt>התוקף הקרוב</dt><dd>${e.next?esc(show(e.next)):'—'}</dd></dl><div class="row"><button class="btn l" type="button" id="dc">העתקת סיכום</button></div></div></div>
  <div class="sec panel"><h2>איך זה מחושב</h2><p>הציון הוא מספר המסמכים שקיימים ובתוקף, חלקי מספר המסמכים שנספרים. נספרים מסמכי החובה ברשימה של המוסד, וכל מסמך אחר שסימנתם „יש” או „חסר”. לכל מסמך משקל שווה.</p>
   <ul class="vlist"><li>ירוק: כל המסמכים קיימים, ואף אחד לא פג ב-${SOON} הימים הקרובים.</li><li>אדום: מסמך חובה פג, או שהציון נמוך מ-${LOW}%.</li><li>צהוב: כל השאר.</li></ul>
   <p class="note">המד מבוסס רק על מה שסימנתם. הוא לא בודק את תוכן המסמכים, ולא מבטיח שהמוסד יעבור ביקורת או יקבל רישיון.</p></div>`;
  box.querySelector('#dc').onclick=async()=>{const txt=[`מוכנות מסמכים: ${i.name} (${i.inst}), ${show(today)}`,`${scoreText(e)}, ${LEVEL[e.level][0]}. ${e.good.length} מתוך ${e.counted.length} מסמכים קיימים ובתוקף.`,
     ...GROUPS.filter(([k])=>e[k].length).map(([k,n])=>`${n}: ${e[k].map(d=>d.name+(d.x?' ('+show(d.x)+')':'')).join(', ')}`),...e.notes].join('\n');
    MosditExport.copy(txt,'הסיכום הועתק')}}

const ORDER={red:0,yellow:1,none:2,green:3};
const network=(box,draw)=>{const esc=H.esc,today=Lic().todayIL(),rows=insts().map(i=>({i,e:evaluate(i.rec||{type:'school'},today)})).sort((a,b)=>ORDER[a.e.level]-ORDER[b.e.level]||(a.e.score??0)-(b.e.score??0));
  if(!rows.length)return empty(box,draw);
  const n=k=>rows.filter(r=>r.e.level===k).length,mayMail=Lic().own('docs'); // the choice is kept in the personal file
  box.innerHTML=`<div class="kpis"><div><b>${n('red')}</b><span>אדום, לטפל קודם</span></div><div><b>${n('yellow')}</b><span>צהוב</span></div><div><b>${n('green')}</b><span>ירוק</span></div><div><b>${n('none')}</b><span>עוד לא מולא</span></div></div>
  <div class="scroll"><table><thead><tr><th>מוסד</th><th>מצב</th><th class="n">מוכנות</th><th class="n">פגו</th><th class="n">פגים בחודש הקרוב</th><th class="n">חסרים או לא סומנו</th><th>התוקף הקרוב</th></tr></thead><tbody>
  ${rows.map(({i,e})=>`<tr><td><button class="link" type="button" data-net="${esc(i.inst)}">${esc(i.name)}</button></td><td>${pill(LEVEL[e.level])}</td><td class="n">${scoreText(e)}</td>${e.score===null?'<td class="n">—</td><td class="n">—</td><td class="n">—</td><td>—</td>':`<td class="n">${e.expired.length}</td><td class="n">${e.soon.length}</td><td class="n">${e.missing.length+e.unset.length+e.nodate.length}</td><td>${e.next?esc(show(e.next)):'—'}</td>`}</tr>`).join('')}</tbody></table></div>
  ${mayMail?`<div class="panel sec"><h2>סיכום במייל</h2><div class="fl"><label class="f">מתי לשלוח<select id="dm">${Object.entries(MAIL).map(([k,v])=>`<option value="${k}" ${k===(prefs().mail||'off')?'selected':''}>${v}</option>`).join('')}</select></label></div><p class="note">במייל: שם כל מוסד, כמה מסמכים פגו וכמה יפוגו בחודש הקרוב. בלי שמות המסמכים.</p></div>`:''}${addForm()}`;
  bindAdd(box,draw);
  box.querySelectorAll('[data-net]').forEach(b=>b.onclick=()=>{cur=b.dataset.net;tab='ready';draw('#di')});
  if(mayMail)box.querySelector('#dm').onchange=async e=>{const v=e.target.value;if(await H.put({kind:'docs',key:'docs-mail',topic:'docs',mail:v,ts:Date.now()}))H.toast('נשמר');draw('#dm')}};

/* ---------- the dashboard and the search ---------- */
window.MosditDocs=Object.freeze({evaluate,openAt(k){tab=k},init:h=>{H=h;MosditAmuta.init(h)},clear(){MosditAmuta.clear();cur='';tab='docs';uid='';files=[];line=Promise.resolve();seen=new Map();regs=new Map()}});
window.MosditCalcs=window.MosditCalcs||{};window.MosditCalcs.docs=page;
})();
