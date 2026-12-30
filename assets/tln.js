/* tln.js: additional study hours (תל"ן), built from the owner's sheet "חישוב תל״ן תשפ״ב" (M-099).
   Published regulation only. Rates and ceilings checked against the Director General circular 0450 (25.9.2025),
   which applies unchanged to תשפ"ז: https://apps.education.gov.il/Mankal/horaa.aspx?siduri=560 */
(function(){
"use strict";
const GRADES=['א','ב','ג','ד','ה','ו','ז','ח','ט','י','יא','יב'];
/* Weekly budgeted hours of a grade by status, from the sheet's table. The user can change every value. */
const STATUS=[['none','ללא יוח״א, או על-יסודי'],['old6','עולם ישן, יוח״א א-ו'],['old8','עולם ישן, יוח״א א-ח'],['new6','אופק חדש, יוח״א א-ו'],['new8','אופק חדש, יוח״א א-ח']];
const BASE=[30,30,32,32,33,33,33,33,33,33,33,33];
const LONG={none:[0,0],old6:[6,41],old8:[8,41],new6:[6,39],new8:[8,39]}; // [number of long-day grades, hours]
const std=(i,st,mam)=>(i<LONG[st][0]?LONG[st][1]:BASE[i])-(mam?1:0);
/* Maximum per weekly hour, per pupil, per year: up to 24 pupils, 25-28, 29-32, 33-36, more */
const RATES=[[326,276,239,211,177],[389,329,285,252,212],[382,324,281,230,230]];
const level=i=>i<6?0:i<9?1:2;
const group=n=>n<=0?4:n<25?0:n<29?1:n<33?2:n<37?3:4;
const mins=s=>{const m=/^(\d{1,2}):(\d{2})/.exec(s||'');return m?m[1]*60+ +m[2]:null};
/* Weekly hours to the nearest half hour */
function weekly(start,ends){const a=mins(start);if(a==null)return 0;return Math.round(ends.reduce((s,e)=>{const b=mins(e);return s+(b==null?0:Math.max(0,b-a))},0)*2/60)/2}
/* i: grade index, hours: actual weekly hours, s: budgeted hours, reg / tor: requested regular and תורני hours, pupils: average class */
function one(i,hours,s,reg,tor,pupils){
  const R=RATES[level(i)],extra=hours?Math.max(0,hours-s):0,possible=Math.min(extra,15),rate=R[group(pupils)],msgs=[];
  if(reg+tor>possible)msgs.push('חריגה: מבוקשות יותר שעות ממה שיש');
  if(reg>5)msgs.push('חריגה: תל״ן רגיל עד 5 שעות');
  if(tor>10)msgs.push('חריגה: תל״ן תורני עד 10 שעות');
  const over=msgs.length>0;
  if(tor>0)msgs.push(i<4&&tor>5?'נדרש אישור ועדת חריגים, ואישור מיוחד מעל 5 שעות בכיתות א-ד':'נדרש אישור ועדת חריגים');
  const CAP=2020; // grades א-ד: ceiling of all charges together, circular 0450 section 4.5.10
  /* afternoon operation follows the circular: approved תורני hours only, 8 in primary, 11 above it */
  const pm=level(i)===0?(tor>=8?400:0):(tor>=11?600:0);
  const regPay=Math.min(rate*reg,5*R[4]),torPay=Math.min(rate*tor,10*R[4]);
  if(i<4&&regPay+torPay+pm>CAP)msgs.push('הסכום גבוה מ-2,020 ₪, הסכום הכולל המרבי בהוראה לכיתות א-ד (כולל פעילות תורנית). בודקים מול המחוז לפני שגובים');
  return {extra,possible,rate,regPay,torPay,pm,total:regPay+torPay+pm,over,msgs};
}
/* Rent or upkeep of a private building: 5% on top of the approved tuition, for a school funded at 75% or less */
const rent=(tuition,pct)=>tuition>0&&pct>0&&pct<76?Math.round(tuition*5/(115-pct)):0;

const STAGES=[['0-8','א עד ח'],['0-6','א עד ו'],['6-9','ז עד ט'],['8-12','ט עד יב'],['0-12','א עד יב']];
const DAYS=['ראשון','שני','שלישי','רביעי','חמישי','שישי'];
function tln(m,t,H){
  const {esc,num,nf,nf0,ils0,toast,saveCalc,topicHead,topicHist}=H,{formState,reopen}=H;const $=s=>m.querySelector(s);
  const S={rows:GRADES.map(()=>({e:['','','','','',''],s:'',reg:'',tor:'',p:'',c:''}))};let T={sum:0,bad:0};
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl">
     <label class="f">כיתות<select id="ts">${STAGES.map(([k,n])=>`<option value="${k}">${n}</option>`).join('')}</select></label>
     <label class="f">שעת התחלה<input id="t0" type="time" value="08:00"></label>
     <label class="f">מעמד ויום חינוך ארוך<select id="tst">${STATUS.map(([k,n])=>`<option value="${k}">${n}</option>`).join('')}</select></label>
     <label class="f">סוג פיקוח<select id="tp"><option value="0">חרדי או ממלכתי-דתי</option><option value="1">ממלכתי (שעת תקן אחת פחות)</option></select></label></div>
     <h2 class="sec">תוספת לשכירות או אחזקת מבנה פרטי</h2><div class="fl">
     <label class="f">שכר לימוד מאושר לתלמיד, לשנה (₪)<input id="tr" type="number" min="0"></label>
     <label class="f">אחוז התקצוב של המוסד<input id="tpc" type="number" min="0" max="100" placeholder="למשל 75"></label></div>
     <p class="note">רק למוסד מוכר שאינו רשמי או פטור, ששוכר את המבנה או מחזיק מבנה בבעלותו. התוספת: <b id="trent">—</b></p>
     <p class="note">הסכומים לפי הוראת קבע 0450 של משרד החינוך, והם בתוקף גם לתשפ״ז. אלה סכומים מרביים, והגבייה טעונה אישור.</p></div>
    <div class="res"><div class="lab">גבייה שנתית מרבית מכל התלמידים, תל״ן והפעלה אחר הצהריים</div><div class="big" id="tb"></div><dl id="td"></dl><div class="row"><button class="btn l" type="button" id="tsv">שמור בתיק</button></div><div class="note">לפי מספר תלמידים ממוצע בכיתה ומספר הכיתות שהוזן.</div></div></div>
   <div class="sec"><h2>שעות סיום לפי ימים</h2><p class="note">התקן מתמלא לבד לפי טבלת תשפ״ב, שתואמת את תקן המשרד לתשפ״ז ליסודי מוכר לא חרדי, ואפשר לשנות אותו לכל כיתה אם התקן שלך אחר.</p><div class="scroll"><table class="tight"><thead><tr><th>כיתה</th>${DAYS.map(d=>`<th>${d}</th>`).join('')}<th class="n">שעות</th><th class="n">תקן</th><th class="n">תל״ן בפועל</th></tr></thead><tbody id="t1"></tbody></table></div>
     <div class="row"><button class="btn g" type="button" id="tcp">העתקת השורה הראשונה לכל הכיתות</button></div></div>
   <div class="sec"><h2>תל״ן מבוקש וסכום מרבי לתלמיד</h2><p class="note">תלמידים: הממוצע בכיתה. כיתות: כמה כיתות יש בשכבה. כשלא הוזן מספר תלמידים, החישוב לפי הערך הנמוך ביותר לשעה.</p><div class="scroll"><table class="tight"><thead><tr><th>כיתה</th><th class="n">אפשרי</th><th class="n">תל״ן רגיל</th><th class="n">תורני / ייחודי</th><th class="n">תלמידים</th><th class="n">כיתות</th><th class="n">ערך שעה</th><th class="n">רגיל</th><th class="n">תורני</th><th class="n">אחר הצהריים</th><th class="n">סה״כ לתלמיד</th><th>אישור</th></tr></thead><tbody id="t2"></tbody></table></div><p class="note" id="tmsg" role="status"></p></div>`+topicHist(t);
  const idx=()=>{const [a,b]=$('#ts').value.split('-').map(Number);return GRADES.map((g,i)=>i).slice(a,b)};
  const inp=(i,k,l)=>`<input type="number" min="0" step="any" style="width:4.8em" data-i="${i}" data-k="${k}" value="${esc(S.rows[i][k]??'')}" aria-label="${l} כיתה ${GRADES[i]}">`;
  const draw=()=>{const I=idx();
    $('#t1').innerHTML=I.map(i=>`<tr><td>${GRADES[i]}</td>${DAYS.map((d,j)=>`<td><input type="time" style="width:6em;padding:4px" data-i="${i}" data-e="${j}" value="${esc(S.rows[i].e[j])}" aria-label="סיום ביום ${d}, כיתה ${GRADES[i]}"></td>`).join('')}<td class="n" data-h="${i}"></td><td class="n">${inp(i,'s','תקן')}</td><td class="n" data-x="${i}"></td></tr>`).join('');
    $('#t2').innerHTML=I.map(i=>`<tr data-r="${i}"><td>${GRADES[i]}</td><td class="n" data-o="possible"></td><td class="n">${inp(i,'reg','תל״ן רגיל')}</td><td class="n">${inp(i,'tor','תל״ן תורני')}</td><td class="n">${inp(i,'p','תלמידים')}</td><td class="n">${inp(i,'c','מספר כיתות')}</td>${['rate','regPay','torPay','pm','total'].map(k=>`<td class="n" data-o="${k}"></td>`).join('')}<td data-o="msg"></td></tr>`).join('');
    calc()};
  const calc=()=>{const st=$('#tst').value,mam=$('#tp').value==='1',t0=$('#t0').value;let sum=0,pup=0,bad=0,need=0;const notes=[];
    idx().forEach(i=>{const r=S.rows[i],h=weekly(t0,r.e),auto=std(i,st,mam),s=String(r.s).trim()===''?auto:num(r.s),o=one(i,h,s,num(r.reg),num(r.tor),num(r.p));
      $(`[data-i="${i}"][data-k="s"]`).placeholder=auto;$(`[data-h="${i}"]`).textContent=h?nf.format(h):'—';$(`[data-x="${i}"]`).textContent=h?nf.format(o.extra):'—';
      const tr=$(`[data-r="${i}"]`),set=(k,v)=>{tr.querySelector(`[data-o="${k}"]`).textContent=v};
      set('possible',nf.format(o.possible));['rate','regPay','torPay','pm','total'].forEach(k=>set(k,o[k]?ils0(o[k]):'—'));set('msg',o.over?'חריגה':num(r.tor)>0?'ועדת חריגים':'—');if(o.msgs.length)notes.push('כיתה '+GRADES[i]+': '+o.msgs.join(', ')+'.');tr.classList.toggle('ch',o.over);
      const n=num(r.p)*num(r.c);sum+=o.total*n;if(o.total)pup+=n;if(o.over)bad++;else if(num(r.tor)>0)need++});
    $('#tmsg').textContent=notes.join(' ');
    $('#tb').textContent=bad?'—':sum?ils0(sum):'—';
    $('#td').innerHTML=`<dt>תלמידים שמשלמים</dt><dd>${nf0.format(pup)}</dd><dt>שכבות שצריכות ועדת חריגים</dt><dd>${need}</dd><dt>שכבות בחריגה</dt><dd>${bad}</dd>`+(bad?'<dt>הסכום יוצג אחרי תיקון החריגות</dt><dd></dd>':'');
    const x=rent(num($('#tr').value),num($('#tpc').value));$('#trent').textContent=x?ils0(x)+' לתלמיד לשנה':'—';
    T={sum:bad?0:sum,bad}};
  m.addEventListener('input',e=>{const D=e.target.dataset;if(e.target.id==='ts')return draw();
    if(D.e!=null)S.rows[D.i].e[D.e]=e.target.value;else if(D.k)S.rows[D.i][D.k]=e.target.value;calc()});
  $('#tcp').onclick=()=>{const I=idx(),f=S.rows[I[0]].e;I.forEach(i=>{S.rows[i].e=[...f]});draw()};
  const typed=()=>({...formState($('.panel')),_rows:S.rows});
  $('#tsv').onclick=()=>{if(T.bad)return toast('קודם מתקנים את החריגות');if(!T.sum)return toast('אין עדיין נתונים לשמירה');
    saveCalc(t.id,'תל״ן · כיתות '+$('#ts').selectedOptions[0].textContent,ils0(T.sum),'גבייה שנתית מרבית',typed())};
  draw();
  reopen(m,t,o=>{if(Array.isArray(o._rows)&&o._rows.length===GRADES.length)S.rows=o._rows;draw()},typed);
}
/* the maximum of regular תל״ן (five weekly hours) for a grade index */
const full=i=>5*RATES[level(i)][4];
window.MosditTln={weekly,std,one,rent,full};
window.MosditCalcs.tln=tln;
})();
