const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');

const source=ts.transpileModule(fs.readFileSync('lib/direct-inbox-request.ts','utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText;
const exportsObject={};
let respond,requests=[];
vm.runInNewContext(source,{exports:exportsObject,AbortController,URL,Headers,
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
 console.log('PASS direct inbox retry: transient network and gateway recovery, same operation ID, revision conflict, login and caller cancellation.');
})().catch(error=>{console.error(error);process.exitCode=1;});
