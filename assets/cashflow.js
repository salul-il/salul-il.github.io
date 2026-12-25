/* cashflow.js: the balance of the bank accounts, what is expected to come in and go out, and an estimate of the
   balance at the end of the month and of the year.
   Bank files are read by BankBook. Movements, balances and expected amounts are kept in this browser only
   (LocalFiles note 'cash'), because descriptions may hold names; nothing is sent to the server.
   Nothing is expected on its own: a recurring amount found in the bank files is only suggested. */
(function(){
"use strict";
const KINDS={moe:['in','תקציב משרד החינוך'],parents:['in','תשלומי הורים'],inc:['in','הכנסות שונות'],salary:['out','שכר'],supp:['out','ספקים'],loan:['out','החזר הלוואות'],exp:['out','הוצאות שונות']};
const ENDS={school:'סוף שנת הלימודים (31 באוגוסט)',cal:'סוף השנה האזרחית (31 בדצמבר)',y12:'שנה קדימה'};
const fresh=()=>({accounts:[],plan:[],commits:[],end:'school',parents:false,rate:'100',supp:false,suppDay:'10'});
let D=null,unsure=false,sug=null,tab='fc';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8),r2=n=>Math.round(n*100)/100;
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const at=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const eom=mo=>{const [y,m]=mo.split('-').map(Number);return iso(new Date(y,m,0))};
const next=mo=>{const [y,m]=mo.split('-').map(Number);return iso(new Date(y,m,1)).slice(0,7)};
const dmy=d=>d?d.split('-').reverse().join('/'):'';
const isDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&iso(at(v))===v;
/* "-1,234.5" -> number, or NaN */
const money=v=>{const s=MosditExport.typed(v);return /^-?\d+(\.\d+)?$|^-?\.\d+$/.test(s)?r2(+s):NaN};

/* ---------- accounts ---------- */
/* the balance of an account: from its files, or the one typed by the user when it is newer or the files have none */
function balance(a){
  const R=a.rows||[],last=R.reduce((x,r)=>r.date>x?r.date:x,''),f=R.length?BankBook.follow(R,null):null,m=a.manual;
  if(m&&(!f||f.close==null||m.date>=last))return{bal:r2(m.bal+R.filter(r=>r.date>m.date).reduce((s,r)=>s+r.net,0)),date:m.date>last?m.date:last,typed:true};
  return f&&f.close!=null?{bal:f.close,date:last,typed:false}:null}
/* all accounts together. The estimate starts from the newest date; an older balance is taken as it is, and reported */
function position(accounts){
  const L=accounts.map(a=>({a,b:balance(a)})),on=L.filter(x=>x.b);if(!on.length)return null;
  const date=on.reduce((x,o)=>o.b.date>x?o.b.date:x,'');
  return{bal:r2(on.reduce((s,o)=>s+o.b.bal,0)),date,line:r2(on.reduce((s,o)=>s+(o.a.line||0),0)),old:on.filter(o=>o.b.date<date),none:L.filter(x=>!x.b).map(x=>x.a)}}
/* a file of a different account: on days that appear in both, the movements of one are not part of the other */
function foreign(a,b){
  const by=l=>{const m={};l.forEach(r=>(m[r.date]=m[r.date]||[]).push(r.net));return m},A=by(a),B=by(b);let same=0,bad=0;
  for(const d in B)if(A[d]){const [s,l]=A[d].length<B[d].length?[A[d],B[d].slice()]:[B[d],A[d].slice()];
    s.every(n=>{const i=l.indexOf(n);if(i<0)return false;l.splice(i,1);return true})?same++:bad++}
  return bad>same}

/* ---------- recurring movements in the files ---------- */
/* full months only. Suggested when it appears in each of the last three; the amount is their average */
function recurring(rows){
  if(!rows.length)return{months:[],list:[]};
  const ds=rows.map(r=>r.date).sort(),first=ds[0],last=ds[ds.length-1];let months=[];
  for(let mo=first.slice(0,7);mo<=last.slice(0,7);mo=next(mo))if((mo>first.slice(0,7)||+first.slice(8)<=7)&&(mo<last.slice(0,7)||+last.slice(8)>=28))months.push(mo);
  months=months.slice(-3);if(months.length<3)return{months,list:[]};
  const G={};rows.forEach(r=>{const i=months.indexOf(r.date.slice(0,7));if(i<0)return;const name=BankBook.plain(r.text),k=(r.net>0?'+':'-')+name,g=G[k]=G[k]||{key:k,dir:r.net>0?'in':'out',name,by:[0,0,0],days:[]};g.by[i]+=Math.abs(r.net);g.days.push(+r.date.slice(8))});
  const kind=g=>g.dir==='in'?/חינוך/.test(g.name)?'moe':'inc':/משכור|שכר(?! ?דיר)/.test(g.name)?'salary':/הלו+א/.test(g.name)?'loan':'exp';
  return{months,list:Object.values(G).filter(g=>g.by.every(x=>x>0)).map(g=>({key:g.key,dir:g.dir,kind:kind(g),name:g.name,amount:r2(g.by.reduce((s,x)=>s+x,0)/3),min:r2(Math.min(...g.by)),max:r2(Math.max(...g.by)),day:g.days.sort((a,b)=>a-b)[g.days.length>>1]})).sort((a,b)=>b.amount-a.amount)}}
/* the average of the last three months in the Mitar files. Null when there are fewer */
function fromMitar(rows){
  const by={};rows.forEach(r=>{if(r.cy&&r.cm){const k=r.cy+'-'+String(r.cm).padStart(2,'0');by[k]=(by[k]||0)+r.exec}});
  const ms=Object.keys(by).sort().slice(-3);if(ms.length<3||next(ms[0])!==ms[1]||next(ms[1])!==ms[2])return null;
  const v=ms.map(k=>by[k]),amount=r2(v.reduce((s,x)=>s+x,0)/3);
  return amount>0?{key:'mitar',dir:'in',kind:'moe',name:'משרד החינוך, לפי מיתר',amount,min:r2(Math.min(...v)),max:r2(Math.max(...v)),day:28,months:ms}:null}

/* ---------- the estimate ---------- */
/* dates of an expected line after one date and up to another. A day that a month does not have becomes its last day */
const apart=(a,b)=>(+b.slice(0,4)-+a.slice(0,4))*12+ +b.slice(5,7)-+a.slice(5,7); // months
/* step: every how many months, counted from l.from */
function dates(l,after,end){
  if(l.freq==='o')return l.date>after&&l.date<=end?[l.date]:[];
  const out=[];for(let mo=after.slice(0,7);mo<=end.slice(0,7);mo=next(mo)){if(l.from&&mo<l.from||l.to&&mo>l.to||l.step>1&&apart(l.from,mo)%l.step)continue;
    const e=eom(mo),d=Math.min(l.day,+e.slice(8)),x=mo+'-'+String(d).padStart(2,'0');if(x>after&&x<=end)out.push(x)}
  return out}
const events=(plan,after,end)=>plan.flatMap(l=>dates(l,after,end).map(date=>({date,net:l.dir==='in'?l.amount:-l.amount,kind:l.kind})));
/* evs: [{date,net,kind}]. On the same day money goes out before it comes in, so the lowest point is the careful one */
function run(bal,date,evs,end){
  const E=evs.filter(e=>e.date>date&&e.date<=end).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:a.net-b.net),months=[],kinds={},by=new Map();let b=bal,low={bal,date};
  E.forEach(e=>{const k=e.date.slice(0,7);if(!by.has(k))by.set(k,[]);by.get(k).push(e)});
  for(let mo=date.slice(0,7);mo<=end.slice(0,7);mo=next(mo)){const m={mo,open:b,in:0,out:0,low:b};
    (by.get(mo)||[]).forEach(e=>{b=r2(b+e.net);if(e.net>0)m.in=r2(m.in+e.net);else m.out=r2(m.out-e.net);kinds[e.kind]=r2((kinds[e.kind]||0)+Math.abs(e.net));if(b<m.low)m.low=b;if(b<low.bal)low={bal:b,date:e.date}});
    m.close=b;months.push(m)}
  return{months,close:b,low,kinds}}
const endOf=(k,today)=>{const y=+today.slice(0,4);return k==='cal'?y+'-12-31':k==='y12'?eom(iso(new Date(y+1,+today.slice(5,7)-1,1)).slice(0,7)):(today>y+'-08-31'?y+1:y)+'-08-31'};

/* everything expected after the date of the balance: the typed lines, and the two other screens when the user chose to include them.
   par: MosditParents.expected, pay: MosditPayments.byMonth(the date of the balance), without what already left the bank.
   past: what is still open there, but its day is not after the balance, so it is not in the estimate and the screen says so */
function expected(data,P,far,par,pay){
  const n=v=>parseFloat(MosditExport.typed(v))||0,rate=Math.min(100,Math.max(0,n(data.rate))),day=Math.min(31,Math.max(1,Math.floor(n(data.suppDay))||1)),evs=events(data.plan,P.date,far);
  const past={par:0,supp:0};
  if(data.parents&&par)par.list.forEach(e=>{if(e.date<=P.date)past.par+=e.ag;evs.push({date:e.date,net:r2(e.ag*rate/1e4),kind:'parents'})});
  if(data.supp)Object.entries(pay).filter(([,ag])=>ag).forEach(([mo,ag])=>{if(mo+'-'+String(Math.min(day,+eom(mo).slice(8))).padStart(2,'0')<=P.date)past.supp+=ag;dates({day,from:mo,to:mo},P.date,far).forEach(date=>evs.push({date,net:-ag/100,kind:'supp'}))});
  return{evs,rate,day,past}}
const ageOf=(date,now)=>Math.round((at(now)-at(date))/864e5);
/* what came in and went out in one month, from the bank files. part: an account whose files do not cover the whole month */
function moved(accounts,mo){
  const o={in:0,out:0,n:0,part:false};
  accounts.forEach(a=>{const R=a.rows||[];if(!R.length)return;const ds=R.map(r=>r.date).sort();
    if(ds[0].slice(0,7)===mo&&+ds[0].slice(8)>7||ds[0].slice(0,7)>mo||ds[ds.length-1]<mo+'-28')o.part=true;
    R.forEach(r=>{if(r.date.slice(0,7)!==mo)return;o.n++;if(r.net>0)o.in=r2(o.in+r.net);else o.out=r2(o.out-r.net)})});
  if(accounts.some(a=>!(a.rows||[]).length))o.part=true;return o}
/* The accounts and the expected lines of the body chosen in the top bar. The choices of the estimate are the same for all */
const view=(d,mine=MosditScope.mine)=>({...d,accounts:d.accounts.filter(mine),plan:d.plan.filter(mine),commits:MosditCommit.load(d.commits).filter(mine)});
/* the payments are one list of one body */
const payOf=(all,left)=>{const P=window.MosditPayments;return P&&(all||MosditScope.mine(P.owner().x))?P.byMonth(left):{}};
/* scoped: only the chosen body, unless no account was assigned to any body yet (all: true). For the dashboard card and the monthly report (mo: its month): the known balance and the estimate for the end of this month, by the same rules as the screen.
   What is read here is not kept in memory, so it cannot later write over a newer copy. Null after sign-out */
async function summary(mo,scoped){
  const g=gen,L=window.LocalFiles,id=await Backend.uid();
  const kept=!unsure&&D||Object.assign(fresh(),(L&&L.available()?await L.getNote(id,'cash'):null)||{});if(g!==gen)return null;
  const all=!scoped||!MosditScope.split()||!kept.accounts.some(MosditScope.bodyOf),data=all?kept:view(kept);
  const list=data.accounts.map(a=>{const b=balance(a);return{name:a.name,bal:b&&b.bal,date:b&&b.date,typed:!!(b&&b.typed),mv:mo?moved([a],mo):null}});
  const P=position(data.accounts),now=iso(new Date());if(!P)return{accounts:data.accounts.length,P:null,all,list};
  const par=data.parents?MosditParents.expected((await MosditParents.data(id)).filter(s=>all||MosditScope.mine(s)),now):null;if(g!==gen)return null;
  const pay=payOf(all,P.date),me=eom(now.slice(0,7)),M=run(P.bal,P.date,expected(data,P,me,par,pay).evs,me);
  return{accounts:data.accounts.length,all,P,mv:mo?moved(data.accounts,mo):null,age:ageOf(P.date,now),end:me,close:M.close,low:M.low,planned:data.plan.length>0||!!data.parents||!!data.supp,
    outs:data.plan.some(l=>l.dir==='out')||data.supp&&Object.keys(pay).length>0,noSupp:!!data.supp&&!Object.keys(pay).length,list}}

/* ---------- screen ---------- */
const TABS=[['fc','תחזית'],['bank','חשבונות ודפי בנק'],['plan','צפוי להיכנס ולצאת'],['com','התחייבויות']];
let gen=0;
async function cash(m,t,H){
  const {toast,topicHead}=H,L=window.LocalFiles;let id=null,timer=0;
  m.innerHTML=topicHead(t)+'<div id="c0"><p class="note">טוען…</p></div>';
  let parents=null;const g=gen; // signed out meanwhile: what was read is dropped
  try{id=await Backend.uid();if(g!==gen)return;if(!D||unsure){const d=L&&L.available()?await L.getNote(id,'cash'):null;if(g!==gen)return;if(!D||unsure&&d)D=Object.assign(fresh(),d||{});unsure=false;D.plan=D.plan.filter(l=>l&&Object.hasOwn(KINDS,l.kind));D.commits=MosditCommit.load(D.commits)}else if(L)await L.again(id,'cash');parents=(await MosditParents.data(id)).filter(MosditScope.mine);if(!L||!L.available())id=null}catch(e){if(g!==gen)return;unsure=unsure||!D;D=D||fresh();id=null}
  if(g!==gen||!m.isConnected)return;
  const keep=D;
  board(m.querySelector('#c0'),{keep,parents,pay:left=>payOf(!MosditScope.split(),left),alive:()=>D===keep,store:()=>{clearTimeout(timer);timer=setTimeout(()=>{if(id&&D===keep)L.setNote(id,'cash',keep).catch(()=>toast('השמירה בדפדפן נכשלה, והשינוי האחרון לא נשמר. ייתכן שאין מספיק מקום במכשיר'))},300)},
    where:id?'נשמר רק בדפדפן הזה במכשיר הזה, ולא נשלח לשרת.':L.off()},H)}
/* The screen itself, in m. Also for what an institution shares (org-work.js). X: keep everything there is, parents and pay(left) what the
   two other screens expect (or nothing), store() after a change, alive(): keep was not replaced while a file was read, where: the
   line about where it is kept, org: the name of the institution */
function board(m,X,H){
  const {esc,ils,toast}=H,{keep,parents,store,alive,where}=X,MosditScope=X.org?window.MosditScope.none(X.org):window.MosditScope,data=view(keep,MosditScope.mine);let edit=null;sug=null; // the suggestions are of the body that was chosen before
  m.innerHTML=`<div class="seg btabs" role="group" aria-label="חלקי המסך">${TABS.map(([k,n])=>`<button type="button" data-ct="${k}">${esc(n)}</button>`).join('')}</div><div id="cb"></div>`;MosditCommit.leave();
  const go=k=>{tab=k;m.querySelectorAll('[data-ct]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.ct===k));const o=m.querySelector('#cb'),b=o.cloneNode(false);o.replaceWith(b);({fc,bank,plan,com})[k](b)};
  /* the question before a deletion is asked by app.js (data-ask) */
  const drop=(b,fn)=>{b.onclick=()=>{fn();store();go(tab)}};
  /* data holds what is shown, keep holds everything. An item is added to both and taken out of both */
  const put=(k,x)=>{Object.assign(x,MosditScope.mark());data[k].push(x);keep[k].push(x)},cut=(k,x)=>{for(const l of [data[k],keep[k]]){const i=l.indexOf(x);if(i>=0)l.splice(i,1)}};
  const again=()=>{sug=null;edit=null;Object.assign(data,view(keep,MosditScope.mine));store();go(tab)};
  const today=()=>iso(new Date()),files=X.org?[]:H.items('docs'); // the documents screen is of the user, not of the institution

  /* rent, contracts, insurance and loans, with their renewal dates */
  const com=b=>MosditCommit.tab(b,{scope:MosditScope,files,data,keep,put,cut,again,store,go,into:X.org?{name:X.org}:null,H,today:today(),where,money,dmy,uid});

  /* ---- estimate ---- */
  function fc(b){const $=s=>b.querySelector(s),P=position(data.accounts),now=today();
    const pay=X.pay(P&&P.date),hasPay=Object.keys(pay).length>0,sum=o=>Object.values(o).reduce((s,x)=>s+x,0),gone=sum(X.pay())-sum(pay),par=parents?MosditParents.expected(parents,now):null;
    b.innerHTML=!P?`<div class="empty">כדי לראות תחזית צריך יתרה של חשבון אחד לפחות. <button class="btn g" type="button" id="cgo">להוספת חשבון</button></div>`:
     `<div class="calc"><div class="panel"><div class="fl"><label class="f">תחזית עד<select id="cend">${Object.entries(ENDS).map(([k,n])=>`<option value="${k}" ${k===data.end?'selected':''}>${n}</option>`).join('')}</select></label></div>
       ${par&&(par.list.length||par.late)?`<label class="check sec"><input type="checkbox" id="cpar" ${data.parents?'checked':''}> לכלול תשלומי הורים שעוד לא הגיע מועדם, לפי מסך „תשלומי הורים”</label><label class="f">כמה מהם צפוי להיכנס בפועל (%)<input id="crate" inputmode="decimal" dir="ltr" maxlength="5" value="${esc(data.rate)}"></label><p class="note">${par.rate==null?'':`עד היום שולמו ${H.nf0.format(par.rate)}% ממה שהגיע מועדו. `}${par.late?`באיחור: ${ils(par.late/100)}, לא נכלל בתחזית.`:''}</p>`:''}
       ${hasPay||data.supp?`<label class="check sec"><input type="checkbox" id="csup" ${data.supp?'checked':''}> לכלול תשלומים לספקים ולמוטבים, לפי מסך „תשלומים וקובץ מס״ב”</label><label class="f">יום התשלום בחודש<input id="csday" inputmode="numeric" dir="ltr" maxlength="2" value="${esc(data.suppDay)}"></label><p class="note">${hasPay?`טעונים עכשיו ${Object.keys(pay).length} חודשים.`:'אין עכשיו תשלומים טעונים. התשלומים לא נשמרים בדפדפן, ולכן צריך לפתוח קודם את הקובץ המוצפן במסך התשלומים.'}</p>`:''}
       <h2 class="sec">ההנחות של התחזית</h2><ul class="vlist" id="cas"></ul></div>
      <div class="res"><div class="lab">אומדן יתרה ב-<span id="ced"></span></div><div class="big" id="cbig"></div><dl id="cdl"></dl><div class="note">אומדן בלבד. הוא נכון רק כמו ההנחות שלו, ולא מחליף בדיקה מול הבנק.</div></div></div>
      <div class="sec"><h2>לפי חודש</h2><div class="scroll"><table><thead><tr><th>חודש</th><th class="n">יתרת פתיחה</th><th class="n">צפוי להיכנס</th><th class="n">צפוי לצאת</th><th class="n">יתרה בסוף החודש</th><th class="n">היתרה הנמוכה בחודש</th></tr></thead><tbody id="cmt"></tbody></table></div><p class="note">שורה בצהוב: היתרה יורדת מתחת למסגרת האשראי שהוזנה (או מתחת לאפס, אם לא הוזנה מסגרת).</p></div>
      <div class="sec"><h2>לפי סוג, עד סוף התקופה</h2><div class="scroll"><table><thead><tr><th>סוג</th><th class="n">צפוי להיכנס</th><th class="n">צפוי לצאת</th></tr></thead><tbody id="ckt"></tbody><tfoot id="ckf"></tfoot></table></div></div>`;
    if(!P){$('#cgo').onclick=()=>go('bank');return}
    const calc=()=>{
      const end=endOf(data.end,now),me=eom(now.slice(0,7)),far=end>me?end:me,{evs,rate,day,past}=expected(data,P,far,par,pay);
      const Y=run(P.bal,P.date,evs,end),M=run(P.bal,P.date,evs,me),floor=-P.line,mi=k=>r2(M.months.reduce((s,x)=>s+x[k],0));
      $('#ced').textContent=dmy(end);$('#cbig').textContent=ils(Y.close);
      $('#cdl').innerHTML=`<dt>יתרה ידועה, ${dmy(P.date)}</dt><dd>${ils(P.bal)}</dd><dt>צפוי להיכנס עד סוף החודש</dt><dd>${ils(mi('in'))}</dd><dt>צפוי לצאת עד סוף החודש</dt><dd>${ils(mi('out'))}</dd><dt>אומדן לסוף החודש, ${dmy(me)}</dt><dd>${ils(M.close)}</dd><dt>היתרה הנמוכה ביותר, ${dmy(Y.low.date)}</dt><dd>${ils(Y.low.bal)}</dd>${P.line?`<dt>מסגרת אשראי</dt><dd>${ils(P.line)}</dd>`:''}`;
      $('#cmt').innerHTML=Y.months.map(x=>`<tr class="${x.low<floor?'ch':''}"><td>${esc(at(x.mo+'-01').toLocaleDateString('he-IL',{month:'long',year:'numeric'}))}</td><td class="n">${ils(x.open)}</td><td class="n">${ils(x.in)}</td><td class="n">${ils(x.out)}</td><td class="n">${ils(x.close)}</td><td class="n">${ils(x.low)}</td></tr>`).join('');
      const K=Object.keys(KINDS).filter(k=>Y.kinds[k]),sum=d=>r2(K.filter(k=>KINDS[k][0]===d).reduce((s,k)=>s+Y.kinds[k],0));
      $('#ckt').innerHTML=K.map(k=>`<tr><td>${KINDS[k][1]}</td><td class="n">${KINDS[k][0]==='in'?ils(Y.kinds[k]):''}</td><td class="n">${KINDS[k][0]==='out'?ils(Y.kinds[k]):''}</td></tr>`).join('')||'<tr><td colspan="3" class="note">עוד לא הוזן מה צפוי להיכנס ולצאת.</td></tr>';
      $('#ckf').innerHTML=K.length?`<tr><td>סה״כ</td><td class="n">${ils(sum('in'))}</td><td class="n">${ils(sum('out'))}</td></tr>`:'';
      const A=[`נקודת הפתיחה: ${ils(P.bal)} ב-${dmy(P.date)}. נספר רק מה שמועדו אחרי התאריך הזה, ומניחים שמה שמועדו באותו יום או לפניו כבר עבר בבנק.`],age=ageOf(P.date,now);
      if(age>7)A.push(`היתרה בת ${age} ימים. כדאי להעלות דף בנק חדש.`);
      P.old.forEach(o=>A.push(`היתרה של „${o.a.name}” היא מ-${dmy(o.b.date)}, ישנה יותר. תנועות שהיו בו מאז לא נכללות.`));
      if(P.none.length)A.push(`לא נכללו, כי אין להם יתרה: ${P.none.map(a=>a.name).join(', ')}.`);
      const mon=data.plan.filter(l=>l.freq==='m').length;if(data.plan.length)A.push(`${data.plan.length} שורות צפויות, מהן ${mon} קבועות שחוזרות באותו סכום, בלי התייקרות.`);
      const stop=data.plan.filter(l=>String(l.src).startsWith('c:')&&l.to&&l.to<end.slice(0,7)).length;if(stop)A.push(`${stop===1?'התחייבות אחת מסתיימת':stop+' התחייבויות מסתיימות'} לפני סוף התקופה, והתשלום לא נספר אחרי הסיום. אם היא תתחדש, מעדכנים אותה במרשם.`);
      if(!data.plan.some(l=>l.dir==='out')&&!data.supp)A.push('לא הוזנה אף הוצאה צפויה, ולכן היתרה בתחזית גבוהה מדי.');
      if(!data.plan.some(l=>l.kind==='moe'))A.push('לא הוזן תקציב צפוי ממשרד החינוך.');
      if(data.plan.filter(l=>l.kind==='moe'&&l.freq==='m').length>1)A.push('יש יותר משורה חודשית אחת של משרד החינוך. בדקו שאותו כסף לא נספר פעמיים.');
      if(data.parents&&par){A.push(`תשלומי הורים: ${rate}% ממה שעוד לא הגיע מועדו, לפי מועדי התשלום. חוב שבאיחור לא נספר.${past.par?` גם ${ils(past.par/100)} שמועדם היום ועוד לא נרשמו כתשלום לא נספרו, כי היתרה כבר מהיום.`:''}`);if(data.plan.some(l=>l.kind==='parents'))A.push('תשלומי הורים נספרים גם מהמסך שלהם וגם בשורה ידנית. בדקו שלא פעמיים.')}
      if(data.supp){A.push(`תשלומים לספקים לפי מסך התשלומים, ב-${day} בכל חודש.${gone?` תשלומים בסך ${ils(gone/100)} סומנו שכבר יצאו מהבנק, ולא נספרים שוב.`:''}${past.supp?` תשלומים בסך ${ils(past.supp/100)}, שיום התשלום שלהם עבר ועוד לא סומנו שיצאו, לא נספרו. אם הם עוד לא יצאו, היתרה בפועל תהיה נמוכה יותר.`:''}`);if(data.plan.some(l=>l.kind==='supp'||String(l.src).startsWith('c:')))A.push('ספקים או התחייבויות נספרים גם מהמסך שלהם וגם בשורה ידנית. בדקו שלא פעמיים.')}
      A.push('פעילויות ממסך „תקציב שנתי ופעילויות” לא נכללות לבד, כי אין להן תאריך.');
      A.push('ביום שבו כסף גם נכנס וגם יוצא, מניחים שהוא יוצא קודם.');
      $('#cas').innerHTML=A.map(x=>`<li>${esc(x)}</li>`).join('')};
    const on=(s,k,f)=>{const e=$(s);if(e)e.oninput=()=>{data[k]=keep[k]=f(e);store();calc()}};
    on('#cend','end',e=>e.value);on('#cpar','parents',e=>e.checked);on('#crate','rate',e=>e.value);on('#csup','supp',e=>e.checked);on('#csday','suppDay',e=>e.value);calc()}

  /* ---- accounts ---- */
  function bank(b){const $=s=>b.querySelector(s);
    b.innerHTML=`<form class="panel" id="ca" novalidate><h2>חשבון חדש</h2><div class="fl"><label class="f">שם לחשבון, למשל „עו״ש ראשי”<input id="can" maxlength="60"></label><button class="btn" type="submit" style="align-self:end">הוספה</button></div><p class="note">אין צורך במספר החשבון. ${where} ${X.org?'מדף בנק נשמרת בשרת רק היתרה: התנועות עצמן נשארות בזיכרון הדף, משמשות להצעות, ונעלמות כשיוצאים מהאתר.':'ניקוי נתוני הגלישה מוחק את הנתונים.'}</p></form>${MosditScope.loose(keep.accounts.map(x=>({x,name:x.name})),['חשבון אחד','חשבונות'])}
     ${data.accounts.map((a,i)=>{const x=balance(a),R=a.rows||[],f=R.length?BankBook.follow(R,null):null,ds=R.map(r=>r.date).sort();
       return `<div class="panel sec" data-a="${i}"><h2>${esc(a.name)} <small class="note">${x?`${ils(x.bal)} ב-${dmy(x.date)}${x.typed?', יתרה שהוקלדה':''}`:'אין עדיין יתרה'}</small></h2>
        <div class="fl"><label class="f">דף בנק (אקסל או CSV, אפשר כמה)<input type="file" data-f="file" accept=".xlsx,.xls,.csv" multiple></label><label class="f">יתרה ידועה (₪), אם אין קובץ<input data-f="bal" inputmode="decimal" dir="ltr" maxlength="16" value="${a.manual?esc(a.manual.bal):''}"></label><label class="f">נכון לתאריך<input type="date" data-f="date" value="${a.manual?esc(a.manual.date):''}"></label><label class="f">מסגרת אשראי (₪)<input data-f="line" inputmode="decimal" dir="ltr" maxlength="16" value="${a.line?esc(a.line):''}"></label></div>
        ${MosditScope.ownLine(a.id,a.name,a)}<p data-m role="status">${esc(a.msg||'')}</p>
        ${R.length?`<p class="note">${R.length} תנועות, ${dmy(ds[0])} עד ${dmy(ds[ds.length-1])}.</p>${f.breaks?`${MosditExport.cut('ul class="vlist"',f.gaps,8,d=>`<li>היתרה ב-${dmy(d)} לא ממשיכה את השורה שלפניה. כנראה חסרות תנועות לפני התאריך הזה.</li>`)}${f.breaks>8?`<p class="note" data-short>ועוד ${f.breaks-8}.</p>`:''}`:f.seen?'':'<p class="note">אין בקובץ יתרות, ולכן צריך להקליד יתרה, ואי אפשר לבדוק שלא חסרות תנועות.</p>'}
        <details><summary>התנועות האחרונות</summary><div class="scroll"><table><thead><tr><th>תאריך</th><th>תיאור</th><th class="n">סכום</th><th class="n">יתרה</th></tr></thead>${MosditExport.cut('tbody',[...R].reverse(),60,r=>`<tr><td>${dmy(r.date)}</td><td>${esc(r.text)}</td><td class="n">${ils(r.net)}</td><td class="n">${r.bal==null?'':ils(r.bal)}</td></tr>`)}</table></div></details>`:''}
        <div class="row">${R.length?`<button class="btn g" type="button" data-w="rows" data-ask="התנועות של ${esc(a.name)}">מחיקת התנועות</button>`:''}<button class="btn g" type="button" data-w="all" data-ask="החשבון ${esc(a.name)}">מחיקת החשבון</button></div></div>`}).join('')||'<div class="empty sec">עוד אין חשבונות.</div>'}
     <div class="sec panel"><h2>אישורי משרד החינוך ותשלומי מיתר</h2><p>בדיקה שהכסף ממשרד החינוך הגיע לבנק, מול קובצי מיתר ואישור 857: <a href="#mitar">ניתוח תשלומי מיתר</a>. שמירת קבצים לפי חודש, כולל דפי בנק ואישורי תשלום: <a href="#budget">תקציב חודשי ומיתר</a>, בלשונית „דוחות לפי חודש”.</p></div>`;
    MosditScope.take(b,keep.accounts.map(x=>({x})),again);MosditScope.own(b,k=>keep.accounts.find(a=>a.id===k),again);
    $('#ca').onsubmit=e=>{e.preventDefault();const name=$('#can').value.trim();if(!name)return toast('צריך שם לחשבון');if(data.accounts.some(a=>a.name===name))return toast('כבר יש חשבון בשם הזה');put('accounts',{id:uid(),name,rows:[],manual:null,line:0});store();go('bank')};
    b.querySelectorAll('[data-a]').forEach(el=>{const a=data.accounts[+el.dataset.a],q=k=>el.querySelector(`[data-f=${k}]`),say=x=>{el.querySelector('[data-m]').textContent=x};
      q('line').onchange=e=>{const v=e.target.value.trim()?money(e.target.value):0;if(!(v>=0))return say('מסגרת האשראי צריכה להיות מספר חיובי.');a.line=v;a.msg='';store();say('')};
      const typed=()=>{const s=q('bal').value.trim(),d=q('date').value;if(!s&&!d){a.manual=null;a.msg='';store();return go('bank')}if(!s||!d)return;
        const v=money(s);if(Number.isNaN(v))return say('היתרה צריכה להיות מספר. יתרת חובה כותבים עם מינוס.');if(!isDate(d)||d>today())return say('תאריך היתרה צריך להיות היום או לפניו.');
        a.manual={bal:v,date:d};const last=(a.rows||[]).reduce((x,r)=>r.date>x?r.date:x,'');a.msg=d<last&&BankBook.follow(a.rows,null).close!=null?'היתרה בדף הבנק חדשה יותר מזו שהוקלדה, ולכן נלקחת היתרה מהדף.':'';store();go('bank')};
      q('bal').onchange=typed;q('date').onchange=typed;
      q('file').onchange=async e=>{const fs=[...e.target.files];if(!fs.length)return;say('קורא את הקובץ…');const out=[];
        for(const f of fs){try{const k=await BankBook.read(f,H,{ask:true});if(!alive()||!keep.accounts.includes(a))return;const old=a.rows||[],n=old.length;
            if(k.own&&a.own&&k.own!==a.own){out.push(`${f.name}: לא נקלט. הקובץ הוא של חשבון ${k.own}, וכאן נקלטו תנועות של חשבון ${a.own}.`);continue}
            if(old.length&&foreign(old,k.rows)){out.push(`${f.name}: לא נקלט. בימים שכבר קיימים התנועות שונות, וכנראה זה דף של חשבון אחר.`);continue}
            const rows=k.rows.map(r=>({date:r.date,net:r.net,text:String(r.text).slice(0,120),bal:r.bal==null?null:r.bal}));
            if(k.close!=null&&!rows.some(r=>r.bal!=null))rows[rows.length-1].bal=k.close;
            if(k.own)a.own=String(k.own).slice(0,40);a.rows=old.length?BankBook.merge(old,rows):rows;out.push(`${f.name}: ${a.rows.length-n} תנועות חדשות מתוך ${rows.length}.`)}
          catch(er){out.push(`${f.name}: ${er&&er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.'}`)}}
        a.msg=out.join(' ');sug=null;store();if(m.isConnected&&tab==='bank')go('bank')};
      el.querySelectorAll('[data-w]').forEach(x=>drop(x,()=>{sug=null;a.msg='';if(x.dataset.w==='all')cut('accounts',a);else a.rows=[]}))})}

  /* ---- expected ---- */
  function plan(b){const $=s=>b.querySelector(s),e=edit||{kind:'moe',freq:'m'},now=today();
    if(!sug){const R=recurring(data.accounts.flatMap(a=>a.rows||[]));sug={bank:R,mitar:null}}
    const have=new Set(data.plan.map(l=>l.src)),S=[...(sug.mitar?[sug.mitar]:[]),...sug.bank.list].filter(s=>!have.has(s.key));
    const opts=Object.entries(KINDS).map(([k,[d,n]])=>`<option value="${k}" ${k===e.kind?'selected':''}>${d==='in'?'נכנס':'יוצא'}: ${n}</option>`).join('');
    const EVERY=Object.entries(MosditCommit.FREQ).filter(([k])=>k!=='o'),wait=MosditCommit.offers(data,MosditCommit.fromDocs(files),keep.plan);
    const when=l=>l.freq==='o'?'חד-פעמי, '+dmy(l.date):`${MosditCommit.FREQ[l.step||1]} ב-${l.day}${l.from?', מ-'+l.from.split('-').reverse().join('/'):''}${l.to?', עד '+l.to.split('-').reverse().join('/'):''}`;
    const lineName=l=>`${KINDS[l.kind][1]}${l.name?', '+l.name:''}, ${ils(l.amount)}, ${when(l)}`;
    b.innerHTML=`<form class="panel" id="cp" novalidate><h2>${edit?'עריכת שורה':'שורה חדשה'}</h2><div class="fl"><label class="f">סוג<select id="ck">${opts}</select></label><label class="f">תיאור (לא חובה)<input id="cn" maxlength="80" value="${esc(e.name||'')}"></label><label class="f">סכום (₪)<input id="cam" inputmode="decimal" dir="ltr" maxlength="16" value="${esc(e.amount??'')}"></label>
       <label class="f">מתי<select id="cf">${EVERY.map(([k,n])=>`<option value="${k}" ${e.freq!=='o'&&+k===(e.step||1)?'selected':''}>${n}</option>`).join('')}<option value="o" ${e.freq==='o'?'selected':''}>פעם אחת</option></select></label>
       <label class="f" data-w="m">יום בחודש<input id="cd" inputmode="numeric" dir="ltr" maxlength="2" value="${esc(e.day??'')}"></label><label class="f" data-w="m">מחודש (לא חובה)<input id="cfr" type="month" placeholder="למשל 09/2026" value="${esc(e.from||'')}"></label><label class="f" data-w="m">עד חודש (לא חובה)<input id="cto" type="month" placeholder="למשל 09/2026" value="${esc(e.to||'')}"></label><label class="f" data-w="o">תאריך<input id="cdt" type="date" value="${esc(e.date||'')}"></label></div>
       <p id="cpm" role="status"></p><div class="row"><button class="btn" type="submit">${edit?'שמירת השינוי':'הוספה'}</button>${edit?'<button class="btn g" type="button" id="cx">ביטול</button>':''}</div><p class="note">${where}</p></form>${MosditScope.loose(keep.plan.map(x=>({x,name:lineName(x)})),['שורה אחת','שורות','מוצגת'])}
     <div class="sec"><h2>מה צפוי</h2>${data.plan.length?`<div class="scroll"><table><thead><tr><th>סוג</th><th>תיאור</th><th>מתי</th><th class="n">נכנס</th><th class="n">יוצא</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${data.plan.map(l=>`<tr><td>${KINDS[l.kind][1]}</td><td>${esc(l.name)}${MosditScope.ownLine(l.id,l.name||KINDS[l.kind][1],l)}</td><td>${esc(when(l))}</td><td class="n">${l.dir==='in'?ils(l.amount):''}</td><td class="n">${l.dir==='out'?ils(l.amount):''}</td><td><button class="btn g" type="button" data-e="${esc(l.id)}">עריכה</button> <button class="btn g" type="button" data-x="${esc(l.id)}" data-ask="${esc(l.name||KINDS[l.kind][1])}">מחיקה</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">עוד לא הוזן מה צפוי להיכנס ולצאת.</div>'}</div>
     ${wait.length?`<div class="sec"><h2>הצעות ממרשם ההתחייבויות</h2><p class="note">לא נכנסות לתחזית לפני שמוסיפים אותן.</p><div class="scroll"><table><thead><tr><th>תיאור</th><th>מתי</th><th class="n">סכום</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${wait.map(o=>`<tr><td>${esc(o.l.name)}${o.old?'<div class="note">כבר בתחזית, אבל שונה ממה שבמרשם.</div>':o.twin?`<div class="note">לבדוק: יש כבר בתחזית הוצאה בסכום דומה, „${esc(o.twin.name||KINDS[o.twin.kind][1])}”.</div>`:''}</td><td>${esc(when(o.l))}</td><td class="n">${ils(o.l.amount)}</td><td><button class="btn g" type="button" data-sc="${esc(o.c.id)}" aria-label="${o.old?'עדכון התחזית':'הוספה לתחזית'}: ${esc(o.l.name)}">${o.old?'עדכון התחזית':'הוספה לתחזית'}</button></td></tr>`).join('')}</tbody></table></div></div>`:''}
     <div class="sec"><h2>הצעות לפי העבר</h2><p class="note">${sug.bank.months.length<3?'כדי להציע סכומים חוזרים צריך דפי בנק של שלושה חודשים מלאים לפחות.':`תנועות שחזרו בכל אחד מהחודשים ${sug.bank.months.map(x=>x.split('-').reverse().join('/')).join(', ')}. הסכום הוא הממוצע החודשי. שום הצעה לא נכנסת לתחזית לפני שמוסיפים אותה.`}</p>
      <label class="f">תקציב משרד החינוך לפי קובצי מיתר (שלושה חודשים רצופים לפחות)<input id="cmi" type="file" accept=".csv,.xlsx,.xls" multiple></label><p id="cmm" role="status"></p>
      ${S.length?`<div class="scroll"><table><thead><tr><th>תיאור</th><th>סוג</th><th>יום</th><th class="n">ממוצע לחודש</th><th class="n">הנמוך והגבוה</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${S.map(s=>`<tr><td>${esc(s.name)}</td><td>${s.dir==='in'?'נכנס':'יוצא'}: ${KINDS[s.kind][1]}</td><td>${s.day}</td><td class="n">${ils(s.amount)}</td><td class="n">${ils(s.min)} – ${ils(s.max)}</td><td><button class="btn g" type="button" data-s="${esc(s.key)}">הוספה לתחזית</button></td></tr>`).join('')}</tbody></table></div>`:''}</div>`;
    MosditScope.take(b,keep.plan.map(x=>({x})),again);MosditScope.own(b,k=>keep.plan.find(l=>l.id===k),again);
    const vis=()=>b.querySelectorAll('[data-w]').forEach(x=>x.hidden=x.dataset.w!==($('#cf').value==='o'?'o':'m'));vis();$('#cf').onchange=vis;
    $('#cp').onsubmit=ev=>{ev.preventDefault();const kind=$('#ck').value,step=+$('#cf').value||1,freq=$('#cf').value==='o'?'o':'m',amount=money($('#cam').value),say=(x,f)=>{$('#cpm').textContent=x;$(f).focus()};
      if(!(amount>0))return say('הסכום צריך להיות מספר גדול מאפס. הסוג קובע אם הכסף נכנס או יוצא.','#cam');
      const l={id:edit?edit.id:uid(),dir:KINDS[kind][0],kind,name:$('#cn').value.trim(),amount,freq,src:edit&&edit.src||''};
      if(freq==='o'){l.date=$('#cdt').value;if(!isDate(l.date))return say('צריך תאריך.','#cdt')}
      else{const d=$('#cd').value.trim();if(!/^\d{1,2}$/.test(d)||+d<1||+d>31)return say('יום בחודש: מספר בין 1 ל-31.','#cd');l.day=+d;l.from=$('#cfr').value;l.to=$('#cto').value;if(l.from&&l.to&&l.from>l.to)return say('חודש הסיום לפני חודש ההתחלה.','#cto');if(step>1){if(!l.from)return say('כשלא משלמים בכל חודש צריך לבחור מאיזה חודש, כדי לדעת מתי התשלום הבא.','#cfr');l.step=step}}
      const old=edit&&data.plan.find(x=>x.id===edit.id);if(old){Object.assign(l,MosditScope.kept(old));for(const p of [data.plan,keep.plan])p[p.indexOf(old)]=l}else put('plan',l);edit=null;store();go('plan')};
    if($('#cx'))$('#cx').onclick=()=>{edit=null;go('plan')};
    b.querySelectorAll('[data-e]').forEach(x=>x.onclick=()=>{edit=data.plan.find(l=>l.id===x.dataset.e);go('plan');m.querySelector('#cam').focus()});
    b.querySelectorAll('[data-x]').forEach(x=>drop(x,()=>{cut('plan',data.plan.find(l=>l.id===x.dataset.x));edit=null}));
    b.querySelectorAll('[data-s]').forEach(x=>x.onclick=()=>{const s=S.find(o=>o.key===x.dataset.s);put('plan',{id:uid(),dir:s.dir,kind:s.kind,name:s.name,amount:s.amount,freq:'m',day:s.day,from:'',to:'',src:s.key});store();go('plan')});
    b.querySelectorAll('[data-sc]').forEach(x=>x.onclick=()=>{const o=wait.find(y=>y.c.id===x.dataset.sc),l={from:'',to:'',...o.l,id:o.old?o.old.id:uid()};if(o.old){Object.assign(l,MosditScope.kept(o.old));for(const p of [data.plan,keep.plan]){const i=p.indexOf(o.old);if(i>=0)p[i]=l}}else put('plan',Object.assign(l,MosditScope.kept(o.c)));store();go('plan')});
    $('#cmi').onchange=async ev=>{const fs=[...ev.target.files];if(!fs.length)return;const say=x=>{const p=m.querySelector('#cmm');if(p)p.textContent=x};say('קורא את הקבצים…');
      const d=await MitarData.load(fs,H,{ask:true});if(!m.isConnected||tab!=='plan')return;const s=d.files?fromMitar(d.rows):null;
      if(!s)return say(d.files?'צריך קבצים של שלושה חודשי חישוב רצופים, עם סכום חיובי.':d.big?`הקובץ לא נקרא: ${d.bad.join(', ')}.`:'לא נמצאו בקבצים הכותרות של מיתר. בחרו את הקבצים כפי שירדו ממיתר.');
      sug.mitar=s;data.plan.filter(l=>l.src==='mitar').forEach(l=>l.src='');go('plan');say(`הוצע ממוצע של ${s.months.map(x=>x.split('-').reverse().join('/')).join(', ')}. היום בחודש הוא הנחה. בדקו אותו מול הבנק.`)}}

  m.querySelectorAll('[data-ct]').forEach(x=>x.onclick=()=>{edit=null;MosditCommit.leave();go(x.dataset.ct)});go(data.accounts.length||tab==='com'?tab:'bank')}
/* for the dashboard: commitments whose reminder date has come. docs: the rows of the documents screen. scoped: as in summary */
async function renewals(docs,scoped){
  const g=gen,L=window.LocalFiles,id=await Backend.uid(),d=!unsure&&D||(L&&L.available()?await L.getNote(id,'cash'):null);
  const c=d?MosditCommit.load(d.commits):[],all=!scoped||!MosditScope.split()||!c.some(MosditScope.bodyOf);
  return g!==gen||!d?null:MosditCommit.due(all?c:c.filter(MosditScope.mine),iso(new Date()),MosditCommit.fromDocs(docs))}
/* the accounts that have movements, for the screens that read them (bank-trial.js). Not to be changed there. Empty after sign-out */
async function books(){const g=gen,L=window.LocalFiles,id=await Backend.uid(),d=!unsure&&D||(L&&L.available()?await L.getNote(id,'cash'):null);
  return g!==gen||!d?[]:(d.accounts||[]).filter(a=>a&&(a.rows||[]).length)}
window.MosditCash={books,board,fresh,reset(){gen++;D=null;sug=null;tab='fc';MosditCommit.reset()},openAt(k){tab=k},renewals,balance,position,foreign,recurring,fromMitar,dates,events,run,endOf,money,dmy,summary};
Object.assign(window.MosditCalcs,{cash});
})();
