/* mailparse.js: understands an email or a document that asks for something: who sent it, which institution it is for,
   which dates it mentions and which of them looks like the deadline. Rules only, no outside service.
   The same file runs in the site (window.MosditMail) and in the mail worker (workers/mail-in), so there is one set of rules.
   It only suggests. A task is opened by a person. */
(function(g){
"use strict";
const LIMIT={bytes:26*1024*1024,parts:60,depth:8,text:200000,header:64*1024};
const HEB={'windows-1255':1,'cp1255':1,'iso-8859-8':1,'iso-8859-8-i':1,'iso-8859-8-e':1};
const latin=u=>{let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return s};
const bytes=s=>{const u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u};
/* bin = one character for each byte */
function decode(bin,charset){
  const c=String(charset||'utf-8').trim().toLowerCase().replace(/^"|"$/g,''),u=bytes(bin);
  try{return new TextDecoder(c==='us-ascii'?'utf-8':c).decode(u)}
  catch(e){return HEB[c]?bin.replace(/[\xe0-\xfa]/g,x=>String.fromCharCode(x.charCodeAt(0)-0xe0+0x5d0)):new TextDecoder('utf-8').decode(u)}}
const unb64=s=>{const c=s.replace(/[^A-Za-z0-9+/]/g,'');try{return atob(c.length%4===1?c.slice(0,-1):c)}catch(e){return ''}};
const unqp=s=>s.replace(/(?<![ \t])[ \t]+(\r?\n|$)/g,'$1').replace(/=\r?\n/g,'').replace(/=([0-9A-Fa-f]{2})/g,(m,h)=>String.fromCharCode(parseInt(h,16)));
/* =?utf-8?B?...?= words in a header. Neighbours with one character set are joined first: a letter may be cut between them */
function word(v){
  const out=[];let at=0,m;const re=/=\?([^?\s]{1,40})\?([bBqQ])\?([^?]*)\?=/g;
  while((m=re.exec(v))){const gap=v.slice(at,m.index),cs=m[1].split('*')[0].toLowerCase(),b=/b/i.test(m[2])?unb64(m[3]):unqp(m[3].replace(/_/g,' ')),last=out[out.length-1];
    if(last&&last.cs&&!gap.trim()){if(last.cs===cs)last.b+=b;else out.push({cs,b})}else{if(gap)out.push({t:gap});out.push({cs,b})}
    at=re.lastIndex}
  if(at<v.length)out.push({t:v.slice(at)});
  return out.map(x=>x.cs?decode(x.b,x.cs):/[\x80-\xff]/.test(x.t)?decode(x.t,'utf-8'):x.t).join('').replace(/\s+/g,' ').trim()}
/* headers in the order they came: [name, raw value] */
function split(bin){
  const m=/\r?\n\r?\n/.exec(bin),end=m?m.index:bin.length,head=bin.slice(0,Math.min(end,LIMIT.header)).replace(/\r?\n[ \t]+/g,' ');
  return {h:head.split(/\r?\n/).map(l=>{const i=l.indexOf(':');return i>0?[l.slice(0,i).trim().toLowerCase(),l.slice(i+1).trim()]:null}).filter(Boolean),body:m?bin.slice(end+m[0].length):''}}
const first=(h,n)=>{const x=h.find(y=>y[0]===n);return x?x[1]:''};
const param=(v,n)=>{
  /* a long name cut into pieces: filename*0*=utf-8''...; filename*1*=... */
  const cut=[...v.matchAll(new RegExp('(?:^|;)\\s*'+n+'\\*(\\d{1,2})(\\*?)=\\s*(?:"([^"]*)"|([^;\\s]*))','gi'))].sort((a,b)=>a[1]-b[1]);
  if(cut.length){let cs='utf-8';return decode(cut.map((x,i)=>{let t=x[3]!==undefined?x[3]:x[4];if(!x[2])return t;
    if(!i){const q=/^([^']*)'[^']*'(.*)$/.exec(t);if(q){cs=q[1]||cs;t=q[2]}}return t.replace(/%([0-9A-Fa-f]{2})/g,(y,h)=>String.fromCharCode(parseInt(h,16)))}).join(''),cs)}
  const m=new RegExp('(?:^|;)\\s*'+n+'(\\*?)=\\s*(?:"([^"]*)"|([^;\\s]*))','i').exec(v);if(!m)return '';
  const s=m[2]!==undefined?m[2]:m[3];if(!m[1])return word(s);
  const p=/^([^']*)'[^']*'(.*)$/.exec(s);return p?decode(p[2].replace(/%([0-9A-Fa-f]{2})/g,(x,h)=>String.fromCharCode(parseInt(h,16))),p[1]):s};
const ENT={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',rlm:'',lrm:'',ndash:'-',mdash:'-'};
const html=s=>s.replace(/<(script|style|head)\b[\s\S]*?(?:<\/\1\s*>|$)/gi,' ').replace(/<!--[\s\S]*?(?:-->|$)/g,' ').replace(/\s+/g,' ')
  .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6]|\/table)\b[^<>]*>/gi,'\n').replace(/<\/t[dh]\s*>/gi,' ').replace(/<[^<>]*>/g,'')
  .replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi,(m,d,x,n)=>{if(n)return ENT[n.toLowerCase()]??m;const c=d?+d:parseInt(x,16);return c>0&&c<0x110000?String.fromCodePoint(c):''});
/* half of a character pair (an emoji that was cut) or a control character: the database refuses the whole message for them */
const whole=s=>s.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]|[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
const clean=s=>whole(s).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff\u00ad]/g,'').replace(/\u00a0/g,' ').replace(/\r/g,'').replace(/[ \t]+/g,' ').replace(/ ?\n ?/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
const address=v=>{const s=word(v),m=/<([^<>\s@]{1,128}@[^<>\s@]{1,255})>\s*$/.exec(s)||/^\s*([^\s<>"(),;:@]{1,128}@[^\s<>"(),;:@]{1,255})\s*$/.exec(s);return m?m[1].toLowerCase():''};
const isMail=u=>/^(?:[\w-]+:.*\r?\n(?:[ \t].*\r?\n)*){2,}/.test(latin(u.subarray(0,4096)))&&/^(from|subject|received|date|to):/im.test(latin(u.subarray(0,LIMIT.header)));

/* a whole message (the content of an .eml file). files: attachments with their bytes, unless opt.names is set */
function parse(u,opt){
  if(u.length>LIMIT.bytes)throw new Error('too big');
  const o=opt||{},top=split(latin(u)),plain=[],rich=[],files=[];let count=0,inner=null;
  (function walk(p,depth){
    if(++count>LIMIT.parts||depth>LIMIT.depth)return;
    const type=first(p.h,'content-type')||'text/plain',kind=type.split(';')[0].trim().toLowerCase(),disp=first(p.h,'content-disposition'),name=param(disp,'filename')||param(type,'name');
    if(kind.startsWith('multipart/')){const b=param(type,'boundary');if(!b)return;
      const parts=('\n'+p.body).split('\n--'+b);parts.shift();
      for(const x of parts){if(x.startsWith('--'))break;walk(split(x.replace(/^[^\n]*\n/,'').replace(/\r$/,'')),depth+1)}return}
    const enc=first(p.h,'content-transfer-encoding').toLowerCase();
    /* a message attached to the message: what was forwarded as a file */
    if(kind==='message/rfc822'){const q=split(enc==='base64'?unb64(p.body):p.body);if(!inner)inner=q.h;walk(q,depth+1);return}
    if(/^attachment/i.test(disp)||name||!/^text\/(plain|html)$/.test(kind)){
      if(/^image\//.test(kind)&&!/^attachment/i.test(disp)&&first(p.h,'content-id'))return;   // a logo in the signature
      files.push({name:name||'קובץ',type:kind,...(o.names?{}:{bytes:bytes(enc==='base64'?unb64(p.body):enc==='quoted-printable'?unqp(p.body):p.body)})});return}
    const s=decode((enc==='base64'?unb64(p.body):enc==='quoted-printable'?unqp(p.body):p.body).slice(0,LIMIT.text*4),param(type,'charset'));
    if(kind==='text/html')rich.push(html(s));else plain.push(s)})(top,0);
  const h=top.h,text=clean(plain.join('\n').trim()?plain.join('\n\n'):rich.join('\n\n')).slice(0,LIMIT.text),d=new Date(first(h,'date'));
  return {from:address(first(h,'from')),to:h.filter(x=>['to','cc','delivered-to','x-forwarded-to'].includes(x[0])).map(x=>word(x[1])).join(', ').slice(0,2000),
    subject:clean(word(first(h,'subject'))).slice(0,300).replace(/[\ud800-\udbff]$/,''),date:isNaN(d)?'':dayOf(d),id:first(h,'message-id').slice(0,300),text,files,
    origin:inner?address(first(inner,'from')):origin(text)}}
/* who sent it before it was forwarded, when the mail program wrote it in the text */
function origin(t){const m=/(?:^|\n)[*> ]*(?:מאת|From)\s*:[^\n]*?([\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,6})/i.exec(t.slice(0,20000));return m?m[1].toLowerCase():''}

/* ---------- was the sender checked by the server that received the message ---------- */
/* Only the first Authentication-Results line, and only if our own receiving server wrote it: a sender can add such lines
   too, below it. Returns the address in From when it really came from that domain, or ''. */
/* The one address written in a From line, before encoded words are opened. '' when there are several or none */
function sole(v){if(v.length>2000)return '';const a=new Set((v.replace(/"(?:[^"\\]|\\.)*"/g,' ').match(/[^\s<>(),;:"]+@[^\s<>(),;:"]+/g)||[]).map(x=>x.toLowerCase()));return a.size===1?[...a][0]:''}
/* The parts of the line, without comments. A quoted text or a bracket that stays open may hide a separator, so then: null */
function results(line){let s=line.slice(0,8000).replace(/="([^"\\;()]*)"/g,(m,v)=>'='+v.replace(/\s+/g,'_')),n=0;if(line.length>8000||/["\\]/.test(s))return null;while(n++<20&&/\([^()]*\)/.test(s))s=s.replace(/\([^()]*\)/g,' ');
  return /[()]/.test(s)?null:s.split(';').slice(1).map(x=>x.trim().toLowerCase())}
function verified(h,server){
  const line=first(h,'authentication-results'),froms=h.filter(x=>x[0]==='from'),from=froms.length===1?address(froms[0][1]):'';
  if(!from||from!==sole(froms[0][1])||!/^[^@\s]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(from)||line.split(';')[0].trim().split(/\s+/)[0].toLowerCase()!==server)return '';
  const dom=from.split('@').pop(),same=d=>{d=String(d||'').toLowerCase().split('@').pop();return d.includes('.')&&(d===dom||dom.endsWith('.'+d)||d.endsWith('.'+dom))};
  const res=results(line);if(!res)return '';
  const prop=(x,n)=>{const m=new RegExp('(?:^|\\s)'+n.replace('.','\\.')+'="?([^\\s"]+)').exec(x);return m?m[1]:''};
  if(res.some(x=>/^dmarc=fail\b/.test(x)))return '';
  const good=res.some(x=>/^dmarc=pass\b/.test(x)&&(!prop(x,'header.from')||same(prop(x,'header.from')))||/^dkim=pass\b/.test(x)&&same(prop(x,'header.d')||prop(x,'header.i'))||/^spf=pass\b/.test(x)&&same(prop(x,'smtp.mailfrom')));
  return good?from:''}

/* ---------- dates: 'YYYY-MM-DD', counted in UTC ---------- */
const p2=n=>String(n).padStart(2,'0');
const dayOf=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
const real=(y,m,d)=>{const t=new Date(Date.UTC(y,m-1,d));return y>1999&&y<2100&&t.getUTCMonth()===m-1&&t.getUTCDate()===d?`${y}-${p2(m)}-${p2(d)}`:''};
const add=(s,n,work)=>{const d=new Date(s+'T00:00:00Z');if(!work)d.setUTCDate(d.getUTCDate()+n);else while(n>0){d.setUTCDate(d.getUTCDate()+1);if(d.getUTCDay()<5)n--}return d.toISOString().slice(0,10)};
const MON=['ינואר','פברואר','מרץ|מרס','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
/* a date without a year: the one nearest to the day of the message, up to two months back */
const near=(m,d,ref)=>{const y=+ref.slice(0,4),lo=add(ref,-60);for(const k of [y-1,y,y+1,y+2]){const s=real(k,m,d);if(s&&s>=lo)return s}return ''};
const year=y=>y.length===2?2000+ +y:+y;
/* Hebrew dates, by the calendar of the runtime */
const HM={'תשרי':'Tishri','חשוון':'Heshvan','חשון':'Heshvan','מרחשוון':'Heshvan','כסלו':'Kislev','כסליו':'Kislev','טבת':'Tevet','שבט':'Shevat','אדר':'Adar','אדר א':'Adar I','אדר ב':'Adar II','ניסן':'Nisan','אייר':'Iyar','סיוון':'Sivan','סיון':'Sivan','תמוז':'Tamuz','אב':'Av','אלול':'Elul'};
const GEM={'א':1,'ב':2,'ג':3,'ד':4,'ה':5,'ו':6,'ז':7,'ח':8,'ט':9,'י':10,'כ':20,'ך':20,'ל':30,'ם':40,'מ':40,'נ':50,'ן':50,'ס':60,'ע':70,'פ':80,'ף':80,'צ':90,'ץ':90,'ק':100,'ר':200,'ש':300,'ת':400};
const gem=s=>[...s].reduce((a,c)=>a+(GEM[c]||0),0);
let cal={};
function hebrew(d,mon,y,ref){try{
  if(!cal[ref]){const f=new Intl.DateTimeFormat('en-u-ca-hebrew',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'}),m=new Map();
    for(let i=-60,s=add(ref,-60);i<800;i++,s=add(s,1)){const p=Object.fromEntries(f.formatToParts(new Date(s+'T00:00:00Z')).map(x=>[x.type,x.value])),k=p.day+' '+p.month;
      m.set(k+' '+p.year,s);if(!m.has(k))m.set(k,s)}cal={[ref]:m}}
  const at=k=>cal[ref].get(d+' '+k+(y?' '+y:''));return at(HM[mon])||(mon==='אדר'&&at('Adar II'))||''}catch(e){return ''}}

const ASK=/לא יאוחר מ|מועד אחרון|המועד האחרון|לכל המאוחר|תאריך יעד|תאריך אחרון|יש ל(?:הגיש|העביר|שלוח|השיב|דווח|מלא|השלים|המציא|עדכן|הסדיר|החזיר)|נדרש|הנכם מתבקשים|נבקשכם|(?:^|\s)(?:להגיש|להעביר|לשלוח|להשיב|לדווח|להשלים|להמציא|להחזיר)(?:\s|$)|הגשת|הגשה/;
const UNTIL=/(?:^|[\s(,־-])(?:ו?עד|לפני|לא יאוחר(?=\s+מ))(?:\s+מ(?:יום|תאריך|-))?(?:\s+(?:ל?יום|ל?תאריך|ל?מועד|סוף|ה))?(?:\s+[א-ש]['׳]?,?)?(?:\s+(?:ראשון|שני|שלישי|רביעי|חמישי|שישי),?)?\s*(?:ה-?|ל-?|ב-?)?\s*$/;
const NOT=/(?:^|\s)(?:(?<!יאוחר\s+)מ?תאריך\s*:?|(?<!יאוחר\s+)מיום|נשלח:?|פורסם(?: ביום)?|date:?|sent:?|החל מ(?:יום|תאריך)?|בתוקף מ(?:יום|תאריך)?|נולד|ת\.?\s?לידה|תאריך לידה:?)\s*(?:ה-?|ב-?|-)?\s*$/i;
/* every date in the text: {d, ctx, due (how much it looks like a deadline), calc (counted from the day of the message)} */
function dates(text,ref){
  const t=clean(text).replace(/([^\n])\n(?!\n)/g,'$1 ').replace(/[״”“]/g,'"').replace(/[׳’`]/g,"'"),hits=[];
  const hit=(re,f)=>{let m,n=0;while((m=re.exec(t))&&n++<300){const r=f(m);if(r&&(typeof r==='string'||r.d))hits.push({at:m.index,end:re.lastIndex,...(typeof r==='string'?{d:r}:r)})}};
  hit(/(?<![\d/]|\d[.-])(\d{4})-(\d{1,2})-(\d{1,2})(?![\d./-]*\d)/g,m=>real(+m[1],+m[2],+m[3]));
  hit(/(?<![\d/]|\d[.-])(\d{1,2})([./-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/g,m=>real(year(m[4]),+m[3],+m[1]));
  hit(/(?<![\d/]|\d[.-])(\d{1,2})[/](\d{1,2})(?![\d]|[./-]\d)/g,m=>+m[2]<=12&&near(+m[2],+m[1],ref));
  hit(new RegExp('(?<!\\d)(\\d{1,2})\\s*(?:-?\\s*ב|ל)?-?\\s*('+MON.join('|')+')(?![א-ת])(?:,?\\s*(\\d{4}))?','g'),m=>{const k=MON.findIndex(x=>x.split('|').includes(m[2]))+1;return m[3]?real(+m[3],k,+m[1]):near(k,+m[1],ref)});
  hit(new RegExp('(?<=סוף\\s+(?:חודש\\s+)?)('+MON.join('|')+')(?![א-ת])(?:,?\\s*(\\d{4}))?','g'),m=>{const k=MON.findIndex(x=>x.split('|').includes(m[1]))+1,last=y=>new Date(Date.UTC(y,k,0)).getUTCDate();
    if(m[2])return real(+m[2],k,last(+m[2]));const s=near(k,28,ref);return s&&s.slice(0,8)+p2(last(+s.slice(0,4)))});
  hit(new RegExp("(?<![א-ת'\"])([א-ל]{1,2}['\"]?[א-ט]?'?)\\s+(?:ב|ל)?(אדר [אב](?=['\\s])|"+Object.keys(HM).filter(k=>!/ /.test(k)).sort((a,b)=>b.length-a.length).join('|')+")'?(?![א-ת])(?:,?\\s*(?:ה')?(תש[א-ת\"]{1,5}))?",'g'),m=>{
    const d=gem(m[1]);if(!/['"]/.test(m[1])&&!m[3]||d<1||d>30)return '';const y=m[3]?5000+gem(m[3]):0;return hebrew(d,m[2],y,ref)});
  hit(/(?:תוך|בתוך|עד)\s+(\d{1,3})\s+(ימי עבודה|ימים|יום)/g,m=>+m[1]>0&&+m[1]<=180&&{d:add(ref,+m[1],/עבודה/.test(m[2])),calc:true});
  const out=new Map();
  hits.sort((a,b)=>a.at-b.at).forEach((h,i)=>{
    const stop=t.slice(0,h.at).search(/[^\n]*$/),b0=Math.max(stop,h.at-110),before=t.slice(b0,h.at),after=t.slice(h.end,h.end+90).split('\n')[0];
    /* the words right before, or before the date it follows: "ביום ג', כ"ב בטבת (31/12)" */
    const prev=hits[i-1],lead=(prev&&h.at-prev.end<8&&prev.d===h.d?t.slice(Math.max(0,prev.at-110),prev.at).split('\n').pop():before).replace(/(\s)\.$/,'$1');   // a PDF may put the full stop on the wrong side of the date
    let due=h.calc?3:0;if(UNTIL.test(lead.slice(-40)))due+=3;else if(NOT.test(lead.slice(-30)))due-=4;
    /* the sentence of this date only. A dot between digits is part of a date */
    const s0=lead.split(/[!?;]|\.(?!\d)/).pop(),s1=after.split(/[!?;]|\.(?!\d)/)[0];
    if(ASK.test(s0))due+=2;else if(ASK.test(s1))due+=1;
    if(h.d<ref)due-=5;
    const cut=b0>stop?before.replace(/^\S*\s/,'… '):before,ctx=whole((cut+t.slice(h.at,h.end)+after).replace(/\s+/g,' ').trim().slice(0,200)),o=out.get(h.d);
    if(!o||due>o.due)out.set(h.d,{d:h.d,ctx,due,...(h.calc?{calc:true}:{})})});
  return [...out.values()].sort((a,b)=>b.due-a.due||(a.d<b.d?-1:1)).slice(0,12)}

/* ---------- which institution ---------- */
/* insts: [{code,name,amuta,amuta_name}]. Answers those the text names, by number first and by name after */
function institutions(text,insts){
  const t=clean(text),nums=new Set((t.match(/(?<!\d)\d{3,9}(?!\d)/g)||[]).map(x=>x.replace(/^0+/,''))),flat=s=>String(s||'').replace(/["'״׳”“’()\-–.,]/g,' ').replace(/\s+/g,' ').trim(),ft=' '+flat(t)+' ';
  const code=insts.filter(i=>String(i.code||'').length>=4&&nums.has(String(i.code).replace(/^0+/,'')));if(code.length)return {list:code,by:'code'};
  const name=insts.filter(i=>flat(i.name).length>=4&&ft.includes(' '+flat(i.name)+' '));if(name.length)return {list:name,by:'name'};
  const am=insts.filter(i=>i.amuta&&nums.has(String(i.amuta)));return {list:am,by:am.length?'amuta':''}}

const title=s=>clean(s||'').replace(/^(?:\s*(?:fwd?|fw|re|הועבר|השב|תשובה)\s*:\s*)+/i,'').replace(/\s+/g,' ').trim().slice(0,160).replace(/[\ud800-\udbff]$/,'');
/* the whole suggestion. m: {subject,text,date}, today: 'YYYY-MM-DD' */
function suggest(m,insts,today){
  const all=(m.subject||'')+'\n\n'+(m.text||''),ds=dates(all,m.date||today),w=institutions(all,insts||[]);
  const best=ds.find(x=>x.due>=2&&x.d>=today);
  return {title:title(m.subject)||title((m.text||'').split('\n').find(l=>l.trim().length>3)),dates:ds,due:best?best.d:'',insts:w.list,by:w.by}}

g.MosditMail=Object.freeze({LIMIT,parse,split,latin,verified,dates,institutions,suggest,title,address,isMail,dayOf});
})(typeof window==='undefined'?globalThis:window);
