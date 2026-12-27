/* backend.js: the ONLY file that talks to Supabase.
   To move מוסדית to another provider later, rewrite this file and keep the same window.Backend functions. */
(function(){
"use strict";
const C=window.MOSDIT_CONFIG||{};
const configured=!!(C.supabaseUrl&&C.supabaseAnonKey&&/^https:\/\//.test(C.supabaseUrl));
/* a request to the database that gets no answer at all ends after 45 seconds. Once an answer began, a slow line may take its time */
const patient=(url,o={})=>{if(!String(url).includes('/rest/v1/')||o.signal)return fetch(url,o);
  const c=new AbortController(),t=setTimeout(()=>c.abort(new TypeError('network: no answer')),45000);
  return fetch(url,{...o,signal:c.signal}).finally(()=>clearTimeout(t))};
/* The clock of the computer was set back during the visit: the page takes a token that ended for a good one, and the server refuses it
   before anything is done. The request is sent once more with a new token. Without a new one the sign-in is over. */
const whose=t=>{try{return JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub}catch(e){return ''}};   // never with the session of another account
/* The computer woke up before its network did: the library could not get a new session, stops trying for a minute, and until then sends
   everything as a visitor, so each save is refused. An answer from the server means that the network is back, and it may try again. */
const visitor='Bearer '+C.supabaseAnonKey;let mine='';   // whose requests this page sent last. A visitor's request belongs to whoever that was when it was sent
const again=async(url,o,r,from)=>{const h=new Headers(o&&o.headers),was=h.get('Authorization');let by=was;
  if(!/\/rest\/v1\//.test(String(url)))return r;const why=await r.clone().text().catch(()=>'');
  if(was===visitor&&from&&/permission denied/.test(why)){sb.auth.lastRefreshFailure=null;by=from}
  else if(!/JWT expired/.test(why))return r;
  const now=async()=>(await sb.auth.getSession()).data.session,same=x=>x&&'Bearer '+x.access_token===was;let s=await now();
  /* read again after the refresh: another tab may have put a newer session there meanwhile, or signed in to another account, and that one stays */
  if(same(s)){const {error}=await sb.auth.refreshSession();s=await now();
    if(same(s)){if(error&&error.status>=400&&error.status<500&&error.status!==429)await sb.auth.signOut({scope:'local'}).catch(()=>{});return r}}
  if(!s||whose(s.access_token)!==whose(by))return r;h.set('Authorization','Bearer '+s.access_token);return patient(url,{...o,headers:h})};
/* The server says when a session ends by its own clock, and in how many seconds. Only the seconds are passed on: on a computer whose
   clock is an hour ahead every session looked expired, and new ones were asked for without end. */
const bySeconds=async(url,o)=>{const a=new Headers(o&&o.headers).get('Authorization');if(a&&whose(a))mine=a;const from=mine;
  const r=await patient(url,o);if(r.status===401||r.status===403&&a===visitor)return again(url,o,r,from);if(!r.ok||!/\/auth\/v1\/(token\?|verify|factors\/[^/]+\/verify)/.test(String(url)))return r;
  const b=await r.clone().json().catch(()=>null);if(!b||!b.access_token||!b.expires_in||!b.expires_at)return r;
  delete b.expires_at;return new Response(JSON.stringify(b),{status:r.status,headers:r.headers})};
const sb=configured?window.supabase.createClient(C.supabaseUrl,C.supabaseAnonKey,{
  auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true},global:{fetch:bySeconds}
}):null;
const redirect=location.origin+location.pathname;
const chk=e=>{if(e){if(window.MosditErrors)window.MosditErrors.server(e);throw e}};
let noTopic=false; // activity_log without the column topic
const noColumn=e=>!!e&&(e.code==='PGRST204'||e.code==='42703');
const myId=async()=>{const {data}=await sb.auth.getSession();if(!data.session)throw new Error('not signed in');return data.session.user.id};
const myEmail=async()=>{const {data}=await sb.auth.getSession();if(!data.session)throw new Error('not signed in');return data.session.user.email};
const beside=()=>window.supabase.createClient(C.supabaseUrl,C.supabaseAnonKey,{auth:{flowType:'pkce',persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'mosdit-confirm'}});
const endBeside=async c=>{try{await c.auth.signOut({scope:'local'})}catch(e){}};

/* ---- a new row is saved once, also when it reaches the server twice (supabase/save-once.sql) ---- */
/* Every form that adds a row has one waiting id. It is made before the first try and goes with every other try, also after the
   page is refreshed, until the server answers that it was saved. So a request that arrives late finds that its id was already used.
   Only the random ids are kept, for a day, in this tab. Without save-once.sql the row is saved directly, as before. */
const SAVES='mosdit-saves';
let saves=null,noOnce=false;
async function waiting(){const uid=await myId();
  if(!saves||saves.uid!==uid){saves={uid,k:{}};try{const x=JSON.parse(sessionStorage.getItem(SAVES));if(x&&x.uid===uid&&x.k&&typeof x.k==='object')saves=x}catch(e){}}
  return saves}
function wait(w,form,id){if(id)w.k[form]=[id,Date.now()];else delete w.k[form];try{sessionStorage.setItem(SAVES,JSON.stringify(w))}catch(e){}}
async function once(form,what,args,direct){const w=await waiting(),old=w.k[form],id=old&&Date.now()-old[1]<864e5?old[0]:crypto.randomUUID();
  if(!noOnce){
    wait(w,form,id);const {data,error}=await sb.rpc('save_once',{save_id:id,what,args});
    if(error&&['PGRST202','42883'].includes(error.code))noOnce=true;   // the function is not there, so nothing was saved
    else{chk(error);wait(w,form);
      if(!data.same)throw Object.assign(new Error('saved before'),{code:'SAVED'});   // the earlier version was saved, and this one was not
      return data.result}}
  const r=await direct();wait(w,form);return r}

/* New cards of the encrypted data: sending the same ones again, after an answer that was lost, uses the same ids, and the server
   refuses cards that it already has. Only a fingerprint of what was sent is kept, in the memory of the page. */
const cards=new Map(),printOf=async q=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(q))))].map(b=>b.toString(16).padStart(2,'0')).join('');
const keyed=(mark,rows)=>{if(!cards.has(mark))cards.set(mark,rows.map(()=>crypto.randomUUID()));const l=cards.get(mark);return rows.map((r,i)=>r.id==null?{...r,key:l[i]}:r)};
/* a change of the encrypted records that the server did not answer yet. The form was sent, so nothing else warns whoever closes the page */
let writing=0;const during=async fn=>{writing++;try{return await fn()}finally{writing--}};
addEventListener('beforeunload',e=>{if(writing)e.preventDefault()});

/* Supabase returns at most 1,000 rows for one request, whatever limit is asked for, so a longer list is read in pages.
   A full page is not recognized by its size, because the project may set a smaller maximum: only a short page ends early. */
const SHORT=100;
async function itemsOf(id){
  let out=[],last='';
  for(;;){const {data,error}=await sb.from('items').select('key,kind,data,ts,updated_at').eq('user_id',id).gt('key',last).order('key').limit(1000);chk(error);
    out=out.concat(data);if(data.length<SHORT)break;last=data[data.length-1].key}
  return out.sort((a,b)=>a.ts-b.ts)}
/* what the institutions of the user opened for them, and the institutions. Asked for by two screens at the same moment, it is one request.
   null: orgs.sql is not installed */
let reach=null;
const reachOf=()=>reach||(reach=(async()=>{const {data,error}=await sb.rpc('org_access');if(error&&error.code==='PGRST202')return null;chk(error);const access=data||[];if(!access.length)return {access,orgs:[]};
  const o=await sb.from('orgs').select('id,kind,name,reg_no,code');chk(o.error);return {access,orgs:o.data||[]}})().finally(()=>{reach=null}));
const plain=l=>l.map(r=>Object.assign({},r.data,{key:r.key,kind:r.kind,ts:r.ts}));
/* when the server last changed each item, as this page knows it: a later time means another device or tab */
let known=new Map(),newest='',owner='';   // owner: whose items they are. A save goes to that account, or is refused when another one signed in meanwhile
const know=(key,at)=>{if(at)known.set(key,at)};
/* what was sent last for each item and was not answered: when it is found there after all, it is ours */
const sent=new Map(),order=x=>Array.isArray(x)?x.map(order):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,order(x[k])])):x;
const print=(kind,data)=>JSON.stringify([kind,order(JSON.parse(JSON.stringify(data)))]);

window.Backend=Object.freeze({
  configured,
  captchaSiteKey:C.captchaSiteKey||'',
  googleEnabled:C.googleEnabled!==false,
  allowSignupRequests:C.allowSignupRequests!==false,

  /* ---- session ---- */
  onAuth(cb){if(!sb)return;sb.auth.onAuthStateChange((ev,session)=>{if(ev==='SIGNED_OUT')sent.clear();setTimeout(()=>cb(ev,session),0)})},
  /* null: nobody is signed in. sure: when the session has to be renewed and no answer came, it is still kept, so that is an error and not null */
  async session(sure){if(!sb)return null;const {data,error}=await sb.auth.getSession();if(sure&&!data.session&&error&&error.name==='AuthRetryableFetchError')throw error;return data.session},
  /* When the sign-in started, and when the current token was issued and ends (server clock, seconds). null when the token does not say. */
  sessionSpan(s){try{const c=JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
    const t=(c.amr||[]).map(a=>a.timestamp).filter(Number.isFinite);return t.length&&Number.isFinite(c.iat)&&Number.isFinite(c.exp)?{start:Math.min(...t),iat:c.iat,exp:c.exp}:null}catch(e){return null}},
  async user(){const {data,error}=await sb.auth.getUser();chk(error);return data.user},
  async uid(){return myId()},
  async weeklyMailActive(){const {data,error}=await sb.rpc('weekly_mail_active');chk(error);return data===true},   // supabase/weekly-mail.sql
  async setPrefs(prefs){const {error}=await sb.auth.updateUser({data:prefs});chk(error)},

  /* ---- sign in / sign up ---- */
  async signUp(email,password,captchaToken,fullName,note,extra){
    const {data,error}=await sb.auth.signUp({email,password,options:{emailRedirectTo:redirect,captchaToken,data:{full_name:fullName||'',request_note:note||'',org_name:(extra&&extra.org_name)||'',org_role:(extra&&extra.org_role)||'',phone:(extra&&extra.phone)||'',first_name:(extra&&extra.first_name)||'',last_name:(extra&&extra.last_name)||''}}});chk(error);return data},
  async signIn(email,password,captchaToken){
    const {error}=await sb.auth.signInWithPassword({email,password,options:{captchaToken}});chk(error)},
  async sendCode(email,captchaToken){
    const {error}=await sb.auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo:redirect,captchaToken}});chk(error)},
  async verifyCode(email,token){
    const {error}=await sb.auth.verifyOtp({email,token,type:'email'});chk(error)},
  async google(){
    const {error}=await sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:redirect}});chk(error)},
  async resetPassword(email,captchaToken){
    const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:redirect,captchaToken});chk(error)},
  /* current: the password that was just confirmed. Supabase checks it only when "Require current password" is on. */
  async updatePassword(password,current){const {error}=await sb.auth.updateUser(current?{password,current_password:current}:{password});chk(error)},
  async signOut(){await sb.auth.signOut({scope:'local'})},
  async signOutOthers(){const {error}=await sb.auth.signOut({scope:'others'});chk(error)},
  async signOutEverywhere(){const {error}=await sb.auth.signOut({scope:'global'});chk(error)},

  /* ---- proving again who sits here (confirm.js). The sign-in happens beside the real one, is kept in memory only, and ends at once,
     so the session of the page does not change. ---- */
  async confirmPassword(password,captchaToken){const c=beside(),{error}=await c.auth.signInWithPassword({email:await myEmail(),password,options:{captchaToken}});chk(error);await endBeside(c)},
  async confirmSend(captchaToken){const {error}=await beside().auth.signInWithOtp({email:await myEmail(),options:{shouldCreateUser:false,emailRedirectTo:redirect,captchaToken}});chk(error)},
  async confirmCode(token){const c=beside(),{error}=await c.auth.verifyOtp({email:await myEmail(),token,type:'email'});chk(error);await endBeside(c)},

  /* ---- the user's own signed-in devices (supabase/my-devices.sql) ---- */
  async mySessions(){const {data,error}=await sb.rpc('my_sessions');chk(error);return data||[]},
  async endSession(id){const {error}=await sb.rpc('end_my_session',{target:id});chk(error)},

  /* ---- two-factor (authenticator app, TOTP) ---- */
  async aal(){const {data,error}=await sb.auth.mfa.getAuthenticatorAssuranceLevel();chk(error);return data},
  async factors(){const {data,error}=await sb.auth.mfa.listFactors();chk(error);return (data.totp||[])},
  async enrollTotp(){
    const all=await this.allFactors(),on=all.filter(f=>f.status==='verified');
    for(const f of all)if(f.status!=='verified')await sb.auth.mfa.unenroll({factorId:f.id});
    // Supabase refuses two devices with the same name
    let friendlyName='Mosdit';for(let i=2;on.some(f=>f.friendly_name===friendlyName);i++)friendlyName='Mosdit '+i;
    const {data,error}=await sb.auth.mfa.enroll({factorType:'totp',friendlyName});chk(error);
    return {id:data.id,qr:data.totp.qr_code,secret:data.totp.secret}},
  async allFactors(){const {data,error}=await sb.auth.mfa.listFactors();chk(error);return data.all||[]},
  async verifyTotp(factorId,code){
    const {data:ch,error:e1}=await sb.auth.mfa.challenge({factorId});chk(e1);
    const {error}=await sb.auth.mfa.verify({factorId,challengeId:ch.id,code});chk(error)},
  async unenroll(factorId){const {error}=await sb.auth.mfa.unenroll({factorId});chk(error)},

  /* ---- approval status ---- */
  async myProfile(){
    const id=await myId();
    const {data,error}=await sb.from('profiles').select('status,role,full_name,org_name,license_until,modules,institutions,max_institutions').eq('id',id).maybeSingle();chk(error);
    return data}, // null: every account has a profile, so this session may not read it (needs a fresh sign-in)

  /* a user adds an institution of their own, up to the number in the license; returns the updated list */
  async addInstitution(i){const {data,error}=await sb.rpc('user_add_institution',{amuta:i.amuta,amuta_name:i.amuta_name,code:i.code,name:i.name});chk(error);return data||[]},
  /* join details of someone who first came in with Google (supabase/join-details.sql). Only then is the admin notified. */
  async completeJoin(d){const {error}=await sb.rpc('complete_join_request',{full_name:d.full_name,org_name:d.org_name,org_role:d.org_role,phone:d.phone,request_note:d.note});chk(error)},

  /* the first-entry wizard (supabase/setup-request.sql): the institutions asked for, or null. An admin may read anyone's. */
  async setupRequest(userId){const id=userId||await myId();const {data,error}=await sb.from('setup_requests').select('institutions').eq('user_id',id).maybeSingle();chk(error);return data?data.institutions:null},
  async submitSetupRequest(insts){const {error}=await sb.rpc('submit_setup_request',{insts});chk(error)},

  /* ---- admin only (the database refuses these for everyone else) ---- */
  async adminListUsers(){let out=[];
    for(;;){const {data,error}=await sb.rpc('admin_list_users').range(out.length,out.length+999);chk(error);out=out.concat(data||[]);if((data||[]).length<SHORT)break}
    const seen=new Set();return out.filter(u=>!seen.has(u.id)&&seen.add(u.id))}, // someone who joined meanwhile moves the pages
  async adminSetStatus(userId,status){const {error}=await sb.rpc('admin_set_status',{target:userId,new_status:status});chk(error)},
  async adminSetLicense(userId,until,mods,insts,maxInst){
    const {error}=await sb.rpc('admin_set_license',{target:userId,until,mods,insts,max_inst:maxInst});chk(error)},
  async adminUserItems(userId){return plain(await itemsOf(userId))},

  /* ---- requests inside an organization (supabase/requests.sql). The database decides who sees, approves and pays ---- */
  async reqModules(){const {data,error}=await sb.rpc('req_modules');chk(error);return data||{}},
  async reqNext(){const {data,error}=await sb.rpc('my_requests_next');chk(error);return data||{}},   // requests-next.sql
  async reqList(mod,since){const {data,error}=await sb.rpc('req_list',{mod,since:since||null});chk(error);return data},
  async reqSave(id,rev,org,kind,d,send){const save=async()=>{const {data,error}=await sb.rpc('req_save',{target:id||null,seen_rev:rev||null,org,req_kind:kind,d,send:!!send});chk(error);return data};
    return id?save():once('request '+kind,'request',{org,req_kind:kind,d,send:!!send},save)},
  /* the screen found by itself that the waiting save of this form was done */
  async savedBefore(form){wait(await waiting(),form)},
  async reqAct(id,rev,act,note,extra){const {error}=await sb.rpc('req_act',{target:id,seen_rev:rev,act,step_note:note||'',extra:extra||{}});chk(error)},

  /* ---- owners, institutions, people and invitations (supabase/orgs.sql). The database decides who may do what ---- */
  async orgState(){const {data,error}=await sb.rpc('org_state');chk(error);return data},
  /* where the signed-in user belongs, with the permissions and the end date. Each one may read only their own rows and organizations */
  async myMemberships(){const uid=await this.uid(),[a,b]=await Promise.all([sb.from('org_members').select('org_id,role,title,perms,valid_until').eq('user_id',uid),sb.from('orgs').select('id,name,kind')]);chk(a.error);chk(b.error);
    return (a.data||[]).map(m=>({...m,org:(b.data||[]).find(o=>o.id===m.org_id)||null}))},
  /* a copy and an orderly closing of an institution or an owner (supabase/org-leave.sql) */
  async leaveState(){const {data,error}=await sb.rpc('leave_state');chk(error);return data},
  async leaveCopy(org){const {data,error}=await sb.rpc('leave_copy',{target:org});chk(error);return data},
  async leaveAsk(org,name){const {error}=await sb.rpc('leave_ask',{target:org,confirm_name:name});chk(error)},
  async leaveConfirm(org){const {data,error}=await sb.rpc('leave_confirm',{target:org});chk(error);return data},
  async leaveCancel(org){const {error}=await sb.rpc('leave_cancel',{target:org});chk(error)},
  async leaveClose(org,name){const {error}=await sb.rpc('leave_close',{target:org,confirm_name:name});chk(error)},
  async orgMembers(org){const {data,error}=await sb.rpc('org_list_members',{target:org});chk(error);return data||[]},
  async orgInvites(org){const {data,error}=await sb.from('org_invites').select('id,email,role,title,perms,valid_until,expires_at').eq('org_id',org).is('accepted_at',null).is('cancelled_at',null).gt('expires_at',new Date().toISOString()).order('created_at');chk(error);return data||[]},
  async orgInvite(org,email,v){const a={target:org,to_email:email,new_role:v.role,new_title:v.title,new_perms:v.perms,until:v.until};
    return once('invite '+org,'invite',a,async()=>{const {data,error}=await sb.rpc('org_invite',a);chk(error);return data})},
  async orgSetMember(org,member,v){const {error}=await sb.rpc('org_set_member',{target:org,member,new_role:v.role,new_title:v.title,new_perms:v.perms,until:v.until});chk(error)},
  async orgRemoveMember(org,member){const {error}=await sb.rpc('org_remove_member',{target:org,member});chk(error)},
  async orgAcceptInvite(id){const {error}=await sb.rpc('org_accept_invite',{invite:id});chk(error)},
  async orgCancelInvite(id){const {error}=await sb.rpc('org_cancel_invite',{invite:id});chk(error)},
  async orgAddInstitution(owner,name,code,mods){const a={owner_id:owner,org_name:name,org_code:code,mods};
    return once('org','institution',a,async()=>{const {data,error}=await sb.rpc('org_add_institution',a);chk(error);return data})},
  /* the manager fills in the missing number of an owner or an institution (supabase/identify-org.sql). Without an id: is it installed */
  async identifyOrg(id,number){const {error}=await sb.rpc('identify_org',{target:id||null,reg_number:number||''});chk(error)},
  async orgSetModules(org,mods){const {error}=await sb.rpc('org_set_modules',{target:org,mods});chk(error)},
  async adminSaveOrg(o){const a={org_kind:o.kind,org_parent:o.parent,org_name:o.name,org_reg_no:o.reg_no,org_code:o.code,mods:o.modules,until:o.until,max_inst:o.max_inst,max_memb:o.max_memb,is_active:o.active};
    const save=async()=>{const {data,error}=await sb.rpc('admin_save_org',{target:o.id||null,...a});chk(error);return data};return o.id?save():once('new org','org',a,save)},

  /* ---- the licensing documents of an institution, shared by its people (org_items, module docs) ---- */
  /* null: orgs.sql is not installed. An external person has no rows here: each opening is asked for by itself and recorded */
  async orgDocs(){const w=await reachOf();if(!w)return null;const may=new Map(w.access.filter(a=>a.module==='docs').map(a=>[a.org_id,a]));if(!may.size)return {orgs:[],rows:[]};
    const {data,error}=await sb.from('org_items').select('org_id,key,data').eq('module','docs').in('key',['docs','amuta']);chk(error);
    return {orgs:w.orgs.filter(x=>may.has(x.id)).map(x=>({...x,can:may.get(x.id).can_write,direct:may.get(x.id).direct})),rows:(data||[]).filter(x=>may.has(x.org_id))}},
  async orgDocsOpen(org){const {data,error}=await sb.rpc('org_open',{target:org,module_id:'docs'});chk(error);return (data||[]).map(r=>({org_id:r.org_id,key:r.key,data:r.data}))},
  async orgDoc(org,key){const {data,error}=await sb.from('org_items').select('org_id,key,data').eq('org_id',org).eq('key',key).eq('module','docs');chk(error);return (data||[])[0]||null},
  /* v: the mark of the version that was seen, or null for a new row. Returns the new mark, or null when somebody else saved first */
  async orgDocSave(org,key,d,v){const data={...d,v:crypto.randomUUID().slice(0,13)};
    if(v===null){const {error}=await sb.from('org_items').insert({org_id:org,key,module:'docs',data});if(error&&error.code==='23505')return null;chk(error);return data.v}
    const q=sb.from('org_items').update({data}).eq('org_id',org).eq('key',key),{data:r,error}=await (v?q.eq('data->>v',v):q.is('data->>v',null)).select('key');chk(error);return r.length?data.v:null},

  /* ---- calculators that an institution opened for its people (org_items, a row for each calculation) ---- */
  async orgCalcs(mods){const w=await reachOf();return w?w.orgs.map(o=>({...o,mods:Object.fromEntries(w.access.filter(a=>a.org_id===o.id&&mods.includes(a.module)).map(a=>[a.module,{can:a.can_write,direct:a.direct}]))})).filter(o=>Object.keys(o.mods).length):[]},
  /* the newest rows, up to max: somebody who may write in one institution cannot make the entrance of everybody slow */
  async orgCalcRows(orgs,mods,max){const {data,error}=await sb.from('org_items').select('org_id,module,key,data,created_at').in('org_id',orgs).in('module',mods).order('created_at',{ascending:false}).order('key').limit(max);chk(error);return data||[]},
  async orgOpen(org,module,max){const {data,error}=await sb.rpc('org_open',{target:org,module_id:module}).limit(max);chk(error);return data||[]},
  /* the key is made once for a calculation, so the same key again means that it was saved and only the answer was lost */
  async orgCalcSave(org,module,key,data){const {error}=await sb.from('org_items').insert({org_id:org,module,key,data});if(error&&error.code!=='23505')chk(error)},
  async orgCalcDel(org,key){const {data,error}=await sb.from('org_items').delete().eq('org_id',org).eq('key',key).select('key');chk(error);if(!data.length)throw new Error('row-level security')},

  /* ---- working data of an institution, kept encrypted (supabase/org-vault.sql, supabase/functions/org-vault) ---- */
  async vaultState(){const {data,error}=await sb.rpc('vault_state');chk(error);return data},
  /* An answer without our own sentence means that the function was cut off (too much at the same moment). Reading a list again is
     harmless, so it is tried once more. A save is not: it may have been written, and the message says so */
  vaultCall(q){const ask=()=>this.vaultAsk(q);return ['save','restore'].includes(q.action)?during(ask):ask()},
  async vaultAsk(q){let mark='';if(q.action==='save'){mark=await printOf(q);q={...q,rows:keyed(mark,q.rows)}}
   for(let again=['list','mine','mine_pupils','bin'].includes(q.action);;again=false){
    const {data,error}=await sb.functions.invoke('org-vault',{body:q});if(!error){cards.delete(mark);return data}
    let m='';try{m=(await error.context.json()).error}catch(e){}if(typeof m==='string'&&m)throw new Error(m);
    if(!again)throw new Error(['save','restore'].includes(q.action)?'no answer':'failed');
    await new Promise(r=>setTimeout(r,400+Math.random()*1200))}},
  async vaultDelete(org,mod,ids,revs){const {error}=await during(()=>sb.rpc('vault_delete',{target:org,mod,ids,...(revs?{revs}:{})}));chk(error)},
  /* erasing takes two people. mod: one kind, whose cards move to the recycle bin; without it, everything of the institution, for good */
  async vaultEraseState(org,mod=''){const {data,error}=await sb.rpc('vault_erase_state',{target:org,mod});chk(error);return data},
  async vaultEraseAsk(org,name,mod=''){const {error}=await sb.rpc('vault_erase_ask',{target:org,confirm_name:name,mod});chk(error)},
  async vaultEraseCancel(org,mod=''){const {error}=await sb.rpc('vault_erase_cancel',{target:org,mod});chk(error)},
  async vaultErase(org,name,mod=''){const {data,error}=await sb.rpc('vault_erase',{target:org,confirm_name:name,mod});chk(error);return data},
  async vaultPeople(org){const {data,error}=await sb.rpc('vault_people_list',{target:org});chk(error);return data||[]},
  /* teachers who may see the names of their own pupils (org-vault-pupils.sql). Before that file runs: null, and nothing is offered */
  async vaultPupilsAllowed(org){const {data,error}=await sb.rpc('vault_pupils_allowed',{target:org});return error?null:data},
  async vaultPupilsAllow(org,member,allowed){const {error}=await sb.rpc('vault_pupils_allow',{target:org,member,allowed});chk(error)},
  async vaultPupilsOn(org){const {data,error}=await sb.rpc('vault_mine_pupils_on',{target:org});return !error&&data===true},
  async vaultPeopleSet(org,member,person){const {error}=await sb.rpc('vault_people_set',{target:org,member,person_id:person});chk(error)},
  async vaultHistory(org,mod,before=null){const {data,error}=await sb.rpc('vault_history',{target:org,mod,before});chk(error);return data||[]},

  /* ---- mail that becomes a suggested task (supabase/mail-in.sql) ---- */
  async mailList(){const {data,error}=await sb.rpc('mail_in_list');chk(error);return data},
  async mailBox(inst,act,senders){const {error}=await sb.rpc('mail_box_set',{box_inst:inst,act,box_senders:senders||null});chk(error)},
  async mailDone(id){const {error}=await sb.rpc('mail_draft_done',{draft:id});chk(error)},

  /* ---- financial strength: computed on the server; the database decides what each user may see ---- */
  async strengthCalc(input){const {data,error}=await sb.rpc('strength_calc',{input});chk(error);return data},

  /* ---- technical errors (supabase/client-errors.sql): a failure here must never disturb the user ---- */
  async logClientError(ver,screen,place,message){try{await sb.rpc('log_client_error',{ver,screen,place,message})}catch(e){}},
  async errorList(){const {data,error}=await sb.from('client_errors').select('last_at,hits,version,screen,place,message').order('last_at',{ascending:false}).limit(500);chk(error);return data||[]},
  async errorClear(){const {error}=await sb.rpc('admin_clear_errors');chk(error)},
  /* ---- messages to the system admin (supabase/support.sql) ---- */
  /* false for a person who works only through an institution, until supabase/member-access.sql is installed */
  async hasAccess(){const {data,error}=await sb.rpc('has_access');if(error&&error.code==='PGRST202')return false;chk(error);return data===true},
  async supportList(){const id=await myId();
    const {data,error}=await sb.from('support_messages').select('id,topic,body,created_at,reply,closed,answered_at').eq('user_id',id).order('id',{ascending:false}).limit(200);chk(error);return data||[]},
  async supportSend(topic,body){await once('support','support',{topic,body},async()=>{const {error}=await sb.from('support_messages').insert({topic,body});chk(error)})},
  async adminSupportList(){const {data,error}=await sb.rpc('admin_list_support');chk(error);return data||[]},
  async adminSupportAnswer(id,answer,done){const {error}=await sb.rpc('admin_answer_support',{message:id,answer,done});chk(error)},

  /* ---- explanations, information center, calendar, help (supabase/site-content.sql). A client receives only exposed items ---- */
  async contentList(asAdmin){
    const {data,error}=asAdmin?await sb.rpc('admin_list_content').not('key','like','info:r-%'):await sb.from('site_content').select('key,kind,data,status,sort').not('key','like','info:r-%').order('kind').order('sort').order('key').limit(1000);chk(error);return data||[]},
  /* the procedures of the Ministry (rules.js), items info:r-…: they are many, so only a short list of them is read with the rest, and the texts by subject. An empty subject: all of them */
  async rulesIndex(asAdmin){const c='key,status,data->>subj,data->>name,data->>cat,data->at,data->n',q=asAdmin?sb.rpc('admin_list_content').select(c+',visible'):sb.from('site_content').select(c);
    const {data,error}=await q.like('key','info:r-%').order('sort').order('key').limit(1000);chk(error);return data||[]},
  async rulesOf(subject,asAdmin){if(!/^[a-z0-9-]*$/.test(subject))throw new Error('subject');const q=asAdmin?sb.rpc('admin_list_content').select('key,data'):sb.from('site_content').select('key,data');
    const {data,error}=await q.like('key','info:r-'+(subject?subject+'-':'')+'%').order('key').limit(1000);chk(error);return (data||[]).filter(r=>!subject||r.data.subj===subject)},
  async contentSave(x){const {error}=await sb.rpc('admin_save_content',{item_key:x.key,item_kind:x.kind,item_data:x.data,item_status:x.status,item_note:x.note});chk(error)},
  async contentExpose(key,expose){const {error}=await sb.rpc('admin_expose_content',{item_key:key,expose});chk(error)},
  async contentDelete(key){const {error}=await sb.rpc('admin_delete_content',{item_key:key});chk(error)},

  /* ---- license packages (supabase/license-packages.sql), admin only ---- */
  async packageList(){const {data,error}=await sb.rpc('admin_list_packages');chk(error);return data||[]},
  async packageSave(p){const {error}=await sb.rpc('admin_save_package',{pkg:p.id,pkg_name:p.name,pkg_months:p.months,mods:p.modules,pkg_max:p.max,pkg_ready:p.ready});chk(error)},
  async packageDelete(id){const {error}=await sb.rpc('admin_delete_package',{pkg:id});chk(error)},

  /* audit log: written by the database itself (supabase/audit-log.sql). Newest first; pass the last id for older rows */
  async auditList(beforeId,limit){
    let q=sb.from('audit_log').select('id,at,actor,actor_email,via,action,target,target_email,detail').order('id',{ascending:false}).limit(limit||200);
    if(beforeId)q=q.lt('id',beforeId);
    const {data,error}=await q;chk(error);return data||[]},

  /* the exports only, for the unusual downloads screen (export-watch.js) */
  async exportLog(since,beforeId,limit){
    let q=sb.from('audit_log').select('id,at,actor,actor_email,detail').eq('action','export').gte('at',since).order('id',{ascending:false}).limit(limit);
    if(beforeId)q=q.lt('id',beforeId);
    const {data,error}=await q;chk(error);return data||[]},

  /* sign-in log and approved admin browsers (supabase/signins.sql). key: this browser's random key, see signins.js */
  async signinList(beforeId,flagged){const {data,error}=await sb.rpc('admin_list_signins',{before_id:beforeId||null,only_flagged:!!flagged});chk(error);return data||[]},
  async deviceCheckin(key){const {error}=await sb.rpc('admin_device_checkin',{device_key:key});chk(error)},
  async deviceList(key){const {data,error}=await sb.rpc('admin_list_devices',{device_key:key});chk(error);return data||[]},
  async deviceSet(key,id,approve,name){const {error}=await sb.rpc('admin_set_device',{device_key:key,target:id,approve,device_name:name});chk(error)},

  /* ---- data: one row per item, protected by row level security ---- */
  async list(){
    const id=await myId(),l=await itemsOf(id);owner=id;known=new Map();newest='';sent.clear();l.forEach(r=>{know(r.key,r.updated_at);if(r.updated_at>newest)newest=r.updated_at});return plain(l)},
  /* was an item added or changed since, not by this page? One small request. A deletion elsewhere is not seen */
  async changed(){const id=await myId();let q=sb.from('items').select('key,updated_at').eq('user_id',id);if(newest)q=q.gt('updated_at',newest);
    const {data,error}=await q.order('updated_at',{ascending:false}).limit(50);chk(error);
    if(data.some(r=>known.get(r.key)!==r.updated_at))return true;if(data[0])newest=data[0].updated_at;return false},
  /* Never writes over what another tab or device saved after this page read the item: then it throws CHANGED, and nothing is written.
     The database lets a user change only their own rows. The session is not asked for before the save: after the computer woke up it may be missing for a moment (again) */
  async put(o){
    const {key,kind,ts,...rest}=o,row={kind,ts,data:rest},mine=print(kind,rest),T=()=>sb.from('items'),was=sent.get(key),who=owner||await myId();
    const change=async at=>{const {data,error}=await T().update(row).eq('user_id',who).eq('key',key).eq('updated_at',at).select('key,updated_at');chk(error);return data[0]};
    const add=async()=>{const {data,error}=await T().insert({user_id:who,key,...row}).select('key,updated_at');if(error&&error.code==='23505')return null;chk(error);return data[0]};
    const done=at=>{sent.delete(key);know(key,at)};
    sent.set(key,mine);const at=known.get(key);let r=at?await change(at):await add();if(r)return done(r.updated_at);
    const {data,error}=await T().select('kind,data,updated_at').eq('user_id',who).eq('key',key);chk(error);const now=data[0],there=now&&print(now.kind,now.data);
    if(there===mine)return done(now.updated_at);   // it was saved, and only the answer was lost
    if(now&&now.updated_at===at){const {data,error}=await T().upsert({user_id:who,key,...row},{onConflict:'user_id,key'}).select('updated_at');chk(error);return done(data[0].updated_at)}   // not changed: the database refuses this user, and says why
    if(now&&there===was&&(r=await change(now.updated_at)))return done(r.updated_at);   // an earlier try of this page
    /* Gone: deleted elsewhere, or this user may not enter any more (the license ended). A row without a time is never written: the database first says whether the user may write */
    else if(!now){const {error}=await T().insert({user_id:who,key,...row,ts:null});if(error&&error.code!=='23502')chk(error)}
    sent.delete(key);throw Object.assign(new Error('changed elsewhere'),{code:'CHANGED'})},
  async del(key){const id=await myId();const {error}=await sb.from('items').delete().eq('user_id',id).eq('key',key);chk(error);known.delete(key);sent.delete(key)},
  /* ---- activity log: append-only; the browser writes 'user' rows, the server writes 'system' rows ---- */
  async logList(limit){const id=await myId();
    const {data,error}=await sb.from('activity_log').select('at,source,action,detail').eq('user_id',id).order('at',{ascending:false}).limit(limit||300);chk(error);return data||[]},
  /* topic: the screen it was done in. The column comes with supabase/activity-log.sql; until then the row is kept without it */
  async log(action,detail,topic){try{const id=await myId(),row={user_id:id,action:String(action).slice(0,80),detail:String(detail||'').slice(0,500)};
    if(topic&&!noTopic){const {error}=await sb.from('activity_log').insert({...row,topic:String(topic).slice(0,60)});if(!noColumn(error))return;noTopic=true}
    await sb.from('activity_log').insert(row)}catch(e){}},
  /* own rows of some topics, and older rows that carry the topic's name only. Newest first */
  async logFor(topics,names,limit){const id=await myId(),own=()=>sb.from('activity_log').select('at,source,action,detail').eq('user_id',id);
    const get=async(l,f)=>(await Promise.all(l.map(async x=>{const {data,error}=await f(own(),x).order('at',{ascending:false}).limit(limit);chk(error);return data||[]}))).flat();
    let rows=[];if(!noTopic)try{rows=await get(topics,(q,x)=>q.eq('topic',x))}catch(e){if(!noColumn(e))throw e;noTopic=true}
    const old=await get(names,(q,x)=>noTopic?q.eq('detail',x):q.eq('topic','').eq('detail',x));
    return rows.concat(old).sort((a,b)=>a.at<b.at?1:a.at>b.at?-1:0).slice(0,limit)},
  /* the automatic checks: their state now, and when they ran or did not (admin only, supabase/job-log.sql) */
  async jobs(){const {data,error}=await sb.rpc('admin_jobs');chk(error);return data},
  /* call before handing over any file with a list of students or employees; on an error, do not export */
  async logExport(what,rows){const {error}=await sb.rpc('log_export',{what,row_count:rows});chk(error)},
  /* a file or a print about to leave the site; returns {at, code}. Called by exports.js, which also marks the file.
     Before supabase/export-control.sql is run there is no number, only the older record of a download. */
  async exportStart(what,rows,how){const {data,error}=await sb.rpc('export_start',{what,row_count:rows,how});
    if(error&&error.code==='PGRST202'){if(how==='download')await this.logExport(what,rows);return {at:new Date().toISOString()}}
    chk(error);return data},
  /* what is switched off for a user (admin: for any user); throws before export-control.sql is run */
  async exportRules(userId){const {data,error}=await sb.from('profiles').select('export_blocked').eq('id',userId||await myId()).maybeSingle();chk(error);return data&&data.export_blocked||[]},
  async adminSetExportRules(userId,blocked){const {error}=await sb.rpc('admin_set_export_rules',{target:userId,blocked});chk(error)},
  async auditByCode(code){const {data,error}=await sb.from('audit_log').select('at,actor,actor_email,detail').eq('action','export').eq('detail->>code',code).limit(5);chk(error);return data||[]},
  /* ---- export and account deletion (supabase/account-data.sql) ---- */
  async exportAccount(userId){const {data,error}=await sb.rpc('export_account',userId?{target:userId}:{});chk(error);return data},
  async deletionRequest(){const id=await myId();const {data,error}=await sb.from('deletion_requests').select('requested_at').eq('user_id',id).maybeSingle();chk(error);return data?data.requested_at:null},
  async requestDeletion(){const {error}=await sb.rpc('request_account_deletion');chk(error)},
  async cancelDeletion(){const {error}=await sb.rpc('cancel_account_deletion');chk(error)},
  async deletionRequests(){const {data,error}=await sb.from('deletion_requests').select('user_id,requested_at').order('requested_at');chk(error);return data||[]}, // admin: everyone's
  async adminDeleteAccount(userId,email){const {error}=await sb.rpc('admin_delete_account',{target:userId,confirm_email:email});chk(error)},
  /* saved items and the activity log together, in the database (supabase/privacy.sql) */
  async deleteAllData(){const {error}=await sb.rpc('delete_my_data');chk(error)}
});
})();
