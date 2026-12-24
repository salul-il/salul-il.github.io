/* search.js: search over what the signed-in user already has on screen: topics in their license, their own
   calculations, topics and tasks, and the system screens. Nothing is sent to the server.
   The words are not put in the address, the browser history or the activity log, since they may be names. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LIMIT=50;
let q='';
/* Vowel points, quote marks (שכ"ל / שכ״ל / שכל), commas inside numbers and letter case do not matter. */
const norm=s=>String(s??'').toLowerCase().replace(/[\u0591-\u05BD\u05BF-\u05C7]/g,'').replace(/["'׳״„”“’‘`]/g,'').replace(/(\d),(?=\d{3})/g,'$1').replace(/[\s\u05BE\-–·,|]+/g,' ').trim();
/* every word must appear somewhere in the entry; entries with all words in the title come first */
function find(entries,text){
  const words=norm(text).split(' ').filter(Boolean);if(!words.length)return [];
  return entries.map(e=>{const t=norm(e.title),all=t+' '+norm(e.more);
    return words.every(w=>all.includes(w))?{e,s:words.every(w=>t.includes(w))?0:1}:null}).filter(Boolean)
    .sort((a,b)=>a.s-b.s||(b.e.ts||0)-(a.e.ts||0)).map(x=>x.e)}
const row=e=>`<li><div class="t"><a class="catlink" href="#${esc(e.href)}"${e.open?` data-open="${esc(e.open)}"`:''}>${esc(e.title)}</a><small>${esc(e.note||'')}</small></div>${e.value?`<span class="v">${esc(e.value)}</span>`:''}</li>`;
function results(box){
  if(!norm(q)){box.innerHTML='<div class="empty">הקלידו מילה, שם או סכום בתיבת החיפוש למעלה.</div>';return}
  const groups=MosditApp.searchIndex().map(g=>[g.name,find(g.entries,q)]).filter(g=>g[1].length);
  box.innerHTML=groups.map(([n,l])=>`<div class="sec"><h2>${esc(n)} <small class="note">${l.length}</small></h2><ul class="hist">${l.slice(0,LIMIT).map(row).join('')}</ul>${l.length>LIMIT?`<p class="note">מוצגות ${LIMIT} התוצאות הראשונות. הוסיפו מילה כדי לצמצם.</p>`:''}</div>`).join('')||'<div class="empty">לא נמצא דבר. נסו מילה אחרת או חלק ממנה.</div>'}
function page(m){m.innerHTML='<h1>חיפוש</h1><p class="lead">החיפוש הוא רק במה שפתוח לך: המחשבונים, מה ששמרת והמשימות שלך.</p><div id="sres" aria-live="polite"></div>';results(m.querySelector('#sres'))}

const inp=document.querySelector('#q');
function go(){q=inp.value;if(location.hash!=='#search'){if(norm(q))location.hash='search'}else{const b=document.querySelector('#sres');if(b)results(b)}}
if(inp){inp.addEventListener('input',go);inp.form.addEventListener('submit',e=>{e.preventDefault();go()})}
window.MosditSearch=Object.freeze({page,find,clear(){q='';if(inp)inp.value=''}});
})();
