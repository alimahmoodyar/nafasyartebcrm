import {inventoryWorkspaceScope} from '@/lib/member-cartable';
import {warehouseDisplayName} from '@/lib/warehouse-tree';
import {requireAccess,can,AccessError,accessResponse} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {warehouseDirectory,warehouseMember} from '@/lib/material-warehouses';
import {slotWarehouse,internalWarehouseUser} from '@/lib/warehouse-custody';
import {warehouseAccess,flowRole,entity} from '@/lib/material-flow';
import {materialCodes} from '@/lib/material-public-codes';
import {historyMatch,ledgerMovements} from '@/lib/warehouse-history';
import {GET as stockSnapshot} from '@/app/api/warehouse/stock/route';
export async function GET(request:Request){try{
 const u=await requireAccess(),materialRead=can(u,'batch','read')||flowRole(u,'inventory')||flowRole(u,'qc'),productRead=warehouseAccess(u,'finished');
 if(!internalWarehouseUser(u)||!materialRead&&!productRead)throw new AccessError('دسترسی گردش کالا ندارید.',403);
 const p=new URL(request.url).searchParams,filter={query:p.get('query')||'',code:p.get('code')||'',kind:p.get('kind')||'',itemId:p.get('itemId')||''};
 if(Object.values(filter).some(v=>v.length>200)||!['','material','product'].includes(filter.kind))throw new AccessError('جست‌وجوی گردش کالا معتبر نیست.',400);
 const scope=await inventoryWorkspaceScope(u,request);
 const db=storage(),ws=await warehouseDirectory(),own=new Set(ws.filter(w=>(!scope||scope.ids.has(w.id))&&(w.data.active||w.data.deletedAt)&&(warehouseMember(u,w,'inventory')||warehouseMember(u,w,'qc'))).map(w=>w.id)),names=new Map(ws.map(w=>[w.id,warehouseDisplayName(w)]));
 const aliases=await materialCodes(db);
 const globalRead=u.isAdmin||materialRead&&!u.permissions.warehouseResponsibilities?.length;
 const all=(await db.prepare("SELECT * FROM flow_entities WHERE type IN ('receipt','request','build','warehouse_transfer','material')").all()).results.map(entity),byId=new Map(all.map(e=>[e.id,e]));
 const rows=(await db.prepare("SELECT id,kind,payload,created FROM records WHERE kind IN ('batch','device','product') ORDER BY created DESC,id").all()).results.map((r:any)=>({...r,data:JSON.parse(r.payload)}));
 const slots=(await db.prepare('SELECT * FROM flow_slots WHERE quantity>0').all()).results as any[];
 const ledger=(await db.prepare('SELECT e.id,e.operation_id,e.item_id,e.warehouse,e.delta,o.kind,o.payload,o.created,o.rowid AS sequence FROM inventory_entries e JOIN inventory_operations o ON o.id=e.operation_id ORDER BY o.rowid,e.id').all()).results as any[];
 const visible=new Map<string,any[]>();
 const openingRows=new Map(rows.filter(r=>r.data.origin==='line_opening'||r.data.origin==='period_opening'&&(r.data.lineOpeningId||r.data.source?.startsWith('opening_'))).map(r=>[r.id,r.data]));
 const lineIds=new Set(ws.filter(w=>(!scope||scope.ids.has(w.id))&&w.data.warehouseType==='production_line'&&
  (u.isAdmin||warehouseAccess(u,'line')&&u.permissions.warehouseResponsibilities?.some(g=>g.role==='inventory'&&g.warehouseId===w.id))).map(w=>w.id));
 const isLine=(id:string)=>lineIds.has(openingRows.get(id)?.warehouseId);
 for(const e of ledger){
  const b=JSON.parse(e.payload),transfer=b.transferId?byId.get(b.transferId):byId.get(e.operation_id),physical:string[]=[];
  const add=(id:any)=>{if(typeof id==='string'&&id&&!physical.includes(id))physical.push(id)};
  if(e.kind.startsWith('warehouse_')&&transfer?.type==='warehouse_transfer'){add(transfer.data.fromWarehouseId);add(transfer.data.toWarehouseId);}
  else{for(const a of Array.isArray(b.allocations)?b.allocations:[])if(a.batchId===e.item_id||a.batch===e.item_id)add(slotWarehouse(a.location||''));if(!physical.length){add(b.warehouseId);add(b.fromWarehouseId);add(b.toWarehouseId);if(b.receiptId)add(byId.get(b.receiptId)?.data.warehouseId);if(b.requestId)add(byId.get(b.requestId)?.data.warehouseId);}if(!physical.length){const source=byId.get(e.item_id);add(e.warehouse==='quarantine'?source?.data.quarantineWarehouseId||source?.data.warehouseId:source?.data.warehouseId);}}
  const opening=openingRows.get(e.item_id);
  const local=opening&&['line','line_finished','line_qc','nonconforming'].includes(e.warehouse);
  if(local&&!physical.length)add(opening.warehouseId);
  const lineEvent=local&&isLine(e.item_id)&&physical.length===1&&physical[0]===opening.warehouseId;
  const rawStage=e.warehouse.startsWith('warehouse_transit:')?byId.get(e.warehouse.slice(18))?.data.kind==='device'?'finished':'raw':e.warehouse;
  const stageAllowed=u.isAdmin||e.warehouse.startsWith('central_scrap:')&&own.has(e.warehouse.slice('central_scrap:'.length))&&warehouseAccess(u,'raw')||warehouseAccess(u,rawStage)||materialRead&&!!u.permissions.flowRoles?.some(r=>['qc','production','procurement'].includes(r))||materialRead&&!!u.permissions.warehouseResponsibilities?.some(r=>r.role==='qc');
  if(!lineEvent&&(!stageAllowed||!u.isAdmin&&(physical.length?e.kind.startsWith('warehouse_')?!physical.some(id=>own.has(id)):!physical.every(id=>own.has(id)):!globalRead)))continue;
  const list=visible.get(e.item_id)||[];const kind=e.kind==='flow_period_opening'&&b.lineAction==='complete'?'line_consume':
   e.kind==='flow_period_opening'&&opening?'line_start':
   e.kind==='worker_receive_finished'&&opening?(opening.completedBeforeCount===false?'line_built_receipt':'line_opening_receipt'):e.kind;
  list.push({...e,kind,physical,payload:undefined});visible.set(e.item_id,list);
 }
 let current:any[]=[];const stockUrl=new URL('/api/warehouse/stock',request.url);if(p.has('workspace'))stockUrl.searchParams.set('workspace',p.get('workspace')!);const stock=await stockSnapshot(new Request(stockUrl));if(stock.ok)current=(await stock.json() as any).entries;
 const items:any[]=[];
 for(const r of rows){
  if(r.kind==='product'||r.kind==='batch'&&!materialRead||r.kind==='device'&&!productRead&&!isLine(r.id))continue;
  const kind=r.kind==='batch'?'material':'product',receipt=byId.get(r.id),events=visible.get(r.id)||[],balance=current.filter(e=>e.row.id===r.id),physical=receipt?.data.warehouseId||r.data.warehouseId||'';
  const belongs=u.isAdmin||isLine(r.id)||events.length||balance.length||!!physical&&own.has(physical)||slots.some(s=>s.batch_id===r.id&&own.has(slotWarehouse(s.location,physical)))||!physical&&globalRead&&r.kind==='batch';
  if(!belongs)continue;
  const master=kind==='material'?(receipt?.data.materialId?byId.get(receipt.data.materialId):all.find(e=>e.type==='material'&&e.data.code===r.data.partCode)):rows.find(v=>v.kind==='product'&&v.id===r.data.product);
  const item={id:r.id,kind,materialId:kind==='material'?master?.id:undefined,name:master?.data.name||(kind==='material'?r.data.part:r.data.productName||r.data.model)||'',itemCode:master?.data.code||(kind==='material'?r.data.partCode:r.data.productCode)||'',code:r.data.code||'',unit:r.data.unit||(kind==='product'?'دستگاه':''),quantity:balance.length?balance.reduce((n,e)=>n+e.quantity,0):events.length&&stock.ok?0:null};
  const source=openingRows.get(r.id);
  const originLabel=r.data.origin==='central_opening'?(r.data.centralScrap?'موجودی آغازین انبار مرکزی · داغی':'موجودی آغازین انبار مرکزی'):source?(source.completedBeforeCount===false?'سریال ابتدای دوره · مونتاژ پس از شمارش':source.source==='opening_quality'?'موجودی آغازین خط · آزادشده از کنترل کیفیت':'موجودی آغازین خط'):undefined;
  const previous=item.itemCode;
  if(kind==='material')item.itemCode=aliases.display(previous);
  if(!historyMatch({...item,legacyCode:previous},filter))continue;
  if(!filter.itemId){items.push({...item,originLabel});continue;}
  const movements=ledgerMovements(events,names);
  // Only resolve opening signers for visible operations of the requested lot.
  const ids=[...new Set(events.filter(e=>['opening','flow_period_opening','line_start'].includes(e.kind)).map(e=>e.operation_id))];
  if(ids.length){
   const signers=await db.prepare(`SELECT o.id,
    CASE WHEN o.actor LIKE 'local:%' THEN (SELECT name FROM app_members WHERE id=substr(o.actor,7))
     WHEN EXISTS(SELECT 1 FROM app_identity WHERE id='owner' AND subject=o.actor) THEN 'مدیر سامانه'
     ELSE (SELECT name FROM app_members WHERE subject=o.actor) END AS name
    FROM inventory_operations o WHERE o.id IN (SELECT value FROM json_each(?))`)
    .bind(JSON.stringify(ids)).all<{id:string;name:string|null}>();
   const actors=new Map(signers.results.map(row=>[row.id,row.name?.trim()||null]));
   for(const movement of movements)if(actors.has(movement.id))movement.actorName=actors.get(movement.id);
  }
  items.push({...item,originLabel,movements});
 }
 if(filter.itemId&&!items.length)throw new AccessError('سابقهٔ کالا در دسترسی شما یافت نشد.',404);
 return Response.json({items},{headers:{'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'}});
 }catch(e){return accessResponse(e)||Response.json({error:'دریافت گردش کالا ممکن نشد.'},{status:503});}}
