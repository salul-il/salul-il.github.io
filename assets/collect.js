/* collect.js: following up on payments of parents that are late (M-230). A tab of parents.js.
   One line for a family: what is late and since when, when it was last contacted, and what was promised. A contact is kept in
   the list of the parents (LocalFiles note 'parents', field calls) as {id, kids, at, how, res, by}: a day, a way and a result
   out of fixed lists. There is no free text on purpose, so that nothing about a family is written here. Nothing is sent. */
(function(){
"use strict";
const WAIT=14,SHOW=100; // days after a contact in which the family is not offered again; rows shown of each group
const HOW={tel:'טלפון',msg:'הודעה',let:'מכתב',meet:'פגישה'};
const RES={pay:'הבטיחו לשלם עד תאריך',none:'לא הייתה תשובה',told:'נמסר, בלי תשובה עדיין',said:'אמרו שכבר שילמו',talk:'ביקשו לדבר עם ההנהלה'};
const DAY=/^\d{4}-\d{2}-\d{2}$/,days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
const dmy=d=>d.split('-').reverse().join('/');
/* children of one parent are one family. A parent's name of one word is not enough for that */
const home=k=>{const w=String(k.parent||'').replace(/["'״׳]/g,'').replace(/[\s\-–־]+/g,' ').trim();return w.includes(' ')?'p:'+w:'k:'+k.id};

/* the families that are late today. g: broken = promised, and the day has passed; call = to contact now; wait = contacted
   lately, or the day that was promised has not come */
function families(set,now){
  const of=new Map(),by=new Map(),last=new Map();set.pays.forEach(p=>{const l=of.get(p.kid);l?l.push(p):of.set(p.kid,[p])});
  (set.calls||[]).forEach(c=>c.kids.forEach(k=>{const l=last.get(k);l?l.push(c):last.set(k,[c])}));
  for(const k of set.kids){const a=MosditParents.account(set,k,now,of.get(k.id)||[]);const key=home(k);let f=by.get(key);if(!f)by.set(key,f={key,parent:k.parent,kids:[],all:[],ag:0,since:'',calls:new Set()});
    f.all.push(k);(last.get(k.id)||[]).forEach(c=>f.calls.add(c));if(!a.late)continue;
    f.kids.push(k);f.ag+=a.late;const d=a.list.find(d=>d.date<now&&d.bare>0).date;if(!f.since||d<f.since)f.since=d}
  return [...by.values()].filter(f=>f.ag).map(f=>{const calls=[...f.calls].sort((a,b)=>a.at<b.at?1:a.at>b.at?-1:0),c=calls[0]||null; // new ones are kept first, so on the same day the newest leads
    const g=!c?'call':c.res==='pay'?c.by<now?'broken':'wait':days(c.at,now)<WAIT?'wait':'call';
    return{...f,calls,last:c,g,days:days(f.since,now)}}).sort((a,b)=>b.days-a.days||b.ag-a.ag)}

/* the field of this file when a saved list is opened: only known values come in */
function kept(s,K){const L=(Array.isArray(s.calls)?s.calls:[]).filter(c=>c&&typeof c==='object').map(c=>({id:String(c.id||'').slice(0,40),kids:(Array.isArray(c.kids)?c.kids:[]).filter(k=>K.has(k)),at:DAY.test(c.at)?c.at:'',how:HOW[c.how]?c.how:'tel',res:RES[c.res]?c.res:'none',...(c.res==='pay'&&DAY.test(c.by)?{by:c.by}:{})}))
    .filter(c=>c.id&&c.kids.length&&c.at&&(c.res!=='pay'||c.by));return L.length?{calls:L}:{}}
function forget(set,kid){if(set.calls)set.calls=set.calls.map(c=>({...c,kids:c.kids.filter(k=>k!==kid)})).filter(c=>c.kids.length)}
const told=c=>`${dmy(c.at)}, ${HOW[c.how]}: ${RES[c.res]}${c.by?' '+dmy(c.by):''}`;

/* ---------- screen ---------- */
let V=null; // for one list, until sign-out: {id, cls, open, msg, undo}
function panel(el,o){
  const {set,key=set.id,H,uid,today,classes,save,letters}=o,{esc,toast}=H,$=q=>el.querySelector(q),money=a=>H.ils(a/100);
  if(!V||V.id!==key)V={id:key,cls:'',open:'',msg:'',undo:null};const v=V;if(!classes.includes(v.cls))v.cls='';
  if(!set.kids.length||!set.charges.length){el.innerHTML='<div class="empty sec">קודם מוסיפים תלמידים וחיובים. אחר כך יופיעו כאן המשפחות שהמועד של התשלום שלהן עבר.</div>';return}
  const F=families(set,today).filter(f=>!v.cls||f.kids.some(k=>k.cls===v.cls)),G=g=>F.filter(f=>f.g===g),sum=l=>l.reduce((s,f)=>s+f.ag,0),now=[...G('broken'),...G('call')];
  const kids=f=>f.kids.map(k=>k.name+(k.cls?' · '+k.cls:'')).join(', '),name=f=>f.parent||kids(f),cur=F.find(f=>f.key===v.open);
  const table=l=>`<div class="scroll"><table class="pbk"><thead><tr><th>משפחה</th><th class="n">באיחור</th><th>מאז</th><th>הפנייה האחרונה</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${l.slice(0,SHOW).map(f=>`<tr><td><b>${esc(name(f))}</b>${f.parent?`<small>${esc(kids(f))}</small>`:''}</td><td class="n">${money(f.ag)}</td><td>${dmy(f.since)}, ${f.days===1?'יום אחד':f.days+' ימים'}</td><td>${f.last?told(f.last):'עוד לא פנו'}</td><td><button class="btn g" type="button" data-cf="${esc(f.key)}" aria-label="רישום פנייה: ${esc(name(f))}">רישום פנייה</button></td></tr>`).join('')}</tbody></table></div>${l.length>SHOW?`<p class="note">מוצגות ${SHOW} הראשונות מתוך ${l.length}. בחירת כיתה מקצרת את הרשימה.</p>`:''}`;
  const part=(g,title,shut)=>{const l=G(g);return !l.length?'':shut?`<details class="sec"><summary>${title} (${l.length})</summary>${table(l)}</details>`:`<div class="sec"><h2>${title} <small class="note">${l.length}</small></h2>${table(l)}</div>`};
  el.innerHTML=`<div class="calc sec"><div class="panel"><div class="fl"><label class="f">כיתה<select id="coc"><option value="">כל הכיתות</option>${classes.map(c=>`<option ${c===v.cls?'selected':''}>${esc(c)}</option>`).join('')}</select></label></div>
      <p class="note">משפחה מופיעה כאן כשהמועד של תשלום עבר ואין לו תשלום, גם לא שיק דחוי. אחרי פנייה היא ממתינה ${WAIT} ימים, או עד התאריך שהובטח. הפנייה עצמה נעשית מחוץ למערכת, וכאן רק רושמים אותה. אסור לפגוע בתלמיד בגלל חוב של הוריו.</p>
      <div class="row"><button class="btn g" type="button" id="col" ${now.length?'':'disabled'}>מכתבי יתרה למי שצריך לפנות</button><button class="btn g" type="button" id="com" ${now.length?'':'disabled'}>רישום שנמסר להם מכתב</button><button class="btn g" type="button" id="cox" ${F.length?'':'disabled'}>הורדה לאקסל</button></div>
      <p id="cos" role="status">${esc(v.msg)}</p>${v.undo?'<div class="row"><button class="btn g" type="button" id="cou">ביטול הרישום האחרון</button></div>':''}</div>
     <div class="res"><div class="lab">לפנות עכשיו</div><div class="big">${now.length===1?'משפחה אחת':now.length+' משפחות'}</div><dl><dt>הסכום שלהן</dt><dd>${money(sum(now))}</dd><dt>הבטיחו, והתאריך עבר</dt><dd>${G('broken').length}</dd><dt>בהמתנה</dt><dd>${G('wait').length}</dd><dt>סך האיחור</dt><dd>${money(sum(F))}</dd></dl></div></div>
   <div id="cof"></div>${F.length?part('broken','הבטיחו, והתאריך עבר')+part('call','לפנות')+part('wait','בהמתנה',!!now.length):'<div class="empty sec">אין תשלומים באיחור.</div>'}`;
  const again=()=>panel(el,o),write=(L,msg)=>{const ids=L.map(c=>c.id);set.calls=[...L,...(set.calls||[])];v.undo=ids;v.msg=msg;v.open='';save();again()};
  const form=()=>{const f=cur,b=$('#cof');if(!f)return;
    b.innerHTML=`<form class="panel sec" id="cor" novalidate><h2 tabindex="-1">פנייה: ${esc(name(f))} <small class="note">${money(f.ag)} באיחור</small></h2><div class="fl"><label class="f">תאריך<input id="coa" type="date" max="${today}" value="${today}"></label><label class="f">איך<select id="coh">${Object.entries(HOW).map(([k,n])=>`<option value="${k}">${n}</option>`).join('')}</select></label><label class="f">מה היה<select id="cot"><option value="">בחירה</option>${Object.entries(RES).map(([k,n])=>`<option value="${k}">${n}</option>`).join('')}</select></label><label class="f" id="cobl" hidden>ישלמו עד<input id="cob" type="date"></label></div>
      <p class="note">אין כאן מקום להערה, בכוונה: לא רושמים במערכת מידע על מצב המשפחה.</p><p id="coe" role="alert"></p><div class="row"><button class="btn" type="submit">שמירה</button><button class="btn g" type="button" id="con">סגירה</button></div>
      ${f.calls.length?`<h3>פניות קודמות</h3><ul class="vlist">${f.calls.slice(0,20).map(c=>`<li>${told(c)} <button class="link" type="button" data-cx="${esc(c.id)}" data-ask="הפנייה מ-${dmy(c.at)}" aria-label="מחיקת הפנייה מ-${dmy(c.at)}">מחיקה</button></li>`).join('')}</ul>`:''}</form>`;
    $('#cot').onchange=e=>{$('#cobl').hidden=e.target.value!=='pay'};
    $('#con').onclick=()=>{v.open='';b.innerHTML='';const x=el.querySelector(`[data-cf="${CSS.escape(f.key)}"]`);if(x)x.focus()};
    b.querySelectorAll('[data-cx]').forEach(x=>x.onclick=()=>{set.calls=set.calls.filter(c=>c.id!==x.dataset.cx);v.undo=null;v.msg='הפנייה נמחקה.';save();again()});
    $('#cor').onsubmit=e=>{e.preventDefault();const at=$('#coa').value,res=$('#cot').value,by=$('#cob').value,say=(x,i)=>{$('#coe').textContent=x;i.focus()};
      if(!DAY.test(at)||at>today)return say('צריך תאריך, היום או קודם.',$('#coa'));if(!res)return say('בחרו מה היה בפנייה.',$('#cot'));if(res==='pay'&&(!DAY.test(by)||by<at))return say('עד מתי הבטיחו לשלם? צריך תאריך שאחרי הפנייה.',$('#cob'));
      write([{id:uid(),kids:f.kids.map(k=>k.id),at,how:$('#coh').value,res,...(res==='pay'?{by}:{})}],'הפנייה נרשמה.');toast('הפנייה נרשמה')}};
  form();
  el.querySelectorAll('[data-cf]').forEach(x=>x.onclick=()=>{v.open=x.dataset.cf;v.msg='';v.undo=null;again();const h=$('#cor h2');h.focus({preventScroll:true});h.scrollIntoView({block:'center'})});
  $('#coc').onchange=e=>{v.cls=e.target.value;v.msg='';v.undo=null;again()};
  $('#col').onclick=()=>letters(now.flatMap(f=>f.kids));
  $('#com').onclick=()=>write(now.map(f=>({id:uid(),kids:f.kids.map(k=>k.id),at:today,how:'let',res:'told'})),now.length===1?'נרשם מכתב למשפחה אחת.':`נרשם מכתב ל-${now.length} משפחות.`);
  if($('#cou'))$('#cou').onclick=()=>{const u=new Set(v.undo);set.calls=set.calls.filter(c=>!u.has(c.id));v.undo=null;v.msg='הרישום בוטל.';save();again()};
  $('#cox').onclick=async()=>{const N={broken:'הבטיחו, והתאריך עבר',call:'לפנות',wait:'בהמתנה'},x=$('#cos'),D=d=>d?new Date(d+'T12:00'):'';
    x.textContent=await MosditExport.file({what:'תשלומי הורים, מעקב גבייה',name:`מעקב גבייה ${today}.xlsx`,count:F.length,table:[['הורה','תלמידים','באיחור','מאז','מצב','פנייה אחרונה','איך','מה היה','הבטיחו עד'],...F.map(f=>[f.parent,kids(f),f.ag/100,D(f.since),N[f.g],D(f.last&&f.last.at),f.last?HOW[f.last.how]:'',f.last?RES[f.last.res]:'',D(f.last&&f.last.by)])]})?'הקובץ ירד. הוא לא מוצפן ויש בו שמות, אז שומרים אותו במקום מוגן.':'הקובץ לא ירד.'};
}
window.MosditCollect=Object.freeze({HOW,RES,families,kept,forget,panel,reset(){V=null}});
})();
