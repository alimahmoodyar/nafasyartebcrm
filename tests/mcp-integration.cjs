const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const logEvents=[];
const testConsole={...console,error:(err,...rest)=>{if(typeof err==='string'&&err.startsWith('{"event":')){logEvents.push(err);return;}if(err?.status===403||err?.message==='اطلاعات هویتی و ارتباطات رکورد قابل تغییر نیست.')console.info('Rejected operation:',err.message);else console.error(err,...rest)}};
const cache={};function load(file){file=path.resolve(root,file);if(file.endsWith('dot-reports.json'))return {default:require(file)};if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console:testConsole},{filename:file});return exports;}
const auth=load('lib/authorization.ts'),http=load('app/mcp/route.ts'),sse=load('lib/mcp/sse.ts'),tokens=load('app/api/mcp-tokens/route.ts'),configs=load('app/api/llm-config/route.ts'),secrets=load('lib/llm-secrets.ts'),catalog=load('lib/mcp/tools.ts');
const base='https://test.local';const owner={userId:'owner',email:'owner@example.com',displayName:'Owner',fullName:null};
const request=(path,method='GET',body,headers={})=>new Request(base+path,{method,headers:{origin:base,...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
const rpc=(method,params={},id=1)=>({jsonrpc:'2.0',method,params,id});
let token;
async function call(name,args={},key=token){const r=await http.POST(request('/mcp','POST',rpc('tools/call',{name,arguments:args}),key?{authorization:'Bearer '+key}:{}));assert.equal(r.status,200);const d=await r.json();if(d.result?.isError)return {error:d.result.content[0].text};return JSON.parse(d.result.content[0].text);}
async function mint(scope='read'){return (await (await tokens.POST(request('/api/mcp-tokens','POST',{name:'test',scope,days:1}))).json());}
(async()=>{
 assert.equal((await http.POST(request('/mcp','POST',rpc('tools/call',{name:'get_session'})))).status,401);
 assert.equal((await http.POST(request('/mcp','POST',rpc('tools/list')))).status,200);
 identity=owner;const admin=await auth.session();
 assert.equal((await http.POST(request('/mcp','POST',rpc('tools/list'),{origin:'https://evil.test'}))).status,403);
 assert.equal((await http.POST(request('/mcp','POST',rpc('tools/list'),{'mcp-protocol-version':'invalid'}))).status,400);
 const init=await (await http.POST(request('/mcp','POST',rpc('initialize',{protocolVersion:'2025-06-18'})))).json();assert.equal(init.result.protocolVersion,'2025-06-18');
 const discovery=await (await http.POST(request('/mcp','POST',rpc('tools/list')))).json();assert.ok(discovery.result.tools.length>=35);assert.equal(new Set(discovery.result.tools.map(t=>t.name)).size,discovery.result.tools.length);assert.equal((await http.POST(request('/mcp','POST',{jsonrpc:'2.0',method:'notifications/initialized'}))).status,202);
 assert.ok((await call('create_record',{kind:'product',data:{}})).error); // missing approval
 const id=crypto.randomUUID(),profile={id,revision:0,name:'Provider',model:'test-model',baseUrl:'https://api.example.com/v1',systemPrompt:'Private system instructions',temperature:0.4,maxTokens:2048,apiToken:'secret-provider-token'};
 let r=await configs.PUT(request('/api/llm-config','PUT',profile));assert.equal(r.status,201);assert.ok(!(await r.text()).includes('secret-provider-token'));
 let row=sql.prepare('SELECT * FROM llm_configs WHERE id=?').get(id);assert.ok(row.token_ciphertext&&!row.token_ciphertext.includes('secret-provider-token'));assert.equal(await secrets.decryptToken(row.token_ciphertext,id),'secret-provider-token');
 assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM access_audit').all()).includes('secret-provider-token'));
 assert.equal((await configs.PUT(request('/api/llm-config','PUT',{...profile,revision:1,apiToken:'',baseUrl:'https://different.example/v1'}))).status,400);
 assert.equal((await configs.PUT(request('/api/llm-config','PUT',{...profile,apiToken:''}))).status,409);
 r=await configs.PUT(request('/api/llm-config','PUT',{...profile,revision:1,apiToken:'',name:'Updated'}));assert.equal(r.status,200);assert.equal(sql.prepare('SELECT token_ciphertext FROM llm_configs WHERE id=?').get(id).token_ciphertext,row.token_ciphertext);
 const read=await mint();token=read.token;await require('./dot-oauth.cjs')({sql,load,auth,http,request,rpc,existing:token});identity=null;assert.ok(token.startsWith('nfy_'));assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM mcp_tokens').all()).includes(token));

 const list=discovery.result.tools,byName=new Map(list.map(t=>[t.name,t]));
 const board='get_board_program_history';
 assert.equal(byName.get(board).annotations.readOnlyHint,true);
 for(const args of [{},{serial:'000000'},{serial:'9'},{uid:'1'.repeat(23)},{serial:'000009',uid:'a'.repeat(24)},{serial:'000009',action:'issue'},{serial:'000009',view:'resolve'}])
  assert.ok((await call(board,args)).error,JSON.stringify(args));
 for(const args of [{serial:'000009'},{uid:'A'.repeat(24)}]){
  const page=await call(board,args);assert.equal(page.job,null,JSON.stringify(page));assert.deepEqual(page.history,[]);
 }
 sql.exec('SAVEPOINT board_history');
 const addOp=sql.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,'admin','2026-12-30',1)");
 const testChip='b'.repeat(24);
 for(let i=0;i<21;i++)addOp.run('board-swap:'+i,'board_exchange',JSON.stringify({id:String(i),body:'000009',uid:testChip,name:'fixture',state:'rejected',station:'private',ticket:'private',sha256:'private'}));
 addOp.run('board-exchanging:'+testChip,'board_exchange_lock','2');
 const found=await call(board,{serial:'000009'}),last=await call(board,{uid:testChip.toUpperCase(),offset:20});
 assert.equal(found.nextOffset,20);assert.equal(found.history.length,20);
 assert.equal(last.lock,'2');assert.equal(last.review.state,'locked');assert.equal(last.history.length,1);assert.equal(last.nextOffset,null);
 assert.equal(new Set([...found.history,...last.history].map(i=>i.id)).size,21);
 assert.ok(!JSON.stringify([found,last]).includes('private'));
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM inventory_operations WHERE kind='board_exchange'").get().n,21);
 sql.exec('ROLLBACK TO board_history;RELEASE board_history');
 const o2='get_oxygen_station_releases';
 assert.equal(byName.get(o2).annotations.readOnlyHint,true);
 assert.deepEqual((await call(o2,{role:'admin'})).policy,{revision:0,lab:[],production:null});
 assert.deepEqual((await call(o2,{role:'admin',history:'1',uid:'17111100ca0000002f010000'})).items,[]);
 assert.ok((await call(o2,{role:'board-operator'})).error);
 assert.ok((await call(o2,{role:'admin',action:'issue'})).error);
 for(const [name,params] of Object.entries({
  get_service_custody:['seat','agency'],apply_service_custody:['action','record','confirmed'],get_service_custody_photo:['seat','record'],
  get_period_opening:['warehouse','query'],register_period_opening:['warehouseRevision','itemId','confirmed'],
  save_material_warehouse:['periodOpening','keeperChoice','stockCategories','directOffice','postalSales','officeSourceId'],
  save_material_master:['stockCategory','serviceConsumable','serviceWithoutLabor','sourcingRoutes'],office_sales_apply:['customer','nationalId','officeId','tracking','onlineRef','pct','off','amount','codes'],
  get_office_sales:['view','officeId'],attach_product_photo:['productId','imageBase64','thumbBase64'],
  set_primary_product_photo:['photoId','revision'],remove_product_photo:['photoId','revision'],
  create_opening_labels:['locations'],get_finnotech_registration:[],get_sales_review_queue:[],get_warehouse_settings:[],
  get_sales:['enrollment','identityEdit'],sales_apply:['identityEdit','alternatePhone','postalCode','contactRole','tradeName','registrationNo','email','creditNote']
 })){
  const tool=byName.get(name);assert.ok(tool,name);
  for(const field of params)assert.ok(tool.inputSchema.properties[field],name+'.'+field);
  assert.equal(tool.annotations.readOnlyHint,name.startsWith('get_'),name);
 }
 const officeCmd={id:crypto.randomUUID(),mode:'post',orderId:'x',officeId:'y',tracking:'sample',codes:['serial'],confirmed:true};
 assert.match((await call('office_sales_apply',officeCmd)).error,/read-only/);
 assert.match((await call('office_sales_apply',{...officeCmd,confirmed:false})).error,/schema/);
 assert.match((await call('office_sales_apply',{...officeCmd,mode:'unknown'})).error,/schema/);
 assert.match((await call('remove_product_photo',{confirmed:true,photoId:'x',productId:'y',revision:1})).error,/read-only/);
 const warehouseRead=await call('get_warehouse_settings');
 assert.equal(warehouseRead.canManageWarehouses,true,warehouseRead.error);
 const saleRead=await call('get_office_sales',{view:'manage'});
 assert.equal(typeof saleRead.enabled,'boolean',saleRead.error);
 const mobileGuide=await call('get_mobile_install_guide');assert.equal(mobileGuide.section,'mobile-install');assert.equal(mobileGuide.internetRequired,true);assert.equal(mobileGuide.canInstallFromChat,false);
 assert.equal((await call('get_session')).userId,'owner');assert.ok((await call('list_llm_configs')).profiles[0].hasToken);assert.ok((await call('delete_llm_config',{id,revision:2,confirmed:true})).error);
 const cal=await call('get_calendar_context',{dates:['۱۴۰۵/۰۷/۱۱','۱۴۰۴/۱۲/۳۰']});assert.equal(cal.timeZone,'Asia/Tehran');assert.ok(Math.abs(Date.parse(cal.nowUtc)-Date.now())<10000);assert.equal(cal.today.iso,load('lib/persian-date.ts').localDay(cal.nowUtc));assert.equal(cal.dates[0].iso,'2026-10-03');assert.equal(cal.dates[0].persian,'1405/07/11');assert.ok(cal.dates[1].error);
 const product={code:'TEST1',name:'Test',group:'اکسیژن‌ساز',model:'M1',warrantyMonths:'12',status:'فعال'};
 assert.ok((await call('create_record',{kind:'product',data:product,confirmed:true})).error);assert.equal(sql.prepare('SELECT count(*) AS n FROM records').get().n,0);
 identity=owner;const write=await mint('read_write');token=write.token;identity=null;
 let made=await call('create_record',{kind:'product',data:product,confirmed:true});assert.ok(made.record?.id);const prod=made.record;
 assert.ok((await call('create_record',{kind:'product',data:{...product,name:'Invalid code',accountingCode:'1020088'},confirmed:true})).error);
 assert.ok((await call('create_record',{kind:'product',data:{...product,name:'T e s t'},confirmed:true})).error);

 const companyFields={name:'نفس‌یار طب',province:'تهران',city:'پرند',address:'نشانی آزمایشی',phone:'02111111111',contactName:'رابط نمونه'};
 const liaison={...companyFields,id:crypto.randomUUID(),revision:0,mobile:'۰۹۱۲۱۱۱۱۱۱۱',confirmed:true};
 assert.equal((await call('get_company_shipping_contact',{},read.token)).revision,0);
 assert.match((await call('save_company_shipping_contact',liaison,read.token)).error,/read-only/);
 assert.ok((await call('save_company_shipping_contact',{...liaison,mobile:'123'})).error);
 assert.ok((await call('save_company_shipping_contact',{...liaison,confirmed:false})).error);
 for(const key of Object.keys(companyFields))assert.ok((await call('save_company_shipping_contact',{...liaison,[key]:'  '})).error);
 const savedContact=await call('save_company_shipping_contact',liaison);assert.equal(savedContact.saved,true,JSON.stringify(savedContact));
 assert.equal((await call('save_company_shipping_contact',liaison)).repeated,true);
 assert.ok((await call('save_company_shipping_contact',{...liaison,id:crypto.randomUUID()})).error);
 assert.equal((await call('save_company_shipping_contact',{...liaison,id:crypto.randomUUID(),revision:1,mobile:'+989122222222'})).saved,true);
 assert.deepEqual(await call('get_company_shipping_contact',{},read.token),{...companyFields,mobile:'09122222222',revision:2});
 const warehouseDraft={id:crypto.randomUUID(),warehouseId:'',confirmed:true,revision:0,locations:[],warehouseType:'storage',active:true,name:'MCP dispatch',stockCategories:['finished'],postalSales:true};
 assert.match((await call('save_material_warehouse',warehouseDraft,read.token)).error,/read-only/);
 assert.match((await call('save_material_warehouse',{...warehouseDraft,stockCategories:['invalid']})).error,/schema/);
 const savedWarehouse=await call('save_material_warehouse',warehouseDraft);
 assert.ok(!savedWarehouse.error,savedWarehouse.error);
 const savedSettings=(await call('get_warehouse_settings',{},read.token)).warehouses;
 const dispatch=savedSettings.find(w=>w.id==='warehouse:'+warehouseDraft.id);
 assert.equal(dispatch.shippingSender,undefined);
 assert.equal(dispatch.data.postalSales,true);
 assert.deepEqual(dispatch.data.stockCategories,['finished']);
 const grouped={...warehouseDraft,id:crypto.randomUUID(),name:'MCP parts',postalSales:false,stockCategories:['raw','part','spare']};
 assert.match((await call('save_material_warehouse',grouped,read.token)).error,/read-only/);
 const savedGroup=await call('save_material_warehouse',grouped);
 assert.ok(!savedGroup.error,savedGroup.error);
 const checkedGroup=(await call('get_warehouse_settings',{},read.token)).warehouses.find(w=>w.id==='warehouse:'+grouped.id);
 assert.deepEqual(checkedGroup.data.stockCategories,grouped.stockCategories);
 const branch={...warehouseDraft,id:crypto.randomUUID(),name:'MCP office',directOffice:true,postalSales:false,officeSourceId:dispatch.id};
 const branchSaved=await call('save_material_warehouse',branch);
 assert.ok(!branchSaved.error,branchSaved.error);
 const storedBranch=(await call('get_warehouse_settings')).warehouses.find(w=>w.id==='warehouse:'+branch.id);
 assert.equal(storedBranch.data.officeSourceId,dispatch.id);
 assert.ok(!storedBranch.data.parentId);
 const badKeeper={...branch,id:crypto.randomUUID(),name:'No partial changes',keeperChoice:{id:'missing',profileId:'home-sales',revision:1,assignmentRevision:0}};
 assert.ok((await call('save_material_warehouse',badKeeper)).error);
 assert.ok(!(await call('get_warehouse_settings')).warehouses.some(w=>w.data.name===badKeeper.name));
 const productId=prod.id;
 const gallery=await call('list_product_photos',{productId});
 assert.deepEqual(gallery.files,[],gallery.error);
 const jpeg=fs.readFileSync(path.join(__dirname,'fixtures/material-reference.jpg')).toString('base64');
 const upload={id:crypto.randomUUID(),confirmed:true,productId,imageBase64:jpeg,thumbBase64:jpeg,filename:'test.jpg'};
 const photo=await call('attach_product_photo',upload);
 assert.ok(photo.file?.id,photo.error);
 assert.equal((await call('attach_product_photo',upload)).repeated,true);
 assert.equal((await call('get_product_photo',{productId})).imageBase64,jpeg);
 const selection={productId,photoId:photo.file.id,revision:photo.file.revision,confirmed:true};
 const selected=await call('set_primary_product_photo',selection);
 assert.ok(!selected.error,selected.error);
 assert.ok((await call('remove_product_photo',selection)).error);
 const current=(await call('list_product_photos',{productId})).files[0];
 assert.equal(current.primary,true);
 const removed=await call('remove_product_photo',{...selection,revision:current.revision});
 assert.ok(!removed.error,removed.error);
 assert.deepEqual((await call('list_product_photos',{productId})).files,[]);

 let listed=await call('list_records',{kind:'product',limit:1});assert.equal(listed.total,1);assert.equal(listed.records[0].previous,JSON.stringify(prod.data));
 assert.equal(prod.data.status,'پیش‌نویس');
 let changed=await call('update_record',{id:prod.id,previous:listed.records[0].previous,data:{...prod.data,name:'Changed',status:'فعال',productionMode:'routine'},confirmed:true});assert.equal(changed.record.data.name,'Changed');assert.match((await call('update_record',{id:prod.id,previous:listed.records[0].previous,data:{...changed.record.data,name:'Again'},confirmed:true})).error,/تغییر کرده/);
 const device=await call('create_record',{kind:'device',data:{product:prod.id,code:'TEST-001',model:'M1',design:'1',date:'2026-10-01'},confirmed:true});assert.ok(device.record?.id);assert.equal((await call('get_device_passport',{serial:'test-001'})).device.id,device.record.id);
 const importedDate=await call('preview_distribution_import',{rows:[{row:2,data:{serial:'TEST-001',dealerName:'Date test',dealerDate:'۱۴۰۵/۰۷/۱۱'}}]});assert.equal(importedDate.preview[0].data.dealerDate,'2026-10-03');assert.equal(importedDate.preview[0].status,'new');
 const batch=await call('create_record',{kind:'batch',data:{part:'Compressor',date:'2026-10-01',code:'B-001',supplier:'Test',quantity:'10',unit:'عدد',status:'تأیید'},confirmed:true});assert.ok(batch.record?.id);
 const fileId=crypto.randomUUID(),bytes=btoa('date,amount\n2026-10-01,10');let uploaded=await call('upload_batch_file',{batch:batch.record.id,requestId:fileId,filename:'test.csv',base64:bytes,confirmed:true});assert.ok(!uploaded.error,JSON.stringify(uploaded));let download=await call('download_batch_file',{batch:batch.record.id,id:fileId,length:4});assert.equal(atob(download.base64),'date');assert.equal(download.nextOffset,4);
 assert.ok((await call('upload_batch_file',{batch:batch.record.id,requestId:crypto.randomUUID(),filename:'bad.csv',base64:'???',confirmed:true})).error);
 // Sales library uses the same private upload and integrity-checked download handlers.
 const libraryFile=await call('upload_sales_resource',{confirmed:true,title:'Training',category:'training',audience:'representative',filename:'training.txt',contentBase64:btoa('Sales training fixture')});
 assert.ok(libraryFile.id,JSON.stringify(libraryFile));
 assert.ok((await call('get_sales_resources')).files.some(file=>file.id===libraryFile.id));
 assert.equal(atob((await call('download_sales_resource',{id:libraryFile.id})).base64),'Sales training fixture');
 assert.ok(Array.isArray((await call('get_sales_rewards')).rewards));
 // Admin record management: safe edits, immutable codes and guarded deletion.
 const fresh=await call('create_record',{kind:'batch',data:{...batch.record.data,code:'B-DELETE'},confirmed:true});
 let edit=await call('update_record',{id:fresh.record.id,previous:JSON.stringify(fresh.record.data),data:{...fresh.record.data,supplier:'Corrected',quantity:'20'},confirmed:true});assert.equal(edit.record.data.quantity,'20');
 assert.match((await call('update_record',{id:fresh.record.id,previous:JSON.stringify(edit.record.data),data:{...edit.record.data,code:'OTHER'},confirmed:true})).error,/اطلاعات هویتی و ارتباطات رکورد قابل تغییر نیست/);
 assert.ok((await call('delete_record',{id:fresh.record.id,previous:JSON.stringify(fresh.record.data),confirmed:true})).error);
 assert.equal((await call('delete_record',{id:fresh.record.id,previous:JSON.stringify(edit.record.data),confirmed:true})).deleted,true);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM access_audit WHERE target=? AND action='delete_record'").get(fresh.record.id).n,1);
 assert.ok((await call('delete_record',{id:batch.record.id,previous:JSON.stringify(batch.record.data),confirmed:true})).error); // attachment
 const currentProduct=JSON.parse(sql.prepare('SELECT payload FROM records WHERE id=?').get(prod.id).payload);
 assert.ok((await call('delete_record',{id:prod.id,previous:JSON.stringify(currentProduct),confirmed:true})).error); // device
 sql.prepare('INSERT INTO records(id,kind,payload,created) VALUES(?,?,?,?)').run('linked-event','event',JSON.stringify({batch:batch.record.id}),new Date().toISOString());
 const corrected=await call('update_record',{id:batch.record.id,previous:JSON.stringify(batch.record.data),data:{...batch.record.data,quantity:'100'},confirmed:true});assert.equal(corrected.record.data.quantity,'100');batch.record=corrected.record;
 const notes=await call('update_record',{id:batch.record.id,previous:JSON.stringify(batch.record.data),data:{...batch.record.data,notes:'Inspection note'},confirmed:true});assert.equal(notes.record.data.notes,'Inspection note');
 const unusedProduct=await call('create_record',{kind:'product',data:{...product,code:'UNUSED',name:'Unused product'},confirmed:true});assert.equal((await call('delete_record',{id:unusedProduct.record.id,previous:JSON.stringify(unusedProduct.record.data),confirmed:true})).deleted,true);
 // A read-only member token cannot gain admin or production privileges.
 const permissions={read:['device'],write:[],eventStages:[],finance:'none'};sql.prepare('INSERT INTO app_members(id,email,name,unit,status,subject,permissions,created,updated) VALUES(?,?,?,?,?,?,?,?,?)').run('reader','reader@example.com','Reader','unit','active','reader',JSON.stringify(permissions),new Date().toISOString(),new Date().toISOString());
 const restricted='nfy_'+'a'.repeat(64),hash=await load('lib/mcp/auth.ts').tokenHash(restricted);sql.prepare('INSERT INTO mcp_tokens(id,token_hash,subject,email,name,scope,expires,created) VALUES(?,?,?,?,?,?,?,?)').run('r',hash,'reader','reader@example.com','R','read_write',new Date(Date.now()+100000).toISOString(),new Date().toISOString());
 assert.ok((await call('list_users',{},restricted)).error);assert.ok((await call('create_record',{kind:'product',data:product,confirmed:true},restricted)).error);assert.ok((await call('list_llm_configs',{},restricted)).error);
 assert.ok((await call('delete_record',{id:batch.record.id,previous:JSON.stringify(notes.record.data),confirmed:true},restricted)).error);
 assert.ok((await call(board,{serial:'000009'},restricted)).error);
 assert.equal((await call('get_device_passport',{serial:'TEST-001'},restricted)).product,null);
 assert.ok((await call('get_sales_exhibition_followup',{},restricted)).error);
 const expoRequest={mode:'areas',id:crypto.randomUUID(),revision:0,areas:{},confirmed:true};
 assert.ok((await call('sales_exhibition_followup_apply',expoRequest,restricted)).error);
 assert.match((await call('sales_exhibition_followup_apply',expoRequest,read.token)).error,/read-only/);
 const expoDesk=await call('get_sales_exhibition_followup',{},read.token);
 assert.equal(expoDesk.manager,true);assert.ok(Array.isArray(expoDesk.paths));
 assert.ok((await call('sales_exhibition_followup_apply',{...expoRequest,confirmed:false})).error);
 assert.equal((await call('sales_exhibition_followup_apply',expoRequest)).saved,true);
 assert.equal((await call('sales_exhibition_followup_apply',expoRequest)).repeated,true);
 assert.ok((await call('get_sales_resources',{},restricted)).error);
 assert.ok((await call('download_sales_resource',{id:libraryFile.id},restricted)).error);
 assert.ok((await call('get_sales_rewards',{},restricted)).error);
 sql.prepare("UPDATE app_members SET status='disabled' WHERE id='reader'").run();assert.equal((await http.POST(request('/mcp','POST',rpc('tools/list'),{authorization:'Bearer '+restricted}))).status,403);
 // Full legacy SSE: endpoint, POST message, streamed response, replay, isolation and revocation.
 const streamResponse=await sse.openStream(request('/sse?token='+token));assert.equal(streamResponse.status,200);assert.match(streamResponse.headers.get('content-type'),/text\/event-stream/);let reader=streamResponse.body.getReader();const first=new TextDecoder().decode((await reader.read()).value);assert.match(first,/event: endpoint/);const endpoint=first.split('data: ')[1].split('\n')[0];
 assert.equal((await sse.postMessage(request(endpoint,'POST',rpc('initialize',{protocolVersion:'2024-11-05'},91)))).status,202);
 let output='',lastId='';for(let i=0;i<20&&!output.includes('"id":91');i++){const chunk=await reader.read();output+=new TextDecoder().decode(chunk.value);}assert.match(output,/"protocolVersion":"2024-11-05"/);lastId=output.match(/id: ([^\n]+)/)[1];
 assert.equal((await sse.postMessage(request(endpoint.replace(token,read.token),'POST',rpc('ping',{},92)))).status,404);
 const mutation=rpc('tools/call',{name:'create_record',arguments:{kind:'product',data:{...product,name:'SSE replay product'},confirmed:true}},92);await sse.postMessage(request(endpoint,'POST',mutation));await sse.postMessage(request(endpoint,'POST',mutation));assert.equal(sql.prepare("SELECT count(*) AS n FROM records WHERE kind='product' AND json_extract(payload,'$.name')='SSE replay product'").get().n,1);
 assert.equal((await sse.postMessage(request(endpoint,'POST',rpc('ping',{},92)))).status,409);
 await reader.cancel();const resumed=await sse.openStream(request('/sse?token='+token,'GET',undefined,{'last-event-id':lastId}));assert.equal(resumed.status,200);reader=resumed.body.getReader();output='';for(let i=0;i<20&&!output.includes('"id":92');i++)output+=new TextDecoder().decode((await reader.read()).value);assert.match(output,/SSE replay product/);await reader.cancel();
 {
  const put=(key,type,value)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(key,type,JSON.stringify(value),new Date().toISOString(),new Date().toISOString());
  put('central-supply-test','material_warehouse',{name:'انبار مرکزی',warehouseType:'storage',active:true,locations:[]});
  put('material:99887766','material',{code:'99887766',name:'Supply sample',unit:'unit'});
  put('catalog-supply-test','as_service_part_catalog',{domain:'home',productId:'supply-test',approved:true,partCodes:['99887766']});
  const item=(await call('get_home_supply_desk',{desk:'office',q:'99887766'},read.token)).items[0];
  const demand={id:crypto.randomUUID(),lines:[{partCode:item.code,revision:item.revision,quantity:'2'}],confirmed:true};
  assert.match((await call('request_home_office_parts',demand,read.token)).error,/read-only/);
  const created=await call('request_home_office_parts',demand);
  assert.ok(created.saved,created.error);
  assert.ok((await call('request_home_office_parts',demand)).repeated);
  const pending=(await call('get_home_supply_desk',{desk:'requests'})).requests.find(r=>r.id===created.requestId);
  assert.equal(pending.lines[0].quantity,2000);
  const receive={id:crypto.randomUUID(),confirmed:true,requestId:created.requestId,deliveryId:crypto.randomUUID(),revision:pending.revision};
  assert.match((await call('receive_home_office_parts',receive,read.token)).error,/read-only/);
  assert.ok((await call('receive_home_office_parts',receive)).error,'cannot receive before warehouse dispatch');
 }
 identity=owner;assert.equal((await tokens.DELETE(request('/api/mcp-tokens?id='+write.id,'DELETE'))).status,200);identity=null;assert.equal((await http.POST(request('/mcp','POST',rpc('tools/list'),{authorization:'Bearer '+token}))).status,401);assert.equal((await sse.openStream(request('/sse?token='+token))).status,401);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM mcp_streams WHERE token_id=?').get(write.id).n,0);
 assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM access_audit').all()).includes(write.token));
 await require('./mcp-read-protection.cjs')({sql,load,call,restricted,http,request,rpc,token:read.token,db});
 assert.ok(logEvents.some(e=>e.includes('"stage":"mcp_auth"')&&e.includes('"kind":"db_busy"')));
 assert.ok(!logEvents.some(e=>e.includes('private-fixture')||e.includes(read.token)));
 const checkCoverage=require('./mcp-coverage.cjs');
 checkCoverage(discovery.result.tools);
 if(!process.argv.includes('--record-reviewed')){
  assert.throws(()=>checkCoverage(list.filter(t=>t.name!=='get_office_sales')),/catalog: get_office_sales/);
  assert.throws(()=>checkCoverage(list.map(t=>t.name==='get_office_sales'?{...t,annotations:{readOnlyHint:false}}:t)),/catalog: get_office_sales/);
 }
 console.log('MCP integration passed: '+discovery.result.tools.length+' tools; auth/scopes/origin; encrypted redacted LLM profiles; optimistic concurrency; records and files; SSE handshake/messages/replay/idempotency/isolation/revocation.');
})().catch(e=>{console.error(e);process.exit(1)});
