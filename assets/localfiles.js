/* localfiles.js: files kept only in this browser on this device (IndexedDB), never sent to the server.
   Each file is tagged with the signed-in user's id, so another user on the same device does not see it. */
(function(){
const DB='mosdit-files',ST='files';
let dbp=null;
const open=()=>dbp||(dbp=new Promise((res,rej)=>{const r=indexedDB.open(DB,1);
  r.onupgradeneeded=()=>{const s=r.result.createObjectStore(ST,{keyPath:'id'});s.createIndex('uid','uid')};
  /* a browser with no room left may close the database under an open page: the next action opens it again */
  r.onsuccess=()=>{r.result.onclose=()=>{dbp=null};res(r.result)};r.onerror=()=>{dbp=null;rej(r.error)}}));
const begin=async mode=>{try{return (await open()).transaction(ST,mode)}catch(e){if(!e||e.name!=='InvalidStateError')throw e;dbp=null;return (await open()).transaction(ST,mode)}};
const tx=async(mode,fn)=>{const t=await begin(mode);return new Promise((res,rej)=>{const s=t.objectStore(ST);let out;
  Promise.resolve(fn(s,v=>{out=v})).catch(rej);t.oncomplete=()=>res(out);t.onerror=t.onabort=()=>rej(t.error||new Error('not saved'))})};
/* Two tabs of the site: a screen keeps its data in memory, so saving in one tab would write over what the other saved.
   Every write is announced to the other tabs, and a tab that has read the same note is told (event mosdit-changed). */
const read=new Set(),bus=window.BroadcastChannel?new BroadcastChannel('mosdit-notes'):null;
const QUIET=['scope','menu','backup','steps']; // settings of the display, not data
const told=(uid,name)=>{if(bus&&!QUIET.includes(name))bus.postMessage({uid,name})};
if(bus)bus.onmessage=e=>{const d=e.data||{};if(d.name==='*'?[...read].some(k=>k.startsWith(d.uid+':')):read.has(d.uid+':'+d.name))dispatchEvent(new CustomEvent('mosdit-changed'))};
/* Safari cannot keep a Blob in a private window. When it is refused, the bytes themselves are kept, and reading gives a Blob again */
const plain=async({blob,...x})=>({...x,buf:await blob.arrayBuffer()});
const whole=o=>{if(!o||!o.buf)return o;const {buf,...x}=o;return {...x,blob:new Blob([buf],{type:x.mime})}};
const write=async(rows,fn=(s,rows)=>{for(const o of rows)s.put(o)})=>{try{await tx('readwrite',s=>fn(s,rows))}catch(e){const p=await Promise.all(rows.map(plain));await tx('readwrite',s=>fn(s,p))}};
window.LocalFiles={
  available:()=>!!window.indexedDB,
  async add(uid,meta,blob){const id=Date.now().toString(36)+Math.random().toString(36).slice(2,8);
    const o={id,uid,month:meta.month,type:meta.type,name:meta.name,mime:blob.type||'',size:blob.size,ts:Date.now(),blob};
    await write([o]);return id},
  /* small settings kept the same way (month ''), so they go when the user's files are deleted */
  async getNote(uid,name){read.add(uid+':'+name);const o=await this.get(uid,'note:'+uid+':'+name);return o?JSON.parse(await o.blob.text()):null},
  async setNote(uid,name,data){read.add(uid+':'+name);await write([{id:'note:'+uid+':'+name,uid,month:'',type:'note',name,mime:'application/json',size:0,ts:Date.now(),blob:new Blob([JSON.stringify(data)])}]);
    if(window.MosditTrail)MosditTrail.kept(name);told(uid,name)},
  async delNote(uid,name){await this.del(uid,'note:'+uid+':'+name);told(uid,name)},
  async list(uid){return tx('readonly',(s,set)=>{const r=s.index('uid').getAll(uid);r.onsuccess=()=>set((r.result||[]).map(({blob,buf,...x})=>x))})},
  async get(uid,id){return tx('readonly',(s,set)=>{const r=s.get(id);r.onsuccess=()=>set(r.result&&r.result.uid===uid?whole(r.result):null)})},
  async download(uid,id){const f=await this.get(uid,id);if(!f)return;const u=URL.createObjectURL(f.blob),a=document.createElement('a');
    a.href=u;a.download=f.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)},
  async del(uid,id){const o=await this.get(uid,id);if(!o)return;await tx('readwrite',s=>{s.delete(id)})},
  /* for the backup (backup.js): every row of the user with its content, and a write of many rows that is all or nothing.
     rows: {name, note, ts} for a note, or a file with its id. A row of another user is never replaced. */
  async all(uid){return tx('readonly',(s,set)=>{const r=s.index('uid').getAll(uid);r.onsuccess=()=>set((r.result||[]).map(whole))})},
  async putAll(uid,rows,gone){await write(rows.map(x=>'note' in x?{id:'note:'+uid+':'+x.name,uid,month:'',type:'note',name:x.name,mime:'application/json',size:0,ts:x.ts,blob:new Blob([JSON.stringify(x.note)])}:{...x,uid}),(s,all)=>{for(const id of gone||[])s.delete(id);
    for(const o of all){const r=s.get(o.id);r.onsuccess=()=>{if(r.result&&r.result.uid!==uid)s.transaction.abort();else s.put(o)}}});told(uid,'*')},
  async delAll(uid){const fs=await this.list(uid);if(fs.length)await tx('readwrite',s=>{for(const f of fs)s.delete(f.id)});told(uid,'*')}
};
})();
