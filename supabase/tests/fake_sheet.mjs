/* A make-believe Google for the tests of forms-link: signs in a service account (its signature is really checked) and keeps
   one small spreadsheet in memory, built like the real one. Every name, date and amount is made up. */
import {generateKeyPairSync,createVerify} from 'node:crypto';
const d=(y,m,x,h=0)=>(Date.UTC(y,m-1,x,h)-Date.UTC(1899,11,30))/864e5;
export const SHEET='made-up-sheet-number-0001';
export const serial=d;
export function fakeGoogle(){
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048}),email='robot@example.test';
  const key=JSON.stringify({client_email:email,private_key:privateKey.export({type:'pkcs8',format:'pem'})});
  /* who, amount, number of the form, when, first name, last name, month, occasion, minutes, place */
  const rep=(who,sum,id,at,month,day,min)=>[who,sum,id,at,'x','y',month,day,min,'z'];
  const A='אלמוני אהרן',B='אלמוני ברוך',C='אלמוני גד',M1='חודש ראשון',M2='חודש שני',H='חוהמ לדוגמה';
  const tabs={
    'דיווחים':[['אברך','סכום','מזהה','תאריך דיווח','שם פרטי','שם משפחה','חודש','שבת / חג','דקות','בית כנסת'],
      rep(A,100,'1',d(2026,9,6),M1,'1. שבת ראשונה',60),rep(A,80,'2',d(2026,9,13),M1,'2. שבת שנייה',50),rep(A,100,'3',d(2026,11,1),M1,'10. שבת עשירית',60),
      rep(B,60,'4',d(2026,9,6),M1,'1. שבת ראשונה',40),rep(B,40,'5',d(2026,9,13),M1,'2. שבת שנייה',30),
      rep(A,0,'6',d(2026,9,28),H,'א דחול המועד',170),rep(B,0,'7',d(2026,9,29),H,'ב דחול המועד',90),rep(A,0,'8',d(2026,9,29),H,'ב דחול המועד',30),
      rep(A,100,'9',d(2026,11,8),M2,'שבת מאוחרת',60),rep(C,60,'10',d(2026,11,2),M2,'שבת מוקדמת',40)],
    'תשלומים':[['חודש','תאריך תשלום','אברך','סכום ששולם','הערה'],[M1,d(2026,11,3),A,420,'מזומן'],[M1,d(2026,11,3),B,100,''],[H,d(2026,10,5),A,50,'']],
    'תוספות':[['חודש','אברך','סכום','סיבה'],[H,A,50,'עזרה'],[M2,C,-10,'תיקון']],
    'הגדרות':[[],[],[],[],...[A,B,C].map(x=>['','','','','','',x])],
    'חודש':[['חודש',M1],[],['x'],['עדכן עכשיו'],[d(2026,11,9)+.0125],['הושלם: 10 דיווחים'],['העדכון הבא: מחר בשעה 00:00']]};
  const percent={[M1]:.5,[M2]:'',[H]:''},rowsOf=new Map([[M1,3],[M2,4],[H,5]]);
  /* the tab סיכום, as the formulas of the spreadsheet give it */
  const months=()=>{const out=[['חודש','תוספת חג','דיווחים','אברכים','זמן לימוד (דקות)','תוספת חג (ש"ח)','תוספות ידניות','לתשלום','שולם','יתרה','ללא תעריף']],all=Array(8).fill(0);
    for(const [m] of rowsOf){const r=tabs['דיווחים'].slice(1).filter(x=>x[6]===m),s=(l,i)=>l.reduce((a,x)=>a+(+x[i]||0),0),chol=m.startsWith('חוהמ');
      const hol=chol?0:s(r,1)*(+percent[m]||0),ex=s(tabs['תוספות'].slice(1).filter(x=>x[0]===m),2),due=ex+hol+(chol?0:s(r,1)),paid=s(tabs['תשלומים'].slice(1).filter(x=>x[0]===m),3);
      const v=[r.length,new Set(r.map(x=>x[0])).size,s(r,8),hol,ex,due,paid,due-paid];v.forEach((x,i)=>{all[i]+=x});out.push([m,percent[m],...v,0])}
    out.splice(1,0,['סה"כ','',...all,0]);return out};
  const G={key,email,tabs,percent,log:[],fail:null,locked:false,shared:true,months,A,B,C,M1,M2,H,
    async fetch(url,o={}){
      const json=(s,b)=>new Response(JSON.stringify(b),{status:s});
      if(url==='https://oauth2.googleapis.com/token'){
        const a=new URLSearchParams(o.body).get('assertion').split('.'),c=JSON.parse(Buffer.from(a[1],'base64url'));
        const ok=createVerify('RSA-SHA256').update(a[0]+'.'+a[1]).verify(publicKey,a[2],'base64url')&&c.iss===email&&c.aud==='https://oauth2.googleapis.com/token'&&c.exp-c.iat===3600&&c.scope==='https://www.googleapis.com/auth/spreadsheets';
        G.log.push('token');return ok?json(200,{access_token:'t1',expires_in:3600}):json(400,{error:'invalid_grant'})}
      const u=new URL(url);if(u.hostname!=='sheets.googleapis.com'||o.headers.Authorization!=='Bearer t1')return json(401,{});
      if(G.fail)return json(G.fail,{error:{message:'x'}});
      if(!G.shared)return json(403,{error:{message:'The caller does not have permission'}});
      const base='/v4/spreadsheets/'+SHEET+'/values';if(!u.pathname.startsWith(base))return json(404,{});
      const cut=(range,formula)=>{const [,tab,c1,r1,c2,r2]=/^'(.+)'!([A-Z])(\d+):([A-Z])(\d*)$/.exec(range),col=x=>x.charCodeAt(0)-65;
        let t=tab==='סיכום'?months():tabs[tab];
        if(formula)t=t.map((r,i)=>i&&tab==='סיכום'?[r[0],r[1],...r.slice(2).map(()=>'=SUM(1)')]:i&&tab==='דיווחים'&&i===1?['=ARRAYFORMULA(1)','=ARRAYFORMULA(1)',...r.slice(2)]:r);
        const out=t.slice(r1-1,r2?+r2:undefined).map(r=>{const x=Array.from(r.slice(col(c1),col(c2)+1),v=>v??'');while(x.length&&x[x.length-1]==='')x.pop();return x});
        while(out.length&&!out[out.length-1].length)out.pop();return {range,majorDimension:'ROWS',...(out.length?{values:out}:{})}};
      if(u.pathname===base+':batchGet'){G.log.push('read');return json(200,{valueRanges:u.searchParams.getAll('ranges').map(r=>cut(r,u.searchParams.get('valueRenderOption')==='FORMULA'))})}
      if(o.method!=='PUT'||u.searchParams.get('valueInputOption')!=='RAW')return json(400,{});
      if(G.locked)return json(400,{error:{message:'You are trying to edit a protected cell or object.'}});
      const b=JSON.parse(o.body),range=decodeURIComponent(u.pathname.slice(base.length+1));G.log.push('write '+range);
      const [,tab,c1,r1]=/^'(.+)'!([A-Z])(\d+)/.exec(range);
      if(tab==='סיכום')percent[months()[r1-1][0]]=b.values[0][0];else{const t=tabs[tab];while(t.length<r1)t.push([]);b.values[0].forEach((v,i)=>{t[r1-1][c1.charCodeAt(0)-65+i]=v})}
      return json(200,{updatedRange:range})}};
  return G}
