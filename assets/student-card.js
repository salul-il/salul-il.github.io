/* student-card.js: the pupil's card (M-154), a tab of the pupils screen (students.js). It shows which documents the institution
   has received and what is missing. It never holds a document, a diagnosis, an illness, a medicine or a free note: there is no
   field for them, and no file is read here. Like the rest of the list, it is in the page's memory only, and leaves it only in
   the file encrypted with a password.
   Special education (a committee's decision, the document it rests on) is OFF. Even the mark that a decision exists reveals
   something about a minor, so it waits for the owner's decision (M-147) and a lawyer's (M-026). While it is off nothing of it is
   shown, kept, or read in from a file. When it is on it is shown inside the card only, never in a table or in a download. */
(function(){
"use strict";
const SPECIAL=false;
/* The official sources, each read in full or in the part named here on SEEN. The two registration booklets are replaced every year,
   before the registration of the month of Shvat: look for the new ones then (M-154) */
const SEEN='25.12.2026',M='https://meyda.education.gov.il/files/',C='https://apps.education.gov.il/mankal/horaa.aspx?siduri=';
const SRC={health:['הוראת קבע 0382',C+'482'],roster:['מדריך המשרד לדיווח במצבת',M+'minhelet/MatsevetTalmidim/HatzharatBriutShnatit/HatzharatBriutShnatit.pdf'],
  gan:['חוברת הרישום לגנים תשפ״ז',M+'MinhalPedagogy/amchi/hoveretrishumganytashpaz.pdf'],alef:['חוברת הרישום לכיתה א׳ תשפ״ז',M+'MinhalPedagogy/amchi/hoveret_rishum_alef_tashpaz.pdf'],
  upper:['הוראת קבע 0386, רישום לעל־יסודי',C+'485'],pass:['הוראת קבע 0370',C+'471']};
/* yearly: a new one is needed every school year. on: counted unless the institution turns it off. ours: the work of the institution,
   so it is not asked of the parents in a letter. why: what the source says, in short; src: the sources */
const DOCS=[{id:'health',name:'הצהרת בריאות שנתית מההורים',yearly:true,on:true,src:['health'],why:'חובה לכל תלמיד בגן ובבית ספר, לקראת פתיחת כל שנת לימודים. מקבלים רק את הטופס העדכני. חוץ ממנה אין לדרוש מההורים הצהרה נוספת או מסמך רפואי אחר, ולמצב כרוני יש כללים נפרדים בהוראה.'},
  {id:'moe',name:'הצהרת הבריאות דווחה במשרד החינוך',yearly:true,on:true,ours:true,src:['roster'],why:'כל מוסד אחראי לוודא שההצהרה דווחה ומופיעה במצבת התלמידים.'},
  {id:'reg',name:'טופס רישום חתום',src:['gan','alef','upper'],why:'בגנים: הבעלות נדרשת לשמור את טופסי הרישום לבירור או לבקרה. בכיתה א׳ ובעל־יסודי, כשהרישום נעשה בבית ספר מוכר שאינו רשמי: מעבירים את הטופס ואת אישור הקבלה לרשות בתוך 3 ימים.'},
  {id:'own',name:'אישור הבעלות על קבלת התלמיד',ours:true,src:['gan','alef','upper'],why:'למוסד מוכר שאינו רשמי: נספח ד׳ בגנים, נספח 3 בכיתה א׳. הבעלות ממלאת אותו, והוא נדרש לרישום ברשות. בעל־יסודי אין נספח: האישור עובר לרשות עם טופס הרישום, והמנהל שולח אישור גם להורים.'},
  {id:'mov',name:'אישור העברה מהרשות המקומית',src:['alef','gan','upper'],why:'לתלמיד שעבר אחרי שנרשם, ולכל תלמיד שגר ברשות אחרת. מי שגר ברשות אחרת נקלט רק עם אישור של הרשות השולחת ושל הרשות הקולטת, גם בעל־יסודי.'},
  {id:'con',name:'הסכמת הורים להעברת מידע מהמוסד הקודם',src:['pass'],why:'רק לתלמיד שעבר ממוסד אחר, כשמבקשים מידע עליו. ככלל, המידע נמסר רק אחרי אישור חתום של ההורים, והאישור תקף רק לשנת הלימודים שבה ניתן.'},
  {id:'idc',name:'ספח תעודת זהות של הורה',src:['gan','alef','upper'],why:'נדרש ברישום ברשות דרך האינטרנט. בעל־יסודי ההורה מזדהה ברישום בתעודת זהות או בדרכון. לא מצאנו דרישה שהמוסד ישמור עותק, ולכן עדיף לא לבקש בלי צורך.'},
  {id:'prev',name:'מסמכי מעבר מהמוסד הקודם',src:['pass'],why:'לבחירת המוסד. לא מצאנו רשימה רשמית של מסמכים, גם לא לעל־יסודי. ציונים ותעודות הם מידע, ולכן מבקשים אותם מהמוסד הקודם רק עם הסכמת ההורים.'}];
const SPEC=[{id:'com',name:'החלטת ועדה בתיק המוסד',until:true},{id:'acc',name:'המסמך שעליו נשענת ההחלטה בתיק המוסד'}];
const ST={'':'לא סומן',have:'התקבל',missing:'חסר',na:'לא נדרש'};
const VIEW={ok:['התקבל','on'],old:['של שנה אחרת','st-pending'],missing:['חסר','st-blocked'],unset:['לא סומן','st-pending'],na:['לא נדרש',''],soon:['מסתיים השנה','st-pending'],expired:['פג','st-blocked'],nodate:['חסר תאריך','st-pending']};
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const known=()=>SPECIAL?DOCS.concat(SPEC):DOCS;
const counted=()=>DOCS.filter(d=>d.on).map(d=>d.id);

/* Pure. The state of one document of a pupil, for the school year that ends in `year` */
function state(d,m,year,today){if(!m||!m.s)return 'unset';if(m.s!=='have')return m.s;
  if(d.until)return !m.x?'nodate':m.x<today?'expired':m.x<year+'-08-31'?'soon':'ok';
  return d.yearly&&m.y!==year?'old':'ok'}
/* Pure. What is still missing for a pupil among the counted documents */
const lacking=(s,need,year)=>DOCS.filter(d=>need.includes(d.id)&&!['ok','na'].includes(state(d,(s.docs||{})[d.id],year)));
/* a saved file is input like any other: known documents, known values and dates only */
function clean(o){const r={};if(o&&typeof o==='object')for(const d of known()){const m=o[d.id];if(!m||!Object.hasOwn(ST,m.s)||!m.s)continue;const v={s:m.s};
    if(m.s==='have'){if(DAY.test(m.d))v.d=m.d;if(d.yearly&&Number.isInteger(m.y)&&m.y>2000&&m.y<2100)v.y=m.y;if(d.until&&DAY.test(m.x))v.x=m.x}
    r[d.id]=v}
  return r}
/* what passes to the next school year: a yearly document is asked for again */
const lasting=o=>{const r=clean(o);for(const d of DOCS)if(d.yearly)delete r[d.id];return r};
const cleanNeed=a=>Array.isArray(a)?DOCS.map(d=>d.id).filter(i=>a.includes(i)):counted();
/* marks a document of a pupil; the date is the day it was received */
function mark(s,d,v,year,day){s.docs=s.docs||{};if(!v){delete s.docs[d.id];return}
  const old=s.docs[d.id]||{};s.docs[d.id]=v==='have'?{s:v,d:day||'',...(d.yearly?{y:year}:{}),...(d.until&&old.x?{x:old.x}:{})}:{s:v}}

/* ---------- screen ---------- */
const SHOW=300;
let view={key:'',cls:'',q:'',miss:false,quick:'health'};
/* c: what students.js lends: S (its state), H, today, label, inOn, touch, redraw */
function tab(b,c){const {S,H,today,label,inOn,touch,redraw}=c,{esc,nf0,toast}=H,$=s=>b.querySelector(s),year=S.year,yn=MosditCohort.HEB[year]||year;
  const on=S.list.filter(s=>inOn(s,today)),cn=s=>label(s.g,s.p)||'בלי כיתה',lack=s=>lacking(s,S.need,year);
  const cls=[...new Map(on.slice().sort((x,y)=>x.g-y.g||x.p-y.p).map(s=>[cn(s),0])).keys()];if(!cls.includes(view.cls))view.cls='';
  const cur=on.find(s=>s.key===view.key),dt=d=>d?d.split('-').reverse().join('.'):'—',pill=k=>`<span class="pill ${VIEW[k][1]}">${VIEW[k][0]}</span>`;
  const again=f=>{const o=$('#kq');view.spec=!!o&&o.open;redraw();const e=f&&document.querySelector('#sbody '+f);if(e)e.focus({preventScroll:true})};
  if(!on.length){b.innerHTML='<div class="empty">אין תלמידים שלומדים היום. קודם קולטים את המצבת בלשונית הראשונה, או פותחים שם קובץ מוצפן.</div>';return}
  const miss=on.filter(s=>lack(s).length).length,need=DOCS.filter(d=>S.need.includes(d.id));
  /* what is asked of the parents, without what the institution does itself */
  const ask=s=>lack(s).filter(d=>!d.ours);
  const letters=L=>MosditLetters.open(b,{title:'מכתבים להורים על מסמכים חסרים',what:'מכתבים להורים, מסמכים חסרים',inst:MosditScope.instName(),count:L.length,back:()=>redraw(),
    page:()=>L.map(s=>`<h2>מסמכים שחסרים לשנת הלימודים ${esc(yn)}</h2><p>אל הורי ${esc(s.name||'התלמיד')}${s.g?', כיתה '+esc(cn(s)):''}</p><p>שלום רב,</p><p>לפי הרישום שלנו, עוד לא התקבלו:</p><ul>${ask(s).map(d=>`<li>${d.name}</li>`).join('')}</ul>${ask(s).some(d=>d.id==='health')?'<p>את הצהרת הבריאות אפשר למלא בפורטל הורים של משרד החינוך, או על הטופס העדכני של המשרד, שמוסרים למוסד.</p>':''}<p>אם כבר מסרתם, נא להודיע לנו כדי שנעדכן את הרישום.</p>`)},H);
  const rows=(L,own)=>L.map(d=>{const m=(own||{})[d.id]||{},st=state(d,m,year,today);return `<tr><td><b>${d.name}</b></td><td><select data-ks="${d.id}" aria-label="סטטוס: ${d.name}">${Object.entries(ST).map(([k,n])=>`<option value="${k}" ${k===(m.s||'')?'selected':''}>${n}</option>`).join('')}</select></td>
     <td><input type="date" data-kd="${d.id}" max="${today}" value="${esc(m.d||'')}" aria-label="תאריך קבלה: ${d.name}" ${m.s==='have'?'':'disabled'}></td>${L===SPEC?`<td>${d.until?`<input type="date" data-kx="${d.id}" value="${esc(m.x||'')}" aria-label="בתוקף עד: ${d.name}" ${m.s==='have'?'':'disabled'}>`:''}</td>`:''}<td>${pill(st)}${st==='old'?` <button class="link" type="button" data-kn="${d.id}">התקבלה גם ל${esc(yn)}</button>`:''}</td></tr>`}).join('');
  b.innerHTML=`<p class="note">הכרטיס מראה אילו מסמכים התקבלו ומה חסר. לא מצרפים כאן מסמכים ולא כותבים מידע רפואי או אבחון: אלה נשארים בתיק של המוסד. הסימונים נשמרים רק בקובץ המוצפן, מהלשונית הראשונה.</p>
   <div class="kpis"><div><b>${nf0.format(on.length)}</b><span>תלמידים לומדים היום</span></div><div><b>${nf0.format(on.length-miss)}</b><span>כל המסמכים התקבלו</span></div><div><b>${nf0.format(miss)}</b><span>חסר מסמך אחד או יותר</span></div></div>
   ${cur?`<section class="panel" id="kc" tabindex="-1" aria-label="כרטיס תלמיד"><h2>${esc(cur.name||cur.id)}</h2><p>מספר זהות: <bdi>${esc(cur.id)||'—'}</bdi>${MosditValidate.badge('person',cur.id)} · כיתה: ${esc(cn(cur))} · תאריך לידה: ${dt(cur.birth)} · תאריך כניסה: ${dt(cur.from)}</p>
     <div class="scroll"><table class="rt"><thead><tr><th>מסמך</th><th>סטטוס</th><th>התקבל בתאריך</th><th>מצב לשנת ${esc(yn)}</th></tr></thead><tbody>${rows(DOCS,cur.docs)}</tbody></table></div>
     ${SPECIAL?`<details id="kq" ${view.spec?'open':''}><summary>חינוך מיוחד</summary><p class="note">רק אם המסמך קיים ועד מתי. בלי סוג המוגבלות, תוכן ההחלטה או האבחון. הסימון מופיע רק כאן, ולא בטבלאות או בהורדה.</p><div class="scroll"><table class="rt"><thead><tr><th>מסמך</th><th>סטטוס</th><th>התקבל בתאריך</th><th>בתוקף עד</th><th>מצב</th></tr></thead><tbody>${rows(SPEC,cur.docs)}</tbody></table></div></details>`:''}
     <div class="row">${ask(cur).length?'<button class="btn g" type="button" id="kp">מכתב להורים להדפסה</button>':''}<button class="btn g" type="button" id="kz">סגירת הכרטיס</button></div></section>`:''}
   <div class="sec"><h2>המסמכים לפי תלמיד</h2><div class="fl"><label class="f">כיתה<select id="kf"><option value="">כל הכיתות</option>${cls.map(n=>`<option value="${esc(n)}" ${n===view.cls?'selected':''}>${esc(n)}</option>`).join('')}</select></label>
      <label class="f">חיפוש לפי שם או מספר<input id="kw" value="${esc(view.q)}" autocomplete="off"></label>
      <label class="f">סימון מהיר בטבלה<select id="ku">${DOCS.map(d=>`<option value="${d.id}" ${d.id===view.quick?'selected':''}>${d.name}</option>`).join('')}</select></label>
      <label class="check" style="align-self:end"><input type="checkbox" id="km" ${view.miss?'checked':''}> רק מי שחסר לו מסמך</label></div>
      <div id="kl" class="sec"></div><div class="row"><button class="btn" type="button" id="kx">הורדת רשימת החסרים</button><button class="btn g" type="button" id="kpl">מכתבים להורים להדפסה</button></div></div>
   <div class="sec panel" role="group" aria-labelledby="krh"><h2 id="krh">אילו מסמכים נספרים כחסרים</h2>${DOCS.map(d=>`<label class="check"><input type="checkbox" data-kr="${d.id}" aria-describedby="kr-${d.id}" ${S.need.includes(d.id)?'checked':''}> ${d.name}</label><p class="note" id="kr-${d.id}">${d.why}${d.src.length?` מקור: ${d.src.map(k=>`<a href="${SRC[k][1]}" target="_blank" rel="noopener noreferrer">${SRC[k][0]}</a>`).join(', ')}.`:''}</p>`).join('')}
      <p class="note">המקורות נקראו ב-${SEEN}. חוברות הרישום הן לגנים ולכיתה א׳, ומתחלפות בכל שנה. לחטיבות הביניים ולתיכון יש הוראה קבועה אחת. במסמך שלא נדרש מתלמיד מסוים מסמנים בכרטיס שלו „לא נדרש”.</p></div>`;
  const find=()=>{const q=view.q.trim();return on.filter(s=>(!view.cls||cn(s)===view.cls)&&(!q||s.name.includes(q)||s.id.includes(q))&&(!view.miss||lack(s).length)).sort((x,y)=>x.g-y.g||x.p-y.p||x.name.localeCompare(y.name,'he',{numeric:true}))};
  const quick=DOCS.find(d=>d.id===view.quick);
  const draw=()=>{const L=find();$('#kl').innerHTML=L.length?`<div class="scroll"><table><thead><tr><th>תלמיד</th><th>כיתה</th><th>${quick.name}</th><th>מה חסר</th></tr></thead>${MosditExport.cut('tbody',L,SHOW,s=>{const m=lack(s),n=esc(s.name||s.id);return `<tr class="${m.length?'ch':''}"><td><button class="link" type="button" data-ko="${s.key}" aria-label="פתיחת הכרטיס: ${n}">${n}</button></td><td>${esc(cn(s))}</td><td><label class="check"><input type="checkbox" data-kq="${s.key}" ${state(quick,(s.docs||{})[quick.id],year)==='ok'?'checked':''} aria-label="התקבל: ${n}"></label></td><td>${m.map(d=>d.name).join(', ')||'הכול התקבל'}</td></tr>`})}</table></div>${L.length>SHOW?`<p class="note" data-short>מוצגים ${SHOW} מתוך ${nf0.format(L.length)}. אפשר לסנן לפי כיתה או לחפש.</p>`:''}`:'<div class="empty">אין תלמידים שמתאימים לסינון.</div>';
    b.querySelectorAll('[data-ko]').forEach(x=>x.onclick=()=>{view.key=x.dataset.ko;view.spec=false;redraw();const k=document.querySelector('#kc');k.focus();k.scrollIntoView({block:'nearest'})});
    b.querySelectorAll('[data-kq]').forEach(x=>x.onchange=()=>{const s=on.find(o=>o.key===x.dataset.kq);mark(s,quick,x.checked?'have':'',year,today);touch();again(`[data-kq="${s.key}"]`)})};
  draw();
  $('#kf').onchange=e=>{view.cls=e.target.value;draw()};let wait=0;$('#kw').oninput=e=>{view.q=e.target.value;clearTimeout(wait);wait=setTimeout(()=>{if(e.target.isConnected)draw()},150)};$('#km').onchange=e=>{view.miss=e.target.checked;draw()};$('#ku').onchange=e=>{view.quick=e.target.value;again('#ku')};
  b.querySelectorAll('[data-kr]').forEach(x=>x.onchange=()=>{S.need=DOCS.map(d=>d.id).filter(i=>i===x.dataset.kr?x.checked:S.need.includes(i));touch();again(`[data-kr="${x.dataset.kr}"]`)});
  if(cur){const doc=i=>known().find(d=>d.id===i);
    if($('#kp'))$('#kp').onclick=()=>letters([cur]);
    $('#kz').onclick=()=>{const k=view.key;view.key='';again(`[data-ko="${k}"]`)};
    b.querySelectorAll('[data-ks]').forEach(x=>x.onchange=()=>{mark(cur,doc(x.dataset.ks),x.value,year,today);touch();again(`[data-ks="${x.dataset.ks}"]`)});
    b.querySelectorAll('[data-kn]').forEach(x=>x.onclick=()=>{mark(cur,doc(x.dataset.kn),'have',year,today);touch();again(`[data-ks="${x.dataset.kn}"]`)});
    b.querySelectorAll('[data-kd]').forEach(x=>x.onchange=()=>{if(x.value>today){toast('תאריך הקבלה עוד לא הגיע');x.value=cur.docs[x.dataset.kd].d||'';return}cur.docs[x.dataset.kd].d=x.value;touch()});
    b.querySelectorAll('[data-kx]').forEach(x=>x.onchange=()=>{if(x.value&&!/^20\d\d-/.test(x.value))return;cur.docs[x.dataset.kx].x=x.value;touch();again(`[data-kx="${x.dataset.kx}"]`)})}
  $('#kpl').onclick=()=>{const L=find().filter(s=>ask(s).length);if(!L.length)return toast('אין תלמידים שחסר להם מסמך מההורים');letters(L)};
  $('#kx').onclick=()=>{const L=find().filter(s=>lack(s).length);if(!L.length)return toast('אין תלמידים שחסר להם מסמך');
    MosditExport.file({what:'רשימת מסמכים חסרים לתלמידים',count:L.length,name:'מסמכים חסרים '+today+'.xlsx',table:[['כיתה','שם',...need.map(d=>d.name)]].concat(L.map(s=>[cn(s),s.name||s.id,...need.map(d=>lack(s).includes(d)?'חסר':'')]))})}}

window.MosditStudentCard=Object.freeze({tab,state,lacking,clean,cleanNeed,lasting,reset(){view={key:'',cls:'',q:'',miss:false,quick:'health'}}});
})();
