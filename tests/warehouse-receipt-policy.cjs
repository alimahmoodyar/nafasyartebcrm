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

(async()=>{
 identity=owner;const admin=await auth.session(),now=new Date().toISOString(),policy=load('lib/material-warehouses.ts'),stock=load('lib/warehouse-stock.ts'),production=load('app/api/production/route.ts'),reset=load('lib/reset-contract.ts');
 const byId=id=>{const row=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return row&&{...row,data:JSON.parse(row.data)}};
 const balance=(id,stage)=>sql.prepare('SELECT quantity FROM inventory_balances WHERE item_id=? AND warehouse=?').get(id,stage)?.quantity||0;
 const config=(name,warehouseType='storage',directReceiptEnabled=false)=>({warehouseId:'',revision:0,name,warehouseType,directReceiptEnabled,quarantineWarehouseId:'',locations:['A-1-1-1'],active:true});
 const before=()=>JSON.stringify({records:sql.prepare('SELECT * FROM records').all(),receipts:entities('receipt'),balances:sql.prepare('SELECT * FROM inventory_balances').all(),slots:sql.prepare('SELECT * FROM flow_slots').all()});
 const fields=[{key:'quality',label:'Quality',type:'result',unit:'',min:'',max:'',required:true}];
 await op(admin,'material',{revision:0,code:'11',name:'Actual material',unit:'عدد',specs:'',fields});
 const m=entities('material')[0],receipt=wid=>({warehouseId:wid,materialId:m.id,day:'2026-11-04',quantity:'10',invoiceQuantity:'10',supplier:'Actual supplier',notes:'',maker:'',expiry:''});
 await op(admin,'receipt',receipt(''),400);assert.equal(entities('receipt').length,0,'Unconfigured integration never gets an empty-warehouse exception');
 await op(admin,'warehouse',config('Invalid direct line','production_line',true),400);assert.equal(entities('material_warehouse').length,0);
 await op(admin,'warehouse',config('Production line','production_line'));const line=entities('material_warehouse').find(w=>w.data.name==='Production line');
 await op(admin,'warehouse',config('No direct entry'));const disabled=entities('material_warehouse').find(w=>w.data.name==='No direct entry');
 for(const wid of [line.id,disabled.id]){const snapshot=before();await op(admin,'receipt',receipt(wid),400);assert.equal(before(),snapshot);}
 const saved=await op(admin,'warehouse',config('Receiving store','storage',true));const parent=entities('material_warehouse').find(w=>w.data.name==='Receiving store'),child=byId(parent.data.quarantineWarehouseId);
 assert.ok(child);assert.equal(child.data.parentId,parent.id);assert.equal(child.data.warehouseType,'quarantine');assert.equal(child.data.directReceiptEnabled,false);assert.equal(child.data.quarantineFor,parent.id);assert.equal(sql.prepare('SELECT count(*) n FROM inventory_balances').get().n,0,'Warehouse definition creates no stock');
 const count=entities('material_warehouse').length;const replay=await context.run(admin,()=>flow.POST(request('/api/flow','POST',saved.body)));assert.equal(replay.status,200);assert.equal((await replay.json()).repeated,true);assert.equal(entities('material_warehouse').length,count);
 const actor=(id,assignments,stages=['raw','quarantine'])=>{const permissions={read:['batch'],write:['batch'],eventStages:[],warehouses:stages,warehouseResponsibilities:assignments};sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES(?,?,?,'test','active',?,?,?)").run(id,id+'@test',id,JSON.stringify(permissions),now,now);return {userId:'local:'+id,name:id,isAdmin:false,permissions};};
 const inv=actor('receiver',[{warehouseId:parent.id,role:'inventory'}]),qc=actor('inspector',[{warehouseId:child.id,role:'qc'}]),other=actor('other',[{warehouseId:line.id,role:'inventory'}]);
 let catalogRead=await context.run(inv,()=>flow.GET(request('/api/flow','GET')));let data=await catalogRead.json();assert.equal(catalogRead.status,200,JSON.stringify(data));assert.deepEqual(data.warehouses.filter(w=>w.canReceive).map(w=>w.id),[parent.id]);assert.equal(data.warehouses.find(w=>w.id===parent.id).receiptQuarantine.id,child.id);assert.equal(data.warehouses.find(w=>w.id===parent.id).receiptQcMembers[0].id,'inspector');
 await op(other,'receipt',receipt(parent.id),403);await op(admin,'receipt',receipt(child.id),400);
 const stockBefore=before();await op(inv,'shelve',{receiptId:'missing',location:'A-1-1-1'},400);assert.equal(before(),stockBefore);
 const created=await op(inv,'receipt',{...receipt(parent.id),to:'line',quarantineWarehouseId:line.id});let batch=entities('receipt').find(r=>r.data.actor===inv.userId);assert.ok(batch);assert.equal(batch.data.quarantineWarehouseId,child.id);assert.equal(batch.data.warehouseId,parent.id);assert.equal(batch.data.qcOwner,'inspector');assert.equal(batch.data.state,'pending_qc');assert.equal(balance(batch.id,'quarantine'),10000);assert.equal(balance(batch.id,'line'),0);assert.equal(balance(batch.id,'raw'),0);
 let tasks=sql.prepare("SELECT * FROM duty_runs WHERE template_id LIKE 'material:%'").all();assert.ok(tasks.some(t=>t.assignee==='inspector'&&t.state==='open'&&JSON.parse(t.data).quarantineWarehouseId===child.id&&load('lib/duties.ts').dutyVisible(qc,JSON.parse(t.data))),'QC is assigned to the actual quarantine staff automatically');
 const qcTask=tasks.find(t=>t.assignee==='inspector'&&t.state==='open');assert.ok(await context.run(qc,()=>load('lib/duties.ts').taskAccess(qcTask.id,qc)),'Scoped quarantine inspector can open the assigned QC task');
 data=await (await context.run(qc,()=>flow.GET(request('/api/flow','GET')))).json();assert.ok(data.entities.find(r=>r.id===batch.id)?.data.canInspect,'Scoped quarantine inspector sees the receipt');
 await op(inv,'incoming_qc',{receiptId:batch.id,accepted:'10',values:{quality:'pass'},notes:'Fake approval'},403);
 await op(inv,'shelve',{receiptId:batch.id,location:'A-1-1-1'},400);
 const move=await context.run(admin,()=>production.POST(request('/api/production','POST',{id:crypto.randomUUID(),mode:'move',batchId:batch.id,from:'quarantine',to:'line',quantity:'10'})));assert.equal(move.status,400);assert.equal(balance(batch.id,'line'),0);
 await op(qc,'incoming_qc',{receiptId:batch.id,accepted:'8',values:{quality:'pass'},notes:'Eight physically accepted'});assert.equal(balance(batch.id,'raw'),0,'QC alone never makes stock available');
 await op(inv,'shelve',{receiptId:batch.id,location:'A-1-1-1',materialRevision:byId(m.id).revision,placed:true});assert.equal(balance(batch.id,'raw'),8000);assert.equal(balance(batch.id,'quarantine'),2000);assert.equal(balance(batch.id,'line'),0);
 data=await (await context.run(inv,()=>flow.GET(request('/api/flow','GET')))).json();const entries=stock.materialStockEntries(data,inv);assert.equal(entries.find(e=>e.row.id===batch.id&&e.warehouse==='quarantine').warehouseId,child.id);assert.equal(entries.find(e=>e.row.id===batch.id&&e.warehouse==='raw').warehouseId,parent.id);
 const altered=await context.run(inv,()=>flow.POST(request('/api/flow','POST',created.body)));assert.equal(altered.status,200);assert.equal(balance(batch.id,'raw'),8000);assert.equal(entities('receipt').length,1);
 const defs=()=>JSON.stringify(entities('material_warehouse'));let snap=defs();await op(admin,'warehouse',{...child.data,warehouseId:child.id,revision:child.revision,active:false},400);assert.equal(defs(),snap);
 const legacy={code:'LEGACY-IN',partCode:'11',part:'Actual material',date:'2026-11-01',quantity:'4',unit:'عدد',supplier:'Historical supplier',status:'تأیید',test:'Old manual status is not a QC decision'};sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('legacy-in','batch',?,?)").run(JSON.stringify(legacy),now);
 const opening={id:crypto.randomUUID(),mode:'opening',batchId:'legacy-in',warehouseId:parent.id,quantity:'4',to:'line'};
 let result=await context.run(admin,()=>production.POST(request('/api/production','POST',opening)));assert.equal(result.status,400);assert.equal(balance('legacy-in','line'),0);
 const openingOp=async(u,args,status)=>{const res=await context.run(u,()=>production.POST(request('/api/production','POST',{id:crypto.randomUUID(),...args})));assert.equal(res.status,status,await res.clone().text());return res.json();};
 const openingInput={...opening,to:'quarantine'};
 await openingOp(admin,openingInput,409);
 await openingOp(inv,{mode:'opening_control',open:true,revision:0,confirmed:true},403);
 await openingOp(admin,{mode:'opening_control',open:true,revision:0,confirmed:true},200);
 await openingOp(other,openingInput,403);
 await openingOp(inv,openingInput,200);assert.equal(byId('legacy-in').data.state,'pending_qc');assert.equal(byId('legacy-in').data.quarantineWarehouseId,child.id);assert.equal(balance('legacy-in','quarantine'),4000);assert.equal(JSON.parse(sql.prepare("SELECT payload FROM records WHERE id='legacy-in'").get().payload).status,'قرنطینه');
 const adjustment={mode:'opening_adjust',batchId:'legacy-in',quantity:'3',revision:1,reason:'Physical recount',confirmed:true};
 await openingOp(other,adjustment,403);
 await openingOp(inv,{...adjustment,reason:'   '},400);
 await openingOp(inv,adjustment,200);
 assert.equal(balance('legacy-in','quarantine'),3000);
 assert.equal(byId('legacy-in').data.quantity,3000);
 assert.equal(balance(batch.id,'raw'),8000);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM access_audit WHERE action='opening_stock_quantity' AND target='legacy-in' AND actor=?").get(inv.userId).n,1);
 await openingOp(inv,adjustment,409);
 const openingView=await (await context.run(admin,()=>production.GET(request('/api/production','GET')))).json();
 assert.equal(openingView.opening.open,true);
 assert.equal(openingView.openingHistory[0].quantity,3000);
 const originalBatch=db.batch;
 db.batch=async statements=>{
  sql.prepare("UPDATE flow_entities SET revision=revision+1,data=json_set(data,'$.open',0) WHERE id='warehouse:opening-control'").run();
  return originalBatch(statements);
 };
 try{await openingOp(inv,{...adjustment,quantity:'2',revision:2},409);}finally{db.batch=originalBatch;}
 assert.equal(balance('legacy-in','quarantine'),3000,'Close during edit rolls back all inventory and audit changes');
 await openingOp(inv,{...adjustment,quantity:'2',revision:2},409);
 await op(inv,'edit_receipt',{receiptId:'legacy-in',revision:2,materialId:m.id,quantity:'2',day:'2026-11-04',notes:'Cannot bypass opening gate'},409);
 assert.equal(balance('legacy-in','quarantine'),3000);
 await openingOp(admin,{mode:'opening_control',open:true,revision:2,confirmed:true},200);
 await op(qc,'start_incoming_qc',{receiptId:'legacy-in'});
 await openingOp(inv,{...adjustment,quantity:'2',revision:3},409);
 await op(admin,'material',{revision:0,code:'12',name:'No QC template yet',unit:'عدد',specs:''});
 const newStock={id:crypto.randomUUID(),mode:'opening',materialId:'material:12',warehouseId:parent.id,quantity:'5',to:'quarantine',manufacturerLot:'LEGACY-LOT'};
 const createdOpening=await openingOp(inv,newStock,200);
 assert.match(createdOpening.batchId,/^batch:12-/);
 assert.equal((await openingOp(inv,newStock,200)).batchId,createdOpening.batchId);
 assert.equal(byId(createdOpening.batchId).data.state,'awaiting_qc_template');
 assert.equal(balance(createdOpening.batchId,'quarantine'),5000);
 const newRecord=()=>JSON.parse(sql.prepare('SELECT payload FROM records WHERE id=?').get(createdOpening.batchId).payload);
 assert.equal(newRecord().manufacturerLot,'LEGACY-LOT');
 await openingOp(inv,{...adjustment,batchId:createdOpening.batchId,quantity:'6',revision:1},200);
 assert.equal(newRecord().quantity,'6');
 assert.equal(balance(createdOpening.batchId,'quarantine'),6000);
 await openingOp(admin,{mode:'opening_control',open:false,revision:3,confirmed:true},200);
 await openingOp(inv,{...newStock,id:crypto.randomUUID()},409);
 if(process.argv.includes('--opening-only')){console.log('PASS opening stock: default closed, scoped roles, audited adjustment, concurrent close and QC freeze');return;}
 let raced=false;const raceBefore=before();db.batch=async statements=>{if(!raced){raced=true;sql.prepare('UPDATE flow_entities SET revision=revision+1 WHERE id=?').run(parent.id);}return originalBatch(statements)};try{await op(inv,'receipt',receipt(parent.id),409);}finally{db.batch=originalBatch;}assert.equal(before(),raceBefore,'Concurrent policy changes roll back the receipt, stock and trace together');
 const latest=byId(parent.id);await op(admin,'warehouse',{...latest.data,warehouseId:latest.id,revision:latest.revision,directReceiptEnabled:false});snap=before();await op(inv,'receipt',receipt(parent.id),400);assert.equal(before(),snap);
 const same=await context.run(inv,()=>flow.POST(request('/api/flow','POST',created.body)));assert.equal(same.status,200,'Replay of a committed receipt remains read-only after disabling future ingress');assert.equal(before(),snap);
 // Definition, child creation and stock must all remain frozen during reset.
 sql.exec("UPDATE reset_control SET phase='maintenance',internal=0");const defBefore=defs();await op(admin,'warehouse',config('Frozen receive','storage',true),423);assert.equal(defs(),defBefore);sql.exec("UPDATE reset_control SET phase='idle',internal=0");
 for(const scope of ['operations','full']){sql.exec('BEGIN');for(const table of Object.keys(reset.resetTables))sql.exec('DELETE FROM '+table+' WHERE '+reset.resetWhere(table,scope));assert.equal(entities('material_warehouse').some(w=>w.id===child.id),scope==='operations');assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);sql.exec('ROLLBACK');}
 const token={user:admin,scope:'read_write',tokenId:null};
 const warehouseTool=catalog.tools.find(t=>t.name==='save_material_warehouse'),workspace=load('lib/assistant-workspace.ts');
 const form=workspace.operationForm(warehouseTool,{},'flow','تعریف انبار');assert.equal(form.args.directReceiptEnabled,false);assert.equal(form.args.warehouseType,'storage');for(const label of Object.values(form.schema.properties.warehouseType.enumLabels))assert.ok(/[\u0600-\u06ff]/.test(label));
 const editForm=workspace.operationForm(warehouseTool,{warehouseId:parent.id,revision:byId(parent.id).revision,name:'Preserve current policy'},'flow','ویرایش');assert.equal(editForm.args.directReceiptEnabled,undefined,'Partial assistant edits preserve the current server policy');
 const mcpCount=entities('material_warehouse').length;await catalog.executeTool('save_material_warehouse',{id:crypto.randomUUID(),confirmed:true,...config('MCP receiving','storage',true)},base,token);assert.equal(entities('material_warehouse').length,mcpCount+2,'MCP creates the same atomic receiving parent and child');
 assert.equal(catalog.tools.find(t=>t.name==='initialize_batch_stock').inputSchema.properties.to.enum.join(','),'quarantine');await assert.rejects(()=>catalog.executeTool('receive_material_batch',{id:crypto.randomUUID(),confirmed:true,...receipt(line.id),maker:'',manufacturerLot:'',purchase:'',specs:'',discrepancyNotes:'',purchaseOrderId:''},base,token),e=>e.status===400);
 console.log('PASS direct material entry law: explicit receiving flag, no line/unconfigured/admin/MCP bypass, atomic internal quarantine definition, scoped inspector/tasks, split QC then shelf, physical stock attribution, opening stock also quarantined, replay, disabled config, freeze/reset/FK integrity.');
})().catch(e=>{console.error(e);process.exitCode=1});
