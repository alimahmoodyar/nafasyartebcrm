const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite'),root=path.resolve(__dirname,'..'),sql=new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
let beforeBatch,tail=Promise.resolve();
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return{results:sql.prepare(q).all(...args)}},async run(){return{meta:{changes:sql.prepare(q).run(...args).changes}}}}},batch(ss){const next=tail.then(async()=>{if(beforeBatch){const f=beforeBatch;beforeBatch=null;f();}sql.exec('BEGIN');try{const result=[];for(const s of ss)result.push(await s.run());sql.exec('COMMIT');return result;}catch(e){sql.exec('ROLLBACK');throw e;}});tail=next.catch(()=>{});return next;}};
const objects=new Map(),bucket={async put(k,b){const bytes=b instanceof ArrayBuffer?new Uint8Array(b):new Uint8Array(b.buffer,b.byteOffset||0,b.byteLength);objects.set(k,new Uint8Array(bytes));return{key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}:null},async delete(k){objects.delete(k)}};
const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket},cache={};
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return{env};if(n==='@/app/chatgpt-auth')return{getChatGPTUser:async()=>null};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,structuredClone,btoa,atob,Buffer,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}
const context=load('lib/mcp/context.ts').mcpActor,permissions=load('lib/permissions.ts'),sales=load('app/api/sales/route.ts'),files=load('app/api/sales/files/route.ts'),bank=load('app/api/sales/bank/route.ts'),contract=load('lib/sales-contract.ts');
const base='https://test.local',now=new Date().toISOString(),today=load('lib/duties.ts').dayAt(),past=load('lib/duties.ts').addDay(today,-30),yesterday=load('lib/duties.ts').addDay(today,-1),future=load('lib/duties.ts').addDay(today,30);
const actor=(id,p={})=>({userId:'local:'+id,email:id+'@example.com',name:id,isAdmin:false,permissions:{read:[],write:[],eventStages:[],...p}});
const admin={...actor('admin'),isAdmin:true,permissions:permissions.allPermissions},manager=actor('manager',{salesRoles:['manager']}),staff=actor('staff',{salesRoles:['staff']}),finance=actor('finance',{salesRoles:['finance']}),treasury=actor('treasury',{treasuryWorkflowRoles:['treasury']}),accountant=actor('accountant',{treasuryWorkflowRoles:['accountant']}),treasuryManager=actor('treasury-manager',{treasuryWorkflowRoles:['manager']}),generic=actor('generic',{finance:'write'}),rep=actor('rep',{salesRoles:['agent'],salesAgentId:'buyer-a'}),other=actor('other',{salesRoles:['agent'],salesAgentId:'buyer-b'});
function member(u){sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,revision,created,updated) VALUES(?,?,?,'test','active',NULL,?,1,?,?)").run(u.userId.slice(6),u.email,u.name,JSON.stringify(u.permissions),now,now);}
function seed(id,type,data){sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now);return id;}
function entity(id){const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return r?{...r,data:JSON.parse(r.data)}:null;}
function rows(type){return sql.prepare('SELECT * FROM flow_entities WHERE type=? ORDER BY created,id').all(type).map(r=>({...r,data:JSON.parse(r.data)}));}
const body=(mode,extra={})=>({id:crypto.randomUUID(),mode,confirmed:true,...extra});
const request=(path,b,origin=base)=>new Request(base+path,{method:b?'POST':'GET',headers:{origin,...(b?{'Content-Type':'application/json'}:{})},...(b?{body:JSON.stringify(b)}:{})});
async function post(api,path,b,u=finance,status=200){const r=await context.run(u,()=>api.POST(request(path,b))),d=await r.json();assert.equal(r.status,status,(b.mode||'POST')+': '+JSON.stringify(d));return d;}
const apply=(b,u=finance,status=200)=>post(bank,'/api/sales/bank',b,u,status);
async function importStatement(b,u=treasury,status=200){const result=await apply(b,u,status);if(status===200&&!result.repeated&&result.pendingReady>0){let more;do{more=await apply(body('reconcile'),u);}while(more.pendingReady>0);}return result;}
const get=async(u=finance,status=200)=>{const r=await context.run(u,()=>bank.GET(request('/api/sales/bank'))),d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;};
const account=agentId=>contract.salesAccounts(rows('sales_invoice').concat(rows('sales_payment'),rows('sales_allocation'),rows('sales_return')),agentId,today);
const cleared=()=>rows('sales_payment').filter(p=>p.data.state==='cleared');
const mapping=(lastRow)=>({firstRow:2,lastRow,unit:'IRR',amountMode:'split',dateMode:'text',columns:{day:0,bankId:1,reference:2,terminalCode:3,provider:4,kind:5,description:6,incoming:7,outgoing:8,amount:'',direction:''},inValue:'in',outValue:'out',posValues:'POS',transferValues:'TRANSFER'});
// A real, minimal XLSX file makes the persisted evidence and server-parsed rows testable.
function crc32(bytes){let n=0xffffffff;for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return(n^0xffffffff)>>>0;}
function zip(files){let offset=0;const local=[],central=[];for(const[name,content]of Object.entries(files)){const n=Buffer.from(name),b=Buffer.from(content),crc=crc32(b),h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt32LE(crc,14);h.writeUInt32LE(b.length,18);h.writeUInt32LE(b.length,22);h.writeUInt16LE(n.length,26);local.push(h,n,b);const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(b.length,20);c.writeUInt32LE(b.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);central.push(c,n);offset+=h.length+n.length+b.length;}const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,directory,end]);}
const xml=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function xlsx(grid){const cells=grid.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>'<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t>'+xml(v??'')+'</t></is></c>').join('')+'</row>').join('');return zip({'[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>','_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>','xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Bank" sheetId="1" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+cells+'</sheetData></worksheet>'});}
function bankRow(bankId,extra={}){return{bankId,day:today,direction:'in',amount:'500',reference:'REF-'+bankId,terminalCode:'00123456',provider:'PSP',kind:'pos',description:'Actual settled bank credit',...extra};}
function importBody(entries,extra={}){const grid=[['Date','Bank transaction','Reference','Terminal','Provider','Kind','Description','Incoming','Outgoing'],...entries.map(r=>[r.day,r.bankId,r.reference,r.terminalCode,r.provider,r.kind==='pos'?'POS':r.kind==='transfer'?'TRANSFER':'OTHER',r.description,r.direction==='in'?r.amount:'0',r.direction==='out'?r.amount:'0'])];return body('import',{accountId:'bank-a',filename:'actual-bank.xlsx',contentBase64:xlsx(grid).toString('base64'),mapping:mapping(grid.length),rows:entries,...extra});}
const terminal=(extra={})=>body('terminal',{revision:0,serial:'SER-'+(extra.terminalCode||'00123456'),handedDay:past,terminalCode:'00123456',provider:'PSP',accountId:'bank-a',agentId:'buyer-a',validFrom:past,validTo:'',active:true,notes:'Verified actual terminal ownership',...extra});
async function claim(agentId,reference,amount='400',receivingAccountId='bank-a',u=rep){const form=new FormData(),fileId=crypto.randomUUID();form.set('metadata',JSON.stringify({id:fileId,agentId,confirmed:true,title:'Actual payment receipt'}));form.set('file',new File(['%PDF-actual-receipt'],'receipt.pdf'));const r=await context.run(u,()=>files.POST(new Request(base+'/api/sales/files',{method:'POST',headers:{origin:base},body:form})));assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;const b=body('payment',{agentId,method:'bank',day:today,amount,bank:'Actual bank',reference,fileId:id,receivingAccountId,notes:'Payment claim with receipt'});await post(sales,'/api/sales',b,u);return b.id;}
async function verifyBankUI(){
 let states=[],index=0,catalog,requests=[];
 const jsx=(type,props)=>({type,props:props||{}}),react={useEffect(){},useState(initial){const at=index++;if(!Object.hasOwn(states,at))states[at]=typeof initial==='function'?initial():initial;return[states[at],v=>{states[at]=typeof v==='function'?v(states[at]):v;}];}};
 const fetchBank=async(url,options)=>{if(options){const payload=JSON.parse(options.body);requests.push(payload);return Response.json(payload.mode==='import'?{saved:true,pendingReady:26}:{saved:true,matched:requests.length===2?25:1,pendingReady:requests.length===2?1:0});}return Response.json(catalog);};
 const exports={},source=ts.transpileModule(fs.readFileSync(path.join(root,'components/trace/sales-bank-panel.tsx'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext(source,{exports,require:n=>{if(n==='@/lib/daily-form-request')return {dailyFormFetch:fetchBank};if(n==='react')return react;if(n==='react/jsx-runtime')return{jsx,jsxs:jsx,Fragment:'Fragment'};if(n==='@/lib/persian-date')return load('lib/persian-date.ts');if(n==='@/lib/sales-bank-import')return load('lib/sales-bank-import.ts');if(n==='@/lib/sales-bank-workbook')return load('lib/sales-bank-workbook.ts');if(n==='./service-payments-panel')return{ServicePaymentsPanel:'ServicePaymentsPanel'};if(n==='./refresh-button')return{RefreshButton:'RefreshButton'};if(n==='@/lib/sales-contract')return load('lib/sales-contract.ts');if(n==='./sales-pos-preview')return{SalesPosPreview:'SalesPosPreview'};if(n.endsWith('/dialog'))return Object.fromEntries(['Dialog','DialogContent','DialogTitle','DialogDescription'].map(k=>[k,k]));if(n==='./number-input')return{NumberInput:'NumberInput'};if(n==='./solar-date')return{SolarDate:'SolarDate'};throw Error('Unexpected UI dependency '+n);},crypto:globalThis.crypto,BigInt,Date,Intl,Object,Array,String,Number,Error,Uint8Array,btoa,fetch:fetchBank,window:{dispatchEvent(){}},Event},{filename:'sales-bank-panel.tsx'});
 const render=()=>{index=0;return exports.SalesBankPanel({});},walk=(tree,all=[])=>{if(Array.isArray(tree)){tree.forEach(t=>walk(t,all));return all;}if(tree&&typeof tree==='object'){if(tree.type==='Dialog'&&!tree.props.open)return all;all.push(tree);walk(tree.props.children,all);}return all;},textOf=t=>typeof t==='string'||typeof t==='number'?String(t):Array.isArray(t)?t.map(textOf).join(''):t&&typeof t==='object'?textOf(t.props.children):'';
 const init=roles=>{catalog={roles,canImport:roles.bank,accounts:[],agents:[],terminals:[],statements:[{id:'S',created:today,data:{filename:'PRIVATE_BANK.xlsx',rowCount:1}}],rows:[{id:'R',revision:1,data:{bankId:'PRIVATE_BANK_TRANSACTION',amount:'100',day:today,status:'matched'}}]};states=[catalog];requests=[];};
 init({manage:true,bank:false});let tree=render(),nodes=walk(tree);assert.ok(textOf(tree).includes('ثبت اتصال و تحویل امانی پوز'));assert.ok(!textOf(tree).includes('ثبت اکسل بانک / پوز'));assert.ok(!textOf(tree).includes('PRIVATE_BANK'));nodes.find(n=>n.type==='button'&&textOf(n)==='ثبت اتصال و تحویل امانی پوز').props.onClick();tree=render();assert.equal(states[5].revision,0,'New terminal form submits the required zero revision');assert.ok(walk(tree).some(n=>n.type==='SolarDate'&&n.props.label==='شروع ارتباط با این خریدار'));
 init({manage:false,bank:true});tree=render();nodes=walk(tree);assert.ok(!textOf(tree).includes('ثبت اتصال و تحویل امانی پوز'));assert.ok(textOf(tree).includes('ثبت اکسل بانک / پوز'));assert.ok(textOf(tree).includes('PRIVATE_BANK_TRANSACTION'));nodes.find(n=>n.type==='button'&&textOf(n)==='ثبت اکسل بانک / پوز').props.onClick();tree=render();nodes=walk(tree);assert.equal(nodes.find(n=>n.type==='button'&&n.props.type==='submit').props.disabled,true,'No bank import is submitted without checked preview and original file');
 const grid=[['Date','Id'],[today,'B1']];states[5]={...states[5],accountId:'bank-a',filename:'bank.xlsx'};states[6]=[{sheet:'Bank',data:grid}];states[8]=mapping(2);states[9]={rows:[bankRow('B1')],warnings:[]};states[10]=true;states[11]='UEsDBA==';tree=render();nodes=walk(tree);assert.equal(nodes.find(n=>n.type==='button'&&n.props.type==='submit').props.disabled,false);nodes.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});for(let i=0;i<5;i++)await Promise.resolve();await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(requests.map(r=>r.mode),['import','reconcile','reconcile'],'Import runs safe batches until all ready rows are reconciled');assert.ok(requests.every(r=>r.confirmed===true));assert.equal(new Set(requests.map(r=>r.id)).size,3);assert.equal(requests[0].sheet,'Bank');assert.equal(requests[0].contentBase64,'UEsDBA==');assert.equal(requests[0].mapping.firstRow,2);
 init({manage:false,bank:false});tree=render();assert.equal(walk(tree).filter(n=>n.type==='button').length,0);assert.ok(!textOf(tree).includes('PRIVATE_BANK'));
 init({manage:false,bank:true});render();states[4]='import';states[6]=[{sheet:'POS',data:[['sample']]}];states[9]={kind:'pos',rows:[],excluded:[],warnings:[],summary:{total:0,accounts:[],terminals:[],paid:'0',fee:'0',net:'0'}};states[10]=true;states[11]='UEsDBA==';tree=render();nodes=walk(tree);assert.equal(textOf(nodes.find(n=>n.type==='button'&&n.props.type==='submit')),'تأیید و بایگانی پوز');nodes.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(requests.map(r=>r.mode),['archive_pos'],'A POS report cannot start a bank reconciliation batch');assert.equal(nodes.find(n=>n.type==='input'&&n.props.type==='file').props.accept,'.xls,.xlsx');
 console.log('PASS bank UI: role-scoped actions/data, terminal date/revision, explicit preview confirmation and automatic reconciliation batches');
}

async function verifyWorkbookExtraction(tools,principal){
 const X=require('xlsx'),reader=load('lib/sales-bank-workbook.ts');
 const file=(grid,format='xlsx',pad=false)=>{const book=X.utils.book_new(),sheet=X.utils.aoa_to_sheet(grid);if(pad)sheet['!ref']='A1:IV20';X.utils.book_append_sheet(book,sheet,'Report');return {filename:'test-report.'+format,contentBase64:X.write(book,{type:'buffer',bookType:format==='xls'?'biff8':'xlsx'}).toString('base64'),sheet:'Report',profile:'auto',unit:'IRR'};};
 const bankHeader=['ردیف','شرح','تاریخ تراکنش','زمان تراکنش','مبلغ واریز','مبلغ برداشت','موجودی','شماره ارجاع','سریال چک/ شماره فیش','شعبه عامل'];
 const line1=[1,'Actual synthetic credit',today,'10:30:00',100,'',1100,'REPEATED','F1','B'],line2=[2,'Actual synthetic debit',today,'10:31:00','',20,1080,'REPEATED','F2','B'];
 const bankGrid=[['Statement metadata'],[],bankHeader,line1,line2];
 const legacy=file(bankGrid,'xls',true),modern=file(bankGrid),preview=(b,u=treasury,status=200)=>apply({...b,mode:'preview'},u,status);
 const beforePreview={entities:sql.prepare('SELECT count(*) n FROM flow_entities').get().n,operations:sql.prepare('SELECT count(*) n FROM inventory_operations').get().n,blobs:objects.size,payments:cleared().length};
 const legacyPreview=await preview(legacy),modernPreview=await preview(modern);assert.equal(legacyPreview.headerRow,3);assert.equal(legacyPreview.rows.length,2);assert.deepEqual(legacyPreview.rows,modernPreview.rows,'XLS and XLSX keep the same durable identity');assert.equal(new Set(legacyPreview.rows.map(r=>r.bankId)).size,2,'Repeated bank references are distinct when the actual transactions differ');
 const shifted=await preview(file([['Another metadata row'],...bankGrid.slice(0,3),[987,...line1.slice(1)],[988,...line2.slice(1)]]));assert.deepEqual(shifted.rows,legacyPreview.rows,'Header position and display row numbers cannot change bank identity');
 const toman=await preview({...legacy,unit:'IRT'});assert.equal(toman.rows[0].amount,'1000');assert.notEqual(toman.rows[0].bankId,legacyPreview.rows[0].bankId,'Currency choice participates in the identity and original-preview comparison');
 await preview({...legacy,unit:''},treasury,400);await preview({...legacy,sheet:'Absent'},treasury,400);await preview({...legacy,filename:'pretend.xlsx'},treasury,400);
 for(const u of [manager,staff,rep,generic,accountant])await preview(legacy,u,403);
 const originBad=await context.run(treasury,()=>bank.POST(request('/api/sales/bank',{...legacy,mode:'preview'},'https://other.local')));assert.equal(originBad.status,403);
 const posHeader=['شماره مرجع','سریال تراکنش','کد رهگیری','تاریخ تراکنش','زمان تراکنش','تاریخ مالی','تاریخ مالی(شمسی)','شماره شبا','وضعیت تراکنش','شرح وضعیت تراکنش','مبلغ اصلی','مبلغ پرداختی','شماره پایانه','کد سوئیچ','توضیحات','مبلغ کارمزد','مبلغ واریز پس از کسر کارمزد','شناسه پرداخت'];
 const posLine=(ref,iban='IR'+'1'.repeat(24))=>[ref,'S-'+ref,'00123','۱۴۰۵۰۷۱۵','12:00:00','2026/10/07','14050715',iban,'تراکنش موفق','تراکنش با موفقیت پذیرفته شده است',100,100,'00123456','SW','',5,95,'PAY-'+ref];
 const failed=posLine('FAILED');failed[8]='تراکنش ناموفق';failed[9]='Synthetic declined payment';const zero=posLine('ZERO');zero[10]=zero[11]=zero[15]=zero[16]=0;
 const posGrid=[posHeader,posLine('POS-1'),posLine('POS-2','IR'+'2'.repeat(24)),failed,zero],posFile=file(posGrid),posPreview=await preview(posFile);
 assert.equal(posPreview.kind,'pos');assert.equal(posPreview.rows.length,2);assert.equal(posPreview.excluded.length,2);assert.equal(posPreview.summary.accounts.length,2);assert.equal(posPreview.summary.paid,'200');assert.equal(posPreview.summary.fee,'10');assert.equal(posPreview.summary.net,'190');assert.equal(posPreview.rows[0].terminalCode,'00123456');assert.equal(posPreview.rows[0].day,'2026-10-07');assert.equal(posPreview.rows[0].financialDay,'2026-10-07');
 const incompletePOS=file(posGrid.map(r=>r.slice(0,16)));await preview(incompletePOS,treasury,400);await apply(body('import',{...incompletePOS,profile:'manual',mapping:mapping(2),accountId:'bank-a',rows:legacyPreview.rows}),treasury,400);
 const duplicatePOSHeader=[...posHeader,'وضعیت تراکنش'];await preview(file([duplicatePOSHeader,posLine('DUP-HEADER')]),treasury,400);
 assert.equal(posPreview.summary.groups[0].net,'95');assert.equal(posPreview.summary.groups[1].paid,'100');
 const badFee=posLine('BAD');badFee[16]=94;await preview(file([posHeader,badFee]),treasury,400);
 const unknownStatus=posLine('UNKNOWN');unknownStatus[8]='نامشخص';await preview(file([posHeader,unknownStatus]),treasury,400);
 const badIdentifier=posLine('9007199254740993');badIdentifier[0]={excelNumber:'9007199254740993'};await assert.rejects(()=>reader.extractBankReport([posHeader,badIdentifier],'IRR'),/شناسه/);
 await preview(file([posHeader,posLine('DUP-POS'),posLine('DUP-POS')]),treasury,400);
 assert.equal(reader.detectBankReport([['تاریخ تراکنش','توضیحات'],['not a known report']]).kind,'unknown');
 const duplicateHeaders=[...bankHeader];duplicateHeaders.push('مبلغ واریز');assert.equal(reader.detectBankReport([duplicateHeaders,line1]).kind,'unknown');
 await assert.rejects(()=>reader.extractBankReport([...bankGrid,Array.from(line1)],'IRR'),/مشابه/);
 const many=[bankHeader,...Array.from({length:501},(_,i)=>[i,'Synthetic',today,'10:00:00',1,0,i+1,'R'+i,'',''])];
 await assert.rejects(()=>reader.extractBankReport(many,'IRR'),/۵۰۰/);const batch=await reader.extractBankReport(many,'IRR',reader.detectBankReport(many),{firstRow:2,lastRow:501});assert.equal(batch.rows.length,500);
 const mcpPos=await tools.executeTool('preview_sales_bank_file',posFile,base,{...principal,scope:'read'});assert.deepEqual(mcpPos.rows,posPreview.rows);await assert.rejects(()=>tools.executeTool('preview_sales_bank_file',posFile,base,{user:manager,scope:'read',tokenId:null}));
 const policy=load('lib/assistant-policy.ts');assert.ok(policy.assistantReadNames.has('preview_sales_bank_file'));assert.equal(policy.actionSection('preview_sales_bank_file',{}),'sales-bank');
 assert.deepEqual({entities:sql.prepare('SELECT count(*) n FROM flow_entities').get().n,operations:sql.prepare('SELECT count(*) n FROM inventory_operations').get().n,blobs:objects.size,payments:cleared().length},beforePreview,'Preview does not persist private files or create financial side effects');
 const posCommit=body('import',{...posFile,accountId:'bank-a',rows:legacyPreview.rows});await apply(posCommit,treasury,400);
 // Attempting to disguise a detected POS report using manual bank mappings is also rejected.
 await apply({...posCommit,id:crypto.randomUUID(),profile:'manual',mapping:mapping(2)},treasury,400);
 const forged=body('import',{...legacy,accountId:'bank-b',rows:legacyPreview.rows.map(r=>({...r,amount:'999'}))});await apply(forged,treasury,409);
 const accepted=await apply(body('import',{...legacy,accountId:'bank-b',rows:legacyPreview.rows}),treasury);assert.equal(accepted.imported,2);assert.equal(accepted.matched,0,'Reading/importing an account statement does not execute reconciliation itself');
 const repeated=await apply(body('import',{...modern,accountId:'bank-b',rows:modernPreview.rows}),treasury);assert.equal(repeated.imported,0);assert.equal(repeated.skipped,2,'Overlapping XLS/XLSX exports cannot create duplicate bank rows');
 const statement=rows('sales_bank_statement').find(r=>r.data.filename==='test-report.xls');assert.ok(statement.data.objectKey.endsWith('.xls'));assert.ok(objects.has(statement.data.objectKey));
 const addDay=load('lib/duties.ts').addDay,first=addDay(today,-3),middle=addDay(today,-2),last=yesterday;
 const iban='IR'+'1'.repeat(24);
 seed('coverage-bank','treasury_account',{title:'Coverage Bank',kind:'bank',state:'active',currency:'IRR',iban});
 const coverageTerminal=terminal({accountId:'coverage-bank',agentId:'buyer-b',validFrom:first,handedDay:first,serial:'SER-00123456-COVERAGE'});
 await apply(coverageTerminal,finance);
 const empty=(kind,from,to)=>body(kind==='pos'?'archive_pos':'import',{...file([kind==='pos'?posHeader:bankHeader]),accountId:'coverage-bank',coverageFrom:from,coverageTo:to,emptyStatement:true,rows:[]});
 await apply(empty('bank',first,first),treasury);
 await apply(empty('bank',last,last),treasury);
 const findCoverage=async()=>(await get(treasury)).coverage.find(a=>a.accountId==='coverage-bank');
 let coverage=await findCoverage();
 assert.deepEqual(coverage.missing,[{from:middle,to:middle}]);
 assert.deepEqual(coverage.pos.missing,[{from:first,to:last}]);
 const openGaps=()=>sql.prepare("SELECT data FROM duty_runs WHERE id LIKE 'treasury:coverage-bank:bank-gap:%' AND state='open'").all().map(t=>JSON.parse(t.data).sourceId);
 assert.ok(openGaps().includes('sales-bank-gap:coverage-bank:'+middle+':bank'));
 assert.ok(openGaps().includes('sales-bank-gap:coverage-bank:'+middle+':pos'));
 const blobCount=objects.size;
 const full=await apply(empty('bank',first,last),treasury);
 assert.equal(full.archived,true);
 assert.deepEqual(entity(full.id).data.newCoverage,[{from:middle,to:middle}]);
 assert.equal(objects.size,blobCount,'Identical original bytes need only one private object per account and source');
 assert.equal((await apply(empty('bank',first,last),treasury)).archived,false);
 assert.ok(!openGaps().includes('sales-bank-gap:coverage-bank:'+middle+':bank'));
 const actualPos=posLine('EXACT-POS');actualPos[3]=actualPos[5]=actualPos[6]=middle;
 const posBytes=file([posHeader,actualPos]);
 const fields={...posBytes,accountId:'coverage-bank',coverageFrom:middle,coverageTo:middle};
 const posRows=(await preview(fields)).rows,priorCredits=cleared().length;
 await apply(body('archive_pos',{...fields,rows:posRows}),finance,403);
 const archived=await apply(body('archive_pos',{...fields,rows:posRows}),treasury);
 assert.equal(archived.imported,1);
 assert.equal((await apply(body('archive_pos',{...fields,rows:posRows}),treasury)).archived,false);
 assert.equal(cleared().length,priorCredits,'A POS report never creates bank credit');
 coverage=await findCoverage();
 assert.deepEqual(coverage.pos.missing,[{from:first,to:first},{from:last,to:last}]);
 const response=await context.run(treasury,()=>bank.GET(request('/api/sales/bank?statement='+archived.id)));
 assert.equal(response.status,200);assert.equal(Buffer.from(await response.arrayBuffer()).toString('base64'),posBytes.contentBase64);
 const denied=await context.run(rep,()=>bank.GET(request('/api/sales/bank?statement='+archived.id)));
 assert.equal(denied.status,403);
 await apply(empty('pos',first,last),treasury);
 assert.deepEqual((await findCoverage()).pos.missing,[]);
 assert.deepEqual(openGaps(),[]);
 console.log('PASS bank and POS coverage: independently missing days, no-transaction days, original archive and overlapping imports');
 const reset=load('lib/reset-contract.ts');assert.ok(sql.prepare('SELECT count(*) n FROM flow_entities WHERE '+reset.resetWhere('flow_entities','operations')+' AND id=?').get(statement.id).n);
 console.log('PASS bank workbook extraction: XLS/XLSX parity, metadata bounds, stable cross-format identity, explicit units, POS exclusions/fees/accounts, unknown-status and precision guards, read-only HTTP/MCP permissions, source tampering and duplicate import prevention');
}


(async()=>{
 const parser=load('lib/sales-bank-import.ts').parseSalesBankRows;
 const header=['Date','Bank transaction','Reference','Terminal','Provider','Kind','Description','Incoming','Outgoing'];
 let parsed=parser([header,['۱۴۰۵/۰۷/۱۹','000123','000456','00123456','PSP','POS','Exact grouped value','۱٬۲۳۴','0']],{...mapping(2),unit:'IRT'});
 assert.equal(parsed.rows[0].amount,'12340');assert.equal(parsed.rows[0].day,'2026-10-11');assert.equal(parsed.rows[0].bankId,'000123');assert.equal(parsed.rows[0].terminalCode,'00123456');
 parsed=parser([header,[today,{excelNumber:'123'},456,'00123456','PSP','POS','Raw numeric precision',{excelNumber:'999999999999999'},'0']],mapping(2));assert.equal(parsed.rows[0].amount,'999999999999999');assert.equal(parsed.warnings.length,2);
 const invalidGrid=(edit)=>{const record=[today,'ID','REF','00123456','PSP','POS','Description','500','0'];edit(record);return[header,record];};
 for(const [edit,pattern]of[[r=>r[1]={excelNumber:'999999999999999999'},/شناسه/],[r=>r[7]=9007199254740992,/دقیق/],[r=>r[7]='1,23',/مبلغ/],[r=>r[7]='100.5',/مبلغ/],[r=>r[8]='1',/دقیقاً/],[r=>r[7]='0',/دقیقاً/],[r=>r[0]='2026-02-30',/تاریخ/],[r=>r[0]=46200,/تاریخ/]])assert.throws(()=>parser(invalidGrid(edit),mapping(2)),pattern);
 parsed=parser([header,[46200,'ID','REF','','','TRANSFER','Excel date','1','0']],{...mapping(2),dateMode:'excel1900'});assert.ok(/^2026-/.test(parsed.rows[0].day));
 assert.throws(()=>parser(invalidGrid(()=>{}),{...mapping(2),posValues:'SAME',transferValues:'SAME'}),/نباید یکسان/);
 console.log('PASS bank import parser: Persian dates/digits, terminal leading zeros, exact Excel numbers, explicit units/date systems, numeric-identifier warnings and invalid/ambiguous amount rejection');
 await verifyBankUI();
 for(const u of [manager,staff,finance,treasury,accountant,treasuryManager,generic,rep,other])member(u);
 for(const[id,name]of[['buyer-a','Buyer A'],['buyer-b','PRIVATE OTHER BUYER']])seed(id,'sales_agent',{name,kind:'representative',active:true,ownerId:'staff',financeId:'finance',managerId:'manager',creditLimit:'1000000',termDays:30});
 for(const id of ['bank-a','bank-b'])seed(id,'treasury_account',{title:'Company '+id,number:'PRIVATE BANK NUMBER '+id,currency:'IRR',kind:'bank',opening:'0',openingDay:past,state:'active'});
 for(const [id,patch]of [['bank-inactive',{state:'review'}],['bank-usd',{currency:'USD'}],['cash-account',{kind:'cash'}]])seed(id,'treasury_account',{title:id,number:'NONRECEIVING-'+id,currency:'IRR',kind:'bank',opening:'999',openingDay:past,state:'active',...patch});
 const assign=body('receiving_accounts',{agentId:'buyer-a',revision:1,receivingAccountIds:['bank-a']});
 await apply(assign,manager,403);
 await apply({...assign,receivingAccountIds:['bank-a','bank-b','bank-inactive']},finance,400);
 await apply({...assign,receivingAccountIds:['bank-a','bank-a']},finance,400);
 await apply(assign,finance);
 assert.equal((await apply(assign,finance)).repeated,true);
 assert.deepEqual(entity('buyer-a').data.receivingAccountIds,['bank-a']);
 await apply(body('receiving_accounts',{agentId:'buyer-b',revision:1,receivingAccountIds:['bank-b']}),finance);
 seed('invoice-a','sales_invoice',{agentId:'buyer-a',reference:'INVOICE-A',day:past,amount:'300',installments:[{id:'cash',kind:'cash',due:past,amount:'300'}]});
 seed('invoice-b','sales_invoice',{agentId:'buyer-b',reference:'INVOICE-B',day:past,amount:'500',installments:[{id:'cash',kind:'cash',due:past,amount:'500'}]});
 // The standalone entry point is available to treasury without granting the sales pipeline.
 const navigation=load('lib/navigation-access.ts'),policy=load('lib/assistant-policy.ts');
 for(const u of [admin,manager,finance,treasury])assert.equal(navigation.canOpenSection(u,'sales-bank'),true,u.name+' opens bank workspace');
 for(const u of [staff,rep,other,generic,accountant,treasuryManager,actor('external-service',{serviceAgentId:'service',salesRoles:['finance'],treasuryWorkflowRoles:['treasury']}),{...admin,permissions:{...admin.permissions,hospitalCenterId:'hospital'}}])assert.equal(navigation.canOpenSection(u,'sales-bank'),false,u.name+' must not receive the bank icon');
 for(const section of ['sales','costing','finance-control'])assert.equal(navigation.canOpenSection(treasury,section),false,'Treasury bank access does not broaden '+section);
 assert.equal(policy.actionSection('sales_bank_apply',{mode:'terminal'}),'sales-bank');assert.equal(policy.actionSection('get_sales_bank',{}),'sales-bank');assert.ok(policy.assistantReadNames.has('get_sales_bank'));assert.ok(policy.assistantWriteNames.has('sales_bank_apply'));assert.equal(policy.sectionTitles['sales-bank'],'پوز و تطبیق دریافت‌ها');
 const salesResponse=await context.run(rep,()=>sales.GET(request('/api/sales')));assert.equal(salesResponse.status,200);const ownSales=await salesResponse.json();assert.deepEqual(ownSales.receivingAccounts.map(a=>a.id),['bank-a']);assert.ok(ownSales.receivingAccounts.every(a=>Object.keys(a).sort().join(',')==='currency,id,number,revision,title'),'Claim form receives only destination identity, not bank balance or statements');assert.ok(!JSON.stringify(ownSales).includes('PRIVATE OTHER BUYER'));
 // Least privilege is evaluated against active stored roles, not generic finance flags.
 for(const u of [rep,other,staff,generic,accountant,treasuryManager]){await get(u,403);await importStatement(importBody([bankRow('DENIED')]),u,403);}
 await get(treasury);const limited=await get(manager);assert.ok(!JSON.stringify(limited).includes('PRIVATE BANK NUMBER'));assert.equal((limited.rows||[]).length,0);
 await importStatement(importBody([bankRow('MANAGER-DENIED')]),manager,403);
 const t=terminal();await apply(t,manager,403);await apply(t,finance);assert.equal(entity(t.id).data.terminalCode,'00123456','Terminal identifiers retain leading zeros');
 await apply(terminal({agentId:'buyer-b'}),finance,409);
 const previewTamper=importBody([bankRow('TAMPERED')]);previewTamper.rows[0].amount='900';await apply(previewTamper,treasury,409);assert.equal(rows('sales_bank_row').length,0,'A modified preview cannot substitute rows not present in the retained original');
 await apply(importBody([bankRow('NO-XLSX')],{contentBase64:Buffer.from('not an Excel file').toString('base64')}),treasury,400);await apply(importBody([bankRow('BROKEN-XLSX')],{contentBase64:Buffer.from('PK\x03\x04invalid').toString('base64')}),treasury,400);await apply(importBody([bankRow('FUTURE-BANK',{day:future})]),treasury,400);await apply(importBody([bankRow('DUP'),bankRow('DUP')]),treasury,409);assert.equal(objects.size,0,'Rejected original/preview does not leave an accepted bank statement');
 const pos=bankRow('POS-001'),posImport=importBody([pos]);const imported=await importStatement(posImport,treasury);assert.equal(imported.imported,1);assert.equal(cleared().length,1,'POS import credits one actual bank settlement');
 assert.equal(account('buyer-a').debt,'0');assert.equal(account('buyer-a').credit,'200','Overpayment stays as unapplied buyer credit');assert.equal(account('buyer-b').debt,'500');
 const payment=cleared()[0],allocations=rows('sales_allocation');assert.equal(payment.data.agentId,'buyer-a');assert.equal(payment.data.amount,'500');assert.equal(allocations.length,1);assert.equal(allocations[0].data.amount,'300');assert.equal(allocations[0].data.creditId,payment.id);assert.ok(payment.data.financialEvents?.length,'Automatic clearance has a financial audit event');
 const repeated=await importStatement(posImport,treasury);assert.equal(repeated.repeated,true);assert.equal(cleared().length,1);
 const overlap=await importStatement(importBody([pos]),treasury);assert.equal(overlap.skipped,1);assert.equal(cleared().length,1);
 await importStatement(importBody([bankRow('POS-001',{amount:'501'})]),treasury,409);assert.equal(cleared().length,1,'Conflicting identity cannot alter a credited settlement');
 const priorCount=rows('sales_payment').length;await importStatement(importBody([bankRow('UNKNOWN',{terminalCode:'UNKNOWN'}),bankRow('UNMATCHED-TRANSFER',{kind:'transfer',terminalCode:'',provider:'',reference:'NOT-CLAIMED',amount:'400'})]),treasury);assert.equal(rows('sales_payment').length,priorCount,'Unknown terminals and transfers with no claim stay unresolved');
 // Exact account + reference + amount + date are needed; a receipt is optional.
 const claimId=await claim('buyer-a','CLAIM-001');assert.equal(entity(claimId).data.bank,'Company bank-a');await importStatement(importBody([bankRow('WRONG-REF',{kind:'transfer',terminalCode:'',provider:'',reference:'CLAIM-OTHER',amount:'400'})]),treasury);assert.equal(entity(claimId).data.state,'pending');
 const claimData=entity(claimId).data,claimCount=rows('sales_payment').length;
 await post(sales,'/api/sales',body('payment',{agentId:'buyer-a',method:'bank',day:today,amount:'400',bank:'Different user-written bank label',reference:'CLAIM-001',fileId:claimData.fileId,receivingAccountId:'bank-a'}),rep,409);assert.equal(rows('sales_payment').length,claimCount,'Changing the typed bank label cannot evade destination-account transaction uniqueness');
 for(const accountId of ['bank-b','bank-inactive','bank-usd','cash-account','missing-bank'])await post(sales,'/api/sales',body('payment',{agentId:'buyer-a',method:'bank',day:today,amount:'400',bank:'Actual bank',reference:'INVALID-DESTINATION-'+accountId,fileId:claimData.fileId,receivingAccountId:accountId}),rep,400);
 await importStatement(importBody([bankRow('WRONG-ACCOUNT',{kind:'transfer',terminalCode:'',provider:'',reference:'CLAIM-001',amount:'400'})],{accountId:'bank-b'}),treasury);assert.equal(entity(claimId).data.state,'pending');
 const paymentsBefore=rows('sales_payment').length;await importStatement(importBody([bankRow('CLAIM-BANK-001',{kind:'transfer',terminalCode:'',provider:'',reference:'CLAIM-001',amount:'400'})]),treasury);assert.equal(entity(claimId).data.state,'cleared');assert.equal(rows('sales_payment').length,paymentsBefore,'Matching verifies the claimed payment instead of creating a second credit');
 for(const linked of [payment,entity(claimId)])for(const mode of ['payment_review','payment_reverse'])await post(sales,'/api/sales',body(mode,{agentId:'buyer-a',paymentId:linked.id,revision:entity(linked.id).revision,approved:true,notes:'Attempt to bypass bank reconciliation'}),finance,mode==='payment_review'?409:400);
 assert.equal(entity(payment.id).data.state,'cleared');assert.equal(entity(claimId).data.state,'cleared');assert.equal((await get()).rows.find(r=>r.data.bankId==='POS-001').data.status,'matched','Manual sales review cannot detach the bank evidence or bypass its reversal history');
 const beforeMissingDestination=rows('sales_payment').length;await post(sales,'/api/sales',body('payment',{agentId:'buyer-a',method:'bank',day:today,amount:'500',bank:'Another typed bank label',reference:'NO-RECEIVING-ACCOUNT',fileId:claimData.fileId}),rep,400);assert.equal(rows('sales_payment').length,beforeMissingDestination,'A new bank claim must choose an approved destination when company bank accounts exist');
 seed('legacy-manual-duplicate','sales_payment',{agentId:'buyer-a',method:'bank',state:'pending',day:today,amount:payment.data.amount,reference:payment.data.reference,normalizedReference:payment.data.normalizedReference,bank:'Different legacy typed bank',normalizedBank:'differentlegacytypedbank',fileId:claimData.fileId,receivingAccountId:''});
 await post(sales,'/api/sales',body('payment_review',{agentId:'buyer-a',paymentId:'legacy-manual-duplicate',revision:1,approved:true,notes:'Legacy destination is missing; must not duplicate actual POS settlement'}),finance,409);assert.equal(entity('legacy-manual-duplicate').data.state,'pending');assert.equal(entity(payment.id).data.state,'cleared','Legacy unknown destination and a different bank label cannot duplicate a bank-linked clearance');
 // Future/expired mappings are evaluated on the bank transaction day, not today.
 await apply(terminal({terminalCode:'FUTURE',validFrom:future}),finance);await apply(terminal({terminalCode:'EXPIRED',validTo:yesterday}),finance);
 const protectedCount=cleared().length;await importStatement(importBody([bankRow('FUTURE-ROW',{terminalCode:'FUTURE'}),bankRow('EXPIRED-ROW',{terminalCode:'EXPIRED'}),bankRow('OUTGOING',{direction:'out'})]),treasury);assert.equal(cleared().length,protectedCount,'Outflows and temporally invalid terminals never credit a buyer');
 // A legacy ambiguous mapping never guesses ownership; every conflicting row remains queued.
 seed(crypto.randomUUID(),'sales_bank_terminal',{...entity(t.id).data,agentId:'buyer-b'});
 await importStatement(importBody([bankRow('AMBIGUOUS-TERMINAL')]),treasury);assert.equal(cleared().length,protectedCount);
 const view=await get();assert.ok(!JSON.stringify(view).includes('objectKey'),'Private R2 keys are not disclosed by the catalog');assert.ok(objects.size>0,'Original bank file is retained as private evidence');
 const amb=view.rows.find(r=>r.data.bankId==='AMBIGUOUS-TERMINAL');assert.ok(amb);assert.notEqual(amb.assessment.status,'ready');
 // Explicit reconciliation can process a previously unknown terminal exactly once under a race.
 await apply(terminal({terminalCode:'UNKNOWN'}),finance);
 const unknown=(await get()).rows.find(r=>r.data.bankId==='UNKNOWN');const race=await Promise.all([1,2].map(()=>context.run(treasury,()=>bank.POST(request('/api/sales/bank',body('reconcile',{rowIds:[unknown.id]}))))));const raceBodies=await Promise.all(race.map(r=>r.json()));assert.ok(race.every(r=>[200,409].includes(r.status)),JSON.stringify(raceBodies));assert.equal(cleared().length,protectedCount+1,'Concurrent reconcile creates one credit effect');
 const countsAfterRace=rows('sales_payment').length;await apply(body('reconcile',{rowIds:[unknown.id]}),treasury);assert.equal(rows('sales_payment').length,countsAfterRace);
 // Ambiguous old claims and duplicate bank evidence must never create a second buyer credit.
 seed('legacy-no-account','sales_payment',{agentId:'buyer-a',method:'bank',state:'pending',reference:'LEGACY-REF',day:today,amount:'70',fileId:'legacy-proof'});
 const ambiguousClaimsBefore=cleared().length;await importStatement(importBody([bankRow('LEGACY-POS',{terminalCode:'UNKNOWN',amount:'70',reference:'LEGACY-REF'})]),treasury);assert.equal(cleared().length,ambiguousClaimsBefore);
 for(const id of ['duplicate-claim-a','duplicate-claim-b'])seed(id,'sales_payment',{agentId:'buyer-a',method:'bank',state:'pending',reference:'DUPLICATE-CLAIM',receivingAccountId:'bank-a',day:today,amount:'71',fileId:'legacy-proof'});
 await importStatement(importBody([bankRow('DUPLICATE-CLAIM-BANK',{kind:'transfer',terminalCode:'',provider:'',amount:'71',reference:'DUPLICATE-CLAIM'})]),treasury);assert.equal(cleared().length,ambiguousClaimsBefore);
 const cloneClaim=await claim('buyer-a','CLONE-CLAIM','73');await importStatement(importBody(['CLONE-BANK-A','CLONE-BANK-B'].map(id=>bankRow(id,{kind:'transfer',terminalCode:'',provider:'',amount:'73',reference:'CLONE-CLAIM'}))),treasury);assert.equal(entity(cloneClaim).data.state,'pending');assert.equal(cleared().length,ambiguousClaimsBefore);
 // A reused bank reference stays ambiguous even when the amount and day differ.
 const reusedRefRows=[bankRow('REF-CONFLICT-A',{terminalCode:'UNKNOWN',reference:'SAME-ACCOUNT-REFERENCE',amount:'75'}),bankRow('REF-CONFLICT-B',{terminalCode:'UNKNOWN',reference:'SAME-ACCOUNT-REFERENCE',amount:'76',day:yesterday})];
 const refConflict=await apply(importBody(reusedRefRows),treasury);assert.equal(refConflict.pendingReady,0);await apply(body('reconcile'),treasury);assert.equal(cleared().length,ambiguousClaimsBefore,'Different amount/day does not make a reused account reference safe');
 const refAssessments=(await get()).rows.filter(r=>reusedRefRows.some(x=>x.bankId===r.data.bankId));assert.equal(refAssessments.length,2);assert.ok(refAssessments.every(r=>r.assessment.status==='ambiguous'&&r.assessment.reason.includes('شماره پیگیری')));
 seed('legacy-other-buyer','sales_payment',{agentId:'buyer-b',method:'bank',state:'pending',reference:'LEGACY-OTHER-BUYER',day:today,amount:'74',fileId:'legacy-proof'});
 const legacyOther=await apply(importBody([bankRow('LEGACY-OTHER-POS',{terminalCode:'UNKNOWN',reference:'LEGACY-OTHER-BUYER',amount:'74'})]),treasury);assert.equal(legacyOther.pendingReady,0);await apply(body('reconcile'),treasury);assert.equal(cleared().length,ambiguousClaimsBefore,'An exact legacy payment lacking destination identity blocks POS credit even for another buyer');assert.equal(entity('legacy-other-buyer').data.state,'pending');
 // Reversal reopens invoice debt, preserves immutable evidence/history, and cannot be reapproved by reimport.
 const posRecord=(await get()).rows.find(r=>r.data.bankId==='POS-001');await apply(body('reverse',{rowId:posRecord.id,revision:posRecord.revision,reason:'Bank corrected original settled credit'}),finance);
 assert.equal(entity(payment.id).data.state,'reversed');assert.equal(entity(payment.id).data.financialEvents.reduce((n,e)=>n+BigInt(e.delta),0n),0n);
 assert.equal(account('buyer-a').debt,'300','Reversed credit allocations no longer settle the invoice');
 const clearedAfterReverse=cleared().length;await importStatement(importBody([pos]),treasury);await apply(body('reconcile',{rowIds:[posRecord.id]}),treasury);assert.equal(cleared().length,clearedAfterReverse,'Reversed bank row cannot be approved again');
 // Reconciliation deliberately caps one transaction, with truthful continuation counts.
 await apply(terminal({terminalCode:'BULK',agentId:'buyer-b'}),finance);
 const bulkEntries=Array.from({length:26},(_,i)=>bankRow('BULK-'+i,{terminalCode:'BULK',amount:'1'})),bulkRequest=importBody(bulkEntries),bulk=await apply(bulkRequest,treasury);assert.equal(bulk.imported,26);assert.equal(bulk.pendingReady,26);
 const retryImport=await apply(bulkRequest,treasury);assert.equal(retryImport.repeated,true);assert.equal(retryImport.matched,0);assert.equal(retryImport.reconciled,0);assert.equal(retryImport.pendingReady,26,'Retry after a lost import response advertises remaining work without counting another credit');
 const chunkRequest=body('reconcile'),chunk=await apply(chunkRequest,treasury);assert.equal(chunk.matched,25);assert.equal(chunk.pendingReady,1);assert.equal(account('buyer-b').debt,'475');
 const retryChunk=await apply(chunkRequest,treasury);assert.equal(retryChunk.repeated,true);assert.equal(retryChunk.matched,0);assert.equal(retryChunk.reconciled,0);assert.equal(retryChunk.pendingReady,1);assert.equal(account('buyer-b').debt,'475','Lost reconciliation response can resume without repeating its financial effect');
 const restRequest=body('reconcile'),rest=await apply(restRequest,treasury);assert.equal(rest.matched,1);assert.equal(rest.pendingReady,0);assert.equal(account('buyer-b').debt,'474');assert.equal(cleared().filter(p=>p.data.agentId==='buyer-b').length,26);
 const retryRest=await apply(restRequest,treasury);assert.equal(retryRest.pendingReady,0);assert.equal(retryRest.matched,0);assert.equal(retryRest.reconciled,0);assert.equal(account('buyer-b').debt,'474');
 const lateBank=await apply(importBody([bankRow('ACCOUNT-RACE',{terminalCode:'BULK',amount:'1'})]),treasury);assert.equal(lateBank.pendingReady,1);
 beforeBatch=()=>sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.state','review'),revision=revision+1 WHERE id='bank-a'").run();await apply(body('reconcile'),treasury,409);assert.equal(account('buyer-b').debt,'474','An account deactivated between validation and commit cannot credit a buyer');
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.state','active'),revision=revision+1 WHERE id='bank-a'").run();await apply(body('reconcile'),treasury);assert.equal(account('buyer-b').debt,'473');
 // Deactivating a buyer must not trap an administrator in a live terminal relationship.
 seed('closing-buyer','sales_agent',{name:'Closing buyer',kind:'representative',active:true,ownerId:'staff',financeId:'finance',financeId:'manager',creditLimit:'0',termDays:0});const closingTerminal=terminal({terminalCode:'CLOSE-ME',agentId:'closing-buyer'});await apply(closingTerminal,finance);
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.active',json('false')),revision=revision+1 WHERE id='closing-buyer'").run();
 const editClosing=extra=>terminal({handedDay:past,terminalId:closingTerminal.id,revision:entity(closingTerminal.id).revision,terminalCode:'CLOSE-ME',agentId:'closing-buyer',...extra});
 await apply(editClosing({validTo:today}),finance);assert.equal(entity(closingTerminal.id).data.validTo,today,'Existing identity can be ended after buyer deactivation');
 await apply(editClosing({validTo:future}),finance,400);await apply(editClosing({validTo:today,active:false}),finance);assert.equal(entity(closingTerminal.id).data.active,false);
 await apply(editClosing({validTo:'',active:true}),finance,400);await apply(editClosing({terminalCode:'CHANGED-ID',active:false}),finance,409);await apply(terminal({terminalCode:'NEW-INACTIVE',agentId:'closing-buyer'}),finance,400);assert.equal(entity(closingTerminal.id).data.terminalCode,'CLOSE-ME','Inactive ownership cannot be rewritten as a new identity');
 // No side effects survive a permission/account race or the existing reset freeze.
 const drift=terminal({terminalCode:'DRIFT'});beforeBatch=()=>sql.prepare("UPDATE app_members SET permissions='{}' WHERE id='finance'").run();await apply(drift,finance,409);assert.equal(entity(drift.id),null);sql.prepare('UPDATE app_members SET permissions=? WHERE id=?').run(JSON.stringify(finance.permissions),'finance');
 const reset=load('lib/reset-contract.ts');for(const scope of ['operations','full'])for(const type of ['sales_bank_terminal','sales_bank_row','sales_bank_statement'])assert.ok(sql.prepare('SELECT count(*) n FROM flow_entities WHERE '+reset.resetWhere('flow_entities',scope)+' AND type=?').get(type).n>0,type+' is operational reset data');
 const before=sql.prepare('SELECT count(*) n FROM flow_entities').get().n;sql.exec('BEGIN');sql.exec('UPDATE reset_control SET internal=1');for(const table of Object.keys(reset.resetTables))sql.exec('DELETE FROM '+table+' WHERE '+reset.resetWhere(table,'operations'));assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);sql.exec('ROLLBACK');assert.equal(sql.prepare('SELECT count(*) n FROM flow_entities').get().n,before);
 sql.prepare("UPDATE reset_control SET phase='maintenance',internal=0 WHERE id=1").run();await apply(terminal({terminalCode:'FROZEN'}),finance,423);sql.prepare("UPDATE reset_control SET phase='idle',internal=0 WHERE id=1").run();
 const tools=load('lib/mcp/tools.ts'),principal={user:treasury,scope:'write',tokenId:null};const mcp=await tools.executeTool('get_sales_bank',{},base,{...principal,scope:'read'});assert.equal(mcp.rows.length,(await get(treasury)).rows.length);
 const mcpTerminal=terminal({terminalCode:'MCP-POS'}),args={id:mcpTerminal.id,confirmed:true,mode:'terminal',data:{...mcpTerminal,id:undefined,confirmed:undefined,mode:undefined}};await tools.executeTool('sales_bank_apply',args,base,{user:finance,scope:'write',tokenId:null});assert.equal((await tools.executeTool('sales_bank_apply',args,base,{user:finance,scope:'write',tokenId:null})).repeated,true);
 await assert.rejects(()=>tools.executeTool('sales_bank_apply',{id:crypto.randomUUID(),confirmed:true,mode:'reconcile',data:{}},base,{...principal,scope:'read'}),/read-only/);
 await assert.rejects(()=>tools.executeTool('get_sales_bank',{},base,{user:rep,scope:'read',tokenId:null}));
 await verifyWorkbookExtraction(tools,principal);
 await post(sales,'/api/sales',body('payment',{agentId:'buyer-a',method:'bank',day:today,amount:'90000001',receivingAccountId:'bank-a'}),rep,400);
 const noReference=(agentId,amount)=>({id:seed(crypto.randomUUID(),'sales_payment',{agentId,method:'bank',day:today,amount,receivingAccountId:'bank-a',reference:'',state:'pending'})});
 const untracked=noReference('buyer-a','90000001');
 await importStatement(importBody([bankRow('BANK-UNIQUE',{kind:'transfer',terminalCode:'',provider:'',reference:'',amount:'90000001'})]),treasury);
 assert.equal(entity(untracked.id).data.state,'cleared');
 await apply(body('receiving_accounts',{agentId:'buyer-b',revision:entity('buyer-b').revision,receivingAccountIds:['bank-a']}),finance);
 const one=noReference('buyer-a','90000002'),two=noReference('buyer-b','90000002');
 const ambiguous=await importStatement(importBody([bankRow('BANK-CONFLICT',{kind:'transfer',terminalCode:'',provider:'',reference:'',amount:'90000002'})]),treasury);
 assert.equal(ambiguous.pendingReady,0);
 const bankConflict=(await get()).rows.find(r=>r.data.bankId==='BANK-CONFLICT');
 assert.equal(bankConflict.assessment.candidates.length,2);
 await apply(body('resolve_transfer',{rowId:bankConflict.id,revision:bankConflict.revision,paymentId:one.id,paymentRevision:entity(one.id).revision,reason:'Checked bank evidence'}),finance);
 assert.equal(entity(one.id).data.state,'cleared');assert.equal(entity(two.id).data.state,'pending');
 const older=load('lib/duties.ts').addDay(today,-2);
 const tracked=extra=>body('payment',{agentId:'buyer-a',method:'bank',day:older,amount:'90000003',receivingAccountId:'bank-a',reference:'EARLY-TRACKING',...extra});
 await importStatement(importBody([bankRow('BANK-FIRST',{kind:'transfer',terminalCode:'',provider:'',reference:'EARLY-TRACKING',day:older,amount:'90000003'})]),treasury);
 const early=await post(sales,'/api/sales',tracked(),rep);
 assert.equal(early.bankPaymentState,'cleared');
 const recent=await post(sales,'/api/sales',tracked({day:today,reference:'YOUNG-TRACKING'}),rep);
 assert.equal(recent.bankPaymentState,'pending');
 const unmatched=await post(sales,'/api/sales',tracked({reference:'AGED-TRACKING'}),rep);
 assert.equal(unmatched.bankPaymentState,'review');
 assert.ok(sql.prepare("SELECT id FROM duty_runs WHERE id=? AND state='open'").get('sales:payment:'+unmatched.id+':finance:finance'));
 const repRecord=async user=>{const response=await context.run(user,()=>sales.GET(request('/api/sales')));assert.equal(response.status,200,await response.clone().text());return response.json();};
 const agentForm=active=>body('agent',{agentId:'buyer-b',revision:entity('buyer-b').revision,active,name:'Buyer B',kind:'representative',address:'Testing address'});
 const issue=body('custody_issue',{agentId:'buyer-b',custodyKind:'demo',name:'Trial concentrator',serial:'DEMO-001',quantity:1,day:today,reference:'ISSUE-1'});
 await post(sales,'/api/sales',issue,other,400);
 await post(sales,'/api/sales',issue,manager,400);
 const misc=body('custody_issue',{agentId:'buyer-b',custodyKind:'equipment',name:'Demo accessories',quantity:2,day:today,reference:'ISSUE-2'});
 // Preserve records created before the approval workflow, including partial returns.
 for(const item of [issue,misc]){
  const {name,serial,quantity,agentId,custodyKind:kind,day:handedDay,reference:issueReference}=item;
  sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'sales_custody_item',?,1,?,?)").run(item.id,JSON.stringify({name,serial,quantity,agentId,kind,handedDay,issueReference}),now,now);
 }
 await post(sales,'/api/sales',agentForm(false),manager,409);
 const start=body('custody_recall',{agentId:'buyer-b',revision:entity('buyer-b').revision,notes:'Collect assets before closure'});
 await post(sales,'/api/sales',start,manager);
 assert.equal(entity('buyer-b').data.custodyRecall.state,'open');
 assert.ok(sql.prepare("SELECT id FROM duty_runs WHERE id='sales:custody-pos:buyer-b:finance:finance' AND state='open'").get());
 assert.ok(sql.prepare("SELECT id FROM duty_runs WHERE id='sales:custody-agent:buyer-b:agent:other' AND state='open'").get());
 const assets=(await repRecord(other)).custody;
 assert.ok(assets.some(item=>item.data.serial==='DEMO-001'));
 const p=assets.find(item=>item.data.serial==='SER-00123456-COVERAGE');
 assert.equal(p.data.bankName,'Coverage Bank');
 assert.equal(p.data.serial,'SER-00123456-COVERAGE');
 assert.ok(!(await repRecord(rep)).custody.some(item=>item.data.serial==='DEMO-001'));
 const returned=(custodyId,quantity=1)=>body('custody_return',{agentId:'buyer-b',custodyId,revision:entity(custodyId).revision,day:today,condition:'good',quantity,reference:'RETURN-1'});
 await post(sales,'/api/sales',returned(p.id),manager,403);
 await post(sales,'/api/sales',returned(p.id),finance);
 await post(sales,'/api/sales',returned(misc.id),manager);
 assert.equal(entity(misc.id).data.returnedQuantity,1);
 assert.equal(entity(misc.id).data.returnedDay,'');
 await post(sales,'/api/sales',agentForm(false),manager,409);
 await post(sales,'/api/sales',returned(issue.id),manager);
 await post(sales,'/api/sales',returned(misc.id),manager);
 for(const item of (await repRecord(other)).custody.filter(item=>item.kind==='pos'||item.type==='sales_bank_terminal'))if(!item.data.returnedDay)await post(sales,'/api/sales',returned(item.id),finance);
 assert.equal(entity('buyer-b').data.custodyRecall.state,'completed');
 await post(sales,'/api/sales',agentForm(false),manager);
 assert.equal(entity('buyer-b').data.active,false);
 console.log('PASS custody: role-scoped issue/recall/returns, POS identifiers, work inbox, partial recovery, and prevention of premature deactivation');
 sql.prepare("UPDATE app_members SET status='inactive' WHERE id='treasury'").run();await get(treasury,403);await importStatement(importBody([bankRow('INACTIVE')]),treasury,403);
 console.log('PASS sales bank: authenticated roles, POS credit/allocation, overpayment, original XLSX, stable identities, conflicting reimports and exact claimed transfers');
})().catch(e=>{console.error(e);process.exitCode=1;});
