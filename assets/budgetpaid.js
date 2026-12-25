/* budgetpaid.js: expenses that were paid (requests.js) and enter the yearly budget (orgbudget.js) as actual cost.
   Nothing enters by itself: the screen offers, and the user chooses the place. An expense is kept in the budget as
   b.paid: [{id, t, sum, on, part, item, own, off}]
     id    the request. It can be in one budget only
     item  the id of an item of an activity. Without it, or when the item was deleted, the expense counts in the part
     own   true: already inside the cost that was typed for the item, so it is not added again. false: the user asked to add it.
           Without it nobody asked, because the item had no cost yet: a cost that is typed later, or comes from a file, holds the
           expense when it is large enough
     off   own, and the payment was cancelled afterwards: the typed cost has to be corrected by hand
   A payment that was cancelled, or whose amount changed, leaves the budget the next time the expenses are read. */
(function(){
"use strict";
const plain=s=>String(s||'').replace(/["'׳״„”“’‘`\s]/g,''),same=(a,b)=>!!plain(a)&&plain(a)===plain(b);
const num=v=>Math.max(0,parseFloat(MosditExport.typed(v))||0),filled=v=>String(v??'').trim()!=='',r2=v=>Math.round(v*100)/100;
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const L=b=>b.paid||[],total=l=>r2(l.reduce((s,x)=>s+x.sum,0));
/* ---------- what counts (used by OrgBudget.summary) ---------- */
/* paid expenses of an item, on top of its typed cost. When the typed cost is erased, they count again */
const held=(b,i)=>{const s=new Set();if(!i.id||!filled(i.actual))return s;const l=L(b).filter(x=>x.item===i.id&&!x.off);let free=r2(num(i.actual)-total(l.filter(x=>x.own)));
  l.forEach(x=>{if(x.own)s.add(x);else if(x.own===undefined&&x.sum<=free){s.add(x);free=r2(free-x.sum)}});return s};
const ofItem=(b,i)=>{if(!i.id)return 0;const h=held(b,i);return total(L(b).filter(x=>x.item===i.id&&!x.off&&!h.has(x)))};
const has=(b,i)=>!!i.id&&L(b).some(x=>x.item===i.id&&!x.off);
const itemOf=(b,x)=>{if(x.item)for(const a of b.acts)for(const i of a.items)if(i.id===x.item)return {a,i};return null};
const loose=(b,part)=>total(L(b).filter(x=>!x.off&&!itemOf(b,x)&&x.part===part));

/* ---------- the requests against the budgets ---------- */
/* closed(b): a year that is closed is not changed. Returns what left the budgets, and what could not */
function sync(all,rows,closed){const by=new Map(rows.map(r=>[r.id,r])),out=[];
  all.forEach(b=>{if(!L(b).length)return;b.paid=b.paid.filter(x=>{const r=by.get(x.id);if(!r)return true;   // not in the list: not known, so nothing is changed
    const paid=r.status==='paid',ok=paid&&r2(+r.amount)===x.sum;if(ok&&!x.off){if(!closed(b)&&r.paid_on)x.on=r.paid_on;return true}
    if(closed(b)){out.push({b,x,locked:true,paid});return true}
    const t=itemOf(b,x),own=t&&(x.off||held(b,t.i).has(x));
    if(own&&!paid){if(!x.off)out.changed=true;x.off=true;x.own=true;return true}
    out.changed=true;out.push({b,x,paid,own});return false})});return out}
/* the paid expenses of the budget's institution and year that are in no budget yet */
function offer(all,b,res,range){const used=new Set(all.flatMap(L).map(x=>x.id)),orgs=orgsOf(b,res),l=res.rows.filter(r=>r.kind==='expense'&&r.status==='paid'&&orgs.includes(r.org)&&!used.has(r.id)&&+r.amount>0);
  const inYear=r=>{const d=String(r.data.date||r.paid_on||'').slice(0,7);return !range||!d||d>=range[0]&&d<=range[1]};
  return {rows:l.filter(inYear).sort((x,y)=>(x.paid_on||'')<(y.paid_on||'')?-1:(x.paid_on||'')>(y.paid_on||'')?1:0),others:l.filter(r=>!inYear(r)).length}}
const orgsOf=(b,res)=>{const l=res.orgs.filter(o=>same(o.name,b.name));return l.length===1?[l[0].id]:b.org&&(l.length?l:res.orgs).some(o=>o.id===b.org)?[b.org]:[]};
/* two institutions of one name: the choice says what was paid in each */
const orgLabel=(o,res)=>{if(res.orgs.filter(x=>same(x.name,o.name)).length<2)return o.name;const l=res.rows.filter(r=>r.kind==='expense'&&r.org===o.id&&r.status==='paid').reverse().sort((x,y)=>(x.paid_on||'')<(y.paid_on||'')?1:(x.paid_on||'')>(y.paid_on||'')?-1:0);
  return `${o.name}, ${l.length?`${l.length===1?'הוצאה אחת ששולמה':l.length+' הוצאות ששולמו'}, האחרונה: ${l[0].data.title||l[0].data.supplier||'הוצאה'}`:'בלי הוצאות ששולמו'}`};
/* where the expense probably belongs: 'i.<activity>.<item>', 'n.<activity>' for a new item, 'p.<part>', or '' */
function place(b,r){const d=r.data,at=b.acts.findIndex(a=>same(a.name,r.activity_title)),fit=(a,k)=>a.items.map((i,j)=>[i,j]).filter(([i])=>same(i.supplier,d.supplier)||same(i.name,d.title)).map(([,j])=>`i.${k}.${j}`);
  if(at>=0){const f=fit(b.acts[at],at);return f.length===1?f[0]:'n.'+at}
  const p=b.parts.findIndex(p=>same(p.name,d.part));if(r.activity_title)return p>=0?'p.'+p:'';
  const f=b.acts.flatMap(fit);return f.length===1&&same(target(b,f[0]).i.supplier,d.supplier)?f[0]:p>=0?'p.'+p:''}
function target(b,v){const [k,x,y]=String(v).split('.'),a=k!=='p'&&b.acts[+x];return k==='p'?{part:b.parts[+x].name}:k==='i'?{a,i:a.items[+y],part:a.part}:k==='n'?{a,part:a.part}:null}
/* the typed cost of the item can already hold this expense: what was typed, less the expenses that are already inside it,
   and less those that are chosen now to be inside it (more) */
const inside=(b,i,sum,more=0)=>filled(i.actual)&&r2(num(i.actual)-total([...held(b,i)])-more)>=sum;
/* the same sum was typed somewhere else in the budget, for the same supplier or activity */
const twin=(b,r,v)=>{const to=target(b,v);for(const a of b.acts)for(const i of a.items)if(i!==(to&&to.i)&&filled(i.actual)&&r2(num(i.actual))===r2(+r.amount)&&(same(i.supplier,r.data.supplier)||same(a.name,r.activity_title)))return {a,i};return null};
function put(b,r,v,own){const to=target(b,v);if(!to)return false;let i=to.i;
  if(to.a&&!i)to.a.items.push(i={name:String(r.data.title||'הוצאה').slice(0,100),supplier:String(r.data.supplier||'').slice(0,100),plan:'',actual:''});
  if(i&&!i.id)i.id=uid();
  (b.paid=b.paid||[]).push({id:r.id,t:String(r.data.title||r.data.supplier||'הוצאה').slice(0,100),sum:r2(+r.amount),on:r.paid_on||'',part:to.part,...(i?{item:i.id}:{}),...(i&&filled(i.actual)?{own:!!own}:{})});return true}

/* ---------- on the screen of the budget ---------- */
/* c: {b, all, res (null: not read), bad, gone, range, closed, changed(redraw)} */
function box(el,c,{esc,ils,toast}){const {b,res}=c,day=v=>v?String(v).slice(0,10).split('-').reverse().join('/'):'',mine=L(b),n=k=>k===1?'הוצאה אחת':k+' הוצאות';
  if(!res&&!mine.length&&!c.bad){el.hidden=true;el.innerHTML='';return}
  const o=res&&!c.closed?offer(c.all,b,res,c.range):{rows:[],others:0},known=res?orgsOf(b,res):[],ask=res&&!c.closed&&!known.length&&res.orgs.length>0;
  if(res&&!mine.length&&!o.rows.length&&!o.others&&!ask&&!c.gone.length){el.hidden=true;el.innerHTML='';return}
  el.hidden=false;
  const places=v=>'<option value="">בחירת מקום</option>'+b.acts.map((a,x)=>`<optgroup label="${esc(a.name)}">${a.items.map((i,y)=>i.name||i.supplier?`<option value="i.${x}.${y}" ${v===`i.${x}.${y}`?'selected':''}>${esc([i.name,i.supplier].filter(Boolean).join(', '))}</option>`:'').join('')}<option value="n.${x}" ${v==='n.'+x?'selected':''}>פריט חדש ב${esc(a.name)}</option></optgroup>`).join('')+`<optgroup label="בלי פעילות">${b.parts.map((p,x)=>`<option value="p.${x}" ${v==='p.'+x?'selected':''}>${esc(p.name)}</option>`).join('')}</optgroup>`;
  const gone=c.gone.filter(x=>x.b===b),where=x=>{const t=itemOf(b,x);return t?`${t.a.name}, ${t.i.name||t.i.supplier||'פריט'}`:x.part};
  el.innerHTML=`<h2>הוצאות ששולמו</h2><p>הוצאה שסומנה כשולמה במסך <a href="#expenses">אישורים והוצאות</a> יכולה להיכנס לתקציב כביצוע, בלי להקליד אותה שוב. היא נכנסת רק אחרי אישור שלך.</p>
   ${c.bad?'<p class="warnline">אי אפשר לבדוק עכשיו אילו הוצאות שולמו. מה שכבר נכנס לתקציב נשאר.</p>':''}
   ${gone.length?`<div class="warnline" role="status">${gone.map(({x,locked,paid,own})=>`<p>${paid?`הסכום של „${esc(x.t)}” השתנה מאז שנכנס לתקציב`:`התשלום של „${esc(x.t)}” בוטל`} (${ils(x.sum)}). ${locked?'השנה סגורה לעריכה, ולכן התקציב לא השתנה. פתחו אותה לעריכה כדי לעדכן.':own&&paid?'אפשר לאשר אותו שוב למטה, ולבדוק את הסכום שהוקלד.':paid?'הוא יצא מהביצוע, ואפשר לאשר אותו שוב למטה.':'הוא יצא מהביצוע.'}</p>`).join('')}</div>`:''}
   ${ask?`<label class="f">לאיזה מוסד במסך ההוצאות שייך התקציב הזה?<select data-pg><option value="">בחירה</option>${res.orgs.map(x=>`<option value="${esc(x.id)}">${esc(orgLabel(x,res))}</option>`).join('')}</select></label>`:''}
   ${o.rows.length?`<h3>מחכות להחלטה: ${n(o.rows.length)}, ${ils(total(o.rows.map(r=>({sum:+r.amount}))))}</h3>${o.rows.length>1?'<label class="check"><input type="checkbox" data-pa><span>סימון כל ההוצאות שנמצא להן מקום</span></label>':''}
    <ul class="ulist">${o.rows.map((r,k)=>`<li class="urow" data-pr="${k}"><div class="uinfo"><label class="check"><input type="checkbox" data-pc><span><b>${esc(r.data.title||r.data.supplier||'הוצאה')}</b>, ${ils(+r.amount)}</span></label><small>${[r.data.supplier,r.activity_title&&'פעילות: '+r.activity_title,!r.activity_title&&r.data.part&&'על חשבון '+r.data.part,r.data.date&&'מסמך מ-'+day(r.data.date),r.paid_on&&'שולמה ב-'+day(r.paid_on)].filter(Boolean).map(esc).join(' · ')}</small></div>
     <div class="fl" style="flex-basis:100%"><label class="f">לאן<select data-pt>${places(place(b,r))}</select></label><label class="f" data-ph hidden>בפריט הזה כבר הוקלדה עלות<select data-po><option value="own">ההוצאה כבר כלולה בה</option><option value="add">להוסיף עליה</option></select></label></div><small class="warnline" data-pw></small></li>`).join('')}</ul>
    <div class="row"><button class="btn" type="button" data-pb disabled>הכנסה לתקציב</button></div>`:''}
   ${o.others?`<p class="note">${o.others===1?'עוד הוצאה אחת ששולמה שייכת':'עוד '+o.others+' הוצאות ששולמו שייכות'} לשנה אחרת, לפי תאריך המסמך.</p>`:''}${res&&res.more?'<p class="note">ברשימה 3,000 הבקשות האחרונות בלבד.</p>':''}
   ${mine.length?`<h3>נכנסו לתקציב</h3><div class="scroll"><table class="rt"><thead><tr><th>שולמה ב-</th><th>על מה</th><th>לאן</th><th class="n">סכום</th><th>איך נספרת</th><th><span class="vh">פעולות</span></th></tr></thead><tbody>${mine.map((x,k)=>{const t=itemOf(b,x),two=t&&filled(t.i.actual);return `<tr><td>${esc(day(x.on))}</td><td>${esc(x.t)}</td><td>${esc(where(x))}</td><td class="n">${ils(x.sum)}</td><td>${x.off?'<b>התשלום בוטל.</b> לתקן את העלות שהוקלדה בפריט, ואז למחוק את השורה':!two?'ביצוע':`${held(b,t.i).has(x)?'כלולה בעלות שהוקלדה':'נוספת לעלות שהוקלדה'} ${c.closed?'':`<button class="link" type="button" data-pm="${k}" aria-label="שינוי הספירה: ${esc(x.t)}">שינוי</button>`}`}</td><td>${c.closed?'':`<button class="x" type="button" data-pd="${k}" data-ask="${esc(x.t)} מהתקציב. ההוצאה עצמה נשארת" aria-label="הוצאה מהתקציב: ${esc(x.t)}">×</button>`}</td></tr>`}).join('')}</tbody></table></div>`:''}`;
  const $=s=>el.querySelector(s),lines=[...el.querySelectorAll('[data-pr]')],btn=$('[data-pb]');
  /* what the lines above this one already take out of the typed cost of the same item */
  const above=(li,v)=>lines.slice(0,lines.indexOf(li)).filter(l=>l.querySelector('[data-pc]').checked&&l.querySelector('[data-pt]').value===v&&l.querySelector('[data-po]').value==='own').reduce((s,l)=>s+ +o.rows[+l.dataset.pr].amount,0);
  const look=(li,fresh)=>{const r=o.rows[+li.dataset.pr],v=li.querySelector('[data-pt]').value,to=target(b,v),two=!!(to&&to.i&&filled(to.i.actual)),sel=li.querySelector('[data-po]');
    li.querySelector('[data-ph]').hidden=!two;if(two&&fresh)sel.value=inside(b,to.i,r2(+r.amount),above(li,v))?'own':'add';
    const t=twin(b,r,v);li.querySelector('[data-pw]').textContent=t?`אותו סכום כבר הוקלד ב${t.a.name}, ${t.i.name||t.i.supplier}. לוודא שזו לא אותה הוצאה.`:''};
  /* a line whose way of counting the user chose stays as it is */
  const count=()=>{lines.forEach(li=>{if(!li.dataset.hand)look(li,true)});const k=lines.filter(li=>li.querySelector('[data-pc]').checked).length;if(btn){btn.disabled=!k;btn.textContent=k?`הכנסה לתקציב: ${n(k)}`:'הכנסה לתקציב'}};
  lines.forEach(li=>{look(li,true);li.querySelector('[data-pt]').onchange=()=>{delete li.dataset.hand;look(li,true);count()};li.querySelector('[data-po]').onchange=()=>{li.dataset.hand='1';count()};li.querySelector('[data-pc]').onchange=count});
  if($('[data-pa]'))$('[data-pa]').onchange=e=>{lines.forEach(li=>{li.querySelector('[data-pc]').checked=e.target.checked&&!!li.querySelector('[data-pt]').value&&!li.querySelector('[data-pw]').textContent});count()};
  if($('[data-pg]'))$('[data-pg]').onchange=e=>{b.org=e.target.value;c.changed()};
  if(btn)btn.onclick=()=>{const l=lines.filter(li=>li.querySelector('[data-pc]').checked),no=l.find(li=>!li.querySelector('[data-pt]').value);
    if(no){no.querySelector('[data-pt]').focus();return toast('בחרו לאן נכנסת כל הוצאה שסומנה')}
    /* a new item goes to the end of its activity, so the places that were chosen before stay right */
    l.forEach(li=>put(b,o.rows[+li.dataset.pr],li.querySelector('[data-pt]').value,!li.querySelector('[data-ph]').hidden&&li.querySelector('[data-po]').value==='own'));c.changed();toast(l.length===1?'ההוצאה נכנסה לתקציב':n(l.length)+' נכנסו לתקציב')};
  el.querySelectorAll('[data-pm]').forEach(x=>x.onclick=()=>{const y=mine[+x.dataset.pm];y.own=!held(b,itemOf(b,y).i).has(y);c.changed()});
  el.querySelectorAll('[data-pd]').forEach(x=>x.onclick=()=>{b.paid.splice(+x.dataset.pd,1);c.changed()})}
window.MosditBudgetPaid=Object.freeze({ofItem,has,loose,sync,offer,place,put,box});
})();
