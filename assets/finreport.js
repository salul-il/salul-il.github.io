/* finreport.js: finds in an audited financial report (PDF, also scanned) the amounts that a trial balance often lacks.
   Runs in the browser only. It only proposes: the user decides which amounts enter the form. No scoring rules here. */
(function(){
"use strict";
const flat=s=>String(s??'').replace(/["'״׳”“’‘`]/g,'').replace(/[\u200e\u200f\u202a-\u202e]/g,'').replace(/\s+/g,' ').trim();
/* an amount, a dash (zero) or null. Brackets mean minus; PDF text may hold them reversed */
const val=s=>{const t=s.replace(/[\s₪]/g,'');if(/^[-–—]$/.test(t))return 0;const m=/^([()]?)(-?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(-?)([()]?)$/.exec(t);
  return m?(m[1]||m[5]||m[2]||m[4]?-1:1)*Number(m[3].replace(/,/g,'')):null};
const join=its=>its.reduce((a,i,n)=>a+(n&&its[n-1].x0-i.x1>i.h*.15?' ':'')+i.s,'');
/* joins pieces of one number, such as "(" "1,200" ")" */
const tokens=items=>{const o=[];items.forEach(i=>{const l=o[o.length-1];if(l&&l.x0-i.x1<i.h*.25&&/^[()\d,.\-]+$/.test(l.s)&&/^[()\d,.\-]+$/.test(i.s)&&(/^[()]$/.test(l.s)||/^[()]$/.test(i.s))){l.s=i.s+l.s;l.x0=i.x0}else o.push({...i})});return o};

/* where in the report a line is */
const PART=[['notes',/^בי?אורים לדוח/],['changes',/^דו(ח|חות) על השינויים/],['activity',/^דו(ח|חות) על הפעילו/],['balance',/^(מאזן($| ליום)|דו(ח|חות) על המצב הכספי)/],['other',/^(דוח רוא|תוכן הע|דוח התאמה|הצהרת)/]];
const NOTE=[['ga',/הנהלה וכלליות/],['act',/עלות הפעילו/],['inc',/מחזור הפעילו|הכנסות/]];
const GROUP=[['long',/התחייבויות לזמן ארוך/],['short',/התחייבויות שוטפות/],['current',/רכוש שוטף|נכסים שוטפים/],['net',/נכסים נטו/]];
function field(part,ctx,name,v){
  const TB=window.TrialBalance,cl=(sec,net)=>{const r=TB.classify({name,sec,net});return r.k==='skip'?'':r.k};
  if(part==='balance'){
    if(/^רכוש קבוע/.test(name))return 'fixed';
    if(ctx==='net')return /הגבלה/.test(name)&&!/(שלא|לא) קיימת|ללא/.test(name)?'restricted':'';
    if(ctx==='long')return 'longterm';
    if(ctx==='short')return /הלווא|אשראי|בנק/.test(name)?'bank':/ספק/.test(name)?'suppliers':/עובדים|שכר/.test(name)?'staffdue':'accrued';
    if(ctx==='current')return /^רכוש שוטף/.test(name)?'':cl('bal',1);
    return ''}
  if(part==='activity')return /(הוצאות|הכנסות).{0,14}מימון/.test(name)&&!/לפני/.test(name)?'finance':'';
  if(part==='changes')return /פחת/.test(name)?'dep2':'';
  if(part==='notes'){if(ctx==='act')return cl('act',Math.abs(v)||1);if(ctx==='ga')return /פחת/.test(name)?'ex_dep':cl('ga',1);if(ctx==='inc')return cl('inc',-1)}
  return ''}

function parse(lines){
  let page=0,part='',ctx='',cols=[];const found={},years=new Set();
  lines.forEach(l=>{
    if(l.page!==page){page=l.page;part='';ctx='';cols=[]}
    const its=tokens(l.items),text=flat(join(l.items)),nums=[],words=[];
    its.forEach(i=>{const v=val(i.s);if(v===null)words.push(i);else nums.push({...i,v})});
    const name=flat(join(words)).replace(/^[\s,.:\-]+|[\s,.:\-]+$/g,''),scan=l.items.some(i=>i.conf!=null);
    const title=text.replace(/^[^א-ת]+/,''),p=text.length<70&&PART.find(x=>x[1].test(title));if(p){part=p[0];ctx='';cols=[];return}
    const nt=/^בי?אור\s*[-–]?\s*\d{1,2}(?!\d)/.test(text)&&text.length<70;if(nt){const h=NOTE.find(x=>x[1].test(text));ctx=h?h[0]:'';cols=[];return}
    const ys=nums.filter(n=>n.v>=2000&&n.v<2100&&/^\d{4}$/.test(n.s.trim()));
    if(ys.length&&ys.length===nums.length&&(!name||/^(באור|ביאור)$/.test(name))){cols=ys.map(y=>({y:y.v,x:(y.x0+y.x1)/2,w:y.x1-y.x0}));return}
    if(part==='balance'){const g=GROUP.find(x=>x[1].test(name));if(g&&(!nums.length||g[0]!=='net'))ctx=g[0]}
    if(!cols.length||!nums.length||!name||/^(סהכ|סך)/.test(name))return;
    const reach=cols.length>1?Math.abs(cols[0].x-cols[1].x)/2:cols[0].w*2,vals={};
    nums.forEach(n=>{const x=(n.x0+n.x1)/2,c=cols.slice().sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];if(Math.abs(c.x-x)<reach)vals[c.y]=n.v});
    /* depreciation in the statement of changes: one line for each year, without a year of its own */
    const k=field(part,ctx,name,Object.values(vals)[0]||0);if(!k||k==='dep2')return;
    Object.keys(vals).forEach(y=>{years.add(+y);const v=k==='finance'||part!=='activity'&&k!=='finance'?vals[y]:Math.abs(vals[y]);if(!v)return;
      const f=(found[y]=found[y]||{})[k]=found[y][k]||{sum:0,src:[]};f.sum+=v;f.src.push({name:name.slice(0,60),page,v,scan})})});
  return{years:[...years].sort((a,b)=>b-a),found};
}
async function read(file,progress){
  const R=window.MosditReaders;if(file.size>R.MAX)throw R.fail('big','הקובץ גדול מדי.');
  const buf=await file.arrayBuffer();if(R.kind(buf)!=='pdf')throw R.fail('type','הדוח הכספי צריך להיות קובץ PDF.');
  let lines=await R.pdfLines(buf),r=parse(lines);
  if(!r.years.length&&lines.blank){lines=await R.pdfLines(buf,{scan:true,progress});r=parse(lines);r.scanned=true}
  if(!r.years.length)throw R.fail('layout','לא נמצאו בקובץ המאזן והבאורים של דוח כספי. אפשר להזין את הסכומים ידנית בטופס.');
  return r;
}
window.FinReport={read,parse};
})();
