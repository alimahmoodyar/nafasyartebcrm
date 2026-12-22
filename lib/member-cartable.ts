import {legacyParandLine,parandLineName,isCentralWarehouseRoot,warehouseDescendants,keeperRoot} from './warehouse-tree';
import {storage} from './storage';
import {memberId} from './duties';
import {AccessError} from './authorization';
import {materialWarehouses} from './material-warehouses';
import {employeeWorkspaces,isCentralWarehouseRole,isWarehouseKeeperProfile,isWarehouseRoleWorkspace,warehouseRoleWorkspace,warehouseKeeperTitle,type AssignedWarehouseRole} from './employee-workspaces';
import {roleProfiles,type RoleProfile} from './role-profiles';
import {accessPermissions,type Session} from './permissions';
import {hospitalRegistrySpecialist} from './hospital-registry-policy';
import {hospitalManagerProfileId,hospitalSpecialistProfileId} from './hospital-role-home';
import {salesManagerProfileId} from './sales-manager-navigation';
import {salesManager} from './sales-access';
import {canOpenSection} from './navigation-access';

type MemberBinding={profileId:string;warehouseIds?:string[]};
export async function memberBindings(user:Session):Promise<MemberBinding[]>{
 if(user.isAdmin||user.profileReview||user.mustChangePassword)return [];
 if(user.actingRole)return [{profileId:user.actingRole.id,warehouseIds:user.actingRole.warehouseIds}];
 const mid=await memberId(user);
 const assignment=await storage().prepare("SELECT data FROM flow_entities WHERE type='member_role_assignment' AND id=?").bind('member-role-assignment:'+mid).first<{data:string}>();
 const bindings:MemberBinding[]=assignment?JSON.parse(assignment.data).bindings:[];
 if(!assignment&&hospitalRegistrySpecialist(user))bindings.push({profileId:hospitalSpecialistProfileId});
 const permissions=accessPermissions(user.permissions);
 const internal=!permissions.hospitalCenterId&&!permissions.salesAgentId&&!permissions.serviceAgentId;
 // A role assignment can retain the account's existing sales-manager grants.
 // Its profile list describes only assignments made through that form.
 if(mid&&internal&&salesManager(user)&&canOpenSection(user,'sales')&&!bindings.some(binding=>binding.profileId===salesManagerProfileId)){
  bindings.push({profileId:salesManagerProfileId});
 }
 return bindings;
}
export async function assignedInventoryWarehouses(user:Session,bindings:MemberBinding[]){
 const keeperBindings=bindings.filter(b=>isWarehouseKeeperProfile(b.profileId));
 if(!keeperBindings.length)return {directory:[],warehouses:[] as AssignedWarehouseRole[]};
 const grants=accessPermissions(user.permissions).warehouseResponsibilities||[];
 const directory=(await materialWarehouses()).filter(w=>w.data.active&&!w.data.deletedAt);
 const warehouses=keeperBindings.flatMap(binding=>directory
  .filter(w=>keeperRoot(w)&&binding.warehouseIds?.includes(w.id)&&grants.some(r=>r.role==='inventory'&&r.warehouseId===w.id))
  .map(w=>({id:w.id,name:legacyParandLine(w)?parandLineName+' (در انتظار تأیید تغییر نقش)':String(w.data.name),profileId:binding.profileId,central:binding.profileId==='central-store'&&isCentralWarehouseRoot(w)})));
 return {directory,warehouses};
}
function warehouseScope(result:Awaited<ReturnType<typeof assignedInventoryWarehouses>>,scope:string){
 const selected=result.warehouses.find(w=>scope===warehouseRoleWorkspace(w.id));
 const central=selected&&isCentralWarehouseRole(selected);
 const warehouses=result.warehouses.filter(w=>!scope||scope===w.profileId||w===selected||central&&isCentralWarehouseRole(w));
 const ids=new Set(warehouses.map(w=>w.id));
 for(const w of warehouses)for(const id of warehouseDescendants(result.directory,w.id))ids.add(id);
 const profileId=warehouses[0]?.profileId;
 const lines=result.directory.filter(w=>w.data.warehouseType==='production_line');
 return {ids,warehouses,profileId,singleLineWarehouseId:lines.length===1?lines[0].id:undefined};
}
export async function inventoryWorkspaceScope(user:Session,request?:Request|string){
 if(user.profileReview&&isWarehouseKeeperProfile(user.profileReview.id)&&user.profileReview.warehouseId){
  const {warehouseId,warehouseIds,title,id:profileId}=user.profileReview;
  return {ids:new Set(warehouseIds),profileId,warehouses:[{id:warehouseId,name:title.replace(/^مسئول /,''),profileId}],singleLineWarehouseId:undefined};
 }
 if(user.isAdmin||user.profileReview)return null;
 const requested=typeof request==='string'?request:request&&new URL(request.url).searchParams.get('workspace')||'';
 const explicit=isWarehouseRoleWorkspace(requested)||isWarehouseKeeperProfile(requested);
 const bindings=await memberBindings(user);
 if(!explicit&&(!bindings.length||bindings.some(b=>!isWarehouseKeeperProfile(b.profileId))))return null;
 const inventory=warehouseScope(await assignedInventoryWarehouses(user,bindings),explicit?requested:'');
 if(explicit&&!inventory.warehouses.length)throw new AccessError('این انبار به حساب شما اختصاص ندارد یا فعال نیست.',403);
 return inventory;
}
export async function memberCartable(user:Session,request?:Request){
 const scope=request && new URL(request.url).searchParams.get('workspace');
 if(!scope)return null;
 const bindings=await memberBindings(user),ids=bindings.map(b=>b.profileId);
 const assigned=await assignedInventoryWarehouses(user,bindings);
 const allowed=employeeWorkspaces(user,ids,assigned.warehouses);
 const workspace=allowed.find(w=>w.id===scope);
 const isKeeper=isWarehouseRoleWorkspace(scope)||isWarehouseKeeperProfile(scope);
 const inventory=isKeeper?warehouseScope(assigned,scope):null;
 if(scope!=='personal'&&!workspace&&!inventory?.warehouses.length)throw new AccessError('این نقش به حساب شما اختصاص ندارد.',403);
 const roleId=workspace?.profileId||inventory?.profileId||scope;
 const title=inventory?warehouseKeeperTitle(inventory.warehouses):workspace?.title;
 return {scope,roleId,bindings,inventory,title,roles:roleProfiles.filter(p=>allowed.some(w=>(w.profileId||w.id)===p.id))};
}

export function taskRoles(data:any,roles:RoleProfile[],bindings:{profileId:string;warehouseIds?:string[]}[]=[]):string[]{
 if(data.cartableRole)return data.cartableRole==='personal'?[]:[data.cartableRole];
 if(data.projectDailyWorkflow)return roles.some(role=>role.id==='production-worker')?['production-worker']:[];
 if(data.assetDeclaration)return data.sourceSection==='assets'?['custodian']:[];
 if(data.positionName==='پرتال شخصی')return [];
 if(data.assetWorkflow)return ['custodian'];
 if(roles.length===1&&['sales-representative','home-service-representative'].includes(roles[0].id)&&roles[0].links.some(l=>l.section===data.sourceSection))return [roles[0].id];
 if(data.materialWorkflow&&data.workflowRole==='inventory'&&data.warehouseId){
  const store=bindings.find(b=>['line-store','central-store'].includes(b.profileId)&&b.warehouseIds?.includes(data.warehouseId));
  if(store)return [store.profileId];
 }
 if(data.hospitalWorkflow){
  const available=(profileId:string)=>roles.some(p=>p.id===profileId);
  const manager=available(hospitalManagerProfileId),specialist=available(hospitalSpecialistProfileId);
  if(manager&&['manager','quote'].includes(data.workflowRole))return [hospitalManagerProfileId];
  if(['quote','tech'].includes(data.workflowRole)&&specialist)return [hospitalSpecialistProfileId];
  if(data.workflowRole==='tech'&&manager)return [hospitalManagerProfileId];
 }
 if(data.serviceWorkflow&&data.serviceRole){
  const key=data.serviceRole,domain=data.serviceDomain;
  const preferred:Record<string,string>={support:'home-service-customer-support',technician:'home-service-technician',manager:domain==='hospital'?hospitalManagerProfileId:'home-service-manager',intake:domain==='hospital'?'hospital-service-intake':'home-service-intake',inventory:'central-store',agent:'home-service-representative'};
  const ids=[preferred[key],domain==='hospital'?'hospital-service':'home-service'];
  const match=ids.find(id=>roles.some(p=>p.id===id)&&(domain!=='hospital'||!id.startsWith('home-')));
  if(match)return [match];
 }
 if(data.treasuryWorkflow||data.guaranteeWorkflow){
  const treasury:Record<string,string>={treasury:'treasurer',manager:'finance-director',ceo:'ceo'};
  if(treasury[data.workflowRole])return [treasury[data.workflowRole]];
 }
 const named=roles.filter(p=>p.id===data.profileId||p.title===data.positionName);
 if(named.length)return named.map(p=>p.id);
 const workflow=roles.filter(p=>data.workflowRole&&p.workflowRoles.includes(data.workflowRole));
 if(data.workflowRole&&!workflow.length)return [];
 const candidates=workflow.length?workflow:roles;
 const section=candidates.filter(p=>p.links.some(l=>l.section===data.sourceSection));
 if(section.length===1)return [section[0].id];
 return workflow.length===1?[workflow[0].id]:[];
}
