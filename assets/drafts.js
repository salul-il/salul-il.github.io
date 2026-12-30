/* drafts.js: what was typed and not saved yet (M-220).
   Two kinds of screens:
   1. A calculator, or a form that asked for it with track(): what is typed waits there. It comes back when the user returns to
      the screen, and after the page is refreshed, until it is saved, cleared, or the user signs out.
   2. Any other form: nothing is kept, and the user is asked before a change of screen, of institution, or of a part of the
      same screen (a tab, or another button of the bar that is above the form) removes it.
   Closing the page warns in both cases, except for the few quick calculators in QUICK.

   Where it is kept: in this page's memory, and for a refresh in sessionStorage, which belongs to one tab and goes away with it.
   Never on the server and never in LocalFiles, so it is not in the backup. Never kept at all: passwords, one-time codes, files,
   and every field that is checked as an identity or bank number (data-check) or marked data-private. A key that starts with
   "__", and any text with a long number that may be an identity or an account number, stay in memory and are not written.
   The strength form and the audit screen are left out (SKIP): they have their own solution. */
(function(){
"use strict";
const KEY='mosdit-typed',SKIP=['strength','audit'],QUICK=k=>['vat','loan','dates'].includes(k)||k.startsWith('t-'),MAX=400000;
const PRIVATE='[type=password],[type=file],[type=search],[autocomplete=one-time-code],[data-check],[data-private]';
const LONG=/(?:\d[ -]?){9,}|\bIL\d{2}/i;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let D={},uid=null,app=null,cur=null,at='',filling=false,pass=false,touched=new Set(),sent=new WeakSet();
const main=()=>document.querySelector('#main'),copy=o=>JSON.parse(JSON.stringify(o));

/* ---------- keeping ---------- */
const safe=v=>typeof v==='string'?LONG.test(v)?'':v:Array.isArray(v)?v.map(safe):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([k])=>!k.startsWith('__')).map(([k,x])=>[k,safe(x)])):v;
/* the sample institution keeps nothing, and what the user typed on a real screen of the same tab waits there meanwhile */
const none=()=>window.MosditDemo&&MosditDemo.on;
function write(){if(!none())try{const j=uid&&Object.keys(D).length?JSON.stringify({uid,d:Object.fromEntries(Object.entries(D).map(([k,x])=>[k,{...x,o:safe(x.o)}]))}):'';
  if(j&&j.length<MAX)sessionStorage.setItem(KEY,j);else sessionStorage.removeItem(KEY)}catch(e){}}
/* the fields under root, without the private ones */
function fields(root){const o=app.formState(root);root.querySelectorAll(PRIVATE).forEach(e=>{delete o[app.fieldKey(e)]});return o}
function snap(t){if(t!==cur||!t.on||!t.root.isConnected)return;let o;try{o=t.read()}catch(e){return}
  if(JSON.stringify(o)===t.base){if(D[t.key]){delete D[t.key];write()}return}
  D[t.key]={o:copy(o),where:MosditScope.label(MosditScope.tag())};write()}
/* root: what is watched. read(): the values, as they are passed to saveCalc. put(values): fills them. again(): opens the screen
   again, empty. opened: a saved calculation was just opened here. lose(): true when there is something here that is not kept. */
function track(root,key,{read=()=>fields(root),put,again,opened,lose,head=root}){
  if(SKIP.includes(at))return;
  const t={root,key,read,lose,on:false,base:JSON.stringify(read())},old=D[key];cur=t;
  if(root.matches('form'))root.dataset.kept='1';
  ['input','change','click'].forEach(ev=>root.addEventListener(ev,e=>{if(filling)return;if(ev!=='click'&&!e.target.matches(PRIVATE))t.on=true;if(t.on)setTimeout(snap,0,t)}));
  const note=(html,btn,ask,act)=>{const p=document.createElement('p');p.className='unote';p.dataset.draft='1';p.setAttribute('role','status');
    p.innerHTML=`${html} <button class="link" type="button"${ask?` data-ask="${ask}" data-asky="ניקוי" data-askq="לנקות את מה שהוקלד?"`:''}>${btn}</button>`;p.querySelector('button').onclick=e=>{e.stopPropagation();act()};
    const h=head.matches('form')?head.querySelector('h2'):main().querySelector('.lead')||main().querySelector('h1');if(h)h.after(p);else head.prepend(p)};
  if(!old)return;
  if(opened)return note('<b>לפני הפתיחה היו כאן נתונים שלא נשמרו.</b>','חזרה אליהם','',()=>{D[key]=old;t.on=false;write();again()});
  let more;filling=true;try{more=put(copy(old.o))}finally{filling=false}t.on=true;
  const w=old.where!==MosditScope.label(MosditScope.tag())&&old.where;
  note(`<b>מה שהוקלד כאן קודם נשאר, ועוד לא נשמר.</b>${w?` הוא הוקלד כשנבחר: ${esc(w)}.`:''}${typeof more==='string'?' '+esc(more):''} הוא נמחק ביציאה מהמערכת או בסגירת הדף.`,'התחלה מחדש','מה שהוקלד',()=>{t.on=false;delete D[key];write();again()})}
/* Saving takes a moment, and typing may go on: mark() before it, saved() after it. What was typed in between stays. */
const mark=key=>cur&&cur.key===key?JSON.stringify(cur.read()):null;
function saved(key,m=mark(key)){if(cur&&cur.key===key){if(m)cur.base=m;main().querySelectorAll('[data-draft]').forEach(p=>p.remove());if(cur.root.matches('form'))cur.on=false}
  delete D[key];write();if(cur&&cur.key===key)snap(cur)}

/* ---------- asking ---------- */
/* A field of a form that is not kept, and that the user changed. A form that was just sent is not waiting for anything,
   until the user does something else on the screen. */
const boxOf=e=>e.closest('form,[data-typed]');
const changed=e=>e.type==='checkbox'||e.type==='radio'?e.checked!==e.defaultChecked:e.tagName==='SELECT'?e.selectedIndex!==Math.max(0,[...e.options].findIndex(o=>o.defaultSelected)):e.value.trim()!==e.defaultValue.trim();
document.addEventListener('input',e=>typed(e),true);document.addEventListener('change',e=>typed(e),true);
function typed(e){const x=e.target,b=!filling&&x.closest&&x.closest('#main')&&!x.matches('[type=password],[type=file],[type=search],[autocomplete=one-time-code]')&&boxOf(x);if(b){touched.add(x);sent.delete(b)}}
document.addEventListener('submit',e=>{sent.add(e.target)});
/* isTrusted: a download is started by a click that the page makes itself, and it is not the user doing something else */
document.addEventListener('click',e=>{if(e.isTrusted&&!e.target.closest('dialog')&&!e.target.closest('[type=submit]'))touched.forEach(x=>{const b=boxOf(x);if(b)sent.delete(b)})},true);
function waiting(){const l=[];
  for(const x of touched){const b=x.isConnected&&boxOf(x);if(!b){touched.delete(x);continue}if(!b.dataset.kept&&!('free' in b.dataset)&&!sent.has(b)&&changed(x)&&!l.includes(b))l.push(b)}
  return l}
const risk=()=>!SKIP.includes(at)&&(waiting().length>0||!!(cur&&cur.root.isConnected&&cur.lose&&cur.lose()));
let asking=null;
function ask(go,stay,part){if(asking){asking.go=go;return}
  const d=document.createElement('dialog'),a=asking={go};d.className='sure';d.setAttribute('aria-labelledby','lv-t');d.setAttribute('aria-describedby','lv-d');
  d.innerHTML=`<h2 id="lv-t">יש כאן הקלדה שלא נשמרה</h2><p id="lv-d">אם עוברים עכשיו, מה שהוקלד ${part?'בחלק הזה של המסך':'במסך הזה'} יימחק.</p><div class="row"><button class="btn" type="button">להישאר כאן</button><button class="btn danger" type="button">לעבור בלי לשמור</button></div>`;
  const [no,yes]=d.querySelectorAll('button');
  /* the browser tells that a dialog was closed only a moment later, and a link pressed in that moment must be asked about again */
  let over=false;const end=left=>{if(over)return;over=true;if(asking===a)asking=null;d.close();d.remove();if(left){if(!part){touched.clear();if(cur)cur.lose=null}a.go()}else if(stay)stay()};
  no.onclick=()=>end(false);yes.onclick=()=>end(true);d.oncancel=e=>{e.preventDefault();end(false)};d.onclose=()=>end(false);
  main().appendChild(d);d.showModal();no.focus()}
/* true: the user was asked, and go() runs only if they agree */
const guard=(go,stay)=>risk()&&(ask(go,stay),true);
/* Another part of the same screen. What a calculator keeps by itself (lose) is still there, so only forms count, and not a
   form that the bar itself is part of. data-stays: a form that the bar does not remove. */
let moving=null;
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('#main .seg button');if(!b||b===moving||SKIP.includes(at))return;
  if(!waiting().some(f=>!f.contains(b)&&!('stays' in f.dataset)))return;
  e.preventDefault();e.stopImmediatePropagation();if(b.getAttribute('aria-pressed')==='true')return;   // the open part again: nothing to do
  ask(()=>{if(!b.isConnected)return;moving=b;try{b.click()}finally{moving=null}},()=>{if(b.isConnected)b.focus()},true)},true);
/* the address already changed (a link, or the back button): it is put back until the user agrees */
function hold(){if(pass){pass=false;return false}if(!risk())return false;
  const to=location.hash;history.replaceState(history.state,'','#'+at);ask(()=>{pass=true;if(location.hash===to){pass=false;app.route()}else location.hash=to});return true}
/* before another screen is drawn */
function leave(next){if(cur){snap(cur);const x=D[cur.key];if(x&&next!==at&&!x.told){x.told=true;write();app.toast('מה שהוקלד מחכה במסך הקודם. הוא עוד לא נשמר.')}}
  cur=null;at=next;touched.clear();sent=new WeakSet()}
addEventListener('beforeunload',e=>{if(cur)snap(cur);if(risk()||Object.keys(D).some(k=>!QUICK(k)))e.preventDefault()});

window.MosditDrafts=Object.freeze({
  /* a: what app.js lends: formState, fieldKey, route, toast */
  init(a){app=a},
  /* what a refresh left, only for the user who typed it */
  start(u){if(u&&u===uid&&Object.keys(D).length)return write();D={};uid=u;if(!none())try{const x=JSON.parse(sessionStorage.getItem(KEY)||'null');if(x&&u&&x.uid===u&&x.d&&typeof x.d==='object')D=x.d;else sessionStorage.removeItem(KEY)}catch(e){}},
  /* stay: the system locked itself. What was typed stays in memory only, for the same user */
  reset(stay){if(stay&&cur)snap(cur);if(!stay){D={};uid=null}cur=null;asking=null;pass=false;touched.clear();try{sessionStorage.removeItem(KEY)}catch(e){}}, // also in the sample: signing out leaves nothing in the tab
  any:()=>Object.keys(D).length>0,
  track,fields,mark,saved,guard,hold,leave
});
})();
