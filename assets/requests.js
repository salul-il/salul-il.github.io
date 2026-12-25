/* requests.js: requests inside an organization. Two screens:
   expenses: activities that need approval first, expenses and approval to pay them, contracts and reports that need
             approval, and the list of transfers.
   upkeep:   supply orders, calls to the caretaker, and an overview for the manager.
   Who sees, approves and pays is decided in the database (supabase/requests.sql). The buttons here only follow it.
   A file is read in the browser: an invoice fills the form, and every file gives a fingerprint (SHA-256). Only the
   fingerprint is sent, so whoever approves can check that they hold the same file. The file itself is never sent.
   An approval here is internal to the institution. It is not an electronic signature, and the screens say so (LAW). */
(function(){
"use strict";
const KIND={activity:'פעילות',expense:'הוצאה',contract:'חוזה',report:'דיווח',order:'הזמנה',repair:'קריאה'};
const DOC={invoice:'חשבונית מס',demand:'דרישת תשלום או חשבון עסקה',receipt:'קבלה',none:'עוד אין מסמך'};
const PAY={supplier:'תשלום לספק',me:'החזר למי שהגיש',none:'כבר שולם, לרישום בלבד'};
const ST={recorded:'רשומה',submitted:'מחכה לאישור',returned:'הוחזרה לתיקון',rejected:'לא אושרה',approved:'אושרה',paid:'שולמה',ordered:'הוזמנה',open:'פתוחה',in_progress:'בטיפול',done:'הסתיימה',cancelled:'בוטלה'};
const STEP={record:'נרשמה',submit:'נשלחה',change:'עודכנה',approve:'אושרה',return:'הוחזרה לתיקון',reject:'לא אושרה',pay:'סומנה כשולמה',unpay:'סימון התשלום בוטל',invoice:'נוסף מספר חשבונית מס',cancel:'בוטלה',ordered:'הוזמנה מהספק',start:'התחיל טיפול',done:'הסתיימה',reopen:'נפתחה מחדש',assign:'נקבע מטפל',note:'הערה'};
const ONCE={contract:'נחתם מול הצד השני',report:'הוגש'};   // what "done" means for a paper that was approved
const PAPER=['contract','report'],stName=r=>r.status==='done'&&ONCE[r.kind]||ST[r.status],stepName=(r,a)=>a==='done'&&ONCE[r.kind]||STEP[a]||a;
const LAW='זהו אישור פנימי של המוסד, שנרשם במערכת עם שם המאשר, התאריך והשעה. הוא לא חתימה אלקטרונית לפי החוק, ולא מחליף חתימה על חוזה מול הצד השני או חתימה שהבנק או רשות דורשים.';
/* the fingerprint of a file: the same file always gives the same one, and any change gives another */
const HASHMAX=60*1048576;
async function mark(file){if(file.size>HASHMAX)throw Object.assign(new Error('big'),{user:'הקובץ גדול מ-60 MB. בחרו קובץ קטן יותר.'});
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))].map(b=>b.toString(16).padStart(2,'0')).join('')}
const short=h=>h.slice(0,12).toUpperCase().replace(/(.{4})(?=.)/g,'$1-');
const CLOSED=['paid','done','cancelled','rejected','recorded'],EDIT=['recorded','submitted','returned','open'];
/* made once: a formatter is slow to make, and a long list asks for thousands of dates */
const DAYF=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'}),WHENF=new Intl.DateTimeFormat('he-IL',{dateStyle:'short',timeStyle:'short'});
const today=()=>DAYF.format(new Date());
const day=v=>v?String(v).slice(0,10).split('-').reverse().join('/'):'';
const when=v=>{const d=new Date(v||NaN);return isNaN(d)?'—':WHENF.format(d)}; // format() throws on a date that cannot be read
const money=v=>String(v??'').replace(/[₪,\s]/g,'');
const moneyOk=v=>/^\d{1,8}(\.\d{1,2})?$/.test(money(v))&&+money(v)>0;

/* ---------- which of the two screens the user has ---------- */
let mods=[],need2fa=false,wait={};
async function load(){try{const r=await Backend.reqModules();mods=r.modules||[];need2fa=!!r.need_2fa;wait=r.waiting||{}}catch(e){mods=[];need2fa=false;wait={}}return mods.length>0||need2fa}
const has=id=>mods.includes(id)||need2fa;
let view={};   // chosen tab, institution and period on each screen
const reset=()=>{mods=[];need2fa=false;wait={};view={}};

const ERR=[[/changed meanwhile/,'הבקשה השתנתה בינתיים. הרשימה עודכנה, בדקו שוב.'],[/your own request/,'אי אפשר לאשר בקשה שכתבת או שינית. מי שמעליך מאשר אותה.'],[/above approves/,'אין לך הרשאה לאשר את הבקשה הזו.'],
  [/activity not approved/,'הפעילות עוד לא אושרה, ולכן אי אפשר לרשום או לאשר עליה הוצאה.'],[/has approved expenses/,'כבר אושרו הוצאות לפעילות הזו. קודם מחזירים אותן.'],[/has expenses/,'רשומות הוצאות לפעילות הזו. קודם מבטלים אותן.'],
  [/org_requests_doc/,'המסמך הזה כבר רשום: אותו ספק, אותו סוג ואותו מספר.'],[/note missing/,'כתבו הסבר קצר בשדה ההערה.'],[/document missing/,'כדי לשלוח לתשלום צריך חשבונית, דרישת תשלום או קבלה, ומי יקבל את התשלום.'],
  [/bad date/,'התאריך לא תקין, או שעוד לא הגיע.'],[/bad amount/,'הסכום לא תקין.'],[/items missing/,'מלאו שם לכל פריט.'],[/title missing/,'מלאו תיאור.'],[/supplier missing/,'מלאו את שם הספק.'],[/too long/,'אחד השדות ארוך מדי.'],
  [/file differs/,'הקובץ שבחרת אינו הקובץ שנשלח לאישור. הבקשה לא אושרה.'],[/file missing/,'בחרו את קובץ החוזה, כדי שיהיה ברור איזה נוסח אושר.'],[/other side missing/,'מלאו את שם הצד השני או הגוף.'],
  [/locked/,'אי אפשר לעשות את זה במצב הנוכחי של הבקשה.'],[/not allowed/,'אין לך הרשאה לפעולה הזו.']];
const heb=e=>{const m=(e&&e.message)||'',x=ERR.find(([r])=>r.test(m));return x?x[1]:MosditAuth.heb(e)};

/* ---------- reading an invoice: which document it is, its number, date and total ---------- */
const DOCS=[['invoice',/חשבונית\s*מס/],['demand',/דריש[הת]\s*ל?תשלום|חשבונ(?:ית)?\s*עסקה|חשבון\s*פרופורמה/],['receipt',/קבלה/]];
function readDoc(lines){
  const L=lines.map(x=>String(x).replace(/[״”“]/g,'"').replace(/[׳’]/g,"'").replace(/'+"+'*|"+'+|''+/g,'"').replace(/\s+/g,' ').trim()).filter(Boolean),out={};let at=-1;
  /* the title comes first; later mentions (a tax invoice will follow, by demand number...) do not count */
  for(let i=0;i<L.length&&at<0;i++){if(/(אינ[הו]|לא|אין)\s.{0,12}חשבונית|תישלח|תשלח|יופק|תופק/.test(L[i]))continue;
    const h=DOCS.map(([k,r])=>[k,L[i].search(r)]).filter(x=>x[1]>=0).sort((a,b)=>a[1]-b[1])[0];if(h){out.doc_kind=h[0];at=i}}
  const nums=s=>(s.replace(/\d{1,2}[.\/\-]\d{1,2}[.\/\-]\d{2,4}/g,' ').match(/\d{2,12}/g)||[]);
  if(at>=0){const n=nums(L[at].slice(L[at].search(DOCS.find(d=>d[0]===out.doc_kind)[1])))[0]||nums(L[at])[0];if(n)out.doc_no=n}
  if(!out.doc_no)for(const l of L){const m=l.match(/(?:חשבונית|דרישה|קבלה|מסמך)\s*(?:מס'|מספר|מס\.?)?\s*:?\s*(\d{2,12})/);if(m){out.doc_no=m[1];break}}
  for(const l of L){const m=l.match(/\b(\d{1,2})[.\/\-](\d{1,2})[.\/\-](\d{4}|\d{2})\b/);if(m){const y=m[3].length===2?'20'+m[3]:m[3],d=`${y}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`,t=new Date(d+'T00:00:00Z');
    if(!isNaN(t)&&t.toISOString().slice(0,10)===d&&d<=today()){out.date=d;break}}}
  const total=r=>{for(const l of L)if(r.test(l)){const v=(l.match(/\d[\d,]*\.\d{2}\b/g)||l.match(/\d[\d,]*/g)||[]).map(money).filter(moneyOk);if(v.length)return v.sort((a,b)=>b-a)[0]}};
  const a=total(/סה"?כ\s*(?:סכום\s*)?לתשלום|לתשלום\s*:/)||total(/סה"?כ\s*(?:כולל|כללי)|כולל\s*מע"?מ|^כולל\s*:?\s*₪?\s*\d[\d,]*\.\d{2}(?!\d)/);if(a)out.amount=a;
  return out}
/* a PDF, also a scanned one, or a photo. scanned: it was read from a picture, where a digit may be read wrong */
const isPhoto=f=>/^image\//.test(f.type)||/\.(jpe?g|png|webp|hei[cf])$/i.test(f.name);
async function readFileDoc(file,progress){
  const R=MosditReaders;if(file.size>R.MAX)throw R.fail('big','הקובץ גדול מ-20 MB. בחרו קובץ קטן יותר, או מלאו את הפרטים ביד.');
  let lines,scanned=true;
  if(isPhoto(file))lines=await R.imageLines(file,{side:3000,up:3});   // enough for small print, and light enough for a phone
  else{const buf=await file.arrayBuffer();if(R.kind(buf)!=='pdf')throw R.fail('type','אפשר לקרוא קובץ PDF או תמונה. את הפרטים אפשר למלא ביד.');
    lines=await R.pdfLines(buf);if(!lines.length&&lines.blank)lines=await R.pdfLines(buf,{scan:true,progress});scanned=lines.scanned.length>0}
  return {...readDoc(lines.map(l=>l.items.map(i=>i.s).join(' '))),scanned}}
/* the photo in a size for the screen. A data address, because the site's policy allows pictures only from itself */
async function small(file){const b=await createImageBitmap(file),k=Math.min(1,1100/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=Math.round(b.width*k);c.height=Math.round(b.height*k);
  c.getContext('2d').drawImage(b,0,0,c.width,c.height);b.close();return c.toDataURL('image/jpeg',.75)}
/* a photo that was taken from inside the site may be nowhere else, so the same file is handed back as it is */
function keep(file){const u=URL.createObjectURL(file),a=document.createElement('a');a.href=u;a.download=`חשבונית-${today()}.${(/\.(\w+)$/.exec(file.name)||[,'jpg'])[1]}`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}

/* ---------- screen ---------- */
async function screen(mod,m,t,H){
  const {esc,ils,toast,topicHead}=H,v=view[mod]=view[mod]||{tab:'',org:'',all:false};
  const lead=topicHead(t);
  if(!mods.includes(mod)){m.innerHTML=lead+'<div class="empty">למנהל ולגורם חיצוני צריך אימות דו-שלבי כדי לראות את הבקשות.<br><a href="#account">הפעלת אימות דו-שלבי</a></div>';return}
  m.innerHTML=lead+'<div id="rq"><p class="note">טוען…</p></div>';
  let D=null,edit=null,picked={};   // picked: request id to the fingerprint of the file the approver chose
  const box=m.querySelector('#rq'),org=id=>D.orgs.find(o=>o.id===id)||{},row=id=>D.rows.find(r=>r.id===id);
  const fetchAll=async()=>{D=await Backend.reqList(mod,v.all?null:new Date(Date.now()-365*864e5).toISOString().slice(0,10));picked={};wait[mod]=D.rows.filter(askable).length};
  const refresh=async keep=>{try{await fetchAll()}catch(e){if(box.isConnected)box.innerHTML=`<div class="empty">${esc(heb(e))}</div>`;return}if(box.isConnected)draw(keep)};
  const askable=r=>acts(r).some(x=>x[0]==='approve');
  const writable=()=>D.orgs.filter(o=>o.write),many=()=>D.orgs.length>1;
  const mineOnly=()=>D.rows.filter(r=>!v.org||r.org===v.org);
  const title=r=>r.data.title||(r.data.items||[]).map(i=>i.name+(i.qty?' ('+i.qty+')':'')).join(', ');

  /* what the signed-in user may do with a request now: [action, label, needs a note] */
  function acts(r){const o=org(r.org),a=[],can=o.write;if(!can)return a;
    const judge=mod==='expenses'?o.top:o.manages;
    if(r.kind!=='repair'&&judge){
      if(r.status==='submitted'){if(!r.own)a.push(['approve',r.kind==='expense'?'אישור לתשלום':'אישור']);a.push(['return','החזרה לתיקון',1],['reject','דחייה',1])}
      if(r.status==='approved')a.push(['return','ביטול האישור',1])}
    if(r.kind==='expense'&&o.pays){if(r.status==='approved')a.push(['pay','סימון כשולם']);if(r.status==='paid')a.push(['unpay','ביטול הסימון',1])}
    if(PAPER.includes(r.kind)&&(r.mine||o.pays)){if(r.status==='approved')a.unshift(['done',r.kind==='contract'?'נחתם מול הצד השני':'הוגש']);if(r.status==='done')a.push(['reopen','ביטול הסימון',1])}
    if(r.kind==='order'){if(r.status==='approved')a.push(['ordered','הוזמן מהספק']);if(r.status==='ordered')a.push(['done','התקבל'])}
    if(r.kind==='repair'){if(r.status==='open')a.push(['start','אני מטפל']);if(['open','in_progress'].includes(r.status))a.push(['done','הטיפול הסתיים']);if(r.status==='done')a.push(['reopen','פתיחה מחדש',1])}
    if(r.kind==='expense'&&r.data.doc_kind==='demand'&&!r.data.invoice_no&&['approved','paid'].includes(r.status)&&(r.mine||o.pays))a.push(['invoice','הוספת חשבונית מס']);
    if(r.mine&&EDIT.includes(r.status)&&!((r.kind==='expense'||PAPER.includes(r.kind))&&r.status==='submitted'&&judge&&r.by!==D.me))a.push(['edit','עריכה']);
    if(r.mine&&[...EDIT,'in_progress'].includes(r.status))a.push(['cancel','ביטול הבקשה']);
    if(approvalOf(r))a.push(['record','אישור להדפסה']);
    if(mod==='upkeep'&&!['cancelled','rejected'].includes(r.status))a.push(['note','הוספת הערה',1]);
    return a}
  /* the approval that holds now, or nothing */
  const approvalOf=r=>['approved','paid','ordered','done'].includes(r.status)?r.steps.filter(s=>s.action==='approve').pop():null;
  /* things worth a second look before approving */
  function warns(r){const w=[],d=r.data;if(['cancelled','rejected'].includes(r.status))return w;
    const twin=d.file_hash&&D.rows.find(x=>x.id!==r.id&&x.data.file_hash===d.file_hash&&!['cancelled','rejected'].includes(x.status));if(twin)w.push(`אותו קובץ צורף גם לבקשה אחרת: ${KIND[twin.kind]}, ${title(twin)}.`);
    if(r.kind==='contract'&&!d.until)w.push('לא נרשם תאריך סיום לחוזה.');
    if(r.kind==='report'){if(!d.file_hash)w.push('לא צורפה טביעה של קובץ, ולכן אי אפשר לדעת איזה נוסח מאושר.');if(d.date&&d.date<today())w.push('מועד ההגשה כבר עבר.')}
    if(r.kind!=='expense')return w;
    if(!r.activity)w.push('ההוצאה לא שייכת לפעילות שאושרה מראש.');
    const a=r.activity&&row(r.activity);if(a&&a.used>a.amount)w.push(`לפעילות אושרו ${ils(a.amount)}, ונרשמו הוצאות של ${ils(a.used)}.`);
    if(d.doc_kind==='demand'&&!d.invoice_no)w.push('יש דרישת תשלום, ועוד חסרה חשבונית מס.');return w}
  function facts(r){const d=r.data,x=[];
    if(many())x.push(org(r.org).name);
    if(r.kind==='activity')x.push(d.category,d.part&&'על חשבון '+d.part,d.date&&'בתאריך '+day(d.date),r.used?'נרשמו הוצאות '+ils(r.used):'');
    if(r.kind==='expense')x.push(d.supplier,day(d.date),DOC[d.doc_kind]+(d.doc_no?' '+d.doc_no:''),d.invoice_no&&'חשבונית מס '+d.invoice_no,PAY[d.pay_to],r.activity_title?'פעילות: '+r.activity_title:d.part&&'על חשבון '+d.part,r.paid_on&&'שולם ב-'+day(r.paid_on));
    if(r.kind==='contract')x.push('מול '+d.supplier,d.date&&'מ-'+day(d.date),d.until&&'עד '+day(d.until));
    if(r.kind==='report')x.push('מוגש ל: '+d.supplier,d.date&&'להגשה עד '+day(d.date));
    if(d.file_hash)x.push('טביעת קובץ '+short(d.file_hash));
    if(r.kind==='order')x.push(d.date&&'נדרש עד '+day(d.date));
    if(r.kind==='repair')x.push(d.place,r.handler&&'מטפל: '+(r.handler_name||'ללא שם'));
    x.push((r.by_name||'משתמש שעזב')+', '+day(r.created_at));return x.filter(Boolean)}
  const pill=r=>`<span class="pill ${['approved','paid','done','ordered'].includes(r.status)?'on':['rejected','cancelled'].includes(r.status)?'st-blocked':CLOSED.includes(r.status)?'':'st-pending'}">${stName(r)}</span>`;
  function item(r){const a=acts(r),id=esc(r.id),nm=esc(title(r)),people=r.kind==='repair'&&org(r.org).write&&['open','in_progress'].includes(r.status)?D.people.filter(p=>p.org===r.org):[];
    return `<li class="urow" data-r="${id}"><div class="uinfo">${v.tab==='wait'&&bulk(r)?`<label class="check"><input type="checkbox" data-pick="${id}" aria-label="סימון לאישור: ${nm}"><span>סימון לאישור</span></label>`:''}<div>${v.tab==='wait'?`<span class="pill">${KIND[r.kind]}</span> `:''}${r.data.urgent?'<span class="pill st-blocked">דחוף</span> ':''}<b>${nm}</b>${r.amount?' · <b>'+esc(ils(r.amount))+'</b>':''}</div>
      <small>${facts(r).map(esc).join(' · ')}</small>${r.data.note?`<div>${esc(r.data.note)}</div>`:''}
      ${r.kind==='activity'?`<details><summary>פירוט העלויות</summary><table><thead><tr><th>פריט</th><th>ספק</th><th class="n">מתוכנן</th></tr></thead><tbody>${r.data.items.map(i=>`<tr><td>${esc(i.name)}</td><td>${esc(i.supplier)}</td><td class="n">${esc(ils(i.plan))}</td></tr>`).join('')}</tbody></table></details>`:''}
      ${['submitted','approved'].includes(r.status)?warns(r).map(x=>`<div class="unote"><b>לבדוק:</b> ${esc(x)}</div>`).join(''):''}
      ${r.own&&r.status==='submitted'&&(mod==='expenses'?org(r.org).top:org(r.org).manages)?'<small>בקשה שכתבת או שינית: מאשר אותה מי שמעליך.</small>':''}
      <details><summary>מהלך הטיפול (${r.steps.length})</summary>${r.steps.map(s=>`<div><small>${esc(when(s.at))} · ${esc(s.by||'משתמש שעזב')} · ${esc(stepName(r,s.action))}${s.checked?', הקובץ הושווה ונמצא זהה':''}</small>${s.note?' '+esc(s.note):''}</div>`).join('')}</details></div>${pill(r)}
      ${a.length?`<div class="fl" style="flex-basis:100%">${a.some(x=>x[0]==='pay')?`<label class="f">תאריך התשלום<input type="date" data-x="paid_on" max="${today()}" value="${today()}"></label>`:''}${a.some(x=>x[0]==='invoice')?`<label class="f">מספר חשבונית המס<input data-x="invoice_no" maxlength="30" dir="ltr"></label>`:''}
        ${r.data.file_hash&&a.some(x=>x[0]==='approve')?`<label class="f">בדיקה שקיבלת אותו קובץ (לא חובה)<input type="file" data-fc><small data-fm role="status">הקובץ נבדק בדפדפן ולא נשלח.</small></label>`:''}
        ${people.length?`<label class="f">מי מטפל<select data-as="${id}"><option value="">עוד לא נקבע</option>${people.map(p=>`<option value="${esc(p.id)}" ${p.id===r.handler?'selected':''}>${esc(p.name||'ללא שם')}</option>`).join('')}</select></label>`:''}
        ${a.some(x=>x[2])?`<label class="f" data-typed>הערה<input data-n maxlength="500"></label>`:''}</div>
      <div class="uact">${a.map((x,i)=>`<button class="btn ${i&&x[0]!=='pay'||['note','edit','cancel','record'].includes(x[0])?'g':''}" type="button" data-a="${x[0]}"${x[0]==='approve'&&r.amount?` data-ask="${nm}" data-askq="${esc(`לאשר ${ils(r.amount)}, ${title(r)}?`)}" data-asky="אישור"`:''} aria-label="${esc(x[1])}: ${nm}">${esc(x[1])}</button>`).join('')}</div>`:''}</li>`}
  const list=(rs,none)=>rs.length?`<ul class="ulist ${rs.length>100?'long':''}">${rs.map(item).join('')}</ul>`:`<div class="empty">${none}</div>`;

  const TABS=()=>{const top=D.orgs.some(o=>mod==='expenses'?o.top:o.manages),wait=D.rows.filter(waiting).length;
    return mod==='expenses'?[...(top?[['wait',`מחכה לאישור (${wait})`]]:[]),['activity','פעילויות'],['expense','הוצאות'],['contract','חוזים'],['report','דיווחים'],...(D.orgs.some(o=>o.all)?[['pay','העברות']]:[])]
      :[...(top?[['wait',`מחכה לאישור (${wait})`]]:[]),['repair','קריאות לאב הבית'],['order','הזמנות'],...(D.orgs.some(o=>o.manages||(o.all&&!o.write))?[['over','תמונת מצב']]:[])]};
  const waiting=r=>r.status==='submitted'&&acts(r).some(x=>x[0]==='return');

  /* several at once: only money and orders, whose details are all in the list. A contract or a report is opened one by one. */
  const bulk=r=>askable(r)&&!PAPER.includes(r.kind);
  function waitTab(b,rs){const many=rs.filter(bulk);
    b.innerHTML=`<p class="note">${LAW}</p>${many.length>1?`<div class="panel"><label class="check"><input type="checkbox" id="ba"><span>סימון כל הבקשות שאין בהן הערה לבדיקה</span></label><div class="row"><button class="btn" type="button" id="bg" disabled>אישור הבקשות המסומנות</button></div><p class="note" id="bm" role="status"></p></div>`:''}<div class="sec"></div>${list(rs,'אין בקשות שמחכות לאישור שלך.')}`;
    const go=b.querySelector('#bg');if(!go)return;
    const picks=[...b.querySelectorAll('[data-pick]')],on=()=>picks.filter(c=>c.checked).map(c=>row(c.dataset.pick));let armed=false;
    const show=()=>{const l=on(),sum=l.reduce((t,r)=>t+r.amount,0);armed=false;go.disabled=!l.length;go.textContent='אישור הבקשות המסומנות';b.querySelector('#bm').textContent=l.length?`סומנו ${l.length}${sum?', סה״כ '+ils(sum):''}`:''};
    picks.forEach(c=>c.onchange=show);
    b.querySelector('#ba').onchange=e=>{picks.forEach(c=>c.checked=e.target.checked&&!warns(row(c.dataset.pick)).length);show();if(e.target.checked&&!on().length)b.querySelector('#bm').textContent='בכל הבקשות יש הערה לבדיקה. אפשר לסמן אותן אחת אחת.'};
    go.onclick=async()=>{const l=on();if(!armed){armed=true;const sum=l.reduce((t,r)=>t+r.amount,0);go.textContent=`ללחוץ שוב לאישור ${l.length===1?'בקשה אחת':l.length+' בקשות'}${sum?', סה״כ '+ils(sum):''}`;return}
      go.disabled=true;picks.forEach(c=>c.disabled=true);b.querySelector('#ba').disabled=true;let done=0;const bad=[];
      for(const r of l)try{await Backend.reqAct(r.id,r.rev,'approve','',picked[r.id]?{file_hash:picked[r.id]}:{});done++;MosditTrail.log('בקשה: '+stepName(r,'approve'),'',mod)}catch(e){bad.push(title(r)+': '+heb(e))}
      toast(done===1?'אושרה בקשה אחת':`אושרו ${done} בקשות`);await refresh(true);
      if(bad.length&&box.isConnected){const p=document.createElement('p');p.className='msg';p.setAttribute('role','alert');p.textContent='לא אושרו: '+bad.join(' · ');box.querySelector('#rb').prepend(p)}}}

  /* the approval on one page. Everything here comes from the server's record. */
  function record(r){const s=approvalOf(r),d=r.data,sent=r.steps.filter(x=>['submit','change'].includes(x.action)&&new Date(x.at)<=new Date(s.at)).pop();
    const L=[['מוסד',org(r.org).name],['סוג',r.kind==='expense'?'אישור לתשלום':KIND[r.kind]],['נושא',title(r)],[{contract:'הצד השני',report:'מוגש ל'}[r.kind]||'ספק',d.supplier],['סכום',r.amount?ils(r.amount):''],
      [{contract:'מתאריך',report:'להגשה עד',order:'נדרש עד',expense:'תאריך המסמך'}[r.kind]||'תאריך',day(d.date)],['עד תאריך',day(d.until)],['מסמך',r.kind==='expense'?DOC[d.doc_kind]+(d.doc_no?' '+d.doc_no:''):''],['על חשבון',d.part],['הערה',d.note],
      ['נשלח על ידי',(sent&&sent.by||r.by_name||'משתמש שעזב')+(sent?', '+when(sent.at):'')],['אושר על ידי',(s.by||'משתמש שעזב')+', '+when(s.at)+', בכניסה עם אימות דו-שלבי'],
      ['הקובץ שאושר',d.file_hash?(s.checked?'המאשר השווה את הקובץ שבידו, ונמצא זהה':'המאשר לא השווה את הקובץ במערכת'):'לא צורפה טביעה של קובץ'],['מצב היום',stName(r)+(r.paid_on?', '+day(r.paid_on):'')]].filter(x=>x[1]);
    box.innerHTML=`<div class="noprint"><div class="row"><button class="btn g" type="button" id="kb">חזרה לרשימה</button><button class="btn" type="button" id="kp">הדפסה או שמירה כ-PDF</button></div></div>
     <div class="sec ttprint notice" id="kr" tabindex="-1" style="outline:0"><h2>אישור פנימי</h2><table><tbody>${L.map(x=>`<tr><th scope="row">${esc(x[0])}</th><td>${esc(x[1])}</td></tr>`).join('')}
      ${d.file_hash?`<tr><th scope="row">טביעת הקובץ (SHA-256)</th><td dir="ltr" style="overflow-wrap:anywhere">${esc(d.file_hash)}</td></tr>`:''}<tr><th scope="row">מספר הבקשה</th><td dir="ltr" style="overflow-wrap:anywhere">${esc(r.id)}${s.rev?' / '+esc(s.rev):''}</td></tr></tbody></table><p><b>${LAW}</b></p></div>`;
    box.querySelector('#kb').onclick=()=>draw(true);box.querySelector('#kp').onclick=()=>MosditExport.print('אישור פנימי',1);box.querySelector('#kr').focus()}

  function draw(keep){
    const tabs=TABS();if(!tabs.some(x=>x[0]===v.tab)){v.tab=tabs[0][0]==='wait'&&!D.rows.some(waiting)?tabs[1][0]:tabs[0][0]}
    if(v.org&&!D.orgs.some(o=>o.id===v.org))v.org='';
    box.innerHTML=`<div class="seg btabs" role="group" aria-label="חלקי המסך">${tabs.map(([k,n])=>`<button type="button" data-t="${k}" aria-pressed="${k===v.tab}">${esc(n)}</button>`).join('')}</div>
     <div class="fl">${many()?`<label class="f">מוסד<select id="ro"><option value="">כל המוסדות</option>${D.orgs.map(o=>`<option value="${esc(o.id)}" ${o.id===v.org?'selected':''}>${esc(o.name)}</option>`).join('')}</select></label>`:''}
      <label class="f">תקופה<select id="rp"><option value="">כל הפתוחות, וסגורות מהשנה האחרונה</option><option value="1" ${v.all?'selected':''}>הכול</option></select></label></div>
     ${D.more?'<p class="note">מוצגות 3,000 הבקשות האחרונות.</p>':''}<div id="rb" class="sec" tabindex="-1" style="outline:0"></div>`;
    box.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{v.tab=b.dataset.t;edit=null;draw();box.querySelector(`[data-t="${v.tab}"]`).focus()});
    const q=s=>box.querySelector(s);if(q('#ro'))q('#ro').onchange=e=>{v.org=e.target.value;edit=null;draw();q('#ro').focus()};
    q('#rp').onchange=e=>{v.all=!!e.target.value;refresh()};
    const b=q('#rb'),rs=mineOnly();
    if(v.tab==='wait')waitTab(b,rs.filter(waiting));
    else if(v.tab==='pay')transfers(b,rs);
    else if(v.tab==='over')overview(b,rs);
    else kindTab(b,rs.filter(r=>r.kind===v.tab));
    wire(b);if(keep)b.focus({preventScroll:true})}

  function wire(b){
    b.querySelectorAll('[data-fc]').forEach(i=>i.onchange=async()=>{const r=row(i.closest('[data-r]').dataset.r),say=i.parentNode.querySelector('[data-fm]'),f=i.files[0];delete picked[r.id];
      if(!f){say.textContent='הקובץ נבדק בדפדפן ולא נשלח.';return}say.textContent='בודק…';
      try{const h=await mark(f);if(i.files[0]!==f)return;picked[r.id]=h;say.textContent=h===r.data.file_hash?'✓ זה בדיוק הקובץ שנשלח לאישור.':'✗ זה לא הקובץ שנשלח לאישור. בקשו את הקובץ הנכון, או החזירו לתיקון.'}catch(e){i.value='';say.textContent=e.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.'}});
    const run=async(el,r,a,note,x)=>{el.disabled=true;try{await Backend.reqAct(r.id,r.rev,a,note,x);MosditTrail.log('בקשה: '+stepName(r,a),'',mod);toast(stepName(r,a));await refresh(true)}
      catch(e){el.disabled=false;toast(heb(e));if(/changed meanwhile/.test(e.message))await refresh(true)}};
    b.querySelectorAll('[data-a]').forEach(el=>{let armed=false;el.onclick=()=>{const li=el.closest('[data-r]'),r=row(li.dataset.r),a=el.dataset.a,n=li.querySelector('[data-n]'),need=(acts(r).find(x=>x[0]===a)||[])[2];
      if(a==='edit'){v.tab=r.kind;edit=r;draw();const f=box.querySelector('#rf');f.scrollIntoView({block:'start'});const i=f.querySelector('input,select');if(i)i.focus({preventScroll:true});return}
      if(a==='record')return record(r);
      if(need&&!n.value.trim()){toast('כתבו הסבר קצר בשדה ההערה.');n.focus();return}
      if(a==='cancel'&&!armed){armed=true;el.textContent='ללחוץ שוב לביטול';return}
      const x={};li.querySelectorAll('[data-x]').forEach(i=>{if(a==='pay'&&i.dataset.x==='paid_on'||a==='invoice'&&i.dataset.x==='invoice_no')x[i.dataset.x]=i.value.trim()});
      if(a==='approve'&&picked[r.id])x.file_hash=picked[r.id];
      if(a==='invoice'&&!x.invoice_no){toast('מלאו את מספר החשבונית.');li.querySelector('[data-x=invoice_no]').focus();return}
      run(el,r,a,n?n.value.trim():'',x)}});
    b.querySelectorAll('[data-as]').forEach(s=>s.onchange=()=>run(s,row(s.dataset.as),'assign','',{handler:s.value}))}

  /* ---------- a form for one kind of request, and the list under it ---------- */
  const sel=(id,opts,cur)=>`<select id="${id}">${opts.map(([k,n])=>`<option value="${esc(k)}" ${k===cur?'selected':''}>${esc(n)}</option>`).join('')}</select>`;
  function kindTab(b,rs){const k=v.tab,ws=writable(),e=edit&&edit.kind===k?edit:null,d=e?e.data:{};
    const OB=window.OrgBudget||{},parts=OB.PARTS||[],cats=OB.CATS||[],orgId=e?e.org:ws.some(o=>o.id===v.org)?v.org:(ws[0]||{}).id;
    const orgF=e||ws.length<2?'':`<label class="f">מוסד${sel('fo',ws.map(o=>[o.id,o.name]),orgId)}</label>`;
    const inp=(id,label,val,x)=>`<label class="f">${label}<input id="${id}" value="${esc(val??'')}" autocomplete="off" ${x||'maxlength="100"'}></label>`,num='inputmode="decimal" dir="ltr" maxlength="14"';
    const noteF=`<label class="f sec">הערה (לא חובה)<textarea id="fn" rows="2" maxlength="1000">${esc(d.note||'')}</textarea></label>`;
    const urgent=`<label class="check sec"><input id="fu" type="checkbox" ${d.urgent?'checked':''}><span>דחוף</span></label>`;
    let body='',fh=d.file_hash||'';const hashLine='<p class="note" id="fhl"></p>';
    if(PAPER.includes(k)){const c=k==='contract';body=`<p class="note">${LAW}</p><div class="fl">${orgF}${inp('ft',c?'על מה החוזה':'שם הדיווח',d.title)}${inp('fs',c?'הצד השני':'למי מוגש',d.supplier,'maxlength="100"'+(c?' list="rsup"':''))}${inp('fv','סכום (₪, לא חובה)',e&&e.amount?e.amount:'',num)}${inp('fd',c?'מתאריך (לא חובה)':'להגשה עד (לא חובה)',d.date,'type="date"')}${c?inp('fun','עד תאריך (לא חובה)',d.until,'type="date"'):''}
      <label class="f">${c?'קובץ החוזה':'קובץ הדיווח (לא חובה)'}<input id="fg" type="file"></label></div><p class="note" id="fm" role="status">הקובץ לא נשלח ולא נשמר. נשלחת רק טביעה שלו: מספר שמזהה את הקובץ. את הקובץ עצמו מעבירים למאשר בדרך הרגילה, והוא יכול לבדוק כאן שקיבל אותו קובץ.</p>${hashLine}${noteF}
      <p class="note">בלי מספרי זהות, בלי פרטי חשבון בנק, ובלי שמות של תלמידים.</p>`}
    if(k==='activity')body=`<div id="fb"></div><div class="fl">${orgF}${inp('ft','שם הפעילות',d.title)}${inp('fc','סוג',d.category,'maxlength="60" list="rcat"')}${inp('fp','על חשבון (חלק בתקציב)',d.part,'maxlength="60" list="rpart"')}${inp('fd','תאריך הפעילות (לא חובה)',d.date,'type="date"')}</div><div id="fi"></div>${noteF}`;
    if(k==='expense')body=`<div class="fl"><label class="f">חשבונית או קבלה: PDF או תמונה (לא חובה)<input id="ff" type="file" accept=".pdf,application/pdf,image/jpeg,image/png,image/webp"></label>${matchMedia('(pointer:coarse)').matches?'<label class="btn g rqcam">צילום המסמך<input class="vh" id="fq" type="file" accept="image/*" capture="environment"></label>':''}</div><p class="note" id="fm" role="status">הקובץ נקרא בדפדפן וממלא את השדות. הוא לא נשלח ולא נשמר, אז חשוב לשמור אותו אצלכם. נשלחת רק טביעה שלו: מספר שמזהה את הקובץ, כדי שהמאשר יוכל לוודא שבידו אותו קובץ.</p><div id="fpv"></div>${hashLine}
      <div class="fl">${orgF}<label class="f">פעילות שאושרה<select id="fa"></select></label>${inp('ft','על מה ההוצאה',d.title)}${inp('fs','ספק',d.supplier,'maxlength="100" list="rsup"')}${inp('fv','סכום כולל מע״מ (₪)',e?e.amount:'',num)}${inp('fd','תאריך המסמך או ההוצאה',d.date||today(),`type="date" max="${today()}"`)}
      <label class="f">סוג המסמך${sel('fk',Object.entries(DOC),d.doc_kind||'none')}</label>${inp('fx','מספר המסמך',d.doc_no,'dir="ltr" maxlength="30"')}<label class="f">למי משלמים${sel('fy',Object.entries(PAY),d.pay_to||'supplier')}</label>${inp('fp','על חשבון (חלק בתקציב)',d.part,'maxlength="60" list="rpart"')}</div>${noteF}
      <p class="note">בלי מספרי זהות ובלי פרטי חשבון בנק. פרטי הבנק נשארים במסך התשלומים, ולא נשלחים לשרת.</p><label class="check sec" id="fokl" hidden><input id="fok" type="checkbox"><span>בדקתי את הסכום, את התאריך ואת מספר המסמך מול המסמך</span></label>`;
    if(k==='order')body=`<div class="fl">${orgF}${inp('fd','נדרש עד (לא חובה)',d.date,'type="date"')}</div><div id="fi"></div>${urgent}${noteF}`;
    if(k==='repair')body=`<div class="fl">${orgF}${inp('ft','מה התקלה',d.title)}${inp('fl','איפה',d.place)}</div>${urgent}${noteF}`;
    const names=[...new Set([...(window.MosditPayments?MosditPayments.names():[]),...D.rows.flatMap(r=>[r.data.supplier,...(r.kind==='activity'?r.data.items.map(i=>i.supplier):[])])].filter(Boolean))].sort();
    const none=ws.length&&!rs.length?`אין מה להציג עדיין. ${k==='repair'?'לקריאה חדשה':k==='contract'?'לחוזה חדש':k==='report'?'לדיווח חדש':'לבקשה חדשה'} ממלאים את הטופס שלמעלה.`:'אין בקשות פתוחות.';
    const NEW={activity:'בקשה לאישור פעילות',expense:'רישום הוצאה',contract:'חוזה לאישור',report:'דיווח לאישור',order:'בקשת הזמנה',repair:'קריאה לאב הבית'},opt=l=>l.map(x=>`<option value="${esc(x)}">`).join('');
    b.innerHTML=(ws.length?`<form class="panel" id="rf" novalidate><h2>${e?'עריכה: '+esc(title(e)):NEW[k]}</h2><datalist id="rcat">${opt(cats)}</datalist><datalist id="rpart">${opt(parts)}</datalist><datalist id="rsup">${opt(names)}</datalist>${body}
      <div class="row">${k==='expense'?`<button class="btn" type="submit" data-send="1">שליחה לאישור תשלום</button><button class="btn g" type="submit">רישום בלבד</button>`:`<button class="btn" type="submit">${k==='repair'?'פתיחת הקריאה':'שליחה לאישור'}</button>`}${e?'<button class="btn g" type="button" id="fe">ביטול העריכה</button>':''}</div><p class="msg" id="fz" role="alert"></p></form>`:'')
      +`<div class="sec"><h2>${{activity:'פעילויות',expense:'הוצאות',contract:'חוזים',report:'דיווחים',order:'הזמנות',repair:'קריאות'}[k]}</h2>${k==='expense'?byUser(rs):''}<div id="rl"></div></div>`;
    const q=s=>b.querySelector(s);
    const open=rs.filter(r=>!CLOSED.includes(r.status)),closed=rs.filter(r=>CLOSED.includes(r.status));
    const who=()=>{const u=q('#ru')?q('#ru').value:'',f=l=>l.filter(r=>!u||r.by===u);
      q('#rl').innerHTML=k==='expense'?list(f(rs),'עוד לא נרשמו הוצאות.'):list(open,none)+(closed.length?`<details class="sec"><summary>סגורות (${closed.length})</summary>${list(closed,'')}</details>`:'');wire(q('#rl'))};
    if(q('#ru'))q('#ru').onchange=who;
    q('#rl').innerHTML='';who();
    /* wire() runs again on the whole tab after this; the list is already in place, and handlers are simply replaced */
    if(!ws.length)return;
    let items=e&&d.items?d.items.map(i=>({...i})):k==='activity'?[{name:'',supplier:'',plan:''}]:[{name:'',qty:''}];
    const cols=k==='activity'?[['name','פריט'],['supplier','ספק'],['plan','עלות מתוכננת']]:[['name','מה להזמין'],['qty','כמות']];
    function drawItems(){const el=q('#fi');if(!el)return;
      el.innerHTML=`<div class="scroll sec"><table class="rqi"><thead><tr>${cols.map(c=>`<th>${c[1]}</th>`).join('')}<th><span class="vh">פעולות</span></th></tr></thead><tbody>${items.map((x,i)=>`<tr>${cols.map(c=>`<td data-l="${c[1]}"><input data-i="${i}" data-c="${c[0]}" value="${esc(x[c[0]]??'')}" aria-label="${c[1]}, שורה ${i+1}" ${c[0]==='plan'?num+' style="width:8em"':`maxlength="${c[0]==='qty'?40:100}" style="width:${c[0]==='qty'?'8em':'100%;min-width:9em'}" ${c[0]==='supplier'?'list="rsup"':''}`}></td>`).join('')}<td><button class="x" type="button" data-ix="${i}" data-ask="שורה ${i+1}" aria-label="מחיקת שורה ${i+1}">×</button></td></tr>`).join('')}</tbody></table></div><div class="row"><button class="btn g" type="button" id="fia">הוספת פריט</button>${k==='activity'?'<span id="fis" role="status"></span>':''}</div>`;
      const sum=()=>{const s=q('#fis');if(s)s.textContent='סה״כ מתוכנן: '+ils(items.reduce((t,x)=>t+(moneyOk(x.plan)?+money(x.plan):0),0))};sum();
      el.oninput=ev=>{const i=ev.target;if(i.dataset.c){items[i.dataset.i][i.dataset.c]=i.value;sum()}};
      q('#fia').onclick=()=>{if(items.length>=40)return toast('עד 40 פריטים בבקשה');items.push({});drawItems();el.querySelector(`[data-i="${items.length-1}"]`).focus()};
      el.querySelectorAll('[data-ix]').forEach(x=>x.onclick=()=>{items.splice(+x.dataset.ix,1);if(!items.length)items.push({});drawItems();q('#fia').focus()})}
    drawItems();
    if(k==='activity'&&!e)fromBudget(q,a=>{q('#ft').value=a.name;q('#fc').value=a.cat;q('#fp').value=a.part;items=a.items.filter(i=>moneyOk(i.plan)).map(i=>({name:i.name,supplier:i.supplier,plan:money(i.plan)}));if(!items.length)items=[{}];drawItems()});
    const fhShow=()=>{const p=q('#fhl');if(!p)return;p.innerHTML=fh?`טביעת הקובץ: <b dir="ltr">${esc(short(fh))}</b>${k==='contract'?'':' <button class="link" type="button" id="fhx">הסרה</button>'}`:'';if(q('#fhx'))q('#fhx').onclick=()=>{fh='';if(q('#fg'))q('#fg').value='';if(q('#ff'))pick(null);fhShow()}};fhShow();
    let reading=null;   // sending waits for a file that is still being read
    let chosen=null,pick=()=>{};const form=q('#rf');
    const take=f=>{chosen=f;return reading=mark(f).then(h=>{if(chosen===f){fh=h;fhShow()}})};
    /* what was read from a picture waits until the user says that it was compared to the paper */
    let scan=false;const scanShow=x=>{scan=x;if(q('#fokl')){q('#fokl').hidden=!x;q('#fok').checked=false}};
    if(q('#fg'))q('#fg').onchange=async ev=>{const f=ev.target.files[0];if(!f){chosen=null;fh=d.file_hash||'';return fhShow()}fh='';fhShow();try{await take(f)}catch(er){ev.target.value='';if(q('#fz'))q('#fz').textContent=er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.'}};
    if(k==='expense'){
      const fill=()=>{const o=e?e.org:q('#fo')?q('#fo').value:orgId,as=D.rows.filter(r=>r.kind==='activity'&&r.org===o&&(r.status==='approved'||(e&&r.id===e.activity)));
        q('#fa').innerHTML='<option value="">בלי פעילות</option>'+as.map(r=>`<option value="${esc(r.id)}" ${e&&r.id===e.activity?'selected':''}>${esc(title(r))}, נשאר ${esc(ils(r.amount-(r.used||0)))}</option>`).join('')};
      fill();if(q('#fo'))q('#fo').onchange=fill;
      q('#fa').onchange=()=>{const a=row(q('#fa').value);if(a&&a.data.part)q('#fp').value=a.data.part};
      const say=x=>{const p=q('#fm');if(p)p.textContent=x};
      for(const i of ['#ff','#fq'])if(q(i))q(i).onchange=ev=>{const f=ev.target.files[0];if(f)readInto(f,i==='#fq');else{pick(null);fh=d.file_hash||'';fhShow()}};
      let auto={};   // what the last file filled in, by field, with what was there before it
      const FILL=[['#fk','doc_kind'],['#fx','doc_no'],['#fd','date'],['#fv','amount']];
      /* one file at a time: the other button is emptied, and what an earlier file filled in is taken back */
      pick=(f,cam)=>{chosen=f;for(const i of ['#ff','#fq'])if(q(i)&&(!f||(i==='#fq')!==cam))q(i).value='';
        for(const i in auto)if(q(i).value===auto[i].now)q(i).value=auto[i].was;if(Object.keys(auto).length)scanShow(false);auto={};q('#fpv').innerHTML=''};
      const readInto=async(f,cam)=>{pick(f,cam);const live=()=>form.isConnected&&chosen===f;
        say(isPhoto(f)?'קורא את התמונה. זה יכול לקחת עד דקה, ואפשר בינתיים למלא ביד…':'קורא את הקובץ…');fh='';fhShow();const was=Object.fromEntries(FILL.map(([i])=>[i,q(i).value]));
        try{
          if(isPhoto(f)){const src=await small(f).catch(()=>'');if(!live())return;
            if(src)q('#fpv').innerHTML=`<details class="sec" open><summary>התמונה, להשוואה</summary><img class="rqph" src="${src}" alt="המסמך שנבחר"></details>${cam?'<p class="note">הצילום לא נשמר באתר, וייתכן שגם לא בטלפון. שמרו אותו עכשיו. למאשר שולחים אותו כקובץ ולא כתמונה בהודעה, כי תוכנות הודעות משנות תמונות ואז הטביעה לא מתאימה.</p><div class="row"><button class="btn g" type="button" id="fsv">שמירת הצילום</button></div>':''}`;
            if(q('#fsv'))q('#fsv').onclick=()=>keep(f)}
          await take(f);const r=await readFileDoc(f,(n,of)=>{if(live())say(`מזהה טקסט בעמוד סרוק ${n} מתוך ${of}…`)});if(!live())return;
          /* reading a picture takes a while: what the user typed meanwhile stays */
          let kept=false;for(const [i,k] of FILL)if(r[k]){if(q(i).value===was[i]){auto[i]={was:was[i],now:r[k]};q(i).value=r[k]}else if(q(i).value!==r[k])kept=true}
          const got=[r.doc_kind&&'סוג: '+DOC[r.doc_kind],r.doc_no&&'מספר '+r.doc_no,r.date&&day(r.date),r.amount&&ils(r.amount)].filter(Boolean);
          if(got.length&&r.scanned)scanShow(true);
          say(got.length?'זוהה: '+got.join(', ')+'. '+(kept?'מה שהקלדתם בינתיים לא הוחלף. ':'')+(r.scanned?'הטקסט נקרא מתמונה, וספרה יכולה להיקרא לא נכון. השוו כל פרט למסמך וסמנו שבדקתם, בסוף הטופס. ':'בדקו מול המסמך לפני השליחה. ')+'הקובץ לא נשלח ולא נשמר.'
            :isPhoto(f)?'לא זוהו פרטים בתמונה. אפשר לצלם שוב מלמעלה, באור טוב ובלי צל, כשהמסמך ממלא את התמונה, או למלא ביד.':'לא זוהו פרטים בקובץ. מלאו אותם ביד.')}
        catch(er){if(live())say(er.user||'אי אפשר לקרוא את הקובץ. מלאו את הפרטים ביד.')}}}
    /* a new request waits here with its items until it is sent (drafts.js). The change of an existing one is not kept: it may
       have been approved meanwhile, so leaving it asks instead. */
    const dk='req-'+k;
    if(!e)MosditDrafts.track(form,dk,{again:()=>draw(true),read:()=>({...MosditDrafts.fields(form),_items:items,_fh:fh,_scan:scan}),
      put:o=>{if(Array.isArray(o._items)&&o._items.length){items=o._items;drawItems()}fh=o._fh||'';scanShow(!!o._scan);H.fillFields(form,o);fhShow()}});
    if(q('#fe'))q('#fe').onclick=()=>{edit=null;draw(true)};
    q('#rf').onsubmit=async ev=>{ev.preventDefault();const g=s=>q(s)?q(s).value.trim():'',bad=(x,s)=>{q('#fz').textContent=x;if(q(s))q(s).focus()},send=!!(ev.submitter&&ev.submitter.dataset.send);q('#fz').textContent='';if(reading)try{await reading}catch(er){}if(!b.isConnected||!q('#rf'))return;
      const o={note:g('#fn')};let its=items.filter(i=>Object.values(i).some(x=>String(x??'').trim()));
      if(q('#ft')){o.title=g('#ft');if(!o.title)return bad({activity:'מלאו את שם הפעילות.',expense:'כתבו על מה ההוצאה.',repair:'כתבו מה התקלה.',contract:'כתבו על מה החוזה.',report:'מלאו את שם הדיווח.'}[k],'#ft')}
      if(q('#fi')){if(!its.length||its.some(i=>!String(i.name||'').trim()))return bad('מלאו שם לכל פריט.','#fi input');
        if(k==='activity'){if(its.some(i=>!/^\d{1,8}(\.\d{1,2})?$/.test(money(i.plan)))||!its.some(i=>+money(i.plan)>0))return bad('מלאו עלות מתוכננת לכל פריט. פריט בלי עלות: 0.','#fi input');its=its.map(i=>({name:i.name,supplier:i.supplier||'',plan:money(i.plan)}))}
        else its=its.map(i=>({name:i.name,qty:i.qty||''}));o.items=its}
      if(q('#fd'))o.date=g('#fd');if(q('#fu'))o.urgent=q('#fu').checked;if(q('#fl'))o.place=g('#fl');if(q('#fp'))o.part=g('#fp');if(q('#fc'))o.category=g('#fc');
      if(PAPER.includes(k)){Object.assign(o,{supplier:g('#fs'),amount:money(g('#fv')),file_hash:fh});
        if(!o.supplier)return bad(k==='contract'?'מלאו את שם הצד השני.':'כתבו למי מוגש הדיווח.','#fs');if(o.amount&&!moneyOk(o.amount))return bad('הסכום לא תקין. אפשר להשאיר ריק.','#fv');
        if(k==='contract'){o.until=g('#fun');if(o.date&&o.until&&o.until<o.date)return bad('תאריך הסיום מוקדם מתאריך ההתחלה.','#fun');if(!fh)return bad('בחרו את קובץ החוזה, כדי שיהיה ברור איזה נוסח אושר.','#fg')}}
      if(k==='expense'){Object.assign(o,{file_hash:fh,activity:g('#fa'),supplier:g('#fs'),amount:money(g('#fv')),doc_kind:g('#fk'),doc_no:g('#fx'),pay_to:g('#fy')});
        if(!moneyOk(o.amount))return bad('מלאו סכום, למשל 1250.50','#fv');if(!o.date||o.date>today())return bad('מלאו תאריך, עד היום.','#fd');
        if(o.pay_to==='supplier'&&!o.supplier)return bad('מלאו את שם הספק.','#fs');
        if(scan&&!q('#fok').checked)return bad('הפרטים נקראו מתמונה. השוו אותם למסמך וסמנו שבדקתם.','#fok');
        if(send&&o.doc_kind==='none')return bad('לתשלום צריך חשבונית, דרישת תשלום או קבלה. אפשר בינתיים „רישום בלבד”.','#fk');
        if(send&&o.pay_to==='none')return bad('הוצאה שכבר שולמה היא לרישום בלבד.','#fy')}
      const bs=[...q('#rf').querySelectorAll('button')];bs.forEach(x=>x.disabled=true);
      const typed=MosditDrafts.mark(dk);
      try{await Backend.reqSave(e&&e.id,e&&e.rev,e?e.org:q('#fo')?q('#fo').value:orgId,k,o,send);MosditTrail.log(k==='repair'||k==='expense'&&!send?'בקשה: נרשמה':'בקשה: נשלחה','',mod);if(!e)MosditDrafts.saved(dk,typed);toast(k==='repair'?'הקריאה נשמרה':k==='expense'&&!send?'ההוצאה נרשמה':'נשלח לאישור');edit=null;await refresh(true)}
      catch(er){bs.forEach(x=>x.disabled=false);if(q('#fz'))q('#fz').textContent=heb(er)}}}

  /* an activity planned on the yearly budget screen, which is kept in this browser only */
  async function fromBudget(q,use){try{const L=window.LocalFiles;if(!L||!L.available())return;const all=await L.getNote(await Backend.uid(),'orgbudget'),as=(Array.isArray(all)?all:[]).filter(b=>!b.draft).flatMap(b=>b.acts.map(a=>({...a,from:b.name+' '+b.year})));
      const el=q('#fb');if(!el||!as.length)return;
      el.innerHTML=`<label class="f">מילוי מהתקציב השנתי ששמור בדפדפן (לא חובה)<select id="fbs"><option value="">בחירת פעילות</option>${as.map((a,i)=>`<option value="${i}">${esc(a.name)}, ${esc(a.from)}</option>`).join('')}</select></label><p class="note">רק הפעילות שתשלחו תישמר בשרת, לא כל התקציב.</p>`;
      el.querySelector('select').onchange=ev=>{const a=as[+ev.target.value];if(ev.target.value!==''&&a)use(a)}}catch(e){}}

  /* ---------- expenses by the user who entered them ---------- */
  function byUser(rs){const live=rs.filter(r=>!['cancelled','rejected'].includes(r.status)),by=new Map();
    live.forEach(r=>{const x=by.get(r.by)||{id:r.by,name:r.by_name||'משתמש שעזב',n:0,all:0,wait:0};x.n++;x.all+=r.amount;if(['submitted','approved','returned'].includes(r.status))x.wait+=r.amount;by.set(r.by,x)});
    if(!by.size)return '';const l=[...by.values()].sort((a,b)=>b.all-a.all);
    return `<div class="scroll"><table><thead><tr><th>מי רשם</th><th class="n">הוצאות</th><th class="n">סה״כ</th><th class="n">עוד לא שולם</th></tr></thead><tbody>${l.map(x=>`<tr><td>${esc(x.name)}</td><td class="n">${x.n}</td><td class="n">${esc(ils(x.all))}</td><td class="n">${esc(ils(x.wait))}</td></tr>`).join('')}</tbody></table></div>`
      +(l.length>1?`<label class="f sec">הצגת הוצאות של<select id="ru"><option value="">כולם</option>${l.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></label>`:'')+'<div class="sec"></div>'}

  /* ---------- transfers: what to pay now, and the history, by institution ---------- */
  function transfers(b,rs){const pay=rs.filter(r=>r.kind==='expense'&&r.status==='approved'),paid=rs.filter(r=>r.kind==='expense'&&r.status==='paid').sort((a,c)=>a.paid_on<c.paid_on?1:-1),sum=l=>l.reduce((s,r)=>s+r.amount,0);
    const by=D.orgs.map(o=>({o,a:sum(pay.filter(r=>r.org===o.id)),p:sum(paid.filter(r=>r.org===o.id))})).filter(x=>x.a||x.p),canAdd=window.MosditPayments&&MosditPayments.add&&D.orgs.some(o=>o.pays);
    b.innerHTML=`<div class="kpis"><div><b>${esc(ils(sum(pay)))}</b><span>אושר ועוד לא שולם</span></div><div><b>${esc(ils(sum(paid)))}</b><span>שולם בתקופה המוצגת</span></div></div>
     ${by.length>1?`<h2>לפי מוסד</h2><div class="scroll"><table><thead><tr><th>מוסד</th><th class="n">לתשלום</th><th class="n">שולם</th></tr></thead><tbody>${by.map(x=>`<tr><td>${esc(x.o.name)}</td><td class="n">${esc(ils(x.a))}</td><td class="n">${esc(ils(x.p))}</td></tr>`).join('')}</tbody></table></div>`:''}
     <div class="sec"><h2>לתשלום</h2>${pay.length&&canAdd?`<div class="row" style="margin:0 0 14px"><button class="btn g" type="button" id="ra">העתקה למסך התשלומים</button></div><p class="note">מעתיק שם, סכום ומספר מסמך לתשלומים של החודש. פרטי הבנק מושלמים שם, ולא נשמרים בשרת.</p>`:''}${list(pay,'אין העברות שמחכות.')}</div>
     <div class="sec"><h2>היסטוריה</h2>${paid.length&&MosditApp.canOpen('orgbudget')?'<p class="note">הוצאות ששולמו אפשר להכניס כביצוע ב<a href="#orgbudget">תקציב השנתי</a>, בלי להקליד אותן שוב.</p>':''}${paid.length?`<div class="scroll"><table><thead><tr><th>שולם ב-</th>${many()?'<th>מוסד</th>':''}<th>למי</th><th>על מה</th><th>מסמך</th><th class="n">סכום</th></tr></thead><tbody>${paid.map(r=>`<tr><td>${esc(day(r.paid_on))}</td>${many()?`<td>${esc(org(r.org).name)}</td>`:''}<td>${esc(r.data.pay_to==='me'?r.by_name:r.data.supplier)}</td><td>${esc(title(r))}</td><td>${esc(r.data.invoice_no?'חשבונית מס '+r.data.invoice_no:DOC[r.data.doc_kind]+' '+r.data.doc_no)}</td><td class="n">${esc(ils(r.amount))}</td></tr>`).join('')}</tbody></table></div>
       <p class="note">לביטול סימון של תשלום: בלשונית „הוצאות”, ליד ההוצאה.</p>`:'<div class="empty">עוד לא סומנו תשלומים.</div>'}</div>`;
    const a=b.querySelector('#ra');if(a)a.onclick=()=>{const n=MosditPayments.add(pay.filter(r=>org(r.org).pays).map(r=>({id:r.id,name:r.data.pay_to==='me'?r.by_name:r.data.supplier,kind:r.data.pay_to==='me'?'other':'supplier',amount:r.amount,ref:r.data.invoice_no||r.data.doc_no})));
      toast(n?`הועתקו ${n} תשלומים`:'כל התשלומים כבר הועתקו')}}

  /* ---------- how upkeep is doing, for the manager ---------- */
  function overview(b,rs){const live=r=>!CLOSED.includes(r.status),end=r=>{const s=r.steps.filter(x=>x.action==='done').pop();return s?new Date(s.at):null},days=r=>(end(r)-new Date(r.created_at))/864e5;
    const avg=l=>l.length?(l.reduce((s,r)=>s+days(r),0)/l.length).toLocaleString('he-IL',{maximumFractionDigits:1}):'—';
    const line=(n,l)=>{const o=l.filter(live),d=l.filter(r=>r.status==='done'&&end(r));return `<tr><td>${esc(n)}</td><td class="n">${o.length}</td><td class="n">${o.filter(r=>r.data.urgent).length}</td><td class="n">${o.filter(r=>Date.now()-new Date(r.created_at)>7*864e5).length}</td><td class="n">${d.length}</td><td class="n">${avg(d)}</td></tr>`};
    const table=(h,rows)=>`<div class="scroll"><table><thead><tr><th>${h}</th><th class="n">פתוחות</th><th class="n">דחופות</th><th class="n">פתוחות מעל שבוע</th><th class="n">הסתיימו</th><th class="n">ימים בממוצע לסיום</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    const rep=rs.filter(r=>r.kind==='repair'),ord=rs.filter(r=>r.kind==='order'),hs=[...new Set(rep.map(r=>r.handler))],bys=[...new Set(rs.map(r=>r.by))];
    b.innerHTML=`<h2>לפי סוג</h2>${table('סוג',line('קריאות לאב הבית',rep)+line('הזמנות',ord))}
     ${many()&&!v.org?`<div class="sec"><h2>לפי מוסד</h2>${table('מוסד',D.orgs.map(o=>[o,rs.filter(r=>r.org===o.id)]).filter(x=>x[1].length).map(x=>line(x[0].name,x[1])).join(''))}</div>`:''}
     <div class="sec"><h2>קריאות לפי מי שמטפל</h2>${rep.length?table('מטפל',hs.map(h=>line(h?(rep.find(r=>r.handler===h).handler_name||'משתמש שעזב'):'עוד לא נקבע',rep.filter(r=>r.handler===h))).join('')):'<div class="empty">עוד אין קריאות.</div>'}</div>
     <div class="sec"><h2>לפי מי שהגיש</h2>${rs.length?table('מגיש',bys.map(x=>line(rs.find(r=>r.by===x).by_name||'משתמש שעזב',rs.filter(r=>r.by===x))).join('')):'<div class="empty">עוד אין בקשות.</div>'}</div>
     <div class="sec"><h2>כל מה שפתוח</h2>${list(rs.filter(live).sort((a,c)=>!!c.data.urgent-!!a.data.urgent||(a.created_at<c.created_at?-1:1)),'אין בקשות פתוחות.')}</div>`}

  await refresh()}

window.MosditCalcs=Object.assign(window.MosditCalcs||{},{expenses:(m,t,H)=>screen('expenses',m,t,H),upkeep:(m,t,H)=>screen('upkeep',m,t,H)});
window.MosditRequests=Object.freeze({load,any:()=>mods.length>0||need2fa,has,reset,waiting:id=>mods.includes(id)?+wait[id]||0:0,readDoc,kindName:k=>KIND[k]||k,stepName:(a,k)=>stepName({kind:k},a),statusName:(s,k)=>s==='done'&&ONCE[k]||ST[s]||s});
})();
