/* intake.js: one way to bring an Excel or CSV file into a screen instead of typing it.
   An example file to download, the columns that were found (and a way to correct them), a list of what will enter and of
   what will not and why, and only then a button that brings it in. Nothing changes before that button.
   A row that already exists is not added again. A row that would change what is already written enters only when it is
   marked. After it, the whole file can be cancelled as long as nothing else was done in the screen.
   The file is read in the browser with the limits of readers.js, and is not kept or sent.

   MosditIntake.box(host, spec, H). spec:
     id     short name, unique in the page      title, note   text of the panel      unit   what a row is, in the plural
     what   the kind of file, for the journal   file          name of the example    sample rows of the example
     cols   [{k, name, re, text}]: re finds the column by its title. text: digits that are not a number.
            hide: understood in a file, but not a part of the example
     need   [[k, …], …]: from every group one column must exist. 'a+b' means both
     ask    optional [{k, label, value}]: a date that the file does not have
     read(rows, answers) -> {add, same, diff, bad}. rows: [{k: text}]
            add, diff: [{o, show: [cells], why}], same: how many already exist, bad: [{who, why}]
     head   titles of the cells in show
     into   optional {x, name}: the list that the rows enter, when it has a body or a name of its own (a budget, a list of parents).
            Otherwise every row gets the body chosen in the top bar: take has to add MosditScope.mark() to a new one
     take(list) brings in the chosen o's, saves and draws the screen. Returns a function that puts back what was there */
(function(){
"use strict";
const MAX=5000,SHOWN=100;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* text as it is compared: without quote marks, and with single spaces */
const norm=s=>String(s??'').replace(/["'״׳`”“’‘]/g,'').replace(/[\s\-–]+/g,' ').trim();
/* the row of the example that stayed in the file, and a line of totals, are not data */
const example=s=>/^דוגמה( |:|$)/.test(norm(s)),total=s=>/^(סהכ|סך הכל|סך הכול)( |:|$)/.test(norm(s));
/* somebody tries the example as it was downloaded, and has to know why nothing enters */
const ONLY='שורת הדוגמה שבקובץ לא נכנסת לרשימה. כותבים בקובץ שורות משלך במקומה, שומרים ומעלים שוב.';
/* "1,234.50" -> 123450 agorot, "(50)" and "50-" are negative. null: empty, NaN: not an amount */
function agorot(v){let s=MosditExport.signed(v),sign=1;if(!s)return null;if(!MosditExport.thousands(v))return NaN;
  const m=/^\((.+)\)$/.exec(s)||/^-(.+)$/.exec(s)||/^(.+)-$/.exec(s);if(m){s=m[1];sign=-1}
  if(!/^(\d{1,11}(\.\d+)?|\.\d+)$/.test(s))return NaN;const n=Math.round(+s*100);return Math.abs(+s*100-n)<1e-3?sign*n||0:NaN}

/* the items of a list by a key, so that a row of the file does not go over the whole list */
function index(list,key){const m=new Map();for(const x of list){const k=key(x),l=m.get(k);l?l.push(x):m.set(k,[x])}return m}
const has=(map,c)=>c.split('+').every(k=>map.includes(k));
const missing=(spec,map)=>spec.need.filter(g=>!g.some(c=>has(map,c)));
function find(spec,rows){const alias=Object.fromEntries(spec.cols.map(c=>[c.k,c.re]));let best={at:-1,map:[],n:0};
  for(const c of spec.cols){const d=MosditPayments.detect(rows,alias,c.k);if(d.n>best.n)best=d}
  /* one title that is known is not enough to call a row the titles: the first row is taken, and the user completes it */
  return best.at<0?{at:0,map:(rows[0]||[]).map(h=>(spec.cols.find(c=>c.re.test(String(h??'').replace(/[״”“]/g,'"').trim()))||{k:''}).k).map((k,i,L)=>L.indexOf(k)===i?k:'')}:{at:best.at,map:best.map.slice()}}
const objects=(rows,at,map)=>rows.slice(at+1).map(r=>{const o={};map.forEach((k,i)=>{if(k)o[k]=String(r[i]??'').trim()});return o}).filter(o=>Object.values(o).some(Boolean));

/* Where the rows will enter, when the user has more than one institution (M-084): {html, stop}. stop: the open list belongs to
   another body than the chosen one, so nothing may enter it */
function dest({x,name}={}){const S=MosditScope,many=S.insts().length>1,own=x&&S.bodyOf(x),to=S.label(S.mark()),line=t=>({html:`<p>${t}</p>`,stop:false});
  if(own&&S.chosen()&&!S.mine(x))return {html:`<p class="warnline">הרשימה הפתוחה שייכת ל${esc(S.label(S.kept(x)))}, ובראש המסך נבחר ${esc(to)}. שום שורה לא תיכנס עד שהשניים יתאימו.</p>`,stop:true};
  if(name)return line(`ייכנס אל: <b>${esc(name)}</b>${own&&many?`, ${esc(S.label(S.kept(x)))}`:''}`);
  const b=own?S.label(S.kept(x)):x?'':to;
  return !many?{html:'',stop:false}:line(b?`ייכנס אל: <b>${esc(b)}</b>`:`ייכנס <b>ללא שיוך</b> למוסד. ${S.chosen()?'':'כדי לשייך, בוחרים קודם מוסד בראש המסך.'}`)}

/* the last file that was brought in: shown once, in the screen that was drawn after it */
let last=null;
async function sample(spec){
  const C=spec.cols.filter(c=>!c.hide),text=C.map((c,i)=>c.text?i:-1).filter(i=>i>=0);
  return MosditExport.file({what:'קובץ לדוגמה: '+spec.what,name:spec.file+'.xlsx',form:true,count:0,text,table:[C.map(c=>c.name),...spec.sample]})}

function box(host,spec,H){
  const id=spec.id,main=host.closest('#main'),q=s=>host.querySelector(s),names=Object.fromEntries(spec.cols.map(c=>[c.k,c.name]));
  const mine=last&&last.id===id,done=mine&&last.main===main&&!last.seen?last:null;if(done)last.seen=true;else if(mine)last=null;
  host.classList.add('intake');
  host.innerHTML=`<h2>${esc(spec.title)}</h2>
   <p class="note">${spec.note} אפשר למלא את הקובץ לדוגמה, או להעלות קובץ משלך: העמודות מזוהות לפי הכותרות. הקובץ נקרא בדפדפן ולא נשלח.</p>
   <div class="fl"><label class="f">קובץ אקסל או CSV<input type="file" id="${id}-f" accept=".xlsx,.xls,.csv,text/csv"></label><button class="btn g" type="button" id="${id}-s" style="align-self:end">הורדת קובץ לדוגמה</button></div>
   <div id="${id}-m" role="status" tabindex="-1">${done?`<p><b>${esc(done.text)}</b> <button class="btn g" type="button" id="${id}-u">ביטול הקליטה</button></p>`:''}</div><div id="${id}-r"></div>`;
  const say=x=>{q(`#${id}-m`).textContent=x},out=q(`#${id}-r`);
  if(done){const u=q(`#${id}-u`);u.onclick=()=>{last=null;done.undo();H.toast('הקליטה בוטלה')};
    /* typing anywhere else in the screen after the file: going back would lose it */
    const stop=e=>{if(host.contains(e.target)&&e.target.id!==id+'-f')return;main.removeEventListener('input',stop,true);u.remove()};main.addEventListener('input',stop,true)}
  q(`#${id}-s`).onclick=()=>sample(spec);
  q(`#${id}-f`).onchange=async e=>{const f=e.target.files[0];out.innerHTML='';if(!f)return;say('קורא את הקובץ…');let rows;
    try{rows=await H.readFile(f,MAX,{fits:r=>{const F=find(spec,r);return !missing(spec,F.map).length}})}catch(er){if(host.isConnected)say(er&&er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.');return}
    if(!host.isConnected)return;e.target.value='';rows=rows.filter(r=>r.some(c=>String(c??'').trim()));
    if(!rows.length)return say('הקובץ ריק.');if(rows.length>MAX)return say(`בקובץ יותר מ-${H.nf0.format(MAX)} שורות. מחלקים אותו לכמה קבצים.`);say('');const F=find(spec,rows);
    preview(rows,F.at,F.map,Object.fromEntries((spec.ask||[]).map(a=>[a.k,a.value])))};

  function preview(rows,at,map,ans){
    const gone=missing(spec,map),name=c=>c.split('+').map(k=>`„${names[k]}”`).join(' ו'),heads=rows[at],width=Math.max(...rows.slice(at,at+50).map(r=>r.length));
    const to=dest(spec.into),objs=objects(rows,at,map),R=gone.length||to.stop?null:spec.read(objs,ans);
    const cols=`<details ${gone.length?'open':''}><summary>העמודות שזוהו בקובץ</summary><div class="fl">${spec.cols.map(c=>`<label class="f">${esc(c.name)}<select data-qc="${c.k}"><option value="">אין בקובץ</option>${Array.from({length:width},(_,i)=>`<option value="${i}" ${map[i]===c.k?'selected':''}>${esc(String(heads[i]??'').trim().slice(0,40)||'עמודה '+(i+1))}</option>`).join('')}</select></label>`).join('')}</div></details>`;
    const table=(L,mark)=>`<div class="scroll"><table><thead><tr>${mark?`<th><label class="check"><input type="checkbox" id="${id}-all"><span class="vh">לסמן הכול</span></label></th>`:''}${spec.head.map(h=>`<th>${esc(h)}</th>`).join('')}${L.some(x=>x.why)?`<th>${mark?'מה ישתנה':'הערה'}</th>`:''}</tr></thead>${MosditExport.cut('tbody',L,mark?MAX:SHOWN,(x,i)=>`<tr>${mark?`<td><input type="checkbox" data-qd="${i}" aria-label="${esc(x.show[0])}: ${esc(x.why)}"></td>`:''}${x.show.map(c=>`<td>${esc(c)}</td>`).join('')}${L.some(y=>y.why)?`<td>${esc(x.why||'')}</td>`:''}</tr>`)}</table></div>${!mark&&L.length>SHOWN?`<p class="note" data-short>ועוד ${L.length-SHOWN} שורות.</p>`:''}`;
    const asks=(spec.ask||[]).length?`<div class="fl">${spec.ask.map(a=>`<label class="f">${esc(a.label)}<input type="date" data-qa="${a.k}" value="${esc(ans[a.k])}"></label>`).join('')}</div>`:'';
    out.innerHTML=to.html+cols+(to.stop?'':gone.length?`<p class="warnline">חסרה בקובץ עמודה: ${gone.map(g=>g.map(name).join(' או ')).join(', ')}. אם היא קיימת בשם אחר, בוחרים אותה כאן למעלה.</p>`:
     `${asks}<h3>ייכנסו: ${R.add.length}</h3>${R.add.length?table(R.add):`<p class="note">${objs.some(o=>['name','full','last','act'].some(k=>example(o[k])))?ONLY:'אין שורות חדשות.'}</p>`}${R.same?`<p>${R.same===1?'שורה אחת כבר רשומה, והיא לא תיכנס שוב.':R.same+' שורות כבר רשומות, והן לא ייכנסו שוב.'}</p>`:''}
      ${R.diff.length?`<h3>שונה ממה שכבר רשום: ${R.diff.length}</h3><p>השורות האלה לא ייכנסו, אלא אם תסמנו אותן.</p>${table(R.diff,true)}`:''}
      ${R.bad.length?`<h3>לא ייכנסו: ${R.bad.length}</h3>${MosditExport.cut('ul class="vlist"',R.bad,SHOWN,x=>`<li>${esc(x.who||'שורה בלי שם')}: ${esc(x.why)}</li>`)}${R.bad.length>SHOWN?`<p class="note" data-short>ועוד ${R.bad.length-SHOWN} שורות.</p>`:''}`:''}`)+
     `<div class="row">${R?`<button class="btn" type="button" id="${id}-y"></button>`:''}<button class="btn g" type="button" id="${id}-n">ביטול</button></div>`;
    out.querySelectorAll('[data-qc]').forEach(x=>x.onchange=()=>{const m=Array.from({length:width},(_,i)=>map[i]===x.dataset.qc?'':map[i]||'');if(x.value!=='')m[+x.value]=x.dataset.qc;const k=x.dataset.qc;preview(rows,at,m,ans);out.querySelector('details').open=true;out.querySelector(`[data-qc="${k}"]`).focus()});
    out.querySelectorAll('[data-qa]').forEach(x=>x.onchange=()=>{const k=x.dataset.qa;preview(rows,at,map,{...ans,[k]:x.value});out.querySelector(`[data-qa="${k}"]`).focus()});
    q(`#${id}-n`).onclick=()=>{out.innerHTML='';q(`#${id}-f`).focus()};
    if(!R)return;
    const yes=q(`#${id}-y`),picks=[...out.querySelectorAll('[data-qd]')],chosen=()=>R.add.concat(picks.filter(x=>x.checked).map(x=>R.diff[+x.dataset.qd]));
    const count=()=>{const n=chosen().length;yes.textContent=n===1?'הכנסת שורה אחת':`הכנסת ${n} שורות`;yes.disabled=!n};count();
    const all=q(`#${id}-all`);picks.forEach(x=>x.onchange=()=>{all.checked=picks.every(y=>y.checked);count()});if(all)all.onchange=()=>{picks.forEach(x=>{x.checked=all.checked});count()};
    yes.onclick=()=>{const L=chosen();let undo=()=>{};last={main,id,seen:false,text:`נקלטו ${spec.unit}: ${L.length}.${R.bad.length?` לא נקלטו: ${R.bad.length}.`:''}`,undo:()=>undo()};
      undo=spec.take(L.map(x=>x.o))||undo;const m=main.querySelector(`#${id}-m`);if(m)m.focus()}}
}
window.MosditIntake={ONLY,box,dest,index,sample,norm,example,total,agorot,reset(){last=null}};
})();
