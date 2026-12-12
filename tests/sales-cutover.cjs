const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}
const context=load('lib/mcp/context.ts').mcpActor,permissions=load('lib/permissions.ts'),sales=load('app/api/sales/route.ts'),quoteApi=load('app/api/sales/quote/route.ts'),files=load('app/api/sales/files/route.ts'),accounts=load('app/api/sales/accounts/route.ts'),fulfillment=load('app/api/fulfillment/route.ts'),transport=load('app/api/transport/route.ts'),catalog=load('lib/mcp/tools.ts');
let tail=Promise.resolve();const batch=db.batch.bind(db);db.batch=stmts=>{const next=tail.then(()=>batch(stmts));tail=next.catch(()=>{});return next;};
const base='https://test.local',today=load('lib/duties.ts').dayAt(),past=load('lib/duties.ts').addDay(today,-20),future=load('lib/duties.ts').addDay(today,20),now=new Date().toISOString();
const request=(path,body,origin=base)=>new Request(base+path,{method:body?'POST':'GET',headers:{origin,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
const actor=(id,roles,extra={})=>({userId:'local:'+id,email:id+'@example.com',name:id,isAdmin:false,permissions:{read:[],write:[],eventStages:[],salesRoles:roles,...extra}});
const admin={...actor('admin',[]),isAdmin:true,permissions:permissions.allPermissions},manager=actor('manager',['manager']),staff=actor('staff',['staff']),finance=actor('finance',['finance']),viewer=actor('viewer',['viewer']),warehouse=actor('warehouse',[],{flowRoles:['inventory'],warehouses:['quarantine','finished']}),driver=actor('driver',[],{transportRoles:['driver']}),transportManager=actor('transport',[],{transportRoles:['manager']});
const member=u=>sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,revision,created,updated) VALUES(?,?,?,'test','active',NULL,?,1,?,?)").run(u.userId.slice(6),u.email,u.name,JSON.stringify(u.permissions),now,now);
const seed=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now);
const entity=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return r?{...r,data:JSON.parse(r.data)}:null;};
const all=type=>sql.prepare('SELECT * FROM flow_entities WHERE type=?').all(type).map(r=>({...r,data:JSON.parse(r.data)}));
async function post(api,path,body,u=admin,status=200){const r=await context.run(u,()=>api.POST(request(path,body)));const d=await r.json();assert.equal(r.status,status,body.mode+': '+JSON.stringify(d));return {...d,body};}
let a,b,rep,other;
let representativeSequence=1234500000;
const op=(mode,extra={},u=finance,status=200)=>post(sales,'/api/sales',{id:crypto.randomUUID(),mode,...(mode==='agent'&&!extra.agentId?{nationalId:String(++representativeSequence),mobile:'09123456789'}:{}),agentId:a,confirmed:true,notes:'Verified source',...extra},u,status);
const get=async(u=rep,agent='',status=200)=>{const r=await context.run(u,()=>sales.GET(request('/api/sales'+(agent?'?agent='+agent:''))));assert.equal(r.status,status);return r.json();};
const balance=async()=>((await get()).accounts[0]);
const quote=(qty=3,u=rep)=>post(quoteApi,'/api/sales/quote',{agentId:a,items:[{productId:'product',quantity:qty}]},u);
const version=id=>entity(id).revision;
async function upload(u=rep,extra={},status=201){const meta={id:crypto.randomUUID(),agentId:a,confirmed:true,title:'Evidence',...extra},form=new FormData();form.set('metadata',JSON.stringify(meta));form.set('file',new File(['%PDF-test'],'receipt.pdf'));const r=await context.run(u,()=>files.POST(new Request(base+'/api/sales/files',{method:'POST',headers:{origin:base},body:form})));const d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return {...d,meta};}
(async()=>{
 for(const u of [manager,staff,finance,viewer,warehouse,driver,transportManager])member(u);
 // Exercise the existing non-representative sales path; secured representatives have their own integration scenario.
 const create={kind:'reseller',name:'Rep A',phone:'02112345678',contact:'Sales contact',province:'تهران',city:'تهران',address:'Address',contractRef:'C1',active:true,ownerId:'staff',financeId:'finance'};
 a=(await op('agent',{...create,agentId:''},manager)).id;b=(await op('agent',{...create,name:'SECRET REP B',agentId:''},manager)).id;
 rep=actor('rep',['agent'],{salesAgentId:a});other=actor('other',['agent'],{salesAgentId:b});member(rep);member(other);
 assert.throws(()=>permissions.validatePermissions({...rep.permissions,finance:'read'}));assert.throws(()=>permissions.validatePermissions({...rep.permissions,read:['product']}));assert.throws(()=>permissions.validatePermissions({...rep.permissions,serviceRoles:['manager'],serviceDomains:['home']}));
 await op('terms',{revision:version(a),creditLimit:'100000',termDays:20},manager,403);await op('terms',{revision:version(a),creditLimit:'100000',termDays:20});
 sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('product','product',?,?)").run(JSON.stringify({name:'Device',model:'N1',code:'P1',status:'فعال'}),now);
 const call=(user,decision,fields={},status=200)=>op('cutover',{decision,revision:entity('cutover:'+a)?.revision||0,...fields},user,status);
 const input={asOf:today,orders:[{productId:'product',quantity:4,terms:'60 days',termDays:60,unitPrice:'500'}],purchases:[{productId:'product',quantity:85,amount:'25000'}],balances:[{kind:'debt',amount:'5000',due:past},{kind:'credit',amount:'200',due:''},{kind:'check',amount:'600',due:future}],guarantees:[{kind:'bank',reference:'ABC',amount:'9000',until:future}]};
 await call(rep,'submit',input,403);
 await call(staff,'draft',input);
 await call(staff,'submit',{...input,orders:[{...input.orders[0],unitPrice:'0'}]},400);
 await call(staff,'submit',{...input,orders:[input.orders[0],{...input.orders[0],unitPrice:'800'}]});
 await call(rep,'return',{notes:'test'});
 assert.equal((await get(rep)).cutovers.length,0);
 await call(staff,'submit',{...input,purchases:[...input.purchases,...input.purchases]},409);
 await call(staff,'submit',input);
 assert.equal((await get(other)).cutovers.length,0);
 assert.ok((await get(rep)).tasks.some(x=>x.title.includes('تطبیق سوابق')&&x.agentId===a));
 await call(rep,'return',{notes:'wrong balance'});
 await call(staff,'submit',input);
 await call(rep,'agree',{revision:1},409);
 await call(rep,'agree');
 assert.ok((await get(finance)).tasks.some(x=>x.title.includes('تطبیق سوابق')&&x.agentId===a));
 assert.equal((await get(rep)).cutovers[0].data.state,'finance');
 assert.equal((await balance()).debt,'0');
 await call(finance,'approve',{amount:'5000',side:'debt'},409);
 assert.equal(all('sales_invoice').length,0);
 await call(finance,'approve',{amount:'4800',side:'debt'});
 assert.equal((await balance()).debt,'4800');
 assert.equal((await balance()).overdue,'4800');
 assert.equal((await get(rep)).orders[0].data.lines[0].quantity,4);
 assert.equal((await get(rep)).reports.netSales,'0');
 assert.equal((await get(rep)).cutovers[0].data.state,'approved');
 const target=load('lib/sales-contract.ts').salesTargetProgress;
 const progress=start=>target({data:{agentId:a,start,end:future,productIds:[],basis:'units',tiers:[]}},[...all('sales_cutover'),...all('sales_invoice')],today).progress;
 assert.equal(progress('2000-01-01'),'85');assert.equal(progress(future),'0');
 await call(finance,'approve',{amount:'4800',side:'debt'},409);
 assert.equal(all('sales_invoice').length,1);

 const order=all('sales_order')[0];
 assert.equal(order.data.amount,'2000');
 for(let i=1;i<=4;i++){sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)").run('device'+i,JSON.stringify({code:'SN'+i,product:'product'}),now);seed('device'+i,'build',{state:'finished',receivedAt:now});sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,'finished',1000)").run('device'+i+'@finished','device'+i);}
 const move=(mode,args,user=warehouse,status=200)=>post(fulfillment,'/api/fulfillment',{id:crypto.randomUUID(),mode,...args},user,status);
 for(let i=0;i<2;i++){
  const deviceIds=['device'+(2*i+1),'device'+(2*i+2)];
  const saleId=(await move('reserve',{salesOrderId:order.id,productId:'product',count:2,deviceIds},staff)).body.id;
  await move('pack',{saleId,deviceIds,confirmed:true,senderName:'Factory',senderPhone:'02112345678',senderCity:'تهران',senderAddress:'Factory address',recipientCity:'تهران'});
  assert.equal((await balance()).debt,String(4800+i*1000));
  const args={saleId,deviceIds,carrierId:'driver',handedOver:true};
  const sent=await move('dispatch',args);
  await move('dispatch',sent.body);
  const invoice=entity(entity(saleId).data.invoiceId).data;
  assert.equal(invoice.amount,'1000');assert.equal(invoice.lines[0].quantity,2);
  assert.equal(invoice.installments[0].due,load('lib/duties.ts').addDay(invoice.day,60));
  assert.equal(all('sales_invoice').length,i+2);
  assert.equal((await balance()).debt,String(5800+i*1000));
  assert.equal(entity(order.id).data.invoicedQuantity,(i+1)*2);
 }
 const tracking=load('lib/representative-orders.ts').representativeOrders;
 const current=entity(order.id),acct=await balance(),delivered=[{state:'delivered',orderId:order.id,productId:'product',count:4}];
 const summary=tracking([current],[acct],delivered,'');
 assert.equal(summary.open.length,1);assert.equal(String(summary.balance),'2000');
 for(const inv of acct.invoices)if(inv.data.orderId===order.id)inv.remaining='0';
 assert.equal(tracking([current],[acct],delivered,'').history.length,1);
 assert.equal(progress('2000-01-01'),'89');
 assert.equal((await get(rep)).reports.netSales,'2000');
 console.log('PASS cutover, partial dispatch, retry and payment terms');
})().catch(e=>{console.error(e);process.exitCode=1});
