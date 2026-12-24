/* Loads the built extension in Chromium and checks it against local test pages only. No real site, no real account.
   Usage: ./build.sh && node tests/run.js [screenshots folder] */
const {chromium}=require('playwright'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert');
const EXT=path.join(__dirname,'../dist/mosdit-extension'),shots=process.argv[2],LOGIN=fs.readFileSync(path.join(__dirname,'login.html'),'utf8');
const PASS='סיסמה לניסיון 1',ID='123456782',MOB='0521234567'; // made-up values
const head='<!doctype html><meta charset=utf-8><body>';
const PAGES={ // variants of the same screen
  '/login':LOGIN,
  '/labels':head+'<label for=a>מספר זהות</label><input id=a><label for=b>טלפון נייד</label><input id=b type=tel>',
  '/names':head+'<input id=a placeholder="תעודת זהות"><input id=b placeholder="Mobile phone"><input id=c placeholder="קוד אימות שנשלח לנייד">',
  '/custom':head+'<div><span>מספר נייד</span><input id=b maxlength=7><div role=combobox>קידומת</div></div>',
  '/two':head+'<label>מספר זהות<input id=a></label><label>מספר זהות של ההורה<input id=a2></label>',
  '/plain':head+'<input id=a><input id=b>',
  '/hidden':head+'<label>מספר זהות<input id=a style="display:none"></label><label>מספר זהות<input id=r readonly></label>'};
const OFF='--proxy-server=http://127.0.0.1:9'; // the test pages are served by the test itself, so nothing may reach a real host
let n=0;const ok=(c,m)=>{assert(c,m);n++;console.log('ok',m)};
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mosdit-ext-'));
  const ctx=await chromium.launchPersistentContext(dir,{channel:'chromium',headless:true,deviceScaleFactor:2,args:[OFF,'--disable-extensions-except='+EXT,'--load-extension='+EXT]});
  const outside=[];
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.protocol==='chrome-extension:')return r.continue();
    if(['login.education.gov.il','www.edu.gov.il','evil-education.gov.il.example','example.com'].includes(u.hostname))return r.fulfill({contentType:'text/html; charset=utf-8',body:PAGES[u.pathname]||head});
    outside.push(u.href);return r.abort()});
  const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker'),id=sw.url().split('/')[2];
  // Playwright can't click the toolbar icon, and activeTab is granted only by that click. The popup runs in a tab of its
  // own and mosditFill runs in the page with the arguments the popup passed. Permissions are asserted separately.
  const page=await ctx.newPage(),errors=[];
  async function popup(url){const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>m.type()==='error'&&errors.push(m.text()));
    await p.setViewportSize({width:330,height:560});
    await p.addInitScript(u=>{chrome.tabs.query=async()=>[{id:1,url:u}];chrome.scripting.executeScript=async a=>{window.asked=a;const r=await window.runFill(a.args);return [{result:r}]}},url);
    const src=fs.readFileSync(path.join(EXT,'fill.js'),'utf8');
    await p.exposeFunction('runFill',args=>page.evaluate(([s,a])=>{const w={};new Function('window',s)(w);return w.mosditFill(...a)},[src,args]));
    await p.goto('chrome-extension://'+id+'/popup.html');return p}
  const msg=p=>p.textContent('#msg'),val=s=>page.inputValue(s);
  const L='https://login.education.gov.il';

  await page.goto(L+'/login');let p=await popup(L+'/login');
  await p.waitForSelector('#v-new:not([hidden])');if(shots)await p.screenshot({path:shots+'/1-סיסמת-נעילה.png'});
  await p.fill('#p1','קצר');await p.fill('#p2','קצר');await p.click('#v-new .main');ok((await msg(p)).includes('קצרה'),'a short passphrase is refused');
  await p.fill('#p1',PASS);await p.fill('#p2',PASS+'x');await p.click('#v-new .main');ok((await msg(p)).includes('לא זהות'),'mismatch is refused');
  await p.fill('#p2',PASS);await p.click('#v-new .main');await p.waitForSelector('#v-edit:not([hidden])');
  await p.fill('#name','<img src=x onerror=alert(1)>');await p.fill('#tz','123456789');await p.fill('#mob','052-123-4567');await p.click('#v-edit .main');
  ok((await msg(p)).includes('ספרת הביקורת'),'a wrong check digit is refused');
  await p.fill('#tz',ID);await p.fill('#mob','03-1234567');await p.click('#v-edit .main');ok((await msg(p)).includes('נייד לא תקין'),'a landline is refused');
  await p.fill('#mob','+972 52-1234567');await p.click('#v-edit .main');await p.waitForSelector('#people li');
  ok(await p.locator('#people img').count()===0,'a name with HTML is shown as text');
  await p.click('#people .top .link');await p.fill('#name','ישראל ישראלי');await p.click('#v-edit .main');await p.waitForSelector('text=ישראל ישראלי');
  const disk=JSON.stringify(await p.evaluate(()=>chrome.storage.local.get()));
  ok(!disk.includes(ID)&&!disk.includes('1234567')&&!disk.includes('ישראל')&&!disk.includes(PASS),'storage holds no readable details');
  ok(!(await p.textContent('#people')).includes(ID),'the list shows only the last digits');

  await p.click('#people .main');await p.waitForFunction(()=>document.getElementById('msg').textContent.includes('מולא'));
  ok(await val('#tz')===ID&&await val('#mob')==='1234567'&&await val('#pre')==='052','id, prefix and number are filled');
  ok(await val('#user')===''&&await val('#pw')==='','user code and password are left empty');
  const log=await page.evaluate(()=>window.log);ok(log.includes('input:tz')&&!log.includes('submit')&&!log.includes('click'),'fields get input events, nothing is clicked or sent');
  if(shots){await p.screenshot({path:shots+'/2-מילוי.png'});await page.screenshot({path:shots+'/3-דף-ניסיון.png'})}
  ok(JSON.stringify(await p.evaluate(()=>asked.args[0]))===JSON.stringify({id:ID,mobile:MOB}),'the page gets only id and mobile, not the name');

  const go=async(url,sel='#people .main')=>{await page.goto(url);const q=await popup(url);await q.waitForSelector('#people li');return q};
  const press=async(q,sel='#people .main')=>{await q.click(sel);await q.waitForFunction(()=>document.getElementById('msg').textContent);return msg(q)};
  let q=await go('https://www.edu.gov.il/labels');await press(q);ok(await val('#a')===ID&&await val('#b')===MOB,'full number when there is no prefix list');
  q=await go(L+'/names');await press(q);ok(await val('#a')===ID&&await val('#b')===MOB&&await val('#c')==='','the one-time code field is never filled');
  q=await go(L+'/custom');let t=await press(q);ok(await val('#b')==='1234567'&&t.includes('קידומת'),'unknown prefix control: the user is told to choose it');
  q=await go(L+'/two');t=await press(q);ok(await val('#a')===''&&await val('#a2')===''&&t.includes('כמה שדות'),'two matching fields: nothing is guessed');
  q=await go(L+'/plain');t=await press(q);ok(await val('#a')===''&&t.includes('לא נמצא שדה'),'unmarked fields: nothing is guessed');
  await page.focus('#a');await press(q,'#people .row .link:nth-of-type(1)');ok(await val('#a')===ID,'the field the user clicked in is filled');
  q=await go(L+'/hidden');await press(q);ok(await page.evaluate(()=>a.value+r.value)==='','hidden and read-only fields are not filled');

  for(const bad of ['https://evil-education.gov.il.example/login','https://example.com/login','http://login.education.gov.il/login']){
    q=await go(bad);ok(await q.locator('#people .main').isDisabled(),'filling is off at '+bad);
    ok(await q.evaluate(()=>runFill([{id:'1',mobile:'2'},'auto',['education.gov.il','edu.gov.il']]))===null,'and the fill code itself refuses there')}

  await q.click('#lock');await q.waitForSelector('#v-locked:not([hidden])');
  await q.fill('#p','לא הסיסמה הנכונה');await q.click('#v-locked .main');await q.waitForFunction(()=>document.getElementById('msg').textContent);ok((await msg(q)).includes('לא נכונה'),'a wrong passphrase does not open');
  ok(Object.keys(await q.evaluate(()=>chrome.storage.session.get())).length===0,'locking clears the key from memory');
  await q.fill('#p',PASS);await q.click('#v-locked .main');await q.waitForSelector('#people li');ok(true,'the right passphrase opens');
  ok((await q.evaluate(()=>chrome.alarms.get('lock'))).name==='lock','the lock alarm is set');
  await q.evaluate(()=>chrome.storage.session.set({until:Date.now()-1}));await q.reload();await q.waitForSelector('#v-locked:not([hidden])');ok(true,'it locks when the idle time is over');
  await q.click('#v-locked [data-wipe]');ok(await q.evaluate(async()=>!!(await chrome.storage.local.get('vault')).vault),'one click does not delete');
  await q.click('#v-locked [data-wipe]');await q.waitForSelector('#v-new:not([hidden])');ok(Object.keys(await q.evaluate(()=>chrome.storage.local.get())).length===0,'the second click deletes everything');
  ok(await q.evaluate(()=>fetch('https://example.com/').then(()=>false,()=>true)),'the extension cannot make network requests');errors.splice(0,errors.length,...errors.filter(e=>!/example\.com/.test(e)));
  const m=JSON.parse(fs.readFileSync(EXT+'/manifest.json'));ok(!m.host_permissions&&!m.content_scripts&&m.permissions.join()==='activeTab,scripting,storage,alarms','no standing access to any site');
  ok(!outside.length,'no request left the browser');ok(!errors.length,'no script errors '+errors.join('|'));
  await ctx.close();await real();fs.rmSync(dir,{recursive:true,force:true});console.log(n+' checks passed')
})().catch(e=>{console.error(e);process.exit(1)});

/* The real chrome.scripting call, on a copy of the extension that gets access to the test host instead of a toolbar click. */
async function real(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mosdit-ext-')),copy=path.join(dir,'ext');fs.cpSync(EXT,copy,{recursive:true});
  const m=JSON.parse(fs.readFileSync(copy+'/manifest.json'));m.host_permissions=['https://login.education.gov.il/*'];fs.writeFileSync(copy+'/manifest.json',JSON.stringify(m));
  const ctx=await chromium.launchPersistentContext(dir+'/p',{channel:'chromium',headless:true,args:[OFF,'--disable-extensions-except='+copy,'--load-extension='+copy]});
  await ctx.route('https://login.education.gov.il/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:LOGIN}));
  const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker'),page=await ctx.newPage(),p=await ctx.newPage();
  await page.goto('https://login.education.gov.il/login');
  await p.addInitScript(()=>{const q=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=()=>q({url:'https://login.education.gov.il/*'})});
  await p.goto('chrome-extension://'+sw.url().split('/')[2]+'/popup.html');
  await p.fill('#p1',PASS);await p.fill('#p2',PASS);await p.click('#v-new .main');await p.waitForSelector('#v-edit:not([hidden])');
  await p.fill('#name','ניסיון');await p.fill('#tz',ID);await p.fill('#mob',MOB);await p.click('#v-edit .main');await p.click('#people .main');
  await p.waitForFunction(()=>/מולא|לא/.test(document.getElementById('msg').textContent)&&document.getElementById('msg').textContent!=='נשמר.');
  ok(await page.inputValue('#tz')===ID&&await page.inputValue('#mob')==='1234567'&&await page.inputValue('#pre')==='052','the real chrome.scripting call fills the page');
  await ctx.close();fs.rmSync(dir,{recursive:true,force:true})}
