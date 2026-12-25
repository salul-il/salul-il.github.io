/* Keyboard and screen reader help that every screen needs, in one place. The screens draw their parts again after almost
   every action, and three things get lost that way:
   1. The keyboard focus. When the control that had it is gone, it goes to the same control in the new drawing, or to its
      neighbour. A screen that moves the focus by itself is left alone.
   2. Messages. A role=status that is drawn again with its text inside is not read, and neither is a button that changes
      its own words ("press again"). Both go to #say, the line that is read aloud.
   3. Names. "Delete" twenty times in a list says nothing: the button gets the name of its line too.
   Nothing here changes what is seen. A new screen needs no call. */
(()=>{'use strict';
/* screens that are left as they are for now */
const OFF=['#strength'],main=()=>OFF.includes(location.hash)?null:document.getElementById('main'),say=t=>{const s=document.getElementById('say');if(s){s.textContent='';setTimeout(()=>{s.textContent=t},60)}};
const CAN='button:not([disabled]),a[href],input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex="0"]';
const shown=e=>e.getClientRects().length>0,words=e=>e.textContent.replace(/\s+/g,' ').trim();
const reach=m=>[...m.querySelectorAll(CAN)].filter(shown);

/* what a control is, without its place: the same kind may be drawn many times */
const data=e=>[...e.attributes].filter(a=>a.name.startsWith('data-')&&a.name!=='data-sure').map(a=>a.name).sort().join();
const vals=e=>[...e.attributes].filter(a=>a.name.startsWith('data-')&&!/^data-(sure|ask)/.test(a.name)).map(a=>a.name+a.value).sort().join();
const kind=e=>e.tagName+'|'+(data(e)||(e.matches('input,select,textarea')?e.type:words(e)));
let last=null,key='',touch=0,typed=0;
const mark=e=>{const m=main();if(!m||!m.contains(e)||e===m){last=null;return}
  last={e,m,id:e.id,kind:kind(e),vals:vals(e),name:e.getAttribute('aria-label')||'',n:[...m.querySelectorAll(e.tagName)].filter(x=>kind(x)===kind(e)).indexOf(e),at:reach(m).indexOf(e)}};
document.addEventListener('focusin',e=>{if(!e.target.closest('.ask'))mark(e.target)});
document.addEventListener('keydown',e=>{key=e.key==='Tab'?(e.shiftKey?'back':'on'):'';typed=Date.now()},true);
document.addEventListener('pointerdown',()=>{touch=Date.now()},true);
/* the focus was left on purpose, by a press on an empty place: there is nothing to give back */
document.addEventListener('focusout',e=>{const t=e.target;setTimeout(()=>{if(last&&last.e===t&&t.isConnected&&!t.hidden&&!t.disabled&&document.activeElement===document.body)last=null},0)});

function back(){
  const m=main(),w=last;if(!w||!m||w.m!==m||w.e.isConnected||document.activeElement!==document.body||document.querySelector('dialog[open]'))return;
  const field=/^(INPUT|TEXTAREA)$/.test(w.e.tagName);if(field&&touch>typed){last=null;return} // on a phone the keyboard would jump up again
  /* the screen shows that it is loading: the control comes back with the next drawing */
  if(!reach(m).length&&Date.now()-(w.from=w.from||Date.now())<3000){setTimeout(back,3100);return}
  const same=[...m.querySelectorAll(w.e.tagName)].filter(x=>shown(x)&&!x.disabled&&kind(x)===w.kind),all=reach(m);
  let to=w.id&&document.getElementById(w.id);if(to&&(!m.contains(to)||!shown(to)||to.disabled))to=null;
  to=to||(w.vals&&same.find(x=>vals(x)===w.vals&&(!w.name||x.getAttribute('aria-label')===w.name))||w.vals&&same.find(x=>vals(x)===w.vals))||same[Math.min(Math.max(w.n,0),same.length-1)]||null;
  if(to&&field&&key){const i=all.indexOf(to);to=all[i+(key==='on'?1:-1)]||to} // Tab was already on its way to the next field
  to=to||all[Math.max(0,Math.min(w.at,all.length)-1)]||m;
  to.focus({preventScroll:true});
  if(to!==m){const r=to.getBoundingClientRect();if(r.top<0||r.bottom>innerHeight)to.scrollIntoView({block:'nearest'})}
}

/* the line a control belongs to: what its delete button says is deleted, or the first words of the line */
const line=b=>{const r=b.closest('tr,li');if(!r){const h=b.closest('.panel,section'),t=h&&h.querySelector('h2,h3');return t?words(t).slice(0,60):''}const d=r.querySelector('[data-ask]');if(d)return d.dataset.ask;
  if(r.tagName==='TR'){const c=r.cells[0];return c&&!c.contains(b)?words(c).slice(0,60):''}
  const f=[...r.childNodes].find(n=>!n.contains(b)&&n.textContent.trim());return f?f.textContent.replace(/\s+/g,' ').trim().slice(0,60):''};
function names(m){const seen={},list=[...m.querySelectorAll('button:not([aria-label])')];
  for(const b of list){const t=words(b);if(t)seen[t]=(seen[t]||0)+1}
  for(const b of list){const t=words(b);if(!t||seen[t]<2||b.closest('.ask'))continue;const l=b.dataset.ask||line(b);if(l&&!t.includes(l)){b.setAttribute('aria-label',t+': '+l);b.dataset.named=t}}
  /* two payments of one pupil: the first cell, the date, tells them apart */
  const by={};for(const b of m.querySelectorAll('tr button[data-named]')){const k=b.getAttribute('aria-label');(by[k]=by[k]||[]).push(b)}
  for(const [k,l] of Object.entries(by))if(l.length>1)for(const b of l){const c=b.closest('tr').cells[0],t=c.contains(b)?'':words(c).slice(0,40);if(t&&!k.includes(t))b.setAttribute('aria-label',k+', '+t)}}

let heard=new Set(),of=null;
const status=m=>[...m.querySelectorAll('[role=status]')].filter(shown).map(words).filter(Boolean);
function look(list){
  const m=main();if(!m)return;
  /* a button that is closed while it works drops the focus. It gets it back when it opens */
  if(last&&!last.e.disabled&&document.activeElement===document.body&&list.some(r=>r.attributeName&&r.target===last.e))last.e.focus({preventScroll:true});
  list=list.filter(r=>!r.attributeName);if(!list.length)return;
  if(of!==m){of=m;heard=new Set(status(m));names(m);return}
  const on=document.activeElement,acted=Date.now()-Math.max(touch,typed)<4000;
  /* the button in hand changed its words. A name given here has to follow them */
  const b=on&&on.closest&&m.contains(on)&&on.closest('button');
  if(b&&acted&&list.some(r=>r.type==='childList'&&(b===r.target||b.contains(r.target)))&&words(b)){
    if(b.dataset.named&&b.dataset.named!==words(b)){b.removeAttribute('aria-label');delete b.dataset.named}
    if(!b.hasAttribute('aria-expanded')&&!b.hasAttribute('aria-pressed'))say(words(b))}
  names(m);
  const fresh=status(m).filter(t=>!heard.has(t));fresh.forEach(t=>heard.add(t));
  if(acted&&fresh.length&&list.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches('[role=status]')||n.querySelector('[role=status]')))))say(fresh.join('. ').slice(0,300));
  if(last&&!last.e.isConnected)setTimeout(back,0)}
new MutationObserver(look).observe(document.getElementById('app')||document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']});
window.MosditA11y={say};
})();
