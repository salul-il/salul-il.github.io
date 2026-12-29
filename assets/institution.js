/* institution.js: one page for each institution, with tabs: licensing, budget, hours, parents, suppliers (M-123).
   It only gathers, for the institution chosen at the top of the screen (MosditScope), what the other screens already keep, by
   their own rules: MosditMonthly.gather and decisions, MosditDocs.evaluate, MosditTimetable, MosditParents.account,
   MosditPayments. It calculates nothing new, keeps nothing, and shows no names of staff, pupils or parents.
   A tab, and every link in it, is shown only if the user may open its screen. */
(function(){
"use strict";
const LEVEL={red:['אדום','st-blocked'],yellow:['צהוב','st-pending'],green:['ירוק','on'],none:['עוד לא מולא','']};
/* main: the screen without which there is no tab. more: the other screens of the subject. from: whose decisions are listed */
const TABS=[
  {id:'lic',name:'רישוי',main:['docs'],more:['cohort','students'],from:['docs']},
  {id:'bud',name:'תקציב',main:['orgbudget','budget'],more:['scenarios','monthly','cash','tln','vacation'],from:['orgbudget','cash']},
  {id:'hours',name:'שעות',main:['timetable'],more:['absence','staff','ofek'],from:[]},
  {id:'par',name:'הורים',main:['parents'],more:['students'],from:['parents']},
  {id:'sup',name:'ספקים',main:['payments','expenses'],more:['upkeep'],from:['expenses']}
];
let tab='',gen=0;
const may=id=>MosditApp.canOpen(id),n=(k,one,many)=>k===1?one:k+' '+many;
const kpis=L=>`<div class="kpis ikp">${L.map(([v,t])=>`<div><b>${v}</b><span>${t}</span></div>`).join('')}</div>`;
const none=(t,id,go)=>`<div class="empty"><p>${t}</p>${may(id)?`<a class="btn g" href="#${id}">${go}</a>`:''}</div>`;
/* items that belong to no institution are not shown here, and the user is told where to assign them */
const loose=(l,id)=>{const k=MosditScope.split()?l.filter(x=>!MosditScope.bodyOf(x)).length:0;return k?`<p class="note">${k===1?'רשומה אחת בלי שיוך למוסד לא מוצגת כאן':k+' רשומות בלי שיוך למוסד לא מוצגות כאן'}. <a href="#${id}">לשיוך, במסך עצמו</a></p>`:''};

/* ---------- the tabs: each gets what was gathered, and returns HTML ---------- */
const VIEW={
  lic({d,H}){const {esc}=H,show=MosditLicense.show,r=(d.ready||[])[0],e=r&&r.e;if(!e||e.score==null)return none('עוד לא סומן אילו מסמכים יש למוסד.','docs','לסימון המסמכים');
    const st=x=>x.st==='expired'?['פג','st-blocked']:x.st==='soon'?['פג בקרוב','st-pending']:x.st==='missing'?['חסר','st-blocked']:x.st==='nodate'?['חסר תאריך','st-pending']:['לא סומן','st-pending'];
    const L=[...e.expired,...e.soon,...e.missing,...e.nodate,...e.unset];
    return kpis([[e.score+'%',`מוכנות <span class="pill ${LEVEL[e.level][1]}">${LEVEL[e.level][0]}</span>`],[`${e.good.length} מתוך ${e.counted.length}`,'מסמכים בתוקף'],[e.next?show(e.next):'—','התוקף הקרוב שמסתיים']])+
      (L.length?`<div class="scroll"><table><thead><tr><th>מסמך</th><th>מצב</th><th>בתוקף עד</th></tr></thead><tbody>${L.map(x=>`<tr><td>${esc(x.name)}</td><td><span class="pill ${st(x)[1]}">${st(x)[0]}</span></td><td>${x.x?show(x.x):'—'}</td></tr>`).join('')}</tbody></table></div>`:'<p>כל המסמכים שנספרים במד המוכנות בתוקף.</p>')},
  bud({d,H}){const {esc,ils}=H,show=MosditLicense.show,k=d.bank,Q=k&&k.P;let h='';
    if(may('orgbudget'))h+=(d.bud||[]).map(b=>`<h3>${esc(b.name)}, ${esc(b.year)}</h3>`+kpis([[ils(b.budget),'חולק'],[ils(b.actual),'בוצע'],[ils(b.left),'נשאר']])+
      (b.parts.length?`<div class="scroll"><table><thead><tr><th>חלק</th><th class="n">תקציב</th><th class="n">בוצע</th><th class="n">נשאר</th><th class="n">נוצל או תוכנן</th></tr></thead><tbody>${b.parts.map(p=>`<tr><td>${esc(p.name)}</td><td class="n">${ils(p.budget)}</td><td class="n">${ils(p.actual)}</td><td class="n${p.left<0?' ch':''}">${ils(p.left)}</td><td class="n">${MosditMonthly.percent(p)}</td></tr>`).join('')}</tbody></table></div>`:'')).join('')||(d.bud?none('אין תקציב שנתי למוסד הזה בשנה שנבחרה. התקציב מזוהה לפי שם המוסד.','orgbudget','למילוי התקציב'):'');
    if(may('cash'))h+=`<h3>בנקים</h3>`+(Q?kpis([[ils(Q.bal),'יתרה נכון ל-'+show(Q.date)],...(k.planned?[[ils(k.close),'אומדן ל-'+show(k.end)]]:[])]):none('אין חשבון בנק עם יתרה שמשויך למוסד הזה.','cash','לחשבונות הבנק'));
    return h},
  hours({tt,H}){if(tt==='bad')return '';const today=MosditLicense.todayIL(),V=tt.filter(v=>MosditScope.mine(v)&&!v.draft&&v.staff.length),v=MosditTimetable.inForce(V,today)||V[V.length-1];
    if(!v)return none('אין מערכת שעות למוסד הזה.','timetable','לבניית מערכת שעות')+loose(tt.filter(x=>x.staff.length),'timetable');
    const L=MosditTimetable.slotsOf(v),c=t=>L.filter(x=>x.t===t).length,P=v.staff.map(p=>MosditTimetable.planOf(v,p,num)),over=P.filter(x=>x.over).length,warn=P.filter(x=>x.warn.length).length,cl=MosditTimetable.clashes(v).length,std=MosditTimetable.allotted(v),f=H.nf.format,show=MosditLicense.show;
    return `<p class="note">לפי המערכת שבתוקף ${show(v.from)} עד ${show(v.to)}${v.from<=today&&today<=v.to?'':'. היא לא בתוקף היום'}.</p>`+kpis([[v.staff.length,v.staff.length===1?'עובד':'עובדים'],[v.classes.length,v.classes.length===1?'כיתה':'כיתות'],[L.length,'שעות שבועיות ששובצו']])+
      `<div class="scroll"><table><thead><tr><th>סוג השעה</th><th class="n">שעות בשבוע</th></tr></thead><tbody>${[['front','פרונטלי'],['ind','פרטני'],['stay','שהייה'],['role','תפקיד']].map(([t,x])=>`<tr><td>${x}</td><td class="n">${c(t)}</td></tr>`).join('')}</tbody></table></div>
      <h3>הקצאת שעות התקן</h3>${std?(std.kinds.length?kpis([[f(std.has),'שעות שבועיות שהוקצו'],[f(std.placed),'מהן שובצו'],[f(Math.abs(std.left)),std.left<0?'שובצו מעבר להקצאה':'נותרו לשיבוץ']])+`<p class="note">${std.kinds.length<4?`נספרו רק: ${std.kinds.map(k=>MosditTimetable.TN[k]).join(', ')}. `:''}ההקצאה היא המספר שהוקלד במסך מערכת השעות, ולא חישוב של התקן.</p>`:`<p>${MosditTimetable.leftText(std,f)}</p>`):`<p class="note">עוד לא הוקלד כמה שעות הוקצו למוסד לשנה הזו. ממלאים במסך <a href="#timetable">מערכת שעות ותכנון משרה</a>, בלשונית „הגדרות”.</p>`}
      <h3>בדיקת השעות</h3><ul class="vlist"><li>${over?n(over,'עובד אחד מעל היקף המשרה המרבי, ונדרש אישור חריג','עובדים מעל היקף המשרה המרבי, ונדרש אישור חריג'):'אין עובדים מעל היקף המשרה המרבי'}</li><li>${warn?n(warn,'לעובד אחד יש הערה בתכנון המשרה','עובדים עם הערה בתכנון המשרה'):'אין הערות בתכנון המשרה'}</li><li>${cl?n(cl,'שעה אחת שבה יותר ממורה אחד באותה כיתה','שעות שבהן יותר ממורה אחד באותה כיתה'):'אין שעה עם יותר ממורה אחד באותה כיתה'}</li></ul>`+loose(tt.filter(x=>x.staff.length),'timetable')},
  par({d,H,all}){const {esc,ils}=H,now=d.today,S=d.sets;if(!S)return '';all=all.filter(s=>!S.some(o=>o.id===s.id));
    if(!S.length)return none('אין רשימת תשלומי הורים למוסד הזה.','parents','לתשלומי ההורים')+loose(all,'parents');
    const R=S.map(s=>s.kids.reduce((o,k)=>{const a=MosditParents.account(s,k,now);o.total+=a.total;o.paid+=a.paid;o.open+=a.open;o.late+=a.late;if(a.late)o.n++;return o},{s,total:0,paid:0,open:0,late:0,n:0})),sum=k=>R.reduce((x,r)=>x+r[k],0);
    return kpis([[ils(sum('paid')/100),'שולם'],[ils(sum('open')/100),'עוד לא שולם'],[ils(sum('late')/100),sum('n')?`באיחור, ${n(sum('n'),'תלמיד אחד','תלמידים')}`:'באיחור']])+
      `<div class="scroll"><table><thead><tr><th>רשימה</th><th class="n">תלמידים</th><th class="n">חיובים</th><th class="n">שולם</th><th class="n">פתוח</th><th class="n">באיחור</th></tr></thead><tbody>${R.map(r=>`<tr><td>${esc(r.s.name)}${r.s.year?', '+esc(r.s.year):''}</td><td class="n">${r.s.kids.length}</td>${['total','paid','open','late'].map(k=>`<td class="n${k==='late'&&r.late?' ch':''}">${ils(r[k]/100)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`+loose(all,'parents')},
  sup({d,H}){const {ils}=H,o=MosditPayments.owner(),all=MosditPayments.byMonth()[d.m]||0,gone=all-(MosditPayments.byMonth('9999-12-31')[d.m]||0);let h='';
    if(may('payments')){h+='<h3>תשלומים וקובץ מס״ב</h3>';
      h+=o.empty||!MosditScope.mine(o.x)?`<div class="empty"><p>${o.empty?'רשימת הספקים לא פתוחה עכשיו':'הרשימה הפתוחה עכשיו לא שייכת למוסד הזה'}. פרטי הבנק נשמרים רק בקובץ המוצפן שלך, ולכן פותחים אותו במסך התשלומים.</p><a class="btn g" href="#payments">לתשלומים</a></div>`
        :kpis([[o.x.suppliers.length,'ספקים ומוטבים'],[ils(all/100),'לתשלום החודש'],...(gone?[[ils(gone/100),'מהם סומנו שיצאו מהבנק']]:[])])}
    if(may('expenses')&&d.req){const q=f=>{const l=d.req.rows.filter(f);return [l.length,ils(l.reduce((s,x)=>s+x.amount,0))]};
      h+=`<h3>אישורים והוצאות</h3><div class="scroll"><table><thead><tr><th>מצב</th><th class="n">בקשות</th><th class="n">סכום</th></tr></thead><tbody>${[['מחכות לאישור',x=>x.status==='submitted'],['הוצאות שאושרו ועוד לא שולמו',x=>x.kind==='expense'&&x.status==='approved'],['הוצאות ששולמו החודש',x=>x.kind==='expense'&&x.status==='paid'&&x.paid_on.slice(0,7)===d.m]].map(([t,f])=>{const [c,s]=q(f);return `<tr><td>${t}</td><td class="n">${c}</td><td class="n">${s}</td></tr>`}).join('')}</tbody></table></div>`}
    return h}
};
const num=v=>parseFloat(MosditExport.typed(v))||0;
/* a part that gather could not read: which tab it is missing from */
const BAD={lic:[],bud:['budget','bank'],hours:[],par:['parents'],sup:['req']};

/* ---------- the list of institutions, when none is chosen ---------- */
function list(m,t,H,I){const {esc,topicHead,items}=H,today=MosditLicense.todayIL(),docs=may('docs')?items('docs'):[];
  const card=i=>{const r=docs.find(x=>x.inst===i.code),e=r&&MosditDocs.evaluate(r,today),l=LEVEL[e?e.level:'none'];
    return `<button class="drawer inst" type="button" data-body="i:${esc(i.code)}"><b>${esc(i.name||'מוסד '+i.code)}</b><small>סמל ${esc(i.code)}${i.amuta?', '+esc(i.amuta_name||'עמותה או חברה '+i.amuta):''}</small>${may('docs')?`<small>מוכנות המסמכים: <span class="pill ${l[1]}">${e&&e.score!=null?e.score+'%':l[0]}</span></small>`:''}</button>`};
  m.innerHTML=topicHead(t)+(I.length?`<div class="grid">${I.map(card).join('')}</div>`:MosditAuth.isAdmin()?'<div class="empty">עוד אין מוסדות עם רשימת מסמכים.</div>':'<div class="empty"><p>עוד לא הוגדרו מוסדות בחשבון שלך.</p><a class="btn g" href="#license">לרישיון ולמוסדות</a></div>')}

async function institution(m,t,H){
  const g=++gen,{esc,items}=H,own=MosditScope.tag(),I=MosditScope.insts().filter(i=>!own.amuta||own.inst||i.amuta===own.amuta),i=own.inst?I.find(x=>x.code===own.inst):MosditScope.insts().length===1&&I[0];
  if(!i)return list(m,t,H,I);
  const T=TABS.filter(x=>x.main.some(may));if(!T.some(x=>x.id===tab))tab=(T[0]||{}).id||'';
  m.innerHTML=`<h1>${esc(i.name||'מוסד '+i.code)}</h1><p class="lead">סמל מוסד ${esc(i.code)}${i.amuta?', '+esc(i.amuta_name||'עמותה או חברה '+i.amuta):''}.</p>
    <div class="row">${MosditScope.insts().length>1?'<button class="btn g" type="button" data-body="">כל המוסדות</button>':''}</div>
    <div class="seg btabs" role="group" aria-label="חלקי העמוד">${T.map(x=>`<button type="button" data-it="${x.id}" aria-pressed="${x.id===tab}">${x.name}</button>`).join('')}</div><div id="ib"><p class="note">טוען…</p></div>`;
  if(!T.length){m.querySelector('#ib').innerHTML='<div class="empty">המסכים של העמוד הזה לא כלולים ברישיון.</div>';return}
  let x;
  try{const d=await MosditMonthly.gather(H,MosditLicense.todayIL().slice(0,7)),u=await Backend.uid();
    /* the tasks are of the user and not of one institution, and are on the first screen */
    d.tasks=[];let tt=[],all=[];
    if(LocalFiles.available()){try{const o=await LocalFiles.getNote(u,'timetable'),c=o&&MosditTimetable.clean(o);tt=c?c.versions:[]}catch(e){tt='bad'}try{all=await MosditParents.data(u)}catch(e){}}
    x={d,H,tt,all}}catch(e){if(g===gen&&m.isConnected)m.querySelector('#ib').innerHTML='<p class="note" role="alert">העמוד לא נטען. נסו לפתוח אותו שוב.</p>';return}
  if(g!==gen||!m.isConnected)return;
  const dec=MosditMonthly.decisions(x.d,H.ils,MosditLicense.show).filter(o=>may(o.to)),of=k=>dec.filter(o=>k.from.includes(o.to));
  T.forEach(k=>{const c=of(k).length;if(c)m.querySelector(`[data-it=${k.id}]`).innerHTML=`${k.name} <span class="pill st-pending">${c}<span class="vh"> דורשים טיפול</span></span>`});
  /* the page is of one institution, so its name is not repeated in every line */
  const bare=s=>[': ',', '].reduce((a,x)=>i.name&&a.startsWith(i.name+x)?a.slice(i.name.length+2):a,s);
  const go=id=>{tab=id;const k=T.find(o=>o.id===id),D=of(k),bad=BAD[id].some(b=>x.d.bad.includes(b))||id==='hours'&&x.tt==='bad';
    m.querySelectorAll('[data-it]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.it===id));
    const scr=[...k.main,...k.more].filter(may),calc=items('calc').filter(c=>c.inst===i.code&&scr.includes(c.topic==='mitar'?'budget':c.topic)&&MosditScope.fits(c)).sort((a,b)=>b.ts-a.ts).slice(0,3);
    m.querySelector('#ib').innerHTML=`<section class="panel ipan" aria-label="${k.name}"><h2>${k.name}</h2>${bad?'<p class="note" role="alert">חלק מהנתונים לא נטענו, ולכן הם חסרים כאן.</p>':''}
      ${D.length?`<ul class="mdec">${D.slice(0,5).map(o=>`<li><span class="pill ${o.now?'st-blocked':'st-pending'}">${o.now?'דחוף':'לשים לב'}</span> ${esc(bare(o.t))}</li>`).join('')}</ul>${D.length>5?`<p class="note">${n(D.length-5,'ועוד עניין אחד','עניינים נוספים')}, במסכים עצמם.</p>`:''}`:''}
      ${VIEW[id](x)}
      ${calc.length?`<h3>חישובים שמורים של המוסד</h3><ul class="hist">${calc.map(c=>`<li><div class="t">${esc(c.label)}<small>${esc(MosditApp.topicName(c.topic))} · ${esc(new Date(c.ts).toLocaleDateString('he-IL'))}</small></div><span class="v">${esc(c.value)}</span>${c.inputs?`<button class="btn g" type="button" data-open="${esc(c.key)}" aria-label="פתיחה: ${esc(c.label)}">פתיחה</button>`:''}</li>`).join('')}</ul>`:''}
      <h3>המסכים המלאים</h3><div class="row">${scr.map(s=>`<a class="btn g" href="#${s}">${esc(MosditApp.topicName(s))}</a>`).join('')}</div></section>`};
  m.querySelectorAll('[data-it]').forEach(b=>b.onclick=()=>go(b.dataset.it));go(tab)}
window.MosditInstitution=Object.freeze({reset(){gen++;tab=''}});
window.MosditCalcs=window.MosditCalcs||{};window.MosditCalcs.institution=institution;
})();
