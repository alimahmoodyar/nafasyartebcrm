const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),{DatabaseSync}=require('node:sqlite');
const root=path.resolve(__dirname,'..'),sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const file of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+file,'utf8'));
let beforeBatch,tail=Promise.resolve(),bwip;
const db={prepare(q){let args=[];return{bind(...values){args=values;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return{results:sql.prepare(q).all(...args)}},async run(){return{meta:{changes:sql.prepare(q).run(...args).changes}}}}},batch(statements){const task=tail.then(async()=>{if(beforeBatch){const fn=beforeBatch;beforeBatch=null;fn()}sql.exec('BEGIN');try{for(const statement of statements)await statement.run();sql.exec('COMMIT');return[]}catch(e){sql.exec('ROLLBACK');throw e}});tail=task.catch(()=>{});return task}};
const env={DB:db,BUCKET:{},TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64')},cache={};
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:n=>n==='cloudflare:workers'?{env}:n==='@/app/chatgpt-auth'?{getChatGPTUser:async()=>null}:n==='@bwip-js/generic'?bwip:n.startsWith('@/')||n.startsWith('.')?load((n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n))+'.ts'):require(n),Response,Request,URL,URLSearchParams,Date,Intl,Map,Set,Error,crypto:globalThis.crypto,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,FormData,File,Blob,Buffer,btoa,atob,structuredClone,setTimeout,clearTimeout,console});return exports}


const context=load('lib/mcp/context.ts').mcpActor,api=load('app/api/fulfillment/route.ts'),labels=load('app/api/finished-packages/route.ts'),transport=load('app/api/transport/route.ts'),contract=load('lib/shipping-packages.ts'),now=new Date().toISOString(),today=load('lib/duties.ts').dayAt(),base='https://test.local';
function actor(id,permissions){const u={userId:'local:'+id,email:id+'@test.local',name:id,isAdmin:false,permissions:{read:[],write:[],eventStages:[],...permissions}};sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,revision,created,updated) VALUES(?,?,?,'test','active',?,1,?,?)").run(id,u.email,id,JSON.stringify(u.permissions),now,now);return u}
const admin={userId:'admin',name:'Admin',email:'owner@example.com',isAdmin:true,permissions:load('lib/permissions.ts').allPermissions},rep=actor('rep',{salesRoles:['agent'],salesAgentId:'agent'}),other=actor('other',{salesRoles:['agent'],salesAgentId:'other-agent'}),driver=actor('driver',{transportRoles:['driver']});
function insert(id,type,data){sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now)}
const record=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return r?{...r,data:JSON.parse(r.data)}:null};
function req(path,b){return new Request(base+path,{method:b?'POST':'GET',headers:{origin:base,...(b?{'content-type':'application/json'}:{})},...(b?{body:JSON.stringify(b)}:{})})}
async function post(u,b,status=200,target=api){const r=await context.run(u,()=>target.POST(req(target===api?'/api/fulfillment':'/api/transport',b))),d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d}
async function get(u,q,status=200){const r=await context.run(u,()=>labels.GET(req('/api/finished-packages'+q)));assert.equal(r.status,status,await r.clone().text());return r}
const devices=Array.from({length:10},(_,i)=>'device:'+i),pack={id:crypto.randomUUID(),mode:'pack',saleId:'sale',deviceIds:devices,confirmed:true,senderName:'Test sender',senderPhone:'02100000000',senderCity:'Test city',senderAddress:'Test address',recipientCity:'Test city'};
insert('agent','sales_agent',{name:'Test agency',active:true,kind:'representative'});insert('other-agent','sales_agent',{name:'Other',active:true,kind:'representative'});
sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('product:1','product',?,?)").run(JSON.stringify({code:'1',name:'P',model:'M',packageCapacity:'4'}),now);
insert('sale','sale',{salesAgentId:'agent',partyId:'agent',productId:'product:1',state:'reserved',count:10,deviceIds:devices,recipient:{name:'Test recipient',phone:'09000000000',address:'Test address'}});
for(const [i,id] of devices.entries()){insert(id,'build',{state:'reserved',saleId:'sale'});sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)").run(id,JSON.stringify({code:'NF-'+i,product:'product:1',model:'M'}),now);sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,'finished',1000)").run(id+'@finished',id);}
(async()=>{
 bwip=await import('@bwip-js/generic');
 for(const v of [-1,0,1.5,101,'bad'])assert.throws(()=>contract.packageCapacity(v));assert.equal(contract.packageCapacity(''),1);const mixed=contract.splitShippingPackages([{deviceId:'a',serial:'a',productId:'p1',model:'M1',capacity:4},{deviceId:'b',serial:'b',productId:'p2',model:'M2',capacity:4}],()=>crypto.randomUUID());assert.equal(mixed.length,2,'Different models cannot share a package');
 await post(rep,pack,403);await post(admin,{id:crypto.randomUUID(),mode:'dispatch',saleId:'sale',deviceIds:devices,carrierId:'driver',handedOver:true},409);await post(admin,{...pack,deviceIds:[...devices,devices[0]]},400);
 await post(admin,pack);await post(admin,pack);const p=record('sale').data.shippingPackages;assert.deepEqual(p.map(x=>x.deviceIds.length),[4,4,2]);assert.equal(new Set(p.flatMap(x=>x.deviceIds)).size,10);assert.equal(record('device:0').data.state,'reserved');
 assert.equal(contract.parseShippingQr(contract.shippingQr('sale',p[0].id)).saleId,'sale');
 await get(other,'?code='+encodeURIComponent(contract.shippingQr('sale',p[0].id)),404);
 const print=await (await get(rep,'?saleId=sale&format=print')).text();assert.ok(print.includes('NF-0'));assert.ok(print.includes('02100000000')&&!print.includes('موبایل رابط باربری'));assert.equal((print.match(/<svg/g)||[]).length,3);assert.ok(!print.includes('مادر'));assert.equal(record('device:0').data.state,'reserved');
 await post(admin,{...pack,id:crypto.randomUUID()},409);
 const dispatch={transportRoute:'direct',id:crypto.randomUUID(),mode:'dispatch',saleId:'sale',deviceIds:devices,carrierId:'driver',handedOver:true};await post(admin,dispatch);await post(admin,dispatch);assert.equal(sql.prepare("SELECT SUM(quantity) n FROM inventory_balances WHERE warehouse='finished'").get().n,0);assert.equal(sql.prepare("SELECT SUM(quantity) n FROM inventory_balances WHERE warehouse='in_transit'").get().n,10000);

 const wrong=actor('wrong-driver',{transportRoles:['driver']});
 const missionId=record('sale').data.transportId;
 assert.equal(record(missionId).data.driverId,'driver');assert.equal(record(missionId).data.packages,3);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM flow_entities WHERE type='transport'").get().n,1);
 const pickup=(p,chosen,notes='')=>({checklist:{packagesChecked:true,itemsChecked:true,documentsChecked:true,conditionChecked:true},id:crypto.randomUUID(),mode:'pickup_package',saleId:'sale',packageId:p.id,deviceIds:chosen,notes,confirmed:true});
 await get(driver,'?code='+encodeURIComponent(contract.shippingQr('sale',p[0].id)));
 await get(wrong,'?code='+encodeURIComponent(contract.shippingQr('sale',p[0].id)),404);
 await post(driver,{...pickup(p[0],p[0].deviceIds),checklist:undefined},400);
 await post(wrong,pickup(p[0],p[0].deviceIds),403);
 await post(driver,pickup(p[0],[devices[8]]),409);
 await post(driver,pickup(p[0],p[0].deviceIds.slice(0,2)),400);
 const partial=pickup(p[0],p[0].deviceIds.slice(0,2),'two missing');await post(driver,partial);await post(driver,partial);assert.equal(record('sale').data.acknowledgedDeviceIds.length,2);assert.equal(record(devices[0]).data.state,'in_transit');
 await post(driver,pickup(p[0],p[0].deviceIds.slice(2)));await post(driver,pickup(p[1],p[1].deviceIds));assert.equal(record('sale').data.acknowledgedDeviceIds.length,8);
 assert.equal(record(missionId).data.checklist.by,driver.userId);
 const scanMission=async(user,label,status=200)=>{const r=await context.run(user,()=>transport.GET(req('/api/transport?'+new URLSearchParams({id:missionId,label}))));assert.equal(r.status,status,await r.clone().text());return r.json()};
 const label=contract.shippingQr('sale',p[0].id);
 assert.deepEqual((await scanMission(driver,label)).items.map(i=>i.deviceId),p[0].deviceIds);
 await scanMission(wrong,label,404);await scanMission(driver,contract.shippingQr('other',p[0].id),404);

 await post(driver,pickup(p[2],p[2].deviceIds));assert.equal(record(missionId).data.state,'collected');assert.equal(record(missionId).data.collectedDeviceIds.length,10);assert.equal(record('sale').data.acknowledgedDeviceIds.length,10);assert.equal(record(devices[0]).data.state,'in_transit');
 await post(driver,{id:crypto.randomUUID(),mode:'offer',missionId:missionId,revision:record(missionId).revision,day:today,handoverTo:'Test representative',notes:'Test handover',confirmed:true},200,transport);
 const receive=(packageId,chosen,notes='')=>({id:crypto.randomUUID(),mode:'receipt',missionId:missionId,revision:record(missionId).revision,packageId,deviceIds:chosen,day:today,result:notes?'shortage':'complete',notes,confirmed:true});
 await post(driver,receive(p[0].id,p[0].deviceIds),403,transport);
 await post(rep,receive(p[0].id,[devices[9]]),409,transport);
 const first=receive(p[0].id,p[0].deviceIds);const race=await Promise.all([first,{...first,id:crypto.randomUUID()}].map(body=>context.run(rep,()=>transport.POST(req('/api/transport',body)))));assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);await post(rep,first,200,transport);assert.equal(record(missionId).data.state,'offered');assert.equal(record(missionId).data.receivedDeviceIds.length,4);assert.equal(record(devices[4]).data.state,'in_transit');
 await post(rep,receive(p[1].id,p[1].deviceIds.slice(0,3)),400,transport);
 await post(rep,receive(p[1].id,p[1].deviceIds.slice(0,3),'one serial absent'),200,transport);assert.equal(record(missionId).data.state,'disputed');assert.deepEqual(record(missionId).data.destinationShortageIds,[devices[7]]);
 await post(rep,receive(p[2].id,p[2].deviceIds),200,transport);assert.equal(record(missionId).data.state,'disputed');assert.equal(record(missionId).data.receivedDeviceIds.length,9);
 await post(rep,receive(p[1].id,[devices[7]]),200,transport);assert.equal(record(missionId).data.state,'delivered');assert.equal(record('sale').data.state,'delivered');assert.equal(record(missionId).data.receivedDeviceIds.length,10);
 assert.equal(sql.prepare("SELECT SUM(quantity) n FROM inventory_balances WHERE warehouse='in_transit'").get().n,0);
 await post(rep,receive(p[0].id,p[0].deviceIds),400,transport);
 const read=await (await get(rep,'?code='+encodeURIComponent(contract.shippingQr('sale',p[0].id)))).json();assert.equal(read.mission.receivedDeviceIds.length,10);
 // A legacy reservation can change before packing. It cannot change afterwards.
 const keeper=actor('keeper',{flowRoles:['inventory'],warehouses:['finished']});
 const outsider=actor('outsider',{flowRoles:['inventory'],warehouses:['finished']});
 insert('source','material_warehouse',{name:'مرجع پرند',active:true,warehouseOwner:'keeper',locations:[]});
 const company=load('app/api/company-shipping/route.ts');
 for(const user of [rep,keeper,outsider,{...admin,rolePreview:{memberId:'keeper'}}]){
  assert.equal((await context.run(user,()=>company.GET(req('/api/company-shipping')))).status,403);
  assert.equal((await context.run(user,()=>company.POST(req('/api/company-shipping',{id:crypto.randomUUID(),mobile:'09121111111',confirmed:true,revision:0})))).status,403);
 }
 const sourceContact={name:'نفس‌یار طب',province:'تهران',phone:'02111111111',city:'پرند',address:'نشانی نمونه',contactName:'رابط نمونه',mobile:'09121111111'};
 insert('company_shipping:contact','company_shipping',sourceContact);
 insert('second','material_warehouse',{name:'Second',active:true,warehouseOwner:'keeper',locations:[]});
 const desk=async u=>(await context.run(u,()=>api.GET(req('/api/fulfillment')))).json();
 const packing=await desk(keeper);
 assert.deepEqual(packing.companySender,{...sourceContact,revision:record('company_shipping:contact').revision});
 assert.ok(!packing.warehouses.some(w=>w.shippingSender));
 for(const user of [outsider,rep])assert.equal((await desk(user)).companySender,undefined);
 insert('legacy-order','sales_order',{code:'legacy',state:'approved',lines:[{productId:'product:1',quantity:1}]});
 const legacy={salesOrderId:'legacy-order',salesAgentId:'agent',productId:'product:1',state:'reserved',count:1,deviceIds:['old'],recipient:{name:'Customer',phone:'09000000000',address:'Address'}};
 insert('legacy','sale',legacy);
 for(const did of ['old','new','spare','foreign','failed','other-model']){
  insert(did,'build',{state:did==='old'?'reserved':'finished',warehouseId:did==='foreign'?'else':'source',saleId:did==='old'?'legacy':null,latestQc:{verdict:did==='failed'?'fail':'pass'}});
  sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)").run(did,JSON.stringify({code:did,product:did==='other-model'?'other':'product:1'}),now);
  sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,'finished',1000)").run(did+'@finished',did);
 }
 const box=(...deviceIds)=>({...pack,id:crypto.randomUUID(),saleId:'legacy',deviceIds});
 await post(outsider,box('new'),403);
 await post(keeper,box('new','spare'),400);
 for(const invalid of ['foreign','failed','other-model'])await post(keeper,box(invalid),409);
 assert.equal(record('old').data.saleId,'legacy');
 beforeBatch=()=>sql.prepare("UPDATE flow_entities SET revision=revision+1 WHERE id='new'").run();
 await post(keeper,box('new'),409);
 assert.equal(record('old').data.saleId,'legacy');
 await post(keeper,{...box('new'),senderMobile:'5'.repeat(51)},400);
 await post(keeper,{...box('new'),senderName:'نفس‌یار طب',senderCity:'پرند',senderAddress:'نشانی نمونه، واحد ارسال',senderMobile:'۰۹۱۲۲۲۲۲۲۲۲',senderPhone:'٠٢١٣٣٣٣٣٣٣٣'});
 assert.deepEqual(record('company_shipping:contact').data,sourceContact);
 assert.equal(record('company_shipping:contact').data.mobile,'09121111111');
 sql.prepare("UPDATE flow_entities SET data=? WHERE id='company_shipping:contact'").run(JSON.stringify({mobile:'09129999999'}));
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.name','Renamed') WHERE id='source'").run();
 const reprint=await (await get(keeper,'?saleId=legacy&format=print')).text();
 assert.ok(reprint.includes('موبایل رابط باربری')&&reprint.includes('09122222222')&&reprint.includes('تلفن ثابت')&&reprint.includes('02133333333'));
 assert.ok(!reprint.includes('09129999999')&&!reprint.includes('Renamed'));
 assert.ok(reprint.includes('مرجع پرند')&&reprint.indexOf('مرجع پرند')>reprint.indexOf('نشانی نمونه'));
 if(process.env.WAREHOUSE_QA_DIR)fs.writeFileSync(path.join(process.env.WAREHOUSE_QA_DIR,'label.html'),reprint);
 assert.equal(record('old').data.state,'finished');
 assert.equal(record('new').data.saleId,'legacy');
 assert.deepEqual(record('legacy').data.prePackDeviceIds,['old']);
 await post(keeper,box('spare'),409);
 assert.deepEqual(record('legacy').data.shippingPackages[0].deviceIds,['new']);
 assert.equal(sql.prepare("SELECT quantity FROM inventory_balances WHERE item_id='new' AND warehouse='finished'").get().quantity,1000);
 insert('pool','sale',{...legacy,count:2,deviceIds:[],quantityHolds:[{id:'source',count:2}]});
 const free=()=>load('lib/partner-queue.ts').availableDevices(db,'product:1',10,crypto.randomUUID());
 assert.deepEqual(Array.from(await free(),x=>x.id),['foreign']);
 const op=crypto.randomUUID();
 await assert.rejects(db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)").bind(op,'test','{}','admin',now),load('lib/sale-quantity.ts').capacityGuard(db,op,'product:1','source',1)]),/CHECK/);
 await post(keeper,{...box('old','new'),saleId:'pool'},409);
 await post(keeper,{...box('spare','old'),saleId:'pool'});
 assert.deepEqual(record('pool').data.deviceIds,['spare','old']);
 assert.equal(record('pool').data.quantityHolds,undefined);
 // Two warehouses and one company liaison. Each carton names only its own source.
 const sources=['source','second'],units=['qa-1','qa-2'];
 sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('product:qa','product',?,?)").run(JSON.stringify({code:'2',name:'سوشیا',model:'SA5',packageCapacity:'1'}),now);
 for(const [i,did] of units.entries()){
  insert(did,'build',{state:'finished',warehouseId:sources[i],latestQc:{verdict:'pass'}});
  sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)").run(did,JSON.stringify({code:'TEST-000'+i,product:'product:qa',model:'سوشیا ۵ لیتری'}),now);
  sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,'finished',1000)").run(did+'@finished',did);
 }
 insert('qa-order','sales_order',{code:'TEST-01',state:'approved',lines:[{productId:'product:qa',quantity:2}]});
 insert('demo','sale',{...legacy,salesOrderId:'qa-order',count:2,productId:'product:qa',deviceIds:[],quantityHolds:sources.map(id=>({id,count:1})),recipient:{name:'گیرندهٔ نمونه',phone:'02100000000',address:'نشانی فرضی'}});
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.name','مرجع پرند') WHERE id='source'").run();
 await post(keeper,{...box(...units),saleId:'demo',senderProvince:'تهران',recipientProvince:'تهران',senderMobile:'09122222222',senderContactName:'  سارا نمونه  ',senderPhone:'02133333333',senderName:'نفس‌یار طب',senderCity:'پرند',senderAddress:'نشانی نمونه، واحد ارسال',recipientCity:'تهران'});
 assert.equal(record('demo').data.packageSender.contactName,'سارا نمونه');
 const cartons=record('demo').data.shippingPackages;
 assert.equal(cartons.length,2);
 for(const carton of cartons){
  const first=carton.deviceIds[0]==='qa-1';
  const one=await (await get(keeper,'?saleId=demo&format=print&packageId='+encodeURIComponent(carton.id))).text();
  assert.equal(one.includes('مرجع پرند'),first);assert.equal(one.includes('Second'),!first);
  assert.ok(one.includes('09122222222'));
  assert.ok(one.includes('رابط باربری · سارا نمونه'));
  assert.equal((one.match(/استان تهران/g)||[]).length,2);
  assert.equal(record('demo').data.recipient.province,undefined);
  assert.ok(one.includes('/brand/nafasyar-logo.png'));
  if(first&&process.env.WAREHOUSE_QA_DIR)fs.writeFileSync(path.join(process.env.WAREHOUSE_QA_DIR,'label.html'),one);
 }
 const many=await (await get(keeper,'?saleId=demo&format=print')).text();
 assert.equal((many.match(/<article /g)||[]).length,2);
 assert.equal((many.match(/<footer>/g)||[]).length,2);
 assert.ok(many.indexOf('<footer>')<many.indexOf('<svg'));
 assert.ok(many.includes('width:25mm;height:25mm'));
 if(process.env.WAREHOUSE_QA_DIR){
  fs.writeFileSync(path.join(process.env.WAREHOUSE_QA_DIR,'multi.html'),many);
  const sale=record('demo').data,longId='sale:'+crypto.randomUUID();
  insert(longId,'sale',{...sale,shippingPackages:[cartons[0]],
   packageSender:{...sale.packageSender,address:'شهرک صنعتی نمونه، بلوار اصلی، خیابان تولید، کوچهٔ سوم، پلاک ۲۷، ساختمان واحد توزیع، طبقهٔ همکف، ورودی غربی انبار'},
   packageRecipient:{...sale.packageRecipient,province:'هرمزگان',city:'بندرعباس',name:'فروشگاه تجهیزات پزشکی نمونه',address:'بلوار ساحلی، بعد از تقاطع خیابان بهار، روبه‌روی میدان مرکزی، مجتمع تجاری نمونه، طبقهٔ اول، واحد ۵، دفتر تحویل کالا'}});
  const long=await (await get(keeper,'?saleId='+encodeURIComponent(longId)+'&format=print')).text();
  fs.writeFileSync(path.join(process.env.WAREHOUSE_QA_DIR,'long.html'),long);
 }
 console.log('PASS two warehouses, two cartons, one company mobile, actual source per carton');
 const catalog=load('lib/mcp/tools.ts');for(const name of ['pack_finished_sale','get_finished_shipping_package'])assert.ok(catalog.tools.some(t=>t.name===name));
 console.log('PASS finished packages: 4+4+2 single-model grouping, immutable/reprint identity, no print stock effect, own-agent access, role denial, repeated operation, per-package receipt does not mark other packages missing, partial+remaining receipt, exactly once stock and final delivery.');
})().catch(e=>{console.error(e);process.exitCode=1});



