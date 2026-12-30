/* Mosdit calculators added Dec 2026: Mitar payments, position overrun,
   salary gross/net/cost, school cohorts and financial strength (computed on the server). Every calculator opens EMPTY: no institution's data
   is stored in the code. app.js calls window.MosditCalcs[id](main, topic, helpers).
   Before adding a calculator here, read CLAUDE.md: reuse or extend an existing one and the shared
   helpers in H (num, ils, readFile, csv, xlDate, findCol...) instead of writing new copies. */
(function(){
"use strict";

/* ===================================================================== */
/* 2. ניתוח תשלומי מיתר                                                    */
/* ===================================================================== */
/* Topic -> classification, from the user's sheet. Unknown topics can be classified on screen. */
const MITAR_CLASS={'אגרת שכפול יסודי':'שירותים','גפן - מוכש"ר':'שירותים','ה.נלוות ח.מיוחד-מוסד':'שירותים','הזנת יוח"א':'שירותים','העשרה ח.מיוחד-מוסד':'שירותים','הפרא רפואי - חרדי':'שירותים','חופש.מוכר.חנ"מ-חרדי':'מוכרים','מ.יובל מ. סגור-חרדי':'מוכרים','מוכר.סגור-ג.טיול-חרד':'מוכרים','מוכרים סגורים - חרדי':'מוכרים','מזכירים':'שירותים','מסיבות כית.וסל תרבות':'שירותים','סייעות כיתתיות':'מוכרים','סיעות כית.ב"ס חריגות':'מוכרים',"ע.סוצ'פרא רפואי-חרדי":'שירותים','רופא פרא רפואי-חרדי':'שירותים','שרותי היקף - ח.מיוחד':'שירותים','שרתים':'שירותים','תשלומי הורים חומרים':'שירותים','סל תלמיד לעולה-עי"ס':'מוכרים'};
/* year and month of a cell in any form that the files use: 09/2026, an Excel date, or a word when a CSV was saved again
   from Excel (אוג-19, Aug-19). y is '' and m is 0 when not found */
const MONTHS=['ינו|jan','פבר|feb','מרץ|מרס|mar','אפר|apr','מאי|may','יונ|jun','יול|jul','אוג|aug','ספט|sep','אוק|oct','נוב|nov','דצמ|dec'].map(x=>new RegExp('^\\s*('+x+')','i'));
function monthOf(v,xlDate){
  const t=String(v||''),s=t.trim(),xd=xlDate(s);if(xd)return{y:xd.getFullYear(),m:xd.getMonth()+1};
  const y=s.match(/(\d{4})/),y2=s.match(/[\/.\-](\d{2})$/),m=/^\s*(\d{1,2})[\/.\-]/.exec(t);
  return{y:y?+y[1]:y2?2000+ +y2[1]:'',m:m?+m[1]:MONTHS.findIndex(r=>r.test(t))+1}}
/* rows of a Mitar payments file, or null. y, m: year and month the payment is for; cy, cm: year and month it was calculated */
function mitarRows(rows,H){
  const {num,xlDate,findCol}=H,h=rows[0]||[],ci={y:findCol(h,['חודש תחולה']),c:findCol(h,['חודש חישוב']),s:findCol(h,['סמל מוטב']),t:findCol(h,['תאור נושא','תיאור נושא']),due:findCol(h,['סך הכל מגיע']),paid:findCol(h,['שולם']),ex:findCol(h,['יתרת ביצוע החודש'])};
  if(ci.y<0||ci.t<0||ci.ex<0)return null;
  if(rows.slice(1).some(r=>[ci.due,ci.paid,ci.ex].some(i=>i>=0&&MosditExport.point(r[i]))))throw Object.assign(new Error('comma'),{code:'comma'});
  const yr=s=>monthOf(s,xlDate).y,mo=s=>monthOf(s,xlDate).m;
  return rows.slice(1).map(r=>({y:yr(r[ci.y]),m:mo(r[ci.y]),cy:ci.c>=0?yr(r[ci.c]):'',cm:ci.c>=0?mo(r[ci.c]):0,sym:ci.s>=0?String(r[ci.s]||'').trim():'',topic:String(r[ci.t]||'').trim(),due:ci.due>=0?num(r[ci.due]):0,paid:ci.paid>=0?num(r[ci.paid]):0,exec:num(r[ci.ex])})).filter(r=>r.topic)}
/* several monthly files together; a month that repeats in another file is counted once.
   Codes are compared without leading zeros, which Excel drops */
/* ask: what is not clear in a file is asked. The strength screen does not ask yet */
async function mitarLoad(files,H,{ask=false}={}){
  const o={rows:[],files:0,dup:0,bad:[],big:false,comma:false},seen=new Set(),key=r=>[r.cy,r.cm,r.sym.replace(/^0+/,'')].join('|');
  for(const f of files){let rows=null,big='';try{rows=mitarRows(await H.readFile(f,0,{ask,fits:r=>mitarRows(r,H)}),H)}catch(e){if(e.code==='big'||e.code==='slow'){big=' (גדול מדי)';o.big=true}else if(e.code==='comma'){o.comma=true;big=' (סכומים עם פסיק במקום נקודה, כמו 1234,50. לתקן ל-1234.50 ולהעלות שוב)'}}
    if(rows&&new Set(rows.map(r=>r.topic)).size>1000)rows=null; // the Ministry has a few dozen topics
    if(!rows||!rows.length||files.length>1&&!rows[0].cy){o.bad.push(f.name+big);continue}
    const ks=[...new Set(rows.map(key))];if(rows[0].cy&&ks.every(k=>seen.has(k))){o.dup++;continue}
    o.rows=o.rows.concat(rows.filter(r=>!seen.has(key(r))));ks.forEach(k=>seen.add(k));o.files++}
  return o}
function mitar(m,t,H){
  const {reopen,esc,num,ils,ils0,nf,saveCalc,topicHead,topicHist,toast}=H;const $=s=>m.querySelector(s);
  const st={rows:[],cls:Object.assign({},MITAR_CLASS),year:''};
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl"><label class="f">קובצי תשלומים ממיתר (CSV או אקסל)<input id="mf" type="file" accept=".csv,.xlsx,.xls,text/csv" multiple></label><label class="f">שנה<select id="my"></select></label></div>
   <p class="note" id="msrc">העלו את קובץ התשלומים שמייצאים ממערכת מיתר, או כמה קבצים חודשיים יחד. הם נקראים בדפדפן בלבד ולא נשמרים. העמודות מזוהות לפי הכותרות: חודש תחולה, תאור נושא, סך הכל מגיע, שולם, יתרת ביצוע החודש.</p></div>
   <div class="res"><div class="lab">ביצוע בשנה <span id="myl"></span>, לפי חודש תחולה</div><div class="big" id="mbig">—</div><dl id="mdl"></dl><div class="row"><button class="btn l" id="msv">שמור בתיק</button></div></div></div>
   <div class="sec"><h2>לפי נושא</h2><p class="note">נושא שלא מופיע בטבלת הסיווג מסומן בצהוב. בחרו לו סיווג.</p><div class="scroll"><table><thead><tr><th>נושא</th><th>סיווג</th><th class="n">סך הכל מגיע</th><th class="n">שולם</th><th class="n">ביצוע</th></tr></thead><tbody id="mt"></tbody><tfoot id="mft"></tfoot></table></div></div><div class="sec panel tbi" id="mcmp"></div><div class="sec panel tbi" id="mrec"></div><div class="sec panel tbi" id="mgov"></div>`+topicHist(t);
  const rec=window.MitarReconcile.mount({el:$('#mrec'),H,rows:()=>st.rows,changed:()=>gov.refresh()}),gov=window.MosditMinistries.mount({el:$('#mgov'),H,shared:()=>rec.files()});
  const cmp=window.MitarMonths.mount({el:$('#mcmp'),H,rows:()=>st.rows});
  let out={},want='';
  const calc=()=>{const R=st.rows.filter(r=>String(r.y)===String(st.year));const by={};
    R.forEach(r=>{const k=r.topic;by[k]=by[k]||{due:0,paid:0,exec:0};by[k].due+=r.due;by[k].paid+=r.paid;by[k].exec+=r.exec});
    const tot={'מוכרים':0,'שירותים':0,'לא מסווג':0};let due=0,paid=0;
    $('#mt').innerHTML=Object.keys(by).sort().map(k=>{const c=st.cls[k]||'לא מסווג';tot[c]+=by[k].exec;due+=by[k].due;paid+=by[k].paid;
      return `<tr class="${st.cls[k]?'':'ch'}"><td>${esc(k)}</td><td><select data-k="${esc(k)}" aria-label="סיווג ${esc(k)}">${['לא מסווג','מוכרים','שירותים'].map(o=>`<option ${o===c?'selected':''}>${o}</option>`).join('')}</select></td><td class="n">${ils(by[k].due)}</td><td class="n">${ils(by[k].paid)}</td><td class="n">${ils(by[k].exec)}</td></tr>`}).join('')||'<tr><td colspan="5" class="note">אין נתונים. העלו קובץ.</td></tr>';
    const all=tot['מוכרים']+tot['שירותים']+tot['לא מסווג'];
    $('#mft').innerHTML=`<tr><td colspan="2">סה״כ</td><td class="n">${ils(due)}</td><td class="n">${ils(paid)}</td><td class="n">${ils(all)}</td></tr>`;
    $('#myl').textContent=st.year||'';$('#mbig').textContent=st.rows.length?ils0(all):'—';
    $('#mdl').innerHTML=st.rows.length?`<dt>מוכרים</dt><dd>${ils0(tot['מוכרים'])}</dd><dt>שירותים</dt><dd>${ils0(tot['שירותים'])}</dd><dt>לא מסווג</dt><dd>${ils0(tot['לא מסווג'])}</dd>`:'';
    out={all,tot}};
  const fillYears=()=>{const ys=[...new Set(st.rows.map(r=>r.y))].filter(Boolean).sort();const w=ys.find(y=>String(y)===String(want));if(w)st.year=w;want='';if(!ys.includes(st.year))st.year=ys[ys.length-1]||'';$('#my').innerHTML=ys.map(y=>`<option ${String(y)===String(st.year)?'selected':''}>${y}</option>`).join('');calc()};
  let load=0;
  $('#mf').onchange=async e=>{const fs=[...e.target.files],id=++load;e.target.value='';if(!fs.length)return;
    const d=await mitarLoad(fs,H,{ask:true});if(id!==load||!m.isConnected)return;if(!d.files){toast(d.comma?'בקובץ יש סכומים עם פסיק במקום נקודה, כמו 1234,50. תקנו ל-1234.50 והעלו שוב':fs.length>1?'אף קובץ לא נקרא':d.big?'הקובץ גדול מדי':'לא נמצאו בקובץ הכותרות של מיתר. בחרו את הקובץ כפי שירד ממיתר');return}
    st.rows=d.rows;$('#msrc').textContent=`נטענו ${d.rows.length} שורות מ-${d.files===1?'קובץ אחד':d.files+' קבצים'}. הנתונים בדפדפן בלבד.`+(d.dup?` ${d.dup===1?'קובץ כפול אחד לא נספר':d.dup+' קבצים כפולים לא נספרו'}.`:'')+(d.bad.length?` לא נקראו: ${d.bad.join(', ')}.`:'');fillYears();cmp.refresh();rec.refresh();toast('הנתונים נטענו')};
  $('#my').onchange=e=>{st.year=e.target.value;calc()};
  m.addEventListener('change',e=>{const k=e.target.dataset.k;if(k!=null){if(e.target.value==='לא מסווג')delete st.cls[k];else st.cls[k]=e.target.value;calc()}});
  $('#msv').onclick=()=>{if(!st.rows.length){toast('אין עדיין נתונים לשמירה');return}saveCalc(t.id,'ביצוע מיתר '+st.year,ils0(out.all),'מוכרים '+ils0(out.tot['מוכרים'])+' · שירותים '+ils0(out.tot['שירותים']),{_year:st.year,_cls:Object.fromEntries([...new Set(Object.keys(MITAR_CLASS).concat(Object.keys(st.cls)))].filter(k=>st.cls[k]!==MITAR_CLASS[k]).map(k=>[k,st.cls[k]||'']))})};
  calc();
  /* only the year and the changed classifications are saved, never the rows of the file */
  reopen(m,t,o=>{want=o._year;Object.entries(o._cls||{}).forEach(([k,c])=>{if(c)st.cls[k]=c;else delete st.cls[k]});
    $('#msrc').textContent=`נפתח חישוב שמור לשנת ${o._year}. בחרו שוב את קובץ התשלומים, והסיווגים שבחרתם יוחזרו.`});
}

/* ===================================================================== */
/* 3. היקף משרה וחריגות                                                   */
/* ===================================================================== */
/* the names are saved with a calculation: do not change them. The limits themselves are in staffrules.js. '' = nothing may be added */
const REFORM={'ללא רפורמה':'none','עוז':'oz','אופק יסודי':'ofek','אופק חטיבה':'ofek','מוחרג':''};
function staff(m,t,H){
  const {formState,reopen,esc,num,nf,saveCalc,topicHead,topicHist,toast}=H;const $=s=>m.querySelector(s);
  const TB=(window.MOSDIT_REFORMS||[]).map((x,i)=>({...x,name:x.name+(i===4||i===5?' (אימהות)':'')}));
  const ref=Object.keys(REFORM).map(r=>`<option>${esc(r)}</option>`).join('');
  const N=6,sc=v=>v.toLocaleString('he-IL',{maximumFractionDigits:4}); // a scope: 1.0305 is 103.05%
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><h2>שיבוץ קיים לפי מוסד</h2><p class="note">השורה הראשונה היא המוסד שבו רוצים לבדוק כמה עוד אפשר לשבץ. שאר השורות: מוסדות אחרים שבהם המורה כבר מועסק.</p>
   <div class="scroll"><table class="stf"><thead><tr><th>מוסד</th><th class="n">שעות במוסד</th><th class="n">היקף במוסד</th><th>רפורמה</th><th class="n">בסיס משרה</th></tr></thead><tbody>${Array.from({length:N},(_,i)=>`<tr><td><input data-i="${i}" data-c="n" style="width:6em" aria-label="שם מוסד ${i+1}"></td><td class="n"><input type="number" step="0.01" data-i="${i}" data-c="h" aria-label="שעות ${i+1}"></td><td class="n"><input type="number" step="0.00001" data-i="${i}" data-c="s" aria-label="היקף ${i+1}"></td><td><select data-i="${i}" data-c="r" aria-label="רפורמה ${i+1}">${ref}</select></td><td class="n" data-base="${i}"></td></tr>`).join('')}</tbody><tfoot id="sft"></tfoot></table></div>
   <p class="note">המרבי בלי אישור מיוחד: 140% בלי רפורמה, 131.5% בעוז לתמורה, ו-42 שעות שבועיות כשיש משרה באופק חדש. באופק חדש, בשני מוסדות ומעל 106%, מגישים בקשה. מנהל וסגן ראשון באופק חדש, ומנהל בעוז לתמורה: עד 100%. תוספת אם של 7% בעוז היא מעבר למרבי. מקור: ${MosditStaff.cite('scope')}.</p></div>
   <div class="res"><div class="lab">אפשר עוד לשבץ במוסד הראשון</div><div class="big" id="sbig">—</div><dl id="sdl"></dl><div class="row"><button class="btn l" id="ssv">שמור בתיק</button></div></div></div>
   <div class="sec panel"><h2>הרכב משרה לפי טבלת רפורמה</h2><div class="fl"><label class="f">טבלה<select id="tb">${TB.map((x,i)=>`<option value="${i}">${esc(x.name)}</option>`).join('')}</select></label><label class="f">שעות פרונטליות<input id="fh" type="number" step="0.01" inputmode="decimal"></label></div>
   <div class="scroll" style="margin-top:14px"><table><thead><tr><th><span class="vh">הרכב</span></th><th class="n">פרונטלי</th><th class="n">פרטני</th><th class="n">שהייה</th><th class="n">סה״כ</th><th class="n">היקף משרה</th></tr></thead><tbody id="ct"></tbody></table></div>
   <p class="note" id="csrc"></p><p class="note" id="cmom"></p>
   <p class="note">„הרכב מתוקן” הוא השורה הגבוהה ביותר בטבלה שסך השעות שלה נכנס בשעות שעוד אפשר לשבץ. החישוב זהה בעוז לתמורה ובאופק חדש.</p></div>`+topicHist(t);
  const R=Array.from({length:N},()=>({n:'',h:'',s:'',r:'ללא רפורמה'}));let out={};
  const calc=()=>{const base=R.map(r=>num(r.h)>0&&num(r.s)>0?num(r.h)/num(r.s):0);
    base.forEach((b,i)=>{$(`[data-base="${i}"]`).textContent=b?nf.format(Math.round(b*100)/100):''});
    const H0=R.reduce((s,r)=>s+num(r.h),0),S0=R.reduce((s,r)=>s+num(r.s),0);
    const used=R.filter((r,i)=>!i||num(r.s)>0||num(r.h)>0).map(r=>REFORM[r.r]),cap=used[0]===''&&!used.includes('ofek')?{scope:0}:MosditStaff.capOf(used);
    /* Ofek limits the weekly hours of all the jobs, the others limit their scope */
    const oh=R.slice(1).reduce((s,r)=>s+num(r.h),0),others=R.slice(1).reduce((s,r)=>s+num(r.s),0);
    const hrs=cap.hours?Math.max(0,cap.hours-oh):Math.max(0,cap.scope-others)*base[0],scope=base[0]?hrs/base[0]:0;
    const over=cap.hours?H0-cap.hours:S0-cap.scope,unit=cap.hours?' ש״ש':'';
    $('#sft').innerHTML=`<tr><td>סיכום</td><td class="n">${nf.format(H0)}</td><td class="n">${nf.format(Math.round(S0*100000)/100000)}</td><td>היקף מרבי</td><td class="n">${cap.hours?cap.hours+unit:sc(cap.scope)}</td></tr>`;
    const has=base[0]>0,front=has?MosditStaff.ozFront(base[0],scope):null;
    $('#sbig').textContent=has?nf.format(Math.round(hrs*100)/100)+' ש״ש':'—';
    $('#sdl').innerHTML=has?`<dt>היקף משרה לשיבוץ</dt><dd>${sc(scope)}</dd><dt>שעות לעובד הוראה (בכל המוסדות)</dt><dd>${nf.format(Math.round((hrs+R.slice(1).reduce((s,r)=>s+num(r.h),0))*100)/100)}</dd><dt>היקף כולל אחרי שיבוץ</dt><dd>${sc(scope+others)}</dd><dt>חריגה כרגע</dt><dd>${over>1e-6?'כן, '+sc(over)+unit:'לא'}</dd>`+(R[0].r==='עוז'?`<dt>פרונטלי מוצע (עוז לתמורה)</dt><dd>${front==null?'אין טבלה לבסיס המשרה הזה':nf.format(Math.round(front*100)/100)}</dd>`:''):'<dt>ממתין לנתונים</dt><dd>שעות והיקף במוסד הראשון</dd>';
    /* composition */
    const T=TB[+$('#tb').value];let rows='';
    if(T){const fh=num($('#fh').value);const pick=f=>T.rows.find(x=>x[0]===Math.round(f))||[...T.rows].reverse().find(x=>x[0]<=f)||null;
      const line=(l,x)=>{if(!x)return `<tr><td>${l}</td><td colspan="5" class="note">—</td></tr>`;const tot=x[0]+x[1]+x[2];return `<tr><td>${l}</td><td class="n">${nf.format(x[0])}</td><td class="n">${nf.format(x[1])}</td><td class="n">${nf.format(x[2])}</td><td class="n">${nf.format(tot)}</td><td class="n">${sc(tot/T.base+MosditStaff.momAdd(+$('#tb').value,x[0]))}</td></tr>`};
      let x1=$('#fh').value!==''?pick(fh):null;if(x1&&T.base&&/עוז/.test(T.name)){const c=MosditStaff.composition(T,fh);x1=[fh,c.ind,c.stay]}rows+=line('הרכב לפי השעות הפרונטליות',x1);
      if(x1&&has){let fit=null;for(const x of T.rows)if(x[0]+x[1]+x[2]<=hrs+1e-9)fit=x;rows+=line('הרכב מתוקן לפי השעות שעוד אפשר לשבץ',fit)}}
    $('#ct').innerHTML=rows;
    const from=MosditStaff.tableSource(+$('#tb').value);$('#csrc').innerHTML=from?'מקור הטבלה: '+MosditStaff.cite(from)+'.':'הטבלה לא הושוותה במלואה לטבלה רשמית.';
    $('#cmom').innerHTML=MosditStaff.momNote(+$('#tb').value);
    out={has,hrs,scope}};
  m.addEventListener('input',e=>{const i=e.target.dataset.i;if(i!=null){R[i][e.target.dataset.c]=e.target.value}calc()});
  m.addEventListener('change',calc);
  $('#ssv').onclick=()=>{if(!out.has){toast('אין עדיין נתונים לשמירה');return}saveCalc(t.id,'שיבוץ אפשרי · '+(R[0].n||'מוסד ראשון'),nf.format(Math.round(out.hrs*100)/100)+' ש״ש','היקף '+nf.format(Math.round(out.scope*1000)/1000),formState(m))};
  calc();reopen(m,t,null,()=>formState(m));
}

/* ===================================================================== */
/* 4. שכר ברוטו, נטו ועלות מעביד                                          */
/* ===================================================================== */
function salary(m,t,H){
  const {formState,reopen,esc,num,ils,saveCalc,topicHead,topicHist,toast}=H;const $=s=>m.querySelector(s);
  const EMP=[['tax','מס הכנסה'],['ni','ביטוח לאומי'],['health','מס בריאות'],['pen','קרן פנסיה'],['edu','קרן השתלמות']];
  const ER=[['ni','ביטוח לאומי'],['pen','קרן פנסיה'],['sev','פיצויים'],['edu','קרן השתלמות'],['oth','אחר']];
  /* a row: the name, the percent, and the amount it gives (the amounts are read out in the result) */
  const inp=(p,k,l)=>`<label class="f">${esc(l)} %<input type="number" step="0.01" inputmode="decimal" id="${p}-${k}"><span class="am" id="am-${p}-${k}" aria-hidden="true"></span></label>`;
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl"><label class="f">סוג עבודה<input id="wk"></label><label class="f">היקף משרה<input id="sc" type="number" step="0.01" inputmode="decimal"></label><label class="f">שכר ברוטו (₪)<input id="gr" type="number" inputmode="decimal"></label></div>
   <div id="cjob"></div>
   <h2 class="sec">ניכויים מהעובד (אחוז מהברוטו)</h2><div class="fl rates">${EMP.map(x=>inp('e',...x)).join('')}</div>
   <h2 class="sec">הפרשות המעסיק (אחוז מהברוטו)</h2><div class="fl rates">${ER.map(x=>inp('r',...x)).join('')}</div>
   <p class="note">את האחוזים ממלאים לפי סוג המשרה, לפי תלוש או לפי הטבלאות העדכניות. מס הכנסה וביטוח לאומי מדורגים לפי גובה השכר, ולכן מזינים אחוז ממוצע לעובד.</p></div>
   <div class="res"><div class="lab" id="nl">נטו לבנק</div><div class="big" id="nb">—</div><dl id="ndl"></dl><div class="row"><button class="btn l" id="nsv">שמור בתיק</button></div></div></div>`+topicHist(t);
  let out={};
  const calc=()=>{const g=num($('#gr').value);const p=k=>num($('#'+k).value)/100;
    const ded=EMP.reduce((s,x)=>s+g*p('e-'+x[0]),0),er=ER.reduce((s,x)=>s+g*p('r-'+x[0]),0);
    /* a wage after the end of the published national insurance rates: an empty field is not known, and is not shown as zero */
    const late=!!$('#cy')&&$('#cy').value===MosditContrib.NEXT,open=k=>late&&$('#'+k).value==='',part=['e-ni','e-health'].some(open)?', לפני ביטוח לאומי ומס בריאות':'',erPart=open('r-ni')?', בלי ביטוח לאומי':'';
    const net=g-ded,cost=g+er;out={g,net,cost,part,erPart};$('#nl').textContent='נטו לבנק'+part;
    $('#nb').textContent=g?ils(net):'—';
    $('#ndl').innerHTML=g?EMP.map(x=>`<dt>${esc(x[1])}</dt><dd>${/ni|health/.test(x[0])&&open('e-'+x[0])?'לא חושב':ils(g*p('e-'+x[0]))}</dd>`).join('')+`<dt class="sum">סך ניכויים${part}</dt><dd class="sum">${ils(ded)}</dd><dt>הפרשות המעסיק${erPart}</dt><dd>${ils(er)}</dd><dt class="end">עלות שכר למעסיק${erPart}</dt><dd class="end">${ils(cost)}</dd>`:'';
    [['e',EMP],['r',ER]].forEach(([k,L])=>L.forEach(x=>{const i=k+'-'+x[0];$('#am-'+i).textContent=g&&$('#'+i).value?ils(g*p(i)):''}))};
  window.MosditContrib.attach(m,H,()=>calc());
  m.querySelectorAll('input').forEach(i=>i.oninput=calc);
  $('#nsv').onclick=()=>{if(!out.g){toast('אין עדיין נתונים לשמירה');return}saveCalc(t.id,'שכר ברוטו '+ils(out.g)+($('#wk').value?' · '+$('#wk').value:''),ils(out.net)+' נטו'+out.part,'עלות '+ils(out.cost)+out.erPart,formState(m))};
  calc();reopen(m,t,null,()=>formState(m));
}

/* ===================================================================== */
/* 5. שנתונים לפי שכבה                                                    */
/* ===================================================================== */
const {GRADES,HEB,birthYear,schoolYear}=window.MosditCohort;   // years.js
function cohort(m,t,H){
  const {esc,topicHead}=H;const $=s=>m.querySelector(s);
  const cur=MosditScope.schoolYear()||schoolYear(new Date());
  m.innerHTML=topicHead(t)+`<div class="panel"><div class="fl"><label class="f">שנת לימודים<select id="sy">${Object.keys(HEB).map(y=>`<option value="${y}" ${+y===cur?'selected':''}>${HEB[y]} - ${y}</option>`).join('')}</select></label></div>
   <p class="note">שנתון = שנת הלידה הלועזית של רוב תלמידי השכבה. השנה הלועזית של שנת הלימודים היא השנה שבה היא מסתיימת.</p>
   <div class="scroll" style="margin-top:14px"><table><thead><tr><th>שכבה</th><th class="n">שנתון</th></tr></thead><tbody id="ct"></tbody></table></div></div>`;
  const calc=()=>{const y=+$('#sy').value;$('#ct').innerHTML=GRADES.map((g,i)=>`<tr><td>${esc(g)}</td><td class="n">${birthYear(y,i)}</td></tr>`).join('')};
  $('#sy').onchange=calc;calc();
}

/* בדיקת מספרי זהות, חברה ועמותה (validate.js) */
function ids(m,t,H){const {esc,topicHead}=H;const V=window.MosditValidate;const $=s=>m.querySelector(s);
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl">
   <label class="f">סוג<select id="vk">${Object.entries(V.KINDS).filter(([,o])=>!o.own).map(([k,o])=>`<option value="${k}">${esc(o.name)}</option>`).join('')}</select></label>
   <label class="f">מספר<input id="vn" inputmode="numeric" dir="ltr" data-check="id" autocomplete="off"></label></div>
   <p class="note">אפשר להדביק כמה מספרים, אחד בכל שורה, בתיבה שלמטה.</p>
   <label class="f">רשימת מספרים<textarea id="vl" rows="5" dir="ltr"></textarea></label></div>
   <div class="res"><div class="lab">תוצאה</div><div class="big" id="vr">—</div><div class="note" id="vd"></div></div></div>
   <div class="sec" id="vt"></div>`;
  /* while typing, a short number is not called wrong; the answer comes when leaving the field. validate.js marks the field itself */
  const one=typing=>{const k=$('#vk').value,v=$('#vn').value;$('#vn').dataset.check=k;if(!typing)V.mark($('#vn'));let r=V.check(k,v);if(typing&&!r.ok&&V.partial(v))r={empty:true};
    $('#vr').textContent=r.empty?'—':r.ok?'תקין':'לא תקין';$('#vd').textContent=r.empty?'':r.ok?(r.value||''):r.msg};
  const many=typing=>{const k=$('#vk').value,ls=$('#vl').value.split(/\n+/).map(x=>x.trim()).filter(Boolean),end=ls[ls.length-1];
    if(typing&&end&&V.partial(end)&&!V.check(k,end).ok&&!/\n\s*$/.test($('#vl').value))ls.pop();
    if(!ls.length){$('#vt').innerHTML='';return}const rs=ls.map(x=>[x,V.check(k,x)]),bad=rs.filter(x=>!x[1].ok).length;
    $('#vt').innerHTML=`<h2>${ls.length} מספרים, ${bad} לא תקינים</h2><table class="rt"><tbody>${rs.map(([x,r])=>`<tr><td dir="ltr">${esc(x)}</td><td>${r.ok?'תקין':'לא תקין'}</td></tr>`).join('')}</tbody></table>`};
  $('#vk').onchange=()=>{one();many()};$('#vn').oninput=()=>one(true);$('#vn').onchange=()=>one();$('#vl').oninput=()=>many(true);$('#vl').onchange=()=>many();
}

/* ===================================================================== */
/* 6. איתנות פיננסית                                                      */
/* ===================================================================== */
/* Input form and display only. The score is computed on the server (Backend.strengthCalc). This repository is
   public, so weights, thresholds, norms and formulas must never be written here, not even in tests or comments.
   The server sends the breakdown to an admin only; an institution gets score, level and totals. */
const STRENGTH_KINDS=[['mukar','מוכר שאינו רשמי'],['tarbuti','תרבותי ייחודי'],['other','אחר']];
const STRENGTH_FIELDS=[
 ['רכוש',[['cash','מזומנים'],['deposits','פיקדונות לזמן קצר'],['grants','הקצבות לקבל'],['receivables','חייבים ויתרות חובה'],['fixed','רכוש קבוע נטו'],['longdep','פיקדונות לזמן ארוך']]],
 ['התחייבויות ונכסים בהגבלה',[['bank','אשראי והלוואות בנקאיות'],['suppliers','ספקים'],['staffdue','עובדים ומוסדות בגינם'],['accrued','הוצאות לשלם וזכאים אחרים'],['longterm','התחייבויות לזמן ארוך (כולל סיום יחסי עובד-מעביד)'],['restricted','נכסים בהגבלה']]],
 ['הכנסות',[['inc_moe','משרד החינוך: שכל״ם או תקצוב שוטף'],['inc_services','משרד החינוך: שירותים וקולות קוראים'],['inc_local','רשויות מקומיות'],['inc_don','תרומות'],['inc_dat','משרד הדתות'],['inc_welfare','משרד הרווחה'],['inc_other','הכנסות אחרות']]],
 ['הוצאות הפעילות',[['ex_teach','שכר עובדי הוראה'],['ex_outs','מיקור חוץ'],['ex_maint','אחזקה'],['ex_food','הזנה'],['ex_act','פעילות חינוכית ורווחה'],['ex_dep','פחת'],['ex_other','הוצאות אחרות']]],
 ['הנהלה וכלליות ומימון',[['ga_salary','שכר מינהלה'],['ga_prof','שכר מקצועי'],['ga_other','הוצאות הנהלה אחרות'],['finance','הוצאות מימון נטו (הכנסה נטו במינוס)',true]]],
 ['תנועה, לא חובה (לבדיקת התאמה למאזן)',[['mv_fixed_open','רכוש קבוע, יתרת פתיחה'],['mv_op_open','נכסים נטו לפעילות, יתרת פתיחה',true],['mv_purchase','רכישות רכוש קבוע']]]
];
const STRENGTH_TOTALS=[['income','סך ההכנסות'],['expenses','סך ההוצאות'],['surplus','עודף או גירעון'],['current_assets','רכוש שוטף'],['assets','סך הנכסים'],['current_liabilities','התחייבויות שוטפות'],['liabilities','סך ההתחייבויות'],['op','נכסים נטו לפעילות'],['net_assets','סך הנכסים נטו']];
/* What was typed or imported stays while the user looks at other screens: the form itself is kept, in this page's memory
   only (never in storage or on the server), until sign-out or until the page is closed. The form inside the audit screen
   (t.sub) is kept by audit.js. forget() also stops a file that is still being read from filling a form nobody sees. */
let kept=null;
const forget=()=>{if(kept)delete kept.box.dataset.keep;kept=null};
addEventListener('beforeunload',e=>{if(kept&&kept.dirty)e.preventDefault()});
function strength(page,t,H){
  if(t.sub)return strengthForm(page,t,H,t.typed||(()=>{}));
  const {esc,opens}=H,S=window.MosditScope,where=()=>S.label(S.tag());let old=kept;
  const put=(k,text,btn,ask,act)=>{const p=document.createElement('p');p.className='unote';p.setAttribute('role','status');p.innerHTML=`${text} <button class="link" type="button"${ask?` data-ask="${ask}"`:''}>${btn}</button>`;p.querySelector('button').onclick=act;page.querySelector('.lead').after(p)};
  const draw=box=>{page.innerHTML=H.topicHead(t)+H.topicHist(t);page.querySelector('.sec').before(box)};
  if(old&&old.used&&!opens(t.id)){draw(old.box);old.box.querySelectorAll('dialog[open]').forEach(d=>d.close());
    const w=old.where!==where()&&old.where;
    return put(old,!old.dirty?'<b>הטופס נשאר כמו שהיה.</b>':`<b>הנתונים שהוקלדו כאן קודם נשארו.</b>${w?` הם הוקלדו כשנבחר: ${esc(w)}.`:''} הם שמורים זמנית בדף הזה בלבד, ונמחקים ביציאה מהמערכת או בסגירת הדף. לשמירה קבועה לוחצים „חישוב” ואז „שמור בתיק”.`,'התחלה מחדש','כל מה שהוקלד בטופס ולא נשמר בתיק',()=>{forget();window.MosditApp.route()})}
  if(old&&!old.dirty){forget();old=null}
  const box=document.createElement('div'),k=kept={box,used:false,dirty:false,where:''};box.dataset.keep='1';draw(box);
  box.addEventListener('change',()=>{k.used=true}); // also a file that was read and not used yet
  strengthForm(box,t,H,on=>{k.used=true;k.dirty=on;k.where=where()});
  /* a saved calculation was opened over a form that was not saved */
  if(old)put(k,'<b>לפני הפתיחה היו כאן נתונים שלא נשמרו.</b>','חזרה אליהם','',()=>{kept=old;delete k.box.dataset.keep;window.MosditApp.route()});
}
function strengthForm(m,t,H,typed){
  const {formState,reopen,esc,num,nf,ils,ils0,saveCalc,topicHist,toast}=H;const $=s=>m.querySelector(s);
  const Y=[['cur','שנה אחרונה'],['prev','שנה קודמת']];
  const one=v=>Number(v).toLocaleString('he-IL',{minimumFractionDigits:1,maximumFractionDigits:1}),pc=v=>one(v*100)+'%';
  const head=(k,o)=>Y.map(([y,n])=>`<td class="n">${o(y,n)}</td>`).join('');
  m.innerHTML=window.StrengthImport.html(Y)+`<div class="calc"><div class="panel"><div class="fl"><label class="f">שם הגוף (לשמירה בתיק)<input id="fn" maxlength="80"></label><label class="f">סוג המוסד<select id="fk">${STRENGTH_KINDS.map(k=>`<option value="${k[0]}">${esc(k[1])}</option>`).join('')}</select></label></div>
   <p class="note">סכומים בש״ח. שדה ריק נחשב 0. השנה הקודמת לא חובה, והיא משמשת להשוואה. הנתונים נשלחים לשרת לחישוב, ונשמרים בו רק אם לוחצים „שמור בתיק”. מעבר למסך אחר לא מוחק את מה שהוקלד. יציאה מהמערכת או סגירת הדף מוחקות אותו.</p>
   <div class="scroll"><table class="rt"><thead><tr><th><span class="vh">סעיף</span></th>${Y.map(y=>`<th class="n">${y[1]}</th>`).join('')}</tr></thead><tbody>
   <tr><td>שנת הדוח</td>${head('year',(y,n)=>`<input type="number" min="2000" max="2100" data-y="${y}" data-k="year" aria-label="שנת הדוח, ${n}">`)}</tr>
   <tr><td>חודשי פעילות</td>${head('months',(y,n)=>`<select data-y="${y}" data-k="months" aria-label="חודשי פעילות, ${n}">${Array.from({length:12},(_,i)=>`<option>${12-i}</option>`).join('')}</select>`)}</tr>
   <tr><td>מקור הנתונים</td>${head('source',(y,n)=>`<select data-y="${y}" data-k="source" aria-label="מקור הנתונים, ${n}">${['דוח מבוקר','דוח סקור','מאזן בוחן'].map(o=>`<option>${o}</option>`).join('')}</select>`)}</tr>
   ${STRENGTH_FIELDS.map(([g,fs])=>`<tr class="hd"><th colspan="3">${esc(g)}</th></tr>`+fs.map(([k,l,neg])=>`<tr><td>${esc(l)}</td>${head(k,(y,n)=>`<input type="number" step="any" ${neg?'':'min="0"'} inputmode="${neg?'text':'decimal'}" data-y="${y}" data-k="${k}" data-a aria-label="${esc(l)}, ${n}">`)}</tr>`).join('')).join('')}
   </tbody></table></div><div class="row"><button class="btn" id="fgo" type="button">חישוב</button><span class="note" id="fst" role="status"></span></div></div>
   <div class="res"><div class="lab" id="fl1">ציון איתנות</div><div class="big" id="fb">—</div><dl id="fd"></dl><p class="note">אומדן פנימי. הקביעה הסופית היא של חשבות משרד החינוך.</p><div class="row"><button class="btn l" id="fsv" type="button">שמור בתיק</button></div></div></div>
   <div id="fr"></div>`+(t.sub?topicHist(t):'');
  let out=null,run=0,used=[];
  const table=(title,hd,rows,note)=>`<div class="sec"><h2>${title}</h2>${note?`<p class="note">${note}</p>`:''}<div class="scroll"><table><thead><tr>${hd.map((h,i)=>`<th${i?' class="n"':''}>${h||'<span class="vh">סעיף</span>'}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div></div>`;
  const tr=(cells,hot)=>`<tr class="${hot?'ch':''}">${cells.map((c,i)=>`<td${i?' class="n"':''}>${c}</td>`).join('')}</tr>`;
  const clear=msg=>{out=null;$('#fl1').textContent='ציון איתנות';$('#fb').textContent='—';$('#fd').innerHTML='';$('#fr').innerHTML='';$('#fst').textContent=msg||''};
  const collect=y=>{const o={};m.querySelectorAll(`[data-y="${y}"]`).forEach(e=>{const k=e.dataset.k;
      if(e.dataset.a!=null){if(e.value.trim()!=='')o[k]=num(e.value)}else o[k]=k==='months'?+e.value:e.value});return o};
  const filled=o=>STRENGTH_FIELDS.some(g=>g[1].some(f=>f[0] in o));
  const show=(r,adminNote)=>{const c=r.cur,p=r.prev,yn=(y,d)=>esc(y.year||d);
    $('#fl1').textContent='ציון איתנות'+(c.year?' · '+c.year:'')+(c.months<12?` · אומדן לפי ${c.months} חודשים`:'');
    $('#fb').textContent=one(c.score);
    $('#fd').innerHTML=`<dt>רמה</dt><dd style="direction:rtl">${esc(c.level)} · ${esc(c.level_name)}</dd>`+(p?`<dt>שנה קודמת</dt><dd style="direction:rtl">${one(p.score)} · רמה ${esc(p.level)}</dd><dt>שינוי בציון</dt><dd>${r.change>0?'+':''}${one(r.change)}</dd>`:'');
    const same=p&&p.months===c.months,ch=k=>{const a=p.summary[k],b=c.summary[k];return same&&a?pc((b-a)/Math.abs(a)):'—'};
    let h='';const warn=[[c,'שנה אחרונה'],[p,'שנה קודמת']].flatMap(([y,n])=>y?y.warnings.map(w=>n+': '+w):[]);
    if(warn.length)h+=`<div class="sec panel"><h2>לבדוק את הנתונים שהוזנו</h2><ul class="vlist">${warn.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></div>`;
    used=files.derived();if(used.length)h+=`<div class="sec panel"><h2>סכומים שהושלמו או פוצלו</h2><p class="note">הציון כולל סכומים שלא נלקחו ישירות מחשבון במאזן הבוחן:</p><ul class="vlist">${used.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`;
    if(r.insights)h+=`<div class="sec panel"><h2>נקודות לתשומת לב</h2>${r.insights.length?`<ul class="vlist">${r.insights.map(i=>`<li>${i.sev==='high'?'<b>דחוף:</b> ':''}${esc(i.text)}</li>`).join('')}</ul>`:'<p class="note">לא נמצאו נקודות חריגות.</p>'}</div>`;
    h+=table('סיכומים',['',yn(c,'שנה אחרונה')].concat(p?[yn(p,'שנה קודמת'),'שינוי']:[]),STRENGTH_TOTALS.map(([k,l])=>tr([esc(l),ils0(c.summary[k])].concat(p?[ils0(p.summary[k]),ch(k)]:[]))),p&&!same?'אחוז השינוי לא מוצג, כי שתי התקופות אינן באותו אורך.':'');
    const d=r.detail&&r.detail.cur;
    if(d){const dp=r.detail.prev;
      h+=table('הרכב הציון (למנהל בלבד)',['רכיב','ערך','נקודות','מתוך'].concat(dp?['שנה קודמת']:[]),d.components.map((x,i)=>tr([esc(x.name),esc(x.value),nf.format(x.points),x.max?nf.format(x.max):'—'].concat(dp?[nf.format(dp.components[i].points)]:[]),x.points<0)),d.raw<0?`הציון המלא לפני איפוס: ${nf.format(d.raw)}`:'');
      h+=table('מדדים נוספים, מחוץ לציון (למנהל בלבד)',['מדד','ערך','נורמה','מצב'],d.metrics.map(x=>tr([esc(x.name),x.value==null?'לא רלוונטי':pc(x.value),`<bdi dir="rtl">${esc(x.norm||'—')}</bdi>`,x.ok==null?'—':x.ok?'תקין':'חריגה'],x.ok===false)));
      if(d.split.length)h+=table('חלוקת תקציב משרד החינוך לפי סוג המוסד (למנהל בלבד)',['רכיב','חלק','סכום מיועד','בפועל','הפרש'],d.split.map(x=>tr([esc(x.name),pc(x.share),ils0(x.budget)].concat(x.actual==null?['—','—']:[ils0(x.actual),ils0(x.budget-x.actual)]))))}
    else if(adminNote)h+='<p class="note sec">פירוט הציון והתובנות מוצגים למנהל רק אחרי כניסה עם אימות דו-שלבי.</p>';
    $('#fr').innerHTML=h;$('#fst').textContent=p||!r.prevSent?'':'השנה הקודמת לא חושבה: חסרים בה נתונים.'};
  /* files (trial balance, audited report, Mitar) are read in the browser; only field totals go to the server */
  const files=window.StrengthImport.mount({m,H,fields:STRENGTH_FIELDS,Y,changed:msg=>{run++;typed(true);clear(msg)}});
  const go=async()=>{const stop=files.blocked();if(stop){clear(stop);return}
    const cur=collect('cur'),prev=collect('prev'),b=$('#fgo'),id=++run,here=()=>m.isConnected||!!m.dataset.keep;
    const bad=[...m.querySelectorAll('[data-a]')].find(e=>!e.checkValidity());
    if(bad){clear('יש שדה עם ערך לא תקין: '+bad.getAttribute('aria-label'));bad.focus();return}
    const hasPrev=filled(prev);b.disabled=true;clear('מחשב…');
    try{const r=await window.Backend.strengthCalc({kind:$('#fk').value,cur,prev:hasPrev?prev:null});
      if(id!==run||!here())return;
      if(r.status==='missing')clear('חסרים נתונים: כדי לחשב ציון צריך לפחות נכסים והכנסות בשנה האחרונה.');
      else if(r.status==='limit')clear('הגעתם למספר החישובים המרבי ליממה. נסו שוב מחר.');
      else{r.prevSent=hasPrev;let admin=false;if(!r.detail)try{admin=(await window.Backend.myProfile()).role==='admin'}catch(e){}
        if(id!==run||!here())return;show(r,admin);out=r}
    }catch(e){if(id===run&&here())clear(e&&e.code==='PGRST202'?'החישוב עוד לא הופעל בשרת.':e&&e.code==='42501'?'אין הרשאה לחישוב. התחברו מחדש, כולל אימות דו-שלבי אם הוא פעיל.':'החישוב נכשל. נסו שוב.')}
    finally{b.disabled=false}};
  /* any change makes the shown result stale, so it is removed */
  const stale=e=>{if(e.target.closest('[data-y],#fk,#fn'))typed(true);if(e.target.closest('[data-y],#fk')){run++;if(out||$('#fgo').disabled)clear('הנתונים השתנו. לחצו שוב על חישוב.')}};
  m.addEventListener('input',stale);m.addEventListener('change',stale);
  $('#fgo').onclick=go;
  $('#fsv').onclick=async()=>{if(!out){toast('אין עדיין תוצאה לשמירה');return}const c=out.cur,n=$('#fn').value.trim();
    const at=run,done=await saveCalc(t.id,['איתנות',c.year,n].filter(Boolean).join(' · '),one(c.score)+' · רמה '+c.level,(c.months<12?`אומדן לפי ${c.months} חודשים`:'אומדן')+' · עודף או גירעון '+ils0(c.summary.surplus)+(used.length?` · כולל ${used.length} סעיפים שהושלמו או פוצלו`:''),{...formState(form),_marks:files.marks()});if(done&&at===run)typed(false)};
  /* the import boxes above the form are not part of a saved calculation */
  const form=$('.calc');
  reopen(form,t,(o,c)=>{files.restore(o._marks);typed(false);clear(`בחישוב השמור: ${c.value}. הנתונים מולאו, ולחיצה על חישוב מציגה את כל הפירוט.`);return 'הנתונים מולאו בטופס. לחצו על חישוב כדי לראות שוב את הפירוט.'});
}

window.MitarData={CLASS:MITAR_CLASS,month:monthOf,rows:mitarRows,load:mitarLoad};
window.MosditStrength={reset:forget,FIELDS:STRENGTH_FIELDS};
window.MosditCalcs=Object.assign(window.MosditCalcs||{},{mitar,staff,salary,cohort,ids,strength});
})();
