/* budget.js: the monthly budget (MUCARIM and SACAL), the tab of reports by month, and the page with the tabs that both share with
   the payments of מיתר (calcs.js) and the component by month (mucarim.js). Downloaded when the screen is opened (later.js). */
(function(){
"use strict";
const $=s=>document.querySelector(s);
const AFF=[35,556,557,567,568];
/* Starts empty: the institution's own SACAL and MUCARIM files are loaded in the browser and never stored. */
const NONE=()=>({sacal:[],muc:[],month:'',hours:{},aff:{},code:{}}); // code: the code at the start of each file's name
const B=NONE(),reset=()=>{Object.assign(B,NONE())};
function budget(m,t,H){
  const {esc,num,round,nf,ils,ils0,toast,saveCalc,topicHead,topicHist,reopen,readFile,sacalRows,mucRows}=H;
  m.innerHTML=topicHead(t)+`<div class="calc"><div class="panel"><div class="fl">
   <label class="f">קובץ SACAL (שכ״ל)<input id="bs" type="file" accept=".csv,.xlsx,.xls,text/csv"></label>
   <label class="f">קובץ MUCARIM (מוכרים)<input id="bm" type="file" accept=".csv,.xlsx,.xls,text/csv"></label>
   <label class="f">חודש תחולה<select id="bmon"></select></label></div>
   <div id="binst" style="margin-top:14px"></div>
   <p class="note" id="bsrc"></p><p class="note" id="bopen" role="status"></p><p class="note" role="status"><b id="bmix"></b></p></div>
    <div class="res"><div class="lab">תקציב כולל<span id="bml"></span>, אחרי השינויים</div><div class="big" id="btot"></div><dl id="bdl"></dl><div class="note" id="bctl"></div><div class="row"><button class="btn l" id="bsv">שמור בתיק</button><button class="btn l" id="bcp">העתקת סיכום</button></div></div></div>
   <div class="sec"><h2>שכ״ל לפי כיתה ומסלול</h2><p class="note">שנו „שעות חדש” לכל כיתה ומסלול שמשתנים. שורות עם שינוי מסומנות בצהוב.</p>
     <div class="scroll"><table><thead><tr><th>כיתה</th><th>מסלול</th><th class="n">תלמידים</th><th class="n">שעות</th><th class="n">שעות חדש</th><th class="n">עלות שעה</th><th class="n">לפני</th><th class="n">אחרי</th></tr></thead><tbody id="bst"></tbody><tfoot id="bsf"></tfoot></table></div></div>
   <div class="sec"><h2>מוכרים לחודש התחולה</h2><p class="note">סמנו אילו רכיבים מושפעים מהשינוי בשעות. ברירת מחדל: קודים ${AFF.join(', ')}. כדאי לאשר את הבחירה.</p>
    <div class="scroll"><table><thead><tr><th>מושפע</th><th class="n">קוד</th><th>נושא</th><th>יחידה</th><th class="n">יחידות</th><th class="n">עלות</th><th class="n">לפני</th><th class="n">הפרש</th><th class="n">אחרי</th></tr></thead><tbody id="bmt"></tbody><tfoot id="bmf"></tfoot></table></div></div>`+topicHist(t);
  const fill=()=>{const ms=[...new Set(B.sacal.map(r=>r.m).concat(B.muc.map(r=>r.m)))].filter(Boolean),when=x=>x.slice(3)+x.slice(0,2);ms.sort((a,b)=>when(a)<when(b)?-1:1); // 12/2026 comes before 01/2027
    if(!ms.includes(B.month))B.month=ms[ms.length-1]||'';
    $('#bmon').innerHTML=ms.map(x=>`<option ${x===B.month?'selected':''}>${esc(x)}</option>`).join('');
    $('#bsrc').textContent=!B.sacal.length&&!B.muc.length?'העלו את שני הקבצים של משרד החינוך, SACAL ו-MUCARIM, של המוסד (CSV או אקסל). הקבצים נקראים בדפדפן בלבד ולא נשמרים.':`נטענו ${B.sacal.length} שורות שכ״ל ו-${B.muc.length} שורות מוכרים. מוצגת תחולת ${B.month} בלבד, ללא רטרו.`;calc()};
  /* A saved budget keeps the changes the user made, never the rows of the files: the files are chosen again. */
  let want=null;
  let out={};
  const T1=MosditScope.target($('#binst'));
  /* both files are named <code>_<month>_<year>. Two codes mean the files of two institutions were mixed. */
  const codes=()=>{const {s,m}=B.code;T1.file(s||m);$('#bmix').textContent=s&&m&&s!==m?`שימו לב: לפי השמות, הקבצים שייכים לשני מוסדות (${s} ו-${m}), והסכום הכולל מערבב ביניהם. ודאו שבחרתם את הקבצים הנכונים.`:''};
  const calc=()=>{const S0=B.sacal.filter(r=>r.m===B.month),M0=B.muc.filter(r=>r.m===B.month);
    let h0=0,h1=0,s0=0,s1=0;
    $('#bst').innerHTML=S0.map((r,i)=>{const k=r.cls+'|'+r.trk,nh=B.hours[k]??r.h,ns=nh===r.h?r.sum:round(r.st*nh*r.cost);h0+=r.h; /* no change: the ministry's own sum, which may differ from the formula by agorot */h1+=nh;s0+=r.sum;s1+=ns;
      return `<tr class="${nh!==r.h?'ch':''}"><td>${esc(r.cls)}</td><td>${esc(r.trk)}</td><td class="n">${nf.format(r.st)}</td><td class="n">${nf.format(r.h)}</td><td class="n"><input type="number" step="0.01" data-h="${esc(k)}" value="${esc(nh)}" aria-label="שעות חדש ${esc(r.cls)} מסלול ${esc(r.trk)}"></td><td class="n">${ils(r.cost)}</td><td class="n">${ils(r.sum)}</td><td class="n">${ils(ns)}</td></tr>`}).join('')||'<tr><td colspan="8" class="note">אין שורות שכ״ל לתחולה זו</td></tr>';
    $('#bsf').innerHTML=`<tr><td colspan="3">סה״כ</td><td class="n">${nf.format(h0)}</td><td class="n">${nf.format(h1)}</td><td></td><td class="n">${ils(s0)}</td><td class="n">${ils(s1)}</td></tr>`;
    const f=h0?h1/h0:1;let m0=0,md=0;
    $('#bmt').innerHTML=M0.map((r,i)=>{const k=r.code+'|'+i,a=B.aff[k]??AFF.includes(r.code),d=a?r.sum*(f-1):0;m0+=r.sum;md+=d;
      return `<tr class="${d?'ch':''}"><td><input type="checkbox" data-a="${esc(k)}" ${a?'checked':''} aria-label="מושפע ${esc(r.subj)}"></td><td class="n">${r.code}</td><td>${esc(r.subj)}</td><td>${esc(r.ud)}</td><td class="n">${nf.format(r.units)}</td><td class="n">${ils(r.cost)}</td><td class="n">${ils(r.sum)}</td><td class="n">${d?ils(d):'-'}</td><td class="n">${ils(r.sum+d)}</td></tr>`}).join('')||'<tr><td colspan="9" class="note">אין שורות מוכרים לתחולה זו</td></tr>';
    $('#bmf').innerHTML=`<tr><td colspan="6">סה״כ מוכרים</td><td class="n">${ils(m0)}</td><td class="n">${ils(md)}</td><td class="n">${ils(m0+md)}</td></tr>`;
    const before=m0+s0,after=m0+md+s1;out={before,after,m0,md,s0,s1,f};
    $('#bml').textContent=B.month?' לחודש '+B.month:'';$('#btot').textContent=B.sacal.length||B.muc.length?ils0(after):'—';
    $('#bdl').innerHTML=!B.sacal.length&&!B.muc.length?'':`<dt>מוכרים</dt><dd>${ils0(m0+md)}</dd><dt>שכ״ל</dt><dd>${ils0(s1)}</dd><dt>לפני השינוי</dt><dd>${ils0(before)}</dd><dt>הפרש</dt><dd>${after-before>=0?'\u200e+':''}${ils0(after-before)}</dd><dt>מקדם שינוי שעות</dt><dd>${f.toFixed(4)}</dd>`;
    const ctl=Math.abs(B.sacal.filter(r=>r.m===B.month).reduce((a,r)=>a+r.sum,0)-s0)+Math.abs(B.muc.filter(r=>r.m===B.month).reduce((a,r)=>a+r.sum,0)-m0);
    $('#bctl').textContent=!B.sacal.length&&!B.muc.length?'':ctl<0.01?'בקרה: סכומי השורות תואמים לקבצים (הפרש 0).':'בקרה: הפרש של '+ils(ctl)+' מול הקבצים';};
  m.addEventListener('input',e=>{const h=e.target.dataset.h,a=e.target.dataset.a;if(h!=null){B.hours[h]=num(e.target.value);calc()}else if(a!=null){B.aff[a]=e.target.checked;calc()}});
  $('#bmon').onchange=e=>{B.month=e.target.value;B.hours={};B.aff={};want=null;calc()};
  const turn={s:0,m:0};   // a newer choice wins over an older file that is still being read
  const load=async(inp,kind)=>{const f=inp.files[0],my=++turn[kind];if(!f)return;try{const take=kind==='s'?sacalRows:mucRows,dated=L=>L.some(r=>/^\d\d\/\d{4}$/.test(r.m)),got=take(await readFile(f,0,{fits:r=>dated(take(r))}));if(my!==turn[kind]||!m.isConnected)return;
      /* another file, or the two files swapped, has no month in its month column. Nothing is replaced then. */
      if(!dated(got)){inp.value='';$('#bopen').textContent=`הקובץ ${f.name} לא נקלט: לא נמצא בו חודש תחולה במבנה של קובץ ${kind==='s'?'SACAL':'MUCARIM'}. בדקו שבחרתם את הקובץ הנכון.`;return}
      $('#bopen').textContent='';
      const was={month:B.month,code:B.code[kind],hours:B.hours,aff:B.aff,muc:B.muc.filter(r=>r.m===B.month)},typed=Object.keys(was.hours).length+Object.keys(was.aff).length;
      if(kind==='s')B.sacal=got;else B.muc=got;B.hours={};B.aff={};
      B.code[kind]=(f.name.match(/^0*(\d{1,9})_\d{1,2}_\d{4}/)||[])[1]||'';codes();
      const mm=f.name.match(/_(\d{1,2})_(\d{4})/);if(mm)B.month=mm[1].padStart(2,'0')+'/'+mm[2];
      if(want){const has=B.sacal.concat(B.muc).some(r=>r.m===want._month);if(has){B.month=want._month;B.hours={...want._hours};B.aff={...want._aff}}
        fill();$('#bopen').textContent=!has?`בקובץ אין שורות לחודש ${want._month} של החישוב השמור.`:!B.sacal.length||!B.muc.length?'השינויים השמורים הוחזרו. בחרו גם את הקובץ השני, אם היה.':Math.abs(out.before-want._before)<1?'השינויים השמורים הוחזרו, והסכום לפני השינוי זהה לזה שנשמר.':'שימו לב: הסכום לפני השינוי שונה מזה שנשמר. ודאו שאלה אותם קבצים.'}
      else{fill();
        /* what was typed for this month stays when the second file, or a corrected one, comes in. Another month or institution starts clean */
        if(typed){let left=0;if(B.month===was.month&&!(was.code&&B.code[kind]&&was.code!==B.code[kind])){const S1=new Set(B.sacal.filter(r=>r.m===B.month).map(r=>r.cls+'|'+r.trk)),M1=B.muc.filter(r=>r.m===B.month);
            for(const k in was.hours)if(S1.has(k)){B.hours[k]=was.hours[k];left++}
            for(const k in was.aff){const i=+k.split('|')[1],o=was.muc[i],n=M1[i];if(o&&n&&o.code===n.code&&o.ud===n.ud){B.aff[k]=was.aff[k];left++}}calc()}
          $('#bopen').textContent=left===typed?'מה ששיניתם בטבלאות נשאר. אפשר לבדוק אותו מול הקובץ החדש.':left?`נשארו ${left} מתוך ${typed} שינויים שהקלדתם. לשאר אין שורה מתאימה בקובץ החדש.`:'הקובץ הוא של חודש או מוסד אחר, או שאין בו אותן שורות, ולכן השינויים שהקלדתם קודם לא נשארו.'}}
      toast('הקובץ נטען')}catch(er){toast(er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.')}};
  $('#bs').onchange=e=>load(e.target,'s');$('#bm').onchange=e=>load(e.target,'m');
  $('#bsv').onclick=()=>{if(!B.sacal.length&&!B.muc.length){toast('אין עדיין נתונים לשמירה');return}const tag=T1.tag();if(!tag){toast('בחרו לאיזה מוסד שייך החישוב, או „בלי מוסד”');return}saveCalc(t.id,'תקציב כולל לחודש '+B.month,ils0(out.after),'לפני '+ils0(out.before),{_month:B.month,_hours:{...B.hours},_aff:{...B.aff},_before:out.before},tag)};
  $('#bcp').onclick=async()=>{if(!B.sacal.length&&!B.muc.length){toast('אין עדיין נתונים');return}const txt=`תקציב כולל לחודש ${B.month} (ללא רטרו)\nמוכרים: לפני ${ils(out.m0)} | הפרש ${ils(out.md)} | אחרי ${ils(out.m0+out.md)}\nשכ״ל: לפני ${ils(out.s0)} | הפרש ${ils(out.s1-out.s0)} | אחרי ${ils(out.s1)}\nסה״כ: לפני ${ils(out.before)} | אחרי ${ils(out.after)}`;
    MosditExport.copy(txt,'הסיכום הועתק')};
  fill();codes();
  reopen(m,t,(o,c)=>{want=o;reset();codes();T1.use(c.inst);fill();$('#bopen').textContent=`נפתח חישוב שמור לחודש ${o._month}. בחרו שוב את הקבצים של החודש, והשינויים שעשיתם יוחזרו.`});
}

/* ---------- the page and its tabs ---------- */
/* The monthly budget and מיתר share one screen, in tabs. #mitar opens the same screen on the מיתר tab. */
const BTABS=[['calc','תקציב חודשי (מוכרים + שכ״ל)'],['mitar','תשלומי מיתר'],['parts','רכיב לפי חודש'],['files','דוחות לפי חודש']];
const FTYPES={mitar:'דוח מיתר',summary:'הדפסת ריכוז תשלומים',moe:'אישור תשלום של משרד החינוך',bank:'דף בנק',other:'מסמך אחר'};
const monthName=k=>{const [y,mo]=String(k).split('-');return mo?new Date(+y,+mo-1,1).toLocaleDateString('he-IL',{month:'long',year:'numeric'}):k};
async function budgetFiles(m,{esc,nf,toast}){
  const now=new Date(),cur=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
  m.innerHTML=`<div class="calc"><div class="panel"><h2>שמירת דוחות לפי חודש</h2>
   <div class="fl"><label class="f">חודש<input id="lfm" type="month" placeholder="למשל 09/2026" value="${cur}"></label>
   <label class="f">סוג<select id="lft">${Object.entries(FTYPES).map(([k,n])=>`<option value="${k}">${esc(n)}</option>`).join('')}</select></label>
   <label class="f">קובץ<input id="lff" type="file" accept=".csv,.xlsx,.xls,.pdf,image/*"></label></div>
   <div class="row"><button class="btn" id="lfs" type="button">שמירה</button></div>
   <p class="note">הקבצים נשמרים רק בדפדפן הזה במכשיר הזה, ולא נשלחים לשרת. במכשיר אחר הם לא יופיעו, וניקוי נתוני הגלישה מוחק אותם.</p></div>
  <div class="panel"><h2>חיבור ישיר למיתר</h2><p class="note">בפיתוח. כדי למשוך את הנתונים ישירות ממיתר צריך גישה מורשית ממשרד החינוך. עד אז מורידים את הקובץ ממיתר ושומרים אותו כאן.</p><button class="btn l" type="button" disabled>חיבור למיתר (בקרוב)</button></div></div>
  <div class="sec"><h2>הארכיון לפי חודש</h2><div id="lfl"><p class="note">טוען…</p></div></div>`;
  const q=s=>m.querySelector(s),L=window.LocalFiles;
  if(!L||!L.available()){q('#lfl').innerHTML='<div class="empty">הדפדפן הזה לא מאפשר שמירת קבצים במכשיר.</div>';q('#lfs').disabled=true;return}
  let uid;try{uid=await Backend.uid()}catch(e){q('#lfl').innerHTML='<div class="empty">כדי לשמור קבצים צריך להיכנס למערכת. רעננו את הדף והיכנסו שוב.</div>';q('#lfs').disabled=true;return}
  const size=b=>b>1048576?nf.format(b/1048576)+' MB':Math.max(1,Math.round(b/1024))+' KB';
  const draw=async()=>{let fs=[];try{fs=(await L.list(uid)).filter(f=>f.month)}catch(e){q('#lfl').innerHTML='<div class="empty">אי אפשר לקרוא את הקבצים השמורים במכשיר. רעננו את הדף ונסו שוב.</div>';return}
    if(!fs.length){q('#lfl').innerHTML='<div class="empty">עדיין לא נשמרו קבצים במכשיר הזה.</div>';return}
    const months=[...new Set(fs.map(f=>f.month))].sort().reverse();
    q('#lfl').innerHTML=months.map(mo=>`<div class="panel"><h2>${esc(monthName(mo))}</h2><div class="scroll"><table class="rt"><tbody>${fs.filter(f=>f.month===mo).sort((a,b)=>b.ts-a.ts).map(f=>`<tr><td>${esc(FTYPES[f.type]||f.type)}</td><td>${esc(f.name)}</td><td class="n">${size(f.size)}</td><td>${esc(new Date(f.ts).toLocaleDateString('he-IL'))}</td><td><button class="btn l" type="button" data-lfo="${esc(f.id)}">הורדה</button> <button class="btn g" type="button" data-lfd="${esc(f.id)}" data-ask="${esc(f.name)}">מחיקה</button></td></tr>`).join('')}</tbody></table></div></div>`).join('');
    m.querySelectorAll('[data-lfo]').forEach(b=>b.onclick=()=>L.download(uid,b.dataset.lfo));
    m.querySelectorAll('[data-lfd]').forEach(b=>b.onclick=async()=>{await L.del(uid,b.dataset.lfd);toast('הקובץ נמחק מהמכשיר');MosditTrail.log('מחיקת קובץ מהמכשיר','','budget');draw()})};
  q('#lfs').onclick=async()=>{const f=q('#lff').files[0],mo=q('#lfm').value,ty=q('#lft').value;
    if(!f)return toast('בחרו קובץ');if(!/^\d{4}-\d{2}$/.test(mo))return toast('בחרו חודש');
    if(f.size>50*1048576)return toast('הקובץ גדול מ-50 MB. בחרו קובץ קטן יותר');
    try{const old=await L.twin(uid,{month:mo,type:ty},f);if(old){q('#lff').value='';return toast('הקובץ הזה כבר שמור ל'+monthName(mo)+(old.name===f.name?'':' בשם '+old.name))}
      await L.add(uid,{month:mo,type:ty,name:f.name},f);q('#lff').value='';toast('נשמר במכשיר: '+FTYPES[ty]+', '+monthName(mo));MosditTrail.log('שמירת קובץ במכשיר',FTYPES[ty]+', '+monthName(mo),'budget');draw()}catch(e){toast('השמירה נכשלה. ייתכן שאין מספיק מקום במכשיר.')}};
  draw()}
/* asked: the topic that was opened, budget or mitar (each has its own address). H.topic(id): any topic, also the other one */
function page(m,asked,H){
  const {esc,topicHead}=H,t=H.topic('budget');let tab=asked.id==='mitar'?'mitar':'calc';
  const tabs=BTABS.filter(([k])=>k==='files'||MosditLicense.has(k==='calc'||k==='parts'?'budget':k));
  if(!tabs.some(x=>x[0]===tab))tab=tabs[0][0];
  m.innerHTML=topicHead(t)+`<div class="seg btabs" role="group" aria-label="חלקי המסך">${tabs.map(([k,n])=>`<button type="button" data-bt="${k}" aria-pressed="${k===tab}">${esc(n)}</button>`).join('')}</div><div id="bbody"></div>`;
  const draw=k=>{m.querySelectorAll('[data-bt]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.bt===k));
    const o=m.querySelector('#bbody'),b=o.cloneNode(false);o.replaceWith(b);
    if(k==='calc')budget(b,Object.assign({},t,{sub:true}),H);
    else if(k==='mitar'&&window.MosditCalcs)window.MosditCalcs.mitar(b,Object.assign({},H.topic('mitar'),{sub:true}),H);
    else if(k==='parts')MosditMucarim.componentsTab(b,H);
    else budgetFiles(b,H)};
  m.querySelectorAll('[data-bt]').forEach(b=>b.onclick=()=>draw(b.dataset.bt));draw(tab)}
window.MosditCalcs=Object.assign(window.MosditCalcs||{},{budget:page});
window.MosditBudget=Object.freeze({reset});
})();
