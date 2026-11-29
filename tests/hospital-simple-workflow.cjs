const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
let beforeBatch;
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){if(beforeBatch){const hook=beforeBatch;beforeBatch=null;hook();}sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{body:b,arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let modelReply={sourceIds:[],unanswered:true},modelCalls=[];let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},fetch:async(url,options)=>{modelCalls.push(JSON.parse(options.body));return Response.json({choices:[{message:{content:JSON.stringify(modelReply)}}]})},structuredClone,Response,Request,Headers,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}

const context=load('lib/mcp/context.ts').mcpActor, training=load('lib/training.ts'), roles=load('lib/training-contract.ts').trainingRoles;
const real={userId:'real-tester',email:'tester@example.com',name:'Tester',isAdmin:false,permissions:{read:[],write:[],eventStages:[]}};
const base='https://test.local';
const request=(path,body)=>new Request(base+path,{method:body?'POST':'GET',headers:{origin:base,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
async function call(name,path,body){const role=roles.find(r=>r.name===name);const r=await context.run(real,()=>training.trainingDispatch(request('/api/training/'+path+(path.includes('?')?'&':'?')+'_role='+role.id,body)));let d;try{d=await r.json()}catch{d={}};return {status:r.status,d};}

(async()=>{
 const api=load('app/api/hospital/route.ts'),today=load('lib/duties.ts').dayAt(),now=new Date().toISOString();
 const manager={userId:'local:manager',name:'Manager',isAdmin:false,permissions:{read:[],write:[],eventStages:[],serviceDomains:['hospital'],serviceRoles:['coordinator']}},support={userId:'local:support',name:'Support',isAdmin:false,permissions:{read:[],write:[],eventStages:[],serviceDomains:['hospital'],serviceRoles:['support']}};
 for(const u of [manager,support])sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES(?,?,?,'test','active',?,?,?)").run(u.userId.slice(6),u.userId+'@test',u.name,JSON.stringify(u.permissions),now,now);
 const seed=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now),entity=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return r?{...r,data:JSON.parse(r.data)}:null;};
 sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('oxygen','product',?,?)").run(JSON.stringify({name:'Synthetic oxygen',model:'MODEL',productionMode:'project',warrantyMonths:'999'}),now);
 for(const [code,price] of [['F1','100'],['F2','200']]){seed('material:'+code,'material',{code,name:'Test '+code,unit:'عدد'});seed('price:'+code,'as_tariff',{domain:'hospital',kind:'part',partCode:code,consumerPriceRial:price,active:true,validFrom:'2024-01-01'});}
 const simple={productId:'oxygen',serial:'SIMPLE-1',warrantyStatus:'no',contractStatus:'no',services:[{intervalHours:2000,lines:[{partCode:'F1',technicalCode:'TECH1'}]},{intervalHours:8000,lines:[{partCode:'F1',technicalCode:'TECH1'},{partCode:'F2',technicalCode:'TECH2'}]}]};
 const body=(installation={...simple},extra={})=>({id:crypto.randomUUID(),mode:'register_installation',confirmed:true,revision:0,center:{name:'Synthetic center',phone:'TEST',address:'TEST'},installation,...extra});
 const post=async(u,b,status=200)=>{const r=await context.run(u,()=>api.POST(request('/api/hospital',b))),d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;};
 const get=async(u=manager)=>{const r=await context.run(u,()=>api.GET(request('/api/hospital')));assert.equal(r.status,200);return r.json();};
 await post(support,body(),403);
 const specialist={...support,userId:'local:specialist',name:'Hospital specialist',permissions:{...support.permissions,serviceRoles:['support','intake','technician'],manualPrograms:['after-sales']}};
 const homeSupport={...specialist,userId:'local:home-support',permissions:{...specialist.permissions,serviceDomains:['home']}};
 for(const user of [specialist,homeSupport])sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES(?,?,?,'test','active',?,?,?)").run(user.userId.slice(6),user.userId+'@test',user.name,JSON.stringify(user.permissions),now,now);
 seed('member-role-assignment:specialist','member_role_assignment',{memberId:'specialist',bindings:[{profileId:'hospital-service'}]});
 const specialistSession=await context.run(specialist,async()=>await (await load('app/api/session/route.ts').GET()).json());
 const specialistHome=specialistSession.assignedWorkspaces.find(w=>w.id==='hospital-service');
 assert.equal(specialistHome.links.length,12);
 assert.ok(specialistHome.links.some(link=>link.target==='hospital-view:devices'));
 assert.ok((await get(specialist)).roles.registry);
 assert.equal((await get(specialist)).roles.manager,false);
 assert.equal((await get(support)).roles.registry,false);
 await post(homeSupport,body(),403);
 const specialistRegistration=body({...simple,serial:'REGISTERED-BY-SPECIALIST',department:'Technical room',location:'Room 4'});
 const admission=await post(specialist,specialistRegistration);
 const retried=await post(specialist,specialistRegistration);
 assert.equal(admission.assetId,specialistRegistration.id);
 assert.equal(retried.assetId,admission.assetId);
 assert.equal(retried.repeated,true);
 const added=body({...simple,serial:'SECOND-SPECIALIST-DEVICE'},{centerId:admission.centerId});
 await post(specialist,added);
 const edited=body({...specialistRegistration.installation,location:'Room 5'},{centerId:admission.centerId,assetId:admission.assetId,revision:1});
 await post(specialist,edited);
 assert.equal(entity(specialistRegistration.id).data.location,'Room 5');
 await post(specialist,body({...specialistRegistration.installation},{centerId:admission.centerId}),409);
 const editCenter={id:crypto.randomUUID(),mode:'center',confirmed:true,centerId:admission.centerId,revision:1,name:'Specialist center',phone:'12345678',address:'Facility',active:true};
 await post(specialist,{...editCenter,active:false},403);
 await post(specialist,editCenter);
 await post(specialist,{id:crypto.randomUUID(),mode:'contacts',confirmed:true,centerId:admission.centerId,revision:2,
  contacts:[{id:'contact-1',name:'Engineer',role:'Facilities',landline:'34567890',assetId:specialistRegistration.id,active:true}]});
 assert.equal(entity(admission.centerId).data.contacts[0].assetId,specialistRegistration.id);
 await post(specialist,{id:crypto.randomUUID(),mode:'service_contract',confirmed:true,assetId:specialistRegistration.id,revision:2,contractStatus:'no'},403);
 const createCenterAccount=load('app/api/hospital/accounts/route.ts').POST;
 const deniedAccount=await context.run(specialist,()=>createCenterAccount(request('/api/hospital/accounts',{id:crypto.randomUUID(),confirmed:true,centerId:admission.centerId})));
 assert.equal(deniedAccount.status,403);
 const registryCenterUser={...support,userId:'local:registry-center-user',permissions:{read:[],write:[],eventStages:[],hospitalCenterId:admission.centerId}};
 assert.equal((await get(registryCenterUser)).roles.registry,false);
 await post(registryCenterUser,body(),403);
 const one=body(),saved=await post(manager,one);assert.equal(saved.centerId,'hospital-center:'+one.id);await post(manager,one);
 let a=entity(one.id);assert.equal(a.data.warrantyMonths,0);assert.equal(a.data.warrantyUntil,'');assert.equal(a.data.installedOn,'');assert.equal(a.data.servicePlans.length,2);assert.equal(a.data.servicePlans[0].lines[0].quantity,1);assert.equal(a.data.maintenance.enabled,false);
 assert.equal(sql.prepare("SELECT count(*) n FROM records WHERE kind='device'").get().n,0);assert.equal(sql.prepare('SELECT count(*) n FROM inventory_entries').get().n,0);
 assert.ok((await get()).contractFollowups.some(f=>f.assetId===one.id&&f.reason==='new'));
 let contractTasks=()=>sql.prepare("SELECT * FROM duty_runs WHERE template_id LIKE 'hospital:contract:%'").all().filter(r=>JSON.parse(r.data).sourceId===one.id);
 assert.equal(contractTasks().filter(t=>t.state==='open').length,1);
 await post(manager,body({...simple,serial:'BAD-LARGE',services:[simple.services[0],{intervalHours:8000,lines:[{partCode:'F2',technicalCode:'TECH2'}]}]}),400);
 await post(manager,body({...simple,serial:'BAD-BOOLEAN',services:[{intervalHours:true,lines:simple.services[0].lines}]}),400);
 const partial=body(undefined,{installation:undefined,installations:[{...simple,serial:'ROLLBACK-1'},{...simple,serial:'ROLLBACK-2',services:[{intervalHours:2000,lines:[{partCode:'MISSING',technicalCode:'X'}]}]}]});await post(manager,partial,400);assert.equal(entity('hospital-center:'+partial.id),null);assert.equal(entity(partial.id),null);
 const multi=body(undefined,{installation:undefined,installations:[{...simple,serial:'MULTI-1'},{...simple,serial:'MULTI-2'}]});await post(manager,multi);assert.equal(entity(multi.id).data.centerId,entity(multi.id+':device:1').data.centerId);await post(manager,multi);assert.equal(entity(multi.id+':device:1').revision,1);
 const warranty=body({...simple,serial:'WARRANTY',warrantyStatus:'yes',warrantyMonths:12,warrantyStart:today,installedOn:'2024-01-01',contractStatus:''});await post(manager,warranty);const addMonths=load('lib/sales-payment-terms.ts').addSolarMonths;assert.equal(entity(warranty.id).data.warrantyUntil,addMonths(today,12));assert.ok(!(await get()).contractFollowups.some(f=>f.assetId===warranty.id));
 // Retained/partial hidden fields cannot block an active warranty or erase a saved agreement.
 const activeStale=body({...warranty.installation,serial:'ACTIVE-STALE',contractStatus:'yes',contractFrom:'',contractUntil:''});await post(manager,activeStale);assert.equal(entity(activeStale.id).data.serviceContract.status,'');
 const activeAsset=entity(activeStale.id),actualContract={status:'yes',from:today,until:addMonths(today,18)};
 await post(manager,{id:crypto.randomUUID(),mode:'service_contract',confirmed:true,assetId:activeAsset.id,revision:activeAsset.revision,contractStatus:'yes',contractFrom:actualContract.from,contractUntil:actualContract.until});
 const updatedActive=entity(activeAsset.id),storedContract=updatedActive.data.serviceContract;
 await post(manager,body({...activeStale.installation,contractStatus:'no'},{centerId:updatedActive.data.centerId,assetId:updatedActive.id,revision:updatedActive.revision}));assert.deepEqual(entity(activeAsset.id).data.serviceContract,storedContract);assert.ok(!(await get()).contractFollowups.some(f=>f.assetId===activeAsset.id));
 const coverageRules=load('lib/hospital-coverage.ts'),solar=load('lib/persian-date.ts'),start=solar.solarToIso(1400,7,2),end=solar.solarToIso(1405,7,2),nextDay=new Date(Date.parse(end)+86400000).toISOString().slice(0,10);
 const ending={...simple,warrantyStatus:'yes',warrantyMonths:60,warrantyStart:start,contractStatus:''};
 assert.equal(coverageRules.hospitalWarrantyActive(ending,end),true);assert.doesNotThrow(()=>coverageRules.installationCoverage(ending,60,'',end));assert.equal(coverageRules.hospitalWarrantyActive(ending,nextDay),false);assert.throws(()=>coverageRules.installationCoverage(ending,60,'',nextDay),/قرارداد خدمات/);
 assert.equal(coverageRules.installationCoverage({...ending,contractStatus:'no'},60,'',nextDay).serviceContract.status,'no');
 await post(manager,body({...ending,serial:'EXPIRED-WITHOUT-CONTRACT'}),400);await post(manager,body({...ending,serial:'EXPIRED-CONTRACT-WITHOUT-DATES',contractStatus:'yes'}),400);
 assert.throws(()=>coverageRules.installationCoverage({...ending,warrantyStart:today,contractStatus:'yes',contractFrom:'',contractUntil:''},60,'','2090-01-01'),/قرارداد خدمات/);
 await post(manager,body({...simple,serial:'MISSING-WARRANTY-START',warrantyStatus:'yes',warrantyMonths:12,warrantyStart:''}),400);
 const contract={id:crypto.randomUUID(),mode:'service_contract',confirmed:true,assetId:one.id,revision:a.revision,contractStatus:'yes',contractFrom:today,contractUntil:addMonths(today,2)};
 await post(support,contract,403);await post(manager,{...contract,contractFrom:contract.contractUntil,contractUntil:today},400);await post(manager,contract);await post(manager,contract);
 assert.ok(!(await get()).contractFollowups.some(f=>f.assetId===one.id));assert.equal(contractTasks().filter(t=>t.state==='open').length,0);assert.ok(contractTasks().some(t=>t.state==='completed'));
 a=entity(one.id);await post(manager,{...contract,id:crypto.randomUUID(),revision:a.revision,contractUntil:addMonths(today,1)});assert.ok((await get()).contractFollowups.some(f=>f.assetId===one.id&&f.reason==='renew'));assert.equal(contractTasks().filter(t=>t.state==='open').length,1);
 const coverage=load('lib/hospital-coverage.ts');const boundary={id:'date-boundary',data:{warrantyMonths:0,serviceContract:{status:'yes',from:'2026-01-01',until:'2026-10-23'}}};const pp=load('lib/persian-date.ts').solarParts('2026-10-23');const prevMonth=load('lib/persian-date.ts').solarToIso(pp.year,pp.month-1,pp.day);assert.equal(coverage.hospitalContractFollowup(boundary,prevMonth).reason,'renew');assert.equal(coverage.hospitalContractFollowup(boundary,new Date(Date.parse(prevMonth)-86400000).toISOString().slice(0,10)),null);
 // Per-device quantities and no separate technical form are enough for a periodic quote.
 const job={id:crypto.randomUUID(),confirmed:true,mode:'request',assetId:one.id,kind:'service',servicePlanId:a.data.servicePlans[1].id,urgency:'normal'};await post(manager,job);const preview=await context.run(support,()=>api.GET(request('/api/hospital?quotePreview='+job.id)));const prepared=await preview.json();assert.equal(preview.status,200);assert.equal(prepared.ready,true,JSON.stringify(prepared.blockers));assert.equal(prepared.lines.find(l=>l.partCode==='F1').quantity,1);assert.equal(prepared.total,'300');
 await post(manager,{...job,id:crypto.randomUUID()},409);a=entity(one.id);await post(manager,body({...simple,serial:a.data.serial,services:[simple.services[0]]},{centerId:a.data.centerId,assetId:a.id,revision:a.revision}),400);
 // A small completed service never resets the large cycle; simultaneous due selects only large.
 const monitored=body({...simple,serial:'MONITORED',baselineHours:0,baselineDay:'2024-01-01'});await post(manager,monitored);let monitoredAsset=entity(monitored.id);const smallPlan=monitoredAsset.data.servicePlans[0],largePlan=monitoredAsset.data.servicePlans[1];
 seed('small-completed','hospital_job',{centerId:monitoredAsset.data.centerId,assetId:monitored.id,kind:'service',state:'confirmed',pm:{},servicePlan:{planId:smallPlan.id,coveredPlanIds:[smallPlan.id]},report:{serviceHours:6000,serviceDay:'2026-08-01'}});
 const maintenance=load('lib/hospital-maintenance.ts'),rows=load('lib/hospital.ts').hospitalRows;
 const legacySmall=entity('small-completed').data;delete legacySmall.servicePlan;legacySmall.pm={baselineHours:4000,target:6000};sql.prepare("UPDATE flow_entities SET data=? WHERE id='small-completed'").run(JSON.stringify(legacySmall));
 let forecast=maintenance.maintenanceForecast(monitoredAsset,await rows(),today);assert.equal(forecast.plans.find(p=>p.planId===largePlan.id).target,8000);assert.equal(forecast.plans.find(p=>p.planId===smallPlan.id).target,8000);
 await post(manager,{id:crypto.randomUUID(),confirmed:true,mode:'reading',assetId:monitored.id,day:today,hours:8000});let due=sql.prepare("SELECT * FROM flow_entities WHERE type='hospital_job' AND json_extract(data,'$.assetId')=? AND json_extract(data,'$.state')='requested'").all(monitored.id);assert.equal(due.length,1);let dueData=JSON.parse(due[0].data);assert.equal(dueData.servicePlan.planId,largePlan.id);assert.equal(dueData.servicePlan.coveredPlanIds.length,2);await maintenance.scanHospitalMaintenance('background');assert.equal(sql.prepare("SELECT count(*) n FROM flow_entities WHERE type='hospital_job' AND json_extract(data,'$.assetId')=? AND json_extract(data,'$.state')='requested'").get(monitored.id).n,1);
 dueData.state='confirmed';dueData.report={serviceHours:8000,serviceDay:today};sql.prepare('UPDATE flow_entities SET data=? WHERE id=?').run(JSON.stringify(dueData),due[0].id);forecast=maintenance.maintenanceForecast(monitoredAsset,await rows(),today);assert.equal(forecast.plans.find(p=>p.planId===smallPlan.id).target,10000);assert.equal(forecast.plans.find(p=>p.planId===largePlan.id).target,16000);
 // Exact project revision is guarded during the entire multi-device transaction.
 seed('project','build_project',{warranty:{months:12,contractNumber:'TEST'},units:[{productId:'oxygen'}]});const race=body({...simple,serial:'RACE',projectId:'project',warrantyStatus:'yes',warrantyStart:today,warrantyMonths:12});beforeBatch=()=>sql.prepare("UPDATE flow_entities SET revision=revision+1 WHERE id='project'").run();await post(manager,race,409);assert.equal(entity(race.id),null);assert.equal(entity('hospital-center:'+race.id),null);
 const centerUser={userId:'local:center-user',name:'Center',isAdmin:false,permissions:{read:[],write:[],eventStages:[],hospitalCenterId:saved.centerId}};sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES('center-user','center@test','Center','test','active',?,?,?)").run(JSON.stringify(centerUser.permissions),now,now);const own=await get(centerUser);assert.deepEqual(own.contractFollowups,[]);assert.equal(own.rows.some(r=>r.id===monitored.id),false);
 const tools=load('lib/mcp/tools.ts');a=entity(one.id);const mcpContract={id:crypto.randomUUID(),confirmed:true,assetId:one.id,revision:a.revision,contractStatus:'yes',contractFrom:today,contractUntil:addMonths(today,12)};
 await assert.rejects(()=>tools.executeTool('save_hospital_service_contract',mcpContract,base,{user:manager,scope:'read',tokenId:null}),/read-only/);const mcp=await tools.executeTool('save_hospital_service_contract',mcpContract,base,{user:manager,scope:'write',tokenId:null});assert.equal(mcp.saved,true);assert.ok(!(await get()).contractFollowups.some(f=>f.assetId===one.id));
 const mcpRegistration=body({...simple,serial:'MCP-SIMPLE'});delete mcpRegistration.mode;const registered=await tools.executeTool('register_hospital_installation',mcpRegistration,base,{user:manager,scope:'write',tokenId:null});assert.equal(registered.saved,true);
 const activeMcp=body({...activeStale.installation,serial:'MCP-ACTIVE'});delete activeMcp.mode;assert.equal((await tools.executeTool('register_hospital_installation',activeMcp,base,{user:manager,scope:'write',tokenId:null})).saved,true);assert.equal(entity(activeMcp.id).data.serviceContract.status,'');
 const policy=load('lib/assistant-policy.ts');assert.equal(policy.actionSection('save_hospital_service_contract',{}),'hospital');assert.equal(!!policy.assistantToolAvailable(support,'save_hospital_service_contract'),false);
 const reset=load('lib/reset-contract.ts');for(const scope of ['operations','full']){sql.exec('BEGIN');for(const table of Object.keys(reset.resetTables))sql.exec('DELETE FROM '+table+' WHERE '+reset.resetWhere(table,scope));assert.equal(sql.prepare("SELECT count(*) n FROM flow_entities WHERE type='hospital_asset'").get().n,0);assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);sql.exec('ROLLBACK');}sql.exec('BEGIN');for(const table of Object.keys(reset.resetTables))sql.exec('DELETE FROM '+table+' WHERE '+reset.resetWhere(table,'full'));assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);sql.exec('ROLLBACK');sql.exec("UPDATE reset_control SET phase='maintenance',internal=0");await post(manager,body({...simple,serial:'FROZEN'}),423);assert.equal(sql.prepare("SELECT count(*) n FROM flow_entities WHERE json_extract(data,'$.serial')='FROZEN'").get().n,0);
 console.log('PASS compact hospital workflow: atomic multiple devices, conditional warranty/contract, calendar-month contract follow-up and task closure, two independent intervals, total device quantities, no mandatory technical model fields, larger full service merging, missing-data blockers, roles/privacy, HTTP/MCP, revision race rollback, reset/FK/freeze');
})().catch(e=>{console.error(e);process.exitCode=1;});
