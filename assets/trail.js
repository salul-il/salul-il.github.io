/* trail.js: what this user did in each screen (M-123). Writes to the user's own journal (activity_log) with the topic of the
   screen, and shows, at the end of every topic's screen, only the rows of the signed-in user: the database gives no others.
   Rules for a row: the kind of action and the kind of file, never a name, an amount or anything that was typed.
   Before the column "topic" exists in the database (supabase/activity-log.sql) rows are kept without it, and a screen shows
   the rows whose detail is the name of the topic. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LIMIT=30;
/* screens left as they are until the audit of 31.12.2026 is handed in. Their actions are recorded all the same */
const HOLD=['strength','audit'];
/* what a screen keeps in this browser (LocalFiles notes), and the topic it belongs to. Other notes are not an action of the user */
const NOTES={timetable:'timetable',absence:'absence','strength-audit':'audit',cash:'cash',banktrial:'banktrial',fundtrack:'funds',monthly:'monthly',ministryuse:'monthly',orgbudget:'orgbudget',parents:'parents',people:'people',scenarios:'scenarios','vacation-plan':'vacation','vacation-bodies':'vacation'};
let cur='',eye=null,touched=new Set(),told=new Set();

const table=rows=>`<div class="scroll"><table><thead><tr><th>תאריך ושעה</th><th>מי</th><th>פעולה</th><th>פרטים</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(new Date(r.at).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'}))}</td><td>${r.source==='system'?'המערכת':'משתמש'}</td><td>${esc(r.action)}</td><td>${esc(r.detail)}</td></tr>`).join('')}</tbody></table></div>`;
/* topic: left out = the screen that is open now */
function log(action,detail,topic){Backend.log(action,detail,topic===undefined?cur:topic)}
/* an action that repeats with every key press is written once in a visit to the screen */
function once(action,detail,topic){const k=action+'|'+topic;if(told.has(k))return;told.add(k);log(action,detail,topic)}
/* called by localfiles.js after a note was kept. A screen may also keep its note by itself when it opens: that is no action */
function kept(name){const t=NOTES[name];if(t&&(touched.has(t)||touched.has('new-year')))once('שמירת נתונים בדפדפן','',t)}
for(const k of ['input','change','click'])document.addEventListener(k,e=>{if(e.isTrusted&&cur&&e.target.closest&&e.target.closest('#main')&&!e.target.closest('.trail'))touched.add(cur)},true);

/* the closed line at the end of the screen. t: {ids: topics whose actions belong here, names: the names they were kept
   under before}, or null on a screen that is not a topic. id: the screen that opened */
function show(m,id,t){
  if(eye)eye.disconnect();eye=null;cur=id;touched.delete(id);[...told].forEach(k=>{if(k.endsWith('|'+id))told.delete(k)});
  if(!t||HOLD.includes(id))return;
  const d=document.createElement('details');d.className='sec trail';
  d.innerHTML='<summary>מה עשיתי במסך הזה</summary><div></div>';
  const box=d.lastChild;let turn=0;
  d.ontoggle=async()=>{if(!d.open)return;const n=++turn;box.innerHTML='<p class="note">טוען…</p>';
    let rows;try{rows=await Backend.logFor(t.ids,t.names,LIMIT)}catch(e){if(n===turn)box.innerHTML='<p class="note">אי אפשר לטעון את היומן. רעננו את הדף ונסו שוב.</p>';return}
    if(n!==turn)return;
    box.innerHTML=(rows.length?table(rows):'<div class="empty">עוד לא נרשמו פעולות במסך הזה.</div>')+`<p class="note">מוצגות רק הפעולות שלך${rows.length>=LIMIT?`, ${LIMIT} האחרונות`:''}. <a href="#activity">לכל ההיסטוריה</a></p>`};
  /* a screen draws itself again, or adds parts when an answer arrives: the line stays the last thing in it */
  const last=()=>{if(m.firstElementChild&&m.lastElementChild!==d)m.appendChild(d)};
  eye=new MutationObserver(last);eye.observe(m,{childList:true});last()}
function stop(){if(eye)eye.disconnect();eye=null;cur='';touched=new Set();told=new Set()}
window.MosditTrail=Object.freeze({log,once,kept,show,stop,table});
})();
