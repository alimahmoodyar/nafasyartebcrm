import {isCentralWarehouseName,normalizedWarehouseName} from './warehouse-tree';
import {accessPermissions,type Session} from './permissions';
import {centralWarehouseMenus,type WarehouseMenu} from './central-warehouse-menu';
import {roleProfiles,type RoleLink} from './role-profiles';
import {canAccessSection,sectionDestination} from './navigation-access';

export type AssignedWarehouse={id:string;name:string};
export const warehouseRoleWorkspace=(warehouseId:string)=>'warehouse-role:'+warehouseId;
export const isWarehouseRoleWorkspace=(scope:string)=>scope.startsWith('warehouse-role:');
export const isWarehouseKeeperProfile=(profileId:string)=>profileId==='central-store'||profileId==='line-store';
export const warehouseKeeperProfile=(kind:string)=>kind==='production_line'?'line-store':'central-store';
export function warehouseKeeperTitle(warehouses:Pick<AssignedWarehouse,'name'>[]){
 const names=warehouses.map(({name})=>{
  if(isCentralWarehouseName(name))return 'انبار مرکزی';
  const label=name.trim();
  return /^انبار(?: |$)/.test(normalizedWarehouseName(label))?label:'انبار '+label;
 });
 return 'مسئول '+([...new Set(names)].join('، ')||'انبار');
}
export type AssignedWarehouseRole=AssignedWarehouse&{profileId:string};
export const isCentralWarehouseRole=(warehouse:AssignedWarehouseRole)=>warehouse.profileId==='central-store'&&isCentralWarehouseName(warehouse.name);
export type EmployeeWorkspace={
 id:string;
 profileId?:string;
 title:string;
 group:string;
 programs:string[];
 links:RoleLink[];
 menus?:WarehouseMenu[];
 warehouse?:AssignedWarehouse;
};

/** Navigation only. Every form continues to enforce the account's current grants. */
export function employeeWorkspaces(user:Session,assignedIds:string[],warehouses?:AssignedWarehouseRole[]):EmployeeWorkspace[]{
 if(user.isAdmin||user.profileReview||user.mustChangePassword)return [];
 const p=accessPermissions(user.permissions), scoped={...user,assignedProfileIds:assignedIds};
 if(p.hospitalCenterId)return [];
 const representative=p.salesAgentId?'sales-representative':p.serviceAgentId?'home-service-representative':'';
 const externalRoles=['sales-representative','home-service-representative'];
 return roleProfiles.filter(profile=>assignedIds.includes(profile.id)&&profile.operational)
  .filter(profile=>representative?profile.id===representative:!externalRoles.includes(profile.id))
  .filter(profile=>profile.id!=='personnel-hr'||p.personnelRoles?.includes('hr'))
  .filter(profile=>profile.id!=='custodian'||p.assetRoles?.includes('custodian'))
  .filter(profile=>profile.links.some(link=>canAccessSection(scoped,link.section)))
  .flatMap(profile=>{const base:EmployeeWorkspace={
   id:profile.id,title:profile.title,group:profile.group,
   programs:[...new Set(profile.links.filter(link=>canAccessSection(scoped,link.section)).map(link=>sectionDestination(user,link.section).section))],
   ...(profile.id==='central-store'?{menus:centralWarehouseMenus(user)}:{}),
   links:profile.links.filter(link=>!link.taskOnly&&canAccessSection(scoped,link.section)),
  };
  if(!warehouses||!isWarehouseKeeperProfile(profile.id))return [base];
  const assigned=warehouses.filter(w=>w.profileId===profile.id);
  const central=assigned.find(isCentralWarehouseRole);
  return assigned.filter(w=>w===central||!isCentralWarehouseRole(w)).map(warehouse=>({
   ...base,id:warehouseRoleWorkspace(warehouse.id),profileId:profile.id,warehouse,
   title:warehouseKeeperTitle([warehouse]),
  }));
 });
}
