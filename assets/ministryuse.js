/* ministryuse.js: "תקציב משרד החינוך", a tab of the monthly report (M-241): what came in from the Ministry in a month, what the
   salaries cost, the share between them, and where the money went.
   It has no reader and no rule of its own: the Mitar payments are read by MitarData, the payroll cost report by
   MosditAuditCheck.costReport, and its rows are summed by OrgBudget.payTotals.
   The share is the cost of the salaries divided by what came in, and the screen says so. The user types from which share to
   warn, for every institution or non-profit apart. Without a number there is no warning: no rate is written here.
   Only totals are kept, in this browser (LocalFiles note 'ministryuse'): no names, no identity numbers, no rows of a file. */
(function(){
"use strict";
const KEEP=36,TOPICS=80,PARTS=40,FEW=3,TOP=8;   // months and lines that are kept. FEW: with fewer employees the parts of the salary are not kept, because they would be those of one person
const r2=v=>Math.round(v*100)/100+0,obj=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{},fin=v=>typeof v==='number'&&isFinite(v);
const isMonth=k=>/^\d{4}-(0[1-9]|1[0-2])$/.test(k),isBody=k=>/^(all|i\w{1,20}|a\w{1,20})$/.test(k),bare=s=>String(s||'').trim().replace(/^0+(?=.)/,''),key=(y,m)=>y+'-'+String(m).padStart(2,'0');
const sum=(L,f)=>r2(L.reduce((s,x)=>s+f(x),0));
let D=null,unsure=false,gen=0;

/* ---------- what is kept: {bodies: {body: {from, m: {month: {in: {sum, back, list: [[topic, sum]]}, pay: {cost, gross, n, list: [[part, sum]]}}}}}} ---------- */
const lines=(v,max)=>(Array.isArray(v)?v:[]).filter(x=>Array.isArray(x)&&fin(x[1])).slice(0,max).map(x=>[String(x[0]??'').slice(0,80),r2(x[1])]);
function load(d){const o={bodies:{}};
  for(const [b,x] of Object.entries(obj(obj(d).bodies)))if(isBody(b)){const e={from:limit(obj(x).from),m:{}};
    for(const k of Object.keys(obj(obj(x).m)).filter(isMonth).sort().slice(-KEEP)){const s=obj(x.m[k]),i=obj(s.in),p=obj(s.pay),r={};
      if(fin(i.sum))r.in={sum:r2(i.sum),back:fin(i.back)?r2(i.back):null,list:lines(i.list,TOPICS)};
      if(fin(p.cost)&&fin(p.gross))r.pay={cost:r2(p.cost),gross:r2(p.gross),n:fin(p.n)?p.n:0,list:lines(p.list,PARTS)};
      if(r.in||r.pay)e.m[k]=r}
    if(e.from!=null||Object.keys(e.m).length)o.bodies[b]=e}
  return o}
/* from which share to warn: a number above 0, or null */
function limit(v){const s=String(v??'').replace(/[%\s]/g,'').replace(',','.'),n=/^\d{1,3}(\.\d+)?$/.test(s)?+s:0;return n>0?Math.round(n*10)/10:null}

/* ---------- the sums ---------- */
/* one month: the share in percents with one digit, which is also what is compared with the limit, so that the screen and the warning always agree */
function look(r,from){const a=r&&r.in,p=r&&r.pay;if(!a||!p)return {pct:null,left:null,over:false};
  const pct=a.sum>0?Math.round(p.cost/a.sum*1000)/10:null;return {pct,left:r2(a.sum-p.cost),over:from!=null&&(pct==null?p.cost>0:pct>=from)}}
/* only months that have both files. The months together are the sum of them, and not an average of the shares */
function total(M){const L=Object.values(M).filter(r=>r.in&&r.pay);return {n:L.length,in:{sum:sum(L,r=>r.in.sum)},pay:{cost:sum(L,r=>r.pay.cost)}}}
/* rows of MitarData by the month of the calculation, which is the month in which the money came in. syms: only these payees */
function income(rows,syms){const M=new Map();
  rows.filter(r=>r.cy&&r.cm&&(!syms||syms.includes(bare(r.sym)))).forEach(r=>{const k=key(r.cy,r.cm);if(!M.has(k))M.set(k,[]);M.get(k).push(r)});
  return [...M].sort((a,b)=>a[0]<b[0]?-1:1).map(([m,L])=>{const T=new Map();L.forEach(r=>T.set(r.topic,(T.get(r.topic)||0)+r.exec));
    return {m,sum:sum(L,r=>r.exec),back:L.every(r=>r.y&&r.m)?sum(L.filter(r=>key(r.y,r.m)!==m),r=>r.exec):null,list:[...T].map(([t,v])=>[t,r2(v)]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).slice(0,TOPICS)}})}
/* the cost of the chosen rows, and its parts when they add up to it. With only a few employees there are no parts */
function wages(rep,by,val){const t=OrgBudget.payTotals(rep,by,val),P=new Map();
  rep.rows.filter(x=>!by||String(x[by]||'')===val).forEach(x=>(x.parts||[]).forEach(([k,v])=>P.set(k,(P.get(k)||0)+v)));
  const list=[...P].map(([k,v])=>[k,r2(v)]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).slice(0,PARTS);
  return {cost:t.cost,gross:t.gross,n:t.n,list:t.n>=FEW&&Math.abs(t.gross+sum(list,x=>x[1])-t.cost)<=1?list:[]}}
/* where the money of a month went: [name, sum]. The last line is what the salaries did not take */
function spent(r){const p=r.pay,L=p.list.length?p.list:[['הפרשות ומיסים של המעסיק',r2(p.cost-p.gross)]],top=L.slice(0,TOP),rest=L.slice(TOP);
  return [['ברוטו',p.gross],...top,...rest.length?[['שאר ההפרשות',sum(rest,x=>x[1])]]:[]].filter(x=>x[1])}

/* ---------- screen ---------- */
/* o: {H, b: the body, mo: the month of the screen, monthName, alive} */
async function mount(box,o){
  const {H}=o,{esc,ils,toast}=H,L=window.LocalFiles,g=gen,B=o.b.key,mon=m=>esc(o.monthName(m)),pc=v=>v==null?'—':v.toLocaleString('he-IL')+'%';let id=null;
  box.innerHTML='<p class="note">טוען…</p>';
  try{id=await Backend.uid();if(!D||unsure){const d=L&&L.available()?await L.getNote(id,'ministryuse'):null;if(g!==gen)return;if(!D||unsure&&d)D=load(d);unsure=false}else if(L)await L.again(id,'ministryuse');if(!L||!L.available())id=null}catch(e){if(g!==gen)return;unsure=unsure||!D;D=D||load();id=null}
  if(g!==gen||!o.alive()||!box.isConnected)return;
  const P=D,$=s=>box.querySelector(s),live=()=>g===gen&&o.alive()&&box.isConnected;
  const mine=()=>P.bodies[B]||{from:null,m:{}},own=()=>P.bodies[B]=P.bodies[B]||{from:null,m:{}},store=()=>{const e=P.bodies[B];if(e&&e.from==null&&!Object.keys(e.m).length)delete P.bodies[B];if(id)L.later(id,'ministryuse',P,()=>D===P,toast)};
  let mo=mine().m[o.mo]?o.mo:Object.keys(mine().m).sort().pop()||o.mo;
  box.innerHTML=`<div class="panel noprint"><h2>${esc(o.b.title)}: מה נכנס ממשרד החינוך ומה עלה השכר</h2>
     <p class="note">בכל חודש מעלים שני קבצים. הם נקראים בדפדפן בלבד, ונשמרים רק סכומים, בלי שמות. ${id?'הסכומים נשמרים בדפדפן הזה בלבד.':L.off()}</p>
     <div class="fl"><label class="f">קובץ התשלומים ממיתר<input type="file" id="muf" accept=".csv,.xlsx,.xls,text/csv" multiple></label><label class="f">דוח עלות שכר<input type="file" id="mup" accept=".xlsx,.xls,.csv"></label>
     <label class="f">התראה החל מ-% שימוש (לא חובה)<input id="mul" inputmode="decimal" maxlength="6" autocomplete="off" aria-describedby="mun"></label></div>
     <p class="note" id="mun" role="status"></p><div id="mur" role="status"></div></div><div id="muo"></div>`;
  $('#mul').value=mine().from??'';
  const say=()=>{const v=$('#mul').value.trim(),n=limit(v);$('#mun').textContent=!v?'בלי מספר אין התראה.':n==null?'צריך מספר גדול מאפס, למשל 85. עד אז אין התראה.':`ההתראה נשמרת בנפרד לכל מוסד או עמותה. עכשיו: ${o.b.title}, מ-${pc(n)}.`};
  const draw=()=>{const e=mine(),K=Object.keys(e.m).sort().reverse(),r=e.m[mo],x=look(r,e.from),t=total(e.m),T=look(t,null);
    if(!K.length){$('#muo').innerHTML='<div class="empty sec">עוד אין נתונים. מעלים את קובץ התשלומים ממיתר ואת דוח עלות השכר של אותו חודש.</div>';return}
    const miss=r&&!r.in?'קובץ מיתר':r&&!r.pay?'דוח עלות שכר':'',table=(name,L,all)=>`<div class="scroll"><table><thead><tr><th>${name}</th><th class="n">סכום</th><th class="n">חלק ממה שנכנס</th></tr></thead><tbody>${L.map(([k,v])=>`<tr><td>${esc(k)}</td><td class="n">${ils(v)}</td><td class="n">${all>0?pc(Math.round(v/all*1000)/10):'—'}</td></tr>`).join('')}</tbody></table></div>`;
    $('#muo').innerHTML=(r?`<section class="calc sec"><div class="panel"><label class="f noprint">חודש<select id="mum">${K.map(k=>`<option value="${k}" ${k===mo?'selected':''}>${mon(k)}</option>`).join('')}</select></label>
       ${miss?`<p class="note">ל${mon(mo)} עוד לא נקלט ${miss}, ולכן אין אחוז.</p>`:''}
       ${r.in&&r.pay?`<h2 class="sec">לאן הלך הכסף</h2>${table('סעיף',[...spent(r),[x.left<0?'חסר לכיסוי השכר':'נשאר אחרי השכר',Math.abs(x.left)]],r.in.sum)}`:''}
       ${r.in?`<details class="sec"><summary>ממה מורכב מה שנכנס</summary>${table('נושא',r.in.list,r.in.sum)}</details>`:''}</div>
      <div class="res"><div class="lab">השימוש ב${mon(mo)}</div><div class="big" id="mub">${pc(x.pct)}</div><dl><dt>נכנס ממשרד החינוך</dt><dd>${r.in?ils(r.in.sum):'—'}</dd>${r.in&&r.in.back?`<dt>מתוכו עבור חודשים אחרים</dt><dd>${ils(r.in.back)}</dd>`:''}<dt>עלות השכר</dt><dd>${r.pay?ils(r.pay.cost):'—'}</dd>${x.left==null?'':`<dt>${x.left<0?'חסר':'נשאר'}</dt><dd>${ils(Math.abs(x.left))}</dd>`}</dl>
       ${x.over?`<p role="alert" id="mua"><b>${x.pct==null?'יש עלות שכר, ולא נכנס כסף מהמשרד בחודש הזה.':`השימוש הגיע ל-${pc(x.pct)}. ביקשת התראה מ-${pc(e.from)}.`}</b></p>`:''}
       <div class="note">האחוז הוא עלות השכר חלקי מה שנכנס ממשרד החינוך.</div></div></section>`:'')+
     `<section class="panel sec"><h2>חודש אחרי חודש: ${esc(o.b.title)}</h2><div class="scroll"><table class="rt"><thead><tr><th>חודש</th><th class="n">נכנס</th><th class="n">עלות השכר</th><th class="n">נשאר</th><th class="n">שימוש</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${K.map(k=>{const q=e.m[k],y=look(q,e.from);
        return `<tr><td>${mon(k)}</td><td class="n">${q.in?ils(q.in.sum):'חסר'}</td><td class="n">${q.pay?ils(q.pay.cost):'חסר'}</td><td class="n">${y.left==null?'—':ils(y.left)}</td><td class="n">${pc(y.pct)}${y.over?' <span class="pill st-blocked">התראה</span>':''}</td><td><button class="link noprint" type="button" data-mud="${k}" data-ask="הנתונים של ${mon(k)}" aria-label="מחיקה: ${mon(k)}">מחיקה</button></td></tr>`}).join('')}</tbody>
       ${t.n>1?`<tfoot><tr><td>${t.n} חודשים עם שני הקבצים</td><td class="n">${ils(t.in.sum)}</td><td class="n">${ils(t.pay.cost)}</td><td class="n">${ils(T.left)}</td><td class="n">${pc(T.pct)}</td><td></td></tr></tfoot>`:''}</table></div>
       <p class="note">מה שנכנס נספר לפי חודש החישוב במיתר, כולל תשלומים והפרשים עבור חודשים אחרים. עלות השכר היא של כל העובדים שבדוח, גם מי שהמשרד לא מממן. הוצאות שאינן שכר לא נכללות.</p>
       <div class="row noprint"><button class="btn g" type="button" id="muq">הדפסה או שמירה כ-PDF</button><button class="btn g" type="button" id="mux">הורדה לאקסל</button></div></section>`;
    if($('#mum'))$('#mum').onchange=v=>{mo=v.target.value;draw();$('#mum').focus()};
    box.querySelectorAll('[data-mud]').forEach(v=>v.onclick=()=>{delete own().m[v.dataset.mud];if(!mine().m[mo])mo=Object.keys(mine().m).sort().pop()||o.mo;store();draw();$('#muf').focus()});
    $('#muq').onclick=()=>MosditExport.print('שימוש בתקציב משרד החינוך',1);
    $('#mux').onclick=()=>MosditExport.file({what:'שימוש בתקציב משרד החינוך',name:'שימוש-בתקציב-משרד-החינוך.xlsx',table:[['חודש','נכנס','מתוכו עבור חודשים אחרים','ברוטו','עלות השכר','נשאר','שימוש (%)'],...K.slice().reverse().map(k=>{const q=e.m[k],y=look(q,null);return [o.monthName(k),q.in?q.in.sum:'',q.in&&q.in.back!=null?q.in.back:'',q.pay?q.pay.gross:'',q.pay?q.pay.cost:'',y.left??'',y.pct??'']})]})};
  $('#mul').oninput=()=>{own().from=limit($('#mul').value);store();say();draw()};
  /* nothing that was read is kept before the user agrees. put() writes it and returns the month to show */
  const ask=(html,ok,put)=>{const R=$('#mur');R.innerHTML=`<div class="sec">${html}<div class="row"><button class="btn" type="button" id="muy" ${ok?'':'disabled'}>הוספה</button><button class="btn g" type="button" id="muc">ביטול</button></div></div>`;
    $('#muc').onclick=()=>{R.innerHTML=''};$('#muy').onclick=()=>{mo=put();store();R.innerHTML='';draw();toast('הנתונים נוספו');($('#mum')||$('#muf')).focus()}};
  const fail=t=>{$('#mur').innerHTML=`<p class="warnline">${esc(t)}</p>`},instead=(M,k)=>{const W=M.filter(m=>mine().m[m]&&mine().m[m][k]);return W.length?`<p class="warnline">יחליף את מה שכבר נקלט: ${W.map(mon).join(', ')}.</p>`:''};
  let turn=0;
  $('#muf').onchange=async v=>{const fs=[...v.target.files],me=++turn;if(!fs.length)return;$('#mur').innerHTML='<p class="note">קורא את הקובץ…</p>';let d=null;
    try{d=await MitarData.load(fs,H,{ask:true})}catch(x){}
    if(!live()||me!==turn)return;v.target.value='';
    if(!d||!d.files)return fail(d&&d.comma?'בקובץ יש סכומים עם פסיק במקום נקודה, כמו 1234,50. תקנו ל-1234.50 והעלו שוב.':d&&d.big?'הקובץ גדול מדי.':'לא נמצאו בקובץ הכותרות של מיתר. בחרו את הקובץ כפי שירד ממיתר.');
    if(d.rows.some(r=>!r.cy||!r.cm))return fail('בקובץ חסר חודש חישוב, ולכן אי אפשר לדעת באיזה חודש הכסף נכנס. בחרו את הקובץ כפי שירד ממיתר.');
    /* one file may hold the payments of several payees. Those of the chosen institutions are marked */
    const S=[...new Set(d.rows.map(r=>bare(r.sym)))].sort(),C=o.b.codes&&o.b.codes.map(bare),hit=C?S.filter(s=>C.includes(s)):S;let on=new Set(hit);
    const show=()=>{const L=income(d.rows,[...on]);
      ask(`${d.bad.length?`<p class="warnline">לא נקראו: ${d.bad.map(esc).join(', ')}.</p>`:''}${C&&!hit.length?`<p class="warnline">בקובץ אין שורות עם הסמל של ${esc(o.b.title)}. אם הקובץ בכל זאת שלו, מסמנים למטה את המוטב.</p>`:''}
        ${S.length>1||C&&!hit.length?`<fieldset class="fl"><legend>סמל המוטב בקובץ</legend>${S.map((s,i)=>`<label class="check"><input type="checkbox" data-mus="${i}" ${on.has(s)?'checked':''}><span>${esc(s||'בלי סמל')}</span></label>`).join('')}</fieldset>`:''}
        ${L.length?`<ul>${L.map(x=>`<li>${mon(x.m)}: נכנס <b>${ils(x.sum)}</b>${x.back?`, מתוכו ${ils(x.back)} עבור חודשים אחרים`:''}</li>`).join('')}</ul>`:''}${instead(L.map(x=>x.m),'in')}`,L.length,
        ()=>{const M=own().m;L.forEach(({m,...x})=>{M[m]={...M[m],in:x}});return L[L.length-1].m});
      box.querySelectorAll('[data-mus]').forEach(c=>c.onchange=()=>{const s=S[+c.dataset.mus];if(c.checked)on.add(s);else on.delete(s);show();box.querySelector(`[data-mus="${c.dataset.mus}"]`).focus()})};
    show()};
  $('#mup').onchange=async v=>{const f=v.target.files[0],me=++turn;if(!f)return;$('#mur').innerHTML='<p class="note">קורא את הקובץ…</p>';let rep=null,err='';
    try{rep=MosditAuditCheck.costReport(await H.readBook(f))}catch(x){err=x&&x.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.'}
    if(!live()||me!==turn)return;v.target.value='';if(!rep||!rep.rows.length)return fail(err||rep.issues[0].t);
    if(rep.months.length>1)return fail(`הדוח הוא ל-${rep.months.length} חודשים יחד. כאן צריך דוח של חודש אחד.`);
    const vals=k=>[...new Set(rep.rows.map(x=>String(x[k]||'')))],by=vals('inst').length>1?'inst':vals('dept').length>1?'dept':'',V=by?vals(by):[],C=o.b.codes&&o.b.codes.length===1?bare(o.b.codes[0]):'',at=by==='inst'&&C?V.findIndex(s=>bare(s)===C):-1;
    let pick=at<0?'*':String(at),m=rep.months[0]||'';const issues=rep.issues.filter(x=>!/לא נמצאה בכותרת/.test(x.t)),dated=!!m;
    const show=()=>{const w=wages(rep,pick==='*'?'':by,pick==='*'?'':V[+pick]),ok=isMonth(m);
      ask(`${issues.length?`<p><b>לבדיקה בקובץ:</b></p><ul>${issues.map(x=>`<li>${esc(x.t)}</li>`).join('')}</ul>`:''}
        <div class="fl">${dated?'':`<label class="f">חודש הדוח<input type="month" id="muw" value="${esc(m)}" placeholder="למשל 2026-09"></label>`}${by?`<label class="f">${by==='inst'?'מוסד':'מחלקה'}<select id="muv"><option value="*">כל הקובץ</option>${V.map((s,i)=>`<option value="${i}" ${pick===String(i)?'selected':''}>${esc(s||'לא מצוין')}</option>`).join('')}</select></label>`:''}</div>
        <p>${ok?mon(m)+': ':''}עלות השכר <b>${ils(w.cost)}</b>, מתוכה ברוטו ${ils(w.gross)}. ${w.n===1?'עובד אחד':w.n+' עובדים'}.</p>${ok?instead([m],'pay'):'<p class="warnline">בחרו את חודש הדוח.</p>'}`,ok&&w.cost>0,
        ()=>{const M=own().m;M[m]={...M[m],pay:w};return m});
      if($('#muw'))$('#muw').onchange=e=>{m=e.target.value.trim();show();$('#muw').focus()};if($('#muv'))$('#muv').onchange=e=>{pick=e.target.value;show();$('#muv').focus()}};
    show()};
  say();draw()}

/* for the first screen: a body whose newest full month, of the last three, reached the share that its user typed. No amounts */
async function attention(uid,today){const g=gen,d=!unsure&&D||load(uid&&await window.LocalFiles.getNote(uid,'ministryuse'));if(g!==gen)return [];
  const [y,m]=today.split('-').map(Number),since=new Date(Date.UTC(y,m-4,1)).toISOString().slice(0,7);
  return Object.entries(d.bodies).flatMap(([b,e])=>{const k=Object.keys(e.m).filter(k=>k>=since&&e.m[k].in&&e.m[k].pay).sort().pop();
    return k&&look(e.m[k],e.from).over?[{level:'wait',tab:'use',of:b==='all'?'':MosditScope.label({inst:b[0]==='i'?b.slice(1):'',amuta:b[0]==='a'?b.slice(1):''}),why:'השימוש בתקציב משרד החינוך הגיע לאחוז שביקשת עליו התראה'}]:[]})}
window.MosditUse=Object.freeze({load,limit,look,total,income,wages,spent,mount,attention,reset(){gen++;D=null;unsure=false}});
})();
