/* readers.js: reads Excel (xlsx) and PDF files, and photos of a page, in the browser only. Nothing is sent anywhere.
   xlsx is unpacked with the browser's own tools; PDF uses pdf.js (assets/vendor), loaded only when a PDF is chosen. */
(function(){
"use strict";
const fail=(code,msg)=>{const e=new Error(msg);e.code=code;e.user=msg;return e};
const MAX=20*1024*1024;
/* Limits for one file, so that a file built to do harm stops with a message and the tab stays usable (M-185).
   A small file can unpack to gigabytes, or point thousands of times at one long text, so everything is counted
   while it is read: text, cells (with the empty ones between them), rows, sheets, XML tags and time. */
const MAXTEXT=40*1024*1024,MAXCELLS=15e5,MAXCOL=16384,MAXROWS=2e5,MAXSHEETS=300,MAXTAGS=65e5,MAXCELL=5000,MAXMS=30000;
const tooBig=()=>fail('big','הקובץ גדול מדי. שמרו קובץ רק עם הגיליון הדרוש ונסו שוב.');

const slow=()=>fail('slow','קריאת הקובץ נמשכה יותר מדי זמן, ולכן נעצרה. שמרו קובץ רק עם הנתונים הדרושים ונסו שוב.');
const broken=()=>fail('bad','הקובץ פגום ואי אפשר לקרוא אותו.');
/* counts one workbook while it is read. text(s, n) also returns the cell's text: long runs of spaces are
   joined and the text is cut, because later searches in a very long cell can take minutes */
function gauge(){
  let text=0,cells=0,rows=0,sheets=0,n=0;const end=performance.now()+MAXMS;
  return{
    sheet(){if(++sheets>MAXSHEETS)throw tooBig()},
    row(){if(++rows>MAXROWS)throw fail('big',`בקובץ יותר מ-${MAXROWS.toLocaleString('he-IL')} שורות. שמרו קובץ רק עם השורות הדרושות ונסו שוב.`)},
    cells(k){if((cells+=k)>MAXCELLS)throw tooBig();if(++n%2048===0&&performance.now()>end)throw slow()},
    text(s){if((text+=s.length)>MAXTEXT)throw tooBig();return s.length>500?s.replace(/\s{2,}/g,' ').slice(0,MAXCELL):s}}}
/* the browser reads XML and HTML in one go that cannot be stopped, so the number of tags is checked before */
function tags(t){let n=0;for(let i=t.indexOf('<');i>=0;i=t.indexOf('<',i+1))if(++n>MAXTAGS)throw tooBig();return t}
/* lets the page answer in the middle of a long read */
const rest=()=>new Promise(r=>setTimeout(r));

/* the bytes of a chosen file. The size is checked first, so a huge file never fills the memory */
async function bytes(file){if(file.size>MAX)throw fail('big','הקובץ גדול מ-20 MB. שמרו קובץ רק עם הנתונים הדרושים ונסו שוב.');return file.arrayBuffer()}
/* the text of a chosen file that this site made itself, such as a backup */
const textOf=async file=>new TextDecoder().decode(await bytes(file));

/* ---- zip: the files inside, each as a stream of bytes ---- */
function entries(buf){
  const d=new DataView(buf),u=new Uint8Array(buf),out=[];let e=buf.byteLength-22;
  while(e>=0&&d.getUint32(e,true)!==0x06054b50)e--;
  if(e<0)throw broken();
  let p=d.getUint32(e+16,true);const n=d.getUint16(e+10,true);
  for(let i=0;i<n;i++){
    const locked=(d.getUint16(p+8,true)&1)===1,method=d.getUint16(p+10,true),size=d.getUint32(p+20,true),nl=d.getUint16(p+28,true),xl=d.getUint16(p+30,true),cl=d.getUint16(p+32,true),at=d.getUint32(p+42,true);
    out.push({name:new TextDecoder().decode(u.subarray(p+46,p+46+nl)).replace(/^\//,''),locked,method,
      stream(){const s=at+30+d.getUint16(at+26,true)+d.getUint16(at+28,true),b=new Blob([u.subarray(s,s+size)]).stream();return method?b.pipeThrough(new DecompressionStream('deflate-raw')):b}});
    p+=46+nl+xl+cl}
  return out;
}
/* ---- xlsx: a zip of XML files ---- */
function unzip(buf){const out={};let total=0;
  for(const f of entries(buf))out[f.name]=async()=>{
    const rd=f.stream().getReader(),td=new TextDecoder();let t='';
    for(;;){const {done,value}=await rd.read();if(done)return t+td.decode();
      if((total+=value.length)>MAXTEXT){rd.cancel().catch(()=>{});throw tooBig()}
      t+=td.decode(value,{stream:true})}};
  return out;
}
/* is a cell with this number format a date? id: the number of the format, code: its text when the file has one */
const isDate=(id,code)=>code==null?id>=14&&id<=17||id===22||id>=27&&id<=36||id>=50&&id<=58:/[dy]/i.test(String(code).replace(/"[^"]*"|\[[^\]]*\]|\\.|_./g,''));
const MAC=1462; // days between the two ways of Excel to count dates: from 1900, and from 1904 (files of old Macs)
const els=(n,t)=>[...n.getElementsByTagNameNS('*',t)];
const kids=(n,t)=>{const o=[];for(let c=n.firstElementChild;c;c=c.nextElementSibling)if(c.localName===t)o.push(c);return o};
async function xlsx(buf){try{return await workbook(buf)}catch(e){throw e.user?e:broken()}}
async function workbook(buf){
  const G=gauge(),z=unzip(buf),xml=async p=>{if(!z[p])return null;const t=tags(await z[p]());
    if(/<!DOCTYPE/i.test(t.slice(0,2000)))throw broken(); // Excel never writes one; it can only be there to blow up the text
    await rest();return new DOMParser().parseFromString(t,'application/xml')};
  const wb=await xml('xl/workbook.xml');if(!wb)throw fail('type','הקובץ אינו קובץ אקסל מסוג xlsx.');
  /* text of a string item, without phonetic hints */
  const text=n=>els(n,'t').filter(t=>t.parentNode.localName!=='rPh').map(t=>t.textContent).join('');
  const ss=await xml('xl/sharedStrings.xml'),strs=ss?els(ss,'si').map(n=>text(n)):[];
  const rel={},rd=await xml('xl/_rels/workbook.xml.rels');if(rd)els(rd,'Relationship').forEach(r=>{rel[r.getAttribute('Id')]=r.getAttribute('Target')});
  /* a workbook that counts dates from 1904: its dates, and only its dates, are moved to the usual count. Which cells are dates is in the styles */
  const pr=els(wb,'workbookPr')[0],mac=!!pr&&/^(1|true)$/.test(pr.getAttribute('date1904')||''),dates=new Set();
  if(mac){const st=await xml('xl/styles.xml'),own={};if(st){els(st,'numFmt').forEach(f=>{own[f.getAttribute('numFmtId')]=f.getAttribute('formatCode')||''});
    const xf=els(st,'cellXfs')[0];if(xf)kids(xf,'xf').forEach((x,i)=>{const id=x.getAttribute('numFmtId')||'0';if(isDate(+id,own[id]))dates.add(String(i))})}}
  const sheets=[];
  for(const s of els(wb,'sheet')){
    G.sheet();const t=rel[s.getAttribute('r:id')||s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')]||'';
    const doc=await xml(t.startsWith('/')?t.slice(1):'xl/'+t);if(!doc)continue;
    const rows=[],line={},hide=new Set(),errs=[];let dry=0,at=performance.now();
    for(const r of els(doc,'row')){const row=[],cs=kids(r,'c');if(!cs.length)continue;line[r.getAttribute('r')]=rows.length;if(/^(1|true)$/.test(r.getAttribute('hidden')||''))hide.add(row);
      if(performance.now()-at>200){await rest();at=performance.now()}
      G.row();cs.forEach(c=>{const m=/^[A-Z]+/.exec(c.getAttribute('r')||'');let i=row.length;
        if(m)i=[...m[0]].reduce((a,ch)=>a*26+ch.charCodeAt(0)-64,0)-1;
        const v=kids(c,'v')[0],ty=c.getAttribute('t');
        if(i>=MAXCOL)throw tooBig();G.cells(Math.max(1,i+1-row.length));
        while(row.length<i)row.push('');
        row[i]=G.text(ty==='inlineStr'?text(c):!v||ty==='e'?'':ty==='s'?strs[+v.textContent]||'':mac&&(!ty||ty==='n')&&+v.textContent>=1&&dates.has(c.getAttribute('s')||'0')?String(+v.textContent+MAC):v.textContent);
        if(ty==='e'&&v)errs.push([row,i,G.text(v.textContent)]);else if(!(v&&v.textContent)&&ty!=='str'&&ty!=='inlineStr'&&kids(c,'f').length)dry++});
      rows.push(row)}
    /* merged cells, [row, column, last row, last column] in rows. n: how many rows there were, to know that none was removed since */
    const col=a=>[...a].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0)-1,list=[];
    els(doc,'mergeCell').slice(0,20000).forEach(g=>{const m=/^([A-Z]{1,3})(\d+):([A-Z]{1,3})(\d+)$/.exec(g.getAttribute('ref')||'');if(m&&line[m[2]]!=null&&line[m[4]]!=null)list.push([line[m[2]],col(m[1]),line[m[4]],col(m[3])])});
    sheets.push({name:s.getAttribute('name')||'',rows,merges:{n:rows.length,list},hide,errs,dry,out:/idden$/.test(s.getAttribute('state')||'')})}
  return sheets;
}

/* ---- pdf: lines of text with their horizontal position, top to bottom, right to left ---- */
let lib=null;
const PDF='assets/vendor/pdfjs-6.5.438/';
/* items {s,x0,x1,y,h}, y growing upwards, to lines */
function toLines(items,page){
  const lines=[];items.sort((a,b)=>b.y-a.y);let cur=null;
  items.forEach(i=>{if(!cur||cur.y-i.y>Math.min(cur.h,i.h)*.45){cur={y:i.y,h:i.h,page,items:[]};lines.push(cur)}cur.items.push(i)});
  lines.forEach(x=>x.items.sort((a,b)=>b.x0-a.x0));return lines}
/* A PDF may cut one number into pieces ("39351" and "80"). The items of a line go from right to left, and a number does not,
   so pieces that touch are put together here, or the number would be read as another one. A point or a dash alone joins only
   when there are digits on both sides of it: next to one number it belongs to the Hebrew text */
const PIECE=/^[\d.,:\/-]*\d[\d.,:\/-]*$/,FULL=/\d\.\d{2,}$/,POINT=/^[.,:\/-]$/;
function whole(line){
  const L=line.items,out=[],near=(r,l)=>{const g=r.x0-l.x1;return g<=l.h*.05&&g>=-l.h*.3};
  for(let i=0;i<L.length;i++){let r=L[i];
    if(PIECE.test(r.s))for(;;){const a=L[i+1],b=L[i+2];let l=0;
      if(a&&near(r,a)&&PIECE.test(a.s)&&!(FULL.test(a.s)&&FULL.test(r.s)))l=1; // two whole amounts are two columns
      else if(b&&POINT.test(a.s)&&near(r,a)&&PIECE.test(b.s)&&near(a,b))l=2;
      if(!l)break;
      for(;l;l--){const p=L[++i];r={...r,s:p.s+r.s,x0:Math.min(p.x0,r.x0),x1:Math.max(p.x1,r.x1)}}}
    out.push(r)}
  line.items=out;return line}
/* A few MB in a PDF can unpack to gigabytes, and the memory runs out before any time limit is reached. So the packed
   parts are unpacked here first, a piece at a time, only to count them. A part inside a part is counted too.
   Not covered: an encrypted file and the old LZW packing, which are left to the time limit */
async function weigh(u){
  let all=0;const zip=(a,i)=>(a[i]&15)===8&&(a[i]*256+a[i+1])%31===0;
  const size=async(raw,deep,most)=>{let one=0;const keep=[];let p=0;
    /* in small pieces: bytes after the end of the packed data are an error, and it drops what was already unpacked of the same piece */
    const src=new ReadableStream({pull(c){if(p>=raw.length)c.close();else c.enqueue(raw.slice(p,p+=4096))}},{highWaterMark:0}),rd=src.pipeThrough(new DecompressionStream('deflate')).getReader();
    try{for(;;){const {done,value}=await rd.read();if(done)break;one+=value.length;all+=value.length;
      if(one>most||all>MAXPARTS){rd.cancel().catch(()=>{});throw tooBigPdf()}
      if(!keep.length&&(deep>2||!zip(value,0)))keep.off=true;if(!keep.off&&one<=MAX)keep.push(value)}
    }catch(e){if(e.user)throw e} // damaged, or ends early: pdf.js decides
    if(!keep.off&&keep.length&&one<=MAX)await size(new Uint8Array(await new Blob(keep).arrayBuffer()),deep+1,most)};
  const is=(i,w)=>{for(let k=0;k<w.length;k++)if(u[i+k]!==w.charCodeAt(k))return false;return true};
  for(let i=u.indexOf(115);i>=0;i=u.indexOf(115,i+1)){
    if(!is(i,'stream')||u[i-1]===100)continue;let a=i+6;if(u[a]===13)a++;if(u[a]===10)a++;
    let b=a;while((b=u.indexOf(101,b))>=0&&!is(b,'endstream'))b++;if(b<0)b=u.length;
    if(b-a>2048&&zip(u,a)){const head=String.fromCharCode(...u.subarray(Math.max(0,i-600),i));await size(u.subarray(a,b),0,/\/Image\b/.test(head.slice(head.lastIndexOf(' obj')+1))?MAXPICTURE:MAXPART)}i=b}}
/* opt.scan: also read pages that hold only a picture (slow; see ocr.js). opt.progress(done,total) is called for each.
   The file is read in a worker of its own. When a step hangs, or the file holds far more than a report could, the
   worker is shut down and the user gets a message.
   The result carries .blank, the number of pages without text that were not read, and .scanned, the pages that were */
async function pdfLines(buf,opt){
  const o=opt||{};
  await weigh(new Uint8Array(buf));
  if(!lib)lib=import(new URL(PDF+'pdf.min.js',document.baseURI)).then(l=>{
    l.GlobalWorkerOptions.workerSrc=new URL(PDF+'pdf.worker.min.js',document.baseURI).href;return l}).catch(e=>{lib=null;throw e});
  const l=await lib,worker=new l.PDFWorker({verbosity:0}),task=l.getDocument({worker,maxImageSize:MAXPIXELS,data:new Uint8Array(buf.slice(0)),verbosity:0,useWorkerFetch:true,isImageDecoderSupported:false,wasmUrl:new URL(PDF+'wasm/',document.baseURI).href});let lines=[],blank=[],scanned=[],ocr=null,count=0,text=0;
  const end=performance.now()+PDFMS,step=p=>inTime(p,Math.min(STEPMS,end-performance.now()));
  try{const doc=await step(task.promise);
    if(doc.numPages>MAXPAGES)throw fail('big',`בקובץ ${doc.numPages.toLocaleString('he-IL')} עמודים. אפשר לקרוא עד ${MAXPAGES.toLocaleString('he-IL')}. שמרו קובץ רק עם העמודים הדרושים.`);
    for(let n=1;n<=doc.numPages;n++){
      /* some PDF printers write the letter nun as an unrelated Latin letter */
      const found=[],rd=(await step(doc.getPage(n))).streamTextContent().getReader();
      for(;;){const {done,value}=await step(rd.read());if(done)break;
        for(const i of value.items)if(i.str&&i.str.trim()){if(++count>MAXITEMS||(text+=i.str.length)>MAXTEXT/4){rd.cancel().catch(()=>{});throw tooBigPdf()}found.push(i)}}
      const items=found.map(i=>({s:i.str.trim().replace(/\u00f0/g,'נ'),x0:i.transform[4],x1:i.transform[4]+i.width,y:i.transform[5],h:Math.abs(i.transform[3])||i.height||8}));
      if(items.length)lines=lines.concat(toLines(items,n).map(whole));else blank.push(n)}
    if(o.scan&&blank.length){
      if(blank.length>MAXSCAN)throw fail('scanbig',`בקובץ ${blank.length} עמודים סרוקים. אפשר לקרוא עד ${MAXSCAN}. שמרו קובץ רק עם העמודים הדרושים.`);
      try{ocr=await inTime(window.MosditOcr.open(),SCANMS)}catch(e){throw fail('ocr','לא היה אפשר לטעון את זיהוי הטקסט לקבצים סרוקים. בדקו את החיבור לרשת ונסו שוב.')}
      for(const n of blank){if(o.progress)o.progress(scanned.length+1,blank.length);
        const p=await inTime(doc.getPage(n),STEPMS),v0=p.getViewport({scale:1}),v=p.getViewport({scale:Math.min(SCALE,4000/Math.max(v0.width,v0.height))}),c=document.createElement('canvas');c.width=v.width;c.height=v.height;
        const draw=p.render({canvas:c,canvasContext:c.getContext('2d'),viewport:v,background:'#fff'});
        try{await inTime(draw.promise,STEPMS)}catch(e){draw.cancel();throw e}
        const k=1/v.scale;lines=lines.concat(toLines((await inTime(ocr.page(c),SCANMS)).map(i=>({s:i.s,x0:i.x0*k,x1:i.x1*k,y:(c.height-i.y)*k,h:i.h*k,conf:i.conf})),n));
        c.width=c.height=0;scanned.push(n)}
      blank=[];lines.sort((a,b)=>a.page-b.page)}
  }catch(e){throw e&&e.user?e:e&&e.name==='PasswordException'?fail('locked','הקובץ נעול בסיסמה. שמרו אותו בלי סיסמה ונסו שוב.'):broken()}
  finally{task.destroy().catch(()=>{});worker.destroy();if(ocr)ocr.close()}
  lines.blank=blank.length;lines.scanned=scanned;
  return lines;
}
const MAXSCAN=30,SCALE=200/72; // 200 dots per inch
const MAXPAGES=1000,MAXITEMS=5e5,MAXPIXELS=1.5e8,MAXPICTURE=3e8,MAXPART=5e7,MAXPARTS=15e8,STEPMS=30000,PDFMS=120000,SCANMS=120000;
const tooBigPdf=()=>fail('big','בקובץ יש יותר מדי תוכן, ולכן הקריאה נעצרה. שמרו קובץ רק עם העמודים הדרושים ונסו שוב.');
/* the result of p, or a "too slow" error when it does not come in time */
function inTime(p,ms){let t;return Promise.race([p,new Promise((ok,no)=>{t=setTimeout(()=>no(slow()),Math.max(0,ms))})]).finally(()=>clearTimeout(t))}
/* a picture of one page (a photo from a phone): the same lines as pdfLines, always read by ocr.js.
   side: the longer side of the picture that is read, up: how many times a small picture may be enlarged */
async function imageLines(file,{side=4000,up=1}={}){
  if(file.size>MAX)throw fail('big','התמונה גדולה מ-20 MB.');
  let b,ocr;try{b=await createImageBitmap(file)}catch(e){throw fail('bad','אי אפשר לפתוח את התמונה. בחרו קובץ JPG או PNG.')}
  const k=Math.min(up,side/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=Math.round(b.width*k);c.height=Math.round(b.height*k);
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(b,0,0,c.width,c.height);b.close();
  try{ocr=await inTime(window.MosditOcr.open(),SCANMS)}catch(e){throw fail('ocr','לא היה אפשר לטעון את זיהוי הטקסט לתמונות. בדקו את החיבור לרשת ונסו שוב.')}
  try{return toLines((await inTime(ocr.page(c),SCANMS)).map(i=>({...i,y:c.height-i.y})),1)}finally{c.width=c.height=0;ocr.close()}
}

/* what the file really is, by its first bytes (the extension may be wrong) */
function kind(buf){const b=new Uint8Array(buf.slice(0,1024)),s=String.fromCharCode(...b);
  return s.startsWith('PK')?'xlsx':s.includes('%PDF-')?'pdf':b[0]===0xD0&&b[1]===0xCF?'xls':'text'}

window.MosditReaders={isDate,MAC,kind,entries,xlsx,pdfLines,toLines,imageLines,fail,bytes,textOf,gauge,tags,rest,MAX};
/* the text of a Word file, or null for another zip. For the number hidden in a file (exports.js) */
window.MosditReaders.docText=async buf=>{const f=unzip(buf)['word/document.xml'];return f?(await f()).replace(/<[^>]*>/g,''):null};
})();
