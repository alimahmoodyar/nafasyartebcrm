import {custodianProfileWork} from '@/lib/asset-profile-work';
import {memberCartable,taskRoles} from '@/lib/member-cartable';
import {syncServiceTasks} from '@/lib/after-sales';
import {serviceRead} from '@/lib/service-access';
import {syncServiceContractTasks} from '@/lib/service-contract-tasks';
import {serviceContractRights} from '@/lib/service-contracts-contract';
import {withRepresentativeSample} from '@/lib/representative-sample';
import {runServiceRolePreview,serviceRolePreview} from '@/lib/service-role-preview';
import {staffMissionProfileWork} from '@/lib/staff-mission-tasks';
import {salesManager} from '@/lib/sales-access';
import {profileWork,handoffShortageWork,warehouseRoleWork} from '@/lib/profile-work';
import {materialHistory} from '@/lib/process-history';
import {syncReceiptTemplates} from '@/lib/receipt-template-sync';
import {syncMaterialTasks} from '@/lib/material-tasks';
import {syncInventoryCounts} from '@/lib/inventory-counts';
import {guidanceOutline} from '@/lib/workflow-guidance';
import {allowsTaskAction} from '@/lib/task-completion';
import {syncDeclarationTasks} from '@/lib/asset-declaration-tasks';
import {syncForeignTasks} from '@/lib/foreign-purchase-tasks';
import {installForeignPosition} from '@/lib/foreign-purchase';
import {session,requireAccess,checkOrigin,accessResponse,AccessError} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {installDutyStarter,positionProfileFields} from '@/lib/duty-starter-install';
import {DUTY_STARTER_VERSION} from '@/lib/duty-starter';
import {boundedBody} from '@/lib/firmware-storage';
import {dutyVisible,memberId,taskAccess,taskText as text,taskRequired as required,validDay,dayAt,notice} from '@/lib/duties';
const json=(x:unknown)=>Response.json(x,{headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
const fail=(m:string,s=400):never=>{throw new AccessError(m,s)};
async function get(request?:Request,missions?:Awaited<ReturnType<typeof staffMissionProfileWork>>){try{const u=await requireAccess(),db=storage(),mid=await memberId(u);
 if(request&&new URL(request.url).searchParams.get('view')==='positions'){
  const positionId=new URL(request.url).searchParams.get('position')||'';
  const roles=(await db.prepare("SELECT * FROM flow_entities WHERE type='position' AND (?=1 OR EXISTS(SELECT 1 FROM json_each(data,'$.members') WHERE value=?)) ORDER BY created,id").bind(u.isAdmin?1:0,mid).all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)}));
  if(!positionId)return json({positions:roles.filter((p:any)=>!p.data.mergedInto).map((p:any)=>({id:p.id,name:p.data.name,unit:p.data.unit,mission:p.data.mission||'',active:p.data.active})),hint:'برای شرح کامل و برنامه‌ها، شناسه سمت را ارسال کنید.'});
  const role=roles.find((p:any)=>p.id===positionId);if(!role)fail('سمت پیدا نشد یا دسترسی ندارید.',404);
  const plans=(await db.prepare("SELECT * FROM flow_entities WHERE type='duty_template' AND json_extract(data,'$.positionId')=? ORDER BY created,id").bind(positionId).all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)}));
  const position=u.isAdmin?role:{id:role.id,data:{name:role.data.name,unit:role.data.unit,active:role.data.active,...Object.fromEntries(positionProfileFields.map(k=>[k,role.data[k]||'']))}};
  return json({position,templates:plans});
 }
 if(u.isAdmin||u.permissions.flowRoles?.includes('inventory')||u.permissions.supplyRoles?.some((r:string)=>['finance','ceo'].includes(r)))await syncInventoryCounts();
 if(serviceRead(u))await syncServiceTasks();else if(serviceContractRights(u).read)await syncServiceContractTasks();
 const purchaseServices=await import('@/lib/purchase-services');await purchaseServices.syncServiceFinanceTasks();
 const canPurchaseServices=await purchaseServices.purchaseServicesAvailable(u);
 const processView=request&&new URL(request.url).searchParams.get('view')==='process-history';
 if(!processView&&!u.profileReview&&!u.isAdmin){
  const keeper=u.permissions.assetRoles?.includes('custodian')===true;
  const missingDeclaration=await db.prepare("SELECT 1 FROM flow_entities a WHERE a.type='asset_declaration' AND ((json_extract(a.data,'$.state')='returned' AND json_extract(a.data,'$.memberId')=?) OR (?=1 AND json_extract(a.data,'$.state')='submitted' AND json_extract(a.data,'$.memberId')<>?)) AND NOT EXISTS(SELECT 1 FROM duty_runs t WHERE t.id='asset-declaration-task:'||a.id||':'||a.revision||':'||? AND t.state NOT IN ('completed','cancelled')) LIMIT 1").bind(mid,keeper?1:0,mid,mid).first();
  if(missingDeclaration){try{await syncDeclarationTasks();}catch{ /* The next cartable refresh retries synchronization. */ }}
 }
 const workspace=await memberCartable(u,request);
 const tasks=u.profileReview?[]:(await db.prepare(processView
  ?"SELECT * FROM duty_runs WHERE (?=1 OR assignee=? OR supervisor=?) AND state IN ('completed','cancelled','submitted') ORDER BY updated DESC,id"
  :"SELECT * FROM duty_runs WHERE (?=1 OR assignee=? OR supervisor=?)"+(workspace?" AND state NOT IN ('completed','cancelled')":"")+" ORDER BY CASE WHEN state IN ('completed','cancelled') THEN 1 ELSE 0 END,due,id"+(workspace?"":" LIMIT 300")).bind(u.isAdmin?1:0,mid,mid).all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)}));
 const allowedTasks:any[]=[];for(const t of tasks){if(workspace){
  const roles=taskRoles(t.data,workspace.roles,workspace.bindings);
  if(workspace.inventory&&!workspace.inventory.ids.has(t.data.warehouseId))continue;
  if(workspace.scope==='personal'?roles.some(id=>workspace.roles.some(p=>p.id===id)):!roles.includes(workspace.roleId))continue;
 }if(!dutyVisible(u,t.data))continue;if(t.data.materialWorkflow||t.data.purchaseServiceWorkflow||t.data.purchaseInvoiceWorkflow||t.data.assetWorkflow||t.data.assetWorkflowV2||t.data.qmsWorkflow||t.data.foreignPurchaseWorkflow||t.data.staffMissionWorkflow||t.data.personnelWorkflow||t.data.salesLeadWorkflow||t.data.treasuryWorkflow||t.data.guaranteeWorkflow||t.data.replenishmentWorkflow||t.data.buildIntakeWorkflow||t.data.projectDailyWorkflow){try{const verified=await taskAccess(t.id,u);if(verified.data.personnelLeaveReview===true)t.data.personnelLeaveReview=true;if(verified.data.personnelFieldWork===true)t.data.personnelFieldWork=true;}catch{continue;}}if(t.data.transportWorkflow){try{const {transportAccess}=await import('@/lib/transport');await transportAccess(u,t.data.transportMissionId);}catch{continue;}}allowedTasks.push(t);}
 if(processView){
  const roles=u.permissions.flowRoles||[], profile=u.profileReview?.id;
  const central=profile?profile==='central-store':u.isAdmin||roles.includes('inventory')||!!u.permissions.warehouseResponsibilities?.some(w=>w.role==='inventory');
  const line=profile?profile==='line-store':roles.includes('production');
  const quality=profile?profile==='quality':u.isAdmin||roles.includes('qc')||!!u.permissions.warehouseResponsibilities?.some(w=>w.role==='qc');
  const processes=[...(central?['issue','receipt','placement']:[]),...(line?['lineReceipt']:[]),...(quality?['quality']:[])];
  let material:ReturnType<typeof materialHistory>=[];
  if(processes.length){
   const {GET:flow}=await import('@/app/api/flow/route');
   const response=await flow();
   if(!response.ok&&response.status!==403)return response;
   if(response.ok){
    const {entities,warehouses}=await response.json() as {entities:any[];warehouses:any[]};
    const scoped=profile?entities.filter(e=>e.type==='material'||u.profileReview!.warehouseIds.includes(e.data.warehouseId)||profile==='quality'&&u.profileReview!.warehouseIds.includes(e.data.quarantineWarehouseId)||profile==='line-store'&&e.type==='request'):entities;
    material=materialHistory(scoped,warehouses,processes,central);
   }
  }
  const materialReferences=new Set(material.map(row=>row.reference));
  const rows=allowedTasks.filter(t=>!(t.data.materialWorkflow&&materialReferences.has(t.data.receiptId||t.data.sourceId))&&(t.state!=='submitted'||t.assignee===mid&&t.supervisor!==mid)).map(t=>({
   id:t.id,process:'task:'+(t.data.sourceSection||'duty'),date:t.updated||t.created,title:t.data.title,reference:t.data.sourceId||t.id,
   status:t.state==='completed'?'انجام‌شده':t.state==='cancelled'?'لغوشده':'در انتظار بررسی',
   waiting:t.state==='submitted',task:t,
  }));
  return json({rows:[...material,...rows].sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id))});
 }
 // Keep the personal counter private. Escalations for the admin are returned separately.
 const notifications=(await db.prepare("SELECT n.* FROM duty_notices n JOIN duty_runs t ON t.id=n.task_id WHERE n.recipient=? ORDER BY n.created DESC LIMIT 100").bind(mid).all()).results;
 const managementNotifications=u.isAdmin?(await db.prepare("SELECT n.* FROM duty_notices n JOIN duty_runs t ON t.id=n.task_id WHERE n.recipient='@admin' ORDER BY n.created DESC LIMIT 100").all()).results:[];
 const definitions=u.isAdmin?(await db.prepare("SELECT * FROM flow_entities WHERE type IN ('position','duty_template') ORDER BY created DESC").all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)})):[];
 const ownPositions=(await db.prepare("SELECT * FROM flow_entities WHERE type='position' AND COALESCE(json_extract(data,'$.mergedInto'),'')='' AND EXISTS(SELECT 1 FROM json_each(data,'$.members') WHERE value=?) ORDER BY created,id").bind(mid).all()).results.map((r:any)=>{const d=JSON.parse(r.data);return {id:r.id,name:d.name,unit:d.unit,active:d.active,...Object.fromEntries(positionProfileFields.map(k=>[k,d[k]||'']))};});
 const starterInstalled=u.isAdmin?!!await db.prepare('SELECT id FROM flow_entities WHERE id=?').bind('duty_catalog:'+DUTY_STARTER_VERSION).first():undefined;
 const members=u.isAdmin?(await db.prepare("SELECT id,name,unit,status FROM app_members ORDER BY name").all()).results:[];
 const scheduler:any=u.isAdmin?await db.prepare("SELECT data FROM flow_entities WHERE id='duty_scheduler'").first():null;
 const activeTaskIds=new Set(allowedTasks.filter(t=>!['completed','cancelled'].includes(t.state)).map(t=>t.id));
 const templateSync=await syncReceiptTemplates(u);if(templateSync.needsTaskSync)await syncMaterialTasks();
 // Load the role queue only when its workspace is requested. Keep personal tasks separate.
 const roleQueue=u.actingRole&&workspace?.roleId===u.actingRole.id&&!workspace.inventory&&workspace.scope!=='custodian';
 const positionQueue:Awaited<ReturnType<typeof profileWork>>=u.profileReview||roleQueue?await profileWork(u,missions):{work:[],pendingQuality:0};
 if(!u.profileReview&&!u.isAdmin&&salesManager(u)&&(!workspace||workspace.roleId==='sales-manager')){
  const {pendingSalesEnrollments}=await import('@/lib/sales-representative-enrollment');
  const assigned=new Set(allowedTasks.filter(t=>t.assignee===mid&&!['submitted','completed','cancelled'].includes(t.state)).map(t=>t.template_id));
  positionQueue.work.push(...(await pendingSalesEnrollments(db,u,mid)).filter(w=>!assigned.has('sales:rep-enrollment:'+w.sourceId)));
 }
 if(!u.profileReview&&(!workspace||workspace.roleId==='logistics')&&u.permissions.transportRoles?.includes('manager')){
  const queue=await (await import('@/lib/office-supply')).officeLogisticsWork(u);
  positionQueue.work.push(...queue.work);
  if(queue.more)positionQueue.workHasMore=true;
 }
 if(!u.profileReview&&!u.isAdmin&&(!workspace||workspace.roleId==='central-store')&&u.permissions.flowRoles?.includes('inventory')){
  const queue=await (await import('@/lib/office-supply')).centralSupplyWork(u,request??new Request("https://internal.invalid/api/tasks"));
  positionQueue.work.push(...queue.work);
  if(queue.more)positionQueue.workHasMore=true;
 }
 if(workspace?.inventory){
  const represented=new Set(allowedTasks.filter(t=>!['completed','cancelled'].includes(t.state)).flatMap(t=>[t.data.sourceId,t.data.receiptId].filter(Boolean)));
  const warehouseWork=await warehouseRoleWork(workspace.inventory);
  if(workspace.inventory.profileId==='central-store'){
   // Bind a deduplicated duty to its authorized live work item in the response
   // only. Never rewrite a saved duty, receipt or its history.
   const bySource=new Map(warehouseWork.filter(w=>w.materialId).map(w=>[w.sourceId,w]));
   for(const task of allowedTasks){
    if(!task.data.materialWorkflow)continue;
    const work=bySource.get(task.data.receiptId||task.data.sourceId);
    if(work&&work.warehouseId===task.data.warehouseId){
     task.centralWork={materialId:work.materialId,section:work.section,target:work.target};
    }
   }
  }
  positionQueue.work.push(...warehouseWork.filter(w=>!represented.has(w.sourceId)));
 }
 if(workspace?.scope==='custodian'){
  const current=await custodianProfileWork(u);
  const represented=new Set(allowedTasks.filter(t=>!['completed','cancelled'].includes(t.state)).map(t=>t.data.assetDeclaration?'asset-declaration:'+t.data.sourceId:t.data.assetWorkflowV2?'asset-work:'+t.data.sourceId+':'+t.data.stage:t.id));
  positionQueue.work.push(...current.work.filter(w=>!represented.has(w.id)));
  positionQueue.workHasMore=current.workHasMore;
 }
 if(!workspace||workspace.roleId==='central-store'||workspace.scope==='personal'&&!workspace.roles.some(p=>p.id==='central-store'))positionQueue.work.push(...await handoffShortageWork(u,workspace?.inventory?.ids));
 if(!u.permissions.hospitalCenterId&&(!workspace||workspace.scope==='personal'||workspace.roles.some(role=>role.id===workspace.scope))){
  try{
   const {requireInboxAccess,inboxActionableWork}=await import('@/lib/inbox');
   const inbox=await inboxActionableWork(await requireInboxAccess(request));
   positionQueue.work.push(...inbox.work);
   if(inbox.limited)positionQueue.workHasMore=true;
  }catch(error){if(!(error instanceof AccessError&&error.status===403))console.error('Cartable inbox',error instanceof Error?error.name:'unavailable');}
 }
 if(roleQueue){
  const seen=new Set<string>();
  positionQueue.work=positionQueue.work.filter(row=>{if(seen.has(row.id))return false;seen.add(row.id);return true});
 }
 return json({workspaceTitle:workspace?.title,profileReview:u.profileReview||null,positionWork:positionQueue.work,positionWorkHasMore:!!positionQueue.workHasMore,pendingQuality:positionQueue.pendingQuality,accountId:u.userId,memberId:mid,isAdmin:u.isAdmin,receiptNotesAvailable:!u.permissions.salesAgentId&&!u.permissions.serviceAgentId&&!u.permissions.hospitalCenterId,canPurchaseServices,tasks:allowedTasks.map(t=>{const g=guidanceOutline(t);return {...t,guidance:{kind:g.kind,steps:g.steps,evidence:g.evidence}};}),limited:!workspace&&tasks.length===300,notifications:notifications.filter((n:any)=>activeTaskIds.has(n.task_id)),managementNotifications:managementNotifications.filter((n:any)=>activeTaskIds.has(n.task_id)),definitions:definitions.filter((p:any)=>!p.data.mergedInto),ownPositions:u.profileReview?[]:ownPositions,starterInstalled,members,scheduler:scheduler?JSON.parse(scheduler.data):null});
 }catch(e){return accessResponse(e)||Response.json({error:'کارتابل در دسترس نیست؛ نصب مهاجرت 0013 را بررسی کنید.'},{status:503})}}
async function post(request:Request){try{checkOrigin(request);const u=await requireAccess(),db=storage(),b=JSON.parse(new TextDecoder().decode(await boundedBody(request,80000))),mode=required(b.mode),id=required(b.id),now=new Date().toISOString();if(!/^[a-f0-9-]{36}$/i.test(id))fail('شناسه عملیات معتبر نیست.');const signature=JSON.stringify(b),oldOp:any=await db.prepare('SELECT payload,actor FROM inventory_operations WHERE id=?').bind(id).first();if(oldOp){if(oldOp.actor!==u.userId||oldOp.payload!==signature)fail('شناسه عملیات تکراری است.',409);return json({saved:true,repeated:true});}
 if(mode==='install_starter')return json(await installDutyStarter(u,id,signature));
 const statements:D1PreparedStatement[]=[],checks:D1PreparedStatement[]=[];
 const guard=(q:string,...a:any[])=>checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+q+' THEN 1 ELSE 0 END WHERE id=?').bind(...a,id));
 let target=id;
 if(['position','template'].includes(mode)){
 if(!u.isAdmin)fail('تعریف سمت و وظیفه فقط توسط مدیر مجاز است.',403);target=b.definitionId?required(b.definitionId):id;const type=mode==='position'?'position':'duty_template',old:any=await db.prepare('SELECT * FROM flow_entities WHERE id=? AND type=?').bind(target,type).first();if(b.definitionId&&!old)fail('تعریف پیدا نشد.',404);if(old){if(b.revision!==old.revision)fail('تعریف تغییر کرده است؛ تازه‌سازی کنید.',409);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',old.id,old.revision);}let data:any;
 if(mode==='position'){
 if(!Array.isArray(b.members)||b.members.length>20||new Set(b.members).size!==b.members.length)fail('حداکثر ۲۰ مسئول غیرتکراری انتخاب کنید.');const supervisor=text(b.supervisor||'',200);for(const mid of [...b.members,...(supervisor?[supervisor]:[])]){if(!await db.prepare("SELECT id FROM app_members WHERE id=? AND status='active'").bind(mid).first())fail('کاربر فعال انتخاب کنید.');}if(supervisor&&b.members.includes(supervisor))fail('بررسی‌کننده باید با مسئول انجام کار متفاوت باشد.');const previous=old?JSON.parse(old.data):{};data={...previous,name:required(b.name),unit:required(b.unit),members:b.members,supervisor,active:b.active===true,...Object.fromEntries(positionProfileFields.map(key=>[key,b[key]===undefined?previous[key]||'':text(b[key],8000)]))};
 }else{
 const positionId=required(b.positionId);if(!await db.prepare("SELECT id FROM flow_entities WHERE id=? AND type='position'").bind(positionId).first())fail('سمت را انتخاب کنید.');if(!['once','daily','weekly','monthly'].includes(b.cadence)||!['text','file'].includes(b.evidence))fail('دوره یا مدرک لازم معتبر نیست.');const previous=old?JSON.parse(old.data):null,activating=b.active===true&&!previous?.active;const startDate=required(b.startDate),time=required(b.time);if(!validDay(startDate)||((!old||activating)&&startDate<dayAt())||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))fail('تاریخ شروع از امروز و ساعت معتبر تهران انتخاب کنید.');if(!Array.isArray(b.weekdays)||!b.weekdays.length||b.weekdays.some((x:any)=>!Number.isInteger(x)||x<0||x>6))fail('روزهای کاری معتبر انتخاب کنید.');for(const [key,min,max] of [['weekday',0,6],['monthDay',1,31],['remindHours',4,168],['escalateHours',1,720]] as [string,number,number][]){if(!Number.isInteger(b[key])||b[key]<min||b[key]>max)fail('مقادیر زمان‌بندی معتبر نیست.');}const sourceSection=text(b.sourceSection||'',60);if(!['','guarantees','transport','after-sales','finance-control','fulfillment','flow','inventory','product','sourcing'].includes(sourceSection))fail('بخش مرتبط معتبر نیست.');data={...(previous||{}),positionId,title:required(b.title),instructions:required(b.instructions,12000),cadence:b.cadence,evidence:b.evidence,startDate,time,weekdays:b.weekdays,weekday:b.weekday,monthDay:b.monthDay,remindHours:b.remindHours,escalateHours:b.escalateHours,sourceSection,active:b.active===true,lastDay:activating?undefined:previous?.lastDay};
 }
 statements.push(old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(data),now,target,old.revision):db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(target,type,JSON.stringify(data),now,now));
 }else if(mode==='read_notice'){
 target=required(b.noticeId);const mid=await memberId(u);const n:any=await db.prepare('SELECT * FROM duty_notices WHERE id=?').bind(target).first();if(!n||n.recipient!==mid&&!(u.isAdmin&&n.recipient==='@admin'))fail('اعلان پیدا نشد.',404);statements.push(db.prepare('UPDATE duty_notices SET read_at=? WHERE id=?').bind(now,target));
 }else{
 target=required(b.taskId);const t=await taskAccess(target,u),mid=await memberId(u);if(t.data.qmsWorkflow)fail('اطلاعات کیفیت فقط در پرونده اصلی ثبت می‌شود.',403);if(b.revision!==t.revision)fail('وظیفه تغییر کرده است؛ تازه‌سازی کنید.',409);guard('EXISTS(SELECT 1 FROM duty_runs WHERE id=? AND revision=?)',t.id,t.revision);if(!allowsTaskAction(t,mode))fail('این کار پس از ثبت مرحله در پروندهٔ اصلی تکمیل می‌شود.');let state=t.state,due=t.due,data={...t.data};const note=required(b.note,12000);if(['completed','cancelled'].includes(state))fail('وظیفه بسته شده است.');
 if(['answer','submit','blocked','request_extension'].includes(mode)){
 if(!u.isAdmin&&mid!==t.assignee)fail('فقط مسئول وظیفه می‌تواند پاسخ بدهد.',403);if(state==='submitted')fail('پاسخ در حال بررسی است.');
 if(mode==='answer')data.answer=note;
 if(mode==='blocked'){state='blocked';data.blockedReason=note;}
 if(mode==='request_extension'){data.extensionRequested=note;statements.push(notice(t.id,t.supervisor||'@admin','extension:'+String(t.revision+1),'درخواست تمدید «'+data.title+'»',now));}
 if(mode==='submit'){
 if(data.evidence==='file'&&!await db.prepare('SELECT id FROM duty_files WHERE task_id=? AND created>? LIMIT 1').bind(t.id,data.evidenceAfter||'').first())fail('ابتدا فایل مدرک را بارگذاری کنید.');data.answer=note;state='submitted';statements.push(notice(t.id,t.supervisor||'@admin','review:'+String(t.revision+1),'پاسخ «'+data.title+'» آماده بررسی است.',now));}
 }else if(['approve','return','extend','cancel','reassign'].includes(mode)){
 if(!u.isAdmin&&mid!==t.supervisor)fail('مجوز بررسی این وظیفه را ندارید.',403);
 if(mode==='approve'){if(state!=='submitted')fail('ابتدا مسئول باید پاسخ را برای بررسی ارسال کند.');if(!u.isAdmin&&mid===t.assignee)fail('تأیید پاسخ خود مجاز نیست.',403);state='completed';}
 if(mode==='return'){if(state!=='submitted')fail('وظیفه در انتظار بررسی نیست.');state='open';}
 if(mode==='cancel')state='cancelled';
 if(mode==='extend'){const d=text(b.newDue,40);if(!validDay(d.slice(0,10))||!/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:00\+03:30$/.test(d)||!Number.isFinite(Date.parse(d))||Date.parse(d)<=Date.now())fail('مهلت جدید معتبر و در آینده وارد کنید.');due=new Date(d).toISOString();data.extensionRequested='';}
 if(mode==='reassign'){if(!u.isAdmin)fail('انتقال مسئولیت فقط برای مدیر مجاز است.',403);const newAssignee=required(b.assignee);if(newAssignee===t.supervisor||!await db.prepare("SELECT id FROM app_members WHERE id=? AND status='active'").bind(newAssignee).first())fail('مسئول فعال و متفاوت با بررسی‌کننده انتخاب کنید.');statements.push(db.prepare('UPDATE duty_runs SET assignee=? WHERE id=?').bind(newAssignee,t.id));state='open';data.answer='';data.previousAssignee=t.assignee;data.evidenceAfter=now;}
 statements.push(notice(t.id,mode==='reassign'?b.assignee:t.assignee,'decision:'+String(t.revision+1),'نتیجه پیگیری «'+data.title+'»: '+note,now));
 }else fail('عملیات ناشناخته است.');
 data.history=[...(data.history||[]),{mode,note,actor:u.userId,name:u.name,at:now,...(mode==='extend'?{oldDue:t.due,newDue:due}:{}),...(mode==='reassign'?{from:t.assignee,to:b.assignee}:{})}];
 statements.push(db.prepare('UPDATE duty_runs SET state=?,due=?,data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(state,due,JSON.stringify(data),now,t.id,t.revision));
 }
 await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(id,'duty_'+mode,signature,u.userId,now),...checks,...statements,db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,target,'duty_'+mode,signature,now)]);return json({saved:true});
 }catch(e){return accessResponse(e)||Response.json({error:'ثبت انجام نشد؛ احتمال تغییر هم‌زمان وجود دارد. تازه‌سازی کنید.'},{status:409})}}

const getWithSample=withRepresentativeSample(get);
export async function GET(request?:Request){try{
 const u=await session();
 if(u.profileReview?.id==='home-service-representative'&&!u.profileReview.buyerId)return json({profileReview:u.profileReview,positionWork:[],pendingQuality:0,accountId:u.userId,memberId:null,isAdmin:false,receiptNotesAvailable:false,canPurchaseServices:false,tasks:[],limited:false,notifications:[],managementNotifications:[],definitions:[],ownPositions:[],starterInstalled:true,members:[],scheduler:null,requiresServiceScope:true});
 if(serviceRolePreview(u)){
  // Mission lookup verifies the signed-in administrator before entering the narrowed preview scope.
  const missions=await staffMissionProfileWork(u);
  return runServiceRolePreview(u,()=>get(request,missions));
 }
 return getWithSample(request);
}catch(e){return accessResponse(e)||Response.json({error:'دریافت کارتابل انجام نشد.'},{status:500});}}
export const POST=withRepresentativeSample(post);
