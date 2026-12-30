/* readfile.js: from a file that the user chose to rows, for every calculator. They reach the calculators through H() in app.js.
   Reuse these, do not write new copies. The formats themselves (xlsx, PDF) are read in readers.js, and an old xls in xls.js. */
(function(){
"use strict";
window.MosditReadFile=({num,nf0})=>{
/* A quote opens a quoted field only at its start, so Hebrew abbreviations with an inner quote mark stay as they are. */
function csv(txt,by=','){const rows=[],G=window.MosditReaders.gauge();let r=[],f='',q=false;
  const cell=()=>{G.cells(1);r.push(G.text(f.replace(/\r$/,'')));f=''},line=()=>{if(r.some(c=>c.trim())){G.row();rows.push(r)}r=[]};
  for(let i=0;i<txt.length;i++){const ch=txt[i];
  if(q){if(ch==='"'){if(txt[i+1]==='"'){f+='"';i++}else q=false}else f+=ch}
  else if(ch==='"'&&!f)q=true;else if(ch===by)cell();else if(ch==='\n'){cell();line()}else f+=ch}
  if(f||r.length){cell();line()}return rows}
/* the character between the columns of a text file: the one that appears most in its first lines, outside quotes */
const sep=t=>{const h=t.split('\n',10).join('\n').replace(/(^|[,;\t])"[^"]*"/g,'$1'),n=c=>h.split(c).length;return [',','\t',';'].reduce((a,c)=>n(c)>n(a)?c:a)};
/* The rows of a file. What is not clear in it (which sheet, hidden rows, the order of the date) is asked first, in bookcheck.js.
   max: the most rows a screen that lists them can show. o.fits(rows): the screen can read this sheet. o.ask false: the first sheet, as it is */
async function readFile(file,max,o={}){const L=await readBook(file),r=o.ask===false?L[0].rows:await window.MosditBookCheck.one(L,o);
  if(max&&r.length>max)throw window.MosditReaders.fail('big',`בקובץ ${nf0.format(r.length)} שורות. במסך הזה אפשר לקלוט עד ${nf0.format(max)}. שמרו קובץ רק עם השורות הדרושות ונסו שוב.`);return r}
/* Every sheet of a file: [{name, rows}]. Excel (xlsx or xls), an HTML table or XML saved as xls, or text
   with commas, tabs or semicolons, in UTF-8, UTF-16 or Windows-1255. */
async function readBook(file,o){const L=(await sheets(file)).map(x=>({...x,rows:MosditExport.strip(x.rows)}));return o&&o.ask?window.MosditBookCheck.each(L):L} // a file that was downloaded from here reads like the original
async function sheets(file){const R=window.MosditReaders,buf=await R.bytes(file),k=R.kind(buf);
  if(k==='xlsx'){const s=await R.xlsx(buf);if(s.some(x=>x.rows.length))return s;throw R.fail('bad','קובץ האקסל ריק.')}
  if(k==='xls'){const s=window.MosditXls.read(buf).filter(x=>x.rows.length);if(s.length)return s;throw R.fail('bad','קובץ האקסל ריק.')}
  if(k==='pdf')throw R.fail('type','כאן צריך קובץ אקסל או CSV, ולא PDF.');
  const b=new Uint8Array(buf,0,Math.min(1000,buf.byteLength)),u16=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':'';
  if(!u16&&b.includes(0))throw R.fail('type','הקובץ אינו קובץ אקסל או CSV, או שהוא אקסל ישן מאוד. פתחו אותו באקסל, שמרו אותו כ-xlsx ונסו שוב.'); // a picture or a program: text has no zero bytes
  let t=new TextDecoder(u16||'utf-8').decode(buf);if(!u16&&t.includes(String.fromCharCode(65533)))t=new TextDecoder('windows-1255').decode(buf);
  t=t.replace(/^\uFEFF/,'');
  /* Excel 2003 XML. A cell may say in which column it is (Index) */
  if(/urn:schemas-microsoft-com:office:spreadsheet/.test(t.slice(0,3000))){const d=new DOMParser().parseFromString(R.tags(t),'application/xml'),G=R.gauge(),all=(n,x)=>[...n.getElementsByTagNameNS('*',x)],at=c=>{for(const a of c.attributes)if(a.localName==='Index')return +a.value-1;return -1};
    const s=all(d,'Worksheet').map(w=>(G.sheet(),{name:[...w.attributes].filter(a=>a.localName==='Name').map(a=>a.value)[0]||'',rows:all(w,'Row').map(r=>{const o=[];all(r,'Cell').forEach(c=>{const i=at(c);while(i>o.length&&i<16384){G.cells(1);o.push('')}G.cells(1);o.push(G.text(all(c,'Data').map(x=>x.textContent.trim()).join(' ')))});if(o.some(Boolean))G.row();return o}).filter(r=>r.some(Boolean))})).filter(x=>x.rows.length);
    if(s.length)return s;throw R.fail('bad','קובץ האקסל ריק או פגום.')}
  if(/<table[\s>]/i.test(t)){const G=R.gauge(),s=[...new DOMParser().parseFromString(R.tags(t),'text/html').querySelectorAll('table')].map(x=>{G.sheet();return{name:'',rows:[...x.rows].map(r=>{G.row();return [...r.cells].map(c=>{G.cells(1);return G.text(c.textContent.trim())})})}});
    if(s.length)return s;throw R.fail('bad','לא נמצאה טבלה בקובץ.')}
  return [{name:'',rows:csv(t,sep(t))}]}
/* Excel serial date (e.g. 45658) -> Date, or null when the text is not a serial number. */
const xlDate=s=>{s=String(s??'').trim();return /^\d{5}(\.\d+)?$/.test(s)?new Date(1899,11,30+Math.floor(+s)):null};
/* Index of the first header in hdr that matches one of names (spaces normalised), or -1. */
const findCol=(hdr,names)=>{for(const n of names){const i=hdr.findIndex(h=>MosditExport.bare(h).replace(/\s+/g,' ').trim()===n);if(i>=0)return i}return -1};
function mk(s){s=String(s||'').trim();let m;const xd=xlDate(s);
  if(xd)return String(xd.getMonth()+1).padStart(2,'0')+'/'+xd.getFullYear();
  if(m=s.match(/^(\d{4})-(\d{1,2})/))return m[2].padStart(2,'0')+'/'+m[1];
  if(m=s.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})/))return m[2].padStart(2,'0')+'/'+(m[3].length===2?'20'+m[3]:m[3]);
  if(m=s.match(/^(\d{1,2})[\/.](\d{4})/))return m[1].padStart(2,'0')+'/'+m[2];return s}
const sacalRows=rows=>{const h=rows[0]||[],si=findCol(h,['סמל מוסד']),sn=findCol(h,['שם מוסד']);return rows.slice(1).map(r=>({inst:si<0?'':String(r[si]||'').trim().replace(/^0+/,''),iname:sn<0?'':String(r[sn]||'').trim(),m:mk(r[10]),cls:(r[11]||'').trim(),trk:(r[12]||'').trim(),st:num(r[15]),h:num(r[16]),cost:num(r[17]),sum:num(r[20])}))};
const mucRows=rows=>rows.slice(1).map(r=>({m:mk(r[1]),code:Math.round(num(r[6])),subj:(r[8]||'').trim(),units:num(r[11]),cost:num(r[13]),sum:num(r[14]),ud:(r[17]||'').trim()}));
return{readFile,readBook,csv,xlDate,findCol,sacalRows,mucRows}};
})();
