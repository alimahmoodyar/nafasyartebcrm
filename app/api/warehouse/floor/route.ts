import {inventoryWorkspaceScope} from '@/lib/member-cartable';
import {AccessError,accessResponse,requireAccess} from '@/lib/authorization';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {storage} from '@/lib/storage';
import {displayLocation,warehouseDirectory,warehouseMember} from '@/lib/material-warehouses';
import {warehouseAccess} from '@/lib/material-flow';
import {internalWarehouseUser} from '@/lib/warehouse-custody';
import {floorLocations,storageFloorKeys,type FloorStock} from '@/lib/warehouse-floor';

const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'};
async function get(request:Request){
 try{
  const user=await requireAccess();
  if(!internalWarehouseUser(user)||!warehouseAccess(user,'raw'))throw new AccessError('دسترسی نقشهٔ موجودی انبار ندارید.',403);
  const scope=await inventoryWorkspaceScope(user,request);
  const warehouses=(await warehouseDirectory()).filter(w=>(!scope||scope.ids.has(w.id))&&w.data.active&&!w.data.deletedAt&&warehouseMember(user,w,'inventory'))
   .map(w=>({id:w.id,name:w.data.name}));
  const warehouseId=new URL(request.url).searchParams.get('warehouseId')||'';
  if(!warehouseId)return Response.json({warehouses,stock:[]},{headers});
  if(!warehouses.some(w=>w.id===warehouseId))throw new AccessError('این انبار در مسئولیت شما نیست.',403);
  const {results}=await storage().prepare(`SELECT s.location,s.quantity,s.note,b.payload
   FROM flow_slots s JOIN records b ON b.id=s.batch_id AND b.kind='batch'
   WHERE s.quantity>0 AND s.location IN (SELECT value FROM json_each(?)) ORDER BY s.location,b.created,b.id`)
   .bind(JSON.stringify(storageFloorKeys(warehouseId,floorLocations))).all<{location:string;quantity:number;note:string;payload:string}>();
  const stock:FloorStock[]=results.map(row=>{
   const data=JSON.parse(row.payload);
   return {location:displayLocation(row.location),batch:String(data.code||''),materialCode:String(data.partCode||''),name:String(data.part||'کالا'),
    unit:String(data.unit||''),quantity:row.quantity/1000,note:row.note};
  });
  return Response.json({warehouses,stock},{headers});
 }catch(error){return accessResponse(error)||Response.json({error:'خواندن نقشهٔ انبار انجام نشد.'},{status:503,headers});}
}
export const GET=withServiceRolePreview(get);
