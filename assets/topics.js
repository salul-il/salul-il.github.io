/* topics.js: the short calculators (VAT and percent, loan, dates) and the topics that a user makes with a formula (expr.js).
   Each one gets H, the shared helpers of app.js, as every other calculator does. */
(function(){
"use strict";
const $=s=>document.querySelector(s);
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const pd=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const fd=d=>d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'short',year:'numeric'});

/* ---------- VAT & percent ---------- */
function vat(m,t,H){
  const {esc,num,round,nf,ils,toast,saveCalc,topicHead,topicHist,formState,reopen}=H;
  const st={mode:'add'};
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><h2>מע״מ</h2>
   <div class="seg" id="vm" role="group" aria-label="סוג החישוב"><button data-m="add" aria-pressed="true">הוספת מע״מ</button><button data-m="ext" aria-pressed="false">חילוץ מסכום כולל</button></div>
   <div class="fl" style="margin-top:14px"><label class="f">סכום (₪)<input id="va" type="number" inputmode="decimal"></label><label class="f">שיעור מע״מ %<input id="vr" type="number" inputmode="decimal" min="0" value="18"></label></div>
   <h2 class="sec">אחוזים</h2><div class="fl"><label class="f">כמה זה<input id="pp" type="number"></label><label class="f">אחוז מתוך<input id="pb" type="number"></label></div>
   <div class="fl" style="margin-top:14px"><label class="f">ערך ישן<input id="po" type="number"></label><label class="f">ערך חדש<input id="pn" type="number"></label></div>
   <p class="note">שיעור המע״מ בישראל: 18% (מינואר 2025). ניתן לשנות.</p></div>
   <div class="res"><div class="lab" id="vl"></div><div class="big" id="vb"></div><dl id="vd"></dl><div class="row"><button class="btn l" id="vs">שמור בתיק</button></div></div></div><div class="sec" id="vsp"></div>`+topicHist(t);
  const up=()=>{const a=num($('#va').value),r=Math.max(0,num($('#vr').value))/100;   // a rate below zero is a typing mistake
    const net=st.mode==='add'?a:a/(1+r),v=net*r,g=net+v;
    $('#vl').textContent=st.mode==='add'?'סכום כולל מע״מ':'סכום לפני מע״מ';
    const on=(...ids)=>ids.every(i=>$(i).value.trim()!=='');
    $('#vb').textContent=on('#va')?ils(st.mode==='add'?g:net):'—';
    const pp=num($('#pp').value),pb=num($('#pb').value),po=num($('#po').value),pn=num($('#pn').value);
    const ch=po?round((pn-po)/Math.abs(po)*100):0;   // from -100 to -50 is a rise
    $('#vd').innerHTML=(on('#va')?`<dt>לפני מע״מ</dt><dd>${ils(net)}</dd><dt>מע״מ</dt><dd>${ils(v)}</dd><dt>כולל מע״מ</dt><dd>${ils(g)}</dd>`:'')+(on('#pp','#pb')?`<dt>${esc(nf.format(pp))}% מתוך ${esc(nf.format(pb))}</dt><dd>${nf.format(pp*pb/100)}</dd>`:'')+(on('#po','#pn')?`<dt>שינוי מ-${esc(nf.format(po))} ל-${esc(nf.format(pn))}</dt><dd>${po?(ch>=0?'+':'')+nf.format(ch)+'%':'—'}</dd>`:'');
    st.out={net,v,g};};
  m.querySelectorAll('#vm button').forEach(b=>b.onclick=()=>{st.mode=b.dataset.m;m.querySelectorAll('#vm button').forEach(x=>x.setAttribute('aria-pressed',x===b));up()});
  m.querySelectorAll('input').forEach(i=>i.oninput=up);up();
  const typed=()=>({...formState(m),_mode:st.mode});
  $('#vs').onclick=()=>{if(!num($('#va').value)){toast('אין עדיין נתונים לשמירה');return}saveCalc(t.id,(st.mode==='add'?'הוספת מע״מ ל-':'חילוץ מע״מ מ-')+ils($('#va').value),ils(st.mode==='add'?st.out.g:st.out.net),'מע״מ '+ils(st.out.v),typed())};
  MosditSplit.mount($('#vsp'),H);
  reopen(m,t,o=>{const b=m.querySelector(`#vm [data-m="${o._mode==='ext'?'ext':'add'}"]`);b.click()},typed);
}

/* ---------- loan ---------- */
const MAXMONTHS=600; // 50 years: more is a typing mistake, and a huge number would freeze the page
function loan(m,t,H){
  const {num,round,nf,ils,ils0,toast,saveCalc,topicHead,topicHist,formState,reopen}=H;
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl">
   <label class="f">סכום ההלוואה (₪)<input id="lp" type="number" min="0"></label>
   <label class="f">ריבית שנתית %<input id="lr" type="number" min="0" step="0.01"></label>
   <label class="f">תקופה (חודשים)<input id="ln" type="number" min="1" max="${MAXMONTHS}"></label></div>
   <p class="note" id="lw" role="status"></p>
   <div class="seg" style="margin-top:14px" id="lq" role="group" aria-label="תקופה מהירה">${[12,36,60,120,240,360].map(n=>`<button data-n="${n}" aria-pressed="false">${n===12?'שנה':n/12+' שנים'}</button>`).join('')}</div>
   <div class="scroll sec"><table><thead><tr><th>שנה</th><th class="n">קרן</th><th class="n">ריבית</th><th class="n">יתרה בסוף</th></tr></thead><tbody id="lt"></tbody></table></div></div>
   <div class="res"><div class="lab">החזר חודשי (שפיצר)</div><div class="big" id="lb"></div><dl id="ld"></dl><div class="bar" id="lbar"><span></span></div><div class="note">לבן: קרן · שקוף: ריבית</div><div class="row"><button class="btn l" id="ls">שמור בתיק</button></div></div></div>`+topicHist(t);
  let o={};
  const up=()=>{const P=num($('#lp').value),r=num($('#lr').value)/1200,n=Math.max(1,Math.round(num($('#ln').value))),over=n>MAXMONTHS,minus=P<0||r<0,none=minus||!P||!(num($('#ln').value)>0);
    m.querySelectorAll('#lq button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.n===n));
    $('#lw').textContent=over?`אפשר לחשב עד ${MAXMONTHS} חודשים (${MAXMONTHS/12} שנים).`:minus?'הסכום והריבית צריכים להיות אפס או יותר.':'';
    if(over||none){o={};$('#lb').textContent='—';$('#ld').innerHTML=$('#lt').innerHTML='';$('#lbar span').style.width='0';return}
    const pm=r?P*r/(1-(1+r)**-n):P/n,tot=pm*n,int=tot-P;o={P,pm,n,int,tot};
    $('#lb').textContent=ils(pm);
    $('#ld').innerHTML=`<dt>סך ריבית</dt><dd>${ils0(int)}</dd><dt>סך תשלומים</dt><dd>${ils0(tot)}</dd><dt>ריבית מתוך הכול</dt><dd>${nf.format(round(tot?int/tot*100:0))}%</dd>`;
    $('#lbar span').style.width=(tot?P/tot*100:100)+'%';
    let bal=P,rows=[];for(let y=1;y<=Math.ceil(n/12);y++){let pr=0,it=0;for(let k=0;k<12&&(y-1)*12+k<n;k++){const i=bal*r,p=pm-i;it+=i;pr+=p;bal-=p}rows.push(`<tr><td>${y}</td><td class="n">${ils0(pr)}</td><td class="n">${ils0(it)}</td><td class="n">${ils0(Math.max(0,bal))}</td></tr>`)}
    $('#lt').innerHTML=rows.join('');};
  m.querySelectorAll('#lq button').forEach(b=>b.onclick=()=>{$('#ln').value=b.dataset.n;up()});
  m.querySelectorAll('input').forEach(i=>i.oninput=up);up();
  $('#ls').onclick=()=>{if(!o.P){toast('אין עדיין נתונים לשמירה');return}saveCalc(t.id,`הלוואה ${ils0(o.P)} · ${$('#lr').value}% · ${o.n} ח׳`,ils(o.pm)+' לחודש','סך ריבית '+ils0(o.int),formState(m))};
  reopen(m,t,null,()=>formState(m));
}

/* ---------- dates ---------- */
const MAXDAYS=36500; // about 100 years
const dmy=s=>s.split('-').reverse().join('/');
function dates(m,t,H){
  const {esc,num,nf,nf0,saveCalc,topicHead,topicHist,formState,reopen}=H;
  const d0=today(),d1=new Date(),day1=d1.getDate();d1.setMonth(d1.getMonth()+3);if(d1.getDate()!==day1)d1.setDate(0); // 30.11 plus three months is the last day of February
  const s1=d1.getFullYear()+'-'+String(d1.getMonth()+1).padStart(2,'0')+'-'+String(d1.getDate()).padStart(2,'0');
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><h2>הפרש בין תאריכים</h2><div class="fl">
   <label class="f">מתאריך<input id="da" type="date" value="${d0}"></label><label class="f">עד תאריך<input id="db" type="date" value="${s1}"></label></div>
   <label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input id="dinc" type="checkbox" style="width:22px;min-height:22px;accent-color:var(--em)"> לכלול את יום הסיום</label>
   <h2 class="sec">הוספת ימים</h2><div class="fl"><label class="f">תאריך בסיס<input id="dc" type="date" value="${d0}"></label><label class="f">ימים להוספה<input id="dn" type="number" value="30" min="-${MAXDAYS}" max="${MAXDAYS}"></label>
   <label class="f">סוג<select id="dk"><option value="c">ימים קלנדריים</option><option value="w">ימי עבודה (א׳–ה׳)</option></select></label></div>
   <p class="note">ימי עבודה מחושבים כימים א׳–ה׳, ללא התחשבות בחגים.</p></div>
   <div class="res"><div class="lab">ימים בין התאריכים</div><div class="big" id="dbg"></div><dl id="dd"></dl><div class="row"><button class="btn l" id="ds">שמור בתיק</button></div></div></div>`+topicHist(t);
  let o={};
  const up=()=>{if(!$('#da').value||!$('#db').value)return;let a=pd($('#da').value),b=pd($('#db').value),sg=1;if(b<a){[a,b]=[b,a];sg=-1}
    const inc=$('#dinc').checked;const days=Math.round((b-a)/864e5)+(inc?1:0);
    let wd=Math.floor(days/7)*5;const c=new Date(a);for(let i=0;i<days%7;i++){if(c.getDay()<5)wd++;c.setDate(c.getDate()+1)}
    let r=$('#dc').value?pd($('#dc').value):new Date(),n=Math.round(num($('#dn').value));const far=Math.abs(n)>MAXDAYS;if(far)n=0;
    if($('#dk').value==='c')r.setDate(r.getDate()+n);else{const st=n<0?-1:1;let k=Math.abs(n);while(k>0){r.setDate(r.getDate()+st);if(r.getDay()<5)k--}}
    /* reversed dates: every length is negative, not only the days (|| 0 avoids "-0") */
    const sign=v=>v*sg||0;o={days:sign(days),wd:sign(wd),r};
    $('#dbg').textContent=nf0.format(o.days)+' ימים';
    $('#dd').innerHTML=`<dt>ימי עבודה (א׳–ה׳)</dt><dd>${nf0.format(o.wd)}</dd><dt>שבועות</dt><dd>${nf.format(sign(days/7))}</dd><dt>חודשים (בערך)</dt><dd>${nf.format(sign(days/30.4375))}</dd><dt>תאריך אחרי הוספה</dt><dd>${far?`אפשר להוסיף עד ${nf0.format(MAXDAYS)} ימים`:esc(fd(r))}</dd>`;};
  m.querySelectorAll('input,select').forEach(i=>i.oninput=up);up();
  $('#ds').onclick=()=>saveCalc(t.id,`${dmy($('#da').value)} עד ${dmy($('#db').value)}`,nf0.format(o.days)+' ימים',nf0.format(o.wd)+' ימי עבודה',formState(m));
  reopen(m,t,null,()=>formState(m));
}

/* ---------- custom topics ---------- */
const parseFields=txt=>txt.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{const [k,lab,def]=l.split('|').map(s=>(s||'').trim());return {k,lab:lab||k,def:def||'0'}}).filter(f=>/^[A-Za-z_]\w*$/.test(f.k));
function compile(fields,formula){const ast=Expr.parse(formula,fields.map(f=>f.k));return (...vals)=>{const env={};fields.forEach((f,i)=>env[f.k]=vals[i]);return Expr.run(ast,env)}}
function edit(m,old,H){
  const {esc,num,put,add,fillFields}=H,fmtU=shown(H);
  const me=old?'edit-'+old.key:'new-topic';
  const e=old||{name:'',desc:'',fields:'hours|שעות עבודה|160\nrate|תעריף לשעה|85\nbonus|תוספת %|10',formula:'hours*rate*(1+bonus/100)',unit:'₪',resLabel:'שכר ברוטו'};
  m.innerHTML=`<h1>${old?'עריכת נושא':'נושא חדש'}</h1><p class="lead">הגדירו שדות ונוסחה, וקבלו מחשבון משלך עם מגירה במסך הראשי.</p>
  <div class="calc"><form class="panel" id="nf"><div class="fl"><label class="f">שם הנושא<input id="nn" required value="${esc(e.name)}" placeholder="למשל: שכר שעתי"></label><label class="f">תיאור קצר<input id="nd" value="${esc(e.desc)}"></label></div>
   <label class="f" style="margin-top:14px">שדות: שורה לכל שדה, בפורמט <span dir="ltr">משתנה|תווית|ברירת מחדל</span><textarea id="nfl" rows="5" dir="ltr">${esc(e.fields)}</textarea></label>
   <label class="f" style="margin-top:14px">נוסחה (באנגלית, לפי שמות המשתנים)<input id="nfo" dir="ltr" value="${esc(e.formula)}"></label>
   <div class="fl" style="margin-top:14px"><label class="f">כותרת התוצאה<input id="nrl" value="${esc(e.resLabel)}"></label><label class="f">יחידה<input id="nu" value="${esc(e.unit)}"></label></div>
   <p class="note">אפשר להשתמש ב- <code>+ - * / ^ ( )</code>, בתנאי <code>a&gt;b ? x : y</code> ובפונקציות <code>round min max abs sqrt pow</code>.</p>
   <div class="row"><button class="btn" type="submit">${old?'שמירת שינויים':'יצירת הנושא'}</button><a class="btn g" href="#dashboard" style="text-decoration:none">ביטול</a></div><p class="note" id="nerr" role="alert"></p></form>
   <div class="res"><div class="lab" id="prl">תצוגה מקדימה</div><div class="big" id="pv">—</div><div class="note">התוצאה עם ערכי ברירת המחדל</div></div></div>`;
  const prev=()=>{try{const fs=parseFields($('#nfl').value);const fn=compile(fs,$('#nfo').value);const v=fn(...fs.map(f=>num(f.def)));$('#prl').textContent=$('#nrl').value||'תוצאה';$('#pv').textContent=fmtU(v,$('#nu').value);$('#nerr').textContent=''}catch(er){$('#pv').textContent='—';$('#nerr').textContent='בדקו את הנוסחה: '+er.message}};
  m.querySelectorAll('input,textarea').forEach(i=>i.oninput=prev);prev();
  $('#nf').onsubmit=async ev=>{ev.preventDefault();const fs=parseFields($('#nfl').value);
    try{compile(fs,$('#nfo').value)}catch(er){$('#nerr').textContent='אי אפשר לשמור: '+er.message;return}
    if(!fs.length){$('#nerr').textContent='צריך לפחות שדה אחד עם שם משתנה באנגלית';return}
    const key=old?old.key:'t'+Date.now().toString(36),typed=MosditDrafts.mark(me);
    const saved=await (old?put:add)({kind:'topic',key,name:$('#nn').value.trim(),desc:$('#nd').value.trim(),fields:$('#nfl').value,formula:$('#nfo').value,unit:$('#nu').value,resLabel:$('#nrl').value,ts:old?old.ts:Date.now()});if(!saved)return;
    MosditDrafts.saved(me,typed);location.hash='t-'+(old?key:saved)}; // a repeat is saved under its first key
  MosditDrafts.track($('#nf'),me,{again:MosditApp.route,put:o=>fillFields($('#nf'),o)});
}
const shown=({ils,nf})=>(v,u)=>typeof v==='boolean'?(v?'כן':'לא'):(!isFinite(v)?'—':(u==='₪'?ils(v):nf.format(v)+(u?' '+u:'')));
function custom(m,t,H){
  const {esc,num,saveCalc,topicHead,topicHist,formState,reopen,del,items}=H,fmtU=shown(H);
  const c=t.custom,fs=parseFields(c.fields);let fn;try{fn=compile(fs,c.formula)}catch(e){fn=()=>NaN}
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl">${fs.map(f=>`<label class="f">${esc(f.lab)}<input id="cf-${esc(f.k)}" type="number" inputmode="decimal" value="${esc(f.def)}"></label>`).join('')}</div>
   <p class="note" style="margin-top:14px">נוסחה: <code>${esc(c.formula)}</code></p><div class="row"><a class="btn g" href="#edit-${esc(c.key)}" style="text-decoration:none">עריכת הנושא</a><button class="btn g" type="button" id="cdel" data-ask="הנושא ${esc(t.name)} וכל החישובים השמורים בו">מחיקת הנושא</button></div></div>
   <div class="res"><div class="lab">${esc(c.resLabel||'תוצאה')}</div><div class="big" id="cb"></div><div class="row"><button class="btn l" id="cs">שמור בתיק</button></div></div></div>`+topicHist(t);
  let v;const up=()=>{try{v=fn(...fs.map(f=>num($('#cf-'+f.k).value)))}catch(e){v=NaN}$('#cb').textContent=fmtU(v,c.unit)};
  m.querySelectorAll('input').forEach(i=>i.oninput=up);up();
  $('#cs').onclick=()=>saveCalc(t.id,fs.map(f=>f.lab+' '+$('#cf-'+f.k).value).join(' · '),fmtU(v,c.unit),'',formState(m));
  reopen(m,t,null,()=>formState(m));
  $('#cdel').onclick=async()=>{for(const x of items('calc').filter(x=>x.topic===t.id))await del(x.key);await del(c.key);location.hash='dashboard'};
}

window.MosditCalcs=Object.assign(window.MosditCalcs||{},{vat,loan,dates});
window.MosditTopics=Object.freeze({edit,custom});
})();
