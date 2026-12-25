/* overview.js: "מבט על" at the top of the first screen (M-237): one card for each subject, with its state, one line and a link to its
   screen: banks, licensing, reports, proper management of the association, and budget against spending.
   It only collects, by the rules of the screens themselves (MosditCash.summary, MosditDocs.evaluate, MosditAmuta.evaluate,
   MosditInfo.nearest, MosditMonthly.budgets), and keeps nothing. No amounts and no names of people, because the first screen
   is seen by whoever is near it. It follows the body and the year chosen in the top bar; the list "דורש טיפול" under it shows all.
   A new subject is a line in CARDS. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const SOON=30,OLD=7; // days before a date, days after which a balance is old: as in the lists and in the card of the banks
const LEVEL={bad:['דורש טיפול','st-blocked'],warn:['לשים לב','st-pending'],ok:['תקין','on'],none:['אין נתונים',''],wait:['בודק…','']};
const n=(k,one,many)=>k===1?one:k+' '+many,show=d=>MosditLicense.show(d),days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);

/* Each card returns [level, line, {to: another screen, tab: the part of the screen, own: its opener}]. x: {today, body, uid, items, tasks} */
const CARDS=[
  {id:'cash',name:'בנקים',async get(){const s=await MosditCash.summary('',true),P=s&&s.P;if(!P)return ['none','עוד לא הוזנה יתרה'];
    if(P.bal<-P.line)return ['bad',P.line?'יתרת חובה מעבר למסגרת':'יתרת חובה'];
    if(s.planned&&s.low.bal<-P.line)return ['bad',`לפי האומדן, צפויה יתרת חובה${P.line?' מעבר למסגרת':''} ב-${show(s.low.date)}`];
    if(s.age>OLD)return ['warn',`היתרה בת ${s.age} ימים`];
    return ['ok','היתרה עודכנה ב-'+show(P.date)]}},
  {id:'docs',name:'רישוי',get({today,body,items}){const rows=items.filter(r=>r.kind==='docs'&&r.inst&&(!body.codes||body.codes.includes(r.inst))),D=rows.map(r=>[r,MosditDocs.evaluate(r,today)]).filter(x=>x[1].level!=='none'),E=D.map(x=>x[1]),L=D.map(x=>x[0]);
    const more=E.length>1||body.insts.length>1,o={tab:more?'all':'docs',own:MosditDocs},sum=(...k)=>E.reduce((s,e)=>s+k.reduce((a,x)=>a+e[x].length,0),0);
    if(!E.length)return ['none','עוד לא סומן אילו מסמכים יש',o];
    const gone=sum('expired'),soon=sum('soon'),gaps=sum('missing','unset','nodate'),red=E.filter(e=>e.level==='red').length,left=body.insts.filter(i=>!rows.some((r,j)=>r.inst===i.code&&MosditDocs.evaluate(r,today).level!=='none')).length;
    const of=(...k)=>{const m=E.filter(e=>k.some(x=>e[x].length)).length;return m>1?` ב-${m} מוסדות`:''};
    /* the readiness score comes first (M-130). Of several institutions: the lowest one, and whose it is */
    const low=E.reduce((a,e,i)=>e.score<E[a].score?i:a,0),same=E.every(e=>e.score===E[low].score),pc=(same?`מוכנות ${E[low].score}%`:`הציון הנמוך ${E[low].score}%, ${L[low].name||L[low].inst}`)+'. ';
    if(gone)return [red?'bad':'warn',pc+n(gone,'מסמך אחד פג','מסמכים פגו')+of('expired'),o];
    if(red)return ['bad',more?pc+n(red,'מוכנות נמוכה במוסד אחד','מוסדות במוכנות נמוכה'):`מוכנות נמוכה, ${E[0].score}%`,o];
    if(soon)return ['warn',pc+n(soon,'מסמך אחד יפוג בחודש הקרוב','מסמכים יפוגו בחודש הקרוב')+of('soon'),o];
    if(gaps)return ['warn',pc+n(gaps,'מסמך אחד חסר או לא סומן','מסמכים חסרים או לא סומנו')+of('missing','unset','nodate'),o];
    if(left)return ['warn',pc+n(left,'מוסד אחד עוד לא מולא','מוסדות עוד לא מולאו'),o];
    return ['ok',pc+'כל המסמכים בתוקף',o]}},
  /* the dates that were published for this user, and the user's tasks with other bodies */
  {id:'',name:'דיווחים',async get({today,tasks}){const d=await MosditInfo.nearest(),T=tasks.filter(t=>!t.done&&t.due&&(t.src==='ext'||/^std-/.test(t.key))),o=d.page?{to:'calendar'}:{to:'',ext:true},late=T.filter(t=>t.due<today).length;
    if(late)return ['bad',n(late,'משימה אחת מול גוף אחר באיחור','משימות מול גופים אחרים באיחור'),{to:'',ext:true}];
    const next=T.map(t=>({title:t.name,from:t.due})).concat(d.next||[]).sort((a,b)=>a.from<b.from?-1:a.from>b.from?1:0)[0];
    if(!next)return ['none','אין מועד קרוב ברשימה',o];
    const k=days(today,next.from);return [k<=SOON?'warn':'ok',`${next.title}, ${k<=0?'היום':k===1?'מחר':k<=SOON?`בעוד ${k} ימים`:show(next.from)}`,o]}},
  {id:'docs',key:'amuta',name:'ניהול תקין',get({today,items}){const a=MosditScope.tag(),o={tab:'amuta',own:MosditDocs};
    const E=items.filter(r=>r.kind==='docs'&&r.amuta&&!r.inst&&(!a.inst&&!a.amuta||r.amuta===a.amuta)).map(r=>MosditAmuta.evaluate(r,today)).filter(e=>e.began),sum=k=>E.reduce((s,e)=>s+e[k].length,0);
    if(!E.length)return ['none','תיק העמותה עוד לא מולא',o];
    if(sum('late'))return ['bad',n(sum('late'),'מועד אחד באיחור','מועדים באיחור'),o];
    if(sum('soon'))return ['warn',n(sum('soon'),'מועד אחד בחודש הקרוב','מועדים בחודש הקרוב'),o];
    if(sum('gaps'))return ['warn',n(sum('gaps'),'מסמך או פרוטוקול אחד חסר','מסמכים או פרוטוקולים חסרים'),o];
    const next=E.map(e=>e.next).filter(Boolean).sort((x,y)=>x.due<y.due?-1:1)[0];
    return ['ok',next?'המועד הבא: '+show(next.due):'אין מועדים פתוחים',o]}},
  {id:'orgbudget',name:'תקציב מול ביצוע',async get({today,body,uid}){const L=MosditMonthly.budgets(uid?await OrgBudget.data(uid):[],body,today.slice(0,7)).filter(b=>b.budget>0||b.actual>0);
    if(!L.length)return ['none','עוד לא הוזן תקציב לשנה הזו'];
    const all={budget:0,left:0},over=L.flatMap(b=>b.parts).filter(p=>p.left<0).length;L.forEach(b=>{all.budget+=b.budget;all.left+=b.left});all.left=Math.round(all.left*100)/100;
    const used=`נוצל או תוכנן ${MosditMonthly.percent(all)}`,s=MosditMonthly.share(all);
    if(all.left<0||over)return ['bad',over?n(over,'חריגה בחלק אחד של התקציב','חלקים של התקציב בחריגה'):used];
    if(L.some(b=>b.over>0))return ['warn','חולק יותר מהמסגרת'];
    return [s>=MosditMonthly.near?'warn':'ok',used]}}
];

let gen=0,last={key:'',got:{}};
const keyOf=c=>c.key||c.id||'dates';
/* box: an empty element. o: {open(id): the user may open this screen and did not hide it, items, tasks}. The cards are drawn at once with
   what the last visit found, and each is filled on its own, so one slow or broken part never holds the others */
function show_(box,o){
  const g=++gen,C=CARDS.filter(c=>!c.id||o.open(c.id)),body=MosditMonthly.body(),key=body.key+'|'+JSON.stringify(MosditScope.tag());if(last.key!==key)last={key,got:{}};
  const got=last.got,tag=body.key==='all'?'':body.title;
  box.innerHTML=`<section class="over" aria-labelledby="ovh"><h2 id="ovh">מבט על${tag?` <small class="note">${esc(tag)}</small>`:''}</h2><ul class="ocards">${C.map(c=>`<li><a data-ov="${keyOf(c)}"></a></li>`).join('')}</ul></section>`;
  const fill=(c,[level,line,x={}])=>{const a=box.querySelector(`[data-ov="${keyOf(c)}"]`);if(!a)return;const [w,p]=LEVEL[level];
    a.className=level;a.href='#'+(x.to||c.id||'dashboard');a.innerHTML=`<b>${c.name}</b><span class="pill ${p}">${w}</span><small>${esc(line)}</small>`;
    a.onclick=e=>{if(x.own)x.own.openAt(x.tab);if(x.ext){e.preventDefault();const t=document.querySelector('#main #win-ext input');if(t){MosditTasks.reveal(t);t.focus({preventScroll:true});t.scrollIntoView({block:'center'})}}}};
  C.forEach(c=>fill(c,got[keyOf(c)]||['wait','']));
  const ready=(async()=>{let uid=null;try{uid=LocalFiles.available()?await Backend.uid():null}catch(e){}return {today:MosditLicense.todayIL(),body,uid,items:o.items,tasks:o.tasks}})();
  return Promise.all(C.map(async c=>{let r;try{r=await c.get(await ready)}catch(e){r=['none','לא נטען. הפרטים במסך עצמו.']}
    if(g!==gen||!box.isConnected)return;got[keyOf(c)]=r;fill(c,r)}))}
window.MosditOverview=Object.freeze({show:show_,reset(){gen++;last={key:'',got:{}}}});
})();
