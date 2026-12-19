const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort()){
 const migration=fs.readFileSync(path.join(root,'drizzle',f),'utf8');
 if(f.startsWith('0045_')){
  sql.exec("SAVEPOINT old_station; INSERT INTO records(id,kind,payload,created) VALUES('f','firmware','{}','now'),('p','product','{}','now'); INSERT INTO firmware_files VALUES('f','k','f.hex',10,'h','now','t'); INSERT INTO serial_runs VALUES('old','p','op','today','{}','now'); INSERT INTO serial_reservations VALUES('00123456','old','p'); INSERT INTO board_station_jobs VALUES(99999,'00123456','f','h','op',1,2,'ticket','0102030405060708090a0b0c','0999912321',2,NULL)");
  const old=sql.prepare('SELECT * FROM board_station_jobs').get();
  sql.exec(migration);
  assert.deepEqual({...sql.prepare('SELECT * FROM board_station_jobs').get()},{...old,protocol:'HN-SWD-1',activation_key:null});
  assert.equal(sql.prepare('PRAGMA foreign_key_check').get(),undefined);
  sql.exec('ROLLBACK TO old_station; RELEASE old_station');
 }
 sql.exec(migration);
}
let beforeBatch=null;
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){if(beforeBatch){const hook=beforeBatch;beforeBatch=null;hook();}sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let bwip;let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}if(n==='@bwip-js/generic')return bwip;return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,structuredClone,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}
const permissions=load('lib/permissions.ts');
for(const preset of Object.values(permissions.presets))permissions.validatePermissions({...preset,...(preset.salesRoles?.includes('agent')?{salesAgentId:'sales-test'}:{}),...(preset.serviceRoles?.includes('agent')?{serviceAgentId:'service-test'}:{})});
const records=load('app/api/records/route.ts');
const request=(method,body,origin='https://test.local')=>new Request('https://test.local/api/records',{method,headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(body)});
const user=(id,email)=>({userId:id,email,displayName:id});
const serialUtils=load('lib/serials.ts'),serialApi=load('app/api/serials/route.ts'),printApi=load('app/api/serials/print/route.ts');
sql.exec('PRAGMA foreign_keys=ON');
// Model D1's serialized atomic batches, while request reads may interleave.
const atomicBatch=db.batch;let batchTail=Promise.resolve();db.batch=statements=>{const result=batchTail.then(()=>atomicBatch(statements));batchTail=result.catch(()=>{});return result;};
const reserve=(productId,count=3,requestId=crypto.randomUUID())=>serialApi.POST(request('POST',{requestId,productId,count}));
const detail=async id=>(await (await serialApi.GET(new Request('https://test.local/api/serials?id='+id))).json());
(async()=>{bwip=await import('@bwip-js/generic');
 assert.equal(serialUtils.tehranDay(new Date('2026-09-13T20:29:59Z')),'2026-09-13');
 assert.equal(serialUtils.tehranDay(new Date('2026-09-13T20:30:00Z')),'2026-09-14');
 assert.equal(serialUtils.serialPrefix('NF5','2025-03-21'),'NF5-14040101-');
 assert.equal((await reserve('x')).status,401);assert.equal((await printApi.GET(new Request('https://test.local/api/serials/print?id=x'))).status,401);
 identity=user('owner-subject','owner@example.com');
 const product={code:'NF5',name:'<img src=x onerror=alert(1)>',group:'اکسیژن‌ساز',model:'NF5',warrantyMonths:'24',status:'فعال'};
 let response=await records.POST(request('POST',{kind:'product',data:product}));assert.equal(response.status,201,await response.clone().text());const p=(await response.json()).record;
 response=await records.POST(request('POST',{kind:'product',data:{...product,code:'NF10',name:'NF10',model:'NF10'}}));const other=(await response.json()).record;
 // Serial reservation starts after activation of both test products.
 sql.prepare("UPDATE records SET payload=json_set(payload,'$.status','فعال','$.productionMode','routine','$.model','NF','$.warrantyMonths','24') WHERE id IN (?,?) AND kind='product'").run(p.id,other.id);
 for(const count of [0,101,1.5,'2'])assert.equal((await reserve(p.id,count)).status,400);
 assert.equal((await serialApi.POST(request('POST',{productId:p.id,count:1,requestId:crypto.randomUUID()},'https://evil.local'))).status,403);
 const prefix=serialUtils.serialPrefix(p.data.code,serialUtils.tehranDay());
 // The legacy product/date range does not reset or determine the new global sequence.
 sql.prepare('INSERT INTO records(id,kind,payload,created) VALUES(?,?,?,?)').run('device:'+prefix+'0007','device',JSON.stringify({code:prefix+'0007',product:p.id}),'2026-09-01');
 assert.equal((await serialUtils.planSerials(db,p.id,p.data.code,serialUtils.tehranDay(),1)).serials[0],prefix+'0008');
 sql.exec("INSERT INTO records(id,kind,payload,created) VALUES('firmware:six','firmware','{}','now'); INSERT INTO firmware_files VALUES('firmware:six','k','f.hex',10,'h','now','t')");
 for(const id of [p.id,other.id])sql.prepare("INSERT INTO board_station_policy VALUES(?,'firmware:six','h',1,'tech',1,'HN-SWD-2')").run(id);
 const key=crypto.randomUUID();response=await reserve(p.id,3,key);assert.equal(response.status,201);const run=(await response.json()).run;
 let d=await detail(run.id);assert.equal(d.serials.length,3);assert.equal(d.serials[0].serial,'000001');assert.equal(d.serials[2].serial,'000003');assert.ok(d.serials.every(s=>s.deviceId===null));
 response=await reserve(p.id,3,key);assert.equal(response.status,200);assert.equal((await response.json()).replayed,true);
 assert.equal((await reserve(p.id,2,key)).status,409);
 const concurrent=await Promise.all([reserve(p.id,2),reserve(p.id,2)]);assert.ok(concurrent.every(r=>r.status===201));
 assert.equal(sql.prepare('SELECT count(*) n FROM serial_reservations').get().n,7);
 assert.equal(sql.prepare('SELECT count(DISTINCT serial) n FROM serial_reservations').get().n,7);
 assert.equal(sql.prepare("SELECT count(*) n FROM records WHERE kind='device'").get().n,1,'Reservations are not devices');
 const device={code:d.serials[0].serial,product:other.id,design:'R1',date:'2026-09-13'};
 assert.equal((await records.POST(request('POST',{kind:'device',data:device}))).status,409,'Wrong product rejected');
 response=await records.POST(request('POST',{kind:'device',data:{...device,product:p.id}}));assert.equal(response.status,201);
 d=await detail(run.id);assert.equal(d.serials[0].deviceId,'device:'+device.code);
 const before=sql.prepare('SELECT count(*) n FROM serial_reservations').get().n;
 assert.equal((await printApi.GET(new Request('https://test.local/api/serials/print?id='+run.id))).status,409,'No customer QR before readback');
 const register=sql.prepare("INSERT INTO board_station_jobs(body,firmware_id,file_hash,operator,issued_at,expires,ticket_hash,uid,code,recorded_at,protocol,activation_key) VALUES(?,'firmware:six','h','t',1,2,?,?,?,1,'HN-SWD-2',?)");
 for(let i=1;i<=3;i++)register.run('00000'+i,'t'+i,String(i).padStart(24,'0'),['','0000010016','0000020022','0000030038'][i],String(i).padStart(32,'0'));
 const registry=load('lib/registered-board.ts');
 const legacyCode='0000010016';
 await assert.rejects(registry.activationForDevice(db,'00887766',legacyCode));
 sql.exec("INSERT INTO records(id,kind,payload,created) VALUES('device:00887766','device','{}','now')");
 assert.equal(await registry.activationForDevice(db,'00887766',legacyCode),load('lib/activation-code.ts').generateActivationCode(legacyCode));
 await assert.rejects(registry.activationForDevice(db,'00887766',legacyCode,'1'.padStart(32,'0')));
 await assert.rejects(registry.activationForDevice(db,'00887766','0009010016'));
 response=await printApi.GET(new Request('https://test.local/api/serials/print?id='+run.id));assert.equal(response.status,200);let html=await response.text();if(process.env.QA_IMAGES)fs.writeFileSync(path.join(process.env.QA_IMAGES,'device.svg'),html.match(/<article class="label">.*?(<svg[\s\S]*?<\/svg>)/s)[1]);
 assert.ok(html.includes('&lt;img'));assert.ok(!html.includes('<img src=x'));assert.ok(html.includes(device.code));assert.ok(html.includes('@page{size:A4'));assert.equal(response.headers.get('Cache-Control'),'private, no-store');
 response=await printApi.GET(new Request('https://test.local/api/serials/print?id='+run.id+'&layout=thermal'));assert.ok((await response.text()).includes('size:60mm 30mm'));assert.equal(sql.prepare('SELECT count(*) n FROM serial_reservations').get().n,before,'Printing never allocates');
 const dayList=await (await serialApi.GET(new Request('https://test.local/api/serials?day='+run.day))).json();assert.equal(dayList.runs.length,3);
 // A catalog stop between read and transaction rolls the entire reservation back.
 const originalBatch=db.batch;let fired=false;
 db.batch=async statements=>{if(!fired){fired=true;sql.prepare('UPDATE records SET payload=? WHERE id=?').run(JSON.stringify({...p.data,status:'توقف تولید'}),p.id);}return originalBatch(statements)};
 assert.equal((await reserve(p.id,2)).status,400);db.batch=originalBatch;
 assert.equal(sql.prepare('SELECT count(*) n FROM serial_reservations').get().n,before);
 assert.equal(sql.prepare('SELECT count(*) n FROM serial_runs').get().n,3);
 assert.equal(sql.prepare("SELECT count(*) n FROM access_audit WHERE action='reserve_device_serials'").get().n,3);
 assert.equal(sql.prepare("SELECT count(*) n FROM access_audit WHERE action='issue_warranty_code'").get().n,0);
 const actor=load('lib/mcp/context.ts').mcpActor;
 const asRole=(role,check)=>actor.run({userId:role,isAdmin:false,name:role,permissions:permissions.resolveRoleAssignment({roles:[role],...(role==='inventory'?{warehouses:['raw']}:{})})},check);
 await asRole('inventory',async()=>{assert.equal((await reserve(other.id)).status,403);assert.equal((await serialApi.GET(new Request('https://test.local/api/serials'))).status,403);assert.equal((await printApi.GET(new Request('https://test.local/api/serials/print?id='+run.id))).status,403)});
 await asRole('production',async()=>{assert.equal((await reserve(other.id,1)).status,201);assert.equal((await printApi.GET(new Request('https://test.local/api/serials/print?id='+run.id))).status,200)});
 sql.exec("SAVEPOINT limits");
 assert.equal((await serialUtils.productionSerials(db,1))[0],'000009');
 sql.exec("INSERT INTO records(id,kind,payload,created) VALUES('device:000009','device','{}','now')");
 assert.equal((await serialUtils.productionSerials(db,1))[0],'000010');
 sql.prepare("INSERT INTO serial_reservations VALUES('999998',?,?)").run(run.id,p.id);
 assert.equal((await serialUtils.productionSerials(db,1))[0],'999999');
 await assert.rejects(serialUtils.productionSerials(db,2),/ظرفیت/);
 sql.exec("ROLLBACK TO limits; RELEASE limits");
 console.log('Serial checks passed: Tehran midnight, Jalali year, limits, idempotency, concurrent allocation, legacy serial collisions, reserved product matching, pending passports, catalog race rollback, audit, no warranty activation, scoped access and escaped reprint output.');
})().catch(e=>{console.error(e);process.exitCode=1});
