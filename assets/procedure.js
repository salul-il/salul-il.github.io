/* procedure.js: a procedure that the user goes through step by step, with dates and with what is needed in each case (M-238).
   No text of a procedure is here: this file is public. A procedure is an item of the information center (info.js) that has
   `flow`, written with the other texts (supabase/site-content.sql). An item that is not exposed is not sent to a client.
     flow: {year: the school year it was written for, as MosditCohort counts it (2027 for the year that ends in 2027),
       stages:[{t, steps:[{id, t, more:[lines], who, date: key of a date in the calendar, by:'YYYY-MM-DD' when there is none or it is not exposed,
         scope: only for whom, note, go: a screen, src:[{t,u}]}]}],
       cases:{ask, note, list:[{id, t, when:[lines], how, docs:[{t, more, src}], note}]}}
   flow.each: a procedure of one event (a new employee, an accident) and not of the year. What is marked in it stays only until the page is closed.
   With several institutions there is also a table of all of them: how far each one is, or one step in all of them, to mark it there.
   What is kept, in this browser only (LocalFiles note 'procedure'): which steps of which institution were done, and when. There is
   no place here for a name, a number of pupils, a diagnosis or free text, and the case that was opened is not kept. */
(function(){
"use strict";
const NOTE='procedure',ID=/^[a-z0-9][a-z0-9-]{0,39}$/,WEEK=7,SOON=30;
let D=null,E={by:{}},unsure=false,gen=0,at='',kase='',pick='';
const list=v=>Array.isArray(v)?v.filter(x=>x!=null):[],isObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v),objs=v=>list(v).filter(isObj);
const isDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
/* {by:{'body|item|year':{step: the day it was done, or '-' when it does not concern the institution}}} */
function clean(d){const by={};
  if(isObj(d)&&isObj(d.by))for(const [k,v] of Object.entries(d.by)){const o={};if(isObj(v))for(const [s,x] of Object.entries(v))if(ID.test(s)&&(x==='-'||isDay(x)))o[s]=x;if(Object.keys(o).length&&k.length<200)by[k]=o}
  return {by}}
const stepsOf=f=>objs(f.stages).flatMap(s=>objs(s.steps)).filter(s=>ID.test(s.id||''));
/* the date of a step: as in the calendar, so that a correction there is enough */
const dueOf=s=>{const c=s.date&&MosditInfo.dateOf(s.date);return c||(isDay(s.by)?{at:s.by,task:'',far:list(s.src).length||s.origin?MosditInfo.farPill(s):''}:null)};
function count(f,marks,today){const L=stepsOf(f).filter(s=>marks[s.id]!=='-'),open=L.filter(s=>!marks[s.id]).map(s=>({s,due:(dueOf(s)||{}).at||''}));
  const dated=open.filter(x=>x.due).sort((a,b)=>a.due<b.due?-1:a.due>b.due?1:0);
  return {all:L.length,done:L.length-open.length,late:dated.filter(x=>x.due<today).length,next:dated.find(x=>x.due>=today)||null}}
const left=(d,today)=>{const n=days(today,d);return n<0?['st-blocked','המועד עבר']:n===0?['st-blocked','היום']:n===1?['st-blocked','מחר']:n<=WEEK?['st-blocked',`בעוד ${n} ימים`]:n<=SOON?['st-pending',`בעוד ${n} ימים`]:['',`בעוד ${n} ימים`]};

async function page(m,t,H){
  const {esc,toast}=H,g=gen,L=window.LocalFiles,Sc=MosditScope,show=MosditLicense.show,today=MosditLicense.todayIL();let uid=null;
  m.innerHTML='<h1>תהליך מודרך</h1><p class="note">טוען…</p>';
  const all=await MosditInfo.flows();
  try{uid=await Backend.uid();if(!D||unsure){const d=L&&L.available()?await L.getNote(uid,NOTE):null;if(g!==gen)return;if(!D||unsure&&d)D=clean(d);unsure=false}else if(L)await L.again(uid,NOTE);if(!L||!L.available())uid=null}
  catch(e){if(g!==gen)return;unsure=unsure||!D;D=D||clean();uid=null}
  if(g!==gen||!m.isConnected)return;
  if(uid&&!L.later)throw new Error('LocalFiles is of an older release');
  if(!all.length){m.innerHTML='<h1>תהליך מודרך</h1><div class="empty"><p>עוד אין כאן תהליכים. כשתהליך יפורסם, הוא יופיע כאן ובמרכז המידע.</p><a class="btn g" href="#info">למרכז המידע</a></div>';return}
  const want=MosditInfo.flowAt||at,x=all.find(i=>i.key===want)||all[0];MosditInfo.flowAt='';if(x.key!==at){at=x.key;kase='';pick=''}
  const d=x.data,f=d.flow,once=f.each===true,P=once?E:D,one=Sc.insts().length===1?Sc.insts()[0]:null,tag=one&&!Sc.bodyOf(Sc.mark())?{inst:one.code,...(one.amuta?{amuta:one.amuta}:{})}:Sc.mark(),body=Sc.bodyOf(tag),keyOf=b=>[b,x.key,f.year].join('|'),key=keyOf(body),cases=isObj(f.cases)?f.cases:{},K=objs(cases.list).filter(c=>ID.test(c.id||''));
  const now=MosditCohort.schoolYear(new Date()),year=MosditCohort.HEB[f.year]||'',marks=(k=key)=>Object.assign(Object.create(null),P.by[k]);
  const src=s=>MosditInfo.links({src:s});
  const store=()=>{if(uid&&!once)L.later(uid,NOTE,P,()=>D===P,toast)};
  const set=(id,v,k=key)=>{const o={...marks(k)};if(v)o[id]=v;else delete o[id];if(Object.keys(o).length)P.by[k]=o;else delete P.by[k];store()};
  const taskOf=(s,due)=>due.task||`p-${x.key.replace(/^info:/,'').slice(0,30)}-${s.id}-${due.at}${body?'-'+body.slice(2):''}`;
  const step=s=>{const v=marks()[s.id],due=dueOf(s),off=v==='-',t=esc(s.t),[cls,txt]=due&&!v?left(due.at,today):['',''],has=due&&MosditApp.tasks().some(k=>k.key===taskOf(s,due)),go=s.go&&MosditApp.canOpen(s.go);
    return `<li class="urow" data-step="${esc(s.id)}"><div class="uinfo">${off?`<b>${t}</b>`:`<label class="check"><input type="checkbox" data-pd="${esc(s.id)}" ${v?'checked':''}><span><b>${t}</b></span></label>`}
      ${s.who?`<small>באחריות: ${esc(s.who)}</small>`:''}${list(s.more).length?`<ul class="vlist">${list(s.more).map(i=>`<li>${esc(i)}</li>`).join('')}</ul>`:''}${s.note?`<span class="unote">${esc(s.note)}</span>`:''}${src(s.src)}</div>
      <div>${s.scope?`<span class="pill">${esc(s.scope)}</span> `:''}${off?'<span class="pill">לא נוגע לנו</span>':v?`<span class="pill on">סומן ב-${show(v)}</span>`:due?`<span class="pill ${cls}">עד ${show(due.at)}, ${txt}</span>${due.far||''}`:''}</div>
      <div class="uact">${go?`<a class="btn g" href="#${esc(s.go)}">${esc(MosditApp.topicName(s.go))}</a>`:''}${due&&!v&&due.at>=today?has?'<span class="note">במשימות שלי</span>':`<button class="btn g" type="button" data-pt="${esc(s.id)}" aria-label="הוספה למשימות שלי: ${t}">הוספה למשימות שלי</button>`:''}${v&&!off?'':`<button class="btn g" type="button" data-pn="${esc(s.id)}" aria-label="${off?'להחזיר לרשימה':'לא נוגע לנו'}: ${t}">${off?'להחזיר לרשימה':'לא נוגע לנו'}</button>`}</div></li>`};
  const sum=()=>{const c=count(f,marks(),today);return `<div class="kpis"><div><b>${c.done} מתוך ${c.all}</b><span>צעדים סומנו כבוצעו</span></div>${c.next||!once?`<div><b>${c.next?show(c.next.due):'—'}</b><span>${c.next?'המועד הבא: '+esc(c.next.s.t):'אין מועד קרוב'}</span></div>`:''}${c.late?`<div><b>${c.late}</b><span>${c.late===1?'צעד שהמועד שלו עבר':'צעדים שהמועד שלהם עבר'}</span></div>`:''}</div>`};
  const kaseHtml=()=>{const c=K.find(k=>k.id===kase);if(!c)return '<p class="note">בחרו מקרה, ויוצגו המסמכים שלו.</p>';
    return `${list(c.when).length?`<h3>למי זה מתאים</h3><ul class="vlist">${list(c.when).map(i=>`<li>${esc(i)}</li>`).join('')}</ul>`:''}${c.how?`<h3>איך מתקיים הדיון</h3><p>${esc(c.how)}</p>`:''}
      ${objs(c.docs).length?`<h3>מה מצרפים</h3><ul class="vlist">${objs(c.docs).map(i=>`<li><b>${esc(i.t)}</b>${i.more?': '+esc(i.more):''}${list(i.src).length?'. '+src(i.src):''}</li>`).join('')}</ul>`:''}${c.note?`<p class="unote">${esc(c.note)}</p>`:''}`};
  /* all the institutions of the chosen body. An institution that was chosen at the top has its own list, and no table */
  const group=once||/^i:/.test(body)?[]:Sc.insts().filter(i=>!body||i.amuta===body.slice(2)),many=group.length>1,nameOf=i=>i.name?`${i.name} (${i.code})`:Sc.label({inst:i.code});
  const rowOf=i=>{const M=marks(keyOf('i:'+i.code)),n=esc(nameOf(i)),open=`<td><button class="btn g" type="button" data-po="${esc(i.code)}" aria-label="פתיחה: הרשימה של ${n}">פתיחה</button></td></tr>`,s=pick&&stepsOf(f).find(t=>t.id===pick);
    if(s){const v=M[s.id],due=dueOf(s),[cls,txt]=due&&!v?left(due.at,today):['',''];
      return `<tr data-pi="${esc(i.code)}"><td>${v==='-'?n:`<label class="check"><input type="checkbox" data-pa="${esc(i.code)}" ${v?'checked':''}><span>${n}</span></label>`}</td><td>${v==='-'?'<span class="pill">לא נוגע לנו</span>':v?`<span class="pill on">סומן ב-${show(v)}</span>`:due?`<span class="pill ${cls}">${txt}</span>`:'<span class="pill">פתוח</span>'}</td>${open}`}
    const c=count(f,M,today);
    return `<tr data-pi="${esc(i.code)}"><td>${n}</td><td>${c.done} מתוך ${c.all}</td><td>${c.late?`<span class="pill st-blocked">${c.late===1?'צעד אחד':c.late+' צעדים'}</span>`:'—'}</td><td>${c.next?`${show(c.next.due)}, ${esc(c.next.s.t)}`:'—'}</td>${open}`};
  const allLine=()=>{const s=pick&&stepsOf(f).find(t=>t.id===pick);if(!s)return '';const V=group.map(i=>marks(keyOf('i:'+i.code))[s.id]),need=V.filter(v=>v!=='-').length,no=V.filter(v=>!v).length,due=dueOf(s);
    return `${no?no===1?'נשאר מוסד אחד':`נשארו ${no} מוסדות`:need?'כל המוסדות סומנו':'הצעד לא נוגע לאף מוסד'}${no?` מתוך ${need}`:''}.${due?` המועד: ${show(due.at)}.`:''}`};
  const allHtml=()=>`<p class="note" id="pr-al" role="status">${allLine()}</p><div class="scroll"><table><thead><tr><th>מוסד</th>${pick?'<th>מצב</th>':'<th>בוצעו</th><th>המועד עבר</th><th>המועד הבא</th>'}<th><span class="vh">פעולות</span></th></tr></thead><tbody>${group.map(rowOf).join('')}</tbody></table></div>`;
  m.innerHTML=`<h1>${esc(d.title)}</h1><p class="lead">${esc(d.text)}</p>
    ${all.length>1?`<label class="f">תהליך<select id="pr-i">${all.map(i=>`<option value="${esc(i.key)}" ${i===x?'selected':''}>${esc(i.data.title)}</option>`).join('')}</select></label>`:''}
    ${+f.year!==now?`<p class="warnline" role="status">התהליך נכתב לשנת ${esc(year||'אחרת')}. המועדים והדרישות של השנה הזו עוד לא נבדקו.</p>`:''}
    <p>${MosditInfo.badge(x)}</p>
    ${once?`<p class="note">הרשימה היא למקרה אחד, ולא נשמרת: הסימון נשאר עד שסוגרים את הדף. לא רושמים כאן שמות או פרטים של אנשים.</p><div class="row"><button class="btn g" type="button" id="pr-n">להתחיל רשימה חדשה</button></div>`:`<p class="note">הסימון כאן הוא של ${esc(body?Sc.label(tag):'כל הגופים יחד')}${year?', לשנת '+esc(year):''}. ${Sc.insts().length>1?'לכל מוסד רשימה משלו, לפי הבחירה בראש המסך. ':''}${uid?'הוא נשמר רק בדפדפן הזה. לא רושמים כאן שמות או פרטים של תלמידים.':L.off()}</p>`}
    <div id="pr-s" class="sec" role="status">${sum()}</div>
    ${many?`<section class="panel sec" id="pr-all"><h2>כל המוסדות</h2><label class="f">מה להציג<select id="pr-w"><option value="">סיכום לכל מוסד</option>${stepsOf(f).map(s=>`<option value="${esc(s.id)}" ${s.id===pick?'selected':''}>${esc(s.t)}</option>`).join('')}</select></label><div id="pr-at">${allHtml()}</div></section>`:''}
    ${objs(f.stages).map((s,i)=>`<section class="sec"><h2>${i+1}. ${esc(s.t)}</h2><ul class="ulist">${objs(s.steps).filter(t=>ID.test(t.id||'')).map(step).join('')}</ul></section>`).join('')}
    ${K.length?`<section class="panel sec"><h2>${esc(cases.ask)}</h2>${cases.note?`<p class="note">${esc(cases.note)}</p>`:''}<div class="seg btabs" role="group" aria-label="${esc(cases.ask)}">${K.map(c=>`<button type="button" data-pc="${esc(c.id)}" aria-pressed="${c.id===kase}">${esc(c.t)}</button>`).join('')}</div><div id="pr-k" role="status">${kaseHtml()}</div></section>`:''}
    <div class="sec">${MosditInfo.links(d)}${isDay(d.checked)?`<p class="note">המקורות נבדקו לאחרונה: ${show(d.checked)}. לפני הגשה כדאי לפתוח את המקור.</p>`:''}</div>`;
  const byId=id=>stepsOf(f).find(s=>s.id===id);
  /* only the step that changed is drawn again, and the focus stays on it */
  const again=(id,sel)=>{const o=m.querySelector(`[data-step="${id}"]`);o.outerHTML=step(byId(id));wire(m.querySelector(`[data-step="${id}"]`));m.querySelector('#pr-s').innerHTML=sum();const n=m.querySelector(`[data-step="${id}"] ${sel}`)||m.querySelector(`[data-step="${id}"] :is(input,button,a)`);if(n)n.focus({preventScroll:true})};
  function wire(el){const q=s=>el.querySelectorAll(s);
    q('[data-pd]').forEach(c=>c.onchange=()=>{set(c.dataset.pd,c.checked?today:'');again(c.dataset.pd,'[data-pd]')});
    q('[data-pn]').forEach(b=>b.onclick=()=>{const id=b.dataset.pn;set(id,marks()[id]==='-'?'':'-');again(id,'[data-pn]')});
    q('[data-pt]').forEach(b=>b.onclick=async()=>{b.disabled=true;const s=byId(b.dataset.pt),due=dueOf(s),own=!due.task;
      const ok=await MosditApp.putTask({kind:'task',key:taskOf(s,due),name:(s.t+(own&&body?', '+Sc.label(tag):'')).slice(0,200),src:'ext',done:false,due:due.at,...(own?tag:{}),ts:Date.now()});
      if(ok)toast('נוסף למשימות שלך');if(m.isConnected)again(s.id,'[data-pd]')})}
  wire(m);
  const wireAll=el=>{el.querySelectorAll('[data-pa]').forEach(c=>c.onchange=()=>{const i=group.find(g=>g.code===c.dataset.pa);set(pick,c.checked?today:'',keyOf('i:'+i.code));
      const o=m.querySelector(`[data-pi="${CSS.escape(i.code)}"]`);o.outerHTML=rowOf(i);const n=m.querySelector(`[data-pi="${CSS.escape(i.code)}"]`);wireAll(n);m.querySelector('#pr-al').textContent=allLine();n.querySelector('input').focus({preventScroll:true})});
    el.querySelectorAll('[data-po]').forEach(b=>b.onclick=()=>Sc.choose('i:'+b.dataset.po))};
  if(many){wireAll(m.querySelector('#pr-all'));m.querySelector('#pr-w').onchange=e=>{pick=e.target.value;const o=m.querySelector('#pr-at');o.innerHTML=allHtml();wireAll(o)}}
  m.querySelectorAll('[data-pc]').forEach(b=>b.onclick=()=>{kase=b.dataset.pc;m.querySelectorAll('[data-pc]').forEach(o=>o.setAttribute('aria-pressed',o===b));m.querySelector('#pr-k').innerHTML=kaseHtml()});
  const n=m.querySelector('#pr-n');if(n)n.onclick=()=>{delete P.by[key];page(m,t,H).then(()=>{const b=m.querySelector('#pr-n');if(b)b.focus()})};
  const s=m.querySelector('#pr-i');if(s)s.onchange=()=>{at=s.value;kase='';pick='';page(m,t,H).then(()=>{const n=m.querySelector('#pr-i');if(n)n.focus()})}}
window.MosditCalcs=window.MosditCalcs||{};window.MosditCalcs.procedure=page;
window.MosditProcedure=Object.freeze({clean,count,reset(){gen++;D=null;E={by:{}};unsure=false;at='';kase='';pick=''}});
})();
