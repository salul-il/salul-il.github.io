/* scenarios.js: "what if" for the next three school years: fewer students, another class, higher salaries.
   There is no funding rule and no rate in this file. Every number is typed by the user (or taken from a file or a budget
   the user chose) and stays on the screen, where it can be changed.
   One plan for each body chosen in the top bar. Kept in this browser only (LocalFiles note 'scenarios'). */
(function(){
"use strict";
const YEARS=3,MAX=6;
const r2=v=>{const c=Math.round(Math.abs(v)*100*(1+1e-13))/100;return v<0&&c?-c:c};
const n=v=>{const x=parseFloat(MosditExport.typed(String(v??'').replace(/%/g,'')));return isFinite(x)?x:0};
/* today's year, for a whole year */
const BASE=[['students','תלמידים'],['per','הכנסה שנתית לתלמיד (₪)'],['other','הכנסות שלא תלויות במספר התלמידים (₪)'],['salary','עלות שכר שנתית, כולל הפרשות (₪)'],['each','הוצאה שנתית לתלמיד, בלי שכר (₪)'],['fixed','הוצאות קבועות, בלי שכר (₪)']];
/* what changes in each year, compared with the year before it */
const ROWS=[['stu','תלמידים שנוספים או עוזבים','מספר, במינוס אם עוזבים'],['cls','כיתות שנפתחות או נסגרות','מספר, במינוס אם נסגרות'],['sal','עליית שכר','%'],['cut','תוספת או הפחתה בעלות השכר','₪ לשנה, מאותה שנה והלאה'],['inc','שינוי בהכנסה לתלמיד','%'],['oth','שינוי בהכנסות הקבועות','%'],['exp','התייקרות של שאר ההוצאות','%']];
const CLS=[['size','תלמידים בכיתה'],['cost','עלות שכר שנתית לכיתה (₪)'],['once','הוצאה חד-פעמית לפתיחה (₪)']];
const PRESETS=['פחות תלמידים','כיתה חדשה','עליית שכר'];

const three=()=>['','',''];
const scenario=name=>({name,...Object.fromEntries(ROWS.map(([k])=>[k,three()])),...Object.fromEntries(CLS.map(([k])=>[k,'']))});
const plan=year=>({year,base:Object.fromEntries(BASE.map(([k])=>[k,''])),list:PRESETS.map(scenario),cur:0,src:''});

/* what was kept in the browser, or came from a backup file: only known fields come in, as text */
function clean(d){const out={},o=x=>x&&typeof x==='object'?x:{},tx=v=>String(v??'').slice(0,300);
  for(const [k,p] of Object.entries(o(d))){const y=Math.floor(+o(p).year);if(!(y>=2000&&y<=2200)||!Array.isArray(p.list)||!p.list.length)continue;const c=plan(y);
    BASE.forEach(([f])=>{c.base[f]=tx(o(p.base)[f])});c.src=tx(p.src);
    c.list=p.list.slice(0,MAX).map(x=>{const s=scenario(tx(o(x).name).slice(0,40));ROWS.forEach(([f])=>{s[f]=three().map((_,i)=>tx(o(o(x)[f])[i]))});CLS.forEach(([f])=>{s[f]=tx(o(x)[f])});return s});
    c.cur=c.list[p.cur]?+p.cur:0;out[k]=c}
  return out}

/* ---------- the calculation ---------- */
/* Everything is in the prices of its own year. A percentage applies to the amount of the year before, so it adds up from
   year to year. A new class is typed in the prices of the base year, and rises with the salaries and the other expenses.
   Its students are added to the others. Returns the base year and three more. */
function run(base,s){
  const b=Object.fromEntries(BASE.map(([k])=>[k,n(base[k])])),pct=v=>1+Math.max(-100,n(v))/100,out=[];let sum=0,is=1,ie=1;
  const row=(once,cls)=>{const income=r2(b.students*b.per+b.other),other=r2(b.students*b.each+b.fixed+once),salary=r2(b.salary),left=r2(income-salary-other),gain=b.per-b.each;
    out.push({students:b.students,cls,income,salary,other,out:r2(salary+other),left,
      /* how many students more would close a shortage. null: another student does not bring more than it costs */
      need:left>=0?0:gain>0?Math.ceil(r2(-left/gain)):null})};
  row(0,0);
  for(let i=0;i<YEARS;i++){const c=s?n(s.cls[i]):0,g=k=>s?n(s[k][i]):0;
    b.students=Math.max(0,b.students+g('stu')+c*(s?n(s.size):0));
    const up=pct(g('sal'));b.salary=Math.max(0,(b.salary+c*(s?n(s.cost):0)*is)*up+g('cut'));is*=up;
    b.per*=pct(g('inc'));b.other*=pct(g('oth'));const ex=pct(g('exp'));b.each*=ex;b.fixed*=ex;ie*=ex;
    row(c>0?c*n(s.once)*ie:0,c);sum=r2(sum+out[i+1].left);out[i+1].sum=sum}
  return out}
const used=(s,k)=>s[k].some(v=>n(v));
/* each assumption on its own, compared with no change, over the three years together. Two together can give another sum. */
function effects(base,s){const end=x=>run(base,x)[YEARS].sum,zero=end(null);
  return ROWS.filter(([k])=>used(s,k)).map(([k,name])=>{const one=scenario('');one[k]=s[k];CLS.forEach(([c])=>{one[c]=s[c]});return {k,name,v:r2(end(one)-zero)}})}
/* what cannot be right in the typed values */
function check(base,s){const e=[];if(n(base.students)<0)e.push('מספר התלמידים היום לא יכול להיות שלילי.');
  let st=n(base.students);for(let i=0;i<YEARS;i++){st+=n(s.stu[i])+n(s.cls[i])*n(s.size);if(st<0){e.push('עוזבים יותר תלמידים ממה שיש. מספר התלמידים נספר כאפס.');break}}
  if(used(s,'cls')){if(!n(s.size))e.push('יש כיתה שנפתחת או נסגרת, ולא הוזן כמה תלמידים בכיתה.');if(!n(s.cost))e.push('יש כיתה שנפתחת או נסגרת, ולא הוזנה עלות השכר שלה.')}
  ['sal','inc','oth','exp'].forEach(k=>{if(s[k].some(v=>Math.abs(n(v))>50))e.push(`${ROWS.find(r=>r[0]===k)[1]}: יש אחוז גדול מ-50. לוודא שהוקלד אחוז ולא סכום.`)});
  return e}
/* SACAL rows of one month: students and the monthly amount for a student */
function fromSacal(rows){const R=rows.filter(r=>/^\d\d\/\d{4}$/.test(r.m)&&r.cls&&r.st>0),key=m=>m.slice(3)+m.slice(0,2);if(!R.length)return null;
  const m=R.map(r=>r.m).sort((a,b)=>key(a)<key(b)?1:-1)[0],L=R.filter(r=>r.m===m),st=r2(L.reduce((s,r)=>s+r.st,0)),sum=r2(L.reduce((s,r)=>s+r.sum,0));return {m,st,sum}}

/* ---------- screen ---------- */
let D=null,unsure=false,gen=0;
async function scenarios(m,t,H){
  const {esc,toast,topicHead}=H,L=window.LocalFiles;let id=null,timer=0,budgets=[];const g=gen;
  m.innerHTML=topicHead(t)+'<div id="sn"><p class="note">טוען…</p></div>';
  try{id=await Backend.uid();if(g!==gen)return;if(!D||unsure){const d=L&&L.available()?await L.getNote(id,'scenarios'):null;if(g!==gen)return;if(!D||unsure&&d)D=clean(d);unsure=false}else if(L)await L.again(id,'scenarios');if(!L||!L.available())id=null;else budgets=await OrgBudget.data(id)}catch(e){if(g!==gen)return;unsure=unsure||!D;D=D||{};id=null}
  if(g!==gen||!m.isConnected)return;
  const data=D,store=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(id&&D===data)L.setNote(id,'scenarios',data).catch(()=>toast('השמירה בדפדפן נכשלה, והשינוי האחרון לא נשמר. ייתכן שאין מספיק מקום במכשיר'))},300)};
  const tag=MosditScope.tag(),key=tag.inst||tag.amuta||'-',now=MosditCohort.schoolYear(new Date()),who=MosditScope.label({inst:tag.inst,amuta:tag.amuta});
  board(m.querySelector('#sn'),{P:data[key]=data[key]||plan(MosditScope.schoolYear()||now),budgets,store,alive:()=>D===data,
    head:`${who?`התכנון של ${esc(who)}. `:''}${id?'נשמר רק בדפדפן הזה במכשיר הזה, ולא נשלח לשרת.':L.off()}`},H)}
/* The plan itself, also for the plan that an institution shares (org-work.js). X: P the plan, budgets to fill from, store() after
   a change, alive(): the plan was not replaced while a file was read, head: HTML of the first line */
function board(box,{P,budgets,store,alive,head},H){
  const {esc,ils0,nf,toast}=H,HEB=MosditCohort.HEB,now=MosditCohort.schoolYear(new Date());
  const yn=i=>HEB[P.year+i]||String(P.year+i),S=()=>P.list[P.cur]||P.list[P.cur=0];
  /* the number keyboard of a phone may have no minus, so only fields that are never negative ask for it */
  const inp=(path,v,label,pos)=>`<input data-s="${path}" value="${esc(v)}" aria-label="${esc(label)}" ${pos?'inputmode="decimal"':''} dir="ltr" maxlength="14" autocomplete="off"${/\.\d$/.test(path)?' style="width:5.4em;padding-inline:8px"':''}>`;
  const money=v=>`<bdi dir="ltr">${ils0(v)}</bdi>`;
  function draw(focus){const s=S(),B=budgets.filter(b=>!b.draft);
    box.innerHTML=`<p class="note">${head}</p>
     <div class="calc"><div class="panel"><h2>המצב היום, לשנה שלמה</h2><div class="fl"><label class="f">שנת הבסיס<select id="sy">${[now-1,now,now+1].concat(P.year).filter((y,i,a)=>a.indexOf(y)===i).sort().map(y=>`<option value="${y}" ${y===P.year?'selected':''}>${esc(HEB[y]||y)}</option>`).join('')}</select></label>
       ${BASE.map(([k,l])=>`<label class="f">${l}${inp('base.'+k,P.base[k],l,1)}</label>`).join('')}</div>
       <details class="sec"><summary>מילוי מנתונים קיימים</summary><div class="fl sec"><label class="f">תלמידים והכנסה לתלמיד, מקובץ SACAL<input type="file" id="sf" accept=".csv,.xls,.xlsx,text/csv"></label><label class="f">חודשים בשנה<input id="sm" inputmode="numeric" dir="ltr" maxlength="2" value="12"></label></div>
       ${B.length?`<div class="fl sec"><label class="f">הוצאות קבועות, מהתקציב השנתי<select id="sb"><option value="">בחירה</option>${B.map(b=>`<option value="${esc(b.id)}">${esc(b.name)} · ${esc(b.year)}</option>`).join('')}</select></label></div>`:''}<p class="note">קובץ SACAL כולל רק את תקציב השכ״ל. הכנסות אחרות, למשל מוכרים, רשות מקומית והורים, מוסיפים ביד. הקובץ נקרא בדפדפן ולא נשמר.</p></details><p class="note" id="ss" role="status">${esc(P.src)}</p></div>
      <div class="res"><div class="lab" id="sl"></div><div class="big" id="sg"></div><dl id="sd"></dl><div class="note">אומדן בלבד, לפי ההנחות שהוקלדו. אין כאן כלל תקצוב או שיעור שהמערכת קבעה.</div></div></div>
     <div class="sec"><h2>ההנחות של כל תרחיש</h2><div class="seg btabs" role="group" aria-label="תרחישים">${P.list.map((x,i)=>`<button type="button" data-sc="${i}" aria-pressed="${i===P.cur}">${esc(x.name||'בלי שם')}</button>`).join('')}</div>
      <div class="panel"><div class="fl"><label class="f">שם התרחיש<input data-s="name" value="${esc(s.name)}" maxlength="40"></label></div>
      <p class="note">בכל שנה מקלידים את השינוי לעומת השנה שלפניה. שדה ריק: אין שינוי.</p><div class="scroll sec"><table class="rt"><thead><tr><th>מה משתנה</th>${[1,2,3].map(i=>`<th>${esc(yn(i))}</th>`).join('')}</tr></thead><tbody>${ROWS.map(([k,l,u])=>`<tr><td>${l}<br><small class="note">${u}</small></td>${[0,1,2].map(i=>`<td>${inp(k+'.'+i,s[k][i],l+', '+yn(i+1))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <div id="scl" ${used(s,'cls')?'':'hidden'}><h3>הכיתה שנפתחת או נסגרת, במחירים של היום</h3><div class="fl">${CLS.map(([k,l])=>`<label class="f">${l}${inp(k,s[k],l,1)}</label>`).join('')}</div></div>
      <div role="status"><ul class="vlist" id="sw"></ul></div>
      <div class="row">${P.list.length<MAX?'<button class="btn g" type="button" id="sa">תרחיש נוסף</button><button class="btn g" type="button" id="sc">שכפול התרחיש</button>':''}${P.list.length>1?`<button class="btn g" type="button" id="sx" data-ask="התרחיש ${esc(s.name||'בלי שם')}">מחיקת התרחיש</button>`:''}</div></div></div>
     <div class="empty sec" id="s0">התוצאות וההשוואה יופיעו כאן אחרי שממלאים את „המצב היום, לשנה שלמה”.</div>
     <div class="sec" data-any><h2 id="s3"></h2><div class="scroll"><table><thead><tr><th><span class="vh">סעיף</span></th>${[0,1,2,3].map(i=>`<th class="n">${esc(yn(i))}${i?'':' (היום)'}</th>`).join('')}</tr></thead><tbody id="st"></tbody></table></div><p class="note" id="sq"></p></div>
     <div class="sec" id="sew"><h2>כמה משפיעה כל הנחה לבדה</h2><div class="scroll"><table><thead><tr><th>הנחה</th><th class="n">השפעה על שלוש השנים יחד</th></tr></thead><tbody id="se"></tbody></table></div><p class="note">לעומת מצב בלי שום שינוי. כשכמה הנחות פועלות יחד, הסכום הכולל יכול להיות שונה מסכום השורות.</p></div>
     <div class="sec" data-any><h2>השוואה בין התרחישים</h2><div class="scroll"><table><thead><tr><th>תרחיש</th>${[1,2,3].map(i=>`<th class="n">${esc(yn(i))}</th>`).join('')}<th class="n">שלוש השנים יחד</th><th class="n">לעומת בלי שינוי</th></tr></thead><tbody id="sr"></tbody></table></div><p class="note">בכל תא: ההכנסות פחות ההוצאות. שורה צהובה: גירעון באחת השנים לפחות.</p>
      <div class="row"><button class="btn g" type="button" id="so">הורדת ההשוואה</button><button class="btn g" type="button" id="sp">הדפסה</button></div></div>`;
    const $=q=>box.querySelector(q);
    const live=()=>{const s=S(),R=run(P.base,s),Z=run(P.base,null),end=R[YEARS],name=s.name||'בלי שם',any=BASE.some(([k])=>n(P.base[k]));
      $('#sl').textContent=!any?'ממתין לנתונים של המצב היום':`${name}: ${end.sum<0?'גירעון':'עודף'} בשלוש השנים יחד`;$('#sg').innerHTML=any?`<bdi dir="ltr">${ils0(Math.abs(end.sum))}</bdi>`:'—';
      $('#s0').hidden=any;box.querySelectorAll('[data-any]').forEach(x=>{x.hidden=!any});
      $('#sd').innerHTML=any?[1,2,3].map(i=>`<dt>${esc(yn(i))}</dt><dd>${ils0(R[i].left)}</dd>`).join('')+`<dt class="sum">בלי שום שינוי, שלוש השנים יחד</dt><dd class="sum">${ils0(Z[YEARS].sum)}</dd>`:'';
      $('#scl').hidden=!used(s,'cls');$('#sw').innerHTML=check(P.base,s).map(x=>`<li>${esc(x)}</li>`).join('');
      box.querySelector(`[data-sc="${P.cur}"]`).textContent=name;$('#s3').textContent='לפי שנה: '+name;
      const line=(l,f,c)=>`<tr class="${c||''}"><td>${l}</td>${R.map(x=>`<td class="n">${f(x)}</td>`).join('')}</tr>`;
      $('#st').innerHTML=line('תלמידים',x=>nf.format(x.students))+line('הכנסות',x=>money(x.income))+line('עלות שכר',x=>money(x.salary))+line('שאר ההוצאות',x=>money(x.other))+line('<b>הכנסות פחות הוצאות</b>',x=>`<b>${money(x.left)}</b>`)+line('תלמידים שחסרים לאיזון',x=>x.left>=0?'—':x.need==null?'אין':nf.format(x.need));
      $('#sq').textContent=R.some(x=>x.need===null)?'„אין”: לפי הנתונים, תלמיד נוסף לא מכניס יותר ממה שהוא עולה, ולכן תוספת תלמידים לא סוגרת את הגירעון.':'תלמידים שחסרים לאיזון: כמה תלמידים נוספים היו סוגרים את הגירעון, אם הם נכנסים לכיתות הקיימות בלי תוספת שכר.';
      const E=effects(P.base,s);$('#sew').hidden=!any||!E.length;$('#se').innerHTML=E.map(x=>`<tr><td>${x.name}</td><td class="n">${money(x.v)}</td></tr>`).join('');
      $('#sr').innerHTML=[{name:'בלי שינוי',r:Z}].concat(P.list.map(x=>({name:x.name||'בלי שם',r:run(P.base,x)}))).map(x=>`<tr class="${x.r.slice(1).some(y=>y.left<0)?'ch':''}"><td>${esc(x.name)}</td>${x.r.slice(1).map(y=>`<td class="n">${money(y.left)}</td>`).join('')}<td class="n"><b>${money(x.r[YEARS].sum)}</b></td><td class="n">${x.r===Z?'—':money(r2(x.r[YEARS].sum-Z[YEARS].sum))}</td></tr>`).join('')};
    box.oninput=e=>{const p=e.target.dataset.s;if(!p)return;const k=p.split('.'),last=k.pop(),o=k[0]==='base'?P.base:k.length?S()[k[0]]:S();o[last]=e.target.value;if(k[0]==='base'&&P.src){P.src='';$('#ss').textContent=''}store();live()};
    $('#sy').onchange=e=>{P.year=+e.target.value;store();draw('#sy')};
    /* looking at another scenario is not a change: a save here would say that the backup is out of date */
    box.querySelectorAll('[data-sc]').forEach(b=>b.onclick=()=>{P.cur=+b.dataset.sc;draw(`[data-sc="${P.cur}"]`)});
    const add=x=>{P.list.push(x);P.cur=P.list.length-1;store();draw('[data-s=name]')};
    if($('#sa'))$('#sa').onclick=()=>add(scenario('תרחיש '+(P.list.length+1)));
    if($('#sc'))$('#sc').onclick=()=>{const c=JSON.parse(JSON.stringify(S()));c.name=(c.name+' (עותק)').slice(0,40);add(c)};
    if($('#sx'))$('#sx').onclick=()=>{P.list.splice(P.cur,1);P.cur=Math.max(0,P.cur-1);store();draw(`[data-sc="${P.cur}"]`)};
    const fill=(o,src)=>{Object.assign(P.base,o);P.src=src;store();draw('#ss')};
    $('#sf').onchange=async e=>{const f=e.target.files[0],mo=Math.floor(n($('#sm').value));if(!f)return;
      if(!(mo>=1&&mo<=12)){e.target.value='';return toast('חודשים בשנה: מספר בין 1 ל-12')}
      try{const x=fromSacal(H.sacalRows(await H.readFile(f)));if(!box.isConnected||!alive())return;if(!x||!x.sum){e.target.value='';return toast('הקובץ לא נראה כמו קובץ SACAL. בחרו את הקובץ כפי שירד ממערכת המשרד')}
        const now={students:String(x.st),per:String(r2(x.sum/x.st*mo))},f1=v=>String(v||'').trim()?nf.format(n(v)):'—';
        if(['students','per'].some(k=>String(P.base[k]||'').trim()&&n(P.base[k])!==n(now[k]))&&!await MosditBookCheck.replace('להחליף את מה שרשום?',`רשום עכשיו: ${f1(P.base.students)} תלמידים, ${f1(P.base.per)} ₪ לתלמיד. לפי הקובץ: ${f1(now.students)} תלמידים, ${f1(now.per)} ₪ לתלמיד.`)){e.target.value='';return}
        if(!box.isConnected||!alive())return;
        fill({students:String(x.st),per:String(r2(x.sum/x.st*mo))},`מקובץ SACAL, חודש ${x.m}: ${nf.format(x.st)} תלמידים, ${H.ils(x.sum)} לחודש, כפול ${mo} חודשים. תלמיד שמופיע בכמה מסלולים נספר בכל אחד מהם, ואז מתקנים את המספר ביד.`)}
      catch(er){e.target.value='';toast(er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.')}};
    if($('#sb'))$('#sb').onchange=e=>{const b=budgets.find(x=>x.id===e.target.value);if(!b)return;const x=OrgBudget.summary(b),v=x.split||x.frame;if(!v)return toast('בתקציב הזה עוד אין סכומים');
      fill({fixed:String(r2(v))},`הוצאות קבועות מהתקציב השנתי של ${b.name}, ${b.year}: ${x.split?'סך החלקים':'המסגרת השנתית'}. אם התקציב כולל שכר, להוריד אותו מהסכום.`)};
    $('#so').onclick=()=>MosditExport.file({what:'תרחישי תקציב לשלוש שנים',name:'תרחישי-תקציב.xlsx',table:[['תרחיש','שנה','תלמידים','הכנסות','עלות שכר','שאר ההוצאות','הכנסות פחות הוצאות']].concat([['בלי שינוי',null]].concat(P.list.map(x=>[x.name||'בלי שם',x])).flatMap(([nm,x])=>run(P.base,x).map((y,i)=>[nm,yn(i),y.students,y.income,y.salary,y.other,y.left])))});
    $('#sp').onclick=()=>MosditExport.print('תרחישי תקציב לשלוש שנים',P.list.length);
    live();if(focus){const f=box.querySelector(focus);if(f){if(!f.matches('button,input,select'))f.tabIndex=-1;f.focus({preventScroll:true})}}}
  draw()}
window.MosditScenarios={reset(){gen++;D=null},board,plan,NAMES:Object.fromEntries([...BASE,...ROWS,...CLS].map(([k,l])=>[k,l])),clean,scenario,run,effects,check,fromSacal};
Object.assign(window.MosditCalcs,{scenarios});
})();
