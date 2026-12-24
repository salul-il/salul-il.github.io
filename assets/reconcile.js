/* reconcile.js: a section of the Mitar screen. Compares the year's Mitar payments with the Ministry's annual
   certificate (form 857), with the Ministry income in a trial balance, and with the deposits in the bank.
   Everything is read in the browser and nothing is kept. It shows gaps and facts that explain them, and changes nothing. */
(function(){
"use strict";
const r2=n=>Math.round(n*100)/100,bare=s=>String(s||'').replace(/^0+/,''),MOE=['inc_moe','inc_services'];
/* the certificate is one page of "label, value" lines; an amount that is not found is an error, never 0 */
function parse857(lines){
  const t=lines.map(l=>l.items.map(i=>i.s).join(' ')).join('\n'),get=re=>{const m=re.exec(t);return m?m[1]:''};
  const amount=get(/תשלומים שבוצעו\D*?(-?[\d,]+\.\d\d)/),year=+get(/שנת מס\D*(\d{4})/);
  if(!/אישור על תשלום/.test(t)||!amount||!year)return null;
  return{year,amount:Number(amount.replace(/,/g,'')),supplier:get(/מספר ספק בחשב הכללי\D*?(\d+)/),type:get(/סוג תשלום\D*?(\d+)/)}}
async function read857(file){const R=window.MosditReaders,buf=await R.bytes(file);if(R.kind(buf)!=='pdf')throw R.fail('type','אישור 857 צריך להיות קובץ PDF.');
  const lines=await R.pdfLines(buf),d=parse857(lines);if(d)return d;
  throw R.fail('layout',!lines.length?'הקובץ סרוק. הורידו את אישור 857 המקורי.':'לא נמצאו בקובץ שנת המס והסכום של אישור 857. בדקו שזה האישור המקורי.')}

/* facts that explain a gap between the certificate (paid in the year) and Mitar (calculated in the year) */
function why857(total,byMonth,y,ils){
  const g=r2(total-Object.keys(byMonth).filter(k=>k.startsWith(y+'|')).reduce((s,k)=>s+byMonth[k],0)),dec=byMonth[y+'|12'],was=byMonth[(y-1)+'|12'],eq=(a,b)=>a!=null&&b!=null&&Math.abs(a-b)<=1;
  if(Math.abs(g)<=1)return '';
  if(dec&&eq(g,-dec))return `ההפרש שווה לחישוב של דצמבר ${y}. כנראה הוא שולם בינואר, ולכן לא נכלל באישור.`;
  if(dec!=null&&was!=null&&eq(g,was-dec))return `ההפרש מוסבר במועדי התשלום: דצמבר ${y-1} שולם בתוך ${y}, ודצמבר ${y} שולם אחרי סוף השנה.`;
  if(was&&eq(g,was))return `ההפרש שווה לחישוב של דצמבר ${y-1}. כנראה הוא שולם בתוך ${y}.`;
  const m=Object.keys(byMonth).filter(k=>k.startsWith(y+'|')&&eq(g,-byMonth[k]))[0];
  return m?`ההפרש שווה לסכום של חודש ${m.split('|')[1]}. בדקו אם הוא שולם.`:''}

function mount({el,H,rows,changed}){
  const {esc,ils,findCol,readBook,toast}=H,$=s=>el.querySelector(s);
  el.innerHTML=`<h2>התאמה לאישור 857, למאזן ולבנק</h2><p class="note">קודם טוענים למעלה את קובצי מיתר של כל חודשי השנה, כולם יחד. אחר כך בוחרים כאן את הקבצים להשוואה, אחד או יותר. הקבצים נקראים בדפדפן בלבד ולא נשמרים.</p>
   <div class="fl"><label class="f">אישור 857 (PDF)<input id="r8" type="file" accept=".pdf" multiple></label><label class="f">מאזן בוחן (PDF, אקסל או CSV)<input id="rt" type="file" accept=".pdf,.xlsx,.xls,.csv"></label><label class="f">תנועות בנק (אקסל או CSV)<input id="rb" type="file" accept=".xlsx,.xls,.csv"></label></div>
   <div class="fl" style="margin-top:14px"><label class="f">שנה<select id="ry"></select></label><label class="f">מוטב<select id="rs"></select></label></div><p id="rst" role="status"></p><div id="rout"></div>`;
  const st={f857:[],tb:null,book:null,pick:null,year:'',sym:'',load:{}},say=t=>{$('#rst').textContent=t};
  const mine=()=>rows().filter(r=>r.cy&&(!st.sym||bare(r.sym)===st.sym));
  const table=(h,b)=>`<div class="scroll"><table><thead><tr>${h.map((x,i)=>`<th${i&&x[1]?' class="n"':''}>${x[0]}</th>`).join('')}</tr></thead><tbody>${b.join('')}</tbody></table></div>`;
  const list=a=>a.length?`<ul class="vlist">${a.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'';
  const dmy=d=>d.split('-').reverse().join('/');
  const fill=()=>{
    const R=rows().filter(r=>r.cy),ys=[...new Set([...R.map(r=>r.cy),...st.f857.map(f=>f.year),st.tb&&st.tb.year,...(st.book?Object.keys(st.book.years).map(Number):[])])].filter(Boolean).sort((a,b)=>a-b),syms=[...new Set(R.map(r=>bare(r.sym)))].filter(Boolean);
    if(!ys.includes(st.year)){const n=y=>new Set(R.filter(r=>r.cy===y).map(r=>r.cm)).size;st.year=ys.slice().sort((a,b)=>n(b)-n(a)||b-a)[0]||''}
    if(!syms.includes(st.sym))st.sym='';
    $('#ry').innerHTML=ys.map(y=>`<option${y===st.year?' selected':''}>${y}</option>`).join('');
    $('#rs').innerHTML='<option value="">כל המוטבים בקבצים</option>'+syms.map(s=>`<option${s===st.sym?' selected':''}>${esc(s)}</option>`).join('');show();if(changed)changed()};
  const show=()=>{
    const y=st.year,R=mine(),by={};R.forEach(r=>{const k=r.cy+'|'+r.cm;by[k]=r2((by[k]||0)+r.exec)});
    if(!st.f857.length&&!st.tb&&!st.book){$('#rout').innerHTML='';return}
    const ms=Object.keys(by).filter(k=>k.startsWith(y+'|')).map(k=>+k.split('|')[1]),has=ms.length>0,total=r2(ms.reduce((s,m)=>s+by[y+'|'+m],0)),miss=Array.from({length:12},(_,i)=>i+1).filter(m=>!ms.includes(m));
    const notes=[],L=[];let bank='';
    if(!has)notes.push(`אין קובצי מיתר עם חישוב בשנת ${y}. בלעדיהם מוצגים רק הסכומים של הקבצים האחרים.`);
    else if(miss.length)notes.push(`חסרים קובצי מיתר לחודשים: ${miss.join(', ')}. בלי כל החודשים ההשוואה חלקית.`);
    const line=(n,v,src)=>L.push(`<tr class="${has&&v!=null&&Math.abs(v-total)>1?'ch':''}"><td>${n}</td><td class="n">${v==null?'—':ils(v)}</td><td class="n">${has&&v!=null?ils(r2(v-total)):'—'}</td><td>${esc(src)}</td></tr>`);
    if(has)L.push(`<tr><td>מיתר, ביצוע לפי חודש חישוב</td><td class="n">${ils(total)}</td><td class="n">—</td><td>${ms.length} חודשים</td></tr>`);
    if(st.f857.length){const F=st.f857.filter(f=>f.year===y&&(!st.sym||bare(f.supplier)===st.sym)),v=F.length?r2(F.reduce((s,f)=>s+f.amount,0)):null;
      line('אישור 857',v,F.length?`${F.length===1?'אישור אחד':F.length+' אישורים'}, תשלומים שבוצעו בשנה`:'אין אישור לשנה ולמוטב שנבחרו');
      if(v!=null&&has){const w=why857(v,by,y,ils);if(w)notes.push(w);
        const s=new Set(R.filter(r=>r.cy===y).map(r=>bare(r.sym))),o=F.filter(f=>f.supplier&&!s.has(bare(f.supplier)));if(o.length)notes.push(`מספר הספק באישור (${o.map(f=>f.supplier).join(', ')}) לא מופיע כמוטב בקובצי מיתר. ייתכן שהאישור שייך לגוף אחר.`)}}
    if(st.tb){const d=st.tb,ok=d.year===y||!d.year,A=d.accounts.filter(a=>MOE.includes(a.k)),v=r2(-A.reduce((s,a)=>s+a.net,0));
      line('מאזן בוחן, הכנסות ממשרד החינוך',ok&&A.length?v:null,!ok?`המאזן הוא של שנת ${d.year}`:A.length?A.map(a=>a.name).join(', '):'לא זוהה חשבון הכנסות ממשרד החינוך');
      if(ok){if(!d.year)notes.push('שנת הדוח לא מופיעה במאזן הבוחן. בדקו שזו השנה הנכונה.');
        const un=d.accounts.filter(a=>a.sec==='inc'&&!a.k);if(un.length)notes.push(`במאזן יש חשבונות הכנסה שלא זוהו, ואולי חלקם ממשרד החינוך: ${un.map(a=>`${a.name} (${ils(-a.net)})`).join(', ')}.`);
        const g=d.accounts.filter(a=>a.k==='grants');if(g.length)notes.push(`במאזן רשומות הכנסות לקבל בסך ${ils(r2(g.reduce((s,a)=>s+a.net,0)))}. הן נכללות בהכנסות השנה, אבל לא שולמו בה, ולכן יכולות להסביר הפרש.`);
        d.confirm.forEach(c=>notes.push('לבדוק במאזן: '+c+'.'))}}
    if(st.book){const C=st.book.rows.filter(r=>r.net>0),on=C.filter(r=>st.pick.has(r.text)),inY=r2(on.filter(r=>+r.date.slice(0,4)===y).reduce((s,r)=>s+r.net,0));
      line('בנק, הפקדות של משרד החינוך',st.pick.size?inY:null,st.pick.size?(n=>n===1?'הפקדה אחת בשנה':n+' הפקדות בשנה')(on.filter(r=>+r.date.slice(0,4)===y).length):'סמנו למטה אילו הפקדות הן של המשרד');
      const due=Object.keys(by).map(k=>{const [a,b]=k.split('|').map(Number);return{y:a,m:b,total:by[k]}}),M=window.BankBook.match(due,on),mm=M.months.filter(d=>d.y===y),rest=M.rest.filter(r=>+r.date.slice(0,4)===y);
      const names=Object.create(null);C.forEach(r=>{names[r.text]=(names[r.text]||0)+r.net});
      bank=`<h3>הפקדות לפי חודש</h3>`+(mm.length&&st.pick.size?table([['חודש חישוב'],['לפי מיתר',1],['בבנק',1],['הפרש',1],['הפקדות']],mm.map(d=>{const s=r2(d.hits.reduce((q,r)=>q+r.net,0));
          return `<tr class="${d.ok||d.total<=0?'':'ch'}"><td>${d.m}/${d.y}</td><td class="n">${ils(d.total)}</td><td class="n">${d.hits.length?ils(s):'—'}</td><td class="n">${d.ok?ils(0):d.total<=0?'—':ils(r2(s-d.total))}</td><td>${d.total<=0?'לא צפויה הפקדה':d.hits.length?d.hits.map(r=>`${dmy(r.date)}: ${ils(r.net)}`).join('<br>'):'לא נמצאה הפקדה'}</td></tr>`})):'')
        +(mm.length&&rest.length?`<p class="note">הפקדות של המשרד שלא שויכו לאף חודש: ${rest.map(r=>`${dmy(r.date)} ${ils(r.net)}`).join(', ')}.</p>`:'')
        +`<p class="note">שורה בצהוב: לא נמצאה הפקדה בסכום זהה, ומוצגות ההפקדות מהמועד שבו משלמים בדרך כלל, מה-20 בחודש ועד ה-19 בחודש שאחריו.</p><details><summary>אילו הפקדות הן של משרד החינוך (${st.pick.size})</summary>${Object.keys(names).sort((a,b)=>names[b]-names[a]).map((n,i)=>`<label class="ok"><input type="checkbox" data-rp="${i}"${st.pick.has(n)?' checked':''}> ${esc(n||'ללא תיאור')} · ${ils(r2(names[n]))}</label>`).join('')}</details>`;
      st.names=Object.keys(names).sort((a,b)=>names[b]-names[a]);st.book.warn.forEach(w=>notes.push('בנק: '+w))}
    const op=$('#rout details')&&$('#rout details').open;
    $('#rout').innerHTML=table([['מקור'],['סכום',1],['הפרש ממיתר',1],['פירוט']],L)+list(notes)+bank;if(op&&$('#rout details'))$('#rout details').open=true};
  /* one loader for each input; a newer choice wins over a slow older one */
  const input=(id,fn)=>{$(id).onchange=async e=>{const fs=[...e.target.files],n=st.load[id]=(st.load[id]||0)+1;e.target.value='';if(!fs.length)return;say('קורא את הקובץ…');
    try{const r=await fn(fs);if(st.load[id]!==n||!el.isConnected)return;r.set();say(r.msg);fill()}catch(er){if(st.load[id]===n&&el.isConnected)say(er&&er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.')}}};
  input('#r8',async fs=>{const L=[],bad=[];for(const f of fs){try{const d=await read857(f);if(!L.some(x=>x.year===d.year&&x.supplier===d.supplier&&x.type===d.type&&x.amount===d.amount))L.push(d)}catch(e){bad.push(`${f.name}: ${e&&e.user||'לא נקרא'}`)}}
    return{set:()=>{st.f857=L;if(L.length===1)st.year=L[0].year},msg:(L.length?`נקראו אישורים לשנים: ${[...new Set(L.map(d=>d.year))].join(', ')}.`:'')+(bad.length?' '+bad.join(' '):'')}});
  input('#rt',async fs=>{const d=await window.TrialBalance.read(fs[0],{readBook,findCol,progress:(i,n)=>say(`הקובץ סרוק. קורא עמוד ${i} מתוך ${n}…`)});return{set:()=>{st.tb=d},msg:`נקלט מאזן בוחן עם ${d.accounts.length} חשבונות.`}});
  input('#rb',async fs=>{const b=await window.BankBook.read(fs[0],H);return{set:()=>{st.book=b;st.pick=new Set(b.rows.filter(r=>r.net>0&&/חינוך/.test(r.text+' '+r.cat)).map(r=>r.text))},msg:`נקלטו ${b.rows.length} תנועות בנק.`}});
  $('#ry').onchange=e=>{st.year=+e.target.value;show()};$('#rs').onchange=e=>{st.sym=e.target.value;show()};
  $('#rout').addEventListener('change',e=>{const i=e.target.dataset.rp;if(i==null)return;const n=st.names[+i];e.target.checked?st.pick.add(n):st.pick.delete(n);show()});
  return{refresh:fill,files:()=>({tb:st.tb,book:st.book})}}
window.MitarReconcile={mount,parse857,why857};
})();
