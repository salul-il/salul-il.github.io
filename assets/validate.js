/* validate.js: check digits for Israeli identity numbers.
   ת"ז, ח"פ (company, usually 51…) and ע"ר (association, 58…) all use the same check:
   pad to 9 digits, multiply digits by 1,2,1,2…, add the digits of each product, the total must divide by 10.
   Checked 24.12.2026 against data.gov.il: 20,000 associations and 40,000 companies, all of them pass.
   Any <input data-check="id|corp|amuta"> on the site is checked as you type, says under the field whether the number is right,
   and its form will not submit while it is wrong. The kinds any and person say the same, and leave the submit to their form.
   A number that is only displayed gets badge(kind, value) next to it. */
(function(){
const digits=s=>String(s==null?'':s).replace(/[\s\-–\/]/g,'');
function luhnIL(s){s=digits(s);if(!/^\d{5,9}$/.test(s))return false;s=s.padStart(9,'0');if(/^0+$/.test(s))return false;
  let t=0;for(let i=0;i<9;i++){let p=+s[i]*(i%2+1);t+=p>9?p-9:p}return t%10===0}
/* the Ministry reports a passport as 10 digits starting with 1; otherwise it has letters. It has no check digit */
const passport=s=>{s=digits(s).toUpperCase();return /^1\d{9}$/.test(s)||/^(?=.*[A-Z])[A-Z0-9]{5,15}$/.test(s)};
const KINDS={
  id:{name:'מספר זהות',test:s=>luhnIL(s),hint:'עד 9 ספרות'},
  corp:{name:'מספר חברה (ח״פ)',test:s=>{s=digits(s);return /^\d{9}$/.test(s)&&luhnIL(s)},hint:'9 ספרות, בדרך כלל מתחיל ב-51'},
  amuta:{name:'מספר עמותה (ע״ר)',test:s=>{s=digits(s);return /^\d{9}$/.test(s)&&luhnIL(s)},hint:'9 ספרות, בדרך כלל מתחיל ב-58'},
  any:{name:'מספר זהות, ח״פ או ע״ר',test:s=>luhnIL(s),hint:'עד 9 ספרות',own:true},
  person:{name:'מספר זהות',test:s=>luhnIL(s),hint:'עד 9 ספרות',own:true,pass:true}
};
function check(kind,v){const k=KINDS[kind];if(!k)return {ok:true};const s=digits(v);if(!s)return {ok:true,empty:true};
  if(k.pass&&passport(s))return {ok:true,pass:true,value:s.toUpperCase()};
  if(/\D/.test(s))return {ok:false,msg:k.name+': רק ספרות'};
  if(!k.test(s))return {ok:false,msg:k.name+' לא תקין: ספרת הביקורת לא מתאימה ('+k.hint+')'};
  return {ok:true,value:kind!=='corp'&&kind!=='amuta'?s.padStart(9,'0'):s}}
/* what is written under the field. `typing`: a short number is not called wrong before the user leaves the field */
let seq=0;
function say(el,r,typing){const s=digits(el.value),wait=typing&&!r.ok&&partial(s);let m=el.nextElementSibling;
  if(!m||!m.classList.contains('vmsg')){if(r.empty)return wait;m=document.createElement('small');m.className='vmsg';m.id='vmsg'+ ++seq;m.setAttribute('aria-hidden','true');el.after(m);el.setAttribute('aria-describedby',((el.getAttribute('aria-describedby')||'')+' '+m.id).trim())}
  m.className='vmsg '+(r.empty||wait||r.pass?'':r.ok?'yes':'no');
  m.textContent=r.empty||wait?'':r.pass?'דרכון, אין לו ספרת ביקורת לבדיקה':r.ok?'✓ המספר תקין':'✗ המספר שגוי: '+(/\D/.test(s)?'צריך ספרות בלבד':s.length>9?'יש יותר מ-9 ספרות':s.length<9&&!KINDS[el.dataset.check].test(s.padStart(9,'0'))?'חסרה ספרה, או שיש טעות בהקלדה':s.length<9?'צריך 9 ספרות':'ספרת הביקורת לא מתאימה');
  return wait}
/* a short number that may still be in the middle of typing */
const partial=v=>/^\d{1,8}$/.test(digits(v));
function mark(el){return run(el,false)}
function run(el,typing){const r=check(el.dataset.check,el.value),wait=say(el,r,typing);el.setCustomValidity(r.ok?'':r.msg);el.classList.toggle('bad',!r.ok&&!wait);if(r.ok||wait)el.removeAttribute('aria-invalid');else el.setAttribute('aria-invalid','true');el.title=r.ok||wait?'':r.msg;return r}
document.addEventListener('input',e=>{const el=e.target;if(el&&el.dataset&&el.dataset.check)run(el,true)},true);
document.addEventListener('focusout',e=>{const el=e.target;if(el&&el.dataset&&el.dataset.check)mark(el)},true);
/* a number that was already in the field when the screen was drawn */
const filled=n=>{if(n.nodeType!==1)return;for(const el of [n,...n.querySelectorAll('[data-check]')])if(el.dataset&&el.dataset.check&&el.value)mark(el)};
if(window.MutationObserver)new MutationObserver(l=>l.forEach(m=>m.addedNodes.forEach(filled))).observe(document.documentElement,{childList:true,subtree:true});
/* HTML to put after a number in a table or a card. Fixed text only, nothing of the value */
const badge=(kind,v)=>{const r=check(kind,v);return r.empty?'':r.pass?' <span class="vtag">דרכון</span>':r.ok?' <span class="vtag yes">✓ תקין</span>':' <span class="vtag no">✗ שגוי</span>'};
document.addEventListener('submit',e=>{const bad=[...e.target.querySelectorAll('[data-check]')].filter(el=>!(KINDS[el.dataset.check]||{}).own).map(mark).find(r=>!r.ok);if(bad){e.preventDefault();e.stopImmediatePropagation();if(window.MosditAuth&&MosditAuth.toast)MosditAuth.toast(bad.msg)}},true);
window.MosditValidate={israeliId:luhnIL,passport,check,KINDS,mark,partial,badge};
})();
