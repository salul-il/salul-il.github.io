/* requests-menu.js: the part of the requests inside an organization that the menu and the first screen need: which of the two
   screens the user has, and how many requests wait for the user. The screens themselves are in requests.js, which loads later. */
(function(){
"use strict";
const KIND={activity:'פעילות',expense:'הוצאה',contract:'חוזה',report:'דיווח',order:'הזמנה',repair:'קריאה'};
const ST={recorded:'רשומה',submitted:'מחכה לאישור',returned:'הוחזרה לתיקון',rejected:'לא אושרה',approved:'אושרה',paid:'שולמה',ordered:'הוזמנה',open:'פתוחה',in_progress:'בטיפול',done:'הסתיימה',cancelled:'בוטלה'};
const STEP={record:'נרשמה',submit:'נשלחה',change:'עודכנה',approve:'אושרה',return:'הוחזרה לתיקון',reject:'לא אושרה',pay:'סומנה כשולמה',unpay:'סימון התשלום בוטל',invoice:'נוסף מספר חשבונית מס',cancel:'בוטלה',ordered:'הוזמנה מהספק',start:'התחיל טיפול',done:'הסתיימה',reopen:'נפתחה מחדש',assign:'נקבע מטפל',note:'הערה'};
const ONCE={contract:'נחתם מול הצד השני',report:'הוגש'};   // what "done" means for a paper that was approved
let mods=[],need2fa=false,needFor=null,wait={};   // needFor: which screens two-factor would open. A database from before it says only that some would
const view={};   // chosen tab, institution and period on each screen. Kept here so that signing out clears it
async function load(){try{const r=await Backend.reqModules();mods=r.modules||[];need2fa=!!r.need_2fa;needFor=r.need_for||null;wait=r.waiting||{}}catch(e){mods=[];need2fa=false;wait={}}return mods.length>0||need2fa}
const has=id=>mods.includes(id)||need2fa&&(!needFor||needFor.includes(id));
const reset=()=>{mods=[];need2fa=false;needFor=null;wait={};for(const k in view)delete view[k]};
window.MosditRequests=Object.freeze({load,has,reset,view,NAMES:Object.freeze({KIND,ST,STEP,ONCE}),modules:()=>mods,any:()=>mods.length>0||need2fa,
  waiting:id=>mods.includes(id)?+wait[id]||0:0,count:(id,n)=>{wait[id]=n},
  kindName:k=>KIND[k]||k,stepName:(a,k)=>a==='done'&&ONCE[k]||STEP[a]||a,statusName:(s,k)=>s==='done'&&ONCE[k]||ST[s]||s});
})();
