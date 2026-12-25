/* suppliers-bank.js: the payments of payments.js against what left the bank (M-226). A tab of that screen.
   The movements are those of the bank screen (LocalFiles note 'cash') or of a file read here and not kept.
   Nothing is marked without a press of the button. What is marked lives with the payments: in the memory of the page,
   and in the encrypted file. In a payment: bk (the key of its movement), bc (its account in the bank screen), bd (the day), ba (the sum in agorot, when it is
   not the sum that was written). skip, beside the payments: wordings of movements that are not payments to suppliers. */
(function(){
"use strict";
const SHOW=100,TAIL=10; // rows shown of each group; days of the next month in which a payment of this month may still leave
const B=()=>MosditParentsBank,clean=s=>String(s??'').replace(/["'״׳”“’]/g,'');
/* words that say nothing about who the supplier is */
const COMMON=new Set('בעמ עמ חברה חברת החברה שירותי שירות שרותי שיווק סחר אחזקות ניהול ישראל בישראל עמותה עמותת עיריית מועצה ועד אגודת קבוצת בית מרכז פרטי עוסק מורשה פטור ובניו את של'.split(' '));
const words=s=>B().words(clean(s)),own=s=>words(s).filter(w=>!B().BANK.has(w)&&!COMMON.has(w));
const OTHER=/עמל(ה|ת|ות)|ריבית|דמי ניהול|דמי כרטיס|משכור(ת|ות)|שכר עבודה|מס הכנסה|ביטוח לאומי|מעמ|הלוואה|פנסי|גמל|השתלמות/;
/* what a payment is for, and no more. A line of business, like rides or books, is a part of a supplier's name */
const TRADE=new Set('חוג חוגים הסעה הסעות צהרון טיול טיולים ארוחות הזנה ספרים ביטוח לימוד לימודים'.split(' ')),about=w=>B().ABOUT.has(w)&&!TRADE.has(w);
/* words of the kind of company, which banks add and leave out as they like */
const LEGAL=new Set('בעמ עמ חברה חברת החברה'.split(' '));
/* Is it certain that the wording names this supplier and no one else? Returns why not. all: [key, words of the name] of every supplier */
function doubt(text,key,all){const t=clean(text),raw=all.get(key),b=B(),n=b.named(t,w=>b.BANK.has(w)&&!raw.includes(w)||about(w)&&!raw.includes(w)||LEGAL.has(w));
  if(OTHER.test(words(t).join(' ')))return'אבל לפי התיאור זה שכר, עמלה או מס';
  if(!n.L.some(w=>!b.BANK.has(w)))return'אבל חלק מהשם הוא גם שם של בנק';
  if(raw.some(w=>w.length===1&&!n.L.includes(w)))return'אבל השם בבנק לא מלא';
  if(b.beyond(n,raw,'לב').length)return'אבל בתיאור יש גם מילים אחרות';
  if(raw.some(w=>b.BANK.has(w))&&/בנק|ביט|bit/i.test(t))return'אבל חלק מהשם הוא גם שם של בנק';
  for(const [k,l] of all)if(k!==key&&b.short(n,l,'לב'))return'אבל יש עוד מוטב עם שם דומה';
  return''}
/* the numbers of a movement that may be a reference: not the parts of a date or of an account */
const refs=t=>new Set((String(t).match(/\d+(?:[\/.\-]\d+)*/g)||[]).filter(x=>/^\d+$/.test(x)).map(x=>x.replace(/^0+/,'')));
/* the wording without numbers, so that the same movement of another month is known too */
const wording=t=>words(t).join(' ').slice(0,80);
/* what to leave out next time: the wording when it names someone or something, or else this movement only, because a wording
   like "cheque" or "transfer" would hide every one of them */
const mute=r=>{const w=wording(r.text);return own(r.text).length||OTHER.test(w)?w:'#'+r.key};
const muted=x=>x[0]==='#'?`תנועה אחת מ-${dmy(x.slice(1,11))}, ${x.split('|')[1]/-100} ₪`:x;
const next=(mo,n)=>{const [y,m]=mo.split('-').map(Number);return new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7)};
const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5),sum=l=>l.reduce((s,p)=>s+p.ag,0);

/* P: the state of payments.js. movements: rows of a bank account. month: yyyy-mm.
   Returns {rows, open, back, last}. Each row is money that left, with g:
   sure   one supplier by name or by reference, and the sum is the same: chosen in advance
   pick   something fits but not all of it: the user chooses
   none   no payment fits, so it left without being written
   other  a fee, salaries or a tax by its wording
   open   payments of the month that are not in sure. back: money that came back. last: the last day in the movements */
function compare(P,movements,month,agorot,acc=''){
  const from=month+'-01',until=next(month,1)+'-'+String(TAIL).padStart(2,'0'),all=B().keyed(movements),used=new Set(P.pays.filter(p=>p.bk&&B().here(p,acc)).map(p=>p.bk)),twin=new Set(P.pays.filter(p=>p.bk&&!B().here(p,acc)).map(p=>p.bk)),skip=new Set(P.skip||[]);
  const last=all.reduce((d,r)=>r.date>d?r.date:d,''),sup=new Map(P.suppliers.map(s=>[s.key,{s,w:own(s.name).length?words(s.name).filter(w=>!COMMON.has(w)):[]}])),joined=new Map(P.suppliers.map(s=>{const w=words(s.name);return[s.key,w.length>1?w.join(''):'']})),called=new Map(P.suppliers.map(s=>[s.key,B().tokens(clean(s.name))])),banks=new Set([...called.values()].flat().filter(w=>B().BANK.has(w)));
  const pays=P.pays.filter(p=>p.on&&!p.bk&&sup.has(p.sid)&&p.month>=next(month,-1)&&p.month<=next(month,1)).map(p=>({key:p.key,sid:p.sid,month:p.month,ref:String(p.ref||'').replace(/^0+/,''),filed:p.filed||'',ag:agorot(p.amount)})).filter(p=>p.ag>0),taken=new Set();
  const free=l=>l.filter(p=>!taken.has(p.key)),held=p=>!!sup.get(p.sid).s.chg;
  const out=all.filter(r=>r.ag<0&&r.date>=from&&r.date<=until&&!used.has(r.key)&&!skip.has(wording(r.text))&&!skip.has('#'+r.key)).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0).map(r=>{
    const W=new Set(words(r.text));[...W].forEach(w=>{if(/^[לב]/.test(w)&&w.length>2)W.add(w.slice(1))});
    const full=new Set(),near=new Set();sup.forEach((x,k)=>{if(!x.w.length)return;if(x.w.every(w=>W.has(w)))full.add(k);else if(x.w.some(w=>w.length>2&&W.has(w))||W.has(joined.get(k)))near.add(k)});
    return{...r,ag:-r.ag,mo:r.date.slice(0,7),prev:next(r.date.slice(0,7),-1),full,near,nums:refs(r.text),sayNo:new Map()}});
  const why=(r,k)=>{if(!r.sayNo.has(k))r.sayNo.set(k,doubt(r.text,k,called));return r.sayNo.get(k)};
  /* a wording with a number and no name, or with the name of this supplier */
  const quiet=(r,k)=>!B().named(clean(r.text),w=>B().BANK.has(w)&&!banks.has(w)||about(w)||COMMON.has(w)&&called.get(k).includes(w)).L.length&&!OTHER.test(words(clean(r.text)).join(' '))||!why(r,k);
  /* a payment leaves in its own month, or in the first days of the next one */
  const soon=(r,p)=>p.month===r.mo||p.month===r.prev&&+r.date.slice(8)<=TAIL;
  const own1=(r,l)=>{const m=l.filter(p=>p.month===r.mo);return m.length?m:l}; // of the same month first
  const set=(r,g,opts,why)=>{r.g=g;r.opts=opts.map(l=>l.map(p=>p.key));r.why=why;if(g==='sure')opts[0].forEach(p=>taken.add(p.key))};
  const safe=(r,l,why)=>{if(l.some(held))return false;set(r,'sure',[l],why);return true};
  for(const pass of ['ref','one','group','batch'])for(const r of out){if(r.g||twin.has(r.key))continue;const can=free(pays).filter(p=>soon(r,p));
    if(pass==='ref'){const l=can.filter(p=>p.ag===r.ag&&p.ref.length>3&&r.nums.has(p.ref));if(l.length===1&&quiet(r,l[0].sid))safe(r,l,'לפי האסמכתה והסכום')}
    if(pass==='one'){const l=own1(r,can.filter(p=>p.ag===r.ag&&r.full.has(p.sid)));if(l.length&&new Set(l.map(p=>p.sid)).size===1&&!why(r,l[0].sid))safe(r,[l[0]],'לפי השם והסכום')}
    /* some payments to one supplier that left together */
    if(pass==='group'&&r.full.size===1){const l=own1(r,can.filter(p=>r.full.has(p.sid)));if(l.length>1&&sum(l)===r.ag&&!why(r,l[0].sid))safe(r,l,`לפי השם, ${l.length} תשלומים יחד`)}
    /* a MASAV file leaves the account as one sum */
    if(pass==='batch'&&/מסב/.test(words(r.text).join(' '))){const by=new Map();can.filter(p=>p.filed&&p.filed<=r.date&&days(p.filed,r.date)<=45).forEach(p=>by.set(p.filed,[...by.get(p.filed)||[],p]));
      const l=[...by.values()].filter(l=>l.length>1&&sum(l)===r.ag);if(l.length===1)safe(r,l[0],`קובץ מס״ב, ${l[0].length} תשלומים יחד`)}}
  for(const r of out){if(r.g)continue;const can=free(pays),name=can.filter(p=>r.full.has(p.sid)),same=can.filter(p=>p.ag===r.ag),one=l=>l.slice(0,8).map(p=>[p]);
    const hold=[...name,...same].find(p=>p.ag===r.ag&&held(p)&&(r.full.has(p.sid)||p.ref.length>3&&r.nums.has(p.ref)));
    if(hold){set(r,'pick',[[hold]],'שימו לב: חשבון הבנק של המוטב השתנה ועוד לא אומת');continue}
    const exact=name.filter(p=>p.ag===r.ag);if(exact.length){set(r,'pick',one(exact),new Set(exact.map(p=>p.sid)).size>1?'כמה מוטבים מתאימים':exact.some(p=>soon(r,p))&&why(r,exact[0].sid)?'השם והסכום מתאימים, '+why(r,exact[0].sid):'השם והסכום מתאימים, אבל התשלום רשום לחודש אחר');continue}
    const part=same.filter(p=>r.near.has(p.sid));if(part.length){set(r,'pick',one(part),'חלק מהשם, והסכום מתאים');continue}
    const near=own1(r,name.filter(p=>soon(r,p)));if(near.length){set(r,'pick',one(near.sort((a,b)=>Math.abs(a.ag-r.ag)-Math.abs(b.ag-r.ag))),'לפי השם, אבל הסכום שונה');continue}
    const all1=can.filter(p=>p.month===r.mo);if(all1.length>1&&sum(all1)===r.ag){set(r,'pick',[all1],'הסכום הכולל של כל התשלומים בחודש');continue}
    const other=OTHER.test(words(r.text).join(' '));if(same.some(p=>soon(r,p))&&!other){set(r,'pick',one(same.filter(p=>soon(r,p))),'רק הסכום מתאים');continue}
    set(r,other?'other':'none',[],'')}
  /* the same movement was marked in another account: the user decides if this is one more */
  out.forEach(r=>{if(twin.has(r.key)){r.g='pick';r.why='תנועה זהה כבר סומנה בחשבון בנק אחר'+(r.why?'. '+r.why:'')}});
  /* a payee whose new account was not verified is said in every choice that holds one of its payments */
  const wait=new Set(pays.filter(held).map(p=>p.key)),HOLD='שימו לב: חשבון הבנק של המוטב השתנה ועוד לא אומת';
  out.forEach(r=>{if(r.opts.flat().some(k=>wait.has(k))&&!r.why.includes(HOLD))r.why=HOLD+(r.why?'. '+r.why:'')});
  const inMonth=new Set(pays.filter(p=>p.month===month).map(p=>p.key));
  const rows=out.filter(r=>r.mo===month||r.opts.flat().some(k=>inMonth.has(k)));
  const back=all.filter(r=>r.ag>0&&r.date>=from&&B().BACK.test(BankBook.plain(clean(r.text)))).map(r=>({...r,who:P.pays.filter(p=>p.bk&&p.bd<=r.date&&days(p.bd,r.date)<=60&&(p.ba||agorot(p.amount))===r.ag)})).filter(r=>r.who.length);
  return{rows,open:pays.filter(p=>p.month===month&&!taken.has(p.key)).map(p=>p.key),back,last}}

/* the fields of this file when an encrypted file is opened */
const text=(v,n)=>typeof v==='string'?v.slice(0,n):'';
function kept(x){return typeof x.bk==='string'&&x.bk&&/^\d{4}-\d{2}-\d{2}$/.test(x.bd)?{bk:text(x.bk,60),bd:x.bd,...(text(x.bc,40)?{bc:text(x.bc,40)}:{}),...(Number.isSafeInteger(x.ba)&&x.ba>0?{ba:x.ba}:{})}:{}}
const skips=o=>[...new Set((Array.isArray(o.skip)?o.skip:[]).map(x=>text(x,80)).filter(Boolean))];
const unlink=p=>{delete p.bk;delete p.bc;delete p.bd;delete p.ba;return p};
const dmy=d=>d.split('-').reverse().join('/');

/* ---------- screen ---------- */
let V=null; // what is chosen here, for the payments that are open now: {P, acc, file, msg, undo}
async function panel(el,o){
  const {P,H,uid,agorot,touch,again}=o,{esc,ils,toast}=H,$=q=>el.querySelector(q),money=a=>ils(a/100),L=window.LocalFiles;
  if(!V||V.P!==P)V={P};const v=V;let data=null;
  try{const id=await Backend.uid();data=id&&L&&L.available()?await L.getNote(id,'cash'):null}catch(e){}
  if(!el.isConnected||V!==v)return;
  const accs=(data&&Array.isArray(data.accounts)?data.accounts:[]).filter(a=>a&&(a.rows||[]).length&&MosditScope.mine(a)),same=accs.find(a=>MosditScope.bodyOf(a)===MosditScope.bodyOf(P));
  if(!v.file&&!accs.some(a=>a.id===v.acc))v.acc=(same||accs.find(a=>B().fit(a,P))||{}).id||'';
  const moves=v.file?v.file.rows:(accs.find(a=>a.id===v.acc)||{}).rows||[],R=moves.length?compare(P,moves,P.month,agorot,v.file?'':v.acc):null;
  const pay=new Map(P.pays.map(p=>[p.key,p])),sup=new Map(P.suppliers.map(s=>[s.key,s])),name=k=>(sup.get(pay.get(k).sid)||{}).name||'';
  const mine=P.pays.filter(p=>p.month===P.month&&p.on),done=mine.filter(p=>p.bk),G=g=>R.rows.filter(r=>r.g===g),total=l=>l.reduce((s,p)=>s+(agorot(p.amount)||0),0);
  const end=new Date(Date.parse(next(P.month,1)+'-01')-864e5).toISOString().slice(0,10);
  const label=l=>l.length>1?`${new Set(l.map(name)).size===1?name(l[0])+', ':''}${l.length} תשלומים יחד`:`${name(l[0])}, ${money(agorot(pay.get(l[0]).amount))}${pay.get(l[0]).month===P.month?'':' ('+pay.get(l[0]).month.split('-').reverse().join('/')+')'}`;
  const full=r=>l=>l.length>1?l.map(k=>`${name(k)}: ${money(agorot(pay.get(k).amount))}`).join(', '):agorot(pay.get(l[0]).amount)!==r.ag?`רשום ${money(agorot(pay.get(l[0]).amount))}, יצא ${money(r.ag)}`:'';
  const table=g=>{const l=G(g);return `<div class="scroll"><table class="pbk"><thead><tr><th>תאריך</th><th>התיאור בבנק</th><th class="n">סכום</th><th>מה לרשום</th>${g==='none'||g==='other'?'':'<th>למה</th>'}</tr></thead><tbody>${l.slice(0,SHOW).map(r=>{const i=R.rows.indexOf(r),who=`${dmy(r.date)}, ${money(r.ag)}`;
    return `<tr><td>${dmy(r.date)}</td><td>${esc(r.text)}</td><td class="n">${money(r.ag)}</td><td><select data-r="${i}" aria-label="מה לרשום לתנועה מ-${esc(who)}"><option value="">לא לרשום</option>${r.opts.map((p,j)=>`<option value="${j}" ${g==='sure'&&!j?'selected':''}>${esc(label(p))}</option>`).join('')}${P.suppliers.length?'<option value="new">תשלום שלא נרשם, למוטב…</option>':''}<option value="skip">לא תשלום לספק, לא להציג שוב</option></select><input data-n="${i}" list="sbl" maxlength="250" autocomplete="off" placeholder="שם המוטב" aria-label="שם המוטב לתנועה מ-${esc(who)}" hidden><small data-s="${i}"></small></td>${g==='none'||g==='other'?'':`<td>${esc(r.why)}</td>`}</tr>`}).join('')}</tbody></table></div>${l.length>SHOW?`<p class="note">מוצגות ${SHOW} הראשונות מתוך ${l.length}. השאר יופיעו אחרי שרושמים אותן.</p>`:''}`};
  const part=(g,title,open)=>{const n=G(g).length;return !n?'':open?`<h3>${title} <small class="note">${n}</small></h3>${table(g)}`:`<details><summary>${title} (${n})</summary>${table(g)}</details>`};
  /* two cards of one name, for example the old account and the new one, are told apart by the account */
  const twice=new Set(P.suppliers.map(s=>s.name).filter((n,i,l)=>l.indexOf(n)!==i)),called=s=>s.name+(twice.has(s.name)?' · '+(s.account?'חשבון '+s.account:s.id||s.key):'');
  const line=p=>`${esc((sup.get(p.sid)||{}).name||'')}, ${money(agorot(p.amount)||0)}`;
  el.innerHTML=`<div class="calc"><div class="panel"><div class="fl"><label class="f">חודש<input id="sbd" type="month" placeholder="למשל 09/2026" value="${esc(P.month)}"></label>${accs.length?`<label class="f">חשבון ממסך הבנקים<select id="sba">${v.acc||v.file?'':'<option value="" selected>בחירת חשבון</option>'}${accs.map(a=>`<option value="${esc(a.id)}" ${!v.file&&a.id===v.acc?'selected':''}>${esc(a.name)}</option>`).join('')}${v.file?`<option value="" selected>${esc(v.file.name)}</option>`:''}</select></label>`:''}<label class="f">${accs.length?'או קובץ אחר מהבנק':'קובץ מהבנק, אקסל או CSV'}<input id="sbf" type="file" accept=".xlsx,.xls,.csv"></label></div>
      <p class="note">המערכת מחפשת כל תשלום בין התנועות שיצאו מהחשבון, לפי שם המוטב, האסמכתה והסכום. שום דבר לא מסומן בלי לחיצה שלך. הסימון נשמר בקובץ המוצפן, יחד עם התשלומים.</p>${accs.length?'':'<p class="note">דף בנק ששומרים ב<a href="#cash">מצב הבנקים ותחזית</a> יופיע כאן לבד.</p>'}<p id="sbm" role="status">${esc(v.msg||'')}</p>${v.undo?'<div class="row"><button class="btn g" type="button" id="sbu">ביטול הסימון האחרון</button></div>':''}</div>
     <div class="res"><div class="lab">עוד לא סומן שיצא מהבנק</div><div class="big">${money(total(mine)-total(done))}</div><dl><dt>רשום לתשלום בחודש</dt><dd>${money(total(mine))}</dd><dt>סומן שיצא</dt><dd>${money(total(done))}</dd>${R?`<dt>יצא בלי רישום</dt><dd>${money(sum(G('none')))}</dd>`:''}</dl></div></div>
   ${!R?'<div class="empty sec">בחרו חשבון או קובץ מהבנק כדי להשוות.</div>':`<div class="sec panel" id="pbk"><h2>מה יצא מהחשבון</h2>${R.last<end?`<p class="unote">התנועות מגיעות רק עד ${R.last?dmy(R.last):''}. תשלום שיצא אחרי התאריך הזה לא יימצא כאן.</p>`:''}
     ${R.rows.length?`${part('sure','נמצא תשלום מתאים',true)}${part('pick','צריך לבחור',true)}${part('none','יצא בלי רישום',true)}${part('other','עמלות, שכר, מיסים והלוואות')}<datalist id="sbl">${P.suppliers.map(s=>`<option value="${esc(called(s))}">`).join('')}</datalist><p id="sbe" role="status"></p><div class="row"><button class="btn" type="button" id="sbs"></button></div>`:'<div class="empty">אין תנועות חדשות לבדיקה בחודש הזה.</div>'}</div>
    ${R.open.length?`<div class="sec panel"><h2>רשום, ועוד לא נמצא בבנק <small class="note">${R.open.length}</small></h2><ul class="vlist">${R.open.slice(0,SHOW).map(k=>`<li>${line(pay.get(k))}${G('pick').some(r=>r.opts.flat().includes(k))?' (יש תנועה אפשרית ברשימה למעלה)':''}</li>`).join('')}</ul>${R.open.length>SHOW?`<p class="note">ועוד ${R.open.length-SHOW}.</p>`:''}</div>`:''}
    ${R.back.length?`<div class="sec panel"><h2>ייתכן שתשלום חזר</h2><ul class="vlist">${R.back.slice(0,20).map(r=>`<li>${dmy(r.date)}, ${money(r.ag)}, ${esc(r.text)}. סומן שיצא באותו סכום: ${r.who.slice(0,5).map(p=>esc((sup.get(p.sid)||{}).name||'')).join(', ')}.</li>`).join('')}</ul><p class="note">אם הכסף חזר, מבטלים למטה את הסימון, והתשלום חוזר להמתין.</p></div>`:''}`}
   ${done.length?`<details class="sec"><summary>סומן שיצא מהבנק (${done.length})</summary><ul class="vlist">${done.map(p=>`<li>${line(p)}, ב-${dmy(p.bd)}${p.ba?`. <b>מהבנק יצאו ${money(p.ba)}</b>`:''} <button class="link" type="button" data-un="${esc(p.key)}" aria-label="ביטול הסימון של ${line(p)}">ביטול הסימון</button></li>`).join('')}</ul></details>`:''}
   ${(P.skip||[]).length?`<details class="sec"><summary>תנועות שלא מוצגות (${P.skip.length})</summary><ul class="vlist">${P.skip.map((w,i)=>`<li>${esc(muted(w))} <button class="link" type="button" data-sk="${i}" aria-label="להציג שוב: ${esc(muted(w))}">להציג שוב</button></li>`).join('')}</ul></details>`:''}`;
  const fresh=()=>{v.msg='';v.undo=null;again()};
  $('#sbd').onchange=e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)){P.month=e.target.value;fresh()}};
  if($('#sba'))$('#sba').onchange=e=>{v.file=null;v.acc=e.target.value;fresh()};
  $('#sbf').onchange=async e=>{const f=e.target.files[0];if(!f)return;$('#sbm').textContent='קורא את הקובץ…';
    try{const k=await BankBook.read(f,H,{ask:true});if(V!==v||!el.isConnected)return;v.file={name:f.name.slice(0,80),rows:k.rows};fresh()}
    catch(er){if($('#sbm'))$('#sbm').textContent=er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.'}};
  /* the button that was pressed is gone: the focus goes to what undoes it, or back to it after undoing */
  const land=()=>{const e=v.to&&$(v.to);v.to='';if(e){e.focus({preventScroll:true});e.scrollIntoView({block:'nearest'})}};
  /* Enter that is held down is one press. Otherwise writing and undoing would go round, and end by chance */
  ['#sbs','#sbu'].forEach(q=>{if($(q))$(q).onkeydown=e=>{if(e.repeat&&e.key==='Enter')e.preventDefault()}});
  if($('#sbu'))$('#sbu').onclick=()=>{const u=v.undo;P.pays=P.pays.filter(p=>!u.made.includes(p.key));P.pays.forEach(p=>{if(u.keys.includes(p.key))unlink(p)});P.skip=u.skip;v.undo=null;v.msg='הסימון בוטל.';v.to='#sbs';touch();again()};
  el.querySelectorAll('[data-un]').forEach(b=>b.onclick=()=>{unlink(pay.get(b.dataset.un));touch();fresh()});
  el.querySelectorAll('[data-sk]').forEach(b=>b.onclick=()=>{P.skip=P.skip.filter((x,i)=>i!==+b.dataset.sk);touch();fresh()});
  if(!$('#sbs'))return land();
  const chosen=()=>{const out=[],bad=[],made=[],skip=[],seen=new Set();el.querySelectorAll('[data-r]').forEach(s=>{const r=R.rows[+s.dataset.r],x=s.value;if(!x)return;
    if(x==='skip')return skip.push(r);if(x==='new'){const i=s.nextElementSibling,c=P.suppliers.filter(c=>called(c)===i.value.trim());return c.length?made.push({r,s:c[0]}):bad.push([i,'בחרו מוטב מהרשימה, או „לא לרשום”.'])}
    const l=r.opts[+x];if(l.some(k=>seen.has(k)))return bad.push([s,'אותו תשלום נבחר לשתי תנועות. השאירו רק אחת.']);l.forEach(k=>seen.add(k));out.push({r,l})});return{out,made,skip,bad}};
  const show=s=>{const r=R.rows[+s.dataset.r],l=r.opts[+s.value];s.parentNode.querySelector('[data-s]').textContent=s.value&&l?full(r)(l):''};
  const count=()=>{const c=chosen(),n=c.out.length+c.made.length+c.skip.length;$('#sbs').disabled=!n&&!c.bad.length;$('#sbs').textContent=n===1?'שמירת תנועה אחת':`שמירת ${n} תנועות`};
  el.querySelectorAll('[data-r]').forEach(s=>{show(s);s.onchange=()=>{const i=s.nextElementSibling;i.hidden=s.value!=='new';if(!i.hidden)i.focus();show(s);$('#sbe').textContent='';count()}});
  el.querySelectorAll('[data-n]').forEach(i=>i.oninput=count);count();land();
  $('#sbs').onclick=()=>{const c=chosen();if(c.bad.length){$('#sbe').textContent=c.bad[0][1];c.bad[0][0].focus();return}
    const from=v.file?'':v.acc,u={keys:[],made:[],skip:(P.skip||[]).slice()};
    c.out.forEach(({r,l})=>l.forEach(k=>{const p=pay.get(k);p.bk=r.key;p.bd=r.date;if(from)p.bc=from;if(l.length===1&&agorot(p.amount)!==r.ag)p.ba=r.ag;u.keys.push(k)}));
    c.made.forEach(({r,s})=>{const key=uid();P.pays.push({key,sid:s.key,month:r.mo,amount:String(r.ag/100),ref:'',on:true,filed:'',bk:r.key,bd:r.date,...(from?{bc:from}:{})});u.made.push(key)});
    if(c.skip.length)P.skip=[...new Set([...u.skip,...c.skip.map(r=>mute({...r}))])];
    const n=u.keys.length+u.made.length;v.undo=u;v.msg=[n===1?'תשלום אחד סומן שיצא מהבנק.':n?`${n} תשלומים סומנו שיצאו מהבנק.`:'',c.skip.length?'התנועות שסימנתם לא יוצגו שוב, גם בחודשים הבאים כשהתיאור זהה. אפשר להחזיר אותן בסוף העמוד.':''].filter(Boolean).join(' ')+' כדי לשמור גם לפעם הבאה, שומרים קובץ מוצפן בלשונית הראשונה.';v.to='#sbu';touch();again();toast('נשמר בדף')};
}
window.MosditSuppliersBank=Object.freeze({compare,kept,skips,unlink,panel,reset(){V=null}});
})();
