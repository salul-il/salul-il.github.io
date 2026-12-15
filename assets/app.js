/* סלול app: topics, dashboard, calculators. Storage goes through window.Backend. */
(function(){
"use strict";

const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf=new Intl.NumberFormat('he-IL',{maximumFractionDigits:2});
const nf0=new Intl.NumberFormat('he-IL',{maximumFractionDigits:0});
const ils=v=>'₪'+nf.format(Math.round(v*100)/100);
const ils0=v=>'₪'+nf0.format(Math.round(v));
const num=v=>{const x=parseFloat(String(v).replace(/[,₪\s]/g,''));return isFinite(x)?x:0};
const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('on'),1800)};
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const pd=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const fd=d=>d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'short',year:'numeric'});

/* ---------- storage: everything goes through Backend (assets/backend.js) ---------- */
const S={items:[]};
const calcs=()=>S.items.filter(x=>x.kind==='calc').sort((a,b)=>b.ts-a.ts);
const topicsCustom=()=>S.items.filter(x=>x.kind==='topic').sort((a,b)=>a.ts-b.ts);
async function put(obj){
  try{await Backend.put(obj)}catch(e){toast('השמירה נכשלה. נסו שוב.');return false}
  const i=S.items.findIndex(x=>x.key===obj.key);if(i>=0)S.items[i]=obj;else S.items.push(obj);
  refresh();return true;
}
async function del(key){
  try{await Backend.del(key)}catch(e){toast('המחיקה נכשלה');return}
  S.items=S.items.filter(x=>x.key!==key);refresh();
}
async function saveCalc(topic,label,value,detail){
  if(await put({kind:'calc',key:'c'+Date.now()+Math.random().toString(36).slice(2,6),topic,label,value,detail:detail||'',ts:Date.now()}))toast('נשמר בתיק');
}

/* ---------- built-in topics ---------- */
const T=[
 {id:'budget',name:'תקציב חודשי (מוכרים + שכ״ל)',c:'#00a86b',desc:'תקציב כולל לחודש תחולה ממקבצי MUCARIM ו-SACAL, כולל עדכון יחסי לשינוי בשעות לתלמיד.'},
 {id:'vat',name:'אחוזים ומע״מ',c:'#e0457b',desc:'הוספה וחילוץ מע״מ, אחוז מסכום ושינוי באחוזים.'},
 {id:'loan',name:'הלוואה',c:'#2b6cb0',desc:'החזר חודשי בשיטת שפיצר, סך ריבית ועלות כוללת.'},
 {id:'dates',name:'תאריכים וימי עבודה',c:'#b7791f',desc:'הפרש בין תאריכים, ימי עבודה (א׳–ה׳) והוספת ימים לתאריך.'}
];
const allTopics=()=>T.concat(topicsCustom().map(t=>({id:'t-'+t.key,name:t.name,c:'#6b46c1',desc:t.desc||'נושא מותאם אישית',custom:t})));
const topicById=id=>allTopics().find(t=>t.id===id);

function renderNav(){
  const cur=location.hash.slice(1)||'dashboard';
  const a=(id,name,c)=>`<a href="#${esc(id)}" ${cur===id?'aria-current="page"':''} style="--c:${c}"><i></i>${esc(name)}</a>`;
  $('#nav').innerHTML=a('dashboard','דשבורד','#0b0b0b')+'<div class="sep">נושאים</div>'+allTopics().map(t=>a(t.id,t.name,t.c)).join('')+a('new-topic','+ נושא חדש','#9aa');
}

/* ---------- dashboard ---------- */
function dashboard(m){
  const cs=calcs(),tp=allTopics();
  const wk=cs.filter(c=>c.ts>Date.now()-7*864e5).length;
  m.innerHTML=`<h1>הדשבורד שלך</h1><p class="lead">כל הנושאים במקום אחד. בכל מגירה מופיע החישוב האחרון ששמרת בה.</p>
  <div class="kpis"><div><b>${tp.length}</b><span>נושאים</span></div><div><b>${cs.length}</b><span>חישובים שמורים</span></div><div><b>${wk}</b><span>נשמרו השבוע</span></div><div><b>${cs[0]?esc(new Date(cs[0].ts).toLocaleDateString('he-IL')):'—'}</b><span>שמירה אחרונה</span></div></div>
  <div class="grid">${tp.map(t=>{const mine=cs.filter(c=>c.topic===t.id);const l=mine[0];
    return `<a class="drawer" href="#${esc(t.id)}" style="--c:${t.c}"><h3>${esc(t.name)}</h3>${l?`<div class="v">${esc(l.value)}</div><small>${esc(l.label)}</small>`:`<small>${esc(t.desc)}</small>`}<small>${mine.length} חישובים שמורים</small></a>`}).join('')}
  <a class="drawer add" href="#new-topic"><h3>+ נושא חדש</h3><small>מחשבון עם שדות ונוסחה משלך</small></a></div>
  <div class="sec"><h2>חישובים אחרונים</h2>${histList(cs.slice(0,12),true)}</div>`;
}
function histList(list,showTopic){
  if(!list.length)return '<div class="empty">עוד לא נשמרו חישובים. פתחו נושא ולחצו „שמור בתיק״.</div>';
  return '<ul class="hist">'+list.map(c=>{const t=topicById(c.topic);return `<li><div class="t">${esc(c.label)}<small>${showTopic&&t?esc(t.name)+' · ':''}${esc(new Date(c.ts).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'}))}${c.detail?' · '+esc(c.detail):''}</small></div><span class="v">${esc(c.value)}</span><button class="x" data-del="${esc(c.key)}" aria-label="מחיקה">×</button></li>`}).join('')+'</ul>';
}
function topicHead(t){return `<h1>${esc(t.name)}</h1><p class="lead">${esc(t.desc)}</p>`}
function topicHist(t){return `<div class="sec"><h2>שמורים בנושא</h2><div id="hist" data-t="${esc(t.id)}">${histList(calcs().filter(c=>c.topic===t.id))}</div></div>`}
function refresh(){renderNav();const id=location.hash.slice(1)||'dashboard';if(id==='dashboard')return dashboard($('#main'));const h=$('#hist');if(h)h.innerHTML=histList(calcs().filter(c=>c.topic===h.dataset.t))}

/* ---------- VAT & percent ---------- */
function vat(m,t){
  const st={mode:'add'};
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><h2>מע״מ</h2>
   <div class="seg" id="vm"><button data-m="add" aria-pressed="true">הוספת מע״מ</button><button data-m="ext" aria-pressed="false">חילוץ מסכום כולל</button></div>
   <div class="fl" style="margin-top:14px"><label class="f">סכום (₪)<input id="va" type="number" inputmode="decimal" value="12500"></label><label class="f">שיעור מע״מ %<input id="vr" type="number" inputmode="decimal" value="18"></label></div>
   <h2 class="sec">אחוזים</h2><div class="fl"><label class="f">כמה זה<input id="pp" type="number" value="7.5"></label><label class="f">אחוז מתוך<input id="pb" type="number" value="48000"></label></div>
   <div class="fl" style="margin-top:14px"><label class="f">ערך ישן<input id="po" type="number" value="4200"></label><label class="f">ערך חדש<input id="pn" type="number" value="4620"></label></div>
   <p class="note">שיעור המע״מ בישראל: 18% (מינואר 2025). ניתן לשנות.</p></div>
   <div class="res"><div class="lab" id="vl"></div><div class="big" id="vb"></div><dl id="vd"></dl><div class="row"><button class="btn l" id="vs">שמור בתיק</button></div></div></div>`+topicHist(t);
  const up=()=>{const a=num($('#va').value),r=num($('#vr').value)/100;
    const net=st.mode==='add'?a:a/(1+r),v=net*r,g=net+v;
    $('#vl').textContent=st.mode==='add'?'סכום כולל מע״מ':'סכום לפני מע״מ';
    $('#vb').textContent=ils(st.mode==='add'?g:net);
    const pp=num($('#pp').value),pb=num($('#pb').value),po=num($('#po').value),pn=num($('#pn').value);
    const ch=po?((pn-po)/po*100):0;
    $('#vd').innerHTML=`<dt>לפני מע״מ</dt><dd>${ils(net)}</dd><dt>מע״מ</dt><dd>${ils(v)}</dd><dt>כולל מע״מ</dt><dd>${ils(g)}</dd><dt>${esc(nf.format(pp))}% מתוך ${esc(nf.format(pb))}</dt><dd>${nf.format(pp*pb/100)}</dd><dt>שינוי מ-${esc(nf.format(po))} ל-${esc(nf.format(pn))}</dt><dd>${ch>=0?'+':''}${nf.format(ch)}%</dd>`;
    st.out={net,v,g};};
  m.querySelectorAll('#vm button').forEach(b=>b.onclick=()=>{st.mode=b.dataset.m;m.querySelectorAll('#vm button').forEach(x=>x.setAttribute('aria-pressed',x===b));up()});
  m.querySelectorAll('input').forEach(i=>i.oninput=up);up();
  $('#vs').onclick=()=>saveCalc(t.id,(st.mode==='add'?'הוספת מע״מ ל-':'חילוץ מע״מ מ-')+ils($('#va').value),ils(st.mode==='add'?st.out.g:st.out.net),'מע״מ '+ils(st.out.v));
}

/* ---------- loan ---------- */
function loan(m,t){
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl">
   <label class="f">סכום ההלוואה (₪)<input id="lp" type="number" value="250000"></label>
   <label class="f">ריבית שנתית %<input id="lr" type="number" step="0.01" value="5.2"></label>
   <label class="f">תקופה (חודשים)<input id="ln" type="number" value="120"></label></div>
   <div class="seg" style="margin-top:14px" id="lq">${[12,36,60,120,240,360].map(n=>`<button data-n="${n}" aria-pressed="false">${n/12} שנים</button>`).join('')}</div>
   <div class="scroll sec"><table><thead><tr><th>שנה</th><th class="n">קרן</th><th class="n">ריבית</th><th class="n">יתרה בסוף</th></tr></thead><tbody id="lt"></tbody></table></div></div>
   <div class="res"><div class="lab">החזר חודשי (שפיצר)</div><div class="big" id="lb"></div><dl id="ld"></dl><div class="bar" id="lbar"><span></span></div><div class="note">לבן: קרן · שקוף: ריבית</div><div class="row"><button class="btn l" id="ls">שמור בתיק</button></div></div></div>`+topicHist(t);
  let o={};
  const up=()=>{const P=num($('#lp').value),r=num($('#lr').value)/1200,n=Math.max(1,Math.round(num($('#ln').value)));
    const pm=r?P*r/(1-(1+r)**-n):P/n,tot=pm*n,int=tot-P;o={P,pm,n,int,tot};
    $('#lb').textContent=ils(pm);
    $('#ld').innerHTML=`<dt>סך ריבית</dt><dd>${ils0(int)}</dd><dt>סך תשלומים</dt><dd>${ils0(tot)}</dd><dt>ריבית מתוך הכול</dt><dd>${nf.format(tot?int/tot*100:0)}%</dd>`;
    $('#lbar span').style.width=(tot?P/tot*100:100)+'%';
    let bal=P,rows=[];for(let y=1;y<=Math.ceil(n/12);y++){let pr=0,it=0;for(let k=0;k<12&&(y-1)*12+k<n;k++){const i=bal*r,p=pm-i;it+=i;pr+=p;bal-=p}rows.push(`<tr><td>${y}</td><td class="n">${ils0(pr)}</td><td class="n">${ils0(it)}</td><td class="n">${ils0(Math.max(0,bal))}</td></tr>`)}
    $('#lt').innerHTML=rows.join('');
    m.querySelectorAll('#lq button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.n===n));};
  m.querySelectorAll('#lq button').forEach(b=>b.onclick=()=>{$('#ln').value=b.dataset.n;up()});
  m.querySelectorAll('input').forEach(i=>i.oninput=up);up();
  $('#ls').onclick=()=>saveCalc(t.id,`הלוואה ${ils0(o.P)} · ${$('#lr').value}% · ${o.n} ח׳`,ils(o.pm)+' לחודש','סך ריבית '+ils0(o.int));
}

/* ---------- dates ---------- */
function dates(m,t){
  const d0=today(),d1=new Date();d1.setMonth(d1.getMonth()+3);
  const s1=d1.getFullYear()+'-'+String(d1.getMonth()+1).padStart(2,'0')+'-'+String(d1.getDate()).padStart(2,'0');
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><h2>הפרש בין תאריכים</h2><div class="fl">
   <label class="f">מתאריך<input id="da" type="date" value="${d0}"></label><label class="f">עד תאריך<input id="db" type="date" value="${s1}"></label></div>
   <label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input id="dinc" type="checkbox" style="width:22px;min-height:22px;accent-color:var(--em)"> לכלול את יום הסיום</label>
   <h2 class="sec">הוספת ימים</h2><div class="fl"><label class="f">תאריך בסיס<input id="dc" type="date" value="${d0}"></label><label class="f">ימים להוספה<input id="dn" type="number" value="30"></label>
   <label class="f">סוג<select id="dk"><option value="c">ימים קלנדריים</option><option value="w">ימי עבודה (א׳–ה׳)</option></select></label></div>
   <p class="note">ימי עבודה מחושבים כימים א׳–ה׳, ללא התחשבות בחגים.</p></div>
   <div class="res"><div class="lab">ימים בין התאריכים</div><div class="big" id="dbg"></div><dl id="dd"></dl><div class="row"><button class="btn l" id="ds">שמור בתיק</button></div></div></div>`+topicHist(t);
  let o={};
  const up=()=>{if(!$('#da').value||!$('#db').value)return;let a=pd($('#da').value),b=pd($('#db').value),sg=1;if(b<a){[a,b]=[b,a];sg=-1}
    const inc=$('#dinc').checked;const days=Math.round((b-a)/864e5)+(inc?1:0);
    let wd=0;const c=new Date(a);for(let i=0;i<days;i++){if(c.getDay()<5)wd++;c.setDate(c.getDate()+1)}
    let r=$('#dc').value?pd($('#dc').value):new Date(),n=Math.round(num($('#dn').value));
    if($('#dk').value==='c')r.setDate(r.getDate()+n);else{const st=n<0?-1:1;let k=Math.abs(n);while(k>0){r.setDate(r.getDate()+st);if(r.getDay()<5)k--}}
    o={days:days*sg,wd,r};
    $('#dbg').textContent=nf0.format(days*sg)+' ימים';
    $('#dd').innerHTML=`<dt>ימי עבודה (א׳–ה׳)</dt><dd>${wd}</dd><dt>שבועות</dt><dd>${nf.format(days/7)}</dd><dt>חודשים (בערך)</dt><dd>${nf.format(days/30.4375)}</dd><dt>תאריך אחרי הוספה</dt><dd>${esc(fd(r))}</dd>`;};
  m.querySelectorAll('input,select').forEach(i=>i.oninput=up);up();
  $('#ds').onclick=()=>saveCalc(t.id,`${$('#da').value} עד ${$('#db').value}`,o.days+' ימים',o.wd+' ימי עבודה');
}

/* ---------- custom topics ---------- */
const parseFields=txt=>txt.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{const [k,lab,def]=l.split('|').map(s=>(s||'').trim());return {k,lab:lab||k,def:def||'0'}}).filter(f=>/^[A-Za-z_]\w*$/.test(f.k));
function compile(fields,formula){const ast=Expr.parse(formula,fields.map(f=>f.k));return (...vals)=>{const env={};fields.forEach((f,i)=>env[f.k]=vals[i]);return Expr.run(ast,env)}}
function newTopic(m,edit){
  const e=edit||{name:'',desc:'',fields:'hours|שעות עבודה|160\nrate|תעריף לשעה|85\nbonus|תוספת %|10',formula:'hours*rate*(1+bonus/100)',unit:'₪',resLabel:'שכר ברוטו'};
  m.innerHTML=`<h1>${edit?'עריכת נושא':'נושא חדש'}</h1><p class="lead">הגדירו שדות ונוסחה, וקבלו מחשבון משלכם עם מגירה בדשבורד.</p>
  <div class="calc"><form class="panel" id="nf"><div class="fl"><label class="f">שם הנושא<input id="nn" required value="${esc(e.name)}" placeholder="למשל: שכר שעתי"></label><label class="f">תיאור קצר<input id="nd" value="${esc(e.desc)}"></label></div>
   <label class="f" style="margin-top:14px">שדות: שורה לכל שדה, בפורמט <span dir="ltr">משתנה|תווית|ברירת מחדל</span><textarea id="nfl" rows="5" dir="ltr">${esc(e.fields)}</textarea></label>
   <label class="f" style="margin-top:14px">נוסחה (באנגלית, לפי שמות המשתנים)<input id="nfo" dir="ltr" value="${esc(e.formula)}"></label>
   <div class="fl" style="margin-top:14px"><label class="f">כותרת התוצאה<input id="nrl" value="${esc(e.resLabel)}"></label><label class="f">יחידה<input id="nu" value="${esc(e.unit)}"></label></div>
   <p class="note">אפשר להשתמש ב- <code>+ - * / ^ ( )</code>, בתנאי <code>a&gt;b ? x : y</code> ובפונקציות <code>round min max abs sqrt pow</code>.</p>
   <div class="row"><button class="btn" type="submit">${edit?'שמירת שינויים':'יצירת הנושא'}</button><a class="btn g" href="#dashboard" style="text-decoration:none">ביטול</a></div><p class="note" id="nerr" role="alert"></p></form>
   <div class="res"><div class="lab" id="prl">תצוגה מקדימה</div><div class="big" id="pv">—</div><div class="note">התוצאה עם ערכי ברירת המחדל</div></div></div>`;
  const prev=()=>{try{const fs=parseFields($('#nfl').value);const fn=compile(fs,$('#nfo').value);const v=fn(...fs.map(f=>num(f.def)));$('#prl').textContent=$('#nrl').value||'תוצאה';$('#pv').textContent=fmtU(v,$('#nu').value);$('#nerr').textContent=''}catch(er){$('#pv').textContent='—';$('#nerr').textContent='בדקו את הנוסחה: '+er.message}};
  m.querySelectorAll('input,textarea').forEach(i=>i.oninput=prev);prev();
  $('#nf').onsubmit=async ev=>{ev.preventDefault();const fs=parseFields($('#nfl').value);
    try{compile(fs,$('#nfo').value)}catch(er){$('#nerr').textContent='לא ניתן לשמור: '+er.message;return}
    if(!fs.length){$('#nerr').textContent='צריך לפחות שדה אחד עם שם משתנה באנגלית';return}
    const key=edit?edit.key:'t'+Date.now().toString(36);
    await put({kind:'topic',key,name:$('#nn').value.trim(),desc:$('#nd').value.trim(),fields:$('#nfl').value,formula:$('#nfo').value,unit:$('#nu').value,resLabel:$('#nrl').value,ts:edit?edit.ts:Date.now()});
    location.hash='t-'+key};
}
const fmtU=(v,u)=>typeof v==='boolean'?(v?'כן':'לא'):(!isFinite(v)?'—':(u==='₪'?ils(v):nf.format(v)+(u?' '+u:'')));
function custom(m,t){
  const c=t.custom,fs=parseFields(c.fields);let fn;try{fn=compile(fs,c.formula)}catch(e){fn=()=>NaN}
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl">${fs.map(f=>`<label class="f">${esc(f.lab)}<input id="cf-${esc(f.k)}" type="number" inputmode="decimal" value="${esc(f.def)}"></label>`).join('')}</div>
   <p class="note" style="margin-top:14px">נוסחה: <code>${esc(c.formula)}</code></p><div class="row"><a class="btn g" href="#edit-${esc(c.key)}" style="text-decoration:none">עריכת הנושא</a><button class="btn g" id="cdel">מחיקת הנושא</button></div></div>
   <div class="res"><div class="lab">${esc(c.resLabel||'תוצאה')}</div><div class="big" id="cb"></div><div class="row"><button class="btn l" id="cs">שמור בתיק</button></div></div></div>`+topicHist(t);
  let v;const up=()=>{try{v=fn(...fs.map(f=>num($('#cf-'+f.k).value)))}catch(e){v=NaN}$('#cb').textContent=fmtU(v,c.unit)};
  m.querySelectorAll('input').forEach(i=>i.oninput=up);up();
  $('#cs').onclick=()=>saveCalc(t.id,fs.map(f=>f.lab+' '+$('#cf-'+f.k).value).join(' · '),fmtU(v,c.unit));
  let armed=false;$('#cdel').onclick=async()=>{if(!armed){armed=true;$('#cdel').textContent='ללחוץ שוב למחיקה';return}
    for(const x of calcs().filter(x=>x.topic===t.id))await del(x.key);await del(c.key);location.hash='dashboard'};
}

/* ---------- monthly budget (MUCARIM + SACAL) ---------- */
const AFF=[35,556,557,567,568];
const B={sacal:null,muc:null,month:'',hours:{},aff:{},sample:true};
function csv(txt){const rows=[];let r=[],f='',q=false;for(let i=0;i<txt.length;i++){const ch=txt[i];
  if(q){if(ch==='"'){if(txt[i+1]==='"'){f+='"';i++}else q=false}else f+=ch}
  else if(ch==='"')q=true;else if(ch===','){r.push(f);f=''}else if(ch==='\n'){r.push(f.replace(/\r$/,''));rows.push(r);r=[];f=''}else f+=ch}
  if(f||r.length){r.push(f);rows.push(r)}return rows.filter(x=>x.some(c=>c.trim()))}
async function readFile(file){const buf=await file.arrayBuffer();let t=new TextDecoder('utf-8').decode(buf);if(t.includes(String.fromCharCode(65533)))t=new TextDecoder('windows-1255').decode(buf);return csv(t.replace(/^﻿/,''))}
function mk(s){s=String(s||'').trim();let m;
  if(/^\d{5}(\.\d+)?$/.test(s)){const d=new Date(1899,11,30+Math.floor(+s));return String(d.getMonth()+1).padStart(2,'0')+'/'+d.getFullYear()}
  if(m=s.match(/^(\d{4})-(\d{1,2})/))return m[2].padStart(2,'0')+'/'+m[1];
  if(m=s.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})/))return m[2].padStart(2,'0')+'/'+(m[3].length===2?'20'+m[3]:m[3]);
  if(m=s.match(/^(\d{1,2})[\/.](\d{4})/))return m[1].padStart(2,'0')+'/'+m[2];return s}
const sacalRows=rows=>rows.slice(1).map(r=>({m:mk(r[10]),cls:(r[11]||'').trim(),trk:(r[12]||'').trim(),st:num(r[15]),h:num(r[16]),cost:num(r[17]),sum:num(r[20])}));
const mucRows=rows=>rows.slice(1).map(r=>({m:mk(r[1]),code:Math.round(num(r[6])),subj:(r[8]||'').trim(),units:num(r[11]),cost:num(r[13]),sum:num(r[14]),ud:(r[17]||'').trim()}));
function sampleData(){const m='11/2026';
  B.sacal=[['1001','1',22,3,1105.2],['1001','9',4,3,1105.2],['1101','1',25,3.05,1105.2],['1201','1',24,3,1105.2],['1201','9',3,3,1105.2],['1301','1',20,2.9,1105.2]].map(([cls,trk,st,h,cost])=>({m,cls,trk,st,h,cost,sum:Math.round(st*h*cost*100)/100}));
  B.muc=[[35,'קרן השתלמות לשכ״ל','אחוז',1,18420.5],[556,'שעות פרטניות עוז','שעה',42,612.3],[557,'שעות תומכות עוז','שעה',18,598.1],[567,'פרטניות נוספות','שעה',6,612.3],[568,'תומכות נוספות','שעה',4,598.1],[120,'שעות ניהול','שעה',30,640],[210,'שרתים','משרה',1.5,9100],[301,'תגבור מתמטיקה','שעה',12,580]].map(([code,subj,ud,units,cost])=>({m,code,subj,ud,units,cost,sum:Math.round(units*cost*100)/100}));
  B.month=m;B.sample=true;B.hours={};B.aff={}}
sampleData();
function budget(m,t){
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl">
   <label class="f">קובץ SACAL (שכ״ל)<input id="bs" type="file" accept=".csv,text/csv"></label>
   <label class="f">קובץ MUCARIM (מוכרים)<input id="bm" type="file" accept=".csv,text/csv"></label>
   <label class="f">חודש תחולה<select id="bmon"></select></label></div>
   <p class="note" id="bsrc"></p></div>
    <div class="res"><div class="lab">תקציב כולל לחודש <span id="bml"></span>, אחרי השינויים</div><div class="big" id="btot"></div><dl id="bdl"></dl><div class="note" id="bctl"></div><div class="row"><button class="btn l" id="bsv">שמור בתיק</button><button class="btn l" id="bcp">העתקת סיכום</button></div></div></div>
   <div class="sec"><h2>שכ״ל לפי כיתה ומסלול</h2><p class="note">שנו „שעות חדש״ לכל כיתה ומסלול שמשתנים. שורות עם שינוי מסומנות בצהוב.</p>
     <div class="scroll"><table><thead><tr><th>כיתה</th><th>מסלול</th><th class="n">תלמידים</th><th class="n">שעות</th><th class="n">שעות חדש</th><th class="n">עלות שעה</th><th class="n">לפני</th><th class="n">אחרי</th></tr></thead><tbody id="bst"></tbody><tfoot id="bsf"></tfoot></table></div></div>
   <div class="sec"><h2>מוכרים לחודש התחולה</h2><p class="note">סמנו אילו רכיבים מושפעים מהשינוי בשעות. ברירת מחדל: קודים ${AFF.join(', ')}. כדאי לאשר את הבחירה.</p>
    <div class="scroll"><table><thead><tr><th>מושפע</th><th class="n">קוד</th><th>נושא</th><th>יחידה</th><th class="n">יחידות</th><th class="n">עלות</th><th class="n">לפני</th><th class="n">הפרש</th><th class="n">אחרי</th></tr></thead><tbody id="bmt"></tbody><tfoot id="bmf"></tfoot></table></div></div>`+topicHist(t);
  const fill=()=>{const ms=[...new Set(B.sacal.map(r=>r.m).concat(B.muc.map(r=>r.m)))].filter(Boolean);
    if(!ms.includes(B.month))B.month=ms[ms.length-1]||'';
    $('#bmon').innerHTML=ms.map(x=>`<option ${x===B.month?'selected':''}>${esc(x)}</option>`).join('');
    $('#bsrc').textContent=B.sample?'מוצגים נתוני דוגמה. העלו את שני קובצי ה-CSV של משרד החינוך כדי לחשב את התקציב שלכם; הקבצים נקראים בדפדפן בלבד.':`נטענו ${B.sacal.length} שורות שכ״ל ו-${B.muc.length} שורות מוכרים. מוצגת תחולת ${B.month} בלבד, ללא רטרו.`;calc()};
  let out={};
  const calc=()=>{const S0=B.sacal.filter(r=>r.m===B.month),M0=B.muc.filter(r=>r.m===B.month);
    let h0=0,h1=0,s0=0,s1=0;
    $('#bst').innerHTML=S0.map((r,i)=>{const k=r.cls+'|'+r.trk,nh=B.hours[k]??r.h,ns=Math.round(r.st*nh*r.cost*100)/100;h0+=r.h;h1+=nh;s0+=r.sum;s1+=ns;
      return `<tr class="${nh!==r.h?'ch':''}"><td>${esc(r.cls)}</td><td>${esc(r.trk)}</td><td class="n">${nf.format(r.st)}</td><td class="n">${nf.format(r.h)}</td><td class="n"><input type="number" step="0.01" data-h="${esc(k)}" value="${esc(nh)}" aria-label="שעות חדש ${esc(r.cls)} מסלול ${esc(r.trk)}"></td><td class="n">${ils(r.cost)}</td><td class="n">${ils(r.sum)}</td><td class="n">${ils(ns)}</td></tr>`}).join('')||'<tr><td colspan="8" class="note">אין שורות שכ״ל לתחולה זו</td></tr>';
    $('#bsf').innerHTML=`<tr><td colspan="3">סה״כ</td><td class="n">${nf.format(h0)}</td><td class="n">${nf.format(h1)}</td><td></td><td class="n">${ils(s0)}</td><td class="n">${ils(s1)}</td></tr>`;
    const f=h0?h1/h0:1;let m0=0,md=0;
    $('#bmt').innerHTML=M0.map((r,i)=>{const k=r.code+'|'+i,a=B.aff[k]??AFF.includes(r.code),d=a?r.sum*(f-1):0;m0+=r.sum;md+=d;
      return `<tr class="${d?'ch':''}"><td><input type="checkbox" data-a="${esc(k)}" ${a?'checked':''} aria-label="מושפע ${esc(r.subj)}"></td><td class="n">${r.code}</td><td>${esc(r.subj)}</td><td>${esc(r.ud)}</td><td class="n">${nf.format(r.units)}</td><td class="n">${ils(r.cost)}</td><td class="n">${ils(r.sum)}</td><td class="n">${d?ils(d):'-'}</td><td class="n">${ils(r.sum+d)}</td></tr>`}).join('')||'<tr><td colspan="9" class="note">אין שורות מוכרים לתחולה זו</td></tr>';
    $('#bmf').innerHTML=`<tr><td colspan="6">סה״כ מוכרים</td><td class="n">${ils(m0)}</td><td class="n">${ils(md)}</td><td class="n">${ils(m0+md)}</td></tr>`;
    const before=m0+s0,after=m0+md+s1;out={before,after,m0,md,s0,s1,f};
    $('#bml').textContent=B.month;$('#btot').textContent=ils0(after);
    $('#bdl').innerHTML=`<dt>מוכרים</dt><dd>${ils0(m0+md)}</dd><dt>שכ״ל</dt><dd>${ils0(s1)}</dd><dt>לפני השינוי</dt><dd>${ils0(before)}</dd><dt>הפרש</dt><dd>${after-before>=0?'+':''}${ils0(after-before)}</dd><dt>מקדם שינוי שעות</dt><dd>${f.toFixed(4)}</dd>`;
    const ctl=Math.abs(B.sacal.filter(r=>r.m===B.month).reduce((a,r)=>a+r.sum,0)-s0)+Math.abs(B.muc.filter(r=>r.m===B.month).reduce((a,r)=>a+r.sum,0)-m0);
    $('#bctl').textContent=ctl<0.01?'בקרה: סכומי השורות תואמים לקבצים (הפרש 0).':'בקרה: הפרש של '+ils(ctl)+' מול הקבצים';};
  m.addEventListener('input',e=>{const h=e.target.dataset.h,a=e.target.dataset.a;if(h!=null){B.hours[h]=num(e.target.value);calc()}else if(a!=null){B.aff[a]=e.target.checked;calc()}});
  $('#bmon').onchange=e=>{B.month=e.target.value;B.hours={};B.aff={};calc()};
  const load=async(inp,kind)=>{const f=inp.files[0];if(!f)return;try{const rows=await readFile(f);
      if(B.sample){B.sacal=[];B.muc=[];B.sample=false}
      if(kind==='s')B.sacal=sacalRows(rows);else B.muc=mucRows(rows);B.hours={};B.aff={};
      const mm=f.name.match(/_(\d{1,2})_(\d{4})/);if(mm)B.month=mm[1].padStart(2,'0')+'/'+mm[2];fill();toast('הקובץ נטען')}catch(er){toast('לא ניתן לקרוא את הקובץ')}};
  $('#bs').onchange=e=>load(e.target,'s');$('#bm').onchange=e=>load(e.target,'m');
  $('#bsv').onclick=()=>saveCalc(t.id,'תקציב כולל לחודש '+B.month+(B.sample?' (דוגמה)':''),ils0(out.after),'לפני '+ils0(out.before));
  $('#bcp').onclick=async()=>{const txt=`תקציב כולל לחודש ${B.month} (ללא רטרו)\nמוכרים: לפני ${ils(out.m0)} | הפרש ${ils(out.md)} | אחרי ${ils(out.m0+out.md)}\nשכ״ל: לפני ${ils(out.s0)} | הפרש ${ils(out.s1-out.s0)} | אחרי ${ils(out.s1)}\nסה״כ: לפני ${ils(out.before)} | אחרי ${ils(out.after)}`;
    try{await navigator.clipboard.writeText(txt);toast('הסיכום הועתק')}catch(e){toast('ההעתקה נחסמה')}};
  fill();
}

/* ---------- routing ---------- */
const R={budget,vat,loan,dates};
function route(){const id=location.hash.slice(1)||'dashboard',m=$('#main');renderNav();
  if(id==='dashboard')dashboard(m);else if(id==='account')window.CNETAccount(m);else if(id==='admin')window.CNETAdmin.page(m);else if(id==='new-topic')newTopic(m);
  else if(id.startsWith('edit-')){const c=topicsCustom().find(x=>x.key===id.slice(5));c?newTopic(m,c):dashboard(m)}
  else{const t=topicById(id);if(!t)dashboard(m);else if(t.custom)custom(m,t);else R[t.id](m,t)}
  window.scrollTo(0,0)}
document.addEventListener('click',e=>{const b=e.target.closest('[data-del]');if(b)del(b.dataset.del)});



/* ---------- entry points used by auth.js ---------- */
window.CNETApp={
  async start(){S.items=[];$('#main').innerHTML='<p class="note">טוען את הנתונים שלך…</p>';
    try{S.items=await Backend.list()}catch(e){$('#main').innerHTML='<div class="empty">לא ניתן לטעון את הנתונים. רעננו את הדף.</div>';return}
    if(!this.bound){addEventListener('hashchange',()=>{if(!document.body.classList.contains('locked'))route()});this.bound=true}
    route()},
  stop(){S.items=[];$('#main').innerHTML='';$('#nav').innerHTML=''},
  route:()=>route()
};

})();
