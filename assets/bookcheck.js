/* bookcheck.js: what cannot be known from an Excel or CSV file is asked before anything in it is used, and is not guessed (M-223).
   A file that was saved by another program can have its data in the second sheet, hidden rows, merged cells, dates with the month
   before the day, or a formula that was never calculated. Such a file still opens, and the wrong figure looks like a right one.

   MosditBookCheck.one(sheets, {fits, name})  the rows of the sheet to bring in. fits(rows): the screen can read them; a sheet
                                              that is the only one that fits is taken without a question
   MosditBookCheck.each(sheets, {name})       the same questions, for a screen that reads all the sheets
   Both throw an error with .user (readers.js) when the user cancels, or when the file has to be saved again.
   A sheet carries, besides name and rows: merges, hide (a set of hidden rows), out (a hidden sheet), errs ([row, column, text])
   and dry (how many formulas have no result). See readers.js and xls.js. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fail=(c,m)=>window.MosditReaders.fail(c,m),full=r=>r.some(c=>String(c??'').trim()!=='');
const rowsOf=n=>n===1?'שורה אחת':n+' שורות';

/* one question at a time. L: [[value, title, note]] */
function ask(title,text,L,stop='ביטול הקליטה'){return new Promise((ok,no)=>{
  const d=document.createElement('dialog');d.className='sure';d.setAttribute('aria-labelledby','bk-t');d.setAttribute('aria-describedby','bk-d');
  d.innerHTML=`<h2 id="bk-t">${esc(title)}</h2><p id="bk-d">${esc(text)}</p><div class="bk">${L.map((x,i)=>`<button class="btn g" type="button" data-bk="${i}">${esc(x[1])}${x[2]?`<small>${esc(x[2])}</small>`:''}</button>`).join('')}<button class="link" type="button">${stop}</button></div>`;
  let over=false;const end=i=>{if(over)return;over=true;d.close();d.remove();i==null?no(fail('cancel','הקליטה בוטלה. שום דבר מהקובץ לא נכנס.')):ok(L[i][0])};
  d.querySelectorAll('[data-bk]').forEach(b=>b.onclick=()=>end(+b.dataset.bk));d.querySelector('.link').onclick=()=>end(null);
  d.oncancel=e=>{e.preventDefault();end(null)};d.onclose=()=>end(null);
  document.querySelector('#main').append(d);d.showModal();d.querySelector('button').focus()})}

/* before a file takes the place of what was typed or kept here. True to go on, false when the user cancelled */
const replace=(title,text,yes='להחליף',stop)=>ask(title,text,[[true,yes]],stop).catch(e=>{if(e&&e.user)return false;throw e});

/* ---------- the order of day and month in dates that are text ---------- */
const DATE=/^\s*(\d{1,2})([\/.\-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/;
const turn=v=>{const m=DATE.exec(v);return m?m[3]+m[2]+m[1]+m[2]+m[4]+v.slice(m[0].length):v};
/* the columns whose dates may have the month first. Sure: a second number above 12. Likely: the second number is always 1 while
   the first changes, which is how the first day of every month looks */
function american(rows){const C=[];
  rows.forEach(r=>r.forEach((v,i)=>{const m=typeof v==='string'&&v.length<40&&DATE.exec(v);if(!m)return;const a=+m[1],b=+m[3],c=C[i]=C[i]||{day:0,month:0,first:new Set(),ones:true,both:'',sure:''};
    if(a>12&&b<=12)c.day++;else if(b>12&&a<=12){c.month++;c.sure=c.sure||v.trim()}else if(a!==b&&a<=12&&b<=12)c.both=c.both||v.trim();
    c.first.add(a);if(b!==1)c.ones=false}));
  const ask=C.some(c=>c&&(c.month||!c.day&&c.ones&&c.first.size>1));
  return ask?{cols:C.flatMap((c,i)=>c&&(c.month||!c.day)?[i]:[]),both:(C.find(c=>c&&c.both&&(c.month||!c.day))||{}).both||'',sure:(C.find(c=>c&&c.sure)||{}).sure||''}:null}
const MONTHS=['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
const say=(d,m)=>`${+d} ב${MONTHS[m-1]}`;
const flip=(rows,cols)=>rows.map(r=>r.map((v,i)=>typeof v==='string'&&cols.includes(i)?turn(v):v));

/* ---------- one sheet ---------- */
async function clear(s,where){
  if(s.dry)throw fail('dry',`${where}יש ${s.dry===1?'תא אחד עם נוסחה':s.dry+' תאים עם נוסחה'} שהתוצאה שלה לא שמורה בקובץ, ולכן הסכום חסר. פתחו את הקובץ באקסל, שמרו אותו ונסו שוב.`);
  let rows=s.rows;
  /* the text of the fault stays in the cell, so that the screen says that the value is wrong and does not take it as empty */
  (s.errs||[]).forEach(([r,i,t])=>{r[i]=t});
  /* a merged cell belongs to all its rows, and the file has it only in the first one. A number may be a total of them all */
  const g=s.merges;if(g&&g.n===rows.length){const L=g.list.filter(m=>m[2]>m[0]&&String(rows[m[0]][m[1]]??'').trim()!==''),num=m=>/^[-(]?[\d.,]+[-)]?$/.test(String(rows[m[0]][m[1]]).trim()),N=L.filter(num);
    let all=true;if(N.length){const [a,c,b]=N[0];all=await ask('תא אחד על פני כמה שורות',`${where}הערך ${rows[a][c]} כתוב בתא ממוזג, על פני ${rowsOf(b-a+1)}.`,[[true,'הערך שייך לכל שורה','למשל כיתה או תאריך'],[false,'הערך כתוב פעם אחת לכולן','למשל סכום משותף. בשאר השורות הוא יישאר ריק']])}
    if(L.length){const hid=s.hide,copy=rows.map(r=>r.slice());let left=2e5;
      for(const m of L)if(all||!num(m))for(let y=m[0]+1;y<=m[2]&&left-->0;y++){const r=copy[y];while(r.length<=m[1])r.push('');if(String(r[m[1]]??'').trim()==='')r[m[1]]=rows[m[0]][m[1]]}
      if(hid)s.hide=new Set(copy.filter((r,i)=>hid.has(rows[i])));rows=copy}}
  const H=s.hide?rows.filter(r=>s.hide.has(r)&&full(r)):[];
  if(H.length&&H.length<rows.length&&!await ask('שורות מוסתרות בקובץ',`${where}יש ${H.length===1?'שורה מוסתרת אחת':H.length+' שורות מוסתרות'}, שלא רואים כשפותחים אותו. הראשונה: ${H[0].map(c=>String(c??'').trim()).filter(Boolean).slice(0,4).join(', ').slice(0,80)}.`,
    [[false,'לדלג על השורות המוסתרות'],[true,'לקלוט גם אותן']]))rows=rows.filter(r=>!s.hide.has(r));
  const A=american(rows);if(A){const x=A.both||A.sure,m=DATE.exec(x),both=!!A.both;
    if(await ask('באיזה סדר כתובים התאריכים?',`${where}${A.sure?`יש תאריכים שבהם החודש כתוב לפני היום, למשל ${A.sure}.`:'לא ברור אם היום או החודש כתוב קודם.'}${both?` איך לקרוא את ${x}?`:''}`,
      both?[[false,say(m[1],m[3]),'היום ואז החודש'],[true,say(m[3],m[1]),'החודש ואז היום']]:[[true,'החודש ואז היום',`${x} הוא ${say(m[3],m[1])}`],[false,'היום ואז החודש','תאריך שלא מתאים יסומן כלא ברור']]))rows=flip(rows,A.cols)}
  return rows}

/* ---------- the file ---------- */
async function one(sheets,{fits}={}){
  const some=sheets.filter(s=>s.rows.some(full)),seen=some.filter(s=>!s.out),L=seen.length?seen:some;if(!L.length)return sheets[0]?sheets[0].rows:[];
  const can=r=>{try{return !!fits(r)}catch(e){return !!(e&&(e.user||e.code))}},ok=s=>{if(can(s.rows))return true;const A=american(s.rows);return !!A&&can(flip(s.rows,A.cols))};
  const F=fits&&L.length>1?L.filter(ok):[],C=F.length?F:L;
  const s=C.length>1?await ask('בקובץ יש כמה גיליונות','איזה גיליון לקלוט? כדי לקלוט גם גיליון אחר, מעלים את הקובץ שוב.',C.slice(0,30).map((x,i)=>[x,x.name||'גיליון '+(i+1),rowsOf(x.rows.filter(full).length)])):C[0];
  return clear(s,'')}
async function each(sheets){const out=[],L=sheets.filter(s=>s.rows.some(full)),many=L.length>1;
  for(const s of L)out.push({name:s.name,rows:await clear(s,many&&s.name?`בגיליון „${s.name}”: `:'')});return out}
window.MosditBookCheck=Object.freeze({one,each,american,ask,replace});
})();
