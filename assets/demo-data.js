/* demo-data.js: the invented data of the sample institution (demo.js loads this file only there).
   Every name is built from the word "דוגמה", so none can be taken for a real person or institution, and all dates are
   counted from the day it is opened, so the sample does not grow old. A new screen that keeps data should get some here.
   The screens show one institution told in one story: what is kept per institution carries inst and amuta (else it vanishes
   when an institution is chosen at the top), and the same number of pupils, pay and income appears on every screen. */
(function(){
"use strict";
window.MosditDemoData=now=>{
const p2=n=>String(n).padStart(2,'0'),iso=d=>d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
const day=n=>iso(new Date(now.getFullYear(),now.getMonth(),now.getDate()+n)),month=(n,d)=>iso(new Date(now.getFullYear(),now.getMonth()+n,d));
const ym=n=>month(n,1).slice(0,7),my=n=>{const [y,m]=ym(n).split('-');return m+'/'+y},il=s=>s.split('-').reverse().join('/');
const Y=MosditCohort.schoolYear(now),HY=MosditCohort.HEB[Y]||String(Y),HP=MosditCohort.HEB[Y-1]||String(Y-1),ts=n=>+now-n*864e5;
const AM='589999993',A='בית ספר לדוגמה',B='תיכון לדוגמה',CA='900001',CB='900002',OA={inst:CA,amuta:AM},OB={inst:CB,amuta:AM};
/* a number with a correct check digit that nobody has: eight digits that start with zeros */
const idNo=n=>{const b=p2(n).padStart(8,'0');let s=0;for(let i=0;i<8;i++){const x=+b[i]*(i%2+1);s+=x>9?x-9:x}return b+(10-s%10)%10};
const FIRST=['אביגיל','אורי','איילה','אלון','גילי','דניאל','הדס','יונתן','יעל','כרמל','ליאור','מאיה','נועם','נועה','עומר','עינב','רוני','שחר','שיר','תמר'];

/* ---------- pupils and what parents pay (agorot) ---------- */
const CLS=['א1','ב1','ג1','ד1','ה1','ו1'];
/* pupils in each class by the file of the Ministry (sacal). The institution's own list has one more in the second class */
const SIZE=[26,27,25,28,24,26],PUPILS=SIZE.reduce((a,b)=>a+b)+1;
const kids=CLS.flatMap((c,j)=>Array(SIZE[j]+(j===1?1:0)).fill(c)).map((cls,i)=>({id:'k'+i,name:FIRST[i%20]+' דוגמה '+(i+1),cls,parent:i===16?'כרמי לדוגמה':i===42||i===120?'שקדי לדוגמה':'הורה לדוגמה '+(i+1)}));   // k42 and k120 are of one family, and both are late
const start=(Y-1)+'-09-10',charges=[{id:'c1',name:'תל״ן',type:'תל״ן',ag:80000,due:start,n:10,cls:''},{id:'c2',name:'טיול שנתי',type:'תשלומי רשות',ag:18000,due:day(40),n:1,cls:'ד1, ה1, ו1'},{id:'c3',name:'ביטוח תאונות אישיות',type:'תשלומי חובה',ag:4900,due:start,n:1,cls:''}];
const pays=[],pay=(k,date,ag,how,c)=>pays.push({id:'p'+pays.length,kid:k.id,date,ag,how,c});
const later=i=>{const [y,m,d]=start.split('-').map(Number);return iso(new Date(y,m-1+i,d))};
kids.forEach((k,i)=>{if(later(0)>day(0))return;pay(k,start,4900,'אשראי','c3');
  for(let j=0;j<10;j++){const d=later(j);if(i%5===4?j<8:d<=day(0)&&!(i%13===3&&j>1))pay(k,d,8000,i%5===4?'שיק':'הוראת קבע','c1')}});
const parents=[{id:'demoset',name:A,year:HY,kids,charges,over:{'k5|c1':40000},pays,...OA,
  calls:[{id:'f1',kids:['k16'],at:day(-4),how:'msg',res:'told'},{id:'f2',kids:['k3'],at:day(-20),how:'tel',res:'pay',by:day(-3)}]}];

/* ---------- staff and the timetable ---------- */
const SUBJ=['עברית','חשבון','תנ״ך','מדעים','אנגלית','ספורט'],classes=CLS.map((name,i)=>({id:'cl'+i,name}));
const staff=[...SUBJ.map((s,i)=>({id:'t'+i,name:FIRST[i+1]+' דוגמה',table:'12',base:'',others:i===4?'20':'',roles:[{id:'class',name:'מחנך כיתה',pct:'10',hours:'0'}],bagrut:[]})),
  {id:'t6',name:'שחר דוגמה',table:'-1',base:'36',others:'',roles:[],bagrut:[]},
  {id:'t7',name:'ארבל דוגמה',table:'-1',base:'40',others:'',roles:[],bagrut:[],clock:[0,1,2,3,4,5].map(d=>d<5?{a:'07:30',b:d===2?'14:00':'15:30',r:'30'}:{a:'',b:'',r:''})}];
const slots={},left=SUBJ.map(()=>({ind:5,stay:5}));
for(let d=0;d<5;d++)for(let h=1;h<=8;h++)SUBJ.forEach((s,i)=>{const k=`t${i}|${d}|${h}`;
  if(h<=5)slots[k]={t:'front',c:'cl'+(i+d+h)%6,b:s};else if(h===6+(i+d)%2&&left[i].ind){left[i].ind--;slots[k]={t:'ind',c:'',b:''}}else if(left[i].stay&&h>=6){left[i].stay--;slots[k]={t:'stay',c:'',b:''}}});
/* a teacher of small groups, whose mornings have free and staying hours: the one who is offered as a substitute */
for(let d=0;d<5;d++)for(let h=1;h<=5;h++)if((d+h)%5!==4)slots[`t6|${d}|${h}`]={t:(d+h)%5===2?'stay':'ind',c:'',b:''};
const timetable={v:1,cur:'demover',versions:[{id:'demover',...OA,from:(Y-1)+'-09-01',to:Y+'-06-30',hours:[8,8,8,8,8,0],std:{h:String(Object.keys(slots).length+6),t:['front','ind','stay','role']},classes,staff,slots,acts:[{name:'אסיפת הורים',date:day(12),hours:'3',who:''}],gan:{gans:['א','ב','ג'].map((n,i)=>({id:'gan'+i,name:'גן לדוגמה '+n,off:i}))}}]};

/* who is away: one teacher last week, with an outside substitute, and one on the coming school day, still open */
const school=(n,by)=>{let i=n;while(new Date(now.getFullYear(),now.getMonth(),now.getDate()+i).getDay()>4)i+=by;return day(i)};
const gone=school(-7,-1),next=school(0,1);
const absence={v:1,rows:[{id:'a1',who:'t1',from:gone,to:gone,type:'duty'},{id:'a2',who:'t2',from:next,to:next,type:'sick'}],
  covers:Object.fromEntries([1,2,3,4,5].map(h=>[`a1|${gone}|${h}`,{by:'x:e1',st:''}])),ext:[{id:'e1',name:'מחליפה לדוגמה'}],off:[],offer:['win','stay','edge'],ind:false,admin:false};

/* ---------- the yearly budget ---------- */
const PARTS=[['אחזקה',90000],['פעילות חברתית',60000],['כיבוד',15000],['שונות',20000]];
/* the camp and the party of this year have not taken place, so they have a plan and no cost. done: a year that is over */
const budget=(id,name,year,k,done)=>({id,name,year,frame:String(190000*k),parts:PARTS.map(([n,a])=>({name:n,amount:String(a*k)})),acts:[
  {id:id+'a',cat:'מחנה חורף',name:'מחנה חורף',part:'פעילות חברתית',items:[['אולם','אולמי לדוגמה',9000,9200],['מרצה','',2500,2500],['כיבוד','קייטרינג לדוגמה',6000,6450],['פרסים','',1500,1320]]},
  {id:id+'g',cat:'כנס פתיחת שנה',name:'כנס פתיחת שנה',part:'פעילות חברתית',items:[['הרצאה','מרצה לדוגמה',2800,2800],['כיבוד','קייטרינג לדוגמה',3400,3560]]},
  {id:id+'b',cat:'מסיבה',name:'מסיבת סיום',part:'פעילות חברתית',items:[['הגברה','הגברה לדוגמה',3500,3400],['כיבוד','קייטרינג לדוגמה',5000,5150],['ניקיון','',800,800]]}]
  .concat([['אחזקה','תיקונים לפני פתיחת השנה',[['צבע','צבעי לדוגמה',18000,17400],['אינסטלציה','אינסטלטור לדוגמה',7500,8150]]],['אחזקה','ניקיון, ספטמבר עד דצמבר',[['ניקיון','ספק ניקיון לדוגמה',20800,15600]]],['כיבוד','כיבוד לחדר המורים',[['כיבוד','קייטרינג לדוגמה',6000,4380]]],['שונות','ציוד משרדי',[['נייר וטונר','ציוד לדוגמה',5200,3940]]]]
    .map(([part,name,items],i)=>({id:id+'cdef'[i],cat:'אחר',name,part,items})))
  .map(a=>({...a,items:a.items.map(([name_,supplier,plan,act])=>({name:name_,supplier,plan:String(Math.round(plan*k)),actual:done||!/^(מחנה|מסיבת)/.test(a.name)?String(Math.round(act*k)):''}))}))});
const orgbudget=[budget('b1',A,HP,.95,true),{...budget('b2',A,HY,1,false),buy:[{name:'הגברה',rent:'',price:'9800',keep:'400',life:'6'}]},budget('b3',B,HY,.8,false)];

/* ---------- bank accounts ---------- */
/* what the Ministry pays the school every month. Last month one item came short, and the bank shows it as well */
const MAIN='מוכרים סגורים - חרדי',AIDES='סייעות כיתתיות',PAID=[[MAIN,69167],['מזכירים',6800],[AIDES,10200],['הזנת יוח"א',2215]].map(([t,s])=>({t,s:m=>t===AIDES&&m===-1?s/2:t===MAIN?s+m*90:s}));
const moe=m=>PAID.reduce((n,p)=>n+p.s(m),0);
const cents=x=>Math.round(x*100)/100;
/* L: what repeats every month. once: single movements, each with its own date */
const moves=(bal,L,once=[])=>{const out=once.slice();for(let m=-3;m<=0;m++)L.forEach(([d,text,net])=>out.push([month(m,d),text,typeof net==='function'?net(m):net]));
  return out.filter(([date,,net])=>net&&date<=day(-1)&&date>=month(-3,1)).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(([date,text,net])=>({date,net,text,bal:bal=cents(bal+net)}))};
/* what the parents paid in a month is one deposit, the same sum as on their own screen */
const taken=m=>pays.filter(p=>p.date.slice(0,7)===ym(m)).reduce((n,p)=>n+p.ag,0)/100;
/* two expenses of the requests screen that were paid from this account */
const SNACKS=2450.5,PAPER=1240,snacksOn=day(-11),paperOn=day(-44);
const flow=[[[1,'העברה לחשבון פעילות',-1500],[1,'משכורות עובדים',m=>-72000-(m+3)*150],[2,'שכירות, מבנה לדוגמה',-11000],[3,'העברה להסעות לדוגמה',m=>m?0:-4200],[5,'ספק ניקיון לדוגמה',-5200],[10,'גביית תשלומי הורים',taken],[12,'העברה מאת '+kids[16].parent,m=>m?0:160],[15,'החזר הלוואה',-3618.1],[18,'חשמל ומים',m=>-2600-(m+3)*70],[28,'משרד החינוך, תקציב חודשי',moe]],
  [[paperOn,'ציוד לדוגמה',-PAPER],[snacksOn,'קייטרינג לדוגמה',-SNACKS]]];
/* in the summer the parents do not pay, so the account starts with enough for it */
const bank=moves(Math.max(90400,8000-Math.min(...moves(0,...flow).map(r=>r.bal))),...flow);
const side=moves(21600,[[1,'העברה מחשבון שוטף',1500],[12,'קייטרינג לדוגמה',m=>-900-(m+3)*120],[28,'עמלת בנק',-18]]);
const high=moves(38200,[[1,'משכורות עובדים',-61500],[5,'ספק ניקיון לדוגמה',-4300],[18,'חשמל ומים',-3900],[28,'משרד החינוך, תקציב חודשי',75000]]);
const line=(id,kind,name,amount,d,own)=>({id,...(own||OA),dir:/^(moe|parents|inc)$/.test(kind)?'in':'out',kind,name,amount,freq:'m',day:d,from:'',to:'',src:''});
/* the monthly transfer to the second account: two were approved, and the last ones wait on the screen of the trial balance */
const BN=['חשבון שוטף לדוגמה','חשבון פעילות לדוגמה'],BT={own:Object.fromEntries([-3,-2].map(m=>[[...BN,month(m,1),month(m,1),1500,1].join('|'),true])),sec:{'+קייטרינג לדוגמה':'ex_food'}},banktrial={by:{'':BT,['i:'+CA]:BT}};
const cash={accounts:[['ac1','חשבון שוטף לדוגמה',bank,30000,OA],['ac2','חשבון פעילות לדוגמה',side,0,OA],['ac3','חשבון התיכון לדוגמה',high,20000,OB]].map(([id,name,rows,line,own])=>({id,name,rows,manual:null,line,...own})),
  plan:[line('l1','moe','תקציב חודשי',88300,28),line('l2','salary','משכורות',72600,1),line('l3','supp','ניקיון',5200,5),line('l4','loan','החזר הלוואה',3618.1,15),line('l5','exp','חשמל ומים',2800,18),line('l10','exp','שכירות',11000,2),
    line('l6','moe','תקציב חודשי',75000,28,OB),line('l7','salary','משכורות',61500,1,OB),line('l8','supp','ניקיון',4300,5,OB),line('l9','exp','חשמל ומים',3900,18,OB)],end:'school',parents:true,rate:'90',supp:false,suppDay:'10',
  commits:[['lease','מבנה לדוגמה',day(190),'ask',60,11000,'1',month(1,2)],['contract','מיזוג לדוגמה',day(25),'auto',30,1800,'3',month(1,15)],['ins','ביטוח לדוגמה',day(75),'no',30,9600,'12',month(3,1)]]
    .map(([type,name,end,after,before,amount,freq,pay],i)=>({id:'ct'+i,...OA,type,name,end,after,before,amount,freq,pay}))};

/* ---------- payments to pension and study funds (agorot) ---------- */
const fund=(id,name,kind,rates)=>({id,name,kind,from:ym(-3),to:'',...OA,...rates}),fundtrack={funds:[fund('f1','קרן פנסיה לדוגמה','pension',{rate:'teach'}),fund('f2','קרן השתלמות לדוגמה','study',{rate2:'teach'})],rows:{},pay:{}};
for(let m=-3;m<0;m++){const d=month(m+1,8);if(d>day(0))continue;
  [['f1',1044000],['f2',604800]].forEach(([id,ag])=>{const back=id==='f2'&&m===-2?84000:0;fundtrack.rows[id+'|'+ym(m)]={rep:ag,repD:d,dep:ag,depD:d,acc:ag-back,accD:d,...(back?{ret:back,cnt:1,why:'det'}:{})}})}

/* ---------- three years ahead, and the lines of the monthly report ---------- */
const no=()=>['','',''],scen=(name,o)=>({name,stu:no(),cls:no(),sal:no(),cut:no(),inc:no(),oth:no(),exp:no(),size:'',cost:'',once:'',...o});
const plan=(students,per,other,salary,fixed)=>({year:Y,base:{students:String(students),per:String(per),other:String(other),salary:String(salary),each:'250',fixed:String(fixed)},cur:0,src:'',list:[
  scen('פחות תלמידים',{stu:['-8','-5',''],exp:['2','2','2']}),scen('כיתה חדשה',{cls:['1','',''],size:'24',cost:'140000',once:'25000'}),scen('עליית שכר',{sal:['3','2','2'],inc:['2','2','2']})]});
const scenarios={'-':plan(PUPILS+120,7108,201000,1609000,384000),[CA]:plan(PUPILS,6750,137000,871000,264000),[CB]:plan(120,7500,64000,738000,120000)};
const said={add:'אישור תוספת של 3,000 ₪ לפעילות החורף',note:'הטיול השנתי נדחה לחודש הבא.'},monthly={to:'הבעלות',hide:{},text:{['all:'+ym(-1)]:said,['i'+CA+':'+ym(-1)]:said}};
/* closing a month: the month before last is closed, and last month is in the middle. What is still open there is open on the other screens too */
const own=[{id:'o1',name:'דיווח לרשות המקומית'}],marks=(m,ids)=>{const r={};ids.forEach((id,i)=>{const d=month(m+1,3+i%7);if(d<=day(0))r[id]=d});return r};
const shut={...marks(-2,['bank','mitar','req','inv','abs','pay','wage','tax','funds','par','bud','rec','o1']),all:month(-1,9)};
monthly.close={own,off:{},marks:{['i'+CA]:{[ym(-2)]:shut,[ym(-1)]:marks(-1,['bank','inv','abs','pay','wage','par'])}}};

/* what the Ministry paid in a month (the same sum as in its file and in the bank), and what the salaries of that month cost when they were paid on the first of the next */
const wage=m=>72000+(m+4)*150,use={};for(let m=-4;m<0;m++){const c=wage(m),pen=c*.09,sev=c*.06,ni=c*.05;
  use[ym(m)]={in:{sum:moe(m),back:0,list:PAID.map(p=>[p.t,p.s(m)])},pay:{cost:c,gross:cents(c-pen-sev-ni),n:7,list:[['פנסיה',cents(pen)],['פיצויים',cents(sev)],['ביטוח לאומי',cents(ni)]]}}}
const ministryuse={bodies:{['i'+CA]:{from:90,m:use}}};

/* a vacation plan for each of the two institutions, one plan in the browser for each */
const vac=(name,a,b,h)=>({name,from:day(a),to:day(b),off:'',ent:String(h*2),hours:[{basic:String(h)}],inst:{}});
const vacations={list:[{...OA,rate:'100',types:[{name:'תקשורת',n:'2'}],vacs:[vac('חופשה לדוגמה א',-20,-14,30),vac('חופשה לדוגמה ב',25,32,40)]},{...OB,rate:'100',types:[{name:'רגשי',n:'2'}],vacs:[vac('חופשה לדוגמה א',-20,-14,24)]}]};

/* saved calculations, exactly as the screens save them. The budget one fits the sample files of that screen. */
const CALCS=[
  {topic:'budget',label:'תקציב כולל לחודש '+my(0),value:'₪88,382',detail:'לפני ₪88,382',inst:CA,inputs:{_month:my(0),_hours:{},_aff:{},_before:88381.7}},
  {topic:'salary',label:'שכר ברוטו ₪11,800.00',value:'₪9,178.88 נטו',detail:'עלות ₪15,317.92',inst:CA,inputs:{sc:'100',gr:'11800',cj:'teach',cp:'7',cs:'reg','e-tax':'4','e-ni':'3.1093','e-health':'3.9036','e-pen':'7','e-edu':'4.2','r-ni':'5.5829','r-pen':'7.5','r-sev':'8.33','r-edu':'8.4'}},
  {topic:'loan',label:'הלוואה ₪120,000 · 5.4% · 36 ח׳',value:'₪3,618.10 לחודש',detail:'סך ריבית ₪10,252',inst:CA,inputs:{lp:'120000',lr:'5.4',ln:'36'}},
  {topic:'vat',label:'הוספת מע״מ ל-₪4,200.00',value:'₪4,956.00',detail:'מע״מ ₪756.00',inputs:{va:'4200',vr:'18',_mode:'add'}}];

/* ---------- saved rows: tasks, documents, a topic of the user's own, calculations ---------- */
const have=x=>({s:'have',x:x||''});
const docs=(inst,name,d)=>({kind:'docs',key:'docs-'+inst,topic:'docs',inst,name,type:'school',docs:d,own:{},ts:ts(3)});
const task=(key,name,due,src,done)=>({kind:'task',key,name,src,done:!!done,due,ts:ts(5)});
const items=[
  task('demo1','לאסוף אישור כיבוי אש מהיועץ',day(6),'self'),task('demo2','לשלוח להורים מכתב על הטיול השנתי',day(3),'self'),task('demo3','לעדכן את רשימת מורשי החתימה',day(-2),'self'),task('demo4','להזמין ציוד משרדי',day(-9),'self',true),{...task('demo5','להעביר לחשבות השכר את השעות של החודש',day(9),'self'),rep:'month',from:day(9)},
  docs(CA,A,{license:have(Y+'-08-31'),declare:have(),safety:have(day(20)),use:have(Y+'-08-31'),permit:have(),health:have(day(160)),teachers:have(),service:have(),plans:have(),infra:have(),fire:have(day(18)),elec1:have(day(400)),elec2:have(day(210)),insur:have(day(95)),nihul:have(day(120)),tax:have(day(100))}),
  docs(CB,B,{license:have(Y+'-08-31'),declare:have(),safety:{s:'missing',x:''},use:have(Y+'-08-31'),permit:have(),health:have(day(-12)),teachers:{s:'missing',x:''},service:have(),fire:have(day(-4)),insur:have(day(60)),nihul:have(day(120)),tax:have(day(100))}),
  /* the file of the association: the reports of the round that is open now */
  {kind:'docs',key:'amuta-'+AM,topic:'docs',amuta:AM,name:'עמותה לדוגמה',ts:ts(6),y:{[now.getFullYear()-(now.getMonth()<6?1:0)]:{a:day(45),m:{fin:{s:'done',d:day(-10)},verbal:{s:'done',d:day(-10)}}}},
    docs:{cert:have(day(25)),reg:have(),bylaws:have(),members:have(),board:have(),minutes:{s:'missing',x:''},sign:have(),two:have(),audit:have()},ev:{e1:{k:'address',on:day(-6)}},mt:{m1:{k:'board',on:day(-20),p:true},m2:{k:'board',on:day(-50)}}},
  ...CALCS.map((c,i)=>({kind:'calc',key:'democ'+i,...c,...(c.inst?{amuta:AM,year:'s'+Y}:{}),ts:ts(i*4+1)}))];

/* ---------- requests: the visitor is the manager who approves ---------- */
const orgs=[{id:'o1',name:A,kind:'institution',write:true,all:true,manages:true,top:true,pays:true},{id:'o2',name:B,kind:'institution',write:true,all:true,manages:true,top:true,pays:true}];
const WHO={me:'משתמש לדוגמה',s1:'רכזת לדוגמה',s2:'מזכירה לדוגמה',h1:'אב בית לדוגמה'};let seq=0,rows=[];
const at=n=>new Date(ts(n)).toISOString();
const add=(org,kind,status,by,n,data,more)=>{const steps=[{at:at(n),action:status==='recorded'?'record':'submit',note:'',by:WHO[by]}],when=at(Math.max(0,n-1));
  if(['approved','paid','ordered'].includes(status))steps.push({at:when,action:'approve',note:'',rev:1,by:WHO.me});if(status==='paid')steps.push({at:when,action:'pay',note:'',by:WHO.me});if(status==='in_progress')steps.push({at:when,action:'start',note:'',by:WHO.h1});
  const amount=kind==='activity'?data.items.reduce((s,i)=>s+ +i.plan,0):+data.amount||0;
  const r={id:'r'+ ++seq,org,kind,status,rev:1,activity:null,amount,data:{note:'',...data},handler:null,handler_name:null,paid_on:status==='paid'?when.slice(0,10):null,by,by_name:WHO[by],created_at:at(n),updated_at:when,steps,...more};rows.push(r);return r};
const act=add('o1','activity','approved','s1',20,{title:'מחנה חורף',category:'מחנה חורף',part:'פעילות חברתית',date:day(15),items:[{name:'אולם',supplier:'אולמי לדוגמה',plan:'9000'},{name:'כיבוד',supplier:'קייטרינג לדוגמה',plan:'6000'}]});
add('o1','expense','submitted','s1',2,{title:'מקדמה לאולם',supplier:'אולמי לדוגמה',amount:'3000',date:day(-3),doc_kind:'demand',doc_no:'1042',pay_to:'supplier'},{activity:act.id});
add('o1','expense','paid','s1',12,{title:'כיבוד למחנה',supplier:'קייטרינג לדוגמה',amount:String(SNACKS),date:day(-13),doc_kind:'invoice',doc_no:'778',pay_to:'supplier'},{activity:act.id});
/* paid, and already inside the cost that was typed in the yearly budget. On the first weeks of a school year it belongs to the year before */
const paper=add('o1','expense','paid','s2',45,{title:'נייר וטונר',supplier:'ציוד לדוגמה',part:'שונות',amount:String(PAPER),date:day(-46),doc_kind:'invoice',doc_no:'341',pay_to:'supplier'});
if(day(-46)>=(Y-1)+'-09-01'){const i=orgbudget[1].acts.find(a=>a.name==='ציוד משרדי').items[0];i.id='it1';orgbudget[1].paid=[{id:paper.id,t:paper.data.title,sum:PAPER,on:paperOn,part:'שונות',item:i.id,own:true}]}
add('o2','activity','submitted','s1',1,{title:'סמינר י״א',category:'אחר',part:'פעילות חברתית',date:day(30),items:[{name:'הסעות',supplier:'הסעות לדוגמה',plan:'4200'},{name:'מרצה',supplier:'',plan:'1800'}]});
add('o2','expense','approved','s1',6,{title:'הגברה לכנס הפתיחה',supplier:'הגברה לדוגמה',amount:'2600',date:day(-8),doc_kind:'invoice',doc_no:'2210',pay_to:'supplier'});
add('o1','contract','approved','s2',9,{title:'ניקיון המבנה',supplier:'ספק ניקיון לדוגמה',amount:'5200',date:month(1,1),until:month(12,31)});
add('o1','report','done','s2',14,{title:'דיווח שעות לרשות המקומית',supplier:'רשות לדוגמה',date:day(-7)});
add('o1','order','submitted','s2',1,{note:'',items:[{name:'נייר צילום',qty:'20'},{name:'טונר',qty:'2'}],date:day(5)});
add('o1','repair','in_progress','s2',4,{title:'ידית שבורה בכיתה',place:'ד1',urgent:false},{handler:'h1',handler_name:WHO.h1});
add('o1','repair','open','s2',1,{title:'נזילה בשירותים',place:'קומה 1',urgent:true});
const fail=m=>{throw new Error(m)},UP=['order','repair'],find=(id,rev)=>{const r=rows.find(x=>x.id===id)||fail('not allowed');if(r.rev!==rev)fail('changed meanwhile');return r};
const NEXT={approve:'approved',return:'returned',reject:'rejected',pay:'paid',unpay:'approved',ordered:'ordered',start:'in_progress',done:'done',cancel:'cancelled'};
const req={
  modules:()=>({modules:['expenses','upkeep'],need_2fa:false,waiting:Object.fromEntries(['expenses','upkeep'].map(m=>[m,rows.filter(r=>r.status==='submitted'&&UP.includes(r.kind)===(m==='upkeep')).length]))}),
  next(){const k=(s,m,f)=>rows.filter(r=>r.status===s&&UP.includes(r.kind)===(m==='upkeep')&&f(r)).length,two=(s,f)=>Object.fromEntries(['expenses','upkeep'].map(m=>[m,k(s,m,f)]));
    return {returned:two('returned',r=>r.by==='me'),approved:two('approved',r=>r.kind==='expense'||r.kind==='order'&&r.by==='me')}},
  list:mod=>({me:'me',more:false,orgs,people:mod==='upkeep'?[{org:'o1',id:'h1',name:WHO.h1,title:'אב הבית'}]:[],rows:rows.filter(r=>UP.includes(r.kind)===(mod==='upkeep')).map(r=>({...r,mine:true,own:false,activity_title:r.activity?(rows.find(x=>x.id===r.activity)||{data:{}}).data.title:null,
    used:r.kind==='activity'?rows.filter(x=>x.activity===r.id&&!['cancelled','rejected'].includes(x.status)).reduce((s,x)=>s+x.amount,0):null}))}),
  save(id,rev,org,kind,d,send){const {activity,...data}=d,status=kind==='repair'?'open':kind==='expense'&&!send?'recorded':'submitted';
    if(id){const r=find(id,rev);Object.assign(r,{data,status,activity:activity||null,rev:r.rev+1,updated_at:new Date().toISOString(),amount:kind==='activity'?data.items.reduce((s,i)=>s+ +i.plan,0):+data.amount||0});r.steps.push({at:r.updated_at,action:'change',note:'',by:WHO.me});return r.id}
    const r=add(org,kind,status,'me',0,data,{activity:activity||null});return r.id},
  act(id,rev,a,note,extra){const r=find(id,rev);r.rev++;r.updated_at=new Date().toISOString();
    if(a==='invoice')r.data.invoice_no=String(extra.invoice_no||'');else if(a==='assign'){r.handler=extra.handler||null;r.handler_name=WHO[extra.handler]||null}
    else if(a==='reopen')r.status=r.kind==='repair'?'open':'approved';else if(NEXT[a])r.status=NEXT[a];
    r.paid_on=r.status==='paid'?extra.paid_on||r.updated_at.slice(0,10):null;if(a==='start'){r.handler='me';r.handler_name=WHO.me}
    r.steps.push({at:r.updated_at,action:a,note:note||'',by:WHO.me,...(a==='approve'?{rev:r.rev}:{})})}};

/* ---------- invented files for the screens that start from a file ---------- */
const sacal=[Array.from({length:23},(_,i)=>({0:'סמל מוסד',9:'חודש חישוב',10:'חודש תחולה',11:'מקבילה/כיתה',12:'מסלול',15:'(1) מספר תלמידים',16:'(2) שעות לתלמיד',17:'(3) עלות שעה שבועית',20:'סכום מחושב'}[i]||'עמודה '+(i+1)))],
  mucarim=[Array.from({length:18},(_,i)=>({0:'חודש חישוב',1:'חודש תחולה',6:'קוד נושא',8:'נושא',11:'מספר יחידות',13:'עלות',14:'סכום מחושב',17:'תאור יחידה'}[i]||'עמודה '+(i+1)))];
const put=(t,n,o)=>t.push(Array.from({length:n},(_,i)=>o[i]===undefined?'':String(o[i])));
[1.8,1.8,1.85,1.9,1.9,1.95].map((h,j)=>[(j+1)+'01',SIZE[j],h]).forEach(([c,n,h])=>put(sacal,23,{0:CA,9:'01/'+my(0),10:'01/'+my(0),11:c,12:'1',15:n,16:h,17:210,20:(n*h*210).toFixed(2)}));
[[35,'קרן השתלמות לשכ״ל',1,4200],[556,'שעות פרטניות',18,212.5],[901,'מזכירים',1,6800],[902,'סייעות כיתתיות',2,5100],[903,'הזנה',PUPILS-1,14.2]].forEach(([k,t,u,c])=>put(mucarim,18,{0:'01/'+my(0),1:'01/'+my(0),6:k,8:t,11:u,13:c,14:(u*c).toFixed(2),17:'יחידה'}));
const mitar=[['סמל מוטב','חודש חישוב','חודש תחולה','תאור נושא','סך הכל מגיע','שולם','יתרת ביצוע החודש']];
for(let m=-5;m<0;m++)PAID.forEach(p=>mitar.push([CA,my(m),my(m),p.t,...Array(3).fill(String(p.s(m)))]));
const roster=[['מספר זהות','שם משפחה','שם פרטי','כיתה','מסלול','תאריך לידה','תאריך כניסה'],...kids.map((k,i)=>[i===7?'000000001':idNo(100+i),'דוגמה '+(i+1),FIRST[i%20],k.cls,'1',il((Y-7-CLS.indexOf(k.cls))+'-'+p2(1+i%12)+'-'+p2(1+i%27)),il((Y-1)+'-09-01')])];
const suppliers=[['שם ספק','מספר מזהה','בנק','סניף','חשבון','סכום','אסמכתה'],['אולמי לדוגמה',idNo(301),'','','','3000','1042'],['קייטרינג לדוגמה',idNo(302),'','','',SNACKS.toFixed(2),'778'],['הסעות לדוגמה',idNo(303),'','','','4200','55'],['ספק ניקיון לדוגמה',idNo(304),'','','','5020','120']];
/* against the bank: transport and catering are found, the cleaning was written with a wrong sum, the hall was not paid yet, and the rent was not written.
   The bank's own file goes on for one more day than the account that is kept */
const minus=x=>x<0?String(-x):'',bankFile=[['תאריך','תיאור הפעולה','חובה','זכות','יתרה'],...bank.slice(-6).concat({date:day(0),net:1800,text:'תרומה, ידידים לדוגמה',bal:cents(bank[bank.length-1].bal+1800)}).map(r=>[il(r.date),r.text,minus(r.net),r.net>0?String(r.net):'',String(r.bal)])];
const people=[['שם מלא','מספר זהות','תאריך תחילת עבודה'],...staff.map((t,i)=>[t.name,idNo(401+i),il((Y-3-i%4)+'-09-01')])];
const trial=[['מיון','שם מיון','חשבון','שם חשבון','חובה','זכות'],...[[100,'מזומנים','1001','בנק לדוגמה עו״ש',206300,0],[200,'רכוש קבוע','2001','ציוד וריהוט',148000,0],[200,'רכוש קבוע','2002','פחת נצבר ציוד',0,61000],[300,'ספקים','3001','ספקים שונים',0,38700],[400,'עובדים','4001','עובדים ומוסדות שכר',0,152000],[310,'הלוואות','3101','הלוואה מבנק לדוגמה',0,41000],
  [500,'הכנסות','5001','הכנסות ממשרד החינוך',0,1962000],[500,'הכנסות','5002','תשלומי הורים',0,137000],[500,'הכנסות','5003','תרומות',0,64000],[600,'עלות הפעילות','6001','שכר עובדי הוראה',1604000,0],[600,'עלות הפעילות','6002','אחזקה וניקיון',118400,0],[600,'עלות הפעילות','6004','שכר דירה',132000,0],[600,'עלות הפעילות','6003','פעילות חברתית',57200,0],[800,'הנהלה וכלליות','8001','שכר הנהלה וכלליות',171300,0],[800,'הנהלה וכלליות','8002','ביקורת והנהלת חשבונות',36000,0],[900,'מימון','9001','עמלות בנק',4100,0],[210,'יתרות מאזניות','2100','עודף מצטבר',0,21600]].map(r=>r.map(String))];
const ofek=[['שם משפחה','שם פרטי','ותק לחישוב פרופיל','דרגה ברפורמה','דרגת השכלה','היקף משרה במוסד','היקף משרה ארצי','היקף משרה מקסימלי'],...[[3,2,'BA',1],[8,3,'BA',.9],[12,4,'MA',1],[19,5,'MA',.75],[26,6,'BA',1],[5,2,'BA',.6]].map(([s,g,e,h],i)=>['דוגמה '+(i+1),FIRST[i+1],String(s),String(g),e,String(h),String(h),'1.17'])];

return {until:Y+1+'-08-31',profile:{full_name:'משתמש לדוגמה',org_name:'עמותה לדוגמה',max_institutions:3,institutions:[{code:CA,name:A,amuta:AM,amuta_name:'עמותה לדוגמה'},{code:CB,name:B,amuta:AM,amuta_name:'עמותה לדוגמה'}]},
  items,notes:{parents,timetable,absence,orgbudget,cash,banktrial,scenarios,monthly,fundtrack,ministryuse,'vacation-bodies':vacations},req,log:[{at:at(1),source:'user',action:'שמירת חישוב',detail:'תקציב חודשי ומיתר'},{at:at(4),source:'user',action:'הוספת מסמך',detail:'מסמכים, רישוי ומוכנות'}],
  /* reports that were already kept in the browser, by month: the last one is seen in the closing of the month */
  kept:[-2,-1].map(m=>({month:ym(m),type:'mitar',name:'mitar '+ym(m)+'.csv',rows:[mitar[0],...mitar.filter(r=>r[1]===my(m))]})),
  files:{budget:[{at:'#bs',name:`${CA}_${ym(0).slice(5)}_${ym(0).slice(0,4)}SACAL.csv`,rows:sacal},{at:'#bm',name:`${CA}_${ym(0).slice(5)}_${ym(0).slice(0,4)}MUCARIM.csv`,rows:mucarim},{at:'#mf',name:'mitar.csv',rows:mitar}],
    mitar:[{at:'#mf',name:'mitar.csv',rows:mitar},{at:'#bs',name:'SACAL.csv',rows:sacal},{at:'#bm',name:'MUCARIM.csv',rows:mucarim}],
    students:[{at:'#sx',name:'roster.csv',rows:roster,where:'השדה נמצא בלשונית שבה קולטים קובץ.'},{at:'#gf',name:'SACAL.csv',rows:sacal}],people:[{at:'#px-f',name:'people.csv',rows:people,where:'קודם בוחרים כאן סיסמה כלשהי, ואז לוחצים שוב.'}],payments:[{at:'#sx',name:'suppliers.csv',rows:suppliers,where:'השדה נמצא בלשונית שבה קולטים קובץ.'}],
    strength:[{at:'#tf',name:'trial.csv',rows:trial}],ofek:[{at:'#of',name:'ofek.csv',rows:ofek}],
    'file-drop':[[`${CA}_${ym(0).slice(5)}_${ym(0).slice(0,4)}SACAL.csv`,sacal],[`${CA}_${ym(0).slice(5)}_${ym(0).slice(0,4)}MUCARIM.csv`,mucarim],['bank.csv',bankFile],['roster.csv',roster],['suppliers.csv',suppliers]].map(([name,rows])=>({at:'#fdi',name,rows}))},
  say:{strength:'במוסד לדוגמה אפשר לנסות את קליטת המאזן, אבל לא מחושב ציון.',audit:'במסך הזה אין קבצים לדוגמה.'}}};
})();
