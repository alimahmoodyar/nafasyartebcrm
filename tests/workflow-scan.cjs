const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
let beforeBatch=null;
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){if(beforeBatch){const hook=beforeBatch;beforeBatch=null;hook();}sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let barcodeModule=null;let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='@bwip-js/generic')return barcodeModule;if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,structuredClone,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}







const ctx=load('lib/mcp/context.ts').mcpActor,api=load('app/api/workflow-scan/route.ts');
const all=load('lib/permissions.ts').allPermissions,admin={userId:'owner',name:'Owner',isAdmin:true,permissions:all};let user=admin;
const entity=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),'2026-11-13','2026-11-13');
const record=(id,kind,payload)=>sql.prepare('INSERT INTO records(id,kind,payload,created) VALUES(?,?,?,?)').run(id,kind,JSON.stringify(payload),'2026-11-13');
function actor(id,p){const u={userId:'local:'+id,name:id,isAdmin:false,permissions:{read:[],write:[],eventStages:[],...p}};sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES(?,?,?,'test','active',?,?,?)").run(id,id+'@example.test',id,JSON.stringify(u.permissions),'2026-11-13','2026-11-13');return u;}
const snapshot=()=>JSON.stringify(sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({name})=>[name,sql.prepare('SELECT * FROM "'+name+'" ORDER BY rowid').all()]));
async function scan(code,status=200,workspace=''){const before=snapshot(),r=await ctx.run(user,()=>api.GET(new Request('https://test.local/api/workflow-scan?'+new URLSearchParams({code,workspace})))),d=await r.json();assert.equal(r.status,status,JSON.stringify(d));assert.equal(snapshot(),before,'Resolution never writes');assert.match(r.headers.get('cache-control'),/no-store/);return d;}
(async()=>{
 const wh=require('./helpers/receiving-warehouse.cjs')(sql),inv=actor('inv',{flowRoles:['inventory'],warehouses:['raw','quarantine','finished'],warehouseResponsibilities:[{warehouseId:wh.id,role:'inventory'}]}),other=actor('other',{flowRoles:['inventory'],warehouses:['raw','quarantine','finished'],warehouseResponsibilities:[]}),qc={userId:'local:'+wh.qcId,name:'QC',isAdmin:false,permissions:JSON.parse(sql.prepare('SELECT permissions FROM app_members WHERE id=?').get(wh.qcId).permissions)},driver=actor('driver',{transportRoles:['driver']}),outsider=actor('outsider',{serviceAgentId:'foreign',serviceRoles:['agent'],serviceDomains:['home']}),support=actor('support',{serviceRoles:['intake','support'],serviceDomains:['home']});
 const code='11100001-14050822-001';record('batch','batch',{code,part:'Valve'});entity('batch','receipt',{batchId:'batch',materialId:'mat',warehouseId:wh.id,quarantineWarehouseId:wh.quarantineId,state:'pending_qc',fields:[{key:'x',label:'check'}],quantity:1000});sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES('b','batch','quarantine',1000)").run();
 user=inv;assert.equal((await scan(code)).actions[0].id,'warehouse');user=qc;assert.equal((await scan(code)).actions[0].id,'qc');user=other;await scan(code,404);user=outsider;await scan(code,404);user=admin;assert.equal((await scan(code)).actions.length,2);
 user=inv;const rich=load('lib/batch-qr.ts').batchQrText({id:'batch',data:{code}},'https://test.local');assert.equal((await scan(rich)).kind,'batch');await scan(rich.replace(code,'11100001-14050822-002'),400);await scan('NAFASYAR-RETURN/1:bad',400);await scan('NAFASYAR-DEVICE/99:X',400);await scan('',400);await scan('x'.repeat(3001),400);
 entity('old','receipt',{identityHistory:[{from:{code:'11100001-14050822-999'}}]});await scan('11100001-14050822-999',410);await scan('11100001-14050822-888',404);
 const unknown=await scan('https://supplier.test/ref/123');assert.equal(unknown.kind,'unknown');assert.match(unknown.actions[0].target,/external-receipt/);user=other;await scan('supplier-123',404);user=driver;await scan('supplier-123',404);user=outsider;await scan('supplier-123',404);
 user=inv;
 const {exhibitionCardPath,exhibitionVCard,defaultExhibitionContact}=load('lib/exhibition-contract.ts');
 const exhibitionPath=exhibitionCardPath('event-'+crypto.randomUUID(),crypto.randomUUID());
 for(const code of ['https://test.local'+exhibitionPath,exhibitionVCard(defaultExhibitionContact)]){
  assert.match((await scan(code,400)).error,/دوربین گوشی/);
 }
 user=support;const device=load('lib/service-device-contract.ts').serviceDeviceQr('NF-01');assert.match((await scan(device)).actions[0].target,/serial/);entity('case','as_case',{domain:'home',agentId:'',serial:'NF-01',state:'received',customer:'Private customer'});assert.equal((await scan(device)).actions[0].target,'service-office:case:case');user=inv;await scan(device,404);await scan('NF-01',404);
 record('dev','device',{code:'NF-02',model:'Model'});entity('handoff','handoff',{warehouseId:wh.id,deviceIds:['dev'],pending:['dev'],received:[],state:'pending'});assert.match((await scan(load('lib/service-device-contract.ts').serviceDeviceQr('NF-02'))).actions[0].target,/handoff/);user=other;await scan('NF-02',404);
 const line=actor('line-manager',{flowRoles:['production']});
 const lineWorkspace='line-manager';
 record('device:NF-LINE','device',{code:'NF-LINE'});
 entity('device:NF-LINE','build',{workflowVersion:3,state:'planned'});
 user=line;await scan('NF-LINE',403,lineWorkspace);
 entity('member-role-assignment:line-manager','member_role_assignment',{bindings:[{profileId:lineWorkspace}]});
 const lineQr=load('lib/service-device-contract.ts').serviceDeviceQr('NF-LINE');
 const lineTarget=(serial,view)=>load('lib/warehouse-workspace.ts').warehouseTarget(view==='builds'?'flow':'fulfillment',serial,view);
 record('product:six','product',{code:'P6'});
 record('device:123987','device',{code:'123987',product:'product:six'});
 entity('device:123987','build',{workflowVersion:3,state:'planned'});
 record('fw:six','firmware',{});
 sql.exec(`INSERT INTO serial_runs VALUES('six','product:six','op','today','{"serialGeneration":"HN-SWD-2"}','now');
 INSERT INTO serial_reservations VALUES('123987','six','product:six');
 INSERT INTO firmware_files VALUES('fw:six','k6','f.hex',10,'h6','now','t');
 INSERT INTO board_station_jobs(body,firmware_id,file_hash,operator,issued_at,expires,ticket_hash,uid,code,recorded_at,protocol,activation_key)
 VALUES('123987','fw:six','h6','op',1,2,'six','0102030405060708090a0b0c','1239875087',1,'HN-SWD-2','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb')`);
 const printed=(await load('lib/registered-board.ts').deviceLabels(db,'https://test.local',['123987'])).get('123987');
 assert.equal((await scan(printed,200,lineWorkspace)).actions[0].target,lineTarget('device:123987','builds'));
 await scan(printed+'0',404,lineWorkspace);
 assert.equal((await scan(lineQr,200,lineWorkspace)).actions[0].target,lineTarget('device:NF-LINE','builds'));
 await scan('NF-NOT-REGISTERED',404,lineWorkspace);
 sql.prepare("UPDATE flow_entities SET data=json_patch(data,?) WHERE id='device:NF-LINE'").run(JSON.stringify({state:'assembled',lineReceived:true,materialsConsumed:true,latestQc:{verdict:'pass'}}));
 assert.equal((await scan('NF-LINE',200,lineWorkspace)).actions[0].target,lineTarget('device-handoff:device:NF-LINE','handoff-receive'));
 user=admin;await scan(lineQr,403,lineWorkspace);
 const centralWorkspace='central-store';
 user=inv;await scan(code,403,centralWorkspace);
 entity('member-role-assignment:inv','member_role_assignment',{bindings:[{profileId:centralWorkspace,warehouseIds:[wh.id]}]});
 const idleBatch=await scan(code,200,centralWorkspace);
 assert.deepEqual(idleBatch.actions,[]);
 assert.equal(idleBatch.passport.name,'Valve');
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.state','awaiting_warehouse') WHERE id='batch'").run();
 const placement=await scan(code,200,centralWorkspace);
 assert.equal(placement.actions[0].target,load('lib/warehouse-workspace.ts').warehouseTarget('flow','batch','shelving'));
 entity('return-scan','line_return',{batchId:'batch',warehouseId:wh.id,state:'pending'});
 entity('unrelated-return-scan','line_return',{batchId:'batch',warehouseId:'out-of-scope',state:'pending'});
 assert.deepEqual((await scan(code,200,centralWorkspace)).actions.map(a=>a.id),['batch:shelve','return-scan:return']);
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.state','shelved') WHERE id='batch'").run();
 assert.equal((await scan(code,200,centralWorkspace)).actions[0].target,'worker-custody:line-return:return-scan');
 const materialCode='10245',openingCode='10245-14050907-001',storedCode='10245-14050907-002';
 const elsewhere=require('./helpers/receiving-warehouse.cjs')(sql,{id:'warehouse:scan-hidden',name:'Other store'});
 const lineId='warehouse:scan-line',lineStoreWorkspace='line-store';
 entity(lineId,'material_warehouse',{name:'Line A',warehouseType:'production_line',active:true,locations:[]});
 const lineOperator=actor('scan-line-operator',{flowRoles:['inventory'],warehouses:['line'],warehouseResponsibilities:[{warehouseId:lineId,role:'inventory'}]});
 entity('scan-material','material',{code:materialCode,name:'Intake filter',unit:'piece',specs:'Replaceable air filter'});
 entity('scan-photo','material_photo',{materialId:'scan-material',active:true,objectKey:'private-object'});
 const baseBatch={partCode:materialCode,part:'Old item name',warehouseId:wh.id};
 record('new-opening','batch',{...baseBatch,code:openingCode,openingLabel:true,openingLocation:'A-01',quantity:''});
 record('stored-opening','batch',{...baseBatch,code:storedCode});
 record('stored-sibling','batch',{...baseBatch,code:'10245-14050907-003'});
 entity('sibling-receipt','receipt',{batchId:'stored-sibling',materialId:'scan-material',warehouseId:wh.id,state:'stored'});
 const place=sql.prepare("INSERT INTO flow_slots(batch_id,location,quantity) VALUES(?,?,?)");
 place.run('stored-opening',wh.id+'|A-02',18000);
 place.run('stored-opening',wh.id+'|A-03',6000);
 place.run('stored-opening',elsewhere.id+'|PRIVATE-01',40000);
 place.run('stored-sibling','A-05',44000);
 sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES('scan-balance','stored-opening','raw',64000)").run();
 const openingScan=await scan(openingCode,200,centralWorkspace);
 assert.deepEqual(openingScan.actions,[]);
 assert.equal(openingScan.passport.name,'Intake filter');
 assert.equal(openingScan.passport.photoId,'scan-photo');
 assert.deepEqual(openingScan.passport.warehouses,[{id:wh.id,name:'Synthetic receiving store',batchQuantity:null,materialQuantity:68,locations:[{location:'A-01',quantity:null}]}]);
 assert.ok(!JSON.stringify(openingScan).includes('private-object'));
 assert.equal((await scan(openingCode)).passport.batchCode,openingCode);
 const publicLabelRoute=load('app/b/[code]/route.ts');
 const printedText=load('lib/batch-qr.ts').batchQrText({id:'new-opening',data:{code:openingCode}},'https://test.local');
 const printedLink=printedText.split('\n').at(-1);
 assert.equal(printedLink,'https://test.local/b/'+openingCode);
 for(const url of [printedLink,printedLink+'?details=1']){
  const page=await ctx.run(inv,()=>publicLabelRoute.GET(new Request(url),{params:Promise.resolve({code:openingCode})}));
  assert.equal(page.status,200,'A label can open even before a receipt is recorded');
  assert.match(await page.text(),new RegExp('href="/\\?batch='+openingCode+'"'));
 }
 assert.deepEqual((await scan(printedLink,200,centralWorkspace)).passport,openingScan.passport);
 const stocked=await scan(storedCode,200,centralWorkspace);
 assert.equal(stocked.passport.warehouses[0].batchQuantity,24);
 assert.equal(stocked.passport.warehouses[0].materialQuantity,68);
 assert.deepEqual(stocked.passport.warehouses[0].locations,[{location:'A-02',quantity:18},{location:'A-03',quantity:6}]);
 user=lineOperator;
 await scan(storedCode,403,lineStoreWorkspace);
 entity('member-role-assignment:scan-line-operator','member_role_assignment',{bindings:[{profileId:lineStoreWorkspace,warehouseIds:[lineId]}]});
 await scan(storedCode,404,lineStoreWorkspace);
 entity('scan-line-receive','request',{materialId:'scan-material',warehouseId:wh.id,state:'awaiting_line_receipt',allocations:[{batchId:'stored-opening',quantity:'6'}]});
 const waitingAtLine=await scan(storedCode,200,lineStoreWorkspace);
 assert.deepEqual(waitingAtLine.actions.map(a=>[a.sourceId,a.warehouseId]),[['scan-line-receive','line']]);
 assert.equal(waitingAtLine.passport.warehouses[0].batchQuantity,0);
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.state','issued') WHERE id='scan-line-receive'").run();
 const lineStock=sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,'line',?)");
 lineStock.run('scan-line-lot','stored-opening',6000);
 lineStock.run('scan-line-sibling','stored-sibling',3000);
 const scannedFromLine=await scan(storedCode,200,lineStoreWorkspace);
 assert.deepEqual(scannedFromLine.actions,[]);
 assert.deepEqual(scannedFromLine.passport.warehouses,[{id:'line',name:'انبار خط تولید',batchQuantity:6,materialQuantity:9,locations:[]}]);
 assert.equal(scannedFromLine.passport.photoId,'scan-photo');
 user=inv;
 entity('scan-transfer','warehouse_transfer',{itemId:'stored-opening',state:'pending',fromWarehouseId:wh.id,toWarehouseId:elsewhere.id});
 const inTransfer=await scan(storedCode,200,centralWorkspace);
 assert.deepEqual(inTransfer.actions.map(a=>[a.kind,a.target,a.warehouseId]),[['transfer','scan-transfer',wh.id]]);
 assert.equal(inTransfer.passport.warehouses[0].batchQuantity,24);
 entity('scan-discrepancy','request',{materialId:'scan-material',warehouseId:wh.id,state:'line_discrepancy',allocations:[{batchId:'stored-opening',quantity:1}]});
 const several=await scan(storedCode,200,centralWorkspace);
 assert.deepEqual(several.actions.map(a=>a.id),['scan-discrepancy:discrepancy','transfer:scan-transfer']);
 const hiddenReceiver=actor('hidden-receiver',{flowRoles:['inventory'],warehouses:['raw'],warehouseResponsibilities:[{warehouseId:elsewhere.id,role:'inventory'}]});
 entity('member-role-assignment:hidden-receiver','member_role_assignment',{bindings:[{profileId:centralWorkspace,warehouseIds:[elsewhere.id]}]});
 user=hiddenReceiver;await scan(openingCode,404,centralWorkspace);
 const atDestination=await scan(storedCode,200,centralWorkspace);
 assert.equal(atDestination.actions[0].warehouseId,elsewhere.id);
 assert.deepEqual(atDestination.passport.warehouses.map(w=>[w.id,w.batchQuantity,w.materialQuantity]),[[elsewhere.id,40,40]]);
 user=inv;
 assert.equal((await scan('NF-02',200,centralWorkspace)).actions[0].target,lineTarget('handoff','handoff-receive'));
 record('scanned-local','device',{code:'NF-LOCAL',model:'Model'});
 entity('scanned-local','build',{warehouseId:wh.id});
 const scanStock=sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,'finished',1000)");
 scanStock.run('scan-local-balance','scanned-local');
 const local=await scan('NF-LOCAL',200,centralWorkspace);
 assert.equal(JSON.parse(local.actions[0].target.slice('warehouse:'.length)).target,'device-passport:scanned-local');
 user=hiddenReceiver;await scan('NF-LOCAL',404,centralWorkspace);user=inv;
 sql.prepare("UPDATE inventory_balances SET quantity=0 WHERE id='scan-local-balance'").run();
 assert.match((await scan('NF-LOCAL',200,centralWorkspace)).actions[0].target,/history:/);
 user=other;await scan(code,403,centralWorkspace);
 const receiptId=crypto.randomUUID();entity(receiptId,'transport_receipt',{domain:'home',driverId:'driver',state:'with_driver',serial:'NF-01'});const receiptQr=load('lib/driver-receipt-contract.ts').driverReceiptQr(receiptId);user=driver;assert.equal((await scan(receiptQr)).actions[0].intake,false);user=support;assert.equal((await scan(receiptQr)).actions[0].intake,true);user=other;await scan(receiptQr,404);

 const pkg=crypto.randomUUID();entity('sale','sale',{carrierId:'driver',carrierSubject:'local:driver',state:'in_transit',shippingPackages:[{id:pkg,number:1,model:'Model',deviceIds:['dev'],serials:['NF-02']}],acknowledgedDeviceIds:[],deviceIds:['dev'],packageRecipient:{name:'Receiver'}});const ship=load('lib/shipping-packages.ts').shippingQr('sale',pkg);user=driver;assert.equal((await scan(ship)).actions[0].driver,true);assert.equal((await scan('NF-02')).actions[0].kind,'shipping');user=other;await scan(ship,404);
 const parcel=crypto.randomUUID(),carton=crypto.randomUUID();entity(parcel,'as_return_parcel',{domain:'home',state:'sent',agentId:'a',cartons:[{id:carton,number:1,state:'sent',items:[]}],sender:{name:'Sender'},recipient:{name:'Company'}});const ret=load('lib/service-return-parcel-contract.ts').returnCartonQr(parcel,carton);user=driver;assert.equal((await scan(ret)).actions[0].driver,true);user=other;await scan(ret,404);user=admin;assert.equal((await scan(ret)).actions[0].expert,true);
 const expert=actor('expert',{serviceRoles:['coordinator'],serviceDomains:['home'],flowRoles:['inventory'],warehouses:['raw']});
 entity('member-role-assignment:expert','member_role_assignment',{bindings:[{profileId:'home-service'}]});
 entity('agency-case','as_case',{domain:'home',agentId:'a',serial:'NF-AGENCY',state:'diagnosed'});
 const agencyQr=load('lib/service-device-contract.ts').serviceDeviceQr('NF-AGENCY');
 user=expert;
 assert.match((await scan(ret,200,'home-service')).actions[0].title,/دریافت/);
 assert.deepEqual((await scan(agencyQr,200,'home-service')).actions.map(a=>a.target),['service-case-action:authorize:agency-case','service-case-action:followup:agency-case']);
 await scan(device,404,'home-service');
 await scan(code,404,'home-service');
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.state','closed') WHERE id='agency-case'").run();
 assert.equal((await scan(agencyQr,200,'home-service')).actions[0].target,'service-case:agency-case');
 user=support;await scan(agencyQr,403,'home-service');
 const customerWorkspace='home-service-customer-support';
 const customer=actor('customer-reception',{serviceRoles:['support','intake'],serviceDomains:['home','hospital'],flowRoles:['inventory'],warehouses:['raw']});
 entity('member-role-assignment:customer-reception','member_role_assignment',{bindings:[{profileId:customerWorkspace}]});
 user=customer;
 const setCase=(state,extra={})=>sql.prepare("UPDATE flow_entities SET data=json_patch(data,?) WHERE id='case'").run(JSON.stringify({state,...extra}));
 setCase('diagnosed',{customerTotal:'2450000'});
 assert.equal((await scan(device,200,customerWorkspace)).actions[0].target,'service-office:action:consent:case');
 setCase('tested');
 assert.equal((await scan(device,200,customerWorkspace)).actions[0].target,'service-office:action:deliver:case');
 setCase('delivered',{confirmation:{result:'no_answer'}});
 assert.equal((await scan(device,200,customerWorkspace)).actions[0].target,'service-office:action:confirm:case');
 assert.equal((await scan(receiptQr,200,customerWorkspace)).actions[0].startOfficeIntake,false);
 const setReceipt=(state,extra={})=>sql.prepare("UPDATE flow_entities SET data=json_patch(data,?) WHERE id=?").run(JSON.stringify({state,...extra}),receiptId);
 setReceipt('received_office',{code:'DR-1234ABCD'});
 assert.equal((await scan('DR-1234ABCD',200,customerWorkspace)).actions[0].startOfficeIntake,true);
 setReceipt('linked',{caseId:'case'});
 assert.equal((await scan(receiptQr,200,customerWorkspace)).actions[0].target,'service-office:action:confirm:case');
 const hospitalReceipt=crypto.randomUUID();entity(hospitalReceipt,'transport_receipt',{domain:'hospital',state:'with_driver'});
 await scan(load('lib/driver-receipt-contract.ts').driverReceiptQr(hospitalReceipt),404,customerWorkspace);
 assert.equal((await scan('NF-02',200,customerWorkspace)).actions[0].target,'service-office:intake:NF-02');
 await scan('unrecognized',404,customerWorkspace);await scan(agencyQr,404,customerWorkspace);await scan(code,404,customerWorkspace);
 setCase('closed');
 assert.equal((await scan(device,200,customerWorkspace)).actions[0].target,'service-office:intake:NF-01');
 user=support;await scan(device,403,customerWorkspace);
 const parser=load('lib/workflow-scan-contract.ts').parseWorkflowLabel;for(const [value,kind] of [[rich,'batch'],[device,'device'],[ship,'shipping'],[ret,'return'],[receiptQr,'receipt']])assert.equal(parser(value,'https://test.local').kind,kind);

 user=admin;const flow=load('app/api/flow/route.ts');entity('material','material',{code:'11223344',name:'Supplier part',unit:'عدد',specs:'Check',fields:[{key:'check',label:'Check',type:'result',required:true}],sourcingRoutes:['domestic']});const body={id:crypto.randomUUID(),mode:'receipt',receiptVersion:2,confirmed:true,materialId:'material',warehouseId:wh.id,quantity:'2',day:'2026-11-13',externalLabel:'https://supplier.test/lot/123'};async function receive(){const r=await ctx.run(user,()=>flow.POST(new Request('https://test.local/api/flow',{method:'POST',headers:{origin:'https://test.local','content-type':'application/json'},body:JSON.stringify(body)})));const d=await r.json();assert.equal(r.status,200,JSON.stringify(d));return d;}
 const received=await receive(),saved=JSON.parse(sql.prepare("SELECT data FROM flow_entities WHERE id=?").get(received.receiptId).data);assert.equal(saved.externalLabel,body.externalLabel);const after=snapshot();await receive();assert.equal(snapshot(),after,'Retry never duplicates supplier receipt/stock');

 const otherWarehouse='warehouse:destination';entity(otherWarehouse,'material_warehouse',{name:'Destination',active:true,warehouseType:'storage',locations:[]});const receiver=actor('destination',{flowRoles:['inventory'],warehouses:['raw','finished'],warehouseResponsibilities:[{warehouseId:otherWarehouse,role:'inventory'}]});entity('transfer','warehouse_transfer',{itemId:'batch',kind:'batch',fromWarehouseId:wh.id,toWarehouseId:otherWarehouse,state:'pending',quantity:1000});user=receiver;const transfer=await scan(code);assert.equal(transfer.actions.length,1);assert.equal(transfer.actions[0].kind,'transfer');assert.equal(transfer.actions[0].target,'transfer');user=other;await scan(code,404);
 // A real helper has no inventory grants. Keep the helper's work separate even for multi-role staff.
 const helperScope='central-store-helper',helper=actor('scan-helper',{}),central='helper-central';
 entity(central,'material_warehouse',{name:'انبار مرکزی',warehouseType:'storage',active:true});
 const helperLabel='10245-14050907-021';
 record('helper-lot','batch',{...baseBatch,code:helperLabel,warehouseId:central});
 place.run('helper-lot',central+'|A-10',2000);
 place.run('helper-lot',elsewhere.id+'|private-helper',5000);
 user=helper;
 await scan(helperLabel,403,helperScope);
 entity('member-role-assignment:scan-helper','member_role_assignment',{memberId:'scan-helper',bindings:[{profileId:helperScope,warehouseIds:[central]}]});
 const helperQr=load('lib/batch-qr.ts').batchQrText({id:'helper-lot',data:{code:helperLabel}},'https://test.local');
 const noJob=await scan(helperQr,200,helperScope);
 assert.deepEqual(noJob.actions,[]);
 assert.equal(noJob.passport.photoId,'scan-photo');
 assert.equal(noJob.passport.labelPhoto,true);
 const jpeg=fs.readFileSync(path.join(root,'tests/fixtures/material-reference.jpg'));
 const digest=require('node:crypto').createHash('sha256').update(jpeg).digest('hex');
 objects.set('private-object',new Uint8Array(jpeg));
 sql.prepare("UPDATE flow_entities SET data=? WHERE id='scan-photo'").run(JSON.stringify({
  materialId:'scan-material',active:true,objectKey:'private-object',thumbObjectKey:'private-object',
  thumbSize:jpeg.length,byteSize:jpeg.length,thumbSha256:digest,sha256:digest
 }));
 for(const full of [0,1]){
  const image=await ctx.run(helper,()=>publicLabelRoute.GET(new Request('https://test.local/b/'+helperLabel+'?photo=scan-photo&full='+full),{params:Promise.resolve({code:helperLabel})}));
  assert.equal(image.status,200,await image.clone().text());
  assert.deepEqual(Buffer.from(await image.arrayBuffer()),jpeg);
 }
 assert.deepEqual(noJob.passport.warehouses.map(w=>[w.id,w.batchQuantity]),[[central,2]]);
 assert.ok(!JSON.stringify(noJob).includes('private-helper'));
 assert.deepEqual((await scan('https://test.local/b/'+helperLabel,200,helperScope)).passport,noJob.passport);
 await scan(openingCode,404,helperScope);
 await scan('https://other.invalid/b/'+helperLabel,404,helperScope);
 await scan(helperLabel,403,centralWorkspace);
 const ownJob={kind:'count',state:'pending',warehouseId:central,itemId:'helper-lot',by:helper.userId};
 for(const [id,changes] of Object.entries({another:{by:'other'},closed:{state:'approved'},wrong:{itemId:'stored-sibling'},foreign:{warehouseId:elsewhere.id}}))
  entity('hidden:'+id,'warehouse_helper_job',{...ownJob,...changes});
 entity('hidden-transfer','warehouse_transfer',{kind:'batch',itemId:'helper-lot',state:'pending',toWarehouseId:central,officeRequest:'office'});
 assert.deepEqual((await scan(helperLabel,200,helperScope)).actions,[]);
 entity('helper-transfer','warehouse_transfer',{kind:'batch',itemId:'helper-lot',state:'pending',toWarehouseId:central,quantity:2000,unit:'piece'});
 const one=await scan(helperLabel,200,helperScope);
 assert.deepEqual(one.actions.map(a=>[a.kind,a.section,a.target]),[['helper','receive','helper-transfer']]);
 assert.deepEqual(one.passport,noJob.passport);
 entity('my-return','warehouse_helper_job',{...ownJob,state:'returned'});
 entity('my-receipt','warehouse_helper_job',{...ownJob,itemId:undefined,kind:'receive',action:{transferId:'helper-transfer'}});
 const multiple=await scan(helperLabel,200,helperScope);
 assert.deepEqual(multiple.actions.map(a=>a.target).sort(),['my-receipt','my-return']);
 assert.ok(multiple.actions.every(a=>a.kind==='helper'&&a.sourceId==='helper-lot'));
 const resolveHelper=load('lib/workflow-scan.ts').resolveWorkflowScan;
 const preview={...helper,profileReview:{id:helperScope,warehouseIds:[]}};
 const beforeReview=snapshot();
 const readPreview=(actor,view)=>ctx.run(actor,()=>resolveHelper(view,helperLabel,'https://test.local',helperScope));
 const reviewed=await readPreview(admin,preview);
 assert.equal(reviewed.actions.length,0);
 assert.equal(reviewed.passport.batchCode,helperLabel);
 assert.equal(reviewed.passport.labelPhoto,true);
 assert.equal(JSON.stringify(reviewed).includes('private-helper'),false);
 await assert.rejects(readPreview(helper,preview),e=>e.status===403);
 await assert.rejects(readPreview(admin,{...preview,profileReview:{id:'central-store'}}),e=>e.status===403);
 assert.equal(snapshot(),beforeReview);
 assert.deepEqual(multiple.passport,noJob.passport);
 user={...helper,permissions:{...helper.permissions,serviceAgentId:'external'}};
 await scan(helperLabel,403,helperScope);
 user=helper;
 sql.prepare("DELETE FROM flow_entities WHERE id='member-role-assignment:scan-helper'").run();
 await scan(helperLabel,403,helperScope);
 console.log('PASS helper scan: scoped passport, photo, QR, link, no stock mutation, transfers, personal jobs, isolation and revocation.');
 console.log('PASS shared scan: five-family parsing, warehouse/QC/driver/intake/foreign roles, exact row, multiple choices, unknown supplier inert reference, retired/malformed/missing labels, finished handoff, office case, own receipt, no mutations on every request.');
})().catch(e=>{console.error(e);process.exit(1)});
