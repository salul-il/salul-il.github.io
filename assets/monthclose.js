/* monthclose.js: "סגירת חודש", a tab of the monthly report: one list of what a month needs before it is closed.
   For what the site already keeps, a line says by itself what came in and what is missing. It only asks the screens that know
   (MosditCash, MosditFunds, MosditParents, MosditAbsence, requests) and has no rule of its own. What is done elsewhere, such as
   the bookkeeping software, is only a mark of the user. A mark never hides that something is missing.
   No names of people and no free text about a person. Kept in this browser, inside the note 'monthly' (the field close). */
(function(){
"use strict";
const KEEP=36,OWN=15,DUE=15;   // months of marks that are kept, lines a user may add, the day of the month from which the first screen reminds
const STATE={ok:['נקלט','on'],part:['חלקי','st-pending'],miss:['חסר','st-blocked'],none:['אין נתונים',''],hand:['','']};
const n=(k,one,many)=>k===1?one:k+' '+many,isMonth=k=>/^\d{4}-(0[1-9]|1[0-2])$/.test(k),isDate=v=>/^\d{4}-\d\d-\d\d$/.test(v);

/* Each line: go = the screen it belongs to, and the line is shown only when that screen is open to the user (none: always).
   see(x) returns [state, text]. A line without see is done outside the site. x: what fill() gathered */
const LINES=[
  {id:'bank',go:'cash',name:'דפי הבנק של החודש',see({d}){const k=d.bank;if(!k)return ['none','הנתונים לא נקראו'];if(!k.list||!k.list.length)return ['none','אין חשבון בנק במסך הבנקים'];
    const full=k.list.filter(a=>a.mv&&a.mv.n&&!a.mv.part),none=k.list.filter(a=>!a.mv||!a.mv.n),half=k.list.length-full.length-none.length;
    if(full.length===k.list.length)return ['ok',n(k.list.length,'יש תנועות לכל החודש בחשבון','החשבונות, עם תנועות לכל החודש')];
    return [none.length===k.list.length?'miss':'part',[none.length?'בלי תנועות: '+none.map(a=>a.name).join(', '):'',half?n(half,'חשבון אחד שהתנועות בו לא מכסות את כל החודש','חשבונות שהתנועות בהם לא מכסות את כל החודש'):''].filter(Boolean).join('. ')]}},
  {id:'mitar',go:'mitar',name:'תשלומי מיתר נבדקו',see({files}){const k=files.filter(f=>f.type==='mitar'||f.type==='summary').length;return k?MosditScope.split()?['part','נשמר דוח לחודש הזה, ולא רשום של איזה מוסד הוא. בודקים במסך']:['ok',n(k,'נשמר דוח אחד לחודש הזה','דוחות נשמרו לחודש הזה')]:['none','לא נשמר דוח מיתר לחודש הזה בדפדפן']}},
  {id:'req',go:'expenses',name:'בקשות והוצאות טופלו',see({d}){if(!d.req)return ['none','הנתונים לא נקראו'];const c=s=>d.req.rows.filter(r=>r.status===s&&(s==='submitted'||r.kind==='expense')).length,w=c('submitted'),a=c('approved');
    return w||a?['part',[w?n(w,'בקשה אחת מחכה לאישור','בקשות מחכות לאישור'):'',a?n(a,'הוצאה אחת אושרה ועוד לא שולמה','הוצאות אושרו ועוד לא שולמו'):''].filter(Boolean).join('. ')]:['ok','אין בקשה שמחכה']}},
  {id:'inv',name:'חשבוניות הספקים נרשמו בהנהלת החשבונות'},
  {id:'abs',go:'absence',name:'היעדרויות ומילוי מקום הושלמו',see({abs}){return abs===undefined?['none','הנתונים לא נקראו']:abs==null?['none','אין מערכת שעות עם עובדים']:abs?['part',n(abs,'שעה אחת בלי החלטה מי מחליף','שעות בלי החלטה מי מחליף')]:['ok','אין שעה שמחכה להחלטה']}},
  {id:'pay',go:'absence',name:'הנתונים נמסרו לחשב השכר'},
  {id:'wage',name:'עלות השכר נרשמה בהנהלת החשבונות'},
  {id:'tax',name:'הניכויים וביטוח לאומי דווחו ושולמו'},
  {id:'funds',go:'funds',name:'ההפקדות לקופות נקלטו',see({funds:f}){if(f===undefined)return ['none','הנתונים לא נקראו'];if(!f||!f.all)return ['none','אין קופות במעקב לחודש הזה'];const ok=f.all-f.late-f.fix-f.wait;
    if(ok===f.all)return ['ok',n(f.all,'הקופה טופלה במלואה','קופות, וכולן טופלו במלואן')];
    return [f.late||f.fix?'miss':'part',[f.late?n(f.late,'הפקדה אחת באיחור','הפקדות באיחור'):'',f.fix?n(f.fix,'הפקדה אחת חזרה לתיקון','הפקדות חזרו לתיקון'):'',f.wait?n(f.wait,'קופה אחת עוד לא הושלמה','קופות עוד לא הושלמו'):''].filter(Boolean).join('. ')]}},
  {id:'par',go:'parents',name:'תשלומי ההורים נרשמו',see({par}){if(!par||!par.sets)return ['none','אין רשימת תשלומי הורים'];
    return par.pays?['ok',n(par.pays,'נרשם תשלום אחד בחודש הזה','תשלומים נרשמו בחודש הזה')]:par.due?['miss','יש חיובים לחודש הזה, ולא נרשם אף תשלום']:['none','אין חיובים ואין תשלומים בחודש הזה']}},
  {id:'bud',go:'orgbudget',name:'הביצוע בתקציב השנתי עודכן'},
  {id:'rec',name:'הבנק הותאם להנהלת החשבונות'}
];

/* ---------- what is kept: {marks: {body: {month: {line: date, all}}}, off: {body: [line]}, own: [{id, name}]} ---------- */
const fresh=()=>({marks:{},off:{},own:[]}),obj=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{},isBody=k=>/^(all|i\w{1,20}|a\w{1,20})$/.test(k);
function clean(d){const o=fresh();d=obj(d);
  o.own=(Array.isArray(d.own)?d.own:[]).slice(0,OWN).map(x=>({id:String(obj(x).id||''),name:String(obj(x).name||'').trim().slice(0,80)})).filter(x=>/^o\w{1,20}$/.test(x.id)&&x.name);
  const known=new Set([...LINES,...o.own].map(x=>x.id));
  for(const [b,M] of Object.entries(obj(d.marks)))if(isBody(b))for(const m of Object.keys(obj(M)).filter(isMonth).sort().slice(-KEEP)){
    const r={};for(const [k,v] of Object.entries(obj(M[m])))if((known.has(k)||k==='all')&&isDate(v))r[k]=v;if(Object.keys(r).length)(o.marks[b]=o.marks[b]||{})[m]=r}
  for(const [b,L] of Object.entries(obj(d.off)))if(isBody(b)&&Array.isArray(L)){const l=L.filter(k=>known.has(k));if(l.length)o.off[b]=[...new Set(l)]}
  return o}

/* ---------- gathering: a part that cannot be read never stops the others ---------- */
async function fill(o){
  const d=await o.gather(o.H,o.mo),L=window.LocalFiles,uid=L&&L.available()?await Backend.uid():null,may=id=>MosditApp.canOpen(id),safe=async(ok,f)=>{if(!ok||!uid)return null;try{return await f()}catch(e){return undefined}};   // undefined: could not be read
  const [files,funds,abs]=await Promise.all([safe(true,async()=>(await L.list(uid)).filter(f=>f.month===o.mo)),safe(may('funds'),()=>MosditFunds.month(uid,o.mo)),safe(may('absence'),()=>MosditAbsence.undecided(uid,o.mo))]);
  const sets=d.sets||[],inMonth=x=>x.date.slice(0,7)===o.mo;
  return {d,files:files||[],funds,abs,par:{sets:sets.length,pays:sets.reduce((s,x)=>s+x.pays.filter(inMonth).length,0),due:sets.some(s=>s.kids.some(k=>MosditParents.dues(s,k).some(inMonth)))}}}
const view=(l,x)=>{if(!l.see)return ['hand',''];try{return l.see(x)}catch(e){return ['none','הנתונים לא נקראו']}};

/* ---------- screen ---------- */
/* o: {H, b: the body, mo, month(m), months, monthName, P: the note, store, kept, alive, gather} */
function mount(box,o){
  const {esc,toast}=o.H,$=s=>box.querySelector(s),show=MosditLicense.show,today=()=>MosditLicense.todayIL(),C=o.P.close=o.P.close||fresh(),key=o.b.key;let x=null,g=0;
  const all=()=>[...LINES.filter(l=>!l.go||MosditApp.canOpen(l.go)),...C.own.map(l=>({...l,own:true}))],off=()=>C.off[key]||[],lines=()=>all().filter(l=>!off().includes(l.id));
  const marks=m=>(C.marks[key]||{})[m]||{};
  /* all: the day on which the last line was marked. It is kept, so that the first screen does not have to gather anything */
  const seal=()=>{const M=marks(o.mo),L=lines(),done=L.length&&L.every(l=>M[l.id]);if(done&&!M.all)M.all=today();if(!done)delete M.all;
    const B=C.marks[key];if(B&&B[o.mo]&&!Object.keys(B[o.mo]).length)delete B[o.mo];if(B&&!Object.keys(B).length)delete C.marks[key]};
  const option=m=>`<option value="${m}" ${m===o.mo?'selected':''}>${esc(o.monthName(m))}${marks(m).all?', נסגר':''}</option>`;
  box.innerHTML=`<div class="panel"><div class="fl noprint"><label class="f">חודש<select id="mcm">${o.months.map(option).join('')}</select></label></div>
    <h2 class="sec">סגירת ${esc(o.monthName(o.mo))}: ${esc(o.b.title)}</h2><p id="mcs" role="status"></p><div id="mcl"><p class="note">טוען…</p></div>
    <form class="noprint sec" id="mcf"><label class="f">שורה נוספת משלך<input id="mcn" maxlength="80" autocomplete="off" placeholder="לדוגמה: דיווח לרשות המקומית"></label><div class="row"><button class="btn g" type="submit">הוספה</button></div></form>
    <p class="note">השורות שיש בהן מצב מתמלאות לבד ממה שכבר נמצא במסכים. סימון של שורה הוא שלך, ולא משנה דבר במסך אחר. ${o.kept?'הסימונים נשמרים בדפדפן הזה בלבד.':LocalFiles.off()}</p>
    <div class="row noprint"><button class="btn" type="button" id="mcp" disabled>הדפסה או שמירה כ-PDF</button></div></div>`;
  const line=l=>{const [s,t]=view(l,x),M=marks(o.mo),at=M[l.id];
    return `<li class="${at?'mdone':''}"><label class="check"><input type="checkbox" data-mk="${esc(l.id)}" ${at?'checked':''}><span>${esc(l.name)}</span></label>
      <span class="mst">${STATE[s][0]?`<span class="pill ${STATE[s][1]}">${STATE[s][0]}</span> `:''}${t?`<small>${esc(t)}</small>`:''}${at?` <small class="note">${s==='hand'?'':'· '}סומן ב-${show(at)}</small>`:''}</span>
      <span class="noprint">${l.go?`<a href="#${l.go}" aria-label="למסך: ${esc(l.name)}">למסך</a> `:''}${l.own?`<button class="link" type="button" data-mx="${esc(l.id)}" data-ask="${esc(l.name)}" aria-label="מחיקה: ${esc(l.name)}">מחיקה</button>`:`<button class="link" type="button" data-mo="${l.id}" aria-label="לא רלוונטי אצלנו: ${esc(l.name)}">לא רלוונטי</button>`}</span></li>`};
  const draw=focus=>{const L=lines(),M=marks(o.mo),k=L.filter(l=>M[l.id]).length,H=all().filter(l=>off().includes(l.id)),gap=L.filter(l=>M[l.id]&&view(l,x)[0]==='miss').length;
    $('#mcs').textContent=(M.all?`החודש נסגר ב-${show(M.all)}.`:`${k} מתוך ${L.length} סומנו.`)+(gap?` ${n(gap,'שורה אחת סומנה, אבל עדיין חסר בה משהו.','שורות סומנו, אבל עדיין חסר בהן משהו.')}`:'');
    $('#mcl').innerHTML=(x.d.bad.length?'<p class="note" role="alert">חלק מהנתונים לא נטענו, ולכן ייתכן שהמצב של שורה לא מלא. אפשר לפתוח את המסך שוב.</p>':'')+`<ul class="tlist mclose">${L.map(line).join('')}</ul>`+
      (H.length?`<details class="noprint"><summary>${n(H.length,'שורה אחת שסומנה כלא רלוונטית','שורות שסומנו כלא רלוונטיות')}</summary><ul class="vlist">${H.map(l=>`<li>${esc(l.name)} <button class="link" type="button" data-mr="${esc(l.id)}" aria-label="החזרה לרשימה: ${esc(l.name)}">החזרה לרשימה</button></li>`).join('')}</ul></details>`:'');
    $('#mcm').selectedOptions[0].textContent=o.monthName(o.mo)+(M.all?', נסגר':'');
    if(focus){const f=$(focus)||$('#mcs');if(f.id==='mcs')f.tabIndex=-1;f.focus()}};
  const save=focus=>{seal();o.store();draw(focus)};
  box.onchange=e=>{const id=e.target.dataset.mk;if(!id||!x)return;const B=C.marks[key]=C.marks[key]||{},M=B[o.mo]=B[o.mo]||{};if(e.target.checked)M[id]=today();else delete M[id];save(`[data-mk="${id}"]`)};
  box.onclick=e=>{const t=e.target.closest('[data-mo],[data-mr],[data-mx]');if(!t||!x)return;const {mo,mr,mx}=t.dataset;
    if(mo)(C.off[key]=off()).push(mo);
    if(mr){C.off[key]=off().filter(k=>k!==mr);if(!C.off[key].length)delete C.off[key]}
    if(mx){C.own=C.own.filter(l=>l.id!==mx);for(const M of Object.values(C.marks))for(const r of Object.values(M))delete r[mx]}
    save(mr?`[data-mk="${mr}"]`:'#mcs')};
  $('#mcf').onsubmit=e=>{e.preventDefault();const v=$('#mcn').value.trim();if(!v){toast('צריך שם לשורה');return $('#mcn').focus()}if(!x)return;if(C.own.length>=OWN)return toast(`אפשר להוסיף עד ${OWN} שורות`);
    const l={id:'o'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),name:v};C.own.push(l);$('#mcn').value='';save(`[data-mk="${l.id}"]`)};
  $('#mcm').onchange=e=>{o.month(o.mo=e.target.value);mount(box,o);box.querySelector('#mcm').focus()};
  $('#mcp').onclick=()=>MosditExport.print('סגירת חודש',1);
  box.dataset.at=o.mo;
  return fill(o).then(r=>{if(!o.alive()||!$('#mcl')||box.dataset.at!==o.mo||!box.contains($('#mcl')))return;x=r;$('#mcp').disabled=false;draw()}).catch(()=>{if(o.alive()&&$('#mcl'))$('#mcl').innerHTML='<p class="note" role="alert">הרשימה לא נטענה. נסו לפתוח את המסך שוב.</p>'})}

/* for the first screen: a body that closed or began to close a month in the last three, and whose last month is still open.
   Someone who never used the list is not reminded of it */
async function attention(uid,today){
  const d=uid&&await LocalFiles.getNote(uid,'monthly'),C=clean(d&&d.close);if(+today.slice(8)<DUE)return [];
  const [y,m]=today.split('-').map(Number),at=k=>new Date(Date.UTC(y,m-1-k,1)).toISOString().slice(0,7),last=at(1);
  return Object.keys(C.marks).filter(b=>[1,2,3].some(k=>C.marks[b][at(k)])&&!(C.marks[b][last]||{}).all).map(b=>({level:'wait',tab:'close',of:b==='all'?'':MosditScope.label({inst:b[0]==='i'?b.slice(1):'',amuta:b[0]==='a'?b.slice(1):''}),
    why:`סגירת ${new Date(last+'-01T00:00:00Z').toLocaleDateString('he-IL',{month:'long',timeZone:'UTC'})} עוד לא הושלמה`}))}
window.MosditClose=Object.freeze({LINES,clean,mount,attention,view});
})();
