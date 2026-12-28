/* payments.js: suppliers and payees, payments by month, and a MASAV file for trial.
   Bank details and identity numbers are held in memory only: never sent to the server and never written to browser storage.
   Closing the tab or signing out drops them. To keep them, the user saves one file encrypted with a password. */
(function(){
"use strict";
const KINDS={supplier:'ספק',grant:'מלגה',other:'אחר'},MANY={supplier:'ספקים',grant:'מקבלי מלגות',other:'אחר'};
const fresh=()=>({suppliers:[],pays:[],set:{inst:'',sender:'',name:'',enc:'cp862',order:'visual'},month:'',dirty:false,imp:null});
let P=fresh(),turn=0;   // turn: a number for every change, so that a file being made knows what came after it
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const shift=(mo,n)=>{const [y,m]=mo.split('-').map(Number);return iso(new Date(y,m-1+n,1)).slice(0,7)};
/* "1,234.50" -> 123450 agorot; NaN when it is not a positive amount with up to two decimals */
const agorot=v=>{const s=MosditExport.signed(v);if(!s||!MosditExport.thousands(v)||MosditExport.typed(v)==='NaN'||!/^\d{0,11}(\.\d+)?$/.test(s)||s==='.')return NaN;
  const x=+s*100,n=Math.round(x);return n>0&&Math.abs(x-n)<1e-3?n:NaN};
/* a change of account that nobody verified yet (payguard.js) */
const HELD='פרטי הבנק השתנו ועוד לא אומתו בטלפון. מאמתים בלשונית „ספקים ומוטבים”';
const G=window.MosditPayGuard,me=()=>{const x=window.MosditAuth&&MosditAuth.profile();return x&&x.full_name||''};
const idOk=v=>{const s=String(v??'').replace(/[\s\-]/g,'').replace(/\.0+$/,'');return MosditValidate.israeliId(s)?s.padStart(9,'0'):null};

/* problems of a supplier card: {errors, warns, bank} */
function checkSupplier(s){const b=MosditBanks.check(s),errors=b.errors.slice(),warns=b.warns.slice();
  if(!Masav.clean(s.name))errors.unshift('חסר שם');else if(Masav.clean(s.name).length>16)warns.push('השם יקוצר ל-16 תווים בקובץ');
  if(!String(s.id||'').trim())errors.push('חסר מספר מזהה');else if(!idOk(s.id))errors.push('מספר מזהה: ספרת הביקורת לא מתאימה');
  const at=MosditBanks.branch(b,iso(new Date()));if(at&&at.warn)warns.push(at.warn);
  return {errors,warns,b}}
/* two cards with the same account and different numbers, the same number twice, or the same name with another number and account, are worth a second look */
function clashes(list){const by={},out={};const add=(k,s)=>{(by[k]=by[k]||[]).push(s)};
  for(const s of list){const b=MosditBanks.check(s),id=idOk(s.id);if(!b.errors.length)add('a'+b.bank+b.branch+b.account,s);if(id)add('i'+id,s);if(G.nameKey(s))add('n'+G.nameKey(s),s)}
  for(const k in by)if(by[k].length>1&&(k[0]!=='n'||new Set(by[k].map(s=>idOk(s.id)||s.key)).size>1&&new Set(by[k].map(G.acc)).size>1))by[k].forEach(s=>{(out[s.key]=out[s.key]||[]).push(k[0]==='a'?'אותו חשבון בנק מופיע אצל עוד מוטב':k[0]==='i'?'אותו מספר מזהה מופיע פעמיים':'יש כרטיס נוסף באותו שם, עם מספר מזהה וחשבון אחרים')});
  return out}

/* ---------- encrypted file ---------- */
const ITER=600000,b64=u=>{let s='';u=new Uint8Array(u);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)},un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function keyOf(pass,salt,iter){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass.normalize('NFC')),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:iter},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
/* app names the screen the file belongs to, so a file of one screen does not open in another */
async function seal(obj,pass,app='mosdit-payments'){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await keyOf(pass,salt,ITER),new TextEncoder().encode(JSON.stringify(obj)));
  return JSON.stringify({app,v:1,iter:ITER,salt:b64(salt),iv:b64(iv),data:b64(data)})}
async function unseal(text,pass,app='mosdit-payments'){const o=JSON.parse(text);if(o.app!==app||o.v!==1||!(o.iter>=1e5&&o.iter<=5e6))throw new Error('format');
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(o.iv)},await keyOf(pass,un64(o.salt),o.iter),un64(o.data))))}
const str=(v,n)=>String(v??'').slice(0,n||200);
/* a file is input like any other: only known fields come in, as text */
function load(o){if(o.kind)throw new Error('format');const p=fresh(),keys=new Set(); // a file of another screen
  for(const s of o.suppliers||[]){const key=str(s.key,40);if(!key||keys.has(key))continue;keys.add(key);p.suppliers.push({key,kind:KINDS[s.kind]?s.kind:'other',name:str(s.name),id:str(s.id,20),address:str(s.address),bank:str(s.bank,40),branch:str(s.branch,10),account:str(s.account,20),iban:str(s.iban,40),...G.load(s)})}
  for(const x of o.pays||[])if(keys.has(x.sid)&&/^\d{4}-\d{2}$/.test(x.month))p.pays.push({key:uid(),sid:x.sid,month:x.month,amount:str(x.amount,20),ref:str(x.ref,20),on:x.on!==false,req:str(x.req,40),filed:/^\d{4}-\d{2}-\d{2}$/.test(x.filed)?x.filed:'',...MosditSuppliersBank.kept(x)});
  p.skip=MosditSuppliersBank.skips(o);
  const s=o.set||{};p.set={inst:str(s.inst,8),sender:str(s.sender,5),name:str(s.name),enc:Masav.ENC[s.enc]?s.enc:'cp862',order:s.order==='logical'?'logical':'visual'};
  Object.assign(p,MosditScope.kept(o));return p}

/* ---------- file import ---------- */
const COLS=[['','לא לקלוט'],['name','שם'],['kind','סוג'],['id','מספר מזהה'],['bank','בנק'],['branch','סניף'],['account','חשבון'],['iban','IBAN'],['phone','טלפון'],['address','כתובת'],['amount','סכום'],['ref','אסמכתה']];
const ALIAS={name:/^(שם|שם ה?(מוטב|ספק|זכאי|מקבל|חשבון|תלמיד|עובד|מלא)|מוטב|ספק|name|(שם )?ה?מקבלי? ה?מלג(ה|ות)|(שם )?ה?מלגאי)$/,kind:/^סוג( ה?(מוטב|כרטיס|ספק))?$/,id:/(ת[."]?ז|ח[."]?פ|ע[."]?ר|ע[."]?מ|זהות|מזהה|עוסק|מס(פר)? (חברה|עמותה))/,iban:/iban/i,phone:/^(מס(פר)? )?(טל(פון)?|נייד|סלולרי|phone)( נייד)?$/i,bank:/^(קוד |מס(פר)? |שם )?ה?בנק$/,branch:/סניף/,account:/חשבון/,address:/כתובת/,amount:/(סכום|לתשלום|סה"?כ|amount)/,ref:/(אסמכת|חשבונית|מס(פר)? ספק|קוד ספק)/};
const hn=h=>String(h??'').replace(/[״”“]/g,'"').replace(/[׳’:*]/g,'').replace(/\s+/g,' ').trim();
/* finds the header row in the first rows and maps each column by its title. alias: {field: pattern}, must: the field
   without which a row is not a header. max: longest title that still counts as one */
function detect(rows,alias=ALIAS,must='name',max=40){let best={at:0,map:[],n:0};
  rows.slice(0,15).forEach((r,at)=>{const used=new Set(),map=r.map(h=>{h=hn(h);if(!h||h.length>max)return '';const k=Object.keys(alias).find(k=>!used.has(k)&&alias[k].test(h));if(k)used.add(k);return k||''});
    const n=used.has(must)?used.size:0;if(n>best.n)best={at,map,n}});
  return best.n>=2?best:{at:-1,map:(rows[0]||[]).map(()=>''),n:0}}
function readRows(rows,at,map){return rows.slice(at+1).map(r=>{const o={};map.forEach((k,i)=>{if(k)o[k]=String(r[i]??'').trim().replace(/^(\d+)\.0+$/,'$1')});
    /* "12-345-678901" in one cell */
    const m=!o.bank&&!o.branch&&String(o.account||'').match(/^(\d{1,2})\s*[-\/]\s*(\d{1,3})\s*[-\/]\s*(\d{3,9})$/);if(m){o.bank=m[1];o.branch=m[2];o.account=m[3]}
    return o}).filter(o=>o.name&&!MosditIntake.total(o.name)&&!MosditIntake.example(o.name))}
/* What a file would add, before anything changes. A payee is known by the number, and by the name when one of the two has none.
   A known payee is not changed. Other bank details always make a card of their own, which payguard.js holds until the change is
   verified by phone. A payment that is already in the month (payee, amount, reference) is not added again. */
const account=x=>{const q=MosditBanks.check(x);return q.bank+q.branch+q.account},payOf=p=>[p.sid,agorot(p.amount),String(p.ref||'').replace(/^0+/,'')].join('|');
/* the kind of a new card: what the file says, and otherwise what was chosen for the whole file */
const kindOf=(v,all)=>/מלג/.test(v||'')?'grant':/^ספק/.test(hn(v))?'supplier':hn(v)==='אחר'?'other':all;
function plan(rows,cards,pays,month,at,kind='supplier'){const R={cards:[],pays:[],known:0,dup:0,held:[],bad:[],diff:[]},have={};pays.filter(p=>p.month===month).forEach(p=>have[payOf(p)]=(have[payOf(p)]||0)+1);
  /* the cards that may be of the same payee, in their order: only these are compared */
  const old=new Set(cards),nth=new Map(),nums=new Map(),names=new Map(),digits=v=>String(v||'').replace(/\D/g,'').replace(/^0+/,''),put=(m,k,s)=>{if(!k)return;const l=m.get(k);l?l.push(s):m.set(k,[s])},file=s=>{nth.set(s,nth.size);put(nums,digits(s.id),s);put(names,G.nameKey(s),s)};cards.forEach(file);
  const maybe=(id,name)=>[...new Set([...(digits(id)&&nums.get(digits(id))||[]),...(names.get(name)||[])])].sort((a,b)=>nth.get(a)-nth.get(b));
  for(const r of rows){const c=checkSupplier(r),id=idOk(r.id)||r.id||'',name=G.nameKey(r),all=maybe(id,name);
    const bare=!r.account&&!r.iban,fit=all.filter(x=>id&&x.id?x.id===id:G.nameKey(x)===name);
    /* the row does not say to which account, and there are several: the money must not go to the first one, which may be the old one */
    if(bare&&r.amount&&new Set(fit.map(x=>(x.id||'')+'|'+account(x))).size>1){R.bad.push(`${r.name}: יש ברשימה כמה כרטיסים מתאימים עם חשבונות שונים, והתשלום לא ייכנס. מוסיפים לקובץ מספר מזהה וחשבון, או רושמים את התשלום ביד`);continue}
    let s=fit.find(x=>bare||account(x)===account(r));
    if(s){if(old.has(s))R.known++}
    else{const u=!r.bank&&!r.account&&c.b.iban;s={key:uid(),kind:kindOf(r.kind,kind),name:r.name,id,address:r.address||'',bank:u?c.b.bank:r.bank||'',branch:u?c.b.branch:r.branch||'',account:u?c.b.account.replace(/^0+/,''):r.account||'',iban:r.iban||'',phone:r.phone||''};
      if(G.track(s,null,all,at))R.held.push(s.name);R.cards.push(s);file(s);if(c.errors.length)R.bad.push(`${r.name}: ${c.errors.join(', ')}`)}
    if(!r.amount)continue;const a=agorot(r.amount);if(Number.isNaN(a)){R.bad.push(`${r.name}: סכום לא תקין, והתשלום לא ייכנס`);continue}
    const p={key:uid(),sid:s.key,month,amount:MosditExport.signed(r.amount),ref:/^\d{1,20}$/.test(r.ref||'')?r.ref:'',on:true,filed:''},k=payOf(p);if(have[k]){have[k]--;R.dup++}else R.pays.push(p)}
  /* a corrected file of the same month: the payee has here a payment that the file does not, with no other reference. It is the
     same payment with a new amount or a second one, and only the user knows. One that was sent or seen at the bank is not changed */
  const left=pays.filter(p=>{if(p.month!==month)return false;const k=payOf(p);if(!have[k])return false;have[k]--;return true}),no=p=>String(p.ref||'').replace(/^0+/,'');
  R.pays=R.pays.filter(p=>{const i=left.findIndex(x=>x.sid===p.sid&&(!no(x)||!no(p)||no(x)===no(p)));if(i<0)return true;
    R.diff.push({p,old:left[i],shut:!!(left[i].filed||left[i].bk),name:([...cards,...R.cards].find(s=>s.key===p.sid)||{}).name||''});left.splice(i,1);return false});
  return R}

/* ---------- verifying a change of account: also used by the shared cards (org-vault.js) ---------- */
function verifyBox(s,esc){const c=s.chg,ph=(s.log||[]).filter(x=>x.t==='phone').pop();
    return `<form class="panel" id="vf" novalidate><h2 id="vh" tabindex="-1">אימות שינוי חשבון: ${esc(s.name)}</h2>
     <dl><dt>החשבון הקודם${c.other?' (בכרטיס אחר של אותו מוטב)':''}</dt><dd>${esc(G.show(c.from))}</dd><dt>החשבון החדש</dt><dd>${esc(G.show(s))}</dd></dl>
     <p>הודעה על שינוי חשבון היא דרך מוכרת להונאה, גם כשהיא נראית אמיתית. מתקשרים למוטב במספר שהכרתם לפני ההודעה, ומבקשים ממנו להקריא את החשבון החדש. לא מתקשרים למספר שכתוב בהודעה עצמה.</p>
     ${ph?`<p class="note"><b>שימו לב:</b> הטלפון בכרטיס ${ph.from?'הוחלף':'נוסף'} ב-${esc(ph.at.split('-').reverse().join('/'))}. ${ph.from?`המספר הקודם: <bdi>${esc(ph.from)}</bdi>`:'אם הוא נלקח מההודעה על השינוי, לא מתקשרים אליו.'}</p>`:''}
     <div class="fl"><label class="f">מאיפה המספר<select id="vs"><option value="">בחירה</option>${Object.entries(G.SRC).filter(([k])=>k!=='card'||c.phone).map(([k,n])=>`<option value="${k}">${esc(n)}${k==='card'?': '+esc(c.phone):''}</option>`).join('')}</select></label>
      <label class="f" id="vpl">מספר הטלפון<input id="vp" dir="ltr" inputmode="tel" maxlength="20" autocomplete="off"></label><label class="f">עם מי דיברתם<input id="vw" maxlength="60" autocomplete="off"></label><label class="f">עובד נוסף שאישר (מומלץ בסכום גבוה)<input id="v2" maxlength="60" autocomplete="off"></label></div>
     <label class="check"><input type="checkbox" id="vk"><span>המספר לא נלקח מההודעה על השינוי, והמוטב אישר את החשבון החדש</span></label><p id="vm" role="alert"></p>
     <div class="row"><button class="btn" type="submit">רישום שהשינוי אומת</button>${c.other?'':'<button class="btn g" type="button" id="vu" data-ask="החשבון החדש, ולהחזיר את הקודם">השינוי לא נכון</button>'}<button class="btn g" type="button" id="vc">אחר כך</button></div>${c.other?'<p class="note">אם החשבון החדש לא נכון, מוחקים את הכרטיס הזה ברשימה. הכרטיס הקודם נשאר.</p>':''}</form>`}
/* close(): later. done(text): s was changed, verified or put back, and is kept by the caller */
function bindVer(b,s,close,done){const $=x=>b.querySelector(x),now=iso(new Date());
  $('#vs').onchange=()=>{$('#vpl').hidden=$('#vs').value==='card'};
  $('#vc').onclick=close;
  if($('#vu'))$('#vu').onclick=()=>{G.undo(s,me(),now);done('החשבון הקודם הוחזר')};
  $('#vf').onsubmit=e=>{e.preventDefault();const x=G.verify(s,{src:$('#vs').value,phone:$('#vp').value.trim(),who:$('#vw').value.trim(),second:$('#v2').value.trim(),known:$('#vk').checked},me(),now);
    if(x){$('#vm').textContent=x;return}done('האימות נרשם')}}

/* ---------- screen ---------- */
const TABS=[['list','ספקים ומוטבים'],['pay','תשלומים לפי חודש'],['bank','מול הבנק'],['file','קובץ מס״ב'],['check','בדיקת חשבון']];
function payments(m,t,H){
  const {esc,ils,toast,topicHead,readFile}=H,money=a=>ils(a/100);
  if(!P.month)P.month=iso(new Date()).slice(0,7);
  m.innerHTML=topicHead(t)+`<p class="note">פרטי הבנק והזהות נמצאים בזיכרון של הדף בלבד. הם לא נשלחים לשרת ולא נשמרים בדפדפן, ונמחקים בסגירת הדף או ביציאה מהמערכת. כדי להמשיך בפעם אחרת, שמרו קובץ מוצפן בלשונית הראשונה.</p>
   <div class="seg btabs" role="group" aria-label="חלקי המסך">${TABS.map(([k,n])=>`<button type="button" data-pt="${k}">${esc(n)}</button>`).join('')}</div><div id="pbody"></div>`;
  let edit=null,ver='',only='';   // ver: the card whose change is being verified. only: the kind of cards on show
  const body=()=>m.querySelector('#pbody'),sup=k=>P.suppliers.find(s=>s.key===k),touch=()=>{P.dirty=++turn};
  /* the list of branches comes after the screen is drawn. The tab then redraws only what depends on it, so nothing that was typed is lost */
  let redraw=null;
  const BR={ok:'הסניפים נבדקו מול רשימת הסניפים של בנק ישראל (<span dir="ltr">data.gov.il</span>). הרשימה לא כוללת כל סניף שנסגר, ולכן זו אזהרה בלבד.',no:'קיום הסניפים לא נבדק: רשימת הסניפים של בנק ישראל לא נטענה. אפשר להמשיך כרגיל.'};
  const places=f=>{redraw=f;MosditBanks.places().then(ok=>{if(redraw!==f||!m.isConnected)return;f();const n=body().querySelector('[data-br]');if(n)n.innerHTML=ok?BR.ok:BR.no})};
  const go=k=>{redraw=null;m.querySelectorAll('[data-pt]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.pt===k));const o=body(),b=o.cloneNode(false);o.replaceWith(b);({list,pay,bank,file,check:checker})[k](b)};
  const issues=(e,w)=>e.length||w.length?e.map(x=>`<div><b>לתקן:</b> ${esc(x)}</div>`).join('')+w.map(x=>`<div class="note">לבדוק: ${esc(x)}</div>`).join(''):'תקין';

  function list(b){const $=s=>b.querySelector(s),of=k=>P.suppliers.filter(s=>s.kind===k).length,kinds=Object.keys(KINDS).filter(of),e=edit||{kind:'supplier'},bad=clashes(P.suppliers),held=P.suppliers.filter(s=>s.chg),V=ver&&held.find(s=>s.key===ver);
    const f=(k,n,x)=>`<label class="f">${n}<input data-s="${k}" value="${esc(e[k]||'')}" autocomplete="off" ${x||''}></label>`,ltr='dir="ltr" inputmode="numeric"';
    b.innerHTML=(V?verifyBox(V,esc):held.length?`<div class="unote" role="status"><b>${held.length===1?'חשבון הבנק של מוטב אחד השתנה':'חשבון הבנק של '+held.length+' מוטבים השתנה'} ועוד לא אומת.</b> התשלומים שלהם לא ייכנסו לקובץ עד האימות: ${held.map(s=>`<button class="link" type="button" data-sv="${esc(s.key)}">${esc(s.name)}</button>`).join(', ')}</div>`:'')+`<form class="panel${held.length||V?' sec':''}" id="sf" novalidate><h2>${edit?'עריכת כרטיס':'כרטיס חדש'}</h2><div class="fl"><label class="f">סוג<select data-s="kind">${Object.entries(KINDS).map(([k,n])=>`<option value="${k}" ${k===e.kind?'selected':''}>${n}</option>`).join('')}</select></label>
      ${f('name','שם המוטב','maxlength="100"')}${f('id','מספר זהות, ח״פ או ע״ר',ltr+' maxlength="12" data-check="any"')}${f('phone','טלפון מוכר של המוטב','dir="ltr" inputmode="tel" maxlength="20"')}${f('address','כתובת (לא חובה)','maxlength="150"')}${f('bank','קוד בנק',ltr+' maxlength="3"')}${f('branch','סניף',ltr+' maxlength="4"')}${f('account','מספר חשבון',ltr+' maxlength="14"')}${f('iban','IBAN (לא חובה)','dir="ltr" maxlength="30"')}</div>
      <p class="note">אם יש IBAN באישור ניהול החשבון, כדאי להזין אותו: הוא מגלה טעות הקלדה. אפשר גם להזין אותו לבד, והבנק, הסניף והחשבון יתמלאו ממנו.</p><p class="note">הטלפון משמש לאימות אם החשבון ישתנה בעתיד. כשהחשבון משתנה, עורכים את הכרטיס ולא מוחקים אותו: בכרטיס חדש אין למה להשוות.</p><div id="sfm" role="status"></div>
      <div class="row"><button class="btn" type="submit">${edit?'שמירת השינוי':'הוספה לרשימה'}</button>${edit?'<button class="btn g" type="button" id="sfc">ביטול</button>':''}</div></form>
     <div class="sec panel" id="bd"></div>
     <div class="sec panel"><h2>קליטה מאקסל או CSV</h2><label class="f">קובץ<input id="sx" type="file" accept=".xlsx,.xls,.csv,text/csv"></label><div class="row"><button class="btn g" type="button" id="sxs">הורדת קובץ לדוגמה</button></div><p class="note">העמודות מזוהות לפי הכותרות ואפשר לתקן. אם יש עמודת סכום, השורות נכנסות גם לתשלומים של החודש הנבחר (${esc(P.month)}).</p><div id="sxr"></div></div>
     <div class="sec"><h2>הרשימה <small class="note" id="skn" role="status"></small></h2>${kinds.length>1?`<label class="f">להציג<select id="skf"><option value="">את כולם</option>${kinds.map(k=>`<option value="${k}" ${k===only?'selected':''}>${MANY[k]} (${of(k)})</option>`).join('')}</select></label>`:''}${P.suppliers.length?`<div class="scroll${kinds.length>1?' sec':''}"><table><thead><tr><th>שם</th><th>סוג</th><th>מזהה</th><th>בנק</th><th>סניף</th><th>חשבון</th><th>בדיקה</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${P.suppliers.map(s=>{const c=checkSupplier(s);return `<tr data-sk="${s.kind}" class="${c.errors.length||s.chg?'ch':''}"><td>${esc(s.name)}</td><td>${KINDS[s.kind]}</td><td class="n">${esc(s.id)}${MosditValidate.badge('any',s.id)}</td><td>${esc(c.b.bank?c.b.bank+' '+c.b.name:s.bank)}</td><td class="n">${esc(c.b.branch||s.branch)}</td><td class="n">${esc(s.account||c.b.account)}</td><td><div data-sc="${esc(s.key)}">${issues(c.errors,c.warns.concat(bad[s.key]||[]))}</div>${s.chg?`<div><b>החשבון השתנה ועוד לא אומת</b></div>`:''}${(s.log||[]).length?`<details><summary>היסטוריית שינויים (${s.log.length})</summary><ul class="vlist">${s.log.slice().reverse().map(x=>`<li>${esc(G.line(x))}</li>`).join('')}</ul></details>`:''}</td><td>${s.chg?`<button class="btn" type="button" data-sv="${esc(s.key)}">אימות השינוי</button> `:''}<button class="btn g" type="button" data-se="${esc(s.key)}">עריכה</button> <button class="btn g" type="button" data-sd="${esc(s.key)}" data-ask="${esc(s.name)} וכל התשלומים שלו">מחיקה</button></td></tr>`}).join('')}</tbody></table></div><p class="note" data-br></p>`:'<div class="empty">עוד אין כרטיסים.</div>'}</div>
     <div class="sec panel"><h2>שמירה ופתיחה של קובץ מוצפן</h2><p class="note">הקובץ כולל את הכרטיסים, התשלומים וקודי המוסד, ומוצפן בסיסמה שתבחרו. בלי הסיסמה אי אפשר לפתוח אותו, גם לא אנחנו.</p>
      <div class="fl"><label class="f">סיסמה לקובץ (לפחות 10 תווים)<input id="ep" type="password" autocomplete="new-password" dir="ltr"></label><label class="f">הסיסמה שוב, לשמירה<input id="ep2" type="password" autocomplete="new-password" dir="ltr"></label><label class="f">קובץ לפתיחה<input id="ef" type="file" accept=".mosdit"></label></div>
      <div class="row"><button class="btn" type="button" id="es">שמירת קובץ מוצפן</button><button class="btn g" type="button" id="eo">פתיחת הקובץ</button></div><p id="em" role="status"></p></div>`;
    $('#sf').onsubmit=ev=>{ev.preventDefault();const s={key:edit?edit.key:uid()};b.querySelectorAll('[data-s]').forEach(i=>s[i.dataset.s]=i.value.trim());
      const c=checkSupplier(s);if(c.errors.length){$('#sfm').innerHTML=issues(c.errors,c.warns);const w=[['שם','name'],['סניף','branch'],['מזהה','id'],['חשבון','account'],['בנק','bank']].find(x=>c.errors[0].includes(x[0])),i=w&&b.querySelector(`[data-s=${w[1]}]`);if(i)i.focus();return}
      s.id=idOk(s.id);if(!s.bank&&!s.account){s.bank=c.b.bank;s.branch=c.b.branch;s.account=c.b.account.replace(/^0+/,'')}
      const wait=G.track(s,edit,P.suppliers,iso(new Date()));
      if(edit)P.suppliers[P.suppliers.findIndex(x=>x.key===edit.key)]=s;else P.suppliers.push(s);
      edit=null;only='';ver=wait?s.key:'';touch();toast(wait?'הכרטיס נשמר. החשבון שונה מהקודם, וצריך לאמת אותו':'הכרטיס נשמר בדף');go('list');if(wait)focusVer()};
    if(V)bindVer(b,V,()=>{ver='';go('list')},t=>{ver='';touch();toast(t);go('list')});b.querySelectorAll('[data-sv]').forEach(x=>x.onclick=()=>{ver=x.dataset.sv;edit=null;go('list');focusVer()});
    MosditBankDoc.panel($('#bd'),{esc,card:()=>({...formNow(),edit:!!edit}),apply:fromDoc});
    const kindShow=()=>{if(!kinds.includes(only)||kinds.length<2)only='';b.querySelectorAll('[data-sk]').forEach(x=>{x.hidden=!!only&&x.dataset.sk!==only});$('#skn').textContent=only?`${of(only)} מתוך ${P.suppliers.length} כרטיסים`:P.suppliers.length+' כרטיסים'};kindShow();
    if($('#skf'))$('#skf').onchange=e=>{only=e.target.value;kindShow()};
    if($('#sfc'))$('#sfc').onclick=()=>{edit=null;go('list')};
    b.querySelectorAll('[data-se]').forEach(x=>x.onclick=()=>{edit=sup(x.dataset.se);go('list');body().querySelector('[data-s=name]').focus()});
    b.querySelectorAll('[data-sd]').forEach(x=>x.onclick=()=>{const k=x.dataset.sd;P.suppliers=P.suppliers.filter(s=>s.key!==k);P.pays=P.pays.filter(p=>p.sid!==k);if(edit&&edit.key===k)edit=null;touch();go('list')});
    $('#sxs').onclick=()=>MosditIntake.sample({what:'ספקים ומוטבים',file:'ספקים לדוגמה',cols:COLS.filter(c=>c[0]).map(([k,name])=>({k,name,text:['id','bank','branch','account','iban','phone','ref'].includes(k)})),sample:[['דוגמה: חברת ניקיון']]});
    $('#sx').onchange=async ev=>{const fl=ev.target.files[0];if(!fl)return;try{const rows=await readFile(fl,1e4,{fits:r=>detect(r).at>=0});if(!m.isConnected)return;const d=detect(rows);P.imp={rows,...d,kind:rows.slice(0,d.at+1).flat().some(x=>/מלג/.test(x??''))?'grant':'supplier'};preview($('#sxr'))}catch(er){$('#sxr').textContent=er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.'}};
    $('#es').onclick=async()=>{const p=$('#ep').value,em=$('#em');if(!P.suppliers.length){em.textContent='אין עדיין מה לשמור.';return}if(p.length<10){em.textContent='הסיסמה צריכה לפחות 10 תווים.';return}if(p!==$('#ep2').value){em.textContent='הסיסמאות לא זהות.';return}
      const X=P,was=X.dirty,{suppliers,pays,set,skip}=X;em.textContent='מצפין…';
      try{const s=await seal({suppliers,pays,set,skip,...MosditScope.kept(P)},p);if(!await MosditExport.file({what:'ספקים ומוטבים, קובץ מוצפן',count:suppliers.length,name:'mosdit-payments-'+iso(new Date())+'.mosdit',body:s})){em.textContent='הקובץ לא ירד.';return}em.textContent='הקובץ ירד. בלי הסיסמה אי אפשר לשחזר אותו.';if(X.dirty===was)X.dirty=false;else toast('היו שינויים בזמן ההצפנה, וייתכן שהם לא בקובץ. צריך לשמור שוב.')}catch(er){em.textContent='הקובץ לא נשמר. נסו שוב.'}};
    $('#eo').onclick=async()=>{const fl=$('#ef').files[0],em=$('#em');if(!fl){em.textContent='בחרו קובץ לפתיחה.';return}
      if(P.dirty&&!$('#eo').dataset.ok){$('#eo').dataset.ok=1;em.textContent='יש שינויים שלא נשמרו, והפתיחה תחליף אותם. ללחוץ שוב כדי להמשיך.';return}
      em.textContent='פותח…';try{const p=load(await unseal(await MosditReaders.textOf(fl),$('#ep').value));if(!m.isConnected)return;p.month=P.month;P=p;edit=null;toast('הקובץ נפתח');go('list');MosditScope.watch(m,'payments')}catch(er){em.textContent=er.user||'הקובץ לא נפתח: הסיסמה שגויה או שהקובץ פגום.'}};
    if(P.suppliers.some(s=>s.branch||s.iban))places(()=>b.querySelectorAll('[data-sc]').forEach(x=>{const c=checkSupplier(sup(x.dataset.sc));x.innerHTML=issues(c.errors,c.warns.concat(bad[x.dataset.sc]||[]))}));
    if(P.imp)preview($('#sxr'))}

  /* details approved from a bank's confirmation go to the form, and nothing is saved until the form is. When the payee
     already has a card, that card opens, so that a change of account is seen as a change. */
  const formNow=()=>{const o={};body().querySelectorAll('[data-s]').forEach(i=>o[i.dataset.s]=i.value.trim());return o};
  function fromDoc(v){let note='הפרטים בטופס. בדקו ושמרו את הכרטיס.';
    const own=!edit&&v.id?P.suppliers.filter(s=>idOk(s.id)===v.id):[];
    if(own.length===1){const typed=formNow();edit=own[0];go('list');note=`ל${edit.name} כבר יש כרטיס, והוא נפתח לעריכה עם הפרטים מהאישור. בדקו ושמרו.`;if(typed.phone&&!edit.phone)v={phone:typed.phone,...v}}
    const f=k=>body().querySelector(`[data-s=${k}]`);
    for(const k in v){const i=f(k);i.value=v[k];i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))}
    if(!v.iban&&f('iban').value&&(v.bank||v.branch||v.account)){const n=formNow(),b=MosditBanks.iban(n.iban);
      if(b.error||+b.bank!==MosditBanks.code(n.bank)||+b.branch!==+n.branch||+b.account!==+n.account.replace(/\D/g,'')){f('iban').value='';note+=' ה-IBAN הקודם לא התאים, ולכן נמחק מהטופס.'}}
    body().querySelector('#sfm').textContent=note;f('name').focus({preventScroll:true});body().querySelector('#sf').scrollIntoView({block:'center'})}

  /* verifying a change: who was called, on which number, and where the number came from */
  const focusVer=()=>{const h=body().querySelector('#vh');if(h){h.focus({preventScroll:true});h.scrollIntoView({block:'center'})}};
  function preview(el){const I=P.imp,rows=readRows(I.rows,I.at,I.map),has=k=>I.map.includes(k),width=Math.max(...I.rows.slice(0,20).map(r=>r.length),0),X=plan(has('amount')?rows:rows.map(r=>({...r,amount:''})),P.suppliers,P.pays,P.month,iso(new Date()),I.kind);while(I.map.length<width)I.map.push('');const to=MosditIntake.dest({x:P});
    el.innerHTML=`${to.html}<h3>${I.at<0?'הכותרות לא זוהו. בחרו מה יש בכל עמודה':'העמודות שזוהו'}</h3><div class="scroll"><table><thead><tr>${I.map.map((k,i)=>`<th><select data-ic="${i}" aria-label="תוכן עמודה ${i+1}">${COLS.map(([v,n])=>`<option value="${v}" ${v===k?'selected':''}>${n}</option>`).join('')}</select></th>`).join('')}</tr></thead><tbody>${I.rows.slice(Math.max(0,I.at),Math.max(0,I.at)+4).map((r,x)=>[r,Math.max(0,I.at)+x]).map(([r,ri])=>`<tr>${I.map.map((k,i)=>`<td>${esc(r[i]??'')}${k==='id'&&ri>I.at?MosditValidate.badge('any',String(r[i]??'').replace(/\.0+$/,'')):''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <label class="f sec">סוג הכרטיסים החדשים<select id="ik">${Object.entries(KINDS).map(([k,n])=>`<option value="${k}" ${k===I.kind?'selected':''}>${n}</option>`).join('')}</select></label>${has('kind')?'<p class="note">שורה שכתוב בה סוג מוכר (ספק, מלגה או אחר) נכנסת לפי מה שכתוב בה.</p>':''}
      ${!rows.length&&I.rows.some(r=>r.some(MosditIntake.example))?`<p class="note">${MosditIntake.ONLY}</p>`:''}
      <p>בקובץ ${rows.length} שורות. ייכנסו: <b>${X.cards.length}</b> כרטיסים חדשים${has('amount')?` ו-<b>${X.pays.length}</b> תשלומים לחודש ${esc(P.month.split('-').reverse().join('/'))}, סה״כ ${money(X.pays.reduce((x,p)=>x+agorot(p.amount),0))}`:''}.${X.known?` ${X.known} שורות של מוטבים שכבר ברשימה, והכרטיס שלהם לא ישתנה.`:''}${X.dup?` ${X.dup} תשלומים כבר רשומים בחודש הזה ולא ייכנסו שוב.`:''}</p>
      ${X.diff.length?`<h3>שונה ממה שכבר רשום בחודש הזה: ${X.diff.length}</h3><p>השורות האלה לא ייכנסו, אלא אם תבחרו מה לעשות בהן.</p><div class="scroll"><table><thead><tr><th>מוטב</th><th class="n">רשום</th><th class="n">בקובץ</th><th>מה לעשות</th></tr></thead><tbody>${X.diff.map((x,i)=>`<tr><td>${esc(x.name)}</td><td class="n">${money(agorot(x.old.amount)||0)}</td><td class="n">${money(agorot(x.p.amount))}</td><td><select data-ix="${i}" aria-label="מה לעשות בתשלום ל${esc(x.name)}"><option value="">להשאיר את הרשום</option>${x.shut?'':'<option value="r">להחליף את הסכום</option>'}<option value="a">להוסיף כתשלום נוסף</option></select>${x.shut?`<small>${x.old.filed?'התשלום הרשום כבר נכנס לקובץ מס״ב':'התשלום הרשום כבר יצא מהבנק'}, ולכן לא משנים אותו.</small>`:''}</td></tr>`).join('')}</tbody></table></div>`:''}
      ${X.cards.length?`<details><summary>הכרטיסים החדשים</summary>${MosditExport.cut('ul class="vlist"',X.cards,100,s=>`<li>${esc(s.name)}, ${KINDS[s.kind]}${s.id?', '+esc(s.id):''}</li>`)}${X.cards.length>100?`<p class="note" data-short>ועוד ${X.cards.length-100}.</p>`:''}</details>`:''}
      ${X.held.length?`<div class="unote"><b>החשבון בקובץ שונה מהחשבון שכבר רשום:</b> ${X.held.map(esc).join(', ')}. ייפתח כרטיס נפרד, והתשלומים שלו ימתינו עד שתאמתו את החשבון בטלפון.</div>`:''}
      ${X.bad.length?`<p><b>לתיקון:</b></p>${MosditExport.cut('ul class="vlist"',X.bad,100,x=>`<li>${esc(x)}</li>`)}${X.bad.length>100?`<p class="note" data-short>ועוד ${X.bad.length-100}.</p>`:''}`:''}
      <div class="row"><button class="btn" type="button" id="iy" ${!to.stop&&(X.cards.length||X.pays.length)?'':'disabled'}>הכנסה לרשימה</button><button class="btn g" type="button" id="in">ביטול</button></div><p class="note">כרטיס עם פרט שגוי נקלט ומסומן, אבל לא נכנס לקובץ מס״ב עד שמתקנים. ההשוואה היא רק למה שכבר נמצא בדף, ולכן פותחים קודם את הקובץ המוצפן.</p>`;
    el.querySelectorAll('[data-ic]').forEach(s=>s.onchange=()=>{const v=s.value;if(v)I.map=I.map.map(x=>x===v?'':x);I.map[+s.dataset.ic]=v;preview(el)});
    el.querySelector('#ik').onchange=e=>{I.kind=e.target.value;preview(el)};
    el.querySelector('#in').onclick=()=>{P.imp=null;go('list')};
    const acts=[...el.querySelectorAll('[data-ix]')],picked=v=>acts.filter(s=>s.value===v).map(s=>X.diff[+s.dataset.ix]);
    acts.forEach(s=>s.onchange=()=>{el.querySelector('#iy').disabled=to.stop||!(X.cards.length||X.pays.length||acts.some(y=>y.value))});
    el.querySelector('#iy').onclick=()=>{const more=picked('a'),put=picked('r');P.suppliers.push(...X.cards);P.pays.push(...X.pays,...more.map(x=>x.p));put.forEach(({p,old})=>{old.amount=p.amount;if(p.ref)old.ref=p.ref});const c=X.held.length;
      P.imp=null;only='';touch();toast(`נקלטו ${X.cards.length} כרטיסים ו-${X.pays.length+more.length} תשלומים${put.length?`, והוחלף הסכום ב-${put.length}`:''}${c?`. ב-${c} מהם החשבון שונה ממה שהיה, וצריך לאמת`:''}`);go(X.pays.length||more.length||put.length?'pay':'list')}}

  /* what was paid in every month, and what is planned for the month after the one on the screen */
  function months(){const now=iso(new Date()).slice(0,7),show=mo=>mo.split('-').reverse().join('/'),by=new Map([[P.month,[]],[shift(P.month,1),[]]]);P.pays.forEach(p=>{const l=by.get(p.month)||[];if(p.on)l.push(p);by.set(p.month,l)});
    const sum=l=>l.reduce((s,p)=>s+(agorot(p.amount)||0),0);
    return `<h2>לפי חודש</h2><div class="scroll"><table><thead><tr><th>חודש</th><th class="n">תשלומים מסומנים</th><th class="n">סה״כ</th><th class="n">מזה יצא מהבנק</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${[...by].sort((x,y)=>x[0]<y[0]?1:-1).map(([mo,l])=>`<tr><td>${show(mo)}${mo===now?' (החודש)':mo===shift(now,1)?' (החודש הבא)':mo===shift(now,-1)?' (החודש שעבר)':''}</td><td class="n">${l.length}</td><td class="n">${money(sum(l))}</td><td class="n">${money(sum(l.filter(p=>p.bk)))}</td><td>${mo===P.month?'מוצג למעלה':`<button class="btn g" type="button" data-pmo="${mo}" aria-label="פתיחה: ${show(mo)}">פתיחה</button>`}</td></tr>`).join('')}</tbody></table></div><p class="note">„יצא מהבנק” הוא מה שסומן בלשונית „מול הבנק”.</p>`}
  function pay(b){const $=s=>b.querySelector(s),rows=P.pays.filter(p=>p.month===P.month),prev=P.pays.filter(p=>p.month===shift(P.month,-1));
    b.innerHTML=`<div class="calc"><div class="panel"><div class="fl"><label class="f">חודש<input id="pm" type="month" placeholder="למשל 09/2026" value="${esc(P.month)}"></label></div><form id="pf" class="fl sec" novalidate><label class="f">מוטב<select id="ps">${P.suppliers.map(s=>`<option value="${esc(s.key)}">${esc(s.name)}</option>`).join('')||'<option value="">אין עדיין כרטיסים</option>'}</select></label><label class="f">סכום לתשלום (₪)<input id="pa" inputmode="decimal" dir="ltr" autocomplete="off"></label><label class="f">אסמכתה, ספרות בלבד (לא חובה)<input id="pr" inputmode="numeric" dir="ltr" maxlength="20" autocomplete="off"></label><button class="btn" type="submit" style="align-self:end">הוספה</button></form>
      <div class="row"><button class="btn g" type="button" id="pc" ${prev.length?'':'disabled'}>העתקת ${prev.length} תשלומים מהחודש הקודם</button></div></div><div class="res"><div class="lab">סה״כ מסומן לתשלום</div><div class="big" id="pt"></div><dl id="pd"></dl></div></div>
      <div class="sec">${rows.length?`<div class="scroll"><table><thead><tr><th>לשלם</th><th>מוטב</th><th>בנק</th><th>סניף</th><th>חשבון</th><th>סכום</th><th>אסמכתה</th><th>בדיקה</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${rows.map(p=>{const s=sup(p.sid),c=checkSupplier(s);return `<tr data-pk="${esc(p.key)}"><td><input type="checkbox" data-pf="on" ${p.on?'checked':''} aria-label="לשלם ל${esc(s.name)}"></td><td>${esc(s.name)}</td><td>${esc(c.b.bank+' '+c.b.name)}</td><td class="n">${esc(c.b.branch)}</td><td class="n">${esc(s.account)}</td><td><input data-pf="amount" inputmode="decimal" dir="ltr" value="${esc(p.amount)}" aria-label="סכום ל${esc(s.name)}"></td><td><input data-pf="ref" inputmode="numeric" dir="ltr" maxlength="20" value="${esc(p.ref)}" aria-label="אסמכתה ל${esc(s.name)}"></td><td data-pi></td><td><button class="x" type="button" data-px="${esc(p.key)}" data-ask="התשלום ל${esc(s.name)}" aria-label="מחיקת התשלום ל${esc(s.name)}">×</button></td></tr>`}).join('')}</tbody></table></div>`:'<div class="empty">אין תשלומים בחודש הזה.</div>'}</div>${P.pays.length?'<div class="sec" id="pmos"></div>':''}`;
    const upd=()=>{const R=problems(rows);if($('#pmos')){$('#pmos').innerHTML=months();b.querySelectorAll('[data-pmo]').forEach(x=>x.onclick=()=>{P.month=x.dataset.pmo;go('pay')})}$('#pt').textContent=money(R.total);$('#pd').innerHTML=`<dt>תשלומים מסומנים</dt><dd>${R.on.length}</dd><dt>עם בעיה לתיקון</dt><dd>${R.bad}</dd><dt>חשד לתשלום כפול</dt><dd>${R.dups.length}</dd><dt>סה״כ בחודש הקודם</dt><dd>${money(prev.reduce((s,p)=>s+(p.on&&agorot(p.amount)||0),0))}</dd>`;
      b.querySelectorAll('[data-pk]').forEach(tr=>{const x=R.by[tr.dataset.pk];tr.classList.toggle('ch',!!x.errors.length);tr.querySelector('[data-pi]').innerHTML=issues(x.errors,x.dup.map(y=>'ייתכן תשלום כפול: '+y).concat(x.warns))})};
    $('#pm').onchange=e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)){P.month=e.target.value;go('pay')}};
    $('#pf').onsubmit=e=>{e.preventDefault();const sid=$('#ps').value,amount=MosditExport.typed($('#pa').value),ref=$('#pr').value.trim();const bad=(x,f)=>{toast(x);$(f).focus()};if(!sid)return bad('קודם מוסיפים כרטיס','#ps');if(Number.isNaN(agorot(amount)))return bad('סכום לא תקין','#pa');if(ref&&!/^\d+$/.test(ref))return bad('אסמכתה: ספרות בלבד','#pr');
      P.pays.push({key:uid(),sid,month:P.month,amount,ref,on:true,filed:''});touch();go('pay')};
    $('#pc').onclick=()=>{for(const p of prev)P.pays.push(MosditSuppliersBank.unlink({...p,key:uid(),month:P.month,ref:'',filed:'',req:''}));touch();go('pay')};
    b.oninput=e=>{const k=e.target.dataset.pf;if(!k)return;const p=P.pays.find(x=>x.key===e.target.closest('tr').dataset.pk);p[k]=k==='on'?e.target.checked:k==='amount'&&!Number.isNaN(agorot(e.target.value))?MosditExport.signed(e.target.value):e.target.value.trim();touch();upd()};
    b.querySelectorAll('[data-px]').forEach(x=>x.onclick=()=>{P.pays=P.pays.filter(p=>p.key!==x.dataset.px);touch();go('pay')});
    upd();if(rows.length)places(upd)}
  /* errors keep a payment out of the file; warnings are only shown */
  function problems(rows){const on=rows.filter(p=>p.on),by={},seen={},cl=clashes(P.suppliers),tw=G.twins(rows,P.pays,P.suppliers,agorot);let bad=0,total=0;
    for(const p of rows){const s=sup(p.sid),c=checkSupplier(s),a=agorot(p.amount),errors=c.errors.slice(),dup=tw[p.key]||[],warns=c.warns.concat(cl[p.sid]||[]);if(s.chg)errors.push(HELD);
      if(Number.isNaN(a))errors.push('סכום לא תקין');if(p.ref&&!/^\d{1,20}$/.test(p.ref))errors.push('אסמכתה: ספרות בלבד');
      if(p.on&&p.bk)warns.push('כבר יצא מהבנק ב-'+p.bd.split('-').reverse().join('/'));
      if(p.on){if(seen[p.sid]&&!dup.length)warns.push('יש עוד תשלום לאותו מוטב בחודש הזה');seen[p.sid]=1;if(errors.length)bad++;total+=a||0}
      by[p.key]={errors,warns,dup,c,a}}
    return {on,by,bad,total,dups:on.filter(p=>by[p.key].dup.length)}}

  /* what left the bank against the payments (suppliers-bank.js) */
  const bank=b=>MosditSuppliersBank.panel(b,{P,H,uid,agorot,touch,again:()=>go('bank')});

  /* a payment that already left the bank never enters a file. When the money came back, its mark is removed on the bank tab */
  function file(b){const $=s=>b.querySelector(s),S=P.set,all=P.pays.filter(p=>p.month===P.month),rows=all.filter(p=>!p.bk),gone=all.filter(p=>p.on&&p.bk),R=problems(rows),now=iso(new Date());
    const warnsOf=R=>R.on.flatMap(p=>R.by[p.key].warns.map(x=>sup(p.sid).name+': '+x)),wbox=w=>w.length?`<div class="sec panel"><h2>לבדיקה</h2><ul class="vlist">${w.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:'',w=warnsOf(R),er=R.on.flatMap(p=>R.by[p.key].errors.map(x=>sup(p.sid).name+': '+x));
    b.innerHTML=`<div class="unote"><b>לניסיון בלבד.</b> הקובץ בנוי לפי המפרט שמס״ב מפרסמת, אבל עוד לא נבדק מולה. לא לשדר אותו לתשלום אמיתי לפני שמס״ב אישרה קובץ ניסיון.</div>
     <div class="calc sec"><div class="panel"><div class="fl"><label class="f">חודש<input id="fm" type="month" placeholder="למשל 09/2026" value="${esc(P.month)}"></label><label class="f">תאריך התשלום<input id="fd" type="date" min="${now}"></label><label class="f">קוד מוסד/נושא ממס״ב (8 ספרות)<input id="fi" inputmode="numeric" maxlength="8" dir="ltr" value="${esc(S.inst)}"></label><label class="f">מספר מוסד שולח ממס״ב (5 ספרות)<input id="fs" inputmode="numeric" maxlength="5" dir="ltr" value="${esc(S.sender)}"></label><label class="f">שם המוסד המשלם<input id="fn" maxlength="60" value="${esc(S.name)}"></label>
      <label class="f">קידוד העברית<select id="fe">${Object.entries(Masav.ENC).map(([k,x])=>`<option value="${k}" ${k===S.enc?'selected':''}>${esc(x[0])}</option>`).join('')}</select></label><label class="f">סדר האותיות בשם<select id="fo"><option value="visual">מימין לשמאל, צמוד לימין</option><option value="logical" ${S.order==='logical'?'selected':''}>סדר הקלדה רגיל</option></select></label></div>
      <p class="note">המפרט לא אומר באיזה קידוד לכתוב עברית, ולכן אפשר לבחור. ברירת המחדל היא הנחה שלנו, ומס״ב צריכה לאשר אותה.</p><div class="row"><button class="btn" type="button" id="fg">הפקת קובץ לניסיון</button></div><p id="fx" role="status"></p></div>
     <div class="res"><div class="lab">סה״כ בקובץ</div><div class="big">${money(R.total)}</div><dl><dt>תשלומים</dt><dd>${R.on.length}</dd><dt>לתיקון לפני ההפקה</dt><dd>${er.length}</dd><dt>חשד לתשלום כפול</dt><dd>${R.dups.length}</dd><dt>לבדיקה</dt><dd id="fwn">${w.length}</dd></dl>${R.on.length?'<p class="note" data-br></p>':''}</div></div>
     ${R.dups.length?`<div class="sec panel"><h2>חשד לתשלום כפול</h2><ul class="vlist">${R.dups.map(p=>`<li>${esc(sup(p.sid).name)}, ${money(R.by[p.key].a||0)}: ${esc(R.by[p.key].dup.join('. '))}</li>`).join('')}</ul><label class="check"><input type="checkbox" id="fk"><span>בדקתי את הרשימה, ואלה לא תשלומים כפולים</span></label></div>`:''}
     ${gone.length?`<div class="sec panel"><h2>לא נכנסים לקובץ</h2><ul class="vlist">${gone.map(p=>`<li>${esc(sup(p.sid).name)}, ${money(agorot(p.amount)||0)}: כבר יצא מהבנק ב-${p.bd.split('-').reverse().join('/')}</li>`).join('')}</ul><p class="note">אם הכסף חזר, מבטלים את הסימון בלשונית „מול הבנק”, והתשלום חוזר לקובץ.</p></div>`:''}${er.length?`<div class="sec panel"><h2>לתיקון לפני ההפקה</h2><ul class="vlist">${er.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:''}<div id="fw">${wbox(w)}</div>`;
    $('#fm').onchange=e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)){P.month=e.target.value;go('file')}};
    const keep=()=>{Object.assign(S,{inst:$('#fi').value.trim(),sender:$('#fs').value.trim(),name:$('#fn').value.trim(),enc:$('#fe').value,order:$('#fo').value});touch()};
    ['fi','fs','fn','fe','fo'].forEach(i=>$('#'+i).onchange=keep);
    if(R.on.length)places(()=>{const w=warnsOf(problems(rows));$('#fw').innerHTML=wbox(w);$('#fwn').textContent=w.length});
    $('#fg').onclick=async()=>{keep();const x=$('#fx'),d=$('#fd').value;x.textContent='';
      if(R.bad){x.textContent='יש תשלומים לתיקון. הרשימה למטה.';return}if(R.dups.length&&!$('#fk').checked){x.textContent='יש חשד לתשלום כפול. בדקו את הרשימה למטה וסמנו שבדקתם.';$('#fk').focus();return}if(d&&d<now){x.textContent='תאריך התשלום כבר עבר.';return}
      let o;try{o=Masav.build({...S,payDate:d,created:now,from:P.month,to:P.month,rows:R.on.map(p=>{const {c,a}=R.by[p.key],s=sup(p.sid);return {bank:c.b.bank,branch:c.b.branch,account:c.b.account,id:idOk(s.id),name:s.name,agorot:a,ref:p.ref}})})}catch(e){x.textContent=e.user||'ההפקה נכשלה. נסו שוב.';return}
      $('#fg').disabled=true;
      if(!await MosditExport.file({what:'קובץ מס״ב לניסיון',count:o.count,name:'NISAYON-masav-'+d+'.txt',body:o.data})){x.textContent='הקובץ לא הופק.';$('#fg').disabled=false;return}
      R.on.forEach(p=>p.filed=now);touch();$('#fg').disabled=false;
      const day=new Date(d+'T12:00').getDay();x.textContent=`הקובץ ירד: ${o.count} תשלומים, ${money(o.total)}.${day>4?' תאריך התשלום הוא שישי או שבת, כדאי לבדוק.':''} הוא לא מוצפן ויש בו פרטי בנק, אז מוחקים אותו אחרי הבדיקה.`}}

  function checker(b){const $=s=>b.querySelector(s);
    b.innerHTML=`<div class="calc"><div class="panel"><div class="fl"><label class="f">קוד בנק<input data-c="bank" inputmode="numeric" maxlength="3" dir="ltr" autocomplete="off"></label><label class="f">סניף<input data-c="branch" inputmode="numeric" maxlength="4" dir="ltr" autocomplete="off"></label><label class="f">מספר חשבון<input data-c="account" inputmode="numeric" maxlength="14" dir="ltr" autocomplete="off"></label><label class="f">IBAN (לא חובה)<input data-c="iban" dir="ltr" maxlength="30" autocomplete="off"></label></div>
     <p class="note">נבדק: קוד הבנק והסניף לפי הרשימות של בנק ישראל, מספר הספרות, וספרות הביקורת של ה-IBAN. לא נבדק: ספרת הביקורת של מספר החשבון (הכללים של מס״ב לכל בנק עוד לא אצלנו), ושהחשבון שייך למוטב. הבדיקה נעשית בדפדפן, והמספרים לא נשלחים.</p><p class="note" data-br></p></div><div class="res"><div class="lab">תוצאה</div><div class="big" id="cr">—</div><div class="note" id="cd"></div></div></div>`;
    let asked=false;const show=()=>{const a={};b.querySelectorAll('[data-c]').forEach(i=>a[i.dataset.c]=i.value);
      if(!Object.values(a).some(v=>v.trim())){$('#cr').textContent='—';$('#cd').textContent='';return}const r=MosditBanks.check(a),at=MosditBanks.branch(r,iso(new Date()));if(at&&at.warn)r.warns.push(at.warn);
      if(+r.branch&&!asked){asked=true;places(show)}
      $('#cr').textContent=r.errors.length?'לא תקין':r.iban&&!r.warns.length?'תקין':r.warns.length?'לבדוק':'המבנה תקין';
      $('#cd').innerHTML=r.errors.concat(r.warns).map(x=>`<div>${esc(x)}</div>`).join('')||`${esc(r.name)}, סניף ${esc(r.branch)}${at&&at.name?` (${esc(at.name)}${at.city&&at.city!==at.name?', '+esc(at.city):''})`:at&&at.other?' (לבנק הזה אין סניפים ברשימה, ולכן הסניף לא נבדק)':''}, חשבון <bdi>${esc(r.account)}</bdi>`};b.oninput=show}
  m.querySelectorAll('[data-pt]').forEach(x=>x.onclick=()=>go(x.dataset.pt));go('list')}

/* approved requests (requests.js) become payments of the chosen month. A payee without a card gets one without bank
   details, so it is marked for completion. Each request is added once. Returns how many were added. */
function add(list){if(!P.month)P.month=iso(new Date()).slice(0,7);let n=0;
  /* the first payments of an empty list: it is of the body that is chosen now, as when its own screen is open */
  if(!P.suppliers.length&&!P.pays.length){delete P.inst;delete P.amuta;Object.assign(P,MosditScope.mark())}
  for(const x of list){if(!x.name||P.pays.some(p=>p.req===x.id))continue;
    let s=P.suppliers.find(s=>s.name===x.name);if(!s){s={key:uid(),kind:x.kind,name:x.name,id:'',address:'',bank:'',branch:'',account:'',iban:''};P.suppliers.push(s)}
    P.pays.push({key:uid(),sid:s.key,month:P.month,amount:String(x.amount),ref:/^\d{1,20}$/.test(x.ref||'')?x.ref:'',on:true,filed:'',req:x.id});n++}
  if(n)P.dirty=++turn;return n}

addEventListener('beforeunload',e=>{if(P.dirty)e.preventDefault()});
/* what is marked for payment, by month, in agorot: {'2027-01': 125000} */
/* left: a date. Without what was marked as having left the bank until then, for a balance of that date that already holds it.
   A month that was paid whole stays, with 0 */
const byMonth=left=>P.pays.reduce((o,p)=>{const a=agorot(p.amount);if(p.on&&a)o[p.month]=(o[p.month]||0)+(left&&p.bk&&p.bd<=left?0:a);return o},{});
/* the shared cards of an institution (org-vault.js): cards() for copying there, take() for copying back. A card that is
   already here with the same number and account is left as it is, but if its account waits for verification there, it waits
   here too, unless it was verified here. */
const cards=()=>P.suppliers.map(({key,...s})=>({...s}));
const place=s=>{const b=MosditBanks.check(s);return (idOk(s.id)||s.id||s.name)+'|'+b.bank+b.branch+b.account};
function take(list){const have=new Map(P.suppliers.map(s=>[place(s),s])),now=iso(new Date());let n=0;
  for(const x of list){const s={key:uid(),kind:KINDS[x.kind]?x.kind:'other'};for(const k of ['name','id','address','bank','branch','account','iban'])s[k]=str(x[k]);Object.assign(s,G.load(x));
    const at=place(s),old=have.get(at);
    if(old){if(s.chg&&!old.chg&&!(old.log||[]).some(l=>l.t==='ok'&&G.acc(l.to)===G.acc(old))){old.chg=s.chg;P.dirty=++turn}continue}
    G.arrive(s,P.suppliers,now);have.set(at,s);P.suppliers.push(s);n++}
  if(n)P.dirty=++turn;return n}
/* the payments of the chosen month that are marked and have a good amount, each with its card: for the shared list of transfers */
const month=()=>P.month||iso(new Date()).slice(0,7);
const pays=()=>P.pays.filter(p=>p.on&&p.month===month()&&agorot(p.amount)).map(p=>{const s=P.suppliers.find(x=>x.key===p.sid);return {...s,src:p.key,month:p.month,amount:String(agorot(p.amount)/100),ref:p.ref,filed:p.filed,...MosditSuppliersBank.kept(p)}});
window.MosditPayments={cards,plan,take,pays,month,verifyBox,bindVer,reset(){P=fresh();MosditSuppliersBank.reset()},owner:()=>({x:P,empty:!P.suppliers.length&&!P.pays.length,touch(){P.dirty=++turn}}),names:()=>P.suppliers.map(s=>s.name),byMonth,agorot,detect,readRows,seal,unseal,load,checkSupplier,add};
Object.assign(window.MosditCalcs,{payments});
})();
