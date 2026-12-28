/* What comes first on the screen of a phone: the dates before the form that adds one, my own tasks, and the lists before the form of a new list. */
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{open,modules}=require('./harness.js');
let S,p,u,demo;const PHONE={viewport:{width:390,height:844},hasTouch:true};
const day=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
before(async()=>{S=await open();u=await S.server.addUser({modules:await modules(S.server),max_institutions:3,license_until:'2099-01-01',institutions:[{code:'900001',name:'בית ספר לדוגמה'}]});
  demo=fs.readFileSync(path.join(__dirname,'../../assets/demo-data.js'),'utf8');p=await S.signIn(await S.context(PHONE),u);await p.evaluate(demo);
  await p.evaluate(async()=>{const id=await Backend.uid(),d=window.MosditDemoData(new Date());for(const [k,v] of Object.entries(d.notes))await LocalFiles.setNote(id,k,v);for(const i of d.items)if(i.kind==='task'&&(i.src||'self')==='self')await Backend.put(i)});
  await p.reload();await p.waitForSelector('#main h1');await S.settle(p)});
after(()=>S&&S.stop());
const top=(q,s)=>q.locator(s).first().evaluate(e=>e.getBoundingClientRect().top+scrollY),chosen=q=>q.locator('.ttabs [aria-selected=true]').innerText();

test('home: with nothing from the mail, my own tasks are open. A tab that was pressed stays',async()=>{
  await S.show(p,'dashboard');assert.match(await chosen(p),/המשימות שלי\s*[1-9]/);assert.ok(await p.locator('#win-self').evaluate(e=>!e.inert&&e.getBoundingClientRect().left>=0&&e.getBoundingClientRect().right<=391));
  await p.click('#wt-2');await S.show(p,'calendar');await S.show(p,'dashboard');assert.match(await chosen(p),/גופים אחרים/)});

test('calendar: the first task is on the first screen, and adding and choosing are closed above it',async()=>{
  await S.show(p,'calendar');assert.ok(await top(p,'#main .ulist li')<844,'the first task is under the first screen');assert.ok(!await p.isVisible('#cf'));assert.ok(!await p.isVisible('[data-cp]'));
  await p.locator('summary',{hasText:'הוספת משימה'}).click();await p.fill('#cn','משימה מהטלפון');await p.fill('#cdt',day(2));await p.click('#cf [type=submit]');await p.locator('.ulist li',{hasText:'משימה מהטלפון'}).waitFor();
  await p.locator('summary',{hasText:'מה מוצג לי: הכול'}).click();await p.locator('[data-cp]').first().check();assert.ok(await p.isVisible('[data-cp]'),'the choice closed after the first box');assert.ok(await p.locator('summary',{hasText:/^מה מוצג לי$/}).count());await p.locator('[data-cp]').first().uncheck()});

for(const [id,form,sum,name,year,pick,next] of [['parents','#pn','רשימה חדשה','#pi','#py','#pc','.btabs'],['orgbudget','#on','תקציב חדש','#oi','#oy','#oc','#oall, .calc']])
test(id+': with a list, the form of a new one is closed, and still works',async()=>{
  await S.show(p,id);assert.ok(await p.isVisible(pick));assert.ok(!await p.isVisible(name));const n=await p.locator(pick+' option').count();assert.ok(await top(p,'#main '+next)<844,'the list itself is under the first screen');
  await p.locator(form+' summary',{hasText:sum}).click();await p.fill(name,'מוסד נוסף');await p.fill(year,'תשפ״ח');await p.click(form+' [type=submit]');await S.settle(p);
  assert.equal(await p.locator(pick+' option').count(),n+1);assert.match(await p.locator(pick+' option:checked').innerText(),/מוסד נוסף/);assert.ok(!await p.isVisible(name))});

test('without a list the form is open, and the calendar on a computer is as it was',async()=>{
  const v=await S.server.addUser({modules:await modules(S.server),license_until:'2099-01-01'}),q=await S.signIn(await S.context(),v);
  for(const [id,f] of [['parents','#pi'],['orgbudget','#oi']]){await S.show(q,id);assert.ok(await q.isVisible(f),id);assert.equal(await q.locator('#main form details').count(),0)}
  await S.show(q,'calendar');assert.ok(await q.isVisible('#cf'));assert.ok(await q.isVisible('[data-cp]'));assert.ok(await top(q,'[data-cp]')<await top(q,'#cf')&&await top(q,'#cf')<await top(q,'.btabs'));
  await S.show(q,'dashboard');assert.match(await q.locator('#wt-0').getAttribute('aria-selected')||'',/true/)});

test('nothing went wrong in the pages',()=>assert.deepEqual(S.problems,[]));
