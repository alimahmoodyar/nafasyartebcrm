const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite'),root=path.resolve(__dirname,'..'),sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
for(const file of fs.readdirSync(path.join(root,'drizzle')).filter(file=>file.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',file),'utf8'));
let beforeBatch=null,tail=Promise.resolve();
const db={prepare(query){let args=[];return {bind(...values){args=values;return this;},async first(){return sql.prepare(query).get(...args)||null;},async all(){return {results:sql.prepare(query).all(...args)};},async run(){return {meta:{changes:sql.prepare(query).run(...args).changes}};}};},batch(statements){const run=async()=>{if(beforeBatch){const callback=beforeBatch;beforeBatch=null;await callback();}sql.exec('BEGIN');try{const results=[];for(const statement of statements)results.push(await statement.run());sql.exec('COMMIT');return results;}catch(error){sql.exec('ROLLBACK');throw error;}};const next=tail.then(run);tail=next.catch(()=>{});return next;}};
const cookieValues={};
const env={DB:db,TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64')},cache={};
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;
 const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='next/headers')return {cookies:async()=>({get:key=>cookieValues[key]?{value:cookieValues[key]}:undefined})};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>null};if(n.startsWith('@/')||n.startsWith('.')){const next=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(next+(path.extname(next)?'':'.ts'));}return require(n);},structuredClone,Response,Request,Headers,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,FormData,Blob,File,btoa,atob,setTimeout,clearTimeout,console:{...console,error(){}}},{filename:file});return exports;
}
const permissions=load('lib/permissions.ts'),ctx=load('lib/mcp/context.ts').mcpActor,roles=load('app/api/users/roles/route.ts'),users=load('app/api/users/route.ts'),tools=load('lib/mcp/tools.ts');
const now=new Date().toISOString(),base='https://test.local',empty={read:[],write:[],eventStages:[]};
function actor(id,grants={},admin=false){const p=permissions.validatePermissions({...empty,...grants}),u={userId:'local:'+id,name:id,email:id+'@example.com',isAdmin:admin,permissions:p};sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,revision,created,updated) VALUES(?,?,?,'Office','active',?,?,1,?,?)").run(id,u.email,id,u.userId,JSON.stringify(p),now,now);return u;}
const admin=actor('admin',{},true),hr=actor('hr',{personnelRoles:['hr']}),target=actor('worker',{assetRoles:['custodian']}),other=actor('other');
sql.prepare("INSERT INTO app_identity(id,subject) VALUES('local_admin','admin')").run();
const seed=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now);
const fixture=require('./personnel-test-fixture.cjs'),person=fixture(sql,'Approved worker',now),personData=JSON.parse(sql.prepare('SELECT data FROM flow_entities WHERE id=?').get(person).data);personData.memberId='worker';sql.prepare('UPDATE flow_entities SET data=? WHERE id=?').run(JSON.stringify(personData),person);
seed('central','material_warehouse',{name:'Central',warehouseType:'storage',active:true});seed('line','material_warehouse',{name:'Line',warehouseType:'production_line',active:true});seed('off','material_warehouse',{name:'Off',warehouseType:'storage',active:false});
seed('prior-message','inbox_message',{from:'worker',to:'other',body:'Original'});seed('prior-contract','hr_contract',{memberId:'worker',baseSalary:'123456789',state:'active',history:[{name:'Original'}]});
sql.prepare('INSERT INTO password_accounts(member_id,username,password_hash,version) VALUES(?,?,?,3)').run('worker','unchanged-login','unchanged-hash');
const request=(method,path,body,headers={})=>new Request(base+path,{method,headers:{origin:base,'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});
const post=(u,b,headers={})=>ctx.run(u,()=>roles.POST(request('POST','/api/users/roles',b,headers)));
const get=(u,id='worker')=>ctx.run(u,()=>roles.GET(request('GET','/api/users/roles?'+(id?'memberId='+id:'tab=all'))));
const selected=async()=>{const r=await get(admin);assert.equal(r.status,200,await r.clone().text());return (await r.json()).selected};
const draft=async(bindings,legacyMode='keep')=>{const p=await selected();return {mode:'preview',memberId:'worker',revision:p.memberRevision,assignmentRevision:p.assignmentRevision,bindings,legacyMode,reason:'Approved new responsibility'}};
const preview=async b=>{const r=await post(admin,b);assert.equal(r.status,200,await r.clone().text());return r.json()};
const save=async(b,p,extra={})=>{const body={...b,mode:'save',confirmed:true,previewToken:p.previewToken,requestId:crypto.randomUUID(),...extra},r=await post(admin,body);return {r,body}};
const stored=()=>JSON.parse(sql.prepare("SELECT permissions FROM app_members WHERE id='worker'").get().permissions);
const record=()=>JSON.parse(sql.prepare("SELECT data FROM flow_entities WHERE id='member-role-assignment:worker'").get().data);
(async()=>{
 const original=sql.prepare("SELECT id,type,data FROM flow_entities WHERE id IN ('prior-message','prior-contract') ORDER BY id").all(),credential=sql.prepare("SELECT * FROM password_accounts WHERE member_id='worker'").get();
 for(const u of [hr,target,other])assert.equal((await get(u)).status,403);
 let b=await draft([{profileId:'central-store',warehouseIds:['central']},{profileId:'custodian'}]);
 assert.equal((await post(admin,b,{origin:'https://evil.example'})).status,403);assert.equal((await post(admin,b,{'x-assistant-account':'wrong'})).status,409);
 for(const bindings of [[{profileId:'central-store'}],[{profileId:'central-store',warehouseIds:['off']}],[{profileId:'central-store',warehouseIds:['line']}],[{profileId:'repair-worker'}],[{profileId:'custodian'},{profileId:'custodian'}]])assert.equal((await post(admin,{...b,bindings})).status,400);
 let p=await preview(b);assert.equal(p.removed.length,0);assert.ok(p.after.assetRoles.includes('custodian'));assert.deepEqual(p.after.warehouseResponsibilities,[{warehouseId:'central',role:'inventory'}]);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM flow_entities WHERE type='member_role_assignment'").get().n,0,'preview writes nothing');
 assert.equal((await save(b,p,{confirmed:false})).r.status,400);let saved=await save(b,p);assert.equal(saved.r.status,200,await saved.r.clone().text());assert.equal(record().history.length,1);assert.equal(record().history[0].actor,'local:admin');
 assert.equal((await post(admin,saved.body)).status,200,'idempotent retry');assert.equal((await post(admin,{...saved.body,reason:'different'})).status,409);
 assert.equal((await post(admin,{...b,mode:'save',confirmed:true,previewToken:p.previewToken,requestId:crypto.randomUUID()})).status,409);
 // Removing a profile recomputes derived grants; retained pre-existing custody survives.
 b=await draft([{profileId:'custodian'}]);p=await preview(b);assert.ok(p.removed.some(x=>x.startsWith('warehouse:')));assert.equal((await save(b,p)).r.status,400);
 sql.prepare("INSERT INTO duty_runs(id,template_id,period,assignee,due,state,data,created,updated) VALUES('open-work','template','now','worker','2099-01-01','open',?, ?,?)").run(JSON.stringify({sourceSection:'flow',title:'Existing receipt'}),now,now);
 p=await preview(b);assert.equal(p.blocked,true);assert.equal((await save(b,p,{reviewedRemovals:true})).r.status,409);sql.prepare("UPDATE duty_runs SET state='completed',revision=revision+1 WHERE id='open-work'").run();
 p=await preview(b);saved=await save(b,p,{reviewedRemovals:true});assert.equal(saved.r.status,200,await saved.r.clone().text());assert.ok(stored().assetRoles.includes('custodian'));assert.deepEqual(stored().warehouseResponsibilities||[],[]);
 // Explicit replacement removes only after review, preserving original audit and all source history.
 b=await draft([],'replace');p=await preview(b);assert.ok(p.removed.includes('assetRoles:custodian'));assert.equal((await save(b,p,{reviewedRemovals:false})).r.status,400);
 const historyLength=record().history.length;sql.exec("CREATE TRIGGER role_failure BEFORE UPDATE ON app_members WHEN OLD.id='worker' BEGIN SELECT RAISE(ABORT,'SQLITE role failure'); END");saved=await save(b,p,{reviewedRemovals:true});assert.equal(saved.r.status,503);assert.equal(record().history.length,historyLength);assert.equal(sql.prepare('SELECT id FROM inventory_operations WHERE id=?').get(saved.body.requestId),undefined);sql.exec('DROP TRIGGER role_failure');
 // New work, revoked actor, warehouse changes or concurrent account changes invalidate the batch atomically.
 beforeBatch=()=>sql.prepare("UPDATE app_members SET revision=revision+1 WHERE id='worker'").run();saved=await save(b,p,{reviewedRemovals:true});assert.equal(saved.r.status,409);assert.equal(record().history.length,historyLength);
 b=await draft([],'replace');p=await preview(b);beforeBatch=()=>sql.prepare("UPDATE flow_entities SET revision=revision+1 WHERE id='central'").run();assert.equal((await save(b,p,{reviewedRemovals:true})).r.status,409);
 b=await draft([],'replace');p=await preview(b);beforeBatch=()=>sql.prepare("UPDATE app_members SET status='disabled' WHERE id='admin'").run();assert.equal((await save(b,p,{reviewedRemovals:true})).r.status,409);sql.prepare("UPDATE app_members SET status='active' WHERE id='admin'").run();
 b=await draft([],'replace');p=await preview(b);saved=await save(b,p,{reviewedRemovals:true});assert.equal(saved.r.status,200,await saved.r.clone().text());assert.deepEqual(stored().assetRoles||[],[]);
 assert.equal(record().history.length,historyLength+1);assert.deepEqual(sql.prepare("SELECT id,type,data FROM flow_entities WHERE id IN ('prior-message','prior-contract') ORDER BY id").all(),original);assert.deepEqual(sql.prepare("SELECT * FROM password_accounts WHERE member_id='worker'").get(),credential);
 const m=sql.prepare("SELECT * FROM app_members WHERE id='worker'").get();let r=await ctx.run(admin,()=>users.PATCH(request('PATCH','/api/users',{id:'worker',revision:m.revision,name:m.name,email:m.email,unit:m.unit,status:m.status,username:'unchanged-login'})));assert.equal(r.status,200,await r.clone().text());assert.deepEqual(stored().assetRoles||[],[]);
 const m2=sql.prepare("SELECT * FROM app_members WHERE id='worker'").get();r=await ctx.run(admin,()=>users.PATCH(request('PATCH','/api/users',{id:'worker',revision:m2.revision,name:m2.name,email:m2.email,unit:m2.unit,status:m2.status,permissions:{...empty,finance:'write'}})));assert.equal(r.status,409,'legacy editor cannot bypass managed roles');
 b=await draft([{profileId:'driver'}]);p=await preview(b);assert.ok(p.after.transportRoles.includes('driver'),'no mission required for driver');
 assert.equal((await post(admin,{...b,memberId:'admin'})).status,403);actor('owner');sql.prepare("UPDATE app_members SET email='owner@example.com' WHERE id='owner'").run();assert.equal((await post(admin,{...b,memberId:'owner'})).status,403);
 // Scope/role combinations cannot invent cross-domain service manager privileges.
 b=await draft([{profileId:'home-service-manager'},{profileId:'hospital-service'}]);assert.equal((await post(admin,b)).status,400);
 // Every operational profile in the approved catalog is assignable with a valid real scope.
 const profiles=load('lib/role-profiles.ts').roleProfiles;
 const boothCatalog=(await (await get(admin,'')).json()).profiles.find(profile=>profile.id==='booth-manager');
 assert.equal(boothCatalog?.title,'مسئول غرفه');
 assert.equal(boothCatalog?.operational,true);
 const boothPreview=await preview(await draft([{profileId:'booth-manager'}],'replace'));
 assert.deepEqual(boothPreview.after.salesRoles||[],[],'the booth role does not grant sales-manager access');
 assert.deepEqual(boothPreview.after.manualPrograms||[],[],'the booth role does not open unrelated programs');
 for(const profile of profiles.filter(p=>p.operational&&!['central-store-helper','sales-representative','home-service-representative'].includes(p.id))){const binding={profileId:profile.id,...(['central-store','line-store','quality'].includes(profile.id)?{warehouseIds:[profile.id==='line-store'?'line':'central']}:{})};const test=await draft([binding],'replace'),r=await post(admin,test);assert.equal(r.status,200,profile.id+': '+await r.clone().text());const checked=await r.json(),real={...target,permissions:checked.after,assignedProfileIds:checked.bindings.map(b=>b.profileId)};for(const link of profile.links)assert.ok(load('lib/navigation-access.ts').canOpenSection(real,link.section),profile.id+' real account cannot open '+link.section);if(profile.id==='personnel-hr')assert.equal(load('components/trace/employee-home-policy.ts').personnelWorkEntry(real).target,'hr-admin:');}
 const homePolicy=load('lib/employee-workspaces.ts');
 const menuPolicy=load('lib/central-warehouse-menu.ts'),navigation=load('lib/navigation-access.ts'),warehouseRoutes=load('lib/warehouse-workspace.ts');
 seed('office','material_warehouse',{name:'Office',warehouseType:'storage',officeSourceId:'central',active:true});
 const officeRole=await preview(await draft([{profileId:'home-sales',warehouseIds:['office']}],'replace'));
 assert.equal(officeRole.bindings[0].warehouseIds[0],'office');
 assert.ok(!officeRole.after.flowRoles?.includes('inventory'));
 seed('second-office','material_warehouse',{name:'Second',warehouseType:'storage',directOffice:true,active:true});
 const multiOffice=await preview(await draft([{profileId:'home-sales',warehouseIds:['second-office','office']}],'replace'));
 assert.deepEqual([...multiOffice.bindings[0].warehouseIds],['office','second-office']);
 assert.ok(!multiOffice.after.flowRoles?.includes('inventory'));
 sql.prepare('DELETE FROM flow_entities WHERE id=?').run('second-office');
 assert.equal((await post(admin,await draft([{profileId:'home-sales',warehouseIds:['central']}],'replace'))).status,400);
 sql.prepare('DELETE FROM flow_entities WHERE id=?').run('office');
 const warehouseAssignment=await preview(await draft([{profileId:'central-store',warehouseIds:['central']}],'replace'));
 const warehouseUser={...target,permissions:warehouseAssignment.after};
 const [warehouseHome]=homePolicy.employeeWorkspaces(warehouseUser,['central-store']);
 const warehouseEntries=Object.values(navigation.warehouseNavigation(warehouseUser)).flat();
 assert.deepEqual(Array.from(warehouseHome.menus,w=>w.id),['stock','operations','supply','dispatch','returns','counts','locations']);
 const supplyMenus=warehouseHome.menus.find(m=>m.id==='supply').links;
 assert.deepEqual(Array.from(supplyMenus,m=>warehouseRoutes.parseWarehouseTarget(m.target).target),['warehouse-menu:direct','','warehouse-menu:history']);
 for(const link of warehouseHome.menus.flatMap(m=>m.links)){
  assert.ok(navigation.canAccessSection(warehouseUser,link.section),link.title);
  if(link.section==='warehouse'){
   const route=warehouseRoutes.parseWarehouseTarget(link.target);
   assert.ok(warehouseEntries.some(entry=>entry.source===route.source&&entry.view===route.view),link.title);
  }
 }
 assert.equal(menuPolicy.centralWarehouseMenus({...target,permissions:empty}).length,0);
 const assignedLine=await preview(await draft([{profileId:'line-store',warehouseIds:['line']}],'replace'));
 const lineUser={...target,permissions:assignedLine.after,assignedProfileIds:['line-store']};
 const [lineHome]=homePolicy.employeeWorkspaces(lineUser,['line-store']);
 const approvedLineTools=load('lib/line-warehouse-home.ts').lineWarehouseLinks;
 assert.deepEqual(Array.from(lineHome.links,link=>[link.section,link.target]),Array.from(approvedLineTools,link=>[link.section,link.target]));
 for(const link of lineHome.links.filter(link=>link.section==='warehouse')){
  const route=warehouseRoutes.parseWarehouseTarget(link.target);
  assert.ok(Object.values(navigation.warehouseNavigation(lineUser)).flat().some(item=>item.source===route.source&&item.view===route.view),link.title);
 }
 const limitedLine={...lineUser,permissions:{...lineUser.permissions,manualPrograms:lineUser.permissions.manualPrograms.filter(section=>section!=='build-projects')}};
 assert.ok(!homePolicy.employeeWorkspaces(limitedLine,['line-store'])[0].links.some(link=>link.section==='build-projects'),'The home must honor the existing project navigation grant');
 assert.deepEqual(Array.from(lineUser.permissions.warehouses),['line']);
 for(const profile of profiles.filter(p=>p.operational&&!['central-store-helper','sales-representative','home-service-representative'].includes(p.id))){const binding={profileId:profile.id,...(['central-store','line-store','quality'].includes(profile.id)?{warehouseIds:[profile.id==='line-store'?'line':'central']}:{})};const d=await draft([binding],'replace'),projection=await preview(d),real={...target,permissions:projection.after};const homes=homePolicy.employeeWorkspaces(real,[profile.id]);assert.equal(homes.length,1,profile.id+' must have a real role home');assert.equal(homes[0].title,profile.title);assert.ok(homes[0].links.every(l=>!l.taskOnly));}
 assert.equal(homePolicy.employeeWorkspaces({...target,permissions:empty},['personnel-hr','custodian']).length,0,'metadata alone grants no HR or custody launcher');
 b=await draft([{profileId:'personnel-hr'},{profileId:'custodian'}],'replace');p=await preview(b);assert.deepEqual(Array.from(homePolicy.employeeWorkspaces({...target,permissions:p.after},['personnel-hr','custodian']),w=>w.id),['personnel-hr','custodian']);
 const legal=await preview(await draft([{profileId:'legal-manager'}],'replace'));
 const legalHomes=homePolicy.employeeWorkspaces({...target,permissions:legal.after},['legal-manager']);
 assert.equal(legalHomes[0].title,'مسئول واحد حقوقی');
 assert.equal(legal.after.treasuryWorkflowRoles?.length||0,0);
 assert.equal(legal.after.financialRead?.length||0,0);
 assert.equal(legal.after.financialWrite?.length||0,0);
 assert.equal(legal.after.write.length,0);
 const legalRoles=profiles.filter(p=>p.id==='legal-manager');
 const routeLegal=load('lib/member-cartable.ts').taskRoles;
 assert.deepEqual(Array.from(routeLegal({positionName:'مسئول واحد حقوقی'},legalRoles)),['legal-manager']);
 assert.equal(routeLegal({positionName:'مدیر مالی'},legalRoles).length,0);
 // Real external accounts remain organization-bound; preview/sample agents never become real scopes.
 const ext=actor('external',{salesRoles:['agent'],salesAgentId:'real-agent'});seed('real-agent','sales_agent',{name:'Real agency',kind:'representative',active:true});seed('second-agent','sales_agent',{name:'Other agency',kind:'representative',active:true});
 assert.deepEqual(Array.from(homePolicy.employeeWorkspaces(ext,['sales-representative','custodian']),w=>w.id),['sales-representative']);
 const extInbox=load('lib/inbox.ts'),externalRole={...ext,mailboxRole:'sales-representative'};
 assert.equal((await extInbox.inboxMailbox(externalRole)).id,'@role:sales-representative:external');
 assert.notEqual((await extInbox.inboxMailbox(ext)).id,(await extInbox.inboxMailbox(externalRole)).id);
 const er=await ctx.run(admin,()=>roles.GET(request('GET','/api/users/roles?memberId=external'))),ed=(await er.json()).selected,eb={mode:'preview',memberId:'external',revision:ed.memberRevision,assignmentRevision:0,bindings:[{profileId:'sales-representative',agentId:'real-agent'}],legacyMode:'replace',reason:'Same organization'};
 assert.equal((await post(admin,eb)).status,200);assert.equal((await post(admin,{...eb,bindings:[{profileId:'sales-representative',agentId:'second-agent'}]})).status,400);assert.equal((await post(admin,{...eb,bindings:[{profileId:'sales-representative',agentId:'real-agent'},{profileId:'custodian'}]})).status,400);
 // A newly created process task between preview and save must invalidate even an unchanged account.
 b=await draft([{profileId:'driver'}]);p=await preview(b);beforeBatch=()=>sql.prepare("INSERT INTO duty_runs(id,template_id,period,assignee,due,state,data,created,updated) VALUES('race-task','template','now','worker','2099-01-01','open','{}',?,?)").run(now,now);assert.equal((await save(b,p)).r.status,409);sql.prepare("DELETE FROM duty_runs WHERE id='race-task'").run();
 // Existing manual-account clients cannot erase grants without the role review path.
 const h=sql.prepare("SELECT * FROM app_members WHERE id='hr'").get();let clear=await ctx.run(admin,()=>users.PATCH(request('PATCH','/api/users',{id:h.id,revision:h.revision,email:h.email,name:h.name,unit:h.unit,status:h.status,permissions:empty})));assert.equal(clear.status,409);
 // Server pagination and code search operate before returning a page.
 for(let i=0;i<30;i++)actor('paged-'+i);
 let pageResponse=await ctx.run(admin,()=>roles.GET(request('GET','/api/users/roles?tab=all&page=0'))),pageData=await pageResponse.json();assert.equal(pageData.people.length,25);assert.ok(pageData.total>25);
 pageResponse=await ctx.run(admin,()=>roles.GET(request('GET','/api/users/roles?tab=all&q='+encodeURIComponent(personData.code))));pageData=await pageResponse.json();assert.equal(pageData.people.length,1);assert.equal(pageData.people[0].id,'worker');
 // HTTP/MCP use the same validations and handler, no impersonation.
 const principal={user:admin,scope:'read_write',tokenId:null},list=await tools.executeTool('get_role_assignment',{memberId:'worker'},base,principal);assert.equal(list.selected.id,'worker');
 b=await draft([{profileId:'driver'}]);const {mode,...fields}=b;p=await tools.executeTool('preview_role_assignment',fields,base,{...principal,scope:'read'});const result=await tools.executeTool('assign_user_roles',{...fields,previewToken:p.previewToken,requestId:crypto.randomUUID(),confirmed:true},base,principal);assert.equal(result.saved,true);assert.ok(stored().transportRoles.includes('driver'));
 assert.ok(!JSON.stringify(await (await get(admin)).json()).includes('unchanged-hash'));assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);
 // An already logged-in employee reads newly assigned HR grants from the same session.
 const passwordAuth=load('lib/password-auth.ts'),token=passwordAuth.newToken();cookieValues[passwordAuth.cookieName]=token;
 sql.prepare('INSERT INTO password_sessions(hash,member_id,version,expires,created) VALUES(?,?,?,?,?)').run(await passwordAuth.digest(token),'worker',3,'2099-01-01',now);
 let existingSession=await passwordAuth.localSession();assert.ok(!existingSession.permissions.personnelRoles.includes('hr'));
 b=await draft([{profileId:'personnel-hr'}],'replace');p=await preview(b);saved=await save(b,p,{reviewedRemovals:true});assert.equal(saved.r.status,200);
 const sessionRoute=load('app/api/session/route.ts'),personnelRoute=load('app/api/personnel/route.ts');
 let sr=await sessionRoute.GET(),sj=await sr.json();assert.equal(sr.status,200,JSON.stringify(sj));assert.equal(sj.userId,'local:worker');assert.equal(sj.isAdmin,false);assert.deepEqual(Array.from(sj.permissions.personnelRoles),['hr']);assert.deepEqual(Array.from(sj.assignedProfileIds),['personnel-hr']);assert.deepEqual(Array.from(sj.assignedWorkspaces,w=>w.id),['personnel-hr']);assert.equal(sj.assignedWorkspaces[0].links[0].target,'hr-admin:');
 assert.equal(load('components/trace/employee-home-policy.ts').personnelWorkEntry(sj).target,'hr-admin:');
 let pr=await personnelRoute.GET(new Request(base+'/api/personnel')),pj=await pr.json();assert.equal(pr.status,200,JSON.stringify(pj));assert.ok(pj.roles.includes('hr'));assert.ok(pj.records.some(r=>r.id==='prior-contract'),'Assigned HR gets existing contract workspace');
 const creation={id:crypto.randomUUID(),mode:'personnel_create',confirmed:true,revision:0,notes:'Isolated HR authorization test',name:'Created by assigned HR',location:'Office',employment:'تمام‌وقت',start:'2026-01-01',nationalId:'0123456789',birthDate:'1990-01-01',maritalStatus:'single',mobile:'09121111111',address:'Office',emergencyContact:'Contact',bankAccount:'IR220000000000000000000001'};
 const created=await personnelRoute.POST(request('POST','/api/personnel',creation));assert.equal(created.status,200,await created.clone().text());
 b=await draft([],'replace');p=await preview(b);saved=await save(b,p,{reviewedRemovals:true});assert.equal(saved.r.status,200);
 const denied=await personnelRoute.POST(request('POST','/api/personnel',{...creation,id:crypto.randomUUID(),nationalId:'0123456788'}));assert.equal(denied.status,403,'Removed HR cannot create personnel through stale UI');
 sr=await sessionRoute.GET();sj=await sr.json();assert.equal(sr.status,200);assert.equal(sj.permissions.personnelRoles.length,0);assert.equal(sj.assignedWorkspaces.length,0);assert.equal(load('components/trace/employee-home-policy.ts').personnelWorkEntry(sj),null);
 pr=await personnelRoute.GET(new Request(base+'/api/personnel'));pj=await pr.json();assert.equal(pr.status,200);assert.equal(pj.roles.length,0,'same existing session loses HR without losing personal services');
 b=await draft([{profileId:'personnel-hr'},{profileId:'custodian'}],'replace');p=await preview(b);saved=await save(b,p,{reviewedRemovals:true});assert.equal(saved.r.status,200);
 sr=await sessionRoute.GET();sj=await sr.json();assert.deepEqual(Array.from(sj.assignedWorkspaces,w=>w.id),['personnel-hr','custodian']);assert.equal(sj.userId,'local:worker');assert.equal(sj.profileReview,undefined);
 for(const [id,assignee,title,positionName] of [['shared-hr','worker','Review personnel','مسئول اداری'],['shared-assets','worker','Review custody','اموال‌دار'],['shared-personal','worker','Complete own documents','پرونده شخصی'],['not-mine','other','FOREIGN_PRIVATE_TASK','other']])sql.prepare('INSERT INTO duty_runs(id,template_id,period,assignee,due,state,data,created,updated) VALUES(?,?,?,?,?,?,?,?,?)').run(id,'template',id,assignee,'2099-01-01','open',JSON.stringify({title,positionName}),now,now);
 const taskResponse=await load('app/api/tasks/route.ts').GET(new Request(base+'/api/tasks')),taskData=await taskResponse.json();assert.equal(taskResponse.status,200,JSON.stringify(taskData));assert.equal(taskData.accountId,'local:worker');assert.ok(['shared-hr','shared-assets','shared-personal'].every(id=>taskData.tasks.some(t=>t.id===id)));assert.ok(!JSON.stringify(taskData).includes('FOREIGN_PRIVATE_TASK'));assert.equal(taskData.profileReview,null);
 sql.prepare("UPDATE duty_runs SET state='completed' WHERE id LIKE 'shared-%'").run();b=await draft([],'replace');p=await preview(b);saved=await save(b,p,{reviewedRemovals:true});assert.equal(saved.r.status,200);
 seed('separate','material_warehouse',{name:'انبار قطعات یدکی',warehouseType:'storage',active:true,parentId:''});
 seed('separate-q','material_warehouse',{name:'قرنطینه قطعات',warehouseType:'quarantine',active:true,parentId:'separate',quarantineFor:'separate',internalQuarantine:true});
 seed('second-store','material_warehouse',{name:'انبار بسته‌بندی',warehouseType:'storage',active:true});
 const availableWarehouseRoles=(await (await get(admin)).json()).warehouseRoles;
 assert.ok(!availableWarehouseRoles.some(role=>role.warehouseId==='separate-q'));
 assert.ok(availableWarehouseRoles.some(role=>role.id==='warehouse-role:separate'&&role.title==='مسئول انبار قطعات یدکی'&&role.active));
 assert.ok(availableWarehouseRoles.some(role=>role.warehouseId==='second-store'&&role.profileId==='central-store'));
 assert.ok(availableWarehouseRoles.some(role=>role.warehouseId==='line'&&role.profileId==='line-store'));
 assert.equal((await post(admin,await draft([{profileId:'central-store-helper'}]))).status,400);
 seed('central-old-name','material_warehouse',{name:'انبار مرکزی',warehouseType:'storage',active:true});
 seed('central-parand','material_warehouse',{name:'انبار پرند',warehouseType:'storage',active:true,assignmentVersion:2});
 seed('central-parand-reference','material_warehouse',{name:'انبار مرجع پرند',warehouseType:'other',active:true,assignmentVersion:2});
 seed('new-short-name','material_warehouse',{name:'بسته‌بندی غرب',warehouseType:'storage',active:true,assignmentVersion:2});
 seed('separate-child','material_warehouse',{name:'انبار مستقل زیرمجموعه',warehouseType:'storage',active:true,parentId:'separate'});
 b=await draft([{profileId:'central-store',warehouseIds:['separate','second-store']}],'replace');
 p=await preview(b);saved=await save(b,p,{reviewedRemovals:true});assert.equal(saved.r.status,200,await saved.r.clone().text());
 const profileApi=load('app/api/role-profiles/route.ts');
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.assignmentVersion',2) WHERE id='separate'").run();
 const profileList=await (await ctx.run(admin,()=>profileApi.GET(request('GET','/api/role-profiles')))).json();
 assert.ok(profileList.warehouseRoles.some(w=>w.id==='separate'));
 assert.equal(profileList.centralWarehouseId,'central-parand');
 assert.equal(profileList.profiles.filter(p=>p.id==='central-store'&&p.title==='مسئول انبار').length,1);
 assert.ok(!profileList.warehouseRoles.some(w=>['central-parand','central-old-name','central-parand-reference'].includes(w.id)));
 assert.equal(profileList.warehouseRoles.find(w=>w.id==='new-short-name').title,'مسئول انبار بسته‌بندی غرب');
 const rolesWithAliases=(await (await get(admin)).json()).warehouseRoles;
 const centralRoles=rolesWithAliases.filter(role=>role.title==='مسئول انبار مرکزی');
 assert.deepEqual(centralRoles.map(role=>role.warehouseId),['central-parand']);
 assert.deepEqual(centralRoles[0].aliasWarehouseIds,['central-old-name','central-parand-reference']);
 assert.ok(!rolesWithAliases.some(role=>role.warehouseId==='central-parand-reference'));
 assert.ok(centralRoles[0].active);
 const names=load('lib/warehouse-tree.ts');
 for(const alias of ['پرند','انبار پرند','انبار مرکزی - پرند','انبار پرند (مرکزی)','انبار مرکزی / انبار پرند','انبار مرجع پرند'])assert.ok(names.isCentralWarehouseName(alias),alias);
 for(const name of ['انبار سازمان پژوهش‌ها','انبار قطعات پرند','انبار خط تولید پرند'])assert.ok(!names.isCentralWarehouseName(name),name);
 assert.ok(!profileList.warehouseRoles.some(w=>['separate-child','separate-q'].includes(w.id)));
 const scopePolicy=load('lib/profile-review.ts'),directory=await load('lib/material-warehouses.ts').materialWarehouses();
 const main=directory.find(w=>w.id==='central-parand'),reference=directory.find(w=>w.id==='central-parand-reference');
 assert.equal(names.centralKeeperRoot([reference,main]).id,main.id,'Reference alias does not replace the real central warehouse');
 assert.equal(names.warehousePath(directory,main.id),'انبار مرکزی','The warehouse settings card uses the central name');
 assert.equal(names.warehouseDisplayName(main,'انبار پرند'),'انبار پرند','Saved document labels stay historical');
 assert.equal(names.warehousePath(directory,'separate'),'انبار قطعات یدکی','An independent warehouse keeps its own title');
 assert.equal(main.data.name,'انبار پرند','The display rename keeps the stored identity and name');
 assert.ok(await scopePolicy.validProfileScope('central-store','separate'));
 assert.equal(await scopePolicy.validProfileScope('central-store','separate-child'),false);
 const centralPreview=scopePolicy.profileSession(admin,'central-store',directory,profileList.centralWarehouseId);
 assert.equal(centralPreview.profileReview.title,'مسئول انبار مرکزی');
 assert.deepEqual(Array.from(centralPreview.profileReview.warehouseIds),['central-parand']);
 const named=scopePolicy.profileSession(admin,'central-store',directory,'separate');
 assert.equal(named.profileReview.title,'مسئول انبار قطعات یدکی');
 assert.deepEqual(Array.from(named.profileReview.warehouseIds).sort(),['separate','separate-child','separate-q']);
 const warehouseSession=await (await sessionRoute.GET()).json();
 assert.equal(warehouseSession.assignedWorkspaces.find(w=>w.id==='warehouse-role:separate').title,'مسئول انبار قطعات یدکی');
 assert.deepEqual(warehouseSession.assignedWorkspaces.map(w=>w.id).sort(),['warehouse-role:second-store','warehouse-role:separate']);
 assert.deepEqual(warehouseSession.assignedWorkspaces.find(w=>w.id==='warehouse-role:separate').warehouse,{id:'separate',name:'انبار قطعات یدکی',profileId:'central-store'});
 const employeeHome=load('components/trace/employee-home-policy.ts');
 assert.equal(employeeHome.selectedEmployeeWorkspace(warehouseSession),undefined);
 assert.equal(employeeHome.selectedEmployeeWorkspace(warehouseSession,{id:'warehouse-role:second-store',accountId:warehouseSession.userId}).title,'مسئول انبار بسته‌بندی');
 const recordStock=sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)");
 const stockBalance=sql.prepare('INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,?,?)');
 const placeStock=sql.prepare('INSERT INTO flow_slots(location,batch_id,quantity) VALUES(?,?,?)');
 for(const [id,wid,amount] of [['own-batch','separate',3000],['second-batch','second-store',2000],['central-batch','central',9000],['child-batch','separate-child',6000],['moved-batch','central',5000]]){
  recordStock.run(id,JSON.stringify({code:id,part:id,partCode:id,unit:'عدد'}),now);
  seed(id,'receipt',{batchId:id,state:'stored',warehouseId:wid,quantity:amount});
  stockBalance.run(id+'-raw',id,'raw',amount);
  placeStock.run(wid+'|'+id,id,amount-(id==='moved-batch'?1000:0));
  if(id==='moved-batch')placeStock.run('separate|B',id,1000);
 }
 const queueTask=sql.prepare("INSERT INTO duty_runs(id,template_id,period,assignee,due,state,data,created,updated) VALUES(?,?,?,?,?,'open',?,?,?)");
 for(const [id,warehouseId] of [['own-work','separate'],['second-work','second-store'],['quarantine-work','separate-q'],['central-work','central'],['other-child-work','separate-child'],['generic-work','']]){
  queueTask.run(id,'template',id,'worker','2099-01-01',JSON.stringify({title:id,cartableRole:'central-store',warehouseId}),now,now);
 }
 const readScoped=async(file,url)=>{const response=await load(file).GET(new Request(base+url));assert.equal(response.status,200,await response.clone().text());return response.json()};
 seed('handoff-spares','handoff',{warehouseId:'separate',pending:['device:a'],state:'pending'});
 seed('handoff-packing','handoff',{warehouseId:'second-store',pending:['device:b'],state:'pending'});
 const warehouseTasks=await readScoped('app/api/tasks/route.ts','/api/tasks?workspace=warehouse-role:separate');
 assert.equal(warehouseTasks.workspaceTitle,'مسئول انبار قطعات یدکی');
 assert.deepEqual(warehouseTasks.tasks.map(t=>t.id).sort(),['other-child-work','own-work','quarantine-work']);
 assert.deepEqual(warehouseTasks.positionWork.map(w=>w.sourceId),['handoff-spares']);
 const warehouseStock=await readScoped('app/api/warehouse/stock/route.ts','/api/warehouse/stock?workspace=warehouse-role:separate');
 assert.deepEqual(warehouseStock.entries.map(e=>[e.item_id,e.quantity]).sort(),[['child-batch',6000],['moved-batch',1000],['own-batch',3000]]);
 const foreignStock=await readScoped('app/api/warehouse/stock/route.ts','/api/warehouse/stock?warehouse=central&includeChildren=false&workspace=personal');
 assert.equal(foreignStock.entries.length,0);
 const warehouseFlow=await readScoped('app/api/flow/route.ts','/api/flow?workspace=warehouse-role:separate');
 assert.deepEqual(warehouseFlow.entities.filter(e=>e.type==='receipt').map(e=>e.id).sort(),['child-batch','own-batch']);
 const secondStock=await readScoped('app/api/warehouse/stock/route.ts','/api/warehouse/stock?workspace=warehouse-role:second-store');
 assert.deepEqual(secondStock.entries.map(e=>[e.item_id,e.quantity]),[['second-batch',2000]]);
 const secondTasks=await readScoped('app/api/tasks/route.ts','/api/tasks?workspace=warehouse-role:second-store');
 assert.equal(secondTasks.workspaceTitle,'مسئول انبار بسته‌بندی');
 assert.deepEqual(secondTasks.tasks.map(t=>t.id),['second-work']);
 assert.deepEqual(secondTasks.positionWork.map(w=>w.sourceId),['handoff-packing']);
 // The administrator opens a named role from the catalog and gets the same scope through the real routes.
 await ctx.run(admin,async()=>{
  const cookieName=scopePolicy.profileReviewCookie;
  try{
   for(const [warehouseId,title] of [['separate','مسئول انبار قطعات یدکی'],['new-short-name','مسئول انبار بسته‌بندی غرب'],['central-parand','مسئول انبار مرکزی']]){
    const selected=await profileApi.POST(request('POST','/api/role-profiles',{id:crypto.randomUUID(),mode:'select_profile',profileId:'central-store',buyerId:warehouseId,confirmed:true}));
    assert.equal(selected.status,200,await selected.clone().text());
    const cookie=selected.headers.getSetCookie().find(value=>value.startsWith(cookieName+'='));
    assert.ok(cookie);
    cookieValues[cookieName]=cookie.slice(cookieName.length+1).split(';')[0];
    const session=await (await sessionRoute.GET()).json();
    assert.equal(session.userId,admin.userId);
    assert.equal(session.profileReview?.title,title);
    assert.equal(session.profileReview?.warehouseId,warehouseId);
    assert.ok(session.profileReview.warehouseIds.includes(warehouseId));
    assert.ok(!session.profileReview.warehouseIds.includes('central'));
    const profile=await readScoped('app/api/role-profiles/route.ts','/api/role-profiles?profile=central-store');
    assert.equal(profile.profile.title,title);
    if(warehouseId==='separate'){
     assert.ok(profile.work.some(work=>work.sourceId==='handoff-spares'));
     assert.ok(!profile.work.some(work=>work.sourceId==='handoff-packing'));
     const flow=await readScoped('app/api/flow/route.ts','/api/flow');
     assert.deepEqual(flow.entities.filter(e=>e.type==='receipt').map(e=>e.id).sort(),['child-batch','own-batch']);
    }
   }
  }finally{delete cookieValues[cookieName];}
 });
 for(const [file,url] of [['app/api/warehouse/stock/route.ts','/api/warehouse/stock'],['app/api/tasks/route.ts','/api/tasks']]){
  assert.equal((await load(file).GET(new Request(base+url+'?workspace=warehouse-role:central'))).status,403);
 }
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.name','انبار تجهیزات یدکی') WHERE id='separate'").run();
 assert.equal((await (await sessionRoute.GET()).json()).assignedWorkspaces.find(w=>w.id==='warehouse-role:separate').title,'مسئول انبار تجهیزات یدکی');
 const helperDraft=await draft([{profileId:'central-store-helper'}],'replace');
 const helperPreview=await preview(helperDraft);
 const helperSaved=await save(helperDraft,helperPreview,{reviewedRemovals:true});
 assert.equal(helperSaved.r.status,200,await helperSaved.r.clone().text());
 const helperSession=await (await sessionRoute.GET()).json();
 assert.ok(helperSession.assignedWorkspaces.some(w=>w.id==='central-store-helper'&&w.title==='کمک‌انباردار انبار مرکزی'));
 const helperApi=load('app/api/warehouse/helpers/route.ts');
 const helperHome=await helperApi.GET(new Request(base+'/api/warehouse/helpers'));
 assert.deepEqual((await helperHome.json()).warehouses.map(w=>[w.id,w.keeper,w.helper]),[['central-parand',false,true]]);
 assert.deepEqual(helperPreview.bindings[0].warehouseIds,['central-parand']);
 assert.equal(helperPreview.after.warehouseResponsibilities?.length||0,0);
 assert.equal(helperPreview.after.flowRoles?.length||0,0);
 assert.equal((await post(admin,await draft([{profileId:'central-store-helper',warehouseIds:['line']}]))).status,400);
 b=await draft([{profileId:'central-store',warehouseIds:['central-old-name','central-parand','central-parand-reference','separate','second-store']}],'replace');
 p=await preview(b);saved=await save(b,p,{reviewedRemovals:true});
 assert.equal(saved.r.status,200,await saved.r.clone().text());
 const aliasedSession=await (await sessionRoute.GET()).json();
 const centralHomes=aliasedSession.assignedWorkspaces.filter(workspace=>workspace.title==='مسئول انبار مرکزی');
 assert.equal(centralHomes.length,1,'Existing assignments under all names show one role');
 assert.equal(centralHomes[0].id,'warehouse-role:central-parand','The role opens the Parand warehouse when assigned');
 assert.equal(centralHomes[0].warehouse.name,'انبار مرکزی');
 assert.equal(aliasedSession.assignedWorkspaces.length,3,'Independent warehouses keep their own role');
 const cartable=load('lib/member-cartable.ts');
 for(const id of ['central-old-name','central-parand','central-parand-reference']){
  const scope=await cartable.inventoryWorkspaceScope(aliasedSession,'warehouse-role:'+id);
  assert.deepEqual(Array.from(scope.ids).sort(),['central-old-name','central-parand','central-parand-reference'],'Legacy routes retain only the authorized central scopes');
 }
 const limitedSession={...aliasedSession,permissions:{...aliasedSession.permissions,warehouseResponsibilities:[{warehouseId:'central-parand-reference',role:'inventory'}]}};
 const limitedScope=await cartable.inventoryWorkspaceScope(limitedSession,'warehouse-role:central-parand-reference');
 assert.deepEqual(Array.from(limitedScope.ids),['central-parand-reference'],'A legacy grant never expands to an unassigned warehouse');
 await assert.rejects(()=>cartable.inventoryWorkspaceScope(limitedSession,'warehouse-role:central-parand'));
 const unchanged=await readScoped('app/api/warehouse/stock/route.ts','/api/warehouse/stock?workspace=warehouse-role:separate');
 assert.deepEqual(unchanged.entries.map(e=>e.item_id).sort(),['child-batch','moved-batch','own-batch']);
 const centralRecords=sql.prepare("SELECT json_extract(data,'$.parentId') AS parent FROM flow_entities WHERE id IN ('central-old-name','central-parand','central-parand-reference')").all();
 assert.deepEqual(centralRecords.map(record=>record.parent),[null,null,null],'Role deduplication preserves existing warehouse identities and hierarchy');
 console.log('PASS automatic named roles, two isolated warehouse homes, separate stock and cartables, rename, warehouse scope validation, managed quarantine and transferred stock.');
 assert.deepEqual(sql.prepare('SELECT * FROM password_accounts WHERE member_id=?').get('worker'),credential,'role updates preserve login credentials');cookieValues[passwordAuth.cookieName]='';
 const superior=actor('department-head'),specialist=actor('new-specialist');
 const approvedProfileFor=(id,name)=>{
  const recordId=fixture(sql,name,now),row=sql.prepare('SELECT data FROM flow_entities WHERE id=?').get(recordId);
  sql.prepare('UPDATE flow_entities SET data=? WHERE id=?').run(JSON.stringify({...JSON.parse(row.data),memberId:id,managerId:''}),recordId);
  return recordId;
 };
 approvedProfileFor('department-head','Department head');
 const specialistProfile=approvedProfileFor('new-specialist','New specialist');
 const assignProfile=async(memberId,profileId)=>{
  const lookup=await get(admin,memberId);assert.equal(lookup.status,200);
  const person=(await lookup.json()).selected,allocation={mode:'preview',memberId,revision:person.memberRevision,
   assignmentRevision:person.assignmentRevision,bindings:[{profileId}],legacyMode:'keep',reason:'Department reporting'};
  const proposal=await preview(allocation);
  const {r}=await save(allocation,proposal);
  assert.equal(r.status,200,await r.clone().text());
  assert.equal((await r.json()).followupPending,false);
 };
 const specialistManager=()=>JSON.parse(sql.prepare('SELECT data FROM flow_entities WHERE id=?').get(specialistProfile).data);
 await assignProfile('new-specialist','hospital-sales');
 assert.equal(specialistManager().managerId,'','unfilled upper role keeps the employee unassigned');
 await assignProfile('department-head','sales-manager');
 assert.equal(specialistManager().managerId,'department-head','assigning the superior updates previously unassigned subordinates');
 assert.equal(specialistManager().managerSource,'role');
 const hospitalHead=actor('hospital-manager'),hospitalSpecialist=actor('hospital-specialist');
 approvedProfileFor('hospital-manager','Hospital manager');
 const specialistDossier=approvedProfileFor('hospital-specialist','Hospital specialist');
 const catalog=await (await get(admin,'hospital-manager')).json();
 const managerProfile=catalog.profiles.find(profile=>profile.id==='hospital-service-manager');
 assert.ok(managerProfile?.operational&&managerProfile.scope==='none');
 assert.ok(managerProfile.actions.includes('درخواست‌ها و اعزام')&&managerProfile.actions.includes('قرارداد نگهداشت و گارانتی'));
 await assignProfile('hospital-specialist','hospital-service');
 await assignProfile('hospital-manager','hospital-service-manager');
 assert.equal(JSON.parse(sql.prepare('SELECT data FROM flow_entities WHERE id=?').get(specialistDossier).data).managerId,'hospital-manager');
 const activeUser=user=>({...user,permissions:JSON.parse(sql.prepare('SELECT permissions FROM app_members WHERE id=?').get(user.userId.slice(6)).permissions)});
 const {selectedEmployeeWorkspace}=load('components/trace/employee-home-policy.ts');
 const eventApi=load('app/api/events/route.ts'),salesApi=load('app/api/sales/route.ts');
 const verifySalesHome=async(id,hasHome,canManageEvents,otherRole)=>{
  const token=passwordAuth.newToken();
  sql.prepare('INSERT INTO password_accounts(member_id,username,password_hash,version) VALUES(?,?,?,1)').run(id,id,'unused-by-session');
  sql.prepare('INSERT INTO password_sessions(hash,member_id,version,expires,created) VALUES(?,?,?,?,?)').run(await passwordAuth.digest(token),id,1,'2099-01-01',now);
  cookieValues[passwordAuth.cookieName]=token;
  try{
   const response=await sessionRoute.GET(),user=await response.json();
   assert.equal(response.status,200,JSON.stringify(user));assert.equal(user.isAdmin,false);
   if(otherRole)assert.deepEqual(user.assignedWorkspaces.map(w=>w.id).sort(),[otherRole,'sales-manager'].sort());
   const home=selectedEmployeeWorkspace(user,otherRole?{accountId:user.userId,id:'sales-manager'}:undefined);
   assert.equal(home?.id,hasHome?'sales-manager':undefined,`Unexpected sales home for ${id}`);
   const events=await eventApi.GET(request('GET','/api/events'));
   if(events.ok)assert.equal((await events.json()).manager,canManageEvents);
   else{assert.equal(events.status,403);assert.equal(canManageEvents,false);}
   if(hasHome){
    assert.equal(selectedEmployeeWorkspace(user,{accountId:user.userId,id:'previous-role'})?.id,otherRole?undefined:'sales-manager');
    assert.equal(selectedEmployeeWorkspace(user,{accountId:user.userId,id:'personal'}),undefined);
    assert.ok(home.links.some(link=>link.target==='sales-view:terms'));
    assert.ok(!home.links.some(link=>link.target==='sales-view:prices'));
    assert.ok(home.links.some(link=>link.section==='build-intake'));
    assert.ok(home.links.some(link=>link.section==='oxygen-capacity'));
    assert.equal((await salesApi.GET(request('GET','/api/sales?view=profiles'))).status,200);
    assert.equal((await load('app/api/tasks/route.ts').GET(request('GET','/api/tasks?workspace=sales-manager'))).status,200);
   }
  }finally{delete cookieValues[passwordAuth.cookieName];}
 };
 await verifySalesHome('department-head',true,true);
 actor('legacy-sales-role',{roleAssignment:{roles:['sales_manager']}});
 await verifySalesHome('legacy-sales-role',true,true);
 actor('legacy-sales-manager',{salesRoles:['manager'],manualPrograms:['sales','build-intake']});
 await verifySalesHome('legacy-sales-manager',true,true);
 actor('legacy-sales-with-hr',{salesRoles:['manager'],manualPrograms:['sales','build-intake']});
 approvedProfileFor('legacy-sales-with-hr','Manager with administrative role');
 await assignProfile('legacy-sales-with-hr','personnel-hr');
 await verifySalesHome('legacy-sales-with-hr',true,true,'personnel-hr');
 const managerPreview=scopePolicy.profileSession(admin,'sales-manager',[]);
 const {canOpenSection}=load('lib/navigation-access.ts');
 assert.equal(managerPreview.isAdmin,false);
 for(const section of ['sales','sales-returns','build-intake','oxygen-capacity','personnel'])
  assert.ok(canOpenSection(managerPreview,section),'Managers have '+section+' in administrative preview');

 actor('sales-manager-without-sales-program',{salesRoles:['manager'],manualPrograms:[]});
 await verifySalesHome('sales-manager-without-sales-program',false,true);
 actor('sales-manager-assistant',{roleAssignment:{roles:['sales_manager_assistant']}});
 await verifySalesHome('sales-manager-assistant',false,false);
 console.log('PASS sales manager: authenticated role and legacy account homes, sales navigation, scoped cartable, and no promotion of sales staff.');
 const assignedHead=activeUser(hospitalHead),assignedSpecialist=activeUser(hospitalSpecialist);
 assert.deepEqual(assignedHead.permissions.serviceRoles,['manager']);
 assert.deepEqual(assignedHead.permissions.serviceDomains,['hospital']);
 const {hospitalManager,hospitalFinance}=load('lib/hospital.ts');
 const {domainWriteAccess}=load('lib/service-access.ts');
 assert.ok(hospitalManager(assignedHead));
 assert.ok(!hospitalFinance(assignedHead)&&!domainWriteAccess(assignedHead,'home')&&!hospitalManager(assignedSpecialist));
 const managerSession=await ctx.run(assignedHead,async()=>(await sessionRoute.GET()).json());
 const home=managerSession.assignedWorkspaces.find(workspace=>workspace.id==='hospital-service-manager');
 assert.ok(home?.links.some(link=>link.target==='hospital-view:maintenance'));
 assert.ok(home.links.some(link=>link.target==='hospital-office'));
 seed('manager-test-center','hospital_center',{name:'Hospital',active:true});
 seed('manager-test-dispatch','hospital_job',{centerId:'manager-test-center',state:'accepted',serial:'HOSP-M-01'});
 seed('manager-test-part','hospital_part_request',{centerId:'manager-test-center',state:'requested'});
 await load('lib/hospital-tasks.ts').syncHospitalTasks();
 const projectWork=load('lib/profile-work.ts').profileWork;
 const profileAdmin=load('lib/profile-review.ts').profileSession(admin,'hospital-service-manager',[]);
 const managerWork=await projectWork(profileAdmin,{work:[],hasMore:false});
 assert.deepEqual(Array.from(managerWork.work,row=>row.sourceId).sort(),['manager-test-dispatch','manager-test-part']);
 const tasksApi=load('app/api/tasks/route.ts');
 const queue=await ctx.run(assignedHead,()=>tasksApi.GET(request('GET','/api/tasks?workspace=hospital-service-manager')));
 assert.equal(queue.status,200,await queue.clone().text());
 assert.deepEqual((await queue.json()).tasks.filter(task=>task.assignee==='hospital-manager').map(task=>task.data.sourceId).sort(),['manager-test-dispatch','manager-test-part']);
 const forbidden=await ctx.run(assignedSpecialist,()=>tasksApi.GET(request('GET','/api/tasks?workspace=hospital-service-manager')));
 assert.equal(forbidden.status,403);
 console.log('PASS hospital service manager: catalog, actual assignment, hospital-only operations, reporting manager, approved dispatch and parts in role cartable.');
 const newKeeper=actor('newKeeper',{assetRoles:['custodian']});
 approvedProfileFor('newKeeper','Warehouse keeper');
 const saveWarehouse=body=>ctx.run(admin,()=>load('app/api/flow/route.ts').POST(request('POST','/api/flow',body)));
 const newWarehouse={mode:'warehouse',id:crypto.randomUUID(),name:'Independent',warehouseType:'storage',confirmed:true,active:true,locations:[],revision:0,keeperChoice:{id:'newKeeper',profileId:'central-store',revision:1,assignmentRevision:0}};
 const createdWarehouse=await saveWarehouse(newWarehouse);
 assert.equal(createdWarehouse.status,200,await createdWarehouse.clone().text());
 const keeperInfo=(await (await get(admin,'newKeeper')).json()).selected;
 assert.deepEqual(keeperInfo.bindings[0].warehouseIds,['warehouse:'+newWarehouse.id]);
 assert.ok(keeperInfo.permissions.assetRoles.includes('custodian'));
 actor('officeSeller');
 approvedProfileFor('officeSeller','Office salesperson');
 await assignProfile('officeSeller','home-sales');
 const sellerInfo=(await (await get(admin,'officeSeller')).json()).selected;
 const officeDraft={...newWarehouse,id:crypto.randomUUID(),name:'Office direct',directOffice:true,officeSourceId:'warehouse:'+newWarehouse.id,stockCategories:['finished'],keeperChoice:{id:'officeSeller',profileId:'home-sales',revision:sellerInfo.memberRevision,assignmentRevision:sellerInfo.assignmentRevision}};
 const savedOffice=await saveWarehouse(officeDraft);
 assert.equal(savedOffice.status,200,await savedOffice.clone().text());
 const independentOffice=JSON.parse(sql.prepare("SELECT data FROM flow_entities WHERE id=?").get('warehouse:'+officeDraft.id).data);
 assert.equal(independentOffice.parentId,'');
 assert.equal(independentOffice.officeSourceId,'warehouse:'+newWarehouse.id);
 assert.deepEqual((await (await get(admin,'officeSeller')).json()).selected.bindings,[{profileId:'home-sales',warehouseIds:['warehouse:'+officeDraft.id]}]);
 assert.deepEqual((await (await get(admin,'newKeeper')).json()).selected.bindings,keeperInfo.bindings);
 const stale=await saveWarehouse({...newWarehouse,id:crypto.randomUUID(),name:'Stale'});
 assert.equal(stale.status,409);
 assert.equal(sql.prepare("SELECT count(*) n FROM flow_entities WHERE type='material_warehouse' AND json_extract(data,'$.name')='Stale'").get().n,0);
 const reset=load('lib/reset-contract.ts');assert.ok(reset.resetFlowPreserved.includes('member_role_assignment'));
 console.log('PASS role assignment: actual profiles, multi-role/scopes, legacy keep/reviewed replace/removal, protected admin, HTTP/MCP authorization/CSRF/CAS/idempotency/rollback, open work and dependencies, account-editor bypass, credentials and historical source preservation, reset metadata.');
})().catch(e=>{console.error(e);process.exitCode=1});
