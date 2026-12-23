/* readers.js: reads Excel (xlsx) and PDF files in the browser only. Nothing is sent anywhere.
   xlsx is unpacked with the browser's own tools; PDF uses pdf.js (assets/vendor), loaded only when a PDF is chosen. */
(function(){
"use strict";
const fail=(code,msg)=>{const e=new Error(msg);e.code=code;e.user=msg;return e};
const MAX=20*1024*1024;

/* ---- xlsx: a zip of XML files ---- */
async function unzip(buf){
  const d=new DataView(buf),u=new Uint8Array(buf),out={};let e=buf.byteLength-22;
  while(e>=0&&d.getUint32(e,true)!==0x06054b50)e--;
  if(e<0)throw fail('bad','הקובץ פגום ואי אפשר לקרוא אותו.');
  let p=d.getUint32(e+16,true);const n=d.getUint16(e+10,true);
  for(let i=0;i<n;i++){
    const method=d.getUint16(p+10,true),size=d.getUint32(p+20,true),nl=d.getUint16(p+28,true),xl=d.getUint16(p+30,true),cl=d.getUint16(p+32,true),at=d.getUint32(p+42,true);
    out[new TextDecoder().decode(u.subarray(p+46,p+46+nl)).replace(/^\//,'')]=async()=>{
      const s=at+30+d.getUint16(at+26,true)+d.getUint16(at+28,true),raw=u.subarray(s,s+size);
      if(!method)return new TextDecoder().decode(raw);
      return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()};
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
  const sheets=[];
  for(const s of els(wb,'sheet')){
    const t=rel[s.getAttribute('r:id')||s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')]||'';
    const doc=await xml(t.startsWith('/')?t.slice(1):'xl/'+t);if(!doc)continue;
    const rows=[];
    els(doc,'row').forEach(r=>{const row=[];
      els(r,'c').forEach(c=>{const m=/^[A-Z]+/.exec(c.getAttribute('r')||'');let i=row.length;
        if(m)i=[...m[0]].reduce((a,ch)=>a*26+ch.charCodeAt(0)-64,0)-1;
        const v=els(c,'v')[0],ty=c.getAttribute('t');
        while(row.length<i)row.push('');
        row[i]=ty==='inlineStr'?text(c):!v||ty==='e'?'':ty==='s'?strs[+v.textContent]||'':v.textContent});
      rows.push(row)});
    sheets.push({name:s.getAttribute('name')||'',rows})}
  return sheets;
}

/* ---- pdf: lines of text with their horizontal position, top to bottom, right to left ---- */
let lib=null;
async function pdfLines(buf){
  if(!lib)lib=import(new URL('assets/vendor/pdfjs-6.5.438/pdf.min.js',document.baseURI)).then(l=>{
    l.GlobalWorkerOptions.workerSrc=new URL('assets/vendor/pdfjs-6.5.438/pdf.worker.min.js',document.baseURI).href;return l}).catch(e=>{lib=null;throw e});
  const l=await lib,task=l.getDocument({data:new Uint8Array(buf),verbosity:0}),lines=[];
  try{const doc=await task.promise;
    for(let n=1;n<=doc.numPages;n++){
      const items=(await (await doc.getPage(n)).getTextContent()).items.filter(i=>i.str&&i.str.trim())
        .map(i=>({s:i.str.trim(),x0:i.transform[4],x1:i.transform[4]+i.width,y:i.transform[5],h:Math.abs(i.transform[3])||i.height||8}));
      items.sort((a,b)=>b.y-a.y);let cur=null;
      items.forEach(i=>{if(!cur||cur.y-i.y>Math.min(cur.h,i.h)*.45){cur={y:i.y,h:i.h,items:[]};lines.push(cur)}cur.items.push(i)})}
  }catch(e){throw e&&e.name==='PasswordException'?fail('locked','הקובץ נעול בסיסמה. שמרו אותו בלי סיסמה ונסו שוב.'):e}
  finally{task.destroy()}
  lines.forEach(x=>x.items.sort((a,b)=>b.x0-a.x0));
  if(!lines.length)throw fail('scan','בקובץ אין טקסט, כנראה כי הוא סרוק. הפיקו אותו מתוכנת הנהלת החשבונות כ-PDF, כאקסל או כ-CSV.');
  return lines;
}

/* what the file really is, by its first bytes (the extension may be wrong) */
function kind(buf){const b=new Uint8Array(buf.slice(0,1024)),s=String.fromCharCode(...b);
  return s.startsWith('PK')?'xlsx':s.includes('%PDF-')?'pdf':b[0]===0xD0&&b[1]===0xCF?'xls':'text'}

window.MosditReaders={kind,xlsx,pdfLines,fail,MAX};
})();
