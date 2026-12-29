/* payguard.js: rules against payment fraud, used by payments.js. Pure functions, nothing is kept or sent from here.
   - The bank account of a known payee changed: the change waits (card.chg) until someone records that it was verified
     by phone. Until then the payee's payments do not enter a MASAV file.
   - The same payment twice: same payee with the same reference, or the same amount in the same month.
   Basis: the UK National Crime Agency's advice to schools: confirm any change on a number that was already in use, and
   let another colleague authorise a high payment.
   https://www.nationalcrimeagency.gov.uk/publicationfiles/816-invoice-fraud-infosheet-education-sector/file */
(function(){
"use strict";
const SRC={card:'הטלפון שהיה בכרטיס לפני השינוי',old:'חשבונית או חוזה קודמים',site:'האתר הרשמי של הספק',known:'איש קשר שכבר עבדנו איתו'};
const MAXLOG=20,str=(v,n)=>String(v??'').slice(0,n);
const digits=v=>String(v??'').replace(/\D/g,'').replace(/^972/,'0');
const bankOf=s=>({bank:str(s.bank,40),branch:str(s.branch,10),account:str(s.account,20),iban:str(s.iban,40)});
/* the account as one comparable value, or '' when the details are not a valid account */
const acc=s=>{const c=MosditBanks.check(s);return c.errors.length?'':[c.bank,c.branch,c.account].join('-')};
const show=s=>{const c=MosditBanks.check(s);return `${c.name||'בנק '+s.bank}, סניף ${c.branch||s.branch}, חשבון ${c.account.replace(/^0+/,'')||s.account}`};
const idKey=s=>String(s.id||'').replace(/\D/g,'').replace(/^0+/,''),
  /* two spellings of one name are equal: quotes, hidden direction marks, vowel points, and any other sign in place of a space */
  nameKey=s=>String(s.name||'').normalize('NFKC').replace(/["'״׳”“’‘`\p{Cf}\p{M}]/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim().toLowerCase();
/* the same identity number, or the same name when one of the cards has no number */
const samePerson=(a,b)=>{const x=idKey(a),y=idKey(b);return x&&y?x===y:!!nameKey(a)&&nameKey(a)===nameKey(b)};
/* what an account is compared with: the last one that was not in doubt */
const trusted=s=>s.chg?s.chg.from:s;

/* Called when a card is saved or imported. s: the new card, old: the card it replaces, list: all the cards.
   Sets s.chg and s.log. Returns true when the change has to be verified. */
function track(s,old,list,at){
  s.log=(old&&old.log||[]).slice();delete s.chg;
  if(old&&digits(old.phone)!==digits(s.phone))s.log.push({t:'phone',at,from:old.phone||'',to:s.phone||''});
  const now=acc(s);let base=old&&acc(trusted(old))?trusted(old):null,other=!!(old&&old.chg&&old.chg.other),phone=old?(old.chg?old.chg.phone:old.phone):'';
  if(now&&!base){ // a new card: is it someone we already pay to another account?
    const same=list.filter(x=>x.key!==s.key&&samePerson(x,s)&&acc(trusted(x)));
    if(same.length&&!same.some(x=>acc(trusted(x))===now)){const x=same[same.length-1];base=trusted(x);other=true;phone=x.chg?x.chg.phone:x.phone}}
  if(now&&base&&acc(base)!==now)s.chg={at:old&&old.chg&&acc(old)===now?old.chg.at:at,from:bankOf(base),phone:str(phone,30),other};
  s.log=s.log.slice(-MAXLOG);return !!s.chg}

/* v: {src, phone, who, second, known}. Returns the problem as text, or '' when the change was recorded as verified. */
function verify(s,v,by,at){
  const phone=v.src==='card'?s.chg.phone:v.phone;
  if(!Object.hasOwn(SRC,v.src))return 'בחרו מאיפה לקחתם את מספר הטלפון.';
  if(!/^(0\d{8,9}|1[5-9]00\d{6})$/.test(digits(phone))&&!/^\*\d{4,5}$/.test(String(phone??'').trim()))return 'מספר הטלפון לא תקין.';
  if(!String(v.who||'').trim())return 'כתבו עם מי דיברתם.';
  if(!v.known)return 'סמנו שהמספר לא נלקח מההודעה על השינוי.';
  s.log=(s.log||[]).concat({t:'ok',at,from:s.chg.from,to:bankOf(s),src:v.src,phone:str(phone,30),who:str(v.who,60),second:str(v.second,60),by:str(by,60)}).slice(-MAXLOG);
  delete s.chg;return ''}
/* the change was not real: back to the account that was there before */
function undo(s,by,at){if(!s.chg||s.chg.other)return false;
  s.log=(s.log||[]).concat({t:'no',at,from:s.chg.from,to:bankOf(s),by:str(by,60)}).slice(-MAXLOG);Object.assign(s,s.chg.from);delete s.chg;return true}

/* a card that arrives from another place with its own history (the browser, or the shared cards of an institution).
   s holds phone, chg and log. It waits if it was already waiting there, or if this place pays the same person to another
   account and nobody has verified this one. */
function arrive(s,list,at){const g=load(s),held=track(s,null,list,at);s.log=g.log;
  if(g.chg)s.chg=g.chg;else if(held&&g.log.some(x=>x.t==='ok'&&acc(x.to)===acc(s)))delete s.chg;return !!s.chg}

const day=v=>String(v||'').split('-').reverse().join('/');
const line=x=>x.t==='phone'?!x.from?`${day(x.at)}: נוסף טלפון ${x.to}`:`${day(x.at)}: הטלפון הוחלף מ-${x.from} ל-${x.to||'ריק'}`
  :x.t==='no'?`${day(x.at)}: השינוי לא אושר, והפרטים הקודמים הוחזרו. החשבון שנדחה: ${show(x.to)}${x.by?'. רשם: '+x.by:''}`
  :`${day(x.at)}: החשבון הוחלף ואומת. לפני: ${show(x.from)}. אחרי: ${show(x.to)}. דיברו עם ${x.who}, טלפון ${x.phone} (${SRC[x.src]})${x.second?'. אישר גם: '+x.second:''}${x.by?'. רשם: '+x.by:''}`;

/* a file is input like any other: only known fields come in, as text */
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)?v:'';
function load(o){const out={phone:str(o.phone,30),log:[]};
  for(const x of (Array.isArray(o.log)?o.log:[]).slice(-MAXLOG)){if(!x||!date(x.at))continue;
    if(x.t==='phone')out.log.push({t:'phone',at:x.at,from:str(x.from,30),to:str(x.to,30)});
    else if(x.t==='no'||x.t==='ok'&&Object.hasOwn(SRC,x.src))out.log.push({t:x.t,at:x.at,from:bankOf(x.from||{}),to:bankOf(x.to||{}),by:str(x.by,60),...(x.t==='ok'?{src:x.src,phone:str(x.phone,30),who:str(x.who,60),second:str(x.second,60)}:{})})}
  const c=o.chg;if(c&&typeof c==='object')out.chg={at:date(c.at),from:bankOf(c.from||{}),phone:str(c.phone,30),other:!!c.other};
  return out}

/* payments that look like a second payment. rows: the payments to look at, all: every payment, sup: key -> card,
   agorot: text -> number. Returns {payment key: [text]}. Two cards of one identity number or one account are one payee. */
function twins(rows,all,cards,agorot){
  const rep={},root=k=>{while(rep[k]!==undefined&&rep[k]!==k)k=rep[k];return k},join=(a,b)=>{a=root(a);b=root(b);if(a!==b)rep[a]=b};
  for(const s of cards){const a=acc(s),i=idKey(s);if(i)join('s'+s.key,'i'+i);if(a)join('s'+s.key,'a'+a)}
  const by={},out={},ref=p=>String(p.ref||'').replace(/^0+/,''),of=p=>root('s'+p.sid);
  for(const p of all)if(p.on)(by[of(p)]=by[of(p)]||[]).push(p);
  for(const p of rows){if(!p.on)continue;const t=new Set(),a=agorot(p.amount);
    if(p.filed)t.add('כבר נכלל בקובץ שהופק ב-'+day(p.filed));
    for(const q of by[of(p)]||[]){if(q.key===p.key)continue;const mo=q.month.split('-').reverse().join('/');
      if(ref(p)&&ref(p)===ref(q))t.add(`אסמכתה ${p.ref} כבר מופיעה בתשלום אחר לאותו מוטב, בחודש ${mo}`);
      else if(q.month===p.month&&a&&a===agorot(q.amount)&&!(ref(p)&&ref(q)))t.add('תשלום נוסף באותו סכום לאותו מוטב בחודש הזה')}
    if(t.size)out[p.key]=[...t]}
  return out}
window.MosditPayGuard={SRC,acc,nameKey,show,track,arrive,verify,undo,line,load,twins};
})();
