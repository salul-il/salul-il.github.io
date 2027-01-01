/* audit-read.js: finds in the verbal report (the form of the registrar) the number of employees and the five highest paid, and in
   annex 6 the yearly cost of the five. It works on the lines of MosditReaders.pdfLines, of text or of a scan. Nothing is
   stored or sent here: audit.js keeps the result in the memory of the page and shows it for checking.
   What is not clear stays empty. Titles are looked for and not places, because every accountant lays the annex out differently. */
(function(){
"use strict";
const HEB=/[א-ת]/,norm=s=>String(s).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[״”“„]|''/g,'"').replace(/[׳’‘`]/g,"'").replace(/[–—־]/g,'-');
/* The registrar's file holds every letter apart, so words and cells are put together by the distance between the pieces */
function cells(l){const out=[];
  l.items.forEach(i=>{const s=norm(i.s).trim();if(!s)return;const c=out[out.length-1],gap=c?c.x0-i.x1:0;
    if(c&&gap<=i.h*.9){c.s+=(gap>i.h*.15?' ':'')+s;c.x0=Math.min(c.x0,i.x0)}else out.push({s,x0:i.x0,x1:i.x1})});
  return out}
/* in a scan the words of one line may stand a little above or under each other */
const level=lines=>{const out=[];lines.forEach(l=>{const p=out[out.length-1];
  if(p&&p.page===l.page&&l.items[0].conf!=null&&p.y-l.y<=4){p.items=p.items.concat(l.items).sort((a,b)=>b.x0-a.x0)}else out.push({...l})});return out};
const prepare=lines=>level(lines).map(l=>{const c=cells(l);return {c,t:c.map(x=>x.s).join(' ').replace(/[()|_]/g,' ').replace(/\s+/g,' ').trim(),y:l.y,page:l.page}}).filter(l=>l.t);
const NUM='(\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)(?![\\d.,]*\\d)';
const val=s=>Number(MosditExport.signed(s)),all=t=>[...t.matchAll(new RegExp('(?<![\\d.,/-])'+NUM+'(?![/-]?\\d)','g'))].map(m=>val(m[1]));
const after=(t,title)=>{const m=new RegExp(title+'[^\\dא-ת]{0,6}'+NUM).exec(t);return m?val(m[1]):null};
const name=s=>{const t=s.replace(/^[\s.,:\-]+|[\s.,:\-]+$/g,'');return /\d/.test(t)||!/[א-תA-Za-z]{2}/.test(t)||t.length>80?'':t};

/* ---------- the verbal report ---------- */
const COUNT=/מספר ?המועסקים ?בשכר/,LIST=/^רשימת חמשת מקבלי|^חמשת מקבלי ה?שכר/,END=/^נתונים כספיים|^מחזור הפעילות/;
/* the head and the foot of a page, which may stand in the middle of a person */
const PAGE=/^דו"?ח מילולי|^שם העמותה|^\d{1,2}\/\d{1,2}$|^\d{1,2}\/\d{1,2}\/\d{4}|^ט ?י ?ו ?ט ?ה$/;
const LABEL=/זיהוי|תפקיד|משרה|חודשי|ברוטו|תשלומים|התשלום|לתשלום|סכום|העסק/;
/* -> {year, n, rows:[{name, id, g: gross of the year}]}. null or '' where nothing clear was found */
function verbal(lines){
  const L=prepare(lines),out={year:0,n:null,rows:[]};
  const ys=new Set(L.map(l=>/^דו"?ח מילולי ?ל ?שנת (20\d\d)/.exec(l.t)).filter(Boolean).map(m=>+m[1]));if(ys.size===1)out.year=[...ys][0];
  const at=L.findIndex(l=>COUNT.test(l.t));
  if(at>=0){let v=all(L[at].t);
    /* in a scan the number may fall a little above or under its title */
    if(!v.length)v=[L[at-1],L[at+1]].filter(l=>l&&l.page===L[at].page&&Math.abs(l.y-L[at].y)<12&&/^[\d, ]+$/.test(l.t)).flatMap(l=>all(l.t));
    if(v.length===1&&Number.isInteger(v[0]))out.n=v[0]}
  const from=L.findLastIndex(l=>LIST.test(l.t));if(from<0)return out;
  let p=null;const add=s=>out.rows.push(p={name:s,id:'',g:null});
  for(let i=from+1;i<L.length&&!END.test(L[i].t);i++){const t=L[i].t;if(PAGE.test(t))continue;
    const h=/^(?:\.\s?(\d)|(\d)\s?[.,])\s?(.+)$/.exec(t);
    if(h&&+(h[1]||h[2])>out.rows.length&&+(h[1]||h[2])<6&&!LABEL.test(h[3])){add(name(h[3]));continue}
    /* a number that was lost in a scan: the next person begins with an id number, and the name is the line above it */
    const id=/מספר ?זיהוי[^\dא-ת]{0,6}(\d{5,9})(?!\d)/.exec(t);
    if(/מספר ?זיהוי/.test(t)&&(!p||p.seen)){const u=L[i-1];add(u&&u.page===L[i].page&&u.y-L[i].y<36&&!LABEL.test(u.t)&&!LIST.test(u.t)&&!PAGE.test(u.t)?name(u.t.replace(/^[.,]?\d[.,]?\s|\s\d$/,'')):'')}
    if(/מספר ?זיהוי/.test(t)){p.seen=true;if(id&&MosditValidate.check('id',id[1].padStart(9,'0')).ok)p.id=id[1].padStart(9,'0')}
    if(!p)continue;
    if(/שכר ?ברוטו ?שנתי/.test(t)){if(p.paid)add('');p.paid=true;p.g=after(t,'שכר ?ברוטו ?שנתי(?: ?בש"?[א-ת])?')}}
  out.rows=out.rows.filter(r=>r.name||r.id||r.g!=null).slice(0,5).map(({name,id,g})=>({name,id,g}));
  return out}

/* ---------- annex 6 ---------- */
const TITLE=/חמשת מקבלי ה?שכר ה?גבוה/,STOP=/נתוני שכר ונלוות|הנהלה וכלליות|חותמת|חתימ|חמשת ה?בכירים|^סה"?כ/;
const mid=c=>(c.x0+c.x1)/2;
/* -> [{year, rows:[{name, id, a: cost in thousands as printed, d: digits after the point}]}], one for every table that was found */
function annex(lines){
  const L=prepare(lines),out=[];
  L.forEach((l,i)=>{if(!TITLE.test(l.t)||/לדעתנו|ביקרנו/.test(l.t))return;
    let end=i+1;while(end<L.length&&L[end].page===l.page&&!STOP.test(L[end].t)&&!TITLE.test(L[end].t))end++;
    /* the year: in the title, or in the lines just above it */
    let year=0;for(let j=i;j>=Math.max(0,i-4)&&!year&&L[j].page===l.page;j--){const m=[...new Set([...L[j].t.matchAll(/(?<!\d)(20\d\d)(?!\d)/g)].map(m=>+m[1]))];if(m.length===1)year=m[0];else if(m.length)break}
    const B=L.slice(i+1,end).flatMap(x=>x.c.map(c=>({...c,y:x.y}))),col={};
    const put=(k,re,not)=>{const c=B.find(c=>re.test(c.s)&&!(not&&not.test(c.s)));if(c)col[k]=c};
    put('name',/^שם/);put('id',/זהות|^ת\.? ?ז|^ת"ז/);put('role',/תפקיד/);put('cost',/שכר|שנתית/,/רכב|מקבלי|מבוקר/);put('car',/רכב|החזקת/);
    if(!year||!col.name||!col.cost)return;
    const head=Math.min(...Object.values(col).map(c=>c.y)),of=c=>Object.keys(col).reduce((a,k)=>Math.abs(mid(col[k])-mid(c))<Math.abs(mid(col[a])-mid(c))?k:a);
    const under=B.filter(c=>c.y<head),rows=under.filter(c=>of(c)==='cost'&&/^[₪\s]*\d[\d,]*(\.\d{1,2})?[₪\s]*$/.test(c.s)).map(c=>{const s=MosditExport.signed(c.s);return {y:c.y,page:c.page,a:val(s),d:(s.split('.')[1]||'').length,n:[],id:''}});
    /* a long name takes two lines, above and under its row: every piece goes to the nearest row */
    under.forEach(c=>{const k=of(c);if(k!=='name'&&k!=='id'||!rows.length)return;const r=rows.reduce((a,b)=>Math.abs(b.y-c.y)<Math.abs(a.y-c.y)?b:a);if(Math.abs(r.y-c.y)>24)return;
      if(k==='id'){const d=c.s.replace(/[\s-]/g,'');if(/^\d{5,9}$/.test(d)&&MosditValidate.check('id',d.padStart(9,'0')).ok){r.id=d.padStart(9,'0');return}}
      if(HEB.test(c.s)||/[A-Za-z]{2}/.test(c.s))r.n.push(c.s)});
    const T=rows.slice(0,5).map(r=>({name:name(r.n.join(' ').replace(/^\.?\d\.?\s+/,'')),id:r.id,a:r.a,d:r.d})).filter(r=>r.name||r.id);
    if(T.length&&!out.some(x=>x.year===year))out.push({year,rows:T})});
  return out}
window.MosditAuditRead={verbal,annex};
})();
