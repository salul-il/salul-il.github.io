/* notice.js: the notice to an employee about working conditions (חוק הודעה לעובד, תשס״ב-2002), as a Word file or for printing.
   Built once as a list of blocks, and written from it to the screen and to the file. The items and their order follow the
   sample form on the Ministry of Labor's site. The site only prepares the document: nothing is sent to anyone. */
(function(){
"use strict";
const FORM={t:'משרד העבודה, דוגמה לנוסח הודעה לעובד',u:'https://www.gov.il/BlobFolder/generalpage/work-rights-working-conditions-notification/he/workers-rights_admission-to-work_work-rights-working-conditions-notification_Hodaa-Pirot.pdf',d:'נבדק 24.12.2026'};
const BASIS=[['month','משכורת חודשית'],['hour','שכר לפי שעה'],['day','שכר לפי יום'],['week','שכר לפי שבוע'],['piece','שכר לפי תוצאה'],['cap','שכר לפי קיבולת'],['other','אחר']];
const show=d=>d?d.split('-').reverse().join('/'):'',LINE='____________';
const or=v=>String(v??'').trim()||LINE;
/* numbers as they were typed in the card. 1234,50 and 6,5 are not numbers (agorot are typed with a point), so their place stays empty */
const typed=v=>MosditExport.typed(v),rate=v=>parseFloat(typed(v))||0,
  percent=v=>isNaN(parseFloat(typed(v)))?String(v).trim():rate(v)+'%';
const money=v=>{const n=+typed(v);return n>0?n.toLocaleString('he-IL',{maximumFractionDigits:2})+' ₪':''};
const pct=v=>String(v??'').trim()===''||typed(v)==='NaN'?LINE:percent(v);
/* last day to hand over the notice: 30 days from the first day of work, 7 for a worker under 18 */
function due(start,young){if(!/^\d{4}-\d\d-\d\d$/.test(start||''))return '';const d=new Date(start+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+(young?7:30));return d.toISOString().slice(0,10)}

/* E: the employer. p: one staff record. Returns {blocks, missing}. A missing detail is left as a line to fill by hand. */
function build(E,p){
  const missing=[],need=(v,n)=>{if(!String(v??'').trim())missing.push(n);return or(v)},addr=[p.street,p.city,p.zip].filter(Boolean).join(', '),B=[];
  const h=t=>B.push({h:t}),t=x=>B.push({p:x}),table=(head,rows)=>B.push({head,rows});
  B.push({title:'הודעה לעובד בדבר תנאי עבודה'});
  B.push({c:'לפי חוק הודעה לעובד ולמועמד לעבודה (תנאי עבודה והליכי מיון וקבלה לעבודה), התשס״ב-2002'});
  h('1. המעסיק והעובד');
  table(['','שם','מספר מזהה','מען'],[['המעסיק',need(E.name,'שם המעסיק'),need(E.num,'מספר התאגיד של המעסיק'),need(E.addr,'מען המעסיק')],['העובד',need(p.name,'שם העובד'),need(p.idn,'מספר הזהות של העובד'),need(addr,'מען העובד')]]);
  h('2. תחילת העבודה ותקופתה');
  t('תאריך תחילת העבודה: '+need(show(p.start),'תאריך תחילת העבודה'));
  t(p.fixed?`תקופת חוזה העבודה: מיום ${or(show(p.start))} עד יום ${need(show(p.end),'תאריך סיום החוזה')}`:'תקופת חוזה העבודה אינה קצובה.');
  h('3. תפקידיו העיקריים של העובד');t(need(p.duties,'תיאור התפקיד'));
  h('4. הממונה הישיר');t('שם הממונה הישיר, או תואר תפקידו: '+need(p.boss,'הממונה הישיר'));
  h('5. הבסיס שלפיו משולם השכר');t(p.basis==='other'?need(p.basisx,'בסיס השכר'):(BASIS.find(x=>x[0]===p.basis)||BASIS[0])[1]);
  h('6. שכר העבודה');
  if(p.rank||p.grade)t(`דירוג: ${or(p.rank)}. דרגה: ${or(p.grade)}.${p.sen?` ותק: ${p.sen}.`:''}`);
  t('סך השכר הקבוע, ברוטו: '+need(money(p.gross),'השכר הקבוע'));
  t('היקף המשרה: '+pct(p.scope));
  const pays=p.pays.length?p.pays:[{name:'',var:false,amount:'',when:''}];
  table(['התשלום','קבוע או לא קבוע','סכום או דרך החישוב','מועד התשלום'],pays.map(x=>[or(x.name),x.name?x.var?'לא קבוע':'קבוע':LINE,or(money(x.amount)||x.amount),or(x.when)]));
  if(!p.pays.length)missing.push('רכיבי השכר ומועדי התשלום');else if(p.pays.some(x=>!x.when))missing.push('מועד תשלום לכל רכיב שכר');
  h('7. זמני העבודה');t(`אורך יום העבודה הרגיל: ${or(p.dayh)} שעות. אורך שבוע העבודה הרגיל: ${or(p.weekh)} שעות.`);if(!p.dayh&&!p.weekh)missing.push('אורך יום או שבוע העבודה');
  h('8. יום המנוחה השבועי');t(need(p.rest,'יום המנוחה השבועי'));
  h('9. תשלומים סוציאליים');
  const soc=[];
  if(rate(p.r.pen)||rate(p.r.rpen))soc.push(['פנסיה',need(p.pfund,'שם קופת הפנסיה'),pct(p.r.pen),`${pct(p.r.rpen)}, ועוד פיצויים ${pct(p.r.sev)}`,need(show(p.pfrom),'תחילת ההפרשה לפנסיה')]);
  if(rate(p.r.edu)||rate(p.r.redu))soc.push(['קרן השתלמות',need(p.efund,'שם קרן ההשתלמות'),pct(p.r.edu),pct(p.r.redu),need(show(p.efrom),'תחילת ההפרשה לקרן ההשתלמות')]);
  if(!soc.length){soc.push([LINE,LINE,LINE,LINE,LINE]);missing.push('סוג המשרה להפרשות')}
  table(['סוג התשלום','הגוף המקבל ושם התוכנית','הפרשות העובד','הפרשות המעסיק','תחילת התשלום'],soc);
  h('10. הסכם קיבוצי');t(E.union?`ארגון העובדים שהוא צד להסכם הקיבוצי שחל על העובד: ${E.union}. מענו: ${need(E.unionaddr,'מען ארגון העובדים')}`:'ארגון העובדים שהוא צד להסכם קיבוצי שחל על העובד, ומענו (למילוי אם חל הסכם קיבוצי): '+LINE);if(!E.union)missing.push('ארגון העובדים, אם חל הסכם קיבוצי');
  t('הודעה זו אינה הסכם עבודה, אלא הודעת המעסיק על עיקרי תנאי העבודה. אין באמור בהודעה זו כדי לגרוע מכל זכות המוקנית לעובד מכוח כל דין, צו הרחבה, הסכם קיבוצי או חוזה עבודה.');
  B.push({sign:['תאריך: '+(show(p.given)||LINE),'חתימת המעסיק: '+LINE]});
  return {blocks:B,missing:[...new Set(missing)]}}

/* ---------- a change in the terms (section 3 of the law) ---------- */
/* items: the terms of the notice one by one, {k, l: label, v: text, f: the fields it is made of}. Details that the worker gives (name, number,
   address) are not terms. A pay component is known by its name; two with the same name are told apart by their order. */
const LAW={t:'סעיף 3 לחוק הודעה לעובד',u:'https://www.efraty.com/?p=963',d:'נבדק 25.12.2026'};
const FIELDS={text:['rank','grade','sen','pfund','efund','scope','gross','duties','boss','basisx','dayh','weekh','rest'],date:['start','end','pfrom','efrom'],emp:['name','num','addr','union','unionaddr']};
const payKeys=L=>{const n={};return L.map(x=>{const k=x.name.trim()||'רכיב בלי שם';n[k]=(n[k]||0)+1;return 'pay:'+k+(n[k]>1?` (${n[k]})`:'')})};
function items(E,p){
  const I=[],a=(k,l,v,f)=>I.push({k,l,v:String(v||'').trim(),f:f||[k]}),per=v=>String(v??'').trim()===''||typed(v)==='NaN'?'':percent(v),hours=v=>v?v+' שעות':'';
  a('e.name','שם המעסיק',E.name);a('e.num','מספר התאגיד של המעסיק',E.num);a('e.addr','מען המעסיק',E.addr);
  a('start','תאריך תחילת העבודה',show(p.start));a('term','תקופת החוזה',p.fixed?`תקופה קצובה${p.end?', עד '+show(p.end):''}`:'תקופה שאינה קצובה',['fixed','end']);
  a('duties','תפקידים עיקריים',p.duties);a('boss','הממונה הישיר',p.boss);
  a('basis','הבסיס שלפיו משולם השכר',p.basis==='other'?p.basisx:(BASIS.find(x=>x[0]===p.basis)||BASIS[0])[1],['basis','basisx']);
  a('rank','דירוג, דרגה וותק',[p.rank,p.grade&&'דרגה '+p.grade,p.sen&&'ותק '+p.sen].filter(Boolean).join(', '),['rank','grade','sen']);
  a('gross','השכר הקבוע, ברוטו לחודש',money(p.gross)||p.gross);a('scope','היקף המשרה',per(p.scope));
  const K=payKeys(p.pays);p.pays.forEach((x,i)=>a(K[i],'רכיב שכר: '+K[i].slice(4),[money(x.amount)||x.amount,x.var?'לא קבוע':'קבוע',x.when&&'מועד התשלום: '+x.when].filter(Boolean).join(', ')));
  a('dayh','אורך יום העבודה הרגיל',hours(p.dayh));a('weekh','אורך שבוע העבודה הרגיל',hours(p.weekh));a('rest','יום המנוחה השבועי',p.rest);
  const soc=(n,fund,from,w,R)=>{a(fund,n+': הגוף המקבל',p[fund]);a(fund+'%',n+': אחוזי ההפרשה',[w,...R].some(x=>rate(p.r[x[0]]))?[w,...R].map(x=>`${x[1]} ${per(p.r[x[0]])||'0%'}`).join(', '):'',[w,...R].map(x=>'r.'+x[0]));a(from,n+': תחילת ההפרשה',show(p[from]))};
  soc('פנסיה','pfund','pfrom',['pen','עובד'],[['rpen','מעסיק'],['sev','פיצויים']]);soc('קרן השתלמות','efund','efrom',['edu','עובד'],[['redu','מעסיק']]);
  a('union','ארגון העובדים, אם חל הסכם קיבוצי',[E.union,E.union&&E.unionaddr].filter(Boolean).join(', '),['e.union','e.unionaddr']);
  return I}
/* the terms as they were handed over: a copy of the fields, never the text, so that a new wording is not a change in the terms */
function snap(E,p,on){const q={fixed:!!p.fixed,basis:p.basis,r:{...p.r},pays:p.pays.map(x=>({...x}))},e={};for(const k of [...FIELDS.text,...FIELDS.date])q[k]=p[k]||'';for(const k of FIELDS.emp)e[k]=E[k]||'';return {on,p:q,e}}
/* what differs between what was handed over (s) and today: [{k, l, was, now}] */
function diff(s,E,p){const old=items(s.e,s.p),now=items(E,p),O=new Map(old.map(x=>[x.k,x])),N=new Set(now.map(x=>x.k)),L=[];
  for(const x of now){const o=O.get(x.k);if(!o)L.push({k:x.k,l:x.l,was:'לא שולם',now:x.v||LINE});else if(o.v!==x.v)L.push({k:x.k,l:x.l,was:o.v||'לא נרשם',now:x.v||(x.k.startsWith('pay:')?LINE:'לא רשום')})}
  for(const o of old)if(!N.has(o.k))L.push({k:o.k,l:o.l,was:o.v||LINE,now:'לא משולם עוד'});return L}
/* after a notice of a change: today's terms, except for the changes that were left out of it. Those are still to be told */
function told(s,E,p,on,skip){const n=snap(E,p,on),F=new Map([...items(s.e,s.p),...items(E,p)].map(x=>[x.k,x.f])),pays=[];
  for(const k of skip){if(k.startsWith('pay:')){pays.push(k);continue}for(const f of F.get(k)||[]){const [a,b]=f.split('.');if(!b)n.p[a]=s.p[a];else if(a==='e')n.e[b]=s.e[b];else n.p.r[b]=s.p.r[b]}}
  if(pays.length){const A=payKeys(s.p.pays),B=payKeys(n.p.pays);n.p.pays=n.p.pays.filter((x,i)=>!pays.includes(B[i])).concat(s.p.pays.filter((x,i)=>pays.includes(A[i])))}
  return n}
/* the document. rows: [{l, was, now}]. o.on: the day of the earlier notice, o.from: when the change begins, o.given: the date on this one */
function change(E,p,rows,o){
  const missing=[],B=[],need=(v,n)=>{if(!String(v??'').trim())missing.push(n);return or(v)};
  B.push({title:'הודעה לעובד על שינוי בתנאי העבודה'},{c:'לפי סעיף 3 לחוק הודעה לעובד ולמועמד לעבודה (תנאי עבודה והליכי מיון וקבלה לעבודה), התשס״ב-2002'},{h:'1. המעסיק והעובד'},
    {head:['','שם','מספר מזהה'],rows:[['המעסיק',need(E.name,'שם המעסיק'),need(E.num,'מספר התאגיד של המעסיק')],['העובד',need(p.name,'שם העובד'),need(p.idn,'מספר הזהות של העובד')]]},
    {h:'2. מה השתנה'},{p:'השינוי חל מיום: '+need(show(o.from),'תאריך תחילת השינוי')},
    {head:['הפרט','לפני השינוי','אחרי השינוי'],rows:rows.length?rows.map(x=>[x.l,or(x.was),or(x.now)]):[[LINE,LINE,LINE]]});
  if(!rows.length)missing.push('מה השתנה');if(rows.some(x=>!String(x.was).trim()))missing.push('מה היה לפני השינוי');
  B.push({p:`הודעה זו מתייחסת רק לפרטים שבטבלה, ומצטרפת להודעה על תנאי העבודה${o.on?' מיום '+show(o.on):' שנמסרה לעובד'}.`},
    {p:'הודעה זו אינה הסכם עבודה, אלא הודעת המעסיק על השינוי. אין באמור בה כדי לגרוע מכל זכות המוקנית לעובד מכוח כל דין, צו הרחבה, הסכם קיבוצי או חוזה עבודה.'},{sign:['תאריך: '+(show(o.given)||LINE),'חתימת המעסיק: '+LINE]});
  return {blocks:B,missing}}

/* ---------- on the screen ---------- */
const html=(B,esc)=>B.map(b=>b.title?`<h2 class="nt">${esc(b.title)}</h2>`:b.c?`<p class="nc">${esc(b.c)}</p>`:b.h?`<h3>${esc(b.h)}</h3>`:b.p?`<p>${esc(b.p)}</p>`:b.sign?`<p class="ns">${b.sign.map(x=>`<span>${esc(x)}</span>`).join('')}</p>`:
  `<div class="scroll"><table><thead><tr>${b.head.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r=>`<tr>${r.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('');

/* ---------- Word file ---------- */
const X=s=>String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
/* a run is right to left; a part with digits or Latin letters stays in reading order inside it. A run without Hebrew,
   such as an amount or a date, is left to right, so that a minus stays in front of its number */
const run=(s,o={})=>`<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${o.b?'<w:b/><w:bCs/>':''}<w:sz w:val="${o.z||21}"/><w:szCs w:val="${o.z||21}"/>${/\d/.test(s)&&!/[א-ת]/.test(s)?'':'<w:rtl/>'}</w:rPr><w:t xml:space="preserve">${X(s)}</w:t></w:r>`;
const par=(s,o={})=>`<w:p><w:pPr>${o.keep?'<w:keepNext/>':''}<w:bidi/><w:spacing w:before="${o.sb||0}" w:after="${o.sa??80}"/>${o.c?'<w:jc w:val="center"/>':''}</w:pPr>${run(s,o)}</w:p>`;
const tbl=(head,rows,all)=>{const n=head.length,w=Math.floor(all/n),cell=(s,b)=>`<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${b?'<w:shd w:val="clear" w:color="auto" w:fill="EDEFF2"/>':''}</w:tcPr>${par(s,{b,sa:20,sb:20,z:19})}</w:tc>`;
  return `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="${w*n}" w:type="dxa"/><w:tblBorders>${['top','left','bottom','right','insideH','insideV'].map(k=>`<w:${k} w:val="single" w:sz="4" w:space="0" w:color="8A8F98"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${w}"/>`.repeat(n)}</w:tblGrid>${[head,...rows].map((r,i)=>`<w:tr><w:trPr><w:cantSplit/>${i?'':'<w:tblHeader/>'}</w:trPr>${r.map(x=>cell(x,!i)).join('')}</w:tr>`).join('')}</w:tbl>${par('',{sa:40,z:10})}`};
/* wide: the page lies on its side, for a table with many columns */
function docXml(B,wide){return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${B.map(b=>b.title?par(b.title,{b:1,z:30,c:1}):b.c?par(b.c,{c:1,z:19,sa:160}):b.h?par(b.h,{b:1,sb:120,sa:40,keep:1}):b.p?par(b.p):b.sign?par(b.sign.join('          '),{sb:360}):tbl(b.head,b.rows,wide?14500:9600)).join('')}<w:sectPr>${wide?'<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>':'<w:pgSz w:w="11906" w:h="16838"/>'}<w:pgMar w:top="1000" w:right="1150" w:bottom="1000" w:left="1150" w:header="500" w:footer="500" w:gutter="0"/><w:bidi/></w:sectPr></w:body></w:document>`}
const docx=(B,wide)=>window.MosditSheet.zip([
  ['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
  ['_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
  ['word/document.xml',docXml(B,wide)]],'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
window.MosditNotice={FORM,LAW,FIELDS,BASIS,build,items,snap,diff,told,change,html,docx,due,money,show};
})();
