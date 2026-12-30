/* banks.js: format checks for an Israeli bank account.
   What is checked, and on what basis:
   - bank code: the Bank of Israel list of identification codes; the banks it supervises are marked `main`.
     https://www.boi.org.il/en/economic-roles/supervision-and-regulation/payment-systems-oversight/access-to-payment-systems/identification-codes
   - field lengths: MASAV credit file specification (branch 3 digits, account 9 digits).
   - IBAN: ISO 13616 / ISO 7064 (mod 97). An Israeli IBAN is IL + 2 check digits + bank 3 + branch 3 + account 13.
   - branch: the list of branches of the Bank of Israel, through MosditRegistry.branches(). Only a warning, never an error: the list does not
     have every branch that closed, and may be missing others.
   What is NOT checked: the per-bank account check digit (MASAV "חוקיות חשבון" document).
   Do not add per-bank rules from forums or other people's code: only from the official MASAV document. */
(function(){
"use strict";
const CODES={3:'בנק אש ישראל',4:'בנק יהב',9:'בנק הדואר',10:'בנק לאומי',11:'בנק דיסקונט',12:'בנק הפועלים',13:'בנק איגוד',14:'בנק אוצר החייל',17:'בנק מרכנתיל דיסקונט',18:'וואן זירו',20:'בנק מזרחי טפחות',22:'סיטיבנק',23:'HSBC',26:'יובנק',31:'הבנק הבינלאומי',34:'בנק ערבי ישראלי',39:'סטייט בנק אוף אינדיה',46:'בנק מסד',52:'בנק פועלי אגודת ישראל',54:'בנק ירושלים',68:'בנק מוניציפל'};
const MAIN=[3,4,9,10,11,12,17,18,20,31,46,54];
/* words that identify a bank when a file has its name and not its code */
const WORDS=[['מרכנתיל',17],['דיסקונט',11],['לאומי',10,'בינלאומי'],['בינלאומי',31],['פועלי אגודת',52],['פאגי',52],['הפועלים',12],['פועלים',12],['מזרחי',20],['טפחות',20],['יהב',4],['הדואר',9],['דואר',9],['מסד',46],['ירושלים',54],['וואן זירו',18],['אוצר החייל',14],['איגוד',13]];
const txt=v=>String(v??'').trim().replace(/\.0+$/,'');
const digits=v=>txt(v).replace(/[\s\-–\/.]/g,'');
/* "12", "012", "12 - הפועלים" or "בנק הפועלים" -> 12; NaN when not recognised */
function code(v){const s=txt(v);if(!s)return NaN;const m=s.match(/^\D{0,5}0*(\d{1,3})(?!\d)/);if(m)return +m[1];
  const w=WORDS.find(x=>s.includes(x[0])&&!(x[2]&&s.includes(x[2])));return w?w[1]:NaN}
function mod97(s){let r=0;for(const c of s){const n=/\d/.test(c)?c:String(c.charCodeAt(0)-55);for(const d of n)r=(r*10+ +d)%97}return r}
/* -> null when empty, {error} or {bank,branch,account} */
function iban(v){const s=String(v??'').replace(/[\s\-]/g,'').toUpperCase();if(!s)return null;
  if(!/^IL\d{21}$/.test(s))return {error:'IBAN ישראלי הוא IL ואחריו 21 ספרות'};
  if(mod97(s.slice(4)+s.slice(0,4))!==1)return {error:'IBAN שגוי: ספרות הביקורת לא מתאימות'};
  return {bank:String(+s.slice(4,7)),branch:String(+s.slice(7,10)),account:s.slice(10).replace(/^0+/,'')}}
/* Returns {errors, warns, bank, branch, account, name}. Values are padded as in a MASAV file. */
function check(a){const errors=[],warns=[],ib=iban(a.iban);let {bank,branch,account}=a;
  if(ib&&ib.error)errors.push(ib.error);
  else if(ib&&!txt(bank)&&!txt(branch)&&!txt(account)){bank=ib.bank;branch=ib.branch;account=ib.account}
  const b=code(bank),br=digits(branch),ac=digits(account),name=CODES[b]||'';
  if(!txt(bank))errors.push('חסר קוד בנק');else if(!name)errors.push('קוד בנק לא מוכר');
  else if(!MAIN.includes(b))warns.push('הבנק לא ברשימת הבנקים המפוקחים של בנק ישראל. ייתכן שמוזג לבנק אחר');
  if(!br)errors.push('חסר מספר סניף');else if(!/^0*\d{1,3}$/.test(br)||!+br)errors.push('מספר סניף: עד 3 ספרות, ולא אפס');
  if(!ac)errors.push('חסר מספר חשבון');else if(!/^0*\d{1,9}$/.test(ac)||!+ac)errors.push('מספר חשבון: ספרות בלבד, עד 9, ולא אפס');
  else{const n=ac.replace(/^0+/,'');if(n.length<4)warns.push('מספר חשבון קצר מהרגיל');if(b===10&&n.length>8)warns.push('בבנק לאומי מספר החשבון הוא עד 8 ספרות')}
  if(ib&&!ib.error&&!errors.length&&(+ib.bank!==b||+ib.branch!==+br||+ib.account!==+ac))warns.push('ה-IBAN לא תואם לבנק, לסניף או לחשבון');
  return {errors,warns,name,bank:name?String(b).padStart(2,'0'):'',branch:br?String(+br).padStart(3,'0'):'',account:ac?ac.replace(/^0+/,'').padStart(9,'0'):'',iban:!!ib&&!ib.error}}
/* The branch against the list. b: what check() returned, today: yyyy-mm-dd. Nothing is known (null) without the list or without a full number.
   -> {name, city, warn}; warn is '' for an open branch, and other:true means the list has no branch of this bank */
let list=null;
const places=()=>MosditRegistry.branches().then(x=>!!(list=x),()=>!!list);
function branch(b,today){if(!list||!b.bank||!+b.branch)return null;
  if(!list.banks.has(+b.bank))return {name:'',city:'',warn:'',other:true};
  const rows=list.at.get(+b.bank+'-'+ +b.branch),n=+b.branch;
  if(!rows)return {name:'',city:'',warn:`סניף ${n} לא נמצא ברשימת הסניפים של בנק ישראל. כדאי לבדוק שאין טעות הקלדה`};
  const gone=x=>x.closed&&x.closed<=today,x=rows.find(x=>!gone(x)&&!x.to)||rows.find(x=>!gone(x))||rows[0],to=x.to?` לסניף ${x.to}`:'';
  return {name:x.name,city:x.city,warn:gone(x)?`סניף ${n} נסגר ב-${x.closed.split('-').reverse().join('/')}${to?' ומוזג'+to:''}, לפי בנק ישראל. כדאי לבקש מהמוטב פרטים מעודכנים`:to?`סניף ${n} רשום בבנק ישראל כסניף שמוזג${to}. כדאי לבקש מהמוטב פרטים מעודכנים`:''}}
window.MosditBanks={CODES,MAIN,code,iban,check,branch,places};
})();
