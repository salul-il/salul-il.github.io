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
const filled=n=>{if(n.nodeType!==1)return;for(const el of [n,...n.querySelectorAll('[data-check]')])if(el.dataset&&el.dataset.check&&el.value)mark(el);
  for(const el of [n,...n.querySelectorAll('input[value*=","]')])if(el.tagName==='INPUT')drawn(el)};
if(window.MutationObserver)new MutationObserver(l=>l.forEach(m=>m.addedNodes.forEach(filled))).observe(document.documentElement,{childList:true,subtree:true});
/* HTML to put after a number in a table or a card. Fixed text only, nothing of the value */
const badge=(kind,v)=>{const r=check(kind,v);return r.empty?'':r.pass?' <span class="vtag">דרכון</span>':r.ok?' <span class="vtag yes">✓ תקין</span>':' <span class="vtag no">✗ שגוי</span>'};
document.addEventListener('submit',e=>{const bad=[...e.target.querySelectorAll('[data-check]')].filter(el=>!(KINDS[el.dataset.check]||{}).own).map(mark).find(r=>!r.ok);if(bad){e.preventDefault();e.stopImmediatePropagation();if(window.MosditAuth&&MosditAuth.toast)MosditAuth.toast(bad.msg)}},true);
/* ---------- agorot are typed with a point ---------- */
/* 1234,50 is neither changed nor read as 123,450: the field says how to write it, the screen counts it as no number (typed in exports.js), and a form
   that holds it is not sent. 1,234 and 1,234.50 are read as always. Fields: inputmode=decimal and type=number. A browser drops the comma of a number field
   without a word, so from the first comma until the person leaves it, it is a text field */
const decimal=el=>!!el&&el.tagName==='INPUT'&&!el.dataset.check&&(el.type==='number'||el.inputMode==='decimal'||!!el.dataset.num);
const PART=/^\s*₪?\s*-?[1-9]\d{0,2}(,\d{3})*,\d{0,2}$/;   // may still become 1,234
const fire=(el,t)=>el.dispatchEvent(new Event(t,{bubbles:true}));
function point(el,typing){const bad=MosditExport.comma(el.value)&&!(typing&&PART.test(el.value)),m=el.nextElementSibling,old=m&&m.dataset.point?m:null;
  if(!bad){if(old){old.remove();el.setCustomValidity('');el.classList.remove('bad');el.removeAttribute('aria-invalid')}return true}
  const n=/^\D*(\d+),(\d+)\D*$/.exec(el.value),msg=`לא נקלט. אגורות מקלידים עם נקודה: ${n&&n[0].length<16?n[1]+'.'+n[2]:'1234.50'}`,s=old||document.createElement('small');
  if(!old){s.className='vmsg no';s.dataset.point='1';s.setAttribute('role','alert');el.after(s);el.classList.add('bad');el.setAttribute('aria-invalid','true')}
  if(s.textContent!==msg)s.textContent=msg;el.setCustomValidity(msg);return false}
const toText=(el,v)=>{el.type='text';el.dataset.num=el.inputMode||'-';el.inputMode='decimal';el.value=v};
/* 1,234 goes back to a number field as 1234 */
const back=el=>{if(!el.dataset.num||MosditExport.comma(el.value))return;const v=el.value.replace(/[,\s₪]/g,'');if(el.dataset.num==='-')el.removeAttribute('inputmode');delete el.dataset.num;el.type='number';el.value=v;fire(el,'input')};
/* the comma enters a number field by a key, by pasting, or by a phone keyboard that does not name its keys (Safari then says only that something was refused) */
const put=(e,t)=>{const el=e.target,v=el.value,all=t.length>1||v&&String(getSelection())===v;e.preventDefault();   // what is pasted is a whole number
  toText(el,(all?'':v)+t.trim());el.setSelectionRange(el.value.length,el.value.length);fire(el,'input')};
const isNum=el=>decimal(el)&&el.type==='number'&&!el.readOnly;let key='';
document.addEventListener('keydown',e=>{key=e.key;if(key===','&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&isNum(e.target))put(e,key)},true);
document.addEventListener('paste',e=>{const t=e.clipboardData&&e.clipboardData.getData('text/plain')||'';if(t.includes(',')&&isNum(e.target))put(e,t)},true);
document.addEventListener('beforeinput',e=>{const t=e.data===''&&e.inputType==='insertText'&&(!key||key==='Unidentified')?',':e.data||'';if(t.includes(',')&&e.cancelable&&isNum(e.target))put(e,t)},true);
document.addEventListener('input',e=>{const el=e.target;if(!decimal(el))return;
  if(el.type==='number'&&String(e.data||'').includes(','))toText(el,el.value+',');   // a phone keyboard that cannot be stopped
  point(el,true)},true);
/* a screen that draws itself again on a change waits for the correction, or the message would be gone with the field */
for(const t of ['change','focusout'])document.addEventListener(t,e=>{const el=e.target;if(decimal(el))point(el)?back(el):t==='change'&&e.stopImmediatePropagation()},true);
document.addEventListener('submit',e=>{const bad=[...e.target.querySelectorAll('input')].filter(decimal).filter(el=>!point(el)||back(el))[0];
  if(bad){e.preventDefault();e.stopImmediatePropagation();bad.focus()}},true);
/* a field that was drawn again with what was typed */
const drawn=el=>{const v=el.getAttribute('value');if(!v||!v.includes(',')||!decimal(el))return;if(el.type==='number')toText(el,v);point(el)};
window.MosditValidate={israeliId:luhnIL,passport,check,KINDS,mark,partial,badge};
})();
