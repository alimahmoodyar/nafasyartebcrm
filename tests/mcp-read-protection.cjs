const assert=require('node:assert/strict');

module.exports=async({sql,load,call,restricted,http,request,rpc,token,db})=>{
 const {ReadProtection,failureKind}=load('lib/mcp/read-protection.ts');
 const {AccessError}=load('lib/authorization.ts');
 const now=new Date().toISOString();
 const entity=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,created,updated) VALUES(?,?,?,?,?)').run(id,type,JSON.stringify(data),now,now);
 sql.exec('SAVEPOINT read_checks');
 try{
  sql.exec("UPDATE app_members SET status='active' WHERE id='reader'");
  const actor='local:reader';
  for(const [code,warehouseId] of [['X1','w'],['X2','other'],['X3','w']]){
   const location={warehouseId,actor,location:'A'};
   entity('m-'+code,'material',{code,locationHistory:[location,location]});
   entity('p-'+code,'material_photo',{materialId:'m-'+code,uploadedActor:'reader',active:code!=='X3'});
   sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)").run('b-'+code,JSON.stringify({partCode:code,warehouseId:'w',openingLabel:true}),now);
  }
  entity('p-other','material_photo',{materialId:'m-X3',uploadedActor:'different',active:true});
  entity('p-repeat','material_photo',{materialId:'m-X1',uploadedActor:actor,active:true});
  const issue=(id,batches)=>sql.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'production_opening_labels',?,?)").run(id,actor,id,JSON.stringify({batches:batches.map(id=>({id}))}),now);
  issue('issue1',['b-X1','b-X2']);issue('issue2',['b-X1']);issue('issue3',['unknown']);
  const activity=await call('get_inventory_activity_counts',{name:'Reader'},token);
  assert.deepEqual([activity.photoCodes,activity.placementCodes,activity.labelOperations,activity.labelCodes,activity.allThreeCodes],[2,3,3,2,1]);
  assert.equal(activity.physicalPrintVerified,false);assert.equal(activity.labelHistoryPartial,true);
  assert.equal(activity.unresolvedBatches,1);
  assert.ok(!JSON.stringify(activity).includes(actor));
  assert.ok((await call('get_inventory_activity_counts',{name:'Reader'},restricted)).error);
  assert.ok((await call('get_inventory_activity_counts',{name:'not-present'},token)).error);
  sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES('other-reader','other@invalid.test','Reader','test','active','{}',?,?)").run(now,now);
  assert.ok((await call('get_inventory_activity_counts',{name:'Reader'},token)).error);
  const before=await call('get_supplier_link_counts',{},token);
  for(const [id,route,deletedAt] of [['s-dom','domestic',null],['s-for','foreign',null],['s-old','domestic',now]]){
   entity(id,'supplier',{name:'Private supplier',route,deletedAt});
   entity('link-'+id,'supplier_material',{supplierId:id,materialId:'m-X1',status:'pending'});
  }
  entity('link-next','supplier_material',{supplierId:'s-dom',materialId:'m-X2',status:'approved'});
  const both=await call('get_supplier_link_counts',{},token);
  assert.deepEqual(['suppliers','materialCodes','links','approvedLinks'].map(k=>both[k]-before[k]),[2,2,3,1]);
  assert.ok(!JSON.stringify(both).includes('Private supplier'));
  const domestic=await call('get_supplier_link_counts',{route:'domestic'},token);
  assert.deepEqual(domestic.routes,['domestic']);
  assert.ok((await call('get_supplier_link_counts',{},restricted)).error);
  const beforeLarge=await call('get_suppliers',{material:'m-X1',route:'domestic'},token);
  assert.ok(Array.isArray(beforeLarge.links));
  for(let i=0;i<201;i++)entity('extra-'+i,'material',{code:'extra-'+i});
  const rejected=await call('get_suppliers',{material:'m-X1',route:'domestic'},token);
  assert.match(rejected.error,/get_supplier_link_counts/);
  const detail=await call('get_suppliers',{material:'',view:'detail',route:'domestic',supplier:'s-dom'},token);
  assert.equal(detail.suppliers.length,1);assert.equal(detail.materials.length,2);
  assert.deepEqual((await call('get_supplier_link_counts',{},token)).links,both.links);
  const page=await call('get_suppliers',{material:'',view:'list',route:'domestic',page:1},token);
  assert.equal(page.materials.length,0);assert.ok(page.suppliers.length<=30);
 }finally{sql.exec('ROLLBACK TO read_checks; RELEASE read_checks');}

 for(const [msg,kind] of [['SQLITE_FULL','disk_full'],['SQLITE_BUSY','db_busy'],['too many connections','db_connections'],['database unavailable','db_unavailable'],['ETIMEDOUT','timeout']])
  assert.equal(failureKind({cause:new Error(msg)}),kind);
 let time=Date.now();
 const limit=new ReadProtection(()=>time);
 let unlock,finish;
 const auth=limit.authorize('get_suppliers',()=>new Promise(r=>unlock=r));
 await assert.rejects(limit.authorize('get_material_visual_candidates',async()=>42),e=>e.status===429);
 unlock(1);await auth;
 const heavy=limit.run('get_suppliers',()=>new Promise(r=>unlock=r));
 const denied=()=>{throw Error('Rejected report must not run')};
 await assert.rejects(limit.run('get_material_visual_candidates',denied),e=>e.status===429);
 const light=limit.run('get_session',()=>new Promise(r=>finish=r));
 await assert.rejects(limit.run('list_records',denied),e=>e.status===429);
 unlock(1);finish(2);assert.deepEqual(await Promise.all([heavy,light]),[1,2]);
 for(const status of [403,400])await assert.rejects(limit.run('get_session',async()=>{throw new AccessError('Rejected',status)}),e=>e.status===status);
 assert.equal(await limit.run('get_session',async()=>10),10);
 limit.failure();time+=31000;limit.failure();limit.check();
 await assert.rejects(limit.run('get_suppliers',async()=>{throw new AccessError('temporary',503)}),e=>e.status===503);
 time+=59999;await assert.rejects(limit.run('get_suppliers',denied),e=>e.status===429);
 time++;assert.equal(await limit.run('get_suppliers',async()=>7),7);
 const rollback=new ReadProtection(()=>time);
 rollback.failure();rollback.failure();
 assert.throws(()=>rollback.check(),e=>e.status===429);
 time-=210*60000;rollback.check();
 const headers={authorization:'Bearer '+token};
 const original=db.prepare;
 let attempts=0;
 db.prepare=()=>{attempts++;throw new Error('SQLITE_BUSY private-fixture')};
 try{
  for(let i=0;i<2;i++){
   const res=await http.POST(request('/mcp','POST',rpc('tools/call',{name:'get_session'}),headers));
   assert.equal(res.status,503);assert.ok(!(await res.text()).includes('private-fixture'));
  }
  const stopped=await http.POST(request('/mcp','POST',rpc('tools/call',{name:'get_session'}),headers));
  assert.equal(stopped.headers.get('Retry-After'),'60');
  assert.equal(stopped.status,429);assert.equal(attempts,2);
 }finally{db.prepare=original;}
 assert.equal((await http.POST(request('/mcp','POST',rpc('ping'),headers))).status,200);
 assert.equal((await http.POST(request('/mcp','POST',rpc('tools/call',{name:'create_record',arguments:{}}),headers))).status,200);
 console.log('PASS safe aggregates, permissions, overlap, missing records, cooldown, concurrency and authenticated ping');
};
