import {cartableSearch} from './cartable-view';
import {archivedTestEmployee,personnelStaff} from './personnel-profile';
import {roleProfiles} from './role-profiles';
import {jobRoles} from './permissions';
import {storage} from './storage';
import {hospitalManagerProfileId,hospitalSpecialistProfileId} from './hospital-role-home';

const reportsTo:Record<string,string>={
 sales:'sales-manager','home-sales':'sales-manager','hospital-sales':'sales-manager',
 'home-service-intake':'home-service-manager','home-service':'home-service-manager',
 'home-service-technician':'home-service-manager','home-service-customer-support':'home-service-manager',
 [hospitalSpecialistProfileId]:hospitalManagerProfileId,'hospital-service-intake':hospitalManagerProfileId,
 'line-store':'line-manager',driver:'logistics',
};
const legacyRoles:Record<string,string>={
 sales:'sales',home_sales:'home-sales',hospital_sales:'hospital-sales',sales_manager:'sales-manager',
 service_manager:'home-service-manager',driver:'driver',transport_manager:'logistics',
 production_store_assistant:'line-store',production:'line-manager',
};
const titles=new Map([...roleProfiles.map(role=>[role.id,role.title] as const),...jobRoles.map(role=>['legacy:'+role.id,role.label] as const)]);
type Binding={profileId:string;warehouseIds?:string[]};
type BindingRecord={id:string;revision:number;data:{memberId:string;bindings:Binding[]}};
type Member={id:string;name:string;status:string;permissions:string};
const active=(record:any,day:string)=>record?.data.state==='active'&&(!record.data.start||record.data.start<=day)&&(!record.data.end||record.data.end>=day);

export async function readManagerBindings():Promise<BindingRecord[]>{
 const result=await storage().prepare("SELECT id,revision,data FROM flow_entities WHERE type='member_role_assignment' ORDER BY id").all<{id:string;revision:number;data:string}>();
 return result.results.map(record=>({...record,data:JSON.parse(record.data)}));
}

export function managerBindingGuard(db:D1Database,op:string,bindings:BindingRecord[]){
 return db.prepare("UPDATE inventory_operations SET guard=CASE WHEN (SELECT json_group_array(json_object('id',id,'revision',revision)) FROM (SELECT id,revision FROM flow_entities WHERE type='member_role_assignment' ORDER BY id))=? THEN guard ELSE 0 END WHERE id=?")
  .bind(JSON.stringify(bindings.map(({id,revision})=>({id,revision}))),op);
}

function explicitBindings(permissions:string):Binding[]{
 const raw=JSON.parse(permissions),roles=raw.roleAssignment?.roles;
 return Array.isArray(roles)?[...new Set<string>(roles)].flatMap(id=>{
  const roleId=id==='service_manager'&&!raw.roleAssignment?.serviceDomains?.includes('home')&&!raw.serviceDomains?.includes('home')?'legacy:'+id:
   Object.hasOwn(legacyRoles,id)?legacyRoles[id]:'legacy:'+id;
  return titles.has(roleId)?[{profileId:roleId}]:[];
 }):[];
}

export function managerDirectory(rows:any[],members:Member[],bindings:BindingRecord[],day:string){
 const employees=new Map<string,any>(rows.filter(row=>row.type==='hr_employee').map(row=>[row.data.memberId,row]));
 const assignments=new Map(bindings.map(record=>[record.data.memberId,record.data.bindings]));
 const people=new Map(members.filter(personnelStaff).filter(person=>active(employees.get(person.id),day))
  .map(person=>[person.id,{name:person.name,bindings:assignments.get(person.id)??explicitBindings(person.permissions)}]));
 const managers=new Map([...employees].map(([id,row])=>[id,row.data.managerId||'']));
 function createsCycle(memberId:string,managerId:string){
  const seen=new Set([memberId]);
  for(let id=managerId;id;id=managers.get(id)||''){if(seen.has(id))return true;seen.add(id);}
  return false;
 }
 function options(memberId:string,basis:string){
  const memberBindings=people.get(memberId)?.bindings||[];
  const roles=memberBindings.map(binding=>({id:binding.profileId,title:titles.get(binding.profileId)||binding.profileId}));
  const roleId=basis|| (roles.length===1?roles[0].id:'');
  const role=roleId&&memberBindings.find(binding=>binding.profileId===roleId);
  const superior=role&&reportsTo[role.profileId];
  const matches=superior?[...people].flatMap(([id,person])=>{
   if(createsCycle(memberId,id)||!person.bindings.some(binding=>binding.profileId===superior&&
    (!binding.warehouseIds?.length||!role.warehouseIds?.length||binding.warehouseIds.some(warehouse=>role.warehouseIds!.includes(warehouse)))))return [];
   return [{id,name:person.name,location:employees.get(id).data.location||''}];
  }):[];
  const location=cartableSearch(employees.get(memberId)?.data.location);
  const local=location&&matches.length>1&&matches.every(candidate=>!!cartableSearch(candidate.location))
   ?matches.filter(candidate=>cartableSearch(candidate.location)===location):[];
  return {roles,roleId,superiorTitle:superior?titles.get(superior)||'':'',candidates:local.length?local:matches};
 }
 const manualPeople=new Map<string,{id:string;name:string}>();
 for(const [id,row] of employees){if(row.data.state!=='disabled'&&!archivedTestEmployee(row))manualPeople.set(id,{id,name:row.data.name});}
 for(const member of members.filter(personnelStaff))manualPeople.set(member.id,{id:member.id,name:member.name});
 return {options,createsCycle,setManager:(memberId:string,managerId:string)=>managers.set(memberId,managerId),
  manualPeople:(memberId:string)=>[...manualPeople.values()].filter(person=>!createsCycle(memberId,person.id))};
}

export function pendingManagerRequests(rows:any[],memberId:string){
 return rows.filter(row=>row.type==='hr_request'&&row.data.memberId===memberId&&row.data.state==='manager');
}

export function managerSource(data:any){
 return data.managerSource==='role'?'role':data.managerId?'manual':'';
}
