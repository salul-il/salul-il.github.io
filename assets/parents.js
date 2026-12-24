/* parents.js: what each family is charged, what was paid and what is still open.
   Names of pupils and parents are kept in this browser only (LocalFiles note 'parents') and are never sent to the
   server. A list leaves the screen only as a file the user asks for: Excel (written in the journal, without names)
   or a file encrypted with a password. All amounts are counted in agorot. */
(function(){
"use strict";
const TYPES=['תשלומי חובה','תשלומי רשות','תל״ן','רכישת שירותים מרצון','שכר לימוד','תרומה','אחר'],HOW=['העברה בנקאית','אשראי','הוראת קבע','מזומן','שיק','אחר'];
let D=null,cur='',tab='st',open='';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8),str=(v,n)=>String(v??'').trim().slice(0,n||80);
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'),today=()=>iso(new Date());
const dmy=d=>d?d.split('-').reverse().join('/'):'';
const isDate=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const [y,m,d]=v.split('-').map(Number);return iso(new Date(y,m-1,d))===v};
const ag=v=>window.MosditPayments.agorot(v),zero=v=>/^0+(\.0+)?$/.test(String(v).replace(/[₪,\s]/g,''));
/* the same day in a later month; a day that the month does not have becomes its last day */
const later=(date,n)=>{const [y,m,d]=date.split('-').map(Number);return iso(new Date(y,m-1+n,Math.min(d,new Date(y,m+n,0).getDate())))};
const norm=s=>String(s??'').replace(/["'״׳`]/g,'').replace(/[\s\-–]+/g,' ').trim();
const classes=c=>String(c||'').split(',').map(norm).filter(Boolean);

/* ---------- counting ---------- */
/* what one pupil owes: every charge of their class, in the amount set for them if there is one, split to its months */
const LATER=new Map(),laterOnce=(d,n)=>{const k=d+'|'+n;let x=LATER.get(k);if(!x){if(LATER.size>2000)LATER.clear();LATER.set(k,x=later(d,n))}return x};
function dues(set,kid){
  const out=[];set.charges.forEach(c=>{const o=set.over[kid.id+'|'+c.id],cl=classes(c.cls);
    if(o==null&&cl.length&&!cl.includes(norm(kid.cls)))return;
    const total=o==null?c.ag:o,n=c.n||1,part=Math.floor(total/n);if(!total)return;
    for(let i=0;i<n;i++)out.push({c:c.id,date:laterOnce(c.due,i),ag:i?part:total-part*(n-1)})});
  return out.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0)}
/* A payment covers the charge it was given for, and what is left of it, or a payment without a charge, covers the
   oldest debts first. A payment dated in the future (a post-dated cheque) is not counted as paid until its date. */
/* mine: the payments of this pupil, from paysOf(set), when it is asked for many pupils */
const paysOf=set=>{const m=new Map();set.pays.forEach(p=>{const l=m.get(p.kid);l?l.push(p):m.set(p.kid,[p])});return m};
function account(set,kid,now,mine=set.pays.filter(p=>p.kid===kid.id)){
  const L=dues(set,kid).map(d=>({...d,left:d.ag,bare:d.ag})),P=mine.slice().sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0),paid=P.filter(p=>p.date<=now),wait=P.filter(p=>p.date>now);
  const cover=(list,k)=>{const rest=list.map(p=>{let a=p.ag;if(p.c)for(const d of L)if(d.c===p.c&&a){const x=Math.min(a,d[k]);d[k]-=x;a-=x}return a});
    let r=rest.reduce((s,x)=>s+x,0);for(const d of L){const x=Math.min(r,d[k]);d[k]-=x;r-=x}return r};
  const credit=cover(paid,'left');L.forEach(d=>d.bare=d.left);cover(wait,'bare');
  const sum=(l,k)=>l.reduce((s,x)=>s+x[k],0);
  return{list:L,total:sum(L,'ag'),paid:sum(paid,'ag'),open:sum(L,'left'),credit,wait:sum(wait,'ag'),late:sum(L.filter(d=>d.date<now),'bare'),due:sum(L.filter(d=>d.date<now),'ag'),dueOpen:sum(L.filter(d=>d.date<now),'left')}}
/* for the bank estimate: open amounts by date, post-dated payments on their own date, and debts that are late */
function expected(sets,now){
  const by={};let late=0,due=0,got=0;const add=(d,a)=>{if(a)by[d]=(by[d]||0)+a};
  sets.forEach(s=>{const of=paysOf(s);s.kids.forEach(k=>{const own=of.get(k.id)||[],a=account(s,k,now,own);late+=a.late;due+=a.due;got+=a.due-a.dueOpen;
    a.list.forEach(d=>{if(d.date>=now)add(d.date,d.bare)});own.forEach(p=>{if(p.date>now)add(p.date,p.ag)})})});
  return{list:Object.keys(by).sort().map(date=>({date,ag:by[date]})),late,rate:due?got/due*100:null}}

/* ---------- files ---------- */
const KCOL={full:['שם התלמיד','שם תלמיד','שם מלא','תלמיד','שם'],last:['שם משפחה','משפחה'],first:['שם פרטי','פרטי'],cls:['כיתה','כתה','שם כיתה'],parent:['שם ההורה','שם הורה','הורה','שם האב','שם האם','שם המשלם']};
const PCOL={full:KCOL.full,last:KCOL.last,first:KCOL.first,cls:KCOL.cls,amount:['סכום','סכום ששולם','סכום התשלום','שולם','סהכ'],date:['תאריך','תאריך תשלום','תאריך התשלום','תאריך פירעון','תאריך פרעון','תאריך ערך'],how:['אמצעי תשלום','אופן תשלום','סוג תשלום']};
/* rows of a sheet by its headings: null when there is no name, or a needed column is missing */
function table(rows,cols,need,H){
  for(let i=0;i<Math.min(rows.length,15);i++){const h=Array.from(rows[i],norm),c={};for(const k in cols)c[k]=H.findCol(h,cols[k]);
    if((c.full<0&&(c.last<0||c.first<0))||need.some(k=>c[k]<0))continue;
    const g=(r,k)=>c[k]>=0?str(r[c[k]]):'';
    return rows.slice(i+1).map(r=>({...Object.fromEntries(Object.keys(cols).map(k=>[k,g(r,k)])),name:c.last>=0&&c.first>=0?(g(r,'last')+' '+g(r,'first')).trim():g(r,'full')})).filter(r=>r.name&&!/^(סהכ|סך הכל)/.test(norm(r.name)))}
  return null}
const who=k=>norm(k.name)+'\n'+norm(k.cls),same=(a,b)=>who(a)===who(b);
const HE=new Intl.Collator('he'),ORDER=new Intl.Collator('he',{numeric:true});
/* the words of a name in any order, and the pupils of each such name */
const words=n=>norm(n).split(' ').sort().join(' '),named=set=>{const m=new Map();set.kids.forEach(k=>{const w=words(k.name),l=m.get(w);l?l.push(k):m.set(w,[k])});return m};
/* finds the pupil of a row. The class is needed only when two pupils have the same name. names: named(set), for many rows */
function match(set,r,names=named(set)){const L=names.get(words(r.name))||[],M=r.cls?L.filter(k=>norm(k.cls)===norm(r.cls)):L;return M.length===1?M[0]:null}
/* payments of a file. A row equal to a payment that is already here (pupil, date, amount) is not added again */
function readPays(set,rows,H){
  const add=[],bad=[],have={},names=named(set);let dup=0;const key=p=>[p.kid,p.date,p.ag].join('|');set.pays.forEach(p=>have[key(p)]=(have[key(p)]||0)+1);
  rows.forEach(r=>{const k=match(set,r,names),date=BankBook.day(r.date,H.xlDate),a=ag(r.amount);
    if(!k||!date||!a){bad.push(r.name+': '+(!k?'לא נמצא תלמיד אחד בשם ובכיתה האלה':!date?'תאריך לא ברור':'סכום לא תקין'));return}
    const p={id:uid(),kid:k.id,date,ag:a,how:HOW.includes(r.how)?r.how:'אחר',c:''};if(have[key(p)]){have[key(p)]--;dup++;return}add.push(p)});
  return{add,bad,dup}}
/* a saved file is input like any other: only known fields come in */
function load(o){if(!o||o.kind!=='parents'||!Array.isArray(o.sets))throw new Error('format');const int=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  return o.sets.map(s=>{const kids=(s.kids||[]).map(k=>({id:str(k.id,40),name:str(k.name),cls:str(k.cls,20),parent:str(k.parent)})).filter(k=>k.id&&k.name),K=new Set(kids.map(k=>k.id));
    const charges=(s.charges||[]).filter(c=>str(c.id)&&int(c.ag)&&isDate(c.due)).map(c=>({id:str(c.id,40),name:str(c.name),type:TYPES.includes(c.type)?c.type:'אחר',ag:c.ag,due:c.due,n:Math.min(12,Math.max(1,int(c.n)||1)),cls:str(c.cls,200),...(MosditFeeCaps.part(c.item)?{item:c.item}:{})})),C=new Set(charges.map(c=>c.id));
    const over={};Object.entries(s.over||{}).forEach(([k,v])=>{const [a,b]=k.split('|');if(K.has(a)&&C.has(b)&&int(v)!=null)over[k]=v});
    return{id:str(s.id,40)||uid(),...MosditScope.kept(s),name:str(s.name),year:str(s.year,20),kids,charges,over,pays:(s.pays||[]).filter(p=>K.has(p.kid)&&int(p.ag)&&isDate(p.date)).map(p=>({id:uid(),kid:p.kid,date:p.date,ag:p.ag,how:HOW.includes(p.how)?p.how:'אחר',c:C.has(p.c)?p.c:''}))}})}

/* ---------- screen ---------- */
const TABS=[['st','מצב הגבייה'],['kids','תלמידים'],['ch','חיובים'],['pay','תשלומים'],['file','קובץ מוצפן']];
/* gen: a sign-out while the browser is still reading drops what was read, so it never reaches the next user */
let gen=0;
const data=async id=>{if(!D){const g=gen,L=window.LocalFiles,d=L&&L.available()?await L.getNote(id,'parents'):null;if(g!==gen)return [];if(!D)D=Array.isArray(d)?d:[]}return D};
async function parents(m,t,H){
  const {esc,ils,toast,topicHead,readFile}=H,L=window.LocalFiles,money=a=>ils(a/100);let id=null,timer=0,edit=null,only='',cls='';
  m.innerHTML=topicHead(t)+'<div id="pp"><p class="note">טוען…</p></div>';
  const g=gen;try{id=await Backend.uid();if(g===gen)await data(id)}catch(e){if(g===gen){D=D||[];id=null}}
  if(g!==gen||!m.isConnected)return;
  let all=D;const store=()=>{clearTimeout(timer);const x=all;timer=setTimeout(()=>{if(id&&D===x)L.setNote(id,'parents',x).catch(()=>toast('השמירה בדפדפן נכשלה, והשינוי האחרון לא נשמר. ייתכן שאין מספיק מקום במכשיר'))},300)};
  const S=()=>all.find(s=>s.id===cur),box=()=>m.querySelector('#pb');
  /* the question before a deletion is asked by app.js (data-ask) */
  const drop=(b,fn)=>{b.onclick=()=>{fn();store();draw()}};
  const opt=(l,v)=>l.map(x=>`<option ${x===v?'selected':''}>${esc(x)}</option>`).join(''),clsOf=s=>[...new Set(s.kids.map(k=>k.cls).filter(Boolean))].sort(ORDER.compare);
  const kidOpts=(s,v)=>s.kids.slice().sort((a,b)=>HE.compare(a.name,b.name)).map(k=>`<option value="${esc(k.id)}" ${k.id===v?'selected':''}>${esc(k.name)}${k.cls?' · '+esc(k.cls):''}</option>`).join('');

  function draw(){const list=all.filter(MosditScope.mine),s=list.find(x=>x.id===cur)||list[0],free=all.map(x=>({x,name:x.name+' · '+x.year}));cur=s?s.id:'';
    m.querySelector('#pp').innerHTML=`<form class="panel" id="pn" novalidate><div class="fl">${s?`<label class="f">רשימה<select id="pc">${list.map(x=>`<option value="${esc(x.id)}" ${x.id===cur?'selected':''}>${esc(x.name)} · ${esc(x.year)}</option>`).join('')}</select></label>`:''}<label class="f">מוסד<input id="pi" maxlength="80" list="pil" autocomplete="off" value="${s?'':esc(MosditScope.instName())}"><datalist id="pil">${MosditScope.names().map(n=>`<option value="${esc(n)}">`).join('')}</datalist></label><label class="f">שנת לימודים<input id="py" maxlength="20" placeholder="תשפ״ז"></label><button class="btn" type="submit" style="align-self:end">רשימה חדשה</button></div>
      <p class="note">${id?'השמות, החיובים והתשלומים נשמרים רק בדפדפן הזה במכשיר הזה, ולא נשלחים לשרת. ניקוי נתוני הגלישה מוחק אותם, ולכן כדאי לשמור מדי פעם קובץ מוצפן.':'הדפדפן לא מאפשר שמירה. הנתונים יימחקו בסגירת הדף.'} לא להזין מספרי זהות, כרטיסי אשראי או פרטי בנק.</p>${s?MosditScope.ownLine(s.id,s.name,s):''}</form>${MosditScope.loose(free,['רשימה אחת','רשימות','מוצגת'])}
      ${s?'':`<div class="empty sec">עוד אין רשימה. כותבים למעלה את שם המוסד ואת שנת הלימודים, ולוחצים „רשימה חדשה”. אחר כך מוסיפים תלמידים, חיובים ותשלומים.</div><div class="row"><button class="btn g" type="button" id="pf0">פתיחת קובץ מוצפן</button></div><div id="pb"></div>`}
      ${s?`<div class="seg btabs sec" role="group" aria-label="חלקי המסך">${TABS.map(([k,n])=>`<button type="button" data-qt="${k}" aria-pressed="${k===tab}">${esc(n)}</button>`).join('')}</div><div id="pb"></div>`:''}`;
    MosditScope.take(m,free,()=>{store();draw()});MosditScope.own(m.querySelector('#pp'),()=>s,()=>{store();draw()});
    m.querySelector('#pn').onsubmit=e=>{e.preventDefault();const name=str(m.querySelector('#pi').value),year=str(m.querySelector('#py').value,20);if(!name||!year)return toast('צריך שם מוסד ושנת לימודים');if(all.some(x=>x.name===name&&x.year===year&&(MosditScope.mine(x)||!MosditScope.bodyOf(x))))return toast('כבר יש רשימה למוסד ולשנה האלה');
      cur=uid();all.push({id:cur,...MosditScope.mark(),name,year,kids:[],charges:[],over:{},pays:[]});tab='kids';open='';store();draw()};
    if(!s){m.querySelector('#pf0').onclick=()=>file(box());return}
    m.querySelector('#pc').onchange=e=>{cur=e.target.value;open='';edit=null;cls='';draw()};
    m.querySelectorAll('[data-qt]').forEach(b=>b.onclick=()=>{tab=b.dataset.qt;edit=null;draw()});
    ({st,kids,ch,pay,file})[tab](box(),s)}

  /* ---- status ---- */
  function st(b,s){const now=today(),of=paysOf(s),A=s.kids.map(k=>({k,a:account(s,k,now,of.get(k.id)||[])})),sum=k=>A.reduce((x,o)=>x+o.a[k],0),$=q=>b.querySelector(q);
    if(!s.kids.length||!s.charges.length){b.innerHTML=`<div class="empty sec">${s.kids.length?'עוד אין חיובים. מוסיפים אותם בלשונית „חיובים”.':'עוד אין תלמידים. מוסיפים אותם בלשונית „תלמידים”.'}</div>`;return}
    const due=sum('due'),CL=clsOf(s);if(!CL.includes(cls))cls='';
    b.innerHTML=`<div class="calc sec"><div class="panel"><div class="fl"><label class="f">כיתה<select id="sc"><option value="">כל הכיתות</option>${opt(CL,cls)}</select></label><label class="f">להציג<select id="so"><option value="">את כולם</option><option value="open" ${only==='open'?'selected':''}>רק עם יתרה פתוחה</option><option value="late" ${only==='late'?'selected':''}>רק עם איחור</option></select></label></div>
       <div class="row"><button class="btn g" type="button" id="sx">הורדה לאקסל</button><button class="btn g" type="button" id="slt">מכתבי יתרה להדפסה</button></div><p id="sxm" role="status"></p>
       <p class="note">איחור הוא סכום שמועדו עבר ואין לו תשלום, גם לא שיק דחוי. אסור לפגוע בתלמיד בגלל חוב של הוריו, למשל בתעודה, במבחן או בפעילות (<a href="https://www.kolzchut.org.il/he/איסור_פגיעה_בתלמיד_בשל_אי_תשלום_כספים_על-ידי_הוריו" target="_blank" rel="noopener">כל זכות</a>). ההשוואה לסכומים המרביים של משרד החינוך נמצאת בלשונית „חיובים”.</p></div>
      <div class="res"><div class="lab">יתרה פתוחה</div><div class="big">${money(sum('open'))}</div><dl><dt>סך החיובים</dt><dd>${money(sum('total'))}</dd><dt>שולם</dt><dd>${money(sum('paid'))}</dd><dt>שיקים ותשלומים עתידיים</dt><dd>${money(sum('wait'))}</dd><dt>באיחור</dt><dd>${money(sum('late'))}</dd><dt>שולם ממה שהגיע מועדו</dt><dd>${due?H.nf0.format((due-sum('dueOpen'))/due*100)+'%':'—'}</dd>${sum('credit')?`<dt>שולם מעבר לחיוב</dt><dd>${money(sum('credit'))}</dd>`:''}</dl></div></div>
      <div class="sec" id="sk"></div><div class="sec" id="stt"></div>
      <div class="sec"><h2>לפי חיוב</h2><div class="scroll"><table><thead><tr><th>חיוב</th><th>סוג</th><th class="n">תלמידים</th><th class="n">סך החיוב</th><th class="n">פתוח</th></tr></thead><tbody>${s.charges.map(c=>{const R=A.map(o=>o.a.list.filter(d=>d.c===c.id)).filter(l=>l.length),f=R.flat();return `<tr><td>${esc(c.name)}</td><td>${esc(c.type)}</td><td class="n">${R.length}</td><td class="n">${money(f.reduce((x,d)=>x+d.ag,0))}</td><td class="n">${money(f.reduce((x,d)=>x+d.left,0))}</td></tr>`}).join('')}</tbody></table></div></div>`;
    const shown=()=>A.filter(o=>(!cls||o.k.cls===cls)&&(!only||o.a[only]>0)).sort((x,y)=>ORDER.compare(x.k.cls,y.k.cls)||HE.compare(x.k.name,y.k.name));
    const rows=()=>{const R=shown();$('#stt').innerHTML=`<h2>לפי תלמיד <small class="note">${R.length}</small></h2>`+(R.length?`<div class="scroll"><table><thead><tr><th>תלמיד</th><th>כיתה</th><th class="n">חיוב</th><th class="n">שולם</th><th class="n">עתידי</th><th class="n">פתוח</th><th class="n">באיחור</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${R.map(({k,a})=>`<tr class="${a.late?'ch':''}"><td>${esc(k.name)}</td><td>${esc(k.cls)}</td><td class="n">${money(a.total)}</td><td class="n">${money(a.paid)}</td><td class="n">${a.wait?money(a.wait):''}</td><td class="n">${a.credit?'זכות '+money(a.credit):money(a.open)}</td><td class="n">${a.late?money(a.late):''}</td><td><button class="btn g" type="button" data-k="${esc(k.id)}" aria-label="פירוט: ${esc(k.name)}">פירוט</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">אין תלמידים שמתאימים לסינון.</div>');
      b.querySelectorAll('[data-k]').forEach(x=>x.onclick=()=>{open=x.dataset.k;card();const h=$('#sk h2');h.scrollIntoView({block:'center'});h.focus({preventScroll:true})})};
    /* one pupil: the amount of each charge can be changed, 0 cancels it for them */
    const card=()=>{const k=s.kids.find(x=>x.id===open);if(!k){$('#sk').innerHTML='';return}const a=account(s,k,now),P=s.pays.filter(p=>p.kid===k.id).sort((x,y)=>x.date<y.date?-1:1);
      $('#sk').innerHTML=`<div class="panel"><h2 tabindex="-1">${esc(k.name)} <small class="note">${esc([k.cls,k.parent].filter(Boolean).join(' · '))}</small></h2><div class="scroll"><table><thead><tr><th>חיוב</th><th>הסכום הרגיל</th><th>הסכום לתלמיד הזה</th><th class="n">פתוח</th></tr></thead><tbody>${s.charges.map(c=>{const o=s.over[k.id+'|'+c.id],mine=a.list.filter(d=>d.c===c.id),cl=classes(c.cls),on=!cl.length||cl.includes(norm(k.cls));return `<tr><td>${esc(c.name)}</td><td>${on?money(c.ag):'לא לכיתה הזו'}</td><td><input data-o="${esc(c.id)}" inputmode="decimal" dir="ltr" maxlength="12" value="${o==null?'':o/100}" placeholder="${on?c.ag/100:'—'}" aria-label="סכום ${esc(c.name)} לתלמיד הזה"></td><td class="n">${money(mine.reduce((x,d)=>x+d.left,0))}</td></tr>`}).join('')}</tbody></table></div>
        <p class="note">הנחה או מלגה: כותבים את הסכום אחרי ההנחה. 0 מבטל את החיוב לתלמיד, וריק מחזיר לסכום הרגיל.</p>${P.length?`<ul class="vlist">${P.map(p=>`<li>${dmy(p.date)}: ${money(p.ag)}, ${esc(p.how)}${p.date>now?' (עתידי)':''}</li>`).join('')}</ul>`:'<p class="note">עוד לא נרשמו תשלומים.</p>'}<div class="row"><button class="btn g" type="button" id="skl">מכתב יתרה להדפסה</button><button class="btn g" type="button" id="skc">סגירה</button></div></div>`;
      $('#skc').onclick=()=>{const was=b.querySelector(`[data-k="${CSS.escape(open)}"]`);open='';card();if(was)was.focus()};$('#skl').onclick=()=>letters(s,[k]);
      b.querySelectorAll('[data-o]').forEach(x=>x.onchange=()=>{const v=x.value.trim(),key=k.id+'|'+x.dataset.o,n=zero(v)?0:ag(v);if(v&&Number.isNaN(n))return toast('סכום לא תקין');if(v)s.over[key]=n;else delete s.over[key];store();draw()})};
    $('#slt').onclick=()=>{const L=shown().filter(o=>o.a.open>0);if(!L.length){$('#sxm').textContent='אין ברשימה המוצגת תלמידים עם יתרה פתוחה.';return}letters(s,L.map(o=>o.k))};
    $('#sc').onchange=e=>{cls=e.target.value;rows()};$('#so').onchange=e=>{only=e.target.value;rows()};
    $('#sx').onclick=async()=>{const R=shown(),x=$('#sxm');if(!R.length){x.textContent='אין מה להוריד.';return}
      const f=v=>v/100;if(!await MosditExport.file({what:'תשלומי הורים, מצב הגבייה',name:`תשלומי הורים ${now}.xlsx`,count:R.length,table:[['תלמיד','כיתה','הורה','סך החיוב','שולם','עתידי','פתוח','באיחור','שולם מעבר לחיוב'],...R.map(({k,a})=>[k.name,k.cls,k.parent,f(a.total),f(a.paid),f(a.wait),f(a.open),f(a.late),f(a.credit)]),['סה״כ','','',...['total','paid','wait','open','late','credit'].map(k=>f(R.reduce((x,o)=>x+o.a[k],0)))]]})){x.textContent='הקובץ לא ירד.';return}x.textContent=`הקובץ ירד, ${R.length} תלמידים. הוא לא מוצפן ויש בו שמות, אז שומרים אותו במקום מוגן.`};
    rows();card()}

  /* ---- letters: what is open, for one family on each page ---- */
  function letters(s,L){const now=today(),C=Object.fromEntries(s.charges.map(c=>[c.id,c]));
    const page=k=>{const a=account(s,k,now),R=s.charges.map(c=>({c,l:a.list.filter(d=>d.c===c.id)})).filter(x=>x.l.length),left=l=>l.reduce((x,d)=>x+d.left,0),opt=R.some(x=>x.c.type==='תשלומי רשות'||x.c.type==='רכישת שירותים מרצון');
      return `<h2>יתרת תשלומי הורים, ${esc(s.year)}</h2><p>אל ${k.parent?esc(k.parent)+', ':''}הורי ${esc(k.name)}${k.cls?', כיתה '+esc(k.cls):''}</p><p>שלום רב,</p><p>${a.open?`לפי הרישום שלנו, היתרה הפתוחה היא <b>${money(a.open)}</b>.${a.late&&a.late<a.open?` מתוכה הגיע המועד של ${money(a.late)}.`:''}`:a.credit?`אין יתרה פתוחה. שולמו ${money(a.credit)} מעבר לחיוב.`:'אין יתרה פתוחה.'}</p>
        <div class="scroll"><table><thead><tr><th>חיוב</th><th>סוג</th><th class="n">סכום</th><th class="n">עוד לא שולם</th><th>מועד התשלום הבא</th></tr></thead><tbody>${R.map(({c,l})=>{const o=l.find(d=>d.left);return `<tr><td>${esc(c.name)}</td><td>${esc(c.type)}</td><td class="n">${money(l.reduce((x,d)=>x+d.ag,0))}</td><td class="n">${money(left(l))}</td><td>${o?dmy(o.date):'—'}</td></tr>`}).join('')}</tbody><tfoot><tr><td colspan="2">סה״כ</td><td class="n">${money(a.total)}</td><td class="n">${money(a.open)}</td><td></td></tr></tfoot></table></div>
        <p>שולם עד היום: ${money(a.paid)}.${a.wait?` יש אצלנו גם תשלומים עתידיים, כמו שיקים דחויים, בסך ${money(a.wait)}, והם עוד לא ירדו מהיתרה.`:''}</p>${opt?'<p>תשלומי רשות ורכישת שירותים מרצון הם לבחירת ההורים. מי שבחר שילדו לא ישתתף בשירות מסוים, לא משלם עליו, ומתבקש להודיע לנו.</p>':''}
        <p>אם שילמתם והתשלום לא מופיע כאן, או אם יש קושי לשלם, נשמח שתפנו אלינו. המכתב הזה אינו קבלה.</p>`};
    MosditLetters.open(m.querySelector('#pp'),{title:'מכתבי יתרה להורים',what:'מכתבי יתרה להורים',inst:s.name,count:L.length,page:()=>L.map(page),back:draw},H)}

  /* ---- the maximum amounts ---- */
  function limits(s){const F=MosditFeeCaps,r=F.check(s),src=`<p class="note">מקור: ${F.cite()}. נבדק ב-${F.CHECKED}. אלה סכומים מרביים לתלמיד לשנה, ולא סכומים שמותר לגבות בלי אישור: גובים רק אחרי אישור חוזר התשלומים של המוסד. לא נבדקים כאן: שכר לימוד, תרומה, „אחר”, סמינרים, שבתות, תוספות של מוסד תורני או ייחודי מלבד תל״ן, ופטורים. לסל התרבות ולהשאלת ספרים יש בהודעה הערות על הפחתה ועל מועד הגבייה, ולכן בודקים אותם מולה.</p>`;
    if(!s.charges.length)return '';
    if(r.year===false)return `<div class="panel sec"><h2>השוואה לסכומים המרביים</h2><p class="note">הסכומים שבמערכת הם של ${esc(MosditCohort.HEB[F.YEAR])}, ולכן הרשימה של ${esc(s.year)} לא נבדקה.</p></div>`;
    const bad=r.rows.filter(x=>x.level!=='ok'),P={ok:['on','בתוך הסכום'],appr:['st-pending','דורש אישור ועדה'],over:['st-blocked','מעל הסכום המרבי']};
    const tb=L=>`<div class="scroll"><table><thead><tr><th>שכבה</th><th>מה נבדק</th><th class="n">החיוב הגבוה לתלמיד</th><th class="n">מרבי</th><th>מצב</th></tr></thead><tbody>${L.map(x=>`<tr><td>${F.NAMES[x.g]}</td><td>${esc(x.name)}</td><td class="n">${money(x.got)}</td><td class="n">${money(x.cap)}</td><td><span class="pill ${P[x.level][0]}">${P[x.level][1]}</span>${s.kids.length&&x.over?` <small>${x.over===1?'תלמיד אחד':x.over+' תלמידים'}</small>`:''}${x.note?`<br><small class="note">${esc(x.note)}</small>`:''}</td></tr>`).join('')}</tbody></table></div>`;
    return `<div class="panel sec" id="clim"><h2>השוואה לסכומים המרביים</h2><p role="status">${r.none?'אין חיובים מהסוגים שיש להם סכום מרבי.':bad.length?`<b>${bad.length===1?'נמצא סכום אחד':'נמצאו '+bad.length+' סכומים'} מעל הסכום המרבי של משרד החינוך.</b>`:'כל הסכומים שנבדקו בתוך הסכום המרבי.'}</p>${bad.length?tb(bad):''}${r.rows.length>bad.length?`<details><summary>כל מה שנבדק ונמצא תקין</summary>${tb(r.rows.filter(x=>x.level==='ok'))}</details>`:''}${r.unknown.length?`<p class="note">לא נבדקו, כי לא ברור באיזו שכבה הן: ${r.unknown.slice(0,8).map(esc).join(', ')}.</p>`:''}${src}</div>`}

  /* ---- pupils ---- */
  function kids(b,s){const $=q=>b.querySelector(q),e=edit||{};
    b.innerHTML=`<form class="panel sec" id="kf" novalidate><h2>${edit?'עריכת תלמיד':'תלמיד חדש'}</h2><div class="fl"><label class="f">שם<input id="kn" maxlength="80" value="${esc(e.name||'')}"></label><label class="f">כיתה<input id="kc" maxlength="20" value="${esc(e.cls||'')}"></label><label class="f">שם ההורה (לא חובה)<input id="kp" maxlength="80" value="${esc(e.parent||'')}"></label></div><div class="row"><button class="btn" type="submit">${edit?'שמירת השינוי':'הוספה'}</button>${edit?'<button class="btn g" type="button" id="kx">ביטול</button>':''}</div></form>
     <div class="sec panel"><h2>קליטה מאקסל או CSV</h2><label class="f">קובץ<input id="ki" type="file" accept=".xlsx,.xls,.csv"></label><p class="note">נקלטים רק שם, כיתה ושם ההורה. שאר העמודות בקובץ, כמו מספר זהות וכתובת, לא נקלטות. תלמיד שכבר ברשימה לא נוסף שוב.</p><p id="km" role="status"></p></div>
     <div class="sec"><h2>הרשימה <small class="note">${s.kids.length} תלמידים</small></h2>${s.kids.length?`<div class="scroll"><table><thead><tr><th>שם</th><th>כיתה</th><th>הורה</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${s.kids.map(k=>`<tr><td>${esc(k.name)}</td><td>${esc(k.cls)}</td><td>${esc(k.parent)}</td><td><button class="btn g" type="button" data-e="${esc(k.id)}">עריכה</button> <button class="btn g" type="button" data-x="${esc(k.id)}" data-ask="${esc(k.name)}">מחיקה</button></td></tr>`).join('')}</tbody></table></div><p class="note">מחיקת תלמיד מוחקת גם את התשלומים שלו.</p>`:'<div class="empty">עוד אין תלמידים.</div>'}</div>
     <div class="row"><button class="btn g" type="button" id="kall" data-ask="הרשימה כולה, עם החיובים והתשלומים">מחיקת הרשימה כולה, עם החיובים והתשלומים</button></div>`;
    $('#kf').onsubmit=ev=>{ev.preventDefault();const k={id:edit?edit.id:uid(),name:str($('#kn').value),cls:str($('#kc').value,20),parent:str($('#kp').value)};if(!k.name)return toast('צריך שם');if(s.kids.some(x=>x.id!==k.id&&same(x,k)))return toast('כבר יש תלמיד בשם הזה בכיתה הזו');
      if(edit)s.kids[s.kids.findIndex(x=>x.id===k.id)]=k;else s.kids.push(k);edit=null;store();draw()};
    if($('#kx'))$('#kx').onclick=()=>{edit=null;draw()};
    b.querySelectorAll('[data-e]').forEach(x=>x.onclick=()=>{edit=s.kids.find(k=>k.id===x.dataset.e);draw();m.querySelector('#kn').focus()});
    b.querySelectorAll('[data-x]').forEach(x=>drop(x,()=>{const k=x.dataset.x;s.kids=s.kids.filter(y=>y.id!==k);s.pays=s.pays.filter(p=>p.kid!==k);Object.keys(s.over).forEach(o=>{if(o.startsWith(k+'|'))delete s.over[o]});edit=null}));
    drop($('#kall'),()=>{all.splice(all.indexOf(s),1);cur='';open=''});
    $('#ki').onchange=async ev=>{const f=ev.target.files[0];if(!f)return;let r;try{r=table(await readFile(f,1e4),KCOL,[],H)}catch(er){$('#km').textContent=er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.';return}
      if(!m.isConnected||S()!==s)return;if(!r){$('#km').textContent='לא נמצאה בקובץ עמודה של שם התלמיד (או שם משפחה ושם פרטי). בדקו שבשורה הראשונה יש כותרות.';return}
      let n=0;const have=new Set(s.kids.map(who));r.forEach(x=>{const k={id:uid(),name:str(x.name),cls:str(x.cls,20),parent:str(x.parent)};if(!have.has(who(k))){have.add(who(k));s.kids.push(k);n++}});
      store();if(tab!=='kids')return;draw();m.querySelector('#km').textContent=`נוספו ${n} תלמידים. ${r.length-n} כבר היו ברשימה.`}}

  /* ---- charges ---- */
  function ch(b,s){const $=q=>b.querySelector(q),e=edit||{type:'תשלומי רשות',n:1},known=clsOf(s);
    b.innerHTML=`<form class="panel sec" id="cf" novalidate><h2>${edit?'עריכת חיוב':'חיוב חדש'}</h2><div class="fl"><label class="f">שם החיוב<input id="cn" maxlength="80" value="${esc(e.name||'')}" placeholder="למשל: טיול שנתי"></label><label class="f">סוג<select id="ct">${opt(TYPES,e.type)}</select></label><label class="f">רכיב (לא חובה)<select id="ci"></select></label><label class="f">סכום לתלמיד (₪)<input id="ca" inputmode="decimal" dir="ltr" maxlength="12" value="${e.ag?e.ag/100:''}"></label><label class="f">לתשלום עד<input id="cd" type="date" value="${esc(e.due||'')}"></label><label class="f">מספר תשלומים חודשיים (1 עד 12)<input id="cc" inputmode="numeric" dir="ltr" maxlength="2" value="${e.n}"></label><label class="f">כיתות, עם פסיק ביניהן (ריק: כולן)<input id="cl" maxlength="200" value="${esc(e.cls||'')}" placeholder="${esc(known.slice(0,2).join(', '))}"></label></div>
      <p id="cm" role="status"></p><div class="row"><button class="btn" type="submit">${edit?'שמירת השינוי':'הוספה'}</button>${edit?'<button class="btn g" type="button" id="cx">ביטול</button>':''}</div><p class="note">כשבוחרים רכיב, נבדק גם הסכום המרבי שלו, ולא רק הסכום הכולל. לתל״ן יש <a href="#tln">מחשבון הסכום המרבי</a>.</p></form>${limits(s)}
     <div class="sec">${s.charges.length?`<div class="scroll"><table><thead><tr><th>חיוב</th><th>סוג</th><th class="n">סכום</th><th>מועד</th><th>כיתות</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${s.charges.map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.type)}</td><td class="n">${money(c.ag)}</td><td>${dmy(c.due)}${c.n>1?`, ${c.n} תשלומים, אחרון ב-${dmy(later(c.due,c.n-1))}`:''}</td><td>${esc(c.cls||'כולן')}</td><td><button class="btn g" type="button" data-e="${esc(c.id)}">עריכה</button> <button class="btn g" type="button" data-x="${esc(c.id)}" data-ask="${esc(c.name)}">מחיקה</button></td></tr>`).join('')}</tbody></table></div><p class="note">כשמוחקים חיוב, תשלום שנרשם עבורו נשאר ומכסה חיובים אחרים של התלמיד.</p>`:'<div class="empty">עוד אין חיובים.</div>'}</div>`;
    const items=v=>{const L=Object.entries(MosditFeeCaps.ITEMS).filter(([,x])=>MosditFeeCaps.TYPES[x[0]]===$('#ct').value);$('#ci').innerHTML='<option value="">כללי</option>'+L.map(([k,x])=>`<option value="${k}" ${k===v?'selected':''}>${x[1]}</option>`).join('');$('#ci').disabled=!L.length};items(e.item);$('#ct').onchange=()=>items('');
    $('#cf').onsubmit=ev=>{ev.preventDefault();const say=x=>{$('#cm').textContent=x},c={id:edit?edit.id:uid(),name:str($('#cn').value),type:$('#ct').value,ag:ag($('#ca').value),due:$('#cd').value,n:+$('#cc').value.trim(),cls:str($('#cl').value,200),...($('#ci').value?{item:$('#ci').value}:{})};
      if(!c.name)return say('צריך שם לחיוב.');if(!c.ag)return say('הסכום צריך להיות גדול מאפס.');if(!isDate(c.due))return say('צריך תאריך לתשלום.');if(!Number.isInteger(c.n)||c.n<1||c.n>12)return say('מספר התשלומים: 1 עד 12.');
      const un=classes(c.cls).filter(x=>!known.some(y=>norm(y)===x));if(un.length&&known.length)return say(`אין ברשימה תלמידים בכיתות: ${un.join(', ')}. הכיתות שיש: ${known.join(', ')}.`);
      if(edit)s.charges[s.charges.findIndex(x=>x.id===c.id)]=c;else s.charges.push(c);edit=null;store();draw()};
    if($('#cx'))$('#cx').onclick=()=>{edit=null;draw()};
    b.querySelectorAll('[data-e]').forEach(x=>x.onclick=()=>{edit=s.charges.find(c=>c.id===x.dataset.e);draw();m.querySelector('#cn').focus()});
    b.querySelectorAll('[data-x]').forEach(x=>drop(x,()=>{const c=x.dataset.x;s.charges=s.charges.filter(y=>y.id!==c);s.pays.forEach(p=>{if(p.c===c)p.c=''});Object.keys(s.over).forEach(o=>{if(o.endsWith('|'+c))delete s.over[o]});edit=null}))}

  /* ---- payments ---- */
  function pay(b,s){const $=q=>b.querySelector(q),now=today(),name=Object.fromEntries(s.kids.map(k=>[k.id,k])),cn=Object.fromEntries(s.charges.map(c=>[c.id,c.name])),P=s.pays.slice().sort((x,y)=>x.date<y.date?1:-1);
    b.innerHTML=`<form class="panel sec" id="yf" novalidate><h2>תשלום חדש</h2><div class="fl"><label class="f">תלמיד<select id="yk">${kidOpts(s,open)||'<option value="">עוד אין תלמידים</option>'}</select></label><label class="f">סכום (₪)<input id="ya" inputmode="decimal" dir="ltr" maxlength="12"></label><label class="f">תאריך (בשיק דחוי: מועד הפירעון)<input id="yd" type="date" value="${now}"></label><label class="f">אמצעי תשלום<select id="yh">${opt(HOW)}</select></label><label class="f">עבור<select id="yc"><option value="">החוב הישן ביותר קודם</option>${s.charges.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label></div><p id="ym" role="status"></p><div class="row"><button class="btn" type="submit">הוספה</button></div></form>
     <div class="sec panel"><h2>קליטת תשלומים מאקסל או CSV</h2><label class="f">קובץ<input id="yi" type="file" accept=".xlsx,.xls,.csv"></label><p class="note">צריך עמודות: שם התלמיד, סכום ותאריך. כיתה דרושה רק כשיש שני תלמידים באותו שם. שורה שכבר נרשמה (אותו תלמיד, תאריך וסכום) לא נקלטת שוב.</p><div id="yr" role="status"></div></div>
     <div class="sec"><h2>תשלומים שנרשמו <small class="note">${P.length}</small></h2>${P.length?`<div class="scroll"><table><thead><tr><th>תאריך</th><th>תלמיד</th><th class="n">סכום</th><th>אמצעי</th><th>עבור</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${P.slice(0,300).map(p=>`<tr><td>${dmy(p.date)}${p.date>now?' (עתידי)':''}</td><td>${esc(name[p.kid].name)}</td><td class="n">${money(p.ag)}</td><td>${esc(p.how)}</td><td>${esc(cn[p.c]||'')}</td><td><button class="btn g" type="button" data-x="${esc(p.id)}" data-ask="התשלום של ${esc(name[p.kid].name)}, ${money(p.ag)}">מחיקה</button></td></tr>`).join('')}</tbody></table></div>${P.length>300?'<p class="note">מוצגים 300 האחרונים.</p>':''}<p class="note">שיק שחזר: מוחקים את התשלום, והחוב נפתח מחדש.</p>`:'<div class="empty">עוד לא נרשמו תשלומים.</div>'}</div>`;
    $('#yf').onsubmit=ev=>{ev.preventDefault();const p={id:uid(),kid:$('#yk').value,date:$('#yd').value,ag:ag($('#ya').value),how:$('#yh').value,c:$('#yc').value},say=x=>{$('#ym').textContent=x};if(!p.kid)return say('קודם מוסיפים תלמידים.');if(!p.ag)return say('הסכום צריך להיות גדול מאפס.');if(!isDate(p.date))return say('צריך תאריך.');
      s.pays.push(p);open=p.kid;store();draw();toast('התשלום נרשם')};
    b.querySelectorAll('[data-x]').forEach(x=>drop(x,()=>{s.pays=s.pays.filter(p=>p.id!==x.dataset.x)}));
    $('#yi').onchange=async ev=>{const f=ev.target.files[0],o=$('#yr');if(!f)return;let r;try{r=table(await readFile(f,2e4),PCOL,['amount','date'],H)}catch(er){o.textContent=er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.';return}
      if(!m.isConnected||S()!==s||tab!=='pay')return;if(!r){o.textContent='לא נמצאו בקובץ עמודות של שם התלמיד, סכום ותאריך. בדקו שבשורה הראשונה יש כותרות.';return}
      const R=readPays(s,r,H);o.innerHTML=`<p>${R.add.length} תשלומים חדשים, סה״כ ${money(R.add.reduce((x,p)=>x+p.ag,0))}. ${R.dup} כבר רשומים. ${R.bad.length} לא ייקלטו.</p>${R.bad.length?`<ul class="vlist">${R.bad.slice(0,30).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}<div class="row"><button class="btn" type="button" id="yy" ${R.add.length?'':'disabled'}>קליטת ${R.add.length} תשלומים</button></div>`;
      o.querySelector('#yy').onclick=()=>{s.pays.push(...R.add);store();draw();toast('התשלומים נקלטו')}}}

  /* ---- encrypted copy ---- */
  function file(b){const $=q=>b.querySelector(q);
    b.innerHTML=`<div class="panel sec"><h2>שמירה ופתיחה של קובץ מוצפן</h2><p class="note">הקובץ כולל את כל הרשימות של כל המוסדות, ומוצפן בסיסמה שתבחרו. בלי הסיסמה אי אפשר לפתוח אותו, גם לא אנחנו.</p><div class="fl"><label class="f">סיסמה לקובץ (לפחות 10 תווים)<input id="fp" type="password" autocomplete="new-password" dir="ltr"></label><label class="f">הסיסמה שוב, לשמירה<input id="fp2" type="password" autocomplete="new-password" dir="ltr"></label><label class="f">קובץ לפתיחה<input id="ff" type="file" accept=".mosdit"></label></div><div class="row"><button class="btn" type="button" id="fs">שמירת קובץ מוצפן</button><button class="btn g" type="button" id="fo">פתיחת הקובץ</button></div><p id="fm" role="status"></p></div>`;
    const say=x=>{$('#fm').textContent=x};
    $('#fs').onclick=async()=>{const p=$('#fp').value;if(!all.length)return say('אין עדיין מה לשמור.');if(p.length<10)return say('הסיסמה צריכה לפחות 10 תווים.');if(p!==$('#fp2').value)return say('הסיסמאות לא זהות.');say('מצפין…');
      try{const x=await MosditPayments.seal({kind:'parents',sets:all},p);say(await MosditExport.file({what:'תשלומי הורים, קובץ מוצפן',count:all.reduce((n,s)=>n+s.kids.length,0),name:'mosdit-parents-'+today()+'.mosdit',body:x})?'הקובץ ירד. בלי הסיסמה אי אפשר לשחזר אותו.':'הקובץ לא ירד.')}catch(e){say('ההצפנה נכשלה, ולכן הקובץ לא נשמר. נסו שוב.')}};
    let sure=false;$('#ff').onchange=()=>{sure=false};
    $('#fo').onclick=async()=>{const f=$('#ff').files[0];if(!f)return say('בחרו קובץ לפתיחה.');if(all.length&&!sure){sure=true;return say('הפתיחה תחליף את כל הרשימות, של כל המוסדות. ללחוץ שוב כדי להמשיך.')}say('פותח…');
      let n;try{n=load(await MosditPayments.unseal(await MosditReaders.textOf(f),$('#fp').value))}catch(e){return say(e.user||'הקובץ לא נפתח: הסיסמה שגויה, או שזה לא קובץ של תשלומי הורים.')}
      if(!m.isConnected||D!==all)return;D=all=n;cur='';open='';tab='st';store();draw();toast('הקובץ נפתח')}}
  draw()}
window.MosditParents={reset(){gen++;MosditLetters.reset();D=null;cur='';tab='st';open=''},data,dues,account,expected,table,match,readPays,load,later,KCOL,PCOL};
Object.assign(window.MosditCalcs,{parents});
})();
