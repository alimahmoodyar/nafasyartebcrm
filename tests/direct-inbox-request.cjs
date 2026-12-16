const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');

const source=ts.transpileModule(fs.readFileSync('lib/direct-inbox-request.ts','utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText;
const exportsObject={},window=new EventTarget(),document=new EventTarget(),navigator={onLine:true};
let respond,requests=[];
vm.runInNewContext(source,{exports:exportsObject,AbortController,URL,Headers,window,document,navigator,URLSearchParams,
 setTimeout,clearTimeout,fetch:async(url,options)=>{requests.push({url,options});return respond(options);}});
const {directInboxRequest}=exportsObject;
const timeline={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/direct-chat-timeline.ts','utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText,{exports:timeline});
const {chatClockMismatch,orderedChatTimeline}=timeline;
const check=Date.parse('2026-12-14T19:27:51Z');
assert.equal(chatClockMismatch('2026-12-14T15:57:52Z',check,check+3000),true);
assert.equal(chatClockMismatch('2026-12-14T19:30:00Z',check,check+3000),true);
assert.equal(chatClockMismatch('2026-12-14T22:57:52+03:30',check,check+3000),false);
assert.equal(chatClockMismatch(undefined,check,check+3000),false);
assert.equal(chatClockMismatch('broken',check,check+3000),false);
const threads=[
 {thread:{id:'a'},messages:[{id:'a3',created:'19:18',sentRevision:3},{id:'a1',created:'19:05'},{id:'a2',created:'19:40',sentRevision:2}]},
 {thread:{id:'b'},messages:[{id:'b1',created:'19:20',sentRevision:83},{id:'b2',created:'19:58',sentRevision:84}]}
];
const merged=orderedChatTimeline(threads,()=>true);
assert.deepEqual(merged.map(x=>x.m.id),['a1','b1','a2','a3','b2']);
assert.equal(merged[3].m.created,'19:18');
assert.equal(threads[0].messages[0].id,'a3');
assert.deepEqual(orderedChatTimeline(threads,()=>false).map(x=>x.m.id),['a1','a3','b1','a2','b2']);
const post={method:'POST',body:JSON.stringify({id:'stable-operation-id',body:'message'})};

(async()=>{
 respond=()=>requests.length===1?Promise.reject(new TypeError('network reset')):Response.json({saved:true});
 assert.equal((await directInboxRequest('/api/inbox',post)).saved,true);
 assert.equal(requests.length,2);
 assert.equal(requests[0].options.body,requests[1].options.body);
 assert.equal(requests[0].options.headers.get('Accept'),'application/json');

 requests=[];
 respond=()=>requests.length===1?new Response('<html>Gateway</html>',{status:503}):Response.json({threads:[]});
 assert.deepEqual(await directInboxRequest('/api/inbox'),{threads:[]});
 assert.equal(requests.length,2);

 requests=[];
 respond=()=>Response.json({code:'inbox_revision',revision:3,error:'conflict'},{status:409});
 await assert.rejects(directInboxRequest('/api/inbox',post),error=>error.status===409&&error.revision===3);
 assert.equal(requests.length,1);

 requests=[];
 respond=()=>Response.json({error:'sign in'},{status:401});
 await assert.rejects(directInboxRequest('/api/inbox',post),error=>error.status===401&&!error.retryable);
 assert.equal(requests.length,1);

 const controller=new AbortController();
 controller.abort();
 requests=[];
 await assert.rejects(directInboxRequest('/api/inbox',{signal:controller.signal}),error=>error.name==='AbortError');
 assert.equal(requests.length,0);

 respond=({signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
 await assert.rejects(directInboxRequest('/api/inbox',{},1,5),error=>error.retryable&&/به‌موقع/.test(error.message));
 // A missed change must replay from the prior cursor; pause/resume never leaves a second reader.
 requests=[];
 let version=8,changes=0,healthy=false,failOnce=true;
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 respond=({signal})=>{
  const cursor=Number(new URL(requests.at(-1).url,'https://local.test').searchParams.get('cursor'));
  if(cursor!==version)return Response.json({cursor:version,scope:'mailbox'});
  return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
 };
 const stop=exportsObject.followDirectMailbox('bob',7,true,async()=>{
  if(failOnce){failOnce=false;throw Error('lost list response')}
  changes++;
 },value=>{healthy=value});
 await settle();
 assert.equal(healthy,false);assert.equal(requests.length,1);
 window.dispatchEvent(new Event('online'));await settle();
 assert.equal(changes,1);assert.equal(healthy,true);
 assert.match(requests[1].url,/cursor=7&mode=badge/);
 assert.match(requests[2].url,/cursor=8&mode=badge/);
 window.dispatchEvent(new Event('online'));assert.equal(requests.length,3);
 document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));
 assert.ok(requests.at(-1).options.signal.aborted);
 version++;document.hidden=false;document.dispatchEvent(new Event('visibilitychange'));
 await settle();assert.equal(changes,2);
 navigator.onLine=false;window.dispatchEvent(new Event('offline'));
 assert.ok(requests.at(-1).options.signal.aborted);
 navigator.onLine=true;window.dispatchEvent(new Event('online'));await settle();
 stop();assert.ok(requests.at(-1).options.signal.aborted);
 const total=requests.length;window.dispatchEvent(new Event('online'));assert.equal(requests.length,total);
 console.log('PASS direct inbox retry: transient network and gateway recovery, same operation ID, revision conflict, login and caller cancellation.');
})().catch(error=>{console.error(error);process.exitCode=1;});
