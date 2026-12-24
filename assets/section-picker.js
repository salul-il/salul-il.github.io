/* section-picker.js: choosing a report section for trial balance accounts. A dialog with one card per group;
   a card opens to its sections. The user can add categories of their own. A category always belongs to an
   existing section, so it only sorts accounts on screen: the amounts, and the score, go by the section. */
(function(){
"use strict";
/* o: {root, esc, title, sub, groups:[[name,[[key,label]…]]…], skip:[key,label]|null, cats:()=>[{id,name,k}],
       cur:{k,cat}, hint:key, add:(name,k)=>category, del:id=>void, plain:true for no categories}. Resolves to {k,cat} or null. */
function open(o){
  const {esc}=o,has=(g,k)=>g[1].some(f=>f[0]===k),NAME=40;
  let at=o.groups.findIndex(g=>has(g,o.cur.k||o.hint)),form=false,del='';
  const d=document.createElement('dialog');d.className='pick';d.setAttribute('aria-labelledby','pkh');
  const item=(k,cat,text)=>{const on=k===o.cur.k&&(cat||'')===(o.cur.cat||'');return `<button type="button" class="pk-i${cat?' pk-c':''}" data-k="${esc(k)}" data-cat="${esc(cat||'')}"${on?' aria-current="true"':''}>${esc(text)}</button>`};
  const card=(g,i)=>{const op=i===at,cs=o.cats();
    return `<section class="pk-card${op?' on':''}"><button type="button" class="pk-h" data-g="${i}" aria-expanded="${op}"><b>${esc(g[0])}</b><small>${op?'':esc([...new Set(g[1].map(f=>f[1].split(/[:(]/)[0].trim()))].slice(0,3).join(', '))+(g[1].length>3?'…':'')}</small></button>`
      +(op?`<div class="pk-l">${g[1].map(f=>item(f[0],'',f[1])+cs.filter(c=>c.k===f[0]).map(c=>`<div class="pk-r">${item(c.k,c.id,c.name)}<button type="button" class="pk-x" data-cdel="${esc(c.id)}" aria-label="מחיקת הקטגוריה ${esc(c.name)}">${del===c.id?'למחוק?':'×'}</button></div>`).join('')).join('')}
       ${form?`<form class="pk-f"><label class="f">שם הקטגוריה<input id="pkn" maxlength="${NAME}" autocomplete="off"></label><label class="f">לאיזה סעיף היא שייכת<select id="pks">${g[1].map(f=>`<option value="${esc(f[0])}"${f[0]===o.cur.k?' selected':''}>${esc(f[1])}</option>`).join('')}</select></label><p class="note" id="pke" role="status">הסכום נספר בסעיף שתבחרו, והציון לא משתנה בגלל הקטגוריה.</p><div class="row"><button class="btn" type="submit">הוספה ובחירה</button><button class="btn g" type="button" data-f="0">ביטול</button></div></form>`:o.plain?'':'<button type="button" class="btn g" data-f="1">+ הוספת קטגוריה</button>'}</div>`:'')+'</section>'};
  const draw=focus=>{d.innerHTML=`<div class="pk-t"><div><h2 id="pkh">${esc(o.title)}</h2><p class="note">${esc(o.sub||'')}</p></div><button type="button" class="pk-x" data-close aria-label="סגירה">×</button></div><div class="pk-g">${o.groups.map(card).join('')}${o.skip?`<section class="pk-card">${`<button type="button" class="pk-h" data-k="${esc(o.skip[0])}" data-cat=""${o.cur.k===o.skip[0]?' aria-current="true"':''}><b>${esc(o.skip[1])}</b><small>החשבון לא ייכנס לחישוב</small></button>`}</section>`:''}</div>
     ${at<0?'<p class="note">פתחו כרטיס כדי לראות את הסעיפים שלו'+(o.plain?'':' או להוסיף בו קטגוריה')+'.</p>':''}`;
    const e=focus&&d.querySelector(focus);if(e){e.focus({preventScroll:true});(e.closest('.pk-card')||e).scrollIntoView({block:'nearest'})}};
  return new Promise(done=>{let out=null;
    const end=v=>{out=v;d.close()};
    d.addEventListener('close',()=>{d.remove();done(out)});
    d.addEventListener('click',e=>{if(e.target===d)return end(null); // the backdrop
      const t=e.target.closest('button');if(!t)return;const s=t.dataset;
      if('close' in s)end(null);
      else if(s.g!=null){at=+s.g===at?-1:+s.g;form=false;del='';draw(`[data-g="${s.g}"]`)}
      else if(s.f!=null){form=s.f==='1';del='';draw(form?'#pkn':'[data-f]')}
      else if(s.cdel!=null){if(del===s.cdel){o.del(s.cdel);del='';draw('.pk-l button')}else{del=s.cdel;draw(`[data-cdel="${CSS.escape(del)}"]`)}}
      else if(s.k!=null)end({k:s.k,cat:s.cat})});
    d.addEventListener('submit',e=>{e.preventDefault();const n=d.querySelector('#pkn').value.trim().replace(/\s+/g,' '),k=d.querySelector('#pks').value;
      if(!n){d.querySelector('#pke').textContent='צריך שם לקטגוריה.';d.querySelector('#pkn').focus();return}
      end({k,cat:(o.cats().find(c=>c.k===k&&c.name===n)||o.add(n,k)).id})});
    o.root.append(d);draw();d.showModal();
    const f=d.querySelector('[aria-current]')||d.querySelector('.pk-card.on .pk-h')||d.querySelector('.pk-h');if(f){f.focus({preventScroll:true});f.scrollIntoView({block:'nearest'})}});
}
window.SectionPicker={open};
})();
