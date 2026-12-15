import {personnelDocumentStatus} from './personnel-documents';
import {childStudyAlerts} from './personnel-payroll-facts';
import {syncStaffMissionTasks} from './staff-mission-tasks';
import {contractAlerts} from './personnel-employment';
import {accessPermissions} from './permissions';
import {internal,hrRows,responsible,commitHr} from './personnel';
import {managerBindingGuard,managerDirectory,readManagerBindings} from './personnel-manager';
import {storage} from './storage';
import {leadMembers,leadMemberGuard} from './sales-leads';
import {notice,addDay,dayAt} from './duties';
import {trainingContext} from './training-context';
async function assignMissingManagers(rows:any[],members:any[]){
 const waiting=new Set(rows.filter(row=>row.type==='hr_request'&&row.data.state==='manager').map(row=>row.data.memberId));
 const eligible=rows.filter(row=>row.type==='hr_employee'&&row.data.state==='active'&&!row.data.managerId&&
  (row.data.history||[]).length<500&&!waiting.has(row.data.memberId));
 if(!eligible.length)return rows;
 const db=storage(),bindings=await readManagerBindings(),directory=managerDirectory(rows,members,bindings,dayAt());
 const actor={userId:'system:personnel-manager',name:'هم‌نفس',email:'',isAdmin:false,permissions:{read:[],write:[],eventStages:[]}};
 const at=new Date().toISOString(),changes=[];
 for(const row of eligible){
  const {roleId,candidates}=directory.options(row.data.memberId,row.data.managerBasisConfirmed?row.data.managerBasisRole||'':'');
  if(candidates.length!==1)continue;
  const managerId=candidates[0].id;
  directory.setManager(row.data.memberId,managerId);
  changes.push({...row,data:{...row.data,managerId,managerSource:'role',managerBasisRole:roleId,history:[...(row.data.history||[]),
   {mode:'personnel_manager',state:'active',at,actor:actor.userId,name:actor.name,notes:'تعیین مدیر مستقیم از روی نقش'}]}});
 }
 if(!changes.length)return rows;
 const op=crypto.randomUUID();
 await commitHr(actor,op,JSON.stringify(changes.map(row=>({id:row.id,managerId:row.data.managerId,roleId:row.data.managerBasisRole}))),rows,members,changes,'personnel_manager',[managerBindingGuard(db,op,bindings)]);
 return hrRows();
}

export async function syncPersonnelTasks(){
 if(trainingContext.getStore())return;
 const db=storage(),members=await leadMembers(),rows=await assignMissingManagers(await hrRows(),members);
 await syncStaffMissionTasks();
 const now=new Date().toISOString(),existing=(await db.prepare("SELECT * FROM duty_runs WHERE template_id='personnel'").all()).results as any[],wanted=new Set<string>();
 const entries=rows.flatMap(r=>responsible(r,rows,members).map(mid=>({r,mid,alert:null as any})));
 for(const alert of contractAlerts(rows))for(const m of members.filter(internal)){let p:any;try{p=accessPermissions(JSON.parse(m.permissions||'{}'))}catch{continue}if(p.personnelRoles?.includes('hr'))entries.push({r:rows.find(r=>r.id===alert.id),mid:m.id,alert});}
 for(const alert of childStudyAlerts(rows))for(const m of members.filter(internal)){let p:any;try{p=accessPermissions(JSON.parse(m.permissions||'{}'))}catch{continue}if(m.id===alert.memberId||p.personnelRoles?.includes('hr'))entries.push({r:rows.find(r=>r.id===alert.employeeId),mid:m.id,alert:{...alert,study:true}});}
 for(const {r,mid,alert} of entries){const id='personnel:'+r.id+':'+(alert?.study?'study:'+alert.childId+':':'')+mid;wanted.add(id);const old=existing.find(t=>t.id===id),data={personnelWorkflow:true,recordId:r.id,sourceSection:'personnel',sourceId:r.type==='hr_payroll'&&r.data.engine==='contract-v2'&&['payable','partial'].includes(r.data.state)?'payroll:'+r.data.periodId:r.id,title:alert?.study?'پیگیری گواهی تحصیلی · '+alert.name:alert?'پیگیری '+(alert.stage==='expired'?'قرارداد پایان‌یافته':'پایان قرارداد')+' · '+alert.name:r.data.kind==='field_work'?(mid===r.data.memberId?'ثبت '+(r.data.state==='field_running'?'پایان':'شروع')+' کار خارج شرکت':'بررسی کار خارج شرکت'):'بررسی پرونده پرسنلی',instructions:alert?.study?'مدرک اشتغال به تحصیل فرزند پس از ۱۸ سالگی، هر شش ماه در درخواست خانوادگی پرونده ارسال و توسط اداری تأیید شود.':alert?'قرارداد را تمدید یا با ثبت دلیل تعیین تکلیف کنید. پایان قرارداد دسترسی شخص را تغییر نمی‌دهد.':'تصمیم و مدارک را در پرتال پرسنلی بررسی کنید.',evidence:'text',remindHours:24,escalateHours:48,stage:alert?.study?'study:'+alert.stage+':'+alert.due:alert?'contract:'+alert.stage:r.data.state,history:old?JSON.parse(old.data).history||[]:[]},due=(alert?.study?alert.due:alert?alert.end:r.data.due||addDay(r.created.slice(0,10),2))+'T16:00:00+03:30';if(old&&old.state==='open'&&JSON.parse(old.data).stage===data.stage)continue;const op=crypto.randomUUID();await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'hr_task','{}','scheduler',?,CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?) AND COALESCE((SELECT revision FROM duty_runs WHERE id=?),0)=? THEN 1 ELSE 0 END)").bind(op,now,r.id,r.revision,id,old?.revision||0),leadMemberGuard(db,op,members),old?db.prepare("UPDATE duty_runs SET state='open',data=?,due=?,revision=revision+1,updated=? WHERE id=?").bind(JSON.stringify(data),due,now,id):db.prepare("INSERT INTO duty_runs(id,template_id,period,assignee,supervisor,due,state,data,revision,created,updated) VALUES(?,'personnel',?,?,'@admin',?,'open',?,1,?,?)").bind(id,r.id,mid,due,JSON.stringify(data),now,now),notice(id,mid,'hr:'+r.revision+':'+data.stage,alert?data.title:'درخواست پرسنلی منتظر بررسی شماست.',now)]);}
 for(const t of existing.filter(t=>t.id.startsWith('personnel:identity:')&&t.state==='open')){
  const row=rows.find(r=>r.type==='hr_employee'&&r.id===JSON.parse(t.data).recordId&&r.data.memberId===t.assignee&&r.data.state==='active');
  if(row){const status=personnelDocumentStatus(rows,row.id,dayAt());if(!status.familyUnknown&&status.action.length)wanted.add(t.id)}
 }
 for(const t of existing.filter(t=>!wanted.has(t.id)&&['open','blocked','submitted'].includes(t.state))){const r=rows.find(r=>r.id===JSON.parse(t.data).recordId),op=crypto.randomUUID();await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'hr_task_retire','{}','scheduler',?,CASE WHEN COALESCE((SELECT revision FROM flow_entities WHERE id=?),0)=? AND EXISTS(SELECT 1 FROM duty_runs WHERE id=? AND revision=?) THEN 1 ELSE 0 END)").bind(op,now,JSON.parse(t.data).recordId,r?.revision||0,t.id,t.revision),leadMemberGuard(db,op,members),db.prepare("UPDATE duty_runs SET state='completed',revision=revision+1,updated=? WHERE id=?").bind(now,t.id)]);}
}
