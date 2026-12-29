/* sheet.js: a small Excel file (xlsx) for every table that leaves the site (exports.js), and the zip that Word files use too.
   A CSV opened in Excel loses the leading zeros of an identity number, reads 1/2/2027 by the computer's own setting and
   opens from left to right. Here every cell says what it is:
   - a number stays a number, and a column with fractions shows two digits after the point;
   - a Date, or text that is a full date (31/12/2026 or 31.12.2026), is a date; text such as 85% is a percentage;
   - any other text stays text exactly as it is: identity numbers, bank accounts, and text that starts with =.
     Text with Hebrew is read from right to left, also when it starts with a number or an English word. */
(function(){
"use strict";
const HEAD='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',NS='http://schemas.openxmlformats.org/',MAIN=NS+'spreadsheetml/2006/main';
/* ---------- zip, without compression ---------- */
const CRC=(()=>{const T=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;T[n]=c}return u=>{let c=~0;for(const b of u)c=T[(c^b)&255]^(c>>>8);return ~c>>>0}})();
function zip(files,type){const te=new TextEncoder(),out=[],dir=[];let at=0;
  const le=(...a)=>{const u=[];for(const [v,n] of a)for(let i=0;i<n;i++)u.push(v>>>(8*i)&255);return new Uint8Array(u)};
  for(const [name,text] of files){const n=te.encode(name),d=te.encode(text),c=CRC(d),m=[[20,2],[0x800,2],[0,2],[0,2],[33,2],[c,4],[d.length,4],[d.length,4],[n.length,2],[0,2]];
    out.push(le([0x04034b50,4],...m),n,d);dir.push(le([0x02014b50,4],[20,2],...m,[0,2],[0,2],[0,2],[0,4],[at,4]),n);at+=30+n.length+d.length}
  const size=dir.reduce((s,x)=>s+x.length,0);
  return new Blob([...out,...dir,le([0x06054b50,4],[0,2],[0,2],[files.length,2],[files.length,2],[size,4],[at,4],[0,2])],{type})}

/* ---------- cells ---------- */
/* text for XML: the characters that a file may not hold are dropped, and _x0041_ is not read as a code */
const xml=s=>String(s).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'').replace(/_(?=x[0-9A-Fa-f]{4}_)/g,'_x005F_').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])).slice(0,32000);
const col=i=>{let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s};
const serial=(y,m,d)=>{const t=Date.UTC(y,m-1,d),x=new Date(t);return y>=1901&&x.getUTCMonth()===m-1&&x.getUTCDate()===d?t/864e5+25569:null};
/* a moment as the clock in Israel showed it */
const IL=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function moment(d){const p={};IL.formatToParts(d).forEach(x=>{p[x.type]=+x.value});const s=serial(p.year,p.month,p.day);return s==null?null:s+(p.hour*60+p.minute)/1440}
const S={gen:0,head:1,text:2,int:3,dec:4,date:5,time:6,pct:7,wrap:8,note:9,heb:10,hebwrap:11};
function kind(v){
  if(v==null||v==='')return null;
  if(typeof v==='number')return Number.isFinite(v)?['n',Math.round((v+Number.EPSILON*v)*1e6)/1e6]:null;
  if(v instanceof Date){const t=Number.isNaN(+v)?null:moment(v);return t==null?null:['time',t]}
  const s=String(v);let m=/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(s);
  if(m){const d=serial(+m[3],+m[2],+m[1]);if(d!=null)return ['date',d]}
  if((m=/^(-?\d{1,6}(?:\.\d+)?)%$/.exec(s)))return ['pct',Math.round(+m[1]*1e6)/1e8];
  return ['s',s]}

/* rows: the first row holds the headings. o.note: a line under the table. o.text: columns that stay text for whatever is
   typed in them later (a form to fill in). o.name: the name of the sheet. */
/* a table is printed one page wide, unless the letters would be too small to read. Then it takes a few pages, with the first columns on each */
const across=wide=>{const w=wide.reduce((s,x)=>s+x,0);return w>230?Math.ceil(w/190):1};
function sheetXml(rows,o){
  const n=Math.max(1,...rows.map(r=>r.length)),K=rows.map((r,i)=>r.map(v=>i?kind(v):v==null||v===''?null:['s',String(v)]));
  const dec=[],wide=[];for(let c=0;c<n;c++){let w=8,d=false;K.forEach((r,i)=>{const k=r[c];if(!k)return;if(k[0]==='n'&&!Number.isInteger(k[1]))d=true;
    const len=k[0]==='s'?Math.max(...k[1].replace(/[\u200c\u200d]/g,'').split('\n').map(x=>x.length)):k[0]==='time'?16:k[0]==='date'?10:k[0]==='pct'?6:String(Math.trunc(k[1])).length*1.3+3;w=Math.max(w,len*(i?1:1.15)+2)});dec.push(d);wide.push(Math.min(60,Math.round(w)))}
  const hold=new Set(o.text||[]),cell=(k,r,c)=>{if(!k)return '';const a=`<c r="${col(c)}${r}"`;
    if(k[0]==='s')return `${a} s="${r===1?S.head:S[(/[א-ת]/.test(k[1])?'heb':'')+(k[1].length>58||k[1].includes('\n')?'wrap':'')||'text']}" t="inlineStr"><is><t xml:space="preserve">${xml(k[1])}</t></is></c>`;
    return `${a} s="${k[0]==='n'?dec[c]?S.dec:S.int:S[k[0]]}"><v>${k[1]}</v></c>`};
  const body=K.map((r,i)=>`<row r="${i+1}">${r.map((k,c)=>cell(k,i+1,c)).join('')}</row>`),end=rows.length+2;
  if(o.note)body.push(`<row r="${end}"><c r="A${end}" s="${S.note}" t="inlineStr"><is><t xml:space="preserve">${xml(o.note)}</t></is></c></row>`);
  const last=`${col(n-1)}${Math.max(1,rows.length)}`;
  return `${HEAD}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${wide.map((w,c)=>`<col min="${c+1}" max="${c+1}" width="${w}" customWidth="1"${hold.has(c)?` style="${S.text}"`:''}/>`).join('')}</cols><sheetData>${body.join('')}</sheetData><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${n>6?'landscape':'portrait'}" fitToWidth="${across(wide)}" fitToHeight="0"/><ignoredErrors><ignoredError sqref="A1:${last}" numberStoredAsText="1"/></ignoredErrors></worksheet>`}
/* the name of a sheet: without the characters that Excel refuses, up to 31 letters, and never the same twice */
function names(L){const used=new Set();return L.map(x=>{const b=String(x||'נתונים').replace(/[\\/?*[\]:]/g,' ').replace(/^[\s']+|[\s']+$/g,'').slice(0,31).trim()||'נתונים';let n=b;
  for(let i=2;used.has(n.toLowerCase());i++)n=b.slice(0,30-String(i).length)+' '+i;used.add(n.toLowerCase());return n})}
const xlsx=(rows,o={})=>pages([{...o,rows}]);
/* L: the sheets of one file, each {rows, name, note, text} as in xlsx */
function pages(L){const N=names(L.map(s=>s.name)).map(n=>xml(n).replace(/"/g,'&quot;')),each=f=>L.map((s,i)=>f(i+1,N[i],s)).join(''),X=L.map(s=>sheetXml(s.rows,s));
  const xf=(num,font=0,extra='')=>`<xf numFmtId="${num}" fontId="${font}" fillId="${font===1?2:0}" borderId="0" xfId="0" applyNumberFormat="1"${font?' applyFont="1" applyFill="1"':''} applyAlignment="1"><alignment vertical="top"${extra}/></xf>`;
  const styles=`${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font><font><sz val="9"/><color rgb="FF666666"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8ECF2"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="12">${xf(0)}${xf(49,1,' horizontal="right" wrapText="1" readingOrder="2"')}${xf(49,0,' horizontal="right"')}${xf(0)}${xf(4)}${xf(164)}${xf(165)}${xf(10)}${xf(49,0,' horizontal="right" wrapText="1"')}${xf(49,2,' horizontal="right" readingOrder="2"')}${xf(49,0,' horizontal="right" readingOrder="2"')}${xf(49,0,' horizontal="right" wrapText="1" readingOrder="2"')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const R=NS+'officeDocument/2006/relationships',P=NS+'package/2006/',CT='application/vnd.openxmlformats-officedocument.spreadsheetml.';
  return zip([
    ['[Content_Types].xml',`${HEAD}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}sheet.main+xml"/>${each(i=>`<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="${CT}worksheet+xml"/>`)}<Override PartName="/xl/styles.xml" ContentType="${CT}styles+xml"/></Types>`],
    ['_rels/.rels',`${HEAD}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml',`${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${R}"><sheets>${each((i,n)=>`<sheet name="${n}" sheetId="${i}" r:id="rId${i}"/>`)}</sheets><definedNames>${each((i,n)=>`<definedName name="_xlnm.Print_Titles" localSheetId="${i-1}">'${n.replace(/'/g,"''")}'!${/fitToWidth="1"/.test(X[i-1])?'':`$A:$C,'${n.replace(/'/g,"''")}'!`}$1:$1</definedName>`)}</definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels',`${HEAD}<Relationships xmlns="${P}relationships">${each(i=>`<Relationship Id="rId${i}" Type="${R}/worksheet" Target="worksheets/sheet${i}.xml"/>`)}<Relationship Id="rId${L.length+1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ...X.map((x,i)=>[`xl/worksheets/sheet${i+1}.xml`,x]),['xl/styles.xml',styles]],CT+'sheet')}

window.MosditSheet=Object.freeze({xlsx,pages,zip});
})();
