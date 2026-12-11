const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),{DatabaseSync}=require('node:sqlite'),root=path.resolve(__dirname,'..');
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
let beforeBatch;
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(ss){if(beforeBatch){const hook=beforeBatch;beforeBatch=null;hook();}sql.exec('BEGIN');try{for(const s of ss)await s.run();sql.exec('COMMIT');}catch(e){sql.exec('ROLLBACK');throw e;}}};
let user,training=false;class AccessError extends Error{constructor(m,s){super(m);this.status=s;}}
const auth={AccessError,requireAccess:async()=>user,session:async()=>user,checkOrigin:r=>{if(r.headers.get('origin')!=='https://test.local')throw new AccessError('origin',403)},accessResponse:e=>e instanceof AccessError?Response.json({error:e.message},{status:e.status}):null};
const objects=new Map(),bucket={async put(k,v){objects.set(k,new Uint8Array(v))},async get(k){const v=objects.get(k);return v?{arrayBuffer:async()=>v.buffer.slice(v.byteOffset,v.byteOffset+v.byteLength)}:null},async delete(k){objects.delete(k)}};
let smsFetch;
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:n=>{if(n==='cloudflare:workers')return {env:{}};const p=n.startsWith('@/')?path.resolve(root,n.slice(2)+'.ts'):n.startsWith('.')?path.resolve(path.dirname(file),n+'.ts'):'';if(p.replaceAll('\\','/').endsWith('/lib/storage.ts'))return {storage:()=>db};if(p.replaceAll('\\','/').endsWith('/lib/authorization.ts'))return auth;if(p.replaceAll('\\','/').endsWith('/lib/sms-panel.ts'))return {panelConfig:async()=>({apiKey:'test'})};if(p.replaceAll('\\','/').endsWith('/lib/training-context.ts'))return {trainingContext:{getStore:()=>training?{}:undefined}};if(p.replaceAll('\\','/').endsWith('/lib/firmware-storage.ts'))return {firmwareBucket:()=>bucket,boundedBody:async(r,max)=>{const v=new Uint8Array(await r.arrayBuffer());if(v.length>max)throw new AccessError('large',413);return v}};if(p.replaceAll('\\','/').endsWith('/lib/firmware.ts'))return {sha256:async v=>require('node:crypto').createHash('sha256').update(new Uint8Array(v)).digest('hex')};if(p)return load(p);return require(n)},Response,Request,URL,URLSearchParams,Date,Intl,Set,Map,Error,AbortSignal,fetch:(...args)=>smsFetch(...args),TextDecoder,TextEncoder,Uint8Array,crypto:globalThis.crypto,structuredClone,console},{filename:file});return exports;}

const domain=load('lib/accounting.ts'),contract=load('lib/accounting-contract.ts'),events=load('lib/economic-events.ts');
const admin={userId:'owner',name:'Owner',isAdmin:true,permissions:{}},clerk={userId:'clerk',name:'Accountant',isAdmin:false,permissions:{read:[],write:[],eventStages:[],roleAssignment:{roles:['finance']}}};
const now=new Date().toISOString(),body=(mode,extra={})=>({id:crypto.randomUUID(),confirmed:true,mode,...extra});
(async()=>{
sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)").run('supplier-1','supplier',JSON.stringify({name:'Supplier',active:true}),now,now);sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)").run('bank-1','treasury_account',JSON.stringify({title:'Bank',state:'active',currency:'IRR'}),now,now);
user=admin;await domain.accountingApply(admin,body('setup',{companyName:'Company',start:'2026-01-01'}));
const period=body('period',{title:'Period',start:'2026-01-01',end:'2026-12-31'});await domain.accountingApply(admin,period);
const seed=async(kind,payload,part=crypto.randomUUID())=>{const input={kind,sourceId:'ap-1',sourceVersion:1,operationId:crypto.randomUUID(),part,day:'2026-11-01',actor:'treasurer',payload:{currency:'IRR',partyId:'supplier-1',...payload}};await db.batch(events.economicStatements(db,input));return sql.prepare('SELECT * FROM economic_events WHERE source_key=?').get(kind+':'+input.operationId+':'+part);};
const advance=await seed('purchase_advance',{amount:'6000000',bankId:'bank-1'});
const ruleInput={kind:'purchase_advance',effective:'2026-01-01',postingMode:'automatic',sampleEventId:advance.id},rulePreview=await domain.accountingApply(admin,body('preview_rule',ruleInput));await domain.accountingApply(admin,body('rule',{...ruleInput,previewToken:rulePreview.previewToken}));
await domain.processEconomicEvent(admin,advance.id);await domain.processEconomicEvent(admin,advance.id);
assert.equal(sql.prepare('SELECT COUNT(*) n FROM accounting_journals').get().n,1);assert.equal(sql.prepare('SELECT state FROM accounting_journals').get().state,'posted');
assert.throws(()=>sql.exec("UPDATE accounting_lines SET debit='1'"),/IMMUTABLE/);assert.throws(()=>sql.exec('DELETE FROM economic_events'),/IMMUTABLE/);
const bad=await seed('purchase_receipt',{amount:'30000000',valueStatus:'unknown',ownershipConfirmed:false});const result=await domain.processEconomicEvent(admin,bad.id);assert.ok(result.exception);assert.equal(sql.prepare('SELECT state FROM economic_events WHERE id=?').get(bad.id).state,'exception');
const s=await domain.accountingSnapshot(),map=contract.defaultPostingAccounts;
for(const [kind,payload]of [
 ['purchase_receipt',{amount:'30000000',ownershipConfirmed:true,valueStatus:'provisional'}],
 ['purchase_invoice',{receipts:[{amount:'30000000'}]}],
 ['purchase_allocation',{amount:'6000000'}],['purchase_payment',{amount:'24000000',bankId:'bank-1'}],
 ['purchase_return',{amount:'6600000',disposition:'replacement'}],
 ['purchase_exchange',{amount:'8000000',creditAmount:'6600000',creditAccepted:true}],
 ['purchase_exchange',{amount:'5600000',creditAmount:'6600000',creditAccepted:true}],
 ['purchase_variance',{amount:'3000000',allocations:[{kind:'inventory',amount:'1200000'},{kind:'wip',amount:'900000'},{kind:'finished',amount:'600000'},{kind:'cogs',amount:'300000'}]}]
]){const lines=contract.eventLines(kind,{currency:'IRR',partyId:'supplier-1',...payload},map);const totals=contract.validatePosting(lines,s.accounts);assert.equal(totals.debit,totals.credit);}
assert.throws(()=>contract.eventLines('purchase_exchange',{currency:'IRR',partyId:'p',amount:'5',creditAmount:'6'},map),/اعتبار/);
const outsider={...admin,isAdmin:false,permissions:{salesAgentId:'rep',salesRoles:['agent'],financialRead:['accounting'],financialWrite:['accounting']}};await assert.rejects(()=>domain.accountingWorkspace(outsider),/دسترسی/);
training=true;await assert.rejects(()=>domain.accountingWorkspace(admin),/دسترسی/);training=false;
// Three typed detail slots, no cross-registry substitution.
const defs=[{kind:'party',required:true},{kind:'project',required:true},{kind:'asset',required:true}];
for(const [id,type]of [['project-1','build_project'],['asset-1','asset_item']])sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)").run(id,type,'{}',now,now);
const custom=body('create_account',{code:'1202',title:'Detailed advance',parentId:'account:12',level:'subsidiary',classification:'asset',details:defs});await domain.accountingApply(admin,custom);
const sample=await seed('purchase_advance',{amount:'10',bankId:'bank-1',projectId:'project-1',assetId:'asset-1'});
await domain.accountingApply(admin,body('end_rule',{ruleId:sql.prepare("SELECT id FROM accounting_rules WHERE kind='purchase_advance'").get().id,end:'2026-11-01'}));
await assert.rejects(()=>domain.accountingApply(admin,body('rule',{kind:'purchase_advance',effective:'2026-11-02',postingMode:'automatic',sampleEventId:sample.id,accounts:{advance:custom.id},detailSources:{advance:['bankId','projectId','assetId']}})),/تطبیق/);
const fake=await seed('purchase_payment',{amount:'5',bankId:'supplier-1'});await assert.rejects(()=>domain.accountingApply(admin,body('rule',{kind:'purchase_payment',effective:'2026-01-01',postingMode:'automatic',sampleEventId:fake.id})),/پیدا نشد/);
const reversedOp=crypto.randomUUID();await db.batch(await events.economicReversalStatements(db,{sourceId:'ap-1',operationId:reversedOp,actor:'owner',day:'2026-11-02',reason:'test',invoiceId:'none'}));
await db.batch(events.economicStatements(db,{kind:'reversal',sourceId:'ap-1',sourceVersion:2,operationId:crypto.randomUUID(),day:'2026-11-02',actor:'owner',payload:{originalEventId:advance.id,reason:'correction'}}));
const reversal=sql.prepare("SELECT id FROM economic_events WHERE kind='reversal'").get();await domain.processEconomicEvent(admin,reversal.id);await domain.processEconomicEvent(admin,reversal.id);assert.equal(sql.prepare('SELECT COUNT(*) n FROM accounting_journals WHERE reverses_id IS NOT NULL').get().n,1);
// Standard classification adds a balanced, dimensional draft without requiring a configured rule.
const standard=await seed('purchase_payment',{amount:'12',bankId:'bank-1',dimensions:{purchaseCase:'ap-1'}});
await domain.processEconomicEvent(admin,standard.id);
const draft=sql.prepare('SELECT * FROM accounting_journals WHERE event_id=?').get(standard.id);
assert.equal(draft.state,'draft');
assert.equal(draft.rule_id,null);
assert.equal(JSON.parse(draft.source).postingTemplate,'accounting-standard-v1');
for(const row of sql.prepare('SELECT dimensions FROM accounting_lines WHERE journal_id=?').all(draft.id)){
 assert.deepEqual(JSON.parse(row.dimensions),{party:'supplier-1',bankAccount:'bank-1',purchaseCase:'ap-1'});
}
await domain.accountingApply(admin,body('post_journal',{journalId:draft.id}));
assert.equal(sql.prepare('SELECT state FROM accounting_journals WHERE id=?').get(draft.id).state,'posted');
// Delivered sale, billed repair and actual SMS credit consumption use the same journal pipeline.
const insertEntity=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now);
insertEntity('customer-sales','sales_agent',{name:'Customer'});
insertEntity('sale-order','sales_order',{invoiceId:'sale-invoice'});
insertEntity('sale-invoice','sales_invoice',{agentId:'customer-sales',orderId:'sale-order',amount:'5000',lines:[{productId:'model-a',unitNet:'2500'}]});
const sales=load('lib/sale-accounting.ts'),shipment={id:'shipment',data:{productId:'model-a',salesOrderId:'sale-order',salesAgentId:'customer-sales'}};
assert.equal((await sales.saleDeliveryAccounting(db,{...shipment,data:{...shipment.data,deliveryMode:'consignment'}},'retained','2026-11-02','seller')).length,0);
await db.batch(await sales.saleDeliveryAccounting(db,shipment,'serial-a','2026-11-02','seller'));
await db.batch(await sales.saleDeliveryAccounting(db,shipment,'serial-a','2026-11-02','seller'));
const saleEvent='sale_revenue:sale-invoice:serial-a';
const journal=(eventId)=>sql.prepare('SELECT * FROM accounting_journals WHERE event_id=?').get(eventId);
const rowsFor=(eventId)=>sql.prepare('SELECT account_id,debit,credit FROM accounting_lines WHERE journal_id=? ORDER BY account_id').all(journal(eventId).id).map(Object.values);
await domain.processEconomicEvent(admin,saleEvent);
assert.deepEqual(rowsFor(saleEvent),[['account:1901','2500000000','0'],['account:4101','0','2500000000']]);
assert.equal(journal(saleEvent).state,'draft');
await domain.accountingApply(admin,body('post_journal',{journalId:journal(saleEvent).id}));
sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('serial-a','device',?,?)").run(JSON.stringify({code:'UNIT-A'}),now);
sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('serial-b','device',?,?)").run(JSON.stringify({code:'UNIT-B'}),now);
await db.batch(await sales.saleDeliveryAccounting(db,shipment,'serial-b','2026-11-02','seller'));
const secondSaleEvent='sale_revenue:sale-invoice:serial-b';
await domain.processEconomicEvent(admin,secondSaleEvent);
await domain.accountingApply(admin,body('post_journal',{journalId:journal(secondSaleEvent).id}));
const ledgerFor=accountId=>domain.accountingLedger(admin,new URLSearchParams({from:'2026-11-02',to:'2026-11-02',accountId}));
const revenueParent=sql.prepare("SELECT parent_id FROM accounting_accounts WHERE id='account:4101'").get().parent_id;
for(const account of ['account:4101',revenueParent]){
 const row=(await ledgerFor(account)).rows.find(row=>row.serial==='UNIT-A');
 assert.deepEqual(JSON.parse(JSON.stringify(row.buyer)),{name:'Customer',basis:'recorded-sale'});
}
const originalSalesJournal=journal(saleEvent),originalSalesRows=rowsFor(saleEvent);
insertEntity('phone-activation-device:test-sale','phone_activation_device',{serial:'UNIT-A',customer:{name:'Final buyer'}});
for(const account of ['account:4101',revenueParent]){
 const {rows}=await ledgerFor(account);
 const final=rows.find(row=>row.serial==='UNIT-A'),pending=rows.find(row=>row.serial==='UNIT-B');
 assert.deepEqual(JSON.parse(JSON.stringify(final.buyer)),{name:'Final buyer',basis:'activation'});
 assert.deepEqual(JSON.parse(JSON.stringify(pending.buyer)),{name:'Customer',basis:'recorded-sale'});
}
assert.deepEqual(journal(saleEvent),originalSalesJournal);
assert.deepEqual(rowsFor(saleEvent),originalSalesRows);

await db.batch(await sales.saleReturnAccounting(db,{id:'returned',revision:1,data:{invoiceId:'sale-invoice',deviceIds:['serial-a'],amount:'2500',agentId:'customer-sales'}},{offset:'1000',payable:'1500'},'seller','2026-11-03'));
const saleCredit='sale_credit:returned:sale-invoice';
await domain.processEconomicEvent(admin,saleCredit);
assert.deepEqual(rowsFor(saleCredit),[['account:1901','0','1000000000'],['account:2405','0','1500000000'],['account:4102','2500000000','0']]);
const repair=load('lib/repair-accounting.ts'),invoice={id:'repair-invoice',at:'2026-11-02T09:00:00Z',actor:'technician',partsRial:'400',laborRial:'600',totalRial:'1000'};
await db.batch(repair.repairAccounting(db,'repair-case',2,{repairInvoice:invoice,serial:'repair-serial'},'cashier',{id:'receipt-a',amountRial:'350',day:'2026-11-03',method:'card',reference:'ABC'}));
const repairBill='repair_revenue:repair-invoice:repair-case',repairReceipt='repair_receipt:receipt-a:repair-case';
assert.match((await domain.processEconomicEvent(admin,repairReceipt)).exception,/سند مبنا/);
await domain.processEconomicEvent(admin,repairBill);
assert.deepEqual(rowsFor(repairBill),[['account:1902','1000000000','0'],['account:4201','0','400000000'],['account:4202','0','600000000']]);
await domain.accountingApply(admin,body('post_journal',{journalId:journal(repairBill).id}));
await domain.processEconomicEvent(admin,repairReceipt);
assert.deepEqual(rowsFor(repairReceipt),[['account:1902','0','350000000'],['account:1903','350000000','0']]);
const sms=load('lib/sms-accounting.ts'),buyA={id:crypto.randomUUID(),day:'2026-10-25',units:'1.5',unitRial:'80',reference:'credit-1'};
const buyB={id:crypto.randomUUID(),day:'2026-10-26',units:'4',unitRial:'100',reference:'credit-2'};
await sms.registerSmsPurchase(admin,buyA);
assert.equal((await sms.registerSmsPurchase(admin,buyA)).repeated,true);
await sms.registerSmsPurchase(admin,buyB);
await assert.rejects(sms.registerSmsPurchase(admin,{...buyA,id:crypto.randomUUID()}),/قبلاً/);
smsFetch=async url=>{
 assert.match(url,/\/v1\/send\/archive/);
 const params=new URL(url).searchParams;
 assert.ok(Number(params.get('fromDate'))>0);
 return Response.json({status:1,data:[{messageId:1,sendDateTime:Math.floor(Date.parse('2026-10-27T09:00:00Z')/1000),cost:2}]});
};
const smsClose=await sms.closeSmsAccounting(admin);
const closed=(await sms.readSmsAccounting(admin)).periods.find(p=>p.id===smsClose.id);
assert.equal(closed.data.amount,'170');
assert.equal(closed.data.units,'2');
assert.equal(closed.data.count,1);
for(const purchase of [buyA,buyB]){
 const eventId='sms_purchase:'+purchase.id+':'+purchase.id;
 await domain.processEconomicEvent(admin,eventId);
 await domain.accountingApply({...admin,userId:'reviewer'},body('post_journal',{journalId:journal(eventId).id}));
}
const usageEvent='sms_consumption:'+smsClose.id+':'+smsClose.id;
await domain.processEconomicEvent(admin,usageEvent);
assert.deepEqual(rowsFor(usageEvent),[['account:1205','0','170000000'],['account:5501','170000000','0']]);
assert.equal(journal(usageEvent).state,'draft');
const valuation=load('lib/accounting-valuation.ts');const tx=(id,quantity,deviceId)=>({id,kind:'flow_build',payload:JSON.stringify({deviceId}),created:'2026-11-01',sequence:quantity});
const trace={batches:[{id:'root',quantity:10000,partCode:'A',unit:'each'}],orders:[],operations:[{id:'stock',kind:'flow_shelve',payload:'{}',created:'2026-10-31',sequence:1},tx('c1',1,'wip'),tx('c2',2,'finished'),tx('c3',3,'sold')],entries:[{operation_id:'stock',item_id:'root',warehouse:'quarantine',delta:-10000},{operation_id:'stock',item_id:'root',warehouse:'raw',delta:10000},...[[1,'wip',3000],[2,'finished',2000],[3,'sold',1000]].flatMap(([n,d,q])=>[{operation_id:'c'+n,item_id:'root',warehouse:'raw',delta:-q},...(d==='wip'?[]:[{operation_id:'c'+n,item_id:d,warehouse:'line_finished',delta:1000}])])],entities:[{id:'sold',type:'build',data:{state:'delivered',saleId:'sale'}},{id:'sale',type:'sale',data:{state:'delivered',deviceIds:['sold'],invoiceId:'invoice'}},{id:'invoice',type:'sales_invoice',data:{reference:'INV-1'}}]};
const allocations=valuation.traceReceiptValue(trace,'root','3000000');const sums=Object.fromEntries(allocations.map(a=>[a.kind,a.amount]));assert.equal(sums.inventory,'1200000');assert.equal(sums.wip,'900000');assert.equal(sums.finished,'600000');assert.equal(sums.cogs,'300000');
assert.throws(()=>valuation.traceReceiptValue({...trace,entities:trace.entities.filter(e=>e.type!=='sales_invoice')},'root','3000000'),/فاکتور/);
// SQL must reject moving a draft row into a posted journal and invalid updates.
const manual=body('manual',{day:'2026-11-03',description:'Manual source',reference:'M1',lines:[{accountId:'account:1301',debit:'1',credit:'0',details:[null,null,null],dimensions:{}},{accountId:'account:5102',debit:'0',credit:'1',details:[null,null,null],dimensions:{}}]});await domain.accountingApply(admin,manual);assert.throws(()=>sql.prepare('UPDATE accounting_lines SET journal_id=? WHERE journal_id=?').run('journal:'+advance.id,manual.id),/IMMUTABLE/);assert.throws(()=>sql.prepare("UPDATE accounting_lines SET debit='00',credit='0' WHERE journal_id=?").run(manual.id),/INVALID/);
// New detail positions are available to both manual and account-rule validation.
sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)").run('contract-5','business_contract',JSON.stringify({number:'LEASE-5'}),now,now);
const multi=body('create_account',{code:'5109',title:'Account with five detail positions',level:'subsidiary',classification:'expense',parentId:'account:51',
 details:[{kind:'party',required:true},{kind:null,required:false},{kind:null,required:false},{kind:'bank',required:true},{kind:'contract',required:true}]});
await domain.accountingApply(admin,multi);
const multiJournal={...manual,id:crypto.randomUUID(),lines:[{...manual.lines[0],accountId:multi.id,
 details:['supplier-1',null,null,'bank-1','contract-5']},manual.lines[1]]};
await assert.rejects(()=>domain.accountingApply(admin,{...multiJournal,lines:[{...multiJournal.lines[0],details:['supplier-1',null,null,'bank-1',null]},manual.lines[1]]}),/تفصیل اجباری/);
await assert.rejects(()=>domain.accountingApply(admin,{...multiJournal,lines:[{...multiJournal.lines[0],details:['supplier-1',null,null,'bank-1','supplier-1']},manual.lines[1]]}),/تفصیل 5/);
await domain.accountingApply(admin,multiJournal);
const multiLine=sql.prepare('SELECT id,details FROM accounting_lines WHERE journal_id=? AND account_id=?').get(multiJournal.id,multi.id);
assert.deepEqual(JSON.parse(multiLine.details),['supplier-1',null,null,'bank-1','contract-5']);
assert.throws(()=>sql.prepare("UPDATE accounting_lines SET details=json_set(details,'$[4]',123) WHERE id=?").run(multiLine.id),/INVALID_ACCOUNTING_LINE/);
assert.throws(()=>sql.prepare("UPDATE accounting_lines SET details=json_insert(details,'$[#]',NULL) WHERE id=?").run(multiLine.id),/INVALID_ACCOUNTING_LINE/);
assert.throws(()=>sql.prepare("UPDATE accounting_lines SET details=json_insert(details,'$[#]',NULL,'$[#]','some-contract') WHERE journal_id=? AND account_id='account:5102'").run(multiJournal.id),/INVALID_ACCOUNTING_LINE/);
assert.deepEqual(Array.from(contract.eventLines('purchase_advance',{currency:'IRR',amount:'1',partyId:'supplier-1',bankId:'bank-1',contractId:'contract-5'},
 {advance:multi.id,bank:'account:1101'},{advance:['partyId',null,null,'bankId','contractId']})[0].details),
 ['supplier-1',null,null,'bank-1','contract-5']);
const usedAccount=sql.prepare("SELECT * FROM accounting_accounts WHERE id='account:1301'").get();
const addOptional={accountId:usedAccount.id,revision:usedAccount.revision,title:usedAccount.title,
 details:[{kind:null,required:false},{kind:null,required:false},{kind:null,required:false},{kind:null,required:false},{kind:'contract',required:false}]};
await assert.rejects(()=>domain.accountingApply(admin,body('account',{...addOptional,details:addOptional.details.map((slot,i)=>i===4?{...slot,required:true}:slot)})),/اختیاری/);
await domain.accountingApply(admin,body('account',addOptional));
assert.equal(JSON.parse(sql.prepare("SELECT details FROM accounting_accounts WHERE id='account:1301'").get().details)[4].kind,'contract');
assert.equal(sql.prepare("SELECT json_extract(details,'$[4]') AS detail FROM accounting_lines WHERE journal_id=? AND account_id='account:1301'").get(manual.id).detail,null);
const beforeReset=sql.prepare('SELECT COUNT(*) n FROM accounting_journals').get().n;
// Posting pins the reviewed draft; concurrent refresh/cancellation cannot attach another plan.
sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,created,updated) VALUES(?,?,?,'finance','active',?,?,?,?)").run('clerk','clerk@test','Clerk','clerk',JSON.stringify(clerk.permissions),now,now);
beforeBatch=()=>sql.prepare("UPDATE accounting_journals SET source=json_set(source,'$.reference','concurrent-refresh') WHERE id=?").run(manual.id);await assert.rejects(()=>domain.accountingApply(clerk,body('post_journal',{journalId:manual.id})),/CHECK/);assert.equal(sql.prepare('SELECT state FROM accounting_journals WHERE id=?').get(manual.id).state,'draft');
beforeBatch=()=>sql.prepare("UPDATE accounting_journals SET state='cancelled' WHERE id=?").run(manual.id);await assert.rejects(()=>domain.accountingApply(clerk,body('post_journal',{journalId:manual.id})),/CHECK/);assert.equal(sql.prepare('SELECT state FROM accounting_journals WHERE id=?').get(manual.id).state,'cancelled');
// Delayed supplier acceptance never re-averages stock already dispatched out of the usable pool.
const transit={batches:[{id:'A',quantity:10000,partCode:'X',unit:'each'},{id:'B',quantity:5000,partCode:'X',unit:'each'}],orders:[],entities:[],operations:[{id:'rA',kind:'flow_shelve',payload:'{}',created:'1',sequence:1},{id:'ship',kind:'purchase_return_dispatch',payload:JSON.stringify({returnId:'return'}),created:'2',sequence:2},{id:'rB',kind:'flow_shelve',payload:'{}',created:'3',sequence:3},{id:'back',kind:'purchase_return_accept_return',payload:JSON.stringify({returnId:'return'}),created:'4',sequence:4}],entries:[{operation_id:'rA',item_id:'A',warehouse:'quarantine',delta:-10000},{operation_id:'rA',item_id:'A',warehouse:'raw',delta:10000},{operation_id:'ship',item_id:'A',warehouse:'raw',delta:-5000},{operation_id:'ship',item_id:'A',warehouse:'supplier_return:return',delta:5000},{operation_id:'rB',item_id:'B',warehouse:'quarantine',delta:-5000},{operation_id:'rB',item_id:'B',warehouse:'raw',delta:5000},{operation_id:'back',item_id:'A',warehouse:'supplier_return:return',delta:-5000}]};const held=valuation.traceReceiptValue(transit,'A','100');assert.equal(held.filter(a=>a.kind==='derecognized')[0].amount,'50');assert.equal(held.filter(a=>a.kind==='inventory')[0].amount,'50');assert.equal(valuation.traceReceiptValue(transit,'B','100').filter(a=>a.kind==='derecognized').length,0);
// A cancelled reversal draft must not consume the right to make a valid reversal.
const m2={...manual,id:crypto.randomUUID()};await domain.accountingApply(admin,m2);await domain.accountingApply(clerk,body('post_journal',{journalId:m2.id}));const rv1=body('reverse_journal',{journalId:m2.id,day:'2026-11-04',description:'Correction',reference:'R1'});await domain.accountingApply(admin,rv1);await domain.accountingApply(admin,body('cancel_draft',{journalId:rv1.id,description:'Wrong date'}));const rv2=body('reverse_journal',{journalId:m2.id,day:'2026-11-05',description:'Corrected reversal',reference:'R2'});await domain.accountingApply(admin,rv2);await domain.accountingApply(clerk,body('post_journal',{journalId:rv2.id}));assert.equal(sql.prepare("SELECT COUNT(*) n FROM accounting_journals WHERE reverses_id=? AND state='posted'").get(m2.id).n,1);
sql.prepare("UPDATE app_members SET status='inactive',revision=revision+1 WHERE id='clerk'").run();await assert.rejects(()=>domain.processEconomicEvent(clerk,bad.id),/غیرفعال/);await assert.rejects(()=>domain.accountingWorkspace(clerk),/غیرفعال/);
// Authorized reset cleanup is transactional and rolls back all FK changes.
sql.exec('BEGIN');sql.exec("UPDATE reset_control SET internal=1");const reset=load('lib/reset-contract.ts');for(const table of Object.keys(reset.resetTables))sql.exec('DELETE FROM '+table+' WHERE '+reset.resetWhere(table,'full'));sql.exec('ROLLBACK');assert.equal(sql.prepare('SELECT COUNT(*) n FROM accounting_journals').get().n,beforeReset+3);
console.log('Accounting: setup, periods, tested rules, balanced exact amounts, atomic outbox, immutable postings, retries, unknown values, external/training denial and reset rollback passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
