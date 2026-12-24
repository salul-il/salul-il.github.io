/* timetable-import.js: staff and timetable from an Excel or CSV file, for the tab "קליטה מאקסל" of timetable.js (M-219).
   Four shapes are read: a list (a row for each hour, or only names), a weekly table for each class or staff member,
   and one general table with a column (or a row) for each. What is not clear is asked or listed, never guessed.
   The file is read in the browser only. Only names, classes, subjects, days and hours are taken from it. */
(function(){
"use strict";
const DN=['ראשון','שני','שלישי','רביעי','חמישי','שישי'],MAXH=14,MAXBAD=200;
const uid=()=>Math.random().toString(36).slice(2,9).padEnd(7,'0');
const tidy=s=>String(s??'').replace(/[\u200e\u200f\u202a-\u202e]/g,'').replace(/\u00a0/g,' ').split(/\r?\n/).map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean).join('\n');
const flat=s=>tidy(s).replace(/\n/g,' ');

/* ---------- days, hours, names ---------- */
function dayOf(s){const x=flat(s).replace(/^יום\s+/,'').replace(/['׳]$/,'');const i=DN.indexOf(x==='ששי'?'שישי':x);return i>=0?i:x.length===1?'אבגדהו'.indexOf(x):-1}
/* the hours in a cell: "3", "שעה 3", "3 (09:45-10:30)", "3-4". A clock time alone is not an hour of the timetable */
function hoursOf(s){const x=flat(s).replace(/^שעה\s*/,'').replace(/^(\d+)\.0+$/,'$1');let m;
  if((m=/^(\d{1,2})$/.exec(x))||(m=/^(\d{1,2})[\s.,(–-]+\d{1,2}[:.]\d\d/.exec(x)))return [+m[1]];
  if((m=/^(\d{1,2})\s*[-–]\s*(\d{1,2})$/.exec(x))){const a=Math.min(+m[1],+m[2]),b=Math.max(+m[1],+m[2]);return b-a<MAXH?Array.from({length:b-a+1},(_,i)=>a+i):[]}
  return []}
const quotes=s=>s.replace(/['׳`’‘"״”“.]/g,'');
const nameKey=s=>quotes(flat(s)).replace(/\s*-\s*/g,'-').toLowerCase();
const clsKey=s=>quotes(flat(s)).replace(/^כיתה\s+/,'').replace(/[\s\-\/]/g,'').toLowerCase();
const anyOrder=s=>nameKey(s).split(' ').sort().join(' ');
const isClass=s=>/^(כיתה\s+)?(א|ב|ג|ד|ה|ו|ז|ח|ט|י|יא|יב|יג|יד)\s*[-\/]?\s*\d{0,2}$/.test(quotes(flat(s)));
const typeOf=s=>/^שהי+ה(\s|$)/.test(s)?'stay':/^(שעה |שעות )?פרטני(ת|ות)?(\s|$)/.test(s)?'ind':/^(שעת |שעות )?תפקיד(\s|$)/.test(s)?'role':'';

/* ---------- the shape of a sheet ---------- */
const ALIAS={who:/^(שם )?ה?(מורה|עובד|עובדת|מלמד|איש צוות)( ה?מלמד)?$|^שם מלא$|^שם ה?(מורה|עובד)|^שם$/,last:/^(שם )?ה?משפחה/,first:/^(ה?שם )?ה?פרטי$/,
  day:/^ה?יום( בשבוע)?$/,hour:/^(מספר |מס )?ה?שעה( ביום)?$|^(מספר |מס )?(ה)?שיעור$/,cls:/^(שם )?ה?כית(ה|ות)$|^קבוצה$/,subj:/^(שם )?ה?מקצוע/,kind:/^סוג( ה?שעה)?$/};
const FIELDS=[['','לא נקרא'],['who','שם מלא'],['last','שם משפחה'],['first','שם פרטי'],['day','יום'],['hour','שעה'],['cls','כיתה'],['subj','מקצוע'],['kind','סוג השעה']];
/* a merged cell holds its text only in its first cell: copy it to all of them */
function unmerge(sheet){let left=2e6;const rows=sheet.rows.map(r=>r.map(c=>tidy(c))),g=sheet.merges;if(!g||g.n!==rows.length)return rows;
  g.list.forEach(([r0,c0,r1,c1])=>{const t=(rows[r0]||[])[c0];const n=(r1-r0+1)*(c1-c0+1);if(!t||n>5000||(left-=n)<0)return;
    for(let r=r0;r<=r1&&r<rows.length;r++)for(let c=c0;c<=c1;c++){while(rows[r].length<=c)rows[r].push('');rows[r][c]=t}});return rows}
const turn=rows=>{const w=rows.reduce((n,r)=>Math.max(n,r.length),0);return w>2000?[]:Array.from({length:w},(_,c)=>rows.map(r=>r[c]||''))};
const dayCols=r=>{const o={};r.forEach((c,i)=>{const d=dayOf(c);if(d>=0&&!Object.values(o).includes(d))o[i]=d});return o};
const many=(n,one,more)=>n===1?one:`<b>${n}</b> ${more}`;
const count=(a,f)=>a.reduce((n,x)=>n+(f(x)?1:0),0);
/* a weekly table: days in the header, an hour in each row. A sheet may hold several, one under the other */
function weekly(rows,sheet){const heads=[];rows.forEach((r,i)=>{if(Object.keys(dayCols(r)).length>=3&&count(rows[i+1]||[],c=>hoursOf(c).length)<3)heads.push(i)});
  const out=[];let from=0;
  heads.forEach((at,n)=>{const days=dayCols(rows[at]),end=heads[n+1]??rows.length,body=rows.slice(at+1,end);let hc=-1,best=0;
    const w=Math.max(0,...body.map(r=>r.length));for(let c=0;c<w;c++)if(!(c in days)){const k=count(body,r=>hoursOf(r[c]).length);if(k>best){best=k;hc=c}}
    if(!best)return;
    /* the name is above the header; the row just above the next table is that table's name */
    const one=r=>[...new Set(r.filter(Boolean))],tops=rows.slice(Math.max(from,at-4),at).map(one).filter(x=>x.length&&x.length<4).flat();
    const title=tops.find(x=>/כיתה|מורה|עובד/.test(x))||tops.find(isClass)||tops.reverse().find(x=>x.length<40)||(/^(sheet|גיליון)\s*\d*$/i.test(sheet.name)?'':sheet.name);
    let last=body.length;if(n<heads.length-1){while(last&&!hoursOf(body[last-1][hc]).length)last--}
    const cells={};let cur=[];
    body.slice(0,last).forEach((r,i)=>{const h=hoursOf(r[hc]);if(h.length)cur=h;else if(r[hc]||!cur.length){if(r.some(Boolean)&&r[hc])cur=[];return}
      Object.entries(days).forEach(([c,d])=>{const t=r[c];if(t)cur.forEach(x=>{const k=d+'|'+x,o=cells[k]=cells[k]||{d,h:x,at:at+i+2,text:[]};if(!o.text.includes(t))o.text.push(t)})})});
    from=at+1+last;
    out.push({sheet:sheet.name,title,name:cleanTitle(title),hint:/כיתה/.test(title)||isClass(cleanTitle(title))?'cls':/מורה|עובד/.test(title)?'who':'',cells:Object.values(cells).map(o=>({...o,text:o.text.join('\n')}))})});
  return out}
const cleanTitle=s=>flat(s).replace(/תש[א-ת]?["״][א-ת]|תש[א-ת]{2}(?=\s|$)/g,'').replace(/(ה?מערכת(\s+ה?שעות)?|שבועית|אישית|כיתתית)(?=[\s:–-]|$)/g,'').replace(/^[\s:–\-]*(ל?ה?כיתה|ל?ה?מורה|ל?ה?עובדת?|של|עבור)(?=[\s:–-])/,'').replace(/^[\s:–\-]+|[\s:–\-]+$/g,'').replace(/\s+/g,' ').slice(0,80);
/* one general table: a day and an hour in each row, and a column for each class or staff member */
function wide(rows,sheet){const w=rows.reduce((n,r)=>Math.max(n,r.length),0);let dc=-1,hc=-1,nd=1,nh=2;
  for(let c=0;c<Math.min(w,60);c++){const ds=new Set(rows.map(r=>dayOf(r[c])).filter(x=>x>=0)).size,hs=count(rows,r=>hoursOf(r[c]).length);if(ds>nd){nd=ds;dc=c}if(hs>nh){nh=hs;hc=c}}
  if(dc<0||hc<0||dc===hc)return null;
  const first=rows.findIndex(r=>dayOf(r[dc])>=0&&hoursOf(r[hc]).length),head=rows.slice(0,Math.max(0,first)).reverse().find(r=>count(r,(x)=>x)>=2);if(first<1||!head)return null;
  const cols=head.map((n,c)=>({n:flat(n),c})).filter(x=>x.n&&x.c!==dc&&x.c!==hc&&!/^(הערות|סה"?כ|סה״כ)$/.test(x.n));if(!cols.length)return null;
  const cells=[];let d=-1;
  rows.slice(first).forEach((r,i)=>{if(r[dc])d=dayOf(r[dc]);if(d<0)return;hoursOf(r[hc]).forEach(h=>cols.forEach(x=>{if(r[x.c])cells.push({d,h,at:first+i+1,name:x.n,text:r[x.c]})}))});
  return cells.length?{sheet:sheet.name,cols:cols.map(x=>x.n),cells}:null}
/* what a file holds: {shape:'list'|'weekly'|'wide'|'none', ...} */
function look(book){const D=window.MosditPayments.detect,S=book.map(s=>({name:s.name||'',rows:unmerge(s)})).filter(s=>s.rows.length);
  const lists=S.map(s=>{let b=D(s.rows,ALIAS,'who');if(b.at<0)b=D(s.rows,ALIAS,'last');return {name:s.name,rows:s.rows,at:b.at,map:b.map}}).filter(x=>x.at>=0);
  const w=S.flatMap(s=>weekly(s.rows,s)).filter(x=>x.cells.length),g=S.map(s=>wide(s.rows,s)||wide(turn(s.rows),s)).filter(Boolean);
  const best=(a,b)=>a.map.filter(Boolean).length>=b.map.filter(Boolean).length?a:b;
  if(lists.length&&!w.length)return {shape:'list',list:lists.reduce(best),sheets:S};
  if(w.length)return {shape:'weekly',tables:w,sheets:S};
  if(g.length)return {shape:'wide',tables:g,sheets:S};
  const s=S[0];return {shape:'none',sheets:S,list:s?{name:s.name,rows:s.rows,at:0,map:(s.rows[0]||[]).map(()=>'')}:null}}

/* ---------- lessons: {who,cls,subj,t,d,h,at} ---------- */
const parts=t=>tidy(t).split(/\n|[,;|]|\s[-–\/]\s/).map(x=>x.trim()).filter(x=>x&&!/^(חדר|ח['׳])\s*\S+$/.test(x)&&!/^\d+$/.test(x));
/* the order inside a cell, when the file itself shows it: a known name, or something that looks like a class. '' = ask */
function guessOrder(cells,kind,v){const known=new Set(kind==='cls'?v.staff.map(p=>nameKey(p.name)):[]),hit=x=>kind==='cls'?known.has(nameKey(x)):isClass(x);let a=0,b=0;
  cells.forEach(c=>{const p=parts(c.text);if(p.length===2){if(hit(p[0]))a++;if(hit(p[1]))b++}});return a>b*2&&a>1?'first':b>a*2&&b>1?'second':''}
/* kind: whose table it is ('cls' or 'who'). order: where the other one stands in the cell, 'first' or 'second' */
function fromCells(cells,kind,order){const L=[],bad=[];
  cells.forEach(c=>{const where=[c.sheet,c.name,`יום ${DN[c.d]}, שעה ${c.h}`].filter(Boolean).join(', '),p=parts(c.text),base={d:c.d,h:c.h,at:where};if(!p.length)return;
    if(!c.name){bad.push({at:where,why:'חסר שם לטבלה'});return}
    const t=typeOf(p[0]);
    if(kind==='who'){
      if(t){L.push({...base,who:c.name,t,cls:'',subj:''});return}
      if(p.length===1){L.push(isClass(p[0])?{...base,who:c.name,t:'front',cls:p[0],subj:''}:{...base,who:c.name,t:'',cls:'',subj:p[0]});return}}
    if(p.length%2||p.length>12){bad.push({at:where,why:p.length===1?`בתא „${p[0]}” חסר שם המורה`:`לא ברור מה כתוב בתא: ${p.join(' · ').slice(0,80)}`});return}
    for(let i=0;i<p.length;i+=2){const other=order==='first'?p[i]:p[i+1],subj=order==='first'?p[i+1]:p[i];
      L.push(kind==='cls'?{...base,who:other,cls:c.name,subj,t:'front'}:{...base,who:c.name,cls:other,subj,t:'front'})}});
  return {L,bad,names:kind==='who'?[...new Set(cells.map(c=>c.name).filter(Boolean))]:[],classes:kind==='cls'?[...new Set(cells.map(c=>c.name).filter(Boolean))]:[]}}
function fromList(list){const L=[],bad=[],names=[],classes=[],has=k=>list.map.includes(k),timed=has('day')&&has('hour');let day=-1;
  list.rows.slice(list.at+1).forEach((r,i)=>{const o={};list.map.forEach((k,c)=>{if(k)o[k]=flat(r[c])});const at='שורה '+(list.at+i+2);
    const who=(o.who||[o.last,o.first].filter(Boolean).join(' ')).trim();if(!Object.values(o).some(Boolean)||/^(סה"?כ|סה״כ|סך הכל)/.test(who))return;
    if(!who){bad.push({at,why:'חסר שם עובד'});return}names.push(who);
    const cl=(o.cls||'').split(/[,;]/).map(x=>x.trim()).filter(Boolean),t=typeOf(o.kind||'')||typeOf(o.subj||'')||(/^פרונטלי/.test(o.kind||'')||cl.length?'front':'');
    if(!timed){classes.push(...cl);return}
    if(o.day)day=dayOf(o.day);const h=hoursOf(o.hour);
    if(!o.day&&!o.hour&&!cl.length&&!o.subj)return;                      // a name without an hour
    if(!o.day||day<0){bad.push({at,why:`היום לא זוהה: „${o.day||'ריק'}”`});return}
    if(!h.length){bad.push({at,why:`השעה לא זוהתה: „${o.hour||'ריק'}”. צריך את מספר השעה במערכת, ולא שעה לפי שעון`});return}
    h.forEach(x=>{if(t&&t!=='front')L.push({who,t,cls:'',subj:typeOf(o.subj||'')?'':o.subj||'',d:day,h:x,at});
      else if(!cl.length)L.push({who,t:'',cls:'',subj:o.subj||'',d:day,h:x,at});else cl.forEach(c=>L.push({who,t:'front',cls:c,subj:o.subj||'',d:day,h:x,at}))})});
  return {L,bad,names:[...new Set(names)],classes:[...new Set(classes)],timed}}

/* ---------- into a version of the timetable ---------- */
/* v is not changed. opt: same {nameKey: existing name's key, or 'new'}, keep (hours that are already placed stay), rest (type for an
   hour without a class, or '' to leave out), table (reform of new staff). ask: similar names that were not decided yet */
function plan(v,R,opt={}){const o=JSON.parse(JSON.stringify(v)),bad=R.bad.slice(),ask=[],by={},words={},cls={},same=opt.same||{},n={staff:0,classes:0,placed:0,equal:0,kept:0,replaced:0,rest:0},per={},rest=new Set(),added=[];
  const reg=p=>{by[nameKey(p.name)]=p;const w=anyOrder(p.name);if(!words[w])words[w]=p};o.staff.forEach(reg);o.classes.forEach(c=>{cls[clsKey(c.name)]=c});
  const who=name=>{const k=nameKey(name);if(by[k])return by[k];const w=words[anyOrder(name)];
    if(w&&same[k]!=='new'){if(!same[k]&&!ask.some(a=>a.key===k))ask.push({key:k,name:flat(name),like:w.name});return by[k]=w}
    const p=window.MosditTimetable.addStaff(o,flat(name),{table:opt.table});added.push(p);n.staff++;reg(p);return p};
  const klass=name=>{const k=clsKey(name);if(!cls[k]){cls[k]={id:uid(),name:flat(name).slice(0,80)};o.classes.push(cls[k]);n.classes++}return cls[k]};
  R.names.forEach(who);R.classes.forEach(klass);const mine={};
  R.L.forEach(x=>{const p=who(x.who);
    if(x.h<1||x.h>MAXH){bad.push({at:x.at,why:`שעה ${x.h} לא נתמכת. אפשר משעה 1 עד ${MAXH}`});return}
    let t=x.t;if(!t){n.rest++;rest.add(x.subj||'ריק');t=opt.rest||'';if(!t)return}
    const s={t,c:t==='front'?klass(x.cls).id:'',b:(x.subj||'').slice(0,80)},k=[p.id,x.d,x.h].join('|'),was=o.slots[k],eq=was&&was.t===s.t&&was.c===s.c&&was.b===s.b;
    if(mine[k]){if(!eq)bad.push({at:x.at,why:`ל${p.name} יש בקובץ יותר משיעור אחד ביום ${DN[x.d]} בשעה ${x.h}. נקלט רק הראשון${x.cls?', בלי '+flat(x.cls):''}`});return}
    mine[k]=true;per[p.id]=(per[p.id]||0)+1;
    if(eq){n.equal++;return}
    const live=was&&x.h<=v.hours[x.d]&&(was.t!=='front'||v.classes.some(c=>c.id===was.c));
    if(live&&opt.keep!==false){n.kept++;return}
    if(live)n.replaced++;else n.placed++;
    o.slots[k]=s;if(x.h>o.hours[x.d])o.hours[x.d]=x.h});
  return {v:o,n,bad,ask,rest:[...rest],added:added.map(p=>({name:p.name,hours:per[p.id]||0}))}}

/* ---------- screen: one tab of the timetable. x: {box, v(), put(version), H, opt, tables} ---------- */
function screen(x){const {H,box}=x,{esc,toast}=H,$=s=>box.querySelector(s);let F=null,T=null,kind='',order='',same={},keep=true,rest='',table='-1',back=null;
  box.innerHTML=`<div class="panel"><h2>קליטת עובדים ומערכת שעות מאקסל</h2><p>אפשר לטעון רשימה (שורה לכל שעה, או רק שמות), מערכת לכל כיתה, מערכת לכל עובד, או טבלה כללית אחת. שום דבר לא נכנס לפני שרואים מה נקרא ומאשרים.</p>
    <label class="f">קובץ אקסל או CSV<input id="xf" type="file" accept=".xlsx,.xls,.csv,.txt"></label><p class="note" id="xm" role="status">הקובץ נקרא בדפדפן ולא נשלח. נלקחים ממנו רק שמות, כיתות, מקצועות, ימים ושעות.</p>
    <div class="row"><button class="btn g" id="xt" type="button">הורדת קובץ ריק למילוי</button></div></div><div class="tti" id="x1"></div><div class="tti" id="x2"></div>`;
  $('#xt').onclick=()=>window.MosditExport.file({what:'קובץ ריק לקליטת מערכת שעות',count:0,name:'קליטת מערכת שעות.csv',table:[['שם מלא','יום','שעה','כיתה','מקצוע','סוג השעה'],['','','','','','']]});
  $('#xf').onchange=async e=>{const f=e.target.files[0];if(!f)return;$('#x1').innerHTML=$('#x2').innerHTML='';$('#xm').textContent='קורא את הקובץ…';let b;
    try{b=await H.readBook(f)}catch(er){if(box.isConnected)$('#xm').textContent=er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.';return}
    if(!box.isConnected||e.target.files[0]!==f)return;
    F=look(b);show.asked=[];same={};keep=true;rest='';order='';
    if(!F.list&&!F.tables){$('#xm').textContent='הקובץ ריק.';return}
    if(F.tables){T=F.tables;const h=k=>count(T,z=>z.hint===k);kind=F.shape==='wide'?(count(T.flatMap(z=>z.cols),isClass)*2>T.flatMap(z=>z.cols).length?'cls':''):h('cls')>h('who')&&!h('who')?'cls':h('who')&&!h('cls')?'who':'';order=kind?guessOrder(cells(),kind,x.v()):''}
    $('#xm').textContent=`${f.name}: `+({list:'נמצאה רשימה.',weekly:T&&T.length>1?`נמצאו ${T.length} טבלאות שבועיות.`:'נמצאה טבלה שבועית אחת.',wide:'נמצאה טבלה כללית.',none:'המבנה לא זוהה. סמנו מה יש בכל עמודה.'})[F.shape];
    ask();show()};
  const cells=()=>T.flatMap(z=>z.cells.map(c=>({...c,sheet:F.sheets.length>1?z.sheet:'',name:F.shape==='wide'?c.name:z.name})));
  const sel=(id,l,L,v)=>`<label class="f">${l}<select id="${id}">${L.map(([k,n])=>`<option value="${esc(k)}" ${String(k)===String(v)?'selected':''}>${esc(n)}</option>`).join('')}</select></label>`;
  /* questions about the file */
  function ask(){let h='';
    if(F.tables){const ex=(cells().map(c=>parts(c.text)).find(p=>p.length===2)||[]).join(' · '),other=kind==='cls'?'המורה':'הכיתה';
      h=`<div class="fl">${sel('xk',F.shape==='wide'?'של מי כל עמודה':'של מי כל טבלה',[['','בחרו'],['cls','כיתה'],['who','עובד']],kind)}${kind?sel('xo',`מה כתוב בכל תא${ex?`, למשל „${ex}”`:''}`,[['','בחרו'],['second',`המקצוע ואחריו ${other}`],['first',`${other} ${kind==='cls'?'ואחריו':'ואחריה'} המקצוע`]],order):''}</div>`;
      if(F.shape==='weekly')h+=`<h3>שם לכל טבלה</h3><div class="fl">${T.map((z,i)=>`<label class="f">${esc(['טבלה '+(i+1),F.sheets.length>1?z.sheet:''].filter(Boolean).join(', '))}<input data-tn="${i}" maxlength="80" value="${esc(z.name)}"></label>`).join('')}</div>`}
    else{const l=F.list,w=Math.min(40,Math.max(l.map.length,...l.rows.slice(0,30).map(r=>r.length))),hd=l.rows[l.at]||[];
      h=`<p class="note">בדקו מה נקרא מכל עמודה. שורת הכותרת היא שורה ${l.at+1}.</p><div class="fl">${Array.from({length:w},(_,i)=>`<label class="f">${esc(flat(hd[i]).slice(0,40)||'עמודה '+(i+1))}<select data-c="${i}">${FIELDS.map(([k,n])=>`<option value="${k}" ${k===(l.map[i]||'')?'selected':''}>${n}</option>`).join('')}</select></label>`).join('')}</div>`}
    $('#x1').innerHTML=`<div class="sec panel"><h2>מה יש בקובץ</h2>${h}</div>`;
    if($('#xk'))$('#xk').onchange=e=>{kind=e.target.value;order=kind?guessOrder(cells(),kind,x.v()):'';ask();show();$('#xk').focus()};
    if($('#xo'))$('#xo').onchange=e=>{order=e.target.value;show()};
    box.querySelectorAll('[data-tn]').forEach(i=>i.onchange=()=>{T[+i.dataset.tn].name=i.value.trim();show()});
    box.querySelectorAll('[data-c]').forEach(s=>s.onchange=()=>{const l=F.list,k=s.value;while(l.map.length<=+s.dataset.c)l.map.push('');if(k)l.map.forEach((z,i)=>{if(z===k){l.map[i]='';const q=$(`[data-c="${i}"]`);if(q)q.value=''}});l.map[+s.dataset.c]=k;s.value=k;show()})}
  function show(){const o=$('#x2');
    if(F.tables?!kind||!order&&cells().some(c=>parts(c.text).length>1):!F.list.map.includes('who')&&!F.list.map.includes('last')){o.innerHTML=`<div class="sec empty">${F.tables?'ענו על השאלות שלמעלה כדי לראות מה נקרא.':'סמנו באיזו עמודה נמצא שם העובד.'}</div>`;return}
    const R=F.tables?fromCells(cells(),kind,order):fromList(F.list),r=plan(x.v(),R,{same,keep,rest,table}),n=r.n,open=r.ask.length>0;
    const names=r.added.map(p=>`<li>${esc(p.name)}${p.hours?`, ${p.hours===1?'שעה אחת':p.hours+' שעות'}`:''}</li>`).join(''),asked=[...new Map([...show.asked||[],...r.ask].map(a=>[a.key,a])).values()];show.asked=asked;
    const total=n.staff+n.classes+n.placed+n.replaced;
    o.innerHTML=`<div class="sec panel"><h2>מה ייכנס למערכת</h2><p id="xs">${many(n.staff,'עובד חדש אחד','עובדים חדשים')}, ${many(n.classes,'כיתה חדשה אחת','כיתות חדשות')}, ${many(n.placed+n.replaced,'שעה אחת','שעות')}.${n.equal?` כבר נמצאות במערכת: ${n.equal}.`:''}${n.kept?` לא ייכנסו, כי יש שם כבר שיבוץ אחר: ${n.kept}.`:''}</p>
      ${R.timed===false?'<p class="note">לא סומנו גם יום וגם שעה, ולכן נקראים רק עובדים וכיתות, בלי שיבוצים.</p>':''}
      ${asked.length?`<h3>שמות דומים</h3><p class="note">אותן מילים בסדר אחר. צריך לקבוע אם זה אותו אדם.</p><div class="fl">${asked.map((a,i)=>sel('xq'+i,`„${esc(a.name)}” ו„${esc(a.like)}”`,[['','בחרו'],['same','אותו עובד'],['new','שני עובדים']],same[a.key]||'')).join('')}</div>`:''}
      <div class="fl">${n.kept||n.replaced?sel('xp','שעה שכבר יש בה שיבוץ אחר',[['1','להשאיר את מה שיש'],['0','להחליף במה שבקובץ']],keep?'1':'0'):''}
       ${n.rest?sel('xr',`שעות בלי כיתה: ${n.rest} (${esc(r.rest.slice(0,3).join(', ').slice(0,60))})`,[['','לא להכניס'],['role','תפקיד'],['stay','שהייה'],['ind','פרטני']],rest):''}
       ${n.staff?sel('xe','רפורמה לעובדים החדשים',[['-1','ללא רפורמה, לעדכן אחר כך'],...x.tables.map((z,i)=>[i,z.name])],table):''}</div>
      ${names?`<details><summary>העובדים החדשים</summary><ul class="vlist">${names}</ul></details>`:''}
      ${r.bad.length?`<h3>לא ייקלט (${r.bad.length})</h3><div class="scroll"><table><thead><tr><th>איפה בקובץ</th><th>הסיבה</th></tr></thead><tbody>${r.bad.slice(0,MAXBAD).map(b=>`<tr><td>${esc(b.at)}</td><td>${esc(b.why)}</td></tr>`).join('')}</tbody></table></div>${r.bad.length>MAXBAD?`<p class="note">מוצגים ${MAXBAD} הראשונים.</p>`:''}`:''}
      <div class="row"><button class="btn" id="xa" type="button" ${open||!total?'disabled':''}>הכנסה למערכת</button>${open?'<span class="note">קודם עונים על השמות הדומים.</span>':total?'':'<span class="note">אין בקובץ משהו חדש.</span>'}</div></div>`;
    asked.forEach((a,i)=>{const s=$('#xq'+i);if(s)s.onchange=()=>{if(s.value)same[a.key]=s.value;else delete same[a.key];show();$('#xq'+i).focus()}});
    const on=(id,f)=>{const s=$('#'+id);if(s)s.onchange=()=>{f(s.value);show();if($('#'+id))$('#'+id).focus()}};
    on('xp',z=>{keep=z==='1'});on('xr',z=>{rest=z});on('xe',z=>{table=z});
    $('#xa').onclick=()=>{back=JSON.parse(JSON.stringify(x.v()));x.put(r.v);$('#x1').innerHTML='';$('#xf').value='';F=T=null;show.asked=[];$('#xm').textContent='';
      o.innerHTML=`<div class="sec panel"><h2>נכנס למערכת</h2><p>עובדים חדשים: ${n.staff}. כיתות חדשות: ${n.classes}. שעות: ${n.placed+n.replaced}.${r.bad.length?` לא נקלטו: ${r.bad.length}, ואפשר להשלים ביד.`:''} כדאי לעבור על המערכת בלשונית „תצוגות”, ולקבוע לכל עובד רפורמה בלשונית „עובדים וגמולים”.</p><div class="row"><button class="btn g" id="xb" type="button">ביטול הקליטה</button></div></div>`;
      toast('הקובץ נקלט');$('#xb').onclick=()=>{x.put(back);back=null;o.innerHTML='<div class="sec empty">הקליטה בוטלה, והמערכת חזרה למצב שלפניה.</div>'};$('#xb').focus()}}
}
window.MosditTimetableImport={screen,look,fromCells,fromList,plan,guessOrder,dayOf,hoursOf};
})();
