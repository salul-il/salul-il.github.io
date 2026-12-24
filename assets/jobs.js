/* jobs.js: the automatic checks, in the history screen of an admin (supabase/job-log.sql): when each one ran, how it ended,
   and when one that was due did not run. The database refuses it to everyone else, and before the file is run nothing shows. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dt=v=>v?new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'}):'—';
const time=v=>new Date(v).toLocaleTimeString('he-IL',{hour:'2-digit',minute:'2-digit'}),day=v=>new Date(v).toLocaleDateString('he-IL');
const span=r=>r.at===r.last_at?dt(r.at):day(r.at)===day(r.last_at)?`${dt(r.at)} עד ${time(r.last_at)}`:`${dt(r.at)} עד ${dt(r.last_at)}`;
const NAME={'mosdit-signins':'כניסות חשודות','mosdit-docs-summary':'סיכום תוקף מסמכים במייל','mosdit-task-reminders':'תזכורות למשימות במייל',
  'mosdit-license-reminders':'תזכורת לפני סיום רישיון','mosdit-weekly-mail':'סיכום שבועי במייל','mosdit-mail-clean':'מחיקת מיילים ישנים שנקלטו',
  'mosdit-decision-mail':'מייל על אישור בקשה','mosdit-org-license-mail':'תזכורת לפני סיום רישיון של מוסד',mail:'תשובות שירות הדיוור'};
const OFF=['mosdit-weekly-mail','mosdit-decision-mail','mosdit-org-license-mail'];   // off until they are switched on, and that is not a fault
const EVERY={'mosdit-signins':'כל 5 דקות','mosdit-decision-mail':'כל 5 דקות','mosdit-weekly-mail':'ביום ראשון'};
const OK='st-approved',BAD='st-blocked',WAIT='st-pending';
const STATE={ok:['תקין',OK],error:['נכשלה',BAD],late:['לא רצה בזמן',BAD],wait:['עוד לא רצה',WAIT],off:['כבויה',WAIT],none:['לא מתוזמנת',BAD],plain:['רצה, עוד בלי רישום',WAIT]};
const err=c=>c==='no_mail_settings'?'חסרות הגדרות לשליחת מייל':`קוד שגיאה ${c}`;
/* why the mailing service did not confirm an email, and what to do. The codes: developers.brevo.com/docs/how-it-works */
const REFUSED={400:['נתון שגוי, למשל כתובת לא תקינה','לבדוק את כתובת הנמען או השולח'],401:['המפתח לא תקין, או שכתובת השרת לא מאושרת','לבדוק ב-Brevo את המפתח ואת כתובות ה-IP המאושרות'],
  402:['נגמרה מכסת המיילים, או שהחשבון לא הופעל','לבדוק ב-Brevo את המכסה'],403:['לחשבון אין הרשאה לשליחה','לבדוק ב-Brevo את מצב החשבון'],429:['נשלחו יותר מדי מיילים בבת אחת','לרוב עובר לבד'],
  timeout:['לא הגיעה תשובה בזמן','ייתכן שהמייל בכל זאת נשלח'],no_answer:['לא הייתה תקשורת עם שירות הדיוור','לרוב עובר לבד']};
const refused=c=>REFUSED[c]||(/^5/.test(c)?['תקלה בשירות הדיוור','לרוב עובר לבד']:[`סיבה אחרת, קוד ${c}`,'לבדוק ביומן של Brevo']);
const mailsN=n=>n===1?'מייל אחד':`${n} מיילים`;
const did=(job,n,mails)=>mails?(n?n===1?'מייל אחד נמסר לשליחה':`${n} מיילים נמסרו לשליחה`:'לא היה מה לשלוח')
  :job==='mosdit-signins'?(n?n===1?'נבדקה כניסה אחת':`נבדקו ${n} כניסות`:'לא היו כניסות חדשות'):'הסתיימה';

async function panel(box){
  let d;try{d=await Backend.jobs()}catch(e){return}                       // not installed yet: nothing to show
  if(!box.isConnected||!d||!Array.isArray(d.jobs))return;
  const mails=Object.fromEntries(d.jobs.map(j=>[j.job,j.mails]));
  const state=j=>j.state==='none'&&OFF.includes(j.job)?STATE.off:STATE[j.state]||[j.state,WAIT];
  const bad=d.jobs.filter(j=>state(j)[1]===BAD).length;
  const no=d.mail&&Array.isArray(d.mail.refused)?d.mail.refused:[];
  const answers=!d.mail?'':`<h3 style="margin-top:24px">מיילים ששירות הדיוור לא אישר</h3>${no.length?`<p class="note">בשבוע האחרון, לפי סיבה.</p><div class="scroll"><table><thead><tr><th>הסיבה</th><th>כמה</th><th>לאחרונה</th><th>מה לעשות</th></tr></thead><tbody>${no.map(r=>{const [why,todo]=refused(r.code);return `<tr><td>${esc(why)}</td><td>${esc(mailsN(r.n))}</td><td>${esc(dt(r.last))}</td><td>${esc(todo)}</td></tr>`}).join('')}</tbody></table></div>`:`<p>${d.mail.checked?`אין כאלה בשבוע האחרון. נבדק לאחרונה: ${esc(dt(d.mail.checked))}.`:'עוד לא נבדק.'}</p>`}`;
  const what=r=>r.job==='mail'?(r.outcome==='ok'?`שירות הדיוור קיבל ${mailsN(r.n)}`:`${mailsN(r.n)}: ${refused(r.err)[0]}`):r.outcome==='missed'?(r.runs===1?'לא רצה פעם אחת':`לא רצה ${r.runs} פעמים`):r.outcome==='error'?`נכשלה: ${err(r.err)}`:did(r.job,r.n,mails[r.job]);
  box.innerHTML=`<section class="panel" style="margin:0 0 24px"><h2>בדיקות אוטומטיות</h2>
    <p role="status">${bad?`<b>${bad===1?'בדיקה אחת דורשת':`${bad} בדיקות דורשות`} טיפול.</b>`:'אין בדיקה שנכשלה או שלא רצה בזמן.'}${no.length?' <b>יש מיילים ששירות הדיוור לא אישר, הפירוט למטה.</b>':''}</p>
    <div class="scroll"><table><thead><tr><th>הבדיקה</th><th>מצב</th><th>רצה לאחרונה</th><th>התוצאה</th><th>הפעם הבאה</th></tr></thead><tbody>${d.jobs.map(j=>{const s=state(j);return `<tr><td>${esc(NAME[j.job]||j.job)}<br><small>${EVERY[j.job]||'פעם ביום'}</small></td><td><span class="pill ${s[1]}">${esc(s[0])}</span></td><td>${esc(dt(j.last))}</td><td>${!j.last?'—':j.err?esc(err(j.err)):esc(did(j.job,j.n,j.mails))}</td><td>${esc(dt(j.next))}</td></tr>`}).join('')}</tbody></table></div>
    ${answers}
    <p class="note">„נמסר לשליחה” אומר שהמייל עבר לשירות הדיוור, ולא שהגיע לנמען. מייל שלא אושר לא נשלח שוב לבד. ביומן אין שמות או כתובות, גם לא של מייל שלא אושר, והוא נשמר 180 יום. לבנק ולמערכות משרד החינוך אין בדיקה אוטומטית: את הקבצים מעלים ביד. מייל שנקלט ופעולות שלך מופיעים בהמשך המסך.</p>
    <details><summary>יומן הבדיקות</summary>${d.log.length?`<div class="scroll"><table><thead><tr><th>מתי</th><th>הבדיקה</th><th>מה קרה</th><th>כמה פעמים</th></tr></thead><tbody>${d.log.map(r=>`<tr><td>${esc(span(r))}</td><td>${esc(NAME[r.job]||r.job)}</td><td>${r.outcome==='ok'?'':`<span class="pill ${BAD}">שימו לב</span> `}${esc(what(r))}</td><td>${esc(r.job==='mail'?r.n:r.runs)}</td></tr>`).join('')}</tbody></table></div>`:'<p>עוד אין רישומים.</p>'}</details></section>`;
}
window.MosditJobs=Object.freeze({panel});
})();
