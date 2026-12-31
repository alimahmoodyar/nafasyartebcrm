// Loopback Worker and temporary D1 only. The inbox suite covers the real route guards.
const fs=require('node:fs'),assert=require('node:assert/strict'),ts=require('typescript');
const {Miniflare}=require(require.resolve('miniflare',{paths:[require.resolve('wrangler')]}));
const source=fs.readFileSync('lib/direct-chat-live.ts','utf8')+'\n'+
 fs.readFileSync('app/api/inbox/live/route.ts','utf8').replace(/^import .*$/gm,'')+`
class AccessError extends Error {}
const accessResponse=()=>null;
function checkOrigin(request){if(new URL(request.url).origin!==request.headers.get('origin'))throw Error('origin')}
const requireInboxAccess=async()=>({inboxChannel:'direct'});
const inboxMailbox=async()=>({id:'bob'});
function checkInboxMailbox(id){if(id!=='bob')throw Error('wrong mailbox')}
let db;
const storage=()=>db;
export default {async fetch(request,env){
 db=env.DB;
 if(new URL(request.url).pathname==='/fixture-write'){
  const id=directMailboxCursorId('bob');
  await db.prepare("UPDATE flow_entities SET revision=revision+1 WHERE id=?").bind(id).run();
  wakeDirectChat(id);
  return new Response(null,{status:204});
 }
 return GET(request);
}};
`;
const script=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
async function test(){
 const mf=new Miniflare({host:'127.0.0.1',cf:false,compatibilityDate:'2025-12-01',modules:true,script,d1Databases:['DB']});
 let socket;
 try{
  const url=await mf.ready,db=await mf.getD1Database('DB');
  await db.exec('CREATE TABLE flow_entities(id TEXT PRIMARY KEY,type TEXT,revision INTEGER)');
  const insert=id=>db.prepare("INSERT INTO flow_entities VALUES(?, 'direct_chat_cursor', 1)").bind('direct-chat-cursor:'+JSON.stringify([id])).run();
  const path='/api/inbox/live?channel=direct&scope=mailbox&mailbox=bob&cursor=0&transport=ws';
  socket=new WebSocket(url.origin.replace(/^http/,'ws')+path, {headers:{Origin:url.origin}});
  const queue=[],waiters=[];
  function next(timeout=7000){
   if(queue.length)return Promise.resolve(queue.shift());
   return new Promise((resolve,reject)=>{
    const t=setTimeout(()=>reject(Error('missing socket event')),timeout);
    waiters.push(value=>{clearTimeout(t);resolve(value)});
   });
  }
  function receive(value){if(waiters.length)waiters.shift()(value);else queue.push(value)}
  socket.onmessage=event=>receive(JSON.parse(event.data));
  socket.onclose=event=>receive({closed:event.code});
  socket.onerror=event=>receive({error:event.message});
  assert.deepEqual(await next(),{scope:'mailbox',cursor:0});
  await insert('alice');
  await new Promise(resolve=>setTimeout(resolve,2200));
  assert.deepEqual(queue,[]);
  await insert('bob');
  assert.deepEqual(await next(),{scope:'mailbox',cursor:1});
  // A local write should wake the listener before the next 2s check.
  assert.equal((await mf.dispatchFetch(new URL('/fixture-write',url))).status,204);
  assert.deepEqual(await next(1500),{scope:'mailbox',cursor:2});
  assert.deepEqual(await next(21000),{scope:'mailbox',cursor:2});
  socket.send('write');
  assert.deepEqual(await next(),{closed:1008});
  console.log('PASS real loopback WebSocket, temporary D1, initial and changed revision, local wake, heartbeat, unrelated mailbox silent, client write refused');
 }finally{socket?.close();await mf.dispose()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
