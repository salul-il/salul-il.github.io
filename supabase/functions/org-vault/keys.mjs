/* Keys and encryption for org-vault. WebCrypto only, so the same file runs in the Edge Function and in the tests.

   master key   encrypts the data key of each institution. Only wrapKey() and unwrapKey() touch it, so moving it to a separate
                key service (AWS KMS, Google KMS) means a new keyring() with these two functions: the records do not change.
   data key     one for each institution, random. Encrypts its records and hashes its identity numbers.
   Every ciphertext is AES-256-GCM and is tied to its place (institution, kind, card, field): moved elsewhere it does not open. */
const enc=new TextEncoder(),dec=new TextDecoder();
export const b64=u=>{let s='';u=new Uint8Array(u);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
/* a plain loop: a long list decodes thousands of these, and the service gives a worker two seconds of CPU */
export const un64=s=>{const t=atob(String(s).replace(/-/g,'+').replace(/_/g,'/')),u=new Uint8Array(t.length);for(let i=0;i<t.length;i++)u[i]=t.charCodeAt(i);return u};
const rnd=n=>crypto.getRandomValues(new Uint8Array(n));

async function lock(key,bytes,place){const iv=rnd(12);
  return b64(iv)+'.'+b64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(place)},key,bytes))}
const unlock=(key,iv,data,place)=>crypto.subtle.decrypt({name:'AES-GCM',iv:un64(iv),additionalData:enc.encode(place)},key,un64(data));

/* text: "id:key" with 32 random bytes in base64url. The first is used for new keys, the others only to open old ones:
   "2026b:…,2026a:…" while a master key is being replaced. */
export async function keyring(text){
  const ring=new Map(),marks=new Map(),same=new Map();let first='';
  for(const part of String(text||'').split(',')){const m=/^\s*([0-9A-Za-z]{1,12}):([0-9A-Za-z_-]{43})\s*$/.exec(part);if(!m)throw new Error('bad master key');
    if(ring.has(m[1])){if(b64(un64(m[2]))!==same.get(m[1]))throw new Error('bad master key');continue}same.set(m[1],b64(un64(m[2])));   // the same key twice, while it moves from one secret to the other
    const raw=un64(m[2]);if(raw.length!==32)throw new Error('bad master key');
    ring.set(m[1],await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']));first=first||m[1];
    marks.set(m[1],b64(await crypto.subtle.digest('SHA-256',enc.encode(`mosdit|mark|${m[1]}|${b64(raw)}`))))}
  const place=(kid,org)=>`mosdit|datakey|${kid}|${org}`;
  return {
    async wrapKey(raw,org){return `k1.${first}.`+await lock(ring.get(first),raw,place(first,org))},
    async unwrapKey(wrapped,org){const [v,kid,iv,data]=String(wrapped).split('.');if(v!=='k1'||!ring.has(kid))throw new Error('no such master key');
      return new Uint8Array(await unlock(ring.get(kid),iv,data,place(kid,org)))},
    /* a fingerprint of the first key. The database keeps it, and refuses another key that came under the same id by mistake */
    mark:()=>marks.get(first),
    isCurrent:w=>String(w).split('.')[1]===first}}

/* the tools of one institution, from its raw data key */
export async function toolsOf(raw){
  const base=await crypto.subtle.importKey('raw',raw,'HKDF',false,['deriveKey']);
  const from=(use,alg,uses)=>crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(32),info:enc.encode('mosdit|'+use)},base,alg,false,uses);
  const aes=await from('records',{name:'AES-GCM',length:256},['encrypt','decrypt']),mac=await from('index',{name:'HMAC',hash:'SHA-256',length:256},['sign']);
  const at=(p,field)=>['mosdit','v1',p.org,p.mod,p.id,field].join('|');
  /* padded to steps of 64 bytes, so that the length does not hint at what is inside */
  const pad=s=>{const u=enc.encode(s),o=new Uint8Array(Math.ceil((u.length+1)/64)*64).fill(32);o.set(u);return o};
  return {
    async seal(obj,p,field){return 'v1.'+await lock(aes,pad(JSON.stringify(obj)),at(p,field))},
    async open(text,p,field){const [v,iv,data]=String(text).split('.');if(v!=='v1')throw new Error('bad record');return JSON.parse(dec.decode(await unlock(aes,iv,data,at(p,field))))},
    async index(value,mod){return value?b64(await crypto.subtle.sign('HMAC',mac,enc.encode(mod+'|'+value))):''}}}
export const newKey=()=>rnd(32);
