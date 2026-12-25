/* xls.js: reads the old Excel format (xls, BIFF8 and the earlier BIFF5) in the browser only. Banks still export it.
   Values only: no formatting, formulas are taken by their saved result. Returns the same shape as MosditReaders.xlsx. */
(function(){
"use strict";
const fail=(m)=>window.MosditReaders.fail('xls',m),BAD='הקובץ פגום ואי אפשר לקרוא אותו.',LOCKED='הקובץ נעול בסיסמה. שמרו אותו בלי סיסמה ונסו שוב.';
const FREE=0xFFFFFFFA; // sector numbers from here up are markers, not sectors

/* the workbook stream out of the compound file */
function stream(buf){
  const d=new DataView(buf),u=new Uint8Array(buf),size=1<<d.getUint16(30,true),mini=1<<d.getUint16(32,true),at=n=>(n+1)*size;
  if(size!==512&&size!==4096||mini!==64)throw fail(BAD);
  const nums=(n)=>Array.from({length:size/4},(_,i)=>d.getUint32(at(n)+i*4,true));
  let difat=Array.from({length:109},(_,i)=>d.getUint32(76+i*4,true)),next=d.getUint32(68,true),guard=0;
  while(next<FREE&&guard++<1000){const s=nums(next);next=s.pop();difat=difat.concat(s)}
  const fat=[];[...new Set(difat)].filter(n=>n<FREE).forEach(n=>{for(const x of nums(n))fat.push(x)});
  const chain=(n,table)=>{const o=[];while(n<FREE){if(o.length>table.length||o.length*mini>buf.byteLength)throw fail(BAD);o.push(n);n=table[n]}return o};
  const join=(ns,start,len,src)=>{const o=new Uint8Array(ns.length*len);ns.forEach((n,i)=>o.set(src.subarray(start(n),start(n)+len),i*len));return o};
  const big=n=>join(chain(n,fat),at,size,u);
  const dir=big(d.getUint32(48,true)),dd=new DataView(dir.buffer),files={},all=[];let root=null;
  for(let p=0;p+128<=dir.length;p+=128){const nl=dd.getUint16(p+64,true);if(!nl)continue;
    const e={start:dd.getUint32(p+116,true),size:dd.getUint32(p+120,true)};if(dir[p+66]===5)root={...e,child:dd.getUint32(p+76,true)};
    all[p/128]={...e,name:new TextDecoder('utf-16le').decode(dir.subarray(p,p+nl-2)).toLowerCase(),next:[dd.getUint32(p+68,true),dd.getUint32(p+72,true)]}}
  /* A file put inside a cell brings a workbook of its own, in a folder. The workbook of the file itself is at the top */
  const seen=new Set(),todo=root?[root.child]:[];
  while(todo.length){const n=todo.pop(),e=all[n];if(!e||seen.has(n))continue;seen.add(n);files[e.name]=e;todo.push(...e.next)}
  if(files.encryptedpackage)throw fail(LOCKED);
  const f=files.workbook||files.book;if(!f)throw fail('הקובץ אינו חוברת אקסל.');
  if(f.size>=d.getUint32(56,true))return big(f.start).slice(0,f.size);
  const mf=big(d.getUint32(60,true)),md=new DataView(mf.buffer),mt=Array.from({length:mf.length/4},(_,i)=>md.getUint32(i*4,true));
  return join(chain(f.start,mt),n=>n*mini,mini,big(root.start)).slice(0,f.size);
}

/* text that may continue over several records; each continuation repeats the width flag */
function strings(parts,count){
  let i=0,p=0;const out=[];
  const skipEnd=()=>{while(i<parts.length&&p>=parts[i].length){p-=parts[i].length;i++}};
  const byte=()=>{skipEnd();if(i>=parts.length)throw fail(BAD);return parts[i][p++]},u16=()=>byte()|byte()<<8,u32=()=>u16()+u16()*65536;
  for(let n=0;n<count;n++){
    const len=u16(),fl=byte(),runs=fl&8?u16():0,ext=fl&4?u32():0;let wide=fl&1,s='',left=len;
    while(left>0){if(p>=parts[i].length){i++;p=0;if(i>=parts.length)throw fail(BAD);wide=parts[i][p++]&1}
      s+=String.fromCharCode(wide?parts[i][p]|parts[i][p+1]<<8:parts[i][p]);p+=wide?2:1;left--}
    p+=runs*4+ext;out.push(s)}
  return out;
}
const rk=v=>{let n;if(v&2)n=v>>2;else{const d=new DataView(new ArrayBuffer(8));d.setInt32(0,v&~3);n=d.getFloat64(0)}return v&1?n/100:n};

function read(buf){
  const G=window.MosditReaders.gauge();let b;try{b=stream(buf)}catch(e){throw e.user?e:fail(BAD)}
  const d=new DataView(b.buffer,b.byteOffset,b.byteLength),recs=[];
  for(let p=0;p+4<=b.length;){const t=d.getUint16(p,true),n=d.getUint16(p+2,true);if(p+4+n>b.length)break;recs.push({t,p:p+4,n,at:p});p+=4+n}
  const ver=recs.length&&recs[0].t===0x809?d.getUint16(recs[0].p,true):0,old=ver===0x500;
  if(ver!==0x600&&!old)throw fail('קובץ אקסל ישן מאוד. פתחו אותו ושמרו בשם כ-xlsx.');
  if(recs.some(r=>r.t===0x2F))throw fail(LOCKED);
  /* before BIFF8, text is one byte a letter in the code page of the file */
  const page=recs.find(r=>r.t===0x42),cp=page?d.getUint16(page.p,true):1255;let dec;try{dec=new TextDecoder('windows-'+cp)}catch(e){dec=new TextDecoder('windows-1255')}
  const bytes=(p,n)=>dec.decode(b.subarray(p,p+n)),more=i=>{const o=[];for(let j=i+1;recs[j]&&recs[j].t===0x3C;j++)o.push(b.subarray(recs[j].p,recs[j].p+recs[j].n));return o}, // a long text goes on in the records after it
    text=(p,end,rest)=>old?bytes(p+2,Math.min(d.getUint16(p,true),end-p-2)):strings([b.subarray(p,end),...(rest||[])],1)[0];
  try{
    const names=[];let sst=[];
    recs.forEach((r,i)=>{
      if(r.t===0x85&&!b[r.p+5]){const l=b[r.p+6],w=b[r.p+7]&1;names.push({at:d.getUint32(r.p,true),name:old?bytes(r.p+7,l):new TextDecoder(w?'utf-16le':'latin1').decode(b.subarray(r.p+8,r.p+8+l*(w?2:1)))})}
      if(r.t===0xFC)sst=strings([b.subarray(r.p+8,r.p+r.n),...more(i)],d.getUint32(r.p+4,true))});
    const start=new Map();recs.forEach((r,i)=>{if(r.t===0x809)start.set(r.at,i)});
    return names.map(s=>{G.sheet();
      const rows=[];let i=start.has(s.at)?start.get(s.at):-1,depth=0,wait=null;
      const put=(r,c,v)=>{if(c>255)return;if(!rows[r]){G.row();rows[r]=[]}const row=rows[r];G.cells(Math.max(1,c+1-row.length));while(row.length<c)row.push('');row[c]=G.text(typeof v==='number'?String(v):v)};
      if(i<0)return{name:s.name,rows};
      for(;i<recs.length;i++){const r=recs[i],p=r.p;
        if(r.t===0x809){depth++;continue}
        if(r.t===0x0A){if(!--depth)break;continue}
        if(depth!==1)continue; // a chart inside the sheet
        const row=r.n>=4?d.getUint16(p,true):0,col=r.n>=4?d.getUint16(p+2,true):0;
        if(r.t===0xFD)put(row,col,sst[d.getUint32(p+6,true)]||'');
        else if(r.t===0x203)put(row,col,d.getFloat64(p+6,true));
        else if(r.t===0x27E)put(row,col,rk(d.getInt32(p+6,true)));
        else if(r.t===0xBD)for(let k=0;k<(r.n-6)/6;k++)put(row,col+k,rk(d.getInt32(p+6+k*6,true)));
        else if(r.t===0x06){if(d.getUint16(p+12,true)!==0xFFFF)put(row,col,d.getFloat64(p+6,true));else if(b[p+6]===0)wait=[row,col]}
        else if(r.t===0x207&&wait){put(wait[0],wait[1],text(p,p+r.n,more(i)));wait=null}
        else if(r.t===0x204||r.t===0xD6)put(row,col,text(p+6,p+r.n,more(i)))}
      /* empty rows are dropped, as in xlsx files */
      return{name:s.name,rows:rows.filter(Boolean)}});
  }catch(e){throw e.user?e:fail(BAD)}
}
window.MosditXls={read};
})();
