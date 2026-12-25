/* jobcheck.js: the job data of teaching staff in payroll against the Ministry's yearly report (Osher), person by person.
   A tab in the Ofek Hadash screen. Both files hold personal data: they are read in the browser, kept in the page's memory
   only and never saved. */
(function(){
"use strict";
const clean=v=>String(v??'').replace(/^\uFEFF/,'').replace(/[״”“]/g,'"').replace(/[׳’]/g,"'").trim();
const ALIAS={id:/^(ת"?\.?ז\.?|מס(פר|')? ?זהות|תעודת זהות|זהות)( ה?עובד)?$/,name:/^(שם|שם ה?עובד|שם ה?מורה|שם מלא)$/,degree:/^(תואר|השכלה|רמת השכלה)$/,army:/^ותק צה"?ל/,years:/^(ותק|ותק בהוראה|שנות ותק)$/,courses:/^(גמולי? השתלמות|מספר גמולים|גמולים)$/,twin:/^כפל תואר/,hours:/^(שעות משרה|שעות|סה"?כ שעות)$/,pct:/^(אחוז משרה|% משרה|היקף משרה)$/,scale:/^(דירוג|דירוג בשכר|סוג דירוג)$/};
const FIELDS=[['degree','תואר'],['years','ותק'],['army','ותק צה״ל (חודשים)'],['courses','גמולי השתלמות'],['twin','כפל תואר'],['hours','שעות משרה'],['pct','אחוז משרה']];
/* how much two values may differ and still be equal: decimals are cut differently in the two systems */
const TOL={hours:.01,pct:.0005};
const DEG=[[/ד"?ר|ph\.? ?d|שלישי/i,5,'ד״ר'],[/m\.? ?a|m\.? ?sc|m\.? ?ed|שני|מוסמך אוניברסיטה/i,4,'MA'],[/b\.? ?a|b\.? ?sc|b\.? ?ed|ראשון/i,3,'BA'],[/בכיר/,2,'מורה בכיר'],[/מוסמך/,1,'מורה מוסמך']];
const degree=v=>{const s=clean(v);if(!s)return {k:0,n:''};const d=DEG.find(x=>x[0].test(s));return d?{k:d[1],n:d[2]}:{k:s,n:s}};
/* rows of a file, one for each person. A person with several rows (institutions) has the sum of the hours */
function read(rows,num){const d=MosditPayments.detect(rows.map(r=>r.map(clean)),ALIAS,'id');if(d.at<0)return null;
  const has=new Set(d.map.filter(Boolean)),P=new Map(),R=rows.slice(d.at+1).map(r=>{const o={};d.map.forEach((k,i)=>{if(k)o[k]=clean(r[i])});return o}).filter(o=>/\d{5}/.test(o.id||''));
  /* 62.5 and 0.625 are the same share: a column with a value above 3 is in percent */
  const scale=R.some(o=>num(o.pct)>3)?100:1;
  for(const o of R){const id=o.id.replace(/\D/g,'').replace(/^0+/,'').padStart(9,'0'),n=k=>num(o[k]),x={id,name:o.name||'',scale:o.scale||'',degree:degree(o.degree),years:n('years'),army:n('army'),courses:n('courses'),twin:n('twin'),hours:n('hours'),pct:n('pct')/scale,rows:1},y=P.get(id);
    if(!y){P.set(id,x);continue}y.rows++;y.hours+=x.hours;y.pct+=x.pct;for(const k of ['years','army','courses','twin'])y[k]=Math.max(y[k],x[k]);if((x.degree.k||0)>(y.degree.k||0))y.degree=x.degree}
  return P.size?{has,P}:null}
/* pay, osher: from read(). A finding is important when Osher gives the person more than the payroll does */
function compare(pay,osher){const F=FIELDS.filter(([k])=>pay.has.has(k)&&osher.has.has(k)),people=[],found=[];
  for(const id of new Set([...pay.P.keys(),...osher.P.keys()])){const a=pay.P.get(id),b=osher.P.get(id),who=(a||b).name||(b||a).name,gaps=[];
    if(!a||!b){found.push({id,who,k:'exists',f:'קיום עובד',a:a?a.pct:null,b:b?b.pct:null,big:!a,note:a?'משולם בשכר ולא מופיע בעושר':'מופיע בעושר ולא בשכר'});people.push({id,who,a,b,st:a?'חסר בעושר':'חסר בשכר',gaps});continue}
    for(const [k,f] of F){const dg=k==='degree',x=dg?a[k].k:a[k],y=dg?b[k].k:b[k];if(dg?x===y:Math.abs(x-y)<=(TOL[k]||1e-6))continue;
      const big=dg&&!(Number.isFinite(x)&&Number.isFinite(y))?false:y>x;gaps.push(k);found.push({id,who,k,f,a:dg?a[k].n:x,b:dg?b[k].n:y,big,note:k==='hours'&&/יסודי|אופק|עוז/.test(a.scale)?'דירוג בשכר: '+a.scale:''})}
    people.push({id,who,a,b,st:gaps.length?'פער':'תקין',gaps})}
  return {fields:F,people,found}}

const S={pay:null,osher:null,pn:'',on:''};
function tab(m,t,H){
  const {esc,num,nf,nf0,toast,readFile}=H,$=s=>m.querySelector(s),R=S.pay&&S.osher?compare(S.pay,S.osher):null,n=s=>R.people.filter(p=>p.st===s).length;
  const val=(k,v)=>v==null||v===''?'—':k==='pct'||k==='exists'?nf.format(Math.round(v*10000)/100)+'%':typeof v==='number'?nf.format(v):v,cell=(k,v)=>typeof v==='number'&&k!=='pct'&&k!=='exists'?v:val(k,v);
  const table=L=>`<div class="scroll"><table><thead><tr><th>עובד</th><th class="n">מספר זהות</th><th>נתון</th><th class="n">לפי השכר</th><th class="n">לפי עושר</th><th>הערה</th></tr></thead><tbody>${L.map(x=>`<tr><td>${esc(x.who)}</td><td class="n">${esc(x.id)}</td><td>${x.f}</td><td class="n">${esc(val(x.k,x.a))}</td><td class="n">${esc(val(x.k,x.b))}</td><td>${esc(x.note)}</td></tr>`).join('')}</tbody></table></div>`;
  const big=R?R.found.filter(x=>x.big):[],rest=R?R.found.filter(x=>!x.big):[],miss=R?FIELDS.filter(([k])=>!R.fields.some(f=>f[0]===k)):[];
  m.innerHTML=`<div class="calc"><div class="panel"><p>משווים את נתוני המשרה שבתוכנת השכר לדוח השנתי של עושר, לפי מספר זהות.</p><div class="fl"><label class="f">קובץ מהשכר<input id="jp" type="file" accept=".xlsx,.xls,.csv,text/csv"><span class="note">${S.pay?`נקראו ${nf0.format(S.pay.P.size)} עובדים מ-${esc(S.pn)}`:'עוד לא נבחר'}</span></label><label class="f">דוח עושר<input id="jo" type="file" accept=".xlsx,.xls,.csv,text/csv"><span class="note">${S.osher?`נקראו ${nf0.format(S.osher.P.size)} עובדים מ-${esc(S.on)}`:'עוד לא נבחר'}</span></label></div>
     <p class="note">כותרות שמזוהות: תעודת זהות, שם, תואר, ותק, ותק צה״ל, גמולי השתלמות, כפל תואר, שעות משרה, אחוז משרה ודירוג. עובד שמופיע בכמה שורות נספר פעם אחת, והשעות שלו מחוברות. הקבצים נמצאים בזיכרון של הדף בלבד ונמחקים ביציאה.</p>${miss.length?`<p class="note">לא הושוו, כי הם לא בשני הקבצים: ${miss.map(x=>x[1]).join(', ')}.</p>`:''}${S.pay||S.osher?'<div class="row"><button class="btn g" type="button" id="jz">ניקוי הקבצים</button></div>':''}</div>
    <div class="res"><div class="lab">ממצאים חשובים: בעושר יותר מאשר בשכר</div><div class="big">${R?nf0.format(big.length):'—'}</div><dl>${R?`<dt>עובדים שהושוו</dt><dd>${nf0.format(R.people.length)}</dd><dt>תקין</dt><dd>${nf0.format(n('תקין'))}</dd><dt>עם פער</dt><dd>${nf0.format(n('פער'))}</dd><dt>חסרים בעושר</dt><dd>${nf0.format(n('חסר בעושר'))}</dd><dt>חסרים בשכר</dt><dd>${nf0.format(n('חסר בשכר'))}</dd>`:''}</dl><div class="row"><button class="btn l" type="button" id="jx">הורדת כל הממצאים</button></div></div></div>
   ${R?`<div class="sec"><h2>ממצאים חשובים</h2><p class="note">ייתכן שהעובד מקבל פחות ממה שמגיע לו, או שהוא לא משולם. פער בשעות יכול לנבוע גם מבסיס משרה שונה בין הרפורמות.</p>${big.length?table(big):'<div class="empty">אין ממצאים כאלה.</div>'}</div><div class="sec"><h2>שאר הממצאים</h2><p class="note">השכר גבוה מהדיווח, או שהעובד לא דווח בעושר.</p>${rest.length?table(rest):'<div class="empty">אין ממצאים כאלה.</div>'}</div>`:''}`;
  const load=(k,nm)=>async e=>{const f=e.target.files[0];if(!f)return;try{const x=read(await readFile(f),num);if(!m.isConnected)return;if(!x)return toast('לא נמצאו מספרי זהות ונתוני משרה בקובץ');S[k]=x;S[nm]=f.name;toast('הקובץ נטען');tab(m,t,H)}catch(er){toast(er.user||'לא ניתן לקרוא את הקובץ')}};
  $('#jp').onchange=load('pay','pn');$('#jo').onchange=load('osher','on');if($('#jz'))$('#jz').onclick=()=>{reset();tab(m,t,H)};
  $('#jx').onclick=()=>{if(!R||!R.found.length)return toast(R?'אין ממצאים להוריד':'אין עדיין נתונים');MosditExport.file({what:'השוואת נתוני משרה, שכר מול עושר',count:new Set(R.found.map(x=>x.id)).size,name:'השוואת שכר מול עושר.csv',table:[['עובד','מספר זהות','נתון','לפי השכר','לפי עושר','חשוב','הערה'],...big.concat(rest).map(x=>[x.who,x.id,x.f.replace('״','"'),cell(x.k,x.a),cell(x.k,x.b),x.big?'כן':'',x.note])]})}}
const reset=()=>Object.assign(S,{pay:null,osher:null,pn:'',on:''});
window.MosditJobCheck={read,compare,tab,reset};
})();
