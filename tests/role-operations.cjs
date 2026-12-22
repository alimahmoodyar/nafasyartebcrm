const assert=require('node:assert/strict');
module.exports=async({load,roleCookie,sql,insert,admin,request,auth,api,context,b,post,get})=>{
 const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
 const compile=(code,lookup)=>{
  const out={};
  new Function('exports','require',ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(out,lookup);
  return out;
 };
 const plugin=compile(fs.readFileSync('build/application-clock.ts','utf8'),require).applicationClock();
 const compiled=plugin.transform('export async function POST(request:Request){return run(request)}',path.resolve('app/api/warehouse/helpers/route.ts'),{ssr:true}).code;
 const entryPoint=compile('import {run} from "fixture";'+compiled,name=>{
  if(name==='fixture')return {run:api.POST};
  if(name==='@/lib/internet-clock')return {clock:{ready:async()=>{}}};
  if(name==='@/lib/role-operation-audit')return load('lib/role-operation-audit.ts');
  throw Error(name);
 });
 const router=load('app/api/role-profiles/route.ts'),session=load('app/api/session/route.ts');
 const {roleProfiles}=load('lib/role-profiles.ts');
 const {profileReviewCookie:cookie}=load('lib/profile-review.ts');
 const {auditedRoleRequest:audit}=load('lib/role-operation-audit.ts');
 const {bindAdminTicket,adminTicketCheck}=load('lib/station-role-operation.ts');
 const users=()=>JSON.stringify(sql.prepare('select * from app_members').all());
 const before=users();
 insert('line','material_warehouse',{name:'کارخانه',active:true,warehouseType:'production_line'});
 insert('dist','sales_agent',{name:'فروش',active:true,kind:'representative'});
 insert('svc','as_agent',{name:'خدمات',active:true,domain:'home'});
 insert('trip','transport',{state:'assigned',driverId:'a'});
 const select=(profileId,buyerId='',id=crypto.randomUUID())=>router.POST(request('/api/role-profiles','POST',{mode:'select_profile',profileId,buyerId,id,confirmed:true,operate:true}));
 const exit=async selection=>{
  const r=await router.POST(request('/api/role-profiles','POST',{mode:'exit_profile',selection,confirmed:true,id:crypto.randomUUID()}));
  assert.equal(r.status,200);await assert.rejects(auth.session(),e=>e.status===403);
  roleCookie.clear();
 };
 assert.equal((await context.run(b,()=>select('central-store','a'))).status,403);
 for(const [role,id] of [['sales-representative',''],['central-store','line'],['central-store',''],['home-service-representative','training-service-agent-1'],['driver','']])assert.equal((await select(role,id)).status,400);
 roleCookie.set(cookie,{value:'op.'+crypto.randomUUID()});
 await assert.rejects(auth.session(),e=>e.status===403);roleCookie.clear();
 const tasks=load('app/api/tasks/route.ts');
 const active=roleProfiles.filter(p=>p.operational);
 for(const p of active){
  const selection=crypto.randomUUID();
  const scope=({'central-store':'a','line-store':'line','sales-representative':'dist','home-service-representative':'svc','driver':'trip'})[p.id]||'';
  const r=await select(p.id,scope,selection);
  assert.equal(r.status,200,p.id+' '+await r.text());
  assert(r.headers.get('set-cookie').includes(cookie+'=op.'+selection+';'));
  roleCookie.set(cookie,{value:'op.'+selection});
  const u=await auth.session();
  assert.equal(u.userId,admin.userId);assert.equal(u.name,admin.name);assert.equal(u.isAdmin,false);assert.equal(u.actingRole.id,p.id);assert(!u.rolePreview&&!u.profileReview);
  assert(!(await context.run(b,auth.session)).actingRole);
  const response=await session.GET(request('/api/session'));
  const d=await response.json();assert.equal(response.status,200,JSON.stringify(d));
  assert.deepEqual(d.assignedProfileIds,[p.id]);
  assert.equal(d.assignedWorkspaces.length,1,p.id+' lacks workspace');
  assert.equal(d.assignedWorkspaces[0].profileId||d.assignedWorkspaces[0].id,p.id);
  const queue=await tasks.GET(request('/api/tasks?workspace='+encodeURIComponent(d.assignedWorkspaces[0].id)));
  assert.equal(queue.status,200,p.id+' '+(queue.ok?'':await queue.text()));
  assert.equal((await queue.json()).accountId,admin.userId);
  if(p.id==='board-operator'){
   const label='batch:1405-1';
   const ref=request('/api/batch-labels?id='+label);
   assert.equal((await audit(ref,'app/api/batch-labels/route.ts',async()=>new Response(null,{status:403}))).status,403);
   assert.equal(sql.prepare("select actor from access_audit where action='role_operation_rejected' and target=?").get(label).actor,admin.userId);
   await bindAdminTicket(u,'test-digest');
   const check=adminTicketCheck(u.userId,'test-digest');
   assert(sql.prepare(check.sql).get(...check.args));
   await exit(selection);assert(!sql.prepare(check.sql).get(...check.args));continue;
  }
  if(p.id==='central-store-helper'){
   assert((await get(u)).warehouses.every(w=>w.helper&&!w.keeper));
   await post(u,{mode:'approve',jobId:'missing',revision:1},403);
  }
  if(p.id==='central-store'){
   assert(d.assignedWorkspaces[0].centralDesk);
   assert((await get(u,'a&view=dossier&desk=1')).catalog.length);
   await get(u,'b',403);
   insert('material:test','material',{code:'9800',name:'کالا',unit:'عدد',fields:[]});
   await post(b,{mode:'dossier',materialId:'material:test',revision:1,location:'A-1-1-1',description:'Warehouse note',note:'Blue shelf'});
   const job=(await get(u,'a&view=dossier')).pending[0];
   const cmd={id:crypto.randomUUID(),mode:'approve',jobId:job.id,warehouseId:'a',confirmed:true,revision:job.revision,note:'secret-text'};
   const req=marker=>request('/api/warehouse/helpers','POST',cmd,{'x-hamnafas-role-operation':marker});
   assert.equal((await audit(req('stale'),'helpers',()=>assert.fail())).status,409);
   sql.exec("CREATE TRIGGER stop_audit BEFORE INSERT ON access_audit WHEN NEW.action='role_operation_started' BEGIN SELECT RAISE(ABORT,'no audit'); END");
   assert.equal((await entryPoint.POST(req(selection))).status,503);
   sql.exec('DROP TRIGGER stop_audit');
   const valid=req(selection);
   const result=await entryPoint.POST(valid);
   assert.equal(result.status,200,await result.text());
   const data=JSON.parse(sql.prepare("select data from flow_entities where id=?").get(job.id).data);
   assert.equal(data.reviewer,admin.userId);assert.equal(data.reviewerName,admin.name);assert.equal(data.by,b.userId);
   const entry=sql.prepare("select * from access_audit where action='role_operation_completed' and target=?").get(job.id);
   assert.equal(entry.actor,admin.userId);assert(!entry.after.includes('secret-text'));
   assert.equal(JSON.parse(entry.after).profileId,p.id);assert.equal(JSON.parse(entry.after).warehouseId,'a');
   assert.equal(JSON.parse(entry.after).ids.mode,'approve');
  }
  await exit(selection);
 }
 // A change of role cannot turn an administrator into a second reviewer.
 const {operationSession}=load('lib/profile-review.ts');
 const helper=await operationSession(admin,'central-store-helper','',crypto.randomUUID());
 const keeper=await operationSession(admin,'central-store','a',crypto.randomUUID());
 const id=crypto.randomUUID();
 await post(helper,{mode:'dossier',materialId:'material:11',revision:1,location:'A-1-1-1',id});
 await post(keeper,{mode:'approve',jobId:'wh-job:'+id,revision:1},403);
 assert.equal(JSON.parse(sql.prepare("select data from flow_entities where id=?").get('wh-job:'+id).data).state,'pending');
 assert.equal(before,users());
 console.log('PASS',active.length,'operational role sessions and queues, scopes, warehouse review with named administrator, audit outage and self-review blocked, station grant, expiry on exit, unchanged accounts');
};
