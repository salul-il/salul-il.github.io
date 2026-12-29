/* fin-import.js: the part of the strength screen that takes an audited report (finreport.js) into the form.
   Every line that was found is shown with its source, and only what the user approves enters the form.
   Browser only: neither the file nor its lines are sent or saved. */
(function(){
"use strict";
const html=`<details id="fi"><summary>קליטת דוח כספי מבוקר</summary><p class="note">ממלא את הטופס מתוך המאזן, הדוח על הפעילויות והבאורים, לשתי השנים שבדוח. אפשר להשתמש בו לבד, או להשלים סעיפים שאין במאזן הבוחן, כמו פחת ושכר מינהלה. כל סכום מוצג לאישור, ורק מה שתאשרו ייכנס לטופס. דוח סרוק נקרא בערך בחצי דקה לעשרה עמודים.</p>
   <label class="f">קובץ הדוח הכספי (PDF, אקסל או CSV)<input id="rf" type="file" accept=".pdf,.xlsx,.xls,.csv"></label><p class="note">יש דוח שלא נקרא טוב? <button class="btn g" type="button" id="rt">הורדת תבנית קבועה למילוי</button></p><p id="rs" role="status"></p><div id="rr"></div></details>`;
/* amounts that may already be counted in another field of the form */
const PAIR={ex_dep:['fixed','הפחת מקטין גם את הרכוש הקבוע'],longterm:['bank','הלוואות לזמן ארוך עלולות להיות כלולות גם בשורת האשראי'],ga_salary:['ex_teach','שכר המינהלה עלול להיות כלול גם בשכר עובדי ההוראה']};

/* groups: the sections of the form. filled(y): a trial balance was taken in for this year */
function mount({m,H,groups,label,field,setMark,marked,Y,skip,filled,changed,done}){
  const {esc,num,ils,toast,readBook,xlDate}=H,$=s=>m.querySelector(s),live=()=>m.isConnected||!!m.dataset.keep,r2=n=>Math.round(n*100)/100;
  const labels=groups.flatMap(g=>g[1]),form=(y,k)=>num(field(y,k).value),SRC='מהדוח הכספי';
  let rep=null,load=0,only='',sent={cur:{},prev:{}},moved=false,dirty=false; // dirty: approved lines changed after the last transfer
  /* which year of the report goes to which column of the form: [[y,year]…] */
  const map=()=>{const f=y=>+field(y,'year').value||0,cur=f('cur')||(f('prev')?f('prev')+1:rep.years[0]),prev=f('prev')||cur-1;
    return [['cur',cur],['prev',prev]].filter(x=>rep.years.includes(x[1]))};
  const use=()=>map().filter(x=>!only||x[0]===only),amount=(r,yr)=>r.vals[yr]||0;
  const sure=r=>r.k&&!r.why,open=()=>rep.rows.filter(r=>r.k!=='skip'&&!r.ok&&(r.pts||use().some(([,yr])=>amount(r,yr))));
  const pairs=()=>{const ks=new Set(rep.rows.filter(r=>r.ok).map(r=>r.k)),U=use();
    return Object.keys(PAIR).filter(k=>ks.has(k)&&!ks.has(PAIR[k][0])&&U.some(([y])=>filled(y)&&form(y,PAIR[k][0]))).map(k=>`${PAIR[k][1]}. כדי שלא ייספר פעמיים, בדקו גם את „${label(PAIR[k][0])}”.`)};
  const UNIT={ask:'בקובץ מוזכרים אלפי שקלים, אבל לא ברור אם כל הדוח באלפים, ולכן הסכומים לא הוכפלו. בדקו בדוח לפני האישור.',none:'לא נמצא בקובץ אם הסכומים בשקלים או באלפי שקלים. בדקו בדוח לפני האישור.'};
  const CHECK={balance:['סך הנכסים שווה לסך ההתחייבויות והנכסים נטו','סכומי המאזן שנקראו לא מסתדרים עם הסך הכולל שבדוח'],surplus:['ההכנסות פחות ההוצאות שוות לעודף או לגירעון שבדוח','ההכנסות פחות ההוצאות שנקראו לא שוות לעודף או לגירעון שבדוח']};
  const row=(r,i)=>{const U=use();
    return `<tr class="${!r.k||r.why&&!r.ok?'ch':''}"><td class="tc">${r.k&&r.k!=='skip'?`<input type="checkbox" data-ra="${i}"${r.ok?' checked':''} aria-label="אישור ${esc(r.name)}">`:''}</td><td class="tname">${esc(r.name)}<small class="src">${esc(r.page)}</small></td>
     ${U.map(([y,yr])=>`<td class="n" data-l="${yr}">${r.k==='skip'?ils(amount(r,yr)):`<input type="number" step="any" data-rv="${i}" data-yr="${yr}" value="${amount(r,yr)||''}" aria-label="${esc(r.name)}, ${yr}">`}</td>`).join('')}
     <td class="tsec"><button class="btn g pkb" type="button" data-rs="${i}" aria-haspopup="dialog" aria-label="סעיף לשורה ${esc(r.name)}: ${r.k?esc(label(r.k)):'לא נבחר'}">${r.k?esc(label(r.k)):'בחירת סעיף'}</button></td><td class="twhy">${r.why?esc(r.why)+'.':r.k==='skip'?'':'זוהה'}</td></tr>`};
  const show=()=>{if(!rep)return;const M=map(),U=use();
    if(!M.length){$('#rs').textContent=`שנות הדוח (${rep.years.join(', ')}) לא מתאימות לשנים שבטופס. תקנו את „שנת הדוח” בטופס ובחרו את הקובץ שוב.`;$('#rr').innerHTML='';return}
    const ix=rep.rows.map((r,i)=>i).filter(i=>U.some(([,yr])=>rep.rows[i].vals[yr]!=null)),of=f=>ix.filter(i=>f(rep.rows[i])),un=of(r=>!r.k),sk=of(r=>r.k==='skip');
    const hot=of(r=>r.k&&r.k!=='skip'&&r.why).length,ready=of(r=>sure(r)&&r.k!=='skip').length;
    $('#rs').innerHTML=`<b>נמצאו ${ix.length-sk.length} שורות לאישור.</b> ${ready} זוהו, ${hot} זוהו וצריך לבדוק${un.length?`, ${un.length} לא זוהו`:''}.${rep.scanned?' הדוח סרוק: השוו כל מספר לדוח לפני האישור.':''}`;
    const T=(L,name)=>`<tr class="tg"><th colspan="${U.length+4}">${esc(name)}</th></tr>`+L.map(i=>row(rep.rows[i],i)).join('');
    const notes=(rep.unit>1?['הדוח מוצג באלפי ש״ח. הסכומים הוכפלו ב-1,000, ולכן הם מעוגלים.']:rep.unsure?[UNIT[rep.unsure]]:[]).concat(rep.checks.filter(c=>U.some(x=>x[1]===c.y)&&c.ok!==null).map(c=>`${c.y}: ${CHECK[c.id][c.ok?0:1]}.`));
    $('#rr').innerHTML=(M.length>1?`<label class="f">איזו שנה להעביר לטופס<select id="ry"><option value="">שתי השנים</option>${M.map(([y,yr])=>`<option value="${y}"${only===y?' selected':''}>רק ${yr} (${esc(Y.find(x=>x[0]===y)[1])})</option>`).join('')}</select></label>`:'')
      +(notes.length?`<ul class="vlist">${notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>`:'')
      +`<div class="row"><button class="btn g" type="button" id="ra">אישור כל מה שזוהה (${ready})</button></div>
      <div class="scroll"><table class="tbt fit"><thead><tr><th><span class="vh">אישור</span></th><th>שורה בדוח</th>${U.map(([y,yr])=>`<th class="n">${yr}</th>`).join('')}<th>סעיף בטופס</th><th>מצב</th></tr></thead><tbody>
      ${un.length?T(un,`לא זוהו (${un.length}). בחרו סעיף, או „לא לכלול”`):''}${groups.map(g=>{const L=of(r=>g[1].some(f=>f[0]===r.k));return L.length?T(L,g[0]):''}).join('')}</tbody></table></div>
      ${sk.length?`<details><summary>שורות שלא ייכנסו לחישוב (${sk.length})</summary><div class="scroll"><table class="tbt fit"><tbody>${sk.map(i=>row(rep.rows[i],i)).join('')}</tbody></table></div></details>`:''}
      <p class="note" id="rn" role="status"></p><div class="row"><button class="btn" type="button" id="rg"></button></div>`;
    state()};
  /* the parts that follow the check boxes, without drawing the table again */
  const state=()=>{const n=rep.rows.filter(r=>r.ok).length,o=open().length;$('#rg').textContent=`העברת ${n} השורות שאושרו לטופס`;$('#rg').disabled=!n;
    const over=[...new Set(use().flatMap(([y,yr])=>labels.filter(([k])=>rep.rows.some(r=>r.ok&&r.k===k&&amount(r,yr))&&form(y,k)&&marked(y,k).indexOf(SRC)!==0).map(([,l])=>l)))];
    $('#rn').textContent=[moved&&dirty?'שיניתם שורות אחרי ההעברה. לחצו שוב על העברה כדי לעדכן את הטופס.':'',o?`${o} שורות עוד לא אושרו, ולא ייכנסו לטופס.`:'',over.length?`יחליף סכום שכבר נמצא בטופס: ${over.slice(0,5).join(', ')}${over.length>5?` ועוד ${over.length-5}`:''}.`:'',...pairs()].filter(Boolean).join(' ')};
  const transfer=()=>{const U=use(),A=rep.rows.filter(r=>r.ok);let n=0;
    U.forEach(([y,yr])=>{const by={},empty=!filled(y)&&!labels.some(([k])=>form(y,k));
      A.forEach(r=>{const v=amount(r,yr);if(v)by[r.k]=r2((by[r.k]||0)+v)});
      /* a line that moved to another field since the last transfer must not stay in the old one */
      Object.keys(sent[y]).forEach(k=>{if(!(k in by)&&marked(y,k).indexOf(SRC)===0){field(y,k).value='';setMark(y,k,'')}});
      Object.keys(by).forEach(k=>{field(y,k).value=by[k];setMark(y,k,SRC+(rep.template?' (תבנית)':rep.scanned?' (סרוק)':''));n++});sent[y]=by;
      field(y,'year').value=yr;if(empty)field(y,'source').value='דוח מבוקר'});
    if(!n)return toast('בשורות שאושרו אין סכומים לשנה שנבחרה');
    moved=true;dirty=false;changed('הטופס מולא מהדוח הכספי. בדקו אותו ולחצו על חישוב.');done();show();const o=open().length;
    $('#rn').textContent=`${n} סכומים הועברו לטופס.${o?` ${o} שורות לא אושרו ולא נכללו.`:''}`;toast('הסכומים הועברו לטופס')};
  $('#rf').onchange=async e=>{const f=e.target.files[0],id=++load;e.target.value='';if(!f)return;rep=null;only='';moved=false;sent={cur:{},prev:{}};$('#rr').innerHTML='';$('#rs').textContent='קורא את הדוח…';
    try{const r=await window.FinReport.read(f,{readBook,xlDate,labels,progress:(i,n)=>{if(id===load&&live())$('#rs').textContent=`הדוח סרוק. קורא את הטקסט מתוך התמונה: עמוד ${i} מתוך ${n}…`}});
      if(id!==load||!live())return;rep=r;
      /* next to a trial balance the report usually only completes the last year */
      const M=map(),has=M.filter(([y])=>filled(y));if(has.length===1&&M.length===2)only=has[0][0];show()}
    catch(er){if(id===load&&live())$('#rs').textContent=er&&er.user||'לא הצלחתי לקרוא את הדוח.'}};
  $('#rr').addEventListener('change',e=>{const t=e.target,r=rep&&rep.rows[+(t.dataset.ra??t.dataset.rv)];
    if(t.id==='ry'){only=t.value;show()}
    else if(t.dataset.ra!=null){r.ok=t.checked;dirty=true;state()}
    else if(t.dataset.rv!=null){r.vals[t.dataset.yr]=num(t.value);dirty=true;state()}});
  $('#rr').addEventListener('click',async e=>{const t=e.target.closest('button');if(!t||!rep)return;
    if(t.id==='ra'){const U=use();dirty=true;rep.rows.forEach(r=>{if(sure(r)&&r.k!=='skip'&&U.every(([y,yr])=>!amount(r,yr)||!form(y,r.k)||marked(y,r.k).indexOf(SRC)===0))r.ok=true});show();
      if(U.some(([y])=>filled(y)))toast('סומנו רק סעיפים שחסרים בטופס')}
    else if(t.id==='rg')transfer();
    else if(t.dataset.rs!=null){const R=rep,r=R.rows[+t.dataset.rs],HINT={act:'ex_teach',ga:'ga_other',inc:'inc_other',current:'cash',longa:'longdep',short:'bank',long:'longterm',net:'restricted'};
      const to=await window.SectionPicker.open({root:m,esc,title:'לאיזה סעיף שייכת השורה?',sub:`${r.name} · ${use().map(([,yr])=>ils(amount(r,yr))).join(' · ')}`,groups,skip,cats:()=>[],cur:{k:r.k},hint:HINT[r.grp]||'',plain:true});
      if(!to||rep!==R||!live())return;r.k=to.k;r.why='';r.ok=to.k!=='skip';dirty=true;show();const b=$('#rr tr.ch [data-rs]')||$(`[data-rs="${t.dataset.rs}"]`);if(b)b.focus({preventScroll:true})}});
  $('#rt').onclick=()=>{const y=num(field('cur','year').value)||new Date().getFullYear()-1;
    window.MosditExport.file({what:'תבנית לדוח כספי',name:'תבנית-דוח-כספי.csv',csv:true,count:0,table:[['סעיף',String(y),String(y-1)],...labels.map(l=>[l[1],'',''])]})};
  return{
    /* a trial balance replaced the amounts of this year */
    replaced(y){sent[y]={};if(rep)show()},
    /* report lines that were left out of a form that the report filled */
    left(){if(!rep||!moved)return[];const L=rep.rows.filter(r=>r.k!=='skip'&&!r.ok&&use().some(([y,yr])=>!filled(y)&&amount(r,yr)));
      return L.length?[`שורות מהדוח הכספי שלא אושרו ולא נכללו (${L.length}): ${L.slice(0,5).map(r=>r.name).join(', ')}${L.length>5?' ועוד':''}`]:[]}}}
window.FinImport={html,mount};
})();
