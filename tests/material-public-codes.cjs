// Only synthetic fixtures or a private local two-column snapshot. No network.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),{DatabaseSync}=require('node:sqlite');
const sql=new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+f,'utf8'));
let fault=false;
const db={
 prepare(q){let args=[];return{
  bind(...a){args=a;return this},
  async first(){return sql.prepare(q).get(...args)||null},
  async all(){return {results:sql.prepare(q).all(...args)}},
  async run(){if(fault&&q.includes('INSERT INTO access_audit'))throw Error('simulated outage');return {meta:{changes:sql.prepare(q).run(...args).changes}}}
 }},
 async batch(stmts){sql.exec('BEGIN');try{for(const s of stmts)await s.run();sql.exec('COMMIT')}catch(e){sql.exec('ROLLBACK');throw e}}
};
const snap=process.env.MATERIAL_CODE_FIXTURE;
const items=snap?JSON.parse(fs.readFileSync(snap,'utf8')).items:Array.from({length:81},(_,i)=>({code:String(10000000+i),accountingCode:String(10000000+i)}));
const old=items.filter(m=>m.code&&m.code===m.accountingCode).map(m=>m.code).sort();
const hash=s=>require('node:crypto').createHash('sha256').update(s).digest();
const expected=old.map(k=>[k,'907'+String(hash('material:'+k+':0').readUInt32BE(0)%1e9).padStart(9,'0')]);
const cache={};
function load(file){
 file=path.resolve(file);
 if(cache[file])return cache[file];
 const exports=cache[file]={};
 let source=fs.readFileSync(file,'utf8');
 // Substitute only the approved manifest fingerprint for synthetic CI fixtures.
 if(!snap&&file.endsWith('material-public-codes.ts'))source=source.replace(/const approved='[a-f0-9]{64}'/,"const approved='"+hash(JSON.stringify(expected)).toString('hex')+"'");
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('require','exports',code)(n=>{
  if(n==='cloudflare:workers')return {env:{DB:db}};
  if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>null};
  if(n.startsWith('@/')||n.startsWith('.')){
   const p=n.startsWith('@/')?path.resolve(n.slice(2)):path.resolve(path.dirname(file),n);
   return load(p+(path.extname(p)?'':'.ts'));
  }
  return require(n);
 },exports);
 return exports;
}
const admin={userId:'fixture',isAdmin:true,permissions:{flowRoles:['inventory']}};
const route=load('app/api/material-import/route.ts'),ctx=load('lib/mcp/context.ts').mcpActor;
const {readMaterialReport}=load('lib/material-report.ts');
const {materialCodes}=load('lib/material-public-codes.ts');
const {batchQrText,batchScanCode}=load('lib/batch-qr.ts');
const {publicBatchLabel}=load('lib/batch-public-label.ts');
const {suggestBatchNumber,validateBatchIdentity}=load('lib/batch-number.ts');
const {historyMatch}=load('lib/warehouse-history.ts'),{filterWarehouseStock}=load('lib/warehouse-stock.ts');
const {inspectNewMaterials}=load('lib/material-identity.ts');
const origin='https://test.local';
async function post(body,status=200,user=admin){
 const r=await ctx.run(user,()=>route.POST(new Request(origin+'/api/material-import',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)})));
 const result=await r.json();assert.equal(r.status,status,result.error);return result;
}
const entity=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,created,updated) VALUES(?,?,?,?,?)').run(id,type,JSON.stringify(data),'t','t');
const record=(id,kind,data)=>sql.prepare('INSERT INTO records VALUES(?,?,?,?)').run(id,kind,JSON.stringify(data),'t');
const original=()=>JSON.stringify(['flow_entities','records','inventory_entries','inventory_balances','flow_slots','bom_versions'].map(t=>sql.prepare('SELECT * FROM '+t+' ORDER BY rowid').all()));
const registry=()=>sql.prepare("SELECT count(*) n FROM inventory_operations WHERE kind='material_public_codes_v1'").get().n;
(async()=>{
 for(const m of items)entity('material:'+m.code,'material',{...m,name:'Fixture '+m.code,unit:'عدد',defaultLocations:{w:'A'}});
 entity('w','material_warehouse',{name:'W'});
 record('prod','product',{code:'PRD1'});
 const scanned=[];
 for(const [i,c] of old.entries()){
  const mid='material:'+c;
  entity('ref'+c,'supplier_material',{materialId:mid,partCode:c});
  entity('photo'+c,'material_photo',{materialId:mid,active:true});
  entity('po'+c,'purchase_request',{materialId:mid,partCode:c});
  entity('work'+c,'production_order',{bom:{lines:[{partCode:c}]}});
  sql.prepare("INSERT INTO bom_versions VALUES(?,'prod',?,?,'t','u')").run('bom'+c,i+1,JSON.stringify([{partCode:c}]));
  const seen=[];
  for(const opening of [false,true]){
   const date='2026-11-08',lot=suggestBatchNumber(c,date,seen),id='batch:'+lot.code;
   seen.push(lot.code);
   const data={code:lot.code,batchScheme:lot.scheme,partCode:c,part:'Test',unit:'عدد',date,quantity:'10',...(opening?{openingLabel:true,openingLocation:'A',warehouseId:'w'}:{})};
   record(id,'batch',data);if(!opening)entity(id,'receipt',{materialId:mid,warehouseId:'w'});
   sql.prepare("INSERT INTO inventory_balances VALUES(?,?,'raw',10000)").run(id,id);
   sql.prepare("INSERT INTO flow_slots(location,batch_id,quantity) VALUES(?,?,10000)").run('w|'+id,id);
   sql.prepare("INSERT INTO inventory_operations VALUES(?,'receive',?,'test','t',1)").run(id,JSON.stringify({materialId:mid,partCode:c}));
   sql.prepare("INSERT INTO inventory_entries VALUES(?,?,?,'raw',10000)").run(id,id,id);
   scanned.push({id,qr:batchQrText({id,data},origin),summary:await publicBatchLabel(lot.code)});
  }
 }
 const preview={mode:'preview',catalog:'public-codes'};
 const before=original();
 const flow=load('app/api/flow/route.ts');
 const get=async(view,materialId='',user=admin,status=200)=>{
  const req=new Request(origin+'/api/flow?'+new URLSearchParams({view,materialId}));
  const response=await ctx.run(user,()=>flow.GET(req));
  const value=await response.json();
  assert.equal(response.status,status,JSON.stringify(value).slice(0,160));
  return value;
 };
 const mid='material:'+old[0],keeper={...admin,isAdmin:false,userId:'test-keeper'};
 const access=await get('material-catalog');
 assert.equal(access.canRegisterMaterialCodes,true);
 assert.deepEqual(access.entities,[]);
 assert.equal((await get('material-catalog','',keeper)).canRegisterMaterialCodes,false);
 assert.equal((await get('material-catalog','',{...admin,rolePreview:true})).canRegisterMaterialCodes,false);
 for(const view of ['material-catalog','material-index','material-detail'])await get(view,mid,{...keeper,permissions:{}},403);
 const index=await get('material-index','',keeper);
 assert.equal(index.entities.length,items.length);
 assert(index.entities.every(e=>e.type==='material'&&!e.data.defaultLocations&&!e.data.fields));
 assert(!index.rows&&!index.balances&&!index.boms&&!index.lowStock);
 const detail=await get('material-detail',mid);
 assert.equal(detail.material.id,mid);
 assert.equal(detail.material.data.defaultLocations.w,'A');
 assert.equal(detail.bins.length,1);
 assert.equal(detail.bins[0].warehouseId,'w');
 assert(!detail.rows&&!detail.balances&&!detail.boms&&!detail.entities);
 await get('material-detail','w',admin,404);
 await get('material-detail','',admin,400);
 assert.equal(original(),before);
 for(const other of [{isAdmin:false},{rolePreview:true},{profileReview:{id:'inventory'}}])await post(preview,403,{...admin,...other});
 await load('lib/training-context.ts').trainingContext.run({actor:'fixture',role:'admin'},()=>post(preview,403));
 const p=await post(preview);
 assert.deepEqual(p.items.map(m=>[m.oldCode,m.code]),expected);
 assert.equal(registry(),0);
 const commit={...preview,mode:'commit',confirmed:true,snapshot:p.snapshot};
 await post({...commit,confirmed:false},400);await post({...commit,snapshot:'stale'},409);
 record('collision','product',{code:expected[0][1]});await post(commit,409);
 sql.exec("DELETE FROM records WHERE id='collision'");
 fault=true;await post(commit,503);fault=false;assert.equal(registry(),0);
 assert.equal((await post(commit)).count,81);assert((await post(commit)).repeated);
 assert.equal(registry(),1);assert.equal(sql.prepare("SELECT count(*) n FROM access_audit WHERE action='material_public_codes_v1'").get().n,1);
 assert.equal((await get('material-catalog')).canRegisterMaterialCodes,false);
 const recoded=(await get('material-index')).entities.find(m=>m.id===mid);
 assert.equal(recoded.data.hamnafasCode,expected[0][1]);
 assert.equal(recoded.data.code,old[0]);
 assert.equal(recoded.data.accountingCode,old[0]);
 const reopened=await get('material-detail',mid);
 assert.deepEqual(reopened.bins,detail.bins);
 assert.equal(reopened.material.data.hamnafasCode,recoded.data.hamnafasCode);
 assert.equal(reopened.material.data.code,old[0]);
 console.log('PASS scoped catalog, index, detail and immutable opening locations before and after alias confirmation');
 const codes=await materialCodes(db);
 for(const [legacy,code] of expected){
  assert.equal(codes.display(legacy),code);assert.equal(codes.resolve(code),legacy);
  for(const v of [code,legacy]){
   const report=await readMaterialReport(db,new URLSearchParams({view:'lookup',query:v}));
   assert.equal(report.items[0].id,'material:'+legacy);
   assert.equal(report.items[0].code,code);assert.equal(report.items[0].accountingCode,legacy);
   const item={kind:'material',legacyCode:legacy,itemCode:code,row:{data:{}}};
   assert(historyMatch(item,{code:v}));assert(historyMatch(item,{query:v}));
   assert.equal(filterWarehouseStock([item],{query:v}).length,1);
  }
 }
 for(const {id,qr,summary} of scanned){
  const data=JSON.parse(sql.prepare('SELECT payload FROM records WHERE id=?').get(id).payload);
  validateBatchIdentity(data);assert.equal(batchQrText({id,data},origin),qr);
  assert.equal(summary.materialId,'material:'+data.partCode);
  assert.equal(batchScanCode(qr),data.code);assert.equal(batchScanCode(data.code),data.code);
  assert.deepEqual(await publicBatchLabel(data.code),summary);
 }
 const [stable,display]=expected[0];
 for(const key of [stable,display]){
  const match=await readMaterialReport(db,new URLSearchParams({view:'catalog',query:key}));
  assert(match.items.some(m=>m.id==='material:'+stable&&m.code===display));
  const mapped=await post({mode:'preview',catalog:'accounting',source:'fixture.xlsx',rows:[{code:stable,existingCode:key,unit:'عدد',name:'Fixture '+stable}]});
  assert.equal(mapped.changes[0].status,'existing');assert.equal(mapped.changes[0].internalCode,display);
  const existing=await post({mode:'preview',source:'fixture.xlsx',rows:[{code:key,unit:'عدد',name:'Fixture '+stable}]});
  assert.equal(existing.errors.length,0);
 }
 await post({mode:'preview',source:'fixture.xlsx',rows:[stable,display].map(code=>({code,unit:'عدد',name:'Fixture '+stable}))},400);
 const errors=[];await inspectNewMaterials(db,[{code:expected[0][1],name:'new'}],errors);assert(errors.length);
 const x=await ctx.run(admin,()=>route.GET(new Request(origin+'/api/material-import')));
 const xlsx=require('xlsx'),book=xlsx.read(Buffer.from(await x.arrayBuffer()),{type:'buffer'});
 const grid=xlsx.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{header:1,defval:''});
 assert.equal(grid.length,items.length+1);
 const exported=new Map(grid.slice(1).map(row=>row.slice(0,2)));
 assert.equal(exported.size,items.length);
 for(const m of items)assert.equal(exported.get(codes.display(m.code)),m.accountingCode);
 assert.equal(original(),before);assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);
 console.log('PASS master pairs:',items.length,'aliases:',expected.length,'labels:',scanned.length,'admin gates, collisions, rollback, retry, lookup, stock, history, XLSX, immutable references');
})().catch(e=>{console.error(e);process.exitCode=1});
