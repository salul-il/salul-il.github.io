/* org-money.js: the yearly budgets and the transfers that an institution shares on the server, encrypted (M-077).
   The frame, the permissions and the manager's part come from org-vault.js, and the budget itself is the board of orgbudget.js.
   Transfers are a record of what was paid. They come from the payments screen, and only the last digits of the account are
   shown until a click. Nothing from here is written to the browser's storage. */
(function(){
"use strict";
const SHOW=60000,BATCH=100,YES='1';
let B={};   // budgets by institution, so that changes not saved yet survive a move between screens: {data, was, dirty}
const reset=()=>{B={}};
addEventListener('beforeunload',e=>{if(Object.values(B).some(x=>x.dirty.size))e.preventDefault()});
const locks=(toast,after)=>async(at,fn)=>{const was=at.querySelector('[role=alert]');if(was)was.textContent='';const bs=[...at.querySelectorAll('button')].filter(b=>!b.disabled);bs.forEach(b=>b.disabled=true);
  try{return await fn()}catch(e){const z=at.querySelector('[role=alert]');if(z)z.textContent=MosditVault.heb(e);else toast(MosditVault.heb(e));if(after)after(e)}finally{bs.forEach(b=>b.disabled=false)}};

/* ---------- budgets ---------- */
const txt=v=>String(v??''),pick=(o,ks)=>Object.fromEntries(ks.map(k=>[k,txt((o||{})[k])]));
/* empty fields are not kept on the server, so they are put back here. pay, paid and buy: orgbudget.js and budgetpaid.js */
const plan=o=>({...((o.pay||[]).length?{pay:o.pay.map(x=>({part:txt(x.part),from:x.from,to:x.to,cost:x.cost,gross:x.gross,n:x.n}))}:{}),
  ...((o.paid||[]).length?{paid:o.paid.map(x=>({id:x.id,t:txt(x.t),sum:x.sum,on:txt(x.on).slice(0,10),part:txt(x.part),...(x.item?{item:x.item}:{}),...(typeof x.own==='boolean'?{own:x.own}:{}),...(x.off?{off:true}:{})}))}:{}),
  ...((o.buy||[]).length?{buy:o.buy.map(x=>pick(x,['name','rent','price','keep','life']))}:{}),
  parts:(o.parts||[]).map(p=>pick(p,['name','amount'])),acts:(o.acts||[]).map(a=>({...pick(a,['id','cat','name','part']),items:(a.items||[]).map(i=>({...(i.id?{id:txt(i.id)}:{}),...pick(i,['name','supplier','plan','actual'])}))}))});
const toBudget=(x,org)=>({id:x.id,name:org,year:x.data.name,frame:txt(x.data.frame),...(x.data.draft?{draft:true}:{}),...(x.data.lock?{lock:x.data.lock}:{}),...plan(x.hidden)});
const toRow=(b,rev)=>({...(rev?{id:b.id,rev}:{}),data:{name:b.year,frame:txt(b.frame),...(b.draft?{draft:YES}:{}),...(b.lock?{lock:b.lock}:{})},hidden:plan(b)});

/* the saved budgets of an institution, to fill an estimate from (org-work.js) */
async function read(O){const call=(action,o)=>Backend.vaultCall({action,module:'budgets',org:O.id,...o}),l=(await call('list')).rows.filter(r=>r.data);if(!l.length)return [];
  return (await call('open',{ids:l.map(r=>r.id),why:'view'})).rows.map(x=>toBudget({id:x.id,data:l.find(r=>r.id===x.id).data,hidden:x.hidden},O.name))}

async function budgets(m,t,H){
  const F=MosditVault.frame('budgets',m,t,H,'נשמר מוצפן בשרת ומשותף למי שמנהל המוסד הרשה. שינוי נשמר רק בלחיצה על „שמירה בשרת”. לא כותבים כאן מידע רפואי, מספרי זהות או פרטי בנק.');if(!F)return;
  const {O,box}=F,{esc,toast}=H,call=(action,o)=>Backend.vaultCall({action,module:'budgets',org:O.id,...o}),$=s=>box.querySelector(s);
  const mine=B; // signed out meanwhile: reset() has put another object there
  if(!B[O.id]||!B[O.id].dirty.size){let L;
    try{const l=(await call('list')).rows,ids=l.filter(r=>r.data).map(r=>r.id),h=new Map(ids.length?(await call('open',{ids,why:'view'})).rows.map(x=>[x.id,x]):[]);
      L=l.filter(r=>r.data&&h.has(r.id)).map(r=>({...r,rev:h.get(r.id).rev,hidden:h.get(r.id).hidden}));if(l.length>L.length)toast('תקציב אחד או יותר לא נפתח')}
    catch(e){if(box.isConnected)box.innerHTML=`<div class="empty">${esc(MosditVault.heb(e))}</div>`;return}
    if(mine!==B||!box.isConnected)return;
    L.sort((a,b)=>a.data.name<b.data.name?-1:1);B[O.id]={data:L.map(x=>({...toBudget(x,O.name),org:O.id})),rev:new Map(L.map(x=>[x.id,x.rev])),dirty:new Set()}}
  const V=B[O.id];let local=[];
  if(O.can_write)try{local=(await OrgBudget.data(await Backend.uid())).filter(b=>!b.draft)}catch(e){}
  if(mine!==B||!box.isConnected)return;
  const again=()=>{delete B[O.id];budgets(m,t,H)},act=locks(toast);
  box.innerHTML=(O.can_write?`<div class="panel vgap" id="bs"><div class="row"><button class="btn" type="button" id="bsv">שמירה בשרת</button><button class="btn g" type="button" id="bsr" data-ask="השינויים שלא נשמרו, ולטעון את מה שבשרת">ביטול השינויים</button></div><p class="note" id="bsn" role="status"></p><p role="alert" class="note"></p></div>`:'')
    +`<div id="bb"></div>`+(O.can_write?`<div class="sec panel" id="bi"></div>`:'')+MosditVault.boss.html(O,V.rev.size,'ויש בו את כל התקציבים',esc);
  const state=()=>{if(!O.can_write)return;const n=V.dirty.size;$('#bsv').disabled=$('#bsr').disabled=!n;$('#bsn').textContent=n?'יש שינויים שעוד לא נשמרו בשרת.':'הכול שמור בשרת.'};
  const board=OrgBudget.board($('#bb'),V.data,{name:O.name,write:O.can_write,note:'התקציב נשמר בשרת אחרי לחיצה על „שמירה בשרת”.',store:b=>{V.dirty.add(b.id);state();bring()},
    remove:async b=>{V.dirty.delete(b.id);state();bring();if(!V.rev.has(b.id))return;
      try{await Backend.vaultDelete(O.id,'budgets',[b.id],[V.rev.get(b.id)]);V.rev.delete(b.id);toast('התקציב הועבר לסל המחזור')}catch(e){V.data.push(b);if(box.isConnected){board.draw();bring()}toast(MosditVault.heb(e))}}},H);
  /* a budget of the browser can be copied when the institution has none for that year yet */
  function bring(){const el=$('#bi');if(!el)return;const can=local.filter(b=>!V.data.some(x=>OrgBudget.sameYear(x.year,b.year)));el.hidden=!can.length;if(!can.length)return;
    el.innerHTML=`<h2>העתקה מהדפדפן הזה</h2><p>תקציב שהוכן במסך <a href="#orgbudget">תקציב שנתי ופעילויות</a>. הוא יהיה של ${esc(O.name)}, ומי שהורשה במוסד יראה אותו אחרי השמירה.</p><div class="fl"><label class="f">תקציב<select id="bic">${can.map((b,i)=>`<option value="${i}">${esc(b.name)} · ${esc(b.year)}</option>`).join('')}</select></label></div><div class="row"><button class="btn g" type="button">העתקה</button></div>`;
    el.querySelector('button').onclick=()=>{const b=can[+$('#bic').value],x={id:'new-'+b.id,name:O.name,org:O.id,year:b.year,frame:txt(b.frame),...(b.lock?{lock:b.lock}:{}),...plan(b)};V.data.push(x);V.dirty.add(x.id);board.draw(x.id);state();bring();toast('הועתק. צריך עוד לשמור בשרת')}}
  if(O.can_write){
    $('#bsv').onclick=()=>act($('#bs'),async()=>{const L=V.data.filter(b=>V.dirty.has(b.id)),sent=L.map(b=>JSON.stringify(toRow(b)));
      const out=(await call('save',{rows:L.map(b=>toRow(b,V.rev.get(b.id)))})).rows;
      L.forEach((b,i)=>{V.dirty.delete(b.id);const same=JSON.stringify(toRow(b))===sent[i];b.id=out[i].id;V.rev.set(b.id,out[i].rev);if(!same)V.dirty.add(b.id)}); // typed while it was being saved
      const two=out.some(x=>x.same);if(!box.isConnected)return;box.querySelector('#bs [role=alert]').textContent=two?'שימו לב: יש במוסד עוד תקציב לאותה שנה. ייתכן שמישהו אחר הוסיף אותו עכשיו.':'';board.draw(L[L.length-1].id);toast('נשמר בשרת')}).then(()=>box.isConnected&&state());
    $('#bsr').onclick=again}
  state();bring();
  MosditVault.boss.wire(box,O,'budgets',{act,toast,esc,name:id=>(V.data.find(b=>b.id===id)||{year:'תקציב שנמחק'}).year,dirty:()=>V.dirty.size>0,done:again,file:async()=>{const L=(await MosditVault.boss.all(call,toast)).map(x=>toBudget(x,O.name));
    return {what:'תקציבים של המוסד',name:'תקציבים',table:[['שנה','סוג','חלק','פעילות','פריט','ספק','תקציב או מתוכנן','בפועל'],...L.flatMap(b=>[[b.year,'מסגרת שנתית','','','','',MosditVault.amt(b.frame),''],...b.parts.map(p=>[b.year,'חלק',p.name,'','','',MosditVault.amt(p.amount),'']),...b.acts.flatMap(a=>a.items.filter(i=>i.name||i.plan||i.actual).map(i=>[b.year,a.cat,a.part,a.name,i.name,i.supplier,MosditVault.amt(i.plan),MosditVault.amt(i.actual)])),...(b.buy||[]).flatMap(x=>[['שכירות בשנה',x.rent],['מחיר קנייה',x.price],['תחזוקה בשנה',x.keep],['שנים שהפריט יחזיק',x.life]].filter(z=>z[1]).map(z=>[b.year,'לשכור או לקנות: '+z[0],'','',x.name,'',MosditVault.amt(z[1]),''])),...(b.pay||[]).map(p=>[b.year,'שכר',p.part,'',mon(p.from)+(p.to===p.from?'':' עד '+mon(p.to)),'','',p.cost]),...(b.paid||[]).map(x=>[b.year,x.off?'הוצאה שהתשלום שלה בוטל':x.own?'הוצאה ששולמה, כבר בתוך העלות של הפריט':'הוצאה ששולמה',x.part,'',x.t,'','',x.sum])])]}}})}

/* ---------- transfers ---------- */
const LIST=['name','kind','month','amount','ref','filed','paid','note','src','bk','bd','ba','bc'],HID=['id','bank','branch','account','iban'];
const show=d=>txt(d).split('-').reverse().join('/'),pick0=p=>p.bk?{bk:p.bk,bd:p.bd,ba:p.ba,bc:p.bc}:{};
const only=(o,ks)=>Object.fromEntries(ks.filter(k=>txt(o[k]).trim()).map(k=>[k,txt(o[k]).trim()]));
const mon=x=>txt(x).split('-').reverse().join('/');
function transfers(m,t,H){
  const F=MosditVault.frame('transfers',m,t,H,'נשמר מוצפן בשרת ומשותף למי שמנהל המוסד הרשה. ההעברות מגיעות ממסך התשלומים, והרישום כאן הוא מעקב: הוא לא משלם ולא שולח לבנק. מספר זהות וחשבון בנק מוצגים רק בלחיצה, וכל הצגה נרשמת ביומן של המוסד.');if(!F)return;
  const {O,box}=F,{esc,ils,toast}=H,$=s=>box.querySelector(s),call=(action,o)=>Backend.vaultCall({action,module:'transfers',org:O.id,...o});
  const cents=r=>MosditPayments.agorot(r.data.amount)||0,sum=L=>ils(L.reduce((n,r)=>n+cents(r),0)/100);
  let rows=[],mo='',q='',edit=null,turn=0,warn='';
  const act=locks(toast,e=>{if(/changed meanwhile/.test(e.message)){edit=null;warn=MosditVault.heb(e);refresh()}});
  const row=id=>rows.find(r=>r.id===id),back=r=>({id:r.id,rev:r.rev,last:r.data.last,hidden:null});
  async function refresh(){const me=++turn;let r;try{r=await call('list')}catch(e){if(me===turn&&box.isConnected)box.innerHTML=`<div class="empty">${esc(MosditVault.heb(e))}</div>`;return}
    if(me!==turn||!box.isConnected)return;rows=r.rows.map(x=>x.data?x:{...x,data:{name:'רישום פגום',month:'',amount:'',last:{}},broken:true}).sort((a,b)=>a.data.month===b.data.month?txt(a.data.name).localeCompare(txt(b.data.name),'he'):a.data.month<b.data.month?1:-1);draw()}
  const out=d=>d.bk?d.bd:'';   // the day it left the bank
  /* from the payments screen of this browser: payments that are not here, and those that went into a file or left the bank since */
  const news=()=>MosditPayments.pays().map(p=>({p,r:rows.find(r=>r.data.src===p.src)})).filter(({p,r})=>!r||!r.broken&&(!r.data.filed&&p.filed||!r.data.bk&&p.bk));

  function draw(){const w=O.can_write,from=w?news():[],months=[...new Set(rows.map(r=>r.data.month).filter(Boolean))],now=MosditPayments.month(),e=edit&&edit.data;if(mo&&!months.includes(mo))mo='';
    const f=(k,l,x)=>`<label class="f">${l}<input data-v="${k}" value="${esc(e[k]||'')}" autocomplete="off" ${x}></label>`;
    box.innerHTML=(warn?`<p class="unote" role="alert">${esc(warn)}</p>`:'')
      +(e?`<form class="panel" id="tf" novalidate><h2>עדכון העברה: ${esc(e.name)}, ${esc(mon(e.month))}</h2><div class="fl">${f('amount','סכום (₪)','inputmode="decimal" dir="ltr" maxlength="15"')}${f('ref','אסמכתה','inputmode="numeric" dir="ltr" maxlength="20"')}${f('paid','תאריך התשלום בפועל','type="date"')}${f('note','הערה','maxlength="200"')}</div>${e.bk?`<label class="check"><input type="checkbox" id="tbk"><span>הכסף חזר, או שהסימון שגוי: לבטל את הסימון שיצא מהבנק ב-${esc(show(e.bd))}</span></label>`:''}<p role="alert" class="note"></p><div class="row"><button class="btn" type="submit">שמירה</button><button class="btn g" type="button" id="tc">ביטול</button></div></form>`:'')
      +(w&&!e?`<div class="panel" id="ti"><h2>קליטה ממסך התשלומים</h2>${from.length?`<p>במסך <a href="#payments">תשלומים</a> בדפדפן הזה יש ${from.length} תשלומים מסומנים של ${esc(mon(now))} שעוד לא כאן או שהתעדכנו. הקליטה שומרת אותם, עם פרטי הבנק, בשרת של מוסדית עבור ${esc(O.name)}.</p><p role="alert" class="note"></p><div class="row"><button class="btn" type="button">קליטת ${from.length} העברות</button></div>`:`<p class="note">אין תשלומים חדשים של ${esc(mon(now))} במסך <a href="#payments">תשלומים</a>. בוחרים שם את החודש, מסמנים את התשלומים וחוזרים לכאן.</p>`}</div>`:'')
      +(rows.length?`<div class="sec calc"><div class="panel"><div class="fl"><label class="f">חודש<select id="tm"><option value="">כל החודשים</option>${months.map(x=>`<option value="${esc(x)}" ${x===mo?'selected':''}>${esc(mon(x))}</option>`).join('')}</select></label><label class="f">חיפוש לפי שם או אסמכתה<input id="tq" type="search" value="${esc(q)}" autocomplete="off"></label></div></div>
        <div class="res"><div class="lab">סה״כ ברשימה</div><div class="big" id="ts"></div><dl id="td"></dl></div></div><div class="sec"><ul class="hist" id="tl"></ul></div>`:'<div class="empty sec">עוד אין כאן העברות.</div>')
      +(w&&rows.length?`<div class="sec panel" id="tp"><h2>הכנת חודש נוסף</h2><p>העתקת השמות והסכומים שברשימה למסך <a href="#payments">תשלומים</a>, לחודש שנבחר שם (${esc(mon(now))}). פרטי בנק לא מועתקים מכאן: הם מגיעים מהכרטיס של המוטב, אחרי בדיקת החשבון.</p><p role="alert" class="note"></p><div class="row"><button class="btn g" type="button">העתקה למסך התשלומים</button></div></div>`:'')
      +MosditVault.boss.html(O,rows.length,'ויש בו מספרי זהות ופרטי בנק',esc);
    warn='';if(rows.length){$('#tm').onchange=x=>{mo=x.target.value;list()};$('#tq').oninput=x=>{q=x.target.value;list()};list()}wire(from)}

  const shown=()=>{const s=q.trim();return rows.filter(r=>(!mo||r.data.month===mo)&&(!s||r.data.name.includes(s)||txt(r.data.ref)===s))};
  function list(){const L=shown(),done=r=>r.data.paid||r.data.bk,paid=L.filter(done);$('#ts').textContent=sum(L);$('#td').innerHTML=`<dt>העברות</dt><dd>${L.length}</dd><dt>שולמו</dt><dd>${sum(paid)}</dd><dt>עוד לא סומנו כשולמו</dt><dd>${sum(L.filter(r=>!done(r)))}</dd>`;
    $('#tl').innerHTML=L.slice(0,500).map(r=>{const d=r.data,n=esc(d.name)+', '+esc(mon(d.month)),b=(a,l,x='')=>`<button class="btn g" type="button" data-a="${a}" data-id="${esc(r.id)}" aria-label="${l}: ${n}" ${x}>${l}</button>`,last=d.last&&d.last.account;
      return `<li><div class="t"><b>${esc(d.name)}</b> ${r.broken?'':esc(ils(cents(r)/100))}<small>${[esc(mon(d.month)),d.ref&&'אסמכתה '+esc(d.ref),last&&`חשבון <bdi>••••${esc(last)}</bdi>`,d.paid?'שולם ב-'+esc(d.paid.split('-').reverse().join('/')):out(d)?'יצא מהבנק ב-'+esc(show(out(d)))+(d.ba?', בסכום '+esc(ils(+d.ba/100)):''):d.filed?'נכלל בקובץ מס״ב, עוד לא סומן כשולם':'עוד לא סומן כשולם',d.note&&esc(d.note)].filter(Boolean).join(' · ')}</small><div data-open-at role="status"></div></div>${r.broken?'':b('view','פרטי בנק')}${O.can_write&&!r.broken?b('edit','עדכון'):''}${O.can_write?b('del','מחיקה',`data-ask="${n}"`):''}</li>`}).join('')||'<li>לא נמצא.</li>';
    if(L.length>500)$('#tl').insertAdjacentHTML('beforeend','<li>מוצגות 500 הראשונות. בוחרים חודש כדי לראות את השאר.</li>');
    $('#tl').onclick=e=>{const b=e.target.closest('[data-a]');if(b)({view,edit:id=>{edit=row(id);draw();$('#tf input').focus()},del})[b.dataset.a](b.dataset.id,b.closest('li'))}}
  async function view(id,li){const at=li.querySelector('[data-open-at]');if(at.innerHTML){at.innerHTML='';return}
    await act(li,async()=>{const [x]=(await call('open',{ids:[id],why:'view'})).rows;if(!at.isConnected)return;if(!x)throw new Error('changed meanwhile');const h=x.hidden,k=MosditBanks.check(h);
      at.innerHTML=`<dl class="vdl">${[['מספר מזהה',h.id],['בנק',h.bank&&h.bank+' '+(k.name||'')],['סניף',h.branch],['חשבון',h.account],['IBAN',h.iban]].filter(y=>y[1]).map(([l,v])=>`<dt>${l}</dt><dd><bdi>${esc(v)}</bdi></dd>`).join('')||'<dt>לא נשמרו פרטי בנק</dt><dd></dd>'}</dl>`;setTimeout(()=>{if(at.isConnected)at.innerHTML=''},SHOW)})}
  const del=(id,li)=>act(li,async()=>{await Backend.vaultDelete(O.id,'transfers',[id],[row(id).rev]);if(edit&&edit.id===id)edit=null;toast('הועבר לסל המחזור');await refresh()});

  function wire(from){
    const f=$('#tf');if(f){$('#tc').onclick=()=>{edit=null;draw()};f.onsubmit=ev=>{ev.preventDefault();const v={...edit.data};f.querySelectorAll('[data-v]').forEach(i=>v[i.dataset.v]=i.value.trim());v.amount=MosditExport.typed(v.amount);
      const no=!MosditPayments.agorot(v.amount)?'סכום לא תקין.':v.ref&&!/^\d+$/.test(v.ref)?'אסמכתה: ספרות בלבד.':'';if(no){f.querySelector('[role=alert]').textContent=no;return}
      if($('#tbk')&&$('#tbk').checked)for(const k of ['bk','bd','ba','bc'])delete v[k];
      act(f,async()=>{await call('save',{rows:[{...back(edit),data:only(v,LIST)}]});edit=null;toast('נשמר בשרת');await refresh()})}}
    const i=$('#ti button');if(i)i.onclick=()=>act($('#ti'),async()=>{let n=0;
      try{for(let k=0;k<from.length;k+=BATCH){const some=from.slice(k,k+BATCH);await call('save',{rows:some.map(({p,r})=>r?{...back(r),data:only({...r.data,filed:r.data.filed||p.filed,...(r.data.bk?{}:pick0(p))},LIST)}:{data:only(p,LIST),hidden:only(p,HID)})});n+=some.length}}
      catch(e){if(n){toast(`נקלטו ${n} מתוך ${from.length}. ${MosditVault.heb(e)}`);return refresh()}throw e}
      toast(`נקלטו ${n} העברות`);await refresh()});
    const p=$('#tp button');if(p)p.onclick=()=>act($('#tp'),async()=>{const L=shown().filter(r=>!r.broken);if(mo===''&&new Set(L.map(r=>r.data.month)).size>1){$('#tp [role=alert]').textContent='קודם בוחרים חודש אחד ברשימה.';return}
      /* a payment that was made for the same month does not come back as one to pay */
      const now=MosditPayments.month(),gone=L.filter(r=>r.data.month===now&&(r.data.bk||r.data.paid||r.data.filed)),left=gone.length?`. ${gone.length===1?'תשלום אחד לא הועתק':gone.length+' תשלומים לא הועתקו'}, כי ${gone.length===1?'הוא כבר נכלל בקובץ או שולם':'הם כבר נכללו בקובץ או שולמו'} באותו חודש`:'';
      const n=MosditPayments.add(L.filter(r=>!gone.includes(r)).map(r=>({id:(r.id+MosditPayments.month()).slice(-40),name:r.data.name,kind:r.data.kind||'other',amount:r.data.amount,ref:''})));toast((n?`הועתקו ${n} תשלומים`:gone.length===L.length?'לא הועתקו תשלומים':'התשלומים האלה כבר הועתקו')+left)});
    const day=v=>/^\d{4}-\d\d-\d\d$/.test(v)?v.split('-').reverse().join('/'):v;
    MosditVault.boss.wire(box,O,'transfers',{act,toast,esc,name:id=>(row(id)||{data:{name:'העברה שנמחקה'}}).data.name,done:()=>{edit=null;return refresh()},file:async()=>{const L=(await MosditVault.boss.all(call,toast));
      return {what:'העברות של המוסד',name:'העברות',table:[['חודש','מוטב','סכום','אסמכתה','נכלל בקובץ','שולם','יצא מהבנק','הסכום שיצא, אם שונה','הערה','מספר מזהה','בנק','סניף','חשבון','IBAN'],...L.map(({data:d,hidden:h})=>[mon(d.month),d.name,MosditVault.amt(d.amount),d.ref,day(d.filed),day(d.paid),day(out(d)),d.ba?+d.ba/100:'',d.note,h.id,h.bank,h.branch,h.account,h.iban].map(v=>typeof v==='number'?v:txt(v)))]}}})}
  refresh()}

Object.assign(window.MosditCalcs,{budgets,transfers});
window.MosditOrgMoney=Object.freeze({reset,read,toRow,toBudget});
})();
