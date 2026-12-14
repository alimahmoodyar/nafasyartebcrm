const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const ts=require('typescript');
const vm=require('node:vm');

const root=path.resolve(__dirname,'..');
function load(file,requireModule){
 const exports={};
 const source=fs.readFileSync(path.join(root,file),'utf8');
 vm.runInNewContext(ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}),{exports,require:requireModule||((name)=>load(path.join(path.dirname(file),name+'.ts'))),Date,Intl,URL,Response,TextDecoder,TextEncoder,crypto});
 return exports;
}

const sqlite=new DatabaseSync(':memory:');
for(const file of fs.readdirSync(path.join(root,'drizzle')).filter(file=>file.endsWith('.sql')).sort()){
 sqlite.exec(fs.readFileSync(path.join(root,'drizzle',file),'utf8'));
}
const db={
 prepare(sql){
  const stmt=sqlite.prepare(sql);
  const bind=(...args)=>({
   run:async()=>stmt.run(...args),
   all:async()=>({results:stmt.all(...args)}),
   first:async()=>stmt.get(...args)||null,
  });
  return {...bind(),bind};
 },
};
class AccessError extends Error{
 constructor(message,status){super(message);this.status=status;}
}
const contract=load('lib/daily-work-contract.ts');
const persianDate=load('lib/persian-date.ts');
let training=false;
const work=load('lib/daily-work.ts',name=>({
 './daily-work-contract':contract,
 './daily-work-actions':load('lib/daily-work-actions.ts'),
 './persian-date':persianDate,
 './training-context':{trainingContext:{getStore:()=>training}},
 './authorization':{AccessError},
})[name]);

const first={userId:'local:one',name:'سارا کریمی'};
const second={userId:'local:two',name:'علی رستمی'};
const visitId='visit-00000000-0000-4000-8000-000000000001';
const draftId='visit-00000000-0000-4000-8000-000000000002';
const at=iso=>new Date('2026-11-30T'+iso+'Z');
const report=(query='')=>work.dailyWorkReport(db,new URLSearchParams(query),at('20:40:00'));

async function test(){
 // Two mounted forms may be visible in one role's workspace. Only interaction
 // with the marked form can claim an active sample.
 const listeners={},signals=[];let tick,clock=1,measurement;
 class Element{
  constructor(key){this.dataset={dailyWorkForm:key};this.isConnected=true}
  closest(selector){return selector==='form'?(this.isForm?this:null):this.dataset.dailyWorkForm?this:null}
  getClientRects(){return [1]}
 }
 const surface={visibilityState:'visible',hasFocus:()=>true,addEventListener:(event,fn)=>{listeners[event]=fn}};
 const tracker={};
 const jsx=ts.transpileModule(fs.readFileSync(path.join(root,'components/trace/daily-work-tracker.tsx'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext(jsx,{exports:tracker,require:id=>id==='react'?{useEffect:fn=>fn()}:id==='react/jsx-runtime'?{}:id==='@/lib/daily-form-request'?{observeFormRequests:fn=>{measurement=fn;return ()=>{}}}:contract,
  document:surface,window:surface,Element,AbortController,performance:{now:()=>clock},clearTimeout(){},setTimeout:(fn,ms)=>{if(ms)tick=fn;return 1},
  fetch:async(_,options)=>{signals.push(JSON.parse(options.body));return {status:204}}});
 tracker.useDailyWorkTracker('test-user');
 const clicked=new Element('buyer-test');
 const interact=target=>listeners.pointerdown({isTrusted:true,target});
 interact(clicked);tick();assert.equal(signals.at(-1).formKey,'buyer-test');
 interact(new Element(''));tick();assert.equal(signals.at(-1).formKey,undefined);
 interact(clicked);clicked.dataset.dailyWorkForm='buyer-another';tick();assert.equal(signals.at(-1).formKey,undefined);
 const generic=new Element('');generic.isForm=true;
 interact(generic);clock+=7000;listeners.submit({isTrusted:true,target:generic});
 const operationSample=measurement();assert.equal(operationSample.seconds,7);
 const requests={};
 const transport=ts.transpile(fs.readFileSync(path.join(root,'lib/daily-form-request.ts'),'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
 let ok=false;vm.runInNewContext(transport,{exports:requests,require:()=>contract,FormData,window:{fetch:async()=>({ok})}});
 requests.observeFormRequests(measurement);
 const requestKey=crypto.randomUUID(),saveBody={method:'POST',body:JSON.stringify({id:requestKey,notes:'private text'})};
 await requests.dailyFormFetch('/api/test',saveBody);assert(!signals.some(v=>v.formKey==='op-'+requestKey));
 ok=true;await requests.dailyFormFetch('/api/test',saveBody);
 assert.equal(signals.at(-1).seconds,7);assert.equal(signals.at(-1).formKey,'op-'+requestKey);
 assert(!JSON.stringify(signals).includes('private text'));

 interact(clicked);clicked.isConnected=false;tick();assert.equal(signals.at(-1).formKey,undefined);
 await work.recordDailySignal(db,first,{sample:false},at('20:28:20'));
 await work.recordDailySignal(db,first,{sample:true},at('20:28:50'));
 await work.recordDailySignal(db,first,{sample:true,visitId},at('20:28:51'));
 await work.recordDailySignal(db,first,{sample:true,visitId},at('20:28:53'));
 await work.recordDailySignal(db,first,{sample:true,visitId:draftId},at('20:28:55'));
 await work.recordDailySignal(db,first,{sample:true,visitId},at('20:29:20'));
 await work.recordDailyVisit(db,first,{id:visitId,draft:true},at('20:29:21'));
 await work.recordDailyVisit(db,first,{id:visitId,draft:false},at('20:29:22'));
 await work.recordDailyVisit(db,first,{id:visitId,draft:false},at('20:29:23'));
 await work.recordDailyVisit(db,first,{id:visitId,draft:true},at('20:29:24'));
 await work.recordDailyVisit(db,first,{id:draftId,draft:true},at('20:29:25'));
 await work.recordDailySignal(db,second,{sample:false},at('20:29:27'));
 await work.recordDailySignal(db,second,{sample:true},at('20:30:05'));
 await work.recordDailySignal(db,{...second,userId:'preview',profileReview:{}},{sample:true},at('20:30:06'));
 training=true;
 await work.recordDailySignal(db,{...second,userId:'training'},{sample:true},at('20:30:07'));
 training=false;

 const yesterday=await report('day=2026-11-30'),sara=yesterday.people.find(person=>person.name===first.name);
 assert.equal(yesterday.total,2);
 assert.equal(sara.seconds,60,'same account and bucket count once across tabs');
 assert.deepEqual(Array.from(sara.formRows,r=>r.label),['ثبت بازدید نمایشگاه']);
 assert.equal(yesterday.people.find(p=>p.name===second.name).formRows.length,0,'Presence alone does not generate unrelated form rows');
 assert.equal(sara.visitSeconds,60);
 assert.equal(sara.completed,1);
 assert.equal(sara.drafts,1);
 assert.equal(sara.measuredCompleted,1);
 assert.equal(sara.meanVisitSeconds,60);
 const stored=sqlite.prepare("SELECT data FROM flow_entities WHERE type='daily_system_work' AND json_extract(data,'$.name')=?").get(first.name);
 assert.equal(JSON.parse(stored.data).visits[draftId].seconds,undefined,'overlap is assigned to one form');
 assert.equal(sara.firstAt,at('20:28:20').toISOString());
 assert.equal(sara.lastAt,at('20:29:25').toISOString());
 assert.equal(yesterday.people.find(person=>person.name===second.name).seconds,0);
 assert.equal((await report('day=2026-11-30&name='+encodeURIComponent('کریمی'))).total,1);
 const today=await report();
 assert.equal(today.day,'2026-12-01','New day begins at midnight in Tehran');
 assert.equal(today.total,1);
 assert.equal(today.people[0].seconds,30);
 assert.equal(today.people[0].meanVisitSeconds,null);
 const buyerKey=contract.dailyWorkFormKey('buyer','buyer-123');
 const serviceKey=contract.dailyWorkFormKey('service','job-123');
 await work.recordDailySignal(db,second,{sample:true,formKey:buyerKey},at('20:31:00'));
 await work.recordDailySignal(db,second,{sample:true,formKey:serviceKey},at('20:31:01'));
 await work.recordDailyForm(db,second,buyerKey,true,at('20:31:02'));
 await work.recordDailyForm(db,second,buyerKey,false,at('20:31:10'));
 await work.recordDailyForm(db,second,buyerKey,false,at('20:31:11'));
 await work.recordDailyForm(db,second,serviceKey,false,at('20:31:12'));
 const tracked=(await report()).people[0];
 assert.equal(tracked.visitSeconds,0);
 assert.equal(tracked.forms.buyer.completed,1);
 assert.equal(tracked.forms.buyer.meanSeconds,30);
 assert.equal(tracked.forms.service.completed,1);
 assert.equal(tracked.forms.service.meanSeconds,null,'A fast save counts without fabricating a duration');
 assert.equal(tracked.allForms.completed,2);
 assert.equal(tracked.allForms.drafts,0);
 assert.equal(tracked.allForms.meanSeconds,30,'Exclude saves without an observed time sample');
 await assert.rejects(report('day=2026-12-02'),{status:400});
 await assert.rejects(report('page=-1'),{status:400});

 const auth={AccessError,accessResponse:err=>err instanceof AccessError?Response.json({error:err.message},{status:err.status}):null};
 const url=new URL('https://reports.example/api/admin/daily-work?day=2026-11-30');
 const route=(requireAdmin)=>load('app/api/admin/daily-work/route.ts',name=>({
  '@/lib/authorization':{...auth,requireAdmin},
  '@/lib/mcp/read-protection':{recordFailure(){ }},
  '@/lib/daily-work':{...work,dailyWorkReport:(db,query)=>work.dailyWorkReport(db,query,at('20:40:00'))},
  '@/lib/storage':{storage:()=>db},
 })[name]);
 assert.equal((await route(async()=>{throw new AccessError('Forbidden',403)}).GET({url})).status,403);
 assert.equal((await route(async()=>({...first,rolePreview:{}})).GET({url})).status,403);
 const response=await route(async()=>first).GET({url});
 assert.equal(response.status,200);
 assert.match(response.headers.get('cache-control'),/no-store/);
 const result=await response.json();
 assert.equal(result.total,2);
 assert.ok(!JSON.stringify(result).includes('local:one'));
 const historicalTime='2026-11-29T13:12:00.000Z';
 sqlite.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES('history','history@example.test','همکار آزمون','فروش','active','{}',?,?)").run(historicalTime,historicalTime);
 const audit=sqlite.prepare("INSERT INTO access_audit(id,actor,target,action,\"after\",at) VALUES(?,'local:history',?,?,?,?)");
 audit.run('draft-audit','buyer-case','sales_rep_enrollment_save','sha256:hash',historicalTime);
 audit.run('sent-audit','buyer-case','sales_rep_enrollment_submit','sha256:hash',historicalTime);
 audit.run('replay-audit','buyer-case','sales_rep_enrollment_submit','sha256:another-hash',historicalTime);
 audit.run('hospital-audit','wrong-target','hospital_complete',JSON.stringify({jobId:'job-report'}),historicalTime);
 audit.run('service-audit','wrong-target','after_sales_report_submit',JSON.stringify({caseId:'repair-report'}),historicalTime);
 audit.run('event-audit',visitId,'exhibition_visit_save',JSON.stringify({draft:false}),historicalTime);
 audit.run('previous-day','excluded-case','sales_rep_enrollment_submit','sha256:hash','2026-11-28T20:29:59.999Z');
 audit.run('next-day','excluded-case','sales_rep_enrollment_submit','sha256:hash','2026-11-29T20:30:00.000Z');
 sqlite.prepare("UPDATE app_members SET subject='local:history' WHERE id='history'").run();
 const oldVisit='visit-00000000-0000-4000-8000-000000000008';
 const editedVisit='visit-00000000-0000-4000-8000-000000000009';
 const visitRow=sqlite.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'booth_visit',?,?,?,?)");
 visitRow.run(oldVisit,JSON.stringify({creator:'history',draft:false}),1,historicalTime,historicalTime);
 visitRow.run(editedVisit,JSON.stringify({creator:'history',draft:false}),2,historicalTime,historicalTime);
 await work.recordDailySignal(db,{userId:'local:history',name:'همکار آزمون'},{sample:true,formKey:visitId},new Date(historicalTime));
 const recovered=(await report('day=2026-11-29')).people[0];
 assert.equal(recovered.forms.buyer.completed,1);
 assert.equal(recovered.forms.buyer.drafts,0);
 assert.equal(recovered.forms.service.completed,2);
 assert.equal(recovered.forms.visit.completed,2,'Recover the original legacy visit without attributing later edits');
 assert.equal(recovered.allForms.completed,5);
 assert.equal(recovered.allForms.measuredCompleted,1,'Operations history supplies counts and never fabricates timing');
 assert.equal(recovered.allForms.meanSeconds,30);
 const saveOnly=(await report('day=2026-11-30')).people.find(person=>person.name==='همکار آزمون');
 assert.equal(saveOnly.allForms.completed,1,'Show colleagues whose save is verified even if activity was unmeasured');
 assert.equal(saveOnly.allForms.meanSeconds,null);
 const businessDay='2026-11-27T10:00:00.000Z';
 audit.run('shift-created','shift-one','personnel_shift','[]',businessDay);
 audit.run('shift-changed','shift-one','personnel_shift','[]',businessDay);
 audit.run('call-logged','call-one','sales_contact','{}',businessDay);
 audit.run('record-edited','old-record','update_record','{}',businessDay);
 audit.run('login-only','account','login','{}',businessDay);
 const business=(await report('day=2026-11-27')).people[0];
 assert.equal(business.name,'همکار آزمون');
 assert.equal(business.allForms.completed,3);
 assert.equal(business.activities.length,3);
 assert.equal(business.activities.find(item=>item.label==='ثبت برنامهٔ کاری').count,2);
 assert.equal(business.allForms.meanSeconds,null);
 assert.equal(business.seconds,0);
 assert.deepEqual(Array.from(business.formRows,r=>r.label).sort(),['ثبت تماس فروش','ثبت برنامهٔ کاری','ویرایش شناسنامه'].sort(),'A multi-role actor sees exactly their own saved form types');
 const shiftRow=business.formRows.find(r=>r.label==='ثبت برنامهٔ کاری');
 assert.equal(shiftRow.source,'audit');assert.equal(shiftRow.completed,1);assert.equal(shiftRow.saves,2);
 const operation=crypto.randomUUID(),receiptTime='2026-11-27T15:00:00.000Z',person={userId:'local:history',name:'همکار آزمون'};
 sqlite.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'flow_receipt','{}','local:history',?,1)").run(operation,receiptTime);
 audit.run('warehouse-audit','receipt-new','flow_receipt','{}',receiptTime);
 await work.recordDailySignal(db,person,{sample:true,formKey:'op-'+operation},new Date(receiptTime));
 await work.recordDailySignal(db,person,{sample:true,formKey:'op-'+operation},new Date(receiptTime));
 const afterReceipt=(await report('day=2026-11-27')).people.find(p=>p.name===person.name);
 assert.equal(afterReceipt.allForms.completed,4);assert.equal(afterReceipt.allForms.measuredCompleted,1);
 assert.equal(afterReceipt.allForms.meanSeconds,30);
 assert(!JSON.stringify(afterReceipt).includes(operation));
 assert(afterReceipt.formRows.some(r=>r.action==='flow_receipt'&&r.seconds===30));
 await work.recordDailySignal(db,second,{sample:true,formKey:buyerKey},new Date(businessDay));
 const timedOnly=(await report('day=2026-11-27')).people.find(p=>p.name===second.name);
 assert.equal(timedOnly.formRows.length,1);
 assert.equal(timedOnly.formRows[0].kind,'buyer');
 assert.equal(timedOnly.formRows[0].totals.seconds,30);
 assert.equal(timedOnly.formRows[0].totals.completed,0,'Working on a form is distinct from submitting it');

 for(let index=0;index<31;index++){
  await work.recordDailySignal(db,{userId:'local:member-'+index,name:'همکار '+index},{sample:false},at('20:35:00'));
 }
 const [firstPage,secondPage]=await Promise.all([report(),report('page=2')]);
 assert.equal(firstPage.total,32);
 assert.equal(firstPage.pages,2);
 assert.equal(firstPage.people.length,30);
 assert.equal(secondPage.people.length,2);
 assert.equal(new Set([...firstPage.people,...secondPage.people].map(person=>person.key)).size,32);

 const signal=load('app/api/daily-work/signal/route.ts',name=>({
  '@/lib/authorization':{...auth,session:async()=>first,checkOrigin:request=>{
   if(request.headers.get('origin')!=='https://reports.example')throw new AccessError('Forbidden',403);
  }},
  '@/lib/daily-work':work,
  '@/lib/daily-work-contract':contract,
  '@/lib/firmware-storage':{boundedBody:async request=>new TextEncoder().encode(request.body)},
  '@/lib/storage':{storage:()=>db},
 })[name]);
 const send=(accountId,body,origin='https://reports.example')=>signal.POST({
  body:JSON.stringify(body),headers:new Headers({origin,'x-assistant-account':accountId}),
 });
 assert.equal((await send('local:other',{sample:true})).status,403);
 assert.equal((await send(first.userId,{sample:true},'https://other.example')).status,403);
 assert.equal((await send(first.userId,{sample:true,visitId:'unexpected'})).status,400);
 assert.equal((await send(first.userId,{sample:false})).status,204);
 console.log('Daily work reporting, Tehran boundary, duplicate signals, form outcomes and admin access passed.');
}
test().catch(error=>{console.error(error);process.exitCode=1});
