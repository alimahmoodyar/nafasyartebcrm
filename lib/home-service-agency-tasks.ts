import {storage} from './storage';
import {storedAccessPermissions,type Session} from './permissions';
import type {ProfileWork} from './role-profiles';
import {agencyAccess} from './home-service-agency-access';
import {dayAt,addDay} from './duties';

const label=(name:string)=>'تأیید پروندهٔ نمایندگی · '+name;
const prefix='home-agency-approval:';
const target=(id:string)=>'service-agency:id/'+id;

export function homeAgencyApprovalWork(user:Session,rows:{id:string;type:string;data:any}[]):ProfileWork[]{
 if(!agencyAccess(user).manager)return [];
 return rows.filter(r=>r.type==='as_agent'&&r.data.domain==='home'&&r.data.onboarding?.state==='pending').map(r=>({
  id:prefix+r.id,title:label(r.data.name),section:'after-sales',target:target(r.id),sourceId:r.id,state:'pending'
 }));
}

export async function syncHomeAgencyApprovals(){
 const db=storage(),pending=(await db.prepare("SELECT id,data,revision,updated FROM flow_entities WHERE type='as_agent' AND json_extract(data,'$.domain')='home' AND json_extract(data,'$.onboarding.state')='pending'").all()).results;
 if(!pending.length)return;
 const rows=(await db.prepare("SELECT id,permissions FROM app_members WHERE status='active' AND json_extract(permissions,'$.serviceRoles') IS NOT NULL").all()).results;
 const managers=rows.filter(row=>agencyAccess({userId:String(row.id),name:'',email:'',isAdmin:false,permissions:storedAccessPermissions(String(row.permissions))}).manager);
 const now=new Date().toISOString(),writes:D1PreparedStatement[]=[];
 for(const row of pending){
  const agency=JSON.parse(String(row.data)),template=prefix+row.id,due=addDay(dayAt(new Date(String(row.updated))),1)+'T20:29:00Z';
  const data=JSON.stringify({title:label(agency.name),instructions:'پرونده را در بخش نمایندگی‌ها بررسی کنید.',sourceSection:'after-sales',sourceId:target(String(row.id)),
   serviceWorkflow:true,homeAgencyApproval:true,serviceDomain:'home',serviceAgentId:row.id,workflowRole:'manager',evidence:'text'});
  for(const manager of managers){
   if(manager.id===agency.onboarding.submittedBy)continue;
   writes.push(db.prepare(`INSERT INTO duty_runs(id,template_id,period,assignee,supervisor,due,state,data,revision,created,updated)
    SELECT ?,?,'workflow',?,NULL,?,'open',?,1,?,? WHERE EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)
    ON CONFLICT(id) DO UPDATE SET state='open',due=excluded.due,data=excluded.data,revision=duty_runs.revision+1,updated=excluded.updated
    WHERE duty_runs.state IN ('completed','cancelled')`).bind(template+':'+manager.id,template,manager.id,due,data,now,now,row.id,row.revision));
  }
 }
 for(let i=0;i<writes.length;i+=40)await db.batch(writes.slice(i,i+40));
}
