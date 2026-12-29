/* trialbalance.js: reads a trial balance (xlsx, CSV, PDF or a scanned PDF) and assigns each account to a field of the strength form.
   Runs in the browser only; account names (they may be employees) are never sent or stored.
   An account that is not recognised gets no field: the user chooses. Never guess silently. No scoring rules here. */
(function(){
"use strict";
const flat=s=>String(s??'').replace(/["'״׳”“’‘`]/g,'').replace(/[\u200e\u200f\u202a-\u202e]/g,'').replace(/\s+/g,' ').trim();
const MARKS=/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,dash=s=>s.replace(MARKS,'').replace(/[−–—]/g,'-');
/* joins the pieces of one number in a PDF, such as "(" "1,200" ")": without the bracket the minus is lost */
const PIECE=/^[()\d,.\-−–—₪]+$/,LONE=/^(?=.*[()₪])[()₪\-−–—]+$/,isDash=s=>/^[-−–—]$/.test(s),full=s=>/\d,\d{3}|\.\d\d/.test(s);
const tokens=items=>{const o=[];items.forEach(i=>{const l=o[o.length-1],a=l&&l.s.replace(MARKS,''),b=i.s.replace(MARKS,'');
  if(l&&l.x0-i.x1<i.h*.25&&PIECE.test(a)&&PIECE.test(b)&&(LONE.test(a)||LONE.test(b)||isDash(a)&&full(b)||isDash(b)&&full(a))){l.s=b+a;l.x0=i.x0;if(i.conf<l.conf)l.conf=i.conf}else o.push({...i})});return o};
const amt=v=>{const n=MosditExport.thousands(v)?Number(MosditExport.signed(v)):NaN;return isFinite(n)?n:NaN};
const r2=n=>Math.round(n*100)/100;

/* ---- table layout ---- */
const COLS={sort:['מיון','קוד מיון','קבוצת מיון','סעיף','קבוצה','קוד קבוצה'],sortname:['שם מיון','תיאור מיון','תאור מיון','שם קבוצה','תיאור קבוצה','תאור קבוצה','שם סעיף'],
  code:['ח-ן','חשבון','מפתח','מפתח חשבון','מפתח ח-ן','מס חשבון','מספר חשבון','מס ח-ן','מס כרטיס','מספר כרטיס','כרטיס','קוד חשבון','קוד','מספר','מס'],
  name:['תיאור ח-ן','תאור ח-ן','שם חשבון','שם החשבון','שם ח-ן','תיאור','תאור','תיאור חשבון','תאור חשבון','שם כרטיס','תיאור כרטיס','שם'],
  /* year-end balances split into two columns come before period movements */
  debit:['יתרת חובה','יתרה חובה','יתרת סגירה חובה','חובה','סהכ חובה','חובה מצטבר'],credit:['יתרת זכות','יתרה זכות','יתרת סגירה זכות','זכות','סהכ זכות','זכות מצטבר'],
  bal:['יתרת סגירה','יתרה סופית','יתרה נוכחית','יתרה מצטברת','יתרה לתאריך','יתרה','הפרש','יתרה בשח','סכום'],open:['יתרת פתיחה','יתרה פתיחה','פתיחה','יתרה קודמת']};
const cell=s=>flat(s).replace(/#/g,'').replace(/\s*-\s*/g,'-').trim();
const isHead=o=>o.code>=0&&o.name>=0&&(o.debit>=0&&o.credit>=0||o.bal>=0);
const NUM=/^[()]?-?(\d[\d,]*\.\d\d?|\d{1,3}(,\d{3})+)-?[()]?$/,isAmt=s=>s.length<60&&NUM.test(dash(s).replace(/₪/g,'').trim().replace(/^([()-])\s+|\s+([()-])$/g,'$1$2')),INT=/^[()]?-?\d+-?[()]?$/; // INT: an amount printed with no comma and no agorot
/* most rows are not a heading, and looking for every column in every row is slow in a long file: a heading always names the account */
const NAMES=new Set(COLS.name),named=row=>row.some(s=>NAMES.has(MosditExport.bare(cell(s)).replace(/\s+/g,' ').trim()));
const headOf=(row,findCol)=>{const h=row.map(cell),o={};Object.keys(COLS).forEach(k=>o[k]=findCol(h,COLS[k]));return o};

/* PDF lines to rows, always in the order of ORDER: amounts go to the column whose heading is nearest */
const ORDER=['sort','sortname','code','name','debit','credit','bal','open'],title=head=>ORDER.map(k=>head.some(h=>h.k===k)?COLS[k][k==='debit'||k==='credit'?3:0]:'');
function pdfRows(lines,findCol){
  const rows=[],join=its=>its.reduce((a,i,n)=>a+(n&&its[n-1].x0-i.x1>i.h*.15?' ':'')+i.s,'');
  const groups=items=>{const g=[];items.forEach(i=>{const l=g[g.length-1];if(l&&l.x0-i.x1<i.h*.8){l.its.push(i);l.x0=Math.min(l.x0,i.x0)}else g.push({its:[i],x0:i.x0,x1:i.x1})});return g};
  const headAt=items=>{let its=items;
    /* in a scanned heading the short word for "account" is often misread */
    if(items.some(i=>i.conf!=null)){const t=items.map(i=>flat(i.s));if(!t.includes('חובה')||!t.includes('זכות'))return null;
      its=items.filter(i=>flat(i.s)).map(i=>/^[א-ת]{0,3}-[א-ת]{0,2}$/.test(flat(i.s))?{...i,s:'ח-ן'}:i)}
    const g=groups(its),o=headOf(g.map(c=>join(c.its)),findCol);
    return isHead(o)?Object.keys(o).filter(k=>o[k]>=0).map(k=>({k,x0:g[o[k]].x0,x1:g[o[k]].x1})):null};
  let head=null;
  if(lines.some(l=>l.items.some(i=>i.conf!=null)))for(const l of lines)if(head=headAt(l.items)){rows.push(title(head));break}
  lines.forEach(line=>{const items=tokens(line.items);
    const h=headAt(items);if(h){head=h;rows.push(title(h));return}
    const text=join(items);
    if(!head||/^[\d\s:]*(קבוצה|מיון):?(\s|\d|$)/.test(flat(text))){rows.push([text]);return}
    const near=(i,ks)=>head.filter(h=>ks.includes(h.k)).map(h=>[Math.max(h.x0,i.x0)-Math.min(h.x1,i.x1),h.k]).sort((a,b)=>a[0]-b[0])[0];
    const c={},rest=[];let low=false;
    const AM=['debit','credit','bal','open'];
    let sure=true;const many=head.filter(h=>AM.includes(h.k)).length>1;
    items.forEach(i=>{const w=!isAmt(i.s)&&INT.test(dash(i.s).replace(/₪/g,''))&&near(i,ORDER);
      if(isAmt(i.s)||w&&AM.includes(w[1])&&w[0]<=0&&!(w[1] in c)){c[w?w[1]:near(i,AM)[1]]=i.s;if(i.conf<70)low=true;
        if(many&&near(i,AM)[0]>0)sure=false} // not under a heading: debit and credit could be mixed up
      else rest.push(i)});
    /* an amount with a comma for the agorot is in no column, so the whole line waits for a corrected file. A scan mixes the two marks by itself */
    if(rest.some(i=>i.conf==null&&MosditExport.point(i.s)&&(near(i,AM)[0]<=0||!items.some(x=>isAmt(x.s))))){rows.comma=(rows.comma||0)+1;return}
    const total=/^\**\s*סהכ/.test(flat(join(rest)));
    const nm=total?rest:rest.filter(i=>{const n=/^[\d-]+$/.test(i.s)&&near(i,['sort','code','name']);if(n&&n[1]!=='name'&&n[0]<=0&&!(n[1] in c)){c[n[1]]=i.s;return false}return true});
    /* a printed spreadsheet may put the account number far from its heading, close to the name. Then only the order of the columns
       tells what it is: numbers and words must follow each other as the headings do */
    if(!total&&!c.code&&(c.debit||c.credit||c.bal)&&rest.every(i=>i.conf==null)&&sure){
      const hs=head.filter(h=>/^(sort|sortname|code|name)$/.test(h.k)).sort((a,b)=>b.x0-a.x0),isN=i=>/^\d[\d-]*$/.test(i.s);
      const m=hs.some(h=>h.k==='code')&&new RegExp('^'+hs.map(h=>/name/.test(h.k)?'(T[NT]*?)':'(N)').join('')+'$').exec(rest.map(i=>isN(i)?'N':'T').join(''));
      if(m){let at=0;const got={};hs.forEach((h,n)=>{got[h.k]=rest.slice(at,at+=m[n+1].length)});
        rows.push([got.sort?got.sort[0].s:'',join(got.sortname||[]),got.code[0].s,join(got.name),c.debit||'',c.credit||'',c.bal||'',c.open||'']);return}}
    /* a separate column with the name of the sort group must not become part of the account name */
    const sn=!total&&head.some(h=>h.k==='sortname')?groups(nm).filter(g=>near(g,['sortname','name'])[1]==='sortname').flatMap(g=>g.its):[],an=nm.filter(i=>!sn.includes(i));
    const row=c.code&&an.length||c.sort&&!total&&(c.debit||c.credit||c.bal)?[c.sort||'',join(sn),c.code||'',join(an)]:[join(rest),'','',''];
    row.push(c.debit||'',c.credit||'',c.bal||'',c.open||'');row.low=low;rows.push(row)});
  rows.scanned=!!(lines.scanned&&lines.scanned.length);return rows;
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
  [new RegExp('אחזק[הת]|חשמל|ניקיון|נקיון|שכירות|שכר דירה|ארנונה|תיקונים|שמירה|השתתפות במבנה|'+w('מים|גז').source),()=>OK('ex_maint')],
  [/משכור(ת|ות)/,()=>OK('ex_teach','אם כלול כאן שכר מינהלה, להעביר את חלקו לשורת שכר מינהלה')],
  [/שכר|ביטוח לאומי|גמל|פיצויים|קרן השתלמות|קרהש|מס מעסיקים|פנסי/,()=>OK('ex_teach')],
  [/פעילו|אירוע|טיול|חוג|ציוד לימודי|חומרי|הסע|גיבוש|סדנ|שיעור|תורני|העשרה/,()=>OK('ex_act')],
  [/מלגות|ייעוץ|יעוץ/,()=>OK('ex_other','לוודא שזה הסעיף הנכון')]
];
const GA=[[/מקצועי|רוח|רואה חשבון|עורך דין|עוד(?![א-ת])|י[י]?עוץ|הנהלת חשבונות|הנהח|ביקורת/,()=>OK('ga_prof')],[/שכר דירה|שכירות/,()=>OK('ga_other')],[/שכר|משכור(ת|ות)|נלוות/,()=>OK('ga_salary')]];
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
    default:{const b=hit(BAL,n,d),p=d<0?hit(INC,n,d):hit(ACT,n,d);if(b&&p)return ASK('יכול להיות יתרה במאזן, וגם הכנסה או הוצאה');const r=b||p;return r?Object.assign(r,{why:r.why||'הקבוצה לא מופיעה בקובץ. שויך לפי השם בלבד'}):asked}}
}

/* ---- rows to accounts ---- */
const dt=(d,m,y)=>({y:+y<100?2000+ +y:+y,m:+m,d:+d});
function period(t){
  let x=/(?:^|[^\d\/])(\d{1,2})-(\d{1,2})\/(\d{4})(?!\d)/.exec(t);if(x)return{year:+x[3],months:+x[2]-+x[1]+1};
  x=/(\d{1,2})[\/.](\d{1,2})[\/.](\d{4}|\d{2})\s*(?:-|–|עד)[\s-]*(\d{1,2})[\/.](\d{1,2})[\/.](\d{4}|\d{2})(?!\d)/.exec(t);
  if(x){const a=dt(x[1],x[2],x[3]),b=dt(x[4],x[5],x[6]);return{year:b.y,months:(b.y-a.y)*12+b.m-a.m+1}}
  x=/שנת (?:הדוח|המס):?\s*(\d{4})/.exec(t);return x?{year:+x[1],months:0}:{year:0,months:0}}
const META=/^(שם החברה|שם העמותה|מספר עמותה|תיק|תקופת|תאריך|הופק|דף|עמוד|שנת|מאזן בוחן)/;
/* does an expense or income account look the right way round when debit is positive? 1 yes, -1 no, 0 unknown */
const side=(sec,name,net)=>{const n=flat(name),e=sec==='act'||sec==='ga'||!sec&&!!hit(ACT,n,1),i=sec==='inc'||!sec&&!e&&/תרומ|הכנסות מ/.test(n);return !net||e===i?0:(e?net>0:net<0)?1:-1};
/* map: columns chosen by the user {name,debit,credit,bal,code}, when the headings were not recognised */
function parse(rows,findCol,map){
  let c=map||null,grp='',sub='',top='',comma=rows.comma||0,bad=0,any=false;const raw=[],totals=[],warn=[],confirm=[];
  const AMOUNTS=['debit','credit','bal','open'],at=(row,k)=>c[k]>=0?amt(row[c[k]]):0,nums=row=>({d:at(row,'debit'),k:at(row,'credit'),b:at(row,'bal'),o:at(row,'open')}),some=v=>v.d||v.k||v.b;
  rows.forEach(row=>{
    const h=map||!named(row)?null:headOf(row,findCol);if(h&&isHead(h)){c=h;any=any||{pair:h.debit>=0&&h.credit>=0,bal:h.bal>=0,open:h.open>=0};return}
    const cells=Array.from(row,flat).filter(Boolean);if(!cells.length||/^[-=*_\s]+$/.test(cells.join('')))return;
    const line=cells.join(' ');
    if(!c){top+=line+'\n';return}
    const code=c.code>=0?flat(row[c.code]):'',name=String(row[c.name]??'').trim(),srt=c.sort>=0?flat(row[c.sort]):'';
    if(/^\**\s*סהכ/.test(line)){const m=/^סהכ למיון (\S+)/.exec(line);if(m)totals.push({srt:m[1],v:nums(row)});return}
    let m;
    if(m=/^(?:(\d+)\s*:?\s*)?קבוצה:?\s*(\d+)?:?\s*(.*)$/.exec(line)){const n=m[2]||m[1]||'';if(n||m[3]){grp=secOf(m[3])||DIGIT[n[0]]||'';sub='';return}}
    if(m=/^(?:\d+\s*:?\s*)?מיון:?\s*\d*:?\s*(.*)$/.exec(line)){sub=m[1];return}
    const v=nums(row);if(AMOUNTS.some(k=>c[k]>=0&&MosditExport.point(row[c[k]]))){comma++;return}
    if(!name||c.code>=0&&!code){if(cells.length===1&&META.test(line))top+=line+'\n';
      if(cells.length===1&&!META.test(line)){const s=secOf(line);if(s){grp=s;sub=''}}
      else if((!code||rows.scanned)&&some(v)){ /* a scanned row keeps its amount even when its number or name was not read */
        if(rows.scanned&&!Object.values(v).some(isNaN)&&(srt||code))raw.push({code:code||'?',name:name||'שורה שלא זוהתה',srt,v,low:true,grp,sec:grp||secOf(sub)});else bad++}
      return}
    if(c.code>=0&&!/\d/.test(code))return;
    if([v.d,v.k,v.b,v.o].some(isNaN)){if(!map||cells.length>2)bad++;return}
    if(c.sortname>=0)sub=flat(row[c.sortname]);
    raw.push({code,name,srt,v,low:!!row.low,
      /* a sort title inside the expense group can point to fixed assets */
      grp,sec:/רכוש קבוע/.test(sub)?'bal':grp||secOf(sub)})});
  if(!c||!raw.length){if(comma)rows.comma=comma;return null}
  if(raw.length>1e4)throw window.MosditReaders.fail('big','בקובץ יותר מ-10,000 חשבונות. שמרו מאזן בוחן של מוסד אחד ונסו שוב.');
  const has=map?{pair:map.debit>=0&&map.credit>=0,bal:map.bal>=0,open:map.open>=0}:any;
  /* which columns hold the year-end balance, and which sign means debit */
  let net=v=>v.d-v.k,flip=false;
  const close=(a,b)=>Math.abs(a-b)<.02,full=raw.filter(r=>r.v.b);
  const guess=f=>{const g=raw.map(r=>side(r.sec,r.name,f(r.v))),p=g.filter(x=>x>0).length,n=g.filter(x=>x<0).length;return p+n>1&&Math.max(p,n)/(p+n)>=.8?(p>n?1:-1):0};
  const bySign=()=>{const s=guess(v=>v.b);net=s<0?v=>-v.b:v=>v.b;flip=true;
    confirm.push(s?'בקובץ יש יתרה אחת בלי חובה וזכות. לפי ההוצאות וההכנסות נקבע איזה סימן הוא חובה. בדקתי שההוצאות מופיעות למטה בחובה וההכנסות בזכות':'בקובץ יש יתרה אחת, ולא ברור איזה סימן הוא חובה. בדקתי שההוצאות מופיעות למטה בחובה וההכנסות בזכות')};
  if(!has.pair)bySign();
  else if(has.bal&&full.length){
    const same=full.filter(r=>close(Math.abs(r.v.b),Math.abs(r.v.d-r.v.k))).length;
    if(same<full.length*.9){ /* the balance also holds an opening balance */
      const fit=s=>full.filter(r=>close(r.v.b,r.v.o+s*(r.v.d-r.v.k))).length;
      if(has.open&&fit(1)>=full.length*.9)net=v=>v.b;else if(has.open&&fit(-1)>=full.length*.9)net=v=>-v.b;
      else{bySign();warn.push('עמודת היתרה לא שווה לחובה פחות זכות, כנראה בגלל יתרות פתיחה שלא מופיעות בקובץ. נקלטה עמודת היתרה.')}}}
  else if(has.open&&raw.some(r=>r.v.o)){const s=guess(v=>v.d-v.k);net=v=>v.o+v.d-v.k;flip=true;
    confirm.push('יתרת הפתיחה חוברה לתנועות השנה. בדקתי שהיתרות למטה נכונות');if(s<0)warn.push('ייתכן שעמודות החובה והזכות הפוכות.')}
  const accounts=[],sorts=new Set();let D=0,C=0,sum=0;const printed=[];
  raw.forEach(r=>{const n=r2(net(r.v));D+=r.v.d;C+=r.v.k;sum+=n;sorts.add(r.srt);if(!n)return;
    const a={code:r.code,name:r.name,net:n,sec:r.sec,srt:r.srt};if(r.low)a.low=true;
    Object.assign(a,classify(a));if(r.sec==='bal'&&r.grp==='act'&&a.k)a.why='רכוש קבוע שרשום בתוך ההוצאות. לוודא';
    accounts.push(a)});
  totals.forEach(t=>{if(sorts.has(t.srt)&&!isNaN(net(t.v)))printed.push({srt:t.srt,net:r2(net(t.v))})});
  if(comma)warn.unshift(MosditExport.pointNote(comma));
  if(bad)warn.push(`שורות עם סכום שלא נקלטו, כי חסר בהן מספר או שם חשבון, או שהסכום לא ברור: ${bad}.`);
  const t=top.replace(/\n+/g,'\n'),nm=/שם (?:החברה|העמותה)\s*:?\s*:?([^\n]+)/.exec(t);
  return Object.assign({accounts,warn,confirm,flip,printed,bad,columns:has.pair&&!flip?{debit:r2(D),credit:r2(C)}:null,name:nm?nm[1].replace(/\s*(מאזן בוחן|הופק|תאריך|תיק:|דף:).*$/,'').replace(/\s*(19|20)\d\d.*$/,'').trim():''},period(t));
}

/* compares the accounts, as they are now, with the totals printed in the file and with each other */
const fmt=n=>Math.abs(r2(n)).toLocaleString('he-IL');
function review(d){
  const out=[],by={};let sum=0;d.accounts.forEach(a=>{by[a.srt]=(by[a.srt]||0)+a.net;sum+=a.net});
  d.printed.forEach(p=>{const g=p.net-(by[p.srt]||0);if(Math.abs(g)>1)out.push(`הסכום של מיון ${p.srt} לא שווה לסכום שמודפס בקובץ, בהפרש של ${fmt(g)}. ייתכן שלא כל השורות נקראו נכון.`)});
  if(Math.abs(sum)>1)out.push(d.columns&&!d.scanned?`המאזן לא מאוזן: חובה ${fmt(d.columns.debit)}, זכות ${fmt(d.columns.credit)}. ייתכן שחסרות שורות.`:`המאזן לא מאוזן: ההפרש בין חובה לזכות הוא ${fmt(sum)}. ייתכן שחסרות שורות.`);
  return out}

/* turns debit into credit, when the file has one balance column and the sign was read the wrong way */
const flipAll=d=>d.accounts.forEach(a=>{a.net=-a.net;delete a.parts;Object.assign(a,{why:''},classify(a))});

/* on failure the error may carry .sheets: rows for which the user can point out the columns (see parse, map) */
async function read(file,{readBook,findCol,progress}){
  const R=window.MosditReaders;if(file.size>R.MAX)throw R.fail('big','הקובץ גדול מדי למאזן בוחן.');
  const buf=await file.arrayBuffer(),isPdf=R.kind(buf)==='pdf';
  const best=sheets=>{let b=null;for(const s of sheets){const r=parse(s.rows,findCol);if(r&&r.accounts.length&&(!b||r.accounts.length>b.accounts.length))b=r}return b};
  let r=null,sheets=null,pdf=null;
  if(isPdf){
    let lines=await R.pdfLines(buf);if(lines.length)r=best(pdf=[{rows:pdfRows(lines,findCol)}]);
    if(!r&&lines.blank){lines=await R.pdfLines(buf,{scan:true,progress});r=best([{rows:pdfRows(lines,findCol)}]);
      if(r){r.scanned=true;
        r.confirm.unshift('הקובץ סרוק והמספרים זוהו מתמונה. השוויתי את הסכומים לקובץ')}
      else throw R.fail('scan','הקובץ סרוק, ולא הצלחתי לזהות בו טבלת מאזן בוחן. הפיקו אותו מתוכנת הנהלת החשבונות כאקסל, CSV או PDF, או סרקו שוב ישר וברזולוציה גבוהה יותר.')}}
  else{sheets=await readBook(file);r=best(sheets)}
  if(!r){const n=(sheets||pdf||[]).reduce((a,s)=>a+(s.rows.comma||0),0);if(n)throw R.fail('comma','המאזן לא נקלט. '+MosditExport.pointNote(n));
    const e=R.fail('layout',isPdf?'לא נמצאה בקובץ טבלת מאזן בוחן. נסו להפיק את המאזן כאקסל או CSV, ואז אפשר לסמן את העמודות ידנית.':'לא זיהיתי את העמודות בקובץ.');if(sheets)e.sheets=sheets.filter(s=>s.rows.length>1);throw e}
  return r;
}

/* asset and expense fields grow with debit, all others with credit */
const DEBIT=/^(cash|deposits|grants|receivables|fixed|longdep|ex_|ga_|finance)/;
const amount=(k,net)=>!k||k==='skip'?0:DEBIT.test(k)?net:-net;
window.TrialBalance={read,parse,tokens,classify,amount,flipAll,review};
})();
