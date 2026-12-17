import {centralKeeperRoot} from './warehouse-tree';
import type {Session} from './permissions';

// Capabilities belong to one in-process Request, never to its headers or the login session.
type Execution={pendingPhotoJob?:string;actor:Session;warehouseId:string;commit:D1PreparedStatement[]};
const execution=new WeakMap<Request,Execution>();
const scope=new WeakMap<Session,string>();
export function assistantRequest(request:Request,user:Session,warehouseId:string,commit:D1PreparedStatement[]=[],pendingPhotoJob?:string){
 const actor=assistantActor(user,warehouseId);
 execution.set(request,{actor,warehouseId,commit,pendingPhotoJob});
 return request;
}
export function assistantActor(user:Session,warehouseId:string){
 const actor:Session={...user,isAdmin:false,permissions:{read:[],write:[],eventStages:[],flowRoles:[],warehouseResponsibilities:[{warehouseId,role:'inventory'}],warehouses:['raw','finished','quarantine']}};
 scope.set(actor,warehouseId);
 return actor;
}
export const assistantExecution=(r?:Request)=>r?execution.get(r):undefined;
export const assistantWarehouse=(u:Session)=>scope.get(u);

export async function centralHelper(db:D1Database,memberId:string,warehouses:any[]){
 const central=centralKeeperRoot(warehouses);
 if(!central||!memberId)return null;
 const binding=await db.prepare(`SELECT id,type,revision FROM flow_entities
  WHERE type='member_role_assignment' AND id=? AND json_extract(data,'$.memberId')=?
  AND EXISTS(SELECT 1 FROM json_each(flow_entities.data,'$.bindings') b
   WHERE json_extract(b.value,'$.profileId')='central-store-helper'
   AND json_array_length(b.value,'$.warehouseIds')=1 AND json_extract(b.value,'$.warehouseIds[0]')=?)`)
  .bind('member-role-assignment:'+memberId,memberId,central.id).first();
 return binding?{binding,warehouseId:central.id}:null;
}
