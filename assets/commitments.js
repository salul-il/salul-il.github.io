/* commitments.js: the register of long commitments (rent, contracts, insurance, loans), a tab of the screen "cash".
   Kept with the bank data in this browser only (the note 'cash', field commits), because names of landlords and suppliers may be people.
   What already exists is used and not copied: a renewal date that is kept in the documents screen is read from there,
   supplier names come from the payments screen when it is loaded, and a reminder is an ordinary task.
   Nothing enters the estimate on its own: line() is only offered in the tab "expected". */
(function(){
"use strict";
const TYPES={lease:['שכירות','exp'],contract:['חוזה שירות','supp'],ins:['ביטוח','exp'],loan:['הלוואה','loan'],other:['אחר','exp']};
const FREQ={1:'כל חודש',2:'כל חודשיים',3:'כל שלושה חודשים',6:'כל חצי שנה',12:'פעם בשנה',o:'פעם אחת'};
const AFTER={no:'נגמר ולא מתחדש',auto:'מתחדש לבד',ask:'צריך להחליט'};
const BEFORE=30,SOON=30; // days: the reminder before the end, and how early a line is marked as near
const day=(d,n)=>MosditLicense.addDays(d,n);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------- dates that are already kept in the documents screen ---------- */
const LIKE=/ביטוח|שכירות|חוזה|הוכחת שימוש/;
function fromDocs(rows){
  const T=window.MOSDIT_LICENSING?MOSDIT_LICENSING.TYPES:{},out=[];
  (rows||[]).filter(r=>r.inst).forEach(r=>{const names=[...((T[r.type]||T.other||{docs:[]}).docs),...Object.entries(r.own||{}).map(([id,name])=>({id,name}))];
    names.filter(d=>LIKE.test(d.name)).forEach(d=>{const m=(r.docs||{})[d.id];if(m&&m.s==='have'&&m.x)out.push({key:r.inst+':'+d.id,name:d.name,inst:r.name||'מוסד '+r.inst,own:MosditScope.kept(r),end:m.x,type:/ביטוח/.test(d.name)?'ins':/שכירות|שימוש/.test(d.name)?'lease':'contract'})})});
  return out}
/* the end date: the one in the documents screen when the line is tied to it, or the typed one */
const endOf=(c,docs)=>{const d=c.doc&&docs.find(x=>x.key===c.doc);return d?d.end:c.end||''};
function state(c,today,docs){
  const end=endOf(c,docs);if(!end)return{end,act:'',st:'none'};
  const act=day(end,-c.before);
  return{end,act,st:end<today?'over':act<=today?'now':act<=day(today,SOON)?'soon':'ok'}}
const VIEW={none:['בלי תאריך סיום',''],over:['התאריך עבר','st-blocked'],now:['הגיע הזמן לטפל','st-blocked'],soon:['מועד קרוב','st-pending'],ok:['בתוקף','on']};
/* what needs care today, for the dashboard: how many, and the nearest end that has not passed */
function due(commits,today,docs){const L=load(commits).map(c=>state(c,today,docs)).filter(s=>s.st==='now'||s.st==='over');
  return{n:L.length,next:L.map(s=>s.end).filter(e=>e>=today).sort()[0]||''}}

/* ---------- the line that is offered to the estimate ---------- */
/* Payments repeat from the date that was typed. One that does not renew by itself stops at its end. Null when there is nothing to pay */
function line(c,docs){
  if(!(c.amount>0)||!c.pay)return null;
  const end=c.after==='auto'?'':endOf(c,docs),o={dir:'out',kind:TYPES[c.type][1],name:`${TYPES[c.type][0]}: ${c.name}`,amount:c.amount,src:'c:'+c.id};
  if(end&&c.pay>end)return null;
  if(c.freq==='o')return{...o,freq:'o',date:c.pay};
  const d=+c.pay.slice(8);let to='';
  if(end){to=end.slice(0,7);const last=new Date(Date.UTC(+to.slice(0,4),+to.slice(5),0)).getUTCDate();
    if(Math.min(d,last)>+end.slice(8))to=day(to+'-01',-1).slice(0,7)}
  return{...o,freq:'m',step:+c.freq,day:d,from:c.pay.slice(0,7),to}}
const KEYS=['kind','amount','freq','step','day','from','to','date'];
const same=(a,b)=>KEYS.every(k=>(k==='step'?a[k]||1:a[k]||'')===(k==='step'?b[k]||1:b[k]||''));
/* offers: new lines, lines that differ from the register, and a possible double that is already expected */
/* every: all the expected lines, also those of a body that is not shown now, so nothing is offered twice */
function offers(data,docs,every=data.plan){
  return(data.commits||[]).map(c=>{const l=line(c,docs),old=every.find(p=>p.src==='c:'+c.id);
    if(!l)return null;if(old&&same(old,l))return null;
    const twin=old?null:data.plan.find(p=>p.dir==='out'&&!String(p.src).startsWith('c:')&&Math.abs(p.amount-l.amount)<=l.amount*.02);
    return{c,l,old,twin}}).filter(Boolean)}

/* ---------- from a file (intake.js) ---------- */
const FROM=[['type','סוג',/^סוג( ה?התחייבות)?$/],['name','עם מי ועל מה',/^(עם מי( ועל מה)?|שם|ספק|שם ה?ספק|תיאור|ה?התחייבות)$/],['end','תאריך סיום',/^(ה?סיום|תאריך (ה?סיום|ה?חידוש)|סיום או חידוש|בתוקף עד|תוקף)$/],['after','מה קורה בסיום',/^(מה קורה בסיום|חידוש)$/],['before','ימים לתזכורת',/^(ימים לתזכורת|להזכיר כמה ימים לפני|ימי הודעה מראש)$/],['amount','סכום לתשלום',/^(סכום( לתשלום( אחד)?)?|תשלום)( \(?₪\)?)?$/],['freq','כל כמה זמן',/^(כל כמה זמן( משלמים)?|תדירות)$/],['pay','התשלום הקרוב',/^(ה?תשלום ה?(קרוב|הבא)|תאריך ה?תשלום( ה?קרוב)?)$/]].map(([k,name,re])=>({k,name,re}));
const pickOf=(o,v)=>{const n=MosditIntake.norm(v);return Object.keys(o).find(k=>MosditIntake.norm(Array.isArray(o[k])?o[k][0]:o[k])===n)};
const FREQS={'כל חודש':'1','חודשי':'1','פעם בחודש':'1','דו חודשי':'2','רבעוני':'3','חצי שנתי':'6','שנתי':'12','חד פעמי':'o'};
/* free: those without a body, that are not shown now. One of them gets the chosen body only when it is marked */
function readRows(list,rows,xlDate,uid,show,free=[]){const R={add:[],same:0,diff:[],bad:[]},seen=new Set(),n=MosditIntake.norm,at=c=>c.type+'|'+n(c.name),shown=MosditIntake.index(list,at),hidden=MosditIntake.index(free,at);
  rows.filter(r=>!MosditIntake.total(r.name)&&!MosditIntake.example(r.name)).forEach(r=>{const name=String(r.name||'').slice(0,80),type=r.type?pickOf(TYPES,r.type):'other',a=MosditIntake.agorot(r.amount),day=v=>v?BankBook.day(v,xlDate):'',end=day(r.end),pay=day(r.pay),freq=r.freq?FREQS[n(r.freq)]||pickOf(FREQ,r.freq):'1',after=r.after?pickOf(AFTER,r.after):'ask',before=r.before?+r.before:BEFORE,k=(type||'')+'|'+n(name);
    const why=!name?'חסר עם מי ועל מה':!type?'הסוג לא מוכר. אפשר: '+Object.values(TYPES).map(t=>t[0]).join(', '):seen.has(k)?'מופיע פעמיים בקובץ':r.end&&!end||r.pay&&!pay?'תאריך לא ברור':Number.isNaN(a)||a<0?'סכום לא תקין':!freq?'לא ברור כל כמה זמן משלמים':!after?'לא ברור מה קורה בסיום. אפשר: '+Object.values(AFTER).join(', '):!Number.isInteger(before)||before<0||before>999?'ימים לתזכורת: מספר בין 0 ל-999':a&&!pay?'יש סכום, וחסר תאריך התשלום הקרוב':a&&end&&pay>end&&after!=='auto'?'התשלום הקרוב הוא אחרי תאריך הסיום':'';
    if(why)return R.bad.push({who:name,why});seen.add(k);
    const c={id:uid(),type,name,end,after,before,amount:a?a/100:0,freq,pay:a?pay:''},L=shown.get(k)||[],lost=!L.length&&(hidden.get(k)||[])[0],old=L[0]||lost,row={o:c,show:show(c)};if(!old)return R.add.push(row);if(L.length>1)return R.bad.push({who:name,why:'רשומה יותר מפעם אחת. אם היא של כמה מוסדות, בוחרים מוסד בראש המסך ומעלים שוב'});
    /* what the file does not say stays as it is, and a date that is kept in the documents screen stays tied to it */
    if(!r.after)c.after=old.after;if(!r.before)c.before=old.before;if(!r.end||old.doc)c.end=old.end||'';if(a==null){c.amount=old.amount;c.pay=old.pay;c.freq=old.freq}else if(!r.freq)c.freq=old.freq;c.id=old.id;if(old.doc)c.doc=old.doc;row.show=show(c);
    if(!lost&&['end','after','before','amount','freq','pay'].every(k=>String(c[k]||'')===String(old[k]||'')))return R.same++;R.diff.push({...row,why:lost?'כבר רשומה ללא שיוך, ותשויך ל'+MosditScope.label(MosditScope.mark()):'יחליף את ההתחייבות הרשומה'})});return R}

/* ---------- the tab ---------- */
let edit=null,note='';
/* data: what is shown for the chosen body. keep: everything. put and cut work on both. scope and files: see board() in cashflow.js. into: {name} of the institution, when the list is on the server */
function tab(b,{scope:MosditScope,files,data,keep,put,cut,again:redraw,store,go,into,H,today,where,money,dmy,uid}){
  const $=s=>b.querySelector(s),{ils,toast}=H,docs=fromDocs(files),L=data.commits;
  const e=edit||{type:'lease',freq:'1',after:'ask',before:BEFORE},src=e.doc&&docs.find(d=>d.key===e.doc);
  const opt=(o,cur)=>Object.entries(o).map(([k,n])=>`<option value="${k}" ${k===String(cur)?'selected':''}>${Array.isArray(n)?n[0]:n}</option>`).join('');
  const names=window.MosditPayments?[...new Set(MosditPayments.names())]:[],free=docs.filter(d=>MosditScope.mine(d.own)&&!keep.commits.some(c=>c.doc===d.key));
  const wait=offers(data,docs,keep.plan).length,rows=L.map(c=>({c,s:state(c,today,docs)})).sort((x,y)=>(x.s.act||'9')<(y.s.act||'9')?-1:(x.s.act||'9')>(y.s.act||'9')?1:0),tasks=H.items('task');
  const remind=({c,s})=>{if(!s.end||s.st==='over')return'';const t=tasks.find(x=>x.key==='commit-'+c.id),at=s.act<today?today:s.act;
    return(t&&(t.done||t.due===s.act||s.act<today)?`<span class="note">${t.done?'סומן כבוצע במשימות':'במשימות שלי'}</span> `:`<button class="btn g" type="button" data-kt="${esc(c.id)}" data-at="${at}">${t?'עדכון התאריך במשימה':'תזכורת במשימות שלי'}</button> `)+
      MosditReminders.button({id:'commit-'+c.id,title:`לטפל: ${TYPES[c.type][0]}, ${c.name}`,from:at,note:'מסתיים ב-'+dmy(s.end)})};
  b.innerHTML=`<form class="panel" id="kf" novalidate><h2>${edit&&edit.id?'עריכת התחייבות':'התחייבות חדשה'}</h2>
     <div class="fl"><label class="f">סוג<select id="kt">${opt(TYPES,e.type)}</select></label><label class="f">עם מי ועל מה<input id="kn" maxlength="80" value="${esc(e.name||'')}" ${names.length?'list="knl"':''}></label>${names.length?`<datalist id="knl">${names.map(n=>`<option value="${esc(n)}"></option>`).join('')}</datalist>`:''}
      <label class="f">תאריך סיום או חידוש<input id="ke" type="date" value="${esc(src?src.end:e.end||'')}" ${src?'disabled aria-describedby="keh"':''}></label>
      <label class="f">מה קורה בסיום<select id="ka">${opt(AFTER,e.after)}</select></label>
      <label class="f">להזכיר כמה ימים לפני<input id="kb" inputmode="numeric" dir="ltr" maxlength="3" value="${esc(e.before)}"></label></div>
     ${src?`<p class="note" id="keh">התאריך נלקח מהמסך <a href="#docs">מסמכים, רישוי ומוכנות</a> (${esc(src.inst)}), ומשנים אותו שם.</p>`:''}
     <p class="note">מספר הימים הוא לפי מועד ההודעה שכתוב בחוזה או בפוליסה. ${BEFORE} הוא ברירת מחדל בלבד.</p>
     <div class="fl"><label class="f">סכום לתשלום אחד (₪, לא חובה)<input id="km" inputmode="decimal" dir="ltr" maxlength="16" value="${esc(e.amount||'')}"></label><label class="f">כל כמה זמן משלמים<select id="kq">${['1','2','3','6','12','o'].map(k=>`<option value="${k}" ${k===String(e.freq)?'selected':''}>${FREQ[k]}</option>`).join('')}</select></label><label class="f">תאריך התשלום הקרוב<input id="kp" type="date" value="${esc(e.pay||'')}"></label></div>
     <p class="note" id="kl" hidden>את ההחזר החודשי אפשר לחשב במסך <a href="#loan">הלוואה</a>. בהלוואה צמודה או בריבית משתנה הסכום משתנה, וצריך לעדכן אותו.</p>
     <p id="kx" role="status"></p><div class="row"><button class="btn" type="submit">${edit&&edit.id?'שמירת השינוי':'הוספה'}</button>${edit?'<button class="btn g" type="button" id="kc">ביטול</button>':''}</div><p class="note">${where}</p></form>${MosditScope.loose(keep.commits.map(x=>({x,name:x.name})),['התחייבות אחת','התחייבויות','מוצגת'])}
   ${free.length?`<div class="sec"><h2>כבר רשום במסך המסמכים</h2><p class="note">תאריכי הסיום האלה נמצאים במסך המסמכים. אפשר להוסיף להם סכום ותזכורת, בלי להקליד שוב את התאריך.</p><ul class="vlist">${free.map(d=>`<li>${esc(d.name)}, ${esc(d.inst)}, עד ${dmy(d.end)} <button class="btn g" type="button" data-kd="${esc(d.key)}" aria-label="הוספה למרשם: ${esc(d.name)}, ${esc(d.inst)}">הוספה למרשם</button></li>`).join('')}</ul></div>`:''}
   <div class="sec"><h2 id="kh" tabindex="-1">ההתחייבויות</h2><p role="status" id="ks">${esc(note)}</p>${rows.length?`<div class="scroll"><table><thead><tr><th>סוג</th><th>עם מי ועל מה</th><th>סיום או חידוש</th><th>מצב</th><th class="n">תשלום</th><th>תזכורת</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${rows.map(x=>{const {c,s}=x,who=esc(c.name);
      return`<tr class="${s.st==='now'||s.st==='over'?'ch':''}"><td>${TYPES[c.type][0]}</td><td>${who}${MosditScope.ownLine(c.id,c.name,c)}</td><td>${s.end?dmy(s.end):''}<div class="note">${AFTER[c.after]}</div></td><td><span class="pill ${VIEW[s.st][1]}">${VIEW[s.st][0]}</span></td><td class="n">${c.amount?`${ils(c.amount)}<div class="note">${FREQ[c.freq]}</div>`:''}</td><td>${s.end?`<div class="note">${dmy(s.act)}</div>`:''}${remind(x)}</td><td><button class="btn g" type="button" data-ke="${esc(c.id)}" aria-label="עריכה: ${who}">עריכה</button> <button class="btn g" type="button" data-kr="${esc(c.id)}" data-ask="${who}" aria-label="מחיקה: ${who}">מחיקה</button></td></tr>`}).join('')}</tbody></table></div>
     <p class="note">„תזכורת במשימות שלי” שומרת בתיק שלך בשרת את הסוג, את השם ואת התאריך, בלי הסכום.</p>
     <p class="note">שום התחייבות לא נכנסת לתחזית לבד. מוסיפים אותה בלשונית „צפוי להיכנס ולצאת”. ${wait?`<button class="link" type="button" id="kg">${wait===1?'הצעה אחת מחכה':wait+' הצעות מחכות'} שם</button>`:''}</p>
     <div class="row"><button class="btn g" type="button" id="kd">הורדה לאקסל</button></div>`:'<div class="empty">עוד לא נרשמו התחייבויות. רושמים כאן שכירות, חוזים, ביטוחים והלוואות, כדי לא לפספס מועד חידוש.</div>'}</div><div class="sec panel" id="kin"></div>`;
  const cells=c=>[TYPES[c.type][0],c.name,dmy(c.end)||'',c.amount||'',c.amount?FREQ[c.freq]:'',dmy(c.pay)||''];
  MosditIntake.box($('#kin'),{id:'kx0',...(into?{into}:{}),title:'קליטת התחייבויות מאקסל',note:'שורה לכל חוזה, ביטוח, שכירות או הלוואה. שום דבר לא נכנס לתחזית לבד.',what:'מרשם התחייבויות',file:'התחייבויות לדוגמה',unit:'התחייבויות',head:['סוג','עם מי ועל מה','סיום או חידוש','סכום (₪)','כל כמה זמן','התשלום הקרוב'],cols:FROM,need:[['name']],
    sample:[['שכירות','דוגמה: מבנה ברחוב הדוגמה','31/08/2027',AFTER.ask,90,12000,FREQ[1],'01/01/2027']],read:r=>readRows(L,r,H.xlDate,uid,cells,keep.commits.filter(c=>!L.includes(c)&&!MosditScope.bodyOf(c))),
    take:N=>{const was=JSON.stringify(keep.commits);const by=new Map(keep.commits.map((x,i)=>[x.id,i]));N.forEach(c=>{const i=by.get(c.id);if(i===undefined)return keep.commits.push(Object.assign(c,MosditScope.mark()));const o=keep.commits[i];keep.commits[i]=Object.assign(c,MosditScope.mine(o)?MosditScope.kept(o):MosditScope.mark())});edit=null;redraw();return()=>{keep.commits=JSON.parse(was);redraw()}}},H);
  const again=(focus,text)=>{note=text||'';go('com');const f=document.querySelector(focus);if(f)f.focus({preventScroll:focus==='#kh'?false:true});note=''};
  MosditScope.take(b,keep.commits.map(x=>({x})),redraw);MosditScope.own(b,k=>keep.commits.find(c=>c.id===k),redraw);
  const kind=()=>{$('#kl').hidden=$('#kt').value!=='loan'};kind();$('#kt').onchange=kind;
  $('#kf').onsubmit=ev=>{ev.preventDefault();const v=k=>$('#k'+k).value.trim(),say=(t,f)=>{$('#kx').textContent=t;$('#k'+f).focus()};
    const ok=d=>/^20\d\d-\d\d-\d\d$/.test(d),name=v('n'),end=v('e'),am=v('m')?money(v('m')):0,pay=v('p');
    if(!name)return say('צריך לכתוב עם מי ועל מה.','n');
    if(end&&!ok(end))return say('תאריך הסיום לא תקין.','e');
    if(!/^\d{1,3}$/.test(v('b')))return say('ימים לתזכורת: מספר בין 0 ל-999.','b');
    if(!(am>=0))return say('הסכום צריך להיות מספר חיובי.','m');
    if(am&&!ok(pay))return say('כדי לחשב מתי משלמים צריך את תאריך התשלום הקרוב.','p');
    if(am&&end&&pay>end&&v('a')!=='auto')return say('התשלום הקרוב הוא אחרי תאריך הסיום.','p');
    const c={id:e.id||uid(),type:v('t'),name,end,after:v('a'),before:+v('b'),amount:am,freq:v('q'),pay:am?pay:''};if(src)c.doc=e.doc;
    const was=e.id&&L.find(x=>x.id===e.id);
    if(was){Object.assign(c,MosditScope.kept(was));for(const p of [L,keep.commits])p[p.indexOf(was)]=c}else put('commits',Object.assign(c,src?src.own:{}));
    edit=null;store();const l=line(c,docs),old=keep.plan.find(p=>p.src==='c:'+c.id);
    again('#kh',(was?'השינוי נשמר.':'ההתחייבות נוספה.')+(l&&!(old&&same(old,l))?' התחזית לא השתנתה: ההצעה מחכה בלשונית „צפוי להיכנס ולצאת”.':''))};
  if($('#kc'))$('#kc').onclick=()=>{edit=null;again('#kn')};
  if($('#kg'))$('#kg').onclick=()=>go('plan');
  b.querySelectorAll('[data-kd]').forEach(x=>x.onclick=()=>{const d=docs.find(o=>o.key===x.dataset.kd);edit={type:d.type,name:`${d.name}, ${d.inst}`.slice(0,80),freq:'1',after:'ask',before:BEFORE,doc:d.key};again('#km')});
  b.querySelectorAll('[data-ke]').forEach(x=>x.onclick=()=>{edit=L.find(c=>c.id===x.dataset.ke);again('#kn')});
  b.querySelectorAll('[data-kr]').forEach(x=>x.onclick=()=>{const id=x.dataset.kr,p=keep.plan.find(l=>l.src==='c:'+id),t=tasks.some(o=>o.key==='commit-'+id&&!o.done);
    cut('commits',L.find(c=>c.id===id));if(p)p.src='';edit=null;store();again('#kh','ההתחייבות נמחקה.'+(p?' השורה שלה בתחזית נשארה, ואפשר למחוק אותה שם.':'')+(t?' התזכורת במשימות שלך נשארה.':''))});
  b.querySelectorAll('[data-kt]').forEach(x=>x.onclick=async()=>{x.disabled=true;const c=L.find(o=>o.id===x.dataset.kt);
    const done=await MosditApp.putTask({kind:'task',key:'commit-'+c.id,name:`לטפל: ${TYPES[c.type][0]}, ${c.name}`,src:'self',done:false,due:x.dataset.at,ts:Date.now()});
    if(!b.isConnected)return;if(done){toast('נוסף למשימות שלך');again('#kh')}else x.disabled=false});
  if($('#kd'))$('#kd').onclick=()=>MosditExport.file({what:'מרשם התחייבויות',name:'mosdit-commitments.csv',table:[['סוג','עם מי ועל מה','סיום או חידוש','מה קורה בסיום','תאריך התזכורת','סכום לתשלום','כל כמה זמן','התשלום הקרוב'],...rows.map(({c,s})=>[TYPES[c.type][0],c.name,dmy(s.end),AFTER[c.after],dmy(s.act),c.amount||'',c.amount?FREQ[c.freq]:'',dmy(c.pay)])]});
}
/* what is kept in the browser, or restored from a backup, is input like any other: a row of another shape is left out */
const isDay=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v));
const load=l=>(Array.isArray(l)?l:[]).filter(c=>c&&typeof c==='object'&&c.id&&typeof c.name==='string'&&Object.hasOwn(TYPES,c.type)&&Object.hasOwn(FREQ,c.freq)&&Object.hasOwn(AFTER,c.after)
  &&Number.isInteger(c.before)&&c.before>=0&&c.before<=3650&&(!c.end||isDay(c.end))&&(!c.pay||isDay(c.pay)));
window.MosditCommit={TYPES,tab,readRows,load,offers,line,state,due,fromDocs,FREQ,reset(){edit=null;note=''},leave(){edit=null}};
})();
