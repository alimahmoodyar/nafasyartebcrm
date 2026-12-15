import {staffInitialCredentials} from '@/lib/staff-account';
import {accountPersonnelLink,personnelAccountLinkPlan} from '@/lib/personnel-account-link';
import {StaffHistoryDependency,testSalesRepCleanup,testStaffCleanup,testStaffWasCleaned} from '@/lib/test-staff-cleanup';
import {hrRows} from '@/lib/personnel';
import {personnelBaseApproved} from '@/lib/personnel-documents';
import {requiredPersonnel} from '@/lib/personnel-employment';
import {materialWarehouses,warehouseProfilePermissions,warehouseResponsibilityGuards} from '@/lib/material-warehouses';
import {syncMaterialTasks} from '@/lib/material-tasks';
import {storedAccessPermissions} from '@/lib/permissions';
import {mcpActor} from '@/lib/mcp/context';
import {representativeIdentity} from '@/lib/representative-account';
import {username,password,hashPassword,digest} from "@/lib/password-auth";
import {env} from "cloudflare:workers";
import {storage} from "@/lib/storage";
import {requireAdmin, checkOrigin, accessResponse, AccessError} from "@/lib/authorization";
import {validatePermissions} from "@/lib/permissions";
import {personnelStaff,personnelProfileStatements} from "@/lib/personnel-profile";
import {contactPatch,memberContactsForAccounts,memberContactAdminContext,memberContactGuards,contactRevisionGuard,memberContactWrite} from '@/lib/member-contact';

function present(row: any) {return {...row,canDelete:!row.protected,email:row.username?"":row.email, userId: row.subject, permissions: storedAccessPermissions(row.permissions)};}
function payload(value: any) {
  if (!value || typeof value !== "object") throw new Error("اطلاعات حساب معتبر نیست.");
  const email = typeof value.email === "string" ? value.email.trim().toLowerCase() : "";
  const name = typeof value.name === "string" ? value.name.trim() : "";
  const unit = typeof value.unit === "string" && value.unit.trim() ? value.unit.trim() : "کارکنان";
  if (unit === "بازرگانی") throw new Error("زیرمجموعه بازرگانی را انتخاب کنید: داخلی یا خارجی.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !name || name.length > 100 || unit.length > 100) throw new Error("نام و ایمیل معتبر را وارد کنید.");
  if (email === env.TRACE_OWNER_EMAIL?.trim().toLowerCase()) throw new Error("حساب مدیر اصلی از این بخش قابل تغییر نیست.");
  if (!["active", "disabled"].includes(value.status)) throw new Error("وضعیت حساب معتبر نیست.");
  return {email, name, unit, status: value.status, permissions: JSON.stringify(validatePermissions(value.permissions))};
}
async function checkServiceAgent(permissions:string){const p=JSON.parse(permissions);if(p.salesAgentId){const row:any=await storage().prepare("SELECT data FROM flow_entities WHERE id=? AND type='sales_agent'").bind(p.salesAgentId).first();if(!row||!JSON.parse(row.data).active)throw new Error('نماینده فروش فعال انتخاب کنید.');}if(p.serviceAgentId){const row:any=await storage().prepare("SELECT data FROM flow_entities WHERE id=? AND type='as_agent'").bind(p.serviceAgentId).first();if(!row||!JSON.parse(row.data).active||p.serviceDomains.length!==1||p.serviceDomains[0]!==JSON.parse(row.data).domain)throw new Error('نماینده فعال و حوزه منطبق را انتخاب کنید.');}}
function failure(error: unknown, identity: 'username' | 'email' | 'both' = 'both') {
  console.error(error);
  const denied = accessResponse(error); if (denied) return denied;
  const message = error instanceof Error ? error.message : "";
  if(/inventory_operation_guard/.test(message))return conflict();
  if (/UNIQUE/.test(message)) {
    const errorText = identity === 'username' ? 'این نام کاربری قبلاً تعریف شده است.' : identity === 'email' ? 'این ایمیل قبلاً تعریف شده است.' : 'این ایمیل یا نام کاربری قبلاً تعریف شده است.';
    return Response.json({error: errorText}, {status: 409});
  }
  return Response.json({error: /D1|SQLITE|Database/.test(message) ? "ذخیره حساب انجام نشد؛ دوباره تلاش کنید." : message || "درخواست معتبر نیست."}, {status: /D1|SQLITE|Database/.test(message) ? 503 : 400});
}
function checkAccount(request:Request,actor:{userId:string}) {
  const expected=request.headers.get('x-assistant-account');
  if(expected&&expected!==actor.userId)throw new AccessError('حساب ورود تغییر کرده است؛ صفحه را تازه کنید.',409);
}
async function protectedAccount(row:any,actor:{userId:string}) {
  const identities=(await storage().prepare("SELECT subject FROM app_identity WHERE id IN ('owner','local_admin')").all()).results as {subject:string}[];
  return actor.userId==='local:'+row.id || (!!row.subject&&row.subject===actor.userId) || row.email===env.TRACE_OWNER_EMAIL?.trim().toLowerCase() || identities.some(i=>i.subject===row.id||(!!row.subject&&i.subject===row.subject));
}
const conflict=()=>Response.json({error:'حساب توسط فرد دیگری تغییر کرده است؛ فهرست را تازه کنید.',code:'STALE_ACCOUNT'},{status:409});
// Login credentials are intentionally destroyed on deletion. Recover only display/login hints,
// never a password, from the last trusted account audit. Old installations may retain the login.
async function archivedIdentity(row:any) {
  const db=storage(),credential:any=await db.prepare('SELECT username FROM password_accounts WHERE member_id=?').bind(row.id).first();
  const audits=(await db.prepare("SELECT before,after FROM access_audit WHERE target=? AND action IN ('create_member','update_member','delete_member','restore_member','automatic_representative_account') ORDER BY at DESC,rowid DESC").bind(row.id).all()).results as any[];
  let login=credential?.username&&!credential.username.startsWith('@deleted:')?credential.username:'';
  let email=row.email?.endsWith('@deleted.invalid')?'':row.email,subject=row.subject||null;
  for(const audit of audits)for(const raw of [audit.after,audit.before]){
    let d:any;try{d=JSON.parse(raw||'null')}catch{continue}if(!d||typeof d!=='object')continue;
    if(!login&&typeof d.username==='string'&&!d.username.startsWith('@deleted:'))login=d.username;
    if(!email&&typeof d.email==='string'&&!d.email.endsWith('@deleted.invalid'))email=d.email;
    if(!subject&&typeof d.subject==='string')subject=d.subject;
  }
  return {localAccount:!!credential,username:login,email:credential?'':email||'',subject};
}
async function restoreAccount(body:any,actor:{userId:string}) {
  if(body.confirmed!==true)throw new AccessError('بازیابی حساب به تأیید صریح شما نیاز دارد.',400);
  if(typeof body.id!=='string'||!Number.isSafeInteger(body.revision)||body.revision<1)throw new AccessError('شناسه و نسخه حساب معتبر لازم است.',400);
  const db=storage(),old=await db.prepare('SELECT * FROM app_members WHERE id=?').bind(body.id).first<any>();
  if(!old)throw new AccessError('حساب یافت نشد.',404);
  if(old.status!=='deleted'||old.revision!==body.revision||body.accountName!==old.name)return Response.json({error:'وضعیت حساب تغییر کرده است؛ فهرست حذف‌شده‌ها را تازه کنید.',code:'STALE_ACCOUNT'},{status:409});
  if(await protectedAccount(old,actor))throw new AccessError('حساب مدیر اصلی یا حساب جاری از این مسیر قابل بازیابی نیست.',403);
  if(await testStaffWasCleaned(db,old.id))throw new AccessError('این حساب آزمایشی همراه پرونده بایگانی شده است.',409);
  const identity=await archivedIdentity(old),login=identity.localAccount?username(body.username):null;
  const passwordHash=identity.localAccount?await hashPassword(password(body.password)):null;
  const data=payload({...old,status:'active',permissions:storedAccessPermissions(old.permissions),email:identity.localAccount?crypto.randomUUID()+'@local.invalid':identity.email||body.email});
  await checkServiceAgent(data.permissions);
  const now=new Date().toISOString(),auditId=crypto.randomUUID(),operationId=crypto.randomUUID(),subject=identity.localAccount?null:identity.subject;
  const warehouseGuards=await warehouseResponsibilityGuards(data.permissions,operationId);
  const next={...old,...data,subject,username:login||undefined,updated:now,revision:old.revision+1};
  const gate='EXISTS(SELECT 1 FROM access_audit WHERE id=?)';
  try {
    await db.batch([
      db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(operationId,'restore_member',JSON.stringify({memberId:old.id}),actor.userId,now),
      db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM app_members WHERE id=? AND revision=? AND status='deleted') THEN guard ELSE 0 END WHERE id=?").bind(old.id,old.revision,operationId),
      ...warehouseGuards,
      db.prepare("INSERT INTO access_audit(id,actor,target,action,before,after,at) SELECT ?,?,?,?,?,?,? FROM app_members WHERE id=? AND revision=? AND status='deleted'").bind(auditId,actor.userId,old.id,'restore_member',JSON.stringify(old),JSON.stringify(next),now,old.id,old.revision),
      db.prepare('UPDATE app_members SET email=?,subject=?,status=?,permissions=?,updated=?,revision=revision+1 WHERE id=? AND '+gate).bind(data.email,subject,'active',data.permissions,now,old.id,auditId),
      ...(login?[db.prepare('UPDATE password_accounts SET username=?,password_hash=?,password_ciphertext=NULL,version=version+1 WHERE member_id=? AND '+gate).bind(login,passwordHash,old.id,auditId)]:[]),
      db.prepare('DELETE FROM password_sessions WHERE member_id=? AND '+gate).bind(old.id,auditId),
      db.prepare('UPDATE mcp_tokens SET revoked=1 WHERE (subject=? OR subject=?) AND '+gate).bind('local:'+old.id,identity.subject||'local:'+old.id,auditId),
      db.prepare('DELETE FROM mcp_streams WHERE token_id IN (SELECT id FROM mcp_tokens WHERE subject=? OR subject=?) AND '+gate).bind('local:'+old.id,identity.subject||'local:'+old.id,auditId),
      db.prepare('DELETE FROM role_preview_sessions WHERE member_id=? AND '+gate).bind(old.id,auditId),
    ]);
  }catch(error){if(/UNIQUE/.test(String(error)))return Response.json({error:login?'این نام کاربری اکنون متعلق به حساب دیگری است؛ نام دیگری انتخاب کنید.':'این ایمیل اکنون متعلق به حساب دیگری است؛ ابتدا تداخل حساب‌ها را بررسی کنید.',code:'LOGIN_CONFLICT'},{status:409});throw error;}
  try{await syncMaterialTasks()}catch{}
  const contact=(await memberContactsForAccounts([old.id]))[0];
  return Response.json({restored:true,member:present({...next,personnelLink:accountPersonnelLink(next,await hrRows()),permissions:JSON.stringify(warehouseProfilePermissions(next,await materialWarehouses())),mobile:contact.mobile,contactEmail:contact.contactEmail,contactRevision:contact.revision,protected:false})});
}
async function linkExistingPersonnel(body:any,actor:any){
  const allowed=['mode','requestId','id','revision','accountName','personnelId','personnelRevision','personnelName','contactRevision','reason','confirmed'];
  if(!body||Object.keys(body).some(k=>!allowed.includes(k))||body.confirmed!==true)throw new AccessError('اطلاعات اتصال و تأیید صریح دو هویت لازم است.',400);
  if(typeof body.requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.requestId)||typeof body.id!=='string'||typeof body.personnelId!=='string'||!Number.isSafeInteger(body.revision)||body.revision<1||!Number.isSafeInteger(body.personnelRevision)||body.personnelRevision<1||!Number.isSafeInteger(body.contactRevision)||body.contactRevision<0||typeof body.reason!=='string'||!body.reason.trim()||body.reason.length>4000)throw new AccessError('شناسه، نسخه حساب و پرونده و دلیل اتصال لازم است.',400);
  const db=storage(),scope=await memberContactAdminContext(actor),signature=JSON.stringify({id:body.id,revision:body.revision,accountName:body.accountName,personnelId:body.personnelId,personnelRevision:body.personnelRevision,personnelName:body.personnelName,contactRevision:body.contactRevision,reason:body.reason.trim()});
  const prior:any=await db.prepare('SELECT kind,actor,payload FROM inventory_operations WHERE id=?').bind(body.requestId).first();
  if(prior){if(prior.kind!=='link_personnel_account'||prior.actor!==actor.userId||prior.payload!==signature)throw new AccessError('شناسه عملیات قبلاً با اطلاعات دیگری استفاده شده است.',409);return Response.json({linked:true,repeated:true,personnelId:body.personnelId});}
  const old:any=await db.prepare('SELECT m.*,a.username FROM app_members m LEFT JOIN password_accounts a ON a.member_id=m.id WHERE m.id=?').bind(body.id).first();if(!old||old.status==='deleted')throw new AccessError('ابتدا حساب حذف‌شده را بازیابی کنید؛ حساب موجود و حذف‌نشده لازم است.',404);
  const rows=await hrRows(),profile=rows.find(r=>r.id===body.personnelId&&r.type==='hr_employee');
  if(!profile)throw new AccessError('پرونده پرسنلی یافت نشد.',404);
  if(old.revision!==body.revision||old.name!==body.accountName||profile.revision!==body.personnelRevision||profile.data.name!==body.personnelName)return conflict();
  const contact=(await memberContactsForAccounts([old.id]))[0];if(contact.revision!==body.contactRevision)return conflict();
  const now=new Date().toISOString(),plan=personnelAccountLinkPlan(rows,scope.members,old,profile,actor,body.reason.trim(),now),nextContact=contactPatch({mobile:profile.data.mobile},contact);
  const externalGuard="NOT EXISTS(SELECT 1 FROM flow_entities f,json_tree(CASE WHEN json_valid(f.data) THEN f.data ELSE '{}' END) j WHERE f.type NOT GLOB 'hr_*' AND (j.value=? OR j.key=?))";
  if(!await db.prepare('SELECT 1 AS valid WHERE '+externalGuard).bind(plan.from,plan.from).first())throw new AccessError('شناسه موقت در بخش دیگری سابقه دارد؛ پیش از اتصال باید ارتباط آن بررسی شود.',409);
  const next={...old,name:profile.data.name,updated:now,revision:old.revision+1};
  await db.batch([
    db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(body.requestId,'link_personnel_account',signature,actor.userId,now),
    ...memberContactGuards(db,body.requestId,scope),contactRevisionGuard(db,body.requestId,old.id,contact.revision),
    db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM app_members WHERE id=? AND revision=? AND status!='deleted') AND (SELECT COUNT(*) FROM flow_entities WHERE type GLOB 'hr_*')=? AND (SELECT COALESCE(SUM(revision),0) FROM flow_entities WHERE type GLOB 'hr_*')=? AND "+externalGuard+' THEN guard ELSE 0 END WHERE id=?').bind(old.id,old.revision,rows.length,rows.reduce((n,r)=>n+r.revision,0),plan.from,plan.from,body.requestId),
    ...plan.changes.map(r=>db.prepare('UPDATE flow_entities SET type=?,data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(r.type,JSON.stringify(r.data),now,r.id,r.revision)),
    db.prepare('UPDATE app_members SET name=?,updated=?,revision=revision+1 WHERE id=? AND revision=?').bind(next.name,now,old.id,old.revision),
    memberContactWrite(db,old.id,nextContact,now),
    db.prepare('INSERT INTO access_audit(id,actor,target,action,before,after,at) VALUES(?,?,?,?,?,?,?)').bind(body.requestId,actor.userId,profile.id,'link_personnel_account',JSON.stringify({member:{id:old.id,name:old.name,revision:old.revision},contact,records:plan.changes.map(r=>rows.find(x=>x.id===r.id))}),JSON.stringify({member:{id:old.id,name:next.name,revision:next.revision},personnelId:profile.id,previousMemberId:plan.from,reason:body.reason.trim(),previousBaseId:plan.previousBaseId,records:plan.changes.map(r=>({id:r.id,type:r.type,revision:r.revision+1}))}),now),
  ]);
  const linkedRows=rows.map(r=>{const changed=plan.changes.find(c=>c.id===r.id);return changed?{...changed,revision:r.revision+1}:r;});
  try{await syncMaterialTasks()}catch{}
  return Response.json({linked:true,personnelId:profile.id,member:present({...next,permissions:JSON.stringify(warehouseProfilePermissions(next,await materialWarehouses())),...nextContact,contactRevision:contact.revision+1,protected:await protectedAccount(next,actor),personnelLink:accountPersonnelLink(next,linkedRows)})});
}
export async function GET(request?:Request) {
  try {
    const actor=await requireAdmin();
    await memberContactAdminContext(actor);
    if(request&&new URL(request.url).searchParams.get('view')==='sales-profiles'){
      checkAccount(request,actor);
      if(actor.profileReview)throw new AccessError('فقط در حساب مدیر سامانه در دسترس است.',403);
      const params=new URL(request.url).searchParams;
      const page=Number(params.get('page')||1),q=(params.get('q')||'').trim();
      if(!Number.isSafeInteger(page)||page<1||page>100000||q.length>80)throw new AccessError('فیلتر نامعتبر است.',400);
      // Page the dossiers before joining accounts. No credentials or contact fields leave storage.
      const rows=await storage().prepare(`WITH buyers AS (
        SELECT id,revision AS buyerRevision,json_extract(data,'$.name') AS title,COALESCE(json_extract(data,'$.kind'),'representative') AS kind,
          json_extract(data,'$.active') AS active,json_extract(data,'$.profileEnrollment.state') AS stage,
          json_extract(data,'$.province') AS province,json_extract(data,'$.city') AS city
        FROM flow_entities WHERE type='sales_agent' AND json_extract(data,'$.profileTestOwner') IS NULL
          AND COALESCE(json_extract(data,'$.kind'),'representative') IN ('representative','reseller','branch')
          AND (?='' OR instr(lower(json_extract(data,'$.name')),lower(?))>0)
        ORDER BY title,id LIMIT 21 OFFSET ?
      ), accounts AS (
        SELECT m.id,COALESCE(json_extract(m.permissions,'$.salesAgentId'),json_extract(m.permissions,'$.roleAssignment.salesAgentId')) AS buyer,
          m.status,p.member_id AS login,p.must_change,p.password_changed_at,m.revision AS rev,p.version AS ver,
          (json_extract(m.permissions,'$.salesRoles')='["agent"]' AND COALESCE(json_extract(m.permissions,'$.serviceAgentId'),'')='') AS singleRole
        FROM app_members m LEFT JOIN password_accounts p ON p.member_id=m.id WHERE m.status!='deleted'
      )
      SELECT b.*,max(a.id) AS mid,max(a.rev) AS rev,max(a.ver) AS ver,max(a.singleRole) AS singleRole,count(a.id) AS linked,count(a.login) AS logins,
        max(a.status) AS status,max(a.must_change) AS needsChange,
        max(CASE WHEN a.login IS NOT NULL AND a.password_changed_at IS NULL AND a.must_change=1 AND EXISTS(
          SELECT 1 FROM access_audit x WHERE x.target=a.id AND x.action='automatic_representative_account'
        ) THEN 1 ELSE 0 END) AS initialLogin
      FROM buyers b LEFT JOIN accounts a ON a.buyer=b.id GROUP BY b.id ORDER BY b.title,b.id`)
        .bind(q,q,(page-1)*20).all();
      const safeRows=await Promise.all(rows.results.slice(0,20).map(async({mid,rev,ver,buyerRevision,singleRole,...b}:any)=>({
        ...b,resetKey:b.initialLogin&&b.linked===1&&b.status==='active'&&b.active&&singleRole&&b.kind==='representative'
          &&!['pending','returned'].includes(b.stage)?await resetKey(mid,rev,ver,buyerRevision):undefined
      })));
      return Response.json({rows:safeRows,more:rows.results.length>20},{headers:{'Cache-Control':'private, no-store'}});
    }
    const personnelRows=await hrRows();
    const result=await storage().prepare("SELECT m.*,a.username FROM app_members m LEFT JOIN password_accounts a ON a.member_id=m.id WHERE m.status!='deleted' ORDER BY m.created DESC").all();
    const deletedRows=(await storage().prepare("SELECT m.*,EXISTS(SELECT 1 FROM access_audit a WHERE a.target=m.id AND a.action IN ('cleanup_test_staff','cleanup_test_sales_rep')) AS testCleaned FROM app_members m WHERE status='deleted' ORDER BY updated DESC,id").all()).results;
    const deletedMembers=await Promise.all(deletedRows.map(async(row:any)=>{const identity=await archivedIdentity(row);return {id:row.id,name:row.name,unit:row.unit,status:'deleted',revision:row.revision,deletedAt:row.updated,localAccount:identity.localAccount,username:identity.username,email:identity.email,permissions:storedAccessPermissions(row.permissions),testCleaned:!!row.testCleaned};}));
    const warehouses=await materialWarehouses();
    const contacts=await memberContactsForAccounts(result.results.map((row:any)=>row.id));
    const personnelCandidates=(await storage().prepare("SELECT e.id,e.revision,e.data FROM flow_entities e WHERE e.type='hr_employee' AND NOT EXISTS(SELECT 1 FROM app_members m WHERE m.id=json_extract(e.data,'$.memberId')) ORDER BY e.created,e.id").all()).results.map((r:any)=>{const d=JSON.parse(r.data);return {id:r.id,revision:r.revision,name:d.name,unit:d.unit,code:d.code,mobile:d.mobile||'',ready:personnelBaseApproved(d)}});
    const members=await Promise.all(result.results.map(async (row:any)=>{const c=contacts.find(c=>c.memberId===row.id)!;return present({...row,personnelLink:accountPersonnelLink(row,personnelRows),permissions:JSON.stringify(warehouseProfilePermissions(row,warehouses)),mobile:c.mobile,contactEmail:c.contactEmail,contactRevision:c.revision,protected:await protectedAccount(row,actor)})}));
    return Response.json({members,deletedMembers,personnelCandidates,accountId:actor.userId,warehouses:warehouses.map(w=>({id:w.id,name:w.data.name,active:w.data.active}))},{headers:{'Cache-Control':'no-store'}});
  } catch(error) {return failure(error);}
}
export async function POST(request: Request) {
  let localAccount = false;
  try {
    checkOrigin(request); const actor = await requireAdmin(); checkAccount(request,actor); const body=await request.json() as any;localAccount=!!body.username;const login=localAccount?username(body.username):null;const passwordHash=localAccount?await hashPassword(password(body.password)):null;contactPatch(body);const internalNew=personnelStaff({status:'active',permissions:JSON.stringify(validatePermissions(body.permissions))});let personnel:any=null;
    if(internalNew){if(typeof body.personnelId!=='string')throw new AccessError('ابتدا پرونده شخص را در مسئول اداری تکمیل و سپس همین پرونده را انتخاب کنید.',400);const found:any=await storage().prepare("SELECT * FROM flow_entities WHERE id=? AND type='hr_employee'").bind(body.personnelId).first();if(!found)throw new AccessError('پرونده پرسنلی یافت نشد.',404);personnel={...found,data:JSON.parse(found.data)};const d=personnel.data;if(!personnelBaseApproved(d))throw new AccessError('اطلاعات پایه پرونده هنوز توسط اداری تأیید نشده است.',409);requiredPersonnel(d,d.mobile);if(await storage().prepare('SELECT id FROM app_members WHERE id=?').bind(d.memberId).first())throw new AccessError('برای این شخص قبلاً حساب ساخته شده است.',409);}
    const data = payload({...body,...(personnel?{name:personnel.data.name,unit:personnel.data.unit}:{}),unit:personnel?personnel.data.unit:localAccount?'کارکنان':body.unit,email:localAccount?crypto.randomUUID()+"@local.invalid":body.email});
    await checkServiceAgent(data.permissions);
    const contact=contactPatch(personnel?{mobile:personnel.data.mobile,contactEmail:body.contactEmail||''}:body),scope=await memberContactAdminContext(actor);
    const id = personnel?.data.memberId||crypto.randomUUID(), now = new Date().toISOString(),operationId=crypto.randomUUID();
    const warehouseGuards=await warehouseResponsibilityGuards(data.permissions,operationId);
    const row = {id, ...data, subject: null, username:login||undefined, revision: 1, created: now, updated: now};
    const db = storage();
    await db.batch([
      db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(operationId,'create_member',JSON.stringify({memberId:id}),actor.userId,now),
      ...warehouseGuards,
      ...(personnel?[db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='hr_employee' AND revision=?) THEN guard ELSE 0 END WHERE id=?").bind(personnel.id,personnel.revision,operationId)]:[]),
      ...memberContactGuards(db,operationId,scope),
      db.prepare("INSERT INTO app_members (id,email,name,unit,status,permissions,revision,created,updated) VALUES(?,?,?,?,?,?,1,?,?)").bind(id, data.email, data.name, data.unit, data.status, data.permissions, now, now),
      ...(login?[db.prepare("INSERT INTO password_accounts(member_id,username,password_hash,version) VALUES(?,?,?,1)").bind(id,login,passwordHash)]:[]),
      db.prepare("INSERT INTO access_audit (id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(), actor.userId, id, "create_member", JSON.stringify(row), now),
      ...(personnel?[db.prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?").bind(JSON.stringify({...personnel.data,accountLinkedAt:now,history:[...(personnel.data.history||[]),{at:now,actor:actor.userId,name:actor.name,mode:'account_link',notes:'ساخت حساب برای پرونده موجود؛ دسترسی توسط مدیر سامانه تعیین شد.',state:personnel.data.state}]}),now,personnel.id,personnel.revision)]:personnelProfileStatements(db,row,actor,now)),
      contactRevisionGuard(db,operationId,id,0),memberContactWrite(db,id,contact,now),
      db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.userId,id,'member_contact_create',JSON.stringify({memberId:id,...contact,revision:1}),now),
    ]);
    try{await syncMaterialTasks()}catch{}
    return Response.json({member: present({...row,personnelLink:accountPersonnelLink(row,await hrRows()),...contact,contactRevision:1})}, {status: 201});
  } catch (error) {return failure(error, localAccount ? 'username' : 'email');}
}
async function resetRepresentative(body:any,actor:{userId:string}){
  if(body.confirmed!==true||typeof body.id!=='string'||!body.id||typeof body.resetKey!=='string')
    throw new AccessError('بازنشانی رمز همین نماینده را تأیید کنید.',400);
  const db=storage();
  const buyer="COALESCE(json_extract(m.permissions,'$.salesAgentId'),json_extract(m.permissions,'$.roleAssignment.salesAgentId'))";
  const eligible=`FROM app_members m JOIN password_accounts p ON p.member_id=m.id
    JOIN flow_entities f ON f.id=${buyer} AND f.type='sales_agent'
    WHERE f.id=? AND m.status='active' AND json_extract(f.data,'$.active')=1
    AND COALESCE(json_extract(f.data,'$.kind'),'representative')='representative'
    AND json_extract(f.data,'$.profileTestOwner') IS NULL
    AND COALESCE(json_extract(f.data,'$.profileEnrollment.state'),'') NOT IN ('pending','returned')
    AND json_extract(m.permissions,'$.salesRoles')='["agent"]'
    AND COALESCE(json_extract(m.permissions,'$.serviceAgentId'),'')=''
    AND p.must_change=1 AND p.password_changed_at IS NULL
    AND EXISTS(SELECT 1 FROM access_audit x WHERE x.target=m.id AND x.action='automatic_representative_account'
      AND json_extract(x."after",'$.agentId')=f.id AND json_extract(x."after",'$.kind')='sales')
    AND (SELECT count(*) FROM app_members m WHERE m.status!='deleted' AND ${buyer}=f.id)=1`;
  const account=await db.prepare(`SELECT m.id,m.email,m.subject,m.revision,p.username,p.version AS credentialVersion,f.revision AS buyerRevision,
    json_extract(f.data,'$.nationalId') AS nationalId,json_extract(f.data,'$.mobile') AS mobile `+eligible).bind(body.id).first<any>();
  if(!account||body.resetKey!==await resetKey(account.id,account.revision,account.credentialVersion,account.buyerRevision))return conflict();
  if(await protectedAccount(account,actor))throw new AccessError('این حساب محافظت‌شده است.',403);
  const {nationalId,mobile}=representativeIdentity(account.nationalId,account.mobile);
  if(await db.prepare('SELECT 1 FROM password_accounts WHERE username=? AND member_id<>?').bind(nationalId,account.id).first())
    throw new AccessError('کد ملی مسئول این پرونده به حساب دیگری متصل است.',409);
  const hash=await hashPassword(mobile),now=new Date().toISOString(),op=crypto.randomUUID();
  await db.batch([
    db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
      VALUES(?,'reset_initial_rep','{}',?,?,CASE WHEN EXISTS(SELECT 1 ${eligible}
      AND m.id=? AND m.revision=? AND p.version=? AND f.revision=? AND json_extract(f.data,'$.nationalId')=? AND json_extract(f.data,'$.mobile')=?) THEN 1 ELSE 0 END)`)
      .bind(op,actor.userId,now,body.id,account.id,account.revision,account.credentialVersion,account.buyerRevision,account.nationalId,account.mobile),
    db.prepare('UPDATE password_accounts SET username=?,password_hash=?,password_ciphertext=NULL,must_change=1,version=version+1 WHERE member_id=?').bind(nationalId,hash,account.id),
    db.prepare('UPDATE app_members SET revision=revision+1,updated=? WHERE id=?').bind(now,account.id),
    db.prepare('DELETE FROM password_sessions WHERE member_id=?').bind(account.id),
    db.prepare('DELETE FROM login_attempts WHERE key IN (?,?,?)').bind(await digest('user:'+account.username),await digest('user:'+nationalId),await digest('credentials:'+account.id)),
    db.prepare('UPDATE mcp_tokens SET revoked=1 WHERE subject IN (?,?,?)').bind('local:'+account.id,account.id,account.subject||account.id),
    db.prepare('DELETE FROM mcp_streams WHERE token_id IN (SELECT id FROM mcp_tokens WHERE subject IN (?,?,?))').bind('local:'+account.id,account.id,account.subject||account.id),
    db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'reset_initial_rep','{}',?)").bind(op,actor.userId,account.id,now)
  ]);
  return Response.json({saved:true},{headers:{'Cache-Control':'private, no-store'}});
}
const resetKey=(id:string,revision:number,version:number,buyerRevision:number)=>digest(JSON.stringify([id,revision,version,buyerRevision]));
async function resetMemberPassword(body:any,actor:{userId:string}){
  if(body.confirmed!==true||typeof body.id!=='string'||!body.id||!Number.isSafeInteger(body.revision))throw new AccessError('بازنشانی رمز همین حساب را تأیید کنید.',400);
  const db=storage();
  const account=await db.prepare("SELECT m.*,a.username,a.version AS credentialVersion FROM app_members m JOIN password_accounts a ON a.member_id=m.id WHERE m.id=? AND m.status='active'").bind(body.id).first<any>();
  if(!account)throw new AccessError('حساب فعال با رمز ورود پیدا نشد.',404);
  if(await protectedAccount(account,actor))throw new AccessError('این حساب محافظت‌شده است.',403);
  if(account.revision!==body.revision)return conflict();
  if(!personnelStaff(account))throw new AccessError('بازنشانی به اطلاعات اولیه برای حساب کارکنان داخلی است.',403);
  const profileQuery="FROM flow_entities WHERE type='hr_employee' AND json_extract(data,'$.memberId')=?";
  const profiles=(await db.prepare('SELECT id,data,revision '+profileQuery+' LIMIT 2').bind(account.id).all<{id:string;data:string;revision:number}>()).results;
  if(profiles.length!==1)throw new AccessError('برای بازنشانی، حساب باید به یک پروندهٔ پرسنلی مشخص متصل باشد.',409);
  const profile=profiles[0],personnel=JSON.parse(profile.data);
  const [contact]=await memberContactsForAccounts([account.id]);
  if(body.contactRevision!==contact.revision)return conflict();
  const {login,mobile}=staffInitialCredentials({
    nationalId:personnel.nationalId,
    mobile:contact.revision>0?contact.mobile:personnel.mobile
  });
  if(await db.prepare('SELECT member_id FROM password_accounts WHERE username=? AND member_id<>?').bind(login,account.id).first())throw new AccessError('کد ملی این پرونده برای ورود حساب دیگری استفاده شده است؛ اتصال پرونده‌ها را بررسی کنید.',409);
  const hash=await hashPassword(mobile),now=new Date().toISOString(),op=crypto.randomUUID();
  const rateKeys=await Promise.all([digest('user:'+account.username),digest('user:'+login),digest('credentials:'+account.id)]);
  await db.batch([
    db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'admin_reset_password','{}',?,?,CASE WHEN EXISTS(SELECT 1 FROM password_accounts a JOIN app_members m ON m.id=a.member_id WHERE m.id=? AND m.status='active' AND m.revision=? AND a.version=?) THEN 1 ELSE 0 END)").bind(op,actor.userId,now,account.id,account.revision,account.credentialVersion),
    db.prepare(`UPDATE inventory_operations SET guard=CASE WHEN
      (SELECT COUNT(*) ${profileQuery})=1 AND EXISTS(SELECT 1 ${profileQuery} AND id=? AND revision=?)
      THEN guard ELSE 0 END WHERE id=?`).bind(account.id,account.id,profile.id,profile.revision,op),
    contactRevisionGuard(db,op,account.id,contact.revision),
    db.prepare('UPDATE password_accounts SET username=?,password_hash=?,password_ciphertext=NULL,must_change=1,version=version+1,password_changed_at=? WHERE member_id=?').bind(login,hash,now,account.id),
    db.prepare('UPDATE app_members SET revision=revision+1,updated=? WHERE id=?').bind(now,account.id),
    db.prepare('DELETE FROM password_sessions WHERE member_id=?').bind(account.id),
    db.prepare('DELETE FROM login_attempts WHERE key IN (?,?,?)').bind(...rateKeys),
    db.prepare('UPDATE mcp_tokens SET revoked=1 WHERE subject IN (?,?,?)').bind('local:'+account.id,account.id,account.subject||account.id),
    db.prepare('DELETE FROM mcp_streams WHERE token_id IN (SELECT id FROM mcp_tokens WHERE subject IN (?,?,?))').bind('local:'+account.id,account.id,account.subject||account.id),
    db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'admin_reset_password','{}',?)").bind(op,actor.userId,account.id,now)
  ]);
  return Response.json({saved:true},{headers:{'Cache-Control':'no-store'}});
}
export async function PATCH(request: Request) {
  let localAccount = false;
  try {
    checkOrigin(request); const actor=await requireAdmin(); checkAccount(request,actor);
    const body=await request.json() as any;
    if(body.mode==='reset_initial_rep'){
      if(mcpActor.getStore()||actor.profileReview||actor.rolePreview||request.headers.get('x-assistant-account')!==actor.userId)
        throw new AccessError('فقط از پنل مدیر سامانه اقدام کنید.',403);
      await memberContactAdminContext(actor);
      return await resetRepresentative(body,actor);
    }
    if(body.mode==='restore')return await restoreAccount(body,actor);
    if(body.mode==='link_personnel')return await linkExistingPersonnel(body,actor);
    if(typeof body.id!=='string'||!Number.isInteger(body.revision)||body.revision<1)throw new Error('نسخه حساب معتبر نیست.');
    if(body.mode==='reset_password')return await resetMemberPassword(body,actor);
    const db=storage(); const old=await db.prepare('SELECT * FROM app_members WHERE id=?').bind(body.id).first<any>();
    if(!old||old.status==='deleted')return Response.json({error:'حساب یافت نشد یا حذف شده است.'},{status:404});
    const protectedUser=await protectedAccount(old,actor);
    if(protectedUser&&body.status!=='active')throw new AccessError('حساب مدیر اصلی یا حساب جاری را نمی‌توان غیرفعال کرد.',403);
    const credential:any=await db.prepare('SELECT username FROM password_accounts WHERE member_id=?').bind(old.id).first(); localAccount=!!credential;
    const login=credential?username(body.username===undefined?credential.username:body.username):null;
    const permissionSupplied=Object.hasOwn(body,'permissions'),roleRecord:any=await db.prepare("SELECT revision FROM flow_entities WHERE id=? AND type='member_role_assignment'").bind('member-role-assignment:'+old.id).first();
    const oldWarehousePermissions=warehouseProfilePermissions(old,await materialWarehouses()),submitted=body.permissions?.roleAssignment?{...body.permissions,roleAssignment:{...body.permissions.roleAssignment,warehouseResponsibilities:body.permissions.roleAssignment.warehouseResponsibilities??oldWarehousePermissions.warehouseResponsibilities}}:{...body.permissions,warehouseResponsibilities:body.permissions?.warehouseResponsibilities??oldWarehousePermissions.warehouseResponsibilities};
    const data=payload({...body,permissions:permissionSupplied?submitted:JSON.parse(old.permissions),unit:body.unit===undefined?old.unit:body.unit,email:credential?old.email:body.email});
    if(!permissionSupplied)data.permissions=old.permissions;
    if(permissionSupplied&&data.permissions!==JSON.stringify(validatePermissions(JSON.parse(old.permissions))))throw new AccessError('دسترسی این حساب را از فرم تخصیص نقش تغییر دهید.',409);
    const newHash=credential&&body.password?await hashPassword(password(body.password)):null;
    await checkServiceAgent(data.permissions);
    if(old.email!==data.email)throw new Error('ایمیل ورود قبلی ثابت است؛ برای ایمیل دیگر حساب جدا تعریف کنید.');
    if(old.revision!==body.revision)return conflict();
    const contactSupplied=Object.hasOwn(body,'mobile')||Object.hasOwn(body,'contactEmail'),oldContact=(await memberContactsForAccounts([old.id]))[0],contact=contactPatch(body,oldContact),scope=await memberContactAdminContext(actor);
    if(contactSupplied&&(!Number.isSafeInteger(body.contactRevision)||body.contactRevision<0))throw new AccessError('نسخه اطلاعات تماس معتبر لازم است.',400);
    if(contactSupplied&&body.contactRevision!==oldContact.revision)throw new AccessError('اطلاعات تماس تغییر کرده است؛ فهرست را تازه کنید.',409);
    const revoke=!!(newHash||credential&&login!==credential.username||data.status==='disabled');
    const now=new Date().toISOString(),auditId=crypto.randomUUID(),operationId=crypto.randomUUID();
    const warehouseGuards=await warehouseResponsibilityGuards(data.permissions,operationId);
    const next={...old,...data,username:login||undefined,updated:now,revision:old.revision+1};
    // All statements are gated by the audit claim in the same transaction. A stale update changes nothing.
    const gate='EXISTS(SELECT 1 FROM access_audit WHERE id=?)';
    const results=await db.batch([
      db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(operationId,'update_member',JSON.stringify({memberId:old.id}),actor.userId,now),
      ...memberContactGuards(db,operationId,scope),
      db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM app_members WHERE id=? AND revision=? AND status!='deleted') THEN guard ELSE 0 END WHERE id=?").bind(old.id,old.revision,operationId),
      ...(contactSupplied?[contactRevisionGuard(db,operationId,old.id,oldContact.revision)]:[]),
      db.prepare("INSERT INTO access_audit(id,actor,target,action,before,after,at) SELECT ?,?,?,?,?,?,? FROM app_members WHERE id=? AND revision=? AND status!='deleted'").bind(auditId,actor.userId,old.id,'update_member',JSON.stringify({...old,username:credential?.username}),JSON.stringify(next),now,old.id,old.revision),
      db.prepare('UPDATE app_members SET name=?,unit=?,status=?,permissions=?,updated=?,revision=revision+1 WHERE id=? AND '+gate).bind(data.name,data.unit,data.status,data.permissions,now,old.id,auditId),
      ...(credential?[db.prepare('UPDATE password_accounts SET username=?,password_hash=COALESCE(?,password_hash),version=version+? WHERE member_id=? AND '+gate).bind(login,newHash,revoke?1:0,old.id,auditId)]:[]),
      ...(revoke?[
        db.prepare('DELETE FROM password_sessions WHERE member_id=? AND '+gate).bind(old.id,auditId),
        db.prepare('UPDATE mcp_tokens SET revoked=1 WHERE (subject=? OR subject=?) AND '+gate).bind('local:'+old.id,old.subject||'local:'+old.id,auditId),
        db.prepare('DELETE FROM mcp_streams WHERE token_id IN (SELECT id FROM mcp_tokens WHERE subject=? OR subject=?) AND '+gate).bind('local:'+old.id,old.subject||'local:'+old.id,auditId)
      ]:[]),
      ...warehouseGuards,
      ...(permissionSupplied?[db.prepare("UPDATE inventory_operations SET guard=CASE WHEN COALESCE((SELECT revision FROM flow_entities WHERE id=? AND type='member_role_assignment'),0)=? THEN guard ELSE 0 END WHERE id=?").bind('member-role-assignment:'+old.id,roleRecord?.revision||0,operationId)]:[]),
      ...(contactSupplied?[memberContactWrite(db,old.id,contact,now),db.prepare('INSERT INTO access_audit(id,actor,target,action,before,after,at) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.userId,old.id,'member_contact_update',JSON.stringify(oldContact),JSON.stringify({memberId:old.id,...contact,revision:oldContact.revision+1}),now)]:[]),
    ]);
    if(!results[contactSupplied?5:4].meta.changes)return conflict();
    const latestContact=contactSupplied?{...contact,revision:oldContact.revision+1}:(await memberContactsForAccounts([old.id]))[0];
    try{await syncMaterialTasks()}catch{}
    return Response.json({member:present({...next,personnelLink:accountPersonnelLink(next,await hrRows()),mobile:latestContact.mobile,contactEmail:latestContact.contactEmail,contactRevision:latestContact.revision,protected:protectedUser}),reauthenticate:revoke&&actor.userId==='local:'+old.id});
  }catch(error){return failure(error, localAccount ? 'username' : 'email');}
}
export async function DELETE(request:Request) {
  let cleanup=false;
  try {
    checkOrigin(request);const actor=await requireAdmin();checkAccount(request,actor);
    const body=await request.json() as any;
    if(body.confirmed!==true)throw new AccessError('حذف حساب به تأیید صریح شما نیاز دارد.',400);
    if(typeof body.id!=='string'||!Number.isInteger(body.revision)||body.revision<1)throw new AccessError('شناسه و نسخه حساب معتبر لازم است.',400);
    const db=storage(),old=await db.prepare('SELECT * FROM app_members WHERE id=?').bind(body.id).first<any>();
    if(!old)throw new AccessError('حساب یافت نشد.',404);
    if(await protectedAccount(old,actor))throw new AccessError('حساب مدیر اصلی یا حساب جاری قابل حذف نیست.',403);
    const keepHistory=body.mode==='archive_test_staff';
    const salesRepCleanup=body.mode==='cleanup_test_sales_rep';
    cleanup=salesRepCleanup||body.mode==='cleanup_test_staff'||keepHistory;
    if(cleanup&&body.accountName!==old.name)return conflict();
    if(cleanup&&old.status==='deleted'&&await testStaffWasCleaned(db,old.id))return Response.json({deleted:true,testCleaned:true,id:old.id});
    if(cleanup&&old.revision!==body.revision)return conflict();
    const now=new Date().toISOString();
    const cleanupStatements=salesRepCleanup?await testSalesRepCleanup(db,old,actor.userId,now):cleanup?await testStaffCleanup(db,old,old.status==='deleted'?(await archivedIdentity(old)).subject:old.subject,actor.userId,now,keepHistory):[];
    if(cleanup&&old.status==='deleted'){
      await db.batch([...cleanupStatements,db.prepare('UPDATE app_members SET revision=revision+1,updated=? WHERE id=? AND revision=?').bind(now,old.id,old.revision)]);
      return Response.json({deleted:true,testCleaned:true,id:old.id});
    }
    if(old.status==='deleted')return Response.json({deleted:true,id:old.id,alreadyDeleted:true});
    if(body.accountName!==undefined&&body.accountName!==old.name)return conflict();
    if(old.revision!==body.revision)return conflict();
    const credential:any=await db.prepare('SELECT username FROM password_accounts WHERE member_id=?').bind(old.id).first();
    const auditId=crypto.randomUUID(),next={...old,status:'deleted',updated:now,revision:old.revision+1};
    const gate='EXISTS(SELECT 1 FROM access_audit WHERE id=?)';
    const results=await db.batch([
      ...cleanupStatements,
      db.prepare("INSERT INTO access_audit(id,actor,target,action,before,after,at) SELECT ?,?,?,?,?,?,? FROM app_members WHERE id=? AND revision=? AND status!='deleted'").bind(auditId,actor.userId,old.id,'delete_member',JSON.stringify({...old,username:credential?.username}),JSON.stringify({...next,username:credential?.username}),now,old.id,old.revision),
      // Keep the member row for historical references, but release all login identity keys.
      // The audit snapshot retains the original email/subject for traceability.
      db.prepare("UPDATE app_members SET status='deleted',email='deleted+'||id||'@deleted.invalid',subject=NULL,updated=?,revision=revision+1 WHERE id=? AND "+gate).bind(now,old.id,auditId),
      db.prepare("UPDATE password_accounts SET username='@deleted:'||member_id,password_hash='deleted',password_ciphertext=NULL,version=version+1,recovery_mobile=NULL,recovery_backup_hash=NULL,recovery_revision=recovery_revision+1 WHERE member_id=? AND "+gate).bind(old.id,auditId),
      db.prepare('DELETE FROM password_sessions WHERE member_id=? AND '+gate).bind(old.id,auditId),
      db.prepare('UPDATE mcp_tokens SET revoked=1 WHERE (subject=? OR subject=?) AND '+gate).bind('local:'+old.id,old.subject||'local:'+old.id,auditId),
      db.prepare('DELETE FROM mcp_streams WHERE token_id IN (SELECT id FROM mcp_tokens WHERE subject=? OR subject=?) AND '+gate).bind('local:'+old.id,old.subject||'local:'+old.id,auditId),
    ]);
    if(!results[cleanupStatements.length].meta.changes)return conflict();
    try{await syncMaterialTasks()}catch{}
    return Response.json({deleted:true,id:old.id,...(cleanup?{testCleaned:true}:{})});
  }catch(error){
    if(!cleanup)return failure(error);
    if(error instanceof StaffHistoryDependency)return Response.json({error:error.message,code:'TEST_STAFF_HISTORY'},{status:409});
    const denied=accessResponse(error);
    if(denied)return denied;
    const details=[String(error),String((error as {cause?:unknown})?.cause||'')].join(' ');
    if(details.includes('inventory_operation_guard'))return conflict();
    const reference=crypto.randomUUID();
    const reason=/no such (?:table|column)|has no column/i.test(details)?'schema':/malformed JSON/i.test(details)?'invalid_json':/timeout|too many|database is locked/i.test(details)?'database_busy':'storage';
    console.error('Test staff cleanup failed',{reference,reason});
    const errorText=reason==='schema'?'ساختار پایگاه داده برای پاک‌سازی حساب کامل نیست.':reason==='invalid_json'?'خواندن یکی از رکوردهای قدیمی هنگام بررسی وابستگی ممکن نشد.':'بررسی وابستگی‌ها یا ثبت پاک‌سازی حساب انجام نشد.';
    return Response.json({error:errorText+' کد پیگیری '+reference,reference,reason},{status:503});
  }
}
