/* errors.js: when a screen fails, the user is told so and can write to the admin, and the admin sees which screens fail
   (supabase/client-errors.sql, screen #errors). Sent: the version, the screen, the place in the code, and what kind of
   error it was. Never what was typed: text of our own errors is not sent, only that of the browser, without the values in
   it. The database strips quoted text, numbers, addresses and Hebrew once more, and does not record who the user was. */
(function(){
"use strict";
/* the ?v= of these files. An older page from the cache is loaded again, once (fresh.test.js) */
const BUILD=101,asked=+(/\?v=(\d+)/.exec((document.currentScript||{}).src)||[])[1];
window.MOSDIT_BUILD=BUILD;if(window.MosditErrors)return;   // later.js only asked which version the site has now
if(asked<BUILD)try{const s=sessionStorage;if(+s.fresh!==BUILD){s.fresh=BUILD;location.reload()}}catch(e){}
const MAX=5,seen=new Set();   // at most 5 different errors for each page load
const ver=()=>((window.MOSDIT_VERSIONS||[])[0]||{v:''}).v;
const screen=()=>location.hash.replace(/^#/,'').replace(/^t-.*/,'t').split(/[/?&=]/)[0]||'dashboard';
/* What may be sent of an error. The browser's own errors speak of the code, but may quote a value, so every quoted piece goes. */
const NATIVE=/^(TypeError|ReferenceError|RangeError|SyntaxError|InternalError|URIError)$/;
function words(e,text){
  const name=/^[A-Za-z]{1,40}$/.test(e&&e.name||'')?e.name:(/^(?:Uncaught )?([A-Za-z]{1,40}Error)\b/.exec(text)||[])[1]||'Error';
  if(!NATIVE.test(name))return name;
  const t=String(e&&e.message||text).slice(0,500).replace(/^(Uncaught )?[A-Za-z]+Error: /,'');
  if(/JSON/.test(t))return name+': JSON';
  return (name+': '+t.replace(/".*"/gs,'~').replace(/`.*`/gs,'~').replace(/(^|[^A-Za-z])'.*'/gs,'$1~').replace(/["`].*$/s,'~').replace(/(^|[^A-Za-z])'[^']*$/s,'$1~').replace(/[“”„«»‘].*$/s,'~').replace(/\?[\w%]\S*/g,'~').replace(/^Cannot convert .* to /s,'Cannot convert ~ to ')).slice(0,200)}
/* true: a fault of the site, new on this page or not. false: no network, a browser extension, or nobody is signed in */
function report(e,text,place){
  const raw=String(e&&e.message||text||'');
  if(!raw&&!e||/Failed to fetch|NetworkError|Load failed|^Script error|ResizeObserver loop|not in the sample institution/i.test(raw)||/extension:/.test(place)||document.body.classList.contains('locked'))return false;
  const m=words(e,raw),k=m+place;
  if(!seen.has(k)&&seen.size<MAX){seen.add(k);send(place,m)}
  return true}
/* a file of the site that the server does not have (assets/later.js) */
function missing(src){const p=file(src)+':0:0',k='missing'+p;if(!seen.has(k)&&seen.size<MAX&&!document.body.classList.contains('locked')){seen.add(k);send(p,'Error: file not found')}}
function send(place,m){try{Promise.resolve(window.Backend.logClientError(ver(),screen(),place,m)).catch(()=>{})}catch(e){}}
/* The database failed: only its code. Left out: a refusal, a message of our own, an expired sign-in, and a file of supabase/ that was not run yet. */
const EXPECTED=/^(42501|P0001|42P01|42703|42883|PGRST(116|2\d\d|3\d\d))$/;
const isDb=c=>/^(PGRST\d{3}|[0-9A-Z]{5})$/.test(c)&&/\d/.test(c);
function server(e){const c=String(e&&e.code||'');if(!isDb(c)||EXPECTED.test(c)||document.body.classList.contains('locked'))return;
  const k='db:'+c;if(!seen.has(k)&&seen.size<MAX){seen.add(k);send(k,'Database error')}}

const file=u=>String(u||'').split('?')[0].split('/').pop();
const fromStack=s=>{const m=/((?:https?|[a-z-]*extension):\/\/[^\s)]+?)(?:\?[^\s:)]*)?:(\d+):(\d+)/.exec(String(s||''));return m?(/extension:/.test(m[1])?'extension:':file(m[1])+':'+m[2]+':'+m[3]):''};
addEventListener('error',e=>{if(e.message&&report(e.error,e.message,/extension:/.test(e.filename||'')?'extension:':file(e.filename)+':'+e.lineno+':'+e.colno))tell()});
addEventListener('unhandledrejection',e=>{const r=e.reason;if(!r)return;
  if(isDb(String(r.code||''))&&!(r instanceof TypeError)){server(r);if(!document.body.classList.contains('locked'))tell();return}
  if(report(r instanceof Error?r:null,r&&r.message||r,fromStack(r&&r.stack)))tell()});

/* ---- what the user sees ---- */
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nameOf=id=>id==='t'?'נושא אישי':({dashboard:'המסך הראשי',admin:'ניהול משתמשים',account:'חשבון ואבטחה',support:'פנייה למנהל המערכת',activity:'היסטוריה',members:'אנשי המוסד והרשאות',search:'חיפוש',versions:'גרסאות',errors:'תקלות באתר'})[id]||window.MosditApp&&window.MosditApp.topicName&&window.MosditApp.topicName(id)||id;
const ACTS='<div class="row" style="justify-content:center;margin-top:14px"><button class="btn" type="button" data-again>ניסיון נוסף</button> <button class="btn g" type="button" data-write>דיווח למנהל המערכת</button></div>';
const write=()=>window.MosditSupport.report(`תקלה במסך „${nameOf(screen())}”, גרסה ${ver()}, ${new Date().toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'})}.\nמה ניסיתי לעשות: `);
const wire=(box,again)=>{const a=box.querySelector('[data-again]');if(a)a.onclick=again;box.querySelector('[data-write]').onclick=write};
/* the screen did not open: a message in its place */
function broken(m){
  m.innerHTML=`<h1>המסך לא נפתח</h1><div class="empty" role="alert">קרתה תקלה במסך „${esc(nameOf(screen()))}”. מה שכבר שמרתם לא נמחק, ושאר המסכים עובדים.<br>התקלה נרשמה בלי שמות ובלי נתונים. אם היא חוזרת, כתבו לנו מה ניסיתם לעשות.${ACTS}</div>`;
  wire(m,()=>window.MosditApp.route())}
/* a fault after the screen opened. One that never finished loading is replaced; otherwise only a line on top, and what was typed stays */
function tell(){
  const m=document.querySelector('#main');if(!m||m.querySelector('[data-fault]'))return;
  if(/טוען/.test(m.textContent)&&!m.querySelector('input,select,textarea,button,table'))return broken(m);
  const d=document.createElement('div');d.className='empty';d.dataset.fault='1';d.setAttribute('role','alert');d.style.marginBottom='18px';
  d.innerHTML='משהו בפעולה האחרונה לא עבד. מה שהקלדתם נשאר במסך. כדאי לבדוק את התוצאה לפני שמשתמשים בה.<div class="row" style="justify-content:center;margin-top:14px"><button class="btn g" type="button" data-write>דיווח למנהל המערכת</button> <button class="btn g" type="button" data-close>סגירה</button></div>';
  m.prepend(d);wire(d);d.querySelector('[data-close]').onclick=()=>d.remove();
  if(d.getBoundingClientRect().bottom<0)window.MosditAuth.toast('משהו לא עבד. הפרטים בראש המסך.')}
/* route() in app.js: a screen that threw while it was being drawn */
function failed(m,e){console.error(e);report(e,'',fromStack(e&&e.stack));broken(m)}

/* ---- the admin ---- */
const dt=v=>new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'});
const times=n=>n===1?'פעם אחת':`${n} פעמים`;
/* the rows of the database, one for each screen and version: the version of this page first, and in it the screen that failed most */
function sum(rows){const g={};for(const r of rows){const k=r.version+'|'+r.screen,x=g[k]=g[k]||{version:r.version,screen:r.screen,hits:0,kinds:0,last:''};x.hits+=r.hits;x.kinds++;if(r.last_at>x.last)x.last=r.last_at}
  const now=ver();return Object.values(g).sort((a,b)=>(b.version===now)-(a.version===now)||b.version.localeCompare(a.version,'en',{numeric:true})||b.hits-a.hits||a.screen.localeCompare(b.screen))}
async function page(m,back){
  back=back||(()=>{location.hash='admin'});
  if(!window.MosditAuth.isAdmin()){m.innerHTML='<h1>תקלות באתר</h1><div class="empty">אין לך הרשאה לעמוד הזה.</div>';return}
  m.innerHTML=`<h1>תקלות באתר</h1><p class="lead">שגיאות טכניות שקרו אצל משתמשים, לפי מסך וגרסה. לא נרשם אצל מי הן קרו או מה הוקלד. מה שלא חזר 90 יום נמחק לבד.</p>
  <div class="seg"><button id="eback" class="btn g">חזרה לניהול משתמשים</button> <button id="eclear" class="btn g" hidden data-ask="רשימת התקלות">טופל, ניקוי הרשימה</button></div><div id="elist"><p class="note">טוען…</p></div>`;
  m.querySelector('#eback').onclick=back;
  const box=m.querySelector('#elist'),clear=m.querySelector('#eclear');
  let rows;try{rows=await window.Backend.errorList()}catch(e){box.innerHTML='<div class="empty">אי אפשר לטעון את הרשימה. רעננו את הדף. אם זה חוזר, ייתכן שהרישום עוד לא הופעל במסד הנתונים.</div>';return}
  if(!rows.length){box.innerHTML='<div class="empty">אין תקלות רשומות.</div>';return}
  const now=ver(),what=r=>r.place.startsWith('db:')?'שגיאה במסד הנתונים':r.place==='more'?'תקלות נוספות במסך, בלי פירוט':r.message;
  box.innerHTML=`<div class="scroll"><table><thead><tr><th>מסך</th><th>גרסה</th><th>כמה פעמים</th><th>סוגי תקלות</th><th>פעם אחרונה</th></tr></thead><tbody>${sum(rows).map(r=>`<tr><td>${esc(nameOf(r.screen))}</td><td>${esc(r.version)}${r.version===now?'':'<br><small>לא הגרסה הנוכחית</small>'}</td><td>${esc(times(r.hits))}</td><td>${esc(r.kinds)}</td><td>${esc(dt(r.last))}</td></tr>`).join('')}</tbody></table></div>
  <details style="margin-top:18px"><summary>פירוט טכני, מהחדשה לישנה</summary><div class="scroll"><table><thead><tr><th>פעם אחרונה</th><th>כמה פעמים</th><th>מסך</th><th>גרסה</th><th>השגיאה</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(dt(r.last_at))}</td><td>${esc(r.hits)}</td><td>${esc(nameOf(r.screen))}</td><td>${esc(r.version)}</td><td dir="auto">${esc(what(r))}<br><small dir="ltr">${esc(r.place)}</small></td></tr>`).join('')}</tbody></table></div></details>`;
  clear.hidden=false;
  clear.onclick=async()=>{clear.disabled=true;try{await window.Backend.errorClear();await page(m,back)}catch(e){clear.disabled=false;window.MosditAuth.toast(window.MosditAuth.heb(e))}};
}
/* how many screens failed in the last day, or 0 when it is not known. Only an admin gets rows */
async function recent(){try{const t=Date.now()-864e5;return new Set((await window.Backend.errorList()).filter(r=>new Date(r.last_at)>t).map(r=>r.screen)).size}catch(e){return 0}}
/* a line on the admin's dashboard */
function notice(at){if(!at||!window.MosditAuth.isAdmin())return;
  recent().then(n=>{if(n&&at.isConnected)at.insertAdjacentHTML('beforebegin',`<p class="note" data-faults>ב-24 השעות האחרונות נרשמו תקלות אצל משתמשים ${n===1?'במסך אחד':`ב-${n} מסכים`}. <a href="#errors">לרשימה</a></p>`)})}
window.MosditErrors=Object.freeze({page,failed,server,missing,recent,notice});
})();
