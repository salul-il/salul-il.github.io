/* mucarim.js: what the Ministry's two funding files say beyond one month's budget.
   - components(): one component (kindergarten children, integration hours or any other) by month and institution, by the last
     calculation of each month, and which part of every calculation is for earlier months. A tab in the budget screen.
   - trackValue(): what a pupil's move to another track is worth in a month and in a year. A tab in the pupils' screen.
   Both follow the owner's own workbooks. All the numbers come from the files: no rate is written here.
   The files are read in the browser and kept in the page's memory only. */
(function(){
"use strict";
const bare=v=>String(v??'').replace(/^\uFEFF/,'').replace(/[״”“]/g,'"').trim();
const sum=(L,f)=>L.reduce((n,x)=>n+f(x),0);
/* MM/YYYY as a number that can be compared */
const at=m=>{const x=/^(\d{2})\/(\d{4})$/.exec(m);return x?+x[2]*12+ +x[1]-1:0};
const month=(v,xlDate)=>{const x=MitarData.month(v,xlDate);return x.y&&x.m?String(x.m).padStart(2,'0')+'/'+x.y:''};
const MN=['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
const mName=m=>{const k=at(m);return k?MN[k%12]+' '+Math.floor(k/12):m};
/* the school year that a month belongs to, by the year it ends in */
const yearOf=m=>{const k=at(m);return Math.floor(k/12)+(k%12>=8?1:0)};

/* ---------- reading ---------- */
function rowsBy(rows,cols,need,H){
  const h=(rows[0]||[]).map(bare),ci={};for(const [k,names] of Object.entries(cols))ci[k]=H.findCol(h,names);
  if(need.some(k=>ci[k]<0))return null;
  return rows.slice(1).filter(r=>r.some(c=>String(c??'').trim())).map(r=>{const o={};for(const k in ci)o[k]=ci[k]<0?'':bare(r[ci[k]]);return o})}
/* MUCARIM: units, cost and amount of every component. calc: the month it was calculated in, m: the month it is for */
function mucarim(rows,H){const n=H.num;
  const L=rowsBy(rows,{calc:['חודש חישוב'],m:['חודש תחולה'],who:['סמל מוטב'],inst:['סמל מוסד'],iname:['שם מוסד'],code:['קוד נושא'],topic:['נושא','תאור נושא'],units:['מספר יחידות'],cost:['עלות'],sum:['סכום מחושב'],diff:['הפרש מחושב'],ud:['תאור יחידה','תיאור יחידה']},['calc','m','code','units','sum','ud'],H);
  return L&&L.map(o=>({...o,calc:month(o.calc,H.xlDate),m:month(o.m,H.xlDate),inst:o.inst.replace(/^0+/,''),code:Math.round(n(o.code)),units:n(o.units),cost:n(o.cost),sum:n(o.sum),diff:n(o.diff)})).filter(o=>o.calc&&o.m&&o.code)}
/* SACAL: tuition by class and track */
function sacal(rows,H){const n=H.num;
  const L=rowsBy(rows,{calc:['חודש חישוב'],m:['חודש תחולה'],inst:['סמל מוסד'],iname:['שם מוסד'],kind:['סוג כיתה'],cls:['מקבילה/כיתה'],trk:['מסלול'],mg:['מגמה'],st:['(1) מספר תלמידים'],h:['(2) שעות לתלמיד'],cost:['(3) עלות שעה שבועית'],sum:['סכום מחושב']},['calc','m','cls','trk','h','cost','sum'],H);
  return L&&L.map(o=>({...o,calc:month(o.calc,H.xlDate),m:month(o.m,H.xlDate),inst:o.inst.replace(/^0+/,''),cls:o.cls.padStart(4,'0'),trk:o.trk.replace(/^0+(?=\d)/,''),st:n(o.st),h:n(o.h),cost:n(o.cost),sum:n(o.sum)})).filter(o=>o.calc&&o.m)}

/* ---------- one component by month ---------- */
/* Each month has rows in every later calculation. Only the last calculation of a beneficiary for that month counts */
function latest(L){const last={};for(const r of L){const k=r.who+'|'+r.m;if(!last[k]||at(r.calc)>at(last[k]))last[k]=r.calc}
  return L.filter(r=>last[r.who+'|'+r.m]===r.calc)}
/* L: all the rows, year: school year, code. by month, by institution, and by calculation (current month and earlier ones) */
function component(L,year,code){
  const Y=L.filter(r=>yearOf(r.m)===year),C=latest(Y).filter(r=>r.code===code),insts=[...new Map(C.map(r=>[r.inst,r.iname])).entries()].sort((a,b)=>a[0].localeCompare(b[0],'he',{numeric:true}));
  const months=[...new Set(Y.map(r=>r.m))].sort((a,b)=>at(a)-at(b)).map(m=>{const R=C.filter(r=>r.m===m),costs=[...new Set(R.map(r=>r.cost))],kinds={};
    R.forEach(r=>{const k=r.ud||'בלי תיאור';kinds[k]=(kinds[k]||0)+r.units});
    return {m,calc:latest(Y).find(r=>r.m===m).calc,by:Object.fromEntries(insts.map(([i])=>[i,sum(R.filter(r=>r.inst===i),r=>r.units)])),kinds,units:sum(R,r=>r.units),cost:costs.length===1?costs[0]:null,sum:sum(R,r=>r.sum)}});
  const A=Y.filter(r=>r.code===code),calcs=[...new Set(Y.map(r=>r.calc))].sort((a,b)=>at(a)-at(b)).map(c=>{const R=A.filter(r=>r.calc===c),now=sum(R.filter(r=>r.m===c),r=>r.diff),all=sum(R,r=>r.diff);return {c,units:sum(R.filter(r=>r.m===c),r=>r.units),all,now,retro:all-now}});
  return {insts,months,calcs,kinds:[...new Set(C.map(r=>r.ud||'בלי תיאור'))].sort(),total:sum(C,r=>r.sum)}}
/* every component of the year, by its last calculation */
function yearTotals(L,year){const by={};for(const r of latest(L.filter(r=>yearOf(r.m)===year))){const o=by[r.code]=by[r.code]||{code:r.code,topic:r.topic,sum:0,months:new Set()};o.sum+=r.sum;if(r.sum)o.months.add(r.m)}
  return Object.values(by).map(o=>({...o,months:o.months.size})).sort((a,b)=>b.sum-a.sum)}
const WEEKS=4.33; // weeks in a month, as in the owner's workbook

/* ---------- a move to another track ---------- */
/* the hours per pupil of a class in a track: a class with a major by its major, and without rows of its own by the grade */
function hoursFor(S,cls,trk){let R=S.filter(r=>r.cls===cls&&r.trk===trk);if(R.some(r=>r.mg&&r.mg!=='9999'))R=R.filter(r=>r.mg!=='9999');
  const own=R.length>0;if(!own)R=S.filter(r=>r.cls.slice(0,2)===cls.slice(0,2)&&r.trk===trk&&!r.kind);
  if(!R.length)return null;const n=new Map();R.forEach(r=>n.set(r.h,(n.get(r.h)||0)+1));return {h:[...n].sort((a,b)=>b[1]-a[1])[0][0],own}}
/* The rates of one month and the extra of June and July, from the files. {error} when a row it needs is missing.
   S, M: the files of the month. AS, AM: the files of August, which hold a whole school year */
function rates(S,M,AS,AM){
  const calc=S[0]&&S[0].calc,cur=S.filter(r=>r.m===calc),mc=M.filter(r=>r.m===calc),q=v=>v.replace(/["']/g,'');
  if(!cur.length)return {error:'בקובץ SACAL אין שורות לחודש החישוב.'};if(!mc.length)return {error:`בקובץ MUCARIM אין שורות לחודש ${calc}.`};
  const row=(L,code,ud)=>L.find(r=>r.code===code&&(ud==null||q(r.ud)===q(ud))),STUDY='שכל"מ',PRIV='פרטניות ר.מלאה';
  const kh=row(mc,35,STUDY),a=row(mc,556),b=row(mc,557),khp=row(mc,35,PRIV);if(!kh||!kh.units)return {error:'בקובץ MUCARIM לא נמצאה השורה של קרן השתלמות לשכר לימוד (קוד 35, שכל"מ).'};
  const o={calc,hour:cur[0].cost,hours:[...new Set(cur.map(r=>r.cost))].length,study:kh.cost,units:kh.units,ratio:((a?a.units:0)+(b?b.units:0))/kh.units,priv:(a||b||{cost:0}).cost,privStudy:khp?khp.cost:0,year:null};
  if(!AS.length||!AM.length)return o;
  const y=at(AS[0].calc)/12|0,mm=n=>String(n).padStart(2,'0')+'/'+y,tot=n=>sum(AS.filter(r=>r.m===mm(n)),r=>r.sum),base=tot(5)||tot(4),c=(n,code,ud)=>{const r=row(AM.filter(x=>x.m===mm(n)),code,ud);return r?r.cost:0},may=AS.find(r=>r.m===mm(5));
  if(AS[0].calc.slice(0,2)!=='08'||!base||!tot(6)||!tot(7)||!may)return {...o,yearError:'קובצי השנה הקודמת צריכים להיות של חישוב אוגוסט, עם החודשים מאי, יוני ויולי.'};
  const extra=ud=>{const x=c(5,35,ud);return x?(c(6,35,ud)-x+c(7,35,ud)-x)/x:0},jun=tot(6)/base,jul=tot(7)/base,rest=c(6,285,'שעות*הבראה שכ"ל'),wear=c(7,285,"ביגוד רמה א'");
  o.year={y,jun,jul,factor:10+jun+jul,rest,wear,perHour:(rest+wear)/may.cost,study:12+extra(STUDY),priv:12+extra(PRIV)};return o}
/* h: weekly hours that are added. null in a yearly amount means there was no file of August */
function trackValue(R,h){const ph=h*R.ratio,Y=R.year,m={tuition:h*R.hour,study:h*R.study,extra:0,priv:ph*(R.priv+R.privStudy)};
  const y=Y&&{tuition:h*R.hour*Y.factor,study:h*R.study*Y.study,extra:h*R.hour*Y.perHour,priv:ph*(R.priv*12+R.privStudy*Y.priv)},all=o=>o.tuition+o.study+o.extra+o.priv;
  return {h,ph,m,y,month:all(m),year:y?all(y):null}}
/* majors: {g: two digits of the grade, mg, quota, placed}. Money is at risk only when pupils in the regular track alone pass the quota */
function quotas(Q,S){const calc=S[0]&&S[0].calc,cur=S.filter(r=>r.m===calc);
  return Q.map(x=>{const over=Math.max(0,x.placed-x.quota),reg=cur.length?sum(cur.filter(r=>r.trk==='1'&&!r.kind&&r.cls.slice(0,2)===x.g&&+r.mg===+x.mg),r=>r.st):null;
    return {...x,over,reg,risk:over>0&&reg!=null?reg>x.quota:null}})}

/* ---------- screens ---------- */
const opts=(L,v,esc)=>L.map(([k,n])=>`<option value="${esc(k)}" ${String(k)===String(v)?'selected':''}>${esc(n)}</option>`).join('');
const st={rows:[],files:[],year:0,code:0,weekly:null,msg:''};
/* A file of a calculation that is already here takes its place, whatever the files are called, so nothing is counted twice.
   Returns what to tell the user */
function bringIn(rows,name){const k=r=>[r.who,r.inst,r.calc].join('|'),K=new Set(rows.map(k)),old=st.rows.filter(r=>K.has(k(r))),text=L=>L.map(({file,...r})=>JSON.stringify(r)).sort().join(),same=old.length===rows.length&&text(old)===text(rows);
  if(same)return `הקובץ ${name} כבר נטען, ולא נספר שוב.`;
  const was=[...new Set(old.map(r=>r.file))];st.rows=st.rows.filter(r=>!K.has(k(r)));rows.forEach(r=>{r.file=name;st.rows.push(r)});st.files=[...new Set(st.rows.map(r=>r.file))];
  return old.length?`${name} החליף את החישוב של ${[...new Set(old.map(r=>r.calc))].join(', ')} שנטען קודם${was.join()===name?'':` מ-${was.join(', ')}`}.`:''}
const DEF=[343,3]; // integration basket of kindergartens, tuition before compulsory age
/* tab in the budget screen */
function componentsTab(m,H){
  const {esc,nf,nf0,ils,toast,readFile}=H;
  const draw=()=>{
    const years=[...new Set(st.rows.map(r=>yearOf(r.m)))].sort((a,b)=>b-a),codes=yearTotals(st.rows,st.year=years.includes(st.year)?st.year:years[0]||0);
    if(!codes.some(c=>c.code===st.code)){st.code=DEF.find(d=>codes.some(c=>c.code===d))||(codes[0]||{}).code||0;st.weekly=null}
    const weekly=st.weekly??st.code===343,C=component(st.rows,st.year,st.code),topic=(codes.find(c=>c.code===st.code)||{}).topic||'',has=st.rows.length>0,HB=(window.MosditCohort||{}).HEB||{},sums=C.months.filter(x=>x.units);
    m.innerHTML=`<div class="calc"><div class="panel"><div class="fl"><label class="f">קובצי MUCARIM ממיתר, אפשר כמה חודשים יחד<input id="cf" type="file" accept=".csv,.xlsx,.xls,text/csv" multiple></label>
       ${has?`<label class="f">שנת לימודים<select id="cy">${opts(years.map(y=>[y,HB[y]||y]),st.year,esc)}</select></label><label class="f">רכיב<select id="cc">${opts(codes.map(c=>[c.code,String(c.code).padStart(3,'0')+' '+c.topic]),st.code,esc)}</select></label>
       `:''}</div>${has?`<label class="check"><input id="cw" type="checkbox" ${weekly?'checked':''}><span>היחידות הן שעות שבועיות</span></label>`:''}
       <p class="note" role="status">${st.msg?`<b>${esc(st.msg)}</b> `:''}${has?`קבצים שנקראו: ${esc(st.files.join(', '))}. `:'למשל שעות שילוב בגנים (343) או שכר לימוד לגני קדם חובה (003). '}לכל חודש נלקח החישוב האחרון שבקבצים. כדי לקבל שנה שלמה מספיק קובץ אוגוסט, וכדי לראות מה שולם רטרו צריך קובץ לכל חודש. הקבצים נקראים בדפדפן בלבד ולא נשמרים.</p>${has?'<div class="row"><button class="btn g" type="button" id="cz">ניקוי הקבצים</button></div>':''}</div>
      <div class="res"><div class="lab">${has?esc(topic)+', כל השנה':'סכום הרכיב לשנה'}</div><div class="big">${has?ils(C.total):'—'}</div><dl>${has?`<dt>מוסדות או גנים</dt><dd>${nf0.format(C.insts.length)}</dd><dt>חודשים עם תקציב</dt><dd>${nf0.format(sums.length)}</dd>${sums.length?`<dt>יחידות בחודש האחרון</dt><dd>${nf.format(sums[sums.length-1].units)}</dd>${weekly?`<dt>שעות בחודש האחרון (×${WEEKS})</dt><dd>${nf.format(Math.round(sums[sums.length-1].units*WEEKS*100)/100)}</dd>`:''}`:''}`:''}</dl><div class="row"><button class="btn l" type="button" id="cx">הורדת הטבלה</button></div></div></div>
     ${has?`<div class="sec"><h2>${esc(topic)}, לפי חודש ומוסד</h2><div class="scroll"><table><thead><tr><th>חודש</th><th>חישוב אחרון</th>${C.insts.map(([i,n])=>`<th class="n">${esc(n||i)}<div class="note">${esc(i)}</div></th>`).join('')}<th class="n">סך היחידות</th><th class="n">עלות ליחידה</th><th class="n">סכום</th>${weekly?`<th class="n">שעות בחודש (×${WEEKS})</th>`:''}</tr></thead><tbody>${C.months.map(x=>`<tr><td>${esc(mName(x.m))}</td><td>${esc(x.calc)}</td>${C.insts.map(([i])=>`<td class="n">${nf.format(x.by[i])}</td>`).join('')}<td class="n">${nf.format(x.units)}</td><td class="n">${x.cost==null?(x.units?'שונה בין השורות':'—'):ils(x.cost)}</td><td class="n">${ils(x.sum)}</td>${weekly?`<td class="n">${nf.format(Math.round(x.units*WEEKS*100)/100)}</td>`:''}</tr>`).join('')}</tbody></table></div></div>
     ${C.kinds.length>1?`<div class="sec"><h2>לפי סוג היחידה</h2><div class="scroll"><table><thead><tr><th>חודש</th>${C.kinds.map(k=>`<th class="n">${esc(k)}</th>`).join('')}</tr></thead><tbody>${C.months.map(x=>`<tr><td>${esc(mName(x.m))}</td>${C.kinds.map(k=>`<td class="n">${nf.format(x.kinds[k]||0)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`:''}
     <div class="sec"><h2>מה חושב בכל חודש, וכמה ממנו רטרו</h2><div class="scroll"><table><thead><tr><th>חודש חישוב</th><th class="n">יחידות בחודש עצמו</th><th class="n">הפרש שחושב</th><th class="n">מזה לחודש עצמו</th><th class="n">מזה רטרו לחודשים אחרים</th></tr></thead><tbody>${C.calcs.map(x=>`<tr><td>${esc(mName(x.c))}</td><td class="n">${nf.format(x.units)}</td><td class="n" dir="ltr">${ils(x.all)}</td><td class="n" dir="ltr">${ils(x.now)}</td><td class="n" dir="ltr">${ils(x.retro)}</td></tr>`).join('')}</tbody></table></div><p class="note">„חושב” אינו „שולם”. מה ששולם בפועל נמצא בלשונית תשלומי מיתר.</p></div>
     <div class="sec"><h2>כל הרכיבים בשנה</h2><div class="scroll"><table><thead><tr><th class="n">קוד</th><th>נושא</th><th class="n">חודשים</th><th class="n">סכום לפי החישוב האחרון</th></tr></thead><tbody>${codes.map(c=>`<tr><td class="n">${String(c.code).padStart(3,'0')}</td><td>${esc(c.topic)}</td><td class="n">${c.months}</td><td class="n" dir="ltr">${ils(c.sum)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3">סה״כ</td><td class="n">${ils(sum(codes,c=>c.sum))}</td></tr></tfoot></table></div></div>`:''}`;
    const $=s=>m.querySelector(s);
    $('#cf').onchange=async e=>{const F=[...e.target.files];e.target.value='';let n=0;const said=[];for(const f of F){
        try{const R=mucarim(await readFile(f),H);if(!R||!R.length){toast('הקובץ לא נראה כמו קובץ MUCARIM: '+f.name);continue}if(!m.isConnected)return;const x=bringIn(R,f.name);if(x)said.push(x);n++}catch(er){toast(er.user||'אי אפשר לקרוא את הקובץ')}}
      if(n&&m.isConnected){st.msg=said.join(' ');toast(n===1?'הקובץ נקרא':n+' קבצים נקראו');draw()}};
    if(!has){$('#cx').onclick=()=>toast('אין עדיין נתונים');return}
    $('#cy').onchange=e=>{st.year=+e.target.value;draw()};$('#cc').onchange=e=>{st.code=+e.target.value;st.weekly=null;draw()};$('#cw').onchange=e=>{st.weekly=e.target.checked;draw()};
    $('#cz').onclick=()=>{Object.assign(st,{rows:[],files:[],year:0,code:0,weekly:null,msg:''});draw()};
    $('#cx').onclick=()=>MosditExport.file({what:'רכיב תקציב לפי חודש',count:C.months.length,name:`${topic||'רכיב'} ${HB[st.year]||st.year}.csv`.replace(/[\\/:*?"<>|]/g,''),table:[['חודש','חישוב אחרון',...C.insts.map(([i,n])=>(n||'')+' '+i),'סך היחידות','עלות ליחידה','סכום',...(weekly?['שעות בחודש']:[])],...C.months.map(x=>[x.m,x.calc,...C.insts.map(([i])=>x.by[i]),x.units,x.cost??'',Math.round(x.sum*100)/100,...(weekly?[Math.round(x.units*WEEKS*100)/100]:[])])]})};
  draw()}

/* tab in the pupils' screen. X lives with that screen's data, and goes away with it. moved: [{cls, from, to, n}] from the two lists */
const freshTrack=()=>({S:[],M:[],AS:[],AM:[],inst:'',rows:[{cls:'',from:'1',to:'7',n:1,h1:'',h7:''}],Q:[]});
const GR={ז:'07',ח:'08',ט:'09',י:'10',יא:'11',יב:'12',יג:'13',יד:'14'};
const QA={grade:/^שכבה$/,major:/^(שם )?ה?מגמה( במוסד)?$/,mg:/^סמל ה?מגמה/,quota:/^מכסה מאושרת$/,placed:/^(סה[" ]*כ )?משובצים$/};
function trackTab(b,X,H,moved){
  const {esc,num,nf,nf0,ils,ils0,toast,readFile}=H,$=s=>b.querySelector(s);
  const insts=[...new Map(X.S.map(r=>[r.inst,r.iname])).entries()];if(!insts.some(([i])=>i===X.inst))X.inst=(insts[0]||[''])[0];
  const mine=L=>L.filter(r=>r.inst===X.inst),S=mine(X.S),R=X.S.length&&X.M.length?rates(S,mine(X.M),mine(X.AS),mine(X.AM)):null,ok=R&&!R.error,cur=S.filter(r=>r.m===S[0].calc),classes=[...new Set(cur.map(r=>r.cls))].sort(),tracks=[...new Set(cur.map(r=>r.trk).concat('1','7'))].sort((x,y)=>x-y);
  const L=X.rows.map(r=>{const c=String(r.cls),a=c&&hoursFor(cur,c,r.from),z=c&&hoursFor(cur,c,r.to),h1=r.h1!==''?num(r.h1):a?a.h:null,h7=r.h7!==''?num(r.h7):z?z.h:null,add=h1!=null&&h7!=null?h7-h1:null;return {r,a,z,h1,h7,add,v:ok&&add!=null&&c?trackValue(R,add):null}}),T=L.filter(x=>x.v),n=x=>num(x.r.n)||0;
  const all=(f)=>sum(T,x=>n(x)*f(x.v)),hasY=ok&&!!R.year,miss=L.filter(x=>x.r.cls&&x.add==null);
  const Q=quotas(X.Q,S),over=Q.filter(x=>x.over),PART=[['tuition','שכר לימוד'],['study','קרן השתלמות על שכר לימוד'],['extra','הבראה וביגוד, יוני ויולי'],['priv','מוכרים: פרטני ושהייה']];
  const file=(k,t,have)=>`<label class="f">${t}<input data-tf="${k}" type="file" accept=".csv,.xlsx,.xls,text/csv"><span class="note">${have.length?'נטען, חישוב '+esc(have[0].calc):'עוד לא נבחר'}</span></label>`;
  b.innerHTML=`<div class="calc"><div class="panel"><p class="note">כמה שווה תיקון של מסלול, למשל תלמיד שזכאי לחינוך מיוחד (מסלול 7) ודווח במסלול הרגיל (מסלול 1). כל התעריפים נלקחים מהקבצים של המוסד. הקבצים נקראים בדפדפן בלבד ולא נשמרים.</p>
     <div class="fl">${file('S','קובץ SACAL של החודש',X.S)}${file('M','קובץ MUCARIM של החודש',X.M)}${file('AS','קובץ SACAL של אוגוסט האחרון',X.AS)}${file('AM','קובץ MUCARIM של אוגוסט האחרון',X.AM)}${insts.length>1?`<label class="f">מוסד<select id="ti">${opts(insts.map(([i,x])=>[i,(x||'')+' '+i]),X.inst,esc)}</select></label>`:''}</div>
     <p class="note">קובצי אוגוסט דרושים רק לסכום השנתי: מהם נלקחת התוספת של יוני ויולי.</p>${R&&R.error?`<p role="alert"><b>${esc(R.error)}</b></p>`:''}${R&&R.yearError?`<p role="alert"><b>${esc(R.yearError)}</b></p>`:''}${ok&&R.hours>1?'<p class="note">בקובץ יש יותר מעלות אחת לשעה שבועית. החישוב לפי הראשונה.</p>':''}</div>
    <div class="res"><div class="lab">תוספת צפויה לשנה</div><div class="big">${T.length&&hasY?ils0(all(v=>v.year)):'—'}</div><dl><dt>לחודש</dt><dd>${T.length?ils0(all(v=>v.month)):'—'}</dd><dt>תלמידים</dt><dd>${nf0.format(sum(T,n))}</dd><dt>שעות שבועיות שנוספות</dt><dd>${nf.format(Math.round(all(v=>v.h)*100)/100)}</dd></dl><div class="row"><button class="btn l" type="button" id="tx">הורדת הטבלה, בלי שמות</button></div></div></div>
   <div class="sec"><h2>המעברים</h2><div class="scroll"><table class="rt"><thead><tr><th>כיתה</th><th>ממסלול</th><th>למסלול</th><th class="n">תלמידים</th><th class="n">שעות היום</th><th class="n">שעות אחרי</th><th class="n">לחודש, לתלמיד</th><th class="n">לשנה, לתלמיד</th><th><span class="vh">הסרה</span></th></tr></thead><tbody>${L.map((x,i)=>`<tr><td>${classes.length?`<select data-tr="${i}" data-k="cls" aria-label="כיתה, שורה ${i+1}">${opts([['','לבחירה'],...classes.map(c=>[c,c])],x.r.cls,esc)}</select>`:'<span class="note">קודם קובץ SACAL</span>'}</td>${['from','to'].map(k=>`<td><select data-tr="${i}" data-k="${k}" aria-label="${k==='from'?'ממסלול':'למסלול'}, שורה ${i+1}">${opts(tracks.map(c=>[c,c]),x.r[k],esc)}</select></td>`).join('')}<td class="n"><input data-tr="${i}" data-k="n" type="number" min="0" style="width:5em" value="${esc(x.r.n)}" aria-label="תלמידים, שורה ${i+1}"></td>${[['h1',x.h1,x.a],['h7',x.h7,x.z]].map(([k,v,s])=>`<td class="n"><input data-tr="${i}" data-k="${k}" type="number" min="0" step="0.01" style="width:5.5em" value="${esc(v??'')}" aria-label="${k==='h1'?'שעות היום':'שעות אחרי'}, שורה ${i+1}">${x.r[k]!==''?'<div class="note">הוקלד</div>':s&&!s.own?'<div class="note">לפי השכבה</div>':''}</td>`).join('')}<td class="n" dir="ltr">${x.v?ils(x.v.month):'—'}</td><td class="n" dir="ltr">${x.v&&x.v.year!=null?ils(x.v.year):'—'}</td><td><button class="btn g" type="button" data-td="${i}" aria-label="הסרה, שורה ${i+1}">הסרה</button></td></tr>`).join('')}</tbody></table></div>
     ${miss.length?`<p role="alert">לא נמצאו שעות בקובץ לכיתה ${esc(miss.map(x=>x.r.cls).join(', '))} באחד המסלולים. אפשר להקליד אותן.</p>`:''}
     <div class="row"><button class="btn g" type="button" id="ta">הוספת שורה</button>${moved.length?`<button class="btn g" type="button" id="tm">מילוי לפי ההשוואה מול המשרד (${nf0.format(sum(moved,x=>x.n))} תלמידים)</button>`:''}</div></div>
   ${T.length?`<div class="sec"><h2>ממה מורכב הסכום</h2><div class="scroll"><table><thead><tr><th>רכיב</th><th class="n">לחודש</th><th class="n">לשנה</th></tr></thead><tbody>${PART.map(([k,t])=>`<tr><td>${t}</td><td class="n" dir="ltr">${ils(all(v=>v.m[k]))}</td><td class="n" dir="ltr">${hasY?ils(all(v=>v.y[k])):'—'}</td></tr>`).join('')}</tbody><tfoot><tr><td>סה״כ</td><td class="n" dir="ltr">${ils(all(v=>v.month))}</td><td class="n" dir="ltr">${hasY?ils(all(v=>v.year)):'—'}</td></tr></tfoot></table></div>
     <p class="note">עלות שעה שבועית ${ils(R.hour)}. פרטני ושהייה הם ${nf.format(Math.round(R.ratio*10000)/100)}% משעות שכר הלימוד (${nf.format(R.units)} ש״ש), ולכן הם גדלים באותו יחס.${hasY?` שנה היא 10 חודשים, ועוד יוני (פי ${R.year.jun.toFixed(3)}) ויולי (פי ${R.year.jul.toFixed(3)}), לפי חישוב אוגוסט ${R.year.y}.`:''} זה אומדן, ולא מחליף את החישוב של משרד החינוך.</p></div>`:''}
   <div class="sec"><h2>מכסות של מגמות</h2><div class="fl"><label class="f">קובץ המגמות של המוסד (שכבה, מגמה, סמל מגמה, מכסה מאושרת, משובצים)<input id="tq" type="file" accept=".csv,.xlsx,.xls,text/csv"></label></div>
     ${Q.length?`<div class="scroll sec"><table><thead><tr><th>שכבה</th><th>מגמה</th><th class="n">מכסה מאושרת</th><th class="n">משובצים</th><th class="n">חריגה</th><th class="n">מתוקצבים במסלול 1</th><th>מצב</th></tr></thead><tbody>${Q.map(x=>`<tr class="${x.over?'ch':''}"><td>${esc(x.grade)}</td><td>${esc(x.major)} ${esc(x.mg)}</td><td class="n">${nf0.format(x.quota)}</td><td class="n">${nf0.format(x.placed)}</td><td class="n">${x.over||'—'}</td><td class="n">${x.reg==null?'—':nf0.format(x.reg)}</td><td>${!x.over?'תקין':x.risk==null?'חריגה. להשפעה על הכסף צריך קובץ SACAL':x.risk?'חריגה גם במסלול הרגיל. לבדוק אם כולם מתוקצבים':'חריגה, בלי השפעה כספית כרגע'}</td></tr>`).join('')}</tbody></table></div>${over.length?'<p class="note">שיבוץ מעבר למכסה המאושרת עלול לגרום לכך שמשרד החינוך לא יכיר בחלק מהתעודות הטכנולוגיות. גם כשאין השפעה כספית כדאי להתאים את המכסות, כדי שהתקציב לא ייפגע בשנה שבה לא יהיו תלמידים במסלול 7.</p>':''}`:''}</div>`;
  const redo=()=>trackTab(b,X,H,moved);
  b.querySelectorAll('[data-tf]').forEach(i=>i.onchange=async()=>{const f=i.files[0],k=i.dataset.tf;if(!f)return;try{const Z=(k==='S'||k==='AS'?sacal:mucarim)(await readFile(f),H);if(!b.isConnected)return;if(!Z||!Z.length)return toast('הקובץ לא נראה כמו קובץ '+(k==='S'||k==='AS'?'SACAL':'MUCARIM'));X[k]=Z;toast('הקובץ נטען');redo()}catch(er){toast(er.user||'אי אפשר לקרוא את הקובץ')}});
  if($('#ti'))$('#ti').onchange=e=>{X.inst=e.target.value;redo()};
  b.querySelectorAll('[data-tr]').forEach(i=>i.onchange=()=>{const r=X.rows[+i.dataset.tr],k=i.dataset.k;r[k]=i.value;if(k==='cls'||k==='from'||k==='to'){r.h1='';r.h7=''}
    const A=[...b.querySelectorAll('[data-tr]')];setTimeout(()=>{const j=A.indexOf(document.activeElement);redo();const x=b.querySelectorAll('[data-tr]')[j>=0?j:A.indexOf(i)];if(x)x.focus()},0)});
  b.querySelectorAll('[data-td]').forEach(x=>x.onclick=()=>{X.rows.splice(+x.dataset.td,1);if(!X.rows.length)X.rows=freshTrack().rows;redo()});
  $('#ta').onclick=()=>{X.rows.push(freshTrack().rows[0]);redo()};
  if($('#tm'))$('#tm').onclick=()=>{X.rows=moved.map(x=>({...freshTrack().rows[0],...x}));redo()};
  $('#tq').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const rows=await readFile(f),d=MosditPayments.detect(rows.map(r=>r.map(c=>bare(c).replace(/''/g,'"'))),QA,'quota');if(!b.isConnected)return;if(d.at<0||!['grade','quota','placed'].every(k=>d.map.includes(k)))return toast('לא נמצאו העמודות שכבה, מכסה מאושרת ומשובצים');
      X.Q=rows.slice(d.at+1).map(r=>{const o={};d.map.forEach((k,i)=>{if(k)o[k]=bare(r[i])});const g=(o.grade||'').replace(/["'׳\s]/g,'');return {grade:o.grade||'',g:GR[g]||g.padStart(2,'0'),major:o.major||'',mg:o.mg||'',quota:num(o.quota),placed:num(o.placed)}}).filter(x=>x.grade&&!/^סה/.test(x.grade));toast('הקובץ נטען');redo()}catch(er){toast(er.user||'אי אפשר לקרוא את הקובץ')}};
  $('#tx').onclick=()=>{if(!T.length)return toast('אין עדיין נתונים');const r2=v=>v==null?'':Math.round(v*100)/100;MosditExport.file({what:'שווי מעבר מסלול',count:T.length,name:'שווי מעבר מסלול '+R.calc.replace('/','-')+'.csv',table:[['כיתה','ממסלול','למסלול','תלמידים','שעות היום','שעות אחרי','לחודש לתלמיד','לשנה לתלמיד','לחודש','לשנה'],...T.map(x=>[x.r.cls,x.r.from,x.r.to,n(x),x.h1,x.h7,r2(x.v.month),r2(x.v.year),r2(n(x)*x.v.month),x.v.year==null?'':r2(n(x)*x.v.year)]),['סה"כ','','',sum(T,n),'','','','',r2(all(v=>v.month)),hasY?r2(all(v=>v.year)):'']]})}}

window.MosditMucarim={mucarim,sacal,latest,component,yearTotals,hoursFor,rates,trackValue,quotas,componentsTab,trackTab,freshTrack,reset:()=>Object.assign(st,{rows:[],files:[],year:0,code:0,weekly:null,msg:''})};
})();
