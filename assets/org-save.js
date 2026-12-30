/* org-save.js: what is written for an institution from an ordinary screen: a calculation (M-061), and a change in the list of documents
   (M-132). What is open to the user, and the rows themselves, are in shared.js, because the first screen shows them. This file loads
   later, with the screens. */
(function(){
"use strict";
const FRESH=60000,V=()=>MosditShared.visit(),K=()=>MosditShared.calc,number=o=>o.kind==='owner'?o.reg_no:o.code;
/* where a calculation is saved, by the body chosen in the top bar: {id}, or {no: why it is not saved} */
function to(m,tag={}){if(K().UNKEPT.includes(m))return {no:'חישוב שכר לא נשמר, כי פרטי שכר של עובד לא נשמרים כאן בשרת.'};
  const l=K().orgs(m).filter(o=>o.mods[m].can),i=l.filter(o=>o.kind==='institution'),pick=tag.inst?l.find(o=>o.kind==='institution'&&o.code===tag.inst):tag.amuta?l.find(o=>o.kind==='owner'&&o.reg_no===tag.amuta):null;
  if(!l.length)return {no:'ההרשאה שלך היא לצפייה בלבד, ולכן החישוב לא נשמר.'};if(pick)return {id:pick.id,name:pick.name};
  if(tag.inst||tag.amuta)return {no:'אין לך הרשאה לשמור כאן חישוב של הגוף שנבחר. בחרו גוף אחר בראש המסך ושמרו שוב.'};
  const one=i.length?i:l;return one.length===1?{id:one[0].id,name:one[0].name}:{no:'יש לך הרשאה בכמה מוסדות. בחרו בראש המסך למי שייך החישוב ושמרו שוב.'+(one.some(o=>!number(o))?' מוסד שעוד אין לו סמל במערכת לא מופיע שם.':'')}}
async function put(o){const {org,key,topic,label,value,detail,inputs,amuta,year}=o,data={label,value,detail,...(inputs?{inputs}:{}),...(amuta?{amuta}:{}),...(year?{year}:{})},v=V();
  await Backend.orgCalcSave(org,topic,key,data);if(v===V())K().add({org_id:org,module:topic,key,data,created_at:new Date().toISOString()})}
/* the line at the top of a calculator that came through the institution */
const note=m=>{const l=K().orgs(m);return !l.length?'':K().UNKEPT.includes(m)?'החישוב הזה לא נשמר, כי פרטי שכר של עובד לא נשמרים כאן בשרת.':
  !l.some(o=>o.mods[m].can)?'ההרשאה שלך היא לצפייה: אפשר לחשב, אבל לא לשמור.':`מה ששומרים כאן נשמר ${l.length===1?`ל${l[0].kind==='owner'?'בעלות':'מוסד'} „${l[0].name}”`:'למוסד שנבחר בראש המסך'}, ורואים אותו כל מי שהמחשבון פתוח להם שם. לא כותבים שמות של עובדים או תלמידים.`};
/* A calculator is opened: what others saved since. For an external person each opening is recorded, so it is once in a visit. true: the lists changed */
async function open(m){const S=K(),v=V(),l=S.UNKEPT.includes(m)?[]:S.orgs(m).filter(o=>(o.mods[m].direct?Date.now()-(o.at[m]||0)>FRESH:!o.at[m]));if(!l.length)return false;
  for(const o of l){let r;const was=o.at[m];o.at[m]=Date.now();try{r=o.mods[m].direct?await Backend.orgCalcRows([o.id],[m],S.MAX):await Backend.orgOpen(o.id,m,S.MAX)}catch(e){o.at[m]=was;throw e}if(v!==V())return false;
    for(const [k,x] of S.map())if(x.org===o.id&&x.topic===m)S.map().delete(k);r.forEach(S.add);o.cut[m]=r.length>=S.MAX}
  return true}

/* ---------- the list of documents ---------- */
/* change(row) is run on the newest row, again if somebody else saved in between, so what they marked is kept. The answer is told
   to the user here, and true means that it was saved */
async function doc(org,change){
  const S=MosditShared.docs,me=V(),A=MosditAuth,slow=setInterval(()=>A.toast('עוד שומר. כדאי לחכות.'),3000),no=t=>{if(me===V())A.toast(t);return false};
  try{const o=S.org(org),key=o&&S.key(o),gone='הרשימה או ההרשאה שלך השתנו, והשינוי לא נשמר. פתחו את המסך שוב.';if(!o||!o.can)return no(gone);
    for(let i=0;i<5;i++){const x=S.rows().get(org),data=S.clean(key,JSON.parse(JSON.stringify(x?x.data:{type:'school'})));change(data);const d=S.clean(key,data),v=await Backend.orgDocSave(org,key,d,x?x.v:null);
      if(me!==V())return false;if(v){S.rows().set(org,{v,data:d});MosditTrail.once('עדכון מסמכים','','docs');return true}
      const now=await Backend.orgDoc(org,key);if(me!==V())return false;if(!now){S.rows().delete(org);return no(gone)}S.keep(now)}
    return no(gone)}
  catch(e){return no(A.offline(e)?'אין תשובה מהשרת. בדקו את החיבור ונסו שוב.':/row-level security/.test(e.message)?'אין לך הרשאה לעדכן את הרשימה הזו.':'השמירה נכשלה. נסו שוב.')}finally{clearInterval(slow)}}
window.MosditOrgSave=Object.freeze({to,put,note,open,doc});
})();
