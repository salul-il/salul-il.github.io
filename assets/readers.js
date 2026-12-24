/* readers.js: reads Excel (xlsx) and PDF files, and photos of a page, in the browser only. Nothing is sent anywhere.
   xlsx is unpacked with the browser's own tools; PDF uses pdf.js (assets/vendor), loaded only when a PDF is chosen. */
(function(){
"use strict";
const fail=(code,msg)=>{const e=new Error(msg);e.code=code;e.user=msg;return e};
const MAX=20*1024*1024;
/* limits for one workbook: text after unpacking, and cells including the empty ones between them */
const MAXTEXT=40*1024*1024,MAXCELLS=3e6,MAXCOL=16384;
const tooBig=()=>fail('big','הקובץ גדול מדי. שמרו קובץ רק עם הגיליון הדרוש ונסו שוב.');

/* the bytes of a chosen file. The size is checked first, so a huge file never fills the memory */
async function bytes(file){if(file.size>MAX)throw fail('big','הקובץ גדול מ-20 MB. שמרו קובץ רק עם הנתונים הדרושים ונסו שוב.');return file.arrayBuffer()}

/* ---- xlsx: a zip of XML files ---- */
async function unzip(buf){
  const d=new DataView(buf),u=new Uint8Array(buf),out={};let e=buf.byteLength-22,total=0;
  const count=n=>{total+=n;if(total>MAXTEXT)throw tooBig()};
  while(e>=0&&d.getUint32(e,true)!==0x06054b50)e--;
  if(e<0)throw fail('bad','הקובץ פגום ואי אפשר לקרוא אותו.');
  let p=d.getUint32(e+16,true);const n=d.getUint16(e+10,true);
  for(let i=0;i<n;i++){
    const method=d.getUint16(p+10,true),size=d.getUint32(p+20,true),nl=d.getUint16(p+28,true),xl=d.getUint16(p+30,true),cl=d.getUint16(p+32,true),at=d.getUint32(p+42,true);
    out[new TextDecoder().decode(u.subarray(p+46,p+46+nl)).replace(/^\//,'')]=async()=>{
      const s=at+30+d.getUint16(at+26,true)+d.getUint16(at+28,true),raw=u.subarray(s,s+size);
      if(!method){count(raw.length);return new TextDecoder().decode(raw)}
      const rd=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),td=new TextDecoder();let t='';
      for(;;){const {done,value}=await rd.read();if(done)return t+td.decode();
        try{count(value.length)}catch(err){rd.cancel().catch(()=>{});throw err}
        t+=td.decode(value,{stream:true})}};
    p+=46+nl+xl+cl}
  return out;
}
const els=(n,t)=>[...n.getElementsByTagNameNS('*',t)];
async function xlsx(buf){
  const z=await unzip(buf),xml=async p=>z[p]?new DOMParser().parseFromString(await z[p](),'application/xml'):null;
  const wb=await xml('xl/workbook.xml');if(!wb)throw fail('type','הקובץ אינו קובץ אקסל מסוג xlsx.');
  /* text of a string item, without phonetic hints */
  const text=n=>els(n,'t').filter(t=>t.parentNode.localName!=='rPh').map(t=>t.textContent).join('');
  const ss=await xml('xl/sharedStrings.xml'),strs=ss?els(ss,'si').map(text):[];
  const rel={},rd=await xml('xl/_rels/workbook.xml.rels');if(rd)els(rd,'Relationship').forEach(r=>{rel[r.getAttribute('Id')]=r.getAttribute('Target')});
  const sheets=[];let cells=0;
  for(const s of els(wb,'sheet')){
    const t=rel[s.getAttribute('r:id')||s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')]||'';
    const doc=await xml(t.startsWith('/')?t.slice(1):'xl/'+t);if(!doc)continue;
    const rows=[];
    els(doc,'row').forEach(r=>{const row=[];
      els(r,'c').forEach(c=>{const m=/^[A-Z]+/.exec(c.getAttribute('r')||'');let i=row.length;
        if(m)i=[...m[0]].reduce((a,ch)=>a*26+ch.charCodeAt(0)-64,0)-1;
        const v=els(c,'v')[0],ty=c.getAttribute('t');
        if(i>=MAXCOL||(cells+=Math.max(1,i+1-row.length))>MAXCELLS)throw tooBig();
        while(row.length<i)row.push('');
        row[i]=ty==='inlineStr'?text(c):!v||ty==='e'?'':ty==='s'?strs[+v.textContent]||'':v.textContent});
      rows.push(row)});
    sheets.push({name:s.getAttribute('name')||'',rows})}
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
/* opt.scan: also read pages that hold only a picture (slow; see ocr.js). opt.progress(done,total) is called for each.
   The result carries .blank, the number of pages without text that were not read, and .scanned, the pages that were */
async function pdfLines(buf,opt){
  const o=opt||{};
  if(!lib)lib=import(new URL(PDF+'pdf.min.js',document.baseURI)).then(l=>{
    l.GlobalWorkerOptions.workerSrc=new URL(PDF+'pdf.worker.min.js',document.baseURI).href;return l}).catch(e=>{lib=null;throw e});
  const l=await lib,task=l.getDocument({data:new Uint8Array(buf.slice(0)),verbosity:0,useWorkerFetch:true,isImageDecoderSupported:false,wasmUrl:new URL(PDF+'wasm/',document.baseURI).href});let lines=[],blank=[],scanned=[],ocr=null;
  try{const doc=await task.promise;
    for(let n=1;n<=doc.numPages;n++){
      /* some PDF printers write the letter nun as an unrelated Latin letter */
      const items=(await (await doc.getPage(n)).getTextContent()).items.filter(i=>i.str&&i.str.trim())
        .map(i=>({s:i.str.trim().replace(/\u00f0/g,'נ'),x0:i.transform[4],x1:i.transform[4]+i.width,y:i.transform[5],h:Math.abs(i.transform[3])||i.height||8}));
      if(items.length)lines.push(...toLines(items,n));else blank.push(n)}
    if(o.scan&&blank.length){
      if(blank.length>MAXSCAN)throw fail('scanbig',`בקובץ ${blank.length} עמודים סרוקים. אפשר לקרוא עד ${MAXSCAN}. שמרו קובץ רק עם העמודים הדרושים.`);
      try{ocr=await window.MosditOcr.open()}catch(e){throw fail('ocr','לא הצלחתי לטעון את זיהוי הטקסט לקבצים סרוקים. בדקו את החיבור לרשת ונסו שוב.')}
      for(const n of blank){if(o.progress)o.progress(scanned.length+1,blank.length);
        const p=await doc.getPage(n),v0=p.getViewport({scale:1}),v=p.getViewport({scale:Math.min(SCALE,4000/Math.max(v0.width,v0.height))}),c=document.createElement('canvas');c.width=v.width;c.height=v.height;
        await p.render({canvas:c,canvasContext:c.getContext('2d'),viewport:v,background:'#fff'}).promise;
        const k=1/v.scale;lines.push(...toLines((await ocr.page(c)).map(i=>({s:i.s,x0:i.x0*k,x1:i.x1*k,y:(c.height-i.y)*k,h:i.h*k,conf:i.conf})),n));
        c.width=c.height=0;scanned.push(n)}
      blank=[];lines.sort((a,b)=>a.page-b.page)}
  }catch(e){throw e&&e.name==='PasswordException'?fail('locked','הקובץ נעול בסיסמה. שמרו אותו בלי סיסמה ונסו שוב.'):e}
  finally{task.destroy();if(ocr)ocr.close()}
  lines.blank=blank.length;lines.scanned=scanned;
  return lines;
}
const MAXSCAN=30,SCALE=200/72; // 200 dots per inch
/* a picture of one page (a photo from a phone): the same lines as pdfLines, always read by ocr.js */
async function imageLines(file){
  if(file.size>MAX)throw fail('big','התמונה גדולה מ-20 MB.');
  let b,ocr;try{b=await createImageBitmap(file)}catch(e){throw fail('bad','לא הצלחתי לפתוח את התמונה. אפשר לקרוא JPG או PNG.')}
  const k=Math.min(1,4000/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=Math.round(b.width*k);c.height=Math.round(b.height*k);
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(b,0,0,c.width,c.height);b.close();
  try{ocr=await window.MosditOcr.open()}catch(e){throw fail('ocr','לא הצלחתי לטעון את זיהוי הטקסט לתמונות. בדקו את החיבור לרשת ונסו שוב.')}
  try{return toLines((await ocr.page(c)).map(i=>({...i,y:c.height-i.y})),1)}finally{c.width=c.height=0;ocr.close()}
}

/* what the file really is, by its first bytes (the extension may be wrong) */
function kind(buf){const b=new Uint8Array(buf.slice(0,1024)),s=String.fromCharCode(...b);
  return s.startsWith('PK')?'xlsx':s.includes('%PDF-')?'pdf':b[0]===0xD0&&b[1]===0xCF?'xls':'text'}

window.MosditReaders={kind,xlsx,pdfLines,toLines,imageLines,fail,bytes,MAX};
})();
