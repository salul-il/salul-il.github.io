/* forms-link: reads a spreadsheet of Google for the user it was linked to, and writes only what is allowed (see README.md).
   Nothing is kept: no copy of the data, and no name or amount in a log. Who may open what is decided in the database, in
   form_link_open() of supabase/forms-link.sql, which is asked in the name of the signed-in user at every request.
   The account of Google is a service account that the owner of the spreadsheet shared it with. Its key is only in the
   secrets of this function.

   Written from here: the payments (תשלומים A:E), the additions (תוספות A:D), and the holiday percent of a month (סיכום B).
   The reports come from the forms and have formulas, so they are never written. */
export class Refuse extends Error{constructor(message,status=400){super(message);this.status=status}}
const UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,API='https://sheets.googleapis.com/v4/spreadsheets/',SCOPE='https://www.googleapis.com/auth/spreadsheets';
/* the tabs, and the headings they must have. A column that was moved stops everything, and never gives a wrong number */
export const TABS={
  reports:{range:"'דיווחים'!A1:I",head:['אברך','סכום','מזהה','תאריך דיווח','שם פרטי','שם משפחה','חודש','שבת / חג','דקות']},
  pay:{range:"'תשלומים'!A1:E",tab:'תשלומים',last:'E',head:['חודש','תאריך תשלום','אברך','סכום ששולם','הערה']},
  extra:{range:"'תוספות'!A1:D",tab:'תוספות',last:'D',head:['חודש','אברך','סכום','סיבה']},
  months:{range:"'סיכום'!A1:K200",head:['חודש','תוספת חג','דיווחים','אברכים','זמן לימוד (דקות)','תוספת חג (ש"ח)','תוספות ידניות','לתשלום','שולם','יתרה']},
  status:{range:"'חודש'!A1:B60"},
  names:{range:"'הגדרות'!G5:G300"}};
const TOTAL='סה"כ',HOL='חוהמ';
const txt=v=>String(v??'').trim();
const fits=(tab,rows)=>{const h=(rows[0]||[]).map(txt);if(!tab.head.every((x,i)=>h[i]===x))throw new Refuse('sheet changed',409)};
const filled=r=>r.some(c=>txt(c)!=='');

/* ---------- Google ---------- */
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const enc=s=>new TextEncoder().encode(s);
async function signed(key,now){
  const der=Uint8Array.from(atob(key.private_key.replace(/-----[^-]+-----|\s/g,'')),c=>c.charCodeAt(0));
  const k=await crypto.subtle.importKey('pkcs8',der,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const body=b64(enc(JSON.stringify({alg:'RS256',typ:'JWT'})))+'.'+b64(enc(JSON.stringify({iss:key.client_email,scope:SCOPE,aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600})));
  return body+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',k,enc(body)))}

/* ---------- what may be written ---------- */
const MAX=1e6,DAY0=Date.UTC(1899,11,30);
export const serial=d=>{const m=/^(20\d\d)-(\d\d)-(\d\d)$/.exec(txt(d));if(!m)throw new Refuse('bad request');
  const t=Date.UTC(+m[1],+m[2]-1,+m[3]);if(new Date(t).toISOString().slice(0,10)!==txt(d))throw new Refuse('bad request');return (t-DAY0)/864e5};
const money=(v,least)=>{if(typeof v!=='number'||!Number.isFinite(v)||v===0||v<least||v>MAX||Math.abs(v*100-Math.round(v*100))>1e-6)throw new Refuse('bad request');return v};
const line=v=>{const s=txt(v);if(s.length>200||/[\u0000-\u001f]/.test(s))throw new Refuse('bad request');return s};
const oneOf=(list,v)=>{const s=txt(v);if(!s||!list.includes(s))throw new Refuse('not in the list');return s};
/* the row as it was on the screen, next to the row as it is now: 5 and "5", nothing and "" are the same */
const same=(now,was,n)=>Array.isArray(was)&&Array.from({length:n},(_,i)=>txt(now[i])===txt(was[i])).every(Boolean);

export function service(env,send=fetch){
  let pass=null;
  async function token(){
    const now=Math.floor(Date.now()/1000);if(pass&&pass.until>now+60)return pass.value;
    let key;try{key=JSON.parse(env.google);if(!key.client_email||!key.private_key)throw 0}catch(e){throw new Refuse('not connected',503)}
    let jwt;try{jwt=await signed(key,now)}catch(e){throw new Refuse('not connected',503)}
    const r=await send('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:jwt}).toString()});
    const j=await r.json().catch(()=>null);if(!r.ok||!j||!j.access_token)throw new Refuse('not connected',503);
    pass={value:j.access_token,until:now+(+j.expires_in||3600)};return pass.value}
  async function google(path,o={}){
    const r=await send(API+path,{...o,headers:{Authorization:'Bearer '+await token(),...(o.body?{'Content-Type':'application/json'}:{})}});
    if(r.ok)return r.json();
    const why=await r.text().catch(()=>'');
    if(r.status===401)pass=null;
    throw new Refuse(/protected cell/i.test(why)?'locked':r.status===403?'not shared':r.status===404?'not found':r.status===429?'busy':r.status===400&&/grid limits/i.test(why)?'sheet full':r.status===400?'sheet changed':'google failed',424)}
  const ranges=(sheet,keys,render)=>google(`${sheet}/values:batchGet?${keys.map(k=>'ranges='+encodeURIComponent(TABS[k].range)).join('&')}&majorDimension=ROWS&valueRenderOption=${render}&dateTimeRenderOption=SERIAL_NUMBER`)
    .then(j=>Object.fromEntries(keys.map((k,i)=>[k,(j.valueRanges[i]||{}).values||[]])));

  const KNOWN=['not allowed','daily limit reached','bad request'];
  async function open(auth,link,act){
    const r=await send(`${env.url}/rest/v1/rpc/form_link_open`,{method:'POST',headers:{apikey:env.apikey,Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify({link_id:link,act})});
    const j=await r.json().catch(()=>null);
    if(!r.ok)throw new Refuse(j&&KNOWN.includes(j.message)?j.message:'database refused',r.status===401||r.status===403||j&&j.code==='42501'?403:400);
    return j}

  const namesOf=(names,reports)=>[...new Set([...names.map(r=>txt(r[0])),...reports.slice(1).map(r=>txt(r[0]))])].filter(Boolean);
  const monthsOf=rows=>rows.slice(1).map((r,i)=>({name:txt(r[0]),row:i+2})).filter(m=>m.name&&m.name!==TOTAL);

  async function read(l){
    const t=await ranges(l.sheet,Object.keys(TABS),'UNFORMATTED_VALUE');for(const k in TABS)if(TABS[k].head)fits(TABS[k],t[k]);
    /* beside the box that updates the spreadsheet are, one under the other: when it was updated, how it ended, and when next */
    const at=t.status.findIndex(r=>txt(r[0])==='עדכן עכשיו'),st=at<0?[]:[1,2,3].map(i=>(t.status[at+i]||[])[0]??'');
    const rows=(k,n)=>t[k].slice(1).map((r,i)=>({row:i+2,cells:Array.from({length:n},(_,c)=>r[c]??'')})).filter(x=>filled(x.cells));
    return {sheet:l.sheet,can_write:!!l.can_write,updated:{at:st[0]??'',state:txt(st[1]),next:txt(st[2])},
      months:monthsOf(t.months).map(m=>{const r=t.months[m.row-1];return {name:m.name,row:m.row,holiday:r[1]??'',sheet:{reports:r[2],people:r[3],minutes:r[4],holiday:r[5],extra:r[6],due:r[7],paid:r[8],left:r[9]}}}),
      /* only what the screens show: without the number of the form and the place of prayer */
      reports:rows('reports',9).filter(x=>txt(x.cells[2])!=='').map(({cells:c})=>({who:txt(c[0]),sum:c[1],at:c[3],month:txt(c[6]),day:txt(c[7]),min:c[8]})),
      pay:rows('pay',5),extra:rows('extra',4),names:namesOf(t.names,t.reports)}}

  const put=(l,range,row)=>google(`${l.sheet}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,{method:'PUT',body:JSON.stringify({range,majorDimension:'ROWS',values:[row]})});
  /* Every row is read twice: as its values, to compare with what the user saw, and as its text, to see that no cell is a formula */
  async function both(l,k){const [v,f]=await Promise.all([ranges(l.sheet,[...new Set([k,'months','names','reports'])],'UNFORMATTED_VALUE'),ranges(l.sheet,[k],'FORMULA')]);
    for(const x of [k,'months','reports'])fits(TABS[x],v[x]);return {...v,raw:f[k]}}
  const formula=r=>(r||[]).some(c=>typeof c==='string'&&c.trim().startsWith('='));
  async function write(l,act,q){
    const [k,how]=act==='holiday'?['months']:act.split('-'),t=await both(l,k),months=monthsOf(t.months);
    if(k==='months'){
      const m=months.find(x=>x.name===txt(q.month)&&x.row===q.row);
      if(!m||txt(t.months[m.row-1][1])!==txt(q.was))throw new Refuse('changed meanwhile',409);
      if(m.name.startsWith(HOL)||formula([(t.raw[m.row-1]||[])[1]])||typeof q.v!=='number'||!(q.v>=0&&q.v<=2)||Math.abs(q.v*1e4-Math.round(q.v*1e4))>1e-6)throw new Refuse('bad request');
      await put(l,`'סיכום'!B${m.row}`,[q.v]);return {ok:true}}
    const tab=TABS[k],n=tab.head.length,rows=t[k];let row=q.row;
    if(how!=='add'){const now=rows[row-1]||[];
      if(!Number.isInteger(row)||row<2||!filled(now)||!same(now,q.was,n))throw new Refuse('changed meanwhile',409);
      if(formula((t.raw[row-1]||[]).slice(0,n)))throw new Refuse('bad request')}
    let out=Array(n).fill('');
    if(how!=='del'){const v=q.v&&typeof q.v==='object'?q.v:{},month=oneOf(months.map(m=>m.name),v.month),who=oneOf(namesOf(t.names,t.reports),v.who),note=line(v.note);
      out=k==='pay'?[month,serial(v.at),who,money(v.sum,.01),note]:[month,who,money(v.sum,-MAX),note]}
    if(how==='add'){row=rows.findIndex((r,i)=>i&&!filled(r))+1;if(!row)row=Math.max(rows.length,1)+1}
    await put(l,`'${tab.tab}'!A${row}:${tab.last}${row}`,out);return {ok:true}}

  async function run(auth,q){
    if(!UUID.test(String(q.link||'')))throw new Refuse('bad request');
    if(q.action==='read')return read(await open(auth,q.link,'read'));
    if(!/^((pay|extra)-(add|set|del)|holiday)$/.test(String(q.action)))throw new Refuse('bad request');
    const l=await open(auth,q.link,q.action);return write(l,q.action,q)}

  return async function handle(req){
    const origin=req.headers.get('origin')||'',ok=env.origins.includes(origin);
    const head={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',Vary:'Origin',...(ok?{'Access-Control-Allow-Origin':origin}:{})};
    const answer=(status,o)=>new Response(JSON.stringify(o),{status,headers:head});
    if(req.method==='OPTIONS')return new Response(null,{status:ok?204:403,headers:{...head,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type, x-region','Access-Control-Max-Age':'600'}});
    if(req.method!=='POST'||!ok)return answer(403,{error:'not allowed'});
    const auth=req.headers.get('authorization')||'';if(!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth))return answer(401,{error:'not allowed'});
    try{
      const text=await req.text();if(text.length>20000)throw new Refuse('too long',413);
      let q;try{q=JSON.parse(text)}catch(e){throw new Refuse('bad request')}
      return answer(200,await run(auth,q||{}))}
    catch(e){if(e instanceof Refuse)return answer(e.status,{error:e.message});
      console.error('forms-link failed: '+(e&&e.name||'error'));   // the kind only
      return answer(500,{error:'failed'})}}}
