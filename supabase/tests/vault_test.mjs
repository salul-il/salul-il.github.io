/* Tests for supabase/org-vault.sql together with supabase/functions/org-vault: the real function against a throwaway local
   database, through a stand-in for the REST address. Run through run.sh or scripts/test-db.sh. Everything here is made up. */
import {execFileSync} from 'node:child_process';
import {service} from '../functions/org-vault/core.mjs';
import {keyring,toolsOf,newKey,b64} from '../functions/org-vault/keys.mjs';

if(!/^(localhost|127\.0\.0\.1|\/.*)$/.test(process.env.PGHOST||''))throw new Error('Local databases only');
let ran=0,bad=0;
const check=(name,ok,got)=>{ran++;if(!ok){bad++;console.log('FAIL',name,'|',JSON.stringify(got))}};
const psql=q=>{try{return {out:execFileSync('psql',['-XqAtU','postgres','-v','ON_ERROR_STOP=1'],{input:q,encoding:'utf8',maxBuffer:1e8,stdio:['pipe','pipe','pipe']}).trim()}}catch(e){return {err:String(e.stderr)}}};
const db=q=>{const r=psql(q);if(r.err)throw new Error(r.err+'\n'+q.slice(0,300));return r.out};
const quote=v=>v===null||v===undefined?'null':typeof v==='number'?String(v):Array.isArray(v)&&(v.length===0||typeof v[0]==='string')?`'{${v.join(',')}}'`:`'${(typeof v==='object'?JSON.stringify(v):String(v)).replace(/'/g,"''")}'`;
const U={},HIGH=new Set();
const claims=(who,aal)=>JSON.stringify({sub:U[who],aal:aal||(HIGH.has(who)?'aal2':'aal1')});
const as=(who,q,aal)=>psql(`set role authenticated; set request.jwt.claims = '${claims(who,aal)}'; ${q}`);
const account=(who,high=true)=>{U[who]=db(`insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ('v-${who}@example.test', now(), '{"full_name":"${who}"}') returning id`);
  db(`update public.profiles set status='approved', approved_at=now() where id='${U[who]}'`);if(high)HIGH.add(who)};
const org=(kind,parent,name,mods="array['payees','team','budgets','transfers','schedule','pupils','myschedule','absences','forecasts','banks','fees','vat']")=>db(`insert into public.orgs (kind,parent,name,modules,license_until,max_members) values ('${kind}',${parent?`'${parent}'`:'null'},'${name}',${mods},${parent?'null':'current_date+365'},50) returning id`);
const member=(o,who,role,perms='{}',high)=>{if(!U[who])account(who,high);db(`insert into public.org_members (org_id,user_id,role,perms) values ('${o}','${U[who]}','${role}','${perms}')`)};

/* the REST address: the token carries the claims, as the real one does after checking its signature */
const wire=[];
const rest=async(url,o)=>{const fn=url.split('/').pop(),a=JSON.parse(o.body),part=o.headers.Authorization.split('.')[1],c=Buffer.from(part,'base64url').toString();wire.push(o.body);
  const r=psql(`set role authenticated; set request.jwt.claims = '${c}'; select to_json(public.${fn}(${Object.entries(a).map(([k,v])=>`${k} => ${k==='rows_in'?quote(JSON.stringify(v)):quote(v)}`).join(', ')}));`);
  if(r.err){const m=/ERROR:\s+(.*)/.exec(r.err)[1];return new Response(JSON.stringify({message:m,code:/not allowed|vault closed|daily limit/.test(m)?'42501':'P0001'}),{status:/not allowed|vault closed|daily limit/.test(m)?403:400})}
  return new Response(r.out||'null')};
const K1='a1:'+b64(newKey()),K2='b2:'+b64(newKey()),GATE=b64(newKey()),SITE='https://site.example.test';
const env={url:'http://rest',apikey:'pub',master:K1,gate:GATE,origins:[SITE]};
let fn=service(env,rest);
const call=async(who,q,o={})=>{const t='Bearer e.'+Buffer.from(claims(who,o.aal)).toString('base64url')+'.s';
  const r=await (o.fn||fn)(new Request('http://f/',{method:'POST',headers:{origin:o.origin||SITE,authorization:t},body:JSON.stringify(q)}));return {status:r.status,...await r.json()}};
const refused=(name,r,why)=>check(name,r.error===why,r);

const A=org('owner',null,'Vault Owner A'),A1=org('institution',A,'Vault School A1'),A2=org('institution',A,'Vault School A2'),B1=org('institution',null,'Vault School B1');
member(A,'v_top','manager');member(A1,'v_head','manager');member(A1,'v_office','staff','{"payees":"write"}');member(A1,'v_reader','staff','{"payees":"read"}');
member(A1,'v_weak','staff','{"payees":"write"}',false);member(A1,'v_pay','external','{"team":"read"}');member(B1,'v_other','manager');member(A1,'v_vat','staff','{"vat":"write"}');
account('v_sys');db(`update public.profiles set role='admin' where id='${U.v_sys}'`);
const P={name:'ספק לדוגמה',kind:'supplier',address:'רחוב הדוגמה 1'},H={id:'123456782',bank:'12',branch:'345',account:'67890123'};
const add=(m='payees',data=P,hidden=H,org=A1)=>({action:'save',module:m,org,rows:[{data,hidden}]});

/* ---- off until it is switched on ---- */
check('off after the script',db('select count(*) from public.vault_config')==='0');
check('the site is told it is off',as('v_head','select public.vault_state()').out==='{"on": false}');
refused('nothing can be saved while off',await call('v_head',add()),'vault closed');
db(`insert into public.vault_config (enabled, gate) values (false, encode(sha256(convert_to('${GATE}','UTF8')),'hex'))`);
refused('a gate alone does not switch it on',await call('v_head',add()),'vault closed');
db('update public.vault_config set enabled = true');
refused('no master key: closed',await call('v_head',add(),{fn:service({...env,master:''},rest)}),'vault closed');
refused('a wrong gate',await call('v_head',add(),{fn:service({...env,gate:'x'},rest)}),'vault closed');

/* ---- who ---- */
let r=await call('v_office',add());const id=r.rows&&r.rows[0].id;check('staff with permission saves',r.status===200&&r.rows[0].rev===1,r);
const st=who=>JSON.parse(as(who,'select public.vault_state()').out);
const list=(who,m='payees',o=A1,x)=>call(who,{action:'list',module:m,org:o},x),open=(who,ids,why='view',m='payees',o=A1)=>call(who,{action:'open',module:m,org:o,ids,why});
r=await list('v_reader');check('a reader sees the list, last digits only',r.rows.length===1&&r.rows[0].data.name===P.name&&r.rows[0].data.last.id==='6782'&&r.rows[0].data.last.account==='0123'&&!JSON.stringify(r).includes(H.id)&&!JSON.stringify(r).includes(H.account),r);
check('and who changed it',r.rows[0].by==='v_office',r);
r=await open('v_reader',[id]);check('a reader opens the hidden fields',r.rows[0].hidden.account===H.account&&r.rows[0].hidden.id===H.id,r);
refused('a reader does not save',await call('v_reader',add()),'not allowed');
refused('a reader does not open for a change',await open('v_reader',[id],'edit'),'not allowed');
check('the owner manager reaches it',(await list('v_top')).rows.length===1);
refused('without two-factor: nothing, staff too',await list('v_weak'),'not allowed');
refused('two-factor of the account does not help a session without it',await list('v_head','payees',A1,{aal:'aal1'}),'not allowed');
refused('another institution',await list('v_other'),'not allowed');
refused('a member of one institution in its sister',await list('v_office','payees',A2),'not allowed');
refused('the other kind of record',await list('v_office','team'),'not allowed');
refused('payroll sees staff and not payees',await list('v_pay'),'not allowed');
check('payroll reads staff',(await list('v_pay','team')).rows.length===0);
refused('another module gives nothing',await list('v_vat'),'not allowed');
refused('the system admin has no access',await list('v_sys'),'not allowed');
r=await call('v_other',{action:'open',module:'payees',org:B1,ids:[id],why:'view'});check('a card of another institution is not found by its id',r.status===200&&r.rows.length===0,r);
r=await call('v_other',{action:'save',module:'payees',org:B1,rows:[{id,rev:1,data:{name:'taken'},hidden:H}]});refused('nor changed',r,'changed meanwhile');

/* the same new card again, after an answer that was lost */
{const key=crypto.randomUUID(),q=(k,name='מוטב שנשלח פעמיים')=>({action:'save',module:'payees',org:A1,rows:[{key:k,data:{...P,name},hidden:{...H,id:'',bank:'',branch:'',account:''}}]}),n=async()=>(await list('v_head')).rows.filter(x=>x.data.name==='מוטב שנשלח פעמיים').length;
 r=await call('v_head',q(key));check('a new card gets the id that the browser made',r.status===200&&r.rows[0].id===key,r);const made=key;
 refused('the second arrival is refused',await call('v_head',q(key)),'changed meanwhile');check('and there is one card',await n()===1);
 refused('also in another institution',await call('v_other',{...q(key),org:B1}),'changed meanwhile');
 r=await call('v_head',q('not an id'));check('what is not an id is not used',r.status===200&&r.rows[0].id!=='not an id'&&await n()===2,r);
 for(const x of [made,r.rows[0].id])as('v_head',`select public.vault_delete('${A1}','payees',array['${x}']::uuid[],null)`);
 const second=r.rows[0].id;refused('the id of a deleted card is not used again',await call('v_office',q(key,'אחר')),'changed meanwhile');refused('nor in another institution',await call('v_other',{...q(key),org:B1}),'changed meanwhile');
 const b=(await call('v_head',{action:'bin',module:'payees',org:A1})).rows.filter(x=>x.cards.some(c=>c.name==='מוטב שנשלח פעמיים'));let back=0;for(const x of b)back+=(await call('v_head',{action:'restore',module:'payees',org:A1,batch:x.batch})).n;check('so it can be restored',back===2&&await n()===2,back);
 r=as('v_head',`select public.vault_delete('${A1}','payees',array['${made}','${second}']::uuid[],null)`);check('and deleted again',r.out==='2',r)}

/* ---- around the function ---- */
const direct=(who,q)=>as(who,q);
for(const t of ['vault_config','vault_keys','vault_marks','vault_records','vault_trash','vault_log','vault_people','vault_people_pupils','vault_erasures'])check('table closed: '+t,/permission denied/.test(direct('v_head',`select * from public.${t}`).err||''));
check('the records cannot be read around the function',/vault closed/.test(direct('v_head',`select public.vault_open('guess','${A1}','payees','{${id}}','view')`).err||''));
check('nor with no gate at all',/vault closed/.test(direct('v_head',`select public.vault_list(null,'${A1}','payees')`).err||''));
for(const f of ["vault_note('"+A1+"','payees','x','{}')","vault_check('a','"+A1+"','payees',false)","vault_access('"+A1+"','payees')",'vault_fields()','vault_modules()',"vault_marked('a','b')","vault_erase_check('"+A1+"','x','')","vault_erase_open('"+A1+"','')",'vault_bin_purge()','vault_bin_days()',"vault_pairs('"+A1+"','"+A1+"')","vault_seen('"+A1+"','payees','"+A1+"')"])check('helper closed: '+f.split('(')[0],/permission denied/.test(direct('v_head','select * from public.'+f).err||''));
check('visitors have nothing',db("select count(*) from pg_proc p where p.proname like 'vault\\_%' and has_function_privilege('anon',p.oid,'execute')")==='0');

/* ---- what is stored ---- */
const dump=()=>db('select coalesce(string_agg(x::text,chr(10)),\'\') from public.vault_records x')+db('select string_agg(x::text,chr(10)) from public.vault_log x')+db('select string_agg(x::text,chr(10)) from public.vault_keys x')+db("select coalesce(string_agg(x::text,chr(10)),'') from public.audit_log x");
const clean=s=>!s.includes(H.id)&&!s.includes(H.account)&&!s.includes('"6782"')&&!s.includes('ספק לדוגמה')&&!s.includes('הדוגמה 1');
check('the database holds nothing readable',clean(dump()));check('nor did it receive it',clean(wire.join('\n')));
check('plain text is refused by the table',/violates check/.test(psql(`insert into public.vault_records (id,org_id,module,body,secret) values (gen_random_uuid(),'${A1}','payees','{"name":"x"}','{"id":"1"}')`).err||''));
await call('v_top',add('payees',{name:'אחר'},H,A2));
const id2=db(`select id from public.vault_records where org_id='${A2}'`);
db(`update public.vault_records set secret=(select secret from public.vault_records where id='${id}') where id='${id2}'`);
check('a ciphertext moved to another institution does not open',(await open('v_top',[id2],'view','payees',A2)).error==='failed');
r=await call('v_office',add('payees',{name:'שני'},{id:'012345674',account:'11112222',bank:'10',branch:'1'}));const id3=r.rows[0].id;
db(`update public.vault_records set secret=(select secret from public.vault_records where id='${id}') where id='${id3}'`);
check('nor on another card of the same institution',(await open('v_head',[id3])).error==='failed');
db(`update public.vault_records set body=(select body from public.vault_records where id='${id}') where id='${id3}'`);
r=await list('v_head');check('a damaged card does not hide the others',r.rows.length===2&&r.rows.filter(x=>x.broken).length===1,r);
check('staff cannot delete a payee',/not allowed/.test(as('v_office',`select public.vault_delete('${A1}','payees','{${id3}}')`).err||''));
{const rv=db(`select rev from public.vault_records where id='${id3}'`),one=(ids,revs)=>as('v_head',`select public.vault_delete('${A1}','payees','{${ids}}','{${revs}}')`);
 check('a card that changed meanwhile is not deleted, nor the others with it',/changed meanwhile/.test(one([id,id3],[+db(`select rev from public.vault_records where id='${id}'`),+rv+1]).err||'')&&db(`select count(*) from public.vault_records where id in ('${id}','${id3}')`)==='2');
 check('fewer versions than cards: refused',/changed meanwhile/.test(one([id,id3],[rv]).err||''));
 check('a manager can',one([id3],[rv]).out==='1')}
r=await call('v_office',{action:'save',module:'payees',org:A1,rows:[{data:{...P,health:'אלרגיה',card:'4580',note:'x'},hidden:{...H,password:'p'}}]});const id4=r.rows[0].id;
check('duplicate identity number is reported',r.rows[0].same===1,r);
r=await open('v_head',[id4]);const seen=(await list('v_head')).rows.find(x=>x.id===id4);check('unknown fields are dropped',!('password' in r.rows[0].hidden)&&!('health' in seen.data)&&!('card' in seen.data)&&!('note' in seen.data),seen);
as('v_head',`select public.vault_delete('${A1}','payees','{${id4}}')`);
/* the change of account that waits for a phone call, and its history (assets/payguard.js) */
{const bank={bank:'10',branch:'800',account:'55554444'},chg={at:'2026-12-20',from:bank,phone:'0300000000',other:false},log=[{t:'phone',at:'2026-12-01',from:'0300000000',to:''},{t:'ok',at:'2026-12-02',from:bank,to:bank,src:'old',phone:'0300000000',who:'דוגמה',by:'בודק'}];
 r=await call('v_office',add('payees',{name:'מוטב שהחליף',phone:'0300000000'},{...H,id:'',chg:{...chg,extra:'x'},log}));const g=r.rows[0].id,row=async()=>(await list('v_head')).rows.find(x=>x.id===g);
 let c=await row();check('the list marks a waiting change and shows no account of it',c.data.last.chg==='1'&&c.data.phone==='0300000000'&&!JSON.stringify(c).includes('5555'),c);
 let o=(await open('v_head',[g])).rows[0].hidden;check('the change and its history open whole, without unknown parts',o.chg.from.account==='55554444'&&!('extra' in o.chg)&&o.log.length===2&&o.log[1].who==='דוגמה',o);
 await call('v_office',{action:'save',module:'payees',org:A1,rows:[{id:g,rev:1,data:{name:'מוטב שהחליף'},hidden:null,last:c.data.last}]});c=await row();check('the mark stays when only the name changed',c.data.last.chg==='1',c);
 await call('v_office',{action:'save',module:'payees',org:A1,rows:[{id:g,rev:2,data:{name:'מוטב שהחליף'},hidden:{...H,id:'',log}}]});c=await row();check('it does not go without a verification',c.data.last.chg==='1',c);
 const now={bank:H.bank,branch:H.branch,account:H.account},ok={t:'ok',at:'2020-01-01',from:bank,to:now,src:'card',phone:'0300000000',who:'איש קשר',by:'מישהו אחר'},put=(rev,hidden,data={name:'מוטב שהחליף'},last)=>call('v_office',{action:'save',module:'payees',org:A1,rows:[{id:g,rev,data,hidden,last}]});
 await put(3,{...H,id:'',log:[...log,{...ok,to:bank}]});c=await row();check('nor with a verification of another account',c.data.last.chg==='1',c);
 await put(4,{...H,id:'',log:[...log,ok]});c=await row();check('and goes when the change was verified',!c.data.last.chg,c);
 o=(await open('v_head',[g])).rows[0].hidden;check('the history keeps who really recorded it, and when',o.log.at(-1).by==='v_office'&&o.log.at(-1).at!=='2020-01-01'&&o.log.some(x=>x.who==='דוגמה'),o.log);
 await put(5,null,{name:'מוטב שהחליף',phone:'0311111111'},{id:'0000',account:'9999'});c=await row();o=(await open('v_head',[g])).rows[0].hidden;check('the last digits do not come from the browser',c.data.last.account==='0123'&&!('id' in c.data.last),c);
 check('a phone that changed is in the history',o.log.at(-1).t==='phone'&&o.log.at(-1).to==='0311111111',o.log);
 await put(6,{...H,id:'',account:'22223333'});c=await row();o=(await open('v_head',[g])).rows[0].hidden;check('another account waits, whatever the browser sent',c.data.last.chg==='1'&&o.chg.from.account===H.account&&o.chg.phone==='0311111111'&&o.log.length>=4,o);
 await put(7,{...H,id:''});c=await row();check('back to the account from before: nothing waits',!c.data.last.chg,c);
 await put(8,{});c=await row();check('an emptied account waits too',c.data.last.chg==='1',c);
 await put(9,{account:'22223333',bank:'12',branch:'345'});o=(await open('v_head',[g])).rows[0].hidden;check('and does not make the next one look new',o.chg&&o.chg.from.account===H.account,o);
 const big={bank:'א'.repeat(40),branch:'1'.repeat(10),account:'1'.repeat(20),iban:'א'.repeat(40)},most=Array(20).fill({t:'ok',at:'2026-12-02',from:big,to:big,src:'known',phone:'1'.repeat(30),who:'א'.repeat(60),second:'א'.repeat(60),by:'א'.repeat(60)});
 r=await call('v_office',add('payees',{name:'היסטוריה ארוכה'},{...H,id:'',log:most}));const lg=r.rows[0].id;r=await call('v_office',{action:'save',module:'payees',org:A1,rows:[{id:lg,rev:1,data:{name:'היסטוריה ארוכה'},hidden:{account:'1',bank:'12',branch:'1'}}]});check('the longest history fits, and with a change that waits',!r.error,r);as('v_head',`select public.vault_delete('${A1}','payees','{${lg}}')`);
 for(const [n,x] of [['a list that is not a list',{log:'x'}],['too many lines',{log:Array(21).fill(log[0])}],['an unknown line',{log:[{t:'x',at:'2026-12-02'}]}],['a date that is not a date',{chg:{...chg,at:'<b>'}}],['a change without an account',{chg:{at:'2026-12-02'}}]])refused(n+' is refused',await call('v_office',add('payees',P,{...H,...x})),'bad request');
 refused('a long part too',await call('v_office',add('payees',P,{...H,chg:{...chg,phone:'1'.repeat(31)}})),'too long');
 r=await call('v_head',add('team',{name:'עובד'},{idn:'123456782',chg}));o=(await open('v_head',[r.rows[0].id],'view','team')).rows[0].hidden;check('only payees have it',!('chg' in o),o);
 as('v_head',`select public.vault_delete('${A1}','team','{${r.rows[0].id}}')`);as('v_head',`select public.vault_delete('${A1}','payees','{${g}}')`)}
/* the rest of the working data: absences, estimates, banks and commitments, parents' payments. Each is a document kept in parts */
{const put=(m,name,hidden,x={})=>call('v_head',{action:'save',module:m,org:A1,rows:[{...(x.id?{id:x.id,rev:x.rev}:{}),data:{name,...x.data},hidden}]});
 const back=async m=>{const l=(await list('v_head',m)).rows,o=(await open('v_head',l.map(x=>x.id),'view',m)).rows;return Object.fromEntries(l.map(x=>[x.data.name,o.find(y=>y.id===x.id).hidden]))},eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const month={rows:[{id:'r1',who:'p1',from:'2026-12-01',to:'2026-12-02',type:'sick',h1:2,h2:3},{id:'r2',who:'p2',from:'2026-12-30',to:'2027-01-02',type:'leave'}],covers:{'r1|2026-12-01|2':{by:'x:e1',st:''},'r1|2026-12-01|3':{by:'p2',st:'win'},'r1|2026-12-02|2':{by:'-',st:''}}};
 const set={ext:[{id:'e1',name:'ממלא מקום לדוגמה'}],off:[{name:'חופשה',from:'2026-12-08',to:'2026-12-10'}],offer:['win','stay'],ind:false,admin:true,nos:{p1:'1234'}};
 r=await put('absences','2026-12',{...month,rows:month.rows.map(x=>({...x,reason:'סיבה סודית'})),note:'סוד'});check('absences are saved',!r.error,r);await put('absences','set',{set});
 let o=await back('absences');check('absences come back whole, and nothing of a reason',eq(o['2026-12'],month)&&eq(o.set.set,set),o);
 refused('the same month twice is refused, also when two people add it at once',await put('absences','2026-12',month),'changed meanwhile');
 for(const [n,x] of [['a type that is not in the list',{...month,rows:[{...month.rows[0],type:'שפעת'}]}],['a day that is not a date',{...month,rows:[{...month.rows[0],from:'1.12'}]}],['a name instead of an id',{...month,rows:[{...month.rows[0],who:'ישראל'}]}],['a strange stand-in',{...month,covers:{'r1|2026-12-01|2':{by:'<b>',st:''}}}]])refused('absences: '+n+' is refused',await put('absences','2026-11',x),'bad request');
 const three=v=>[v,'','-3'],one=n=>({name:n,size:'20',cost:'1000',stu:three('1'),cls:three(''),sal:three('2'),cut:three(''),inc:three(''),oth:three(''),exp:three('4')}),est={base:{students:'100',per:'1,000'},src:'הוקלד ביד',list:[one('פחות תלמידים'),one('כיתה חדשה')]};
 r=await put('forecasts','plan',est,{data:{year:'2027'}});check('an estimate is saved',!r.error,r);o=await back('forecasts');check('and comes back whole',eq(o.plan,est),o.plan);
 refused('seven estimates are refused',await put('forecasts','x',{...est,list:Array(7).fill(one('x'))}),'bad request');
 const acc={accounts:[{id:'a1',name:'עו״ש לדוגמה',line:5000,bal:-120.55,date:'2026-12-20'},{id:'a2',name:'חיסכון',line:0}],end:'school'};
 const flow={plan:[{id:'l1',dir:'out',kind:'exp',name:'שכירות',amount:4000,freq:'m',src:'c:k1',day:10,from:'2026-09',to:'',step:3},{id:'l2',dir:'in',kind:'inc',amount:1.5,freq:'o',src:'',date:'2027-01-05'}]};
 const com={commits:[{id:'k1',type:'lease',name:'מבנה לדוגמה',end:'2027-08-31',after:'ask',before:60,amount:4000,freq:'3',pay:'2027-01-10'}]};
 r=await put('banks','accounts',{...acc,accounts:acc.accounts.map(a=>({...a,rows:[{date:'2026-12-01',net:5,text:'העברה מאדם פרטי'}],account:'123456'}))});check('balances are saved',!r.error,r);await put('banks','plan',flow);r=await put('banks','commits',com);check('commitments are saved',!r.error,r);
 o=await back('banks');check('they come back whole, without bank movements or account numbers',eq(o.accounts,acc)&&eq(o.plan,flow)&&eq(o.commits,com),o);
 for(const [n,name,x] of [['an amount that is not a number','plan',{plan:[{...flow.plan[0],amount:'4000'}]}],['a line that copies the text of the bank','plan',{plan:[{...flow.plan[0],src:'-העברה מאדם פרטי'}]}],['a balance without a number','accounts',{accounts:[{id:'a',name:'x',date:'2026-12-20'}]}],['an unknown commitment','commits',{commits:[{...com.commits[0],type:'x'}]}]])refused('banks: '+n+' is refused',await call('v_head',{action:'save',module:'banks',org:A1,rows:[{data:{name},hidden:x}]}),'bad request');
 const li={kids:[{id:'k1',name:'תלמיד לדוגמה',cls:'א1',parent:'הורה לדוגמה'}],charges:[{id:'c1',name:'טיול',type:'תשלומי רשות',ag:15000,due:'2026-12-01',n:3}],over:{'k1|c1':0}},pays={pays:[{id:'p1',kid:'k1',date:'2026-12-05',ag:5000,how:'שיק',c:'c1'}]};
 r=await put('fees','l1',{...li,kids:li.kids.map(k=>({...k,id2:'123456782',phone:'050'}))},{data:{title:'מוסד לדוגמה',year:'תשפ״ז'}});check('a list of parents is saved',!r.error,r);await put('fees','l1/2026-12',pays,{data:{month:'2026-12'}});
 o=await back('fees');check('and comes back whole, without other details',eq(o.l1,li)&&eq(o['l1/2026-12'],pays),o);
 refused('a sum that is not whole is refused',await put('fees','l1/2026-11',{pays:[{...pays.pays[0],ag:1.5}]}),'bad request');
 const wide={pays:Array.from({length:2000},(_,i)=>({id:'m8x1y2z3'+i,kid:'m8x1y2z3abc'+i%700,date:'2026-11-05',ag:12345,how:'העברה בנקאית',c:'m8x1y2z3c1'}))};
 r=await put('fees','l1/2026-10',wide);check('two thousand payments in a month fit',!r.error,r);
 check('nothing of it is readable in the database',!/לדוגמה|"sick"|2026-12-05/.test(db(`select string_agg(body||secret||idx,'') from public.vault_records where org_id='${A1}' and module in ('absences','forecasts','banks','fees')`)));
 for(const m of ['absences','forecasts','banks','fees']){refused(m+': no permission, no list',await list('v_office',m),'not allowed');refused(m+': another institution',await list('v_head',m,B1),'not allowed')}
 refused('no more than a list of the right kind',await call('v_head',{action:'save',module:'fees',org:A1,rows:[{data:{name:'l9'},hidden:{kids:'x'}}]}),'bad request');
 db(`delete from public.vault_records where org_id='${A1}' and module in ('absences','forecasts','banks','fees')`)}
/* yearly budgets and transfers */
{const plan={parts:[{name:'כיבוד',amount:'1000'}],acts:[{id:'a',cat:'מסיבה',name:'מסיבת דוגמה',part:'כיבוד',items:[{name:'אולם',supplier:'ספק סודי',plan:'500',actual:''}]}]};
 const put=(rows,m='budgets',who='v_head')=>call(who,{action:'save',module:m,org:A1,rows});
 r=await put([{data:{name:'תשפ״ז',frame:'5000',extra:'x'},hidden:{...plan,health:'x'}}]);const g=r.rows[0].id;
 let c=(await list('v_head','budgets')).rows[0];check('the list of budgets has the year and the frame only',c.data.name==='תשפ״ז'&&c.data.frame==='5000'&&!('extra' in c.data)&&!JSON.stringify(c).includes('סודי'),c);
 let o=(await open('v_head',[g],'view','budgets')).rows[0].hidden;check('a budget opens whole, without unknown parts',o.acts[0].items[0].supplier==='ספק סודי'&&o.parts[0].amount==='1000'&&!('health' in o),o);
 check('a budget is not readable in the database',!db(`select body||secret from public.vault_records where id='${g}'`).includes('סודי'));
 r=await put([{data:{name:'תשפ״ז'},hidden:plan}]);check('a second budget of the same year is reported',r.rows[0].same===1,r);as('v_head',`select public.vault_delete('${A1}','budgets','{${r.rows[0].id}}')`);
 const wide={parts:[],acts:Array.from({length:60},(_,i)=>({id:'a'+i,cat:'x',name:'פעילות גדולה',part:'x',items:Array.from({length:25},()=>({name:'פריט לדוגמה',supplier:'ספק לדוגמה',plan:'100.50',actual:'99.90'}))}))};
 r=await put([{id:g,rev:1,data:{name:'תשפ״ז'},hidden:wide}]);check('a large budget fits',!r.error,r);
 r=await put([{data:{name:'x'},hidden:{parts:[],acts:Array(300).fill({...wide.acts[0],items:Array(200).fill({name:'א'.repeat(50)})})}}]);check('one too large is refused',r.error==='too long',r);
 {const buy=[{name:'הגברה',rent:'1.250,50',price:'5000',keep:'',life:'6'}];r=await put([{data:{name:'קנייה'},hidden:{...plan,buy}}]);const k=r.rows[0].id,b=(await open('v_head',[k],'view','budgets')).rows[0].hidden;check('renting or buying comes back as typed',JSON.stringify(b.buy)===JSON.stringify([{name:'הגברה',rent:'1.250,50',price:'5000',life:'6'}]),b);
  for(const [n,x,why] of [['that is not a list',{},'bad request'],['with a long text',[{name:'x'.repeat(101)}],'too long']])refused('buying '+n+' is refused',await put([{data:{name:'x'},hidden:{...plan,buy:x}}]),why);db(`delete from public.vault_records where id='${k}'`)}
 for(const [n,x] of [['a budget without parts',{}],['activities that are not a list',{parts:[],acts:{}}],['an activity without items',{parts:[],acts:[{id:'1'}]}]])refused(n+' is refused',await put([{data:{name:'x'},hidden:x}]),'bad request');
 refused('payees permission does not open budgets',await list('v_office','budgets'),'not allowed');refused('nor transfers',await list('v_office','transfers'),'not allowed');
 const T={name:'ספק לדוגמה',month:'2026-12',amount:'1250.5',ref:'77',src:'pay1'};
 r=await put([{data:T,hidden:H}],'transfers');const t1=r.rows[0].id;c=(await list('v_head','transfers')).rows[0];
 check('a transfer shows four digits of the account',c.data.amount==='1250.5'&&c.data.last.account==='0123'&&!JSON.stringify(c).includes(H.account),c);
 r=await put([{id:t1,rev:1,data:{...T,paid:'2026-12-20'},hidden:null,last:c.data.last}],'transfers');o=(await open('v_head',[t1],'view','transfers')).rows[0].hidden;check('marked as paid, the account it went to stays',!r.error&&o.account===H.account,o);
 r=await put([{data:T,hidden:H}],'transfers');check('the same payment twice is reported',r.rows[0].same===1,r);
 as('v_head',`select public.vault_delete('${A1}','transfers','{${t1},${r.rows[0].id}}')`);as('v_head',`select public.vault_delete('${A1}','budgets','{${g}}')`)}
/* the timetable, the pupils' list, and a teacher who sees only their own hours */
{const put=(who,m,rows,o=A1)=>call(who,{action:'save',module:m,org:o,rows}),mine=(who,o=A1,x)=>call(who,{action:'mine',org:o},x);
 const V={vid:'v1',hours:[7,7,7,7,7,4],classes:[{id:'c1',name:'ד1'}],staff:[{id:'p1',name:'מורה ראשונה',table:'o',base:'24',others:'',roles:[{id:'r',name:'תפקיד סודי',pct:'8',hours:''},{id:'school',name:'תפקיד בית ספרי',pct:'',hours:'',units:'4'}],bagrut:[]},{id:'p2',name:'מורה שנייה',table:'o',base:'24',others:'',roles:[],bagrut:[]}],
  slots:{'p1|0|1':{t:'front',c:'c1',b:'חשבון'},'p1|1|2':{t:'stay',c:'',b:''},'p2|0|2':{t:'front',c:'c1',b:'אנגלית'},'p1|5|6':{t:'ind',c:'',b:'מעבר לשעות היום'}},acts:[{name:'ישיבה',date:'2026-12-01',hours:'2',who:''},{name:'שיחה פרטית',date:'2026-12-02',hours:'1',who:'p2'}]};
 r=await put('v_head','schedule',[{data:{name:'2026-09-01',extra:'x'},hidden:{...V,health:'x'}}]);const v1=r.rows&&r.rows[0].id;check('a timetable is saved',!!v1,r);
 let c=(await list('v_head','schedule')).rows[0];check('its list has dates only',c.data.name==='2026-09-01'&&!('extra' in c.data)&&!JSON.stringify(c).includes('מורה'),c);
 let o=(await open('v_head',[v1],'view','schedule')).rows[0].hidden;check('it opens whole, without unknown parts',o.staff[0].roles[0].pct==='8'&&!('units' in o.staff[0].roles[0])&&o.staff[0].roles[1].units==='4'&&o.slots['p1|0|1'].b==='חשבון'&&!('health' in o),o);
 check('and is not readable in the database',!db(`select body||secret from public.vault_records where id='${v1}'`).includes('מורה'));
 for(const [n,x] of [['six days are required',{hours:[7]}],['a person with a bad id',{staff:[{id:'<b>',roles:[],bagrut:[]}]}],['a bad place in the week',{slots:{'p1|9|1':{t:'front',c:'',b:''}}}],['an unknown kind of hour',{slots:{'p1|0|1':{t:'x',c:'',b:''}}}],['a card that is not an id',{staff:[{id:'p1',card:'x',roles:[],bagrut:[]}]}],['no version id',{vid:''}]])
  refused('timetable: '+n,await put('v_head','schedule',[{data:{name:'2026-10-01'},hidden:{...V,...x}}]),'bad request');
 refused('timetable: a start that is not a date',await put('v_head','schedule',[{data:{name:'<b>x</b>'},hidden:V}]),'bad request');
 const many=Array.from({length:120},(_,i)=>({id:'t'+i,name:'שם של מורה '+i,table:'o',base:'24',others:'',roles:[],bagrut:[]})),slots={};for(const p of many)for(let d=0;d<5;d++)for(let h=1;h<=6;h++)slots[p.id+'|'+d+'|'+h]={t:'front',c:'c1',b:'מקצוע לדוגמה'};
 r=await put('v_head','schedule',[{data:{name:'2027-01-01'},hidden:{...V,staff:many,slots}}]);check('a school of 120 teachers fits',!r.error,r.error);if(r.rows)as('v_head',`select public.vault_delete('${A1}','schedule','{${r.rows[0].id}}')`);

 member(A1,'v_teacher','staff','{"myschedule":"read"}');member(A1,'v_teacher2','staff','{"myschedule":"read"}');member(A1,'v_teacher_weak','staff','{"myschedule":"read"}',false);member(B1,'v_teacher_b','staff','{"myschedule":"read"}');
 const link=(who,m,p,o=A1)=>as(who,`select public.vault_people_set('${o}','${U[m]}',${p?`'${p}'`:'null'})`);
 /* somebody who works by the clock: kept as typed, checked, and shown only to them */
 {const day=(a,b,r)=>({a,b,r}),W=[day('08:00','16:00','30'),day('','',''),day('08:00','13:00',''),day('','',''),day('','',''),day('','','')],VC={...V,vid:'vc',staff:[{...V.staff[0],clock:W},V.staff[1]]};
  for(const [n,c] of [['five days',W.slice(1)],['a time that is not one',[day('25:00','16:00',''),...W.slice(1)]],['text in a break',[day('08:00','16:00','<b>'),...W.slice(1)]],['no day',[null,...W.slice(1)]],['not a list',{length:6}]])
   refused('clock: '+n,await put('v_head','schedule',[{data:{name:'2025-09-01'},hidden:{...VC,staff:[{...V.staff[0],clock:c}]}}]),'bad request');
  r=await put('v_head','schedule',[{data:{name:'2025-09-01',pub:'1'},hidden:VC}]);const at=r.rows[0].id;r=await open('v_head',[at],'view','schedule');check('clock hours come back as they were',JSON.stringify(r.rows[0].hidden.staff[0].clock)===JSON.stringify(W)&&!('clock' in r.rows[0].hidden.staff[1]),r);
  link('v_head','v_teacher','p1');r=await mine('v_teacher');check('a person sees their own days',JSON.stringify(r.rows[0].clock)===JSON.stringify(W),r);
  link('v_head','v_teacher','p2');r=await mine('v_teacher');check('and nobody else does',r.rows.length===1&&!/clock|16:00/.test(JSON.stringify(r)),r);link('v_head','v_teacher',null);db(`delete from public.vault_records where id='${at}'`)}
 /* the hours that were allotted to the institution: kept as typed, checked, and never shown to a teacher */
 {const std={h:'320.5',t:['front','ind']},VS={...V,vid:'vs',std};
  for(const [n,x] of [['text',{h:'<b>',t:[]}],['a number and not text',{h:-3,t:[]}],['an unknown kind',{h:'5',t:['x']}],['no kinds',{h:'5'}],['not an object',['5']]])
   refused('allotted hours: '+n,await put('v_head','schedule',[{data:{name:'2025-09-01'},hidden:{...VS,std:x}}]),'bad request');
  r=await put('v_head','schedule',[{data:{name:'2025-09-01',pub:'1'},hidden:{...VS,std:{...std,extra:'x'}}}]);const at=r.rows[0].id;r=await open('v_head',[at],'view','schedule');check('allotted hours come back as they were',JSON.stringify(r.rows[0].hidden.std)===JSON.stringify(std),r);
  link('v_head','v_teacher','p1');r=await mine('v_teacher');check('a teacher does not get them',r.rows.length===1&&!/320|std/.test(JSON.stringify(r)),r);link('v_head','v_teacher',null);db(`delete from public.vault_records where id='${at}'`)}
 r=await mine('v_teacher');check('a teacher who is not linked gets nothing',r.linked===false&&r.rows.length===0&&Object.keys(r).length===3,r);
 check('a teacher does not link themselves',/not allowed/.test(link('v_teacher','v_teacher','p1').err||''));
 check('nor does staff with other fields',/not allowed/.test(link('v_office','v_teacher','p1').err||'')&&/not allowed/.test(as('v_office',`select public.vault_people_list('${A1}')`).err||''));
 check('nor a manager of another institution',/not allowed/.test(link('v_other','v_teacher','p1').err||''));
 check('only a member who has this field',/no such member/.test(link('v_head','v_office','p1').err||'')&&/no such member/.test(link('v_head','v_teacher_b','p1').err||''));
 check('a manager links',!link('v_head','v_teacher','p1').err);check('one person, one user',/already linked/.test(link('v_head','v_teacher2','p1').err||''));
 /* the pupils of a teacher: off until a manager allows it, names and classes only, and only of today's classes */
 {const kids=(who,o=A1,x)=>call(who,{action:'mine_pupils',org:o},x),allow=(who,m,on=true,o=A1)=>as(who,`select public.vault_pupils_allow('${o}','${U[m]}',${on})`),on=(who,o=A1)=>as(who,`select public.vault_mine_pupils_on('${o}')`).out,
   seen=who=>as(who,`select public.vault_pupils_allowed('${A1}')`).out;
  const day=n=>new Date(Date.now()+n*864e5).toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'}),Y=+day(0).slice(0,4)+(+day(0).slice(5,7)>=9?1:0),kid=(name,x,id)=>({data:{name,year:String(Y),g:'4',p:'1',...x},hidden:{id,birth:'2017-03-01'}});
  r=await put('v_head','pupils',[kid('תלמידת הכיתה',{},'123456782'),kid('אחיו של אדם',{},'000000018'),kid('תלמיד מקבילה',{p:'2'},'000000026'),kid('בלי מקבילה',{p:''},'000000034'),kid('שכבה אחרת',{g:'5'},'000000042'),kid('משנה שעברה',{year:String(Y-1)},'000000059'),
    kid('כבר עזב',{to:day(-1)},'000000067'),kid('עוד לא נכנס',{from:day(1)},'000000075'),kid('עוזב היום',{to:day(0)},'000000083'),kid('כיתה בשם',{g:'',p:'',raw:'כיתת "שחר"'},'000000091')]);check('pupils for a teacher',r.rows&&r.rows.length===10,r);
  const TV={...V,vid:'v7',classes:[{id:'c1',name:'ד׳1'},{id:'c2',name:'ד2'},{id:'c3',name:'שחר כיתת'},{id:'c4',name:'כיתת שחר'},{id:'c5',name:'ח3'}],
    slots:{'p1|0|1':{t:'front',c:'c1',b:''},'p1|1|1':{t:'front',c:'c4',b:''},'p1|2|1':{t:'front',c:'c3',b:''},'p1|3|1':{t:'ind',c:'c2',b:''},'p1|5|6':{t:'front',c:'c2',b:'מעבר לשעות היום'},'p2|0|2':{t:'front',c:'c2',b:''},'p2|1|2':{t:'front',c:'c5',b:''}}};
  r=await put('v_head','schedule',[{data:{name:day(-30),to:day(30),pub:'1'},hidden:TV}]);const now=r.rows[0].id,ids=[now];
  refused('a linked teacher is not allowed by itself',await kids('v_teacher'),'not allowed');check('and is not offered it',on('v_teacher')==='f');
  for(const w of ['v_teacher','v_office','v_other'])check('no permission from '+w,/not allowed/.test(allow(w,'v_teacher').err||''));
  check('not for a member without a link',/no such member/.test(allow('v_head','v_teacher2').err||''));check('nobody else sees who is allowed',seen('v_office')===''&&seen('v_teacher')==='');
  check('a manager allows',!allow('v_head','v_teacher').err&&JSON.parse(seen('v_head')).join()===U.v_teacher&&on('v_teacher')==='t');
  r=await kids('v_teacher');check('a teacher sees the names of their classes',JSON.stringify([r.from,r.classes])===JSON.stringify([day(-30),[{name:'ד׳1',pupils:['אחיו של אדם','עוזב היום','תלמידת הכיתה']},{name:'כיתת שחר',pupils:['כיתה בשם']},{name:'שחר כיתת',pupils:[]}]]),r);
  check('the numbers do not leave the database',!/secret/.test(JSON.stringify(JSON.parse(as('v_teacher',`select public.vault_mine_pupils('${GATE}','${A1}')`).out).pupils)));
  check('the names cannot be read around the function',/vault closed/.test(as('v_teacher',`select public.vault_mine_pupils('x','${A1}')`).err||''));
  refused('no two-factor, no pupils',await kids('v_teacher',A1,{aal:'aal1'}),'not allowed');refused('pupils of another institution',await kids('v_teacher',B1),'not allowed');refused('the pupils\' list itself stays closed',await list('v_teacher','pupils'),'not allowed');refused('a manager has the list, not this',await kids('v_head'),'not allowed');refused('nor the system admin',await kids('v_sys'),'not allowed');
  await kids('v_teacher');check('the look is in the log of the pupils, once in ten minutes',db(`select count(*) from public.vault_log where action='teach' and module='pupils' and actor='${U.v_teacher}'`)==='1');
  /* the version that decides: published, in force today, and the later one of two */
  r=await put('v_head','schedule',[{data:{name:day(-10),to:day(30)},hidden:{...TV,vid:'v8',slots:{'p1|0|1':{t:'front',c:'c5',b:''}}}}]);const v8=r.rows[0];ids.push(v8.id);check('a version that was not published changes nothing',(await kids('v_teacher')).from===day(-30));
  r=await put('v_head','schedule',[{id:v8.id,rev:v8.rev,data:{name:day(-10),to:day(30),pub:'1'},hidden:{...TV,vid:'v8',slots:{'p1|0|1':{t:'front',c:'c2',b:''}}}}]);r=await kids('v_teacher');check('the later version in force decides',r.classes.length===1&&r.classes[0].pupils.join()==='תלמיד מקבילה',r);
  r=await put('v_head','schedule',[{data:{name:day(2),pub:'1'},hidden:{...TV,vid:'v9'}}]);ids.push(r.rows[0].id);check('a future version does not open its classes yet',(await kids('v_teacher')).from===day(-10));
  const one=db(`select id from public.vault_records where module='pupils' and org_id='${A1}' limit 1`),was=db(`select body from public.vault_records where id='${one}'`);db(`update public.vault_records set body=left(body,-2)||'AA' where id='${one}'`);r=await kids('v_teacher');check('a damaged card is counted and does not hide the others',r.broken===1&&r.classes.length===1,r);db(`update public.vault_records set body='${was}' where id='${one}'`);
  /* the permission ends with the link, with the person, with the module and with the click */
  const again=()=>{link('v_head','v_teacher','p1');allow('v_head','v_teacher')};
  link('v_head','v_teacher','p2');check('another person: not allowed any more',on('v_teacher')==='f'&&seen('v_head')==='[]');refused('and gets nothing',await kids('v_teacher'),'not allowed');again();check('until it is allowed again',on('v_teacher')==='t');
  link('v_head','v_teacher',null);check('no link: the permission is gone',db('select count(*) from public.vault_people_pupils')==='0');again();
  db(`update public.orgs set modules=array_remove(modules,'pupils') where id='${A1}'`);refused('an institution without the pupils\' list',await kids('v_teacher'),'not allowed');check('and nobody manages it there',seen('v_head')==='');db(`update public.orgs set modules=modules||'pupils'::text where id='${A1}'`);
  check('a manager takes it back',!allow('v_head','v_teacher',false).err&&on('v_teacher')==='f');refused('at once',await kids('v_teacher'),'not allowed');
  r=JSON.parse(as('v_head',`select public.vault_history('${A1}','pupils')`).out);check('allowing and taking back are in the log',r.some(x=>x.action==='teach_on'&&x.records[0]===U.v_teacher)&&r.some(x=>x.action==='teach_off'),r);
  /* review */
  {link('v_head','v_teacher','p1');allow('v_head','v_teacher');
   link('v_head','v_teacher','p2');link('v_head','v_teacher','p1');check('a link that was changed and put back does not bring the permission back',on('v_teacher')==='f');allow('v_head','v_teacher');
   db(`update public.orgs set modules=array_remove(modules,'pupils') where id='${A}'`);check('an owner without the pupils\' list: not offered',on('v_teacher')==='f');refused('and refused',await kids('v_teacher'),'not allowed');db(`update public.orgs set modules=modules||'pupils'::text where id='${A}'`);
   r=await put('v_head','schedule',[{data:{name:day(-1),to:day(30),pub:'1'},hidden:{...TV,vid:'v10',staff:TV.staff.filter(p=>p.id!=='p1'),slots:{'p2|0|2':{t:'front',c:'c2',b:''}}}}]);
   r=await kids('v_teacher');check('a teacher who is not in the version of today sees nobody',Array.isArray(r.classes)&&r.classes.length===0,r)}
  db(`delete from public.vault_records where module in ('pupils','schedule') and id<>'${v1}'`)}
 r=await mine('v_teacher');check('not published: linked, and no hours',r.linked===true&&r.rows.length===0,r);
 r=await put('v_head','schedule',[{id:v1,rev:1,data:{name:'2026-09-01',pub:'1'},hidden:V}]);check('published',!r.error,r);
 r=await mine('v_teacher');const all=JSON.stringify(r);
 check('a teacher sees their own hours',r.rows.length===1&&r.rows[0].slots.length===2&&r.rows[0].slots[0].cls==='ד1'&&r.rows[0].slots[0].b==='חשבון',r);
 check('and nothing of anybody else',!/אנגלית|מורה|שיחה|סודי|p1|p2|staff|24/.test(all)&&r.rows[0].acts.length===1,all);
 link('v_head','v_teacher2','p2');r=await mine('v_teacher2');check('another teacher sees theirs',r.rows[0].slots.length===1&&r.rows[0].slots[0].b==='אנגלית'&&r.rows[0].acts.length===2,r);
 link('v_head','v_teacher2','p9');r=await mine('v_teacher2');check('a person who is not in the version gives no hours',r.linked&&r.rows.length===0,r);
 refused('no two-factor, no hours',await mine('v_teacher_weak'),'not allowed');refused('nor in a session without it',await mine('v_teacher',A1,{aal:'aal1'}),'not allowed');
 refused('nor another institution',await mine('v_teacher',B1),'not allowed');refused('nor without the field',await mine('v_office'),'not allowed');refused('nor the system admin',await mine('v_sys'),'not allowed');
 refused('a teacher does not list the timetable',await list('v_teacher','schedule'),'not allowed');refused('nor open it',await open('v_teacher',[v1],'view','schedule'),'not allowed');refused('nor save it',await put('v_teacher','schedule',[{data:{name:'2026-09-01'},hidden:V}]),'not allowed');
 refused('nor through the name of their own field',await list('v_teacher','myschedule'),'bad request');
 check('the hours cannot be read around the function',/vault closed/.test(as('v_teacher',`select public.vault_mine('x','${A1}')`).err||''));
 check('the links are closed',/permission denied/.test(as('v_teacher','select * from public.vault_people').err||'')&&/permission denied/.test(as('v_head','insert into public.vault_people select * from public.vault_people').err||''));
 check('state: a teacher has one field',st('v_teacher').orgs.length===1&&st('v_teacher').orgs[0].module==='myschedule');
 check('state: what two-factor would open',st('v_teacher_weak').need_2fa===true&&st('v_teacher_weak').waiting.join()==='myschedule'&&st('v_weak').waiting.join()==='payees',st('v_teacher_weak'));
 r=await put('v_head','schedule',[{data:{name:'2027-02-01',pub:'1'},hidden:{...V,vid:'v2'}}]);const v2=r.rows[0].id;db(`update public.vault_records set secret=(select secret from public.vault_records where id='${v1}') where id='${v2}'`);
 r=await mine('v_teacher');check('a damaged version does not hide the others',r.rows.length===1&&r.rows[0].from==='2026-09-01',r);as('v_head',`select public.vault_delete('${A1}','schedule','{${v2}}')`);
 r=JSON.parse(as('v_head',`select public.vault_history('${A1}','schedule')`).out);check('linking is in the log',r.some(x=>x.action==='link'&&x.records[0]===U.v_teacher),r);
 check('and the look at own hours, once in ten minutes',db(`select count(*) from public.vault_log where action='mine' and actor='${U.v_teacher}'`)==='1');
 db(`update public.org_members set perms='{"payees":"read"}' where org_id='${A1}' and user_id='${U.v_teacher}'`);check('losing the field removes the link',db(`select count(*) from public.vault_people where user_id='${U.v_teacher}'`)==='0');
 db(`delete from public.org_members where org_id='${A1}' and user_id='${U.v_teacher2}'`);check('leaving removes it too',db(`select count(*) from public.vault_people where user_id='${U.v_teacher2}'`)==='0');
 as('v_head',`select public.vault_delete('${A1}','schedule','{${v1}}')`);

 const S={name:'תלמיד לדוגמה',year:'2027',g:'4',p:'1',track:''},I={id:'123456782',birth:'2017-03-01'};
 r=await put('v_head','pupils',[{data:{...S,health:'x',docs:'x'},hidden:{...I,diagnosis:'x',phone:'1'}}]);const s1=r.rows[0].id;
 c=(await list('v_head','pupils')).rows[0];check('the list of pupils shows four digits and no birth date',c.data.last.id==='6782'&&!JSON.stringify(c).includes(I.id)&&!JSON.stringify(c).includes(I.birth),c);
 o=(await open('v_head',[s1],'view','pupils')).rows[0].hidden;check('documents, health and phone are not kept',o.id===I.id&&!/diagnosis|phone|docs|health/.test(JSON.stringify([c,o])),o);
 r=await put('v_head','pupils',[{data:{...S,year:'2028'},hidden:I}]);check('the same pupil in another year is not a duplicate',r.rows[0].same===0,r);
 r=await put('v_head','pupils',[{data:S,hidden:{...I,id:'0'+I.id}}]);const again=r;r=await put('v_head','pupils',[{data:S,hidden:I}]);check('twice in one year is reported',r.rows[0].same>=1,[again,r]);
 r=await put('v_head','pupils',[{data:{...S,name:'בלי מספר'},hidden:{id:'',birth:''}},{data:{...S,name:'גם בלי'},hidden:{id:'',birth:''}}]);check('pupils without a number are not duplicates',r.rows.every(x=>x.same===0),r);
 refused('payees permission does not open pupils',await list('v_office','pupils'),'not allowed');refused('nor the owner of another institution',await list('v_other','pupils'),'not allowed');
 db(`insert into public.vault_log (org_id,module,actor,action,n) values ('${A1}','pupils','${U.v_head}','edit',1998)`);
 r=await call('v_office',add('payees',{name:'נפרד'},{}));const px=r.rows[0].id;check('opening pupils does not use up the limit of the payees',!(await open('v_head',[px])).error);
 check('and pupils have a limit of their own',(await open('v_head',[s1],'edit','pupils')).rows.length===1&&(await open('v_head',[s1],'edit','pupils')).error==='daily limit reached');
 db(`delete from public.vault_log where action='edit' and n=1998`);as('v_head',`select public.vault_delete('${A1}','payees','{${px}}')`);db(`delete from public.vault_records where module='pupils'`)}
refused('a long value is refused, not cut',await call('v_office',add('payees',P,{...H,account:'123456789012345'})),'too long');
refused('a name is required',await call('v_office',add('payees',{address:'x'})),'name missing');
r=await call('v_head',add('team',{name:'עובדת לדוגמה',rank:'אופק חדש'},{idn:'123456782',gross:'9500',base:'8000'}));const emp=r.rows[0].id;
r=await list('v_pay','team');check('salary is not in the list',!JSON.stringify(r).includes('9500')&&r.rows[0].data.last.idn==='6782',r);

/* ---- two people at once ---- */
const change=(who,rev,data,hidden)=>call(who,{action:'save',module:'payees',org:A1,rows:[{id,rev,data,hidden,last:{id:'6782',account:'0123'}}]});
r=await change('v_head',1,{...P,name:'שם חדש'},null);check('change of the list fields only',r.rows&&r.rows[0].rev===2,r);
refused('the version seen earlier is refused',await change('v_office',1,{...P,name:'דורס'},null),'changed meanwhile');
r=await open('v_head',[id]);check('the hidden fields stayed',r.rows[0].hidden.account===H.account,r);
r=(await list('v_head')).rows[0];check('and so did the last digits',r.data.last.id==='6782'&&r.data.name==='שם חדש',r);
r=await call('v_office',{action:'save',module:'payees',org:A1,rows:[{data:{name:'א'},hidden:{}},{id,rev:1,data:P,hidden:null}]});refused('all or none',r,'changed meanwhile');
check('nothing of it was kept',(await list('v_head')).rows.length===1);

/* ---- log ---- */
{const n=()=>+db('select count(*) from public.vault_log'),b=n();for(const x of [[],[crypto.randomUUID()]])await open('v_reader',x);check('opening nothing leaves no line',n()===b);
 db(`insert into public.vault_log (org_id,module,actor,action) select '${A1}','payees','${U.v_reader}','flood' from generate_series(1,600)`);
 const h=x=>JSON.parse(as('v_head',`select public.vault_history('${A1}','payees'${x?','+x:''})`).out),p1=h(),p2=h(p1.at(-1).id);check('older lines can be reached',p1.length===500&&p1.every(x=>x.action==='flood')&&p2.some(x=>x.action==='add')&&p2.every(x=>x.id<p1.at(-1).id),p2.length);
 db("delete from public.vault_log where action='flood'")}
r=JSON.parse(as('v_head',`select public.vault_history('${A1}','payees')`).out);
check('the managers see who opened what',r.some(x=>x.by==='v_reader'&&x.action==='view'&&x.records[0]===id)&&r.some(x=>x.action==='delete'),r.slice(0,3));
check('the log is closed to staff',/not allowed/.test(as('v_office',`select public.vault_history('${A1}','payees')`).err||''));
const n0=+db("select count(*) from public.vault_log where action='list'");await list('v_head');await list('v_head');check('reopening the list is one line',+db("select count(*) from public.vault_log where action='list'")===n0);
const n1=+db("select count(*) from public.vault_log where action='view'");await open('v_reader',[id]);await open('v_reader',[id]);check('every opening of hidden fields is a line',+db("select count(*) from public.vault_log where action='view'")===n1+2);
db(`insert into public.vault_log (org_id,module,actor,action,n) values ('${A1}','payees','${U.v_reader}','view',2000)`);
refused('a daily limit on openings',await open('v_reader',[id]),'daily limit reached');
db(`insert into public.vault_log (at,org_id,module,action) values (now()-interval '25 months','${A1}','payees','old')`);await open('v_head',[id]);check('old lines are removed',db("select count(*) from public.vault_log where action='old'")==='0');

/* ---- export, a new master key, erasing ---- */
refused('staff do not export',await open('v_office',[],'export'),'not allowed');
r=await open('v_head',[],'export');check('a manager exports everything',r.rows[0].hidden.id===H.id&&r.rows[0].data.name==='שם חדש',r);
if(db("select count(*) from information_schema.columns where table_name='profiles' and column_name='export_blocked'")==='1'){db(`update public.profiles set export_blocked='{download}' where id='${U.v_head}'`);
 refused('not when downloads are blocked for them',await open('v_head',[],'export'),'export blocked');db(`update public.profiles set export_blocked='{}' where id='${U.v_head}'`)}
{const x=crypto.randomUUID();db(`insert into public.vault_records (id,org_id,module,body,secret) select '${x}',org_id,module,body,secret from public.vault_records where id='${id}'`);
 r=await open('v_head',[],'export');check('a damaged card does not stop the file, and is counted',r.rows.length>=1&&r.broken===1,r);
 r=await open('v_head',[x]);check('alone it gives an error',r.error==='failed',r);db(`delete from public.vault_records where id='${x}'`)}
db(`insert into public.org_members (org_id,user_id,role,added_by) values ('${A1}','${U.v_sys}','manager','${U.v_sys}')`);refused('an admin who invited themselves sees nothing',await list('v_sys'),'not allowed');
check('state: nor is it offered to them',st('v_sys').orgs.length===0,st('v_sys'));
db(`update public.org_members set added_by='${U.v_head}' where user_id='${U.v_sys}'`);check('a manager of the institution may invite them',(await list('v_sys')).rows.length>=1);db(`delete from public.org_members where user_id='${U.v_sys}'`);
refused('another master key under the same id is refused before anything is saved',await call('v_other',{...add(),org:B1},{fn:service({...env,master:'a1:'+b64(newKey())},rest)}),'wrong master key');
check('and no data key was made with it',db(`select count(*) from public.vault_keys where org_id='${B1}'`)==='0'||!(await list('v_other','payees',B1)).error);
const was=db(`select wrapped from public.vault_keys where org_id='${A1}'`);
fn=service({...env,master:K2+','+K1},rest);check('a new master key, with the old one beside it',(await list('v_head')).rows.length===1);
const now=db(`select wrapped from public.vault_keys where org_id='${A1}'`);check('the data key moved to it',now!==was&&now.startsWith('k1.b2.'),now);
fn=service({...env,master:K2},rest);check('then the old one is not needed',(await open('v_head',[id])).rows[0].hidden.id===H.id);
check('without the right master key nothing opens',(await call('v_head',{action:'list',module:'payees',org:A1},{fn:service({...env,master:K1},rest)})).error==='failed');
fn=service({...env,master:K1+','+K2},rest);r=await change('v_head',2,{...P,name:'אחרי החלפה'},null);check('saving right after a change of master key',r.rows&&r.rows[0].rev===3,r);
fn=service({...env,master:K1+','+K2},rest);
/* ---- one payee under another card, and one person who deletes a lot ---- */
{const S=org('institution',null,'Vault School Twin');member(S,'t_one','manager');member(S,'t_staff','staff','{"payees":"write","transfers":"write","fees":"write"}');
 const put=(m,rows)=>call('t_staff',{action:'save',module:m,org:S,rows}),del=(m,ids)=>as('t_staff',`select public.vault_delete('${S}','${m}','{${ids.join(',')}}')`);
 const X={bank:'12',branch:'345',account:'67890123'},Y={bank:'11',branch:'222',account:'55667788'},card=(name,id,b)=>({data:{name},hidden:{id,...b}}),waitsOf=async rows=>{const x=await put('payees',rows);return x.rows?x.rows.map(z=>!!z.waits):x.error};
 await call('t_one',{action:'save',module:'payees',org:S,rows:[card('ספק אמת','123456782',X)]});
 for(const [n,name,id] of [['a hidden direction mark','ספק\u200f אמת',''],['a zero-width character','ספק\u200b אמת',''],['other quotes and a hyphen','״ספק-אמת״',''],['vowel points','סֵפק אמת',''],['another number','ספק אמת','000000018']])check('the same name waits: '+n,(await waitsOf([card(name,id,Y)]))[0]===true);
 let p=(await put('payees',[card('זמני','',Y)])).rows[0];check('a new name does not wait',!p.waits);check('but it does when it becomes a known payee',(await waitsOf([{id:p.id,rev:1,...card('ספק אמת','123456782',Y)}]))[0]===true);
 p=(await put('payees',[card('ספק ד','',X)])).rows[0];check('correcting a name alone does not wait',(await waitsOf([{id:p.id,rev:1,...card('ספק דד','',X)}]))[0]===false);
 r=await waitsOf([card('ספק ה','',X),card('ספק ה','',Y),card('ספק ה','',X)]);check('two in one request are compared too',r[0]===false&&r[1]===true&&r[2]===false,r);
 {let late=true;const slow=service(env,async(u,o)=>{if(late&&u.endsWith('/vault_save')){late=false;await put('payees',[card('ספק ו','',X)])}return rest(u,o)});
  refused('and two at the same moment',await call('t_staff',{action:'save',module:'payees',org:S,rows:[card('ספק ו','',Y)]},{fn:slow}),'changed meanwhile');check('then it waits',(await waitsOf([card('ספק ו','',Y)]))[0]===true)}
 const T=(a,n)=>Array.from({length:n},(_,i)=>({data:{name:'העברה',month:'2026-10',amount:'5',src:'t'+(a+i)},hidden:{account:'67890123'}}));
 const real=(await call('t_one',{action:'save',module:'transfers',org:S,rows:T(0,40)})).rows.map(x=>x.id);await put('transfers',T(100,200));await put('transfers',T(300,200));
 check('adding many does not raise the number that may be deleted',/two people needed/.test(del('transfers',real.slice(0,21)).err||'')&&del('transfers',real.slice(0,20)).out==='20');
 const pays=Array.from({length:3500},(_,i)=>({id:'y'+i,kid:'k1',date:'2026-12-02',ag:5,how:'שיק',c:''}));let n=0,e='';
 while(!e&&n<80){const x=await put('fees',[{data:{name:'s1/2026-12',month:'2026-12'},hidden:{pays}}]);e=x.rows?(del('fees',[x.rows[0].id]).err||''):x.error;if(!e)n++}
 check('one person does not fill the bin',/two people needed/.test(e)&&n>20&&n<60,[n,e]);check('and the others go on saving',(await call('t_one',{action:'save',module:'transfers',org:S,rows:T(900,1)})).status===200)}

/* ---- the recycle bin ---- */
{const S=org('institution',A,'Vault School Bin'),NM='Vault School Bin';member(S,'b_one','manager');member(S,'b_two','manager');member(S,'b_staff','staff','{"payees":"write","transfers":"write"}');member(S,'b_look','staff','{"transfers":"read"}');
 const save=async(who,m,rows)=>{const x=await call(who,{action:'save',module:m,org:S,rows});if(!x.rows)throw new Error(m+' '+x.error);return x.rows},del=(who,m,ids)=>as(who,`select public.vault_delete('${S}','${m}','{${ids.join(',')}}')`);
 const bin=(who,m)=>call(who,{action:'bin',module:m,org:S}),back=(who,m,batch)=>call(who,{action:'restore',module:m,org:S,batch}),all=async m=>(await list('b_one',m,S)).rows,peek=async(m,x)=>(await open('b_one',[x],'view',m,S)).rows[0].hidden;
 const T=n=>({data:{name:'העברה '+n,month:'2026-10',amount:'5',src:'s'+n},hidden:{account:'67890123'}}),many=(a,n)=>Array.from({length:n},(_,i)=>T(a+i)),BANK1={bank:'12',branch:'345',account:'67890123'},BANK2={bank:'11',branch:'222',account:'55667788'};
 let ids=(await save('b_one','transfers',many(0,30))).map(x=>x.id);check('nothing in the bin yet',(await bin('b_two','transfers')).rows.length===0);
 check('a deletion',del('b_two','transfers',ids.slice(0,3)).out==='3'&&(await all('transfers')).length===27);check('a deleted card does not open',(await open('b_one',[ids[0]],'view','transfers',S)).rows.length===0);
 r=await bin('b_staff','transfers');check('the bin shows it, by one deletion, without what is hidden',r.rows.length===1&&r.rows[0].n===3&&r.rows[0].by==='b_two'&&r.rows[0].cards.length===3&&r.rows[0].cards[0].name.startsWith('העברה')&&!JSON.stringify(r).includes('67890123'),r);
 check('it waits 30 days',new Date(r.rows[0].until)-new Date(r.rows[0].at)===30*864e5);refused('who only looks has no bin',await bin('b_look','transfers'),'not allowed');refused('nor returns',await back('b_look','transfers',r.rows[0].batch),'not allowed');refused('nor another institution',await call('v_other',{action:'restore',module:'transfers',org:B1,batch:r.rows[0].batch}),'changed meanwhile');
 refused('nor by another kind',await back('b_two','payees',r.rows[0].batch),'changed meanwhile');check('not around the function',/vault closed/.test(as('b_one',`select public.vault_restore('x','${S}','transfers','${r.rows[0].batch}','a','b','[]')`).err||'')&&/vault closed/.test(as('b_one',`select public.vault_bin('x','${S}','transfers')`).err||''));
 const b1=r.rows[0].batch;r=await back('b_staff','transfers',b1);check('returned together',r.n===3&&r.left===0&&(await all('transfers')).length===30&&(await peek('transfers',ids[0])).account==='67890123',r);refused('once',await back('b_staff','transfers',b1),'changed meanwhile');
 check('all of it is in the log',['delete','bin','restore'].every(a=>+db(`select count(*) from public.vault_log where org_id='${S}' and module='transfers' and action='${a}'`)>0));

 /* one person does not empty a kind */
 check('20 in a day',del('b_two','transfers',ids.slice(0,20)).out==='20');check('and not one more, and nothing moves',/two people needed/.test(del('b_two','transfers',ids.slice(20,21)).err||'')&&(await all('transfers')).length===10);
 check('another person has their own number',del('b_staff','transfers',ids.slice(20)).out==='10');
 check('empty now',(await all('transfers')).length===0);for(const g of (await bin('b_one','transfers')).rows)await back('b_one','transfers',g.batch);check('and back',(await all('transfers')).length===30);
 const own=(await save('b_two','transfers',many(100,60))).map(x=>x.id);check('what one has just added does not count',del('b_two','transfers',own).out==='60');db(`delete from public.vault_trash where org_id='${S}'`);
 const lot=[];for(let i=0;i<3;i++)lot.push(...(await save('b_one','transfers',many(1000+i*200,200))).map(x=>x.id));check('a quarter of a large list',/two people needed/.test(del('b_two','transfers',lot.slice(0,158)).err||'')&&del('b_two','transfers',lot.slice(0,157)).out==='157');db(`delete from public.vault_trash where org_id='${S}'`);

 /* a whole kind, by two */
 const askK=(w,n=NM,m='transfers')=>as(w,`select public.vault_erase_ask('${S}','${n}','${m}')`),eraseK=(w,n=NM,m='transfers')=>as(w,`select public.vault_erase('${S}','${n}','${m}')`);
 check('staff do not ask',/not allowed/.test(askK('b_staff').err||''));check('only a kind that exists',/bad request/.test(askK('b_one',NM,'x').err||''));check('one asks',!askK('b_one').err);check('and does not confirm',/another person/.test(eraseK('b_one').err||''));
 check('a request for one kind is not a request for all, or for another',/nothing to confirm/.test(eraseK('b_two',NM,'').err||'')&&/nothing to confirm/.test(eraseK('b_two',NM,'payees').err||''));check('the state is by kind',JSON.parse(as('b_two',`select public.vault_erase_state('${S}','transfers')`).out).by==='b_one'&&as('b_two',`select public.vault_erase_state('${S}')`).out==='');
 const had=(await all('transfers')).length;check('the name is needed',/name does not match/.test(eraseK('b_two','x').err||''));check('another confirms',eraseK('b_two').out===String(had)&&(await all('transfers')).length===0);r=await bin('b_one','transfers');check('all of it is in the bin',r.rows.length===1&&r.rows[0].n===had&&r.rows[0].whole&&r.rows[0].cards.length===5,r.rows.length);
 r=await back('b_one','transfers',r.rows[0].batch);check('and comes back',r.n===had&&(await all('transfers')).length===had,r);check('it does not count in the daily number',del('b_two','transfers',ids.slice(0,1)).out==='1');db(`delete from public.vault_trash where org_id='${S}'`);

 /* the phone call about a bank account */
 const card=(name,id,bank)=>({data:{name,phone:'0501234567'},hidden:{...(id?{id}:{}),...bank}});let p=(await save('b_one','payees',[card('ספק א','123456782',BANK1)]))[0];check('a first card does not wait',!p.waits);
 check('staff do not delete a payee',/not allowed/.test(del('b_staff','payees',[p.id]).err||''));del('b_one','payees',[p.id]);let g=(await bin('b_staff','payees')).rows[0];refused('and do not return one',await back('b_staff','payees',g.batch),'not allowed');
 let q=(await save('b_staff','payees',[card('ספק א','123456782',BANK2)]))[0];check('a new card instead of a deleted one waits for a call',q.waits===true&&(await peek('payees',q.id)).chg.from.account==='67890123',q);
 r=await back('b_one','payees',g.batch);check('and the deleted one comes back without waiting, as the last account that was trusted',r.n===1&&r.waits===0,r);db(`delete from public.vault_records where org_id='${S}' and module='payees'`);
 p=(await save('b_one','payees',[card('ספק ב','',BANK1)]))[0];del('b_one','payees',[p.id]);g=(await bin('b_one','payees')).rows[0];db(`update public.vault_trash set idx='',nidx='' where id='${p.id}'`);q=(await save('b_one','payees',[card('ספק  ב"','',BANK2)]))[0];check('nothing to compare with: a new card',!q.waits);
 db(`update public.vault_trash set nidx=(select nidx from public.vault_records where id='${q.id}') where id='${p.id}'`);r=await back('b_one','payees',g.batch);check('a deleted card whose payee has another account now comes back waiting',r.waits===1,r);
 {const h=await peek('payees',p.id),row=(await all('payees')).find(x=>x.id===p.id);check('beside the account of today, and marked in the list',h.chg.from.account==='55667788'&&h.chg.other===true&&h.account==='67890123'&&row.data.last.chg==='1'&&row.rev===2,h);
  r=await call('b_one',{action:'save',module:'payees',org:S,rows:[{id:p.id,rev:2,data:row.data,hidden:{...BANK1}}]});check('and saving it again does not remove the mark',(await peek('payees',p.id)).chg.from.account==='55667788');}
 db(`delete from public.vault_records where org_id='${S}' and module='payees'`);
 p=(await save('b_one','payees',[card('ספק ג','',BANK1)]))[0];q=(await save('b_one','payees',[{data:{name:'ספק ג'},hidden:{}}]))[0];check('a card without an account does not wait',!q.waits);r=await call('b_one',{action:'save',module:'payees',org:S,rows:[{id:q.id,rev:1,data:{name:'ספק ג'},hidden:BANK2}]});check('its first account is compared too',r.rows[0].waits===true,r);
 db(`delete from public.vault_records where org_id='${S}' and module='payees'`);p=(await save('b_one','payees',[card('אותו שם','123456782',BANK1)]))[0];del('b_one','payees',[p.id]);g=(await bin('b_one','payees')).rows[0];check('another number under the same name waits too',(await save('b_one','payees',[card('אותו שם','000000018',BANK2)]))[0].waits===true);r=await back('b_one','payees',g.batch);check('and the card from the bin, which has the known account, does not',r.n===1&&r.waits===0,r);
 db(`delete from public.vault_records where org_id='${S}' and module='payees'`);p=(await save('b_one','payees',[card('ספק ג','',BANK1)]))[0];
 const okLog=[{t:'ok',at:'2026-01-01',from:BANK1,to:BANK2,src:'site',phone:'0501234567',who:'מישהי'}];q=(await save('b_one','payees',[{data:{name:'ספק ג'},hidden:{...BANK2,log:okLog}}]))[0];check('a card that arrives with its verification does not wait',!q.waits);del('b_one','payees',[q.id]);g=(await bin('b_one','payees')).rows[0];db(`delete from public.vault_records where org_id='${S}' and module='payees' and id<>'${p.id}'`);
 r=await back('b_one','payees',g.batch);check('but from the bin an old verification is not enough',r.waits===1,r);
 {const seen=JSON.parse(as('b_one',`select public.vault_restore_see('${GATE}','${S}','payees','${g.batch}')`).out||'{}');check('what the function compares is refused after a change',/changed meanwhile/.test(as('b_one',`select public.vault_restore('${GATE}','${S}','payees','${g.batch}','${seen.wrapped}','other','[]')`).err||''))}

 /* what was written again meanwhile */
 const Y={frame:'100',parts:[],acts:[]};let y=(await save('b_one','budgets',[{data:{name:'תשפ״ז'},hidden:Y},{data:{name:'תשפ״ח'},hidden:Y}]));del('b_one','budgets',y.map(x=>x.id));await save('b_one','budgets',[{data:{name:'תשפ״ז'},hidden:Y}]);g=(await bin('b_one','budgets')).rows[0];
 r=await back('b_one','budgets',g.batch);check('the year that was written again stays in the bin',r.n===1&&r.left===1&&(await all('budgets')).length===2,r);refused('and alone it says so',await back('b_one','budgets',g.batch),'already there');
 y=(await save('b_one','absences',[{data:{name:'2026-10'},hidden:{rows:[],covers:{}}}]))[0];del('b_one','absences',[y.id]);await save('b_two','absences',[{data:{name:'2026-10'},hidden:{rows:[],covers:{}}}]);g=(await bin('b_one','absences')).rows[0];refused('the same for a month of absences',await back('b_one','absences',g.batch),'already there');

 /* for good: off until it is decided */
 db(`update public.vault_trash set deleted_at=now()-interval '31 days' where org_id='${S}'`);const wait=db(`select count(*) from public.vault_trash where org_id='${S}'`);check('old ones are not deleted by themselves',db('select public.vault_bin_purge()')==='0'&&db(`select count(*) from public.vault_trash where org_id='${S}'`)===wait&&+wait>1);
 db(`update public.vault_config set purge=true;update public.vault_trash set deleted_at=now()-interval '29 days' where org_id='${S}' and module='budgets'`);check('when switched on: only after 30 days',+db('select public.vault_bin_purge()')===+wait-1&&db(`select string_agg(module,',') from public.vault_trash where org_id='${S}'`)==='budgets');db('update public.vault_config set purge=false');
 as('b_one',`select public.vault_erase_ask('${S}','${NM}')`);as('b_two',`select public.vault_erase('${S}','${NM}')`);check('erasing the institution empties the bin too',db(`select count(*) from public.vault_trash where org_id='${S}'`)==='0');
 db(`delete from public.org_members where org_id='${S}';delete from public.vault_log where org_id='${S}';delete from public.orgs where id='${S}'`)}

const erase=(who,name,o=A1)=>as(who,`select public.vault_erase('${o}','${name}')`),ask=(who,name,o=A1)=>as(who,`select public.vault_erase_ask('${o}','${name}')`),asked=(who,o=A1)=>as(who,`select public.vault_erase_state('${o}')`);
check('nothing is erased without a request',/nothing to confirm/.test(erase('v_head','Vault School A1').err||''));
check('staff do not ask to erase, and neither does another institution',['v_office','v_other'].every(w=>/not allowed/.test(ask(w,'Vault School A1').err||'')&&/not allowed/.test(asked(w).err||'')));check('asking needs the name',/name does not match/.test(ask('v_head','x').err||''));
check('a manager asks',!ask('v_head','Vault School A1').err&&JSON.parse(asked('v_head').out).mine===true);check('only once',/already asked/.test(ask('v_top','Vault School A1').err||''));
check('nobody confirms their own request',/another person confirms/.test(erase('v_head','Vault School A1').err||'')&&(await list('v_head')).rows.length>0);
check('a request may be cancelled, by staff not',/not allowed/.test(as('v_office',`select public.vault_erase_cancel('${A1}')`).err||'')&&!as('v_top',`select public.vault_erase_cancel('${A1}')`).err&&asked('v_head').out==='');
ask('v_head','Vault School A1');db("update public.vault_erasures set asked_at=now()-interval '15 days'");check('an old request does not count',/nothing to confirm/.test(erase('v_top','Vault School A1').err||''));ask('v_head','Vault School A1');
db(`update public.org_members set valid_until=public.today_il()-1 where user_id='${U.v_head}' and org_id='${A1}'`);check('nor one of somebody who left',/nothing to confirm/.test(erase('v_top','Vault School A1').err||''));db(`update public.org_members set valid_until=null where user_id='${U.v_head}' and org_id='${A1}'`);
check('the other sees who asked',JSON.parse(asked('v_top').out).mine===false&&JSON.parse(asked('v_top').out).by==='v_head');
check('staff do not erase',/not allowed/.test(erase('v_office','Vault School A1').err||''));check('the name must match',/name does not match/.test(erase('v_top','x').err||''));
check('another manager does not erase',/not allowed/.test(erase('v_other','Vault School A1').err||''));
const oldRow=db(`select body from public.vault_records where id='${id}'`);
check('another manager confirms, and everything there is erased',erase('v_top','Vault School A1').out==='2');
check('records and key are gone, the sister stays',db(`select count(*) from public.vault_records where org_id='${A1}'`)==='0'&&db(`select count(*) from public.vault_keys where org_id='${A1}'`)==='0'&&db(`select count(*) from public.vault_records where org_id='${A2}'`)==='1');
await call('v_head',add());{const R=await keyring(K1),T=await toolsOf(await R.unwrapKey(db(`select wrapped from public.vault_keys where org_id='${A1}'`),A1));
 let opened=true;try{await T.open(oldRow,{org:A1,mod:'payees',id},'body')}catch(e){opened=false}check('a record from an old backup does not open with the new key',!opened)}
ask('v_head','Vault School A1');check('the system admin may confirm without reading',erase('v_sys','Vault School A1').out==='1');
check('and it is in the audit log',db("select count(*) from public.audit_log where action='vault_erase' and detail->>'org'='"+A1+"'")==='2');

db(`update public.profiles set license_until=public.today_il()+9 where id='${U.v_head}'`);   // the download needs a personal license
r=as('v_head','select public.export_account()');if(r.err)throw new Error(r.err);r=JSON.parse(r.out);check('the account download has what this user did, and no card',r.institution_records_log.some(x=>x.action==='export')&&!JSON.stringify(r).includes(H.id),r.institution_records_log);
{const easy='c3:'+'Ab9'.repeat(14)+'z',R=await keyring(easy),raw=newKey();check('a key of 43 letters and digits works',b64(await R.unwrapKey(await R.wrapKey(raw,A1),A1))===b64(raw))}
check('the same key twice is one key',(await keyring(K1+','+K1)).isCurrent('k1.a1.x.y'));
for(const x of ['','a1','a1:short',K1+',a1:'+b64(newKey())]){let ok=false;try{await keyring(x)}catch(e){ok=true}check('a bad master key is refused',ok)}

/* ---- requests ---- */
const raw=(o)=>fn(new Request('http://f/',{method:'POST',body:'{}',...o}));
check('another site is refused',(await list('v_head','payees',A1,{origin:'https://evil.example.test'})).status===403);
check('no sign-in is refused',(await raw({headers:{origin:SITE}})).status===401);
r=await fn(new Request('http://f/',{method:'OPTIONS',headers:{origin:SITE}}));check('the browser check passes for the site',r.status===204&&r.headers.get('access-control-allow-origin')===SITE);
for(const q of [{},{action:'list',module:'__proto__',org:A1},{action:'list',module:'payees',org:"x' or 1=1"},{action:'open',module:'payees',org:A1,ids:['1'],why:'view'},{action:'open',module:'payees',org:A1,ids:[],why:'steal'},{action:'save',module:'payees',org:A1,rows:[null]},{action:'save',module:'payees',org:A1,rows:[]}])refused('bad request '+JSON.stringify(q).slice(0,60),await call('v_head',q),'bad request');
/* ---- a year that did not start yet needs a license for it (M-157) ---- */
{const d=new Date(db('select public.today_il()')+'T12:00Z'),y=d.getUTCFullYear()+(d.getUTCMonth()>=8?1:0)+1,first=`${y-1}-09-01`,HEB={2027:'תשפ״ז',2028:'תשפ״ח',2029:'תשפ״ט',2030:'תש״ץ',2031:'תשצ״א',2032:'תשצ״ב'}[y];
 const V0={vid:'v1',hours:[7,7,7,7,7,4],classes:[{id:'c1',name:'ד1'}],staff:[],slots:{},acts:[]},plan={parts:[],acts:[]},was=db(`select license_until from public.orgs where id='${A}'`),until=x=>db(`update public.orgs set license_until=${x} where id='${A}'`);
 const next={schedule:{data:{name:first},hidden:V0},budgets:{data:{name:HEB,draft:'1'},hidden:plan},pupils:{data:{name:'תלמיד לשנה הבאה',year:String(y)},hidden:{id:'000000018'}},fees:{data:{name:'nextyear1',title:'רשימה',year:HEB},hidden:{kids:[],charges:[],over:{}}}};
 const save=(m,row,who='v_head',o=A1)=>call(who,{action:'save',module:m,org:o,rows:[row]}),all=()=>db('select count(*) from public.vault_records');
 until(`'${first}'::date-1`);const n=all();
 for(const m in next)refused('next year without a license for it: '+m,await save(m,next[m]),'license ends first');
 refused('also as a calendar year',await save('budgets',{data:{name:String(y+1)},hidden:plan}),'license ends first');
 refused('one row of the next year stops the others with it',await call('v_head',{action:'save',module:'schedule',org:A1,rows:[{data:{name:`${y-1}-03-01`},hidden:V0},next.schedule]}),'license ends first');
 check('nothing was saved',all()===n);
 let r=await save('schedule',{data:{name:`${y-1}-08-31`},hidden:V0});check('the last day of this year is this year',!r.error,r);
 if(r.rows){refused('an existing version does not move into it',await save('schedule',{id:r.rows[0].id,rev:1,data:{name:first},hidden:null}),'license ends first');db(`delete from public.vault_records where id='${r.rows[0].id}'`)}
 r=await save('budgets',{data:{name:'תקציב כללי'},hidden:plan});check('a name that is not a year is not guessed',!r.error,r);if(r.rows)db(`delete from public.vault_records where id='${r.rows[0].id}'`);
 const asks=(who,o,day)=>as(who,`select public.org_covers('${o}','${day}')`).out;
 until(`'${first}'::date`);for(const m in next){r=await save(m,next[m]);check('with a license from its first day: '+m,!r.error,r);if(r.rows)db(`delete from public.vault_records where id='${r.rows[0].id}'`)}
 check('staff of an institution hear yes or no about the license of its owner',asks('v_office',A1,first)==='t'&&asks('v_office',A1,`${y}-09-01`)==='f');
 check('and nothing about another institution',asks('v_office',B1,'2026-01-01')==='f'&&asks('v_other',A1,'2026-01-01')==='f');
 check('a visitor may not ask',/permission denied/.test(psql(`set role anon; select public.org_covers('${A1}','2026-01-01')`).err||''));
 until(`'${was}'`)}
/* ---- state ---- */
check('state: what each one has',st('v_office').orgs.length===1&&st('v_office').orgs[0].can_write&&!st('v_office').orgs[0].manages&&st('v_top').orgs.length===33,st('v_top'));
check('state: told to turn on two-factor',st('v_weak').need_2fa===true&&st('v_weak').orgs.length===0&&st('v_vat').need_2fa===false);
db(`update public.orgs set license_until=public.today_il()-1 where id='${A}'`);refused('expired license',await list('v_head'),'not allowed');
db(`update public.orgs set license_until=public.today_il()+9 where id='${A}'`);db('update public.vault_config set enabled=false');refused('switched off: closed at once',await list('v_head'),'vault closed');
ask('v_top','Vault School A2',A2);check('erasing works also when off',erase('v_sys','Vault School A2',A2).out==='1');
db('delete from public.vault_config');

console.log(`vault: ${ran-bad} of ${ran} passed`);process.exit(bad?1:0);
