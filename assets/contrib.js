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
  circ:{t:'משרד החינוך, חוזר לבעלויות תשפ״ז/5, קרן השתלמות לעובדי הוראה',u:'https://meyda.education.gov.il/files/Sherut/tashpaz5.pdf',d:'26.08.2026, נבדק 25.12.2026'},
  /* The order itself was read on a payroll company's site, not on gov.il. The screen says so. */
  order:{t:'צו ההרחבה להגדלת ההפרשות לביטוח פנסיוני, 23.05.2016',u:'https://www.hilan.co.il/מרכז-ידע/חקיקה/צווי-הרחבה/צו-הרחבה-בדבר-הגדלת-ההפרשות-לביטוח-פנסיוני-במשק/',d:'נוסח הצו באתר חילן, נבדק 24.12.2026'}
};
const cite=k=>`<a href="${encodeURI(decodeURI(SRC[k].u))}" target="_blank" rel="noopener noreferrer">${SRC[k].t}</a> (${SRC[k].d})`;

/* ---------- national insurance, health and the average wage, by date ---------- */
/* One entry for each period, the oldest first. An entry is never changed for a new year: a wage of 2026 is always calculated by the entry of 2026.
   low, top: where the reduced and the full rate end. avg: the average wage, the ceiling of the pension order. ni: [reduced, full] in percent.
   For a new year add an entry only after btl.gov.il published all of it. Until then a wage of that year is not calculated. */
const PERIODS=[
  {year:2026,from:'2026-01-01',until:'2026-12-31',low:7703,top:51910,avg:13769,ni:{
    reg:{name:'מגיל 18 עד גיל פרישה',ni:[1.04,7],health:[3.23,5.17],er:[4.51,7.6]},
    young:{name:'מתחת לגיל 18',ni:[0,0],health:[0,0],er:[.61,2.12]},
    wom:{name:'אישה, מגיל הפרישה שלה עד 67, בלי קצבת אזרח ותיק',ni:[.72,5.07],health:[3.23,5.17],er:[4.17,7.12]},
    mid:{name:'גיל 67 עד 70, בלי קצבת אזרח ותיק',ni:[.7,4.86],health:[3.23,5.17],er:[4.13,6.96]},
    old:{name:'מקבל קצבת אזרח ותיק',ni:[0,0],health:[0,0],er:[.61,2.12]}}}
];
const NEXT='next',LAST=PERIODS[PERIODS.length-1],NI=LAST.ni;
/* the period of a day, as the screens keep it: its year, or NEXT when it is after everything that was published */
const period=today=>today>LAST.until?NEXT:String((PERIODS.find(p=>today<=p.until)||LAST).year);
const table=when=>PERIODS.find(p=>String(p.year)===String(when));

/* percent of the pensionable wage. cap: the order obliges only up to the average wage.
   sev: severance is 8.33% by the decision of the institution, and not by the sources below. It is written for each kind, so that one can change alone.
   law: what the source itself writes. A check of the minimum in the law uses it, and not sev */
const PENSION={
  state:{name:'פנסיה צוברת, תנאי עובדי המדינה',pen:7,rpen:7.5,sev:8.33,law:6,src:['state','pform'],note:'העובד בוחר ניכוי של 6% או 7%. מי שלא בחר, מנכים לו 6%.'},
  teach:{name:'פנסיה צוברת, עובדי הוראה',pen:7,rpen:7.5,sev:8.33,law:6.224,src:['poh','pform'],note:'העובד בוחר ניכוי: 6% או 7% בטופס של משרד החינוך, או אחוז ביניהם לפי קביעת המוסד. מי שלא בחר, מנכים לו 6%. בקרן פנסיה ותיקה 7%.'},
  order:{name:'פנסיה לפי צו ההרחבה (המינימום בחוק)',pen:6,rpen:6.5,sev:8.33,law:6,cap:true,src:['order'],note:'חובה מגיל 21 לגבר ו-20 לאישה: אחרי שישה חודשי עבודה, או מהיום הראשון למי שהגיע עם ביטוח פנסיוני פעיל.'},
  budget:{name:'פנסיה תקציבית',pen:2,rpen:0,sev:0,src:['state'],note:'קיימת רק אצל מעסיק ציבורי, לעובדים ותיקים. המעסיק לא מפריש לקופה.'},
  none:{name:'בלי פנסיה',pen:0,rpen:0,sev:0,src:[],note:''}
};
const STUDY={
  teach:{name:'קרן השתלמות ייעודית לעובדי הוראה',edu:4.2,redu:8.4,src:['eform']},
  reg:{name:'קרן השתלמות רגילה',edu:2.5,redu:7.5,src:['eform','state']},
  none:{name:'בלי קרן השתלמות',edu:0,redu:0,src:[]}
};
/* A teacher without a study fund. The form of the Ministry that the circular links to */
const NOFUND='https://meyda.education.gov.il/files/sherut/topeskeren.pdf';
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
/* what is said wherever the severance is filled */
const sevNote=p=>p.sev&&p.law?`פיצויים: ${p.sev}%, לפי קביעת המוסד. במקורות שכאן כתוב ${p.law}%.`:'';
/* a teacher chooses the deduction, from 6% to 7%, and the lower one holds until then (the Ministry's form א׳1). MID: a percent between the two */
const MIN=6,MAX=7,MID='mid',PICKS=[['6','6%, גם למי שלא בחר'],['7','7%, וגם בקרן פנסיה ותיקה'],[MID,'אחוז אחר, בין 6% ל-7%']];
const inPick=v=>v>=MIN&&v<=MAX;
const picks=job=>JOBS.some(j=>j.id===job&&j.pension==='teach');
/* the choice is the percent itself, and is read from the card, so that nothing more is kept in it. '' = none, or a percent that cannot be chosen */
const picked=(job,r,num)=>{const v=num(r.pen);return picks(job)&&inPick(v)?String(v):''};
const choiceOf=pick=>!pick?'':PICKS.some(k=>k[0]===pick)?pick:MID;
function rates(job,pick){const j=JOBS.find(x=>x.id===job);if(!j)return null;const s=STUDY[j.study];let p=PENSION[j.pension];
  if(picks(job))p={...p,pen:inPick(+pick)?+pick:MIN};
  return {pen:p.pen,edu:s.edu,rpen:p.rpen,sev:p.sev,redu:s.redu,cap:!!p.cap,src:[...new Set([...p.src,...s.src])],pension:p,study:s}}

/* half an agora goes up: 7.5% of 5,001 is 375.075, which a computer keeps as slightly less */
const r2=v=>Math.round(v*100*(1+1e-13))/100;
function insurance(gross,status,T=LAST){const s=T.ni[status]||T.ni.reg,a=Math.min(gross,T.low),b=Math.max(0,Math.min(gross,T.top)-T.low),f=x=>r2(a*x[0]/100+b*x[1]/100);
  return {ni:f(s.ni),health:f(s.health),er:f(s.er)}}

/* o: {gross, base (pensionable wage, empty = gross), rates {pen,edu,rpen,sev,redu,cap}, status, when (a year of PERIODS or NEXT, empty = the last one
   published)}. Income tax is not included. For NEXT, national insurance and a pension above the last ceiling are null: not known, not zero. */
function calc(o){
  const next=o.when===NEXT,T=table(o.when)||LAST,g=Math.max(0,+o.gross||0),full=o.base===''||o.base==null?g:Math.max(0,+o.base||0),R=o.rates||{},pb=R.cap?Math.min(full,T.avg):full;
  const i=insurance(g,o.status,T),m=(b,p)=>r2(b*(+p||0)/100),x={gross:g,base:full,pbase:pb,capped:pb<full,pen:m(pb,R.pen),edu:m(full,R.edu),rpen:m(pb,R.rpen),sev:m(pb,R.sev),redu:m(full,R.redu),ni:i.ni,health:i.health,rni:i.er};
  if(next){x.ni=x.health=x.rni=x.ded=x.er=x.cost=null;if(x.capped)x.pen=x.rpen=x.sev=null;return x}
  x.ded=r2(x.pen+x.edu+x.ni+x.health);x.er=r2(x.rpen+x.sev+x.redu+x.rni);x.cost=r2(g+x.er);return x}
const day=d=>d.split('-').reverse().map(Number).join('.');
/* shown under a result: which year was used, and what is not known about the following one */
const periodNote=(when,today)=>{const T=table(when)||LAST;
  return T===LAST&&today<=T.until?`<p class="note">שיעורי הביטוח הלאומי נכונים עד ${day(T.until)}. השיעורים שאחרי התאריך הזה עוד לא פורסמו כשהטבלה נבדקה.</p>`:`<p class="note">מחושב לפי שיעורי הביטוח הלאומי של ${T.year}, לשכר עד דצמבר ${T.year}.</p>`};
/* the month of the wage is asked only when there is more than one answer: after the last period, or when two years are in the table */
const asks=today=>PERIODS.length>1||period(today)===NEXT;
const monthOptions=(when,today)=>options([...(period(today)===NEXT?[[NEXT,`ינואר ${LAST.year+1} ואילך`]]:[]),...PERIODS.slice().reverse().map((p,i,A)=>[String(p.year),i===A.length-1?`עד דצמבר ${p.year}`:`שנת ${p.year}`])],String(when));
const LATER='<p class="note"><b>שיעורי הביטוח הלאומי לתקופה הזו עוד לא עודכנו במערכת, ולכן ביטוח לאומי ומס בריאות לא מחושבים.</b> את האחוזים אפשר להקליד לפי האתר של הביטוח הלאומי. עד אז הנטו והעלות מוצגים בלעדיהם.</p>';
const todayIL=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'});
const options=(L,v)=>L.map(([k,n])=>`<option value="${k}" ${k===v?'selected':''}>${n}</option>`).join('');
const jobOptions=v=>options([['','לבחירה'],...JOBS.map(j=>[j.id,j.name])],v),pickOptions=v=>options([...(v?[]:[['','לפי האחוזים שהוקלדו']]),...PICKS],v),statusOptions=v=>options(Object.entries(NI).map(([k,x])=>[k,x.name]),v||'reg');
const about=(job,when)=>{const r=rates(job),T=table(when)||LAST;if(!r)return '';
  return `<p class="note">${r.pension.name}, ${r.study.name}. ${r.pension.note} ${sevNote(r.pension)}${r.cap?` ההפרשה לפנסיה מחושבת עד השכר הממוצע במשק, ${T.avg.toLocaleString('he-IL')} ₪ (${T.year}).`:''}</p>${r.src.length?`<p class="note">מקור: ${r.src.map(cite).join(', ')}.</p>`:''}${/^teach/.test(job)?`<p class="note">קרן השתלמות: העובד בוחר בין הקרן הייעודית לקרן רגילה, ויכול להצטרף בכל עת. ההפרשה מתחילה כשהצטרף ומסר את האישורים. מקור: ${cite('circ')}.</p>`:''}${/^teach/.test(job)||job==='adminst'?`<p class="note"><b>השיעורים האלה הם של עובדי המדינה. ${job==='adminst'?'לא אומת שהם מחייבים':'שיעורי קרן ההשתלמות מופיעים בחוזר לבעלויות, אבל לא אומת ששיעורי הפנסיה מחייבים'} גם מוסד מוכר שאינו רשמי, ולכן בודקים מול ההסכם או החוזה.</b></p>`:''}${job==='wait'?`<p class="note">לעובד הוראה: ההמתנה כאן היא לפנסיה בלבד. החוזר לא קובע תקופת המתנה לקרן השתלמות, ואם העובד הצטרף, ממלאים את אחוזי הקרן ביד. מקור: ${cite('circ')}.</p>`:''}`};
/* a teacher's card with no study fund: allowed only when the employee signed that they do not want one */
const fundNote=(job,edu,redu)=>/^teach/.test(job)&&!(edu>0&&redu>0)?`<p class="warnline"><b>${edu>0||redu>0?'ממולא רק צד אחד של קרן ההשתלמות.':'אין הפרשה לקרן השתלמות.'}</b> לפי משרד החינוך, אם עובד הוראה לא חתם על טופס שהוא לא רוצה להצטרף, המעסיק חייב להפריש. את הטופס החתום שומרים אצל הבעלות. <a href="${NOFUND}" target="_blank" rel="noopener noreferrer">הטופס של משרד החינוך</a>. מקור: ${cite('circ')}.</p>`:'';

/* ---------- inside the salary calculator ---------- */
/* Fills the calculator's own percentage fields. Its calculation does not change. */
function attach(m,H,done){
  const {num}=H,box=m.querySelector('#cjob'),today=todayIL();if(!box)return;const $=s=>box.querySelector(s),when=()=>$('#cy')?$('#cy').value:period(today);
  box.innerHTML=`<h2 class="sec">מילוי האחוזים לפי סוג המשרה</h2><div class="fl"><label class="f">סוג המשרה<select id="cj">${jobOptions('')}</select></label><label class="f" id="cp0" hidden>ניכוי הפנסיה שהעובד בחר<select id="cp">${pickOptions('6')}</select></label><label class="f" id="cp2" hidden>האחוז שהעובד בחר, בין 6 ל-7<input id="cp1" inputmode="decimal" maxlength="6" autocomplete="off"></label><label class="f">מצב בביטוח לאומי<select id="cs">${statusOptions('reg')}</select></label><label class="f">שכר קובע לפנסיה (₪), אם שונה מהברוטו<input id="cb" type="number" inputmode="decimal"></label>${asks(today)?`<label class="f">השכר הוא של<select id="cy">${monthOptions(period(today),today)}</select></label>`:''}</div>
   <div class="row"><button class="btn g" type="button" id="cf">מילוי האחוזים</button></div><div id="ca"></div>`;
  const ask=()=>{$('#cp0').hidden=!picks($('#cj').value);$('#cp2').hidden=$('#cp0').hidden||$('#cp').value!==MID};$('#cp').onchange=ask;
  $('#cj').onchange=()=>{ask();$('#ca').innerHTML=about($('#cj').value,when())};
  if($('#cy'))$('#cy').onchange=()=>done();
  $('#cf').onclick=()=>{const g=num(m.querySelector('#gr').value),mid=!$('#cp2').hidden,r=rates($('#cj').value,mid?num($('#cp1').value):$('#cp').value),w=when();if(mid&&!inPick(num($('#cp1').value))){H.toast('ממלאים אחוז בין 6 ל-7');$('#cp1').focus();return}
    if(!g||!r){H.toast(!r?'בחרו סוג משרה':'קודם ממלאים שכר ברוטו');return}
    const x=calc({gross:g,base:$('#cb').value,rates:r,status:$('#cs').value,when:w}),put=(id,v)=>{m.querySelector('#'+id).value=v==null?'':+(v/g*100).toFixed(4)};
    put('e-ni',x.ni);put('e-health',x.health);put('e-pen',x.pen);put('e-edu',x.edu);put('r-ni',x.rni);put('r-pen',x.rpen);put('r-sev',x.sev);put('r-edu',x.redu);
    $('#ca').innerHTML=about($('#cj').value,w)+(w===NEXT?LATER+(x.capped?'<p class="note">השכר הקובע גבוה מהתקרה של השנה הקודמת, והתקרה החדשה לא עודכנה. לכן גם הפנסיה לא מולאה.</p>':''):periodNote(w,today))+`<p class="note">האחוזים מולאו לשכר של ${H.ils(g)}. אם השכר משתנה, לוחצים שוב. מס הכנסה ממלאים ידנית. מקור: ${cite('btl')}.</p>`;done()};
}
window.MosditContrib={SRC,cite,PENSION,STUDY,JOBS,FIELDS,PICKS,MID,picks,picked,inPick,choiceOf,sevNote,pickOptions,NI,PERIODS,NEXT,LAST,period,table,rates,insurance,calc,asks,periodNote,todayIL,monthOptions,LATER,jobOptions,statusOptions,about,fundNote,attach};
})();
