import {childStudyAlerts} from '@/lib/personnel-payroll-facts';
import {familyAt} from '@/lib/personnel-family';
import {contractAlerts} from '@/lib/personnel-employment';
import {productionEligible} from '@/lib/production-people';
import {projectPersonnelRoles,personnelPositions,ownJobResponsibilities} from '@/lib/personnel-positions';
import {personnelProfileStatus,ownPersonnelWork,ownDocumentStatus} from '@/lib/personnel-portal';
import {requireAccess,checkOrigin,accessResponse} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {leadMembers} from '@/lib/sales-leads';
import {hrActor,readHrRows,hrVisible,presentHr,applyPersonnel,internal,leaveBalance,workSummary,range,responsible,canReadLeaveReport,hrFail,managerOf} from '@/lib/personnel';
import {personnelEmploymentTypes,advanceSummary,personnelHelp,personnelKinds,personnelStates,personnelRoles} from '@/lib/personnel-contract';
import {dayAt,addDay} from '@/lib/duties';
import {syncPersonnelTasks} from '@/lib/personnel-tasks';
import {ownLeaveSummary} from '@/lib/personnel';
import {isIsoDay} from '@/lib/persian-date';
import {personnelDirectoryRows} from '@/lib/personnel-profile';
import {storage} from '@/lib/storage';
import {managerDirectory,managerSource,pendingManagerRequests,readManagerBindings} from '@/lib/personnel-manager';
import {fieldEvents} from '@/lib/personnel-field-work';
import {personnelContactProjection} from '@/lib/member-contact';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'};
export async function GET(request:Request){try{const u=await requireAccess(),members=await leadMembers(),a=await hrActor(u,members),snapshot=await readHrRows(),rows=projectPersonnelRoles(snapshot.rows,members),q=new URL(request.url).searchParams;
 const canPlanField=(row:any)=>row.type==='hr_employee'&&row.data.state==='active'&&row.data.memberId!==a.id&&
  internal(members.find(member=>member.id===row.data.memberId))&&(a.has('hr')||managerOf(rows,a.id,row.data.memberId));
 const fieldFor=q.get('fieldEventsFor');
 if(fieldFor){
  const expected=request.headers.get('x-assistant-account');if(expected&&expected!==u.userId)hrFail('حساب ورود تغییر کرده است؛ صفحه را تازه کنید.',409);
  if(!rows.some(row=>row.data.memberId===fieldFor&&canPlanField(row)))hrFail('دسترسی تعریف کار خارج شرکت لازم است.',403);
  return Response.json({events:(await fieldEvents(fieldFor)).map(({id,name,start,end})=>({id,name,start,end}))},{headers});
 }
 const managerFor=q.get('managerFor');
 if(managerFor){
  const expected=request.headers.get('x-assistant-account');if(expected&&expected!==u.userId)hrFail('حساب ورود تغییر کرده است؛ صفحه را تازه کنید.',409);
  if(!a.has('hr'))hrFail('تنظیم مدیر مستقیم در اختیار اداری است.',403);
  const employee=rows.find(row=>row.id===managerFor&&row.type==='hr_employee');
  if(!employee)hrFail('پروندهٔ پرسنلی پیدا نشد.',404);
  const {data}=employee,management=managerDirectory(rows,members,await readManagerBindings(),dayAt());
  const option=management.options(data.memberId,data.managerBasisConfirmed?data.managerBasisRole||'':'');
  return Response.json({revision:employee.revision,managerId:data.managerId||'',source:managerSource(data),roleId:option.roleId,
   suggestions:option.roles.map(role=>({id:role.id,title:role.title,...management.options(data.memberId,role.id)})),
   people:management.manualPeople(data.memberId),
   pending:pendingManagerRequests(rows,data.memberId).map(row=>({id:row.id,revision:row.revision,title:row.data.title,start:row.data.start,end:row.data.end}))
  },{headers});
 }
 const listedIds=new Set(personnelDirectoryRows(snapshot.rows,members).filter(row=>row.type==='hr_employee').map(row=>row.id));
 const inDirectory=(r:any)=>r.type!=='hr_employee'||listedIds.has(r.id);
 const dates=range(q.get('from')||addDay(dayAt(),-30),q.get('to')||dayAt(),93),visible=rows.filter(r=>hrVisible(r,a,rows)),employees=visible.filter(r=>r.type==='hr_employee'&&inDirectory(r)),summaries=employees.filter(r=>r.data.memberId===a.id||a.has('hr')||a.has('payroll')||!a.roles.length).map(r=>{try{return {memberId:r.data.memberId,...workSummary(rows,r.data.memberId,dates.start,dates.end)}}catch(e){return {memberId:r.data.memberId,error:(e as Error).message}}});
 const leaveMonth=q.get('leaveMonth')||dayAt();if(!isIsoDay(leaveMonth))hrFail('ماه تقویم مرخصی معتبر نیست.');
 const leaveSummary=ownLeaveSummary(rows,a.id,dayAt(),leaveMonth);
 const dataWarnings=snapshot.issues.length?['بخشی از داده‌های پرسنلی نامعتبر است؛ سوابق سالم نمایش داده می‌شوند، اما ثبت تغییر تا بررسی مسئول سامانه متوقف است.']:[];
 const advances=employees.filter(r=>r.data.memberId===a.id||a.has('hr')||a.has('payroll')||a.has('finance')||a.has('treasury')).map(r=>{try{return advanceSummary(rows,r.data.memberId,dayAt())}catch{return {memberId:r.data.memberId,error:'گزارش مساعده به دلیل دادهٔ مالی یا تاریخ نامعتبر قابل محاسبه نیست؛ مسئول اداری باید داده را بررسی کند.'}}});
 const records=visible.filter(r=>inDirectory(r)&&(r.type!=='hr_file'||visible.some(p=>p.id===r.data.caseId))).map(r=>({...presentHr(r,a,rows),reviewers:responsible(r,rows,members)}));
 const leaveReport=visible.filter(r=>canReadLeaveReport(r,a,rows)).map(r=>({...presentHr(r,a,rows),reviewers:responsible(r,rows,members),readOnly:!a.admin&&!a.has('hr')&&!a.has('payroll')}));
 const managementInbox={enabled:a.admin||a.has('hr')||a.has('executive_viewer')||a.has('reporter')||employees.some(e=>e.data.managerId===a.id),leaveReportReadOnly:!a.admin&&!a.has('hr')&&!a.has('payroll'),leaveReport};
 const contactProjection=await personnelContactProjection(u,employees.map(e=>e.data.memberId));
 const payrollBanks=a.has('treasury')?(await storage().prepare("SELECT id,json_extract(data,'$.title') title FROM flow_entities WHERE type='treasury_account' AND json_extract(data,'$.state')='active' AND json_extract(data,'$.currency')='IRR' AND json_extract(data,'$.kind')='bank'").all()).results:[];
 return Response.json({fieldWorkPeople:employees.filter(canPlanField).map(row=>({id:row.data.memberId,name:members.find(member=>member.id===row.data.memberId)?.name||row.data.name})),studyAlerts:childStudyAlerts(rows).filter(x=>a.has('hr')||x.memberId===a.id),payrollBanks,employmentTypes:personnelEmploymentTypes,familySummary:familyAt(rows,a.id,dayAt()),familyStates:a.has('hr')?employees.map(e=>({memberId:e.data.memberId,...familyAt(rows,e.data.memberId,dayAt())})):[],linkedMemberIds:a.has('hr')?members.map(m=>m.id):[],contractAlerts:a.has('hr')?contractAlerts(rows):[],...contactProjection,accountId:u.userId,leaveSummary,positions:await personnelPositions(a.id),jobResponsibilities:ownJobResponsibilities(members.find(m=>m.id===a.id)?.permissions),profileStatus:personnelProfileStatus(rows,a.id,members),personalWork:ownPersonnelWork(rows,a,dates.start,dates.end),documentStatus:ownDocumentStatus(rows,a.id),advances,dataWarnings,records,managementInbox,me:a.id,roles:a.roles,admin:a.admin,today:dayAt(),...dates,summaries,balances:employees.filter(r=>r.data.memberId===a.id||a.has('hr')).map(r=>({memberId:r.data.memberId,availableMinutes:leaveBalance(rows,r.data.memberId)})),members:members.filter(internal).filter(m=>a.has('hr')||m.id===a.id||employees.some(e=>e.data.memberId===m.id||e.data.managerId===m.id)||a.roles.length>0).map(m=>({id:m.id,name:m.name,productionEligible:productionEligible(m,rows)})),help:personnelHelp,kinds:personnelKinds,states:personnelStates,roleLabels:personnelRoles,device:{connected:false,message:'اتصال دستگاه پس از دریافت مستندات؛ ثبت دستی فقط با مسئول اداری.'}},{headers});}catch(e){return accessResponse(e)||Response.json({error:'دریافت پرتال پرسنلی ممکن نشد.'},{status:503,headers})}}
export async function POST(request:Request){try{checkOrigin(request);const u=await requireAccess(),b=JSON.parse(new TextDecoder().decode(await boundedBody(request,64000)));const expected=request.headers.get('x-assistant-account');if(expected&&expected!==u.userId&&(b.mode==='punch_edit'||b.mode==='personnel_manager'||typeof b.mode==='string'&&b.mode.startsWith('field_')))hrFail('حساب ورود تغییر کرده است؛ صفحه را تازه کنید.',409);const result=await applyPersonnel(u,b);let followupPending=false;try{await syncPersonnelTasks()}catch{followupPending=true}return Response.json({...result,followupPending},{headers});}catch(e){return accessResponse(e)||Response.json({error:'ثبت انجام نشد؛ نسخه اطلاعات را تازه و دوباره بررسی کنید.'},{status:409,headers})}}
