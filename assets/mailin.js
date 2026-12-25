/* mailin.js: from an email or a document to a task (route #mailin, M-165).
   1. A file or pasted text: read here in the browser with the rules of mailparse.js. Nothing is sent.
   2. An address for each institution (supabase/mail-in.sql and workers/mail-in): forwarded mail waits here as a suggestion.
      Until that is installed and the domain is connected, only part 1 is shown.
   Either way nothing becomes a task before a person looks at it and confirms. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const M=window.MosditMail,toast=t=>MosditAuth.toast(t);
const today=()=>M.dayOf(new Date()),show=s=>s.split('-').reverse().join('/'),isDay=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'');
const insts=()=>((MosditAuth.profile()||{}).institutions||[]).filter(i=>i&&i.code);
const iname=c=>{const i=insts().find(x=>String(x.code)===String(c));return i?i.name:c?'סמל '+c:''};
const missing=e=>['PGRST202','42883'].includes(e&&e.code);
const hash=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const ERR=[[/not active/,'הכתובות עוד לא פעילות.'],[/too wide/,'אי אפשר לאשר שירות מייל ציבורי שלם. כתבו כתובת מלאה.'],[/bad senders/,'אחת הכתובות לא תקינה. כתבו כתובת בכל שורה, עד 30 כתובות.'],[/request limit/,'הגעת למספר ההחלפות המרבי ליום. נסו שוב מחר.'],[/institution not licensed/,'המוסד לא כלול ברישיון. להוספה פונים למנהל המערכת.']];
const heb=e=>{const x=ERR.find(([r])=>r.test((e&&e.message)||''));return x?x[1]:MosditAuth.heb(e)};
const REMIND=[['','בלי תזכורת'],['1','יום לפני'],['3','3 ימים לפני'],['7','שבוע לפני'],['14','שבועיים לפני']];
let server=null,turn=0;   // the last answer of mail_in_list

/* ---------- reading a file or a text ---------- */
async function pdf(buf,progress){const R=MosditReaders,l=await R.pdfLines(buf,{scan:true,progress});
  let out='',last=null;for(const x of l){const s=x.items.map(i=>i.s).join(' ');out+=(last&&(last.page!==x.page||last.y-x.y>2.2*Math.max(x.h,last.h))?'\n\n':'\n')+s;last=x}return out}
async function readFile(file,progress){
  const R=MosditReaders;if(file.size>R.MAX)throw R.fail('big','הקובץ גדול מ-20 MB. אפשר להעתיק את הטקסט לכאן.');
  const buf=await file.arrayBuffer(),u=new Uint8Array(buf),k=R.kind(buf);
  if(k==='pdf')return {subject:'',text:await pdf(buf,progress),date:'',id:'',from:'',origin:'',unread:[],read:1,name:file.name};
  if(k==='xls')throw R.fail('type',/\.msg$/i.test(file.name)?'קובץ msg של Outlook לא נקרא. אפשר לשמור את המייל כ-eml, או להעתיק את הטקסט שלו לכאן.':'אפשר לקרוא קובץ מייל (eml), PDF או טקסט.');
  if(k==='xlsx')throw R.fail('type','אפשר לקרוא קובץ מייל (eml), PDF או טקסט. מקובץ Word אפשר להעתיק את הטקסט לכאן.');
  if(/\.eml$/i.test(file.name)||M.isMail(u)){
    const m=M.parse(u),unread=[];let read=0,text=m.text;
    for(const f of m.files){const b=f.bytes.buffer;
      if(f.bytes.length&&R.kind(b)==='pdf'){try{text+='\n\n'+await pdf(b,progress);read++;continue}catch(e){}}
      unread.push(f.name)}
    return {...m,text,unread,read,name:''}}
  let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(u)}catch(e){text=new TextDecoder('windows-1255').decode(u)}
  return {subject:'',text,date:'',id:'',from:'',origin:'',unread:[],read:0,name:file.name}}

/* ---------- a suggestion, to correct and confirm ---------- */
/* x: {key,title,due,dates,inst,by,from,origin,note:[...]} */
function card(x,n,waiting){
  const L=insts(),opened=MosditApp.tasks().some(t=>t.key===x.key),ds=(x.dates||[]).filter(d=>d&&isDay(d.d));
  const why={code:'לפי סמל המוסד שבמסמך',name:'לפי שם המוסד שבמסמך',amuta:'לפי מספר העמותה שבמסמך',box:'לפי הכתובת שאליה נשלח'}[x.by];
  return `<form class="panel sec mi-card" data-c="${n}" novalidate>
   <h2>${waiting?'הצעה למשימה':'מה נמצא'}</h2>
   ${x.from?`<p class="note">נשלח מ-<span dir="ltr">${esc(x.from)}</span>${x.origin&&x.origin!==x.from?`, במקור מ-<span dir="ltr">${esc(x.origin)}</span>`:''}${x.at?' · '+esc(new Date(x.at).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'})):''}</p>`:''}
   ${(x.note||[]).map(t=>`<p class="unote">${esc(t)}</p>`).join('')}
   <label class="f">מה צריך לעשות<input data-f="title" maxlength="160" value="${esc(x.title)}"></label>
   <div class="fl sec">${L.length?`<label class="f">מוסד<select data-f="inst"><option value="">לא שייך למוסד אחד</option>${L.map(i=>`<option value="${esc(i.code)}" ${String(i.code)===String(x.inst)?'selected':''}>${esc(i.name)} (${esc(i.code)})</option>`).join('')}</select>${x.inst&&why?`<small>${why}</small>`:''}</label>`:''}
    <label class="f">עד מתי<input data-f="due" type="date" value="${esc(x.due||'')}"></label>
    ${server?`<label class="f">תזכורת במייל<select data-f="remind">${REMIND.map(([v,t])=>`<option value="${v}" ${v==='3'?'selected':''}>${t}</option>`).join('')}</select></label>`:''}</div>
   ${ds.length?`<div class="sec" role="group" aria-label="תאריכים שנמצאו"><span class="note">${x.due?'המועד המוצע מסומן. בדקו אותו מול המסמך, ואפשר לבחור תאריך אחר:':'נמצאו תאריכים, אבל לא ברור מי מהם הוא המועד. בחרו:'}</span>
    <ul class="mi-dates">${ds.map(d=>`<li><button class="btn g" type="button" data-d="${esc(d.d)}" aria-pressed="${d.d===x.due}">${esc(show(d.d))}</button><span>${esc(d.ctx)}${d.calc?' <small>(נספר מיום המייל, בלי חגים)</small>':''}</span></li>`).join('')}</ul></div>`
    :'<p class="note">לא נמצא תאריך. אפשר לבחור מועד ביד, או לפתוח משימה בלי מועד.</p>'}
   ${opened?'<p class="unote">כבר נפתחה משימה מהמסמך הזה. פתיחה נוספת תעדכן אותה.</p>':''}
   <div class="row sec"><button class="btn" type="submit">${opened?'עדכון המשימה':'פתיחת משימה'}</button>${waiting?'<button class="btn g" type="button" data-skip data-ask="ההצעה">לא רלוונטי</button>':'<button class="btn g" type="button" data-cancel>ביטול</button>'}</div></form>`}
function wire(f,x,done){
  const q=s=>f.querySelector(s),due=q('[data-f=due]'),mark=()=>f.querySelectorAll('[data-d]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.d===due.value));
  f.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>{due.value=b.dataset.d;mark()});due.onchange=mark;
  f.onsubmit=async e=>{e.preventDefault();const title=q('[data-f=title]').value.trim(),inst=q('[data-f=inst]')?q('[data-f=inst]').value:'',rem=q('[data-f=remind]')?q('[data-f=remind]').value:'';
    if(!title){toast('כתבו מה צריך לעשות');q('[data-f=title]').focus();return}
    const b=q('[type=submit]');b.disabled=true;
    const name=(title+(inst&&insts().length>1?' · '+iname(inst):'')).slice(0,200);
    const ok=await MosditApp.putTask({kind:'task',key:x.key,name,src:'mail',done:false,due:due.value||'',...(inst?{inst}:{}),...(rem&&due.value?{remind:+rem}:{}),ts:Date.now()});
    if(!ok){b.disabled=false;return}
    toast('המשימה נפתחה');await done(true)};
  const no=q('[data-skip]')||q('[data-cancel]');no.onclick=()=>{no.disabled=true;done(false)}}

/* ---------- the screen ---------- */
function page(m){
  let found=null,run=0;
  m.innerHTML=`<h1>קליטת מייל ומסמכים</h1><p class="lead">מייל, חוזר או דרישה הופכים למשימה עם מועד. המערכת מציעה, ואתם בודקים ומאשרים.</p>
  <div id="mi-wait"></div>
  <form class="panel" id="mi-in" novalidate><h2>מקובץ או מטקסט</h2><p class="note">הקריאה נעשית במחשב או בטלפון שלך. הקובץ והטקסט לא נשלחים ולא נשמרים.</p>
   <div class="fl"><label class="f">קובץ מייל (eml), PDF או טקסט<input id="mi-f" type="file" accept=".eml,.pdf,.txt,message/rfc822,application/pdf,text/plain"></label></div>
   <label class="f sec">או טקסט שהעתקתם<textarea id="mi-t" rows="4" maxlength="100000"></textarea></label>
   <div class="row"><button class="btn" type="submit">קריאה</button></div><p class="msg" id="mi-m" role="status"></p></form>
  <div id="mi-out"></div><div id="mi-box"></div>`;
  const q=s=>m.querySelector(s),msg=(t,bad)=>{const e=q('#mi-m');e.textContent=t;e.setAttribute('role',bad?'alert':'status')};
  const clear=()=>{found=null;q('#mi-out').innerHTML='';q('#mi-t').value='';q('#mi-f').value='';msg('')};
  async function read(file){const me=++run,b=q('#mi-in [type=submit]');b.disabled=true;q('#mi-out').innerHTML='';msg('קורא…');
    try{const t=q('#mi-t').value,x=file?await readFile(file,(a,n)=>{if(me===run&&m.isConnected)msg(`קורא עמוד סרוק ${a} מתוך ${n}…`)}):{subject:'',text:t,date:'',id:'',from:'',origin:'',unread:[],read:0,name:''};
      if(me!==run||!m.isConnected)return;
      if(!(x.text||'').trim()&&!x.subject){msg('לא נמצא טקסט לקריאה.',true);return}
      const s=M.suggest(x,insts(),today()),note=[];
      if(x.unread.length)note.push('קבצים מצורפים שלא נקראו, וכדאי לפתוח אותם: '+x.unread.join(', '));
      if(s.insts.length>1)note.push('נמצאו כמה מוסדות: '+s.insts.map(i=>i.name).join(', ')+'. בחרו מוסד.');
      if(x.date)note.push('תאריך המייל: '+show(x.date));
      found={key:'m-'+(await hash(x.id||x.subject+'\n'+x.text)).slice(0,24),title:s.title,due:s.due,dates:s.dates.slice(0,8),inst:s.insts.length===1?s.insts[0].code:insts().length===1?insts()[0].code:'',by:s.insts.length===1?s.by:'',from:x.from,origin:x.origin,note};
      if(me!==run||!m.isConnected)return;
      msg('');q('#mi-out').innerHTML=card(found,'new');const f=q('#mi-out form');wire(f,found,async()=>{clear();q('#mi-f').focus()});
      f.scrollIntoView({block:'start'});f.querySelector('[data-f=title]').focus({preventScroll:true})}
    catch(e){if(me===run&&m.isConnected)msg(e&&e.user||'אי אפשר לקרוא את הקובץ. אפשר להעתיק את הטקסט לכאן.',true)}
    finally{if(me===run)b.disabled=false}}
  q('#mi-f').onchange=e=>{if(e.target.files[0])read(e.target.files[0])};
  q('#mi-in').onsubmit=e=>{e.preventDefault();const f=q('#mi-f').files[0];if(!f&&!q('#mi-t').value.trim()){msg('בחרו קובץ או הדביקו טקסט.',true);return}read(q('#mi-t').value.trim()?null:f)};
  const reload=async()=>{const me=++turn;try{const r=await Backend.mailList();if(me!==turn)return;server=r}catch(e){if(me!==turn)return;server=null;if(!missing(e)&&m.isConnected)q('#mi-wait').innerHTML=`<p class="unote">אי אפשר לטעון את המיילים שמחכים: ${esc(heb(e))}</p>`}
    if(m.isConnected&&server){waiting();boxes()}};

  /* mail that arrived at the address */
  function waiting(){const D=server.drafts||[],w=q('#mi-wait');
    w.innerHTML=D.length?`<div class="sec"><h2>מחכה לאישור שלך (${D.length})</h2>${D.map((d,i)=>d.kind==='confirm'
      ?`<div class="panel sec mi-card" data-g="${esc(d.id)}"><h2>Gmail מבקש אישור להעברה אוטומטית</h2><p>הבקשה הגיעה לכתובת של ${esc(iname(d.inst)||'כלל המוסדות')}. אשרו רק אם אתם הגדרתם עכשיו העברה ב-Gmail.${d.title?` <br><small dir="auto">${esc(d.title)}</small>`:''}</p>
        <div class="row">${/^https:\/\/(mail|mail-settings)\.google\.com\//.test(d.link||'')?`<a class="btn" href="${esc(d.link)}" target="_blank" rel="noopener noreferrer">לאישור באתר של Google</a>`:''}<button class="btn g" type="button" data-gone="${esc(d.id)}" data-ask="ההודעה">הסרה מהרשימה</button></div></div>`
      :card(draft(d),i,true)).join('')}</div>`:'';
    const end=async id=>{try{await Backend.mailDone(id)}catch(e){toast(heb(e))}await reload()};
    w.querySelectorAll('form[data-c]').forEach(f=>{const d=D[+f.dataset.c];wire(f,draft(d),()=>end(d.id))});
    w.querySelectorAll('[data-gone]').forEach(b=>b.onclick=()=>end(b.dataset.gone))}
  const draft=d=>({key:'m-'+d.id,title:d.title||'',due:isDay(d.due)&&d.due>=today()?d.due:'',dates:d.dates,inst:d.inst,by:'box',from:d.from,origin:d.origin,at:d.at,
    note:d.files?[d.files===1?'למייל צורף קובץ שלא נקרא. המועד עשוי להופיע רק בו: פתחו אותו מתיבת המייל, או העלו אותו למטה.':`למייל צורפו ${d.files} קבצים שלא נקראו. המועד עשוי להופיע רק בהם: פתחו אותם מתיבת המייל, או העלו אותם למטה.`]:[]});

  /* the addresses */
  function boxes(){const b=q('#mi-box');if(!server.address){b.innerHTML='';return}
    const [local,dom]=server.address.split('@'),have=server.boxes||[],rows=[...insts().map(i=>({inst:String(i.code),name:i.name})),{inst:'',name:insts().length?'כמה מוסדות יחד':'הכתובת שלי'}];
    have.forEach(h=>{if(!rows.some(r=>r.inst===h.inst))rows.push({inst:h.inst,name:'סמל '+h.inst+' (לא ברישיון)',out:true})});
    b.innerHTML=`<div class="sec"><h2>כתובת מייל לקליטה</h2><p class="note">מייל שתעבירו לכתובת יופיע כאן כהצעה למשימה. נקלט רק מייל משולח שברשימה, והכתובת סודית: מי שמכיר אותה ונמצא ברשימה יכול לשלוח. בשרת נשמרים הנושא, השולח והשורות שליד התאריכים, עד 30 יום. גוף המייל והקבצים לא נשמרים.</p>
     <ul class="ulist">${rows.map(r=>{const h=have.find(x=>x.inst===r.inst),a=h&&`${local}+${h.code}@${dom}`;
      return `<li class="urow" data-b="${esc(r.inst)}"><div class="uinfo"><h3>${esc(r.name)}</h3>${h?`<span class="uemail" dir="ltr">${esc(a)}</span>
        <details><summary>שולחים מורשים (${h.senders.length})</summary><label class="f">כתובת בכל שורה. לדומיין שלם כותבים @ ואחריו הדומיין<textarea rows="3" dir="ltr" data-s>${esc(h.senders.join('\n'))}</textarea></label><div class="row"><button class="btn g" type="button" data-save>שמירת הרשימה</button></div></details>`:'<small>עוד לא נפתחה כתובת.</small>'}</div>
       <div class="uact">${h?`<button class="btn" type="button" data-copy="${esc(a)}">העתקת הכתובת</button>${r.out?'':'<button class="btn g" type="button" data-act="open" data-new>החלפת הכתובת</button>'}<button class="btn g" type="button" data-act="close" data-ask="הכתובת">ביטול הכתובת</button>`:'<button class="btn" type="button" data-act="open">פתיחת כתובת</button>'}</div></li>`}).join('')}</ul>
     <details class="sec"><summary>איך מעבירים אוטומטית מ-Gmail</summary><ol class="vlist"><li>ב-Gmail במחשב: הגדרות, „העברה ו-POP/IMAP”, „הוספת כתובת להעברה”, ומדביקים את הכתובת.</li><li>Google שולח בקשת אישור. היא תופיע במסך הזה, ומאשרים אותה.</li><li>יוצרים מסנן לפי השולח, למשל משרד החינוך, ובוחרים בו „העברה אל” הכתובת. כך עובר רק מה שבחרתם, ולא כל התיבה.</li><li>מוסיפים את השולח המקורי לרשימת המורשים.</li></ol></details></div>`;
    b.querySelectorAll('[data-b]').forEach(li=>{const inst=li.dataset.b,go=async(el,act,s)=>{el.disabled=true;try{await Backend.mailBox(inst,act,s);toast(act==='close'?'הכתובת בוטלה':act==='open'?'הכתובת מוכנה':'נשמר');await reload()}catch(e){el.disabled=false;toast(heb(e))}};
      li.querySelectorAll('[data-act]').forEach(x=>{let armed=false;x.onclick=()=>{if('new' in x.dataset&&!armed){armed=true;x.textContent='ללחוץ שוב: הכתובת הקודמת תפסיק לעבוד';return}go(x,x.dataset.act)}});
      const sv=li.querySelector('[data-save]');if(sv)sv.onclick=()=>go(sv,'senders',li.querySelector('[data-s]').value.split(/[\s,;]+/).filter(Boolean));
      const c=li.querySelector('[data-copy]');if(c)c.onclick=()=>MosditExport.copy(c.dataset.copy,'הכתובת הועתקה')})}
  reload()}

window.MosditMailIn=Object.freeze({page,reset(){server=null;turn++},
  /* how many wait, for the dashboard. 0 when not installed */
  async waiting(){const me=turn;try{const r=await Backend.mailList();if(me!==turn)return 0;server=r;return (server.drafts||[]).length}catch(e){return 0}}});
})();
