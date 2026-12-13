const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const path=require('node:path'),React=require('react');
let cursor,response,clipboard='';
const state=[],component={};
const hooks={
 useState(initial){
  const key=cursor++;
  if(!(key in state))state[key]=initial;
  return [state[key],next=>{state[key]=typeof next==='function'?next(state[key]):next}];
 },
 useEffect(effect){effect()}
};
const file=path.resolve(__dirname,'../app/admin/finnotech/registration.tsx');
const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{
 target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX
}}).outputText;
vm.runInNewContext(code,{
 exports:component,require:k=>k==='react'?hooks:require(k),AbortSignal,Error,SyntaxError,
 location:new URL('https://erp.example.com/admin/finnotech'),
 navigator:{clipboard:{writeText:async text=>{clipboard=text}}},
 fetch:async(url,opts)=>{
  assert.equal(url,'/api/admin/finnotech?registration=1');assert.equal(opts.method,'POST');
  if(response instanceof Error)throw response;
  return response;
 }
});
function render(){
 cursor=0;
 const buttons=[],text=[];
 function visit(node){
  if(Array.isArray(node))return node.forEach(visit);
  if(!React.isValidElement(node)){if(typeof node==='string')text.push(node);return}
  if(node.type==='button')buttons.push(node.props);
  if(node.type==='input')text.push(node.props.value);
  visit(node.props.children);
 }
 visit(component.Registration());
 return {buttons,text:text.join(' ')};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function run(next){
 response=next;
 render().buttons.find(b=>String(b.children).includes('IP خروجی سرور')).onClick();
 await tick();return render();
}
function report(ip){
 return Response.json({ips:ip?[ip]:[],checks:ip?1:0,checkedAt:new Date().toISOString(),
  results:[{provider:'ipify',ip,message:'خطای DNS',ms:32,status:ip?200:undefined}]});
}
(async()=>{
 render();
 const one=await run(report('8.8.8.8'));
 assert.match(one.text,/فقط یک سرویس/);
 const two=await run(report('1.1.1.1'));
 assert.match(two.text,/چند IP/);assert.doesNotMatch(two.text,/8\.8\.8\.8/);
 two.buttons.find(b=>b.children==='کپی گزارش بررسی').onClick();await tick();
 assert.match(clipboard,/1\.1\.1\.1/);assert.match(clipboard,/HTTP 200/);
 const failed=await run(new Error('private'));
 assert.match(failed.text,/ارتباط مرورگر/);assert.doesNotMatch(failed.text,/private|1\.1\.1\.1/);
 const offline=await run(report(''));assert.match(offline.text,/خطای DNS/);
 assert.match((await run(new Response('',{status:403}))).text,/حساب مدیر/);
 assert.match((await run(new Response('',{status:502}))).text,/HTTP 502/);
 console.log('PASS Finnotech registration UI: partial results, changed egress, report copy, offline, access and gateway errors');
})().catch(err=>{console.error(err);process.exitCode=1});
