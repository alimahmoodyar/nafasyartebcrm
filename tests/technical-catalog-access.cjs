const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
let beforeBatch=null;
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){if(beforeBatch){const hook=beforeBatch;beforeBatch=null;hook();}sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let identity=null,selectedProfile='';const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n==='next/headers')return {cookies:async()=>({get:name=>name==='__Host-nafasyar-profile-review'&&selectedProfile?{value:selectedProfile}:undefined})};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,structuredClone,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}





const ctx=load('lib/mcp/context.ts').mcpActor,flow=load('app/api/flow/route.ts'),files=load('app/api/receipt-observations/files/route.ts'),notes=load('app/api/receipt-observations/route.ts');
const admin={userId:'owner',name:'Owner',isAdmin:true,permissions:load('lib/permissions.ts').allPermissions};let user=admin;
const entity=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),'2026-11-06','2026-11-06');
const row=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return {...r,data:JSON.parse(r.data)}};
const request=(url,body)=>new Request('https://test.local'+url,{method:'POST',headers:{origin:'https://test.local','Content-Type':'application/json'},body:JSON.stringify(body)});
async function post(api,b,status=200){const r=await ctx.run(user,()=>api.POST(request('/api/test',b))),d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;}
function employee(id,permissions){sql.prepare("INSERT INTO app_members(id,email,subject,name,unit,status,permissions,created,updated) VALUES(?,?,?,?,'test','active',?,'now','now')").run(id,id+'@test',id,id,JSON.stringify(permissions));}

(async()=>{
const wh=require('./helpers/receiving-warehouse.cjs')(sql),mid='material:11',photoApi=load('app/api/material-photos/route.ts'),fileApi=load('app/api/material-files/route.ts'),catalog=load('lib/mcp/tools.ts');
entity(mid,'material',{code:'11',name:'Valve',unit:'عدد',kind:'raw',specs:'Original',fields:[]});entity('private-order','purchase_order',{supplier:'PRIVATE-SUPPLIER',totalRial:'PRIVATE-PRICE',state:'issued',quantity:4000,materialId:mid});
const newManual={id:crypto.randomUUID(),mode:'material',confirmed:true,accountingCode:'۰۰۰-A',name:'Manual test material',unit:'عدد',kind:'raw',specs:'',fields:[],revision:0};
const manual=await post(flow,newManual);assert.match(manual.materialId,/^material:\d{12}$/);assert.equal(row(manual.materialId).data.accountingCode,'000-A');
const manualRetry=await post(flow,newManual);assert.equal(manualRetry.repeated,true);assert.equal(manualRetry.materialId,manual.materialId);
await post(flow,{...newManual,id:crypto.randomUUID(),accountingCode:'000-a'},409);
await post(flow,{...newManual,id:crypto.randomUUID(),code:manual.code,revision:1,accountingCode:'0-B'});assert.equal(row(manual.materialId).data.accountingCode,'0-B');assert.equal(row(manual.materialId).data.code,manual.code);
const received=await post(flow,{id:crypto.randomUUID(),mode:'receipt',receiptVersion:2,confirmed:true,materialId:mid,warehouseId:wh.id,day:'2026-11-06',quantity:'4'});assert.equal(row(received.receiptId).data.state,'awaiting_qc_template');
const engineer={userId:'local:engineer',name:'Technical engineer',isAdmin:false,permissions:{read:[],write:[],eventStages:[],supplyRoles:['engineering']}};employee('engineer',engineer.permissions);user=engineer;
let res=await ctx.run(user,()=>flow.GET(new Request('https://test.local/api/flow'))),view=await res.json();assert.equal(res.status,200);assert.equal(view.canEditMaterials,true);assert.equal(view.canEditMaterialQuality,true);assert.equal(!!view.canDefineMaterials,false);assert.ok(view.roles.includes('engineering'));assert.equal(view.rows.length,0);assert.equal(view.balances.length,0);assert.equal(view.slots.length,0);assert.equal(view.purchaseOrders.length,0);assert.ok(!JSON.stringify(view).includes('PRIVATE-PRICE'));assert.ok(view.warehouses.some(w=>w.id===wh.id&&w.canEditMaterialLocation));assert.ok(view.warehouses.every(w=>w.canReceive===false&&w.canIssue===false&&!w.inventoryMembers&&!w.qcMembers));
const edit={id:crypto.randomUUID(),mode:'material',confirmed:true,code:'11',name:'Valve technical update',unit:'عدد',kind:'raw',specs:'Updated reference drawing',fields:[{key:'check',label:'Technical inspection',type:'result',unit:'',min:'',max:'',textGuide:'',required:true}],revision:1};await post(flow,edit);await post(flow,edit);assert.equal(row(mid).data.name,edit.name);assert.equal(row(mid).data.specs,edit.specs);assert.equal(row(received.receiptId).data.state,'pending_qc');assert.equal(row(received.receiptId).data.templateActivatedBy,engineer.userId);assert.equal(row(received.receiptId).data.qc,undefined);assert.equal(row(received.receiptId).data.accepted,0);await post(flow,{...edit,id:crypto.randomUUID()},409);
await post(flow,{...edit,id:crypto.randomUUID(),revision:2,unit:'متر'},400);await post(flow,{...edit,id:crypto.randomUUID(),code:'22',revision:0},403);await post(flow,{id:crypto.randomUUID(),mode:'receipt',receiptVersion:2,confirmed:true,materialId:mid,warehouseId:wh.id,day:'2026-11-06',quantity:'1'},403);await post(flow,{id:crypto.randomUUID(),mode:'incoming_qc',receiptId:received.receiptId,accepted:'4',values:{check:'pass'},notes:'not permitted'},403);await post(flow,{id:crypto.randomUUID(),mode:'shelve',receiptId:received.receiptId,location:'A-B-C-D'},403);
await post(flow,{id:crypto.randomUUID(),mode:'material_location',materialId:mid,warehouseId:wh.id,location:'A-B-C-D',revision:2,confirmed:true});assert.equal(row(mid).data.defaultLocations[wh.id],'A-B-C-D');assert.equal(sql.prepare('SELECT COUNT(*) n FROM flow_slots').get().n,0);
const jpeg=fs.readFileSync(path.join(root,'tests/fixtures/material-reference.jpg')),pdf=Buffer.from('%PDF-1.4\nReference drawing\n%%EOF');
async function upload(api,image){const id=crypto.randomUUID(),f=new FormData();f.set('confirmed','true');f.set('file',new Blob([image?jpeg:pdf]),image?'reference.jpg':'drawing.pdf');if(image)f.set('thumb',new Blob([jpeg]),'thumb.jpg');const r=await ctx.run(user,()=>api.POST(new Request('https://test.local/api/test?materialId='+mid+'&requestId='+id,{method:'POST',headers:{origin:'https://test.local'},body:f}))),d=await r.json();assert.equal(r.status,201,JSON.stringify(d));return d.file;}
const photo=await upload(photoApi,true),file=await upload(fileApi,false);assert.equal(row(photo.id).data.uploadedActor,engineer.userId);assert.equal(row(file.id).data.uploadedActor,engineer.userId);res=await ctx.run(user,()=>fileApi.GET(new Request('https://test.local/api/material-files?materialId='+mid+'&id='+encodeURIComponent(file.id))));assert.equal(res.status,200);assert.equal((await res.arrayBuffer()).byteLength,pdf.length);
const args={id:crypto.randomUUID(),confirmed:true,code:'11',name:'MCP technical update',kind:'raw',unit:'عدد',specs:edit.specs,fields:[],revision:3};await catalog.executeTool('save_material_master',args,'https://test.local',{user,scope:'write',tokenId:null});assert.equal(row(mid).data.name,args.name);
const attached=await catalog.executeTool('attach_material_photo',{id:crypto.randomUUID(),confirmed:true,materialId:mid,imageBase64:jpeg.toString('base64'),thumbBase64:jpeg.toString('base64'),filename:'second.jpg'},'https://test.local',{user,scope:'write',tokenId:null});assert.ok(attached.file.id);
res=await ctx.run(user,()=>photoApi.DELETE(new Request('https://test.local/api/material-photos',{method:'DELETE',headers:{origin:'https://test.local','Content-Type':'application/json'},body:JSON.stringify({id:crypto.randomUUID(),confirmed:true,materialId:mid,photoId:photo.id,revision:photo.revision})})));assert.equal(res.status,200);
res=await ctx.run(user,()=>fileApi.DELETE(new Request('https://test.local/api/material-files',{method:'DELETE',headers:{origin:'https://test.local','Content-Type':'application/json'},body:JSON.stringify({id:crypto.randomUUID(),confirmed:true,materialId:mid,fileId:file.id,revision:file.revision})})));assert.equal(res.status,200);
const warehouse={userId:'local:warehouse-keeper',name:'Warehouse keeper',isAdmin:false,permissions:{read:['batch'],write:['batch'],eventStages:[],flowRoles:['inventory']}};
employee('warehouse-keeper',warehouse.permissions);
user=engineer;
await post(flow,{...edit,id:crypto.randomUUID(),revision:row(mid).revision});
const existingFields=row(mid).data.fields;
user=warehouse;
res=await ctx.run(user,()=>flow.GET(new Request('https://test.local/api/flow')));
assert.equal((await res.json()).canEditMaterialQuality,false);
const editingPayload={id:crypto.randomUUID(),mode:'material',confirmed:true,code:'11',name:'Warehouse update with photos',unit:'عدد',specs:edit.specs,revision:row(mid).revision};
await post(flow,{...editingPayload,id:crypto.randomUUID(),fields:[]},403);
await post(flow,{...editingPayload,id:crypto.randomUUID(),fields:[{...existingFields[0],label:'Unauthorized change'}]},403);
await post(flow,editingPayload);
assert.equal(row(mid).data.name,editingPayload.name);
assert.deepEqual(row(mid).data.fields,existingFields);
assert.equal(row((await upload(photoApi,true)).id).data.uploadedActor,warehouse.userId);
const warehouseMaterial=await post(flow,{id:crypto.randomUUID(),mode:'material',confirmed:true,revision:0,name:'Warehouse material without QC',unit:'عدد',specs:''});
assert.deepEqual(row(warehouseMaterial.materialId).data.fields,[]);
const workspace=load('lib/assistant-workspace.ts');
const policy=load('lib/assistant-policy.ts');
const materialTool=catalog.tools.find(tool=>tool.name==='save_material_master');
const draft=workspace.operationForm(policy.scopedAssistantRecordTool(warehouse,materialTool),{revision:0},'flow','Material');
assert.ok(!Object.hasOwn(draft.schema.properties,'fields')&&!Object.hasOwn(draft.args,'fields'));
user=engineer;
const current=row(mid);sql.prepare('UPDATE flow_entities SET data=?,revision=revision+1 WHERE id=?').run(JSON.stringify({...current.data,technicalControls:{fixture:{held:true}}}),mid);await post(flow,{...edit,id:crypto.randomUUID(),revision:current.revision+1,specs:'Must not override held design'},403);
user={...engineer,userId:'local:external',permissions:{...engineer.permissions,serviceAgentId:'outside'}};employee('external',user.permissions);assert.equal((await ctx.run(user,()=>flow.GET(new Request('https://test.local/api/flow')))).status,403);assert.equal((await ctx.run(user,()=>photoApi.GET(new Request('https://test.local/api/material-photos?materialId='+mid)))).status,403);await post(flow,{...edit,id:crypto.randomUUID(),revision:row(mid).revision},403);
user={...engineer,permissions:{read:[],write:[],eventStages:[]}};assert.equal((await ctx.run(user,()=>photoApi.GET(new Request('https://test.local/api/material-photos?materialId='+mid)))).status,403);await post(flow,{...edit,id:crypto.randomUUID(),revision:row(mid).revision},403);
user=engineer;sql.exec("UPDATE reset_control SET phase='maintenance'");await post(flow,{...edit,id:crypto.randomUUID(),revision:row(mid).revision,specs:row(mid).data.specs},423);sql.exec("UPDATE reset_control SET phase='testing'");assert.equal(sql.prepare('SELECT COUNT(*) n FROM inventory_entries').get().n,1,'Only original warehouse receipt moved physical stock');
const records=load('app/api/records/route.ts');
const deleteRequest=(data)=>new Request('https://test.local/api/test',{method:'DELETE',headers:{origin:'https://test.local','Content-Type':'application/json'},body:JSON.stringify({...data,confirmed:true})});
entity('material:9981','material',{code:'9981',name:'Unused sample'});
entity('material:9982','material',{code:'9982',name:'Linked during delete'});
const sampleProduct=JSON.stringify({code:'SAMPLE-1',name:'Sample'});
const insertRecord=sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES (?,'product',?,'now')");
insertRecord.run('test-product',sampleProduct);insertRecord.run('used-product',sampleProduct.replace('SAMPLE-1','SAMPLE-2'));
entity('product-link','custom_product_config',{productId:'used-product'});
const deleteMaterial=(materialId,revision=1)=>flow.DELETE(deleteRequest({materialId,revision}));
const deleteProduct=(id,previous=sampleProduct)=>records.DELETE(deleteRequest({id,previous}));
assert.equal((await ctx.run(engineer,()=>deleteMaterial('material:9981'))).status,403);
assert.equal((await ctx.run(engineer,()=>deleteProduct('test-product'))).status,403);
identity={userId:admin.userId,email:env.TRACE_OWNER_EMAIL,displayName:admin.name};selectedProfile='quality';
assert.equal((await deleteMaterial('material:9981')).status,403);
assert.equal((await deleteProduct('test-product')).status,403);
selectedProfile='technical';
let response=await load('app/api/tasks/route.ts').GET(new Request('https://test.local/api/tasks'));
assert.equal(response.status,200,await response.clone().text());
assert.equal((await response.json()).profileReview.id,'technical');
assert.equal((await deleteMaterial('material:9981',2)).status,409);
assert.equal((await deleteMaterial(mid,row(mid).revision)).status,409);
beforeBatch=()=>entity('late-material-link','routine_route',{steps:[{bom:[{materialId:'material:9982'}]}]});
assert.equal((await deleteMaterial('material:9982')).status,409);
assert.equal((await deleteProduct('used-product',sampleProduct.replace('SAMPLE-1','SAMPLE-2'))).status,409);
assert.equal((await deleteMaterial('material:9981')).status,200);
assert.equal((await deleteProduct('test-product')).status,200);
assert.equal(sql.prepare("SELECT COUNT(*) n FROM access_audit WHERE actor=? AND target IN ('test-product','material:9981') AND action IN ('delete_record','delete_material')").get(admin.userId).n,2);
assert.equal(sql.prepare("SELECT COUNT(*) n FROM flow_entities WHERE id IN ('material:9981','material:9982')").get().n,1);
console.log('PASS technical catalog role: full existing-master/QC-template edit, photo and drawing upload/read/removal, default address, MCP parity, real actor audit, revision/held-design/unit guards, no new stock/QC/finance access, external/removed-role denial and reset freeze.');
})().catch(e=>{console.error(e);process.exit(1)});
