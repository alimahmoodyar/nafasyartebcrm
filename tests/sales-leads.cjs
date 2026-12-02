const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{size:b.byteLength,body:new Blob([b]).stream(),arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}

const ctx=load('lib/mcp/context.ts').mcpActor,api=load('app/api/sales/leads/route.ts'),sales=load('app/api/sales/route.ts'),quoteApi=load('app/api/sales/quote/route.ts'),catalog=load('lib/mcp/tools.ts'),tasks=load('app/api/tasks/route.ts'),scanner=load('lib/sales-lead-tasks.ts'),domain=load('lib/sales-leads.ts'),duties=load('lib/duties.ts');
let tail=Promise.resolve();const batch=db.batch.bind(db);db.batch=stmts=>{const next=tail.then(()=>batch(stmts));tail=next.catch(()=>{});return next};
const base='https://test.local',today=duties.dayAt(),future=duties.addDay(today,2),now=new Date().toISOString();
const req=(path,body,origin=base)=>new Request(base+path,{method:body?'POST':'GET',headers:{origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
function actor(id,roles,extra={}){const u={userId:'local:'+id,email:id+'@test.local',name:id,isAdmin:false,permissions:{read:[],write:[],eventStages:[],salesRoles:roles,...extra}};sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,created,updated) VALUES(?,?,?,'sales','active',?,?,?,?)").run(id,u.email,id,u.userId,JSON.stringify(u.permissions),now,now);return u}
const manager=actor('manager',['manager']),alice=actor('alice',['staff']),bob=actor('bob',['staff']),finance=actor('finance',['finance']),external=actor('external',['agent'],{salesAgentId:'agent'});
function seed(id,type,data){sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now)}
const row=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return r?{...r,data:JSON.parse(r.data)}:null};
async function get(u,q=''){const r=await ctx.run(u,()=>api.GET(req('/api/sales/leads'+q)));return {status:r.status,data:await r.json()}}
async function post(u,body,route=api,path='/api/sales/leads'){const r=await ctx.run(u,()=>route.POST(req(path,{id:crypto.randomUUID(),confirmed:true,...body})));return {status:r.status,data:await r.json()}}
const fields={mode:'save',revision:0,title:'First opportunity',contactName:'Customer',phone:'۰۹۱۲۱۲۳۴۵۶۷',city:'Tehran',source:'referral',segment:'home',ownerId:'alice',items:[{productId:'product',quantity:2}],interest:'Oxygen device',agentId:'agent',estimatedAmount:'5000',nextAction:'Call customer',nextDue:future,notes:'Actual call request'};
const apply=(u,id,mode,extra={})=>post(u,{leadId:id,revision:row(id).revision,mode,notes:'Actual result',nextAction:'Next call',nextDue:future,...extra});
(async()=>{
 sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('product','product',?,?)").run(JSON.stringify({name:'Device',model:'P1',status:'فعال'}),now);
 seed('agent','sales_agent',{name:'Customer account',ownerId:'alice',active:true,termDays:0,creditLimit:'0',phone:'02112345678',address:'Address',province:'Tehran',city:'Tehran'});seed('price','sales_price',{agentId:'',productId:'product',unitPrice:'1000',active:true});
 assert.equal((await get(finance)).status,403);assert.equal((await get(external)).status,403);assert.equal((await post(alice,{...fields,ownerId:'bob'})).status,403);assert.equal((await post(alice,{...fields,nextAction:''})).status,400);assert.equal((await post(alice,{...fields,confirmed:false})).status,400);
 const body={...fields,id:crypto.randomUUID()},created=await post(alice,body);assert.equal(created.status,200,JSON.stringify(created));assert.equal(created.data.followupPending,false);const id=created.data.id;
 assert.equal((await post(alice,body)).data.repeated,true);assert.equal((await post(alice,{...body,title:'changed'})).status,409);assert.equal((await get(bob)).data.records.length,0);assert.equal((await get(manager)).data.records.length,1);assert.equal((await apply(bob,id,'activity',{activityType:'call',day:today})).status,404);
 const duplicate=await post(bob,{...fields,ownerId:'bob',phone:'+98 912-123-4567'});assert.equal(duplicate.status,409);assert.ok(!JSON.stringify(duplicate).includes(id));assert.equal((await post(alice,{...fields,leadId:id,revision:0})).status,409);
 const task=sql.prepare("SELECT * FROM duty_runs WHERE template_id='sales-lead' AND state='open'").get();assert.ok(task);assert.equal((await post(alice,{mode:'submit',taskId:task.id,revision:task.revision,note:'note only'},tasks,'/api/tasks')).status,400);
 assert.equal((await apply(alice,id,'activity',{activityType:'call',day:today})).status,200);assert.equal(row(id).data.lastContact.day,today);assert.equal(sql.prepare('SELECT state FROM duty_runs WHERE id=?').get(task.id).state,'open');
 assert.equal((await apply(alice,id,'assign',{ownerId:'bob'})).status,403);assert.equal((await apply(manager,id,'assign',{ownerId:'bob'})).status,200);assert.equal((await get(alice)).data.records.length,0);assert.equal((await get(bob)).data.records.length,1);await assert.rejects(()=>duties.taskAccess(task.id,alice));assert.equal(sql.prepare('SELECT state FROM duty_runs WHERE id=?').get(task.id).state,'cancelled');
 assert.equal((await apply(bob,id,'lose',{lossReason:''})).status,400);assert.equal((await apply(bob,id,'lose',{lossReason:'price'})).status,200);assert.equal((await apply(bob,id,'reopen')).status,403);assert.equal((await apply(manager,id,'reopen')).status,200);
 assert.equal((await apply(bob,id,'stage',{stage:'negotiation'})).status,200);
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.ownerId','bob'),revision=revision+1 WHERE id='agent'").run();
 const qr=await ctx.run(bob,()=>quoteApi.POST(req('/api/sales/quote',{agentId:'agent',items:fields.items})));assert.equal(qr.status,200);const quote=await qr.json();
 const order={mode:'order',agentId:'agent',items:fields.items,quoteHash:quote.quoteHash,leadId:id,leadRevision:row(id).revision,requestSource:{channel:'phone',contactName:'Customer',day:today,reference:'Call confirmation'},notes:'Customer accepted'};
 assert.equal((await post(alice,order,sales,'/api/sales')).status,404);assert.equal((await post(bob,{...order,quoteHash:'stale'},sales,'/api/sales')).status,409);assert.equal(row(id).data.stage,'negotiation');
 // Forced transaction failure leaves no order, lead transition or operation log.
 sql.exec("CREATE TRIGGER force_order_failure BEFORE INSERT ON flow_entities WHEN NEW.type='sales_order' BEGIN SELECT RAISE(ABORT,'forced rollback'); END;");const failedId=crypto.randomUUID();assert.equal((await post(bob,{...order,id:failedId},sales,'/api/sales')).status,409);assert.equal(row(id).data.stage,'negotiation');assert.equal(sql.prepare('SELECT id FROM inventory_operations WHERE id=?').get(failedId),undefined);sql.exec('DROP TRIGGER force_order_failure');
 const race=await Promise.all([post(bob,order,sales,'/api/sales'),post(bob,order,sales,'/api/sales')]);assert.equal(race.filter(r=>r.status===200).length,1,JSON.stringify(race));const oid=race.find(r=>r.status===200).data.id;assert.equal(row(id).data.orderId,oid);assert.equal(row(oid).data.leadId,id);assert.equal(row(oid).data.amount,'2000');assert.equal(row(id).data.estimatedAmount,'5000');assert.equal((await get(manager)).data.dashboard.conversionRate,100);
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.ownerId','alice'),revision=revision+1 WHERE id='agent'").run();
 const other=await post(alice,{...fields,phone:'09121111111',segment:'hospital',decisionMaker:'Procurement',tenderDeadline:future});assert.equal(other.status,200);const id2=other.data.id;assert.equal((await apply(alice,id2,'link_order',{orderId:oid})).status,400);
 // Existing-order linkage keeps the same customer/items and is owner-scoped.
 const refreshed=await (await ctx.run(alice,()=>quoteApi.POST(req('/api/sales/quote',{agentId:'agent',items:fields.items})))).json();
 const standalone=await post(alice,{mode:'order',agentId:'agent',items:fields.items,quoteHash:refreshed.quoteHash,requestSource:order.requestSource},sales,'/api/sales');assert.equal(standalone.status,200,JSON.stringify(standalone));assert.equal((await apply(alice,id2,'link_order',{orderId:standalone.data.id})).status,200);assert.equal(row(standalone.data.id).data.leadId,id2);
 const third=await post(alice,{...fields,phone:'09123333333'});assert.equal(third.status,200);const id3=third.data.id;
 // Detect duplicate creation races after phone normalization, without exposing another owner's data.
 const duplicateRace=await Promise.all([post(alice,{...fields,phone:'09122222222'}),post(bob,{...fields,ownerId:'bob',phone:'00989122222222'})]);assert.equal(duplicateRace.filter(r=>r.status===200).length,1);
 // Overdue follow-ups notify the owner and escalate to the sales manager once per due date.
 const overdueId=duplicateRace.find(r=>r.status===200).data.id;
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.nextDue',?),revision=revision+1 WHERE id=?").run(duties.addDay(today,-3),overdueId);
 await scanner.syncLeadTasks();await duties.tickDuties();const overdueTask=sql.prepare("SELECT id FROM duty_runs WHERE template_id='sales-lead' AND period=? AND state='open'").get(overdueId);
 assert.ok(sql.prepare("SELECT id FROM duty_notices WHERE task_id=? AND recipient='manager' AND phase LIKE 'escalate:%'").get(overdueTask.id));const noticeCount=sql.prepare('SELECT COUNT(*) n FROM duty_notices').get().n;await duties.tickDuties();assert.equal(sql.prepare('SELECT COUNT(*) n FROM duty_notices').get().n,noticeCount);
 const mp={user:alice,scope:'read_write',tokenId:null};assert.equal((await catalog.executeTool('get_sales_leads',{leadId:id},base,mp)).records.length,0);await assert.rejects(()=>catalog.executeTool('sales_lead_apply',{id:crypto.randomUUID(),confirmed:true,mode:'lose',leadId:id3,revision:row(id3).revision,lossReason:'other',notes:'No budget'},base,{...mp,scope:'read'}),/read-only/);
 assert.equal((await catalog.executeTool('sales_lead_apply',{id:crypto.randomUUID(),confirmed:true,mode:'lose',leadId:id3,revision:row(id3).revision,lossReason:'other',notes:'No budget'},base,mp)).saved,true);
 // A concurrent owner-permission change is caught by the transaction guard.
 const previousBatch=db.batch,op=crypto.randomUUID(),auditCount=sql.prepare('SELECT COUNT(*) n FROM access_audit').get().n;
 db.batch=async statements=>{db.batch=previousBatch;sql.prepare("UPDATE app_members SET name='Changed Manager' WHERE id='manager'").run();return previousBatch(statements)};
 const staleRole=await post(manager,{id:op,mode:'reopen',leadId:id3,revision:row(id3).revision,ownerId:'alice',nextAction:'Contact again',nextDue:future,notes:'Manager review'});assert.equal(staleRole.status,409);assert.equal(row(id3).data.stage,'lost');assert.equal(sql.prepare('SELECT COUNT(*) n FROM access_audit').get().n,auditCount);
 const report=(await get(manager)).data;assert.equal(report.dashboard.lossReasons.other,1);assert.equal((await get(manager,'?from='+future)).data.records.length,0);
 // Start from an actual booth visit and finish with the specialist's quoted order.
 const desk=load('app/api/events/route.ts'), booth=actor('booth',[]), leader=actor('event-owner',[]);
 const deskPost=(who,b)=>post(who,b,desk,'/api/events');
 async function deskGet(who,query=''){const r=await ctx.run(who,()=>desk.GET(req('/api/events'+query)));return {status:r.status,data:await r.json()}}
 const eventForm={mode:'create',name:'نمایشگاه',place:'تهران',brief:'تجهیزات',start:today,end:future,manager:'event-owner',team:['booth'],mapLink:'https://www.google.com/maps/search/?api=1&query=35.7461%2C51.3744'};
 assert.equal((await deskGet(booth,'?search=alice')).status,403);
 assert((await deskGet(manager,'?search=booth')).data.people.some(p=>p.id==='booth'));
 assert.equal((await deskPost(booth,eventForm)).status,403);
 const createdEvent=await deskPost(manager,eventForm);assert.equal(createdEvent.status,200,JSON.stringify(createdEvent));
 const event=createdEvent.data.id,path='?event='+event;
 const profileSession=load('lib/profile-review.ts').profileSession;
 const managerReview=profileSession({...manager,isAdmin:true},'sales-manager',[]);
 const otherReview=profileSession({...manager,isAdmin:true},'home-sales',[]);
 assert.equal((await deskGet(managerReview)).data.manager,true,'The administrator can open events from the sales-manager role');
 assert.equal((await deskGet(otherReview)).status,403);
 // Stage a PDF and publish only explicit files; company names and mobile/landline retain their own vCard fields.
 const publicEvent='event-'+crypto.randomUUID(),fileId='catalog-'+crypto.randomUUID();
 const upload=load('app/api/events/catalogs/route.ts'),asset=load('app/exhibition/[event]/[card]/asset/route.ts');
 const contactOnly=(await deskPost(manager,{...eventForm,publicSettings:{enabled:true,contact:{landline:'02145715000'},catalogIds:[]}})).data.id;
 const contactOnlyCard=(await deskGet(manager,'?event='+contactOnly)).data.event;
 assert.ok(contactOnlyCard.cardToken,'An enabled event gets a public card with no PDF');
 assert.equal(contactOnlyCard.publicSettings.catalogs.length,0);
 const contactOnlyAsset=await asset.GET(req('/asset?contact=1'),{params:Promise.resolve({event:contactOnly,card:contactOnlyCard.cardToken})});
 assert.equal(contactOnlyAsset.status,200);
 assert.match(await contactOnlyAsset.text(),/TEL;TYPE=WORK,VOICE:02145715000/);
 async function uploadPdf(who,id=fileId,forEvent=publicEvent,contents='%PDF-1.4\nFixture\n%%EOF'){
  const body=new FormData();body.set('event',forEvent);body.set('id',id);body.set('title','کاتالوگ رویداد');
  body.set('file',new File([contents],'catalog.pdf',{type:'application/pdf'}));
  return await ctx.run(who,()=>upload.POST(new Request(base+'/api/events/catalogs',{method:'POST',headers:{origin:base},body})));
 }
 assert.equal((await uploadPdf(booth)).status,403);
 const truncated=await uploadPdf(manager,fileId,publicEvent,'%PDF-1.6\n1 0 obj\n<< /Length 200 >>\nstream\nimage bytes');
 assert.equal(truncated.status,400);
 assert.match((await truncated.json()).error,/انتهای فایل PDF/);
 assert.equal((await uploadPdf(manager)).status,200);
 assert.equal((await uploadPdf(manager)).status,200,'retry stays on the same uploaded file');
 const {MAX_CATALOG_BYTES}=load('lib/exhibition-contract.ts');
 const largeCatalogId='catalog-'+crypto.randomUUID();
 const largePdf=Buffer.alloc(MAX_CATALOG_BYTES,32);
 largePdf.write('%PDF-1.6\n');
 largePdf.write('\n%%EOF',largePdf.length-6);
 const postRaw=(bytes,size)=>ctx.run(manager,()=>upload.POST(new Request(base+'/api/events/catalogs?'+new URLSearchParams({
  event:publicEvent,id:largeCatalogId,title:'کاتالوگ بیمارستانی',filename:'کاتالوگ.pdf',size:String(size)
 }),{method:'POST',headers:{origin:base,'Content-Type':'application/pdf'},body:bytes})));
 assert.equal((await postRaw('x',MAX_CATALOG_BYTES+1)).status,413);
 assert.equal((await postRaw('abc',2)).status,400);
 assert.equal((await postRaw('abc',4)).status,400);
 const largeUpload=await postRaw(largePdf,largePdf.length);
 assert.equal(largeUpload.status,200);assert.equal((await largeUpload.json()).size,largePdf.length);
 const settings={enabled:true,contact:{name:'نفس یار طب - فروش',mobile:'۰۹۱۲۳۴۵۶۷۸۹',landline:'02145715000'},catalogIds:[fileId,largeCatalogId]};
 const publicForm={...eventForm,event:publicEvent,publicSettings:settings};
 assert.equal((await deskPost(manager,publicForm)).status,200);
 assert.equal((await deskPost(manager,publicForm)).status,200,'retry does not duplicate event');
 const listing=(await deskGet(booth,'?event='+publicEvent)).data.event;
 const landing=load('app/exhibition/[event]/[card]/route.ts');
 const landingResponse=await landing.GET(req('/exhibition'),{params:Promise.resolve({event:publicEvent,card:listing.cardToken})});
 const publicHtml=await landingResponse.text();
 assert.equal(landingResponse.status,200);
 assert.ok(publicHtml.includes('/read?catalog='+fileId)&&publicHtml.includes('/read?catalog='+largeCatalogId));
 assert.ok(publicHtml.indexOf('/asset?contact=1')<publicHtml.indexOf('/read?catalog='));
 assert.doesNotMatch(publicHtml,/<script|<iframe|<link[^>]+preload/i);
 console.log('Public catalog landing HTML:',Buffer.byteLength(publicHtml),'bytes for two catalogs');
 assert.ok(listing.cardToken);assert.equal(listing.publicCards,undefined);assert.equal(listing.publicSettings,undefined);
 const leaderCard=(await deskGet(leader,'?event='+publicEvent)).data.event.cardToken;
 assert.notEqual(listing.cardToken,leaderCard,'each person has a different public card');
 const getAsset=(token,query)=>asset.GET(req('/asset?'+query),{params:Promise.resolve({event:publicEvent,card:token})});
 const managerCatalog=(who,event,id)=>ctx.run(who,()=>upload.GET(req('/api/events/catalogs?event='+event+'&catalog='+id)));
 const contact=await getAsset(listing.cardToken,'contact=1');
 assert.equal(contact.status,200);const card=await contact.text();
 assert.match(card,/FN:نفس یار طب - فروش/);assert.match(card,/ORG:نفس یار طب\r?\n/);
 assert.match(card,/TEL;TYPE=CELL,VOICE:09123456789/);assert.match(card,/TEL;TYPE=WORK,VOICE:02145715000/);
 assert.match(card,/URL:https:\/\/www\.nafasyar\.com\//);
 // Upgrade an existing printed-event configuration while preserving staff card access rules.
 sql.prepare("UPDATE flow_entities SET data=json_remove(data,'$.eventCardToken') WHERE id=?").run(publicEvent);
 const migration=fs.readFileSync(root+'/drizzle/0038_exhibition_public_card.sql','utf8');
 sql.exec(migration);
 const general=(await deskGet(manager,'?event='+publicEvent)).data.event.eventCardToken;
 assert.match(general,/^[a-f0-9-]{36}$/);
 assert.notEqual(general,leaderCard);
 assert.equal((await deskGet(booth,'?event='+publicEvent)).data.event.eventCardToken,undefined);
 sql.exec(migration);
 assert.equal((await deskGet(manager,'?event='+publicEvent)).data.event.eventCardToken,general);
 sql.prepare("UPDATE app_members SET status='inactive' WHERE id=?").run('event-owner');
 assert.equal((await getAsset(general,'contact=1')).status,200);
 assert.equal((await getAsset(general,'catalog='+fileId)).status,200);
 assert.equal((await getAsset(leaderCard,'contact=1')).status,404);
 sql.prepare("UPDATE app_members SET status='active' WHERE id=?").run('event-owner');
 const pdf=await getAsset(listing.cardToken,'catalog='+fileId);
 assert.equal(pdf.status,200);assert.match(await pdf.text(),/^%PDF-/);
 const largeDownload=await getAsset(listing.cardToken,'catalog='+largeCatalogId);
 assert.equal(largeDownload.status,200);
 assert.equal(Buffer.compare(Buffer.from(await largeDownload.arrayBuffer()),largePdf),0);
 const extraCatalog='catalog-'+crypto.randomUUID();
 assert.equal((await uploadPdf(manager,extraCatalog,'event-'+crypto.randomUUID())).status,200);
 assert.equal((await getAsset(listing.cardToken,'catalog='+extraCatalog)).status,404);
 assert.equal((await managerCatalog(manager,publicEvent,extraCatalog)).status,404);
 assert.equal((await managerCatalog(leader,publicEvent,fileId)).status,403);
 assert.equal((await deskPost(manager,{mode:'public_settings',event:publicEvent,revision:row(publicEvent).revision,publicSettings:{...settings,catalogIds:[extraCatalog]}})).status,403);
 assert.equal((await deskPost(leader,{mode:'public_settings',event:publicEvent,revision:1,publicSettings:settings})).status,403);
 const presentation={mode:'visit',event:publicEvent,revision:0,draft:true,presented:true,fields:{phone:'۰۹۱۲۸۷۶۵۴۳۲'}};
 assert.equal((await deskPost(booth,{...presentation,id:'visit-'+crypto.randomUUID(),fields:{phone:''}})).status,400);
 for(let index=0;index<2;index++)assert.equal((await deskPost(booth,{...presentation,id:'visit-'+crypto.randomUUID()})).status,200,'mobile-only presentation can be a draft');
 assert.equal((await deskPost(leader,{...presentation,id:'visit-'+crypto.randomUUID()})).status,200);
 const daily=(await deskGet(booth,'?event='+publicEvent+'&reportDay='+today+'&q=۵۴۳۲&status=draft&presented=yes')).data;
 assert.deepEqual(daily.summary,{visits:2,drafts:2,presented:1});
 assert.equal(daily.visits.length,2);assert.ok(daily.visits.every(item=>item.data.creator==='booth'));
 const hidden=await deskPost(manager,{mode:'public_settings',event:publicEvent,revision:row(publicEvent).revision,publicSettings:{...settings,enabled:false}});
 assert.equal(hidden.status,200);
 assert.equal((await getAsset(general,'contact=1')).status,404);
 assert.equal((await getAsset(listing.cardToken,'contact=1')).status,404);
 assert.equal((await getAsset(listing.cardToken,'catalog='+fileId)).status,404);
 const preview=await managerCatalog(manager,publicEvent,fileId);
 assert.equal(preview.status,200,'The sales manager can preview the saved PDF with public access disabled');
 assert.equal(preview.headers.get('Cache-Control'),'private, no-store');
 assert.match(await preview.text(),/^%PDF-/);
 const firstLocation=(await deskGet(booth)).data.events.find(e=>e.id===event);
 assert.equal(firstLocation.mapLink,eventForm.mapLink);
 assert.deepEqual(firstLocation.mapPoint,{latitude:35.7461,longitude:51.3744});
 assert.equal((await deskPost(manager,{...eventForm,mapLink:'https://maps.google.com.attacker.test/maps'})).status,400);
 assert.equal((await deskPost(manager,{...eventForm,mapCoordinates:'۹۱، ۵۱'})).status,400);
 const newPlace={mode:'location',event,revision:firstLocation.revision,mapLink:'https://maps.app.goo.gl/SomePin'};
 assert.equal((await deskPost(leader,newPlace)).status,403);
 const linkOnly=await deskPost(manager,newPlace);
 assert.equal(linkOnly.status,200);
 assert.equal(linkOnly.data.mapPoint,null,'a short link alone is usable for navigation');
 const updatePin={...newPlace,revision:linkOnly.data.revision,mapCoordinates:'۳۵٫۷۵، ۵۱٫۳۸'};
 assert.equal((await deskPost(manager,newPlace)).status,409);
 assert.equal((await deskPost(manager,updatePin)).status,200);
 const afterLocation=(await deskGet(booth,path)).data.event;
 assert.deepEqual(afterLocation.mapPoint,{latitude:35.75,longitude:51.38});
 assert.deepEqual(afterLocation.team,['booth']);
 const legacy=await deskPost(manager,{...eventForm,mapLink:undefined});
 assert.equal(legacy.status,200,'location remains optional for existing callers');
 assert.equal((await deskGet(alice,path)).status,403);
 const daysBefore=count=>new Date(Date.parse(today+'T12:00:00Z')-count*86400000).toISOString().slice(0,10);
 const afterEvent=await deskPost(manager,{...eventForm,name:'Grace period',start:daysBefore(7),end:daysBefore(7)});
 const expiredEvent=await deskPost(manager,{...eventForm,name:'Expired',start:daysBefore(8),end:daysBefore(8)});
 assert.equal(afterEvent.status,200);assert.equal(expiredEvent.status,200);
 const shortcut=(await deskGet(booth,'?booth=1')).data.events.map(event=>event.id);
 assert.ok(shortcut.includes(event)&&shortcut.includes(afterEvent.data.id));
 assert.ok(!shortcut.includes(expiredEvent.data.id));
 assert.equal((await deskGet(alice,'?booth=1')).data.events.length,0);
 const leaderShortcut=(await deskGet(leader,'?booth=1')).data.events.map(event=>event.id);
 assert.ok(leaderShortcut.includes(event)&&leaderShortcut.includes(afterEvent.data.id));
 assert.ok(!leaderShortcut.includes(expiredEvent.data.id));
 assert.equal((await deskGet(manager,'?booth=1')).data.events.length,0,'sales managers see the shortcut only when assigned to that event');
 assert.ok((await deskGet(booth)).data.events.some(event=>event.id===expiredEvent.data.id),'archived event remains in event directory');
 const visit={id:'visit-'+crypto.randomUUID(),event,revision:0,draft:true,fields:{person:'Visitor'}};
 assert.equal((await deskPost(booth,visit)).status,200);
 const leaderVisit={...visit,id:'visit-'+crypto.randomUUID(),fields:{person:'Visitor recorded by the event leader'}};
 assert.equal((await deskPost(leader,leaderVisit)).status,200);
 assert.equal(row(leaderVisit.id).data.creator,'event-owner');
 const leaderDesk=(await deskGet(leader,path)).data;
 assert.equal(leaderDesk.supervise,true);
 assert.ok(leaderDesk.visits.some(entry=>entry.id===visit.id)&&leaderDesk.visits.some(entry=>entry.id===leaderVisit.id));
 assert.ok(!(await deskGet(booth,path)).data.visits.some(entry=>entry.id===leaderVisit.id));
 visit.revision=1;visit.draft=false;Object.assign(visit.fields,{phone:'09128880001',city:'Tehran',company:'Centre',position:'Buyer',specialty:'Procurement',subject:'Oxygen device'});
 assert.equal((await deskPost(booth,visit)).status,200);
 const referral={mode:'refer',event,id:visit.id,revision:2,ownerId:'alice',segment:'hospital',nextAction:'Arrange demo',nextDue:future};
 assert.equal((await deskPost(booth,referral)).status,403);
 const referred=await deskPost(leader,referral);assert.equal(referred.status,200,JSON.stringify(referred));
 const opportunity=referred.data.id;assert.equal(row(opportunity).data.ownerId,'alice');
 assert.equal((await deskPost(leader,referral)).status,409);
 assert(sql.prepare("SELECT id FROM duty_runs WHERE template_id='sales-lead' AND period=? AND assignee='alice'").get(opportunity));
 const repeatVisit={...visit,id:'visit-'+crypto.randomUUID(),revision:0,draft:false};
 assert.equal((await deskPost(booth,repeatVisit)).status,200);
 const duplicateReferral={...referral,id:repeatVisit.id,revision:1};
 assert.equal((await deskPost(leader,duplicateReferral)).status,409);
 assert.equal((await deskPost(leader,{...duplicateReferral,linkExisting:true,ownerId:'bob'})).status,409);
 assert.equal((await deskPost(leader,{...duplicateReferral,linkExisting:true})).data.id,opportunity);
 assert.equal(row(opportunity).data.exhibition.visitId,visit.id);
 const moved=await deskPost(leader,{...referral,revision:row(visit.id).revision,ownerId:'bob'});
 assert.equal(moved.status,200);assert.equal(row(opportunity).data.ownerId,'bob');
 assert.equal((await deskPost(leader,{...referral,revision:row(visit.id).revision})).status,200);
 const enrich=await post(alice,{...fields,phone:visit.fields.phone,source:'exhibition',leadId:opportunity,revision:row(opportunity).revision});
 assert.equal(enrich.status,200,JSON.stringify(enrich));
 const quotation=await ctx.run(alice,()=>quoteApi.POST(req('/api/sales/quote',{agentId:'agent',items:fields.items})));
 const purchase=await post(alice,{...order,leadId:opportunity,leadRevision:row(opportunity).revision,quoteHash:(await quotation.json()).quoteHash},sales,'/api/sales');
 assert.equal(purchase.status,200,JSON.stringify(purchase));
 const result=(await deskGet(leader,path)).data.visits.find(v=>v.id===visit.id);assert.equal(result.data.creator,'booth');assert.equal(result.data.creatorName,'booth');assert.equal(result.progress.owner,'alice');assert.equal(result.progress.order,row(purchase.data.id).data.code);assert.equal(result.progress.stage,domain.leadStages.converted);
 const orderId=purchase.data.id;
 const review=await post(manager,{mode:'order_review',agentId:'agent',orderId,revision:row(orderId).revision,approved:true,notes:'Approve event order'},sales,'/api/sales');
 assert.equal(review.status,200,JSON.stringify(review));
 const invoice=await post(finance,{mode:'invoice',agentId:'agent',orderId,revision:row(orderId).revision,reference:'EXPO-1',creditException:true,exceptionReason:'Test approved limit',installments:[{due:future,amount:row(orderId).data.amount}],notes:'Approved'},sales,'/api/sales');
 assert.equal(invoice.status,200,JSON.stringify(invoice));
 assert.equal((await deskGet(leader,path)).data.visits[0].progress.state,'approved');
 const cleanup=load('app/api/admin/test-sales-orders/route.ts'),cleanupPath='/api/admin/test-sales-orders';
 const admin={...manager,isAdmin:true};
 const cleanupGet=(who,q)=>ctx.run(who,()=>cleanup.GET(req(cleanupPath+q)));
 function cleanupPost(who,body,account=who.userId){
  return ctx.run(who,()=>cleanup.POST(new Request(base+cleanupPath,{method:'POST',headers:{origin:base,'Content-Type':'application/json','x-assistant-account':account},body:JSON.stringify(body)})));
 }
 seed('baran-test','sales_agent',{name:'باران سلامت آزمایشی',kind:'representative',active:true});
 seed('other-baran-test','sales_agent',{name:'باران سلامت آزمایشی',kind:'representative',active:true});
 const firstTest='order-cleanup-first',secondTest='order-cleanup-second',saleId=firstTest+':secured:0',device='order-cleanup-device';
 const testOrder={agentId:'baran-test',state:'submitted',amount:'1000',lines:[{name:'Device',productId:'product',quantity:1}],submission:{channel:'portal'}};
 seed(firstTest,'sales_order',{...testOrder,code:'SO-TEST-1',state:'sales_approved',securedPolicy:true,securedHold:'1000'});
 seed(secondTest,'sales_order',{...testOrder,code:'SO-TEST-2'});
 seed('unselected-test','sales_order',{...testOrder,code:'SO-KEEP'});
 seed('other-agent-test','sales_order',{...testOrder,agentId:'other-baran-test',code:'SO-OTHER'});
 seed('invoiced-test','sales_order',{...testOrder,code:'SO-INV',state:'approved',invoiceId:'existing-invoice'});
 const alertId='sales-alert:late_delivery:'+secondTest;
 seed(alertId,'sales_alert',{kind:'late_delivery',agentId:'baran-test',sourceId:secondTest,evidence:{orderId:secondTest},state:'open'});
 const reportId='sales-report:daily:cleanup-test';
 const orderTotals={newOrders:3,newOrderAmount:'3000',invoices:4};
 seed(reportId,'sales_report',{
  start:today,end:today,previousStart:'2020-01-01',previousEnd:'2020-01-02',
  current:orderTotals,previous:{newOrders:2,newOrderAmount:'1111',invoices:1},totals:{overdue:'9000'},
  byAgent:[{id:'baran-test',...orderTotals}],
  pipeline:[firstTest,secondTest,'unselected-test'].map(orderId=>({orderId,amount:'1000',late:false})),
  priority:[{id:alertId}],pastAlerts:[{id:alertId},{id:'unrelated-alert'}],
  summary:['Original order count','Historical financial totals','Original late order count','Original priority count']
 });
 seed(saleId,'sale',{salesOrderId:firstTest,salesAgentId:'baran-test',state:'reserved',count:1,deviceIds:[device],handedOverDeviceIds:[]});
 sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device','{}',?)").run(device,now);
 seed(device,'build',{state:'reserved',saleId});
 sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,'finished',1000)").run(device+'@finished',device);
 const taskId='sales:order:'+secondTest+':submitted:manager:manager',noticeId='test-order-alert';
 sql.prepare("INSERT INTO duty_runs(id,template_id,period,assignee,due,state,data,created,updated) VALUES(?,?,?,'manager',?,'open',?,?,?)")
  .run(taskId,'sales:order:'+secondTest+':submitted',today,now,JSON.stringify({salesWorkflow:true,salesAgentId:'baran-test',sourceId:'order:'+secondTest}),now,now);
 sql.prepare("INSERT INTO duty_notices(id,task_id,recipient,phase,message,created) VALUES(?,?,'manager','remind','Test order alert',?)").run(noticeId,taskId,now);
 const lateTemplate='sales-watch:'+alertId,lateTask=lateTemplate+':manager';
 sql.prepare("INSERT INTO duty_runs(id,template_id,period,assignee,due,state,data,created,updated) VALUES(?,?,?,'manager',?,'open',?,?,?)")
  .run(lateTask,lateTemplate,today,now,JSON.stringify({salesWorkflow:true,salesMonitorWorkflow:true,salesAlertId:alertId,salesAgentId:'baran-test'}),now,now);
 sql.prepare("INSERT INTO duty_notices(id,task_id,recipient,phase,message,created) VALUES('late-notice',?,'manager','remind','Late shipment alert',?)").run(lateTask,now);
 const reportTask='sales-report:'+reportId+':manager';
 sql.prepare("INSERT INTO duty_runs(id,template_id,period,assignee,due,state,data,created,updated) VALUES(?,?,?,'manager',?,'open',?,?,?)")
  .run(reportTask,'sales-report:'+reportId,today,now,JSON.stringify({
   salesReport:true,salesReportId:reportId,instructions:'Original order count\nHistorical financial totals\nOriginal late order count\nOriginal priority count\nOpen report'
  }),now,now);
 assert.equal((await cleanupGet(manager,'?q=باران')).status,403);
 assert.equal((await cleanupGet(managerReview,'?q=باران')).status,403);
 assert.equal((await (await cleanupGet(admin,'?q=باران')).json()).agents.length,2,'Same-name representatives are listed separately');
 const selection={agentId:'baran-test',orderIds:[secondTest,firstTest]};
 const cleanupPreview=(orderIds=selection.orderIds)=>cleanupPost(admin,{...selection,orderIds,mode:'preview'});
 assert.equal((await cleanupPreview([firstTest,'other-agent-test'])).status,409);
 assert.equal((await cleanupPreview(['invoiced-test'])).status,409);
 const previewResult=await cleanupPreview();
 assert.equal(previewResult.status,200);
 const effect=await previewResult.json();
 assert.deepEqual([effect.orders.length,effect.tasks,effect.notices,effect.reservations,effect.releasedCredit],[2,2,2,1,'1000']);
 assert.equal(effect.reports,1);assert.equal(effect.alerts,1);
 assert.equal(row(reportId).data.pipeline.length,3,'Preview preserves the report');
 assert.ok(row(firstTest)&&row(secondTest)&&row(alertId),'Preview makes no changes');
 const incompleteReportId='old-report-without-summary';
 seed(incompleteReportId,'sales_report',{
  start:today,end:today,previousStart:'2020-01-01',previousEnd:'2020-01-02',
  current:{newOrders:1,newOrderAmount:'1000',invoices:0},previous:{newOrders:0,newOrderAmount:'0',invoices:0},
  byAgent:[],pipeline:[{orderId:secondTest,amount:'1000',late:false}]
 });
 assert.equal((await cleanupPreview()).status,200,'Legacy report metadata does not abort preview');
 sql.prepare("DELETE FROM flow_entities WHERE id=?").run(incompleteReportId);
 const installedAccounting=db.prepare;
 db.prepare=query=>installedAccounting(query.includes('FROM sqlite_master')?query.replace("table' AND","table' AND 0 AND"):query);
 try{
  const oldDatabase=await cleanupPreview();
  assert.equal(oldDatabase.status,200,'Legacy installations without the accounting module can preview safe cleanup');
 }finally{db.prepare=installedAccounting;}
 const command={...selection,mode:'delete',confirmed:true,token:effect.token,id:crypto.randomUUID()};
 assert.equal((await cleanupPost(admin,{...command,confirmed:false})).status,400);
 assert.equal((await cleanupPost(admin,command,'local:other')).status,409);
 seed('linked-money-test','sales_payment',{agentId:'baran-test',cashOrderId:firstTest,state:'pending'});
 const blocked=await cleanupPreview();
 assert.equal(blocked.status,409);
 assert.match((await blocked.json()).error,/SO-TEST-1.*پرداخت.*linked-money-test/);
 assert.equal((await cleanupPost(admin,command)).status,409);
 assert.ok(row(firstTest)&&row(secondTest)&&row('linked-money-test'));
 sql.prepare("DELETE FROM flow_entities WHERE id='linked-money-test'").run();
 // Simulate a later-stage record appearing after the final preflight reads.
 const atomicBatch=db.batch;
 db.batch=async stmts=>{
  seed('late-related-order','build_intake',{orderId:secondTest});
  return atomicBatch(stmts);
 };
 assert.equal((await cleanupPost(admin,command)).status,409);
 db.batch=atomicBatch;
 assert.ok(row(firstTest)&&row(secondTest),'Late dependency rolls the whole batch back');
 assert.equal(row(reportId).data.pipeline.length,3,'Report update rolls back when a dependency appears');
 assert.equal(row(device).data.state,'reserved');
 assert.ok(sql.prepare('SELECT id FROM duty_notices WHERE id=?').get(noticeId));
 sql.prepare("DELETE FROM flow_entities WHERE id='late-related-order'").run();
 const removed=await cleanupPost(admin,command);
 const removalResult=await removed.json();
 assert.equal(removed.status,200,removalResult.error);assert.equal(removalResult.removed,2);
 assert.equal(row(firstTest),null);assert.equal(row(secondTest),null);assert.equal(row(saleId),null);
 const corrected=row(reportId).data;
 assert.equal(row(alertId),null);
 assert.deepEqual(corrected.priority,[]);
 assert.deepEqual(corrected.pastAlerts,[{id:'unrelated-alert'}]);
 assert.equal(sql.prepare("SELECT id FROM duty_runs WHERE id=?").get(lateTask),undefined);
 assert.equal(sql.prepare("SELECT id FROM duty_notices WHERE id='late-notice'").get(),undefined);
 assert.deepEqual(corrected.pipeline.map(item=>item.orderId),['unselected-test']);
 assert.deepEqual(corrected.current,{newOrders:1,newOrderAmount:'1000',invoices:4});
 assert.equal(corrected.byAgent[0].newOrders,1);
 assert.equal(corrected.previous.newOrderAmount,'1111');
 assert.equal(corrected.summary[1],'Historical financial totals');
 const reportTaskData=JSON.parse(sql.prepare('SELECT data FROM duty_runs WHERE id=?').get(reportTask).data);
 assert.equal(reportTaskData.instructions,corrected.summary.join('\n')+'\nOpen report');
 assert.equal(row(device).data.state,'finished');assert.equal(row(device).data.saleId,null);
 assert.equal(sql.prepare("SELECT quantity FROM inventory_balances WHERE item_id=? AND warehouse='finished'").get(device).quantity,1000);
 assert.equal(sql.prepare('SELECT id FROM duty_notices WHERE id=?').get(noticeId),undefined);
 assert.equal(sql.prepare('SELECT id FROM duty_runs WHERE id=?').get(taskId),undefined);
 assert.ok(row('unselected-test')&&row('other-agent-test')&&row('invoiced-test')&&row('baran-test'));
 assert.equal((await (await cleanupPost(admin,command)).json()).repeated,true,'A lost removal response can be replayed safely');
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM access_audit WHERE action='cleanup_test_sales_orders'").get().n,1);
 const csrf=await ctx.run(alice,()=>api.POST(req('/api/sales/leads',fields,'https://other.local')));assert.equal(csrf.status,403);const training=load('lib/training-context.ts').trainingContext;assert.equal((await training.run({actor:alice.userId,role:'sales'},()=>get(alice))).status,403);
 sql.prepare("UPDATE app_members SET permissions=? WHERE id='alice'").run(JSON.stringify({read:[],write:[],eventStages:[]}));assert.equal((await get(alice)).status,403);await scanner.syncLeadTasks();
 sql.prepare("UPDATE reset_control SET phase='maintenance',internal=0 WHERE id=1").run();const before=row(id3).revision;assert.equal((await apply(manager,id3,'reopen',{ownerId:'bob'})).status,423);assert.equal(row(id3).revision,before);assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);
 console.log('Sales leads passed: scoped roles, normalized duplicates and races, required follow-up/loss reason, history, reassignment/task privacy, quote-based atomic order conversion/rollback, dashboard cohorts, MCP, training, revocation and reset freeze.');
})().catch(e=>{console.error(e);process.exit(1)});
