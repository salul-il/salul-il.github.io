/* mitar-months.js: a section of the Mitar screen. Compares the calculation of one month with the month before it, topic by
   topic, and points out a topic that dropped or disappeared. A month's calculation also holds corrections for earlier months,
   so the payment for the month itself and the corrections are counted apart. Nothing is kept and nothing is judged here:
   a drop is a fact to look into, not an error. */
(function(){
"use strict";
const r2=n=>Math.round(n*100)/100,bare=s=>String(s||'').replace(/^0+/,''),mi=(y,m)=>y*12+m-1;
/* the loaded calculation months, old to new: [{i, y, m}] */
function months(rows){const s=new Map();rows.forEach(r=>{if(r.cy&&r.cm)s.set(mi(r.cy,r.cm),{i:mi(r.cy,r.cm),y:r.cy,m:r.cm})});return[...s.values()].sort((a,b)=>a.i-b.i)}
/* cur, prev: month numbers (i). kind: gone, down, hidden (the month's own payment dropped, corrections covered it),
   new, up. own is null when a row does not say which month it is for */
function compare(rows,cur,prev){
  const T=new Map(),all=months(rows),syms={[cur]:new Set(),[prev]:new Set()};
  rows.forEach(r=>{if(!r.cy||!r.cm)return;const i=mi(r.cy,r.cm),k=bare(r.sym)+'|'+r.topic;let t=T.get(k);if(!t)T.set(k,t={sym:bare(r.sym),topic:r.topic,by:{}});
    const b=t.by[i]=t.by[i]||{sum:0,own:0,known:true};b.sum=r2(b.sum+r.exec);if(!r.y||!r.m)b.known=false;else if(mi(r.y,r.m)===i)b.own=r2(b.own+r.exec);
    if(syms[i])syms[i].add(t.sym)});
  const list=[];T.forEach(t=>{const a=t.by[prev]||{sum:0,own:0,known:true},b=t.by[cur]||{sum:0,own:0,known:true};if(!t.by[prev]&&!t.by[cur])return;
    const d=r2(b.sum-a.sum),known=a.known&&b.known,own=known?r2(b.own-a.own):null,back=known?r2(d-own):null;
    let kind='';if(a.sum>1&&Math.abs(b.sum)<=1)kind='gone';else if(d<-1)kind='down';else if(own!=null&&own<-1)kind='hidden';else if(d>1)kind=Math.abs(a.sum)<=1?'new':'up';
    if(kind)list.push({sym:t.sym,topic:t.topic,prev:a.sum,cur:b.sum,d,own,back,kind,seen:all.filter(m=>t.by[m.i]&&Math.abs(t.by[m.i].sum)>1).length})});
  const rank={gone:0,down:1,hidden:1,new:2,up:3},drop=x=>x.kind==='hidden'?x.own:x.d;
  list.sort((a,b)=>rank[a.kind]-rank[b.kind]||(a.d<0||a.kind==='hidden'?drop(a)-drop(b):b.d-a.d)||(a.topic<b.topic?-1:1));
  const sum=i=>r2(rows.reduce((s,r)=>s+(r.cy&&r.cm&&mi(r.cy,r.cm)===i?r.exec:0),0));
  return{list,prev:sum(prev),cur:sum(cur),of:all.length,missing:[...syms[prev]].filter(s=>!syms[cur].has(s)),added:[...syms[cur]].filter(s=>!syms[prev].has(s))}}

const NAME={gone:'נעלם',down:'ירד',hidden:'ירד, ומכוסה בהפרשים',new:'חדש',up:'עלה'};
function mount({el,H,rows}){
  const {esc,ils,num}=H,$=s=>el.querySelector(s),lab=m=>`${m.m}/${m.y}`;
  el.innerHTML=`<h2>השוואה לחודש הקודם</h2><p class="note">בודקים אם נושא ירד או נעלם לעומת החודש הקודם. טוענים למעלה את הקבצים של שני החודשים יחד. ההשוואה היא לפי חודש החישוב.</p>
   <div class="fl"><label class="f">חודש<select id="mcm"></select></label><label class="f">להציג<select id="mck"><option value="drop">ירידות ונושאים שנעלמו</option><option value="all">כל השינויים</option></select></label><label class="f">רק שינוי מעל (₪)<input id="mcn" type="number" min="0" step="1" inputmode="numeric" value="0"></label></div><div id="mco" role="status"></div>`;
  let cur=null,known='';
  /* one short sentence for each topic, only from the numbers in the files */
  const why=(x,of)=>{const L=[];
    if(x.kind==='hidden')L.push(`התשלום עבור החודש עצמו ירד ב-${ils(-x.own)}, ותוספת של ${ils(x.back)} עבור חודשים קודמים כיסתה את הירידה.`);
    else if(x.own!=null&&Math.abs(x.back)>1)L.push(Math.abs(x.own)<=1?'כל השינוי הוא בהפרשים עבור חודשים קודמים. התשלום עבור החודש עצמו לא השתנה.':`מתוך השינוי, ${ils(x.back)} הם הפרשים עבור חודשים קודמים.`);
    if(x.kind==='gone'&&of>2)L.push(`הנושא שולם ב-${x.seen} מתוך ${of} החודשים שנטענו.`);
    return L.join(' ')};
  const show=()=>{const M=months(rows()),o=$('#mco'),at=M.findIndex(m=>m.i===cur),c=M[at],p=M[at-1];
    if(!M.length){o.innerHTML=rows().length?'<p class="note">בקובץ אין עמודה של חודש חישוב, ולכן אי אפשר להשוות בין חודשים.</p>':'';return}
    if(!p){o.innerHTML=`<p class="note">${M.length===1?`נטען רק חודש אחד, ${lab(c)}. בחרו למעלה את הקבצים של שני החודשים יחד.`:`${lab(c)} הוא החודש הראשון שנטען, ואין לפניו חודש להשוואה.`}</p>`;return}
    const R=compare(rows(),c.i,p.i),min=Math.max(0,num($('#mcn').value)),all=$('#mck').value==='all',many=new Set(rows().map(r=>bare(r.sym))).size>1;
    const size=x=>Math.abs(x.kind==='hidden'?x.own:x.d),L=R.list.filter(x=>size(x)>min&&(all||x.kind==='gone'||x.kind==='down'||x.kind==='hidden')),N=[];
    if(c.i-p.i>1)N.push(`הקובץ של החודש שלפני ${lab(c)} לא נטען. ההשוואה היא ל-${lab(p)}, החודש הקרוב שנטען.`);
    R.missing.forEach(s=>N.push(`למוטב ${s||'ללא סמל'} אין שורות ב-${lab(c)}. ייתכן שהקובץ שלו לא נטען.`));
    R.added.forEach(s=>N.push(`למוטב ${s||'ללא סמל'} אין שורות ב-${lab(p)}, ולכן כל הנושאים שלו מופיעים כחדשים.`));
    const n=k=>R.list.filter(x=>x.kind===k).length,d=r2(R.cur-R.prev);
    o.innerHTML=`<p>${lab(p)}: ${ils(R.prev)}. ${lab(c)}: ${ils(R.cur)}. ${Math.abs(d)<=1?'אין הפרש בסך הכול':`${d<0?'ירידה':'עלייה'} של ${ils(Math.abs(d))}`}. נושאים שנעלמו: ${n('gone')}, ירדו: ${n('down')+n('hidden')}, חדשים: ${n('new')}, עלו: ${n('up')}.</p>`
      +(N.length?`<ul class="vlist">${N.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'')
      +(L.length?`<div class="scroll"><table><thead><tr>${many?'<th>מוטב</th>':''}<th>נושא</th><th>מצב</th><th class="n">${lab(p)}</th><th class="n">${lab(c)}</th><th class="n">שינוי</th><th>הסבר</th></tr></thead><tbody>${L.map(x=>`<tr class="${x.kind==='gone'||x.kind==='hidden'||x.kind==='down'&&(x.own==null||x.own<-1)?'ch':''}">${many?`<td>${esc(x.sym)}</td>`:''}<td>${esc(x.topic)}</td><td>${NAME[x.kind]}</td><td class="n">${ils(x.prev)}</td><td class="n">${ils(x.cur)}</td><td class="n">${ils(x.d)}</td><td>${esc(why(x,R.of))}</td></tr>`).join('')}</tbody></table></div><p class="note">בצהוב: נושא שנעלם, או שהתשלום עבור החודש עצמו ירד. יש נושאים שמשולמים רק בחלק מהחודשים, ולכן ירידה היא נקודה לבדיקה ולא בהכרח טעות.</p>`:`<p class="note">אין ${all?'שינויים':'ירידות'} מעל הסכום שנבחר.</p>`)};
  $('#mcm').onchange=e=>{cur=+e.target.value;show()};$('#mck').onchange=show;$('#mcn').oninput=show;
  return{refresh(){const M=months(rows()),k=M.map(m=>m.i).join();if(k!==known||!M.some(m=>m.i===cur)){known=k;cur=M.length?M[M.length-1].i:null}
    $('#mcm').innerHTML=M.slice().reverse().map(m=>`<option value="${m.i}"${m.i===cur?' selected':''}>${lab(m)}</option>`).join('');show()}}}
window.MitarMonths={months,compare,mount};
})();
