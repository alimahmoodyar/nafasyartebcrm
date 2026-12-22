import {warehouseKeeperTitle,isWarehouseKeeperProfile,keeperProfileForRoot,keeperNameForRoot} from './employee-workspaces';
import {centralKeeperRoot,isCentralWarehouseRoot,namedKeeperRoot,warehouseDescendants} from './warehouse-tree';
import {servicePreviewAgent} from './service-role-preview';
import {storage} from './storage';
import {resolveRoleAssignment,type Session} from './permissions';
import {roleProfiles} from './role-profiles';
import {hospitalManagerProfileId,isHospitalServiceProfile} from './hospital-role-home';

// Stable per administrator and only materialized in isolated preview storage.
export const representativeSampleId=(userId:string)=>'role-sample-representative:'+userId;
// Compatibility is limited to old admin preview cookies; API scopes stay strict.
export function profileReviewSelection(raw:string){const [storedProfileId,buyerId='',extra]=raw.split('~');if(extra!==undefined)throw Error('invalid preview scope');return {profileId:storedProfileId==='home-service'&&buyerId?'home-service-representative':storedProfileId,buyerId:buyerId==='training-service-agent-1'?'':buyerId};}
export const profileReviewCookie='__Host-nafasyar-profile-review';
export const profileJobRoles:Record<string,string[]>={
 'personnel-hr':['personnel_hr'],
 'office-manager':[],
 'board-operator':[],'firmware-engineer':['firmware'],'legal-manager':[],'booth-manager':[],'central-store-helper':[],
 custodian:['custodian'],
 'central-store':['inventory','service_inventory'],'line-store':['production_store_assistant'],'line-manager':['production'],
 'warehouse-worker':[],'production-worker':[],'packaging-worker':[],'repair-worker':[],
 quality:['qc'],technical:['engineering','product_manager'],'finance-director':['finance_director','purchase_finance'],
 ceo:['ceo'],domestic:['domestic'],foreign:['foreign'],'foreign-commerce-lead':[],sales:['sales'],
 'home-sales':['home_sales'],'hospital-sales':['hospital_sales'],'sales-representative':['sales_agent'],'sales-manager':['sales_manager'],'sales-finance':['sales_finance'],treasurer:['treasurer'],
 [hospitalManagerProfileId]:['service_manager'],
 'home-service-intake':['service_intake'],'hospital-service-intake':['service_intake'],'home-service-customer-support':['service_support','service_intake'],'home-service-technician':['service_technician'],'home-service-manager':['service_manager'],'home-service-representative':['service_agent'],'home-service':['service_support','service_intake','service_technician','service_coordinator'],'hospital-service':['service_support','service_intake','service_technician'],logistics:['transport_manager'],driver:['driver']
};
/** An authenticated admin tests a position's grants; the actor never becomes a person. */
export function profileSession(admin:Session,id:string,warehouses:any[],buyerId=''):Session{
 const profile=roleProfiles.find(p=>p.id===id);if(!admin.isAdmin||!profile)throw Error('پروفایل معتبر مدیر لازم است.');
 const warehouseId=isWarehouseKeeperProfile(id)?buyerId:'';
 if(warehouseId)buyerId='';
 if((!profile.buyerScope&&!profile.missionScope&&buyerId)&&!(id==='home-service-representative'&&buyerId===servicePreviewAgent))throw Error('پرونده خریدار برای این پروفایل معتبر نیست.');

 if(profile.buyerScope==='required'&&!buyerId)return {...admin,isAdmin:false,permissions:{read:[],write:[],eventStages:[],manualPrograms:[]},profileReview:{id,title:profile.title,warehouseIds:[]},productionParticipant:false};
 const serviceRepresentative=id==='home-service-representative';
 if(serviceRepresentative&&!buyerId)buyerId=servicePreviewAgent;
 const roles=profileJobRoles[id];if(!roles)throw Error('مجوزهای این پروفایل تعریف نشده است.');
 const root=warehouseId?warehouses.find(w=>w.id===warehouseId&&namedKeeperRoot(w)&&keeperProfileForRoot(w)===id):null;
 if(warehouseId&&!root)throw Error('انبار مستقل و فعال برای این نقش لازم است.');
 const tree=root?warehouseDescendants(warehouses.filter(w=>w.data.active&&!w.data.deletedAt),root.id):null;
 const selected=tree?warehouses.filter(w=>tree.has(w.id)):warehouses.filter(w=>w.data.active&&!w.data.deletedAt&&(id==='quality'||id==='line-store'?id==='quality'||keeperProfileForRoot(w)==='line-store':!w.data.serviceDomain&&keeperProfileForRoot(w)!=='line-store'&&w.data.warehouseType!=='quarantine'));
 const responsibilities=['central-store','line-store','quality'].includes(id)?selected.map(w=>({warehouseId:w.id,role:(id==='quality'?'qc':'inventory') as 'inventory'|'qc'})):[];
 const serviceDomain=isHospitalServiceProfile(id)||id==='hospital-service-intake'?'hospital':
  ['home-service-customer-support','home-service-technician','home-service-intake','central-store','home-service','home-service-manager','home-service-representative'].includes(id)?'home':null;
 let permissions=roles.length?resolveRoleAssignment({roles,...(id==='sales-representative'?{salesAgentId:buyerId}:{}),...(serviceRepresentative?{serviceAgentId:buyerId}:{}),...(['central-store','line-store','quality'].includes(id)?{...(responsibilities.length?{warehouseResponsibilities:responsibilities}:{}),warehouses:id==='line-store'?['line']:['raw','quarantine','nonconforming','finished']}:{}),...(serviceDomain?{serviceDomains:[serviceDomain]}:{})}):{read:[],write:[],eventStages:[]};
 // Entry points follow the agreed profile; operation grants still come from the job policy.
 const {roleAssignment,...grants}=permissions;
 permissions={...grants,...(['central-store','line-store','quality'].includes(id)?{warehouseResponsibilities:responsibilities}:{}),manualPrograms:[...new Set(profile.links.filter(l=>!['phone-activation','activation-history'].includes(l.section)).map(l=>l.section==='warehouse'?'flow':l.section).concat(['central-store','line-store'].includes(id)?['routine-production','flow','inventory','fulfillment','sourcing','build-projects']:[]))]};
 return {...admin,isAdmin:false,permissions,profileReview:{id,title:root?warehouseKeeperTitle([{name:keeperNameForRoot(root),central:isCentralWarehouseRoot(root)}]):profile.title,...(root?{warehouseId:root.id,...(id==='central-store'&&isCentralWarehouseRoot(root)?{centralDesk:true as const}:{})}:{}),warehouseIds:responsibilities.map(r=>r.warehouseId),...(buyerId?(profile.missionScope?{missionId:buyerId}:{buyerId}):{})},productionParticipant:false};
}

// An operation is a role binding for this administrator's session only.
// Neither employee accounts nor the isolated preview grants are persisted.
export async function operationSession(admin:Session,id:string,scope:string,selection:string):Promise<Session>{
 const profile=roleProfiles.find(p=>p.id===id);
 if(!profile?.operational||!admin.isAdmin||admin.mustChangePassword||admin.rolePreview||admin.profileReview||
    !Object.hasOwn(profileJobRoles,id)||scope===servicePreviewAgent||/^(role-sample|training)[-:]/.test(scope)||
    (isWarehouseKeeperProfile(id)||profile.serviceScope||profile.missionScope)&&!scope||
    !await validProfileScope(id,scope))throw Error('invalid role scope');
 const stores=['central-store','line-store','central-store-helper','quality','home-sales'].includes(id)
  ?(await storage().prepare("SELECT id,data FROM flow_entities WHERE type='material_warehouse'").all<{id:string;data:string}>()).results.map(w=>({id:w.id,data:JSON.parse(w.data)})):[];
 const {profileReview, ...account}=profileSession(admin,id,stores,scope);
 if(!profileReview)throw Error('missing profile');
 const actingRole={...profileReview,selection};
 if(id==='central-store-helper'){
  const central=centralKeeperRoot(stores);
  if(!central)throw Error('missing central warehouse');
  actingRole.warehouseId=central.id;
  actingRole.warehouseIds=[central.id];
 }
 if(id==='home-sales')actingRole.warehouseIds=stores.filter(w=>w.data.active&&!w.data.deletedAt&&
   (w.data.directOffice||w.data.officeSourceId||w.data.postalSales)).map(w=>w.id);
 return {...account,actingRole,assignedProfileIds:[id]};
}

export async function profileScopeChoices(profileId:string){
 const profile=roleProfiles.find(p=>p.id===profileId);
 if(!profile?.buyerScope&&!profile?.missionScope)return [];
 if(profile?.serviceScope)return (await storage().prepare("SELECT id,json_extract(data,'$.name') AS name FROM flow_entities WHERE type='as_agent' AND json_extract(data,'$.domain')='home' AND json_extract(data,'$.active')=1 ORDER BY name,id").all<{id:string;name:string}>()).results.filter(row=>/^[A-Za-z0-9:_-]{1,160}$/.test(row.id));
 if(profile?.missionScope)return (await storage().prepare("SELECT id,json_extract(data,'$.code') AS name FROM flow_entities WHERE type='transport' AND json_extract(data,'$.driverId')<>'' AND json_extract(data,'$.state') NOT IN ('cancelled','requested') ORDER BY updated DESC LIMIT 100").all<{id:string;name:string}>()).results.filter(row=>/^[A-Za-z0-9:_-]{1,160}$/.test(row.id));
 const rows=(await storage().prepare("SELECT id,json_extract(data,'$.name') AS name FROM flow_entities WHERE type='sales_agent' AND json_extract(data,'$.active')=1 AND json_extract(data,'$.kind')<>'referrer' AND (?<>'required' OR json_extract(data,'$.kind') IN ('representative','reseller')) ORDER BY name,id").bind(profile.buyerScope).all<{id:string;name:string}>()).results;
 return rows.filter(row=>/^[A-Za-z0-9:_-]{1,160}$/.test(row.id));
}
export async function validProfileScope(profileId:string,buyerId:string,allowUnscoped=false){
 const profile=roleProfiles.find(p=>p.id===profileId);
 if(profileId==='home-service-representative'&&buyerId===servicePreviewAgent)return true;
 if(!buyerId)return !!profile&&(allowUnscoped||profile.buyerScope!=='required');
 if(isWarehouseKeeperProfile(profileId)&&/^[A-Za-z0-9:_-]{1,160}$/.test(buyerId)){
  const row=await storage().prepare("SELECT id,data FROM flow_entities WHERE type='material_warehouse' AND id=?").bind(buyerId).first<{id:string;data:string}>();
  if(!row)return false;
  const data=JSON.parse(row.data);
  return namedKeeperRoot({...row,data})&&keeperProfileForRoot({data})===profileId;
 }
 if((!profile?.buyerScope&&!profile?.missionScope)||!/^[A-Za-z0-9:_-]{1,160}$/.test(buyerId))return false;
 if(profile.serviceScope)return !!await storage().prepare("SELECT 1 FROM flow_entities WHERE id=? AND type='as_agent' AND json_extract(data,'$.domain')='home' AND json_extract(data,'$.active')=1").bind(buyerId).first();
 if(profile.missionScope)return !!await storage().prepare("SELECT 1 FROM flow_entities WHERE id=? AND type='transport' AND json_extract(data,'$.driverId')<>'' AND json_extract(data,'$.state') NOT IN ('cancelled','requested')").bind(buyerId).first();
 return !!await storage().prepare("SELECT 1 FROM flow_entities WHERE id=? AND type='sales_agent' AND json_extract(data,'$.active')=1 AND json_extract(data,'$.kind')<>'referrer' AND (?<>'required' OR json_extract(data,'$.kind') IN ('representative','reseller'))").bind(buyerId,profile.buyerScope).first();
}
