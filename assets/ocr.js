/* ocr.js: reads scanned pages (pictures of text) in the browser only. Nothing is sent anywhere.
   Uses Tesseract (assets/vendor), loaded only when a scanned page is met.
   Each page is read twice: the Hebrew model for words, the English model for numbers. The Hebrew model misreads
   digits, so a number is never taken from it. The result can still hold mistakes: callers must ask the user to check it. */
(function(){
"use strict";
const DIR='assets/vendor/tesseract-7.0.0/',url=f=>new URL(DIR+f,document.baseURI).href;
let lib=null;
const load=()=>lib||(lib=new Promise((ok,no)=>{const s=document.createElement('script');s.src=url('tesseract.min.js');
  s.onload=()=>ok(window.Tesseract);s.onerror=()=>{lib=null;s.remove();no(new Error('ocr'))};document.head.appendChild(s)}));
/* thousands and decimal marks are easily confused: 1.780,883.31 is 1,780,883.31 */
const fix=s=>{const m=/^(\(?-?)(\d{1,3}(?:[.,]\d{3})*)([.,]\d\d)?(-?\)?)$/.exec(s);return m&&(m[3]||/[.,]/.test(m[2]))?m[1]+m[2].replace(/\./g,',')+(m[3]?'.'+m[3].slice(1):'')+m[4]:s};
const AMOUNT=/^\(?-?\d{1,3}(,\d{3})*\.\d\d-?\)?$/,HEB=/[א-ת]/;
const words=d=>(d.blocks||[]).flatMap(b=>b.paragraphs).flatMap(p=>p.lines).flatMap(l=>l.words);

/* one reader for a whole file: page(canvas, angle) gives items {s,x0,x1,y,h,conf} in pixels, y from the top */
async function open(){
  const T=await load(),mk=async l=>{const w=await T.createWorker(l,1,{workerPath:url('worker.min.js'),workerBlobURL:false,corePath:url('tesseract-core-simd-lstm.wasm.js'),langPath:url('').replace(/\/$/,''),cacheMethod:'none'});
    await w.setParameters({tessedit_pageseg_mode:'6'});return w};
  const made=await Promise.allSettled([mk('heb'),mk('eng')]),W=made.filter(x=>x.value).map(x=>x.value),close=()=>Promise.all(W.map(w=>w.terminate()));
  if(W.length<2){await close();throw new Error('ocr')}
  const run=c=>Promise.all(W.map((w,i)=>w.recognize(c,i?{}:{rotateAuto:true},{text:false,blocks:true}).then(r=>r.data)));
  const turn=(c,a)=>{const o=document.createElement('canvas');o.width=c.width;o.height=c.height;const x=o.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,o.width,o.height);
    x.translate(o.width/2,o.height/2);x.rotate(a);x.drawImage(c,-c.width/2,-c.height/2);return o};
  async function page(c){
    let [h,e]=await run(c);const a=h.rotateRadians||0;
    if(Math.abs(a)>.003&&Math.abs(a)<.2)[h,e]=await run(turn(c,a));
    const hw=words(h),out=[],hit=(p,q)=>{const x=Math.min(p.x1,q.x1)-Math.max(p.x0,q.x0),y=Math.min(p.y1,q.y1)-Math.max(p.y0,q.y0);return x>Math.min(p.x1-p.x0,q.x1-q.x0)*.5&&y>Math.min(p.y1-p.y0,q.y1-q.y0)*.4};
    const put=(s,b,conf)=>out.push({s,x0:b.x0,x1:b.x1,y:b.y1,h:b.y1-b.y0,conf});
    const nums=[];
    words(e).forEach(w=>{let s=w.text.trim().replace(/[—–]/g,'-'),b=w.bbox;if(!/\d/.test(s))return;
      if(/^IL\d{2,}$/i.test(s))return put(s.toUpperCase(),b,w.confidence); // the start of an IBAN
      if(!/^[\d.,()\-\/:%*]+$/.test(s)){ /* a number stuck to letters that are really Hebrew */
        const m=/[\d][\d.,\/\-]{2,}\d/.exec(s);if(!m)return;const cw=(b.x1-b.x0)/s.length;b={x0:b.x0+m.index*cw,x1:b.x0+(m.index+m[0].length)*cw,y0:b.y0,y1:b.y1};s=m[0]}
      s=fix(s);const over=hw.filter(x=>hit(x.bbox,b)&&(x.text.match(/[א-ת]/g)||[]).length>1);
      if(!AMOUNT.test(s)&&over.length&&!over.some(x=>/\d/.test(x.text)))return;
      nums.push({b,amount:AMOUNT.test(s)});put(s.replace(/:$/,''),b,w.confidence)});
    hw.forEach(w=>{const s=w.text.replace(/[\d₪|_=]+/g,'').replace(/^[.,\-:]+$/,'').trim();
      if(HEB.test(s)&&w.confidence>=25&&!nums.some(n=>n.amount&&hit(n.b,w.bbox)))put(s,w.bbox,w.confidence)});
    return out}
  return{page,close};
}
window.MosditOcr={open};
})();
