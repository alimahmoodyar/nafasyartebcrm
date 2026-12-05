const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),{DatabaseSync}=require('node:sqlite');
const root=path.resolve(__dirname,'..'),sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const file of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+file,'utf8'));
let beforeBatch,tail=Promise.resolve(),bwip;
const db={prepare(q){let args=[];return{bind(...values){args=values;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return{results:sql.prepare(q).all(...args)}},async run(){return{meta:{changes:sql.prepare(q).run(...args).changes}}}}},batch(statements){const task=tail.then(async()=>{if(beforeBatch){const fn=beforeBatch;beforeBatch=null;fn()}sql.exec('BEGIN');try{for(const statement of statements)await statement.run();sql.exec('COMMIT');return[]}catch(e){sql.exec('ROLLBACK');throw e}});tail=task.catch(()=>{});return task}};
const env={DB:db,BUCKET:{},TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64')},cache={};
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:n=>n==='cloudflare:workers'?{env}:n==='@/app/chatgpt-auth'?{getChatGPTUser:async()=>null}:n==='@bwip-js/generic'?bwip:n.startsWith('@/')||n.startsWith('.')?load((n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n))+'.ts'):require(n),Response,Request,URL,URLSearchParams,Date,Intl,Map,Set,Error,crypto:globalThis.crypto,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,FormData,File,Blob,Buffer,btoa,atob,structuredClone,setTimeout,clearTimeout,console});return exports}


const context=load('lib/mcp/context.ts').mcpActor,api=load('app/api/after-sales/route.ts'),office=load('app/api/after-sales/office/route.ts'),print=load('app/api/after-sales/print/route.ts'),contract=load('lib/service-device-contract.ts'),now=new Date().toISOString(),today=load('lib/duties.ts').dayAt(),base='https://test.local';
function actor(id,roles,domain='home',extra={}){const u={userId:'local:'+id,email:id+'@test.local',name:id,isAdmin:false,permissions:{read:[],write:[],eventStages:[],serviceRoles:roles,serviceDomains:[domain],...extra}};sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,revision,created,updated) VALUES(?,?,?,'service','active',?,1,?,?)").run(id,u.email,id,JSON.stringify(u.permissions),now,now);return u}
const support=actor('reception',['support','intake']),tech=actor('tech1',['technician']),tech2=actor('tech2',['technician']),manager=actor('manager',['manager']),coordinator=actor('coordinator',['coordinator']),inventory=actor('inventory',['inventory'],'home',{warehouses:['raw']}),rep=actor('rep',['agent'],'home',{serviceAgentId:'AGENT'}),hospital=actor('hospital',['technician'],'hospital');
function seed(id,type,data){sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now)}const record=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return {...r,data:JSON.parse(r.data)}};
const request=(path,b)=>new Request(base+path,{method:b?'POST':'GET',headers:{origin:base,...(b?{'Content-Type':'application/json'}:{})},...(b?{body:JSON.stringify(b)}:{})});
async function post(u,mode,b={},status=200){const body={id:crypto.randomUUID(),confirmed:true,domain:'home',mode,...(b.caseId?{revision:record(b.caseId).revision}:{}),...b},r=await context.run(u,()=>api.POST(request('/api/after-sales',body))),d=await r.json();assert.equal(r.status,status,mode+': '+JSON.stringify(d));return {...d,body}}
async function get(u,q='',status=200){const r=await context.run(u,()=>office.GET(request('/api/after-sales/office'+q))),d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d}
const intake={serial:'LEGACY-01',model:'Old model',customer:'Private customer',phone:'09123456789',day:today,complaint:'Stopped',deliverer:'Private deliverer',delivererPhone:'09123456789',accessories:'Power cable',appearance:'Scratched cover'};
(async()=>{
 bwip=await import('@bwip-js/generic');const profile=load('lib/profile-review.ts'),admin={...manager,isAdmin:true};const tp=profile.profileSession(admin,'home-service-technician',[]),sp=profile.profileSession(admin,'home-service-customer-support',[]);assert.deepEqual(Array.from(tp.permissions.serviceRoles),['technician']);assert.ok(sp.permissions.serviceRoles.includes('intake'));assert.ok(sp.permissions.serviceRoles.includes('support'));assert.equal(tp.isAdmin,false);assert.equal(tp.userId,admin.userId);
 await post(tech,'office_intake',intake,403);await post(support,'office_intake',{...intake,confirmed:false},400);await get(rep,'',403);await get(hospital,'',403);const reception=await post(support,'office_intake',intake),id=reception.id;assert.equal(record(id).data.state,'received');assert.ok(record(id).data.intake.at.endsWith('Z'));assert.equal(record(id).data.history[0].toState,'received');assert.equal(record(id).data.intake.deliverer,'Private deliverer');await post(support,'office_intake',intake,409);
 const qr=contract.serviceDeviceQr('legacy-01');assert.equal(contract.parseServiceDeviceQr(qr),'LEGACY-01');assert.equal(contract.parseServiceDeviceQr('https://evil.test'),null);const ops=sql.prepare('SELECT COUNT(*) n FROM inventory_operations').get().n;assert.equal((await get(tech,'?code='+encodeURIComponent(qr))).activeCaseId,id);assert.equal(sql.prepare('SELECT COUNT(*) n FROM inventory_operations').get().n,ops);
 const label=await context.run(support,()=>print.GET(request('/api/after-sales/print?case='+id+'&kind=device_label')));assert.equal(label.status,200);const html=await label.text();assert.ok(html.includes('<svg'));assert.ok(html.includes('LEGACY-01'));assert.ok(!html.includes('Private customer'));assert.ok(!html.includes('Private deliverer'));
 seed('material:01','material',{code:'01',name:'Part',unit:'unit'});const diagnosis={caseId:id,notes:'Needs a new part',lines:[{partCode:'01',quantity:'1',coverage:'paid',customerUnitRial:'200',fault:'Failed',cause:'usage',coverageReason:'Paid repair'}],laborLines:[]};await post(tech,'diagnose',diagnosis,409);await post(tech,'diagnose',{...diagnosis,lines:diagnosis.lines.map(l=>({...l,customerUnitRial:''}))},409);
 seed('price','as_tariff',{domain:'home',kind:'part',partCode:'01',name:'Part',priceRial:'100',consumerPriceRial:'200',costRial:'50',active:true,validFrom:today});await post(tech,'diagnose',{...diagnosis,performerId:'tech2',performerReason:'Someone else'},403);await post(tech,'diagnose',diagnosis);assert.equal(record(id).data.customerTotal,'200');assert.equal(record(id).data.workLog[0].performerId,'tech1');await post(manager,'worklog',{caseId:id,notes:'Assistance',performerId:'tech2'},400);await post(manager,'worklog',{caseId:id,notes:'Assistance',performerId:'tech2',performerReason:'Entered coworker report'});assert.equal(record(id).data.workLog.at(-1).recordedBy,'local:manager');assert.equal(record(id).data.workLog.at(-1).performerId,'tech2');
 beforeBatch=()=>sql.prepare("UPDATE app_members SET revision=revision+1 WHERE id='tech2'").run();await post(manager,'worklog',{caseId:id,notes:'Racing assignment',performerId:'tech2',performerReason:'Entered coworker report'},409);assert.equal(record(id).data.workLog.length,2,'Membership race rolls back append');
 await post(coordinator,'authorize',{caseId:id,approved:true,notes:'Coverage checked'});await post(support,'consent',{caseId:id,approved:true,person:'Customer',method:'phone',notes:'Accepted estimate'});const firstVersion=record(id).data.estimateVersion;await post(tech,'diagnose',diagnosis);assert.equal(record(id).data.estimateVersion,firstVersion+1);assert.equal(record(id).data.consent,null);assert.equal(record(id).data.estimates[0].total,'200');await post(coordinator,'authorize',{caseId:id,approved:true,notes:'Checked new estimate'});await post(support,'consent',{caseId:id,approved:true,person:'Customer',method:'phone',notes:'Accepted new estimate'});
 sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('B','batch',?,?)").run(JSON.stringify({code:'B',partCode:'01',part:'Part',unit:'unit',status:'تأیید'}),now);sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES('B@raw','B','raw',2000)").run();const stocked=await post(inventory,'office_stock',{batchId:'B',quantity:'2',costRial:'50'});const line=record(id).data.lines[0];await post(tech,'reserve',{caseId:id,allocations:[{lineId:line.id,lotId:stocked.id,quantity:'1'}]});const repair=await post(tech2,'repair',{caseId:id,notes:'Replaced part'});const replay=await context.run(tech2,()=>api.POST(request('/api/after-sales',repair.body)));assert.equal(replay.status,200);assert.equal(sql.prepare('SELECT quantity FROM service_lots WHERE id=?').get(stocked.id).quantity,1000);assert.equal(record(id).data.repairedBy,'tech2');await post(tech,'test',{caseId:id,notes:'Passed',tests:[{name:'Pressure',value:'5',min:'0',max:'10',unit:'bar',passed:true}]});await post(support,'deliver',{caseId:id,day:today,person:'Customer',reference:'DEL-1'},400);await post(support,'deliver',{caseId:id,day:today,person:'Customer',reference:'DEL-1',physicallyDelivered:true,accessoriesConfirmed:true});assert.ok((await get(tech)).rows.some(r=>r.id===id),'Delivered case awaiting customer confirmation stays open');assert.ok(!(await get(tech,'?view=history')).rows.some(r=>r.id===id),'Unconfirmed delivery is not final history');await post(support,'confirm',{caseId:id,result:'confirmed',person:'Customer',paidRial:'200',rating:'5',notes:'Received and works'});assert.equal(record(id).data.state,'closed');assert.ok(record(id).data.deliveredAt.endsWith('Z'));const deliveryEvent=record(id).data.history.find(h=>h.mode==='deliver');assert.equal(deliveryEvent.toState,'delivered');assert.equal(deliveryEvent.fromState,'tested');
 const next=await post(support,'office_intake',intake);assert.notEqual(next.id,id);const history=await get(tech,'?code='+encodeURIComponent(qr));assert.equal(history.activeCaseId,next.id);assert.equal(history.total,2);const sameQr=await context.run(support,()=>print.GET(request('/api/after-sales/print?case='+next.id+'&kind=device_label&format=json')));assert.equal((await sameQr.json()).qrText,qr);const report=load('lib/service-report.ts').serviceReport([record(id)],today,today);assert.equal(report.people.find(p=>p.key==='tech2').repaired,1);assert.equal(report.people.find(p=>p.key==='tech1').repaired,0);assert.equal(report.people.find(p=>p.key==='tech2').partQuantity,1);
 for(let i=0;i<22;i++)seed('page-'+i,'as_case',{domain:'home',agentId:'',serial:'PAGE-'+i,model:'M',customer:'Paginated',state:'received',contactDay:today});const p1=await get(tech,'?q=Paginated'),p2=await get(tech,'?q=Paginated&page=2');assert.equal(p1.rows.length,20);assert.equal(p2.rows.length,2);assert.ok(!p1.rows.some(a=>p2.rows.some(b=>a.id===b.id)));
 const work=await context.run(admin,()=>load('lib/profile-work.ts').profileWork(tp));assert.ok(work.work.some(w=>w.target==='service-office:case:'+next.id),'Technician role cartable links the exact office case');

 // Follow a repair with partial physical handovers and installments.
 const warehouse=load('app/api/warehouse/service-repairs/route.ts'),queue=load('app/api/warehouse/dispatch/route.ts');
 seed('central','material_warehouse',{name:'انبار مرکزی',warehouseType:'storage',active:true,locations:[]});
 seed('outside','material_warehouse',{name:'انبار دیگر',warehouseType:'storage',active:true,locations:[]});
 const keeperAt=(store)=>actor(store+'-keeper',[],'home',{flowRoles:['inventory'],warehouses:['raw'],warehouseResponsibilities:[{warehouseId:store,role:'inventory'}]});
 const keeper=keeperAt('central'),otherKeeper=keeperAt('outside');
 assert.ok(load('lib/navigation-access.ts').warehouseNavigation(keeper).dispatch.some(entry=>entry.key==='dispatch'),'Raw-only central keeper can open the same UI queue as the API');
 const batch='batch-for-repair',code='01-14050914-0002',location='central|A-1-1-1';
 seed(batch,'receipt',{state:'stored',materialId:'material:01',warehouseId:'central',quantity:3000});
 sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)").run(batch,JSON.stringify({code,partCode:'01',part:'Part',unit:'unit',status:'تأیید'}),now);
 sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,'raw',3000)").run(batch+'@raw',batch);
 sql.prepare('INSERT INTO flow_slots(location,batch_id,quantity) VALUES(?,?,3000)').run(location,batch);
 const fresh=(await post(support,'office_intake',{...intake,serial:'REPAIR-CHAIN',customer:'Customer <print>'})).id;
 const doc=(kind,user=support,payment='')=>context.run(user,()=>print.GET(request('/api/after-sales/print?case='+fresh+'&kind='+kind+'&payment='+payment)));
 const balance=(stage)=>sql.prepare('SELECT quantity FROM inventory_balances WHERE item_id=? AND warehouse=?').get(batch,stage)?.quantity||0;
 async function call(handler,user,path,body,status=200){
  const res=await context.run(user,()=>handler(request(path,body))),data=await res.json();
  assert.equal(res.status,status,JSON.stringify(data));return data;
 }
 const listQueue=async(user)=> (await call(queue.GET,user,'/api/warehouse/dispatch?category=home')).rows;
 const detail=(user,status)=>call(warehouse.GET,user,'/api/warehouse/service-repairs?case='+fresh,undefined,status);
 const deliver=(body,status)=>call(warehouse.POST,keeper,'/api/warehouse/service-repairs',body,status);
 assert.equal((await doc('repair_estimate')).status,409);
 await post(tech,'diagnose',{...diagnosis,caseId:fresh,lines:[{...diagnosis.lines[0],quantity:'3'}]});
 const estimate=await doc('repair_estimate');assert.equal(estimate.status,200);assert.match(await estimate.text(),/Customer &lt;print&gt;/);
 assert.equal((await doc('repair_estimate',rep)).status,404);
 await post(support,'office_parts_request',{caseId:fresh},409);
 await post(coordinator,'authorize',{caseId:fresh,approved:true,notes:'Scope approved'});
 await post(support,'consent',{caseId:fresh,approved:true,person:'Customer',method:'phone',notes:'Cost approved'});
 await post(support,'office_parts_request',{caseId:fresh});
 await post(support,'office_parts_request',{caseId:fresh},409);
 assert.equal(balance('raw'),3000);
 const open=(await listQueue(keeper)).find(row=>row.sourceId===fresh);
 assert.equal(open.source,'office-repair');assert.equal(open.lines[0].quantity,2);
 assert.ok(!JSON.stringify(open).includes('Customer'));
 assert.equal((await listQueue(otherKeeper)).some(row=>row.sourceId===fresh),false);
 await detail(support,403);await detail(otherKeeper,403);
 const supply=await detail(keeper);assert.equal(supply.lines[0].stock[0].id,batch);
 const delivery={id:crypto.randomUUID(),caseId:fresh,requestId:supply.requestId,revision:supply.revision,partCode:'01',batchId:batch,location,quantity:'1',costRial:'50',scannedCode:code,confirmed:true};
 await deliver({...delivery,scannedCode:'different batch'},400);
 await deliver({...delivery,quantity:'3'},409);
 assert.equal(balance('raw'),3000);
 await deliver(delivery);
 assert.equal((await deliver(delivery)).repeated,true);assert.equal(balance('raw'),2000);
 assert.equal((await listQueue(keeper)).find(row=>row.sourceId===fresh).lines[0].quantity,1);
 await deliver({...delivery,id:crypto.randomUUID()},409);
 const finalDelivery={...delivery,id:crypto.randomUUID(),revision:(await detail(keeper)).revision};
 assert.equal((await deliver(finalDelivery)).complete,true);
 assert.equal((await listQueue(keeper)).some(row=>row.sourceId===fresh),false);
 assert.equal(balance('raw'),1000);assert.equal(balance('service:home:office'),2000);
 const repairLine=record(fresh).data.lines[0];
 await post(tech,'reserve',{caseId:fresh,allocations:[stocked.id,delivery.id,finalDelivery.id].map(lotId=>({lineId:repairLine.id,lotId,quantity:'1'}))});
 await post(tech,'repair',{caseId:fresh,notes:'Installed all parts'});
 assert.equal(balance('raw'),1000);assert.equal(balance('service:home:office'),0);
 await post(support,'office_repair_invoice',{caseId:fresh},409);
 assert.equal((await doc('invoice')).status,409,'The original print link enforces the repair invoice workflow');
 await post(tech,'test',{caseId:fresh,notes:'Passed',tests:[{name:'Pressure',value:'5',passed:true}]});
 await post(tech,'office_repair_invoice',{caseId:fresh},403);
 const payment={caseId:fresh,amountRial:'250',method:'card',reference:'PAY01',day:today};
 await post(support,'office_repair_payment',payment,409);
 await post(support,'office_repair_invoice',{caseId:fresh});
 await post(support,'office_repair_invoice',{caseId:fresh},409);
 assert.equal(record(fresh).data.repairInvoice.totalRial,'600');
 assert.match(await (await doc('repair_invoice')).text(),/صورت‌حساب تعمیر/);
 assert.match(await (await doc('invoice')).text(),/صورت‌حساب تعمیر/);
 assert.equal((await doc('repair_payment')).status,404);
 const paid=await post(support,'office_repair_payment',payment);
 assert.equal((await context.run(support,()=>api.POST(request('/api/after-sales',paid.body)))).status,200);
 await post(support,'office_repair_payment',payment,409);
 await post(support,'office_repair_payment',{...payment,amountRial:'351',reference:'PAY02'},409);
 const receipt=await doc('repair_payment',support,paid.body.id);
 assert.equal(receipt.status,200);assert.match(await receipt.text(),/مانده پس از این پرداخت ۳۵۰/);
 await post(support,'deliver',{caseId:fresh,day:today,person:'Customer',reference:'DEL-RETAIL',physicallyDelivered:true,accessoriesConfirmed:true});
 await post(support,'confirm',{caseId:fresh,result:'confirmed',person:'Customer',paidRial:'600',rating:'5',notes:'Working'});
 assert.equal(record(fresh).data.confirmation.paidRial,'250','Callback uses actual recorded receipts, including stale callers supplying the old input');
 assert.ok((await load('lib/after-sales.ts').serviceSteps(record(fresh))).some(step=>step.key.startsWith('office_repair_payment:')));
 await post(support,'office_repair_payment',{...payment,amountRial:'350',reference:'PAY02'});
 const billed=record(fresh).data;
 assert.equal(billed.repairPayments.length,2);
 assert.equal(billed.repairPayments.at(-1).remainingRial,'0');
 assert.equal(balance('raw'),1000);
 console.log('PASS home repair shortage and billing: real roles, stock scope, partial and duplicate handoff, actual consumption, estimate, immutable invoice, and partial settlement.');

 const legacy=load('lib/service-report.ts').serviceReport([{data:{contactDay:today,lines:[],repairedByName:'Legacy technician',repairedAt:now,tests:[{pass:false}]}}],today,today);assert.equal(legacy.people[0].failedTest,1,'Pre-worklog repair reports preserve failed-test counts');
 const tools=load('lib/mcp/tools.ts');assert.ok(tools.tools.some(t=>t.name==='get_office_service_devices'));sql.prepare("UPDATE reset_control SET phase='maintenance' WHERE id=1").run();await post(support,'office_intake',{...intake,serial:'FROZEN'},423);
 console.log('PASS office service: independent support/technician roles, atomic physical intake, durable QR across visits, private read-only label/lookup, server tariff calculation/no manual fallback, versioned consent, actual performer vs recorder, membership CAS rollback, exactly-once part consumption, tested physical delivery, device history/performance, bounded pages, MCP and maintenance freeze.');
})().catch(e=>{console.error(e);process.exitCode=1});
