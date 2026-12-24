/* validate.js: check digits for Israeli identity numbers.
   ת"ז, ח"פ (company, usually 51…) and ע"ר (association, 58…) all use the same check:
   pad to 9 digits, multiply digits by 1,2,1,2…, add the digits of each product, the total must divide by 10.
   Any <input data-check="id|corp|amuta"> on the site is checked as you type and its form will not submit while it is wrong. */
(function(){
const digits=s=>String(s==null?'':s).replace(/[\s\-–\/]/g,'');
function luhnIL(s){s=digits(s);if(!/^\d{5,9}$/.test(s))return false;s=s.padStart(9,'0');if(/^0+$/.test(s))return false;
  let t=0;for(let i=0;i<9;i++){let p=+s[i]*(i%2+1);t+=p>9?p-9:p}return t%10===0}
const KINDS={
  id:{name:'מספר זהות',test:s=>luhnIL(s),hint:'עד 9 ספרות'},
  corp:{name:'מספר חברה (ח״פ)',test:s=>{s=digits(s);return /^\d{9}$/.test(s)&&luhnIL(s)},hint:'9 ספרות, בדרך כלל מתחיל ב-51'},
  amuta:{name:'מספר עמותה (ע״ר)',test:s=>{s=digits(s);return /^\d{9}$/.test(s)&&luhnIL(s)},hint:'9 ספרות, בדרך כלל מתחיל ב-58'}
};
function check(kind,v){const k=KINDS[kind];if(!k)return {ok:true};const s=digits(v);if(!s)return {ok:true,empty:true};
  if(/\D/.test(s))return {ok:false,msg:k.name+': רק ספרות'};
  if(!k.test(s))return {ok:false,msg:k.name+' לא תקין: ספרת הביקורת לא מתאימה ('+k.hint+')'};
  return {ok:true,value:kind==='id'?s.padStart(9,'0'):s}}
function mark(el){const r=check(el.dataset.check,el.value);el.setCustomValidity(r.ok?'':r.msg);el.classList.toggle('bad',!r.ok);if(r.ok)el.removeAttribute('aria-invalid');else el.setAttribute('aria-invalid','true');el.title=r.ok?'':r.msg;return r}
document.addEventListener('input',e=>{const el=e.target;if(el&&el.dataset&&el.dataset.check)mark(el)},true);
document.addEventListener('submit',e=>{const bad=[...e.target.querySelectorAll('[data-check]')].map(mark).find(r=>!r.ok);if(bad){e.preventDefault();e.stopImmediatePropagation();if(window.MosditAuth&&MosditAuth.toast)MosditAuth.toast(bad.msg)}},true);
window.MosditValidate={israeliId:luhnIL,check,KINDS,mark};
})();
