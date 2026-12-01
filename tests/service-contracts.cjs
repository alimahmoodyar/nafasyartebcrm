// Domain-unit suite: scenario routing is covered by service-role-preview.cjs.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite'),{randomUUID}=require('node:crypto');
const root=path.resolve(__dirname,'..'),sql=new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
let beforeBatch=null;
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return{results:sql.prepare(q).all(...args)}},async run(){return{meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){if(beforeBatch){const f=beforeBatch;beforeBatch=null;f();}sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db},cache={};
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(source,{exports,require:n=>{if(n.endsWith('service-role-preview'))return{servicePreviewAgent:'training-service-agent-1',serviceRolePreview:()=>false,withServiceRolePreview:f=>f,runServiceRolePreview:(_u,f)=>f()};if(n==='cloudflare:workers')return{env};if(n==='@/app/chatgpt-auth')return{getChatGPTUser:async()=>null};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout,clearTimeout,console},{filename:file});return exports;}
const api=load('app/api/after-sales/route.ts'),context=load('lib/mcp/context.ts').mcpActor,pricing=load('lib/after-sales-pricing.ts'),base='https://test.local',today=load('lib/duties.ts').dayAt();
const addDay=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10),yesterday=addDay(today,-1),tomorrow=addDay(today,1);
const actor=(role,domain='home')=>({userId:role+'-'+domain,email:role+'@test.local',name:role,isAdmin:false,permissions:{read:[],write:[],eventStages:[],serviceDomains:[domain],serviceRoles:[role],warehouses:[]}}),manager=actor('manager'),technician=actor('technician');
function seed(id,type,data,created=new Date().toISOString()){sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),created,created);return id;}
function entity(id){const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);assert.ok(r,id);return{...r,data:JSON.parse(r.data)};}
const rows=type=>sql.prepare('SELECT * FROM flow_entities WHERE type=?').all(type).map(r=>({...r,data:JSON.parse(r.data)}));
function caseSeed(code='P',domain='home'){return seed(randomUUID(),'as_case',{domain,agentId:'',serial:randomUUID(),customer:'Customer',phone:'09123456789',complaint:'fault',contactDay:today,intake:{day:today},warranty:{state:'unknown'},state:'received',lines:[],laborLines:[],customerTotal:'0',history:[]});}
async function op(mode,body={},status=200,user=manager){const key=['caseId','tariffId'].find(k=>body[k]),payload={id:randomUUID(),mode,domain:'home',...(key?{revision:entity(body[key]).revision}:{}),...body},request=new Request(base+'/api/after-sales',{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:JSON.stringify(payload)}),response=await context.run(user,()=>api.POST(request)),data=await response.json();assert.equal(response.status,status,mode+': '+JSON.stringify(data));return{...data,payload};}
async function tariff(code,price,extra={},user=manager){return(await op('tariff',{kind:'part',name:'Part '+code,partCode:code,consumerPriceRial:price,validFrom:yesterday,active:true,...extra},200,user)).id;}
const diagnosis=(caseId,partCode='P',extra={})=>({caseId,lines:[{partCode,quantity:'1',coverage:'paid',fault:'broken',cause:'wear',coverageReason:'chargeable',...extra}],laborLines:[],notes:'diagnosis'});


const contractsApi=load('app/api/after-sales/contracts/route.ts'),contractDomain=load('lib/service-contracts.ts'),contractTasks=load('lib/service-contract-tasks.ts'),tasksApi=load('app/api/tasks/route.ts');
const expert=actor('support'),outsider=actor('support','hospital'),now=new Date().toISOString();
async function action(mode,data={},status=200,user=expert){const body={id:randomUUID(),mode,domain:'home',confirmed:true,...data},r=await context.run(user,()=>contractsApi.POST(new Request(base+'/api/after-sales/contracts',{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:JSON.stringify(body)}))),result=await r.json();assert.equal(r.status,status,mode+': '+JSON.stringify(result));return {body,result};}
async function get(user){const r=await context.run(user,()=>contractsApi.GET());assert.equal(r.status,200,JSON.stringify(await r.clone().json()));return r.json();}
const warnings=()=>sql.prepare("SELECT * FROM duty_runs WHERE template_id LIKE 'service-contract:%'").all().map(r=>({...r,data:JSON.parse(r.data)}));
const currentWarning=cid=>warnings().filter(t=>t.template_id==='service-contract:'+cid);
const expertRevision=agent=>({agentRevision:entity(agent).revision});
(async()=>{
 for(const a of [manager,expert])sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,revision,created,updated) VALUES(?,?,?,'service','active',?,?,1,?,?)").run(a.userId,a.userId+'@test.local',a.name,a.userId,JSON.stringify(a.permissions),now,now);
 const agent=(await op('agent',{confirmed:true,nationalId:'1234567890',mobile:'09123456789',name:'Sepehr services',code:'CONTRACT-SEPEHR',phone:'02112345678',address:'Test address',city:'تهران',province:'تهران',coverage:[],active:true})).id;
 const otherAgent=(await op('agent',{confirmed:true,nationalId:'1234567891',mobile:'09123456788',name:'Other services',code:'CONTRACT-OTHER',phone:'02112345678',address:'Test address',city:'تهران',province:'تهران',coverage:[],active:true})).id;
 const member=sql.prepare("SELECT * FROM app_members WHERE json_extract(permissions,'$.serviceAgentId')=?").get(agent),rep={userId:'local:'+member.id,name:member.name,email:member.email,isAdmin:false,permissions:JSON.parse(member.permissions)};
 const other={...rep,userId:'other',permissions:{...rep.permissions,serviceAgentId:otherAgent}};
 const end=load('lib/after-sales.ts').monthsAfter(today,1),start=addDay(today,-40);
 await action('register',{agentId:agent,...expertRevision(agent),number:'SC-1',startsOn:start,endsOn:end,notes:'Signed test contract'},403,rep);
 await action('register',{agentId:agent,...expertRevision(agent),number:'SC-1',startsOn:end,endsOn:start,notes:'Bad dates'},400);
 await action('register',{agentId:agent,...expertRevision(agent),number:'SC-1',startsOn:start,endsOn:end,notes:'Wrong domain'},403,outsider);
 const registered=await action('register',{agentId:agent,...expertRevision(agent),number:'SC-1',startsOn:start,endsOn:end,reference:'Signed test form',notes:'Signed contract'}),cid=registered.result.id;
 assert.equal(entity(agent).data.currentServiceContractId,cid);assert.equal(entity(cid).data.state,'active');
 const work=currentWarning(cid);assert.equal(work.length,2,'one copy for the actual representative, one for the home expert, none for manager-only/other representative');assert.ok(work.some(t=>t.assignee===expert.userId));assert.ok(work.some(t=>t.assignee===member.id));assert.ok(work.every(t=>t.state==='open'&&t.data.serviceContractWorkflow));const revoked={...expert,permissions:{...expert.permissions,serviceRoles:['finance']}};assert.equal(load('lib/duties.ts').dutyVisible(revoked,work[0].data),false,'an old assignee losing the expert role cannot keep viewing the warning');
 const ids=work.map(t=>t.id).sort(),days=work[0].data.daysRemaining,notices=sql.prepare('SELECT COUNT(*) n FROM duty_notices').get().n;
 const answerTask=work.find(t=>t.assignee===expert.userId);const answer=await context.run(expert,()=>tasksApi.POST(new Request(base+'/api/tasks',{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:JSON.stringify({id:randomUUID(),mode:'answer',taskId:answerTask.id,revision:answerTask.revision,note:'Renewal negotiation in progress'})})));assert.equal(answer.status,200,await answer.text());
 const repeated=await action('register',registered.body);assert.equal(repeated.result.repeated,true);assert.equal(repeated.result.id,cid);assert.equal(currentWarning(cid).length,2);
 assert.equal(contractDomain.contractWarning(entity(cid),rows('as_agent'),addDay(today,-1)),null,'a full Persian month, not a fixed thirty-day approximation');
 await contractTasks.syncServiceContractTasks(addDay(today,1));let next=currentWarning(cid);assert.deepEqual(next.map(t=>t.id).sort(),ids);assert.equal(next[0].data.daysRemaining,days-1);assert.equal(next.find(t=>t.assignee===expert.userId).data.answer,'Renewal negotiation in progress');assert.equal(warnings().length,2);assert.equal(sql.prepare('SELECT COUNT(*) n FROM duty_notices').get().n,notices);
 await contractTasks.syncServiceContractTasks(addDay(end,3));next=currentWarning(cid);assert.ok(next.every(t=>t.state==='open'));assert.equal(next[0].data.daysRemaining,-3);assert.ok(next[0].data.title.includes('گذشته'));
 const task=next.find(t=>t.assignee===expert.userId);
 for(const mode of ['submit','cancel','extend']){const response=await context.run(expert,()=>tasksApi.POST(new Request(base+'/api/tasks',{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:JSON.stringify({id:randomUUID(),confirmed:true,mode,taskId:task.id,revision:task.revision,note:'Cannot manually close',newDue:addDay(end,5)+'T12:30:00+03:30'})})));assert.equal(response.status,400,await response.text());}
 const repView=await get(rep);assert.equal(repView.agents.length,1);assert.equal(repView.contracts.length,1);assert.equal(repView.contracts[0].data.number,'SC-1');assert.equal((await get(other)).contracts.length,0);
 const preview=load('lib/profile-review.ts'),admin={userId:'actual-admin',email:'owner@example.com',name:'Tester',isAdmin:true,permissions:load('lib/permissions.ts').allPermissions},expertPreview=preview.profileSession(admin,'home-service',[]),repPreview=preview.profileSession(admin,'home-service-representative',[],agent);
 const all=await contractDomain.serviceContractRows();const ew=contractTasks.serviceContractProfileWork(expertPreview,all,today),rw=contractTasks.serviceContractProfileWork(repPreview,all,today);assert.equal(ew.length,1);assert.equal(rw.length,1);assert.equal(ew[0].id,rw[0].id);assert.equal(ew[0].target,'service-contract:'+cid);
 // Re-registration and generic active toggles cannot bypass the actual renewal/termination workflow.
 await action('register',{agentId:agent,...expertRevision(agent),number:'SC-OTHER',startsOn:start,endsOn:end,notes:'Duplicate current contract'},409);
 await op('agent',{...entity(agent).data,agentId:agent,revision:entity(agent).revision,active:false},409);
 await action('renew',{contractId:cid,revision:entity(cid).revision,...expertRevision(agent),number:'SC-1',startsOn:today,endsOn:end,notes:'No actual extension'},400);
 const renew=await action('renew',{contractId:cid,revision:entity(cid).revision,...expertRevision(agent),number:'SC-2',startsOn:addDay(end,1),endsOn:load('lib/after-sales.ts').monthsAfter(end,12),notes:'Renewal signed'}),second=renew.result.id;
 assert.equal(entity(cid).data.state,'renewed');assert.ok(currentWarning(cid).every(t=>t.state==='completed'));assert.equal(currentWarning(second).length,0);assert.equal(entity(agent).data.currentServiceContractId,second);
 const afterRenew=await action('renew',renew.body);assert.equal(afterRenew.result.repeated,true);assert.equal(afterRenew.result.id,second);assert.equal(rows('as_service_contract').length,2);
 // A terminated renewal closes the same two persistent warnings and deactivates only this service representation.
 const current=entity(second),warnDay=load('lib/after-sales.ts').monthsAfter(current.data.endsOn,-1);await contractTasks.syncServiceContractTasks(warnDay);assert.equal(currentWarning(second).length,2);
 const termination=await action('terminate',{contractId:second,revision:current.revision,...expertRevision(agent),day:today,notes:'Cooperation concluded after review'});
 assert.equal(termination.result.id,second);assert.equal(entity(second).data.state,'terminated');assert.equal(entity(agent).data.active,false);assert.ok(currentWarning(second).every(t=>t.state==='completed'));assert.equal(entity(otherAgent).data.active,true);
 const final=await get(rep);assert.equal(final.contracts.length,2);assert.equal(final.agents[0].active,false);assert.equal(final.contracts.find(c=>c.id===second).status.state,'terminated');
 await contractTasks.syncServiceContractTasks(addDay(current.data.endsOn,5));assert.ok(warnings().every(t=>t.state==='completed'));assert.equal(warnings().length,4);
 // Failed transactions cannot publish a contract pointer or close either warning partially.
 const thirdAgent=otherAgent,before=rows('as_service_contract').length,ops=sql.prepare('SELECT COUNT(*) n FROM inventory_operations').get().n;
 beforeBatch=()=>sql.prepare('UPDATE flow_entities SET revision=revision+1 WHERE id=?').run(thirdAgent);
 await action('register',{agentId:thirdAgent,...expertRevision(thirdAgent),number:'RACE',startsOn:start,endsOn:end,notes:'Race'},409);assert.equal(rows('as_service_contract').length,before);assert.equal(entity(thirdAgent).data.currentServiceContractId,undefined);assert.equal(sql.prepare('SELECT COUNT(*) n FROM inventory_operations').get().n,ops);
 // Full reset can remove contract catalogs while preserving representatives; an explicit new registration repairs the missing reference.
 const beforeReset=await action('register',{agentId:otherAgent,...expertRevision(otherAgent),number:'RESET-OLD',startsOn:today,endsOn:load('lib/after-sales.ts').monthsAfter(today,3),notes:'Before catalog reset'});sql.prepare("DELETE FROM flow_entities WHERE id=? AND type='as_service_contract'").run(beforeReset.result.id);
 const afterReset=await action('register',{agentId:otherAgent,...expertRevision(otherAgent),number:'RESET-NEW',startsOn:today,endsOn:load('lib/after-sales.ts').monthsAfter(today,4),notes:'Explicit re-registration'});assert.equal(entity(otherAgent).data.currentServiceContractId,afterReset.result.id);
 const unchanged=JSON.stringify(entity(otherAgent));sql.exec("UPDATE reset_control SET phase='maintenance',internal=0");await action('terminate',{contractId:afterReset.result.id,revision:1,...expertRevision(otherAgent),day:today,notes:'Frozen'},423);assert.equal(JSON.stringify(entity(otherAgent)),unchanged);sql.exec("UPDATE reset_control SET phase='testing',internal=0");
 // All new persistent data participates in reset catalogs; both scoped HTTP/MCP reuse the same role checks.
 assert.ok(load('lib/reset-contract.ts').resetFlowCatalog.includes('as_service_contract'));
 const tools=load('lib/mcp/tools.ts').tools,readTool=tools.find(t=>t.name==='get_service_contracts'),writeTool=tools.find(t=>t.name==='service_contract_apply');assert.ok(readTool&&writeTool);const mcpRead=await context.run(rep,()=>readTool.run({},base,{}));assert.equal(mcpRead.agents.length,1);
 await assert.rejects(()=>context.run(rep,()=>writeTool.run({id:randomUUID(),confirmed:true,mode:'terminate',data:{contractId:second,revision:entity(second).revision,...expertRevision(agent),day:today,notes:'Forbidden'}},base,{})),/دسترسی|فقط|کارشناس/);
 const metadata={agentId:otherAgent,...expertRevision(otherAgent),startsOn:today,endsOn:addDay(today,730),notes:'New signed paper workflow'};
 const generated=await action('renew',{...metadata,contractId:afterReset.result.id,revision:entity(afterReset.result.id).revision,paperKind:'new',terms:'Approved company terms'});
 const paperId=generated.result.id, paper=()=>entity(paperId).data;
 assert.match(paper().number,/^HS-[0-9]{6}$/);
 assert.equal(paper().paperState,'issued');
 const number=paper().number;
 const paperArgs=()=>({contractId:paperId,revision:entity(paperId).revision,...expertRevision(otherAgent)});
 await action('dispatch',paperArgs(),403,rep);
 await action('dispatch',{...paperArgs(),tracking:'POST-77'},200,other);
 assert.equal(paper().paperState,'posted');
 await action('dispatch',paperArgs(),409,other);
 await action('receive',paperArgs(),400);
 const objects=new Map();
 env.BUCKET={put:async(k,v)=>objects.set(k,v),get:async k=>objects.has(k)?{arrayBuffer:async()=>objects.get(k)}:null,delete:async k=>objects.delete(k)};
 const receipt={mode:'receive',id:randomUUID(),domain:'home',confirmed:true,...paperArgs()};
 async function uploadReceipt(user){
  const form=new FormData();form.set('metadata',JSON.stringify(receipt));form.set('file',new File(['signed contract'],'signed.pdf'));
  return context.run(user,()=>contractsApi.POST(new Request(base+'/api/after-sales/contracts',{method:'POST',headers:{origin:base},body:form})));
 }
 assert.equal((await uploadReceipt(other)).status,403);
 const received=await uploadReceipt(expert);assert.equal(received.status,200,await received.text());
 assert.equal(paper().paperState,'received');assert.equal(paper().number,number);assert.equal(objects.size,1);
 assert.equal((await (await uploadReceipt(expert)).json()).repeated,true);assert.equal(objects.size,1);
 async function download(user){return context.run(user,()=>contractsApi.GET(new Request(base+'/api/after-sales/contracts?file='+paperId)));}
 assert.equal(await (await download(other)).text(),'signed contract');assert.equal((await download(rep)).status,404);
 const legacy=await action('renew',{...metadata,contractId:paperId,revision:entity(paperId).revision,...expertRevision(otherAgent),endsOn:addDay(today,900),paperKind:'legacy'});
 assert.match(entity(legacy.result.id).data.number,/^HS-[0-9]{6}$/);assert.notEqual(entity(legacy.result.id).data.number,number);
 console.log('PASS generated old/new numbers, scoped posting, required signed file, receipt, retry and download.');
 console.log('PASS service contract expiry: real registration, home-only roles, scoped validity/history, Persian month boundary, persistent shared warning IDs/countdown, overdue retention, no duplicate notices, no manual closure, atomic renewal/termination, inactive representative history, races and HTTP/MCP parity.');
})().catch(e=>{console.error(e);process.exitCode=1;});
