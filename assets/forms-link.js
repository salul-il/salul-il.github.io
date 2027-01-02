/* forms-link.js: "חיבור טפסים": the reports that came from a form into a spreadsheet of Google, and what was paid for them.
   The spreadsheet is the source. It is read through the server (supabase/functions/forms-link) each time the screen opens,
   stays in the memory of the page only, and is sent nowhere else. The choice of a month here changes nothing in the spreadsheet.
   The payments, the additions and the holiday percent of a month may be changed here, and are written straight into it.
   Who may open it is decided in the database (supabase/forms-link.sql), and the menu asks there through shared.js.

   The rules are those of the spreadsheet, and no rate is written here: the amount of a report is the one in its row.
   due = the reports + the holiday percent of the month + the additions. A month that begins with חוהמ counts minutes, and
   only the additions are paid in it. The sums are compared with the tab סיכום, and a difference is shown. */
(function(){
"use strict";
const HOL='חוהמ',NOTES=[200,100,50,20],DAY0=Date.UTC(1899,11,30);
const txt=v=>String(v??'').trim(),n=v=>typeof v==='number'&&isFinite(v)?v:0,r2=v=>Math.round((v+Number.EPSILON*Math.sign(v))*100)/100;
const sum=(l,f)=>r2(l.reduce((s,x)=>s+f(x),0)),by=(a,b)=>a.localeCompare(b,'he',{numeric:true});
/* a date of the spreadsheet: days since 30.12.1899, or its text as dd/mm/yyyy */
const stamp=v=>{if(typeof v==='number')return DAY0+Math.round(v*86400)*1000;const m=/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:\D+(\d{1,2}):(\d\d))?/.exec(txt(v));return m?Date.UTC(+m[3],m[2]-1,+m[1],+m[4]||0,+m[5]||0):NaN};
const pad=x=>String(x).padStart(2,'0'),day=v=>{const t=stamp(v);if(isNaN(t))return txt(v);const d=new Date(t);return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth()+1)}/${d.getUTCFullYear()}`};
const time=v=>{const t=stamp(v);if(isNaN(t))return txt(v);const d=new Date(t);return `${day(v)} בשעה ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`};
const iso=v=>{const t=stamp(v);return isNaN(t)?'':new Date(t).toISOString().slice(0,10)};
/* how many notes of each kind make the amount: a 50 only when the tens are odd, and the rest from the biggest down */
function bills(a){if(!(a>0))return [0,0,0,0];const f=a>=50&&Math.floor(a/10)%2?1:0,b=a-50*f;return [Math.floor(b/200),Math.floor(b%200/100),f,Math.floor(b%100/20)]}

/* one month, worked out from the rows. d: what the server answered */
function month(d,name){
  const m=d.months.find(x=>x.name===name)||{name,holiday:0},min=name.startsWith(HOL),R=d.reports.filter(r=>r.month===name),pct=min?0:n(m.holiday);
  const P=d.pay.filter(x=>txt(x.cells[0])===name),X=d.extra.filter(x=>txt(x.cells[0])===name);
  /* the occasions of the month, one column each: by the number in front of the name, or by the day of the first report */
  const first=new Map();R.forEach(r=>{const t=stamp(r.at),o=first.get(r.day);if(o===undefined||t<o)first.set(r.day,t)});
  const no=s=>+(/^\d+/.exec(s)||[NaN])[0],days=[...first.keys()],num=days.every(x=>!isNaN(no(x)));
  days.sort((a,b)=>(num?no(a)-no(b):(first.get(a)||0)-(first.get(b)||0))||by(a,b));
  const who=new Map(),at=w=>{if(!who.has(w))who.set(w,{who:w,n:0,day:{},base:0,min:0,extra:0,paid:0});return who.get(w)};
  R.forEach(r=>{const p=at(r.who);p.n++;p.day[r.day]=(p.day[r.day]||0)+(min?n(r.min):n(r.sum));p.base+=n(r.sum);p.min+=n(r.min)});
  X.forEach(x=>{at(txt(x.cells[1])).extra+=n(x.cells[2])});P.forEach(x=>{at(txt(x.cells[2])).paid+=n(x.cells[3])});
  const people=[...who.values()].sort((a,b)=>by(a.who,b.who));
  people.forEach(p=>{p.hol=r2(p.base*pct);p.due=r2(min?p.extra:p.base+p.base*pct+p.extra);p.left=r2(p.due-p.paid);p.bills=bills(p.due)});
  const all={n:R.length,people:people.filter(p=>p.n).length,min:sum(people,p=>p.min),base:sum(people,p=>p.base),hol:sum(people,p=>p.base*pct),extra:sum(people,p=>p.extra),due:sum(people,p=>p.due),paid:sum(people,p=>p.paid),left:sum(people,p=>p.left),
    day:Object.fromEntries(days.map(k=>[k,sum(people,p=>p.day[k]||0)])),bills:NOTES.map((_,i)=>people.reduce((s,p)=>s+p.bills[i],0))};
  /* against the tab סיכום */
  const s=m.sheet,bad=s?[['דיווחים',all.n,s.reports],['אברכים',all.people,s.people],['דקות',all.min,s.minutes],['תוספת חג',all.hol,s.holiday],['תוספות',all.extra,s.extra],['לתשלום',all.due,s.due],['שולם',all.paid,s.paid],['יתרה',all.left,s.left]].filter(([,a,b])=>Math.abs(a-n(b))>.011).map(x=>x[0]):[];
  return {name,min,pct,row:m.row,holiday:m.holiday,days,people,all,pay:P,extra:X,bad,norate:min?0:R.filter(r=>!n(r.sum)).length}}
/* the month of the last report */
const latest=d=>{let t=-Infinity,k='';d.reports.forEach(r=>{const x=stamp(r.at);if(x>t&&d.months.some(m=>m.name===r.month)){t=x;k=r.month}});return k||(d.months[0]||{}).name||''};
/* only months with something in them */
const used=d=>d.months.map(m=>month(d,m.name)).filter(m=>m.all.n||m.pay.length||m.extra.length);

/* ---------- the page for printing: a real PDF, A4 upright, that opens in a tab of its own ---------- */
/* Each page is drawn with the browser's own Hebrew and goes into the PDF as a picture. Amounts in ₪, and minutes in חוהמ */
const W=595,Hh=842,Z=3,EDGE=26;
function sheetOf(m){
  const rows=m.people.filter(p=>p.n||p.extra),hol=!m.min&&m.all.hol!==0,ex=rows.some(p=>p.extra),cash=v=>v?money(v):'';
  const val=m.min?v=>v?mins(v):'':cash,cols=[['אברך',p=>p.who,()=>'סה״כ']];
  m.days.forEach(k=>cols.push([k,p=>val(p.day[k]),()=>val(m.all.day[k])]));
  if(m.min)cols.push(['סה״כ זמן',p=>val(p.min),()=>mins(m.all.min)]);
  if(hol)cols.push(['תוספת חג',p=>cash(p.hol),()=>cash(m.all.hol)]);
  if(ex&&!m.min)cols.push(['תוספות',p=>cash(p.extra),()=>cash(m.all.extra)]);
  if(!m.min||ex)cols.push(['לתשלום',p=>money(p.due),()=>money(m.all.due)]);
  return {head:cols.map(c=>c[0]),rows:rows.map(p=>cols.map(c=>c[1](p))),foot:cols.map(c=>c[2]())}}
async function draw(title,t,small){
  await Promise.all([400,700].map(w=>document.fonts.load(`${w} 12px Assistant`,'אבג ₪ 123')));
  const g=document.createElement('canvas').getContext('2d'),font=(s,b)=>`${b?700:400} ${s}px Assistant, Arial, sans-serif`,room=W-2*EDGE,pad=4;
  const w=(s,f)=>{g.font=f;return g.measureText(s).width};
  /* the biggest letters with which the columns fit. A long heading takes up to four lines */
  const wrap=(s,f,max)=>{const out=[];for(const x of s.split(/\s+/)){const l=out.length-1;if(l>=0&&w(out[l]+' '+x,f)<=max)out[l]+=' '+x;else out.push(x)}return out};
  let s=12,wide;for(;;s-=.25){const b=font(s,1),f=font(s,0);
    wide=t.head.map((h,i)=>Math.max(...t.rows.map(r=>w(r[i],f)),w(t.foot[i],b),...h.split(/\s+/).map(x=>w(x,b)))+2*pad);
    if(wide.reduce((a,x)=>a+x,0)<=room||s<=5)break}
  const need=wide.reduce((a,x)=>a+x,0),k=need>room?room/need:1,more=Math.max(0,room-need)/wide.length;wide=wide.map(x=>x*k+more);
  const heads=t.head.map((h,i)=>wrap(h,font(s,1),wide[i]-2*pad)),high=s*1.62,top=Math.max(...heads.map(x=>x.length))*s*1.25+8,start=EDGE+40,end=Hh-EDGE-16;
  /* the sum stays on the page of the last row */
  const per=Math.max(2,Math.floor((end-start-top)/high)-1),parts=[];for(let i=0;i<t.rows.length||!i;i+=per)parts.push(t.rows.slice(i,i+per));
  return parts.map((rows,no)=>{
    const c=document.createElement('canvas');c.width=W*Z;c.height=Hh*Z;const x=c.getContext('2d');x.scale(Z,Z);x.fillStyle='#fff';x.fillRect(0,0,W,Hh);x.direction='rtl';x.textBaseline='middle';
    const put=(v,px,py,f,al='center',max)=>{x.font=f;x.fillStyle='#000';x.textAlign=al;x.fillText(v,px,py,max)};
    put(title,W/2,EDGE+14,font(17,1),'center',room);
    const last=no===parts.length-1,H1=top+(rows.length+(last?1:0))*high;let y=start;
    x.fillStyle='#e8eef7';x.fillRect(EDGE,y,room,top);if(last)x.fillRect(EDGE,y+H1-high,room,high);
    const mid=i=>W-EDGE-wide.slice(0,i).reduce((a,v)=>a+v,0)-wide[i]/2;
    const cell=(v,i,cy,f)=>i?put(v,mid(i),cy,f,'center',wide[i]-pad):put(v,W-EDGE-pad,cy,f,'right',wide[0]-2*pad);
    heads.forEach((l,i)=>l.forEach((v,j)=>cell(v,i,y+top/2+(j-(l.length-1)/2)*s*1.25,font(s,1))));y+=top;
    rows.forEach(r=>{r.forEach((v,i)=>cell(v,i,y+high/2,font(s,i===r.length-1?1:0)));y+=high});
    if(last)t.foot.forEach((v,i)=>cell(v,i,y+high/2,font(s,1)));
    x.strokeStyle='#333';x.lineWidth=.6;x.beginPath();
    for(let q=start,i=0;i<=rows.length+(last?2:1);i++){x.moveTo(EDGE,q);x.lineTo(W-EDGE,q);q+=i?high:top}
    for(let q=W-EDGE,i=0;i<=wide.length;q-=wide[i++]||0){x.moveTo(q,start);x.lineTo(q,start+H1)}
    x.stroke();
    put(small+(parts.length>1?` · עמוד ${no+1} מתוך ${parts.length}`:''),W/2,Hh-EDGE-2,font(7.5,0),'center',room);
    return Uint8Array.from(atob(c.toDataURL('image/jpeg',.95).split(',')[1]),q=>q.charCodeAt(0))})}
function pdf(title,pics){
  const out=[],at=[];let len=0;const add=b=>{if(typeof b==='string')b=Uint8Array.from(b,c=>c.charCodeAt(0));out.push(b);len+=b.length},obj=(...b)=>{at.push(len);add(at.length+' 0 obj\n');b.forEach(add);add('\nendobj\n')};
  const hex='FEFF'+[...Array(title.length).keys()].map(i=>title.charCodeAt(i).toString(16).padStart(4,'0')).join('');
  add('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');obj('<</Type/Catalog/Pages 2 0 R/Lang(he)/ViewerPreferences<</DisplayDocTitle true/Direction/R2L>>>>');
  obj(`<</Type/Pages/Count ${pics.length}/Kids[${pics.map((_,i)=>4+i*3+' 0 R').join(' ')}]>>`);obj(`<</Title<${hex}>>>`);
  pics.forEach((b,i)=>{const k=4+i*3,draw=`q ${W} 0 0 ${Hh} 0 0 cm /P Do Q`;
    obj(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${Hh}]/Contents ${k+1} 0 R/Resources<</XObject<</P ${k+2} 0 R>>>>>>`);obj(`<</Length ${draw.length}>>stream\n${draw}\nendstream`);
    obj(`<</Type/XObject/Subtype/Image/Width ${W*Z}/Height ${Hh*Z}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${b.length}>>stream\n`,b,'\nendstream')});
  const x=len;add(`xref\n0 ${at.length+1}\n0000000000 65535 f \n${at.map(a=>String(a).padStart(10,'0')+' 00000 n \n').join('')}trailer<</Size ${at.length+1}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(out,{type:'application/pdf'})}

/* ---------- the screen ---------- */
const nf=new Intl.NumberFormat('he-IL',{maximumFractionDigits:2}),LTR=s=>s.startsWith('-')||s.startsWith('\u200e-')?`\u2066${s.replace(/\u200e/g,'')}\u2069`:s;
const money=v=>LTR(nf.format(r2(v)))+' ₪',mins=v=>LTR(nf.format(v))+' דק\'';
const SAY={'not allowed':'אין לך הרשאה לפעולה הזאת.','not connected':'החיבור לגוגל עוד לא הושלם, או שהמפתח בשרת אינו תקין.','not shared':'הגיליון לא משותף עם חשבון השירות של מוסדית, או שההרשאה שלו היא לצפייה בלבד.','not found':'הגיליון לא נמצא בגוגל.',
  'sheet changed':'מבנה הגיליון השתנה: עמודה או לשונית הוזזה או שונה שמה. כדי לא להציג מספרים שגויים, הנתונים לא נטענו.',locked:'התא נעול לעריכה בגיליון.','sheet full':'נגמרו השורות בלשונית. מוסיפים שורות בגיליון ומנסים שוב.',busy:'גוגל עמוסה כרגע. מנסים שוב בעוד דקה.',
  'changed meanwhile':'השורה השתנתה בגיליון בינתיים, ולכן דבר לא נשמר. הנתונים נטענו מחדש.','not in the list':'החודש או השם אינם ברשימה שבגיליון.','bad request':'הערך לא תקין, ולכן דבר לא נשמר.','daily limit reached':'הגעת למספר השינויים המרבי ליום.'};
/* After any other failure of a change it is not known whether it was written */
const UNSURE='לא התקבל אישור שהשינוי נשמר. הנתונים נטענים מחדש: בדקו אם הוא מופיע לפני שמקלידים שוב.';
let run=0,S={link:'',d:null,tab:'month',mo:'',who:''};
const reset=()=>{run++;S={link:'',d:null,tab:'month',mo:'',who:''}};

function screen(m,t,H){
  const {esc,toast}=H,me=++run,links=MosditShared.links(),alive=()=>me===run&&m.isConnected,$=s=>m.querySelector(s);
  if(!links.length){m.innerHTML=H.topicHead(t)+'<div class="empty">אין גיליון שמחובר לחשבון שלך.</div>';return}
  const L=links.find(x=>x.id===S.link)||links[0];if(S.link!==L.id)S={...S,link:L.id,d:null,mo:'',who:''};
  const opt=(l,v)=>l.map(x=>`<option${x===v?' selected':''}>${esc(x)}</option>`).join('');
  m.innerHTML=H.topicHead(t)+`${links.length>1?`<label class="f">גיליון<select id="fk-l">${links.map(x=>`<option value="${esc(x.id)}"${x===L?' selected':''}>${esc(x.title)}</option>`).join('')}</select></label>`:`<h2>${esc(L.title)}</h2>`}
    <div id="fk-up" role="status"></div><div class="row noprint"><div class="seg" role="group" aria-label="תצוגה">${[['month','חודש'],['who','אברך'],['all','סיכום']].map(([k,x])=>`<button type="button" data-ft="${k}" aria-pressed="${S.tab===k}">${x}</button>`).join('')}</div>
    <button class="btn g" type="button" id="fk-re">טעינה מחדש</button></div><div id="fk"></div>`;
  const box=$('#fk');
  if($('#fk-l'))$('#fk-l').onchange=e=>{const v=e.target.value,go=()=>{S.link=v;S.d=null;S.mo='';S.who='';screen(m,t,H)};if(!MosditDrafts.guard(go,()=>{e.target.value=L.id}))go()};
  m.querySelectorAll('[data-ft]').forEach(b=>b.onclick=()=>{S.tab=b.dataset.ft;m.querySelectorAll('[data-ft]').forEach(x=>x.setAttribute('aria-pressed',x===b));show()});
  $('#fk-re').onclick=()=>{const go=()=>load();if(!MosditDrafts.guard(go))go()};

  async function load(note){
    box.innerHTML='<div class="empty">קורא את הגיליון…</div>';$('#fk-up').innerHTML='';let d;
    try{d=await Backend.formsCall({action:'read',link:L.id})}catch(e){if(!alive())return;S.d=null;box.innerHTML=`<div class="empty">${esc(SAY[e.message]||'הגיליון לא נקרא. בדקו את החיבור לאינטרנט ונסו שוב.')}</div>`;return}
    if(!alive())return;S.d=d;if(!d.months.some(x=>x.name===S.mo))S.mo=latest(d);show();if(note)toast(note)}
  function show(){
    const d=S.d;if(!d||!box.isConnected)return;const u=d.updated;
    $('#fk-up').innerHTML=`<p class="note">${u.at!==''?`עודכן מנדרים פלוס: <b>${esc(time(u.at))}</b>`:'שעת העדכון לא נמצאה בגיליון'}${u.state?` · ${esc(u.state)}`:''}${u.next?` · ${esc(u.next)}`:''} · <a href="https://docs.google.com/spreadsheets/d/${esc(d.sheet)}/edit" target="_blank" rel="noopener noreferrer">פתיחת הגיליון בגוגל</a></p>`;
    ({month:byMonth,who:byWho,all:byAll})[S.tab]()}
  const kpi=l=>`<div class="kpis">${l.map(([a,b])=>`<div><span>${a}</span><b>${b}</b></div>`).join('')}</div>`;
  const table=(head,rows,foot,name)=>`<div class="scroll" tabindex="0" role="region" aria-label="${esc(name)}"><table class="fk"><thead><tr>${head.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>${foot?`<tfoot><tr>${foot.map(c=>`<td>${c}</td>`).join('')}</tr></tfoot>`:''}</table></div>`;
  const cash=v=>v?money(v):'';

  /* ---- a month ---- */
  function byMonth(){
    const d=S.d,x=month(d,S.mo),a=x.all,ex=a.extra!==0||x.people.some(p=>p.extra),cashed=!x.min||ex||a.paid!==0,hol=!x.min&&a.hol!==0,val=x.min?v=>v===undefined?'':mins(v):v=>v===undefined?'':money(v);
    const head=['אברך',...x.days.map(esc),...(x.min?['סה״כ זמן']:[]),...(hol?['תוספת חג']:[]),...(ex?['תוספות ידניות']:[]),...(cashed?['לתשלום','שולם','יתרה']:[]),...(x.min?[]:['זמן לימוד']),...(cashed?NOTES.map(b=>`<span class="vh">שטרות של </span>${b} ₪`):[])];
    const row=(p,name)=>[name,...x.days.map(k=>val(p.day[k])),...(x.min?[mins(p.min)]:[]),...(hol?[cash(p.hol)]:[]),...(ex?[cash(p.extra)]:[]),...(cashed?[`<b>${money(p.due)}</b>`,money(p.paid),p.left?`<b>${money(p.left)}</b>`:money(0)]:[]),...(x.min?[]:[mins(p.min)]),...(cashed?p.bills.map(v=>v||''):[])];
    box.innerHTML=`<div class="row noprint"><label class="f">חודש<select id="fk-m">${opt(d.months.map(y=>y.name),S.mo)}</select></label><button class="btn" type="button" id="fk-pdf"${x.people.some(p=>p.n||p.extra)?'':' disabled'}>דף להדפסה (PDF)</button></div>
      ${x.norate?`<p class="note"><b>שימו לב:</b> ${x.norate===1?'לדיווח אחד':`ל-${x.norate} דיווחים`} בחודש הזה אין סכום בגיליון.</p>`:''}${x.bad.length?`<p class="note"><b>שימו לב:</b> יש הבדל מלשונית סיכום בגיליון: ${esc(x.bad.join(', '))}.</p>`:''}
      ${kpi([...(cashed?[['לתשלום',money(a.due)],['שולם',money(a.paid)],['יתרה',money(a.left)]]:[]),['זמן לימוד',mins(a.min)],['אברכים',nf.format(a.people)]])}
      ${x.people.length?table(head,x.people.map(p=>row(p,`<button class="link" type="button" data-fw="${esc(p.who)}">${esc(p.who)}</button>`)),row({...a},'סה״כ'),'פירוט החודש לפי אברך'):'<div class="empty">אין דיווחים בחודש הזה.</div>'}
      ${x.min||x.row===undefined?'':holiday(x)}${list('pay',x.pay,{month:S.mo})}${list('extra',x.extra,{month:S.mo})}`;
    $('#fk-m').onchange=e=>{const v=e.target.value,go=()=>{S.mo=v;byMonth();$('#fk-m').focus()};if(!MosditDrafts.guard(go,()=>{e.target.value=S.mo}))go()};
    box.querySelectorAll('[data-fw]').forEach(b=>b.onclick=()=>{const go=()=>{S.who=b.dataset.fw;m.querySelector('[data-ft=who]').click()};if(!MosditDrafts.guard(go))go()});
    $('#fk-pdf').onclick=()=>MosditExport.view({what:'דף חודשי מחיבור טפסים',count:x.people.length,name:`${L.title} ${x.name}.pdf`.replace(/[\\/:*?"<>|]/g,' '),make:async line=>{const h=`${L.title} · ${x.name}`;return pdf(h,await draw(h,sheetOf(x),line))}});
    const f=$('#fk-h');if(f)f.onsubmit=e=>{e.preventDefault();const v=amount(f.elements.p.value);if(!(v>=0&&v<=200))return toast('אחוז תוספת החג הוא בין 0 ל-200.');
      send(f,{action:'holiday',month:x.name,row:x.row,was:x.holiday,v:Math.round(v*100)/1e4},'אחוז תוספת החג נשמר בגיליון')};
    wire()}
  const holiday=x=>!S.d.can_write?`<p class="note">תוספת חג: ${nf.format(r2(x.pct*100))}%</p>`:`<form id="fk-h" class="panel sec"><h3>תוספת חג לחודש הזה</h3><div class="row"><label class="f">אחוז מסכום הדיווחים<input name="p" inputmode="decimal" autocomplete="off" value="${r2(x.pct*100)}"></label><button class="btn g" type="submit">שמירת האחוז</button></div></form>`;

  /* ---- one person ---- */
  function byWho(){
    const d=S.d,names=[...new Set([...d.names,...d.pay.map(x=>txt(x.cells[2])),...d.extra.map(x=>txt(x.cells[1]))])].filter(Boolean).sort(by);if(!names.includes(S.who))S.who='';
    const me=used(d).map(x=>({x,p:x.people.find(p=>p.who===S.who)})).filter(y=>y.p),R=d.reports.filter(r=>r.who===S.who).sort((a,b)=>stamp(b.at)-stamp(a.at));
    box.innerHTML=`<div class="row noprint"><label class="f">אברך<select id="fk-w"><option value="">בחירת שם</option>${opt(names,S.who)}</select></label></div>${!S.who?'<div class="empty">בחרו שם כדי לראות את כל הדיווחים והתשלומים.</div>':
      kpi([['לתשלום',money(sum(me,y=>y.p.due))],['שולם',money(sum(me,y=>y.p.paid))],['יתרה',money(sum(me,y=>y.p.left))],['זמן לימוד',mins(sum(me,y=>y.p.min))],['דיווחים',nf.format(R.length)]])+
      `<div class="sec"><h3>לפי חודש</h3>${table(['חודש','זמן לימוד','לתשלום','שולם','יתרה'],me.map(({x,p})=>[esc(x.name),mins(p.min),x.min&&!p.due?'':money(p.due),p.paid?money(p.paid):'',p.left?`<b>${money(p.left)}</b>`:money(0)]),null,'סיכום לפי חודש')}</div>
       <div class="sec"><h3>דיווחים</h3>${R.length?table(['חודש','שבת או חג','תאריך הדיווח','זמן לימוד','סכום'],R.map(r=>[esc(r.month),esc(r.day),esc(day(r.at)),mins(n(r.min)),r.month.startsWith(HOL)?'':money(n(r.sum))]),null,'דיווחים'):'<div class="empty">אין דיווחים.</div>'}</div>`+
      list('pay',d.pay.filter(x=>txt(x.cells[2])===S.who),{who:S.who})+list('extra',d.extra.filter(x=>txt(x.cells[1])===S.who),{who:S.who})}`;
    $('#fk-w').onchange=e=>{const v=e.target.value,go=()=>{S.who=v;byWho();$('#fk-w').focus()};if(!MosditDrafts.guard(go,()=>{e.target.value=S.who}))go()};
    wire()}

  /* ---- all the months ---- */
  function byAll(){
    const l=used(S.d),s=f=>sum(l,x=>f(x.all)),bad=l.filter(x=>x.bad.length),lost=S.d.reports.filter(r=>!S.d.months.some(y=>y.name===r.month)).length;
    box.innerHTML=kpi([['לתשלום',money(s(a=>a.due))],['שולם',money(s(a=>a.paid))],['יתרה',money(s(a=>a.left))],['זמן לימוד',mins(s(a=>a.min))]])+
      table(['חודש','דיווחים','אברכים','זמן לימוד','תוספת חג','תוספת חג ב-₪','תוספות ידניות','לתשלום','שולם','יתרה'],l.map(x=>{const a=x.all;return [`<button class="link" type="button" data-fm="${esc(x.name)}">${esc(x.name)}</button>`,nf.format(a.n),nf.format(a.people),mins(a.min),x.pct?nf.format(r2(x.pct*100))+'%':'',cash(a.hol),cash(a.extra),`<b>${money(a.due)}</b>`,money(a.paid),a.left?`<b>${money(a.left)}</b>`:money(0)]}),
        ['סה״כ',nf.format(s(a=>a.n)),'',mins(s(a=>a.min)),'',cash(s(a=>a.hol)),cash(s(a=>a.extra)),money(s(a=>a.due)),money(s(a=>a.paid)),money(s(a=>a.left))],'סיכום כל החודשים')+
      `<p class="note">${bad.length?`<b>שימו לב:</b> יש הבדל מלשונית סיכום בגיליון: ${bad.map(x=>`${esc(x.name)} (${esc(x.bad.join(', '))})`).join('; ')}.`:'כל הסכומים זהים ללשונית סיכום בגיליון.'}${lost?` <b>${lost===1?'דיווח אחד רשום':lost+' דיווחים רשומים'} בחודש שאינו מופיע בלשונית סיכום, ולכן לא נספרו כאן.</b>`:''}</p>`;
    box.querySelectorAll('[data-fm]').forEach(b=>b.onclick=()=>{S.mo=b.dataset.fm;m.querySelector('[data-ft=month]').click()})}

  /* ---- payments and additions: the rows themselves, and the form that changes them ---- */
  const KIND={pay:{h:'תשלומים',none:'לא נרשמו תשלומים.',add:'הוספת תשלום',one:'התשלום',head:['חודש','תאריך','אברך','סכום','הערה'],cells:c=>[esc(c[0]),esc(day(c[1])),esc(c[2]),money(n(c[3])),esc(c[4])],who:2,sum:3,done:['התשלום נוסף לגיליון','התשלום תוקן בגיליון','התשלום נמחק מהגיליון']},
    extra:{h:'תוספות ידניות',none:'אין תוספות ידניות.',add:'הוספת תוספת',one:'התוספת',head:['חודש','אברך','סכום','סיבה'],cells:c=>[esc(c[0]),esc(c[1]),money(n(c[2])),esc(c[3])],who:1,sum:2,done:['התוספת נוספה לגיליון','התוספת תוקנה בגיליון','התוספת נמחקה מהגיליון']}};
  function list(k,rows,now){const K=KIND[k],w=S.d.can_write,skip=now.month?0:K.who,part=l=>l.filter((_,i)=>i!==skip),name=r=>esc(`${K.one} של ${txt(r.cells[K.who])}, ${money(n(r.cells[K.sum]))}`);
    return `<div class="sec" data-fk="${k}" data-now="${esc(JSON.stringify(now))}"><h3>${K.h}</h3>${w?`<div class="row noprint"><button class="btn g" type="button" data-fa="${k}">${K.add}</button></div>`:''}<div data-ff></div>${rows.length?table([...part(K.head),...(w?['<span class="vh">פעולות</span>']:[])],rows.map(r=>[...part(K.cells(r.cells)),...(w?[`<button class="btn l" type="button" data-fe="${r.row}">תיקון</button> <button class="btn l" type="button" data-fd="${r.row}" data-ask="${name(r)}">מחיקה</button>`]:[])]),null,K.h):`<p class="note">${K.none}</p>`}</div>`}
  function wire(){
    box.querySelectorAll('[data-fk]').forEach(s=>{const k=s.dataset.fk,now=JSON.parse(s.dataset.now),row=b=>S.d[k].find(x=>x.row===+b),to=(r,f=()=>form(s,k,now,r))=>{if(!MosditDrafts.guard(f))f()};
      const a=s.querySelector('[data-fa]');if(a)a.onclick=()=>to(null);
      s.querySelectorAll('[data-fe]').forEach(b=>b.onclick=()=>to(row(b.dataset.fe)));
      s.querySelectorAll('[data-fd]').forEach(b=>b.onclick=()=>{const r=row(b.dataset.fd);send(b,{action:k+'-del',row:r.row,was:r.cells},KIND[k].done[2])})})}
  const amount=v=>{const s=MosditExport.typed(v);return s===''?NaN:Number(s)};
  function form(s,k,now,r){
    const d=S.d,K=KIND[k],c=r&&r.cells,pay=k==='pay',host=s.querySelector('[data-ff]'),mo=c?txt(c[0]):now.month||S.mo||latest(d),who=c?txt(c[K.who]):now.who||'';
    box.querySelectorAll('[data-ff]').forEach(x=>{x.innerHTML=''});
    host.innerHTML=`<form class="panel"><h3>${r?'תיקון '+K.one:K.add}</h3><div class="fl"><label class="f">חודש<select name="month" required>${opt(d.months.map(x=>x.name),mo)}</select></label>
      <label class="f">אברך<select name="who" required><option value="">בחירת שם</option>${opt([...new Set([...d.names,...(who?[who]:[])])].sort(by),who)}</select></label>
      ${pay?`<label class="f">תאריך התשלום<input type="date" name="at" required value="${esc(c?iso(c[1]):MosditLicense.todayIL())}"></label>`:''}<label class="f">סכום ב-₪<input name="sum" inputmode="decimal" autocomplete="off" required value="${c?esc(String(c[K.sum])):''}"></label>
      <label class="f">${pay?'הערה':'סיבה'}<input name="note" maxlength="200" autocomplete="off" value="${c?esc(txt(c[K.sum+1])):''}"></label></div><p class="note" data-left role="status"></p>
      <div class="row"><button class="btn" type="submit">שמירה בגיליון</button><button class="btn g" type="button" data-no>ביטול</button></div></form>`;
    const f=host.querySelector('form'),e=f.elements,left=()=>{const p=pay&&!r&&e.who.value&&month(d,e.month.value).people.find(x=>x.who===e.who.value);f.querySelector('[data-left]').textContent=!pay||r||!e.who.value?'':`היתרה לתשלום לחודש הזה: ${money(p?p.left:0)}`};
    e.month.onchange=e.who.onchange=left;left();(who?e.sum:e.who).focus();
    f.querySelector('[data-no]').onclick=()=>{host.innerHTML='';const b=s.querySelector(r?`[data-fe="${r.row}"]`:'[data-fa]');if(b)b.focus()};
    f.onsubmit=ev=>{ev.preventDefault();const v=amount(e.sum.value);
      if(!v||pay&&v<0||Math.abs(v)>1e6||r2(v)!==v)return toast(pay?'הסכום הוא מספר גדול מאפס, עד שתי ספרות אחרי הנקודה.':'הסכום הוא מספר שאינו אפס, עד שתי ספרות אחרי הנקודה.');
      send(f,{action:k+(r?'-set':'-add'),...(r?{row:r.row,was:c}:{}),v:{month:e.month.value,who:e.who.value,sum:v,note:e.note.value.trim(),...(pay?{at:e.at.value}:{})}},K.done[r?1:0])}}
  let busy=false;
  async function send(at,q,done){
    if(busy)return;busy=true;const b=at.matches('form')?[...at.querySelectorAll('button')]:[at];b.forEach(x=>{x.disabled=true});let bad='';
    try{await Backend.formsCall({...q,link:L.id});MosditTrail.log('שינוי בגיליון',done,'forms')}catch(e){bad=e.message}
    busy=false;if(!alive())return bad?toast(SAY[bad]||UNSURE):undefined;
    if(!bad)return load(done);
    b.forEach(x=>{x.disabled=false});toast(SAY[bad]||UNSURE);
    if(!SAY[bad]||bad==='changed meanwhile')load()}
  S.d?show():load()}

window.MosditCalcs=window.MosditCalcs||{};window.MosditCalcs.forms=screen;
window.MosditFormsLink=Object.freeze({month,used,latest,bills,sheetOf,draw,pdf,reset});
})();
