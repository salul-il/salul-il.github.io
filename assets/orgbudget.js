/* orgbudget.js: a yearly budget for an institution split into parts, and a budget for each activity item by item.
   This screen keeps it in this browser only (LocalFiles note 'orgbudget'), and sends nothing to the server. The same board
   shows the budgets that an institution shares on the server (org-vault.js). */
(function(){
"use strict";
const PARTS=['אחזקה','פעילות חברתית','כיבוד','שונות'],CATS=['מחנה חורף','מחנה קיץ','מסיבה','כנס פתיחת שנה','אחר'],ITEMS=['אולם','מרצה','הגברה','כיבוד','פרסים','ניקיון'],
  ITEMS_OF={'כנס פתיחת שנה':['אולם','מרצה','כיבוד','הגברה','הסעות']};   // the items that open a new activity, and of a kind that has its own
const BUY=['rent','price','keep','life']; // b.buy: [{name: the item, and these as typed}]
let D=null,unsure=false,cur='';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const val=(o,k)=>Math.max(0,parseFloat(MosditExport.typed(o[k]))||0);
const sum=(l,k)=>l.reduce((s,x)=>s+val(x,k),0);
/* ---------- salaries from the payroll software's cost report (M-168) ---------- */
/* b.pay: [{part, from, to (yyyy-mm), cost, gross, n: how many people}]. Totals only: no names, and no line of one person */
const payOf=(b,part)=>(b.pay||[]).filter(x=>x.part===part);
const overlap=(a,b)=>a.from<=b.to&&b.from<=a.to;
const mon=x=>x.slice(5)+'/'+x.slice(0,4),period=x=>x.from===x.to?mon(x.from):mon(x.from)+' עד '+mon(x.to);
/* the months of the budget's year: a school year, or a calendar year. null when the year is typed in another way */
const yearRange=b=>{const y=yearNum(b.year),c=/^\s*(20\d\d)\s*$/.exec(b.year);return y?[`${y-1}-09`,`${y}-08`]:c?[c[1]+'-01',c[1]+'-12']:null};
/* totals of the rows that were chosen out of a report that MosditAuditCheck.costReport read */
function payTotals(rep,by,val){const L=rep.rows.filter(x=>!by||String(x[by]||'')===val),r2=v=>Math.round(v*100)/100;
  return {cost:r2(L.reduce((s,x)=>s+(x.c||0),0)),gross:r2(L.reduce((s,x)=>s+(x.g||0),0)),n:new Set(L.map(x=>x.no||x.id||x.name)).size}}
/* a period that was already taken in for the same part is replaced, so that loading a report again does not count twice */
function addPay(b,p){b.pay=(b.pay||[]).filter(x=>!(x.part===p.part&&overlap(x,p))).concat(p).sort((x,y)=>x.from<y.from?-1:x.from>y.from?1:0)}
/* what an item cost: its actual cost, also when it is 0, with the paid expenses that were put in it (budgetpaid.js), and until there is one, its plan */
const Paid=()=>window.MosditBudgetPaid,typed=v=>String(v??'').trim()!=='',actual=(b,i)=>val(i,'actual')+Paid().ofItem(b,i),done=(b,i)=>typed(i.actual)||Paid().has(b,i),spent=(b,i)=>done(b,i)?actual(b,i):val(i,'plan');
/* each part: its budget, planned and actual cost of the activities and salaries charged to it, and what is left.
   An item without an actual cost yet counts by its plan. */
function summary(b){const used=p=>b.acts.filter(a=>a.part===p).flatMap(a=>a.items);
  const parts=b.parts.map(p=>{const it=used(p.name),budget=val(p,'amount'),pay=payOf(b,p.name).reduce((s,x)=>s+x.cost,0)+Paid().loose(b,p.name),exp=pay+it.reduce((s,i)=>s+spent(b,i),0);return {name:p.name,budget,plan:sum(it,'plan'),actual:pay+it.reduce((s,i)=>s+actual(b,i),0),left:budget-exp}});
  /* the sums are rounded to agorot, so that a budget spent to its last agora has 0 left, and not a hair above or below it */
  const r2=v=>Math.round(v*100)/100+0;parts.forEach(p=>['plan','actual','left'].forEach(k=>{p[k]=r2(p[k])}));
  const split=r2(sum(b.parts,'amount')),frame=val(b,'frame');return {parts,frame,split,free:r2(frame-split),left:r2(parts.reduce((s,p)=>s+p.left,0))}}
/* cost of each item in the same kind of activity, by year. One year, however its marks are typed, is one column */
function compare(all,name,cat){const bs=all.filter(b=>b.name===name&&!b.draft).sort((a,b)=>(yearNum(a.year)||+a.year||0)-(yearNum(b.year)||+b.year||0)||(a.year<b.year?-1:1)),items={},years={};
  bs.forEach(b=>{years[bare(b.year)]=years[bare(b.year)]||b.year});
  bs.forEach(b=>b.acts.filter(a=>a.cat===cat).forEach(a=>a.items.forEach(i=>{if(!i.name.trim()||!done(b,i)&&!val(i,'plan'))return;const y=years[bare(b.year)];const r=items[i.name.trim()]=items[i.name.trim()]||{};r[y]=(r[y]||0)+spent(b,i)})));
  return {years:Object.values(years),items}}

/* ---------- all the institutions in one table (M-071) ---------- */
/* the budgets of one year, the one that was passed the most first. part: only this part of every budget.
   What was spent and what is only planned add up with what is left to the budget */
function overview(all,year,part=''){return all.filter(b=>!b.draft&&bare(b.year)===bare(year)).map(b=>{const s=summary(b),r2=v=>Math.round(v*100)/100+0,P=s.parts.filter(p=>!part||key(p.name)===key(part)),n=k=>r2(P.reduce((t,p)=>t+p[k],0)),budget=n('budget'),actual=n('actual'),left=n('left');
  return {id:b.id,name:b.name,budget,actual,plan:r2(budget-left-actual),left,over:!part&&s.frame>0?Math.max(0,-s.free):0}}).sort((a,b)=>Math.min(a.left,0)-Math.min(b.left,0)||(a.name<b.name?-1:1))}
/* the split of another budget: [{name, amount}]. ratio: the same shares of this budget's frame, in whole shekels. When the
   other budget is split to its last shekel so is this one, and the rounding goes to the largest part. null: no frame yet */
function splitFrom(src,b,ratio){const L=src.parts.filter(p=>val(p,'amount')).map(p=>({name:p.name,amount:val(p,'amount')}));if(!ratio)return L;
  const frame=val(b,'frame'),was=val(src,'frame'),split=Math.round(sum(src.parts,'amount')*100)/100;if(!frame||!L.length)return null;
  const k=frame/Math.max(was,split),out=L.map(p=>({name:p.name,amount:Math.round(p.amount*k)}));
  if(split>=was){const top=out.reduce((m,p)=>p.amount>m.amount?p:m);top.amount=Math.round((top.amount+frame-out.reduce((n,p)=>n+p.amount,0))*100)/100}
  return out}
/* ---------- renting or buying an item (M-072) ---------- */
/* what the item costs in this budget, in all the activities together */
const yearly=(b,name)=>Math.round(b.acts.flatMap(a=>a.items).filter(i=>key(i.name)===key(name)).reduce((n,i)=>n+spent(b,i),0)*100)/100;
/* rent: a year of renting. price: buying once. keep: a year of keeping the bought item. life: how many years it lasts, 0 when not known.
   Only what was typed: no price rise and no interest. {year: the first year in which buying cost no more than renting, 0 for never,
   net: what is saved over its life, rows: [year, rent so far, purchase so far]}. null: something is missing */
function payback({rent,price,keep=0,life=0}){const c=v=>Math.round(v*100),R=c(rent),P=c(price),K=c(keep);if(!(R>0&&P>0))return null;
  const save=R-K,first=save>0?Math.ceil(P/save):0,year=first&&(!life||first<=life)?first:0,n=Math.min(10,Math.max(year,life||0,3));
  return {first,year,save:save/100,net:life?(save*life-P)/100:null,rows:Array.from({length:n},(_,i)=>[i+1,R*(i+1)/100,(P+K*(i+1))/100])}}

/* ---------- from a file (intake.js). Nothing is changed here: the rows are sorted into what is new, known and different ---------- */
const key=v=>MosditIntake.norm(v),cash=v=>{const a=MosditIntake.agorot(v);return a==null?'':Number.isNaN(a)||a<0?null:String(a/100)},blank=v=>String(v??'').trim()==='';
const MAIN='פעילות חברתית'; // the part that the form offers first
function readParts(b,rows){const R={add:[],same:0,diff:[],bad:[]},seen=new Set(),by=MosditIntake.index(b.parts,p=>key(p.name));
  rows.filter(r=>!MosditIntake.total(r.name)&&!MosditIntake.example(r.name)).forEach(r=>{const name=String(r.name||'').slice(0,60),amount=cash(r.amount),k=key(name),old=(by.get(k)||[])[0];
    const why=!name?'חסר שם הסעיף':amount===null?'סכום לא תקין':seen.has(k)?'מופיע פעמיים בקובץ':'';if(why)return R.bad.push({who:name,why});seen.add(k);
    const x={o:{name:old?old.name:name,amount},show:[name,amount===''?'':+amount]};
    if(!old)R.add.push({...x,why:'סעיף חדש'});else if(amount===''||!blank(old.amount)&&val(old,'amount')===+amount)R.same++;else if(blank(old.amount))R.add.push(x);else R.diff.push({...x,why:`יחליף את הרשום: ${val(old,'amount')} ₪`})});return R}
function putParts(b,list){list.forEach(x=>{const p=b.parts.find(p=>p.name===x.name);if(p)p.amount=x.amount;else b.parts.push({name:x.name,amount:x.amount})})}
/* one row for each item of an activity. The same activity, item and supplier is the same row */
function readItems(b,rows){const R={add:[],same:0,diff:[],bad:[]},seen=new Set(),news={},one=(m,k)=>(m.get(k)||[])[0],acts=MosditIntake.index(b.acts,a=>key(a.name)),parts=MosditIntake.index(b.parts,p=>key(p.name)),inside=new Map(b.acts.map(a=>[a,MosditIntake.index(a.items,i=>key(i.name))])),def=(b.parts.find(p=>p.name===MAIN)||b.parts[0]||{name:MAIN}).name;
  rows.filter(r=>!MosditIntake.total(r.act)&&!MosditIntake.example(r.act)&&!MosditIntake.total(r.name)).forEach(r=>{const act=String(r.act||'').slice(0,100),name=String(r.name||'').slice(0,100),supplier=String(r.supplier||'').slice(0,100),plan=cash(r.plan),actual=cash(r.actual),k=[act,name,supplier].map(key).join('|');
    const why=!act?'חסר שם הפעילות':!name?'חסר שם הפריט':plan===null||actual===null?'סכום לא תקין':seen.has(k)?'מופיע פעמיים בקובץ':'';if(why)return R.bad.push({who:[act,name].filter(Boolean).join(', '),why});seen.add(k);
    const a=one(acts,key(act)),first=news[key(act)],typed=String(r.part||'').slice(0,60),known=one(parts,key(typed));
    const part=a?a.part:first?first.part:known?known.name:typed||def,cat=a?a.cat:first?first.cat:CATS.find(c=>key(c)===key(r.cat))||CATS.find(c=>c!=='אחר'&&key(act).startsWith(key(c)))||'אחר';
    if(!a&&!first)news[key(act)]={part,cat};
    const o={act:a?a.name:act,part,cat,name,supplier,plan,actual},x={o,show:[o.act,part,name,supplier,plan===''?'':+plan,actual===''?'':+actual]},it=a&&(inside.get(a).get(key(name))||[]).find(i=>(key(i.supplier)===key(supplier)||!supplier||blank(i.supplier)&&blank(i.plan)&&blank(i.actual)));
    if(!it)return R.add.push({...x,why:[a||first?'':'פעילות חדשה',typed&&!known&&!a&&!first?'סעיף חדש בתקציב':'',typed&&a&&key(a.part)!==key(typed)?`הפעילות נשארת על חשבון ${a.part}`:''].filter(Boolean).join(', ')});
    const other=k=>o[k]!==''&&(blank(it[k])||val(it,k)!==+o[k]),D=['plan','actual'].filter(other);if(!D.length&&(!supplier||key(it.supplier)===key(supplier)))return R.same++;
    o.name=it.name;o.at=it.supplier;const over=D.filter(k=>!blank(it[k]));
    if(over.length)R.diff.push({...x,why:'יחליף את הרשום: '+over.map(k=>`${k==='plan'?'מתוכנן':'בפועל'} ${val(it,k)} ₪`).join(', ')});else R.add.push({...x,why:'השלמה של פריט קיים'})});return R}
function putItems(b,list){const acts=new Map([...b.acts].reverse().map(a=>[key(a.name),a])),inside=new Map(b.acts.map(a=>[a,MosditIntake.index(a.items,i=>i.name)]));
  list.forEach(o=>{let a=acts.get(key(o.act));if(!b.parts.some(p=>p.name===o.part))b.parts.push({name:o.part,amount:''});
  if(!a)b.acts.push(a={id:uid(),cat:o.cat,name:o.act,part:o.part,items:[]}),acts.set(key(o.act),a),inside.set(a,new Map());
  const it=o.at!==undefined&&(inside.get(a).get(o.name)||[]).find(i=>i.supplier===o.at);if(!it)return a.items.push({name:o.name,supplier:o.supplier,plan:o.plan,actual:o.actual});
  if(o.supplier)it.supplier=o.supplier;if(o.plan!=='')it.plan=o.plan;if(o.actual!=='')it.actual=o.actual})}

let gen=0;
/* ---------- a new school year (newyear.js) ---------- */
/* The year is typed freely. Returns the ending year of a Hebrew school year, however its marks are typed, or 0 (for example 2026, a tax year) */
const bare=s=>String(s||'').replace(/["'׳״„”“’‘`\s]/g,'');
const yearNum=s=>+(Object.entries(MosditCohort.HEB).find(([,h])=>bare(h)===bare(s))||[0])[0];
const isClosed=b=>!!b.lock&&MosditLicense.todayIL()>=b.lock;
function yearOf(all,y){const now=all.filter(b=>yearNum(b.year)===y),can=all.filter(b=>yearNum(b.year)===y-1&&!b.draft&&!now.some(x=>x.name===b.name));
  return {can,drafts:now.filter(b=>b.draft),on:now.filter(b=>!b.draft),names:[...new Set(now.concat(can).map(b=>b.name))]}}
/* a draft for every budget of the previous year that has none: the same parts, activities and planned amounts, nothing spent yet */
function nextYear(all,y){yearOf(all,y).can.forEach(b=>all.push({id:uid(),name:b.name,year:MosditCohort.HEB[y],draft:true,frame:b.frame,parts:b.parts.map(p=>({name:p.name,amount:p.amount})),
  acts:b.acts.map(a=>({id:uid(),cat:a.cat,name:a.name,part:a.part,items:a.items.map(i=>({name:i.name,supplier:i.supplier,plan:i.plan,actual:''}))}))}))}
function activate(all,y,day){yearOf(all,y).drafts.forEach(d=>{delete d.draft;all.filter(b=>b.name===d.name&&yearNum(b.year)===y-1).forEach(b=>{b.lock=day})})}
function dropDraft(all,y){for(let i=all.length-1;i>=0;i--)if(all[i].draft&&yearNum(all[i].year)===y)all.splice(i,1)}
/* what is kept in this browser. Signed out while reading: it is dropped, and the caller gets an error */
/* what is kept in the browser, or came from a backup file, is input like any other: a payroll line of another shape is left out */
const isMon=v=>/^20\d\d-(0[1-9]|1[0-2])$/.test(v),clean=d=>{const L=Array.isArray(d)?d:[];for(const b of L)if(b&&b.pay!==undefined)b.pay=(Array.isArray(b.pay)?b.pay:[]).filter(x=>x&&typeof x.part==='string'&&isMon(x.from)&&isMon(x.to)&&x.from<=x.to&&Number.isInteger(x.n)&&Number.isFinite(x.cost)&&Number.isFinite(x.gross));
  for(const b of L)if(b&&b.buy!==undefined)b.buy=(Array.isArray(b.buy)?b.buy:[]).filter(x=>x&&typeof x.name==='string').map(x=>Object.fromEntries(['name',...BUY].map(k=>[k,typeof x[k]==='string'?x[k]:''])));return L};
const read=async id=>{const L=window.LocalFiles;if(!D||unsure){const g=gen,d=L&&L.available()?await L.getNote(id,'orgbudget'):null;if(g!==gen)throw new Error('signed out');if(!D||unsure&&d)D=clean(d);unsure=false}else if(L)await L.again(id,'orgbudget');return D};
const save=async id=>{if(unsure)throw new Error('not read');if(D)await LocalFiles.setNote(id,'orgbudget',D)};

async function orgbudget(m,t,H){
  const {toast,topicHead}=H,L=window.LocalFiles;let id=null;
  m.innerHTML=topicHead(t)+'<div id="ob"><p class="note">טוען…</p></div>';
  const box=m.querySelector('#ob');
  const g=gen; // signed out meanwhile: what was read is dropped
  try{id=await Backend.uid();if(g!==gen)return;await read(id);if(!L||!L.available())id=null}catch(e){if(g!==gen)return;unsure=unsure||!D;D=D||[];id=null}
  if(!m.isConnected)return;
  if(id&&!L.later)throw new Error('LocalFiles is of an older release');
  const data=D,store=()=>{if(id)L.later(id,'orgbudget',data,()=>D===data,toast)};
  board(box,data,{store,live:()=>g===gen&&D===data,note:id?'נשמר רק בדפדפן הזה במכשיר הזה, ולא נשלח לשרת.':L.off()},H)}

/* data: the budgets, changed in place. store(b): b was changed. remove(b): instead of store when a budget is deleted.
   live(): data was not replaced while something was read. name: the only institution there is. write false: to read only */
function board(box,data,{store,note,name:only='',write=true,remove=store,live=()=>box.isConnected},H){
  const {esc,ils,toast}=H;
  /* the body and year chosen in the top bar */
  const wn=only||MosditScope.instName(),wy=MosditScope.schoolYear(),wt=MosditScope.taxYear(),yn=wy?MosditCohort.HEB[wy]:wt?String(wt):'';
  const want=(wn||yn)&&data.filter(b=>(!wn||b.name===wn)&&(!yn||bare(b.year)===bare(yn))).pop();if(want)cur=want.id;
  const B=()=>data.find(b=>b.id===cur),act=k=>B().acts.find(a=>a.id===k);
  const cell=(path,v,label,n)=>`<input ${path.startsWith('parts')?'style="width:6em"':''} data-o="${path}" value="${esc(v??'')}" aria-label="${esc(label)}" ${n?'inputmode="decimal" dir="ltr"':'maxlength="100"'} ${path.endsWith('supplier')?'list="osup"':''}>`;
  let refresh=()=>{},item='',other='',ratio=false,part='',undo=null;const loose=new Map(); // loose: rent or buy that is not saved, in a closed year, or by who may only look
  function draw(){const b=B()||data.find(x=>!x.draft&&bare(x.year)===bare(MosditCohort.HEB[MosditCohort.schoolYear(new Date())]))||data[0];cur=b?b.id:'';const names=window.MosditPayments?MosditPayments.names():[];
    box.innerHTML=`<form class="panel" id="on" novalidate><div class="fl">${data.length?`<label class="f">תקציב<select id="oc">${data.map(x=>`<option value="${esc(x.id)}" ${x.id===cur?'selected':''}>${esc(x.name)} · ${esc(x.year)}${x.draft?' · טיוטה':''}</option>`).join('')}</select></label>${write?'</div><details><summary>תקציב חדש</summary><div class="fl">':''}`:''}${!write?(data.length?'':'<p>עוד אין כאן תקציבים.</p>'):`${only?'':`<label class="f">מוסד<input id="oi" maxlength="100" list="oil" autocomplete="off" value="${esc(wn)}"></label>`}<label class="f">שנה<input id="oy" maxlength="20" placeholder="תשפ״ז" value="${esc(yn)}"></label><button class="btn" type="submit" style="align-self:end">תקציב חדש</button>`}</div>${data.length&&write?'</details>':''}<p class="note">${write?note:''}</p></form>
     ${only?'':`<datalist id="oil">${MosditScope.names().map(n=>`<option value="${esc(n)}">`).join('')}</datalist>`}<datalist id="osup">${names.map(n=>`<option value="${esc(n)}">`).join('')}</datalist>`+(b?`
     ${b.draft?'<p class="sec"><span class="pill st-pending">טיוטה</span> הסכומים המתוכננים הועתקו מהשנה הקודמת. <a href="#new-year">הפעלה או מחיקה של הטיוטה</a></p>':!write?'':isClosed(b)?'<p class="sec">השנה הזו נסגרה לעריכה. <button class="link" type="button" id="obo">פתיחה לעריכה</button></p>':''}
     <div class="sec panel" id="oall" hidden></div>
     <div class="calc sec"><div class="panel"><h2>חלוקת התקציב השנתי</h2><label class="f">מסגרת שנתית (₪)${cell('frame',b.frame,'מסגרת שנתית',1)}</label>
      <div class="scroll sec"><table class="rt"><thead><tr><th>חלק</th><th>תקציב</th><th class="n">מתוכנן</th><th class="n">בפועל</th><th class="n">נשאר</th></tr></thead><tbody>${b.parts.map((p,i)=>`<tr><td>${esc(p.name)}</td><td>${cell('parts.'+i+'.amount',p.amount,'תקציב '+p.name,1)}</td><td class="n" data-p="${i}.plan"></td><td class="n" data-p="${i}.actual"></td><td class="n" data-p="${i}.left"></td></tr>`).join('')}</tbody></table></div>
      <div class="row"><input id="opn" maxlength="60" aria-label="שם חלק נוסף" placeholder="חלק נוסף" style="width:12em"><button class="btn g" type="button" id="opa">הוספת חלק</button></div></div>
      <div class="res"><div class="lab">נשאר מהתקציב שחולק</div><div class="big" id="ol"></div><dl id="od"></dl><div class="note">הוצאה שעוד לא נרשמה לה עלות בפועל נספרת לפי התכנון.</div></div></div>
     ${isClosed(b)||!write?'':'<div class="sec panel" id="opin"></div><div class="sec panel" id="ocp" hidden></div>'}
     <div class="sec"><h2>פעילויות</h2><form class="panel" id="oa" novalidate><div class="fl"><label class="f">סוג<select id="oat">${CATS.map(c=>`<option>${c}</option>`).join('')}</select></label><label class="f">שם הפעילות<input id="oan" maxlength="100"></label><label class="f">על חשבון<select id="oap">${b.parts.map(p=>`<option ${p.name==='פעילות חברתית'?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label><button class="btn" type="submit" style="align-self:end">פעילות חדשה</button></div></form>
      ${b.acts.map((a,i)=>`<div class="panel sec"><h2>${esc(a.name)} <small class="note">${esc(a.cat)}, על חשבון ${esc(a.part)}</small></h2><div class="scroll"><table><thead><tr><th>פריט</th><th>ספק</th><th>מתוכנן</th><th>בפועל</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${a.items.map((x,j)=>{const q=`acts.${i}.items.${j}.`;return `<tr><td>${cell(q+'name',x.name,'פריט')}</td><td>${cell(q+'supplier',x.supplier,'ספק')}</td><td>${cell(q+'plan',x.plan,'מתוכנן '+x.name,1)}</td><td>${cell(q+'actual',x.actual,'בפועל '+x.name,1)}<small data-ip="${i}.${j}"></small></td><td><button class="x" type="button" data-ix="${i}.${j}" data-ask="${esc(x.name||'הפריט')}" aria-label="מחיקת ${esc(x.name)}, ${esc(a.name)}">×</button></td></tr>`}).join('')}</tbody><tfoot><tr><td colspan="2">סה״כ</td><td class="n" data-a="${i}.plan"></td><td class="n" data-a="${i}.actual"></td><td></td></tr></tfoot></table></div><div class="row"><button class="btn g" type="button" data-ia="${esc(a.id)}">הוספת פריט</button><button class="btn g" type="button" data-ad="${esc(a.id)}" data-ask="${esc(a.name)}">מחיקת הפעילות</button></div></div>`).join('')||'<div class="empty sec">עוד אין פעילויות.</div>'}</div>
     <div class="sec panel" id="opd" hidden></div>
     <div class="sec panel"><h2>שכר</h2><p>מעלים את דוח עלות השכר מתוכנת השכר (אקסל או CSV), והעלות נכנסת לתקציב כהוצאה בפועל. הקובץ נקרא בדפדפן בלבד, ונשמרים רק הסכומים הכוללים, בלי שמות.</p>
      ${(b.pay||[]).length?`<div class="scroll"><table class="rt"><thead><tr><th>תקופה</th><th>על חשבון</th><th class="n">עובדים</th><th class="n">ברוטו</th><th class="n">עלות למעסיק</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${b.pay.map((x,i)=>`<tr><td>${period(x)}</td><td>${esc(x.part)}</td><td class="n">${x.n}</td><td class="n">${ils(x.gross)}</td><td class="n">${ils(x.cost)}</td><td><button class="x" type="button" data-px="${i}" data-ask="השכר של ${period(x)}" aria-label="מחיקת השכר של ${period(x)}">×</button></td></tr>`).join('')}</tbody><tfoot><tr><td colspan="4">סה״כ</td><td class="n">${ils(b.pay.reduce((s,x)=>s+x.cost,0))}</td><td></td></tr></tfoot></table></div>`:''}
      <label class="f sec">דוח עלות שכר<input type="file" id="oq" accept=".xlsx,.xls,.csv"></label><div id="oqr" class="sec" role="status"></div></div>
     ${isClosed(b)||!write?'':'<div class="sec panel" id="oain"></div>'}
     <div class="sec panel"><h2>השוואה בין שנים</h2><label class="f">סוג פעילות<select id="ox">${CATS.map(c=>`<option>${c}</option>`).join('')}</select></label><div id="oxr" class="sec"></div></div>
     <div class="sec panel" id="oby"></div>
     <div class="row"><button class="btn g" type="button" id="obd" data-ask="התקציב של ${esc(b.name)}, ${esc(b.year)}">מחיקת התקציב הזה</button></div>`:'<div class="empty sec">עוד אין תקציב. כותבים למעלה את שם המוסד ואת השנה, ולוחצים „תקציב חדש”. אחר כך מחלקים את הסכום לחלקים ומוסיפים פעילויות.</div>');
    const $=s=>box.querySelector(s);
    $('#on').onsubmit=e=>{e.preventDefault();if(!write)return;const name=only||$('#oi').value.trim(),year=$('#oy').value.trim();if(!name||!year){toast('צריך שם מוסד ושנה');return $(name?'#oy':'#oi').focus()}if(data.some(x=>x.name===name&&bare(x.year)===bare(year)))return toast('כבר יש תקציב למוסד ולשנה האלה');
      const old=data.filter(x=>x.name===name).pop();cur=uid();data.push({id:cur,name,year,frame:'',parts:(old?old.parts.map(p=>p.name):PARTS).map(n=>({name:n,amount:''})),acts:[]});store(B());draw()};
    if($('#oc'))$('#oc').onchange=e=>{cur=e.target.value;draw()};
    if(!b)return;
    /* cancelling a file puts this budget back as it was */
    const from=x=>({...x,into:{name:`התקציב של ${b.name} · ${b.year}`},take:L=>{const was=JSON.stringify(b);x.put(L);store(b);draw();return()=>{const i=data.indexOf(b);if(i<0||!live())return;data[i]=JSON.parse(was);store(data[i]);draw()}}}),NIS='( \\(?₪\\)?)?$',money=x=>new RegExp('^('+x+')'+NIS);
    if($('#opin'))MosditIntake.box($('#opin'),from({id:'op',title:'חלוקת התקציב מאקסל',note:'שורה לכל סעיף, עם הסכום השנתי שלו. סעיף שעוד לא קיים ייווסף.',what:'חלוקת תקציב שנתי',file:'חלוקת תקציב לדוגמה',unit:'סעיפים',head:['סעיף','תקציב (₪)'],
      cols:[{k:'name',name:'סעיף',re:/^(שם )?ה?(סעיף|חלק|קטגוריה|נושא)$/},{k:'amount',name:'תקציב שנתי',re:money('ה?תקציב( ה?שנתי)?|סכום( ה?שנתי)?|סה"?כ( תקציב)?')}],need:[['name'],['amount']],sample:[['דוגמה: אחזקה',20000]],read:r=>readParts(b,r),put:L=>putParts(b,L)}),H);
    if($('#oain'))MosditIntake.box($('#oain'),from({id:'oa0',title:'פעילויות ופריטים מאקסל',note:'שורה לכל פריט, למשל אולם או הסעה, עם שם הפעילות שהוא שייך אליה. פעילות שעוד לא קיימת נפתחת לבד.',what:'פעילויות ופריטים בתקציב',file:'פעילויות לדוגמה',unit:'פריטים',head:['פעילות','על חשבון','פריט','ספק','מתוכנן (₪)','בפועל (₪)'],
      cols:[{k:'act',name:'פעילות',re:/^(שם )?ה?(פעילות|אירוע|פרויקט)$/},{k:'cat',name:'סוג הפעילות',re:/^סוג( ה?(פעילות|אירוע))?$/},{k:'part',name:'על חשבון',re:/^(על חשבון|ה?סעיף|סעיף תקציבי|ה?חלק)$/},{k:'name',name:'פריט',re:/^(שם )?ה?(פריט|תיאור|פירוט|הוצאה)$/},{k:'supplier',name:'ספק',re:/^(שם )?ה?ספק$/},{k:'plan',name:'מתוכנן',re:money('(סכום )?מתוכנן|תכנון|ה?תקציב|אומדן|סכום')},{k:'actual',name:'בפועל',re:money('(סכום )?בפועל|ביצוע|עלות( בפועל)?|שולם')}],need:[['act'],['name'],['plan','actual']],
      sample:[['דוגמה: מסיבת חנוכה','מסיבה',MAIN,'אולם','אולמי הדוגמה',3000,'']],read:r=>readItems(b,r),put:L=>putItems(b,L)}),H);
    const totals=()=>{const s=summary(b);board0();$('#ol').textContent=ils(s.left);$('#od').innerHTML=`<dt>מסגרת שנתית</dt><dd>${ils(s.frame)}</dd><dt>חולק</dt><dd>${ils(s.split)}</dd><dt>${s.free<0?'חולק מעל המסגרת':'עוד לא חולק'}</dt><dd>${ils(Math.abs(s.free))}</dd>`;
      box.querySelectorAll('[data-p]').forEach(td=>{const [i,k]=td.dataset.p.split('.');td.textContent=ils(s.parts[i][k]);if(k==='left')td.closest('tr').classList.toggle('ch',s.parts[i].left<0)});
      box.querySelectorAll('[data-a]').forEach(td=>{const [i,k]=td.dataset.a.split('.');td.textContent=ils(k==='actual'?b.acts[i].items.reduce((s,x)=>s+actual(b,x),0):sum(b.acts[i].items,k))});
      box.querySelectorAll('[data-ip]').forEach(x=>{const [i,j]=x.dataset.ip.split('.'),it=b.acts[i].items[j],v=Paid().ofItem(b,it);x.textContent=v?(typed(it.actual)?'ועוד ':'')+ils(v)+' ששולמו':''});
      const c=compare(data,b.name,$('#ox').value),n=Object.keys(c.items);
      $('#oxr').innerHTML=n.length?`<div class="scroll"><table><thead><tr><th>פריט</th>${c.years.map(y=>`<th class="n">${esc(y)}</th>`).join('')}</tr></thead><tbody>${n.map(k=>`<tr><td>${esc(k)}</td>${c.years.map(y=>`<td class="n">${c.items[k][y]!=null?ils(c.items[k][y]):'—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'<p class="note">אין עדיין עלויות לסוג הזה.</p>'};
    /* every institution of the year, and a click opens its budget */
    const board0=()=>{const el=$('#oall'),all=b.draft?[]:data.filter(x=>!x.draft&&bare(x.year)===bare(b.year)),names=[...new Map(all.flatMap(x=>x.parts).map(p=>[key(p.name),p.name])).values()];if(!names.includes(part))part='';const L=overview(all,b.year,part);el.hidden=only||new Set(data.map(x=>x.name)).size<2||!L.length;if(el.hidden)return;
      const t=k=>ils(Math.round(L.reduce((n,x)=>n+x[k],0)*100)/100),miss=MosditScope.names().filter(n=>!L.some(x=>x.name.trim()===n.trim())),over=L.filter(x=>x.over);
      el.innerHTML=`<h2>כל המוסדות, ${esc(b.year)}</h2><label class="f">חלק בתקציב<select id="oap0"><option value="">כל החלקים</option>${names.map(n=>`<option ${n===part?'selected':''}>${esc(n)}</option>`).join('')}</select></label><div class="scroll sec"><table class="rt"><thead><tr><th>מוסד</th><th class="n">תקציב</th><th class="n">בפועל</th><th class="n">מתוכנן שעוד לא בוצע</th><th class="n">נשאר</th></tr></thead><tbody>${L.map(x=>`<tr class="${x.left<0?'ch':''}"><td>${x.id===b.id?`<b aria-current="true">${esc(x.name)}</b>`:`<button class="link" type="button" data-og="${esc(x.id)}">${esc(x.name)}</button>`}</td><td class="n">${ils(x.budget)}</td><td class="n">${ils(x.actual)}</td><td class="n">${ils(x.plan)}</td><td class="n">${ils(x.left)}</td></tr>`).join('')}</tbody><tfoot><tr><td>סה״כ</td><td class="n">${t('budget')}</td><td class="n">${t('actual')}</td><td class="n">${t('plan')}</td><td class="n">${t('left')}</td></tr></tfoot></table></div>
       ${over.length?`<p class="warnline">חולק מעל המסגרת השנתית: ${over.map(x=>`${esc(x.name)} (${ils(x.over)})`).join(', ')}.</p>`:''}${miss.length?`<p class="note">עוד אין תקציב לשנה הזו: ${miss.map(esc).join(', ')}.</p>`:''}<div class="row"><button class="btn g" type="button" id="oax">הורדה לאקסל</button></div>`;
      $('#oap0').onchange=e=>{part=e.target.selectedIndex?names[e.target.selectedIndex-1]:'';board0();$('#oap0').focus()};
      $('#oax').onclick=()=>MosditExport.file({what:'תקציב כל המוסדות',name:'תקציב כל המוסדות '+b.year,table:[['מוסד','שנה','חלק','תקציב','בפועל','מתוכנן שעוד לא בוצע','נשאר'],...L.map(x=>[x.name,b.year,part||'כל החלקים',x.budget,x.actual,x.plan,x.left])]});
      el.querySelectorAll('[data-og]').forEach(x=>x.onclick=()=>{cur=x.dataset.og;draw();const c=box.querySelector('#oc');if(c)c.focus()})};
    /* the split of another budget: shown first, and copied only by the button */
    const copyBox=()=>{const el=$('#ocp'),L=el?data.filter(x=>x!==b&&!x.draft&&sum(x.parts,'amount')>0):[];if(!el)return;el.hidden=!L.length;if(!L.length)return;const src=L.find(x=>x.id===other)||L.find(x=>bare(x.year)===bare(b.year))||L[0];other=src.id;
      el.innerHTML=`<h2>העתקת חלוקה מתקציב אחר</h2><div class="fl"><label class="f">מאיזה תקציב<select id="ocf">${L.map(x=>`<option value="${esc(x.id)}" ${x===src?'selected':''}>${esc(x.name)} · ${esc(x.year)}</option>`).join('')}</select></label><label class="f">איך<select id="ocr"><option value="">אותם סכומים</option><option value="1" ${ratio?'selected':''}>אותו יחס, לפי המסגרת כאן</option></select></label></div><div id="oct" class="sec"></div>`;
      $('#ocf').onchange=e=>{other=e.target.value;copyShow()};$('#ocr').onchange=e=>{ratio=!!e.target.value;copyShow()};copyShow()};
    const copyShow=()=>{const el=$('#oct');if(!el)return;const src=data.find(x=>x.id===other),L=src&&splitFrom(src,b,ratio);
      if(!L){el.innerHTML='<p>כדי להעתיק לפי יחס, כתבו קודם למעלה את המסגרת השנתית של התקציב הזה.</p>';return}
      const old=p=>b.parts.find(x=>key(x.name)===key(p.name)),rest=b.parts.filter(x=>val(x,'amount')&&!L.some(p=>key(p.name)===key(x.name))),all=Math.round((L.reduce((n,p)=>n+p.amount,0)+sum(rest,'amount'))*100)/100,frame=val(b,'frame'),lose=L.filter(p=>old(p)&&val(old(p),'amount')&&val(old(p),'amount')!==p.amount).length;
      el.innerHTML=`<div class="scroll"><table class="rt"><thead><tr><th>חלק</th><th class="n">עכשיו</th><th class="n">אחרי ההעתקה</th></tr></thead><tbody>${L.map(p=>`<tr><td>${esc(p.name)}${old(p)?'':' <small class="note">חלק חדש</small>'}</td><td class="n">${old(p)&&typed(old(p).amount)?ils(val(old(p),'amount')):'—'}</td><td class="n">${ils(p.amount)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">סה״כ יחולק</td><td class="n">${ils(all)}</td></tr></tfoot></table></div>
       <p>${[rest.length?`חלקים שאינם בתקציב השני יישארו כמו שהם: ${rest.map(x=>esc(x.name)).join(', ')}.`:'',lose===1?'סכום אחד שכבר כתוב כאן יוחלף.':lose?`${lose} סכומים שכבר כתובים כאן יוחלפו.`:'',frame&&all>frame?`הסכום גבוה מהמסגרת השנתית ב-${ils(Math.round((all-frame)*100)/100)}.`:'','הפעילויות והעלויות לא מועתקות.'].filter(Boolean).join(' ')}</p><div class="row"><button class="btn" type="button" id="ocb">העתקת החלוקה</button>${undo&&undo.id===b.id&&JSON.stringify(b.parts)===undo.now?'<button class="btn g" type="button" id="ocu">ביטול ההעתקה</button>':''}</div>`;
      if($('#ocu'))$('#ocu').onclick=()=>{const was=JSON.parse(undo.was),used=[...b.acts,...(b.pay||[]),...(b.paid||[])].map(x=>x.part);b.parts=was.concat(b.parts.filter(p=>used.includes(p.name)&&!was.some(x=>x.name===p.name)).map(p=>({name:p.name,amount:''})));undo=null;store(b);draw();toast('החלוקה הקודמת חזרה')};
      $('#ocb').onclick=()=>{const was=JSON.stringify(b.parts);L.forEach(p=>{const o=old(p);if(o)o.amount=String(p.amount);else b.parts.push({name:p.name,amount:String(p.amount)})});undo={id:b.id,was,now:JSON.stringify(b.parts)};store(b);draw();toast('החלוקה הועתקה')}};
    /* renting or buying: the rent comes from this budget until another one is typed */
    const keepBuy=write&&!isClosed(b),LAB={rent:'שכירות בשנה (₪)',price:'מחיר קנייה (₪)',keep:'תחזוקה ואחסון בשנה (₪, לא חובה)',life:'כמה שנים הפריט יחזיק (לא חובה)'};
    const buyBox=()=>{const el=$('#oby'),names=[...new Map(b.acts.flatMap(a=>a.items).filter(i=>i.name.trim()&&yearly(b,i.name)>0).concat((b.buy||[]).filter(x=>x.name.trim())).map(i=>[key(i.name),i.name.trim()])).values()];
      if(!names.some(n=>key(n)===key(item)))item=(b.buy&&b.buy[0]||{}).name||names[0]||'';
      el.innerHTML=`<h2>לשכור או לקנות</h2>${names.length?`<p>לפריט ששוכרים כל שנה, למשל הגברה: אחרי כמה שנים קנייה עולה פחות.</p><div class="fl"><label class="f">פריט<select id="oyi">${names.map(n=>`<option ${key(n)===key(item)?'selected':''}>${esc(n)}</option>`).join('')}</select></label>${BUY.map(k=>`<label class="f">${LAB[k]}<input data-by="${k}" dir="ltr" inputmode="${k==='life'?'numeric':'decimal'}" maxlength="15" autocomplete="off"></label>`).join('')}</div><div id="oyr" class="sec" role="status"></div>${keepBuy?'':'<p class="note">מה שמקלידים בחלק הזה לא נשמר.</p>'}`:'<p class="note">כדי להשוות, כותבים באחת הפעילויות פריט עם עלות.</p>'}`;
      if(!names.length)return;const find=()=>keepBuy?(b.buy||[]).find(x=>key(x.name)===key(item)):loose.get(b.id+key(item))||(b.buy||[]).find(x=>key(x.name)===key(item));
      const load=()=>{const o=find()||{};el.querySelectorAll('[data-by]').forEach(i=>{i.value=o[i.dataset.by]||'';if(i.dataset.by==='rent')i.placeholder=yearly(b,item)||''});buyShow()};
      $('#oyi').onchange=e=>{item=e.target.value;load()};
      el.querySelectorAll('[data-by]').forEach(i=>i.oninput=()=>{const v=Object.fromEntries([...el.querySelectorAll('[data-by]')].map(x=>[x.dataset.by,x.value.trim()])),o={name:item,...v};
        if(keepBuy){b.buy=(b.buy||[]).filter(x=>key(x.name)!==key(item)).concat(BUY.some(k=>v[k])?o:[]);if(!b.buy.length)delete b.buy;store(b)}else loose.set(b.id+key(item),o);buyShow()});load()};
    const buyShow=()=>{const el=$('#oyr');if(!el)return;const o=Object.fromEntries([...box.querySelectorAll('[data-by]')].map(x=>[x.dataset.by,x.value])),n=k=>val(o,k),own=typed(o.rent),q={rent:own?n('rent'):yearly(b,item),price:n('price'),keep:n('keep'),life:Math.floor(n('life'))},p=payback(q);
      const i=box.querySelector('[data-by="rent"]');if(i)i.placeholder=yearly(b,item)||'';
      if(!p){el.innerHTML=`<p>${q.rent>0?`${own?'':`השכירות בתקציב הזה: ${ils(q.rent)}. `}כתבו את מחיר הקנייה.`:'כתבו כמה עולה השכירות בשנה.'}</p>`;return}
      const yrs=k=>k===1?'שנה אחת':k===2?'שנתיים':k+' שנים',say=p.save<=0?'קנייה לא משתלמת: התחזוקה והאחסון עולים לפחות כמו השכירות.':p.year?`קנייה משתלמת אחרי ${yrs(p.year)}.`:`קנייה לא משתלמת: היא מחזירה את עצמה רק אחרי ${yrs(p.first)}, והפריט יחזיק ${yrs(q.life)}.`;
      el.innerHTML=`<p><b>${say}</b>${p.net==null||!p.year?'':p.net>0?` עד סוף חיי הפריט חוסכים ${ils(p.net)}.`:' עד סוף חיי הפריט העלות שווה לשכירות.'}</p><div class="scroll"><table class="rt"><thead><tr><th>אחרי</th><th class="n">שכירות עד אז</th><th class="n">קנייה עד אז</th><th class="n">חיסכון בקנייה</th></tr></thead><tbody>${p.rows.map(([y,a,c])=>`<tr><td>${yrs(y)}</td><td class="n">${ils(a)}</td><td class="n">${ils(c)}</td><td class="n">${ils(Math.round((a-c)*100)/100)}</td></tr>`).join('')}</tbody></table></div>
       <p class="note">${own?'':'השכירות נלקחה מהתקציב הזה, מכל הפעילויות יחד. '}החישוב לפי מה שהוקלד בלבד, בלי עליית מחירים ובלי ערך הפריט בסוף.${q.life?'':' בלי מספר שנים, אין בדיקה שהפריט יחזיק עד אז.'}</p>`};
    copyBox();buyBox();
    box.oninput=e=>{const p=e.target.dataset.o;if(!p)return;const ks=p.split('.'),last=ks.pop();ks.reduce((o,k)=>o[k],b)[last]=e.target.value;store(b);totals();copyShow()};
    box.onchange=e=>{if(/^acts\./.test(e.target.dataset.o||''))buyBox()};
    box.querySelectorAll('[data-px]').forEach(x=>x.onclick=()=>{b.pay.splice(+x.dataset.px,1);store(b);draw()});
    $('#oq').onchange=async e=>{const f=e.target.files[0],out=$('#oqr');if(!f)return;out.innerHTML='<p class="note">קורא את הקובץ…</p>';let rep=null,err='';
      try{rep=MosditAuditCheck.costReport(await H.readBook(f))}catch(x){err=x&&x.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.'}
      if(!live()||!out.isConnected||B()!==b)return;e.target.value='';if(!rep||!rep.rows.length){out.innerHTML=`<p class="warnline">${esc(err||rep.issues[0].t)}</p>`;return}
      take(rep,out)};
    /* what was read, for the user to approve. Nothing enters the budget before that */
    const take=(rep,out)=>{const vals=k=>[...new Set(rep.rows.map(x=>String(x[k]||'')))],by=vals('inst').length>1?'inst':vals('dept').length>1?'dept':'',M=rep.months,names=b.parts.map(p=>p.name),def=names.find(n=>/שכר/.test(n))||'';
      const issues=rep.issues.filter(x=>!/לא נמצאה בכותרת/.test(x.t)),R=yearRange(b);
      out.innerHTML=`${issues.length?`<p><b>לבדיקה בקובץ:</b></p><ul>${issues.map(x=>`<li>${esc(x.t)}</li>`).join('')}</ul>`:''}
       <div class="fl">${M.length?'':'<label class="f">חודש הדוח<input type="month" id="oqm" placeholder="למשל 09/2026"></label>'}${by?`<label class="f">${by==='inst'?'מוסד':'מחלקה'}<select id="oqb"><option value="*">כל הקובץ</option>${vals(by).map((v,i)=>`<option value="${i}">${esc(v||'לא מצוין')}</option>`).join('')}</select></label>`:''}<label class="f">על חשבון<select id="oqp">${def?'':'<option value="">חלק חדש: שכר</option>'}${names.map(n=>`<option ${n===def?'selected':''}>${esc(n)}</option>`).join('')}</select></label></div>
       <p class="sec" id="oqd"></p><p class="warnline" id="oqw"></p><div class="row"><button class="btn" type="button" id="oqa">הוספה לתקציב</button><button class="btn g" type="button" id="oqx">ביטול</button></div>`;
      const now=()=>{const s=$('#oqb'),i=s?s.value:'*',from=M[0]||$('#oqm').value,to=M[M.length-1]||from;return {part:$('#oqp').value||'שכר',from,to,...payTotals(rep,i==='*'?'':by,i==='*'?'':vals(by)[+i])}};
      const look=()=>{const p=now(),ok=/^\d{4}-(0[1-9]|1[0-2])$/.test(p.from),all=b.pay||[],same=ok?all.filter(x=>x.part===p.part&&overlap(x,p)):[],other=ok?all.filter(x=>x.part!==p.part&&overlap(x,p)):[],off=ok&&R&&(p.from<R[0]||p.to>R[1]);
        const wide=same.some(x=>x.from<p.from||x.to>p.to);
        $('#oqd').innerHTML=`${ok?period(p)+': ':''}עלות למעסיק <b>${ils(p.cost)}</b>, מתוכה ברוטו ${ils(p.gross)}. ${p.n===1?'עובד אחד':p.n+' עובדים'}.`;
        $('#oqw').textContent=!ok?'בחרו את חודש הדוח.':off?`התקופה לא שייכת לשנה של התקציב הזה (${mon(R[0])} עד ${mon(R[1])}).`:wide?`כבר נקלט שכר לתקופה ארוכה יותר (${same.map(period).join(', ')}). כדי לא למחוק חודשים אחרים, מוחקים אותו קודם מהטבלה.`:[same.length?`יחליף את מה שכבר נקלט: ${same.map(period).join(', ')}.`:'',other.length?`לאותה תקופה כבר נקלט שכר על חשבון ${[...new Set(other.map(x=>x.part))].join(', ')}. לוודא שאלה לא אותם עובדים.`:''].filter(Boolean).join(' ');
        $('#oqa').disabled=!ok||!!off||wide||!(p.cost>0);$('#oqa').textContent=issues.some(x=>x.l==='bad')?'הוספה לתקציב למרות ההערות':'הוספה לתקציב'};
      out.querySelectorAll('select,input').forEach(x=>x.onchange=look);look();$('#oqx').onclick=()=>{out.innerHTML=''};
      $('#oqa').onclick=()=>{const p=now();if(!b.parts.some(x=>x.name===p.part))b.parts.push({name:p.part,amount:''});addPay(b,p);store(b);draw();toast('השכר נוסף לתקציב')}};
    $('#ox').onchange=totals;
    $('#opa').onclick=()=>{const n=$('#opn').value.trim();if(!n||b.parts.some(p=>p.name===n))return toast('צריך שם שעוד לא קיים');b.parts.push({name:n,amount:''});store(b);draw()};
    $('#oa').onsubmit=e=>{e.preventDefault();const cat=$('#oat').value;b.acts.push({id:uid(),cat,name:$('#oan').value.trim()||cat,part:$('#oap').value,items:(ITEMS_OF[cat]||ITEMS).map(n=>({name:n,supplier:'',plan:'',actual:''}))});store(b);draw();toast('הפעילות נוספה')};
    box.querySelectorAll('[data-ia]').forEach(x=>x.onclick=()=>{act(x.dataset.ia).items.push({name:'',supplier:'',plan:'',actual:''});store(b);draw()});
    box.querySelectorAll('[data-ix]').forEach(x=>x.onclick=()=>{const [i,j]=x.dataset.ix.split('.');b.acts[i].items.splice(+j,1);store(b);draw()});
    box.querySelectorAll('[data-ad]').forEach(x=>x.onclick=()=>{b.acts=b.acts.filter(a=>a.id!==x.dataset.ad);store(b);draw()});
    $('#obd').onclick=()=>{data.splice(data.indexOf(b),1);cur='';remove(b);draw()};
    if(isClosed(b)||!write){box.querySelectorAll('[data-o],#opn,#opa,#oa :is(input,select,button),[data-ia],[data-ad],[data-ix],[data-px],#oq,#obd').forEach(x=>{x.disabled=true});if($('#obo'))$('#obo').onclick=()=>{delete b.lock;store(b);draw()}}
    refresh=()=>{totals();paidBox()};refresh()}
  /* paid expenses: read once when the screen opens, after it is already in use. Without the module, or before the
     requests are installed in the database, there is only what already entered */
  let paid=null,bad=false,gone=[];
  function paidBox(){const b=B(),el=box.querySelector('#opd');if(!b||!el)return;if(b.draft){el.hidden=true;return}
    Paid().box(el,{b,all:data,res:paid,bad,gone,range:yearRange(b),closed:isClosed(b)||!write,changed(){store(b);draw()}},H)}
  draw();
  if(write&&data.length&&MosditRequests.has('expenses'))Backend.reqList('expenses').then(r=>{if(!live()||!box.isConnected)return;paid=r;const was=new Map(data.map(b=>[b,JSON.stringify(b.paid)]));gone=Paid().sync(data,r.rows,isClosed);data.forEach(b=>{if(JSON.stringify(b.paid)!==was.get(b))store(b)});
    if(B())refresh()},()=>{if(!live()||!box.isConnected)return;bad=true;paidBox()});
  return {draw(id){if(id)cur=id;draw()}}}
window.OrgBudget={board,yearKey:bare,sameYear:(a,b)=>bare(a)===bare(b),clean,PARTS,CATS,readParts,putParts,readItems,putItems,payTotals,addPay,yearRange,reset(){gen++;D=null;cur=''},summary,compare,overview,splitFrom,yearly,payback,data:read,save,yearNum,yearOf,nextYear,activate,dropDraft};
Object.assign(window.MosditCalcs,{orgbudget});
})();
