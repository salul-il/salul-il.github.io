/* bank-trial.js: a cash-basis trial balance from the movements of several bank accounts together (M-119). A screen of its own.
   The movements are those of the bank screen (MosditCash.books) or of files read here, which stay in this page's memory only.
   BankBook.toTrial groups the movements and assigns them, exactly as it does for one account in the strength form.
   A transfer between two accounts of the same body is neither income nor an expense. It is only suggested here: until the user
   approves it, both sides are counted, and the screen says so.
   Kept in this browser only (LocalFiles note 'banktrial'): the approvals and the sections that were chosen, because descriptions
   may hold names. Nothing is sent to the server. */
(function(){
"use strict";
const NOTE='banktrial',DAYS=5,SHOW=200,OWN='\u0001own',r2=n=>Math.round(n*100)/100,DAY=864e5;
const dmy=d=>d.split('-').reverse().join('/'),far=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/DAY),obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
/* the sections are those of the strength form, without the movements of the year that only that form needs */
const groups=()=>window.MosditStrength.FIELDS.filter(g=>!g[1].some(f=>f[0].startsWith('mv_')));
const SKIP=['skip','לא הכנסה ולא הוצאה (העברה לחשבון אחר של הגוף, הון)'];
const labels=()=>new Map([...groups().flatMap(g=>g[1].map(f=>[f[0],f[1]])),SKIP]);

/* ---------- one account ---------- */
/* the balance before the first movement: from the balances in the file, or from a balance the user typed with its date. null when unknown */
function opening(a){
  const f=BankBook.follow(a.rows,a.open??null);if(f.open!=null)return f.open;
  const m=a.manual;return m&&isFinite(m.bal)?r2(m.bal-a.rows.reduce((s,r)=>r.date<=m.date?s+r.net:s,0)):null}
/* what one account did in one year. Null when it has no movement in it */
function part(a,year){
  const y=String(year),R=a.rows.filter(r=>r.date.slice(0,4)===y);if(!R.length)return null;
  const o=opening(a),sum=(l,f)=>r2(l.reduce((s,r)=>s+(f(r)?r.net:0),0)),open=o==null?null:r2(o+sum(a.rows,r=>r.date.slice(0,4)<y)),dates=R.map(r=>r.date).sort();
  return{a,rows:R,open,in:sum(R,r=>r.net>0),out:-sum(R,r=>r.net<0),close:open==null?null:r2(open+sum(R,()=>true)),from:dates[0],to:dates[dates.length-1],breaks:BankBook.follow(a.rows,a.open??null).breaks}}
/* two accounts that are probably the same one, taken twice: on the days that both have, the movements are the same */
function twice(a,b){
  const D=new Set(a.rows.map(r=>r.date)),both=b.rows.filter(r=>D.has(r.date));if(both.length<3||MosditCash.foreign(a.rows,b.rows))return false;
  const id=r=>r.date+'|'+r.net+'|'+BankBook.plain(r.text),A=new Set(a.rows.map(id));return both.filter(r=>A.has(id(r))).length>=Math.max(3,both.length*.8)}

/* ---------- transfers between the accounts ---------- */
const MOVE=/העבר[הת]|הועבר|זיכוי|חיוב|משיכה|הפקדה/,SELF=/בין חשבונ|חשבון (אחר|נוסף) של|לעצמ|פנימית/;
/* the words of a transfer by itself. What is left after them is a name or a purpose */
const PLAIN=/(?:^| )(?:ו?ה?העבר[הת]|הועבר[ה]?|זיכוי|חיוב|משיכה|הפקדה|בנקאית|דיגיטלית|באינטרנט|אינטרנט|מחשבון|לחשבון|חשבון|חשבונות|בין|אחר|אחרת|בסניף|מסניף|סניף|מבנק|לבנק|בנק|אל|של|מאת|מ|ל|ב)(?= |$)/g;
const bare=t=>t.replace(PLAIN,'').replace(PLAIN,'').trim();
const words=s=>BankBook.plain(s).split(' ').filter(w=>w.length>2&&!/^(חשבון|בנק|ראשי|עוש|שוטף|פעילות|הבנק|עמותת|עמותה|מוסדות)$/.test(w));
/* does the description say the name: every word of it, or for the name of an account also one word that is not a usual one */
const says=(t,name)=>{const W=words(name),T=' '+t+' ';return W.length>0&&W.every(w=>new RegExp('[ ][ולמב]{0,2}'+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'[ ]').test(T))};
/* words that say the money went to, or came from, somebody else */
const ELSE=/משכור|שכר|ביטוח לאומי|בטל|מס הכנסה|מע ?מ(?![א-ת])|חשמל|ארנונה|ריבית|עמל|דמי ניהול|הלו+א|פי?קדו|ספק|תרומ|משרד|הורים|מסב|ויזה|כרטיס|קנס|שי?ק/;
/* "to account X", where X is a word in the name of the other account. After the word account also a usual name counts, as current or main */
const points=(t,name)=>{const x=/(?:^| )ו?[למ]חשבון (\S{3,})/.exec(t);return !!x&&BankBook.plain(name).split(' ').includes(x[1])};
/* Every pair of an amount that left one account and the same amount that entered another within a few days. A movement is in one pair
   at most, the nearest in time first. sure: marked in advance, only when no other movement could be the other side, none of the two names
   another purpose, and the descriptions say it is the same body: they name the other account or the body itself (names), or both speak of a
   transfer, a day apart at most, and name nobody. Or when the bookkeeping number is of the other account */
function pairs(accounts,names=[]){
  const outs=[],ins=new Map();
  accounts.forEach((a,i)=>a.rows.forEach((r,n)=>{const x={a,i,r,n,t:BankBook.plain(r.text)};if(r.net<0)outs.push(x);else if(r.net>0){const k=Math.round(r.net*100);if(!ins.has(k))ins.set(k,[]);ins.get(k).push(x)}}));
  const L=[],kOut=new Map(),kIn=new Map(),add=(m,x)=>m.set(x,(m.get(x)||0)+1);
  outs.forEach(o=>(ins.get(Math.round(-o.r.net*100))||[]).forEach(n=>{if(n.i===o.i)return;const d=far(o.r.date,n.r.date);if(d<-1||d>DAYS)return;L.push({o,n,d});add(kOut,o);add(kIn,n)}));
  const linked=({o,n})=>!!(o.r.acct&&o.r.acct===n.a.own||n.r.acct&&n.r.acct===o.a.own);
  L.forEach(p=>{p.link=linked(p)});L.sort((a,b)=>b.link-a.link||Math.abs(a.d)-Math.abs(b.d)||(a.o.r.date<b.o.r.date?-1:a.o.r.date>b.o.r.date?1:0)||a.o.n-b.o.n||a.n.n-b.n.n);
  const used=new Set(),count=new Map(),out=[];
  L.forEach(p=>{const {o,n}=p;if(used.has(o)||used.has(n))return;used.add(o);used.add(n);
    const other=ELSE.test(o.t)||ELSE.test(n.t),alone=kOut.get(o)===1&&kIn.get(n)===1,self=SELF.test(o.t)||SELF.test(n.t)||points(o.t,n.a.name)||points(n.t,o.a.name)||says(o.t,n.a.name)||says(n.t,o.a.name)||names.some(x=>words(x).length>1&&(says(o.t,x)||says(n.t,x))),
      word=self||MOVE.test(o.t)&&MOVE.test(n.t)&&!bare(o.t)&&!bare(n.t)&&Math.abs(p.d)<=1;
    const why=p.link?'לפי מספר החשבון בהנהלת החשבונות':other?'התיאור מדבר על תשלום אחר':!alone?'יש יותר מתנועה אחת מתאימה':!word?'הסכום והתאריך מתאימים. לא ברור מהתיאור שזה אותו גוף':'סכום זהה, תאריך קרוב והתיאור מתאים';
    /* the same transfer has the same key when the files are read again. The number tells apart equal transfers of one day */
    const k=[o.a.name,n.a.name,o.r.date,n.r.date,r2(n.r.net)].join('|'),c=(count.get(k)||0)+1;count.set(k,c);
    out.push({key:k+'|'+c,from:o.a,to:n.a,o:o.r,n:n.r,amount:r2(n.r.net),sure:p.link||!other&&alone&&word,why})});
  return out.sort((a,b)=>a.o.date<b.o.date?-1:a.o.date>b.o.date?1:0)}

/* ---------- the trial balance ---------- */
const keyOf=a=>a.code?'#'+a.code:(a.net<0?'-':'+')+a.name;
/* P: the parts of one year, done: the approved transfers, sec: the sections the user chose */
function build(P,year,done,sec={}){
  const mine=new Set(done.flatMap(p=>[p.o,p.n])),K=labels(),y=String(year),inY=r=>r.date.slice(0,4)===y;
  /* the approved movements get a group of their own, so toTrial never mixes them with income or expenses, and then the group is taken out */
  const rows=P.flatMap(p=>p.rows.map(r=>mine.has(r)?{date:r.date,net:r.net,text:'',cat:OWN}:r));
  const T=BankBook.toTrial({rows,open:null,years:{[year]:1},warn:[]}),accounts=T.accounts.filter(a=>a.name!==OWN);
  accounts.forEach(a=>{a.key=keyOf(a);const k=Object.hasOwn(sec,a.key)&&sec[a.key];if(k&&K.has(k)){a.k=k;a.why='לפי הבחירה שלכם'}});
  const put=(name,net,o)=>{if(net=r2(net))accounts.push({code:'',name,net,srt:'',why:'',bank:true,...o(net)})},end=n=>({sec:'cash',k:n>0?'cash':'bank'}),start=()=>({sec:'bal',k:'skip'});
  P.forEach(p=>{if(p.close!=null)put('בנק, '+p.a.name,p.close,end)});
  /* a transfer that left on the last days of a year and entered in the next one is on the way between the accounts at the end of it */
  let way=0,was=0;const known=r=>P.some(p=>p.open!=null&&p.rows.includes(r));
  done.forEach(p=>{const a=inY(p.o),b=inY(p.n);if(a===b)return;const r=a?p.o:p.n,other=a?p.n:p.o;if(!known(r))return;if(other.date.slice(0,4)>y)way-=r.net;else was+=r.net});
  put('העברה בדרך בין חשבונות הבנק',way,end);
  P.forEach(p=>{if(p.open!=null)put('יתרת פתיחה, '+p.a.name,-p.open,start)});put('יתרת פתיחה, העברה בדרך',-was,start);
  const s={inc:0,exp:0,rest:0,none:0,n:0};
  accounts.forEach(a=>{const v=TrialBalance.amount(a.k,a.net);if(!a.k){s.none+=Math.abs(a.net);s.n++}else if(a.k.startsWith('inc_'))s.inc+=v;else if(/^(ex_|ga_|finance)/.test(a.k))s.exp+=v});
  for(const k in s)s[k]=r2(s[k]);
  return{accounts,sum:s,off:r2(accounts.reduce((x,a)=>x+a.net,0)),months:T.months}}
/* the name of a group is what TrialBalance reads the kind of the account from, so the file can be read again as a trial balance */
const groupOf=a=>a.k?/^inc_/.test(a.k)?'הכנסות':/^ex_/.test(a.k)?'הוצאות':/^ga_/.test(a.k)?'הנהלה וכלליות':a.k==='finance'?'מימון':a.bank&&a.k!=='skip'?'מזומנים ובנקים':'יתרות מאזניות':a.net<0?'הכנסות':'הוצאות';
function table(accounts){
  const K=labels(),used=new Set(accounts.map(a=>a.code).filter(Boolean));let n=9000;const next=()=>{do n++;while(used.has(String(n)));return String(n)};
  const rows=accounts.map(a=>[groupOf(a),a.code||next(),a.name,a.net>0?a.net:'',a.net<0?-a.net:'',a.k?K.get(a.k):'לא שויך']);
  return[['שם קבוצה','מספר חשבון','שם חשבון','חובה','זכות','שורה בדוח'],...rows,['סה״כ','','',r2(accounts.reduce((s,a)=>s+Math.max(a.net,0),0)),r2(accounts.reduce((s,a)=>s-Math.min(a.net,0),0)),'']]}

/* ---------- screen ---------- */
/* V: the files that were read here and what is chosen on the screen, until sign-out. D: the note */
const empty=()=>({files:[],off:new Set(),year:0,msg:''});
let V=empty(),D=null,unsure=false,gen=0;
const fresh=()=>({by:{}});
/* a damaged or an older note must not stop the screen */
const clean=d=>{const o=fresh();if(obj(d)&&obj(d.by))for(const [b,x] of Object.entries(d.by))if(obj(x))o.by[b]={own:Object.fromEntries(Object.entries(obj(x.own)?x.own:{}).filter(e=>typeof e[1]==='boolean')),sec:Object.fromEntries(Object.entries(obj(x.sec)?x.sec:{}).filter(e=>typeof e[1]==='string'))};return o};
const uid=()=>'f'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);

async function banktrial(m,t,H){
  const {esc,ils,toast,topicHead}=H,S=MosditScope,L=window.LocalFiles,g=gen;let id=null,cash=[];
  m.innerHTML=topicHead(t)+'<div id="bt"><p class="note">טוען…</p></div>';
  try{id=await Backend.uid();if(!D||unsure){const d=L&&L.available()?await L.getNote(id,NOTE):null;if(g!==gen)return;if(!D||unsure&&d)D=clean(d);unsure=false}else if(L)await L.again(id,NOTE);cash=await MosditCash.books();if(!L||!L.available())id=null}catch(e){unsure=unsure||!D;D=D||fresh();id=null}
  if(g!==gen||!m.isConnected)return;
  const keep=D,el=m.querySelector('#bt'),$=q=>el.querySelector(q),K=labels(),mark=S.mark(),bk=S.bodyOf(mark),rec=()=>keep.by[bk]=keep.by[bk]||{own:{},sec:{}};
  const save=()=>{if(id&&L)L.setNote(id,NOTE,keep).catch(()=>toast('השמירה בדפדפן נכשלה, והבחירה האחרונה לא נשמרה. ייתכן שאין מספיק מקום במכשיר'))};
  const all=()=>[...cash.filter(S.mine).map(a=>({...a,src:'cash'})),...V.files.filter(S.mine)];
  /* accounts of two associations are never joined: a transfer between them is a real income and a real expense */
  const owners=l=>new Set(l.map(a=>a.amuta||a.inst||'').filter(Boolean));

  const pairRow=(p,i)=>`<td>${dmy(p.o.date)}${p.n.date===p.o.date?'':'<br>'+dmy(p.n.date)}</td><td>${esc(p.from.name)}<div class="note">${esc(p.o.text)}</div></td><td>${esc(p.to.name)}<div class="note">${esc(p.n.text)}</div></td><td class="n">${ils(p.amount)}</td>`;
  const HEAD='<th>תאריך</th><th>יצא מ</th><th>נכנס ל</th><th class="n">סכום</th>';
  const line=(a,i)=>`<tr class="${a.k?'':'ch'}"><td class="tcode">${esc(a.code)}</td><td class="tname">${esc(a.name)}</td><td class="n tamt">${ils(Math.abs(a.net))} ${a.net>0?'חובה':'זכות'}</td><td class="tsec">${a.bank?esc(K.get(a.k)===SKIP[1]?'יתרת פתיחה':K.get(a.k)):`<button class="btn g pkb" type="button" id="bt-k${i}" data-k="${i}" aria-haspopup="dialog" aria-label="סעיף לחשבון ${esc(a.name)}: ${a.k?esc(K.get(a.k)):'לא נבחר'}">${a.k?esc(K.get(a.k)):'בחירת סעיף'}</button>`}</td></tr>`;
  const trial=l=>`<div class="scroll"><table class="btt"><thead><tr><th>חשבון</th><th>שם</th><th class="n">יתרה</th><th>סעיף</th></tr></thead><tbody>${l.slice(0,SHOW).join('')}</tbody></table></div>${l.length>SHOW?`<p class="note">מוצגות ${SHOW} שורות מתוך ${l.length}. הקובץ להורדה כולל את כולן.</p>`:''}`;

  function draw(focus){
    const A=all(),use=A.filter(a=>!V.off.has(a.id)),many=owners(use).size>1,count={};use.forEach(a=>a.rows.forEach(r=>{const y=+r.date.slice(0,4);count[y]=(count[y]||0)+1}));
    const years=Object.keys(count).map(Number).sort((a,b)=>b-a);if(!count[V.year])V.year=S.taxYear()&&count[S.taxYear()]?S.taxYear():years.slice().sort((a,b)=>count[b]-count[a])[0]||0;
    const y=V.year,P=y?use.map(a=>part(a,y)).filter(Boolean):[],own=(keep.by[bk]||{own:{}}).own,sec=(keep.by[bk]||{sec:{}}).sec;
    const Q=many||use.length<2?[]:pairs(use,S.insts().flatMap(i=>[i.name,i.amuta_name]).filter(Boolean)).filter(p=>p.o.date.slice(0,4)===String(y)||p.n.date.slice(0,4)===String(y)),wait=Q.filter(p=>!Object.hasOwn(own,p.key)),yes=Q.filter(p=>own[p.key]===true),no=Q.filter(p=>own[p.key]===false);
    const R=P.length&&!many?build(P,y,yes,sec):null,un=R?R.accounts.filter(a=>!a.k):[],open=[...el.querySelectorAll('details')].filter(d=>d.open).map(d=>d.id);
    const warn=[],full=y+'-12-25',now=new Date(),lastDay=y===now.getFullYear()?new Date(now-14*DAY).toISOString().slice(0,10):full;
    if(R){
      use.forEach((a,i)=>use.slice(i+1).forEach(b=>{if(twice(a,b))warn.push(`„${a.name}” ו„${b.name}” נראים כמו אותו חשבון, והתנועות שלהם נספרות פעמיים. הורידו את הסימון מאחד מהם.`)}));
      P.forEach(p=>{if(p.open==null)warn.push(`ל„${p.a.name}” אין יתרה, ולכן יתרת הבנק שלו לא נכנסה והמאזן לא מאוזן. ${p.a.src==='cash'?'אפשר להקליד יתרה במסך הבנקים.':'אפשר להקליד יתרה ליד החשבון.'}`);
        if(p.breaks)warn.push(`„${p.a.name}”: ב-${p.breaks} מקומות היתרה לא ממשיכה את השורה הקודמת. ייתכן שחסרות תנועות.`);
        if(p.from>y+'-01-10'||p.to<lastDay)warn.push(`„${p.a.name}”: יש תנועות רק מ-${dmy(p.from)} עד ${dmy(p.to)}. אם היו תנועות נוספות ב-${y}, הן חסרות במאזן.`)});
      use.filter(a=>!P.some(p=>p.a===a)).forEach(a=>warn.push(`ל„${a.name}” אין תנועות ב-${y}, ולכן הוא לא נכנס למאזן, וגם היתרה שלו לא.`));
      if(Math.abs(R.off)>.02&&P.every(p=>p.open!=null))warn.push(`המאזן לא מאוזן, בהפרש של ${ils(Math.abs(R.off))}.`)}
    el.innerHTML=`<div class="panel"><h2>חשבונות הבנק</h2>${S.loose(cash.map(x=>({x,name:x.name})),['חשבון אחד','חשבונות'])?`<p class="note">יש ב<a href="#cash">מסך הבנקים</a> חשבונות בלי שיוך, ולכן הם לא מוצגים כאן. משייכים אותם שם.</p>`:''}
      ${A.length?`<ul class="bk">${A.map((a,i)=>`<li><label class="check"><input type="checkbox" id="bt-a${i}" data-a="${i}"${V.off.has(a.id)?'':' checked'}><span>${esc(a.name)} <small class="note">${a.src==='cash'?'ממסך הבנקים':'מקובץ שנבחר כאן'}, ${a.rows.length} תנועות</small></span></label>${a.src==='cash'?'':` <button class="btn g" type="button" data-del="${esc(a.id)}" data-ask="החשבון ${esc(a.name)}" aria-label="הסרת ${esc(a.name)}">הסרה</button>${BankBook.follow(a.rows,a.open).open==null?`<div class="fl"><label class="f">יתרה ידועה (₪)<input data-b="${esc(a.id)}" inputmode="decimal" dir="ltr" maxlength="16" value="${a.manual?esc(a.manual.bal):''}"></label><label class="f">נכון לסוף היום<input type="date" data-d="${esc(a.id)}" value="${esc(a.manual?a.manual.date:a.rows[a.rows.length-1].date)}"></label></div>`:''}`}</li>`).join('')}</ul>`:'<p class="note">חשבונות עם דפי בנק ב<a href="#cash">מצב הבנקים ותחזית</a> יופיעו כאן לבד. אפשר גם להוסיף קבצים כאן.</p>'}
      <form id="bt-f" novalidate><div class="fl"><label class="f">שם החשבון להוספה<input id="bt-n" maxlength="60" placeholder="למשל עו״ש ראשי"></label><label class="f">דפי הבנק שלו (אקסל או CSV, אפשר כמה)<input id="bt-u" type="file" accept=".xlsx,.xls,.csv" multiple></label></div></form>
      <p id="bt-m" role="status">${esc(V.msg)}</p><p class="note">קובץ שנבחר כאן נשאר בזיכרון הדף ונעלם בסגירתו. ${id?'רק אישורי ההעברות והסעיפים שבחרתם נשמרים, בדפדפן הזה בלבד.':L.off()} דבר לא נשלח לשרת.</p></div>
     ${many?'<div class="empty sec">החשבונות האלה שייכים ליותר מעמותה אחת. בחרו גוף אחד בראש המסך, או הורידו את הסימון מהחשבונות של הגוף האחר.</div>':''}
     ${!R?'':`<div class="calc sec"><div class="panel"><div class="fl"><label class="f">שנה<select id="bt-y">${years.map(x=>`<option value="${x}"${x===y?' selected':''}>${x}</option>`).join('')}</select></label></div>
        <h2 class="sec">בדיקת החשבונות</h2><div class="scroll"><table><thead><tr><th>חשבון</th><th>תקופה</th><th class="n">פתיחה</th><th class="n">נכנס</th><th class="n">יצא</th><th class="n">סגירה</th></tr></thead><tbody>${P.map(p=>`<tr><td>${esc(p.a.name)}</td><td>${dmy(p.from)} עד ${dmy(p.to)}</td><td class="n">${p.open==null?'':ils(p.open)}</td><td class="n">${ils(p.in)}</td><td class="n">${ils(p.out)}</td><td class="n">${p.close==null?'':ils(p.close)}</td></tr>`).join('')}</tbody></table></div>
        ${warn.length?`<h3>לתשומת לב</h3><ul class="vlist">${warn.map(w=>`<li>${esc(w)}</li>`).join('')}</ul>`:''}</div>
       <div class="res"><div class="lab">${R.sum.inc>=R.sum.exp?'עודף':'גירעון'} לפי הבנק, ${y}</div><div class="big">${ils(R.sum.inc-R.sum.exp)}</div><dl><dt>הכנסות</dt><dd>${ils(R.sum.inc)}</dd><dt>הוצאות</dt><dd>${ils(R.sum.exp)}</dd>${yes.length?`<dt>העברות בין החשבונות, לא נספרו</dt><dd>${ils(yes.reduce((s,p)=>s+p.amount,0))}</dd>`:''}${un.length?`<dt>עוד לא שויך (${un.length})</dt><dd>${ils(R.sum.none)}</dd>`:''}</dl>
        ${wait.length?`<div class="note"><b>${wait.length===1?'העברה אחת מחכה':wait.length+' העברות מחכות'} לאישור. עד אז ${ils(wait.reduce((s,p)=>s+p.amount,0))} נספרים כתנועות רגילות.</b></div>`:''}
        <div class="note">רק מה שעבר בבנק. לא כולל חובות לספקים ולעובדים, הכנסות לקבל, פחת וחשבונות שלא נוספו. לא מחליף מאזן של הנהלת חשבונות.</div></div></div>
      ${Q.length?`<div class="sec panel"><h2 id="bt-t" tabindex="-1">העברות בין החשבונות</h2>${wait.length?`<p class="note">אותו סכום יצא מחשבון אחד ונכנס לאחר. אחרי האישור הוא לא ייספר כהכנסה או כהוצאה. מסומן מראש רק מה שנראה ברור.</p><div class="scroll"><table><thead><tr><th><span class="vh">סימון</span></th>${HEAD}<th>למה</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${wait.slice(0,SHOW).map((p,i)=>`<tr><td><input type="checkbox" data-w="${i}"${p.sure?' checked':''} aria-label="העברה של ${esc(ils(p.amount))} מ-${dmy(p.o.date)}"></td>${pairRow(p)}<td>${esc(p.why)}</td><td><button class="btn g" type="button" data-no="${i}" aria-label="זו לא העברה: ${esc(ils(p.amount))}, ${dmy(p.o.date)}">זו לא העברה</button></td></tr>`).join('')}</tbody></table></div>${wait.length>SHOW?`<p class="note">מוצגות ${SHOW} הראשונות. השאר יופיעו אחרי האישור.</p>`:''}<div class="row"><button class="btn" type="button" id="bt-ok"></button></div>`:'<p class="note">אין העברות שמחכות לאישור.</p>'}
        ${yes.length+no.length?`<details id="bt-dd"><summary>כבר הוחלט (${yes.length+no.length})</summary><div class="scroll"><table><thead><tr>${HEAD}<th>מה הוחלט</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${[...yes,...no].slice(0,SHOW).map(p=>`<tr>${pairRow(p)}<td>${own[p.key]?'העברה':'לא העברה'}</td><td><button class="btn g" type="button" data-un="${Q.indexOf(p)}" aria-label="ביטול ההחלטה: ${esc(ils(p.amount))}, ${dmy(p.o.date)}">ביטול</button></td></tr>`).join('')}</tbody></table></div></details>`:''}</div>`:use.length>1?'<p class="note sec">לא נמצאו תנועות שנראות כהעברה בין החשבונות.</p>':''}
      <div class="sec panel"><h2 id="bt-h" tabindex="-1">המאזן</h2>${un.length?`<h3>צריך לבחור סעיף</h3><p class="note">לפי התיאור בבנק אי אפשר לדעת על מה התשלום. עד שבוחרים, הסכום לא נכנס להכנסות או להוצאות.</p>${trial(un.map(a=>line(a,R.accounts.indexOf(a))))}`:''}
       <details id="bt-da"${un.length?'':' open'}><summary>כל החשבונות (${R.accounts.length})</summary>${[...groups().flatMap(x=>x[1]),SKIP].map(([k,n])=>{const l=R.accounts.filter(a=>a.k===k);return l.length?`<h3>${esc(k==='skip'?'יתרות פתיחה, הון והעברות':n)}${k==='skip'?'':' · '+ils(l.reduce((s,a)=>s+TrialBalance.amount(k,a.net),0))}</h3>${trial(l.map(a=>line(a,R.accounts.indexOf(a))))}`:''}).join('')}</details>
       <div class="row"><button class="btn" type="button" id="bt-x">הורדה לאקסל</button><button class="btn g" type="button" id="bt-p">הדפסה</button>${Object.keys(own).length+Object.keys(sec).length?'<button class="btn g" type="button" id="bt-c" data-ask="אישורי ההעברות והסעיפים שבחרתם לגוף הזה">מחיקת הבחירות השמורות</button>':''}</div><p class="note">הקובץ בנוי כמאזן בוחן: שם קבוצה, חשבון, חובה וזכות.</p></div>`}`;
    open.forEach(x=>{const d=x&&el.querySelector('#'+x);if(d)d.open=true});
    const f=focus&&$(focus);if(f){f.focus({preventScroll:true});f.scrollIntoView({block:'nearest'})}
    bind(A,Q,wait,R)}

  function bind(A,Q,wait,R){
    const each=(q,ev,fn)=>el.querySelectorAll(q).forEach(e=>{e[ev]=()=>fn(e)});
    each('[data-a]','onchange',e=>{const a=A[+e.dataset.a];e.checked?V.off.delete(a.id):V.off.add(a.id);draw('#'+e.id)});
    each('[data-del]','onclick',e=>{V.files=V.files.filter(a=>a.id!==e.dataset.del);V.msg='';draw('#bt-n')});
    const typed=k=>{const a=V.files.find(x=>x.id===k),s=$(`[data-b="${k}"]`).value.trim(),d=$(`[data-d="${k}"]`).value,v=MosditCash.money(s);
      if(!s)a.manual=null;else if(Number.isNaN(v)||!d){$('#bt-m').textContent='היתרה צריכה להיות מספר, עם תאריך. יתרת חובה כותבים עם מינוס.';return}else a.manual={bal:v,date:d};V.msg='';draw(`[data-b="${k}"]`)};
    each('[data-b]','onchange',e=>typed(e.dataset.b));each('[data-d]','onchange',e=>typed(e.dataset.d));
    $('#bt-f').onsubmit=e=>e.preventDefault();$('#bt-u').onchange=e=>load(e.target);
    if($('#bt-y'))$('#bt-y').onchange=e=>{V.year=+e.target.value;draw('#bt-y')};
    if(!R)return;
    const ok=$('#bt-ok'),marked=()=>[...el.querySelectorAll('[data-w]:checked')].map(e=>wait[+e.dataset.w]);
    if(ok){const count=()=>{const l=marked();ok.disabled=!l.length;ok.textContent=l.length===1?`אישור העברה אחת, ${ils(l[0].amount)}`:`אישור ${l.length} העברות, ${ils(l.reduce((s,p)=>s+p.amount,0))}`};count();each('[data-w]','onchange',count);
      ok.onclick=()=>{marked().forEach(p=>{rec().own[p.key]=true});save();toast('ההעברות אושרו');draw('#bt-t')}}
    each('[data-no]','onclick',e=>{rec().own[wait[+e.dataset.no].key]=false;save();draw('#bt-t')});
    each('[data-un]','onclick',e=>{delete rec().own[Q[+e.dataset.un].key];save();draw('#bt-t')});
    each('[data-k]','onclick',async e=>{const a=R.accounts[+e.dataset.k];
      const to=await SectionPicker.open({root:m,esc,title:'לאיזה סעיף שייך החשבון?',sub:`${a.name} · ${ils(Math.abs(a.net))} ${a.net>0?'חובה':'זכות'}`,groups:groups(),skip:SKIP,cats:()=>[],cur:{k:a.k},hint:a.net<0?'inc_other':'ex_other',plain:true});
      if(!to){if(e.isConnected)e.focus();return} // closed with no choice: back to the button
      if(m.isConnected&&D===keep){rec().sec[a.key]=to.k;save();draw('#bt-h')}});
    if($('#bt-c'))$('#bt-c').onclick=()=>{delete keep.by[bk];save();draw('#bt-h')};
    $('#bt-x').onclick=()=>MosditExport.file({what:'מאזן מתנועות בנק',name:`מאזן-מתנועות-בנק-${V.year}.xlsx`,table:table(R.accounts),count:R.accounts.length,text:[1]});
    $('#bt-p').onclick=()=>{const d=$('#bt-da');d.open=true;MosditExport.print('מאזן מתנועות בנק',R.accounts.length)}}

  /* the files of one account. Files that overlap are joined by BankBook.merge, as in the bank screen */
  async function load(input){
    const fs=[...input.files],typedName=$('#bt-n').value.trim().replace(/\s+/g,' '),v=V;if(!fs.length)return;
    const names=all().map(a=>a.name),free=()=>{let i=1;while(names.includes('חשבון '+i))i++;return 'חשבון '+i},name=typedName||free();
    const old=V.files.filter(S.mine).find(a=>a.name===name);if(!old&&names.includes(name)){V.msg='כבר יש חשבון בשם הזה ממסך הבנקים. בחרו שם אחר, או הוסיפו את הקובץ שם.';return draw('#bt-n')}
    $('#bt-m').textContent='קורא את הקובץ…';const out=[];let a=old;
    for(const f of fs){try{const k=await BankBook.read(f,H,{ask:true});if(V!==v||D!==keep||!m.isConnected)return;let had=null;
        /* no name was given, and these movements are here already: it is not another account */
        if(!a&&!typedName){const is=all().find(x=>twice(x,k));if(is){if(!V.files.includes(is)){out.push(`${f.name}: התנועות כבר נמצאות בחשבון „${is.name}” ממסך הבנקים, ולא נוספו שוב. אם זה חשבון אחר, תנו לו שם.`);continue}a=is}}
        if(!a)V.files.push(a={id:uid(),name,rows:k.rows,open:k.open,own:k.own||'',manual:null,...S.mark()});
        else if(had=a.rows.length,a.own&&k.own&&a.own!==k.own||MosditCash.foreign(a.rows,k.rows)){out.push(a.own&&k.own&&a.own!==k.own?`${f.name}: לא נקלט. הקובץ הוא של חשבון ${k.own}, וכאן נקלטו תנועות של חשבון ${a.own}. הוסיפו אותו בשם אחר.`:`${f.name}: לא נקלט. בימים שכבר קיימים התנועות שונות, וכנראה זה דף של חשבון אחר. הוסיפו אותו בשם אחר.`);continue}
        else{a.rows=BankBook.merge(a.rows,k.rows);a.open=null}
        out.push(`${f.name}: ${had==null?`${k.rows.length} תנועות`:a.rows.length===had?'כל התנועות כבר היו, ולא נוספו שוב':`${a.rows.length-had===1?'תנועה חדשה אחת':a.rows.length-had+' תנועות חדשות'} מתוך ${k.rows.length}`}, לחשבון „${a.name}”.`);k.warn.filter(w=>!/היתרה|יתרות/.test(w)).forEach(w=>out.push(w))}
      catch(e){out.push(`${f.name}: ${e&&e.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.'}`)}}
    V.msg=out.join(' ');draw('#bt-n')}
  draw();
}
window.MosditBankTrial=Object.freeze({opening,part,twice,pairs,build,table,clean,reset(){gen++;V=empty();D=null}});
Object.assign(window.MosditCalcs,{banktrial});
})();
