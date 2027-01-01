/* audit.js: the screen that prepares a financial-stability audit: the documents, the calculations of staff and payroll,
   and a control board of what is there, what is missing and what is wrong. The score itself comes from the strength model.
   Privacy: files are read in this browser and never sent. A file with personal rows or bank details (mem in audit-docs.js)
   lives only in the memory of the page. Other files are kept in this browser (localfiles.js). Between visits only the
   state of each document and counts are remembered, without names. */
(function(){
"use strict";
const A=window.MOSDIT_AUDIT,K=window.MosditAuditCheck,D=A.DOCS,FT='audit:';
const today=()=>window.MosditLicense.todayIL(),show=d=>window.MosditLicense.show(d);
const BY={org:'הבעלות',cpa:'רואה החשבון',gov:'רשות או בנק'};
const TABS=[['board','מסמכים ולוח בקרה'],['calc','עובדים ושכר'],['score','חישוב איתנות']];
/* where a trial balance may be, by the kind of audit */
const TB=['tb26','tbnow','tb'];
/* the audits of this user, kept in the browser. mem: what was read since the page opened, by audit and document */
let N=null,uid='',mem={},tab='board',max=140,busy=0,epoch=0,line=Promise.resolve();
const fresh=()=>({cur:'',list:[]}),newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const cur=()=>N.list.find(c=>c.id===N.cur),box=(c,id)=>{const m=mem[c.id]=mem[c.id]||{docs:{},loose:[]};return id?(m.docs[id]=m.docs[id]||[]):m};
const rec=(c,id)=>c.docs[id]=c.docs[id]||{files:[]};
/* the verbal reports: the document of each year, and its figures, from the file or typed. Names and amounts stay in the memory of the page */
const VERBAL={verbal25:2025,verbal26:2026},FIVE='top5';
const blank=()=>({rows:Array.from({length:5},()=>({name:'',id:'',v:'',a:''})),n:'',m:''});
const typed=(c,id)=>{const m=box(c);m.v=m.v||{};return m.v[id]=m.v[id]||blank()};
/* what was read from the files: the last verbal report of this year, and the table of this year in annex 6 */
function source(c,id){const y=VERBAL[id],V=box(c,id).filter(x=>x.got&&(x.got.n!=null||x.got.rows.length)&&(!x.got.year||x.got.year===y)).pop(),A=box(c,FIVE).filter(x=>x.got&&x.got.some(t=>t.year===y)).pop();
  return {V,A,T:A?A.got.find(t=>t.year===y):null}}
/* fills the table from the files. What the user typed is replaced only when all is asked for */
function fill(c,id,all){const o=(box(c).v||{})[id];if(o&&o.hand&&!all)return;
  const {V,T}=source(c,id),v=blank(),R=V?V.got.rows.map(r=>({name:r.name,id:r.id,v:r.g==null?'':String(r.g),a:''})):[];
  /* a person of the annex joins a row only when there is one such row: by id number, and otherwise by the whole name */
  (T?T.rows:[]).forEach((t,i,L)=>{const a=t.a.toFixed(t.d),same=r=>K.samePerson(r,t),m=R.filter(same);
    if(m.length===1&&m[0].a===''&&L.filter(x=>K.samePerson(m[0],x)).length===1)m[0].a=a;else R.push({name:t.name,id:t.id,v:'',a})});
  if(!R.length&&!V){if(box(c).v)delete box(c).v[id];return}
  R.forEach((r,i)=>{v.rows[i]=r});if(V&&V.got.n!=null)v.n=String(V.got.n);if(o)v.m=o.m;(box(c).v=box(c).v||{})[id]=v}
const amount=s=>{const t=String(s??'').trim();if(!t)return null;const n=Number(MosditExport.signed(MosditExport.typed(t)));return isFinite(n)?n:null};
function verbalOf(c,id,X){const v=(box(c).v||{})[id],y=VERBAL[id],dot=s=>/\d[.,]\d{1,2}$/.test(String(s).trim())?String(s).trim().match(/[.,](\d+)$/)[1].length:0;
  return K.verbal({rows:v?v.rows.map(r=>({name:r.name.trim(),id:r.id||'',v:amount(r.v),a:amount(r.a),unit:10**-dot(r.a)})):[],n:v?amount(v.n):null,m:v?amount(v.m):null},K.payOf(y,X,parsed(c,'f126')),D.top5.years.includes(y))}
const store=()=>{const L=window.LocalFiles,at=epoch;if(!uid||!L||!L.available())return Promise.resolve(true);const d=JSON.parse(JSON.stringify(N));return line=line.then(()=>at===epoch&&L.setNote(uid,'strength-audit',d)).then(()=>true,()=>{if(at===epoch)MosditAuth.toast('השמירה בדפדפן נכשלה, והשינוי האחרון לא נשמר. ייתכן שאין מספיק מקום במכשיר')})};
async function load(){if(N)return;const L=window.LocalFiles,at=epoch;let d=null,u='';
  try{if(L&&L.available()){u=await window.Backend.uid();d=await L.getNote(u,'strength-audit')}}catch(e){u=''} // not read: nothing is written over it
  if(at!==epoch||N)return;uid=u;N=d&&Array.isArray(d.list)?{cur:String(d.cur||''),list:d.list.filter(c=>c&&A.TYPES[c.type]&&A.KINDS[c.kind]&&c.docs)}:fresh();
  if(!cur()&&N.list[0])N.cur=N.list[0].id;
  /* a verbal report from before the rule was added has not been compared yet */
  N.list.forEach(c=>{const old=Object.keys(VERBAL).filter(id=>c.docs[id]&&(c.docs[id].files||[]).length&&!c.docs[id].calc);if(old.length){recalc(c);old.forEach(id=>{c.docs[id].seen=false})}})}
/* the form of the score, one for every ownership. Kept in the page's memory only, while other parts and other screens are visited */
let forms={};
const dropForm=id=>{const f=forms[id];if(f)delete f.b.querySelector('#aus').dataset.keep;delete forms[id]};
addEventListener('beforeunload',e=>{if(Object.values(forms).some(f=>f.dirty))e.preventDefault()});
const reset=()=>{epoch++;N=null;uid='';Object.keys(forms).forEach(dropForm);mem={};tab='board';max=140;busy=0};

/* ---------- reading the files ---------- */
/* the calculations of one document, by its kind */
const READERS={employees:(x,c)=>K.staffList(x.sheets,{max,hours:!!A.TYPES[c.type].hours}),planned:x=>K.staffList(x.sheets,{full:false,max}),scope:x=>K.staffList(x.sheets,{full:false,max}),cost:x=>K.costReport(x.sheets),cost3:x=>K.costReport(x.sheets),f126:x=>K.form126(x.sheets,x.name),funds:x=>K.fundsReport(x.sheets,x.name)};
const parsed=(c,ids)=>[].concat(ids).flatMap(id=>box(c,id)).map(x=>x.data).filter(Boolean);
/* all the calculations again, after any change of files or of the largest scope */
function recalc(c){
  Object.keys(READERS).forEach(id=>box(c,id).forEach(x=>{if(x.sheets)x.data=READERS[id](x,c)}));
  const one=(...ids)=>{const L=parsed(c,ids);return L.length?{rows:L.flatMap(x=>x.rows)}:null};
  const X=K.cross({employees:one('employees','planned'),scope:one('scope'),costs:parsed(c,['cost','cost3']),f126:parsed(c,'f126'),funds:parsed(c,'funds')});
  const to={cost:c.docs.cost3&&!box(c,'cost').length?'cost3':'cost',employees:box(c,'employees').length?'employees':'planned'};
  Object.keys(READERS).forEach(id=>{if(!box(c,id).length)return;rec(c,id).calc=[...parsed(c,id).flatMap(d=>d.issues),...Object.entries(X.by).filter(([k])=>(to[k]||k)===id).flatMap(([,v])=>v)]});
  /* with nothing typed and no file in memory, what was found in an earlier visit stays */
  Object.keys(VERBAL).forEach(id=>{const r=c.docs[id];if(r&&r.files.length&&((box(c).v||{})[id]||box(c,id).length||!r.calc))r.calc=verbalOf(c,id,X).issues});
  box(c).x=X;return X}
const refill=(c,id)=>{if(VERBAL[id])fill(c,id);if(id===FIVE)Object.keys(VERBAL).forEach(v=>fill(c,v))};
/* the figures that are compared, from the PDF of the verbal report or of annex 6. A file without its figures in text is read as a scan */
async function figures(id,f,file,issues,say){
  const V=VERBAL[id],read=V?window.MosditAuditRead.verbal:window.MosditAuditRead.annex,none=g=>V?g.n==null&&!g.rows.length:!g.length;
  if(!V&&id!==FIVE||f.fmt!=='pdf'||!f.lines)return {};
  let got=read(f.lines),scan=false;
  if(f.blank&&(none(got)||V&&got.n!==0&&!got.rows.length))try{const L=await K.scanLines(file,(i,n)=>say&&say(`מזהה טקסט בעמוד סרוק ${i} מתוך ${n}…`)),g=read(L);if(!none(g)){got=g;scan=true}}
    catch(e){issues.push({l:'warn',t:e&&e.user||'זיהוי הטקסט בסריקה נכשל. אפשר להקליד את הנתונים.'})}
  if(none(got))issues.push({l:'warn',t:V?'מספר העובדים וחמשת מקבלי השכר הגבוה לא נמצאו בקובץ. אפשר להקליד אותם בלשונית ״עובדים ושכר״.':'טבלת חמשת מקבלי השכר הגבוה לא נמצאה בקובץ. אפשר להקליד אותה בלשונית ״עובדים ושכר״.'});
  else{if(scan)issues.push({l:'warn',t:'נתוני השכר נקראו מסריקה. לבדוק אותם מול המסמך.'});
    if(V&&got.year&&got.year!==V)issues.push({l:'bad',t:`הדוח המילולי הוא לשנת ${got.year} ולא לשנת ${V}.`})}
  return {got,scan}}
async function put(c,id,f,name,file,how,say){
  const d=D[id],r=rec(c,id),key=newId(),issues=K.checkFile(id,f,name,c.no);
  if(how==='text')issues.push({l:'warn',t:'סוג המסמך זוהה לפי התוכן ולא לפי שם הקובץ. לוודא שהוא נכון.'});
  /* the new file replaces the remembered line of a file that is no longer in memory */
  const mem=!!d.mem||K.people(f,c.no);
  if(mem)r.files=r.files.filter(x=>box(c,id).some(y=>y.key===x.key)||x.fmt!==f.fmt);
  if(d.exp&&!r.exp){const v=K.validUntil(f.text);if(v){r.exp=v;issues.push({l:'warn',t:'תאריך התוקף נקרא מהמסמך. לוודא שהוא נכון.'})}}
  const row={key,fmt:f.fmt,issues,years:K.covers(f,name),at:today(),...(mem?{mem}:{})};
  const at=epoch,got=await figures(id,f,file,issues,say);if(at!==epoch)return;
  if(!mem){row.name=name;const L=window.LocalFiles;
    try{if(uid&&L&&L.available())row.lf=await L.add(uid,{month:'',type:FT+c.id+':'+id,name},file);else row.lost=true}catch(e){row.lost=true}}
  r.files.push(row);r.signed=false;r.seen=false;r.na=false;
  box(c,id).push({key,name,file,sheets:f.sheets,text:'',...got});refill(c,id)}
async function take(c,files,H,forced,say){
  const at=epoch,loose=[];let done=0;busy++;
  try{for(const file of files){say(`קורא קובץ ${done+1} מתוך ${files.length}…`);
      const f=await K.read(file,H.readBook);if(at!==epoch)return null;
      const g=forced?{docs:[forced],how:''}:A.identify(c.type,file.name,f.text);
      if(g.docs.length)for(const id of g.docs)await put(c,id,f,file.name,file,g.how,say);
      else{const x={key:newId(),name:file.name,file,f};box(c).loose.push(x);loose.push(x)}
      if(at!==epoch)return null;done++}
    recalc(c);await store();return {done,loose:loose.length}}
  finally{if(at===epoch)busy--}}
async function dropFile(c,id,key){const r=rec(c,id),x=r.files.find(f=>f.key===key);if(x&&x.lf&&uid)await window.LocalFiles.del(uid,x.lf);
  r.files=r.files.filter(f=>f.key!==key);const b=box(c),i=(b.docs[id]||[]).findIndex(f=>f.key===key);if(i>=0)b.docs[id].splice(i,1);refill(c,id);
  if(VERBAL[id])delete r.calc;else r.calc=[];r.seen=false;if(!r.files.length)delete c.docs[id];recalc(c);await store()}
async function dropCase(c){if(uid&&window.LocalFiles)for(const f of (await window.LocalFiles.list(uid)).filter(f=>String(f.type).startsWith(FT+c.id+':')))await window.LocalFiles.del(uid,f.id);
  N.list=N.list.filter(x=>x!==c);delete mem[c.id];N.cur=(N.list[0]||{}).id||'';return store()}
/* the file itself, from the page or from the browser */
async function fileOf(c,ids){for(const id of ids){const m=box(c,id).filter(x=>x.file).pop();if(m)return m.file;
    const r=((c.docs[id]||{}).files||[]).filter(f=>f.lf).pop();if(r&&uid){const o=await window.LocalFiles.get(uid,r.lf);if(o)return new File([o.blob],o.name,{type:o.mime})}}return null}

/* ---------- the screen ---------- */
async function audit(m,t,H){
  const {esc,toast,ils0,nf,topicHead}=H;m.innerHTML=topicHead(t)+'<p class="note">טוען…</p>';
  const q=s=>m.querySelector(s),pill=s=>`<span class="pill ${K.STATE[s][1]}">${K.STATE[s][0]}</span>`;
  await load();if(!m.isConnected||!N)return;
  const opt=(L,v)=>L.map(([k,n])=>`<option value="${esc(k)}" ${k===v?'selected':''}>${esc(n)}</option>`).join('');
  const typeOpts=v=>opt(Object.entries(A.TYPES).map(([k,x])=>[k,x.name]),v),kindOpts=v=>opt(Object.entries(A.KINDS),v);
  m.innerHTML=topicHead(t)+`<p class="note">הקבצים נקראים בדפדפן ולא נשלחים לשרת. קובץ עם פרטי עובדים או פרטי בנק נשאר בזיכרון של הדף בלבד, ונעלם כשסוגרים אותו. שאר הקבצים, ומצב המסמכים, נשמרים בדפדפן הזה.</p>
   ${uid?'':'<p class="unote" role="status"><b>בביקור הזה שום דבר לא נשמר בדפדפן</b>, כי אי אפשר היה לקרוא את מה ששמור בו. מה שנשמר קודם לא נמחק. כדאי לרענן את הדף.</p>'}
   <div id="auc"></div><div id="aub"></div>`;
  const say=x=>{const s=q('#aust');if(s)s.textContent=x};
  const focus=s=>{const e=s&&q(s);if(e)e.focus({preventScroll:true})};
  const draw=f=>{if(!m.isConnected||!N)return;head();body();focus(f)};

  function head(){const c=cur(),b=q('#auc');
    b.innerHTML=c?`<div class="panel"><div class="fl"><label class="f">בעלות<select id="aucs">${opt(N.list.map(x=>[x.id,x.name+(x.no?' ('+x.no+')':'')]).concat([['+','+ בעלות נוספת']]),c.id)}</select></label>
      <label class="f">סוג הבדיקה<select id="auty">${typeOpts(c.type)}</select></label><label class="f">סוג ההתאגדות<select id="auki">${kindOpts(c.kind)}</select></label></div>
      ${due(c)}<div class="row"><button class="btn g" type="button" id="audel" data-ask="${esc(c.name)}, כולל הקבצים והסימונים בדפדפן">מחיקת הבעלות מכאן</button></div></div>
      <div class="seg btabs" role="group" aria-label="חלקי המסך">${TABS.map(([k,n])=>`<button type="button" data-au="${k}" aria-pressed="${k===tab}">${n}</button>`).join('')}</div>`:newForm();
    if(!c)return bindNew();
    q('#aucs').onchange=e=>{if(e.target.value==='+'){N.cur='';q('#aub').innerHTML='';b.innerHTML=newForm();bindNew();q('#aun').focus()}else{N.cur=e.target.value;store();draw('#aucs')}};
    q('#auty').onchange=e=>{c.type=e.target.value;recalc(c);store();draw('#auty')};q('#auki').onchange=e=>{c.kind=e.target.value;store();draw('#auki')};
    q('#audel').onclick=async()=>{const ok=await dropCase(c);dropForm(c.id);if(ok)toast('הבעלות נמחקה מהדפדפן');draw('#aucs')};
    m.querySelectorAll('[data-au]').forEach(x=>x.onclick=()=>{tab=x.dataset.au;draw(`[data-au="${tab}"]`)})}
  const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
  function due(c){const y=A.TYPES[c.type],n=y.due?days(today(),y.due):0;
    const src=`הרשימה לפי <a href="${esc(y.url)}" target="_blank" rel="noopener">${y.due?'ההנחיות של משרד החינוך לשנת הלימודים תשפ״ח':'נוהל קביעת איתנות פיננסית, סעיף '+esc(y.sec)}</a>, נבדק ${A.CHECKED}.`;
    if(!y.due)return `<p class="note">${src} המועד להגשה נקבע בפנייה של משרד החינוך.</p>`;
    return `<p><span class="pill ${n<0||n<=14?'st-blocked':n<=45?'st-pending':'on'}">${n<0?'המועד עבר':n===0?'היום':n===1?'נשאר יום אחד':'נשארו '+n+' ימים'}</span> המועד האחרון להגשה: <b>${esc(show(y.due))}</b>${y.early?`. מי שמגיש עד ${esc(show(y.early))} מקבל בדיקה ראשונה ואפשרות לתקן`:''}.</p><p class="note">${src}</p>`}
  const newForm=()=>`<form class="panel" id="aunew" novalidate><h2>${N.list.length?'בעלות נוספת':'של איזו בעלות הבדיקה?'}</h2><div class="fl"><label class="f">שם הבעלות<input id="aun" maxlength="120" autocomplete="off"></label><label class="f">מספר עמותה או חברה<input id="auno" inputmode="numeric" maxlength="12" dir="ltr" data-check="corp" autocomplete="off"></label>
    <label class="f">סוג ההתאגדות<select id="aunk">${kindOpts('amuta')}</select></label><label class="f">סוג הבדיקה<select id="aunt">${typeOpts('old')}</select></label></div><p class="note">בעלות ותיקה היא בעלות שכבר מפעילה מוסדות ומקבלת תקצוב. המספר משמש לבדיקה שהמסמכים שייכים לגוף הזה.</p>
    <div class="row"><button class="btn" type="submit">התחלה</button>${N.list.length?'<button class="btn g" type="button" id="auback">חזרה</button>':''}</div></form>`;
  function bindNew(){const back=q('#auback');if(back)back.onclick=()=>{N.cur=N.list[0].id;draw('#aucs')};
    q('#aunew').onsubmit=e=>{e.preventDefault();const name=q('#aun').value.trim(),no=q('#auno').value.replace(/\D/g,'');if(!name){toast('כתבו את שם הבעלות');q('#aun').focus();return}
      const c={id:newId(),name,no,kind:q('#aunk').value,type:q('#aunt').value,docs:{}};N.list.push(c);N.cur=c.id;tab='board';store();draw('[data-au="board"]')}}

  function body(){const c=cur(),o=q('#aub');if(!c){o.innerHTML='';return}
    if(tab==='score'){let f=forms[c.id];if(f){o.replaceChildren(f.b);f.back()}else{f=forms[c.id]={b:document.createElement('div'),dirty:false};o.replaceChildren(f.b);score(f,c)}return}
    const b=document.createElement('div');o.replaceChildren(b);tab==='calc'?calc(b,c):board(b,c)}

  /* ---------- documents ---------- */
  function board(b,c){const y=A.TYPES[c.type],e=K.evaluate(c,today()),loose=box(c).loose,aux=['cost','scope','tb'].filter(id=>!y.docs.includes(id)&&!(id==='tb'&&TB.some(x=>y.docs.includes(x))));
    const all=[...y.docs,...aux,...y.opt],pick=v=>opt([['','לבחירה'],...all.map(id=>[id,(y.docs.includes(id)?y.docs.indexOf(id)+1+'. ':'')+D[id].name]),['-','לא להשתמש בקובץ']],v||'');
    const fileRow=(id,f)=>{const live=box(c,id).some(x=>x.key===f.key),nm=f.name||(live?box(c,id).find(x=>x.key===f.key).name:'');
      return `<li>${f.lf?`<button class="link" type="button" data-fo="${esc(f.lf)}"><bdi>${esc(nm)}</bdi></button>`:`<bdi>${esc(nm||K.FMT[f.fmt])}</bdi>`} <span class="note">${nm?esc(K.FMT[f.fmt])+', ':''}${D[id].mem||f.mem?(live?'בזיכרון הדף בלבד':'נבדק ב-'+esc(show(f.at))+', הקובץ לא נשמר'):f.lost?'לא נשמר בדפדפן':'שמור בדפדפן'}</span> <button class="x" type="button" data-fd="${esc(id)}|${esc(f.key)}" data-ask="${esc(nm||'הקובץ')}" aria-label="הסרת ${esc(nm||'הקובץ')}">×</button></li>`};
    const row=(r,opted)=>{const id=r.id,d=D[id],x=c.docs[id]||{files:[]},an=A.annex(y,id),off=d.only&&!d.only.includes(c.kind);
      return `<tr id="r-${id}"><td class="n">${opted?'':r.no}</td><td><b>${esc(d.name)}</b>${an?` <span class="note">נספח ${esc(an.length>1?an[0]+'״'+an[1]:an+'׳')}</span>`:''}<div class="note">${A.rule(y,id)?esc(A.rule(y,id))+' ':''}מכין: ${BY[d.by]}.${d.both?' מגישים Excel וגם PDF.':''}</div>
        ${x.files.length?`<ul class="vlist aufl">${x.files.map(f=>fileRow(id,f)).join('')}</ul>`:''}${off?'':`<label class="link">${x.files.length?'הוספת קובץ':'בחירת קובץ'}<input class="vh" type="file" data-fa="${id}" aria-label="קובץ: ${esc(d.name)}"></label>`}</td>
       <td>${off?'':`${d.exp?`<label class="f">בתוקף עד<input type="date" data-ex="${id}" value="${esc(x.exp||'')}" min="2000-01-01" max="2099-12-31" aria-label="בתוקף עד: ${esc(d.name)}"></label>`:''}
        ${d.sign&&x.files.length?`<label class="check"><input type="checkbox" data-sg="${id}" ${x.signed?'checked':''}><span>חתום: ${esc(d.sign.join(', '))}</span></label>`:''}
        ${r.notes&&x.files.length?`<label class="check"><input type="checkbox" data-sn="${id}" ${x.seen?'checked':''}><span>בדקתי את ההערות</span></label>`:''}
        ${x.files.length?'':`<label class="check"><input type="checkbox" data-na="${id}" ${x.na?'checked':''}><span>לא נדרש, או הוגשה הצהרה במקומו</span></label>`}`}</td>
       <td>${opted&&r.s==='missing'?'<span class="pill">רשות</span>':pill(r.s)}${r.why.length||r.ask.length?`<ul class="vlist aufl">${r.why.map(w=>`<li>${esc(w)}</li>`).join('')}${r.ask.map(w=>`<li class="note">${esc(w)}</li>`).join('')}</ul>`:''}</td></tr>`};
    const auxRow=id=>{const d=D[id],x=c.docs[id]||{files:[],calc:[]},s=!x.files.length?'':K.state(id,c,today()).s;
      return `<tr><td></td><td><b>${esc(d.name)}</b><div class="note">${esc(d.rule)}</div>${x.files.length?`<ul class="vlist aufl">${x.files.map(f=>fileRow(id,f)).join('')}</ul>`:''}<label class="link">${x.files.length?'הוספת קובץ':'בחירת קובץ'}<input class="vh" type="file" data-fa="${id}" aria-label="קובץ: ${esc(d.name)}"></label></td><td></td><td>${s?pill(s):'<span class="pill">לא הועלה</span>'}${x.files.length?`<div class="note">הפירוט בלשונית ״עובדים ושכר״.</div>`:''}</td></tr>`};
    b.innerHTML=`<div class="kpis"><div><b>${e.found} <small>מתוך ${e.need}</small></b><span>מסמכים שנמצאים</span></div><div><b>${e.missing}</b><span>חסרים</span></div><div><b>${e.ok}</b><span>תקינים</span></div><div><b>${e.bad}</b><span>לא תקינים</span></div><div><b>${e.check}</b><span>לבדיקה שלך</span></div>${c.score?`<div><b>${esc(c.score.value)}</b><span>ציון איתנות שנשמר, אומדן</span></div>`:''}</div>
     <div class="panel" id="audz"><h2>העלאת מסמכים</h2><p class="note" id="aufh">אפשר לבחור הרבה קבצים יחד או לגרור אותם לכאן. כל קובץ משויך לבד למסמך המתאים, לפי השם שלו או לפי התוכן.</p><input type="file" id="aufs" multiple aria-label="בחירת מסמכים" aria-describedby="aufh"><p class="note" id="aust" role="status"></p>
      ${loose.length?`<h3>קבצים שלא זוהו (${loose.length})</h3><ul class="tlist">${loose.map(x=>`<li><span class="t">${esc(x.name)}</span><select data-ls="${x.key}" aria-label="איזה מסמך זה: ${esc(x.name)}">${pick('')}</select></li>`).join('')}</ul>`:''}</div>
     <h2 class="sec">לוח בקרה</h2><div class="scroll"><table class="rt autb"><thead><tr><th class="n">מס׳</th><th>מסמך</th><th>בדיקה שלך</th><th>מצב</th></tr></thead><tbody>${e.rows.map(r=>row(r)).join('')}
      ${e.opt.length?`<tr class="hd"><th colspan="4">רשות: כדי שייקחו בחשבון גם את נתוני 2026</th></tr>${e.opt.map(r=>row(r,true)).join('')}`:''}
      ${aux.length?`<tr class="hd"><th colspan="4">נתונים לחישוב. לא מוגשים בפני עצמם</th></tr>${aux.map(auxRow).join('')}`:''}</tbody></table></div>
     <div class="row"><button class="btn" type="button" id="aucp">העתקת מה שחסר מרואה החשבון</button><button class="btn g" type="button" id="auco">העתקת מה שחסר מהבעלות</button><button class="btn g" type="button" id="audl">הורדת לוח הבקרה</button></div>
     <div class="sec panel"><h2>כללי ההגשה</h2><ul class="vlist">${A.RULES.map(r=>`<li>${esc(r)}</li>`).join('')}</ul><p class="note">״תקין״ אומר שהבדיקות כאן עברו ושאישרתם את החתימות. הקביעה הסופית היא של משרד החינוך. מסמכי הרישוי עצמם נמצאים ב<a href="#docs">מסמכים, רישוי ומוכנות</a>.</p></div>`;
    const go=async(files,forced)=>{if(!files.length)return;if(busy){toast('עוד קורא את הקבצים הקודמים');return}
      const r=await take(c,[...files],H,forced,say);if(!r||!m.isConnected)return;if(cur()===c&&tab==='board')draw(forced?`[data-fa="${forced}"]`:'#aufs');
      say(`${r.done===1?'נקרא קובץ אחד':'נקראו '+r.done+' קבצים'}.${r.loose?` ${r.loose===1?'קובץ אחד לא זוהה':r.loose+' קבצים לא זוהו'}. בחרו למטה לאיזה מסמך הוא שייך.`:''}`)};
    const $=s=>b.querySelector(s),each=(s,f)=>b.querySelectorAll(s).forEach(f);
    $('#aufs').onchange=e=>go([...e.target.files]);each('[data-fa]',x=>x.onchange=()=>go([...x.files],x.dataset.fa));
    const z=$('#audz');z.ondragover=e=>{e.preventDefault();z.classList.add('over')};z.ondragleave=()=>z.classList.remove('over');z.ondrop=e=>{e.preventDefault();z.classList.remove('over');go([...e.dataTransfer.files])};
    each('[data-ls]',x=>x.onchange=async()=>{const i=loose.findIndex(l=>l.key===x.dataset.ls),l=loose[i];if(!l||!x.value||busy)return;busy++;loose.splice(i,1);
      try{if(x.value!=='-'){await put(c,x.value,l.f,l.name,l.file,'',say);recalc(c);await store()}}finally{busy--}if(cur()===c)draw('#aufs')});
    each('[data-fo]',x=>x.onclick=()=>window.LocalFiles.download(uid,x.dataset.fo));
    each('[data-fd]',x=>x.onclick=async()=>{const [id,k]=x.dataset.fd.split('|');await dropFile(c,id,k);if(cur()===c)draw(`[data-fa="${id}"]`)});
    const mark=(s,k,f)=>each(`[data-${s}]`,x=>x.onchange=()=>{const id=x.dataset[s],v=x.type==='checkbox'?x.checked:x.value;if(k==='exp'&&v&&!/^20\d\d-/.test(v))return;
      const r=rec(c,id);r[k]=v;if(f)f(r);if(!r.files.length&&!r.na&&!r.exp)delete c.docs[id];store();draw(`[data-${s}="${id}"]`)});
    mark('sg','signed');mark('sn','seen');mark('na','na');mark('ex','exp',r=>r.files.forEach(f=>{f.issues=f.issues.filter(i=>!i.t.startsWith('תאריך התוקף נקרא'))}));
    const lack=who=>{const L=e.rows.filter(r=>['missing','bad'].includes(r.s)&&(D[r.id].by==='cpa')===(who==='cpa'));
      if(!L.length){toast('לא חסר דבר');return}
      window.MosditExport.copy([`בדיקת איתנות פיננסית, ${c.name}${c.no?' ('+c.no+')':''}`,y.due?`מועד אחרון להגשה: ${show(y.due)}`:'','',...L.map(r=>`${r.no}. ${D[r.id].name}${A.annex(y,r.id)?` (נספח ${A.annex(y,r.id)})`:''}: ${r.s==='missing'?'חסר'+(D[r.id].both?', Excel ו-PDF':''):r.why.join(' ')}`)].filter((x,i)=>x||i===2).join('\n'),'הרשימה הועתקה')};
    $('#aucp').onclick=()=>lack('cpa');$('#auco').onclick=()=>lack('org');
    $('#audl').onclick=()=>window.MosditExport.file({what:'לוח בקרה לביקורת איתנות',name:'לוח-בקרה-ביקורת-איתנות.csv',table:[['מס׳','מסמך','נספח','מכין','מצב','לתקן','לבדוק','בתוקף עד'],...e.rows.map(r=>[r.no,D[r.id].name,A.annex(y,r.id),BY[D[r.id].by],K.STATE[r.s][0],r.why.join(' '),r.s==='ok'?'':r.ask.join(' '),(c.docs[r.id]||{}).exp?show(c.docs[r.id].exp):''])]})}

  /* ---------- staff and payroll ---------- */
  const tbl=(hd,rows,foot)=>`<div class="scroll"><table><thead><tr>${hd.map((h,i)=>`<th${i?' class="n"':''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map((v,i)=>`<td${i?' class="n"':''}>${v}</td>`).join('')}</tr>`).join('')}</tbody>${foot?`<tfoot><tr>${foot.map((v,i)=>`<th${i?' class="n"':''}>${v}</th>`).join('')}</tr></tfoot>`:''}</table></div>`;
  const pc=v=>v==null?'—':nf.format(v)+'%',months=L=>!L.length?'לא ידועה':L.length===1?L[0].slice(5)+'/'+L[0].slice(0,4):`${L[0].slice(5)}/${L[0].slice(0,4)} עד ${L[L.length-1].slice(5)}/${L[L.length-1].slice(0,4)}`;
  function calc(b,c){const X=recalc(c),E=parsed(c,['employees','planned']),S=parsed(c,'scope'),C=parsed(c,['cost','cost3']),T=parsed(c,'f126'),F=parsed(c,'funds'),tb=box(c).tb;
    const issues=[['רשימת העובדים',['employees','planned']],['נתוני משרה',['scope']],['עלות שכר',['cost','cost3']],['טופס 126',['f126']],['קופות וקרנות',['funds']]].map(([n,ids])=>[n,ids.filter(id=>box(c,id).length).flatMap(id=>rec(c,id).calc||[])]).filter(x=>x[1].length);
    const hot=[...E,...S,...C,...T,...F].flatMap(d=>d.hot).concat(X.hot),any=E.length||S.length||C.length||T.length||F.length;
    const need=[['employees','רשימת העובדים (נספח ד׳)',E],['scope','דוח נתוני משרה',S],['cost','דוח עלות שכר',C],['f126','טופס 126',T],['funds','קופות וקרנות',F]].filter(x=>!x[2].length);
    const staffSum=(d,n)=>d&&d.sum?`<section class="panel sec"><h2>${n}</h2><p>${nf.format(d.sum.people)} עובדים, <b>${nf.format(d.sum.hours||d.sum.fte)}</b> ${d.sum.hours?'שעות שבועיות':'משרות מלאות'}.</p>${d.sum.hours?'':d.sum.inst.length>1||d.sum.inst[0].inst?tbl(['סמל מוסד','עובדים','משרות מלאות'],d.sum.inst.map(x=>[esc(x.inst||'בלי סמל'),x.people,nf.format(x.fte)])):''}${d.sum.groups.length&&!d.sum.hours?tbl(['קבוצה','עובדים','משרות מלאות'],d.sum.groups.map(x=>[esc(x.group),x.people,nf.format(x.fte)])):''}</section>`:'';
    const q1=X.cost,parts=C.flatMap(d=>d.sum?d.sum.parts:[]).reduce((a,[k,v])=>(a[k]=(a[k]||0)+v,a),Object.create(null));
    const dept=q1?Object.values(q1.people.reduce((a,p)=>{const k=p.dept||'';a[k]=a[k]||{k,n:0,g:0,c:0};a[k].n++;a[k].g+=p.g;a[k].c+=p.c;return a},Object.create(null))).sort((x,y)=>y.c-x.c):[];
    const costHtml=q1&&q1.people.length?`<section class="panel sec"><h2>עלות שכר</h2><p class="note">תקופה: ${esc(months(q1.months))}${q1.months.length?`, ${q1.months.length===1?'חודש אחד':q1.months.length+' חודשים'}`:''}.</p>
      <div class="kpis"><div><b>${ils0(q1.total)}</b><span>סך העלות</span></div><div><b>${ils0(q1.gross)}</b><span>ברוטו</span></div><div><b>${q1.gross?pc((q1.total/q1.gross-1)*100):'—'}</b><span>תוספת מעביד על הברוטו</span></div>${q1.months.length&&!q1.dup?`<div><b>${ils0(q1.total/q1.months.length)}</b><span>עלות ממוצעת לחודש</span></div>`:''}${q1.full&&q1.full.length?`<div><b>${ils0(q1.full.reduce((a,x)=>a+x.c,0)/q1.months.length/(q1.full.reduce((a,x)=>a+x.pct,0)/100))}</b><span>עלות חודשית למשרה מלאה, ${q1.full.length} עובדים</span></div>`:''}</div>
      ${Object.keys(parts).length?tbl(['רכיב','סכום'],[['ברוטו',ils0(q1.gross)],...Object.entries(parts).map(([k,v])=>[esc(k),ils0(v)])],['סך העלות',ils0(q1.total)]):''}
      ${dept.length>1?`<h3>לפי מחלקה</h3>${tbl(['מחלקה','עובדים','ברוטו','עלות'],dept.map(x=>[esc(x.k||'בלי מחלקה'),x.n,ils0(x.g),ils0(x.c)]))}`:''}
      <h3>חמשת בעלי עלות השכר הגבוהה</h3><p class="note">לנספח ו׳, שבו הסכום הוא לשנה שלמה ובאלפי ₪. ${q1.months.length===12?'הדוח כולל 12 חודשים.':'הדוח כאן לא כולל 12 חודשים, ולכן הסכומים אינם הסכום השנתי.'}</p>${tbl(['שם','עלות','באלפי ₪'],q1.people.slice(0,5).map(p=>[esc(p.name||p.no),ils0(p.c),nf.format(Math.round(p.c/100)/10)]))}</section>`:'';
    const fundsHtml=F.length&&F.some(d=>d.years.length)?`<section class="panel sec"><h2>הפקדות לקופות ולקרנות</h2>${tbl(['שנה','עובדים','ברוטו','שכר לתגמולים','הועבר לפנסיה','אחוז','שכר להשתלמות','הועבר להשתלמות','אחוז'],F.flatMap(d=>d.years).map(y=>[y.year||'לא ידוע',y.people,ils0(y.g),ils0(y.A),ils0(y.B),pc(y.rA),ils0(y.C),ils0(y.D),pc(y.rC)]))}<p class="note">האחוזים מושווים למינימום ב${window.MosditContrib.cite('order')} ולקרן השתלמות רגילה. לעובדי הוראה בקרן ייעודית השיעור גבוה יותר, ולעובד חדש ייתכן שעוד אין חובת הפקדה.</p></section>`:'';
    const figs=X.fig.length?`<section class="panel sec"><h2>השוואה בין דוחות</h2>${tbl(['מה מושווה','דוח ראשון','דוח שני','הפרש'],X.fig.map(([n,a,z])=>[esc(n),ils0(a),ils0(z),ils0(a-z)]))}</section>`:'';
    const verb=A.TYPES[c.type].docs.concat(A.TYPES[c.type].opt).filter(id=>VERBAL[id]&&D[id].only.includes(c.kind)&&(A.TYPES[c.type].docs.includes(id)||(c.docs[id]||{files:[]}).files.length));
    const pay=tb?tb.teach+tb.office:0;
    const bal=`<section class="panel sec"><h2>שכר מול מאזן הבוחן</h2>${tb?`${tb.open?`<p><span class="pill st-pending">לבדיקה</span> ${tb.open===1?'חשבון אחד לא שויך':tb.open+' חשבונות לא שויכו'} לסעיף, ולכן הסכומים חלקיים. השיוך נעשה בלשונית ״חישוב איתנות״.</p>`:''}${tbl(['סעיף','סכום'],[['שכר עובדי הוראה במאזן',ils0(tb.teach)],['שכר מינהלה במאזן',ils0(tb.office)],['סך השכר במאזן',ils0(pay)],...(q1?[['סך העלות בדוח עלות השכר',ils0(q1.total)],['הפרש',ils0(pay-q1.total)]]:[]),['תקציב שוטף ממשרד החינוך במאזן',ils0(tb.moe)],...(tb.moe>0?[['השכר ביחס לתקציב המשרד',pc(pay/tb.moe*100)]]:[])])}<p class="note">ההפרש אומר משהו רק כשהדוחות מכסים אותה תקופה${tb.months?`. המאזן כולל ${tb.months} חודשים`:''}. ההשוואה לנורמה של משרד החינוך נעשית בחישוב האיתנות.</p>`:'<p class="note">משווה את עלות השכר לשכר שנרשם במאזן הבוחן, ומציג את היחס לתקציב משרד החינוך.</p>'}<div class="row"><button class="btn g" type="button" id="autb">${tb?'קריאה מחדש של המאזן':'קריאת מאזן הבוחן שהועלה'}</button></div></section>`;
    b.innerHTML=`${any?'':'<div class="empty">עוד אין נתונים לחישוב. מעלים את הדוחות בלשונית ״מסמכים ולוח בקרה״, באקסל או CSV.</div>'}
      ${any&&need.length?`<p class="note">עוד לא הועלו: ${need.map(x=>x[1]).join(', ')}. כל דוח נוסף מוסיף השוואות.</p>`:''}
      ${any?`<div class="panel"><h2>מה נמצא</h2>${issues.length?issues.map(([n,L])=>`<h3>${n}</h3><ul class="vlist">${[...L].sort((x,y)=>(x.l==='bad'?0:1)-(y.l==='bad'?0:1)).map(i=>`<li>${i.l==='bad'?'<b>לתקן:</b> ':'לבדוק: '}${esc(i.t)}</li>`).join('')}</ul>`).join(''):'<p>לא נמצאו בעיות בדוחות שהועלו.</p>'}
       <div class="fl"><label class="f">היקף משרה מרבי לעובד, באחוזים<input id="aumx" type="number" min="100" max="200" step="0.5" value="${max}"></label></div><p class="note">ברירת המחדל היא ${window.MosditStaff.CAPS.none.scope*100}%, למורה בלי רפורמה. לחישוב לפי רפורמה: <a href="#staff">היקף משרה וחריגות</a>.</p></div>`:''}
      ${hot.length?`<details class="panel sec"><summary>השורות שדורשות טיפול (${hot.length})</summary><p class="note">מוצג כאן בלבד. לא נשמר ולא נכנס להורדה.</p>${tbl(['עובד','ת״ז','מה לבדוק'],hot.slice(0,300).map(([x,w])=>[esc(x.name||'בלי שם'),`<bdi>${esc(x.id||'')}</bdi>${window.MosditValidate.badge('id',x.id)}`,esc(w)]))}${hot.length>300?'<p class="note">מוצגות 300 הראשונות.</p>':''}</details>`:''}
      ${staffSum(E[0],'רשימת העובדים')}${staffSum(S[0],'נתוני משרה')}${costHtml}${fundsHtml}${figs}${verb.map(id=>verbHtml(c,id)).join('')}${any||tb||hasTb(c)?bal:''}`;
    verb.forEach(id=>verbBind(b,c,id));
    const mx=b.querySelector('#aumx');if(mx)mx.onchange=()=>{const v=H.num(mx.value);if(v>=100&&v<=200){max=v;recalc(c);store();draw('#aumx')}else{mx.value=max;toast('אפשר בין 100 ל-200 אחוז')}};
    const tbB=b.querySelector('#autb');if(tbB)tbB.onclick=async()=>{const f=await fileOf(c,TB);if(!f){toast('קודם מעלים מאזן בוחן');return}
      tbB.disabled=true;try{box(c).tb=K.balance(await window.TrialBalance.read(f,{readBook:H.readBook,findCol:H.findCol,progress(){}}));if(m.isConnected&&cur()===c&&tab==='calc')draw('#autb')}catch(e){toast(e&&e.user||'לא ניתן לקרוא את מאזן הבוחן');tbB.disabled=false}}}
  /* the verbal report against annex 6 and the payroll reports */
  function verbHtml(c,id){const v=(box(c).v||{})[id]||blank(),y=VERBAL[id],an=D[FIVE].years.includes(y),S=source(c,id),f=(k,i,x,l,num)=>`<input data-vb="${id}|${k}|${i}" value="${esc(x)}" aria-label="${l}, שורה ${i+1}" autocomplete="off" ${num?'inputmode="decimal" dir="ltr" maxlength="15"':'maxlength="80"'}>`;
    const files=[S.V&&['הדוח המילולי',S.V],an&&S.A&&['נספח ו׳',S.A]].filter(Boolean),no=[!S.V&&'הדוח המילולי',an&&!S.A&&'נספח ו׳'].filter(Boolean);
    return `<section class="panel sec" id="vb-${id}"><h2>${esc(D[id].name)} מול שאר הדוחות</h2><p class="note">נתוני חמשת מקבלי השכר הגבוה חייבים להתאים. בדוח המילולי רשום הברוטו השנתי, והוא מושווה לטופס 126.${an?' בנספח ו׳ רשומה עלות השכר באלפי ₪, והיא מושווה לדוח עלות השכר של כל 12 החודשים. מי שלא מופיע באחד המסמכים מקבל בו 0.':''} השמות והסכומים בזיכרון הדף בלבד.</p>
      <p>${files.length?`נקראו מהקובץ: ${files.map(([n,x])=>`${n} (${esc(x.name)}${x.scan?', סריקה':''})`).join(', ')}. לבדוק מול המסמך ולתקן אם צריך.`:''}${no.length?` ${files.length?'לא נקרא':'עוד לא נקרא'}: ${no.join(', ')}. מעלים PDF בלשונית ״מסמכים ולוח בקרה״, או מקלידים כאן.`:''}</p>${v.hand&&files.length?`<button class="btn l" type="button" data-vf data-ask="מה שהוקלד בטבלה" data-askq="להחליף את מה שהוקלד בטבלה במה שנקרא מהקבצים?" data-asky="החלפה">מילוי מחדש מהקבצים</button>`:''}
      <div class="scroll"><table class="rt"><thead><tr><th>שם</th><th>ברוטו שנתי בדוח המילולי, ב-₪</th>${an?'<th>עלות שכר בנספח ו׳, באלפי ₪</th>':''}<th>תוצאה</th></tr></thead><tbody>${v.rows.map((r,i)=>`<tr><td>${f('name',i,r.name,'שם')}</td><td>${f('v',i,r.v,'ברוטו שנתי בדוח המילולי',1)}</td>${an?`<td>${f('a',i,r.a,'עלות בנספח ו׳, באלפי ₪',1)}</td>`:''}<td data-vm="${i}"></td></tr>`).join('')}</tbody></table></div>
      <h3>מספר העובדים</h3><div class="fl"><label class="f">מספר העובדים בדוח המילולי<input data-vb="${id}|n" value="${esc(v.n)}" inputmode="numeric" maxlength="7" autocomplete="off"></label>
      <label class="f">מספר העובדים בטופס 126<input data-vb="${id}|m" value="${esc(v.m)}" inputmode="numeric" maxlength="7" autocomplete="off"></label></div>
      <p class="note">המספר הוא מצטבר: כל מי שקיבל שכר במהלך השנה, כמו בטופס 126.</p><div data-vr role="status"></div></section>`}
  function verbBind(b,c,id){const s=b.querySelector('#vb-'+id),y=VERBAL[id];
    const show=()=>{const X=box(c).x,r=verbalOf(c,id,X),pay=K.payOf(y,X,parsed(c,'f126')),auto=pay.nFrom==='טופס 126',m=s.querySelector(`[data-vb="${id}|m"]`);
      s.querySelectorAll('[data-vm]').forEach(td=>{const k=r.marks[+td.dataset.vm];td.innerHTML=k?`<span class="pill ${k.ok?'on':k.ok===false?'st-blocked':'st-pending'}">${esc(k.t)}</span>`:''});
      m.disabled=auto;m.value=auto?pay.n:((box(c).v||{})[id]||{m:''}).m;
      s.querySelector('[data-vr]').innerHTML=(auto?'<p class="note">המספר בטופס 126 נלקח מהקובץ שהועלה.</p>':'')+(r.issues.length?`<ul class="vlist">${r.issues.map(i=>`<li>${i.l==='bad'?'<b>לתקן:</b> ':'לבדוק: '}${esc(i.t)}</li>`).join('')}</ul>`:'<p>הנתונים תואמים.</p>')};
    const done=()=>{const d=c.docs[id];if(d)d.seen=false;recalc(c);store()};
    s.querySelectorAll('[data-vb]').forEach(e=>e.onchange=()=>{const v=typed(c,id);v.hand=true;
      s.querySelectorAll('[data-vb]').forEach(x=>{const [,k,i]=x.dataset.vb.split('|');if(i!=null)v.rows[+i][k]=x.value;else if(!x.disabled)v[k]=x.value});
      done();show()});
    const again=s.querySelector('[data-vf]');if(again)again.onclick=()=>{fill(c,id,true);done();draw(`[data-vb="${id}|name|0"]`)};show()}
  const hasTb=c=>TB.some(id=>box(c,id).length);

  /* ---------- the score ---------- */
  function score(form,c){const b=form.b,y=A.TYPES[c.type],fin=['fin26','finlast','fin25'];
    b.innerHTML=`<div class="panel"><h2>מהמסמכים לחישוב</h2><p class="note">מעביר קובץ שכבר הועלה אל הטופס שלמטה, במקום לבחור אותו שוב. החישוב עצמו הוא מודל האיתנות הקיים.</p><div class="fl"><label class="f">לאיזו שנה<select id="ausy"><option value="cur">שנה אחרונה</option><option value="prev">שנה קודמת</option></select></label></div><div class="row"><button class="btn g" type="button" data-hand="tf">העברת מאזן הבוחן</button><button class="btn g" type="button" data-hand="rf">העברת הדוח הכספי המבוקר</button><button class="btn l" type="button" data-new data-ask="כל מה שהוקלד בטופס ולא נשמר בתיק">התחלה מחדש</button></div>
      ${y.docs.includes('tb26')||y.docs.includes('tbnow')?'':'<p class="note">מאזן בוחן לא נדרש להגשה בסוג הבדיקה הזה, אבל הוא ממלא את רוב הסעיפים בחישוב. מעלים אותו בלשונית ״מסמכים ולוח בקרה״, או בוחרים אותו ישירות בטופס.</p>'}</div><div id="aus"></div>`;
    const s=b.querySelector('#aus');
    const save=async(topic,label,value,detail,inputs)=>{const done=await H.saveCalc(topic,label,value,detail,inputs);if(done){c.score={value:String(value).slice(0,40),at:today()};store()}return done};
    const topic={id:'strength',cat:'fin',name:'מודל איתנות',sub:true,typed:on=>{form.dirty=on}};s.dataset.keep='1';
    window.MosditCalcs.strength(s,topic,{...H,saveCalc:save});
    /* the saved list may have changed while the form was away */
    form.back=()=>{const l=s.querySelector('#hist');if(l){const d=document.createElement('div');d.innerHTML=H.topicHist(topic);const n=d.querySelector('#hist');if(n)l.replaceWith(n)}s.querySelectorAll('dialog[open]').forEach(d=>d.close())};
    b.querySelector('[data-new]').onclick=()=>{dropForm(c.id);window.MosditApp.route()};
    const kind=s.querySelector('#fk'),name=s.querySelector('#fn');name.value=c.name.slice(0,80);
    const want=/unique/.test(c.type)?'tarbuti':['old','new'].includes(c.type)?'mukar':'';if(want&&[...kind.options].some(o=>o.value===want))kind.value=want;
    b.querySelectorAll('[data-hand]').forEach(x=>x.onclick=async()=>{const isTb=x.dataset.hand==='tf',f=await fileOf(c,isTb?TB:fin);if(!f){toast(isTb?'עוד לא הועלה מאזן בוחן':'עוד לא הועלה דוח כספי מבוקר');return}
      const to=s.querySelector('#'+x.dataset.hand),ty=s.querySelector('#ty'),v=b.querySelector('#ausy').value;if(ty.value!==v){ty.value=v;ty.dispatchEvent(new Event('change',{bubbles:true}))}
      const dt=new DataTransfer();dt.items.add(f);to.files=dt.files;const det=to.closest('details');if(det)det.open=true;to.dispatchEvent(new Event('change',{bubbles:true}));to.scrollIntoView({block:'center'})})}
  draw()}

window.MosditCalcs.audit=audit;
window.MosditAudit={reset};
})();
