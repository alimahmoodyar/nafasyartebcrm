function issueLabel(id){return JSON.parse(sql.prepare('SELECT payload FROM records WHERE id=?').get(id).payload).code;}
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,structuredClone,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}
const auth=load('lib/authorization.ts'),http=load('app/mcp/route.ts'),sse=load('lib/mcp/sse.ts'),tokens=load('app/api/mcp-tokens/route.ts'),configs=load('app/api/llm-config/route.ts'),secrets=load('lib/llm-secrets.ts'),catalog=load('lib/mcp/tools.ts');
const base='https://test.local';const owner={userId:'owner',email:'owner@example.com',displayName:'Owner',fullName:null};
const request=(path,method='GET',body,headers={})=>new Request(base+path,{method,headers:{origin:base,...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
const rpc=(method,params={},id=1)=>({jsonrpc:'2.0',method,params,id});
let token;
async function call(name,args={},key=token){const r=await http.POST(request('/mcp','POST',rpc('tools/call',{name,arguments:args}),key?{authorization:'Bearer '+key}:{}));assert.equal(r.status,200);const d=await r.json();if(d.result?.isError)return {error:d.result.content[0].text};return JSON.parse(d.result.content[0].text);}
async function mint(scope='read'){return (await (await tokens.POST(request('/api/mcp-tokens','POST',{name:'test',scope,days:1}))).json());}

const production=load('app/api/production/route.ts'),recordsApi=load('app/api/records/route.ts');
async function create(kind,data){const r=await recordsApi.POST(request('/api/records','POST',{kind,data}));const d=await r.json();assert.equal(r.status,201,JSON.stringify(d));return d.record;}
async function operate(b,status=200){const r=await production.POST(request('/api/production','POST',{id:crypto.randomUUID(),...b}));const d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;}

const flow=load('app/api/flow/route.ts'),templateApi=load('app/api/quality/templates/route.ts'),qualityApi=load('app/api/quality/reports/route.ts');
async function op(mode,b={},status=200,actor){if(mode==='plan'&&!b.sourcingPlanId){const sid='approved:'+b.productId;const bom=sql.prepare('SELECT * FROM bom_versions WHERE product_id=? ORDER BY version DESC LIMIT 1').get(b.productId);sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'sourcing_plan',?,1,?,?) ON CONFLICT(id) DO NOTHING").run(sid,JSON.stringify({productId:b.productId,count:1000,state:'released',approvedBy:'owner',bom:{id:bom.id}}),new Date().toISOString(),new Date().toISOString());b={...b,sourcingPlanId:sid};}if(mode==='plan'){const rid='work-study:'+b.productId;sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES('assembly-worker','assembly@test','Assembly worker','unit','active','{}','2026-01-01','2026-01-01') ON CONFLICT(id) DO NOTHING").run();for(const [eid,type,data] of [[rid,'routine_route',{productId:b.productId,partCode:'99',name:'Product',version:1,steps:[{title:'Assemble',seconds:60,allowancesIncluded:true,bom:[]}]}],['time-policy','routine_policy',{version:1,effective:'2026-01-01',restMinutes:0,setupMinutes:0,efficiencyPercent:100,lowerPercent:90,upperPercent:110}]])sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?) ON CONFLICT(id) DO NOTHING').run(eid,type,JSON.stringify(data),'2026-01-01','2026-01-01');b={...b,routeId:rid,method:'quantity',memberIds:['assembly-worker'],day:new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Tehran'}),days:1,start:'08:00',end:'08:02'};sql.prepare("UPDATE app_members SET permissions=? WHERE id='assembly-worker'").run(JSON.stringify({flowRoles:['production']}));const preview=await load('lib/finished-planning.ts').finishedPreview(b,await load('app/api/routine-production/route.ts').routineSource());b.previewKey=preview.previewKey;}if(mode==='issue'&&b.allocations)b={...b,allocations:b.allocations.map(a=>({...a,location:a.location.includes('|')?a.location:receivingFixture.id+'|'+a.location}))};// Synthetic fixture: the current shelving contract requires a warehouse-specific passport location and actual placement confirmation.
if(mode==='shelve'&&status===200){const receipt=sql.prepare("SELECT data FROM flow_entities WHERE id=? AND type='receipt'").get(b.receiptId);const materialId=JSON.parse(receipt.data).materialId;let master=sql.prepare('SELECT data,revision FROM flow_entities WHERE id=?').get(materialId),md=JSON.parse(master.data);if(md.defaultLocations?.[receivingFixture.id]!==b.location){md.defaultLocations={...md.defaultLocations,[receivingFixture.id]:b.location};sql.prepare('UPDATE flow_entities SET data=?,revision=revision+1 WHERE id=?').run(JSON.stringify(md),materialId);master=sql.prepare('SELECT data,revision FROM flow_entities WHERE id=?').get(materialId);}b={...b,materialRevision:master.revision,placed:true};}
const post=()=>flow.POST(request('/api/flow','POST',{id:crypto.randomUUID(),mode,warehouseId:receivingFixture.id,confirmed:true,...b}));const r=actor?await load('lib/mcp/context.ts').mcpActor.run(actor,post):await post();const d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;}
const entities=type=>sql.prepare('SELECT * FROM flow_entities WHERE type=? ORDER BY created,id').all(type).map(x=>({...x,data:JSON.parse(x.data)}));
const stock=(id,wh)=>sql.prepare('SELECT quantity FROM inventory_balances WHERE item_id=? AND warehouse=?').get(id,wh)?.quantity||0;
const receivingFixture=require('./helpers/receiving-warehouse.cjs')(sql);
sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES('warehouse:finished-fixture','material_warehouse',?,1,'2026-01-01','2026-01-01')").run(JSON.stringify({name:'Synthetic finished store',warehouseType:'other',directReceiptEnabled:false,locations:[],active:true}));
sql.prepare("INSERT INTO app_members(id,email,subject,name,unit,status,permissions,created,updated) VALUES('finished-fixture-member','finished-fixture@example.test','inventoryUser','Finished receiver','test','active',?,'2026-01-01','2026-01-01')").run(JSON.stringify({flowRoles:['inventory'],warehouseResponsibilities:[{warehouseId:'warehouse:finished-fixture',role:'inventory'}]}));
(async()=>{
 identity=owner;await auth.session();
 auth.checkOrigin(new Request('http://127.0.0.1:3000/api/flow',{headers:{origin:'https://company.test','x-forwarded-host':'company.test','x-forwarded-proto':'https'}}));
 assert.throws(()=>auth.checkOrigin(new Request('http://127.0.0.1:3000/api/flow',{headers:{origin:'https://evil.test','x-forwarded-host':'company.test','x-forwarded-proto':'https'}})),e=>e.status===403);
 const noApproval=await flow.POST(request('/api/flow','POST',{id:crypto.randomUUID(),mode:'plan',confirmed:true,productId:'unapproved',count:1,design:'test'}));assert.equal(noApproval.status,400);
const p=await create('product',{productionMode:'routine',code:'FLOW',name:'FlowDevice',group:'سایر تجهیزات پزشکی',model:'M',warrantyMonths:'12',status:'فعال'});
 // Planning requires an activated product, independent of the product creation workflow.
 sql.prepare("UPDATE records SET payload=json_set(payload,'$.status','فعال','$.productionMode','routine') WHERE id=?").run(p.id);
 sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES('flow-product-version','product_version',?,1,'2026-01-01','2026-01-01')").run(JSON.stringify({productId:p.id,version:1,design:'1',firmware:'',effectiveFrom:'2026-01-01'}));
 const fields=[{key:'purity',label:'Purity',type:'number',unit:'%',min:'90',max:'96',required:true}];
 const tr=await templateApi.POST(request('/api/quality/templates','POST',{productId:p.id,title:'QC',fields,previousVersion:0}));assert.equal(tr.status,201);const template=(await tr.json()).template;
 await op('material',{code:'01',name:'Part',unit:'عدد',specs:'V1',defaultLocation:'A-1-1-1',reorderPoint:'5',targetStock:'15',fields,qcOwner:'',warehouseOwner:'',procurementOwner:'',revision:0});
 await op('material',{code:'9876543',name:'P a‌rT',unit:'عدد',revision:0},409);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM flow_entities WHERE id='material:9876543'").get().n,0);
 // BOM lines now resolve an existing material passport before freezing its name/unit.
 const bomId=crypto.randomUUID();await operate({mode:'bom',id:bomId,productId:p.id,previousVersion:0,lines:[{partCode:'01',name:'Part',unit:'عدد',quantity:'2'}]});
 for(const day of ['2026-09-29','2026-09-30'])await op('receipt',{materialId:'material:01',day,quantity:'10',supplier:'Supplier',specs:'V1'});
 const [r1,r2]=entities('receipt');assert.equal(stock(r1.id,'quarantine'),10000);
 await op('shelve',{receiptId:r1.id,location:'A-1-1-1'},400);
 await op('incoming_qc',{receiptId:r1.id,accepted:'10',rejected:'0',values:{purity:'70'},notes:'bad'},400);
 await op('incoming_qc',{receiptId:r1.id,accepted:'8',values:{purity:'92'},notes:''},400);
 await op('incoming_qc',{receiptId:r1.id,accepted:'8',rejected:'2',values:{purity:'92'},notes:'2 damaged'});
 await op('incoming_qc',{receiptId:r1.id,accepted:'8',rejected:'2',values:{purity:'92'},notes:'repeat'},409);
 await op('incoming_qc',{receiptId:r2.id,accepted:'10',rejected:'0',values:{purity:'94'},notes:''});
 const shelfId=crypto.randomUUID();await op('shelve',{id:shelfId,receiptId:r1.id,location:'A-1-1-1'});await op('shelve',{id:shelfId,receiptId:r1.id,location:'A-1-1-1'});assert.equal(stock(r1.id,'raw'),8000);assert.equal(stock(r1.id,'quarantine'),2000);
 await op('shelve',{receiptId:r2.id,location:'A-1-1-1'},409);assert.equal(stock(r2.id,'quarantine'),10000);
 const mBefore=sql.prepare('SELECT data,revision FROM flow_entities WHERE id=?').get('material:01');
 const wRow=sql.prepare('SELECT data FROM flow_entities WHERE id=?').get(receivingFixture.id);const wd=JSON.parse(wRow.data);wd.locations=[...new Set([...(wd.locations||[]),'A-1-1-2'])];sql.prepare('UPDATE flow_entities SET data=? WHERE id=?').run(JSON.stringify(wd),receivingFixture.id);
 let alt=await flow.POST(request('/api/flow','POST',{id:crypto.randomUUID(),mode:'shelve',receiptId:r2.id,location:'Z-9-9-9',materialRevision:mBefore.revision,placed:true,confirmed:true}));assert.equal(alt.status,400);
 alt=await flow.POST(request('/api/flow','POST',{id:crypto.randomUUID(),mode:'shelve',receiptId:r2.id,location:'A-1-1-2',materialRevision:mBefore.revision,placed:true,confirmed:true}));assert.equal(alt.status,200,await alt.text());assert.equal(sql.prepare('SELECT data FROM flow_entities WHERE id=?').get('material:01').data,mBefore.data);
 // Exercise placement against the real QC, receipt and stock endpoints.
 await op('material',{code:'98101',name:'Split fixture',unit:'کیلوگرم',specs:'V1',fields,qcOwner:'',warehouseOwner:'',procurementOwner:'',revision:0});
 const materialId='material:98101', bins=['B-1-1-1','B-1-1-2'];
 wd.locations.push(...bins);
 sql.prepare('UPDATE flow_entities SET data=? WHERE id=?').run(JSON.stringify(wd),receivingFixture.id);
 const read=id=>JSON.parse(sql.prepare('SELECT data FROM flow_entities WHERE id=?').get(id).data);
 const rev=id=>sql.prepare('SELECT revision FROM flow_entities WHERE id=?').get(id).revision;
 await op('material_location',{materialId,revision:rev(materialId),location:bins[0],locationNote:'upper shelf'});
 assert.equal(read(materialId).defaultLocationNotes[receivingFixture.id],'upper shelf');
 await op('receipt',{materialId,day:'2026-10-01',quantity:'10',supplier:'Supplier',specs:'V1'});
 const receiptId=entities('receipt').find(r=>r.data.materialId===materialId).id;
 await op('incoming_qc',{receiptId,accepted:'8',rejected:'2',values:{purity:'94'},notes:'2 damaged'});
 const rows=[{location:bins[0],quantity:'5.125',note:'front'},{location:bins[1],quantity:'2.875',note:'back'}];
 const shelfBody={mode:'shelve',receiptId,materialRevision:rev(materialId),placed:true,confirmed:true};
 async function place(placements,status,id=crypto.randomUUID()){
  const res=await flow.POST(request('/api/flow','POST',{...shelfBody,id,placements}));
  assert.equal(res.status,status,await res.text());
 }
 for(const quantity of ['2.874','2.876','0','-1'])await place([rows[0],{...rows[1],quantity}],400);
 await place([rows[0],{...rows[1],location:bins[0]}],400);
 await place([rows[0],{...rows[1],location:'A-1-1-2'}],409);
 assert.equal(stock(receiptId,'quarantine'),10000);
 assert.equal(stock(receiptId,'raw'),0);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM flow_slots WHERE batch_id=?').get(receiptId).n,0);
 const placementId=crypto.randomUUID();
 await place(rows,200,placementId);
 await place(rows,200,placementId);
 const saved=read(receiptId).placementConfirmation;
 assert.equal(saved.defaultLocationNote,'upper shelf');
 assert.deepEqual(saved.placements.map(p=>[p.location,p.quantity,p.note]),[[bins[0],5125,'front'],[bins[1],2875,'back']]);
 assert.deepEqual(sql.prepare('SELECT quantity FROM flow_slots WHERE batch_id=? ORDER BY location').all(receiptId).map(r=>r.quantity),[5125,2875]);
 assert.equal(stock(receiptId,'quarantine'),2000);
 assert.equal(stock(receiptId,'raw'),8000);
 if(process.argv.includes('--placement-only')){
  const viewer={userId:'inventoryUser',email:'inventory@example.test',name:'Inventory',isAdmin:false,permissions:{read:['batch'],write:['batch'],eventStages:[],flowRoles:['inventory']}};
  await op('remove_test_stock',{batchId:receiptId,previewOnly:true},403,viewer);
  sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES('fixture-removal-link','request',?,1,'2026-01-01','2026-01-01')").run(JSON.stringify({allocations:[{batchId:receiptId}]}));
  await op('remove_test_stock',{batchId:receiptId,previewOnly:true},409);
  sql.prepare("DELETE FROM flow_entities WHERE id='fixture-removal-link'").run();
  const preview=await op('remove_test_stock',{batchId:receiptId,previewOnly:true});
  assert.equal(preview.quantity,10000);
  assert.equal(stock(receiptId,'raw'),8000);
  const removal={batchId:receiptId,code:preview.code,revision:preview.revision,balances:preview.balances,reason:'fixture cleanup'};
  await op('remove_test_stock',{...removal,confirmed:false},409);
  await op('remove_test_stock',{...removal,balances:[]},409);
  const operationId=crypto.randomUUID();
  await op('remove_test_stock',{...removal,id:operationId});
  await op('remove_test_stock',{...removal,id:operationId});
  assert.equal(stock(receiptId,'raw'),0);
  assert.equal(stock(receiptId,'quarantine'),0);
  assert.equal(stock(r2.id,'raw'),10000);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM flow_slots WHERE batch_id=?').get(receiptId).n,0);
  assert.equal(read(receiptId).state,'test_stock_removed');
  assert.equal(read(receiptId).testStockRemoval.reason,'fixture cleanup');
  assert.equal(read(materialId).name,'Split fixture');
  console.log('PASS: approved split placement and confirmed test stock removal with audit, isolated balances and retry');
  return;
 }
 await operate({mode:'move',batchId:r1.id,from:'raw',to:'line',quantity:'1'},400);
 const req=crypto.randomUUID();await op('request',{id:req,materialId:'material:01',quantity:'10',notes:'daily'});
 const expectedIssue=[{batchId:r1.id,location:'A-1-1-1',quantity:'8'},{batchId:r2.id,location:'A-1-1-2',quantity:'2'}];
 await op('issue',{requestId:req,allocations:expectedIssue},400);
 await op('issue',{requestId:req,allocations:expectedIssue.map(row=>({...row,scannedCode:issueLabel(r2.id)}))},400);
 assert.equal(stock(r1.id,'raw'),8000);assert.equal(stock(r1.id,'transit'),0);
 await op('issue',{requestId:req,allocations:[{batchId:r2.id,scannedCode:issueLabel(r2.id),location:'A-1-1-2',quantity:'10'}],reason:''},400);
 await op('issue',{requestId:req,allocations:[{batchId:r1.id,scannedCode:issueLabel(r1.id),location:'A-1-1-1',quantity:'8'},{batchId:r2.id,scannedCode:issueLabel(r2.id),location:'A-1-1-2',quantity:'2'}],reason:''});assert.equal(stock(r1.id,'line'),0,'issued stock is unavailable to production before receipt confirmation');assert.equal(stock(r1.id,'transit'),8000);assert.equal(stock(r2.id,'transit'),2000);assert.equal(entities('request').find(x=>x.id===req).data.state,'awaiting_line_receipt');
 const inventoryUser={userId:'inventoryUser',email:'inventory@test.local',name:'Inventory',isAdmin:false,permissions:{read:[],write:[],eventStages:[],flowRoles:['inventory'],warehouses:['raw']}};await op('confirm_line_receipt',{requestId:req,notes:'received'},403,inventoryUser);await op('issue',{requestId:req,allocations:[{batchId:r1.id,scannedCode:issueLabel(r1.id),location:'A-1-1-1',quantity:'8'},{batchId:r2.id,scannedCode:issueLabel(r2.id),location:'A-1-1-2',quantity:'2'}]},409);
 await op('confirm_line_receipt',{requestId:req,notes:'received'});assert.equal(entities('request').find(x=>x.id===req).data.state,'issued');assert.equal(entities('request').find(x=>x.id===req).data.receivedBy,'Owner');assert.equal(stock(r1.id,'transit'),0);assert.equal(stock(r1.id,'line'),8000);assert.equal(stock(r2.id,'line'),2000);await op('confirm_line_receipt',{requestId:req,notes:''},409);
 await op('capacity',{productId:p.id,capacity:2,smallLabels:3,revision:0});
 await op('plan',{productId:p.id,count:3,design:'1',reason:''},400);
 await op('plan',{productId:p.id,count:2,design:'1',reason:''});const builds=entities('build');assert.equal(builds.length,2);assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM serial_reservations').get().n,2);
 await op('build',{deviceId:builds[0].id,allocations:[{batchId:r1.id,quantity:'2'}]},400);
 await op('assign',{deviceIds:builds.map(x=>x.id),assembler:'Assembler 1',reason:''},400);
 await op('prepare',{deviceId:builds[0].id,allocations:[{batchId:r1.id,quantity:'1'}],notes:''},400);
 const before=stock(r1.id,'line');await op('prepare',{deviceId:builds[0].id,allocations:[{batchId:r1.id,quantity:'100'}],notes:'test deficit'},409);assert.equal(stock(r1.id,'line'),before);
 await op('prepare',{deviceId:builds[0].id,allocations:[{batchId:r1.id,quantity:'1'},{batchId:r2.id,quantity:'1'}],notes:'split batch technical reason'});assert.equal(stock(r1.id,'line'),8000);
 await op('build',{deviceId:builds[0].id,allocations:[{batchId:r1.id,quantity:'1'},{batchId:r2.id,quantity:'1'}]},400);
 async function qc(verdict,value,did=builds[0].id){const r=await qualityApi.POST(request('/api/quality/reports','POST',{requestId:crypto.randomUUID(),deviceId:did,templateId:template.id,verdict,values:{purity:value},cause:'part',notes:'inspection'}));assert.equal(r.status,201,JSON.stringify(await r.json()));}
 await qc('fail','70');await op('repair',{deviceId:builds[0].id,oldBatchId:r1.id,newBatchId:r2.id,quantity:'1',reason:'bad part',cause:'part'});assert.equal(stock(r1.id,'nonconforming'),1000);assert.equal(stock(r2.id,'line'),2000);
 await qc('pass','94');assert.equal(entities('finaltest').length,2);assert.equal(entities('repair').length,1);assert.equal(entities('finaltest')[0].data.verdict,'fail');
 const equipmentId=crypto.randomUUID();sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'asset_item',?,1,?,?)").run(equipmentId,JSON.stringify({code:'EQUIP-FLOW',name:'Synthetic assembly equipment',assetKind:'machine',productIds:[p.id],cavities:1,meters:{hours:0,cycles:0},useState:'available',lifecycle:'active'}),new Date().toISOString(),new Date().toISOString());
 const finalize={assetIds:[equipmentId],id:crypto.randomUUID(),deviceId:builds[0].id,allocations:[{batchId:r2.id,quantity:'2'}],notes:''};await op('build',finalize);await op('build',finalize);assert.equal(stock(r2.id,'line'),0);assert.equal(JSON.parse(sql.prepare('SELECT data FROM flow_entities WHERE id=?').get(equipmentId).data).meters.cycles,1,'equipment counted once inside final-build transaction');
 await op('reject',{batchId:r1.id,quantity:'1',reason:'visual defect'});assert.equal(stock(r1.id,'line'),6000);assert.equal(stock(r1.id,'nonconforming'),2000);
 await op('prepare',{deviceId:builds[1].id,allocations:[{batchId:r1.id,quantity:'2'}],notes:''});await qc('pass','93',builds[1].id);await qc('fail','70',builds[1].id);await op('build',{deviceId:builds[1].id,allocations:[{batchId:r1.id,quantity:'2'}],notes:''},400);await qc('pass','93',builds[1].id);
 const finalize2={deviceId:builds[1].id,allocations:[{batchId:r1.id,quantity:'2'}],notes:''};await op('build',finalize2);
 const fulfillment=load('app/api/fulfillment/route.ts');
 async function finish(mode,b={},status=200,actor){if(mode==='receive'&&status===200)b={...b,scannedCodes:b.deviceIds.map(id=>JSON.parse(sql.prepare('SELECT payload FROM records WHERE id=?').get(id).payload).code)};const req=()=>fulfillment.POST(request('/api/fulfillment','POST',{id:crypto.randomUUID(),mode,warehouseId:'warehouse:finished-fixture',confirmed:true,...b}));const r=actor?await load('lib/mcp/context.ts').mcpActor.run(actor,req):await req();const d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;}
 const actor=(role,warehouses=[])=>({userId:role+'User',email:role+'@test.local',name:role,isAdmin:false,permissions:{read:[],write:[],eventStages:[],flowRoles:[role],warehouses}});
 const wh=actor('inventory',['finished']),noWh=actor('inventory',['raw']),salesActor=actor('sales'),prod=actor('production'),log=actor('logistics');
 const handoff={id:crypto.randomUUID(),deviceIds:builds.map(x=>x.id),packaged:true,notes:''};
 await finish('handoff',handoff,400,prod); // cannot claim unprinted serials
 await op('print',{planId:entities('plan')[0].id,notes:'physical print requested'});
 const configureFinished=categories=>sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.stockCategories',json(?)) WHERE id='warehouse:finished-fixture'").run(JSON.stringify(categories));
 configureFinished(['part','raw']);
 await finish('handoff',handoff,400,prod);
 configureFinished(['raw','finished']);
 await finish('handoff',handoff,200,prod);await finish('handoff',handoff,200,prod);
 assert.equal(stock(builds[0].id,'finished'),0);assert.equal(stock(r1.id,'line'),4000);
 await finish('receive',{handoffId:handoff.id,deviceIds:[builds[0].id],notes:'partial delivery'},403,noWh);
 await finish('receive',{handoffId:handoff.id,deviceIds:[builds[0].id],notes:''},400,wh);
 const receive={id:crypto.randomUUID(),handoffId:handoff.id,deviceIds:[builds[0].id],notes:'partial delivery'};await finish('receive',receive,200,wh);await finish('receive',receive,200,wh);assert.equal(stock(builds[0].id,'finished'),1000);
 await finish('receive',{handoffId:handoff.id,deviceIds:[builds[0].id],notes:'again'},409,wh);
 const agentId=crypto.randomUUID(),salesOrderId=crypto.randomUUID(),seedAt=new Date().toISOString();
 for(const [eid,type,data] of [[agentId,'sales_agent',{name:'Representative',kind:'representative',address:'Profile address',phone:'123',active:true}],[salesOrderId,'sales_order',{agentId,state:'approved',recipient:{name:'Stale name',address:'Stale address',phone:'999'},lines:[{productId:p.id,quantity:100}]}]])sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(eid,type,JSON.stringify(data),seedAt,seedAt);
 await finish('party',{name:'Duplicate destination',kind:'representative',address:'Test city'},403,salesActor);
 await finish('reserve',{productId:p.id,partyId:agentId,count:1,deviceIds:[],notes:''},400,salesActor);

 await finish('reserve',{productId:p.id,salesOrderId,count:2,deviceIds:[],notes:''},409,salesActor);
 const saleId=crypto.randomUUID();await finish('reserve',{id:saleId,productId:p.id,salesOrderId,count:1,deviceIds:[],notes:''},200,salesActor);
 assert.equal(entities('sale').find(x=>x.id===saleId).data.recipient.address,'Profile address');assert.equal(entities('party').length,0);
 const profileSnapshot=entities('sale').find(x=>x.id===saleId).data.recipient;sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.address','Changed later'),revision=revision+1 WHERE id=?").run(agentId);assert.equal(entities('sale').find(x=>x.id===saleId).data.recipient.address,profileSnapshot.address);

 await finish('reserve',{productId:p.id,salesOrderId,count:1,deviceIds:[builds[0].id],notes:''},409,salesActor); // cannot double reserve
 assert.equal(stock(builds[0].id,'finished'),1000); // reservation is not exit
 await finish('receive',{handoffId:handoff.id,deviceIds:[builds[1].id],notes:''},200,wh);
 const carrierId=crypto.randomUUID(),now=new Date().toISOString();sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,revision,created,updated) VALUES(?,?,?,'تدارکات','active',?,?,1,?,?)").run(carrierId,'carrier@example.com','Carrier',log.userId,JSON.stringify(log.permissions),now,now);
 const dispatch={id:crypto.randomUUID(),saleId,deviceIds:[builds[0].id],carrierId,handedOver:true,reason:'physical handover',receiptReference:'R1'};
 await finish('dispatch',dispatch,403,salesActor);await finish('pack',{saleId,deviceIds:[builds[0].id],senderName:'Synthetic company',senderPhone:'02100000000',senderCity:'Synthetic city',senderAddress:'Synthetic address',recipientCity:'Synthetic destination'},200,wh);await finish('dispatch',{...dispatch,handedOver:false},400,wh);
 await finish('dispatch',dispatch,200,wh);await finish('dispatch',dispatch,200,wh);assert.equal(stock(builds[0].id,'finished'),0);assert.equal(stock(builds[0].id,'in_transit'),1000);assert.equal(entities('build').find(x=>x.id===builds[1].id).data.state,'finished');
 await finish('cancel_sale',{saleId,reason:'too late'},400,salesActor);
 const linkedSale=entities('sale').find(s=>s.id===saleId).data;
 assert.ok(linkedSale.transportId);
 const pickup={saleId,packageId:linkedSale.shippingPackages[0].id,confirmed:true,deviceIds:[builds[0].id],notes:'received',
  checklist:{packagesChecked:true,itemsChecked:true,documentsChecked:true,conditionChecked:true}};
 await finish('acknowledge',pickup,400,log);
 await finish('pickup_package',pickup,403,{...log,userId:'wrongCarrier'});
 await finish('pickup_package',{...pickup,checklist:undefined},400,log);
 assert.equal(entities('transport').find(m=>m.id===linkedSale.transportId).data.state,'assigned');
 await finish('pickup_package',pickup,200,log);
 assert.equal(entities('transport').find(m=>m.id===linkedSale.transportId).data.state,'collected');
 assert.deepEqual(entities('sale').find(s=>s.id===saleId).data.acknowledgedDeviceIds,[builds[0].id]);
 // Keep the historical unlinked dispatch contract covered independently.
 const legacySaleId=crypto.randomUUID();
 sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'sale',?,1,?,?)").run(legacySaleId,JSON.stringify({...linkedSale,transportId:undefined,dispatchBatchId:legacySaleId}),now,now);
 await finish('acknowledge',{saleId:legacySaleId,notes:''},403,{...log,userId:'wrongCarrier'});await finish('acknowledge',{saleId:legacySaleId,deviceIds:[builds[0].id],notes:'received'},200,log);
 const cancelled=crypto.randomUUID();await finish('reserve',{id:cancelled,productId:p.id,salesOrderId,count:1,deviceIds:[builds[1].id],notes:''},200,salesActor);await finish('cancel_sale',{saleId:cancelled,reason:'customer cancelled'},200,salesActor);assert.equal(entities('build').find(x=>x.id===builds[1].id).data.state,'finished');
 assert.equal(stock(r1.id,'line'),4000);assert.equal(stock(r2.id,'line'),0); // no double consumption at warehouse receipt or dispatch
 const outsider=await load('lib/mcp/context.ts').mcpActor.run({...log,userId:'wrongCarrier'},()=>fulfillment.GET());assert.equal((await outsider.json()).sales.length,0);
 token=(await mint('read')).token;assert.ok(!(await call('get_fulfillment')).error);assert.ok((await call('reserve_finished_sale',{id:crypto.randomUUID(),salesOrderId,productId:p.id,count:1,deviceIds:[],notes:'',confirmed:true})).error);
 token=(await mint('read_write')).token;const mcpSale=crypto.randomUUID();assert.ok(!(await call('reserve_finished_sale',{id:mcpSale,salesOrderId,productId:p.id,count:1,deviceIds:[],notes:'',confirmed:true})).error);assert.ok(!(await call('cancel_finished_sale',{id:crypto.randomUUID(),saleId:mcpSale,reason:'MCP test',confirmed:true})).error);
 const raceBodies=[1,2].map(()=>({id:crypto.randomUUID(),mode:'reserve',salesOrderId,productId:p.id,count:1,deviceIds:[builds[1].id],notes:''}));const race=await Promise.all(raceBodies.map(b=>fulfillment.POST(request('/api/fulfillment','POST',b))));assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 console.log('Fulfillment passed: pre-QC materials, print gate, partial receipt, warehouse scope, reservation collision, packed serial integrity, physical dispatch, idempotency, carrier-only acknowledgment, cancellation, no double consumption.');
 await op('supply',{materialId:'material:01',quantity:'5',notes:'planned need'},400);await op('supply',{materialId:'material:01',quantity:'5',notes:'duplicate'},400);assert.equal(entities('supply').length,0);
 assert.equal((await flow.GET()).status,200);
 const worker={userId:'worker',email:'worker@example.com',name:'Worker',isAdmin:false,permissions:{read:['batch'],write:['batch'],eventStages:[],flowRoles:['production']}};
 const denied=await load('lib/mcp/context.ts').mcpActor.run(worker,()=>flow.POST(request('/api/flow','POST',{id:crypto.randomUUID(),mode:'incoming_qc',receiptId:r1.id,accepted:'8',rejected:'2',values:{purity:'92'},notes:'not authorized'})));assert.equal(denied.status,403);

 const mismatch={materialId:'material:01',day:'2026-10-05',quantity:'95',invoiceQuantity:'100',supplier:'Supplier',purchase:'INV-100',specs:'V1'};
 await op('receipt',mismatch,400);
 await op('receipt',{...mismatch,discrepancyNotes:'Warehouse counted five fewer items'});
 const counted=entities('receipt').find(r=>r.data.quantityCheck?.invoiceQuantity===100000);
 assert.equal(counted.data.quantityCheck.invoiceDifference,-5000);assert.equal(stock(counted.id,'quarantine'),95000);
 await op('incoming_qc',{receiptId:counted.id,accepted:'96',values:{purity:'92'},notes:'over actual'},400);
 await op('incoming_qc',{receiptId:counted.id,accepted:'-1',values:{purity:'92'},notes:'negative'},400);
 const inspect={id:crypto.randomUUID(),receiptId:counted.id,accepted:'90',values:{purity:'92'},notes:'Five quality defects'};
 await op('incoming_qc',inspect);await op('incoming_qc',inspect);
 const result=entities('receipt').find(r=>r.id===counted.id);assert.equal(result.data.accepted,90000);assert.equal(result.data.rejected,5000);assert.equal(result.data.quantityCheck.invoiceDifference,-5000);
 await op('shelve',{receiptId:counted.id,location:'Q-9-1-1'});assert.equal(stock(counted.id,'raw'),90000);assert.equal(stock(counted.id,'quarantine'),5000);
 await op('receipt',{materialId:'material:01',day:'2026-10-05',quantity:'0.375',invoiceQuantity:'0.400',discrepancyNotes:'Measured shortage',supplier:'Supplier',specs:'V1'});
 const fractional=entities('receipt').find(r=>r.data.quantity===375);await op('incoming_qc',{receiptId:fractional.id,accepted:'0',values:{purity:'70'},notes:'All failed'});assert.equal(entities('receipt').find(r=>r.id===fractional.id).data.rejected,375);
 console.log('Actual receipt 95 / invoice 100 / accepted 90: shortage 5, QC reject 5; limits, full rejection, decimals and replay passed');
 // Set and pair quantities remain in their exact own unit through master and receipt snapshots.
 for(const [code,sourceUnit,unit] of [['9401','ست','ست'],['9402','جفت','جفت'],['9403','سانتی متر','سانتی‌متر']]){
  const master={code,name:'Unit fixture '+code,unit:sourceUnit,specs:'',defaultLocation:'',reorderPoint:'0',targetStock:'0',fields,qcOwner:'',warehouseOwner:'',procurementOwner:'',revision:0};
  await op('material',master);assert.equal(entities('material').find(m=>m.data.code===code).data.unit,unit);
  await op('material',{...master,revision:1,unit:'عدد'},400);assert.equal(entities('material').find(m=>m.data.code===code).revision,1,'unit immutable after creation');
  await op('receipt',{materialId:'material:'+code,day:'2026-10-05',quantity:'1.25',supplier:'Supplier'});
  const receipt=entities('receipt').find(r=>r.data.materialId==='material:'+code);
  const batch=JSON.parse(sql.prepare('SELECT payload FROM records WHERE id=?').get(receipt.id).payload);
  assert.equal(batch.unit,unit);assert.equal(batch.quantity,'1.25');assert.equal(stock(receipt.id,'quarantine'),1250,'pairs and sets are not multiplied into units');
 }
 await op('material',{code:'9404',name:'Invalid',unit:'کارتن',reorderPoint:'0',targetStock:'0',fields},400);
 assert.equal(entities('material').some(m=>m.data.code==='9404'),false);
 const unitMcp=await call('save_material_master',{id:crypto.randomUUID(),code:'9405',name:'MCP pair',kind:'raw',unit:'جفت',specs:'',fields,revision:0,confirmed:true});assert.ok(!unitMcp.error,JSON.stringify(unitMcp));
 assert.equal(entities('material').find(m=>m.data.code==='9405').data.unit,'جفت');
 console.log('Set/pair units passed: HTTP and MCP master, immutable unit, receipt quantity and canonical centimetre spelling.');

 await op('material',{code:'9499',name:'Awaiting technical criteria',kind:'raw',unit:'عدد',specs:'',fields:[],revision:0});
 await op('receipt',{materialId:'material:9499',day:'2026-10-05',quantity:'3',supplier:'Supplier'});
 const waiting=entities('receipt').find(r=>r.data.materialId==='material:9499');
 assert.equal(waiting.data.state,'awaiting_qc_template');assert.equal(stock(waiting.id,'quarantine'),3000);assert.equal(stock(waiting.id,'raw'),0);
 await op('incoming_qc',{receiptId:waiting.id,accepted:'3',values:{},notes:'No template'},400);
 await op('material',{code:'9499',name:'Awaiting technical criteria',kind:'raw',unit:'عدد',specs:'',fields,revision:1});
 const activated=entities('receipt').find(r=>r.id===waiting.id);assert.equal(activated.data.state,'pending_qc');assert.deepEqual(activated.data.fields,fields.map(f=>({...f,textGuide:f.textGuide||''})));assert.equal(activated.data.materialRevision,2);
 console.log('Missing QC template: receipt quarantined, QC blocked, technical form activation preserves lot/count and activates QC.');
 identity=null;assert.equal((await flow.GET()).status,401);
 const suggest=load('lib/material-flow.ts').suggestion,sm={id:'suggest-material',data:{code:'S',unit:'عدد'}},sr={id:'suggest-batch',data:{batchId:'suggest-batch',materialId:'suggest-material',state:'pending_qc',accepted:0}},sb=[{item_id:'suggest-batch',warehouse:'quarantine',quantity:5000}],sd=[{data:{state:'planned',bomId:'suggest-bom'}}],sBoms=[{id:'suggest-bom',lines:JSON.stringify([{partCode:'S',unit:'عدد',quantity:'4'}])}];
 let sg=suggest(sm,sb,[sr],sd,sBoms);assert.equal(sg.pending,5000);assert.equal(sg.proposed,0);assert.equal(sg.available,-4000,'Pending only covers purchasing, never consumable availability');
 sr.data.state='awaiting_warehouse';sr.data.accepted=3000;sg=suggest(sm,sb,[sr],sd,sBoms);assert.equal(sg.pending,3000);assert.equal(sg.proposed,1000);
 sr.data.state='stored';sb[0].quantity=2000;sb.push({item_id:'suggest-batch',warehouse:'raw',quantity:3000});sg=suggest(sm,sb,[sr],sd,sBoms);assert.equal(sg.pending,0);assert.equal(sg.total,3000);assert.equal(sg.proposed,1000);
 console.log('Material flow passed: partial incoming QC, quarantine, slot conflicts, FIFO/split batches, idempotency, role checks, serial capacity, assembler, stock rollback, actual consumption, repair and retained retest, independent procurement disabled.');
})().catch(e=>{console.error(e);process.exit(1)});
