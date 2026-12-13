const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}
const auth=load('lib/authorization.ts'),http=load('app/mcp/route.ts'),sse=load('lib/mcp/sse.ts'),tokens=load('app/api/mcp-tokens/route.ts'),configs=load('app/api/llm-config/route.ts'),secrets=load('lib/llm-secrets.ts'),catalog=load('lib/mcp/tools.ts');
const base='https://test.local';const owner={userId:'owner',email:'owner@example.com',displayName:'Owner',fullName:null};
const request=(path,method='GET',body,headers={})=>new Request(base+path,{method,headers:{origin:base,...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
const rpc=(method,params={},id=1)=>({jsonrpc:'2.0',method,params,id});
let token;
async function call(name,args={},key=token){const r=await http.POST(request('/mcp','POST',rpc('tools/call',{name,arguments:args}),key?{authorization:'Bearer '+key}:{}));assert.equal(r.status,200);const d=await r.json();if(d.result?.isError)return {error:d.result.content[0].text};return JSON.parse(d.result.content[0].text);}
async function mint(scope='read'){return (await (await tokens.POST(request('/api/mcp-tokens','POST',{name:'test',scope,days:1}))).json());}

const flow=load('app/api/flow/route.ts'),context=load('lib/mcp/context.ts').mcpActor;
const entities=t=>sql.prepare('SELECT * FROM flow_entities WHERE type=?').all(t).map(r=>({...r,data:JSON.parse(r.data)}));
async function op(u,mode,args,status=200){const body={id:crypto.randomUUID(),confirmed:true,mode,...args},r=await context.run(u,()=>flow.POST(request('/api/flow','POST',body))),d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return {body,d};}
const users=load('app/api/users/route.ts'),sync=load('lib/material-tasks.ts').syncMaterialTasks,permission=load('lib/permissions.ts'),navigation=load('lib/navigation-access.ts');
const userRow=id=>sql.prepare('SELECT * FROM app_members WHERE id=?').get(id);
const current=id=>({userId:'local:'+id,email:id+'@test.local',name:id,isAdmin:false,permissions:permission.storedAccessPermissions(userRow(id).permissions)});
// Seed pre-existing authorized accounts in the isolated SQLite fixture.
// The account editor cannot grant roles. The role assignment API is covered in member-role-assignments.cjs.
async function profile(admin,id,roles,status='active',jobRoles=[]){
 const scope=roles.flatMap(x=>{
  const q=entities('material_warehouse').find(w=>w.data.quarantineFor===x.warehouseId);
  return x.role==='qc'&&q?[x,{warehouseId:q.id,role:'qc'}]:[x];
 });
 const grants=permission.validatePermissions({read:[],write:[],eventStages:[],roleAssignment:{roles:jobRoles,warehouseResponsibilities:scope}});
 sql.prepare('UPDATE app_members SET permissions=?,status=?,revision=revision+1 WHERE id=?').run(JSON.stringify(grants),status,id);
}
function seedMember(id,grants){
 const time=new Date().toISOString();
 sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,revision,created,updated) VALUES(?,?,?,'Staff','active',?,1,?,?)").run(id,id+'@test.local',id,JSON.stringify(grants),time,time);
 return {id,permissions:JSON.parse(userRow(id).permissions)};
}
(async()=>{
 identity=owner;const admin=await auth.session(),now=new Date().toISOString();
 for(const id of ['i1','i2','q1','q2','q3'])sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,revision,created,updated) VALUES(?,?,?,'Staff','active',?,1,?,?)").run(id,id+'@test.local',id,JSON.stringify({read:[],write:[],eventStages:[]}),now,now);
 const definition=name=>({revision:0,warehouseId:'',name,warehouseType:'storage',directReceiptEnabled:true,locations:['A-1-1-1'],active:true});
 await op(admin,'warehouse',definition('First'));await op(admin,'warehouse',definition('Second'));let [a,b]=entities('material_warehouse').filter(w=>!w.data.internalQuarantine);
 assert.equal(a.data.qcOwner,undefined);assert.equal(a.data.warehouseOwner,undefined);
 // The named warehouse role and the physical checkboxes are one scope, not two required pickers.
 for(const role of ['inventory','warehouse_supervisor']){
  const selected=[{warehouseId:a.id,role:'inventory'},{warehouseId:b.id,role:'inventory'}],permissions={read:[],write:[],eventStages:[],roleAssignment:{roles:[role],warehouseResponsibilities:selected}};
  const denied=await context.run(admin,()=>users.POST(request('/api/users','POST',{email:role+'@test.local',name:role,unit:'Staff',status:'active',permissions})));assert.equal(denied.status,400);assert.match((await denied.json()).error,/پرونده شخص/);
  const member=seedMember(role,permission.validatePermissions(permissions));
  assert.deepEqual(member.permissions.roleAssignment.warehouseResponsibilities,selected);assert.equal(member.permissions.warehouses,undefined);assert.equal(member.permissions.flowRoles.includes('qc'),false);
  const listed=await (await context.run(admin,()=>users.GET())).json(),roundTrip=listed.members.find(m=>m.id===member.id);assert.deepEqual(roundTrip.permissions.roleAssignment.warehouseResponsibilities,selected);
  await profile(admin,member.id,selected,'active',[role]);const row=userRow(member.id);
  for(const scope of [[],[{warehouseId:a.id,role:'qc'}]]){
   const response=await context.run(admin,()=>users.PATCH(request('/api/users','PATCH',{id:row.id,revision:row.revision,email:row.email,name:row.name,unit:'Staff',status:'active',permissions:{read:[],write:[],eventStages:[],roleAssignment:{roles:[role],warehouses:['raw'],warehouseResponsibilities:scope}}})));
   assert.equal(response.status,400,JSON.stringify(await response.json()));assert.equal(userRow(row.id).revision,row.revision,'Invalid selection never changes the account');
  }
 }
 const legacy=permission.validatePermissions({roleAssignment:{roles:['inventory'],warehouses:['raw']}});assert.equal(JSON.stringify(legacy.warehouses),'["raw"]');
 const legacyData={member:seedMember('legacy-role',legacy)};
 const legacyList=await (await context.run(admin,()=>users.GET())).json(),legacyMember=legacyList.members.find(m=>m.id===legacyData.member.id);assert.equal(JSON.stringify(legacyMember.permissions.roleAssignment.roles),'["inventory"]');assert.equal(legacyMember.permissions.roleAssignment.warehouseResponsibilities,undefined,'Reading a legacy profile must not manufacture an explicit removal');
 const legacyEdit=await context.run(admin,()=>users.PATCH(request('/api/users','PATCH',{id:legacyMember.id,revision:legacyMember.revision,email:legacyMember.email,name:'Legacy renamed',unit:'Staff',status:'active',permissions:legacyMember.permissions})));assert.equal(legacyEdit.status,200,JSON.stringify(await legacyEdit.json()));
 const migrated=permission.validatePermissions({roleAssignment:{roles:['inventory'],warehouses:['raw'],warehouseResponsibilities:[{warehouseId:a.id,role:'inventory'}]}});assert.equal(JSON.stringify(migrated.warehouses),'["raw"]','Exact warehouse assignments must not widen an existing category limit');
 const lineOnly=permission.validatePermissions({roleAssignment:{roles:['production_store_assistant'],warehouseResponsibilities:[{warehouseId:a.id,role:'inventory'}]}});assert.equal(JSON.stringify(lineOnly.warehouses),'["line"]');assert.throws(()=>permission.validatePermissions({roleAssignment:{roles:['warehouse_supervisor','service_support'],warehouseResponsibilities:[{warehouseId:a.id,role:'inventory'}]}}),/حوزه خدمات/);
 await profile(admin,'i1',[{warehouseId:a.id,role:'inventory'}],'active',['warehouse_supervisor']);await profile(admin,'i2',[{warehouseId:b.id,role:'inventory'}],'active',['inventory']);
 await profile(admin,'q1',[{warehouseId:a.id,role:'qc'}]);await profile(admin,'q3',[{warehouseId:b.id,role:'qc'}]);
 assert.ok(navigation.canOpenSection(current('q1'),'warehouse'));assert.ok(navigation.warehouseNavigation(current('q1')).operations.some(r=>r.view==='receipts'));assert.ok(!navigation.canOpenSection(current('q1'),'qms'));assert.equal(current('q1').permissions.flowRoles.includes('qc'),false);
 assert.throws(()=>permission.validatePermissions({read:[],write:[],eventStages:[],salesAgentId:'outside',salesRoles:['agent'],warehouseResponsibilities:[{warehouseId:a.id,role:'qc'}]}));
 const fields=[{key:'quality',label:'Actual quality',type:'result',unit:'',min:'',max:'',required:true}];await op(admin,'material',{revision:0,code:'11',name:'Shared filter',unit:'عدد',specs:'',fields});
 const receipt=(warehouseId,extra={})=>({warehouseId,materialId:'material:11',day:'2026-10-01',quantity:'5',supplier:'Synthetic',...extra});
 await op(current('i2'),'receipt',receipt(a.id),403);
 const first=await op(current('i1'),'receipt',receipt(a.id));let r=entities('receipt')[0];assert.equal(r.data.qcOwner,'q1');const rid=r.id;
 assert.ok(sql.prepare("SELECT id FROM duty_runs WHERE assignee='q1' AND state='open'").get());assert.ok(!sql.prepare("SELECT id FROM duty_runs WHERE assignee='q3' AND state='open'").get());
 const duties=load('lib/duties.ts'),task=sql.prepare("SELECT id,data FROM duty_runs WHERE assignee='q1' AND state='open'").get();assert.ok(duties.dutyVisible(current('q1'),JSON.parse(task.data)));assert.ok(!duties.dutyVisible(current('q3'),JSON.parse(task.data)));assert.ok((await duties.taskAccess(task.id,current('q1'))).data.sourceId===rid);await assert.rejects(()=>duties.taskAccess(task.id,current('q1'),true));
 const inbox=await context.run(current('q1'),()=>load('app/api/tasks/route.ts').GET());const inboxData=await inbox.json();assert.equal(inbox.status,200,JSON.stringify(inboxData));assert.ok(inboxData.tasks.some(t=>t.id===task.id),'Scoped QC sees the real task inbox');
 const scopeView=await (await context.run(current('q3'),()=>flow.GET())).json();assert.ok(!scopeView.entities.some(e=>e.id===rid));assert.ok(!scopeView.rows.some(e=>e.id===rid));assert.ok(!scopeView.warehouses.some(w=>w.id===a.id));assert.equal(scopeView.canFinalQC,false);
 const qc=r=>({receiptId:r.id,accepted:'5',values:{quality:'pass'},notes:'Actual inspection'});await op(current('q3'),'incoming_qc',qc(r),403);
 await profile(admin,'q2',[{warehouseId:a.id,role:'qc'}]);await op(current('i1'),'receipt',receipt(a.id));const shared=entities('receipt').find(x=>x.id!==rid);assert.deepEqual(Array.from(shared.data.qcOwners).sort(),['q1','q2']);await op(current('q3'),'incoming_qc',qc(shared),403);await op(current('q1'),'incoming_qc',qc(shared));await op(current('q2'),'incoming_qc',qc(shared),409);await op(current('i1'),'receipt',receipt(a.id,{qcOwner:'q3'}),400);
 const chosen=await op(current('i1'),'receipt',receipt(a.id,{qcOwner:'q2'}));r=entities('receipt').find(r=>r.id!==rid&&r.id!==shared.id);assert.equal(r.data.qcOwner,'q2');await op(current('q1'),'incoming_qc',qc(r),403);await op(current('q2'),'incoming_qc',qc(r));const completed=r.id;
 // Each receipt keeps its own selection even when several staff share the same warehouse role.
 assert.equal(entities('receipt').find(r=>r.id===rid).data.qcOwner,'q1');
 await profile(admin,'q1',[]);await sync();assert.equal(sql.prepare("SELECT state FROM duty_runs WHERE assignee='q1' AND template_id LIKE ?").get('material:'+rid+':%').state,'cancelled');assert.ok(!sql.prepare("SELECT id FROM duty_runs WHERE assignee='q2' AND template_id LIKE ? AND state='open'").get('material:'+rid+':%'),'Removing an explicit assignee must not silently grant another inspector');await op(current('i1'),'assign_qc',{receiptId:rid,qcOwner:'q2'});assert.ok(sql.prepare("SELECT id FROM duty_runs WHERE assignee='q2' AND template_id LIKE ? AND state='open'").get('material:'+rid+':%'));
 await op(current('q1'),'incoming_qc',qc({id:rid}),403);await op(current('q2'),'incoming_qc',qc({id:rid}));assert.equal(entities('receipt').find(r=>r.id===rid).data.qc.by,'q2');
 // No active inspector means a visible unassigned receipt, never a task broadcast.
 await profile(admin,'q2',[]);await op(current('i1'),'receipt',receipt(a.id));r=entities('receipt').find(r=>r.data.state==='pending_qc');assert.equal(r.data.qcOwner,'');assert.equal(r.data.qcAssignment,'unassigned');assert.equal(sql.prepare("SELECT COUNT(*) n FROM duty_runs WHERE template_id LIKE ? AND state='open'").get('material:'+r.id+':%').n,0);await op(current('q3'),'incoming_qc',qc(r),400);
 let view=await context.run(admin,()=>flow.GET());view=await view.json();assert.equal(view.entities.find(e=>e.id===r.id).data.canInspect,true);assert.equal(view.entities.find(e=>e.id===r.id).data.canAssignQc,true);
 await profile(admin,'q1',[{warehouseId:a.id,role:'qc'}]);await profile(admin,'q2',[{warehouseId:a.id,role:'qc'}]);await op(current('i1'),'assign_qc',{receiptId:r.id,qcOwner:'q3'},400);await op(current('i2'),'assign_qc',{receiptId:r.id,qcOwner:'q2'},403);await op(current('i1'),'assign_qc',{receiptId:r.id,qcOwner:'q2'});await op(current('q2'),'incoming_qc',qc(r));await op(admin,'assign_qc',{receiptId:r.id,qcOwner:'q1'},409);
 assert.equal(entities('receipt').find(r=>r.id===completed).data.qc.by,'q2','Earlier results keep original inspector');
 // Old direct owners are compatibility defaults; explicit profile removal overrides them.
 const oldW='warehouse:old';sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'material_warehouse',?,1,?,?)").run(oldW,JSON.stringify({name:'Old',active:true,locations:[],qcOwner:'legacy'}),now,now);sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES('legacy','legacy@test.local','Legacy','Staff','active',?,?,?)").run(JSON.stringify({read:[],write:[],eventStages:[],flowRoles:['qc']}),now,now);
 const warehouseModule=load('lib/material-warehouses.ts');let dir=await warehouseModule.warehouseDirectory();assert.ok(dir.find(w=>w.id===oldW).qcMembers.some(m=>m.id==='legacy'));await profile(admin,'legacy',[]);dir=await warehouseModule.warehouseDirectory();assert.equal(dir.find(w=>w.id===oldW).qcMembers.length,0);
 const getUsers=await context.run(admin,()=>users.GET());const userData=await getUsers.json();assert.ok(userData.warehouses.some(w=>w.id===a.id));assert.deepEqual(userData.members.find(m=>m.id==='q1').permissions.warehouseResponsibilities.map(r=>r.warehouseId),[a.id,a.data.quarantineWarehouseId]);
 const bad=userRow('q1');const badUpdate=await context.run(admin,()=>users.PATCH(request('/api/users','PATCH',{id:'q1',revision:bad.revision,name:'q1',email:bad.email,unit:'Staff',status:'active',permissions:{read:[],write:[],eventStages:[],roleAssignment:{roles:[],warehouseResponsibilities:[{warehouseId:'missing',role:'qc'}]}}})));assert.equal(badUpdate.status,409);assert.equal(userRow('q1').revision,bad.revision);
 token=(await mint('read_write')).token;const mc=await call('save_material_warehouse',{id:crypto.randomUUID(),confirmed:true,...definition('MCP no people')});assert.ok(!mc.error,JSON.stringify(mc));const guide=await call('get_user_creation_guide');assert.ok(guide.warehouseResponsibilities.some(w=>w.warehouseId===a.id));
 const mcpPermissions={read:[],write:[],eventStages:[],roleAssignment:{roles:['warehouse_supervisor'],warehouseResponsibilities:[{warehouseId:a.id,role:'inventory'},{warehouseId:b.id,role:'inventory'}]}},mcpFields={name:'MCP warehouse supervisor',email:'mcp-supervisor@test.local',unit:'Staff',status:'active',permissions:mcpPermissions,confirmed:true};
 const mcpCreated=await call('create_user',mcpFields);assert.ok(mcpCreated.error,'No account creation without a personnel dossier');
 const mcpMember=seedMember('mcp-supervisor',permission.validatePermissions(mcpPermissions));
 const narrower=[{warehouseId:b.id,role:'inventory'}];
 const mcpUpdated=await call('update_user',{...mcpFields,id:mcpMember.id,revision:1,permissions:{...mcpPermissions,roleAssignment:{roles:['warehouse_supervisor'],warehouseResponsibilities:narrower}}});
 assert.ok(mcpUpdated.error,'Account edit cannot change grants');
 assert.equal(userRow(mcpMember.id).revision,1);
 await profile(admin,mcpMember.id,narrower,'active',['warehouse_supervisor']);
 const mcpDirectory=await load('lib/material-warehouses.ts').warehouseDirectory();assert.ok(!mcpDirectory.find(w=>w.id===a.id).inventoryMembers.some(m=>m.id===mcpMember.id));assert.ok(mcpDirectory.find(w=>w.id===b.id).inventoryMembers.some(m=>m.id===mcpMember.id));assert.ok(mcpDirectory.every(w=>!w.qcMembers.some(m=>m.id===mcpMember.id)));
 await op(admin,'receipt',receipt(a.id,{qcOwner:'q1'}));const pending=entities('receipt').find(r=>r.data.state==='pending_qc'),assignArgs={id:crypto.randomUUID(),confirmed:true,receiptId:pending.id,qcOwner:'q2'};assert.ok(!(await call('assign_receipt_quality',assignArgs)).error);assert.ok((await call('assign_receipt_quality',assignArgs)).repeated);assert.equal(entities('receipt').find(r=>r.id===pending.id).data.qcOwner,'q2');
 const assistantPolicy=load('lib/assistant-policy.ts');assert.ok(assistantPolicy.assistantWriteNames.has('save_material_warehouse'));assert.equal(assistantPolicy.actionSection('assign_receipt_quality',{}),'flow');
 await profile(admin,'q2',[{warehouseId:a.id,role:'qc'}],'disabled');const inactive=await warehouseModule.warehouseDirectory();assert.ok(!inactive.find(w=>w.id===a.id).qcMembers.some(m=>m.id==='q2'));await profile(admin,'q2',[{warehouseId:a.id,role:'qc'}]);
 const finalDenied=await context.run(current('q1'),()=>load('app/api/quality/reports/route.ts').GET(request('/api/quality/reports?device=no')));assert.equal(finalDenied.status,403,'Warehouse-only QC never grants final product QC');
 const reset=load('lib/reset-contract.ts'),memberCount=sql.prepare('SELECT COUNT(*) n FROM app_members').get().n;for(const scope of ['operations','full']){sql.exec('BEGIN');for(const table of Object.keys(reset.resetTables))sql.exec('DELETE FROM '+table+' WHERE '+reset.resetWhere(table,scope));assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);assert.equal(sql.prepare('SELECT COUNT(*) n FROM app_members').get().n,memberCount);sql.exec('ROLLBACK');}
 sql.exec("UPDATE reset_control SET phase='maintenance',internal=0");await op(admin,'warehouse',definition('Frozen'),423);assert.equal(entities('material_warehouse').some(w=>w.data.name==='Frozen'),false);
 console.log('PASS warehouse profile roles: person-free definition, profile grants/clear, one/multiple/zero QC, per-receipt selection, wrong/inactive/removed roles, explicit pending reassignment vs completed history, legacy compatibility, no global QC, HTTP/MCP, reset/FK/freeze.');
})().catch(e=>{console.error(e);process.exitCode=1});
