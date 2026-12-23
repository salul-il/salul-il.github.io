/* trialbalance.js: reads a trial balance (xlsx, CSV or PDF) and assigns each account to a field of the strength form.
   Runs in the browser only; account names (they may be employees) are never sent or stored.
   An account that is not recognised gets no field: the user chooses. Never guess silently. No scoring rules here. */
(function(){
"use strict";
const flat=s=>String(s??'').replace(/["'״׳”“’‘`]/g,'').replace(/[\u200e\u200f\u202a-\u202e]/g,'').replace(/\s+/g,' ').trim();
const amt=v=>{let s=String(v??'').replace(/[₪,\s]/g,'');if(!s)return 0;let neg=false;
  if(/^\(.*\)$/.test(s)){neg=true;s=s.slice(1,-1)}if(/-$/.test(s)){neg=true;s=s.slice(0,-1)}
  const n=Number(s);return isFinite(n)?(neg?-n:n):NaN};
const r2=n=>Math.round(n*100)/100;

/* ---- table layout ---- */
const COLS={sort:['מיון','קוד מיון','קבוצת מיון'],code:['ח-ן','חשבון','מפתח','מפתח חשבון','מס חשבון','מספר חשבון','מס כרטיס','כרטיס','קוד חשבון'],
  name:['תיאור ח-ן','תאור ח-ן','שם חשבון','שם החשבון','תיאור','תאור','תיאור חשבון','תאור חשבון','שם כרטיס'],debit:['חובה','סהכ חובה'],credit:['זכות','סהכ זכות']};
const cell=s=>flat(s).replace(/#/g,'').replace(/\s*-\s*/g,'-').trim();
const isHead=o=>o.code>=0&&o.name>=0&&o.debit>=0&&o.credit>=0;
const headOf=(row,findCol)=>{const h=row.map(cell),o={};Object.keys(COLS).forEach(k=>o[k]=findCol(h,COLS[k]));return o};

/* PDF lines to rows [sort, code, name, debit, credit]: amounts go to the column whose heading is nearest */
function pdfRows(lines,findCol){
  let head=null;const rows=[];
  const join=its=>its.reduce((a,i,n)=>a+(n&&its[n-1].x0-i.x1>i.h*.15?' ':'')+i.s,'');
  lines.forEach(({items})=>{
    const g=[];items.forEach(i=>{const l=g[g.length-1];if(l&&l.x0-i.x1<i.h*.8){l.its.push(i);l.x0=Math.min(l.x0,i.x0)}else g.push({its:[i],x0:i.x0,x1:i.x1})});
    const o=headOf(g.map(c=>join(c.its)),findCol);
    if(isHead(o)){head=[];Object.keys(o).forEach(k=>{if(o[k]>=0)head.push({k,x0:g[o[k]].x0,x1:g[o[k]].x1})});
      const b=g.findIndex(c=>['יתרה','הפרש'].includes(cell(join(c.its))));if(b>=0)head.push({k:'bal',x0:g[b].x0,x1:g[b].x1});
      rows.push(['מיון','חשבון','שם חשבון','חובה','זכות']);return}
    if(!head){rows.push([join(items)]);return}
    const near=(i,ks)=>head.filter(h=>ks.includes(h.k)).map(h=>[Math.max(h.x0,i.x0)-Math.min(h.x1,i.x1),h.k]).sort((a,b)=>a[0]-b[0])[0];
    const c={},rest=[];
    items.forEach(i=>{if(/^\(?-?[\d,]*\.\d\d-?\)?$/.test(i.s)){const n=near(i,['debit','credit','bal']);c[n[1]]=i.s}
      else rest.push(i)});
    const total=/^\**\s*סהכ/.test(flat(join(rest)));
    const nm=total?rest:rest.filter(i=>{const n=/^[\d-]+$/.test(i.s)&&near(i,['sort','code','name']);if(n&&n[1]!=='name'&&n[0]<=0&&!(n[1] in c)){c[n[1]]=i.s;return false}return true});
    if(c.code&&nm.length)rows.push([c.sort||'',c.code,join(nm),c.debit||'',c.credit||'']);
    else rows.push([join(rest),'','',c.debit||'',c.credit||''])});
  return rows;
}

/* ---- sections of the report ---- */
const SEC=[['fin',/מימון/],['ga',/הנהלה/],['inc',/הכנסות|תקבולים/],['staff',/עובדים|מוסדות שכר/],['supp',/ספק/],
  ['bal',/נכסים נטו|יתרות מאזניות|רכוש|התחייבויות|יתרות פתיחה/],['cash',/מזומנים|קופה|קופות|בנקים/],['act',/עלות הפעילות|הוצאות|שכר ונלוות/]];
/* a section with no title, only "group:N": the usual numbering in Israeli bookkeeping for non-profits */
const DIGIT={1:'cash',2:'bal',3:'supp',4:'staff',5:'inc',6:'act',7:'act',8:'ga',9:'fin'};
const secOf=t=>{const h=SEC.find(s=>s[1].test(t));return h?h[0]:''};

/* ---- account to field ---- */
const w=s=>new RegExp('(?:^|[^א-ת])[וה]?(?:'+s+')(?![א-ת])'); // whole Hebrew words
const OK=(k,why)=>({k,why:why||''}),ASK=why=>({k:'',why});
const BAL=[
  [/נטו.*(הגבלה|מוגבל)|קרן מוגבלת/,()=>OK('restricted')],
  [/^ננ |נכסים נטו|יתר(ה|ות|ת) (ת?פתיחה|ליום)|תפיחה|(עודף|ג[י]?רעון) (נצבר|מצטבר)|הון עצמי/,()=>OK('skip')],
  [/פיצויים|סיום יחסי|לזמן ארוך/,d=>d>0?OK('longdep','לוודא שזה נכס לזמן ארוך'):OK('longterm')],
  [/הלווא/,d=>d>0?OK('receivables','הלוואה שניתנה. לוודא'):OK('bank','אם חלק מההלוואה לזמן ארוך, להעביר אותו להתחייבויות לזמן ארוך')],
  [/פחת נצבר|רכוש קבוע|ציוד|ריהוט|שיפוצים|בינוי|מבנ(ה|ים)(?![א-ת])|מחשבים|מזגנ|כלי רכב/,()=>OK('fixed')],
  [/מוקפא|משועבד/,()=>OK('cash','חשבון מוקפא. לוודא שהוא שייך למזומנים')],
  [/פי?קדו|^פקמ/,d=>d>0?OK('deposits'):ASK('פיקדון ביתרת זכות')],
  [/הקצב.*לקבל|משרד החינוך|הכנסות לקבל/,d=>d>0?OK('grants'):OK('accrued','תקבול מראש? לוודא')],
  [/חובות אבודים/,()=>OK('receivables','חובות אבודים. לוודא')],
  [/חייבים|זכאים|מראש|מקדמ|לשלם|לקבל|המחאות|שיקים|צקים/,d=>d>0?OK('receivables'):OK('accrued')],
  [/בנק|קופה|מזומנים|עוש/,d=>d>0?OK('cash'):OK('bank')]
];
const INC=[
  [/תרומ/,()=>OK('inc_don')],
  [/מש(רד|\.)? ה?חינוך/,(d,n)=>/שוקק|שירותים|קולות|קול קורא/.test(n)?OK('inc_services'):/שכל/.test(n)?OK('inc_moe'):OK('inc_moe','אם כלולים כאן שירותים וקולות קוראים, להעביר את חלקם לשורה המתאימה')],
  [/עי?רי[י]?ת|מועצה|מ\.מ\.|מוא"?ז|רשות מקומית|רשויות|גוש עציון|מטה (יהודה|בנימין|אשר)|חבל /,()=>OK('inc_local')],
  [/דתות|תורני/,()=>OK('inc_dat')],[/רווחה/,()=>OK('inc_welfare')],
  [/הכנסות (אחרות|שונות)|^בל |ביטוח לאומי|מילואים|ריבית|שכר לימוד|הורים/,()=>OK('inc_other')]
];
const ACT=[
  [/ריבית|עמלות/,()=>OK('finance','הוצאת מימון בתוך עלות הפעילות. לוודא')],
  [/פחת/,()=>OK('ex_dep')],[/מיקור חוץ/,()=>OK('ex_outs')],
  [/הזנה|מזון|כלכלה|ארוחות|כיבוד/,()=>OK('ex_food')],
  [new RegExp('אחזקה|חשמל|ניקיון|נקיון|שכירות|שכר דירה|ארנונה|תיקונים|שמירה|השתתפות במבנה|'+w('מים|גז').source),()=>OK('ex_maint')],
  [/משכורת/,()=>OK('ex_teach','אם כלול כאן שכר מינהלה, להעביר את חלקו לשורת שכר מינהלה')],
  [/שכר|ביטוח לאומי|גמל|פיצויים|קרן השתלמות|קרהש|מס מעסיקים|פנסי/,()=>OK('ex_teach')],
  [/פעילו|אירוע|טיול|חוג|ציוד לימודי|חומרי|הסע|גיבוש|סדנ|שיעור|תורני|העשרה/,()=>OK('ex_act')],
  [/מלגות|ייעוץ|יעוץ/,()=>OK('ex_other','לוודא שזה הסעיף הנכון')]
];
const GA=[[/מקצועי|רוח|רואה חשבון|עורך דין|עוד(?![א-ת])|י[י]?עוץ|הנהלת חשבונות|הנהח|ביקורת/,()=>OK('ga_prof')],[/שכר דירה|שכירות/,()=>OK('ga_other')],[/שכר|משכורת|נלוות/,()=>OK('ga_salary')]];
const hit=(L,n,d)=>{const r=L.find(x=>x[0].test(n));return r?r[1](d,n):null};
function classify(a){ // a: {name, sec, net} net = debit - credit
  const n=flat(a.name),d=a.net,asked=ASK('לא זוהה לאיזה סעיף שייך');
  switch(a.sec){
    case 'cash':return hit(BAL,n,d)||(d>0?OK('cash','לא זוהה לפי השם. שויך למזומנים לפי הקבוצה'):OK('bank','יתרת זכות בקבוצת המזומנים. לוודא'));
    case 'bal':return hit(BAL,n,d)||asked;
    case 'supp':return d>0?OK('receivables'):OK('suppliers');
    case 'staff':return d>0?OK('receivables'):OK('staffdue');
    case 'inc':return hit(INC,n,d)||asked;
    case 'act':{const r=hit(ACT,n,d);return r&&d<0?OK(r.k,'סעיף הוצאה ביתרת זכות. לוודא'):r||asked}
    case 'ga':return hit(GA,n,d)||OK('ga_other');
    case 'fin':return OK('finance');
    default:{const r=hit(BAL,n,d)||(d<0?hit(INC,n,d):hit(ACT,n,d));return r?Object.assign(r,{why:r.why||'הקבוצה לא מופיעה בקובץ. שויך לפי השם בלבד'}):asked}}
}

/* ---- rows to accounts ---- */
const dt=(d,m,y)=>({y:+y<100?2000+ +y:+y,m:+m,d:+d});
function period(t){
  let x=/(?:^|[^\d\/])(\d{1,2})-(\d{1,2})\/(\d{4})(?!\d)/.exec(t);if(x)return{year:+x[3],months:+x[2]-+x[1]+1};
  x=/(\d{1,2})[\/.](\d{1,2})[\/.](\d{4}|\d{2})\s*(?:-|–|עד)[\s-]*(\d{1,2})[\/.](\d{1,2})[\/.](\d{4}|\d{2})(?!\d)/.exec(t);
  if(x){const a=dt(x[1],x[2],x[3]),b=dt(x[4],x[5],x[6]);return{year:b.y,months:(b.y-a.y)*12+b.m-a.m+1}}
  x=/שנת (?:הדוח|המס):?\s*(\d{4})/.exec(t);return x?{year:+x[1],months:0}:{year:0,months:0}}
const META=/^(שם החברה|שם העמותה|מספר עמותה|תיק|תקופת|תאריך|הופק|דף|עמוד|שנת|מאזן בוחן)/;
function parse(rows,findCol){
  let c=null,grp='',sub='',top='';const accounts=[],warn=[],bySort={};let D=0,C=0,bad=0;
  rows.forEach(row=>{
    const h=headOf(row,findCol);if(isHead(h)){c=h;return}
    const cells=row.map(flat).filter(Boolean);if(!cells.length||/^[-=*_\s]+$/.test(cells.join('')))return;
    const line=cells.join(' ');
    if(!c){top+=line+'\n';return}
    const code=flat(row[c.code]),name=String(row[c.name]??'').trim(),srt=c.sort>=0?flat(row[c.sort]):'';
    if(/^\**\s*סהכ/.test(line)){
      const m=/^סהכ למיון (\S+)/.exec(line);
      if(m&&m[1] in bySort){const t=amt(row[c.debit])-amt(row[c.credit]);if(Math.abs(t-bySort[m[1]])>1)warn.push(`הסכום של מיון ${m[1]} לא שווה לסכום שמודפס בקובץ. ייתכן שלא כל השורות נקראו.`)}
      return}
    let m;
    if(m=/^קבוצה:?\s*(\d+)\s*(.*)$/.exec(line)){grp=secOf(m[2])||DIGIT[m[1][0]]||'';sub='';return}
    if(m=/^מיון:?\s*\d+\s*(.*)$/.exec(line)){sub=m[1];return}
    if(!code||!name){if(cells.length===1&&!META.test(line)){const s=secOf(line);if(s){grp=s;sub=''}}
      else if(!code&&(amt(row[c.debit])||amt(row[c.credit])))bad++;
      return}
    if(!/\d/.test(code))return;
    const d=amt(row[c.debit]),k=amt(row[c.credit]);if(isNaN(d)||isNaN(k)){bad++;return}
    D+=d;C+=k;const net=r2(d-k);bySort[srt]=(bySort[srt]||0)+d-k;
    if(!net)return;
    /* a sort title inside the expense group can point to fixed assets */
    const sec=/רכוש קבוע/.test(sub)?'bal':grp||secOf(sub);
    const a={code,name,net,sec};Object.assign(a,classify(a));if(sec==='bal'&&grp==='act'&&a.k)a.why='רכוש קבוע שרשום בתוך ההוצאות. לוודא';
    accounts.push(a)});
  if(!c)return null;
  if(Math.abs(D-C)>1)warn.push(`המאזן לא מאוזן: חובה ${r2(D).toLocaleString('he-IL')}, זכות ${r2(C).toLocaleString('he-IL')}. ייתכן שחסרות שורות.`);
  if(bad)warn.push(`שורות עם סכום שלא נקלטו, כי חסר בהן מספר או שם חשבון, או שהסכום לא ברור: ${bad}.`);
  const t=top.replace(/\n+/g,'\n'),nm=/שם (?:החברה|העמותה)\s*:?\s*:?([^\n]+)/.exec(t);
  return Object.assign({accounts,warn,name:nm?nm[1].replace(/\s*(מאזן בוחן|הופק|תאריך|תיק:|דף:).*$/,'').replace(/\s*(19|20)\d\d$/,'').trim():''},period(t));
}

async function read(file,{readBook,findCol}){
  const R=window.MosditReaders;if(file.size>R.MAX)throw R.fail('big','הקובץ גדול מדי למאזן בוחן.');
  const buf=await file.arrayBuffer();let best=null;
  const sheets=R.kind(buf)==='pdf'?[{rows:pdfRows(await R.pdfLines(buf),findCol)}]:await readBook(file);
  for(const s of sheets){const r=parse(s.rows,findCol);if(r&&r.accounts.length&&(!best||r.accounts.length>best.accounts.length))best=r}
  if(!best)throw R.fail('layout','לא נמצאה בקובץ טבלת מאזן בוחן. צריך כותרות: מספר חשבון, שם חשבון, חובה וזכות.');
  return best;
}

/* asset and expense fields grow with debit, all others with credit */
const DEBIT=/^(cash|deposits|grants|receivables|fixed|longdep|ex_|ga_|finance)/;
const amount=(k,net)=>!k||k==='skip'?0:DEBIT.test(k)?net:-net;
window.TrialBalance={read,parse,classify,amount};
})();
