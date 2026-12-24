/* org-vault: encrypts and decrypts the working data that an institution keeps on the server (M-077).
   It stands between the site and supabase/org-vault.sql and has no rights of its own: every call to the database is made with
   the signed-in user's token, and the database decides and logs. The service key is never used here.
   Nothing that was typed, and no key, is written to the function's log or put in an error. */
import {keyring,toolsOf,newKey} from './keys.mjs';

/* What may be kept, and nothing else: field -> longest text. A field that is not here is dropped. No medical details,
   documents, family details, card numbers or passwords. list: shown in the list. hidden: opened by a click, and logged.
   more: guard: the card also keeps the change of account that waits for a phone call, and the history of changes (assets/payguard.js).
   plan: the parts and activities of a yearly budget (assets/orgbudget.js). index: the field that finds the same card twice. */
export const FIELDS={
  payees:{list:{name:100,kind:10,phone:20,address:150},hidden:{id:12,bank:3,branch:4,account:14,iban:30},mask:{id:4,account:4},index:'id',more:'guard'},
  team:{list:{name:80,phone:20,mail:120,street:120,city:60,zip:10,rank:60,grade:20,sen:5,edu:10,job:20,start:10,end:10,pfund:100,efund:100},
    hidden:{idn:9,scope:6,gross:12,base:12},mask:{idn:4},index:'idn'},
  /* one record for a year. name: the year */
  budgets:{list:{name:20,frame:20,draft:1,lock:10},hidden:{},mask:{},index:'name',more:'plan'},
  /* one payment to a payee. src: its key in the browser it came from. The hidden part is the account as it was then */
  transfers:{list:{name:100,kind:10,month:7,amount:15,ref:20,filed:10,paid:10,note:200,src:40},hidden:{id:12,bank:3,branch:4,account:14,iban:30},mask:{id:4,account:4},index:'src'}};
const UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,WHY=['view','edit','pay','export'];
const digits=v=>String(v??'').replace(/[\s\-–\/]/g,'');
export class Refuse extends Error{constructor(message,status=400){super(message);this.status=status}}
/* a value longer than its field is refused, never cut: a cut account number is a wrong account number */
const pick=(o,spec)=>{const r={};for(const k in spec){const v=String(o[k]??'').trim();if(v.length>spec[k])throw new Refuse('too long');if(v)r[k]=v}return r};
/* the last digits of the hidden fields, for the list. A short value shows nothing, so that it is not given away whole */
const masks=(o,spec)=>{const r={};for(const k in spec){const v=digits(o[k]);if(v)r[k]=v.length>spec[k]+1?v.slice(-spec[k]):''}return r};

/* chg and log of a payee: known parts only, and anything else in them is refused. They hold account numbers, so they are hidden */
const DAY=/^(\d{4}-\d{2}-\d{2})?$/,BANK={bank:40,branch:10,account:20,iban:40},MAXLOG=20;
const bad=()=>{throw new Refuse('bad request')},obj=o=>o&&typeof o==='object'&&!Array.isArray(o)?o:bad(),day=v=>DAY.test(v??'')?v||'':bad();
const change=o=>{obj(o);if(o.t==='phone')return {t:'phone',at:day(o.at),...pick(o,{from:30,to:30})};
  if(o.t!=='ok'&&o.t!=='no'||o.src!=null&&!/^[a-z]{1,10}$/.test(o.src))bad();
  return {t:o.t,at:day(o.at),from:pick(obj(o.from),BANK),to:pick(obj(o.to),BANK),...pick(o,{by:60,src:10,phone:30,who:60,second:60})}};
const MORE={guard:o=>{const r={};if(o.chg!=null){const c=obj(o.chg);r.chg={at:day(c.at),from:pick(obj(c.from),BANK),...pick(c,{phone:30}),other:c.other===true}}
  if(o.log!=null){if(!Array.isArray(o.log)||o.log.length>MAXLOG)bad();if(o.log.length)r.log=o.log.map(change)}return r},
  plan:o=>{const many=(l,max,f)=>{if(!Array.isArray(l)||l.length>max)bad();return l.map(x=>f(obj(x)))};
    const r={parts:many(o.parts,60,p=>pick(p,{name:60,amount:20})),acts:many(o.acts,300,a=>({...pick(a,{id:20,cat:60,name:100,part:60}),items:many(a.items,200,i=>pick(i,{name:100,supplier:100,plan:20,actual:20}))}))};
    if(new TextEncoder().encode(JSON.stringify(r)).length>290000)throw new Refuse('too long');return r}};

/* env: {url, apikey, master, gate, origins[]}. rpc is replaced in the tests. */
export function service(env,send=fetch){
  let ring=null;
  const rpc=async(token,name,args)=>{
    const r=await send(`${env.url}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:env.apikey,Authorization:token,'Content-Type':'application/json'},body:JSON.stringify(args)});
    const text=await r.text();let j=null;try{j=text?JSON.parse(text):null}catch(e){}
    if(!r.ok)throw new Refuse(known(j&&j.message),r.status===401||r.status===403||j&&j.code==='42501'?403:400);
    return j};
  /* only sentences we wrote ourselves go back; anything else could quote a value */
  const KNOWN=['vault closed','not allowed','daily limit reached','changed meanwhile','key changed','row limit reached','bad request'];
  const known=m=>KNOWN.includes(m)?m:'database refused';

  async function run(token,q){
    const org=String(q.org||''),mod=String(q.module||''),spec=Object.hasOwn(FIELDS,mod)?FIELDS[mod]:null,g=env.gate;
    if(!UUID.test(org)||!spec)throw new Refuse('bad request');
    ring=ring||keyring(env.master);const R=await ring;
    const base={gate_secret:g,target:org,mod};
    const tools=async w=>{const raw=await R.unwrapKey(w,org);
      if(!R.isCurrent(w))await rpc(token,'vault_rewrap',{...base,was:w,fresh:await R.wrapKey(raw,org)});return toolsOf(raw)};
    const place=id=>({org,mod,id});

    if(q.action==='list'){
      const r=await rpc(token,'vault_list',base);if(!r.rows.length)return {rows:[]};
      const T=await tools(r.wrapped);
      return {rows:await Promise.all(r.rows.map(async x=>({id:x.id,rev:x.rev,at:x.at,by:x.by,
        ...await T.open(x.body,place(x.id),'body').then(data=>({data}),()=>({broken:true}))})))}}   // one damaged card does not hide the others

    if(q.action==='open'){
      const ids=q.why==='export'?[]:q.ids;
      if(!WHY.includes(q.why)||!Array.isArray(ids)||ids.length>5000||!ids.every(x=>UUID.test(x)))throw new Refuse('bad request');
      const r=await rpc(token,'vault_open',{...base,ids,why:q.why});if(!r.rows.length)return {rows:[]};
      const T=await tools(r.wrapped);
      return {rows:await Promise.all(r.rows.map(async x=>({id:x.id,rev:x.rev,hidden:await T.open(x.secret,place(x.id),'secret'),...(x.body?{data:await T.open(x.body,place(x.id),'body')}:{})})))}}

    if(q.action==='save'){
      /* a row: {id, rev} of an existing card or neither for a new one, data, and hidden. hidden null = did not change; then last
         carries the last digits that the list already shows, so they stay as they were */
      if(!Array.isArray(q.rows)||!q.rows.length||q.rows.length>200)throw new Refuse('bad request');
      const rows=q.rows.map(x=>{if(!x||typeof x!=='object'||!x.data||typeof x.data!=='object')throw new Refuse('bad request');
        const old=x.id!=null;if(old&&(!UUID.test(x.id)||!Number.isInteger(x.rev))||!old&&!x.hidden)throw new Refuse('bad request');
        const data=pick(x.data,spec.list),hidden=x.hidden?{...pick(x.hidden,spec.hidden),...(spec.more?MORE[spec.more](x.hidden):{})}:null;if(!data.name)throw new Refuse('name missing');
        const last={};if(hidden)Object.assign(last,masks(hidden,spec.mask));else for(const k in spec.mask){const v=x.last&&x.last[k];if(v!=null)last[k]=/^\w{0,4}$/.test(v)?v:''}
        if(spec.more==='guard'&&(hidden?hidden.chg:x.last&&x.last.chg))last.chg='1';   // the list marks a card that waits for verification
        return {id:old?x.id:crypto.randomUUID(),rev:old?x.rev:null,data:{...data,last},hidden}});
      const w=await rpc(token,'vault_key',{...base,fresh:await R.wrapKey(newKey(),org)}),T=await tools(w);
      const now=R.isCurrent(w)?w:await rpc(token,'vault_key',{...base,fresh:await R.wrapKey(newKey(),org)});   // tools() has just re-encrypted it
      const out=await rpc(token,'vault_save',{...base,wrapped_seen:now,rows_in:await Promise.all(rows.map(async x=>({id:x.id,rev:x.rev,body:await T.seal(x.data,place(x.id),'body'),
        secret:x.hidden?await T.seal(x.hidden,place(x.id),'secret'):null,idx:x.hidden?await T.index(digits(x.hidden[spec.index]??x.data[spec.index]).replace(/^0+/,''),mod):null})))});
      return {rows:out}}
    throw new Refuse('bad request')}

  return async function handle(req){
    const origin=req.headers.get('origin')||'',ok=env.origins.includes(origin);
    const head={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',Vary:'Origin',...(ok?{'Access-Control-Allow-Origin':origin}:{})};
    const answer=(status,o)=>new Response(JSON.stringify(o),{status,headers:head});
    if(req.method==='OPTIONS')return new Response(null,{status:ok?204:403,headers:{...head,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type, x-region','Access-Control-Max-Age':'600'}});
    if(req.method!=='POST'||!ok)return answer(403,{error:'not allowed'});
    const token=req.headers.get('authorization')||'';if(!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(token))return answer(401,{error:'not allowed'});
    try{
      if(!env.master||!env.gate)throw new Refuse('vault closed',403);
      const text=await req.text();if(text.length>1500000)throw new Refuse('too long',413);
      let q;try{q=JSON.parse(text)}catch(e){throw new Refuse('bad request')}
      return answer(200,await run(token,q||{}))}
    catch(e){if(e instanceof Refuse)return answer(e.status,{error:e.message});
      console.error('org-vault failed: '+(e&&e.name||'error'));   // the kind only
      return answer(500,{error:'failed'})}}}
