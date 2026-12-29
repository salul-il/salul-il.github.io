/* demo.js: the sample institution. It opens in a tab of its own, at ?demo=1, and only for someone who is signed in.
   In that tab window.Backend and window.LocalFiles are replaced by copies that live in the page's memory. Nothing is
   read from the user's data and nothing is written to the server or to the browser: closing or reloading the tab
   brings the sample back as it was. The way it is kept apart:
   - PASS lists the few functions of the real Backend that still run (signing in and out, and the explanations).
     Any other function, also one that is added later, is refused unless demo-data.js has its own version of it.
   - Only a marked table or a marked document may be downloaded. A backup or a file for another system may not,
     so nothing of the sample can be loaded into the real data (exports.js asks canExport).
   Loaded after localfiles.js and before every script that uses Backend or LocalFiles when it starts. */
(function(){
"use strict";
const on=new URLSearchParams(location.search).get('demo')==='1',URL_='?demo=1#dashboard';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* who may open it: the same people whose own license or role opens the system */
const may=()=>{const p=window.MosditAuth&&MosditAuth.profile();return !!p&&(p.role==='admin'||MosditLicense.valid(p))};
const link=(cls,icon='')=>on||!may()?'':`<a class="${cls}" href="${URL_}" target="_blank" rel="noopener">${icon}מוסד לדוגמה</a>`;

let data=null,ready=null,csv=null;
if(on){
  const real=window.Backend;
  const PASS=['configured','captchaSiteKey','googleEnabled','allowSignupRequests','onAuth','session','sessionSpan','aal','factors','verifyTotp',
    'signIn','sendCode','verifyCode','google','resetPassword','signOut'];
  ready=new Promise((res,rej)=>{const s=document.createElement('script');s.src='assets/demo-data.js'+(document.currentScript.src.match(/\?v=\d+$/)||[''])[0];
    /* the data uses the school years (years.js), so it is built only after every script of the page has run */
    const ran=new Promise(r=>addEventListener('DOMContentLoaded',r,{once:true}));
    s.onload=async()=>{await ran;try{res(data=window.MosditDemoData(new Date()))}catch(e){rej(e)}};s.onerror=()=>rej(new Error('demo data'));document.head.appendChild(s)});
  ready.catch(()=>{});
  const copy=x=>x===undefined?x:JSON.parse(JSON.stringify(x));
  let lic=false;   // the user's own license, checked by the real profile
  const mine={
    uid:async()=>'demo',
    user:async()=>{const u=await real.user(),d=u.user_metadata||{};return {email:'מוסד לדוגמה',user_metadata:d.idle_min?{idle_min:d.idle_min}:{}}},
    /* someone who may not enter the system gets the same screen as always, and an admin sees what an institution sees */
    async myProfile(){const p=await real.myProfile();if(!p)return p;lic=p.status==='approved'&&(p.role==='admin'||MosditLicense.valid(p));if(!lic)return p;
      await ready;return {...p,...copy(data.profile),...(p.role==='admin'?{role:'user',modules:MosditLicense.MODULES,license_until:data.until}:{})}},
    contentList:()=>real.contentList(false),
    exportRules:async()=>[],exportStart:async()=>({at:new Date().toISOString(),code:''}),
    log:async(action,detail,topic)=>{await ready;data.log.unshift({at:new Date().toISOString(),source:'user',action,detail:detail||'',topic:topic||''})},
    logFor:async(topics,names,limit)=>{await ready;return copy(data.log.filter(r=>topics.includes(r.topic)||!r.topic&&names.includes(r.detail)).slice(0,limit))},
    logList:async()=>{await ready;return copy(data.log)},
    logClientError:async()=>{},
    list:async()=>{await ready;return copy(data.items)},
    put:async o=>{await ready;const i=data.items.findIndex(x=>x.key===o.key);if(i<0)data.items.push(copy(o));else data.items[i]=copy(o)},
    del:async k=>{await ready;data.items=data.items.filter(x=>x.key!==k)},
    orgDocs:async()=>({orgs:[],rows:[]}),orgCalcs:async()=>[],
    reqModules:async()=>{if(!lic)return {};await ready;return data.req.modules()},
    reqNext:async()=>{if(!lic)return {};await ready;return data.req.next()},
    reqList:async mod=>{await ready;return copy(data.req.list(mod))},
    reqSave:async(...a)=>{await ready;return data.req.save(...copy(a))},
    reqAct:async(...a)=>{await ready;return data.req.act(...copy(a))}};
  window.Backend=new Proxy(Object.freeze({}),{set:()=>false,get:(_,k)=>
    Object.hasOwn(mine,k)?mine[k]:PASS.includes(k)?(typeof real[k]==='function'?real[k].bind(real):real[k]):
    typeof real[k]==='function'?async()=>{throw new Error('not in the sample institution')}:undefined});

  /* the same functions as localfiles.js, in memory */
  const files=new Map(),bare=({blob,...x})=>x;let n=0;
  const put=(o,blob)=>files.set(o.id,{...o,size:blob.size,ts:Date.now(),blob});
  csv=rows=>'\uFEFF'+rows.map(r=>r.map(c=>/[",\n]/.test(c)?'"'+String(c).replace(/"/g,'""')+'"':c).join(',')).join('\r\n');
  /* the reports the sample starts with */
  ready.then(d=>{for(const {rows,...m} of d.kept){const blob=new Blob([csv(rows)],{type:'text/csv'});put({...m,id:'f'+ ++n,uid:'demo',mime:blob.type},blob)}}).catch(()=>{});
  const get=async(uid,id)=>{await ready;return files.get(id)||null};
  window.LocalFiles={available:()=>true,get,unread:()=>false,again:async()=>{},off:()=>'',
    async add(uid,m,blob){const id='f'+ ++n;put({id,uid,month:m.month,type:m.type,name:m.name,mime:blob.type||''},blob);return id},
    async getNote(uid,name){await ready;return copy(data.notes[name])??null},
    async setNote(uid,name,d){await ready;data.notes[name]=copy(d)},
    async delNote(uid,name){await ready;delete data.notes[name]},
    async list(){await ready;return [...files.values()].map(bare)},
    async download(){MosditAuth.toast('במוסד לדוגמה אי אפשר להוריד קובץ שצורף.')},
    later(uid,name,data){this.setNote(uid,name,data)},flush(){},
    twin:window.LocalFiles.twin,   // only reads, through list and get above
    async del(uid,id){files.delete(id)},/* the backup of the real browser has nothing to take from here, and nothing may be restored into it */
    all:async()=>[],putAll:async()=>{throw new Error('not in the sample institution')},
    async delAll(){await ready;files.clear();data.notes={}}};

  const bar=document.createElement('div');bar.className='demobar';
  bar.innerHTML='<span><b>מוסד לדוגמה.</b> הנתונים בדויים<i>, גם השמות והסכומים,</i> ושינויים לא נשמרים.</span><button class="btn g" type="button"><span>יציאה<i> מהדוגמה</i></span></button>';
  bar.querySelector('button').onclick=()=>{location.href=location.pathname};
  document.querySelector('#app .top').prepend(bar);
}

/* screens about the user's own account, which have nothing to show in the sample */
const OFF={account:'חשבון ואבטחה','delete-data':'מחיקת נתונים',backup:'גיבוי הדפדפן ושחזור',license:'הרישיון והמוסדות שלי',support:'פנייה למנהל המערכת',mailin:'קליטת מייל ומסמכים',admin:'ניהול',members:'אנשי המוסד והרשאות'};
function off(m,id){if(!on||!Object.hasOwn(OFF,id))return false;
  m.innerHTML=`<h1>${OFF[id]}</h1><div class="empty">המסך הזה שייך לחשבון שלך, ולכן הוא לא חלק מהמוסד לדוגמה.</div>`;return true}

/* a line on the screens that start from a file: one press puts an invented file in the screen's own file field */
async function screen(m,id){if(!on)return;try{await ready}catch(e){return}if(!m.isConnected)return;
  const F=data.files[id],say=data.say[id];if(!F&&!say)return;
  const p=document.createElement('div');p.className='row noprint demorow';
  p.innerHTML=(F?'<button class="btn g" type="button">טעינת קובץ לדוגמה</button>':'')+`<span class="note" role="status">${esc(say||'')}</span>`;
  const h=m.querySelector('.lead')||m.querySelector('h1');if(h)h.after(p);else m.prepend(p);
  if(F)p.querySelector('button').onclick=()=>{let done=0;
    for(const f of F){const i=m.querySelector(f.at);if(!i)continue;const t=new DataTransfer();t.items.add(new File([csv(f.rows)],f.name,{type:'text/csv'}));
      i.files=t.files;i.dispatchEvent(new Event('change',{bubbles:true}));done++}
    p.querySelector('span').textContent=done?'נטען קובץ בדוי.':F[0].where||'אין כאן שדה לקובץ.'}}

window.MosditDemo=Object.freeze({on,link,off,screen,
  /* a table and a document that carry the visible line may leave; any other file may not */
  canExport:o=>!on||!!o.table||!!o.sheets||typeof o.body==='function',
  mark:on?' · מוסד לדוגמה, נתונים בדויים':'',prefix:on?'לדוגמה-':''});
})();
