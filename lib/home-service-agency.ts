import {AccessError} from './authorization';
import {storage} from './storage';
import type {Session} from './permissions';
import {agencyAccess,agencyStatus} from './home-service-agency-access';
import {automaticRepresentativeAccount,identifyExistingRepresentative,otherRepresentativeDossier,representativeParty,representativeDigits,representativeMobile,representativeNationalId} from './representative-account';
import {digest} from './password-auth';
import {servicePartText} from './service-parts';
import {contractWarning,serviceContractRows} from './service-contracts';
import {decode,date,req,txt} from './after-sales';
import {coverageRows} from './service-coverage';
import {normalizeIranLocation} from './iran-locations';
import {serviceCreditExposure} from './service-commercial-contract';

const agencyFilter="type='as_agent' AND json_extract(data,'$.domain')='home'";
const sequenceId='home-service-agency-sequence';
const memberScope="(json_extract(m.permissions,'$.serviceAgentId')=? OR json_extract(m.permissions,'$.roleAssignment.serviceAgentId')=?)";

async function scopedLogin(db:D1Database,agentId:string) {
 return db.prepare(`SELECT m.status,a.username FROM app_members m LEFT JOIN password_accounts a ON a.member_id=m.id
  WHERE ${memberScope} ORDER BY m.status='active' DESC,a.username IS NOT NULL DESC,m.id LIMIT 1`).bind(agentId,agentId)
  .first<{status:string;username:string|null}>();
}

async function agencyRow(id: string) {
 const row=await storage().prepare('SELECT * FROM flow_entities WHERE id=? AND '+agencyFilter).bind(id).first();
 if(!row)throw new AccessError('پروندهٔ نمایندگی پیدا نشد.',404);
 return decode(row);
}

function agencyListItem(row: any) {
 const {data:d}=row;
 return {
  id:row.id,revision:row.revision,code:d.code,name:d.name||'',mobile:d.mobile||d.phone||'',
  contactName:d.contactName||d.contact||'',city:d.city||'',province:d.province||'',status:agencyStatus(d)
 };
}

const followupPrefix=(id:string)=>'followup:'+encodeURIComponent(id)+':';

async function project(row: any) {
 const {data:d}=row,login=await scopedLogin(storage(),row.id),sales=await otherRepresentativeDossier(storage(),d,'service');
 const notes=await storage().prepare("SELECT data FROM flow_entities WHERE type='home_agency_followup' AND id BETWEEN ? AND ? ORDER BY created DESC,id DESC LIMIT 50")
  .bind(followupPrefix(row.id),followupPrefix(row.id)+'~').all<{data:string}>();
 return {
  ...agencyListItem(row),hasSalesDossier:!!sales,salesAgentId:sales?.agent||'',active:d.active===true,address:d.address||'',coverage:d.coverage||[],
  followups:notes.results.reverse().map(note=>JSON.parse(note.data)),
  partyType:d.partyType,partyNumber:d.partyNumber,nationalId:d.nationalId||'',contactName:d.contactName||d.contact||'',
  loginStatus:!login?'missing':login.status==='active'&&login.username?'ready':'needs_review',
  canEnroll:!login&&!d.serviceTermination,terminated:!!d.serviceTermination,
  reason:d.onboarding?.reason||'',history:d.onboarding?.history||[],
  training:d.agencyTraining||[],evaluations:d.agencyEvaluations||[]
 };
}

export async function homeAgencyWorkspace(u: Session, q: URLSearchParams) {
 const rights=agencyAccess(u);
 if(!rights.edit)throw new AccessError('دسترسی پروندهٔ نمایندگی خدمات خانگی لازم است.',403);
 if(q.has('id')){
  const row=await agencyRow(req(q.get('id')));
  if(q.get('desk')==='overview'){
   const db=storage();
   const amounts=await db.prepare('SELECT debit,credit FROM service_ledger WHERE agent_id=?').bind(row.id).all();
   const debt=serviceCreditExposure(amounts.results),limit=row.data.creditLimitRial;
   const counts=await db.prepare(`SELECT
    SUM(CASE WHEN type='as_order' AND json_extract(data,'$.state')='requested' THEN 1 ELSE 0 END) AS orders,
    SUM(CASE WHEN type='as_case' AND json_extract(data,'$.state') NOT IN ('closed','resolved','returned') THEN 1 ELSE 0 END) AS repairs,
    SUM(CASE WHEN type='as_return_parcel' THEN (SELECT COUNT(*) FROM json_each(data,'$.cartons') c WHERE json_extract(c.value,'$.state') IN ('sent','with_driver','office_partial') OR (json_extract(c.value,'$.state')='received' AND EXISTS (SELECT 1 FROM json_each(c.value,'$.items') i WHERE json_type(i.value,'$.review') IS NULL))) ELSE 0 END) AS cartons
    FROM flow_entities WHERE type IN ('as_order','as_case','as_return_parcel') AND json_extract(data,'$.domain')='home' AND json_extract(data,'$.agentId')=?`).bind(row.id).first();
   const recent=await db.prepare(`SELECT id,type,updated AS at,json_extract(data,'$.state') AS state
    FROM flow_entities WHERE type IN ('as_order','as_case','as_return_parcel','as_service_contract')
    AND json_extract(data,'$.domain')='home' AND json_extract(data,'$.agentId')=?
    ORDER BY updated DESC,id LIMIT 4`).bind(row.id).all();
   return {recent:recent.results,orders:counts?.orders??0,repairs:counts?.repairs??0,cartons:counts?.cartons??0,debt:String(debt),credit:limit==null?null:String(BigInt(limit)>debt?BigInt(limit)-debt:BigInt(0))};
  }
  return {rights,agency:await project(row)};
 }
 if(q.has('contract')) {
  const c=await storage().prepare("SELECT data FROM flow_entities WHERE id=? AND type='as_service_contract' AND json_extract(data,'$.domain')='home'").bind(req(q.get('contract'))).first();
  if(!c)throw new AccessError('قرارداد پیدا نشد.',404);
  return {rights,agency:await project(await agencyRow(JSON.parse(String(c.data)).agentId))};
 }
 if(q.has('summary')) {
  const rows=await serviceContractRows();
  const warnings=rows.filter(row=>row.type==='as_service_contract').flatMap(c=>{
   const warning=contractWarning(c,rows);
   return warning?[{id:c.id,agentId:warning.agent.id,title:warning.title,daysRemaining:warning.daysRemaining}]:[];
  }).sort((a,b)=>a.daysRemaining-b.daysRemaining);
  const orders=await storage().prepare(`SELECT o.id,json_extract(o.data,'$.agentId') AS agentId,json_extract(a.data,'$.name') AS name,o.created
   FROM flow_entities o JOIN flow_entities a ON a.id=json_extract(o.data,'$.agentId') AND a.type='as_agent' AND json_extract(a.data,'$.domain')='home'
   WHERE o.type='as_order' AND json_extract(o.data,'$.domain')='home' AND json_extract(o.data,'$.state')='requested' ORDER BY o.created,o.id LIMIT 3`).all();
  return {rights,warnings:warnings.slice(0,2),orders:orders.results};
 }
 const page=Number(q.get('page')||1),search=servicePartText(representativeDigits(txt(q.get('q')||'',100)));
 if(!Number.isSafeInteger(page)||page<1||page>1000000)throw new AccessError('شمارهٔ صفحه معتبر نیست.',400);
 const status=q.get('status')||'';
 if(status&&(!rights.manager||status!=='pending'))throw new AccessError('دسترسی بررسی پرونده لازم است.',403);
 const condition=agencyFilter+(status?" AND json_extract(data,'$.onboarding.state')='pending'":'')+
  (search?" AND instr(lower(replace(replace(replace(COALESCE(json_extract(data,'$.name'),'')||' '||COALESCE(json_extract(data,'$.contactName'),json_extract(data,'$.contact'),'')||' '||COALESCE(json_extract(data,'$.city'),'')||' '||COALESCE(json_extract(data,'$.province'),'')||' '||COALESCE(json_extract(data,'$.code'),'')||' '||COALESCE(json_extract(data,'$.mobile'),'')||' '||COALESCE(json_extract(data,'$.phone'),''),'ي','ی'),'ك','ک'),char(8204),' ')),?)>0":'');
 const args=search?[search]:[];
 if(q.get('desk')==='quick'){
  const rows=await storage().prepare(`SELECT id,json_extract(data,'$.name') name,COALESCE(json_extract(data,'$.contactName'),json_extract(data,'$.contact')) contactName,json_extract(data,'$.city') city,json_extract(data,'$.code') code FROM flow_entities WHERE ${condition} ORDER BY updated DESC,id LIMIT 4`).bind(...args).all();
  return {agencies:rows.results.slice(0,3),more:rows.results.length>3};
 }
 const db=storage(),count=await db.prepare('SELECT count(*) AS n FROM flow_entities WHERE '+condition).bind(...args).first<{n:number}>();
 const total=count?.n||0;
 const rows=(await db.prepare('SELECT * FROM flow_entities WHERE '+condition+' ORDER BY CASE WHEN json_extract(data,\'$.onboarding.state\')=\'pending\' THEN 0 ELSE 1 END, updated DESC,id LIMIT 24 OFFSET ?').bind(...args,(page-1)*24).all()).results;
 return {rights,agencies:rows.map(decode).map(agencyListItem),page,pages:Math.max(1,Math.ceil(total/24)),total};
}

export async function applyHomeAgency(u: Session,b: any,retry=true):Promise<any> {
 const rights=agencyAccess(u);
 if(!rights.edit)throw new AccessError('دسترسی ویرایش پروندهٔ نمایندگی لازم است.',403);
 const mode=req(b.mode),operationId=req(b.id);
 if(!['save','submit','approve','return','training','evaluation','followup'].includes(mode)||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(operationId)||b.confirmed!==true)
  throw new AccessError('عملیات و تأیید ثبت معتبر نیست.',400);
 if((mode==='approve'||mode==='return')&&!rights.manager)throw new AccessError('تعیین تکلیف پرونده با مدیر خدمات خانگی است.',403);
 const db=storage(),request=JSON.stringify(b),signature='sha256:'+await digest(request),now=new Date().toISOString(),agentId=b.agentId?req(b.agentId):operationId;
 async function repeated() {
  const op=await db.prepare('SELECT kind,payload,actor FROM inventory_operations WHERE id=?').bind(operationId).first();
  if(!op)return null;
  if(op.kind!=='home_service_agency_'+mode||op.actor!==u.userId||(op.payload!==signature&&op.payload!==request))
   throw new AccessError('شناسهٔ عملیات برای درخواست دیگری استفاده شده است.',409);
  return {saved:true,repeated:true,agency:await project(await agencyRow(agentId))};
 }
 const prior=await repeated();
 if(prior)return prior;
 const old=b.agentId?await agencyRow(agentId):null;
 if(old&&b.revision!==old.revision)throw new AccessError('پرونده تغییر کرده است. آن را تازه کنید.',409);
 if(!old&&!['save','submit'].includes(mode))throw new AccessError('پرونده را ابتدا ثبت کنید.',400);
 const state=old?agencyStatus(old.data):'draft';
 const actor={by:u.userId,name:u.name,at:now,profile:u.profileReview?.id||''};
 const previous=old?.data||{domain:'home',agentId,active:false};
 let next={...previous},guardSql=old?'EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)':'NOT EXISTS(SELECT 1 FROM flow_entities WHERE id=?)';
 const guardArgs: (string|number)[]=old?[agentId,old.revision]:[agentId];
 const writes:D1PreparedStatement[]=[];
 if(mode==='followup'){
  // Keep internal notes out of the representative record shared with other workspaces.
  const note={id:operationId,...actor,notes:req(b.notes,1500),day:b.day?date(b.day):''};
  writes.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'home_agency_followup',?,1,?,?)")
   .bind(followupPrefix(agentId)+operationId,JSON.stringify(note),now,now));
 }else if(mode==='training'||mode==='evaluation') {
  if(!old?.data.active)throw new AccessError('نمایندگی باید فعال باشد.',409);
  const model=txt(b.productId,200),statuses=mode==='training'?['planned','completed']:['pending','passed','retrain'];
  if((mode==='evaluation'&&!model)||!statuses.includes(b.status))throw new AccessError('نتیجه یا محصول معتبر را انتخاب کنید.',400);
  if(model) {
   if(!await db.prepare("SELECT id FROM records WHERE id=? AND kind='product'").bind(model).first())
    throw new AccessError('محصول پیدا نشد.',404);
   guardSql+=" AND EXISTS(SELECT 1 FROM records WHERE id=? AND kind='product')";
   guardArgs.push(model);
  }
  const key=mode==='training'?'agencyTraining':'agencyEvaluations';
  next[key]=[...(previous[key]||[]),{id:operationId,...actor,title:mode==='training'?req(b.title,200):'',productId:model,day:date(b.day),status:b.status,notes:txt(b.notes,2000)}];
 }else{
  const login=old?await scopedLogin(db,agentId):null;
  let target=state,reason='',creatingLogin=false;
  if(mode==='approve'||mode==='return') {
   if(state!=='pending')throw new AccessError('پرونده در انتظار تأیید مدیر نیست.',409);
   if(mode==='approve'&&previous.onboarding?.submittedBy===u.userId&&!u.profileReview)
    throw new AccessError('تأیید باید با حساب مدیر دیگری انجام شود.',403);
   target=mode==='approve'?'active':'returned';
   creatingLogin=mode==='approve';
   if(mode==='return')reason=req(b.notes,2000);
  }else{
   if(state==='pending')throw new AccessError('پرونده در نوبت بررسی مدیر است.',409);
   if(mode==='submit'&&login)throw new AccessError('این نمایندگی از قبل حساب دارد. حساب موجود را بررسی کنید.',409);
   if(mode==='submit'&&previous.serviceTermination)throw new AccessError('برای نمایندگی دارای قطع همکاری، ابتدا وضعیت قرارداد را تعیین تکلیف کنید.',409);
   const mobile=representativeMobile(b.mobile);
   const name=txt(b.name,200);
   if((mode==='submit'||state==='active'||state==='inactive')&&!name)throw new AccessError('نام نمایندگی لازم است.',400);
   let location,coverage;
   try{location=normalizeIranLocation(b.province,b.city,previous);coverage=coverageRows(b.coverage??previous.coverage);}catch(error){throw new AccessError((error as Error).message,400);}
   const national=representativeDigits(b.nationalId??previous.nationalId);
   if(login&&national!==representativeDigits(previous.nationalId))throw new AccessError('برای تغییر هویت حساب موجود، مدیر سامانه باید حساب را بررسی کند.',409);
   const nationalId=mode==='submit'||national&&!login?representativeNationalId(national):previous.nationalId||'';
   const party=representativeParty(b,previous,mode==='save');
   if(login&&party&&!previous.partyType&&rights.manager)writes.push(await identifyExistingRepresentative(db,'service',agentId,party,previous.nationalId,now));
   else if(login&&party&&(party.partyType!==previous.partyType||party.partyNumber!==previous.partyNumber))throw new AccessError('هویت نمایندگی دارای حساب نیاز به بررسی مدیر دارد.',409);
   Object.assign(next,party,{name,mobile,nationalId,contactName:txt(b.contactName??previous.contactName??previous.contact,100),
    phone:previous.phone&&previous.phone!==previous.mobile?previous.phone:mobile,city:location.city,
    province:location.province,address:txt(b.address,1000),coverage});
   if(mode==='submit'){
    creatingLogin=rights.manager&&(!old||state==='draft'&&previous.onboarding?.history?.[0]?.by===u.userId);
    target=creatingLogin?'active':'pending';
   }
  }
  // A legacy agency can keep operating while its first login is being reviewed.
  next.active=creatingLogin||previous.active===true;
  if(mode==='submit'||creatingLogin){
   guardSql+=" AND NOT EXISTS(SELECT 1 FROM app_members m WHERE "+memberScope+")";
   guardArgs.push(agentId,agentId);
  }
  if(creatingLogin){
   if(login)throw new AccessError('این نمایندگی از قبل حساب دارد. حساب موجود را بررسی کنید.',409);
   if(previous.serviceTermination)throw new AccessError('پرونده دارای قطع همکاری است.',409);
   if(!next.nationalId)throw new AccessError('کد ملی ثبت نشده است. پرونده را برای تکمیل برگردانید.',400);
   const account=await automaticRepresentativeAccount(db,{agentId,name:next.contactName||req(next.name,200),nationalId:next.nationalId,mobile:next.mobile,kind:'service',domain:'home',active:true,party:representativeParty(next)},u.userId,now);
   writes.push(...account.statements);
  }
  if(!old||previous.onboarding||mode!=='save')next.onboarding={...previous.onboarding,state:target,reason:reason||(target==='returned'?previous.onboarding?.reason:'')||'',
   submittedBy:mode==='submit'?u.userId:previous.onboarding?.submittedBy,
   history:[...(previous.onboarding?.history||[]),{...actor,mode,state:target,...(reason?{reason}:{})}]};
 }
 if(!old){
  const seq=await db.prepare('SELECT revision,data FROM flow_entities WHERE id=?').bind(sequenceId).first();
  const highest=await db.prepare("SELECT MAX(CAST(substr(json_extract(data,'$.code'),4) AS INTEGER)) n FROM flow_entities WHERE type='as_agent' AND json_extract(data,'$.code') GLOB 'KH-[0-9]*'").first<{n:number|null}>();
  const number=Math.max(Number(seq?JSON.parse(String(seq.data)).number:0),highest?.n||0)+1;
  next.code='KH-'+String(number).padStart(5,'0');
  guardSql+=" AND COALESCE((SELECT revision FROM flow_entities WHERE id=?),0)=? AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='as_agent' AND json_extract(data,'$.code')=?)";
  guardArgs.push(sequenceId,Number(seq?.revision||0),next.code);
  writes.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'as_agency_sequence',?,1,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=flow_entities.revision+1,updated=excluded.updated").bind(sequenceId,JSON.stringify({number}),now,now));
 }
 writes.push(old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(next),now,agentId,old.revision):
  db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'as_agent',?,1,?,?)").bind(agentId,JSON.stringify(next),now,now));
 if(['approve','return'].includes(mode))writes.push(db.prepare("UPDATE duty_runs SET state='completed',revision=revision+1,updated=? WHERE template_id=? AND state NOT IN ('completed','cancelled')").bind(now,'home-agency-approval:'+agentId));
 writes.push(db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,agentId,'home_service_agency_'+mode,
  JSON.stringify({operationId,state:agencyStatus(next),code:next.code,...actor}),now));
 try{
  await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,CASE WHEN '+guardSql+' THEN 1 ELSE 0 END)')
   .bind(operationId,'home_service_agency_'+mode,signature,u.userId,now,...guardArgs),...writes]);
 }catch(error){
  const result=await repeated();
  if(result)return result;
  if(retry&&next.partyNumber&&/unique.*password_accounts.username/i.test(String(error)))return applyHomeAgency(u,b,false);
  throw error;
 }
 return {saved:true,agency:await project(await agencyRow(agentId))};
}
