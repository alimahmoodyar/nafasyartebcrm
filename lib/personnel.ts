import {ensurePersonnelCodes,projectPersonnelCodes,personnelCodePlan} from './personnel-code-storage';
import {approvedStaffAccount} from './staff-account';
import {missionPayDay} from './staff-mission-pay';
import {payrollSourcesCurrent} from './personnel-payroll-operations';
import {readPayrollMissionRows,missionIntervalCredit,payrollMissionGuards,approvedMissionFacts} from './personnel-payroll-missions';
import {normalizedDayRules,nightWorkedMinutes,coveredMinutes} from './personnel-schedule';
import {payrollModes,payrollOperation} from './personnel-payroll-operations';
import {economicStatements} from './economic-events';
import {payrollEmployeeFacts} from './personnel-payroll-facts';
import {personnelDocumentStatus} from './personnel-documents';
import {reviewPersonnelFile} from './personnel-file-review';
import {familyChanges,familyModes,familyAt,administrativeFamilyChange} from './personnel-family';
import {memberContactsForAccounts,contactPatch} from './member-contact';
import {productionRoleDefault} from './production-people';
import {accessPermissions} from './permissions';
import {advanceMonth,workScheduleInUse} from './personnel-contract';
import {cartableSearch} from './cartable-view';
import {checkInRadius,defaultLocationRadius,fieldCheckIn,fieldEvents,fieldWorkDistance,fieldWorkMatch,fieldWorkPoint,fieldWorkTitle} from './personnel-field-work';
import {boothAttendanceScheduled} from './exhibition-attendance';
import {hospitalPoint} from './hospital-location';
import {boothAttendanceQrEvidence} from './exhibition-attendance-qr';
import {readManagerBindings,managerBindingGuard,managerDirectory,pendingManagerRequests} from './personnel-manager';
import {storage} from './storage';
import {AccessError,requireProfileAdmin} from './authorization';
import {employeeDetails,employmentChanges,employmentModes,personnelBankAccount,personnelBankDetails} from './personnel-employment';
import {trainingContext} from './training-context';
import {leadMembers,leadMemberGuard} from './sales-leads';
import {dayAt,addDay} from './duties';
import {sreq,stxt,sday,integer,money} from './sales';
import {personnelKinds,personnelModes,personnelRoles} from './personnel-contract';
import {calendarWorking,holidayCalendarChange,holidayType} from './personnel-holiday-calendar';
import {personnelBaseProfile,personnelProfileId,personnelStaff} from './personnel-profile';
import {leaveAccrual,leaveMonthCalendar,leaveRequestDays,leaveUsage} from './personnel-leave';
import type {Session} from './permissions';
export const hrFail=(message:string,status=400):never=>{throw new AccessError(message,status)};
export const internal=(m:any)=>personnelStaff(m);
function parseHrData(value:unknown){try{const data=typeof value==='string'?JSON.parse(value):value;return data&&typeof data==='object'&&!Array.isArray(data)?data:null;}catch{return null;}}
export async function readHrRows(){await ensurePersonnelCodes();const raw=(await storage().prepare("SELECT * FROM flow_entities WHERE type GLOB 'hr_*' ORDER BY created,id").all()).results,rows:any[]=[],issues:{id:string;type:string}[]=[];for(const r of raw as any[]){const data=parseHrData(r.data);if(data)rows.push({...r,data});else issues.push({id:r.id,type:r.type});}return {rows:await projectPersonnelCodes(rows),issues};}
export async function hrRows(){const snapshot=await readHrRows();if(snapshot.issues.length)hrFail('دادهٔ پرسنلی ناقص یا نامعتبر است؛ مسئول سامانه باید آن را بررسی کند. ثبت تغییر تا اصلاح داده ممکن نیست.',409);return snapshot.rows;}
export async function hrActor(u:Session,members?:any[]){const ms=members||await leadMembers();const review=(u.actingRole||u.profileReview)?.id==='personnel-hr';if(review)await requireProfileAdmin();const m=ms.find(m=>m.subject===u.userId||m.id===(u.userId.startsWith('local:')?u.userId.slice(6):u.userId));if(trainingContext.getStore()||u.permissions.salesAgentId||u.permissions.serviceAgentId||u.permissions.hospitalCenterId||!u.isAdmin&&!review&&!u.actingRole&&!internal(m))hrFail('پرتال پرسنلی فقط برای کارکنان فعال شرکت است.',403);const raw=u.isAdmin?Object.keys(personnelRoles):review?['hr']:u.actingRole?u.permissions.personnelRoles:memberPermissions(m)?.personnelRoles,roles=Array.isArray(raw)?raw.filter(r=>typeof r==='string'&&Object.hasOwn(personnelRoles,r)):[];return {id:m?.id||'',userId:u.userId,admin:u.isAdmin,roles,has:(r:string)=>roles.includes(r)};}
export type HrActor=Awaited<ReturnType<typeof hrActor>>;
function memberPermissions(m:any):Record<string,any>|null{const p=parseHrData(m?.permissions);return p?accessPermissions(p as any):null;}
export const findHr=(rows:any[],id:string,type?:string)=>{const r=rows.find(r=>r.id===id&&(!type||r.type===type));if(!r)hrFail('پرونده در دسترس نیست.',404);return r};
export function employee(rows:any[],id:string){return findHr(rows,id,'hr_employee');}
export function managerOf(rows:any[],memberId:string,ownerId:string,day=dayAt()){const e=rows.find(r=>r.type==='hr_employee'&&r.data.memberId===ownerId);if(!e||memberId===ownerId)return false;return e.data.managerId===memberId||rows.some(r=>r.type==='hr_delegate'&&r.data.managerId===e.data.managerId&&r.data.memberId===memberId&&r.data.start<=day&&r.data.end>=day);}
export const financialKinds=['loan','advance','profile','objection','family'];
export function canReadLeaveReport(r:any,a:HrActor,rows:any[]):boolean{const d=r.data||{};return r.type==='hr_request'&&d.kind==='leave'&&(a.admin||a.has('hr')||a.has('executive_viewer')||a.has('reporter')||managerOf(rows,a.id,d.memberId));}
export function hrVisible(r:any,a:HrActor,rows:any[]):boolean{const d=r.data||{},own=d.memberId===a.id;if(r.type==='hr_shift'&&d.state==='deleted')return false;if(a.admin)return true;if(r.type===holidayType)return a.has('hr');if((a.has('executive_viewer')||a.has('reporter'))&&!a.has('hr')&&!a.has('payroll')&&r.type==='hr_file')return false;if(['hr_shift','hr_policy'].includes(r.type))return d.state==='published'||a.has('hr')||a.has('payroll')||a.has('approver');if(r.type==='hr_delegate')return d.managerId===a.id||own||a.has('hr');if(r.type==='hr_employee')return own||a.has('hr')||a.has('payroll')||managerOf(rows,a.id,d.memberId);if(r.type==='hr_assignment'||r.type==='hr_punch')return own||a.has('hr')||a.has('payroll')||managerOf(rows,a.id,d.memberId);if(r.type==='hr_period')return a.has('hr')||a.has('payroll')||a.has('approver')||(Array.isArray(d.memberIds)&&d.memberIds.includes(a.id));if(r.type==='hr_request')return own||a.has('hr')||canReadLeaveReport(r,a,rows)||d.substituteId===a.id||(!financialKinds.includes(d.kind)&&managerOf(rows,a.id,d.memberId))||['loan','advance'].includes(d.kind)&&(a.has('finance')||a.has('treasury')||a.has('payroll'))||d.kind==='objection'&&a.has('payroll');if(r.type==='hr_ruling'||r.type==='hr_document')return own&&d.state==='published'||a.has('hr')||a.has('approver')||r.type==='hr_ruling'&&a.has('payroll');if(r.type==='hr_payroll')return own&&d.published||a.has('payroll')||a.has('approver')||['approved','payable','partial','paid','closed'].includes(d.state)&&(a.has('finance')||a.has('treasury')&&d.engine!=='contract-v2');if(r.type==='hr_contract')return a.has('hr')||a.has('payroll')||a.has('approver')||own&&!!d.finalizedAt;if(r.type==='hr_file'){const parent=rows.find(x=>x.id===d.caseId);if(parent?.type==='hr_employee')return a.has('hr')||parent.data.memberId===a.id;return !!parent&&hrVisible(parent,a,rows)}return false;}
export function presentHr(r:any,a:HrActor,rows:any[]){const d=r.data||{};if(r.type==='hr_employee'&&d.memberId!==a.id&&!a.has('hr')&&!a.has('payroll'))return {...r,data:{memberId:d.memberId,code:d.code,name:d.name,unit:d.unit,title:d.title,location:d.location,managerId:d.managerId,start:d.start,end:d.end,state:d.state}};if(r.type==='hr_period'&&!a.has('hr')&&!a.has('payroll')&&!a.has('approver'))return {...r,data:{title:d.title,start:d.start,end:d.end,deadline:d.deadline,state:d.state,memberIds:Array.isArray(d.memberIds)&&d.memberIds.includes(a.id)?[a.id]:[]}};if(r.type==='hr_request'&&d.memberId!==a.id&&!a.has('hr')&&!a.has('payroll')&&!a.has('finance')&&!a.has('treasury'))return {...r,data:{...d,bankAccount:undefined,personal:undefined,amount:undefined,history:(Array.isArray(d.history)?d.history:[]).map((h:any)=>({at:h.at,mode:h.mode,name:h.name,state:h.state}))}};if(r.type==='hr_payroll'&&(a.has('finance')||a.has('treasury'))&&!a.has('payroll')&&!a.has('approver')&&d.memberId!==a.id)return {...r,data:{engine:d.engine,name:d.name,employeeId:d.employeeId,memberId:d.memberId,periodId:d.periodId,title:d.title,state:d.state,net:d.net,bankAccount:d.bankAccount,payments:d.payments,pendingPayments:d.pendingPayments,published:d.published}};if(r.type==='hr_file')return {...r,data:{caseId:d.caseId,filename:d.filename,category:d.category||'other',byteSize:d.byteSize,sha256:d.sha256,reviewState:d.reviewState||'approved',reviewedAt:d.reviewedAt,reviewReason:d.reviewReason}};if(r.type==='hr_employee')return {...r,data:{...d,documentStatus:personnelDocumentStatus(rows,r.id,dayAt())}};return r;}

export async function hrAccess(u:Session,id:string){const a=await hrActor(u),rows=await hrRows(),r=findHr(rows,id);if(!hrVisible(r,a,rows))hrFail('پرونده در دسترس نیست.',404);return {a,rows,r};}
export function range(start:unknown,end:unknown,max=366){const s=sday(start),e=sday(end);if(e<s||(Date.parse(e)-Date.parse(s))/86400000>=max)hrFail('بازه تاریخ معتبر نیست.');return {start:s,end:e};}
export function clock(v:unknown){const s=sreq(v,5);if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(s))hrFail('ساعت معتبر لازم است.');return s;}
function punchTime(value:unknown,day:string){
 const at=timestamp(value),instant=Date.parse(at);
 if(instant>Date.now()||instant<Date.parse(day+'T00:00:00+03:30')||instant>=Date.parse(addDay(day,2)+'T00:00:00+03:30'))
  hrFail('زمان تردد نسبت به روز کاری معتبر نیست.');
 return at;
}
export function timestamp(v:unknown){const s=sreq(v,40);if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/.test(s)||!Number.isFinite(Date.parse(s)))hrFail('زمان با منطقه زمانی لازم است.');sday(s.slice(0,10));return new Date(s).toISOString();}
export function scheduled(rows:any[],mid:string,day:string){const assignments=rows.filter(r=>r.type==='hr_assignment'&&r.data.memberId===mid&&r.data.start<=day&&r.data.end>=day);if(assignments.length!==1)hrFail('برنامه کاری یکتا برای '+day+' لازم است.');let shiftId=assignments[0].data.shiftId;const changes=rows.filter(r=>r.type==='hr_request'&&r.data.memberId===mid&&r.data.kind==='shift'&&r.data.state==='approved'&&r.data.start<=day&&r.data.end>=day);if(changes.length)shiftId=changes[changes.length-1].data.shiftId;let d=findHr(rows,shiftId,'hr_shift').data;if(d.dayRules){const rule=d.dayRules.find((r:any)=>r.weekday===new Date(day+'T12:00:00Z').getUTCDay());if(!rule)hrFail('برنامه روز ناقص است.');d={...d,...rule,weekdays:rule.working?[rule.weekday]:[],breakMinutes:rule.paidBreak?0:rule.breakMinutes};}const location=rows.find(r=>r.type==='hr_employee'&&r.data.memberId===mid)?.data.location||'';const working=calendarWorking(rows,day,shiftId,d.weekdays.includes(new Date(day+'T12:00:00Z').getUTCDay()),d.holidays.includes(day),location);const start=Date.parse(day+'T'+d.startTime+':00+03:30'),end=Date.parse((d.endTime<=d.startTime?addDay(day,1):day)+'T'+d.endTime+':00+03:30');return {start,end,minutes:working?(end-start)/60000-d.breakMinutes:0,breakMinutes:d.breakMinutes,working,shiftId};}
export function shiftClock(day:string,time:string,s:{start:number}){let t=Date.parse(day+'T'+time+':00+03:30');if(t<s.start)t+=86400000;return t;}
export function leaveMinutes(rows:any[],mid:string,d:any){let total=0;for(let day=d.start;day<=d.end;day=addDay(day,1)){const s=scheduled(rows,mid,day);if(d.hourly){if(d.start!==d.end)hrFail('مرخصی ساعتی باید یک روز باشد.');const start=shiftClock(day,d.startTime,s),end=shiftClock(day,d.endTime,s);if(!s.working||start<s.start||end>s.end||end<=start)hrFail('بازه مرخصی داخل شیفت باشد.');total+=Math.min(s.minutes,(end-start)/60000);}else total+=s.minutes;}if(!total)hrFail('در این بازه ساعت کاری وجود ندارد.');return total;}
function legacyLeaveBalance(rows:any[],mid:string,exclude=''){const e=rows.find(r=>r.type==='hr_employee'&&r.data.memberId===mid);if(!e)return 0;if(!Number.isSafeInteger(e.data.leaveMinutes)||e.data.leaveMinutes<0)hrFail('اعتبار پایه مرخصی معتبر نیست؛ واحد اداری باید آن را بررسی کند.');return e.data.leaveMinutes-rows.filter(r=>r.id!==exclude&&r.type==='hr_request'&&r.data.memberId===mid&&r.data.kind==='leave'&&r.data.leaveType==='annual'&&['substitute','manager','hr','approved'].includes(r.data.state)).reduce((n,r)=>{if(!Number.isSafeInteger(r.data.minutes)||r.data.minutes<=0)hrFail('مدت مرخصی ثبت‌شده معتبر نیست؛ واحد اداری باید آن را بررسی کند.');return n+r.data.minutes;},0);}
function nominalLeaveDay(rows:any[],mid:string,day:string){const shift=scheduled(rows,mid,day),minutes=(shift.end-shift.start)/60000-shift.breakMinutes;if(!Number.isFinite(minutes)||minutes<=0)hrFail('مدت روز کاری برای تبدیل مانده مرخصی مشخص نشده است.');return minutes;}
function leaveAccounting(rows:any[],mid:string,asOf:string,exclude=''){
 const e=rows.find(r=>r.type==='hr_employee'&&r.data.memberId===mid);if(!e)hrFail('پرونده پرسنلی برای محاسبه مرخصی تکمیل نشده است.');
 const policy=leaveAccrual(e.data,asOf),schedule=(day:string)=>scheduled(rows,mid,day),usage=leaveUsage(rows,mid,asOf,schedule,exclude,policy.accountingFrom);
 let referenceMinutes:number|null=null;try{referenceMinutes=nominalLeaveDay(rows,mid,asOf);}catch{}
 let openingDays:number|null=0,remainingDays:number|null,availableMinutes:number|null;
 if(policy.accountingMode==='legacy'){availableMinutes=legacyLeaveBalance(rows,mid,exclude);openingDays=referenceMinutes?e.data.leaveMinutes/referenceMinutes:null;remainingDays=referenceMinutes?availableMinutes/referenceMinutes:null;}
 else{openingDays=e.data.leaveMinutes?e.data.leaveMinutes/nominalLeaveDay(rows,mid,policy.openingAsOf):0;remainingDays=openingDays+policy.accruedDays-usage.annualUsedDays-usage.pendingDays;availableMinutes=referenceMinutes?Math.floor(remainingDays*referenceMinutes+1e-7):null;}
 const dayValue=(value:number|null)=>value===null?null:Math.round(value*1000000)/1000000;
 return {...policy,...usage,openingDays:dayValue(openingDays),remainingDays:dayValue(remainingDays),availableMinutes,referenceMinutes};
}
/** Compatibility minute projection; new policy writes are checked in scheduled working-day fractions. */
export function leaveBalance(rows:any[],mid:string,exclude=''){
 const e=rows.find(r=>r.type==='hr_employee'&&r.data.memberId===mid);if(!e)return 0;if(e.data.leaveMinutes>0&&!e.data.leaveOpeningAsOf){try{return legacyLeaveBalance(rows,mid,exclude);}catch{return null;}}
 try{return leaveAccounting(rows,mid,dayAt(),exclude).availableMinutes;}catch{return null;}
}
/** Always return an own-account projection, including a calendar when employment or balance needs attention. */
export function ownLeaveSummary(rows:any[],mid:string,asOf=dayAt(),calendarMonth=asOf){
 const e=rows.find(r=>r.type==='hr_employee'&&r.data.memberId===mid),base={memberId:mid,asOf,monthlyEntitlementDays:2.5};let calendar:any;
 try{calendar=leaveMonthCalendar(e?.data,(day:string)=>scheduled(rows,mid,day),calendarMonth);}catch{calendar=null;}
 try{if(!e||e.data.state!=='active')hrFail('پرونده فعال پرسنلی و اطلاعات همکاری باید توسط اداری تکمیل شود.');const summary=leaveAccounting(rows,mid,asOf);return {...base,...summary,status:'ready',message:summary.policyNote+(summary.remainingDays===null?' تبدیل مانده دقیقه‌ای به روز نیاز به برنامه کاری جاری دارد.':''),calendar};}
 catch(e){return {...base,status:'unavailable',message:(e as Error).message,calendar};}
}
export function assertLeaveAllowance(rows:any[],mid:string,request:any,exclude=''){
 const e=rows.find(r=>r.type==='hr_employee'&&r.data.memberId===mid);if(!e)hrFail('پرونده پرسنلی فعال لازم است.');let policy;try{policy=leaveAccrual(e.data,dayAt());}catch(e){return hrFail((e as Error).message);}
 if(policy.accountingMode==='legacy'){if(legacyLeaveBalance(rows,mid,exclude)<request.minutes)hrFail('مانده مرخصی کافی نیست.');return;}
 if(request.start<policy.accountingFrom)hrFail('این تاریخ در مانده اولیه یا سال پیشین قرار دارد؛ ابتدا واحد اداری باید مانده و سوابق مرخصی را تطبیق دهد.');
 let budget,needed;try{budget=leaveAccounting(rows,mid,dayAt(),exclude);needed=leaveRequestDays(request,(day:string)=>scheduled(rows,mid,day)).days;}catch(e){return hrFail((e as Error).message);}
 // Six decimal day projections can round by less than a second; this tolerance cannot grant an extra minute.
 if(budget.remainingDays===null||budget.remainingDays+1e-6<needed)hrFail('مانده مرخصی کافی نیست.');
}
export function assertUnlocked(rows:any[],mid:string,start:string,end:string){if(rows.some(r=>r.type==='hr_period'&&r.data.state!=='draft'&&r.data.start<=end&&r.data.end>=start&&r.data.memberIds.includes(mid)&&(!r.data.payrollV2||!!r.data.work?.[mid])))hrFail('کارکرد این بازه قفل شده است؛ بازگشایی مجاز یا تعدیل دوره بعد لازم است.',409);}
export function workSummary(rows:any[],mid:string,start:string,end:string){const days:any[]=[];let expected=0,worked=0,credited=0,overtime=0,late=0,early=0;for(let day=start;day<=end;day=addDay(day,1)){const e=rows.find(r=>r.type==='hr_employee'&&r.data.memberId===mid);if(!e||['setup','draft','disabled'].includes(e.data.state)||day<e.data.start||e.data.end&&day>e.data.end)continue;const s=scheduled(rows,mid,day);const approved=rows.filter(r=>r.type==='hr_request'&&r.data.memberId===mid&&r.data.state==='approved'&&r.data.start<=day&&r.data.end>=day);const correction=approved.filter(r=>r.data.kind==='correction').at(-1);const punches=rows.filter(r=>r.type==='hr_punch'&&r.data.memberId===mid&&r.data.day===day).sort((a,b)=>a.data.at.localeCompare(b.data.at));let intervals:number[][]=[],inAt:number|null=null,incomplete=false;
 for(const p of punches){const t=Date.parse(p.data.at);if(p.data.direction==='in'){if(inAt!==null)incomplete=true;inAt=t;}else{if(inAt===null)incomplete=true;else{intervals.push([inAt,t]);inAt=null}}}if(inAt!==null)incomplete=true;if(correction){intervals=[[Date.parse(correction.data.inAt),Date.parse(correction.data.outAt)]];incomplete=false;}
 const officeIntervals=intervals;
 const fieldWork=approved.filter(row=>row.data.kind==='field_work');
 if(fieldWork.length){
  intervals=[];
  for(const [start,end] of [...officeIntervals,...fieldWork.map(row=>[Date.parse(row.data.inAt),Date.parse(row.data.outAt)])].sort(([a],[b])=>a-b)){
   if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start){incomplete=true;continue;}
   const previous=intervals.at(-1);
   if(previous&&start<=previous[1])previous[1]=Math.max(previous[1],end);
   else intervals.push([start,end]);
  }
 }
 const overlap=(a:number,b:number)=>intervals.reduce((n,[i,o])=>n+Math.max(0,Math.min(o,b)-Math.max(i,a))/60000,0),inside=Math.max(0,overlap(s.start,s.end)-(intervals.length?s.breakMinutes:0)),actual=intervals.reduce((n,[i,o])=>n+(o-i)/60000,0),regular=Math.min(s.minutes,inside);
 const paidRanges=approved.filter(r=>r.data.kind==='mission'||r.data.kind==='leave'&&r.data.leaveType!=='unpaid').map(r=>r.data.hourly?[shiftClock(day,r.data.startTime,s),shiftClock(day,r.data.endTime,s)]:[s.start,s.end]);
 const operational=missionIntervalCredit(rows,mid,day,s,[...intervals,...paidRanges]),missionRanges=operational.missions.map((m:any)=>[Date.parse(m.startedAt),Date.parse(m.finishedAt)]);
 const missionPay=missionPayDay(rows,mid,day,s,officeIntervals);const credit=missionPay?.status==='ready'&&missionPay.attendanceExempt?s.minutes:s.working?Math.min(s.minutes,Math.max(0,coveredMinutes([...intervals,...paidRanges,...missionRanges],s.start,s.end)-(s.breakMinutes||0))):0;const approvedOT=approved.filter(r=>r.data.kind==='overtime').reduce((n,r)=>n+Math.max(0,overlap(Date.parse(r.data.inAt),Date.parse(r.data.outAt))-Math.max(0,(s.working?overlap(Math.max(s.start,Date.parse(r.data.inAt)),Math.min(s.end,Date.parse(r.data.outAt))):0))),0);
 const l=!missionPay?.attendanceExempt&&s.working&&intervals.length?Math.max(0,(intervals[0][0]-s.start)/60000):0,ear=!missionPay?.attendanceExempt&&s.working&&intervals.length?Math.max(0,(s.end-intervals.at(-1)![1])/60000):0;expected+=s.minutes;worked+=actual;overtime+=approvedOT;credited+=credit;late+=l;early+=ear;days.push({day,expected:s.minutes,worked:actual,credited:credit,overtime:approvedOT,late:l,early:ear,nightMinutes:nightWorkedMinutes(day,intervals),incomplete:incomplete||actual>1440||!!fieldWork.length&&!!missionPay,fieldWorkNotes:fieldWork.map(row=>row.data.eventAttendanceNote||fieldWorkTitle),shiftId:s.shiftId,correctionId:correction?.id||'',missionIds:operational.missions.map((m:any)=>m.id),missionMinutes:operational.minutes,missionPay});}
 return {days,expected,worked,credited,overtime,late,early,shortfall:Math.max(0,expected-credited),incomplete:days.filter(d=>d.incomplete).length};}
export function responsible(r:any,rows:any[],members:any[]){const d=r.data||{};let ids:string[]=[];if(r.type==='hr_request'&&d.kind==='field_work'&&['field_planned','field_running'].includes(d.state))return members.some(m=>m.id===d.memberId&&internal(m))?[d.memberId]:[];
 if(r.type==='hr_file'&&d.reviewState==='pending'&&rows.some(p=>p.id===d.caseId&&p.type==='hr_employee'))return members.filter(internal).filter(m=>{const roles=memberPermissions(m)?.personnelRoles;return Array.isArray(roles)&&roles.includes('hr')}).map(m=>m.id);if(r.type==='hr_request'&&d.state==='substitute')ids=[d.substituteId];else if(r.type==='hr_request'&&d.state==='manager'){const e=rows.find(x=>x.type==='hr_employee'&&x.data.memberId===d.memberId);if(e){const delegate=rows.find(x=>x.type==='hr_delegate'&&x.data.managerId===e.data.managerId&&x.data.start<=dayAt()&&x.data.end>=dayAt());ids=[delegate?.data.memberId||e.data.managerId]}}else{let role='';if(r.type==='hr_request')role=d.state==='hr'?'hr':d.state==='finance'?'finance':['payable','partial'].includes(d.state)?'treasury':'';if(['hr_ruling','hr_document','hr_policy'].includes(r.type)&&d.state==='review')role='approver';if(r.type==='hr_payroll')role=d.state==='review'?'approver':d.state==='approved'?'finance':['payable','partial'].includes(d.state)?'treasury':'';if(role)ids=members.filter(internal).filter(m=>{const roles=memberPermissions(m)?.personnelRoles;return Array.isArray(roles)&&roles.includes(role)}).map(m=>m.id)}return ids.filter(id=>id&&id!==d.memberId&&members.some(m=>m.id===id&&internal(m)&&(!['substitute','manager','hr','finance','review','approved'].includes(d.state)||d.kind==='field_work'||d.createdBy!==m.subject&&d.createdBy!=='local:'+m.id)));}
// Sum rational daily shares exactly; round down once per earnings component, not once per day.
function fractionAdd(a:{n:bigint;d:bigint},n:bigint,d:bigint){const gcd=(x:bigint,y:bigint):bigint=>y===BigInt(0)?x:gcd(y,x%y);const numerator=a.n*d+n*a.d,denominator=a.d*d,g=gcd(numerator,denominator);return {n:numerator/g,d:denominator/g};}
async function setupPersonnelProfile(u:Session,b:any,a:HrActor,rows:any[],members:any[],now:string){
 const allowed=['id','confirmed','mode','revision','notes','memberId','recordId'];if(Object.keys(b).some(key=>!allowed.includes(key)))hrFail('ایجاد پروندهٔ پایه فقط ارتباط حساب را ثبت می‌کند؛ اطلاعات همکاری باید توسط اداری تکمیل شود.');
 const mid=sreq(b.memberId||a.id,200),member=members.find(m=>m.id===mid&&internal(m));if(!member)hrFail('حساب کارکنان فعال شرکت لازم است.');if(mid!==a.id&&!a.has('hr'))hrFail('ایجاد پروندهٔ پایه برای شخص دیگر فقط برای اداری مجاز است.',403);
 if(!Number.isSafeInteger(b.revision)||b.revision<0)hrFail('نسخه پرونده معتبر نیست.',409);sreq(b.notes,4000);
 const signature=JSON.stringify(b),existing=rows.find(r=>r.type==='hr_employee'&&r.data.memberId===mid),prior:any=await storage().prepare('SELECT actor,payload FROM inventory_operations WHERE id=?').bind(b.id).first();
 if(prior){if(prior.actor!==u.userId||prior.payload!==signature)hrFail('شناسه عملیات تکراری با محتوای متفاوت است.',409);if(!existing)hrFail('پروندهٔ پایه تغییر کرده است؛ اطلاعات را تازه کنید.',409);return {saved:true,id:existing.id,repeated:true};}
 if(b.recordId&&b.recordId!==existing?.id)hrFail('پروندهٔ متصل به حساب تغییر کرده است.',409);
 if(existing){if(b.recordId&&b.revision!==existing.revision)hrFail('نسخه پرونده تغییر کرده است؛ اطلاعات را تازه کنید.',409);await commitHr(u,b.id,signature,rows,members,[],'profile_setup');return {saved:true,id:existing.id,existing:true};}
 if(b.recordId||b.revision!==0)hrFail('برای ایجاد پروندهٔ پایه تازه، نسخه صفر لازم است.',409);
 const id=personnelProfileId(mid);if(rows.some(r=>r.id===id))hrFail('شناسهٔ پروندهٔ پایه قبلاً استفاده شده است.',409);
 await commitHr(u,b.id,signature,rows,members,[{id,type:'hr_employee',revision:0,data:personnelBaseProfile(member,u,now)}],'profile_setup');return {saved:true,id};
}
type BoothStationEvidence={id:string;name:string;capturedAt:string;direction:'in'|'out'|'auto';eventId:string;guard:D1PreparedStatement};
export async function applyPersonnel(u:Session,b:any,station?:BoothStationEvidence){
 const db=storage(),members=await leadMembers(),a=await hrActor(u,members),rows=await hrRows(),now=new Date().toISOString();
 if(b.confirmed!==true||!personnelModes.includes(b.mode)||! /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.id))hrFail('شناسه عملیات و تأیید صریح لازم است.');
 if(b.mode==='profile_setup')return setupPersonnelProfile(u,b,a,rows,members,now);
 const actor=station?.id||u.userId,actorName=station?.name||u.name;
 const signature=JSON.stringify(station?{...b,stationEvent:{id:station.id,memberId:a.id,eventId:station.eventId,capturedAt:station.capturedAt,direction:station.direction}}:b),prior:any=await db.prepare('SELECT actor,payload FROM inventory_operations WHERE id=?').bind(b.id).first();if(prior){if(prior.actor!==actor||prior.payload!==signature)hrFail('شناسه عملیات تکراری با محتوای متفاوت است.',409);return {saved:true,id:b.mode==='personnel_create'?personnelProfileId('person:'+b.id):b.recordId||b.id,repeated:true};}
 const id=b.recordId||b.id,old=rows.find(r=>r.id===id);if(old&&!hrVisible(old,a,rows))hrFail('پرونده در دسترس نیست.',404);if(!Number.isSafeInteger(b.revision)||b.revision!==(old?.revision||0))hrFail('نسخه تغییر کرده؛ تازه‌سازی کنید.',409);
 const mode=b.mode;
 const note=['field_start','field_end'].includes(mode)?(station?'ثبت حضور با ایستگاه نمایشگاه':b.qr===undefined?'ثبت موقعیت و زمان کار از گوشی':'ثبت حضور با کد مسئول رویداد'):mode==='assignment'?stxt(b.notes??'',4000)||'تخصیص برنامه کاری'
  :mode==='employee'||[...employmentModes,...familyModes,...payrollModes].includes(mode)?stxt(b.notes||'',4000):sreq(b.notes,4000);
 let type=old?.type||'',d:any=old?structuredClone(old.data):{},changes:any[]=[],financialExtra:D1PreparedStatement[]=station?[station.guard]:[];
 const role=(r:string)=>{if(!a.has(r))hrFail('دسترسی '+personnelRoles[r]+' لازم است.',403)};
 const member=(mid:string)=>{if(!members.some(m=>m.id===mid&&internal(m)))hrFail('کارمند فعال انتخاب کنید.');return mid};
 const assignableShift=(sid:unknown)=>{const shift=findHr(rows,sreq(sid),'hr_shift');if(shift.data.state==='deleted')hrFail('این برنامهٔ کاری حذف شده است؛ برنامهٔ دیگری انتخاب کنید.',409);return shift;};
 const emp=(mid:string)=>{const e=rows.find(r=>r.type==='hr_employee'&&r.data.memberId===mid);if(!e||e.data.state!=='active')hrFail('پرونده پرسنلی فعال لازم است.');return e};
 const isType=(t:string)=>{if(!old||type!==t)hrFail('نوع پرونده معتبر نیست.')};
 const independent=()=>{if(d.memberId===a.id||d.createdBy===u.userId)hrFail('تهیه‌کننده یا صاحب پرونده نمی‌تواند تأییدکننده باشد.',403)};
 const put=(r:any,data:any)=>changes.push({...r,data});
 const history=(prev:any,data:any)=>{if((prev?.history||[]).length>=500)hrFail('سقف تاریخچه پرونده پر شده است؛ پرونده جایگزین بسازید.');return ({...data,history:[...(prev?.history||[]),{at:now,actor,name:actorName,mode,notes:note,state:data.state,...(mode==='punch_edit'?{previousAt:prev.at,newAt:data.at}:{}),...(['employee','contract_save','contract_finalize','contract_edit'].includes(mode)&&prev?{previous:{...prev,history:undefined}}:{})}]});};
 const eventGuard=(eventId:string,revision:number)=>db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='booth_event' AND revision=?) THEN guard ELSE 0 END WHERE id=?")
  .bind(eventId,revision,b.id);
 const fieldEvidence=async(eventId:string|undefined,action:'field_start'|'field_end',point:Parameters<typeof fieldCheckIn>[1]|null,radius:number)=>{
  if(station){
   if(station.eventId!==eventId||dayAt(new Date(station.capturedAt))!==dayAt(new Date(now)))hrFail('تردد ایستگاه نمایشگاه باید در همان روزِ رویداد ثبت شود.',409);
   return {at:now,match:'station' as const,stationId:station.id,capturedAt:station.capturedAt};
  }
  if(b.qr!==undefined){
   const evidence=await boothAttendanceQrEvidence(eventId,a.id,action,b.qr,now);
   financialExtra.push(eventGuard(eventId!,evidence.revision));
   return evidence.point;
  }
  if(!point)return hrFail('برای ثبت با موقعیت گوشی، پین محل رویداد لازم است.');
  return fieldCheckIn(b.position,point,radius,now);
 };
 if(mode==='pay'&&old?.data.engine==='contract-v2')hrFail('پرداخت این فیش باید از گزارش موفق بانک تطبیق داده شود؛ قالب بانک هنوز پیکربندی نشده است.',409);
 if((payrollModes as readonly string[]).includes(mode)||mode==='approve_payroll'&&old?.data.engine==='contract-v2'){
  const period=old?.type==='hr_period'?old:rows.find(r=>r.id===old?.data.periodId&&r.type==='hr_period');
  const missionRows=period?await readPayrollMissionRows(old?.type==='hr_payroll'?[old.data.memberId]:period.data.memberIds,addDay(period.data.start,-6),addDay(period.data.end,6)):[];
  const evaluationRows=[...rows,...missionRows];
  const result=payrollOperation(mode==='approve_payroll'?{...b,mode:'payroll_finalize'}:b,old,evaluationRows,a,now,(mid,start,end)=>{const summary=workSummary(evaluationRows,mid,start,end);try{return {...summary,referenceDays:workSummary(evaluationRows,mid,addDay(start,-6),addDay(end,6)).days}}catch{return summary}});
  if(mode==='payroll_prepare')return {preview:result.preview};
  if(mode==='payroll_edit'&&b.preview===true)return {preview:result.changes[0].data};
  const next=result.changes.map((r:any)=>({...r,data:history(rows.find(x=>x.id===r.id)?.data,r.data)}));
  const extra=period?payrollMissionGuards(db,b.id,missionRows,old?.type==='hr_payroll'?[old.data.memberId]:period.data.memberIds,addDay(period.data.start,-6),addDay(period.data.end,6)):[];
  await commitHr(u,b.id,signature,rows,members,next,mode,extra);return {saved:true,id:next.at(-1)?.id||id,results:result.results};
 }
 if(mode==='file_approve'||mode==='file_reject'){const next=reviewPersonnelFile(b,old,rows,a,now);next.data=history(old?.data,next.data);await commitHr(u,b.id,signature,rows,members,[next],mode);return {saved:true,id:next.id};}
 if((familyModes as readonly string[]).includes(mode)){const next=familyChanges(b,old,rows,a,now).map(r=>({...r,data:history(rows.find(x=>x.id===r.id)?.data,r.data)}));await commitHr(u,b.id,signature,rows,members,next,mode);return {saved:true,id:next.at(-1)!.id};}
 if((employmentModes as readonly string[]).includes(mode)){role('hr');const next=employmentChanges(b,old,rows,now,members,old&&members.some(m=>m.id===old.data.memberId)?(await memberContactsForAccounts([old.data.memberId]))[0].mobile:'').map(r=>({...r,data:history(rows.find(x=>x.id===r.id)?.data,{...r.data,...(r.type==='hr_contract'&&r.id===id&&r.data.state==='active'&&mode!=='contract_edit'?{finalizedBy:u.userId}:{}),...(mode==='contract_edit'?{editedBy:u.userId}:{}),...(!r.revision?{createdBy:u.userId,createdAt:now}:{})})}));
 const provision=mode==='personnel_complete'?await approvedStaffAccount(next.at(-1),members,u,b.id,now):null;
 if(provision)next[next.length-1]={...next.at(-1)!,data:{...next.at(-1)!.data,accountProvisioning:provision.summary}};
 await commitHr(u,b.id,signature,rows,members,next,mode,provision?.statements||[]);return {saved:true,id:next.at(-1)!.id,memberId:next.at(-1)!.data.memberId,...(provision?{accountProvisioning:provision.summary}:{})};}
 if(['employee','assignment','delegate','policy','ruling','document','period','punch','request'].includes(mode)&&old&&mode!=='employee')hrFail('برای این عملیات رکورد تازه بسازید؛ سوابق پیشین حفظ می‌شوند.');
 if(mode==='request'&&b.kind==='field_work')hrFail('برنامهٔ کار خارج شرکت را از فرم مربوط ثبت کنید.');
 if(mode==='request'&&b.kind==='family')hrFail('از فرم اعلام تغییر خانوادگی استفاده کنید.');
 if(mode==='field_plan'){
  if(old||b.recordId)hrFail('برای کار خارج شرکت برنامهٔ تازه ثبت کنید.');
  const mid=sreq(b.memberId),employee=emp(mid);
  if(mid===a.id||!(a.has('hr')||managerOf(rows,a.id,mid)))hrFail('تعریف کار خارج شرکت با مدیر مستقیم یا اداری است.',403);
  if(!internal(members.find(m=>m.id===mid))||!internal(members.find(m=>m.id===employee.data.managerId)))
   hrFail('کارمند و مدیر مستقیم فعال لازم است.');
  const day=sday(b.start),distanceKm=fieldWorkDistance(b.distanceKm,b.overnight);
  if(day<dayAt()||day<employee.data.start||employee.data.end&&day>employee.data.end)hrFail('تاریخ برنامه باید در دورهٔ همکاری و از امروز به بعد باشد.');
  assertUnlocked(rows,mid,day,day);
  if(rows.some(row=>row.type==='hr_request'&&row.data.kind==='field_work'&&row.data.memberId===mid&&row.data.start===day&&!['cancelled','rejected'].includes(row.data.state)))
   hrFail('این همکار برای این روز برنامهٔ کار خارج شرکت دارد.',409);
  const eventId=stxt(b.eventId??'',200),event=eventId?(await fieldEvents(mid,eventId))[0]:undefined;
  if(eventId&&(!event||day<event.start||day>event.end))hrFail('رویداد دارای موقعیت دقیق و منطبق با تاریخ و تیم را انتخاب کنید.');
  const fieldPlaces=event?{start:event.name,end:event.name,startPoint:event.point,endPoint:event.point}
   :{start:sreq(b.startPlace,200),end:sreq(b.endPlace,200),startPoint:fieldWorkPoint(b.startPoint,'محل شروع'),endPoint:fieldWorkPoint(b.endPoint,'محل پایان')};
  if(event)financialExtra.push(db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='booth_event' AND revision=?) THEN guard ELSE 0 END WHERE id=?")
   .bind(event.id,event.revision,b.id));
  type='hr_request';
  d={memberId:mid,kind:'field_work',title:fieldWorkTitle,description:note,start:day,end:day,state:'field_planned',
   distanceKm,radius:checkInRadius(b.radius??defaultLocationRadius),fieldPlaces,...(event?{fieldEvent:{id:event.id,name:event.name,revision:event.revision}}:{})};
 }else if(mode==='field_start'&&b.eventId&&!b.recordId&&!old){
  const mid=member(a.id),day=dayAt(new Date(now)),employee=emp(mid);
  if(day<employee.data.start||employee.data.end&&day>employee.data.end)hrFail('تاریخ حضور باید در دورهٔ همکاری باشد.');
  assertUnlocked(rows,mid,day,day);
  const event=await db.prepare("SELECT revision,data FROM flow_entities WHERE id=? AND type='booth_event'").bind(sreq(b.eventId,200)).first<{revision:number;data:string}>();
  if(!event||event.revision!==b.eventRevision)hrFail('برنامهٔ رویداد تغییر کرده است. صفحه را تازه کنید.',409);
  const eventData=JSON.parse(event!.data),point=hospitalPoint(eventData.mapPoint);
  if(!boothAttendanceScheduled(eventData,mid,day))hrFail('برای امروز در این رویداد برنامهٔ حضور ندارید.',403);
  if(rows.some(row=>row.type==='hr_request'&&row.data.kind==='field_work'&&row.data.memberId===mid&&row.data.start===day&&
     (row.data.fieldEvent?.id===b.eventId||!['cancelled','rejected'].includes(row.data.state))))hrFail('برای امروز سابقهٔ کار خارج شرکت ثبت شده است. وضعیت را در پرتال پرسنلی بررسی کنید.',409);
  type='hr_request';
  d={memberId:mid,kind:'field_work',title:fieldWorkTitle,description:'حضور در '+eventData.name,start:day,end:day,state:'field_running',
   radius:defaultLocationRadius,fieldPlaces:{start:eventData.name,end:eventData.name,startPoint:point,endPoint:point},
   fieldEvent:{id:b.eventId,name:eventData.name,revision:event!.revision},
   fieldStart:await fieldEvidence(b.eventId,'field_start',point,defaultLocationRadius)};
  if(!responsible({type,data:{...d,state:'manager'}},rows,members).length)hrFail('برای بررسی حضور، مدیر مستقیم یا جانشین فعال تعیین کنید.',409);
  financialExtra.push(eventGuard(b.eventId,event!.revision));
 }else if(['field_start','field_end','field_cancel'].includes(mode)){
  isType('hr_request');
  if(d.kind!=='field_work')hrFail('پروندهٔ کار خارج شرکت پیدا نشد.',404);
  assertUnlocked(rows,d.memberId,d.start,d.end);
  if(mode==='field_cancel'){
   if(!a.has('hr')&&!managerOf(rows,a.id,d.memberId))hrFail('لغو برنامه در اختیار مدیر مستقیم یا اداری است.',403);
   if(d.memberId===a.id||!['field_planned','field_running','manager','approved'].includes(d.state))hrFail('این برنامه در وضعیت فعلی قابل لغو نیست.',409);
   d.state='cancelled';
  }else{
   if(d.memberId!==a.id)hrFail('ثبت موقعیت فقط با حساب همکار اعزام‌شده ممکن است.',403);
   if(mode==='field_start'){
    if(d.state!=='field_planned'||d.start!==dayAt())hrFail('شروع کار در تاریخ برنامه و پیش از پایان قابل ثبت است.',409);
    d.fieldStart=await fieldEvidence(d.fieldEvent?.id,'field_start',d.fieldPlaces.startPoint,d.radius);
    d.state='field_running';
   }else{
    if(d.state!=='field_running'||!d.fieldStart||d.start!==dayAt())hrFail('پایان کار باید پس از شروع در همان روز ثبت شود؛ برای ثبت ناقص به مدیر اطلاع دهید.',409);
    if(Date.parse(now)<=Date.parse(d.fieldStart.at))hrFail('زمان پایان باید بعد از شروع باشد.');
    if(station?.direction==='auto'&&Date.parse(now)-Date.parse(d.fieldStart.at)<60000)hrFail('ورود در یک دقیقهٔ گذشته ثبت شده است.',409);
    d.fieldEnd=await fieldEvidence(d.fieldEvent?.id,'field_end',d.fieldPlaces.endPoint,d.radius);
    d.inAt=d.fieldStart.at;d.outAt=d.fieldEnd.at;
    d.eventAttendanceNote=fieldWorkMatch(d);
    d.state='manager';
    if(!responsible({type,data:d},rows,members).length)hrFail('برای بررسی کار، مدیر مستقیم یا جانشین فعال تعیین کنید.',409);
   }
  }
 }else if(mode==='personnel_manager'){
  role('hr');isType('hr_employee');
  const source=b.managerSource;
  if(source!=='manual'&&source!=='role')hrFail('روش تعیین مدیر را انتخاب کنید.');
  const bindings=await readManagerBindings(),directory=managerDirectory(rows,members,bindings,dayAt());
  const mid=d.memberId,oldManager=d.managerId||'',managerId=stxt(b.managerId??'',200);
  let managerBasisRole='';
  if(source==='role'){
   const option=directory.options(mid,stxt(b.managerBasisRole??'',100));
   managerBasisRole=option.roleId;
   if(!option.roles.some(r=>r.id===managerBasisRole)||!option.superiorTitle)hrFail('نقش مبنای دارای نقش بالادست را انتخاب کنید.');
   if(managerId?!option.candidates.some(candidate=>candidate.id===managerId):oldManager||option.candidates.length)hrFail('مدیر سیستمی از گزینه‌های فعال انتخاب شود.',409);
  }else if(managerId&&!directory.manualPeople(mid).some(person=>person.id===managerId))hrFail('مدیر مستقیم را از میان همکاران ثبت‌شده انتخاب کنید.');
  if(directory.createsCycle(mid,managerId))hrFail('تعیین این مدیر در زنجیرهٔ مدیران حلقه ایجاد می‌کند.');
  const transfers=managerId===oldManager?[]:pendingManagerRequests(rows,mid);
  if(transfers.length){
   const reviewed=b.managerTransfers;
   if(!managerId||!Array.isArray(reviewed)||reviewed.length!==transfers.length||
    transfers.some(row=>!reviewed.some(item=>item?.id===row.id&&item.revision===row.revision))){
    hrFail('درخواست‌های باز را بازبینی و انتقال آن‌ها به مدیر جدید را تأیید کنید.',409);
   }
  }
  d={...d,managerId,managerSource:source==='manual'&&!managerId?'':source,managerBasisRole,managerBasisConfirmed:source==='role'};
  const prospective=rows.map(row=>row.id===id?{...row,data:d}:row);
  if(transfers.some(row=>!responsible(row,prospective,members).length))hrFail('مدیر جدید یا جانشینش نمی‌تواند یکی از درخواست‌های باز را بررسی کند.',409);
  for(const row of transfers){
   const next=history(row.data,row.data);
   Object.assign(next.history.at(-1),{managerTransfer:{from:oldManager,to:managerId}});
   put(row,next);
  }
  financialExtra=[managerBindingGuard(db,b.id,bindings)];
 }else if(mode==='employee'){
  role('hr');if(Object.hasOwn(b,'productionEligible')&&typeof b.productionEligible!=='boolean')hrFail('وضعیت قابل تخصیص به تولید باید بله یا خیر باشد.');type='hr_employee';if(old&&old.type!==type)hrFail('نوع رکورد نامعتبر است.');const provisional=old?.data.memberId?.startsWith('person:')&&!members.some(m=>m.id===old.data.memberId),mid=provisional?sreq(b.memberId):member(sreq(b.memberId)),m=members.find(m=>m.id===mid)||(provisional?{id:mid,name:sreq(b.name||old?.data.name,100),permissions:'{}',status:'active'}:undefined);if(old&&old.data.memberId!==mid)hrFail('حساب متصل قابل تعویض نیست.');if(rows.some(r=>r.type===type&&r.id!==id&&r.data.memberId===mid))hrFail('حساب یا کد پرسنلی تکراری است.',409);
  const managerId=Object.hasOwn(b,'managerId')?stxt(b.managerId??'',200):d.managerId||'';
  if(old&&managerId!==(d.managerId||'')&&pendingManagerRequests(rows,mid).length)hrFail('تغییر مدیر را از بخش مدیر مستقیم انجام دهید تا انتقال درخواست‌های باز تأیید شود.',409);
  if(managerId!==(d.managerId||'')){d.managerSource=managerId?'manual':'';d.managerBasisRole='';d.managerBasisConfirmed=false;}
  if(managerId&&!members.some(m=>m.id===managerId&&internal(m))&&!rows.some(r=>r.type==='hr_employee'&&r.data.memberId===managerId&&r.data.state!=='disabled'))hrFail('مدیر مستقیم را از اشخاص ثبت‌شده انتخاب کنید.');if(managerId===mid)hrFail('مدیر مستقیم باید شخص دیگری باشد.');let cursor=managerId;const seen=new Set([mid]);while(cursor){if(seen.has(cursor))hrFail('زنجیره مدیران حلقه دارد.');seen.add(cursor);cursor=rows.find(r=>r.type==='hr_employee'&&r.data.memberId===cursor)?.data.managerId||'';}
  const start=sday(b.start),end=b.end?sday(b.end):'';if(end&&end<start)hrFail('تاریخ پایان قبل از شروع است.');if(old&&(start!==d.start||end!==d.end))assertUnlocked(rows,mid,'0001-01-01','9999-12-31');if(b.active===false||end){const assigned:any=await storage().prepare("SELECT id FROM flow_entities WHERE type='asset_item' AND json_extract(data,'$.holderKind')='employee' AND json_extract(data,'$.holderId')=? LIMIT 1").bind(mid).first();if(assigned)hrFail('ابتدا اموال امانی فرد را برگشت و تسویه اموال ترک کار را تأیید کنید.',409);const priorCustody:any=await storage().prepare("SELECT id FROM flow_entities WHERE type='asset_item' AND EXISTS(SELECT 1 FROM json_each(data,'$.history') WHERE json_extract(value,'$.holderKind')='employee' AND json_extract(value,'$.holderId')=?) LIMIT 1").bind(mid).first();if(priorCustody&&!await storage().prepare("SELECT id FROM flow_entities WHERE type='asset_clearance' AND json_extract(data,'$.memberId')=? AND json_extract(data,'$.state')='cleared'").bind(mid).first())hrFail('تأیید اموال‌دار برای تسویه اموال این فرد لازم است.',409);}const opening=integer(b.leaveMinutes??d.leaveMinutes??0,0,1000000),openingAsOf=Object.hasOwn(b,'leaveOpeningAsOf')?(b.leaveOpeningAsOf?sday(b.leaveOpeningAsOf):''):d.leaveOpeningAsOf||'';
  if(openingAsOf&&(openingAsOf<start||openingAsOf>dayAt()||end&&openingAsOf>end))hrFail('تاریخ مانده اولیه مرخصی باید در دوره همکاری و تا امروز باشد.');
  if(old&&d.leaveOpeningAsOf&&!openingAsOf)hrFail('تاریخ مانده اولیه ثبت‌شده را با تاریخ معتبر جدید اصلاح کنید؛ حذف تاریخ باعث دوباره‌شماری اعتبار می‌شود.');
  if(old&&(opening!==d.leaveMinutes||openingAsOf!==(d.leaveOpeningAsOf||'')))assertUnlocked(rows,mid,openingAsOf&&d.leaveOpeningAsOf?(openingAsOf<d.leaveOpeningAsOf?openingAsOf:d.leaveOpeningAsOf):start,'9999-12-31');
  if(openingAsOf&&(!old||openingAsOf!==d.leaveOpeningAsOf||opening!==d.leaveMinutes)&&rows.some(r=>r.type==='hr_request'&&r.data.memberId===mid&&r.data.kind==='leave'&&r.data.leaveType==='annual'&&['substitute','manager','hr'].includes(r.data.state)&&r.data.start<=openingAsOf))hrFail('ابتدا درخواست‌های مرخصی معطل تا تاریخ مانده اولیه را تعیین تکلیف کنید.');
  if(old&&d.state==='active'&&d.leaveMinutes===0&&!d.leaveOpeningAsOf&&opening>0&&!openingAsOf)hrFail('برای افزودن مانده دستی به اعتبار ماهانه، تاریخ مانده اولیه را هم ثبت کنید.');
  if(old&&d.leaveMinutes>0&&!d.leaveOpeningAsOf&&!openingAsOf&&opening<d.leaveMinutes-legacyLeaveBalance(rows,mid))hrFail('مانده پایه کمتر از مرخصی مصرف یا رزروشده است.');
  const familyChange=old?administrativeFamilyChange(b,old,rows,a,now):null;if(familyChange)changes.push({...familyChange,data:history(null,familyChange.data)});
  const bankDetails=personnelBankDetails(b,old?.data);
  const details=employeeDetails(b,d);if(old&&(d.profileApprovedAt||d.identityCompleteAt)){details.maritalStatus=d.maritalStatus;details.childrenCount=d.childrenCount;}
  d={...d,...details,...payrollEmployeeFacts(b,d,rows),...(provisional?{mobile:contactPatch({mobile:b.mobile??d.mobile}).mobile}:{}),productionEligible:Object.hasOwn(b,'productionEligible')?b.productionEligible:typeof d.productionEligible==='boolean'?d.productionEligible:productionRoleDefault(m),memberId:mid,name:m.name,code:old?.data.code||'',unit:old?.data.unit||'',title:old?.data.title||'',location:sreq(b.location,200),managerId,start,end,employment:sreq(b.employment,100),state:b.active===false?'disabled':'active',leaveMinutes:opening,...(openingAsOf?{leaveOpeningAsOf:openingAsOf}:{}),...bankDetails,personal:stxt(b.personal||'',2000)};
  if(old&&old.data.state==='active'&&(opening!==old.data.leaveMinutes||openingAsOf!==(old.data.leaveOpeningAsOf||'')||start!==old.data.start||end!==(old.data.end||''))){let prospective;try{prospective=leaveAccounting(rows.map(r=>r.id===old.id?{...r,data:d}:r),mid,dayAt());}catch(e){return hrFail((e as Error).message);}if(prospective.accountingMode==='legacy'?prospective.availableMinutes===null||prospective.availableMinutes<0:prospective.remainingDays===null||prospective.remainingDays<0)hrFail('مانده جدید کمتر از مرخصی مصرف یا رزروشده است؛ ابتدا سوابق و درخواست‌های معطل را تطبیق دهید.');}
  delete d.setupMissing;
 }else if(mode==='holiday_calendar'){
  role('hr');type=holidayType;d=holidayCalendarChange(rows,b,old,note,dayAt(),scheduled,hrFail);
 }else if(mode==='shift'){
  role('hr');
  if(old||b.recordId){
   if(!old)hrFail('برنامهٔ کاری پیدا نشد.',404);
   isType('hr_shift');
   if(workScheduleInUse(rows,id))hrFail('این برنامه قبلاً در تخصیص یا درخواست تغییر شیفت استفاده شده است.',409);
  }
  const title=sreq(b.title,200),name=cartableSearch(title);
  if(name!==cartableSearch(old?.data.title)&&rows.some(r=>r.type==='hr_shift'&&r.data.state!=='deleted'&&r.id!==id&&cartableSearch(r.data.title)===name)){
   hrFail('برنامه‌ای با این نام وجود دارد. برای تغییر ساعت‌ها، همان برنامه را از فهرست باز کنید.',409);
  }
  type='hr_shift';
  const startTime=clock(b.startTime),endTime=clock(b.endTime),mins=((Number(endTime.slice(0,2))*60+Number(endTime.slice(3)))-(Number(startTime.slice(0,2))*60+Number(startTime.slice(3)))+1440)%1440;const breakMinutes=integer(b.breakMinutes,0,480);if(!mins||breakMinutes>=mins)hrFail('طول شیفت معتبر نیست.');if(!Array.isArray(b.weekdays)||!b.weekdays.length||b.weekdays.some((n:any)=>!Number.isInteger(n)||n<0||n>6)||new Set(b.weekdays).size!==b.weekdays.length)hrFail('روزهای کاری معتبر لازم است.');if(!Array.isArray(b.holidays)||b.holidays.length>366)hrFail('تعطیلات معتبر لازم است.');
  d={...d,title,startTime,endTime,breakMinutes,dayRules:normalizedDayRules(b.dayRules),weekdays:b.weekdays,holidays:b.holidays.map(sday),state:'published'};
 }else if(mode==='shift_delete'){
  role('hr');isType('hr_shift');
  if(workScheduleInUse(rows,id,'delete'))hrFail('برنامه‌ای که به تخصیص، درخواست تغییر شیفت یا تقویم تعطیلی وصل است قابل حذف نیست.',409);
  d.state='deleted';
 }else if(mode==='assignment'){
  role('hr');type='hr_assignment';const mid=sreq(b.memberId);emp(mid);const dates=range(b.start,b.end);assertUnlocked(rows,mid,dates.start,dates.end);const shift=assignableShift(b.shiftId);if(rows.some(r=>r.type===type&&r.data.memberId===mid&&r.data.start<=dates.end&&r.data.end>=dates.start))hrFail('برنامه کاری با بازه موجود تداخل دارد.');d={memberId:mid,shiftId:shift.id,...dates,state:'published'};
 }else if(mode==='delegate'){
  const managerId=b.managerId?sreq(b.managerId):'';if(managerId&&!members.some(m=>m.id===managerId&&internal(m))&&!rows.some(r=>r.type==='hr_employee'&&r.data.memberId===managerId&&r.data.state!=='disabled'))hrFail('مدیر مستقیم را از اشخاص ثبت‌شده انتخاب کنید.');if(a.id!==managerId)role('hr');type='hr_delegate';const mid=member(sreq(b.memberId)),dates=range(b.start,b.end,93);if(mid===managerId)hrFail('جانشین باید متفاوت باشد.');if(rows.some(r=>r.type===type&&r.data.managerId===managerId&&r.data.start<=dates.end&&r.data.end>=dates.start))hrFail('جانشینی هم‌زمان ثبت شده است.');d={managerId,memberId:mid,...dates,state:'published'};
 }else if(mode==='policy'){
  role('payroll');type='hr_policy';d={title:sreq(b.title,200),state:'draft',insuranceBps:integer(b.insuranceBps,0,10000),taxBps:integer(b.taxBps,0,10000),taxExemption:money(b.taxExemption),insuranceCap:money(b.insuranceCap),notes:note};
 }else if(mode==='ruling'||mode==='document'){
  role('hr');type=mode==='ruling'?'hr_ruling':'hr_document';const mid=member(sreq(b.memberId));emp(mid);d={memberId:mid,title:sreq(b.title,200),text:sreq(b.text,12000),state:'draft',effective:sday(b.effective),acknowledgedAt:''};if(mode==='ruling'){assertUnlocked(rows,mid,d.effective,'9999-12-31');if(rows.some(r=>r.type===type&&r.data.memberId===mid&&r.data.effective===d.effective&&r.data.state!=='rejected'))hrFail('حکم با این تاریخ اثر وجود دارد.');d={...d,monthlyBase:money(b.monthlyBase),monthlyAllowance:money(b.monthlyAllowance),overtimeHourly:money(b.overtimeHourly),policyId:findHr(rows,sreq(b.policyId),'hr_policy').id};if(findHr(rows,d.policyId).data.state!=='published')hrFail('قواعد حقوق ابتدا باید تأیید و منتشر شوند.');}
 }else if(mode==='punch'){
  role('hr');type='hr_punch';const mid=member(sreq(b.memberId));emp(mid);const day=sday(b.day);assertUnlocked(rows,mid,day,day);const at=punchTime(b.at,day);if(!['in','out'].includes(b.direction))hrFail('نوع تردد معتبر نیست.');const previous=rows.filter(r=>r.type===type&&r.data.memberId===mid).sort((x,y)=>x.data.at.localeCompare(y.data.at)).at(-1);if(previous&&(at<=previous.data.at||previous.data.direction===b.direction)||!previous&&b.direction!=='in')hrFail('ترتیب ورود و خروج معتبر نیست؛ برای سابقه قدیمی درخواست اصلاح ثبت کنید.');if(previous&&Date.parse(at)-Date.parse(previous.data.at)<60000)hrFail('تردد تکراری در فاصله کمتر از یک دقیقه.');d={memberId:mid,day,at,direction:b.direction,location:emp(mid).data.location,source:'manual',reference:sreq(b.reference,200),state:'published'};
 }else if(mode==='punch_edit'){
  role('hr');isType('hr_punch');
  if(d.memberId===a.id)hrFail('برای اصلاح ساعت تردد خودتان، درخواست اصلاح ثبت کنید.',403);
  assertUnlocked(rows,d.memberId,d.day,d.day);
  if(rows.some(r=>r.type==='hr_request'&&r.data.memberId===d.memberId&&r.data.kind==='correction'&&r.data.state==='approved'&&r.data.start<=d.day&&r.data.end>=d.day))
   hrFail('کارکرد این روز بر اساس درخواست اصلاح تأییدشده محاسبه می‌شود. آن درخواست را تعیین تکلیف کنید.',409);
  const from=Date.parse(d.at),at=punchTime(b.at,d.day),to=Date.parse(at);
  if(from===to)hrFail('ساعت جدید باید با ساعت فعلی متفاوت باشد.');
  const crossesPunch=rows.some(r=>{
   if(r.type!=='hr_punch'||r.id===id||r.data.memberId!==d.memberId)return false;
   const other=Date.parse(r.data.at);
   return other===to||(other>Math.min(from,to)&&other<Math.max(from,to));
  });
  if(crossesPunch)hrFail('ساعت جدید با تردد دیگری تداخل دارد یا ترتیب ترددها را تغییر می‌دهد.',409);
  d={...d,originalAt:d.originalAt||d.at,at};
 }else if(mode==='request'){
  type='hr_request';const mid=member(b.memberId||a.id);if(mid!==a.id)role('hr');const e=emp(mid);if(!Object.hasOwn(personnelKinds,b.kind))hrFail('نوع درخواست معتبر نیست.');d={memberId:mid,kind:b.kind,title:personnelKinds[b.kind],description:note,state:financialKinds.includes(b.kind)||b.kind==='certificate'?'hr':b.kind==='shift'&&b.substituteId?'substitute':'manager',due:addDay(dayAt(),2)};
  if(['leave','mission','correction','overtime','shift'].includes(b.kind)){
   Object.assign(d,range(b.start,b.end,93));assertUnlocked(rows,mid,d.start,d.end);if(d.start<e.data.start||e.data.end&&d.end>e.data.end)hrFail('درخواست خارج از دوره همکاری است.');
   if(['leave','mission'].includes(b.kind)){d.hourly=!!b.hourly;d.startTime=d.hourly?clock(b.startTime):'';d.endTime=d.hourly?clock(b.endTime):'';d.minutes=leaveMinutes(rows,mid,d);if(b.kind==='leave'){if(!['annual','sick','unpaid','special'].includes(b.leaveType))hrFail('نوع مرخصی لازم است.');d.leaveType=b.leaveType;if(d.leaveType==='annual')assertLeaveAllowance(rows,mid,d);}if(rows.some(r=>r.type===type&&r.data.memberId===mid&&['leave','mission'].includes(r.data.kind)&&!['rejected','cancelled'].includes(r.data.state)&&r.data.start<=d.end&&r.data.end>=d.start&&(!r.data.hourly||!d.hourly||r.data.startTime<d.endTime&&r.data.endTime>d.startTime)))hrFail('درخواست با مرخصی یا مأموریت قبلی تداخل دارد.');}
   if(['correction','overtime'].includes(b.kind)){if(d.start!==d.end)hrFail('اصلاح تردد و اضافه‌کاری برای یک روز ثبت شوند.');d.inAt=timestamp(b.inAt);d.outAt=timestamp(b.outAt);if(d.outAt<=d.inAt||Date.parse(d.outAt)-Date.parse(d.inAt)>86400000||Date.parse(d.inAt)<Date.parse(d.start+'T00:00:00+03:30')||Date.parse(d.outAt)>Date.parse(addDay(d.start,2)+'T00:00:00+03:30')||b.kind==='correction'&&Date.parse(d.outAt)>Date.now())hrFail('بازه ورود و خروج معتبر نیست.');if(rows.some(r=>r.type===type&&r.data.memberId===mid&&r.data.kind===b.kind&&r.data.start===d.start&&!['cancelled','rejected'].includes(r.data.state)))hrFail('درخواست همین روز موجود است؛ ابتدا تعیین تکلیف کنید.');}
   if(b.kind==='shift'){if(rows.some(r=>r.type==='hr_request'&&r.data.memberId===mid&&['leave','mission','correction','overtime'].includes(r.data.kind)&&!['rejected','cancelled'].includes(r.data.state)&&r.data.start<=d.end&&r.data.end>=d.start))hrFail('ابتدا درخواست‌های متداخل با تغییر شیفت را تعیین تکلیف یا لغو کنید.');d.shiftId=assignableShift(b.shiftId).id;if(b.substituteId){d.substituteId=member(b.substituteId);if(d.substituteId===mid)hrFail('همکار جایگزین متفاوت باشد.');}if(rows.some(r=>r.type===type&&r.data.memberId===mid&&r.data.kind==='shift'&&!['rejected','cancelled'].includes(r.data.state)&&r.data.start<=d.end&&r.data.end>=d.start))hrFail('درخواست تغییر شیفت هم‌پوشان وجود دارد.');}
  }
  if(b.kind==='mission'){d.distanceKm=b.distanceKm===undefined?null:integer(b.distanceKm,0,50000);d.overnight=b.overnight===true;d.sourceId=stxt(b.sourceId||'',200);}
  if(b.kind==='objection'){const target=findHr(rows,sreq(b.targetId));if(!hrVisible(target,a,rows)||!(target.type==='hr_payroll'&&target.data.memberId===mid||target.type==='hr_period'&&target.data.memberIds.includes(mid)))hrFail('فیش یا دوره کارکرد خود فرد انتخاب شود.');d.targetId=target.id;d.periodId=target.type==='hr_period'?target.id:target.data.periodId;}
  if(b.kind==='profile'){d.bankAccount=personnelBankAccount(b.bankAccount);d.personal=stxt(b.personal||'',2000);if(!d.bankAccount&&!d.personal)hrFail('اطلاعات جدید لازم است.');}
  if(['loan','advance'].includes(b.kind)){d.amount=money(b.amount,true);d.installments=integer(b.installments,1,60);d.repaymentStart=sday(b.repaymentStart);d.payments=[];d.recovered='0';if(b.kind==='advance'){d.requestDay=dayAt();d.requestMonth=advanceMonth(d.requestDay);d.limitAssessment={status:'unconfigured',policyId:null,limit:null};}}
  if(b.kind==='cancel'){const target=findHr(rows,sreq(b.targetId),'hr_request');if(target.data.memberId!==mid||target.data.state!=='approved'||!['leave','mission','overtime','shift','correction'].includes(target.data.kind))hrFail('فقط درخواست مصوب خود فرد قابل لغو است.');assertUnlocked(rows,mid,target.data.start,target.data.end);d.targetId=target.id;d.start=target.data.start;d.end=target.data.end;}
  if(!financialKinds.includes(b.kind)&&b.kind!=='certificate'&&!internal(members.find(m=>m.id===e.data.managerId)))hrFail('مدیر مستقیم فعال برای بررسی درخواست تعیین کنید.');
 }else if(mode==='reject'&&['hr_policy','hr_ruling','hr_document','hr_payroll'].includes(type)){role('approver');if(d.state!=='review')hrFail('پرونده در مرحله بررسی نیست.');independent();d.state='rejected';
 }else if(['approve','reject'].includes(mode)){
  isType('hr_request');if(d.kind==='family')hrFail('از تصمیم فرم تغییر وضعیت خانوادگی استفاده کنید.');if(!['substitute','manager','hr','finance'].includes(d.state))hrFail('درخواست در مرحله بررسی نیست.');if(d.memberId===a.id||d.kind!=='field_work'&&d.createdBy===u.userId)hrFail('درخواست خودتان قابل تأیید یا رد نیست.',403);
  if(d.state==='substitute'){if(d.substituteId!==a.id)hrFail('تأیید همکار جایگزین لازم است.',403)}else if(d.state==='manager'){if(!managerOf(rows,a.id,d.memberId))hrFail('تأیید مدیر مستقیم یا جانشین لازم است.',403)}else role(d.state);
  if(mode==='reject')d.state='rejected';else if(d.state==='substitute')d.state='manager';else if(d.state==='manager'&&d.kind==='field_work'){
   assertUnlocked(rows,d.memberId,d.start,d.end);
   d.state='approved';d.approvedAt=now;d.approvedBy=u.userId;
  }else if(d.state==='manager')d.state='hr';else if(d.state==='finance')d.state='payable';else{
   if(d.start)assertUnlocked(rows,d.memberId,d.start,d.end);if(d.kind==='overtime'&&Date.parse(d.outAt)>Date.now())hrFail('تأیید نهایی اضافه‌کاری پس از پایان بازه انجام می‌شود.');if(d.kind==='shift'&&rows.some(r=>r.type==='hr_request'&&r.data.memberId===d.memberId&&['leave','mission','correction','overtime'].includes(r.data.kind)&&!['rejected','cancelled'].includes(r.data.state)&&r.data.start<=d.end&&r.data.end>=d.start))hrFail('درخواست جدید با تغییر شیفت تداخل دارد.');if(d.kind==='leave'&&d.leaveType==='annual')assertLeaveAllowance(rows,d.memberId,d,id);
   if(d.kind==='cancel'){const target=findHr(rows,d.targetId,'hr_request');if(target.data.state!=='approved')hrFail('درخواست اصلی تغییر کرده است.',409);if(target.data.kind==='shift'&&rows.some(r=>r.type==='hr_request'&&r.data.memberId===d.memberId&&['leave','mission','correction','overtime'].includes(r.data.kind)&&!['rejected','cancelled'].includes(r.data.state)&&r.data.start<=target.data.end&&r.data.end>=target.data.start))hrFail('لغو شیفت با درخواست‌های دیگر تداخل دارد.');put(target,history(target.data,{...target.data,state:'cancelled'}));}
   if(d.kind==='profile'){const e=emp(d.memberId),bankAccount=personnelBankAccount(d.bankAccount);put(e,history(e.data,{...e.data,...(bankAccount?{bankAccount}:{}),...(d.personal?{personal:d.personal}:{})}));}
   d.state=['loan','advance'].includes(d.kind)?'finance':'approved';
  }d.due=addDay(dayAt(),2);
 }else if(mode==='withdraw'){
  isType('hr_request');if(a.id!==d.memberId||!['substitute','manager','hr'].includes(d.state))hrFail('فقط درخواست معطل خودتان قابل انصراف است.',403);d.state='cancelled';
 }else if(mode==='submit'){
  if(!['hr_ruling','hr_document','hr_policy'].includes(type)||d.state!=='draft')hrFail('پیش‌نویس معتبر لازم است.');role(type==='hr_policy'?'payroll':'hr');d.state='review';
 }else if(mode==='publish'){
  if(type==='hr_payroll'){role('approver');if(!['approved','payable','partial','paid','closed'].includes(d.state))hrFail('فیش هنوز تأیید نشده است.');d.published=true;d.publishedAt=now;}
  else{if(!['hr_ruling','hr_document','hr_policy'].includes(type)||d.state!=='review')hrFail('سند آماده تأیید نیست.');role('approver');independent();if(type==='hr_ruling')assertUnlocked(rows,d.memberId,d.effective,'9999-12-31');d.state='published';d.approvedBy=u.userId;d.publishedAt=now;}
 }else if(mode==='acknowledge'){
  if(!['hr_ruling','hr_document','hr_payroll'].includes(type)||d.memberId!==a.id||!(d.state==='published'||d.published))hrFail('سند منتشرشده خودتان لازم است.');d.acknowledgedAt=now;
 }else if(mode==='period'){
  role('hr');type='hr_period';const dates=range(b.start,b.end,32);if(!Array.isArray(b.memberIds)||!b.memberIds.length||b.memberIds.length>100||new Set(b.memberIds).size!==b.memberIds.length)hrFail('۱ تا ۱۰۰ کارمند یکتا انتخاب کنید.');for(const mid of b.memberIds){emp(mid);if(rows.some(r=>r.type===type&&r.data.memberIds.includes(mid)&&r.data.start<=dates.end&&r.data.end>=dates.start))hrFail('دوره کارکرد هم‌پوشان وجود دارد.');workSummary(rows,mid,dates.start,dates.end);}const deadline=sday(b.deadline);if(deadline<dates.end)hrFail('مهلت اعتراض قبل از پایان دوره نباشد.');d={title:sreq(b.title,200),...dates,deadline,memberIds:b.memberIds,state:'draft'};
 }else if(mode==='close_work'){
  role('hr');isType('hr_period');if(d.state!=='draft'||d.end>=dayAt()||d.deadline>=dayAt())hrFail('پایان دوره و مهلت اعتراض باید گذشته باشد.');if(rows.some(r=>r.type==='hr_request'&&d.memberIds.includes(r.data.memberId)&&['manager','substitute','hr','field_planned','field_running'].includes(r.data.state)&&(r.data.kind==='objection'?r.data.periodId===id:['leave','mission','correction','overtime','shift','cancel','field_work'].includes(r.data.kind)&&r.data.start<=d.end&&r.data.end>=d.start)))hrFail('درخواست‌های معطل این دوره را تعیین تکلیف کنید.');d.work={};for(const mid of d.memberIds){const w=workSummary(rows,mid,d.start,d.end);if(w.incomplete)hrFail('تردد ناقص برای '+emp(mid).data.name);d.work[mid]=w;}d.state='approved';d.closedWorkBy=u.userId;d.closedWorkAt=now;
 }else if(mode==='reopen_work'){
  role('approver');isType('hr_period');if(d.state!=='approved'||rows.some(r=>r.type==='hr_payroll'&&r.data.periodId===id))hrFail('پس از ایجاد فیش، اصلاح از مسیر تعدیل دوره بعد انجام می‌شود.');if(d.closedWorkBy===u.userId)hrFail('بازگشایی نیاز به تأیید فرد دیگر دارد.',403);d.state='draft';delete d.work;
 }else if(mode==='calculate'){
  role('payroll');isType('hr_period');if(d.state!=='approved')hrFail('کارکرد باید تأیید شده باشد.');if(rows.some(r=>r.type==='hr_payroll'&&r.data.periodId===id&&r.data.state!=='cancelled'))hrFail('حقوق دوره قبلاً محاسبه شده است.');if(!Array.isArray(b.adjustments||[])||(b.adjustments||[]).some((x:any)=>!d.memberIds.includes(x.memberId)))hrFail('تعدیلات باید برای افراد همین دوره باشد.');
  for(const mid of d.memberIds){const e=emp(mid),w=d.work[mid];let baseSum={n:BigInt(0),d:BigInt(1)},allowanceSum={n:BigInt(0),d:BigInt(1)},otSum={n:BigInt(0),d:BigInt(1)};const snapshots:any[]=[];let policyId='';const count=(Date.parse(d.end)-Date.parse(d.start))/86400000+1;
   for(const day of w.days){const ruling=rows.filter(r=>r.type==='hr_ruling'&&r.data.memberId===mid&&r.data.state==='published'&&r.data.effective<=day.day).sort((x,y)=>x.data.effective.localeCompare(y.data.effective)).at(-1);if(!ruling)hrFail('حکم معتبر برای '+e.data.name+' در '+day.day+' ثبت نشده است.');const rd=ruling.data;if(rd.engine==='contract-v2')hrFail('از محاسبه قراردادمحور استفاده کنید.');if(policyId&&policyId!==rd.policyId)hrFail('تغییر قواعد کسورات در میانه دوره؛ دوره را تفکیک کنید.');policyId=rd.policyId;const denominator=BigInt(count)*BigInt(Math.max(day.expected,1)),credit=BigInt(day.expected?Math.floor(day.credited):1);baseSum=fractionAdd(baseSum,BigInt(rd.monthlyBase)*credit,denominator);allowanceSum=fractionAdd(allowanceSum,BigInt(rd.monthlyAllowance)*credit,denominator);otSum=fractionAdd(otSum,BigInt(rd.overtimeHourly)*BigInt(Math.floor(day.overtime)),BigInt(60));if(!snapshots.some(r=>r.id===ruling.id))snapshots.push({id:ruling.id,revision:ruling.revision,data:rd});}
   const base=baseSum.n/baseSum.d,allowance=allowanceSum.n/allowanceSum.d,ot=otSum.n/otSum.d;const policy=findHr(rows,policyId,'hr_policy');if(policy.data.engine==='contract-v2')hrFail('از محاسبه قراردادمحور استفاده کنید.');if(policy.data.state!=='published')hrFail('قواعد مصوب لازم است.');const gross=base+allowance+ot,cap=BigInt(policy.data.insuranceCap),insurance=(cap>BigInt(0)&&gross>cap?cap:gross)*BigInt(policy.data.insuranceBps)/BigInt(10000),taxable=gross-insurance-BigInt(policy.data.taxExemption),tax=(taxable>BigInt(0)?taxable:BigInt(0))*BigInt(policy.data.taxBps)/BigInt(10000);
   const deductions:any[]=[];for(const loan of rows.filter(r=>r.type==='hr_request'&&r.data.memberId===mid&&['loan','advance'].includes(r.data.kind)&&r.data.state==='paid'&&r.data.repaymentStart<=d.end)){if(rows.some(r=>r.type==='hr_payroll'&&!['paid','closed','cancelled'].includes(r.data.state)&&r.data.loanDeductions?.some((l:any)=>l.id===loan.id)))hrFail('قسط وام در فیش تسویه‌نشده رزرو شده است.');const remain=BigInt(loan.data.amount)-BigInt(loan.data.recovered||'0'),installment=(BigInt(loan.data.amount)+BigInt(loan.data.installments)-BigInt(1))/BigInt(loan.data.installments);if(remain>BigInt(0))deductions.push({id:loan.id,amount:String(remain<installment?remain:installment)});}
   const deduction=deductions.reduce((n,l)=>n+BigInt(l.amount),BigInt(0)),adjustments=(b.adjustments||[]).filter((x:any)=>x.memberId===mid);let adjustment=BigInt(0);if(adjustments.length>20)hrFail('سقف تعدیلات رعایت شود.');const adj=adjustments.map((x:any)=>{if(!['earning','deduction'].includes(x.kind))hrFail('نوع تعدیل معتبر نیست.');const amount=money(x.amount,true);adjustment+=(x.kind==='earning'?BigInt(1):-BigInt(1))*BigInt(amount);return {kind:x.kind,amount,reason:sreq(x.reason,1000)}});const net=gross-insurance-tax-deduction+adjustment;if(net<BigInt(0))hrFail('خالص حقوق منفی است؛ اقساط یا تعدیلات را بررسی کنید.');const pid=crypto.randomUUID();changes.push({id:pid,type:'hr_payroll',revision:0,data:{memberId:mid,periodId:id,title:d.title,name:e.data.name,bankAccount:e.data.bankAccount,state:'review',createdBy:u.userId,work:w,familyBasis:w.days.map((day:any)=>familyAt(rows,mid,day.day)),familyCalculation:'اطلاعات خانوادگی مصوب، ورودی قواعد حقوق است؛ مبلغ مستقل بدون قاعده مصوب اضافه نمی‌شود.',rulings:snapshots,policy:{id:policy.id,revision:policy.revision,data:policy.data},base:String(base),allowance:String(allowance),overtime:String(ot),gross:String(gross),insurance:String(insurance),tax:String(tax),loanDeductions:deductions,adjustments:adj,net:String(net),payments:[],published:false,history:[{mode,at:now,actor:u.userId,name:u.name,notes:note}]}});
  }d.state='review';
 }else if(mode==='approve_payroll'){
  role('approver');isType('hr_payroll');if(d.state!=='review')hrFail('فیش در مرحله بررسی نیست.');independent();d.state='approved';d.approvedBy=u.userId;
 }else if(mode==='approve_payment'){
  role('finance');isType('hr_payroll');if(d.engine==='contract-v2'){const p=findHr(rows,d.periodId,'hr_period');const mr=await readPayrollMissionRows([d.memberId],addDay(p.data.start,-6),addDay(p.data.end,6));if(p.data.state==='closed'||!payrollSourcesCurrent(d,[...rows,...mr])||d.missionAmountStatus==='pending_policy')hrFail('منبع یا مبلغ نامشخص فیش باید پیش از تأیید مالی رسیدگی شود.',409);financialExtra=payrollMissionGuards(db,b.id,mr,[d.memberId],addDay(p.data.start,-6),addDay(p.data.end,6));}if(d.state!=='approved')hrFail('حقوق هنوز تأیید نشده است.');independent();d.state=d.engine==='contract-v2'&&BigInt(d.net)===BigInt(0)?'paid':'payable';d.paymentApprovedBy=u.userId;d.paymentApprovedAt=now;if(d.engine==='contract-v2'&&d.state==='paid')for(const l of d.loanDeductions||[]){const loan=findHr(rows,l.id,'hr_request'),recovered=BigInt(loan.data.recovered||'0')+BigInt(l.amount);if(recovered>BigInt(loan.data.amount))hrFail('مانده وام تغییر کرده است.',409);put(loan,history(loan.data,{...loan.data,recovered:String(recovered)}));}
 }else if(mode==='pay'){
  role('treasury');if(!(type==='hr_payroll'||type==='hr_request'&&['loan','advance'].includes(d.kind))||!['payable','partial'].includes(d.state))hrFail('سند آماده پرداخت نیست.');if(d.memberId===a.id)hrFail('پرداخت به خود نیاز به خزانه‌دار دیگر دارد.',403);const amount=money(b.amount,BigInt(d.net||d.amount)>BigInt(0)),total=BigInt(d.net||d.amount),paid=d.payments.reduce((n:bigint,p:any)=>n+BigInt(p.amount),BigInt(0));if(paid+BigInt(amount)>total)hrFail('پرداخت بیشتر از مانده است.');const reference=sreq(b.reference,200);if(rows.some(r=>['hr_payroll','hr_request'].includes(r.type)&&r.data.payments?.some((p:any)=>p.reference===reference)))hrFail('مرجع پرداخت قبلاً ثبت شده است.');const day=sday(b.day);if(day>dayAt())hrFail('تاریخ پرداخت واقعی در آینده نیست.');d.payments=[...d.payments,{id:b.id,amount,day,reference,actor:u.userId,at:now}];d.state=paid+BigInt(amount)===total?'paid':'partial';if(d.state==='paid'&&type==='hr_payroll')for(const l of d.loanDeductions){const loan=findHr(rows,l.id,'hr_request');const recovered=BigInt(loan.data.recovered||'0')+BigInt(l.amount);if(recovered>BigInt(loan.data.amount))hrFail('مانده وام تغییر کرده است.',409);put(loan,history(loan.data,{...loan.data,recovered:String(recovered)}));}
 }else if(mode==='cancel_calculation'){
  role('approver');isType('hr_period');if(d.state!=='review')hrFail('فقط دوره محاسبه‌شده بازگشایی می‌شود.');const slips=rows.filter(r=>r.type==='hr_payroll'&&r.data.periodId===id&&r.data.state!=='cancelled');if(slips.some(r=>r.data.published||r.data.payments.length||['payable','partial','paid','closed'].includes(r.data.state)||r.data.createdBy===u.userId))hrFail('فیش منتشرشده، تأیید پرداخت یا پرداخت‌شده قابل ابطال نیست؛ تعدیل دوره بعد ثبت کنید.');for(const slip of slips)put(slip,history(slip.data,{...slip.data,state:'cancelled'}));d.state='draft';delete d.work;
 }else if(mode==='close_period'){
  role('approver');isType('hr_period');if(d.state!=='review')hrFail('دوره آماده بستن نیست.');const slips=rows.filter(r=>r.type==='hr_payroll'&&r.data.periodId===id&&r.data.state!=='cancelled');if(slips.length!==d.memberIds.length||slips.some(r=>r.data.state!=='paid'||!r.data.published))hrFail('همه فیش‌ها باید منتشر و پرداخت کامل شده باشند.');for(const slip of slips)put(slip,history(slip.data,{...slip.data,state:'closed'}));d.state='closed';
 }else hrFail('عملیات ناشناخته است.');
 if(!old){d.createdBy=actor;d.createdAt=now;}d=history(old?.data,d);changes.push({id,type,revision:old?.revision||0,data:d});
 if(mode==='approve_payment'&&d.engine==='contract-v2')financialExtra.push(...economicStatements(db,{kind:'payroll_accrual',sourceId:id,sourceVersion:(old?.revision||0)+1,operationId:b.id,day:dayAt(),actor:u.userId,payload:{currency:'IRR',partyId:d.employeeId||d.memberId,employeeId:d.employeeId||d.memberId,amount:d.gross,gross:d.gross,net:d.net,insurance:d.insurance,employerInsurance:d.employerInsurance,unemployment:d.unemployment,tax:d.tax,loanTotal:String((d.loanDeductions||[]).reduce((n:bigint,l:any)=>n+BigInt(l.amount),BigInt(0))),otherDeduction:d.adjustmentDeduction||'0',description:'حقوق '+d.title,dimensions:{employee:d.memberId}}}));
 await commitHr(station?{...u,userId:actor}:u,b.id,signature,rows,members,changes,mode,financialExtra);return {saved:true,id};
}
export async function commitHr(u:Session,op:string,signature:string,rows:any[],members:any[],changes:any[],mode:string,extra:D1PreparedStatement[]=[]){const db=storage(),now=new Date().toISOString(),codes=await personnelCodePlan(db,changes,op,u.userId);
 for(const change of changes){
  if(change.type!=='hr_employee')continue;
  const before=rows.find(r=>r.id===change.id)?.data;
  if(!before)continue;
  const changed=(key:string)=>!!before[key]&&before[key]!==change.data[key];
  const both=changed('nationalId')||changed('name');
  if(both||changed('birthDate'))change.data={...change.data,identityRefresh:{...before.identityRefresh,...(both?{national_card:now}:{}),birth_certificate:now}};
 }
 await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(op,'personnel_'+mode,signature,u.userId,now),leadMemberGuard(db,op,members),db.prepare("UPDATE inventory_operations SET guard=CASE WHEN (SELECT COUNT(*) FROM flow_entities WHERE type GLOB 'hr_*')=? AND (SELECT COALESCE(SUM(revision),0) FROM flow_entities WHERE type GLOB 'hr_*')=? THEN guard ELSE 0 END WHERE id=?").bind(rows.length,rows.reduce((n,r)=>n+r.revision,0),op),...changes.filter(r=>r.type==='hr_employee'&&(r.data.state==='disabled'||r.data.end)).map(r=>db.prepare("UPDATE inventory_operations SET guard=CASE WHEN NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='asset_item' AND json_extract(data,'$.holderKind')='employee' AND json_extract(data,'$.holderId')=?) AND (NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='asset_item' AND EXISTS(SELECT 1 FROM json_each(data,'$.history') WHERE json_extract(value,'$.holderKind')='employee' AND json_extract(value,'$.holderId')=?)) OR EXISTS(SELECT 1 FROM flow_entities WHERE type='asset_clearance' AND json_extract(data,'$.memberId')=? AND json_extract(data,'$.state')='cleared')) THEN guard ELSE 0 END WHERE id=?").bind(r.data.memberId,r.data.memberId,r.data.memberId,op)),...extra,...codes.statements,...changes.map(r=>r.revision?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type=? AND revision=?').bind(JSON.stringify(r.data),now,r.id,r.type,r.revision):db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(r.id,r.type,JSON.stringify(r.data),now,now)),db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(op,u.userId,changes.at(-1)?.id||op,'personnel_'+mode,JSON.stringify(changes.map(r=>({id:r.id,type:r.type,revision:r.revision+1,state:r.data.state}))),now)]);}
