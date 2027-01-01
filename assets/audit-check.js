/* audit-check.js: reads the documents of a financial-stability audit and checks them. No screen here, and nothing is
   stored or sent. An issue is {l:'bad'|'warn', t:text}: the text never holds a name, an id or an amount of one person,
   because issues are remembered between visits. Rows that need attention are returned apart, for the open page only. */
(function(){
"use strict";
const A=window.MOSDIT_AUDIT,flat=A.flat;
const num=v=>{const n=MosditExport.thousands(v)?Number(MosditExport.signed(String(v??'').replace(/%/g,''))):NaN;return isFinite(n)?n:NaN};
const isNum=v=>String(v??'').trim()!==''&&!isNaN(num(v));
const r2=v=>Math.round((v+Number.EPSILON)*100)/100,sum=(L,f)=>r2(L.reduce((a,x)=>a+(f(x)||0),0));
const bad=t=>({l:'bad',t}),warn=t=>({l:'warn',t});
/* a count comes last, so that the sentence is right for one and for many */
const cnt=(t,n)=>t+': '+n+'.';
const point=n=>bad(cnt('שורות עם מספר שכתוב עם פסיק במקום נקודה, כמו 1234,50, ולא נקרא. לתקן בקובץ ל-1234.50',n));

/* ---------- one file ---------- */
const FMT={pdf:'PDF',xlsx:'Excel',word:'Word',img:'תמונה',other:'קובץ אחר'};
function format(name,buf){const x=(String(name).match(/\.([a-z0-9]+)$/i)||[])[1]||'',e=x.toLowerCase(),k=window.MosditReaders.kind(buf);
  if(k==='pdf')return 'pdf';if(/^docx?$|^rtf$/.test(e))return 'word';if(/^(jpe?g|png|gif|tiff?|bmp|heic|webp)$/.test(e))return 'img';
  if(k==='xlsx')return /^(xlsx|xlsm)$/.test(e)?'xlsx':'other';if(k==='xls')return e==='xls'?'xlsx':'other';
  return /^(csv|xls|htm|html|txt)$/.test(e)?'xlsx':'other'}
/* some files hold every letter apart: a space only where there is a gap */
const lineText=l=>l.items.reduce((t,i,n)=>t+(n&&l.items[n-1].x0-i.x1>i.h*.12?' ':'')+i.s,'');
/* {fmt, text, sheets, lines of a pdf, pages without text, error}. Text is read, never recognised from a picture: a scan is
   reported as one. Only audit.js asks for recognition (scanLines), for the two documents whose figures are compared. */
const scanLines=async(file,progress)=>window.MosditReaders.pdfLines(await file.arrayBuffer(),{scan:true,progress});
async function read(file,readBook){
  const R=window.MosditReaders,o={fmt:'other',text:'',sheets:null,blank:0,error:''};
  if(!file.size){o.error='הקובץ ריק.';return o}
  if(file.size>R.MAX){o.fmt=/\.pdf$/i.test(file.name)?'pdf':'other';o.big=true;return o}
  const buf=await file.arrayBuffer();o.fmt=format(file.name,buf);
  try{
    if(o.fmt==='pdf'){const L=o.lines=await R.pdfLines(buf);o.blank=L.blank||0;o.text=L.map(lineText).join('\n')}
    else if(o.fmt==='xlsx'){o.sheets=await readBook(file);o.text=o.sheets.map(s=>[s.name,...s.rows.slice(0,400).map(r=>r.join(' '))].join('\n')).join('\n')}
  }catch(e){o.error=e&&e.user||'לא ניתן לפתוח את הקובץ. ייתכן שהוא פגום.'}
  return o}
/* last date that is written next to a word about validity */
function validUntil(text){const out=[];
  String(text).split('\n').forEach((l,i,a)=>{if(!/תוקף|תקף|עד ליום|עד יום|עד לתאריך/.test(l))return;
    for(const m of (l+' '+(a[i+1]||'')).matchAll(/(?<!\d)(\d{1,2})[./](\d{1,2})[./](20\d\d)(?!\d)/g)){const d=+m[1],mo=+m[2];if(d>=1&&d<=31&&mo>=1&&mo<=12)out.push(`${m[3]}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`)}});
  return out.sort().pop()||''}
/* a list of people, whatever document the file was taken for: three different valid id numbers, apart from the ownership's own */
const people=(f,no)=>{const own=String(no||'').replace(/\D/g,''),s=new Set();
  for(const m of String(f.text).matchAll(/(?<!\d)\d{8}-?\d(?!\d)/g)){const v=m[0].replace('-','');if(v!==own&&window.MosditValidate.check('id',v).ok&&s.add(v).size>2)return true}return false};
/* issues of one file by itself. no: number of the ownership */
function checkFile(id,f,name,no){
  const d=A.DOCS[id],out=[];if(f.error){out.push(bad(f.error));return out}
  if(f.big){out.push(warn('הקובץ גדול מ-20 MB ולא נקרא. צריך לבדוק אותו ידנית.'));return out}
  if(f.fmt==='other')out.push(bad('סוג הקובץ לא מתאים. צריך PDF'+(d.both||d.aux?' או Excel.':'.')));
  if(f.fmt==='word')out.push(bad('קובץ Word אינו מסמך חתום. מדפיסים, חותמים וסורקים ל-PDF.'));
  if(f.fmt==='img')out.push(warn('תמונה ולא PDF. התוכן לא נבדק.'));
  if(f.fmt==='pdf'&&d.aux&&!d.pdf)out.push(bad('לחישוב צריך את הדוח באקסל או CSV. מ-PDF לא קוראים את הטבלה.'));
  if(f.fmt==='pdf'&&f.blank)out.push(warn(f.text?`${f.blank===1?'עמוד אחד סרוק':f.blank+' עמודים סרוקים'} והתוכן שלהם לא נבדק.`:'הקובץ סרוק ולכן התוכן שלו לא נבדק. צריך לעבור עליו בעין.'));
  if(f.text){const digits=f.text.replace(/[^\d]+/g,' '),n=String(no||'').replace(/\D/g,'');
    if(n&&!d.aux&&f.fmt==='pdf'&&!digits.includes(n)&&!f.blank)out.push(warn('מספר הבעלות לא נמצא במסמך. לוודא שהוא שייך לגוף הזה.'));
    if((f.text.match(/X{3,}|X12345X/g)||[]).length>=3)out.push(bad('נראה שזה טופס הדוגמה, ולא מולאו בו נתונים.'));
    else if((f.text.match(/_{4,}/g)||[]).length>=6)out.push(warn('נשארו במסמך שורות ריקות למילוי.'));
    if(d.years&&d.years.length===1&&!A.years(f.text).includes(d.years[0]))out.push(warn(`השנה ${d.years[0]} לא מופיעה במסמך.`));
  }
  return out}
/* years that a file covers, for documents that must cover more than one */
const covers=(f,name)=>{const n=A.years(flat(name));return n.length?n:A.years(String(f.text).slice(0,200000)).filter(y=>y<=2026)};

/* ---------- tables of employees ---------- */
const EMP={id:/^(ת\.? ?"?ז\.?|(מס(פר|\.)? )?ת\.? ?ז\.?|ת\.? ?זהות|זהות ה?עובד|תעודת זהות|מס(פר|'|\.)? ?(תעודת )?זהות|זהות|ת"ז עובד)$/,no:/^(עובד ?\(מס'?\)|מס(פר|'|\.)? ?ה?עובד|קוד עובד)$/,name:/^(עובד ?\(שם\)|שם( ה?עובד| מלא| ומשפחה)?|שם פרטי ומשפחה|שם משפחה ופרטי|שם משפחה ושם פרטי|עובד)$/,last:/^(שם )?משפחה$/,first:/^(שם )?פרטי$/,
  inst:/^(סמל( ה?מוסד)?|קוד מוסד)$/,dept:/^(שם |קוד )?מחלקה$/,edu:/השכלה|תואר/,role:/תפקיד|מקצוע/,scope:/((אחוז|היקף|%|חלקיות|אחוזי) ?ה?משרה)|^משרה$/,hours:/שעות/};
const COST={id:EMP.id,no:EMP.no,name:EMP.name,last:EMP.last,first:EMP.first,inst:EMP.inst,dept:EMP.dept,role:EMP.role,scope:EMP.scope,total:/^עלות$|^(סה"?כ|סך) ?(הכל )?ה?עלות|^עלות (ה?מעביד|ה?מעסיק|כוללת|ה?שכר|ה?העסקה)( כוללת)?$|^סה"?כ עלות/,gross:/ברוטו/};
const F126={id:EMP.id,name:EMP.name,last:EMP.last,first:EMP.first,gross:/ברוטו|משכורת|^שכר|^(סה"?כ )?הכנסה/};
/* the longest titles first: the title of a percentage repeats the words of the amount beside it */
const FUND={id:/^(ת\.?"?ז\.?|תעודת זהות|מס(פר|'|\.)? זהות)/,name:EMP.name,pA:/B ?\/ ?A/,pC:/D ?\/ ?C/,B:/הועבר.*(גמל|פנסי)/,D:/הועבר.*השתלמות/,C:/שכר.*השתלמות/,A:/לתגמולים|קצבה/,gross:/ברוטו/};
const word=s=>flat(s).split(' ').filter(Boolean).sort().join(' '); // first and family name in any order
/* a report may repeat its heading for every institution or year, so each row may start a new table */
function tables(sheets,alias,need){const out=[],info={heads:0,cols:new Set(),totals:[],comma:0};
  /* a percentage may also have one digit after the comma: 87,5 */
  const comma=(r,m)=>r.some((c,i)=>MosditExport.point(c)||/^(scope|hours|pA|pC)$/.test(m[i])&&/^\s*\d+,\d+\s*%?\s*$/.test(c)&&!MosditExport.thousands(c));
  const head=r=>{const must=['name','last','id'].find(k=>window.MosditPayments.detect([r],alias,k,170).n>=need);return must&&window.MosditPayments.detect([r],alias,must,170).map};
  for(const s of sheets){let map=null,inst='',group='',year=0;
    s.rows.forEach((r,at)=>{const line=flat(r.join(' '));if(!line)return;
      const h=head(r);if(h){map=h;group='';info.heads++;h.forEach(k=>k&&info.cols.add(k));info.titles=r;info.map=h;return}
      const cells=r.filter(c=>String(c??'').trim()!=='').length,sm=line.match(/סמל( מוסד)?\D{0,12}(\d{5,9})/),y=line.match(/לשנת (20\d\d)|שנה שנסתיימה.*(20\d\d)/);
      if(sm){inst=sm[2];group='';return}if(y)year=+(y[1]||y[2]);if(!map)return;
      const o={at};map.forEach((k,i)=>{if(k)o[k]=String(r[i]??'').trim().replace(/^(\d+)\.0+$/,'$1')});
      if(o.last||o.first)o.name=[o.last,o.first].filter(Boolean).join(' ');
      if(r.some(c=>/^(סהכ|סך הכל|סך הכול)/.test(flat(c)))){info.totals.push({row:r,map});if(comma(r,map))info.comma++;return}
      const vals=map.filter((k,i)=>k&&String(r[i]??'').trim()!=='').length;
      if(vals<2){if(cells<=2&&!/\d{5}/.test(line))group=line;return} // a line such as "aides"
      if(!o.name&&!o.id)return;
      if(o.inst)o.inst=o.inst.replace(/\D/g,'');else if(!('inst' in o)||!o.inst)o.inst=inst;
      if(comma(r,map))info.comma++;o.group=group;o.year=year;o.row=r;o.map=map;out.push(o)})}
  return {rows:out,...info}}
const idKey=v=>String(v||'').replace(/\D/g,'').replace(/^0+/,'');
const same=(a,b)=>{const x=idKey(a.id),y=idKey(b.id);return x&&y?x===y:!!a.name&&word(a.name)===word(b.name)};
const lookup=L=>{const i=new Map(),n=new Map();L.forEach((x,k)=>{const d=idKey(x.id);if(d&&!i.has(d))i.set(d,k);if(x.name&&!n.has(word(x.name)))n.set(word(x.name),k)});
  return x=>{const d=idKey(x.id);if(d&&i.size)return i.has(d)?i.get(d):-1;const w=word(x.name||'');return w&&n.has(w)?n.get(w):-1}};
/* one person may have several rows (institutions, months) */
const group=(L,keyOf)=>{const m=new Map();L.forEach(x=>{const k=keyOf(x);(m.get(k)||m.set(k,[]).get(k)).push(x)});return m};
const person=x=>idKey(x.id)||'n:'+word(x.name||'')||'r:'+x.at;

/* full: the annex, which must have every column. max: largest scope for one person, in percent */
function staffList(sheets,{full=true,max=140,hours=false}={}){
  const T=tables(sheets,EMP,full?3:2),L=T.rows,out=[],hot=[],c=T.cols,has=k=>c.has(k);
  if(!L.length)return {rows:[],issues:[bad('לא נמצאה בקובץ טבלת עובדים. צריך שורת כותרת עם שם, ת״ז ואחוז משרה.')],hot,sum:null};
  if(T.comma)out.push(point(T.comma));
  /* hours: the annex of this type asks for weekly hours, and its instructions for the scope */
  const byH=hours&&has('hours')&&!has('scope');
  if(full)[['id','ת״ז'],['role','תפקיד'],['edu','השכלה'],...(byH?[]:[['scope','אחוז משרה']]),...(hours&&!has('hours')?[['hours','שעות העסקה שבועיות']]:[])].forEach(([k,n])=>{if(!has(k))out.push(bad(`חסרה עמודה: ${n}.`))});
  else if(!has('scope'))out.push(bad('לא נמצאה עמודה של אחוז משרה.'));
  /* 0.5 and 50 are both used for half a position: decided for the whole file */
  const sc=L.map(x=>isNum(x.scope)?num(x.scope):null),k=sc.reduce((a,v)=>Math.max(a,v||0),0)<=3?100:1;L.forEach((x,i)=>{x.pct=sc[i]==null?null:r2(sc[i]*k)});
  const flag=(f,t,w)=>{const b=L.filter(f);if(b.length){out.push((w?warn:bad)(cnt('שורות '+t,b.length)));b.forEach(x=>hot.push([x,t]))}};
  if(full||has('id')){flag(x=>!idKey(x.id),'בלי ת״ז',!full);flag(x=>idKey(x.id)&&!window.MosditValidate.check('id',x.id).ok,'עם ת״ז שספרת הביקורת שלה שגויה')}
  if(full&&has('role'))flag(x=>!x.role&&!x.group,'בלי תפקיד');if(full&&has('edu'))flag(x=>!x.edu,'בלי השכלה',true);
  if(has('scope')){flag(x=>x.pct==null,'בלי אחוז משרה');flag(x=>x.pct!=null&&x.pct<=0,'עם אחוז משרה אפס או שלילי')}
  if(byH){out.push(warn('יש שעות שבועיות ואין אחוז משרה. בהנחיות מופיעים שניהם, וכדאי להוסיף.'));flag(x=>!(num(x.hours)>0),'בלי שעות שבועיות')}
  if(full&&L.every(x=>!x.inst))out.push(warn('לא נמצאו סמלי מוסד. הרשימה צריכה להיות מחולקת לפי מוסד.'));
  const P=group(L,person),over=[...P.values()].filter(v=>sum(v,x=>x.pct)>max+1e-6);
  if(over.length){out.push(warn(cnt(`עובדים עם היקף משרה כולל מעל ${max}%`,over.length)));over.forEach(v=>hot.push([v[0],`היקף כולל ${sum(v,x=>x.pct)}%`]))}
  const twice=[...group(L.filter(x=>idKey(x.id)),x=>person(x)+'|'+x.inst+'|'+flat(x.role)).values()].filter(v=>v.length>1);
  if(twice.length){out.push(warn(cnt('עובדים שמופיעים יותר מפעם אחת באותו מוסד ובאותו תפקיד',twice.length)));twice.forEach(v=>hot.push([v[0],'מופיע פעמיים']))}
  return {rows:L,issues:out,hot,sum:{people:P.size,...(byH?{hours:sum(L,x=>num(x.hours)||0)}:{}),fte:r2(sum(L,x=>x.pct)/100),inst:[...group(L,x=>x.inst||'').entries()].map(([i,v])=>({inst:i,people:group(v,person).size,fte:r2(sum(v,x=>x.pct)/100)})),groups:[...group(L,x=>x.group||'').entries()].filter(([g])=>g).map(([g,v])=>({group:g,people:group(v,person).size,fte:r2(sum(v,x=>x.pct)/100)}))}}}

/* months of the title "MM/YY-MM/YY" as a list of yyyy-mm */
function period(sheets){for(const s of sheets)for(const r of s.rows.slice(0,8)){const m=r.join(' ').match(/(?<![\d/])(\d{1,2})\/(\d{4}|\d{2})\s*[-–]\s*(\d{1,2})\/(\d{4}|\d{2})(?![\d/])/);if(!m)continue;
    const y=v=>+v<100?2000+ +v:+v;let a=y(m[2])*12+ +m[1]-1,b=y(m[4])*12+ +m[3]-1;if(a>b)[a,b]=[b,a];if(b-a>23||+m[1]>12||+m[3]>12)continue;
    return Array.from({length:b-a+1},(_,i)=>`${Math.floor((a+i)/12)}-${String((a+i)%12+1).padStart(2,'0')}`)}
  /* a sheet for every month: all of them must say which one */
  const M=sheets.filter(s=>s.rows.length>1).map(s=>{const m=[s.name,...s.rows.slice(0,4).map(r=>r.join(' '))].map(t=>String(t).match(/^\s*(?:.*חודש\D{0,8})?(\d{1,2})[\/.\-](20\d\d)\s*$/)).find(m=>m&&+m[1]>=1&&+m[1]<=12);return m?`${m[2]}-${m[1].padStart(2,'0')}`:''});
  return M.length&&M.every(Boolean)?[...new Set(M)].sort():[]}
/* payroll cost report. Every numeric column that is not a known field is a cost of the employer, beside the gross */
function costReport(sheets){
  let T=tables(sheets,COST,2);if(!T.cols.has('gross')){const o=tables(sheets,{...COST,gross:/^סה"?כ ה?(תשלומים|שכר|משכורת)$/},2);if(o.cols.has('gross'))T=o}
  const L=T.rows,out=[],hot=[],months=period(sheets);
  if(!L.length||!T.cols.has('gross'))return {rows:[],months,issues:[bad('לא נמצאה בקובץ טבלת שכר. צריך שורת כותרת עם שם עובד, ברוטו וסך העלות.')],hot,sum:null};
  if(T.comma)out.push(point(T.comma));
  let hasT=T.cols.has('total');const nm=new Map(),skip=/^(מס(פר)? (עובד|תג|זהות)|עובד|קוד|חודש|תאריך|ימי|שעות)/;
  /* a total under another title: a column that equals the sum of all the others. Without this it would be counted twice */
  if(!hasT){const cand=T.map.map((k,i)=>i).filter(i=>!T.map[i]&&L.some(x=>isNum(x.row[i])&&num(x.row[i])));
    const t=cand.find(i=>{const v=L.filter(x=>isNum(x.row[i])&&num(x.row[i]));return v.length>=L.length*.8&&v.filter(x=>{const all=cand.filter(j=>j!==i&&isNum(x.row[j])&&!skip.test(flat(T.titles[j]))).map(j=>num(x.row[j]));return all.some(Boolean)&&Math.abs((num(x.gross)||0)+all.reduce((a,b)=>a+b,0)-num(x.row[i]))<=1}).length>=v.length*.8});
    if(t!=null){hasT=true;L.forEach(x=>{x.map=x.map.slice();x.map[t]='total';x.total=String(x.row[t]??'')})}}
  L.forEach(x=>{x.g=num(x.gross)||0;x.parts=[];x.map.forEach((k,i)=>{const t=String(T.titles[i]??'').trim();if(k||!t||!hasT&&/^(סהכ|סך)/.test(flat(t))||!isNum(x.row[i])||skip.test(flat(t)))return;x.parts.push([t,num(x.row[i])]);nm.set(t,r2((nm.get(t)||0)+num(x.row[i])))});
    x.c=hasT&&isNum(x.total)?num(x.total):r2(x.g+x.parts.reduce((a,p)=>a+p[1],0));x.diff=r2(x.g+x.parts.reduce((a,p)=>a+p[1],0)-x.c)});
  if(!hasT)out.push(warn('אין בדוח עמודה של סך העלות, ולכן היא חושבה מסכום העמודות.'));
  const off=L.filter(x=>Math.abs(x.diff)>1);
  if(hasT&&off.length&&off.length<L.length*.5){out.push(bad(cnt('שורות שבהן הברוטו וההפרשות לא מסתכמים לסך העלות',off.length)));off.forEach(x=>hot.push([x,'הפרש '+x.diff]))}
  else if(off.length)out.push(warn('סך העלות אינו סכום פשוט של העמודות בדוח הזה, ולכן ההרכב לא נבדק.'));
  const neg=L.filter(x=>x.g<0||x.c<0);if(neg.length){out.push(warn(cnt('שורות עם סכום שלילי',neg.length)));neg.forEach(x=>hot.push([x,'סכום שלילי']))}
  const S={gross:sum(L,x=>x.g),cost:sum(L,x=>x.c)},tot=T.totals[T.totals.length-1];
  if(tot&&T.totals.length===1){const v=k=>{const i=tot.map.indexOf(k);return i>=0&&isNum(tot.row[i])?num(tot.row[i]):null};
    [['gross','הברוטו'],['total','העלות']].forEach(([k,n])=>{const a=v(k),b=k==='gross'?S.gross:S.cost;if(a!=null&&Math.abs(a-b)>1)out.push(bad(`סכום ${n} בשורת הסיכום שונה מסכום השורות. הפרש: ${Math.abs(r2(a-b)).toLocaleString('he-IL')} ₪.`))})}
  if(!months.length)out.push(warn('לא נמצאה בכותרת הדוח התקופה שלו (חודש/שנה עד חודש/שנה).'));
  const P=group(L,x=>x.no?'#'+x.no:person(x));
  const people=[...P.values()].map(v=>({id:v[0].id,no:v[0].no,name:v[0].name,dept:v[0].dept||'',g:sum(v,x=>x.g),c:sum(v,x=>x.c)})).sort((a,b)=>b.c-a.c);
  return {rows:L,months,issues:out,hot,people,sum:{...S,people:P.size,er:r2(S.cost-S.gross),parts:off.length>=L.length*.5?[]:[...nm.entries()].filter(p=>p[1]),dept:[...group(people,x=>x.dept).entries()].map(([d,v])=>({dept:d,people:v.length,gross:sum(v,x=>x.g),cost:sum(v,x=>x.c)})).sort((a,b)=>b.cost-a.cost)}}}

function form126(sheets,name){let T=tables(sheets,F126,2);if(!T.cols.has('gross')){const o=tables(sheets,{...F126,gross:/^(סה"?כ )?ה?תשלומים/},2);if(o.cols.has('gross'))T=o}
  const ys=A.years(flat(name)),L=T.rows;
  const y=ys[ys.length-1]||A.years(sheets.map(s=>s.name+' '+s.rows.slice(0,8).map(r=>r.join(' ')).join(' ')).join(' ')).filter(v=>v<=2026).pop()||0;
  if(!L.length)return {rows:[],year:y,issues:[warn('לא נמצאה בקובץ טבלת עובדים של טופס 126. אם זה חלק א׳, לוודא שגם חלק ב׳ הועלה.')],hot:[],sum:null};
  const out=[],hot=[],no=L.filter(x=>idKey(x.id)&&!window.MosditValidate.check('id',x.id).ok);
  if(no.length){out.push(warn(cnt('שורות עם ת״ז שספרת הביקורת שלה שגויה',no.length)));no.forEach(x=>hot.push([x,'ת״ז שגויה']))}
  if(T.comma)out.push(point(T.comma));
  if(!y)out.push(warn('לא זוהתה שנת המס של הטופס. כדאי לכתוב אותה בשם הקובץ.'));
  L.forEach(x=>{x.g=isNum(x.gross)?num(x.gross):0});
  return {rows:L,year:y,issues:out,hot,sum:{people:group(L,person).size,gross:sum(L,x=>x.g)}}}

/* the annex of payments to funds. The rates come from contrib.js: the least that the extension order and the study fund ask */
function fundsReport(sheets,name){
  const T=tables(sheets,FUND,4),ys=A.years(flat(name)),L=T.rows,out=[],hot=[];
  if(!L.length)return {rows:[],issues:[bad('לא נמצאה בקובץ הטבלה של הנספח: שכר ברוטו, שכר לתגמולים והסכום שהועבר.')],hot,years:[]};
  L.forEach(x=>{if(!x.year)x.year=ys.length===1?ys[0]:0;['A','B','C','D'].forEach(k=>{x['v'+k]=isNum(x[k])?num(x[k]):0});x.g=isNum(x.gross)?num(x.gross):0;
    x.rA=x.vA?r2(x.vB/x.vA*100):null;x.rC=x.vC?r2(x.vD/x.vC*100):null});
  if(T.comma)out.push(point(T.comma));
  const C=window.MosditContrib,law=C.rates('admin'),low=law.rpen+law.sev,study=C.STUDY.reg.redu;
  const pct=v=>{const n=num(v);return isNum(v)?(Math.abs(n)<=1&&!String(v).includes('%')?n*100:n):null};
  const flag=(f,t,w)=>{const b=L.filter(f);if(b.length){out.push((w?warn:bad)(cnt('שורות '+t,b.length)));b.forEach(x=>hot.push([x,t]))}};
  if(!L.every(x=>x.year))out.push(warn('יש שורות שלא ברור לאיזו שנה הן שייכות.'));
  flag(x=>!idKey(x.id),'בלי ת״ז');flag(x=>idKey(x.id)&&!window.MosditValidate.check('id',x.id).ok,'עם ת״ז שספרת הביקורת שלה שגויה');
  flag(x=>x.vA>0&&!x.vB,'עם שכר לתגמולים ובלי סכום שהועבר לפנסיה או לגמל');flag(x=>x.vC>0&&!x.vD,'עם שכר להשתלמות ובלי סכום שהועבר');
  flag(x=>x.rA!=null&&pct(x.pA)!=null&&Math.abs(pct(x.pA)-x.rA)>.1,'שבהן האחוז B/A הרשום שונה מהחישוב');flag(x=>x.rC!=null&&pct(x.pC)!=null&&Math.abs(pct(x.pC)-x.rC)>.1,'שבהן האחוז D/C הרשום שונה מהחישוב');
  flag(x=>x.vA>x.g+1||x.vC>x.g+1,'שבהן השכר להפרשות גבוה מהברוטו',true);
  flag(x=>x.vB>0&&x.rA<low-.05,`שבהן ההפקדה לפנסיה ולפיצויים נמוכה מ-${low}% (המינימום בצו ההרחבה)`,true);
  flag(x=>x.vD>0&&x.rC<study-.05,`שבהן ההפקדה להשתלמות נמוכה מ-${study}%`,true);
  const Y=[...group(L,x=>x.year).entries()].sort((a,b)=>a[0]-b[0]).map(([year,v])=>{const s={year,people:group(v,person).size,g:sum(v,x=>x.g),A:sum(v,x=>x.vA),B:sum(v,x=>x.vB),C:sum(v,x=>x.vC),D:sum(v,x=>x.vD)};return {...s,rA:s.A?r2(s.B/s.A*100):null,rC:s.C?r2(s.D/s.C*100):null}});
  return {rows:L,issues:out,hot,years:Y}}

/* ---------- one document against another ---------- */
/* rows of L that come before a row they should follow, by their order in M. sect: the parts inside which the order counts */
function misplaced(L,M,sect){const at=lookup(M),out=[];
  group(L,sect).forEach(v=>{let last=-1;v.forEach(x=>{const i=at(x);if(i<0)return;if(i<last)out.push(x);else last=i})});return out}
const absent=(L,M)=>{const at=lookup(M);return [...group(L,person).values()].map(v=>v[0]).filter(x=>at(x)<0)};
/* d: {employees, scope, costs:[], f126:[], funds:[]}. Returns issues by document, rows for the open page and figures */
function cross(d){
  const by={},hot=[],fig=[],add=(id,i)=>(by[id]=by[id]||[]).push(i),list=(L,t)=>L.forEach(x=>hot.push([x,t]));
  const E=d.employees&&d.employees.rows.length?d.employees.rows:null,S=d.scope&&d.scope.rows.length?d.scope.rows:null,y126=y=>(d.f126||[]).find(x=>x.year===y&&x.rows.length);
  const t25=y126(2025);
  if(E&&t25){const m=misplaced(E,t25.rows,x=>x.inst+'|'+x.group);if(m.length){add('employees',bad(cnt('שורות שלא באותו סדר כמו בטופס 126 לשנת 2025',m.length)));list(m,'לא באותו סדר כמו בטופס 126')}
    const a=absent(E,t25.rows);if(a.length){add('employees',warn(cnt('עובדים ברשימה שלא נמצאו בטופס 126 לשנת 2025',a.length)));list(a,'לא בטופס 126 לשנת 2025')}}
  if(E&&S){const at=group(S,person),diff=[...group(E,person).entries()].filter(([k,v])=>at.has(k)&&v.some(x=>x.pct!=null)&&Math.abs(sum(v,x=>x.pct)-sum(at.get(k),x=>x.pct))>1);
    if(diff.length){add('employees',warn(cnt('עובדים עם אחוז משרה שונה בין הרשימה לבין דוח נתוני המשרה',diff.length)));diff.forEach(([k,v])=>hot.push([v[0],`ברשימה ${sum(v,x=>x.pct)}%, בנתוני המשרה ${sum(at.get(k),x=>x.pct)}%`]))}}
  const F=(d.funds||[]).flatMap(x=>x.rows);
  [...new Set(F.map(x=>x.year))].forEach(y=>{const t=y126(y),L=F.filter(x=>x.year===y);if(!t)return;const at=lookup(t.rows);
    const m=misplaced(L,t.rows,()=>1);if(m.length){add('funds',bad(cnt(`שורות שלא באותו סדר כמו בטופס 126 לשנת ${y}`,m.length)));list(m,'לא באותו סדר כמו בטופס 126')}
    const a=absent(t.rows,L);if(a.length){add('funds',bad(cnt(`עובדים בטופס 126 לשנת ${y} שחסרים בנספח`,a.length)));list(a,`בטופס 126 לשנת ${y} ולא בנספח`)}
    const T=group(t.rows,person),g=[...group(L,person).values()].filter(v=>{const r=at(v[0]);if(r<0)return false;return Math.abs(sum(T.get(person(t.rows[r])),x=>x.g)-sum(v,x=>x.g))>1}).map(v=>v[0]);
    if(g.length){add('funds',bad(cnt(`עובדים שהברוטו שלהם בנספח שונה מטופס 126 לשנת ${y}`,g.length)));list(g,'ברוטו שונה מטופס 126')}});
  /* cost reports: different periods are added up, the same month twice is not */
  const C=(d.costs||[]).filter(x=>x.rows.length),months=C.flatMap(x=>x.months),uniq=[...new Set(months)].sort();
  if(months.length!==uniq.length)add('cost',bad('שני דוחות עלות שכר כוללים אותו חודש, והסכומים נספרו פעמיים.'));
  let cost=null;
  if(C.length){const P=[...group(C.flatMap(x=>x.people),x=>x.no?'#'+x.no:person(x)).values()].map(v=>({id:v[0].id,no:v[0].no,name:v[0].name,dept:v[0].dept,g:sum(v,x=>x.g),c:sum(v,x=>x.c)})).sort((a,b)=>b.c-a.c);
    cost={people:P,months:uniq,dup:months.length!==uniq.length,gross:sum(P,x=>x.g),total:sum(P,x=>x.c)};
    const base=S||E;
    if(base){const a=absent(P,base),b=absent(base,P),n=S?'בדוח נתוני המשרה':'ברשימת העובדים';
      if(a.length){add('cost',warn(cnt(`עובדים עם שכר שלא נמצאו ${n}`,a.length)));list(a,'מקבל שכר, ולא נמצא '+n)}
      if(b.length){add(S?'scope':'employees',warn(cnt('עובדים שלא נמצאו בדוח עלות השכר',b.length)));list(b,'לא נמצא בדוח עלות השכר')}
      const at=lookup(base),G=group(base,person);
      if(uniq.length&&!cost.dup)cost.full=P.map(x=>{const i=at(x);if(i<0)return null;const p=sum(G.get(person(base[i])),z=>z.pct);return p>0&&x.c>0?{...x,pct:p,month:r2(x.c/uniq.length/(p/100))}:null}).filter(Boolean)}
    for(const y of [2024,2025]){const t=y126(y);if(t&&uniq.length===12&&uniq.every(m=>m.startsWith(y+'-'))&&!cost.dup)fig.push([`ברוטו לשנת ${y}: דוח עלות השכר מול טופס 126`,cost.gross,t.sum.gross])}}
  return {by,hot,fig,cost}}
/* ---------- the verbal report ---------- */
/* The rule of the owner of the system: the five highest paid in the verbal report must agree with the other reports, and the
   number of employees is everybody who was paid during the year, as in form 126.
   The form of the registrar asks for the gross of the year, and annex 6 for the cost, in thousands. So the gross is compared with
   form 126 (without it, with a payroll report of the whole year), and the annex with the cost in that payroll report. */
/* what the payroll reports say about one year: {gross: people, gFrom, paid: people of a whole year, each month once, n, nFrom} */
function payOf(y,X,f126){
  const q=X.cost,whole=q&&!q.dup&&q.months.length===12&&q.months.every(m=>m.startsWith(y+'-')),t=(f126||[]).find(x=>x.year===y&&x.sum),paid=whole?q.people:null;
  const gross=t&&t.sum.gross>0?[...group(t.rows,person).values()].map(v=>({id:v[0].id,name:v[0].name,g:sum(v,x=>x.g)})):null;
  return {gross:gross||paid,gFrom:gross?'טופס 126':'דוח עלות השכר',paid,n:t?t.sum.people:whole?q.people.filter(x=>x.g||x.c).length:null,nFrom:t?'טופס 126':whole?'דוח עלות השכר':''}}
/* the one row of a person, by id number and otherwise by name. null: not there, undefined: two people with this name */
const find=(L,r)=>{const d=idKey(r.id);if(d){const x=L.find(x=>idKey(x.id)===d);if(x)return x}
  if(!r.name)return d?null:undefined;const m=L.filter(x=>word(x.name||'')===word(r.name)&&!(d&&idKey(x.id)));return m.length>1?undefined:m[0]||null};
/* v: {rows:[{name, id, v: gross in the verbal report, a: cost in the annex, in thousands, unit: what the last digit of a is worth}], n, m: employees in form 126, when typed}.
   An empty field is null, and 0 says that the person is not in that report. pay: from payOf. annex: whether the annex covers this year.
   Returns {issues, marks: by row, {ok, t}} */
function verbal(v,pay,annex){
  const out=[],marks=[],rows=((v&&v.rows)||[]).map((r,i)=>({...r,i})).filter(r=>r.name||r.v!=null||r.a!=null),G=pay.gross,C=pay.paid;
  const KINDS={id:['הסכום בדוח המילולי הוא מספר הזהות','מקבלי שכר גבוה שבמקום הסכום שלהם בדוח המילולי רשום מספר הזהות'],gross:[`הברוטו שונה מ${pay.gFrom}`,`מקבלי שכר גבוה שהברוטו שלהם בדוח המילולי שונה מ${pay.gFrom}`],
    who:[`לא בין חמשת הגבוהים ב${pay.gFrom}`,`מקבלי שכר גבוה בדוח המילולי או בנספח ו׳ שאינם בין חמשת הגבוהים ב${pay.gFrom}`],noV:['לא מופיע בדוח המילולי','מקבלי שכר גבוה שמופיעים בנספח ו׳ ולא בדוח המילולי'],noA:['לא מופיע בנספח ו׳','מקבלי שכר גבוה שמופיעים בדוח המילולי ולא בנספח ו׳'],
    unit:['בנספח ו׳ נרשם ב-₪ ולא באלפי ₪','מקבלי שכר גבוה שהעלות שלהם בנספח ו׳ נראית רשומה ב-₪ ולא באלפי ₪'],low:['העלות בנספח ו׳ נמוכה מהברוטו','מקבלי שכר גבוה שעלות השכר שלהם בנספח ו׳ נמוכה מהברוטו בדוח המילולי'],cost:['נספח ו׳ שונה מדוח עלות השכר','מקבלי שכר גבוה שהעלות שלהם בנספח ו׳ שונה מדוח עלות השכר']};
  const n={},top=(L,k)=>L.map(x=>x[k]||0).sort((a,b)=>b-a)[Math.min(5,L.length)-1];let part=0,same_=0;
  for(const r of rows){const bads=[],asks=[],no=k=>{n[k]=(n[k]||0)+1;bads.push(KINDS[k][0])},A=annex?r.a:null;
    const g=G?find(G,r):null,c=C?find(C,r):null,wrong=r.v&&idKey(r.id)===String(r.v);
    if(r.v==null||annex&&A==null||!G&&!annex)asks.push('לא הושלם');
    else if(!G)asks.push('הברוטו לא הושווה, כי אין טופס 126');
    if(r.v===0)no('noV');if(A===0)no('noA');if(wrong)no('id');
    if(G){if(g===undefined)asks.push(r.name?`יש יותר מעובד אחד בשם הזה ב${pay.gFrom}`:'חסר שם');
      else if(!g||g.g<top(G,'g')&&!(c&&c.c>=top(C,'c')))no('who');
      if(g&&r.v&&!wrong&&Math.abs(r.v-g.g)>1)no('gross')}
    if(A){const off=r.unit*500+.01;
      if(A>=10000)no('unit');else{
        if(r.v&&!wrong&&A*1000+off<r.v)no('low');
        if(c&&Math.abs(A*1000-c.c)>off)no('cost');
        else if(!c&&r.v&&!wrong&&Math.abs(A*1000-r.v)<=off){same_++;asks.push('העלות בנספח ו׳ שווה לברוטו')}}}
    if(!bads.length&&asks.some(t=>!/שווה לברוטו/.test(t)))part++;
    marks[r.i]=bads.length?{ok:false,t:bads.join(', ')}:asks.length?{ok:null,t:asks.join(', ')}:{ok:true,t:'תואם'}}
  const none=v&&v.n===0;
  if(!rows.length){if(!none)out.push(warn('נתוני חמשת מקבלי השכר הגבוה בדוח המילולי עוד לא הושוו לשאר הדוחות. הם חייבים להתאים.'))}
  else{
    Object.keys(KINDS).forEach(k=>{if(n[k])out.push(bad(cnt(KINDS[k][1],n[k])))});
    if(same_)out.push(warn(cnt('מקבלי שכר גבוה שעלות השכר שלהם בנספח ו׳ שווה לברוטו. העלות אמורה לכלול גם הפרשות',same_)));
    if(part)out.push(warn(cnt('שורות של מקבלי שכר גבוה שההשוואה שלהן לא הושלמה',part)));
    const all=G?Math.min(5,G.length):5,has=rows.filter(r=>r.v).length;if(has<all)out.push(warn(`הושוו ${has} מתוך ${all} מקבלי השכר הגבוה בדוח המילולי.`))}
  const own=pay.nFrom==='טופס 126'?pay.n:(v&&v.m)??pay.n,from=own==null?'':pay.nFrom==='טופס 126'||v&&v.m!=null?'טופס 126':pay.nFrom;
  if(!v||v.n==null)out.push(warn('מספר העובדים בדוח המילולי עוד לא ידוע, ולכן לא הושווה לטופס 126.'));
  else if(own==null)out.push(warn('עוד לא הועלה טופס 126 באקסל לשנה הזו, ולכן מספר העובדים בדוח המילולי לא הושווה.'));
  else if(own!==v.n)out.push((from==='טופס 126'?bad:warn)(`מספר העובדים בדוח המילולי שונה מהמספר המצטבר לשנה ב${from}.`));
  return {issues:out,marks}}
/* salaries and income in a trial balance that was already read by trialbalance.js. No norm here. */
function balance(d){const T=window.TrialBalance,S=k=>sum(d.accounts.flatMap(a=>a.parts&&a.parts.length?a.parts.map(p=>({k:p.k,v:T.amount(p.k,p.net)})):[{k:a.k,v:T.amount(a.k,a.net)}]).filter(x=>x.k===k),x=>x.v);
  return {year:d.year||0,months:d.months||0,teach:S('ex_teach'),office:S('ga_salary'),moe:S('inc_moe'),open:d.accounts.filter(a=>!a.k&&!(a.parts&&a.parts.length)).length}}

/* ---------- the state of every document ---------- */
/* c: {type, kind, docs:{id:{files:[{fmt, issues, years, name?}], calc, exp, signed, seen, na}}} */
const STATE={ok:['תקין','on'],check:['לבדיקה','st-pending'],bad:['לא תקין','st-blocked'],missing:['חסר','st-blocked'],na:['לא נדרש','']};
function state(id,c,today){const d=A.DOCS[id],r=(c.docs||{})[id]||{},fs=r.files||[],t=A.TYPES[c.type],why=[],ask=[];
  if(r.na||d.only&&!d.only.includes(c.kind))return {id,s:'na',why:r.na?['סומן שלא נדרש. לוודא שמוגשת הצהרה במקום המסמך.']:['לא נדרש לסוג ההתאגדות הזה.'],ask};
  if(!fs.length)return {id,s:'missing',why,ask};
  const all=fs.flatMap(f=>f.issues||[]).concat(r.calc||[]);
  all.forEach(i=>{const L=i.l==='bad'?why:ask;if(!L.includes(i.t))L.push(i.t)});
  if(d.both&&!fs.some(f=>f.fmt==='xlsx'))why.push('חסרה גרסת Excel.');
  if((d.both||d.sign)&&!fs.some(f=>f.fmt==='pdf'||f.fmt==='img')&&!fs.some(f=>f.fmt==='word'))why.push('חסרה גרסת PDF חתומה.');
  if(d.years&&d.years.length>1){const got=new Set(fs.flatMap(f=>f.years||[])),no=d.years.filter(y=>!got.has(y));if(got.size&&no.length)ask.push(`לא נמצאה התייחסות לשנת ${no.join(', ')}.`)}
  if(d.exp){if(!r.exp)ask.push('לא הוזן תאריך תוקף.');else if(r.exp<today)why.push('פג תוקף.');else if(t.due&&today<=t.due&&r.exp<t.due)ask.push('התוקף מסתיים לפני המועד האחרון להגשה.')}
  /* a missing date or signature is not something that can be waved through */
  const must=d.exp&&!r.exp,sign=d.sign&&!r.signed;if(sign)ask.push('לאשר שהחתימות קיימות.');
  /* notes: something to look at that the user can confirm */
  return {id,s:why.length?'bad':must||sign||ask.length&&!r.seen?'check':'ok',why,ask,notes:ask.length-(must?1:0)-(sign?1:0)>0}}
function evaluate(c,today){const t=A.TYPES[c.type],rows=t.docs.map((id,i)=>({...state(id,c,today),no:i+1})),opt=t.opt.map(id=>state(id,c,today)),n=k=>rows.filter(r=>r.s===k).length,need=rows.length-n('na');
  return {rows,opt,need,ok:n('ok'),bad:n('bad'),check:n('check'),missing:n('missing'),na:n('na'),found:need-n('missing'),score:need?Math.floor(n('ok')/need*100):0}}
window.MosditAuditCheck={samePerson:same,FMT,STATE,read,format,checkFile,people,covers,validUntil,staffList,costReport,form126,fundsReport,cross,balance,scanLines,payOf,verbal,state,evaluate,period,misplaced};
})();
