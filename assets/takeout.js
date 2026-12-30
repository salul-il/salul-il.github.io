/* takeout.js: one "export" button in every calculator, model and working screen (M-234): Word, Excel, PDF, print, or a page
   that opens in any browser. The file holds what the screen shows at that moment: what was typed, the results and the tables.
   A new screen of the menu gets the button by itself, and nothing has to be written for it.
   Everything goes out through MosditExport, so the permission, the record in the log and the mark are the same as in any file.
   Not in a file: identity numbers and bank details, which the site gives only in a file with a password (see secret). */
(function(){
"use strict";
/* strength, audit: not before the filing of 31/12/2026 */
const OFF=['strength','audit'];
/* a screen that prepares its own page, Excel file or Word file for the same thing: that one is used while its button is on the screen */
const SAME={fees:'parents',banks:'cash',absences:'absence',forecasts:'scenarios',team:'people',schedule:'timetable'};
const OWN={absence:{print:'#pr',xlsx:'#x1'},funds:{print:'#fp',xlsx:'#fx,#yx'},monthly:{print:'#mpr',xlsx:'#mcs'},people:{print:'#nr',docx:'#nw'},expenses:{print:'#kp'},upkeep:{print:'#kp'},
  scenarios:{print:'#sp'},timetable:{print:'#wp,#gp'},myschedule:{print:'#mp'},parents:{xlsx:'#sx'},banktrial:{print:'#bt-p',xlsx:'#bt-x'}};
const KINDS=[['docx','Word'],['xlsx','אקסל'],['pdf','PDF'],['print','הדפסה'],['html','דף HTML']];
const E=()=>window.MosditExport,squash=s=>String(s??'').replace(/\s+/g,' ').trim();

/* ---------- what stays out ---------- */
/* on the screens of payments a long number inside a sentence, such as a bank account that was changed, is covered too */
const MONEY=['payments','payees','transfers'],cover=(s,name)=>/סכום|₪/.test(name)?s:s.replace(/[₪\d.,\/-]*\d[₪\d.,\/-]*/g,x=>/₪|,|^\d{1,2}[./]\d{1,2}[./]\d{4}$/.test(x)||!/\d{5}/.test(x)?x:'•••').replace(/(בנק|סניף|חשבון|קוד):?\s*\d+/g,'$1 •••').replace(/\bIL•••|\bIL\d[\d ]+/g,'•••');
/* HIDE: actions, explanations and the list of saved calculations, as on paper (style.css, @media print) */
const ID=/^(מזהה|מספר מזהה|מס[׳']? מזהה|(מספר |מס[׳'] )?(ה?זהות|ת[״"]?ז|דרכון)|ח[״"]?פ|IBAN)(?![א-ת])/,BANK=/^(בנק|סניף|חשבון|(מספר|מס[׳']) (ה?סניף|ה?חשבון)|קוד (ה?בנק|מוסד))(?![א-ת])/;
const PAY=['payments','payees','transfers','people','team'];
/* private details of pupils and workers: they stay on the screen, or go in the file with a password */
const PEOPLE=['students','pupils','people','team'],HOME=/^(לידה|תאריך (ה?לידה)|טלפון|מייל|רחוב|יישוב|מיקוד|כתובת)(?![א-ת])/;
const secret=(id,name)=>id!=='ids'&&(ID.test(name)||PAY.includes(id)&&BANK.test(name)||PEOPLE.includes(id)&&HOME.test(name));
/* an identity number inside a sentence, such as a letter: after its name, or 9 digits with a right check digit (not of an association or a company) */
const noId=s=>s.replace(/((?:זהות|ת[״"]ז|דרכון|\bID(?: number| no\.?)?|\bpassport(?: number| no\.?)?)[:\s]*)[\dA-Z]*\d{4,}/gi,'$1•••').replace(/(?<!\d)\d{9}(?!\d)/g,x=>/^5[0-9]/.test(x)||!MosditValidate.check('id',x).ok?x:'•••');
const HIDE='script,style,svg,canvas,iframe,.vh,.noprint,.tout,.info-head,.trail,.tbar,.bar,.demorow,[hidden],[type=hidden],[type=file],[type=password],input[type=submit],input[type=button],button.x,.btn:not(.pkb),.sec:has(>#hist),button.link:not([data-fo],[data-sv],[data-go],[data-ko],[data-attn],[data-net],[data-rd])';
/* a Safari from before 2024 has no checkVisibility */
const seen=e=>e.checkVisibility?e.checkVisibility():getComputedStyle(e).display!=='none'&&!(e.parentElement&&e.parentElement.matches('details:not([open])')&&e.tagName!=='SUMMARY'),shown=e=>!e.matches(HIDE)&&seen(e);
const CTRL='input,select,textarea',BLOCK='h1,h2,h3,h4,table,dl,p,ul,ol,li,div,section,form,fieldset,label,details,article,'+CTRL;

/* ---------- from the screen to a list of blocks ---------- */
const value=e=>e.tagName==='SELECT'?[...e.selectedOptions].filter(o=>o.value!=='').map(o=>o.textContent).join(', '):e.type==='checkbox'||e.type==='radio'?e.checked?'כן':'לא':e.type==='date'&&/^\d{4}-\d\d-\d\d$/.test(e.value)?e.value.split('-').reverse().join('/'):e.getAttribute('type')==='month'&&/^\d{4}-\d\d$/.test(e.value)?e.value.split('-').reverse().join('/'):e.value;
function text(n,noCtrl){if(n.nodeType===3)return n.data;if(n.nodeType!==1)return '';
  if(n.tagName==='BR')return ' ';if(!shown(n))return '';if(n.matches(CTRL))return noCtrl?'':' '+value(n)+' ';if(n.tagName==='OPTION')return '';
  const s=[...n.childNodes].map(c=>text(c,noCtrl)).join('');return /^(inline|contents)$/.test(getComputedStyle(n).display)?s:` ${s} `}
/* a table as rows of the same length. A column of buttons, and a column with details that stay out, are left out */
function table(t,id){
  const G=[],head=[];let r=0;
  for(const tr of t.rows){if(!shown(tr))continue;const row=G[r]=G[r]||[];let c=0;
    for(const td of tr.cells){while(row[c]!==undefined)c++;const s=squash(text(td)),w=Math.min(td.colSpan||1,60),h=Math.min(td.rowSpan||1,400);
      for(let i=0;i<h;i++)for(let j=0;j<w;j++){const q=G[r+i]=G[r+i]||[];q[c+j]=i||j?'':s}c+=w}
    if(tr.parentNode.tagName==='THEAD'||!r&&[...tr.cells].every(x=>x.tagName==='TH'))head.push(r);r++}
  G.length=r;const n=Math.max(0,...G.map(x=>x.length));if(!r||!n)return null;
  /* more than one row of headings becomes one */
  const top=Array.from({length:n},(_,c)=>squash([...new Set(head.map(i=>G[i][c]||''))].join(' '))),body=G.filter((_,i)=>!head.includes(i));
  const keep=top.map((h,c)=>!secret(id,h)&&(h!==''||body.some(x=>x[c]))&&!(h===''&&body.every(x=>/^(כן|לא|)$/.test(x[c]||''))));
  const cut=x=>keep.flatMap((k,c)=>k?[x[c]||'']:[]),out={head:cut(top),rows:body.map(cut).filter(x=>x.some(Boolean))};
  return out.head.length&&out.rows.length?out:null}
function collect(m,id){
  const B=[];let buf='';
  const flush=()=>{const s=squash(buf);buf='';if(s)B.push({p:s})};
  /* fields that follow one another are one table */
  const pair=(k,v)=>{k=squash(k).replace(/[:：]$/,'');v=squash(v);if(!v||secret(id,k))return;const l=B[B.length-1];l&&l.pairs?l.rows.push([k,v]):B.push({pairs:true,head:['נתון','ערך'],rows:[[k,v]]})};
  const field=(c,l)=>{if(c.dataset.check&&/^(any|person|id)$/.test(c.dataset.check)&&id!=='ids')return;if(c.type==='radio'&&!c.checked)return;
    const name=l?squash([...l.childNodes].map(n=>text(n,true)).join(' ')):'';pair(name||c.getAttribute('aria-label')||c.placeholder||'',value(c))};
  const walk=e=>{for(const n of e.childNodes){
    if(n.nodeType===3){buf+=n.data;continue}if(n.nodeType!==1||!shown(n))continue;const T=n.tagName;
    if(T==='H1'){flush();continue}
    if(/^H[2-6]$/.test(T)||T==='SUMMARY'||T==='LEGEND'){flush();const s=squash(text(n));if(s)B.push({h:s});continue}
    if(T==='TABLE'){flush();const t=table(n,id);if(t)B.push(t);continue}
    if(T==='DL'){flush();let k='';for(const x of n.querySelectorAll('dt,dd'))if(shown(x)){if(x.tagName==='DT')k=text(x);else pair(k,text(x))}continue}
    if(T==='LABEL'){flush();const c=n.querySelector(CTRL);if(c&&shown(c))field(c,n);else if(!c)walk(n);continue}
    if(n.matches(CTRL)){flush();field(n,n.id&&m.querySelector(`label[for="${CSS.escape(n.id)}"]`));continue}
    if(n.classList.contains('seg')){flush();const b=n.querySelector('[aria-pressed=true]');if(b){const s=squash(text(b));if(n.classList.contains('btabs'))B.push({h:s});else pair(n.getAttribute('aria-label')||'בחירה',s)}continue}
    if(n.classList.contains('lab')&&n.nextElementSibling&&n.nextElementSibling.classList.contains('big')){flush();pair(text(n),text(n.nextElementSibling));continue}
    if(n.classList.contains('big')&&n.previousElementSibling&&n.previousElementSibling.classList.contains('lab'))continue;
    if(T==='LI'&&!n.querySelector('table,dl,'+CTRL)){flush();const s=squash(text(n));if(s)B.push({p:'• '+s,li:!!n.closest('.hist')});continue}
    if(n.querySelector(BLOCK)){flush();walk(n);flush();continue}
    if(/^(inline|contents)/.test(getComputedStyle(n).display))buf+=text(n)+' ';else{flush();buf=text(n);flush()}}};
  walk(m);flush();
  /* the line under the title explains the screen and is not part of the data; a heading with nothing under it is left out */
  const lead=m.querySelector('.lead'),L=lead?squash(text(lead)):'';
  if(id!=='ids')for(const b of B){for(const k of ['p','h'])if(b[k])b[k]=noId(b[k]);if(b.rows)b.rows=b.rows.map(x=>x.map(noId))}
  if(MONEY.includes(id))for(const b of B){for(const k of ['p','h'])if(b[k])b[k]=cover(b[k],'');
    if(b.rows)b.rows=b.rows.map(x=>x.map((c,i)=>b.pairs?i?cover(c,x[0]):c:cover(c,b.head[i])))}
  return B.filter(b=>!b.p||b.p!==L).filter((b,i,A)=>!b.h||A[i+1]&&!A[i+1].h)}

/* ---------- from the blocks to a file ---------- */
/* a minus in front of a number would go to its other side in a Hebrew sentence. A mark that is not seen keeps it in place */
const heb=/[א-ת]/,minus=s=>s.replace(/(^|[\s(])(?=[-−][₪\d])/g,'$1\u200e'),side=s=>s&&/\d/.test(s)?heb.test(s)?minus(s):'\u200e'+s:s;
const sided=B=>B.map(b=>b.rows?{...b,head:b.head.map(side),rows:b.rows.map(r=>r.map(side))}:b.h?{...b,h:side(b.h)}:{...b,p:side(b.p)});
/* an amount as a number, so that Excel can add it up. A year, a phone, a code or a number with zeros in front stays as it is written.
   The name of the column tells a code (מספר חשבונית) from a count (מספר תלמידים) and from an amount */
const COUNT=/₪|סכום|(מספר|מס[׳']) ה?(?!זהות)[א-ת]+(ים|ות)(?![א-ת])/,CODE=/מספר|מס[׳']|קוד(?![א-ת])|סמל|טלפון/;
function cell(s,head){const x=s.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,''),n=E().signed(x);
  if(!/^-?\d+(\.\d+)?$/.test(n)||!E().thousands(x)||/^-?0\d/.test(n))return heb.test(x)?minus(x):x;
  if(/[₪,.]/.test(x)||n[0]==='-'||COUNT.test(head||''))return +n;
  return n.length>6||/^(19|20)\d\d$/.test(n)||CODE.test(head||'')?x:+n}
/* everything that is not a table on the first sheet, and each table on a sheet of its own */
function sheets(name,B){const first=[[name,'']],T=[];let h='';
  for(const b of B){if(b.h){h=b.h;first.push([b.h,''])}else if(b.p)first.push([minus(b.p),'']);else if(b.pairs)b.rows.forEach(r=>first.push([r[0],cell(r[1],r[0])]));
    else T.push({name:h||name,rows:[b.head,...b.rows.map(r=>r.map((s,c)=>cell(s,b.head[c])))]})}
  /* a heading that only names a table is already the name of its sheet */
  const rest=first.filter((r,i)=>!i||!B.some((b,j)=>b.h===r[0]&&B[j+1]&&B[j+1].head&&!B[j+1].pairs));
  return rest.length>1||!T.length?[{name:'סיכום',rows:rest},...T]:T}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* a page that stands alone: no code in it, and nothing that it loads */
const page=(name,B,line,code)=>`<!DOCTYPE html>
<html lang="he" dir="rtl"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(name)}</title>
<style>body{font:16px/1.5 Arial,sans-serif;color:#0f2540;background:#fff;max-width:1100px;margin:0 auto;padding:24px 16px}h1{font-size:26px;margin:0 0 16px}h2{font-size:19px;margin:24px 0 8px}p{margin:6px 0;overflow-wrap:anywhere}.t{overflow-x:auto;margin:8px 0 16px}table{border-collapse:collapse;min-width:min(420px,100%)}th,td{border:1px solid #8a94a3;padding:6px 10px;text-align:right;vertical-align:top}th{background:#edeff2}footer{margin-top:32px;padding-top:10px;border-top:1px solid #8a94a3;font-size:13px;color:#44505f}@media print{body{padding:0;font-size:12px}tr{break-inside:avoid}.t{overflow:visible}}</style></head>
<body><h1>${esc(name)}</h1>
${B.map(b=>b.h?`<h2>${esc(b.h)}</h2>`:b.p?`<p>${esc(minus(b.p))}</p>`:`<div class="t"><table><thead><tr>${b.head.map(x=>`<th scope="col">${esc(x)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r=>`<tr>${r.map(x=>`<td>${/\d/.test(x)&&!heb.test(x)?`<bdi dir="ltr">${esc(x)}</bdi>`:esc(minus(x))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('\n')}
<footer>${esc(line)}${code}</footer></body></html>`;

/* ---------- the button ---------- */
const own=(m,id,k)=>{const q=(OWN[SAME[id]||id]||{})[k],b=q&&[...m.querySelectorAll(q)].find(x=>x.matches('button')&&!x.disabled&&seen(x));return b||null};
async function go(m,t,k){
  const id=t.id,mine=own(m,id,k==='pdf'?'print':k);
  if(k==='pdf')MosditAuth.toast('בחלון ההדפסה בוחרים „שמירה כ-PDF”');
  if(mine)return mine.click();
  const h=m.querySelector('h1'),what=t.custom?'נושא אישי':t.name;let B;
  E().whole(true);try{B=collect(m,id)}finally{E().whole(false)}
  if(!B.some(b=>b.rows))return MosditAuth.toast('אין עדיין מה לייצא במסך הזה');
  const count=B.reduce((n,b)=>n+(b.rows&&!b.pairs?b.rows.length:b.li?1:0),0);
  if(k==='pdf'||k==='print')return E().print(what,count);
  const title=squash(h&&h.textContent)||what,day=new Date().toLocaleDateString('he-IL').replace(/\./g,'-'),name=`${title} ${day}`.replace(/[\\/:*?"<>|]/g,' ')+'.'+k,o={what:`${what}, ${KINDS.find(x=>x[0]===k)[1]}`,name,count};
  if(k==='xlsx')o.sheets=sheets(title,B);
  else if(k==='docx')o.body=(line,code)=>MosditNotice.docx([{title},...sided(B),{c:line+code}],B.some(b=>b.head&&b.head.length>6));
  else{o.type='text/html;charset=utf-8';o.body=(line,code)=>page(title,B,line,code)}
  /* cut by the server */
  const cut=B.some(b=>/(^|[.:] )מוצג(ים|ות) [\d,]+ /.test(b.p||''));
  if(await E().file(o))MosditAuth.toast('הקובץ ירד'+(cut?'. יש בו רק השורות שמוצגות במסך, לא כל הרשימה':''))}
let eye=null;
function watch(m,t){if(eye)eye.disconnect();eye=null;if(!t||OFF.includes(t.id))return;
  const box=document.createElement('div');box.className='tout noprint';
  box.innerHTML=`<button class="btn g" type="button" aria-expanded="false" aria-controls="tout-list">ייצוא</button><div id="tout-list" role="group" aria-label="ייצוא המסך" hidden>${KINDS.map(([k,n])=>`<button class="btn g" type="button" data-out="${k}">${n}</button>`).join('')}<p class="note">הקובץ מכיל את מה שמוצג במסך עכשיו, ורשימה ארוכה יוצאת כולה.${t.id==='ids'?'':' מספרי זהות ופרטי בנק לא נכנסים לקובץ.'}</p></div>`;
  const [b,list]=box.children,open=v=>{list.hidden=!v;b.setAttribute('aria-expanded',v)};
  b.onclick=()=>open(list.hidden);
  box.onkeydown=e=>{if(e.key==='Escape'&&!list.hidden){e.stopPropagation();open(false);b.focus()}};
  box.addEventListener('focusout',e=>{if(e.relatedTarget&&!box.contains(e.relatedTarget))open(false)});
  list.onclick=async e=>{const x=e.target.closest('[data-out]');if(!x||x.disabled)return;open(false);b.focus();x.disabled=true;try{await go(m,t,x.dataset.out)}finally{x.disabled=false}};
  /* a screen that draws itself again, or a part that has no title, gets the button when there is a title to stand by */
  const put=()=>{const h=m.querySelector('h1');if(h&&h.previousElementSibling!==box)h.before(box)};
  eye=new MutationObserver(put);eye.observe(m,{childList:true});put()}
document.addEventListener('pointerdown',e=>{const l=document.querySelector('#tout-list:not([hidden])');if(l&&!l.parentNode.contains(e.target)){l.hidden=true;l.previousElementSibling.setAttribute('aria-expanded','false')}});
window.MosditTakeout=Object.freeze({watch,collect,sheets,page,KINDS});
})();
