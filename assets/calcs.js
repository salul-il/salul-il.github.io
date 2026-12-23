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
function mitar(m,t,H){
  const {esc,num,ils,ils0,nf,saveCalc,topicHead,topicHist,toast,readFile,xlDate,findCol}=H;const $=s=>m.querySelector(s);
  const st={rows:[],cls:Object.assign({},MITAR_CLASS),year:''};
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl"><label class="f">קובץ תשלומים ממיתר (CSV)<input id="mf" type="file" accept=".csv,text/csv"></label><label class="f">שנה<select id="my"></select></label></div>
   <p class="note" id="msrc">העלו את קובץ התשלומים שמייצאים ממערכת מיתר. הקובץ נקרא בדפדפן בלבד ולא נשמר. העמודות מזוהות לפי הכותרות: חודש תחולה, תאור נושא, סך הכל מגיע, שולם, יתרת ביצוע החודש.</p></div>
   <div class="res"><div class="lab">ביצוע בשנה <span id="myl"></span></div><div class="big" id="mbig">—</div><dl id="mdl"></dl><div class="row"><button class="btn l" id="msv">שמור בתיק</button></div></div></div>
   <div class="sec"><h2>לפי נושא</h2><p class="note">נושא שלא מופיע בטבלת הסיווג מסומן בצהוב. בחרו לו סיווג.</p><div class="scroll"><table><thead><tr><th>נושא</th><th>סיווג</th><th class="n">סך הכל מגיע</th><th class="n">שולם</th><th class="n">ביצוע</th></tr></thead><tbody id="mt"></tbody><tfoot id="mft"></tfoot></table></div></div>`+topicHist(t);
  const col=findCol;
  const yr=s=>{s=String(s||'').trim();let x;const xd=xlDate(s);if(xd)return xd.getFullYear();if(x=s.match(/(\d{4})/))return +x[1];if(x=s.match(/[\/.\-](\d{2})$/))return 2000+ +x[1];return ''};
  let out={};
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
  const fillYears=()=>{const ys=[...new Set(st.rows.map(r=>r.y))].filter(Boolean).sort();if(!ys.includes(st.year))st.year=ys[ys.length-1]||'';$('#my').innerHTML=ys.map(y=>`<option ${String(y)===String(st.year)?'selected':''}>${y}</option>`).join('');calc()};
  $('#mf').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const rows=await readFile(f);const h=rows[0]||[];
      const ci={y:col(h,['חודש תחולה']),t:col(h,['תאור נושא','תיאור נושא']),due:col(h,['סך הכל מגיע']),paid:col(h,['שולם']),ex:col(h,['יתרת ביצוע החודש'])};
      if(ci.y<0||ci.t<0||ci.ex<0){toast('לא נמצאו הכותרות הצפויות בקובץ');return}
      st.rows=rows.slice(1).map(r=>({y:yr(r[ci.y]),topic:String(r[ci.t]||'').trim(),due:ci.due>=0?num(r[ci.due]):0,paid:ci.paid>=0?num(r[ci.paid]):0,exec:num(r[ci.ex])})).filter(r=>r.topic);
      $('#msrc').textContent=`נטענו ${st.rows.length} שורות מהקובץ. הנתונים בדפדפן בלבד.`;fillYears();toast('הקובץ נטען')}catch(er){toast('לא ניתן לקרוא את הקובץ')}};
  $('#my').onchange=e=>{st.year=e.target.value;calc()};
  m.addEventListener('change',e=>{const k=e.target.dataset.k;if(k!=null){if(e.target.value==='לא מסווג')delete st.cls[k];else st.cls[k]=e.target.value;calc()}});
  $('#msv').onclick=()=>{if(!st.rows.length){toast('אין עדיין נתונים לשמירה');return}saveCalc(t.id,'ביצוע מיתר '+st.year,ils0(out.all),'מוכרים '+ils0(out.tot['מוכרים'])+' · שירותים '+ils0(out.tot['שירותים']))};
  calc();
}

/* ===================================================================== */
/* 3. היקף משרה וחריגות                                                   */
/* ===================================================================== */
const MAXSCOPE=[['ללא רפורמה',1.4],['עוז',1.25],['אופק יסודי',1.17],['אופק חטיבה',1.17],['מוחרג',0]];
function staff(m,t,H){
  const {esc,num,nf,saveCalc,topicHead,topicHist,toast}=H;const $=s=>m.querySelector(s);
  const TB=(window.MOSDIT_REFORMS||[]).map((x,i)=>({...x,name:x.name+(i===4||i===5?' (אימהות)':'')}));
  const ref=MAXSCOPE.map(r=>`<option>${esc(r[0])}</option>`).join('');
  const N=6;
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><h2>שיבוץ קיים לפי מוסד</h2><p class="note">השורה הראשונה היא המוסד שבו רוצים לבדוק כמה עוד אפשר לשבץ. שאר השורות: מוסדות אחרים שבהם המורה כבר מועסק.</p>
   <div class="scroll"><table><thead><tr><th>מוסד</th><th class="n">שעות במוסד</th><th class="n">היקף במוסד</th><th>רפורמה</th><th class="n">בסיס משרה</th></tr></thead><tbody>${Array.from({length:N},(_,i)=>`<tr><td><input data-i="${i}" data-c="n" style="width:9em" aria-label="שם מוסד ${i+1}"></td><td class="n"><input type="number" step="0.01" data-i="${i}" data-c="h" aria-label="שעות ${i+1}"></td><td class="n"><input type="number" step="0.00001" data-i="${i}" data-c="s" aria-label="היקף ${i+1}"></td><td><select data-i="${i}" data-c="r" aria-label="רפורמה ${i+1}">${ref}</select></td><td class="n" data-base="${i}"></td></tr>`).join('')}</tbody><tfoot id="sft"></tfoot></table></div></div>
   <div class="res"><div class="lab">אפשר עוד לשבץ במוסד הראשון</div><div class="big" id="sbig">—</div><dl id="sdl"></dl><div class="row"><button class="btn l" id="ssv">שמור בתיק</button></div></div></div>
   <div class="sec panel"><h2>הרכב משרה לפי טבלת רפורמה</h2><div class="fl"><label class="f">טבלה<select id="tb">${TB.map((x,i)=>`<option value="${i}">${esc(x.name)}</option>`).join('')}</select></label><label class="f">שעות פרונטליות<input id="fh" type="number" step="0.01" inputmode="decimal"></label></div>
   <div class="scroll" style="margin-top:14px"><table><thead><tr><th></th><th class="n">פרונטלי</th><th class="n">פרטני</th><th class="n">שהייה</th><th class="n">סה״כ</th><th class="n">היקף משרה</th></tr></thead><tbody id="ct"></tbody></table></div>
   <p class="note">„הרכב מתוקן״ הוא השורה הגבוהה ביותר בטבלה שסך השעות שלה נכנס בשעות שעוד אפשר לשבץ. הנוסחאות לאופק חדש בגיליון המקורי לא הושלמו; כאן הטבלאות של אופק חדש עובדות באותו אופן כמו עוז.</p></div>`+topicHist(t);
  const R=Array.from({length:N},()=>({n:'',h:'',s:'',r:'ללא רפורמה'}));let out={};
  const calc=()=>{const base=R.map(r=>num(r.h)>0&&num(r.s)>0?num(r.h)/num(r.s):0);
    base.forEach((b,i)=>{$(`[data-base="${i}"]`).textContent=b?nf.format(Math.round(b*100)/100):''});
    const H0=R.reduce((s,r)=>s+num(r.h),0),S0=R.reduce((s,r)=>s+num(r.s),0);
    const ofek=R.some(r=>/אופק/.test(r.r)&&num(r.s)>0);const key=ofek?R.find(r=>/אופק/.test(r.r)&&num(r.s)>0).r:R[0].r;
    const max=(MAXSCOPE.find(x=>x[0]===key)||[0,0])[1];
    $('#sft').innerHTML=`<tr><td>סיכום</td><td class="n">${nf.format(H0)}</td><td class="n">${nf.format(Math.round(S0*100000)/100000)}</td><td>היקף מקסימלי</td><td class="n">${nf.format(max)}</td></tr>`;
    const others=R.slice(1).reduce((s,r)=>s+num(r.s),0);const scope=Math.max(0,max-others);const hrs=scope*base[0];
    const has=base[0]>0;
    $('#sbig').textContent=has?nf.format(Math.round(hrs*100)/100)+' ש״ש':'—';
    $('#sdl').innerHTML=has?`<dt>היקף משרה לשיבוץ</dt><dd>${nf.format(Math.round(scope*1000)/1000)}</dd><dt>שעות לעובד הוראה (בכל המוסדות)</dt><dd>${nf.format(Math.round((hrs+R.slice(1).reduce((s,r)=>s+num(r.h),0))*100)/100)}</dd><dt>היקף כולל אחרי שיבוץ</dt><dd>${nf.format(Math.round((scope+others)*1000)/1000)}</dd><dt>חריגה כרגע</dt><dd>${S0>max?'כן, '+nf.format(Math.round((S0-max)*1000)/1000):'לא'}</dd>`+(R[0].r==='עוז'?`<dt>פרונטלי מוצע (עוז, לפי הגיליון)</dt><dd>${nf.format(Math.round((base[0]-16)*scope*100)/100)}</dd>`:''):'<dt>ממתין לנתונים</dt><dd>שעות והיקף במוסד הראשון</dd>';
    /* composition */
    const T=TB[+$('#tb').value];let rows='';
    if(T){const fh=num($('#fh').value);const pick=f=>T.rows.find(x=>x[0]===Math.round(f))||[...T.rows].reverse().find(x=>x[0]<=f)||null;
      const line=(l,x)=>{if(!x)return `<tr><td>${l}</td><td colspan="5" class="note">—</td></tr>`;const tot=x[0]+x[1]+x[2];return `<tr><td>${l}</td><td class="n">${nf.format(x[0])}</td><td class="n">${nf.format(x[1])}</td><td class="n">${nf.format(x[2])}</td><td class="n">${nf.format(tot)}</td><td class="n">${nf.format(Math.round(tot/T.base*10000)/10000)}</td></tr>`};
      const x1=$('#fh').value!==''?pick(fh):null;rows+=line('הרכב לפי השעות הפרונטליות',x1);
      if(x1&&has){let fit=null;for(const x of T.rows)if(x[0]+x[1]+x[2]<=hrs+1e-9)fit=x;rows+=line('הרכב מתוקן לפי השעות שעוד אפשר לשבץ',fit)}}
    $('#ct').innerHTML=rows;
    out={has,hrs,scope}};
  m.addEventListener('input',e=>{const i=e.target.dataset.i;if(i!=null){R[i][e.target.dataset.c]=e.target.value}calc()});
  m.addEventListener('change',calc);
  $('#ssv').onclick=()=>{if(!out.has){toast('אין עדיין נתונים לשמירה');return}saveCalc(t.id,'שיבוץ אפשרי · '+(R[0].n||'מוסד ראשון'),nf.format(Math.round(out.hrs*100)/100)+' ש״ש','היקף '+nf.format(Math.round(out.scope*1000)/1000))};
  calc();
}

/* ===================================================================== */
/* 4. שכר ברוטו, נטו ועלות מעביד                                          */
/* ===================================================================== */
function salary(m,t,H){
  const {esc,num,ils,saveCalc,topicHead,topicHist,toast}=H;const $=s=>m.querySelector(s);
  const EMP=[['tax','מס הכנסה'],['ni','ביטוח לאומי'],['health','מס בריאות'],['pen','קרן פנסיה'],['edu','קרן השתלמות']];
  const ER=[['ni','ביטוח לאומי'],['pen','קרן פנסיה'],['sev','פיצויים'],['edu','קרן השתלמות'],['oth','אחר']];
  const inp=(p,k,l)=>`<label class="f">${esc(l)} %<input type="number" step="0.01" inputmode="decimal" id="${p}-${k}"></label>`;
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl"><label class="f">סוג עבודה<input id="wk"></label><label class="f">היקף משרה<input id="sc" type="number" step="0.01" inputmode="decimal"></label><label class="f">שכר ברוטו (₪)<input id="gr" type="number" inputmode="decimal"></label></div>
   <h2 class="sec">ניכויים מהעובד (אחוז מהברוטו)</h2><div class="fl">${EMP.map(x=>inp('e',...x)).join('')}</div>
   <h2 class="sec">הפרשות מעביד (אחוז מהברוטו)</h2><div class="fl">${ER.map(x=>inp('r',...x)).join('')}</div>
   <p class="note">את האחוזים ממלאים לפי תלוש או לפי הטבלאות העדכניות. מס הכנסה וביטוח לאומי מדורגים לפי גובה השכר, ולכן מזינים אחוז ממוצע לעובד.</p></div>
   <div class="res"><div class="lab">נטו לבנק</div><div class="big" id="nb">—</div><dl id="ndl"></dl><div class="row"><button class="btn l" id="nsv">שמור בתיק</button></div></div></div>`+topicHist(t);
  let out={};
  const calc=()=>{const g=num($('#gr').value);const p=k=>num($('#'+k).value)/100;
    const ded=EMP.reduce((s,x)=>s+g*p('e-'+x[0]),0),er=ER.reduce((s,x)=>s+g*p('r-'+x[0]),0);
    const net=g-ded,cost=g+er;out={g,net,cost};
    $('#nb').textContent=g?ils(net):'—';
    $('#ndl').innerHTML=g?EMP.map(x=>`<dt>${esc(x[1])}</dt><dd>${ils(g*p('e-'+x[0]))}</dd>`).join('')+`<dt>סך ניכויים</dt><dd>${ils(ded)}</dd><dt>הפרשות מעביד</dt><dd>${ils(er)}</dd><dt>עלות שכר למעביד</dt><dd>${ils(cost)}</dd>`:''};
  m.querySelectorAll('input').forEach(i=>i.oninput=calc);
  $('#nsv').onclick=()=>{if(!out.g){toast('אין עדיין נתונים לשמירה');return}saveCalc(t.id,'שכר ברוטו '+ils(out.g)+($('#wk').value?' · '+$('#wk').value:''),ils(out.net)+' נטו','עלות '+ils(out.cost))};
  calc();
}

/* ===================================================================== */
/* 5. שנתונים לפי שכבה                                                    */
/* ===================================================================== */
const GRADES=['גן טרום חובה 3','גן טרום חובה 4','גן חובה','א','ב','ג','ד','ה','ו','ז','ח','ט','י','יא','יב','יג','יד'];
const HEB={2011:'תשע״א',2012:'תשע״ב',2013:'תשע״ג',2014:'תשע״ד',2015:'תשע״ה',2016:'תשע״ו',2017:'תשע״ז',2018:'תשע״ח',2019:'תשע״ט',2020:'תש״פ',2021:'תשפ״א',2022:'תשפ״ב',2023:'תשפ״ג',2024:'תשפ״ד',2025:'תשפ״ה',2026:'תשפ״ו',2027:'תשפ״ז',2028:'תשפ״ח',2029:'תשפ״ט',2030:'תש״ץ',2031:'תשצ״א',2032:'תשצ״ב',2033:'תשצ״ג',2034:'תשצ״ד',2035:'תשצ״ה'};
function cohort(m,t,H){
  const {esc,topicHead}=H;const $=s=>m.querySelector(s);
  const d=new Date(),cur=d.getMonth()>=8?d.getFullYear()+1:d.getFullYear();
  m.innerHTML=topicHead(t)+`<div class="panel"><div class="fl"><label class="f">שנת לימודים<select id="sy">${Object.keys(HEB).map(y=>`<option value="${y}" ${+y===cur?'selected':''}>${HEB[y]} - ${y}</option>`).join('')}</select></label></div>
   <p class="note">שנתון = שנת הלידה הלועזית של רוב תלמידי השכבה. השנה הלועזית של שנת הלימודים היא השנה שבה היא מסתיימת.</p>
   <div class="scroll" style="margin-top:14px"><table><thead><tr><th>שכבה</th><th class="n">שנתון</th></tr></thead><tbody id="ct"></tbody></table></div></div>`;
  const calc=()=>{const y=+$('#sy').value;$('#ct').innerHTML=GRADES.map((g,i)=>`<tr><td>${esc(g)}</td><td class="n">${y-4-i}</td></tr>`).join('')};
  $('#sy').onchange=calc;calc();
}

/* בדיקת מספרי זהות, חברה ועמותה (validate.js) */
function ids(m,t,H){const {esc,topicHead}=H;const V=window.MosditValidate;const $=s=>m.querySelector(s);
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl">
   <label class="f">סוג<select id="vk">${Object.entries(V.KINDS).map(([k,o])=>`<option value="${k}">${esc(o.name)}</option>`).join('')}</select></label>
   <label class="f">מספר<input id="vn" inputmode="numeric" dir="ltr" data-check="id" autocomplete="off"></label></div>
   <p class="note">אפשר להדביק כמה מספרים, אחד בכל שורה, בתיבה שלמטה.</p>
   <label class="f">רשימת מספרים<textarea id="vl" rows="5" dir="ltr"></textarea></label></div>
   <div class="res"><div class="lab">תוצאה</div><div class="big" id="vr">—</div><div class="note" id="vd"></div></div></div>
   <div class="sec" id="vt"></div>`;
  const one=()=>{const k=$('#vk').value,v=$('#vn').value;$('#vn').dataset.check=k;V.mark($('#vn'));const r=V.check(k,v);
    $('#vr').textContent=r.empty?'—':r.ok?'תקין':'לא תקין';$('#vd').textContent=r.empty?'':r.ok?(r.value||''):r.msg};
  const many=()=>{const k=$('#vk').value,ls=$('#vl').value.split(/\n+/).map(x=>x.trim()).filter(Boolean);
    if(!ls.length){$('#vt').innerHTML='';return}const rs=ls.map(x=>[x,V.check(k,x)]),bad=rs.filter(x=>!x[1].ok).length;
    $('#vt').innerHTML=`<h2>${ls.length} מספרים, ${bad} לא תקינים</h2><table class="rt"><tbody>${rs.map(([x,r])=>`<tr><td dir="ltr">${esc(x)}</td><td>${r.ok?'תקין':'לא תקין'}</td></tr>`).join('')}</tbody></table>`};
  $('#vk').onchange=()=>{one();many()};$('#vn').oninput=one;$('#vl').oninput=many;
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
function strength(m,t,H){
  const {esc,num,nf,ils,ils0,saveCalc,topicHead,topicHist,toast,readBook,findCol}=H;const $=s=>m.querySelector(s);
  const Y=[['cur','שנה אחרונה'],['prev','שנה קודמת']];
  const one=v=>Number(v).toLocaleString('he-IL',{minimumFractionDigits:1,maximumFractionDigits:1}),pc=v=>one(v*100)+'%';
  const head=(k,o)=>Y.map(([y,n])=>`<td class="n">${o(y,n)}</td>`).join('');
  m.innerHTML=topicHead(t)+`<div class="panel tbi"><h2>קליטת מאזן בוחן</h2><div class="fl"><label class="f">לאיזו שנה<select id="ty">${Y.map(y=>`<option value="${y[0]}">${y[1]}</option>`).join('')}</select></label><label class="f">קובץ מאזן בוחן (PDF, אקסל או CSV)<input id="tf" type="file" accept=".pdf,.xlsx,.xls,.csv"></label></div>
   <p class="note">השדות למטה מתמלאים לבד. הקובץ ושמות החשבונות נשארים בדפדפן, ולא נשלחים לשרת ולא נשמרים. קליטה מחליפה את מה שהוזן באותה שנה.</p><p id="ts" role="status"></p><div id="tr"></div></div>
  <div class="calc"><div class="panel"><div class="fl"><label class="f">שם הגוף (לשמירה בתיק)<input id="fn" maxlength="80"></label><label class="f">סוג המוסד<select id="fk">${STRENGTH_KINDS.map(k=>`<option value="${k[0]}">${esc(k[1])}</option>`).join('')}</select></label></div>
   <p class="note">סכומים בש״ח. שדה ריק נחשב 0. השנה הקודמת לא חובה, והיא משמשת להשוואה. הנתונים נשלחים לשרת לחישוב ולא נשמרים בו.</p>
   <div class="scroll"><table class="rt"><thead><tr><th></th>${Y.map(y=>`<th class="n">${y[1]}</th>`).join('')}</tr></thead><tbody>
   <tr><td>שנת הדוח</td>${head('year',(y,n)=>`<input type="number" min="2000" max="2100" data-y="${y}" data-k="year" aria-label="שנת הדוח, ${n}">`)}</tr>
   <tr><td>חודשי פעילות</td>${head('months',(y,n)=>`<select data-y="${y}" data-k="months" aria-label="חודשי פעילות, ${n}">${Array.from({length:12},(_,i)=>`<option>${12-i}</option>`).join('')}</select>`)}</tr>
   <tr><td>מקור הנתונים</td>${head('source',(y,n)=>`<select data-y="${y}" data-k="source" aria-label="מקור הנתונים, ${n}">${['דוח מבוקר','דוח סקור','מאזן בוחן'].map(o=>`<option>${o}</option>`).join('')}</select>`)}</tr>
   ${STRENGTH_FIELDS.map(([g,fs])=>`<tr class="hd"><th colspan="3">${esc(g)}</th></tr>`+fs.map(([k,l,neg])=>`<tr><td>${esc(l)}</td>${head(k,(y,n)=>`<input type="number" step="any" ${neg?'':'min="0"'} inputmode="${neg?'text':'decimal'}" data-y="${y}" data-k="${k}" data-a aria-label="${esc(l)}, ${n}">`)}</tr>`).join('')).join('')}
   </tbody></table></div><div class="row"><button class="btn" id="fgo" type="button">חישוב</button><span class="note" id="fst" role="status"></span></div></div>
   <div class="res"><div class="lab" id="fl1">ציון איתנות</div><div class="big" id="fb">—</div><dl id="fd"></dl><p class="note">אומדן פנימי. הקביעה הסופית היא של חשבות משרד החינוך.</p><div class="row"><button class="btn l" id="fsv" type="button">שמור בתיק</button></div></div></div>
   <div id="fr"></div>`+topicHist(t);
  let out=null,run=0;
  const table=(title,hd,rows,note)=>`<div class="sec"><h2>${title}</h2>${note?`<p class="note">${note}</p>`:''}<div class="scroll"><table><thead><tr>${hd.map((h,i)=>`<th${i?' class="n"':''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div></div>`;
  const tr=(cells,hot)=>`<tr class="${hot?'ch':''}">${cells.map((c,i)=>`<td${i?' class="n"':''}>${c}</td>`).join('')}</tr>`;
  const clear=msg=>{out=null;$('#fl1').textContent='ציון איתנות';$('#fb').textContent='—';$('#fd').innerHTML='';$('#fr').innerHTML='';$('#fst').textContent=msg||''};
  const collect=y=>{const o={};m.querySelectorAll(`[data-y="${y}"]`).forEach(e=>{const k=e.dataset.k;
      if(e.dataset.a!=null){if(e.value.trim()!=='')o[k]=num(e.value)}else o[k]=k==='months'?+e.value:e.value});return o};
  const filled=o=>STRENGTH_FIELDS.some(g=>g[1].some(f=>f[0] in o));
  const show=(r,adminNote)=>{const c=r.cur,p=r.prev,yn=(y,d)=>esc(y.year||d);
    $('#fl1').textContent='ציון איתנות'+(c.year?' · '+c.year:'')+(c.months<12?` · אומדן לפי ${c.months} חודשים`:'');
    $('#fb').textContent=one(c.score);
    $('#fd').innerHTML=`<dt>רמה</dt><dd style="direction:rtl">${c.level} · ${esc(c.level_name)}</dd>`+(p?`<dt>שנה קודמת</dt><dd style="direction:rtl">${one(p.score)} · רמה ${p.level}</dd><dt>שינוי בציון</dt><dd>${r.change>0?'+':''}${one(r.change)}</dd>`:'');
    const same=p&&p.months===c.months,ch=k=>{const a=p.summary[k],b=c.summary[k];return same&&a?pc((b-a)/Math.abs(a)):'—'};
    let h='';const warn=[[c,'שנה אחרונה'],[p,'שנה קודמת']].flatMap(([y,n])=>y?y.warnings.map(w=>n+': '+w):[]);
    if(warn.length)h+=`<div class="sec panel"><h2>לבדוק את הנתונים שהוזנו</h2><ul class="vlist">${warn.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></div>`;
    if(r.insights)h+=`<div class="sec panel"><h2>נקודות לתשומת לב</h2>${r.insights.length?`<ul class="vlist">${r.insights.map(i=>`<li>${i.sev==='high'?'<b>דחוף:</b> ':''}${esc(i.text)}</li>`).join('')}</ul>`:'<p class="note">לא נמצאו נקודות חריגות.</p>'}</div>`;
    h+=table('סיכומים',['',yn(c,'שנה אחרונה')].concat(p?[yn(p,'שנה קודמת'),'שינוי']:[]),STRENGTH_TOTALS.map(([k,l])=>tr([esc(l),ils0(c.summary[k])].concat(p?[ils0(p.summary[k]),ch(k)]:[]))),p&&!same?'אחוז השינוי לא מוצג, כי שתי התקופות אינן באותו אורך.':'');
    const d=r.detail&&r.detail.cur;
    if(d){const dp=r.detail.prev;
      h+=table('הרכב הציון (למנהל בלבד)',['רכיב','ערך','נקודות','מתוך'].concat(dp?['שנה קודמת']:[]),d.components.map((x,i)=>tr([esc(x.name),esc(x.value),nf.format(x.points),x.max?nf.format(x.max):'—'].concat(dp?[nf.format(dp.components[i].points)]:[]),x.points<0)),d.raw<0?`הציון המלא לפני איפוס: ${nf.format(d.raw)}`:'');
      h+=table('מדדים נוספים, מחוץ לציון (למנהל בלבד)',['מדד','ערך','נורמה','מצב'],d.metrics.map(x=>tr([esc(x.name),x.value==null?'לא רלוונטי':pc(x.value),`<bdi dir="rtl">${esc(x.norm||'—')}</bdi>`,x.ok==null?'—':x.ok?'תקין':'חריגה'],x.ok===false)));
      if(d.split.length)h+=table('חלוקת תקציב משרד החינוך לפי סוג המוסד (למנהל בלבד)',['רכיב','חלק','סכום מיועד','בפועל','הפרש'],d.split.map(x=>tr([esc(x.name),pc(x.share),ils0(x.budget)].concat(x.actual==null?['—','—']:[ils0(x.actual),ils0(x.budget-x.actual)]))))}
    else if(adminNote)h+='<p class="note sec">פירוט הציון והתובנות מוצגים למנהל רק אחרי כניסה עם אימות דו-שלבי.</p>';
    $('#fr').innerHTML=h;$('#fst').textContent=p||!r.prevSent?'':'השנה הקודמת לא חושבה: חסרים בה נתונים.'};
  /* ---- trial balance import: accounts are matched in the browser (trialbalance.js), only field totals go to the server ---- */
  const TB=window.TrialBalance,imp={},fixes={},SKIP=['skip','לא לכלול (הון ויתרות פתיחה)'];
  const FORM=STRENGTH_FIELDS.filter(g=>!g[1].some(f=>f[0].startsWith('mv_'))),label=k=>k==='skip'?SKIP[1]:FORM.flatMap(g=>g[1]).find(f=>f[0]===k)[1];
  const field=(y,k)=>m.querySelector(`[data-y="${y}"][data-k="${k}"]`),yname=y=>Y.find(x=>x[0]===y)[1],open=y=>imp[y]?imp[y].accounts.filter(a=>!a.k):[];
  const add=(y,a,s)=>{const v=TB.amount(a.k,a.net);if(v){const e=field(y,a.k);e.value=Math.round((num(e.value)+s*v)*100)/100}};
  const key=a=>a.code+'|'+a.name;
  const pick=(y,i)=>{const a=imp[y].accounts[i];return `<select data-ti="${i}" aria-label="סעיף לחשבון ${esc(a.name)}">${a.k?'':'<option value="">בחרו סעיף</option>'}${FORM.map(g=>`<optgroup label="${esc(g[0])}">${g[1].map(f=>`<option value="${f[0]}"${f[0]===a.k?' selected':''}>${esc(f[1])}</option>`).join('')}</optgroup>`).join('')}<option value="skip"${a.k==='skip'?' selected':''}>${SKIP[1]}</option></select>`};
  const trow=(y,i,why)=>{const a=imp[y].accounts[i];return `<tr class="${a.k?'':'ch'}"><td>${esc(a.code)}</td><td>${esc(a.name)}</td><td class="n">${ils(Math.abs(a.net))} ${a.net>0?'חובה':'זכות'}</td><td>${pick(y,i)}</td>${why?`<td>${esc(a.why)}</td>`:''}</tr>`};
  const ttable=(rows,why)=>`<div class="scroll"><table><thead><tr><th>חשבון</th><th>שם</th><th class="n">יתרה</th><th>סעיף</th>${why?'<th>למה לבדוק</th>':''}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  const showImp=()=>{const y=$('#ty').value,d=imp[y];if(!d){$('#ts').textContent='';$('#tr').innerHTML='';return}
    const ix=d.accounts.map((a,i)=>i),un=ix.filter(i=>!d.accounts[i].k),ck=ix.filter(i=>d.accounts[i].k&&d.accounts[i].why);
    $('#ts').innerHTML=`<b>${esc(yname(y))}: נקלטו ${d.accounts.length} חשבונות${d.name?' של '+esc(d.name):''}.</b> `+(un.length?`${un.length===1?'חשבון אחד לא זוהה':un.length+' חשבונות לא זוהו'}. בחרו להם סעיף לפני החישוב.`:'כל החשבונות שויכו לסעיפים.');
    const none=[['ex_dep','פחת'],['longterm','התחייבות לפיצויים והלוואות לזמן ארוך'],['grants','הקצבות לקבל'],['restricted','נכסים בהגבלה'],['ga_salary','שכר מינהלה']].filter(x=>!d.accounts.some(a=>a.k===x[0])).map(x=>x[1]);
    const notes=d.warn.concat(d.year?[]:['שנת הדוח לא מופיעה בקובץ. מלאו אותה בטופס.'],d.months?[]:['תקופת הדוח לא מופיעה בקובץ. בדקו את חודשי הפעילות בטופס.'],none.length?['לא נמצאו במאזן ונשארו ריקים: '+none.join(', ')+'. אם יש סכומים כאלה, הזינו אותם בטופס.']:[]);
    const by={};ix.forEach(i=>{const k=d.accounts[i].k;if(k)(by[k]=by[k]||[]).push(i)});
    $('#tr').innerHTML=(un.length?`<h3>חשבונות שלא זוהו</h3>${ttable(un.map(i=>trow(y,i,true)),true)}`:'')
      +(notes.length?`<h3>לתשומת לב</h3><ul class="vlist">${notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>`:'')
      +(ck.length?`<details${un.length?'':' open'}><summary>שויכו, וכדאי לבדוק (${ck.length})</summary>${ttable(ck.map(i=>trow(y,i,true)),true)}</details>`:'')
      +`<details><summary>כל החשבונות לפי סעיף (${d.accounts.length})</summary>${[...FORM.flatMap(g=>g[1].map(f=>f[0])),'skip'].filter(k=>by[k]).map(k=>`<h3>${esc(label(k))}${k==='skip'?'':' · '+ils(by[k].reduce((s,i)=>s+TB.amount(k,d.accounts[i].net),0))}</h3>${ttable(by[k].map(i=>trow(y,i)))}`).join('')}</details>`};
  $('#ty').onchange=showImp;
  let load=0;
  $('#tf').onchange=async e=>{const f=e.target.files[0],y=$('#ty').value,id=++load;e.target.value='';if(!f)return;
    $('#ts').textContent='קורא את הקובץ…';$('#tr').innerHTML='';
    try{const d=await TB.read(f,{readBook,findCol});if(id!==load||!m.isConnected)return;
      d.accounts.forEach(a=>{const k=fixes[key(a)];if(k){a.k=k;a.why=''}});
      imp[y]=d;run++;m.querySelectorAll(`[data-y="${y}"][data-a]`).forEach(x=>{x.value=''});
      d.accounts.forEach(a=>add(y,a,1));
      field(y,'year').value=d.year||'';field(y,'months').value=d.months>=1&&d.months<=12?d.months:12;field(y,'source').value='מאזן בוחן';
      if(d.months>12)d.months=0;
      if(d.name&&y==='cur')$('#fn').value=d.name.slice(0,80);
      $('#ty').value=y;showImp();clear('השדות מולאו מהמאזן. בדקו אותם ולחצו על חישוב.')
    }catch(er){if(id!==load||!m.isConnected)return;showImp();$('#ts').textContent=er&&er.user||'לא הצלחתי לקרוא את הקובץ. נסו לשמור אותו כאקסל (xlsx) ולקלוט שוב.'}};
  /* moving an account changes only the two fields involved, so amounts typed by hand are kept */
  $('#tr').addEventListener('change',e=>{const s=e.target.closest('[data-ti]');if(!s||!s.value)return;const y=$('#ty').value,a=imp[y].accounts[+s.dataset.ti];
    add(y,a,-1);a.k=s.value;a.why='';add(y,a,1);fixes[key(a)]=a.k;run++;
    const op=[...m.querySelectorAll('#tr details')].map(x=>x.open);showImp();const dd=[...m.querySelectorAll('#tr details')];if(dd.length===op.length)dd.forEach((x,i)=>{x.open=op[i]});
    clear('הנתונים השתנו. לחצו שוב על חישוב.')});
  const go=async()=>{const miss=Y.find(y=>open(y[0]).length);
    if(miss){clear('יש חשבונות במאזן הבוחן שלא שויכו לסעיף. בחרו להם סעיף למעלה.');$('#ty').value=miss[0];showImp();$('#tr select').focus();return}
    const cur=collect('cur'),prev=collect('prev'),b=$('#fgo'),id=++run;
    const bad=[...m.querySelectorAll('[data-a]')].find(e=>!e.checkValidity());
    if(bad){clear('יש שדה עם ערך לא תקין: '+bad.getAttribute('aria-label'));bad.focus();return}
    const hasPrev=filled(prev);b.disabled=true;clear('מחשב…');
    try{const r=await window.Backend.strengthCalc({kind:$('#fk').value,cur,prev:hasPrev?prev:null});
      if(id!==run||!m.isConnected)return;
      if(r.status==='missing')clear('חסרים נתונים: כדי לחשב ציון צריך לפחות נכסים והכנסות בשנה האחרונה.');
      else if(r.status==='limit')clear('הגעתם למספר החישובים המרבי ליממה. נסו שוב מחר.');
      else{r.prevSent=hasPrev;let admin=false;if(!r.detail)try{admin=(await window.Backend.myProfile()).role==='admin'}catch(e){}
        if(id!==run||!m.isConnected)return;show(r,admin);out=r}
    }catch(e){if(id===run&&m.isConnected)clear(e&&e.code==='PGRST202'?'החישוב עוד לא הופעל בשרת.':e&&e.code==='42501'?'אין הרשאה לחישוב. התחברו מחדש, כולל אימות דו-שלבי אם הוא פעיל.':'החישוב נכשל. נסו שוב.')}
    finally{b.disabled=false}};
  /* any change makes the shown result stale, so it is removed */
  const stale=e=>{if(e.target.closest('[data-y],#fk')){run++;if(out||$('#fgo').disabled)clear('הנתונים השתנו. לחצו שוב על חישוב.')}};
  m.addEventListener('input',stale);m.addEventListener('change',stale);
  $('#fgo').onclick=go;
  $('#fsv').onclick=()=>{if(!out){toast('אין עדיין תוצאה לשמירה');return}const c=out.cur,n=$('#fn').value.trim();
    saveCalc(t.id,['איתנות',c.year,n].filter(Boolean).join(' · '),one(c.score)+' · רמה '+c.level,(c.months<12?`אומדן לפי ${c.months} חודשים`:'אומדן')+' · עודף או גירעון '+ils0(c.summary.surplus))};
}

window.MosditCalcs={mitar,staff,salary,cohort,ids,strength};
})();
