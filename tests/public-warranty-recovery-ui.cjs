const assert=require('node:assert/strict');
const vm=require('node:vm');
const script=require('node:fs').readFileSync(require.resolve('../public/warranty-form/activation.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function exercise(scenario){
 let now=0,id=0,connected=false;
 const timers=new Map(),calls=[],nodes={};
 const el=key=>nodes[key]??={children:[],hidden:false,querySelector:el,querySelectorAll:()=>[],
  replaceChildren(){this.children=[];this.textContent=''},append(n){this.children.push(n)},
  addEventListener(event,cb){this[event]=cb}};
 const details={serial:'TEST',mobile:'09000000000'};
 const pending={codeStatus:'sent',welcomeStatus:'sent',deliveryStatus:'pending',legacyCodeOnly:true};
 const fetch=async(url,opt)=>{
  if(!opt.body)return Response.json({ready:true});
  const body=JSON.parse(opt.body);assert.deepEqual(body.details,details);calls.push(body.mode);
  if(body.mode==='request'){
   if(scenario==='lost')throw Error('response lost');
   if(scenario==='invalid')return Response.json({error:'invalid'},{status:400});
   if(scenario==='gateway')return Response.json({error:'gateway'},{status:503});
   if(scenario==='slow')return new Promise((_,reject)=>opt.signal.addEventListener('abort',()=>reject(Error('timeout'))));
   if(scenario==='rejected')return Response.json({...pending,codeStatus:'unconfirmed',activationCode:'00042'});
  }
  if(scenario==='offline'&&!connected)throw Error('offline');
  if(scenario==='delivered'&&now>=5200)return Response.json({...pending,deliveryStatus:'delivered'});
  return Response.json(now>=60000?{...pending,deliveryStatus:'unknown',activationCode:'00042'}:pending);
 };
 vm.runInNewContext(script,{document:{querySelector:el,createElement:()=>({})},fetch,AbortController,
  Date:class extends Date{static now(){return now}},FormData:class{constructor(){return Object.entries(details)}},
  setTimeout(fn,ms){timers.set(++id,{at:now+ms,fn});return id},clearTimeout(k){timers.delete(k)}});
 await flush();el('form').submit({preventDefault(){}});await flush();
 const code=()=>el('#receipt').children.find(c=>c.className==='public-warranty-code')?.textContent;
 async function drain(){
  for(let i=0;timers.size;i++){
   assert.ok(i<40);const [key,t]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];
   timers.delete(key);now=t.at;t.fn();await flush();
   if(now<60000)assert.equal(code(),undefined);
  }
 }
 if(scenario==='offline'){
  await drain();assert.equal(code(),undefined);assert.equal(el('#retry').hidden,false);
  connected=true;el('#retry').click();
 }
 await drain();
 assert.equal(calls.filter(x=>x==='request').length,1);
 if(scenario==='invalid'){assert.equal(calls.length,1);assert.equal(el('#error-text').textContent,'invalid')}
 else if(scenario==='delivered'){assert.equal(code(),undefined);assert.equal(now,5200);assert.match(el('#receipt').children.at(-1).textContent,/تأیید شد/)}
 else {assert.equal(code(),'00042');if(scenario!=='offline')assert.equal(now,scenario==='rejected'?0:60000)}
 console.log('PASS',scenario,now);
}
(async()=>{for(const scenario of ['normal','lost','slow','gateway','offline','invalid','delivered','rejected'])await exercise(scenario)})().catch(e=>{console.error(e);process.exitCode=1});
