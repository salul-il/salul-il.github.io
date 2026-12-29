/* requests-menu.js: the part of the requests inside an organization that the menu and the first screen need: which of the two
   screens the user has, and how many requests wait for the user: to approve, to correct, to pay or to order. The screens themselves are in requests.js, which loads later. */
(function(){
"use strict";
const KIND={activity:'פעילות',expense:'הוצאה',contract:'חוזה',report:'דיווח',order:'הזמנה',repair:'קריאה'};
const ST={recorded:'רשומה',submitted:'מחכה לאישור',returned:'הוחזרה לתיקון',rejected:'לא אושרה',approved:'אושרה',paid:'שולמה',ordered:'הוזמנה',open:'פתוחה',in_progress:'בטיפול',done:'הסתיימה',cancelled:'בוטלה'};
const STEP={record:'נרשמה',submit:'נשלחה',change:'עודכנה',approve:'אושרה',return:'הוחזרה לתיקון',reject:'לא אושרה',pay:'סומנה כשולמה',unpay:'סימון התשלום בוטל',invoice:'נוסף מספר חשבונית מס',cancel:'בוטלה',ordered:'הוזמנה מהספק',start:'התחיל טיפול',done:'הסתיימה',reopen:'נפתחה מחדש',assign:'נקבע מטפל',note:'הערה'};
const ONCE={contract:'נחתם מול הצד השני',report:'הוגש'};   // what "done" means for a paper that was approved
let mods=[],need2fa=false,needFor=null,wait={};   // needFor: which screens two-factor would open. A database from before it says only that some would
const view={};   // chosen tab, institution and period on each screen. Kept here so that signing out clears it
/* what waits after a decision (requests-next.sql). Without that file, or without a connection, it is not known and not shown */
const AGAIN=5*6e4;   // somebody else decided meanwhile: asked again when the first screen is drawn, and not more often than this
let next={},ready=Promise.resolve(),run=0,when=0,visit=0;   // visit: grows at sign-out, so that a late answer does not reach the next user
const ask=()=>{const me=run;when=Date.now();return Backend.reqNext().then(r=>{if(me===run)next=r},()=>{})};
/* later in the visit also what waits for an approval, which load() already knows */
const again=()=>{const me=run;return Promise.all([ask(),Backend.reqModules().then(r=>{if(me===run)wait=r.waiting||{}},()=>{})])};
/* The sign-in is checked again right after the page opened and on every return to the tab, often while the first screen is being drawn. So what
   is known stays until the new answer comes, and whoever asks in between waits for it. Signing out clears it (reset) */
function load(){const me=++run,p=modules();ready=p.then(()=>{if(me===run&&mods.length)return ask()});return p}
async function modules(){const v=visit;try{const r=await Backend.reqModules();if(v!==visit)return false;mods=r.modules||[];need2fa=!!r.need_2fa;needFor=r.need_for||null;wait=r.waiting||{}}catch(e){if(v!==visit)return false;mods=[];need2fa=false;wait={}}return mods.length>0||need2fa}
const has=id=>mods.includes(id)||need2fa&&(!needFor||needFor.includes(id));
const reset=()=>{run++;visit++;next={};mods=[];need2fa=false;needFor=null;wait={};for(const k in view)delete view[k]};
window.MosditRequests=Object.freeze({load,has,reset,view,NAMES:Object.freeze({KIND,ST,STEP,ONCE}),modules:()=>mods,any:()=>mods.length>0||need2fa,
  waiting:id=>mods.includes(id)?+wait[id]||0:0,count:(id,n,back,go)=>{wait[id]=n;next={returned:{...next.returned,[id]:back},approved:{...next.approved,[id]:go}}},
  after:async id=>{if(mods.length&&Date.now()-when>AGAIN)ready=again();for(let r;r!==ready;)await (r=ready);const k=x=>mods.includes(id)&&+(next[x]||{})[id]||0;return {returned:k('returned'),approved:k('approved')}},
  /* the tab that the screen opens next, for all the institutions. 'returned': the kind of the request that came back */
  openAt:(id,tab)=>{view[id]={...(view[id]||{all:false}),tab,org:''}},
  kindName:k=>KIND[k]||k,stepName:(a,k)=>a==='done'&&ONCE[k]||STEP[a]||a,statusName:(s,k)=>s==='done'&&ONCE[k]||ST[s]||s});
})();
