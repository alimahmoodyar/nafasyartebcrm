import {validatePermissions} from './permissions';
// Base personnel identity is not an employment contract or a grant of HR access.
export const personnelSetupFields=['code','location','employment','managerId','start','leaveMinutes'] as const;
function objectPermissions(value:unknown):Record<string,any>|null{try{const p=typeof value==='string'?JSON.parse(value):value;return p&&typeof p==='object'&&!Array.isArray(p)?p:null;}catch{return null;}}
export function archivedTestEmployee(row:{type:string;data:any}){return row.type==='hr_employee'&&!!row.data.testAccountArchivedAt;}
/** Directory projection only. Never remove history records from mutation or payroll snapshots. */
export function personnelDirectoryRows<T extends {id:string;type:string;data:any}>(rows:T[],members:{id:string;status:string}[]):T[]{
 const deleted=new Set(members.filter(member=>member.status==='deleted').map(member=>member.id));
 const established=new Set(rows.filter(r=>r.type==='hr_employee'&&!archivedTestEmployee(r)&&
  (r.data.code||r.data.profileApprovedAt||r.data.identityCompleteAt)).map(r=>r.data.memberId));
 const referenced=new Set(rows.flatMap(r=>[r.data.caseId,r.data.employeeId]).filter(Boolean));
 const baseFields=new Set(['memberId','name','state','setupMissing','createdBy','createdAt','history','code']);
 return rows.filter(r=>{
  if(archivedTestEmployee(r))return false;
  const d=r.data;
  if(r.type!=='hr_employee'||!d.memberId||d.state!=='setup'||d.code||referenced.has(r.id))return true;
  const autoBase=r.id===personnelProfileId(d.memberId)&&Object.keys(d).every(k=>baseFields.has(k))&&
   Array.isArray(d.history)&&d.history.length>0&&d.history.every((entry:any)=>entry.mode==='profile_setup');
  return !autoBase||(!deleted.has(d.memberId)&&!established.has(d.memberId));
 });
}
export function personnelStaff(member:any){
 const raw=objectPermissions(member?.permissions);if(member?.status!=='active'||!raw)return false;let p=raw;if(raw.roleAssignment!==undefined){try{p=validatePermissions(raw as any)}catch{return false}};
 if(p.salesAgentId||p.serviceAgentId||p.hospitalCenterId)return false;
 for(const key of ['salesRoles','serviceRoles'])if(p[key]!==undefined&&(!Array.isArray(p[key])||p[key].includes('agent')))return false;
 if(p.roleAssignment!==undefined){const assignment=objectPermissions(p.roleAssignment);if(!assignment||!Array.isArray(assignment.roles)||assignment.roles.some((role:any)=>['sales_agent','service_agent'].includes(role)))return false;}
 return true;
}
export const personnelProfileId=(memberId:string)=>'hr-profile:'+memberId;
export function personnelProfileMissing(data:any){return personnelSetupFields.filter(key=>key==='leaveMinutes'?!Number.isSafeInteger(data?.[key])||data[key]<0:typeof data?.[key]!=='string'||!data[key].trim());}
export function personnelBaseProfile(member:{id:string;name:string},actor:{userId:string;name?:string},now:string){
 return {memberId:member.id,name:member.name,state:'setup',setupMissing:[...personnelSetupFields],createdBy:actor.userId,createdAt:now,history:[{mode:'profile_setup',at:now,actor:actor.userId,name:actor.name||'',notes:'ایجاد پروندهٔ پایه از حساب کارکنان؛ اطلاعات همکاری باید توسط اداری تکمیل شود.',state:'setup'}]};
}
export function personnelProfileStatements(db:D1Database,member:any,actor:{userId:string;name?:string},now:string){
 if(!personnelStaff(member))return [];
 const id=personnelProfileId(member.id),data=personnelBaseProfile(member,actor,now);
 return [
  db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'hr_employee',?,1,?,?)").bind(id,JSON.stringify(data),now,now),
  db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.userId,id,'personnel_profile_setup',JSON.stringify({memberId:member.id,state:'setup',setupMissing:data.setupMissing,source:'create_member'}),now)
 ];
}
