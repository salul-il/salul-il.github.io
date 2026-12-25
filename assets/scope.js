/* scope.js: which body (an institution, or the association that owns it) and which year the user works on now (M-084).
   Chosen in the top bar. Every calculation saved from then on carries the choice, and the lists of saved calculations show
   only what belongs to it. The choice itself is kept in this browser only (LocalFiles note 'scope').
   A saved calculation has inst + amuta (or amuta alone) and year: 's2027' is a school year by its ending year, 't2026' a tax year.
   Rows saved before this existed have none of them, and appear under "ללא שיוך". */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const NOTE='scope',NONE='-',C=()=>window.MosditCohort;
/* screens whose data is one set for the whole browser, not kept per institution */
const SHARED=['ofek','vacation'];
let S={body:'',year:''},uid=null,app=null,gen=0,drawn='',eye=null,live=null;

/* the institutions of the license, and those that share their documents list with the user. The admin has no license, so: those that have a documents list */
function insts(){const p=window.MosditAuth&&MosditAuth.profile()||{},l=(p.institutions||[]).map(i=>({code:String(i.code),name:i.name||'',amuta:String(i.amuta||''),amuta_name:i.amuta_name||''}));
  if(MosditAuth.isAdmin())(app?app.items():[]).forEach(x=>{if(x.kind==='docs'&&x.inst&&!l.some(i=>i.code===x.inst))l.push({code:x.inst,name:x.name||'',amuta:'',amuta_name:''})});
  MosditShared.docs.orgs('institution').forEach(o=>{if(o.no&&!l.some(i=>i.code===o.no))l.push({code:o.no,name:o.name,amuta:'',amuta_name:''})});return l}
const owners=()=>{const o=new Map();insts().forEach(i=>{if(i.amuta&&!(o.get(i.amuta)))o.set(i.amuta,i.amuta_name)});return [...o]};
const instName=c=>(insts().find(i=>i.code===c)||{}).name||'מוסד '+c;
const ownerName=a=>(owners().find(o=>o[0]===a)||[])[1]||'עמותה או חברה '+a;
const yearName=y=>!y?'':y[0]==='s'?C().HEB[y.slice(1)]||'':'שנת מס '+y.slice(1);
function years(){const now=new Date(),s=C().schoolYear(now),t=now.getFullYear(),has=(k,n)=>(app?app.items():[]).map(x=>x.kind==='calc'&&x.year||'').filter(y=>y[0]===k).map(y=>+y.slice(1)).concat(n);
  const up=l=>[...new Set(l)].sort((a,b)=>b-a);
  return {school:up(has('s',[s+1,s,s-1,s-2,s-3])).filter(y=>C().HEB[y]),tax:up(has('t',[t+1,t,t-1,t-2,t-3]))}}

/* ---------- the choice, and what it means for one saved row ---------- */
const bodyOf=x=>x.inst?'i:'+x.inst:x.amuta?'a:'+x.amuta:'';
function fits(x,s=S){
  const b=!s.body||(s.body===NONE?!x.inst&&!x.amuta:s.body[0]==='i'?x.inst===s.body.slice(2):x.amuta===s.body.slice(2)||!!x.inst&&insts().some(i=>i.code===x.inst&&i.amuta===s.body.slice(2)));
  return b&&(!s.year||(s.year===NONE?!x.year:x.year===s.year))}
function tagOf(s){const o={},v=s.body.slice(2);
  if(s.body[0]==='i'){o.inst=v;const a=(insts().find(i=>i.code===v)||{}).amuta;if(a)o.amuta=a}else if(s.body[0]==='a')o.amuta=v;
  if(s.year&&s.year!==NONE)o.year=s.year;return o}
const label=x=>[x.inst?instName(x.inst):x.amuta?ownerName(x.amuta):'',yearName(x.year)].filter(Boolean).join(', ');

/* ---------- lists that a screen keeps in this browser ---------- */
/* An item of a list (a version of the timetable, a staff member, a bank account, a list of parents) carries the same inst and
   amuta as a saved calculation, and no year. An item from before this existed has none: it is never deleted and never assigned
   by itself, and the user assigns it on the screen. With one institution there is nothing to tell apart, so it shows as usual. */
const one=()=>insts().length<2,chosen=()=>/^[ia]:/.test(S.body);
const mine=x=>fits(x,{body:S.body,year:''})||chosen()&&one()&&!bodyOf(x);
const mark=()=>tagOf({body:S.body,year:''});
/* what a file or a saved note may hold in these two fields */
const kept=x=>{const o={};for(const k of ['inst','amuta'])if(x&&typeof x[k]==='string'&&/^[\w-]{1,20}$/.test(x[k]))o[k]=x[k];return o};
const setTo=(x,tag)=>{delete x.inst;delete x.amuta;return Object.assign(x,kept(tag))};
/* the body of one item and a button that changes it. own(el, find, save) makes the buttons under el work: find(id) is the item */
const ownLine=(id,name,x)=>insts().length||bodyOf(x)?`<div class="note noprint">שיוך: ${esc(label(kept(x))||'ללא שיוך')} <button class="link" type="button" data-own="${esc(id)}" aria-label="שינוי השיוך: ${esc(name)}">שינוי</button></div>`:'';
function own(el,find,save){el.querySelectorAll('[data-own]').forEach(b=>b.onclick=()=>{const x=find(b.dataset.own);if(x)assign(b.parentNode,x,v=>{setTo(x,v);save()},true)})}
/* What is not shown because it belongs to no body: how many there are, a button that assigns all of it to the chosen one (asks first), and a button for each.
   L: [{x: the item, name}], what: [one, many, 'מוצגת' when the word is feminine] */
function loose(L,what){L=chosen()&&!one()?L.filter(o=>!bodyOf(o.x)):[];if(!L.length)return '';const to=label(mark());
  return `<div class="panel sec noprint" data-loose><details><summary>${L.length===1?`${what[0]} בלי שיוך לא ${what[2]||'מוצג'} כאן`:`${L.length} ${what[1]} בלי שיוך לא מוצגים כאן`}</summary><p class="note">דבר לא נמחק. אפשר לשייך כל אחד, או לראות הכול בבחירה „כל הגופים” בראש המסך.</p><ul class="vlist">${L.map((o,i)=>`<li>${esc(o.name)} <button class="btn g" type="button" data-take="${i}" aria-label="שיוך ${esc(o.name)} ל${esc(to)}">שיוך ל${esc(to)}</button></li>`).join('')}</ul></details>${L.length>1?`<div class="row"><button class="btn g" type="button" data-take="all" data-ask="${esc(what[1])}" data-askq="לשייך ${L.length} ${esc(what[1])} ל${esc(to)}?" data-asky="שיוך">שיוך הכול ל${esc(to)}</button></div>`:''}</div>`}
function take(el,L,save){L=L.filter(o=>!bodyOf(o.x));el.querySelectorAll('[data-take]').forEach(b=>b.onclick=()=>{const l=b.dataset.take==='all'?L:[L[+b.dataset.take]].filter(Boolean);if(l.length&&chosen()){l.forEach(o=>setTo(o.x,mark()));save()}})}
/* For a screen that can show one body only: the bodies that have something in the list, as buttons that choose them */
const bodies=l=>[...new Set(l.map(bodyOf))];
const ask=l=>`<div class="empty"><p>יש כאן נתונים של כמה גופים, והמסך הזה מציג גוף אחד בכל פעם. את מי להציג?</p><div class="row">${bodies(l).map(b=>`<button class="btn g" type="button" data-body="${esc(b||NONE)}">${esc(b?label(b[0]==='i'?{inst:b.slice(2)}:{amuta:b.slice(2)}):'ללא שיוך')}</button>`).join('')}</div></div>`;

/* ---------- the body and the year in the top bar ---------- */
const opt=(v,n,cur)=>`<option value="${esc(v)}" ${v===cur?'selected':''}>${esc(n)}</option>`,group=(n,l)=>l.length?`<optgroup label="${n}">${l.join('')}</optgroup>`:'';
const bodyOpts=(cur,first)=>first+group('עמותות וחברות',owners().map(([a])=>opt('a:'+a,ownerName(a),cur)))+group('מוסדות',insts().map(i=>opt('i:'+i.code,i.name?i.name+' ('+i.code+')':instName(i.code),cur)));
const yearOpts=(cur,first)=>{const y=years();return first+group('שנת לימודים',y.school.map(n=>opt('s'+n,C().HEB[n],cur)))+group('שנת מס',y.tax.map(n=>opt('t'+n,'שנת מס '+n,cur)))};
const known=()=>{if(S.body&&S.body!==NONE&&!(S.body[0]==='i'?insts().some(i=>'i:'+i.code===S.body):owners().some(o=>'a:'+o[0]===S.body)))S.body='';
  if(S.year&&S.year!==NONE&&!yearName(S.year))S.year=''};
function draw(){const box=document.querySelector('#ctx');if(!box||!app)return;known();
  const now=!insts().length?'בחירת גוף':bodyName(S.body),h=(insts().length||mayAdd()?`<button type="button" id="ctxBody" value="${esc(S.body)}" aria-haspopup="dialog" aria-label="${insts().length?'מוסד או עמותה: ':''}${esc(now)}"><span>${esc(now)}</span></button>`:'')+
    `<select id="ctxYear" aria-label="שנת לימודים או שנת מס">${yearOpts(S.year,opt('','כל השנים',S.year)+opt(NONE,'ללא שיוך לשנה',S.year))}</select>`;
  if(h===drawn&&box.firstChild)return;const f=box.contains(document.activeElement)&&document.activeElement.id;
  drawn=h;box.innerHTML=h;box.querySelector('#ctxYear').onchange=e=>set({year:e.target.value},'ctxYear');const b=box.querySelector('#ctxBody');if(b)b.onclick=pick;
  if(f&&box.querySelector('#'+f))box.querySelector('#'+f).focus()}
/* The list of bodies opens as a dialog, because a list of the browser cannot be searched. */
const bodyName=v=>!v?'כל הגופים':v===NONE?'ללא שיוך לגוף':label(v[0]==='i'?{inst:v.slice(2)}:{amuta:v.slice(2)});
/* An admin has no license, so has no institutions until one is added on the documents screen. Without a button here nobody would know */
const mayAdd=()=>{const p=window.MosditAuth&&MosditAuth.profile();return !!p&&(MosditAuth.isAdmin()||p.max_institutions>0&&MosditLicense.valid(p))};
let list=null;
function pick(){if(list)return;const d=list=document.createElement('dialog'),item=e=>`<button type="button" class="pk-i" data-v="${esc(e.v)}"${e.v===S.body?' aria-current="true"':''}>${esc(e.title)}${e.note?`<small>${esc(e.note)}</small>`:''}</button>`;
  const some=insts().length>0,G=[['',[{v:'',title:bodyName(''),more:''},{v:NONE,title:bodyName(NONE),more:''}]],
    ['עמותות וחברות',owners().map(([a])=>({v:'a:'+a,title:ownerName(a),note:a,more:a}))],
    ['מוסדות',insts().map(i=>({v:'i:'+i.code,title:instName(i.code),note:[i.code,i.amuta&&ownerName(i.amuta)].filter(Boolean).join(' · '),more:[i.code,i.amuta,i.amuta&&ownerName(i.amuta)].join(' ')}))]];
  d.className='pick bodies';d.setAttribute('aria-labelledby','cbh');
  d.innerHTML=`<div class="pk-t"><h2 id="cbh">בחירת גוף</h2><button type="button" class="pk-x" data-close aria-label="סגירה">×</button>${some?'<input type="search" id="cbq" placeholder="שם, סמל מוסד או מספר עמותה" aria-label="חיפוש ברשימת הגופים" maxlength="100" autocomplete="off">':''}</div>`+
    (some?'<div id="cbl"></div><p class="vh" id="cbn" role="status"></p>':`<p>עוד לא נוספו מוסדות, ולכן אין במה לבחור. אחרי שמוסיפים מוסד הוא מופיע כאן, וכל מה ששומרים נרשם תחתיו.</p><p><a class="btn" href="#${MosditAuth.isAdmin()?'docs':'license'}">להוספת מוסד</a></p>`);
  const q=d.querySelector('#cbq'),all=()=>[...d.querySelectorAll('.pk-i')],draw=()=>{const t=q.value.trim(),L=G.map(([n,l])=>[n,t?MosditSearch.find(l,t):l]).filter(g=>g[1].length),n=L.reduce((s,g)=>s+g[1].length,0);
    d.querySelector('#cbl').innerHTML=L.map(([n,l])=>`<div class="pk-l"${n?` role="group" aria-label="${n}"><b aria-hidden="true">${n}</b>`:'>'}${l.map(item).join('')}</div>`).join('')||'<p class="note">לא נמצא גוף מתאים. אפשר לחפש לפי חלק מהשם או לפי מספר.</p>';
    d.querySelector('#cbn').textContent=!t?'':n===1?'נמצא גוף אחד':n?`נמצאו ${n} גופים`:'לא נמצא גוף מתאים'};
  const choose=v=>{d.close();if(v!==S.body)set({body:v},'ctxBody')};
  d.addEventListener('close',()=>{d.remove();list=null;const b=document.querySelector('#ctxBody');if(b)b.focus({preventScroll:true})});
  d.addEventListener('click',e=>{const t=e.target.closest('button,a');if(e.target===d||t&&('close' in t.dataset||t.href))d.close();else if(t)choose(t.dataset.v)});
  /* the arrows go over the list, and Enter in the search takes the first one that was found */
  d.addEventListener('keydown',e=>{const l=all(),i=l.indexOf(document.activeElement),step={ArrowDown:1,ArrowUp:-1}[e.key];
    if(step&&l.length){e.preventDefault();const to=i+step;if(to<0&&q)q.focus();else (l[Math.min(to,l.length-1)]||l[0]).focus()}
    else if(e.key==='Enter'&&document.activeElement===q){e.preventDefault();if(q.value.trim()&&l.length)choose(l[0].dataset.v)}});
  if(q){q.oninput=draw;draw()}
  document.querySelector('#app').append(d);d.showModal();
  /* a phone would open its keyboard over the list, so there the search waits for a touch */
  const c=d.querySelector('[aria-current]');if(q&&matchMedia('(hover:hover)').matches)q.focus();else if(c)c.focus({preventScroll:true});if(c)c.scrollIntoView({block:'nearest'})}
/* a screen that opens again on the choice may hold typing that was not saved: app.hold asks first, and may put the choice back */
function set(ch,focus){const go=()=>apply(ch,focus);if(app.hold&&app.hold(go,()=>{drawn='';draw()}))return;go()}
function apply(ch,focus){Object.assign(S,ch);if(uid)LocalFiles.setNote(uid,NOTE,S).catch(()=>{});
  draw();app.changed();if(live&&live.box.isConnected)live.draw();const el=focus&&document.querySelector('#'+focus);if(el)el.focus({preventScroll:true})}

/* the choices for what one row belongs to. '' when the user has no institutions. A body that is no longer in the license stays */
function bodyOptions(x){const b=bodyOf(x);if(!insts().length)return '';
  return bodyOpts(b,opt('','ללא שיוך',b)+(b&&!bodyOpts(b,'').includes(' selected')?opt(b,label({...x,year:''}),b):''))}
/* ---------- changing what one saved calculation belongs to ---------- */
/* bodyOnly: the item has no year */
function assign(li,x,save,bodyOnly){if(li.querySelector('.assign'))return li.querySelector('.assign').remove();
  const d=document.createElement('div'),b=bodyOf(x);
  d.className='assign fl';d.innerHTML=(insts().length?`<label class="f">מוסד או עמותה<select data-k="body">${bodyOptions(x)}</select></label>`:'')+
    (bodyOnly?'':`<label class="f">שנה<select data-k="year">${yearOpts(x.year||'',opt('','ללא שיוך',x.year||''))}</select></label>`)+`<button class="btn g" type="button">שמירת השיוך</button>`;
  li.appendChild(d);d.querySelector('select').focus();
  d.querySelector('button').onclick=()=>{const v=k=>{const e=d.querySelector(`[data-k=${k}]`);return e?e.value:k==='body'?b:x.year||''},{inst,amuta,year,...rest}=x;
    save({...rest,...(v('body')===b?{...(inst?{inst}:{}),...(amuta?{amuta}:{})}:{}),...tagOf({body:v('body')===b?'':v('body'),year:v('year')})})}}

/* ---------- which institution a calculation on the screen is saved under ---------- */
/* For a screen whose result always belongs to one institution. An institution chosen in the top bar decides. When the top bar
   shows all bodies, or one association, box gets a list: the institution of the file, or the only one there is, is already
   chosen, and otherwise the user has to choose before saving. box stays empty when there are no institutions.
   Returns {file(code): the institution code in the name of the file, use(inst): choose, tag(): what to save, or null when a choice is missing}. */
function target(box){
  let picked=null,code='';                            // picked: null = not chosen by the user, '' = without an institution
  const can=()=>S.body===NONE?[]:insts().filter(i=>S.body[0]==='i'?i.code===S.body.slice(2):S.body[0]==='a'?i.amuta===S.body.slice(2):true);
  const byFile=()=>insts().find(i=>i.code===code),nm=i=>i.name?`${i.name} (${i.code})`:instName(i.code);
  const now=()=>{const l=can(),f=byFile();if(S.body[0]==='i')return S.body.slice(2);if(S.body===NONE)return '';
    if(picked!==null&&(picked===''||l.some(i=>i.code===picked)))return picked;
    return f&&l.some(i=>i.code===f.code)?f.code:l.length===1?l[0].code:l.length?null:''};
  const draw=()=>{const l=can(),f=byFile(),c=now(),own=S.body[0]==='i',focus=box.contains(document.activeElement);
    if(!insts().length)return void(box.innerHTML='');
    const warn=f&&c!==null&&c!==f.code?`לפי שם הקובץ, הוא של ${nm(f)}. ודאו שהמוסד נכון.`:'';
    box.innerHTML=(own||S.body===NONE||!l.length?`<p class="note">${c?`החישוב יישמר תחת ${esc(nm(insts().find(i=>i.code===c)||{code:c}))}.`:'החישוב יישמר בלי מוסד.'} לשינוי: הרשימה בראש המסך.</p>`
      :`<label class="f">המוסד של החישוב<select>${c===null?'<option value="?" selected>בחרו מוסד</option>':''}${l.map(i=>opt(i.code,nm(i),c)).join('')}${opt('','בלי מוסד',c)}</select></label>`)+
      `<p class="note" role="status">${warn?`<b>${esc(warn)}</b>`:esc((f&&c===f.code&&picked===null&&!own?'המוסד זוהה לפי שם הקובץ.':''))}</p>`;
    const s=box.querySelector('select');if(s){s.onchange=()=>{if(s.value!=='?'){picked=s.value;draw()}};if(focus)s.focus()}};
  live={box,draw};draw();
  return {file(v){code=String(v||'').replace(/^0+/,'');draw()},use(v){picked=v&&insts().some(i=>i.code===v)?v:null;draw()},
    tag(){const c=now();if(c===null){const s=box.querySelector('select');if(s)s.focus();return null}
      return tagOf({body:c?'i:'+c:S.body[0]==='a'?S.body:'',year:S.year})}}}

/* ---------- a line on the screens that are not split by institution ---------- */
/* A list that is held in the page and kept in the user's own file (payments, pupils) belongs to one body as a whole.
   FILE: {screen: () => {x: what carries the body, empty}} */
const FILE={payments:()=>MosditPayments.owner(),students:()=>MosditStudents.owner()};
function fileLine(m,id){const o=FILE[id](),old=m.querySelector('[data-file]'),h=m.querySelector('.lead')||m.querySelector('h1');if(old)old.remove();if(!o||!h)return;
  if(o.empty)setTo(o.x,mark());                       // nothing in it yet: what is added now belongs to the chosen body
  const b=bodyOf(o.x),to=label(mark());if(o.empty||!insts().length&&!b||one()&&!b)return;
  const p=document.createElement('div');p.dataset.file='1';p.className='noprint';
  p.innerHTML=(chosen()&&b&&!mine(o.x)?`<p class="warnline" role="status">הרשימה הפתוחה כאן שייכת ל${esc(label(kept(o.x)))}, ולא ל${esc(to)}. כדי לעבור, פותחים את הקובץ המוצפן של ${esc(to)}.</p>`:'')+ownLine('file','הרשימה הפתוחה',o.x);
  h.after(p);own(p,()=>o.x,()=>{o.touch();fileLine(m,id)})}
function watch(m,id){if(eye)eye.disconnect();if(FILE[id])fileLine(m,id);
  const line=()=>{const old=m.querySelector('[data-shared]'),on=SHARED.includes(id)&&/^[ia]:/.test(S.body)&&insts().length>1,h=m.querySelector('.lead')||m.querySelector('h1');
    if(old&&!on)return old.remove();if(old||!on||!h)return;
    const p=document.createElement('p');p.className='note noprint';p.dataset.shared='1';p.textContent='הנתונים במסך הזה משותפים לכל המוסדות שלך בדפדפן הזה. הבחירה בראש המסך משפיעה כאן רק על מה שנשמר בתיק.';h.after(p)};
  eye=new MutationObserver(line);eye.observe(m,{childList:true});line()}

/* The same names for a board that shows the record of one institution from the server: there is nothing to tell apart in it */
const none=name=>({mark:()=>({}),kept:()=>({}),bodyOf:()=>'',bodies:()=>[],mine:()=>true,split:()=>false,own(){},ownLine:()=>'',loose:()=>'',take(){},instName:()=>name,names:()=>[name]});
window.MosditScope=Object.freeze({none,
  /* a: {items(): every saved row, changed(): called after the user chose something else} */
  async start(a){const g=++gen;app=a;S={body:'',year:''};uid=null;drawn='';
    try{if(!LocalFiles.available())return;const u=await Backend.uid(),d=await LocalFiles.getNote(u,NOTE);if(g!==gen)return;uid=u;if(d&&typeof d==='object')S={body:String(d.body||''),year:String(d.year||'')}}catch(e){}},
  stop(){gen++;app=null;uid=null;S={body:'',year:''};drawn='';if(eye)eye.disconnect();live=null;if(list)list.close();const b=document.querySelector('#ctx');if(b)b.innerHTML=''},
  draw,watch,assign,mine,mark,kept,own,ownLine,loose,take,bodies,ask,bodyOf,chosen,insts,split:()=>!!S.body&&!one(),name:()=>label(mark())||'ללא שיוך לגוף',choose:body=>set({body}),
  target,fits:x=>fits(x),tag:()=>tagOf(S),label,names:()=>insts().map(i=>i.name).filter(Boolean),bodyOptions,
  /* {inst, amuta} of a choice of bodyOptions, or of the choice in the top bar */
  bodyTag:v=>tagOf({body:v===undefined?S.body:String(v),year:''}),all:()=>set({body:'',year:''}),
  inst:()=>S.body[0]==='i'?S.body.slice(2):'',instName:()=>S.body[0]==='i'?instName(S.body.slice(2)):'',
  schoolYear:()=>S.year[0]==='s'?+S.year.slice(1):0,taxYear:()=>S.year[0]==='t'?+S.year.slice(1):0
});
})();
