/* filedrop.js: one place for files (M-231): the screen #file-drop, and a file that is dropped anywhere on the site.
   The kind comes from filekind.js. The file then goes to the screen that takes it, through that screen's own file field,
   so its own reading, preview and checks run and there is no second reader. Nothing is saved from here:
   - a screen that shows a preview, or that keeps the file in the page only, reads the file as soon as it opens;
   - a screen that keeps what it reads (a bank account) waits for a button that says where the file goes (ask).
   The files are held in the page's memory until the user leaves, and are never sent or written. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MAX=20,main=()=>document.querySelector('#main');
/* where each kind goes. topic: the screen (and its license), tab: the button of its tab, input: its file field, name: what the
   button says. many: the field takes several files. wait: what is missing while the field is not there.
   ask: one button for each field, box: the part of the screen that belongs to a field, with its name in h2.
   A kind that has no input only opens the screen, and the file is chosen there. */
const NOLIST='קודם פותחים כאן רשימה למוסד ולשנה, ואז הקובץ ייקרא.';
const TO={
  mucarim:[{topic:'budget',tab:'[data-bt=calc]',input:'#bm',name:'תקציב חודשי'},{topic:'budget',tab:'[data-bt=parts]',input:'#cf',name:'רכיב לפי חודש',many:true}],
  sacal:[{topic:'budget',tab:'[data-bt=calc]',input:'#bs',name:'תקציב חודשי'},{topic:'students',tab:'[data-st=fund]',input:'#gf',name:'מצבת מול התקצוב'}],
  mitar:[{topic:'mitar',input:'#mf',name:'ניתוח תשלומי מיתר',many:true}],
  bank:[{topic:'cash',tab:'[data-ct=bank]',input:'[data-f=file]',name:'מצב הבנקים',many:true,ask:true,box:'[data-a]',wait:'קודם מוסיפים כאן חשבון בנק, ואז בוחרים לאיזה חשבון הקובץ שייך.'},{topic:'mitar',input:'#rb',name:'התאמה למיתר'}],
  pupils:[{topic:'students',tab:'[data-st=list]',input:'#sx',name:'מצבת תלמידים'}],
  salary:[{topic:'orgbudget',input:'#oq',name:'תקציב שנתי',wait:'קודם פותחים כאן תקציב למוסד ולשנה, ואז הקובץ ייקרא.'}],
  suppliers:[{topic:'payments',tab:'[data-pt=list]',input:'#sx',name:'תשלומים וקובץ מס״ב'}],
  trial:[{topic:'strength',name:'מודל איתנות'}],
  staff:[{topic:'people',tab:'[data-pt=card]',input:'#px-f',name:'פרטי עובדים',wait:'קודם פותחים כאן את פרטי העובדים בסיסמה, ואז הקובץ ייקרא.'},{topic:'timetable',tab:'[data-tt=load]',input:'#xf',name:'מערכת שעות'}],
  parents:[{topic:'parents',tab:'[data-qt=pay]',input:'#yi-f',name:'תשלומי הורים, תשלומים',wait:NOLIST},{topic:'parents',tab:'[data-qt=kids]',input:'#ki-f',name:'תשלומי הורים, תלמידים',wait:NOLIST}]};
let L=[],gen=0,H=null,wait=null,watch=null,n=0;
const may=t=>window.MosditApp.canOpen(t.topic);
const kindName=k=>window.MosditFileKind.KINDS[k].name;

/* ---------- the list ---------- */
async function take(files){
  const g=gen,room=MAX-L.length,add=[...files].slice(0,Math.max(0,room)).map(f=>({id:++n,f,name:String(f.name||'קובץ'),k:'',r:null,sent:''}));
  L.push(...add);if(files.length>room)H.toast(`אפשר עד ${MAX} קבצים יחד`);
  if(location.hash==='#file-drop')draw();else location.hash='file-drop';
  for(const x of add){const r=await window.MosditFileKind.read(x.f,H);if(g!==gen)return;if(!L.includes(x))continue;x.r=r;if(r.sure&&!x.k)x.k=r.list[0];draw()}}
/* the code and the month at the start of the names that the Ministry gives. Files of two institutions or months stay apart */
const tag=x=>(x.name.match(/^0*(\d{1,9})_(\d{1,2})_(\d{4})/)||[]).slice(1).join('_');
/* files that one screen takes together: [{t, files:[{x,t}]}] */
function groups(ready){const out=[];
  ready.forEach(x=>{const t=TO[x.k][0],y=tag(x),g=t.input&&out.find(o=>o.t.topic===t.topic&&o.t.tab===t.tab&&o.files.every(z=>(t.many&&z.t===t||z.t.input!==t.input)&&(t.many||!y||!tag(z.x)||tag(z.x)===y)));
    if(g)g.files.push({x,t});else out.push({t,files:[{x,t}]})});return out}
const state=x=>{const r=x.r;if(!r)return 'קורא את הקובץ…';if(r.none)return esc(r.stop);
  const what=[r.when,r.n>1?`${H.nf0.format(r.n)} ${r.who}`:''].filter(Boolean).join(' · ');
  if(r.sure)return `<b>זוהה: ${esc(kindName(r.list[0]))}.</b>${what?' '+esc(what)+'.':''}`;
  return `<span class="pill st-pending">לא ברור</span> ${esc(r.why)}${r.list.length?` ייתכן שזה: ${r.list.map(k=>esc(kindName(k))).join(', ')}.`:''}`};
const blocked=x=>x.r&&x.r.stop&&(x.r.none||x.k===x.r.list[0]);
function draw(){const b=main()&&main().querySelector('#fdl');if(!b)return;
  const at=document.activeElement&&b.contains(document.activeElement)&&document.activeElement.dataset.fk;
  const ready=L.filter(x=>x.r&&x.k&&!blocked(x)),G=groups(ready.filter(x=>!x.sent)),also=x=>TO[x.k].slice(1).filter(may);
  const row=x=>{const all=Object.keys(window.MosditFileKind.KINDS),first=x.r?x.r.list:[],order=[...first,...all.filter(k=>!first.includes(k))],more=x.k&&!blocked(x)?also(x):[];
    return `<li class="panel sec" data-id="${x.id}"><p><b><bdi>${esc(x.name)}</bdi></b> <button class="link" type="button" data-x="${x.id}" aria-label="הסרת הקובץ ${esc(x.name)} מהרשימה">הסרה</button></p><p>${state(x)}</p>
      ${x.r&&!x.r.none?`${x.r.stop&&x.k===x.r.list[0]?`<p class="warnline">${esc(x.r.stop)}</p>`:''}<label class="f">מה יש בקובץ<select data-fk="${x.id}"><option value="">${x.r.sure?'לא ידוע':'בחרו מה יש בקובץ'}</option>${order.map(k=>`<option value="${k}" ${k===x.k?'selected':''}>${esc(kindName(k))}</option>`).join('')}</select></label>
      ${x.sent?`<p class="note">הועבר למסך „${esc(x.sent)}”. <button class="link" type="button" data-again="${x.id}">העברה שוב</button></p>`:''}${more.map(t=>`<button class="link" type="button" data-to="${x.id}.${TO[x.k].indexOf(t)}">פתיחה במקום זאת ב„${esc(t.name)}”</button>`).join(' ')}`:''}</li>`};
  b.innerHTML=(G.length?`<div class="panel sec"><h2>מה עושים עם הקבצים</h2>${G.map((g,i)=>{const names=g.files.map(z=>`<bdi>${esc(z.x.name)}</bdi>`).join(', ');
      return !may(g.t)?`<p>${names}: המסך „${esc(g.t.name)}” לא כלול ברישיון שלך.</p>`:g.t.input?`<div class="row"><button class="btn" type="button" data-fgo="${i}">פתיחה במסך „${esc(g.t.name)}”</button></div><p class="note">${names}</p>`:`<div class="row"><a class="btn g" href="#${g.t.topic}" style="text-decoration:none">למסך „${esc(g.t.name)}”</a></div><p class="note">${names}: את הקובץ הזה בוחרים במסך עצמו.</p>`}).join('')}</div>`:'')
    +(L.length?`<ul style="list-style:none;padding:0;margin:0">${L.map(row).join('')}</ul>`:'');
  const say=main().querySelector('#fds'),wait_=L.filter(x=>!x.r).length,ask=L.filter(x=>x.r&&!x.r.none&&!x.k).length;
  say.textContent=!L.length?'':wait_?'קורא את הקבצים…':ask?`צריך לבחור מה יש ב${ask===1?'קובץ אחד':'-'+ask+' קבצים'}.`:'';
  const find=id=>L.find(x=>String(x.id)===String(id)),each=(s,f)=>b.querySelectorAll(s).forEach(f);
  each('[data-fk]',e=>e.onchange=()=>{const x=find(e.dataset.fk);x.k=e.value;x.sent='';draw()});
  each('[data-x]',e=>e.onclick=()=>{L=L.filter(x=>x!==find(e.dataset.x));draw();main().querySelector('#fdi').focus()});
  each('[data-again]',e=>e.onclick=()=>{find(e.dataset.again).sent='';draw()});
  each('[data-to]',e=>e.onclick=()=>{const [id,i]=e.dataset.to.split('.'),x=find(id),t=TO[x.k][+i];send(t,[{x,t}])});
  each('[data-fgo]',e=>e.onclick=()=>{const g=G[+e.dataset.fgo];send(g.t,g.files)});
  if(at){const e=b.querySelector(`[data-fk="${at}"]`);if(e)e.focus()}}
function page(m){
  m.innerHTML=`<h1>קליטת קבצים</h1><p class="lead">בוחרים קובץ או גוררים אותו לכאן, והמערכת מזהה מה יש בו ופותחת אותו במסך המתאים. שום דבר לא נכנס לנתונים בלי אישור במסך עצמו.</p>
   <div class="panel fdz" id="fdz"><label class="f">קבצים, אפשר כמה יחד<input id="fdi" type="file" accept=".xlsx,.xls,.csv" multiple></label><p class="note">מזוהים קובצי MUCARIM ו-SACAL, תשלומים ממיתר, תנועות בנק, מצבת תלמידים, דוח עלות שכר ורשימת ספקים. הקבצים נקראים בדפדפן ולא נשלחים לשרת.</p><p id="fds" role="status"></p></div><div id="fdl"></div>`;
  m.querySelector('#fdi').onchange=e=>{const f=[...e.target.files];e.target.value='';if(f.length)take(f)};draw()}

/* ---------- handing over ---------- */
const give=(input,files)=>{const d=new DataTransfer();files.forEach(f=>d.items.add(f));input.files=d.files;input.dispatchEvent(new Event('change',{bubbles:true}))};
function send(t,files){wait={t,files};if(location.hash==='#'+t.topic)window.MosditApp.route();else location.hash=t.topic}
const stop=()=>{if(watch)watch.disconnect();watch=null};
/* after every change of screen (route in app.js). The field may come later, when the screen has read what it keeps */
function arrived(m,id){stop();const w=wait;wait=null;if(!w||w.t.topic!==id||!may(w.t))return;
  const t=w.t,p=document.createElement('div');p.className='panel sec';p.dataset.handed='1';const h=m.querySelector('.lead')||m.querySelector('h1');if(h)h.after(p);else m.prepend(p);
  const names=w.files.map(z=>`<bdi>${esc(z.x.name)}</bdi>`).join(', '),back=' <a href="#file-drop">חזרה לקבצים</a>';let done=false,last='';
  const say=(s,btn='')=>{const x=s+btn;if(x===last)return;last=x;p.innerHTML=`<p role="status">${names}: ${s}${back}</p>${btn}`};
  const over=where=>{done=true;stop();w.files.forEach(z=>z.x.sent=t.name);say(where)};
  /* the tabs too may come later: a screen that waits for its first list has none yet, or has buttons that do nothing yet (the
     bank screen). So a press counts only when the tab has opened, and until then it is tried again after every change */
  let tabbed=!t.tab,busy=false;const open=()=>{const b=m.querySelector(t.tab);return !!b&&b.getAttribute('aria-pressed')==='true'};
  const toTab=()=>{if(tabbed||busy)return;const b=m.querySelector(t.tab);if(!b)return;if(!open()){busy=true;b.click();busy=false}tabbed=open()};
  const look=()=>{if(done||!m.isConnected)return stop();toTab();
    const I=[...m.querySelectorAll(t.input)];if(!I.length)return say(esc(t.wait||'המסך נטען…'));
    if(!t.ask){const all=w.files.map(z=>[m.querySelector(z.t.input),z]);if(all.some(a=>!a[0]))return;
      over('הקובץ נקרא במסך הזה. בודקים אותו כאן למטה.');
      const by=new Map();all.forEach(([i,z])=>by.set(i,[...(by.get(i)||[]),z.x.f]));by.forEach((f,i)=>give(i,f));const i=all[0][0],d=i.closest('details');if(d)d.open=true;i.scrollIntoView({block:'center'});return}
    const own=i=>{const b=i.closest(t.box),h=b&&b.querySelector('h2'),c=h&&h.firstChild;return c?c.textContent.trim():''};
    say('עוד לא נקלט. בחרו לאיזה חשבון הוא שייך.',`<div class="row">${I.map((i,k)=>`<button class="btn g" type="button" data-in="${k}">קליטה לחשבון „${esc(own(i))}”</button>`).join('')}</div>`);
    p.querySelectorAll('[data-in]').forEach(e=>e.onclick=()=>{const i=[...m.querySelectorAll(t.input)][+e.dataset.in],nm=own(i);over(`הועבר לחשבון „${esc(nm)}”. מה שנקלט רשום ליד החשבון.`);give(i,w.files.map(z=>z.x.f))})};
  watch=new MutationObserver(M=>{if(M.some(x=>!p.contains(x.target)))look()});watch.observe(m,{childList:true,subtree:true});look()}

/* ---------- a file dropped anywhere ---------- */
/* Without this the browser opens the file instead of the site, and what was typed is lost. A field takes what is dropped on
   it or on its label, and a screen with a place of its own keeps it. Elsewhere the file goes to #file-drop. */
const APART=['#strength','#audit'];
const isFile=e=>e.dataTransfer&&[...e.dataTransfer.types].includes('Files');
const field=e=>{const l=e.target.closest&&e.target.closest('label'),i=e.target.matches&&e.target.matches('input[type=file]')?e.target:l&&l.querySelector('input[type=file]');return i&&!i.disabled?i:null};
document.addEventListener('dragover',e=>{if(!isFile(e)||e.defaultPrevented)return;e.preventDefault();const z=document.querySelector('#fdz');if(z)z.classList.add('over')});
document.addEventListener('dragleave',e=>{const z=document.querySelector('#fdz');if(z&&!e.relatedTarget)z.classList.remove('over')});
document.addEventListener('drop',e=>{const z=document.querySelector('#fdz');if(z)z.classList.remove('over');
  if(!isFile(e)||e.defaultPrevented)return;const i=field(e);if(i&&i===e.target)return;e.preventDefault();
  const f=[...e.dataTransfer.files];if(!f.length||!H||document.body.classList.contains('locked')||document.querySelector('dialog[open]'))return;
  if(i&&i.id!=='fdi')return give(i,i.multiple?f:f.slice(0,1));
  /* these two screens do not keep what was typed when the user leaves them */
  if(APART.includes(location.hash))return H.toast('גררו את הקובץ אל השדה שלו במסך');
  take(f)});
/* A file that was corrected and saved under its own name is chosen again: the browser says nothing when the choice did not change, and the
   screen would keep showing what was wrong before. So the field is emptied when its window opens, and gets its files back if nothing was chosen. The two screens of the strength check stay as they are */
const held=new WeakMap(),isField=i=>i&&i.matches&&i.matches('input[type=file]');
document.addEventListener('click',e=>{const i=e.target;if(!isField(i)||e.defaultPrevented||i.disabled||!i.files.length||APART.includes(location.hash))return;const d=new DataTransfer();[...i.files].forEach(f=>d.items.add(f));held.set(i,d.files);i.value=''});
document.addEventListener('cancel',e=>{const i=e.target,f=isField(i)&&held.get(i);if(f&&!i.files.length)i.files=f},true);
document.addEventListener('change',e=>{if(isField(e.target))held.delete(e.target)},true);
window.MosditFiles=Object.freeze({init(h){H=h},page,arrived,take,reset(){gen++;L=[];wait=null;stop()}});
})();
