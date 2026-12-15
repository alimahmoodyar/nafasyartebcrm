const assert=require('node:assert/strict'),ts=require('typescript'),fs=require('node:fs'),path=require('node:path');
function load(file){
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const out={};new Function('exports','require',code)(out,require);return out;
}
const {createClock,applicationDate,clock}=load('lib/internet-clock.ts');
const plugin=load('build/application-clock.ts').applicationClock();
(async()=>{
 // Exercise the administrator banner through successive status polls.
 const banner=ts.transpileModule(fs.readFileSync('components/trace/clock-alert.tsx','utf8'),{
  fileName:'clock-alert.tsx',compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}
 }).outputText;
 let poll,notice='',mode='internet',cleanup;
 const ui={},react={useState:()=>[notice,v=>notice=v],useEffect:fn=>{cleanup=fn()}};
 const readStatus=async()=>{if(mode==='offline')throw Error();return Response.json({mode,differenceSeconds:12602})};
 new Function('exports','require','window','document','fetch',banner)(ui,()=>react,
  {setInterval:fn=>{poll=fn},clearInterval(){}},{addEventListener(){},removeEventListener(){}},readStatus);
 ui.ClockAlert();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(notice,'');
 for(mode of ['holdover','offline','unverified','offline','internet','unverified','holdover']){
  const previous=notice;
  await poll();
  if(mode==='offline')assert.equal(notice,previous);
  else assert.equal(!!notice,mode==='unverified',mode);
 }
 cleanup();
 const base=Date.parse('2026-12-14T20:30:01Z');
 let skew=-210*60000,t=0,calls=0,offsets=[0,0,500000];
 const net=async(url,opt)=>{
  assert.equal(opt.method,'HEAD');assert.equal(opt.credentials,'omit');
  const shift=offsets[calls++%3];if(shift==null)throw Error('offline');
  return new Response(null,{headers:{date:new Date(base+t+shift).toUTCString()}});
 };
 const test=createClock(()=>base+skew+t,()=>t,net);
 await Promise.all([test.ready(),test.ready()]);assert.equal(calls,3);
 assert.equal(test.status().sources,2);assert.ok(Math.abs(test.now()-base)<1000);
 assert.equal(new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tehran'}).format(test.now()),'2026-12-15');
 t+=300001;offsets=[];await test.ready();assert.equal(test.status().mode,'holdover');
 assert.ok(Math.abs(test.now()-base-t)<1000);
 t+=60001;offsets=[0,800000];await test.ready();assert.equal(test.status().mode,'holdover');
 t+=7*3600000;await test.ready();assert.equal(test.status().mode,'unverified');
 offsets=[0,0,0];t+=61000;skew=210*60000;await test.ready();assert.ok(test.status().differenceSeconds<-12590);
 skew=0;await test.ready();assert.ok(Math.abs(test.status().differenceSeconds)<2);
 const before=Date.now();clock.now=()=>base;
 assert.equal(new applicationDate().getTime(),base);assert.equal(applicationDate.now(),base);
 assert.equal(new applicationDate(0).getTime(),0);assert.ok(Date.now()>=before);
 let routes=0;
 for(const f of fs.readdirSync('app',{recursive:true}).filter(f=>f.endsWith('route.ts'))){
  const id=path.resolve('app',f),src=fs.readFileSync(id,'utf8');
  const result=plugin.transform(src,id,{ssr:true});
  const reexport=src.match(/export \{.+\} from '@\/(lib\/.+)'/);
  const target=reexport?plugin.transform(fs.readFileSync(reexport[1]+'.ts','utf8'),path.resolve(reexport[1]+'.ts'),{ssr:true}):result;
  assert.ok(target.code.includes('await __appClock.ready()'),f);
  assert.equal(plugin.transform(src,id,{ssr:false}),undefined);routes++;
 }
 const render=plugin.transform('export async function GET(){return new Date().toISOString()}',path.resolve('app/api/example/route.ts'),{ssr:true});
 let started=false;clock.ready=async()=>{started=true;};
 const out={};new Function('exports','require',ts.transpileModule(render.code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(out,()=>({clock,applicationDate}));
 assert.equal(await out.GET(),new Date(base).toISOString());assert.ok(started);
 console.log('PASS clock quorum, outage, recovery, skew, Tehran midnight, scoped Date, routes:',routes);
})().catch(e=>{console.error(e);process.exitCode=1});
