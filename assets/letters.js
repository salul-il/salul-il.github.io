/* letters.js: pages for print only: letters to parents (one for each pupil), and the certificates and class lists of the
   office (office.js). Nothing is sent, and what is typed here (the name of the institution, who to call, who signs) is not
   kept: it stays in the page's memory until signing out. */
(function(){
"use strict";
let who='',by='',role='';
/* o: {title, what (written in the export journal), inst, count, people (how many are in the pages, when it is not count), page(inst) -> array of HTML, already escaped, back(),
   words: [one, many, each] and note, instead of those of a letter to parents;
   sign: a certificate, that ends with who signs and a place for the signature; plain: a list, that ends with nothing; blank: an empty form, without the day it was printed and without the user's name across it} */
function open(box,o,{esc,toast}){
  const day=MosditLicense.show(MosditLicense.todayIL()),W=o.words||['מכתב אחד','מכתבים'];let inst=o.inst||'';
  const f=(id,l,v,x='')=>`<label class="f">${l}<input id="${id}" maxlength="80" value="${esc(v)}" autocomplete="off" ${x}></label>`;
  box.innerHTML=`<div class="panel sec noprint"><h2 tabindex="-1">${esc(o.title)}</h2><div class="fl">${f('lti',o.instLabel||'שם המוסד',inst)}${o.sign?f('lts','שם החותם (לא חובה)',by)+f('ltr0','תפקיד החותם (לא חובה)',role):o.plain?'':f('ltw','למי פונים עם שאלות (לא חובה)',who,'placeholder="למשל: מזכירות, 02-0000000"')}</div>
     <p class="note">${o.count===1?W[0]:o.count+' '+W[1]+`, ${W[2]||'כל אחד'} בדף נפרד`}. ${o.note||'המכתב לא נשלח לאף אחד: מדפיסים, ומוסרים להורים בלבד.'}</p>
     <div class="row"><button class="btn" type="button" id="ltp">הדפסה או שמירה כ-PDF</button><button class="btn g" type="button" id="ltb">חזרה</button></div></div><div class="ttprint mlet" id="ltr" aria-label="${o.words?'הדפים להדפסה':'המכתבים'}"></div>`;
  const $=s=>box.querySelector(s),end=()=>o.plain?'':o.sign?`<dl class="lsign"><dt>שם ותפקיד</dt><dd>${esc([by.trim(),role.trim()].filter(Boolean).join(', '))}</dd><dt>חתימה וחותמת המוסד</dt><dd></dd></dl><p class="lend">אישור פנימי של המוסד, ולא מסמך של משרד החינוך או של רשות אחרת. האישור תקף רק עם חתימה וחותמת.</p>`
      :`${who.trim()?`<p>לשאלות: ${esc(who)}</p>`:''}<p>בברכה,<br>${esc(inst)||'הנהלת המוסד'}</p>`;
  const draw=()=>{$('#ltr').innerHTML=o.page(inst.trim()).map(h=>`<article class="panel sec"><p class="lh"><b>${esc(inst)}</b><span>${o.blank?'':day}</span></p>${h}${end()}</article>`).join('')};
  const on=(id,set)=>{if($(id))$(id).oninput=e=>{set(e.target.value);draw()}};
  on('#lti',v=>{inst=v});on('#ltw',v=>{who=v});on('#lts',v=>{by=v});on('#ltr0',v=>{role=v});
  $('#ltb').onclick=o.back;$('#ltp').onclick=()=>{
    /* a certificate that does not say who gives it is worth nothing */
    if(o.sign&&!inst.trim()){toast(`קודם ממלאים את ${o.instLabel||'שם המוסד'}`);return $('#lti').focus()}
    return MosditExport.print(o.what,o.people||o.count,{form:o.blank===true})};
  draw();$('h2').focus({preventScroll:true});$('h2').scrollIntoView({block:'center'})}
window.MosditLetters=Object.freeze({open,reset(){who=by=role=''}});
})();
