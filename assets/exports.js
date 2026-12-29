/* exports.js: every file that leaves the site goes through here (M-033, M-034).
   - The server gives each export a number and records who, when and what in audit_log (supabase/export-control.sql).
   - A file for people (table) is an Excel file (sheet.js). It gets a visible last line, and the number again, hidden after
     the headings. A CSV (o.csv) hides it in a second way too.
   - A file for another system (body) is recorded, and never changed.
   - A printed page carries the name and time across it.
   - An admin may switch off download, copy or print for a user.
   What this cannot do: stop a photo of the screen, or someone who works around the site in the browser. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toast=t=>MosditAuth.toast(t);
const when=d=>new Date(d).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'});
const me=()=>{const p=window.MosditAuth&&MosditAuth.profile()||{};return p.full_name||(document.querySelector('#whoName')||{}).textContent||'משתמש'};
const line=k=>`הופק ממוסדית · ${me()} · ${when(k.at)}${k.code?' · קובץ מספר '+k.code:''}${MosditDemo.mark}`;

/* ---------- the number as bits: 40 bits of the number and 8 bits that check it ---------- */
const ABC='0123456789ABCDEFGHJKMNPQRSTVWXYZ',CODE=/^[0-9A-HJKMNP-TV-Z]{8}$/,LEN=48;
const sum=b=>{let c=0x5a;for(let i=0;i<40;i++){const x=(c>>7&1)^+b[i];c=c<<1&255;if(x)c^=0x1d}return c.toString(2).padStart(8,'0')};
const toBits=code=>{const b=[...code].map(c=>ABC.indexOf(c).toString(2).padStart(5,'0')).join('');return b+sum(b)};
const fromBits=s=>{const b=s.slice(0,40);return sum(b)===s.slice(40,LEN)?b.match(/.{5}/g).map(x=>ABC[parseInt(x,2)]).join(''):''};
/* Way 1: characters without width, after a heading. Stays when the file is saved again in Excel. */
const ZW=['\u200c','\u200d'],zw=code=>toBits(code).replace(/./g,x=>ZW[x]);
/* A file that comes back in: without the hidden characters in the headings and without the visible line */
const strip=rows=>{const out=rows.filter(r=>!String(r[0]??'').startsWith('הופק ממוסדית · ')).map((r,i)=>i?r:r.map(c=>typeof c==='string'?bare(c):c));
  if(out.length<rows.length)while(out.length&&out[out.length-1].every(c=>c===''||c==null))out.pop();return out};
/* An amount from a cell or a field as plain text with its sign in front: (500), 500-, −500 and hidden direction marks.
   Text of a PDF may hold the brackets reversed.
   A dash alone is an empty cell.
   Every reader of amounts starts here, and then decides what to do with text that is not a number */
const signed=v=>{const s=String(v??'').replace(/[₪,\s\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[−–—]/g,'-');
  return s==='-'?'':s.replace(/^[()]-?([\d.]+)-?[()]$/,'-$1').replace(/^([\d.]+)-$/,'-$1')};
/* false: a comma that does not stand before thousands, as in 1234,50 or 1,5. Without the comma it would be read as 100 times the amount */
const thousands=v=>!/\d,(?!\d{3}(?!\d))/.test(String(v??'').replace(/\s/g,''));
/* true: a number with a comma that does not stand before thousands, as 1234,50 or 6,5 or 0,500 */
const comma=v=>{const s=String(v??'').replace(/[₪%\s\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'');return s.includes(',')&&!/^[()+\-−–—]*[1-9]\d{0,2}(,\d{3})+(\.\d*)?[()\-−–—]*$/.test(s)};
/* What a person typed, as signed(). Agorot are typed with a point only (decided 28.12.2026): 1234,50 is not a number here, and validate.js says so
   next to the field. It is never changed to 1234.50, and never read as 123450 */
const typed=v=>comma(v)?'NaN':signed(v);

/* true: a whole amount whose agorot come after a comma, as 1234,50 or (1.234,50). A list such as 1,2 is not one */
const point=v=>!thousands(v)&&/^[()]?-?\d[\d.,]*,\d\d-?[()]?$/.test(signed(String(v??'').replace(/,/g,'~')).replace(/~/g,','));
/* the one sentence for a file that has such amounts. n: how many */
const pointNote=n=>`סכומים שכתובים עם פסיק במקום נקודה, כמו 1234,50, ולא נקלטו: ${n}. תקנו אותם בקובץ, כמו 1234.50, והעלו אותו שוב.`;
const bare=s=>String(s??'').replace(/[\u200c\u200d]/g,'');
/* Way 2: which cells are written inside quotes. The values are the same either way, and any part of the file will do.
   The bits go round and round; before each round comes START, which tells where a round begins. */
const START='11111110',must=s=>/[",\r\n]/.test(s);
const quote=s=>'"'+s.replace(/"/g,'""')+'"';
/* Excel runs a cell that starts with = + - @ as a formula, so such text gets an apostrophe. Plain numbers do not. */
const safe=v=>{const s=String(v??'');return /^[=+\-@\t\r]/.test(s)&&!/^[+-]?[\d.,]+%?$/.test(s)?"'"+s:s};

/* rows: the first row holds the headings. The visible line comes last, so the headings stay first for whoever reads the file. */
function csv(rows,k){
  const ring=k.code?START+toBits(k.code):'';let n=0;
  const out=rows.map((r,i)=>{const w=r.map(safe);if(!i&&k.code&&w.length)w[w.length-1]+=zw(k.code);
    return w.map(s=>must(s)||i&&ring&&ring[n++%ring.length]==='1'?quote(s):s).join(',')});
  const l=safe(line(k))+(k.code?zw(k.code):'');
  return '\uFEFF'+out.concat('',must(l)?quote(l):l).join('\r\n')+'\r\n'}

/* the same rows as an Excel file. The hidden number follows the first heading, the last one and the visible line. */
function page(rows,k,o={}){
  const z=k.code?zw(k.code):'',h=rows[0],top=h.map((c,i)=>i&&i<h.length-1?c:String(c??'')+z);
  return{rows:[top,...rows.slice(1)],name:o.name,text:o.text,note:o.form?'':line(k)+z}}
const book=(rows,k,o)=>MosditSheet.pages([page(rows,k,o)]);

/* ---------- from a file back to the number ---------- */
/* every cell of a CSV text, and whether it was written in quotes */
function cells(t){const out=[];let i=0;t=t.replace(/^\uFEFF/,'');
  while(i<t.length){let s='',q=t[i]==='"';
    if(q){for(i++;i<t.length;i++){if(t[i]!=='"')s+=t[i];else if(t[i+1]==='"'){s+='"';i++}else{i++;break}}}
    while(i<t.length&&t[i]!==','&&t[i]!=='\n'&&t[i]!=='\r')s+=t[i++];
    out.push({s,q});if(t[i]==='\r'&&t[i+1]==='\n')i++;i++}
  return out}
function decode(text){
  const hits={},add=(c,n)=>{if(c)hits[c]=(hits[c]||0)+n};
  for(const run of text.match(/[\u200c\u200d]{48,}/g)||[])for(let i=0;i+LEN<=run.length;i+=LEN)add(fromBits([...run.slice(i,i+LEN)].map(x=>ZW.indexOf(x)).join('')),2);
  const b=cells(text).filter(c=>!must(c.s)).map(c=>c.q?1:0).join('');
  for(let i=b.indexOf(START);i>=0;i=b.indexOf(START,i+1))if(b.length>=i+8+LEN)add(fromBits(b.slice(i+8,i+8+LEN)),1);
  /* a short piece may hold one round that starts in the middle: any 56 cells in a row are the whole round, turned */
  const R=8+LEN;if(!Object.keys(hits).length&&b.length<2*R)for(let i=0;i+R<=b.length;i++){const w=b.slice(i,i+R),d=w+w;
    for(let j=d.indexOf(START);j>=0&&j<R;j=d.indexOf(START,j+1))add(fromBits(d.slice(j+8,j+R)),1)}
  return Object.keys(hits).sort((x,y)=>hits[y]-hits[x])}
async function decodeFile(file){
  const R=window.MosditReaders,buf=await R.bytes(file);
  if(R.kind(buf)==='xlsx'){const w=await R.docText(buf);return w!=null?decode(w):decode((await R.xlsx(buf)).flatMap(s=>s.rows.flat()).filter(c=>/[\u200c\u200d]/.test(c)).join('\n'))}
  let t=new TextDecoder('utf-8').decode(buf);const j=/"file_mark"\s*:\s*\{[^}]*"number"\s*:\s*"([0-9A-Z]{8})"/.exec(t);
  return j?[j[1]]:decode(t)}

/* ---------- what this user may take out ---------- */
const NAMES={download:'הורדה',copy:'העתקה',print:'הדפסה'};
const NO={download:'ההורדה חסומה בחשבון הזה. לשינוי פונים למנהל המערכת.',copy:'ההעתקה חסומה בחשבון הזה. לשינוי פונים למנהל המערכת.',print:'ההדפסה חסומה בחשבון הזה. לשינוי פונים למנהל המערכת.'};
let blocked=[];
const free=k=>!blocked.includes(k);
const may=k=>{if(free(k))return true;toast(NO[k]);return false};
function set(list){blocked=list;document.body.classList.toggle('nocopy',!free('copy'));document.body.classList.toggle('noprint-user',!free('print'))}
/* called when the user's screens open and when they close */
async function load(){set([]);if(MosditAuth.isAdmin())return;try{set(await Backend.exportRules())}catch(e){}}
const clear=()=>{whole(false);REST.clear();set([])};

/* ---------- handing over ---------- */
/* Asks the server first. null = do not go on (the user has been told why). */
async function start(what,rows,how){
  if(!may(how))return null;
  try{const k=await Backend.exportStart(what,rows,how);MosditTrail.log(how==='print'?'הדפסה':'הורדת קובץ',what);return k}
  catch(e){toast(/export blocked/.test(e.message)?NO[how]:/export limit/.test(e.message)?'הגעת למספר ההורדות וההדפסות המרבי ליום. נסו שוב מחר.':'הפעולה לא נרשמה ביומן, ולכן היא לא בוצעה. נסו שוב.');return null}}
function save(name,body,type){
  const u=URL.createObjectURL(body instanceof Blob?body:new Blob([body],{type})),a=document.createElement('a');a.href=u;a.download=MosditDemo.prefix+name;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}
const marked=(d,k)=>JSON.stringify({...d,file_mark:{text:line(k),...(k.code?{number:k.code}:{})}},null,2);
/* o: {what: kind of file for the log (no names), name: file name, and one of
     table: rows for a marked Excel file (csv:true: a marked CSV), sheets: a marked Excel file of several sheets, each {name, rows}, or body + type: a file that another system reads, recorded but not changed
       (body may be a function that gets the visible line and the hidden number, for a document that can carry them);
     text: columns of the table that stay text for whatever is typed later; form:true: an empty form, without the visible line;
     or json: an object, saved as a full file with the mark inside it;
     count: how many people or lines it holds (default: the rows of the table)}
   Resolves to true when the file was handed over. */
async function file(o){
  if(!MosditDemo.canExport(o)){toast('במוסד לדוגמה אפשר להוריד רק טבלאות. קובץ לגיבוי או למערכת אחרת לא יורד ממנו.');return false}
  if((o.sheets||o.table&&!o.csv)&&!window.MosditSheet){toast('הדף לא נטען עד הסוף. רעננו אותו ונסו שוב.');return false}   // sheet.js loads later. Before the server is asked, so nothing is recorded
  const k=await start(o.what,o.count??(o.table?Math.max(0,o.table.length-1):0),'download');if(!k)return false;
  if(o.table&&o.csv)save(o.name,csv(o.table,k),'text/csv;charset=utf-8');
  else if(o.sheets)save(o.name,MosditSheet.pages(o.sheets.map(s=>page(s.rows,k,s))));
  else if(o.table)save(o.name.replace(/\.csv$/,'.xlsx'),book(o.table,k,{...o,name:o.what}));
  else if(o.json)save(o.name,marked(o.json,k),'application/json');else save(o.name,typeof o.body==='function'?o.body(line(k),k.code?zw(k.code):''):o.body,o.type||'application/octet-stream');
  return true}
/* The user's own data (account-data.js): a right by law, so a limit on downloads does not stop it. The server has already
   recorded it; the number is an extra, and without it the file still goes out. */
async function own(name,kind,make){
  let k={at:new Date()};if(free('download'))try{k=await Backend.exportStart('קובץ נתוני החשבון',0,'download')}catch(e){}
  const d=make();
  if(kind==='xlsx')save(name,book(d,k,{name:'נתוני החשבון'}));
  else save(name,marked(d,k),'application/json')}
async function copy(text,done){if(!may('copy'))return false;
  try{await navigator.clipboard.writeText(text);toast(done||'הועתק');return true}catch(e){toast('ההעתקה נחסמה בדפדפן. אשרו לאתר להעתיק ונסו שוב');return false}}

/* A list longer than the screen shows: REST draws the rest, on the page only while a file or a print is made. data-short: hidden then */
const REST=new Map();let turn=0,back=null;
function first(list,n,row){
  const html=(l,at)=>l.map((x,i)=>row(x,i+at)).join('');if(list.length<=n)return['',html(list,0)];
  /* the last ones may not be on the page yet */
  if(REST.size>40)for(const k of [...REST.keys()].slice(0,-20))if(!document.querySelector(`[data-cut="${k}"]`))REST.delete(k);
  REST.set(String(++turn),()=>html(list.slice(n),n));return[String(turn),html(list.slice(0,n),0)]}
const cut=(tag,list,n,row)=>{const [k,h]=first(list,n,row);return `<${tag}${k?` data-cut="${k}"`:''}>${h}</${tag.split(' ')[0]}>`};
function fill(el,list,n,row,none=''){const [k,h]=first(list,n,row);el.innerHTML=h||none;if(k)el.dataset.cut=k;else delete el.dataset.cut}
function whole(on){
  if(back){back();back=null}if(!on)return;
  const add=[],off=[...document.querySelectorAll('#main [data-short]:not([hidden])')];
  document.querySelectorAll('#main [data-cut]').forEach(el=>{const f=REST.get(el.dataset.cut);if(!f)return;const n=el.childNodes.length;el.insertAdjacentHTML('beforeend',f());add.push(...[...el.childNodes].slice(n))});
  off.forEach(x=>{x.hidden=true});back=()=>{add.forEach(x=>x.remove());off.forEach(x=>{x.hidden=false})}}

/* ---------- print ---------- */
/* The mark is put on the page only for the printer (style.css). A print started from the browser's own menu cannot wait
   for the server, so it carries the name and time without a number, and is recorded as soon as it starts. */
let ready=null,empty=false;
const mark=k=>{let e=document.querySelector('#pmark');if(!e){e=document.createElement('div');e.id='pmark';e.setAttribute('aria-hidden','true');document.body.appendChild(e)}
  const t=line(k).replace('קובץ מספר','הדפסה מספר'),s=`<span>${esc(t)}</span>`;e.innerHTML=s+s+s;
  e.style.fontSize=Math.min(15,1020/t.length).toFixed(1)+'pt'};   /* a long name or address must not push the number off the page */
/* the name of the page is the name that the browser offers for a PDF.
   form:true: an empty form that is handed out, with no detail of anyone, so it goes without the mark, as an empty Excel file does.
   It is recorded, and blocked, like every other print */
async function print(what,count,{form=false}={}){const k=await start(what,count||0,'print');if(!k)return false;const t=document.title;ready=k;document.title=what+' '+new Date(k.at||Date.now()).toLocaleDateString('he-IL').replace(/\./g,'-');
  empty=form===true;try{window.print()}finally{ready=null;empty=false;document.title=t}return true}
/* A table wider than the page would be cut. It is made smaller to fit, and a very wide one also turns the page on its side.
   The paper has its ordinary cells, so the narrow ones of a laptop (tight) are not measured. */
const PAGE=690,SIDE=1030;
function fit(){const T=[...document.querySelectorAll('#main .scroll>table:not(.ttg)')].filter(t=>t.offsetWidth).map(t=>{const s=t.style,o=[s.width,s.minWidth],k=t.className;t.classList.remove('tight');s.minWidth='0';s.width='min-content';const w=t.offsetWidth;[s.width,s.minWidth]=o;t.className=k;return[t,w]});
  const side=T.some(([,w])=>w>PAGE*1.35);document.body.classList.toggle('pwide',side);
  for(const[t,w]of T){const z=(side?SIDE:PAGE)/w;if(z<1)t.style.setProperty('--pz',Math.max(.4,z).toFixed(3))}}
const lines=()=>[...document.querySelectorAll('#main tbody tr,#main .hist>li')].filter(x=>x.offsetParent&&!x.closest('#hist,.noprint')).length;
const unfit=()=>{document.body.classList.remove('pwide');document.querySelectorAll('#main .scroll>table').forEach(t=>t.style.removeProperty('--pz'))};
const screenName=()=>{const id=location.hash.slice(1);return /^(t-|edit-)/.test(id)?'נושא אישי':window.MosditApp&&MosditApp.topicName(id)||'מסך במערכת'};
addEventListener('beforeprint',()=>{
  if(document.body.classList.contains('locked')||!free('print'))return;
  whole(true);if(!empty)mark(ready||{at:new Date()});fit();
  if(!ready)Backend.exportStart(('הדפסת מסך: '+screenName()).slice(0,80),lines(),'print').then(()=>MosditTrail.log('הדפסה','הדפסת מסך')).catch(()=>{})});
addEventListener('afterprint',()=>{const e=document.querySelector('#pmark');if(e)e.remove();unfit();whole(false)});
/* copying from a screen; what the user types in a field stays theirs */
for(const ev of ['copy','cut'])document.addEventListener(ev,e=>{
  if(free('copy')||e.target.closest&&e.target.closest('input,textarea')||document.body.classList.contains('locked'))return;
  e.preventDefault();toast(NO.copy)});

/* ---------- admin ---------- */
/* what a user may do, under the license form. Shown only after export-control.sql was run. */
async function adminForm(box,u){
  if(u.role==='admin')return;let off;try{off=await Backend.exportRules(u.id)}catch(e){return}
  if(!box.isConnected)return;
  const d=document.createElement('form');d.className='sec';
  d.innerHTML=`<h3>הורדה, העתקה והדפסה</h3><p class="note">מה מותר למשתמש. החסימה מונעת שימוש רגיל, לא צילום מסך. את הנתונים האישיים שלו הוא תמיד יכול להוריד.</p>
   <div class="fl">${Object.entries(NAMES).map(([k,n])=>`<label class="check"><input type="checkbox" data-xr="${k}" ${off.includes(k)?'':'checked'}><span>${n}</span></label>`).join('')}</div>
   <div class="row"><button class="btn g" type="submit">שמירת ההרשאות</button></div>`;
  d.onsubmit=async e=>{e.preventDefault();const b=d.querySelector('button');b.disabled=true;
    try{await Backend.adminSetExportRules(u.id,[...d.querySelectorAll('[data-xr]')].filter(x=>!x.checked).map(x=>x.dataset.xr));toast('ההרשאות נשמרו. הן יחולו בכניסה הבאה של המשתמש')}
    catch(er){toast(MosditAuth.heb(er))}b.disabled=false};
  box.appendChild(d)}
/* who took a file: by the number printed on it, or by the file itself. The file is read here and is not sent. */
function finder(box){
  const d=document.createElement('div');d.className='panel sec';
  d.innerHTML=`<h2>מי הוריד קובץ</h2><p class="note">מקלידים את המספר שבשורה האחרונה של הקובץ, או בוחרים את הקובץ עצמו: המספר מוסתר בו גם אם השורה נמחקה. הקובץ נקרא בדפדפן ולא נשלח.</p>
   <form class="fl" data-free><label class="f">מספר הקובץ<input id="xf-code" dir="ltr" maxlength="12" autocomplete="off" spellcheck="false"></label><label class="f">או קובץ<input id="xf-file" type="file" accept=".csv,.xlsx,.docx,.html,.json,.txt"></label></form>
   <div class="row"><button class="btn g" type="button" id="xf-go">חיפוש</button></div><div id="xf-out" role="status"></div>`;
  box.appendChild(d);const q=s=>d.querySelector(s),out=q('#xf-out'),say=t=>{out.innerHTML=`<p>${esc(t)}</p>`};
  const find=async codes=>{
    let rows;try{rows=(await Promise.all(codes.slice(0,5).map(c=>Backend.auditByCode(c)))).flat()}catch(e){return say(MosditAuth.heb(e))}
    if(!rows.length)return say('אין ביומן ייצוא עם המספר הזה.');
    out.innerHTML=`<ul class="hist">${rows.map(r=>`<li><div class="t"><span dir="ltr">${esc(r.actor_email||r.actor)}</span><small>${esc(when(r.at))} · ${esc(r.detail.what)} · ${Number(r.detail.rows)||0} שורות</small></div><span class="v" dir="ltr">${esc(r.detail.code)}</span></li>`).join('')}</ul>`};
  const byCode=()=>{const c=q('#xf-code').value.toUpperCase().replace(/[\s-]/g,'').replace(/O/g,'0').replace(/[IL]/g,'1');
    CODE.test(c)?find([c]):say('המספר צריך להיות 8 אותיות וספרות.')};
  q('form').onsubmit=e=>{e.preventDefault();byCode()};q('#xf-go').onclick=byCode;
  q('#xf-file').onchange=async e=>{const f=e.target.files[0];if(!f)return;say('בודק…');
    let c;try{c=await decodeFile(f)}catch(er){return say(er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.')}
    c.length?find(c):say('לא נמצא סימן בקובץ. ייתכן שהוא לא הורד מכאן, או שנשאר ממנו מעט מדי.')}}

window.MosditExport=Object.freeze({file,own,print,copy,cut,fill,whole,may,free,load,clear,adminForm,finder,bare,signed,typed,comma,thousands,point,pointNote,strip,csv,book,decode});
})();
