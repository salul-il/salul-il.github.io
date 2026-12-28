/* hometabs.js: adding tabs to the box of the first screen, and changing their order (M-239). Opened by a button next to the tabs.
   Only draws and tells the new list; app.js saves it (MosditMenu.setTabs) and draws the first screen again.
   The order changes by dragging the handle, with a finger or a mouse, and by two buttons, which are also for the keyboard. */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* o: {all: [{id,name,desc,core}], shown: [ids], chosen: an order was chosen, kept: the browser can save, focus: where the focus goes,
      save(ids, focus, say): ids [] is the default, close()} */
function draw(box,o){
  const at=id=>o.all.find(x=>x.id===id),S=o.shown.map(at),rest=o.all.filter(x=>!o.shown.includes(x.id)),place=(ids,id)=>`${at(id).name}: מקום ${ids.indexOf(id)+1} מתוך ${ids.length}`;
  const grip='<span class="grip" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 9h14M5 15h14"/></svg></span>';
  box.innerHTML=`<h3>הכרטיסיות שלך</h3><p class="note">גוררים שורה לפי הידית, או לוחצים על החיצים. ${o.kept?'הבחירה נשמרת בדפדפן הזה.':'הדפדפן לא מאפשר שמירה, ולכן הבחירה תישמר רק עד סגירת הדף.'}</p>
   <ul class="mlist tabl" data-list>${S.map((x,i)=>`<li data-id="${esc(x.id)}">${grip}<span class="t">${esc(x.name)}</span>${x.core?'':`<button class="btn g off" type="button" data-off="${esc(x.id)}" aria-label="הסרת הכרטיסייה ${esc(x.name)}">×</button>`}
     <span class="mv" role="group" aria-label="שינוי מקום: ${esc(x.name)}">${[['-1','↑','למעלה',i===0],['1','↓','למטה',i===S.length-1]].map(([d,s,w,end])=>`<button class="btn g" type="button" data-mv="${d}" data-id="${esc(x.id)}" aria-label="${esc(x.name)}: הזזה ${w}" ${end?'aria-disabled="true"':''}>${s}</button>`).join('')}</span></li>`).join('')}</ul>
   ${rest.length?`<h3 class="next">אפשר להוסיף</h3><ul class="mlist tabl">${rest.map(x=>`<li><span class="t">${esc(x.name)}<small>${esc(x.desc)}</small></span><button class="btn g" type="button" data-on="${esc(x.id)}" aria-label="הוספה: הכרטיסייה ${esc(x.name)}">הוספה</button></li>`).join('')}</ul>`:''}
   <div class="row"><button class="btn" type="button" data-close>סיום</button>${o.chosen?'<button class="btn g" type="button" data-fresh>חזרה לסדר הרגיל</button>':''}</div>`;
  const $=s=>box.querySelector(s),on=(s,f)=>box.querySelectorAll(s).forEach(b=>b.onclick=()=>f(b));
  on('[data-on]',b=>o.save([...o.shown,b.dataset.on],`[data-off="${b.dataset.on}"]`,at(b.dataset.on).name+': נוספה'));
  on('[data-off]',b=>o.save(o.shown.filter(x=>x!==b.dataset.off),`[data-on="${b.dataset.off}"]`,at(b.dataset.off).name+': הוסרה'));
  on('[data-mv]',b=>{if(b.getAttribute('aria-disabled'))return;const {id,mv}=b.dataset,l=[...o.shown],i=l.indexOf(id),j=i+ +mv;[l[i],l[j]]=[l[j],l[i]];o.save(l,`[data-mv="${mv}"][data-id="${id}"]`,place(l,id))});
  on('[data-close]',()=>o.close());on('[data-fresh]',()=>o.save([],'[data-close]','הכרטיסיות חזרו לסדר הרגיל'));
  $('[data-list]').querySelectorAll('.grip').forEach(g=>{g.onpointerdown=e=>{if(e.button||!e.isPrimary)return;e.preventDefault();drag(g,g.closest('li'),e,o,place)}});
  const f=o.focus&&$(o.focus);if(f)f.focus({preventScroll:true})}

/* The held row never leaves the page while it is held: the row it passes moves to its other side. So the browser keeps sending the moves */
function drag(g,li,e,o,place){
  const ul=li.parentNode,id=li.dataset.id,ids=()=>[...ul.children].map(x=>x.dataset.id);li.classList.add('held');try{g.setPointerCapture(e.pointerId)}catch(x){}
  const move=m=>{if(m.pointerId!==e.pointerId)return;for(;;){const a=li.previousElementSibling,b=li.nextElementSibling,mid=x=>{const r=x.getBoundingClientRect();return r.top+r.height/2};
    if(a&&m.clientY<mid(a))li.after(a);else if(b&&m.clientY>mid(b))li.before(b);else break}};
  const end=m=>{if(m.pointerId!==e.pointerId)return;for(const [k,f] of L)g.removeEventListener(k,f);li.classList.remove('held');if(!ul.isConnected)return;const l=ids();
    /* the browser took the finger back: the order stays as it was */
    if(m.type==='pointercancel'){o.shown.forEach(x=>ul.append(ul.querySelector(`li[data-id="${x}"]`)));return}
    if(l.join()!==o.shown.join())o.save(l,'',place(l,id))};
  const L=[['pointermove',move],['pointerup',end],['pointercancel',end]];for(const [k,f] of L)g.addEventListener(k,f)}
window.MosditHomeTabs=Object.freeze({draw});
})();
