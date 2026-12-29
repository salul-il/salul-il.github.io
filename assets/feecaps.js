/* feecaps.js: the maximum amounts a school may collect from parents, for one pupil and one school year (M-155).
   Published amounts only. Every amount belongs to one school year (YEAR): when a new notice is published, update the
   table, YEAR and the source together. For any other year nothing is checked, and the screen says so.
   The maximum of תל״ן comes from tln.js. Tuition, donations and "other" have no fixed maximum and are not checked. */
(function(){
"use strict";
const YEAR=2027,CHECKED='25.12.2026';
const SRC=[['הודעת משרד החינוך 0379, תשלומי הורים לתשפ״ז (10.8.2026)','https://apps.education.gov.il/Mankal/Hodaa.aspx?siduri=377'],['הוראת קבע 0450 (25.9.2025)','https://apps.education.gov.il/Mankal/horaa.aspx?siduri=560']];
const cite=()=>SRC.map(([t,u])=>`<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`).join(', ');
const T={must:'תשלומי חובה',opt:'תשלומי רשות',tln:'תל״ן',vol:'רכישת שירותים מרצון'};
/* the parts of a charge that have a maximum of their own: [type, name] */
const ITEMS={ins:['must','ביטוח תאונות אישיות'],cul:['opt','סל תרבות'],party:['opt','מסיבת סיום'],books:['opt','השאלת ספרי לימוד'],com:['opt','הנהגת הורים ארצית וועד יישובי'],trip:['opt','טיולים'],shl:['opt','של״ח'],
  own:['vol','מכשיר דיגיטלי, רכישה'],lend:['vol','מכשיר דיגיטלי, השאלה'],play:['vol','בית ספר מנגן']};
const part=v=>Object.hasOwn(ITEMS,v)?v:'';
const APART=['own','lend','play'];   // on top of the general maximum of voluntary purchases
const by=(g,...L)=>L.find(([to])=>g<=to)[1];
/* g: 0 kindergarten, 1-12. Null for a grade that is not in the notice */
function caps(g){
  if(!Number.isInteger(g)||g<0||g>12)return null;
  const x={ins:69,cul:by(g,[0,67],[6,87],[8,137],[9,153],[12,164]),party:({0:54,6:75,8:125,9:125,12:200})[g]||0,books:by(g,[0,0],[9,280],[12,320]),com:3,trip:by(g,[0,60],[2,101],[4,126],[5,252],[9,387],[11,513],[12,616]),shl:g>=7&&g<=11?150:0,own:667,lend:300,play:g>=2&&g<=9?650:0};
  const full=g?MosditTln.full(g-1):597;
  /* above the regular תל״ן, only a תורני or ייחודי school and only with the approval of the committee */
  return {items:x,must:x.ins,opt:x.cul+x.party+x.books+x.com+x.trip+x.shl,tln:full,tlnMax:g?full*(g<=4?2:3):full,vol:by(g,[0,125],[6,250],[12,450])}}
const PARTY={6:'בבית ספר של שש שנים',8:'בבית ספר של שמונה שנים',9:'בחטיבת ביניים עצמאית'};

/* the grade of a class as it was typed: 0 for a kindergarten, null when it is not clear */
function grade(cls){const s=String(cls||'').trim();if(/^(גן|טרום)/.test(s))return 0;const c=MosditStudents.klass(s);return c&&c.g<=12?c.g:null}
const NAMES=['גן','א','ב','ג','ד','ה','ו','ז','ח','ט','י','י״א','י״ב'];

/* what every pupil is charged, against the maximum of their grade. Without pupils, the classes written in the charges are checked.
   Returns {year:false} for another year, or {rows:[{g,name,cap,got,n,over,level,note}], unknown:[classes], none:bool} */
function check(set){
  if(OrgBudget.yearNum(set.year)!==YEAR)return {year:false};
  const kids=set.kids.length?set.kids:[...new Set(set.charges.flatMap(c=>String(c.cls||'').split(',').map(x=>x.trim()).filter(Boolean)))].map((cls,i)=>({id:'?'+i,cls}));
  const C=Object.fromEntries(set.charges.map(c=>[c.id,c])),key=Object.fromEntries(Object.entries(T).map(([k,n])=>[n,k])),G={},unknown=new Set();
  kids.forEach(k=>{const g=grade(k.cls),D=MosditParents.dues(set,k);if(!D.length)return;if(g==null){unknown.add(k.cls||'בלי כיתה');return}
    const sum={};D.forEach(d=>{const c=C[d.c],t=key[c.type],p=part(c.item),i=p&&ITEMS[p][0]===t?p:'';if(!t)return;if(!APART.includes(i))sum[t]=(sum[t]||0)+d.ag;if(i)sum[i]=(sum[i]||0)+d.ag});
    const m=caps(g);Object.entries(sum).forEach(([q,got])=>{const cap=Math.round((T[q]?m[q]:m.items[q])*100),r=((G[g]=G[g]||{})[q]=G[g][q]||{g,q,name:T[q]?T[q]+(q==='opt'||q==='vol'?', סה״כ':''):ITEMS[q][1],cap,got:0,n:0,over:0});r.n++;r.got=Math.max(r.got,got);if(got>cap)r.over++})});
  const order=[...Object.keys(T),...Object.keys(ITEMS)];
  const rows=Object.values(G).flatMap(o=>Object.values(o)).sort((a,b)=>a.g-b.g||order.indexOf(a.q)-order.indexOf(b.q)).map(r=>{const max=r.q==='tln'?caps(r.g).tlnMax*100:r.cap;
    return {...r,level:r.got<=r.cap?'ok':r.got<=max?'appr':'over',note:r.q==='tln'&&r.got>r.cap&&max>r.cap?`מעל תל״ן רגיל. מותר רק במוסד תורני או ייחודי ובאישור הוועדה, עד ${max/100} ₪`:(r.q==='party'||r.q==='opt')&&PARTY[r.g]?`הסכום המרבי כולל מסיבת סיום, שמותרת בכיתה הזו רק ${PARTY[r.g]}`:''}});
  return {rows,unknown:[...unknown],none:!rows.length}}
window.MosditFeeCaps=Object.freeze({YEAR,CHECKED,SRC:{t:SRC[0][0],u:SRC[0][1],d:'נבדק '+CHECKED},ITEMS,part,TYPES:T,NAMES,cite,caps,grade,check});
})();
