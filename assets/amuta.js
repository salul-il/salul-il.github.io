/* amuta.js: the file of an association (M-203): the yearly round of reports, meetings, changes to report and documents to keep.
   A tab of the documents screen (docs.js). The server keeps one row per association (kind 'docs', key 'amuta-<number>', without
   inst): its number and name, and for each line a status and dates. No names of people, no amounts. Files stay in this browser.
   An association whose people share its file (shared.js) has that row in org_items instead, as in docs.js.
   What is required, and by when, is only in amuta-docs.js. Everything on screen is computed from the row. */
(function(){
"use strict";
const A=window.MOSDIT_AMUTA,SOON=30;
const Lic=()=>window.MosditLicense,show=d=>Lic().show(d),add=(d,n)=>Lic().addDays(d,n);
const VIEW={done:['בוצע','on'],late:['באיחור','st-blocked'],soon:['בחודש הקרוב','st-pending'],wait:['עוד יש זמן',''],na:['לא רלוונטי',''],
  have:['יש','on'],missing:['חסר','st-blocked'],unset:['לא סומן','st-pending'],expired:['פג','st-blocked'],nodate:['חסר תאריך','st-pending'],plan:['מתוכנן','']};
const isAmuta=n=>/^58\d{7}$/.test(n);
/* The reports to work on now: until 30 June those of last year, and then those of this year. */
const nowYear=t=>+t.slice(0,4)-(t.slice(5)<='06-30'?1:0);

/* a saved row is input like any other: a date that is not a date counts as no date, and a year that is not a year is left out */
const okD=v=>/^20\d\d-\d\d-\d\d$/.test(v)&&!isNaN(Date.parse(v))?v:'',objs=x=>Object.entries(x||{}).filter(e=>e[1]&&typeof e[1]==='object');
/* Pure: a row and today's date (yyyy-mm-dd) in, everything the screen shows out. */
function year(r,y,today){
  const s=(r&&r.y||{})[y]||{},m=s.m||{},last=(+y+1)+'-06-30',held=m.meet&&m.meet.s==='done'&&okD(m.meet.d),meet=held||okD(s.a);
  const lim=add(today,SOON);
  const rows=A.YEARLY.map(l=>{const x=m[l.id]||{},due=l.due.md?(+y+1)+'-'+l.due.md:add(meet&&meet<=last?meet:last,-l.due.before);
    return {...l,s:Object.hasOwn(VIEW,x.s)?x.s:'',d:okD(x.d),due,st:x.s==='done'?'done':x.s==='na'?'na':due<today?'late':due<=lim?'soon':'wait',after:x.s==='done'&&x.d>due}});
  return {y:+y,rows,meet,started:!!s.a||Object.keys(m).length>0,overdue:meet>last}}
function evaluate(r,today){
  const cur=nowYear(today),ys=[...new Set([cur,...objs(r&&r.y).map(e=>+e[0]).filter(y=>y>=2000&&y<2100)])].sort((a,b)=>a-b);
  /* a year before this one that the user never touched is not reported as late: we do not know what was done in it */
  const years=ys.map(y=>year(r,y,today)).filter(y=>y.y===cur||y.started),lim=add(today,SOON);
  const keep=A.KEEP.map(l=>{const x=(r&&r.docs||{})[l.id]||{};
    const s=Object.hasOwn(VIEW,x.s)?x.s:'',d=okD(x.x);
    return {...l,s,x:d,st:s==='have'?(l.exp?(!d?'nodate':d<today?'expired':d<=lim?'soon':'have'):'have'):s||'unset'}});
  const changes=objs(r&&r.ev).filter(e=>okD(e[1].on)).map(([id,x])=>{const c={...x,d:okD(x.d)},due=add(c.on,A.CHANGE.days);
    return {...c,id,due,name:A.CHANGES[c.k]||'שינוי',st:c.d?'done':due<today?'late':'soon',after:!!c.d&&c.d>due}}).sort((a,b)=>b.on<a.on?-1:1);
  const meets=objs(r&&r.mt).filter(e=>okD(e[1].on)).map(([id,c])=>({...c,id,name:A.MEETS[c.k]||'ישיבה',st:c.on>today?'plan':c.p?'done':'missing'})).sort((a,b)=>b.on<a.on?-1:1);
  const todo=[];
  years.forEach(y=>y.rows.forEach(l=>{if(l.st==='late'||l.st==='soon'||l.st==='wait')todo.push({id:`y${y.y}-${l.id}`,title:`${l.name} (שנת הדוח ${y.y})`,due:l.due,st:l.st})}));
  changes.forEach(c=>{if(!c.d)todo.push({id:'c'+c.id,title:'הודעה לרשם: '+c.name,due:c.due,st:c.st})});
  keep.forEach(k=>{if(k.exp&&k.s==='have'&&k.x)todo.push({id:'k-'+k.id,title:k.name+' מסתיים',due:k.x,st:k.x<today?'late':k.x<=lim?'soon':'wait'})});
  todo.sort((a,b)=>a.due<b.due?-1:a.due>b.due?1:0);
  const gaps=[...keep.filter(k=>k.s==='missing').map(k=>k.name),...meets.filter(m=>m.st==='missing').map(m=>`פרוטוקול של ${m.name} מ-${show(m.on)}`)];
  const began=!!r&&['y','docs','ev','mt'].some(k=>Object.keys(r[k]||{}).length);
  return {cur,years,keep,changes,meets,todo,gaps,began,late:todo.filter(t=>t.st==='late'),soon:todo.filter(t=>t.st==='soon'),next:todo.find(t=>t.st!=='late')||null,
    general:meets.some(m=>m.k==='general'&&m.on.slice(0,4)===today.slice(0,4))||years.some(y=>y.rows.some(l=>l.meet&&l.s==='done'&&l.d.slice(0,4)===today.slice(0,4)))}}

/* ---------- saved rows ---------- */
let H=null,cur='',yr=0,uid='',files=[];
const only=l=>l.filter(x=>x.amuta&&!x.inst),recs=()=>H?only(H.items('docs')):[],mine=()=>H?only(H.own('docs')):[],Sh=()=>MosditShared.docs; // mine: the personal file only
function list(){const l=new Map();
  if(!MosditAuth.isAdmin())((MosditAuth.profile()||{}).institutions||[]).forEach(i=>{const n=String(i.amuta||'');if(n&&!(l.get(n)||{}).name)l.set(n,{no:n,name:i.amuta_name||''})});
  recs().forEach(r=>l.set(r.amuta,{no:r.amuta,name:(l.get(r.amuta)||{}).name||r.name||''}));
  const O=Sh().orgs('owner').filter(o=>o.no);O.forEach(o=>{if(!(l.get(o.no)||{}).name)l.set(o.no,{no:o.no,name:o.name})});
  /* org: the file on the screen is the shared one. ro: only to look at. old: the personal file, which the shared one replaced */
  return [...l.values()].map(a=>{const rec=recs().find(r=>r.amuta===a.no),own=mine().find(r=>r.amuta===a.no),o=O.find(x=>x.no===a.no),org=!!o&&(!!rec&&!!rec.org||!own);
    return {...a,name:a.name||'עמותה '+a.no,rec,o,org,ro:org&&!o.can,old:org?own:null}})}
/* Edits are saved one after the other, each on top of the previous one. One that still waited when the user signed out is not saved for the next user. */
let line=Promise.resolve();
function save(a,change){const make=()=>{const o=recs().find(r=>r.amuta===a.no)||{kind:'docs',key:'amuta-'+a.no,topic:'docs',amuta:a.no,name:a.name};
    const r=JSON.parse(JSON.stringify({y:{},docs:{},ev:{},mt:{},...o,ts:Date.now()}));change(r);return r},me=MosditShared.visit(),run=async()=>me!==MosditShared.visit()?false:a.org?MosditOrgSave.doc(a.o.id,change):H.put(make(),make);
  return line=line.then(run,run)}
/* The personal file into the shared one: only what is not there yet. L: what was added, D: what is different and stays as it is */
function merge(r,p){const L=[],D=[],nm=l=>Object.fromEntries(l.map(x=>[x.id,x.name])),Y=nm(A.YEARLY),K=nm(A.KEEP),as=(s,d)=>VIEW[s][0]+(d?' '+show(d):'');
  const put=(to,id,m,k,name)=>{if(!m||!Object.hasOwn(VIEW,m.s))return;const h=to[id];if(!h){to[id]={s:m.s,...(okD(m[k])||k==='x'?{[k]:okD(m[k])}:{})};L.push(name)}
    else if(h.s!==m.s||(h[k]||'')!==(m[k]||''))D.push(`${name}: אצלך ${as(m.s,okD(m[k]))}, בתיק המשותף ${as(h.s,h[k])}`)};
  objs(p.y).forEach(([y,s])=>{const o=r.y[y]=r.y[y]||{};o.m=o.m||{};if(okD(s.a)&&!o.a){o.a=s.a;L.push('מועד האסיפה, '+y)}else if(okD(s.a)&&o.a!==s.a)D.push(`מועד האסיפה, ${y}: אצלך ${show(s.a)}, בתיק המשותף ${show(o.a)}`);
    objs(s.m).forEach(([id,m])=>put(o.m,id,m,'d',`${Y[id]||id} ${y}`))});
  objs(p.docs).forEach(([id,m])=>put(r.docs,id,m,'x',K[id]||id));
  [['ev',A.CHANGES,'d','דווח'],['mt',A.MEETS,'p','יש פרוטוקול']].forEach(([k,N,f,w])=>objs(p[k]).forEach(([id,x])=>{if(!okD(x.on))return;const n=`${N[x.k]||x.k}, ${show(x.on)}`,h=Object.values(r[k]).find(e=>e.k===x.k&&e.on===x.on);
    if(!h){r[k][r[k][id]?newId():id]={...x};L.push(n)}else if((h[f]||'')!==(x[f]||''))D.push(`${n}: ${x[f]?'אצלך '+w:'בתיק המשותף '+w}`)}));
  return {L,D}}
const copyOf=r=>JSON.parse(JSON.stringify({y:{},docs:{},ev:{},mt:{},...(r?{y:r.y,docs:r.docs,ev:r.ev,mt:r.mt}:{})}));
function moveHtml(a){const esc=H.esc,two=a.o&&a.o.twice?'<p class="note">יש עוד גוף במערכת עם אותו מספר, והתיק שלו לא מוצג כאן. פנו למנהל המערכת.</p>':'';
  if(!a.org)return a.o&&a.o.can&&a.rec?`<div class="panel sec" id="mv"><h2>תיק משותף לאנשי הבעלות</h2><p>התיק הזה שמור רק בתיק האישי שלך, ואנשים אחרים בבעלות לא רואים אותו. בהעברה עולים סטטוסים ותאריכים בלבד. הקבצים נשארים בדפדפן.</p><div class="row"><button class="btn" type="button" id="mvg">העברה לתיק המשותף</button></div></div>`+two:two;
  let h=`<p class="note">התיק משותף לאנשי הבעלות: כל מי שהורשה רואה אותו${a.ro?'. ההרשאה שלך היא לצפייה בלבד.':', וכל סימון כאן מתעדכן אצל כולם.'}</p>`+two;
  if(a.old){const {L,D}=merge(copyOf(a.rec),a.old);
    h+=`<div class="panel sec" id="mv"><h2>התיק הקודם שלך</h2><p>בתיק האישי שלך נשאר תיק של העמותה הזו. מוצג כאן התיק המשותף.</p>${L.length?`<p>לא נמצאים בתיק המשותף: ${esc(L.join(', '))}.</p>`:''}${D.length?`<p>סומנו אחרת, ולא ישתנו מכאן:</p><ul class="vlist">${D.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`:''}${L.length||D.length?'':'<p>הכול כבר נמצא בתיק המשותף.</p>'}
     <div class="row">${L.length&&!a.ro?'<button class="btn" type="button" id="mvg">הוספת מה שחסר לתיק המשותף</button>':''}<button class="btn g" type="button" id="mvd" data-ask="התיק הקודם של ${esc(a.name)}, מהתיק האישי שלך בלבד">מחיקת התיק הקודם</button></div></div>`}
  return h}
function bindMove(box,a,draw){const g=box.querySelector('#mvg'),d=box.querySelector('#mvd'),p=a.old||a.rec;
  if(g)g.onclick=async()=>{g.disabled=true;await line;const now=mine().find(r=>r.amuta===a.no)||p;if(await MosditOrgSave.doc(a.o.id,r=>{merge(r,now)}))H.toast('התיק עודכן אצל כל אנשי הבעלות');draw('#am')};
  if(d)d.onclick=async()=>{if(await H.del('amuta-'+a.no)!==false)H.toast('התיק הקודם נמחק מהתיק האישי');draw('#am')}}
const mark=(r,y,id)=>{const o=r.y[y]=r.y[y]||{};o.m=o.m||{};return o.m[id]=o.m[id]||{}};

/* ---------- files on this device ---------- */
const ftype=(no,id)=>'amuta:'+no+':'+id;
async function loadFiles(){files=[];const F=window.LocalFiles;if(!F||!F.available())return;
  try{uid=await Backend.uid();files=(await F.list(uid)).filter(f=>String(f.type).startsWith('amuta:'))}catch(e){uid=''}}
async function dropFiles(t,all){for(const f of files.filter(f=>all?f.type.startsWith(t):f.type===t))await LocalFiles.del(uid,f.id);await loadFiles()}

/* ---------- the screen ---------- */
const pill=([t,c])=>`<span class="pill ${c}">${t}</span>`;
const warn=t=>`<b>${t}</b>`;
function source(l){const esc=H.esc,s=A.SRC[l.src];
  return (s?`<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>, ${esc(l.sec)}.`:'')+(l.old?` ${warn('לא אומת להיום:')} המקור ${esc(s.about)}.`:'')+(l.unsure?` ${warn('לא אומת:')} ${esc(l.unsure)}`:'')}
const opts=(o,v)=>Object.entries(o).map(([k,n])=>`<option value="${k}" ${k===v?'selected':''}>${n}</option>`).join('');
const DATE='type="date" min="2000-01-01" max="2099-12-31"',okDate=v=>/^20\d\d-\d\d-\d\d$/.test(v);
const twice=(o,k,on)=>Object.values(o).some(x=>x.k===k&&x.on===on); // a double press
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,5);
const taskKey=(a,id)=>`amuta-${a.no}-${id}`;
function actions(a,t){if(t.st==='done'||t.st==='na')return '';
  const k=taskKey(a,t.id),has=MosditApp.tasks().some(x=>x.key===k);
  return `${has?'<span class="note">במשימות שלי</span>':`<button class="link" type="button" data-at="${H.esc(t.id)}" aria-label="הוספה למשימות: ${H.esc(t.title)}">הוספה למשימות</button>`} ${MosditReminders.button({id:k,title:`${t.title}, ${a.name}`,from:t.due},'link')}`}

async function page(box,h){
  H=h;await loadFiles();if(!box.isConnected)return;
  const pickd=MosditScope.tag().amuta;if(pickd&&list().some(a=>a.no===pickd))cur=pickd;
  const draw=focus=>{const l=list();if(!l.some(a=>a.no===cur))cur=l[0]?l[0].no:'';
    const a=l.find(x=>x.no===cur);
    box.innerHTML=(a?`<div class="panel"><div class="fl"><label class="f">עמותה<select id="am">${l.map(x=>`<option value="${H.esc(x.no)}" ${x.no===cur?'selected':''}>${H.esc(x.name)} (${H.esc(x.no)})</option>`).join('')}</select></label></div></div>`
      :'<div class="empty">עוד אין עמותות. הוסיפו מספר עמותה כדי להתחיל.</div>')+'<div class="sec" id="ab"></div>'+addForm();
    const s=box.querySelector('#am');if(s)s.onchange=()=>{cur=s.value;draw('#am')};
    bindAdd(box,draw);if(a)body(box.querySelector('#ab'),a,draw);
    const f=focus&&box.querySelector(focus);if(f)f.focus({preventScroll:true})};
  draw()}

const addForm=()=>`<form class="panel sec" id="aa" novalidate><h2>הוספת עמותה</h2><div class="fl"><label class="f">מספר עמותה<input id="aan" data-check="amuta" inputmode="numeric" maxlength="12" dir="ltr"></label><label class="f">שם העמותה<input id="aam" maxlength="120" aria-describedby="aah"></label></div><p class="note" id="aah">אפשר להשאיר את השם ריק, והוא יילקח מרשם העמותות, במאגרי המידע הממשלתיים (<span dir="ltr">data.gov.il</span>).</p><div class="row"><button class="btn g" type="submit">הוספה</button></div></form>`;
function bindAdd(box,draw){const f=box.querySelector('#aa');
  f.onsubmit=async e=>{e.preventDefault();const no=f.querySelector('#aan').value.replace(/\D/g,''),b=f.querySelector('button');let name=f.querySelector('#aam').value.trim();
    const c=MosditValidate.check('amuta',no);
    if(!no)return H.toast('כתבו את מספר העמותה.');if(!c.ok)return H.toast(c.msg);
    if(!isAmuta(no))return H.toast('הרשימה הזאת לעמותה, עם מספר שמתחיל ב-58. לחברה ולחברה לתועלת הציבור יש כללים אחרים.');
    if(list().some(a=>a.no===no))return H.toast('העמותה הזאת כבר ברשימה.');
    b.disabled=true;
    if(!name){const r=(await MosditRegistry.owners([no])).get(no);if(!f.isConnected)return;
      if(!r||r.status!=='found'){b.disabled=false;H.toast('השם לא נמצא ברשם. כתבו אותו.');return f.querySelector('#aam').focus()}name=r.name.slice(0,120)}
    if(await save({no,name},()=>{})!==false){cur=no;draw('#am')}else b.disabled=false}}

function body(box,a,draw){
  const esc=H.esc,today=Lic().todayIL();
  if(!isAmuta(a.no)){box.innerHTML='<div class="empty">המספר הזה הוא של חברה או של חברה לתועלת הציבור. הרשימה כאן היא לפי חוק העמותות, ולא מתאימה להן.</div>';return}
  const e=evaluate(a.rec,today);if(!yr)yr=e.cur;
  const y=year(a.rec,yr,today),base=+today.slice(0,4),years=[...new Set([base,base-1,base-2,base-3,yr,...e.years.map(x=>x.y)])].sort((p,q)=>q-p);
  const idle=yr<e.cur&&!y.started; // a past year nobody touched: not known, so not called late
  const fileCell=(id,name)=>files.filter(f=>f.type===ftype(a.no,id)).map(f=>`<div><button class="link" type="button" data-fo="${esc(f.id)}">${esc(f.name)}</button> <button class="x" type="button" data-fd="${esc(f.id)}" data-ask="${esc(f.name)}" aria-label="מחיקת הקובץ ${esc(f.name)} מהמכשיר">×</button></div>`).join('')+
    (uid?`<label class="link">צירוף קובץ<input class="vh" type="file" data-fa="${esc(id)}" aria-label="צירוף קובץ: ${esc(name)}"></label>`:'');
  const desc=l=>`<b>${esc(l.name)}</b><div class="note">${l.rule?esc(l.rule)+' ':''}${source(l)}</div>`;
  const li=t=>`<li>${esc(t.title)} · עד ${esc(show(t.due))}</li>`;
  box.innerHTML=`${moveHtml(a)}<div class="kpis"><div><b>${e.late.length}</b><span>באיחור</span></div><div><b>${e.soon.length}</b><span>בחודש הקרוב</span></div><div><b>${e.gaps.length}</b><span>חסרים</span></div><div><b>${e.next?esc(show(e.next.due)):'—'}</b><span>${e.next?esc(e.next.title):'אין מועד קרוב'}</span></div></div>
  ${e.late.length||e.soon.length||e.gaps.length?`<div class="panel"><h2>מה דורש טיפול</h2>${e.late.length?`<h3>באיחור</h3><ul class="vlist">${e.late.map(li).join('')}</ul>`:''}${e.soon.length?`<h3>בחודש הקרוב</h3><ul class="vlist">${e.soon.map(li).join('')}</ul>`:''}${e.gaps.length?`<h3>חסרים</h3><ul class="vlist">${e.gaps.map(g=>`<li>${esc(g)}</li>`).join('')}</ul>`:''}</div>`:''}
  <p class="note sec">בשרת נשמרים רק הסטטוסים והתאריכים. לא כותבים כאן שמות של אנשים או סכומים. קובץ שמצרפים נשאר בדפדפן הזה בלבד. הרשימה נבדקה מול המקורות ב-${esc(A.SRC.law.checked)}, היא לא ייעוץ משפטי, והקובעים הם החוק, הרשם והתקנון שלכם.</p>

  <section class="sec"><h2>דוחות ואסיפה לשנת הדוח ${y.y}</h2>
  <div class="panel"><div class="fl"><label class="f">שנת הדוח<select id="ay">${years.map(n=>`<option ${n===yr?'selected':''}>${n}</option>`).join('')}</select></label>
   <label class="f">מתי מתוכננת האסיפה שתאשר את הדוחות<input id="ap" ${DATE} value="${esc((((a.rec||{}).y||{})[yr]||{}).a||'')}"></label></div>
   <p class="note">${y.meet?(y.overdue?'האסיפה אחרי 30 ביוני, המועד להגשת הדוחות. המועדים שלפניה מחושבים לפי 30 ביוני.':'המועדים שלפני האסיפה מחושבים לפי התאריך שלה.'):`עד שתבחרו תאריך, המועדים מחושבים לפי היום האחרון האפשרי, ${esc(show((yr+1)+'-06-30'))}.`}${idle?' עוד לא סומן דבר בשנה הזאת, ולכן היא לא נספרת באיחורים למעלה.':''}</p></div>
  <div class="scroll amw"><table class="rt amt"><thead><tr><th>מה</th><th>סטטוס</th><th>בוצע בתאריך</th><th>עד מתי</th><th>פעולות</th></tr></thead><tbody>
  ${y.rows.map(l=>`<tr><td>${desc(l)}</td><td><select data-ys="${l.id}" aria-label="סטטוס: ${esc(l.name)}">${opts({'':'עוד לא',done:'בוצע',na:'לא רלוונטי'},l.s)}</select></td>
   <td><input ${DATE} data-yd="${l.id}" value="${esc(l.d)}" aria-label="בוצע בתאריך: ${esc(l.name)}" ${l.s==='done'?'':'disabled'}></td>
   <td>${esc(show(l.due))}<br>${pill(l.after?['בוצע באיחור','st-pending']:idle&&l.st==='late'?['לא סומן','st-pending']:VIEW[l.st])}</td><td>${actions(a,{id:`y${y.y}-${l.id}`,title:`${l.name} (שנת הדוח ${y.y})`,due:l.due,st:l.st})} ${fileCell(`y${y.y}-${l.id}`,l.name)}</td></tr>`).join('')}</tbody></table></div></section>

  <section class="sec"><h2>ישיבות ופרוטוקולים</h2><p class="note">${esc(A.MEETS_NOTE)}</p>
  ${e.began&&!e.general?`<p>לא רשומה אסיפה כללית בשנת ${base}.</p>`:''}
  <form class="panel" id="mf" novalidate><div class="fl"><label class="f">סוג<select id="mk">${opts(A.MEETS,'board')}</select></label><label class="f">תאריך<input id="mo" ${DATE}></label></div><div class="row"><button class="btn g" type="submit">הוספת ישיבה</button></div></form>
  ${e.meets.length?`<div class="scroll amw"><table class="rt amt"><thead><tr><th>ישיבה</th><th>פרוטוקול חתום</th><th>תאריך</th><th>מצב</th><th>פעולות</th></tr></thead><tbody>${e.meets.map(m=>{const n=`${m.name}, ${show(m.on)}`;return `<tr><td><b>${esc(m.name)}</b></td>
   <td><label class="check"><input type="checkbox" data-mp="${esc(m.id)}" ${m.p?'checked':''} aria-label="יש פרוטוקול חתום: ${esc(n)}"><span>יש</span></label></td><td>${esc(show(m.on))}</td><td>${pill(m.st==='missing'?['חסר פרוטוקול','st-blocked']:m.st==='done'?['יש פרוטוקול','on']:VIEW[m.st])}</td>
   <td>${m.st==='plan'?MosditReminders.button({id:taskKey(a,'m'+m.id),title:`${m.name}, ${a.name}`,from:m.on},'link'):''} ${fileCell('m'+m.id,n)} <button class="link" type="button" data-md="${esc(m.id)}" data-ask="${esc(n)}">מחיקה</button></td></tr>`}).join('')}</tbody></table></div>`:''}</section>

  <section class="sec"><h2>שינויים שמדווחים לרשם</h2><p class="note">${esc(A.CHANGE.rule)} ${source(A.CHANGE)}</p>
  <form class="panel" id="cf" novalidate><div class="fl"><label class="f">מה השתנה<select id="ck">${opts(A.CHANGES,'board')}</select></label><label class="f">תאריך ההחלטה או האירוע<input id="co" ${DATE} max="${today}"></label></div><div class="row"><button class="btn g" type="submit">הוספת שינוי</button></div></form>
  ${e.changes.length?`<div class="scroll amw"><table class="rt amt"><thead><tr><th>שינוי</th><th>תאריך השינוי</th><th>דווח בתאריך</th><th>עד מתי</th><th>פעולות</th></tr></thead><tbody>${e.changes.map(c=>{const n=`${c.name}, ${show(c.on)}`;return `<tr><td><b>${esc(c.name)}</b></td><td>${esc(show(c.on))}</td>
   <td><input ${DATE} data-cd="${esc(c.id)}" value="${esc(c.d||'')}" aria-label="דווח לרשם בתאריך: ${esc(n)}"></td><td>${esc(show(c.due))}<br>${pill(c.after?['דווח באיחור','st-pending']:c.st==='done'?['דווח','on']:c.st==='late'?VIEW.late:['לדווח','st-pending'])}</td>
   <td>${actions(a,{id:'c'+c.id,title:'הודעה לרשם: '+c.name,due:c.due,st:c.st})} ${fileCell('c'+c.id,n)} <button class="link" type="button" data-cx="${esc(c.id)}" data-ask="${esc(n)}">מחיקה</button></td></tr>`}).join('')}</tbody></table></div>`:''}</section>

  <section class="sec"><h2>מסמכים ומינויים קבועים</h2>
  <div class="scroll amw"><table class="rt amt"><thead><tr><th>מה</th><th>סטטוס</th><th>בתוקף עד</th><th>מצב</th><th>קובץ במכשיר</th></tr></thead><tbody>
  ${e.keep.map(k=>`<tr><td>${desc(k)}</td><td><select data-ks="${k.id}" aria-label="סטטוס: ${esc(k.name)}">${opts({'':'לא סומן',have:'יש',missing:'חסר',na:'לא רלוונטי'},k.s)}</select></td>
   <td>${k.exp?`<input ${DATE} data-kx="${k.id}" value="${esc(k.x)}" aria-label="בתוקף עד: ${esc(k.name)}" ${k.s==='have'?'':'disabled'}>`:'—'}</td><td>${pill(k.st==='soon'?['פג בקרוב','st-pending']:VIEW[k.st])}</td><td>${fileCell('k-'+k.id,k.name)}</td></tr>`).join('')}</tbody></table></div></section>
  <div class="row"><button class="btn l" type="button" id="acp">העתקת סיכום</button>${a.rec&&!a.org?`<button class="btn g" type="button" id="adl" data-ask="תיק העמותה ${esc(a.name)} והקבצים שלו במכשיר הזה">מחיקת התיק</button>`:''}</div>`;

  bindMove(box,a,draw);
  /* only to look at: the year may be chosen, and a file of this browser may be attached */
  if(a.ro){box.querySelectorAll('#mf,#cf,[data-md],[data-cx]').forEach(x=>x.hidden=true);box.querySelectorAll('#ap,[data-ys],[data-yd],[data-ks],[data-kx],[data-mp],[data-cd],#mf *,#cf *').forEach(x=>x.disabled=true)}
  const q=s=>box.querySelector(s),each=(s,fn)=>box.querySelectorAll(s).forEach(fn);
  const put=async(change,focus,typed)=>{if(await save(a,change)||!typed)draw(focus)}; // a form that was not saved keeps what was typed
  q('#ay').onchange=ev=>{yr=+ev.target.value;draw('#ay')};
  /* a year still being typed is not a date yet */
  const date=(el,fn)=>{el.onchange=()=>{if(!el.value||okDate(el.value))fn(el.value)}};
  date(q('#ap'),v=>put(r=>{const o=r.y[yr]=r.y[yr]||{};if(v)o.a=v;else delete o.a;if(!v&&!Object.keys(o.m||{}).length)delete r.y[yr]},'#ap'));
  each('[data-ys]',s=>s.onchange=()=>{const id=s.dataset.ys;put(r=>{const o=mark(r,yr,id);if(s.value){o.s=s.value;if(s.value!=='done')delete o.d}else delete r.y[yr].m[id];if(!Object.keys(r.y[yr].m).length&&!r.y[yr].a)delete r.y[yr]},`[data-ys="${id}"]`)});
  each('[data-yd]',d=>date(d,v=>{const id=d.dataset.yd;put(r=>{const o=mark(r,yr,id);o.s='done';if(v)o.d=v;else delete o.d},`[data-yd="${id}"]`)}));
  each('[data-ks]',s=>s.onchange=()=>{const id=s.dataset.ks;put(r=>{if(!s.value)delete r.docs[id];else r.docs[id]={s:s.value,x:s.value==='have'&&r.docs[id]&&r.docs[id].x||''}},`[data-ks="${id}"]`)});
  each('[data-kx]',d=>date(d,v=>{const id=d.dataset.kx;put(r=>{r.docs[id]={s:'have',x:v}},`[data-kx="${id}"]`)}));
  const full=k=>Object.keys(a.rec&&a.rec[k]||{}).length>=300&&(H.toast('אפשר לרשום עד 300 שורות. מחקו שורות ישנות.'),true);
  q('#mf').onsubmit=ev=>{ev.preventDefault();const on=q('#mo').value,k=q('#mk').value;if(!okDate(on)){H.toast('בחרו את תאריך הישיבה.');return q('#mo').focus()}if(!full('mt'))put(r=>{if(!twice(r.mt,k,on))r.mt[newId()]={k,on}},'#mk',true)};
  q('#cf').onsubmit=ev=>{ev.preventDefault();const on=q('#co').value,k=q('#ck').value;if(!okDate(on)){H.toast('בחרו את תאריך השינוי.');return q('#co').focus()}if(on>today)return H.toast('תאריך השינוי עוד לא הגיע.');if(!full('ev'))put(r=>{if(!twice(r.ev,k,on))r.ev[newId()]={k,on}},'#ck',true)};
  each('[data-mp]',c=>c.onchange=()=>put(r=>{if(r.mt[c.dataset.mp])r.mt[c.dataset.mp].p=c.checked},`[data-mp="${c.dataset.mp}"]`));
  each('[data-cd]',d=>date(d,v=>put(r=>{const o=r.ev[d.dataset.cd];if(o){if(v)o.d=v;else delete o.d}},`[data-cd="${d.dataset.cd}"]`)));
  const drop=(k,id,f,focus)=>async()=>{if(await save(a,r=>{delete r[k][id]})!==false)await dropFiles(ftype(a.no,f+id));draw(focus)};
  each('[data-md]',b=>b.onclick=drop('mt',b.dataset.md,'m','#mk'));each('[data-cx]',b=>b.onclick=drop('ev',b.dataset.cx,'c','#ck'));
  each('[data-at]',b=>b.onclick=async()=>{b.disabled=true;const id=b.dataset.at,l=y.rows.find(r=>id===`y${y.y}-${r.id}`),c=e.changes.find(x=>id==='c'+x.id);
    const t=l?{name:`${l.name} (שנת הדוח ${y.y})`,due:l.due}:{name:'הודעה לרשם: '+c.name,due:c.due};
    if(await MosditApp.putTask({kind:'task',key:taskKey(a,id),name:`${t.name}, ${a.name}`.slice(0,200),src:'ext',done:false,due:t.due,amuta:String(a.no),ts:Date.now()})){H.toast('נוסף למשימות שלך');draw()}else b.disabled=false});
  each('[data-fa]',i=>i.onchange=async()=>{const f=i.files[0];if(!f)return;if(f.size>50*1048576)return H.toast('הקובץ גדול מ-50 MB. בחרו קובץ קטן יותר');
    try{if(await LocalFiles.twin(uid,{month:'',type:ftype(a.no,i.dataset.fa)},f)){i.value='';return H.toast('הקובץ הזה כבר מצורף')}
      await LocalFiles.add(uid,{month:'',type:ftype(a.no,i.dataset.fa),name:f.name},f);await loadFiles();H.toast('הקובץ נשמר במכשיר הזה');draw(`[data-fa="${i.dataset.fa}"]`)}catch(er){H.toast('השמירה נכשלה. ייתכן שאין מספיק מקום במכשיר.')}});
  each('[data-fo]',b=>b.onclick=()=>LocalFiles.download(uid,b.dataset.fo));
  each('[data-fd]',b=>b.onclick=async()=>{await LocalFiles.del(uid,b.dataset.fd);await loadFiles();H.toast('הקובץ נמחק מהמכשיר');draw()});
  q('#acp').onclick=()=>MosditExport.copy([`תיק עמותה: ${a.name} (${a.no}), ${show(today)}`,
    ...[['באיחור',e.late],['בחודש הקרוב',e.soon]].filter(x=>x[1].length).map(([n,l])=>`${n}:\n${l.map(t=>`- ${t.title}, עד ${show(t.due)}`).join('\n')}`),
    ...(e.gaps.length?['חסרים:\n'+e.gaps.map(g=>'- '+g).join('\n')]:[]),...(e.next?[`המועד הבא: ${e.next.title}, ${show(e.next.due)}`]:[])].join('\n'),'הסיכום הועתק');
  const rm=q('#adl');if(rm)rm.onclick=async()=>{await line;if(await H.del('amuta-'+a.no)===false)return;await dropFiles(ftype(a.no,''),true);H.toast('התיק נמחק');draw('#am')}}

/* The text of a row in the account's data file. */
function text(r){const e=evaluate(r,Lic().todayIL()),d=x=>x.d?' '+x.d:'';
  return [...e.years.flatMap(y=>y.rows.filter(l=>l.s).map(l=>`${y.y} ${l.name}: ${VIEW[l.s][0]}${d(l)}`)),...e.meets.map(m=>`${m.name} ${m.on}${m.p?', יש פרוטוקול':''}`),...e.changes.map(c=>`${c.name} ${c.on}${c.d?', דווח '+c.d:''}`),...e.keep.filter(k=>k.s).map(k=>`${k.name}: ${VIEW[k.s][0]}${k.x?' עד '+k.x:''}`)].join('; ')}
window.MosditAmuta=Object.freeze({evaluate,page,text,init:h=>{H=h},clear(){cur='';yr=0;uid='';files=[];line=Promise.resolve()}});
})();
