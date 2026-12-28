/* notice.js: the notice to an employee about working conditions (חוק הודעה לעובד, תשס״ב-2002), as a Word file or for printing.
   Built once as a list of blocks, and written from it to the screen and to the file. The items and their order follow the
   sample form on the Ministry of Labor's site. The site only prepares the document: nothing is sent to anyone. */
(function(){
"use strict";
const FORM={t:'משרד העבודה, דוגמה לנוסח הודעה לעובד',u:'https://www.gov.il/BlobFolder/generalpage/work-rights-working-conditions-notification/he/workers-rights_admission-to-work_work-rights-working-conditions-notification_Hodaa-Pirot.pdf',d:'נבדק 24.12.2026'};
const BASIS=[['month','משכורת חודשית'],['hour','שכר לפי שעה'],['day','שכר לפי יום'],['week','שכר לפי שבוע'],['piece','שכר לפי תוצאה'],['cap','שכר לפי קיבולת'],['other','אחר']];
const show=d=>d?d.split('-').reverse().join('/'):'',LINE='____________';
const or=v=>String(v??'').trim()||LINE;
const money=v=>{const n=+MosditExport.typed(v).replace(/[₪,\s]/g,'');return n>0?n.toLocaleString('he-IL',{maximumFractionDigits:2})+' ₪':''};
const pct=v=>String(v??'').trim()===''||isNaN(+v)?LINE:+v+'%';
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
  t('היקף המשרה: '+(p.scope&&!MosditExport.comma(p.scope)?p.scope+'%':LINE));
  const pays=p.pays.length?p.pays:[{name:'',var:false,amount:'',when:''}];
  table(['התשלום','קבוע או לא קבוע','סכום או דרך החישוב','מועד התשלום'],pays.map(x=>[or(x.name),x.name?x.var?'לא קבוע':'קבוע':LINE,or(money(x.amount)||x.amount),or(x.when)]));
  if(!p.pays.length)missing.push('רכיבי השכר ומועדי התשלום');else if(p.pays.some(x=>!x.when))missing.push('מועד תשלום לכל רכיב שכר');
  h('7. זמני העבודה');t(`אורך יום העבודה הרגיל: ${or(p.dayh)} שעות. אורך שבוע העבודה הרגיל: ${or(p.weekh)} שעות.`);if(!p.dayh&&!p.weekh)missing.push('אורך יום או שבוע העבודה');
  h('8. יום המנוחה השבועי');t(need(p.rest,'יום המנוחה השבועי'));
  h('9. תשלומים סוציאליים');
  const soc=[];
  if(+p.r.pen||+p.r.rpen)soc.push(['פנסיה',need(p.pfund,'שם קופת הפנסיה'),pct(p.r.pen),`${pct(p.r.rpen)}, ועוד פיצויים ${pct(p.r.sev)}`,need(show(p.pfrom),'תחילת ההפרשה לפנסיה')]);
  if(+p.r.edu||+p.r.redu)soc.push(['קרן השתלמות',need(p.efund,'שם קרן ההשתלמות'),pct(p.r.edu),pct(p.r.redu),need(show(p.efrom),'תחילת ההפרשה לקרן ההשתלמות')]);
  if(!soc.length){soc.push([LINE,LINE,LINE,LINE,LINE]);missing.push('סוג המשרה להפרשות')}
  table(['סוג התשלום','הגוף המקבל ושם התוכנית','הפרשות העובד','הפרשות המעסיק','תחילת התשלום'],soc);
  h('10. הסכם קיבוצי');t(E.union?`ארגון העובדים שהוא צד להסכם הקיבוצי שחל על העובד: ${E.union}. מענו: ${need(E.unionaddr,'מען ארגון העובדים')}`:'ארגון העובדים שהוא צד להסכם קיבוצי שחל על העובד, ומענו (למילוי אם חל הסכם קיבוצי): '+LINE);if(!E.union)missing.push('ארגון העובדים, אם חל הסכם קיבוצי');
  t('הודעה זו אינה הסכם עבודה, אלא הודעת המעסיק על עיקרי תנאי העבודה. אין באמור בהודעה זו כדי לגרוע מכל זכות המוקנית לעובד מכוח כל דין, צו הרחבה, הסכם קיבוצי או חוזה עבודה.');
  B.push({sign:['תאריך: '+(show(p.given)||LINE),'חתימת המעסיק: '+LINE]});
  return {blocks:B,missing:[...new Set(missing)]}}

/* ---------- on the screen ---------- */
const html=(B,esc)=>B.map(b=>b.title?`<h2 class="nt">${esc(b.title)}</h2>`:b.c?`<p class="nc">${esc(b.c)}</p>`:b.h?`<h3>${esc(b.h)}</h3>`:b.p?`<p>${esc(b.p)}</p>`:b.sign?`<p class="ns">${b.sign.map(x=>`<span>${esc(x)}</span>`).join('')}</p>`:
  `<div class="scroll"><table><thead><tr>${b.head.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r=>`<tr>${r.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('');

/* ---------- Word file ---------- */
const X=s=>String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
/* a run is right to left; a part with digits or Latin letters stays in reading order inside it */
const run=(s,o={})=>`<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${o.b?'<w:b/><w:bCs/>':''}<w:sz w:val="${o.z||21}"/><w:szCs w:val="${o.z||21}"/><w:rtl/></w:rPr><w:t xml:space="preserve">${X(s)}</w:t></w:r>`;
const par=(s,o={})=>`<w:p><w:pPr>${o.keep?'<w:keepNext/>':''}<w:bidi/><w:spacing w:before="${o.sb||0}" w:after="${o.sa??80}"/>${o.c?'<w:jc w:val="center"/>':''}</w:pPr>${run(s,o)}</w:p>`;
const tbl=(head,rows)=>{const n=head.length,w=Math.floor(9600/n),cell=(s,b)=>`<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${b?'<w:shd w:val="clear" w:color="auto" w:fill="EDEFF2"/>':''}</w:tcPr>${par(s,{b,sa:20,sb:20,z:19})}</w:tc>`;
  return `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="${w*n}" w:type="dxa"/><w:tblBorders>${['top','left','bottom','right','insideH','insideV'].map(k=>`<w:${k} w:val="single" w:sz="4" w:space="0" w:color="8A8F98"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${w}"/>`.repeat(n)}</w:tblGrid>${[head,...rows].map((r,i)=>`<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map(x=>cell(x,!i)).join('')}</w:tr>`).join('')}</w:tbl>${par('',{sa:40,z:10})}`};
function docXml(B){return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${B.map(b=>b.title?par(b.title,{b:1,z:30,c:1}):b.c?par(b.c,{c:1,z:19,sa:160}):b.h?par(b.h,{b:1,sb:120,sa:40,keep:1}):b.p?par(b.p):b.sign?par(b.sign.join('          '),{sb:360}):tbl(b.head,b.rows)).join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1150" w:bottom="1000" w:left="1150" w:header="500" w:footer="500" w:gutter="0"/><w:bidi/></w:sectPr></w:body></w:document>`}
/* a zip without compression, enough for a small Word file */
const CRC=(()=>{const T=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;T[n]=c}return u=>{let c=~0;for(const b of u)c=T[(c^b)&255]^(c>>>8);return ~c>>>0}})();
function zip(files){const te=new TextEncoder(),out=[],dir=[];let at=0;
  const le=(...a)=>{const u=[];for(const [v,n] of a)for(let i=0;i<n;i++)u.push(v>>>(8*i)&255);return new Uint8Array(u)};
  for(const [name,text] of files){const n=te.encode(name),d=te.encode(text),c=CRC(d),m=[[20,2],[0x800,2],[0,2],[0,2],[33,2],[c,4],[d.length,4],[d.length,4],[n.length,2],[0,2]];
    out.push(le([0x04034b50,4],...m),n,d);dir.push(le([0x02014b50,4],[20,2],...m,[0,2],[0,2],[0,2],[0,4],[at,4]),n);at+=30+n.length+d.length}
  const size=dir.reduce((s,x)=>s+x.length,0);
  return new Blob([...out,...dir,le([0x06054b50,4],[0,2],[0,2],[files.length,2],[files.length,2],[size,4],[at,4],[0,2])],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})}
const docx=B=>zip([
  ['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
  ['_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
  ['word/document.xml',docXml(B)]]);
window.MosditNotice={FORM,BASIS,build,html,docx,due,money,show};
})();
