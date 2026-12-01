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
 vm.runInNewContext(ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}),{exports,require:requireModule,Date,Intl,URL,Response,TextDecoder,TextEncoder,crypto});
 return exports;
}

const sqlite=new DatabaseSync(':memory:');
for(const file of fs.readdirSync(path.join(root,'drizzle')).filter(file=>file.endsWith('.sql')).sort()){
 sqlite.exec(fs.readFileSync(path.join(root,'drizzle',file),'utf8'));
}
const db={
 prepare(sql){
  const stmt=sqlite.prepare(sql);
  return {bind(...args){return {
   run:async()=>stmt.run(...args),
   all:async()=>({results:stmt.all(...args)}),
   first:async()=>stmt.get(...args)||null,
  }}};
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
