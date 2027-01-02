/* Tests for supabase/forms-link.sql together with supabase/functions/forms-link: the real function, against a throwaway
   local database and a make-believe Google (fake_sheet.mjs). Run through scripts/test-db.sh. Everything here is made up. */
import {execFileSync} from 'node:child_process';
import {service} from '../functions/forms-link/core.mjs';
import {fakeGoogle,SHEET,serial} from './fake_sheet.mjs';
if(!/^(localhost|127\.0\.0\.1|\/.*)$/.test(process.env.PGHOST||''))throw new Error('Local databases only');
let ran=0,bad=0;const check=(name,ok,got)=>{ran++;if(!ok){bad++;console.log('FAIL',name,'|',JSON.stringify(got))}};
const psql=q=>{try{return {out:execFileSync('psql',['-XqAt','-v','ON_ERROR_STOP=1'],{input:q,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim()}}catch(e){return {err:String(e.stderr)}}};
const db=q=>{const r=psql(q);if(r.err)throw new Error(r.err);return r.out};
const U={},user=(who,role='admin')=>{U[who]=db(`insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ('f-${who}-${Date.now()}@example.test', now(), '{"full_name":"x"}') returning id`);
  db(`insert into auth.mfa_factors (user_id, status) values ('${U[who]}','verified'); insert into auth.sessions (id, user_id) values ('${U[who]}','${U[who]}'); update public.profiles set status='approved', role='${role}', license_until='2099-01-01' where id='${U[who]}'`)};
user('me');user('boss');user('reader','user');
const link=(who,write)=>db(`insert into public.form_links (user_id,title,sheet,can_write) values ('${U[who]}','גיליון בדוי','${SHEET}',${write}) returning id`);
const mine=link('me',true),read=link('reader',false);
const G=fakeGoogle(),SITE='https://site.example.test',logged=[];console.error=(...a)=>logged.push(a.join(' '));
const send=async(url,o)=>{if(!url.startsWith('http://rest/'))return G.fetch(url,o);
  const a=JSON.parse(o.body),c=Buffer.from(o.headers.Authorization.split('.')[1],'base64url').toString(),r=psql(`set role authenticated; set request.jwt.claims = '${c}'; select public.form_link_open('${a.link_id}'::uuid, $q$${a.act}$q$);`);
  if(r.err){const m=/ERROR:\s+(.*)/.exec(r.err)[1];return new Response(JSON.stringify({message:m,code:m==='not allowed'?'42501':'P0001'}),{status:m==='not allowed'?403:400})}return new Response(r.out)};
const env={url:'http://rest',apikey:'p',google:G.key,origins:[SITE]};let fn=service(env,send);
const call=async(who,q,{aal='aal2',origin=SITE,method='POST',auth}={})=>{const t=auth??'Bearer e.'+Buffer.from(JSON.stringify({sub:U[who],session_id:U[who],aal})).toString('base64url')+'.s';
  const r=await fn(new Request('http://f/',{method,headers:{origin,authorization:t},...(method==='POST'?{body:JSON.stringify(q)}:{})}));const b=await r.json().catch(()=>null);return {s:r.status,b,e:b&&b.error,h:r.headers}};
const no=async(name,p,e,s)=>{const r=await p;check(name,r.e===e&&(!s||r.s===s),r)};
const R={action:'read',link:mine};

/* who */
await no('another admin does not open the link',call('boss',R),'not allowed',403);
await no('another user does not open the link',call('reader',R),'not allowed',403);
await no('without the second step',call('me',R,{aal:'aal1'}),'not allowed',403);
await no('without a token',call('me',R,{auth:''}),'not allowed',401);
await no('from another site',call('me',R,{origin:'https://evil.example.test'}),'not allowed',403);
await no('not by GET',call('me',R,{method:'GET'}),'not allowed',403);
check('and Google was never asked',!G.log.length,G.log);
await no('a link that is not one',call('me',{action:'read',link:"x' or 1=1"}),'bad request');
await no('an unknown action',call('me',{action:'drop',link:mine}),'bad request');
await no('reading only: no change',call('reader',{action:'pay-add',link:read,v:{}}),'not allowed',403);

/* reading */
let r=(await call('me',R));check('read',r.s===200&&r.h.get('cache-control')==='no-store'&&r.h.get('access-control-allow-origin')===SITE,r);r=r.b;
check('the months without the total',r.months.map(m=>m.name).join()===[G.M1,G.M2,G.H].join()&&r.months[0].row===3&&r.months[0].holiday===.5,r.months);
check('the reports',r.reports.length===10&&r.reports[0].sum===100&&r.reports[5].min===170,r.reports);
check('without the number of the form and the place',!JSON.stringify(r.reports).includes('"z"')&&Object.keys(r.reports[0]).join()==='who,sum,at,month,day,min',r.reports[0]);
check('payments with their rows',r.pay.length===3&&r.pay[1].row===3&&r.pay[1].cells[3]===100,r.pay);
check('the time of the update',r.updated.at>46000&&/הושלם/.test(r.updated.state)&&/העדכון הבא/.test(r.updated.next),r.updated);
check('the same sign-in serves again',G.log.filter(x=>x==='token').length===1,G.log);
check('a reader reads',(await call('reader',{action:'read',link:read})).b.can_write===false);

/* payments */
const v={month:G.M1,who:G.B,at:'2026-11-10',sum:50.5,note:'=1+1'},P=()=>G.tabs['תשלומים'];
check('add',(await call('me',{action:'pay-add',link:mine,v})).s===200);
check('written after the last row, as it was typed',JSON.stringify(P()[4])===JSON.stringify([G.M1,serial(2026,11,10),G.B,50.5,'=1+1']),P()[4]);
await no('a text that looks like a formula is not touched again',call('me',{action:'pay-del',link:mine,row:5,was:P()[4]}),'bad request');
P()[4][4]='';
const was=P()[4].slice();
await no('the row changed meanwhile',call('me',{action:'pay-set',link:mine,row:5,was:[...was.slice(0,3),51,''],v}),'changed meanwhile',409);
await no('a row that is empty',call('me',{action:'pay-del',link:mine,row:40,was:['','','','','']}),'changed meanwhile',409);
await no('not the headings',call('me',{action:'pay-del',link:mine,row:1,was:P()[0]}),'changed meanwhile',409);
await no('not a row that is not a number',call('me',{action:'pay-del',link:mine,row:"5:E900",was}),'changed meanwhile',409);
check('fix',(await call('me',{action:'pay-set',link:mine,row:5,was,v:{...v,sum:60,note:''}})).s===200&&P()[4][3]===60,P()[4]);
check('delete empties the row only',(await call('me',{action:'pay-del',link:mine,row:3,was:P()[2]})).s===200&&P()[2].every(x=>x==='')&&P()[3][0]===G.H&&P().length===5,P());
check('the next one goes into the empty row',(await call('me',{action:'pay-add',link:mine,v:{...v,note:''}})).s===200&&P()[2][3]===50.5,P());
for(const [name,x,e] of [['month',{month:'אין כזה'},'not in the list'],['the total is not a month',{month:'סה"כ'},'not in the list'],['name',{who:'מישהו אחר'},'not in the list'],['date',{at:'2026-02-30'},'bad request'],['zero',{sum:0},'bad request'],
  ['minus',{sum:-5},'bad request'],['text',{sum:'5'},'bad request'],['agorot',{sum:1.005},'bad request'],['too much',{sum:1000001},'bad request'],['long note',{note:'x'.repeat(201)},'bad request'],['two lines',{note:'a\nb'},'bad request']])
  await no('a payment with a bad '+name,call('me',{action:'pay-add',link:mine,v:{...v,...x}}),e);

/* additions and the holiday percent */
const X=()=>G.tabs['תוספות'];
check('an addition may be below zero',(await call('me',{action:'extra-add',link:mine,v:{month:G.M1,who:G.A,sum:-20,note:'x'}})).s===200&&X()[3][2]===-20,X());
check('and is deleted',(await call('me',{action:'extra-del',link:mine,row:4,was:X()[3]})).s===200&&X()[3].every(x=>x===''),X());
const h={action:'holiday',link:mine,month:G.M1,row:3,was:.5,v:.25};
await no('the percent changed meanwhile',call('me',{...h,was:.4}),'changed meanwhile',409);
await no('another row',call('me',{...h,row:4}),'changed meanwhile',409);
await no('above 200%',call('me',{...h,v:2.5}),'bad request');
await no('not in חוהמ',call('me',{...h,month:G.H,row:5,was:''}),'bad request');
check('the percent',(await call('me',h)).s===200&&G.percent[G.M1]===.25,G.percent);
check('only the allowed cells were written',G.log.filter(x=>x.startsWith('write')).every(x=>/^write '(תשלומים'!A\d+:E\d+|תוספות'!A\d+:D\d+|סיכום'!B\d+)$/.test(x)),G.log);

/* what goes wrong */
G.locked=true;await no('a locked cell',call('me',{...h,was:.25}),'locked');G.locked=false;
G.shared=false;await no('not shared',call('me',R),'not shared');G.shared=true;
G.fail=429;await no('too many requests',call('me',R),'busy');G.fail=500;await no('Google is down',call('me',R),'google failed');G.fail=null;
const head=G.tabs['דיווחים'][0];G.tabs['דיווחים'][0]=['סכום','אברך',...head.slice(2)];await no('a column moved',call('me',R),'sheet changed');G.tabs['דיווחים'][0]=head;
for(const k of ['','{}','{"client_email":"x","private_key":"y"}']){fn=service({...env,google:k},send);await no('without a key',call('me',R),'not connected')}
fn=service(env,send);
check('the record: who, when and what kind, without more',db(`select string_agg(distinct act, ',' order by act) from public.form_link_writes where user_id='${U.me}'`)==='extra-add,extra-del,holiday,pay-add,pay-del,pay-set');
db(`insert into public.form_link_writes (link,user_id,act) select '${mine}','${U.me}','holiday' from generate_series(1,500)`);
await no('a limit for a day',call('me',{...h,was:.25}),'daily limit reached');check('reading goes on',(await call('me',R)).s===200);
db(`update public.form_links set active=false where id='${mine}'`);await no('closed at once',call('me',R),'not allowed',403);
db(`update public.form_links set active=true; update public.profiles set status='blocked' where id='${U.me}'`);await no('a user who was blocked',call('me',R),'not allowed',403);
check('nothing went to the log',!logged.length,logged);
console.log(`forms-link: ${ran-bad} of ${ran} checks passed`);process.exit(bad?1:0);
