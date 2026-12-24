/* vault.js: encrypted storage of the login details, on this computer only.
   chrome.storage.local   {vault:{v,salt,iv,data}}: AES-256-GCM, key from the passphrase (PBKDF2-SHA256).
   chrome.storage.session {key,until}: memory only, cleared by Chrome on exit and by the "lock" alarm.
   The passphrase itself is never stored, so there is no way to recover it. */
(function(){
const ROUNDS=600000,IDLE_MIN=10,MIN_PASS=10,AAD=new TextEncoder().encode('mosdit-vault-1');
const b64=u=>btoa(String.fromCharCode(...new Uint8Array(u))),un=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const local=chrome.storage.local,mem=chrome.storage.session;

async function derive(pass,salt){
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass.normalize('NFC')),'PBKDF2',false,['deriveBits']);
  return crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:ROUNDS},base,256)}
const aes=raw=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
async function seal(raw,salt,people){
  const iv=crypto.getRandomValues(new Uint8Array(12)); // a new IV for every write
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:AAD},await aes(raw),new TextEncoder().encode(JSON.stringify(people)));
  await local.set({vault:{v:1,salt:b64(salt),iv:b64(iv),data:b64(data)}})}
async function open(raw,vault){
  const out=await crypto.subtle.decrypt({name:'AES-GCM',iv:un(vault.iv),additionalData:AAD},await aes(raw),un(vault.data));
  return JSON.parse(new TextDecoder().decode(out))}
async function keep(raw){
  await mem.set({key:b64(raw),until:Date.now()+IDLE_MIN*60000});
  await chrome.alarms.create('lock',{delayInMinutes:IDLE_MIN})}
async function liveKey(){
  const {key,until}=await mem.get(['key','until']);
  if(!key||Date.now()>until){await mem.clear();return null}
  return un(key)}
const stored=async()=>(await local.get('vault')).vault;

window.Vault={MIN_PASS,IDLE_MIN,
  async state(){return !(await stored())?'new':(await liveKey())?'open':'locked'},
  async create(pass){
    if(await stored())throw new Error('exists');
    if(pass.length<MIN_PASS)throw new Error('short');
    const salt=crypto.getRandomValues(new Uint8Array(16)),raw=await derive(pass,salt);
    await seal(raw,salt,[]);await keep(raw)},
  async unlock(pass){
    const v=await stored(),raw=await derive(pass,un(v.salt));
    try{await open(raw,v)}catch(e){return false}
    await keep(raw);return true},
  // null when locked
  async read(){const raw=await liveKey(),v=await stored();if(!raw||!v)return null;const p=await open(raw,v);await keep(raw);return p},
  async write(people){const raw=await liveKey(),v=await stored();if(!raw||!v)return false;await seal(raw,un(v.salt),people);await keep(raw);return true},
  async lock(){await mem.clear();await chrome.alarms.clear('lock')},
  async wipe(){await mem.clear();await chrome.alarms.clear('lock');await local.clear()}};
})();
