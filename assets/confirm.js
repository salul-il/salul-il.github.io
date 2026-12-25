/* confirm.js: "is it really you?" before a change that could lock the owner of the account out, and the list of signed-in devices.
   Someone who sits down at an open computer must not be able to replace the password or remove the two-factor protection.
   With two-factor on, the proof is a code from the app. Without it, the current password, or a code sent by email for
   someone who forgot the password or never had one. The way back for someone who is outside stays the reset mail on the
   sign-in screen, and nothing here touches it.
   This is a check of the site. The server makes the same demand only for removing a two-factor device (Supabase: aal2). */
(function(){
"use strict";
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let open=null;   // closes the question that is on the screen now

/* Asks inside box, and answers {factor} | {password} | {mail:true} when it was proven, or null when cancelled.
   factors: the devices whose code is accepted. Empty means the account has no two-factor. */
function ask(box,{why,factors=[]}){
  if(open)open(null);
  return new Promise(done=>{
    const totp=factors.length>0,back=document.activeElement;let mail=false,token='',widget=null,sent=false;
    box.innerHTML=`<form class="udata" novalidate aria-label="אימות לפני השינוי"><p>${esc(why)}</p>
      <div data-in></div><div data-cap></div><p class="msg" role="alert"></p>
      <div class="row"><button class="btn" type="submit"></button><button class="btn g" type="button" data-x>ביטול</button></div>
      ${totp?`<p class="note">אין גישה לאפליקציה? אפשר להקליד בה, בכל טלפון, את המפתח ששמרת כשהפעלת את האימות, או להשתמש במכשיר הגיבוי. אם אין מפתח ואין מכשיר גיבוי, ${MosditAuth.isAdmin()?'פועלים לפי ההוראות לאיבוד טלפון של מנהל.':'<a href="#support">פונים למנהל המערכת</a>.'}</p>`
        :'<button class="link" type="button" data-mode></button>'}</form>`;
    const f=box.firstChild,q=s=>f.querySelector(s),say=t=>{q('[role=alert]').textContent=t||''},go=q('[type=submit]');
    const end=v=>{if(open===end)open=null;if(widget!==null&&window.turnstile&&turnstile.remove)try{turnstile.remove(widget)}catch(e){}f.remove();if(!v&&back&&back.isConnected)back.focus();done(v)};
    open=end;
    const captcha=()=>{if(totp||!Backend.captchaSiteKey||widget!==null)return;
      if(!window.turnstile)return say('בדיקת האבטחה לא נטענה. רעננו את הדף ונסו שוב.');
      widget=turnstile.render(q('[data-cap]'),{sitekey:Backend.captchaSiteKey,language:'he',callback:t=>{token=t},'expired-callback':()=>{token=''},'error-callback':()=>{token=''}})};
    const fresh=()=>{token='';if(widget!==null&&window.turnstile)turnstile.reset(widget)};
    const draw=()=>{const code=totp||sent;
      q('[data-in]').innerHTML=code?`<label class="f">${totp?'הקוד מאפליקציית האימות':'הקוד מהמייל'}<input inputmode="numeric" autocomplete="one-time-code" maxlength="${totp?6:10}" dir="ltr" class="code"></label>`
        :mail?'<p class="note">נשלח קוד לכתובת המייל של החשבון.</p>':'<label class="f">הסיסמה הנוכחית<input type="password" autocomplete="current-password" dir="ltr"></label>';
      go.textContent=mail&&!sent?'שליחת קוד':'אישור';q('[data-cap]').hidden=code;
      if(!totp)q('[data-mode]').textContent=mail?'אישור עם הסיסמה':'שכחתי את הסיסמה, או שאין לי: קוד למייל';
      MosditAuth.eyes(f);const i=q('[data-in] input');(i||go).focus()};
    if(!totp)q('[data-mode]').onclick=()=>{mail=!mail;sent=false;say('');draw()};
    q('[data-x]').onclick=()=>end(null);
    f.onsubmit=async ev=>{ev.preventDefault();say('');const v=(q('[data-in] input')||{}).value||'',digits=v.replace(/\D/g,'');
      if(totp&&digits.length!==6)return say('הקלידו 6 ספרות.');
      if(sent&&digits.length<6)return say('הקלידו את הקוד מהמייל.');
      if(!totp&&!mail&&!v)return say('הקלידו את הסיסמה הנוכחית.');
      const cap=!totp&&!sent;if(cap&&Backend.captchaSiteKey&&!token)return say('השלימו את בדיקת האבטחה.');
      const bs=[...f.querySelectorAll('button')];bs.forEach(b=>b.disabled=true);
      try{
        if(totp)return end({factor:await verify(factors,digits)});
        if(sent){await Backend.confirmCode(digits);return end({mail:true})}
        if(mail){await Backend.confirmSend(token);sent=true;draw();return}
        await Backend.confirmPassword(v,token);end({password:v});
      }catch(e){say(e&&e.code==='invalid_credentials'?'הסיסמה שגויה.':MosditAuth.heb(e))}
      finally{if(f.isConnected){bs.forEach(b=>b.disabled=false);if(cap)fresh();const i=q('[data-in] input');if(i)i.focus()}}};
    draw();captcha()})}

/* the code may come from any of these devices. Answers the one it came from */
async function verify(factors,code){
  for(let i=0;;i++)try{await Backend.verifyTotp(factors[i].id,code);return factors[i].id}
    catch(e){if(e.code!=='mfa_verification_failed'||i===factors.length-1)throw e}}

/* ---------- the devices that are signed in ---------- */
const when=v=>new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'}),SHOW=8;
/* box stays as it was when supabase/my-devices.sql is not installed yet */
async function devices(box){
  let all;try{all=await Backend.mySessions()}catch(e){return}
  if(!box.isConnected||!all)return;
  const others=all.filter(s=>!s.mine),row=s=>{const name=s.agent||'דפדפן';return `<li class="urow"><div class="uinfo"><div><b>${esc(name)}</b>${s.mine?' <span class="pill on">המכשיר הזה</span>':''}</div>
      <small>כניסה ב-${esc(when(s.since))}${s.mine?'':' · פעילות אחרונה ב-'+esc(when(s.active_at))}${s.ip?' · כתובת <bdi dir="ltr">'+esc(s.ip)+'</bdi>':''}</small></div>
      ${s.mine?'':`<div class="uact"><button class="btn g" type="button" data-end="${esc(s.id)}" aria-label="ניתוק ${esc(name)}, כניסה ב-${esc(when(s.since))}">ניתוק</button></div>`}</li>`};
  box.innerHTML=`<ul class="ulist">${all.slice(0,SHOW).map(row).join('')}</ul>${all.length>SHOW?`<p class="note">ועוד ${all.length-SHOW} כניסות ישנות יותר.</p>`:''}
    ${others.length?'<p class="note">מכשיר שמנתקים מאבד את הגישה תוך שעה לכל היותר. לא מזהים מכשיר? נתקו אותו והחליפו סיסמה.</p><button class="btn g" type="button" data-others>ניתוק כל שאר המכשירים</button>':'<p class="note">אין מכשירים נוספים.</p>'}`;
  const act=async(b,fn,t)=>{b.disabled=true;try{await fn();MosditAuth.toast(t);await devices(box);if(box.isConnected){box.tabIndex=-1;box.focus()}}catch(e){MosditAuth.toast(MosditAuth.heb(e));b.disabled=false}};
  for(const b of box.querySelectorAll('[data-end]'))b.onclick=()=>act(b,()=>Backend.endSession(b.dataset.end),'המכשיר נותק');
  const o=box.querySelector('[data-others]');if(o)o.onclick=()=>act(o,()=>Backend.signOutOthers(),'כל שאר המכשירים נותקו')}

window.MosditConfirm=Object.freeze({ask,verify,devices,cancel(){if(open)open(null)}});
})();
