/* org-work.js: the rest of the working data that an institution shares on the server, encrypted (M-077): absences and stand-ins
   (absences), the estimates for three years (forecasts), balances and commitments (banks), and parents' payments (fees).
   Nothing is calculated here: each screen is the board of the browser's own screen (absence.js, scenarios.js, cashflow.js,
   parents.js), and this file opens, compares and saves. The frame, the permissions and the manager's part come from org-vault.js.
   A record is kept in parts, so that two people who work on different months do not disturb each other. A part is
   {key, data, hidden}: data.name is the key, and hidden is what supabase/functions/org-vault/core.mjs accepts for it.
   What was opened and what was not saved yet are in the page's memory only. */
(function(){
"use strict";
const ROWS=100,CHARS=1200000;
let W={};   // by module and institution: {S the record, base, dirty}. Kept between screens until sign-out
const reset=()=>{W={}};
addEventListener('beforeunload',e=>{if(Object.values(W).some(x=>x.dirty))e.preventDefault()});
const txt=v=>String(v??''),show=d=>txt(d).split('-').reverse().join('/');

/* The same content gives the same text: keys are sorted, and what the server does not keep (empty fields) is left out */
const plain=v=>Array.isArray(v)?v.map(plain):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,plain(v[k])]).filter(([,x])=>x!==''&&x!==undefined&&x!==null)):v;
const text=v=>JSON.stringify(plain(v));
const same=(a,b)=>text(a)===text(b);
const pick=(o,ks)=>Object.fromEntries(ks.filter(k=>o[k]!==undefined&&o[k]!==null).map(k=>[k,o[k]]));
const hid=(L,k)=>((L.find(x=>x.key===k)||{}).hidden)||{};

/* ---------- the four records ----------
   fresh(): an empty record. parts(S): its parts, the main one first. make(parts): the record from the parts */
const K={
  absences:{fresh:()=>MosditAbsence.fresh(),
    parts(S){const by=new Map(),mo=new Map(S.rows.map(r=>[r.id,r.from.slice(0,7)])),of=k=>{if(!by.has(k))by.set(k,{rows:[],covers:{}});return by.get(k)};
      S.rows.forEach(r=>of(r.from.slice(0,7)).rows.push(r));Object.entries(S.covers).forEach(([k,c])=>{const m=mo.get(k.split('|')[0]);if(m)of(m).covers[k]=c});
      return [{key:'set',data:{},hidden:{set:pick(S,['ext','off','offer','ind','admin','nos'])}},...[...by].map(([key,hidden])=>({key,data:{},hidden}))]},
    make(L){const M=L.filter(x=>x.key!=='set').map(x=>x.hidden);
      const S=MosditAbsence.clean({...MosditAbsence.fresh(),...(hid(L,'set').set||{}),rows:M.flatMap(x=>x.rows||[]),covers:Object.assign({},...M.map(x=>x.covers||{}))});S.rows.sort((a,b)=>a.from<b.from?-1:1);return S}},
  forecasts:{fresh:()=>MosditScenarios.plan(MosditCohort.schoolYear(new Date())),
    parts:S=>[{key:'plan',data:{year:txt(S.year)},hidden:pick(S,['base','src','list'])}],
    make(L){const x=L.find(p=>p.key==='plan');return x&&MosditScenarios.clean({x:{...x.hidden,year:x.data.year,cur:0}}).x||this.fresh()}},
  banks:{fresh:()=>MosditCash.fresh(),
    /* a balance and its date only. The movements and their texts never leave the page */
    parts:S=>[{key:'accounts',data:{},hidden:{accounts:S.accounts.map(a=>{const b=MosditCash.balance(a);return {id:a.id,name:a.name,line:a.line||0,...(b?{bal:b.bal,date:b.date}:{})}}),end:S.end}},
      {key:'plan',data:{},hidden:{plan:S.plan.map(l=>({...pick(l,['id','dir','kind','name','amount','freq']),src:/^(mitar|c:[\w-]{1,40})$/.test(l.src)?l.src:'',...(l.freq==='o'?{date:l.date}:pick(l,['day','from','to','step']))}))}},
      {key:'commits',data:{},hidden:{commits:S.commits.map(c=>({...pick(c,['id','type','name','end','after','before','amount','freq','pay']),freq:txt(c.freq)}))}}],
    make(L){const a=hid(L,'accounts');return {...MosditCash.fresh(),end:a.end||'school',accounts:(a.accounts||[]).map(x=>({id:x.id,name:txt(x.name),line:x.line||0,rows:[],manual:x.date?{bal:x.bal,date:x.date}:null})),
      plan:(hid(L,'plan').plan||[]).map(l=>({name:'',src:'',...(l.freq==='o'?{}:{from:'',to:''}),...l})),commits:(hid(L,'commits').commits||[]).map(c=>({name:'',end:'',pay:'',...c}))}}},
  /* a list of one institution and year, and in it the payments of each month, the contacts with parents (collect.js) and the deposits whose
     payment was deleted (parents-bank.js). payers, the names as the bank writes them, is not a part: it stays in the browser */
  fees:{fresh:()=>({sets:[]}),
    parts:S=>S.sets.flatMap(s=>{const by=new Map(),put=(d,k,x)=>{const m=d.slice(0,7);if(!by.has(m))by.set(m,{pays:[]});const o=by.get(m);(o[k]=o[k]||[]).push(x)};
      s.pays.forEach(p=>put(p.date,'pays',p));(s.calls||[]).forEach(c=>put(c.at,'calls',c));(s.off||[]).forEach(k=>put(k,'off',k));
      return [{key:s.id,data:{title:s.name,year:s.year},hidden:pick(s,['kids','charges','over'])},...[...by].map(([m,hidden])=>({key:s.id+'/'+m,data:{month:m},hidden}))]}),
    make:L=>({sets:MosditParents.load({kind:'parents',sets:L.filter(x=>!x.key.includes('/')).map(x=>{const M=L.filter(y=>y.key.startsWith(x.key+'/')),all=k=>M.flatMap(y=>y.hidden[k]||[]);return {id:x.key,name:x.data.title,year:x.data.year,...x.hidden,pays:all('pays'),calls:all('calls'),off:all('off')}})})})}};
/* The payers of the lists on the server, in this browser only: the note 'payers', {list: payers}. Adds those of the given lists. gone: lists that were deleted */
async function payers(user,sets,gone=[]){const l=sets.filter(s=>(s.payers||[]).length);if(!l.length&&!gone.length)return;const was=await LocalFiles.getNote(user,'payers')||{},D={...was};
  l.forEach(s=>{D[s.id]=s.payers});gone.forEach(k=>{delete D[k]});if(text(D)!==text(was))await(Object.keys(D).length?LocalFiles.setNote(user,'payers',D):LocalFiles.delNote(user,'payers'))}
const mainFirst=L=>[...L].sort((a,b)=>txt(a.key).includes('/')-txt(b.key).includes('/'));
const json=p=>text([p.data,p.hidden]);
/* how many entries a part holds, to know that some of what the server has could not be shown */
const size=v=>Array.isArray(v)?v.length+v.reduce((n,x)=>n+size(x),0):v&&typeof v==='object'?Object.entries(v).reduce((n,[k,x])=>n+size(x)+(/^(covers|over)$/.test(k)?Object.keys(x||{}).length:0),0):0;
const partsOf=(kind,S)=>mainFirst(kind.parts(S)).map(p=>({...p,json:json(p)}));

/* ---------- opening and saving, also for the move from the browser (org-move.js) ---------- */
const caller=(mod,org)=>(action,o)=>Backend.vaultCall({action,module:mod,org,...o});
/* everything of one kind. lost: parts that did not open, or that the record could not use. They are left on the server as they are */
async function open(mod,org,kind=K[mod],why='view'){const call=caller(mod,org),l=(await call('list')).rows,ids=l.filter(r=>r.data).map(r=>r.id),h=new Map(ids.length?(await call('open',{ids,why})).rows.map(x=>[x.id,x]):[]);
  const seen=new Set(),L=[];for(const r of l){const x=r.data&&h.get(r.id);if(!x)continue;const key=kind.key?kind.key(r.data,x.hidden):r.data.name;if(!seen.has(key)){seen.add(key);L.push({key,id:r.id,rev:x.rev,data:r.data,hidden:x.hidden})}}
  const S=L.length?kind.make(L):kind.fresh(),now=new Map(partsOf(kind,S).map(p=>[p.key,p])),used=L.filter(x=>now.has(x.key));
  return {S,base:new Map(used.map(x=>[x.key,{id:x.id,rev:x.rev,json:now.get(x.key).json}])),dirty:false,lost:l.length-used.length,
    ids:new Set(l.map(r=>r.id)),less:used.reduce((n,x)=>n+Math.max(0,size(x.hidden)-size(now.get(x.key).hidden)),0)}}
/* what a save would write, and what it would delete. A part that says no more than an empty record is not written the first time */
function pending(w,kind){const L=partsOf(kind,w.S),none=new Map(partsOf(kind,kind.fresh()).map(p=>[p.key,p.json]));
  return {put:L.filter(p=>{const b=w.base.get(p.key);return b?b.json!==p.json:none.get(p.key)!==p.json}),off:[...w.base.keys()].filter(k=>!L.some(p=>p.key===k))}}
const isDirty=(w,kind)=>{const x=pending(w,kind);return x.put.length+x.off.length>0};
/* All of it in one call, which the database takes whole or not at all. Only a very large change is split */
async function save(mod,org,w,kind=K[mod]){const {put,off}=pending(w,kind),call=caller(mod,org),groups=[];let size=0;
  for(const p of put){const n=p.json.length*1.1+300;if(!groups.length||size+n>CHARS||groups[groups.length-1].length>=ROWS){groups.push([]);size=0}groups[groups.length-1].push(p);size+=n}
  /* a whole list goes only when nobody added another month to it since it was opened: that month would be left without its list */
  if(mod==='fees'&&off.some(k=>!k.includes('/'))&&(await call('list')).rows.some(r=>!w.ids.has(r.id)))throw new Error('changed meanwhile');
  for(const g of groups){const out=(await call('save',{rows:g.map(p=>{const b=w.base.get(p.key);return {...(b?{id:b.id,rev:b.rev}:{}),data:{name:p.key,...p.data},hidden:p.hidden}})})).rows;
    out.forEach((r,i)=>{w.base.set(g[i].key,{id:r.id,rev:r.rev,json:g[i].json});w.ids.add(r.id)})}
  for(let i=0;i<off.length;i+=ROWS){const some=off.slice(i,i+ROWS);await Backend.vaultDelete(org,mod,some.map(k=>w.base.get(k).id),some.map(k=>w.base.get(k).rev));some.forEach(k=>w.base.delete(k))}
  w.dirty=isDirty(w,kind);return put.length+off.length}

/* ---------- the screens ---------- */
/* For somebody who may only look: what changes the record is taken out of the page whenever the board draws it. The server refuses anyway */
function lookOnly(el,cut,off){const go=()=>{el.querySelectorAll(cut).forEach(x=>x.remove());el.querySelectorAll(off).forEach(x=>{x.disabled=true})};new MutationObserver(go).observe(el,{childList:true,subtree:true});go()}
const NO='לא כותבים כאן מידע רפואי, מספרי זהות, פרטי בנק או פרטי אשראי.',KEEP='השינויים נשמרים בשרת רק בלחיצה על „שמירה בשרת”.';
const U={
  absences:{lead:'ההיעדרויות ומילוי המקום נשמרים מוצפנים בשרת ומשותפים למי שמנהל המוסד הרשה. רושמים סוג בלבד: בלי סיבה, בלי פרטים רפואיים ובלי אישורים.',holds:'ויש בו את ההיעדרויות של כל העובדים',from:['absence','היעדרויות ומילוי מקום'],
    cut:'#af0,#an,[data-ed],[data-rx],[data-ab=set],.sec:has(>.abd [data-fs])',off:'[data-cv],[data-no]',
    /* the names and the hours are in the timetable of the institution, and it is opened for whoever may see it */
    async before(O){if(!MosditVault.can('schedule',O.id))return {no:'המסך הזה עובד לפי מערכת השעות של המוסד, וצריך הרשאה גם אליה. פונים למנהל המוסד.'};
      const D=await MosditOrgSchool.read(O.id);if(!D||!D.versions.some(v=>v.staff.length))return {no:'<a href="#schedule">במערכת השעות של המוסד</a> עוד אין עובדים. קודם שומרים אותה, ואחר כך רושמים כאן היעדרויות.'};return {T:D}},
    board(el,w,X,H){MosditAbsence.board(el,{T:X.T,D:w.S,hidden:new Set(),org:true,store:X.store},H)},
    file(S,{T}){const n=new Map(T.versions.flatMap(v=>v.staff.map(p=>[p.id,p.name]))),who=i=>n.get(i)||'עובד שהוסר מהמערכת',x=new Map(S.ext.map(p=>['x:'+p.id,p.name+' (מבחוץ)'])),r=new Map(S.rows.map(a=>[a.id,a]));
      return ['היעדרויות ומילוי מקום',[['רישום','עובד','סוג','מתאריך','עד תאריך','משעה','עד שעה','מחליף'],...S.rows.map(a=>['היעדרות',who(a.who),MosditAbsence.TYN[a.type],show(a.from),show(a.to),a.h1||'',a.h2||'','']),
        ...Object.entries(S.covers).map(([k,c])=>{const [a,d,h]=k.split('|');return ['מילוי מקום',who(r.get(a).who),'',show(d),show(d),+h,+h,c.by==='-'?'בלי מחליף':x.get(c.by)||who(c.by)]}),...S.off.map(o=>['יום בלי לימודים','',o.name,show(o.from),show(o.to),'','',''])]]},
    part:k=>k==='set'?'הגדרות':'היעדרויות '+show(k)},
  forecasts:{lead:'התרחישים לשלוש שנים נשמרים מוצפנים בשרת ומשותפים למי שמנהל המוסד הרשה. תוכנית אחת לכל מוסד.',holds:'ויש בו את כל ההנחות',from:['scenarios','תרחישים לשלוש שנים'],
    cut:'#sa,#sc,#sx,details',off:'[data-s],#sy',
    async before(O){let budgets=[];if(MosditVault.can('budgets',O.id))try{budgets=await MosditOrgMoney.read(O)}catch(e){}return {budgets}},
    board(el,w,X,H){MosditScenarios.board(el,{P:w.S,budgets:X.budgets,store:X.store,alive:X.alive,head:X.where},H)},
    file:S=>['תרחישים לשלוש שנים',[['שנת הבסיס','תרחיש','הנחה','שנה 1','שנה 2','שנה 3'],...Object.entries(S.base).map(([k,v])=>[S.year,'המצב היום',MosditScenarios.NAMES[k],MosditVault.amt(v),'','']),...S.list.flatMap(s=>Object.keys(MosditScenarios.NAMES).filter(k=>k in s).map(k=>[S.year,s.name,MosditScenarios.NAMES[k],...[].concat(s[k]).map(MosditVault.amt),...(Array.isArray(s[k])?[]:['',''])]))]],
    part:()=>'התוכנית'},
  banks:{lead:'היתרות, מה שצפוי להיכנס ולצאת וההתחייבויות נשמרים מוצפנים בשרת ומשותפים למי שמנהל המוסד הרשה. בשרת נשמרות יתרה ותאריך בלבד: בלי תנועות ובלי מספרי חשבון.',holds:'ויש בו את היתרות וההתחייבויות',from:['cash','מצב הבנקים ותחזית'],
    cut:'#ca,#cp,#kf,#kin,[data-e],[data-x],[data-s],[data-sc],[data-ke],[data-kr],[data-w=rows],[data-w=all],#cb .sec:has(>label #cmi)',off:'[data-f],#cend',
    board(el,w,X,H){MosditCash.board(el,{keep:w.S,parents:null,pay:()=>({}),store:X.store,alive:X.alive,where:X.where,org:X.name},H)},
    file(S){const F=MosditCommit.FREQ,q=l=>l.freq==='o'?F.o:F[l.step||1];return ['בנקים והתחייבויות',[['רישום','שם','סוג','סכום','מתי','מתאריך או חודש','עד','הערה'],...S.accounts.map(a=>{const b=MosditCash.balance(a);return ['יתרה',a.name,'',b?b.bal:'','',b?show(b.date):'','',a.line?'מסגרת '+a.line:'']}),
      ...S.plan.map(l=>['צפוי',l.name,l.dir==='in'?'נכנס':'יוצא',MosditVault.amt(l.amount),q(l),show(l.freq==='o'?l.date:l.from),show(l.to),l.freq==='o'?'':'יום '+l.day+' בחודש']),...S.commits.map(c=>['התחייבות',c.name,MosditCommit.TYPES[c.type][0],MosditVault.amt(c.amount||''),c.amount?F[c.freq]:'',show(c.pay),show(c.end),''])]]},
    part:k=>({accounts:'יתרות',plan:'צפוי להיכנס ולצאת',commits:'התחייבויות'})[k]||k},
  fees:{lead:'החיובים והתשלומים של ההורים נשמרים מוצפנים בשרת ומשותפים למי שמנהל המוסד הרשה. יש כאן שמות של תלמידים והורים, ולכן מרשים רק את מי שגובה.',holds:'ויש בו שמות של תלמידים והורים',from:['parents','תשלומי הורים'],
    cut:'#pn button,#kf,#cf,#yf,#kin,#koin,#cin,#yin,#ybk,#kall,#com,[data-cf],[data-e],[data-x]',off:'[data-o],#pi,#py',
    async before(){try{const user=await Backend.uid();return {user,payers:LocalFiles.available()&&await LocalFiles.getNote(user,'payers')||{}}}catch(e){return {payers:{}}}},
    board(el,w,X,H){el.innerHTML='<div id="pp"></div>';let had=w.S.sets.map(s=>s.id);
      w.S.sets.forEach(s=>{if(!s.payers)Object.assign(s,{payers:MosditParentsBank.kept({payers:X.payers[s.id]},new Set(s.kids.map(k=>k.id))).payers||[]})});
      const store=()=>{X.store();const now=w.S.sets.map(s=>s.id),gone=had.filter(k=>!now.includes(k));had=now;if(X.user)payers(X.user,w.S.sets,gone).catch(()=>{})};
      MosditParents.board(el,{all:w.S.sets,store,alive:X.alive,where:X.where,org:X.name},H)},
    file(S){const f=v=>v/100;return ['תשלומי הורים',[['רשימה','שנה','רישום','תלמיד','כיתה','הורה','חיוב','תאריך','סכום','אמצעי'],...S.sets.flatMap(s=>{const c=new Map(s.charges.map(x=>[x.id,x.name])),k=new Map(s.kids.map(x=>[x.id,x]));return [
      ...s.kids.map(x=>[s.name,s.year,'תלמיד',x.name,x.cls,x.parent,'','','','']),...s.charges.map(x=>[s.name,s.year,'חיוב','',x.cls||'כל הכיתות','',x.name+' ('+x.type+')',show(x.due),f(x.ag),x.n>1?x.n+' תשלומים':'']),
      ...Object.entries(s.over).map(([key,v])=>{const [a,b]=key.split('|');return [s.name,s.year,'סכום אישי',k.get(a).name,k.get(a).cls,'',c.get(b),'',f(v),'']}),...s.pays.map(p=>[s.name,s.year,'תשלום',k.get(p.kid).name,k.get(p.kid).cls,'',c.get(p.c)||'',show(p.date),f(p.ag),p.how]),...(s.calls||[]).map(x=>[s.name,s.year,'פנייה',x.kids.map(i=>k.get(i).name).join(', '),'','',MosditCollect.RES[x.res]+(x.by?' '+show(x.by):''),show(x.at),'',MosditCollect.HOW[x.how]])]})]]},
    part:(k,S)=>{const [a,m]=k.split('/'),s=S.sets.find(x=>x.id===a);return (s?s.name+' '+s.year:'רשימה שנמחקה')+(m?', תשלומים ופניות '+show(m):'')}}};

async function screen(mod,m,t,H){const u=U[mod],kind=K[mod],F=MosditVault.frame(mod,m,t,H,u.lead+' '+NO);if(!F)return;
  const {O,box}=F,{esc,toast}=H,$=s=>box.querySelector(s),{act,bar,barState,failed}=MosditOrgSchool,run=act(toast),at=mod+'|'+O.id,mine=W;let more={};   // signed out meanwhile: reset() has put another object there
  try{if(u.before)more=await u.before(O);if(mine!==W||!box.isConnected)return;if(more.no){box.innerHTML=`<div class="empty">${more.no}</div>`;return}
    if(!W[at]||!W[at].dirty){const w=await open(mod,O.id);if(mine!==W)return;W[at]=w}}
  catch(e){failed(box,esc,e);return}
  if(!box.isConnected)return;
  const w=W[at],again=()=>{delete W[at];return screen(mod,m,t,H)};
  box.innerHTML=(w.lost?`<p class="unote" role="alert">${w.lost===1?'חלק אחד לא נפתח':w.lost+' חלקים לא נפתחו'}, ולכן חסרים כאן נתונים. מה שבשרת לא השתנה. פונים למנהל המערכת.</p>`:'')
    +(w.less?`<p class="unote" role="alert">${w.less===1?'רישום אחד שבשרת נשען':w.less+' רישומים שבשרת נשענים'} על תלמיד או רישום שכבר נמחק, ולכן לא מוצגים כאן. שמירה של אותו חלק תמחק אותם מהשרת.</p>`:'')
    +(O.can_write?bar('ob')+`<p class="note noprint">מה שכבר רשום במסך <a href="#${u.from[0]}">${u.from[1]}</a> בדפדפן הזה עובר לכאן במסך <a href="#org-move">העברה מהדפדפן לשרת</a>.</p>`:'<p class="note">יש לך הרשאת צפייה בלבד.</p>')+`<div id="obd"></div><div class="noprint">${MosditVault.boss.html(O,w.base.size,u.holds,esc)}</div>`;
  const state=()=>{if(O.can_write)w.dirty=isDirty(w,kind);barState($('#ob'),w.dirty);if($('#vx'))$('#vx').disabled=!w.base.size},el=$('#obd');
  u.board(el,w,{...more,store:state,alive:()=>W[at]===w,where:O.can_write?KEEP:'',name:O.name},H);
  if(!O.can_write)lookOnly(el,u.cut,u.off);state();
  if(O.can_write){$('#ob [data-b=undo]').onclick=again;
    $('#ob [data-b=save]').onclick=()=>run($('#ob'),async()=>{el.inert=true;try{await save(mod,O.id,w);toast('נשמר בשרת')}finally{el.inert=false}}).then(()=>{if(box.isConnected)state()})}
  MosditVault.boss.wire(box,O,mod,{act:run,toast,esc,name:id=>{const b=[...w.base].find(([,x])=>x.id===id);return b?u.part(b[0],w.S):'חלק שנמחק'},title:d=>d.title?`${d.title} ${d.year||''}`:u.part(d.name,w.S),dirty:()=>w.dirty,done:again,
    file:async()=>{const S=kind.make((await MosditVault.boss.all(caller(mod,O.id),toast)).map(x=>({key:x.data.name,data:x.data,hidden:x.hidden}))),[name,table]=u.file(S,more);return {what:name+' של המוסד',name,table}}})}

Object.assign(window.MosditCalcs,Object.fromEntries(Object.keys(K).map(mod=>[mod,(m,t,H)=>screen(mod,m,t,H)])));
window.MosditOrgWork=Object.freeze({reset,K,open,save,same,text,payers});
})();
