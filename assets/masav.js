/* masav.js: builds and reads a MASAV credit file (קובץ זיכויים).
   Layout: MASAV's own specification, "מפרט טכני לביצוע תשלומים באמצעות מס״ב" (mifrat_zikuim.pdf on masav.co.il):
   records of 128 bytes + CR LF; K header, 1 per payment, 5 totals, then one record of nines.
   The specification says only "ASCII" about Hebrew, so the code page and letter order are options, and the defaults
   (CP862, letters stored right to left) are an ASSUMPTION. Until MASAV accepts a test file, the output is for trial only. */
(function(){
"use strict";
const LEN=128,ENC={cp862:['DOS 862 (ברירת מחדל)',0x80],old7:['7 סיביות (אותיות באנגלית גדולות בלבד)',0x60],win1255:['Windows 1255',0xE0]};
const fail=m=>Object.assign(new Error(m),{user:m});
const nine=(v,n,what)=>{const s=String(v??'').replace(/\s/g,'')||'0';if(!/^\d+$/.test(s))throw fail(what+': ספרות בלבד');const t=s.replace(/^0+(?=\d)/,'');if(t.length>n)throw fail(what+': עד '+n+' ספרות');return t.padStart(n,'0')};
/* quotes are dropped and other punctuation becomes a space */
const clean=s=>String(s??'').normalize('NFC').replace(/[\u0591-\u05BD\u05BF-\u05C7]/g,'').replace(/[,'"`´‘’“”״׳]/g,'').replace(/[^א-תA-Za-z0-9+#.: ]/g,' ').replace(/\s+/g,' ').trim();
/* the name as printed right to left: letters reversed, runs of digits and English kept readable */
const visual=s=>[...s].reverse().join('').replace(/[A-Za-z0-9]+(?:[.:+#][A-Za-z0-9]+)*/g,r=>[...r].reverse().join(''));
const field=(s,n,o,right)=>{let t=clean(s).slice(0,n).trim();if(o.enc==='old7')t=t.toUpperCase();return o.order==='logical'?(right?t.padStart(n):t.padEnd(n)):visual(t).padStart(n)};
const bytes=(s,enc)=>Uint8Array.from(s,c=>{const k=c.charCodeAt(0);if(k>=0x5D0&&k<=0x5EA)return k-0x5D0+ENC[enc][1];if(k>126)throw fail('תו שאי אפשר לכתוב בקובץ');return k});
const ymd=d=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(d||''))throw fail('חסר תאריך תשלום');return d.slice(2).replace(/-/g,'')};
const ym=d=>{if(!/^\d{4}-\d{2}$/.test(d||''))throw fail('חסרה תקופת תשלום');return d.slice(2).replace('-','')};

/* o: {inst, sender, name, payDate, created, from, to, enc, order, rows:[{bank,branch,account,id,name,agorot,ref}]}
   bank..account must already have passed MosditBanks.check. Returns {data:Uint8Array, count, total (agorot), lines}. */
function build(o){
  o=Object.assign({enc:'cp862',order:'visual'},o);if(!ENC[o.enc])throw fail('קידוד לא מוכר');
  if(!o.rows||!o.rows.length)throw fail('אין תשלומים לקובץ');
  const inst=nine(o.inst,8,'קוד מוסד/נושא'),sender=nine(o.sender,5,'מספר מוסד שולח');if(!+inst||!+sender)throw fail('חסרים קוד מוסד/נושא ומספר מוסד שולח ממס״ב');
  if(!clean(o.name))throw fail('חסר שם המוסד');
  const pay=ymd(o.payDate),from=ym(o.from),to=ym(o.to);if(from>to)throw fail('תקופת התשלום: ההתחלה אחרי הסוף');
  const tx=o.rows.map(r=>{if(!Number.isSafeInteger(r.agorot)||r.agorot<=0)throw fail('סכום חייב להיות גדול מאפס');
    if(!clean(r.name))throw fail('חסר שם מוטב');
    return '1'+inst+'00'+'0'.repeat(6)+nine(r.bank,2,'קוד בנק')+nine(r.branch,3,'סניף')+'0000'+nine(r.account,9,'מספר חשבון')+'0'+nine(r.id,9,'מספר מזהה')+field(r.name,16,o)+nine(r.agorot,13,'סכום')+nine(r.ref,20,'אסמכתה')+from+to+'000'+'006'+'0'.repeat(18)+'  '});
  /* order asked for by the specification: bank, branch, account type, account, reference */
  const key=s=>s.slice(17,35)+s.slice(74,94);tx.sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0);
  const total=o.rows.reduce((s,r)=>s+r.agorot,0);
  const lines=['K'+inst+'00'+pay+'0'+'001'+'0'+ymd(o.created)+sender+'0'.repeat(6)+field(o.name,30,o,true)+' '.repeat(56)+'KOT',...tx,
    '5'+inst+'00'+pay+'0'+'001'+nine(total,15,'סכום כולל')+'0'.repeat(15)+nine(tx.length,7,'מספר תנועות')+'0'.repeat(7)+' '.repeat(63),'9'.repeat(LEN)];
  if(lines.some(l=>l.length!==LEN))throw fail('שגיאה פנימית: אורך רשומה');
  const data=bytes(lines.map(l=>l+'\r\n').join(''),o.enc),back=read(data);
  if(back.errors.length||back.count!==tx.length||back.total!==total)throw fail('שגיאה פנימית: הקובץ לא עבר בדיקה חוזרת');
  return {data,count:tx.length,total,lines}}

/* Reads a file back and checks it on its own: lengths, order of records, totals. Names are not decoded. */
function read(data){const s=Array.from(data,b=>String.fromCharCode(b)).join(''),errors=[],rows=[];
  if(!s.endsWith('\r\n'))errors.push('חסר סוף שורה בסוף הקובץ');
  const L=s.split('\r\n');if(L[L.length-1]==='')L.pop();
  if(L.some(l=>l.length!==LEN))errors.push('יש רשומה שאורכה אינו 128 תווים');
  let sum=0,cnt=0,open=null,total=0,count=0,head=null,end=false;
  L.forEach((l,i)=>{const no='שורה '+(i+1)+': ';
    if(end)errors.push(no+'רשומה אחרי סוף הקובץ');
    else if(/^9+$/.test(l)){if(open)errors.push(no+'חסרה רשומת סיכום');end=true}
    else if(l[0]==='K'){if(open)errors.push(no+'כותרת לפני סיכום');if(l.slice(125)!=='KOT')errors.push(no+'סימן הכותרת חסר');open=l.slice(1,9);head={inst:open,payDate:l.slice(11,17),sender:l.slice(28,33)};sum=cnt=0}
    else if(l[0]==='1'){if(l.slice(1,9)!==open)errors.push(no+'קוד המוסד שונה מהכותרת');const a=l.slice(61,74);if(!/^\d{13}$/.test(a)||!+a)errors.push(no+'סכום לא תקין');sum+=+a;cnt++;rows.push({bank:l.slice(17,19),branch:l.slice(19,22),account:l.slice(26,35),id:l.slice(36,45),agorot:+a,ref:l.slice(74,94)})}
    else if(l[0]==='5'){if(l.slice(1,9)!==open)errors.push(no+'קוד המוסד שונה מהכותרת');if(+l.slice(21,36)!==sum)errors.push(no+'הסכום הכולל לא תואם לתנועות');if(+l.slice(51,58)!==cnt)errors.push(no+'מספר התנועות לא תואם');total+=sum;count+=cnt;open=null}
    else errors.push(no+'סוג רשומה לא מוכר')});
  if(!end)errors.push('חסרה רשומת התשיעיות בסוף');
  return {errors,rows,count,total,head}}
window.Masav={ENC,build,read,clean};
})();
