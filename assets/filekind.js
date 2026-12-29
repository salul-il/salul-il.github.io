/* filekind.js: what is in a file that the user dropped, by its contents and not by its name (M-231). No screen here.
   Each kind is recognised by the reader of the screen that takes it, so a file is "sure" only when that screen can read it:
     MUCARIM and SACAL: MosditMucarim. מיתר: MitarData. A bank's movements: BankBook. Pupils: MosditStudents.
     A salary cost report: MosditAuditCheck. Suppliers: MosditPayments. A trial balance: TrialBalance.
   When it is not sure, it returns what the file may be, and the user chooses. Nothing is guessed, kept or sent:
   the result holds the kind, months, dates and counts, and never a row of the file. */
(function(){
"use strict";
/* first: the screen reads only the first sheet, with the titles in its first row (top) */
const KINDS={
  mucarim:{name:'מוכרים (MUCARIM)',first:true,top:true},
  sacal:{name:'שכר לימוד (SACAL)',first:true,top:true},
  mitar:{name:'תשלומים ממיתר',first:true,top:true},
  bank:{name:'תנועות בנק'},
  pupils:{name:'מצבת תלמידים',first:true},
  salary:{name:'דוח עלות שכר'},
  suppliers:{name:'ספקים ומוטבים',first:true},
  trial:{name:'מאזן בוחן'},
  staff:{name:'רשימת עובדים'},
  parents:{name:'תשלומי הורים'}};
const SAMPLE=400,TITLES=6;
const flat=v=>String(v??'').replace(/[״”“]/g,'"').replace(/\s+/g,' ').trim();
const quiet=f=>{try{return f()}catch(e){return null}};
const uniq=L=>[...new Set(L)];
/* MM/YYYY in the order of time */
const months=L=>uniq(L.filter(m=>/^\d\d\/\d{4}$/.test(m))).sort((a,b)=>a.slice(3).localeCompare(b.slice(3))||a.localeCompare(b));
const span=(L,show=x=>x)=>!L.length?'':L.length===1?show(L[0]):`${show(L[0])} עד ${show(L[L.length-1])}`;

/* the files of the Ministry: the titles are unlike those of any other file, so the reader's own answer is enough */
const MOE={
  mucarim:(r,H)=>{const L=window.MosditMucarim.mucarim(r,H);return L&&L.length?months(L.map(x=>x.calc)):null},
  sacal:(r,H)=>{const L=window.MosditMucarim.sacal(r,H);return L&&L.length?months(L.map(x=>x.calc)):null},
  mitar:(r,H)=>{const L=window.MitarData.rows(r,H);if(!L||!L.length)return null;const c=L.some(x=>x.cy);return months(L.map(x=>String(c?x.cm:x.m).padStart(2,'0')+'/'+(c?x.cy:x.y)))}};
function moe(rows,H){for(let at=0;at<Math.min(TITLES,rows.length);at++)for(const k in MOE){const M=quiet(()=>MOE[k](at?rows.slice(at):rows,H));
    if(M)return{list:[k],sure:true,at,when:M.length?'חישוב '+span(M):'',n:rows.length-at-1}}
  return null}
function bank(rows,H){const b=quiet(()=>window.BankBook.parse(rows,H));if(!b||!b.rows.length)return null;
  const d=b.rows.map(r=>r.date).sort(),he=x=>x.split('-').reverse().join('/');
  /* the card of an account in the bookkeeping has the same titles. A balance that goes on from row to row is the bank's own */
  const own=b.checked>0&&b.breaks<=b.checked*.05&&!rows.slice(0,10).some(r=>/כרטסת|כרטיס (חשבון|הנהלת)/.test(flat(r.join(' '))));
  return{list:['bank'],sure:own,at:0,when:span(uniq(d),he),n:b.rows.length,why:own?'':b.checked?'היתרה לא נמשכת משורה לשורה, ולכן ייתכן שזו כרטסת מהנהלת החשבונות.':'אין בקובץ יתרות, ולכן אי אפשר לוודא שזה דף בנק.'}}

/* lists of people and of payments share many titles, so they are told apart by all the titles together */
function lists(sheet,rows,H){
  const P=window.MosditPayments,A=window.MosditStudents.ALIAS,out=[];
  const pick=al=>['id','name','last'].map(k=>P.detect(rows,al,k)).sort((a,b)=>b.n-a.n)[0];
  const st=pick(A),sp=P.detect(rows),at=st.at>=0?st.at:sp.at;
  /* titles of the row that has most of them */
  const top=rows.slice(0,15).map((r,i)=>[i,r.filter(c=>{const s=flat(c);return s&&s.length<=60&&!/^[\d.,\/\-₪ ]+$/.test(s)}).length]).sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0];
  const T=(rows[at>=0?at:top?top[0]:0]||[]).map(flat).filter(Boolean),has=re=>T.some(t=>re.test(t));
  const pay=has(/ברוטו|נטו|עלות (ה?מעביד|ה?מעסיק|ה?שכר|כוללת|ה?העסקה)/),job=has(/תפקיד|משרה|השכלה|דרגת שכר|ותק|עובד/),acct=has(/^(קוד |מס(פר)? |שם )?ה?בנק$|סניף|iban/i),sum=has(/סכום|שולם|לתשלום/),kid=has(/תלמיד|ילד/),par=has(/הורה|הורים|שם ה?(אב|אם)|משלם/);
  const n=Math.max(0,rows.length-(at<0?0:at)-1);
  /* the Ministry has more files, and their titles also speak of a beneficiary and an amount */
  if(has(/^(חודש (חישוב|תחולה)|סמל מוטב)$/))return{list:[],sure:false,at,n,why:'זה קובץ ממשרד החינוך, אבל לא מהסוגים שהמסכים קולטים.'};

  const cost=quiet(()=>window.MosditAuditCheck.costReport([sheet]));
  if(cost&&cost.rows.length&&cost.sum&&cost.sum.er>0){const he=x=>x.split('-').reverse().join('/'),is126=/126/.test(rows.slice(0,8).map(r=>r.join(' ')).join(' '));
    return{list:['salary'],sure:has(/עלות/)&&!is126,at:0,when:span(cost.months,he),n:cost.sum.people,who:'עובדים',why:is126?'נראה שזה טופס 126 ולא דוח עלות שכר.':has(/עלות/)?'':'אין בקובץ עמודה של עלות המעסיק.'}}

  const col=st.map.indexOf('cls')>=0?st.map.indexOf('cls'):st.map.indexOf('grade');
  const V=col<0?[]:rows.slice(st.at+1,st.at+61).map(r=>flat(r[col])).filter(Boolean),cls=V.length&&V.filter(v=>window.MosditStudents.klass(v)).length>=V.length*.6;
  if(cls&&!pay&&!job&&!acct){
    if(sum)return{list:['parents','pupils'],sure:false,at,n,why:'יש בקובץ גם כיתות וגם סכומים.'};
    if(st.map.includes('id'))return{list:['pupils','parents'],sure:!par,at,n,who:'שורות',why:par?'יש בקובץ גם שמות של הורים.':''};
    return{list:['pupils','parents'],sure:false,at,n,why:'אין בקובץ מספר זהות.'}}
  if(pay)return{list:['salary','staff'],sure:false,at,n,why:'יש בקובץ שכר, אבל לא זוהתה בו עלות המעסיק.'};
  if(job&&!acct)return{list:['staff'],sure:false,at,n,why:'יש בקובץ עמודות של עובדים.'};
  if(sp.at>=0){const m=sp.map,N=flat(rows[sp.at][m.indexOf('name')]),comp=has(/ספק|מוטב|ח\.?"?פ\.?$|עוסק/),mine=m.includes('iban')||m.includes('account')&&m.includes('bank');
    if(!/חשבון/.test(N)&&(comp||mine)){const who=job||kid;return{list:who?['suppliers','staff']:['suppliers'],sure:!who&&(comp||m.includes('branch')),at:sp.at,n,who:'שורות',why:who?'יש בקובץ פרטי בנק של עובדים או של תלמידים.':''}}
    if(sum)return{list:['suppliers','parents'],sure:false,at:sp.at,n,why:'יש בקובץ שמות וסכומים, ולא כתוב של מי.'}}
  if(st.at>=0)return{list:['pupils','staff','suppliers'],sure:false,at:st.at,n,why:'יש בקובץ שמות ומספרי זהות בלבד.'};
  return null}
function trial(rows,H){const t=quiet(()=>window.TrialBalance.parse(rows,H.findCol));if(!t||t.accounts.length<3)return null;
  const s=rows.slice(0,40).map(r=>flat(r.join(' '))).join(' ');return /מאזן|חשבון|ח-ן|מיון/.test(s)?{list:['trial'],sure:true,at:0,n:t.accounts.length,when:t.year?String(t.year):'',who:'חשבונות'}:null}

/* sheets: [{name, rows}] from H.readBook. {list: kinds, the likely one first; sure; when; n; stop: why the screen cannot
   take the file as it is; sheet: the name of the sheet that was recognised when it is not the first} */
function detect(sheets,H,fileName=''){
  let maybe=null;
  for(let i=0;i<sheets.length&&i<20;i++){const s=sheets[i],few={name:s.name,rows:s.rows.slice(0,SAMPLE)};if(!s.rows.length)continue;
    const r=moe(few.rows,H)&&moe(s.rows,H)||bank(few.rows,H)&&bank(s.rows,H)||trial(few.rows,H)||lists(few,few.rows,H);if(!r)continue;
    const o={when:'',why:'',who:'שורות',stop:'',...r,sheet:i?String(s.name||'').slice(0,60):''};if(o.list[0]==='pupils'||o.list[0]==='suppliers')o.n=Math.max(0,s.rows.length-o.at-1);
    const K=KINDS[o.list[0]];
    if(o.sure){if(i&&K.first)o.stop=`הנתונים נמצאו בגיליון${o.sheet?` „${o.sheet}”`:' אחר'}, והמסך קורא רק את הגיליון הראשון. שמרו את הגיליון הזה בקובץ נפרד ובחרו אותו שוב.`;
      else if(o.at&&K.top)o.stop='מעל שורת הכותרות יש שורות נוספות, והמסך לא יקרא את הקובץ כך. מחקו אותן, או הורידו את הקובץ שוב ממיתר.';
      return o}
    maybe=maybe||o}
  if(maybe)return maybe;
  if(!sheets.some(s=>s.rows.some(r=>r.some(c=>flat(c)))))throw Object.assign(new Error('empty'),{user:'הקובץ ריק.'});
  /* the name of the file is only a hint */
  const k=/mucarim/i.test(fileName)?'mucarim':/sacal/i.test(fileName)?'sacal':'';
  return{list:k?[k]:[],sure:false,at:-1,when:'',n:0,who:'',stop:'',sheet:'',why:k?'לפי השם זה קובץ ממשרד החינוך, אבל הכותרות שלו לא נמצאו.':'הכותרות בקובץ לא מוכרות.'}}
/* reads one file. Any failure comes back as a text for the user */
async function read(file,H){
  const no=why=>({list:[],sure:false,at:-1,when:'',n:0,who:'',sheet:'',why:'',stop:why,none:true}),x=(String(file.name).match(/\.([a-z0-9]+)$/i)||[])[1]||'',e=x.toLowerCase();
  if(e==='mosdit')return no('זה קובץ מוצפן של מוסדית. פותחים אותו במסך שבו הוא נשמר, או במסך הגיבוי.');
  if(e==='pdf')return no('כאן מזהים קובצי אקסל ו-CSV. קובץ PDF בוחרים במסך שלו.');
  if(/^(jpe?g|png|gif|tiff?|bmp|heic|webp|docx?|rtf|zip|rar|7z|eml|msg|pptx?)$/.test(e))return no('כאן מזהים קובצי אקסל ו-CSV בלבד.');
  if(!file.size)return no('הקובץ ריק.');
  try{return detect(await H.readBook(file),H,file.name)}catch(er){return no(er&&er.user||'אי אפשר לקרוא את הקובץ. בדקו שהוא נפתח במחשב, או שמרו אותו מחדש ונסו שוב.')}}
window.MosditFileKind=Object.freeze({KINDS,detect,read});
})();
