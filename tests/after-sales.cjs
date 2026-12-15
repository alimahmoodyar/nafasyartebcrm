const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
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


const api=load('app/api/after-sales/route.ts'),fileApi=load('app/api/after-sales/files/route.ts'),printApi=load('app/api/after-sales/print/route.ts'),context=load('lib/mcp/context.ts').mcpActor,service=load('lib/after-sales.ts');
let tail=Promise.resolve();const batch=db.batch.bind(db);db.batch=s=>{const next=tail.then(()=>batch(s));tail=next.catch(()=>{});return next};
const entities=type=>sql.prepare('SELECT * FROM flow_entities WHERE type=?').all(type).map(x=>({...x,data:JSON.parse(x.data)}));
const entity=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return {...r,data:JSON.parse(r.data)}};
const actor=(role,agent='')=>({userId:role+(agent||'User'),email:role+'@test.local',name:role+(agent||''),isAdmin:false,permissions:{read:[],write:[],eventStages:[],serviceDomains:['home'],serviceRoles:[role],serviceAgentId:agent,warehouses:['raw']}});
let representativeSequence=1234500000;
async function op(mode,b={},status=200,user){const key=['caseId','orderId','shipmentId','claimId','tariffId'].find(k=>b[k])||(mode==='agent'&&b.agentId?'agentId':'');const body={id:crypto.randomUUID(),mode,...(mode==='create'?{productId:'product:NF5'}:{}),...(mode==='agent'&&!b.agentId?{nationalId:String(++representativeSequence),mobile:'09123456789',confirmed:true}:{}),domain:'home',...(key?{revision:entity(b[key]).revision}:{}),...b};const go=()=>api.POST(request('/api/after-sales','POST',body)),r=user?await context.run(user,go):await go(),d=await r.json();assert.equal(r.status,status,mode+': '+JSON.stringify(d));return {...d,body};}
async function get(query='',user,status=200){const go=()=>api.GET(request('/api/after-sales?domain=home'+query)),r=user?await context.run(user,go):await go(),d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;}
function seedEntity(id,type,data){const now=new Date().toISOString();sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now);}
let evidencePurpose='before';
async function evidence(cid,user,id=crypto.randomUUID(),contents=new Uint8Array([137,80,78,71,13,10,26,10,1]),status=201){const form=new FormData();form.set('file',new Blob([contents]),'serial.png');const r=await context.run(user,()=>fileApi.POST(new Request(base+'/api/after-sales/files?case='+cid+'&purpose='+evidencePurpose+'&requestId='+id,{method:'POST',headers:{origin:base},body:form})));const d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return {id,d};}
(async()=>{
 identity=owner;await auth.session();const today=load('lib/duties.ts').dayAt(),now=new Date().toISOString();
 for(const role of ['support','intake','technician','coordinator','manager','inventory','logistics','finance']){const a=actor(role);sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,revision,created,updated) VALUES(?,?,?,'خدمات','active',?,?,1,?,?)").run(a.userId,a.email,a.name,a.userId,JSON.stringify(a.permissions),now,now);}
 seedEntity('material:01','material',{code:'01',name:'Compressor',unit:'عدد'});
 const raw='batch:TEST';sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)").run(raw,JSON.stringify({code:'B01',partCode:'01',part:'Compressor',unit:'عدد',status:'تأیید',supplier:'private supplier',quantity:'20'}),now);sql.prepare('INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,?,?)').run(raw+'@raw',raw,'raw',20000);
 const a=(await op('agent',{name:'Agent A',code:'A',province:'فارس',city:'شیراز',phone:'0912',address:'A',active:true})).id,b=(await op('agent',{name:'Agent B',code:'B',province:'بوشهر',city:'بوشهر',phone:'0913',address:'B',active:true})).id,agent=actor('agent',a),other=actor('agent',b);
 const coverage=load('lib/service-coverage.ts');
 assert.throws(()=>coverage.coverageRows([{province:'فارس',allCities:false,cities:''}]),/شهر/);
 assert.throws(()=>coverage.coverageRows([{province:'نامعتبر',allCities:true,cities:''}]),/استان/);
 assert.throws(()=>coverage.coverageRows([{province:'فارس',allCities:true,cities:''},{province:'فارس',allCities:true,cities:''}]),/غیرتکراری/);
 await op('agent',{...entity(a).data,agentId:a,province:'فارس',coverage:[{province:'فارس',allCities:true,cities:''},{province:'بوشهر',allCities:false,cities:'بوشهر، گناوه'}]},200);
 await op('agent',{...entity(b).data,agentId:b,province:'بوشهر',coverage:[{province:'فارس',allCities:true,cities:''}]},200);
 const geoQuery='&suggestAgents=1&province='+encodeURIComponent('فارس')+'&city='+encodeURIComponent('شیراز');
 assert.equal((await get(geoQuery)).suggestions.length,2);
 assert.equal((await get(geoQuery,agent)).suggestions.length,1,'coverage must not reveal other representatives');
 const geoTool=catalog.tools.find(t=>t.name==='suggest_service_agents');assert.equal(geoTool.write,false);
 const viaMcp=await context.run(agent,()=>geoTool.run({domain:'home',province:'فارس',city:'شیراز'},base,{}));assert.equal(viaMcp.suggestions.length,1);assert.equal(viaMcp.suggestions[0].id,a);
 assert.equal((await get('&suggestAgents=1&province='+encodeURIComponent('بوشهر')+'&city='+encodeURIComponent('گناوه'))).suggestions.length,1);
 assert.equal((await get('&suggestAgents=1&province='+encodeURIComponent('بوشهر')+'&city='+encodeURIComponent('دیر'))).suggestions.length,0);
 assert.equal(coverage.suggestedServiceAgents(entities('as_agent'),'hospital','فارس','شیراز').length,0);
 await op('agent',{...entity(a).data,agentId:a,coverage:[]},403,agent);
 // Old API clients omit geography: updates must retain it, not erase it.
 await op('agent',{agentId:a,name:'Agent A',code:'A',phone:'0912',address:'A',active:true});
 assert.equal(entity(a).data.coverage.length,2);
 const commercial=load('app/api/after-sales/commercial/route.ts');
 async function commercialAction(mode,data){const r=await commercial.POST(request('/api/after-sales/commercial','POST',{mode,id:crypto.randomUUID(),domain:'home',confirmed:true,...data})),d=await r.json();assert.equal(r.status,200,JSON.stringify(d));return d;}
 for(const agentId of [a,b]){const proposed=await commercialAction('credit_propose',{agentId,limitRial:'1000000',notes:'Approved test credit'});await commercialAction('credit_decide',{requestId:proposed.id,revision:1,approved:true,notes:'Approved'});}
 const proposedPart=await commercialAction('part_price_propose',{partCode:'01',priceRial:'100',validFrom:today,notes:'Part price'});await commercialAction('part_price_decide',{requestId:proposedPart.id,revision:1,approved:true,notes:'Finance approved'});
 const partsApi=load('app/api/after-sales/parts/route.ts');
 async function partsAction(mode,data,user){const run=()=>partsApi.POST(request('/api/after-sales/parts','POST',{mode,id:crypto.randomUUID(),domain:'home',confirmed:true,...data}));const r=user?await context.run(user,run):await run(),result=await r.json();assert.equal(r.status,200,JSON.stringify(result));return result;}
 sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'product',?,?)").run('product:NF5',JSON.stringify({name:'NF5',model:'NF5'}),now);
 const proposedCatalog=await partsAction('catalog_propose',{productId:'product:NF5',parts:[{partCode:'01'}],catalogRevision:0,notes:'Central catalog'});
 await partsAction('catalog_decide',{requestId:proposedCatalog.id,revision:1,approved:true,notes:'CEO reviewed'});
 for(const agentId of [a,b])await partsAction('eligibility',{agentId,revision:entity(agentId).revision,products:[{productId:'product:NF5'}],notes:'Training verified'});
 const part=entity(proposedPart.id).data.tariffId;
 const agencyApi=load('app/api/after-sales/agencies/route.ts'),contractsApi=load('app/api/after-sales/contracts/route.ts');
 const expert=actor('coordinator'),serviceManager=actor('manager');
 async function agencyRead(q,user,status=200){const r=await context.run(user,()=>agencyApi.GET(request('/api/after-sales/agencies?'+q))),d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;}
 async function agencyWrite(mode,fields,user,status=200){
  const payload={id:crypto.randomUUID(),confirmed:true,mode,...fields};
  const r=await context.run(user,()=>agencyApi.POST(request('/api/after-sales/agencies','POST',payload))),d=await r.json();
  assert.equal(r.status,status,JSON.stringify(d));return {...d,payload};
 }
 const draft=await agencyWrite('save',{mobile:'۰۹۱۲۱۲۳۴۵۶۷'},expert),agencyId=draft.agency.id;
 assert.equal(draft.agency.status,'draft');assert.match(draft.agency.code,/^KH-\d{5,}$/);
 const replay=await agencyWrite('save',draft.payload,expert);assert.equal(replay.repeated,true);assert.equal(replay.agency.id,agencyId);
 assert.equal((await agencyRead('q=09121234567',expert)).agencies[0].id,agencyId);
 await agencyRead('id='+agencyId,agent,403);
 await agencyWrite('submit',{agentId:agencyId,revision:1,mobile:'09121234567'},expert,400);
 const national='0012345678',mobile='09121234567';
 const scopedMembers=id=>sql.prepare("SELECT m.*,p.username,p.password_hash,p.must_change FROM app_members m LEFT JOIN password_accounts p ON p.member_id=m.id WHERE json_extract(m.permissions,'$.serviceAgentId')=?").all(id);
 await agencyWrite('submit',{agentId:agencyId,revision:1,mobile,name:'Unified test service agency'},expert,400);
 const filed=await agencyWrite('submit',{agentId:agencyId,revision:1,mobile,nationalId:'۰۰۱۲۳۴۵۶۷۸',name:'Unified test service agency',contactName:'Test representative'},expert);
 assert.equal(filed.agency.nationalId,national);assert.equal(filed.agency.loginStatus,'missing');assert.equal(scopedMembers(agencyId).length,0);
 assert.equal(filed.agency.status,'pending');assert.equal(filed.agency.code,draft.agency.code);
 await agencyWrite('approve',{agentId:agencyId,revision:2},expert,403);
 await op('agent',{...entity(agencyId).data,agentId:agencyId,active:true},409,serviceManager);
 await op('order',{agentId:agencyId,lines:[{tariffId:part,quantity:'1'}]},403,expert);
 await service.syncServiceTasks();
 const approval=sql.prepare("SELECT * FROM duty_runs WHERE template_id=?").get('home-agency-approval:'+agencyId);
 assert.equal(approval.assignee,serviceManager.userId);assert.equal(JSON.parse(approval.data).sourceId,'service-agency:id/'+agencyId);
 assert.equal((await agencyRead('status=pending',serviceManager)).agencies[0].id,agencyId);
 const returned=await agencyWrite('return',{agentId:agencyId,revision:2,notes:'Confirm current contact'},serviceManager);
 assert.equal(returned.agency.reason,'Confirm current contact');
 await agencyWrite('approve',{agentId:agencyId,revision:2},serviceManager,409);
 const again=await agencyWrite('submit',{agentId:agencyId,revision:3,mobile,name:'Unified test service agency'},expert);
 await service.syncServiceTasks();
 const approved=await agencyWrite('approve',{agentId:agencyId,revision:again.agency.revision},serviceManager);
 assert.equal(approved.agency.status,'active');assert.equal(approved.agency.code,draft.agency.code);assert.equal(approved.agency.loginStatus,'ready');
 const [newMember]=scopedMembers(agencyId),newPermissions=JSON.parse(newMember.permissions);
 assert.equal(newMember.username,national);assert.equal(newMember.must_change,1);assert.equal(newMember.name,'Test representative');
 assert.deepEqual(newPermissions.serviceRoles,['agent']);assert.deepEqual(newPermissions.serviceDomains,['home']);assert.deepEqual(newPermissions.read,[]);assert.equal(newPermissions.serviceAgentId,agencyId);
 const loginApi=load('app/api/auth/login/route.ts'),login=await loginApi.POST(request('/api/auth/login','POST',{username:national,password:mobile}));
 assert.equal(login.status,200,JSON.stringify(await login.json()));
 const firstLogin=await load('lib/password-auth.ts').localPrincipal(newMember.id);assert.equal(firstLogin.mustChangePassword,true);
 await assert.rejects(()=>context.run(firstLogin,()=>auth.requireAccess()),/ابتدا رمز/);
 assert.equal((await agencyWrite('approve',approved.payload,serviceManager)).repeated,true);
 assert.equal(scopedMembers(agencyId).length,1);
 const audit=sql.prepare("SELECT after FROM access_audit WHERE target=? AND action='automatic_representative_account'").get(newMember.id).after;
 assert.ok(!audit.includes(mobile));assert.ok(!JSON.stringify([filed,approved]).includes(newMember.password_hash));
 const directoryEntry=(await agencyRead('q=Unified',expert)).agencies.find(item=>item.id===agencyId);
 assert.ok(directoryEntry);assert.equal(Object.hasOwn(directoryEntry,'nationalId'),false);
 assert.match(sql.prepare("SELECT payload FROM inventory_operations WHERE id=?").get(filed.payload.id).payload,/^sha256:/);
 assert.equal(sql.prepare("SELECT state FROM duty_runs WHERE id=?").get(approval.id).state,'completed');
 assert.equal((await agencyRead('status=pending',serviceManager)).agencies.length,0);
 const edit={agentId:agencyId,revision:approved.agency.revision,name:'Unified test service agency',mobile,address:'Updated address'};
 await agencyWrite('save',{...edit,nationalId:'1234567890'},expert,409);
 await agencyWrite('save',{...edit,partyType:'company',partyNumber:'12345678901'},expert,409);
 const edited=await agencyWrite('save',edit,expert);
 assert.equal(edited.agency.address,edit.address);
 const salesApi=load('app/api/sales/route.ts');
 for(const kind of ['representative','reseller','branch','end_customer','referrer']){
  const denied=await context.run(expert,()=>salesApi.POST(request('/api/sales','POST',{id:crypto.randomUUID(),mode:'agent',confirmed:true,agentId:'example',kind})));
  assert.equal(denied.status,403,'Service coordinator cannot edit sales buyer '+kind);
 }
 const training=await agencyWrite('training',{agentId:agencyId,revision:edited.agency.revision,title:'Product training',productId:'product:NF5',day:today,status:'completed'},expert);
 const evaluation=await agencyWrite('evaluation',{agentId:agencyId,revision:training.agency.revision,productId:'product:NF5',day:today,status:'passed'},expert);
 assert.equal(evaluation.agency.training[0].title,'Product training');assert.equal(evaluation.agency.evaluations[0].status,'passed');
 await partsAction('eligibility',{agentId:agencyId,revision:entity(agencyId).revision,products:[{productId:'product:NF5'}],notes:'Training verified'},expert);
 await op('order',{agentId:agencyId,lines:[{tariffId:part,quantity:'1'}]},409,expert);
 const proposal=await commercialAction('credit_propose',{agentId:agencyId,limitRial:'1000',notes:'Test credit'});
 await commercialAction('credit_decide',{requestId:proposal.id,revision:1,approved:true,notes:'Test approved credit'});
 const ws=await context.run(expert,()=>partsApi.GET(request('/api/after-sales/parts?agent='+agencyId)));
 const agencyPart=(await ws.json()).items[0];assert.equal(agencyPart.tariffId,part);
 const staffOrder=await op('order',{agentId:agencyId,lines:[{tariffId:part,quantity:'2',expectedTariffRevision:agencyPart.tariffRevision}]},200,expert);
 assert.equal(entity(staffOrder.id).data.agentId,agencyId);assert.equal((await service.ledger(agencyId))[0].debit,'200');
 const isolated=await get('&scopeAgent='+agencyId+'&agent='+agencyId,expert);
 assert.deepEqual(isolated.agents.map(g=>g.id),[agencyId]);assert.deepEqual(isolated.orders.map(o=>o.id),[staffOrder.id]);
 await get('&scopeAgent='+agencyId,agent,403);
 // The agency can use the same commercial order path with its own scoped account.
 await op('order',{lines:[{tariffId:part,quantity:'1'}]},200,actor('agent',agencyId));
 const quick=(await agencyRead('desk=quick&q=representative',expert)).agencies;
 assert.ok(quick.some(a=>a.id===agencyId));
 assert.ok(quick.every(a=>a.nationalId===undefined&&a.mobile===undefined));
 const overview=await agencyRead('id='+agencyId+'&desk=overview',expert);
 assert.equal(overview.orders,2);assert.equal(overview.debt,'300');
 assert.equal(overview.repairs,0);assert.equal(overview.cartons,0);
 assert.ok(overview.recent.length>0&&overview.recent.length<=4);
 assert.ok(overview.recent.every(row=>entity(row.id).data.agentId===agencyId));
 assert.ok((await agencyRead('summary=1',expert)).orders.some(o=>o.agentId===agencyId));
 await agencyRead('id='+agencyId+'&desk=overview',agent,403);
 await agencyWrite('followup',{agentId:agencyId,revision:entity(agencyId).revision,notes:'fixture'},agent,403);
 const follow=await agencyWrite('followup',{agentId:agencyId,revision:entity(agencyId).revision,notes:'fixture',day:today},expert);
 assert.equal(follow.agency.followups[0].day,today);
 assert.equal(entity(agencyId).data.agencyFollowups,undefined);
 assert.equal((await agencyWrite('followup',follow.payload,expert)).agency.followups.length,1);
 await agencyWrite('followup',{agentId:agencyId,revision:follow.payload.revision,notes:'stale'},expert,409);
 const contractId=crypto.randomUUID(),metadata={id:contractId,domain:'home',mode:'register',confirmed:true,agentId:agencyId,agentRevision:entity(agencyId).revision,number:'KH-TEST-CONTRACT',startsOn:today,endsOn:load('lib/duties.ts').addDay(today,30),notes:'Signed test term'};
 const form=new FormData();form.set('metadata',JSON.stringify(metadata));form.set('file',new Blob(['%PDF-1.4 test']),'contract.pdf');
 const contract=await context.run(expert,()=>contractsApi.POST(new Request(base+'/api/after-sales/contracts',{method:'POST',headers:{origin:base},body:form})));
 assert.equal(contract.status,200,JSON.stringify(await contract.json()));
 const scopedContract=await context.run(expert,()=>contractsApi.GET(request('/api/after-sales/contracts?agency='+agencyId))),terms=await scopedContract.json();
 assert.equal(terms.agents.length,1);assert.equal(terms.contracts[0].data.attachment.filename,'contract.pdf');assert.equal(terms.contracts[0].data.attachment.objectKey,undefined);
 const file=await context.run(expert,()=>contractsApi.GET(request('/api/after-sales/contracts?file='+contractId)));
 assert.equal(file.status,200);assert.equal(await file.text(),'%PDF-1.4 test');
 const hiddenFile=await context.run(agent,()=>contractsApi.GET(request('/api/after-sales/contracts?file='+contractId)));assert.equal(hiddenFile.status,404);
 const legacy='legacy-agency-no-account',legacyContract='legacy-contract-id',legacyOrder='legacy-order-id';
 seedEntity(legacy,'as_agent',{domain:'home',agentId:legacy,name:'Legacy home agency',active:true,code:'LEGACY-77',phone:'02111111111',city:'کرج',province:'البرز',currentServiceContractId:legacyContract,allowedServiceProducts:['product:NF5'],creditLimitRial:'2000'});
 seedEntity(legacyContract,'as_service_contract',{domain:'home',agentId:legacy,number:'TERM-OLD',state:'active',startsOn:today,endsOn:load('lib/duties.ts').addDay(today,60)});
 seedEntity(legacyOrder,'as_order',{domain:'home',agentId:legacy,state:'received',lines:[]});
 const legacyRead=await agencyRead('id='+legacy,expert);
 assert.ok(legacyRead.agency.canEnroll);assert.equal(legacyRead.agency.active,true);
 const legacySubmitted=await agencyWrite('submit',{agentId:legacy,revision:1,name:'Legacy agency updated',contactName:'Legacy person',mobile:'00989121234569',nationalId:'0012345679'},expert);
 assert.equal(legacySubmitted.agency.status,'pending');assert.equal(legacySubmitted.agency.active,true);assert.equal(scopedMembers(legacy).length,0);
 const manual=load('app/api/after-sales/agent-accounts/route.ts');
 const manualDuringReview=await context.run(serviceManager,()=>manual.POST(request('/api/after-sales/agent-accounts','POST',{id:crypto.randomUUID(),confirmed:true,domain:'home',agentId:legacy,revision:legacySubmitted.agency.revision,name:'Manual',username:'bypass',password:'fixture-pass-20'})));
 assert.equal(manualDuringReview.status,409);
 await service.syncServiceTasks();assert.equal(sql.prepare("SELECT state FROM duty_runs WHERE template_id=?").get('home-agency-approval:'+legacy).state,'open');
 const legacyApproved=await agencyWrite('approve',{agentId:legacy,revision:legacySubmitted.agency.revision},serviceManager);
 assert.equal(legacyApproved.agency.id,legacy);assert.equal(legacyApproved.agency.code,'LEGACY-77');assert.equal(legacyApproved.agency.loginStatus,'ready');
 assert.equal(entity(legacy).data.currentServiceContractId,legacyContract);assert.equal(entity(legacyOrder).data.agentId,legacy);
 const [legacyMember]=scopedMembers(legacy);assert.equal(legacyMember.username,'0012345679');
 assert.equal(await load('lib/password-auth.ts').verifyPassword('09121234569',legacyMember.password_hash),true);
 const existing=await agencyRead('id='+a,expert),[priorAccount]=scopedMembers(a);
 assert.equal(existing.agency.canEnroll,false);
 await agencyWrite('submit',{agentId:a,revision:existing.agency.revision,name:'Existing',mobile:'09123456789'},expert,409);
 assert.equal(scopedMembers(a)[0].password_hash,priorAccount.password_hash);
 const collision=await agencyWrite('submit',{name:'Duplicate code',mobile:'09121234570',nationalId:national},expert);
 await agencyWrite('approve',{agentId:collision.agency.id,revision:collision.agency.revision},serviceManager,409);
 assert.equal(scopedMembers(collision.agency.id).length,0);assert.equal(entity(collision.agency.id).data.active,false);
 assert.equal((await agencyRead('id='+collision.agency.id,expert)).agency.status,'pending');
 const managerDraft=await agencyWrite('submit',{name:'Manager-created agency',mobile:'09121234568',nationalId:'0012345680'},serviceManager);
 assert.equal(managerDraft.agency.status,'active');assert.equal(managerDraft.agency.loginStatus,'ready');assert.notEqual(managerDraft.agency.code,draft.agency.code);
 console.log('PASS home-service logins: manager creates scoped credentials atomically, login requires a password change, legacy facts preserved, repeat and identity collisions safe.');
 console.log('PASS unified home-service agency: mobile-only draft, approvals and return, stable codes, scoped training, contract file, expert and agent orders, ledger.');
 await commercialAction('work_define',{name:'Replacement',minutes:'10',active:true,notes:'Time study'});await commercialAction('labor_publish',{ratePerMinuteRial:'5',customerMultiplier:'1',policyRevision:0,notes:'CEO approved'});const labor=entities('as_tariff').find(t=>t.data.kind==='labor').id;
 await op('order',{agentId:b,lines:[{tariffId:part,quantity:'1'}]},403,agent);
 const order=(await op('order',{agentId:a,lines:[{tariffId:part,quantity:'3'}],notes:'stock'},200,agent)).id;assert.equal((await service.ledger(a))[0].debit,'300');assert.equal(entity(order).data.due,null);assert.equal(entity(order).data.deadlineBasis,'warehouse_exit');
 await op('approve_order',{orderId:order,approved:true,notes:'ok'},403,agent);await op('approve_order',{orderId:order,approved:true,notes:'ok'},200,actor('coordinator'));
 const line=entity(order).data.lines[0].id;const prepared=await op('prepare',{orderId:order,allocations:[{lineId:line,batchId:raw,quantity:'2',location:''}],notes:'partial'},200,actor('inventory'));const shipment=prepared.body.id;
 assert.equal(entities('as_shipment').length,1);await op('receive',{shipmentId:shipment,confirmedReceived:true,notes:'not shipped'},400,agent);
 await op('ship',{shipmentId:shipment,day:today,carrier:'Carrier',tracking:'REF',eta:today,notes:'sent'},200,actor('logistics'));
 await op('receive',{shipmentId:shipment,confirmedReceived:true,notes:'received'},404,other);await op('receive',{shipmentId:shipment,confirmedReceived:true,notes:'received'},200,agent);
 assert.equal(entity(order).data.state,'approved');const lot=sql.prepare('SELECT * FROM service_lots WHERE owner=?').get(a);assert.equal(lot.quantity,2000);
 const own=await get('',agent);assert.equal(own.agents.length,1);assert.equal(own.lots[0].batch.supplier,undefined);assert.equal(own.raw.length,0);await get('&agent='+b,agent,403);assert.equal((await get('',other)).orders.length,0);
 await op('activation_import',{source:'legacy',rows:[{serial:'S1',day:today,months:12}]});assert.equal(sql.prepare('SELECT COUNT(*) n FROM service_activations').get().n,1);
 const prev=await op('activation_preview',{source:'legacy',rows:[{serial:'S1',day:'2025-01-01',months:12}]});assert.equal(prev.preview[0].status,'conflict');await op('activation_import',{source:'legacy',rows:[{serial:'S1',day:'2025-01-01',months:12}]},400);
 const cid=(await op('create',{serial:'S1',customer:'Customer',phone:'09123456789',day:today,model:'NF5',complaint:'stopped'},200,agent)).id;
 await get('&case='+cid,other,404);
 await op('intake',{caseId:cid,day:today,deliverer:'Courier',accessories:'Cable',appearance:'Good'},400,agent);
 await op('intake',{caseId:cid,day:today,deliverer:'Courier',delivererPhone:'bad',accessories:'Cable',appearance:'Good'},400,agent);
 assert.equal(entity(cid).data.state,'contact');
await op('intake',{caseId:cid,day:today,hours:'100',deliverer:'Customer',delivererPhone:'۰۹۱۲۳۴۵۶۷۸۹',accessories:'Cable',appearance:'Good'},200,agent);
 assert.equal(entity(cid).data.intake.delivererPhone,'09123456789');assert.equal(entity(cid).data.intake.delivererNationalId,'');assert.equal(entity(cid).data.phone,'09123456789');
 const intakeFields=load('lib/after-sales-contract.ts').serviceForms.intake;assert.equal(intakeFields.find(f=>f.key==='delivererNationalId').optional,true);assert.ok(!intakeFields.find(f=>f.key==='delivererPhone').optional);
 const contact=load('lib/service-intake-contact.ts').intakeContact;assert.equal(contact({delivererPhone:'+۹۸ ۹۱۲ ۳۴۵ ۶۷۸۹',delivererNationalId:'۰۰۱۲۳۴۵۶۷۸'}).delivererNationalId,'0012345678');assert.throws(()=>contact({delivererPhone:'09123456789',delivererNationalId:'123'}));
 const receipt=await context.run(agent,()=>printApi.GET(request('/api/after-sales/print?case='+cid+'&kind=receipt')));assert.equal(receipt.status,200);const receiptText=await receipt.text();assert.ok(receiptText.includes('شماره تماس تحویل‌دهنده'));assert.ok(receiptText.includes('09123456789'));
 const diagnosisFields=load('lib/after-sales-contract.ts').serviceForms.diagnose.find(f=>f.key==='lines');
 assert.ok(!JSON.stringify(diagnosisFields).includes('oldBatchId'));assert.ok(!JSON.stringify(diagnosisFields).includes('unknownReason'));
 const installed=[{partCode:'01',batchId:'old-a',quantity:2000,warrantyStart:today,warrantyEnd:service.monthsAfter(today,6)},{partCode:'02',batchId:'wrong-part',quantity:5000}];
 assert.equal(service.automaticRemovedPart(installed,'01',1000,today).oldBatchId,'old-a');
 assert.equal(service.automaticRemovedPart(installed,'02',1000,today).partWarranty,false);
 assert.equal(service.automaticRemovedPart(installed,'03',1000,today).traceStatus,'missing');
 assert.equal(service.automaticRemovedPart([...installed,{partCode:'01',batchId:'old-b',quantity:1000}],'01',1000,today).traceStatus,'ambiguous');
 assert.equal(service.automaticRemovedPart(installed,'01',1000,today,{'old-a':2000}).oldBatchId,'');
 assert.equal(service.automaticRemovedPart(installed,'01',1000,service.monthsAfter(today,6)).partWarranty,false);
 const quote={caseId:cid,lines:[{partCode:'01',quantity:'1',customerUnitRial:'0',coverage:'warranty',fault:'does not start',cause:'unknown',coverageReason:'no visible misuse'}],laborLines:[{tariffId:labor,covered:true,customerRial:'0'}],notes:'diagnosis'};
 await op('diagnose',quote,200,agent);await op('repair',{caseId:cid,notes:'skip authorization'},400,agent);await op('authorize',{caseId:cid,approved:true,notes:'review'},400,actor('coordinator'));
 await evidence(cid,other,crypto.randomUUID(),undefined,404);await evidence(cid,agent,crypto.randomUUID(),new Uint8Array([1,2]),400);const ev=await evidence(cid,agent);await evidence(cid,agent,ev.id,undefined,200);
 const foreignDownload=await context.run(other,()=>fileApi.GET(request('/api/after-sales/files?case='+cid+'&id='+ev.id)));assert.equal(foreignDownload.status,404);
 await op('authorize',{caseId:cid,approved:true,notes:'serial and fault reviewed'},200,actor('coordinator'));await evidence(cid,agent,crypto.randomUUID(),undefined,400);
 const repairLine=entity(cid).data.lines[0].id;
 await op('reserve',{caseId:cid,allocations:[{lineId:repairLine,lotId:lot.id,quantity:'3'}]},409,agent);
 await op('reserve',{caseId:cid,allocations:[{lineId:repairLine,lotId:lot.id,quantity:'1'}]},200,agent);
 const repair=await op('repair',{caseId:cid,notes:'replaced'},200,agent);await op('repair',repair.body,200,agent);assert.equal(sql.prepare('SELECT quantity FROM service_lots WHERE id=?').get(lot.id).quantity,1000);assert.equal(entities('as_claim').length,1);
 await op('deliver',{caseId:cid,day:today,person:'Customer',reference:'signed'},400,agent);
 await op('test',{caseId:cid,tests:[{name:'purity',value:'80',min:'90',max:'96',passed:true}],notes:'incorrect'},400,agent);
 await op('test',{caseId:cid,tests:[{name:'purity',value:'93',min:'90',max:'96',unit:'%',passed:true}],notes:'pass'},200,agent);
 await op('deliver',{caseId:cid,day:today,person:'Customer',reference:'signed'},200,agent);assert.equal(entity(cid).data.partWarrantyEnd,service.monthsAfter(today,6));assert.equal(entity(cid).data.repairs[0].batchId,raw);assert.equal((await service.lineage('S1'))[0].partCode,'01');
 await op('labor',{caseId:cid,notes:'not confirmed'},400,actor('coordinator'));await op('confirm',{caseId:cid,result:'confirmed',person:'Customer',rating:5,paidRial:'0',notes:'works'},403,agent);
 await op('confirm',{caseId:cid,result:'confirmed',person:'Customer',rating:5,paidRial:'0',notes:'works'},200,actor('support'));
 await op('labor',{caseId:cid,notes:'not without returns'},400,actor('coordinator'));assert.ok(!(await service.ledger(a)).some(r=>r.kind==='labor_credit'));
 await op('report_submit',{caseId:cid,confirmed:true,notes:'Complete report'},400,agent);
 evidencePurpose='after';await evidence(cid,agent);evidencePurpose='before';await op('report_submit',{caseId:cid,confirmed:true,notes:'Complete report'},200,agent);
 const trackedServicePath='$.visits."service-'+cid+'".status';
 assert.deepEqual(sql.prepare("SELECT json_extract(data,?) AS status FROM flow_entities WHERE type='daily_system_work' AND json_extract(data,?) IS NOT NULL")
  .all(trackedServicePath,trackedServicePath).map(row=>row.status),['completed'],'Only the accepted service report counts');
 assert.equal(entity(cid).data.returnDispatchDays,7);assert.equal(entities('as_claim')[0].data.state,'awaiting_return');
 const collection=load('lib/service-collection.ts'),addDay=load('lib/duties.ts').addDay;
 assert.equal((await collection.serviceCollection(a,today)).heldWarrantyRial,'100');
 assert.equal((await collection.serviceCollection(a,addDay(today,8))).heldWarrantyRial,'0');
 const send=await op('return_send',{claimId:entities('as_claim')[0].id,day:today,tracking:'RETURN-1',notes:'Dispatched'},200,agent);
 assert.equal((await collection.serviceCollection(a,service.monthsAfter(today,1))).heldWarrantyRial,'100');
 assert.equal((await collection.serviceCollection(a,service.monthsAfter(today,1))).collectibleRial,'100');
 await op('return_send',send.body,200,agent);
 await op('labor',{caseId:cid,notes:'repeat'},400,actor('coordinator'));
 // Receive/pay in full before faulty part is credited: the later credit remains available.
 const payment=await op('payment',{agentId:a,direction:'received',amountRial:'300',day:today,reference:'bank ref',notes:'received'},200,actor('finance'));let led=await service.ledger(a);const inv=led.find(r=>r.kind==='invoice'),pay=led.find(r=>r.source_id===payment.body.id);
 await op('offset',{agentId:a,debitId:inv.id,creditId:pay.id,amountRial:'300',notes:'allocated'},200,actor('finance'));
 const claim=entities('as_claim')[0].id;await op('return_receive',{claimId:claim,day:today,location:'RETURN-A',notes:'received'},200,actor('inventory'));const reviewed=await op('return_review',{claimId:claim,approved:true,notes:'matches evidence'},200,actor('coordinator'));await op('return_review',reviewed.body,200,actor('coordinator'));assert.equal((await service.ledger(a)).filter(r=>r.kind==='labor_credit').length,1);assert.equal((await service.ledger(a)).filter(r=>r.kind==='return_credit').length,1);assert.equal((await service.ledger(a)).find(r=>r.kind==='labor_credit').credit,'50');assert.equal(entity(claim).data.state,'credited');
 led=await service.ledger(a);assert.equal(led.find(r=>r.kind==='return_credit').remaining,'100');assert.equal(led.find(r=>r.kind==='invoice').remaining,'0');await op('credit',{claimId:claim,notes:'again'},400,actor('finance'));await op('labor',{caseId:cid,notes:'again'},400,actor('coordinator'));
 // Prior replacement warranty is traceable and date based, not inferred from main warranty.
 const next=(await op('create',{serial:'S1',customer:'Customer',phone:'0912',day:today,complaint:'again'},200,agent)).id;await op('intake',{caseId:next,day:today,hours:'101',deliverer:'Customer',delivererPhone:'۰۹۱۲۳۴۵۶۷۸۹',accessories:'Cable',appearance:'Good'},200,agent);
 await op('diagnose',{...quote,caseId:next,lines:[{...quote.lines[0],coverage:'part_warranty',oldBatchId:'forged-client-batch',unknownReason:'ignored'}]},200,agent);
 // Paid repair requires consent even after company authorization.
 const paid=(await op('create',{serial:'PAID',customer:'Paid Customer',phone:'0914',day:today,complaint:'fault'},200,agent)).id;await op('intake',{caseId:paid,day:today,hours:'0',deliverer:'Customer',delivererPhone:'۰۹۱۲۳۴۵۶۷۸۹',accessories:'none',appearance:'normal'},200,agent);
 assert.equal(entity(next).data.lines[0].oldBatchId,raw,'old batch is derived, never trusted from caller');assert.equal(entity(next).data.lines[0].traceStatus,'automatic');
 const paidQuote={...quote,caseId:paid,lines:[{...quote.lines[0],coverage:'paid',customerUnitRial:'100'}],laborLines:[]};await op('diagnose',paidQuote,200,agent);await op('authorize',{caseId:paid,approved:true,notes:'review'},200,actor('coordinator'));assert.equal(entity(paid).data.state,'diagnosed');await op('reserve',{caseId:paid,allocations:[]},400,agent);
 await op('consent',{caseId:paid,approved:true,person:'Customer',method:'phone',notes:'approved 100 IRR'},200,agent);assert.equal(entity(paid).data.state,'approved');
 await op('diagnose',paidQuote,200,agent);assert.equal(entity(paid).data.consent,null);assert.equal(entity(paid).data.estimates.length,1);
 // Two different approved cases cannot reserve the last unit concurrently.
 await op('authorize',{caseId:paid,approved:true,notes:'paid review'},200,actor('coordinator'));await op('consent',{caseId:paid,approved:true,person:'Customer',method:'phone',notes:'approved'},200,agent);
 await evidence(next,agent);await op('authorize',{caseId:next,approved:true,notes:'part warranty checked'},200,actor('coordinator'));
 const makeReserve=id=>({mode:'reserve',domain:'home',id:crypto.randomUUID(),caseId:id,revision:entity(id).revision,allocations:[{lineId:entity(id).data.lines[0].id,lotId:lot.id,quantity:'1'}]});
 const race=await Promise.all([paid,next].map(id=>context.run(agent,()=>api.POST(request('/api/after-sales','POST',makeReserve(id))))));assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);assert.equal(sql.prepare('SELECT SUM(quantity) n FROM service_reservations WHERE lot_id=?').get(lot.id).n,1000);
 // Hospital account cannot inspect household workspace.
 const hospital={...actor('technician'),permissions:{...actor('technician').permissions,serviceDomains:['hospital']}};await get('',hospital,403);
 const nativeId='device:NATIVE';sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)").run(nativeId,JSON.stringify({code:'NATIVE',model:'NF5',warrantyMonths:'12'}),now);sql.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').run(crypto.randomUUID(),'fixture','warranty:'+nativeId,'issue_warranty_code','{}',now);
 const native=await op('activation_preview',{source:'legacy',rows:[{serial:'NATIVE',day:'2025-01-01',months:12}]});assert.equal(native.preview[0].status,'conflict');
 // A partly-paid request rejected before shipping cannot over-allocate the invoice.
 const cancelOrder=(await op('order',{agentId:a,lines:[{tariffId:part,quantity:'2'}],notes:'pending'})).id;
 const cancelPayment=await op('payment',{agentId:a,direction:'received',amountRial:'75',day:today,reference:'payment',notes:'partial'});
 let cancelLedger=await service.ledger(a),cancelInvoice=cancelLedger.find(r=>r.source_id===cancelOrder),cancelPay=cancelLedger.find(r=>r.source_id===cancelPayment.body.id);await op('offset',{agentId:a,debitId:cancelInvoice.id,creditId:cancelPay.id,amountRial:'75',notes:'partial payment'});
 await op('approve_order',{orderId:cancelOrder,approved:false,notes:'rejected'});cancelLedger=await service.ledger(a);assert.equal(cancelLedger.find(r=>r.id===cancelInvoice.id).remaining,'0');assert.equal(cancelLedger.find(r=>r.kind==='order_cancel').remaining,'75');
 // Paying out an available credit cannot also reuse it to clear an invoice.
 const payoutOrder=(await op('order',{agentId:b,lines:[{tariffId:part,quantity:'1'}]},200,actor('coordinator'))).id;
 await op('approve_order',{orderId:payoutOrder,approved:true,notes:'Approved'},200,actor('coordinator'));
 const packed=await op('prepare',{orderId:payoutOrder,allocations:[{lineId:entity(payoutOrder).data.lines[0].id,batchId:raw,quantity:'1'}],notes:'Packed'},200,actor('inventory'));
 await op('ship',{shipmentId:packed.body.id,day:today,carrier:'Carrier',tracking:'OUT-2',eta:today,notes:'Exit'},200,actor('logistics'));
 await op('payment',{agentId:b,direction:'received',amountRial:'100',day:today,reference:'IN',notes:'Received'},200,actor('finance'));
 await op('payment',{agentId:b,direction:'paid',amountRial:'100',day:today,reference:'OUT',notes:'Paid back'},200,actor('finance'));
 assert.equal((await collection.serviceCollection(b,service.monthsAfter(today,1))).collectibleRial,'100');
 const repReport=await get('&report=1&from='+today+'&to='+today,agent);assert.equal(repReport.cases,3);assert.equal(repReport.people.length,1);assert.equal(repReport.agents.length,1);
 // A workflow task cannot be marked completed instead of doing the business action.
 const task=sql.prepare("SELECT * FROM duty_runs WHERE template_id LIKE 'after-sales:%' AND state='open' LIMIT 1").get();const tr=await load('app/api/tasks/route.ts').POST(request('/api/tasks','POST',{id:crypto.randomUUID(),mode:'cancel',taskId:task.id,revision:task.revision,note:'bypass'}));assert.equal(tr.status,400);
 const outsider={...actor('none'),permissions:{read:[],write:[],eventStages:[]}};await get('',outsider,403);
 // Exact calendar month clamping and scoped printed documents.
 const print=await context.run(agent,()=>printApi.GET(request('/api/after-sales/print?case='+cid+'&kind=warranty')));assert.equal(print.status,200);assert.match(await print.text(),/S1/);
 const solar=load('lib/device-analytics.ts');assert.equal(solar.solarParts(service.monthsAfter(solar.solarToIso(1405,6,31),6)).day,29);
 token=(await mint('read')).token;assert.ok(!(await call('get_after_sales',{domain:'home',case:cid})).error);const args={id:crypto.randomUUID(),domain:'home',mode:'followup',revision:entity(paid).revision,data:{caseId:paid,nextDue:today,notes:'MCP'},confirmed:true};assert.ok((await call('after_sales_apply',args)).error);
 token=(await mint('read_write')).token;assert.ok((await call('after_sales_apply',{...args,confirmed:false})).error);assert.ok(!(await call('after_sales_apply',args)).error);
 assert.ok(sql.prepare("SELECT 1 FROM duty_runs WHERE template_id LIKE 'after-sales:%'").get());
 console.log('After-sales passed: isolated agents/domains, partial supply, invoice deadline, proof gate, consent invalidation, inventory/repair idempotency, QA/delivery, six-month part warranty, labor gated by physical return and complete evidence, payment allocation, credit after payment, scoped files/print and MCP confirmation.');
})().catch(e=>{console.error(e);process.exit(1)});
