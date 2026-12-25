/* contrib.js: types of contributions by kind of job: pension, severance, study fund and national insurance.
   Used by the salary calculator (fills its percentages) and by the staff screen. Public rates only, no person's data.
   Every rate has an official source and the date it was checked. When a rate changes, update it and its date here. */
(function(){
"use strict";
const SRC={
  btl:{t:'ביטוח לאומי, שיעורי דמי הביטוח לעובדים שכירים',u:'https://www.btl.gov.il/Insurance/Rates/Pages/%D7%9C%D7%A2%D7%95%D7%91%D7%93%D7%99%D7%9D%20%D7%A9%D7%9B%D7%99%D7%A8%D7%99%D7%9D.aspx',d:'נבדק 24.12.2026'},
  state:{t:'נציבות שירות המדינה, ביטוח פנסיוני',u:'https://www.gov.il/BlobFolder/reports/pension-insurance-2026-csc/he/pension-insurance-csc-2026.pdf',d:'01.2026'},
  pform:{t:'משרד החינוך, טופס א׳1 הפקדות לקרן פנסיה',u:'https://meyda.education.gov.il/files/Hashavut/tfasim/NsmKerenPensiaA1.pdf',d:'08.2025'},
  poh:{t:'משרד החינוך, הפרשות לפנסיה לעובדי הוראה',u:'https://poh.education.gov.il/administrative/salary/training-gemel/pension/',d:'נבדק 24.12.2026'},
  eform:{t:'משרד החינוך, טופס א׳4 קרן השתלמות לעובד הוראה',u:'https://meyda.education.gov.il/files/Hashavut/tfasim/NsmKerenHeshtlmotA4.pdf',d:'08.2025'},
  /* The order itself was read on a payroll company's site, not on gov.il. The screen says so. */
  order:{t:'צו ההרחבה להגדלת ההפרשות לביטוח פנסיוני, 23.05.2016',u:'https://www.hilan.co.il/מרכז-ידע/חקיקה/צווי-הרחבה/צו-הרחבה-בדבר-הגדלת-ההפרשות-לביטוח-פנסיוני-במשק/',d:'נוסח הצו באתר חילן, נבדק 24.12.2026'}
};
const cite=k=>`<a href="${encodeURI(decodeURI(SRC[k].u))}" target="_blank" rel="noopener noreferrer">${SRC[k].t}</a> (${SRC[k].d})`;

/* percent of the pensionable wage. cap: the order obliges only up to the average wage */
const AVG=13769;
const PENSION={
  state:{name:'פנסיה צוברת, תנאי עובדי המדינה',pen:7,rpen:7.5,sev:6,src:['state','pform'],note:'העובד בוחר ניכוי של 6% או 7%. מי שלא בחר, מנכים לו 6%.'},
  teach:{name:'פנסיה צוברת, עובדי הוראה',pen:7,rpen:7.5,sev:6.224,src:['poh','pform'],note:'פיצויים: 6.224% בקרן צוברת, לפי משרד החינוך. בקרן ותיקה 6%. העובד בוחר ניכוי של 6% או 7%, ומי שלא בחר, מנכים לו 6%.'},
  order:{name:'פנסיה לפי צו ההרחבה (המינימום בחוק)',pen:6,rpen:6.5,sev:6,cap:AVG,src:['order'],note:'חובה מגיל 21 לגבר ו-20 לאישה: אחרי שישה חודשי עבודה, או מהיום הראשון למי שהגיע עם ביטוח פנסיוני פעיל.'},
  budget:{name:'פנסיה תקציבית',pen:2,rpen:0,sev:0,src:['state'],note:'קיימת רק אצל מעסיק ציבורי, לעובדים ותיקים. המעסיק לא מפריש לקופה.'},
  none:{name:'בלי פנסיה',pen:0,rpen:0,sev:0,src:[],note:''}
};
const STUDY={
  teach:{name:'קרן השתלמות ייעודית לעובדי הוראה',edu:4.2,redu:8.4,src:['eform']},
  reg:{name:'קרן השתלמות רגילה',edu:2.5,redu:7.5,src:['eform','state']},
  none:{name:'בלי קרן השתלמות',edu:0,redu:0,src:[]}
};
/* kind of job -> its pension and study fund */
const JOBS=[
  ['teach','עובד הוראה, פנסיה צוברת','teach','teach'],
  ['teachreg','עובד הוראה בקרן השתלמות רגילה או מקוצרת (מגיל 55)','teach','reg'],
  ['teachold','עובד הוראה, פנסיה תקציבית','budget','teach'],
  ['adminst','עובד מינהלה, תנאים כמו עובדי המדינה','state','reg'],
  ['admin','עובד מינהלה ושירותים, המינימום בחוק','order','none'],
  ['wait','עובד שעוד לא זכאי לפנסיה','none','none']
].map(r=>({id:r[0],name:r[1],pension:r[2],study:r[3]}));
const FIELDS=['pen','edu','rpen','sev','redu'];
function rates(job){const j=JOBS.find(x=>x.id===job);if(!j)return null;const p=PENSION[j.pension],s=STUDY[j.study];
  return {pen:p.pen,edu:s.edu,rpen:p.rpen,sev:p.sev,redu:s.redu,cap:p.cap||0,src:[...new Set([...p.src,...s.src])],pension:p,study:s}}

/* ---------- national insurance and health, 2026 ---------- */
/* reduced rate up to LOW, full rate up to TOP. [reduced, full] in percent: employee, health, employer */
const LOW=7703,TOP=51910,UNTIL='2026-12-31';
const NI={
  reg:{name:'מגיל 18 עד גיל פרישה',ni:[1.04,7],health:[3.23,5.17],er:[4.51,7.6]},
  young:{name:'מתחת לגיל 18',ni:[0,0],health:[0,0],er:[.61,2.12]},
  wom:{name:'אישה, מגיל הפרישה שלה עד 67, בלי קצבת אזרח ותיק',ni:[.72,5.07],health:[3.23,5.17],er:[4.17,7.12]},
  mid:{name:'גיל 67 עד 70, בלי קצבת אזרח ותיק',ni:[.7,4.86],health:[3.23,5.17],er:[4.13,6.96]},
  old:{name:'מקבל קצבת אזרח ותיק',ni:[0,0],health:[0,0],er:[.61,2.12]}
};
const r2=v=>Math.round((v+Number.EPSILON)*100)/100;
function insurance(gross,status){const s=NI[status]||NI.reg,a=Math.min(gross,LOW),b=Math.max(0,Math.min(gross,TOP)-LOW),f=x=>r2(a*x[0]/100+b*x[1]/100);
  return {ni:f(s.ni),health:f(s.health),er:f(s.er)}}

/* o: {gross, base (pensionable wage, empty = gross), rates {pen,edu,rpen,sev,redu,cap}, status, later}. Income tax is not included.
   later: the wage is of a month after UNTIL. National insurance, and a pension above the old ceiling, are then null: not known, not zero. */
function calc(o){
  const g=Math.max(0,+o.gross||0),full=o.base===''||o.base==null?g:Math.max(0,+o.base||0),R=o.rates||{},pb=R.cap?Math.min(full,R.cap):full;
  const i=insurance(g,o.status),m=(b,p)=>r2(b*(+p||0)/100),x={gross:g,base:full,pbase:pb,capped:pb<full,pen:m(pb,R.pen),edu:m(full,R.edu),rpen:m(pb,R.rpen),sev:m(pb,R.sev),redu:m(full,R.redu),ni:i.ni,health:i.health,rni:i.er};
  if(o.later){x.ni=x.health=x.rni=x.ded=x.er=x.cost=null;if(x.capped)x.pen=x.rpen=x.sev=null;return x}
  x.ded=r2(x.pen+x.edu+x.ni+x.health);x.er=r2(x.rpen+x.sev+x.redu+x.rni);x.cost=r2(g+x.er);return x}
/* the national insurance table has an end date: the rates after it were not published when it was checked */
const stale=today=>today>UNTIL,YEAR=+UNTIL.slice(0,4);
const staleNote=today=>stale(today)?`<p class="note">מחושב לפי שיעורי הביטוח הלאומי של ${YEAR}, לשכר עד דצמבר ${YEAR}.</p>`:'<p class="note">שיעורי הביטוח הלאומי נכונים עד 31.12.2026. הארכת השיעורים ל-2027 עוד לא אושרה כשהטבלה נבדקה.</p>';
/* After UNTIL the user says which month the wage is for: a wage of 2026 is still calculated with the rates of 2026 */
const monthOptions=late=>options([['1',`ינואר ${YEAR+1} ואילך`],['',`עד דצמבר ${YEAR}`]],late?'1':'');
const LATER='<p class="note"><b>שיעורי הביטוח הלאומי לתקופה הזו עוד לא עודכנו במערכת, ולכן ביטוח לאומי ומס בריאות לא מחושבים.</b> את האחוזים אפשר להקליד לפי האתר של הביטוח הלאומי. עד אז הנטו והעלות מוצגים בלעדיהם.</p>';
const todayIL=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'});
const options=(L,v)=>L.map(([k,n])=>`<option value="${k}" ${k===v?'selected':''}>${n}</option>`).join('');
const jobOptions=v=>options([['','לבחירה'],...JOBS.map(j=>[j.id,j.name])],v),statusOptions=v=>options(Object.entries(NI).map(([k,x])=>[k,x.name]),v||'reg');
const about=(job,teach)=>{const r=rates(job);if(!r)return '';
  return `<p class="note">${r.pension.name}, ${r.study.name}. ${r.pension.note}${r.cap?` ההפרשה לפנסיה מחושבת עד השכר הממוצע במשק, ${AVG.toLocaleString('he-IL')} ₪ (2026).`:''}</p>${r.src.length?`<p class="note">מקור: ${r.src.map(cite).join(', ')}.</p>`:''}${/^teach/.test(job)||job==='adminst'?'<p class="note"><b>השיעורים האלה הם של עובדי המדינה. לא אומת שהם מחייבים גם מוסד מוכר שאינו רשמי, ולכן בודקים מול ההסכם או החוזה.</b></p>':''}`};

/* ---------- inside the salary calculator ---------- */
/* Fills the calculator's own percentage fields. Its calculation does not change. */
function attach(m,H,done){
  const {num}=H,box=m.querySelector('#cjob');if(!box)return;const $=s=>box.querySelector(s);
  box.innerHTML=`<h2 class="sec">מילוי האחוזים לפי סוג המשרה</h2><div class="fl"><label class="f">סוג המשרה<select id="cj">${jobOptions('')}</select></label><label class="f">מצב בביטוח לאומי<select id="cs">${statusOptions('reg')}</select></label><label class="f">שכר קובע לפנסיה (₪), אם שונה מהברוטו<input id="cb" type="number" inputmode="decimal"></label>${stale(todayIL())?`<label class="f">השכר הוא של<select id="cy">${monthOptions(true)}</select></label>`:''}</div>
   <div class="row"><button class="btn g" type="button" id="cf">מילוי האחוזים</button></div><div id="ca"></div>`;
  $('#cj').onchange=()=>{$('#ca').innerHTML=about($('#cj').value)};
  if($('#cy'))$('#cy').onchange=()=>done();
  $('#cf').onclick=()=>{const g=num(m.querySelector('#gr').value),r=rates($('#cj').value),later=!!($('#cy')&&$('#cy').value);if(!g||!r){H.toast(!r?'בחרו סוג משרה':'קודם ממלאים שכר ברוטו');return}
    const x=calc({gross:g,base:$('#cb').value,rates:r,status:$('#cs').value,later}),put=(id,v)=>{m.querySelector('#'+id).value=v==null?'':+(v/g*100).toFixed(4)};
    put('e-ni',x.ni);put('e-health',x.health);put('e-pen',x.pen);put('e-edu',x.edu);put('r-ni',x.rni);put('r-pen',x.rpen);put('r-sev',x.sev);put('r-edu',x.redu);
    $('#ca').innerHTML=about($('#cj').value)+(later?LATER+(x.capped?'<p class="note">השכר הקובע גבוה מהתקרה של השנה הקודמת, והתקרה החדשה לא עודכנה. לכן גם הפנסיה לא מולאה.</p>':''):staleNote(todayIL()))+`<p class="note">האחוזים מולאו לשכר של ${H.ils(g)}. אם השכר משתנה, לוחצים שוב. מס הכנסה ממלאים ידנית. מקור: ${cite('btl')}.</p>`;done()};
}
window.MosditContrib={SRC,cite,PENSION,STUDY,JOBS,FIELDS,NI,LOW,TOP,UNTIL,AVG,rates,insurance,calc,stale,staleNote,todayIL,monthOptions,LATER,jobOptions,statusOptions,about,attach};
})();
