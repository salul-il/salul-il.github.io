/* office.js: certificates and lists that the office prints: a certificate of studies, a class list and an empty form
   for parents (a tab of the pupils screen, students.js), and a certificate of employment (a tab of the staff screen, people.js). For print only, through
   letters.js: nothing is sent, saved or downloaded. The identity number is printed only when the user asks for it each time,
   and only when it is valid. No salary, address, medical detail or free text about a person. The wording is of the institution
   and must not look like a form of the Ministry of Education. */
(function(){
"use strict";
const LANG=[['both','לשון זכר ונקבה (לומד/ת)'],['he','לשון זכר'],['she','לשון נקבה']];
const say=(l,he,she,both)=>l==='he'?he:l==='she'?she:both;
/* what is chosen on the screen. The staff have fields of their own (p, sto, slang, sid), so nothing passes from a pupil to an employee */
const fresh=()=>({kind:'cert',cls:'',who:'',to:'',lang:'both',fy:'',id:false,birth:false,cols:'5',title:'',from:true,scope:false,role:{},p:'',sto:'',slang:'both',sid:false});
let V=fresh();
/* the institution chosen at the top of the screen, or the only one there is */
const school=()=>{const n=MosditScope.names();return MosditScope.instName()||(n.length===1?n[0]:'')};
/* the pupils on the screen belong to one body as a whole (students.js), and it may be another one than the one at the top */
const schoolOf=S=>S.inst?(MosditScope.insts().find(i=>i.code===S.inst)||{}).name||'':S.amuta&&MosditScope.inst()&&!MosditScope.insts().some(i=>i.code===MosditScope.inst()&&i.amuta===S.amuta)?'':school();
const dmy=d=>d.split('-').reverse().join('/');
const valid=id=>['id','pass'].includes(MosditStudents.ident(id).kind);

/* ---------- wording. Pure: plain text, escaped by whoever shows it ---------- */
/* o: {name, cls, year, id, birth, inst, today, lang}. A part that is empty is left out */
function studies(o){const s=(a,b,c)=>say(o.lang,a,b,c);
  return [`אנו מאשרים כי ${o.name}${o.id?', מספר זהות '+o.id:''}${o.birth?`, ${s('יליד','ילידת','יליד/ת')} ${dmy(o.birth)}`:''}, ${s('לומד','לומדת','לומד/ת')} ${o.inst?'ב'+(/^[א-ת]/.test(o.inst)?'':'-')+o.inst:'במוסד'}${o.cls?' בכיתה '+o.cls:''}, בשנת הלימודים ${o.year}.`,
    `האישור ניתן לפי הרישום במוסד ביום ${dmy(o.today)}.`]}
/* o: {name, id, emp, num, start, end, role, scope, today, lang}. Someone whose last day has passed is written in the past */
function work(o){const past=!!o.end&&o.end<o.today,s=(a,b,c)=>say(o.lang,a,b,c),span=o.start&&past?` מיום ${dmy(o.start)} ועד ${dmy(o.end)}`:o.start?` מיום ${dmy(o.start)}`:past?` עד ${dmy(o.end)}`:'';
  return [`אנו מאשרים כי ${o.name}${o.id?', מספר זהות '+o.id:''}, ${past?s('הועסק','הועסקה','הועסק/ה'):s('מועסק','מועסקת','מועסק/ת')} ${o.emp?`אצל ${o.emp}${o.num?` (מספר ${o.num})`:''}`:'במוסד'}${span}${o.role?', בתפקיד '+o.role:''}${o.scope?`, בהיקף של ${o.scope}% משרה`:''}.`,
    `האישור ניתן לפי הרישום במוסד ביום ${dmy(o.today)}.`]}
/* who studies on that day, once each, sorted by class and name. on: is this pupil placed on that day */
function studying(list,on){const seen=new Set();return list.filter(s=>s.name&&on(s)&&!(s.id&&seen.has(s.id))&&(seen.add(s.id),true)).sort((x,y)=>x.g-y.g||x.p-y.p||x.name.localeCompare(y.name,'he',{numeric:true}))}

const sheet=(title,to,L,esc)=>`<h2>${title}</h2>${to.trim()?`<p>לכבוד ${esc(to.trim())}</p>`:''}${L.map(x=>`<p>${esc(x)}</p>`).join('')}`;
const opts=(L,v,esc)=>L.map(([k,n])=>`<option value="${esc(k)}" ${k===v?'selected':''}>${esc(n)}</option>`).join('');
const check=(k,l,on)=>`<label class="check"><input type="checkbox" data-o="${k}" ${on?'checked':''}> ${l}</label>`;
/* fields with data-o belong to V. The addressee of one pupil does not go on to the next one */
const bind=(b,again)=>b.querySelectorAll('[data-o]').forEach(x=>x[x.tagName==='SELECT'||x.type==='checkbox'?'onchange':'oninput']=()=>{if((x.dataset.o==='who'||x.dataset.o==='cls')&&V.who&&V.to){V.to='';const t=b.querySelector('[data-o=to]');if(t)t.value=''}V[x.dataset.o]=x.type==='checkbox'?x.checked:x.value;if(again.includes(x.dataset.o))again.draw(x.dataset.o)});
const redraw=(b,keys,fn)=>bind(b,Object.assign(keys,{draw:k=>{fn();const e=document.querySelector(`#main [data-o="${k}"]`);if(e)e.focus({preventScroll:true})}}));

/* ---------- the form that parents fill in (M-052) ---------- */
/* Only what the pupils' list keeps, in the order in which it is typed. No address, phone or medical detail: there is nowhere
   to write them. The purpose is written on it, because parents are entitled to know why a detail is asked for */
const line=n=>`<tr><th scope="row">${n}</th><td></td></tr>`,boxes=n=>'<span class="fbox"></span>'.repeat(n);
const empty=(year,inst,esc)=>`<h2>פרטי תלמיד לשנת הלימודים ${esc(year)}</h2><p>נא למלא בכתב ברור, טופס אחד לכל ילד או ילדה, ולהחזיר למזכירות.</p>
  <table class="pform"><tbody><tr><th scope="row">מספר זהות<br><small>9 ספרות, עם ספרת הביקורת</small></th><td><span class="fboxes" dir="ltr">${boxes(9)}</span></td></tr>${line('מספר דרכון, רק אם אין מספר זהות')+line('שם משפחה')+line('שם פרטי')}<tr><th scope="row">תאריך לידה לועזי</th><td><span class="fday">יום ${boxes(2)}</span> <span class="fday">חודש ${boxes(2)}</span> <span class="fday">שנה ${boxes(4)}</span></td></tr>${line('נרשם לכיתה')}</tbody></table>
  <p>הפרטים נדרשים לרישום התלמיד ${inst?'ב'+(/^[א-ת]/.test(inst)?'':'-')+esc(inst):'במוסד'} ולדיווח על התלמידים למשרד החינוך. לא כותבים בטופס מידע רפואי.</p>
  <table class="pform"><tbody>${line('שם ההורה שמילא')+line('תאריך וחתימה')}</tbody></table>
  <h3>לשימוש המזכירות</h3><table class="pform"><tbody>${line('כיתה ומקבילה')+line('מסלול')+line('תאריך כניסה')}</tbody></table>`;
const KINDS=[['cert','אישור לימודים'],['list','רשימת כיתה'],['form','טופס ריק להורים']];
function form(b,c){const {S,H,redraw:back}=c,{esc}=H,HEB=MosditCohort.HEB,ys=[S.year,S.year+1].filter(y=>HEB[y]);if(!ys.includes(+V.fy))V.fy=String(S.year);
  b.innerHTML=`<div class="panel"><h2>מה מדפיסים</h2><div class="fl"><label class="f">סוג<select data-o="kind">${opts(KINDS,V.kind,esc)}</select></label><label class="f">שנת לימודים<select data-o="fy">${opts(ys.map(y=>[String(y),HEB[y]]),V.fy,esc)}</select></label></div>
     <p class="note">דף אחד עם הפרטים שהמצבת צריכה, ורק הם. מדפיסים עותק לכל תלמיד, וההורים ממלאים ביד. אחר כך מקלידים בלשונית הראשונה, בסימון „הקלדה מטפסים שההורים מילאו”.${+V.fy>S.year?` לטופס של ${HEB[V.fy]} רושמים שם תאריך כניסה מ-1.9.${S.year}.`:''} הנוסח לא נבדק בידי עורך דין.</p>
     <div class="row"><button class="btn" type="button" id="ogo">הכנה להדפסה</button></div></div>`;
  redraw(b,['kind','fy'],back);
  b.querySelector('#ogo').onclick=()=>MosditLetters.open(b,{title:'טופס ריק להורים',what:'טופס ריק לפרטי תלמיד',inst:schoolOf(S),count:1,plain:true,blank:true,words:['טופס אחד','טפסים','כולו'],note:'הטופס ריק ואין בו פרטים של אף תלמיד. טפסים מלאים שומרים במקום נעול.',back,page:inst=>[empty(HEB[V.fy],inst,esc)]},H)}

/* ---------- pupils ---------- */
/* c: what students.js lends: S (its state), H, today, label, inOn, redraw */
function pupils(b,c){if(V.kind==='form')return form(b,c);const {S,H,today,label,inOn,redraw:back}=c,{esc,nf0,toast}=H,yn=MosditCohort.HEB[S.year]||S.year,cn=s=>label(s.g,s.p)||'בלי כיתה';
  const on=studying(S.list,s=>inOn(s,today));
  if(!on.length){b.innerHTML='<div class="empty">אין תלמידים שלומדים היום. קודם קולטים את המצבת בלשונית הראשונה, או פותחים שם קובץ מוצפן.</div><div class="row"><button class="btn g" type="button" id="ofm">טופס ריק להורים, להדפסה</button></div>';
    b.querySelector('#ofm').onclick=()=>{V.kind='form';back();document.querySelector('#main [data-o=kind]').focus()};return}
  const cls=[...new Set(on.map(cn))];if(!cls.includes(V.cls))V.cls=cls[0];
  const cert=V.kind==='cert',mine=on.filter(s=>cn(s)===V.cls);if(!mine.some(s=>s.key===V.who))V.who='';
  /* a certificate is about today, so the list must be of this school year */
  const now=MosditCohort.schoolYear(new Date()),off=cert&&(S.draft||S.year!==now);
  b.innerHTML=`<div class="panel"><h2>מה מדפיסים</h2><div class="fl"><label class="f">סוג<select data-o="kind">${opts(KINDS,V.kind,esc)}</select></label>
      <label class="f">כיתה<select data-o="cls">${opts([...cls.map(n=>[n,n]),...(cert?[]:[['*','כל הכיתות, כל כיתה בדף נפרד']])],cert?V.cls:V.all?'*':V.cls,esc)}</select></label>
      ${cert?`<label class="f">תלמיד<select data-o="who"><option value="">כל הכיתה (${mine.length})</option>${opts(mine.map(s=>[s.key,s.name]),V.who,esc)}</select></label><label class="f">לכבוד (לא חובה)<input data-o="to" maxlength="80" value="${esc(V.to)}" autocomplete="off"></label><label class="f">נוסח<select data-o="lang">${opts(LANG,V.lang,esc)}</select></label>`
        :`<label class="f">כותרת (לא חובה)<input data-o="title" maxlength="80" value="${esc(V.title)}" placeholder="למשל: נוכחות בטיול" autocomplete="off"></label><label class="f">עמודות ריקות למילוי<input data-o="cols" type="number" min="0" max="12" value="${esc(V.cols)}"></label>`}</div>
     <div class="fl" role="group" aria-label="פרטים שיודפסו">${check('id','להדפיס מספר זהות',V.id)}${check('birth','להדפיס תאריך לידה',V.birth)}</div>
     <p class="note">מדפיסים רק פרט שמי שמקבל את הדף צריך. ${cert?'האישור הוא של המוסד, וצריך לחתום עליו.':'רשימה עם מספרי זהות לא תולים בכיתה ולא משאירים על שולחן.'}</p>
     ${off?`<p role="status">הרשימה היא של ${esc(yn)}${S.draft?', והיא עדיין טיוטה':''}, ולכן אי אפשר להוציא ממנה אישור על לימודים היום. אפשר להדפיס רשימת כיתה, או לשנות את השנה בלשונית הראשונה.</p>`:''}
     <div class="row"><button class="btn" type="button" id="ogo" ${off?'disabled':''}>הכנה להדפסה</button></div></div>`;
  const $=s=>b.querySelector(s);
  redraw(b,['kind','cls'],()=>{V.all=!cert&&V.cls==='*';if(V.cls==='*')V.cls=cls[0];if(V.kind==='cert')V.all=false;back()});
  $('#ogo').onclick=()=>{const L=cert?mine.filter(s=>!V.who||s.key===V.who):V.all?on:mine,o={...V};V.id=V.birth=false;
    const bad=o.id?L.filter(s=>!valid(s.id)).length:0,noid=bad?` ${bad===1?'לתלמיד אחד':'ל-'+nf0.format(bad)+' תלמידים'} אין מספר זהות תקין, והוא לא יודפס.`:'';
    if(cert)return MosditLetters.open(b,{title:'אישור לימודים',what:'אישורי לימודים',inst:schoolOf(S),count:L.length,sign:true,words:['אישור אחד','אישורים'],note:'הדף לא נשלח לאף אחד. בודקים את הפרטים, מדפיסים וחותמים.'+noid,back,
      page:inst=>L.map(s=>sheet('אישור לימודים',o.to,studies({name:s.name,cls:label(s.g,s.p),year:yn,id:o.id&&valid(s.id)?s.id:'',birth:o.birth?s.birth:'',inst,today,lang:o.lang}),esc))},H);
    const n=Math.round(H.num(o.cols));if(!(n>=0&&n<=12))return toast('עמודות ריקות: מספר מ-0 עד 12');
    const by=new Map();for(const s of L)by.set(cn(s),[...(by.get(cn(s))||[]),s]);
    MosditLetters.open(b,{title:'רשימת כיתה',what:'רשימות כיתה',inst:schoolOf(S),count:by.size,people:L.length,plain:true,words:['רשימה אחת','רשימות','כל אחת'],note:'הרשימה לא נשלחת לאף אחד, ומודפסת לפי מי שלומד היום.'+noid,back,
      page:()=>[...by].map(([k,P])=>`<h2>${o.title.trim()?esc(o.title.trim())+', ':'רשימת תלמידים, '}${k==='בלי כיתה'?k:'כיתה '+esc(k)}</h2><p>שנת הלימודים ${esc(yn)} · ${P.length===1?'תלמיד אחד':P.length+' תלמידים'}</p><div class="scroll"><table class="olist${P.length>30?' many':''}"><thead><tr><th>מס׳</th><th>שם</th>${o.id?'<th>מספר זהות</th>':''}${o.birth?'<th>תאריך לידה</th>':''}${'<th class="oc"><span class="vh">למילוי</span></th>'.repeat(n)}</tr></thead><tbody>${P.map((s,i)=>`<tr><td>${i+1}</td><td>${esc(s.name)}</td>${o.id?`<td><bdi>${valid(s.id)?esc(s.id):''}</bdi></td>`:''}${o.birth?`<td>${s.birth?dmy(s.birth):''}</td>`:''}${'<td></td>'.repeat(n)}</tr>`).join('')}</tbody></table></div>`)},H)}}

/* ---------- staff ---------- */
/* c: what people.js lends: p (the card), e (the employer), pick (the choice of a person), H, today, redraw */
function staff(b,c){const {p,e,pick,H,today,redraw:back}=c,{esc}=H,soon=p.start&&p.start>today,wrong=p.start&&p.end&&p.end<p.start,sc=H.num(p.scope),scope=sc>0&&sc<=200?String(sc):'';
  if(V.p!==p.id)Object.assign(V,{p:p.id,sto:'',slang:'both',sid:false,scope:false});
  const role=V.role[p.id]??p.duties.slice(0,80);
  b.innerHTML=`<div class="panel"><h2>אישור העסקה</h2>${pick}<div class="fl"><label class="f">לכבוד (לא חובה)<input data-o="sto" maxlength="80" value="${esc(V.sto)}" autocomplete="off"></label><label class="f">תפקיד שיודפס (אפשר להשאיר ריק)<input id="orl" maxlength="80" value="${esc(role)}" autocomplete="off"></label><label class="f">נוסח<select data-o="slang">${opts(LANG.map(([k,n])=>[k,n.replace('לומד','מועסק')]),V.slang,esc)}</select></label></div>
     <div class="fl" role="group" aria-label="פרטים שיודפסו">${check('sid','להדפיס מספר זהות',V.sid)}${p.start?check('from','להדפיס תאריך תחילת עבודה',V.from):''}${scope?check('scope','להדפיס היקף משרה',V.scope):''}</div>
     <p class="note">הפרטים נלקחים מהכרטיס של העובד. שכר לא מופיע באישור הזה: אישור על שכר מוציא מי שמכין את התלושים.${p.start?'':' בכרטיס חסר תאריך תחילת עבודה, ולכן הוא לא יופיע.'}${p.end&&p.end>=today?` בכרטיס רשום סיום עבודה ב-${dmy(p.end)}, והוא לא מופיע באישור.`:''}</p>
     ${!p.name||soon||wrong?`<p role="status">${!p.name?'חסר שם בכרטיס העובד.':soon?'לפי הכרטיס העבודה מתחילה ב-'+dmy(p.start)+', ולכן אי אפשר עדיין להוציא אישור.':'בכרטיס תאריך הסיום לפני תאריך ההתחלה. קודם מתקנים אותו.'}</p>`:''}
     <div class="row"><button class="btn" type="button" id="ogo" ${!p.name||soon||wrong?'disabled':''}>הכנה להדפסה</button></div></div>`;
  const $=s=>b.querySelector(s);bind(b,[]);$('#orl').oninput=x=>{V.role[p.id]=x.target.value};
  $('#ogo').onclick=()=>{const o={...V,id:V.sid},r=$('#orl').value.trim(),ok=valid(p.idn);V.sid=false;
    MosditLetters.open(b,{title:'אישור העסקה',what:'אישור העסקה',inst:e.name||school(),instLabel:'שם המעסיק',count:1,sign:true,words:['אישור אחד','אישורים'],note:'הדף לא נשלח לאף אחד. בודקים את הפרטים, מדפיסים וחותמים.'+(o.id&&!ok?' בכרטיס אין מספר זהות תקין, והוא לא יודפס.':''),back,
      page:inst=>[sheet('אישור העסקה',o.sto,work({name:p.name,id:o.id&&ok?p.idn:'',emp:inst,num:inst===e.name?e.num:'',start:o.from?p.start:'',end:p.end,role:r,scope:o.scope?scope:'',today,lang:o.slang}),esc)]},H)}}

window.MosditOffice=Object.freeze({ask(k){V.kind=k},pupils,staff,studies,work,studying,reset(){V=fresh();MosditLetters.reset()}});
})();
