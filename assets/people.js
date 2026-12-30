/* people.js: personal details of staff (M-057), their contributions (M-058, contrib.js) and the notice to an employee (M-055, notice.js).
   Personal data: never sent to the server. It is kept in this browser only, encrypted with a password that the user chooses,
   and is readable only while the screen is unlocked in this tab. Signing out locks it. Only fields that a calculation or the
   notice needs, or that the user asked for: no birth date, bank account, names of family members or medical details. */
(function(){
"use strict";
const C=window.MosditContrib,N=window.MosditNotice,NOTE='people',APP='mosdit-people',MIN=10;
const TABS=[['card','פרטי עובד'],['list','רשימת העובדים'],['contrib','הפרשות'],['notice','הודעה לעובד'],['cert','אישור העסקה'],['file','המעסיק וגיבוי']];
const FAMILY=[['','—'],['s','רווק'],['m','נשוי'],['d','גרוש'],['w','אלמן']];
const RANKS=['אופק חדש','עוז לתמורה','ללא רפורמה, עולם ישן','דירוג מינהלי','חוזה אישי'];
const TEXT={name:80,idn:9,phone:20,mail:120,street:120,city:60,zip:10,kids:3,rank:60,grade:20,sen:5,pfund:100,efund:100,scope:6,gross:12,base:12,duties:400,boss:100,basisx:80,dayh:6,weekh:6,rest:40};
const DATES=['start','end','pfrom','efrom','given','cfrom','cknown'],EMP={name:120,num:9,addr:160,union:120,unionaddr:160};
const uid=()=>Math.random().toString(36).slice(2,10),tx=(v,n)=>String(v??'').slice(0,n),day=v=>/^\d{4}-\d\d-\d\d$/.test(v)?v:'';
const blank=name=>{const p={id:uid(),marital:'',edu:'',job:'',status:'reg',basis:'month',fixed:false,insured:false,sent:null,pays:[],r:{pen:'',edu:'',rpen:'',sev:'',redu:''}};for(const k in TEXT)p[k]='';for(const k of DATES)p[k]='';p.name=name||'';p.rest='שבת';return p};
const noEmp=()=>Object.fromEntries(Object.keys(EMP).map(k=>[k,'']));
/* emp: the employer in general. emps: of one body, by MosditScope.bodyOf, when it is not the general one */
/* no: pairs "entry|card" that the user said are not the same person */
const fresh=()=>({v:1,emp:noEmp(),emps:{},staff:[],no:[]});
const empOf=x=>D.emps[MosditScope.bodyOf(x)]||x.amuta&&D.emps['a:'+x.amuta]||D.emp;
const paysOf=l=>(Array.isArray(l)?l:[]).slice(0,30).map(x=>({name:tx(x.name,80),var:!!x.var,amount:tx(x.amount,60),when:tx(x.when,60)}));
/* a file is input like any other: only known fields come in */
function clean(o){if(!o||o.v!==1||!Array.isArray(o.staff))return null;const d=fresh(),ids=new Set();
  for(const k in EMP)d.emp[k]=tx((o.emp||{})[k],EMP[k]);
  for(const [b,x] of Object.entries(o.emps||{}))if(/^[ia]:[\w-]{1,20}$/.test(b)&&x){d.emps[b]=noEmp();for(const k in EMP)d.emps[b][k]=tx(x[k],EMP[k])}
  d.no=(Array.isArray(o.no)?o.no:[]).filter(x=>typeof x==='string'&&/^[a-z0-9]{1,12}\|[a-z0-9-]{1,36}$/.test(x)).slice(0,2000);
  for(const s of o.staff){const p=blank();if(/^[a-z0-9]{1,12}$/.test(s.id)&&!ids.has(s.id))p.id=s.id;ids.add(p.id);
    for(const k in TEXT)p[k]=tx(s[k],TEXT[k]);for(const k of DATES)p[k]=day(s[k]);p.fixed=!!s.fixed;p.insured=!!s.insured;Object.assign(p,MosditScope.kept(s));
    p.marital=FAMILY.some(x=>x[0]===s.marital)?s.marital:'';p.edu=MosditStaff.EDU.some(x=>x[0]===s.edu)?s.edu:'';p.job=C.JOBS.some(x=>x.id===s.job)?s.job:'';p.status=C.NI[s.status]?s.status:'reg';p.basis=N.BASIS.some(x=>x[0]===s.basis)?s.basis:'month';
    for(const k of C.FIELDS)p.r[k]=tx((s.r||{})[k],8);
    p.pays=paysOf(s.pays);p.sent=handed(s.sent);d.staff.push(p)}
  return d}
/* sent: the terms that were last handed to the worker, or null. The notice of a change is what differs from them */
function handed(o){if(!o||!o.p||!o.e||!day(o.on))return null;const q=o.p,p={fixed:!!q.fixed,basis:N.BASIS.some(x=>x[0]===q.basis)?q.basis:'month',r:Object.fromEntries(C.FIELDS.map(k=>[k,tx((q.r||{})[k],8)])),pays:paysOf(q.pays)},e={};
  for(const k of N.FIELDS.text)p[k]=tx(q[k],TEXT[k]);for(const k of N.FIELDS.date)p[k]=day(q[k]);for(const k of N.FIELDS.emp)e[k]=tx(o.e[k],EMP[k]);return {on:o.on,p,e}}
/* the staff member's contributions. The ceiling belongs to the extension order only. */
function contrib(p,num,when){const j=C.rates(p.job),R=Object.fromEntries(C.FIELDS.map(k=>[k,num(p.r[k])]));R.cap=!!(j&&j.cap);return C.calc({gross:num(p.gross),base:p.base===''?'':num(p.base),rates:R,status:p.status,when})}

/* ---------- one list of staff (M-213) ---------- */
/* The cards are the list. Someone in the timetable is linked to a card by its id (card), and keeps the name typed there, because
   the timetable works also while the list is locked. A link is made only when the user approves it, never by the name alone.
   The shared staff of an institution on the server (M-077) is linked in the same way. The functions here are pure. */
const words=n=>String(n||'').normalize('NFC').replace(/[-\u05be–_\s]+/g,' ').replace(/[\u0591-\u05c7"'׳״`.,()]/g,'').trim().toLowerCase().split(' ').filter(Boolean);
/* two names that differ by one letter: added, missing or changed */
function near1(a,b){if(Math.abs(a.length-b.length)>1)return false;let i=0,x=a.length,y=b.length;while(i<x&&i<y&&a[i]===b[i])i++;while(x>i&&y>i&&a[x-1]===b[y-1]){x--;y--}return x-i<=1&&y-i<=1}
/* how alike two names are: same, order (the same words), near (a middle name, or one letter), or '' */
function alike(a,b){const x=words(a),y=words(b),j=l=>l.join(' ');if(!x.length||!y.length)return '';if(j(x)===j(y))return 'same';
  const s=[...x].sort(),r=[...y].sort();if(j(s)===j(r))return 'order';const [p,q]=x.length<y.length?[x,y]:[y,x];
  return p.length>1&&p.every(w=>q.includes(w))||j(s).length>5&&near1(j(s),j(r))||j(x).length>5&&near1(j(x),j(y))?'near':''}
/* may both belong to the same institution? Something without a body may belong to any */
function fits(a,b){const x=MosditScope.bodyOf(a),y=MosditScope.bodyOf(b);return !x||!y||x===y||(x[0]==='a'||y[0]==='a')&&!!a.amuta&&a.amuta===b.amuta}
const HOW={same:'שם זהה',order:'אותן מילים, בסדר אחר',near:'שם דומה'};
/* Suggested links: [{e: entry, to: [{c: card, how}]}], best first. Entries and cards have id, name, inst and amuta.
   ok(e, c) may refuse a pair */
const match=(entries,cards,ok=()=>true)=>entries.map(e=>({e,to:cards.filter(c=>fits(e,c)&&ok(e,c)).map(c=>({c,how:alike(e.name,c.name)})).filter(x=>x.how).sort((a,b)=>Object.keys(HOW).indexOf(a.how)-Object.keys(HOW).indexOf(b.how))})).filter(x=>x.to.length);
/* Everyone in the versions of a timetable, once for each id: the name and the body are of the last version */
function entriesOf(versions){const M=new Map();for(const v of versions)for(const p of v.staff){if(!p.name.trim())continue;const o=M.get(p.id)||{id:p.id,vs:[]};
    o.vs.push(v);Object.assign(o,{name:p.name,card:p.card||'',p},{inst:undefined,amuta:undefined},MosditScope.kept(v));M.set(p.id,o)}return [...M.values()]}
/* Two cards that may be of one person: the same identity number or the same name, in the same body. clash: what is filled in
   both and differs, so joining them would lose it */
const LABEL={name:'שם',idn:'מספר זהות',phone:'טלפון',mail:'מייל',street:'רחוב',city:'יישוב',zip:'מיקוד',kids:'ילדים',rank:'דירוג',grade:'דרגה',sen:'ותק',pfund:'קופת פנסיה',efund:'קרן השתלמות',scope:'היקף',gross:'ברוטו',base:'שכר קובע',duties:'תפקידים',boss:'ממונה',basisx:'בסיס השכר',dayh:'שעות ביום',weekh:'שעות בשבוע',rest:'יום מנוחה',
  start:'תחילת עבודה',end:'סיום',pfrom:'תחילת פנסיה',efrom:'תחילת השתלמות',given:'תאריך ההודעה',marital:'מצב משפחתי',edu:'השכלה',job:'סוג המשרה',status:'ביטוח לאומי',basis:'בסיס השכר',fixed:'תקופה קצובה',insured:'ביטוח פנסיוני',r:'אחוזי הפרשה',pays:'רכיבי שכר'};
const isBlank=(k,v,b)=>JSON.stringify(v)===JSON.stringify(b[k])||v==='';
function clash(a,b){const z=blank();return Object.keys(LABEL).filter(k=>!isBlank(k,a[k],z)&&!isBlank(k,b[k],z)&&(k==='name'?alike(a[k],b[k])!=='same':JSON.stringify(a[k])!==JSON.stringify(b[k])))}
const twins=l=>l.flatMap((a,i)=>l.slice(i+1).filter(b=>fits(a,b)&&(a.idn&&a.idn===b.idn||(!a.idn||!b.idn)&&['same','order'].includes(alike(a.name,b.name)))).map(b=>({a,b,clash:clash(a,b)})));
/* what is empty in a is filled from b */
function join(a,b){const z=blank();for(const k of Object.keys(LABEL))if(isBlank(k,a[k],z))a[k]=b[k];a.sent=a.sent||b.sent;if(!MosditScope.bodyOf(a))Object.assign(a,MosditScope.kept(b));return a}

/* ---------- from a file (intake.js): the fields of the card that a list of staff usually has ---------- */
const W=(k,name,re,text)=>({k,name,re,text});
const COLS=[W('last','שם משפחה',/^(שם )?ה?משפחה$/),W('first','שם פרטי',/^(שם )?פרטי$/),W('idn','מספר זהות',/^((מס(פר)? )?(ה?זהות|ת\.?"?ז\.?|תעודת ה?זהות)|תז|דרכון)$/,true),W('phone','טלפון',/^(מס(פר)? )?(טל(פון)?|נייד|סלולרי)( נייד)?$/,true),W('mail','מייל',/^(מייל|אי?מייל|דוא"?ל|כתובת (מייל|דוא"?ל)|e-?mail)$/i),W('street','רחוב ומספר',/^(ה?רחוב( ומספר)?|כתובת|מען)$/),W('city','יישוב',/^(ה?י?ישוב|עיר)$/),W('zip','מיקוד',/^מיקוד$/,true),W('marital','מצב משפחתי',/^מצב משפחתי$/),W('kids','מספר ילדים עד גיל 18',/^(מס(פר)? )?ילדים( עד גיל 18)?$/),W('start','תחילת עבודה',/^(תאריך )?(תחילת ה?עבודה|תחילת העסקה|התחלה|קליטה)$/),W('rank','דירוג',/^דירוג$/),W('grade','דרגה',/^דרגה$/,true),W('sen','ותק בשנים',/^ו?ותק( בשנים)?$/),W('scope','היקף משרה, %',/^(היקף|אחוז|%) ?ה?משרה(, ?%)?$/),W('gross','שכר ברוטו לחודש',/^(שכר )?ברוטו( לחודש)?( \(?₪\)?)?$/),W('pfund','קופת פנסיה',/^(קופת|קרן) ה?פנסיה$/),W('efund','קרן השתלמות',/^קרן ה?השתלמות$/),{...W('full','שם מלא',/^(שם|שם מלא|ה?עובדת?|שם ה?עובדת?)$/),hide:true}];
const TITLE=Object.fromEntries(COLS.map(c=>[c.k,c.name])),FILL=COLS.map(c=>c.k).filter(k=>!['last','first','full'].includes(k)),bareId=v=>String(v||'').replace(/[\s-]/g,'').replace(/^0+/,''),same=(k,a,b)=>k==='idn'?bareId(a)===bareId(b):MosditIntake.norm(a)===MosditIntake.norm(b);
/* A person is known by the identity number, and by the name when one of the two has no number. An empty field is filled;
   a field that already says something else changes only when the row is marked. Only the cards of the chosen body are compared:
   the same person in another institution gets a card there too, and a card without a body is assigned only when it is marked */
function readStaff(staff,rows,xlDate){const R={add:[],same:0,diff:[],bad:[]},key=n=>words(n).sort().join(' ');
  /* cards by the number and by the words of the name. seen: the same for the rows that were already read */
  const nums=MosditIntake.index(staff,p=>bareId(p.idn)),names=MosditIntake.index(staff,p=>key(p.name)),seen={i:new Map(),n:new Map()},near=(i,n,v,name)=>[...new Set([...(v.idn&&i.get(bareId(v.idn))||[]),...(n.get(key(name))||[])])].filter(p=>v.idn&&p.idn?same('idn',v.idn,p.idn):!!key(name)&&key(p.name)===key(name)),push=(m,k,x)=>{const l=m.get(k);l?l.push(x):m.set(k,[x])};
  rows.forEach(r=>{const name=(r.last||r.first?`${r.last||''} ${r.first||''}`:r.full||'').trim().slice(0,TEXT.name);if(MosditIntake.total(name)||MosditIntake.example(name))return;
    const v={},bad=[];for(const k of FILL)if(r[k])v[k]=tx(r[k],TEXT[k]||20);
    if(v.idn){v.idn=v.idn.replace(/[\s-]/g,'');if(/^\d{5,8}$/.test(v.idn))v.idn=v.idn.padStart(9,'0');if(!MosditValidate.check('person',v.idn).ok)bad.push('ספרת הביקורת של מספר הזהות לא מתאימה')}
    if(v.start){v.start=BankBook.day(r.start,xlDate)||'';if(!v.start)bad.push('תאריך תחילת העבודה לא ברור')}
    if(v.marital){const x=FAMILY.find(x=>x[0]&&MosditIntake.norm(v.marital).replace(/ה$/,'').replace('נשוא','נשוי')===x[1]);v.marital=x?x[0]:'';if(!x)delete v.marital}
    for(const k of ['gross','sen','kids','scope'])if(v[k]){let s=MosditExport.signed(v[k]).replace(/%/g,'');if(!MosditExport.thousands(v[k])||!/^\d+(\.\d+)?$/.test(s))bad.push(`${TITLE[k]}: לא מספר`);else{if(k==='scope'&&+s<=1.5&&!/%/.test(v[k]))s=String(Math.round(+s*1e4)/100);v[k]=s}}
    if(!name)bad.unshift('חסר שם');
    if(!bad.length&&near(seen.i,seen.n,v,name).length)bad.push('מופיע פעמיים בקובץ');if(bad.length)return R.bad.push({who:name,why:bad.join(', ')});const it={name,idn:v.idn||''};if(it.idn)push(seen.i,bareId(it.idn),it);push(seen.n,key(name),it);
    const all=near(nums,names,v,name),here=all.filter(MosditScope.mine),free=here.length?[]:all.filter(p=>!MosditScope.bodyOf(p)),L=here.concat(free),show=[name,v.idn||'',v.phone||'',v.start?v.start.split('-').reverse().join('/'):'',FILL.filter(k=>v[k]&&!['idn','phone','start'].includes(k)).map(k=>TITLE[k]).join(', ')];
    if(L.length>1)return R.bad.push({who:name,why:new Set(L.map(MosditScope.bodyOf)).size>1?'רשום ביותר ממוסד אחד. בוחרים מוסד בראש המסך ומעלים שוב':'יש ברשימה כמה עובדים באותו שם. מוסיפים מספר זהות בקובץ ובכרטיס'});
    if(!L.length)return R.add.push({o:{name,v},show,why:all.length?'יש לו כרטיס גם אצל '+[...new Set(all.map(p=>MosditScope.label(MosditScope.kept(p))))].join(', '):''});const p=L[0],K=FILL.filter(k=>v[k]&&!same(k,v[k],p[k])),over=K.filter(k=>p[k]),ask=[free.length&&'כבר רשום ללא שיוך, וישויך ל'+MosditScope.label(MosditScope.mark()),K.length&&alike(p.name,name)==='order'&&!(v.idn&&p.idn)&&'רשום בשם '+p.name,over.length&&'יחליף את הרשום: '+over.map(k=>TITLE[k]).join(', ')].filter(Boolean);if(!K.length&&!free.length)return R.same++;
    const o={id:p.id,v:Object.fromEntries(K.map(k=>[k,v[k]]))};if(ask.length)R.diff.push({o,show,why:ask.join('. ')});else R.add.push({o,show,why:'השלמה בכרטיס קיים: '+K.map(k=>TITLE[k]).join(', ')})});return R}

/* ---------- encrypted copy in the browser ---------- */
let D=null,pass='',user=null,timer=0,q=Promise.resolve(),dirty=false,saving=0,gen=0;
const seal=(d,w)=>MosditPayments.seal(d,w,APP),unseal=(t,w)=>MosditPayments.unseal(t,w,APP);
/* what 1.42 would not save (localfiles.js, heal): sealed too, and put back when the list was saved without it */
const more=d=>({v:1,emps:d.emps,no:d.no,of:Object.fromEntries(d.staff.map(s=>[s.id,{...MosditScope.kept(s),...Object.fromEntries(['sent','cfrom','cknown'].filter(k=>s[k]).map(k=>[k,s[k]]))}]).filter(x=>Object.keys(x[1]).length))});
async function whole(o,w){if(!o||o.emps!==undefined)return o;
  const s=await LocalFiles.getNote(user,'people-more'); // not read: the list is not opened without it
  try{const x=s&&await unseal(s,w);if(x&&Array.isArray(o.staff)){o.emps=x.emps;o.no=x.no;for(const p of o.staff)if(p&&Object.hasOwn(x.of||{},p.id))for(const [k,v] of Object.entries(x.of[p.id]))if(p[k]===undefined)p[k]=v;dirty=true}}catch(e){}return o}
function flush(){clearTimeout(timer);timer=0;if(!D||!dirty||!user)return q;const d=JSON.parse(JSON.stringify(D)),w=pass,u=user,g=gen;dirty=false;saving++;
  q=q.then(async()=>{const s=await seal(d,w);await LocalFiles.setNote(u,NOTE,s,await seal(more(d),w))}).catch(()=>{if(g===gen)dirty=true;MosditAuth.toast('השמירה בדפדפן נכשלה. כדאי להוריד גיבוי.')}).finally(()=>{saving--});return q}
const touch=()=>{dirty=true;clearTimeout(timer);timer=setTimeout(flush,900)};
/* sign-out: what was typed is saved first, and then nothing readable stays in the page */
function reset(){flush();gen++;D=null;pass='';user=null;MosditOffice.reset()}

/* ---------- screen ---------- */
function people(m,t,H){
  const {esc,num,ils,toast,topicHead}=H,$=s=>m.querySelector(s);let tab='card',who='',kind='first',mine='',skip=new Set(),hand=[],today=C.todayIL(),when=C.period(today);
  const opt=(L,v)=>L.map(x=>{const [k,n]=Array.isArray(x)?x:[x,x];return `<option value="${esc(k)}" ${k===v?'selected':''}>${esc(n)}</option>`}).join('');
  const staff=()=>D.staff.filter(MosditScope.mine),person=()=>staff().find(x=>x.id===who)||staff()[0]||null,B=()=>$('#pb0');
  const f=(p,k,l,x='')=>`<label class="f">${l}<input data-k="${k}" value="${esc(p[k])}" ${TEXT[k]?`maxlength="${TEXT[k]}"`:''} autocomplete="off" ${x}></label>`,dt=(p,k,l)=>f(p,k,l,'type="date"'),nm='inputmode="decimal"';
  const pick=p=>`<div class="fl noprint"><label class="f">עובד<select id="pw">${opt(staff().map(x=>[x.id,x.name||'בלי שם']),p.id)}</select></label></div>`;
  const free=()=>D.staff.map(x=>({x,name:x.name||'בלי שם'}));
  const table=async()=>MosditTimetable.clean(await LocalFiles.getNote(user,'timetable'));
  /* a card stands for one entry in a version, and a pair that was refused is not suggested again */
  const free1=E=>{const no=new Set(D.no);return (x,c)=>!no.has(x.id+'|'+c.id)&&!E.some(o=>o!==x&&o.card===c.id&&o.vs.some(v=>x.vs.includes(v)))};
  /* changes these entries in every version of the timetable. The timetable is read again first, and nothing else in it changes */
  const relink=async(ids,fn)=>{try{const T=await table();if(!T)throw 0;for(const v of T.versions)for(const p of v.staff)if(ids.includes(p.id))fn(p,v);await LocalFiles.setNote(user,'timetable',T);return true}catch(e){toast('השמירה בדפדפן נכשלה');return false}};
  /* cards for people of the timetable, linked to them */
  const add=async L=>{const tb=MosditStaff.tables(),N0=L.map(x=>{const c=Object.assign(blank(x.name.trim()),MosditScope.kept(x)),k=(tb[+x.p.table]||{}).kind;c.rank=k==='ofek'?RANKS[0]:k==='oz'?RANKS[1]:'';c.duties=x.p.roles.map(r=>r.name).join(', ').slice(0,400);return [x.id,c]}),M=new Map(N0);
    if(!await relink(L.map(x=>x.id),p=>{p.card=M.get(p.id).id}))return false;D.staff.push(...M.values());touch();toast(L.length===1?'העובד נוסף לרשימה':'נוספו '+L.length+' עובדים');return true};
  const none=()=>{if(staff().length)return false;B().innerHTML='<div class="empty">קודם מוסיפים עובד, בלשונית „פרטי עובד”.</div>';return true};
  /* the employer that the last tab shows. A body gets its own copy when something is changed in it */
  const ownEmp=()=>{const k=MosditScope.bodyOf(MosditScope.mark());return !k?D.emp:D.emps[k]=D.emps[k]||{...empOf(MosditScope.mark())}};
  /* every field with data-k belongs to the person, data-e to the employer, data-r to the percentages */
  const bind=(p,after)=>{const b=B();b.oninput=e=>{const d=e.target.dataset;if(!d||!m.isConnected)return;const v=e.target.type==='checkbox'?e.target.checked:e.target.value;
      if(d.k&&p)p[d.k]=typeof v==='string'?v.trim():v;else if(d.r&&p)p.r[d.r]=v.trim();else if(d.e)ownEmp()[d.e]=v.trim();else if(d.p&&p)p.pays[+d.i][d.p]=d.p==='var'?v==='1':v.trim();else return;touch();if(after)after(d)};
    if($('#pw'))$('#pw').onchange=e=>{who=e.target.value;draw()}};

  /* both notices to an employee */
  const GET='<div class="row"><button class="btn" type="button" id="nw">הורדה כקובץ Word</button><button class="btn g" type="button" id="nr">הדפסה</button></div>';
  const wrongs=p=>{const w=[['id',p.idn,'מספר הזהות של העובד'],['corp',empOf(p).num,'מספר המעסיק']].filter(x=>!MosditValidate.check(x[0],x[1]).ok).map(x=>x[2]);return w.length?`<p class="note"><b>✗ שגוי, לתקן לפני שמוסרים:</b> ${w.join(', ')}. ספרת הביקורת לא מתאימה.</p>`:''};
  const deliver=(out,what,p)=>{$('#nw').onclick=()=>MosditExport.file({what,count:1,name:what+' '+p.name.replace(/[\\/:*?"<>|]/g,'')+'.docx',body:l=>N.docx([...out().blocks,{c:l}])});$('#nr').onclick=()=>MosditExport.print(what,1)};
  /* whether the first notice was handed over, and what has changed since */
  const given=p=>{const o=$('#ng'),s=p.sent,n=s?N.diff(s,empOf(p),p).length:0,h=!s?'<div class="row"><button class="btn g" type="button" id="gs">ההודעה נמסרה לעובד</button></div><p class="note">מסמנים אחרי המסירה. אם התנאים ישתנו, המערכת תראה מה השתנה ותכין הודעה על השינוי.</p>'
      :`<p class="note">רשום שהתנאים נמסרו לעובד ב-${N.show(s.on)}. ${n?`מאז ${n===1?'השתנה פרט אחד':'השתנו '+n+' פרטים'}. <button class="link" type="button" id="gc">להודעה על השינוי</button>`:'מאז לא השתנה דבר.'} <button class="link" type="button" id="gx" data-ask="הסימון שההודעה נמסרה">ביטול הסימון</button></p>`;
    if(o.dataset.h===h)return;o.dataset.h=h;o.innerHTML=h;
    if(s){$('#gx').onclick=()=>{p.sent=null;touch();draw()};if($('#gc'))$('#gc').onclick=()=>{kind='change';draw();m.querySelector('[data-nk="change"]').focus()}}
    else $('#gs').onclick=()=>{if(!p.given)p.given=C.todayIL();p.sent=N.snap(empOf(p),p,p.given);touch();draw();toast('סומן שההודעה נמסרה')}};

  const P={
  card(){const p=person();
    B().innerHTML=`<div class="panel"><div class="row"><label class="f">שם העובד<input id="pn" maxlength="80" autocomplete="off"></label><button class="btn g" id="pa" type="button">הוספת עובד</button><button class="btn g" id="pi" type="button">הוספת העובדים ממערכת השעות</button></div>${p?pick(p)+MosditScope.ownLine(p.id,p.name||'העובד',p):'<p class="note">עוד אין עובדים.</p>'}</div>${MosditScope.loose(free(),['עובד אחד','עובדים'])}`+(p?`
     <div class="sec panel"><h2>זיהוי ומגורים</h2><div class="fl">${f(p,'name','שם מלא')}${f(p,'idn','מספר זהות','data-check="id" inputmode="numeric" dir="ltr"')}${f(p,'phone','טלפון','dir="ltr" inputmode="tel"')}${f(p,'mail','מייל','dir="ltr" inputmode="email"')}${f(p,'street','רחוב ומספר')}${f(p,'city','יישוב')}${f(p,'zip','מיקוד','dir="ltr" inputmode="numeric"')}</div></div>
     <div class="sec panel"><h2>משפחה</h2><div class="fl"><label class="f">מצב משפחתי<select data-k="marital">${opt(FAMILY,p.marital)}</select></label>${f(p,'kids','מספר ילדים עד גיל 18',nm)}</div><p class="note">לא רושמים כאן שמות של בני משפחה, מספרי זהות שלהם או מידע רפואי.</p></div>
     <div class="sec panel"><h2>דירוג</h2><div class="fl">${f(p,'rank','דירוג','list="prl"')}<datalist id="prl">${RANKS.map(x=>`<option value="${x}">`).join('')}</datalist>${f(p,'grade','דרגה')}${f(p,'sen','ותק בשנים',nm)}<label class="f">השכלה<select data-k="edu">${opt([['','—'],...MosditStaff.EDU.map(x=>[x[0],x[1]])],p.edu)}</select></label></div></div>
     <div class="sec panel"><h2>פנסיה וקרן השתלמות</h2><div class="fl">${f(p,'pfund','קופת הפנסיה ושם התוכנית')}${dt(p,'pfrom','תחילת ההפרשה לפנסיה')}${f(p,'efund','קרן ההשתלמות')}${dt(p,'efrom','תחילת ההפרשה לקרן ההשתלמות')}</div><label class="check"><input type="checkbox" data-k="insured" ${p.insured?'checked':''}><span>הגיע עם ביטוח פנסיוני פעיל</span></label><p class="note" id="ph"></p></div>
     <div class="row"><button class="btn g" id="pd" type="button" data-ask="${esc(p.name||'העובד')}">מחיקת העובד</button></div>`:'')+'<div class="sec panel" id="pxin"></div>';
    MosditIntake.box($('#pxin'),{id:'px',title:'קליטת עובדים מאקסל',note:'צריך רק שם. כל שאר העמודות הן רשות, ומה שלא ברשימת העמודות לא נקלט.',what:'רשימת עובדים',file:'עובדים לדוגמה',unit:'עובדים',head:['עובד','מספר זהות','טלפון','תחילת עבודה','פרטים נוספים'],cols:COLS,need:[['last+first','full']],
      sample:[['דוגמה','רחל','','050-0000000','','הדוגמה 1','בני ברק','','נשואה',2,'01/09/2026',RANKS[0],'3',5,80,9000,'','']],read:r=>readStaff(D.staff,r,H.xlDate),
      take:L=>{const was=JSON.stringify(D.staff),d=D,had=D.staff.length,by=new Map(D.staff.map(x=>[x.id,x]));L.forEach(o=>{const x=o.id?by.get(o.id):blank(o.name);Object.assign(x,o.v);if(!o.id||!MosditScope.mine(x))Object.assign(x,MosditScope.mark());if(!o.id)D.staff.push(x)});if(D.staff[had])who=D.staff[had].id;touch();draw();linked(D.staff.slice(had));return()=>{if(D!==d)return;D.staff=JSON.parse(was);touch();draw()}}},H);
    /* new cards of people who are already in the timetable: they wait for approval in the list, as always */
    const linked=async N=>{let T=null;try{T=await table()}catch(e){}const o=$('#px-m');if(!T||!D||!o||!N.length)return;
      const E=entriesOf(T.versions.filter(MosditScope.mine)),n=match(E.filter(x=>!D.staff.some(c=>c.id===x.card)),N,free1(E)).length;if(!n||!o.querySelector('#px-u'))return;
      o.insertAdjacentHTML('beforeend',`<p>${n===1?'עובד אחד מהקובץ כבר רשום':n+' עובדים מהקובץ כבר רשומים'} במערכת השעות. <button class="link" type="button" id="pxl">לאישור ההתאמה</button></p>`);$('#pxl').onclick=()=>{tab='list';draw()}};
    const hint=()=>{const x=$('#ph');if(x)x.textContent=`לפי צו ההרחבה, הזכאות לפנסיה מתחילה ${p.insured?'מיום העבודה הראשון, וההפקדה נעשית אחרי שלושה חודשים או בסוף שנת המס, לפי המוקדם':'אחרי שישה חודשי עבודה'}. הסכם או חוזה יכולים לקבוע מוקדם יותר.`};
    bind(p,d=>{if(d.k==='insured')hint();if(d.k==='name'){const o=$('#pw').selectedOptions[0];if(o)o.textContent=p.name||'בלי שם'}});hint();
    MosditScope.take(B(),free(),()=>{touch();draw()});MosditScope.own(B(),()=>p,()=>{touch();draw()});
    $('#pa').onclick=()=>{const n=$('#pn').value.trim();if(!n)return;const x=Object.assign(blank(n),MosditScope.mark());D.staff.push(x);who=x.id;touch();draw()};$('#pn').onkeydown=e=>{if(e.key==='Enter')$('#pa').click()};
    /* those who may already have a card are not added: they wait for approval in the list */
    $('#pi').onclick=async()=>{let T=null;try{T=await table()}catch(e){}if(!D||!m.isConnected)return;
      const E=entriesOf(T?T.versions.filter(MosditScope.mine):[]),open=E.filter(x=>!D.staff.some(c=>c.id===x.card)),wait=match(open,D.staff,free1(E)).map(x=>x.e),L=open.filter(x=>!wait.includes(x));
      if(!E.length)return toast('אין עובדים במערכת השעות שבדפדפן הזה');if(!open.length)return toast('כל העובדים ממערכת השעות כבר כאן');
      if(L.length&&!await add(L))return;if(wait.length){tab='list';toast(wait.length===1?'עובד אחד מחכה לאישור התאמה':wait.length+' עובדים מחכים לאישור התאמה')}draw()};
    if(p)$('#pd').onclick=()=>{D.staff=D.staff.filter(x=>x!==p);who='';touch();draw()}},

  /* Everyone, from the cards and from the timetable, in one place */
  list(){const b=B();b.innerHTML='<p class="note">טוען…</p>';(async()=>{const g0=gen;let T=null;try{T=await table()}catch(e){}if(!m.isConnected||g0!==gen||!b.isConnected)return;
    const vs=T?T.versions.filter(MosditScope.mine):[],E=entriesOf(vs),all=new Map(D.staff.map(c=>[c.id,c])),linked=E.filter(x=>all.has(x.card)),cards=D.staff.filter(c=>MosditScope.mine(c)||linked.some(x=>x.card===c.id));
    const open=E.filter(x=>!all.has(x.card)),S=match(open,cards,free1(E)),rest=open.filter(x=>!S.some(s=>s.e===x)),TW=twins(cards),many=MosditScope.split()===false&&MosditScope.bodies([...D.staff,...vs]).length>1;
    const body=x=>many?`<br><small class="note">${esc(MosditScope.label(MosditScope.kept(x))||'ללא שיוך')}</small>`:'',today=C.todayIL(),cur=E.filter(x=>x.vs.some(v=>v.id===T.cur));
    const miss=c=>[['idn','מספר זהות'],['start','תאריך תחילת עבודה'],['job','סוג משרה']].filter(k=>!c[k[0]]).map(k=>k[1]).join(', '),where=x=>x.vs.length>1?x.vs.length+' גרסאות':'מ-'+x.vs[0].from.split('-').reverse().join('/');
    const line=c=>{const L=linked.filter(x=>x.card===c.id);return `<tr><td><button class="link" type="button" data-go="${esc(c.id)}">${esc(c.name||'בלי שם')}</button>${c.end&&c.end<today?' <span class="pill">סיים</span>':''}${body(c)}</td><td>${L.map(x=>`${esc(where(x))}${x.p.roles.length?', '+esc(x.p.roles.map(r=>r.name).join(', ')):''}${alike(x.name,c.name)==='same'?'':`<br><small>שם במערכת: ${esc(x.name)} <button class="link" type="button" data-nm="${esc(x.id)}">עדכון לפי הכרטיס</button></small>`} <button class="link" type="button" data-un="${esc(x.id)}" data-ask="הקישור בין הכרטיס למערכת השעות" aria-label="ביטול הקישור: ${esc(c.name)}">ביטול הקישור</button>`).join('<br>')||'<span class="note">לא במערכת השעות</span>'}</td><td>${esc(miss(c))||'—'}</td></tr>`};
    b.innerHTML=(TW.length?`<div class="panel"><h2>כרטיסים שאולי שייכים לאותו עובד</h2><ul class="vlist">${TW.map((x,i)=>`<li>${esc(x.a.name)}${x.a.idn&&x.a.idn===x.b.idn?', אותו מספר זהות':', שם זהה'}${body(x.a)}<br>${x.clash.length?`<small class="note">הפרטים שונים בשני הכרטיסים: ${esc([...new Set(x.clash.map(k=>LABEL[k]))].join(', '))}. כדי לאחד, קודם מתקנים אותם.</small> <button class="link" type="button" data-go="${esc(x.a.id)}">הכרטיס הראשון</button> · <button class="link" type="button" data-go="${esc(x.b.id)}">הכרטיס השני</button>`:`<button class="btn g" type="button" data-tw="${i}" data-ask="הכרטיס הכפול" data-askq="לאחד לכרטיס אחד? הפרטים משני הכרטיסים נשמרים." data-asky="איחוד">איחוד לכרטיס אחד</button>`}</li>`).join('')}</ul></div>`:'')+
     (S.length?`<div class="panel sec"><h2>התאמות מוצעות</h2><p class="note">העובדים האלה רשומים במערכת השעות, ונראה שיש להם כרטיס. דבר לא מקושר בלי אישור שלך.</p><ul class="vlist">${S.map((x,i)=>`<li><b>${esc(x.e.name)}</b> במערכת השעות${body(x.e)}<div class="fl"><label class="f">הכרטיס<select data-mc="${i}">${opt(x.to.map(o=>[o.c.id,`${o.c.name} (${HOW[o.how]}${o.c.idn?', זהות שמסתיימת ב-'+o.c.idn.slice(-3):''})`]),x.to[0].c.id)}</select></label></div><div class="row"><button class="btn" type="button" data-ok="${i}" aria-label="אותו עובד: ${esc(x.e.name)}">זה אותו עובד</button><button class="btn g" type="button" data-no="${i}" aria-label="עובד אחר: ${esc(x.e.name)}">זה עובד אחר</button></div></li>`).join('')}</ul></div>`:'')+
     (rest.length?`<div class="panel sec"><h2>במערכת השעות, ועוד לא ברשימה</h2><ul class="vlist">${rest.map((x,i)=>`<li>${esc(x.name)}${body(x)} <button class="btn g" type="button" data-ad="${i}" aria-label="הוספה לרשימה: ${esc(x.name)}">הוספה לרשימה</button></li>`).join('')}</ul>${rest.length>1?`<div class="row"><button class="btn" type="button" id="la">הוספת כל ה-${rest.length} לרשימה</button></div>`:''}</div>`:'')+
     `<div class="panel sec"><h2>${cards.length===1?'עובד אחד ברשימה':cards.length?cards.length+' עובדים ברשימה':'הרשימה ריקה'}</h2>${cards.length?`<div class="scroll"><table><thead><tr><th>עובד</th><th>במערכת השעות</th><th>חסר בכרטיס</th></tr></thead><tbody>${[...cards].sort((x,y)=>x.name.localeCompare(y.name,'he')).map(line).join('')}</tbody></table></div>`:'<p class="note">מוסיפים עובד בלשונית „פרטי עובד”, או רושמים אותו במערכת השעות והוא יופיע כאן.</p>'}<p class="note">זו הרשימה של כל העובדים. מערכת השעות וההיעדרויות עובדות עם מי שרשום במערכת, והקישור מחבר ביניהם. מחיקת כרטיס לא מוחקת את העובד ממערכת השעות.</p></div>`+MosditScope.loose(free(),['עובד אחד','עובדים']);
    MosditScope.take(b,free(),()=>{touch();draw()});
    const on=(k,fn)=>b.querySelectorAll(`[data-${k}]`).forEach(x=>x.onclick=async()=>{x.disabled=true;await fn(x.dataset[k])}),name=()=>toast('הרשימה עודכנה');
    on('go',id=>{who=id;tab='card';draw()});
    on('ok',async i=>{const c=b.querySelector(`[data-mc="${i}"]`).value;if(await relink([S[i].e.id],p=>{p.card=c}))name();draw()});
    on('no',i=>{const c=b.querySelector(`[data-mc="${i}"]`).value;D.no.push(S[i].e.id+'|'+c);touch();draw()});
    on('un',async id=>{if(await relink([id],p=>{delete p.card}))name();draw()});
    on('nm',async id=>{const x=E.find(y=>y.id===id),c=all.get(x.card);if(await relink([id],(p,v)=>{if(!v.lock)p.name=c.name}))name();draw()});
    on('ad',async i=>{await add([rest[i]]);draw()});if($('#la'))$('#la').onclick=async()=>{$('#la').disabled=true;await add(rest);draw()};
    on('tw',async i=>{const {a,b:c}=TW[i],ids=T?entriesOf(T.versions).filter(x=>x.card===c.id).map(x=>x.id):[];if(ids.length&&!await relink(ids,p=>{p.card=a.id}))return draw();join(a,c);D.staff=D.staff.filter(x=>x!==c);touch();draw();name()});
  })()},

  contrib(){if(none())return;const p=person();
    const row=(l,k)=>`<label class="f">${l}, %<input data-r="${k}" inputmode="decimal" value="${esc(p.r[k])}" maxlength="8" autocomplete="off"></label>`;
    B().innerHTML=`<div class="calc"><div class="panel">${pick(p)}<div class="fl"><label class="f">סוג המשרה<select data-k="job" id="pj">${C.jobOptions(p.job)}</select></label><label class="f" id="pc0" hidden>ניכוי הפנסיה שהעובד בחר<select id="pc"></select></label><label class="f" id="pc2" hidden>האחוז שהעובד בחר, בין 6 ל-7<input id="pc1" inputmode="decimal" maxlength="6" autocomplete="off"></label><label class="f">מצב בביטוח לאומי<select data-k="status">${C.statusOptions(p.status)}</select></label>${f(p,'gross','שכר ברוטו לחודש (₪)',nm)}${f(p,'base','שכר קובע לפנסיה (₪), אם שונה',nm)}${C.asks(today)?`<label class="f">השכר הוא של<select id="py">${C.monthOptions(when,today)}</select></label>`:''}</div>
      <h2 class="sec">ניכויים מהעובד</h2><div class="fl">${row('פנסיה','pen')}${row('קרן השתלמות','edu')}</div><h2 class="sec">הפרשות המעסיק</h2><div class="fl">${row('פנסיה','rpen')}${row('פיצויים','sev')}${row('קרן השתלמות','redu')}</div>
      <div id="cn"></div></div><div class="res"><div class="lab">עלות שכר למעסיק</div><div class="big" id="cc">—</div><dl id="cd"></dl></div></div>
     <div class="sec"><h2>כל העובדים</h2><div class="scroll"><table><thead><tr><th>עובד</th><th>סוג המשרה</th><th class="n">ברוטו</th><th class="n">ניכוי פנסיה והשתלמות</th><th class="n">ביטוח לאומי ובריאות</th><th class="n">הפרשות לקופות</th><th class="n">ביטוח לאומי מעסיק</th><th class="n">עלות</th></tr></thead><tbody id="ct"></tbody><tfoot id="cf0"></tfoot></table></div></div>`;
    const money=v=>v==null?'—':ils(v),plus=(...v)=>v.includes(null)?null:v.reduce((a,b)=>a+b,0);
    /* the choice of a teacher is read from the percentages of the card: opening a card changes nothing in it */
    let job=p.job;const put=(r,L)=>L.forEach(k=>{p.r[k]=String(r[k]);m.querySelector(`[data-r="${k}"]`).value=p.r[k]});
    let asked=false;const choice=()=>{const now=C.picked(p.job,p.r,num),s=$('#pc');if(!C.picks(p.job))asked=false;const v=asked?C.MID:C.choiceOf(now);$('#pc0').hidden=!C.picks(p.job);if(!s.options.length||s.value!==v)s.innerHTML=C.pickOptions(v);
      $('#pc2').hidden=v!==C.MID;if(v===C.MID&&!asked)$('#pc1').value=now};
    const calc=()=>{choice();const x=contrib(p,num,when);$('#cc').textContent=x.gross?money(x.cost):'—';
      $('#cd').innerHTML=x.gross?[['פנסיה, עובד',x.pen],['קרן השתלמות, עובד',x.edu],['ביטוח לאומי, עובד',x.ni],['מס בריאות, עובד',x.health],['פנסיה, מעסיק',x.rpen],['פיצויים, מעסיק',x.sev],['קרן השתלמות, מעסיק',x.redu],['ביטוח לאומי, מעסיק',x.rni],['סך הפרשות המעסיק',x.er]].map(([a,b])=>`<dt>${a}</dt><dd>${money(b)}</dd>`).join(''):'';
      $('#cn').innerHTML=C.fundNote(p.job,num(p.r.edu),num(p.r.redu))+C.about(p.job,when)+(x.capped&&x.gross?'<p class="note">השכר הקובע גבוה מהתקרה שבצו, ולכן הפנסיה חושבה עד התקרה. חוזה יכול לקבוע הפרשה על כל השכר.</p>':'')+(when===C.NEXT?C.LATER.replace(/<\/b>.*<\/p>/,'</b> לכן גם עלות השכר לא מוצגת.</p>'):C.periodNote(when,today))+`<p class="note">מס הכנסה לא מחושב כאן. ביטוח לאומי: ${C.cite('btl')}, למי שזה מקום העבודה היחיד שלו.</p>`;
      const R=staff().map(s=>[s,contrib(s,num,when)]),k=[x=>x.gross,x=>plus(x.pen,x.edu),x=>plus(x.ni,x.health),x=>plus(x.rpen,x.sev,x.redu),x=>x.rni,x=>x.cost],td=v=>`<td class="n">${money(v)}</td>`;
      $('#ct').innerHTML=R.map(([s,x])=>`<tr class="${s===p?'ch':''}"><td>${esc(s.name)}</td><td>${esc((C.JOBS.find(j=>j.id===s.job)||{name:'לא נבחר'}).name)}</td>${k.map(g=>td(g(x))).join('')}</tr>`).join('');
      $('#cf0').innerHTML=`<tr><td colspan="2">סה״כ</td>${k.map(g=>td(plus(...R.map(x=>g(x[1]))))).join('')}</tr>`};
    bind(p,d=>{if(d.r)asked=false;if(d.k==='job'){const r=C.rates(p.job,C.picked(job,p.r,num));job=p.job;if(r)put(r,C.FIELDS)}calc()});
    /* another percent: the card changes only when one was typed */
    $('#pc').onchange=e=>{const v=e.target.value;if(!v)return;asked=v===C.MID;if(asked){$('#pc1').value='';calc();$('#pc1').focus();return}put(C.rates(p.job,v),['pen']);touch();calc()};
    $('#pc1').onchange=e=>{const v=num(e.target.value);if(!C.inPick(v)){toast('ממלאים אחוז בין 6 ל-7');return}asked=false;put(C.rates(p.job,String(v)),['pen']);touch();calc()};const y=$('#py');if(y)y.onchange=()=>{when=y.value;calc()};calc()},

  notice(){if(none())return;const p=person();if(mine!==p.id){mine=p.id;skip=new Set();hand=[]}
    B().innerHTML=`<div class="seg noprint" role="group" aria-label="סוג ההודעה"><button type="button" data-nk="first" class="${kind==='first'?'on':''}" aria-pressed="${kind==='first'}">תחילת עבודה</button><button type="button" data-nk="change" class="${kind==='change'?'on':''}" aria-pressed="${kind==='change'}">שינוי בתנאים</button></div><div class="sec" id="nk"></div>`;
    m.querySelectorAll('[data-nk]').forEach(b=>b.onclick=()=>{kind=b.dataset.nk;draw();m.querySelector(`[data-nk="${kind}"]`).focus()});
    P[kind](p,$('#nk'))},
  first(p,box){const pay=(x,i)=>`<tr><td><input data-p="name" data-i="${i}" value="${esc(x.name)}" maxlength="80" aria-label="סוג התשלום, שורה ${i+1}"></td><td><select data-p="var" data-i="${i}" aria-label="קבוע או לא, שורה ${i+1}">${opt([['0','קבוע'],['1','לא קבוע']],x.var?'1':'0')}</select></td><td><input data-p="amount" data-i="${i}" value="${esc(x.amount)}" maxlength="60" aria-label="סכום, שורה ${i+1}"></td><td><input data-p="when" data-i="${i}" value="${esc(x.when)}" maxlength="60" aria-label="מועד התשלום, שורה ${i+1}"></td><td><button class="btn g" type="button" data-px="${i}" data-ask="${esc(x.name||'שורה '+(i+1))}">הסרה</button></td></tr>`;
    box.innerHTML=`<div class="panel noprint">${pick(p)}<div class="fl">${dt(p,'start','תאריך תחילת העבודה')}${dt(p,'given','תאריך ההודעה')}${f(p,'boss','הממונה הישיר, שם או תפקיד')}${f(p,'scope','היקף משרה, %',nm)}${f(p,'gross','שכר קבוע ברוטו לחודש (₪)',nm)}<label class="f">בסיס השכר<select data-k="basis">${opt(N.BASIS,p.basis)}</select></label>${f(p,'basisx','בסיס אחר, אם נבחר „אחר”')}${f(p,'dayh','שעות ביום עבודה רגיל',nm)}${f(p,'weekh','שעות בשבוע עבודה רגיל',nm)}${f(p,'rest','יום המנוחה השבועי')}</div>
      <label class="f">תפקידים עיקריים<textarea data-k="duties" rows="2" maxlength="400">${esc(p.duties)}</textarea></label>
      <label class="check"><input type="checkbox" data-k="fixed" ${p.fixed?'checked':''}><span>חוזה לתקופה קצובה</span></label><div class="fl" id="ne" ${p.fixed?'':'hidden'}>${dt(p,'end','תאריך סיום החוזה')}</div>
      <h2 class="sec">רכיבי השכר</h2><div class="scroll"><table class="rt stt"><thead><tr><th>סוג התשלום</th><th>קבוע</th><th>סכום או דרך חישוב</th><th>מועד התשלום</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${p.pays.map(pay).join('')||'<tr><td colspan="5" class="note">עוד אין רכיבים.</td></tr>'}</tbody></table></div><div class="row"><button class="btn g" type="button" id="np">הוספת רכיב</button></div>
      <p class="note">שם, זהות, מען, דירוג וקופות מגיעים מ„פרטי עובד”. האחוזים מגיעים מ„הפרשות”. פרטי המעסיק מגיעים מ„המעסיק וגיבוי”.</p></div>
     <div class="sec panel noprint"><p id="nd"></p><div id="nm"></div>${GET}<div id="ng" role="status"></div>
      <p class="note">המסמך לא נשלח לאיש. הקובץ שיורד לא מוצפן ויש בו מספר זהות ושכר, ולכן מוחקים אותו מהמחשב אחרי המסירה.</p>
      <p class="note">הסעיפים לפי <a href="${N.FORM.u}" target="_blank" rel="noopener noreferrer">${N.FORM.t}</a> (${N.FORM.d}). כשתנאי העבודה משתנים, מוסרים הודעה נפרדת: „שינוי בתנאים” בראש הלשונית. לא נבדק מול הנוסח המעודכן של התקנות, ולפני שימוש ראשון כדאי שעורך דין יעבור על מסמך אחד.</p></div>
     <div class="sec ttprint notice" id="nv"></div>`;
    let out=null;const calc=()=>{out=N.build(empOf(p),p);$('#nv').innerHTML=N.html(out.blocks,esc);const d=N.due(p.start,p.status==='young');
      $('#nd').textContent=d?`יש למסור את ההודעה עד ${N.show(d)}${p.status==='young'?', שבעה ימים מתחילת העבודה, כי העובד מתחת לגיל 18':', 30 יום מתחילת העבודה'}.${C.todayIL()>d&&!p.given?' המועד הזה כבר עבר, ועדיין צריך למסור.':''}`:'המועד האחרון למסירה יחושב אחרי מילוי תאריך תחילת העבודה.';
      $('#nm').innerHTML=wrongs(p)+(out.missing.length?`<p class="note"><b>חסר, ויופיע במסמך כקו למילוי ביד:</b> ${out.missing.map(esc).join(', ')}.</p>`:'<p class="note">כל הסעיפים מלאים.</p>');given(p)};
    bind(p,d=>{if(d.k==='fixed')$('#ne').hidden=!p.fixed;calc()});calc();
    $('#np').onclick=()=>{p.pays.push({name:p.pays.length?'':'שכר יסוד',var:false,amount:'',when:'עד 9 לחודש'});touch();draw()};m.querySelectorAll('[data-px]').forEach(b=>b.onclick=()=>{p.pays.splice(+b.dataset.px,1);touch();draw()});
    deliver(()=>out,'הודעה לעובד',p)},

  /* the notice of a change: what differs from the terms that were handed over. With no record of those, the user says what changed */
  change(p,box){const e=empOf(p),s=p.sent,I=N.items(e,p),L=s?N.diff(s,e,p):hand.filter(x=>I.some(i=>i.k===x.k)).map(x=>{const i=I.find(y=>y.k===x.k);return {k:x.k,l:i.l,was:x.was,now:i.v}});
    const left=I.filter(i=>!hand.some(x=>x.k===i.k));
    const row=(x,i)=>s?`<tr><td><label class="check"><input type="checkbox" data-in="${i}" ${skip.has(x.k)?'':'checked'}><span>${esc(x.l)}</span></label></td><td>${esc(x.was)}</td><td>${esc(x.now)}</td></tr>`
      :`<tr><td>${esc(x.l)}</td><td><input data-was="${i}" value="${esc(x.was)}" maxlength="400" autocomplete="off" aria-label="לפני השינוי: ${esc(x.l)}"></td><td>${esc(x.now)||'לא רשום'}</td><td><button class="btn g" type="button" data-hx="${i}" aria-label="הסרה: ${esc(x.l)}">הסרה</button></td></tr>`;
    box.innerHTML=`<div class="panel noprint">${pick(p)}
      ${s?`<p>ההשוואה היא לתנאים שנמסרו לעובד ב-${N.show(s.on)}. את התנאים החדשים מעדכנים ב„תחילת עבודה”, ב„פרטי עובד” וב„הפרשות”, והם יופיעו כאן.</p>`
        :`<p>לא רשום כאן מה נמסר לעובד עד היום.</p><ul class="vlist"><li>אם הפרטים במסך עוד לפני השינוי: שומרים אותם עכשיו, ואז מעדכנים. המערכת תראה לבד מה השתנה.<div class="row"><button class="btn g" type="button" id="cs">אלה התנאים שנמסרו לעובד</button></div></li><li>אם הפרטים כבר עודכנו: בוחרים מה השתנה, וכותבים מה היה קודם.<div class="row"><label class="f">מה השתנה<select id="ch"><option value="">בחירה</option>${opt(left.map(x=>[x.k,x.l]),'')}</select></label></div></li></ul>`}
      ${L.length?`<div class="scroll"><table class="stt"><thead><tr><th>${s?'להכניס להודעה':'הפרט'}</th><th>לפני השינוי</th><th>אחרי השינוי</th>${s?'':'<th><span class="vh">פעולות</span></th>'}</tr></thead><tbody>${L.map(row).join('')}</tbody></table></div>`:s?'<p class="note">אין הבדל בין התנאים שנמסרו לבין הפרטים שרשומים היום.</p>':''}
      ${L.length?`<div class="fl">${dt(p,'cfrom','השינוי חל מיום')}${dt(p,'cknown','השינוי נודע למוסד ביום')}</div>${s&&L.length>1?'<p class="note">שינויים שחלים בתאריכים שונים: מסמנים בכל הודעה רק את מה שחל באותו תאריך.</p>':''}`:''}</div>
     ${L.length?`<div class="sec panel noprint"><p id="nd"></p><div id="nm"></div>${GET}<div class="row"><button class="btn g" type="button" id="ck" data-ask="ההשוואה הקודמת" data-askq="לסמן שההודעה נמסרה? מעכשיו ההשוואה תהיה לתנאים החדשים." data-asky="ההודעה נמסרה">ההודעה נמסרה לעובד</button></div>
      <p class="note">המסמך לא נשלח לאיש. הקובץ שיורד לא מוצפן ויש בו מספר זהות, ולכן מוחקים אותו מהמחשב אחרי המסירה. שומרים במוסד העתק של מה שנמסר, כי כאן נשמרים רק התנאים האחרונים.</p>
      <p class="note">לפי <a href="${N.LAW.u}" target="_blank" rel="noopener noreferrer">${N.LAW.t}</a>, מוסרים בתוך 30 יום מהיום שהשינוי נודע למעסיק, ולעובד מתחת לגיל 18 בתוך שבעה ימים. החוק לא מחייב הודעה על שינוי שנובע משינוי בדין, על עדכון תשלומים לפי דין או הסכם, ועל שינוי שמופיע בתלוש השכר. הסעיף נקרא באתר של משרד עורכי דין ולא בפרסום הרשמי (${N.LAW.d}).</p>
      <p class="note">ההודעה מתעדת שינוי. היא לא מחליפה הסכמה של העובד או התייעצות, כשהן נדרשות.</p></div>
     <div class="sec ttprint notice" id="nv"></div>`:''}`;
    const inn=()=>L.filter(x=>!s||!skip.has(x.k));let out=null;
    const calc=()=>{if(!L.length)return;out=N.change(e,p,inn(),{on:s?s.on:p.given,from:p.cfrom,given:''});$('#nv').innerHTML=N.html(out.blocks,esc);const d=N.due(p.cknown,p.status==='young');
      $('#nd').textContent=d?`יש למסור את ההודעה עד ${N.show(d)}.${C.todayIL()>d?' המועד הזה כבר עבר, ועדיין צריך למסור.':''}`:'המועד האחרון למסירה יחושב אחרי מילוי היום שבו השינוי נודע.';
      $('#nm').innerHTML=wrongs(p)+(out.missing.length?`<p class="note"><b>חסר, ויופיע במסמך כקו למילוי ביד:</b> ${out.missing.map(esc).join(', ')}.</p>`:'<p class="note">כל הפרטים מלאים.</p>');$('#ck').disabled=!inn().length};
    bind(p,calc);calc();
    if($('#cs'))$('#cs').onclick=()=>{p.sent=N.snap(e,p,p.given||C.todayIL());touch();draw();toast('נשמר. עכשיו מעדכנים את התנאים החדשים')};
    if($('#ch'))$('#ch').onchange=x=>{if(x.target.value){hand.push({k:x.target.value,was:''});const n=hand.length-1;draw();m.querySelector(`[data-was="${n}"]`).focus()}};
    m.querySelectorAll('[data-in]').forEach(b=>b.onchange=()=>{const k=L[+b.dataset.in].k;b.checked?skip.delete(k):skip.add(k);calc()});
    m.querySelectorAll('[data-was]').forEach(b=>b.oninput=()=>{const x=L[+b.dataset.was];x.was=b.value;hand.find(h=>h.k===x.k).was=b.value;calc()});
    m.querySelectorAll('[data-hx]').forEach(b=>b.onclick=()=>{const k=L[+b.dataset.hx].k;hand=hand.filter(h=>h.k!==k);draw()});
    if(!L.length)return;deliver(()=>out,'הודעה לעובד על שינוי',p);
    $('#ck').onclick=()=>{const on=C.todayIL();p.sent=s?N.told(s,e,p,on,[...skip].filter(k=>L.some(x=>x.k===k))):N.snap(e,p,on);p.cfrom=p.cknown='';skip=new Set();hand=[];touch();draw();toast('סומן שההודעה נמסרה')}},

  cert(){if(none())return;const p=person(),b=B();MosditOffice.staff(b,{p,e:empOf(p),pick:pick(p),H,today:C.todayIL(),redraw:draw});$('#pw').onchange=e=>{who=e.target.value;draw()}},

  file(){const e=empOf(MosditScope.mark()),where=MosditScope.split()&&MosditScope.chosen()?esc(MosditScope.label(MosditScope.mark())):'',g=(k,l,x='')=>`<label class="f">${l}<input data-e="${k}" value="${esc(e[k])}" maxlength="${EMP[k]}" autocomplete="off" ${x}></label>`;
    B().innerHTML=`<div class="panel"><h2>פרטי המעסיק</h2>${where?`<p class="note">מה שמקלידים כאן יופיע רק בהודעות לעובדים של ${where}. עד שמשנים משהו, מוצגים כאן הפרטים הכלליים.</p>`:''}<div class="fl">${g('name','שם העמותה או החברה')}${g('num','מספר עמותה או חברה','data-check="corp" inputmode="numeric" dir="ltr"')}${g('addr','מען')}${g('union','ארגון העובדים שצד להסכם הקיבוצי, אם יש')}${g('unionaddr','מען ארגון העובדים')}</div></div>
     <div class="sec panel"><h2>גיבוי מוצפן</h2><p>הפרטים נשמרים רק בדפדפן הזה, מוצפנים בסיסמה שלך. ניקוי הדפדפן מוחק אותם, ולכן כדאי להוריד גיבוי. הקובץ מוצפן באותה סיסמה.</p><div class="row"><button class="btn" type="button" id="bd">הורדת גיבוי</button></div>
      <div class="fl"><label class="f">סיסמת הגיבוי<input id="bp" type="password" autocomplete="off" dir="ltr"></label><label class="f">טעינת גיבוי<input id="bf" type="file" accept=".mosdit"></label></div><p class="note" id="bm" role="status">הקובץ כולל את העובדים של כל המוסדות, וטעינה מחליפה את כולם.</p></div>
     <div class="sec panel"><h2>מחיקת כל פרטי העובדים מהדפדפן</h2><p class="note">נמחקים העובדים של כל המוסדות. עובד אחד מוחקים בלשונית „פרטי עובד”.</p><div class="row"><button class="btn g" type="button" id="bx" data-ask="כל פרטי העובדים מהדפדפן">מחיקה</button></div></div>`;
    bind(null);
    $('#bd').onclick=async()=>{const n=D.staff.length;const s=await seal(D,pass);await MosditExport.file({what:'פרטי עובדים, קובץ מוצפן',count:n,name:'mosdit-people-'+C.todayIL()+'.mosdit',body:s})};
    $('#bf').onchange=async ev=>{const fl=ev.target.files[0],w=$('#bp').value,x=$('#bm'),g0=gen;ev.target.value='';if(!fl)return;if(!w){x.textContent='קודם מקלידים את סיסמת הגיבוי, ואז בוחרים את הקובץ.';return}
      x.textContent='פותח…';let d=null,big='';try{d=clean(await unseal(await MosditReaders.textOf(fl),w))}catch(er){big=er.user}if(g0!==gen||!m.isConnected)return;if(!d){x.textContent=big||'הקובץ לא נפתח: הסיסמה שגויה או שהקובץ פגום. דבר לא השתנה.';return}
      if(D.staff.length&&JSON.stringify(d)!==JSON.stringify(D)&&!await MosditBookCheck.replace('להחליף את כל העובדים בגיבוי?',`מספר העובדים שרשומים כאן: ${D.staff.length}, ובגיבוי: ${d.staff.length}. כל מה שיש כאן יימחק, של כל המוסדות.`)){if(m.isConnected&&x.isConnected)x.textContent='הטעינה בוטלה. דבר לא השתנה.';return}
      if(g0!==gen||!m.isConnected)return;D=d;who='';touch();draw();toast('הגיבוי נטען')};
    $('#bx').onclick=async()=>{const u=user;clearTimeout(timer);dirty=false;gen++;D=null;pass='';q=q.then(()=>LocalFiles.delNote(u,NOTE)).catch(()=>toast('המחיקה נכשלה. נסו שוב'));await q;if(m.isConnected)people(m,t,H)}}
  };
  const draw=()=>{if(!D)return;m.querySelectorAll('[data-pt]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.pt===tab));const o=B(),b=o.cloneNode(false);o.replaceWith(b);P[tab]()};
  const open=()=>{$('#pt0').hidden=false;$('#pl').textContent='נשמר בדפדפן הזה בלבד, מוצפן בסיסמה שלך, ולא נשלח לשרת. יציאה מהמערכת נועלת.';draw()};
  const gate=saved=>{B().innerHTML=`<form class="panel" id="pg"><h2>${saved?'פתיחת פרטי העובדים':'בחירת סיסמה'}</h2><p>${saved?'פרטי העובדים שמורים בדפדפן הזה בצורה מוצפנת.':'פרטי העובדים נשמרים בדפדפן הזה בלבד, מוצפנים בסיסמה שתבחרו כאן. בלי הסיסמה אי אפשר לפתוח אותם, גם לא אנחנו.'}</p>
      <div class="fl"><label class="f">סיסמה${saved?'':` (לפחות ${MIN} תווים)`}<input id="g1" type="password" autocomplete="${saved?'current':'new'}-password" dir="ltr"></label>${saved?'':'<label class="f">הסיסמה שוב<input id="g2" type="password" autocomplete="new-password" dir="ltr"></label>'}</div><div class="row"><button class="btn" type="submit">${saved?'פתיחה':'התחלה'}</button>${saved?'<button class="btn g" type="button" id="gx" data-ask="כל פרטי העובדים מהדפדפן">שכחתי, מחיקת הכול</button>':''}</div><p class="note" id="gm" role="alert"></p></form>`;
    $('#pg').onsubmit=async e=>{e.preventDefault();const w=$('#g1').value,x=$('#gm'),g0=gen;
      if(!saved){if(w.length<MIN){x.textContent=`הסיסמה צריכה לפחות ${MIN} תווים.`;return}if(w!==$('#g2').value){x.textContent='הסיסמאות לא זהות.';return}D=fresh();pass=w;open();return}
      x.textContent='פותח…';let d=null;try{d=clean(await whole(await unseal(saved,w),w))}catch(er){}if(g0!==gen||!m.isConnected)return;if(!d){x.textContent=LocalFiles.unread(user,'people-more')?LocalFiles.off():'הסיסמה שגויה.';return}D=d;pass=w;if(dirty)touch();open()};
    if(saved)$('#gx').onclick=async()=>{try{await LocalFiles.delNote(user,NOTE);gate(null)}catch(er){toast('המחיקה נכשלה. נסו שוב')}}};
  m.innerHTML=topicHead(t)+`<p class="note noprint" id="pl" role="status"></p><div class="seg btabs noprint" id="pt0" role="group" aria-label="חלקי המסך" hidden>${TABS.map(([k,n])=>`<button type="button" data-pt="${k}">${n}</button>`).join('')}</div><div id="pb0"></div>`;
  m.querySelectorAll('[data-pt]').forEach(b=>b.onclick=()=>{tab=b.dataset.pt;draw()});
  if(D)return open();
  (async()=>{let s=null;const g0=gen;try{if(!window.LocalFiles||!LocalFiles.available()||!window.crypto||!crypto.subtle)throw 0;user=await Backend.uid();await q;s=await LocalFiles.getNote(user,NOTE)}catch(e){if(m.isConnected&&B())B().innerHTML='<div class="empty">הדפדפן הזה לא מאפשר שמירה מוצפנת, ולכן המסך לא נפתח בו.</div>';return}
    if(g0===gen&&m.isConnected&&B())gate(s)})();
}
/* saving: the encryption takes a second or more, and a page that closes in the middle of it loses the last change */
addEventListener('beforeunload',e=>{if(dirty)flush();if(saving)e.preventDefault()});
/* a phone may stop the page as soon as it is in the background, before the 900 milliseconds have passed */
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
Object.assign(window.MosditCalcs,{people});
/* roster(): the names in the list, for a screen that offers them, or null while the list is locked */
const roster=()=>D?D.staff.map(c=>({id:c.id,name:c.name,...MosditScope.kept(c)})):null;
/* a copy of the staff for org-vault.js, or null while the screen is locked */
const list=()=>D&&D.staff.map(p=>({...p}));
window.MosditPeople={list,readStaff,reset,flush,clean,blank,contrib,roster,match,fits,alike,twins,join};
})();
