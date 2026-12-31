// Isolated SA5/SA10 station, QC and warehouse integration test.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
let beforeBatch=null;
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){if(beforeBatch){const hook=beforeBatch;beforeBatch=null;hook();}sql.exec('SAVEPOINT api_batch');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('RELEASE api_batch');return r;}catch(e){sql.exec('ROLLBACK TO api_batch; RELEASE api_batch');if(process.env.QC_DEBUG)console.log(e.message);throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let barcodeModule=null;let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
let tick=Date.now();class Clock extends Date{constructor(...a){super(...(a.length?a:[tick]))}static now(){return tick}}
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='@bwip-js/generic')return barcodeModule;if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);if(p.endsWith('.json'))return {default:require(p)};return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,structuredClone,Date:Clock,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}







const ctx=load('lib/mcp/context.ts').mcpActor,api=load('app/api/workflow-scan/route.ts');
const all=load('lib/permissions.ts').allPermissions,admin={userId:'owner',name:'Owner',isAdmin:true,permissions:all};let user=admin;
const entity=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),'2026-11-13','2026-11-13');
const record=(id,kind,payload)=>sql.prepare('INSERT INTO records(id,kind,payload,created) VALUES(?,?,?,?)').run(id,kind,JSON.stringify(payload),'2026-11-13');
function actor(id,p){const u={userId:'local:'+id,name:id,isAdmin:false,permissions:{read:[],write:[],eventStages:[],...p}};sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES(?,?,?,'test','active',?,?,?)").run(id,id+'@example.test',id,JSON.stringify(u.permissions),'2026-11-13','2026-11-13');return u;}
// Match D1: concurrent requests can read the same snapshot but batch writers run serially.
let tail=Promise.resolve();const batchWrite=db.batch.bind(db);
db.batch=stmts=>{const job=tail.then(()=>batchWrite(stmts));tail=job.catch(()=>{});return job;};
const nodeCrypto=require('node:crypto'),uuid=()=>crypto.randomUUID();
const station=load('app/api/board-station/route.ts'),registry=load('lib/registered-board.ts'),rules=load('lib/board-station.ts');
const qc=load('app/api/quality/reports/route.ts'),worker=load('app/api/worker-inventory/route.ts'),dest=load('app/api/fulfillment/route.ts');
const catalog=load('lib/mcp/tools.ts'),flow=load('app/api/flow/route.ts'),contract=load('lib/serial-qc-contract.ts');
const base='https://test.local',line='line-store',central='materials',at=new Date().toISOString();
const keeper=(id,w)=>actor(id,{flowRoles:['inventory'],warehouseResponsibilities:[{warehouseId:w,role:'inventory'}],warehouses:w===line?['line','finished']:['finished','raw']});
const op=actor('programmer',{}),inspector=actor('qc',{flowRoles:['qc']}),inspector2=actor('qc2',{flowRoles:['qc']});
const production=actor('prod',{flowRoles:['production']}),lk=keeper('linekeeper',line),ck=keeper('receiver',central),outsider=actor('other',{serviceAgentId:'other',serviceRoles:['agent'],serviceDomains:['home']});
for(const [id,profile,warehouse] of [['programmer','board-operator'],['linekeeper','line-store',line],['receiver','central-store',central]])
 entity('member-role-assignment:'+id,'member_role_assignment',{memberId:id,bindings:[{profileId:profile,warehouseIds:warehouse?[warehouse]:[]}]});
entity(line,'material_warehouse',{name:'خط تولید',warehouseType:'production_line',active:true,periodOpening:true,locations:[]});
entity(central,'material_warehouse',{name:'انبار مواد اولیه',warehouseType:'storage',active:true,stockCategories:['raw','finished']});
entity('wrong','material_warehouse',{name:'قطعات',warehouseType:'storage',active:true,stockCategories:['raw']});
const row=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return r?{...r,data:JSON.parse(r.data)}:null};
const qty=(id,warehouse='line')=>sql.prepare('SELECT quantity FROM inventory_balances WHERE item_id=? AND warehouse=?').get(id,warehouse)?.quantity||0;
const paths=new Map([[worker,'/api/worker-inventory'],[dest,'/api/fulfillment'],[qc,'/api/quality/reports'],[flow,'/api/flow'],[api,'/api/workflow-scan']]);
async function call(handler,u,body,expected=200,query=''){
 const r=await ctx.run(u,()=>handler[body?'POST':'GET'](new Request(base+paths.get(handler)+query,body?{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:JSON.stringify(body)}:{})));
 const d=await r.json();assert.equal(r.status,expected,[paths.get(handler),u.name,body?.mode||query,d.error].join(' '));return d;
}
const queue=(u=inspector,status=200)=>call(qc,u,null,status,'?serialQc=queue');
const detail=async(s,u=inspector)=> (await call(qc,u,null,200,'?serialQc=detail&serial='+s)).row;
const idbody=(mode,p)=>({id:uuid(),confirmed:true,mode,...p});
const mcp=(u,name,args,scope='write')=>catalog.executeTool(name,args,base,{user:u,scope,tokenId:null});
const units=[['000051','SA5',1],['000102','SA10',2]];
const keys=nodeCrypto.generateKeyPairSync('rsa',{modulusLength:2048}),agent=Buffer.from(keys.publicKey.export({format:'jwk'}).n,'base64url').toString('hex');
async function program([serial,model,n]){
 const firmware='firmware:'+model,board='SOSHYA STM32F030C8',chip='0102030405060708090a0b0'+n;
 // Only an in-memory stand-in for the USB client and image. No physical target.
 const bytes=new TextEncoder().encode(':020000040800F2\n:0A000000C01F0020090000080000E6\n:00000001FF\n'),sha256=nodeCrypto.createHash('sha256').update(bytes).digest('hex');
 record(model,'product',{model,name:'سوشیا '+model,code:'P'+n,status:'فعال'});
 record(firmware,'firmware',{version:'DEMO',board,deviceModel:model});
 rules.testedReleases.push({versionId:firmware,productId:model,board,deviceModel:model,sha256,protocol:'HN-SWD-2'});
 await bucket.put(firmware,bytes.buffer);
 sql.prepare('INSERT INTO firmware_files VALUES(?,?,?,?,?,?,?)').run(firmware,firmware,'sample.hex',bytes.length,sha256,at,'fixture');
 sql.prepare('INSERT INTO board_station_policy VALUES(?,?,?,1,?,1,?)').run(model,firmware,sha256,'admin','HN-SWD-2');
 sql.prepare('INSERT INTO serial_runs VALUES(?,?,?,?,?,?)').run('run'+serial,model,op.userId,'today',JSON.stringify({serialGeneration:'HN-SWD-2',model}),at);
 sql.prepare('INSERT INTO serial_reservations VALUES(?,?,?)').run(serial,'run'+serial,model);
 const post=(p,u=op,key)=>ctx.run(u,()=>station.POST(new Request(base+'/api/board-station',{method:'POST',headers:key?{authorization:'Bearer '+key}:{origin:base},body:JSON.stringify(p)})));
 const issue={agent,chip,memory:'keep',action:'issue',body:serial,product:model,revision:'1'};
 assert.equal((await post(issue,inspector)).status,403);
 const r=await post(issue),ticket=await r.json();assert.equal(r.status,200,ticket.error);
 const [secret]=nodeCrypto.privateDecrypt({key:keys.privateKey,oaepHash:'sha256'},Buffer.from(ticket.sealed,'base64')).toString().split('|');
 const command=(action,code)=>post({action,uid:chip,body:serial,sha256,...code?{code}:{}},op,secret);
 assert.equal((await command('inspect')).status,200);
 const image=await command('image');assert.equal(image.status,200);assert.deepEqual(new Uint8Array(await image.arrayBuffer()),bytes);
 assert.ok(!(await queue()).rows.some(x=>x.serial===serial));
 const code=Array.from({length:10000},(_,i)=>serial+String(i).padStart(4,'0')).find(c=>rules.matchesBoard(serial,chip,c));
 const done=await command('complete',code);assert.equal(done.status,200,(await done.json()).error);
 assert.equal((await command('complete',code)).status,200);
 const url=(await registry.deviceLabels(db,base,[serial])).get(serial);assert.ok(url);
 const scan=await call(api,inspector,null,200,'?code='+encodeURIComponent(url));
 assert.equal(scan.actions.filter(a=>a.target==='serial-qc:'+serial).length,1);
 await call(api,inspector,null,404,'?code='+encodeURIComponent(url+'x'));
}
(async()=>{
 for(const unit of units)await program(unit);
 console.log('PASS two authenticated station issues, transfers, receipt replays and printed QR routes');

 const snapshotBoard=()=>sql.prepare("SELECT * FROM board_station_jobs ORDER BY body").all(),original=snapshotBoard();
 const oldStock=()=>sql.prepare("SELECT * FROM inventory_balances WHERE item_id='legacy'").all();
 record('legacy','device',{code:'old-device',product:'SA5'});entity('legacy','build',{state:'finished',lineReceived:true,materialsConsumed:true});
 sql.prepare("INSERT INTO inventory_balances VALUES('old','legacy','finished',1000)").run();
 const old=oldStock(),oldBuild=row('legacy');
 for(const u of [op,lk,ck,production,outsider])await queue(u,403);
 assert.equal((await queue(admin)).rows.length,2);
 assert.equal((await mcp(inspector,'get_serial_qc',{serialQc:'queue'},'read')).rows.length,2);
 const answers=keys=>Object.fromEntries(keys.map(k=>[k,'pass']));
 const measurement={...answers(Object.keys({...contract.connections,...contract.appearance,...contract.leaks,...contract.senses})),panel:'95',reference:'95.2',temperature:'23',low:'9',high:'16',fan:'1300',outlet:'0.5',min:'7',max:'15'};
 const qcBody=(item,a,result='pass')=>({mode:'serial_qc',serial:item.serial,revision:item.revision,generation:item.generation,buildRevision:item.buildRevision,stage:item.stage,requestId:uuid(),result,notes:result==='fail'?'label failure':'',answers:a});
 for(const [serial,model,n] of units){
  const u=n===1?admin:inspector,v=n===1?inspector2:admin;
  let item=await detail(serial,u);assert.equal(item.stage,'device');
  const data={...measurement,outlet:n===1?'0.5':'0.7'};
  const initial=qcBody(item,data);
  for(const a of [op,lk,ck,production,outsider])await call(qc,a,initial,403);
  for(const invalid of [{fan:'1299'},{outlet:'0.49'},{outlet:'0.71'},{high:'8'},{min:'17'},{tankLabel:''},{frontLabel:'fail'},{air:'fail'},{nebulizer:'fail'},{sound:'suspect'}])
   await call(qc,u,qcBody(item,{...data,...invalid}),400);
  const retry=qcBody(item,{...data,sound:'suspect'},'pending');await call(qc,u,retry);tick+=100;
  await call(qc,u,initial,409);item=await detail(serial,u);
  const good=qcBody(item,{...data,sound:'suspect',soundDetail:'fixture',soundResult:'pass'});
  const {mode,...payload}=good;
  await assert.rejects(()=>mcp(u,'record_serial_qc',{...payload,confirmed:true},'read'));
  if(n===2)assert.equal((await mcp(u,'record_serial_qc',{...payload,confirmed:true})).stage,'pack');
  else await call(qc,u,good);
  assert.equal((await call(qc,u,good)).replayed,true);
  item=await detail(serial,v);assert.equal(item.stage,'pack');assert.equal(item.first.by,u.name);
  const pack={...answers(Object.keys({...contract.packing,...contract.labels})),backCode:serial,cartonCode:serial};
  tick+=299999;await call(qc,v,qcBody(item,pack),409);tick++;
  for(const k of Object.keys({...contract.labels,...contract.packing}))await call(qc,v,qcBody(item,{...pack,[k]:'fail'}),400);
  for(const k of ['cartonCode','backCode'])await call(qc,v,qcBody(item,{...pack,[k]:'000111'}),400);
  await call(qc,v,qcBody(item,{...pack,cartonCode:'000111'},'fail'));tick++;
  item=await detail(serial,v);assert.equal(item.stage,'pack');
  const done=qcBody(item,pack);assert.equal((await call(qc,v,done)).stage,'done');assert.ok((await call(qc,v,done)).replayed);
  const state=row('serial-qc:'+serial).data;
  assert.equal(state.first.by,u.name);assert.equal(state.last.by,v.name);assert.equal(Date.parse(state.last.at)-Date.parse(state.first.at),300001);
  assert.equal((await queue()).rows.length,2-n);
 }
 console.log('PASS QC actors, MCP, timer / recheck / labels, thresholds and duplicates');
 const wh=()=>call(worker,lk),waiting=async serial=>(await wh()).waiting.find(r=>r.serial===serial);
 const makeReceipt=async serial=>idbody('receive_station',{...await waiting(serial),labelVerified:true,scannedCode:serial});
 const posted=async (serial,u=lk)=>{
  const receipt=await makeReceipt(serial),id='device:'+serial;
  for(const a of [ck,inspector,production,op,outsider])await call(worker,a,receipt,403);
  await call(worker,u,{...receipt,scannedCode:'000099'},400);
  await call(worker,u,{...receipt,labelVerified:false},400);
  await call(worker,u,{...receipt,materialPolicy:'forged'},409);
  await call(worker,u,receipt);assert.equal((await call(worker,u,receipt)).repeated,true);
  await call(worker,u,{...receipt,id:uuid()},409);
  assert.equal(qty(id,'line_finished'),1000);assert.equal(await waiting(serial),undefined);
  const passport=await call(qc,inspector,null,200,'?device='+id);
  assert.equal(passport.serialQc.history.length,4);
  const ready=(await wh()).lineFinished.find(x=>x.serial===serial);assert.ok(ready);
  const send=idbody('dispatch_finished',{deviceId:id,revision:ready.revision,warehouseId:central,scannedCode:serial});
  await call(worker,ck,send,403);await call(worker,u,{...send,warehouseId:'wrong'},400);
  await call(worker,u,send);assert.ok((await call(worker,u,send)).repeated);
  assert.equal(qty(id,'line_finished'),0);assert.equal(qty(id,'product_transit'),1000);assert.equal(qty(id,'finished'),0);
  const hand=idbody('receive',{handoffId:send.id,deviceIds:[id],scannedCodes:[serial],warehouseId:central});
  await call(dest,lk,hand,403);await call(dest,ck,{...hand,scannedCodes:['000099']},400);
  await call(dest,u===admin?admin:ck,hand);
  assert.equal(qty(id,'product_transit'),0);assert.equal(qty(id,'finished'),1000);assert.equal(row(send.id).data.state,'closed');
  assert.equal((await wh()).lineFinished.length,0);
 };
 assert.equal((await wh()).waiting.length,2);
 for(const [s] of units)assert.equal((await waiting(s)).materialPolicy,'before_count');
 sql.exec('SAVEPOINT grouped');
 const items=[];
 async function scanLabel(user,serial,workspace,expected=200){
  const url=(await registry.deviceLabels(db,base,[serial])).get(serial);
  return (await call(api,user,null,expected,'?'+new URLSearchParams({workspace,code:url}))).actions;
 }
 for(const [serial] of units){
  const route=await scanLabel(lk,serial,'warehouse-role:'+line);
  assert.equal(route.length,1);assert.equal(route[0].id,'line-intake');assert.ok(route[0].target.endsWith(serial));
  await call(worker,lk,await makeReceipt(serial));
  assert.equal((await scanLabel(lk,serial,'line-store'))[0].id,'serial-out');
  const pages=await mcp(lk,'get_worker_inventory',{view:'serials',serial},'read');
  assert.equal(pages.lineFinished.length,1);assert.equal(pages.lineFinished[0].serial,serial);
  const label=(await registry.deviceLabels(db,base,[serial])).get(serial);
  assert.equal((await mcp(lk,'resolve_workflow_label',{workspace:'warehouse-role:'+line,code:label},'read')).actions[0].id,'serial-out');
  await call(worker,ck,null,403,'?view=serials&serial='+serial);
  const r=(await wh()).lineFinished.find(x=>x.serial===serial);
  items.push({deviceId:r.id,revision:r.revision,scannedCode:serial});
 }
 const group=idbody('dispatch_finished',{items,warehouseId:central});
 await call(worker,ck,group,403);
 await call(worker,lk,{...group,items:[items[0],items[0]]},400);
 await call(worker,lk,{...group,items:[items[0],{...items[1],scannedCode:'000099'}]},400);
 assert.equal((await wh()).lineFinished.length,2);
 const args={mode:group.mode,id:group.id,confirmed:true,data:{items,warehouseId:central}};
 await assert.rejects(()=>mcp(ck,'worker_inventory_apply',args));
 await mcp(lk,'worker_inventory_apply',args);assert.ok((await mcp(lk,'worker_inventory_apply',args)).repeated);
 assert.equal((await wh()).inTransit[0].pending.length,2);
 for(const [i,item] of items.entries()){
  const a=await scanLabel(ck,item.scannedCode,'warehouse-role:'+central);
  assert.equal(a.length,1);assert.equal(a[0].code,item.scannedCode);assert.equal(a[0].id,'serial-in:'+group.id);
  const rec=idbody('receive',{handoffId:group.id,warehouseId:central,deviceIds:[item.deviceId],scannedCodes:[item.scannedCode]});
  await call(dest,lk,rec,403);
  await call(dest,ck,{...rec,deviceIds:['device:000099']},409);
  await call(dest,ck,{...rec,scannedCodes:['000099']},400);
  if(!i)await call(dest,ck,{...rec,reportShortage:true},400);
  if(i===0){
   const {mode,...payload}=rec;
   const args={...payload,reportShortage:false,notes:''};
   await mcp(ck,'receive_finished_handoff',args);assert.ok((await mcp(ck,'receive_finished_handoff',args)).repeated);
  }else{await call(dest,ck,rec);assert.ok((await call(dest,ck,rec)).repeated)}
  await call(dest,ck,{...rec,id:uuid()},409);
  assert.equal(qty(item.deviceId,'finished'),1000);assert.equal(qty(item.deviceId,'product_transit'),0);
  assert.equal((await wh()).inTransit[0]?.pending.length||0,1-i);
  const h=(await call(dest,ck)).handoffs.find(h=>h.id===group.id);
  assert.equal(h.data.pending.length,1-i);assert.equal(h.data.received.length,i+1);assert.equal(h.data.state,i?'closed':'pending');
  if(!i)assert.equal(qty(items[1].deviceId,'product_transit'),1000);
 }
 console.log('PASS mixed QR group, incorrect, duplicate, partial, posted and closed');
 sql.exec('ROLLBACK TO grouped; RELEASE grouped');
 sql.exec('SAVEPOINT before_opening');
 for(const [s,,n] of units)await posted(s,n===1?admin:lk);
 console.log('PASS without BOM, receipt > line > transit > destination');
 sql.exec('ROLLBACK TO before_opening; RELEASE before_opening');

 const bomApi=load('app/api/bom-effectivity/route.ts');paths.set(bomApi,'/api/bom-effectivity');
 const qa=actor('assurance',{read:['product'],qmsRoles:['qa']});
 for(const code of ['101','102'])entity('material:'+code,'material',{code,name:'fixture '+code,unit:'عدد',kind:'raw'});
 const opening=idbody('period_opening',{lineAction:'post_rows',decisions:[],warehouseId:line,warehouseRevision:1,parts:['101','102'].map(code=>({id:'material:'+code,quantity:'10'}))});
 await call(flow,lk,opening,200,'?workspace='+encodeURIComponent('warehouse-role:'+line));
 const batch=code=>row('period-opening:'+JSON.stringify(['material',line,'material:'+code])).data.stockId;
 const balances=()=>['101','102'].map(code=>qty(batch(code)));
 const activate=async(model,n)=>{
  sql.prepare("INSERT INTO bom_versions VALUES(?,?,1,?,?,'admin')").run('bom-'+model,model,JSON.stringify(['101','102'].map((partCode,i)=>({partCode,unit:'عدد',name:'fixture',quantity:String(n+i)}))),at);
  const preview={mode:'preview',productId:model,bomId:'bom-'+model,scope:'future',notes:'fixture'};
  await call(bomApi,lk,preview,403);
  const {token}=await call(bomApi,qa,preview);
  await call(bomApi,qa,{...preview,mode:'apply',id:uuid(),confirmed:true,token,qualityConfirmed:true});
 };
 assert.deepEqual(balances(),[10000,10000]);
 await activate('SA5',1);
 const closeOpening=()=>sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.periodOpening',json('false')),revision=revision+1 WHERE id=?").run(line);
 sql.exec('SAVEPOINT during_count');
 await posted('000051');closeOpening();await posted('000102');await activate('SA10',2);
 assert.deepEqual(balances(),[10000,10000]);
 assert.equal(row('device:000051').data.lineReceipt.materialPolicy,'before_count');
 assert.equal(row('device:000102').data.lineReceipt.materialPolicy,'before_bom');
 assert.equal((await wh()).waiting.length,0);
 console.log('PASS open count with BOM, closed without effective BOM, no retroactive posting');
 sql.exec('ROLLBACK TO during_count; RELEASE during_count');
 const stale=await makeReceipt('000051');
 closeOpening();
 await call(worker,lk,stale,409);
 assert.equal((await waiting('000051')).materialPolicy,'bom:bom-SA5');
 const late=await makeReceipt('000102');assert.equal(late.materialPolicy,'before_bom');
 await activate('SA10',2);await call(worker,lk,late,409);
 const first=await makeReceipt('000051');
 sql.exec('SAVEPOINT shortage');
 sql.prepare("UPDATE inventory_balances SET quantity=0 WHERE item_id=? AND warehouse='line'").run(batch('102'));
 const denied=await call(worker,lk,first,409);assert.match(denied.error,/کسری/);
 assert.equal(qty(batch('101')),10000);assert.equal(row('device:000051'),null);
 sql.exec('ROLLBACK TO shortage;RELEASE shortage');
 sql.exec('SAVEPOINT fail_write');
 sql.exec("CREATE TRIGGER reject_late BEFORE INSERT ON flow_entities WHEN NEW.id='device:000051' BEGIN SELECT RAISE(ABORT,'constraint'); END");
 await call(worker,lk,first,409);assert.deepEqual(balances(),[10000,10000]);assert.equal(qty('device:000051','line_finished'),0);
 sql.exec('ROLLBACK TO fail_write; RELEASE fail_write');
 sql.exec('SAVEPOINT race');
 const outcomes=await Promise.all([first,{...first,id:uuid()}].map(body=>ctx.run(lk,()=>worker.POST(new Request(base+paths.get(worker),{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:JSON.stringify(body)})))));
 if(!outcomes.some(r=>r.status===200))console.error(await outcomes[0].text());assert.deepEqual(outcomes.map(x=>x.status).sort(),[200,409]);assert.deepEqual(balances(),[9000,8000]);
 sql.exec('ROLLBACK TO race;RELEASE race');
 await posted('000051');assert.deepEqual(balances(),[9000,8000]);
 await posted('000102');assert.deepEqual(balances(),[7000,5000]);
 for(const [serial,model] of units){
  const d=row('device:'+serial).data;
  assert.equal(d.bomId,'bom-'+model);assert.equal(d.materialsConsumed,true);assert.equal(d.warehouseId,central);
 }
 assert.deepEqual(snapshotBoard(),original);assert.deepEqual(oldStock(),old);assert.deepEqual(row('legacy'),oldBuild);
 assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);
 console.log('PASS shared BOM once per serial, wrong role, stale form, shortage, rollback, race, old inventory and history');

})().catch(e=>{console.error(e);process.exitCode=1});
