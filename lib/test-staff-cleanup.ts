import {AccessError} from './authorization';
import {personnelStaff} from './personnel-profile';
import {storedAccessPermissions} from './permissions';
import {trainingContext} from './training-context';

const action='cleanup_test_staff';
const profileType='staff_test_archive';
const optionalChecks={
 accounting_journals:"actor IN (SELECT value FROM identities) OR reviewer IN (SELECT value FROM identities)",
 economic_events:"actor IN (SELECT value FROM identities)",
 personal_reminders:"owner IN (SELECT value FROM identities) OR CASE WHEN json_valid(data) THEN json_extract(data,'$.linkId') IN (SELECT id FROM profiles) ELSE EXISTS(SELECT 1 FROM refs WHERE instr(data,refs.value)>0) END",
} as const;
const optionalTables=Object.keys(optionalChecks) as (keyof typeof optionalChecks)[];
const dependencies:Record<string,string>={
 flow:'پرونده یا گردش کاری وابسته',hr_contract:'قرارداد پرسنلی',hr_document:'مدرک پرسنلی',hr_assignment:'تخصیص برنامهٔ کاری',hr_request:'درخواست پرسنلی',hr_payroll:'فیش حقوقی',
 records:'شناسنامهٔ ثبت‌شده در سامانه',operations:'سابقهٔ انجام عملیات',duties:'وظیفهٔ تخصیص‌یافته',production:'سفارش تولید',quality:'گزارش کنترل کیفیت',service:'سابقهٔ خدمات',
 accounting_journals:'سند حسابداری',economic_events:'رویداد مالی',personal_reminders:'یادآوری شخصی',
};
const installedModules="SELECT name FROM sqlite_master WHERE type='table' AND name IN ('"+optionalTables.join("','")+"')";
const memberIdFrom=(column:string)=>`CASE WHEN json_valid(${column}) THEN json_extract(${column},'$.memberId') END`;
function mentionsReference(column:string){
 return `CASE WHEN json_valid(${column}) THEN EXISTS(
   SELECT 1 FROM json_tree(${column}) j
   WHERE (j.type='text' AND j.value IN (SELECT value FROM refs)) OR j.key IN (SELECT value FROM refs)
 ) ELSE EXISTS(SELECT 1 FROM refs WHERE instr(${column},refs.value)>0) END`;
}

export async function testStaffWasCleaned(db:D1Database,id:string){
 return !!await db.prepare("SELECT 1 FROM access_audit WHERE target=? AND action IN (?,'cleanup_test_sales_rep') LIMIT 1").bind(id,action).first();
}

export class StaffHistoryDependency extends AccessError{}
export async function testStaffCleanup(db:D1Database,member:any,subject:string|null,actor:string,now:string,keepHistory=false){
 if(trainingContext.getStore())throw new AccessError('پاک‌سازی حساب‌های قدیمی فقط در محیط اصلی در دسترس است.',403);
 if(!personnelStaff({...member,status:'active'}))throw new AccessError('پاک‌سازی آزمایشی فقط برای حساب کارکنان داخلی در دسترس است.',400);
 const references=JSON.stringify([...new Set([member.id,'local:'+member.id,subject].filter(Boolean))]);
 const installed=new Set((await db.prepare(installedModules).all<{name:string}>()).results.map(row=>row.name));
 const moduleChecks=optionalTables.filter(table=>installed.has(table)).map(table=>`(SELECT '${table}' FROM ${table} WHERE ${optionalChecks[table]} LIMIT 1),`).join('\n');
 const query=`
 WITH identities(value) AS (SELECT value FROM json_each(?)),
 profiles AS (
   SELECT id FROM flow_entities WHERE type='hr_employee' AND ${memberIdFrom('data')}=?
 ),
 refs(value) AS (SELECT value FROM identities UNION SELECT id FROM profiles)
 SELECT coalesce(
   (SELECT 'multiple' FROM profiles LIMIT 1 OFFSET 1),
   (SELECT coalesce(nullif(f.type,''),'flow') FROM flow_entities f
     WHERE f.id NOT IN (SELECT id FROM profiles)
       AND f.type NOT IN ('personnel_code','personnel_code_claim','personnel_code_sequence')
       AND NOT (f.type IN ('member_contact','member_role_assignment') AND coalesce(${memberIdFrom('f.data')},'')=?)
       AND ${mentionsReference('f.data')} LIMIT 1),
   (SELECT 'records' FROM records r WHERE ${mentionsReference('r.payload')} LIMIT 1),
   (SELECT 'operations' FROM inventory_operations WHERE actor IN (SELECT value FROM identities)
      AND NOT (kind='member_contact_update' AND coalesce(${memberIdFrom('payload')},'')=?) LIMIT 1),
   (SELECT 'duties' FROM duty_runs WHERE assignee IN (SELECT value FROM identities) LIMIT 1),
   (SELECT 'production' FROM production_orders WHERE actor IN (SELECT value FROM identities) OR operator IN (SELECT value FROM identities) LIMIT 1),
   (SELECT 'quality' FROM quality_reports WHERE created_by IN (SELECT value FROM identities) LIMIT 1),
   (SELECT 'service' FROM service_ledger WHERE actor IN (SELECT value FROM identities) LIMIT 1),
     ${moduleChecks}
   '') AS blocker`;
 const args=[references,member.id,member.id,member.id];
 // Archiving the directory entry keeps the original dossier available to all its references.
 const check=keepHistory?`SELECT CASE WHEN count(*)>1 THEN 'multiple' ELSE '' END FROM flow_entities WHERE type='hr_employee' AND ${memberIdFrom('data')}=?`:query;
 const bindings=keepHistory?[member.id]:args;
 const result=await db.prepare(`SELECT (${check}) AS blocker`).bind(...bindings).first<{blocker:string}>();
 if(!result)throw new Error('Staff cleanup dependency check returned no result');
 if(result?.blocker==='multiple')throw new AccessError('بیش از یک پرونده به این حساب وصل است. ابتدا اتصال پرونده‌ها را بررسی کنید.',409);
 if(result.blocker)throw new StaffHistoryDependency('این حساب به «'+(dependencies[result.blocker]??dependencies.flow)+'» متصل است.',409);
 const op=crypto.randomUUID();
 return [
  db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)").bind(op,action,JSON.stringify({memberId:member.id}),actor,now),
  db.prepare(`UPDATE inventory_operations SET guard=CASE WHEN (${check})='' AND NOT EXISTS(SELECT name FROM (${installedModules}) EXCEPT SELECT value FROM json_each(?)) AND EXISTS(SELECT 1 FROM app_members WHERE id=? AND revision=? AND status=?) THEN guard ELSE 0 END WHERE id=?`).bind(...bindings,JSON.stringify([...installed]),member.id,member.revision,member.status,op),
  keepHistory?db.prepare(`UPDATE flow_entities SET data=json_set(data,'$.testAccountArchivedAt',?),revision=revision+1,updated=? WHERE type='hr_employee' AND ${memberIdFrom('data')}=?`).bind(now,now,member.id):
   db.prepare(`UPDATE flow_entities SET type=?,revision=revision+1,updated=? WHERE type='hr_employee' AND ${memberIdFrom('data')}=?`).bind(profileType,now,member.id),
  db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(op,actor,member.id,action,JSON.stringify({memberId:member.id,keepHistory}),now),
 ];
}


export async function testSalesRepCleanup(db:D1Database,member:any,actor:string,now:string){
 const p=storedAccessPermissions(member.permissions),agent=p.salesAgentId;
 if(trainingContext.getStore()||!agent||p.serviceAgentId||p.hospitalCenterId||p.roleAssignment?.roles.some(role=>role!=='sales_agent')||
    p.salesRoles?.some(role=>role!=='agent')||Object.entries(p).some(([key,value])=>key!=='salesRoles'&&Array.isArray(value)&&value.length>0)||p.finance&&p.finance!=='none')
  throw new AccessError('این گزینه برای حساب اختصاصی نماینده فروش آزمایشی است.',400);
 const guard=`EXISTS(SELECT 1 FROM app_members WHERE id=? AND revision=? AND status=?)
  AND EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='sales_agent')
  AND NOT EXISTS(SELECT 1 FROM app_members WHERE id<>? AND status<>'deleted' AND
   (json_extract(permissions,'$.salesAgentId')=? OR json_extract(permissions,'$.roleAssignment.salesAgentId')=?))`;
 const args=[member.id,member.revision,member.status,agent,member.id,agent,agent];
 if(!(await db.prepare('SELECT 1 WHERE '+guard).bind(...args).first()))
  throw new AccessError('پروندهٔ فروش پیدا نشد یا حساب فعال دیگری به آن وصل است.',409);
 const id=crypto.randomUUID();
 // Follow ownership links only. Shared reports may mention several agents.
 const owned=`WITH RECURSIVE owned(id) AS (
  VALUES(?) UNION
  SELECT f.id FROM owned parent JOIN flow_entities f
   ON f.type IN ('sales_order','sales_contract','sales_invoice','sales_payment','sales_proforma_document',
     'sales_alert','sales_contact','sales_lead','sales_lead_activity','sales_rep_application','sales_file',
     'sales_case','sales_return','sales_custody_item','sales_opening','sales_reward','sales_commission_settlement',
     'agency_contract','sale','sales_return_line','sales_allocation','sales_lead_task','representative_identity_file')
   AND parent.id IN (f.data->>'$.agentId',f.data->>'$.salesAgentId',f.data->>'$.representativeId',
     f.data->>'$.orderId',f.data->>'$.salesOrderId',f.data->>'$.contractId',f.data->>'$.invoiceId',
     f.data->>'$.leadId',f.data->>'$.sourceId',f.data->>'$.returnId',f.data->>'$.saleId')
 ) SELECT json_group_array(id) FROM owned`;
 const targets="SELECT value FROM inventory_operations op,json_each(op.payload,'$.records') WHERE op.id=?";
 const task=`(data->>'$.salesAgentId'=? OR data->>'$.sourceId' IN (${targets}) OR data->>'$.salesAlertId' IN (${targets}))`;
 return [
  db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'cleanup_test_sales_rep',
   json_object('agentId',?,'memberId',?,'records',json((${owned}))),?,?,CASE WHEN ${guard} THEN 1 ELSE 0 END)`).bind(id,agent,member.id,agent,actor,now,...args),
  db.prepare(`UPDATE duty_notices SET read_at=? WHERE read_at IS NULL AND task_id IN (SELECT id FROM duty_runs WHERE ${task})`).bind(now,agent,id,id),
  db.prepare(`UPDATE duty_runs SET state='cancelled',revision=revision+1,updated=? WHERE state NOT IN ('completed','cancelled') AND ${task}`).bind(now,agent,id,id),
  db.prepare(`UPDATE flow_entities SET data=json_set(data,'$.state','finished','$.saleId',NULL),revision=revision+1,updated=?
   WHERE type='build' AND data->>'$.state'='reserved' AND data->>'$.saleId' IN
   (SELECT id FROM flow_entities WHERE type='sale' AND id IN (${targets}))
   AND EXISTS(SELECT 1 FROM inventory_balances b WHERE b.item_id=flow_entities.id AND b.warehouse='finished' AND b.quantity=1000)`).bind(now,id),
  db.prepare(`UPDATE flow_entities SET type='test_archive_'||type,revision=revision+1,updated=? WHERE id<>? AND id IN (${targets})`).bind(now,agent,id),
  db.prepare("UPDATE flow_entities SET type='sales_agent_test_archive',data=json_set(data,'$.active',json('false')),revision=revision+1,updated=? WHERE id=? AND type='sales_agent'").bind(now,agent),
  db.prepare("UPDATE flow_entities SET id='archived:'||?||':'||id,type='representative_party_archive',revision=revision+1,updated=? WHERE type='representative_party_scope' AND id LIKE '%:sales' AND json_extract(data,'$.agentId')=?").bind(id,now,agent),
  db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'cleanup_test_sales_rep',?,?)").bind(id,actor,member.id,JSON.stringify({agentId:agent}),now)
 ];
}
