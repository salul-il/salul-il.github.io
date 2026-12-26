/* auth.js: login screens, two-factor, password reset, idle logout and the account page. */
(function(){
"use strict";
if(window.top!==window.self){document.documentElement.innerHTML='';return} // no framing (clickjacking)

const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* Inactivity lock: each user picks the minutes in the account page (stored in the user's metadata). Default 30. */
const IDLE_CHOICES=[5,10,15,30,60,120];
let IDLE_MIN=30;
/* Longest a sign-in lasts, even for someone who is active all the time, and the minutes before the end at which the user is warned. */
const MAX_HOURS=8,WARN_MIN=[5,1];
const idleOf=u=>{const v=+(u&&u.user_metadata&&u.user_metadata.idle_min);return IDLE_CHOICES.includes(v)?v:30};
const msg=(t,ok)=>{const m=$('#amsg');m.textContent=t||'';m.classList.toggle('ok',!!ok)};
const toast=t=>{const e=$('#toast');e.textContent=t;e.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>e.classList.remove('on'),2200)};
/* Password rules. Supabase has one setting for everyone, so it holds the regular rule (8 characters, letters and digits);
   the symbol, and the longer rule for admins, are checked only here. Hebrew letters do not count. */
const PW_RULE='לפחות 8 תווים, עם אותיות באנגלית, ספרה וסימן כמו ! או ?';
const PW_ADMIN='לפחות 12 תווים, עם אות קטנה ואות גדולה באנגלית, ספרה וסימן כמו ! או ?';
const PW_TIP='מומלץ 12 תווים ומעלה, לא חובה.';
const strong=(p,admin)=>p.length>=(admin?12:8)&&(admin?/[a-z]/.test(p)&&/[A-Z]/.test(p):/[a-z]/i.test(p))&&/\d/.test(p)&&/[!@#$%^&*()_+\-=[\]{};'\\:"|<>?,./`~]/.test(p);

/* ---------- show / hide password (eye button on every password field) ---------- */
const EYE='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
/* in a form with two passwords the button also says which one */
function eyeName(inp,b,show){const t=show?'הסתרת הסיסמה':'הצגת הסיסמה',l=inp.closest('label'),two=inp.form&&inp.form.querySelectorAll('.pw').length>1;
  b.title=t;b.setAttribute('aria-label',two&&l?t+': '+l.textContent.trim():t)}
function eyes(root){
  for(const inp of (root||document).querySelectorAll('input[type=password]:not([data-eye])')){
    inp.dataset.eye='1';
    const w=document.createElement('span');w.className='pw';inp.parentNode.insertBefore(w,inp);w.appendChild(inp);
    const b=document.createElement('button');b.type='button';b.className='pw-eye';b.innerHTML=EYE;
    b.addEventListener('click',e=>{e.preventDefault();const show=inp.type==='password';inp.type=show?'text':'password';
      b.innerHTML=show?EYE_OFF:EYE;eyeName(inp,b,show);inp.focus()});
    w.appendChild(b);
  }
  for(const inp of (root||document).querySelectorAll('input[data-eye]'))eyeName(inp,inp.parentNode.querySelector('.pw-eye'),inp.type==='text');
}
function hidePw(){for(const inp of document.querySelectorAll('input[data-eye]')){inp.type='password';const b=inp.parentNode.querySelector('.pw-eye');if(b){b.innerHTML=EYE;eyeName(inp,b,false)}}}
const emailOk=e=>{
  if(typeof e!=='string'||e.length>254)return false;
  const m=/^([A-Za-z0-9!#$%&'*+\/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+\/=?^_`{|}~-]+)*)@((?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24})$/.exec(e);
  return !!m&&m[1].length<=64;
};

/* no answer came, so the server may have done what was asked */
const offline=e=>e instanceof TypeError||/fetch|network|load failed|abort/i.test(e&&e.message||'');
function heb(e){
  const c=(e&&(e.code||''))+'',m=(e&&e.message||'')+'',s=e&&e.status;
  if(c==='invalid_credentials'||/Invalid login credentials/i.test(m))return 'המייל או הסיסמה שגויים. נסו שוב, או אפסו את הסיסמה ב„שכחתי סיסמה”.';
  if(c==='email_not_confirmed'||/not confirmed/i.test(m))return 'צריך לאשר את כתובת המייל. חפשו את המייל של מוסדית בתיבת הדואר.';
  if(s===429||/rate limit|too many/i.test(m+c))return 'יותר מדי ניסיונות. המתינו כמה דקות ונסו שוב.';
  if(c==='otp_expired'||/expired|invalid.*token|token.*invalid/i.test(m))return 'הקוד שגוי או שפג תוקפו.';
  if(c==='weak_password'||/weak|password should/i.test(m))return 'הסיסמה חלשה מדי, או שהיא מופיעה ברשימות של סיסמאות שדלפו. בחרו סיסמה אחרת: '+PW_RULE+'';
  if(c==='captcha_failed'||/captcha/i.test(m))return 'בדיקת האבטחה נכשלה. נסו שוב.';
  if(c==='same_password')return 'הסיסמה החדשה זהה לישנה.';
  if(c==='reauthentication_needed')return 'מטעמי אבטחה צריך לצאת מהמערכת ולהיכנס שוב, ואז לשנות את הסיסמה.';
  if(c==='insufficient_aal'||/AAL2 session is required/i.test(m))return 'צריך קודם להקליד את הקוד מאפליקציית האימות. היכנסו מחדש ונסו שוב.';
  if(/mfa|totp|factor/i.test(c+m))return 'הקוד מהאפליקציה שגוי. נסו את הקוד הנוכחי.';
  if(c==='signup_disabled')return 'ההרשמה סגורה כרגע.';
  if(c==='SAVED')return 'מה ששלחת קודם כן נשמר, ולכן מה שכתוב כאן עכשיו עוד לא נשמר. לחיצה נוספת תשמור גם אותו.';
  if(offline(e))return 'אין חיבור לשרת. בדקו את החיבור לאינטרנט ונסו שוב.';
  return 'משהו השתבש. נסו שוב.'+(c?' ('+c+')':'');
}

/* ---------- captcha (Cloudflare Turnstile), only if a site key is configured ---------- */
let capToken='',capWidget=null;
function initCaptcha(){
  if(!Backend.captchaSiteKey)return;
  window.mosditTurnstileReady=()=>{capWidget=window.turnstile.render('#cap',{sitekey:Backend.captchaSiteKey,language:'he',callback:t=>{capToken=t},'expired-callback':()=>{capToken=''},'error-callback':()=>{capToken=''}})};
  const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=mosditTurnstileReady';s.async=true;document.head.appendChild(s);
}
function needCap(){if(Backend.captchaSiteKey&&!capToken){msg('השלימו את בדיקת האבטחה (מתחת לטופס).');return true}return false}
function resetCap(){capToken='';if(capWidget!==null&&window.turnstile)window.turnstile.reset(capWidget)}

/* ---------- views ---------- */
const VIEWS=['login','code','signup','forgot','newpass','mfa','enroll','setup','invite','pending'];
/* shown only to who signed in. Without a session they give way to the sign-in form, as 'details' does */
const SIGNED=['mfa','enroll','setup','invite','pending'],signed=()=>details||SIGNED.some(v=>!$('#v-'+v).hidden);
/* 'details' is the join form without email and password, for someone who first came in with Google. */
let details=false;
const JOIN={h:$('#v-signup h1').textContent,p:$('#v-signup .note').textContent};
function joinMode(on){
  details=on;
  $('#v-signup h1').textContent=on?'השלמת פרטי הבקשה':JOIN.h;
  $('#v-signup .note').textContent=on?'נכנסת עם Google. כדי שהבקשה תגיע למנהל המערכת, מלאו את הפרטים.':JOIN.p;
  for(const e of [$('#su-email').closest('.f'),$('#su-pass').closest('.pair'),$('#su-rules')])e.hidden=on;
  $('#su-out').hidden=!on;
}
function show(v){
  joinMode(v==='details');
  if(details)v='signup';
  for(const x of VIEWS)$('#v-'+x).hidden=x!==v;
  const tab=!details&&['login','code','signup'].includes(v);
  $('#tabs').hidden=!tab;
  $('#tabs [data-v=signup]').hidden=!Backend.allowSignupRequests;
  for(const b of document.querySelectorAll('#tabs button'))b.setAttribute('aria-selected',b.dataset.v===v);
  $('#google-wrap').hidden=!tab||!Backend.googleEnabled;
  $('#cap').hidden=details||!['login','code','signup','forgot'].includes(v);
  hidePw();msg('');
  const f=$('#v-'+v+' input:not([type=hidden])');if(f)setTimeout(()=>f.focus(),0);
}
function lock(view,timedOut){
  if(view!=='setup')MosditSetup.reset();
  if(view!=='invite')$('#v-invite').innerHTML='';
  hideWarn();MosditConfirm.cancel();
  document.body.classList.add('locked');$('#app').hidden=true;$('#auth').hidden=false;
  if(started){started=false;MosditApp.stop(timedOut)}
  isAdmin=false;profile=null;$('#adminLink').hidden=true;
  show(view);
}
let started=false,recovery=false,isAdmin=false,profile=null,joinSent=false,setupLater=false,setupOf='',openFor='';
async function unlock(){
  MosditSetup.reset();
  document.body.classList.remove('locked');$('#auth').hidden=true;$('#app').hidden=false;
  const who=Backend.user().then(u=>{$('#whoName').textContent=u.email||'';IDLE_MIN=idleOf(u)}).catch(()=>{}); // together with the data, not before it
  if(!started){started=true;seenNow();try{if(LocalFiles.heal&&LocalFiles.available())await LocalFiles.heal(await Backend.uid())}catch(e){} // before any screen reads
    if(!started)return;await MosditApp.start()}
  await who;
  capTick();
}

/* "later" in the question about the number: asked again at the next sign-in, not at every refresh or new tab. Without a value: who put it off */
const putOff=v=>{try{if(v===undefined)return localStorage.getItem('mosdit-number');v?localStorage.setItem('mosdit-number',v):localStorage.removeItem('mosdit-number')}catch(e){offNow=v||''}return offNow};
let offNow='';

/* one evaluation at a time */
let queue=Promise.resolve();
/* no connection while someone works: the screen stays. The database refuses whoever may not enter */
const evaluate=()=>{queue=queue.then(doEvaluate).catch(e=>{if(!((started||signed())&&offline(e)&&!(entered()&&(idle(IDLE_MIN)||capLeft()<=0))))lock('login')});return queue};
async function doEvaluate(){
  if(expiring)return;   // the session that is ending does not open the system again. expire() asks once more when it is over
  const s=await Backend.session(true);
  /* the 8 hours or the quiet time ended: also when another tab was the one that signed out */
  if(!s){if(started?idle(IDLE_MIN)||capLeft()<=0:kept)kept=true;else MosditDrafts.reset();joinSent=setupLater=false;MosditMembers.signedOut();putOff('');if(started||$('#auth').hidden||signed()){recovery=false;lock('login',kept)}return}
  kept=false;
  // This also runs when the tab wakes up or the token is refreshed, so it must never count as activity.
  if(entered()&&idle(IDLE_MIN))return expire();
  /* another account signed in from another tab: every screen closes with what it holds, and opens again for the new account */
  if(started&&openFor!==s.user.id){joinSent=setupLater=false;MosditMembers.signedOut();lock('login')}
  /* the same for the wizard: what was typed in it belongs to the one before */
  if(setupOf!==s.user.id){setupOf=s.user.id;if(!$('#v-setup').hidden)lock('login')}
  span=Backend.sessionSpan(s);
  if(capLeft()<=0)return expireCap();
  const a=await Backend.aal();
  // Password reset: with two-factor on, Supabase changes the password only after the app code (aal2).
  if(recovery)return lock(a.nextLevel==='aal2'&&a.currentLevel!=='aal2'?'mfa':'newpass');
  if(a.nextLevel==='aal2'&&a.currentLevel!=='aal2')return lock('mfa');
  const pr=await Backend.myProfile();
  // Two-factor was turned on from another device: this session is still one-step, so sign in again.
  if(!pr){await Backend.signOut();lock('login');return msg('צריך להיכנס שוב.')}
  // Invited to an institution: no join request is needed. This also runs on every return to the tab, so keep an open invitation.
  const lic=pr.role==='admin'||MosditLicense.valid(pr);
  if(pr.status==='pending'||pr.status==='approved'&&!lic&&!started){
    if($('#auth').hidden===false&&!$('#v-invite').hidden&&$('#v-invite').firstChild)return;
    if(await MosditMembers.invited()){lock('invite');return MosditMembers.gate($('#v-invite'),evaluate)}
  }
  if(pr.status==='pending'&&!pr.org_name&&!joinSent){
    // This also runs on every return to the tab: keep what the user has already typed.
    if($('#auth').hidden||!details){lock('details');await fillName()}
    return;
  }
  if(pr.status!=='approved'){
    const bl=pr.status==='blocked';
    // This also runs on every return to the tab: keep what the user has already typed in the wizard.
    if(!bl&&!$('#auth').hidden&&!$('#v-setup').hidden)return;
    let req;if(!bl)try{req=await Backend.setupRequest()}catch(e){} // undefined: setup-request.sql is not installed yet
    const wizard=()=>{lock('setup');MosditSetup.open(req,sent=>{setupLater=true;lock('pending');evaluate();if(sent)toast('הבקשה נשלחה')})};
    if(req===null&&!setupLater)return wizard();
    lock('pending');
    $('#pe-setup').hidden=req===undefined;$('#pe-setup').textContent=req?'שינוי המוסדות בבקשה':'הוספת המוסדות לבקשה';$('#pe-setup').onclick=wizard;
    $('#pe-title').textContent=bl?'הגישה לחשבון חסומה':'הבקשה ממתינה לאישור';
    $('#pe-text').textContent=bl?'מנהל המערכת חסם את הגישה לחשבון הזה. לפרטים פנו אליו.':'החשבון שלך נוצר וממתין לאישור של מנהל המערכת. אחרי האישור אפשר יהיה להיכנס ולהשתמש במוסדית.'+(req?' מוסדות בבקשה: '+req.length+'.':'');
    return;
  }
  // Two-factor is mandatory for admins (the database enforces it too): no data until it is on.
  if(pr.role==='admin'&&a.currentLevel!=='aal2'){
    // This also runs on every return to the tab: keep the QR code the user is scanning right now.
    if($('#auth').hidden||$('#v-enroll').hidden){$('#en-box').innerHTML='';$('#en-start').hidden=false;lock('enroll')}
    return;
  }
  // The database already refuses an expired license; say so instead of opening an empty system.
  // Someone who works in an organization needs no personal license: its license opens the organization's screens.
  if(!lic&&!(await Promise.all([MosditRequests.load(),MosditMembers.load(),MosditShared.load(),MosditShared.docs.load().catch(()=>{}),MosditShared.calc.load().catch(()=>{})]),MosditRequests.any()||MosditShared.any()||MosditMembers.inside())){
    const mem=MosditMembers.member();
    lock('pending');$('#pe-setup').hidden=true;
    $('#pe-title').textContent=mem?'אין כרגע גישה דרך המוסד':pr.license_until?'הרישיון הסתיים':'עוד לא נפתח לך רישיון';
    $('#pe-text').textContent=mem?'הרישיון של המוסד הסתיים, או שההרשאה שלך נסגרה. הנתונים לא נמחקו. פנו למנהל המוסד, ומי שמנהל את המוסד או את הבעלות פונה למנהל המערכת:':pr.license_until?'הרישיון שלך היה בתוקף עד '+MosditLicense.show(pr.license_until)+'. הנתונים שלך לא נמחקו. לחידוש פנו למנהל המערכת.':'החשבון אושר, אבל עוד אין לו רישיון. פנו למנהל המערכת.';
    /* the support screen is closed without a license, so the address is given here */
    const a=document.createElement('a');a.href='mailto:'+MosditSupport.mail;a.dir='ltr';a.textContent=MosditSupport.mail;$('#pe-text').append(' ',a);
    return;
  }
  /* The number of the institution, for whoever got a license without going through the wizard, or manages an owner or an
     institution that was opened without its number. Asked at the entrance only, never in the middle of work. */
  if(!started&&!MosditDemo.on&&pr.role!=='admin'&&putOff()!==s.user.id){
    IDLE_MIN=idleOf(s.user);
    const open=!$('#auth').hidden&&!$('#v-setup').hidden,after=t=>sent=>{if(sent)toast(t);else putOff(s.user.id);evaluate()};
    if(lic&&!(pr.institutions||[]).length&&pr.max_institutions>0){
      if(open&&MosditSetup.licensed())return; // on every return to the tab: keep what was typed
      if(!open)lock('setup');return MosditSetup.license(pr.max_institutions,after('המוסדות נשמרו'))}
    if(!lic){if(open&&MosditSetup.asking())return;const o=await MosditMembers.nameless();
      if(o){lock('setup');return MosditSetup.entry(o,after('המספר נשמר'))}}
  }
  isAdmin=pr.role==='admin';profile=pr;
  $('#adminLink').hidden=!isAdmin;
  openFor=s.user.id;await unlock();
  if(isAdmin){MosditLater.run(()=>{if(!isAdmin)return;MosditSignins.checkin();MosditAdmin.refreshBadge();MosditAccountData.adminBadge()})}
}

async function fillName(){
  try{const d=(await Backend.user()).user_metadata||{},[f,...l]=String(d.full_name||d.name||'').trim().split(/\s+/);
    if(!$('#su-first').value&&!$('#su-last').value){$('#su-first').value=f||'';$('#su-last').value=l.join(' ')}}catch(e){}
}

/* ---------- forms ---------- */
function busy(form,on){for(const b of form.querySelectorAll('button'))b.disabled=on}
function wire(id,fn){const f=$('#'+id);f.addEventListener('submit',async e=>{e.preventDefault();busy(f,true);msg('');try{await fn(f)}catch(er){msg(heb(er))}finally{busy(f,false)}})}

wire('v-login',async()=>{
  const em=$('#li-email').value.trim(),pw=$('#li-pass').value;
  if(!emailOk(em)||!pw)return msg('מלאו מייל וסיסמה.');
  if(needCap())return;
  try{await Backend.signIn(em,pw,capToken)}finally{resetCap()}
  seenNow();$('#li-pass').value='';evaluate();
});

let codeEmail='';
wire('v-code',async()=>{
  if($('#co-step2').hidden){
    const em=$('#co-email').value.trim();if(!emailOk(em))return msg('כתובת המייל לא תקינה.');
    if(needCap())return;
    try{await Backend.sendCode(em,capToken)}
    catch(er){
      // Unknown address: answer exactly as for a known one, so the form never reveals who has an account.
      if(!/signup|not allowed|otp_disabled|user_not_found/i.test((er.code||'')+' '+(er.message||'')))throw er;
    }finally{resetCap()}
    codeEmail=em;$('#co-step2').hidden=false;$('#co-again').hidden=false;$('#co-email').disabled=true;$('#co-btn').textContent='כניסה';
    msg('אם יש חשבון עם הכתובת '+em+', נשלח אליה קוד. הוא בתוקף לזמן קצר.',true);$('#co-code').focus();
  }else{
    const code=$('#co-code').value.replace(/\D/g,'');if(code.length<6)return msg('הקלידו את הקוד מהמייל.');
    await Backend.verifyCode(codeEmail,code);seenNow();resetCodeForm();evaluate();
  }
});
function resetCodeForm(){$('#co-step2').hidden=true;$('#co-again').hidden=true;$('#co-email').disabled=false;$('#co-code').value='';$('#co-btn').textContent='שליחת קוד'}
$('#co-again').addEventListener('click',()=>{resetCodeForm();msg('')});

wire('v-signup',async()=>{
  const fn=$('#su-first').value.trim(),ln=$('#su-last').value.trim(),nm=(fn+' '+ln).trim(),em=$('#su-email').value.trim(),p1=$('#su-pass').value,p2=$('#su-pass2').value;
  const org=$('#su-org').value.trim(),role=$('#su-role').value.trim(),ph=$('#su-phone').value.replace(/[\s\-()]/g,'');
  if(fn.length<2)return msg('מלאו שם פרטי.');
  if(ln.length<2)return msg('מלאו שם משפחה.');
  if(org.length<2)return msg('מלאו את שם הארגון.');
  if(role.length<2)return msg('מלאו את התפקיד בארגון.');
  if(!/^(\+9725\d{8}|05\d{8})$/.test(ph))return msg('מספר הנייד לא תקין (לדוגמה 0501234567).');
  if(details){
    if(!$('#su-ok').checked)return msg('יש לאשר את ההצהרה בתחתית הטופס.');
    try{await Backend.completeJoin({full_name:nm,org_name:org,org_role:role,phone:ph,note:$('#su-note').value.trim()})}
    catch(e){if(e.code!=='PGRST202')throw e} // join-details.sql not installed yet: the admin was already notified at sign-in
    joinSent=true;$('#v-signup').reset();return evaluate();
  }
  if(!emailOk(em))return msg('כתובת המייל לא תקינה. בדקו שאין רווחים או תווים בעברית, למשל name@example.com');
  if(!strong(p1))return msg('הסיסמה צריכה '+PW_RULE);
  if(p1!==p2)return msg('הסיסמאות לא זהות.');
  if(!$('#su-ok').checked)return msg('יש לאשר את ההצהרה בתחתית הטופס.');
  if(needCap())return;
  let r;try{r=await Backend.signUp(em,p1,capToken,nm,$('#su-note').value.trim(),{org_name:org,org_role:role,phone:ph,first_name:fn,last_name:ln})}finally{resetCap()}
  $('#su-pass').value='';$('#su-pass2').value='';
  if(r&&r.session){seenNow();return evaluate()}
  msg('הבקשה נשלחה. שלחנו מייל ל-'+em+': לחצו על הקישור שבו כדי לאמת את הכתובת. אחרי שמנהל המערכת יאשר, תוכלו להיכנס.',true);
});

wire('v-forgot',async()=>{
  const em=$('#fo-email').value.trim();if(!emailOk(em))return msg('כתובת המייל לא תקינה.');
  if(needCap())return;
  try{await Backend.resetPassword(em,capToken)}finally{resetCap()}
  msg('אם הכתובת רשומה, נשלח אליה קישור לאיפוס הסיסמה.',true);
});

wire('v-newpass',async()=>{
  const p1=$('#np-pass').value,p2=$('#np-pass2').value,pr=await Backend.myProfile(),admin=!!pr&&pr.role==='admin';
  if(!strong(p1,admin))return msg(admin?'הסיסמה של מנהל צריכה '+PW_ADMIN:'הסיסמה צריכה '+PW_RULE);
  if(p1!==p2)return msg('הסיסמאות לא זהות.');
  await Backend.updatePassword(p1);await others();recovery=false;$('#np-pass').value='';$('#np-pass2').value='';toast('הסיסמה עודכנה');evaluate();
});

/* whoever knew the old password does not stay signed in on another device */
const others=()=>Backend.signOutOthers().then(()=>true,()=>false);

wire('v-mfa',async()=>{
  const code=$('#mf-code').value.replace(/\D/g,'');if(code.length!==6)return msg('הקלידו 6 ספרות.');
  const fs=(await Backend.factors()).filter(f=>f.status==='verified');if(!fs.length)return evaluate();
  await MosditConfirm.verify(fs,code);
  $('#mf-code').value='';evaluate();
});

/* ---------- connecting an authenticator app (mandatory screen for admins, and the account page) ---------- */
async function enrollInto(box,fail,done){
  const e=await Backend.enrollTotp();
  box.innerHTML=`<div class="enroll"><img alt="קוד QR לסריקה באפליקציית האימות" width="180" height="180"><div class="view"><p>1. סרקו את הקוד באפליקציית האימות.<br>אין אפשרות לסרוק? הקלידו את המפתח:</p><code data-sec></code>
    <p class="note">כדאי לשמור את המפתח במקום בטוח, לא במחשב הזה. אם הטלפון יאבד, מקלידים אותו באפליקציה בטלפון חדש.</p>
    <form class="view" novalidate><label class="f">2. הקוד שמופיע באפליקציה<input inputmode="numeric" autocomplete="one-time-code" maxlength="6" dir="ltr" class="code"></label><button class="btn" type="submit">אישור והפעלה</button></form></div></div>`;
  const img=box.querySelector('img');if(/^data:image\//.test(e.qr))img.src=e.qr;box.querySelector('[data-sec]').textContent=e.secret;
  const form=box.querySelector('form'),inp=form.querySelector('input');inp.focus();
  form.onsubmit=async ev=>{ev.preventDefault();const code=inp.value.replace(/\D/g,'');if(code.length!==6)return fail('הקלידו 6 ספרות.');
    busy(form,true);try{await Backend.verifyTotp(e.id,code);box.innerHTML='';await done()}catch(er){fail(heb(er))}finally{busy(form,false)}};
}
$('#en-start').addEventListener('click',async()=>{
  const b=$('#en-start');b.disabled=true;msg('');
  try{await enrollInto($('#en-box'),msg,async()=>{toast('אימות דו-שלבי הופעל');await evaluate()});b.hidden=true}
  catch(e){msg(heb(e))}finally{b.disabled=false}
});
/* The library forgets the session at once, and the sign-in form is there before the server answered. Who signed in again
   by then stays in. False: that happened */
let came=0;
async function out(timedOut){const n=came;LocalFiles.flush();try{await Backend.signOut()}catch(e){}
  if(n!==came&&await Backend.session())return false;lock('login',timedOut===true);return true}
$('#en-out').addEventListener('click',out);
$('#se-out').addEventListener('click',out);
$('#pe-check').addEventListener('click',()=>evaluate());
$('#pe-out').addEventListener('click',out);
$('#su-out').addEventListener('click',async()=>{if(await out())$('#v-signup').reset()});
$('#mf-out').addEventListener('click',out);

for(const b of document.querySelectorAll('#tabs button'))b.addEventListener('click',()=>show(b.dataset.v));
for(const b of document.querySelectorAll('[data-go]'))b.addEventListener('click',()=>show(b.dataset.go));
/* arrow keys move between the tabs (right to left) */
$('#tabs').addEventListener('keydown',e=>{const d=e.key==='ArrowLeft'?1:e.key==='ArrowRight'?-1:0;if(!d)return;
  const t=[...document.querySelectorAll('#tabs button')].filter(b=>!b.hidden),n=t[(t.indexOf(document.activeElement)+d+t.length)%t.length];
  e.preventDefault();show(n.dataset.v);setTimeout(()=>n.focus(),0)});
$('#skip').addEventListener('click',()=>$('#main').focus());
$('#google').addEventListener('click',async()=>{try{await Backend.google()}catch(e){msg(heb(e))}});
$('#logout').addEventListener('click',()=>{kept=false;MosditDrafts.reset();return out()});

/* ---------- idle logout ---------- */
/* The time of the last activity is kept in localStorage, so all tabs share it and it survives closing the browser. */
const SEEN='mosdit-seen';
let last=Date.now(),wrote=0;
const lastSeen=()=>{let v=0;try{v=+localStorage.getItem(SEEN)||0}catch(e){}return Math.min(Date.now(),Math.max(v,last))};
/* inside the system, or at the question about the number: one press from there opens the system, so the time counts there too */
const entered=()=>started||!$('#auth').hidden&&!$('#v-setup').hidden&&(MosditSetup.licensed()||MosditSetup.asking());
const idle=min=>Date.now()-lastSeen()>min*60000;
function seenNow(){last=Date.now();wrote=last;try{localStorage.setItem(SEEN,String(last))}catch(e){}}
let expiring=false,kept=false; // kept: see reset() in drafts.js
async function expire(why){
  if(expiring)return;expiring=true;
  const min=IDLE_MIN;kept=started||kept;
  lock('login',true);   // at once: without a network the library tries for half a minute before it gives up
  const left=await out(true);expiring=false;evaluate();
  if(left){kept=MosditDrafts.any();msg((why||'נותקת אחרי '+min+' דקות ללא פעילות.')+(kept?' מה שהוקלד ולא נשמר מחכה כאן לכניסה הבאה שלך, עד שסוגרים או מרעננים את הדף.':''),true)}
}
// The first click after a long break locks the system; it does not extend the session.
const touch=()=>{if(entered()&&idle(IDLE_MIN)){expire();return}last=Date.now();if(last-wrote>5000)seenNow()};
/* On page load: a session left in a closed browser ends once the user's idle time has passed.
   A return from Google or from a mail link (?code=) is a new sign-in, not an old session. */
async function endStaleSession(){
  let v=0;try{v=+localStorage.getItem(SEEN)||0}catch(e){}
  if(/[?&]code=/.test(bootSearch)){seenNow();return}
  const s=await Backend.session();if(!s||!v)return;
  IDLE_MIN=idleOf(s.user);last=v;
  if(idle(IDLE_MIN))await expire();
}
for(const ev of ['pointerdown','keydown','wheel','touchstart'])addEventListener(ev,touch,{passive:true});
setInterval(()=>{if(entered()&&idle(IDLE_MIN))expire()},30000);

/* ---------- longest sign-in: warnings and the end ---------- */
/* Seconds left, from the times in the token (server clock) and the device clock. The device's estimate is kept within what
   the token allows, so a wrong clock can move the end by an hour at most. */
let span=null,warned=Infinity;
const capLeft=()=>!span?Infinity:MAX_HOURS*3600-Math.min(Math.max(Date.now()/1000-span.start,span.iat-span.start),span.exp-span.start);
const expireCap=()=>expire('עברו '+MAX_HOURS+' שעות מהכניסה. מטעמי אבטחה צריך להיכנס שוב.');
function hideWarn(){warned=Infinity;$('#capwarn').hidden=true}
function capTick(){
  if(!started)return;
  const left=capLeft();
  if(left<=0)return expireCap();
  const at=WARN_MIN.filter(m=>left<=m*60).pop();
  if(!at){if(warned!==Infinity)hideWarn();return}
  if(at>=warned)return; // each warning shows once, also after it was closed
  warned=at;
  const n=Math.ceil(left/60);
  $('#capwarn').hidden=false;
  $('#capwarn-t').textContent='המערכת תתנתק בעוד '+(n===1?'דקה':n===2?'שתי דקות':n+' דקות')+', כי עברו כמעט '+MAX_HOURS+' שעות מהכניסה. כדאי לשמור עכשיו, ואז להיכנס שוב.';
}
$('#capwarn-x').addEventListener('click',()=>{$('#capwarn').hidden=true});
setInterval(capTick,5000);

/* ---------- account & security page (route #account) ---------- */
window.MosditAccount=async function(m){
  if(!m.isConnected)return; // the user already moved to another screen
  m.innerHTML='<h1>חשבון ואבטחה</h1><p class="note">טוען…</p>';const wait=m.firstElementChild;
  let u,fs=[];try{u=await Backend.user();fs=(await Backend.factors()).filter(f=>f.status==='verified')}catch(e){if(wait.isConnected)m.innerHTML='<div class="empty">'+esc(heb(e))+'</div>';return}
  if(!wait.isConnected)return;
  const prov=((u.app_metadata&&u.app_metadata.providers)||[]).map(p=>p==='email'?'מייל':p==='google'?'Google':p).join(', ');
  m.innerHTML=`<h1>חשבון ואבטחה</h1><p class="lead">${esc(u.email)} · שיטות כניסה: ${esc(prov||'מייל')}</p>
  <div class="acc">
   <section class="panel"><h2>אימות דו-שלבי</h2>
    ${fs.length?`<p><span class="pill on">פעיל</span> בכל כניסה תתבקשו גם לקוד מאפליקציית האימות.${isAdmin?' זו חובה למנהלים, ולכן אי אפשר לכבות.':''}</p>
    ${fs.length>1?fs.map((f,i)=>`<p>מכשיר ${i+1}, חובר ב-${esc(new Date(f.created_at).toLocaleDateString('he-IL'))} <button class="link" type="button" data-rm="${esc(f.id)}">הסרה</button></p>`).join('')
    :'<p class="note">כדאי לחבר גם מכשיר גיבוי, למשל טאבלט או טלפון נוסף, למקרה שהטלפון יאבד.</p>'}
    <button class="btn g" id="mfa-on" type="button">חיבור מכשיר נוסף</button>${isAdmin?'':'<button class="btn g" id="mfa-off" type="button">כיבוי אימות דו-שלבי</button>'}`
    :`<p>מומלץ. בנוסף לסיסמה, תתבקשו לקוד מאפליקציה כמו Google Authenticator או Microsoft Authenticator.</p><button class="btn" id="mfa-on" type="button">הפעלה</button>`}
    <div id="mfa-box"></div></section>
   <section class="panel"><h2>שינוי סיסמה</h2><form id="cp" novalidate>
    <label class="f">סיסמה חדשה<input id="cp1" type="password" autocomplete="new-password" dir="ltr"></label>
    <label class="f">הסיסמה שוב<input id="cp2" type="password" autocomplete="new-password" dir="ltr"></label>
    <p class="note">${esc(isAdmin?PW_ADMIN+'.':PW_RULE+'. '+PW_TIP)} גם מי שנכנס עם Google או קוד יכול להגדיר סיסמה.</p>
    <button class="btn" type="submit">שמירה</button></form><div id="cp-box"></div></section>
   <section class="panel"><h2>נעילה אחרי חוסר פעילות</h2><p>אם לא נוגעים במערכת בזמן הזה, היא ננעלת ומבקשת להיכנס שוב. בכל מקרה, אחרי ${MAX_HOURS} שעות מהכניסה צריך להיכנס מחדש. לפני כן תופיע התראה.</p>
    <label class="f">לנעול אחרי<select id="idle-min">${IDLE_CHOICES.map(v=>`<option value="${v}" ${v===idleOf(u)?'selected':''}>${v<60?v+' דקות':v===60?'שעה':'שעתיים'}</option>`).join('')}</select></label></section>
   <section class="panel"><h2>מכשירים</h2><p>אם נכנסת ממחשב לא שלך, אפשר לנתק אותו מכאן.</p><div id="devices"></div><button class="btn g" id="all-out" type="button">ניתוק מכל המכשירים</button></section>
   <section class="panel"><h2>${isAdmin?'פניות מהמשתמשים':'פנייה למנהל המערכת'}</h2><p>${isAdmin?'תקלות, שאלות והצעות ששלחו המשתמשים.':'תקלה, שאלה או הצעה? כתבו למנהל המערכת וקבלו תשובה כאן, באתר.'}</p><a class="btn g" href="#support">${isAdmin?'לרשימת הפניות':'כתיבת פנייה'}</a></section>
   <section class="panel"><h2>גיבוי הדפדפן</h2><p>מערכת השעות, התקציב השנתי, תחזית הבנקים ונתונים נוספים שמורים רק בדפדפן הזה. אפשר להוריד את כולם בקובץ מוצפן אחד, ולשחזר גם במכשיר אחר.</p><a class="btn g" href="#backup">לגיבוי ולשחזור</a></section>
   <section class="panel" data-deletion><h2>מחיקת נתונים</h2><p>מסך נפרד${isAdmin?' למחיקת כל הנתונים שלך':', למחיקת כל הנתונים שלך או לבקשה למחיקת החשבון'}. שום דבר לא נמחק לפני אישור.</p><a class="btn g" href="#delete-data">למסך המחיקה</a></section>
  </div>`;
  eyes(m);
  MosditAccountData.account(m.querySelector('.acc'),isAdmin);MosditReminders.account(m.querySelector('.acc'),u);
  MosditConfirm.devices($('#devices'));
  /* another device, or the first one, also needs proof: with a device of their own, a stranger could shut the owner out */
  const box=$('#mfa-box'),prove=(why,factors)=>MosditConfirm.ask(box,{why,factors});
  const on=$('#mfa-on'),off=$('#mfa-off');
  if(on)on.onclick=async()=>{if(!await prove('לפני חיבור מכשיר צריך לוודא שזה אתם.',fs)||!on.isConnected)return;on.disabled=true;
    try{await enrollInto($('#mfa-box'),toast,()=>{toast(fs.length?'המכשיר חובר':'אימות דו-שלבי הופעל');MosditAccount(m)})}catch(er){toast(heb(er))}finally{on.disabled=false}};
  for(const b of m.querySelectorAll('[data-rm]'))b.onclick=async()=>{
    /* The code comes from a device that stays, so nobody removes the only one that still works and is left outside. */
    try{const now=(await Backend.factors()).filter(f=>f.status==='verified'),stay=now.filter(f=>f.id!==b.dataset.rm);
      if(!stay.length||stay.length===now.length){toast('רשימת המכשירים השתנתה. בדקו שוב.');return MosditAccount(m)}
      if(!await prove('להסרת המכשיר, הקלידו קוד ממכשיר אחר שנשאר מחובר.',stay))return;
      await Backend.unenroll(b.dataset.rm);toast('המכשיר הוסר');MosditAccount(m)}catch(er){toast(heb(er))}};
  if(off)off.onclick=async()=>{if(!await prove('אחרי הכיבוי תספיק הסיסמה לבדה כדי להיכנס לחשבון. לאישור הכיבוי הקלידו קוד.',fs))return;
    try{for(const f of fs)await Backend.unenroll(f.id);toast('אימות דו-שלבי כובה');MosditAccount(m)}catch(er){toast(heb(er))}};
  $('#cp').onsubmit=async ev=>{ev.preventDefault();const p1=$('#cp1').value,p2=$('#cp2').value;
    if(!strong(p1,isAdmin))return toast('הסיסמה צריכה '+(isAdmin?PW_ADMIN:PW_RULE));if(p1!==p2)return toast('הסיסמאות לא זהות.');
    const c1=$('#cp1'),c2=$('#cp2'),ok=await MosditConfirm.ask($('#cp-box'),{why:'לפני החלפת הסיסמה צריך לוודא שזה אתם.',factors:fs});if(!ok)return;
    try{await Backend.updatePassword(p1,ok.password);const out=await others();c1.value='';c2.value='';toast(out?'הסיסמה עודכנה, ושאר המכשירים נותקו':'הסיסמה עודכנה, אבל שאר המכשירים לא נותקו. נסו „ניתוק מכל המכשירים”.');MosditConfirm.devices($('#devices'))}catch(er){toast(heb(er))}};
  $('#idle-min').onchange=async ev=>{const v=+ev.target.value;if(!IDLE_CHOICES.includes(v))return;
    try{await Backend.setPrefs({idle_min:v});IDLE_MIN=v;touch();toast('נשמר: נעילה אחרי '+ev.target.selectedOptions[0].textContent);Backend.log('שינוי זמן נעילה',ev.target.selectedOptions[0].textContent)}catch(er){toast(heb(er))}};
  $('#all-out').onclick=async()=>{try{await Backend.signOutEverywhere()}catch(e){}lock('login');msg('נותקת מכל המכשירים.',true)};
};

/* Deletes everything the signed-in user saved, on the server and in this browser, and loads the system again, empty.
   Called only from the confirmation window of the deletion screen (account-data.js). */
async function wipe(){
  const uid=await Backend.uid();await Backend.deleteAllData();
  /* a list that is being encrypted right now would be written after the deletion: it is finished first */
  let files=true;try{await MosditPeople.flush();if(LocalFiles.available())await LocalFiles.delAll(uid)}catch(e){files=false}
  if(files)await MosditBackup.forget();
  if(!started)return; // locked meanwhile: the data is gone, and the system stays closed
  toast(files?'כל הנתונים נמחקו':'הנתונים נמחקו, אבל הקבצים שבדפדפן לא. אפשר למחוק אותם במסך התקציב.');
  await restart();
}
/* closes every screen with what it holds in memory, and loads the system again. Also after a restore (backup.js).
   A system that was locked meanwhile stays closed. */
async function restart(){if(!started)return;location.hash='dashboard';MosditApp.stop();started=false;await unlock()}

/* ---------- boot ---------- */
const bootSearch=location.search;
if(!Backend.configured){$('#views').hidden=true;$('#setup').hidden=false;return}
window.MosditAuth={isAdmin:()=>isAdmin,offline,profile:()=>profile,lock,heb,toast,eyes,wipe,restart};
const q=new URLSearchParams(location.search+'&'+location.hash.replace(/^#/,''));
const urlErr=q.get('error_description');
if(/type=recovery/.test(location.hash))recovery=true;
initCaptcha();eyes();show(recovery?'newpass':'login');
queue=endStaleSession().catch(()=>{});
Backend.onAuth(ev=>{
  if(ev==='PASSWORD_RECOVERY')recovery=true;
  if(ev==='SIGNED_IN')came++;
  if(location.search.includes('code=')||/access_token|error=/.test(location.hash))history.replaceState(null,'',location.pathname+'#dashboard');
  evaluate();
});
/* In Firefox the message that another tab signed in or out can come before what that tab wrote, and the check above still
   sees what was there before. This event comes once it can be read. */
addEventListener('storage',e=>{if(!e.key||/^sb-.+-auth-token$/.test(e.key))evaluate()});
evaluate().then(async()=>{MosditLater.start(); // the first screen is open: now the rest
  if(urlErr)return msg(heb({message:urlErr}));
  // A mail link opened in another browser, for example on the phone: the address is verified, but only the browser that asked can sign in.
  if(/[?&]code=/.test(bootSearch)&&!await Backend.session())msg('אם זה הקישור לאימות הכתובת, היא אומתה, ואפשר להיכנס כאן עם המייל והסיסמה. קישור לאיפוס סיסמה צריך לפתוח באותו דפדפן שבו ביקשתם אותו.',true)});
})();
