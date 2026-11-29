import {AccessError} from './authorization';
import {hashPassword} from './password-auth';
import {validatePermissions} from './permissions';
export const representativeDigits=(v:unknown)=>String(v??'').trim().replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
export function representativeNationalId(national:unknown){
 const nationalId=representativeDigits(national);
 if(!/^\d{10}$/.test(nationalId)||/^(\d)\1{9}$/.test(nationalId))throw new AccessError('کد ملی مسئول نمایندگی باید ۱۰ رقم باشد و همه ارقام یکسان نباشند.',400);
 return nationalId;
}
export function representativeMobile(mobile:unknown){
 const phone=representativeDigits(mobile).replace(/[\s()-]/g,'').replace(/^(\+98|0098)/,'0');
 if(!/^09\d{9}$/.test(phone))throw new AccessError('شماره موبایل مسئول نمایندگی باید ۱۱ رقم و با ۰۹ شروع شود.',400);
 return phone;
}
export function representativeIdentity(national:unknown,mobile:unknown){
 return {nationalId:representativeNationalId(national),mobile:representativeMobile(mobile)};
}
// Appended to the caller's business transaction: failure leaves neither an orphan account nor an orphan representative.
export type RepresentativeParty={partyType:'person'|'company';partyNumber:string};
export function representativeParty(input:any,previous?:any,partial=false):RepresentativeParty|undefined{
 const type=input.partyType??previous?.partyType;
 if(type===undefined||type==='')return undefined;
 if(type!=='person'&&type!=='company')throw new AccessError('نوع نمایندگی معتبر نیست.',400);
 const number=representativeDigits(input.partyNumber??previous?.partyNumber);
 if(!(partial&&!number)&&(!(type==='person'?/^\d{10}$/:/^\d{11}$/).test(number)||/^(\d)\1+$/.test(number)))throw new AccessError(type==='person'?'کد ملی صاحب نمایندگی باید ۱۰ رقم باشد.':'شناسه ملی شرکت باید ۱۱ رقم باشد.',400);
 return {partyType:type,partyNumber:number};
}

export async function otherRepresentativeDossier(db:D1Database,fields:any,kind:'sales'|'service'){
 const {partyType,partyNumber}=fields||{};
 if(!partyType||!partyNumber)return null;
 return db.prepare("SELECT json_extract(data,'$.agentId') AS agent,json_extract(data,'$.responsibleId') AS responsible FROM flow_entities WHERE id=? AND type='representative_party_scope'").bind('representative-party:'+partyType+':'+partyNumber+':'+(kind==='sales'?'service':'sales')).first<{agent:string;responsible:string}>();
}
export async function identifyExistingRepresentative(db:D1Database,kind:'sales'|'service',agentId:string,party:RepresentativeParty,nationalId:unknown,now:string){
 const scope=kind==='sales'?'salesAgentId':'serviceAgentId';
 const responsible=representativeNationalId(nationalId);
 const matches=await db.prepare("SELECT m.id FROM app_members m JOIN password_accounts a ON a.member_id=m.id WHERE a.username=? AND m.status='active' AND json_extract(m.permissions,?)=? AND EXISTS(SELECT 1 FROM access_audit WHERE target=m.id AND action='automatic_representative_account')").bind(responsible,'$.'+scope,agentId).first();
 if(!matches)throw new AccessError('هویت مسئول پرونده قبلی نیاز به بررسی مدیر حساب‌ها دارد.',409);
 return db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'representative_party_scope',?,1,?,?)").bind('representative-party:'+party.partyType+':'+party.partyNumber+':'+kind,JSON.stringify({agentId,responsibleId:responsible}),now,now);
}
export async function automaticRepresentativeAccount(db:D1Database,args:{agentId:string;name:string;nationalId:unknown;mobile:unknown;kind:'sales'|'service';domain?:string;active:boolean;party?:RepresentativeParty},actor:string,now:string,replacingMemberId?:string){
 const identity=representativeIdentity(args.nationalId,args.mobile),memberId=crypto.randomUUID();
 let owner=await db.prepare('SELECT member_id FROM password_accounts WHERE username=?').bind(identity.nationalId).first<{member_id:string}>();
 const party=args.party,claim=party?'representative-party:'+party.partyType+':'+party.partyNumber+':'+args.kind:'';
 const claims:D1PreparedStatement[]=[];
 const other=await otherRepresentativeDossier(db,party,args.kind);
 if(party){
  const existing=await db.prepare("SELECT id FROM flow_entities WHERE id=?").bind(claim).first();
  if(existing)throw new AccessError('برای این شخص یا شرکت قبلاً پرونده همین نوع نمایندگی ثبت شده است.',409);
  claims.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'representative_party_scope',?,1,?,?)").bind(claim,JSON.stringify({agentId:args.agentId,responsibleId:identity.nationalId}),now,now));
 }
 if(other?.responsible===identity.nationalId){
  const prior=await db.prepare("SELECT id FROM app_members WHERE json_extract(permissions,?)=? AND status!='deleted' LIMIT 2").bind(args.kind==='sales'?'$.serviceAgentId':'$.salesAgentId',other.agent).all<{id:string}>();
  if(prior.results.length!==1||owner&&owner.member_id!==prior.results[0].id)throw new AccessError('تطبیق حساب نمایندگی نیاز به بررسی دارد.',409);
  owner={member_id:prior.results[0].id};
 }
 if(owner&&owner.member_id!==replacingMemberId&&other?.responsible===identity.nationalId&&!replacingMemberId&&args.active&&(args.kind==='sales'||args.domain==='home')){
  const opposite=args.kind==='sales'?'service':'sales';
  const member=await db.prepare("SELECT permissions,revision FROM app_members WHERE id=? AND status='active' AND subject IS NULL AND NOT EXISTS(SELECT 1 FROM app_identity WHERE subject IN (app_members.id,'local:'||app_members.id)) AND EXISTS(SELECT 1 FROM access_audit WHERE target=app_members.id AND action='automatic_representative_account')").bind(owner.member_id).first<{permissions:string;revision:number}>();
  const old=member&&validatePermissions(JSON.parse(member.permissions));
  if(member&&old&&other&&old.roleAssignment?.roles.length===1&&old.roleAssignment.roles[0]===opposite+'_agent'&&(opposite==='sales'?old.salesAgentId===other.agent:old.serviceAgentId===other.agent&&old.serviceDomains?.[0]==='home')){
   const permissions=validatePermissions({roleAssignment:{roles:['sales_agent','service_agent'],salesAgentId:args.kind==='sales'?args.agentId:other.agent,serviceAgentId:args.kind==='service'?args.agentId:other.agent,serviceDomains:['home']}});
   claims.push(db.prepare("UPDATE app_members SET permissions=?,updated=?,revision=revision+1 WHERE id=? AND revision=? AND status='active'").bind(JSON.stringify(permissions),now,owner.member_id,member.revision),
    db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,CASE WHEN changes()=1 THEN ? ELSE NULL END,'link_representative_account',?,?)").bind(crypto.randomUUID(),actor,owner.member_id,JSON.stringify({agentId:args.agentId,kind:args.kind}),now));
   return {statements:claims,identity,summary:{created:false,memberId:owner.member_id,username:identity.nationalId,mustChangePassword:false}};
  }
 }
 if(owner&&owner.member_id!==replacingMemberId)throw new AccessError('این کد ملی قبلاً حساب ورود دارد؛ حساب موجود را بررسی کنید.',409);
 const p=validatePermissions({roleAssignment:args.kind==='sales'?{roles:['sales_agent'],salesAgentId:args.agentId}:{roles:['service_agent'],serviceAgentId:args.agentId,serviceDomains:[args.domain!]}});
 const statements=[...claims,
 db.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,revision,created,updated) VALUES(?,?,?,?,?,?,1,?,?)").bind(memberId,memberId+'@local.invalid',args.name,args.kind==='sales'?'نماینده فروش':'نماینده خدمات',args.active?'active':'disabled',JSON.stringify(p),now,now),
 db.prepare('INSERT INTO password_accounts(member_id,username,password_hash,version,must_change) VALUES(?,?,?,1,1)').bind(memberId,identity.nationalId,await hashPassword(identity.mobile)),
 db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),actor,memberId,'automatic_representative_account',JSON.stringify({agentId:args.agentId,kind:args.kind,mustChangePassword:true}),now)
 ];
 return {statements,identity,summary:{created:true,memberId,username:identity.nationalId,mustChangePassword:true}};
}

export async function initialRepresentativeAccount(db:D1Database,agentId:string,kind:'sales'|'service'){
 const key=kind==='sales'?'salesAgentId':'serviceAgentId';
 const r:any=await db.prepare("SELECT a.username,a.must_change,a.member_id FROM password_accounts a JOIN app_members m ON m.id=a.member_id WHERE json_extract(m.permissions,?)=? AND NOT (COALESCE(json_extract(m.permissions,'$.serviceAgentId'),'')<>'' AND COALESCE(json_extract(m.permissions,'$.salesAgentId'),'')<>'') AND m.status!='deleted' AND EXISTS(SELECT 1 FROM access_audit x WHERE x.target=m.id AND x.action='automatic_representative_account') ORDER BY m.created LIMIT 1").bind('$.'+key,agentId).first();
 return r?{created:true,memberId:r.member_id,username:r.username,mustChangePassword:!!r.must_change}:null;
}

export function representativePublic(r:any,canCopyInitial:boolean){
 if(canCopyInitial)return r;
 const {nationalId,mobile,partyNumber,...data}=r.data;return {...r,data};
}
