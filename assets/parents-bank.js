/* parents-bank.js: which deposits in the bank belong to which pupil (M-225). A part of the payments tab of parents.js.
   The movements are those of the bank screen (LocalFiles note 'cash') or of a file read here and not kept.
   Everything runs in this browser. A deposit is only suggested: a payment is written when the user presses the button.
   In the list of the parents: a payment from the bank has b (the key of its movement, so it is never written twice) and bc (the
   account of the bank screen, when it came from there: two accounts may hold the same movement),
   off holds keys of payments that were deleted, and payers holds [the payer as the bank writes it, pupils]. */
(function(){
"use strict";
const DAYS=5,NEAR=20,SHOW=100; // days between a payment written by hand and its deposit; days in which such a payment only raises a doubt; rows shown of each group
const HOWTO=[[/שיק|שק |צ'?ק/,'שיק'],[/מזומן/,'מזומן'],[/הוראת קבע|הו"?ק/,'הוראת קבע']];
/* words of the bank, not of a person. They are left out of the name that is remembered for a payer */
const BANK=new Set('העברה העברת הפקדה הפקדת זיכוי זיכויים תשלום תשלומים שיק שיקים שק צק מזומן מזומנים בנק סניף חשבון מחשבון לחשבון הוראת קבע מסב מאת עי על ידי עבור לטובת אינטרנט באינטרנט מיידית מיידי זהב ביט bit paybox פייבוקס כרטיס אשראי דיגיטל נייד אפליקציה לאומי הפועלים פועלים דיסקונט מזרחי טפחות הבינלאומי בינלאומי מרכנתיל יהב מסד אוצר החייל ירושלים גביית גביה הורים ישראכרט מקס כאל ויזה אמריקן אקספרס גמא משולם נדרים פלוס קארדקום טרנזילה בעמ'.split(' '));
/* money that came back: a returned cheque, standing order or transfer */
const BACK=/(החזר|חזר|ביטול|סירוב).{0,12}(שיק|שק|צק|הוראת קבע|העברה)|(שיק|שק|צק|הוראת קבע|העברה).{0,12}(חוזר|חזר|הוחזר|סורב)/;
/* what a payment is for. Like the words of the bank, they do not name anyone. A word that is also a name of a person is not here */
const ABOUT=new Set('שכר לימוד לימודים שכל חוג חוגים הסעה הסעות צהרון טיול טיולים ארוחות הזנה ספרים ביטוח רישום הרשמה דמי חיוב חוב יתרה סכום חשבונית קבלה אסמכתא אסמכתה מספר מס תז כיתה כתה שנת חודש ינואר פברואר מרץ אפריל אוגוסט ספטמבר אוקטובר נובמבר דצמבר תלמיד תלמידה משפחת משפ מר גב העב העברות דרך מבנק לבנק בבנק'.split(' '));
/* a file that was written backwards: a letter that only ends a word begins one */
const turned=s=>{const l=s.split(' ');return l.some(w=>/^[ךםןףץ]./.test(w))&&!l.some(w=>/.[ךםןףץ]$/.test(w))?[...s].reverse().join(''):s};
const tokens=s=>turned(BankBook.plain(String(s??'').replace(/[־–]/g,' ')).replace(/^ללא תיאור$/,'').toLowerCase()).split(' ').filter(Boolean);
const words=s=>tokens(s).filter(w=>w.length>1);
/* The words of a movement that name someone, for choosing in advance. A loose letter is one of them: it is what is left of a word that was cut.
   lead: the first word may begin with "from" or "to", because it comes right after a word like "transfer". cut: the last word, when nothing comes after it, because it may be only the beginning of a word */
function named(text,skip){const l=tokens(text),k=l.map((w,i)=>w.length>1?!skip(w):!(i<l.length-1&&/^[מלב]$/.test(w)||/^כי?תה$/.test(l[i-1]||''))),L=l.filter((w,i)=>k[i]);
  return{L,lead:/^(העב|תשלו|הפקד|חיוב|התקבל)/.test(l[l.indexOf(L[0])-1]||''),cut:k[l.length-1]?L[L.length-1]:''}}
/* the words of n that are not in l. A word that appears twice has to be there twice */
function beyond(n,l,pre){const left=l.slice();return n.L.filter((w,i)=>{let j=left.indexOf(w);if(j<0&&!i&&n.lead&&w.length>2&&pre.includes(w[0]))j=left.indexOf(w.slice(1));if(j<0)return true;left.splice(j,1);return false})}
/* may n be a short or a cut way to write the name l */
const short=(n,l,pre)=>{const b=beyond(n,l,pre);return !b.length||b.length===1&&b[0]===n.cut&&l.some(w=>w.startsWith(n.cut)||n.L.length===1&&n.lead&&pre.includes(n.cut[0])&&n.cut.length>2&&w.startsWith(n.cut.slice(1)))};
const payer=t=>{const l=words(t).filter(w=>!BANK.has(w)&&!ABOUT.has(w));return l.length>1?l.join(' ').slice(0,80):''};
const hash=s=>{let h=5381;for(const c of s)h=(h*33^c.codePointAt(0))>>>0;return h.toString(36)};
const ago=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
/* the key of each movement: day, amount, wording, and a number when all three are the same */
function keyed(rows){const n=new Map();return rows.map(r=>{const ag=Math.round(r.net*100),k=[r.date,ag,hash(BankBook.plain(r.text))].join('|'),i=(n.get(k)||0)+1;n.set(k,i);return{date:r.date,ag,text:String(r.text||''),key:k+'|'+i}})}

/* a payment whose movement is in this account. Without an account, as in a file, it may be the same one */
const here=(p,acc)=>!acc||!p.bc||p.bc===acc;
/* set: the list. sets: all the lists, because a movement may already be a payment of another year or institution.
   Returns {rows, back}. Each row has g:
   sure  one family by name, and the amount is what they owe: chosen in advance
   pick  a possible family, or an amount that does not fit: the user chooses
   have  looks like a payment that was already written by hand
   none  no family found */
function suggest(set,sets,movements,from,now,acc=''){
  const all=keyed(movements),used=new Map(),off=new Set(set.off||[]),by=new Map(set.kids.map(k=>[k.id,k]));
  sets.forEach(s=>s.pays.forEach(p=>{if(p.b){const l=used.get(p.b);l?l.push(p):used.set(p.b,[p])}}));
  /* what is still not written of a movement: all of it, or a part when one payment of a division was deleted. twin: written from another account */
  const rest=r=>{const l=used.get(r.key)||[],m=l.filter(p=>here(p,acc)),ag=r.ag-m.reduce((s,p)=>s+p.ag,0);return{...r,ag,left:m.length>0,twin:!m.length&&l[0]}};
  const index=new Map(),full=new Map(),called=new Map(set.kids.map(k=>[k.id,[tokens(k.name),tokens(k.parent)]])),put=(w,id)=>{const s=index.get(w);s?s.add(id):index.set(w,new Set([id]))};
  const place=new Map(set.kids.map((k,i)=>[k.id,i])),lead=new Map();
  set.kids.forEach(k=>{const l=[words(k.name),words(k.parent)];full.set(k.id,l.filter(x=>x.length>1));[...l.flat(),...l.filter(x=>x.length>1).flatMap(x=>[x.join(''),x.slice().reverse().join('')])].forEach(w=>put(w,k.id))}); // also a name without a space
  /* each name waits under its rarest word, so a word that a whole school shares does not send every deposit through every pupil */
  full.forEach((l,id)=>l.forEach(n=>{const w=n.reduce((a,b)=>index.get(b).size<index.get(a).size?b:a),x=lead.get(w);x?x.add(id):lead.set(w,new Set([id]))}));
  const pays=new Map();set.pays.forEach(p=>{const l=pays.get(p.kid);l?l.push(p):pays.set(p.kid,[p])});
  /* what each pupil still owes, oldest first. It goes down as deposits are chosen */
  const own=new Map(),owes=id=>{let l=own.get(id);if(!l)own.set(id,l=MosditParents.account(set,by.get(id),now,pays.get(id)||[]).list.map(d=>({date:d.date,ag:d.bare})));return l.filter(d=>d.ag>0)};
  const take=(id,ag)=>owes(id).forEach(d=>{const x=Math.min(ag,d.ag);d.ag-=x;ag-=x});
  const sum=l=>l.reduce((s,d)=>s+d.ag,0),fits=(id,ag)=>{const l=owes(id);let s=0;return l.some(d=>d.ag===ag||(s+=d.ag)===ag)};
  let sums=null;const byAmount=ag=>{if(!sums){sums=new Map();set.kids.forEach(k=>{let s=0;const mine=new Set();owes(k.id).forEach(d=>{mine.add(d.ag);mine.add(s+=d.ag)});mine.forEach(a=>{const l=sums.get(a);l?l.push(k.id):sums.set(a,[k.id])})})}return sums.get(ag)||[]};
  /* one deposit for brothers and sisters: the next payment of each, all that is due by that day, or all that is open */
  const split=(ids,ag,day)=>{for(const f of [l=>l[0]?l[0].ag:0,l=>sum(l.filter(d=>d.date<=day)),sum]){const p=ids.map(id=>[id,f(owes(id))]).filter(x=>x[1]);if(p.length>1&&p.reduce((s,x)=>s+x[1],0)===ag)return p}return null};
  const known=new Map(set.payers||[]);
  /* Is it certain that the wording names this pupil or the parent, and no one else? Returns why not, and who else it may be.
     After "for" comes the pupil, so what is before it is only who paid */
  const doubt=(text,id)=>{const own=full.get(id).flat(),mine=called.get(id).flat(),t=String(text).replace(/["'״׳]/g,''),i=t.lastIndexOf(' עבור '),skip=w=>BANK.has(w)&&!own.includes(w)||ABOUT.has(w);
    let n=named(t,skip);if(i>=0){const a=named(t.slice(i+6),skip);if(a.L.length>1)n=a}
    const m=n.L[0]||'',open=[m,n.lead&&m.length>2&&m[0]==='מ'?m.slice(1):m],has=l=>{const c=n.L.slice();return l.every(w=>{let j=c.indexOf(w);if(j<0&&c[0]===m&&open[1]===w)j=0;if(j<0)return false;c.splice(j,1,'');return true})};
    if(!full.get(id).some(has)||beyond(n,mine,'מ').some(w=>!(w[0]==='ו'&&mine.includes(w.slice(1)))))return{why:', אבל בתיאור יש גם מילים אחרות',ids:[]};
    if(own.some(w=>BANK.has(w))&&/בנק|ביט|bit/.test(t))return{why:', אבל חלק מהשם הוא גם שם של בנק',ids:[]};
    /* who else has every word but the last: only the pupils of the rarest word are looked at */
    const ways=w=>w===m?[...new Set(open)]:[w],many=w=>ways(w).reduce((c,x)=>c+(index.get(x)?index.get(x).size:0),0),rare=n.L.filter(w=>w.length>1&&w!==n.cut).sort((a,b)=>many(a)-many(b))[0],near=rare?new Set(ways(rare).flatMap(x=>[...index.get(x)||[]])):[],L=[...near].filter(x=>x!==id&&called.get(x).some(l=>l.length>1&&short(n,l,'מ')));
    return L.length?{why:', אבל יש עוד תלמיד או הורה עם שם דומה',ids:L}:null};
  const rows=all.filter(r=>r.ag>0&&r.date>=from&&r.date<=now).map(rest).filter(r=>r.ag>0).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0).map(r=>{
    const W=new Set(words(r.text));[...W].forEach(w=>{if(w[0]==='מ'&&w.length>2)W.add(w.slice(1))});
    const told=[...W].filter(w=>w.length>2&&!BANK.has(w)),at=id=>told.findIndex(w=>index.get(w)?.has(id)); // at: the first word that tells of this pupil
    const near=()=>[...new Set(told.flatMap(w=>[...index.get(w)||[]]))];
    const name=[...new Set([...W].flatMap(w=>[...lead.get(w)||[]]))].filter(id=>full.get(id).some(l=>l.every(w=>W.has(w)))).map(id=>[id,at(id)]).filter(x=>x[1]>=0).sort((a,b)=>a[1]-b[1]||place.get(a[0])-place.get(b[0])).map(x=>x[0]);
    const old=(known.get(payer(r.text))||[]).filter(id=>by.has(id));
    return{...r,near,ids:old.length?old:name,why:old.length?'שילם כך גם קודם':name.length?'לפי השם':''}});
  /* payments that were written by hand, each for one deposit. A credit from last year is not a deposit. Deposits with a name choose first */
  const hand=new Map();set.pays.filter(p=>!p.b&&p.date<=now&&p.how!==MosditParents.CREDIT).forEach(p=>{const l=hand.get(p.ag);l?l.push(p):hand.set(p.ag,[p])});
  const claim=(r,ok)=>{const l=hand.get(r.ag)||[],i=l.findIndex(p=>Math.abs(ago(p.date,r.date))<=DAYS&&ok(p));return i<0?null:l.splice(i,1)[0]};
  rows.forEach(r=>{if(r.ids.length)r.was=claim(r,p=>r.ids.includes(p.kid))});rows.forEach(r=>{if(!r.ids.length)r.was=claim(r,()=>true)});
  rows.forEach(r=>{const one=l=>l.map(id=>[[id,r.ag]]);
    const home=r.ids.length>1&&words(by.get(r.ids[0]).parent).length>1&&new Set(r.ids.map(id=>words(by.get(id).parent).join(' '))).size===1; // one parent
    const kin=home||r.ids.length>1&&r.why!=='לפי השם';
    if(r.twin){r.g='have';r.opts=by.has(r.twin.kid)?one([r.twin.kid]):[];r.why='הפקדה זהה כבר נרשמה מחשבון בנק אחר';return}
    if(r.was){r.g='have';r.opts=one([r.was.kid]);r.why='כבר נרשם תשלום באותו סכום, בתאריך קרוב';return}
    if(r.ids.length===1){const id=r.ids[0],ok=fits(id,r.ag);r.opts=one([id]);
      if(ok&&!off.has(r.key)){const d=r.why==='לפי השם'&&doubt(r.text,id),h=(hand.get(r.ag)||[]).find(p=>p.kid===id&&Math.abs(ago(p.date,r.date))<=NEAR);
        if(!d&&!h){r.g='sure';take(id,r.ag);return}
        r.g='pick';if(d){r.opts=one([id,...d.ids.slice(0,7)]);r.why+=d.why}else r.why+=`, אבל כבר נרשם ביד תשלום באותו סכום ב-${h.date.split('-').reverse().join('/')}`;return}
      r.g='pick';r.why+=off.has(r.key)?', אבל התשלום הזה נמחק קודם':!owes(id).length?', אבל אין לתלמיד יתרה פתוחה':sum(owes(id))<r.ag?', אבל הסכום גבוה מהיתרה':', אבל הסכום שונה מהחיוב';return}
    if(r.ids.length){const p=kin?split(r.ids,r.ag,r.date):null,fit=r.ids.filter(id=>fits(id,r.ag));r.opts=[...(p?[p]:[]),...one([...fit,...r.ids.filter(id=>!fit.includes(id))])];
      if(p&&home&&!fit.length&&!off.has(r.key)&&r.ids.every(id=>{const d=doubt(r.text,id);return !d||d.ids.length&&d.ids.every(x=>r.ids.includes(x))})){r.g='sure';r.why+=', חלוקה בין אחים';p.forEach(([id,a])=>take(id,a));return}
      r.g='pick';r.why+=kin?', כמה ילדים במשפחה':', כמה תלמידים מתאימים';return}
    const L=r.near().filter(id=>fits(id,r.ag));if(L.length){r.g='pick';r.opts=one(L.slice(0,8));r.why='חלק מהשם, והסכום מתאים';return}
    const A=byAmount(r.ag).filter(id=>fits(id,r.ag));r.g='none';r.opts=A.length<=5?one(A):[];r.why=r.opts.length?'לא נמצא שם. ברשימה: מי שהסכום מתאים לו':'לא נמצא תלמיד מתאים'});
  rows.forEach(r=>{if(r.left){if(r.g==='sure')r.g='pick';r.why+=', וחלק מההפקדה כבר רשום'}});
  /* money that went back: a returned cheque or standing order, in the amount of a payment that is written */
  const back=all.filter(r=>r.ag<0&&r.date>=from&&BACK.test(BankBook.plain(r.text)))
    .map(r=>({...r,ag:-r.ag,who:[...new Set(set.pays.filter(p=>p.ag===-r.ag&&p.date<=r.date&&ago(p.date,r.date)<=60).map(p=>p.kid))].map(id=>by.get(id)).filter(Boolean)})).filter(r=>r.who.length);
  return{rows,back}}

/* L: [{r: a row of suggest, p: [[pupil, amount]]}]. Writes the payments, and remembers who paid when the name did not tell */
function record(set,L,uid,acc=''){
  const ids=[];L.forEach(({r,p})=>{const how=(HOWTO.find(x=>x[0].test(r.text))||[0,'העברה בנקאית'])[1];p.forEach(([kid,ag])=>{const id=uid();ids.push(id);set.pays.push({id,kid,date:r.date,ag,how,c:'',b:r.key,...(acc?{bc:acc}:{})})});
    const w=payer(r.text);if(!w||r.why.startsWith('לפי השם')&&p.every(([k])=>r.ids.includes(k)))return;
    /* a wording that came with several pupils is kept with all of them, and then the user chooses. With many it says nothing */
    const was=(set.payers||[]).find(x=>x[0]===w),ks=[...new Set([...(was?was[1]:[]),...p.map(x=>x[0])])];set.payers=(set.payers||[]).filter(x=>x[0]!==w);if(ks.length<=6)set.payers.push([w,ks])});
  return ids}
/* a payment that the user deletes: its deposit is not chosen in advance again */
function removed(set,p){if(p&&p.b&&!(set.off||[]).includes(p.b))set.off=[...(set.off||[]),p.b]}
function forget(set,kid){if(set.payers)set.payers=set.payers.map(([w,l])=>[w,l.filter(x=>x!==kid)]).filter(x=>x[1].length)}
/* what each pupil is called in the lists. Two of one name and class are told apart by the parent, and then by a number */
function called(kids){const base=k=>k.name+(k.cls?' · '+k.cls:''),n=new Map(),out=new Map(),seen=new Map();kids.forEach(k=>n.set(base(k),(n.get(base(k))||0)+1));
  kids.forEach(k=>{let s=base(k);if(n.get(s)>1&&k.parent)s+=' · '+k.parent;if(n.get(base(k))>1){const i=(seen.get(s)||0)+1;seen.set(s,i);if(i>1)s+=` (${i})`}out.set(k.id,s)});return out}
/* the fields of this file when a saved list is opened */
function kept(s,K){const t=(v,n)=>typeof v==='string'?v.slice(0,n):'',o={},P=(Array.isArray(s.payers)?s.payers:[]).filter(Array.isArray).map(([w,l])=>[t(w,80),(Array.isArray(l)?l:[]).filter(x=>K.has(x))]).filter(x=>x[0]&&x[1].length),F=(Array.isArray(s.off)?s.off:[]).map(x=>t(x,60)).filter(Boolean);
  if(P.length)o.payers=P;if(F.length)o.off=F;return o}
const key=p=>typeof p.b==='string'&&p.b?{b:p.b.slice(0,60),...(typeof p.bc==='string'&&p.bc?{bc:p.bc.slice(0,40)}:{})}:{};

/* the account of another institution is never taken by itself: the same body, one that has no body, or the association of the two */
const fit=(a,x)=>{const B=MosditScope.bodyOf;return !B(a)||!B(x)||B(a)===B(x)||(!a.inst||!x.inst)&&a.amuta===x.amuta};
/* ---------- screen ----------
   org: a list that an institution shares on the server (org-work.js). There the movements come only from a file that is chosen here,
   because the accounts of the browser may be of another body. */
let V=null; // what is chosen here for one list, until sign-out: {id, acc, from, file, msg, undo}
async function panel(el,o){
  const {set,sets,id,H,uid,save,org=false,key=set.id}=o,{esc,toast}=H,$=q=>el.querySelector(q),money=a=>H.ils(a/100),dmy=d=>d.split('-').reverse().join('/'),iso=MosditLicense.todayIL();
  if(!V||V.id!==key)V={id:key};
  const v=V,L=window.LocalFiles;let data=null;
  try{data=!org&&id&&L&&L.available()?await L.getNote(id,'cash'):null}catch(e){}
  if(!el.isConnected||V!==v)return;
  const accs=(data&&Array.isArray(data.accounts)?data.accounts:[]).filter(a=>a&&(a.rows||[]).length&&MosditScope.mine(a)),same=accs.find(a=>MosditScope.bodyOf(a)===MosditScope.bodyOf(set));
  if(!v.file&&!accs.some(a=>a.id===v.acc))v.acc=(same||accs.find(a=>fit(a,set))||{}).id||'';
  if(v.from==null){const d=set.charges.map(c=>c.due).sort()[0];v.from=d?new Date(Date.parse(d)-31*864e5).toISOString().slice(0,10):''}
  const rows=v.file?v.file.rows:(accs.find(a=>a.id===v.acc)||{}).rows||[];
  const R=rows.length&&set.kids.length?suggest(set,sets,rows,v.from,iso,v.file?'':v.acc):null,by=new Map(set.kids.map(k=>[k.id,k])),names=called(set.kids),name=k=>names.get(k.id),G=g=>R.rows.filter(r=>r.g===g);
  const label=p=>p.length===1?name(by.get(p[0][0])):'חלוקה: '+p.map(([k,a])=>`${by.get(k).name} ${money(a)}`).join(', ');
  const table=g=>{const l=G(g);return `<div class="scroll"><table class="pbk"><thead><tr><th>תאריך</th><th>התיאור בבנק</th><th class="n">סכום</th><th>לרשום לתלמיד</th><th>למה</th></tr></thead><tbody>${l.slice(0,SHOW).map(r=>{const i=R.rows.indexOf(r),who=`${dmy(r.date)}, ${money(r.ag)}`;
      return `<tr><td>${dmy(r.date)}</td><td>${esc(r.text)}</td><td class="n">${money(r.ag)}</td><td><select data-r="${i}" aria-label="תלמיד להפקדה מ-${esc(who)}"><option value="">לא לרשום</option>${r.opts.map((p,j)=>`<option value="${j}" ${g==='sure'&&!j?'selected':''}>${esc(label(p))}</option>`).join('')}<option value="other">תלמיד אחר…</option></select><input data-n="${i}" list="pbl" maxlength="440" autocomplete="off" placeholder="שם התלמיד" aria-label="שם התלמיד להפקדה מ-${esc(who)}" hidden><small data-s="${i}"></small></td><td>${esc(r.why)}</td></tr>`}).join('')}</tbody></table></div>${l.length>SHOW?`<p class="note">מוצגות ${SHOW} הראשונות מתוך ${l.length}. אחרי הרישום יופיעו הבאות.</p>`:''}`};
  const part=(g,title,open)=>{const n=G(g).length;return !n?'':open?`<h3>${title} <small class="note">${n}</small></h3>${table(g)}`:`<details><summary>${title} (${n})</summary>${table(g)}</details>`};
  el.innerHTML=`<div class="panel sec" id="pbk"><h2>תשלומים מתוך דף הבנק</h2>
    <p class="note">המערכת מציעה למי שייכת כל הפקדה, לפי שם התלמיד או ההורה ולפי הסכום הפתוח. שום תשלום לא נרשם בלי לחיצה שלך, והפקדה שנרשמה לא תוצע שוב. ${org?'התנועות ושמות המשלמים כפי שהם בדף הבנק נשארים בדפדפן הזה. לשרת עולה רק התשלום, עם סימון של ההפקדה בלי התיאור שלה.':'הכול נשאר בדפדפן הזה.'}</p>
    <div class="fl">${accs.length?`<label class="f">חשבון ממסך הבנקים<select id="pba">${v.acc||v.file?'':'<option value="" selected>בחירת חשבון</option>'}${accs.map(a=>`<option value="${esc(a.id)}" ${!v.file&&a.id===v.acc?'selected':''}>${esc(a.name)}</option>`).join('')}${v.file?`<option value="" selected>${esc(v.file.name)}</option>`:''}</select></label>`:''}<label class="f">${accs.length?'או קובץ אחר מהבנק':'קובץ מהבנק, אקסל או CSV'}<input id="pbf" type="file" accept=".xlsx,.xls,.csv"></label><label class="f">מתאריך<input id="pbd" type="date" value="${esc(v.from)}"></label></div>
    ${accs.length||org?'':'<p class="note">דף בנק ששומרים ב<a href="#cash">מצב הבנקים ותחזית</a> יופיע כאן לבד, בלי לבחור קובץ בכל פעם.</p>'}
    <p id="pbm" role="status">${esc(v.msg||'')}</p>${v.undo?'<div class="row"><button class="btn g" type="button" id="pbu">ביטול הרישום האחרון</button></div>':''}
    ${!R?rows.length?'<p class="note">קודם מוסיפים תלמידים.</p>':'':!R.rows.length?'<div class="empty">אין הפקדות חדשות לרישום מהתאריך הזה.</div>':`${set.charges.length?'':'<p class="note">עוד אין חיובים, ולכן אי אפשר להשוות את הסכומים.</p>'}
      ${part('sure','נמצא תלמיד, והסכום מתאים',true)}${part('pick','צריך לבחור',true)}${part('have','כנראה כבר נרשמו ביד')}${part('none','לא נמצא תלמיד')}
      <datalist id="pbl">${set.kids.map(k=>`<option value="${esc(name(k))}">`).join('')}</datalist>
      <p class="note">התשלום מכסה קודם את החוב הישן ביותר. סכום אחד של חברת האשראי או של כמה שיקים יחד לא מתחלק כאן, ורושמים אותו לפי הפירוט.</p><p id="pbe" role="status"></p><div class="row"><button class="btn" type="button" id="pbs"></button></div>`}
    ${R&&R.back.length?`<h3>ייתכן שתשלום חזר</h3><ul class="vlist">${R.back.slice(0,20).map(r=>`<li>${dmy(r.date)}, ${money(r.ag)}, ${esc(r.text)}. תשלום באותו סכום רשום אצל: ${esc(r.who.slice(0,5).map(name).join(', '))}${r.who.length>5?' ועוד':''}.</li>`).join('')}</ul><p class="note">אם התשלום חזר, מוחקים אותו מהרשימה למטה, והחוב נפתח מחדש.</p>`:''}</div>`;
  const again=()=>{v.msg='';v.undo=null;panel(el,o)};
  if($('#pba'))$('#pba').onchange=e=>{v.file=null;v.acc=e.target.value;again()};
  $('#pbd').onchange=e=>{v.from=e.target.value;again()};
  $('#pbf').onchange=async e=>{const f=e.target.files[0];if(!f)return;$('#pbm').textContent='קורא את הקובץ…';
    try{const k=await BankBook.read(f,H,{ask:true});if(V!==v||!el.isConnected)return;v.file={name:f.name.slice(0,80),rows:k.rows};again()}
    catch(er){if($('#pbm'))$('#pbm').textContent=er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.'}};
  /* the button that was pressed is gone: the focus goes to what undoes it, or back to it after undoing */
  const land=()=>{const e=v.to&&$(v.to);v.to='';if(e){e.focus({preventScroll:true});e.scrollIntoView({block:'nearest'})}};
  /* Enter that is held down is one press. Otherwise writing and undoing would go round, and end by chance */
  ['#pbs','#pbu'].forEach(q=>{if($(q))$(q).onkeydown=e=>{if(e.repeat&&e.key==='Enter')e.preventDefault()}});
  if($('#pbu'))$('#pbu').onclick=()=>{const u=v.undo;set.pays=set.pays.filter(p=>!u.ids.includes(p.id));if(u.payers)set.payers=u.payers;else delete set.payers;v.undo=null;v.msg='הרישום בוטל.';v.to='#pbs';save()};
  if(!$('#pbs'))return land();
  const byName=new Map(set.kids.map(k=>[name(k),k.id])),chosen=()=>{const out=[],bad=[];el.querySelectorAll('[data-r]').forEach(s=>{const r=R.rows[+s.dataset.r];if(!s.value)return;
    if(s.value!=='other')return out.push({r,p:r.opts[+s.value]});const i=s.nextElementSibling,k=byName.get(i.value.trim());k?out.push({r,p:[[k,r.ag]]}):bad.push(i)});return{out,bad}};
  const count=()=>{const c=chosen(),n=c.out.length;$('#pbs').disabled=!n&&!c.bad.length;$('#pbs').textContent=n===1?`רישום הפקדה אחת, ${money(c.out[0].r.ag)}`:`רישום ${n} הפקדות, ${money(c.out.reduce((s,x)=>s+x.r.ag,0))}`};
  /* a division is written in full under the choice, because a closed list cuts it */
  const parts=s=>{const p=R.rows[+s.dataset.r].opts[+s.value];s.parentNode.querySelector('[data-s]').textContent=s.value&&p&&p.length>1?p.map(([k,a])=>`${by.get(k).name}: ${money(a)}`).join(', '):''};el.querySelectorAll('[data-r]').forEach(parts);
  el.querySelectorAll('[data-r]').forEach(s=>s.onchange=()=>{const i=s.nextElementSibling;i.hidden=s.value!=='other';if(!i.hidden)i.focus();parts(s);count()});
  el.querySelectorAll('[data-n]').forEach(i=>i.oninput=count);count();land();
  $('#pbs').onclick=()=>{const {out,bad}=chosen();if(bad.length){$('#pbe').textContent='יש הפקדה שנבחר לה „תלמיד אחר” בלי שם מהרשימה. בחרו שם, או „לא לרשום”.';bad[0].focus();return}
    const payers=set.payers&&set.payers.slice(),ids=record(set,out,uid,v.file?'':v.acc);v.undo={ids,payers};v.msg=out.length===1?'הפקדה אחת נרשמה.':`${out.length} הפקדות נרשמו.`;v.to='#pbu';save();toast('התשלומים נרשמו')};
}
window.MosditParentsBank=Object.freeze({fit,here,tokens,words,named,beyond,short,keyed,BANK,ABOUT,BACK,suggest,record,removed,forget,kept,key,payer,panel,reset(){V=null}});
})();
