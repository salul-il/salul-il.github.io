/* org-move.js: moving what is kept in this browser to the encrypted records of an institution on the server (M-077), screen #org-move.
   Three steps, each by a click: what would go up, the move itself, and deleting the copy of the browser. The same comparison runs
   before the move, after it, and once more right before a deletion. The server wins: what is already there is never written over,
   and what is different there is only reported. The copy in the browser stays until the user deletes it here, and that is possible
   only when everything in it was read back from the server and is the same.
   What is sent is made by the same code that the shared screens use (org-work.js, org-school.js, org-money.js). */
(function(){
"use strict";
let run=0;
const reset=()=>{run++};
const txt=v=>String(v??''),show=d=>txt(d).split('-').reverse().join('/');
const W=()=>window.MosditOrgWork,TT=()=>window.MosditTimetable,L=()=>window.LocalFiles;
/* writes back what is left of a list, or removes it when nothing is left. reset() of the screen drops its copy in memory */
const keep=async(clear,write)=>{clear();await write();clear()};   // the screen's own copy is dropped before and after
const blank=v=>!v.staff.length&&!v.classes.length&&!v.acts.length&&!v.std&&!(v.gan&&v.gan.gans.length);
const staffOf=D=>new Set(D?D.versions.flatMap(v=>v.staff.map(p=>p.id)):[]);

/* ---------- the kinds, in the order in which they go up ----------
   mod: the module on the server. kind: how the record is kept (org-work.js). local(user, mine, H): what this browser has of the
   chosen body, as such a record. list(S): what is counted and compared, [{k: key, t: content, n: name}].
   clash(k, server, more, local): why something that is not on the server cannot go up. join(server, local, add): puts the keys in add
   into the record. drop(user, S): takes S out of the browser */
const byId=(p,A,name)=>A.map(x=>({k:p+'|'+x.id,t:W().text(x),n:name(x)}));
const KINDS=[
  {mod:'schedule',name:'מערכת שעות',what:'גרסאות. טיוטה של שנה חדשה לא עולה',screen:'timetable',
    kind:{key:(d,h)=>h.vid,fresh:()=>({versions:[]}),parts:S=>S.versions.map(v=>({key:v.id,...MosditOrgSchool.toRow(v)})),make:A=>({versions:(TT().clean({v:1,versions:A.map(MosditOrgSchool.toVersion)})||{versions:[]}).versions})},
    async local(user,mine){const D=TT().clean(await L().getNote(user,'timetable'));return {versions:(D?D.versions:[]).filter(v=>!v.draft&&!blank(v)&&mine(v)).map(({inst,amuta,...v})=>({...v,staff:v.staff.map(({card,...p})=>p)}))}},
    /* links to staff cards and the mark of what teachers see exist only on the server */
    list:S=>S.versions.map(v=>{const r=MosditOrgSchool.toRow({...v,pub:false,staff:v.staff.map(({card,...p})=>p)});return {k:v.id,t:W().text([r.data,r.hidden]),n:'גרסה מ-'+show(v.from)}}),
    clash:(k,S,x,A)=>{const v=A.versions.find(o=>o.id===k);return S.versions.some(o=>o.from===v.from&&!blank(o))?'other':''},
    join(S,A,add){S.versions.push(...A.versions.filter(v=>add.has(v.id)))},
    async drop(user,S){const D=await L().getNote(user,'timetable'),off=new Set(S.versions.map(v=>v.id)),left=D.versions.filter(v=>!off.has(v.id));await keep(()=>{},()=>left.length?L().setNote(user,'timetable',{...D,versions:left}):L().delNote(user,'timetable'))}},
  {mod:'budgets',name:'תקציב שנתי ופעילויות',what:'תקציבים. טיוטה של שנה חדשה לא עולה',screen:'orgbudget',
    kind:{key:d=>OrgBudget.yearKey(d.name),fresh:()=>({list:[]}),parts:S=>S.list.map(b=>{const {data,hidden}=MosditOrgMoney.toRow(b);return {key:OrgBudget.yearKey(b.year),data,hidden}}),make:A=>({list:A.map(x=>MosditOrgMoney.toBudget({...x,id:x.key},''))})},
    async local(user,mine){return {list:((await L().getNote(user,'orgbudget'))||[]).filter(b=>!b.draft&&mine(b))}},
    list:S=>S.list.map(b=>{const {data,hidden}=MosditOrgMoney.toRow(b);return {k:OrgBudget.yearKey(b.year),t:W().text([{...data,name:''},hidden]),n:'תקציב '+b.year}}),
    join(S,A,add){const seen=new Set();S.list.push(...A.list.filter(b=>{const k=OrgBudget.yearKey(b.year);return add.has(k)&&!seen.has(k)&&seen.add(k)}))},
    async drop(user,S){const off=new Set(S.list.map(b=>b.id)),left=(await L().getNote(user,'orgbudget')).filter(b=>!off.has(b.id));await keep(OrgBudget.reset,()=>left.length?L().setNote(user,'orgbudget',left):L().delNote(user,'orgbudget'))}},
  {mod:'absences',name:'היעדרויות ומילוי מקום',what:'היעדרויות, מחליפים, ממלאי מקום מבחוץ וימים בלי לימודים',screen:'absence',needs:'schedule',gone:'הבחירה את מי להציע כמחליף, אם היא שונה ממה שנקבע בשרת',
    /* an absence has only the id of a person, so it belongs to the body whose timetable has that person */
    async local(user,mine){const A=MosditAbsence.clean(await L().getNote(user,'absence')),D=TT().clean(await L().getNote(user,'timetable'));if(!A)return MosditAbsence.fresh();
      const who=staffOf(D&&{versions:D.versions.filter(mine)}),others=staffOf(D&&{versions:D.versions.filter(v=>!mine(v))}),alone=!others.size;
      A.rows=A.rows.filter(r=>who.has(r.who)||alone);MosditAbsence.trim(A);const used=new Set(Object.values(A.covers).map(c=>c.by));if(!alone)A.ext=A.ext.filter(x=>used.has('x:'+x.id));A.alone=alone;A.names=new Map(D?D.versions.flatMap(v=>v.staff.map(p=>[p.id,p.name])):[]);return A},
    more:async org=>staffOf(await MosditOrgSchool.read(org)),
    list:S=>{const n=r=>'היעדרות של '+(S.names&&S.names.get(r.who)||'עובד שהוסר')+' מ-'+show(r.from),R=new Map(S.rows.map(r=>[r.id,r]));
      return [...byId('r',S.rows,n),...Object.entries(S.covers).map(([k,c])=>({k:'c|'+k,t:W().text(c),n:'מחליף ב-'+show(k.split('|')[1])+', '+n(R.get(k.split('|')[0]))})),...byId('e',S.ext,x=>'ממלא מקום: '+x.name),...S.off.map(o=>({k:'o|'+[o.from,o.to,o.name].join('|'),t:'',n:'יום בלי לימודים: '+(o.name||show(o.from))}))]},
    clash:(k,S,staff,A)=>{const [p,id]=k.split('|');if(p==='e'||p==='o')return '';if(S.rows.some(r=>r.id===id))return '';const r=A.rows.find(x=>x.id===id);return !staff.has(r.who)?'wait':MosditAbsence.overlap(S,r)?'other':''},
    join(S,A,add,first){const on=(p,x)=>add.has(p+'|'+x.id);S.rows.push(...A.rows.filter(r=>on('r',r)));Object.entries(A.covers).forEach(([k,c])=>{if(add.has('c|'+k))S.covers[k]=c});S.ext.push(...A.ext.filter(x=>on('e',x)));
      S.off.push(...A.off.filter(o=>add.has('o|'+[o.from,o.to,o.name].join('|'))));S.off.sort((a,b)=>a.from<b.from?-1:1);if(first)for(const k of ['offer','ind','admin','nos'])if(A[k]!==undefined)S[k]=A[k]},
    async drop(user,S){const D=await L().getNote(user,'absence'),off=new Set(S.rows.map(r=>r.id));D.rows=D.rows.filter(r=>!off.has(r.id));for(const k of Object.keys(D.covers))if(off.has(k.split('|')[0]))delete D.covers[k];await keep(()=>{},()=>D.rows.length||!S.alone?L().setNote(user,'absence',D):L().delNote(user,'absence'))}},
  {mod:'forecasts',name:'תרחישים לשלוש שנים',what:'התוכנית של המוסד',screen:'scenarios',
    async local(user,mine,H,tag){const D=MosditScenarios.clean(await L().getNote(user,'scenarios')),key=[tag.inst||tag.amuta||'-','-'].find(k=>D[k]&&(k!=='-'||mine({})));return {plan:key?D[key]:null,key}},
    kind:null,list:S=>{const p=S.plan||S;return p.base&&Object.values(p.base).some(v=>txt(v).trim())?[{k:'plan',t:W().text([txt(p.year),p.base,p.src,p.list]),n:'התוכנית מ-'+(MosditCohort.HEB[p.year]||p.year)}]:[]},
    join(S,A){const {cur,...p}=A.plan;Object.assign(S,JSON.parse(JSON.stringify(p)))},
    async drop(user,S){const D=await L().getNote(user,'scenarios');delete D[S.key];await keep(MosditScenarios.reset,()=>Object.keys(D).length?L().setNote(user,'scenarios',D):L().delNote(user,'scenarios'))}},
  {mod:'banks',name:'בנקים והתחייבויות',what:'יתרה לכל חשבון, מה שצפוי והתחייבויות. תנועות הבנק לא עולות',screen:'cash',gone:'תנועות הבנק שנקלטו מדפי הבנק. הן לא נשמרו בשרת, ואפשר לקלוט שוב את הדפים',
    async local(user,mine,H){const D={...MosditCash.fresh(),...(await L().getNote(user,'cash')||{})},docs=MosditCommit.fromDocs(H.items('docs')),day=new Date().toISOString().slice(0,10);
      return {...D,accounts:D.accounts.filter(mine),plan:D.plan.filter(mine),commits:(D.commits||[]).filter(mine).map(c=>({...c,end:MosditCommit.state(c,day,docs).end}))}},
    list(S){const [a,p,c]=W().K.banks.parts(S).map(x=>x.hidden);return [...byId('a',a.accounts,x=>'חשבון '+x.name),...byId('p',p.plan,x=>'שורה צפויה: '+(x.name||x.amount)),...byId('c',c.commits,x=>'התחייבות: '+x.name)]},
    clash:(k,S,x,A)=>k[0]==='a'&&S.accounts.some(o=>o.name===A.accounts.find(a=>'a|'+a.id===k).name)?'other':'',
    join(S,A,add,first){for(const [p,f] of [['a','accounts'],['p','plan'],['c','commits']])S[f].push(...A[f].filter(x=>add.has(p+'|'+x.id)));if(first)S.end=A.end},
    async drop(user,S){const D=await L().getNote(user,'cash');for(const f of ['accounts','plan','commits']){const off=new Set(S[f].map(x=>x.id));D[f]=(D[f]||[]).filter(x=>!off.has(x.id))}await keep(MosditCash.reset,()=>D.accounts.length+D.plan.length+D.commits.length?L().setNote(user,'cash',D):L().delNote(user,'cash'))}},
  {mod:'fees',name:'תשלומי הורים',what:'רשימות, תלמידים, חיובים, תשלומים ופניות. שמות המשלמים כפי שהם בדף הבנק נשארים בדפדפן',screen:'parents',
    async local(user,mine){const D=await L().getNote(user,'parents');return {sets:Array.isArray(D)?MosditParents.load({kind:'parents',sets:D}).filter(mine).map(({inst,amuta,...s})=>s):[]}},
    list:S=>S.sets.flatMap(s=>{const n=s.name+' '+s.year,kid=new Map(s.kids.map(k=>[k.id,k.name]));return [{k:'s|'+s.id,t:W().text([s.name,s.year]),n:'רשימה: '+n},...byId('k|'+s.id,s.kids,x=>'תלמיד: '+x.name),...byId('c|'+s.id,s.charges,x=>'חיוב: '+x.name),
      ...Object.entries(s.over).map(([k,v])=>({k:'o|'+s.id+'|'+k,t:txt(v),n:'סכום אישי: '+kid.get(k.split('|')[0])})),...byId('p|'+s.id,s.pays,x=>'תשלום של '+kid.get(x.kid)+' מ-'+show(x.date)),
      ...byId('f|'+s.id,s.calls||[],x=>'פנייה מ-'+show(x.at)),...(s.off||[]).map(k=>({k:'b|'+s.id+'|'+k,t:'',n:'הפקדה מ-'+show(k.slice(0,10))+' שהתשלום שלה נמחק'}))]}),
    /* another list of the same year under another id: the two are not mixed */
    clash:(k,S,x,A)=>{const id=k.split('|')[1],s=A.sets.find(o=>o.id===id);return S.sets.some(o=>o.id!==id&&o.name===s.name&&o.year===s.year)?'other':''},
    join(S,A,add){for(const s of A.sets){let o=S.sets.find(x=>x.id===s.id);if(!o){if(!add.has('s|'+s.id))continue;o={id:s.id,name:s.name,year:s.year,kids:[],charges:[],over:{},pays:[]};S.sets.push(o)}
      for(const [p,f] of [['k','kids'],['c','charges'],['p','pays']])o[f].push(...s[f].filter(x=>add.has([p,s.id,x.id].join('|'))));for(const [k,v] of Object.entries(s.over))if(add.has(['o',s.id,k].join('|')))o.over[k]=v;
      const calls=(s.calls||[]).filter(x=>add.has('f|'+s.id+'|'+x.id)),off=(s.off||[]).filter(k=>add.has('b|'+s.id+'|'+k));if(calls.length)o.calls=[...(o.calls||[]),...calls];if(off.length)o.off=[...(o.off||[]),...off]}},
    async drop(user,S){await W().payers(user,S.sets);const off=new Set(S.sets.map(s=>s.id)),left=(await L().getNote(user,'parents')).filter(s=>!off.has(s.id));await keep(MosditParents.reset,()=>left.length?L().setNote(user,'parents',left):L().delNote(user,'parents'))}}];
const kindOf=k=>k.kind||W().K[k.mod];

/* ---------- the comparison, the same one before and after ----------
   same: also on the server. add: only here. other: the server has something else in its place. wait: needs the timetable first */
function compare(k,S,A,more){const on=new Map(k.list(S).map(e=>[e.k,e.t])),seen=new Set(),r={total:0,same:[],add:[],other:[],wait:[],server:on.size};
  for(const e of k.list(A)){r.total++;const twice=seen.has(e.k);seen.add(e.k);r[twice?'other':on.has(e.k)?on.get(e.k)===e.t?'same':'other':(k.clash&&k.clash(e.k,S,more,A))||'add'].push(e)}
  return r}
const whole=r=>r.total>0&&r.same.length===r.total;
async function check(k,org,A,why='view'){const w=await W().open(k.mod,org,kindOf(k),why),more=k.more?await k.more(org):null;return {w,more,r:compare(k,w.S,A,more)}}
/* adds what is missing, reads it all back and compares again */
async function send(k,org,A){const {w,r}=await check(k,org,A,'edit');if(w.lost)throw new Error('lost');
  if(r.add.length){k.join(w.S,JSON.parse(JSON.stringify(A)),new Set(r.add.map(e=>e.k)),!w.base.size);await W().save(k.mod,org,w,kindOf(k))}
  return (await check(k,org,A)).r}

/* ---------- screen ---------- */
const say=e=>e&&e.message==='lost'?'בשרת יש חלק שלא נפתח, ולכן לא מעלים עליו. פונים למנהל המערכת.':MosditVault.heb(e);
/* the body that the browser's data belongs to. null: there are several, and one has to be chosen in the top bar */
async function bodyOf(user,H){const S=MosditScope,D=TT().clean(await L().getNote(user,'timetable')),C=await L().getNote(user,'cash')||{},P=await L().getNote(user,'parents'),B=await L().getNote(user,'orgbudget');
  const all=[...(D?D.versions.filter(v=>!blank(v)):[]),...(B||[]),...(C.accounts||[]),...(C.plan||[]),...(C.commits||[]),...(P||[])],tag=S.mark(),me=S.bodyOf(tag);
  const mine=me?x=>S.bodyOf(x)===me||!S.bodyOf(x)&&S.mine(x):S.split()?x=>!S.bodyOf(x):()=>true;   // the exact body: an association does not bring its institutions along
  const only=S.bodies(all),own=me||(only.length===1?only[0]:'');
  return !me&&!S.split()&&only.length>1?{ask:all}:{mine,tag,name:me?S.name():'',inst:own.startsWith('i:')?own.slice(2):''}}

async function page(m,H){const {esc,toast,nf0}=H,me=++run,orgs=MosditShared.moves(),alive=()=>me===run&&m.isConnected;
  m.innerHTML='<h1>העברה מהדפדפן לשרת</h1><p class="lead">מה שנשמר עד עכשיו רק בדפדפן הזה עובר לשמירה המשותפת והמוצפנת של המוסד. קודם רואים מה יעלה, אחר כך מעלים, ובסוף משווים. ההעתק בדפדפן נשאר עד שמוחקים אותו כאן.</p><div id="mv"><p class="note">טוען…</p></div>';
  const box=m.querySelector('#mv');let user,B;
  try{if(!L().available())throw 0;user=await Backend.uid();B=await bodyOf(user,H)}catch(e){if(alive())box.innerHTML='<div class="empty">הדפדפן לא מאפשר לקרוא את מה ששמור בו.</div>';return}
  if(!alive())return;if(B.ask){box.innerHTML=MosditScope.ask(B.ask);return}
  const others=[['payees','payments','ספקים ומוטבים'],['team','people','פרטי עובדים'],['pupils','students','מצבת תלמידים']].filter(([x])=>MosditVault.has(x));
  let O=orgs[0],R=null,before=null;   // R: by module, {A the browser's copy, r the comparison, err}
  /* the two have a code, and it is not the same one: this is the data of another institution */
  const wrong=()=>!!(B.inst&&O.code&&B.inst!==O.code);
  const mods=()=>KINDS.filter(k=>O.mods.includes(k.mod)),$=s=>box.querySelector(s);
  async function act(fn,wait){const bs=[...box.querySelectorAll('button,input,select')].filter(b=>!b.disabled);bs.forEach(b=>{b.disabled=true});$('#mvm').textContent=wait;try{await fn()}catch(e){if(alive())$('#mvm').textContent=say(e)}finally{bs.forEach(b=>{b.disabled=false})}}
  async function look(){const out={};for(const k of mods()){const A=await k.local(user,B.mine,H,B.tag);if(!alive())return;if(!k.list(A).length){out[k.mod]={A,r:{total:0}};continue}
      try{if(k.needs&&!MosditVault.can(k.needs,O.id))throw new Error('not allowed');out[k.mod]={A,...await check(k,O.id,A)}}catch(e){out[k.mod]={A,err:say(e)}}if(!alive())return}
    R=out}
  function draw(msg=''){const K=mods(),rows=R?K.map(k=>({k,...R[k.mod]})).filter(x=>x.err||x.r.total):[],up=rows.reduce((n,x)=>n+(x.r?x.r.add.length:0),0),odd=rows.flatMap(x=>x.r?[...x.r.other.map(e=>[x.k,e,'בשרת רשום משהו אחר, והוא לא הוחלף']),...x.r.wait.map(e=>[x.k,e,'העובד לא נמצא במערכת השעות שבשרת. קודם מעלים את מערכת השעות'])]:[]);
    box.innerHTML=`<div class="panel"><div class="fl"><label class="f">המוסד בשרת<select id="mvo">${orgs.map(o=>`<option value="${esc(o.id)}" ${o===O?'selected':''}>${esc(o.name)}</option>`).join('')}</select></label></div>
       <p>${B.name?`מהדפדפן הזה עולה רק מה ששייך ל${esc(B.name)}, לפי הבחירה בראש המסך.`:'מהדפדפן הזה עולה כל מה ששמור במסכים שברשימה.'}</p><div class="row"><button class="btn${R?' g':''}" type="button" id="mvc">${R?'בדיקה מחדש':'מה יעלה?'}</button></div><p class="note" id="mvm" role="status">${esc(msg)}</p><p class="note">הבדיקה פותחת את מה שכבר נמצא בשרת, ונרשמת ביומן של המוסד. היא לא משנה דבר.</p></div>
     ${!R?'':!rows.length?'<div class="empty sec">אין בדפדפן הזה נתונים להעברה.</div>':`<div class="sec"><h2>${before?'השוואה אחרי ההעלאה':'מה יעלה'}</h2><div class="scroll"><table class="rt"><thead><tr><th>מה</th><th class="n">בדפדפן</th>${before?'<th class="n">היו בשרת קודם</th>':''}<th class="n">זהים בשרת</th><th class="n">${before?'עוד לא בשרת':'יעלו'}</th><th class="n">שונים</th><th>מצב</th></tr></thead><tbody>${rows.map(({k,r,err})=>`<tr><td><a href="#${k.screen}">${k.name}</a><br><small class="note">${k.what}</small></td>${err?`<td colspan="${before?6:5}">${esc(err)}</td>`:`<td class="n">${nf0.format(r.total)}</td>${before?`<td class="n">${nf0.format(before[k.mod]??0)}</td>`:''}<td class="n">${nf0.format(r.same.length)}</td><td class="n">${nf0.format(r.add.length+r.wait.length)}</td><td class="n">${nf0.format(r.other.length)}</td>
        <td>${whole(r)?`<b>הכול בשרת, זהה.</b><br><button class="btn g" type="button" data-off="${k.mod}">מחיקה מהדפדפן</button>`:r.add.length?'מחכה להעלאה':'חלק לא עלה, ולכן ההעתק בדפדפן נשאר'}</td>`}</tr>`).join('')}</tbody></table></div>
       ${odd.length?`<details class="sec"><summary>${nf0.format(odd.length)} רישומים שלא עולים, ולמה</summary>${MosditExport.cut('ul class="vlist"',odd,100,([k,e,why])=>`<li>${k.name}, ${esc(e.n)}: ${why}.</li>`)}${odd.length>100?`<p class="note" data-short>ועוד ${nf0.format(odd.length-100)}.</p>`:''}<p class="note">מתקנים במסך המשותף או במסך של הדפדפן, ובודקים מחדש.</p></details>`:''}
       ${up&&wrong()?`<p class="unote" role="alert">לא מעלים: הנתונים שנבחרו הם של מוסד ${esc(B.inst)}, והמוסד שנבחר בשרת, ${esc(O.name)}, הוא מוסד ${esc(O.code)}. בוחרים את אותו מוסד בראש המסך ובשרת.</p>`:up?`<div class="panel sec"><label class="check"><input type="checkbox" id="mvs"><span>הנתונים שבדפדפן${B.name?`, של ${esc(B.name)},`:''} הם של ${esc(O.name)}, ומי שהורשה במוסד יראה אותם</span></label><div class="row"><button class="btn" type="button" id="mvu" disabled>העלאת ${nf0.format(up)} רישומים לשרת</button></div><p class="note">מה שכבר נמצא בשרת לא משתנה.</p></div>`:''}</div>`}
     ${others.length?`<div class="sec panel"><h2>עוברים במסך שלהם</h2><p class="note">הנתונים האלה נפתחים בדפדפן מקובץ מוצפן, ולכן פותחים אותם קודם ומעבירים מהמסך המשותף.</p><ul class="vlist">${others.map(([mod,s,n])=>`<li>${n}: פותחים את <a href="#${s}">המסך בדפדפן</a>, ואז עוברים אל <a href="#${mod}">המסך המשותף</a>.</li>`).join('')}</ul></div>`:''}`;
    $('#mvo').onchange=e=>{O=orgs.find(o=>o.id===e.target.value);R=before=null;draw();$('#mvo').focus()};
    $('#mvc').onclick=()=>act(async()=>{before=null;await look();if(alive())draw('הבדיקה הסתיימה.')},'בודק מול השרת…');
    const s=$('#mvs'),u=$('#mvu');if(s)s.onchange=()=>{u.disabled=!s.checked};
    if(u)u.onclick=()=>act(async()=>{const was={},bad=[];
      for(const k of mods()){const x=R[k.mod];if(!x.r||!x.r.total)continue;was[k.mod]=x.r.server;if(!x.r.add.length&&!x.r.wait.length)continue;
        try{const A=await k.local(user,B.mine,H,B.tag);x.r=await send(k,O.id,A);x.A=A}catch(e){bad.push(k.name+': '+say(e))}if(!alive())return}
      await look();if(!alive())return;before=was;draw(bad.length?'לא הכול עלה. '+bad.join(' '):'ההעלאה הסתיימה, והנתונים נקראו שוב מהשרת והושוו.');toast(bad.length?'חלק מהנתונים לא עלו':'הנתונים עלו לשרת')},'מעלה ומשווה…');
    box.querySelectorAll('[data-off]').forEach(b=>b.onclick=()=>{const k=KINDS.find(x=>x.mod===b.dataset.off),n=R[k.mod].r.total;
      MosditAccountData.confirmStep({title:`למחוק מהדפדפן: ${k.name}?`,yes:'מחיקה מהדפדפן',gone:[`${nf0.format(n)} רישומים מהדפדפן הזה, של ${B.name||O.name}`,...(k.gone?[k.gone]:[])],stays:`מה שבשרת של ${O.name} נשאר. לפני המחיקה הנתונים מושווים לשרת פעם נוספת. מומלץ להוריד קודם גיבוי, במסך „גיבוי הדפדפן ושחזור”.`,
        /* compared once more: somebody may have changed the server, or this browser, since the table was drawn */
        async run(){const A=await k.local(user,B.mine,H,B.tag),{r}=await check(k,O.id,A);if(!alive())return;if(!whole(r)){await look();if(alive())draw('דבר לא נמחק: מה שבדפדפן כבר לא זהה למה שבשרת.');return}
          if(k.mod==='schedule'){const ids=staffOf(A),X=MosditAbsence.clean(await L().getNote(user,'absence'));if(X&&X.rows.some(o=>ids.has(o.who))){draw('דבר לא נמחק: ההיעדרויות בדפדפן נשענות על מערכת השעות. קודם מעבירים ומוחקים אותן.');return}}
          await k.drop(user,A);toast('נמחק מהדפדפן');await look();if(alive())draw(k.name+': ההעתק בדפדפן נמחק. הנתונים בשרת.')}},b)})}
  draw()}

window.MosditOrgMove=Object.freeze({reset,page,KINDS,compare});
})();
