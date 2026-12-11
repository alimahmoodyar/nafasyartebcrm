const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map(),hashes=new Map(),reads=[];
let includeChecksums=true;
const metadata=(key)=>{
 const full=objects.get(key),hash=hashes.get(key);
 return full?{size:full.byteLength,checksums:includeChecksums&&hash?{sha256:Uint8Array.from(Buffer.from(hash,'hex')).buffer}:{}}:null;
};
const bucket={
 async put(k,b,o){objects.set(k,b.slice(0));if(o?.sha256)hashes.set(k,o.sha256);return {key:k}},
 async head(k){return metadata(k)},
 async get(k,options){
  const info=metadata(k);
  if(!info)return null;
  const full=objects.get(k),range=options?.range,bytes=range?full.slice(range.offset,range.offset+range.length):full.slice(0);
  reads.push({range,mode:'stream'});
  return {...info,range,body:new ReadableStream({start(controller){controller.enqueue(new Uint8Array(bytes));controller.close();}}),
   arrayBuffer:async()=>{reads.push({range,mode:'buffer'});return bytes;}};
 },
 async delete(k){objects.delete(k);hashes.delete(k)}
};
let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,Headers,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}
const auth=load('lib/authorization.ts'),http=load('app/mcp/route.ts'),sse=load('lib/mcp/sse.ts'),tokens=load('app/api/mcp-tokens/route.ts'),configs=load('app/api/llm-config/route.ts'),secrets=load('lib/llm-secrets.ts'),catalog=load('lib/mcp/tools.ts');
const base='https://test.local';const owner={userId:'owner',email:'owner@example.com',displayName:'Owner',fullName:null};
const request=(path,method='GET',body,headers={})=>new Request(base+path,{method,headers:{origin:base,...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
const rpc=(method,params={},id=1)=>({jsonrpc:'2.0',method,params,id});
let token;
async function call(name,args={},key=token){const r=await http.POST(request('/mcp','POST',rpc('tools/call',{name,arguments:args}),key?{authorization:'Bearer '+key}:{}));assert.equal(r.status,200);const d=await r.json();if(d.result?.isError)return {error:d.result.content[0].text};return JSON.parse(d.result.content[0].text);}
async function mint(scope='read'){return (await (await tokens.POST(request('/api/mcp-tokens','POST',{name:'test',scope,days:1}))).json());}

const api=load('app/api/inbox/route.ts'),files=load('app/api/inbox/files/route.ts'),context=load('lib/mcp/context.ts').mcpActor,lib=load('lib/inbox.ts'),actions=load('app/api/assistant/actions/route.ts');
const now=new Date().toISOString(),future=new Date(Date.now()+3*86400000).toISOString().slice(0,10)+'T16:00:00+03:30';
const permissions={read:[],write:[],eventStages:[]};
function user(id,p={}){const u={userId:id,email:id+'@test.local',name:id,isAdmin:false,permissions:{...permissions,...p}};sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,created,updated) VALUES(?,?,?,'unit','active',?,?,?,?)").run(id,u.email,id,id,JSON.stringify(u.permissions),now,now);return u}
const a=user('alice'),b=user('bob'),c=user('charlie'),agent=user('agent',{serviceAgentId:'agent-org',serviceDomains:['home'],serviceRoles:['agent']}),coord=user('coordinator',{serviceDomains:['home'],serviceRoles:['coordinator']});
const admin={userId:'owner',email:'owner@example.com',name:'Owner',isAdmin:true,permissions:load('lib/permissions.ts').allPermissions};
sql.prepare("INSERT INTO app_identity(id,subject) VALUES('owner','owner')").run();
function entity(id){const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return r?{...r,data:JSON.parse(r.data)}:null}
function seed(id,type,data){sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now)}
const run=(u,fn)=>context.run(u,fn);
async function get(u,id='',extra=''){const r=await run(u,()=>api.GET(request('/api/inbox?thread='+id+extra)));return {status:r.status,data:await r.json()}}
async function post(u,body){const r=await run(u,()=>api.POST(request('/api/inbox','POST',{id:crypto.randomUUID(),...body})));return {status:r.status,data:await r.json()}}
async function act(u,id,mode,extra={}){return post(u,{threadId:id,revision:entity(id).revision,mode,body:'TEST '+mode,...extra})}
async function upload(u,thread,id=crypto.randomUUID()){const f=new FormData();f.set('file',new Blob(['col,value\nA,12']), 'evidence.csv');const r=await run(u,()=>files.POST(new Request(base+'/api/inbox/files?thread='+thread+'&requestId='+id,{method:'POST',headers:{origin:base},body:f})));return {status:r.status,data:await r.json()}}
let chain=Promise.resolve();const batch=db.batch.bind(db);db.batch=s=>{const p=chain.then(()=>batch(s));chain=p.catch(()=>{});return p};
// Synthetic 440 Hz browser recording, never a real person's voice.
const webm=Uint8Array.from(Buffer.from(fs.readFileSync(path.join(__dirname,'fixtures/inbox-voice.webm.base64.txt'),'utf8').trim(),'base64'));
async function voice(u,args={},audio=webm,duration='1800'){const q={requestId:crypto.randomUUID(),recipientId:'bob',purpose:'voice',confirmed:'true',...args},form=new FormData();form.set('file',new Blob([audio]),'voice.webm');form.set('durationMs',duration);const mailbox=await lib.inboxMailbox(u);const response=await run(u,()=>files.POST(new Request(base+'/api/inbox/files?'+new URLSearchParams(Object.entries(q).filter(([,v])=>v!==undefined)),{method:'POST',headers:{origin:base,'x-inbox-mailbox':mailbox.id},body:form})));return {status:response.status,data:await response.json(),q};}
(async()=>{
 let sent=await voice(a);assert.equal(sent.status,201,JSON.stringify(sent));const thread=sent.data.threadId,fid=sent.data.file.id;
 assert.equal(entity(thread).data.recipientId,'bob');assert.equal(entity(thread).data.lastMessage,'پیام صوتی');assert.equal((await get(a,thread)).data.messages.length,1,'first voice creates one real attachment message, no placeholder');
 assert.equal((await get(a,thread)).data.messages[0].mode,'attachment');assert.equal((await get(a,thread)).data.files[0].audioMime,'audio/webm');assert.ok(!JSON.stringify((await get(a,thread)).data).includes('objectKey'));
 assert.equal((await get(a)).data.summary.unread,0,'sender has seen their own upload');assert.equal((await get(b)).data.summary.unread,1);
 assert.equal((await voice(a,sent.q)).data.repeated,true);assert.equal((await get(a,thread)).data.messages.length,1);
 assert.equal((await voice(a,{...sent.q,recipientId:'charlie'})).status,409,'operation cannot change recipient');
 assert.equal((await voice(c,{recipientId:undefined,thread})).status,404);assert.equal((await voice(admin,{recipientId:undefined,thread})).status,404,'admin cannot hear others private voice');
 const media=(u,view='play',headers={},method='GET')=>run(u,()=>files[method](request('/api/inbox/files?thread='+encodeURIComponent(thread)+'&id='+fid+'&view='+view,method,undefined,headers)));
 assert.equal((await media(c)).status,404);const playback=await media(b);assert.equal(playback.headers.get('content-type'),'audio/webm');assert.match(playback.headers.get('content-disposition'),/^inline/);assert.match(playback.headers.get('cache-control'),/private/);assert.deepEqual(new Uint8Array(await playback.arrayBuffer()),webm);assert.equal((await media(b,'download')).headers.get('content-type'),'application/octet-stream');
 reads.length=0;
 const partial=await media(b,'play',{Range:'bytes=0-31'});
 assert.equal(partial.status,206);
 assert.equal(partial.headers.get('accept-ranges'),'bytes');
 assert.equal(partial.headers.get('content-length'),'32');
 assert.equal(partial.headers.get('content-range'),'bytes 0-31/'+webm.length);
 assert.deepEqual(new Uint8Array(await partial.arrayBuffer()),webm.slice(0,32));
 assert.equal(reads.length,1);
 assert.equal(reads[0].mode,'stream');
 assert.equal(reads[0].range.offset,0);assert.equal(reads[0].range.length,32);
 assert.equal((await media(c,'play',{Range:'bytes=0-31'})).status,404);
 const end=await media(b,'download',{Range:'bytes=-17'});
 assert.equal(end.status,206);
 assert.match(end.headers.get('content-disposition'),/^attachment/);
 assert.deepEqual(new Uint8Array(await end.arrayBuffer()),webm.slice(-17));
 const unsatisfied=await media(b,'play',{Range:'bytes='+webm.length+'-'});
 assert.equal(unsatisfied.status,416);
 assert.equal(unsatisfied.headers.get('content-range'),'bytes */'+webm.length);
 const differentVersion=await media(b,'play',{Range:'bytes=0-31','If-Range':'"different"'});
 assert.equal(differentVersion.status,200);
 await differentVersion.arrayBuffer();
 const metadataResponse=await media(b,'play',{},'HEAD');
 assert.equal(metadataResponse.headers.get('content-length'),String(webm.length));
 assert.equal((await metadataResponse.arrayBuffer()).byteLength,0);
 includeChecksums=false;
 const legacy=await media(b,'play',{Range:'bytes=30-44'});
 assert.equal(legacy.status,206);
 assert.deepEqual(new Uint8Array(await legacy.arrayBuffer()),webm.slice(30,45));
 includeChecksums=true;
 const objectKey=entity(fid).data.objectKey,originalHash=hashes.get(objectKey);
 hashes.set(objectKey,'0'.repeat(64));
 assert.equal((await media(b,'play',{Range:'bytes=0-31'})).status,503);
 hashes.set(objectKey,originalHash);

 assert.equal((await voice(a,{},new TextEncoder().encode('<html>fake audio</html>'))).status,400);assert.equal((await voice(a,{confirmed:'false'})).status,400);
 const extended=await voice(a,{recipientId:'charlie'},webm,'900000');assert.equal(extended.status,201);
 assert.equal(extended.data.file.durationMs,900000);
 assert.equal((await voice(a,{recipientId:'charlie'},webm,'900001')).status,400);
 if(process.env.HAMNAFAS_LONG_VOICE_FIXTURE){
  const bytes=new Uint8Array(fs.readFileSync(process.env.HAMNAFAS_LONG_VOICE_FIXTURE));
  assert.ok(bytes.byteLength>1024*1024,'real browser-playable long voice exceeds 1 MiB');
  const sentLong=await voice(a,{recipientId:'charlie'},bytes,'360000');
  assert.equal(sentLong.status,201,JSON.stringify(sentLong.data));
  const result=await run(c,()=>files.GET(request('/api/inbox/files?thread='+sentLong.data.threadId+'&id='+sentLong.data.file.id+'&view=play','GET',undefined,{Range:'bytes=500000-501023'})));
  assert.equal(result.status,206);
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()),bytes.slice(500000,501024));
 }
assert.equal((await voice(a,{thread,recipientId:'bob'})).status,400);
 assert.equal((await voice(agent)).status,400,'restricted representative cannot start arbitrary contact');
 const reply=await voice(b,{recipientId:undefined,thread});assert.equal(reply.status,201);assert.equal(entity(thread).revision,2);assert.equal((await get(a,thread)).data.messages.length,2);assert.equal((await get(b)).data.summary.unread,0);
 // Same request races never create two attachment messages.
 const race={recipientId:undefined,thread,requestId:crypto.randomUUID()};const raced=await Promise.all([voice(a,race),voice(a,race)]);assert.ok(raced.some(r=>r.status===201||r.status===200));assert.equal((await get(a,thread)).data.messages.length,3);assert.equal((await voice(a,race)).data.repeated,true);
 const {profileSession}=load('lib/profile-review.ts'),store=profileSession(admin,'central-store',[]),quality=profileSession(admin,'quality',[]);const preview=await voice(store,{recipientId:'@profile:quality'});assert.equal(preview.status,201,JSON.stringify(preview));assert.equal((await get(admin,preview.data.threadId)).status,404);assert.equal((await get(quality,preview.data.threadId)).status,200);assert.equal(entity(preview.data.file.id).data.author,'@profile:central-store');
 const tool=catalog.tools.find(t=>t.name==='send_inbox_attachment');assert.ok(tool);const via=await run(a,()=>tool.run({requestId:crypto.randomUUID(),recipientId:'bob',expectedMailbox:'alice',purpose:'voice',filename:'voice.webm',base64:Buffer.from(webm).toString('base64'),durationMs:1800,confirmed:true},base,{}));assert.ok(via.threadId);
 await assert.rejects(()=>run(a,()=>tool.run({requestId:crypto.randomUUID(),recipientId:'bob',expectedMailbox:'bob',purpose:'voice',filename:'voice.webm',base64:Buffer.from(webm).toString('base64'),confirmed:true},base,{})),/صندوق|409/);
 await act(a,thread,'close');assert.equal((await voice(b,{recipientId:undefined,thread})).status,400);
 const documentForm=new FormData();documentForm.set('file',new Blob(['part,qty\nchair,2']),'parts.csv');const firstDocument=await run(a,()=>files.POST(new Request(base+'/api/inbox/files?recipientId=bob&requestId='+crypto.randomUUID(),{method:'POST',headers:{origin:base,'x-inbox-mailbox':'alice'},body:documentForm})));assert.equal(firstDocument.status,201);assert.equal((await get(a,(await firstDocument.json()).threadId)).data.messages.length,1,'first document has no empty text placeholder');
 async function music(bytes,filename='آهنگ.mp3'){
  const form=new FormData();form.set('file',new Blob([bytes]),filename);
  return run(a,()=>files.POST(new Request(base+'/api/inbox/files?recipientId=bob&requestId='+crypto.randomUUID(),{method:'POST',headers:{origin:base},body:form})));
 }
 assert.equal((await music(Buffer.from('not audio'))).status,400);
 const sample=Buffer.alloc(417);sample.set([255,251,144,0]);
 assert.equal((await music(sample,'song.wav')).status,400);
 const song=await music(sample);assert.equal(song.status,201);
 const saved=await song.json();assert.equal(saved.file.audioMime,'audio/mpeg');
 const stream=(user)=>run(user,()=>files.GET(request('/api/inbox/files?thread='+saved.threadId+'&id='+saved.file.id+'&view=play')));
 assert.equal((await stream(c)).status,404);
 const played=await stream(b);assert.equal(played.headers.get('content-type'),'audio/mpeg');assert.deepEqual(Buffer.from(await played.arrayBuffer()),sample);
 const originalPut=bucket.put.bind(bucket),beforeBlobs=objects.size;bucket.put=async(...args)=>{const result=await originalPut(...args);sql.prepare("UPDATE app_members SET status='inactive' WHERE id='bob'").run();return result;};const raceId=crypto.randomUUID();const revoked=await voice(a,{requestId:raceId});assert.ok(revoked.status>=400,'recipient revocation after blob upload fails transaction');assert.equal(entity(raceId),null);assert.equal(entity('inbox-direct:'+raceId),null);assert.equal(objects.size,beforeBlobs,'failed recipient transaction removes its blob');bucket.put=originalPut;sql.prepare("UPDATE app_members SET status='active' WHERE id='bob'").run();
 sql.prepare("UPDATE reset_control SET phase='maintenance' WHERE id=1").run();assert.ok((await voice(a)).status>=400,'freeze blocks first-voice transaction');
 console.log('PASS inbox voice: first-message atomic creation, exact recipients/mailboxes/profile scope, private playback/download, real container validation, immutable retry, concurrent upload, sender read state, restricted accounts, same MCP handler, closed conversations and reset freeze');
})().catch(e=>{console.error(e);process.exitCode=1});
