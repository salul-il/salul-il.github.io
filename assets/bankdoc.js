/* bankdoc.js: reads a bank's account confirmation (or a letter with bank details) and offers its details for a payee card
   (payments.js). The file is read in the browser: it is not sent, not stored, and dropped once the details were moved.
   Nothing is filled in by itself: each detail is shown with the line it came from, and only what the user ticks moves to
   the form. The form still has to be saved, and there a change of account waits for a phone check (payguard.js).
   Banks lay the document out in different ways and publish no fixed format, so this looks for titles, not for places. */
(function(){
"use strict";
const HEB=/[א-ת]/,MAXPAGES=5;
const norm=s=>String(s??'').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[״”“„]|''/g,'"').replace(/[׳’‘`]/g,"'").replace(/[–—־]/g,'-').replace(/\u00a0/g,' ');
/* some PDFs hold Hebrew letters from left to right */
const flip=s=>[...s].reverse().join('').replace(/[^א-ת\s]+/g,m=>/[0-9A-Za-z]/.test(m)?[...m].reverse().join(''):m);

/* lines of MosditReaders to {words:[{s,x0,x1}], text, y, h, page}, words in reading order */
function prepare(lines){
  const all=lines.map(l=>l.items.map(i=>i.s).join(' ')).join(' '),back=(all.match(/ןובשח|ףינס|קנב/g)||[]).length>(all.match(/חשבון|סניף|בנק/g)||[]).length;
  return lines.map(l=>{
    const items=l.items.map(i=>({s:norm(back&&HEB.test(i.s)?flip(i.s):i.s),x0:i.x0,x1:i.x1})).sort((a,b)=>b.x0-a.x0),out=[];
    /* neighbours without Hebrew read from left to right: IL62 0108 0000 */
    for(let i=0;i<items.length;){let j=i;while(j<items.length&&!HEB.test(items[j].s))j++;if(j>i){out.push(...items.slice(i,j).reverse());i=j}else out.push(items[i++])}
    const words=out.flatMap(i=>{const rtl=HEB.test(i.s),w=(i.x1-i.x0)/Math.max(1,i.s.length);
      return [...i.s.matchAll(/\S+/g)].map(m=>{const a=m.index*w,b=(m.index+m[0].length)*w;return {s:m[0],x0:rtl?i.x1-b:i.x0+a,x1:rtl?i.x1-a:i.x0+b}})});
    let text='';for(const w of words){w.at=text.length;text+=w.s+' '}
    return {words,text:text.trim(),y:l.y,h:l.h,page:l.page}}).filter(l=>l.text)}

const NO="(?:\\s*(?:מספר|מס'?\\.?|#)(?!\\s*(?:ה?חשבון|ה?סניף|ה?בנק|זהות|ת)))?";
const TITLE={
  account:new RegExp(`(?:^|[\\s(])(?:מספר |מס'? ?|מס\\. ?)?ה?חשבון(?: ה?בנק)?${NO}(?=[\\s:.\\-)\\d]|$)`,'g'),
  branch:new RegExp(`(?:^|[\\s(])(?:מספר |מס'? ?|מס\\. ?|קוד |שם )?ב?ה?סניף${NO}(?=[\\s:.\\-)\\d]|$)`,'g'),
  bank:new RegExp(`(?:^|[\\s(])(?:מספר |מס'? ?|מס\\. ?|קוד |שם )?ה?בנק${NO}(?=[\\s:.\\-)\\d]|$)`,'g'),
  id:/(?:^|[\s(])(?:(?:(?:מספר|מס'?\.?) )?(?:ת\.? ?ז\.?|ת"ז|(?:תעודת |מספר )?זהות|מזהה|ח\.? ?פ\.?|ח"פ|ע\.? ?ר\.?|ע"ר|עוסק מורשה)|(?:מספר|מס'?\.?) ה?(?:חברה|עמותה|תאגיד))(?: מספר| מס'?\.?)?(?=[\s:.\-)\/\d]|$)/g,
  name:/(?:^|[\s(])(?:שם (?:ה?לקוח|ה?מוטב|ה?חשבון|בעלי? ה?חשבון|מלא)|בעלי? ה?חשבון|על שם|ע"ש)(?=[\s:.\-)]|$)/g};
/* a person who may sign in the account is not its owner, and a phone or fax is not an account */
const SIGNER=/מיופ|מורש[הי]? ?(?:ה?חתימה|לחתום|פעולה)|ייפוי כ/,OWNER=/שם ה?(?:לקוח|חשבון|מוטב)|בעלי? ה?חשבון|על שם/,OTHER=/טלפון|טל'|פקס|נייד|מיקוד|תאריך|ת\.ד/;
const isDate=(a,b,c)=>+a>=1&&+a<=31&&+b>=1&&+b<=12&&(/^(19|20)\d\d$/.test(c)||/^\d\d$/.test(c));
const plain=v=>String(v).replace(/\D/g,'').replace(/^0+/,'');
/* what a title may be followed by, in the same line or under it */
const VALUE={
  account:t=>{const m=/^\D{0,3}(\d[\d\-\/]{2,15}\d)(?![\d.,])/.exec(t);if(!m||isDate(...m[1].split(/[\/\-]/),''))return '';
    const p=m[1].split(/[\-\/]/);if(p.length>=3&&MosditBanks.CODES[+p[0]])return '';        // bank-branch-account, read separately
    const d=plain(m[1]);return d.length>=4&&d.length<=9?d:''},
  branch:t=>{const m=/^[^\d:]{0,3}:?\s*(?:[א-ת"'.\- ]{0,30}?[\s(\-])?(\d{1,4})(?![\d.,\/])/.exec(t);return m&&+m[1]&&+m[1]<=999?String(+m[1]):''},
  bank:t=>{const m=/^[^\d]{0,30}?(\d{1,3})(?![\d.,\/])/.exec(t);return m&&MosditBanks.CODES[+m[1]]?String(+m[1]):''},
  id:t=>{const m=/^[^\dא-ת]{0,4}(\d[\d\-]{6,10}\d|\d{8,9})(?!\d)/.exec(t),d=m&&m[1].replace(/\D/g,'');return d&&d.length>=8&&d.length<=9&&MosditValidate.israeliId(d)?d.padStart(9,'0'):''},
  name:t=>{const s=t.replace(/^[\s:.\-]+/,'').split(/\s{2,}|[,;:|]|\d|(?:^|\s)(?:ת\.? ?ז|ת"ז|ח"פ|ח\.פ|ע"ר|מספר|מס'|סניף|חשבון|בנק|בעל|נושא|זהות|מזהה)(?=[\s.:]|$)/)[0].replace(/[\s.\-(]+$/,'').trim();
    return s.length>=2&&s.length<=60&&/[א-תA-Za-z]{2}/.test(s)&&!/^(ה|של|זה|הלקוח)$/.test(s)?s:''}};

/* -> {bank:[{v,line}], branch, account, iban, id, name, badIban, lines}. Several values of one detail are all returned. */
function find(raw){
  const L=prepare(raw),out={bank:[],branch:[],account:[],iban:[],id:[],name:[],badIban:false,lines:L.length};
  const put=(k,v,line)=>{if(v&&!out[k].some(x=>x.v===v))out[k].push({v,line:line.slice(0,160)})};
  /* the IBAN checks itself, so it comes first. The letters may be lost in a scan */
  for(const l of L){for(const m of l.text.matchAll(/(I\s?L\s?)?(?<!\d)((?:\d[ \-]?){20}\d)(?![ \-]?\d)/gi)){
    const s='IL'+m[2].replace(/\D/g,''),b=MosditBanks.iban(s);
    if(b.error){if(m[1])out.badIban=true;continue}
    if(!MosditBanks.CODES[+b.bank])continue;
    put('iban',s,l.text);put('bank',b.bank,l.text);put('branch',b.branch,l.text);put('account',b.account,l.text)}}
  /* 12-600-123456 */
  L.forEach((l,n)=>{const nx=L[n+1],text=l.text+(/\d-$/.test(l.text)&&nx&&nx.page===l.page?nx.text:'');   // broken over two lines
   for(const m of text.matchAll(/(?<![\d\-\/])(\d{1,2})[ ]?[\-\/][ ]?(\d{1,3})[ ]?[\-\/][ ]?(\d{4,9})(?![\d\-\/])/g))
    if(MosditBanks.CODES[+m[1]]&&+m[2]&&!isDate(m[1],m[2],m[3])){put('bank',String(+m[1]),text);put('branch',String(+m[2]),text);put('account',plain(m[3]),text)}});
  let signer=false;
  L.forEach((l,n)=>{
    if(SIGNER.test(l.text))signer=true;else if(OWNER.test(l.text))signer=false;
    const text=l.text.replace(/(?:I\s?L\s?)?(?<!\d)(?:\d[ \-]?){20}\d(?![ \-]?\d)/gi,m=>' '.repeat(m.length)),hits=[];
    for(const k in TITLE)for(const m of text.matchAll(TITLE[k]))hits.push({k,a:m.index,b:m.index+m[0].length});
    hits.sort((x,y)=>x.a-y.a||y.b-x.b);
    const use=hits.filter((h,i)=>!hits.some((g,j)=>j!==i&&g.a<=h.a&&g.b>=h.b&&(g.b-g.a>h.b-h.a||g.k!==h.k&&j<i)));  // "שם החשבון" is a name, not an account
    for(const h of use){
      if(signer&&(h.k==='id'||h.k==='name'))continue;
      const next=use.find(x=>x.a>=h.b),part=text.slice(h.b,next?next.a:undefined).split(OTHER)[0],v=VALUE[h.k](part);
      if(v){put(h.k,v,l.text);continue}
      if(/\d/.test(part)||h.k!=='name'&&h.k!=='branch'&&h.k!=='bank'&&/[א-ת]{2}/.test(part))continue;
      /* a table: the value is under its title */
      const ws=l.words.filter(w=>w.at>=h.a&&w.at<h.b);if(!ws.length)continue;const x0=Math.min(...ws.map(w=>w.x0)),x1=Math.max(...ws.map(w=>w.x1));
      for(const u of L.slice(n+1,n+3)){if(u.page!==l.page||l.y-u.y>7*Math.max(l.h,u.h))break;
        const hit=u.words.filter(w=>w.x1>x0-l.h&&w.x0<x1+l.h);if(!hit.length)continue;const t=hit.map(w=>w.s).join(' ');
        if([...t.matchAll(TITLE.account)].length||[...t.matchAll(TITLE.branch)].length)break;
        const w=VALUE[h.k](t);if(w)put(h.k,w,l.text+' / '+u.text);break}}
    });
  /* the bank by its name, when there is no code. Only when one bank is named */
  if(!out.bank.length){const by=new Map();for(const l of L){if(!/בנק|טפחות|דיסקונט/.test(l.text))continue;const c=MosditBanks.code(l.text.replace(/\d/g,' '));if(c&&!by.has(c))by.set(c,l.text)}
    for(const [c,t] of by)put('bank',String(c),t)}
  return out}

/* ---- the file: PDF, also scanned, or a photo ---- */
async function read(file,progress){
  const R=MosditReaders,buf=await R.bytes(file),b=new Uint8Array(buf.slice(0,4)),img=b[0]===0xFF&&b[1]===0xD8||b[0]===0x89&&b[1]===0x50;
  if(R.kind(buf)==='pdf'){const l=await R.pdfLines(buf,{scan:true,progress});const s=l.scanned.length>0;
    if(l.length&&l[l.length-1].page>MAXPAGES)throw R.fail('long',`הקובץ ארוך מ-${MAXPAGES} עמודים, וזה לא נראה כמו אישור ניהול חשבון.`);return {...find(l),scanned:s}}
  if(!img)throw R.fail('type','אפשר לקרוא קובץ PDF או תמונה (JPG או PNG).');
  let ocr;const pic=await createImageBitmap(file).catch(()=>{throw R.fail('bad','לא ניתן לקרוא את התמונה.')});
  if(progress)progress(1,1);
  try{ocr=await MosditOcr.open()}catch(e){pic.close();throw R.fail('ocr','לא הצלחתי לטעון את זיהוי הטקסט. בדקו את החיבור לרשת ונסו שוב.')}
  try{const k=Math.min(3,2300/Math.max(pic.width,pic.height)),c=document.createElement('canvas');c.width=Math.round(pic.width*k);c.height=Math.round(pic.height*k);
    const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(pic,0,0,c.width,c.height);
    const items=(await ocr.page(c)).map(i=>({...i,y:c.height-i.y}));c.width=c.height=0;return {...find(R.toLines(items,1)),scanned:true}}
  finally{pic.close();ocr.close()}}

/* ---- screen ---- */
const FIELDS=[['name','שם'],['id','מספר מזהה'],['bank','בנק'],['branch','סניף'],['account','מספר חשבון'],['iban','IBAN']];
/* el: where to draw. o.esc; o.card(): the details in the form now, with .edit when an existing card is open;
   o.apply(values): moves the approved details to the form */
function panel(el,o){
  const {esc}=o;let turn=0;
  el.innerHTML=`<h2>מילוי מאישור ניהול חשבון</h2><label class="f">אישור מהבנק: PDF, גם סרוק, או תמונה<input id="bf" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"></label>
   <p class="note">הקובץ נקרא בדפדפן. הוא לא נשלח ולא נשמר, ושום פרט לא נכנס לכרטיס לפני שמסמנים אותו.</p><div id="bm" role="status"></div><div id="br"></div>`;
  const $=s=>el.querySelector(s),say=t=>{$('#bm').textContent=t};
  $('#bf').onchange=async e=>{const f=e.target.files[0],my=++turn;$('#br').innerHTML='';if(!f)return say('');say('קורא את הקובץ…');let r;
    const live=()=>el.isConnected&&my===turn;
    try{r=await read(f,(n,of)=>{if(live())say(`הקובץ סרוק. מזהה טקסט, עמוד ${n} מתוך ${of}. זה לוקח עד דקה…`)})}catch(er){if(live())say(er.user||'לא ניתן לקרוא את הקובץ. אפשר למלא את הפרטים ביד.');return}
    if(live()){e.target.value='';review(r)}};
  const show=(k,v)=>k==='bank'?`${v} ${MosditBanks.CODES[v]||''}`:v;
  function review(r){const got=FIELDS.filter(([k])=>r[k].length),miss=FIELDS.filter(([k])=>!r[k].length&&k!=='iban').map(x=>x[1]);
    if(!got.length)return say('לא נמצאו בקובץ פרטי חשבון. אפשר למלא אותם ביד.');
    const c=o.card(),same=x=>MosditValidate.israeliId(x)&&plain(x),other=c.edit&&r.id.length&&same(c.id)&&!r.id.some(x=>plain(x.v)===plain(c.id)),W=[];
    if(other)W.push(`המספר המזהה באישור שונה מהמספר בכרטיס של ${c.name}. ייתכן שהאישור שייך למישהו אחר.`);
    if(r.badIban)W.push('נמצא IBAN שספרות הביקורת שלו לא מתאימות, ולכן הוא לא מוצע. ייתכן שזו טעות בזיהוי, וייתכן שהמסמך שגוי.');
    if(r.scanned)W.push(r.iban.length?'הקובץ סרוק. ה-IBAN עבר את בדיקת הספרות, ואת שאר הפרטים צריך להשוות לאישור.':'הקובץ סרוק, וספרה יכולה להיקרא לא נכון. השוו כל מספר לאישור.');
    say('');
    $('#br').innerHTML=`<h3 id="bh" tabindex="-1">מה נמצא באישור</h3>${W.map(x=>`<p><b>לבדוק:</b> ${esc(x)}</p>`).join('')}<p class="note">משווים כל פרט לאישור, ומסמנים את מה שנכון.</p>
     <ul class="bdoc">${got.map(([k,n])=>{const l=r[k],many=l.length>1;return `<li><label class="check"><input type="checkbox" data-bk="${k}"><span>${n}${many?'':`: <b><bdi>${esc(show(k,l[0].v))}</bdi></b>`}</span></label>
       ${many?`<label class="f">נמצאו ${l.length} ערכים, בחרו אחד<select data-bv="${k}"><option value="">בחירה</option>${l.map((x,i)=>`<option value="${i}">${esc(show(k,x.v))}</option>`).join('')}</select></label>`:''}
       <small>${many?l.map(x=>`<span><bdi>${esc(show(k,x.v))}</bdi>, מהשורה: ${esc(x.line)}</span>`).join(''):`<span>מהשורה: ${esc(l[0].line)}</span>`}</small></li>`}).join('')}</ul>
     ${miss.length?`<p class="note">לא נמצאו: ${esc(miss.join(', '))}. ממלאים ביד.</p>`:''}
     <p class="note">גם אישור שנראה אמיתי יכול להיות מזויף. אם החשבון של מוטב קיים משתנה, המערכת תבקש לאמת בטלפון גם כשיש אישור.</p>
     <p id="bx" role="alert"></p><div class="row"><button class="btn" type="button" id="ba">העברת מה שסימנתי לטופס</button><button class="btn g" type="button" id="bc">ביטול</button></div>`;
    el.querySelectorAll('[data-bv]').forEach(s=>s.onchange=()=>{if(!s.value)el.querySelector(`[data-bk=${s.dataset.bv}]`).checked=false});
    $('#bc').onclick=()=>{$('#br').innerHTML='';say('הפרטים מהאישור נמחקו מהדף.')};
    $('#ba').onclick=()=>{const v={},x=$('#bx');x.textContent='';
      for(const i of el.querySelectorAll('[data-bk]:checked')){const k=i.dataset.bk,s=el.querySelector(`[data-bv=${k}]`);
        if(s&&!s.value){x.textContent=`${FIELDS.find(f=>f[0]===k)[1]}: בחרו אחד מהערכים.`;s.focus();return}
        v[k]=r[k][s?+s.value:0].v}
      if(!Object.keys(v).length){x.textContent='סמנו לפחות פרט אחד.';return}
      $('#br').innerHTML='';o.apply(v)};
    $('#bh').focus({preventScroll:true});$('#bh').scrollIntoView({block:'center'})}}
window.MosditBankDoc={find,read,panel};
})();
