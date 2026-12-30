/* monthly.js: a one-page monthly report for the owner of the institutions: what needs a decision, budget against
   spending, the banks, readiness and approvals. It only gathers what the other screens already keep, by their own rules
   (OrgBudget.summary, MosditCash.summary, MosditDocs.evaluate, MosditParents.expected, requests), and calculates nothing new.
   The lines the user types here stay in this browser (LocalFiles note 'monthly'). Nothing is sent anywhere. */
(function(){
"use strict";
const NEAR=90,OLD=7,MAX={dec:9,budget:6,bank:4,ready:6};   // MAX: lines of each part, so that the report stays on one page
const VIEWS=[['report','דוח לבעלות'],['close','סגירת חודש'],['use','תקציב משרד החינוך']];
const PARTS={budget:'תקציב מול ביצוע',bank:'מצב הבנקים',ready:'מוכנות מסמכים',req:'אישורים ותשלומים'};
const LEVEL={red:['אדום','st-blocked'],yellow:['צהוב','st-pending'],green:['ירוק','on'],none:['עוד לא מולא','']};
const fresh=()=>({to:'הבעלות',hide:{},text:{}});
/* what was kept in the browser, or came from a backup file: only known fields come in, as text */
function clean(d){const o=x=>x&&typeof x==='object'?x:{},p=fresh(),tx=v=>String(v??'').slice(0,600);d=o(d);if(d.to!=null)p.to=tx(d.to).slice(0,80);
  Object.keys(PARTS).forEach(k=>{if(o(d.hide)[k])p.hide[k]=1});
  for(const [k,x] of Object.entries(o(d.text)))if(o(x).add||o(x).note)p.text[k]={add:tx(x.add),note:tx(x.note)};
  if(d.close)p.close=MosditClose.clean(d.close);   // the closing of the month (monthclose.js)
  return p}
let D=null,unsure=false,gen=0,mo='',tab='report';
const r2=v=>Math.round(v*100)/100;
const same=(a,b)=>String(a||'').trim()===String(b||'').trim();
const shift=(m,n)=>{const [y,x]=m.split('-').map(Number),d=new Date(Date.UTC(y,x-1+n,1));return d.toISOString().slice(0,7)};
const monthName=m=>new Date(m+'-01T00:00:00Z').toLocaleDateString('he-IL',{month:'long',year:'numeric',timeZone:'UTC'});
const many=(n,one,more)=>n===1?one:n+' '+more;

/* the body chosen at the top of the screen: its name, and the names of its institutions. names is null when all are shown */
function body(){
  const t=MosditScope.tag(),p=MosditAuth.profile()||{},l=(MosditAuth.isAdmin()?p.institutions||[]:MosditScope.insts()).map(i=>({code:String(i.code),name:i.name||'מוסד '+i.code,amuta:String(i.amuta||'')}));
  const on=t.inst?l.filter(i=>i.code===t.inst):t.amuta?l.filter(i=>i.amuta===t.amuta):l,title=MosditScope.label({inst:t.inst,amuta:t.amuta});
  return {key:t.inst?'i'+t.inst:t.amuta?'a'+t.amuta:'all',title:title||'כל המוסדות',insts:on,one:!!t.inst,codes:t.inst?[t.inst]:t.amuta?on.map(i=>i.code):null,names:t.inst?[title]:t.amuta?on.map(i=>i.name).concat(title):null}}
const inBody=(b,name)=>!b.names||b.names.some(n=>same(n,name));

/* ---------- gathering ---------- */
/* the budgets of the year: the one chosen at the top, or the one the month is in (a school year, or a calendar year) */
function budgets(all,b,m){
  const sy=MosditScope.schoolYear(),ty=MosditScope.taxYear(),[y,x]=m.split('-').map(Number),school=sy||(ty?0:MosditCohort.schoolYear(new Date(y,x-1,1))),tax=ty||(sy?0:y);
  return all.filter(o=>!o.draft&&inBody(b,o.name)&&(school&&OrgBudget.yearNum(o.year)===school||tax&&same(o.year,tax))).map(o=>{const s=OrgBudget.summary(o),actual=r2(s.parts.reduce((n,p)=>n+p.actual,0));
    return {name:o.name,year:o.year,budget:s.split,actual,left:s.left,over:s.frame>0?Math.max(0,-s.free):0,frame:s.frame,parts:s.parts.map(p=>({name:p.name,budget:p.budget,actual:p.actual,left:p.left}))}})}
const yearKey=y=>OrgBudget.yearNum(y)||String(y).trim();   // the same year, however its marks are typed
/* spent and planned together, as a share of the budget */
const share=x=>x.budget>0?(x.budget-x.left)/x.budget*100:null;

/* the same share as it is written everywhere: whole percents, but never 100% while something is left or after it was passed */
const percent=x=>{const s=share(x);if(s==null)return '—';const r=Math.round(s);return (x.left>0?Math.min(r,99):x.left<0?Math.max(r,101):r)+'%'};

/* every part on its own: one that cannot be read is reported as such, and the rest of the report still shows */
async function gather(H,m){
  const b=body(),id=await Backend.uid(),today=MosditLicense.todayIL(),L=window.LocalFiles,on=!!(L&&L.available()),bad=[];
  const part=async(k,f)=>{try{return await f()}catch(e){bad.push(k);return null}};
  const [bud,bank,sets,req]=await Promise.all([
    part('budget',async()=>budgets(on?await OrgBudget.data(id):[],b,m)),
    part('bank',()=>MosditCash.summary(m,true)),
    part('parents',async()=>{const all=await MosditParents.data(id);return all.filter(s=>MosditScope.bodyOf(s)?MosditScope.mine(s):inBody(b,s.name))}),
    part('req',async()=>{if(!MosditRequests.has('expenses'))return null;const r=await Backend.reqList('expenses',m+'-01'),name=i=>(r.orgs.find(o=>o.id===i)||{}).name;
      return {all:!!r.more,rows:r.rows.filter(x=>inBody(b,name(x.org))).map(x=>({kind:x.kind,status:x.status,amount:+x.amount||0,title:x.data.title||'',org:name(x.org)||'',paid_on:x.paid_on||''}))}})]);
  const rows=MosditLicense.has('docs')?H.items('docs').filter(r=>r.inst&&(!b.codes||b.codes.includes(r.inst))):null;
  const ready=rows&&rows.map(r=>({name:r.name||'מוסד '+r.inst,e:MosditDocs.evaluate(r,today)})).concat(b.insts.filter(i=>!rows.some(r=>r.inst===i.code)).map(i=>({name:i.name,e:null})));
  /* only tasks that are about other bodies. What the user noted for themselves is not for the owner */
  const tasks=H.items('task').filter(t=>!t.done&&t.due&&t.due<today&&(t.src==='ext'||String(t.key).startsWith('std-'))).map(t=>({name:t.name,due:t.due}));
  return {m,today,body:b,bud,bank,sets,late:sets?MosditParents.expected(sets,today).late/100:null,req,ready,tasks,bad}}

/* ---------- what needs a decision: [urgent, text, screen] ---------- */
function decisions(d,ils,show){
  const out=[],add=(now,t,to)=>out.push({now,t,to});
  (d.bud||[]).forEach(b=>{const at=d.bud.length>1||!d.body.one?b.name+', ':'';
    b.parts.forEach(p=>{const s=share(p);
      if(p.left<0)add(1,`${at}${p.name}: חריגה של ${ils(-p.left)} מהתקציב. לאשר תוספת או לצמצם.`,'orgbudget');
      else if(s>=NEAR)add(0,`${at}${p.name}: נוצלו או תוכננו ${percent(p)} מהתקציב, ונשארו ${ils(p.left)}.`,'orgbudget')});
    if(b.over)add(1,`${at}חולקו ${ils(b.over)} מעל המסגרת השנתית.`,'orgbudget')});
  const k=d.bank;if(k&&k.P){
    if(k.planned&&k.low.bal<-k.P.line)add(1,`בנקים: לפי האומדן, ב-${show(k.low.date)} תהיה יתרת חובה של ${ils(-k.low.bal)}${k.P.line?', יותר ממסגרת האשראי':''}.`,'cash');
    else if(k.P.bal<-k.P.line)add(1,`בנקים: היתרה היא חובה של ${ils(-k.P.bal)}${k.P.line?', יותר ממסגרת האשראי':''}.`,'cash')}
  const w=d.req?d.req.rows.filter(r=>r.status==='submitted'):[];
  if(w.length){const s=w.reduce((n,r)=>n+r.amount,0);add(1,`${many(w.length,'בקשה אחת מחכה','בקשות מחכות')} לאישור${s?', סה״כ '+ils(s):''}: ${w.slice().sort((a,b)=>b.amount-a.amount).slice(0,3).map(r=>r.title||'בלי שם').join(', ')}${w.length>3?' ועוד':''}.`,'expenses')}
  (d.ready||[]).filter(r=>r.e).forEach(({name,e})=>{const l=x=>x.slice(0,3).map(y=>y.name).join(', ')+(x.length>3?` ועוד ${x.length-3}`:'');
    if(e.expired.length)add(1,`${name}: פג התוקף של ${l(e.expired)}.`,'docs');
    if(e.soon.length)add(0,`${name}: בחודש הקרוב פג התוקף של ${l(e.soon)}.`,'docs')});
  if(d.tasks.length)add(0,`${d.tasks.length===1?'משימה אחת מול גופים אחרים עברה':d.tasks.length+' משימות מול גופים אחרים עברו'} את המועד: ${d.tasks.slice(0,3).map(t=>t.name).join(', ')}${d.tasks.length>3?' ועוד':''}.`,'dashboard');
  if(d.late>0)add(0,`תשלומי הורים באיחור: ${ils(d.late)}.`,'parents');
  /* urgent first, and one of every kind before a second of the same kind, so that many institutions do not push the rest out */
  const nth={};out.forEach(x=>{const k=x.now+x.to;x.i=nth[k]=(nth[k]||0)+1});
  return out.sort((a,b)=>b.now-a.now||a.i-b.i)}

/* ---------- the page ---------- */
const lines=s=>String(s||'').split('\n').map(x=>x.trim()).filter(Boolean);
/* nothing was entered anywhere. Without this, an empty report would say that nothing needs a decision */
const bare=d=>!d.bad.length&&!(d.bud||[]).length&&!(d.bank&&d.bank.P)&&!(d.req&&d.req.rows.length)&&!(d.ready||[]).some(r=>r.e)&&!d.tasks.length&&!d.late;
const rest=(n,max,what)=>n>max?`<p class="note">ועוד ${n-max} ${what}, במסך המלא.</p>`:'';
function sheet(d,P,txt,{esc,ils}){
  const show=MosditLicense.show,no=k=>d.bad.includes(k)?'<p class="note">החלק הזה לא נטען, ולכן הוא חסר בדוח.</p>':'',on=k=>!P.hide[k];
  const auto=decisions(d,ils,show).filter(x=>on({orgbudget:'budget',cash:'bank',docs:'ready',expenses:'req'}[x.to]||'')),own=lines(txt.add),room=Math.max(3,MAX.dec-own.length);
  const pill=([t,c])=>`<span class="pill ${c}">${t}</span>`,neg=v=>v<0?' class="n ch"':' class="n"';
  let h=`<header><h2>דוח חודשי: ${esc(d.body.title)}</h2><p>${esc(monthName(d.m))}${P.to.trim()?' · אל: '+esc(P.to):''} · הופק ב-${show(d.today)}</p></header>`;
  h+=`<section><h3>מה דורש החלטה</h3>${own.length||auto.length?`<ul class="mdec">${own.map(t=>`<li>${pill(['להחלטה','st-pending'])} ${esc(t)}</li>`).join('')}${auto.slice(0,room).map(x=>`<li>${pill(x.now?['דחוף','st-blocked']:['לשים לב','st-pending'])} ${esc(x.t)} <a class="noprint" href="#${x.to}">למסך</a></li>`).join('')}</ul>${auto.length>room?`<p class="note">ועוד ${auto.length-room} נושאים, שמפורטים במסכים עצמם.</p>`:''}`:`<p>${bare(d)?'עוד לא הוזנו נתונים שהדוח נבנה מהם. ממלאים תקציב, יתרת בנק או מסמכים במסכים שלהם, והדוח יתמלא לבד.':'לא נמצא דבר שדורש החלטה בנתונים שבמערכת.'}</p>`}</section>`;
  if(on('budget')){const B=d.bud||[],one=B.length===1,R=one?B[0].parts:B,mix=new Set(B.map(b=>yearKey(b.year))).size>1,sum=k=>r2(R.reduce((s,x)=>s+x[k],0));
    h+=`<section><h3>${PARTS.budget}${one?` <small>${esc(B[0].name)}, ${esc(B[0].year)}</small>`:''}</h3>${no('budget')||(R.length?`<div class="scroll"><table><thead><tr><th>${one?'חלק':'מוסד'}</th><th class="n">תקציב</th><th class="n">בוצע</th><th class="n">מתוכנן שעוד לא בוצע</th><th class="n">נשאר</th><th class="n">נוצל או תוכנן</th></tr></thead><tbody>${R.slice().sort((a,b)=>(a.left<0?a.left:0)-(b.left<0?b.left:0)).slice(0,MAX.budget).map(x=>`<tr><td>${esc(x.name)}${one||!mix?'':', '+esc(x.year)}</td><td class="n">${ils(x.budget)}</td><td class="n">${ils(x.actual)}</td><td class="n">${ils(x.budget-x.left-x.actual)}</td><td${neg(x.left)}>${ils(x.left)}</td><td class="n">${percent(x)}</td></tr>`).join('')}</tbody>
      ${mix?'':`<tfoot><tr><td>סה״כ</td><td class="n">${ils(sum('budget'))}</td><td class="n">${ils(sum('actual'))}</td><td class="n">${ils(sum('budget')-sum('left')-sum('actual'))}</td><td class="n">${ils(sum('left'))}</td><td class="n">${percent({budget:sum('budget'),left:sum('left')})}</td></tr></tfoot>`}</table></div>${mix?'<p class="note">אין שורת סיכום, כי התקציבים הם לשנים שונות.</p>':''}${rest(R.length,MAX.budget,one?'חלקים':'מוסדות')}`:'<p class="note">אין תקציב שנתי לשנה הזו. <a class="noprint" href="#orgbudget">למילוי התקציב</a></p>')}</section>`}
  if(on('bank')){const k=d.bank,Q=k&&k.P;
    h+=`<section><h3>${PARTS.bank}${Q?` <small>יתרה נכון ל-${show(Q.date)}</small>`:''}</h3>${no('bank')||(Q?`<div class="scroll"><table aria-label="יתרות בבנקים"><tbody>${k.list.length>1?k.list.slice(0,MAX.bank).map(a=>`<tr><td>${esc(a.name)}</td><td class="n">${a.date?ils(a.bal):'אין יתרה'}</td></tr>`).join(''):''}</tbody><tfoot><tr><td>יתרה בכל החשבונות</td><td${neg(Q.bal)}>${ils(Q.bal)}</td></tr>
      ${k.mv.n?`<tr><td>נכנס ב${esc(monthName(d.m))}</td><td class="n">${ils(k.mv.in)}</td></tr><tr><td>יצא ב${esc(monthName(d.m))}</td><td class="n">${ils(k.mv.out)}</td></tr>`:''}${k.planned?`<tr><td>אומדן יתרה ל-${show(k.end)}</td><td${neg(k.close)}>${ils(k.close)}</td></tr>`:''}</tfoot></table></div>${rest(k.list.length,MAX.bank,'חשבונות')}
      <p class="note">${[k.age>OLD?`היתרה בת ${k.age} ימים.`:'',k.mv.n?(k.mv.part?'דפי הבנק לא מכסים את כל החודש, ולכן הסכומים שנכנסו ויצאו חלקיים.':''):`אין תנועות מ${monthName(d.m)} בדפי הבנק.`,k.mv.n&&k.list.length>1?'העברה בין שני חשבונות של אותו מוסד נספרת גם במה שנכנס וגם במה שיצא, והיתרה נכונה.':'',k.planned&&!k.outs?'לא הוזנה הוצאה צפויה, ולכן האומדן גבוה מדי.':'',k.planned&&k.noSupp?'האומדן לא כולל תשלומים לספקים.':'',Q.none.length?'יש חשבונות בלי יתרה, והם לא נכללו.':'',d.body.names&&k.all?'כל החשבונות, ולא רק של '+d.body.title+'.':''].filter(Boolean).map(esc).join(' ')}</p>`:'<p class="note">אין יתרת בנק. <a class="noprint" href="#cash">להעלאת דף בנק</a></p>')}</section>`}
  if(on('ready')&&d.ready){const O={red:0,yellow:1,none:2,green:3},lv=r=>r.e?r.e.level:'none',R=d.ready.slice().sort((a,b)=>O[lv(a)]-O[lv(b)]);
    h+=`<section><h3>${PARTS.ready}</h3>${R.length?`<div class="scroll"><table><thead><tr><th>מוסד</th><th>מצב</th><th class="n">מוכנות</th><th class="n">פגו</th><th class="n">פגים בחודש הקרוב</th><th class="n">חסרים</th></tr></thead><tbody>${R.slice(0,MAX.ready).map(r=>{const e=r.e,x=e&&e.score!=null;return `<tr><td>${esc(r.name)}</td><td>${pill(LEVEL[lv(r)])}</td><td class="n">${x?e.score+'%':'—'}</td><td class="n">${x?e.expired.length:'—'}</td><td class="n">${x?e.soon.length:'—'}</td><td class="n">${x?e.missing.length+e.unset.length+e.nodate.length:'—'}</td></tr>`}).join('')}</tbody></table></div>${rest(R.length,MAX.ready,'מוסדות')}`:'<p class="note">עוד לא סומנו מסמכים. <a class="noprint" href="#docs">למסך המסמכים</a></p>'}</section>`}
  if(on('req')&&(d.req||d.bad.includes('req'))){const r=d.req,q=f=>{const l=r.rows.filter(f);return [l.length,l.reduce((s,x)=>s+x.amount,0)]};
    h+=`<section><h3>${PARTS.req}</h3>${no('req')||`<div class="scroll"><table><thead><tr><th>מצב</th><th class="n">בקשות</th><th class="n">סכום</th></tr></thead><tbody>${[['מחכות לאישור',x=>x.status==='submitted'],['הוצאות שאושרו ועוד לא שולמו',x=>x.kind==='expense'&&x.status==='approved'],['הוצאות ששולמו ב'+monthName(d.m),x=>x.kind==='expense'&&x.status==='paid'&&x.paid_on.slice(0,7)===d.m]].map(([n,f])=>{const [c,s]=q(f);return `<tr><td>${esc(n)}</td><td class="n">${c}</td><td class="n">${ils(s)}</td></tr>`}).join('')}</tbody></table></div>`}</section>`}
  if(lines(txt.note).length)h+=`<section><h3>הערות</h3>${lines(txt.note).map(x=>`<p>${esc(x)}</p>`).join('')}</section>`;
  return h+`<p class="note">התקציב, היתרה, המוכנות והבקשות הם נכון ליום ההפקה. הדוח מבוסס רק על מה שהוזן במערכת, והאומדן נכון רק כמו ההנחות שלו.</p>`}

/* the same report as rows, for a spreadsheet */
function rows(d,P,txt,{ils}){
  const show=MosditLicense.show,n=v=>Math.round(v*100)/100,out=[['חלק','נושא','פרט','ערך']],on=k=>!P.hide[k];
  lines(txt.add).forEach(t=>out.push(['החלטה',t,'','']));
  decisions(d,ils,show).filter(x=>on({orgbudget:'budget',cash:'bank',docs:'ready',expenses:'req'}[x.to]||'')).forEach(x=>out.push(['החלטה',x.t,x.now?'דחוף':'לשים לב','']));
  if(on('budget'))(d.bud||[]).forEach(b=>b.parts.forEach(p=>[['תקציב',p.budget],['בוצע',p.actual],['מתוכנן שעוד לא בוצע',p.budget-p.left-p.actual],['נשאר',p.left]].forEach(([k,v])=>out.push([PARTS.budget,`${b.name}, ${b.year}: ${p.name}`,k,n(v)]))));
  const k=d.bank;if(on('bank')&&k&&k.P){k.list.forEach(a=>out.push([PARTS.bank,a.name,a.date?'יתרה נכון ל-'+show(a.date):'אין יתרה',a.date?n(a.bal):'']));
    if(k.list.length>1)out.push([PARTS.bank,'יתרה בכל החשבונות','יתרה נכון ל-'+show(k.P.date),n(k.P.bal)]);
    if(k.mv.n)out.push([PARTS.bank,monthName(d.m),'נכנס',n(k.mv.in)],[PARTS.bank,monthName(d.m),'יצא',n(k.mv.out)]);if(k.planned)out.push([PARTS.bank,'אומדן יתרה',show(k.end),n(k.close)])}
  if(on('ready'))(d.ready||[]).forEach(r=>out.push([PARTS.ready,r.name,LEVEL[r.e?r.e.level:'none'][0],r.e&&r.e.score!=null?r.e.score+'%':'']));
  if(on('req')&&d.req)d.req.rows.filter(r=>['submitted','approved'].includes(r.status)||r.status==='paid'&&r.paid_on.slice(0,7)===d.m).forEach(r=>out.push([PARTS.req,r.title,{submitted:'מחכה לאישור',approved:'אושרה',paid:'שולמה'}[r.status],n(r.amount)]));
  lines(txt.note).forEach(t=>out.push(['הערה',t,'','']));return out}

/* ---------- screen ---------- */
async function monthly(m,t,H){
  const {esc,toast,topicHead}=H,L=window.LocalFiles,g=gen,now=MosditLicense.todayIL().slice(0,7);let id=null,data=null;
  mo=mo||shift(now,-1);   // the month that has ended
  m.innerHTML=topicHead(t)+'<div id="mb"><p class="note">טוען…</p></div>';
  try{id=await Backend.uid();if(!D||unsure){const d=L&&L.available()?await L.getNote(id,'monthly'):null;if(g!==gen)return;if(!D||unsure&&d)D=clean(d);unsure=false}else if(L)await L.again(id,'monthly');if(!L||!L.available())id=null}catch(e){if(g!==gen)return;unsure=unsure||!D;D=D||fresh();id=null}
  if(g!==gen||!m.isConnected)return;
  if(id&&!L.later)throw new Error('LocalFiles is of an older release');
  const P=D,box=m.querySelector('#mb'),$=s=>box.querySelector(s),b=body(),key=()=>b.key+':'+mo,txt=()=>P.text[key()]||{};
  const store=()=>{if(id)L.later(id,'monthly',P,()=>D===P,toast)};
  const has={...PARTS};if(!MosditLicense.has('docs'))delete has.ready;if(!MosditRequests.has('expenses'))delete has.req;
  const hasUse=()=>!!window.MosditUse&&MosditApp.canOpen('mitar');   // a page of an older release does not load that file
  const seg=()=>`<div class="seg btabs noprint" role="group" aria-label="חלקי המסך">${VIEWS.filter(([k])=>k!=='use'||hasUse()).map(([k,n])=>`<button type="button" data-mv="${k}" aria-pressed="${k===tab}">${n}</button>`).join('')}</div>`;
  const views=()=>box.querySelectorAll('[data-mv]').forEach(x=>x.onclick=()=>{tab=x.dataset.mv;monthly(m,t,H).then(()=>{const y=m.querySelector(`[data-mv="${tab}"]`);if(y)y.focus()})});
  if(tab==='use'&&!hasUse())tab='report';
  if(tab==='use'){box.innerHTML=seg()+'<div id="mu"></div>';views();return MosditUse.mount($('#mu'),{H,b,mo,monthName,alive:()=>g===gen&&m.isConnected})}
  if(tab==='close'){box.innerHTML=seg()+'<div id="mc"></div>';views();
    return MosditClose.mount($('#mc'),{H,b,mo,month:x=>{mo=x},months:Array.from({length:13},(_,i)=>shift(now,-i)),monthName,P,store,kept:!!id,alive:()=>g===gen&&m.isConnected,gather})}
  box.innerHTML=seg()+`<div class="panel noprint"><div class="fl"><label class="f">חודש<select id="mm">${Array.from({length:13},(_,i)=>shift(now,-i)).map(x=>`<option value="${x}" ${x===mo?'selected':''}>${esc(monthName(x))}</option>`).join('')}</select></label><label class="f">אל<input id="mt" maxlength="80" value="${esc(P.to)}"></label></div>
    <div class="fl sec" role="group" aria-label="מה לכלול בדוח">${Object.entries(has).map(([k,n])=>`<label class="check"><input type="checkbox" data-mp="${k}" ${P.hide[k]?'':'checked'}><span>${n}</span></label>`).join('')}</div>
    <label class="f sec">נושאים נוספים להחלטה, אחד בכל שורה (לא חובה)<textarea id="ma" rows="2" maxlength="600"></textarea></label><label class="f sec">הערות (לא חובה)<textarea id="mn" rows="2" maxlength="600"></textarea></label>
    <p class="note">הדוח על ${esc(b.title)}. אפשר לבחור מוסד או עמותה בראש המסך. ${id?'מה שמקלידים כאן נשמר רק בדפדפן הזה.':L.off()} הדוח לא נשלח לאף אחד: מדפיסים או שומרים, ומעבירים בעצמכם.</p>
    <div class="row"><button class="btn" type="button" id="mpr" disabled>הדפסה או שמירה כ-PDF</button><button class="btn g" type="button" id="mcs" disabled>הורדה לאקסל</button></div></div>
   <article class="panel sec ttprint mrep" id="mr" aria-label="הדוח"><p class="note">טוען…</p></article>`;
  const draw=()=>{if(data)$('#mr').innerHTML=sheet(data,P,txt(),H)};
  const fill=()=>{$('#ma').value=txt().add||'';$('#mn').value=txt().note||''};
  const btns=v=>{$('#mpr').disabled=$('#mcs').disabled=!v};
  const load=async()=>{const want=mo;data=null;btns(false);$('#mr').innerHTML='<p class="note">טוען…</p>';let d;
    try{d=await gather(H,want)}catch(e){if(g===gen&&m.isConnected&&want===mo)$('#mr').innerHTML='<p class="note" role="alert">הדוח לא נטען. נסו לפתוח את המסך שוב.</p>';return}
    if(g!==gen||!m.isConnected||want!==mo)return;data=d;draw();btns(true)};
  const type=(k,v)=>{const o={...txt(),[k]:v};if(o.add||o.note)P.text[key()]=o;else delete P.text[key()];store();draw()};
  $('#mm').onchange=e=>{mo=e.target.value;fill();load()};
  $('#mt').oninput=e=>{P.to=e.target.value;store();draw()};
  $('#ma').oninput=e=>type('add',e.target.value);$('#mn').oninput=e=>type('note',e.target.value);
  box.querySelectorAll('[data-mp]').forEach(c=>c.onchange=()=>{if(c.checked)delete P.hide[c.dataset.mp];else P.hide[c.dataset.mp]=1;store();draw()});
  $('#mpr').onclick=()=>MosditExport.print('דוח חודשי לבעלות',1);
  $('#mcs').onclick=()=>MosditExport.file({what:'דוח חודשי לבעלות',name:`דוח-חודשי-${mo}.xlsx`,table:rows(data,P,txt(),H)});
  views();fill();load()}
window.MosditMonthly={clean,body,near:NEAR,reset(){gen++;D=null;mo='';tab='report'},openAt(k){tab=k},gather,decisions,budgets,share,percent};
window.MosditCalcs=window.MosditCalcs||{};window.MosditCalcs.monthly=monthly;
})();
