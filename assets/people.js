/* people.js: personal details of staff (M-057), their contributions (M-058, contrib.js) and the notice to an employee (M-055, notice.js).
   Personal data: never sent to the server. It is kept in this browser only, encrypted with a password that the user chooses,
   and is readable only while the screen is unlocked in this tab. Signing out locks it. Only fields that a calculation or the
   notice needs, or that the user asked for: no birth date, bank account, names of family members or medical details. */
(function(){
"use strict";
const C=window.MosditContrib,N=window.MosditNotice,NOTE='people',APP='mosdit-people',MIN=10;
const TABS=[['card','פרטי עובד'],['contrib','הפרשות'],['notice','הודעה לעובד'],['file','המעסיק וגיבוי']];
const FAMILY=[['','—'],['s','רווק'],['m','נשוי'],['d','גרוש'],['w','אלמן']];
const RANKS=['אופק חדש','עוז לתמורה','ללא רפורמה, עולם ישן','דירוג מינהלי','חוזה אישי'];
const TEXT={name:80,idn:9,phone:20,mail:120,street:120,city:60,zip:10,kids:3,rank:60,grade:20,sen:5,pfund:100,efund:100,scope:6,gross:12,base:12,duties:400,boss:100,basisx:80,dayh:6,weekh:6,rest:40};
const DATES=['start','end','pfrom','efrom','given'],EMP={name:120,num:9,addr:160,union:120,unionaddr:160};
const uid=()=>Math.random().toString(36).slice(2,10),tx=(v,n)=>String(v??'').slice(0,n),day=v=>/^\d{4}-\d\d-\d\d$/.test(v)?v:'';
const blank=name=>{const p={id:uid(),marital:'',edu:'',job:'',status:'reg',basis:'month',fixed:false,insured:false,pays:[],r:{pen:'',edu:'',rpen:'',sev:'',redu:''}};for(const k in TEXT)p[k]='';for(const k of DATES)p[k]='';p.name=name||'';p.rest='שבת';return p};
const noEmp=()=>Object.fromEntries(Object.keys(EMP).map(k=>[k,'']));
/* emp: the employer in general. emps: of one body, by MosditScope.bodyOf, when it is not the general one */
const fresh=()=>({v:1,emp:noEmp(),emps:{},staff:[]});
const empOf=x=>D.emps[MosditScope.bodyOf(x)]||x.amuta&&D.emps['a:'+x.amuta]||D.emp;
/* a file is input like any other: only known fields come in */
function clean(o){if(!o||o.v!==1||!Array.isArray(o.staff))return null;const d=fresh(),ids=new Set();
  for(const k in EMP)d.emp[k]=tx((o.emp||{})[k],EMP[k]);
  for(const [b,x] of Object.entries(o.emps||{}))if(/^[ia]:[\w-]{1,20}$/.test(b)&&x){d.emps[b]=noEmp();for(const k in EMP)d.emps[b][k]=tx(x[k],EMP[k])}
  for(const s of o.staff){const p=blank();if(/^[a-z0-9]{1,12}$/.test(s.id)&&!ids.has(s.id))p.id=s.id;ids.add(p.id);
    for(const k in TEXT)p[k]=tx(s[k],TEXT[k]);for(const k of DATES)p[k]=day(s[k]);p.fixed=!!s.fixed;p.insured=!!s.insured;Object.assign(p,MosditScope.kept(s));
    p.marital=FAMILY.some(x=>x[0]===s.marital)?s.marital:'';p.edu=MosditStaff.EDU.some(x=>x[0]===s.edu)?s.edu:'';p.job=C.JOBS.some(x=>x.id===s.job)?s.job:'';p.status=C.NI[s.status]?s.status:'reg';p.basis=N.BASIS.some(x=>x[0]===s.basis)?s.basis:'month';
    for(const k of C.FIELDS)p.r[k]=tx((s.r||{})[k],8);
    p.pays=(Array.isArray(s.pays)?s.pays:[]).slice(0,30).map(x=>({name:tx(x.name,80),var:!!x.var,amount:tx(x.amount,60),when:tx(x.when,60)}));d.staff.push(p)}
  return d}
/* the staff member's contributions. The ceiling belongs to the extension order only. */
function contrib(p,num,later){const j=C.rates(p.job),R=Object.fromEntries(C.FIELDS.map(k=>[k,num(p.r[k])]));R.cap=j?j.cap:0;return C.calc({gross:num(p.gross),base:p.base===''?'':num(p.base),rates:R,status:p.status,later})}

/* ---------- encrypted copy in the browser ---------- */
let D=null,pass='',user=null,timer=0,q=Promise.resolve(),dirty=false,gen=0;
const seal=(d,w)=>MosditPayments.seal(d,w,APP),unseal=(t,w)=>MosditPayments.unseal(t,w,APP);
function flush(){clearTimeout(timer);timer=0;if(!D||!dirty||!user)return q;const d=JSON.parse(JSON.stringify(D)),w=pass,u=user,g=gen;dirty=false;
  q=q.then(async()=>{const s=await seal(d,w);await LocalFiles.setNote(u,NOTE,s)}).catch(()=>{if(g===gen)dirty=true;MosditAuth.toast('השמירה בדפדפן נכשלה. כדאי להוריד גיבוי.')});return q}
const touch=()=>{dirty=true;clearTimeout(timer);timer=setTimeout(flush,900)};
/* sign-out: what was typed is saved first, and then nothing readable stays in the page */
function reset(){flush();gen++;D=null;pass='';user=null}

/* ---------- screen ---------- */
function people(m,t,H){
  const {esc,num,ils,toast,topicHead}=H,$=s=>m.querySelector(s);let tab='card',who='',later=C.stale(C.todayIL());
  const opt=(L,v)=>L.map(x=>{const [k,n]=Array.isArray(x)?x:[x,x];return `<option value="${esc(k)}" ${k===v?'selected':''}>${esc(n)}</option>`}).join('');
  const staff=()=>D.staff.filter(MosditScope.mine),person=()=>staff().find(x=>x.id===who)||staff()[0]||null,B=()=>$('#pb0');
  const f=(p,k,l,x='')=>`<label class="f">${l}<input data-k="${k}" value="${esc(p[k])}" ${TEXT[k]?`maxlength="${TEXT[k]}"`:''} autocomplete="off" ${x}></label>`,dt=(p,k,l)=>f(p,k,l,'type="date"'),nm='inputmode="decimal"';
  const pick=p=>`<div class="fl noprint"><label class="f">עובד<select id="pw">${opt(staff().map(x=>[x.id,x.name||'בלי שם']),p.id)}</select></label></div>`;
  const free=()=>D.staff.map(x=>({x,name:x.name||'בלי שם'}));
  const none=()=>{if(staff().length)return false;B().innerHTML='<div class="empty">קודם מוסיפים עובד, בלשונית „פרטי עובד”.</div>';return true};
  /* the employer that the last tab shows. A body gets its own copy when something is changed in it */
  const ownEmp=()=>{const k=MosditScope.bodyOf(MosditScope.mark());return !k?D.emp:D.emps[k]=D.emps[k]||{...empOf(MosditScope.mark())}};
  /* every field with data-k belongs to the person, data-e to the employer, data-r to the percentages */
  const bind=(p,after)=>{const b=B();b.oninput=e=>{const d=e.target.dataset;if(!d||!m.isConnected)return;const v=e.target.type==='checkbox'?e.target.checked:e.target.value;
      if(d.k&&p)p[d.k]=typeof v==='string'?v.trim():v;else if(d.r&&p)p.r[d.r]=v.trim();else if(d.e)ownEmp()[d.e]=v.trim();else if(d.p&&p)p.pays[+d.i][d.p]=d.p==='var'?v==='1':v.trim();else return;touch();if(after)after(d)};
    if($('#pw'))$('#pw').onchange=e=>{who=e.target.value;draw()}};

  const P={
  card(){const p=person();
    B().innerHTML=`<div class="panel"><div class="row"><label class="f">שם העובד<input id="pn" maxlength="80" autocomplete="off"></label><button class="btn g" id="pa" type="button">הוספת עובד</button><button class="btn g" id="pi" type="button">הוספת העובדים ממערכת השעות</button></div>${p?pick(p)+MosditScope.ownLine(p.id,p.name||'העובד',p):'<p class="note">עוד אין עובדים.</p>'}</div>${MosditScope.loose(free(),['עובד אחד','עובדים'])}`+(p?`
     <div class="sec panel"><h2>זיהוי ומגורים</h2><div class="fl">${f(p,'name','שם מלא')}${f(p,'idn','מספר זהות','data-check="id" inputmode="numeric" dir="ltr"')}${f(p,'phone','טלפון','dir="ltr" inputmode="tel"')}${f(p,'mail','מייל','dir="ltr" inputmode="email"')}${f(p,'street','רחוב ומספר')}${f(p,'city','יישוב')}${f(p,'zip','מיקוד','dir="ltr" inputmode="numeric"')}</div></div>
     <div class="sec panel"><h2>משפחה</h2><div class="fl"><label class="f">מצב משפחתי<select data-k="marital">${opt(FAMILY,p.marital)}</select></label>${f(p,'kids','מספר ילדים עד גיל 18',nm)}</div><p class="note">לא רושמים כאן שמות של בני משפחה, מספרי זהות שלהם או מידע רפואי.</p></div>
     <div class="sec panel"><h2>דירוג</h2><div class="fl">${f(p,'rank','דירוג','list="prl"')}<datalist id="prl">${RANKS.map(x=>`<option value="${x}">`).join('')}</datalist>${f(p,'grade','דרגה')}${f(p,'sen','ותק בשנים',nm)}<label class="f">השכלה<select data-k="edu">${opt([['','—'],...MosditStaff.EDU.map(x=>[x[0],x[1]])],p.edu)}</select></label></div></div>
     <div class="sec panel"><h2>פנסיה וקרן השתלמות</h2><div class="fl">${f(p,'pfund','קופת הפנסיה ושם התוכנית')}${dt(p,'pfrom','תחילת ההפרשה לפנסיה')}${f(p,'efund','קרן ההשתלמות')}${dt(p,'efrom','תחילת ההפרשה לקרן ההשתלמות')}</div><label class="check"><input type="checkbox" data-k="insured" ${p.insured?'checked':''}><span>הגיע עם ביטוח פנסיוני פעיל</span></label><p class="note" id="ph"></p></div>
     <div class="row"><button class="btn g" id="pd" type="button" data-ask="${esc(p.name||'העובד')}">מחיקת העובד</button></div>`:'');
    const hint=()=>{const x=$('#ph');if(x)x.textContent=`לפי צו ההרחבה, הזכאות לפנסיה מתחילה ${p.insured?'מיום העבודה הראשון, וההפקדה נעשית אחרי שלושה חודשים או בסוף שנת המס, לפי המוקדם':'אחרי שישה חודשי עבודה'}. הסכם או חוזה יכולים לקבוע מוקדם יותר.`};
    bind(p,d=>{if(d.k==='insured')hint();if(d.k==='name'){const o=$('#pw').selectedOptions[0];if(o)o.textContent=p.name||'בלי שם'}});hint();
    MosditScope.take(B(),free(),()=>{touch();draw()});MosditScope.own(B(),()=>p,()=>{touch();draw()});
    $('#pa').onclick=()=>{const n=$('#pn').value.trim();if(!n)return;const x=Object.assign(blank(n),MosditScope.mark());D.staff.push(x);who=x.id;touch();draw()};$('#pn').onkeydown=e=>{if(e.key==='Enter')$('#pa').click()};
    $('#pi').onclick=async()=>{let T=null;try{T=MosditTimetable.clean(await LocalFiles.getNote(user,'timetable'))}catch(e){}if(!D||!m.isConnected)return;const vs=T?T.versions.filter(MosditScope.mine):[],v=vs.find(x=>x.id===T.cur)||vs[0],L=v?v.staff.filter(x=>x.name.trim()&&!D.staff.filter(y=>MosditScope.bodyOf(y)===MosditScope.bodyOf(v)||!MosditScope.bodyOf(y)).some(y=>y.name===x.name.trim())):[];
      if(!L.length){toast(v&&v.staff.length?'כל העובדים ממערכת השעות כבר כאן':'אין עובדים במערכת השעות שבדפדפן הזה');return}
      const tb=MosditStaff.tables();for(const s of L){const x=Object.assign(blank(s.name.trim()),MosditScope.kept(v)),k=(tb[+s.table]||{}).kind;x.rank=k==='ofek'?RANKS[0]:k==='oz'?RANKS[1]:'';x.duties=s.roles.map(r=>r.name).join(', ').slice(0,400);D.staff.push(x)}touch();draw();toast('נוספו '+L.length+' עובדים')};
    if(p)$('#pd').onclick=()=>{D.staff=D.staff.filter(x=>x!==p);who='';touch();draw()}},

  contrib(){if(none())return;const p=person();
    const row=(l,k)=>`<label class="f">${l}, %<input data-r="${k}" inputmode="decimal" value="${esc(p.r[k])}" maxlength="8" autocomplete="off"></label>`;
    B().innerHTML=`<div class="calc"><div class="panel">${pick(p)}<div class="fl"><label class="f">סוג המשרה<select data-k="job" id="pj">${C.jobOptions(p.job)}</select></label><label class="f">מצב בביטוח לאומי<select data-k="status">${C.statusOptions(p.status)}</select></label>${f(p,'gross','שכר ברוטו לחודש (₪)',nm)}${f(p,'base','שכר קובע לפנסיה (₪), אם שונה',nm)}${C.stale(C.todayIL())?`<label class="f">השכר הוא של<select id="py">${C.monthOptions(later)}</select></label>`:''}</div>
      <h2 class="sec">ניכויים מהעובד</h2><div class="fl">${row('פנסיה','pen')}${row('קרן השתלמות','edu')}</div><h2 class="sec">הפרשות המעסיק</h2><div class="fl">${row('פנסיה','rpen')}${row('פיצויים','sev')}${row('קרן השתלמות','redu')}</div>
      <div id="cn"></div></div><div class="res"><div class="lab">עלות שכר למעסיק</div><div class="big" id="cc">—</div><dl id="cd"></dl></div></div>
     <div class="sec"><h2>כל העובדים</h2><div class="scroll"><table><thead><tr><th>עובד</th><th>סוג המשרה</th><th class="n">ברוטו</th><th class="n">ניכוי פנסיה והשתלמות</th><th class="n">ביטוח לאומי ובריאות</th><th class="n">הפרשות לקופות</th><th class="n">ביטוח לאומי מעסיק</th><th class="n">עלות</th></tr></thead><tbody id="ct"></tbody><tfoot id="cf0"></tfoot></table></div></div>`;
    const money=v=>v==null?'—':ils(v),plus=(...v)=>v.includes(null)?null:v.reduce((a,b)=>a+b,0);
    const calc=()=>{const x=contrib(p,num,later);$('#cc').textContent=x.gross?money(x.cost):'—';
      $('#cd').innerHTML=x.gross?[['פנסיה, עובד',x.pen],['קרן השתלמות, עובד',x.edu],['ביטוח לאומי, עובד',x.ni],['מס בריאות, עובד',x.health],['פנסיה, מעסיק',x.rpen],['פיצויים, מעסיק',x.sev],['קרן השתלמות, מעסיק',x.redu],['ביטוח לאומי, מעסיק',x.rni],['סך הפרשות המעסיק',x.er]].map(([a,b])=>`<dt>${a}</dt><dd>${money(b)}</dd>`).join(''):'';
      $('#cn').innerHTML=C.about(p.job)+(x.capped&&x.gross?'<p class="note">השכר הקובע גבוה מהתקרה שבצו, ולכן הפנסיה חושבה עד התקרה. חוזה יכול לקבוע הפרשה על כל השכר.</p>':'')+(later?C.LATER.replace(/<\/b>.*<\/p>/,'</b> לכן גם עלות השכר לא מוצגת.</p>'):C.staleNote(C.todayIL()))+`<p class="note">מס הכנסה לא מחושב כאן. ביטוח לאומי: ${C.cite('btl')}, למי שזה מקום העבודה היחיד שלו.</p>`;
      const R=staff().map(s=>[s,contrib(s,num,later)]),k=[x=>x.gross,x=>plus(x.pen,x.edu),x=>plus(x.ni,x.health),x=>plus(x.rpen,x.sev,x.redu),x=>x.rni,x=>x.cost],td=v=>`<td class="n">${money(v)}</td>`;
      $('#ct').innerHTML=R.map(([s,x])=>`<tr class="${s===p?'ch':''}"><td>${esc(s.name)}</td><td>${esc((C.JOBS.find(j=>j.id===s.job)||{name:'לא נבחר'}).name)}</td>${k.map(g=>td(g(x))).join('')}</tr>`).join('');
      $('#cf0').innerHTML=`<tr><td colspan="2">סה״כ</td>${k.map(g=>td(plus(...R.map(x=>g(x[1]))))).join('')}</tr>`};
    bind(p,d=>{if(d.k==='job'){const r=C.rates(p.job);if(r)C.FIELDS.forEach(k=>{p.r[k]=String(r[k]);m.querySelector(`[data-r="${k}"]`).value=p.r[k]})}calc()});const y=$('#py');if(y)y.onchange=()=>{later=!!y.value;calc()};calc()},

  notice(){if(none())return;const p=person(),pay=(x,i)=>`<tr><td><input data-p="name" data-i="${i}" value="${esc(x.name)}" maxlength="80" aria-label="סוג התשלום, שורה ${i+1}"></td><td><select data-p="var" data-i="${i}" aria-label="קבוע או לא, שורה ${i+1}">${opt([['0','קבוע'],['1','לא קבוע']],x.var?'1':'0')}</select></td><td><input data-p="amount" data-i="${i}" value="${esc(x.amount)}" maxlength="60" aria-label="סכום, שורה ${i+1}"></td><td><input data-p="when" data-i="${i}" value="${esc(x.when)}" maxlength="60" aria-label="מועד התשלום, שורה ${i+1}"></td><td><button class="btn g" type="button" data-px="${i}" data-ask="${esc(x.name||'שורה '+(i+1))}">הסרה</button></td></tr>`;
    B().innerHTML=`<div class="panel noprint">${pick(p)}<div class="fl">${dt(p,'start','תאריך תחילת העבודה')}${dt(p,'given','תאריך ההודעה')}${f(p,'boss','הממונה הישיר, שם או תפקיד')}${f(p,'scope','היקף משרה, %',nm)}${f(p,'gross','שכר קבוע ברוטו לחודש (₪)',nm)}<label class="f">בסיס השכר<select data-k="basis">${opt(N.BASIS,p.basis)}</select></label>${f(p,'basisx','בסיס אחר, אם נבחר „אחר”')}${f(p,'dayh','שעות ביום עבודה רגיל',nm)}${f(p,'weekh','שעות בשבוע עבודה רגיל',nm)}${f(p,'rest','יום המנוחה השבועי')}</div>
      <label class="f">תפקידים עיקריים<textarea data-k="duties" rows="2" maxlength="400">${esc(p.duties)}</textarea></label>
      <label class="check"><input type="checkbox" data-k="fixed" ${p.fixed?'checked':''}><span>חוזה לתקופה קצובה</span></label><div class="fl" id="ne" ${p.fixed?'':'hidden'}>${dt(p,'end','תאריך סיום החוזה')}</div>
      <h2 class="sec">רכיבי השכר</h2><div class="scroll"><table class="rt stt"><thead><tr><th>סוג התשלום</th><th>קבוע</th><th>סכום או דרך חישוב</th><th>מועד התשלום</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${p.pays.map(pay).join('')||'<tr><td colspan="5" class="note">עוד אין רכיבים.</td></tr>'}</tbody></table></div><div class="row"><button class="btn g" type="button" id="np">הוספת רכיב</button></div>
      <p class="note">שם, זהות, מען, דירוג וקופות מגיעים מ„פרטי עובד”. האחוזים מגיעים מ„הפרשות”. פרטי המעסיק מגיעים מ„המעסיק וגיבוי”.</p></div>
     <div class="sec panel noprint"><p id="nd"></p><div id="nm"></div><div class="row"><button class="btn" type="button" id="nw">הורדה כקובץ Word</button><button class="btn g" type="button" id="nr">הדפסה</button></div>
      <p class="note">המסמך לא נשלח לאיש. הקובץ שיורד לא מוצפן ויש בו מספר זהות ושכר, ולכן מוחקים אותו מהמחשב אחרי המסירה.</p>
      <p class="note">הסעיפים לפי <a href="${N.FORM.u}" target="_blank" rel="noopener noreferrer">${N.FORM.t}</a> (${N.FORM.d}). בשינוי בתנאי העבודה מוסרים הודעה על השינוי בתוך 30 יום. לא נבדק מול הנוסח המעודכן של התקנות, ולפני שימוש ראשון כדאי שעורך דין יעבור על מסמך אחד.</p></div>
     <div class="sec ttprint notice" id="nv"></div>`;
    let out=null;const calc=()=>{out=N.build(empOf(p),p);$('#nv').innerHTML=N.html(out.blocks,esc);const d=N.due(p.start,p.status==='young');
      $('#nd').textContent=d?`יש למסור את ההודעה עד ${N.show(d)}${p.status==='young'?', שבעה ימים מתחילת העבודה, כי העובד מתחת לגיל 18':', 30 יום מתחילת העבודה'}.${C.todayIL()>d&&!p.given?' המועד הזה כבר עבר, ועדיין צריך למסור.':''}`:'המועד האחרון למסירה יחושב אחרי מילוי תאריך תחילת העבודה.';
      const wrong=[['id',p.idn,'מספר הזהות של העובד'],['corp',empOf(p).num,'מספר המעסיק']].filter(x=>!MosditValidate.check(x[0],x[1]).ok).map(x=>x[2]);
      $('#nm').innerHTML=(wrong.length?`<p class="note"><b>✗ שגוי, לתקן לפני שמוסרים:</b> ${wrong.join(', ')}. ספרת הביקורת לא מתאימה.</p>`:'')+(out.missing.length?`<p class="note"><b>חסר, ויופיע במסמך כקו למילוי ביד:</b> ${out.missing.map(esc).join(', ')}.</p>`:'<p class="note">כל הסעיפים מלאים.</p>')};
    bind(p,d=>{if(d.k==='fixed')$('#ne').hidden=!p.fixed;calc()});calc();
    $('#np').onclick=()=>{p.pays.push({name:p.pays.length?'':'שכר יסוד',var:false,amount:'',when:'עד 9 לחודש'});touch();draw()};m.querySelectorAll('[data-px]').forEach(b=>b.onclick=()=>{p.pays.splice(+b.dataset.px,1);touch();draw()});
    $('#nw').onclick=()=>MosditExport.file({what:'הודעה לעובד',count:1,name:'הודעה לעובד '+p.name.replace(/[\\/:*?"<>|]/g,'')+'.docx',body:l=>N.docx([...out.blocks,{c:l}])});$('#nr').onclick=()=>MosditExport.print('הודעה לעובד',1)},

  file(){const e=empOf(MosditScope.mark()),where=MosditScope.split()&&MosditScope.chosen()?esc(MosditScope.label(MosditScope.mark())):'',g=(k,l,x='')=>`<label class="f">${l}<input data-e="${k}" value="${esc(e[k])}" maxlength="${EMP[k]}" autocomplete="off" ${x}></label>`;
    B().innerHTML=`<div class="panel"><h2>פרטי המעסיק</h2>${where?`<p class="note">מה שמקלידים כאן יופיע רק בהודעות לעובדים של ${where}. עד שמשנים משהו, מוצגים כאן הפרטים הכלליים.</p>`:''}<div class="fl">${g('name','שם העמותה או החברה')}${g('num','מספר עמותה או חברה','data-check="corp" inputmode="numeric" dir="ltr"')}${g('addr','מען')}${g('union','ארגון העובדים שצד להסכם הקיבוצי, אם יש')}${g('unionaddr','מען ארגון העובדים')}</div></div>
     <div class="sec panel"><h2>גיבוי מוצפן</h2><p>הפרטים נשמרים רק בדפדפן הזה, מוצפנים בסיסמה שלך. ניקוי הדפדפן מוחק אותם, ולכן כדאי להוריד גיבוי. הקובץ מוצפן באותה סיסמה.</p><div class="row"><button class="btn" type="button" id="bd">הורדת גיבוי</button></div>
      <div class="fl"><label class="f">סיסמת הגיבוי<input id="bp" type="password" autocomplete="off" dir="ltr"></label><label class="f">טעינת גיבוי<input id="bf" type="file" accept=".mosdit"></label></div><p class="note" id="bm" role="status">הקובץ כולל את העובדים של כל המוסדות, וטעינה מחליפה את כולם.</p></div>
     <div class="sec panel"><h2>מחיקת כל פרטי העובדים מהדפדפן</h2><p class="note">נמחקים העובדים של כל המוסדות. עובד אחד מוחקים בלשונית „פרטי עובד”.</p><div class="row"><button class="btn g" type="button" id="bx" data-ask="כל פרטי העובדים מהדפדפן">מחיקה</button></div></div>`;
    bind(null);
    $('#bd').onclick=async()=>{const n=D.staff.length;const s=await seal(D,pass);await MosditExport.file({what:'פרטי עובדים, קובץ מוצפן',count:n,name:'mosdit-people-'+C.todayIL()+'.mosdit',body:s})};
    $('#bf').onchange=async ev=>{const fl=ev.target.files[0],w=$('#bp').value,x=$('#bm'),g0=gen;ev.target.value='';if(!fl)return;if(!w){x.textContent='קודם מקלידים את סיסמת הגיבוי, ואז בוחרים את הקובץ.';return}
      x.textContent='פותח…';let d=null;try{d=clean(await unseal(await fl.text(),w))}catch(er){}if(g0!==gen||!m.isConnected)return;if(!d){x.textContent='הקובץ לא נפתח: הסיסמה שגויה או שהקובץ פגום. דבר לא השתנה.';return}D=d;who='';touch();draw();toast('הגיבוי נטען')};
    $('#bx').onclick=async()=>{const u=user;clearTimeout(timer);dirty=false;gen++;D=null;pass='';q=q.then(()=>LocalFiles.delNote(u,NOTE)).catch(()=>toast('המחיקה נכשלה'));await q;if(m.isConnected)people(m,t,H)}}
  };
  const draw=()=>{if(!D)return;m.querySelectorAll('[data-pt]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.pt===tab));const o=B(),b=o.cloneNode(false);o.replaceWith(b);P[tab]()};
  const open=()=>{$('#pt0').hidden=false;$('#pl').textContent='נשמר בדפדפן הזה בלבד, מוצפן בסיסמה שלך, ולא נשלח לשרת. יציאה מהמערכת נועלת.';draw()};
  const gate=saved=>{B().innerHTML=`<form class="panel" id="pg"><h2>${saved?'פתיחת פרטי העובדים':'בחירת סיסמה'}</h2><p>${saved?'פרטי העובדים שמורים בדפדפן הזה בצורה מוצפנת.':'פרטי העובדים נשמרים בדפדפן הזה בלבד, מוצפנים בסיסמה שתבחרו כאן. בלי הסיסמה אי אפשר לפתוח אותם, גם לא אנחנו.'}</p>
      <div class="fl"><label class="f">סיסמה${saved?'':` (לפחות ${MIN} תווים)`}<input id="g1" type="password" autocomplete="${saved?'current':'new'}-password" dir="ltr"></label>${saved?'':'<label class="f">הסיסמה שוב<input id="g2" type="password" autocomplete="new-password" dir="ltr"></label>'}</div><div class="row"><button class="btn" type="submit">${saved?'פתיחה':'התחלה'}</button>${saved?'<button class="btn g" type="button" id="gx" data-ask="כל פרטי העובדים מהדפדפן">שכחתי, מחיקת הכול</button>':''}</div><p class="note" id="gm" role="alert"></p></form>`;
    $('#pg').onsubmit=async e=>{e.preventDefault();const w=$('#g1').value,x=$('#gm'),g0=gen;
      if(!saved){if(w.length<MIN){x.textContent=`הסיסמה צריכה לפחות ${MIN} תווים.`;return}if(w!==$('#g2').value){x.textContent='הסיסמאות לא זהות.';return}D=fresh();pass=w;open();return}
      x.textContent='פותח…';let d=null;try{d=clean(await unseal(saved,w))}catch(er){}if(g0!==gen||!m.isConnected)return;if(!d){x.textContent='הסיסמה שגויה.';return}D=d;pass=w;open()};
    if(saved)$('#gx').onclick=async()=>{try{await LocalFiles.delNote(user,NOTE);gate(null)}catch(er){toast('המחיקה נכשלה')}}};
  m.innerHTML=topicHead(t)+`<p class="note noprint" id="pl" role="status"></p><div class="seg btabs noprint" id="pt0" role="group" aria-label="חלקי המסך" hidden>${TABS.map(([k,n])=>`<button type="button" data-pt="${k}">${n}</button>`).join('')}</div><div id="pb0"></div>`;
  m.querySelectorAll('[data-pt]').forEach(b=>b.onclick=()=>{tab=b.dataset.pt;draw()});
  if(D)return open();
  (async()=>{let s=null;const g0=gen;try{if(!window.LocalFiles||!LocalFiles.available()||!window.crypto||!crypto.subtle)throw 0;user=await Backend.uid();await q;s=await LocalFiles.getNote(user,NOTE)}catch(e){if(m.isConnected&&B())B().innerHTML='<div class="empty">הדפדפן הזה לא מאפשר שמירה מוצפנת, ולכן המסך לא נפתח בו.</div>';return}
    if(g0===gen&&m.isConnected&&B())gate(s)})();
}
addEventListener('beforeunload',e=>{if(dirty){flush();e.preventDefault()}});
Object.assign(window.MosditCalcs,{people});
/* a copy of the staff for org-vault.js, or null while the screen is locked */
const list=()=>D&&D.staff.map(p=>({...p}));
window.MosditPeople={list,reset,flush,clean,blank,contrib};
})();
