/* errors.js: records technical errors from the browser (supabase/client-errors.sql) and shows them to the admin.
   Sends the version, the screen, the place in the code and the error text. The database also strips numbers,
   addresses, quoted text and Hebrew, and does not record who the user was. */
(function(){
"use strict";
const MAX=5,seen=new Set();   // at most 5 different errors for each page load
const ver=()=>((window.MOSDIT_VERSIONS||[])[0]||{v:''}).v;
const screen=()=>location.hash.replace(/^#/,'').replace(/^t-.*/,'t').split(/[/?&=]/)[0]||'dashboard';
function report(message,place){
  const m=String(message||'').slice(0,1000),k=m+place;
  // offline, or a browser extension: not a fault of the site
  if(!m||seen.has(k)||seen.size>=MAX||/Failed to fetch|NetworkError|Load failed|^Script error/i.test(m)||/extension:/.test(place))return;
  if(document.body.classList.contains('locked'))return;
  seen.add(k);
  window.Backend.logClientError(ver(),screen(),place,m);
}
const file=u=>String(u||'').split('?')[0].split('/').pop();
const fromStack=s=>{const m=/((?:https?|[a-z-]*extension):\/\/[^\s)]+?)(?:\?[^\s:)]*)?:(\d+):(\d+)/.exec(String(s||''));return m?(/extension:/.test(m[1])?'extension:':file(m[1])+':'+m[2]+':'+m[3]):''};
addEventListener('error',e=>{if(e.message)report(e.message,/extension:/.test(e.filename||'')?'extension:':file(e.filename)+':'+e.lineno+':'+e.colno)});
addEventListener('unhandledrejection',e=>{const r=e.reason;report(r&&r.message||r,fromStack(r&&r.stack))});

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dt=v=>new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'});
async function page(m,back){
  m.innerHTML=`<h1>תקלות באתר</h1><p class="lead">שגיאות טכניות שקרו אצל משתמשים, מהחדשה לישנה. לא נרשם אצל מי הן קרו. שורה שלא חזרה 90 יום נמחקת לבד.</p>
  <div class="seg"><button id="eback" class="btn g">חזרה לניהול משתמשים</button> <button id="eclear" class="btn g" hidden>טופל, ניקוי הרשימה</button></div><div id="elist"><p class="note">טוען…</p></div>`;
  m.querySelector('#eback').onclick=back;
  const box=m.querySelector('#elist'),clear=m.querySelector('#eclear');
  let rows;try{rows=await window.Backend.errorList()}catch(e){box.innerHTML='<div class="empty">אי אפשר לטעון את הרשימה. רעננו את הדף. אם זה חוזר, ייתכן שהרישום עוד לא הופעל במסד הנתונים.</div>';return}
  if(!rows.length){box.innerHTML='<div class="empty">אין תקלות רשומות.</div>';return}
  box.innerHTML=`<div class="scroll"><table><thead><tr><th>פעם אחרונה</th><th>כמה פעמים</th><th>מסך</th><th>גרסה</th><th>השגיאה</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(dt(r.last_at))}</td><td>${esc(r.hits)}</td><td>${esc(r.screen==='t'?'נושא אישי':window.MosditApp.topicName&&window.MosditApp.topicName(r.screen)||r.screen)}</td><td>${esc(r.version)}</td><td dir="ltr">${esc(r.message)}<br><small>${esc(r.place)}</small></td></tr>`).join('')}</tbody></table></div>`;
  clear.hidden=false;
  clear.onclick=async()=>{clear.disabled=true;try{await window.Backend.errorClear();await page(m,back)}catch(e){clear.disabled=false;window.MosditAuth.toast(window.MosditAuth.heb(e))}};
}
window.MosditErrors=Object.freeze({page});
})();
