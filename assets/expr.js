/* Safe formula evaluator for custom topics.
   Never uses eval/new Function, so the site's security policy can forbid them.
   Supports: numbers, variables, + - * / % ^, parentheses, comparisons, && ||, ! , a ? b : c,
   and the functions abs round floor ceil min max pow sqrt log exp, plus the constant PI. */
(function(){
"use strict";
const FN={abs:Math.abs,round:Math.round,floor:Math.floor,ceil:Math.ceil,min:Math.min,max:Math.max,pow:Math.pow,sqrt:Math.sqrt,log:Math.log,exp:Math.exp};
const CONST={PI:Math.PI};
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k); // own names only, never constructor, toString...
function tokenize(src){
  const t=[];let i=0;
  while(i<src.length){
    const c=src[i];
    if(/\s/.test(c)){i++;continue}
    let m=/^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
    if(m){t.push({k:'n',v:parseFloat(m[0])});i+=m[0].length;continue}
    m=/^[A-Za-z_]\w*/.exec(src.slice(i));
    if(m){t.push({k:'id',v:m[0]});i+=m[0].length;continue}
    m=/^(<=|>=|==|!=|&&|\|\||[-+*/%^()<>?:,!])/.exec(src.slice(i));
    if(m){t.push({k:'op',v:m[0]});i+=m[0].length;continue}
    throw new Error('תו לא מוכר: '+c);
  }
  return t;
}
function parse(src,vars){
  if(typeof src!=='string'||src.length>500)throw new Error('נוסחה ארוכה מדי');
  const t=tokenize(src),allowed=new Set(vars);let p=0;
  const peek=()=>t[p],isOp=v=>t[p]&&t[p].k==='op'&&t[p].v===v;
  const eat=v=>{if(!isOp(v))throw new Error('חסר '+v);p++};
  function ternary(){const c=or();if(isOp('?')){p++;const a=ternary();eat(':');const b=ternary();return {t:'?',c,a,b}}return c}
  function bin(next,ops){return function(){let l=next();while(t[p]&&t[p].k==='op'&&ops.includes(t[p].v)){const o=t[p++].v;l={t:'b',o,l,r:next()}}return l}}
  function unary(){if(isOp('-')||isOp('+')||isOp('!')){const o=t[p++].v;return {t:'u',o,x:unary()}}return power()}
  function power(){const b=atom();if(isOp('^')){p++;return {t:'b',o:'^',l:b,r:unary()}}return b}
  function atom(){
    const k=peek();if(!k)throw new Error('הנוסחה נקטעה');
    if(k.k==='n'){p++;return {t:'n',v:k.v}}
    if(k.k==='id'){p++;
      if(isOp('(')){if(!has(FN,k.v))throw new Error('פונקציה לא מוכרת: '+k.v);p++;const args=[];if(!isOp(')')){args.push(ternary());while(isOp(',')){p++;args.push(ternary())}}eat(')');return {t:'f',f:k.v,args}}
      if(has(CONST,k.v))return {t:'n',v:CONST[k.v]};
      if(!allowed.has(k.v))throw new Error('משתנה לא מוגדר: '+k.v);
      return {t:'v',v:k.v}}
    if(isOp('(')){p++;const e=ternary();eat(')');return e}
    throw new Error('ביטוי לא תקין ליד '+k.v);
  }
  const mul=bin(unary,['*','/','%']),add=bin(mul,['+','-']),cmp=bin(add,['<','>','<=','>=']),eq=bin(cmp,['==','!=']),and=bin(eq,['&&']),or=bin(and,['||']);
  if(!t.length)throw new Error('הנוסחה ריקה');
  const ast=ternary();if(p<t.length)throw new Error('ביטוי לא תקין ליד '+t[p].v);
  return ast;
}
function run(n,env){
  switch(n.t){
    case 'n':return n.v;
    case 'v':return Object.prototype.hasOwnProperty.call(env,n.v)?env[n.v]:NaN;
    case 'u':{const x=run(n.x,env);return n.o==='-'?-x:n.o==='!'?(x?0:1):+x}
    case '?':return run(n.c,env)?run(n.a,env):run(n.b,env);
    case 'f':return FN[n.f](...n.args.map(a=>run(a,env)));
    case 'b':{const l=run(n.l,env);
      if(n.o==='&&')return l?run(n.r,env):l;
      if(n.o==='||')return l?l:run(n.r,env);
      const r=run(n.r,env);
      switch(n.o){case '+':return l+r;case '-':return l-r;case '*':return l*r;case '/':return l/r;case '%':return l%r;case '^':return l**r;
        case '<':return +(l<r);case '>':return +(l>r);case '<=':return +(l<=r);case '>=':return +(l>=r);case '==':return +(l===r);case '!=':return +(l!==r)}}
  }
  return NaN;
}
window.Expr=Object.freeze({parse,run});
})();
