const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let clockOffset=0;
class TestDate extends Date {
 constructor(...args){super(...(args.length?args:[TestDate.now()]));}
 static now(){return Date.now()+clockOffset;}
}
let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},structuredClone,Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date:TestDate,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}

const printApi=load('app/api/personnel/print/route.ts');
const ctx=load('lib/mcp/context.ts').mcpActor,api=load('app/api/personnel/route.ts'),files=load('app/api/personnel/files/route.ts'),domain=load('lib/personnel.ts'),catalog=load('lib/mcp/tools.ts'),tasks=load('app/api/tasks/route.ts'),duties=load('lib/duties.ts');
let tail=Promise.resolve();const batch=db.batch.bind(db);db.batch=stmts=>{const next=tail.then(()=>batch(stmts));tail=next.catch(()=>{});return next};
const base='https://test.local',now=new Date().toISOString(),today=duties.dayAt(),day=duties.addDay(today,-10),next=duties.addDay(today,2);
const req=(url,b,origin=base)=>new Request(base+url,{method:b?'POST':'GET',headers:{origin,'Content-Type':'application/json'},...(b?{body:JSON.stringify(b)}:{})});
function actor(id,roles=[],extra={}){const u={userId:'local:'+id,email:id+'@test.local',name:id,isAdmin:false,permissions:{read:[],write:[],eventStages:[],personnelRoles:roles,...extra}};sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,created,updated) VALUES(?,?,?,'company','active',?,?,?,?)").run(id,u.email,id,u.userId,JSON.stringify(u.permissions),now,now);return u;}
const alice=actor('alice'),bob=actor('bob'),manager=actor('manager'),hr=actor('hr',['hr']),payroll=actor('payroll',['payroll']),approver=actor('approver',['approver']),finance=actor('finance',['finance']),treasury=actor('treasury',['treasury']),ceo=actor('ceo',['executive_viewer']),external=actor('external',[],{salesAgentId:'outside',salesRoles:['agent']});
const row=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return r?{...r,data:JSON.parse(r.data)}:null};
async function get(u,q=''){const r=await ctx.run(u,()=>api.GET(req('/api/personnel'+q)));return {status:r.status,data:await r.json()}}
async function post(u,b){const r=await ctx.run(u,()=>api.POST(req('/api/personnel',{id:crypto.randomUUID(),confirmed:true,revision:0,notes:'Actual evidence',...b})));return {status:r.status,data:await r.json()}}
async function ok(u,b){const r=await post(u,b);assert.equal(r.status,200,JSON.stringify({b,r}));return r.data.id;}
const apply=(u,id,mode,extra={})=>post(u,{recordId:id,revision:row(id).revision,mode,...extra});
const success=async(u,id,mode,extra={})=>{const r=await apply(u,id,mode,extra);assert.equal(r.status,200,JSON.stringify({mode,r}));return r};
const seed=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now);
const profile={mode:'employee',code:'A01',memberId:'alice',managerId:'manager',start:day,end:'',title:'Engineer',unit:'Production',location:'Factory',employment:'Full time',leaveMinutes:960,bankAccount:'IR220000000000000000000001',personal:'PRIVATE-PERSONAL'};
(async()=>{
 assert.equal((await get(external)).status,403);assert.equal((await post(alice,profile)).status,403);
 const projection=load('lib/personnel-portal.ts').ownPersonnelWork([{id:'private-period',type:'hr_period',revision:1,data:{title:'Own period',start:day,end:day,deadline:day,state:'approved',memberIds:['privileged','other'],work:{other:{bank:'OTHER-PERSON-WORK'}},history:[{notes:'PRIVATE-PERIOD-NOTE'}]}}],{id:'privileged',admin:true,has:()=>true},day,day);assert.deepEqual(Array.from(projection.periods[0].data.memberIds),['privileged']);assert.ok(!JSON.stringify(projection).includes('OTHER-PERSON-WORK'));assert.ok(!JSON.stringify(projection).includes('PRIVATE-PERIOD-NOTE'));
 const eid=await ok(hr,profile);await ok(hr,{...profile,memberId:'bob',code:'B01'});
 const personalBeforeShift=(await get(alice)).data;assert.equal(personalBeforeShift.profileStatus.ready,true);assert.equal(personalBeforeShift.profileStatus.services.leave.ready,false);assert.equal(personalBeforeShift.profileStatus.services.finance.ready,true);assert.ok(personalBeforeShift.profileStatus.services.leave.missing.some(f=>f.key==='shift'));assert.equal(personalBeforeShift.documentStatus.ruling.state,'missing');
 assert.equal((await post(hr,{...profile,code:'A02'})).status,409);
 const managerView=(await get(manager)).data;assert.ok(!JSON.stringify(managerView).includes('IR220000000000000000000001'));assert.ok(!JSON.stringify(managerView).includes('PRIVATE-PERSONAL'));assert.equal((await get(bob)).data.records.filter(r=>r.type==='hr_employee').length,1);
 const shiftFields={mode:'shift',title:'Day shift',startTime:'08:00',endTime:'16:00',weekdays:[0,1,2,3,4,5,6],holidays:[],breakMinutes:0};
 const sid=await ok(hr,shiftFields), originalShift=row(sid);
 assert.equal((await post(hr,{...shiftFields,title:' DAY   SHIFT '})).status,409);
 assert.equal((await post(hr,{...shiftFields,recordId:'missing-shift'})).status,404);
 assert.equal((await apply(hr,eid,'shift',shiftFields)).status,400);
 const editedShift={...shiftFields,startTime:'07:45'};
 const unauthorizedEdit=await apply(payroll,sid,'shift',editedShift);
 assert.equal(unauthorizedEdit.status,403,JSON.stringify(unauthorizedEdit));
 assert.equal((await success(hr,sid,'shift',editedShift)).data.id,sid);
 assert.equal(row(sid).revision,originalShift.revision+1);
 const workReport=await load('lib/daily-work.ts').dailyWorkReport(db,new URLSearchParams({day:today}));
 const hrWork=workReport.people.find(person=>person.name===hr.name);
 const scheduleWork=hrWork.activities.find(activity=>activity.label==='ثبت برنامهٔ کاری');
 assert.equal(scheduleWork.forms,1,'Creating and editing the same shift is one form');
 assert.equal(scheduleWork.count,2,'Only successful writes by HR appear in the report');
 assert.equal(row(sid).data.startTime,'07:45');
 assert.equal(row(sid).data.createdBy,originalShift.data.createdBy);
 assert.equal(row(sid).data.createdAt,originalShift.data.createdAt);
 assert.equal(sql.prepare("SELECT COUNT(*) count FROM flow_entities WHERE type='hr_shift'").get().count,1);
 assert.equal((await post(hr,{...editedShift,recordId:sid,revision:originalShift.revision})).status,409);
 await success(hr,sid,'shift',shiftFields);
 const duplicateId='legacy-duplicate-shift';
 seed(duplicateId,'hr_shift',row(sid).data);
 assert.equal((await apply(payroll,duplicateId,'shift_delete')).status,403);
 assert.equal((await post(hr,{mode:'shift_delete',recordId:duplicateId,revision:0})).status,409);
 assert.equal((await success(hr,duplicateId,'shift_delete')).data.id,duplicateId);
 assert.equal(row(duplicateId).data.state,'deleted');
 assert.equal(row(duplicateId).data.history.at(-1).mode,'shift_delete');
 assert.equal(row(sid).data.state,'published');
 assert.ok(!(await get(hr)).data.records.some(r=>r.id===duplicateId));
 assert.equal((await post(hr,{mode:'assignment',memberId:'alice',start:day,end:today,shiftId:duplicateId})).status,409);
 for(const mid of ['alice','bob']){
  const assignment={mode:'assignment',memberId:mid,start:day,end:duties.addDay(today,30),shiftId:sid};
  const id=await ok(hr,{...assignment,notes:mid==='alice'?'':undefined});
  const record=row(id).data;
  assert.equal(record.shiftId,sid);
  assert.equal(record.memberId,mid);
  assert.equal(record.history.at(-1).notes,'تخصیص برنامه کاری');
 }
 assert.equal((await apply(hr,sid,'shift',editedShift)).status,409);
 assert.equal((await apply(hr,sid,'shift_delete')).status,409);
 assert.equal(row(sid).data.startTime,'08:00');
 const monthly=await load('lib/personnel-attendance-month.ts').attendanceMonth('alice',day,today);
 assert(monthly.days.some(d=>d.day===day),'Assigned day in employee calendar');
 assert(monthly.punches.every(p=>!p.data.memberId||p.data.memberId==='alice'));
 const friday=Object.entries(monthly.calendar).find(([day])=>new Date(day+'T12:00Z').getUTCDay()===5);
 assert(friday,'Weekly Friday holiday is visible in employee month');
 const personalAfterShift=(await get(alice)).data;assert.equal(personalAfterShift.profileStatus.services.leave.ready,true);assert.equal(personalAfterShift.personalWork.assignments.length,1);assert.equal(personalAfterShift.personalWork.assignments[0].data.memberId,'alice');assert.equal(personalAfterShift.personalWork.assignments[0].shift.startTime,'08:00');assert.ok(!JSON.stringify(personalAfterShift.personalWork).includes('IR220000000000000000000001'));
 const leave={mode:'request',kind:'leave',memberId:'alice',leaveType:'annual',start:next,end:next};const lid=await ok(alice,leave);
 assert.equal((await apply(alice,lid,'approve')).status,403);assert.equal((await post(bob,{...leave,start:today,end:today})).status,403);
 assert.equal((await get(alice)).data.balances[0].availableMinutes,480);assert.equal((await post(alice,leave)).status,400);
 const task=sql.prepare("SELECT * FROM duty_runs WHERE template_id='personnel' AND period=? AND assignee='manager'").get(lid);assert.ok(task);
 assert.equal(JSON.parse(task.data).personnelLeaveReview,undefined,'already-issued tasks have no routing hint in storage');
 const managerTasks=await ctx.run(manager,()=>tasks.GET(req('/api/tasks')));
 assert.equal(managerTasks.status,200);
 const reviewTask=(await managerTasks.json()).tasks.find(t=>t.id===task.id);
 assert.equal(reviewTask?.data.personnelLeaveReview,true);
 assert.equal(reviewTask.data.recordId,lid);
 const unrelatedTasks=await ctx.run(bob,()=>tasks.GET(req('/api/tasks')));
 assert.equal(unrelatedTasks.status,200);
 assert.ok(!(await unrelatedTasks.json()).tasks.some(t=>t.id===task.id));
 const managerPortal=(await get(manager)).data;assert.equal(managerPortal.managementInbox.enabled,true);assert.ok(managerPortal.managementInbox.leaveReport.some(r=>r.id===lid));
 const ceoPortal=(await get(ceo)).data;assert.equal(ceoPortal.managementInbox.leaveReportReadOnly,true);assert.ok(ceoPortal.managementInbox.leaveReport.some(r=>r.id===lid));assert.equal((await apply(ceo,lid,'approve')).status,403);
 const generic=await ctx.run(manager,()=>tasks.POST(req('/api/tasks',{id:crypto.randomUUID(),confirmed:true,mode:'submit',taskId:task.id,revision:task.revision,note:'Shortcut'})));assert.equal(generic.status,400);
 await success(manager,lid,'approve');assert.equal(row(lid).data.state,'hr');
 assert.equal(sql.prepare("SELECT state FROM duty_runs WHERE id=?").get(task.id).state,'completed');
 assert.ok(sql.prepare("SELECT id FROM duty_runs WHERE template_id='personnel' AND period=? AND assignee='hr' AND state='open'").get(lid));
 await success(hr,lid,'approve');assert.equal(row(lid).data.state,'approved');
 const cancel=await ok(alice,{mode:'request',kind:'cancel',targetId:lid});await success(manager,cancel,'approve');await success(hr,cancel,'approve');assert.equal(row(lid).data.state,'cancelled');assert.equal((await get(alice)).data.balances[0].availableMinutes,960);
 // Role revocation changes both access and task ownership immediately.
 const second=await ok(alice,{...leave,start:today,end:today});await success(manager,second,'approve');const oldPermissions=JSON.stringify(hr.permissions);sql.prepare('UPDATE app_members SET permissions=? WHERE id=?').run(JSON.stringify({read:[],write:[],eventStages:[]}), 'hr');assert.equal((await apply(hr,second,'approve')).status,404);sql.prepare('UPDATE app_members SET permissions=? WHERE id=?').run(oldPermissions,'hr');await success(hr,second,'reject');
 // Evidence inherits the parent's current permissions and remains immutable.
 const doc=await ok(hr,{mode:'document',memberId:'alice',title:'Employment certificate',text:'PRIVATE-DOCUMENT',effective:day});const fid=crypto.randomUUID(),uploadReq=()=>new Request(base+'/api/personnel/files?'+new URLSearchParams({id:fid,caseId:doc,filename:'certificate.pdf',confirmed:'true'}),{method:'POST',headers:{origin:base},body:new TextEncoder().encode('%PDF-1.4 actual')});
 const upload=await ctx.run(hr,()=>files.POST(uploadReq()));assert.equal(upload.status,200,await upload.text());assert.equal((await ctx.run(alice,()=>files.GET(req('/api/personnel/files?id='+fid)))).status,404);
 await success(hr,doc,'submit');assert.equal((await apply(hr,doc,'publish')).status,403);await success(approver,doc,'publish');assert.equal((await ctx.run(alice,()=>files.GET(req('/api/personnel/files?id='+fid)))).status,200);assert.equal((await ctx.run(manager,()=>files.GET(req('/api/personnel/files?id='+fid)))).status,404);await success(alice,doc,'acknowledge');
 // No duplicate concurrent request can reserve the same remaining leave.
 const race=await Promise.all([post(alice,{...leave,start:next,end:duties.addDay(next,1)}),post(alice,{...leave,start:next,end:duties.addDay(next,1)})]);assert.equal(race.filter(r=>r.status===200).length,1);const raceId=race.find(r=>r.status===200).data.id;await success(alice,raceId,'withdraw');
 // Old raw attendance is never edited: approved correction supplies a separately audited effective interval.
 const correction=await ok(alice,{mode:'request',kind:'correction',start:day,end:day,inAt:day+'T08:00:00+03:30',outAt:day+'T16:00:00+03:30'});await success(manager,correction,'approve');await success(hr,correction,'approve');
 const work=(await get(alice,'?from='+day+'&to='+day)).data.summaries[0];assert.equal(work.worked,480);assert.equal(work.shortfall,0);
 const policy=await ok(payroll,{mode:'policy',title:'Approved contract rates',insuranceBps:1000,insuranceCap:'0',taxBps:1000,taxExemption:'0'});await success(payroll,policy,'submit');assert.equal((await apply(payroll,policy,'publish')).status,403);await success(approver,policy,'publish');
 const ruling=await ok(hr,{mode:'ruling',memberId:'alice',title:'Pay ruling',text:'Agreed contract',effective:day,monthlyBase:'100000',monthlyAllowance:'0',overtimeHourly:'600',policyId:policy});await success(hr,ruling,'submit');await success(approver,ruling,'publish');assert.equal((await get(manager)).data.records.some(r=>r.id===ruling),false);
 const loan=await ok(alice,{mode:'request',kind:'loan',amount:'2000',installments:2,repaymentStart:day});await success(hr,loan,'approve');await success(finance,loan,'approve');await success(treasury,loan,'pay',{amount:'2000',day,reference:'LOAN-TRANSFER'});
 const period=await ok(hr,{mode:'period',title:'Test payroll period',start:day,end:day,deadline:duties.addDay(day,1),memberIds:['alice']});await success(hr,period,'close_work');assert.equal((await post(hr,{mode:'punch',memberId:'alice',day,at:day+'T08:00:00+03:30',direction:'in',reference:'Manual'})).status,409);
 const ownPeriod=(await get(alice)).data;assert.deepEqual(Array.from(ownPeriod.records.find(r=>r.id===period).data.memberIds),['alice']);assert.ok(ownPeriod.personalWork.periods.some(r=>r.id===period));assert.ok(ownPeriod.personalWork.periods.every(r=>r.data.memberIds.length===1&&r.data.memberIds[0]==='alice'));
 await success(payroll,period,'calculate');const slip=sql.prepare("SELECT id FROM flow_entities WHERE type='hr_payroll'").get().id;assert.equal(row(slip).data.gross,'100000');assert.equal(row(slip).data.insurance,'10000');assert.equal(row(slip).data.tax,'9000');assert.equal(row(slip).data.net,'80000');assert.equal(row(loan).data.recovered,'0');assert.equal((await get(alice)).data.records.some(r=>r.id===slip),false);assert.equal((await get(alice)).data.documentStatus.payroll.state,'pending');
 await success(approver,slip,'approve_payroll');await success(approver,slip,'publish');assert.equal((await get(alice)).data.records.some(r=>r.id===slip),true);assert.equal((await get(alice)).data.documentStatus.payroll.state,'published');assert.equal((await get(manager)).data.records.some(r=>r.id===slip),false);await success(finance,slip,'approve_payment');
 await success(treasury,slip,'pay',{amount:'30000',day,reference:'SALARY-PART-1'});assert.equal(row(slip).data.state,'partial');assert.equal(row(loan).data.recovered,'0');assert.equal((await apply(treasury,slip,'pay',{amount:'60000',day,reference:'TOO-MUCH'})).status,400);
 await success(treasury,slip,'pay',{amount:'50000',day,reference:'SALARY-PART-2'});assert.equal(row(slip).data.state,'paid');assert.equal(row(loan).data.recovered,'1000');await success(approver,period,'close_period');assert.equal(row(slip).data.state,'closed');const printed=await ctx.run(alice,()=>printApi.GET(req('/api/personnel/print?id='+slip)));assert.equal(printed.status,200);assert.ok((await printed.text()).includes('کد پرسنلی'));assert.equal((await ctx.run(manager,()=>printApi.GET(req('/api/personnel/print?id='+slip)))).status,404);assert.equal((await apply(approver,period,'reopen_work')).status,400);

 // Payroll may be rejected and recalculated before publication/payment, preserving superseded slips.
 const day2=duties.addDay(day,1),period2=await ok(hr,{mode:'period',title:'Correction period',start:day2,end:day2,deadline:duties.addDay(day2,1),memberIds:['bob']});
 const ruling2=await ok(hr,{mode:'ruling',memberId:'bob',title:'Bob ruling',text:'Contract',effective:day,monthlyBase:'1000',monthlyAllowance:'0',overtimeHourly:'0',policyId:policy});await success(hr,ruling2,'submit');await success(approver,ruling2,'publish');
 await success(hr,period2,'close_work');await success(payroll,period2,'calculate');const rejectedSlip=sql.prepare("SELECT id FROM flow_entities WHERE type='hr_payroll' AND json_extract(data,'$.memberId')='bob'").get().id;await success(approver,rejectedSlip,'reject');await success(approver,period2,'cancel_calculation');assert.equal(row(rejectedSlip).data.state,'cancelled');assert.equal(row(period2).data.state,'draft');await success(hr,period2,'close_work');await success(payroll,period2,'calculate');
 // Overnight hourly leave uses the next calendar morning, and work on an off day is approved overtime.
 const fixtures=[{id:'night',type:'hr_shift',data:{weekdays:[0,1,2,3,4,5,6],holidays:[],startTime:'22:00',endTime:'06:00',breakMinutes:0}},{id:'assignment',type:'hr_assignment',data:{memberId:'x',start:day,end:day,shiftId:'night'}},{id:'x',type:'hr_employee',data:{memberId:'x',start:day,end:''}}];
 assert.equal(domain.leaveMinutes(fixtures,'x',{start:day,end:day,hourly:true,startTime:'01:00',endTime:'03:00'}),120);
 const off=structuredClone(fixtures);off[0].data.holidays=[day];off.push({id:'i',type:'hr_punch',data:{memberId:'x',day,at:day+'T22:00:00+03:30',direction:'in'}},{id:'o',type:'hr_punch',data:{memberId:'x',day,at:duties.addDay(day,1)+'T06:00:00+03:30',direction:'out'}},{id:'ot',type:'hr_request',data:{memberId:'x',kind:'overtime',state:'approved',start:day,end:day,inAt:day+'T22:00:00+03:30',outAt:duties.addDay(day,1)+'T06:00:00+03:30'}});assert.equal(domain.workSummary(off,'x',day,day).overtime,480);
 // Concurrent permission changes invalidate the whole prepared mutation.
 const oldBatch=db.batch;db.batch=async statements=>{db.batch=oldBatch;sql.prepare("UPDATE app_members SET name='Changed payroll' WHERE id='payroll'").run();return oldBatch(statements)};const raceOp=crypto.randomUUID();assert.equal((await post(alice,{id:raceOp,mode:'request',kind:'certificate'})).status,409);assert.equal(row(raceOp),null);
 // Forced DB failure rolls back operation, data and audit, not just the last statement.
 sql.exec("CREATE TRIGGER hr_forced BEFORE INSERT ON flow_entities WHEN NEW.type='hr_request' BEGIN SELECT RAISE(ABORT,'forced'); END");const n=sql.prepare('SELECT COUNT(*) n FROM inventory_operations').get().n;assert.equal((await post(alice,{mode:'request',kind:'certificate'})).status,409);assert.equal(sql.prepare('SELECT COUNT(*) n FROM inventory_operations').get().n,n);sql.exec('DROP TRIGGER hr_forced');
 const body={id:crypto.randomUUID(),mode:'request',kind:'certificate'},created=await ok(alice,body);assert.equal((await post(alice,body)).data.repeated,true);assert.equal((await post(alice,{...body,notes:'Changed'})).status,409);
 const p={user:alice,scope:'read_write',tokenId:null};assert.equal((await catalog.executeTool('get_personnel',{},base,p)).me,'alice');await assert.rejects(()=>catalog.executeTool('personnel_apply',{id:crypto.randomUUID(),confirmed:true,mode:'request',revision:0,notes:'Certificate',kind:'certificate'},base,{...p,scope:'read'}),/read-only/);
 const salesManager=actor('next-manager'),secondSalesManager=actor('second-manager');
 const noManager=actor('no-manager'),manualStaff=actor('manual-staff'),multiStaff=actor('multi-staff');
 const newProfile=(memberId,managerId='')=>ok(hr,{...profile,memberId,managerId});
 await newProfile('next-manager');await newProfile('second-manager');
 const noneId=await newProfile('no-manager'),manualId=await newProfile('manual-staff','manager'),multiId=await newProfile('multi-staff');
 const bind=(memberId,defs)=>seed('member-role-assignment:'+memberId,'member_role_assignment',{memberId,bindings:defs.map(profileId=>({profileId}))});
 bind('next-manager',['sales-manager']);bind('no-manager',['hospital-sales']);bind('manual-staff',['hospital-sales']);
 bind('multi-staff',['hospital-sales','home-service']);
 const sync=load('lib/personnel-tasks.ts').syncPersonnelTasks;
 await sync();
 assert.equal(row(noneId).data.managerId,'next-manager');
 assert.equal(row(noneId).data.managerSource,'role');
 assert.equal(row(manualId).data.managerId,'manager','recorded direct manager takes precedence');
 assert.equal(row(multiId).data.managerId,'','multiple roles need an explicit basis');
 bind('second-manager',['sales-manager']);
 const settings=await get(hr,'?managerFor='+multiId);
 assert.equal(settings.status,200);assert.equal(settings.data.roleId,'');
 assert.equal(settings.data.suggestions.find(role=>role.id==='hospital-sales').candidates.length,2);
 assert.equal((await get(manualStaff,'?managerFor='+manualId)).status,403);
 const roleChoice={managerSource:'role',managerBasisRole:'hospital-sales',managerId:'next-manager'};
 assert.equal((await apply(hr,multiId,'personnel_manager',{...roleChoice,managerBasisRole:'sales'})).status,400);
 await success(hr,multiId,'personnel_manager',{...roleChoice,managerId:secondSalesManager.userId.slice(6)});
 assert.equal(row(multiId).data.managerBasisRole,'hospital-sales');
 assert.equal(row(multiId).data.managerId,'second-manager');
 assert.equal((await get(hr,'?managerFor='+multiId)).data.roleId,'hospital-sales');
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.bindings',json(?)),revision=revision+1 WHERE id='member-role-assignment:no-manager'")
  .run(JSON.stringify([{profileId:'hospital-sales'},{profileId:'home-service'}]));
 const newlyMultiple=(await get(hr,'?managerFor='+noneId)).data;
 assert.equal(newlyMultiple.managerId,'next-manager');
 assert.equal(newlyMultiple.roleId,'','a second role requires an explicit basis even after a single-role automatic assignment');
 await ok(hr,{mode:'assignment',memberId:'manual-staff',shiftId:sid,start:day,end:duties.addDay(today,30)});
 const waiting=await ok(manualStaff,{mode:'request',kind:'leave',leaveType:'annual',start:next,end:next});
 const taskAt=assignee=>sql.prepare("SELECT state FROM duty_runs WHERE period=? AND assignee=? AND template_id='personnel'").get(waiting,assignee)?.state;
 assert.equal(taskAt('manager'),'open');
 const waitingSettings=(await get(hr,'?managerFor='+manualId)).data;
 assert.equal(waitingSettings.source,'manual');assert.equal(waitingSettings.pending[0].id,waiting);
 assert.equal((await apply(manualStaff,manualId,'personnel_manager',roleChoice)).status,403);
 assert.equal((await apply(hr,manualId,'personnel_manager',roleChoice)).status,409);
 assert.equal((await apply(hr,manualId,'personnel_manager',{...roleChoice,managerTransfers:[{id:waiting,revision:99}]})).status,409);
 await success(hr,manualId,'personnel_manager',{...roleChoice,managerTransfers:waitingSettings.pending.map(({id,revision})=>({id,revision}))});
 assert.equal(row(manualId).data.managerId,'next-manager');
 assert.equal(row(waiting).data.history.at(-1).managerTransfer.from,'manager');
 assert.equal(taskAt('manager'),'completed');assert.equal(taskAt('next-manager'),'open');
 assert.equal((await apply(manager,waiting,'approve')).status,404);
 await success(salesManager,waiting,'approve');assert.equal(row(waiting).data.state,'hr');
 const workUser=actor('field-employee'),workId=await newProfile('field-employee','next-manager');
 await ok(hr,{mode:'assignment',memberId:'field-employee',shiftId:sid,start:day,end:duties.addDay(today,30)});
 seed('location-event','booth_event',{name:'نمایشگاه تست',start:today,end:today,manager:'next-manager',team:['field-employee'],mapPoint:{latitude:35.75,longitude:51.38}});
 assert.equal((await get(bob,'?fieldEventsFor=field-employee')).status,403);
 assert.equal((await get(salesManager,'?fieldEventsFor=field-employee')).data.events[0].id,'location-event');
 const plan={mode:'field_plan',memberId:'field-employee',start:today,eventId:'location-event',distanceKm:49.9,overnight:false,radius:150};
 assert.equal((await post(bob,plan)).status,403);
 assert.equal((await post(salesManager,{...plan,distanceKm:50})).status,400);
 assert.equal((await post(salesManager,{...plan,overnight:true})).status,400);
 const field=await ok(salesManager,plan);
 assert.equal((await post(salesManager,plan)).status,409,'concurrent duplicate day plans are disallowed');
 const position=(latitude=35.75,accuracy=10)=>({latitude,longitude:51.38,accuracy,observedAt:new Date().toISOString()});
 assert.equal((await apply(bob,field,'field_start',{position:position()})).status,404);
 await success(workUser,field,'field_start',{position:position()});
 assert.equal(row(field).data.fieldStart.match,'inside');
 assert.equal((await apply(workUser,field,'field_start',{position:position()})).status,409);
 let once=new Date(Date.now()-60000).toISOString();
 if(once<new Date(today+'T00:00:00+03:30').toISOString())once=new Date(today+'T00:00:00+03:30').toISOString();
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.fieldStart.at',?) WHERE id=?").run(once,field);
 await success(workUser,field,'field_end',{position:position()});
 assert.equal(row(field).data.state,'manager');
 assert.equal((await apply(workUser,field,'approve')).status,403);
 assert.equal(domain.workSummary(await domain.hrRows(),'field-employee',today,today).worked,0,'pending evidence does not enter work');
 await success(salesManager,field,'approve');
 const fieldSummary=domain.workSummary(await domain.hrRows(),'field-employee',today,today);
 assert.ok(fieldSummary.worked>0);assert.equal(fieldSummary.days[0].incomplete,false);
 assert.match(fieldSummary.days[0].fieldWorkNotes[0],/محدودهٔ نمایشگاه تست/);
 const fieldMonth=await load('lib/personnel-attendance-month.ts').attendanceMonth('field-employee',today,today);
 assert.match(fieldMonth.days.find(day=>day.day===today).fieldWorkNotes[0],/محدودهٔ نمایشگاه تست/);
 const fieldData=row(field).data,midpoint=(Date.parse(fieldData.inAt)+Date.parse(fieldData.outAt))/2;
 seed('field-overlap-in','hr_punch',{memberId:'field-employee',day:today,direction:'in',at:new Date(midpoint-1).toISOString()});
 seed('field-overlap-out','hr_punch',{memberId:'field-employee',day:today,direction:'out',at:new Date(midpoint+1).toISOString()});
 assert.equal(domain.workSummary(await domain.hrRows(),'field-employee',today,today).worked,fieldSummary.worked,'office and field intervals cannot count twice');
 const attendanceRows=(await domain.hrRows()).filter(record=>!record.id.startsWith('field-overlap-'));
 const shiftWindow=domain.scheduled(attendanceRows,'field-employee',today);
 const halfShift=attendanceRows.map(record=>record.id!==field?record:{...record,data:{...record.data,
  inAt:new Date(shiftWindow.start).toISOString(),outAt:new Date(shiftWindow.start+240*60000).toISOString()}});
 const payableWork=domain.workSummary(halfShift,'field-employee',today,today);
 assert.equal(payableWork.worked,240);
 assert.equal(payableWork.credited,240,'confirmed field work is payable regular work without station punches');
 const fieldMath=load('lib/personnel-field-work.ts').fieldCheckIn;
 const point={latitude:35.75,longitude:51.38};
 assert.equal(fieldMath(position(35.755),point,150,new Date().toISOString()).match,'outside');
 assert.equal(fieldMath(position(35.75,500),point,150,new Date().toISOString()).match,'uncertain');
 const csrf=await ctx.run(alice,()=>api.POST(req('/api/personnel',{mode:'request'},'https://evil.local')));assert.equal(csrf.status,403);
 const training=load('lib/training-context.ts').trainingContext;assert.equal((await training.run({actor:alice.userId,role:'sales'},()=>get(alice))).status,403);
 // A single station entry must reach the signed-in employee before an exit or shift assignment.
 const colleague=actor('station-colleague');
 seed('station-colleague-file','hr_employee',{memberId:'station-colleague',state:'active',start:day,name:'Station colleague'});
 const stations=load('lib/personnel-stations.ts');
 const ticket=await ctx.run(hr,()=>stations.createTicket({name:'Test station',location:'Office',mode:'both'}));
 const station=await stations.linkStation(ticket);
 const faceModelRoute=load('app/api/personnel/stations/route.ts');
 const beforeFaceModel=sql.prepare('SELECT revision,data FROM flow_entities WHERE id=?').get(station.station.id);
 const retiredModelRequest=await ctx.run(hr,()=>faceModelRoute.PATCH(new Request(base+'/api/personnel/stations',{
  method:'PATCH',headers:{origin:base,'Content-Type':'application/json'},
  body:JSON.stringify({action:'face_model',id:station.station.id,faceModel:'standard'}),
 })));
 assert.equal(retiredModelRequest.status,409);
 assert.deepEqual(sql.prepare('SELECT revision,data FROM flow_entities WHERE id=?').get(station.station.id),beforeFaceModel);
 console.log('PASS a cached model toggle is rejected without changing the station connection');
 await ctx.run(hr,()=>stations.setStationFaceEnrollment({id:station.station.id,enabled:true}));
 await ctx.run(hr,()=>stations.enrollMember({stationId:station.station.id,memberId:'station-colleague'}));
 const event={id:crypto.randomUUID(),memberId:'station-colleague',at:new Date().toISOString(),direction:'in'};
 const syncRoute=load('app/api/personnel/stations/sync/route.ts'),monthRoute=load('app/api/personnel/attendance-month/route.ts');
 const send=()=>syncRoute.POST(new Request(base+'/api/personnel/stations/sync',{method:'POST',headers:{Authorization:'Bearer '+station.token,'Content-Type':'application/json'},body:JSON.stringify(event)}));
 for(const repeated of [false,true]){
  const response=await send();assert.equal(response.status,200);assert.equal((await response.json()).repeated,repeated);
 }
 const monthFor=async account=>(await ctx.run(account,()=>monthRoute.GET(req('/api/personnel/attendance-month?month='+today)))).json();
 const mine=(await monthFor(colleague)).punches.filter(p=>p.id===event.id);
 assert.equal(mine.length,1);assert.equal(mine[0].data.direction,'in');assert.equal(mine[0].data.day,today);assert.equal(mine[0].data.at,event.at);
 assert(!(await monthFor(bob)).punches.some(p=>p.id===event.id));
 console.log('PASS synced station entry appears once in the employee profile before exit, including without a shift, and is private to the employee');
 const correctionDate=duties.addDay(today,-2),entered=correctionDate+'T08:00:00+03:30',exited=correctionDate+'T16:00:00+03:30';
 const effective=(time)=>new Date(correctionDate+'T'+time+':00+03:30').toISOString();
 for(const [id,direction,at] of [['old-entry','in',entered],['old-exit','out',exited]])
  seed(id,'hr_punch',{memberId:colleague.userId.slice(6),day:correctionDate,direction,at:new Date(at).toISOString(),state:'published',source:'station'});
 seed('station-colleague-assignment','hr_assignment',{memberId:'station-colleague',shiftId:sid,start:correctionDate,end:correctionDate,state:'published'});
 const rangeQuery='?from='+correctionDate+'&to='+correctionDate;
 const duration=async()=> (await get(hr,rangeQuery)).data.summaries.find(s=>s.memberId==='station-colleague').worked;
 assert.equal(await duration(),480);
 const first={id:crypto.randomUUID(),recordId:'old-entry',mode:'punch_edit',revision:1,at:correctionDate+'T09:00:00+03:30',notes:'Clock corrected from reception log'};
 for(const account of [colleague,payroll])assert.equal((await post(account,first)).status,403);
 assert.equal((await post(hr,{...first,notes:'   '})).status,400);
 assert.equal((await post(hr,{...first,at:correctionDate+'T16:01:00+03:30'})).status,409);
 assert.equal((await post(hr,first)).status,200);
 assert.equal((await post(hr,first)).data.repeated,true);
 assert.equal((await post(hr,{...first,id:crypto.randomUUID()})).status,409);
 await success(hr,'old-exit','punch_edit',{at:correctionDate+'T15:00:00+03:30'});
 await success(hr,'old-entry','punch_edit',{at:correctionDate+'T09:15:00+03:30',notes:'Updated source record'});
 assert.equal(await duration(),345);
 const corrected=row('old-entry').data;
 assert.equal(corrected.originalAt,effective('08:00'));
 assert.equal(corrected.at,effective('09:15'));
 assert.deepEqual(corrected.history.map(h=>[h.previousAt,h.newAt,h.actor,h.notes]),[
  [effective('08:00'),effective('09:00'),hr.userId,first.notes],
  [effective('09:00'),effective('09:15'),hr.userId,'Updated source record'],
 ]);
 seed('locked-attendance-correction','hr_period',{start:correctionDate,end:correctionDate,memberIds:['station-colleague'],state:'approved',work:{}});
 assert.equal((await apply(hr,'old-exit','punch_edit',{at:correctionDate+'T14:00:00+03:30'})).status,409);
 assert.equal(row('old-exit').data.at,effective('15:00'));
 const stationAt=new Date(Date.parse(event.at)-1000).toISOString().replace(/\.\d{3}Z$/,'Z');
 if(duties.dayAt(new Date(stationAt))===today){
  await success(hr,event.id,'punch_edit',{at:stationAt,notes:'Station clock verification'});
  assert.equal((await send()).status,200,'Station can safely replay the original payload after attendance correction');
  assert.equal((await monthFor(colleague)).punches.find(p=>p.id===event.id).data.at,new Date(stationAt).toISOString());
 }
 console.log('PASS HR direct time edits, correction history, partial permissions, work summary, locked periods and station replay');

 const events=load('app/api/events/route.ts');
 const eventLead=actor('planned-booth-lead',[],{salesRoles:['manager']});
 const attendant=actor('planned-booth-member'),secondAttendant=actor('planned-booth-second'),excluded=actor('planned-booth-excluded');
 await newProfile('planned-booth-member','planned-booth-lead');
 await newProfile('planned-booth-second','planned-booth-lead');
 await newProfile('planned-booth-excluded','planned-booth-lead');
 const eventId='event-'+crypto.randomUUID();
 const planFields={event:eventId,manager:'planned-booth-lead',team:['planned-booth-member','planned-booth-second','planned-booth-excluded'],
  start:today,end:next,attendanceExceptions:[{memberId:'planned-booth-excluded',days:[today]}]};
 const eventsPost=async(user,body)=>{
  const res=await ctx.run(user,()=>events.POST(req('/api/events',body)));
  return {status:res.status,data:await res.json()};
 };
 const eventsRead=async(user,query)=>{
  const res=await ctx.run(user,()=>events.GET(req('/api/events?event='+eventId+'&'+query)));
  return {status:res.status,data:await res.json()};
 };
 const legacyId='event-'+crypto.randomUUID();
 seed(legacyId,'booth_event',{name:'Legacy booth',start:today,end:next,team:planFields.team,manager:planFields.manager});
 const legacyPlan=await eventsPost(eventLead,{...planFields,event:legacyId,mode:'attendance_plan',revision:row(legacyId).revision});
 assert.equal(legacyPlan.status,200,JSON.stringify(legacyPlan));
 assert.deepEqual(row(legacyId).data.attendanceExceptions,planFields.attendanceExceptions);
 const retainedPlan={...planFields,event:legacyId,mode:'attendance_plan',revision:row(legacyId).revision};
 sql.prepare("UPDATE app_members SET status='inactive' WHERE id IN (?,?)").run(planFields.manager,planFields.team[0]);
 const otherManager=actor('other-event-manager',[],{salesRoles:['manager']});
 const retained=await eventsPost(otherManager,retainedPlan);
 assert.equal(retained.status,200,JSON.stringify(retained));
 assert.equal(row(legacyId).data.manager,planFields.manager);
 assert.deepEqual(row(legacyId).data.team,planFields.team);
 assert.equal((await eventsPost(otherManager,{...retainedPlan,manager:planFields.team[0],revision:row(legacyId).revision})).status,400);
 assert.equal((await eventsPost(otherManager,{...retainedPlan,event:'event-'+crypto.randomUUID(),mode:'create',name:'Test'})).status,400);
 sql.prepare("UPDATE app_members SET status='active' WHERE id IN (?,?)").run(planFields.manager,planFields.team[0]);
 const movedId='event-'+crypto.randomUUID();
 const replacements=[['retired-director','planned-booth-lead','1234567891'],['retired-seller','planned-booth-member','1234567892']];
 for(const [retired,active,code] of replacements){
  actor(retired);
  sql.prepare("UPDATE app_members SET name=?,status='deleted' WHERE id=?").run(active,retired);
  seed('archive-file-'+retired,'staff_test_archive',{memberId:retired,nationalId:code});
  seed('active-file-'+active,'hr_employee',{memberId:active,nationalId:code});
 }
 const movedPlan={manager:'retired-director',managerName:'planned-booth-lead',team:['retired-seller'],start:today,end:next,attendanceExceptions:[{memberId:'retired-seller',days:[next]}]};
 seed(movedId,'booth_event',{...movedPlan,name:'Existing exhibition'});
 const transferred=await eventsPost(otherManager,{...movedPlan,event:movedId,revision:1,mode:'attendance_plan'});
 assert.equal(transferred.status,200,JSON.stringify(transferred));
 assert.deepEqual(transferred.data.unresolvedMembers,[]);
 assert.equal(row(movedId).data.manager,'planned-booth-lead');
 assert.deepEqual(row(movedId).data.team,['planned-booth-member']);
 assert.deepEqual(row(movedId).data.attendanceExceptions,[{memberId:'planned-booth-member',days:[next]}]);
 const qrAfterTransfer=await eventsPost(eventLead,{mode:'attendance_qr',event:movedId,action:'field_start'});
 assert.equal(qrAfterTransfer.status,200);
 for(const [,active] of replacements)sql.prepare("DELETE FROM flow_entities WHERE id=?").run('active-file-'+active);
 const create={...planFields,mode:'create',name:'نمایشگاه برنامه‌ریزی‌شده',place:'تهران',brief:''};
 assert.equal((await eventsPost(eventLead,{...create,attendanceExceptions:[{memberId:'bob',days:[today]}]})).status,400);
 assert.equal((await eventsPost(eventLead,create)).status,200);
 const visitSave={mode:'visit',event:eventId,id:'visit-'+crypto.randomUUID(),revision:0,draft:true,fields:{person:'Test visitor'}};
 for(const revision of [0,1]){
  const request={...visitSave,revision,fields:{person:'Test visitor '+revision}};
  const accepted=await eventsPost(attendant,request);
  assert.equal(accepted.status,200);
  assert.deepEqual(await eventsPost(attendant,request),accepted,'Replay after losing the save response');
  assert.equal(row(request.id).revision,revision+1);
  assert.equal((await eventsPost(attendant,{...request,fields:{person:'Different'}})).status,409);
 }
 assert.equal((await eventsPost(secondAttendant,visitSave)).status,409);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM access_audit WHERE target=? AND action='exhibition_visit_save'").get(visitSave.id).n,2);
 const mobile=load('lib/exhibition-contract.ts').exhibitionMobile;
 for(const raw of ['+93 700 123 456','۰۰۹۳۷۰۰۱۲۳۴۵۶','٠٧٠٠١٢٣٤٥٦'])assert.equal(mobile(raw),'+93700123456');
 assert.equal(mobile('+۹۸۹۱۲۱۲۳۴۵۶۷'),'09121234567');
 assert.equal(mobile('+93700123'),'');
 for(const phone of ['+9647701234567','+905321234567','+37477123456','+994501234567','+99365123456','+923001234567',
  '+971501234567','+96892123456','+97455123456','+97336123456','+96551234567','+966501234567','+79161234567','+77011234567']){
  assert.equal(mobile(phone),phone);
  assert.equal(mobile('00'+phone.slice(1)),phone);
  assert.equal(load('lib/sales-leads.ts').leadPhone(mobile(phone)),phone);
 }
 for(const invalid of ['+964-ABC-1234','+00012345678','+9711234567890123456','+98','+93'])assert.equal(mobile(invalid),'');
 const afghanVisit={...visitSave,id:'visit-'+crypto.randomUUID(),presented:true,fields:{person:'Test visitor',city:'Kabul',phone:'۰۷۰۰۱۲۳۴۵۶',subject:'Catalog'}};
 assert.equal((await eventsPost(attendant,afghanVisit)).status,200);
 assert.equal(row(afghanVisit.id).data.phone,'+93700123456');
 assert.equal(row(afghanVisit.id).data.phoneCountry,'AF');
 for(const [country,phone,canonical,savedCountry] of [
  ['IR','۰۹۱۲۱۲۳۴۵۶۷','09121234567','IR'],
  ['AF','۰۷۰۰۱۲۳۴۵۶','+93700123456','AF'],
  ['IQ','07701234567','+9647701234567','IQ'],
  ['AE','0501234567','+971501234567','AE'],
  ['TR','05321234567','+905321234567','TR'],
  ['GB','07700900123','+447700900123','GB'],
  ['IR','+9647701234567','+9647701234567','IQ'],
 ]){
  const request={...afghanVisit,id:'visit-'+crypto.randomUUID(),fields:{...afghanVisit.fields,phone,phoneCountry:country}};
  const accepted=await eventsPost(attendant,request);
  assert.equal(accepted.status,200,JSON.stringify(accepted));
  assert.equal(row(request.id).data.phone,canonical);
  assert.equal(row(request.id).data.phoneCountry,savedCountry);
  assert.deepEqual(await eventsPost(attendant,request),accepted);
  assert.equal(row(request.id).revision,1);
 }
 for(const [phone,phoneCountry] of [['07701','IQ'],['07701234567','ZZ']]){
  const invalid={...afghanVisit,id:'visit-'+crypto.randomUUID(),fields:{...afghanVisit.fields,phone,phoneCountry}};
  assert.equal((await eventsPost(attendant,invalid)).status,400);
 }
 const referred=await eventsPost(eventLead,{id:afghanVisit.id,event:eventId,revision:1,mode:'refer',ownerId:planFields.manager,segment:'hospital',nextAction:'Call',nextDue:next});
 assert.equal(referred.status,200,JSON.stringify(referred));
 assert.equal(row(referred.data.id).data.phone,'+93700123456');
 const supervisedId='event-'+crypto.randomUUID(),yesterday=duties.addDay(today,-1);
 seed(supervisedId,'booth_event',{name:'گزارش غرفه',start:yesterday,end:yesterday,team:[secondAttendant.userId.slice(6),excluded.userId.slice(6)],manager:attendant.userId.slice(6)});
 const reportVisit=await eventsPost(secondAttendant,{...visitSave,event:supervisedId,id:'visit-'+crypto.randomUUID(),draft:false,fields:{
  person:'بازدید امروز',company:'کلینیک آزمون',position:'مدیر',specialty:'خرید',phone:'09121234567',phoneCountry:'IR',
  subject:'موضوع امروز',city:'تهران',roles:'تصمیم‌گیر خرید',note:'یادداشت اختصاصی بازدید',action:'تماس تلفنی'
 }});
 assert.equal(reportVisit.status,200,JSON.stringify(reportVisit));
 const oldVisit='visit-'+crypto.randomUUID();
 seed(oldVisit,'booth_visit',{event:supervisedId,day:yesterday,creator:secondAttendant.userId.slice(6),person:'بازدید دیروز',draft:true});
 const historical='visit-'+crypto.randomUUID(),orderId='report-order',leadId='report-sales-lead';
 seed(orderId,'sales_order',{code:'SO-REPORT',state:'approved',invoiceId:'invoice-report'});
 seed(leadId,'sales_lead',{stage:'converted',ownerId:eventLead.userId.slice(6),orderId,lastContact:{summary:'پیگیری فروش'}});
 seed(historical,'booth_visit',{event:supervisedId,day:yesterday,creator:'former-booth-user',creatorName:'عضو سابق',person:'بازدید فاکتورشده',leadId});
 const getReport=async(user,params='leadReport=1',event=supervisedId)=>{
  const res=await ctx.run(user,()=>events.GET(req('/api/events?event='+event+'&'+params)));
  return {status:res.status,data:await res.json()};
 };
 const boothReport=await getReport(attendant);
 assert.equal(boothReport.status,200,JSON.stringify(boothReport));
 assert.deepEqual(await getReport(eventLead),boothReport,'Sales manager and the assigned supervisor see the same event rows');
 assert.equal((await getReport(secondAttendant)).status,403);
 assert.equal((await getReport(bob)).status,403);
 assert.equal((await getReport(attendant,'leadReport=1',legacyId)).status,403);
 assert.ok(boothReport.data.staff.some(member=>member.id===excluded.userId.slice(6)),'The roster includes a coworker with zero visits');
 assert.ok(boothReport.data.staff.some(member=>member.name==='عضو سابق'),'Historical registrations retain their creator');
 assert.deepEqual(boothReport.data.leads.map(lead=>lead.status).sort(),['draft','invoiced','saved']);
 assert.ok(!JSON.stringify(boothReport.data).includes('09121234567'),'Team report does not expose contact phones');
 assert.ok(!JSON.stringify(boothReport.data).includes('یادداشت اختصاصی بازدید'),'Full notes are loaded only for the selected visit');
 const fullVisit=(await getReport(attendant,'visit='+reportVisit.data.id)).data.visits[0].data;
 for(const [key,value] of Object.entries({phone:'09121234567',phoneCountry:'IR',city:'تهران',roles:'تصمیم‌گیر خرید',note:'یادداشت اختصاصی بازدید',action:'تماس تلفنی'})){
  assert.equal(fullVisit[key],value);
 }
 assert.equal((await getReport(eventLead,'visit='+historical)).data.visits[0].progress.order,'SO-REPORT');
 const detail=await getReport(eventLead,'visit='+oldVisit);
 assert.equal(detail.status,200);
 assert.deepEqual(detail.data.visits.map(visit=>visit.id),[oldVisit]);
 assert.equal((await getReport(excluded,'visit='+oldVisit)).status,404);
 assert.equal((await getReport(eventLead,'visit='+oldVisit,legacyId)).status,404);
 const todayReport=await getReport(secondAttendant,'reportDay=today');
 const yesterdayReport=await getReport(secondAttendant,'reportDay='+yesterday);
 assert.equal(todayReport.data.day,today);
 assert.deepEqual(todayReport.data.visits.map(visit=>visit.id),[reportVisit.data.id]);
 assert.deepEqual(yesterdayReport.data.visits.map(visit=>visit.id),[oldVisit]);
 const planView=(await eventsRead(eventLead,'attendance=1')).data;
 assert.equal(planView.event.canManageBooth,true);
 const memberVisitView=(await eventsRead(attendant,'')).data;
 assert.equal(memberVisitView.event.canManageBooth,false);
 assert.equal(memberVisitView.supervise,false);
 assert.equal(planView.people.length,4);
 assert.equal(planView.event.attendanceExceptions[0].days[0],today);
 assert.equal((await eventsRead(attendant,'attendance=1')).status,403);
 assert.equal((await eventsRead(bob,'home=1')).status,403);
 const scheduled=(await eventsRead(attendant,'home=1')).data.attendance;
 assert.equal(scheduled.state,'field_planned');
 assert.equal(scheduled.needsLocation,true,'The QR route does not require the GPS pin');
 assert.equal((await eventsRead(excluded,'home=1')).data.attendance,undefined);
 const issue=action=>eventsPost(eventLead,{mode:'attendance_qr',event:eventId,action});
 assert.equal((await eventsPost(attendant,{mode:'attendance_qr',event:eventId,action:'field_start'})).status,403);
 const entryCode=(await issue('field_start')).data.code;
 const startArgs={mode:'field_start',eventId,eventRevision:scheduled.eventRevision,qr:entryCode};
 assert.equal((await post(excluded,startArgs)).status,403);
 assert.equal((await post(attendant,{...startArgs,qr:entryCode.replace(/.$/,entryCode.endsWith('0')?'1':'0')})).status,409);
 const refreshedEntry=(await issue('field_start')).data.code;
 assert.notEqual(refreshedEntry,entryCode);
 const joinId=await ok(attendant,startArgs);
 const secondJoinId=await ok(secondAttendant,startArgs);
 assert.notEqual(secondJoinId,joinId,'The same entry QR creates a separate attendance record for each member');
 assert.equal(row(secondJoinId).data.memberId,'planned-booth-second');
 assert.equal(row(joinId).data.fieldStart.match,'qr');
 const startedAt=row(joinId).data.fieldStart.at;
 assert.equal((await post(attendant,startArgs)).status,409,'Another start cannot overwrite the first attendance timestamp');
 assert.equal((await apply(attendant,joinId,'field_end',{qr:entryCode})).status,409,'The entry code cannot be used to exit');
 const nextPlan={...planFields,revision:1,mode:'attendance_plan',team:['planned-booth-excluded']};
 assert.equal((await eventsPost(eventLead,nextPlan)).status,409,'A member with a running attendance session cannot be removed');
 const exitCode=(await issue('field_end')).data.code;
 const refreshedExit=(await issue('field_end')).data.code;
 const exitKey='booth-attendance-qr:'+eventId+':field_end';
 const activeExit=row(exitKey).data;
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.previous[0].expiresAt',0) WHERE id=?").run(exitKey);
 assert.equal((await apply(attendant,joinId,'field_end',{qr:exitCode})).status,409,'Renewal does not extend the earlier code expiry');
 sql.prepare('UPDATE flow_entities SET data=? WHERE id=?').run(JSON.stringify(activeExit),exitKey);
 await success(attendant,joinId,'field_end',{qr:exitCode});
 await success(secondAttendant,secondJoinId,'field_end',{qr:refreshedExit});
 assert.equal(row(secondJoinId).data.fieldEnd.match,'qr');
 assert.equal(row(joinId).data.inAt,startedAt);
 assert.equal(row(joinId).data.fieldEnd.match,'qr');
 assert.equal(row(joinId).data.state,'manager');
 assert.equal((await eventsRead(attendant,'home=1')).data.attendance.end.match,'qr');
 const mixedMember=actor('planned-booth-mixed');
 await newProfile('planned-booth-mixed','planned-booth-lead');
 const edit=await eventsPost(eventLead,{...planFields,revision:1,mode:'attendance_plan',team:[...planFields.team,'planned-booth-mixed'],attendanceExceptions:[]});
 assert.equal(edit.status,200,JSON.stringify(edit));
 const accepted=(await eventsRead(excluded,'home=1')).data.attendance;
 assert.equal(accepted.state,'field_planned');
 assert.equal((await post(excluded,{...startArgs,eventRevision:accepted.eventRevision})).status,409,'Changing the event invalidates issued QR codes');
 await success(eventLead,joinId,'approve');
 console.log('PASS booth attendance: default dates, exceptions, event scope, QR entitlement, first timestamps, distinct entry/exit codes and approval');

 const eventStation=await stations.linkStation(await ctx.run(hr,()=>stations.createTicket({name:'Exhibition station',location:'Exhibition',mode:'both'})));
 await ctx.run(hr,()=>stations.setStationFaceEnrollment({id:eventStation.station.id,enabled:true}));
 await ctx.run(hr,()=>stations.enrollMember({stationId:eventStation.station.id,memberId:'planned-booth-excluded'}));
 const stationRoute=load('app/api/personnel/stations/route.ts');
 const assignment={action:'event_assignment',id:eventStation.station.id,eventId};
 const assignStation=actor=>ctx.run(actor,()=>stationRoute.PATCH(new Request(base+'/api/personnel/stations',{method:'PATCH',headers:{origin:base,'Content-Type':'application/json'},body:JSON.stringify(assignment)})));
 assert.equal((await assignStation(excluded)).status,403);
 assert.equal((await assignStation(hr)).status,200);
 const expoStationPunch=body=>syncRoute.POST(new Request(base+'/api/personnel/stations/sync',{method:'POST',headers:{Authorization:'Bearer '+eventStation.token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
 const exhibitionEntry={id:crypto.randomUUID(),memberId:'planned-booth-excluded',at:new Date().toISOString(),direction:'auto'};
 const started=await expoStationPunch(exhibitionEntry);
 assert.equal(started.status,200,await started.clone().text());
 assert.equal((await started.json()).direction,'in');
 assert.equal((await (await expoStationPunch(exhibitionEntry)).json()).repeated,true);
 const stationRecord=row(exhibitionEntry.id);
 assert.equal(stationRecord.type,'hr_request','Booth station writes the same working record as QR/GPS');
 assert.equal(stationRecord.data.fieldStart.match,'station');
 assert.equal(stationRecord.data.fieldStart.capturedAt,exhibitionEntry.at);
 assert.equal(stationRecord.data.createdBy,eventStation.station.id);
 assert.equal((await expoStationPunch({...exhibitionEntry,id:crypto.randomUUID(),at:new Date().toISOString()})).status,409,'Immediate duplicate auto check-in must not check out');
 const sameMemberQr=(await issue('field_start')).data.code;
 assert.equal((await post(excluded,{mode:'field_start',eventId,eventRevision:accepted.eventRevision,qr:sameMemberQr})).status,409);
 const earlyExit={...exhibitionEntry,id:crypto.randomUUID(),at:new TestDate().toISOString(),direction:'out'};
 assert.equal((await expoStationPunch(earlyExit)).status,409,'The cooldown also applies to an explicit exit');
 clockOffset+=5*60000;
 const exhibitionExit={...earlyExit,at:new TestDate().toISOString()};
 const ended=await expoStationPunch(exhibitionExit);
 assert.equal(ended.status,200,await ended.clone().text());
 assert.equal((await (await expoStationPunch(exhibitionExit)).json()).repeated,true);
 assert.equal(row(exhibitionEntry.id).data.inAt,stationRecord.data.fieldStart.at,'The first server timestamp is preserved');
 assert.equal(row(exhibitionEntry.id).data.fieldEnd.match,'station');
 assert.equal((await eventsRead(excluded,'home=1')).data.attendance.state,'manager');
 assert.equal(row(exhibitionExit.id),null,'No regular punch is added for the same booth exit');
 await ctx.run(hr,()=>stations.enrollMember({stationId:eventStation.station.id,memberId:'planned-booth-mixed'}));
 const mixedEntry=await ok(mixedMember,{...startArgs,eventRevision:edit.data.revision,qr:(await issue('field_start')).data.code});
 const firstTime=row(mixedEntry).data.fieldStart.at;
 clockOffset+=5*60000;
 const mixedExit=await expoStationPunch({id:crypto.randomUUID(),memberId:'planned-booth-mixed',at:new TestDate().toISOString(),direction:'out'});
 assert.equal(mixedExit.status,200,await mixedExit.clone().text());
 assert.equal(row(mixedEntry).data.inAt,firstTime,'Switching from QR entry to station exit keeps the first timestamp');
 assert.equal(row(mixedEntry).data.fieldStart.match,'qr');
 assert.equal(row(mixedEntry).data.fieldEnd.match,'station');
 console.log('PASS exhibition station assignment, unified evidence and duplicate protection across sources');

 sql.prepare("UPDATE reset_control SET phase='maintenance',internal=0 WHERE id=1").run();assert.equal((await post(alice,{mode:'request',kind:'certificate'})).status,423);assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);
 console.log('Personnel passed: scoped identity/roles, salary and file privacy, no self approval, leave reservation/cancellation/concurrency, tasks, correction, payroll snapshots/tax/loan/partial payment, closed period, rollback/idempotency, MCP, CSRF, training and maintenance.');
})().catch(e=>{console.error(e);process.exit(1)});
