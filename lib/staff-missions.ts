import {normalizeMissionPayTimes} from './staff-mission-pay';
import {storage} from './storage';
import {AccessError,requireProfileAdmin} from './authorization';
import {storedAccessPermissions,type Session} from './permissions';
import {salesManager,salesStaff} from './sales-access';
import {domainWriteAccess,role as serviceRole} from './service-access';
import {trainingContext} from './training-context';
import {sday} from './sales';

// Operational travel evidence only. No allowance, attendance credit or payroll posting.
export const missionModes=['request','plan','submit','approve','return','start','report','finish','review_finish','complete_return','start_work','end_work','return_start','locate','discrepancy'] as const;
export const missionStates:Record<string,string>={draft:'تکمیل برنامه اعزام',review:'بررسی مدیر',approved:'آماده شروع سفر',travelling:'سفر در حال انجام',return_review:'بررسی پایان سفر و بازگشت',return_completion:'تکمیل توضیحات بازگشت',completed:'پایان سفر تأیید شد'};
export const missionOutcomeStates:Record<string,string>={done:'انجام شد',followup:'نیازمند پیگیری',not_done:'انجام نشد'};
export const missionFail=(s:string,status=400):never=>{throw new AccessError(s,status)};
const str=(v:any,max=4000)=>{if(typeof v!=='string'||v.length>max)missionFail('متن معتبر نیست.');return v.trim()};
const required=(v:any,max=200)=>{const s=str(v,max);if(!s)missionFail('فیلد الزامی خالی است.');return s};
export const missionUuid=(v:any)=>{const s=required(v,36);if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s))missionFail('شناسه عملیات معتبر نیست.');return s};
const decode=(r:any)=>r?{...r,data:JSON.parse(r.data)}:null;
export async function missionRow(id:string,type='staff_mission'){const r=decode(await storage().prepare('SELECT * FROM flow_entities WHERE id=? AND type=?').bind(id,type).first());if(r&&type==='hospital_job'){const center=await missionRow(r.data.centerId,'hospital_center'),asset=await missionRow(r.data.assetId,'hospital_asset');r.missionRelated=[center,asset].filter(Boolean);r.missionContext={customer:center?.data.name||'',contactName:center?.data.contactName||'',phone:r.data.contact||center?.data.phone||'',city:center?.data.city||'',address:center?.data.address||'',serial:asset?.data.serial||'',model:asset?.data.model||asset?.data.name||'',purpose:r.data.description||r.data.notes||r.data.problem||r.data.complaint||r.data.kind||'',relatedReferences:r.missionRelated.map((x:any)=>({id:x.id,revision:x.revision}))};}return r;}
export function internalMissionMember(m:any){if(m?.status!=='active')return false;const p=storedAccessPermissions(m.permissions);return !p.salesAgentId&&!p.serviceAgentId&&!p.hospitalCenterId&&!p.salesRoles?.includes('agent')&&!p.serviceRoles?.includes('agent');}
export async function missionActor(user:Session){
 if(trainingContext.getStore())missionFail('مأموریت کارکنان در محیط آموزشی جدا اجرا نمی‌شود.',403);
 if(user.profileReview)await requireProfileAdmin();
 const db=storage(),local=user.userId.startsWith('local:')?user.userId.slice(6):user.userId;
 const member:any=await db.prepare("SELECT id,name,status,subject,permissions FROM app_members WHERE subject=? OR id=? ORDER BY CASE WHEN subject=? THEN 0 ELSE 1 END LIMIT 1").bind(user.userId,local,user.userId).first();
 if(!user.isAdmin&&!user.profileReview&&!internalMissionMember(member))missionFail('این بخش فقط برای کارکنان فعال شرکت است.',403);
 // Profile review is constrained by its selected grants; actual actor remains the administrator.
 const p=user.profileReview?user.permissions:member?storedAccessPermissions(member.permissions):user.permissions;
 if(p.salesAgentId||p.serviceAgentId||p.hospitalCenterId)missionFail('دسترسی مأموریت کارکنان ندارید.',403);
 const u={...user,permissions:p},admin=user.isAdmin&&!user.profileReview;
 return {id:member?.id||'',member,u:{...u,isAdmin:admin},admin};
}
export type MissionActor=Awaited<ReturnType<typeof missionActor>>;
const servicePlan=(a:MissionActor,domain:string)=>domainWriteAccess(a.u,domain)&&['support','coordinator','manager'].some(r=>serviceRole(a.u,r));
export function missionRights(a:MissionActor,r:any,currentSource?:any){const d=r.data;
 const own=!!a.id&&d.memberIds?.includes(a.id);
 const plan=a.admin||(d.kind==='sales'?salesManager(a.u)||salesStaff(a.u)&&currentSource?.data.ownerId===a.id:servicePlan(a,d.domain));
 const approve=a.admin||(d.kind==='sales'?salesManager(a.u):domainWriteAccess(a.u,d.domain)&&serviceRole(a.u,'manager'));
 return {own,plan,approve,read:own||plan||approve};
}
export async function missionAccess(user:Session,id:string){const a=await missionActor(user),r=await missionRow(id);if(!r)missionFail('مأموریت در دسترس نیست.',404);const source=await missionRow(r.data.source.id,r.data.source.type),rights=missionRights(a,r,source);if(!rights.read)missionFail('مأموریت در دسترس نیست.',404);return {a,r,source,rights};}
export function missionSourceSnapshot(r:any){const d=r.data;
 if(r.type==='hospital_job')return {type:r.type,id:r.id,revision:r.revision,...r.missionContext,sourceState:d.state};
 if(r.type==='sales_lead')return {type:r.type,id:r.id,revision:r.revision,customer:d.company||d.contactName||d.title,contactName:d.contactName,phone:d.phone,city:d.city,address:'',serial:'',model:'',purpose:d.interest,sourceState:d.stage};
 return {type:r.type,id:r.id,revision:r.revision,customer:d.customer,contactName:'',phone:d.phone,city:[d.province,d.city].filter(Boolean).join(' · '),address:d.address||'',serial:d.serial,model:d.model,purpose:d.complaint,sourceState:d.state};
}
export async function missionSourceAccess(a:MissionActor,type:string,id:string){if(!['sales_lead','as_case','hospital_job'].includes(type))missionFail('پرونده مبدأ معتبر نیست.');const r=await missionRow(id,type);if(!r)missionFail('پرونده مبدأ در دسترس نیست.',404);
 if(type==='sales_lead'){if(!a.admin&&!(salesManager(a.u)||salesStaff(a.u)&&r.data.ownerId===a.id))missionFail('پرونده مبدأ در دسترس نیست.',404);}
 else if(!a.admin&&!servicePlan(a,type==='hospital_job'?'hospital':r.data.domain))missionFail('پرونده مبدأ در دسترس نیست.',404);
 if(type==='hospital_job'&&(r.missionRelated.length!==2||!r.missionRelated[0].data.active||r.missionRelated[1].data.centerId!==r.data.centerId))missionFail('مرکز فعال و دستگاه مرتبط برای اعزام لازم است.');
 return r;
}
const memberCheck=(db:D1Database,op:string,m:any)=>db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM app_members WHERE id=? AND status=? AND subject IS ? AND permissions=? AND name=?) THEN guard ELSE 0 END WHERE id=?").bind(m.id,m.status,m.subject,m.permissions,m.name,op);
const revisionCheck=(db:D1Database,op:string,r:any)=>db.prepare('UPDATE inventory_operations SET guard=CASE WHEN COALESCE((SELECT revision FROM flow_entities WHERE id=?),0)=? AND '+(r.missionRelated||[]).map(()=> 'EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)').concat(['1']).join(' AND ')+' THEN guard ELSE 0 END WHERE id=?').bind(r.id,r.revision,...(r.missionRelated||[]).flatMap((x:any)=>[x.id,x.revision]),op);
const sourceOperable=(s:any)=>!!s&&!['closed','cancelled','resolved','lost','converted','returned','declined','completed','confirmed'].includes(s.data.state||s.data.stage)&&(s.type!=='hospital_job'||s.missionRelated.length===2&&s.missionRelated[0].data.active&&s.missionRelated[1].data.centerId===s.data.centerId);
const sourceFresh=(source:any,snapshot:any)=>sourceOperable(source)&&source.revision===snapshot.revision&&JSON.stringify(source.missionContext?.relatedReferences||[])===JSON.stringify(snapshot.relatedReferences||[]);
export async function missionCommit(user:Session,a:MissionActor,op:string,payload:string,checks:D1PreparedStatement[],writes:D1PreparedStatement[],target:string,mode:string,summary:any){const db=storage(),now=new Date().toISOString();await db.batch([
 db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(op,'staff_mission_'+mode,payload,user.userId,now),
 ...(a.member?[memberCheck(db,op,a.member)]:[]),...checks,...writes,
 db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),user.userId,target,'staff_mission_'+mode,JSON.stringify(summary),now)
 ]);}
const insert=(id:string,type:string,data:any)=>{const now=new Date().toISOString();return storage().prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(id,type,JSON.stringify(data),now,now)};
const update=(r:any,data:any)=>storage().prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=?').bind(JSON.stringify(data),new Date().toISOString(),r.id);
function missionScope(a:MissionActor){if(a.admin)return {sql:'1',args:[] as any[]};const sales=salesManager(a.u),staff=salesStaff(a.u),domains=['home','hospital'].filter(d=>servicePlan(a,d));return {sql:`(EXISTS(SELECT 1 FROM json_each(m.data,'$.memberIds') WHERE value=?) OR (json_extract(m.data,'$.kind')='sales' AND (${sales?'1':staff?"EXISTS(SELECT 1 FROM flow_entities s WHERE s.id=json_extract(m.data,'$.source.id') AND s.type='sales_lead' AND json_extract(s.data,'$.ownerId')=?)":'0'})) OR (json_extract(m.data,'$.kind')='service' AND json_extract(m.data,'$.domain') IN (${domains.map(()=>'?').join(',')||"''"})))`,args:[a.id,...(!sales&&staff?[a.id]:[]),...domains]};}
function missionActionableScope(a:MissionActor){
 if(a.admin)return {sql:"json_extract(m.data,'$.state') IN ('draft','review','approved','travelling','return_review','return_completion')",args:[] as any[]};
 const sales=salesManager(a.u),staff=salesStaff(a.u),domains=['home','hospital'].filter(d=>servicePlan(a,d)),managers=['home','hospital'].filter(d=>domainWriteAccess(a.u,d)&&serviceRole(a.u,'manager'));
 return {sql:`((json_extract(m.data,'$.state')='draft' AND ((json_extract(m.data,'$.kind')='sales' AND (${sales?'1':staff?"EXISTS(SELECT 1 FROM flow_entities s WHERE s.id=json_extract(m.data,'$.source.id') AND s.type='sales_lead' AND json_extract(s.data,'$.ownerId')=?)":'0'})) OR (json_extract(m.data,'$.kind')='service' AND json_extract(m.data,'$.domain') IN (${domains.map(()=>'?').join(',')||"''"})))) OR (json_extract(m.data,'$.state') IN ('review','return_review') AND NOT EXISTS(SELECT 1 FROM json_each(m.data,'$.memberIds') WHERE value=?) AND ((json_extract(m.data,'$.kind')='sales' AND ${sales?'1':'0'}) OR (json_extract(m.data,'$.kind')='service' AND json_extract(m.data,'$.domain') IN (${managers.map(()=>'?').join(',')||"''"})))) OR (json_extract(m.data,'$.state')='return_completion' AND json_extract(m.data,'$.finishedBy')=?) OR (json_extract(m.data,'$.state') IN ('approved','travelling') AND EXISTS(SELECT 1 FROM json_each(m.data,'$.memberIds') WHERE value=?)))`,args:[...(!sales&&staff?[a.id]:[]),...domains,a.id,...managers,a.u.userId,a.id]};
}
export async function missionCandidates(a:MissionActor,q=''){if(!a.admin&&!salesStaff(a.u)&&!['home','hospital'].some(d=>servicePlan(a,d)))return [];return (await storage().prepare("SELECT id,name,status,subject,permissions FROM app_members WHERE status='active' AND name LIKE ? ESCAPE '\\' ORDER BY name,id LIMIT 200").bind('%'+q.replace(/[\\%_]/g,'\\$&')+'%').all()).results.filter(internalMissionMember).map((m:any)=>({id:m.id,name:m.name}));}
export async function missionRead(user:Session,q:URLSearchParams){const a=await missionActor(user),db=storage(),page=Number(q.get('page')||1),pageSize=Number(q.get('pageSize')||20);if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>50)missionFail('صفحه معتبر نیست.');let scope=missionScope(a),extra='',source:any;
 if(q.get('queue')&&!['all','actionable'].includes(q.get('queue')!))missionFail('صف کار معتبر نیست.');if(q.get('queue')==='actionable'){const queue=missionActionableScope(a);extra+=' AND '+queue.sql;scope.args.push(...queue.args);}
 const missionId=q.get('missionId');if(missionId){await missionAccess(user,required(missionId));extra+=' AND m.id=?';scope.args.push(missionId);}
 if(q.has('sourceId')){const r=await missionSourceAccess(a,required(q.get('sourceType')),required(q.get('sourceId')));source=missionSourceSnapshot(r);extra+=" AND json_extract(m.data,'$.source.id')=? AND json_extract(m.data,'$.source.type')=?";scope.args.push(r.id,r.type);}
 if(q.get('state')){if(!Object.hasOwn(missionStates,q.get('state')!))missionFail('وضعیت معتبر نیست.');extra+=" AND json_extract(m.data,'$.state')=?";scope.args.push(q.get('state'));}
 const raw=(await db.prepare("SELECT m.* FROM flow_entities m WHERE m.type='staff_mission' AND "+scope.sql+extra+' ORDER BY m.updated DESC,m.id LIMIT ? OFFSET ?').bind(...scope.args,pageSize+1,missionId?0:(page-1)*pageSize).all()).results as any[];
 const records=[];for(const row of raw.slice(0,pageSize)){const r=decode(row),s=await missionRow(r.data.source.id,r.data.source.type),rights=missionRights(a,r,s);if(!rights.read)continue;
 const reportPage=Number(q.get('reportPage')||1);if(!Number.isSafeInteger(reportPage)||reportPage<1||reportPage>10000)missionFail('صفحه گزارش معتبر نیست.');
 const reportRows=missionId?(await db.prepare("SELECT * FROM flow_entities WHERE type='staff_mission_report' AND json_extract(data,'$.missionId')=? ORDER BY created DESC,id LIMIT 21 OFFSET ?").bind(r.id,(reportPage-1)*20).all()).results.map(decode):[];
 const reports=reportRows.slice(0,20),latestReport=missionId?(reportPage===1?reports[0]||null:decode(await db.prepare("SELECT * FROM flow_entities WHERE type='staff_mission_report' AND json_extract(data,'$.missionId')=? ORDER BY created DESC,id LIMIT 1").bind(r.id).first())):null,eventIds=[r.data.startEventId,r.data.finishEventId,...(r.data.workEvents||[]).map((e:any)=>e.id),...reports.map((x:any)=>x.id)].filter(Boolean),fileIds=[...(r.data.finish?.fileIds||[]),...(r.data.returnCompletions||[]).flatMap((x:any)=>x.fileIds||[]),...reports.flatMap((x:any)=>x.data.fileIds||[])];
 const evidence=missionId?(await db.prepare("SELECT * FROM flow_entities WHERE json_extract(data,'$.missionId')=? AND ((type='staff_mission_point' AND json_extract(data,'$.eventId') IN (SELECT value FROM json_each(?))) OR (type='staff_mission_file' AND id IN (SELECT value FROM json_each(?)))) ORDER BY created,id LIMIT 1500").bind(r.id,JSON.stringify(eventIds),JSON.stringify(fileIds)).all()).results.map(decode):[];
 const children=[...reports,...evidence];
 records.push({...r,latestReport,reportPage,reportHasMore:reportRows.length>20,canPlan:rights.plan&&r.data.state==='draft',canApprove:rights.approve&&r.data.state==='review'&&(!rights.own||a.admin),canStart:(rights.own||a.admin)&&r.data.state==='approved',canReport:(rights.own||a.admin)&&r.data.state==='travelling',canWork:rights.own&&r.data.state==='travelling',canFinish:(rights.own||a.admin)&&r.data.state==='travelling',returnReview:rights.approve&&r.data.state==='return_review'&&(!rights.own||a.admin),canCompleteReturn:(a.admin||rights.own&&r.data.finishedBy===user.userId)&&r.data.state==='return_completion',canLocateReturn:(a.admin||rights.own)&&r.data.finishedBy===user.userId&&['return_review','return_completion'].includes(r.data.state),sourceChanged:!sourceFresh(s,r.data.source),reports:children.filter(x=>x.type==='staff_mission_report'),points:children.filter(x=>x.type==='staff_mission_point'),files:children.filter(x=>x.type==='staff_mission_file').map(x=>({...x,data:{filename:x.data.filename,reportId:x.data.reportId,byteSize:x.data.byteSize}}))});}
 return {accountId:user.userId,me:a.id,canPlanSales:salesStaff(a.u),canPlanService:['home','hospital'].some(d=>servicePlan(a,d)),records,members:await missionCandidates(a,str(q.get('memberSearch')||'',100)),source,page,hasMore:raw.length>pageSize};
}
export async function applyStaffMission(user:Session,b:any){const a=await missionActor(user),db=storage(),op=missionUuid(b.id);if(b.confirmed!==true||!missionModes.includes(b.mode))missionFail('تأیید و عملیات معتبر لازم است.');const signature=JSON.stringify(b),prior:any=await db.prepare('SELECT actor,payload FROM inventory_operations WHERE id=?').bind(op).first();if(prior){if(prior.actor!==user.userId||prior.payload!==signature)missionFail('شناسه عملیات قبلاً استفاده شده است.',409);return {id:b.missionId||op,...(b.mode==='report'?{reportId:op}:{}),...(b.mode==='finish'?{finishEventId:op}:{}),...(['start_work','end_work','return_start'].includes(b.mode)?{workEventId:op}:{}),repeated:true};}
 const now=new Date().toISOString(),checks:D1PreparedStatement[]=[],writes:D1PreparedStatement[]=[];
 if(b.mode==='request'){const source=await missionSourceAccess(a,required(b.sourceType),required(b.sourceId));if(b.sourceRevision!==source.revision)missionFail('پرونده مبدأ تغییر کرده؛ تازه‌سازی کنید.',409);if(!sourceOperable(source))missionFail('پرونده بسته برای اعزام تازه معتبر نیست.');
 const active:any=await db.prepare("SELECT id FROM flow_entities WHERE type='staff_mission' AND json_extract(data,'$.source.id')=? AND json_extract(data,'$.source.type')=? AND json_extract(data,'$.state') IN ('draft','review','approved','travelling','return_review','return_completion') LIMIT 1").bind(source.id,source.type).first();if(active)missionFail('برای این پرونده مأموریت بازی وجود دارد؛ همان را ادامه دهید.',409);
 checks.push(revisionCheck(db,op,source),db.prepare("UPDATE inventory_operations SET guard=CASE WHEN NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='staff_mission' AND json_extract(data,'$.source.id')=? AND json_extract(data,'$.source.type')=? AND json_extract(data,'$.state') IN ('draft','review','approved','travelling','return_review','return_completion')) THEN guard ELSE 0 END WHERE id=?").bind(source.id,source.type,op));
 const requests=source.data.missionRequests||[];if(requests.length>=100)missionFail('تعداد اعزام‌های این پرونده به سقف رسیده است.');const src={...source.data,missionRequests:[...requests,{id:op,at:now,by:user.userId}]};writes.push(update(source,src));
 const snapshot=missionSourceSnapshot({...source,revision:source.revision+1});const d={kind:source.type==='sales_lead'?'sales':'service',domain:source.type==='hospital_job'?'hospital':source.data.domain||'',source:snapshot,state:'draft',plannerId:a.id,memberIds:[],goal:snapshot.purpose||'',expectedResult:'',objectives:[],createdBy:user.userId,createdAt:now,history:[{mode:'request',at:now,actor:user.userId,name:user.name}]};writes.push(insert(op,'staff_mission',d));await missionCommit(user,a,op,signature,checks,writes,op,b.mode,{sourceId:source.id,state:'draft'});return {id:op};}
 const {r,source,rights}=await missionAccess(user,required(b.missionId)),d=structuredClone(r.data);if(b.mode!=='locate'&&(!Number.isSafeInteger(b.revision)||b.revision!==r.revision))missionFail('مأموریت تغییر کرده؛ تازه‌سازی کنید.',409);checks.push(revisionCheck(db,op,r));
 if(['plan','submit'].includes(b.mode)&&(!rights.plan||d.state!=='draft'))missionFail('تکمیل برنامه در این مرحله مجاز نیست.',403);
 if(['plan','approve'].includes(b.mode)&&typeof b.vehicleNeeded==='boolean'){
  const stamp=(v:unknown)=>{if(!v)return '';if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'+03:30')))return missionFail('تاریخ پیشنهادی خودرو معتبر نیست.');return v};
  const previousVehicleTiming=JSON.stringify([d.vehicleNeeded,d.vehicleFrom,d.vehicleTo]);
  d.vehicleNeeded=b.vehicleNeeded;d.vehicleFrom=b.vehicleNeeded?stamp(b.vehicleFrom):'';d.vehicleTo=b.vehicleNeeded?stamp(b.vehicleTo):'';
  if(d.vehicleTo&&d.vehicleFrom&&d.vehicleTo<=d.vehicleFrom)missionFail('بازگشت تقریبی باید پس از شروع باشد.');
  if(previousVehicleTiming!==JSON.stringify([d.vehicleNeeded,d.vehicleFrom,d.vehicleTo]))d.vehicleScheduledBy=user.name;
 }
 if(b.mode==='plan'){
 const ids=b.memberIds;if(!Array.isArray(ids)||!ids.length||ids.length>20||new Set(ids).size!==ids.length)missionFail('افراد اعزام‌شونده را مشخص کنید.');for(const id of ids){const m:any=await db.prepare('SELECT id,name,status,subject,permissions FROM app_members WHERE id=?').bind(required(id)).first();if(!internalMissionMember(m))missionFail('کارمند فعال شرکت انتخاب کنید.');checks.push(memberCheck(db,op,m));}
 d.memberIds=ids;d.memberNames=[];for(const id of ids){const m:any=await db.prepare('SELECT name FROM app_members WHERE id=?').bind(id).first();d.memberNames.push(m.name)}
 d.startDay=sday(b.startDay);d.plannedTime=str(b.plannedTime||'',5);if(d.plannedTime&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.plannedTime))missionFail('ساعت معتبر نیست.');d.returnDay=b.returnDay?sday(b.returnDay):'';if(d.returnDay&&d.returnDay<d.startDay)missionFail('بازگشت قبل از حرکت نباشد.');
 for(const key of ['origin','returnPoint','destination','goal','expectedResult'])d[key]=required(b[key],2000);
 d.boundaries=str(b.boundaries||'',2000);d.notes=str(b.notes||'',4000);
 if(!Array.isArray(b.objectives)||!b.objectives.length||b.objectives.length>20)missionFail('حداقل یک کار مورد انتظار تعریف کنید.');d.objectives=b.objectives.map((o:any)=>({id:missionUuid(o.id),title:required(o.title,1000)}));if(new Set(d.objectives.map((o:any)=>o.id)).size!==d.objectives.length)missionFail('کار تکراری معتبر نیست.');
 if(!sourceOperable(source))missionFail('پرونده مبدأ یا مرکز/دستگاه برای اعزام فعال نیست.');checks.push(revisionCheck(db,op,source));d.source=missionSourceSnapshot(source);d.plannerId=a.id;
 }else if(b.mode==='submit'){if(!d.memberIds.length||!d.objectives.length||!d.expectedResult||!d.destination||!d.startDay)missionFail('ابتدا برنامه مأموریت را تکمیل کنید.');if(!sourceFresh(source,d.source))missionFail('اطلاعات مبدأ تغییر کرده؛ برنامه را بررسی و ذخیره کنید.',409);checks.push(revisionCheck(db,op,source));d.state='review';}
 else if(['approve','return'].includes(b.mode)){if(!rights.approve||d.state!=='review')missionFail('مجوز تصمیم این مرحله را ندارید.',403);if(!a.admin&&d.memberIds.includes(a.id))missionFail('تأیید اعزام خود فرد مجاز نیست.',403);if(b.mode==='return'){d.returnReason=required(b.reason,2000);d.state='draft';}else{if(!sourceFresh(source,d.source))missionFail('مبدأ تغییر کرده؛ برنامه باید بازبینی شود.',409);checks.push(revisionCheck(db,op,source));for(const id of d.memberIds){const m:any=await db.prepare('SELECT id,name,status,subject,permissions FROM app_members WHERE id=?').bind(id).first();if(!internalMissionMember(m))missionFail('فرد اعزام‌شونده فعال نیست.');checks.push(memberCheck(db,op,m));}d.state='approved';d.approvedAt=now;d.approvedBy=user.userId;}}
 else if(b.mode==='discrepancy'){if(!(rights.own||a.admin)||d.state!=='approved')missionFail('اعلام مغایرت پیش از شروع سفر خود فرد مجاز است.',403);d.discrepancy={reason:required(b.reason,2000),actor:user.userId,authorName:user.name,at:now};d.state='review';delete d.approvedAt;delete d.approvedBy;}
 else if(b.mode==='start'){if(!(rights.own||a.admin)||d.state!=='approved')missionFail('شروع سفر فقط برای فرد اعزام‌شونده و مأموریت تأییدشده مجاز است.',403);d.state='travelling';d.startedAt=now;d.startedBy=user.userId;d.startedByName=user.name;d.startEventId=op;}
 else if(['start_work','end_work','return_start'].includes(b.mode)){
 if(!rights.own||d.state!=='travelling')missionFail('ثبت کار مقصد فقط برای فرد اعزام‌شده در سفر جاری مجاز است.',403);
 const events=d.workEvents||[];if(events.length>=200)missionFail('سقف رویدادهای کار مقصد پر شده است.');
 const open=(mid:string)=>{const own=events.filter((e:any)=>e.memberId===mid&&['start_work','end_work'].includes(e.kind));return own.at(-1)?.kind==='start_work';};
 if(d.returnStartedAt)missionFail('مسیر برگشت شروع شده است؛ کار مقصد قابل ثبت نیست.',409);
 if(b.mode==='start_work'&&open(a.id)||b.mode==='end_work'&&!open(a.id))missionFail('ابتدا وضعیت شروع یا پایان کار قبلی را تکمیل کنید.',409);
 if(b.mode==='return_start'&&(d.memberIds||[]).some(open))missionFail('ابتدا پایان کار تمام افراد اعزام‌شده ثبت شود.',409);
 if(b.mode==='start_work'&&!d.arrivedAt)d.arrivedAt=now;
 if(b.mode==='return_start')d.returnStartedAt=now;
 d.workEvents=[...events,{id:op,kind:b.mode,memberId:a.id,at:now,actor:user.userId,name:user.name}];
 }
 else if(b.mode==='report'){if(!(rights.own||a.admin)||d.state!=='travelling')missionFail('ابتدا سفر خود را شروع کنید.',403);const objectives=d.objectives;if(!Array.isArray(b.outcomes)||b.outcomes.length!==objectives.length||new Set(b.outcomes.map((o:any)=>o.objectiveId)).size!==objectives.length)missionFail('نتیجه تمام کارهای تعیین‌شده را ثبت کنید.');const outcomes=b.outcomes.map((o:any)=>{if(!objectives.some((x:any)=>x.id===o.objectiveId)||!Object.hasOwn(missionOutcomeStates,o.state))missionFail('کار یا وضعیت معتبر نیست.');return {objectiveId:o.objectiveId,state:o.state,result:required(o.result,4000),reason:o.state==='done'?str(o.reason||'',2000):required(o.reason,2000)}});
 const nextAction=outcomes.some((o:any)=>o.state!=='done')?required(b.nextAction,2000):str(b.nextAction||'',2000),nextDue=b.nextDue?sday(b.nextDue):'';const fileIds=b.fileIds||[];if(!Array.isArray(fileIds)||fileIds.length>10||new Set(fileIds).size!==fileIds.length)missionFail('پیوست‌ها معتبر نیستند.');for(const id of fileIds){const f=await missionRow(required(id),'staff_mission_file');if(!f||f.data.missionId!==r.id||f.data.reportId!==op||f.data.actor!==user.userId||!['report'].includes(f.data.eventKind||'report'))missionFail('پیوست این گزارش در دسترس نیست.',404);checks.push(revisionCheck(db,op,f));}
 const report={missionId:r.id,memberId:a.id,author:user.userId,authorName:user.name,registeredAt:now,outcomes,nextAction,nextDue,notes:str(b.notes||'',4000),fileIds,goalSnapshot:{goal:d.goal,expectedResult:d.expectedResult,objectives:structuredClone(objectives)}};writes.push(insert(op,'staff_mission_report',report));d.lastReportAt=now;d.reportCount=(d.reportCount||0)+1;if(d.reportCount>100)missionFail('سقف گزارش‌های این مأموریت پر شده است.');
 }else if(b.mode==='finish'){
 if(!(rights.own||a.admin)||d.state!=='travelling')missionFail('پایان سفر فقط برای فرد اعزام‌شونده و سفر در حال انجام مجاز است.',403);
 if(!['planned','different'].includes(b.returnLocation))missionFail('محل بازگشت مطابق برنامه یا متفاوت را مشخص کنید.');
 const actualReturnPoint=b.returnLocation==='different'?required(b.actualReturnPoint,2000):d.returnPoint,reason=b.returnLocation==='different'?required(b.reason,2000):'';
 const fileIds=b.fileIds||[];if(!Array.isArray(fileIds)||fileIds.length>10||new Set(fileIds).size!==fileIds.length)missionFail('پیوست‌ها معتبر نیستند.');
 for(const id of fileIds){const f=await missionRow(required(id),'staff_mission_file');if(!f||f.data.missionId!==r.id||f.data.reportId!==op||f.data.actor!==user.userId||f.data.eventKind!=='finish')missionFail('پیوست این اعلام بازگشت در دسترس نیست.',404);checks.push(revisionCheck(db,op,f));}
 if(!d.startedAt||!Number.isFinite(Date.parse(d.startedAt))||Date.parse(now)<Date.parse(d.startedAt))missionFail('زمان شروع سفر معتبر نیست؛ مسئول سامانه بررسی کند.',409);
 d.state='return_review';d.finishEventId=op;d.finishedAt=now;d.finishedBy=user.userId;d.finishedByName=user.name;
 if(d.workEvents?.length){
  const work:any[]=[],open=new Map<string,any>();for(const event of d.workEvents){if(event.kind==='start_work')open.set(event.memberId,event);else if(event.kind==='end_work'){const first=open.get(event.memberId);if(!first)missionFail('شروع کار مقصد ناقص است.',409);work.push({memberId:event.memberId,start:first.at,end:event.at,notes:'شروع و پایان ثبت‌شده از دستگاه فرد'});open.delete(event.memberId);}}
  if(open.size||!d.arrivedAt||!d.returnStartedAt)missionFail('پایان کار و شروع مسیر برگشت را ثبت کنید.',409);
  d.payTimes=normalizeMissionPayTimes({arrivedAt:d.arrivedAt,returnStartedAt:d.returnStartedAt,work},d,now);
 }else if(b.payTimes!==undefined)d.payTimes=normalizeMissionPayTimes(b.payTimes,d,now);
 d.finish={returnLocation:b.returnLocation,plannedReturnPoint:d.returnPoint,actualReturnPoint,reason,notes:str(b.notes||'',4000),fileIds};
 }else if(b.mode==='review_finish'){
 if(!rights.approve||d.state!=='return_review'||rights.own&&!a.admin)missionFail('بررسی پایان سفر فقط برای مدیر مستقل همان حوزه مجاز است.',403);
 if(!['approve','request_completion'].includes(b.decision))missionFail('نتیجه بررسی را مشخص کنید.');
 const note=b.decision==='request_completion'?required(b.reviewNote,4000):str(b.reviewNote||'',4000),reviews=d.returnReviews||[];
 if(b.decision==='request_completion'&&reviews.filter((x:any)=>x.decision==='request_completion').length>=20)missionFail('سقف رفت‌وبرگشت توضیحات پر شده؛ سوابق را بررسی و تصمیم نهایی را ثبت کنید.',409);
 const review={id:op,decision:b.decision,note,at:now,actor:user.userId,authorName:user.name,finishEventId:d.finishEventId,reviewedRevision:r.revision};
 d.returnReviews=[...reviews,review];d.state=b.decision==='approve'?'completed':'return_completion';
 if(b.payTimes!==undefined){if(d.workEvents?.length)missionFail('زمان رویدادهای ثبت‌شده تغییر نمی‌کند؛ اصلاح مستند از فیش انجام شود.',409);d.payTimes=normalizeMissionPayTimes(b.payTimes,d,d.finishedAt);}
 if(b.decision==='approve'){if(d.payTimes){d.payTimes=normalizeMissionPayTimes(d.payTimes,d,d.finishedAt);d.payTimesApprovedBy=user.userId;d.payTimesApprovedAt=now;}d.returnApprovedAt=now;d.returnApprovedBy=user.userId;d.returnApprovedByName=user.name;}
 }else if(b.mode==='complete_return'){
 if(!(a.admin||rights.own&&d.finishedBy===user.userId)||d.state!=='return_completion')missionFail('تکمیل توضیحات فقط برای اعلام‌کننده بازگشت مجاز است.',403);
 const request=d.returnReviews?.at(-1);if(request?.decision!=='request_completion')missionFail('درخواست تکمیل در دسترس نیست.',409);
 const note=required(b.completionNote,4000),fileIds=b.fileIds||[];
 if(!Array.isArray(fileIds)||fileIds.length>10||new Set(fileIds).size!==fileIds.length)missionFail('پیوست‌ها معتبر نیستند.');
 for(const id of fileIds){const f=await missionRow(required(id),'staff_mission_file');if(!f||f.data.missionId!==r.id||f.data.reportId!==op||f.data.actor!==user.userId||f.data.eventKind!=='completion')missionFail('پیوست این پاسخ در دسترس نیست.',404);checks.push(revisionCheck(db,op,f));}
 if(b.payTimes!==undefined){if(d.workEvents?.length)missionFail('زمان رویدادهای ثبت‌شده تغییر نمی‌کند؛ اصلاح مستند از فیش انجام شود.',409);d.payTimes=normalizeMissionPayTimes(b.payTimes,d,d.finishedAt);}
 d.returnCompletions=[...(d.returnCompletions||[]),{id:op,requestId:request.id,note,fileIds,at:now,actor:user.userId,authorName:user.name}];d.state='return_review';
 }else if(b.mode==='locate'){if(!(rights.own||a.admin))missionFail('ثبت موقعیت این سفر مجاز نیست.',403);const eventId=missionUuid(b.eventId),isFinish=eventId===d.finishEventId;
 if(isFinish?!['return_review','return_completion'].includes(d.state):d.state!=='travelling')missionFail('ثبت موقعیت این رویداد در وضعیت فعلی مجاز نیست.',403);
 const workEvent=(d.workEvents||[]).find((e:any)=>e.id===eventId);if(workEvent&&workEvent.actor!==user.userId)missionFail('موقعیت کار فقط توسط ثبت‌کننده همان رویداد دریافت می‌شود.',403);
 let eventAt=workEvent?.at||(isFinish?d.finishedAt:d.startedAt);if(isFinish&&d.finishedBy!==user.userId)missionFail('موقعیت بازگشت را اعلام‌کننده پایان ثبت می‌کند.',403);if(!isFinish&&!workEvent&&eventId!==d.startEventId){const report=await missionRow(eventId,'staff_mission_report');if(!report||report.data.missionId!==r.id||report.data.author!==user.userId)missionFail('رویداد موقعیت در دسترس نیست.',404);eventAt=report.data.registeredAt;}else if(!isFinish&&!workEvent&&d.startedBy!==user.userId)missionFail('موقعیت شروع را اعلام‌کننده شروع ثبت می‌کند.',403);
 if(!['received','denied','timeout','unavailable'].includes(b.status))missionFail('وضعیت موقعیت معتبر نیست.');const points=(await db.prepare("SELECT id,data,revision FROM flow_entities WHERE type='staff_mission_point' AND json_extract(data,'$.missionId')=? AND json_extract(data,'$.eventId')=? ORDER BY created LIMIT 5").bind(r.id,eventId).all()).results.map(decode);if(points.some(p=>p.data.status==='received')||points.length>=4)missionFail('موقعیت ثبت شده یا سقف تلاش‌های این رویداد پر شده است.',409);
 checks.push(db.prepare("UPDATE inventory_operations SET guard=CASE WHEN (SELECT COUNT(*) FROM flow_entities WHERE type='staff_mission_point' AND json_extract(data,'$.missionId')=? AND json_extract(data,'$.eventId')=?)=? THEN guard ELSE 0 END WHERE id=?").bind(r.id,eventId,points.length,op));const point:any={missionId:r.id,eventId,eventAt,status:b.status,receivedAt:now,actor:user.userId};
 if(b.status==='received'){for(const [key,min,max] of [['latitude',-90,90],['longitude',-180,180],['accuracy',0,100000]] as const)if(typeof b[key]!=='number'||!Number.isFinite(b[key])||b[key]<min||b[key]>max)missionFail('مختصات یا دقت معتبر نیست.');const at=Date.parse(required(b.observedAt,40));if(!Number.isFinite(at)||at<Date.parse(eventAt)-(isFinish?120000:5000)||at>Date.now()+10000||Date.now()-at>120000)missionFail('زمان دریافت موقعیت معتبر یا تازه نیست.');Object.assign(point,{latitude:b.latitude,longitude:b.longitude,accuracy:b.accuracy,observedAt:new Date(at).toISOString(),delayed:at-Date.parse(eventAt)>30000,...(isFinish?{observedBeforeEvent:at<Date.parse(eventAt)}:{})});}
 writes.push(insert(op,'staff_mission_point',point));
 }else if(b.mode!=='plan')missionFail('عملیات معتبر نیست.');
 if(b.mode!=='locate'){const history=d.history||[];if(history.length>=300)missionFail('سقف تاریخچه مأموریت پر شده است.');d.history=[...history,{mode:b.mode,at:now,actor:user.userId,name:user.name,state:d.state,...(b.mode==='return'?{reason:d.returnReason}:{})}];writes.push(update(r,d));}
 await missionCommit(user,a,op,signature,checks,writes,r.id,b.mode,{state:d.state,...(b.mode==='report'?{reportId:op}:{}),...(b.mode==='finish'?{finishEventId:op,returnLocation:d.finish.returnLocation}:{}),...(b.mode==='review_finish'?{reviewId:op,decision:b.decision}:{}),...(b.mode==='complete_return'?{completionId:op}:{}),...(b.mode==='locate'?{eventId:b.eventId,status:b.status}:{})});return {id:r.id,...(['start_work','end_work','return_start'].includes(b.mode)?{workEventId:op}:{}),...(b.mode==='report'?{reportId:op}:{}),...(b.mode==='start'?{startEventId:op}:{}),...(b.mode==='finish'?{finishEventId:op}:{})};
}
