/* ministries.js: a section of the Mitar screen for income that does not come from the Ministry of Education: other
   ministries, local authorities and any other payer. Checks the payer's own payment file and compares it, for each
   payer, with the trial balance and with the bank deposits that were chosen in the section above (reconcile.js).
   No file layout is known in advance: columns are found by their titles, and whatever is not certain is asked, never
   guessed. Everything is read in the browser and nothing is kept. */
(function(){
"use strict";
const r2=n=>Math.round(n*100)/100,flat=s=>String(s??'').replace(/["'״׳]/g,'').replace(/\s+/g,' ').trim();
const amt=v=>{let s=String(v??'').replace(/[₪,\s\u200e\u200f]/g,'');if(!s)return null;s=s.replace(/^\((.*)\)$/,'-$1').replace(/^(.*\d)-$/,'-$1');const n=Number(s);return isFinite(n)?r2(n):NaN};
const MAXPAY=2000,MAXNOTE=20; // more rows than a payer sends in a few years: probably another file
const mi=(y,m)=>y*12+m-1,days=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/864e5),dmy=d=>d.split('-').reverse().join('/');
const KNOWN={inc_dat:'משרד הדתות',inc_welfare:'משרד הרווחה',inc_local:'רשויות מקומיות'},MOE=['inc_moe','inc_services'];
/* who pays, by the same words that classify an income account in a trial balance */
const field=t=>window.TrialBalance.classify({name:t,net:-1,sec:'inc'}).k||'';

/* ---- reading a payment file ---- */
/* the order matters: a title goes to the first pattern it fits */
const ALIAS={date:/^(תאריך|מועד|יום)( ה?(תשלום|ערך|זיכוי|העברה|ביצוע|פירעון|פרעון|תקבול))?$|date/i,year:/^(שנה|שנת (תשלום|תקציב|כספים))$/,month:/חודש|תקופה/,
  amount:/סכום|שולם|לתשלום|נטו|^סהכ|תשלום בפועל|זכות|amount/i,ref:/אסמכת|מספר (תשלום|העברה|מסמך|שובר|פקודה)|מס (תשלום|העברה|מסמך)/,payer:/^(שם )?ה?(משרד|גורם|משלם|רשות|גוף)( ה?(משלם|מממן|ממשלתי|תומך|מקומית))?$/,text:/תיאור|תאור|פרטים|מהות|נושא|סעיף|תקנה|תמיכה|הערות/};
const COLUMNS=[['','לא לקלוט'],['date','תאריך תשלום'],['month','חודש'],['year','שנה'],['amount','סכום ששולם'],['payer','מי משלם'],['text','תיאור'],['ref','אסמכתה']];
const TOTAL=/^(סהכ|סך הכל|סך כל|total)/i;
/* {at, map, why}: at is the title row. why is a question for the user when the columns are not certain */
function guess(rows){
  let best={at:-1,map:[],n:0,twice:false};
  rows.slice(0,20).forEach((r,at)=>{const used={},map=Array.from(r,h=>{h=flat(h).replace(/[:*]/g,'').trim();if(!h||h.length>40||TOTAL.test(h)&&r.filter(x=>flat(x)).length<3)return '';
      const k=Object.keys(ALIAS).find(k=>ALIAS[k].test(h));if(!k)return '';used[k]=(used[k]||0)+1;return used[k]===1?k:''});
    const n=Object.keys(used).length;if(used.amount&&(used.date||used.month)&&n>best.n)best={at,map,n,twice:used.amount>1||(used.date||0)>1||!used.date&&used.month>1}});
  if(best.at<0)return{at:-1,map:[],why:'העמודות בקובץ לא זוהו. סמנו מעל כל עמודה מה יש בה.'};
  return{at:best.at,map:best.map,why:best.twice?'יש בקובץ כמה עמודות של סכום או של תאריך. בדקו שסומנה העמודה של הסכום ששולם בפועל ושל מועד התשלום.':''}}
/* rows to payments {date, y, m, sum, ref, text, payer}. date is '' when only the month is known */
function pays(rows,at,map,xlDate){
  const c={};map.forEach((k,i)=>{if(k)c[k]=i});const get=(r,k)=>c[k]==null?'':String(r[c[k]]??'').trim(),out=[];let bad=0,printed=null;
  rows.slice(at+1).forEach(r=>{
    const cells=Array.from(r,flat).filter(Boolean),v=amt(get(r,'amount'));if(!cells.length)return;
    if(cells.some(x=>TOTAL.test(x))){if(v!=null&&!isNaN(v))printed=v;return}
    if(!/\d/.test(get(r,'amount')+get(r,'date')+get(r,'month')))return; // a remark, a sub-title or titles that were not recognised
    let date=window.BankBook.day(get(r,'date'),xlDate),y=0,m=0;
    if(date){y=+date.slice(0,4);m=+date.slice(5,7)}
    else{const s=get(r,'month')||get(r,'date'),iso=/^(\d{4})[-\/.](\d{1,2})$/.exec(s),d=iso?{y:+iso[1],m:+iso[2]}:window.MitarData.month(s,xlDate);
      y=+d.y||0;m=d.m;const only=/^\d{1,2}$/.exec(s);if(only)m=+s;const yy=/(20\d\d)/.exec(get(r,'year'));if(!y&&yy)y=+yy[1]}
    if(v==null||isNaN(v)||!(y>=2000&&y<2100)||!(m>=1&&m<=12)){bad++;return}
    if(v)out.push({date,y,m,sum:v,ref:get(r,'ref'),text:get(r,'text'),payer:get(r,'payer')})});
  return{rows:out,bad,printed}}
const keyOf=p=>[p.who,p.date||p.y+'-'+p.m,p.sum,flat(p.ref),flat(p.text)].join('|');
/* several files together. A payment that is in more than one file is counted once; rows that repeat inside one file stay */
function join(files){
  const n=new Map();let dup=0;
  files.forEach(f=>{const mine=new Map();f.forEach(p=>{const k=keyOf(p);if(!mine.has(k))mine.set(k,[]);mine.get(k).push(p)});
    mine.forEach((l,k)=>{const old=n.get(k);if(!old)n.set(k,l);else{dup+=Math.min(old.length,l.length);if(l.length>old.length)n.set(k,l)}})});
  return{rows:[...n.values()].flat().sort((a,b)=>mi(a.y,a.m)-mi(b.y,b.m)||(a.date<b.date?-1:a.date>b.date?1:0)),dup}}

/* ---- payments against deposits ----
   An exact amount only. First one payment to one deposit, the nearest in time, from a week before the payment to two months
   after it. Then what is left of each month together (BankBook.match), for payments that were deposited in one sum or in parts. */
const near=(p,c)=>{if(p.date){const d=days(c.date,p.date);return d>=-7&&d<=62?Math.abs(d):-1}const d=mi(+c.date.slice(0,4),+c.date.slice(5,7))-mi(p.y,p.m);return d>=0&&d<=2?d*31:-1};
/* deposits by whole shekels, so a long file is not compared line by line */
const byAmount=L=>{const m=new Map();L.forEach(c=>{const k=Math.floor(c.net);if(!m.has(k))m.set(k,[]);m.get(k).push(c)});return v=>{const k=Math.floor(v);return[k-1,k,k+1].flatMap(x=>m.get(x)||[])}};
function match(list,credits){
  const used=new Set(),out=list.map(p=>({p,hits:[],ok:false,how:''})),pairs=[];
  const by=byAmount(credits);
  out.forEach(o=>{if(o.p.sum>0)by(o.p.sum).forEach(c=>{const d=near(o.p,c);if(d>=0&&Math.abs(c.net-o.p.sum)<=1)pairs.push([d,o,c])})});
  pairs.sort((a,b)=>a[0]-b[0]).forEach(([,o,c])=>{if(o.ok||used.has(c))return;o.ok=true;o.hits=[c];o.how='one';used.add(c)});
  const left={};out.filter(o=>!o.ok).forEach(o=>{const k=o.p.y+'|'+o.p.m;(left[k]=left[k]||[]).push(o)});
  const due=Object.keys(left).map(k=>{const [y,m]=k.split('|').map(Number);return{y,m,total:r2(left[k].reduce((s,o)=>s+o.p.sum,0))}});
  window.BankBook.match(due,credits.filter(c=>!used.has(c))).months.filter(d=>d.ok).forEach(d=>{left[d.y+'|'+d.m].forEach(o=>{o.ok=true;o.hits=d.hits;o.how='month'});d.hits.forEach(c=>used.add(c))});
  return{list:out,rest:credits.filter(c=>!used.has(c))}}

/* facts about the payments themselves. Nothing here is a rule of a ministry */
function facts(list,y){
  const out=[],n={},Y=list.filter(p=>p.y===y);Y.forEach(p=>{const k=keyOf(p);(n[k]=n[k]||[]).push(p)});
  Object.values(n).filter(l=>l.length>1).forEach(l=>out.push({k:'twice',p:l[0],n:l.length}));
  Y.filter(p=>p.sum<0).forEach(p=>out.push({k:'minus',p}));
  const ms=[...new Set(Y.map(p=>p.m))].sort((a,b)=>a-b),gap=[];if(ms.length>2)for(let m=ms[0];m<ms[ms.length-1];m++)if(!ms.includes(m))gap.push(m);
  if(gap.length)out.push({k:'gap',months:gap});return out}

/* ---- screen ---- */
function mount({el,H,shared}){
  const {esc,ils,readBook,xlDate}=H,$=s=>el.querySelector(s),BB=window.BankBook;
  el.innerHTML=`<h2>הכנסות ממשרדים ומגופים אחרים</h2><p class="note">משרד הדתות, משרד הרווחה, רשויות מקומיות וכל גוף אחר. בוחרים כאן את פירוט התשלומים של המשרד, אם יש. מאזן הבוחן ותנועות הבנק נלקחים מהקבצים שבחרתם בחלק שמעל, גם בלי פירוט. הקבצים נקראים בדפדפן בלבד ולא נשמרים.</p>
   <div class="fl"><label class="f">פירוט תשלומים (אקסל או CSV)<input id="gf" type="file" accept=".xlsx,.xls,.csv" multiple></label><label class="f">שנה<select id="gy"></select></label>
   <label class="f">גוף נוסף להשוואה<input id="gn" maxlength="60" autocomplete="off"></label></div><div class="row"><button class="btn g" type="button" id="gadd">הוספת הגוף</button></div>
   <p id="gst" role="status"></p><div id="gfiles"></div><div id="gout"></div>`;
  const st={files:[],year:'',extra:[],acc:{},dep:{},src:{},load:0,names:[],accs:[]},say=t=>{$('#gst').textContent=t};
  const label={},name=w=>KNOWN[w]||label[w]||w.slice(2),who=t=>{const k=field(t),f=flat(t);if(KNOWN[k])return k;if(MOE.includes(k))return 'moe';if(!f)return '';label['x:'+f]=label['x:'+f]||String(t).trim();return 'x:'+f}; // the name is shown as it was written
  const table=(h,b)=>`<div class="scroll"><table><thead><tr>${h.map(x=>`<th${x[1]?' class="n"':''}>${x[0]}</th>`).join('')}</tr></thead><tbody>${b.join('')}</tbody></table></div>`;
  const list=a=>a.length?`<ul class="vlist">${a.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'';
  const many=(n,one,more)=>n===1?one:more.replace('#',n);
  const when=p=>p.date?dmy(p.date):`${p.m}/${p.y}`;
  /* a file is used only after its columns and its payer are known */
  const read=f=>{const o=pays(f.rows,f.at,f.map,xlDate);f.bad=o.bad;f.printed=o.printed;f.sum=r2(o.rows.reduce((s,p)=>s+p.sum,0));f.moe=0;
    f.pays=o.rows.map(p=>({...p,who:p.payer&&who(p.payer)||f.who}));f.need=f.pays.some(p=>!p.who);f.n=f.pays.filter(p=>p.who!=='moe').length;f.moe=f.pays.filter(p=>p.who==='moe').length;f.pays=f.pays.filter(p=>p.who&&p.who!=='moe')};
  const ready=()=>st.files.filter(f=>f.ok&&!f.need);

  function files(){
    $('#gfiles').innerHTML=st.files.map((f,i)=>{
      const wide=Math.min(14,Math.max(0,...f.rows.slice(0,40).map(r=>r.length))),from=Math.max(0,f.at),L=f.rows.slice(from).filter(r=>r.some(c=>flat(c))).slice(0,6);
      const cols=`<div class="scroll"><table><thead><tr>${Array.from({length:wide},(_,c)=>`<th><select data-gc="${i}" data-col="${c}" aria-label="סוג עמודה ${c+1}">${COLUMNS.map(x=>`<option value="${x[0]}"${(f.map[c]||'')===x[0]?' selected':''}>${x[1]}</option>`).join('')}</select></th>`).join('')}</tr></thead><tbody>${L.map(r=>`<tr>${Array.from({length:wide},(_,c)=>`<td>${esc(String(r[c]??'').slice(0,40))}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="row"><button class="btn" type="button" data-gk="${i}">קליטה לפי הסימון</button></div>`;
      const other=f.who&&!KNOWN[f.who]?name(f.who):'';
      const payer=!f.ok||f.need||f.who?`<div class="fl"><label class="f">מי משלם<select data-gw="${i}"><option value="">בחרו</option>${Object.keys(KNOWN).map(k=>`<option value="${k}"${f.who===k?' selected':''}>${KNOWN[k]}</option>`).join('')}<option value="x"${other||f.other?' selected':''}>גוף אחר</option></select></label>${other||f.other?`<label class="f">שם הגוף<input data-gx="${i}" maxlength="60" value="${esc(other)}" autocomplete="off"></label>`:''}</div>`:'';
      const N=[];if(f.ok){N.push(many(f.n,'נקלט תשלום אחד','נקלטו # תשלומים')+'.');if(f.need)N.push('בחרו מי משלם, ואז התשלומים ייכנסו להשוואה.');if(f.bad)N.push(many(f.bad,'שורה אחת לא נקלטה','# שורות לא נקלטו')+', כי התאריך או הסכום לא ברור.');if(f.moe)N.push(many(f.moe,'שורה אחת של משרד החינוך לא נכללה','# שורות של משרד החינוך לא נכללו')+' כאן. משרד החינוך נבדק בחלק שמעל.');
        if(f.printed!=null)N.push(Math.abs(f.printed-f.sum)<=1?'הסכום שנקלט זהה לסך הכול שמופיע בקובץ.':`הסכום שנקלט (${ils(f.sum)}) שונה מסך הכול שמופיע בקובץ (${ils(f.printed)}).`);if(f.more)N.push(`נקרא רק הגיליון „${f.sheet}”. `+many(f.more,'בקובץ יש עוד גיליון אחד עם נתונים','בקובץ יש עוד # גיליונות עם נתונים')+'.')}
      return `<h3>${esc(f.name)}</h3>${f.ok?list(N):`<p class="note">${esc(f.why)}</p>`}${payer}${f.ok?`<details><summary>העמודות שזוהו</summary>${cols}</details>`:cols}<div class="row"><button class="btn g" type="button" data-gd="${i}" aria-label="הסרת הקובץ ${esc(f.name)}">הסרת הקובץ</button></div>`}).join('')}

  /* the choices of accounts and deposits belong to the file they were made on */
  function sources(){
    const s=shared(),tb=s.tb,book=s.book;
    if(st.src.tb!==tb){st.src.tb=tb;st.acc={}}if(st.src.book!==book){st.src.book=book;st.dep={}}
    st.accs=tb?tb.accounts.filter(a=>a.sec==='inc'&&!MOE.includes(a.k)):[];
    const g=Object.create(null);if(book)book.rows.forEach(r=>{if(r.net>0){const t=BB.plain(r.text);if(field(t+' '+r.cat)&&MOE.includes(field(t+' '+r.cat)))return;(g[t]=g[t]||{t,cat:r.cat,rows:[]}).rows.push(r)}});
    st.names=Object.values(g).map(x=>({...x,sum:r2(x.rows.reduce((a,r)=>a+r.net,0))})).sort((a,b)=>b.sum-a.sum);
    return{tb,book}}
  const same=(w,t)=>KNOWN[w]?field(t)===w:flat(t).includes(w.slice(2));
  const accOf=w=>st.acc[w]||(st.acc[w]=new Set(st.accs.filter(a=>same(w,a.name))));
  const depOf=w=>st.dep[w]||(st.dep[w]=new Set(st.names.filter(x=>same(w,x.t+' '+x.cat)).map(x=>x.t)));

  function show(){
    const {tb,book}=sources(),J=join(ready().map(f=>f.pays)),W=[...new Set([...J.rows.map(p=>p.who),...Object.keys(KNOWN).filter(w=>accOf(w).size||depOf(w).size),...st.extra])];
    const ys=[...new Set([...J.rows.map(p=>p.y),tb&&tb.year,...(book?Object.keys(book.years).map(Number):[])])].filter(Boolean).sort((a,b)=>a-b);
    if(!ys.includes(st.year)){const n=y=>J.rows.filter(p=>p.y===y).length;st.year=ys.slice().sort((a,b)=>n(b)-n(a)||b-a)[0]||''}
    $('#gy').innerHTML=ys.map(y=>`<option${y===st.year?' selected':''}>${y}</option>`).join('');
    const y=st.year,open=new Set([...el.querySelectorAll('#gout details[open]')].map(d=>d.dataset.k)),top=[];st.who=W;
    if(J.dup)top.push(many(J.dup,'תשלום אחד הופיע ביותר מקובץ אחד, ונספר','# תשלומים הופיעו ביותר מקובץ אחד, ונספרו')+' פעם אחת.');
    const shareA=new Map(),shareD=new Map();W.forEach(w=>{accOf(w).forEach(a=>shareA.set(a.name,(shareA.get(a.name)||0)+1));depOf(w).forEach(t=>shareD.set(t,(shareD.get(t)||0)+1))});
    [...shareA].concat([...shareD]).filter(x=>x[1]>1).forEach(x=>top.push(`„${x[0]||'ללא תיאור'}” מסומן אצל יותר מגוף אחד, ולכן נספר פעמיים.`));
    if(tb&&!tb.year)top.push('שנת הדוח לא מופיעה במאזן הבוחן. בדקו שזו השנה הנכונה.');
    if(!W.length){$('#gout').innerHTML=tb||book?'<p class="note">לא זוהו הכנסות של משרדים אחרים. אפשר לבחור פירוט תשלומים או להוסיף גוף, ואז לסמן את החשבונות וההפקדות שלו.</p>':'';return}
    $('#gout').innerHTML=list(top)+W.map((w,wi)=>{
      const P=J.rows.filter(p=>p.who===w),inY=P.filter(p=>p.y===y),has=inY.length>0,total=r2(inY.reduce((s,p)=>s+p.sum,0)),L=[],N=[];
      const okTb=tb&&(!tb.year||tb.year===y),A=okTb?[...accOf(w)]:[],tv=A.length?r2(-A.reduce((s,a)=>s+a.net,0)):null;
      const D=depOf(w),C=book?st.names.filter(x=>D.has(x.t)).flatMap(x=>x.rows):[],cy=C.filter(r=>+r.date.slice(0,4)===y),bv=book&&D.size?r2(cy.reduce((s,r)=>s+r.net,0)):null;
      /* without a payment file the trial balance is what the bank is compared with */
      const base=has?total:tv,line=(n,v,src,is)=>L.push(`<tr class="${!is&&base!=null&&v!=null&&Math.abs(v-base)>1?'ch':''}"><td>${n}</td><td class="n">${v==null?'—':ils(v)}</td><td class="n">${!is&&base!=null&&v!=null?ils(r2(v-base)):'—'}</td><td>${esc(src)}</td></tr>`);
      if(P.length)line('פירוט התשלומים',has?total:null,has?many(inY.length,'תשלום אחד בשנה','# תשלומים בשנה'):`אין תשלומים בשנת ${y}`,true);
      if(tb)line('מאזן בוחן',tv,!okTb?`המאזן הוא של שנת ${tb.year}`:A.length?A.map(a=>a.name).join(', '):'סמנו למטה את החשבונות של הגוף',!has);
      if(book)line('הפקדות בבנק',bv,D.size?many(cy.length,'הפקדה אחת בשנה','# הפקדות בשנה'):'סמנו למטה את ההפקדות של הגוף');
      if(!tb&&!book)N.push('להשוואה, בחרו מאזן בוחן או תנועות בנק בחלק שמעל.');
      if(has&&tv!=null&&Math.abs(tv-total)>1){const g=r2(tv-total),one=P.find(p=>Math.abs(Math.abs(g)-Math.abs(p.sum))<=1);
        N.push(one?`ההפרש מהמאזן שווה לתשלום מ-${when(one)}. בדקו אם הוא נרשם במאזן, ובאיזו שנה.`:'המאזן יכול לכלול הכנסה שנרשמה לפני שהתקבלה, או סכום שהגוף עוד לא שילם. בדקו את כרטיס החשבון.')}
      const F=facts(P,y);F.slice(0,MAXNOTE).forEach(f=>N.push(f.k==='twice'?`תשלום מ-${when(f.p)} בסך ${ils(f.p.sum)} מופיע ${f.n} פעמים באותו קובץ, באותם פרטים. בדקו שזו לא כפילות.`:f.k==='minus'?`סכום במינוס מ-${when(f.p)}: ${ils(f.p.sum)}. כנראה קיזוז או החזר.`:`אין תשלום בחודשים: ${f.months.join(', ')}. בדקו אם זה צפוי.`));if(F.length>MAXNOTE)N.push(`ועוד ${F.length-MAXNOTE} הערות דומות.`);
      let pay='';
      if(book&&P.length){const M=match(P,C),R=M.list.filter(o=>o.p.y===y),rest=M.rest.filter(r=>+r.date.slice(0,4)===y),out=byAmount(st.names.filter(x=>!D.has(x.t)).flatMap(x=>x.rows.map(r=>({net:r.net,r,t:x.t}))));
        if(R.length)pay=table([['מועד'],['תיאור'],['סכום',1],['בבנק']],R.map(o=>{const p=o.p;let b;
          if(o.ok&&o.how==='one')b=esc(dmy(o.hits[0].date));else if(o.ok)b='יחד עם שאר החודש: '+o.hits.map(r=>esc(`${dmy(r.date)} ${ils(r.net)}`)).join(', ');
          else if(p.sum<0)b='סכום במינוס, לא צפויה הפקדה';else{const s=out(p.sum).find(x=>near(p,x.r)>=0&&Math.abs(x.r.net-p.sum)<=1);b='לא נמצאה הפקדה בסכום הזה'+(s?`. יש הפקדה בסכום זהה שלא סומנה: ${esc(dmy(s.r.date))}, ${esc(s.t)}`:'')}
          return `<tr class="${o.ok||p.sum<0?'':'ch'}"><td>${esc(when(p))}</td><td>${esc(p.text||p.ref||'')}</td><td class="n">${ils(p.sum)}</td><td>${b}</td></tr>`}));
        if(rest.length)N.push(`הפקדות של הגוף שאין להן תשלום בפירוט: ${rest.slice(0,12).map(r=>`${dmy(r.date)} ${ils(r.net)}`).join(', ')}${rest.length>12?` ועוד ${rest.length-12}`:''}.`)}
      const box=(k,i,on,t)=>`<label class="ok"><input type="checkbox" data-g${k}="${wi}" data-i="${i}"${on?' checked':''}> ${t}</label>`,det=(k,t,b)=>`<details data-k="${esc(k+w)}"${open.has(k+w)?' open':''}><summary>${t}</summary>${b}</details>`;
      return `<h3>${esc(name(w))}</h3>`+table([['מקור'],['סכום',1],['הפרש',1],['פירוט']],L)+list(N)+pay
        +(okTb&&st.accs.length?det('a',`חשבונות במאזן של ${esc(name(w))} (${accOf(w).size})`,st.accs.map((a,i)=>box('a',i,accOf(w).has(a),`${esc(a.name)} · ${ils(r2(-a.net))}`)).join('')):'')
        +(st.names.length?det('b',`הפקדות בבנק של ${esc(name(w))} (${D.size})`,st.names.map((x,i)=>box('b',i,D.has(x.t),`${esc(x.t)} · ${ils(x.sum)}`)).join('')):'')}).join('')}
  const draw=()=>{files();show()};

  $('#gf').onchange=async e=>{const fs=[...e.target.files],id=++st.load;e.target.value='';if(!fs.length)return;say('קורא את הקובץ…');const bad=[],add=[];
    for(const f of fs){try{const S=(await readBook(f)).filter(s=>s.rows.some(r=>r.filter(c=>flat(c)).length>1));if(!S.length){bad.push(`${f.name}: אין בקובץ טבלה`);continue}
        const G=S.map(s=>({s,g:guess(s.rows)})),b=G.filter(x=>x.g.at>=0).sort((a,b)=>b.s.rows.length-a.s.rows.length)[0]||G.sort((a,b)=>b.s.rows.length-a.s.rows.length)[0];
        const head=[f.name.replace(/\.\w+$/,''),b.s.name,...b.s.rows.slice(0,Math.max(0,b.g.at)).flat()].map(who).find(k=>KNOWN[k])||'';
        const o={name:f.name,rows:b.s.rows,sheet:b.s.name||'',more:S.length-1,at:b.g.at,map:b.g.map.slice(),why:b.g.why,ok:!b.g.why,who:head,pays:[],need:false};if(o.ok){read(o);if(o.n+o.moe>MAXPAY){bad.push(`${f.name}: יש בקובץ יותר מ-${MAXPAY} תשלומים. שמרו קובץ רק עם התשלומים של השנה.`);continue}if(!o.n&&!o.moe){o.ok=false;o.why='לא נמצאו תשלומים בעמודות שזוהו. סמנו מעל כל עמודה מה יש בה.'}}add.push(o)}
      catch(er){bad.push(`${f.name}: ${er&&er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.'}`)}}
    if(id!==st.load||!el.isConnected)return;add.forEach(o=>{const i=st.files.findIndex(x=>x.name===o.name);if(i>=0)st.files[i]=o;else st.files.push(o)});
    say((add.length?add.some(o=>!o.ok||o.need)?'צריך להשלים פרטים בקובץ שמסומן למטה.':'הקובץ נקלט.':'')+(bad.length?' '+bad.join(' '):''));draw()};
  $('#gy').onchange=e=>{st.year=+e.target.value;show()};
  $('#gadd').onclick=()=>{const w=who($('#gn').value);if(!w){say('כתבו את שם הגוף.');return}if(w==='moe'){say('משרד החינוך נבדק בחלק שמעל.');return}if(!st.extra.includes(w))st.extra.push(w);$('#gn').value='';say(`${name(w)}: סמנו למטה את החשבונות ואת ההפקדות.`);show();if(!$('#gout h3'))say('בחרו קודם מאזן בוחן או תנועות בנק בחלק שמעל.')};
  el.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
    if(b.dataset.gd!=null){st.files.splice(+b.dataset.gd,1);say('הקובץ הוסר.');draw()}
    else if(b.dataset.gk!=null){const f=st.files[+b.dataset.gk],map=[...el.querySelectorAll(`[data-gc="${b.dataset.gk}"]`)].map(s=>s.value),n=k=>map.filter(x=>x===k).length;
      if(COLUMNS.some(c=>c[0]&&n(c[0])>1)){say('סימנתם את אותו סוג בשתי עמודות.');return}if(!n('amount')||!n('date')&&!n('month')){say('צריך לסמן סכום, ובנוסף תאריך או חודש.');return}
      f.map=map;read(f);if(f.n+f.moe>MAXPAY){f.pays=[];f.ok=false;f.why=`יש בקובץ יותר מ-${MAXPAY} תשלומים. שמרו קובץ רק עם התשלומים של השנה.`;say(f.why);draw();return}f.ok=f.n>0||f.moe>0;if(!f.ok)f.why='לא נמצאו תשלומים בעמודות שסימנתם.';say(f.ok?f.need?'העמודות נקלטו. בחרו מי משלם.':'העמודות נקלטו.':f.why);draw()}});
  el.addEventListener('change',e=>{const t=e.target,d=t.dataset;
    if(d.gw!=null){const f=st.files[+d.gw];f.other=t.value==='x';f.who=f.other?'':t.value;if(f.ok)read(f);draw();const x=$(`[data-gx="${d.gw}"]`)||$(`[data-gw="${d.gw}"]`);if(x)x.focus()}
    else if(d.gx!=null){const f=st.files[+d.gx],w=who(t.value);if(w==='moe'){say('משרד החינוך נבדק בחלק שמעל.');return}f.who=w;f.other=!KNOWN[w];if(f.ok)read(f);draw()}
    else if(d.ga!=null||d.gb!=null){const a=d.ga!=null,w=st.who[+(a?d.ga:d.gb)],s=a?accOf(w):depOf(w),v=a?st.accs[+d.i]:st.names[+d.i].t;t.checked?s.add(v):s.delete(v);const k=a?'ga':'gb';show();
      const x=$(`[data-${k}="${st.who.indexOf(w)}"][data-i="${d.i}"]`);if(x)x.focus()}});
  return{refresh:show}}
window.MosditMinistries={mount,guess,pays,join,match,facts};
})();
