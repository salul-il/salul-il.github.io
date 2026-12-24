/* fill.js: runs inside the ministry page, only after a click in the popup.
   One self-contained function (chrome.scripting serializes it). It fills fields and never clicks, submits or reads
   back what is on the page. mode: 'auto' finds the fields, 'id'/'mobile' fills the field the user clicked in.
   Returns {id,mobile,prefix}: 'ok' | 'none' | 'many' | 'nofit'. */
window.mosditFill=function(person,mode,hosts){
  const h=location.hostname;
  if(location.protocol!=='https:'||!hosts.some(d=>h===d||h.endsWith('.'+d)))return null;
  const IS={id:/תעודת\s*(ה)?זהות|מספר\s*(ה)?זהות|ת["״']{0,2}ז(?![א-ת])|teudat|zehut|id_?num/i,mobile:/נייד|mobile|cell|phone/i};
  const NOT=/סיסמ|קוד\s*(ה)?(אימות|משתמש)|password|otp|captcha|תאריך/i;
  const seen=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.opacity!=='0'};
  const usable=el=>el.matches('input')&&['text','tel','number',''].includes((el.getAttribute('type')||'').toLowerCase())&&!el.disabled&&!el.readOnly&&seen(el);
  const inputs=[...document.querySelectorAll('input')].filter(usable);
  const others=[...document.querySelectorAll('input:not([type=hidden]),textarea')].filter(seen);
  const texts=el=>{ // strongest hint first
    const by=(el.getAttribute('aria-labelledby')||'').split(/\s+/).filter(Boolean).map(i=>document.getElementById(i)).filter(Boolean);
    const list=[[...(el.labels||[]),...by].map(x=>x.textContent).join(' '),el.getAttribute('aria-label'),el.placeholder,el.title];
    for(let p=el.parentElement,i=0;p&&i<4;p=p.parentElement,i++){ // nearby text, as long as it belongs to this field only
      if(others.some(o=>o!==el&&p.contains(o)))break;
      const c=p.cloneNode(true);c.querySelectorAll('select,script,style,button').forEach(x=>x.remove());list.push(c.textContent)}
    list.push(el.name+' '+el.id);
    return list.map(t=>(t||'').replace(/\s+/g,' ').trim()).filter(Boolean)};
  const kind=el=>{for(const t of texts(el)){if(NOT.test(t))return null;const a=IS.id.test(t),b=IS.mobile.test(t);if(a!==b)return a?'id':'mobile';if(a&&b)return null}return null};
  const put=(el,v)=>{
    if(el.maxLength>0&&v.length>el.maxLength)return 'nofit';
    const proto=el.matches('select')?HTMLSelectElement:HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype,'value').set.call(el,v);
    for(const n of ['input','change'])el.dispatchEvent(new Event(n,{bubbles:true}));
    el.dispatchEvent(new FocusEvent('blur'));
    return el.value===v?'ok':'nofit'};
  const prefixOf=el=>{ // a list of 05x prefixes beside the number
    for(let p=el.parentElement,i=0;p&&i<4;p=p.parentElement,i++){
      const s=[...p.querySelectorAll('select')].filter(x=>!x.disabled&&seen(x)&&[...x.options].some(o=>/^05\d$/.test(o.text.trim())));
      if(s.length===1)return s[0];if(s.length)return null}
    return null};
  const res={id:'none',mobile:'none',prefix:null};
  const fillId=el=>{res.id=put(el,person.id)};
  const fillMobile=el=>{
    const s=prefixOf(el),pre=person.mobile.slice(0,3),rest=person.mobile.slice(3);
    if(s){const o=[...s.options].find(x=>x.text.trim()===pre);res.prefix=o?put(s,o.value):'nofit';res.mobile=put(el,rest)}
    else if(el.maxLength===7){res.prefix='none';res.mobile=put(el,rest)}
    else res.mobile=put(el,person.mobile)};
  if(mode!=='auto'){
    const el=document.activeElement;
    if(!el||!usable(el))return res;
    mode==='id'?fillId(el):fillMobile(el);return res}
  for(const k of ['id','mobile']){
    const hit=inputs.filter(el=>kind(el)===k);
    if(hit.length>1)res[k]='many';else if(hit.length)k==='id'?fillId(hit[0]):fillMobile(hit[0])}
  return res};
