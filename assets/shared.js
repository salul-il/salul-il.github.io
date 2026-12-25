/* shared.js: which screens an institution shares on the server (M-077) are open to the signed-in user, as vault_state says
   (supabase/org-vault.sql). It loads with the first screen, because the menu needs it. The screens themselves are in the
   org-*.js files, which load later. Until the server is on, vault_state says off and nothing appears. */
(function(){
"use strict";
const OFF={on:false,need_2fa:false,waiting:[],orgs:[]};
const MODS=['payees','team','budgets','transfers','schedule','pupils','myschedule','absences','forecasts','banks','fees'];
const MOVE=['schedule','budgets','absences','forecasts','banks','fees'];   // what org-move.js can bring from the browser
let S=OFF,run=0;
async function load(){const me=++run;let r=null;try{r=await Backend.vaultState()}catch(e){}if(me===run)S=Object.assign({},OFF,r||{});return S.on}
const orgsOf=mod=>S.orgs.filter(o=>o.module===mod&&(mod!=='myschedule'||!o.manages));
/* waiting: what two-factor would open. A manager sees every teacher's hours in the timetable, so „my hours” is not for managers */
const has=id=>MODS.includes(id)&&S.on&&(S.need_2fa&&S.waiting.includes(id)||orgsOf(id).length>0);
const can=(id,org)=>orgsOf(id).some(o=>o.id===org);
/* institutions where the user may write, each with what may be written there */
const writable=()=>{const by=new Map();S.orgs.filter(o=>o.can_write&&o.module!=='myschedule').forEach(o=>{if(!by.has(o.id))by.set(o.id,{id:o.id,name:o.name,code:o.code||'',mods:[]});by.get(o.id).mods.push(o.module)});return [...by.values()]};
const moves=()=>writable().filter(o=>o.mods.some(x=>MOVE.includes(x)));
const reset=()=>{run++;S=OFF;drun++;visit++;D={orgs:[],rows:new Map()}};

/* ---------- the documents and the licensing of an institution (M-132) ---------- */
/* One list for all the people of the institution, in org_items: for an institution a row 'docs', for an association a row 'amuta'.
   Only a type, a status and a date, as in the personal list; the files stay in the browser. Who may read and write is decided by
   org_access() in the database. A shared row looks like a personal one, with org, so every screen that reads items('docs') shows it.
   What came from the server was typed by somebody else, so only known fields come in. */
let D={orgs:[],rows:new Map()},drun=0,visit=0;
const okD=v=>/^20\d\d-\d\d-\d\d$/.test(v)&&!isNaN(Date.parse(v))?v:'',word=v=>typeof v==='string'&&/^[a-z]\w{0,19}$/i.test(v)&&!(v in {})?v:'';
const pick=(x,f,id=/^[a-z0-9][\w-]{0,39}$/i)=>Object.fromEntries(Object.entries(x&&typeof x==='object'?x:{}).filter(([k,v])=>id.test(k)&&!(k in {})&&v).map(([k,v])=>[k,f(v)]).filter(e=>e[1]));
const state=k=>v=>{const s=['have','missing','na','done'].includes(v.s)?v.s:'',d=okD(v[k]);return s&&{s,...(d||k==='x'?{[k]:d}:{})}};
const dated=v=>okD(v.on)&&word(v.k)&&{k:v.k,on:v.on,...(okD(v.d)?{d:v.d}:{}),...(v.p===true?{p:true}:{})};
const cleanDoc=(key,d)=>{d=d&&typeof d==='object'?d:{};return key==='docs'
  ?{type:word(d.type)||'other',docs:pick(d.docs,state('x')),own:pick(d.own,v=>typeof v==='string'&&v.trim().slice(0,60))}
  :{y:pick(d.y,v=>({...(okD(v.a)?{a:v.a}:{}),m:pick(v.m,state('d'))}),/^20\d\d$/),docs:pick(d.docs,state('x')),ev:pick(d.ev,dated),mt:pick(d.mt,dated)}};
const docKey=o=>o.kind==='owner'?'amuta':'docs',docNo=o=>o.kind==='owner'?o.reg_no:o.code;
const keep=r=>{D.rows.set(r.org_id,{v:typeof (r.data||{}).v==='string'?r.data.v:'',data:cleanDoc(r.key,r.data)})};
/* Throws when there is no answer: a screen that would then show the personal list must not let the user write in the wrong place */
async function loadDocs(){const me=++drun,r=await Backend.orgDocs();if(me!==drun)return;
  const seen=new Map(),old=D;D={orgs:[],rows:new Map()};
  /* the same number under two bodies: one is shown, and the screen says so */
  (r?r.orgs:[]).sort((a,b)=>b.can-a.can||(a.id<b.id?-1:1)).forEach(o=>{const k=docKey(o)+docNo(o);if(docNo(o)&&seen.has(k))return void(seen.get(k).twice=true);const x={...o,no:docNo(o)};seen.set(k,x);D.orgs.push(x);
    /* what an external person opened stays: the sign-in checks the permission again on every return to the tab */
    if(!o.direct&&old.orgs.some(p=>p.id===o.id&&p.opened)){x.opened=true;if(old.rows.has(o.id))D.rows.set(o.id,old.rows.get(o.id))}});
  (r?r.rows:[]).forEach(x=>{const o=D.orgs.find(o=>o.id===x.org_id);if(o&&x.key===docKey(o))keep(x)})}
/* an external person: opened when the screen is, once in a visit, because each opening is recorded for the institution */
async function openDocs(){for(const o of D.orgs)if(!o.direct&&!o.opened){(await Backend.orgDocsOpen(o.id)).filter(r=>r.key===docKey(o)).forEach(keep);o.opened=true}}
const docRow=o=>{const x=D.rows.get(o.id);return x&&o.no?{kind:'docs',topic:'docs',key:docKey(o)+'-'+o.no,...(o.kind==='owner'?{amuta:o.no}:{inst:o.no}),name:o.name,ts:0,org:o.id,...x.data}:null};
/* the user's own rows with the shared ones: where the institution has a list, it is the one that counts */
function over(items){const l=D.orgs.map(docRow).filter(Boolean),k=new Set(l.map(r=>r.key));return l.length?items.filter(x=>x.kind!=='docs'||!k.has(x.key)).concat(l):items}
/* change(row) is run on the newest row, again if somebody else saved in between, so what they marked is kept. The answer is told
   to the user here, and true means that it was saved */
async function saveDoc(org,change){
  const me=visit,A=MosditAuth,slow=setInterval(()=>A.toast('עוד שומר. כדאי לחכות.'),3000),no=t=>{if(me===visit)A.toast(t);return false};
  try{const o=D.orgs.find(x=>x.id===org),key=o&&docKey(o),gone='הרשימה או ההרשאה שלך השתנו, והשינוי לא נשמר. פתחו את המסך שוב.';if(!o||!o.can)return no(gone);
    for(let i=0;i<5;i++){const x=D.rows.get(org),data=cleanDoc(key,JSON.parse(JSON.stringify(x?x.data:{type:'school'})));change(data);const d=cleanDoc(key,data),v=await Backend.orgDocSave(org,key,d,x?x.v:null);
      if(me!==visit)return false;if(v){D.rows.set(org,{v,data:d});MosditTrail.once('עדכון מסמכים','','docs');return true}
      const now=await Backend.orgDoc(org,key);if(me!==visit)return false;if(!now){D.rows.delete(org);return no(gone)}keep(now)}
    return no(gone)}
  catch(e){return no(A.offline(e)?'אין תשובה מהשרת. בדקו את החיבור ונסו שוב.':/row-level security/.test(e.message)?'אין לך הרשאה לעדכן את הרשימה הזו.':'השמירה נכשלה. נסו שוב.')}finally{clearInterval(slow)}}
const docs=Object.freeze({load:loadDocs,open:openDocs,over,save:saveDoc,has:()=>D.orgs.length>0,orgs:kind=>D.orgs.filter(o=>o.kind===kind),saved:id=>D.rows.has(id)});
window.MosditShared=Object.freeze({docs,load,has,can,orgsOf,writable,moves,MOVE,any:()=>MODS.some(has)||D.orgs.length>0,live:()=>S.on?MODS:[],reset});
})();
