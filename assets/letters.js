/* letters.js: letters to parents, for print only: one page for each pupil. Used by the parents' payments and by the pupils'
   documents. Nothing is sent, and what is typed here (the name of the institution, who to call) is not kept. */
(function(){
"use strict";
let who='';
/* o: {title, what (written in the export journal), inst, count, page(inst) -> array of HTML, already escaped, back()} */
function open(box,o,{esc}){
  const day=MosditLicense.show(MosditLicense.todayIL());let inst=o.inst||'';
  box.innerHTML=`<div class="panel sec noprint"><h2 tabindex="-1">${esc(o.title)}</h2><div class="fl"><label class="f">שם המוסד<input id="lti" maxlength="80" value="${esc(inst)}"></label><label class="f">למי פונים עם שאלות (לא חובה)<input id="ltw" maxlength="80" value="${esc(who)}" placeholder="למשל: מזכירות, 02-0000000"></label></div>
     <p class="note">${o.count===1?'מכתב אחד':o.count+' מכתבים, כל אחד בדף נפרד'}. המכתב לא נשלח לאף אחד: מדפיסים, ומוסרים להורים בלבד.</p>
     <div class="row"><button class="btn" type="button" id="ltp">הדפסה או שמירה כ-PDF</button><button class="btn g" type="button" id="ltb">חזרה</button></div></div><div class="ttprint mlet" id="ltr" aria-label="המכתבים"></div>`;
  const $=s=>box.querySelector(s),draw=()=>{$('#ltr').innerHTML=o.page().map(h=>`<article class="panel sec"><p class="lh"><b>${esc(inst)}</b><span>${day}</span></p>${h}${who.trim()?`<p>לשאלות: ${esc(who)}</p>`:''}<p>בברכה,<br>${esc(inst)||'הנהלת המוסד'}</p></article>`).join('')};
  $('#lti').oninput=e=>{inst=e.target.value;draw()};$('#ltw').oninput=e=>{who=e.target.value;draw()};
  $('#ltb').onclick=o.back;$('#ltp').onclick=()=>MosditExport.print(o.what,o.count);
  draw();$('h2').focus({preventScroll:true});$('h2').scrollIntoView({block:'center'})}
window.MosditLetters=Object.freeze({open,reset(){who=''}});
})();
