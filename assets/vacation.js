/* vacation.js: special-education vacation plan and execution report (M-007, M-008), and the feeding and
   transport calendar of technological education (M-164). Everything opens empty and stays in the browser.
   The hourly rate and the class hours are typed by the user: they are not published, so they are not in the code. */
(function(){
"use strict";
/* ---------- calendar: Hebrew dates come from the browser (Intl), so no list of dates has to be typed ---------- */
const HF=new Intl.DateTimeFormat('en-u-ca-hebrew',{day:'numeric',month:'long',timeZone:'UTC'});
/* Rest days in Israel: Hebrew month + day */
const YOMTOV={'Tishri 1':'ראש השנה','Tishri 2':'ראש השנה','Tishri 10':'יום כיפור','Tishri 15':'סוכות','Tishri 22':'שמחת תורה','Nisan 15':'פסח','Nisan 21':'שביעי של פסח','Sivan 6':'שבועות'};
const DAY=864e5;
const parse=s=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||'');return m?Date.UTC(+m[1],m[2]-1,+m[3]):null};
const iso=u=>new Date(u).toISOString().slice(0,10);
const dow=u=>new Date(u).getUTCDay();
function holiday(u){const p={};HF.formatToParts(u).forEach(x=>{p[x.type]=x.value});return YOMTOV[p.month+' '+p.day]||''}
/* Days from..to (inclusive): all, Saturdays, and holidays that are not on a Saturday. null when the range is not valid. */
function range(from,to){const a=parse(from),b=parse(to||from);if(a==null||b==null||b<a||b-a>400*DAY)return null;
  let all=0,sat=0,hol=0;for(let u=a;u<=b;u+=DAY){all++;if(dow(u)===6)sat++;else if(holiday(u))hol++}return {all,sat,hol}}

/* ---------- plan ---------- */
const USES=[['basic','בסיסי'],['prep','הכנה'],['coord','ריכוז'],['para','פרא-רפואי']];
/* v: {from,to,off,hours:[{basic..}],inst:{basic..}}; types: [{name,n}]. off = days off typed by the user, '' = automatic */
function planOne(v,types,rate,num){
  const r=range(v.from,v.to),off=r?(String(v.off??'').trim()!==''?num(v.off):r.sat+r.hol):0,days=r?Math.max(0,r.all-off):0;
  const sum={basic:0,prep:0,coord:0,para:0},cls=[];let active=0;
  types.forEach((t,i)=>{const h=v.hours[i]||{},n=num(t.n);USES.forEach(([k])=>{sum[k]+=num(h[k])*n});
    const on=num(h.basic)>0?n:0;active+=on;const teach=num(h.basic)+num(h.prep)+num(h.coord);
    cls.push({name:t.name,active:on,teach,perDay:days?teach/days:0})});
  USES.forEach(([k])=>{sum[k]+=num((v.inst||{})[k])});
  const total=USES.reduce((s,[k])=>s+sum[k],0);
  return {r,off,days,sum,total,pay:total*rate,active,cls,general:total-sum.para};
}

/* ---------- feeding and transport calendar ---------- */
const VAT=[['2025-01-01',18],['2015-10-01',17]]; // Israeli VAT, by the first day of each rate
const vatAt=d=>(VAT.find(x=>d>=x[0])||VAT[VAT.length-1])[1];
/* School year y runs from 1 September y-1 to 31 August y. off: [{from,to}] vacations typed by the user. */
function calendar(y,off,o){
  const out=new Set();off.forEach(v=>{const a=parse(v.from),b=parse(v.to||v.from);if(a==null||b==null||b<a||b-a>400*DAY)return;for(let u=a;u<=b;u+=DAY)out.add(iso(u))});
  const months=[];
  for(let i=0;i<12;i++){const yy=i<4?y-1:y,mm=(8+i)%12,first=Date.UTC(yy,mm,1),last=Date.UTC(yy,mm+1,0),vat=vatAt(iso(first));let food=0,ride=0;
    for(let u=first;u<=last;u+=DAY){const w=dow(u);if(w===6||out.has(iso(u))||holiday(u))continue;ride++;if(w<5)food++}
    const f=1+vat/100;months.push({key:iso(first).slice(0,7),food,ride,vat,foodCost:food*o.pupils*o.meal*f,rideCost:ride*2*o.route*f})}
  const sum=k=>months.reduce((s,x)=>s+x[k],0);
  return {months,food:sum('food'),ride:sum('ride'),foodCost:sum('foodCost'),rideCost:sum('rideCost')};
}

/* an hour from a file, as text or as the part of a day that Excel keeps -> HH:MM, or '' */
function clock(v){const s=String(v??'').trim(),t=/^(\d{1,2}):(\d{2})(:\d{2})?$/.exec(s),n=/^0?\.\d+$/.test(s)?Math.round(+s*1440):t?+t[1]*60+ +t[2]:-1;
  return n>=0&&n<1440&&(!t||+t[2]<60)?String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0'):''}

/* ---------- screen ---------- */
const TABS=[['plan','תכנון חופשות'],['report','דוח ביצוע'],['cal','ימי הזנה והסעה']];
const ROLES=[['general','כללי, ריכוז והכנה'],['para','פרא-רפואי']];
/* The plans that were kept, in this browser only. One for each body, in the note 'vacation-bodies' {list:[{inst, amuta, rate, types, vacs}]}. The plan
   without a body stays in the older note 'vacation-plan', so whoever has one institution, and an older version of the site, find it as before */
const NOTE='vacation-plan',NOTES='vacation-bodies';
const isPlan=p=>!!p&&typeof p==='object'&&Array.isArray(p.types)&&p.types.every(x=>x&&typeof x==='object')&&Array.isArray(p.vacs)&&p.vacs.length>0&&p.vacs.every(v=>v&&typeof v==='object'&&Array.isArray(v.hours));
/* what is on the screen and what was kept, in one form that can be compared */
const bare=p=>JSON.parse(JSON.stringify({rate:String(p.rate??''),types:p.types.map(x=>({name:String(x.name??''),n:x.n??''})),
  vacs:p.vacs.map(v=>({...newVac(0),...v,name:String(v.name??''),from:String(v.from??''),to:String(v.to??''),inst:v.inst||{}}))}));
/* u: whoever pressed. It is asked once, at the start, so that a slow answer never writes to the next user of this browser */
async function kept(u){u=u||await Backend.uid();const a=await LocalFiles.getNote(u,NOTE),b=await LocalFiles.getNote(u,NOTES),B=window.MosditScope.bodyOf;
  return (isPlan(a)?[bare(a)]:[]).concat((b&&Array.isArray(b.list)?b.list:[]).filter(isPlan).map(p=>({...window.MosditScope.kept(p),...bare(p)})).filter(B))}
/* writes the plan of one body, or takes it away when p is null. The others are read again just before, so another window is not undone */
async function keep(key,p,u){u=u||await Backend.uid();const B=window.MosditScope.bodyOf;if(!key)return p?LocalFiles.setNote(u,NOTE,p):LocalFiles.delNote(u,NOTE);
  const L=(await kept(u)).filter(x=>B(x)&&B(x)!==key);if(p)L.push(p);return L.length?LocalFiles.setNote(u,NOTES,{list:L}):LocalFiles.delNote(u,NOTES)}
const newVac=n=>({name:'',from:'',to:'',off:'',ent:'',hours:Array.from({length:n},()=>({})),inst:{}});
const newWorker=()=>({name:'',id:'',role:'general',hours:'',end:''}); // end: the hour the long day ended, only for frameworks that report it

function vacation(m,t,H){
  const {esc,num,nf,ils,ils0,toast,saveCalc,topicHead,topicHist}=H;const $=s=>m.querySelector(s);
  /* the state lives as long as the screen: names and identity numbers go away when it is closed */
  const S={rate:'',types:[{name:'נפשי',n:''},{name:'רגשי',n:''},{name:'תקשורת',n:''}],vacs:[newVac(3)],
    workers:Array.from({length:5},newWorker),late:false,rv:0,tab:'plan',people:false, // people: workers were typed or loaded, and not downloaded yet
    was:{},last:'', // was: the plan of each body as it was opened or kept here. last: what is on the screen and already kept
    cal:{y:0,pupils:'',meal:'',route:'',off:[{name:'',from:'',to:''}]}};
  const d=new Date();S.cal.y=d.getMonth()>=8?d.getFullYear()+1:d.getFullYear();
  m.innerHTML=topicHead(t)+`<div class="seg btabs" role="group" aria-label="חלקי המסך">${TABS.map(([k,n])=>`<button type="button" data-tab="${k}" aria-pressed="false">${n}</button>`).join('')}</div><div id="vinst"></div><div id="vbody"></div>`+topicHist(t);
  /* several institutions: which of them this is, also when the top bar shows all of them */
  const Sc=window.MosditScope,many=Sc.insts().length>1,where=many?Sc.target($('#vinst')):{tag:()=>Sc.tag(),use(){}};
  const need=()=>{const g=where.tag();if(!g)toast('בחרו קודם את המוסד, בראש המסך הזה');return g};
  const now=()=>bare(S),said=()=>JSON.stringify(now());S.last=said();
  const show=k=>{S.tab=k;m.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tab===k));
    const o=$('#vbody'),b=o.cloneNode(false);o.replaceWith(b);({plan,report,cal})[k](b)};
  m.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>show(b.dataset.tab));
  const vname=(v,i)=>v.name.trim()||'חופשה '+(i+1);
  const rateField=`<label class="f">תעריף לשעה (₪)<input id="vrate" type="number" inputmode="decimal" step="0.01" min="0"></label>`;

  /* what is saved with a calculation: the plan as typed. Workers' names and identity numbers are never included. */
  const typed=()=>({_plan:{rate:S.rate,types:S.types,vacs:S.vacs}});

  /* ----- tab 1: plan ----- */
  function plan(b){
    const q=s=>b.querySelector(s);let all=[],tot={};
    b.innerHTML=`<div class="calc"><div class="panel"><h2>נתוני המוסד</h2><div class="fl">${rateField}</div>
      <div class="scroll sec"><table class="rt"><thead><tr><th>סוג כיתה</th><th class="n">כיתות בתקן</th></tr></thead><tbody id="vtypes"></tbody></table></div>
      <div class="row"><button class="btn g" type="button" id="vtadd">הוספת סוג כיתה</button></div>
      <p class="note">את התעריף ואת השעות לכל חופשה לוקחים ממכתב הזכאות ומהנחיות המשרד לאותה שנה.</p></div>
      <div class="res"><div class="lab">סה״כ לתשלום, כל החופשות</div><div class="big" id="vtot"></div><dl id="vdl"></dl><div class="row"><button class="btn l" type="button" id="vsave">שמור בתיק</button><button class="btn l" type="button" id="vkeep">שמירת התכנון בדפדפן</button><button class="btn l" type="button" id="vload">פתיחת תכנון שמור</button></div>
      <div class="note">„שמור בתיק” שומר בחשבון שלך את הסיכום ואת מה שהוקלד בתכנון, כדי לפתוח אותו שוב. השמירה בדפדפן נשארת במכשיר הזה בלבד${many?', תכנון אחד לכל מוסד':''}.</div></div></div>
      <div class="sec"><h2>סיכום לפי חופשה</h2><div class="scroll"><table><thead><tr><th>חופשה</th><th class="n">ימי פעילות</th>${USES.map(u=>`<th class="n">${u[1]}</th>`).join('')}<th class="n">סה״כ שעות</th><th class="n">לתשלום</th><th>מול מכתב הזכאות</th></tr></thead><tbody id="vsum"></tbody><tfoot id="vsumf"></tfoot></table></div></div>
      <div class="sec"><h2>החופשות</h2><p class="note">שעות לכיתה אחת, לכל החופשה. שעות שניתנו למוסד כולו ולא לכיתה נרשמות בשורה האחרונה. לימים בודדים (כמו ערב חג או איסרו חג) מוסיפים חופשה של יום אחד, ואפשר לשכפל.</p><div id="vlist"></div>
      <div class="row"><button class="btn" type="button" id="vadd">הוספת חופשה</button></div></div><div class="sec" id="vkept" tabindex="-1"></div>`;
    const inp=(attr,val,label)=>`<input type="number" inputmode="decimal" step="any" min="0" ${attr} value="${esc(val??'')}" aria-label="${esc(label)}">`;
    const draw=()=>{q('#vrate').value=S.rate;
      q('#vtypes').innerHTML=S.types.map((x,i)=>`<tr><td><input data-tn="${i}" value="${esc(x.name)}" aria-label="סוג כיתה ${i+1}"></td><td class="n">${inp(`data-tc="${i}"`,x.n,'כיתות בתקן '+x.name)}</td></tr>`).join('');
      q('#vlist').innerHTML=S.vacs.map((v,i)=>`<div class="panel sec"><div class="fl">
        <label class="f">שם החופשה<input data-v="${i}" data-k="name" value="${esc(v.name)}"></label>
        <label class="f">מתאריך<input type="date" data-v="${i}" data-k="from" value="${esc(v.from)}"></label>
        <label class="f">עד תאריך<input type="date" data-v="${i}" data-k="to" value="${esc(v.to)}"></label>
        <label class="f">ימי שבת וחג (ריק = אוטומטי)<input type="number" min="0" data-v="${i}" data-k="off" value="${esc(v.off)}"></label>
        <label class="f">סה״כ שעות במכתב הזכאות<input type="number" min="0" step="any" data-v="${i}" data-k="ent" value="${esc(v.ent)}"></label></div>
        <p class="note" data-info="${i}" role="status"></p>
        <div class="scroll"><table><thead><tr><th>סוג כיתה</th>${USES.map(u=>`<th class="n">${u[1]}</th>`).join('')}<th class="n">הוראה ליום, לכיתה</th></tr></thead><tbody>
        ${S.types.map((x,j)=>`<tr><td data-tl="${j}">${esc(x.name)}</td>${USES.map(([k,n])=>`<td class="n">${inp(`data-v="${i}" data-t="${j}" data-u="${k}"`,(v.hours[j]||{})[k],n+' '+x.name)}</td>`).join('')}<td class="n" data-pd="${i}-${j}"></td></tr>`).join('')}
        <tr><td>למוסד כולו</td>${USES.map(([k,n])=>`<td class="n">${inp(`data-v="${i}" data-t="inst" data-u="${k}"`,v.inst[k],n+' למוסד כולו')}</td>`).join('')}<td></td></tr></tbody></table></div>
        <div class="row"><button class="btn g" type="button" data-dup="${i}">שכפול</button><button class="btn g" type="button" data-rm="${i}" data-ask="${esc(vname(v,i))}">מחיקה</button></div></div>`).join('');
      calc()};
    const calc=()=>{const rate=num(S.rate);all=S.vacs.map(v=>planOne(v,S.types,rate,num));
      const T={days:0,total:0,pay:0};USES.forEach(([k])=>{T[k]=0});
      q('#vsum').innerHTML=all.map((o,i)=>{T.days+=o.days;T.total+=o.total;T.pay+=o.pay;USES.forEach(([k])=>{T[k]+=o.sum[k]});
        const e=S.vacs[i].ent,df=o.total-num(e),cmp=String(e).trim()===''?'—':Math.abs(df)<0.005?'תואם':df>0?'חריגה של '+nf.format(df)+' שעות':'נותרו '+nf.format(-df)+' שעות';
        return `<tr class="${df>0.005&&cmp!=='—'?'ch':''}"><td>${esc(vname(S.vacs[i],i))}</td><td class="n">${o.days}</td>${USES.map(([k])=>`<td class="n">${nf.format(o.sum[k])}</td>`).join('')}<td class="n">${nf.format(o.total)}</td><td class="n">${ils(o.pay)}</td><td>${cmp}</td></tr>`}).join('');
      q('#vsumf').innerHTML=`<tr><td>סה״כ</td><td class="n">${T.days}</td>${USES.map(([k])=>`<td class="n">${nf.format(T[k])}</td>`).join('')}<td class="n">${nf.format(T.total)}</td><td class="n">${ils(T.pay)}</td><td></td></tr>`;
      all.forEach((o,i)=>{const v=S.vacs[i],el=q(`[data-info="${i}"]`);
        el.textContent=!v.from?'':!o.r?'התאריכים לא תקינים: תאריך הסיום לפני ההתחלה, או טווח ארוך מדי.':`${o.r.all} ימים בטווח, פחות ${o.off} ימי שבת וחג = ${o.days} ימי פעילות. ${nf.format(o.active)} כיתות פעילות, ${nf.format(o.total)} שעות.`;
        o.cls.forEach((c,j)=>{q(`[data-pd="${i}-${j}"]`).textContent=o.days&&c.teach?nf.format(c.perDay):'—'})});
      q('#vtot').textContent=T.total&&rate?ils0(T.pay):'—';
      q('#vdl').innerHTML=`<dt>סה״כ שעות</dt><dd>${nf.format(T.total)}</dd><dt>ימי פעילות</dt><dd>${T.days}</dd><dt>שעות הוראה</dt><dd>${nf.format(T.total-T.para)}</dd><dt>שעות פרא-רפואי</dt><dd>${nf.format(T.para)}</dd><dt>חופשות</dt><dd>${S.vacs.length}</dd>`;
      tot=T};
    b.addEventListener('input',e=>{const x=e.target,D=x.dataset;
      if(x.id==='vrate')S.rate=x.value;else if(D.tn!=null){S.types[D.tn].name=x.value;b.querySelectorAll(`[data-tl="${D.tn}"]`).forEach(c=>{c.textContent=x.value})}
      else if(D.tc!=null)S.types[D.tc].n=x.value;
      else if(D.v!=null&&D.k)S.vacs[D.v][D.k]=x.value;
      else if(D.t==='inst')S.vacs[D.v].inst[D.u]=x.value;
      else if(D.u){const v=S.vacs[D.v];(v.hours[D.t]=v.hours[D.t]||{})[D.u]=x.value}
      calc()});
    b.addEventListener('click',e=>{const D=e.target.dataset;
      if(D.dup!=null){const c=JSON.parse(JSON.stringify(S.vacs[D.dup]));Object.assign(c,{name:'',from:'',to:'',off:''});S.vacs.splice(+D.dup+1,0,c);S.rv=0;draw()}
      else if(D.rm!=null){S.vacs.splice(+D.rm,1);if(!S.vacs.length)S.vacs.push(newVac(S.types.length));S.rv=0;draw()}});
    q('#vtadd').onclick=()=>{S.types.push({name:'',n:''});S.vacs.forEach(v=>v.hours.push({}));draw()};
    q('#vadd').onclick=()=>{S.vacs.push(newVac(S.types.length));draw()};
    q('#vsave').onclick=()=>{const T=tot;if(!T.total)return toast('אין עדיין נתונים לשמירה');const g=need();if(!g)return;
      saveCalc(t.id,`תכנון ${S.vacs.length} חופשות · ${T.days} ימי פעילות`,num(S.rate)?ils0(T.pay):nf.format(T.total)+' שעות',nf.format(T.total)+' שעות',{_tab:'plan',...typed()},g)};
    const nameOf=x=>Sc.label(Sc.kept(x))||(many?'ללא שיוך':'תכנון שמור'),failed=()=>toast('הדפדפן לא מאפשר שמירה, או שמה ששמור בו לא נקרא. דבר לא נמחק');
    const size=x=>x.vacs.reduce((n,v)=>n+planOne(v,x.types,0,num).total,0),busy=f=>async(...a)=>{if(b.dataset.busy)return;b.dataset.busy='1';try{await f(...a)}catch(e){failed()}finally{delete b.dataset.busy}};
    const count=n=>n===1?'חופשה אחת':n+' חופשות';
    q('#vkeep').onclick=busy(async()=>{const g=need();if(!g)return;const u=await Backend.uid(),to=many?Sc.kept(g):{},key=Sc.bodyOf(to),p=now(),j=JSON.stringify(p),old=(await kept(u)).find(x=>Sc.bodyOf(x)===key),oj=old&&JSON.stringify(bare(old));
      /* a plan that was not opened here, or that another window changed: it is replaced only after a question */
      if(old&&oj!==j&&oj!==S.was[key]&&!await MosditBookCheck.replace('להחליף את התכנון השמור?',`${many?nameOf(old)+': כבר':'כבר'} שמור תכנון של ${count(old.vacs.length)}, ${nf.format(size(old))} שעות. מה שעל המסך יחליף אותו.`,undefined,'ביטול'))return;
      await keep(key,{...to,...p},u);if(await Backend.uid().catch(()=>null)!==u)return;S.was[key]=S.last=j;if(j===said())MosditDrafts.saved(t.id);toast('התכנון נשמר בדפדפן הזה'+(key?': '+nameOf(to):''));if(b.isConnected)await list()});
    const open=async x=>{if(said()!==S.last&&!await MosditBookCheck.replace('לפתוח את התכנון השמור?','מה שהוקלד בתכנון שעל המסך ועוד לא נשמר יוחלף.','לפתוח','ביטול'))return;if(!b.isConnected)return;
      const p=bare(x),key=Sc.bodyOf(x);S.rate=p.rate;S.types=p.types;S.vacs=p.vacs;S.rv=0;S.was[key]=S.last=said();
      where.use(x.inst);if(many&&key&&Sc.bodyOf(Sc.kept(where.tag()||{}))!==key)Sc.choose(key);   // the top bar shows another one
      draw();MosditDrafts.saved(t.id);toast('התכנון נפתח'+(key?': '+nameOf(x):''));m.querySelector('h1').scrollIntoView({block:'nearest'});q('#vrate').focus({preventScroll:true})};
    q('#vload').onclick=busy(async()=>{const L=await kept(),g=many&&where.tag(),x=many?g&&L.find(p=>Sc.bodyOf(p)===Sc.bodyOf(Sc.kept(g))):L[0];
      if(!L.length)return toast('אין תכנון שמור בדפדפן הזה');if(x)return open(x);await list();q('#vkept').scrollIntoView({block:'start'});q('#vkept').focus({preventScroll:true})});
    /* all the plans in one table: whoever runs many institutions sees who has a plan, and what comes next in each */
    async function list(){const L=await kept(),box=q('#vkept'),day=new Date(),today=new Date(day.getTime()-day.getTimezoneOffset()*6e4).toISOString().slice(0,10),dmy=d=>d.split('-').reverse().join('.');
      if(!b.isConnected)return;if(!many&&!L.some(x=>Sc.bodyOf(x))){box.innerHTML='';return}
      const T=[0,0],R=L.map(x=>{const h=size(x),pay=h*num(x.rate),V=x.vacs.map((v,i)=>({v,n:vname(v,i)})).filter(o=>range(o.v.from,o.v.to)).sort((a,c)=>a.v.from<c.v.from?-1:1),n=V.find(o=>(o.v.to||o.v.from)>=today);T[0]+=h;T[1]+=pay;
        return {x,h,pay,next:n?`${n.n}, ${n.v.from<=today?'עד '+dmy(n.v.to||n.v.from):dmy(n.v.from)}`:V.length?'כל החופשות הסתיימו':'אין תאריכים'}}).sort((a,c)=>nameOf(a.x).localeCompare(nameOf(c.x),'he'));
      const none=Sc.insts().filter(i=>!L.some(x=>x.inst===i.code)).map(i=>Sc.label({inst:i.code}));
      box.innerHTML=`<h2>התכנונים ששמורים בדפדפן, לפי מוסד</h2>${R.length?`<div class="scroll"><table><thead><tr><th>מוסד</th><th class="n">חופשות</th><th class="n">שעות</th><th class="n">לתשלום</th><th>החופשה הקרובה</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${R.map((r,i)=>`<tr><td>${Sc.bodyOf(r.x)?esc(nameOf(r.x)):Sc.ownLine('free','תכנון ללא שיוך',r.x)}</td><td class="n">${r.x.vacs.length}</td><td class="n">${nf.format(r.h)}</td><td class="n">${num(r.x.rate)?ils(r.pay):'—'}</td><td>${esc(r.next)}</td><td><button class="btn g" type="button" data-kopen="${i}" aria-label="פתיחה: ${esc(nameOf(r.x))}">פתיחה</button> <button class="x" type="button" data-kdel="${i}" data-ask="התכנון השמור: ${esc(nameOf(r.x))}" aria-label="מחיקת התכנון השמור: ${esc(nameOf(r.x))}">×</button></td></tr>`).join('')}</tbody><tfoot><tr><td>סה״כ</td><td></td><td class="n">${nf.format(T[0])}</td><td class="n">${ils(T[1])}</td><td></td><td></td></tr></tfoot></table></div>`:'<div class="empty">עוד לא נשמר תכנון. ממלאים תכנון, בוחרים מוסד ולוחצים „שמירת התכנון בדפדפן”.</div>'}
        ${R.length&&none.length?`<p class="note">בלי תכנון שמור: ${esc(none.slice(0,12).join(', '))}${none.length>12?` ועוד ${none.length-12}`:''}.</p>`:''}`;
      box.querySelectorAll('[data-kopen]').forEach(e=>e.onclick=busy(()=>open(R[e.dataset.kopen].x)));
      box.querySelectorAll('[data-kdel]').forEach(e=>e.onclick=busy(async()=>{const key=Sc.bodyOf(R[e.dataset.kdel].x);if(S.last===JSON.stringify(bare(R[e.dataset.kdel].x)))S.last='';await keep(key,null);delete S.was[key];await list();box.focus({preventScroll:true});toast('התכנון נמחק מהדפדפן')}));
      /* a plan from before there was one for each body: the user says whose it is */
      const f=R.find(r=>!Sc.bodyOf(r.x));if(f)Sc.own(box,()=>f.x,busy(async()=>{const key=Sc.bodyOf(f.x),u=await Backend.uid();if(!key)return list();
        if((await kept(u)).some(x=>Sc.bodyOf(x)===key)){toast('ל'+nameOf(f.x)+' כבר שמור תכנון. כדי להחליף אותו, פותחים את התכנון שללא שיוך ושומרים אותו למוסד');return list()}
        await keep(key,f.x,u);await keep('',null,u);toast('התכנון שויך: '+nameOf(f.x));await list();box.focus({preventScroll:true})}))}
    list().catch(()=>{});
    draw();
  }

  /* ----- tab 2: execution report ----- */
  function report(b){
    const q=s=>b.querySelector(s);let o={};
    b.innerHTML=`<div class="calc"><div class="panel"><div class="fl"><label class="f">חופשה מתוך התכנון<select id="rv">${S.vacs.map((v,i)=>`<option value="${i}" ${i===S.rv?'selected':''}>${esc(vname(v,i))}</option>`).join('')}</select></label>${rateField}
      <label class="f">טעינת עובדים מקובץ (אקסל או CSV)<input id="rf" type="file" accept=".csv,.xlsx,.xls"></label></div>
      <label class="check"><input type="checkbox" id="rlate" ${S.late?'checked':''}><span>המוסד מפעיל יום לימודים ארוך לתלמידים עם אוטיזם: להוסיף לדוח שעת סיום</span></label>
      <p class="note">בקובץ צריך עמודות: שם המורה, מספר זהות, התפקיד, מספר שעות עבודה<span id="rlc"></span>. השמות ומספרי הזהות נשארים במסך הזה בלבד, ונמחקים כשיוצאים ממנו.</p>
      <p class="note">לא משבצים סייעות, רופא, אחות או פסיכולוג שמקבלים שכר ל-12 חודשים ושתנאי העסקתם אינם של עובדי הוראה (לפי ההערה בטופס של המשרד).</p></div>
      <div class="res"><div class="lab">סה״כ ברוטו לתשלום, כולל הוצאות המעסיק</div><div class="big" id="rtot"></div><dl id="rdl"></dl><div class="row"><button class="btn l" type="button" id="rcsv">הורדת הטבלה לדוח</button><button class="btn l" type="button" id="rsave">שמור בתיק</button></div><div class="note" id="rwarn" role="status"></div></div></div>
      <div class="sec"><h2>פירוט העובדים</h2><div class="scroll"><table class="rt"><thead><tr><th>מס׳</th><th>שם</th><th>מספר זהות</th><th>התפקיד</th><th class="n">שעות עבודה</th><th class="n">לתשלום</th><th id="rlh">שעת סיום</th><th><span class="vh">פעולות</span></th></tr></thead><tbody id="rt"></tbody><tfoot id="rft"></tfoot></table></div>
      <div class="row"><button class="btn" type="button" id="radd">הוספת עובד</button></div></div>`;
    q('#vrate').value=S.rate;
    const V=window.MosditValidate,filled=()=>S.workers.filter(w=>w.name.trim()||w.id.trim()||num(w.hours));
    const draw=()=>{q('#rlh').hidden=!S.late;q('#rlc').textContent=S.late?', ואם יש גם שעת סיום':'';q('#rt').innerHTML=S.workers.map((w,i)=>`<tr><td>${i+1}</td><td><input data-w="${i}" data-k="name" value="${esc(w.name)}" autocomplete="off" aria-label="שם, שורה ${i+1}"></td><td><input data-w="${i}" data-k="id" data-check="id" dir="ltr" inputmode="numeric" autocomplete="off" value="${esc(w.id)}" aria-label="מספר זהות, שורה ${i+1}"></td><td><select data-w="${i}" data-k="role" aria-label="התפקיד, שורה ${i+1}">${ROLES.map(([k,n])=>`<option value="${k}" ${w.role===k?'selected':''}>${n}</option>`).join('')}</select></td><td class="n"><input type="number" min="0" step="any" data-w="${i}" data-k="hours" value="${esc(w.hours)}" aria-label="שעות, שורה ${i+1}"></td><td class="n" data-pay="${i}"></td>${S.late?`<td><input type="time" data-w="${i}" data-k="end" value="${esc(w.end||'')}" aria-label="שעת סיום, שורה ${i+1}"></td>`:''}<td><button class="x" type="button" data-wrm="${i}" data-ask="שורה ${i+1}" aria-label="מחיקת שורה ${i+1}">×</button></td></tr>`).join('');
      b.querySelectorAll('[data-check]').forEach(V.mark);calc()};
    const calc=()=>{const rate=num(S.rate),W=filled(),p=planOne(S.vacs[S.rv],S.types,rate,num);
      const by=k=>W.filter(w=>w.role===k).reduce((s,w)=>s+num(w.hours),0),g=by('general'),pa=by('para');
      S.workers.forEach((w,i)=>{q(`[data-pay="${i}"]`).textContent=num(w.hours)&&rate?ils(num(w.hours)*rate):'—'});
      const line=(a,pl)=>pl?`${nf.format(a)} מתוך ${nf.format(pl)}`:nf.format(a),warn=[];
      if(p.total&&g-p.general>0.005)warn.push('שעות כללי, ריכוז והכנה חורגות מהתכנון ב-'+nf.format(g-p.general));
      if(p.total&&pa-p.sum.para>0.005)warn.push('שעות פרא-רפואי חורגות מהתכנון ב-'+nf.format(pa-p.sum.para));
      const ids=W.map(w=>V.check('id',w.id)),ok=ids.filter(r=>r.ok&&!r.empty).map(r=>r.value),dup=ok.length-new Set(ok).size;
      if(ids.some(r=>!r.ok))warn.push('יש מספר זהות לא תקין');
      if(ids.some(r=>r.empty))warn.push('חסר מספר זהות');
      if(dup)warn.push('אותו מספר זהות מופיע יותר מפעם אחת');
      if(W.some(w=>!num(w.hours)))warn.push('יש עובד בלי שעות');
      if(S.late&&W.some(w=>!w.end))warn.push('חסרה שעת סיום');
      if(W.length&&!rate)warn.push('חסר תעריף לשעה');
      o={W,rate,total:g+pa,pay:(g+pa)*rate};
      q('#rtot').textContent=o.pay?ils0(o.pay):'—';
      q('#rdl').innerHTML=`<dt>עובדים</dt><dd>${W.length}</dd><dt>כללי, ריכוז והכנה (שעות)</dt><dd style="direction:rtl">${line(g,p.general)}</dd><dt>פרא-רפואי (שעות)</dt><dd style="direction:rtl">${line(pa,p.sum.para)}</dd><dt>סה״כ שעות</dt><dd>${nf.format(o.total)}</dd><dt>כיתות שפעלו</dt><dd>${p.active?nf.format(p.active):'—'}</dd>`;
      q('#rft').innerHTML=`<tr><td colspan="4">סה״כ</td><td class="n">${nf.format(o.total)}</td><td class="n">${ils(o.pay)}</td>${S.late?'<td></td>':''}<td></td></tr>`;
      q('#rwarn').textContent=warn.length?'לבדיקה: '+warn.join(' · ')+'.':''};
    b.addEventListener('input',e=>{const x=e.target,D=x.dataset;if(x.id==='vrate')S.rate=x.value;else if(x.id==='rv')S.rv=+x.value;else if(D.w!=null){S.workers[D.w][D.k]=x.value;S.people=filled().length>0}else return;calc()});
    b.addEventListener('click',e=>{const i=e.target.dataset.wrm;if(i!=null){S.workers.splice(+i,1);if(!S.workers.length)S.workers.push(newWorker());S.people=filled().length>0;draw()}});
    q('#radd').onclick=()=>{S.workers.push(newWorker());draw();const n=b.querySelectorAll('[data-k="name"]');n[n.length-1].focus()};
    q('#rlate').onchange=e=>{S.late=e.target.checked;draw()};
    q('#rf').onchange=async e=>{const f=e.target.files[0];if(!f)return;let rows;try{rows=await H.readFile(f,1000)}catch(er){return toast(er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.')}
      const N={name:['שם המורה','שם','שם עובד','שם העובד'],id:['מספר זהות','ת.ז','ת"ז','תעודת זהות','מספר תעודת זהות'],role:['התפקיד','תפקיד'],hours:['מספר שעות עבודה','שעות עבודה','שעות','מספר שעות'],end:['שעת סיום','שעת סיום יוח"א','סיום שעת הפעלה יוח"א אוטיסטים','סיום שעת הפעלה']};
      const hi=rows.findIndex(r=>H.findCol(r,N.hours)>=0&&H.findCol(r,N.name)>=0);if(hi<0)return toast('לא נמצאו בקובץ העמודות „שם המורה” ו„מספר שעות עבודה”. תקנו את הכותרות ונסו שוב');
      const c={};for(const k in N)c[k]=H.findCol(rows[hi],N[k]);const g=(r,k)=>c[k]<0?'':String(r[c[k]]??'').trim();
      const L=rows.slice(hi+1).filter(r=>g(r,'name')&&!/^סה["״]?כ/.test(g(r,'name'))).map(r=>({name:g(r,'name'),id:g(r,'id'),role:/פרא|רפואי|טיפול/.test(g(r,'role'))?'para':'general',hours:String(num(g(r,'hours'))||''),end:clock(g(r,'end'))}));
      if(!L.length)return toast('לא נמצאו עובדים בקובץ');
      const cur=filled(),own=cur.length&&JSON.stringify(S.workers)!==S.file;   // typed here, or changed after the last file
      if(own&&JSON.stringify(S.workers)!==JSON.stringify(L)&&!await MosditBookCheck.replace('להחליף את רשימת העובדים?',`בטבלה ${cur.length===1?'עובד אחד, שהוקלד או שונה כאן':cur.length+' עובדים, שהוקלדו או שונו כאן'}. מספר העובדים בקובץ: ${L.length}. הרשימה שבטבלה תוחלף.`)){e.target.value='';return}
      if(!b.isConnected)return;if(L.some(w=>w.end)){S.late=true;q('#rlate').checked=true}S.workers=L;S.file=JSON.stringify(L);S.people=true;draw();toast('נטענו '+L.length+' עובדים')};
    /* the file holds names and identity numbers, so the export is recorded first (kind and row count only) and the file is marked */
    q('#rcsv').onclick=async()=>{if(!o.W.length)return toast('אין עדיין עובדים בטבלה');
      const rn=Object.fromEntries(ROLES),r2=x=>Math.round(x*100)/100;
      const L=[["מס'",'שם המורה','מספר זהות','התפקיד','מספר שעות עבודה','סה"כ ברוטו לתשלום (כולל הוצאות מעביד)',...(S.late?['סיום שעת הפעלה יוח"א אוטיסטים']:[])]].concat(o.W.map((w,i)=>[i+1,w.name.trim(),V.check('id',w.id).value||w.id.trim(),rn[w.role],num(w.hours),r2(num(w.hours)*o.rate),...(S.late?[w.end||'']:[])]),[['סה"כ','','','',o.total,r2(o.pay),...(S.late?['']:[])]]);
      if(await MosditExport.file({what:'דוח ביצוע חופשה',count:o.W.length,name:'דוח ביצוע - '+vname(S.vacs[S.rv],S.rv).replace(/[\\/:*?"<>|]/g,' ')+'.xlsx',table:L}))S.people=false};
    q('#rsave').onclick=()=>{if(!o.total)return toast('אין עדיין נתונים לשמירה');const g=need();if(g)saveCalc(t.id,'דוח ביצוע · '+vname(S.vacs[S.rv],S.rv),o.pay?ils0(o.pay):nf.format(o.total)+' שעות',nf.format(o.total)+' שעות · '+o.W.length+' עובדים',{_tab:'report',...typed(),_rv:S.rv},g)};
    draw();
  }

  /* ----- tab 3: feeding and transport days ----- */
  function cal(b){
    const q=s=>b.querySelector(s),C=S.cal;let o;const years=[];for(let y=2024;y<=Math.max(2028,C.y+1);y++)years.push(y);
    b.innerHTML=`<div class="calc"><div class="panel"><h2>חינוך טכנולוגי: ימי הזנה והסעה</h2><div class="fl">
      <label class="f">שנת לימודים<select id="cy">${years.map(y=>`<option value="${y}" ${y===C.y?'selected':''}>ספטמבר ${y-1} עד אוגוסט ${y}</option>`).join('')}</select></label>
      <label class="f">תלמידים<input type="number" min="0" data-c="pupils" value="${esc(C.pupils)}"></label>
      <label class="f">עלות הזנה ליום לתלמיד, לפני מע״מ (₪)<input type="number" min="0" step="any" data-c="meal" value="${esc(C.meal)}"></label>
      <label class="f">מחיר מסלול הסעה לנסיעה, לפני מע״מ (₪)<input type="number" min="0" step="any" data-c="route" value="${esc(C.route)}"></label></div>
      <h2 class="sec">ימי חופשה</h2><p class="note">שבתות וימי חג (ראש השנה, כיפור, סוכות, שמחת תורה, פסח ושבועות) יורדים לבד לפי הלוח העברי. את שאר החופשות, כולל ערבי חג, חול המועד, יום העצמאות וחופשת הקיץ, מוסיפים כאן לפי לוח החופשות של המשרד.</p>
      <div class="scroll"><table class="rt tight"><thead><tr><th>חופשה</th><th>מתאריך</th><th>עד תאריך</th><th><span class="vh">פעולות</span></th></tr></thead><tbody id="coff"></tbody></table></div>
      <div class="row"><button class="btn g" type="button" id="cadd">הוספת חופשה</button></div></div>
      <div class="res"><div class="lab">עלות שנתית כולל מע״מ</div><div class="big" id="ctot"></div><dl id="cdl"></dl><div class="row"><button class="btn l" type="button" id="csave">שמור בתיק</button></div><div class="note" id="cwarn" role="status"></div></div></div>
      <div class="sec"><h2>לפי חודש</h2><p class="note">ימי הזנה: א׳ עד ה׳. ימי הסעה: א׳ עד ו׳, שתי נסיעות ביום. המע״מ לפי השיעור שחל בכל חודש.</p><div class="scroll"><table><thead><tr><th>חודש</th><th class="n">ימי הזנה</th><th class="n">ימי הסעה</th><th class="n">מע״מ</th><th class="n">הזנה</th><th class="n">הסעות</th></tr></thead><tbody id="cm"></tbody><tfoot id="cf"></tfoot></table></div></div>`;
    const draw=()=>{q('#coff').innerHTML=C.off.map((v,i)=>`<tr><td><input data-o="${i}" data-k="name" value="${esc(v.name)}" aria-label="שם חופשה ${i+1}"></td><td><input type="date" data-o="${i}" data-k="from" value="${esc(v.from)}" aria-label="מתאריך, חופשה ${i+1}"></td><td><input type="date" data-o="${i}" data-k="to" value="${esc(v.to)}" aria-label="עד תאריך, חופשה ${i+1}"></td><td><button class="x" type="button" data-orm="${i}" data-ask="חופשה ${i+1}" aria-label="מחיקת חופשה ${i+1}">×</button></td></tr>`).join('');calc()};
    const calc=()=>{o=calendar(C.y,C.off,{pupils:num(C.pupils),meal:num(C.meal),route:num(C.route)});const tot=o.foodCost+o.rideCost;
      q('#cm').innerHTML=o.months.map(x=>`<tr><td>${esc(new Date(x.key+'-01T00:00:00Z').toLocaleDateString('he-IL',{month:'long',year:'numeric',timeZone:'UTC'}))}</td><td class="n">${x.food}</td><td class="n">${x.ride}</td><td class="n">${x.vat}%</td><td class="n">${ils(x.foodCost)}</td><td class="n">${ils(x.rideCost)}</td></tr>`).join('');
      q('#cf').innerHTML=`<tr><td>סה״כ</td><td class="n">${o.food}</td><td class="n">${o.ride}</td><td></td><td class="n">${ils(o.foodCost)}</td><td class="n">${ils(o.rideCost)}</td></tr>`;
      q('#ctot').textContent=tot?ils0(tot):'—';
      q('#cdl').innerHTML=`<dt>ימי הזנה</dt><dd>${o.food}</dd><dt>ימי הסעה</dt><dd>${o.ride}</dd><dt>הזנה</dt><dd>${ils0(o.foodCost)}</dd><dt>הסעות</dt><dd>${ils0(o.rideCost)}</dd>`;
      const bad=C.off.some(v=>(v.from||v.to)&&!range(v.from,v.to)),none=!C.off.some(v=>range(v.from,v.to));
      q('#cwarn').textContent=bad?'יש חופשה עם תאריכים לא תקינים, והיא לא נספרת.':none?'עוד לא הוזנו חופשות, ולכן מספר הימים גבוה מדי.':''};
    b.addEventListener('input',e=>{const D=e.target.dataset;if(e.target.id==='cy')C.y=+e.target.value;else if(D.c)C[D.c]=e.target.value;else if(D.o!=null)C.off[D.o][D.k]=e.target.value;else return;calc()});
    b.addEventListener('click',e=>{const i=e.target.dataset.orm;if(i!=null){C.off.splice(+i,1);if(!C.off.length)C.off.push({name:'',from:'',to:''});draw()}});
    q('#cadd').onclick=()=>{C.off.push({name:'',from:'',to:''});draw()};
    q('#csave').onclick=()=>{if(!C.off.some(v=>range(v.from,v.to)))return toast('קודם מוסיפים את ימי החופשה');
      const tot=o.foodCost+o.rideCost,g=need();if(g)saveCalc(t.id,`ימי הזנה והסעה · ${C.y-1}/${C.y}`,tot?ils0(tot):o.food+' ימי הזנה',o.food+' ימי הזנה · '+o.ride+' ימי הסעה',{_tab:'cal',_cal:C},g)};
    draw();
  }
  show('plan');
  H.reopen(m,t,(o,c)=>{const p=o._plan;if(c)where.use(c.inst);
    if(p&&Array.isArray(p.types)&&Array.isArray(p.vacs)&&p.vacs.length){S.rate=p.rate;S.types=p.types;S.vacs=p.vacs;S.rv=p.vacs[o._rv]?o._rv:0}
    if(o._cal&&Array.isArray(o._cal.off)&&o._cal.y>2000&&o._cal.y<2100)S.cal=o._cal; // the list of years is built from it
    show(TABS.some(x=>x[0]===o._tab)?o._tab:'plan');
    if(o._tab==='report')return 'התכנון הוחזר. שמות העובדים, מספרי הזהות והשעות שלהם לא נשמרים, וצריך להזין או לטעון אותם שוב.'},
    ()=>({_tab:S.tab,...typed(),_rv:S.rv,_cal:S.cal}),()=>S.people);
}
window.MosditVacation={range,holiday,planOne,calendar,clock};
window.MosditCalcs.vacation=vacation;
})();
