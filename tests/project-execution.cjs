const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
let beforeBatch=null;
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){if(beforeBatch){const hook=beforeBatch;beforeBatch=null;hook();}sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,structuredClone,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}




const ctx=load('lib/mcp/context.ts').mcpActor,api=load('app/api/project-execution/route.ts'),qcApi=load('app/api/quality/reports/route.ts');
const admin={userId:'owner',name:'Owner',isAdmin:true,permissions:load('lib/permissions.ts').allPermissions};let user=admin;
const entity=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),'2026-11-06','2026-11-06');
const row=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return {...r,data:JSON.parse(r.data)}};
const balance=(id,wh)=>sql.prepare('SELECT quantity FROM inventory_balances WHERE item_id=? AND warehouse=?').get(id,wh)?.quantity||0;
const request=(path,body)=>new Request('https://test.local'+path,{method:'POST',headers:{origin:'https://test.local','Content-Type':'application/json'},body:JSON.stringify(body)});
const operation=(mode,data={})=>({id:crypto.randomUUID(),confirmed:true,mode,projectId:'project',unitId:'unit',revision:row('project').revision,...data});
async function post(b,status=200){const r=await ctx.run(user,()=>api.POST(request('/api/project-execution',b))),d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;}
(async()=>{
entity('position','production_position',{title:'Project worker position',active:true});entity('m','material',{code:'11',name:'Raw',unit:'عدد'});
sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('product','product',?,'2026-11-06')").run(JSON.stringify({code:'30100012',name:'Project device',model:'P'}));
sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('batch','batch',?,'2026-11-06')").run(JSON.stringify({code:'BATCH',partCode:'11',part:'Raw',unit:'عدد',status:'تأیید'}));
sql.prepare("INSERT INTO bom_versions(id,product_id,version,lines,actor,created) VALUES('base','product',1,?,'owner','2026-11-06')").run(JSON.stringify([{partCode:'11',name:'Raw',unit:'عدد',quantity:'8'}]));
entity('price','cost_price',{batchId:'batch',unitCost:'100'});
entity('project','build_project',{executionVersion:2,title:'Customer project',warranty:{months:12},state:'open',units:[{id:'unit',title:'Custom device',bomId:'base',approved:{version:1},lines:[{materialId:'m',partCode:'11',unit:'عدد',quantity:10000}]}],workerAllocations:[],movements:[],history:[],times:[],expenses:[],requests:[],issues:[],commitments:[],budgets:[],remaining:'0'});
sql.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES('opening','opening','{}','owner','2026-11-06',1)").run();sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES('batch@line','batch','line',20000)").run();sql.prepare("INSERT INTO inventory_entries(id,operation_id,item_id,warehouse,delta) VALUES('opening','opening','batch','line',20000)").run();
await post(operation('allocate',{positionId:'position',batchId:'batch',quantity:'12',scannedCode:'BATCH'}));assert.equal(balance('batch','line'),8000);assert.equal(balance('batch','worker:position'),12000);
await post(operation('request_quality'));assert.equal(row('project').data.units[0].executionState,'awaiting_template');assert.equal(sql.prepare("SELECT COUNT(*) n FROM records WHERE kind='device'").get().n,0);
const fields=[{key:'visual',label:'Visual',type:'result',unit:'',min:'',max:'',required:true}];sql.prepare('INSERT INTO quality_templates(id,product_id,version,title,fields,created,created_by) VALUES(?,?,?,?,?,?,?)').run('qc','product',1,'Project QC',JSON.stringify(fields),'2026-11-06','owner');
await post(operation('request_quality'));let unit=row('project').data.units[0];assert.ok(unit.deviceId);assert.equal(balance('batch','worker:position'),12000,'Completion/QC request does not consume');
const keeper={userId:'stock',name:'Line keeper',isAdmin:false,permissions:{read:['batch'],write:[],eventStages:[],flowRoles:['inventory'],warehouses:['line']}};
async function actions(){
 const resp=await ctx.run(keeper,()=>api.GET(new Request('https://test.local/api/project-execution?projectId=project')));
 assert.equal(resp.status,200);
 return (await resp.json()).project.data.units[0].lineActions;
}
assert.equal((await actions()).reconcile,false,'await quality');
let qr=await ctx.run(admin,()=>qcApi.POST(request('/api/quality/reports',{requestId:crypto.randomUUID(),deviceId:unit.deviceId,templateId:'qc',verdict:'pass',values:{visual:'pass'},notes:'Actual serial QC'})));assert.equal(qr.status,201,JSON.stringify(await qr.json()));
assert.equal((await actions()).reconcile,true,'passed QC with materials');
await post(operation('reconcile',{lines:[{positionId:'position',batchId:'batch',used:'10',nonconforming:'1',kept:'0'}]}),400);
await post(operation('reconcile',{lines:[{positionId:'position',batchId:'batch',used:'10',nonconforming:'1',kept:'1'}]}));assert.equal(balance('batch','worker:position'),12000,'Draft reconciliation does not consume');
assert.deepEqual(await actions(),{allocate:false,reconcile:false,finalize:false},'pending foreman approval');
user={userId:'inventory',name:'Line keeper',isAdmin:false,permissions:{read:['batch'],write:[],eventStages:[],flowRoles:['inventory'],warehouses:['raw','line']}};await post(operation('approve_reconciliation'),403);
user={userId:'foreman',name:'Line manager',isAdmin:false,permissions:{read:[],write:[],eventStages:[],flowRoles:['production']}};await post(operation('approve_reconciliation'));await post(operation('finalize',{scannedCode:unit.serial}),403);
assert.deepEqual(await actions(),{allocate:false,reconcile:false,finalize:true},'only scan for final receipt');
user=admin;const final=operation('finalize',{scannedCode:unit.serial});await post(final);await post(final);unit=row('project').data.units[0];assert.ok(unit.finalized);assert.deepEqual(await actions(),{allocate:false,reconcile:false,finalize:false});assert.equal(balance('batch','worker:position'),1000,'Healthy surplus retained');assert.equal(balance('batch','nonconforming'),1000);assert.equal(balance('batch','line'),8000,'No double line consumption');assert.equal(balance(unit.deviceId,'line_finished'),1000);
assert.equal(JSON.parse(sql.prepare('SELECT lines FROM bom_versions WHERE id=?').get('base').lines)[0].quantity,'8','Base product BOM untouched');assert.equal(row(unit.finalBomId).data.lines[0].quantity,'10','Project actual BOM retained');
const bomApi=load('app/api/device-bom/route.ts');const bomRes=await ctx.run(admin,()=>bomApi.GET(new Request('https://test.local/api/device-bom?deviceId='+encodeURIComponent(unit.deviceId))));assert.equal(bomRes.status,200);assert.equal((await bomRes.json()).bom.kind,'project');
const costing=load('lib/costing.ts').calculateCosts({entities:sql.prepare('SELECT * FROM flow_entities').all(),records:sql.prepare('SELECT * FROM records').all(),entries:sql.prepare('SELECT * FROM inventory_entries').all(),operations:sql.prepare('SELECT rowid AS sequence,* FROM inventory_operations ORDER BY created,rowid').all(),boms:[],orders:[]});
const report=load('lib/build-projects.ts').projectReport(row('project').data,costing,sql.prepare('SELECT * FROM flow_entities').all().map(r=>({...r,data:JSON.parse(r.data)})),'project');assert.equal(report.units[0].material,'1000');assert.equal(report.units[0].loss,'100');
await post(operation('finalize',{scannedCode:unit.serial}),400);
console.log('PASS project: person-free positions, real serial creation, missing QC template wait, serial QC, full parts reconciliation, line-manager approval, line-keeper finalization, worker-only consumption, healthy surplus, separate nonconforming, immutable base/project final BOM, exact cost allocation, roles and retries.');
})().catch(e=>{console.error(e);process.exit(1)});
