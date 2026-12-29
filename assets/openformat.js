/* openformat.js: reads the uniform file ("OPEN FORMAT", BKMVDATA) that every registered bookkeeping program in Israel can make,
   and gives the balance of each account. In the browser only. No screen here.
   Source: the Tax Authority's instructions, version 1.31 (May 2009), sections 2.3 to 2.5, 3.1, 4.1, 4.2, 4.6 and 4.7, still in force
   according to its addition of March 2026. Checked 25/12/2026.
   https://www.gov.il/BlobFolder/service/registration-software-designed-managing-computerized-accounting-system/he/Service_Pages_Income_tax_horaot-131.pdf
   Of the addresses, tax numbers, descriptions and documents in the file, nothing is read. A file that does not add up is
   refused or marked, and never completed by a guess. */
(function(){
"use strict";
/* columns of a record, from 1 and inclusive, as they are printed in the instructions */
const INI={id:[34,48],soft:[65,84],kind:[185,185],business:[215,264],year:[363,366],from:[367,374],to:[375,382],chars:[396,396],cur:[417,419]};
const A100={id:[23,37],mark:[38,45]},Z900={id:[23,37],total:[46,60]};
const B110={code:[23,37],name:[38,87],sort:[88,102],sortname:[103,132],open:[278,292],debit:[293,307],credit:[308,322],f6111:[323,326]},NEED=322;
const B100={date:[157,164],vdate:[165,172],code:[173,187],side:[203,203],sum:[207,221]};
const MARK=/^&(OF\d\.\d\d|\d\.\d\dOF)&$/,MAXALL=400*1024*1024,MAXLINE=4000,MAXACC=1e4,MAXMS=90000;
const R=()=>window.MosditReaders,latin=(b,[a,z])=>{let s='';for(let i=a-1;i<z&&i<b.length;i++)s+=String.fromCharCode(b[i]);return s};
const code4=b=>latin(b,[1,4]),bare=s=>s.replace(/!+$/,'').trim();

/* ---- text ---- */
/* dos: letters at 128 to 154 (CP862). utf8 is not in the instructions, but it is recognised and not read as gibberish */
function letters(lines,chars){let dos=0,win=0,utf=0;
  for(const b of lines)for(let i=37;i<b.length;i++){const c=b[i];if(c===0xd7&&b[i+1]>=0x90&&b[i+1]<=0xaa){utf++;i++}else if(c>=0x80&&c<=0x9a)dos++;else if(c>=0xe0&&c<=0xfa)win++}
  return utf>dos+win?'utf8':dos>win?'dos':win>dos?'win':chars==='2'?'dos':'win'}
const DEC={win:b=>new TextDecoder('windows-1255').decode(b),utf8:b=>new TextDecoder().decode(b),
  dos:b=>{let s='';for(const c of b)s+=c>=0x80&&c<=0x9a?String.fromCharCode(0x5d0+c-0x80):c<0x80?String.fromCharCode(c):'?';return s}};
/* text that was kept in the order of the screen and not of reading: the final letters come first in the words */
const mirrored=L=>{let a=0,z=0;for(const s of L)for(const w of s.split(/[^א-ת]+/))if(w.length>1){if(/^[םןץףך]/.test(w))a++;if(/[םןץףך]$/.test(w))z++}return a>2&&a>z*3};
const turn=s=>[...s].reverse().join('').replace(/[0-9A-Za-z][0-9A-Za-z.,\/%]*/g,x=>[...x].reverse().join('')).replace(/[()]/g,c=>c==='('?')':'(');

/* ---- amounts: a sign, 12 digits, and 2 digits after the point that is not written. In agorot. NaN when it is anything else ---- */
function money(b,at){const s=latin(b,at).trim();if(!s||/^!+$/.test(s))return 0;const m=/^([+-]?)(\d{1,14})$/.exec(s);return m?(m[1]==='-'?-1:1)*Number(m[2])||0:NaN}
const day=s=>{const m=/^((?:19|20)\d\d)(\d\d)(\d\d)$/.exec(s);if(!m)return '';const d=new Date(Date.UTC(+m[1],m[2]-1,+m[3]));return d.getUTCMonth()===m[2]-1&&d.getUTCDate()===+m[3]?`${m[1]}-${m[2]}-${m[3]}`:''};

/* ---- the files ---- */
/* calls line(bytes) for each line of a stream. The file may hold hundreds of thousands of movements, so it is never kept whole */
async function eachLine(stream,line,count){
  const rd=stream.getReader();let keep=null,n=0;
  try{for(;;){const {done,value}=await rd.read();if(done)break;count(value.length);
    let from=0;for(;;){const i=value.indexOf(10,from);if(i<0)break;let b=value.subarray(from,i);
      if(keep){const j=new Uint8Array(keep.length+b.length);j.set(keep);j.set(b,keep.length);b=j;keep=null}
      if(b.length&&b[b.length-1]===13)b=b.subarray(0,-1);if(b.length)line(b);from=i+1}
    if(from<value.length){const b=value.subarray(from),j=new Uint8Array((keep?keep.length:0)+b.length);if(keep)j.set(keep);j.set(b,keep?keep.length:0);keep=j;
      if(keep.length>MAXLINE)throw R().fail('layout','זה לא קובץ במבנה אחיד.')}
    if(++n%64===0)await new Promise(r=>setTimeout(r))}
  if(keep)line(keep[keep.length-1]===13?keep.subarray(0,-1):keep)}finally{rd.cancel().catch(()=>{})}}
async function head(stream){const rd=stream.getReader(),out=new Uint8Array(64);let n=0;
  try{while(n<64){const {done,value}=await rd.read();if(done)break;const b=value.subarray(0,64-n);out.set(b,n);n+=b.length}}finally{rd.cancel().catch(()=>{})}return out.subarray(0,n)}
const what=b=>code4(b)==='A100'&&MARK.test(latin(b,A100.mark))?'data':code4(b)==='A000'&&MARK.test(latin(b,[49,56]))?'ini':'';
const isZip=b=>b[0]===0x50&&b[1]===0x4b&&b[2]===3&&b[3]===4;

/* what is in the chosen files: the data file, and the INI file if it is there. BKMVDATA may be a zip, also inside a zip of the whole folder */
async function gather(files){const out={data:[],ini:[]};
  const look=async(open,deep,get)=>{const b=await head(open()),k=what(b);if(k)out[k].push(open);else if(isZip(b)&&deep<2)await inside(await get(),deep+1)};
  const inside=async(buf,deep)=>{let L;try{L=R().entries(buf)}catch(e){throw e.user?e:R().fail('bad','קובץ ה-ZIP פגום ואי אפשר לפתוח אותו.')}
    for(const f of L.slice(0,300)){if(/\/$/.test(f.name)||/(^|\/)(xl|word|ppt|_rels)\//.test(f.name))continue;
      if(f.locked)throw R().fail('lock','קובץ ה-ZIP מוגן בסיסמה. פתחו אותו במחשב ובחרו את BKMVDATA.TXT.');
      if(f.method&&f.method!==8)throw R().fail('bad','קובץ ה-ZIP דחוס בשיטה שהדפדפן לא קורא. פתחו אותו במחשב ובחרו את BKMVDATA.TXT.');
      await look(()=>f.stream(),deep,async()=>{const P=[],rd=f.stream().getReader();let n=0;for(;;){const {done,value}=await rd.read();if(done)break;if((n+=value.length)>R().MAX){rd.cancel().catch(()=>{});throw R().fail('big','הקובץ גדול מדי. פתחו את ה-ZIP במחשב ובחרו את BKMVDATA.TXT.')}P.push(value)}return new Blob(P).arrayBuffer()})}};
  for(const f of files)await look(()=>f.stream(),0,()=>R().bytes(f));
  return out}
/* is one of these files a uniform file? Reads only the start of each, and the list inside a zip */
async function is(files){try{const g=await gather([].concat(files));return g.data.length+g.ini.length>0}catch(e){return e.code==='lock'}}

/* ---- reading ---- */
/* {accounts:[{code,name,sort,sortname,f6111,open,debit,credit,net}], amounts in shekels, net and open: debit is positive,
    warn:[], confirm:[], name, soft, from, to, year, months, moves} */
async function read(files){
  try{return await readAll([].concat(files))}catch(e){throw e.user?e:R().fail('bad','הקובץ פגום ואי אפשר לקרוא אותו.')}}
async function readAll(files){
  const F=R().fail,{data,ini}=await gather(files);
  if(!data.length)throw ini.length?F('ini','זה קובץ INI, שיש בו רק סיכום. בחרו גם את BKMVDATA, או את שניהם יחד.'):F('layout','זה לא קובץ במבנה אחיד. בתוכנת הנהלת החשבונות מפיקים „קובץ במבנה אחיד”, ובוחרים כאן את BKMVDATA.');
  if(data.length>1||ini.length>1)throw F('many','נבחרו כמה הפקות של מבנה אחיד. בחרו הפקה אחת.');
  let total=0;const end=performance.now()+MAXMS;
  const count=n=>{if((total+=n)>MAXALL)throw F('big','הקובץ גדול מדי. הפיקו קובץ של שנה אחת בלבד.');if(performance.now()>end)throw F('slow','קריאת הקובץ נמשכה יותר מדי זמן, ולכן נעצרה. הפיקו קובץ של שנה אחת בלבד.')};

  const warn=[],confirm=[];let H=null;const listed={};
  if(ini.length)await eachLine(ini[0](),b=>{if(code4(b)==='A000'&&!H)H=b.slice();else{const n=latin(b,[5,19]).trim();if(/^\d+$/.test(n))listed[code4(b)]=+n}},count);

  const cards=[],moves=new Map(),kinds={};let n=0,first=null,last=null,badMove=0,lo='',hi='',vlo='',vhi='';
  await eachLine(data[0](),b=>{const k=code4(b);n++;kinds[k]=(kinds[k]||0)+1;
    if(k==='A100')first=first||b.slice();else if(k==='Z900')last=b.slice();
    else if(k==='B110'){if(cards.length>=MAXACC)throw F('big','בקובץ יותר מ-10,000 חשבונות. הפיקו קובץ של מוסד אחד.');cards.push(b.slice())}
    else if(k==='B100'){const s=latin(b,B100.side),v=money(b,B100.sum),d=day(latin(b,B100.date)),w=day(latin(b,B100.vdate));
      if(s!=='1'&&s!=='2'||isNaN(v)||b.length<B100.sum[1]){badMove++;return}
      if(d){if(!lo||d<lo)lo=d;if(d>hi)hi=d}if(w){if(!vlo||w<vlo)vlo=w;if(w>vhi)vhi=w}
      const c=latin(b,B100.code).trim();let m=moves.get(c);if(!m)moves.set(c,m={d:0,c:0});m[s==='1'?'d':'c']+=v}},count);

  /* a file that was cut in the middle still looks good, so the closing record is a condition */
  if(!last)throw F('cut','הקובץ קטוע: חסרה בו רשומת הסיום. הפיקו אותו שוב, או העתיקו אותו מחדש.');
  const say=Number(latin(last,Z900.total));
  if(latin(first,A100.id)!==latin(last,Z900.id)||H&&latin(H,INI.id)!==latin(first,A100.id))throw F('mix','הקבצים לא שייכים לאותה הפקה. בחרו את BKMVDATA ואת INI מאותה תיקייה.');
  if(say!==n)warn.push(`לפי רשומת הסיום יש בקובץ ${say.toLocaleString('he-IL')} רשומות, ונקראו ${n.toLocaleString('he-IL')}. ייתכן שחסרים חשבונות.`);
  else if(H&&(listed.B110||0)!==cards.length)warn.push(`לפי קובץ INI יש ${listed.B110||0} חשבונות, ונקראו ${cards.length}.`);
  const chars=H?latin(H,INI.chars):'',enc=letters(cards.length?cards:[],chars),dec=DEC[enc];
  if(!cards.length)throw F('empty',H&&latin(H,INI.kind)==='1'?'הקובץ הופק מהנהלת חשבונות חד-צידית, ואין בו חשבונות עם יתרות.':'אין בקובץ חשבונות. ייתכן שהוא הופק מתוכנה לחשבוניות בלבד. צריך קובץ מתוכנת הנהלת החשבונות.');

  /* in UTF-8 a letter takes two bytes. Some programs count letters and some count bytes, and the length of the line tells which */
  const field=(b,at)=>bare(dec(b.subarray(at[0]-1,at[1]))),wide=enc==='utf8'?b=>{const t=dec(b);if(t.length<NEED||b.length===376)return b;const o=new Uint8Array(t.length);for(let i=0;i<t.length;i++){const c=t.charCodeAt(i);o[i]=c<128?c:c>=0x5d0&&c<=0x5ea?c-0x5d0+0xe0:63}return o}:null;
  let bad=0,twice=0;const by=new Map();
  for(let b of cards){let f=field;if(wide){const w=wide(b);if(w!==b){b=w;f=(x,at)=>bare(DEC.win(x.subarray(at[0]-1,at[1])))}}
    const key=latin(b,B110.code).trim(),a={key,code:f(b,B110.code),name:f(b,B110.name),sort:f(b,B110.sort),sortname:f(b,B110.sortname),f6111:latin(b,B110.f6111).trim().replace(/^0+$/,''),o:money(b,B110.open),d:money(b,B110.debit),c:money(b,B110.credit)};
    if(b.length<NEED||!key||[a.o,a.d,a.c].some(isNaN)){bad++;continue}
    const was=by.get(key);if(was){twice++;was.o+=a.o;was.d+=a.d;was.c+=a.c}else by.set(key,a)}
  if(!by.size)throw F('layout','אי אפשר לקרוא את יתרות החשבונות בקובץ.');
  const L=[...by.values()];
  if(bad)warn.push(`${bad===1?'חשבון אחד לא נקלט':bad+' חשבונות לא נקלטו'}, כי הרשומה קצרה מדי או שהסכום בה לא ברור.`);
  if(twice)warn.push(`${twice===1?'חשבון אחד מופיע':twice+' חשבונות מופיעים'} יותר מפעם אחת, כנראה לפי סניפים. הסכומים חוברו.`);
  if(mirrored(L.flatMap(a=>[a.name,a.sortname]))){for(const a of L)for(const k of ['name','sort','sortname'])if(/[א-ת]/.test(a[k]))a[k]=turn(a[k]);confirm.push('שמות החשבונות היו כתובים בקובץ הפוך, והסדר תוקן. בדקתי שהשמות נכונים')}

  /* The instructions write total credit with a minus, and some programs without. One rule for the whole file: the one that agrees
     with the movements, and otherwise the one by which the file balances. When neither tells, the instructions decide. */
  const own=L.filter(a=>a.c),moved=[...moves.keys()].some(k=>by.has(k)),near=(x,y)=>Math.abs(x-y)<1;
  const fit=s=>own.filter(a=>near(s*a.c,(moves.get(a.key)||{c:0}).c)).length,gap=s=>Math.abs(L.reduce((t,a)=>t+a.o+a.d-s*a.c,0));
  let s=-1;const m=[fit(-1),fit(1)];
  if(own.length){if(moved&&m[0]!==m[1])s=m[1]>m[0]?1:-1;else if(gap(1)<gap(-1))s=1;else if(gap(1)===gap(-1)&&own.every(a=>a.c>0))s=1}
  let off=0,alone=0;const accounts=L.map(a=>{const c=s*a.c||0;if(moved){const v=moves.get(a.key)||{d:0,c:0};if(!near(v.d,a.d)||!near(v.c,c))off++}
    return{code:a.code,name:a.name||'חשבון בלי שם',sort:a.sort,sortname:a.sortname,f6111:a.f6111,open:a.o/100,debit:a.d/100,credit:c/100,net:(a.o+a.d-c)/100}});
  moves.forEach((v,k)=>{if(!by.has(k))alone++});
  if(off)warn.push(`ב-${off===1?'חשבון אחד':off+' חשבונות'} הסיכום לא שווה לתנועות שבקובץ. נקלט הסיכום.`);
  if(alone)warn.push(`${alone===1?'חשבון אחד מופיע':alone+' חשבונות מופיעים'} בתנועות ולא ברשימת החשבונות, ולכן לא נקלטו.`);
  if(badMove)warn.push(`${badMove===1?'תנועה אחת לא ברורה':badMove+' תנועות לא ברורות'}, ולכן ההשוואה לתנועות חלקית.`);
  const left=Math.round(accounts.reduce((t,a)=>t+a.net*100,0))/100;
  if(left)warn.push(`הקובץ לא מאוזן: ההפרש בין חובה לזכות הוא ${Math.abs(left).toLocaleString('he-IL')}.`);
  const cur=H?latin(H,INI.cur).trim():'';if(cur&&!/^(ILS|NIS|!+)$/i.test(cur))warn.push(`הסכומים בקובץ במטבע ${/^[A-Z]{3}$/i.test(cur)?cur.toUpperCase():'אחר'}, ולא בשקלים.`);

  /* the period: from the INI file, and without it from the movements */
  let from=H?day(latin(H,INI.from)):'',to=H?day(latin(H,INI.to)):'',year=H?+latin(H,INI.year)||0:0;
  if(!(from&&to)&&year>1990&&year<2100){from=year+'-01-01';to=year+'-12-31'}
  if(!(from&&to)){from=vlo||lo;to=vhi||hi;if(to)confirm.push(`התקופה נקבעה לפי התנועות: ${from.split('-').reverse().join('/')} עד ${to.split('-').reverse().join('/')}. בדקתי שזו התקופה הנכונה`)}
  const months=from&&to?(+to.slice(0,4)-+from.slice(0,4))*12+ +to.slice(5,7)-+from.slice(5,7)+1:0;
  if(months>12)warn.push('הקובץ מכסה יותר משנה אחת, ולכן ההכנסות וההוצאות הן של כל התקופה. הפיקו קובץ של שנה אחת.');
  return{accounts,warn,confirm,name:H?bare(DEC[letters([H],chars)](H.subarray(INI.business[0]-1,INI.business[1]))):'',soft:H?bare(DEC[letters([H],chars)](H.subarray(INI.soft[0]-1,INI.soft[1]))):'',
    from,to,year:to?+to.slice(0,4):0,months,moves:kinds.B100||0,ini:!!H}}

window.MosditOpenFormat=Object.freeze({is,read});
})();
