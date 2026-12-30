/* split.js: one expense that several institutions share (fuel, a supplier, a phone bill), divided by percent or by a number
   such as pupils. A section in the percent and VAT screen. The parts always add up to the whole amount, to the agora.
   Nothing is saved: the names stay in the page. */
(function(){
"use strict";
/* total in shekels, w: the share of each one. The agorot that are left go to the largest remainders */
function split(total,w){const s=w.reduce((a,b)=>a+b,0),T=Math.round(total*100);if(!(s>0))return w.map(()=>0);
  const x=w.map(v=>T*v/s),f=x.map(v=>Math.floor(v+1e-7));let left=T-f.reduce((a,b)=>a+b,0);
  x.map((v,i)=>[v-f[i],i]).filter(([,i])=>w[i]>0).sort((a,b)=>b[0]-a[0]||a[1]-b[1]).forEach(([,i])=>{if(left>0){f[i]++;left--}});
  return f.map(v=>v/100)}

function mount(b,H){
  const {esc,num,nf,ils,toast}=H,st={by:'pct',L:[{n:'',w:''},{n:'',w:''}]};
  const draw=()=>{b.innerHTML=`<div class="calc"><div class="panel"><h2>חלוקת הוצאה בין מוסדות</h2><div class="fl"><label class="f">סכום לחלוקה (₪)<input data-x="total" inputmode="decimal" value="${esc(st.total||'')}"></label><label class="f">החלוקה לפי<select data-x="by"><option value="pct" ${st.by==='pct'?'selected':''}>אחוז לכל מוסד</option><option value="num" ${st.by==='num'?'selected':''}>מספר, למשל תלמידים</option></select></label></div>
     <div class="scroll sec"><table class="rt"><thead><tr><th>מוסד</th><th class="n">${st.by==='pct'?'אחוז':'מספר'}</th>${st.by==='num'?'<th class="n">חלק</th>':''}<th class="n">סכום</th><th><span class="vh">הסרה</span></th></tr></thead><tbody>${st.L.map((x,i)=>`<tr><td><input data-n="${i}" style="width:7.5em" value="${esc(x.n)}" aria-label="שם המוסד, שורה ${i+1}"></td><td class="n"><input data-w="${i}" inputmode="decimal" style="width:4.5em" value="${esc(x.w)}" aria-label="${st.by==='pct'?'אחוז':'מספר'}, שורה ${i+1}"></td>${st.by==='num'?`<td class="n" data-p="${i}"></td>`:''}<td class="n" data-s="${i}"></td><td><button class="btn g" type="button" data-d="${i}" aria-label="הסרה, שורה ${i+1}">הסרה</button></td></tr>`).join('')}</tbody></table></div>
     <div class="row"><button class="btn g" type="button" data-x="add">הוספת מוסד</button></div><p class="note">החלוקה לא נשמרת בתיק, גם לא עם חישוב המע״מ. כדי לשמור אותה מורידים את הטבלה.</p></div>
    <div class="res"><div class="lab">סה״כ שחולק</div><div class="big" data-x="sum">—</div><p data-x="msg" role="status"></p><div class="row"><button class="btn l" type="button" data-x="csv">הורדת הטבלה</button></div></div></div>`;
    const q=k=>b.querySelector(`[data-x="${k}"]`);let R=null;
    const calc=()=>{const W=st.L.map(x=>Math.max(0,num(x.w))),s=W.reduce((a,c)=>a+c,0),T=num(st.total),bad=st.by==='pct'&&Math.abs(s-100)>1e-6;
      R=T>0&&s>0&&!bad?split(T,W):null;st.L.forEach((x,i)=>{const p=b.querySelector(`[data-p="${i}"]`);if(p)p.textContent=R?nf.format(Math.round(W[i]/s*10000)/100)+'%':'—';b.querySelector(`[data-s="${i}"]`).textContent=R?ils(R[i]):'—'});
      q('sum').textContent=R?ils(T):'—';q('msg').textContent=bad&&s>0?`סך האחוזים הוא ${nf.format(Math.round(s*100)/100)}%, וצריך 100%.`:''};
    b.querySelectorAll('[data-n]').forEach(i=>i.oninput=()=>{st.L[+i.dataset.n].n=i.value});
    b.querySelectorAll('[data-w]').forEach(i=>i.oninput=()=>{st.L[+i.dataset.w].w=i.value;calc()});
    b.querySelectorAll('[data-d]').forEach(i=>i.onclick=()=>{st.L.splice(+i.dataset.d,1);if(!st.L.length)st.L.push({n:'',w:''});draw()});
    q('total').oninput=e=>{st.total=e.target.value;calc()};q('by').onchange=e=>{st.by=e.target.value;draw();q('by')?.focus()};
    q('add').onclick=()=>{st.L.push({n:'',w:''});draw();b.querySelector(`[data-n="${st.L.length-1}"]`).focus()};
    q('csv').onclick=()=>{if(!R)return toast('אין עדיין נתונים');MosditExport.file({what:'חלוקת הוצאה בין מוסדות',count:st.L.length,name:'חלוקת הוצאה בין מוסדות.csv',table:[['מוסד',st.by==='pct'?'אחוז':'מספר','סכום'],...st.L.map((x,i)=>[x.n,num(x.w),Math.round(R[i]*100)/100]),['סה"כ','',Math.round(num(st.total)*100)/100]]})};
    calc()};
  draw()}
window.MosditSplit={split,mount};
})();
