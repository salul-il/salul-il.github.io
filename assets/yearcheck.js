/* yearcheck.js: a section of the strength screen. Checks the balances of an imported trial balance and compares
   it with the previous year. It points at things to look at and changes nothing. Browser only.
   These are plain bookkeeping checks; the scoring rules are on the server and must not appear here. */
(function(){
"use strict";
const r2=n=>Math.round(n*100)/100,flat=s=>String(s??'').replace(/["'״׳]/g,'').replace(/\s+/g,' ').trim();
const PL=/^(inc_|ex_|ga_|finance)/,EQ=/^(skip|restricted)$/;
const parts=a=>a.parts||[{k:a.k,net:a.net}],sum=(d,re)=>r2(d.accounts.reduce((s,a)=>s+parts(a).reduce((q,p)=>q+(re.test(p.k)?p.net:0),0),0));
/* pairs of the same account in two years: by number and name, else by name when it is unique in both */
function pair(cur,prev){
  const key=a=>a.code+'|'+flat(a.name),count=(d,n)=>d.accounts.filter(a=>flat(a.name)===n).length,left=new Set(prev.accounts),out=[];
  const take=(a,b)=>{left.delete(b);out.push([a,b])},wait=[];
  cur.accounts.forEach(a=>{const b=[...left].find(x=>key(x)===key(a));b?take(a,b):wait.push(a)});
  wait.forEach(a=>{const n=flat(a.name),b=count(cur,n)===1&&count(prev,n)===1&&[...left].find(x=>flat(x.name)===n);b?take(a,b):out.push([a,null])});
  left.forEach(b=>out.push([null,b]));return out}
function checks(cur,prev,ils){
  const out=[],nm=a=>`„${a.name}”${a.code?` (${a.code})`:''}`,add=(t,L)=>{if(L.length)out.push(`${t}: ${L.map(a=>`${nm(a)} ${ils(Math.abs(a.net))}`).join(', ')}.`)},A=cur.accounts;
  add('הכנסה ביתרת חובה',A.filter(a=>/^inc_/.test(a.k)&&a.net>0));
  add('הוצאה ביתרת זכות',A.filter(a=>/^(ex_|ga_)/.test(a.k)&&a.net<0));
  add('ספק ביתרת חובה, אולי תשלום בלי חשבונית',A.filter(a=>a.sec==='supp'&&a.net>0));
  add('עובד ביתרת חובה, אולי מקדמה או תשלום ביתר',A.filter(a=>a.sec==='staff'&&a.net>0));
  add('בנק או קופה ביתרת זכות',A.filter(a=>a.sec==='cash'&&a.net<0&&/קופה|בנק|עוש|מזומן/.test(flat(a.name))&&!/הלווא/.test(a.name)));
  add('חשבון מעבר או בירור שלא נסגר',A.filter(a=>/מעבר|זמני|ביניים|לבירור|בבירור/.test(flat(a.name))));
  const seen={};A.forEach(a=>{if(a.code&&a.code!=='?')(seen[a.code]=seen[a.code]||[]).push(a)});
  const dup=Object.keys(seen).filter(c=>seen[c].length>1);if(dup.length)out.push(`מספר חשבון שמופיע יותר מפעם אחת: ${dup.join(', ')}.`);
  if(prev){
    const open=-sum(cur,EQ),was=r2(-sum(prev,EQ)-sum(prev,PL));
    if(A.every(a=>a.k)&&prev.accounts.every(a=>a.k)){if(open&&Math.abs(open-was)>1)out.push(`יתרות הפתיחה של השנה (${ils(open)}) לא שוות לסגירה של השנה הקודמת, כולל העודף או הגירעון שלה (${ils(was)}). ההפרש: ${ils(r2(open-was))}.`)}
    else out.push('יתרות הפתיחה לא הושוו לשנה הקודמת, כי יש חשבונות בלי סעיף.');
    add('יתרה שלא השתנתה מהשנה הקודמת',pair(cur,prev).filter(([a,b])=>a&&b&&a.net===b.net&&(a.sec==='supp'||a.sec==='staff'||/^(receivables|grants|accrued|suppliers|staffdue)$/.test(a.k))).map(x=>x[0]))}
  return out}
/* rows that changed by at least pct percent and min shekels, or exist in one year only */
function changed(list,pct,min){return list.filter(([,a,b])=>{const g=Math.abs(a-b);return g>=min&&(!b||!a||g/Math.abs(b)*100>=pct)})}
const html=`<details id="yc"><summary>בדיקת יתרות והשוואה לשנה הקודמת</summary><div id="yck"></div><div class="fl"><label class="f">להציג שינוי מעל (אחוזים)<input id="ycp" type="number" min="0" value="20" inputmode="decimal"></label><label class="f">וגם מעל (₪)<input id="ycm" type="number" min="0" value="10000" inputmode="decimal"></label></div><p class="note">שני הספים קובעים רק מה מוצג כאן, ואפשר לשנות אותם. הם לא משפיעים על הציון.</p><div id="ycr"></div></details>`;
function mount({m,H,imp,fields,field}){
  const {esc,num,ils,nf}=H,$=s=>m.querySelector(s);
  const table=(title,L)=>`<h3>${title}</h3>`+(L.length?`<div class="scroll"><table><thead><tr><th><span class="vh">סעיף</span></th><th class="n">שנה אחרונה</th><th class="n">שנה קודמת</th><th class="n">שינוי</th><th class="n">באחוזים</th></tr></thead><tbody>${L.map(([n,a,b])=>`<tr><td>${esc(n)}</td><td class="n">${ils(a)}</td><td class="n">${ils(b)}</td><td class="n">${ils(r2(a-b))}</td><td class="n">${!b?'חדש':!a?'לא קיים השנה':nf.format(Math.round((a-b)/Math.abs(b)*1000)/10)+'%'}</td></tr>`).join('')}</tbody></table></div>`:'<p class="note">אין שינויים מעל הספים.</p>');
  const update=()=>{if(!$('#yc').open)return;
    const c=imp.cur,p=imp.prev,L=[c&&['שנה אחרונה',c,p],p&&['שנה קודמת',p,null]].filter(Boolean);
    $('#yck').innerHTML=L.length?L.map(([n,d,q])=>{const r=window.TrialBalance.review(d).concat(checks(d,q,ils));return `<h3>יתרות לבדיקה, ${n}</h3>`+(r.length?`<ul class="vlist">${r.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<p class="note">לא נמצאו יתרות חריגות.</p>')}).join(''):'<p class="note">כדי לבדוק יתרות, קלטו מאזן בוחן למעלה.</p>';
    const pct=num($('#ycp').value),min=num($('#ycm').value),F=fields.map(([k,l])=>[l,num(field('cur',k).value),num(field('prev',k).value)]).filter(x=>x[1]||x[2]),two=F.some(x=>x[1])&&F.some(x=>x[2]);
    if(!two){$('#ycr').innerHTML='<p class="note">להשוואה צריך נתונים של שתי השנים.</p>';return}
    const mo=y=>+field(y,'months').value,same=mo('cur')===mo('prev');
    $('#ycr').innerHTML=(same?'':`<p class="note">שימו לב: השנה האחרונה כוללת ${mo('cur')} חודשים והקודמת ${mo('prev')}. חלק מהשינוי נובע מאורך התקופה.</p>`)+table('סעיפים שהשתנו',changed(F,pct,min))
      +(c&&p?table('חשבונות שהשתנו',changed(pair(c,p).map(([a,b])=>{const x=a||b,s=x.net<0?-1:1;return [x.name,a?s*a.net:0,b?s*b.net:0]}),pct,min).sort((a,b)=>Math.abs(b[1]-b[2])-Math.abs(a[1]-a[2]))):'')};
  $('#yc').addEventListener('toggle',update);$('#ycp').oninput=$('#ycm').oninput=update;
  m.addEventListener('input',e=>{if(e.target.dataset.y)update()});m.addEventListener('change',e=>{if(e.target.dataset.y)update()});
  return{update}}
window.YearCheck={html,mount,checks,pair,changed};
})();
