/* bankcard.js: the bank balance card on the dashboard. Reads what the screen "cash" (cashflow.js) keeps in this browser;
   nothing is stored here and nothing is sent. Amounts stay hidden until the button is pressed, because an office computer is often shared. */
(function(){
"use strict";
const OLD=7; // days after which the balance is marked as old
let open=false,gen=0;
/* after: the element that the card follows. The card is added when the data is read, so the dashboard does not wait for it */
async function show(after,{esc,ils,items}){
  const g=gen;let s=null,R=null;
  try{s=await MosditCash.summary('',true);R=await MosditCash.renewals(items('docs'),true)}catch(e){return}
  if(!s||g!==gen||!after||!after.isConnected||after.parentNode.querySelector('#bankcard'))return;
  const {dmy}=MosditCash,el=document.createElement('section'),P=s.P;el.id='bankcard';el.className='panel';el.style.marginBottom='26px';el.setAttribute('aria-labelledby','bkh');
  const head='<h2 id="bkh">מצב הבנקים</h2>';
  /* no names here: the card is seen by whoever is near the screen */
  const ren=R&&R.n?`<p><span class="pill st-pending">${R.n===1?'התחייבות אחת לטיפול':R.n+' התחייבויות לטיפול'}${R.next?', הקרובה מסתיימת ב-'+dmy(R.next):''}</span> <a href="#cash" data-com>למרשם ההתחייבויות</a></p>`:'';
  const put=()=>{const a=el.querySelector('[data-com]');if(a)a.onclick=()=>MosditCash.openAt('com');after.after(el)};
  if(!P){el.innerHTML=head+ren+`<p class="note">${s.accounts?'לחשבונות שהוספתם אין עדיין יתרה.':'עוד לא הועלה דף בנק.'} <a href="#cash">העלאת דף בנק או הקלדת יתרה</a></p>`;put();return}
  const notes=[];
  if(P.old.length)notes.push('היתרות בחשבונות הן מתאריכים שונים, ולכן הסכום הכולל הוא קירוב.');
  if(P.none.length)notes.push(`לא נכללו, כי אין להם יתרה: ${P.none.map(a=>a.name).join(', ')}.`);
  if(s.planned){
    if(!s.outs)notes.push('לא הוזנה הוצאה צפויה, ולכן האומדן גבוה מדי.');
    if(s.noSupp)notes.push('תשלומים לספקים לא נכללו, כי קובץ התשלומים לא פתוח עכשיו.');
    if(s.low.bal<-P.line)notes.push(`לפי האומדן, ב-${dmy(s.low.date)} תהיה יתרת חובה של ${ils(-s.low.bal)}${P.line?', יותר ממסגרת האשראי':''}.`)}
  el.innerHTML=head+ren+`<p>עדכון אחרון: ${dmy(P.date)}${s.age>OLD?` <span class="pill st-pending">היתרה בת ${s.age} ימים, כדאי להעלות דף בנק חדש</span>`:''}</p>
   <div class="row"><button class="btn g" type="button" id="bkb" aria-controls="bkd"></button><a class="btn g" href="#cash">למסך הבנקים</a></div>
   <div id="bkd" class="sec" style="margin-top:14px"><div class="scroll"><table><thead><tr><th>חשבון</th><th>נכון ל</th><th class="n">יתרה</th></tr></thead>
    <tbody>${s.list.map(a=>`<tr><td>${esc(a.name)}</td><td>${a.date?dmy(a.date)+(a.typed?' (הוקלדה)':''):''}</td><td class="n">${a.date?ils(a.bal):'אין יתרה'}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>סה״כ</td><td></td><td class="n" id="bkt">${ils(P.bal)}</td></tr>${s.planned?`<tr><td>אומדן לסוף החודש</td><td>${dmy(s.end)}</td><td class="n" id="bke">${ils(s.close)}</td></tr>`:''}</tfoot></table></div>
    ${notes.map(x=>`<p class="note">${esc(x)}</p>`).join('')}
    <p class="note">${s.planned?'האומדן נכון רק כמו ההנחות שלו, שמפורטות במסך הבנקים.':'כדי לראות אומדן לסוף החודש, מזינים במסך הבנקים מה צפוי להיכנס ולצאת.'} הנתונים נשמרים רק בדפדפן הזה, ${MosditScope.split()?s.all?'ומוצגים כאן כל החשבונות, כי עוד לא שויכו למוסדות.':`ומוצגים כאן רק החשבונות לפי הבחירה בראש המסך: ${esc(MosditScope.name())}.`:'ומוצגים כאן כל החשבונות.'}</p></div>`;
  const b=el.querySelector('#bkb'),d=el.querySelector('#bkd'),draw=()=>{d.hidden=!open;b.setAttribute('aria-expanded',open);b.textContent=open?'הסתרת הסכומים':'הצגת הסכומים'};
  b.onclick=()=>{open=!open;draw()};draw();put()}
window.MosditBankCard={show,reset(){gen++;open=false}};
})();
