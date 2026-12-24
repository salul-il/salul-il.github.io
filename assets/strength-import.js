/* strength-import.js: fills the strength form from files, in the browser only: a trial balance, and then
   amounts it lacks from an audited report, a split of one account, or a split of Ministry income by Mitar files.
   Only field totals reach the server. Any amount that is not simply a trial balance account is marked next to its field. */
(function(){
"use strict";
const SKIP=['skip','לא לכלול (הון ויתרות פתיחה)'];
const COLUMNS=[['','—'],['code','מספר חשבון'],['name','שם חשבון'],['debit','חובה'],['credit','זכות'],['bal','יתרה'],['open','יתרת פתיחה']];
const html=Y=>`<div class="panel tbi"><h2>קליטת מאזן בוחן</h2><div class="fl"><label class="f">לאיזו שנה<select id="ty">${Y.map(y=>`<option value="${y[0]}">${y[1]}</option>`).join('')}</select></label><label class="f">קובץ מאזן בוחן (PDF, אקסל או CSV)<input id="tf" type="file" accept=".pdf,.xlsx,.xls,.csv"></label></div>
   <p class="note">השדות למטה מתמלאים לבד. הקובץ ושמות החשבונות נשארים בדפדפן, ולא נשלחים לשרת. הסעיפים שתבחרו לחשבונות והקטגוריות שתוסיפו נזכרים בדפדפן הזה בלבד, לפעם הבאה. קליטה מחליפה את מה שהוזן באותה שנה. <button class="btn g" id="tdel" type="button" data-ask="הבחירות והקטגוריות השמורות" hidden>מחיקת הבחירות והקטגוריות השמורות</button></p><p id="ts" role="status"></p><div id="tr"></div>
   <details><summary>השלמת סעיפים חסרים מתוך דוח כספי מבוקר</summary><p class="note">לסעיפים שלרוב אין במאזן בוחן, כמו פחת, התחייבות לפיצויים ושכר מינהלה. הסכומים מוצגים לבחירה, ורק מה שתסמנו ייכנס לטופס. גם דוח סרוק נקרא, וזה לוקח בערך חצי דקה לעשרה עמודים.</p><label class="f">קובץ הדוח הכספי (PDF)<input id="rf" type="file" accept=".pdf"></label><p id="rs" role="status"></p><div id="rr"></div></details>
   <details><summary>פיצול משרד החינוך לפי קובצי מיתר</summary><p class="note">מפריד בין מוכרים לבין שירותים וקולות קוראים. בחרו את קובצי התשלומים ממיתר (CHESHBONIT) של כל חודשי השנה, כולם יחד.</p><label class="f">קובצי מיתר (CSV או אקסל)<input id="gf" type="file" accept=".csv,.xlsx,.xls,text/csv" multiple></label><p id="gs" role="status"></p><div id="gr"></div></details>
   <details><summary>אין מאזן בוחן? בנייה מתנועות הבנק</summary><p class="note">בוחרים קובץ תנועות של שנה שלמה מחשבון אחד, כמו שמורידים מאתר הבנק. התנועות מקובצות לפי הסיווג או התיאור, ומה שלא ברור מחכה לבחירה שלכם. הקליטה מחליפה את מה שהוזן באותה שנה.</p><label class="f">תנועות בנק (אקסל או CSV)<input id="kf" type="file" accept=".xlsx,.xls,.csv"></label><p id="ks" role="status"></p></details>
   ${window.YearCheck.html}</div>`;

/* the user's choices for accounts, kept in this browser only (they hold account names).
   org, any: the section of an account, for this body and for others; tag: its category; cats: the user's categories */
const memory=()=>{let uid=null,data={org:{},any:{},tag:{},cats:[]};const L=window.LocalFiles;
  const ready=(async()=>{try{if(!L||!L.available())return;uid=await window.Backend.uid();const d=await L.getNote(uid,'strength-accounts');
    if(d&&d.org&&d.any)data={org:{...d.org,...data.org},any:{...d.any,...data.any},tag:{...d.tag,...data.tag},cats:[...(Array.isArray(d.cats)?d.cats:[]),...data.cats]}}catch(e){uid=null}})();
  const save=()=>ready.then(()=>{if(uid)L.setNote(uid,'strength-accounts',data).catch(()=>{})});
  const key=(d,a)=>[d.name,a.code,a.name].join('|'),gen=a=>a.sec+'|'+a.name,tag=(k,c)=>{if(c)data.tag[k]=c;else delete data.tag[k]};
  return{ready,has:()=>!!(Object.keys(data.org).length||data.cats.length),cats:()=>data.cats,
    get(d,a){const o=key(d,a),g=gen(a);return data.org[o]?{k:data.org[o],cat:data.tag[o],why:'לפי הבחירה שלכם בפעם הקודמת'}:!a.k&&data.any[g]?{k:data.any[g],cat:data.tag['*'+g],why:'לפי הבחירה שלכם במאזן של גוף אחר. לוודא'}:null},
    set(d,...list){list.forEach(a=>{if(a.code==='?')return;const o=key(d,a),g=gen(a);data.org[o]=a.k;tag(o,a.cat);if(a.sec!=='supp'&&a.sec!=='staff'){data.any[g]=a.k;tag('*'+g,a.cat)}});save()},
    addCat(name,k){const c={id:'c'+Date.now().toString(36)+data.cats.length,name,k};data.cats.push(c);save();return c},
    delCat(id){data.cats=data.cats.filter(c=>c.id!==id);for(const k in data.tag)if(data.tag[k]===id)delete data.tag[k];save()},
    snap:()=>({org:{...data.org},any:{...data.any},tag:{...data.tag}}),back(s){data={...s,cats:data.cats};save()},
    async clear(){await ready;data={org:{},any:{},tag:{},cats:[]};if(uid)await L.delNote(uid,'strength-accounts')}}};

function mount({m,H,fields,Y,changed}){
  const {esc,num,ils,readBook,readFile,findCol,toast}=H,$=s=>m.querySelector(s),TB=window.TrialBalance,mem=memory();
  const imp={},mark={cur:{},prev:{}},FORM=fields.filter(g=>!g[1].some(f=>f[0].startsWith('mv_'))),ALL=FORM.flatMap(g=>g[1]),label=k=>k==='skip'?SKIP[1]:ALL.find(f=>f[0]===k)[1];
  const field=(y,k)=>m.querySelector(`[data-y="${y}"][data-k="${k}"]`),yname=y=>Y.find(x=>x[0]===y)[1],year=()=>$('#ty').value,r2=n=>Math.round(n*100)/100;
  const live=()=>m.isConnected,parts=a=>a.parts||[{k:a.k,net:a.net,cat:a.cat}];
  const catOf=(k,id)=>id&&mem.cats().find(c=>c.id===id&&c.k===k)||null,secName=(k,id)=>{const c=catOf(k,id);return label(k)+(c?' · '+c.name:'')};
  const setMark=(y,k,src)=>{const e=field(y,k);let s=e.parentElement.querySelector('.src');if(src){mark[y][k]=src;if(!s){s=document.createElement('small');s.className='src';e.after(s)}s.textContent=src}else{delete mark[y][k];if(s)s.remove()}};
  const add=(y,a,s)=>parts(a).forEach(p=>{const v=TB.amount(p.k,p.net);if(v){const e=field(y,p.k);e.value=r2(num(e.value)+s*v)||''}});
  /* change an account: only the fields involved move, so amounts typed by hand are kept */
  let last=null; // the latest assignment, so it can be undone
  const change=(y,a,fn)=>{last=null;add(y,a,-1);const was=parts(a).map(p=>p.k);fn(a);add(y,a,1);
    const split=new Set(imp[y].accounts.filter(x=>x.parts&&x.parts.some(p=>p.k!==x.parts[0].k)).flatMap(x=>x.parts.map(p=>p.k)));
    [...was,...parts(a).map(p=>p.k)].forEach(k=>{if(!k||k==='skip')return;if(split.has(k))setMark(y,k,a.parts?a.by:mark[y][k]||'פיצול ידני');else if(/^פיצול/.test(mark[y][k]||''))setMark(y,k,'')});
    changed('הנתונים השתנו. לחצו שוב על חישוב.')};
  /* where an account probably belongs, to open that card first */
  const HINT={act:'ex_teach',ga:'ga_other',fin:'finance',inc:'inc_other',cash:'cash',supp:'suppliers',staff:'staffdue'};
  const pick=(title,sub,cur,a)=>window.SectionPicker.open({root:m,esc,title,sub,groups:FORM,skip:SKIP,cats:mem.cats,cur,hint:a?HINT[a.sec]||(a.net>0?'fixed':'bank'):'',
    add:(n,k)=>{$('#tdel').hidden=false;return mem.addCat(n,k)},del:id=>mem.delCat(id)});
  const picked=new Set(); // accounts marked for one shared assignment
  const assign=(y,ids,to)=>{const d=imp[y],L=ids.map(i=>d.accounts[i]),was=L.map(a=>({k:a.k,cat:a.cat,why:a.why})),snap=mem.snap();
    L.forEach(a=>change(y,a,()=>{a.k=to.k;a.cat=to.cat;a.why=''}));mem.set(d,...L);last={y,L,was,snap,text:`${L.length===1?`„${L[0].name}” שויך`:L.length+' חשבונות שויכו'} ל„${secName(to.k,to.cat)}”.`};
    picked.clear();$('#tdel').hidden=false;show()};
  const undo=()=>{const u=last;u.L.forEach((a,i)=>change(u.y,a,()=>Object.assign(a,u.was[i])));mem.back(u.snap);$('#tdel').hidden=!mem.has();show()};

  /* ---- the accounts of one year ---- */
  let sp=null,spk=null; // the account whose split form is open, and the section chosen in it
  const GROUP={inc:'הכנסות',act:'הוצאות הפעילות',ga:'הנהלה וכלליות',fin:'מימון',cash:'מזומנים ובנקים',supp:'ספקים',staff:'עובדים ומוסדות',bal:'רכוש, התחייבויות ונכסים נטו'};
  const all=(ids,text,name)=>{const L=ids.filter(i=>!imp[year()].accounts[i].parts);return L.length?`<label class="tall"><input type="checkbox" data-ga="${L.join()}" aria-label="${esc(name)}">${esc(text)}</label>`:''};
  const trow=(y,i,why)=>{const d=imp[y],a=d.accounts[i],side=a.net>0?'חובה':'זכות';
    return `<tr class="${a.k?'':'ch'}"><td class="tc">${a.parts?'':`<input type="checkbox" data-pk="${i}" aria-label="סימון ${esc(a.name)}">`}</td><td class="tcode">${esc(a.code)}</td><td class="tname">${esc(a.name)}</td><td class="n tamt">${d.scanned?`<input type="number" step="any" min="0" data-tn="${i}" value="${Math.abs(a.net)}" aria-label="סכום לחשבון ${esc(a.name)}">`:ils(Math.abs(a.net))} ${side}</td>
     <td class="tsec">${a.parts?a.parts.map(p=>`${esc(secName(p.k,p.cat))}: ${ils(Math.abs(p.net))}`).join('<br>'):`<button class="btn g pkb" type="button" data-ti="${i}" aria-haspopup="dialog" aria-label="סעיף לחשבון ${esc(a.name)}: ${a.k?esc(secName(a.k,a.cat)):'לא נבחר'}">${a.k?esc(secName(a.k,a.cat)):'בחירת סעיף'}</button>`} ${a.parts?`<button class="btn g" type="button" data-tu="${i}">ביטול פיצול</button>`:a.k&&a.k!=='skip'?`<button class="btn g" type="button" data-tp="${i}">פיצול</button>`:''}</td>${why?`<td class="twhy">${esc(a.why)}${a.low?' הסכום בסריקה לא ברור.':''}</td>`:''}</tr>`
     +(sp===i?`<tr><td colspan="${why?6:5}"><div class="fl"><label class="f">כמה להעביר (סכום או אחוז, למשל 15%)<input id="tpa" inputmode="decimal"></label><div class="f">לאיזה סעיף<button class="btn g pkb" id="tpk" type="button" aria-haspopup="dialog">${spk?esc(secName(spk.k,spk.cat)):'בחירת סעיף'}</button></div></div><div class="row"><button class="btn" type="button" id="tpg">העברה</button><button class="btn g" type="button" id="tpx">ביטול</button></div></td></tr>`:'')};
  /* one table of accounts; with several source groups, each gets a heading that marks the whole group */
  const ttable=(ids,why,name)=>{const y=year(),d=imp[y],by=new Map();if(why)ids.forEach(i=>{const g=GROUP[d.accounts[i].sec]||'קבוצה לא ידועה';by.set(g,[...(by.get(g)||[]),i])});
    const rows=by.size>1?[...by].map(([g,L])=>`<tr class="tg"><th colspan="6">${all(L,`${g} (${L.length})`,`סימון הקבוצה ${g}`)||esc(g)}</th></tr>`+L.map(i=>trow(y,i,why)).join('')).join(''):ids.map(i=>trow(y,i,why)).join('');
    return `<div class="scroll"><table class="tbt"><thead><tr><th>${all(ids,'הכל','סימון כל החשבונות: '+name)}</th><th>חשבון</th><th>שם</th><th class="n">יתרה</th><th>סעיף</th>${why?'<th>למה לבדוק</th>':''}</tr></thead><tbody>${rows}</tbody></table></div>`};
  /* the check boxes and the bar follow the marked accounts, without drawing the tables again */
  const marks=()=>{m.querySelectorAll('[data-pk]').forEach(e=>{e.checked=picked.has(+e.dataset.pk)});
    m.querySelectorAll('[data-ga]').forEach(e=>{const L=e.dataset.ga.split(',').map(Number),n=L.filter(i=>picked.has(i)).length;e.checked=n===L.length;e.indeterminate=n>0&&n<L.length});
    const b=$('#tbar');if(b){b.hidden=!picked.size;$('#tbn').textContent=picked.size===1?'חשבון אחד מסומן':picked.size+' חשבונות מסומנים'}};
  const yc=window.YearCheck.mount({m,H,imp,fields:ALL,field});
  const show=()=>{showAll();yc.update()};
  const showAll=()=>{const y=year(),d=imp[y];if(!d){$('#ts').textContent='';$('#tr').innerHTML='';return}
    const op=[...m.querySelectorAll('#tr details')].map(x=>x.open);
    const ix=d.accounts.map((a,i)=>i),un=ix.filter(i=>!d.accounts[i].k),ck=ix.filter(i=>d.accounts[i].k&&(d.accounts[i].why||d.accounts[i].low));
    $('#ts').innerHTML=`<b>${esc(yname(y))}: נקלטו ${d.accounts.length} חשבונות${d.name?' של '+esc(d.name):''}.</b> `+(un.length?`${un.length===1?'חשבון אחד לא זוהה':un.length+' חשבונות לא זוהו'}. בחרו להם סעיף לפני החישוב.`:'כל החשבונות שויכו לסעיפים.');
    const none=[['ex_dep','פחת'],['longterm','התחייבות לפיצויים והלוואות לזמן ארוך'],['grants','הקצבות לקבל'],['restricted','נכסים בהגבלה'],['ga_salary','שכר מינהלה']].filter(x=>!num(field(y,x[0]).value)).map(x=>x[1]);
    const off=TB.review(d),notes=(d.scanned&&!off.length&&d.printed.length?[`המאזן מאוזן, וכל ${d.printed.length} הסכומים המודפסים שנבדקו שווים לסכומי החשבונות.`]:off).concat(d.warn,d.year?[]:['שנת הדוח לא מופיעה בקובץ. מלאו אותה בטופס.'],d.months?[]:['תקופת הדוח לא מופיעה בקובץ. בדקו את חודשי הפעילות בטופס.'],none.length?['לא נמצאו במאזן ונשארו ריקים: '+none.join(', ')+'. אפשר להשלים אותם מתוך הדוח הכספי (למטה), לפצל חשבון שבו הם כלולים, או להזין בטופס.']:[]);
    const by={};ix.forEach(i=>parts(d.accounts[i]).forEach(p=>{if(p.k)(by[p.k]=by[p.k]||[]).push([i,p.net,p.cat])}));
    $('#tr').innerHTML=(last&&last.y===y?`<div class="row tundo"><span>${esc(last.text)}</span><button class="btn g" type="button" id="tundo">ביטול השיוך</button></div>`:'')+(d.confirm.length?`<h3>לאשר לפני החישוב</h3>${d.confirm.map((c,i)=>`<label class="ok"><input type="checkbox" data-tc="${i}"${d.ok[i]?' checked':''}> ${esc(c)}</label>`).join('')}${d.flip?'<button class="btn g" type="button" id="tflip">החלפה בין חובה לזכות</button>':''}`:'')
      +(un.length?`<h3>חשבונות שלא זוהו</h3>${ttable(un,true,'שלא זוהו')}`:'')
      +(notes.length?`<h3>לתשומת לב</h3><ul class="vlist">${notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>`:'')
      +(ck.length?`<details${un.length?'':' open'}><summary>שויכו, וכדאי לבדוק (${ck.length})</summary>${ttable(ck,true,'שכדאי לבדוק')}</details>`:'')
      +`<details><summary>כל החשבונות לפי סעיף (${d.accounts.length})</summary>${all(ix,'סימון כל החשבונות במאזן','סימון כל החשבונות במאזן')}${[...ALL.map(f=>f[0]),'skip'].filter(k=>by[k]).map(k=>{const cs=Object.create(null);by[k].forEach(x=>{const c=catOf(k,x[2]);if(c)cs[c.name]=(cs[c.name]||0)+TB.amount(k,x[1])});
        return `<h3>${esc(label(k))}${k==='skip'?'':' · '+ils(by[k].reduce((s,x)=>s+TB.amount(k,x[1]),0))}</h3>${Object.keys(cs).length?`<p class="note">מתוכם לפי קטגוריה: ${Object.entries(cs).map(([n,v])=>esc(n)+' '+ils(v)).join(', ')}</p>`:''}${ttable([...new Set(by[k].map(x=>x[0]))],false,label(k))}`}).join('')}</details>`
      +`<div class="tbar" id="tbar" role="region" aria-label="שיוך החשבונות המסומנים" hidden><b id="tbn" role="status"></b><button class="btn" type="button" id="tbg">שיוך לסעיף</button><button class="btn g" type="button" id="tbx">ביטול הסימון</button></div>`;
    const dd=[...m.querySelectorAll('#tr details')];if(dd.length===op.length)dd.forEach((x,i)=>{x.open=op[i]});
    /* the same account can appear in two lists; the split form is needed once */
    [...m.querySelectorAll('#tpa')].slice(1).forEach(e=>e.closest('tr').remove());marks()};
  const accept=(y,d)=>{sp=null;last=null;picked.clear();d.ok=d.confirm.map(()=>false);d.accounts.forEach(a=>{const c=mem.get(d,a);if(c)Object.assign(a,c)});
    imp[y]=d;m.querySelectorAll(`[data-y="${y}"][data-a]`).forEach(x=>{x.value='';setMark(y,x.dataset.k,'')});
    d.accounts.forEach(a=>add(y,a,1));
    field(y,'year').value=d.year||'';field(y,'months').value=d.months>=1&&d.months<=12?d.months:12;field(y,'source').value='מאזן בוחן';
    if(d.months>12)d.months=0;
    if(d.name&&y==='cur')$('#fn').value=d.name.slice(0,80);
    $('#ty').value=y;$('#tr').innerHTML='';show();$('#tdel').hidden=!mem.has();changed('השדות מולאו מהמאזן. בדקו אותם ולחצו על חישוב.')};
  let load=0;
  $('#ty').onchange=()=>{sp=null;picked.clear();show()};
  $('#tf').onchange=async e=>{const f=e.target.files[0],y=year(),id=++load;e.target.value='';if(!f)return;
    $('#ts').textContent='קורא את הקובץ…';$('#tr').innerHTML='';
    try{await mem.ready;const d=await TB.read(f,{readBook,findCol,progress:(i,n)=>{if(id===load&&live())$('#ts').textContent=`הקובץ סרוק. קורא את הטקסט מתוך התמונה: עמוד ${i} מתוך ${n}…`}});if(id!==load||!live())return;accept(y,d)
    }catch(er){if(id!==load||!live())return;show();$('#ts').textContent=er&&er.user||'לא הצלחתי לקרוא את הקובץ. נסו לשמור אותו כאקסל (xlsx) ולקלוט שוב.';if(er&&er.sheets&&er.sheets.length)columns(y,er.sheets)}};

  /* ---- a cash-basis trial balance out of bank movements ---- */
  $('#kf').onchange=async e=>{const f=e.target.files[0],y=year(),id=++load;e.target.value='';if(!f)return;$('#ks').textContent='קורא את הקובץ…';
    try{await mem.ready;const b=await window.BankBook.read(f,H);if(id!==load||!live())return;accept(y,window.BankBook.toTrial(b));$('#ks').textContent=`${b.rows.length} תנועות קובצו ל-${imp[y].accounts.length} שורות. הן מופיעות למעלה.`}
    catch(er){if(id===load&&live())$('#ks').textContent=er&&er.user||'לא הצלחתי לקרוא את הקובץ.'}};

  /* ---- headings not recognised: the user says what each column is ---- */
  const columns=(y,sheets)=>{const s=sheets.slice().sort((a,b)=>b.rows.length-a.rows.length)[0],full=s.rows.filter(r=>r.filter(c=>String(c??'').trim()).length>2),n=Math.min(12,Math.max(0,...full.map(r=>r.length)));
    if(full.length<2||n<3)return;
    $('#ts').textContent='לא זיהיתי את העמודות בקובץ. סמנו מעל כל עמודה מה יש בה: שם חשבון, ואז חובה וזכות, או יתרה.';
    $('#tr').innerHTML=`<div class="scroll"><table><thead><tr>${Array.from({length:n},(_,i)=>`<th><select data-cm="${i}" aria-label="סוג עמודה ${i+1}">${COLUMNS.map(c=>`<option value="${c[0]}">${c[1]}</option>`).join('')}</select></th>`).join('')}</tr></thead><tbody>${full.slice(0,8).map(r=>`<tr>${Array.from({length:n},(_,i)=>`<td>${esc(String(r[i]??'').slice(0,40))}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="row"><button class="btn" type="button" id="cmg">קליטה לפי הסימון</button></div>`;
    $('#cmg').onclick=()=>{const map={};let twice=false;m.querySelectorAll('[data-cm]').forEach(e=>{if(e.value){if(e.value in map)twice=true;map[e.value]=+e.dataset.cm}});
      if(twice||!('name' in map)||!('bal' in map||'debit' in map&&'credit' in map)){$('#ts').textContent=twice?'סימנתם את אותו סוג בשתי עמודות.':'צריך לסמן שם חשבון, ובנוסף חובה וזכות או יתרה.';return}
      const d=TB.parse(s.rows,findCol,map);if(!d||!d.accounts.length){$('#ts').textContent='לא נמצאו חשבונות עם סכומים בעמודות שסימנתם.';return}
      d.confirm.unshift('העמודות סומנו ידנית. בדקתי שהסכומים והחשבונות נקלטו נכון');accept(y,d)}};

  /* ---- changes to accounts ---- */
  $('#tr').addEventListener('change',e=>{const t=e.target,y=year(),d=imp[y];if(!d)return;
    if(t.dataset.pk!=null){t.checked?picked.add(+t.dataset.pk):picked.delete(+t.dataset.pk);marks()}
    else if(t.dataset.ga!=null){t.dataset.ga.split(',').forEach(i=>t.checked?picked.add(+i):picked.delete(+i));marks()}
    else if(t.dataset.tn!=null){const v=num(t.value);change(y,d.accounts[+t.dataset.tn],a=>{a.net=a.net<0?-v:v;delete a.parts;delete a.low});show()}
    else if(t.dataset.tc!=null){d.ok[+t.dataset.tc]=t.checked}});
  /* after the dialog the tables are drawn again, so the focus goes to the next account that still waits */
  const choose=async(y,ids)=>{const d=imp[y],L=ids.map(i=>d.accounts[i]),a=L[0],one=L.length===1;
    const to=await pick(one?'לאיזה סעיף שייך החשבון?':`לאיזה סעיף לשייך ${L.length} חשבונות?`,one?`${a.name} · ${ils(Math.abs(a.net))} ${a.net>0?'חובה':'זכות'}`:L.slice(0,3).map(x=>x.name).join(', ')+(L.length>3?` ועוד ${L.length-3}`:''),one?{k:a.k,cat:a.cat}:{},L.every(x=>x.sec===a.sec)?a:null);
    if(!live()||imp[y]!==d||year()!==y)return;if(to)assign(y,ids,to);else show();
    const f=$('#tr tr.ch [data-ti]')||$(`[data-ti="${ids[0]}"]`);if(one&&f)f.focus({preventScroll:true})};
  $('#tr').addEventListener('click',e=>{const t=e.target,y=year(),d=imp[y];if(!d||t.tagName!=='BUTTON')return;
    if(t.dataset.ti!=null)choose(y,[+t.dataset.ti]);
    else if(t.id==='tbg')choose(y,[...picked].sort((a,b)=>a-b));
    else if(t.id==='tbx'){picked.clear();marks()}
    else if(t.id==='tundo')undo();
    else if(t.id==='tpk'){const a=d.accounts[sp];pick('לאיזה סעיף להעביר חלק מהחשבון?',a.name,spk||{},null).then(k=>{if(k)spk=k;const b=$('#tpk');if(b){b.textContent=spk?secName(spk.k,spk.cat):'בחירת סעיף';b.focus()}})}
    else if(t.dataset.tp!=null){sp=+t.dataset.tp;spk=null;picked.delete(sp);show();const f=$('#tpa');if(f)f.focus()}
    else if(t.id==='tpx'){sp=null;show()}
    else if(t.dataset.tu!=null){change(y,d.accounts[+t.dataset.tu],a=>{delete a.parts});show()}
    else if(t.id==='tflip'){last=null;d.accounts.forEach(a=>add(y,a,-1));TB.flipAll(d);d.accounts.forEach(a=>{const c=mem.get(d,a);if(c)Object.assign(a,c);add(y,a,1)});changed('הנתונים השתנו. לחצו שוב על חישוב.');show()}
    else if(t.id==='tpg'){const a=d.accounts[sp],s=$('#tpa').value.trim(),k=spk&&spk.k,cat=spk&&spk.cat,all=Math.abs(a.net),v=r2(/%$/.test(s)?all*num(s.slice(0,-1))/100:num(s));
      if(!k||secName(k,cat)===secName(a.k,a.cat))return toast('בחרו סעיף אחר');if(!(v>0&&v<all))return toast('הסכום צריך להיות גדול מ-0 וקטן מהיתרה של החשבון');
      const g=a.net<0?-1:1;change(y,a,()=>{a.by='פיצול ידני';a.parts=[{k:a.k,net:r2(a.net-g*v),cat:a.cat},{k,net:g*v,cat}]});sp=null;show()}});
  $('#tdel').onclick=async()=>{await mem.clear();last=null;$('#tdel').hidden=true;show();toast('הבחירות והקטגוריות השמורות נמחקו')};
  m.addEventListener('input',e=>{const t=e.target;if(t.dataset.a!=null&&mark[t.dataset.y][t.dataset.k])setMark(t.dataset.y,t.dataset.k,'')});

  /* ---- amounts from the audited report ---- */
  let rep=null,rload=0;
  const PAIR={ex_dep:['fixed','הפחת מקטין גם את הרכוש הקבוע'],longterm:['bank','הלוואות לזמן ארוך עלולות להיות כלולות גם בשורת האשראי'],ga_salary:['ex_teach','שכר המינהלה עלול להיות כלול גם בשכר עובדי ההוראה']};
  const showRep=()=>{const y=year();if(!rep)return;const yr=num(field(y,'year').value),f=rep.found[yr];
    if(!f){$('#rs').textContent=(yr?`בדוח אין סכומים לשנת ${yr}. `:`מלאו בטופס את שנת הדוח של ${yname(y)}. `)+`השנים שנמצאו בדוח: ${rep.years.join(', ')}.`;$('#rr').innerHTML='';return}
    $('#rs').textContent=`נמצאו בדוח סכומים לשנת ${yr}. סמנו מה להעביר לטופס.`+(rep.scanned?' הדוח סרוק והמספרים זוהו מתמונה: השוו אותם לדוח לפני הסימון.':'');
    const ks=ALL.map(a=>a[0]).filter(k=>f[k]),empty=k=>!num(field(y,k).value);ks.sort((a,b)=>empty(b)-empty(a));
    $('#rr').innerHTML=`<div class="scroll"><table><thead><tr><th>להעביר</th><th>סעיף</th><th class="n">בטופס</th><th class="n">בדוח</th><th>מקור בדוח</th></tr></thead><tbody>${ks.map(k=>`<tr class="${empty(k)?'ch':''}"><td><input type="checkbox" data-rk="${k}" aria-label="להעביר ${esc(label(k))}"></td><td>${esc(label(k))}</td><td class="n">${empty(k)?'חסר':ils(num(field(y,k).value))}</td><td class="n">${ils(f[k].sum)}</td><td>${f[k].src.map(s=>`${esc(s.name)} (עמוד ${s.page})`).join('<br>')}</td></tr>`).join('')}</tbody></table></div><p class="note">הסכום מהדוח מחליף את הסכום שבטופס. סעיף שבו זוהו רק חלק מהשורות עלול להיות חלקי, ולכן כדאי להעביר בעיקר את מה שחסר.</p><p class="note" id="rn" role="status"></p><div class="row"><button class="btn" type="button" id="rg">העברת המסומנים לטופס</button></div>`;
    $('#rg').onclick=()=>{const s=[...m.querySelectorAll('[data-rk]:checked')].map(e=>e.dataset.rk);if(!s.length)return toast('לא סומן אף סעיף');
      s.forEach(k=>{field(y,k).value=r2(f[k].sum);setMark(y,k,rep.scanned?'מהדוח הכספי (סרוק)':'מהדוח הכספי')});changed('הטופס השתנה. לחצו שוב על חישוב.');show();showRep();toast('הסכומים הועברו לטופס')}};
  $('#rr').addEventListener('change',e=>{const k=e.target.dataset.rk;if(!k)return;const n=[...m.querySelectorAll('[data-rk]:checked')].map(x=>x.dataset.rk).filter(x=>PAIR[x]&&num(field(year(),PAIR[x][0]).value)&&!m.querySelector(`[data-rk="${PAIR[x][0]}"]:checked`));
    $('#rn').textContent=n.map(x=>`${PAIR[x][1]}. כדי שלא ייספר פעמיים, בדקו גם את „${label(PAIR[x][0])}”.`).join(' ')});
  $('#rf').onchange=async e=>{const f=e.target.files[0],id=++rload;e.target.value='';if(!f)return;rep=null;$('#rr').innerHTML='';$('#rs').textContent='קורא את הדוח…';
    try{const r=await window.FinReport.read(f,(i,n)=>{if(id===rload&&live())$('#rs').textContent=`הדוח סרוק. קורא את הטקסט מתוך התמונה: עמוד ${i} מתוך ${n}…`});if(id!==rload||!live())return;rep=r;showRep()}
    catch(er){if(id===rload&&live())$('#rs').textContent=er&&er.user||'לא הצלחתי לקרוא את הדוח.'}};

  /* ---- Ministry of Education income by Mitar files ---- */
  let mit=null,gload=0;
  const MOE=['inc_moe','inc_services'];
  const showMit=()=>{const y=year(),d=imp[y];if(!mit)return;const yr=num(field(y,'year').value),R=mit.rows.filter(r=>r.cy===yr);
    if(!d||!R.length){$('#gs').textContent=!d?`קלטו קודם מאזן בוחן ל${yname(y)}.`:`בקבצים אין תשלומים לשנת ${yr||'(חסרה שנה בטופס)'}.`;$('#gr').innerHTML='';return}
    const by={},T={'מוכרים':0,'שירותים':0};R.forEach(r=>{by[r.topic]=(by[r.topic]||0)+r.exec});const un=Object.keys(by).filter(t=>!mit.cls[t]);
    Object.keys(by).forEach(t=>{if(mit.cls[t])T[mit.cls[t]]+=by[t]});
    const months=new Set(R.map(r=>r.cm)).size,need=+field(y,'months').value,moe=T['מוכרים'],ser=T['שירותים'];
    const sum=k=>d.accounts.reduce((s,a)=>s+parts(a).reduce((q,p)=>q+(p.k===k?-p.net:0),0),0),A=sum('inc_moe'),B=sum('inc_services'),all=A+B,gap=all-moe-ser;
    /* an unrecognised income account that explains the gap */
    const cand=d.accounts.map((a,i)=>[a,i]).filter(([a])=>!a.k&&a.sec==='inc'&&Math.abs(gap-a.net)<Math.abs(gap)*.5)[0];
    const pcg=moe+ser?Math.abs(gap)/(moe+ser):1,fits=Math.abs(A-moe)<=moe*.03;
    $('#gs').textContent=`נקראו ${mit.files} קבצים, ${months} חודשים של ${yr}.`+(mit.dup?` ${mit.dup} קבצים כפולים לא נספרו.`:'');
    $('#gr').innerHTML=`<div class="scroll"><table><thead><tr><th></th><th class="n">לפי מיתר</th><th class="n">לפי המאזן</th></tr></thead><tbody><tr><td>מוכרים (שכל״ם או תקצוב שוטף)</td><td class="n">${ils(moe)}</td><td class="n">${ils(A)}</td></tr><tr><td>שירותים וקולות קוראים</td><td class="n">${ils(ser)}</td><td class="n">${ils(B)}</td></tr><tr><td>סה״כ</td><td class="n">${ils(moe+ser)}</td><td class="n">${ils(all)}</td></tr></tbody></table></div>`
      +(un.length?`<h3>נושאים שלא סווגו</h3><p class="note">בחרו סיווג, והם ייכנסו לחישוב.</p><div class="scroll"><table><tbody>${un.map(t=>`<tr class="ch"><td>${esc(t)}</td><td class="n">${ils(by[t])}</td><td><select data-gt="${esc(t)}" aria-label="סיווג ${esc(t)}"><option value="">לא מסווג</option><option>מוכרים</option><option>שירותים</option></select></td></tr>`).join('')}</tbody></table></div>`:'')
      +`<ul class="vlist">${[months<need?`חסרים קבצים: יש ${months} חודשים מתוך ${need}. בלי כל החודשים הפיצול לא יהיה נכון.`:'',
        cand?`החשבון „${cand[0].name}” שלא זוהה (${ils(-cand[0].net)}) מסביר את רוב ההפרש. כנראה הוא שייך לשירותים וקולות קוראים.`:'',
        un.length?'יש נושאים שלא סווגו. בחרו להם סיווג לפני הפיצול.':'',
        !cand&&pcg>.05?`הפרש של ${ils(Math.abs(gap))} בין המאזן למיתר. בדקו אותו לפני הפיצול.`:'',
        fits?'סכום המוכרים במאזן מתאים למיתר, ולכן אין צורך לפצל אותו.':''].filter(Boolean).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`
      +`<div class="row">${cand?`<button class="btn" type="button" id="gc">שיוך „${esc(cand[0].name)}” לשירותים</button>`:''}${!cand&&!fits&&!un.length&&months>=need&&ser>0&&ser<all?'<button class="btn" type="button" id="gg">פיצול לפי מיתר</button>':''}</div>`;
    if(cand)$('#gc').onclick=()=>{change(y,cand[0],a=>{a.k='inc_services';a.why='לפי ההשוואה למיתר. לוודא'});mem.set(d,cand[0]);show();showMit()};
    /* services get the Mitar amount; the rest of the trial balance total stays as regular funding */
    if($('#gg'))$('#gg').onclick=()=>{let left=r2(ser-B);const from=left>0?'inc_moe':'inc_services',to=left>0?'inc_services':'inc_moe';left=Math.abs(left);
      d.accounts.filter(a=>!a.parts&&a.k===from&&a.net<0).sort((a,b)=>a.net-b.net).forEach(a=>{if(left<=0)return;const v=Math.min(left,-a.net);left=r2(left-v);change(y,a,()=>{if(v===-a.net)a.k=to;else{a.by='פיצול לפי מיתר';a.parts=[{k:from,net:r2(a.net+v)},{k:to,net:-v}]}})});
      MOE.forEach(k=>setMark(y,k,'פיצול לפי מיתר'));show();showMit();toast('ההכנסות פוצלו לפי מיתר')}};
  $('#gr').addEventListener('change',e=>{const t=e.target.dataset.gt;if(t!=null&&e.target.value){mit.cls[t]=e.target.value;showMit()}});
  $('#gf').onchange=async e=>{const fs=[...e.target.files],id=++gload;e.target.value='';if(!fs.length)return;mit=null;$('#gr').innerHTML='';$('#gs').textContent='קורא את הקבצים…';
    const D=window.MitarData,o=await D.load(fs,H);o.rows=o.rows.filter(r=>r.cy);o.cls={...D.CLASS};
    if(id!==gload||!live())return;if(!o.rows.length){$('#gs').textContent='אף קובץ לא נקרא. צריך קובצי תשלומים ממיתר (CHESHBONIT) בפורמט CSV או אקסל.';return}
    mit=o;showMit();if(o.bad.length)$('#gs').textContent+=` לא נקראו: ${o.bad.join(', ')}.`};
  /* the other two sections follow the chosen year */
  $('#ty').addEventListener('change',()=>{showRep();showMit()});

  return{
    /* why the score cannot be computed yet, or null */
    blocked(){for(const [y] of Y){const d=imp[y];if(!d)continue;const open=d.accounts.some(a=>!a.k),ok=d.ok.every(Boolean);if(open||!ok){$('#ty').value=y;show();const e=$(open?'#tr tr.ch [data-ti]':'#tr [data-tc]:not(:checked)');if(e)e.focus();
      return open?'יש חשבונות במאזן הבוחן שלא שויכו לסעיף. בחרו להם סעיף למעלה.':'צריך לאשר למעלה את הבדיקה של המאזן שנקלט.'}}return null},
    /* fields whose amount did not come straight from the trial balance */
    /* the marks next to fields, to keep with a saved calculation and to put back when it is opened */
    marks:()=>({cur:{...mark.cur},prev:{...mark.prev}}),
    restore(o){for(const [y] of Y)for(const [k,src] of Object.entries(o&&o[y]||{}))if(field(y,k))setMark(y,k,String(src))},
    derived:()=>Y.flatMap(([y,n])=>Object.keys(mark[y]).map(k=>`${n}, ${label(k)}: ${mark[y][k]}`))};
}
window.StrengthImport={html,mount};
})();
