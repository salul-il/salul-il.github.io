/* tasks.js: who is responsible for a task, how it stands, who holds it up, and which body it belongs to (M-012, M-123).
   Only draws; the task itself is a row of the user (kind 'task') and app.js saves it.
   The added fields of a task: st '' open | 'work' | 'wait'; wait, a code from WAIT, only when st is 'wait'; by, free text;
   inst + amuta, or amuta alone. A task saved before this has none of them and is simply open.
   A task that repeats: rep 'month' | 'year', with a due date. It stays one row: done moves due to the next time and keeps the
   one that was done in last, so nothing piles up and reminders, which look at due, go on by themselves. from: the date the
   repeat counts from (was: the status it had, for undo), so that the 31st comes back after a short month. The dates are counted by MosditInfo.next, as in the calendar.
   The codes of WAIT are also in supabase/weekly-mail.sql: the mail names a fixed kind of body and never what was typed. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const WAIT={edu:'משרד החינוך',gov:'משרד או רשות אחרת',muni:'הרשות המקומית',cpa:'רואה החשבון',pay:'חשבות השכר',law:'עורך הדין',owner:'הבעלות',team:'צוות המוסד',supplier:'ספק',other:'גורם אחר'};
const ST={'':'פתוחה',work:'בטיפול',wait:'מחכה לגורם אחר'};
const REP={month:'כל חודש',year:'כל שנה'};
const isDay=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||''),show=s=>s.split('-').reverse().join('/');
const dayAfter=s=>new Date(Date.parse(s+'T00:00:00Z')+864e5).toISOString().slice(0,10);
const repOf=t=>REP[t.rep]&&isDay(t.due)&&!t.done?t.rep:'';
/* a date from the calendar, a duty of an amuta and a commitment have their own screen, which brings the next time */
const mayRepeat=t=>!t.done&&!/^(d|amuta|commit)-/.test(t.key);
const following=t=>window.MosditInfo.next({from:isDay(t.from)&&t.from<=t.due?t.from:t.due,repeat:t.rep},dayAfter(t.due)).from;
/* how many times of a repeating task passed and were not done */
function missed(t,today){let n=0,x=t;if(!repOf(t))return 0;while(x.due<today&&n<99){n++;x={...x,due:following(x)}}return n}
/* the fields to change when a task is ticked. Only the next time that is due moves, so a month that was skipped stays in sight */
function tick(t,on){if(!repOf(t))return {done:on};return on?{due:following(t),last:t.due,from:isDay(t.from)&&t.from<=t.due?t.from:t.due,done:false,was:t.st?[t.st,t.wait||'']:undefined,st:undefined,wait:undefined}:{}}
/* the status comes back too, unless another was chosen since */
const undo=t=>{if(!repOf(t)||!isDay(t.last))return {};const w=Array.isArray(t.was)&&!t.st&&t.was[0]&&ST[t.was[0]]?t.was:null;return {due:t.last,last:undefined,was:undefined,...(w?{st:w[0],wait:w[0]==='wait'?w[1]||'other':undefined}:{})}};
/* a date set by hand is the one the repeat counts from now on */
const setDue=(t,due)=>t.rep?isDay(due)?{due,from:due}:{due,rep:undefined,from:undefined,last:undefined,was:undefined}:{due};
const lastLine=t=>repOf(t)&&isDay(t.last)?`<small>בוצע למועד ${show(t.last)}. <button class="link" type="button" data-tundo="${esc(t.key)}" aria-label="ביטול הסימון האחרון: ${esc(t.name)}">ביטול הסימון</button></small>`:'';
const stOf=t=>t.done?'done':t.st==='wait'?'wait':t.st==='work'?'work':'';
const waitOf=t=>WAIT[t.wait]?t.wait:'other';
const body=t=>t.inst||t.amuta?window.MosditScope.label({inst:t.inst,amuta:t.amuta}):'';
const opts=(o,cur)=>Object.entries(o).map(([k,n])=>`<option value="${k}"${k===cur?' selected':''}>${n}</option>`).join('');

/* the details of one task, closed until asked for. The closed line already says what matters */
function details(t,open,today){const s=stOf(t),r=repOf(t),late=today?missed(t,today):0,k=esc(t.key),b=window.MosditScope.bodyOptions(t);
  const at=f=>`data-tf="${f}" data-tk2="${k}" data-tn="${esc(t.name)}" data-src="${esc(t.src||'self')}"`;
  const tags=[s==='wait'?`<span class="pill st-pending">מחכה: ${WAIT[waitOf(t)]}</span>`:s==='work'?'<span class="pill on">בטיפול</span>':'',r?`<small>חוזרת ${REP[r]}${late>1?`, ${late} מועדים עברו`:''}</small>`:'',t.by?`<small>אחראי: ${esc(t.by)}</small>`:'',body(t)?`<small>${esc(body(t))}</small>`:''].filter(Boolean).join(' ');
  return `<details class="tmore" data-tmore="${k}"${open?' open':''}><summary>${tags||'<small>פרטים</small>'}<span class="vh">, ${esc(t.name)}</span></summary><div class="fl">
   ${t.done?'':`<label class="f">סטטוס<select ${at('st')}>${opts(ST,s)}</select></label>${s==='wait'?`<label class="f">מי מעכב<select ${at('wait')}>${opts(WAIT,waitOf(t))}</select></label>`:''}`}
   <label class="f">אחראי<input ${at('by')} value="${esc(t.by||'')}" maxlength="60" placeholder="תפקיד, למשל מזכירות" autocomplete="off"></label>
   ${b?`<label class="f">מוסד או עמותה<select ${at('body')}>${b}</select></label>`:''}
   ${mayRepeat(t)?`<label class="f">חזרה${isDay(t.due)?'':' (אחרי שבוחרים תאריך)'}<select ${at('rep')}${isDay(t.due)?'':' disabled'}><option value="">לא חוזרת</option>${opts(REP,r)}</select></label>`:''}</div>${lastLine(t)}</details>`}
/* what a changed field does to the task: the fields to put in it. undefined takes a field out */
function change(field,value,t){
  if(field==='rep')return REP[value]&&t&&isDay(t.due)?{rep:value,from:t.due}:{rep:undefined,from:undefined,last:undefined,was:undefined};
  if(field==='st')return {st:ST[value]&&value?value:undefined,wait:value==='wait'?'other':undefined};
  if(field==='wait')return {st:'wait',wait:WAIT[value]?value:'other'};
  if(field==='by')return {by:value.trim().slice(0,60)||undefined};
  if(field==='body')return {inst:undefined,amuta:undefined,...window.MosditScope.bodyTag(value)};
  return {}}

/* who holds up what: [{id, name, n, late}], the most first */
function holders(list,today){const m=new Map();
  list.filter(t=>stOf(t)==='wait').forEach(t=>{const id=waitOf(t),o=m.get(id)||{id,name:WAIT[id],n:0,late:0};o.n++;if(t.due&&t.due<today)o.late++;m.set(id,o)});
  return [...m.values()].sort((a,b)=>b.n-a.n||b.late-a.late||(a.name<b.name?-1:1))}
/* the line above the lists. cur: the holder whose tasks alone are shown now, or '' */
function summary(list,today,cur){const H=holders(list,today),n=H.reduce((s,h)=>s+h.n,0);if(!n)return '';
  return `<div class="twho" role="group" aria-label="מי מעכב"><span>${n===1?'משימה אחת מחכה':n+' משימות מחכות'} לגורם אחר:</span> ${H.map(h=>`<button class="link" type="button" data-hold="${h.id}" aria-pressed="${h.id===cur}">${h.name} (${h.n}${h.late?', '+(h.late===1?'אחת':h.late)+' באיחור':''})</button>`).join(' ')}${cur?' <button class="link" type="button" data-hold="">הצגת כל המשימות</button>':''}</div>`}
const held=(t,id)=>stOf(t)==='wait'&&waitOf(t)===id;
const note=t=>{const s=stOf(t);return [s==='done'?'בוצע':s==='wait'?'מחכה: '+WAIT[waitOf(t)]:s==='work'?'בטיפול':'פתוח',repOf(t)?'חוזרת '+REP[repOf(t)]:'',t.by?'אחראי: '+t.by:'',body(t)].filter(Boolean).join(' · ')};
/* The lists of the first screen are tabs in one box: a finger swipes between them, and a press or the arrows do the same. The strip scrolls by itself (style.css), so here is only which list is open. The lists that are out of
   sight are inert, so the Tab key and a screen reader do not wander into them. */
let jump=()=>{};
/* more tabs than the row can hold: the open one is always in sight, with a little of the next */
const inSight=t=>{const bar=t.parentNode,b=t.getBoundingClientRect(),r=bar.getBoundingClientRect();if(b.left<r.left+28)bar.scrollLeft-=r.left+28-b.left;else if(b.right>r.right-28)bar.scrollLeft+=b.right-r.right+28};
function tabs(w,cur,keep){const s=w.querySelector('.wswipe'),B=[...w.querySelectorAll('[role=tab]')],P=B.map(b=>w.querySelector('#'+b.getAttribute('aria-controls')));let timer=0,width=-1,want=-1,late=0,still=0,hand=false,from=0;
  const mark=i=>{cur=i;keep(i);B.forEach((b,j)=>{b.setAttribute('aria-selected',j===i);b.tabIndex=j===i?0:-1;const p=P[j];p.inert=j!==i;p.classList.toggle('on',j===i);p.setAttribute('role','tabpanel')});inSight(B[i])};
  /* right to left: the first list is at 0, and the next ones are at negative places */
  /* want: the list that a press is scrolling to. The end of the scroll before it may be told only now, with the old place, and the
     browser may then not tell of the new end: so until the strip is there the press decides, and a strip that is still on its way (a busy computer) is moved there at once. One that went past it was moved by something else, and then the place decides. A finger takes over at once */
  const free=()=>{want=-1;clearTimeout(late)};
  const here=()=>Math.min(P.length-1,Math.round(Math.abs(s.scrollLeft)/(s.clientWidth||1))),go=(i,now)=>{free();hand=false;from=here();want=i;mark(i);s.scrollTo({left:-i*s.clientWidth,behavior:now||matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})};
  const rest=()=>{if(!s.isConnected||!s.clientWidth)return;const i=here();
    if(want>=0&&i!==want){clearTimeout(late);late=setTimeout(()=>{if(!s.isConnected||!s.clientWidth)return;const at=here();if(at>=Math.min(from,want)&&at<=Math.max(from,want))go(want,true);free();rest()},800);return}free();if(i!==cur)mark(i)};
  for(const e of ['pointerdown','wheel'])s.addEventListener(e,()=>{hand=true;free()},{passive:true});
  /* the browser itself may move the strip, for example when it takes a picture of the whole page: between two lists it goes back to the open one, and at a whole list the place decides (rest) */
  s.addEventListener('scroll',()=>{clearTimeout(still);still=setTimeout(()=>{const at=Math.abs(s.scrollLeft),w=s.clientWidth;if(!hand&&s.isConnected&&w&&Math.abs(at-Math.round(at/w)*w)>2)go(cur,true)},200)},{passive:true});
  if('onscrollend' in window)s.addEventListener('scrollend',rest);else s.addEventListener('scroll',()=>{clearTimeout(timer);timer=setTimeout(rest,150)},{passive:true});
  B.forEach((b,i)=>{b.onclick=()=>go(i);b.onkeydown=e=>{const n=B.length,k={ArrowLeft:(i+1)%n,ArrowRight:(i+n-1)%n,Home:0,End:n-1}[e.key];if(k==null)return;e.preventDefault();go(k);B[k].focus({preventScroll:true})}});
  jump=p=>{if(P.includes(p))go(P.indexOf(p),true)};
  mark(cur);new ResizeObserver(()=>{if(s.clientWidth!==width){width=s.clientWidth;go(cur,true)}}).observe(s);go(cur,true)}
/* opens the list that a task is in, before the focus goes to it */
const reveal=e=>{const p=e.closest('.win');if(p&&p.inert)jump(p)};
window.MosditTasks=Object.freeze({tabs,inSight,reveal,REP,repOf,missed,tick,undo,setDue,lastLine,details,change,holders,summary,held,note});
})();
