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
  Promise.resolve(fn(s,v=>{out=v})).catch(rej);t.oncomplete=()=>res(out);t.onerror=t.onabort=e=>rej(t.error||e.target.error||new Error('not saved'))})};
/* Two tabs of the site: a screen keeps its data in memory, so saving in one tab would write over what the other saved.
   Every write is announced to the other tabs, and a tab that has read the same note is told (event mosdit-changed). */
const read=new Set(),bus=window.BroadcastChannel?new BroadcastChannel('mosdit-notes'):null;
const QUIET=['scope','menu','backup','steps']; // settings of the display, not data
const told=(uid,name)=>{if(bus&&!QUIET.includes(name))bus.postMessage({uid,name})};
if(bus)bus.onmessage=e=>{const d=e.data||{};if(d.name==='*'?[...read].some(k=>k.startsWith(d.uid+':')):read.has(d.uid+':'+d.name))dispatchEvent(new CustomEvent('mosdit-changed'))};
/* Safari cannot keep a Blob in a private window. There the bytes themselves are kept, and reading gives a Blob again.
   It is tried once, in a database of its own that is then deleted. Not here: a refused Blob in a step that also deletes leaves the
   database stuck in Safari, and a Blob that is written and deleted at once can take the place of the next one */
let kept=null;
const blobs=()=>kept||(kept=new Promise(res=>{const T=DB+'-try',r=indexedDB.open(T,1);
  r.onupgradeneeded=()=>r.result.createObjectStore(ST);r.onerror=()=>res(true);
  r.onsuccess=()=>{const db=r.result,end=v=>{db.close();indexedDB.deleteDatabase(T);res(v)};
    try{const t=db.transaction(ST,'readwrite');let e=null;t.objectStore(ST).put({blob:new Blob(['x'])},1).onerror=x=>{e=x.target.error};
      t.oncomplete=()=>end(true);t.onabort=()=>end(!/^(UnknownError|DataCloneError)$/.test((t.error||e||{}).name))}catch(e){end(e.name!=='DataCloneError')}}}));
const plain=async({blob,...x})=>({...x,buf:await blob.arrayBuffer()});
const whole=o=>{if(!o||!o.buf)return o;const {buf,...x}=o;return {...x,blob:new Blob([buf],{type:x.mime})}};
/* all or nothing: removes the ids in gone and writes the rows. strict: a row that belongs to another user stops everything */
const write=async(rows,gone=[],strict)=>{if(rows.length&&!await blobs())rows=await Promise.all(rows.map(plain));
  await tx('readwrite',s=>{for(const id of gone)s.delete(id);
  for(const o of rows){if(!strict){s.put(o);continue}const r=s.get(o.id);r.onsuccess=()=>{try{if(r.result&&r.result.uid!==o.uid)throw 0;s.put(o)}catch(e){s.transaction.abort()}}}})};
/* Going back to 1.42 and forward again. When 1.42 saves the timetable, the absences, the monthly report or the staff, it writes only the fields it
   knows, and what later versions added would be gone. So a second note, <name>-more, holds these additions by the id of what they
   belong to. It is always written together with the note, with the same time. After the sign-in heal() finds a note that
   was saved without it, and puts back what is missing. The staff are sealed, so people.js does the same with the password.
   Once nobody can go back to 1.42 this may be removed: heal, MORE, both, and people-more. */
const pick=(x,...keys)=>Object.fromEntries(keys.filter(k=>x[k]!==undefined).map(k=>[k,x[k]])),fill=(x,from)=>{for(const k in from||{})if(x[k]===undefined)x[k]=from[k]},any=o=>Object.keys(o).length?o:null;
const list=x=>Array.isArray(x)?x.filter(y=>y&&typeof y==='object'):[];
const MORE={
  timetable:{take:d=>{const o={};for(const v of list(d.versions)){const x=pick(v,'inst','amuta','gan','pub'),c={},h={};for(const p of list(v.staff)){if(p.card)c[p.id]=p.card;if(p.clock)h[p.id]=p.clock}if(any(c))x.cards=c;if(any(h))x.clocks=h;if(any(x))o[v.id]=x}return any(o)},
    give:(d,o)=>{for(const v of list(d.versions))if(Object.hasOwn(o,v.id)){const {cards,clocks,...x}=o[v.id];fill(v,x);for(const p of list(v.staff))for(const [k,m] of [['card',cards],['clock',clocks]])if(m&&Object.hasOwn(m,p.id))fill(p,{[k]:m[p.id]})}}},
  absence:{take:d=>any(pick(d,'nos').nos||{})&&pick(d,'nos'),give:(d,o)=>fill(d,o)},
  monthly:{take:d=>any(pick(d,'close').close||{})&&pick(d,'close'),give:(d,o)=>fill(d,o)}};   // the closing of the month
const row=(uid,name,data,ts)=>({id:'note:'+uid+':'+name,uid,month:'',type:'note',name,mime:'application/json',size:0,ts,blob:new Blob([JSON.stringify(data)])});
/* a note as {rows, gone} for write(): itself, and its second note, which is written or removed */
const both=(uid,name,data,ts,more)=>{const o=Object.hasOwn(MORE,name)?data&&MORE[name].take(data):name==='people'?more:undefined,rows=data===null?[]:[row(uid,name,data,ts)];
  if(o)rows.push(row(uid,name+'-more',o,ts));return {rows,gone:!o&&(Object.hasOwn(MORE,name)||name==='people')?['note:'+uid+':'+name+'-more']:[]}};
/* A note that could not be read is not empty, and a screen that opened without it would replace everything that is kept. So
   nothing is written over it until it is read, and a screen that keeps its data for the next visit marks it (unsure), and reads it
   again then, even if another screen has read the note meanwhile. A screen that did read it reads once more
   when another part of the site could not (again), or its next saves would be refused */
const unread=new Set();
/* What is typed is saved a moment later, once for many keys. Whoever closes the page before it is written is warned, and a page that goes to the
   background, as on a phone, saves at once. go: {the note: what to do now}. busy: how many are being written */
const go=new Map();let busy=0;
const flush=()=>{for(const f of [...go.values()])f()},stop=k=>{const f=go.get(k);if(f){clearTimeout(f.timer);go.delete(k)}};
addEventListener('beforeunload',e=>{flush();if(busy)e.preventDefault()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
window.LocalFiles={
  available:()=>!!window.indexedDB,
  async add(uid,meta,blob){const id=Date.now().toString(36)+Math.random().toString(36).slice(2,8);
    const o={id,uid,month:meta.month,type:meta.type,name:meta.name,mime:blob.type||'',size:blob.size,ts:Date.now(),blob};
    await write([o]);return id},
  /* the same content that is already kept for the same month and type, or null */
  async twin(uid,meta,blob){const L=(await this.list(uid)).filter(f=>f.month===meta.month&&f.type===meta.type&&f.size===blob.size);if(!L.length)return null;const a=new Uint8Array(await blob.arrayBuffer());
    for(const f of L){const o=await this.get(uid,f.id);if(!o)continue;const b=new Uint8Array(await o.blob.arrayBuffer());if(b.length===a.length&&b.every((x,i)=>x===a[i]))return f}return null},
  /* small settings kept the same way (month ''), so they go when the user's files are deleted */
  async getNote(uid,name){blobs(); /* asked before there is something to save */ const k=uid+':'+name;read.add(k);
    try{const o=await this.get(uid,'note:'+k),d=o?JSON.parse(await o.blob.text()):null;unread.delete(k);return d}catch(e){unread.add(k);throw e}},
  unread:(uid,name)=>unread.has(uid+':'+name),
  async again(uid,name){if(unread.has(uid+':'+name))await this.getNote(uid,name)},
  /* the line of a screen that keeps nothing now */
  off:()=>unread.size?'מה ששמור בדפדפן לא נקרא הפעם. הוא לא נמחק, ומה שיוקלד עכשיו לא יישמר. כדאי לרענן את הדף. אם זה חוזר, אפשר לשחזר מהגיבוי.':'הדפדפן לא מאפשר שמירה. הנתונים יימחקו בסגירת הדף.',
  async setNote(uid,name,data,more){read.add(uid+':'+name);if(unread.has(uid+':'+name)||more&&unread.has(uid+':'+name+'-more'))throw new Error('not read');const x=both(uid,name,data,Date.now(),more);await write(x.rows,x.gone);
    if(window.MosditTrail)MosditTrail.kept(name);told(uid,name)},
  /* A page of the release before this function came may still take newer screens (a tab that was put to sleep). Such a screen does not open
     when later() is missing: it would show what is typed and not save it. A refresh brings one release.
     A deletion of the note stops it. live(): false when the screen's data was replaced or the user signed out, and then nothing is written */
  later(uid,name,data,live,toast){const k=uid+':'+name;stop(k);
    const f=()=>{stop(k);if(!live())return;busy++;
      LocalFiles.setNote(uid,name,data).catch(()=>toast('השמירה בדפדפן נכשלה, והשינוי האחרון לא נשמר. ייתכן שאין מספיק מקום במכשיר')).finally(()=>{busy--})};
    f.timer=setTimeout(f,300);go.set(k,f)},
  flush,
  async delNote(uid,name){stop(uid+':'+name);await write([],['note:'+uid+':'+name,...both(uid,name,null).gone]);unread.delete(uid+':'+name);told(uid,name)},
  async list(uid){return tx('readonly',(s,set)=>{const r=s.index('uid').getAll(uid);r.onsuccess=()=>set((r.result||[]).map(({blob,buf,...x})=>x))})},
  async get(uid,id){return tx('readonly',(s,set)=>{const r=s.get(id);r.onsuccess=()=>set(r.result&&r.result.uid===uid?whole(r.result):null)})},
  async download(uid,id){const f=await this.get(uid,id);if(!f)return;const u=URL.createObjectURL(f.blob),a=document.createElement('a');
    a.href=u;a.download=f.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)},
  async del(uid,id){const o=await this.get(uid,id);if(!o)return;await tx('readwrite',s=>{s.delete(id)})},
  /* for the backup (backup.js): every row of the user with its content, and a write of many rows that is all or nothing.
     rows: {name, note, ts} for a note, or a file with its id. A row of another user is never replaced. */
  async all(uid){return tx('readonly',(s,set)=>{const r=s.index('uid').getAll(uid);r.onsuccess=()=>set((r.result||[]).map(whole))})},
  async putAll(uid,rows,gone){const all=[],out=[...gone||[]];
    for(const x of rows){if(!('note' in x)){all.push({...x,uid});continue}const b=both(uid,x.name,x.note,x.ts);all.push(...b.rows);if(x.name!=='people')out.push(...b.gone)}
    await write(all,out,true);for(const x of rows)if('note' in x)unread.delete(uid+':'+x.name);told(uid,'*')},
  async heal(uid){const rows=new Map((await this.all(uid)).filter(r=>r.type==='note').map(r=>[r.name,r])),text=r=>r.blob.text().then(JSON.parse);
    for(const name of [...Object.keys(MORE),'people']){const a=rows.get(name),b=rows.get(name+'-more');if(!b||a&&a.ts===b.ts||a&&name==='people')continue;
      if(!a){await this.del(uid,b.id);continue}
      const d=await text(a);if(!d||typeof d!=='object')continue;MORE[name].give(d,await text(b));const x=both(uid,name,d,a.ts);await write(x.rows,x.gone)}},
  async delAll(uid){for(const k of [...go.keys()])if(k.startsWith(uid+':'))stop(k);const fs=await this.list(uid);if(fs.length)await tx('readwrite',s=>{for(const f of fs)s.delete(f.id)});unread.clear();told(uid,'*')}
};
})();
