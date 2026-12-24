/* jobs.js: the automatic checks, in the history screen of an admin (supabase/job-log.sql): when each one ran, how it ended,
   and when one that was due did not run. The database refuses it to everyone else, and before the file is run nothing shows. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dt=v=>v?new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'}):'—';
const time=v=>new Date(v).toLocaleTimeString('he-IL',{hour:'2-digit',minute:'2-digit'}),day=v=>new Date(v).toLocaleDateString('he-IL');
const span=r=>r.at===r.last_at?dt(r.at):day(r.at)===day(r.last_at)?`${dt(r.at)} עד ${time(r.last_at)}`:`${dt(r.at)} עד ${dt(r.last_at)}`;
const NAME={'mosdit-signins':'כניסות חשודות','mosdit-docs-summary':'סיכום תוקף מסמכים במייל','mosdit-task-reminders':'תזכורות למשימות במייל',
  'mosdit-license-reminders':'תזכורת לפני סיום רישיון','mosdit-weekly-mail':'סיכום שבועי במייל','mosdit-mail-clean':'מחיקת מיילים ישנים שנקלטו'};
const EVERY={'mosdit-signins':'כל 5 דקות','mosdit-weekly-mail':'ביום ראשון'};
const OK='st-approved',BAD='st-blocked',WAIT='st-pending';
const STATE={ok:['תקין',OK],error:['נכשלה',BAD],late:['לא רצה בזמן',BAD],wait:['עוד לא רצה',WAIT],off:['כבויה',WAIT],none:['לא מתוזמנת',BAD],plain:['רצה, עוד בלי רישום',WAIT]};
const err=c=>c==='no_mail_settings'?'חסרות הגדרות לשליחת מייל':`קוד שגיאה ${c}`;
const did=(job,n,mails)=>mails?(n?n===1?'מייל אחד נמסר לשליחה':`${n} מיילים נמסרו לשליחה`:'לא היה מה לשלוח')
  :job==='mosdit-signins'?(n?n===1?'נבדקה כניסה אחת':`נבדקו ${n} כניסות`:'לא היו כניסות חדשות'):'הסתיימה';

async function panel(box){
  let d;try{d=await Backend.jobs()}catch(e){return}                       // not installed yet: nothing to show
  if(!box.isConnected||!d||!Array.isArray(d.jobs))return;
  const mails=Object.fromEntries(d.jobs.map(j=>[j.job,j.mails]));
  const state=j=>j.state==='none'&&j.job==='mosdit-weekly-mail'?STATE.off:STATE[j.state]||[j.state,WAIT];
  const bad=d.jobs.filter(j=>state(j)[1]===BAD).length;
  const what=r=>r.outcome==='missed'?(r.runs===1?'לא רצה פעם אחת':`לא רצה ${r.runs} פעמים`):r.outcome==='error'?`נכשלה: ${err(r.err)}`:did(r.job,r.n,mails[r.job]);
  box.innerHTML=`<section class="panel" style="margin:0 0 24px"><h2>בדיקות אוטומטיות</h2>
    <p role="status">${bad?`<b>${bad===1?'בדיקה אחת דורשת':`${bad} בדיקות דורשות`} טיפול.</b>`:'אין בדיקה שנכשלה או שלא רצה בזמן.'}</p>
    <div class="scroll"><table><thead><tr><th>הבדיקה</th><th>מצב</th><th>רצה לאחרונה</th><th>התוצאה</th><th>הפעם הבאה</th></tr></thead><tbody>${d.jobs.map(j=>{const s=state(j);return `<tr><td>${esc(NAME[j.job]||j.job)}<br><small>${EVERY[j.job]||'פעם ביום'}</small></td><td><span class="pill ${s[1]}">${esc(s[0])}</span></td><td>${esc(dt(j.last))}</td><td>${!j.last?'—':j.err?esc(err(j.err)):esc(did(j.job,j.n,j.mails))}</td><td>${esc(dt(j.next))}</td></tr>`}).join('')}</tbody></table></div>
    <p class="note">„נמסר לשליחה” אומר שהמייל עבר לשירות הדיוור, ולא שהגיע לנמען. ביומן אין שמות או כתובות, והוא נשמר 180 יום. לבנק ולמערכות משרד החינוך אין בדיקה אוטומטית: את הקבצים מעלים ביד. מייל שנקלט ופעולות שלך מופיעים בהמשך המסך.</p>
    <details><summary>יומן הבדיקות</summary>${d.log.length?`<div class="scroll"><table><thead><tr><th>מתי</th><th>הבדיקה</th><th>מה קרה</th><th>כמה פעמים</th></tr></thead><tbody>${d.log.map(r=>`<tr><td>${esc(span(r))}</td><td>${esc(NAME[r.job]||r.job)}</td><td>${r.outcome==='ok'?'':`<span class="pill ${BAD}">שימו לב</span> `}${esc(what(r))}</td><td>${esc(r.runs)}</td></tr>`).join('')}</tbody></table></div>`:'<p>עוד אין רישומים.</p>'}</details></section>`;
}
window.MosditJobs=Object.freeze({panel});
})();
