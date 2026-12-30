/* ofek.js: Ofek Hadash screen with three parts: profile planning, promotion in grade, and the file for the first grade
   conversion. Built from the user's sheets "תכנון פרופיל" and "קובץ הכנת ממשק". The tables are in staffrules.js.
   Teachers' details stay in this page only: they are not saved in the browser and never sent to the server. */
(function(){
"use strict";
const S=window.MosditStaff,TABS=[['profile','תכנון פרופיל'],['promo','קידום בדרגה'],['conv','קובץ המרה לקביעת דרגה'],['jobs','נתוני משרה: שכר מול עושר']];
const ROLE=[['teacher','מורה'],['mgr','מנהל'],['dep','סגן ראשון']];
const opt=(L,v)=>L.map(o=>{const [k,n]=Array.isArray(o)?o:[o,o];return `<option value="${k}" ${k===v?'selected':''}>${n}</option>`}).join('');
const gradesOf=r=>r==='teacher'?S.GRADES:S.MGRADES;
const r2=v=>Math.round(v*100)/100;

/* ---------- profile ---------- */
/* Education text of the Ministry report -> key of S.EDU */
const eduKey=(deg,rank)=>{const d=String(deg||'').trim(),t=d+' '+(rank||'');return /^(MA|DR|BA)$/i.test(d)?d.toUpperCase():/בכיר/.test(t)?'senior':/בלתי מוסמך|בלמ/.test(t)?'none':/מוסמך/.test(t)?'cert':/אקדמא/.test(t)?'BA':''};
const gradeKey=g=>{g=String(g??'').replace(/\s/g,'').replace(/^\+(.+)$/,'$1+');if(/^\d(\.0+)?$/.test(g))return g[0];if(/^\d\.5$/.test(g))return g[0]+'+';return g};
const HEAD={sen:['ותק לחישוב פרופיל'],grade:['דרגה ברפורמה'],edu:['דרגת השכלה'],rank:['דירוג ברפורמה'],role:['תפקיד ניהולי'],cx:['רמת מורכבות'],here:['היקף משרה במוסד'],all:['היקף משרה ארצי'],max:['היקף משרה מקסימלי'],rep:['משקל אבסולוטי'],mon:['משקל חודשי'],last:['שם משפחה'],first:['שם פרטי'],from:['מחודש'],to:['עד חודש']};
function reportRows(rows,H){
  const {num,findCol}=H,h=rows.findIndex(r=>findCol(r,HEAD.sen)>=0&&findCol(r,HEAD.here)>=0);if(h<0)return null;
  const c={};for(const k in HEAD)c[k]=findCol(rows[h],HEAD[k]);const g=(r,k)=>c[k]>=0?String(r[c[k]]??'').trim():'';
  return rows.slice(h+1).filter(r=>g(r,'sen')||g(r,'grade')||g(r,'last')).map(r=>{const t=g(r,'role'),role=/סגן/.test(t)?/ראשון/.test(t)||!/שני|שלישי/.test(t)?'dep':'teacher':/מנהל/.test(t)?'mgr':'teacher';
    const grade=gradeKey(g(r,'grade'));
    return {name:(g(r,'last')+' '+g(r,'first')).trim(),role,edu:eduKey(g(r,'edu'),g(r,'rank')),grade,plan:grade,sen:num(g(r,'sen'))||'',cx:num(g(r,'cx'))||'',here:num(g(r,'here'))||'',all:num(g(r,'all'))||'',max:num(g(r,'max'))||'',rep:num(g(r,'rep'))||'',mon:g(r,'mon')===''?1:num(g(r,'mon'))}})}
const blank=()=>({name:'',role:'teacher',edu:'BA',grade:'1',plan:'1',sen:'',cx:'',here:'',all:'',max:'',rep:'',mon:1});
/* now and planned weight of one row. The report's weight wins over the table, and a planned grade changes it by the table's ratio. */
function evalRow(x,ahead,num){
  const now=S.weight({...x}),plan=S.weight({...x,grade:x.plan,sen:num(x.sen)+(ahead?1:0)}),rep=num(x.rep);
  const w=rep||now,p=rep?(now&&plan?rep*plan/now:rep):plan;
  /* a row with no grade is left out of the average, as in the Ministry report */
  const sc=w?S.counted(num(x.here),num(x.all),num(x.max))*x.mon:0;
  return {now,w,p:p==null?w:p,sc,gap:rep&&now&&Math.abs(rep-now)>.002}}
function profile(m,t,H){
  const {esc,num,nf,saveCalc,topicHist,toast,readFile}=H,$=s=>m.querySelector(s);let rows=[blank()],out={},fromFile=false,want=null,touched=false,turn=0;
  const f3=v=>v==null?'—':v.toLocaleString('he-IL',{minimumFractionDigits:3,maximumFractionDigits:3});
  m.innerHTML=`<div class="calc"><div class="panel"><label class="f">דוח פירוט חישוב פרופיל (אקסל או CSV), לא חובה<input id="of" type="file" accept=".xlsx,.csv,.xls"></label>
   <p class="note" id="om" role="status">אפשר לטעון את הדוח או להוסיף מורים ידנית. הנתונים נשארים בדף הזה בלבד ונמחקים ביציאה מהמערכת או בסגירת הדף.</p>
   <label class="check"><input type="checkbox" id="oy"><span>לתכנן לשנה הבאה: להוסיף שנת ותק לכל המורים</span></label></div>
   <div class="res"><div class="lab">משקל ממוצע מתוכנן</div><div class="big" id="ob">—</div><dl id="od"></dl><div class="row"><button class="btn l" id="os" type="button">שמור בתיק</button></div></div></div>
   <div class="sec"><h2>המורים</h2><div class="scroll"><table class="rt stt tight"><thead><tr><th>שם או כינוי</th><th>תפקיד</th><th>השכלה</th><th>ותק</th><th>דרגה</th><th>דרגה מתוכננת</th><th>מורכבות</th><th>היקף במוסד</th><th>היקף ארצי</th><th>היקף מרבי</th><th>משקל בדוח</th><th class="n">משקל</th><th class="n">מתוכנן</th><th class="n">משוקלל</th><th><span class="vh">פעולות</span></th></tr></thead><tbody id="ot"></tbody></table></div>
   <div class="row"><button class="btn g" id="oa" type="button">הוספת מורה</button><button class="btn g" id="oc" type="button" data-ask="כל השורות">ניקוי</button></div><div id="ow"></div>
   <p class="note">היקף משרה נכתב כשבר: 1 הוא משרה מלאה. מורכבות ממלאים רק למנהל ולסגן ראשון. כשההיקף הארצי גבוה מהמרבי, ההיקף במוסד נחתך באותו יחס. מורה בלי דרגה לא נכלל בממוצע.</p>
   <p class="note">טבלת המשקלים: ${S.cite('sheet')}. משקלי המורים נבדקו מול דוח של המשרד. משקלי מנהל וסגן ראשון חושבו מטבלת השכר ב${S.cite('chief')}, ותואמים, עד הפרש של אלפית, לשלושה משקלים בדוח של תשפ״ו. <b>לא אומת:</b> מנהל או סגן בלי תואר ראשון, ומנהל חטיבת ביניים בבית ספר שש-שנתי, שיש לו טבלה נמוכה יותר. עבורם כדאי למלא את המשקל שמופיע בדוח.</p></div>`+topicHist(t);
  const inp=(i,k,v,w,l,n)=>`<input data-i="${i}" data-k="${k}" value="${esc(v)}" style="width:${w}em" ${n?'inputmode="decimal"':''} aria-label="${l}, שורה ${i+1}">`;
  const draw=()=>{$('#ot').innerHTML=rows.map((x,i)=>{const G=[['','—'],...gradesOf(x.role).map(g=>[g,g])],mg=x.role!=='teacher';
    return `<tr><td>${inp(i,'name',x.name,9,'שם')}</td><td><select data-i="${i}" data-k="role" aria-label="תפקיד, שורה ${i+1}">${opt(ROLE,x.role)}</select></td><td><select data-i="${i}" data-k="edu" aria-label="השכלה, שורה ${i+1}">${opt([['','—'],...S.EDU],x.edu)}</select></td><td>${inp(i,'sen',x.sen,3.5,'ותק',1)}</td><td><select data-i="${i}" data-k="grade" aria-label="דרגה, שורה ${i+1}">${opt(G,x.grade)}</select></td><td><select data-i="${i}" data-k="plan" aria-label="דרגה מתוכננת, שורה ${i+1}">${opt(G,x.plan)}</select></td><td>${mg?`<select data-i="${i}" data-k="cx" aria-label="מורכבות, שורה ${i+1}">${opt([['','—'],...[1,2,3,4,5,6,7,8].map(n=>[String(n),n])],String(x.cx))}</select>`:''}</td><td>${inp(i,'here',x.here,5,'היקף במוסד',1)}</td><td>${inp(i,'all',x.all,5,'היקף ארצי',1)}</td><td>${inp(i,'max',x.max,4,'היקף מרבי',1)}</td><td>${inp(i,'rep',x.rep,5,'משקל בדוח',1)}</td><td class="n" data-w="${i}"></td><td class="n" data-p="${i}"></td><td class="n" data-s="${i}"></td><td><button class="btn g" type="button" data-del="${i}" data-ask="שורה ${i+1}" aria-label="הסרה: שורה ${i+1}">הסרה</button></td></tr>`}).join('');calc()};
  const calc=()=>{const ahead=$('#oy').checked;let sc=0,a=0,b=0,miss=0;const gaps=[];
    rows.forEach((x,i)=>{const e=evalRow(x,ahead,num);$(`[data-w="${i}"]`).textContent=f3(e.w||null);$(`[data-p="${i}"]`).textContent=f3(e.p||null);$(`[data-s="${i}"]`).textContent=e.sc?f3(e.sc*e.p):'—';
      if(num(x.here)&&!e.w)miss++;if(e.gap)gaps.push(i+1);sc+=e.sc;a+=e.sc*(e.w||0);b+=e.sc*(e.p||0)});
    out=sc?{sc,a:a/sc,b:b/sc,n:rows.filter(x=>num(x.here)).length}:{};
    $('#ob').textContent=sc?f3(out.b):'—';const near=v=>{const n=S.nearest(v);return `דרגה ${n.grade}, ותק ${n.sen}`};
    $('#od').innerHTML=sc?`<dt>משקל ממוצע היום</dt><dd>${f3(out.a)}</dd><dt>שינוי</dt><dd>${nf.format(r2((out.b/out.a-1)*100))}%</dd><dt>היקף משרה לחישוב</dt><dd>${f3(sc)}</dd><dt>היקף משוקלל מתוכנן</dt><dd>${f3(b)}</dd><dt>הדרגה והוותק הקרובים היום</dt><dd dir="rtl">${near(out.a)}</dd><dt>הקרובים לפי התכנון</dt><dd dir="rtl">${near(out.b)}</dd>`:'<dt>ממתין לנתונים</dt><dd dir="rtl">ותק, דרגה והיקף במוסד</dd>';
    $('#ow').innerHTML=[miss?`שורות עם היקף משרה שלא נכללות בממוצע, כי חסרים בהן דרגה, ותק, השכלה או מורכבות: ${miss}.`:'',gaps.length?`המשקל בדוח שונה מהטבלה בשורות ${gaps.join(', ')}. החישוב משתמש במשקל שבדוח.`:''].filter(Boolean).map(x=>`<p class="note warnline">${x}</p>`).join('')};
  const set=e=>{const i=e.target.dataset.i,k=e.target.dataset.k;if(i==null)return;const x=rows[i],same=x.plan===x.grade;x[k]=e.target.value;if(k!=='plan')touched=true;
    if(k==='role'){x.grade=x.plan=gradesOf(x.role)[0];x.rep='';draw()}
    else if(k==='grade'){if(same)x.plan=x.grade;draw();$(`[data-i="${i}"][data-k="grade"]`).focus()}else calc()};
  $('#ot').addEventListener('input',e=>{if(e.target.tagName==='INPUT')set(e)});$('#ot').addEventListener('change',e=>{if(e.target.tagName==='SELECT')set(e)});
  $('#ot').addEventListener('click',e=>{const d=e.target.dataset.del;if(d!=null){rows.splice(+d,1);if(!rows.length)rows=[blank()];draw()}});
  $('#oy').onchange=calc;$('#oa').onclick=()=>{rows.push(blank());draw()};$('#oc').onclick=()=>{rows=[blank()];fromFile=touched=false;want=null;$('#of').value='';draw()};
  $('#of').onchange=async e=>{const f=e.target.files[0],my=++turn;if(!f)return;try{const r=reportRows(await readFile(f,2000),H);if(my!==turn||!m.isConnected)return;
      if(!r||!r.length){$('#om').textContent='לא נמצאו בקובץ העמודות „ותק לחישוב פרופיל” ו„היקף משרה במוסד”. צריך את דוח פירוט חישוב הפרופיל.';return}
      /* the planned grades go over to the same teachers in the new report. Other typing is lost, so the user is asked */
      const plans=rows.filter(x=>x.name&&x.plan!==x.grade),typed=fromFile?touched:JSON.stringify(rows)!==JSON.stringify([blank()]);
      if(typed&&!await MosditBookCheck.replace('להחליף את השורות שבטבלה?',`יש בטבלה שורות שהוקלדו או תוקנו כאן. מספר השורות בטבלה: ${rows.length}, ובקובץ: ${r.length}. השורות יוחלפו, והדרגות המתוכננות יעברו למורים עם אותו שם.`)){e.target.value='';return}
      if(my!==turn||!m.isConnected)return;let moved=0;plans.forEach(x=>{const L=r.filter(y=>y.name===x.name&&y.grade===x.grade);if(L.length===1&&gradesOf(L[0].role).includes(x.plan)){L[0].plan=x.plan;moved++}});
      rows=r;fromFile=true;touched=false;let back=plans.length&&!want?moved===plans.length?' הדרגות המתוכננות נשארו.':` ${moved} מתוך ${plans.length} דרגות מתוכננות נשארו. לשאר אין בקובץ מורה עם אותו שם ודרגה.`:'';
      if(want){const ok=want.n===r.length;if(ok)want.plan.forEach(([i,g])=>{if(r[i]&&gradesOf(r[i].role).includes(g))r[i].plan=g});back=ok?' הדרגות המתוכננות של החישוב השמור הוחזרו. כדאי לוודא שזה אותו דוח.':' מספר השורות שונה מהחישוב השמור, ולכן הדרגות המתוכננות לא הוחזרו.';want=null}
      $('#om').textContent=`נטענו ${r.length} שורות. הנתונים בדף הזה בלבד.`+back;draw()}catch(er){$('#om').textContent=er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.'}};
  /* no names in what is saved, and no rows of a file: only the planned grades, to put back when the file is chosen again */
  const typed=()=>fromFile?{_n:rows.length,_plan:rows.map((x,i)=>[i,x.plan]).filter(([i,g])=>g!==rows[i].grade)}:{_rows:rows.map(({name,...x})=>x)};
  $('#os').onclick=()=>{if(!out.sc){toast('אין עדיין נתונים לשמירה');return}saveCalc(t.id,'פרופיל אופק חדש · '+out.n+' מורים','משקל '+f3(out.b),'היום '+f3(out.a)+' · היקף '+f3(out.sc),{...typed(),_ahead:$('#oy').checked})};
  draw();
  H.reopen(m,t,o=>{$('#oy').checked=!!o._ahead;
    if(Array.isArray(o.__rows)){rows=o.__rows;fromFile=!!o.__file;draw();return}
    if(Array.isArray(o._rows)){rows=o._rows.map(x=>({...blank(),...x,name:''}));draw();return 'השמות לא נשמרים, ולכן העמודה שלהם ריקה.'}
    want={n:o._n,plan:o._plan||[]};calc();return 'שורות מקובץ לא נשמרות. בחרו שוב את דוח הפרופיל, והדרגות המתוכננות יוחזרו.'},
    /* the rows with their names wait in this page's memory only */
    ()=>({...typed(),_ahead:$('#oy').checked,__rows:rows,__file:fromFile}));
}

/* ---------- promotion ---------- */
function promo(m,t,H){
  const {num,nf}=H,$=s=>m.querySelector(s);
  m.innerHTML=`<div class="calc"><div class="panel"><div class="fl"><label class="f">תפקיד<select id="pr">${opt([['teacher','מורה'],['mgr','מנהל או סגן']],'teacher')}</select></label>
   <label class="f">דרגה נוכחית<select id="pg">${opt(S.GRADES)}</select></label><label class="f">תאריך קבלת הדרגה<input id="pd" type="date"></label><label class="f">שעות פיתוח מקצועי שנצברו בדרגה<input id="ph" inputmode="decimal"></label>
   <label class="f">סוג הקידום<select id="pf"><option value="">דרגה מלאה</option><option value="1">חצי דרגה</option></select></label></div>
   <label class="check"><input type="checkbox" id="pv"><span>לא אקדמאי, מוסמך, עם 28 שנות ותק ומעלה</span></label>
   <p class="note">מקור: ${S.cite('promo')}. נדרשת גם הערכה מעצבת, ולפחות 30 שעות לימוד בכל שנה. מי שנמצא בחצי דרגה צריך מחצית מהזמן ומהשעות.</p></div>
   <div class="res"><div class="lab" id="pl">הקידום הבא</div><div class="big" id="pb">—</div><dl id="px"></dl></div></div>
   <div class="sec"><h2>התנאים לפי דרגה</h2><div class="scroll"><table><thead><tr><th>מדרגה</th><th>לדרגה</th><th class="n">חודשים בדרגה</th><th class="n">שעות פיתוח מקצועי</th></tr></thead><tbody id="pt"></tbody></table></div></div>`;
  const calc=()=>{const role=$('#pr').value,g=$('#pg').value,veteran=$('#pv').checked,p=S.promotion({role,grade:g,veteran,half:!!$('#pf').value}),d=$('#pd').value;
    $('#pt').innerHTML=gradesOf(role).filter(x=>!x.endsWith('+')).map(x=>[x,S.promotion({role,grade:x,veteran})]).filter(x=>x[1]).map(([x,q])=>`<tr class="${parseInt(g,10)===parseInt(x,10)||g[0]===x?'ch':''}"><td>${x}</td><td>${q.next}</td><td class="n">${q.months}</td><td class="n">${q.hours}</td></tr>`).join('');
    if(!p){$('#pb').textContent='—';$('#px').innerHTML='<dt>זו הדרגה הגבוהה ביותר</dt><dd></dd>';return}
    let when='',late=false;if(d){const [y,mo,da]=d.split('-').map(Number),x=new Date(y,mo-1+p.months,1);x.setDate(Math.min(da,new Date(x.getFullYear(),x.getMonth()+1,0).getDate()));when=x.toLocaleDateString('he-IL');late=x<=new Date()}
    const miss=Math.max(0,p.hours-num($('#ph').value));
    $('#pb').textContent='דרגה '+p.next;
    $('#px').innerHTML=`<dt>חודשים נדרשים בדרגה</dt><dd>${p.months}</dd><dt>שעות נדרשות</dt><dd>${p.hours}</dd><dt>שעות שחסרות</dt><dd>${nf.format(miss)}</dd>`+(when?`<dt>המועד המוקדם לפי הזמן בדרגה</dt><dd>${when}</dd><dt>מצב</dt><dd dir="rtl">${late?miss?'הזמן הושלם, חסרות שעות':'הזמן והשעות הושלמו':'הזמן עוד לא הושלם'}</dd>`:'')};
  $('#pr').onchange=()=>{$('#pg').innerHTML=opt(gradesOf($('#pr').value));calc()};
  ['pg','pd','ph','pf','pv'].forEach(i=>{$('#'+i).oninput=calc});calc();
}

/* ---------- file for the first grade conversion ---------- */
/* The columns of the user's sheet, in order. The site only prepares the file; the grade itself is set by the conversion. */
const CONV=['סמל מוטב','מספר זהות','שם מורה','כתובת המורה','עיר המורה','מיקוד המורה','חודש המרה','חודש הצטרפות לרפורמה','סמל המוסד בחודש ההצטרפות','שם המוסד בחודש ההצטרפות','סמל מוסד בחודש ההמרה','ותק בהוראה בחודש ההמרה','ותק צבאי בחודשים','ותק בניהול בחודש ההמרה','קביעות בניהול כן/לא','קביעות בייעוץ כן/לא','דרגת השכלה (דרגה של העולם הישן) בחודש ההמרה','דרגת השכלה (דרגה של העולם הישן) בחודש ההצטרפות','דרגת השכלה(דרגה של העולם הישן) נוכחית ואחרונה','תפקיד בחודש ההמרה','אחוז המשרה ביסודי בחודש ההמרה','אחוז משרה בחטיבת ביניים בחודש ההמרה','אחוז משרה ביסודי בבסיס 24 בחודש ההמרה','אחוז משרה בגן בחודש ההמרה','אחוז משרה בחינוך מיוחד בחודש ההמרה','אחוז משרה כללי בחודש ההמרה','אחוז משרה בהדרכה בחודש ההמרה','אחוז משרה בחטיבה צעירה בחודש ההצטרפות','יחידות גמולי השתלמות בחודש ההמרה','יחידות גמולי השתלמות בחודש דצמבר של שנת ההצטרפות','זכאות למקדם אם בחודש ההמרה','מחנך כיתה / רב בחודש ההמרה','לא בשימוש','שכר משולב בחודש ההמרה','הסכם שכר 87 בחודש ההמרה','תגבור 94 בחודש ההמרה','תוספת שכר 2001 בחודש ההמרה','תוספת שכר 2008 בחודש ההמרה','תוספת שכר 2011 בחודש ההמרה','גמול השתלמות בחודש ההמרה','שכר מינימום בחודש ההמרה','גמול פיצול בחודש ההמרה','גמול הכשרה בחודש ההמרה','גמול ניהול בחודש ההמרה','גמול יעוץ בחודש ההמרה','גמול חינוך כיתה בחודש ההמרה','גמול בגרות בחודש ההמרה','גמול בטחון בחודש ההמרה','גמול ריכוז בחודש ההמרה','גמול תואר בחודש ההמרה','גמול חינוך מיוחד בחודש ההמרה','הורדה למקסימום בחודש ההמרה','גמול רכוז השתלמות בחודש ההמרה','גמול רכוז סמים בחודש ההמרה*'];
const TEXTCOLS=10; /* columns up to here are identity and place; the rest are numbers */
/* What each field may hold, by its place in CONV, from the Ministry circular (SRC.conv in staffrules.js). An empty field goes out as 0. */
const LEN={0:9,1:9,2:30,3:25,4:20,5:9,8:6,9:20,10:6},YESNO=[14,15,30,31],ZERO=[26,27,32,40],WHOLE=[11,12,13],UNITS=[28,29],
  EDUCODE=[1,2,3,4,5,6,7,8,9,10,11,12,13,17,18,19],ROLECODE=[0,1,3,4,5,9,22,601];
const share=i=>i>=20&&i<=27; /* percentages of a job, up to three decimals; amounts and units have two */
/* 33,3 is not a number here: without the comma it would go out as 333 */
const plainNum=v=>/^-?[\d,]+(\.\d+)?$/.test(v)&&MosditExport.thousands(v);
/* One cell in the form the circular asks for. A value that breaks a rule stays as it is, and convCheck names it. */
function convCell(v,i){
  if(i<=TEXTCOLS){if(i===1)v=window.MosditValidate.check('id',v).value||v; // Excel drops the leading zero of an identity number
    v=v.replace(/\s+/g,' ');return [2,3,4,9].includes(i)?v.replace(/['’]/g,''):v}
  if(YESNO.includes(i)&&/^(כן|לא|true|false)$/i.test(v))return /^(כן|true)$/i.test(v)?'1':'0';
  if(!plainNum(v))return v;
  v=v.replace(/,/g,'');return i>=20?String(+(+v).toFixed(share(i)?3:2)):String(+v)}
function convRows(rows,H){
  const {findCol}=H,h=rows.findIndex(r=>findCol(r,[CONV[1]])>=0);if(h<0)return null;
  const ix=CONV.map(c=>findCol(rows[h],[c,c.replace('*','')])),ready=findCol(rows[h],['מוכן לשליחה']);
  const list=rows.slice(h+1).filter(r=>String(r[ix[1]]??'').trim());
  const on=r=>/^(true|1|כן|v|✓)$/i.test(String(r[ready]??'').trim());
  return {missing:CONV.filter((c,i)=>ix[i]<0),ready:ready>=0,skipped:ready>=0?list.filter(r=>!on(r)).length:0,
    rows:list.filter(r=>ready<0||on(r)).map(r=>ix.map((i,k)=>convCell(i<0?'':String(r[i]??'').trim(),k)))}}
function convCheck(r,num){
  const e=[],id=window.MosditValidate.check('id',r[1]);
  if(!id.ok)e.push('מספר זהות לא תקין');
  [6,7].forEach(i=>{if(!/^(19|20)\d{2}(0[1-9]|1[0-2])$/.test(r[i]))e.push(CONV[i]+': צריך שנה וחודש, למשל 202609')});
  [0,2,8,10,11,16,17,18,25,33].forEach(i=>{if(r[i]==='')e.push('חסר: '+CONV[i])});
  r.forEach((v,i)=>{const say=x=>e.push(CONV[i].replace('*','')+': '+x);
    if(v.includes('|'))say('אסור שיופיע בו הסימן |');
    if(v==='')return;
    if(LEN[i]&&v.length>LEN[i])say(`ארוך מדי, עד ${LEN[i]} תווים`);
    if(i<=TEXTCOLS){if(/(^|[,;\t])\s*[=+@-]/.test(v))say('סימן שאקסל קורא כנוסחה');if([0,5,8,10].includes(i)&&!/^\d+$/.test(v))say('ספרות בלבד');return}
    if(!plainNum(v)){say('לא מספר');return}
    const n=num(v);
    if(n<0)say('צריך ערך חיובי');
    else if(YESNO.includes(i)){if(n>1||n%1)say('כן או לא (1 או 0)')}
    else if(ZERO.includes(i)){if(n)say('לא בשימוש, צריך 0')}
    else if(WHOLE.includes(i)){if(n>99||n%1)say(i===12?'חודשים שלמים, עד 99':'שנים שלמות, עד 99')}
    else if(i>=16&&i<=18){if(!EDUCODE.includes(n))say('הקוד לא מופיע ברשימת דרגות ההשכלה')}
    else if(i===19){if(!ROLECODE.includes(n))say('הקוד לא מופיע ברשימת התפקידים')}
    else if(UNITS.includes(i)){if(n>24.75)say('עד 24.75 יחידות')}
    else if(n>=(share(i)?1000:1e5))say(share(i)?'עד שלוש ספרות לפני הנקודה':'עד חמש ספרות לפני הנקודה')});
  return e}
function conv(m,t,H){
  const {esc,num,toast,readFile}=H,$=s=>m.querySelector(s);let good=[];
  m.innerHTML=`<div class="panel"><p>הכנת הקובץ שממנו נקבעת הדרגה למורה שמצטרף לאופק חדש. המערכת בודקת את הנתונים ומסדרת אותם לפי המבנה של משרד החינוך, <b>ולא קובעת את הדרגה עצמה</b>.</p>
   <div class="row"><button class="btn g" id="ct" type="button">הורדת תבנית ריקה</button></div>
   <label class="f">הקובץ המלא (אקסל או CSV)<input id="cf" type="file" accept=".xlsx,.csv,.xls"></label>
   <p class="note" id="cm" role="status">בקובץ יש מספרי זהות ונתוני שכר. הוא נקרא בדפדפן בלבד, ולא נשמר ולא נשלח.</p>
   <div class="row"><button class="btn" id="cd" type="button" disabled>הורדת הקובץ</button></div>
   <p class="note">מקור המבנה: ${S.cite('conv')}. 54 עמודות מופרדות בסימן |, שדה ריק נרשם כ-0, וגרש נמחק משמות ומכתובות. <b>לפי החוזר, את הקובץ שנשלח מכינה תוכנת השכר.</b> הקובץ מכאן משמש להכנה ולהשוואה. לא נמצא חוזר חדש יותר, ולכן כדאי לשאול את תוכנת השכר אם המבנה השתנה.</p>
   <details><summary>הקודים של השכלה ותפקיד</summary><p class="note">השכלה: 1 דוקטור, 2 תואר שני, 3 תואר ראשון, 4 ביניים ג׳, 5 ביניים ב׳, 6 ביניים א׳, 7 בכיר, 8 מוסמך, 9 גננת מוסמכת, 10 בלתי מוסמך אא, 11 א+, 12 א, 13 ב, 17 ביניים בין תואר ראשון למוסמך, 18 מתמחה תואר ראשון, 19 מתמחה בכיר.</p><p class="note">תפקיד: 0 מורה, 1 מנהל, 3 סגן ראשון, 4 סגן שני, 5 סגן שלישי, 9 מנהל חטיבה צעירה, 22 רב, 601 רכז סמים.</p></details></div><div id="cr" class="sec"></div>`;
  $('#ct').onclick=()=>window.MosditExport.file({what:'תבנית המרה לאופק חדש',name:'תבנית המרה לאופק חדש.xlsx',table:[CONV],text:CONV.map((c,i)=>i).slice(0,TEXTCOLS),form:true});
  $('#cf').onchange=async e=>{const f=e.target.files[0];good=[];$('#cd').disabled=true;$('#cr').innerHTML='';if(!f)return;
    try{const d=convRows(await readFile(f,1e4),H);
      if(!d){$('#cm').textContent='לא נמצאה בקובץ העמודה „מספר זהות”. אפשר להתחיל מהתבנית הריקה.';return}
      if(d.missing.length){$('#cm').textContent='חסרות בקובץ עמודות: '+d.missing.join(', ')+'.';return}
      const ch=d.rows.map((r,i)=>[r,convCheck(r,num),i]),bad=ch.filter(x=>x[1].length);good=ch.filter(x=>!x[1].length).map(x=>x[0]);
      $('#cm').textContent=`${d.rows.length} מורים בקובץ, ${good.length} תקינים.`+(d.skipped?` ${d.skipped} שורות לא מסומנות „מוכן לשליחה” ולא נכללות.`:'');
      $('#cr').innerHTML=bad.length?`<h2>לתיקון</h2><div class="scroll"><table class="rt"><thead><tr><th>מורה</th><th>מה לתקן</th></tr></thead><tbody>${bad.map(([r,er,i])=>`<tr><td>${esc(r[2]||'שורה '+(i+1))}</td><td>${er.map(esc).join('<br>')}</td></tr>`).join('')}</tbody></table></div>`:'';
      $('#cd').disabled=!good.length;$('#cd').textContent=bad.length&&good.length?`הורדת ${good.length} התקינים`:'הורדת הקובץ'
    }catch(er){$('#cm').textContent=er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.'}};
  $('#cd').onclick=async()=>{await window.MosditExport.file({what:'קובץ המרה לאופק חדש',count:good.length,name:'המרה לאופק חדש.csv',type:'text/csv;charset=utf-8',body:'\uFEFF'+[CONV.join('|'),...good.map(r=>r.map(v=>v||'0').join('|'))].join('\r\n')})};
}

function ofek(m,t,H){
  m.innerHTML=H.topicHead(t)+`<div class="seg btabs" role="group" aria-label="חלקי המסך">${TABS.map(([k,n])=>`<button type="button" data-ot="${k}">${n}</button>`).join('')}</div><div id="obody"></div>`;
  const draw=k=>{m.querySelectorAll('[data-ot]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.ot===k));
    const o=m.querySelector('#obody'),b=o.cloneNode(false);o.replaceWith(b);({profile,promo,conv,jobs:MosditJobCheck.tab})[k](b,t,H)};
  m.querySelectorAll('[data-ot]').forEach(b=>b.onclick=()=>draw(b.dataset.ot));draw('profile')}
Object.assign(window.MosditCalcs,{ofek});
window.MosditOfek={reportRows,convRows,convCheck,evalRow};
})();
