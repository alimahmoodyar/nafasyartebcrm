const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
const sentSms=[];let smsAccepted=true, beforeSms, providerFailureCode=0, panelCredit=250, deliveryState=1;
let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)} ,fetch:async(url,options)=>{
 if(url==='https://api.sms.ir/v1/credit'){assert.equal(options.method,'GET');return Response.json({status:1,data:panelCredit});}
 if(url==='https://api.sms.ir/v1/send/12'){assert.equal(options.method,'GET');if(deliveryState===null)throw Error('Network failed');return Response.json({status:1,data:{messageId:12,deliveryState}});}
 assert.equal(url,'https://api.sms.ir/v1/send/bulk');sentSms.push(JSON.parse(options.body));if(beforeSms)await beforeSms(sentSms.at(-1));return Response.json({status:smsAccepted?1:providerFailureCode,data:{messageIds:[12]}},{status:!smsAccepted&&providerFailureCode?400:200});
},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,AbortSignal,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}
const auth=load('lib/authorization.ts'),http=load('app/mcp/route.ts'),sse=load('lib/mcp/sse.ts'),tokens=load('app/api/mcp-tokens/route.ts'),configs=load('app/api/llm-config/route.ts'),secrets=load('lib/llm-secrets.ts'),catalog=load('lib/mcp/tools.ts');
const base='https://test.local';const owner={userId:'owner',email:'owner@example.com',displayName:'Owner',fullName:null};
const request=(path,method='GET',body,headers={})=>new Request(base+path,{method,headers:{origin:base,...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
const rpc=(method,params={},id=1)=>({jsonrpc:'2.0',method,params,id});
let token;
async function call(name,args={},key=token){const r=await http.POST(request('/mcp','POST',rpc('tools/call',{name,arguments:args}),key?{authorization:'Bearer '+key}:{}));assert.equal(r.status,200);const d=await r.json();if(d.result?.isError)return {error:d.result.content[0].text};return JSON.parse(d.result.content[0].text);}
async function mint(scope='read'){return (await (await tokens.POST(request('/api/mcp-tokens','POST',{name:'test',scope,days:1}))).json());}


const api=load('app/api/activation-code/route.ts'),context=load('lib/mcp/context.ts').mcpActor,algorithm=load('lib/activation-code.ts'),policy=load('lib/activation-code-access.ts');
const perms={read:[],write:[],eventStages:[],salesRoles:['manager']};
function actor(id,p=perms){const u={userId:id,email:id+'@test.local',name:id,isAdmin:false,permissions:p};sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,created,updated) VALUES(?,?,?,'test','active',?,?,?,?)").run(id,u.email,id,id,JSON.stringify(p),new Date().toISOString(),new Date().toISOString());return u;}
const body=(deviceCode='1230123456')=>({id:crypto.randomUUID(),confirmed:true,deviceCode,reason:'درخواست مشتری'});
async function post(u,b=body(),headers={}){const r=await context.run(u,()=>api.POST(request('/api/activation-code','POST',b,headers)));return {status:r.status,d:await r.json()};}
async function get(u){const r=await context.run(u,()=>api.GET(request('/api/activation-code')));return {status:r.status,d:await r.json()};}
(async()=>{
 // Exact independent integer implementation of the supplied VB formula.
 const coeff=[[427n,123n],[742n,485n],[72n,363n],[10n,742n],[537n,181n],[763n,211n],[219n,431n],[745n,521n],[436n,858n],[910n,435n]];
 for(let n=0;n<10000;n++){const code=String((n*976543+17)%10000000000).padStart(10,'0').split('');code[3]=String(n%4);const input=code.join(''),a=BigInt(input.slice(0,5)),b=BigInt(input.slice(5))/10n,[x,y]=coeff[Number((a*a+b*b)%10n)],expected=String(((x*a*a+y*b)%1000000n)%100000n).padStart(5,'0');assert.equal(algorithm.generateActivationCode(input),expected);}
 assert.equal(algorithm.generateActivationCode('0000000000'),'00000');assert.equal(algorithm.generateActivationCode('۰۰۰۰۰۰۰۰۰۰'),'00000');assert.equal(algorithm.generateActivationCode('٠٠٠٠٠٠٠٠٠٠'),'00000');assert.equal(algorithm.generateActivationCode('1230123456'),algorithm.generateActivationCode('1230123459'));
 assert.equal((await api.POST(request('/api/activation-code','POST',body()))).status,401);
 const manager=actor('manager'),home=actor('home',{...perms,salesRoles:[],serviceDomains:['home'],serviceRoles:['support']}),other=actor('other');
 for(const [id,p] of Object.entries({sales:{...perms,salesRoles:['staff']},hospital:{...home.permissions,serviceDomains:['hospital']},agent:{...home.permissions,serviceAgentId:'agent'},agentRole:{...perms,serviceRoles:['agent']},finance:{...home.permissions,serviceRoles:['finance']},customer:{...perms,hospitalCenterId:'hospital'},external:{...perms,salesAgentId:'sales'}})){const u=actor(id,p);assert.equal(policy.canGenerateActivationCode(u),false);assert.equal((await post(u)).status,403);assert.equal((await get(u)).status,403);}
 for(const role of ['intake','technician']){const u=actor(role,{...home.permissions,serviceRoles:[role]});assert.equal((await post(u)).status,200)}
 for(const value of ['1234123456','123012345','12301234567','+123012345','1e00000009','1230 23456','1230.23456',1230123456])assert.equal((await post(manager,body(value))).status,400,String(value));
 for(const extra of [{confirmed:false},{reason:''},{id:'bad'},{extra:'bad'}])assert.equal((await post(manager,{...body(),...extra})).status,400);
 assert.equal((await post(manager,body(),{'x-assistant-account':'other'})).status,409);assert.equal((await post(manager,body(),{origin:'https://evil.test'})).status,403);
 const b=body('۱۲۳۰۱۲۳۴۵۶'),r=await post(manager,b);assert.equal(r.status,200,JSON.stringify(r));assert.match(r.d.activationCode,/^[0-9]{5}$/);assert.equal(r.d.deviceCode,'1230123456');assert.equal((await post(manager,b)).d.repeated,true);assert.equal(sql.prepare('SELECT COUNT(*) n FROM inventory_operations WHERE id=?').get(b.id).n,1);
 assert.equal((await post(manager,{...b,reason:'different'})).status,409);assert.equal((await post(other,b)).status,409);
 const h=await get(manager);assert.equal(h.status,200);assert.equal(h.d.history.length,1);assert.equal(h.d.history[0].activationCode,r.d.activationCode);assert.equal((await get(home)).d.history.length,0);
 assert.equal((await post(home)).status,200);
 sql.prepare("UPDATE app_members SET permissions=? WHERE id='home'").run(JSON.stringify({...home.permissions,serviceRoles:['finance']}));assert.equal((await post(home)).status,403);assert.equal((await get(home)).status,403);
 sql.prepare("UPDATE app_members SET status='disabled' WHERE id='other'").run();assert.equal((await post(other)).status,403);
 // A concurrent revocation invalidates the atomic audit guard and rolls back.
 const batch=db.batch.bind(db),race=body();db.batch=async(stmts)=>{sql.prepare("UPDATE app_members SET status='disabled' WHERE id='manager'").run();return batch(stmts)};assert.equal((await post(manager,race)).status,409);assert.equal(sql.prepare('SELECT id FROM inventory_operations WHERE id=?').get(race.id),undefined);db.batch=batch;sql.prepare("UPDATE app_members SET status='active' WHERE id='manager'").run();
 // Existing reset triggers stop new codes, while the same existing operation remains retryable.
 sql.prepare("UPDATE reset_control SET phase='maintenance',job_id='test-freeze',internal=0,updated=? WHERE id=1").run(new Date().toISOString());const frozen=body();assert.equal((await post(manager,frozen)).status,423);assert.equal(sql.prepare('SELECT id FROM inventory_operations WHERE id=?').get(frozen.id),undefined);sql.prepare("UPDATE reset_control SET phase='testing',job_id=NULL WHERE id=1").run();
 const reset=load('lib/reset-contract.ts');assert.ok(reset.resetTables.inventory_operations);for(const scope of ['operations','full']){const where=reset.resetWhere('inventory_operations',scope);sql.exec('BEGIN');sql.exec('DELETE FROM inventory_operations WHERE '+where);assert.equal(sql.prepare('SELECT COUNT(*) n FROM inventory_operations').get().n,0);sql.exec('ROLLBACK');assert.ok(sql.prepare('SELECT id FROM inventory_operations WHERE id=?').get(b.id));}
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM service_activations').get().n,0);assert.equal(sql.prepare('SELECT COUNT(*) n FROM records').get().n,0);
 const training=load('lib/training-context.ts').trainingContext;assert.equal((await training.run({},()=>post(manager))).status,403);
 // Real MCP auth enforces write scope and the identical domain handler.
 identity=owner;const read=await mint('read'),write=await mint('read_write');assert.match(write.token,/^nfy_/);assert.match(read.token,/^nfy_/);identity=null;const denied=await call('generate_activation_code',body(),read.token);assert.ok(denied.error);const generated=await call('generate_activation_code',body(),write.token);assert.match(generated.activationCode,/^[0-9]{5}$/);const hist=await call('get_activation_code_history',{},read.token);assert.equal(hist.history.length,1);
 assert.equal(load('lib/assistant-policy.ts').actionSection('generate_activation_code',{}),'activation-code');assert.ok(load('lib/assistant-policy.ts').assistantWriteNames.has('generate_activation_code'));

 // Phone activation uses the permanent chassis serial and a separate displayed challenge.
 const phoneApi=load('app/api/phone-activation/route.ts'),rolePreview=load('lib/profile-review.ts');
 const {employeeWorkspaces}=load('lib/employee-workspaces.ts');
 const activeOwner={...owner,name:'Administrator',isAdmin:true,permissions:{read:[],write:[],eventStages:[]}};
 const careProfiles=['home-service-customer-support','home-service'];
 const now=new Date().toISOString();
 const put=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now);
 const actors=careProfiles.map(profile=>{
  const u=actor(profile,rolePreview.profileSession(activeOwner,profile,[]).permissions);
  put('member-role-assignment:'+profile,'member_role_assignment',{bindings:[{profileId:profile}]});
  const workspaces=employeeWorkspaces(u,[profile]);
  assert.ok(workspaces.find(w=>w.id===profile)?.links.some(link=>link.section==='phone-activation'));
  assert.ok(workspaces.find(w=>w.id===profile)?.links.some(link=>link.section==='activation-history'));
  return u;
 });
 const readPhone=async(u,serial,purpose='activate')=>{
  const r=await context.run(u,()=>phoneApi.GET(request('/api/phone-activation?'+new URLSearchParams({serial,purpose}))));
  return {status:r.status,data:await r.json()};
 };
 const writePhone=async(u,body)=>{
  const r=await context.run(u,()=>phoneApi.POST(request('/api/phone-activation','POST',body)));
  return {status:r.status,data:await r.json()};
 };
 const serial='00540042';
 const nationalBase='001234567';
 const weighted=[...nationalBase].reduce((n,d,i)=>n+Number(d)*(10-i),0)%11;
 const customer={name:'آزمون شناسنامه',mobile:'۰۹۱۲۱۲۳۴۵۶۷',nationalId:nationalBase+(weighted<2?weighted:11-weighted)};
 const testBuyer=(index,mobile='09361'+String(index).padStart(6,'0'))=>{
  const base='001240'+String(index).padStart(3,'0');
  const checksum=[...base].reduce((sum,digit,position)=>sum+Number(digit)*(10-position),0)%11;
  return {...customer,mobile,nationalId:base+(checksum<2?checksum:11-checksum)};
 };
 const pseed=sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'product',?,?)");
 pseed.run('phone-oxygen',JSON.stringify({name:'محصول آزمایشی',model:'M-01',code:'T',status:'فعال',warrantyMonths:'24'}),now);
 assert.equal((await readPhone(manager,serial)).status,403,'legacy generator access does not grant customer file access');
 const draft=(lookup,purpose='activate',extra={})=>({id:crypto.randomUUID(),serial:lookup.device.serial,snapshot:lookup.snapshot,purpose,deviceCode:'1230123456',confirmed:true,...extra});
 const firstLookup=(await readPhone(actors[0],serial)).data;
 assert.equal(firstLookup.device.state,'new');
 assert.equal(firstLookup.device.devicesKnown,false);
 assert.equal((await writePhone(actors[1],draft(firstLookup,'board'))).status,404);
 assert.equal((await writePhone(actors[0],draft(firstLookup))).status,400);
 for(const postalCode of ['123', '1234567890123456', 1234567890]){
  const invalid=await writePhone(actors[0],draft(firstLookup,'activate',{productId:'phone-oxygen',customer:{...customer,postalCode}}));
  assert.equal(invalid.status,400);
  assert.match(invalid.data.error,/کد پستی/);
 }
 assert.equal(sql.prepare('SELECT 1 FROM service_activations WHERE serial=?').get(serial),undefined);
 const firstBody=draft(firstLookup,'activate',{productId:'phone-oxygen',customer});
 const normalBatch=db.batch;
 db.batch=async()=>{throw Error('D1_ERROR: no such column: PRIVATE_COLUMN_SENTINEL');};
 try{
  const blocked=await writePhone(actors[0],firstBody);
  assert.equal(blocked.status,503);
  assert.equal(blocked.data.errorCode,'SCHEMA');
  assert.match(blocked.data.diagnostic,/ثبت اطلاعات در پایگاه داده/);
  assert.match(blocked.data.diagnostic,/نتیجه نهایی ثبت تأیید نشد/);
  assert.match(blocked.data.diagnostic,/ACT-[A-F0-9-]+/);
  assert.doesNotMatch(JSON.stringify(blocked),/PRIVATE_COLUMN_SENTINEL/);
  assert.ok(!blocked.data.diagnostic.includes(customer.nationalId));
  assert.equal(sql.prepare('SELECT 1 FROM service_activations WHERE serial=?').get(serial),undefined);
 }finally{db.batch=normalBatch;}
 const first=await writePhone(actors[0],firstBody);
 assert.equal(first.status,200,JSON.stringify(first));
 assert.equal(first.data.activationCode,'08314');
 assert.equal(first.data.first,true);
 assert.equal(first.data.activatedDay,firstLookup.today);
 assert.equal(first.data.actorName,actors[0].name);
 assert.equal((await writePhone(actors[0],firstBody)).status,200,'retry returns the same result');
 assert.equal((await writePhone(actors[1],firstBody)).status,409,'other operators cannot replay a request ID');
 assert.equal((await writePhone(actors[1],draft(firstLookup,'activate',{productId:'phone-oxygen',customer}))).status,409,'stale first activation cannot start a warranty twice');
 const existing=(await readPhone(actors[1],serial)).data;
 assert.equal(existing.device.state,'activated');
 assert.equal(existing.device.customer.name,customer.name);
 assert.equal(existing.device.customer.postalCode,undefined);
 assert.equal(existing.device.model,'M-01');
 assert.equal(existing.device.activatedDay,firstLookup.today);
 const prior=sql.prepare('SELECT * FROM service_activations WHERE serial=?').get(serial);
 assert.equal((await writePhone(actors[1],draft(existing,'board',{deviceCode:'0054890837'}))).status,400,'current legacy digit policy remains in effect');
 const board=await writePhone(actors[1],draft(existing,'board',{reference:'آزمایش برد'}));
 assert.equal(board.status,200,JSON.stringify(board));
 assert.equal(board.data.activationCode,algorithm.generateActivationCode('1230123456'));
 assert.equal(board.data.first,false);
 assert.deepEqual(sql.prepare('SELECT * FROM service_activations WHERE serial=?').get(serial),prior);
 assert.deepEqual((await readPhone(actors[1],serial,'board')).data.device.customer,{});
 const after=(await readPhone(actors[0],serial)).data.device;
 assert.equal(after.history.length,2);
 assert.ok(after.history.some(e=>e.purpose==='board'&&e.actorName===actors[1].name&&e.reference==='آزمایش برد'));
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM flow_entities WHERE type='phone_activation_device'").get().n,1);
 put('legacy-act-1','legacy_activation_event',{event:{serial:'1200123456',deviceSetSerial:'00777001',setSerial:'777001',agencyName:'نمایندهٔ آزمایشی',activeDate:'2021-03-23T06:00:00.000Z',status:'0'}});
 const older=(await readPhone(actors[0],'00777001')).data;
 assert.equal(older.device.state,'activated');
 assert.equal(older.device.activatedDay,'2021-03-23');
 assert.equal(older.device.customer.name,undefined);
 put('legacy-act-2','legacy_activation_event',{event:{activeId:'2',serial:'1200123499',deviceSetSerial:'00777002',setSerial:'777002',agencyName:'نماینده نمونه',agencyCode:'0100',agencyId:'70',activeDate:'2026-11-03T23:45:08.000Z',status:'0',details:{firstName:'سارا',lastName:'احمدی',nationalId:'0012345678',telephone:'(021) 5555-4444',email:'sample@example.test',issuedCode:'08314',profileId:'12'}}});
 put('legacy-activation-agency:70','legacy_activation_agency',{legacyId:'70',salesId:'agencyNew'});
 put('agencyNew','sales_agent',{name:'نمایندگی تصحیح‌شده',active:true,kind:'representative'});
 const oldDossier=(await readPhone(actors[1],'00777002')).data.device;
 assert.equal(oldDossier.activatedDay,'2026-11-03');
 assert.equal(oldDossier.customer.name,'سارا احمدی');
 assert.equal(oldDossier.customer.email,'sample@example.test');
 const boardDossier=(await readPhone(actors[1],'00777002','board')).data.device;
 assert.equal(boardDossier.legacy.details.profileId,undefined);
 assert.equal(boardDossier.legacy.details.email,undefined);
 const history=async(user,params)=>{
  const r=await context.run(user,()=>phoneApi.GET(request('/api/phone-activation?'+new URLSearchParams(params))));
  return {status:r.status,data:await r.json()};
 };
 const filters={view:'history',q:'سارا احمدي',agency:'sales:agencyNew',from:'۱۴۰۵/۰۸/۱۲',to:'۱۴۰۵/۰۸/۱۲'};
 const matched=await history(actors[0],filters);
 assert.equal((await history(actors[0],{...filters,q:'+۹۸۲۱۵۵۵۵۴۴۴۴',grouped:'1'})).data.groups[0].key,'00777002');
 assert.equal((await history(actors[0],{...filters,q:'۰۰۱۲۳۴۵۶۷۸',grouped:'1'})).data.groups[0].key,'00777002');
 assert.equal((await history(actors[0],{...filters,q:'0012345678',agency:'sales:other'})).data.rows.length,0);
 assert.equal(matched.status,200,JSON.stringify(matched.data));
 assert.equal(matched.data.rows.length,1);
 assert.equal(matched.data.rows[0].dealer,'نمایندگی تصحیح‌شده');
 assert.equal(matched.data.rows[0].legacy.details.issuedCode,'08314');
 const {importedActivationWarranty}=load('lib/phone-activation-contract.ts');
 const {parseCalendarDay}=load('lib/persian-date.ts');
 const oldActivation=matched.data.rows[0].legacy;
 const today='2026-11-24';
 const warranty=importedActivationWarranty(oldActivation,today);
 assert.equal(warranty.endsOn,'2028-11-02','add two Persian calendar years without shifting a late Excel wall clock into the next day');
 assert.equal(warranty.remainingDays,709);
 assert.equal(importedActivationWarranty(oldActivation,warranty.endsOn).remainingDays,0);
 assert.equal(importedActivationWarranty(oldActivation,'2029-01-01').remainingDays,0);
 assert.equal(importedActivationWarranty({...oldActivation,status:'1'},today),null);
 assert.equal(importedActivationWarranty({...oldActivation,activeDate:'1900-01-01T00:00:00.000Z'},today),null);
 assert.equal(importedActivationWarranty({...oldActivation,activeDate:'2026-12-01T00:00:00.000Z'},today),null);
 const leapDay=parseCalendarDay('1403/12/30');
 assert.ok(leapDay);
 const leapWarranty=importedActivationWarranty({...oldActivation,activeDate:leapDay+'T00:00:00.000Z'},today);
 assert.equal(leapWarranty.endsOn,parseCalendarDay('1405/12/29'));

 const {ActivationDossier}=load('components/trace/activation-dossier.tsx');
 const {createElement}=require('react');
 const {renderToStaticMarkup}=require('react-dom/server');
 const record=matched.data.rows[0];
 const dossier=props=>renderToStaticMarkup(createElement(ActivationDossier,{record,today,...props}));
 const activeDossier=dossier();
 assert.match(activeDossier,/<time dateTime="2028-11-02">۱۲ آبان ۱۴۰۷<\/time>/i);
 assert.match(activeDossier,/<strong>۷۰۹<\/strong>/);
 assert.doesNotMatch(activeDossier,/کد نمایندگی در سیستم قبلی|>0100</);
 assert.match(activeDossier,/نمایندگی تصحیح‌شده|جزئیات ثبت قبلی/);
 assert.match(dossier({today:'2029-01-01'}),/منقضی شده/);
 assert.doesNotMatch(dossier({showCustomer:false}),/سارا احمدی|sample@example\.test|شناسهٔ پروفایل مشتری/);
 assert.doesNotMatch(dossier({legacyDateConfirmed:false}),/تاریخ پایان گارانتی<\/dt>/);
 assert.match(dossier({record:{...record,legacy:undefined,months:12}}),/۱۲ ماه/);
 assert.equal((await history(actors[1],{view:'history',q:'۰۰۷۷۷۰۰۲'})).data.rows.length,1);
 assert.equal((await history(actors[0],{...filters,to:'۱۴۰۵/۰۸/۱۱'})).status,400);
 assert.equal((await history(manager,filters)).status,403);
 assert.ok((await history(actors[0],{view:'history-agencies'})).data.agencies.some(x=>x.id==='sales:agencyNew'));
 const correctionSerial='00777003';
 put('legacy-activation:3','legacy_activation_event',{event:{activeId:'3',deviceSetSerial:correctionSerial,activeDate:'1900-01-01T00:00:00.000Z',status:'0',
  details:{firstName:'مشتری',lastName:'قدیمی',mobile:'09121234567',nationalId:customer.nationalId}}});
 pseed.run('phone-short-warranty',JSON.stringify({name:'محصول آزمایشی',model:'M-02',code:'TT',status:'فعال',warrantyMonths:'12'}),now);
 const correction=await readPhone(actors[0],correctionSerial,'legacy-correction');
 assert.equal(correction.data.device.canCorrectLegacy,true);
 assert.equal(correction.data.device.customer.name,'مشتری قدیمی');
 const chosenDay=parseCalendarDay('۱۴۰۴/۰۸/۱۲');
 const correctionDraft=draft(correction.data,'legacy-correction',{productId:'phone-short-warranty',warrantyStartDay:'۱۴۰۴/۰۸/۱۲'});
 for(const invalid of [undefined,'2024-02-30','2398-01-01']){
  assert.equal((await writePhone(actors[0],{...correctionDraft,warrantyStartDay:invalid})).status,400);
 }
 assert.equal((await writePhone(manager,correctionDraft)).status,403);
 const concurrentSerial='00777004';
 const concurrent=await readPhone(actors[0],concurrentSerial,'legacy-correction');
 db.batch=async stmts=>{
  put('legacy-activation:4','legacy_activation_event',{event:{activeId:'4',deviceSetSerial:concurrentSerial,activeDate:'2021-03-23T06:00:00.000Z',status:'0'}});
  return batch(stmts);
 };
 assert.equal((await writePhone(actors[0],{...correctionDraft,serial:concurrentSerial,snapshot:concurrent.data.snapshot,customer,id:crypto.randomUUID()})).status,409);
 db.batch=batch;
 assert.equal(sql.prepare('SELECT day FROM service_activations WHERE serial=?').get(concurrentSerial),undefined);
 const repaired=await writePhone(actors[0],correctionDraft);
 assert.equal(repaired.status,200,JSON.stringify(repaired));
 assert.equal(repaired.data.activationCode,'08314');
 assert.equal(repaired.data.corrected,true);
 assert.equal(repaired.data.activatedDay,chosenDay);
 const savedCorrection=sql.prepare('SELECT * FROM service_activations WHERE serial=?').get(correctionSerial);
 assert.equal(savedCorrection.day,chosenDay);
 assert.equal(savedCorrection.months,24);
 assert.equal(savedCorrection.source,'legacy-correction');
 assert.equal(savedCorrection.actor,actors[0].userId);
 assert.equal(savedCorrection.created,repaired.data.at);
 assert.equal((await writePhone(actors[0],{...correctionDraft,warrantyStartDay:chosenDay})).status,200);
 assert.equal((await writePhone(actors[0],{...correctionDraft,warrantyStartDay:'2025-01-01'})).status,409);
 const reopened=(await readPhone(actors[1],correctionSerial,'legacy-correction')).data;
 assert.equal(reopened.device.activatedDay,chosenDay);
 assert.equal(reopened.device.canCorrectLegacy,false);
 assert.equal(reopened.device.warrantyCorrection.actorName,actors[0].name);
 assert.equal((await writePhone(actors[1],draft(reopened,'legacy-correction',{warrantyStartDay:'2025-01-01'}))).status,409);
 assert.deepEqual(sql.prepare('SELECT * FROM service_activations WHERE serial=?').get(correctionSerial),savedCorrection);
 const alreadyActivated=(await readPhone(actors[1],'00777001','legacy-correction')).data;
 assert.equal((await writePhone(actors[1],draft(alreadyActivated,'legacy-correction',{warrantyStartDay:chosenDay}))).status,409);
 const importedReissue=await writePhone(actors[1],draft(alreadyActivated,'legacy-correction'));
 assert.equal(importedReissue.status,200,JSON.stringify(importedReissue));
 assert.equal(importedReissue.data.activationCode,'08314');
 assert.equal(importedReissue.data.activatedDay,'2021-03-23');
 assert.equal(importedReissue.data.corrected,undefined);
 assert.equal(sql.prepare('SELECT day FROM service_activations WHERE serial=?').get('00777001'),undefined);
 const canonical=(await readPhone(actors[1],serial,'legacy-correction')).data;
 const canonicalReissue=await writePhone(actors[1],draft(canonical,'legacy-correction'));
 assert.equal(canonicalReissue.status,200,JSON.stringify(canonicalReissue));
 assert.equal(canonicalReissue.data.activatedDay,firstLookup.today);
 assert.equal(canonical.device.customer.name,customer.name);
 assert.deepEqual(sql.prepare('SELECT * FROM service_activations WHERE serial=?').get(serial),prior);
 const correctionRows=(await history(actors[1],{view:'history',q:correctionSerial,kind:'legacy-correction'})).data.rows;
 assert.equal(correctionRows.length,1);
 assert.equal(correctionRows[0].warrantyStartDay,chosenDay);
 assert.equal(correctionRows[0].activatedAt,savedCorrection.created);
 assert.equal(correctionRows[0].customer.name,'مشتری قدیمی');
 const end=parseCalendarDay('۱۴۰۶/۰۸/۱۲');
 const repairedDossier=dossier({record:correctionRows[0],today});
 assert.ok(repairedDossier.includes('dateTime="'+chosenDay+'"'));
 assert.ok(repairedDossier.includes('dateTime="'+end+'"'));
 const benefit=await load('lib/after-sales.ts').warranty(correctionSerial,today);
 assert.equal(benefit.activatedAt,chosenDay);
 assert.equal(benefit.endsAt,end);
 assert.equal(benefit.remainingDays,344);
 assert.match(repairedDossier,/<strong>۳۴۴<\/strong>/u);
 const reissueDraft=draft(reopened,'legacy-correction');
 const reissued=await writePhone(actors[1],reissueDraft);
 assert.equal(reissued.status,200,JSON.stringify(reissued));
 assert.equal(reissued.data.activationCode,'08314');
 assert.equal(reissued.data.activatedDay,chosenDay);
 assert.equal(reissued.data.corrected,undefined);
 assert.equal((await writePhone(actors[1],reissueDraft)).status,200);
 assert.deepEqual(sql.prepare('SELECT * FROM service_activations WHERE serial=?').get(correctionSerial),savedCorrection);
 const reissuedHistory=(await history(actors[1],{view:'history',q:correctionSerial,kind:'legacy-correction'})).data.rows;
 assert.equal(reissuedHistory.length,2);
 assert.ok(reissuedHistory.every(row=>row.warrantyStartDay===chosenDay));
 const tracedSerial='00777005',tracedId='correction-traced-device';
 sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)").run(tracedId,
  JSON.stringify({code:tracedSerial,product:'phone-oxygen',model:'M-01',warrantyMonths:12}),now);
 const traced=await readPhone(actors[1],tracedSerial,'legacy-correction');
 assert.equal(traced.data.device.canCorrectLegacy,true);
 const tracedCorrection=await writePhone(actors[1],draft(traced.data,'legacy-correction',{customer,warrantyStartDay:chosenDay}));
 assert.equal(tracedCorrection.status,200,JSON.stringify(tracedCorrection));
 const distributionApi=load('app/api/distribution/route.ts');
 const distributionWarranty=await context.run(activeOwner,()=>distributionApi.GET(request('/api/distribution?device='+tracedId+'&view=warranty')));
 assert.equal(distributionWarranty.status,200);
 assert.equal((await distributionWarranty.json()).warrantyActivatedAt,chosenDay);
 console.log('PASS legacy correction: chosen day persisted, two Persian years, remaining days, dossier, history, access, retries and concurrent import.');
 const boardRows=(await history(actors[1],{view:'history',q:serial,kind:'board'})).data.rows;
 assert.equal(boardRows.length,1);
 assert.equal(boardRows[0].serial,serial);
 const importedBoard=await writePhone(actors[1],draft(older,'board'));
 assert.equal(importedBoard.status,200);
 assert.equal(importedBoard.data.activatedDay,'2021-03-23');
 assert.equal(importedBoard.data.first,false);
 assert.equal((await writePhone(actors[0],draft(older))).status,200);
 assert.equal(sql.prepare("SELECT 1 FROM service_activations WHERE serial='00777001'").get(),undefined,'historical date is never replaced');
 put('hospital-asset-1','hospital_asset',{serial:'HOSP-123'});
 assert.equal((await readPhone(actors[0],'HOSP-123')).status,403);
 const changedLookup=(await readPhone(actors[0],'00540099')).data;
 const newBody=draft(changedLookup,'activate',{productId:'phone-oxygen',customer:testBuyer(15)});
 db.batch=async(stmts)=>{sql.prepare("UPDATE app_members SET status='disabled' WHERE id=?").run(actors[0].userId);return batch(stmts);};
 assert.equal((await writePhone(actors[0],newBody)).status,409,'revoked access rolls back the activation and its audit');
 db.batch=batch;
 assert.equal(sql.prepare('SELECT 1 FROM service_activations WHERE serial=?').get('00540099'),undefined);
 assert.equal(sql.prepare('SELECT 1 FROM inventory_operations WHERE id=?').get(newBody.id),undefined);
 console.log('PASS phone activation: two assigned roles, separate chassis serial, product warranty policy, legacy reuse, privacy, retry and role revocation rollback, board history and unchanged warranty.');


 const publicApi=load('app/api/public-warranty/route.ts');
 const publicRequest=(body,headers)=>publicApi.POST(request('/api/public-warranty','POST',body,headers));
 const details={serial:'PUBLIC-DEVICE-1',deviceCode:'1230123456',...testBuyer(1,'09361234567'),referrer:'پزشک نمونه',address:'نشانی نمونه'};
 const startPublic={mode:'request',details};
 assert.equal((await publicRequest(startPublic)).status,503);
 env.PUBLIC_WARRANTY_ACTIVATION='1';env.PUBLIC_WARRANTY_TEST_MOBILE=details.mobile;env.SMSIR_API_KEY='fake-key';env.SMSIR_LINE_NUMBER='3000000000';
 assert.equal((await (await publicApi.GET()).json()).ready,true);
 assert.equal((await publicRequest(startPublic,{origin:'https://invalid.test'})).status,403);
 assert.equal((await publicRequest({mode:'request',details:{...details,serial:'TEST-14050911-0001'}})).status,409,'missing serial in Hamnafas format');
 assert.equal(sentSms.length,0);
 const seedPublic=sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)");
 seedPublic.run('device:PUBLIC-DEVICE-1',JSON.stringify({code:details.serial,product:'phone-oxygen'}),now);
 assert.equal((await publicRequest({mode:'request',details:{...details,mobile:'09120000000'}})).status,403);
 const publicDiagnostic={...details,...testBuyer(42),serial:'WARRANTY-DIAGNOSTIC'};
 env.PUBLIC_WARRANTY_TEST_MOBILE=publicDiagnostic.mobile;
 db.batch=async()=>{throw Error('SQLITE_BUSY: password PRIVATE_SENTINEL');};
 try{
  const blocked=await publicRequest({mode:'request',details:publicDiagnostic});
  assert.equal(blocked.status,503);
  const diagnostic=await blocked.json();
  assert.equal(diagnostic.errorCode,'UNAVAILABLE');
  assert.match(diagnostic.diagnostic,/فرم سایت[\s\S]*ثبت اطلاعات در پایگاه داده/);
  assert.ok(diagnostic.diagnostic.includes(diagnostic.reference));
  assert.doesNotMatch(JSON.stringify(diagnostic),/PRIVATE_SENTINEL/);
  assert.ok(!diagnostic.diagnostic.includes(publicDiagnostic.mobile));
  assert.equal(sentSms.length,0);
 }finally{db.batch=normalBatch;env.PUBLIC_WARRANTY_TEST_MOBILE=details.mobile;}
 const publicCode=algorithm.generateActivationCode(details.deviceCode);
 const publicWarrantyRow=()=>sql.prepare('SELECT day,created FROM service_activations WHERE serial=?').get(details.serial);
 let releaseSms,startedSms;
 const begun=new Promise(resolve=>{startedSms=resolve});
 const held=new Promise(resolve=>{releaseSms=resolve});
 beforeSms=async message=>{if(message.MessageText.includes('کد فعال‌سازی')){assert.ok(publicWarrantyRow(),'Warranty exists before the provider returns');startedSms();await held;}};
 const sending=publicRequest(startPublic);
 await Promise.race([begun,sending.then(async r=>{throw Error(await r.clone().text())})]);
 const inflight=await publicRequest(startPublic);
 assert.equal(inflight.status,200);
 assert.equal((await inflight.json()).codeStatus,'pending');
 assert.equal(sentSms.length,1,'An overlapping request never sends another SMS');
 releaseSms();
 const sent=await sending;
 beforeSms=undefined;
 assert.equal(sent.status,200,await sent.clone().text());
 const final=await sent.json(),originalWarranty=publicWarrantyRow();
 assert.deepEqual(final,{activatedDay:originalWarranty.day,mobileLast4:'4567',codeStatus:'sent',welcomeStatus:'sent',deliveryStatus:'pending'});
 assert.ok(sentSms[0].MessageText.includes('کد فعال‌سازی: '+publicCode));
 assert.ok(sentSms[0].MessageText.endsWith('\nلغو11'));
 assert.equal((await publicRequest({...startPublic,details:{...details,address:'changed'}})).status,409);

 assert.deepEqual(publicWarrantyRow(),originalWarranty);
 assert.equal(sentSms.length,2);
 assert.ok(sentSms[1].MessageText.includes('شروع گارانتی دستگاه'));
 assert.ok(sentSms[1].MessageText.endsWith('\nلغو11'));
 const publicDossier=sql.prepare("SELECT data FROM flow_entities WHERE type='phone_activation_device' AND json_extract(data,'$.serial')=?").get(details.serial);
 assert.equal(JSON.parse(publicDossier.data).customer.address,'نشانی نمونه');
 assert.deepEqual(await (await publicRequest(startPublic)).json(),final);
 assert.equal(sentSms.length,2,'Replaying a completed issuance sends nothing');
 const statusOf=details=>publicRequest({mode:'status',details});
 assert.equal((await statusOf({...details,nationalId:'1234567890'})).status,400);
 assert.equal((await statusOf({...details,address:'different'})).status,409);
 deliveryState=3;
 assert.deepEqual(await (await statusOf(details)).json(),final);
 const issuanceId=serial=>'public_warranty_issuance:'+require('node:crypto').createHash('sha256').update(serial).digest('hex');
 sql.prepare("UPDATE flow_entities SET data=json_remove(data,'$.deliveryCheckedAt') WHERE id=?").run(issuanceId(details.serial));
 deliveryState=1;
 assert.deepEqual(await (await statusOf(details)).json(),{...final,deliveryStatus:'delivered'});
 assert.equal(sentSms.length,2,'Delivery checks do not resend the SMS');
 assert.equal((await publicRequest({mode:'confirm',details,token:'obsolete',code:publicCode})).status,400);
 sentSms.length=0;

 // A legacy chassis can receive a code without an invented inventory or warranty record.
 sql.prepare("DELETE FROM login_attempts WHERE key LIKE 'public-warranty:%'").run();
 const oldDevice={mode:'request',details:{...details,...testBuyer(2),serial:'00980001'}};
 env.PUBLIC_WARRANTY_TEST_MOBILE=oldDevice.details.mobile;
 assert.equal((await publicRequest({mode:'request',details:{...oldDevice.details,nationalId:''}})).status,400);
 const oldResponse=await context.run(actors[1],()=>publicRequest(oldDevice));
 assert.equal(oldResponse.status,200,await oldResponse.clone().text());
 assert.equal((await oldResponse.json()).legacyCodeOnly,true);
 assert.ok(sentSms[0].MessageText.includes(publicCode));
 deliveryState=2;
 const undelivered=await (await statusOf(oldDevice.details)).json();
 assert.equal(undelivered.deliveryStatus,'failed');
 assert.equal(undelivered.activationCode,publicCode);
 deliveryState=1;
 assert.equal(sql.prepare('SELECT day FROM service_activations WHERE serial=?').get(oldDevice.details.serial),undefined);
 assert.ok(!sentSms[1].MessageText.includes('شروع گارانتی'));
 const event=sql.prepare("SELECT data FROM flow_entities WHERE type='phone_activation_event' AND json_extract(data,'$.serial')=?").get(oldDevice.details.serial);
 assert.equal(JSON.parse(event.data).customer.nationalId,oldDevice.details.nationalId);
 assert.equal((await publicRequest(oldDevice)).status,200);
 assert.equal(sentSms.length,2);
 const publicCodeHistory=(await history(actors[1],{view:'history',q:oldDevice.details.serial,kind:'public-legacy-code'})).data.rows;
 assert.equal(publicCodeHistory.length,1,'A repeat of the same public request does not create another history row');
 assert.equal(publicCodeHistory[0].channel,'site');
 assert.equal(publicCodeHistory[0].months,undefined);
 assert.equal((await history(actors[1],{view:'history',q:details.serial,kind:'first'})).data.rows[0].channel,'site');
 assert.equal((await history(actors[1],{view:'history',q:serial,kind:'first'})).data.rows[0].channel,'staff');
 const generatedSerial='T-14050911-0001',generatedBuyer=testBuyer(3);
 env.PUBLIC_WARRANTY_TEST_MOBILE=generatedBuyer.mobile;
 const requestGenerated=()=>publicRequest({mode:'request',details:{...details,...generatedBuyer,serial:generatedSerial}});
 sql.prepare("INSERT INTO serial_runs(id,product_id,actor,day,payload,created) VALUES('public-generated-run','phone-oxygen','owner','2026-12-02','{}',?)").run(now);
 sql.prepare("INSERT INTO serial_reservations(serial,run_id,product_id) VALUES(?,'public-generated-run','phone-oxygen')").run(generatedSerial);
 assert.equal((await requestGenerated()).status,409,'reserved chassis must exist in inventory');
 seedPublic.run('device:'+generatedSerial,JSON.stringify({code:generatedSerial,product:'phone-oxygen'}),now);
 assert.equal((await requestGenerated()).status,200);
 assert.ok(sql.prepare('SELECT day FROM service_activations WHERE serial=?').get(generatedSerial));
 sentSms.length=0;
 env.PUBLIC_WARRANTY_ACTIVATION='0';
 const guestTest=await context.run(manager,()=>publicRequest({mode:'test-sms'}));
 assert.equal(guestTest.status,403);
 const adminTest=()=>context.run({userId:'test-panel-admin',email:'admin@test.local',name:'Admin',isAdmin:true,permissions:perms},()=>settingsApi.POST(request('/api/admin/sms-panel','POST')));
 const asAdmin=fn=>context.run({userId:'test-panel-admin',email:'admin@test.local',name:'Admin',isAdmin:true,permissions:perms},fn);
 const panel={mode:'save-panel',apiKey:'private-panel-test-key',line:'۳۰۰۰۰۰۰۰۰۰',mobile:'۰۹۱۲۲۲۲۲۲۲۲'};
 assert.equal((await context.run(manager,()=>publicRequest(panel))).status,403);
 const settingsApi=load('app/api/admin/sms-panel/route.ts');
 assert.equal((await context.run(manager,()=>settingsApi.GET())).status,403);
 env.PUBLIC_WARRANTY_TEST_MOBILE=details.mobile;
 const panelRead=await asAdmin(()=>settingsApi.GET());
 assert.deepEqual(await panelRead.json(),{hasKey:true,line:'3000000000',mobile:details.mobile,warrantyMode:'off'});
 const saved=await asAdmin(()=>settingsApi.PUT(request('/api/admin/sms-panel','PUT',panel)));
 assert.equal(saved.status,200,await saved.clone().text());
 assert.deepEqual(await saved.json(),{hasKey:true,line:'3000000000',mobile:'09122222222',warrantyMode:'off'});
 assert.ok(!new TextDecoder().decode(objects.get('private-settings/sms-panel.v1')).includes(panel.apiKey));
 delete env.SMSIR_API_KEY;delete env.SMSIR_LINE_NUMBER;
 assert.equal((await asAdmin(()=>publicRequest({...panel,apiKey:''}))).status,200);
 const sms=await adminTest();assert.equal(sms.status,200,await sms.clone().text());assert.deepEqual(await sms.json(),{accepted:true,messageId:12,mobileLast4:'2222'});
 assert.deepEqual(sentSms[0].Mobiles,['09122222222']);assert.equal(sentSms.length,1);assert.ok(sentSms[0].MessageText.endsWith('\nلغو11'));
 assert.equal((await adminTest()).status,200);assert.equal(sentSms.length,2);
 assert.deepEqual(sentSms[1],sentSms[0]);
 const linkTestPath='/api/admin/sms-panel?test=warranty-link';
 const warrantyCount=sql.prepare('SELECT COUNT(*) n FROM service_activations').get().n;
 assert.equal((await context.run(manager,()=>settingsApi.POST(request(linkTestPath,'POST')))).status,403);
 assert.equal((await asAdmin(()=>settingsApi.POST(request(linkTestPath,'POST',undefined,{origin:'https://untrusted.test'})))).status,403);
 assert.equal(sentSms.length,2);
 const link=await asAdmin(()=>settingsApi.POST(new Request('http://127.0.0.1:3000'+linkTestPath,{
  method:'POST',headers:{origin:base,'x-forwarded-host':'test.local','x-forwarded-proto':'https'},
 })));
 assert.equal(link.status,200,await link.clone().text());
 assert.deepEqual(await link.json(),{accepted:true,messageId:12,mobileLast4:'2222',warrantyLink:base+'/warranty/activate'});
 assert.deepEqual(sentSms[2].Mobiles,['09122222222']);
 assert.ok(sentSms[2].MessageText.endsWith(base+'/warranty/activate\nلغو11'));
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM service_activations').get().n,warrantyCount);
 const linkReport=await load('lib/sms-report.ts').listSmsReports(new URLSearchParams({purpose:'warranty_link_test'}));
 assert.equal(linkReport.entries[0].purpose,'warranty_link_test');
 console.log('PASS test SMS link: admin-only, validated public origin behind IIS, saved number and report.');
 const reportPath='/api/phone-activation?view=report';
 const reportFor=(user,headers)=>context.run(user,()=>phoneApi.GET(request(reportPath,'GET',undefined,headers)));
 assert.equal((await reportFor(manager)).status,403);
 assert.equal((await reportFor(actors[0],{'x-assistant-account':'different'})).status,409);
 assert.equal((await reportFor(actors[0])).status,403,'disabled specialist cannot read the report');
 const reportResponse=await reportFor(actors[1]);
 assert.equal(reportResponse.status,200,await reportResponse.clone().text());
 const report=await reportResponse.json();
 assert.equal(report.accountId,actors[1].userId);
 assert.equal(report.daily.length,30);
 assert.equal(report.monthly.length,6);
 assert.equal(report.daily.at(-1).site,3,'the site channel includes both registered warranties and the legacy public form');
 assert.equal(Object.hasOwn(report.daily.at(-1),'siteLegacyCodes'),false);
 assert.ok(report.daily.at(-1).staff>0);
 assert.equal(report.monthly.at(-1).partial,report.today<report.monthly.at(-1).end);
 assert.ok(report.monthly.every(month=>month.total===month.site+month.staff));
 assert.ok(!JSON.stringify(report).includes(details.serial));

 const fakeActivation=sql.prepare("INSERT INTO service_activations(serial,day,months,source,created,actor) VALUES(?,?,24,?,?,?)");
 for(const [serial,day,source] of [
  ['REPORT-ESFAND','2026-03-20','phone-activation'],
  ['REPORT-FARVARDIN','2026-03-21','public-warranty'],
  ['WARRANTY-TEST-REPORT','2026-03-21','public-warranty'],
  ['REPORT-CORRECTION','2026-03-21','legacy-correction'],
  ['REPORT-IMPORT','2026-03-21','legacy-import'],
  ['REPORT-FUTURE','2026-03-24','phone-activation'],
 ])fakeActivation.run(serial,day,source,now,'test');
 const legacyReportEntry=sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'phone_activation_event',?,1,?,?)");
 for(const [serial,day] of [
  ['REPORT-FARVARDIN','2026-03-20'],
  ['REPORT-LEGACY-SITE','2026-03-21'],
  ['REPORT-LEGACY-SITE','2026-03-22'],
  ['REPORT-IMPORT','2026-03-21'],
  ['WARRANTY-TEST-REPORT-LEGACY','2026-03-21'],
 ])legacyReportEntry.run(crypto.randomUUID(),JSON.stringify({purpose:'activate',actorId:'public-warranty',legacyCodeOnly:true,serial,day}),now,now);
 const fixed=await load('lib/warranty-activation-report.ts').warrantyActivationReport(db,'2026-03-23');
 const dayTotals=Object.fromEntries(fixed.daily.map(row=>[row.day,[row.site,row.staff]]));
 assert.equal(fixed.monthDays.length,31);
 assert.equal(fixed.monthDays[0].day,'2026-03-21');
 assert.equal(fixed.monthDays.at(-1).site,null);
 const detail=await load('lib/warranty-activation-report.ts').warrantyActivationDay(db,'2026-03-23','2026-03-21','site',1);
 assert.equal(detail.rows.length,2);
 assert.ok(detail.rows.some(row=>row.serial==='REPORT-LEGACY-SITE'));
 const detailResponse=await context.run(actors[1],()=>phoneApi.GET(request('/api/phone-activation?view=report-day&day='+detailsDay()+'&source=site')));
 assert.equal(detailResponse.status,200);
 assert.ok((await detailResponse.json()).rows.some(row=>row.serial===details.serial&&row.customer.mobile===details.mobile));
 function detailsDay(){return publicWarrantyRow().day;}

 assert.deepEqual(Array.from(dayTotals['2026-03-20']),[0,1]);
 assert.deepEqual(Array.from(dayTotals['2026-03-21']),[2,0]);
 assert.deepEqual(Array.from(dayTotals['2026-03-22']),[0,0]);
 assert.deepEqual(Array.from(dayTotals['2026-03-23']),[0,0]);
 assert.equal(fixed.monthly.at(-2).total,1);
 assert.equal(fixed.monthly.at(-1).total,2);
 assert.deepEqual([fixed.monthly.at(-1).site,fixed.monthly.at(-1).staff],[2,0]);
 assert.deepEqual([fixed.monthly.at(-2).site,fixed.monthly.at(-2).staff],[0,1]);
 assert.equal(fixed.monthly.at(-1).start,'2026-03-21');
 assert.equal(fixed.monthly.at(-2).end,'2026-03-20');
 assert.equal(fixed.monthly.at(-1).end,'2026-04-20');
 assert.equal(fixed.monthly.at(-1).partial,true);
 fakeActivation.run('REPORT-FARVARDIN-LAST','2026-04-20','phone-activation',now,'test');
 fakeActivation.run('REPORT-ORDIBEHESHT-FIRST','2026-04-21','public-warranty',now,'test');
 const lastDay=await load('lib/warranty-activation-report.ts').warrantyActivationReport(db,'2026-04-20');
 assert.equal(lastDay.monthly.at(-1).partial,false);
 assert.equal(lastDay.monthly.at(-1).total,4);
 assert.equal(lastDay.monthly.at(-1).site,2,'The 31-day month includes its first day outside the rolling 30-day chart');
 assert.equal(lastDay.monthly.at(-1).staff,2);
 const firstDay=await load('lib/warranty-activation-report.ts').warrantyActivationReport(db,'2026-04-21');
 assert.equal(firstDay.monthly.at(-2).total,4);
 assert.equal(firstDay.monthly.at(-1).total,1);
 console.log('PASS activation report: same permissions as issuance, no personal data, distinct paths, Persian New Year, and test/correction/import exclusion.');

 const readiness=async()=>await (await publicApi.GET(request('/api/public-warranty?view=readiness'))).json();
 const changeMode=mode=>asAdmin(()=>settingsApi.PUT(request('/api/admin/sms-panel','PUT',{...panel,apiKey:'',warrantyMode:mode})));
 assert.deepEqual(await readiness(),{ready:false});
 delete env.PUBLIC_WARRANTY_ACTIVATION;
 delete env.PUBLIC_WARRANTY_TEST_MOBILE;
 assert.deepEqual(await readiness(),{ready:true},'existing saved panel works without additional host settings');
 env.PUBLIC_WARRANTY_ACTIVATION='0';
 env.PUBLIC_WARRANTY_TEST_MOBILE=details.mobile;
 assert.equal((await changeMode('invalid')).status,400);
 assert.equal((await changeMode('public')).status,200);
 assert.deepEqual(await readiness(),{ready:true});
 sql.prepare("DELETE FROM login_attempts WHERE key LIKE 'public-warranty:%'").run();
 const customerRequest={mode:'request',details:{...details,...testBuyer(4,'09350000000'),serial:'LINK-CUSTOMER'}};
 sentSms.length=0;
 const customerResponse=await publicRequest(customerRequest);
 assert.equal(customerResponse.status,200,await customerResponse.clone().text());
 assert.equal(sentSms.length,2);
 assert.ok(sentSms[0].MessageText.includes(publicCode));
 assert.deepEqual(sentSms[0].Mobiles,[customerRequest.details.mobile]);
 assert.equal(sentSms[0].lineNumber,Number('3000000000'));
 assert.equal(sentSms[0].SendDateTime,null);
 assert.equal((await publicRequest(customerRequest)).status,200);
 assert.equal(sentSms.length,2);
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.codeAcceptedAt','2000-01-01T00:00:00Z') WHERE id=?").run(issuanceId(customerRequest.details.serial));
 deliveryState=null;
 const unconfirmedDelivery=await (await statusOf(customerRequest.details)).json();
 assert.equal(unconfirmedDelivery.deliveryStatus,'unknown');
 assert.equal(unconfirmedDelivery.activationCode,publicCode);
 const stalledId=issuanceId(customerRequest.details.serial);
 const stalled=sql.prepare("UPDATE flow_entities SET created=?,data=json_set(json_remove(data,'$.shownOnSite','$.codeAcceptedAt','$.codeMessageId'),'$.deliveryStatus','pending','$.codeStatus','pending','$.sendingAt',?,'$.deliveryCheckedAt',?) WHERE id=?");
 const stamp=new Date().toISOString();
 stalled.run(new Date(Date.now()-55000).toISOString(),stamp,stamp,stalledId);
 assert.equal((await (await statusOf(customerRequest.details)).json()).activationCode,undefined);
 stalled.run(new Date(Date.now()-60000).toISOString(),stamp,stamp,stalledId);
 assert.equal((await statusOf({...customerRequest.details,address:'wrong'})).status,409);
 assert.equal((await (await statusOf(customerRequest.details)).json()).activationCode,publicCode);
 assert.equal((await (await publicRequest(customerRequest)).json()).activationCode,publicCode);
 assert.equal(sentSms.length,2);
 deliveryState=1;
 assert.equal((await changeMode('pilot')).status,200);
 assert.equal((await publicRequest(customerRequest)).status,403);
 assert.equal((await changeMode('off')).status,200);
 assert.deepEqual(await readiness(),{ready:false});
 assert.equal((await publicRequest(customerRequest)).status,503);
 assert.equal(sentSms.length,2);

 const staffLookup=(await readPhone(actors[1],oldDevice.details.serial)).data;
 const staffRegistration=await writePhone(actors[1],draft(staffLookup,'activate',{productId:'phone-oxygen',customer:testBuyer(2)}));
 assert.equal(staffRegistration.status,200,JSON.stringify(staffRegistration));
 const combined=(await history(actors[1],{view:'history',q:oldDevice.details.serial})).data.rows;
 const publicCodeRow=combined.find(row=>row.kind==='public-legacy-code');
 assert.equal(publicCodeRow.channel,'site');
 assert.equal(publicCodeRow.activatedAt,undefined,'The older public code must not inherit the later staff warranty date');
 assert.equal(combined.find(row=>row.kind==='first').channel,'staff');

 await changeMode('public');
 const paritySerial='STAFF-SMS-PARITY-PUBLIC',parityStart=sentSms.length;
 sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)")
  .run('device:'+paritySerial,JSON.stringify({code:paritySerial,product:'phone-oxygen',warrantyMonths:24}),now);
 assert.equal((await publicRequest({mode:'request',details:{...details,...testBuyer(5,'09351000000'),serial:paritySerial}})).status,200);
 const publicMessages=sentSms.slice(parityStart);
 assert.equal(publicMessages.length,2);
 sql.prepare("UPDATE app_members SET status='active' WHERE id=?").run(actors[0].userId);
 for(const [index,staff] of actors.entries()){
  const lookedUp=(await readPhone(staff,'STAFF-SMS-'+index)).data;
  const buyer=testBuyer(6+index);
  const optedIn=draft(lookedUp,'activate',{productId:'phone-oxygen',customer:buyer,sendSms:true});
  const sentBefore=sentSms.length;
  const issued=await writePhone(staff,optedIn);
  assert.equal(issued.status,200,JSON.stringify(issued));
  assert.deepEqual(issued.data.sms,{code:'sent',welcome:'sent'});
  assert.deepEqual(sentSms.slice(sentBefore),publicMessages.map(message=>({...message,Mobiles:[buyer.mobile]})));
  assert.deepEqual((await writePhone(staff,optedIn)).data.sms,issued.data.sms);
  assert.equal(sentSms.length,sentBefore+2,'retry cannot send customer SMS again');
  assert.equal((await writePhone(staff,{...optedIn,sendSms:false})).status,409);
 }
 const optedOut=(await readPhone(actors[1],'STAFF-SMS-OFF')).data;
 const beforeOff=sentSms.length;
 assert.equal((await writePhone(actors[1],draft(optedOut,'activate',{productId:'phone-oxygen',customer:testBuyer(8),sendSms:false}))).data.sms,undefined);
 assert.equal(sentSms.length,beforeOff);
 const reissue=(await readPhone(actors[1],optedOut.device.serial)).data;
 assert.equal((await writePhone(actors[1],draft(reissue,'activate',{sendSms:true}))).status,400);
 const rejected=(await readPhone(actors[1],'STAFF-SMS-PROVIDER-FAILURE')).data;
 smsAccepted=false;
 const rejectedSms=await writePhone(actors[1],draft(rejected,'activate',{productId:'phone-oxygen',customer:testBuyer(9),sendSms:true}));
 smsAccepted=true;
 assert.equal(rejectedSms.status,200);
 assert.deepEqual(rejectedSms.data.sms,{code:'unconfirmed',welcome:'skipped'});
 assert.ok(sql.prepare('SELECT 1 FROM service_activations WHERE serial=?').get(rejected.device.serial));
 console.log('PASS staff warranty SMS: both specialist profiles use the public messages, opt-out suppresses SMS, duplicate request sends once and provider failure preserves activation.');

 const resendInfo=async(user,serial)=>{
  const response=await context.run(user,()=>phoneApi.GET(request('/api/phone-activation?view=resend&serial='+serial)));
  return {status:response.status,...await response.json()};
 };
 assert.equal((await resendInfo(manager,paritySerial)).status,403);
 for(const [index,serial] of [paritySerial,optedOut.device.serial,rejected.device.serial].entries()){
  const staff=actors[index%2],start=sentSms.length;
  const snapshot=()=>sql.prepare('SELECT * FROM service_activations WHERE serial=?').get(serial);
  const eventCount=()=>sql.prepare("SELECT count(*) n FROM flow_entities WHERE type='phone_activation_event'").get().n;
  const previous=snapshot(),events=eventCount();
  if(index===2)sql.prepare("UPDATE flow_entities SET data=json_remove(data,'$.protectedCode') WHERE type='phone_activation_event' AND json_extract(data,'$.serial')=?").run(serial);
  const info=await resendInfo(staff,serial);
  assert.equal(info.needsCode,index===2,JSON.stringify(info));
  const resend={mode:'resend',id:crypto.randomUUID(),serial,confirmed:true,token:info.token};
  assert.equal((await writePhone(staff,{...resend,mobile:'09111111111'})).status,400);
  assert.equal((await writePhone(staff,{...resend,token:'stale'})).status,409);
  if(index===2){
   assert.equal((await writePhone(staff,resend)).status,400);
   resend.deviceCode='۱۲۳۰۱۲۳۴۵۶';smsAccepted=false;
  }
  const reply=await writePhone(staff,resend);
  smsAccepted=true;
  assert.equal(reply.status,200,JSON.stringify(reply));
  assert.equal(reply.data.status,index===2?'unconfirmed':'sent');
  assert.equal((await writePhone(staff,resend)).status,409);
  assert.equal((await writePhone(staff,{...resend,id:crypto.randomUUID()})).status,409);
  assert.equal(sentSms.length,start+1);
  assert.deepEqual(sentSms.at(-1).Mobiles,[index===0?'09351000000':testBuyer(7+index).mobile]);
  assert.ok(sentSms.at(-1).MessageText.includes(publicCode));
  assert.equal((await resendInfo(staff,serial)).attempts[0].status,reply.data.status);
  assert.deepEqual(snapshot(),previous);assert.equal(eventCount(),events);
 }
 console.log('PASS resend: site, staff, old challenge, account, destination, history, cooldown and unchanged warranty.');
 const notifier=load('lib/sms-credit.ts');
 const creditApi=load('app/api/admin/sms-report/route.ts');
 const creditRequest=()=>creditApi.GET(request('/api/admin/sms-report?view=credit'));
 assert.equal((await context.run(manager,creditRequest)).status,403);
 assert.deepEqual(await (await asAdmin(creditRequest)).json(),{credit:250,warningThreshold:100});
 const office=actor('sms-office-manager'),treasurer=actor('sms-treasurer');
 const retired=actor('sms-retired'),external=actor('sms-agent',{...perms,salesAgentId:'agent1'});
 for(const [member,roles] of [[office,['office-manager','treasurer']],[treasurer,['treasurer']],[retired,['treasurer']],[external,['office-manager']]]){
  put('member-role-assignment:'+member.userId,'member_role_assignment',{memberId:member.userId,bindings:roles.map(profileId=>({profileId}))});
 }
 const deskMobile='09121000001',treasurerMobile='09121000002';
 const contacts=load('lib/member-contact.ts');
 await contacts.memberContactWrite(db,office.userId,{mobile:deskMobile,contactEmail:''},now).run();
 await contacts.memberContactWrite(db,treasurer.userId,{mobile:treasurerMobile,contactEmail:''},now).run();
 sql.prepare("UPDATE app_members SET status='disabled' WHERE id=?").run(retired.userId);
 const smsAlerts=()=>sql.prepare("SELECT data FROM flow_entities WHERE type='inbox_thread' AND id LIKE 'sms-credit:%' ORDER BY id").all().map(row=>JSON.parse(row.data));
 const alertSmsStart=sentSms.length;
 panelCredit=75;
 await notifier.scanSmsCredit();
 await notifier.scanSmsCredit();
 assert.equal(smsAlerts().length,2,'Each active target gets the advance warning only once');
 assert.deepEqual(smsAlerts().map(alert=>alert.recipientId).sort(),[office.userId,treasurer.userId].sort());
 assert.ok(smsAlerts().every(alert=>alert.lastMessage.includes('۷۵')));
 const warningSms=sentSms.slice(alertSmsStart);
 assert.deepEqual(warningSms.map(sms=>sms.Mobiles[0]).sort(),[deskMobile,treasurerMobile].sort());
 assert.ok(warningSms.every(({MessageText})=>MessageText==='هشدار نفس‌یار\nماندهٔ پنل پیامک ۷۵ واحد است. لطفاً شارژ کنید.\nلغو11'&&MessageText.length<=70));
 const afterWarning=sentSms.length;
 sql.prepare("DELETE FROM login_attempts WHERE key LIKE 'public-warranty:sms-credit-monitor:%'").run();
 panelCredit=0;
 await notifier.scanSmsCredit();
 assert.equal(sentSms.length,afterWarning,'An empty SMS panel is never asked to send the recharge alert');
 assert.equal(smsAlerts().filter(alert=>alert.lastMessage==='هشدار نفس‌یار\nاعتبار پیامک تمام شد. لطفاً پنل را شارژ کنید.').length,2);
 sql.prepare("DELETE FROM login_attempts WHERE key LIKE 'public-warranty:%'").run();
 const fallbackInput={mode:'request',details:{...details,...testBuyer(10),serial:'TEST-OLD-BALANCE',deviceCode:'0000000000'}};
 smsAccepted=false;providerFailureCode=102;
 const fallback=await publicRequest(fallbackInput);
 assert.equal(fallback.status,200,await fallback.clone().text());
 const fallbackData=await fallback.json();
 assert.equal(fallbackData.activationCode,'00000');
 assert.equal(fallbackData.legacyCodeOnly,true);
 assert.equal(fallbackData.codeStatus,'unconfirmed');
 assert.equal(sql.prepare('SELECT day FROM service_activations WHERE serial=?').get(fallbackInput.details.serial),undefined);
 assert.equal(smsAlerts().length,4,'The insufficient-credit warning also goes to both targets without duplicates');
 const sentBeforeRetry=sentSms.length;
 assert.deepEqual(await (await publicRequest(fallbackInput)).json(),fallbackData);
 assert.equal(sentSms.length,sentBeforeRetry);
 const changedMobile=await publicRequest({mode:'request',details:{...fallbackInput.details,mobile:'09121111111'}});
 assert.equal(changedMobile.status,409);
 assert.equal((await changedMobile.json()).activationCode,undefined);
 providerFailureCode=12;
 const unrelatedFailure=await publicRequest({mode:'request',details:{...details,...testBuyer(11),serial:'TEST-OLD-PANEL-FAILURE'}});
 assert.equal((await unrelatedFailure.json()).activationCode,publicCode);
 assert.equal(smsAlerts().length,4,'Non-credit SMS errors do not send a recharge alert');
 const unread=load('lib/inbox.ts').unreadDirectMessages;
 assert.equal((await unread(office.userId)).count,2);
 assert.equal((await unread(treasurer.userId)).count,2);
 const fallbackRows=(await history(actors[1],{view:'history',device:fallbackInput.details.serial})).data.rows;
 assert.equal(fallbackRows[0].smsStatus,'shown');
 assert.equal(fallbackRows[0].activationCode,undefined);
 smsAccepted=true;providerFailureCode=0;
 const grouped=(await history(actors[1],{view:'history',q:oldDevice.details.serial,grouped:'1'})).data.groups;
 assert.equal(grouped.length,1);
 assert.deepEqual([grouped[0].count,grouped[0].siteCount,grouped[0].staffCount],[2,1,1]);
 const attempts=(await history(actors[1],{view:'history',device:oldDevice.details.serial})).data.rows;
 assert.equal(attempts.length,2);
 assert.equal(attempts.find(row=>row.channel==='site').smsStatus,'shown');
 assert.equal(attempts.find(row=>row.channel==='staff').smsStatus,'skipped');
 console.log('PASS SMS balance and 102 fallback: authenticated credit lookup, both roles alerted, safe same-request replay, grouped device history and per-attempt SMS status.');

 console.log('PASS public warranty: gate, origin, known device, pilot number, single submission, warranty before SMS, normal SMS path, retry, two SMS and replay.');

 const newDevice=serial=>seedPublic.run('device:'+serial,JSON.stringify({code:serial,product:'phone-oxygen',warrantyMonths:24}),now);
 const ordinarySerial='BUYER-ORDINARY-2';
 newDevice(ordinarySerial);
 await changeMode('public');
 const differentId=testBuyer(12),differentPhone=testBuyer(13);
 for(const buyer of [{...differentId,mobile:details.mobile},{...differentPhone,nationalId:details.nationalId}]){
  const blocked=await publicRequest({mode:'request',details:{...details,...buyer,serial:ordinarySerial}},{'cf-connecting-ip':'192.0.2.10'});
  assert.equal(blocked.status,409);
  assert.match((await blocked.json()).error,/فعال‌سازی گروهی/);
 }
 const staffOrdinary=(await readPhone(actors[1],ordinarySerial)).data;
 const staffBlocked=await writePhone(actors[1],draft(staffOrdinary,'activate',{customer:{...differentId,mobile:details.mobile}}));
 assert.equal(staffBlocked.status,409);
 assert.match(staffBlocked.data.error,/فعال‌سازی گروهی/);
 assert.equal(sql.prepare('SELECT day FROM service_activations WHERE serial=?').get(ordinarySerial),undefined);
 const identityService=load('lib/activation-customer-identity.ts');
 const legacyBuyer=testBuyer(44);
 const legacyIdentityRow=sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'legacy_activation_event',?,1,?,?)");
 for(const mobile of [legacyBuyer.mobile,legacyBuyer.mobile.slice(1),'98'+legacyBuyer.mobile.slice(1),'+98'+legacyBuyer.mobile.slice(1),'0098'+legacyBuyer.mobile.slice(1)]){
  legacyIdentityRow.run('identity-lookup-legacy',JSON.stringify({event:{status:'0',activeDate:'2025-01-01',deviceSetSerial:'LEGACY-PRIMARY',setSerial:'LEGACY-ALT',serial:'LEGACY-BOARD',details:{mobile,nationalId:legacyBuyer.nationalId}}}),now,now);
  await assert.rejects(identityService.assertActivationIdentity(db,'UNRELATED-DEVICE',{...differentId,mobile:legacyBuyer.mobile}),/فعال‌سازی گروهی/);
  await assert.rejects(identityService.assertActivationIdentity(db,'UNRELATED-DEVICE',{...differentId,nationalId:legacyBuyer.nationalId}),/فعال‌سازی گروهی/);
  for(const serial of ['LEGACY-PRIMARY','LEGACY-ALT','LEGACY-BOARD']){
   await identityService.assertActivationIdentity(db,serial,legacyBuyer);
   const guard=identityService.activationIdentityGuard(serial,legacyBuyer);
   assert.ok(await db.prepare('SELECT 1 WHERE '+guard.condition).bind(...guard.args).first());
  }
  sql.prepare("DELETE FROM flow_entities WHERE id='identity-lookup-legacy'").run();
 }
 const org={name:'مؤسسه آزمایشی',nationalId:'12345678901',mobile:'02145715000'};
 const readGroup=async serial=>{
  const query=new URLSearchParams({serial,purpose:'activate',view:'group-device'});
  const response=await context.run(actors[1],()=>phoneApi.GET(request('/api/phone-activation?'+query)));
  assert.equal(response.status,200);
  return response.json();
 };
 const group=true,dispatchId='test-group-dispatch',invoiceId='test-group-invoice';
 const webBuyer={name:details.name,nationalId:details.nationalId,mobile:details.mobile};
 const webRegistration=()=>sql.prepare('SELECT * FROM service_activations WHERE serial=?').get(details.serial);
 const originalWeb=webRegistration(),webReview=await readGroup(details.serial);
 assert.equal(webReview.siteProfile,true);
 assert.equal(webReview.device.customer,undefined);
 for(const wrong of [{...webBuyer,mobile:differentPhone.mobile},{...webBuyer,nationalId:differentId.nationalId}]){
  assert.equal((await writePhone(actors[1],draft(webReview,'activate',{customer:wrong,group}))).status,409);
 }
 const webReceipts=[];
 for(const sn of ['GROUP-AFTER-WEB-A','GROUP-AFTER-WEB-B',details.serial]){
  if(sn!==details.serial)newDevice(sn);
  const op=draft(await readGroup(sn),'activate',{customer:webBuyer,group});
  const result=await writePhone(actors[1],op);
  assert.equal(result.status,200,JSON.stringify(result.data));
  assert.equal(result.data.first,sn!==details.serial);
  assert.deepEqual((await writePhone(actors[1],op)).data,result.data);
  webReceipts.push({receiptId:op.id,deviceCode:op.deviceCode});
 }
 assert.deepEqual(webRegistration(),originalWeb);
 assert.equal((await readGroup(details.serial)).grouped,false);
 const sendWeb={mode:'group-sms',confirmed:true,devices:webReceipts};
 assert.equal((await writePhone(actors[0],sendWeb)).status,403);
 assert.equal((await writePhone(actors[1],sendWeb)).status,200);
 for(const q of [webBuyer.nationalId,webBuyer.mobile,'+98 '+webBuyer.mobile.slice(1),webBuyer.mobile.replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d])]){
  const result=await history(actors[1],{view:'history',q,grouped:'1'});
  assert.equal(result.status,200);
  for(const sn of ['GROUP-AFTER-WEB-A','GROUP-AFTER-WEB-B',details.serial])assert.ok(result.data.groups.some(row=>row.key===sn));
 }
 assert.equal((await history(manager,{view:'history',q:webBuyer.nationalId})).status,403);
 assert.equal((await writePhone(actors[1],draft(staffOrdinary,'activate',{customer:webBuyer}))).status,409);
 console.log('PASS site buyer, two additional devices, same-owner reissue, history identity search, group SMS and immutable warranty.');
 const firstGroupDevice='GROUP-BUYER-1';
 put('device:'+firstGroupDevice,'build',{saleId:dispatchId});
 put(dispatchId,'sale',{deviceIds:['device:'+firstGroupDevice],dispatchedAt:now,salesOrderId:'test-group-order'});
 put('test-group-order','sales_order',{invoiceId});
 put(invoiceId,'sales_invoice',{reference:'INTERNAL-281',amount:'215000000'});
 for(const [index,serial]of [firstGroupDevice,'GROUP-BUYER-2'].entries()){
  newDevice(serial);
  const review=await readGroup(serial);
  assert.equal(review.saleStatus,index?'missing':'invoiced');
  assert.equal(review.device.dealer,undefined);
  assert.equal(review.device.customer,undefined);
  assert.equal(JSON.stringify(review).includes('INTERNAL-281'),false);
  const forged=await writePhone(actors[1],draft(review,'activate',{customer:org,group:{source:'agent',reference:'fake'}}));
  assert.equal(forged.status,400);
  const operation=draft(review,'activate',{customer:org,group});
  const issued=await writePhone(actors[1],operation);
  assert.equal(issued.status,200,JSON.stringify(issued));
  assert.equal(issued.data.activationCode,publicCode);
  assert.equal(issued.data.first,true);
  assert.deepEqual((await writePhone(actors[1],operation)).data,issued.data);
  const activated=(await readPhone(actors[1],serial)).data;
  assert.equal(activated.device.customer.nationalId,org.nationalId);
  assert.equal((await readGroup(serial)).grouped,true);
  assert.equal((await writePhone(actors[1],draft(activated,'activate',{customer:{...org,nationalId:'12345678902'},group}))).status,409);
  assert.equal((await writePhone(actors[1],draft(activated,'activate',{customer:{...org,mobile:'09123456789'},group}))).status,409);
  assert.equal((await writePhone(actors[1],draft(activated,'activate',{customer:org,group}))).data.activatedDay,issued.data.activatedDay);
 }
 assert.equal(JSON.parse(sql.prepare("SELECT data FROM flow_entities WHERE id=?").get(invoiceId).data).amount,'215000000');
 const raceBuyer=testBuyer(14),raceIds=['GROUP-POLICY-RACE-A','GROUP-POLICY-RACE-B'];
 raceIds.forEach(newDevice);
 const raced=await Promise.all(raceIds.map(serial=>publicRequest({mode:'request',details:{...details,...raceBuyer,serial}},{'cf-connecting-ip':'192.0.2.11'})));
 assert.deepEqual(raced.map(r=>r.status).sort(),[200,409]);
 const groupSms=load('lib/group-warranty-sms.ts');
 const maxPack=groupSms.packGroupWarrantySms(Array.from({length:30},(_,index)=>
  ({receiptId:String(index),serial:'G'.repeat(140)+index,code:'08314'})));
 assert.equal(maxPack.flatMap(part=>part.entries).length,30);
 assert.ok(maxPack.every((part,index)=>part.text.length<=70&&part.text.endsWith('\nلغو11')&&part.text.includes((index+1)+'/'+maxPack.length)));
 const mobileGroup={...org,nationalId:'12345678909',mobile:'09129999999'},receipts=[];
 for(const suffix of ['0001','0002','0003','0004']){
  const serial='GROUP-SMS-LONG-'+suffix;
  newDevice(serial);
  const review=await readGroup(serial);
  const operation=draft(review,'activate',{customer:mobileGroup,group:true});
  assert.equal((await writePhone(actors[1],operation)).status,200);
  receipts.push({receiptId:operation.id,deviceCode:operation.deviceCode});
 }
 const smsDraft={mode:'group-sms',confirmed:true,devices:receipts};
 const beforeGroupSms=sentSms.length;
 assert.equal((await writePhone(actors[0],smsDraft)).status,403);
 assert.equal((await writePhone(actors[1],{...smsDraft,devices:[{...receipts[0],deviceCode:'1230123457'}]})).status,409);
 assert.equal(sentSms.length,beforeGroupSms);
 smsAccepted=false;providerFailureCode=12;
 const deniedSms=await writePhone(actors[1],smsDraft);
 smsAccepted=true;providerFailureCode=0;
 assert.equal(deniedSms.data.remaining,receipts.length);
 assert.ok(deniedSms.data.error);
 const afterRejection=sentSms.length;
 let groupSmsResult;
 for(let index=0;index<receipts.length;index++){
  groupSmsResult=await writePhone(actors[1],smsDraft);
  assert.equal(groupSmsResult.status,200,JSON.stringify(groupSmsResult));
  if(!groupSmsResult.data.remaining)break;
 }
 assert.equal(groupSmsResult.data.sentIds.length,receipts.length);
 const newTexts=sentSms.slice(afterRejection);
 assert.equal(newTexts.length,groupSmsResult.data.sentParts);
 assert.ok(newTexts.length>1);
 assert.ok(newTexts.every(sms=>sms.MessageText.length<=70&&sms.Mobiles.length===1&&sms.Mobiles[0]===mobileGroup.mobile));
 for(const suffix of ['0001','0002','0003','0004'])assert.ok(newTexts.some(sms=>sms.MessageText.includes('GROUP-SMS-LONG-'+suffix+': 08314')));
 assert.deepEqual((await writePhone(actors[1],smsDraft)).data,groupSmsResult.data);
 assert.equal(sentSms.length,afterRejection+newTexts.length);
 const uncertainSerial='GROUP-SMS-UNCERTAIN';
 newDevice(uncertainSerial);
 const uncertainActivation=draft(await readGroup(uncertainSerial),'activate',{customer:mobileGroup,group:true});
 assert.equal((await writePhone(actors[1],uncertainActivation)).status,200);
 const uncertainSms={...smsDraft,devices:[{receiptId:uncertainActivation.id,deviceCode:uncertainActivation.deviceCode}]};
 beforeSms=async()=>{throw Error('ETIMEDOUT');};
 const noAck=await writePhone(actors[1],uncertainSms);
 beforeSms=undefined;
 assert.equal(noAck.status,200);
 assert.deepEqual(noAck.data.unconfirmedIds,[uncertainActivation.id]);
 const beforeUnconfirmedReplay=sentSms.length;
 assert.deepEqual((await writePhone(actors[1],uncertainSms)).data.unconfirmedIds,noAck.data.unconfirmedIds);
 assert.equal(sentSms.length,beforeUnconfirmedReplay);
 // New generation: a six-digit serial containing a formerly disallowed fourth digit.
 const serial6='123987',key6='b'.repeat(32),device6='1239875087';
 newDevice(serial6);
 sql.exec("INSERT INTO serial_runs VALUES('six','phone-oxygen','op','today','{\"serialGeneration\":\"HN-SWD-2\"}','now'); INSERT INTO serial_reservations VALUES('123987','six','phone-oxygen');");
 const reg6=load('lib/registered-board.ts'),form6=load('app/warranty/activate/route.ts');
 await assert.rejects(reg6.activationForDevice(db,serial6,device6));
 await assert.rejects(reg6.activationForDevice(db,'00980001',device6));
 sql.exec("INSERT INTO records(id,kind,payload,created) VALUES('f6','firmware','{}','now'); INSERT INTO firmware_files VALUES('f6','k6','f.hex',10,'h6','now','t')");
 sql.prepare("INSERT INTO board_station_jobs(body,firmware_id,file_hash,operator,issued_at,expires,ticket_hash,uid,code,recorded_at,protocol,activation_key) VALUES(?,'f6','h6','op',1,2,'t6','0102030405060708090a0b0c',?,1,'HN-SWD-2',?)").run(serial6,device6,key6);
 const url6=(await reg6.deviceLabels(db,base,[serial6])).get(serial6);
 assert.equal(url6,base+'/warranty/activate?q='+key6);
 const formResponse=await form6.GET(new Request(url6)),html6=await formResponse.text();
 assert.equal(formResponse.status,200);assert.match(formResponse.headers.get('cache-control'),/no-store/);
 assert.ok(html6.includes('readonly value="'+serial6+'"')&&html6.includes('readonly value="'+device6+'"'));
 assert.equal((await form6.GET(new Request(url6+'0'))).status,404);
 if(process.env.QA_IMAGES){fs.writeFileSync(path.join(process.env.QA_IMAGES,'activation.html'),html6);fs.writeFileSync(path.join(process.env.QA_IMAGES,'old.html'),await (await form6.GET(request('/warranty/activate'))).text())}
 assert.equal(sql.prepare("SELECT count(*) n FROM service_activations WHERE serial=?").get(serial6).n,0);
 const buyer6=testBuyer(901);env.PUBLIC_WARRANTY_TEST_MOBILE=buyer6.mobile;
 sql.prepare("DELETE FROM login_attempts WHERE key LIKE 'public-warranty:%'").run();
 const activate6=changes=>publicRequest({mode:'request',details:{...details,...buyer6,serial:serial6,deviceCode:device6,link:key6,...changes}});
 for(const tamper of [{deviceCode:'1230123456'},{serial:'000007'},{serial:'00980001'},{link:'a'.repeat(32)}])assert.ok((await activate6(tamper)).status>=400);
 const smsStart=sentSms.length;
 const activated=await activate6({});assert.equal(activated.status,200,await activated.clone().text());
 assert.ok(sentSms.length>smsStart);
 assert.equal((await activate6({})).status,200);
 assert.equal(sql.prepare("SELECT count(*) n FROM service_activations WHERE serial=?").get(serial6).n,1);
 console.log('PASS HN-SWD-2: QR prefill, no scan mutation, forged fields rejected, no legacy fallback, site activation with fourth digit 9 and replay');
 console.log('PASS grouped SMS: bounded parts, verified recipient, rejection recovery, and no duplicates after failure or replay.');
 console.log('PASS buyer identity: independent phone/national ID restrictions, an atomic race, organization codes for multiple devices, and safe retries.');
 console.log('PASS activation: 10,000 VB-compatible vectors; normalization, leading zeros, roles, account/origin, fresh permissions, rollback, reset freeze/backup contract, retry audit, isolated history and MCP scopes.');
})().catch(e=>{console.error(e);process.exit(1)});
