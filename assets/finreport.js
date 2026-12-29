/* finreport.js: finds in an audited financial report (PDF, also scanned, Excel or CSV) the amounts of the strength form.
   Runs in the browser only. It only proposes: every line is shown to the user, who approves it (see fin-import.js).
   A line that is not recognised for certain says why. No scoring rules here. */
(function(){
"use strict";
const flat=s=>String(s??'').replace(/["'״׳”“’‘`]/g,'').replace(/[\u200e\u200f\u202a-\u202e]/g,'').replace(/\s+/g,' ').trim();
const r2=n=>Math.round(n*100)/100;
/* an amount, a dash (zero) or null. Brackets mean minus; PDF text may hold them reversed */
const val=s=>{const t=s.replace(/[\s₪\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[−–—]/g,'-');if(t==='-')return 0;const m=/^([()]?)(-?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(-?)([()]?)$/.exec(t);
  return m?(m[1]||m[6]||m[2]||m[5]?-1:1)*Number(m[3].replace(/,/g,'')+(m[4]||'')):null};
const join=its=>its.reduce((a,i,n)=>a+(n&&its[n-1].x0-i.x1>i.h*.15?' ':'')+i.s,'');
/* joins pieces of one number, such as "(" "1,200" ")" */
const tokens=items=>window.TrialBalance.tokens(items);

/* where in the report a line is */
const PART=[['notes',/^בי?אורים לדוח/],['changes',/^דו(ח|חות) על השינויים/],['activity',/^דו(ח|חות) (על )?(הפעילו|הכנסות והוצאות|ההכנסות וההוצאות|רווח והפסד)/],['balance',/^(מאזן($| ליום| לימים)|מאזנים|דו(ח|חות) על המצב הכספי)/],['other',/^(דוח רוא|תוכן הע|דוח התאמה|הצהרת|דו(ח|חות) על תזרים)/]];
const NOTE=[['',/מימון|מראש|לקבל/],['ga',/הנהלה וכלליות/],['act',/עלות הפעילו/],['inc',/מחזור הפעילו|הכנסות/]];
const GROUP=[['longa',/^(רכוש|נכסים|השקעות|פי?קדונות).*לזמן ארוך/],['long',/התחייבויות (לזמן ארוך|לא שוטפות)/],['short',/התחייבויות (שוטפות|לזמן קצר)/],['current',/^(רכוש שוטף|נכסים שוטפים)/],['net',/^(ה?(עודף|ג[י]?רעון) )?ב?נכסים נטו|^הון עצמי|^(עודף|ג[י]?רעון) (נצבר|מצטבר)/]];
const ASSET=/^(current|longa|fixed)$/,LIAB=/^(short|long)$/;
const NAMES={current:'הרכוש השוטף',longa:'הנכסים לזמן ארוך',fixed:'הרכוש הקבוע',short:'ההתחייבויות השוטפות',long:'ההתחייבויות לזמן ארוך',net:'הנכסים נטו',inc:'ההכנסות',act:'עלות הפעילות',ga:'הנהלה וכלליות',fin:'המימון'};
/* the words around the years in a column heading, such as "31 בדצמבר 2025" */
const HEADW=/^(ליום|ביום|לימים|לשנה|לשנים|שנה|שנת|שהסתיימה|שנסתיימה|שהסתיימו|בי?אור|בי?אורים|בדצמבר|דצמבר|סעיף|שח|ש|ח|מס|בשקלים|חדשים|מבוקר|\d{1,2}|[-–,.:()])$/;
const headOnly=s=>flat(s).split(' ').every(w=>!w||HEADW.test(w));
const yearOf=s=>{const m=/^(.*?)(?:^|[^\d,])(20\d\d)$/.exec(' '+flat(s));if(!m)return 0;const rest=m[1].trim();return !rest||headOnly(rest)||/^\d{1,2}[./]\d{1,2}$/.test(rest)?+m[2]:0};
/* The unit of the report. 1000: the line is a heading that says thousands. 1: a heading that says shekels.
   'part': thousands, maybe of one table only. 'ask': thousands are mentioned, but not as a heading ("a guarantee of 500 אלפי ש״ח"), so nothing is multiplied and the person is told. 0: nothing */
const MONTH='(?:ינואר|פברואר|מרץ|מרס|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר)';
const SHEK='(?:₪|(?:שח|ש ח|שקלים|שקל|NIS)(?: חדשים| חדש)?)(?![א-ת])';
const THOU=new RegExp(`(^|[^א-ת])(?:([בל]?)אלפי ${SHEK}|(?:ב?שקלים חדשים|ב?שקלים|${SHEK}) ב?אלפים(?![א-ת])|₪ ב?אלפי(?![א-ת])|ב?אשח(?![א-ת])|ב?א' ?${SHEK}|K ?₪)`,'g');
const HEADS=/^(ליום|ביום|לימים|לשנה|לשנים|שנה|שנת|לתקופה|ש?הסתיימה|שנסתיימה|ש?הסתיימו|ב?י?אור|ב?י?אורים|ב?דצמבר|מס|מספר|סעיף|ה?סכומים|ה?נתונים|ה?מספרים|מוצגים|מדווחים|נקובים|ערוכים|ערוך|ה?מבוקרי?ם?|בלתי|מעוגל|מעוגלים|נומינליים|נומינלי|מדווח|כל|הכל|ב|ל|על|ה?מאזן|במאזן|דוח|דוחות|בדוח|ב?דוחות|ה?מצב|ה?כספי|כספיים|ה?פעילות|ה?פעילויות|ה?שינויים|נטו|נכסים|בנכסים|התחייבויות|רכוש|שוטף|שוטפים|שוטפות|תזרים|תזרימי|ה?מזומנים|סך|סהכ|פירוט|ה?הרכב|המשך|\*+)$/;
const HEAD_WORDS=new RegExp(`^(?:${HEADS.source.slice(2,-2)})*$`); // heading words, also joined, such as לדוחות
const unitOf=raw=>{let t=String(raw??'').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/^\s*\d{1,2}\.\s+(?=\D)/,'').replace(/[-–]\s*\d{1,3}\s*[-–]\s*$/,'').replace(/%/g,' ').replace(/ש['’׳„]ח(?![א-ת])/g,'שח').replace(/ש\s?(["״”“]|''|’’|׳׳|\.)\s?ח(?![א-ת])\.?/g,'שח').replace(/["״”“]|''|’’|׳׳/g,'').replace(/[’׳`‘]/g,"'").replace(/ '/g,"'").replace(/[()[\]]/g,' ').replace(/[:;,*|־–—-]+(?!\d)|\.(?=\s|$)/g,' ').replace(/\s+/g,' ').trim();
  t=t.replace(/^ה?עמות[הת] [^\d]*? ?ער(?=\s|$)/,' ').replace(/(^|\s)\d{1,2}[./]\d{1,2}[./](?:20)?\d\d(?!\d)/g,' ').replace(new RegExp(`(^|\\s)\\d{1,2} ב?${MONTH}(?=\\s|$)`,'g'),' ').replace(/(^|\s)20\d\d(?=\s|$)/g,' ').replace(/(ב?י?אור(?:ים)?) (?:מס'? )?\d{1,2}'?[א-ת]?(?=\s|$)/g,'$1').replace(/(^|\s)עמוד \d{1,3}(?=\s|$)/g,' ').replace(/\s+/g,' ').trim();
  t=t.replace(/,? ?(אלא|למעט) אם (כן )?צוין אחרת( במפורש)?/,'').trim();
  let pre=false,hit=false,aleph=false;const rest=t.replace(THOU,(m,a,p)=>{hit=true;if(p==='ב')pre=true;if(/א'/.test(m))aleph=true;return a+' '}).trim(),W=rest.split(/\s+/).filter(Boolean),head=W.every(w=>HEADS.test(w))&&!(aleph&&/(אור|אורים|סעיף|מס|מספר)(\s|$)/.test(rest)); // "note א'" is a letter, not a thousand
  if(hit)return head||pre&&!/\d|(^|\s)(ו?ש?לא|אינ[םוהן]|מאות|עשרות|כמה|בסך|סך של|מאה|אלא)(\s|$)/.test(rest)&&t.length<60?head||/(^|\s)ה?(סכומים|דוח|דוחות)(\s|$)/.test(rest)&&!/(^|\s)(ב?ביאור|ב?באור|ב?טבלה|זה|זו|הוצגו?|היה|היו|ה?קודמת)(\s|$)/.test(rest)?1000:'part':'ask';
  if(/^(ב?אלפים)$/.test(rest))return 'part';
  if(/(^|[^א-ת])[בלמ]?אלפי(?![א-ת])|(^|\s)באלפים(?![א-ת])/.test(t))return 'ask';
  /* word by word, and only words of a normal length: one long test of the whole line may never end */
  return new RegExp(SHEK).test(t)&&t.replace(new RegExp(SHEK,'g'),' ').split(/\s+/).every(w=>w.length<25&&HEAD_WORDS.test(w))?1:0};
/* a piece of a number that the PDF cut: "505," or "505,00" or ",000" or "05,000". "3,4" is two notes */
const PART_NUM=/^[()\-−–]*[\d,]*\d[\d,]*(\.\d+)?[()\-−–]*$/;
const torn=s=>{const t=s.replace(/[\s₪()\-−–]/g,'').replace(/\.\d+$/,'');if(!/^[\d,]*\d[\d,]*$/.test(t)||t.indexOf(',')<0)return /^0\d/.test(t);const p=t.split(',');return p.length>1&&p[0]==='0'||p.some((x,i)=>i?x.length!==3:!x.length||x.length>3||x.length>1&&x[0]==='0')&&!(p.every(x=>x.length>0&&x.length<3&&x[0]!=='0'))};
/* two pieces that touch, or that stand almost together over the same year */
const isCut=(items,its,cols)=>{const near=x=>cols.slice().sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0],mid=i=>(i.x0+i.x1)/2,num=i=>PART_NUM.test(i.s.replace(/[\s₪]/g,''))||/^[,.]$/.test(i.s.trim());
  return items.some((i,n)=>{const r=items[n-1],g=r&&r.x0-i.x1;return r&&num(r)&&num(i)&&g<=i.h*.05&&g>=-i.h*.3})
    ||cols.length>0&&its.some((i,n)=>{if(!num(i))return false;if(torn(i.s))return true;const r=its[n-1],g=r&&r.x0-i.x1;return r&&num(r)&&g<i.h*.8&&g>-i.h&&(near(mid(r))===near(mid(i))||val(r.s)===null||val(i.s)===null)})};
const OK=(k,why)=>({k,why:why||''}),ASK=why=>({k:'',why:why||'לא זוהה לאיזה סעיף שייך'});

/* the section of one line. grp: the group it stands in; restr: under a "restricted" heading */
function section(grp,name,v,restr){
  const TB=window.TrialBalance,cl=(sec,net)=>{const r=TB.classify({name,sec,net});return r.k==='skip'?ASK():{k:r.k,why:r.why||''}};
  switch(grp){
    case 'fixed':return OK('fixed');
    case 'longa':return OK('longdep',/פי?קדו|פיצויים|יעודה/.test(name)?'':'נכס לזמן ארוך. לוודא שזה הסעיף המתאים');
    case 'long':return OK('longterm');
    case 'net':return restr?OK('restricted'):OK('skip');
    case 'short':return /הלווא|אשראי|בנק|חלויות/.test(name)?OK('bank'):/ספק/.test(name)?OK('suppliers'):/עובדים|שכר/.test(name)?OK('staffdue'):OK('accrued',/זכאים|לשלם|מראש|מקדמ|מוסדות/.test(name)?'':'שויך לזכאים לפי הקבוצה. לוודא');
    case 'current':return cl('bal',1);
    case 'act':return cl('act',v<0?-1:1);
    case 'ga':return /פחת/.test(name)?OK('ex_dep','פחת שרשום בהנהלה וכלליות. לוודא'):cl('ga',1);
    case 'inc':return cl('inc',-1)}
  return ASK()}
/* net finance cost: an expense is positive, whatever the way the report prints it */
const finance=(name,v)=>{const e=name.search(/הוצאות/),i=name.search(/הכנסות/);
  return e>=0&&i<0?Math.abs(v):i>=0&&e<0?-Math.abs(v):i>=0&&i<e?-v:v};

/* lines {page,items:[{s,x0,x1,h,conf}]} to {years, rows, checks, unit}. A row: {name,page,grp,vals:{year:amount},k,why,low} */
function parse(lines,xlDate){
  let page=0,part='',ctx='',cols=[],side='',restr=false,keep=null,unit=1,pts=[];const raw=[];let line={},said=0,ask=false,some=false;const lost=[],printed={},sums={},years=new Set();
  const print=(where,vals)=>Object.keys(vals).forEach(y=>{const p=printed[where]=printed[where]||{};(p[y]=p[y]||[]).push(vals[y])});
  const total=(g,vals)=>Object.keys(vals).forEach(y=>{const s=sums[g]=sums[g]||{};if(!(y in s))s[y]=Math.abs(vals[y])});
  const push=(src,grp,name,l,vals,low)=>raw.push({src,grp,name:name.slice(0,80),page:l.where||'עמוד '+l.page,vals,low,restr,pts,...line});
  lines.forEach(l=>{
    if(l.page!==page){page=l.page;part='';ctx='';side='';cols=[];restr=false}
    const its=tokens(l.items),text=flat(join(l.items)),nums=[],words=[],ys=[],points=[];pts=[];
    const u=unitOf(join(l.items));if(u===1000)unit=1000;else if(u==='ask')ask=true;else if(u==='part')some=true;else if(u===1)said=1;
    its.forEach(i=>{const y=yearOf(i.s),v=val(i.s);if(y)ys.push({...i,y});if(v===null)(i.conf==null&&MosditExport.point(i.s)?points:words).push(i);else nums.push({...i,v})});
    const name=flat(join(words)).replace(/^[\s,.:\-–]+|[\s,.:\-–]+$/g,'');
    const title=text.replace(/^[^א-ת]+/,''),p=text.length<70&&PART.find(x=>x[1].test(title));if(p){if(part!==p[0]||p[0]!=='notes'){ctx='';side='';restr=false}part=p[0];cols=[];return}
    /* the heading of the year columns */
    if(ys.length&&its.every(i=>ys.some(y=>y.x0===i.x0)||headOnly(i.s))){cols=ys.map(y=>({y:y.y,x:(y.x0+y.x1)/2,w:y.x1-y.x0}));if(ctx)keep={ctx,cols};return}
    if(/^בי?אור\s*(מס\s*)?[-–]?\s*\d{1,2}(?!\d)/.test(text)&&text.length<90){const h=NOTE.find(x=>x[1].test(text));part=part||'notes';ctx=h?h[0]:'';cols=/המשך/.test(text)&&keep&&keep.ctx===ctx?keep.cols:[];return}
    if(xlDate&&nums.length&&(!name||headOnly(name))){const d=nums.map(n=>n.v>36526&&n.v<73050?xlDate(String(n.v)):null);if(d.every(x=>x&&x.getMonth()===11&&x.getDate()===31)){cols=nums.map((n,i)=>({y:d[i].getFullYear(),x:(n.x0+n.x1)/2,w:n.x1-n.x0}));return}}
    if(!part||part==='other'||part==='changes')return;
    /* amounts: each goes to the nearest year column */
    const reach=cols.length>1?Math.abs(cols[0].x-cols[1].x)/2:cols.length?cols[0].w*2:0,vals={},far={};let low=false;
    nums.forEach(n=>{const x=(n.x0+n.x1)/2,c=cols.slice().sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0],d=c&&Math.abs(c.x-x);if(c&&d<reach&&!(far[c.y]<=d)){far[c.y]=d;vals[c.y]=n.v;if(n.conf<70)low=true}});
    /* an amount with a comma for the agorot is not read, and its line is shown with the reason. Away from the year columns it is only text */
    points.forEach(n=>{const x=(n.x0+n.x1)/2,c=cols.slice().sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];if(c&&Math.abs(c.x-x)<reach&&!(c.y in vals)){vals[c.y]=0;pts.push(c.y)}});
    const has=Object.keys(vals).length>0;line={cut:isCut(l.items,its,cols),miss:has?cols.map(c=>c.y).filter(y=>!(y in vals)):[]};
    /* a line of the fixed assets or of the financing, with no amount at all */
    if(!has&&cols.length){const g=part==='balance'&&/^רכוש קבוע/.test(name)?'fixed':part==='activity'&&/מימון/.test(name)&&!/לפני|אחרי/.test(name)?'fin':'';if(g)lost.push({name:name.slice(0,80),page:l.where||'עמוד '+l.page,grp:g,ys:cols.map(c=>c.y),cut:line.cut})}
    if(part==='balance'){
      const g=GROUP.find(x=>x[1].test(name));
      if(g&&!(g[0]==='net'&&ctx==='net')){ctx=g[0];side=ASSET.test(ctx)?'a':'l';restr=ctx==='net'&&/הגבלה/.test(name)&&!/(שלא|לא) קיימת|ללא/.test(name);if(has)push('head',ctx,name,l,vals,low);return}
      if(/הגבלה/.test(name)&&side==='l'){restr=!/(שלא|לא) קיימת|ללא|לא מוגבל/.test(name);ctx='net'}
      if(!has)return;
      if(!name||/^(סהכ|סך)/.test(name)){print('balance',vals);if(ctx!=='net')ctx='';return}
      if(/^רכוש קבוע/.test(name)){side='a';push('line','fixed',name,l,vals,low);return}
      if(!ctx&&/לזמן ארוך|פיצויים|סיום יחס/.test(name)){push('line',side==='l'?'long':'longa',name,l,vals,low);return}
      push('line',ctx||(side==='l'?'short?':'current?'),name,l,vals,low);return}
    if(part==='activity'){
      const h=/^(מחזור|הכנסות($| מפעילו| מהפעילו))/.test(name)&&!/נטו/.test(name)?'inc':/^(עלות|הוצאות) ?(הפעילו|פעילו|$)/.test(name)?'act':/^(הוצאות )?הנהלה וכלליות/.test(name)?'ga':'';
      if(h){ctx=h;if(has){total(h,vals);push('total',h,name,l,vals,low)}return}
      if(/מימון/.test(name)&&!/לפני|אחרי/.test(name)){ctx='';if(has)push('line','fin',name,l,vals,low);return}
      if(/עודף|ג[י]?רעון|נטו|לפני/.test(name)){ctx='';if(has)print('surplus',vals);return}
      if(!has)return;
      if(!name||/^(סהכ|סך)/.test(name)){if(ctx){total(ctx,vals);ctx=''}return}
      if(ctx)push('activity',ctx,name,l,vals,low);else push('line','other',name,l,vals,low);return}
    if(!ctx||!has)return; // notes
    if(!name||/^(סהכ|סך)/.test(name)){print('note-'+ctx,vals);return}
    push('notes',ctx,name,l,vals,low)});
  /* thousands in one table of a report that says shekels: ask */
  if(unit===1&&some){if(said)ask=true;else unit=1000}

  if(raw.length>2000)throw window.MosditReaders.fail('big','בקובץ יותר מ-2,000 שורות של סכומים, וזה לא מבנה של דוח כספי.');
  /* the same group may be listed in the activity statement and again in a note: use one of them */
  const near=(a,b)=>Math.abs(a-b)<=2,Y=[...new Set(raw.flatMap(r=>Object.keys(r.vals)))].map(Number).sort((a,b)=>b-a);
  const sum=(L,y)=>r2(L.reduce((s,r)=>s+(r.vals[y]||0),0));
  /* a report may print all its expenses, or all its liabilities, in brackets */
  ['inc','act','ga','short','long'].forEach(g=>{const L=raw.filter(r=>r.grp.replace('?','')===g),v=L.flatMap(r=>Object.values(r.vals)).filter(Boolean);
    if(v.filter(x=>x<0).length>v.length/2)L.forEach(r=>{for(const y in r.vals)r.vals[y]*=-1})});
  const rows=[],checks=[];
  const check=(g,L,y,want)=>{const s=sum(L,y),hit=want.find(w=>near(Math.abs(w),Math.abs(s)));return{g,y,sum:s,ok:hit!==undefined,want:hit!==undefined?hit:want.length===1?want[0]:null}};
  const take=(L,c)=>L.forEach(r=>rows.push({...r,c}));
  /* balance sheet: a group fits its own total, or its whole side fits the total of the balance sheet */
  const bal=raw.filter(r=>/^(current|longa|fixed|short|long|net)\??$/.test(r.grp)&&(r.src==='line'||r.src==='head')),printB=y=>(printed.balance&&printed.balance[y]||[]);
  const groups={};bal.forEach(r=>{const g=r.grp;(groups[g]=groups[g]||{line:[],head:[]})[r.src].push(r)});
  const used=[];Object.keys(groups).forEach(g=>{const o=groups[g];used.push(...(o.line.length?o.line:o.head).map(r=>({...r,g,only:!o.line.length})))});
  const sideOk={};['a','l'].forEach(s=>Y.forEach(y=>{const L=used.filter(r=>(s==='a')===ASSET.test(r.g.replace('?','')));sideOk[s+y]=L.length>0&&printB(y).some(w=>w&&near(Math.abs(w),Math.abs(sum(L,y))))}));
  Object.keys(groups).forEach(g=>{const L=used.filter(r=>r.g===g),s=ASSET.test(g.replace('?',''))?'a':'l',c={};
    Y.forEach(y=>{const head=groups[g].line.length?groups[g].head.map(r=>r.vals[y]).filter(v=>v!=null):[],k=check(g,L,y,head.concat(printB(y)));k.ok=k.ok&&sum(L,y)!==0||sideOk[s+y];if(!k.ok&&head.length)k.want=head[0];c[y]=k});
    take(L,c)});
  /* income and expenses */
  ['inc','act','ga'].forEach(g=>{const by=src=>raw.filter(r=>r.grp===g&&r.src===src),T=y=>sums[g]&&sums[g][y]!=null?[sums[g][y]]:(printed['note-'+g]||{})[y]||[];
    const cand=[by('notes'),by('activity')].filter(L=>L.length).map(L=>{const c={};Y.forEach(y=>c[y]=check(g,L,y,T(y)));return{L,c,n:Y.filter(y=>c[y].ok).length}}).sort((a,b)=>b.n-a.n)[0];
    if(cand)take(cand.L,cand.c);
    /* a year (or a whole report) with only the total */
    by('total').forEach(r=>{const v={};Object.keys(r.vals).forEach(y=>{if(!cand||!cand.L.some(x=>x.vals[y]))v[y]=r.vals[y]});if(Object.values(v).some(Boolean))take([{...r,vals:v,only:true}],Object.fromEntries(Y.map(y=>[y,{g,y,ok:true}])))})});
  const fin=raw.filter(r=>r.grp==='fin').map(r=>{const v={};Object.keys(r.vals).forEach(y=>v[y]=finance(r.name,r.vals[y]));return{...r,vals:v}});
  raw.filter(r=>r.grp==='other').forEach(r=>take([r],{}));
  /* income less all expenses must give the surplus printed in the report */
  const S=y=>r2(sum(rows.filter(r=>r.grp==='inc'),y)-sum(rows.filter(r=>r.grp==='act'||r.grp==='ga'),y)-sum(fin,y));
  const plOk={};Y.forEach(y=>{const w=printed.surplus&&printed.surplus[y]||[],s=S(y);plOk[y]=w.length?w.some(x=>near(Math.abs(x),Math.abs(s))):null;checks.push({id:'surplus',y,ok:plOk[y],sum:s})});
  fin.forEach(r=>take([r],Object.fromEntries(Y.map(y=>[y,{g:'fin',y,ok:plOk[y]===true}]))));
  Y.forEach(y=>{const a=used.some(r=>ASSET.test(r.g.replace('?','')));checks.push({id:'balance',y,ok:a?sideOk['a'+y]&&sideOk['l'+y]:null})});

  const out=rows.map(r=>{const g=r.grp.replace('?',''),v={};
    Object.keys(r.vals).forEach(y=>{v[y]=r2(r.vals[y]*unit)});
    const first=Object.values(v).find(Boolean)||0;let s=/\?$/.test(r.grp)||r.grp==='other'?ASK():g==='fin'?OK('finance'):section(g,r.name,first,r.restr);
    if(r.only&&(g==='current'||g==='act'||g==='inc'&&!s.k))s=ASK(`זה הסכום הכולל של ${NAMES[g]}, בלי פירוט שזוהה. אפשר לבחור סעיף אחד, או לא לכלול ולהקליד את הפירוט בטופס`);
    else if(r.only&&g==='ga')s=OK('ga_other','הסכום הכולל של הנהלה וכלליות, בלי פירוט שזוהה. שכר מינהלה מקלידים בטופס בנפרד');
    else if(r.only&&g==='short')s=ASK('זה הסכום הכולל של ההתחייבויות השוטפות, בלי פירוט שזוהה');
    const bad=Object.keys(v).filter(y=>v[y]&&r.c&&!(r.c[y]&&r.c[y].ok));
    const why=[s.why];if(r.cut&&s.k!=='skip')why.push('מספר בשורה חתוך בקובץ, וייתכן שנקרא רק חלק ממנו. השוו לדוח');
    if(/^(fixed|fin)$/.test(g)&&r.miss.length)why.push(`לא נמצא סכום לשנת ${r.miss.join(', ')}. השוו לדוח`);
    if(r.low)why.push('המספר בסריקה לא ברור');if(s.k!=='skip'&&s.k!=='finance'&&!s.why&&Object.values(v).some(x=>x<0))why.push('סכום שלילי בדוח');
    if(bad.length&&s.k!=='skip'){const b=r.c[bad[0]];why.push(b&&b.want!=null?`שורות ${NAMES[g]||'הקבוצה'} לא מסתכמות לסכום שבדוח (${bad.join(', ')}). ייתכן שחסרה שורה`:`אין בדוח סיכום שמאמת את השורה (${bad.join(', ')})`)}
    if(r.pts.length)why.push(`הסכום לשנת ${r.pts.join(', ')} כתוב עם פסיק במקום נקודה, ולא נקרא`);
    return{name:r.name,page:r.page,pts:r.pts.length>0,grp:g,vals:v,k:s.k,why:why.filter(Boolean).join('. '),low:!!r.low,cut:r.cut}}).filter(r=>r.pts||Object.values(r.vals).some(Boolean)||r.cut&&r.k!=='skip');
  lost.forEach(x=>{if(!out.some(r=>r.grp===x.grp))out.push({name:x.name,page:x.page,grp:x.grp,vals:Object.fromEntries(x.ys.map(y=>[y,0])),k:x.grp==='fin'?'finance':'fixed',why:'לא נמצא סכום בשורה עצמה. בדקו בדוח: אם הסכום מופיע בשורות שמתחתיה, משייכים אותן, ואם לא, מקלידים אותו כאן',low:false})});
  out.forEach(r=>Object.keys(r.vals).forEach(y=>years.add(+y)));
  return{years:[...years].sort((a,b)=>b-a),rows:out,checks:checks.filter(c=>years.has(c.y)),unit,unsure:unit>1?'':ask?'ask':said?'':'none'}}

/* ---- the fixed layout: a table of the form's own sections, one column for each year ---- */
function template(sheets,labels){
  for(const s of sheets){const at=s.rows.findIndex(r=>flat(r[0])==='סעיף'&&r.slice(1).some(yearOf));if(at<0)continue;
    const cols=s.rows[at].map((c,i)=>[yearOf(c),i]).filter(c=>c[0]&&c[1]),rows=[];
    s.rows.slice(at+1).forEach((r,n)=>{const name=flat(r[0]),vals={},bad=[];if(!name)return;const k=labels.find(l=>flat(l[1])===name);
      cols.forEach(([y,i])=>{const t=String(r[i]??'').trim();if(!t)return;const v=isFinite(Number(t))?Number(t):val(t);if(v===null)bad.push(y);else if(v)vals[y]=r2(v)});
      if(!k&&!Object.keys(vals).length)return;
      if(bad.length||Object.keys(vals).length)rows.push({name,page:`שורה ${at+n+2}`,grp:'tpl',vals,k:k?k[0]:'',why:[k?'':'שם הסעיף לא מופיע בטופס',bad.length?`הסכום לשנת ${bad.join(', ')} אינו מספר ולא נקרא`:''].filter(Boolean).join('. '),low:false})});
    if(rows.length)return{years:cols.map(c=>c[0]).sort((a,b)=>b-a),rows,checks:[],unit:1,template:true}}
  return null}
const MAXCOLS=60,MAXROWS=1500; // a report is a few pages; anything longer is another file
/* the cells of a workbook as lines with a position, from right to left like the lines of a PDF */
const bookLines=sheets=>sheets.flatMap((s,p)=>[[s.name],...s.rows].map((r,n)=>({page:p+1,where:`${s.name?`גיליון ${s.name}, `:''}שורה ${n}`,
  items:r.slice(0,MAXCOLS).map((c,i)=>{const t=String(c??'').trim(),v=Number(t);return{s:t&&isFinite(v)&&!/^0\d/.test(t)?String(r2(v)):t,x0:-1000*(i+1),x1:-1000*(i+1)+400,h:10}}).filter(i=>i.s)})).filter(l=>l.items.length));

const LONG=R=>R.fail('long','הקובץ ארוך מדי בשביל דוח כספי. שמרו קובץ רק עם המאזן, הדוח על הפעילויות והבאורים.');
/* o: {readBook, xlDate, labels:[[key,label]…], progress} */
async function read(file,o){
  const R=window.MosditReaders;if(file.size>R.MAX)throw R.fail('big','הקובץ גדול מדי.');
  const buf=await file.arrayBuffer();let r;
  if(R.kind(buf)==='pdf'){
    let lines=await R.pdfLines(buf);r=parse(lines);
    if(!r.rows.length&&lines.blank){lines=await R.pdfLines(buf,{scan:true,progress:o.progress});r=parse(lines);r.scanned=true}}
  else{const sheets=await o.readBook(file);if(sheets.reduce((n,s)=>n+s.rows.filter(x=>x.some(c=>c!=null&&c!=='')).length,0)>MAXROWS*4)throw LONG(R);r=template(sheets,o.labels)||parse(bookLines(sheets),o.xlDate)}
  if(r.rows.length>MAXROWS)throw LONG(R);
  if(!r.rows.length)throw R.fail('layout','לא נמצאו בקובץ המאזן והבאורים של דוח כספי. אפשר להוריד את התבנית, למלא אותה ולהעלות, או להזין את הסכומים בטופס.');
  return r;
}
window.FinReport={read,parse,template};
})();
