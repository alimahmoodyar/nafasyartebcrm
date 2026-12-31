const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let identity=null,profileCookie='';const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='next/headers')return {cookies:async()=>({get:name=>name==='__Host-nafasyar-profile-review'&&profileCookie?{value:profileCookie}:undefined})};if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,Headers,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}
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
const cartableWork=(u,id)=>run(u,async()=> (await lib.inboxActionableWork(await lib.requireInboxAccess(request('/api/inbox')))).work.find(row=>row.target==='inbox-work:'+id));
async function get(u,id='',extra=''){const r=await run(u,()=>api.GET(request('/api/inbox?thread='+id+extra)));return {status:r.status,data:await r.json()}}
async function post(u,body){const r=await run(u,()=>api.POST(request('/api/inbox','POST',{id:crypto.randomUUID(),...body})));return {status:r.status,data:await r.json()}}
async function act(u,id,mode,extra={}){return post(u,{threadId:id,revision:entity(id).revision,mode,body:'TEST '+mode,...extra})}
async function upload(u,thread,id=crypto.randomUUID(),content='col,value\nA,12',filename='evidence.csv'){const f=new FormData();f.set('file',new Blob([content]), filename);const r=await run(u,()=>files.POST(new Request(base+'/api/inbox/files?thread='+thread+'&requestId='+id,{method:'POST',headers:{origin:base},body:f})));return {status:r.status,data:await r.json()}}
let chain=Promise.resolve();const batch=db.batch.bind(db);db.batch=s=>{const p=chain.then(()=>batch(s));chain=p.catch(()=>{});return p};
(async()=>{
 assert.equal((await api.GET(request('/api/inbox'))).status,401);
 let r=await post(a,{mode:'create',title:'Private request',body:'CONFIDENTIAL',recipientType:'person',recipientId:'bob',kind:'request',priority:'urgent',due:future});assert.equal(r.status,200,JSON.stringify(r.data));const thread=r.data.threadId;
 assert.equal((await cartableWork(b,thread)).review,false);assert.equal(await cartableWork(a,thread),undefined);assert.equal(await cartableWork(admin,thread),undefined);
 assert.equal((await get(c,thread)).status,404);assert.equal((await get(admin,thread)).status,404);assert.equal((await get(admin)).data.threads.length,0);
 assert.equal((await get(b)).data.summary.unread,1);assert.equal((await get(a)).data.summary.unread,0);
 let detail=await get(b,thread);assert.equal((await post(b,{mode:'read',threadId:thread,revision:detail.data.thread.revision})).status,200);assert.equal((await get(b)).data.summary.unread,0);assert.equal(entity(thread).data.state,'open');assert.ok(await cartableWork(b,thread),'Reading does not complete work');
 assert.equal((await act(a,thread,'submit')).status,403);assert.equal((await act(b,thread,'approve')).status,403);
 const op=crypto.randomUUID(),rev=entity(thread).revision,reply={id:op,mode:'reply',threadId:thread,revision:rev,body:'Reply'};
 assert.equal((await post(b,reply)).status,200);assert.equal((await post(b,reply)).data.repeated,true);assert.equal((await post(b,{...reply,body:'changed'})).status,409);
 assert.equal(entity(thread).data.state,'open');assert.equal((await post(a,{mode:'cancel',threadId:thread,revision:rev,body:'stale'})).status,409);
 assert.equal((await act(b,thread,'blocked')).status,200);assert.equal((await act(b,thread,'start')).status,200);
 const f=await upload(b,thread);assert.equal(f.status,201,JSON.stringify(f.data));assert.ok(!JSON.stringify(f.data).includes('objectKey'));
 assert.equal((await run(c,()=>files.GET(request('/api/inbox/files?thread='+thread+'&id='+f.data.file.id)))).status,404);
 assert.equal((await run(b,()=>files.GET(request('/api/inbox/files?thread='+thread+'&id='+f.data.file.id)))).status,200);
 assert.equal((await act(b,thread,'submit')).status,200);assert.equal(entity(thread).data.state,'submitted');assert.equal((await get(a)).data.summary.review,1);assert.equal(await cartableWork(b,thread),undefined);assert.equal((await cartableWork(a,thread)).review,true);
 assert.equal((await act(a,thread,'reopen')).status,200);assert.equal((await act(b,thread,'submit')).status,200);assert.equal((await act(a,thread,'approve')).status,200);assert.equal(entity(thread).data.state,'completed');assert.equal(await cartableWork(a,thread),undefined);assert.equal(await cartableWork(b,thread),undefined);
 assert.equal((await upload(b,thread)).status,400);assert.equal((await act(b,thread,'reply')).status,400);
 seed('position','position',{name:'Warehouse',unit:'unit',members:['bob','charlie'],active:true});
 r=await post(a,{mode:'create',title:'Position request',body:'position',recipientType:'position',recipientId:'position',kind:'request',priority:'normal',due:future});assert.equal(r.status,200);const pt=r.data.threadId;
 assert.equal((await act(b,pt,'submit')).status,403);
 const pRev=entity(pt).revision;
 const claims=await Promise.all([post(b,{mode:'claim',threadId:pt,revision:pRev}),post(c,{mode:'claim',threadId:pt,revision:pRev})]);assert.equal(claims.filter(x=>x.status===200).length,1);
 const responsible=entity(pt).data.assignee,remaining=responsible==='bob'?'charlie':'bob',next=remaining==='bob'?b:c,old=responsible==='bob'?b:c;
 sql.prepare("UPDATE flow_entities SET data=?,revision=revision+1 WHERE id='position'").run(JSON.stringify({name:'Warehouse',members:[remaining],active:true}));
 assert.equal((await get(old,pt)).status,404);assert.equal((await get(old)).data.threads.some(t=>t.id===pt),false);
 assert.equal((await act(next,pt,'claim')).status,200);assert.equal(entity(pt).data.assignee,remaining);
 const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10)+'T16:00:00+03:30';
 assert.equal((await post(next,{mode:'snooze',threadId:pt,until:tomorrow})).status,200);assert.equal((await get(next,pt)).data.thread.needsAttention,false);assert.equal(entity(pt).data.due,new Date(future).toISOString());
 const live=load('app/api/inbox/live/route.ts');
 // No Worker runtime in this harness. Only a valid, authorized mailbox
 // reaches the 426 response. Other requests must fail before the upgrade.
 const upgrade=(u,query,origin=base)=>run(u,()=>live.GET(request('/api/inbox/live?channel=direct&'+query,'GET',undefined,{upgrade:'websocket',origin})));
 const mine='scope=mailbox&mailbox=bob';
 assert.equal((await upgrade(b,mine)).status,426);
 assert.equal((await upgrade(b,mine,'https://elsewhere.test')).status,403);
 assert.equal((await upgrade(a,mine)).status,409);
 assert.equal((await upgrade(b,'scope=mailbox')).status,400);
 assert.equal((await upgrade(b,'peer=alice&mailbox=bob')).status,400);
 assert.equal((await upgrade(b,mine+'&peer=alice')).status,400);
 assert.equal((await upgrade(b,mine+'&cursor=invalid')).status,400);
 assert.equal((await upgrade(user('restricted',{hospitalCenterId:'center'}),'scope=mailbox&mailbox=restricted')).status,403);
 assert.equal((await run(b,()=>live.GET(request('/api/inbox/live?channel=direct&'+mine+'&transport=ws')))).status,426);
 const watch=(user,peer,cursor=-1)=>run(user,async()=>{
  const response=await live.GET(request('/api/inbox/live?channel=direct&peer='+peer+'&mailbox='+user.userId+'&cursor='+cursor));
  assert.equal(response.status,200);
  return (await response.json()).cursor;
 });
 const bobBefore=await watch(b,'alice'),aliceBefore=await watch(a,'bob');
 const mailboxWatch=(user,cursor=-1,mailbox=user.userId)=>run(user,()=>live.GET(request('/api/inbox/live?channel=direct&scope=mailbox&mailbox='+mailbox+'&cursor='+cursor)));
 const mailboxBefore=(await (await mailboxWatch(b)).json()).cursor;
 for(const view of ['', '&view=unread-count']){
  const snapshot=(await get(b,'','&channel=direct&sync=1'+view)).data;
  assert.equal(snapshot.me,'bob');
  assert.equal(snapshot.liveCursor,mailboxBefore);
 }
 const badgeDelivery=run(b,()=>live.GET(request('/api/inbox/live?channel=direct&scope=mailbox&mode=badge&mailbox=bob&cursor='+mailboxBefore)));
 const mailboxDelivery=mailboxWatch(b,mailboxBefore);
 const delivery=watch(b,'alice',bobBefore);
 r=await post(a,{mode:'create',title:'Question',body:'Hello',recipientType:'person',recipientId:'bob',kind:'message',priority:'normal'});const message=r.data.threadId;
 assert.equal(await delivery,bobBefore+1);
 const liveMailbox=await (await mailboxDelivery).json();
 assert.equal(liveMailbox.scope,'mailbox');
 assert.equal(liveMailbox.cursor,mailboxBefore+1);
 assert.equal((await (await badgeDelivery).json()).cursor,liveMailbox.cursor);
 assert.equal((await mailboxWatch(c,-1,'bob')).status,409);
 assert.equal((await (await mailboxWatch(c)).json()).cursor,0);
 assert.equal(await watch(c,'alice'),0);
 assert.equal(await watch(a,'bob'),aliceBefore);
 const receipt=watch(a,'bob',aliceBefore);
 assert.equal((await get(a,message)).data.peerReadRevision,0);assert.equal((await get(a,message)).data.messages[0].sentRevision,1);assert.equal((await post(b,{mode:'read',threadId:message,revision:1})).status,200);assert.equal((await get(a,message)).data.peerReadRevision,1);assert.equal((await get(b,message)).data.thread.needsAttention,false);
 assert.equal(await receipt,aliceBefore+1);
 assert.equal(await watch(b,'alice',bobBefore),bobBefore+1);
 const generic=await upload(a,message,crypto.randomUUID(),'sample text','یادداشت.txt');
 assert.equal(generic.status,201,JSON.stringify(generic.data));
 const genericUrl='/api/inbox/files?thread='+message+'&id='+generic.data.file.id;
 const genericDownload=await run(b,()=>files.GET(request(genericUrl)));
 assert.match(genericDownload.headers.get('Content-Disposition'),/^attachment/);
 assert.equal(await genericDownload.text(),'sample text');
 assert.equal((await run(b,()=>files.GET(request(genericUrl+'&view=image')))).status,415);
 assert.equal((await upload(a,message,crypto.randomUUID(),'','empty.txt')).status,400);
 assert.equal((await upload(a,message,crypto.randomUUID(),'test','unsafe.exe')).status,400);
 const maxAttachment=32*1024*1024;
 const tooLarge=await upload(a,message,crypto.randomUUID(),new Uint8Array(maxAttachment+1));
 assert.equal(tooLarge.status,413,JSON.stringify(tooLarge.data));
 const atLimit=await upload(a,message,crypto.randomUUID(),new Uint8Array(maxAttachment));
 assert.equal(atLimit.status,201,JSON.stringify(atLimit.data));
 assert.equal(atLimit.data.file.byteSize,maxAttachment);
 const downloaded=await run(b,()=>files.GET(request('/api/inbox/files?thread='+message+'&id='+atLimit.data.file.id)));
 assert.equal(downloaded.status,200);
 assert.equal((await downloaded.arrayBuffer()).byteLength,maxAttachment);
 assert.equal((await act(b,message,'convert',{due:future})).status,403);assert.equal((await act(a,message,'convert',{due:future})).status,200);assert.equal((await act(b,message,'close')).status,400);
 r=await get(agent,'','&view=directory');assert.equal(r.status,200);assert.ok(r.data.people.some(p=>p.id==='coordinator'));assert.ok(!r.data.people.some(p=>p.id==='bob'));assert.equal(r.data.positions.length,0);
 assert.equal((await post(agent,{mode:'create',title:'no',body:'no',recipientType:'person',recipientId:'bob',kind:'message',priority:'normal'})).status,400);
 sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('device','device','{}',?)").run(now);
 assert.equal((await post(a,{mode:'create',title:'link',body:'link',recipientType:'person',recipientId:'bob',kind:'message',priority:'normal',link:{section:'device',id:'device'}})).status,404);
 r=await post(admin,{mode:'create',title:'link',body:'No implicit access',recipientType:'person',recipientId:'bob',kind:'message',priority:'normal',link:{section:'device',id:'device'}});assert.equal(r.status,200);assert.equal((await get(b,r.data.threadId)).data.link,null);
 const pc={user:a,scope:'read',tokenId:null};await assert.rejects(()=>catalog.executeTool('inbox_apply',{id:crypto.randomUUID(),mode:'reply',data:{threadId:message,revision:entity(message).revision,body:'no'},confirmed:true},base,pc),/read-only/);
 assert.ok(catalog.tools.some(t=>t.name==='upload_inbox_file'));
 // Confirmed assistant execution is attributed server-side and executes once.
 const turn=crypto.randomUUID(),aid=crypto.randomUUID(),args={id:crypto.randomUUID(),mode:'reply',data:{threadId:message,revision:entity(message).revision,body:'APPROVED_RESPONSE'}};
 sql.prepare("INSERT INTO assistant_turns(id,owner,question,answer,model,created) VALUES(?,?,'question','proposal','mock',?)").run(turn,b.userId,now);
 sql.prepare("INSERT INTO assistant_actions(id,owner,turn_id,tool,args,state,created,expires) VALUES(?,?,?,'inbox_apply',?,'pending',?,?)").run(aid,b.userId,turn,JSON.stringify(args),now,new Date(Date.now()+3600000).toISOString());
 assert.equal((await run(b,()=>actions.POST(request('/api/assistant/actions','POST',{id:aid,decision:'confirm',confirmed:false})))).status,400);
 assert.equal((await get(a,message)).data.messages.some(m=>m.body==='APPROVED_RESPONSE'),false);
 let ar=await run(b,()=>actions.POST(request('/api/assistant/actions','POST',{id:aid,decision:'confirm',confirmed:true})));assert.equal(ar.status,200);assert.equal((await ar.json()).action.state,'succeeded');
 await run(b,()=>actions.POST(request('/api/assistant/actions','POST',{id:aid,decision:'confirm',confirmed:true})));
 const msg=(await get(a,message)).data.messages.filter(m=>m.body==='APPROVED_RESPONSE');assert.equal(msg.length,1);assert.equal(msg[0].viaAssistant,true);
 assert.equal((await run(c,()=>actions.POST(request('/api/assistant/actions','POST',{id:aid,decision:'confirm',confirmed:true})))).status,404);

 // Profile previews share the real administrator actor but have independent mailboxes.
 const {profileSession}=load('lib/profile-review.ts');
 const store=profileSession(admin,'central-store',[]);
 const quality=profileSession(admin,'quality',[]);
 const line=profileSession(admin,'line-store',[]);
 const representativePreview=profileSession(admin,'sales-representative',[]);
 const representativeDirectory=await get(representativePreview,'','&view=directory');
 assert.equal(representativeDirectory.status,200);
 // This isolated demo has no assigned expert.
 assert.deepEqual(representativeDirectory.data.people.map(p=>p.id),['@profile:sales-manager']);
 const representativeMessage={id:crypto.randomUUID(),mode:'create',recipientType:'person',recipientId:'@profile:sales-manager',kind:'message',priority:'normal',title:'Preview message',body:'Preview only',expectedMailbox:representativeDirectory.data.me};
 assert.equal((await post(representativePreview,{...representativeMessage,recipientId:'@profile:quality'})).status,400);
 const hospitalPreview=profileSession(admin,'hospital-sales',[]);
 const previousHospitalMessage=await post(hospitalPreview,{...representativeMessage,id:crypto.randomUUID(),expectedMailbox:'@profile:hospital-sales',recipientId:representativeDirectory.data.me});
 assert.equal(previousHospitalMessage.status,400);
 const legacyId=crypto.randomUUID();
 seed(legacyId,'inbox_thread',{kind:'message',sender:'@profile:hospital-sales',recipientType:'person',recipientId:representativeDirectory.data.me});
 assert.equal((await get(representativePreview,legacyId)).status,404);
 assert.equal((await act(representativePreview,legacyId,'reply')).status,404);
 assert.ok(entity(legacyId));
 assert.equal((await post(representativePreview,representativeMessage)).status,200);
 assert.equal((await get(admin,representativeMessage.id)).status,404);
 const storeBox=(await get(store,'','&view=directory')).data;
 const qualityBox=(await get(quality,'','&view=directory')).data;
 assert.equal(storeBox.profileTitle,'مسئول انبار');
 assert.notEqual(storeBox.me,qualityBox.me);
 assert.ok(storeBox.people.some(p=>p.id===qualityBox.me));
 assert.ok(storeBox.people.every(p=>p.id.startsWith('@profile:')&&p.id!==storeBox.me));
 assert.equal(storeBox.positions.length,0);
 seed('profile:bob','account_profile',{image:'/9j/2Q=='});
 seed('position:inbox-avatar-test','position',{active:true,name:'Central store lead',members:['bob']});
 const bobContact=(await get(a,'','&view=directory')).data.people.find(p=>p.id==='bob');
 assert.deepEqual(bobContact.positions,['Central store lead']);
 assert.equal(bobContact.avatarUrl,'/api/inbox?avatar=bob');
 assert.equal((await run(a,()=>api.GET(request(bobContact.avatarUrl)))).headers.get('content-type'),'image/jpeg');
 assert.equal((await run(store,()=>api.GET(request(bobContact.avatarUrl)))).status,404);
 assert.equal((await run(agent,()=>api.GET(request(bobContact.avatarUrl)))).status,404);

 // A personal inbox remains the same from every assigned role, while old role-addressed history is still scoped.
 seed('member-role-assignment:bob','member_role_assignment',{bindings:[{profileId:'custodian'},{profileId:'technical'},{profileId:'personnel-hr'}]});
 const bobWithRoles={...b,permissions:load('lib/permissions.ts').resolveRoleAssignment({roles:['custodian','engineering','product_manager','personnel_hr']})};
 const directDirectory=(await get(a,'','&view=directory&channel=direct')).data;
 const matches=directDirectory.people.filter(person=>person.id==='bob');
 assert.equal(matches.length,1);
 assert.ok(matches[0].positions.includes('اموال‌دار'));
 assert.ok(matches[0].positions.includes('مسئول فنی تحقیق و توسعه'));
 assert.ok(directDirectory.people.every(person=>!person.id.startsWith('@role:')));
 user('home-sales-member');
 user('legacy-home-sales-member',{roleAssignment:{roles:['home_sales']}});
 user('home-sales-position-member');
 user('foreign-member',{roleAssignment:{roles:['foreign']}});
 seed('member-role-assignment:home-sales-member','member_role_assignment',{bindings:[{profileId:'home-sales'}]});
 seed('member-role-assignment:foreign-member','member_role_assignment',{bindings:[{profileId:'foreign'}]});
 seed('position:home-sales-legacy-test','position',{active:true,name:'کارشناس فروش خانگی',members:['home-sales-member','home-sales-position-member']});
 const updatedTitles=(await get(a,'','&view=directory&channel=direct')).data.people;
 for(const id of ['home-sales-member','legacy-home-sales-member','home-sales-position-member']){
  assert.deepEqual(updatedTitles.find(p=>p.id===id).positions,['مسئول فروش محصولات خانگی']);
 }
 assert.deepEqual(updatedTitles.find(p=>p.id==='foreign-member').positions,['کارشناس بازرگانی خارجی']);
 const avatar=await run(a,()=>api.GET(request(matches[0].avatarUrl)));
 assert.equal(avatar.status,200);
 assert.deepEqual(Buffer.from(await avatar.arrayBuffer()),Buffer.from('/9j/2Q==','base64'));
 sql.prepare("UPDATE flow_entities SET revision=2 WHERE id='profile:bob'").run();
 assert.match((await get(a,'','&view=directory&channel=direct')).data.people.find(p=>p.id==='bob').avatarUrl,/v=2$/);
 const directPost=(actor,scope,body)=>run(actor,()=>api.POST(request('/api/inbox?channel=direct&workspace='+scope,'POST',{id:crypto.randomUUID(),...body})));
 const sharedMessage={mode:'create',title:'Same conversation',body:'Visible from every role',recipientType:'person',recipientId:'bob',kind:'message',priority:'normal'};
 assert.equal((await directPost(a,'personal',{...sharedMessage,recipientId:'@role:custodian'})).status,400);
 const unread=async user=>(await get(user,'','&channel=direct&view=unread-count')).data.count;
 const initialBob=await unread(bobWithRoles),initialAlice=await unread(a);
 const trial=await directPost(a,'personal',sharedMessage);
 const trialId=(await trial.json()).threadId;
 assert.match(trial.headers.get('server-timing'),/inbox;dur=.*dbwrite;dur=/);
 const receiptFor=(user,mailbox,op)=>get(user,'','&channel=direct&view=receipt&mailbox='+mailbox+'&operation='+op);
 assert.deepEqual((await receiptFor(a,'alice',trialId)).data,{saved:true,threadId:trialId});
 assert.deepEqual((await receiptFor(b,'bob',trialId)).data,{saved:false});
 assert.equal((await receiptFor(b,'alice',trialId)).status,400);
 assert.deepEqual((await receiptFor(a,'alice',crypto.randomUUID())).data,{saved:false});
 const staleReply=await directPost(a,'personal',{mode:'reply',threadId:trialId,revision:0,body:'Must not be recorded'});
 assert.equal(staleReply.status,409);
 assert.deepEqual(await staleReply.json(),{error:'گفت‌وگو تغییر کرده است؛ ارسال دوباره را امتحان کنید.',code:'inbox_revision',revision:1});
 assert.equal((await get(a,trialId,'&channel=direct')).data.messages.length,1);
 const modify=(actor,mode,revision)=>directPost(actor,'personal',{mode,threadId:trialId,messageId:'inbox-msg:'+trialId,messageRevision:revision,body:'corrected'});
 assert.equal((await modify(b,'edit_message',1)).status,403);
 assert.equal((await modify(a,'edit_message',1)).status,200);
 assert.equal(entity(trialId).data.lastMessage,'corrected');
 assert.equal((await modify(a,'delete_message',1)).status,409);
 assert.equal(await unread(b),initialBob+1);
 assert.equal((await modify(a,'delete_message',2)).status,200);
 assert.equal(entity('inbox-msg:'+trialId).data.mode,'deleted');
 assert.equal(await unread(b),initialBob);
 // A legacy thread may have revisions with no corresponding visible message.
 // Neither the deleted row nor those revisions may leave an unread badge.
 sql.prepare('UPDATE flow_entities SET revision=3 WHERE id=?').run(trialId);
 assert.equal(await unread(b),initialBob);
 let deletedThread=(await get(b,'','&channel=direct')).data.threads.find(t=>t.id===trialId);
 assert.equal(deletedThread.unread,false);
 assert.equal(deletedThread.unreadCount,0);
 assert.equal((await get(b,trialId,'&channel=direct')).data.thread.unread,false);
 assert.equal((await directPost(a,'personal',{mode:'reply',threadId:trialId,revision:3,body:'Only this message remains unread'})).status,200);
 assert.equal(await unread(b),initialBob+1);
 deletedThread=(await get(b,'','&channel=direct')).data.threads.find(t=>t.id===trialId);
 assert.equal(deletedThread.unreadCount,1);
 assert.equal((await directPost(b,'personal',{mode:'read',threadId:trialId,revision:4})).status,200);
 assert.equal(await unread(b),initialBob);
 const raced=(await (await directPost(a,'personal',sharedMessage)).json()).threadId;
 const orderedBatch=db.batch;
 db.batch=statements=>{
  db.batch=orderedBatch;
  seed('inbox-state:'+raced+':bob','inbox_state',{readRevision:1});
  return orderedBatch(statements);
 };
 assert.equal((await directPost(a,'personal',{mode:'delete_message',threadId:raced,messageId:'inbox-msg:'+raced,messageRevision:1})).status,409);
 assert.equal(entity('inbox-msg:'+raced).data.body,sharedMessage.body);
 const shared=await directPost(a,'personal',sharedMessage);
 assert.equal(shared.status,200,await shared.clone().text());
 const sharedId=(await shared.json()).threadId;
 for(const scope of ['personal','technical','custodian']){
  const inbox=await get(bobWithRoles,'','&channel=direct&workspace='+scope);
  assert.equal(inbox.status,200,JSON.stringify(inbox.data));
  assert.equal(inbox.data.me,'bob');
  assert.equal(inbox.data.threads.find(t=>t.id===sharedId).unread,true);
  assert.equal(inbox.data.threads.find(t=>t.id===sharedId).unreadCount,1);
  assert.ok(inbox.data.threads.every(t=>t.kind==='message'&&t.recipientType==='person'));
 }
 assert.equal((await get(c,sharedId,'&channel=direct')).status,404);
 const listReceipt=()=>run(a,async()=>{const result=await (await api.GET(request('/api/inbox?channel=direct'))).json();return result.threads.find(t=>t.id===sharedId).peerReadRevision;});
 assert.equal(await unread(bobWithRoles),initialBob+1);
 assert.equal(await unread(a),initialAlice);
 assert.equal(await listReceipt(),0);
 const badgeThreads=async user=>(await get(user,'','&channel=direct&view=unread-count')).data.threads;
 assert.deepEqual((await badgeThreads(bobWithRoles)).find(t=>t.id===sharedId),{id:sharedId,peer:'alice',revision:1,unread:1});
 assert.ok(!(await badgeThreads(c)).some(t=>t.id===sharedId));
 assert.equal((await directPost(bobWithRoles,'technical',{mode:'read',threadId:sharedId,revision:1,expectedMailbox:'bob'})).status,200);
 assert.equal(await unread(bobWithRoles),initialBob);
 for(const mode of ['edit_message','delete_message'])assert.equal((await directPost(a,'personal',{mode,threadId:sharedId,messageId:'inbox-msg:'+sharedId,messageRevision:1,body:'late'})).status,409);
 assert.equal(await listReceipt(),1);
 assert.equal((await get(bobWithRoles,sharedId,'&channel=direct&workspace=custodian')).data.thread.unread,false);
 assert.equal((await directPost(bobWithRoles,'custodian',{mode:'reply',threadId:sharedId,revision:1,expectedMailbox:'bob',body:'Reply from custodian workspace'})).status,200);
 assert.equal(await unread(a),initialAlice+1);
 assert.equal(entity(sharedId).data.recipientId,'bob');
 assert.equal((await get(bobWithRoles,sharedId,'&channel=direct&workspace=personal')).data.messages.at(-1).author,'bob');
 assert.equal((await get(a,sharedId,'&channel=direct')).data.peerReadRevision,2);
 const letter=new FormData();letter.set('file',new Blob(['item,value\nX,1']),'shared.csv');
 const attached=await run(bobWithRoles,()=>files.POST(new Request(base+'/api/inbox/files?channel=direct&workspace=technical&thread='+sharedId+'&requestId='+crypto.randomUUID(),{method:'POST',headers:{origin:base,'x-inbox-mailbox':'bob'},body:letter})));
 const archive=async(user,peer)=>{const response=await run(user,()=>files.GET(request('/api/inbox/files?channel=direct&peer='+peer)));return response.json()};
 const library=await archive(a,'bob');
 assert.ok(library.files.some(f=>f.thread===sharedId&&f.filename==='shared.csv'));
 assert.ok(!library.files.some(f=>Object.hasOwn(f,'objectKey')));
 assert.deepEqual((await archive(c,'bob')).files,[]);

 assert.equal(attached.status,201,await attached.clone().text());
 const withReplyAndAttachment=(await get(a,'','&channel=direct')).data.threads.find(t=>t.id===sharedId);
 assert.equal(withReplyAndAttachment.unreadCount,2);
 const attachmentId=(await attached.json()).file.id;
 assert.equal((await run(bobWithRoles,()=>files.GET(request('/api/inbox/files?channel=direct&workspace=custodian&thread='+sharedId+'&id='+attachmentId)))).status,200);
 const inlineFile=(actor,id)=>run(actor,()=>files.GET(request('/api/inbox/files?channel=direct&thread='+sharedId+'&id='+id+'&view=image')));
 assert.equal((await inlineFile(a,attachmentId)).status,415);
 const photoBody=new FormData();
 const samplePng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV1sAAAAASUVORK5CYII=','base64');
 photoBody.set('file',new Blob([samplePng]),'photo.png');
 const photoUpload=await run(a,()=>files.POST(new Request(base+'/api/inbox/files?channel=direct&thread='+sharedId+'&requestId='+crypto.randomUUID(),{method:'POST',headers:{origin:base},body:photoBody})));
 assert.equal(photoUpload.status,201);
 const photoId=(await photoUpload.json()).file.id, preview=await inlineFile(b,photoId);
 assert.equal(preview.headers.get('content-type'),'image/png');assert.match(preview.headers.get('content-disposition'),/^inline/);
 assert.deepEqual(Buffer.from(await preview.arrayBuffer()),samplePng);
 assert.equal((await inlineFile(c,photoId)).status,404);
 const legacy=await post(a,{...sharedMessage,recipientId:'@role:custodian'});
 assert.equal(legacy.status,200,JSON.stringify(legacy.data));
 assert.ok(!(await get(bobWithRoles,'','&channel=direct&workspace=custodian')).data.threads.some(t=>t.id===legacy.data.threadId));
 assert.equal((await get(bobWithRoles,legacy.data.threadId,'&channel=history&workspace=custodian')).status,200);
 assert.equal((await get(bobWithRoles,legacy.data.threadId,'&channel=history&workspace=technical')).status,404);
 identity=owner;
 profileCookie='custodian';
 try{
  const previewDirectory=await (await api.GET(request('/api/inbox?view=directory&channel=direct'))).json();
  assert.equal(previewDirectory.me,'@owner');
  assert.equal(previewDirectory.people.filter(p=>p.id==='bob').length,1);
  assert.ok(previewDirectory.people.find(p=>p.id==='bob').positions.includes('اموال‌دار'));
  assert.ok(previewDirectory.people.find(p=>p.id==='bob').positions.includes('مسئول اداری'));
  assert.ok(previewDirectory.people.every(p=>!p.id.startsWith('@profile:')));
  const mailbox=await (await api.GET(request('/api/inbox?channel=direct'))).json();
  assert.equal(mailbox.directAccountName,'Owner');
  assert.equal((await api.GET(request('/api/inbox?channel=direct&thread='+sharedId))).status,404,'Admin preview does not read another account’s direct conversation');
  const sent=await api.POST(request('/api/inbox?channel=direct','POST',{...sharedMessage,id:crypto.randomUUID(),expectedMailbox:'@owner'}));
  assert.equal(sent.status,200);
  const sentId=(await sent.json()).threadId;
  assert.equal(entity(sentId).data.recipientId,'bob');
  assert.equal(entity(sentId).data.sender,'@owner');
  assert.equal((await get(bobWithRoles,sentId,'&channel=direct&workspace=custodian')).status,200);
  const workflow=await (await api.GET(request('/api/inbox?view=directory'))).json();
  assert.equal(workflow.me,'@profile:custodian');
  assert.ok(workflow.people.every(p=>p.id.startsWith('@profile:')));
  profileCookie='sales-representative';
  const external=await (await api.GET(request('/api/inbox?view=directory&channel=direct'))).json();
  assert.equal(external.me,'@profile:sales-representative');
  assert.ok(external.people.every(p=>p.id.startsWith('@profile:')));
 }finally{profileCookie='';identity=null;}
 console.log('PASS shared direct messages, role search metadata, profile photos, cross-role read/reply/attachments, and scoped history.');

 assert.equal((await get(admin,'','&view=directory')).data.people.some(p=>p.id===qualityBox.me),false);
 assert.ok((await get(admin)).data.threads.length>0,'Existing administrator mailbox still has its sent message');
 assert.equal((await get(store)).data.threads.length,0,'Administrator messages do not enter the preview');

 const previewRequest={id:crypto.randomUUID(),mode:'create',title:'Test receipt review',body:'Inspect the test receipt',kind:'request',priority:'normal',due:future,recipientType:'person',recipientId:qualityBox.me};
 assert.equal((await post(store,{...previewRequest,id:crypto.randomUUID(),recipientId:'bob'})).status,400);
 assert.equal((await post(admin,{...previewRequest,id:crypto.randomUUID()})).status,400);
 const created=await post(store,previewRequest);
 assert.equal(created.status,200,JSON.stringify(created.data));
 const testThread=created.data.threadId;
 assert.equal((await post(store,previewRequest)).data.repeated,true);
 assert.equal((await post(line,previewRequest)).status,409,'Same admin cannot replay a create from another profile');
 assert.equal((await post(line,{...previewRequest,id:crypto.randomUUID(),expectedMailbox:storeBox.me})).status,409);
 assert.equal(entity(testThread).data.sender,storeBox.me);
 assert.equal((await get(quality)).data.summary.unread,1);
 assert.equal((await get(store)).data.threads[0].isSender,true);
 for(const actor of [admin,b,line]){
  assert.equal((await get(actor,testThread)).status,404);
  assert.equal((await get(actor)).data.threads.some(t=>t.id===testThread),false);
 }
 assert.equal((await act(quality,testThread,'start')).status,200);
 assert.equal((await act(quality,testThread,'submit')).status,200);
 assert.equal((await act(quality,testThread,'approve')).status,403);
 const previewFile=await upload(quality,testThread);
 assert.equal(previewFile.status,201);
 assert.equal(previewFile.data.file.author,qualityBox.me);
 const previewFilePath='/api/inbox/files?thread='+testThread+'&id='+previewFile.data.file.id;
 assert.equal((await run(admin,()=>files.GET(request(previewFilePath)))).status,404);
 assert.equal((await run(store,()=>files.GET(request(previewFilePath)))).status,200);
 const profilePrincipal={user:store,scope:'read_write',tokenId:null};
 const profileDirectory=await catalog.executeTool('get_inbox_directory',{},base,profilePrincipal);
 assert.equal(profileDirectory.me,storeBox.me);
 const profileRead=await catalog.executeTool('get_message_inbox',{thread:testThread},base,profilePrincipal);
 assert.equal(profileRead.thread.recipientId,qualityBox.me);
 const profileApproval={id:crypto.randomUUID(),mode:'approve',confirmed:true,data:{threadId:testThread,revision:entity(testThread).revision,expectedMailbox:storeBox.me,body:'Test result confirmed'}};
 await catalog.executeTool('inbox_apply',profileApproval,base,profilePrincipal);
 assert.equal(entity(testThread).data.state,'completed');
 const finalAction=sql.prepare("SELECT actor,after FROM access_audit WHERE target=? AND action='inbox_approve'").get(testThread);
 assert.equal(finalAction.actor,admin.userId);
 assert.equal(JSON.parse(finalAction.after).profileMailbox,storeBox.me);

 const scopedAction=crypto.randomUUID(),scopedArgs={id:crypto.randomUUID(),mode:'create',data:{title:'Scoped proposal',body:'Test only',kind:'message',priority:'normal',recipientType:'person',recipientId:qualityBox.me,expectedMailbox:storeBox.me}};
 sql.prepare("INSERT INTO assistant_actions(id,owner,turn_id,tool,args,state,created,expires) VALUES(?,?,?,'inbox_apply',?,'pending',?,?)").run(scopedAction,admin.userId,turn,JSON.stringify(scopedArgs),now,new Date(Date.now()+3600000).toISOString());
 const confirmProfile=()=>actions.POST(request('/api/assistant/actions','POST',{id:scopedAction,decision:'confirm',confirmed:true}));
 assert.equal((await run(line,confirmProfile)).status,409);
 assert.equal(entity(scopedArgs.id),null);
 assert.equal((await run(store,confirmProfile)).status,200);
 assert.equal(entity(scopedArgs.id).data.sender,storeBox.me);

 const original='متن خصوصی برای پاسخ\n'+('🌱'.repeat(150));
 const directData={mode:'create',title:'Specific reply',kind:'message',priority:'normal',recipientType:'person'};
 const originalId=crypto.randomUUID(),originalMessageId='inbox-msg:'+originalId;
 assert.equal((await post(a,{...directData,id:originalId,recipientId:'bob',body:original})).status,200);
 const directReplyId=crypto.randomUUID();
 const directReply={...directData,id:directReplyId,recipientId:'alice',mode:'reply',threadId:originalId,revision:1,body:'Quoted reply',replyToMessageId:originalMessageId,replyTo:{excerpt:'Forged'}};
 assert.equal((await post(b,directReply)).status,200);
 assert.equal((await post(b,directReply)).data.repeated,true);
 const actualQuote=(await get(a,originalId)).data.messages.find(m=>m.body==='Quoted reply').replyTo;
 assert.equal(actualQuote.messageId,originalMessageId);assert.equal(actualQuote.authorName,'alice');
 assert.match(actualQuote.excerpt,/^متن خصوصی برای پاسخ 🌱/);
 assert.equal(Array.from(actualQuote.excerpt).length,141);
 assert.equal((await post(a,{...directData,recipientId:'charlie',body:'Other conversation',replyToMessageId:originalMessageId})).status,404);
 assert.equal((await post(c,{...directData,recipientId:'alice',body:'Cannot read',replyToMessageId:originalMessageId})).status,404);
 assert.equal((await post(admin,{...directData,recipientId:'alice',body:'Cannot read either',replyToMessageId:originalMessageId})).status,404);
 assert.equal((await post(a,{...directData,recipientId:'bob',kind:'request',due:future,body:'Workflow',replyToMessageId:originalMessageId})).status,400);
 assert.equal((await post(a,{mode:'read',threadId:originalId,revision:entity(originalId).revision,replyToMessageId:originalMessageId})).status,400);
 assert.equal((await act(a,originalId,'close')).status,200);
 const followupId=crypto.randomUUID();
 assert.equal((await post(b,{...directData,id:followupId,recipientId:'alice',body:'Refer to closed thread',replyToMessageId:originalMessageId})).status,200);
 let followup=(await get(a,followupId)).data;
 assert.equal(followup.messages.length,1);
 assert.deepEqual(followup.messages[0].replyTo,actualQuote);
 const quotedFileId=crypto.randomUUID();
 async function sendQuotedFile(replyToMessageId){
  const form=new FormData();form.set('file',new Blob(['col,value\nA,12']),'quoted.csv');
  const q=new URLSearchParams({thread:followupId,requestId:quotedFileId,replyToMessageId});
  return run(a,()=>files.POST(new Request(base+'/api/inbox/files?'+q,{method:'POST',headers:{origin:base},body:form})));
 }
 assert.equal((await sendQuotedFile(originalMessageId)).status,201);
 assert.equal((await sendQuotedFile(originalMessageId)).status,200);
 assert.equal((await sendQuotedFile('inbox-msg:'+followupId)).status,409);
 followup=(await get(b,followupId)).data;
 assert.deepEqual(followup.messages.find(m=>m.id==='inbox-upload:'+quotedFileId).replyTo,actualQuote);
 console.log('PASS specific direct replies: stored excerpt, closed conversation reference, attachment retry, and exact participant privacy.');


 for(let i=0;i<30;i++)user('zz-contact-'+i);
 const initialContacts=(await get(a,'','&view=directory&channel=direct&page=first')).data;
 assert.equal(initialContacts.people.length,24);
 assert.equal(initialContacts.hasMore,true);
 assert.ok(!initialContacts.people.some(p=>p.id===a.userId));
 const allContacts=(await get(a,'','&view=directory&channel=direct')).data.people;
 assert.ok(allContacts.length>initialContacts.people.length);
 for(let i=0;i<25;i++){
  const file='page-file-'+i;
  seed(file,'inbox_file',{thread:sharedId,filename:file+'.png'});
  seed('inbox-upload:'+file,'inbox_message',{thread:sharedId,mode:'attachment',author:'alice'});
 }
 // An arrival after a server rollback must survive pagination ahead of 25 older messages.
 const oldInstant=new Date(Date.now()-210*60000).toISOString();
 const marker='rollback-file';
 seed(marker,'inbox_file',{thread:sharedId,filename:'rollback.png'});
 seed('inbox-upload:'+marker,'inbox_message',{thread:sharedId,mode:'attachment',author:'alice',sentRevision:100});
 sql.prepare('UPDATE flow_entities SET created=? WHERE id=?').run(oldInstant,'inbox-upload:'+marker);
 const beforeClockRead=Date.now();
 const serverNow=(await get(a,'','&channel=direct')).data.serverNowUtc;
 assert.ok(Date.parse(serverNow)>=beforeClockRead&&Date.parse(serverNow)<=Date.now());
 const recentPage=(await get(a,sharedId,'&channel=direct&page=recent')).data;
 assert.equal(recentPage.messages.at(-1).id,'inbox-upload:'+marker);
 assert.equal(recentPage.messages.at(-1).created,oldInstant);
 assert.equal((await get(a,sharedId)).data.messages.at(-1).sentRevision,100);
 assert.equal(recentPage.messages.length,20);
 assert.equal(recentPage.nextOffset,20);
 const olderPage=(await get(a,sharedId,'&channel=direct&page=recent&offset=20')).data;
 assert.ok(olderPage.messages.length>0);
 assert.ok(olderPage.messages.every(m=>!recentPage.messages.some(n=>n.id===m.id)));
 for(const page of [recentPage,olderPage]){
  const attachments=page.messages.filter(m=>m.mode==='attachment').map(m=>m.id.slice('inbox-upload:'.length)).sort();
  assert.deepEqual(page.files.map(f=>f.id).sort(),attachments);
 }
 console.log('PASS staged contact directory, recent messages, older page and page-specific attachments.');
 const uploaded=await upload(a,trialId);
 assert.equal(uploaded.status,201);
 const fid=uploaded.data.file.id;
 assert.equal((await directPost(a,'personal',{mode:'delete_message',threadId:trialId,messageId:'inbox-upload:'+fid,messageRevision:1})).status,200);
 assert.equal((await run(b,()=>files.GET(request('/api/inbox/files?channel=direct&thread='+trialId+'&id='+fid)))).status,404);
 assert.ok(!(await archive(b,'alice')).files.some(f=>f.id===fid));
 const retryPayload={...sharedMessage,id:crypto.randomUUID(),body:'Send once despite an overlapping retry',expectedMailbox:a.userId};
 const repeated=await Promise.all([directPost(a,'personal',retryPayload),directPost(a,'personal',retryPayload)]);
 assert.deepEqual(repeated.map(response=>response.status),[200,200]);
 assert.equal((await get(a,retryPayload.id,'&channel=direct')).data.messages.length,1);
 await require('./inbox-customer-privacy.cjs')({load,sql,db,user,seed,entity,run,request,api,files,get,post,act,upload,unread,directPost,receiptFor,admin,a,agent,coord,objects});
 sql.exec("UPDATE reset_control SET phase='maintenance'");
 const frozenId=crypto.randomUUID();
 try{
  assert.ok((await post(store,{...previewRequest,id:frozenId})).status>=400);
  assert.equal(entity(frozenId),null);
 }finally{sql.exec("UPDATE reset_control SET phase='testing'");}
 assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);
 console.log('Inbox passed: isolated test profiles with real audit actors, approval and attachment flow, profile-bound assistant actions, MCP and maintenance; private participant-only access including admin, active positions/claim race/reassignment, read vs reply vs completion, approvals, idempotency, stale revisions, snooze, private attachments, linked-record isolation, restricted agents, MCP scopes and confirmed assistant attribution.');
})().catch(e=>{console.error(e);process.exit(1)});
