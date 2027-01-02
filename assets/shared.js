/* shared.js: which screens an institution shares on the server (M-077) are open to the signed-in user, as vault_state says
   (supabase/org-vault.sql). It loads with the first screen, because the menu needs it. The screens themselves are in the
   org-*.js files, which load later. Until the server is on, vault_state says off and nothing appears. */
(function(){
"use strict";
const OFF={on:false,need_2fa:false,waiting:[],orgs:[]};
const MODS=['payees','team','budgets','transfers','schedule','pupils','myschedule','absences','forecasts','banks','fees'];
const MOVE=['schedule','budgets','absences','forecasts','banks','fees'];   // what org-move.js can bring from the browser
let S=OFF,F=[],run=0;
/* F: the spreadsheets that were linked to this user (supabase/forms-link.sql), for the screen forms-link.js. It belongs to the user and not to an institution */
async function load(){const me=++run,ask=async f=>{try{return await f()}catch(e){return null}},[r,f]=await Promise.all([ask(()=>Backend.vaultState()),ask(()=>Backend.formsMine())]);
  if(me===run){S=Object.assign({},OFF,r||{});F=Array.isArray(f)?f:[]}return S.on}
const orgsOf=mod=>S.orgs.filter(o=>o.module===mod&&(mod!=='myschedule'||!o.manages));
/* waiting: what two-factor would open. A manager sees every teacher's hours in the timetable, so „my hours” is not for managers */
const has=id=>id==='forms'?F.length>0:MODS.includes(id)&&S.on&&(S.need_2fa&&S.waiting.includes(id)||orgsOf(id).length>0);
const can=(id,org)=>orgsOf(id).some(o=>o.id===org);
/* institutions where the user may write, each with what may be written there */
const writable=()=>{const by=new Map();S.orgs.filter(o=>o.can_write&&o.module!=='myschedule').forEach(o=>{if(!by.has(o.id))by.set(o.id,{id:o.id,name:o.name,code:o.code||'',mods:[]});by.get(o.id).mods.push(o.module)});return [...by.values()]};
const moves=()=>writable().filter(o=>o.mods.some(x=>MOVE.includes(x)));
const reset=()=>{run++;S=OFF;F=[]};
window.MosditShared=Object.freeze({load,has,links:()=>F,can,orgsOf,writable,moves,MOVE,any:()=>MODS.some(has),live:()=>S.on?MODS:[],reset});
})();
