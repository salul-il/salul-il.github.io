/* requests.js: requests inside an organization. Two screens:
   expenses: activities that need approval first, expenses and approval to pay them, and the list of transfers.
   upkeep:   supply orders, calls to the caretaker, and an overview for the manager.
   Who sees, approves and pays is decided in the database (supabase/requests.sql). The buttons here only follow it.
   An invoice file is read in the browser to fill the form. It is never sent or stored. */
(function(){
"use strict";
const KIND={activity:'פעילות',expense:'הוצאה',order:'הזמנה',repair:'קריאה'};
const DOC={invoice:'חשבונית מס',demand:'דרישת תשלום או חשבון עסקה',receipt:'קבלה',none:'עוד אין מסמך'};
const PAY={supplier:'תשלום לספק',me:'החזר למי שהגיש',none:'כבר שולם, לרישום בלבד'};
const ST={recorded:'רשומה',submitted:'מחכה לאישור',returned:'הוחזרה לתיקון',rejected:'לא אושרה',approved:'אושרה',paid:'שולמה',ordered:'הוזמנה',open:'פתוחה',in_progress:'בטיפול',done:'הסתיימה',cancelled:'בוטלה'};
const STEP={record:'נרשמה',submit:'נשלחה',change:'עודכנה',approve:'אושרה',return:'הוחזרה לתיקון',reject:'לא אושרה',pay:'סומנה כשולמה',unpay:'סימון התשלום בוטל',invoice:'נוסף מספר חשבונית מס',cancel:'בוטלה',ordered:'הוזמנה מהספק',start:'התחיל טיפול',done:'הסתיימה',reopen:'נפתחה מחדש',assign:'נקבע מטפל',note:'הערה'};
const CLOSED=['paid','done','cancelled','rejected','recorded'],EDIT=['recorded','submitted','returned','open'];
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'});
const day=v=>v?String(v).slice(0,10).split('-').reverse().join('/'):'';
const when=v=>new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'});
const money=v=>String(v??'').replace(/[₪,\s]/g,'');
const moneyOk=v=>/^\d{1,8}(\.\d{1,2})?$/.test(money(v))&&+money(v)>0;

/* ---------- which of the two screens the user has ---------- */
let mods=[],need2fa=false;
async function load(){try{const r=await Backend.reqModules();mods=r.modules||[];need2fa=!!r.need_2fa}catch(e){mods=[];need2fa=false}return mods.length>0||need2fa}
const has=id=>mods.includes(id)||need2fa;
let view={};   // chosen tab, institution and period on each screen
const reset=()=>{mods=[];need2fa=false;view={}};

const ERR=[[/changed meanwhile/,'הבקשה השתנתה בינתיים. הרשימה עודכנה, בדקו שוב.'],[/your own request/,'אי אפשר לאשר בקשה שכתבת או שינית. מי שמעליך מאשר אותה.'],[/above approves/,'אין לך הרשאה לאשר את הבקשה הזו.'],
  [/activity not approved/,'הפעילות עוד לא אושרה, ולכן אי אפשר לרשום או לאשר עליה הוצאה.'],[/has approved expenses/,'כבר אושרו הוצאות לפעילות הזו. קודם מחזירים אותן.'],[/has expenses/,'רשומות הוצאות לפעילות הזו. קודם מבטלים אותן.'],
  [/org_requests_doc/,'המסמך הזה כבר רשום: אותו ספק, אותו סוג ואותו מספר.'],[/note missing/,'כתבו הסבר קצר בשדה ההערה.'],[/document missing/,'כדי לשלוח לתשלום צריך חשבונית, דרישת תשלום או קבלה, ומי יקבל את התשלום.'],
  [/bad date/,'התאריך לא תקין, או שעוד לא הגיע.'],[/bad amount/,'הסכום לא תקין.'],[/items missing/,'מלאו שם לכל פריט.'],[/title missing/,'מלאו תיאור.'],[/supplier missing/,'מלאו את שם הספק.'],[/too long/,'אחד השדות ארוך מדי.'],
  [/locked/,'אי אפשר לעשות את זה במצב הנוכחי של הבקשה.'],[/not allowed/,'אין לך הרשאה לפעולה הזו.']];
const heb=e=>{const m=(e&&e.message)||'',x=ERR.find(([r])=>r.test(m));return x?x[1]:MosditAuth.heb(e)};

/* ---------- reading an invoice: which document it is, its number, date and total ---------- */
const DOCS=[['invoice',/חשבונית\s*מס/],['demand',/דריש[הת]\s*ל?תשלום|חשבונ(?:ית)?\s*עסקה|חשבון\s*פרופורמה/],['receipt',/קבלה/]];
function readDoc(lines){
  const L=lines.map(x=>String(x).replace(/[״”“]/g,'"').replace(/[׳’]/g,"'").replace(/\s+/g,' ').trim()).filter(Boolean),out={};let at=-1;
  /* the title comes first; later mentions (a tax invoice will follow, by demand number...) do not count */
  for(let i=0;i<L.length&&at<0;i++){if(/(אינ[הו]|לא|אין)\s.{0,12}חשבונית|תישלח|תשלח|יופק|תופק/.test(L[i]))continue;
    const h=DOCS.map(([k,r])=>[k,L[i].search(r)]).filter(x=>x[1]>=0).sort((a,b)=>a[1]-b[1])[0];if(h){out.doc_kind=h[0];at=i}}
  const nums=s=>(s.replace(/\d{1,2}[.\/\-]\d{1,2}[.\/\-]\d{2,4}/g,' ').match(/\d{2,12}/g)||[]);
  if(at>=0){const n=nums(L[at].slice(L[at].search(DOCS.find(d=>d[0]===out.doc_kind)[1])))[0]||nums(L[at])[0];if(n)out.doc_no=n}
  if(!out.doc_no)for(const l of L){const m=l.match(/(?:חשבונית|דרישה|קבלה|מסמך)\s*(?:מס'|מספר|מס\.?)?\s*:?\s*(\d{2,12})/);if(m){out.doc_no=m[1];break}}
  for(const l of L){const m=l.match(/\b(\d{1,2})[.\/\-](\d{1,2})[.\/\-](\d{4}|\d{2})\b/);if(m){const y=m[3].length===2?'20'+m[3]:m[3],d=`${y}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`,t=new Date(d+'T00:00:00Z');
    if(!isNaN(t)&&t.toISOString().slice(0,10)===d&&d<=today()){out.date=d;break}}}
  const total=r=>{for(const l of L)if(r.test(l)){const v=(l.match(/\d[\d,]*\.\d{2}\b/g)||l.match(/\d[\d,]*/g)||[]).map(money).filter(moneyOk);if(v.length)return v.sort((a,b)=>b-a)[0]}};
  const a=total(/סה"?כ\s*(?:סכום\s*)?לתשלום|לתשלום\s*:/)||total(/סה"?כ\s*(?:כולל|כללי)|כולל\s*מע"?מ/);if(a)out.amount=a;
  return out}
async function readFileDoc(file,progress){
  const R=MosditReaders;if(file.size>R.MAX)throw R.fail('big','הקובץ גדול מ-20 MB.');
  const buf=await file.arrayBuffer();if(R.kind(buf)!=='pdf')throw R.fail('type','אפשר לקרוא קובץ PDF בלבד. את הפרטים אפשר למלא ביד.');
  let lines=await R.pdfLines(buf);if(!lines.length&&lines.blank)lines=await R.pdfLines(buf,{scan:true,progress});
  return readDoc(lines.map(l=>typeof l==='string'?l:l.text||(l.cells||l.items||[]).map(c=>c.s??c).join(' ')))}

/* ---------- screen ---------- */
async function screen(mod,m,t,H){
  const {esc,ils,toast,topicHead}=H,v=view[mod]=view[mod]||{tab:'',org:'',all:false};
  const lead=topicHead(t);
  if(!mods.includes(mod)){m.innerHTML=lead+'<div class="empty">למנהל של מוסד או בעלות צריך אימות דו-שלבי כדי לראות את הבקשות.<br><a href="#account">הפעלת אימות דו-שלבי</a></div>';return}
  m.innerHTML=lead+'<div id="rq"><p class="note">טוען…</p></div>';
  let D=null,edit=null;
  const box=m.querySelector('#rq'),org=id=>D.orgs.find(o=>o.id===id)||{},row=id=>D.rows.find(r=>r.id===id);
  const fetchAll=async()=>{D=await Backend.reqList(mod,v.all?null:new Date(Date.now()-365*864e5).toISOString().slice(0,10))};
  const refresh=async keep=>{try{await fetchAll()}catch(e){if(box.isConnected)box.innerHTML=`<div class="empty">${esc(heb(e))}</div>`;return}if(box.isConnected)draw(keep)};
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
    if(r.kind==='order'){if(r.status==='approved')a.push(['ordered','הוזמן מהספק']);if(r.status==='ordered')a.push(['done','התקבל'])}
    if(r.kind==='repair'){if(r.status==='open')a.push(['start','אני מטפל']);if(['open','in_progress'].includes(r.status))a.push(['done','הטיפול הסתיים']);if(r.status==='done')a.push(['reopen','פתיחה מחדש',1])}
    if(r.kind==='expense'&&r.data.doc_kind==='demand'&&!r.data.invoice_no&&['approved','paid'].includes(r.status)&&(r.mine||o.pays))a.push(['invoice','הוספת חשבונית מס']);
    if(r.mine&&EDIT.includes(r.status)&&!(r.kind==='expense'&&r.status==='submitted'&&judge&&r.by!==D.me))a.push(['edit','עריכה']);
    if(r.mine&&[...EDIT,'in_progress'].includes(r.status))a.push(['cancel','ביטול הבקשה']);
    if(mod==='upkeep'&&!['cancelled','rejected'].includes(r.status))a.push(['note','הוספת הערה',1]);
    return a}
  /* things worth a second look before approving */
  function warns(r){const w=[],d=r.data;if(r.kind!=='expense'||['cancelled','rejected'].includes(r.status))return w;
    if(!r.activity)w.push('ההוצאה לא שייכת לפעילות שאושרה מראש.');
    const a=r.activity&&row(r.activity);if(a&&a.used>a.amount)w.push(`לפעילות אושרו ${ils(a.amount)}, ונרשמו הוצאות של ${ils(a.used)}.`);
    if(d.doc_kind==='demand'&&!d.invoice_no)w.push('יש דרישת תשלום, ועוד חסרה חשבונית מס.');return w}
  function facts(r){const d=r.data,x=[];
    if(many())x.push(org(r.org).name);
    if(r.kind==='activity')x.push(d.category,d.part&&'על חשבון '+d.part,d.date&&'בתאריך '+day(d.date),r.used?'נרשמו הוצאות '+ils(r.used):'');
    if(r.kind==='expense')x.push(d.supplier,day(d.date),DOC[d.doc_kind]+(d.doc_no?' '+d.doc_no:''),d.invoice_no&&'חשבונית מס '+d.invoice_no,PAY[d.pay_to],r.activity_title?'פעילות: '+r.activity_title:d.part&&'על חשבון '+d.part,r.paid_on&&'שולם ב-'+day(r.paid_on));
    if(r.kind==='order')x.push(d.date&&'נדרש עד '+day(d.date));
    if(r.kind==='repair')x.push(d.place,r.handler&&'מטפל: '+(r.handler_name||'ללא שם'));
    x.push((r.by_name||'משתמש שעזב')+', '+day(r.created_at));return x.filter(Boolean)}
  const pill=r=>`<span class="pill ${['approved','paid','done','ordered'].includes(r.status)?'on':['rejected','cancelled'].includes(r.status)?'st-blocked':CLOSED.includes(r.status)?'':'st-pending'}">${ST[r.status]}</span>`;
  function item(r){const a=acts(r),id=esc(r.id),nm=esc(title(r)),people=r.kind==='repair'&&org(r.org).write&&['open','in_progress'].includes(r.status)?D.people.filter(p=>p.org===r.org):[];
    return `<li class="urow" data-r="${id}"><div class="uinfo"><div>${r.data.urgent?'<span class="pill st-blocked">דחוף</span> ':''}<b>${nm}</b>${r.amount?' · <b>'+esc(ils(r.amount))+'</b>':''}</div>
      <small>${facts(r).map(esc).join(' · ')}</small>${r.data.note?`<div>${esc(r.data.note)}</div>`:''}
      ${r.kind==='activity'?`<details><summary>פירוט העלויות</summary><table><thead><tr><th>פריט</th><th>ספק</th><th class="n">מתוכנן</th></tr></thead><tbody>${r.data.items.map(i=>`<tr><td>${esc(i.name)}</td><td>${esc(i.supplier)}</td><td class="n">${esc(ils(i.plan))}</td></tr>`).join('')}</tbody></table></details>`:''}
      ${['submitted','approved'].includes(r.status)?warns(r).map(x=>`<div class="unote"><b>לבדוק:</b> ${esc(x)}</div>`).join(''):''}
      ${r.own&&r.status==='submitted'&&(mod==='expenses'?org(r.org).top:org(r.org).manages)?'<small>בקשה שכתבת או שינית: מאשר אותה מי שמעליך.</small>':''}
      <details><summary>מהלך הטיפול (${r.steps.length})</summary>${r.steps.map(s=>`<div><small>${esc(when(s.at))} · ${esc(s.by||'משתמש שעזב')} · ${esc(STEP[s.action]||s.action)}</small>${s.note?' '+esc(s.note):''}</div>`).join('')}</details></div>${pill(r)}
      ${a.length?`<div class="fl" style="flex-basis:100%">${a.some(x=>x[0]==='pay')?`<label class="f">תאריך התשלום<input type="date" data-x="paid_on" max="${today()}" value="${today()}"></label>`:''}${a.some(x=>x[0]==='invoice')?`<label class="f">מספר חשבונית המס<input data-x="invoice_no" maxlength="30" dir="ltr"></label>`:''}
        ${people.length?`<label class="f">מי מטפל<select data-as="${id}"><option value="">עוד לא נקבע</option>${people.map(p=>`<option value="${esc(p.id)}" ${p.id===r.handler?'selected':''}>${esc(p.name||'ללא שם')}</option>`).join('')}</select></label>`:''}
        ${a.some(x=>x[2])?`<label class="f">הערה<input data-n maxlength="500"></label>`:''}</div>
      <div class="uact">${a.map((x,i)=>`<button class="btn ${i&&x[0]!=='pay'||['note','edit','cancel'].includes(x[0])?'g':''}" type="button" data-a="${x[0]}" aria-label="${esc(x[1])}: ${nm}">${esc(x[1])}</button>`).join('')}</div>`:''}</li>`}
  const list=(rs,none)=>rs.length?`<ul class="ulist">${rs.map(item).join('')}</ul>`:`<div class="empty">${none}</div>`;

  const TABS=()=>{const top=D.orgs.some(o=>mod==='expenses'?o.top:o.manages),wait=D.rows.filter(waiting).length;
    return mod==='expenses'?[...(top?[['wait',`מחכה לאישור (${wait})`]]:[]),['activity','פעילויות'],['expense','הוצאות'],...(D.orgs.some(o=>o.all)?[['pay','העברות']]:[])]
      :[...(top?[['wait',`מחכה לאישור (${wait})`]]:[]),['repair','קריאות לאב הבית'],['order','הזמנות'],...(D.orgs.some(o=>o.manages||(o.all&&!o.write))?[['over','תמונת מצב']]:[])]};
  const waiting=r=>r.status==='submitted'&&acts(r).some(x=>x[0]==='return');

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
    if(v.tab==='wait')b.innerHTML=list(rs.filter(waiting),'אין בקשות שמחכות לאישור שלך.');
    else if(v.tab==='pay')transfers(b,rs);
    else if(v.tab==='over')overview(b,rs);
    else kindTab(b,rs.filter(r=>r.kind===v.tab));
    wire(b);if(keep)b.focus({preventScroll:true})}

  function wire(b){
    const run=async(el,r,a,note,x)=>{el.disabled=true;try{await Backend.reqAct(r.id,r.rev,a,note,x);toast(STEP[a]);await refresh(true)}
      catch(e){el.disabled=false;toast(heb(e));if(/changed meanwhile/.test(e.message))await refresh(true)}};
    b.querySelectorAll('[data-a]').forEach(el=>{let armed=false;el.onclick=()=>{const li=el.closest('[data-r]'),r=row(li.dataset.r),a=el.dataset.a,n=li.querySelector('[data-n]'),need=(acts(r).find(x=>x[0]===a)||[])[2];
      if(a==='edit'){v.tab=r.kind;edit=r;draw();const f=box.querySelector('#rf');f.scrollIntoView({block:'start'});const i=f.querySelector('input,select');if(i)i.focus({preventScroll:true});return}
      if(need&&!n.value.trim()){toast('כתבו הסבר קצר בשדה ההערה.');n.focus();return}
      if(a==='cancel'&&!armed){armed=true;el.textContent='ללחוץ שוב לביטול';return}
      const x={};li.querySelectorAll('[data-x]').forEach(i=>{if(a==='pay'&&i.dataset.x==='paid_on'||a==='invoice'&&i.dataset.x==='invoice_no')x[i.dataset.x]=i.value.trim()});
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
    let body='';
    if(k==='activity')body=`<div id="fb"></div><div class="fl">${orgF}${inp('ft','שם הפעילות',d.title)}${inp('fc','סוג',d.category,'maxlength="60" list="rcat"')}${inp('fp','על חשבון (חלק בתקציב)',d.part,'maxlength="60" list="rpart"')}${inp('fd','תאריך הפעילות (לא חובה)',d.date,'type="date"')}</div><div id="fi"></div>${noteF}`;
    if(k==='expense')body=`<label class="f">קריאת חשבונית מהמחשב, PDF (לא חובה)<input id="ff" type="file" accept=".pdf,application/pdf"></label><p class="note" id="fm" role="status">הקובץ נקרא בדפדפן וממלא את השדות. הוא לא נשלח ולא נשמר, אז חשוב לשמור אותו אצלכם.</p>
      <div class="fl">${orgF}<label class="f">פעילות שאושרה<select id="fa"></select></label>${inp('ft','על מה ההוצאה',d.title)}${inp('fs','ספק',d.supplier,'maxlength="100" list="rsup"')}${inp('fv','סכום כולל מע״מ (₪)',e?e.amount:'',num)}${inp('fd','תאריך המסמך או ההוצאה',d.date||today(),`type="date" max="${today()}"`)}
      <label class="f">סוג המסמך${sel('fk',Object.entries(DOC),d.doc_kind||'none')}</label>${inp('fx','מספר המסמך',d.doc_no,'dir="ltr" maxlength="30"')}<label class="f">למי משלמים${sel('fy',Object.entries(PAY),d.pay_to||'supplier')}</label>${inp('fp','על חשבון (חלק בתקציב)',d.part,'maxlength="60" list="rpart"')}</div>${noteF}
      <p class="note">בלי מספרי זהות ובלי פרטי חשבון בנק. פרטי הבנק נשארים במסך התשלומים, ולא נשלחים לשרת.</p>`;
    if(k==='order')body=`<div class="fl">${orgF}${inp('fd','נדרש עד (לא חובה)',d.date,'type="date"')}</div><div id="fi"></div>${urgent}${noteF}`;
    if(k==='repair')body=`<div class="fl">${orgF}${inp('ft','מה התקלה',d.title)}${inp('fl','איפה',d.place)}</div>${urgent}${noteF}`;
    const names=[...new Set([...(window.MosditPayments?MosditPayments.names():[]),...D.rows.flatMap(r=>[r.data.supplier,...(r.kind==='activity'?r.data.items.map(i=>i.supplier):[])])].filter(Boolean))].sort();
    const NEW={activity:'בקשה לאישור פעילות',expense:'רישום הוצאה',order:'בקשת הזמנה',repair:'קריאה לאב הבית'},opt=l=>l.map(x=>`<option value="${esc(x)}">`).join('');
    b.innerHTML=(ws.length?`<form class="panel" id="rf" novalidate><h2>${e?'עריכה: '+esc(title(e)):NEW[k]}</h2><datalist id="rcat">${opt(cats)}</datalist><datalist id="rpart">${opt(parts)}</datalist><datalist id="rsup">${opt(names)}</datalist>${body}
      <div class="row">${k==='expense'?`<button class="btn" type="submit" data-send="1">שליחה לאישור תשלום</button><button class="btn g" type="submit">רישום בלבד</button>`:`<button class="btn" type="submit">${k==='repair'?'פתיחת הקריאה':'שליחה לאישור'}</button>`}${e?'<button class="btn g" type="button" id="fe">ביטול העריכה</button>':''}</div><p class="msg" id="fz" role="alert"></p></form>`:'')
      +`<div class="sec"><h2>${{activity:'פעילויות',expense:'הוצאות',order:'הזמנות',repair:'קריאות'}[k]}</h2>${k==='expense'?byUser(rs):''}<div id="rl"></div></div>`;
    const q=s=>b.querySelector(s);
    const open=rs.filter(r=>!CLOSED.includes(r.status)),closed=rs.filter(r=>CLOSED.includes(r.status));
    const who=()=>{const u=q('#ru')?q('#ru').value:'',f=l=>l.filter(r=>!u||r.by===u);
      q('#rl').innerHTML=k==='expense'?list(f(rs),'עוד לא נרשמו הוצאות.'):list(open,'אין בקשות פתוחות.')+(closed.length?`<details class="sec"><summary>סגורות (${closed.length})</summary>${list(closed,'')}</details>`:'');wire(q('#rl'))};
    if(q('#ru'))q('#ru').onchange=who;
    q('#rl').innerHTML='';who();
    /* wire() runs again on the whole tab after this; the list is already in place, and handlers are simply replaced */
    if(!ws.length)return;
    let items=e&&d.items?d.items.map(i=>({...i})):k==='activity'?[{name:'',supplier:'',plan:''}]:[{name:'',qty:''}];
    const cols=k==='activity'?[['name','פריט'],['supplier','ספק'],['plan','עלות מתוכננת']]:[['name','מה להזמין'],['qty','כמות']];
    function drawItems(){const el=q('#fi');if(!el)return;
      el.innerHTML=`<div class="scroll sec"><table><thead><tr>${cols.map(c=>`<th>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody>${items.map((x,i)=>`<tr>${cols.map(c=>`<td><input data-i="${i}" data-c="${c[0]}" value="${esc(x[c[0]]??'')}" aria-label="${c[1]}, שורה ${i+1}" ${c[0]==='plan'?num+' style="width:8em"':`maxlength="${c[0]==='qty'?40:100}" style="width:${c[0]==='qty'?'8em':'100%;min-width:9em'}" ${c[0]==='supplier'?'list="rsup"':''}`}></td>`).join('')}<td><button class="x" type="button" data-ix="${i}" data-ask="שורה ${i+1}" aria-label="מחיקת שורה ${i+1}">×</button></td></tr>`).join('')}</tbody></table></div><div class="row"><button class="btn g" type="button" id="fia">הוספת פריט</button>${k==='activity'?'<span id="fis" role="status"></span>':''}</div>`;
      const sum=()=>{const s=q('#fis');if(s)s.textContent='סה״כ מתוכנן: '+ils(items.reduce((t,x)=>t+(moneyOk(x.plan)?+money(x.plan):0),0))};sum();
      el.oninput=ev=>{const i=ev.target;if(i.dataset.c){items[i.dataset.i][i.dataset.c]=i.value;sum()}};
      q('#fia').onclick=()=>{if(items.length>=40)return toast('עד 40 פריטים בבקשה');items.push({});drawItems();el.querySelector(`[data-i="${items.length-1}"]`).focus()};
      el.querySelectorAll('[data-ix]').forEach(x=>x.onclick=()=>{items.splice(+x.dataset.ix,1);if(!items.length)items.push({});drawItems();q('#fia').focus()})}
    drawItems();
    if(k==='activity'&&!e)fromBudget(q,a=>{q('#ft').value=a.name;q('#fc').value=a.cat;q('#fp').value=a.part;items=a.items.filter(i=>moneyOk(i.plan)).map(i=>({name:i.name,supplier:i.supplier,plan:money(i.plan)}));if(!items.length)items=[{}];drawItems()});
    if(k==='expense'){
      const fill=()=>{const o=e?e.org:q('#fo')?q('#fo').value:orgId,as=D.rows.filter(r=>r.kind==='activity'&&r.org===o&&(r.status==='approved'||(e&&r.id===e.activity)));
        q('#fa').innerHTML='<option value="">בלי פעילות</option>'+as.map(r=>`<option value="${esc(r.id)}" ${e&&r.id===e.activity?'selected':''}>${esc(title(r))}, נשאר ${esc(ils(r.amount-(r.used||0)))}</option>`).join('')};
      fill();if(q('#fo'))q('#fo').onchange=fill;
      q('#fa').onchange=()=>{const a=row(q('#fa').value);if(a&&a.data.part)q('#fp').value=a.data.part};
      q('#ff').onchange=async ev=>{const f=ev.target.files[0];if(!f)return;const say=x=>{const p=q('#fm');if(p)p.textContent=x};say('קורא את הקובץ…');
        try{const r=await readFileDoc(f,(n,of)=>say(`מזהה טקסט בעמוד סרוק ${n} מתוך ${of}…`));if(!b.isConnected)return;
          if(r.doc_kind)q('#fk').value=r.doc_kind;if(r.doc_no)q('#fx').value=r.doc_no;if(r.date)q('#fd').value=r.date;if(r.amount)q('#fv').value=r.amount;
          const got=[r.doc_kind&&'סוג: '+DOC[r.doc_kind],r.doc_no&&'מספר '+r.doc_no,r.date&&day(r.date),r.amount&&ils(r.amount)].filter(Boolean);
          say(got.length?'זוהה: '+got.join(', ')+'. בדקו מול המסמך לפני השליחה. הקובץ לא נשלח ולא נשמר.':'לא זוהו פרטים בקובץ. מלאו אותם ביד.')}
        catch(er){say(er.user||'לא ניתן לקרוא את הקובץ. מלאו את הפרטים ביד.')}}}
    if(q('#fe'))q('#fe').onclick=()=>{edit=null;draw(true)};
    q('#rf').onsubmit=async ev=>{ev.preventDefault();const g=s=>q(s)?q(s).value.trim():'',bad=(x,s)=>{q('#fz').textContent=x;if(q(s))q(s).focus()},send=!!(ev.submitter&&ev.submitter.dataset.send);q('#fz').textContent='';
      const o={note:g('#fn')};let its=items.filter(i=>Object.values(i).some(x=>String(x??'').trim()));
      if(q('#ft')){o.title=g('#ft');if(!o.title)return bad({activity:'מלאו את שם הפעילות.',expense:'כתבו על מה ההוצאה.',repair:'כתבו מה התקלה.'}[k],'#ft')}
      if(q('#fi')){if(!its.length||its.some(i=>!String(i.name||'').trim()))return bad('מלאו שם לכל פריט.','#fi input');
        if(k==='activity'){if(its.some(i=>!/^\d{1,8}(\.\d{1,2})?$/.test(money(i.plan)))||!its.some(i=>+money(i.plan)>0))return bad('מלאו עלות מתוכננת לכל פריט. פריט בלי עלות: 0.','#fi input');its=its.map(i=>({name:i.name,supplier:i.supplier||'',plan:money(i.plan)}))}
        else its=its.map(i=>({name:i.name,qty:i.qty||''}));o.items=its}
      if(q('#fd'))o.date=g('#fd');if(q('#fu'))o.urgent=q('#fu').checked;if(q('#fl'))o.place=g('#fl');if(q('#fp'))o.part=g('#fp');if(q('#fc'))o.category=g('#fc');
      if(k==='expense'){Object.assign(o,{activity:g('#fa'),supplier:g('#fs'),amount:money(g('#fv')),doc_kind:g('#fk'),doc_no:g('#fx'),pay_to:g('#fy')});
        if(!moneyOk(o.amount))return bad('מלאו סכום, למשל 1250.50','#fv');if(!o.date||o.date>today())return bad('מלאו תאריך, עד היום.','#fd');
        if(o.pay_to==='supplier'&&!o.supplier)return bad('מלאו את שם הספק.','#fs');
        if(send&&o.doc_kind==='none')return bad('לתשלום צריך חשבונית, דרישת תשלום או קבלה. אפשר בינתיים ״רישום בלבד״.','#fk');
        if(send&&o.pay_to==='none')return bad('הוצאה שכבר שולמה היא לרישום בלבד.','#fy')}
      const bs=[...q('#rf').querySelectorAll('button')];bs.forEach(x=>x.disabled=true);
      try{await Backend.reqSave(e&&e.id,e&&e.rev,e?e.org:q('#fo')?q('#fo').value:orgId,k,o,send);toast(k==='repair'?'הקריאה נשמרה':k==='expense'&&!send?'ההוצאה נרשמה':'נשלח לאישור');edit=null;await refresh(true)}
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
     <div class="sec"><h2>היסטוריה</h2>${paid.length?`<div class="scroll"><table><thead><tr><th>שולם ב-</th>${many()?'<th>מוסד</th>':''}<th>למי</th><th>על מה</th><th>מסמך</th><th class="n">סכום</th></tr></thead><tbody>${paid.map(r=>`<tr><td>${esc(day(r.paid_on))}</td>${many()?`<td>${esc(org(r.org).name)}</td>`:''}<td>${esc(r.data.pay_to==='me'?r.by_name:r.data.supplier)}</td><td>${esc(title(r))}</td><td>${esc(r.data.invoice_no?'חשבונית מס '+r.data.invoice_no:DOC[r.data.doc_kind]+' '+r.data.doc_no)}</td><td class="n">${esc(ils(r.amount))}</td></tr>`).join('')}</tbody></table></div>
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

Object.assign(window.MosditCalcs,{expenses:(m,t,H)=>screen('expenses',m,t,H),upkeep:(m,t,H)=>screen('upkeep',m,t,H)});
window.MosditRequests=Object.freeze({load,has,reset,readDoc,kindName:k=>KIND[k]||k,statusName:s=>ST[s]||s});
})();
