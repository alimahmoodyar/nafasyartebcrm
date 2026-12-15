import {storedAccessPermissions,type Session} from './permissions';
import {partnerKinds} from './sales-network-contract';
import {env} from 'cloudflare:workers';
import {normalizeIranLocation} from './iran-locations';
import {memberId} from './duties';
import {homeSalesAdminReview,homeSalesStaff,salesManager,salesStaff} from './sales-access';
import {salesDecode,salesScope,salesFail,sreq,stxt} from './sales';
import {representativeNationalId,representativeMobile,representativeDigits,automaticRepresentativeAccount,otherRepresentativeDossier,representativeParty,representativeIdentity} from './representative-account';
import type {ProfileWork} from './role-profiles';
import {leadEligible,leadMembers} from './sales-leads';
import {advanceDirectCursor,directCursorId,directMailboxCursorId} from './direct-chat-live';
import {trainingContext} from './training-context';
import {hashPassword,verifyPassword} from './password-auth';

export const enrollmentActions={rep_application_create:'ایجاد پیش‌نویس نماینده فروش',rep_enrollment_save:'ذخیره پیش‌نویس پرونده',rep_enrollment_submit:'ارسال پرونده نماینده برای ساخت حساب',rep_enrollment_approve:'تأیید و ساخت حساب نماینده',rep_enrollment_return:'برگشت پرونده نماینده برای اصلاح'};
export const salesAccountScope="status!='deleted' AND (json_extract(permissions,'$.salesAgentId')=? OR json_extract(permissions,'$.roleAssignment.salesAgentId')=?)";
const draftKey=(id:string)=>'rep-sales-enrollment:'+id;

export function salesApplicationAuthor(a:any){
 const creation=Array.isArray(a.data.history)?a.data.history.find((event:any)=>event?.mode==='rep_application_create'):null;
 return a.data.registeredBy||a.data.ownerId||creation?.actor;
}

export function canAccessSalesApplication(a:any,user:Session,member:string){
 if(homeSalesAdminReview(user))return true;
 if(!member)return false;
 const author=salesApplicationAuthor(a);
 if(author===member||author===user.userId||author==='local:'+member)return true;
 const state=a.data.profileEnrollment?.state??'draft';
 return !a.data.ownerId&&['draft','pending','returned'].includes(state);
}

export async function enrollmentExpert(db:D1Database,u:Session){
 if(!salesStaff(u)||u.permissions.serviceAgentId||u.permissions.hospitalCenterId)return false;
 if(homeSalesStaff(u))return true;
 if(u.profileReview||u.isAdmin)return false;
 const mid=await memberId(u);
 return !!mid&&!!await db.prepare("SELECT 1 FROM flow_entities f,json_each(f.data,'$.bindings') b WHERE f.id=? AND f.type='member_role_assignment' AND json_extract(b.value,'$.profileId')='home-sales'").bind('member-role-assignment:'+mid).first();
}
export async function enrollmentRecord(db:D1Database,u:Session,id:string){
 const row=await db.prepare("SELECT * FROM flow_entities WHERE type='sales_rep_application' AND id=?").bind(id).first();
 if(!row)return salesScope(u,id);
 const a=salesDecode(row);if(u.profileReview?.buyerId&&u.profileReview.buyerId!==id)salesFail('پرونده در دسترسی شما نیست.',404);await rights(db,u,a);return a;
}
export async function pendingSalesEnrollments(db:D1Database,u:Session,mid:string):Promise<ProfileWork[]>{
 if(!salesManager(u))return [];
 const {results}=await db.prepare(`SELECT id,data FROM flow_entities
  WHERE (type='sales_rep_application' OR (type='sales_agent' AND json_extract(data,'$.active')=1))
   AND json_extract(data,'$.profileEnrollment.state')='pending'
   AND json_extract(data,'$.profileTestOwner') IS NULL
   AND (?='' OR id=?)
   AND (?=1 OR COALESCE(json_extract(data,'$.managerId'),'') IN ('',?))
   AND COALESCE(json_extract(data,'$.profileEnrollment.submittedBy'),'')<>?
   AND (?='' OR COALESCE(json_extract(data,'$.profileEnrollment.submitterMember'),'')<>?)
  ORDER BY json_extract(data,'$.profileEnrollment.submittedAt') DESC,id`).bind(
   u.profileReview?.buyerId||'',u.profileReview?.buyerId||'',u.isAdmin?1:0,mid,u.userId,mid,mid,
 ).all<{id:string;data:string}>();
 return results.map(({id,data})=>({
  id:'sales-enrollment:'+id,title:(JSON.parse(data).active?'تأیید مجدد تغییرات خریدار · ':'بررسی پروندهٔ فروش · ')+JSON.parse(data).name,
  section:'sales',target:'sales-view:profiles:'+id,sourceId:id,state:'pending',review:true,
 }));
}
async function rights(db:D1Database,u:Session,a:any){
 const mid=await memberId(u), manager=salesManager(u);
 const expert=(a.type==='sales_rep_application'?canAccessSalesApplication(a,u,mid):homeSalesAdminReview(u)||!!mid&&mid===a.data.ownerId)&&await enrollmentExpert(db,u);
 const reviewer=manager&&(u.isAdmin||!a.data.managerId||a.data.managerId===mid);
 if(!Object.hasOwn(partnerKinds,a.data.kind||'representative')||(!a.data.active&&a.type!=='sales_rep_application')||(!expert&&!reviewer))salesFail('دسترسی به تکمیل این پرونده ندارید.',403);
 return {expert,reviewer,mid};
}
async function pendingFields(db:D1Database,id:string){
 const row=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='rep_sales_enrollment'").bind(draftKey(id)).first<{data:string}>();
 return row?JSON.parse(row.data):null;
}
type PreviousMember={id:string;status:string;name:string;subject:string|null;email:string;permissions:string;revision:number;protected:number};
async function enrollmentSnapshot(db:D1Database,u:Session,a:any,editOnly=false){
 const access=await rights(db,u,a);
 const matches=await db.prepare("SELECT m.id,m.status,m.name,m.subject,m.email,m.permissions,m.revision,EXISTS(SELECT 1 FROM app_identity i WHERE i.id IN ('owner','local_admin') AND i.subject IN (m.id,m.subject)) AS protected FROM app_members m WHERE "+salesAccountScope+" ORDER BY m.id LIMIT 2").bind(a.id,a.id).all<PreviousMember>();
 const linked=matches.results[0],p=linked&&storedAccessPermissions(linked.permissions);
 if(matches.results.length>1)salesFail('چند حساب به این نمایندگی وصل است. مدیر کاربران باید حساب قبلی را مشخص کند.',409);
 const shared=p?.roleAssignment?.roles.includes('service_agent')&&p.roleAssignment.roles.includes('sales_agent')&&p.serviceAgentId;
 if(linked&&(linked.protected||linked.email===env.TRACE_OWNER_EMAIL?.trim().toLowerCase()||linked.id===access.mid||p.salesAgentId!==a.id||p.salesRoles?.length!==1||!p.salesRoles.includes('agent')||
  Object.entries(p).some(([key,value])=>key!=='salesRoles'&&!(shared&&(key==='serviceRoles'||key==='serviceDomains'))&&Array.isArray(value)&&value.length>0)||p.serviceAgentId&&!shared||p.hospitalCenterId||p.finance&&p.finance!=='none')){
  salesFail('حساب متصل، حساب اختصاصی نماینده فروش نیست. اتصال را در مدیریت کاربران بررسی کنید.',409);
 }
 const draft=await pendingFields(db,a.id);
 const flow=a.data.profileEnrollment;
 // An identity edit cannot implicitly create or replace a legacy login.
 const managed=!!linked&&(!!shared||flow?.accountId===linked.id);
 const identityEdit=a.type==='sales_agent'&&!managed&&(flow?.identityEdit===true||(!draft&&editOnly&&access.expert&&flow?.state!=='pending'));
 if(editOnly&&access.expert&&!managed&&!identityEdit)salesFail('ابتدا درخواست باز ساخت یا جایگزینی حساب را تعیین تکلیف کنید.',409);
 const done=managed||identityEdit;
 const canCorrectId=!!(done&&access.expert);
 const view={identityEdit,canCorrectId,state:['pending','returned'].includes(flow?.state)?flow.state:linked?'linked':'available',accountStatus:linked?.status,canEditDetails:!!access.expert&&done&&flow?.state!=='pending',detailsOnly:done,previousAccount:linked&&!done?linked.name:null,revision:a.revision,
  canResubmit:!!access.expert&&flow?.state==='pending',
  canSubmit:access.expert&&!done&&flow?.state!=='pending',canReview:access.reviewer&&flow?.state==='pending'&&flow.submittedBy!==u.userId&&(!access.mid||flow.submitterMember!==access.mid),
  reason:flow?.reason||'',fields:{partyType:a.data.partyType,partyNumber:a.data.partyNumber,kind:a.data.kind||'representative',...(draft||{province:a.data.province||'',city:a.data.city||'',name:a.data.name||'',contact:a.data.contact||'',mobile:linked?'':a.data.mobile||(/^09/.test(a.data.phone||'')?a.data.phone:''),nationalId:linked?'':a.data.nationalId||'',address:a.data.address||''})}};
 if(done&&(canCorrectId||view.canReview))view.fields.nationalId=draft?.nationalId??a.data.nationalId??'';
 if(done&&(access.expert||view.canReview))view.fields.mobile=draft?.mobile??a.data.mobile??'';
 for(const key of Object.keys(extraFields))view.fields[key]=draft?.[key]??a.data[key]??'';
 const changes:{label:string;before:string;after:string}[]=[];
 if(a.type==='sales_agent'&&draft){
  for(const [key,label] of Object.entries({nationalId:'کد ملی مسئول',mobile:'موبایل مسئول',partyType:'نوع شخص',partyNumber:draft.partyType==='company'?'شناسه ملی شرکت':'کد ملی صاحب نمایندگی',kind:'نوع خریدار',name:'نام خریدار',contact:'نام مسئول',province:'استان',city:'شهر',address:'نشانی',...extraFields})){
   if(!Object.hasOwn(draft,key))continue;
   const display=(v:string)=>key==='kind'?partnerKinds[v||'representative']||v:key==='partyType'&&v?(v==='company'?'حقوقی':'حقیقی'):v||'ثبت نشده';
   const before=display(a.data[key]),after=display(draft[key]);
   if(before!==after)changes.push({label,before,after});
  }
 }
 const counterpart=await otherRepresentativeDossier(db,view.fields,'sales');
 return {view:{...view,changes,hasServiceDossier:!!counterpart,sharedAccount:!!shared},linked};
}
function correctionMember(a:any,members:any[]){
 const author=a.type==='sales_rep_application'?salesApplicationAuthor(a):a.data.ownerId;
 return members.find(m=>m.id===author||'local:'+m.id===author||m.subject&&m.subject===author)
  ||members.find(m=>m.id===a.data.profileEnrollment?.submitterMember);
}
function defaultSalesOwner(a:any,members:any[]){
 const author=correctionMember(a,members);
 return [a.data.ownerId,author?.id,a.data.profileEnrollment?.submitterMember]
  .find(id=>id&&members.some(m=>m.id===id&&leadEligible(m)))||'';
}
type IdentityGuard=(query:string,...values:any[])=>void;
const extraFields={phone:'تلفن ثابت',alternatePhone:'تلفن جایگزین',postalCode:'کد پستی',email:'ایمیل',tradeName:'نام تجاری',registrationNo:'شماره ثبت شرکت',contactRole:'سمت مسئول'};
function contactFields(b:any,partyType?:string){
 const result:Record<string,string>={};
 for(const key of Object.keys(extraFields)){
  if(b[key]===undefined)continue;
  result[key]=stxt(b[key],key==='email'?254:150);
  if(['phone','alternatePhone','postalCode','registrationNo'].includes(key))result[key]=representativeDigits(result[key]);
 }
 if(partyType==='person')result.registrationNo='';
 if(result.postalCode&&!/^\d{10}$/.test(result.postalCode))salesFail('کد پستی باید ۱۰ رقم باشد.',400);
 if(result.registrationNo&&!/^\d{1,20}$/.test(result.registrationNo))salesFail('شماره ثبت شرکت معتبر نیست.',400);
 if(result.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email))salesFail('ایمیل معتبر نیست.',400);
 return result;
}
export async function salesIdentityConflict(db:D1Database,id:string,fields:any,guard?:IdentityGuard){
 const national=representativeDigits(fields.nationalId),party=representativeDigits(fields.partyNumber);
 const checkNational=/^\d{10}$/.test(national);
 const checkParty=fields.partyType==='person'?/^\d{10}$/.test(party):fields.partyType==='company'&&/^\d{11}$/.test(party);
 if(!checkNational&&!checkParty)return '';
 // Keep approved identities protected while another version is being reviewed.
 const source=` FROM flow_entities a LEFT JOIN flow_entities d ON d.id='rep-sales-enrollment:'||a.id AND d.type='rep_sales_enrollment'
 WHERE a.type IN ('sales_agent','sales_rep_application') AND a.id<>? AND json_extract(a.data,'$.profileTestOwner') IS NULL AND `;
 for(const key of ['nationalId','partyNumber']){
  if(key==='nationalId'?!checkNational:!checkParty)continue;
  const number=key==='nationalId'?national:party;
  const args:any[]=[id];
  const where=['a','d'].map(alias=>{
   if(key==='partyNumber')args.push(fields.partyType);
   args.push(number,number.replace(/\d/g,n=>'۰۱۲۳۴۵۶۷۸۹'[Number(n)]),number.replace(/\d/g,n=>'٠١٢٣٤٥٦٧٨٩'[Number(n)]));
   return '('+(key==='partyNumber'?`json_extract(${alias}.data,'$.partyType')=? AND `:'')+`trim(json_extract(${alias}.data,'$.${key}')) IN (?,?,?))`;
  }).join(' OR ');
  const q=source+'('+where+')';
  const hit=await db.prepare("SELECT json_extract(a.data,'$.name') AS name,json_extract(a.data,'$.contact') AS contact,json_extract(d.data,'$.contact') AS draftContact,json_extract(d.data,'$.nationalId') AS draftId"+q+" ORDER BY a.type,a.id LIMIT 1").bind(...args).first<{name:string;contact:string;draftContact:string;draftId:string}>();
  if(hit){
   const label=key==='nationalId'?'کد ملی مسئول':fields.partyType==='company'?'شناسه ملی شرکت':'کد ملی صاحب پرونده';
   const whom=key==='nationalId'&&(representativeDigits(hit.draftId)===national?hit.draftContact:hit.contact);
   return label+' قبلاً برای «'+(whom||hit.name)+'»'+(whom&&whom!==hit.name?' در پروندهٔ «'+hit.name+'»':'')+' ثبت شده است. شماره را اصلاح کنید یا پروندهٔ قبلی را بررسی کنید.';
  }
  guard?.('NOT EXISTS(SELECT 1'+q+')',...args);
  if(key==='nationalId'){
   const login=await db.prepare(`SELECT json_extract(a.data,'$.name') AS name FROM password_accounts p
    JOIN app_members m ON m.id=p.member_id
    JOIN flow_entities a ON a.id=COALESCE(json_extract(m.permissions,'$.salesAgentId'),json_extract(m.permissions,'$.roleAssignment.salesAgentId'))
    WHERE p.username=? AND a.type='sales_agent' AND a.id<>? AND json_extract(a.data,'$.profileTestOwner') IS NULL`).bind(national,id).first<{name:string}>();
   if(login)return 'کد ملی مسئول قبلاً برای حساب فروش «'+login.name+'» ثبت شده است. شماره را اصلاح کنید یا پروندهٔ قبلی را بررسی کنید.';
  }
 }
 return '';
}
// The sales dossier and its login share a member, not the lifetime of a username.
async function correctLinkedIdentity(db:D1Database,a:any,linked:PreviousMember,fields:any,now:string,guard:IdentityGuard,statements:D1PreparedStatement[]){
 const old=representativeDigits(a.data.nationalId),national=representativeNationalId(fields.nationalId||old);
 const party=representativeParty(fields,a.data);
 const oldKey=a.data.partyType?'representative-party:'+a.data.partyType+':'+a.data.partyNumber+':sales':'';
 const newKey=party?'representative-party:'+party.partyType+':'+party.partyNumber+':sales':'';
 if(old===national&&oldKey===newKey)return;
 if(oldKey&&!newKey)salesFail('حذف هویت ثبت‌شده مجاز نیست.',409);
 guard("EXISTS(SELECT 1 FROM app_members WHERE id=? AND revision=? AND permissions=?)",linked.id,linked.revision,linked.permissions);
 if(oldKey){
  const own="id=? AND type='representative_party_scope' AND json_extract(data,'$.agentId')=?";
  guard('EXISTS(SELECT 1 FROM flow_entities WHERE '+own+')',oldKey,a.id);
  if(newKey!==oldKey)guard('NOT EXISTS(SELECT 1 FROM flow_entities WHERE id=?)',newKey);
  statements.push(db.prepare("UPDATE flow_entities SET id=?,data=json_set(data,'$.responsibleId',?),updated=?,revision=revision+1 WHERE "+own).bind(newKey,national,now,oldKey,a.id));
 }else if(newKey){
  guard('NOT EXISTS(SELECT 1 FROM flow_entities WHERE id=?)',newKey);
  statements.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'representative_party_scope',?,1,?,?)").bind(newKey,JSON.stringify({agentId:a.id,responsibleId:national}),now,now));
 }
}

// Only an automatic account still using the source credentials follows an approved edit.
// Both roles on a shared account keep their existing member, permissions and histories.
async function syncInitialLogin(db:D1Database,a:any,linked:PreviousMember,fields:any,actor:string,now:string,guard:IdentityGuard,statements:D1PreparedStatement[]){
 const old=representativeDigits(a.data.nationalId),national=representativeDigits(fields.nationalId??old);
 if(national===old&&(!fields.mobile||fields.mobile===a.data.mobile))return false;
 const pending=`member_id=? AND username=? AND must_change=1 AND password_changed_at IS NULL
  AND EXISTS(SELECT 1 FROM access_audit WHERE target=? AND action='automatic_representative_account')`;
 const params=[linked.id,old,linked.id];
 const current=await db.prepare('SELECT version,password_hash FROM password_accounts WHERE '+pending)
  .bind(...params).first<{version:number;password_hash:string}>();
 if(!current)return false;
 const identity=representativeIdentity(national,fields.mobile??a.data.mobile);
 if(await db.prepare('SELECT 1 FROM password_accounts WHERE username=? AND member_id<>?').bind(identity.nationalId,linked.id).first())
  salesFail('کد ملی مسئول قبلاً به حساب دیگری متصل است.',409);
 // A concurrent personal change invalidates this transaction, including all revocations.
 guard('EXISTS(SELECT 1 FROM password_accounts WHERE '+pending+' AND version=?)',...params,current.version);
 guard('NOT EXISTS(SELECT 1 FROM password_accounts WHERE username=? AND member_id<>?)',identity.nationalId,linked.id);
 const unchanged=await verifyPassword(identity.mobile,current.password_hash);
 const hash=unchanged?current.password_hash:await hashPassword(identity.mobile);
 statements.push(
  db.prepare('UPDATE password_accounts SET username=?,password_hash=?,password_ciphertext=NULL,version=version+1 WHERE member_id=? AND version=?')
   .bind(identity.nationalId,hash,linked.id,current.version),
  db.prepare('DELETE FROM password_sessions WHERE member_id=?').bind(linked.id),
  db.prepare('UPDATE mcp_tokens SET revoked=1 WHERE subject IN (?,?)').bind(linked.id,'local:'+linked.id),
  db.prepare('DELETE FROM mcp_streams WHERE token_id IN (SELECT id FROM mcp_tokens WHERE subject IN (?,?))').bind(linked.id,'local:'+linked.id),
  db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'sales_initial_login_updated',?,?)")
   .bind(crypto.randomUUID(),actor,linked.id,JSON.stringify({agentId:a.id,usernameChanged:old!==national,passwordChanged:!unchanged}),now)
 );
 return true;
}

async function reviewChecks(db:D1Database,a:any,view:any,linked?:PreviousMember){
 const f=view.fields,flow=a.data.profileEnrollment;
 const errors:string[]=[];
 const conflict=await salesIdentityConflict(db,a.id,f);
 if(conflict)errors.push(conflict);
 if(!f.name||!f.contact||!view.detailsOnly&&(!f.nationalId||!f.mobile))errors.push('مشخصات مسئول کامل نیست.');
 if((flow.replaces||null)!==(linked?.id||null))errors.push('حساب متصل پس از ارسال تغییر کرده است.');
 if(view.detailsOnly&&f.mobile&&a.data.mobile!==f.mobile&&await db.prepare("SELECT id FROM flow_entities WHERE type='sales_agent' AND id<>? AND json_extract(data,'$.active')=1 AND json_extract(data,'$.mobile')=? LIMIT 1").bind(a.id,f.mobile).first())errors.push('موبایل در پروندهٔ فعال دیگری ثبت شده است.');
 if(!view.detailsOnly&&f.nationalId&&f.mobile){
  const [account,party,other,duplicate]=await Promise.all([
   db.prepare('SELECT member_id FROM password_accounts WHERE username=?').bind(f.nationalId).first<{member_id:string}>(),
   f.partyNumber&&db.prepare("SELECT id FROM flow_entities WHERE type='representative_party_scope' AND id=?").bind('representative-party:'+f.partyType+':'+f.partyNumber+':sales').first(),
   otherRepresentativeDossier(db,f,'sales'),
   ['representative','reseller'].includes(f.kind)&&(a.type==='sales_rep_application'||a.data.mobile!==f.mobile)&&
    db.prepare(`SELECT id FROM flow_entities WHERE type='sales_agent' AND id<>?
     AND json_extract(data,'$.active')=1 AND json_extract(data,'$.mobile')=? LIMIT 1`).bind(a.id,f.mobile).first(),
  ]);
  if(party)errors.push('برای این شخص یا شرکت پروندهٔ فروش ثبت شده است.');
  if(account&&account.member_id!==linked?.id&&other?.responsible!==f.nationalId)errors.push('کد ملی مسئول قبلاً حساب ورود دارد.');
  if(duplicate)errors.push('شمارهٔ موبایل در پروندهٔ فروش فعال دیگری ثبت شده است.');
 }
 return errors;
}
export async function readSalesEnrollment(db:D1Database,u:Session,a:any,editOnly=false){
 const {view,linked}=await enrollmentSnapshot(db,u,a,editOnly);
 if(!salesManager(u)||!u.isAdmin&&a.data.managerId&&a.data.managerId!==await memberId(u))return view;
 const {results:creditNotes}=await db.prepare(`SELECT json_extract(data,'$.note') AS note,json_extract(data,'$.name') AS name,created AS at
  FROM flow_entities WHERE type='rep_credit_review' AND json_extract(data,'$.agentId')=? ORDER BY created DESC`).bind(a.id).all();
 if(!view.canReview)return {...view,creditNotes};
 const flow=a.data.profileEnrollment;
 const [members,errors,queue]=await Promise.all([leadMembers(),reviewChecks(db,a,view,linked),pendingSalesEnrollments(db,u,await memberId(u))]);
 const experts=members.filter(leadEligible).map(({id,name})=>({id,name}));
 const author=correctionMember(a,members);
 const submitter=members.find(m=>m.id===flow.submitterMember);
 const ownerId=defaultSalesOwner(a,members);
 return {...view,creditNotes,review:{submittedAt:flow.submittedAt,submittedBy:submitter?.name||'کارشناس فروش',returnTo:author?.name||'کارشناس فروش',
  phone:a.data.phone||'',experts,ownerId,errors,queue:queue.map(w=>w.sourceId)}};
}
function retireSalesLogin(db:D1Database,old:PreviousMember,agentId:string,newId:string,actor:string,now:string){
 const subjects=['local:'+old.id,old.id,old.subject||old.id];
 return [
  db.prepare("UPDATE app_members SET status='disabled',permissions=?,updated=?,revision=revision+1 WHERE id=?").bind(JSON.stringify({read:[],write:[],eventStages:[]}),now,old.id),
  db.prepare("UPDATE password_accounts SET username='@replaced:'||member_id,password_hash='disabled',password_ciphertext=NULL,version=version+1,recovery_mobile=NULL,recovery_backup_hash=NULL,recovery_revision=recovery_revision+1 WHERE member_id=?").bind(old.id),
  db.prepare('DELETE FROM password_sessions WHERE member_id=?').bind(old.id),
  db.prepare('DELETE FROM password_recovery_challenges WHERE member_id=?').bind(old.id),
  db.prepare('DELETE FROM auth_passkey_challenges WHERE member_id=?').bind(old.id),
  db.prepare('DELETE FROM auth_passkeys WHERE member_id=?').bind(old.id),
  db.prepare('DELETE FROM role_preview_sessions WHERE member_id=?').bind(old.id),
  db.prepare('UPDATE mcp_tokens SET revoked=1 WHERE subject IN (?,?,?)').bind(...subjects),
  db.prepare('DELETE FROM mcp_streams WHERE token_id IN (SELECT id FROM mcp_tokens WHERE subject IN (?,?,?))').bind(...subjects),
  db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'replace_sales_representative_account',?,?)").bind(crypto.randomUUID(),actor,old.id,JSON.stringify({agentId,newMemberId:newId}),now)
 ];
}

export async function prepareSalesEnrollment(db:D1Database,u:Session,a:any,b:any,now:string,members:{id:string;status:string;permissions:string}[],guard?:IdentityGuard){
 const {view,linked}=await enrollmentSnapshot(db,u,a,b.identityEdit===true&&['rep_enrollment_submit','rep_enrollment_save'].includes(b.mode)),previous=a.data.profileEnrollment||{};
 const statements:D1PreparedStatement[]=[],next={...a.data};
 function location(){
  try{return normalizeIranLocation(b.province,b.city,a.data)}catch(e){return salesFail((e as Error).message,400)}
 }
 const kind=b.kind??view.fields.kind;
 const editedParty=()=>{
  const party=representativeParty(b,view.fields,b.mode==='rep_enrollment_save');
  if(view.detailsOnly){
   if(a.data.partyType&&!party)salesFail('نوع شخص و شناسهٔ صاحب پرونده را کامل کنید.',400);
   if(!view.canCorrectId&&(party?.partyType!==a.data.partyType||party?.partyNumber!==a.data.partyNumber))
    salesFail('هویت نمایندگی دارای حساب نیاز به بررسی مدیر دارد.',409);
  }
  return party;
 };
 const correction=()=>{
  const updated=b.mobile===undefined?{}:{mobile:representativeMobile(b.mobile)};
  if(!view.canCorrectId){
   if(b.nationalId&&representativeDigits(b.nationalId)!==representativeDigits(a.data.nationalId))salesFail('اجازه اصلاح کد ملی این حساب را ندارید.',403);
   return updated;
  }
  if(b.nationalId===undefined)return updated;
  const nationalId=representativeNationalId(b.nationalId);
  return {...updated,nationalId};
 };
 if(!Object.hasOwn(partnerKinds,kind))salesFail('نوع خریدار معتبر نیست.',400);
 if(['rep_enrollment_save','rep_enrollment_submit'].includes(b.mode)&&(view.canEditDetails||view.canSubmit||view.canResubmit)){
  const conflict=await salesIdentityConflict(db,a.id,b,guard);
  if(conflict)salesFail(conflict,409);
 }
 if(b.mode==='rep_enrollment_save'){
  if(!view.canSubmit&&!view.canEditDetails)salesFail('ویرایش این پرونده مجاز نیست.',403);
  const party=editedParty();
  const fields={...party,...contactFields(b,party?.partyType),kind,...location(),name:sreq(b.name,200),contact:stxt(b.contact||'',200),...(view.detailsOnly?correction():{nationalId:representativeDigits(stxt(b.nationalId||'',20)),mobile:stxt(b.mobile||'',20)}),address:stxt(b.address||'',2000)};
  statements.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'rep_sales_enrollment',?,1,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=flow_entities.revision+1,updated=excluded.updated WHERE flow_entities.type='rep_sales_enrollment'").bind(draftKey(a.id),JSON.stringify(fields),now,now));
  if(view.identityEdit)next.profileEnrollment={...previous,identityEdit:true};
  if(a.type==='sales_rep_application')Object.assign(next,{name:fields.name,kind});
 }else if(b.mode==='rep_enrollment_submit'){
  if(!view.canSubmit&&!view.canEditDetails&&!view.canResubmit)salesFail('پرونده در انتظار بررسی است.',409);
  const submitterMember=await memberId(u);
  const hasReviewer=members.some(m=>m.status==='active'&&m.id!==submitterMember&&(!a.data.managerId||m.id===a.data.managerId)&&salesManager({isAdmin:false,permissions:storedAccessPermissions(m.permissions)} as Session));
  if(!hasReviewer)salesFail('مدیر فروش فعال برای بررسی این پرونده پیدا نشد. مدیر مسئول نماینده را در تخصیص خریداران بررسی کنید.',409);
  const party=editedParty();
  const fields={...party,...contactFields(b,party?.partyType),kind,...location(),name:sreq(b.name,200),contact:sreq(b.contact,200),...(view.detailsOnly?correction():representativeIdentity(b.nationalId,b.mobile)),address:stxt(b.address??a.data.address??'',2000)};
  statements.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'rep_sales_enrollment',?,1,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated=excluded.updated,revision=flow_entities.revision+1 WHERE flow_entities.type='rep_sales_enrollment'").bind(draftKey(a.id),JSON.stringify(fields),now,now));
  next.profileEnrollment={...previous,identityEdit:view.identityEdit,reason:'',state:'pending',submittedBy:u.userId,submitterMember,submittedAt:now,replaces:linked?.id||null};
 }else{
  if(!view.canReview)salesFail('این مرحله با مدیر فروش مسئول و پس از ارسال پرونده است.',403);
  const approved=b.mode==='rep_enrollment_approve';
  let accountId='';
  if(approved){
   if(b.ownerId!==undefined){
    if(!leadEligible(members.find(m=>m.id===b.ownerId)))salesFail('کارشناس فروش فعال انتخاب کنید.',400);
    next.ownerId=b.ownerId;
   }else if(a.type==='sales_rep_application'||!next.ownerId){
    next.ownerId=defaultSalesOwner(a,members);
    if(!next.ownerId)salesFail('ثبت‌کننده دسترسی فعال فروش ندارد. کارشناس مسئول را انتخاب کنید.',400);
   }
   const errors=await reviewChecks(db,a,view,linked);
   if(errors.length)salesFail(errors.join(' '),409);
   const fields=await pendingFields(db,a.id);
   if(!fields)salesFail('اطلاعات ارسالی پیدا نشد.',409);
   let initialUpdated=false;
   if(view.detailsOnly){
    accountId=linked?.id||'';
    const conflict=await salesIdentityConflict(db,a.id,fields,guard);
    if(conflict)salesFail(conflict,409);
    if(linked&&(fields.nationalId||fields.partyNumber!==a.data.partyNumber)){
     if(!guard)throw Error('Missing transaction guard');
     await correctLinkedIdentity(db,a,linked,fields,now,guard,statements);
    }
    if(fields.mobile&&fields.mobile!==a.data.mobile){
     if(!guard)throw Error('Missing transaction guard');
     guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='sales_agent' AND id<>? AND json_extract(data,'$.active')=1 AND json_extract(data,'$.mobile')=?)",a.id,fields.mobile);
     if(linked)next.contactMobileChanged=true;
    }
    if(linked){
     if(!guard)throw Error('Missing transaction guard');
     initialUpdated=await syncInitialLogin(db,a,linked,fields,u.userId,now,guard,statements);
     if(initialUpdated)delete next.contactMobileChanged;
    }
   }else{
   const account=await automaticRepresentativeAccount(db,{agentId:a.id,name:fields.contact,nationalId:fields.nationalId,mobile:fields.mobile,kind:'sales',active:true,party:representativeParty(fields)},u.userId,now,linked?.id);
   accountId=account.summary.memberId;
   if(linked)statements.push(...retireSalesLogin(db,linked,a.id,accountId,u.userId,now));
   statements.push(...account.statements);
   delete next.contactMobileChanged;
   }
   if(a.type==='sales_agent'&&view.changes.length){
    const snapshot=(side:'before'|'after')=>JSON.stringify({operationId:b.id,submittedBy:previous.submittedBy,submittedAt:previous.submittedAt,fields:Object.fromEntries(view.changes.map(c=>[c.label,initialUpdated&&c.label==='موبایل مسئول'?'••••'+c[side].slice(-4):c[side]]))});
    statements.push(db.prepare("INSERT INTO access_audit(id,actor,target,action,before,after,at) VALUES(?,?,?,'sales_buyer_identity_approved',?,?,?)").bind(crypto.randomUUID(),u.userId,a.id,snapshot('before'),snapshot('after'),now));
   }
   Object.assign(next,fields,{active:true});
   // Keep the manager's private assessment outside the buyer's shared history and notification.
   const note=stxt(b.creditNote??'',1000);
   if(note)statements.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'rep_credit_review',?,1,?,?)")
    .bind('rep-credit-review:'+b.id,JSON.stringify({agentId:a.id,note,actor:u.userId,name:u.name,revision:a.revision}),now,now));
   const recipient=members.find(m=>m.id===previous.submitterMember&&leadEligible(m)) as {id:string;name?:string}|undefined;
   if(recipient&&!trainingContext.getStore()&&!u.profileReview&&!a.data.profileTestOwner){
    const sender='@system:sales-review',senderName='هم‌نفس · مدیر فروش',thread='sales-review:'+b.id;
    const body='مدیر فروش پروندهٔ «'+fields.name+'» را تأیید کرد و مرحلهٔ بررسی پایان یافت.';
    const data={sender,senderName,recipientType:'person',recipientId:recipient.id,recipientName:recipient.name,kind:'message',title:'تأیید پروندهٔ فروش',lastMessage:body,state:'open',priority:'normal'};
    const insert="INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)";
    statements.push(db.prepare(insert).bind(thread,'inbox_thread',JSON.stringify(data),now,now),
     db.prepare(insert).bind('inbox-msg:'+thread,'inbox_message',JSON.stringify({thread,body,mode:'create',author:sender,authorName:senderName,sentRevision:1}),now,now),
     advanceDirectCursor(db,directCursorId(recipient.id,sender),now),advanceDirectCursor(db,directMailboxCursorId(recipient.id),now));
   }
   statements.push(db.prepare("DELETE FROM flow_entities WHERE id=? AND type='rep_sales_enrollment'").bind(draftKey(a.id)));
  }
  next.profileEnrollment={...previous,state:approved?'approved':'returned',...(approved?{identityEdit:false,...(view.identityEdit?{}:{accountId})}:{}),reviewedBy:u.userId,reviewedAt:now,reason:approved?'':sreq(b.notes,1000)};
 }
 return {next,statements,linked};
}
