/* What was found by looking at every screen as a customer does (work 26): on paper, in the list of saved calculations and in the yearly budget. */
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{open,modules,BROWSER}=require('./harness.js');
let S,p;
before(async()=>{S=await open();const u=await S.server.addUser({modules:await modules(S.server),max_institutions:3,license_until:'2099-01-01',institutions:[{code:'900001',name:'בית ספר לדוגמה'}]});
  p=await S.signIn(await S.context(),u);await p.evaluate(fs.readFileSync(path.join(__dirname,'../../assets/demo-data.js'),'utf8'));
  await p.evaluate(async()=>{const id=await Backend.uid();for(const [k,v] of Object.entries(window.MosditDemoData(new Date()).notes))await LocalFiles.setNote(id,k,v)});await p.reload();await S.settle(p)});
after(()=>S&&S.stop());
const pages=async()=>(await p.pdf({format:'A4'})).toString('latin1').match(/\/Type\s*\/Page\b/g).length;

test('a screen that is printed on its side has no empty page before it or after it',{skip:BROWSER!=='chromium'&&'no PDF in this browser'},async()=>{
  await S.show(p,'absence');await p.locator('#main .btabs button:visible').nth(1).click();await S.settle(p);assert.equal(await pages(),2,'the month of absences: its table is as wide as the page on its side, and the note under it goes to the next one');
  await S.show(p,'timetable');await p.locator('#main .btabs button:visible').nth(4).click();await S.settle(p);assert.equal(await pages(),3,'the timetable, two days on a page')});

test('the yearly budget opens on the year of today, and not on the first one that was written',async()=>{
  await S.show(p,'orgbudget');assert.match(await p.locator('#oc option:checked').innerText(),/תשפ״ז/);assert.ok(await p.locator('#oc option').count()>1)});

test('a saved result with words is read from right to left: the amount and then the words',async()=>{
  await S.show(p,'loan');for(const [i,v] of [[0,'100000'],[1,'5'],[2,'120']])await p.locator('#main input:visible').nth(i).fill(v);
  await p.locator('#main button:visible').filter({hasText:'שמור בתיק'}).click();const v=p.locator('#hist .v').first();await v.waitFor();assert.match(await v.innerText(),/לחודש/);
  const x=await v.evaluate(e=>{const t=e.firstChild,s=t.data,at=i=>{const r=document.createRange();r.setStart(t,i);r.setEnd(t,i+1);return r.getBoundingClientRect().left};return {word:at(s.indexOf('ל')),digit:at(s.search(/\d/)),text:s}});
  assert.ok(x.text.indexOf('ל')<x.text.search(/\d/)?x.word>x.digit:x.digit>x.word,JSON.stringify(x))});

test('nothing went wrong in the pages',()=>S.clean?S.clean():assert.deepEqual(S.problems,[]));
