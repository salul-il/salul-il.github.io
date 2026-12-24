/* orgbudget.js: a yearly budget for an institution split into parts, and a budget for each activity item by item.
   This screen keeps it in this browser only (LocalFiles note 'orgbudget'), and sends nothing to the server. The same board
   shows the budgets that an institution shares on the server (org-vault.js). */
(function(){
"use strict";
const PARTS=['אחזקה','פעילות חברתית','כיבוד','שונות'],CATS=['מחנה חורף','מחנה קיץ','מסיבה','כנס פתיחת שנה','אחר'],ITEMS=['אולם','מרצה','הגברה','כיבוד','פרסים','ניקיון'];
let D=null,cur='';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const val=(o,k)=>Math.max(0,parseFloat(String(o[k]??'').replace(/[,₪\s]/g,''))||0);
const sum=(l,k)=>l.reduce((s,x)=>s+val(x,k),0);
/* each part: its budget, planned and actual cost of the activities charged to it, and what is left.
   An item without an actual cost yet counts by its plan. */
function summary(b){const used=p=>b.acts.filter(a=>a.part===p).flatMap(a=>a.items),spent=i=>String(i.actual??'').trim()!==''?val(i,'actual'):val(i,'plan');
  const parts=b.parts.map(p=>{const it=used(p.name),budget=val(p,'amount'),exp=it.reduce((s,i)=>s+spent(i),0);return {name:p.name,budget,plan:sum(it,'plan'),actual:sum(it,'actual'),left:budget-exp}});
  const split=sum(b.parts,'amount'),frame=val(b,'frame');return {parts,frame,split,free:frame-split,left:parts.reduce((s,p)=>s+p.left,0)}}
/* cost of each item in the same kind of activity, by year */
function compare(all,name,cat){const bs=all.filter(b=>b.name===name&&!b.draft).sort((a,b)=>a.year<b.year?-1:1),items={};
  bs.forEach(b=>b.acts.filter(a=>a.cat===cat).forEach(a=>a.items.forEach(i=>{const v=val(i,'actual')||val(i,'plan');if(!i.name.trim()||!v)return;const r=items[i.name.trim()]=items[i.name.trim()]||{};r[b.year]=(r[b.year]||0)+v})));
  return {years:[...new Set(bs.map(b=>b.year))],items}}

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
const read=async id=>{if(!D){const g=gen,L=window.LocalFiles,d=L&&L.available()?await L.getNote(id,'orgbudget'):null;if(g!==gen)throw new Error('signed out');if(!D)D=Array.isArray(d)?d:[]}return D};
const save=async id=>{if(D)await LocalFiles.setNote(id,'orgbudget',D)};

async function orgbudget(m,t,H){
  const {toast,topicHead}=H,L=window.LocalFiles;let id=null,timer=0;
  m.innerHTML=topicHead(t)+'<div id="ob"><p class="note">טוען…</p></div>';
  const box=m.querySelector('#ob');
  const g=gen; // signed out meanwhile: what was read is dropped
  try{id=await Backend.uid();if(g!==gen)return;await read(id);if(!L||!L.available())id=null}catch(e){if(g!==gen)return;D=D||[];id=null}
  if(!m.isConnected)return;
  const data=D,store=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(id&&D===data)L.setNote(id,'orgbudget',data).catch(()=>toast('השמירה בדפדפן נכשלה'))},300)};
  board(box,data,{store,note:id?'נשמר רק בדפדפן הזה במכשיר הזה, ולא נשלח לשרת.':'הדפדפן לא מאפשר שמירה. הנתונים יימחקו בסגירת הדף.'},H)}

/* data: the budgets, changed in place. store(b): b was changed. remove(b): instead of store when a budget is deleted.
   name: the only institution there is. write false: to read only */
function board(box,data,{store,note,name:only='',write=true,remove=store},H){
  const {esc,ils,toast}=H;
  /* the body and year chosen in the top bar */
  const wn=only||MosditScope.instName(),wy=MosditScope.schoolYear(),wt=MosditScope.taxYear(),yn=wy?MosditCohort.HEB[wy]:wt?String(wt):'';
  const want=(wn||yn)&&data.filter(b=>(!wn||b.name===wn)&&(!yn||bare(b.year)===bare(yn))).pop();if(want)cur=want.id;
  const B=()=>data.find(b=>b.id===cur),act=k=>B().acts.find(a=>a.id===k);
  const cell=(path,v,label,n)=>`<input ${path.startsWith('parts')?'style="width:6em"':''} data-o="${path}" value="${esc(v??'')}" aria-label="${esc(label)}" ${n?'inputmode="decimal" dir="ltr"':'maxlength="100"'} ${path.endsWith('supplier')?'list="osup"':''}>`;
  function draw(){const b=B()||data[0];cur=b?b.id:'';const names=window.MosditPayments?MosditPayments.names():[];
    box.innerHTML=`<form class="panel" id="on" novalidate><div class="fl">${data.length?`<label class="f">תקציב<select id="oc">${data.map(x=>`<option value="${esc(x.id)}" ${x.id===cur?'selected':''}>${esc(x.name)} · ${esc(x.year)}${x.draft?' · טיוטה':''}</option>`).join('')}</select></label>`:''}${!write?(data.length?'':'<p>עוד אין כאן תקציבים.</p>'):`${only?'':`<label class="f">מוסד<input id="oi" maxlength="100" value="${esc(wn)}"></label>`}<label class="f">שנה<input id="oy" maxlength="20" placeholder="תשפ״ז" value="${esc(yn)}"></label><button class="btn" type="submit" style="align-self:end">תקציב חדש</button>`}</div><p class="note">${write?note:''}</p></form>
     <datalist id="osup">${names.map(n=>`<option value="${esc(n)}">`).join('')}</datalist>`+(b?`
     ${b.draft?'<p class="sec"><span class="pill st-pending">טיוטה</span> הסכומים המתוכננים הועתקו מהשנה הקודמת. <a href="#new-year">הפעלה או מחיקה של הטיוטה</a></p>':!write?'':isClosed(b)?'<p class="sec">השנה הזו נסגרה לעריכה. <button class="link" type="button" id="obo">פתיחה לעריכה</button></p>':''}
     <div class="calc sec"><div class="panel"><h2>חלוקת התקציב השנתי</h2><label class="f">מסגרת שנתית (₪)${cell('frame',b.frame,'מסגרת שנתית',1)}</label>
      <div class="scroll sec"><table class="rt"><thead><tr><th>חלק</th><th>תקציב</th><th class="n">מתוכנן</th><th class="n">בפועל</th><th class="n">נשאר</th></tr></thead><tbody>${b.parts.map((p,i)=>`<tr><td>${esc(p.name)}</td><td>${cell('parts.'+i+'.amount',p.amount,'תקציב '+p.name,1)}</td><td class="n" data-p="${i}.plan"></td><td class="n" data-p="${i}.actual"></td><td class="n" data-p="${i}.left"></td></tr>`).join('')}</tbody></table></div>
      <div class="row"><input id="opn" maxlength="60" aria-label="שם חלק נוסף" placeholder="חלק נוסף" style="width:12em"><button class="btn g" type="button" id="opa">הוספת חלק</button></div></div>
      <div class="res"><div class="lab">נשאר מהתקציב שחולק</div><div class="big" id="ol"></div><dl id="od"></dl><div class="note">הוצאה שעוד לא נרשמה לה עלות בפועל נספרת לפי התכנון.</div></div></div>
     <div class="sec"><h2>פעילויות</h2><form class="panel" id="oa" novalidate><div class="fl"><label class="f">סוג<select id="oat">${CATS.map(c=>`<option>${c}</option>`).join('')}</select></label><label class="f">שם הפעילות<input id="oan" maxlength="100"></label><label class="f">על חשבון<select id="oap">${b.parts.map(p=>`<option ${p.name==='פעילות חברתית'?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label><button class="btn" type="submit" style="align-self:end">פעילות חדשה</button></div></form>
      ${b.acts.map((a,i)=>`<div class="panel sec"><h2>${esc(a.name)} <small class="note">${esc(a.cat)}, על חשבון ${esc(a.part)}</small></h2><div class="scroll"><table><thead><tr><th>פריט</th><th>ספק</th><th>מתוכנן</th><th>בפועל</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${a.items.map((x,j)=>{const q=`acts.${i}.items.${j}.`;return `<tr><td>${cell(q+'name',x.name,'פריט')}</td><td>${cell(q+'supplier',x.supplier,'ספק')}</td><td>${cell(q+'plan',x.plan,'מתוכנן '+x.name,1)}</td><td>${cell(q+'actual',x.actual,'בפועל '+x.name,1)}</td><td><button class="x" type="button" data-ix="${i}.${j}" data-ask="${esc(x.name||'הפריט')}" aria-label="מחיקת ${esc(x.name)}">×</button></td></tr>`}).join('')}</tbody><tfoot><tr><td colspan="2">סה״כ</td><td class="n" data-a="${i}.plan"></td><td class="n" data-a="${i}.actual"></td><td></td></tr></tfoot></table></div><div class="row"><button class="btn g" type="button" data-ia="${esc(a.id)}">הוספת פריט</button><button class="btn g" type="button" data-ad="${esc(a.id)}" data-ask="${esc(a.name)}">מחיקת הפעילות</button></div></div>`).join('')||'<div class="empty sec">עוד אין פעילויות.</div>'}</div>
     <div class="sec panel"><h2>השוואה בין שנים</h2><label class="f">סוג פעילות<select id="ox">${CATS.map(c=>`<option>${c}</option>`).join('')}</select></label><div id="oxr" class="sec"></div></div>
     <div class="row"><button class="btn g" type="button" id="obd" data-ask="התקציב של ${esc(b.name)}, ${esc(b.year)}">מחיקת התקציב הזה</button></div>`:'');
    const $=s=>box.querySelector(s);
    $('#on').onsubmit=e=>{e.preventDefault();if(!write)return;const name=only||$('#oi').value.trim(),year=$('#oy').value.trim();if(!name||!year)return toast('צריך שם מוסד ושנה');if(data.some(x=>x.name===name&&bare(x.year)===bare(year)))return toast('כבר יש תקציב למוסד ולשנה האלה');
      const old=data.filter(x=>x.name===name).pop();cur=uid();data.push({id:cur,name,year,frame:'',parts:(old?old.parts.map(p=>p.name):PARTS).map(n=>({name:n,amount:''})),acts:[]});store(B());draw()};
    if($('#oc'))$('#oc').onchange=e=>{cur=e.target.value;draw()};
    if(!b)return;
    const totals=()=>{const s=summary(b);$('#ol').textContent=ils(s.left);$('#od').innerHTML=`<dt>מסגרת שנתית</dt><dd>${ils(s.frame)}</dd><dt>חולק</dt><dd>${ils(s.split)}</dd><dt>${s.free<0?'חולק מעל המסגרת':'עוד לא חולק'}</dt><dd>${ils(Math.abs(s.free))}</dd>`;
      box.querySelectorAll('[data-p]').forEach(td=>{const [i,k]=td.dataset.p.split('.');td.textContent=ils(s.parts[i][k]);if(k==='left')td.closest('tr').classList.toggle('ch',s.parts[i].left<0)});
      box.querySelectorAll('[data-a]').forEach(td=>{const [i,k]=td.dataset.a.split('.');td.textContent=ils(sum(b.acts[i].items,k))});
      const c=compare(data,b.name,$('#ox').value),n=Object.keys(c.items);
      $('#oxr').innerHTML=n.length?`<div class="scroll"><table><thead><tr><th>פריט</th>${c.years.map(y=>`<th class="n">${esc(y)}</th>`).join('')}</tr></thead><tbody>${n.map(k=>`<tr><td>${esc(k)}</td>${c.years.map(y=>`<td class="n">${c.items[k][y]?ils(c.items[k][y]):'—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'<p class="note">אין עדיין עלויות לסוג הזה.</p>'};
    box.oninput=e=>{const p=e.target.dataset.o;if(!p)return;const ks=p.split('.'),last=ks.pop();ks.reduce((o,k)=>o[k],b)[last]=e.target.value;store(b);totals()};
    $('#ox').onchange=totals;
    $('#opa').onclick=()=>{const n=$('#opn').value.trim();if(!n||b.parts.some(p=>p.name===n))return toast('צריך שם שעוד לא קיים');b.parts.push({name:n,amount:''});store(b);draw()};
    $('#oa').onsubmit=e=>{e.preventDefault();const cat=$('#oat').value;b.acts.push({id:uid(),cat,name:$('#oan').value.trim()||cat,part:$('#oap').value,items:ITEMS.map(n=>({name:n,supplier:'',plan:'',actual:''}))});store(b);draw()};
    box.querySelectorAll('[data-ia]').forEach(x=>x.onclick=()=>{act(x.dataset.ia).items.push({name:'',supplier:'',plan:'',actual:''});store(b);draw()});
    box.querySelectorAll('[data-ix]').forEach(x=>x.onclick=()=>{const [i,j]=x.dataset.ix.split('.');b.acts[i].items.splice(+j,1);store(b);draw()});
    box.querySelectorAll('[data-ad]').forEach(x=>x.onclick=()=>{b.acts=b.acts.filter(a=>a.id!==x.dataset.ad);store(b);draw()});
    $('#obd').onclick=()=>{data.splice(data.indexOf(b),1);cur='';remove(b);draw()};
    if(isClosed(b)||!write){box.querySelectorAll('[data-o],#opn,#opa,#oa :is(input,select,button),[data-ia],[data-ad],[data-ix],#obd').forEach(x=>{x.disabled=true});if($('#obo'))$('#obo').onclick=()=>{delete b.lock;store(b);draw()}}
    totals()}
  draw();return {draw(id){if(id)cur=id;draw()}}}
window.OrgBudget={board,yearKey:bare,sameYear:(a,b)=>bare(a)===bare(b),PARTS,CATS,reset(){gen++;D=null;cur=''},summary,compare,data:read,save,yearNum,yearOf,nextYear,activate,dropDraft};
Object.assign(window.MosditCalcs,{orgbudget});
})();
