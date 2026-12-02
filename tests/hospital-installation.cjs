const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
let beforeBatch;
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){if(beforeBatch){const hook=beforeBatch;beforeBatch=null;hook();}sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{body:b,arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let modelReply={sourceIds:[],unanswered:true},modelCalls=[];let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},fetch:async(url,options)=>{modelCalls.push(JSON.parse(options.body));return Response.json({choices:[{message:{content:JSON.stringify(modelReply)}}]})},Response,Request,Headers,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}

const context=load('lib/mcp/context.ts').mcpActor, training=load('lib/training.ts'), roles=load('lib/training-contract.ts').trainingRoles;
const real={userId:'real-tester',email:'tester@example.com',name:'Tester',isAdmin:false,permissions:{read:[],write:[],eventStages:[]}};
const base='https://test.local';
const request=(path,body)=>new Request(base+path,{method:body?'POST':'GET',headers:{origin:base,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
async function call(name,path,body){const role=roles.find(r=>r.name===name);const r=await context.run(real,()=>training.trainingDispatch(request('/api/training/'+path+(path.includes('?')?'&':'?')+'_role='+role.id,body)));let d;try{d=await r.json()}catch{d={}};return {status:r.status,d};}

(async()=>{
 const api=load('app/api/hospital/route.ts'),today=load('lib/duties.ts').dayAt(),now=new Date().toISOString();
 const actor=(id,permissions)=>({userId:'local:'+id,email:id+'@example.com',name:id,isAdmin:false,permissions:{read:[],write:[],eventStages:[],...permissions}});
 const manager=actor('manager',{read:['product','device'],write:['product','device'],serviceDomains:['hospital'],serviceRoles:['coordinator']}),support=actor('support',{serviceDomains:['hospital'],serviceRoles:['support']}),center=actor('center',{hospitalCenterId:'existing-center'});
 for(const u of [manager,support,center])sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,revision,created,updated) VALUES(?,?,?,'test','active',?,1,?,?)").run(u.userId.slice(6),u.email,u.name,JSON.stringify(u.permissions),now,now);
 const seed=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now),record=(id,kind,p)=>sql.prepare('INSERT INTO records(id,kind,payload,created) VALUES(?,?,?,?)').run(id,kind,JSON.stringify(p),now),entity=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return r?{...r,data:JSON.parse(r.data)}:null;};
 seed('existing-center','hospital_center',{name:'Synthetic hospital',phone:'TEST',address:'TEST',active:true,profileId:'existing-provider'});
 if(process.argv.includes('--registry-only')){
  const specialist=actor('new-registry',{serviceDomains:['hospital'],serviceRoles:['support','intake','technician']});
  const day=offset=>new Date(Date.parse(today+'T12:00:00Z')-offset*86400000).toISOString().slice(0,10);
  const post=async(u,mode,fields,status=200)=>{
   const id=crypto.randomUUID(),body={id,mode,confirmed:true,...fields};
   const r=await context.run(u,()=>api.POST(request('/api/hospital',body))),data=await r.json();
   assert.equal(r.status,status,mode+' '+JSON.stringify(data));
   return {id,data};
  };
  const get=async u=>(await context.run(u,()=>api.GET(request('/api/hospital')))).json();
  const grower={centerId:'existing-center',name:'نام قدیمی روی پلاک',compressor:'',filters:[]};
  const {id:assetId}=await post(specialist,'registry_equipment',{...grower,initialReading:{day:day(0),hours:'۳۲۰۰',startsMonitoring:true}});
  assert.equal(entity(assetId).data.serial,'');
  assert.equal(entity(assetId+':reading:0').data.hours,3200);
  assert.equal((await get(specialist)).maintenance.find(row=>row.assetId===assetId).enabled,false);
  await post(center,'registry_equipment',grower,403);
  seed('material:EL1','material',{code:'EL1',name:'Filter',unit:'عدد',active:true});
  seed('registry-kit-1','hospital_service_kit',{active:true,componentModel:'CP-55',modelKey:'cp-55',intervalHours:1000,lines:[{partCode:'EL1',technicalCode:'CF1',quantity:1}]});
  const definition={model:'PF-20',partCode:'EL1',technicalCode:'F20',active:true,unit:'hours',interval:'۵۰۰'};
  await post(specialist,'line_filter_definition',definition,403);
  const {id:definitionId}=await post(manager,'line_filter_definition',definition);
  const {id:calendarId}=await post(manager,'line_filter_definition',{...definition,model:'PF-30',unit:'days',interval:90});
  const update={...grower,assetId,revision:1,compressor:'CP-55',filters:[{definitionId,quantity:'۱',hours:'۳۰۰۰'},{definitionId:calendarId,quantity:1,day:day(10)}]};
  await post(specialist,'registry_equipment',update);
  await post(specialist,'registry_equipment',update,409);
  const sparse=(await get(specialist)).maintenance.find(row=>row.assetId===assetId);
  assert.equal(sparse.target,4200);
  assert.equal(sparse.predictedDay,null);
  const entries=[{kind:'service',day:day(60),hours:2600,startsServiceCycle:true},{kind:'service',day:day(30),hours:2900,startsServiceCycle:false}];
  const {id:historyId}=await post(specialist,'registry_meter',{assetId,entries});
  const view=await get(specialist),forecast=view.maintenance.find(row=>row.assetId===assetId);
  assert.equal(forecast.distinctDays,3);assert.equal(forecast.rate,10);
  assert.equal(forecast.target,4200);assert.equal(forecast.predictedDay,day(-100));
  const filters=view.filterForecasts.find(row=>row.assetId===assetId).filters;
  assert.equal(filters.find(row=>row.definitionId===definitionId).predictedDay,day(-30));
  assert.equal(filters.find(row=>row.definitionId===calendarId).predictedDay,day(-80));
  const edited={assetId,readingId:historyId+':reading:1',revision:1,entries:[{...entries[1],startsServiceCycle:true}]};
  await post(specialist,'registry_meter',edited);
  await post(specialist,'registry_meter',edited,409);
  await post(specialist,'registry_meter',{assetId,entries:[{...entries[1],day:day(20),hours:2500}]},400);
  const currentReading={kind:'reading',day:day(0),hours:3200,startsMonitoring:false};
  await post(specialist,'registry_meter',{assetId,readingId:assetId+':reading:0',revision:1,entries:[currentReading]});
  const rebuilt=(await get(specialist)).maintenance.find(row=>row.assetId===assetId);
  assert.equal(rebuilt.target,3900);assert.equal(rebuilt.predictedDay,day(-70));
  console.log('PASS registry equipment draft and edit, role isolation, batch meter history, dated forecast, hourly/calendar filters and revision validation');
  return;
 }
 {
  const review=load('app/api/hospital/import-review/route.ts'),url='/api/hospital/import-review';
  const specialist=actor('review-specialist',{serviceDomains:['hospital'],serviceRoles:['support','intake','technician']});
  const get=user=>context.run(user,()=>review.GET(request(url)));
  const save=data=>context.run(specialist,()=>review.POST(request(url,data)));
  assert.equal((await get(center)).status,403);
  assert.equal((await (await get(specialist)).json()).centers.length,0);
  assert.equal((await save({action:'initialize',centers:[]})).status,400);
  const workbook=process.env.HOSPITAL_REVIEW_XLSX;
  if(workbook){
   const data=load('lib/hospital-review-workbook.ts').centersFromWorkbook(fs.readFileSync(workbook));
   const payload={action:'initialize',centers:data};
   assert.equal((await context.run(center,()=>review.POST(request(url,payload)))).status,403);
   assert.equal((await save(payload)).status,200);assert.equal((await save(payload)).status,200);
  }else{
   seed('legacy-hospital-equipment-source:v1','legacy_hospital_equipment_source',{centers:[{id:1,name:'Test center',city:'Test city',devices:[1,2].map(id=>({id,name:'Test',kind:'Test',plate:''}))}]});
  }
  const response=await get(specialist);assert.equal(response.status,200,await response.clone().text());
  const list=await response.json();assert.equal(list.centers.length,workbook?72:1);
  assert.equal(list.centers.reduce((sum,c)=>sum+c.devices.length,0),workbook?92:2);
  const group=list.centers.find(c=>c.devices.length>1),centerId=group.source.id,deviceId=group.devices[0].id;
  assert.equal((await save({action:'approve',centerId,deviceId,revision:0})).status,200);
  assert.equal((await save({action:'approve',centerId,deviceId,revision:0})).status,409);
  const edited=await save({action:'edit',centerId,revision:1,destination:{id:'existing-center'}});
  assert.equal(edited.status,200);assert.ok((await edited.json()).center.devices.every(d=>!d.approved));
  assert.equal((await save({action:'approve',centerId,deviceId:-1,revision:2})).status,400);
  const again=(await (await get(specialist)).json()).centers.find(c=>c.source.id===centerId);
  assert.equal(again.destination.id,'existing-center');assert.equal(again.revision,2);
 }
 if(process.argv.includes('--review-only')){console.log('PASS workbook, role isolation, grouped review, stale revision, saved matching and reload');return;}
 record('oxygen','product',{code:'TEST-OXY',group:'Hospital',name:'اکسیژن ساز آزمایشی',model:'SYNTHETIC-OXYGEN',status:'فعال',productionMode:'project',warrantyMonths:'12'});record('home','product',{name:'اکسیژن خانگی',productionMode:'routine'});record('other','product',{name:'تجهیز بیمارستانی دیگر',model:'OTHER',productionMode:'project'});
 seed('material:F1','material',{code:'F1',name:'Synthetic filter',unit:'عدد'});seed('material:F2','material',{code:'F2',name:'Synthetic second filter',unit:'عدد'});seed('price','as_tariff',{domain:'hospital',kind:'part',partCode:'F1',consumerPriceRial:'100',active:true,validFrom:'2026-01-01'});
 const post=async(u,body,status=200)=>{const r=await context.run(u,()=>api.POST(request('/api/hospital',body))),d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;};
 const get=async(u)=>{const r=await context.run(u,()=>api.GET(request('/api/hospital')));assert.equal(r.status,200);return r.json();};
 const input={productId:'oxygen',serial:'LEGACY-۱',installedOn:'2024-01-01',warrantyMonths:12,contractStatus:'yes',contractUntil:'2027-01-01',compressorModel:'SYNTHETIC-COMP',generatorModel:'GEN-TEST',dryerModel:'DRY-TEST',compressorQuantity:2,serviceIntervalHours:2000,filters:[{partCode:'F1',technicalCode:'TECH-F1',batchCode:'INSTALLED-BATCH-A',quantity:2}]};
 const body=(installation=input,extra={})=>({id:crypto.randomUUID(),confirmed:true,mode:'register_installation',revision:0,center:{name:'Synthetic new hospital',phone:'TEST',address:'TEST'},installation,...extra});
 await post(support,body(),403);await post(center,body(),403);assert.equal(sql.prepare("SELECT count(*) n FROM flow_entities WHERE type='hospital_asset'").get().n,0);
 await post(manager,body({...input,productId:'home'}),400);await post(manager,body({...input,generatorModel:''}),400);await post(manager,body({...input,contractStatus:''}),400);await post(manager,body({...input,contractUntil:''}),400);await post(manager,body({...input,installedOn:'2099-01-01'}),400);await post(manager,body({...input,filters:[{partCode:'F1',technicalCode:'',quantity:1}]}),400);
 const first=body();await post(manager,first);const asset=entity(first.id),kit=sql.prepare("SELECT * FROM flow_entities WHERE type='hospital_service_kit'").get();const kd=JSON.parse(kit.data);
 assert.equal(asset.data.serial,'LEGACY-1');assert.equal(asset.data.deviceId,'');assert.equal(asset.data.source.kind,'manual_installation');assert.equal(asset.data.equipment.generatorModel,'GEN-TEST');assert.equal(asset.data.equipment.filters[0].batchCode,'INSTALLED-BATCH-A');assert.equal(kd.lines[0].technicalCode,'TECH-F1');assert.equal(kd.lines[0].batchCode,undefined);assert.equal(asset.data.serviceContract.until,'2027-01-01');assert.ok(asset.data.warrantyUntil<'2026-10-01');assert.equal(asset.data.technicalProfile.kind,'installed_oxygen');
 assert.equal(entity('hospital-center:'+first.id).data.profileId,'');await post(manager,first);assert.equal(entity(first.id).revision,1);assert.equal(sql.prepare("SELECT count(*) n FROM records WHERE kind='device'").get().n,0);assert.equal(sql.prepare('SELECT count(*) n FROM inventory_balances').get().n,0);
 const reuse={...input,serial:'LEGACY-2',kitId:kit.id,kitRevision:kit.revision,filters:kd.lines.map(f=>({...f,batchCode:'INSTALLED-BATCH-B'}))},second=body(reuse,{centerId:'existing-center'});await post(manager,second);assert.equal(entity(second.id).data.equipment.filters[0].batchCode,'INSTALLED-BATCH-B');assert.equal(entity(first.id).data.equipment.filters[0].batchCode,'INSTALLED-BATCH-A');assert.equal(sql.prepare("SELECT count(*) n FROM flow_entities WHERE type='hospital_service_kit'").get().n,1);
 await post(manager,body({...reuse,serial:'legacy-1'}),409);seed('old-persian-serial','hospital_asset',{centerId:'existing-center',serial:'OLD-۱۲',model:'SYNTHETIC-OXYGEN'});await post(manager,body({...reuse,serial:'old-12'}),409);await post(manager,body({...reuse,serial:'LEGACY-3',kitRevision:0}),409);await post(manager,body({...reuse,serial:'LEGACY-3',filters:[{...reuse.filters[0],quantity:3}]}),409);
 const workspace=await get(manager);assert.equal(workspace.products.length,2);assert.equal(workspace.products.some(p=>p.id==='home'),false);assert.deepEqual(workspace.profiles,[]);assert.equal(workspace.serviceCatalog.kits[0].data.lines[0].technicalCode,'TECH-F1');assert.equal((await get(center)).rows.some(r=>r.id===first.id),false);
 const service={id:crypto.randomUUID(),confirmed:true,mode:'request',assetId:first.id,kind:'service',urgency:'normal',description:'Synthetic service',contact:'TEST'};await post(manager,service);const preview=await context.run(support,()=>api.GET(request('/api/hospital?quotePreview='+service.id)));const draft=await preview.json();assert.equal(preview.status,200);assert.equal(draft.ready,true,JSON.stringify(draft.blockers));assert.equal(draft.total,'400');assert.equal(draft.lines[0].quantity,4);assert.equal(draft.device.equipment.filters[0].batchCode,'INSTALLED-BATCH-A');assert.equal(draft.kits[0].filters[0].technicalCode,'TECH-F1');
 // Known manufacturing serial uses its real record and rejects another product; manual data never invents production evidence.
 record('produced','device',{code:'PROD-1',product:'oxygen',design:'REAL-REF',model:'SYNTHETIC-OXYGEN'});
 const linked=body({...reuse,serial:'PROD-1'},{centerId:'existing-center'});await post(manager,linked);assert.equal(entity(linked.id).data.deviceId,'produced');assert.equal(entity(linked.id).data.source.kind,'production');await post(manager,body({productId:'other',serial:'PROD-1',installedOn:today,warrantyMonths:12}),409);
 // Catalog revision and series uniqueness are checked inside the write transaction.
 const race=body({...input,compressorModel:'RACE-COMP',serial:'RACE-1'});beforeBatch=()=>seed('race-existing','hospital_asset',{centerId:'existing-center',serial:'RACE-1',serialKey:'RACE-1'});await post(manager,race,409);assert.equal(entity(race.id),null);assert.equal(entity('hospital-center:'+race.id),null);assert.equal(sql.prepare("SELECT count(*) n FROM flow_entities WHERE type='hospital_service_kit' AND json_extract(data,'$.componentModel')='RACE-COMP'").get().n,0);
 const edit=body({...reuse,serial:asset.data.serial,filters:asset.data.equipment.filters},{centerId:asset.data.centerId,assetId:first.id,revision:asset.revision});await post(manager,{...edit,revision:0},409);await post(manager,edit);assert.equal(entity(first.id).revision,2);
 const noContract=body({...reuse,serial:'NO-CONTRACT',contractStatus:'no',contractUntil:''},{centerId:'existing-center'});await post(manager,noContract);assert.equal(entity(noContract.id).data.serviceContract.until,'');
 const tools=load('lib/mcp/tools.ts'),mcpBody=body({...reuse,serial:'MCP-1'},{centerId:'existing-center'});delete mcpBody.mode;await assert.rejects(()=>tools.executeTool('register_hospital_installation',mcpBody,base,{user:manager,scope:'read',tokenId:null}),/read-only/);const mcp=await tools.executeTool('register_hospital_installation',mcpBody,base,{user:manager,scope:'write',tokenId:null});assert.equal(mcp.saved,true);assert.equal(entity(mcpBody.id).data.serial,'MCP-1');
 const policy=load('lib/assistant-policy.ts');assert.equal(policy.actionSection('register_hospital_installation',{}),'hospital');assert.equal(!!policy.assistantToolAvailable(support,'register_hospital_installation'),false);
 // Hospital catalog never owns warranty; project-specific agreements for the same product differ.
 const recordApi=load('app/api/records/route.ts'),writeRecord=async(kind,data,status=201)=>{const r=await context.run(manager,()=>recordApi.POST(request('/api/records',{kind,data})));const out=await r.json();assert.equal(r.status,status,JSON.stringify(out));return out.record;};
 const pd={code:'TEST-HOSP-PRODUCT',name:'Hospital catalog test',group:'Hospital',model:'TEST-H',status:'فعال',productionMode:'project'};
 const hospitalProduct=await writeRecord('product',pd);assert.equal(hospitalProduct.data.warrantyMonths,undefined);


 await writeRecord('product',{...pd,code:'HOME-NO-WARRANTY',productionMode:'routine'},400);
 const homeProduct=await writeRecord('product',{...pd,code:'HOME-VALID',productionMode:'routine',warrantyMonths:'24'});assert.equal(homeProduct.data.warrantyMonths,'24');
 const hospitalSerial=await writeRecord('device',{product:'oxygen',code:'NO-PRODUCT-WARRANTY',model:'',design:'TEST',date:today});assert.equal(hospitalSerial.data.warrantyMonths,'');assert.equal(hospitalSerial.data.warrantyBasis,'project');
 const homeSerial=await writeRecord('device',{product:homeProduct.id,code:'HOME-WARRANTY-SNAPSHOT',model:'',design:'TEST',date:today});assert.equal(homeSerial.data.warrantyMonths,'24');
 const oldHospital=sql.prepare("SELECT * FROM records WHERE id='oxygen'").get();const oldData=JSON.parse(oldHospital.payload);const patchResponse=await context.run(manager,()=>recordApi.PATCH(new Request(base+'/api/records',{method:'PATCH',headers:{origin:base},body:JSON.stringify({id:'oxygen',previous:oldHospital.payload,data:{...oldData,name:'Updated hospital oxygen'}})})));assert.equal(patchResponse.status,200,JSON.stringify(await patchResponse.json()));assert.equal(JSON.parse(sql.prepare("SELECT payload FROM records WHERE id='oxygen'").get().payload).warrantyMonths,undefined);
 seed('warranty-project-12','build_project',{title:'Contract project 12',customer:'Synthetic hospital',contract:'C12',warranty:{months:12,contractNumber:'C12'},units:[{productId:'oxygen'}]});
 seed('warranty-project-24','build_project',{title:'Contract project 24',customer:'Synthetic hospital',contract:'C24',warranty:{months:24,contractNumber:'C24'},units:[{productId:'oxygen'}]});
 seed('warranty-project-unknown','build_project',{title:'Unknown agreement',customer:'Synthetic hospital',warranty:{months:null},units:[]});
 const project12=body({...reuse,serial:'PROJECT-12',projectId:'warranty-project-12',warrantyMonths:12},{centerId:'existing-center'}),project24=body({...reuse,serial:'PROJECT-24',projectId:'warranty-project-24',warrantyMonths:24},{centerId:'existing-center'});
 await post(manager,project12);await post(manager,project24);assert.equal(entity(project12.id).data.warrantyMonths,12);assert.equal(entity(project24.id).data.warrantyMonths,24);assert.equal(entity(project24.id).data.warrantyBasis.contractNumber,'C24');
 await post(manager,body({...reuse,serial:'WRONG-WARRANTY',projectId:'warranty-project-24',warrantyMonths:12}),409);
 await post(manager,body({...reuse,serial:'UNKNOWN-WARRANTY',projectId:'warranty-project-unknown'}),400);await post(manager,body({...reuse,serial:'MANUAL-UNKNOWN',warrantyMonths:''}),400);
 await post(manager,body({...reuse,serial:'MANUAL-NULL',warrantyMonths:null}),400);await post(manager,body({...reuse,serial:'MANUAL-SPACE',warrantyMonths:' '}),400);await post(manager,body({...reuse,serial:'PROJECT-BOOL',projectId:'warranty-project-12',warrantyMonths:false}),400);
 const zero=body({...reuse,serial:'MANUAL-NO-WARRANTY',warrantyMonths:0,contractStatus:'no',contractUntil:''});await post(manager,zero);assert.equal(entity(zero.id).data.warrantyMonths,0);
 const pRace=body({...reuse,serial:'PROJECT-RACE',projectId:'warranty-project-12'});beforeBatch=()=>sql.prepare("UPDATE flow_entities SET revision=revision+1,data=json_set(data,'$.warranty.months',18) WHERE id='warranty-project-12'").run();await post(manager,pRace,409);assert.equal(entity(pRace.id),null);
 const schema=await tools.executeTool('get_record_schema',{kind:'product',productionMode:'project'},base,{user:manager,scope:'read',tokenId:null});assert.equal(schema.fields.some(f=>f.key==='warrantyMonths'),false);assert.equal(schema.editable.includes('warrantyMonths'),false);
 const homeSchema=await tools.executeTool('get_record_schema',{kind:'product',productionMode:'routine'},base,{user:manager,scope:'read',tokenId:null});assert.equal(homeSchema.fields.find(f=>f.key==='warrantyMonths').required,true);
 const reset=load('lib/reset-contract.ts');assert.equal(sql.prepare('SELECT count(*) n FROM flow_entities WHERE id=? AND '+reset.resetWhere('flow_entities','operations')).get(first.id).n,1);assert.equal(sql.prepare('SELECT count(*) n FROM flow_entities WHERE id=? AND '+reset.resetWhere('flow_entities','operations')).get(kit.id).n,0);
 sql.exec('BEGIN');for(const table of Object.keys(reset.resetTables))sql.exec('DELETE FROM '+table+' WHERE '+reset.resetWhere(table,'full'));assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);sql.exec('ROLLBACK');
 sql.prepare("UPDATE reset_control SET phase='maintenance',internal=0 WHERE id=1").run();await post(manager,body({...reuse,serial:'FROZEN'}),423);assert.equal(sql.prepare("SELECT count(*) n FROM flow_entities WHERE json_extract(data,'$.serial')='FROZEN'").get().n,0);
 console.log('PASS hospital manual installation: compact center+device atomic save, products/roles, real serial uniqueness, warranty/contract, reusable compressor filter technical codes, device-specific batches, no fabricated production/stock, ready periodic quote, concurrency rollback, HTTP/MCP, reset/freeze');
})().catch(e=>{console.error(e);process.exitCode=1;});
