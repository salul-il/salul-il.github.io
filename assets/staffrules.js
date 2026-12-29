/* staffrules.js: staff regulation tables and the calculations on them, shared by ofek.js and timetable.js.
   Public regulation data only, no institution data. Every table carries its source and date: when a rule changes,
   update the table and its date here. What was not confirmed in an official source is said on the screen itself. */
(function(){
"use strict";
const SRC={
  sheet:{t:'הגיליון „תכנון פרופיל”, לשונית מקרא',d:'06.2026'},
  promo:{t:'משרד החינוך, דרגת אופק חדש',u:'https://poh.education.gov.il/administrative/salary-agreements/new-ofek/new-ofek-degree/',d:'נבדק 24.12.2026'},
  ofek:{t:'משרד החינוך, הצטרפות לאופק חדש',u:'https://poh.education.gov.il/administrative/salary-agreements/new-ofek/joining-ofek-hadash/',d:'נבדק 24.12.2026'},
  conv:{t:'משרד החינוך, חוזר המרות לאופק חדש תשפ״ד',u:'https://meyda.education.gov.il/files/Sherut/xozerhamarotofektashpad.pdf',d:'18.07.2023, נבדק 25.12.2026'},
  oz:{t:'משרד החינוך, רפורמת עוז לתמורה',u:'https://poh.education.gov.il/administrative/salary-agreements/oz-letmura/oz-litmura-reform/',d:'נבדק 24.12.2026'},
  scope:{t:'משרד החינוך, נוהל חריגות העסקה תשפ״ז',u:'https://meyda.education.gov.il/files/PortalOvdeyHoraa/POH/deviation-employment-tashpaz.pdf',d:'24.05.2026'},
  oztab:{t:'משרד החינוך, נספח א׳ להסכם 23.9.2024',u:'https://meyda.education.gov.il/files/Sherut/table-a.pdf',d:'נבדק 24.12.2026'},
  ozage:{t:'משרד החינוך, נספח ג׳ להסכם 23.9.2024',u:'https://meyda.education.gov.il/files/Sherut/table-c.pdf',d:'נבדק 24.12.2026'},
  midtab:{t:'משרד החינוך, מבנה שבוע העבודה באופק חדש בחט״ב',u:'https://meyda.education.gov.il/files/PortalOvdeyHoraa/POH/ofek-middle-school-teacher.PDF',d:'נבדק 24.12.2026'},
  limit:{t:'משרד החינוך, נוהל שיבוץ עובדי הוראה תשפ״ז, עמוד 26',u:'https://meyda.education.gov.il/files/PortalOvdeyHoraa/POH/assigning-procedure-tashpaz.pdf',d:'24.05.2026'},
  bagrut:{t:'תקנון שירות עובדי הוראה, סעיף 6.6.4',u:'https://cms.education.gov.il/EducationCMS/Units/Sherut/Takanon/Perek6/Gmul/bagrut.htm',d:'עודכן 12.01.2014'}
};

/* ---------- Ofek Hadash profile weights ---------- */
/* Teacher with a BA. Rows: seniority 1-36. Columns: grades 1, 1+, 2, ... 9. Checked against 11 weights in a Ministry profile report (2026). */
const GRADES=['1','1+','2','2+','3','3+','4','4+','5','5+','6','6+','7','7+','8','8+','9'];
const WEIGHTS=[
 [1.0,1.014,1.028,1.045,1.061,1.08,1.098,1.12,1.141,1.165,1.19,1.223,1.257,1.293,1.33,1.377,1.425],
 [1.016,1.031,1.045,1.062,1.079,1.099,1.118,1.14,1.163,1.188,1.212,1.247,1.281,1.319,1.356,1.405,1.453],
 [1.032,1.048,1.063,1.081,1.098,1.118,1.139,1.161,1.184,1.21,1.236,1.271,1.306,1.345,1.384,1.433,1.482],
 [1.049,1.065,1.081,1.099,1.117,1.138,1.159,1.183,1.207,1.233,1.26,1.296,1.332,1.372,1.411,1.462,1.512],
 [1.066,1.082,1.099,1.118,1.137,1.159,1.18,1.205,1.229,1.257,1.284,1.321,1.358,1.399,1.439,1.491,1.542],
 [1.083,1.1,1.118,1.137,1.157,1.179,1.202,1.227,1.252,1.281,1.309,1.347,1.385,1.426,1.468,1.521,1.573],
 [1.101,1.119,1.137,1.157,1.177,1.201,1.224,1.25,1.276,1.305,1.334,1.373,1.412,1.455,1.497,1.551,1.605],
 [1.11,1.128,1.146,1.167,1.188,1.211,1.235,1.261,1.288,1.317,1.347,1.387,1.426,1.469,1.512,1.566,1.621],
 [1.119,1.137,1.156,1.177,1.198,1.222,1.246,1.273,1.3,1.33,1.36,1.4,1.44,1.484,1.527,1.582,1.637],
 [1.128,1.147,1.166,1.187,1.209,1.233,1.258,1.285,1.312,1.343,1.373,1.414,1.454,1.498,1.542,1.598,1.653],
 [1.137,1.157,1.176,1.198,1.22,1.244,1.269,1.297,1.325,1.356,1.387,1.428,1.468,1.513,1.558,1.614,1.67],
 [1.147,1.166,1.186,1.208,1.23,1.256,1.281,1.309,1.337,1.369,1.4,1.442,1.483,1.528,1.573,1.63,1.686],
 [1.156,1.176,1.196,1.219,1.241,1.267,1.292,1.321,1.35,1.382,1.414,1.456,1.498,1.543,1.589,1.646,1.703],
 [1.166,1.186,1.206,1.229,1.252,1.278,1.304,1.333,1.362,1.395,1.427,1.47,1.512,1.559,1.605,1.663,1.72],
 [1.175,1.196,1.217,1.24,1.264,1.29,1.316,1.346,1.375,1.408,1.441,1.484,1.527,1.574,1.621,1.679,1.738],
 [1.185,1.206,1.227,1.251,1.275,1.302,1.328,1.358,1.388,1.422,1.455,1.499,1.542,1.59,1.637,1.696,1.755],
 [1.195,1.216,1.238,1.262,1.286,1.313,1.341,1.371,1.402,1.435,1.469,1.513,1.557,1.605,1.653,1.713,1.773],
 [1.205,1.227,1.248,1.273,1.298,1.325,1.353,1.384,1.415,1.449,1.484,1.528,1.573,1.621,1.67,1.73,1.79],
 [1.215,1.237,1.259,1.284,1.309,1.337,1.365,1.397,1.428,1.463,1.498,1.543,1.588,1.637,1.687,1.747,1.808],
 [1.225,1.248,1.27,1.296,1.321,1.35,1.378,1.41,1.442,1.477,1.513,1.558,1.604,1.654,1.703,1.765,1.826],
 [1.235,1.258,1.281,1.307,1.333,1.362,1.391,1.423,1.455,1.491,1.527,1.573,1.62,1.67,1.72,1.782,1.844],
 [1.246,1.269,1.292,1.319,1.345,1.374,1.404,1.436,1.469,1.506,1.542,1.589,1.636,1.687,1.737,1.8,1.863],
 [1.256,1.28,1.303,1.33,1.357,1.387,1.417,1.45,1.483,1.52,1.557,1.604,1.652,1.703,1.755,1.818,1.882],
 [1.267,1.291,1.315,1.342,1.369,1.399,1.43,1.463,1.497,1.535,1.572,1.62,1.668,1.72,1.772,1.836,1.9],
 [1.277,1.302,1.326,1.354,1.381,1.412,1.443,1.477,1.511,1.55,1.588,1.636,1.684,1.737,1.79,1.855,1.919],
 [1.288,1.313,1.338,1.366,1.394,1.425,1.456,1.491,1.526,1.564,1.603,1.652,1.701,1.754,1.808,1.873,1.939],
 [1.299,1.324,1.35,1.378,1.406,1.438,1.47,1.505,1.54,1.58,1.619,1.668,1.718,1.772,1.826,1.892,1.958],
 [1.31,1.336,1.361,1.39,1.419,1.451,1.483,1.519,1.555,1.595,1.634,1.685,1.735,1.789,1.844,1.911,1.978],
 [1.321,1.347,1.373,1.403,1.432,1.465,1.497,1.534,1.57,1.61,1.65,1.701,1.752,1.807,1.862,1.93,1.997],
 [1.332,1.359,1.385,1.415,1.445,1.478,1.511,1.548,1.585,1.626,1.666,1.718,1.769,1.825,1.881,1.949,2.017],
 [1.343,1.37,1.397,1.428,1.458,1.492,1.525,1.563,1.6,1.641,1.683,1.735,1.787,1.843,1.9,1.969,2.037],
 [1.355,1.382,1.41,1.44,1.471,1.505,1.539,1.577,1.615,1.657,1.699,1.752,1.804,1.862,1.919,1.988,2.058],
 [1.366,1.394,1.422,1.453,1.484,1.519,1.554,1.592,1.631,1.673,1.716,1.769,1.822,1.88,1.938,2.008,2.078],
 [1.378,1.406,1.435,1.466,1.498,1.533,1.568,1.607,1.646,1.689,1.732,1.786,1.84,1.899,1.957,2.028,2.099],
 [1.39,1.419,1.447,1.479,1.511,1.547,1.583,1.622,1.662,1.706,1.749,1.804,1.858,1.917,1.977,2.048,2.12],
 [1.402,1.431,1.46,1.493,1.525,1.561,1.598,1.638,1.678,1.722,1.766,1.821,1.877,1.937,1.997,2.069,2.141]];
/* Principals and first deputies: rows are complexity 1-8, columns are grades. These did NOT match the Ministry report. */
const MGRADES=['א','א+','ב','ב+','ג','ג+','ד'];
const MANAGER=[[2.42,2.52,2.63,2.74,2.86,2.98,3.11],[2.54,2.65,2.76,2.88,3.0,3.13,3.26],[2.64,2.75,2.87,3.0,3.12,3.26,3.39],[2.74,2.87,2.99,3.12,3.25,3.39,3.53],[2.84,2.97,3.09,3.22,3.36,3.51,3.65],[2.93,3.05,3.18,3.32,3.46,3.61,3.76],[2.98,3.12,3.25,3.39,3.53,3.68,3.84],[3.04,3.18,3.31,3.46,3.6,3.76,3.92]];
const DEPUTY=[null,[1.957,2.042,2.128,2.221,2.314,2.415,2.516],[2.053,2.138,2.224,2.317,2.41,2.511,2.613],[2.149,2.235,2.32,2.413,2.506,2.608,2.709],[2.245,2.331,2.416,2.51,2.603,2.704,2.805],[2.342,2.427,2.513,2.606,2.699,2.8,2.901],[2.438,2.523,2.609,2.702,2.795,2.896,2.998],[2.534,2.62,2.705,2.798,2.891,2.993,3.094]];
const EDU=[['BA','תואר ראשון (BA)',1],['MA','תואר שני (MA)',1.05],['DR','תואר שלישי (DR)',1.1025],['senior','מורה בכיר',.75],['cert','מוסמך',.68366],['none','בלתי מוסמך',.59477]];
const MFACTOR={BA:1,MA:1,DR:1,senior:.75,cert:.6836,none:.5948},DFACTOR={BA:.85,MA:.85,DR:.85,senior:.6375,cert:.58106,none:.50558};
/* Weight of one teacher, or null when something is missing: {role, edu, grade, sen, cx} */
function weight(p){
  if(p.role==='mgr'||p.role==='dep'){const T=p.role==='mgr'?MANAGER:DEPUTY,F=p.role==='mgr'?MFACTOR:DFACTOR,row=T[(+p.cx||0)-1],g=MGRADES.indexOf(p.grade);
    return row&&g>=0&&F[p.edu]?row[g]*F[p.edu]:null}
  const e=EDU.find(x=>x[0]===p.edu),g=GRADES.indexOf(p.grade),s=Math.floor(+p.sen);
  return e&&g>=0&&s>=1?WEIGHTS[Math.min(s,36)-1][g]*e[2]:null}
/* The grade (2 or 8, as in the sheet) and seniority whose weight is closest to an average weight. */
function nearest(w){let b=null;for(const g of ['2','8'])WEIGHTS.forEach((r,i)=>{const x=r[GRADES.indexOf(g)];if(!b||Math.abs(x-w)<Math.abs(b.w-w))b={w:x,grade:g,sen:i+1}});return b}
/* Scope that counts in this institution: when all jobs together pass the maximum, the excess is cut proportionally. */
const counted=(here,all,max)=>max>0&&all>max?here*max/all:here;

/* ---------- promotion in grade ---------- */
/* months in grade and professional-development hours needed for the next full grade */
function promotion(p){
  const mg=p.role!=='teacher',L=mg?MGRADES:GRADES,i=L.indexOf(p.grade);
  if(i<0||i>=L.length-1)return null;
  const half=p.half||L[i].endsWith('+'),next=L[i+(half?1:2)]||L[i+1],lvl=parseInt(p.grade,10);
  const r=mg?(p.veteran?[48,360]:[36,210]):p.veteran?[48,300]:lvl<=2?[30,120]:lvl<=5?[36,180]:[48,210];
  return {next,half,months:half?r[0]/2:r[0],hours:half?r[1]/2:r[1]}}

/* ---------- maximum employment without a special approval, school year 2026-27 ---------- */
const CAPS={none:{name:'ללא רפורמה',scope:1.4},oz:{name:'עוז לתמורה',scope:1.315},ofek:{name:'אופק חדש',hours:42}};

/* ---------- role allowances: percent of the combined salary ---------- */
/* [id, role, Ofek elementary, Ofek middle school, Oz, remark]. A number in "old" was found only in an older or non-official source. */
const ROLES=[
 ['class','מחנך כיתה',10,10,10,'בעוז לתמורה: 10% או 1,000 ₪, הגבוה מביניהם'],
 ['class1','מחנך כיתה א׳',11.5,null,null,''],
 ['subject','רכז מקצוע',6,8,8,''],
 ['subject9','רכז מקצוע, מתמטיקה או אנגלית',6,8,9,''],
 ['grade','רכז שכבה',6,7,6,'באופק: 6% או 7%, לפי מספר הכיתות בשכבה. בעוז: 6% או 1,100 ₪, הגבוה מביניהם, משלוש כיתות'],
 ['social','רכז חינוך חברתי',8,10,10,''],
 ['pedag','רכז פדגוגי',8,8,8,''],
 ['ict','רכז תקשוב',6,8,8,'',['el','mid']],
 ['skills','רכז מיומנויות',null,null,6,''],
 ['eval','רכז הערכה ומדידה',6,6,6,'',['oz']],
 ['safety','רכז זהירות בדרכים',6,6,6,'',['oz']],
 ['security','רכז ביטחון',6,6,6,'',['oz']],
 ['trips','רכז טיולים',6,6,6,'',['oz']],
 ['incl','רכז שילוב',6,6,6,'',['oz']],
 ['lab','רכז מעבדה',3,3,3,'בעוז: 5% מ-13 כיתות',['oz']],
 ['ld','רכז לקויות למידה',4,4,null,'',['el','mid']],
 ['adapt','רכז התאמות לבחינות הבגרות',null,null,6,'',['oz']],
 ['mentor','מורה חונך (לכל מתמחה)',2.4,2.4,2.4,'עד שלושה מתמחים',['oz']],
 ['couns','יועץ חינוכי, רישיון קבוע',18,18,18,''],
 ['counst','יועץ חינוכי, רישיון זמני',12,12,12,''],
 ['dep2','סגן מנהל שני ומעלה',20,20,null,''],
 ['young','מנהל חטיבה צעירה',20,null,null,'']
].map(r=>({id:r[0],name:r[1],el:r[2],mid:r[3],oz:r[4],note:r[5],old:r[6]||[]}));

/* How many roles one teacher may hold (SRC.limit): two. A third one needs an approval, which depends on whether it is a mentor's.
   The special-education allowance is not a role. Returns the warnings. */
const MAXROLES=2,notRole=r=>/^(גמול )?חינוך מיוחד$/.test(String(r.name||'').trim());
function roleLimit(roles){const L=(roles||[]).filter(r=>!notRole(r)),mentor=L.some(r=>r.id==='mentor'),n=L.filter(r=>r.id!=='mentor').length;
  return n>MAXROLES?['יותר משני תפקידים. תפקיד שלישי מאושר רק במקרה חריג, ורק על ידי מנהל המחוז']:n===MAXROLES&&mentor?['חונך כתפקיד שלישי דורש אישור של פקיד כוח אדם בהוראה']:[]}

/* ---------- allowance for preparing for matriculation exams ---------- */
const BAGRUT={1:1,2:1.5,3:2,4:3,5:3.5},BPCT=2;
const groupShare=n=>!n||n>=10?1:n>=6?.5:.25;
/* {total: units of the subject, taught: units this teacher prepares, pupils (empty = whole class), share: part of the teaching in percent,
   hours: hours of the questionnaire when the general table does not apply} -> weekly hours and percent */
function bagrut(b){
  const total=Math.min(5,Math.max(0,Math.round(+b.total||0))),full=+b.hours>0?+b.hours:BAGRUT[total]||0;
  const taught=b.taught===''||b.taught==null?total:Math.max(0,+b.taught||0);
  const part=(total?Math.min(1,taught/total):full?1:0)*groupShare(+b.pupils||0)*(b.share===''||b.share==null?1:Math.min(100,Math.max(0,+b.share||0))/100);
  return {hours:full*part,pct:BPCT*part}}

/* ---------- composition of a job ---------- */
/* The tables of reforms.js with a clear name and the reform each belongs to. */
const tables=()=>(window.MOSDIT_REFORMS||[]).map((x,i)=>({base:x.base,rows:x.rows,name:x.name+(i===4||i===5?' (אימהות)':''),kind:/עוז/.test(x.name)?'oz':'ofek',stage:/עוז/.test(x.name)?'oz':/יסודי/.test(x.name)?'el':'mid'}));
/* individual and stay hours that go with these frontal hours */
const composition=(T,front)=>{const r=[...T.rows].reverse().find(x=>x[0]<=front+1e-9)||[0,0,0];return {ind:r[1],stay:r[2]}};
/* o: {table index or -1, base, front, ind, stay, role, bagrut, others (scope elsewhere, in percent)} */
function job(o){
  const T=o.table>=0?tables()[o.table]:null,kind=T?T.kind:'none',base=T?T.base:+o.base||0,cap=CAPS[kind];
  const total=o.front+o.ind+o.stay+o.role+o.bagrut,oth=(+o.others||0)/100,scope=base?total/base:null;
  /* in Oz the matriculation hours are frontal role hours, so they carry individual and stay hours too */
  const need=T?composition(T,o.front+o.role+(kind==='oz'?o.bagrut:0)):null;
  const all=scope==null?null:scope+oth,over=cap.hours?(total+oth*base)-cap.hours:all==null?null:all-cap.scope;
  return {kind,base,total,scope,all,need,cap,over:over!=null&&over>1e-6?over:0}}
/* link to a source, for a note under a table */
const cite=k=>{const s=SRC[k];return (s.u?`<a href="${s.u}" target="_blank" rel="noopener">${s.t}</a>`:s.t)+` (${s.d})`};
/* the official table that a table of reforms.js was compared with, row by row, by its place in the list. '' = not compared */
const tableSource=i=>i===0?'oztab':i===1||i===2?'ozage':/חטיבה/.test(((window.MOSDIT_REFORMS||[])[i]||{}).name)?'midtab':'';
window.MosditStaff={GRADES,MGRADES,EDU,weight,nearest,counted,promotion,CAPS,ROLES,roleLimit,bagrut,groupShare,tables,composition,job,cite,tableSource};
window.MosditStaff.SRC=SRC; // read by validity.js
})();
