/* export-watch.js: unusual downloads and prints (M-045), admin only. Reads the export rows of audit_log and marks days that
   stand out for that same user. Nothing here blocks anyone and nothing is written. The number of rows in a file is what
   the user's browser reported, so a mark is a reason to ask, not proof. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* The limits, in one place. "times" compares with the user's own usual day, once there are enough earlier days to know it. */
const RULE={days:90,known:5,times:3,perDay:20,rowsDay:1000,burst:10,minutes:10,same:5,night:[23,6]};
const MAX=5000,PAGE=1000,TZ='Asia/Jerusalem';
const nf=new Intl.NumberFormat('he-IL');
const parts=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const local=at=>{const p=Object.fromEntries(parts.formatToParts(new Date(at)).map(x=>[x.type,x.value]));return {day:`${p.year}-${p.month}-${p.day}`,hour:+p.hour,time:`${p.hour}:${p.minute}`}};
const show=d=>d.split('-').reverse().join('/');
const median=l=>{const s=[...l].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2};
const files=n=>n===1?'קובץ אחד':`${nf.format(n)} קבצים`;

/* rows of audit_log with action 'export' -> one entry for each user and day, newest first, with the reasons it stands out */
function analyze(rows){
  const by=new Map();
  for(const r of rows){const who=r.actor||r.actor_email||'';if(!who)continue;const t=local(r.at),k=who+'|'+t.day,d=r.detail||{};
    if(!by.has(k))by.set(k,{who,email:r.actor_email||'',day:t.day,list:[],rows:0});
    const e=by.get(k),n=Math.max(0,Number(d.rows)||0);e.rows+=n;e.email=e.email||r.actor_email||'';
    e.list.push({at:+new Date(r.at),time:t.time,hour:t.hour,what:String(d.what||'לא ידוע'),rows:n,print:d.how==='print',code:String(d.code||'')})}
  const all=[...by.values()].sort((a,b)=>a.day<b.day?-1:a.day>b.day?1:0),past=new Map();
  for(const e of all){
    e.list.sort((a,b)=>a.at-b.at);e.why=[];
    const p=past.get(e.who)||[],usual=p.length>=RULE.known,n=e.list.length,mn=usual?median(p.map(x=>x.n)):0,mr=usual?median(p.map(x=>x.r)):0;
    if(n>=RULE.perDay&&n>mn*RULE.times)e.why.push(`${files(n)} ביום אחד`+(usual?`, לעומת ${nf.format(mn)} ביום רגיל שלו`:''));
    if(e.rows>=RULE.rowsDay&&e.rows>mr*RULE.times)e.why.push(`${nf.format(e.rows)} שורות ביום אחד`+(usual?`, לעומת ${nf.format(mr)} ביום רגיל שלו`:''));
    let most=0;for(let i=0,j=0;i<n;i++){while(e.list[i].at-e.list[j].at>RULE.minutes*6e4)j++;most=Math.max(most,i-j+1)}
    if(most>=RULE.burst)e.why.push(`${files(most)} בתוך ${RULE.minutes} דקות`);
    const kinds={};e.list.forEach(x=>{kinds[x.what]=(kinds[x.what]||0)+1});
    const top=Object.entries(kinds).sort((a,b)=>b[1]-a[1])[0];if(top[1]>=RULE.same)e.why.push(`אותו סוג קובץ ${nf.format(top[1])} פעמים: ${top[0]}`);
    const late=e.list.filter(x=>x.hour>=RULE.night[0]||x.hour<RULE.night[1]).length;
    if(late)e.why.push(late===1?'הורדה או הדפסה בשעות הלילה':`${nf.format(late)} הורדות או הדפסות בשעות הלילה`);
    p.push({n,r:e.rows});past.set(e.who,p)}
  return all.reverse()}

async function load(){
  const since=new Date(Date.now()-RULE.days*864e5).toISOString(),rows=[];let last=null;
  for(;;){const r=await Backend.exportLog(since,last,PAGE);rows.push(...r);
    if(!r.length||rows.length>=MAX)return {rows,cut:rows.length>=MAX};
    last=r[r.length-1].id}}

async function page(m,back){
  if(!MosditAuth.isAdmin()){m.innerHTML='<div class="empty">אין לך הרשאה לעמוד הזה.</div>';return}
  m.innerHTML=`<h1>הורדות חריגות</h1><p class="lead">ימים שבהם משתמש הוריד או הדפיס יותר מהרגיל, ב-${RULE.days} הימים האחרונים. המסך רק מציג, ולא חוסם אף אחד.</p>
   <div class="seg" role="group" aria-label="פעולות"><button id="xwb" class="btn g">חזרה לניהול משתמשים</button></div><div id="xwl"><p class="note" role="status">טוען…</p></div>`;
  m.querySelector('#xwb').onclick=back;const box=m.querySelector('#xwl');
  let d;try{d=await load()}catch(e){box.innerHTML='<div class="empty">אי אפשר לטעון את היומן. רעננו את הדף. אם זה חוזר, ייתכן שהיומן עוד לא הופעל במסד הנתונים.</div>';return}
  const days=analyze(d.rows),odd=days.filter(e=>e.why.length),users=new Map();
  days.forEach(e=>{const u=users.get(e.who)||{email:e.email,who:e.who,n:0,rows:0,odd:0,last:e.day};u.n+=e.list.length;u.rows+=e.rows;u.odd+=e.why.length?1:0;users.set(e.who,u)});
  const nm=e=>e.email?`<bdi dir="ltr">${esc(e.email)}</bdi>`:`חשבון <span dir="ltr">${esc(String(e.who).slice(0,8))}</span>`;
  const item=(e,i)=>`<li class="urow"><div class="uinfo"><div><b>${nm(e)}</b> · ${esc(show(e.day))}</div>
     <span class="uorg">${files(e.list.length)}, ${nf.format(e.rows)} שורות</span>${e.why.map(w=>`<span class="unote">${esc(w)}</span>`).join('')}</div>
     <div class="uact"><button class="btn g" type="button" data-xw="${i}" aria-expanded="false">פירוט</button></div></li>`;
  box.innerHTML=`${d.cut?`<p class="note"><b>היומן ארוך, ולכן נבדקו רק ${nf.format(d.rows.length)} הפעולות האחרונות.</b></p>`:''}
   <div class="sec"><h2>ימים חריגים (${odd.length})</h2>${odd.length?`<ul class="ulist">${odd.map(item).join('')}</ul>`:`<div class="empty">${days.length?'לא נמצאו ימים חריגים.':'אין ביומן הורדות או הדפסות בתקופה הזו.'}</div>`}</div>
   ${users.size?`<div class="sec"><h2>סיכום לפי משתמש</h2><div class="scroll"><table><thead><tr><th>משתמש</th><th class="n">קבצים והדפסות</th><th class="n">שורות</th><th class="n">ימים חריגים</th><th>פעולה אחרונה</th></tr></thead><tbody>${[...users.values()].sort((a,b)=>b.odd-a.odd||b.n-a.n).map(u=>`<tr><td>${nm(u)}</td><td class="n">${nf.format(u.n)}</td><td class="n">${nf.format(u.rows)}</td><td class="n">${nf.format(u.odd)}</td><td>${esc(show(u.last))}</td></tr>`).join('')}</tbody></table></div></div>`:''}
   <details class="panel sec"><summary>מה נחשב חריג</summary><ul>
    <li>${RULE.perDay} קבצים והדפסות ביום או יותר, או ${nf.format(RULE.rowsDay)} שורות ביום או יותר. למשתמש עם ${RULE.known} ימי פעילות קודמים לפחות, רק אם זה יותר מפי ${RULE.times} מהיום הרגיל שלו.</li>
    <li>${RULE.burst} קבצים בתוך ${RULE.minutes} דקות, או אותו סוג קובץ ${RULE.same} פעמים ביום.</li>
    <li>הורדה או הדפסה בין ${RULE.night[0]}:00 ל-${String(RULE.night[1]).padStart(2,'0')}:00, לפי שעון ישראל.</li></ul>
    <p class="note">מספר השורות הוא מה שהדפדפן של המשתמש דיווח, ולכן סימון הוא סיבה לשאול ולא הוכחה. העתקת טקסט לא נרשמת ביומן. כדי להגביל משתמש: כפתור „רישיון” בעמוד הניהול.</p></details>`;
  box.querySelectorAll('[data-xw]').forEach(b=>b.onclick=()=>{const li=b.closest('li'),old=li.querySelector('.udata');b.setAttribute('aria-expanded',String(!old));if(old)return old.remove();
    const x=document.createElement('div');x.className='udata';
    x.innerHTML=`<div class="scroll"><table><thead><tr><th>שעה</th><th>מה</th><th>איך</th><th class="n">שורות</th><th>מספר קובץ</th></tr></thead><tbody>${odd[+b.dataset.xw].list.map(l=>`<tr><td>${esc(l.time)}</td><td>${esc(l.what)}</td><td>${l.print?'הדפסה':'הורדה'}</td><td class="n">${nf.format(l.rows)}</td><td dir="ltr">${esc(l.code)}</td></tr>`).join('')}</tbody></table></div>`;li.appendChild(x)})}

window.MosditExportWatch=Object.freeze({page,analyze,RULE});
})();
