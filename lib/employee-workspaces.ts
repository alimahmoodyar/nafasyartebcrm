import {legacyParandLine,parandLineName,keeperRoot,centralKeeperRoot,isCentralWarehouseRoot,centralWarehouseTitle,isCentralWarehouseName,normalizedWarehouseName,preferredCentralAlias} from './warehouse-tree';
import {accessPermissions,type Session} from './permissions';
import {centralWarehouseMenus,type WarehouseMenu} from './central-warehouse-menu';
import {roleProfiles,type RoleLink} from './role-profiles';
import {canAccessSection,sectionDestination} from './navigation-access';
import {hospitalManagerProfileId} from './hospital-role-home';
import {salesManagerProfileId} from './sales-manager-navigation';
import {salesManager} from './sales-access';

export type AssignedWarehouse={id:string;name:string};
export const warehouseRoleWorkspace=(warehouseId:string)=>'warehouse-role:'+warehouseId;
export const isWarehouseRoleWorkspace=(scope:string)=>scope.startsWith('warehouse-role:');
export const isWarehouseKeeperProfile=(profileId:string)=>profileId==='central-store'||profileId==='line-store';
export const warehouseKeeperProfile=(kind:string)=>kind==='production_line'?'line-store':'central-store';
export const keeperProfileForRoot=(w:any)=>legacyParandLine(w)?'line-store':warehouseKeeperProfile(w.data.warehouseType);
export const keeperNameForRoot=(w:any)=>legacyParandLine(w)?parandLineName:w.data.name;
export function warehouseKeeperTitle(warehouses:{name:string;central?:boolean}[]){
 const names=warehouses.map(({name,central})=>{
  if(central??isCentralWarehouseName(name))return centralWarehouseTitle;
  const label=name.trim();
  return /^انبار(?: |$)/.test(normalizedWarehouseName(label))?label:'انبار '+label;
 });
 return 'مسئول '+([...new Set(names)].join('، ')||'انبار');
}
export function warehouseRoleCatalog(warehouses:{id:string;data:any}[]){
 const roots=warehouses.filter(keeperRoot);
 const centralAliases=roots.filter(isCentralWarehouseRoot);
 const centralWarehouse=centralKeeperRoot(centralAliases)||centralAliases[0];
 const warehouseRoles=roots.filter(w=>w===centralWarehouse||!centralAliases.includes(w)).map(w=>({
  id:warehouseRoleWorkspace(w.id),warehouseId:w.id,profileId:keeperProfileForRoot(w),
  title:warehouseKeeperTitle([{name:keeperNameForRoot(w),central:isCentralWarehouseRoot(w)}]),
  active:!!w.data.active,central:w===centralWarehouse,untyped:!w.data.warehouseType&&!legacyParandLine(w),
  ...(legacyParandLine(w)?{pendingLineSetup:true}:{}),
  ...(w===centralWarehouse?{aliasWarehouseIds:centralAliases.filter(alias=>alias!==w).map(alias=>alias.id)}:{}),
 }));
 return warehouseRoles;
}
export type AssignedWarehouseRole=AssignedWarehouse&{profileId:string;central:boolean};
export const isCentralWarehouseRole=(warehouse:AssignedWarehouseRole)=>warehouse.profileId==='central-store'&&warehouse.central;
export type EmployeeWorkspace={
 id:string;
 profileId?:string;
 title:string;
 group:string;
 programs:string[];
 links:RoleLink[];
 menus?:WarehouseMenu[];
 warehouse?:AssignedWarehouse;
 centralDesk?:true;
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
  .filter(profile=>profile.id!==salesManagerProfileId||salesManager(scoped)&&canAccessSection(scoped,'sales'))
  .filter(profile=>profile.id!==hospitalManagerProfileId||p.serviceRoles?.includes('manager')&&p.serviceDomains?.includes('hospital'))
  .filter(profile=>profile.id==='board-operator'||profile.id==='legal-manager'||profile.id==='central-store-helper'||profile.id==='booth-manager'||profile.links.some(link=>canAccessSection(scoped,link.section)))
  .flatMap(profile=>{const base:EmployeeWorkspace={
   id:profile.id,title:profile.title,group:profile.group,
   programs:[...new Set(profile.links.filter(link=>canAccessSection(scoped,link.section)).map(link=>sectionDestination(user,link.section).section))],
   ...(profile.id==='central-store'?{menus:centralWarehouseMenus(user)}:{}),
   links:profile.links.filter(link=>!link.taskOnly&&canAccessSection(scoped,link.section)),
  };
  if(!warehouses||!isWarehouseKeeperProfile(profile.id))return [base];
  const assigned=warehouses.filter(w=>w.profileId===profile.id);
  const central=preferredCentralAlias(assigned.filter(isCentralWarehouseRole),warehouse=>warehouse.name);
  return assigned.filter(w=>w===central||!isCentralWarehouseRole(w)).map(warehouse=>{
   const {central:isCentral,...scope}=warehouse;
   return {...base,id:warehouseRoleWorkspace(warehouse.id),profileId:profile.id,
    warehouse:{...scope,name:isCentral?centralWarehouseTitle:warehouse.name},
    ...(isCentral?{centralDesk:true as const,menus:centralWarehouseMenus(user,true)}:{}),
    title:warehouseKeeperTitle([warehouse]),
   };
  });
 });
}
