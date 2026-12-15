import {AccessError} from './authorization';
import {storage} from './storage';
import {warehouseDirectory,warehouseMember} from './material-warehouses';
import {centralKeeperRoot,warehouseDescendants} from './warehouse-tree';
import {inventoryWorkspaceScope} from './member-cartable';
import {internalWarehouseUser} from './warehouse-custody';
import {warehouseAccess} from './material-flow';
import type {Session} from './permissions';

export type OfficeRepairPart = {partCode:string;name:string;unit:string;quantity:number;delivered:number;received?:number};
export type OfficeRepairPartsRequest = {
 supply?:boolean; id:string; warehouseId:string; estimateVersion:number; at:string; by:string;
 state:'pending'|'partial'|'complete'|'cancelled'; lines:OfficeRepairPart[];
 deliveries:{id:string;partCode:string;batchId:string;code:string;quantity:number;at:string;by:string;costRial?:string;requiresLogistics?:boolean;collectedBy?:string;collectedAt?:string;receivedAt?:string;receivedBy?:string}[];
};

export const awaitingOfficeParts=(request?:OfficeRepairPartsRequest)=>request?.state==='pending'||request?.state==='partial';

export async function centralRepairWarehouse() {
 const directory=await warehouseDirectory();
 return {directory,central:centralKeeperRoot(directory)};
}

export async function repairWarehouseScope(user:Session,request:Request) {
 if(!internalWarehouseUser(user)||!warehouseAccess(user,'raw'))return null;
 const {directory,central}=await centralRepairWarehouse();
 if(!central||!warehouseMember(user,central,'inventory'))return null;
 const scope=await inventoryWorkspaceScope(user,request);
 if(scope&&!scope.ids.has(central.id))return null;
 const ids=warehouseDescendants(directory,central.id);
 return {warehouseId:central.id,ids};
}

export async function officeRepairPartsRows(warehouseId:string,caseId?:string) {
 const query=caseId?.startsWith('office-supply:')?
  "SELECT id,revision,json_extract(data,'$.officePartsRequest') AS parts FROM flow_entities WHERE type='as_office_supply' AND json_extract(data,'$.officePartsRequest.warehouseId')=? AND json_extract(data,'$.officePartsRequest.state') IN ('pending','partial')":
  "SELECT id,revision,json_extract(data,'$.officePartsRequest') AS parts FROM flow_entities WHERE type='as_case' AND json_extract(data,'$.domain')='home' AND COALESCE(json_extract(data,'$.agentId'),'')='' AND json_extract(data,'$.state')='approved' AND json_extract(data,'$.officePartsRequest.warehouseId')=? AND json_extract(data,'$.officePartsRequest.state') IN ('pending','partial')";
 const args=caseId?[warehouseId,caseId]:[warehouseId];
 const rows=(await storage().prepare(query+(caseId?' AND id=?':'')+" ORDER BY json_extract(data,'$.officePartsRequest.at'),id").bind(...args).all()).results;
 return rows.map(row=>({id:String(row.id),revision:Number(row.revision),parts:JSON.parse(String(row.parts)) as OfficeRepairPartsRequest}));
}

export async function requestOfficeRepairParts(caseId:string,data:any,operationId:string,user:Session,at:string,today:string) {
 if(data.state!=='approved'||!data.lines?.length)
  throw new AccessError('برای درخواست قطعه، برآورد قطعه و مجوز تعمیر باید تکمیل شده باشد.',409);
 if(awaitingOfficeParts(data.officePartsRequest))
  throw new AccessError('درخواست باز همین تعمیر در کارتابل انبار مرکزی است.',409);
 const {central}=await centralRepairWarehouse();
 if(!central)throw new AccessError('انبار مرکزی فعال برای تأمین قطعه پیدا نشد.',409);

 const needs=new Map<string,OfficeRepairPart>();
 for(const line of data.lines){
  const current=needs.get(line.partCode);
  if(current)current.quantity+=line.quantity;
  else needs.set(line.partCode,{partCode:line.partCode,name:line.name,unit:line.unit,quantity:line.quantity,delivered:0});
 }
 const db=storage();
 const rows=(await db.prepare(`SELECT json_extract(r.payload,'$.partCode') AS code,json_extract(r.payload,'$.unit') AS unit,
   SUM(l.quantity-COALESCE((SELECT SUM(s.quantity) FROM service_reservations s WHERE s.lot_id=l.id AND s.case_id<>?),0)) AS available
   FROM service_lots l JOIN records r ON r.id=l.batch_id AND r.kind='batch'
   WHERE l.domain='home' AND l.owner='office' AND l.quantity>0 AND json_extract(r.payload,'$.status')='تأیید'
    AND COALESCE(NULLIF(json_extract(r.payload,'$.expiry'),''),'9999-12-31')>=? GROUP BY code,unit`).bind(caseId,today).all()).results;
 for(const row of rows){
  const need=needs.get(String(row.code));
  if(need&&need.unit===row.unit)need.quantity=Math.max(0,need.quantity-Math.max(0,Number(row.available)));
 }
 const lines=[...needs.values()].filter(line=>line.quantity>0);
 if(!lines.length)throw new AccessError('قطعات این تعمیر در انبار خدمات موجود است. تخصیص قطعه را در پرونده ثبت کنید.',409);
 const request:OfficeRepairPartsRequest={id:operationId,warehouseId:central.id,estimateVersion:data.estimateVersion,at,by:user.userId,state:'pending',lines,deliveries:[]};
 archiveOfficePartsRequest(data);
 data.officePartsRequest=request;
}

export function archiveOfficePartsRequest(data:any) {
 const request=data.officePartsRequest as OfficeRepairPartsRequest|undefined;
 if(!request)return;
 if(awaitingOfficeParts(request))request.state='cancelled';
 data.officePartsHistory=[...(data.officePartsHistory||[]),request];
 delete data.officePartsRequest;
}
