const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),{DatabaseSync}=require('node:sqlite');
const root=path.resolve(__dirname,'..'),sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const file of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+file,'utf8'));
let beforeBatch,tail=Promise.resolve(),bwip;
const db={prepare(q){let args=[];return{bind(...values){args=values;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return{results:sql.prepare(q).all(...args)}},async run(){return{meta:{changes:sql.prepare(q).run(...args).changes}}}}},batch(statements){const task=tail.then(async()=>{if(beforeBatch){const fn=beforeBatch;beforeBatch=null;fn()}sql.exec('BEGIN');try{for(const statement of statements)await statement.run();sql.exec('COMMIT');return[]}catch(e){sql.exec('ROLLBACK');throw e}});tail=task.catch(()=>{});return task}};
const env={DB:db,BUCKET:{},TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64')},cache={};
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:n=>n==='cloudflare:workers'?{env}:n==='@/app/chatgpt-auth'?{getChatGPTUser:async()=>null}:n==='@bwip-js/generic'?bwip:n.startsWith('@/')||n.startsWith('.')?load((n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n))+'.ts'):require(n),Response,Request,URL,URLSearchParams,Date,Intl,Map,Set,Error,crypto:globalThis.crypto,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,FormData,File,Blob,Buffer,btoa,atob,structuredClone,setTimeout,clearTimeout,console});return exports}


const context=load('lib/mcp/context.ts').mcpActor,api=load('app/api/transport/driver-workspace/route.ts'),contract=load('lib/driver-workspace-contract.ts'),transport=load('lib/transport.ts'),now=new Date().toISOString(),id1=crypto.randomUUID(),id2=crypto.randomUUID(),pkg=crypto.randomUUID();
function actor(id,p){const u={userId:'local:'+id,name:id,email:id+'@test.local',isAdmin:false,permissions:{read:[],write:[],eventStages:[],...p}};sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,revision,created,updated) VALUES(?,?,?,'test','active',?,1,?,?)").run(id,u.email,id,JSON.stringify(u.permissions),now,now);return u}
const driver=actor('driver',{transportRoles:['driver']}),other=actor('other',{transportRoles:['driver']}),staff=actor('staff',{salesRoles:['staff']});
function seed(id,type,data){sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now)}
seed(id1,'transport_receipt',{driverId:'driver',state:'with_driver',serial:'S-ONE',code:'DR-1',sender:'Sender',model:'M'});seed(id2,'transport_receipt',{driverId:'other',state:'with_driver',serial:'SECRET',code:'DR-2',sender:'Private'});seed('old','transport_receipt',{driverId:'driver',state:'linked',serial:'S-OLD',code:'DR-OLD',sender:'Old'});
const parcel=crypto.randomUUID(),carton=crypto.randomUUID();seed(parcel,'as_return_parcel',{code:'RT-1',sender:{name:'Agency'},cartons:[{id:carton,number:1,driverId:'driver',state:'with_driver',items:[{serial:'S-RETURN'}]}]});
seed('sale','sale',{carrierId:'driver',carrierSubject:'local:driver',state:'in_transit',shippingPackages:[{id:pkg,number:1,model:'M',deviceIds:['D1','D2'],serials:['SN-1','SN-2']}],acknowledgedDeviceIds:['D1'],packageRecipient:{name:'Receiver'},packageOrderCode:'SO-1'});for(const [i,id] of ['D1','D2'].entries())sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)").run(id,JSON.stringify({code:'SN-'+(i+1)}),now);
seed('mission','transport',{driverId:'driver',state:'assigned',code:'TR-1',recipient:'Receiver',destination:'Destination',items:[{deviceId:'D1',serial:'SN-1'}]});seed('secret-mission','transport',{driverId:'other',state:'assigned',code:'PRIVATE'});
async function get(u,q='',status=200){const r=await context.run(u,()=>api.GET(new Request('https://test.local/api/transport/driver-workspace'+q)));const d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d}
(async()=>{
const catalog=load('lib/mcp/tools.ts');
const lookup=(user,args)=>catalog.executeTool('get_driver_workspace',args,'https://test.local',{user,scope:'read',tokenId:'local-test'});
for(const view of ['active','pickup','work','history']){
 const listed=await lookup(driver,{view});
 assert.deepEqual(listed,await get(driver,'?view='+view));
 assert.deepEqual(await lookup(driver,{view,page:1,q:'',code:''}),listed);
}
assert.equal((await lookup(driver,{view:'pickup',q:'SN-۲',page:1})).total,1);
assert.equal((await lookup(driver,{code:'SN-2'})).kind,'product');
await assert.rejects(lookup(driver,{code:''}),e=>e.status===400);
await assert.rejects(lookup(other,{code:'SN-2'}),e=>e.status===404);
await assert.rejects(lookup(staff,{view:'pickup'}),e=>e.status===403);
assert.equal(catalog.validateToolArguments('get_driver_workspace',{page:0}),false);
assert.equal(catalog.validateToolArguments('get_driver_workspace',{driverId:'other'}),false);
const pending=await get(driver,'?view=pickup&q=SN-۲');assert.equal(pending.total,1);assert.deepEqual(pending.rows[0].serials,['SN-2']);
assert.equal((await get(driver,'?view=work&q=SN-۱')).total,1);assert.equal((await get(driver,'?view=pickup&q=SN-1')).total,0);
const active=await get(driver);assert.equal(active.total,3);assert.equal(active.counts.work,1);assert.ok(!JSON.stringify(active).includes('SECRET'));assert.equal(active.rows.find(r=>r.kind==='product').serials.join(','),'SN-1','Only actually collected serials shown');const mine=await get(other);assert.equal(mine.total,1);await get(staff,'',403);assert.equal((await get(driver,'?view=history')).total,1);assert.equal((await get(driver,'?view=work')).rows[0].id,'mission');assert.equal((await get(driver,'?q=S-ONE')).total,1);await get(driver,'?view=wrong',400);await get(driver,'?page=501',400);
assert.equal((await get(driver,'?q=SN-2')).total,0,'Unpicked serial is not searchable as driver custody');assert.equal((await get(driver,'?q=SN-1')).total,1);const before=sql.prepare('SELECT COUNT(*) n FROM inventory_operations').get().n;const resolved=await get(driver,'?code=SN-2');assert.equal(resolved.kind,'product');assert.equal(contract.driverScanRoute(resolved.code).kind,'product');await get(other,'?code=SN-2',404);assert.equal(sql.prepare('SELECT COUNT(*) n FROM inventory_operations').get().n,before,'All lookup paths read only');assert.equal(contract.driverScanRoute(load('lib/driver-receipt-contract.ts').driverReceiptQr(id1)).kind,'receipt');assert.equal(contract.driverScanRoute(load('lib/service-return-parcel-contract.ts').returnCartonQr(parcel,carton)).kind,'return');assert.throws(()=>contract.driverScanRoute('https://evil.test/receive'));assert.throws(()=>contract.driverScanRoute('NAFASYAR-SHIP/1:invalid'));
const preview={...driver,profileReview:{id:'driver'}};assert.equal(await transport.transportCanSee(preview,{id:'mission',data:{driverId:'driver'}}),true);assert.equal(await transport.transportCanSee(preview,{id:'other',data:{driverId:'other'}}),false);assert.equal(transport.transportDriverCanAct(preview,{id:'mission',data:{driverId:'driver'}},'driver'),true);
const transportApi=load('app/api/transport/route.ts'),today=load('lib/duties.ts').dayAt();seed('preview-next','transport',{kind:'sale',route:'direct',state:'collected',driverId:'driver',collectedDay:today,history:[]});const offer={id:crypto.randomUUID(),mode:'offer',missionId:'preview-next',revision:1,day:today,handoverTo:'Test receiver',notes:'Test handover',confirmed:true};const make=b=>new Request('https://test.local/api/transport',{method:'POST',headers:{origin:'https://test.local','content-type':'application/json'},body:JSON.stringify(b)});let response=await context.run({...other,profileReview:{id:'driver'}},()=>transportApi.POST(make(offer)));assert.equal(response.status,404);response=await context.run(preview,()=>transportApi.POST(make(offer)));assert.equal(response.status,200,await response.text());
for(let i=0;i<25;i++)seed('page'+i,'transport_receipt',{driverId:'driver',state:'with_driver',code:'PAGE-'+i});const page1=await get(driver),page2=await get(driver,'?page=2');assert.equal(page1.rows.length,20);assert.ok(page2.rows.length>0);assert.ok(!page1.rows.some(a=>page2.rows.some(b=>a.id===b.id)));
seed('qr-mission','transport',{kind:'sale',state:'collected',driverId:'driver',items:[{deviceId:'D6',serial:'123987'}]});
sql.exec(`
 INSERT INTO records(id,kind,payload,created) VALUES('p6','product','{}','now'),('f6','firmware','{}','now');
 INSERT INTO serial_runs VALUES('six','p6','op','today','{"serialGeneration":"HN-SWD-2"}','now');
 INSERT INTO serial_reservations VALUES('123987','six','p6');
 INSERT INTO firmware_files VALUES('f6','k6','f.hex',10,'h6','now','t');
 INSERT INTO board_station_jobs(body,firmware_id,file_hash,operator,issued_at,expires,ticket_hash,uid,code,recorded_at,protocol,activation_key)
 VALUES('123987','f6','h6','op',1,2,'six','0102030405060708090a0b0c','1239875087',1,'HN-SWD-2','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb')`);
const issued='https://test.local/warranty/activate?q='+'b'.repeat(32);
const checkScan=(actor,label)=>context.run(actor,()=>transportApi.GET(new Request('https://test.local/api/transport?'+new URLSearchParams({id:'qr-mission',label}))));
assert.deepEqual((await (await checkScan(driver,issued)).json()).items,[{deviceId:'D6',serial:'123987'}]);
assert.equal((await checkScan(other,issued)).status,404);
assert.equal((await checkScan(driver,issued.replace('test.local','outside.local'))).status,404);
console.log('PASS driver workspace: own-only mixed custody, actual picked serials, work/history/search/pagination, raw barcode resolution, QR routing, read-only lookups, ordinary/preview assigned-mission scope.');
})().catch(e=>{console.error(e);process.exitCode=1});
