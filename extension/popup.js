/* popup.js: the extension's only screen. All page text is set with textContent. */
(function(){
const HOSTS=['education.gov.il','edu.gov.il'];
const $=i=>document.getElementById(i),VIEWS=['new','locked','open','edit'];
let people=[],editing=-1,tab=null,allowed=false;
const say=(t,bad)=>{$('msg').textContent=t||'';$('msg').classList.toggle('bad',!!bad)};
const show=v=>{VIEWS.forEach(x=>$('v-'+x).hidden=x!==v);$('lock').hidden=v==='new'||v==='locked';
  const f=$('v-'+v).querySelector('input');if(f)f.focus()};
const mobile=v=>{let d=String(v).replace(/\D/g,'');if(d.startsWith('972'))d='0'+d.slice(3).replace(/^0/,'');return /^05\d{8}$/.test(d)?d:''};
const okHost=u=>{try{u=new URL(u);return u.protocol==='https:'&&HOSTS.some(d=>u.hostname===d||u.hostname.endsWith('.'+d))}catch(e){return false}};
const btn=(text,cls,fn,off)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.className=cls;b.disabled=!!off;b.onclick=fn;return b};

async function home(){
  const s=await Vault.state();
  if(s!=='open'){people=[];$('people').textContent='';return show(s)}
  people=await Vault.read()||[];
  $('where').textContent=allowed?'בחרו את מי למלא במסך הכניסה הפתוח.':'המילוי עובד רק באתרי משרד החינוך. פתחו את מסך הכניסה ולחצו שוב על סמל התוסף.';
  $('people').replaceChildren(...people.map((p,i)=>{
    const li=document.createElement('li'),top=document.createElement('div'),who=document.createElement('div'),b=document.createElement('b'),s=document.createElement('small');
    top.className='top';b.textContent=p.name;s.textContent='זהות מסתיימת ב-'+p.id.slice(-3)+', נייד ב-'+p.mobile.slice(-3);
    who.append(b,document.createElement('br'),s);top.append(who,btn('עריכה','link',()=>edit(i)));
    const one=document.createElement('div');one.className='row';
    one.append('רק בשדה שסימנתם:',btn('מספר זהות','link',()=>fill(i,'id'),!allowed),btn('נייד','link',()=>fill(i,'mobile'),!allowed));
    li.append(top,btn('מילוי','main',()=>fill(i,'auto'),!allowed),one);return li}));
  show('open')}

function edit(i){editing=i;const p=people[i]||{name:'',id:'',mobile:''};say('');
  $('edit-title').textContent=i<0?'הוספת אדם':'עריכת פרטים';$('name').value=p.name;$('tz').value=p.id;$('mob').value=p.mobile;$('del').hidden=i<0;show('edit')}

async function save(list,msg){if(!await Vault.write(list)){await home();return say('התוסף ננעל. פתחו אותו ונסו שוב.',true)}await home();say(msg)}

async function fill(i,mode){
  const now=await Vault.read();if(!now){await home();return say('התוסף ננעל. פתחו אותו ונסו שוב.',true)}
  const {id,mobile}=now[i];let out=[];
  try{out=(await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},func:window.mosditFill,args:[{id,mobile},mode,HOSTS]})).map(r=>r.result).filter(Boolean)}
  catch(e){return say('הדפדפן לא אפשר למלא בדף הזה. רעננו את הדף ונסו שוב.',true)}
  const best=k=>['ok','nofit','many'].find(s=>out.some(r=>r[k]===s))||'none';
  const want=mode==='auto'?['id','mobile']:[mode],NAME={id:'מספר הזהות',mobile:'הנייד'},lines=[];let bad=false;
  for(const k of want){const s=best(k);if(s!=='ok')bad=true;
    lines.push(s==='ok'?NAME[k]+' מולא.':s==='nofit'?NAME[k]+' לא התאים לשדה. הקלידו אותו ביד.':s==='many'?'יש כמה שדות מתאימים ל'+NAME[k]+'. לחצו בשדה הנכון ובחרו „רק בשדה שסימנתם”.':
      mode==='auto'?'לא נמצא שדה ל'+NAME[k]+'. לחצו בשדה ובחרו „רק בשדה שסימנתם”.':'לא סומן שדה. לחצו בשדה באתר ופתחו שוב את התוסף.')}
  if(want.includes('mobile')&&best('mobile')==='ok'&&out.some(r=>r.prefix&&r.prefix!=='ok')){bad=true;lines.push('את הקידומת צריך לבחור ביד.')}
  if(!bad&&mode==='auto')lines.push('עכשיו לחצו באתר על „שלחו לי קוד”.');
  say(lines.join('\n'),bad)}

$('v-new').onsubmit=async e=>{e.preventDefault();const a=$('p1').value;
  if(a.length<Vault.MIN_PASS)return say('הסיסמה קצרה מדי. צריך לפחות '+Vault.MIN_PASS+' תווים.',true);
  if(a!==$('p2').value)return say('שתי הסיסמאות לא זהות.',true);
  await Vault.create(a);e.target.reset();say('');await home();edit(-1)};
$('v-locked').onsubmit=async e=>{e.preventDefault();const ok=await Vault.unlock($('p').value);e.target.reset();
  if(!ok)return say('הסיסמה לא נכונה.',true);say('');home()};
$('v-edit').onsubmit=async e=>{e.preventDefault();
  const r=MosditValidate.check('id',$('tz').value),m=mobile($('mob').value),name=$('name').value.trim();
  if(!name)return say('חסר שם.',true);
  if(!r.ok||r.empty)return say(r.msg||'חסר מספר זהות.',true);
  if(!m)return say('מספר הנייד לא תקין. צריך 10 ספרות שמתחילות ב-05.',true);
  const list=people.slice(),p={name,id:r.value,mobile:m};editing<0?list.push(p):list[editing]=p;
  e.target.reset();await save(list,'נשמר.')};
$('cancel').onclick=()=>{$('v-edit').reset();say('');home()};
$('del').onclick=()=>{$('v-edit').reset();save(people.filter((_,i)=>i!==editing),'נמחק.')};
$('add').onclick=()=>edit(-1);
$('lock').onclick=async()=>{await Vault.lock();$('v-edit').reset();say('');home()};
// two clicks instead of a browser dialog
document.querySelectorAll('[data-wipe]').forEach(b=>{const t=b.textContent;b.onclick=async()=>{
  if(!b.dataset.sure){b.dataset.sure='1';b.textContent='למחוק הכול? אי אפשר לשחזר. לחצו שוב למחיקה';setTimeout(()=>{delete b.dataset.sure;b.textContent=t},6000);return}
  delete b.dataset.sure;b.textContent=t;await Vault.wipe();await home();say('כל הפרטים נמחקו.')}});

(async()=>{[tab]=await chrome.tabs.query({active:true,currentWindow:true});allowed=!!(tab&&okHost(tab.url));home()})();
})();
