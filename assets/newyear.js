/* newyear.js: opening a school year in one press (M-157). It makes a DRAFT of the new year from the previous one: the
   timetable and staff (timetable.js), and the yearly budgets (orgbudget.js), both kept in this browser only. Pupils are
   moved up a grade on their own screen (students.js), since their details are held in memory only.
   Nothing of the previous year is changed or deleted. Switching the draft on only sets a date from which it is closed for editing.
   The license is checked here, in the browser, as long as the data itself is in the browser. When it moves to the server, so must the check. */
(function(){
"use strict";
/* From this day of the previous year a draft may be opened. A proposal, waiting for the owner's decision (M-157) */
const OPEN='05-01';
const HEB=()=>MosditCohort.HEB,Lic=()=>MosditLicense;
const starts=y=>(y-1)+'-09-01',opens=y=>(y-1)+'-'+OPEN;
/* Someone who works through an institution has no license of their own, and the institution's counts. Whoever manages it knows its last day.
   Its other people are not told that day (org_covers in the database), so for them a year is covered once it has started. 'ask': not known here */
function reach(y){const d=starts(y),today=Lic().todayIL(),orgs=MosditMembers.base.state().orgs.filter(o=>o.active&&o.until>=today);
  if(Lic().covers(d)||orgs.some(o=>o.until>=d))return 'yes';
  return MosditShared.any()||MosditRequests.modules().length?d<=today?'yes':orgs.length?'no':'ask':orgs.length&&d<=today?'yes':'no'}
const licensed=y=>reach(y)==='yes';
/* why the year cannot be switched on, as the beginning of a sentence. Empty when it can */
const WHY={no:'הרישיון שלך לא מגיע ל-',ask:'הרישיון של המוסד מנוהל אצל מנהל המוסד, ומכאן לא רואים אם הוא מגיע ל-'},why=y=>WHY[reach(y)]?WHY[reach(y)]+Lic().show(starts(y)):'';
const choices=()=>{const s=MosditCohort.schoolYear(new Date());return [s,s+1].filter(y=>HEB()[y])};
let Y=0;

/* what there is for a year: {tt, bud}, each {state:'none'|'can'|'draft'|'on', n, text} */
async function look(y,user,live){
  const T=MosditTimetable,D=Lic().has('timetable')&&user?T.clean(await LocalFiles.getNote(user,'timetable')):null,l=D?T.yearsOf(D,y):[];
  /* every body has a timetable of its own. The state shown is that of the one with the most left to do */
  const x=['draft','can','on','none'].map(s=>l.find(o=>o.state===s)).find(Boolean)||{state:'none'};x.all=l.filter(o=>o.v);x.can=l.some(o=>o.state==='can');
  if(!live())throw new Error('signed out'); // the budgets are kept in memory, so they are not read for a user who left
  const B=await OrgBudget.data(user),b=OrgBudget.yearOf(B,y);
  return {D,B,tt:x,bud:b}}

async function page(m){
  const esc=H.esc,toast=H.toast,today=Lic().todayIL(),L=window.LocalFiles;let user=null;
  if(!choices().includes(Y))Y=choices()[today>=opens(choices()[1])?1:0];
  m.innerHTML='<h1>פתיחת שנת לימודים</h1><p class="lead">לחיצה אחת מכינה טיוטה של השנה החדשה לפי השנה הקודמת. מעדכנים רק מה שהשתנה, ואז מפעילים. השנה הקודמת לא נמחקת ולא משתנה.</p><div id="ny"><p class="note">טוען…</p></div>';
  try{if(!L||!L.available())throw 0;user=await Backend.uid()}catch(e){}
  const box=m.querySelector('#ny');
  if(!user){box.innerHTML='<div class="empty">הדפדפן הזה לא מאפשר שמירה, ולכן אי אפשר להכין בו טיוטה.</div>';return}
  const draw=async focus=>{let S;try{S=await look(Y,user,()=>box.isConnected)}catch(e){if(box.isConnected)box.innerHTML='<div class="empty">אי אפשר לקרוא את הנתונים שבדפדפן. רעננו את הדף ונסו שוב.</div>';return}
    if(!box.isConnected)return;
    const {tt,bud}=S,h=HEB(),early=today<opens(Y),lic=licensed(Y),can=(tt.can||bud.can.length>0),drafts=(tt.state==='draft'?1:0)+bud.drafts.length;
    const ST={none:['אין ממה להעתיק',''],can:['מוכן להעתקה','st-pending'],draft:['טיוטה','st-pending'],on:['קיימת','on']},pill=s=>`<span class="pill ${ST[s][1]}">${ST[s][0]}</span>`;
    const bs=bud.drafts.length?'draft':bud.can.length?'can':bud.on.length?'on':'none',v=tt.v;
    const row=(n,s,what,check)=>`<tr><td><b>${n}</b></td><td>${s}</td><td>${what}</td><td>${check}</td></tr>`;
    box.innerHTML=`<div class="panel"><div class="fl"><label class="f">איזו שנה לפתוח<select id="nyy">${choices().map(y=>`<option value="${y}" ${y===Y?'selected':''}>${h[y]}, לפי ${h[y-1]||y-1}</option>`).join('')}</select></label></div>
      ${early?`<p>טיוטה ל${h[Y]} אפשר לפתוח מ-${Lic().show(opens(Y))}.</p>`:''}
      ${lic?'':`<p>${why(Y)}. אפשר להכין טיוטה ולראות אותה, אבל להפעיל אותה רק ${reach(Y)==='ask'?'מהיום הזה':'אחרי חידוש'}. <a href="#license">הרישיון שלי</a></p>`}
      <div class="row">${can&&!early?`<button class="btn" type="button" id="nyc">הכנת טיוטה ל${h[Y]}</button>`:''}${drafts?`<button class="btn ${can?'g':''}" type="button" id="nya" ${lic?'':'disabled'}>הפעלת ${h[Y]}</button><button class="btn g" type="button" id="nyd" data-ask="הטיוטה של ${h[Y]}">מחיקת הטיוטה</button>`:''}</div>
      ${drafts?`<p class="note">אחרי ההפעלה, ${h[Y-1]||'השנה הקודמת'} נסגרת לעריכה מ-${Lic().show(starts(Y))}, ונשארת לצפייה. אפשר לפתוח אותה שוב לעריכה במסך שלה.</p>`:''}
      ${!can&&!drafts&&!early?'<p class="note">אין מה להעתיק לשנה הזו: או שהיא כבר קיימת, או שאין בדפדפן הזה נתונים של השנה שלפניה.</p>':''}</div>
     <div class="sec"><h2>מה עובר ומה צריך לבדוק</h2><div class="scroll"><table><thead><tr><th>נתון</th><th>מצב</th><th>מה קורה בטיוטה</th><th>מה לבדוק</th></tr></thead><tbody>
      ${Lic().has('timetable')?row('<a href="#timetable">מערכת שעות, עובדים ותפקידים</a>',tt.all.length>1?tt.all.map(o=>`${pill(o.state)} <small>${esc(o.key?MosditScope.label(MosditScope.kept(o.v)):'ללא שיוך')}: ${o.v.staff.length} עובדים, ${o.v.classes.length} כיתות</small>`).join('<br>'):pill(tt.state)+(v?`<br><small>${v.staff.length} עובדים, ${v.classes.length} כיתות</small>`:''),'מועתקים לגרסה חדשה מ-1 בספטמבר. פעילויות עם תאריך לא מועתקות','מי עזב, היקפי משרה, וכיתות שנפתחו או נסגרו. גמול בגרות: מספר התלמידים בקבוצה'):''}
      ${row('<a href="#orgbudget">תקציב שנתי ופעילויות</a>',pill(bs)+(bud.names.length?`<br><small>${bud.names.map(esc).join(', ')}</small>`:''),'מועתקים החלקים, הפעילויות והסכומים שתוכננו. הסכומים בפועל נשארים ריקים','המסגרת השנתית והסכומים המתוכננים')}
      ${Lic().has('students')?row('<a href="#students">תלמידים</a>','במסך התלמידים','עולים שכבה, בלשונית „השנה הבאה”. הרשימה נמצאת בזיכרון הדף בלבד, ולכן עושים את זה שם','מי נשאר כיתה, מי עזב, והמסלול של כל תלמיד'):''}
      ${row('<a href="#people">פרטי עובדים</a>','לא משתנה','הפרטים לא שייכים לשנה, ונשארים כמו שהם','דרגה, ותק ושכר מעודכנים')}
      ${row('קובצי SACAL, MUCARIM ומיתר','לא מועתק','כל שנה עם הקבצים שלה','להעלות את הקבצים של השנה החדשה')}</tbody></table></div>
      <p class="note">הכול נשמר בדפדפן הזה בלבד, ולא נשלח לשרת. לפני פתיחת שנה כדאי להוריד גיבוי של מערכת השעות.</p></div>`;
    const q=s=>box.querySelector(s),save=()=>Promise.all([S.D&&L.setNote(user,'timetable',S.D),OrgBudget.save(user)]);
    const run=async(b,fn,done)=>{box.querySelectorAll('button').forEach(x=>x.disabled=true);try{fn();await save();toast(done)}catch(e){OrgBudget.reset();toast('השמירה בדפדפן נכשלה, והשינוי האחרון לא נשמר. ייתכן שאין מספיק מקום במכשיר')}await draw('#nyy')};
    q('#nyy').onchange=e=>{Y=+e.target.value;draw('#nyy')};
    if(q('#nyc'))q('#nyc').onclick=e=>run(e.target,()=>{if(tt.can)MosditTimetable.nextYear(S.D,Y);OrgBudget.nextYear(S.B,Y)},'הטיוטה מוכנה');
    if(q('#nya'))q('#nya').onclick=e=>{if(!licensed(Y))return;run(e.target,()=>{if(S.D)MosditTimetable.activate(S.D,Y,starts(Y));OrgBudget.activate(S.B,Y,starts(Y))},HEB()[Y]+' הופעלה')};
    if(q('#nyd'))q('#nyd').onclick=e=>{run(e.target,()=>{if(S.D)MosditTimetable.dropDraft(S.D,Y);OrgBudget.dropDraft(S.B,Y)},'הטיוטה נמחקה. השנה הקודמת לא השתנתה')};
    if(focus&&q(focus))q(focus).focus({preventScroll:true})};
  draw()}
let H=null;
window.MosditNewYear=Object.freeze({init(h){H=h},page,starts,licensed,why});
})();
