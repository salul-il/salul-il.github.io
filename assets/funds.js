/* funds.js: monthly follow-up of the payments to pension, provident and study funds (M-170): what was reported to each
   fund, what was deposited, what the fund accepted and what came back for correction, with lateness.
   Follow-up only: nothing is reported or paid from here. Only totals by fund and month are kept, in this browser
   (LocalFiles note 'fundtrack'). There is no field for an employee, and a file that is read leaves only its totals.
   All amounts are counted in agorot. */
(function(){
"use strict";
/* The rules, their official source and the date they were checked. When a rule changes, update it here. */
const PAY=7,END=15,FEED=3,CHECKED='24.12.2026';
const SRC={
  circ:{t:'חוזר אופן הפקדת תשלומים לקופת גמל, סעיף 10, רשות שוק ההון (חוזר 2026-9-2, 26.3.2026)',u:'https://www.gov.il/BlobFolder/dynamiccollectorresultitem/regulation-legislation-2026/he/Regulation-2026-9-2-the-manner-of-depositing-payments-to-the-provident-fund-draft-PDF.pdf'},
  regs:{t:'תקנות התשלומים לקופת גמל, התשע״ד-2014, נוסח באתר הראל',u:'https://biz.harel-group.co.il/documentsandforms/%d7%aa%d7%a7%d7%a0%d7%95%d7%aa%20%d7%94%d7%aa%d7%a9%d7%9c%d7%95%d7%9d%20%d7%94%d7%97%d7%93%d7%a9%d7%95%d7%aa/%d7%a0%d7%95%d7%a1%d7%97%20%d7%aa%d7%a7%d7%a0%d7%95%d7%aa%20%d7%94%d7%90%d7%95%d7%a6%d7%a8.pdf'}
};
const link=k=>`<a href="${SRC[k].u}" target="_blank" rel="noopener noreferrer">${SRC[k].t}</a>`;
const KINDS={pension:'קרן פנסיה',gemel:'קופת גמל',insure:'ביטוח מנהלים',study:'קרן השתלמות'};
const WHY={det:'פרטי עובד לא תואמים',prod:'אין מוצר פעיל בקופה',sum:'סכום או שיעור לא נכון',dup:'תשלום כפול',emp:'פרטי המעסיק או התשלום',oth:'אחר'};
const PILL={late:'st-blocked',fix:'st-blocked',wait:'st-pending',ok:'on',none:''},SHORT={late:'באיחור',fix:'לתיקון',wait:'בטיפול',ok:'נקלט',none:'אין'};
const DAY=864e5,parse=s=>Date.parse(s+'T00:00:00Z'),iso=u=>new Date(u).toISOString().slice(0,10);
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8),str=(v,n)=>String(v??'').trim().slice(0,n||60);
const isDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(parse(v))&&iso(parse(v))===v,isMonth=v=>/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const shift=(m,n)=>{const [y,x]=m.split('-').map(Number);return iso(Date.UTC(y,x-1+n,1)).slice(0,7)};
const monthName=(m,o)=>new Date(m+'-01T00:00:00Z').toLocaleDateString('he-IL',{month:'long',year:'numeric',timeZone:'UTC',...o});
const norm=s=>String(s??'').replace(/["'״׳`]/g,'').replace(/[\s\-–]+/g,' ').trim();
const fresh=()=>({funds:[],rows:{},pay:{}});
let D=null,unsure=false,gen=0,mo='',tab='mon',open='';

/* ---------- dates ---------- */
/* Sunday to Thursday, without rest holidays. The regulation takes "business day" from another law, so the user can change the date */
const work=u=>new Date(u).getUTCDay()<5&&!MosditVacation.holiday(u);
function plus(date,n){let u=parse(date);while(n>0){u+=DAY;if(work(u))n--}return iso(u)}
/* the earlier of: 7 business days after the salary was paid, and 15 days after the end of its month */
function deadline(m,pay){const end=iso(parse(shift(m,1)+'-01')+(END-1)*DAY);if(!pay)return end;const p=plus(pay,PAY);return p<end?p:end}

/* ---------- one fund in one month ---------- */
/* r: {rep,repD, dep,depD, acc,accD, ret,cnt,why,fixD, base, dl, skip}. Amounts may be missing: that is not the same as 0.
   Returns the worst state and every finding: [state, text]. money: how to write an amount */
function check(r,m,pay,today,money){
  r=r||{};const dl=r.dl||deadline(m,pay),out=[],add=(k,t)=>out.push([k,t]),has=v=>v!=null;
  if(r.skip)return {dl,state:'none',list:[['none','אין הפקדה בחודש הזה']],miss:0,open:0};
  const rep=r.rep,dep=has(r.dep)?r.dep:rep===0?0:null,ret=r.ret>0&&!r.fixD?r.ret:0,miss=has(rep)?Math.max(0,rep-(dep||0)):0,short=!has(dep)||miss>0,late=short&&today>dl;
  if(late)add('late',miss?`המועד עבר, וחסרה הפקדה של ${money(miss)}`:'המועד עבר, ולא נרשמה הפקדה');
  if(ret)add('fix',`חזר לתיקון: ${money(ret)}${r.cnt?`, ${r.cnt===1?'עובד אחד':r.cnt+' עובדים'}`:''}${WHY[r.why]?', '+WHY[r.why]:''}`);
  if(!has(rep))add('wait','לא נרשם דיווח');
  if(short&&!late)add('wait',has(dep)?`חסרה הפקדה של ${money(miss)}`:'מחכה להפקדה');
  if(has(rep)&&has(dep)&&dep>rep)add('wait',`הופקדו ${money(dep-rep)} יותר ממה שדווח`);
  if(has(dep)&&dep>0){
    if(!r.depD)add('wait','חסר תאריך ההפקדה, ולכן לא ידוע אם היא הייתה בזמן');
    else if(r.depD>dl){const n=Math.round((parse(r.depD)-parse(dl))/DAY);add('info',`הופקד ${n===1?'יום אחד':n+' ימים'} אחרי המועד`)}
    const left=dep-(r.acc||0)-ret;
    if(left>0)add('wait',`עוד לא נקלט: ${money(left)}${r.depD&&today>plus(r.depD,FEED)?`. עברו יותר מ-${FEED} ימי עסקים, כדאי לפנות לקופה`:''}`);
    else if(left<0)add('wait',`הסכום שנקלט ושחזר גדול מההפקדה ב-${money(-left)}`)}
  const state=['late','fix','wait'].find(k=>out.some(x=>x[0]===k))||'ok';if(state==='ok')out.unshift(['ok',dep?'נקלט במלואו':'אין סכום להפקדה']);
  return {dl,state,list:out,miss,open:ret}}
/* What the contribution rates give for the wage of the month. The rates are only in contrib.js. low: a teacher may choose a lower deduction, and that is
   the rule when nothing was chosen, so the sum of many teachers is between the two. Null without a wage or a kind */
function expected(f,r){const C=MosditContrib,p=C.PENSION[f.rate],s=C.STUDY[f.rate2],w=r&&r.base;if(!w||!(f.kind==='study'?s:p))return null;
  const L=f.kind==='study'?[s.edu,s.redu]:[p.pen,p.rpen,p.sev],pct=L.reduce((a,b)=>a+b,0),ag=x=>Math.round(w*x/100),
    less=f.kind!=='study'&&f.rate==='teach'?pct-p.pen+C.rates('teach').pen:pct;
  return {pct,ag:ag(pct),low:{pct:less,ag:ag(less)},x:f.kind==='study'?s:p}}

/* ---------- funds ---------- */
const bodyKey=f=>f.inst?'i'+f.inst:f.amuta?'a'+f.amuta:'';
const active=(f,m)=>m>=f.from&&(!f.to||m<=f.to);
/* a fund without an institution or an owner is always shown. A fund of the owner is shown also when one of its institutions is chosen */
function shown(d){const t=MosditScope.tag();return d.funds.filter(f=>!bodyKey(f)||(t.inst?f.inst===t.inst||!f.inst&&f.amuta===t.amuta:t.amuta?f.amuta===t.amuta:true)).sort((a,b)=>bodyKey(a).localeCompare(bodyKey(b))||a.name.localeCompare(b.name,'he'))}
const row=(d,f,m)=>d.rows[f.id+'|'+m],payOf=(d,f,m)=>d.pay[bodyKey(f)+'|'+m]||'';
/* open matters of months before this one: late, or came back and was not corrected */
function older(d,L,m,today,money){const out=[];L.forEach(f=>{const end=f.to&&f.to<m?shift(f.to,1):m;for(let x=f.from,i=0;x<end&&i<240;x=shift(x,1),i++){const c=check(row(d,f,x),x,payOf(d,f,x),today,money);if(c.state==='late'||c.state==='fix')out.push({f,m:x,c})}});
  return out.sort((a,b)=>a.m<b.m?-1:a.m>b.m?1:0)}

/* ---------- a file: only a total for each fund is taken from it ---------- */
const COL={name:/^(שם )?ה?(קופה|קרן|קופת (ה)?גמל|קופת\/קרן|גוף מנהל|חברה מנהלת|יצרן)( ?\/ ?(קרן|קופה))?$/,sum:/^(סה"?כ|סך|סכום)( ?הכל)?( ?ל?(הפקדה|תשלום|העברה|קופה|הפרשות|הופקד|דווח))?$/};
function totals(rows){const P=MosditPayments,d=P.detect(rows.map(r=>Array.from(r,c=>String(c??'').replace(/״/g,'"'))),COL,'name');if(d.at<0||!d.map.includes('sum'))return null;
  const by=new Map();let bad=0;rows.slice(d.at+1).forEach(r=>{const name=str(r[d.map.indexOf('name')]),v=r[d.map.indexOf('sum')];if(!name||/^(סהכ|סך הכל)/.test(norm(name)))return;const a=amount(v);if(a==null||isNaN(a)){if(str(v))bad++;return}
    const k=norm(name),o=by.get(k)||{name,ag:0};o.ag+=a;by.set(k,o)});
  return {list:[...by.values()],bad}}
/* '' -> null, '0' -> 0, not a number -> NaN */
function amount(v){const s=MosditExport.signed(v);return !s?null:/^0+(\.0+)?$/.test(s)?0:MosditPayments.agorot(v)}

/* what is kept in the browser is input like any other: only known fields come in */
function load(o){const d=fresh();if(!o||!Array.isArray(o.funds))return d;const ag=v=>Number.isSafeInteger(v)&&v>=0?v:undefined,C=MosditContrib;
  o.funds.forEach(f=>{if(!f)return;const id=str(f.id,40);if(!id||!str(f.name)||!isMonth(f.from))return;d.funds.push({id,name:str(f.name),kind:Object.hasOwn(KINDS,f.kind)?f.kind:'pension',rate:Object.hasOwn(C.PENSION,f.rate)?f.rate:'',rate2:Object.hasOwn(C.STUDY,f.rate2)?f.rate2:'',from:f.from,to:isMonth(f.to)?f.to:'',...(f.inst?{inst:str(f.inst,20)}:{}),...(f.amuta?{amuta:str(f.amuta,20)}:{})})});
  const ids=new Set(d.funds.map(f=>f.id));
  Object.entries(o.rows||{}).forEach(([k,r])=>{const [id,m]=k.split('|');if(!ids.has(id)||!isMonth(m)||!r)return;const x={};['rep','dep','acc','ret','base'].forEach(q=>{if(ag(r[q])!=null)x[q]=r[q]});['repD','depD','accD','fixD','dl'].forEach(q=>{if(isDate(r[q]))x[q]=r[q]});if(Number.isSafeInteger(r.cnt)&&r.cnt>0)x.cnt=r.cnt;if(Object.hasOwn(WHY,r.why))x.why=r.why;if(r.skip)x.skip=true;d.rows[k]=x});
  Object.entries(o.pay||{}).forEach(([k,v])=>{if(isMonth(k.split('|')[1])&&isDate(v))d.pay[k]=v});return d}

/* ---------- screen ---------- */
const TABS=[['mon','מעקב חודשי'],['year','מבט שנתי'],['list','הקופות']];
async function funds(m,t,H){
  const {esc,ils,toast,topicHead,readFile}=H,L=window.LocalFiles,g=gen,money=a=>ils(a/100),show=MosditLicense.show,today=MosditLicense.todayIL();let id=null,edit=null,file=null;
  const dt=d=>`<bdi>${show(d)}</bdi>`,num=v=>v==null?'':String(v/100),cell=v=>v==null?'—':money(v);
  mo=mo||shift(today.slice(0,7),-1);   // the salary of the month that has ended
  m.innerHTML=topicHead(t)+'<div id="fb"><p class="note">טוען…</p></div>';
  try{id=await Backend.uid();if(!D||unsure){const d=L&&L.available()?await L.getNote(id,'fundtrack'):null;if(g!==gen)return;if(!D||unsure&&d)D=load(d);unsure=false}else if(L)await L.again(id,'fundtrack');if(!L||!L.available())id=null}catch(e){if(g!==gen)return;unsure=unsure||!D;D=D||fresh();id=null}
  if(g!==gen||!m.isConnected)return;
  if(id&&!L.later)throw new Error('LocalFiles is of an older release');
  const d=D,box=m.querySelector('#fb'),$=s=>box.querySelector(s),all=s=>box.querySelectorAll(s);
  const store=()=>{if(id)L.later(id,'fundtrack',d,()=>D===d,toast)};
  const bodyName=f=>bodyKey(f)?MosditScope.label({inst:f.inst,amuta:f.amuta}):'',chk=(f,x)=>check(row(d,f,x),x,payOf(d,f,x),today,money);
  const pills=c=>c.list.map(([k,x])=>`<span class="pill ${PILL[k]||''}">${esc(x)}</span>`).join(' ');
  if(!d.funds.length)tab='list';

  function draw(){
    box.innerHTML=`<div class="seg btabs noprint" role="group" aria-label="חלקי המסך">${TABS.map(([k,n])=>`<button type="button" data-ft="${k}" aria-pressed="${k===tab}">${n}</button>`).join('')}</div><div id="fv"></div>
      <details class="sec noprint"><summary>לפי אילו כללים</summary><p class="note">המועד האחרון להפקדה הוא המוקדם מבין שניים: ${PAY} ימי עסקים מיום תשלום המשכורת, או ${END} ימים מסוף החודש שעבורו משלמים (${link('circ')}). הדיווח לקופה נמסר יחד עם ההפקדה.</p>
      <p class="note">הקופה צריכה להחזיר תשובה מסכמת לכל היותר ${FEED} ימי עסקים אחרי הדיווח לפי ${link('regs')}, ובחוזר נקבע זמן קצר יותר. על איחור בהפקדה חלה ריבית, והיא לא מחושבת כאן.</p>
      <p class="note">הכללים נבדקו ב-${CHECKED}. ימי עסקים נספרים כאן מראשון עד חמישי, בלי ימי חג. ההגדרה בחוק לא נבדקה, ולכן אפשר לשנות את המועד בכל שורה. לא נמצא נוסח רשמי שאומר במפורש שאותו מועד חל גם על קרן השתלמות, והמסך משתמש בו גם לה.</p></details>
      <p class="note noprint">מעקב בלבד: המסך לא מדווח לקופות ולא מעביר כסף. ${id?'הסיכומים נשמרים רק בדפדפן הזה במכשיר הזה.':L.off()} לא מזינים כאן שמות, מספרי זהות או פרטים של עובדים.</p>`;
    all('[data-ft]').forEach(b=>b.onclick=()=>{tab=b.dataset.ft;open='';edit=null;file=null;draw();$(`[data-ft=${tab}]`).focus({preventScroll:true})});
    ({mon,year,list})[tab]($('#fv'))}
  const none=()=>`<div class="empty sec">${d.funds.length?'אין קופות של המוסד או העמותה שנבחרו בראש המסך.':'עוד אין קופות. מוסיפים אותן בלשונית „הקופות”.'}</div>`;

  /* ---- one month ---- */
  function mon(v){
    const S=shown(d),A=S.filter(f=>active(f,mo)).map(f=>({f,r:row(d,f,mo)||{},c:chk(f,mo)})),old=older(d,S,mo,today,money),now=today.slice(0,7),sum=k=>A.reduce((s,x)=>s+(x.r.skip?0:x.r[k]||0),0),n=k=>A.filter(x=>x.c.state===k).length;
    const months=[...new Set([...Array.from({length:24},(_,i)=>shift(now,-i)),mo])].sort().reverse(),groups=[...new Set(A.map(x=>bodyKey(x.f)))];
    v.innerHTML=`<div class="calc sec"><div class="panel noprint"><label class="f">משכורת של חודש<select id="fm">${months.map(x=>`<option value="${x}" ${x===mo?'selected':''}>${esc(monthName(x))}</option>`).join('')}</select></label>
        ${groups.map(k=>{const f=A.find(x=>bodyKey(x.f)===k).f,name=bodyName(f);return `<label class="f">יום תשלום המשכורת${name?', '+esc(name):''}<input type="date" data-pay="${esc(k)}" value="${esc(payOf(d,f,mo))}"></label>`}).join('')}
        <p class="note">בלי יום התשלום, המועד מחושב רק מסוף החודש, והמועד האמיתי יכול להיות מוקדם יותר.</p>
        <div class="row"><button class="btn g" type="button" id="fp" ${A.length?'':'disabled'}>הדפסה</button><button class="btn g" type="button" id="fx" ${A.length?'':'disabled'}>הורדה לאקסל</button></div></div>
       <div class="res"><div class="lab">קופות שדורשות טיפול</div><div class="big">${A.length-n('ok')-n('none')} מתוך ${A.length}</div><dl><dt>דווח</dt><dd>${money(sum('rep'))}</dd><dt>הופקד</dt><dd>${money(sum('dep'))}</dd><dt>נקלט</dt><dd>${money(sum('acc'))}</dd><dt>חזר ועוד לא תוקן</dt><dd>${money(A.reduce((s,x)=>s+x.c.open,0))}</dd><dt>באיחור</dt><dd>${n('late')}</dd></dl></div></div>
      ${old.length?`<div class="panel sec noprint"><h2>פתוח מחודשים קודמים</h2><ul class="vlist">${old.slice(0,8).map((x,i)=>`<li><b>${esc(x.f.name)}</b>, ${esc(monthName(x.m))}: ${pills({list:x.c.list.filter(l=>l[0]==='late'||l[0]==='fix')})} <button class="btn g" type="button" data-old="${i}" aria-label="מעבר אל ${esc(x.f.name)}, ${esc(monthName(x.m))}">מעבר</button></li>`).join('')}</ul>${old.length>8?`<p class="note">ועוד ${old.length-8}. הכול מופיע במבט השנתי.</p>`:''}</div>`:''}
      <div id="fc"></div>
      <div class="ttprint sec"><h2>הפקדות לקופות, ${esc(monthName(mo))}</h2>${A.length?`<div class="scroll"><table><thead><tr><th>קופה</th><th class="noprint"><span class="vh">פעולות</span></th><th>מצב</th><th>מועד אחרון</th><th class="n">דווח</th><th class="n">הופקד</th><th class="n">נקלט</th><th class="n">חזר לתיקון</th></tr></thead><tbody>${A.map(({f,r,c})=>`<tr><td>${esc(f.name)}<br><small class="note">${KINDS[f.kind]}${bodyName(f)?', '+esc(bodyName(f)):''}</small></td><td class="noprint"><button class="btn g" type="button" data-o="${esc(f.id)}" aria-label="עדכון ${esc(f.name)}">עדכון</button></td><td>${pills(c)}</td><td>${r.skip?'—':dt(c.dl)}</td><td class="n">${cell(r.rep)}</td><td class="n">${cell(r.dep)}</td><td class="n">${cell(r.acc)}</td><td class="n">${r.ret?money(r.ret)+(r.fixD?' (תוקן)':''):'—'}</td></tr>`).join('')}</tbody></table></div>`:none()}</div>
      ${A.length?`<div class="panel sec noprint"><h2>מילוי סכומים מקובץ</h2><div class="fl"><label class="f">מה יש בקובץ<select id="fk"><option value="rep">מה שדווח</option><option value="dep">מה שהופקד</option><option value="acc">מה שנקלט</option></select></label><label class="f">קובץ אקסל או CSV<input id="ff" type="file" accept=".xlsx,.xls,.csv"></label></div><p class="note">צריך עמודה עם שם הקופה ועמודה עם הסכום הכולל. נשמר רק הסכום לכל קופה. שמות ומספרי זהות שבקובץ לא נשמרים ולא מוצגים.</p><div id="fr" role="status"></div></div>`:''}`;
    $('#fm').onchange=e=>{mo=e.target.value;open='';draw();$('#fm').focus()};
    all('[data-pay]').forEach(x=>x.onchange=()=>{const k=x.dataset.pay+'|'+mo;if(x.value&&(!isDate(x.value)||x.value<mo+'-01'||x.value>shift(mo,3)+'-28')){toast('התאריך לא מתאים לחודש שנבחר');x.value=d.pay[k]||'';return}if(x.value)d.pay[k]=x.value;else delete d.pay[k];store();draw()});
    all('[data-old]').forEach(x=>x.onclick=()=>{const o=old[+x.dataset.old];mo=o.m;open=o.f.id;draw();card(true)});
    all('[data-o]').forEach(x=>x.onclick=()=>{open=x.dataset.o;card(true)});
    $('#fp').onclick=()=>MosditExport.print('מעקב הפקדות לקופות',A.length);
    $('#fx').onclick=()=>save([mo],S);
    if($('#ff'))$('#ff').onchange=e=>read(e.target.files[0],A);
    if(open)card()}

  /* the details of one fund in the month */
  function card(focus){
    const f=d.funds.find(x=>x.id===open),b=$('#fc');if(!f||!active(f,mo)){open='';b.innerHTML='';return}
    const r=row(d,f,mo)||{},c=chk(f,mo),e=expected(f,r),was=mo,I=(k,n,extra)=>`<label class="f">${n}<input data-r="${k}" inputmode="decimal" dir="ltr" maxlength="15" value="${num(r[k])}" ${extra||''}></label>`,T=(k,n)=>`<label class="f">${n}<input data-r="${k}" type="date" value="${esc(r[k]||'')}"></label>`;
    b.innerHTML=`<form class="panel sec noprint" id="fe" novalidate><h2 tabindex="-1">${esc(f.name)}, ${esc(monthName(mo))}</h2>
      <label class="check"><input type="checkbox" id="fsk" ${r.skip?'checked':''}><span>אין הפקדה לקופה הזו בחודש הזה</span></label>
      <div id="fin"><div class="fl">${I('rep','סכום שדווח (₪)')}${T('repD','תאריך הדיווח')}</div><div class="fl">${I('dep','סכום שהופקד (₪)')}${T('depD','תאריך ההפקדה')}</div><div class="fl">${I('acc','סכום שהקופה קלטה (₪)')}${T('accD','תאריך התשובה של הקופה')}</div>
      <div class="fl">${I('ret','סכום שחזר לתיקון (₪)')}<label class="f">כמה עובדים<input data-r="cnt" type="number" min="1" max="9999" value="${r.cnt||''}"></label></div><div class="fl"><label class="f">סיבה<select data-r="why"><option value="">לא נבחרה</option>${Object.entries(WHY).map(([k,n])=>`<option value="${k}" ${k===r.why?'selected':''}>${n}</option>`).join('')}</select></label>${T('fixD','תוקן בתאריך')}</div>
      <div class="fl">${I('base','סך השכר הקובע של העובדים בקופה (₪, לא חובה)')}<label class="f">מועד אחרון אחר (לא חובה)<input data-r="dl" type="date" value="${esc(r.dl||'')}"></label></div></div>
      ${e?`<p class="note">לפי שיעור כולל של ${e.low.pct<e.pct?H.nf.format(e.low.pct)+'% עד ':''}${H.nf.format(e.pct)}% (${esc(e.x.name)}), הסכום הצפוי הוא ${e.low.pct<e.pct?money(e.low.ag)+' עד ':''}${money(e.ag)}.${r.rep!=null&&r.rep<e.low.ag?` דווח ${money(e.low.ag-r.rep)} פחות.`:''}${r.rep>e.ag?` דווח ${money(r.rep-e.ag)} יותר.`:''} זו בדיקת סבירות בלבד: ניכוי בשיעור אחר, תקרה או פיצויים בקופה אחרת משנים את הסכום. ${esc(e.x.note||'')} ${esc(MosditContrib.sevNote(e.x))} מקור: ${e.x.src.map(MosditContrib.cite).join(', ')}.</p>`:`<p class="note">${(f.kind==='study'?f.rate2:f.rate)?'כשממלאים את השכר הקובע, מוצג גם הסכום הצפוי לפי שיעורי ההפרשות.':'כדי לראות גם סכום צפוי, בוחרים לקופה סוג תנאים בלשונית „הקופות”, וממלאים את השכר הקובע.'}</p>`}
      <p class="note">המועד האחרון: ${dt(c.dl)}. אחרי שהקופה קלטה גם את מה שתוקן, מעדכנים את הסכום שנקלט.</p>
      <div class="row"><button class="btn" type="submit">שמירה</button><button class="btn g" type="button" id="fcl">סגירה</button>${c.state!=='ok'&&c.state!=='none'&&c.dl>=today?MosditReminders.button({id:'fund-'+f.id+'-'+mo,title:'מועד אחרון להפקדה: '+f.name,from:c.dl,note:'משכורת '+monthName(mo)}):''}</div><p id="fem" role="alert"></p></form>`;
    const off=()=>{$('#fin').hidden=$('#fsk').checked};$('#fsk').onchange=off;off();
    if(focus){const h=$('#fe h2');h.focus({preventScroll:true});h.scrollIntoView({block:'center'})}
    $('#fcl').onclick=()=>{open='';b.innerHTML='';const x=$(`[data-o="${CSS.escape(f.id)}"]`);if(x)x.focus()};
    $('#fe').onsubmit=ev=>{ev.preventDefault();const o={},bad=x=>{$('#fem').textContent=x};
      if($('#fsk').checked)o.skip=true;
      else{const val=k=>$(`[data-r=${k}]`).value.trim();
        for(const k of ['rep','dep','acc','ret','base']){const a=amount(val(k));if(Number.isNaN(a)){bad('יש סכום לא תקין. כותבים מספר חיובי, עד שתי ספרות אחרי הנקודה.');return $(`[data-r=${k}]`).focus()}if(a!=null)o[k]=a}
        for(const k of ['repD','depD','accD','fixD','dl'])if(val(k)){if(!isDate(val(k)))return bad('יש תאריך לא תקין.');if(k!=='dl'&&val(k)>today)return bad('תאריך של פעולה שכבר נעשתה לא יכול להיות בעתיד.');if(val(k)<mo+'-01')return bad('יש תאריך לפני החודש שעבורו משלמים.');o[k]=val(k)}
        if((o.acc||0)+(o.ret||0)>0&&o.dep==null)return bad('נרשם סכום שנקלט או חזר, ולכן צריך גם את הסכום שהופקד.');
        if(o.fixD&&!o.ret)return bad('נרשם תאריך תיקון בלי סכום שחזר לתיקון.');
        const c=+val('cnt');if(o.ret&&Number.isInteger(c)&&c>0)o.cnt=c;if(o.ret&&WHY[val('why')])o.why=val('why')}
      if(Object.keys(o).length)d.rows[f.id+'|'+was]=o;else delete d.rows[f.id+'|'+was];store();open=f.id;draw();toast('נשמר');$('#fe h2').focus({preventScroll:true})}}

  async function read(x,A){
    if(!x)return;const out=$('#fr'),at=mo;file=null;let T;try{T=totals(await readFile(x))}catch(e){out.textContent=e.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.';return}
    if(!out.isConnected||at!==mo)return;if(!T||!T.list.length){out.textContent='לא נמצאו בקובץ עמודה של שם הקופה ועמודה אחת של סכום כולל. תקנו את הכותרות בקובץ, או מלאו את הסכומים ביד.';return}
    /* two funds of the same name, in two institutions, cannot be told apart in a file */
    const hit=T.list.map(l=>({...l,to:A.filter(a=>norm(a.f.name)===norm(l.name))})),on=hit.filter(l=>l.to.length===1),off=hit.length-on.length,k=$('#fk').value,kn=$('#fk').selectedOptions[0].textContent;file=on;
    out.innerHTML=(on.length?`<h3>${esc(kn)}, ${esc(monthName(mo))}</h3><div class="scroll"><table><thead><tr><th>קופה</th><th class="n">בקובץ</th><th class="n">רשום עכשיו</th></tr></thead><tbody>${on.map(l=>`<tr><td>${esc(l.to[0].f.name)}</td><td class="n">${money(l.ag)}</td><td class="n">${cell(l.to[0].r[k])}</td></tr>`).join('')}</tbody></table></div>`:'')+
      `${off?`<p class="note">${off===1?'שם אחד בקובץ לא תואם':off+' שמות בקובץ לא תואמים'} לקופה אחת ברשימה, ולא ${off===1?'ייקלט':'ייקלטו'}. השם בקובץ ובלשונית „הקופות” צריך להיות זהה.</p>`:''}${T.bad?`<p class="note">${T.bad===1?'שורה אחת':T.bad+' שורות'} עם סכום לא ברור לא נספרו.</p>`:''}${on.length?'<div class="row"><button class="btn" type="button" id="fok">מילוי הסכומים</button></div>':''}`;
    $('#fk').onchange=()=>read(x,A);
    if($('#fok'))$('#fok').onclick=()=>{if(file!==on)return;on.forEach(l=>{const q=l.to[0].f.id+'|'+mo,o={...(d.rows[q]||{})};delete o.skip;o[k]=l.ag;d.rows[q]=o});file=null;store();draw();toast('הסכומים מולאו')}}

  /* ---- twelve months ---- */
  function year(v){
    const S=shown(d),now=today.slice(0,7),y=MosditScope.taxYear()||+mo.slice(0,4),M=Array.from({length:12},(_,i)=>`${y}-${String(i+1).padStart(2,'0')}`),R=S.filter(f=>M.some(x=>active(f,x))),ys=[...new Set([+now.slice(0,4),+now.slice(0,4)-1,+now.slice(0,4)-2,y])].sort((a,b)=>b-a);
    v.innerHTML=`<div class="panel sec noprint"><div class="fl"><label class="f">שנה<select id="yy" ${MosditScope.taxYear()?'disabled':''}>${ys.map(x=>`<option ${x===y?'selected':''}>${x}</option>`).join('')}</select></label></div><div class="row"><button class="btn g" type="button" id="yx" ${R.length?'':'disabled'}>הורדה לאקסל</button></div></div>
     <div class="sec"><h2>הפקדות לקופות, ${y}</h2>${R.length?`<div class="scroll"><table><thead><tr><th>קופה</th>${M.map(x=>`<th>${esc(monthName(x,{month:'short',year:undefined}))}</th>`).join('')}<th class="n">הופקד</th></tr></thead><tbody>${R.map(f=>`<tr><td>${esc(f.name)}${bodyName(f)?`<br><small class="note">${esc(bodyName(f))}</small>`:''}</td>${M.map(x=>{if(!active(f,x)||x>now||x===now&&!row(d,f,x))return '<td></td>';const c=chk(f,x);return `<td><button class="pill ${PILL[c.state]}" type="button" data-go="${esc(f.id)}|${x}" aria-label="${esc(f.name)}, ${esc(monthName(x))}: ${esc(c.list.map(l=>l[1]).join(', '))}">${SHORT[c.state]}</button></td>`}).join('')}<td class="n">${money(M.reduce((s,x)=>s+((row(d,f,x)||{}).dep||0),0))}</td></tr>`).join('')}</tbody></table></div>`:none()}</div>`;
    $('#yy').onchange=e=>{mo=e.target.value+mo.slice(4);if(mo>now)mo=now;draw();$('#yy').focus()};
    all('[data-go]').forEach(b=>b.onclick=()=>{[open,mo]=b.dataset.go.split('|');tab='mon';draw();card(true)});
    $('#yx').onclick=()=>save(M.filter(x=>x<=now),S)}

  function save(M,S){
    const n=v=>v==null?'':v/100,table=[['חודש','מוסד או עמותה','קופה','סוג','מועד אחרון','דווח','תאריך דיווח','הופקד','תאריך הפקדה','נקלט','תאריך תשובה','חזר לתיקון','עובדים','סיבה','תוקן בתאריך','מצב']];
    M.forEach(x=>S.filter(f=>active(f,x)).forEach(f=>{const r=row(d,f,x)||{},c=chk(f,x);table.push([x,bodyName(f),f.name,KINDS[f.kind],r.skip?'':show(c.dl),n(r.rep),show(r.repD),n(r.dep),show(r.depD),n(r.acc),show(r.accD),n(r.ret),r.cnt||'',WHY[r.why]||'',show(r.fixD),c.list.map(l=>l[1]).join('; ')])}));
    return MosditExport.file({what:'מעקב הפקדות לקופות',name:`mosdit-funds-${M.length===1?M[0]:M[0].slice(0,4)}.csv`,table})}

  /* ---- the funds ---- */
  function list(v){
    const S=shown(d),e=edit||{kind:'pension',from:shift(today.slice(0,7),-1)},tag=MosditScope.tag(),body=edit?bodyName(edit):MosditScope.label({inst:tag.inst,amuta:tag.amuta}),C=MosditContrib,opts=(L,x)=>`<option value="">לא נבחר</option>`+Object.entries(L).filter(([k,p])=>k!=='none'&&k!=='budget').map(([k,p])=>`<option value="${k}" ${k===x?'selected':''}>${esc(p.name)}</option>`).join('');
    v.innerHTML=`<form class="panel sec" id="ln" novalidate><h2>${edit?'עריכת קופה':'קופה חדשה'}</h2><div class="fl"><label class="f">שם הקופה<input id="lname" maxlength="60" value="${esc(e.name||'')}"></label><label class="f">סוג<select id="lk">${Object.entries(KINDS).map(([k,n])=>`<option value="${k}" ${k===e.kind?'selected':''}>${n}</option>`).join('')}</select></label></div>
       <div class="fl"><label class="f" id="lr1">תנאי הפנסיה (לא חובה)<select id="lr">${opts(C.PENSION,e.rate)}</select></label><label class="f" id="lr2">סוג הקרן (לא חובה)<select id="ls">${opts(C.STUDY,e.rate2)}</select></label></div>
       <div class="fl"><label class="f">מעקב ממשכורת של<input id="lf" type="month" value="${esc(e.from)}"></label><label class="f">עד (לא חובה)<input id="lt" type="month" value="${esc(e.to||'')}"></label></div>
       <p class="note">${body?`הקופה של ${esc(body)}.${edit?'':' כדי להוסיף קופה לגוף אחר, בוחרים אותו בראש המסך.'}`:'הקופה תופיע לכל המוסדות. כדי לשייך אותה למוסד או לעמותה, בוחרים אותם קודם בראש המסך.'}</p>
       <div class="row"><button class="btn" type="submit">${edit?'שמירת השינוי':'הוספה'}</button>${edit?'<button class="btn g" type="button" id="lx">ביטול</button>':''}</div><p id="lm" role="alert"></p></form>
      <div class="sec"><h2>הקופות <small class="note">${S.length}</small></h2>${S.length?`<div class="scroll"><table><thead><tr><th>קופה</th><th>סוג</th><th>מוסד או עמותה</th><th>מעקב</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${S.map(f=>`<tr><td>${esc(f.name)}</td><td>${KINDS[f.kind]}</td><td>${esc(bodyName(f))||'כולם'}</td><td>מ${esc(monthName(f.from))}${f.to?' עד '+esc(monthName(f.to)):''}</td><td><button class="btn g" type="button" data-e="${esc(f.id)}" aria-label="עריכה: ${esc(f.name)}">עריכה</button> <button class="btn g" type="button" data-x="${esc(f.id)}" data-ask="${esc('הקופה '+f.name+' וכל החודשים שלה')}" aria-label="מחיקה: ${esc(f.name)}">מחיקה</button></td></tr>`).join('')}</tbody></table></div>`:none()}</div>`;
    const kind=()=>{const s=$('#lk').value==='study';$('#lr1').hidden=s;$('#lr2').hidden=!s};$('#lk').onchange=kind;kind();
    $('#ln').onsubmit=ev=>{ev.preventDefault();const bad=(x,i)=>{$('#lm').textContent=x;$(i).focus()},k=$('#lk').value,own=edit?{...(edit.inst?{inst:edit.inst}:{}),...(edit.amuta?{amuta:edit.amuta}:{})}:{...(tag.inst?{inst:tag.inst}:{}),...(tag.amuta?{amuta:tag.amuta}:{})};
      const f={id:edit?edit.id:uid(),name:str($('#lname').value),kind:k,rate:k==='study'?'':$('#lr').value,rate2:k==='study'?$('#ls').value:'',from:$('#lf').value,to:$('#lt').value,...own};
      if(!f.name)return bad('צריך שם לקופה.','#lname');if(!isMonth(f.from)||f.to&&!isMonth(f.to))return bad('חודש לא תקין. כותבים שנה וחודש, למשל 2026-11.',isMonth(f.from)?'#lt':'#lf');if(f.from<'2015-01'||f.from>shift(today.slice(0,7),12))return bad('חודש ההתחלה לא סביר.','#lf');if(f.to&&f.to<f.from)return bad('חודש הסיום לפני חודש ההתחלה.','#lt');
      if(d.funds.some(x=>x.id!==f.id&&bodyKey(x)===bodyKey(f)&&norm(x.name)===norm(f.name)))return bad('כבר יש קופה בשם הזה.','#lname');
      if(edit)d.funds[d.funds.findIndex(x=>x.id===f.id)]=f;else d.funds.push(f);edit=null;store();draw();toast('נשמר');$('#lname').focus()};
    if($('#lx'))$('#lx').onclick=()=>{edit=null;draw()};
    all('[data-e]').forEach(b=>b.onclick=()=>{edit=d.funds.find(f=>f.id===b.dataset.e);draw();$('#lname').focus()});
    all('[data-x]').forEach(b=>b.onclick=()=>{const q=b.dataset.x;d.funds=d.funds.filter(f=>f.id!==q);Object.keys(d.rows).forEach(k=>{if(k.startsWith(q+'|'))delete d.rows[k]});edit=null;store();draw()})}
  draw()}
/* for a line outside this screen: how many deposits, in any month until now, are late or came back and were not corrected */
async function attention(uid){const g=gen,d=!unsure&&D||load(await window.LocalFiles.getNote(uid,'fundtrack')),today=MosditLicense.todayIL();
  return g!==gen?0:older(d,d.funds,shift(today.slice(0,7),1),today,String).length}
/* how the funds of the chosen body stand in one month: {all, late, fix, wait}. For the closing of the month (monthclose.js) */
async function month(uid,m){const g=gen,d=!unsure&&D||load(await window.LocalFiles.getNote(uid,'fundtrack')),today=MosditLicense.todayIL(),o={all:0,late:0,fix:0,wait:0};if(g!==gen)return null;
  shown(d).filter(f=>active(f,m)).forEach(f=>{const s=check(row(d,f,m),m,payOf(d,f,m),today,String).state;o.all++;if(s in o&&s!=='all')o[s]++});return o}
window.MosditFunds={attention,month,reset(){gen++;D=null;mo='';tab='mon';open=''},deadline,plus,check,expected,totals,load};
window.MosditCalcs=window.MosditCalcs||{};window.MosditCalcs.funds=funds;
})();
