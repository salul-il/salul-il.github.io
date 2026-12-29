/* reminders.js: "add to my calendar" for a task or a date (M-011), and the choice of a weekly email summary (M-012).
   The calendar needs no access to anyone's account: either a link that opens Google Calendar with the event filled in,
   where the user presses Save, or a calendar file (.ics) for Apple, Outlook and others. Nothing is sent by itself. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isDay=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&!isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const flat=s=>s.replace(/-/g,'');
const after=s=>new Date(Date.parse(s+'T00:00:00Z')+864e5).toISOString().slice(0,10); // calendars count the end day as not included
const home=()=>location.origin+location.pathname+'#calendar';
const clean=(s,n)=>[...String(s??'').replace(/[\u0000-\u001f\u007f]+/g,' ').trim()].slice(0,n).join('');

/* the repeat of a task as a calendar rule. A day that short months lack is their last day, as in the site */
function rule(x){if(x.repeat!=='month'&&x.repeat!=='year')return '';const [,m,d]=(isDay(x.first)?x.first:x.from).split('-').map(Number),
  by=d===31||x.repeat==='year'&&m===2&&d===29?'BYMONTHDAY=-1':d>28&&x.repeat==='month'?`BYMONTHDAY=${Array.from({length:d-27},(_,i)=>28+i).join(',')};BYSETPOS=-1`:`BYMONTHDAY=${d}`;
  return 'RRULE:'+(x.repeat==='year'?`FREQ=YEARLY;BYMONTH=${m};`:'FREQ=MONTHLY;')+by}
/* x: {id, title, from, to?, note?, repeat?, first?}. All-day events, in the days written on the screen, with no time zone. */
function google(x){
  const q=new URLSearchParams({action:'TEMPLATE',text:clean(x.title,200),dates:flat(x.from)+'/'+flat(after(x.to||x.from)),details:[clean(x.note,400),home()].filter(Boolean).join('\n'),...(rule(x)?{recur:rule(x)}:{})});
  return 'https://calendar.google.com/calendar/render?'+q}
/* RFC 5545: escaped text, CRLF, and no line longer than 75 bytes (a Hebrew letter is two) */
const text=s=>s.replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/([;,])/g,'\\$1');
const enc=new TextEncoder();
function fold(l){let out='',n=0;for(const c of l){const b=enc.encode(c).length;if(n+b>74){out+='\r\n ';n=1}out+=c;n+=b}return out}
function ics(x,now=new Date()){
  const id=String(x.id||x.from).replace(/[^A-Za-z0-9-]/g,'').slice(0,80);
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Mosdit//Calendar//HE','CALSCALE:GREGORIAN','METHOD:PUBLISH','BEGIN:VEVENT',
    `UID:${id}@mosdit`,'DTSTAMP:'+now.toISOString().replace(/[-:]|\.\d+/g,''),'DTSTART;VALUE=DATE:'+flat(x.from),'DTEND;VALUE=DATE:'+flat(after(x.to||x.from)),...(rule(x)?[rule(x)]:[]),
    'SUMMARY:'+text(clean(x.title,200)),'DESCRIPTION:'+text([clean(x.note,400),home()].filter(Boolean).join('\n')),'TRANSP:TRANSPARENT',
    /* nine in the morning of the day before */
    'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+text(clean(x.title,200)),'TRIGGER:-PT15H','END:VALARM','END:VEVENT','END:VCALENDAR',''].map(fold).join('\r\n')}

/* The button for any screen. Empty when there is no real date. The choice opens next to it, in the look of the delete question. */
function button(x,cls){
  if(!x||!isDay(x.from))return '';const o={id:x.id,title:x.title,from:x.from,...(isDay(x.to)&&x.to>x.from?{to:x.to}:{}),...(x.note?{note:x.note}:{}),...(x.repeat?{repeat:x.repeat,first:x.first}:{})};
  return `<button class="${cls||'btn g'}" type="button" aria-expanded="false" data-cal="${esc(JSON.stringify(o))}" aria-label="הוספה ליומן: ${esc(x.title)}">הוספה ליומן</button>`}
const shut=()=>{let b=null;document.querySelectorAll('.cal-pick').forEach(p=>{b=p.previousElementSibling;if(b)b.setAttribute('aria-expanded','false');p.remove()});return b};
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-cal]');
  if(!b){if(!e.target.closest('.cal-pick'))shut();return}
  const was=b.getAttribute('aria-expanded')==='true';shut();if(was)return;
  if(!MosditExport.may('download'))return; // the admin blocked taking data out of the site: the link is no way around it
  let x;try{x=JSON.parse(b.dataset.cal)}catch(er){return}
  const p=document.createElement('span');p.className='ask cal-pick';p.setAttribute('role','group');p.setAttribute('aria-label','לאיזה יומן');
  p.innerHTML=`<a class="btn g" href="${esc(google(x))}" target="_blank" rel="noopener noreferrer">יומן Google</a><button class="btn g" type="button">קובץ ליומן אחר</button><small class="note">שם המשימה והתאריך עוברים ליומן. שינוי שתעשו כאן לא יעדכן אותו.${rule(x)?' כל החזרות נוספות יחד, ולכן מוסיפים פעם אחת.':''}</small>`;
  b.after(p);b.setAttribute('aria-expanded','true');p.querySelector('a').focus({preventScroll:true});
  p.querySelector('a').onclick=()=>setTimeout(shut);
  p.querySelector('button').onclick=async ev=>{ev.target.disabled=true;
    const ok=await MosditExport.file({what:'קובץ ליומן',name:`mosdit-${x.from}.ics`,body:ics(x),type:'text/calendar;charset=utf-8',count:1});
    if(ok)MosditAuth.toast('הקובץ ירד. פותחים אותו כדי להוסיף ליומן');shut();b.focus({preventScroll:true})}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const b=shut();if(b)b.focus({preventScroll:true})}});

/* ---------- the weekly summary: a section in the account screen ----------
   Off for everyone until the user ticks it, and not shown at all until the admin turned the mail on in the database
   (supabase/weekly-mail.sql). */
async function account(acc,user){
  let on;try{on=await Backend.weeklyMailActive()}catch(e){return}
  if(!on||!acc||!acc.isConnected)return;
  const s=document.createElement('section');s.className='panel';
  s.innerHTML=`<h2>סיכום שבועי במייל</h2><p>ביום ראשון בבוקר: כמה משימות באיחור, מה המועדים בשבוע הקרוב וכמה משימות נשארו בלי תאריך. במייל יש מספרים ותאריכים בלבד, בלי שמות המשימות. בשבוע בלי משימות פתוחות לא נשלח מייל.</p>
   <label class="check"><input type="checkbox" ${user&&user.user_metadata&&user.user_metadata.weekly_mail===true?'checked':''}><span>לשלוח לי סיכום שבועי</span></label>`;
  const c=s.querySelector('input');
  c.onchange=async()=>{c.disabled=true;try{await Backend.setPrefs({weekly_mail:c.checked});MosditAuth.toast(c.checked?'הסיכום יישלח ביום ראשון':'הסיכום בוטל')}catch(e){c.checked=!c.checked;MosditAuth.toast(MosditAuth.heb(e))}c.disabled=false};
  acc.appendChild(s)}
window.MosditReminders=Object.freeze({button,google,ics,account});
})();
