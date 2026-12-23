let bwip;
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const roleCookie=new Map();
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='next/headers'&&process.env.ROLE_OPERATIONS)return {cookies:async()=>roleCookie};if(n==='@bwip-js/generic')return bwip;if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Headers,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}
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
async function profile(admin,id,roles,status='active'){const row=userRow(id),permissions={read:[],write:[],eventStages:[],roleAssignment:{roles:[],warehouseResponsibilities:roles}};const r=await context.run(admin,()=>users.PATCH(request('/api/users','PATCH',{id,revision:row.revision,name:id,email:row.email,unit:'Staff',status,permissions})));const data=await r.json();assert.equal(r.status,200,JSON.stringify(data));return data;}

const stockReport=load('app/api/warehouse/stock/route.ts'),historyReport=load('app/api/warehouse/history/route.ts');
const moves=load('app/api/warehouse/movements/route.ts'),stock=(item,stage)=>sql.prepare('SELECT quantity FROM inventory_balances WHERE item_id=? AND warehouse=?').get(item,stage)?.quantity||0;
const read=u=>context.run(u,async()=>{const r=await moves.GET();assert.equal(r.status,200,await r.clone().text());return r.json()});
const send=async(u,body,status=200)=>{const r=await context.run(u,()=>moves.POST(request('/api/warehouse/movements','POST',body)));const d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;};
const body=(mode,args={})=>({id:crypto.randomUUID(),confirmed:true,mode,...args});
(async()=>{
 bwip=await import('@bwip-js/generic');
 identity=owner;const admin=await auth.session(),now=new Date().toISOString();
 const insert=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now);
 for(const id of ['a','b','c']){insert(id,'material_warehouse',{name:id==='a'?'مرجع پرند':'Warehouse '+id,locations:['A-1-1-1'],active:true});sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,revision,created,updated) VALUES(?,?,?,'Staff','active',?,1,?,?)").run(id,id+'@test.local',id,JSON.stringify({read:[],write:[],eventStages:[],warehouses:['raw','line','quarantine','finished'],warehouseResponsibilities:[{warehouseId:id,role:'inventory'}]}),now,now);}
 insert('material:11','material',{code:'11',name:'Filter',unit:'عدد',specs:'Exact master specification',fields:[]});
 sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('batch','batch',?,?)").run(JSON.stringify({code:'11-14050725-001',part:'Filter',partCode:'11',unit:'عدد',quantity:'5',status:'تأیید',warehouseId:'a'}),now);
 insert('batch','receipt',{batchId:'batch',materialId:'material:11',warehouseId:'a',state:'stored',accepted:5000,quantity:5000,expiry:'',day:'2026-10-01',location:'a|A-1-1-1'});
 sql.prepare("INSERT INTO inventory_batches(batch_id,part_code,unit,created) VALUES('batch','11','عدد',?)").run(now);
 sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES('batch@raw','batch','raw',5000)").run();sql.prepare("INSERT INTO flow_slots(location,batch_id,quantity) VALUES('a|A-1-1-1','batch',5000)").run();
 const a=current('a'),b=current('b'),c=current('c');

 const api=load('app/api/warehouse/helpers/route.ts');
 const get=async(u,w='a',status=200)=>{
  const r=await context.run(u,()=>api.GET(request('/api/warehouse/helpers?warehouseId='+w)));
  const d=await r.json();assert.equal(r.status,status,JSON.stringify(d).slice(0,200));return d;
 };
 const post=async(u,args,status=200)=>{
  const r=await context.run(u,()=>api.POST(request('/api/warehouse/helpers','POST',{id:crypto.randomUUID(),warehouseId:'a',confirmed:true,...args})));
  const d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;
 };
 const bind=(memberId,warehouseId)=>insert('member-role-assignment:'+memberId,'member_role_assignment',{memberId,bindings:[{profileId:'central-store-helper',warehouseIds:[warehouseId]}]});
 insert('old','warehouse_helper',{memberId:'b',warehouseId:'a',enabled:true});
 await get(b,'a',403);
 await get(admin,'a&view=assign',403);
 await post(admin,{mode:'assign',memberId:'b'},403);
 bind('b','a');bind('c','a');
 await get(c,'b',403);
 await get(b,'a&view=assign',403);
 if(process.env.ROLE_OPERATIONS==='only'){
  await require('./role-operations.cjs')({load,roleCookie,sql,insert,admin,request,auth,api,context,b,post,get});
  return;
 }
 const home=await get(b);assert.equal(home.items.length,1);assert.equal(home.staff,undefined);
 assert.ok(home.warehouses.some(w=>w.id==='a'&&w.helper&&!w.keeper));
 assert.equal((await read(b)).stock.length,0);
 insert('material:9808','material',{code:'9808',name:'Dossier',unit:'عدد',fields:[],defaultLocations:{b:'OTHER'}});
 const dossier={mode:'dossier',materialId:'material:9808',revision:1,location:'A-1-1-1',description:'Warehouse note',note:'Blue shelf'};
 const passport=()=>get(b,'a&view=passport&materialId=material:9808');
 assert.equal((await passport()).location,'');
 await post(b,{...dossier,warehouseId:'c'},403);
 await post(b,{...dossier,location:'X-1-1-1'},400);
 await post(b,dossier);
 assert.equal((await passport()).location,'');
 const proposed=(await get(a,'a&view=dossier')).pending[0];
 const decide={mode:'approve',jobId:proposed.id,revision:proposed.revision};
 await post(b,decide,403);
 await post(a,{...decide,location:'F-01-02'});
 assert.equal((await passport()).location,'A-1-1-1');
 assert.equal((await passport()).description,'Warehouse note');
 assert.equal(entities('material').find(m=>m.id==='material:9808').data.defaultLocations.b,'OTHER');
 await post(a,decide,409);await post(a,dossier,409);
 await post(a,{...dossier,revision:2,location:'F-01-01'});
 assert.equal((await passport()).location,'F-01-01');
 assert.equal(stock('batch','raw'),5000);
 const image=fs.readFileSync(path.join(root,'tests/fixtures/material-reference.jpg'));
 const uploadDossier=async(user,revision)=>{
  const fields=new FormData();
  fields.set('confirmed','true');fields.set('change',JSON.stringify({...dossier,revision,confirmed:true,id:crypto.randomUUID(),warehouseId:'a'}));
  for(const key of ['thumb','file'])fields.set(key,new Blob([image]),'test.jpg');
  const r=await context.run(user,()=>api.POST(new Request('http://127.0.0.1:8080/api/warehouse/helpers?photo=1&dossier=1',{method:'POST',headers:{origin:base,'x-forwarded-host':'test.local','x-forwarded-proto':'https'},body:fields})));
  assert.equal(r.status,201,await r.clone().text());
 };
 await uploadDossier(b,3);
 const reviewPhoto=(await get(a,'a&view=dossier')).pending[0];
 assert.equal((await passport()).photos.length,0);
 const photoResponse=await context.run(a,()=>api.GET(request('/api/warehouse/helpers?warehouseId=a&view=passport&materialId=material:9808&thumb='+reviewPhoto.photoId)));
 assert.equal(photoResponse.status,200);
 const full=(user,mid)=>context.run(user,()=>api.GET(request('/api/warehouse/helpers?warehouseId=a&view=passport&materialId='+mid+'&thumb='+reviewPhoto.photoId+'&full=1')));
 assert.equal((await full(a,'material:9808')).status,200);
 assert.notEqual((await full(b,'material:9808')).status,200);
 assert.notEqual((await full(a,'material:11')).status,200);
 await post(a,{mode:'approve',jobId:reviewPhoto.id,revision:1});
 assert.equal((await passport()).photos.length,1);
 assert.equal((await get(a,'a&view=dossier&desk=1')).catalog.find(x=>x.id==='material:9808').deskPhoto,reviewPhoto.photoId);
 await uploadDossier(a,4);
 assert.equal((await passport()).photos.length,2);
 assert.equal(stock('batch','raw'),5000);
 sql.exec("DELETE FROM flow_entities WHERE type='warehouse_helper_job' AND json_extract(data,'$.materialId')='material:9808'");
 const key=home.items[0].key;
 await post(b,{mode:'submit',kind:'send',toWarehouseId:'b',quantity:'2',key});
 const pending=(await get(a)).work[0],approve={mode:'approve',jobId:pending.id,revision:1};
 assert.equal(stock('batch','raw'),5000);
 await post(c,approve,403);
 await post(b,approve,403);
 await post(a,approve);
 assert.equal(stock('batch','raw'),3000);await post(a,approve,409);
 const approved=(await get(a)).work[0];assert.equal(approved.by,b.userId);assert.equal(approved.reviewer,a.userId);assert.equal(approved.acting,false);
 await post(b,{mode:'submit',kind:'relocate',location:'F-01-01',key,quantity:'1'});
 assert.equal(stock('batch','raw'),3000);
 assert.equal(sql.prepare("SELECT quantity FROM flow_slots WHERE location='a|F-01-01'").get().quantity,1000);
 await post(b,{mode:'submit',kind:'count',quantity:'0',key});
 const job=(await get(a)).work.find(x=>x.kind==='count');
 await post(a,{mode:'return',feedback:'recount',jobId:job.id,revision:1});
 assert.equal((await get(b)).work.find(x=>x.id===job.id).feedback,'recount');
 assert.equal(stock('batch','raw'),3000);
 console.log('warehouse helpers: scoped inventory, author, keeper review, revocation, CAS, transfer, placement and count passed');

 await get(c,'b',403);
 const incoming=(await get(b,'b')).incoming[0];
 await post(b,{mode:'submit',kind:'receive',warehouseId:'b',transferId:incoming.id,location:'A-1-1-1'});
 const inbound=(await get(b,'b')).work[0];
 await post(admin,{warehouseId:'b',mode:'approve',jobId:inbound.id,revision:1});
 assert.equal(stock('batch','raw'),5000);
 assert.equal((await read(b)).stock[0].quantity,2000);
 await post(b,{mode:'submit',kind:'send',toWarehouseId:'b',quantity:'2',key});
 const waiting=(await get(a)).work.find(x=>x.state==='pending');
 const destination=sql.prepare("SELECT data FROM flow_entities WHERE id='b'").get();
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.active',0),revision=revision+1 WHERE id='b'").run();
 const failed=await context.run(a,()=>api.POST(request('/api/warehouse/helpers','POST',body('approve',{warehouseId:'a',jobId:waiting.id,revision:1}))));
 assert.ok(failed.status>=400);
 assert.equal(entities('warehouse_helper_job').find(j=>j.id===waiting.id).data.state,'pending');
 assert.equal(stock('batch','raw'),5000);
 sql.prepare("UPDATE flow_entities SET data=?,revision=revision+1 WHERE id='b'").run(destination.data);
 const wh=require('./helpers/receiving-warehouse.cjs')(sql,{name:'پرند',inventorySubjects:[a.userId]});
 sql.prepare("UPDATE app_members SET permissions=?,revision=revision+1 WHERE id='c'").run(JSON.stringify({read:[],write:[],eventStages:[]}));
 const plain=current('c');
 await get(plain,wh.id,403);
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.bindings[0].warehouseIds[0]',?),revision=revision+1 WHERE id='member-role-assignment:c'").run(wh.id);
 await get(plain,'a',403);
 await post(plain,{warehouseId:wh.id,mode:'submit',kind:'receipt',materialId:'material:11',quantity:'3',day:'2026-11-06'});
 const receiptJob=(await get(a,wh.id)).work[0];
 await post(a,{warehouseId:wh.id,mode:'approve',jobId:receiptJob.id,revision:1});
 assert.equal(entities('receipt').length,2);
 console.log('Destination receipt and regular staff receiving passed');
 const location='F-01-03';
 for(const code of ['12','13','14','15','16','17']){
  const mid='material:'+code;
  insert(mid,'material',{name:'Item '+code,code,unit:'عدد',defaultLocations:code==='13'?{}:{[code==='14'?'b':wh.id]:location}});
  if(code!=='15')insert('photo-'+code,'material_photo',{materialId:mid,active:code!=='16'});
 }
 insert('second-photo','material_photo',{materialId:'material:12',active:true});
 const fake=sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)");
 fake.run('elsewhere',JSON.stringify({openingLabel:true,warehouseId:'b',partCode:'12',code:'elsewhere'}),now);
 fake.run('already',JSON.stringify({openingLabel:true,warehouseId:wh.id,partCode:'17',code:'already'}),now);
 const legacy=()=>sql.prepare("SELECT * FROM records WHERE id IN ('already','elsewhere','batch') ORDER BY id").all();
 const originalRecords=legacy();
 const queue=async()=> (await get(plain,wh.id)).opening;
 assert.deepEqual((await queue()).items.map(x=>x.code),['12']);
 const previewRequest=(who,extra='')=>context.run(who,()=>api.GET(request('/api/warehouse/helpers?previewOpening=1'+extra)));
 assert.equal((await previewRequest(plain)).status,403);
 assert.equal((await previewRequest(admin)).status,403);
 const helperItems=(await queue()).items;
 const previousAccess=auth.requireAccess;
 try{
  auth.requireAccess=async()=>({...admin,isAdmin:false,profileReview:{id:'central-store-helper'}});
  assert.equal((await previewRequest(plain)).status,403);
  assert.equal((await previewRequest(admin,'&warehouseId=b')).status,403);
  const preview=await previewRequest(admin);
  assert.equal(preview.status,200,await preview.clone().text());
  assert.deepEqual(await preview.json(),{opening:{items:helperItems,enabled:false,recent:[]}});
 }finally{auth.requireAccess=previousAccess}
 const order={mode:'opening_labels',materialId:'material:12',warehouseId:wh.id,locations:[{location}]};
 await post(plain,order,409);
 insert('warehouse:opening-control','opening_stock_control',{labelsOpen:true});
 await post(plain,{...order,locations:[{location:'F-01-04'}]},400);
 await post(plain,{...order,materialId:'material:15'},409);
 await post(b,order,403);
 const before=stock('batch','raw');
 insert('photo11','material_photo',{materialId:'material:11',active:true});

 // A storage warehouse must have receiving enabled. Exercise multiple bins with a real receipt slot.
 const more=entities('receipt').find(r=>r.id!=='batch');
 sql.prepare("INSERT INTO flow_slots(location,batch_id,quantity) VALUES(?,?,?)").run(wh.id+'|F-01-05',more.id,1000);
 sql.prepare("INSERT INTO flow_slots(location,batch_id,quantity) VALUES(?,?,?)").run(wh.id+'|F-01-06',more.id,1000);
 sql.prepare("INSERT INTO flow_slots(location,batch_id,quantity) VALUES(?,?,?)").run(wh.id+'|F-01-07',more.id,1000);
 const multi=(await queue()).items.find(x=>x.id==='material:11');
 assert.equal(multi.locations.length,3);
 const dossierQueue=await get(plain,wh.id+'&view=dossier');
 const inQueue=dossierQueue.opening.items.find(x=>x.id===multi.id);
 assert.deepEqual(inQueue.locations,multi.locations);
 const passportMulti=await get(plain,wh.id+'&view=passport&materialId='+multi.id);
 assert.equal(passportMulti.location,'');
 assert.ok(passportMulti.photos.length);
 // IIS terminates HTTPS; the worker receives an internal HTTP URL.
 const proxied=async(actor,change,origin=base,status=200)=>{
  const headers={'Content-Type':'application/json','x-forwarded-host':'test.local','x-forwarded-proto':'https'};
  if(origin)headers.origin=origin;
  const r=await context.run(actor,()=>api.POST(new Request('http://127.0.0.1:8080/api/warehouse/helpers',{
   method:'POST',headers,body:JSON.stringify({id:crypto.randomUUID(),confirmed:true,...change})
  })));
  const result=await r.json();assert.equal(r.status,status,JSON.stringify(result));return result;
 };
 await proxied(plain,order,'https://other.invalid',403);
 await proxied(plain,order,'',403);
 await proxied(b,order,base,403);
 const one={...order,materialId:multi.id,locations:[{location:multi.locations[0],manufacturerLot:'LOT-A'}]};
 const mcpOrder={...one,id:crypto.randomUUID(),confirmed:true};
 const readOnly=await mint();
 assert(readOnly.token);
 assert((await call('warehouse_helper_action',mcpOrder,readOnly.token)).error);
 assert((await context.run(b,()=>call('warehouse_helper_action',mcpOrder))).error);
 const first=await context.run(plain,()=>call('warehouse_helper_action',mcpOrder));
 assert.equal(first.batches?.length,1,JSON.stringify(first));
 assert.equal(sql.prepare("SELECT actor FROM access_audit WHERE target=? AND action='production_opening_labels'").get(mcpOrder.id).actor,plain.userId);
 const remainder=await context.run(a,()=>call('get_warehouse_helpers',{warehouseId:wh.id}));
 assert.deepEqual(remainder.opening.items.find(m=>m.id===multi.id).locations,multi.locations.slice(1));
 assert((await context.run(plain,()=>call('warehouse_helper_action',mcpOrder))).error);
 const snapshot=()=>sql.prepare("SELECT payload FROM records WHERE id=?").get(first.batches[0].id).payload;
 const original=snapshot();
 const waitingBins=async actor=>(await get(actor,wh.id+'&view=dossier')).opening.items.find(m=>m.id===multi.id)?.locations;
 assert.deepEqual(await waitingBins(plain),multi.locations.slice(1));
 assert.deepEqual(await waitingBins(a),multi.locations.slice(1));
 const keeperDesk=async()=>get(a,wh.id+'&view=dossier&desk=1');
 const partialDesk=await keeperDesk();
 assert.deepEqual(partialDesk.catalog.find(m=>m.id===multi.id).issuedBins,[multi.locations[0]]);
 assert.deepEqual(partialDesk.opening.items.find(m=>m.id===multi.id).locations,multi.locations.slice(1));
 assert.deepEqual(partialDesk.catalog.find(m=>m.id==='material:17').issuedBins,[]);
 const byBin=await get(a,wh.id+'&view=passport&materialId='+multi.id);
 assert.equal(byBin.labels[0].manufacturerLot,'LOT-A');
 assert.equal(byBin.labels[0].id,first.batches[0].id);
 await proxied(a,one,base,400);
 await proxied(a,{...one,locations:[...one.locations,{location:multi.locations[1]}]},base,400);
 assert.deepEqual(await waitingBins(plain),multi.locations.slice(1));
 const extra=manufacturerLot=>({...one,additionalLot:true,locations:[{location:multi.locations[0],manufacturerLot}]});
 await proxied(plain,extra(''),base,400);
 await proxied(b,extra('lot-b'),base,403);
 await proxied(plain,{...extra('lot-b'),materialId:'material:17'},base,409);
 const same=await proxied(a,extra('  lot-a '));
 assert.deepEqual(same.batches,first.batches);
 const second=await proxied(plain,extra('LOT-B'));
 assert.notEqual(second.batches[0].code,first.batches[0].code);
 assert.equal((await get(a,wh.id+'&view=passport&materialId='+multi.id)).labels.length,2);
 assert.equal(snapshot(),original);
 assert.deepEqual(await waitingBins(a),multi.locations.slice(1));
 const remainingOrder={...order,materialId:multi.id,locations:multi.locations.slice(1).map(location=>({location,manufacturerLot:'LOT-A'}))};
 // Another operator wins after validation, before the write. A different lot is
 // deliberate: the exact tuple guard alone would not catch a stale first issue.
 const batchWrite=db.batch;
 const raceId=crypto.randomUUID();
 let intercepted=false;
 db.batch=async statements=>{
  if(!intercepted){
   intercepted=true;
   fake.run('simultaneous',JSON.stringify({openingLabel:true,warehouseId:wh.id,partCode:'11',code:'concurrent',
    openingLocation:multi.locations[1],manufacturerLot:'LOT-OTHER'}),now);
  }
  return batchWrite(statements);
 };
 try{
  const reply=await context.run(a,()=>api.POST(request('/api/warehouse/helpers','POST',{...remainingOrder,id:raceId,confirmed:true})));
  assert([400,409].includes(reply.status),'stale first issue: '+reply.status);
  assert(intercepted);
  assert.equal(sql.prepare('SELECT count(*) n FROM inventory_operations WHERE id=?').get(raceId).n,0);
  assert.deepEqual(await waitingBins(plain),multi.locations.slice(2));
 }finally{
  db.batch=batchWrite;
  sql.prepare("DELETE FROM records WHERE id='simultaneous'").run();
 }
 const multiple=await proxied(a,remainingOrder);
 assert.equal(await waitingBins(plain),undefined);
 assert.deepEqual(legacy(),originalRecords);
 console.log('PASS one of three bins, two roles, stale mixed request, original record, same lot retry, new lot, cross-warehouse isolation');
 assert.equal(multiple.batches.length,2);
 // Lose the successful response, retry via IIS, recover the original labels from the queue.
 const priorIds=(await queue()).recent.map(x=>x.id);
 await proxied(a,order);
 const recent=(await queue()).recent;
 await proxied(a,order,base,409);
 assert.deepEqual((await queue()).recent.map(x=>x.id),recent.map(x=>x.id));
 const labels={batches:recent.filter(x=>!priorIds.includes(x.id))};
 assert.equal(labels.batches.length,1);
 assert.equal((await queue()).items.length,0);
 assert.equal((await queue()).recent[0].id,labels.batches[0].id);
 await post(plain,order,409);
 assert.equal(stock('batch','raw'),before);
 const print=async id=>context.run(plain,()=>load('app/api/batch-labels/route.ts').GET(request('/api/batch-labels?id='+encodeURIComponent(id))));
 assert.equal((await print('elsewhere')).status,403);
 const page=await print(labels.batches[0].id);
 assert.equal(page.status,200,(await page.clone().text()).slice(0,120));
 {
 // Direct and reviewed placements, across two identities, using the same real handlers.
 const view=(actor,id)=>get(actor,wh.id+'&view=passport&materialId='+id);
 const submitPlace={mode:'dossier',warehouseId:wh.id,materialId:'material:13',location:'8-6-3-2',revision:1};
 await post(plain,submitPlace);
 const proposal=(await get(a,wh.id+'&view=dossier')).pending.find(j=>j.materialId===submitPlace.materialId);
 const checkReview=wh.id+'&view=review&jobId='+proposal.id;
 assert.equal((await get(plain,checkReview)).revision,proposal.revision);
 assert.equal((await view(plain,submitPlace.materialId)).location,'');
 await post(a,{mode:'return',warehouseId:wh.id,jobId:proposal.id,revision:proposal.revision,feedback:'Adjust'});
 assert.equal((await get(plain,checkReview)).revision,null);
 assert((await get(plain,wh.id+'&view=dossier')).returned.includes(submitPlace.materialId));
 await post(plain,submitPlace);
 const pendingAgain=(await get(a,wh.id+'&view=dossier')).pending.find(j=>j.materialId===submitPlace.materialId);
 await post(a,{mode:'approve',warehouseId:wh.id,jobId:pendingAgain.id,revision:pendingAgain.revision});
 const approved=await view(plain,submitPlace.materialId);
 assert.equal(approved.location,submitPlace.location);
 assert.equal(approved.placement.submittedBy,plain.name);
 assert.equal(approved.placement.approvedBy,a.name);
 assert(Number.isFinite(Date.parse(approved.placement.approvedAt)));
 assert.deepEqual(approved.occupied,[]);
 assert.deepEqual((await view(a,multi.id)).occupied,multi.locations);
 assert(!(await get(plain,wh.id+'&view=dossier')).returned.includes(submitPlace.materialId));
 const issued=await post(plain,{...order,materialId:submitPlace.materialId,locations:[{location:approved.location}]});
 assert.equal(issued.batches.length,1);
 assert.equal((await view(a,submitPlace.materialId)).labels[0].location,approved.location);
 assert.equal((await print(issued.batches[0].id)).status,200);
 assert.equal((await get(a,wh.id+'&view=dossier')).catalog.find(i=>i.id===submitPlace.materialId).issued,1);
 await post(a,{...submitPlace,revision:approved.revision,location:'8-6-3-3'});
 const direct=await view(plain,submitPlace.materialId);
 assert.equal(direct.placement.submittedBy,a.name);
 assert.equal(direct.placement.approvedBy,undefined);
 assert.equal(direct.labels[0].location,approved.location);
 assert.deepEqual((await queue()).items.find(i=>i.id===submitPlace.materialId).locations,['8-6-3-3']);
 const originalPage=await (await print(issued.batches[0].id)).text();
 assert(originalPage.includes(approved.location)&&originalPage.includes(issued.batches[0].code));
 assert.equal(snapshot(),original);
 assert.deepEqual(legacy(),originalRecords);
 const oldView=await view(a,'material:17');
 assert.equal(oldView.labels[0].id,'already');
 assert.equal(oldView.labels[0].location,null);
 for(let i=0;i<22;i++)fake.run('archive-'+i,JSON.stringify({openingLabel:true,warehouseId:wh.id,partCode:'17',openingLocation:location,code:'archive-'+i,manufacturerLot:'old-'+i}),now);
 const archive=await view(plain,'material:17');
 assert.equal(archive.moreLabels,true);
 const rest=await get(plain,wh.id+'&view=passport&materialId=material:17&labelOffset=20');
 assert.equal(rest.moreLabels,false);
 const ids=new Set([...archive.labels,...rest.labels].map(l=>l.id));
 const finalDesk=await keeperDesk();
 assert.deepEqual(finalDesk.catalog.find(m=>m.id===multi.id).issuedBins,[...multi.locations].sort());
 const legacyRow=finalDesk.catalog.find(m=>m.id==='material:17');
 assert.deepEqual(legacyRow.issuedBins,[location]);
 assert.equal(legacyRow.unlocated,1);
 assert.equal(ids.size,23);
 assert(ids.has('already'));
 await get(plain,wh.id+'&view=passport&materialId=material:17&labelOffset=-1',400);
 assert.deepEqual(legacy(),originalRecords);
 assert.equal(stock('batch','raw'),before);
 console.log('PASS proposal, return, re-submit, approval history, separate bins, label, direct edit and original batch location');
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.defaultLocations',json(?)) WHERE id='material:11'").run(JSON.stringify({a:'A-2-2-2',b:'B-8-8-8',[wh.id]:'F-02-02'}));
 const stockResponse=await context.run(a,()=>stockReport.GET(request('/api/warehouse/stock')));
 assert.equal(stockResponse.status,200);
 const physical=await stockResponse.json();
 const sample=physical.entries.find(e=>e.warehouseId==='a'&&e.itemCode==='11');
 assert.equal(sample.defaultLocation,'A-2-2-2');
 assert.notEqual(sample.defaultLocation,sample.locations);
 assert(!JSON.stringify(physical).includes('B-8-8-8'));
 const deskData=await get(a,'a&view=dossier&desk=1');
 const withoutDesk=await get(a,'a&view=dossier');
 const slotItem=deskData.catalog.find(m=>m.id==='material:11');
 assert(!slotItem.issuedBins,'no addresses from a different warehouse');
 assert(slotItem.occupied.includes('A-1-1-1'));
 assert(!JSON.stringify(deskData).includes('B-8-8-8'));
 assert.deepEqual(deskData.catalog.map(({occupied,deskPhoto,issuedBins,...m})=>m),withoutDesk.catalog);
 assert.deepEqual(deskData.pending,withoutDesk.pending);
 assert.deepEqual(deskData.opening,withoutDesk.opening);
 const helperDesk=await get(plain,wh.id+'&view=dossier&desk=1');
 assert(!helperDesk.keeper&&!helperDesk.catalog.some(m=>'occupied' in m||'deskPhoto' in m||'issuedBins' in m));
 await get(plain,'a&view=dossier&desk=1',403);
 console.log('PASS scoped central desk read, unchanged catalog, pending jobs and label queue');
 if(process.env.DOSSIER_BROWSER==='1')await require('./warehouse-dossier-browser.cjs')({
  sql,insert,wh,context,api,plain,admin,load,
  a:process.env.ROLE_OPERATIONS==='browser'?await load('lib/profile-review.ts').operationSession(admin,'central-store',wh.id,crypto.randomUUID()):a,
  stockReport,labelsApi:load('app/api/batch-labels/route.ts'),base
 });
 }
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.bindings',json('[]')),revision=revision+1 WHERE id='member-role-assignment:c'").run();
 await get(plain,wh.id,403);
 assert.equal((await print(labels.batches[0].id)).status,403);
 console.log('Opening queue: active photos, warehouse placement, exclusion, print scope and zero-stock issuance passed');
})().catch(e=>{console.error(e);process.exitCode=1});
