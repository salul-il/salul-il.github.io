/* firststeps.js: a short list on the first screen for a new institution: what is already in the system, and what comes next (M-211).
   Every step is checked against what is really kept, so nobody ticks anything. The list ends by itself when all is done, or
   when the user hides it; the screen "התאמת התפריט" brings it back. Kept in this browser (LocalFiles note 'steps'): {off}. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const NOTE='steps';
/* [screen, what to do, how it helps, is it done]. A step of a screen that is closed or hidden for this user is not listed */
const STEPS=[
  ['license','להוסיף את המוסד','שם וסמל, כדי שהנתונים יישמרו תחת המוסד הנכון',()=>(MosditAuth.profile().institutions||[]).length>0],
  ['docs','לסמן אילו מסמכי רישוי כבר יש','מתקבל מד מוכנות, ותזכורת לפני שמסמך פג',(u,items)=>items.some(x=>x.kind==='docs'&&x.inst&&Object.values(x.docs||{}).some(d=>d&&d.s))],
  ['orgbudget','להקליד את התקציב השנתי','רואים כמה נשאר בכל חלק של התקציב',async u=>(await OrgBudget.data(u)).length>0],
  ['cash','להוסיף חשבון בנק ויתרה','רואים כמה כסף יש ומה צפוי עד סוף השנה',async()=>{const s=await MosditCash.summary();return !!s&&s.accounts>0}],
  ['timetable','להתחיל את מערכת השעות','משם מגיעים גם העובדים להיעדרויות ולתכנון המשרה',async u=>{const d=await LocalFiles.getNote(u,'timetable');return !!d&&!!MosditTimetable.clean(d)}],
  ['parents','לפתוח רשימת תשלומי הורים','רואים מי שילם, מי באיחור ומה צפוי להיכנס',async u=>(await MosditParents.data(u)).length>0],
  ['backup','לעשות גיבוי ראשון','חלק מהנתונים נשמרים רק בדפדפן הזה',async u=>{const b=await LocalFiles.getNote(u,'backup');return !!(b&&b.ts)}]
];
let gen=0,last=null;
async function hidden(){try{const d=await LocalFiles.getNote(await Backend.uid(),NOTE);return !!(d&&d.off)}catch(e){return false}}
const set=async off=>LocalFiles.setNote(await Backend.uid(),NOTE,{off});
/* Only for whoever holds the license, and not for staff of an institution or for an administrator.
   o: {may(id): open for this user and not hidden, items, toast} */
async function show(box,o){
  const g=++gen,here=()=>g===gen&&box.isConnected;
  const draw=R=>{const left=R.filter(x=>!x.ok),next=left[0];if(!next){box.innerHTML='';return}
    const row=x=>`<li class="${x.ok?'done':''}"><span class="t">${x.ok?`<span class="vh">הושלם: </span>${esc(x.what)}`:`<a href="#${x.id}">${esc(x.what)}</a>`}</span>${x.ok?'<span class="pill on" aria-hidden="true">הושלם</span>':''}</li>`;
    box.innerHTML=`<section class="panel attn" aria-labelledby="stph"><h2 id="stph">צעדים ראשונים <small class="note">${R.length-left.length} מתוך ${R.length} הושלמו</small></h2>
     <p>הצעד הבא: <b>${esc(next.what)}</b>. ${esc(next.how)}.</p><div class="row"><a class="btn" href="#${next.id}">למסך</a><button class="btn g" type="button" id="stpx">הסתרת הרשימה</button></div>
     <details><summary>כל הצעדים</summary><ul class="tlist">${R.map(row).join('')}</ul></details></section>`;
    box.querySelector('#stpx').onclick=async()=>{gen++;last=null;box.innerHTML='';document.querySelector('#main').focus({preventScroll:true});
      try{await set(true);o.toast('הרשימה הוסתרה. אפשר להחזיר אותה בהתאמת התפריט.')}catch(e){o.toast('השמירה בדפדפן נכשלה, והרשימה תופיע שוב')}}};
  try{
    if(MosditDemo.on||MosditAuth.isAdmin()||!MosditLicense.valid(MosditAuth.profile())||!LocalFiles.available())return;
    if(last)draw(last);
    const u=await Backend.uid();if(await hidden()||!here()){if(here())box.innerHTML='';return}
    const R=(await Promise.all(STEPS.filter(s=>o.may(s[0])).map(async([id,what,how,done])=>{try{return {id,what,how,ok:!!await done(u,o.items)}}catch(e){return null}}))).filter(Boolean);
    if(!here())return;
    /* finished: it stays finished, also if something is deleted later */
    if(R.length&&R.every(x=>x.ok)){box.innerHTML='';last=null;return await set(true)}
    last=R;const a=document.activeElement;if(!box.contains(a))draw(R)}catch(e){}}
window.MosditSteps=Object.freeze({show,hidden,back:()=>set(false),reset(){gen++;last=null}});
})();
