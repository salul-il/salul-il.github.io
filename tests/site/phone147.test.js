/* The remarks of the acceptance of 1.46, mostly on a phone: actions at the side of a wide table, words that broke, missing spaces and two sentences. */
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{open,modules}=require('./harness.js');
let S,desk,phone;const OWN={amuta:'589999993',amuta_name:'עמותה לדוגמה'};
before(async()=>{S=await open();const u=await S.server.addUser({modules:await modules(S.server),max_institutions:3,license_until:'2099-01-01',institutions:[{code:'900001',name:'בית ספר לדוגמה',...OWN},{code:'900002',name:'תיכון לדוגמה',...OWN}]});
  const demo=fs.readFileSync(path.join(__dirname,'../../assets/demo-data.js'),'utf8');
  const start=async o=>{const p=await S.signIn(await S.context(o),u);await p.evaluate(demo);
    await p.evaluate(async()=>{const id=await Backend.uid();for(const [k,v] of Object.entries(window.MosditDemoData(new Date()).notes))await LocalFiles.setNote(id,k,v)});await p.reload();await p.waitForSelector('#main h1');await S.settle(p);return p};
  desk=await start({});phone=await start({viewport:{width:390,height:844},hasTouch:true})});
after(()=>S&&S.stop());
const tab=async(p,n)=>{await p.locator('#main .btabs button:visible').nth(n).click();await S.settle(p)};
/* the buttons in the last column of every table that ends with a column of actions, and where they are against the frame of their table */
const actions=p=>p.evaluate(()=>[...document.querySelectorAll('#main .scroll')].filter(s=>s.querySelector('thead th:last-child>.vh')).flatMap(s=>{const f=s.getBoundingClientRect();
  return [...s.querySelectorAll('tbody td:last-child button')].map(b=>{const r=b.getBoundingClientRect();return {t:b.innerText||b.getAttribute('aria-label'),wide:s.scrollWidth>s.clientWidth+2,in:r.left>=f.left-1&&r.right<=f.right+1}})}));

for(const w of [390,320])test(`on a phone of ${w} the buttons of every row are seen without scrolling to the side`,async()=>{
  await phone.setViewportSize({width:w,height:844});let wide=0;
  for(const [id,...tabs] of [['cash',2,3],['parents',0,3,4],['orgbudget'],['funds',2],['vacation',1,2],['vat'],['ofek'],['banktrial'],['timetable',1]]){await S.show(phone,id);
    for(const n of tabs.length?tabs:[null]){if(n!==null)await tab(phone,n);const A=await actions(phone);assert.ok(A.length,id+' '+n+' has no actions');wide+=A.filter(a=>a.wide).length;assert.deepEqual(A.filter(a=>!a.in),[],id+' '+n);
      assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),id+' is wider than the screen')}}
  assert.ok(wide>50,'the tables were not wide, so nothing was checked');await phone.setViewportSize({width:390,height:844})});

test('the column covers what is under it, in the colour of its row, and its buttons work',async()=>{
  await S.show(phone,'cash');await tab(phone,3);
  const x=await phone.evaluate(()=>{const s=[...document.querySelectorAll('#main .scroll')].find(s=>s.querySelector('tr.ch')&&s.querySelector('thead th:last-child>.vh')),bg=e=>getComputedStyle(e).backgroundColor,r=s.querySelector('tr.ch'),o=s.querySelector('tbody tr:not(.ch)');
    return {on:bg(r.lastElementChild)===bg(r.firstElementChild),plain:bg(o.lastElementChild),head:bg(s.querySelector('th:last-child'))}});
  assert.ok(x.on,'a marked row');assert.doesNotMatch(x.plain+x.head,/, 0\)|transparent/);
  const rows=phone.locator('#main .scroll tbody tr:visible'),n=await rows.count(),b=phone.locator('#main .scroll td:last-child button[data-ask]:visible').first();await b.click();
  const yes=phone.locator('#main td button:visible').filter({hasText:/כן|מחיקה/}).first(),box=await yes.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=390,'the question is outside the screen');await yes.click();await S.settle(phone);assert.equal(await rows.count(),n-1)});

test('a table without a column of actions, and a page on paper, stay as they were',async()=>{
  const stuck=()=>phone.evaluate(()=>[...document.querySelectorAll('#main .scroll :is(th,td)')].filter(e=>getComputedStyle(e).position==='sticky').length);
  await S.show(phone,'timetable');await tab(phone,3);assert.equal(await stuck(),0);
  await S.show(phone,'cash');await tab(phone,2);assert.ok(await stuck()>0);await phone.emulateMedia({media:'print'});assert.equal(await stuck(),0);await phone.emulateMedia({media:null})});

test('the reform and the base of the job are seen on a computer',async()=>{await S.show(desk,'staff');
  assert.ok(await desk.evaluate(()=>{const s=document.querySelector('#main .scroll');return s.scrollWidth<=s.clientWidth+1}));
  await desk.locator('[data-i="0"][data-c="s"]').fill('0.66667');assert.ok(await desk.locator('[data-i="0"][data-c="s"]').evaluate(e=>e.scrollWidth<=e.clientWidth),'the number is cut')});

test('a tag in a narrow table is one line',async()=>{await phone.setViewportSize({width:320,height:844});await S.show(phone,'monthly');
  const h=await phone.evaluate(()=>{const e=[...document.querySelectorAll('#main .scroll td .pill')].pop();document.querySelectorAll('#main .scroll td .pill').forEach(x=>{x.textContent='עוד לא מולא'});return e.getBoundingClientRect().height});assert.ok(h<30,h+' pixels');await phone.setViewportSize({width:390,height:844})});

test('spaces: classes under their field, a heading over its table, the notes, and the tags of the license',async()=>{
  const gap=(p,a,b)=>p.evaluate(([a,b])=>{const x=document.querySelector(a),y=b?document.querySelector(b):x.nextElementSibling;return y.getBoundingClientRect().top-x.getBoundingClientRect().bottom},[a,b]);
  await S.show(phone,'timetable');assert.ok(await gap(phone,'#main .row:has(#cn)','#main .chips')>=8);
  await S.show(phone,'scenarios');assert.ok(await gap(phone,'#main h2:has(+.scroll)')>=10);
  await S.show(phone,'parents');assert.ok(await gap(phone,'#pn','#main .btabs')>=12);
  await S.show(phone,'license');const t=await phone.evaluate(()=>[...document.querySelectorAll('#main p:has(>.pill+.pill) .pill')].map(e=>{const r=e.getBoundingClientRect();return [r.top,r.bottom]}));
  const tops=[...new Set(t.map(x=>x[0]))];assert.ok(tops.length>1);for(const y of tops)assert.ok(t.every(([a,b])=>a>=y||b<=y-3),'two lines of tags touch');
  await S.show(desk,'license');const f=await desk.locator('#li-add input').evaluateAll(l=>l.map(e=>{const r=e.getBoundingClientRect();return Math.round(r.top)+'/'+Math.round(r.height)}));assert.equal(new Set(f).size,1,f.join(' '))});

test('the split of an expense says that it is not saved with the calculation',async()=>{await S.show(phone,'vat');assert.match(await phone.locator('#vsp').innerText(),/לא נשמרת בתיק/)});

test('the monthly report says how a transfer between two accounts is counted, and only where there are two',async()=>{
  const LINE=/העברה בין שני חשבונות של אותו מוסד נספרת גם/;await S.show(phone,'monthly');assert.match(await phone.locator('#main').innerText(),LINE);
  await phone.evaluate(async()=>{const id=await Backend.uid(),k='cash',c=structuredClone(await LocalFiles.getNote(id,k));c.accounts=c.accounts.slice(0,1);await LocalFiles.setNote(id,k,c)});
  await phone.reload();await phone.waitForSelector('#main h1');await S.settle(phone);await S.show(phone,'monthly');assert.match(await phone.locator('#main').innerText(),/יצא ב/);assert.doesNotMatch(await phone.locator('#main').innerText(),LINE)});

test('nothing went wrong in the pages',()=>assert.deepEqual(S.problems,[]));
