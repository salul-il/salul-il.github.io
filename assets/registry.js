/* registry.js: looks up associations, companies and schools in the government's open data (data.gov.il).
   Only public numbers are sent, never who is asking. For bank branches nothing is sent: the whole list is downloaded.
   A lookup never blocks the user: with no answer, names are typed by hand.
   Everything about the source (addresses, column names) is in SRC, so a change there is a change in one place. */
(function(){
"use strict";
const API='https://data.gov.il/api/3/action/datastore_search',WAIT=12000,BATCH=100;
/* key = the number column (integers there: a number sent as text finds nothing). Other fields: first column that exists. */
const SRC={
  association:{id:'be5b7935-3922-45d4-9638-08871b17ec95',key:'מספר עמותה',name:['שם עמותה בעברית','שם עמותה'],city:['כתובת - ישוב','עיר'],state:['סטטוס עמותה']},
  company:{id:'f004176c-b85f-4542-8901-7b3176f9a054',key:'מספר חברה',name:['שם חברה'],city:['שם עיר'],state:['סטטוס חברה']},
  /* Ministry of Education, active schools, kindergartens and day care. Not the older "mosdot" file there: it ends in 2015. */
  school:{id:'2055063b-93e8-4d6a-b2c5-c253d18c0cf6',key:'SEMEL_MOSAD',name:['SHEM_MOSAD'],city:['ISV_SHEM_ISHUV','SHEM_RASHUT'],type:['TEUR_TAT_SUG_MISGERET'],stage:['TEUR_SHLAV_HINUH'],special:['TEUR_SUG_CHINUCH'],state:['TEUR_MAMAD']}
};
const pick=(r,names)=>{for(const n of names||[])if(r[n]!==undefined&&r[n]!==null&&!/^\s*(NULL)?\s*$/.test(r[n]))return tidy(r[n]);return ''};
/* The registry writes ~ instead of quotation marks: בע~מ */
const tidy=v=>String(v).replace(/~/g,'"').replace(/\s+/g,' ').trim();
const cache=new Map();
async function ask(kind,nos){
  const s=SRC[kind],q=new URLSearchParams({resource_id:s.id,filters:JSON.stringify({[s.key]:nos.map(Number)}),limit:'5000'});
  const stop=new AbortController(),t=setTimeout(()=>stop.abort(),WAIT);
  try{
    const r=await fetch(API+'?'+q,{signal:stop.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!r.ok)throw new Error('registry '+r.status);
    const j=await r.json();if(!j.success||!Array.isArray(j.result&&j.result.records))throw new Error('registry answer');
    return j.result.records}
  finally{clearTimeout(t)}}
/* find('association',['580000001']) -> Map(number -> {status:'found',name,city,type,state} | {status:'none'} | {status:'error'}) */
async function find(kind,nos){
  const s=SRC[kind],out=new Map(),todo=[];
  for(const n of new Set(nos.map(String))){const c=cache.get(kind+n);if(c)out.set(n,c);else todo.push(n)}
  for(let i=0;i<todo.length;i+=BATCH){const part=todo.slice(i,i+BATCH);
    try{const rows=await ask(kind,part);
      for(const n of part){const r=rows.find(x=>Number(x[s.key])===Number(n)),name=r&&pick(r,s.name);
        const v=name?{status:'found',name,city:pick(r,s.city),type:pick(r,s.type),...(s.stage?{stage:pick(r,s.stage),special:pick(r,s.special)}:{}),state:pick(r,s.state)}:{status:'none'};
        cache.set(kind+n,v);out.set(n,v)}}
    catch(e){for(const n of part)out.set(n,{status:'error'})}}
  return out}
/* Checked 24.12.2026: all three answer browsers directly (CORS), associations and companies are updated daily,
   schools were last updated on 5.10.2026. */
/* Companies (including public benefit companies) start with 51, associations with 58; any other number: try associations. */
async function owners(nos){
  const co=nos.filter(n=>/^5[1-7]/.test(n)),as=nos.filter(n=>!co.includes(n));
  const [a,b]=await Promise.all([as.length?find('association',as):new Map(),co.length?find('company',co):new Map()]);
  return new Map([...a,...b])}
/* Branches of the banks, by the Bank of Israel. Checked 25.12.2026: updated daily, 1,167 rows, physical and digital branches, and only
   some of those that closed. One number can have two rows (a branch and its extension). A list that is cut or that has no usable row is an
   error, because then a branch that exists would look missing. */
const BRANCHES='2202bada-4baf-45f5-aa61-8c5bad9646d3',COLS=['Bank_Code','Branch_Code','Branch_Name','City','Close_Date','Merge_Bank','Merge_Branch'];
const day=v=>{const m=/^(\d{2})\/(\d{2})\/(\d{4})/.exec(v||'');return m?`${m[3]}-${m[2]}-${m[1]}`:''};
let list=null;
/* -> {banks:Set(code), at:Map('bank-branch' -> [{name,city,closed:'yyyy-mm-dd',to}])}. Downloaded once; after a failure the next call tries again */
function branches(){return list||(list=(async()=>{
  const stop=new AbortController(),t=setTimeout(()=>stop.abort(),WAIT);
  try{
    const r=await fetch(API+'?'+new URLSearchParams({resource_id:BRANCHES,limit:'32000',fields:COLS.join()}),{signal:stop.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!r.ok)throw new Error('registry '+r.status);
    const j=await r.json(),rows=j.success&&j.result&&j.result.records;if(!Array.isArray(rows)||!(rows.length>=j.result.total))throw new Error('registry answer');
    const banks=new Set(),at=new Map();
    for(const x of rows){const b=+x.Bank_Code,n=+x.Branch_Code,k=b+'-'+n;if(!b||!n)continue;
      /* Merge_Bank is filled in a few rows only, as the code of the bank and 001 after it. The number of a branch of another bank is not shown */
      const same=!x.Merge_Bank||Math.floor(x.Merge_Bank/1000)===b;
      banks.add(b);at.set(k,(at.get(k)||[]).concat({name:pick(x,['Branch_Name']),city:pick(x,['City']),closed:day(x.Close_Date),to:same&&+x.Merge_Branch||0}))}
    if(!at.size)throw new Error('registry answer');
    return {banks,at}}
  finally{clearTimeout(t)}})().catch(e=>{list=null;throw e}))}
/* The kinds of the calendar (TYPES in info.js) that a school of the registry belongs to. A school of special education has its stages
   too, because dates of the stage apply to it. Nothing that is recognized: an empty list, and the user chooses.
   Checked 28.12.2026 on all 34,898 rows: type, stage and special have a fixed list of values. */
const kinds=v=>!v||v.status!=='found'?[]:[['maon',/^מעון יום/.test(v.type)],['gan',/^גן ילדים/.test(v.stage)||/^אשכול גנים/.test(v.type)],['yesodi',/יסודי/.test(v.stage)],['high',/חט"ב|עליונה/.test(v.stage)],['special',v.special==='מיוחד']].filter(k=>k[1]).map(k=>k[0]);
window.MosditRegistry=Object.freeze({owners,schools:nos=>find('school',nos),kinds,branches});
})();
