import {storage} from './storage';
import {warehouseAccess} from './material-flow';
import type {Session} from './permissions';
import type {BatchScanPassport} from './workflow-scan-contract';

type BatchRecord={id:string;payload:string};
type ScanWarehouse={id:string;data:{name:string}};

export async function batchScanPassport(user:Session,batch:BatchRecord,warehouses:ScanWarehouse[],processWarehouseIds:string[],lineStock=false):Promise<BatchScanPassport|undefined>{
 const db=storage(),data=JSON.parse(batch.payload);
 const receipt=await db.prepare(`SELECT data FROM flow_entities WHERE type='receipt' AND
  (id=? OR json_extract(data,'$.batchId')=?) ORDER BY (id=?) DESC,id LIMIT 1`)
  .bind(batch.id,batch.id,batch.id).first<{data:string}>();
 const received=receipt?JSON.parse(receipt.data):{};
 const owner=received.warehouseId||data.warehouseId||'';
 const custody=await db.prepare(`SELECT DISTINCT substr(location,1,instr(location,'|')-1) warehouseId
  FROM flow_slots WHERE batch_id=? AND quantity>0 AND instr(location,'|')>0`)
  .bind(batch.id).all<{warehouseId:string}>();
 const related=new Set([owner,received.quarantineWarehouseId,...processWarehouseIds,...custody.results.map(s=>s.warehouseId)]);
 const scoped=warehouses.filter(w=>related.has(w.id));
 if(!scoped.length)return;

 const matches=await db.prepare(`SELECT id,data FROM flow_entities WHERE type='material'
  AND ((?<>'' AND id=?) OR (?='' AND ?<>'' AND json_extract(data,'$.code')=?)) LIMIT 2`)
  .bind(received.materialId||'',received.materialId||'',received.materialId||'',data.partCode||'',data.partCode||'')
  .all<{id:string;data:string}>();
 const material=matches.results.length===1?matches.results[0]:undefined,details=material?JSON.parse(material.data):{};
 const partCode=details.code||data.partCode||'';
 const productCode=matches.results.length>1?'':partCode;
 const stock=await db.prepare(`WITH related_receipts AS (
  SELECT COALESCE(NULLIF(json_extract(data,'$.batchId'),''),id) batchId
  FROM flow_entities WHERE type='receipt' AND ?<>'' AND json_extract(data,'$.materialId')=?
 ), lots AS (
  SELECT b.id,COALESCE(NULLIF(json_extract(r.data,'$.warehouseId'),''),json_extract(b.payload,'$.warehouseId')) owner,
   json_extract(r.data,'$.quarantineWarehouseId') quarantine
  FROM records b LEFT JOIN flow_entities r ON r.id=(
   SELECT rr.id FROM flow_entities rr WHERE rr.id=b.id AND rr.type='receipt'
   UNION ALL SELECT rr.id FROM flow_entities rr WHERE rr.type='receipt' AND rr.id<>b.id
    AND json_extract(rr.data,'$.batchId')=b.id LIMIT 1
  )
  WHERE b.kind='batch' AND (b.id=? OR b.id IN (SELECT batchId FROM related_receipts) OR
    (?<>'' AND json_extract(b.payload,'$.partCode')=? AND
     (COALESCE(json_extract(r.data,'$.materialId'),'')='' OR json_extract(r.data,'$.materialId')=?)))
 ), stock AS (
  SELECT l.id batchId,CASE WHEN instr(s.location,'|')>0 THEN substr(s.location,1,instr(s.location,'|')-1) ELSE l.owner END warehouseId,
   substr(s.location,instr(s.location,'|')+1) location,s.quantity,s.note
  FROM lots l JOIN flow_slots s ON s.batch_id=l.id WHERE ?=1 AND s.quantity>0
  UNION ALL
  SELECT l.id,CASE WHEN b.warehouse='quarantine' THEN COALESCE(NULLIF(l.quarantine,''),l.owner) ELSE l.owner END,'',b.quantity,''
  FROM lots l JOIN inventory_balances b ON b.item_id=l.id
  WHERE b.quantity>0 AND ((?=1 AND b.warehouse='quarantine') OR
   (?=1 AND b.warehouse='raw' AND NOT EXISTS (SELECT 1 FROM flow_slots s WHERE s.batch_id=l.id)))
  UNION ALL
  SELECT l.id,'line','',b.quantity,''
  FROM lots l JOIN inventory_balances b ON b.item_id=l.id
  WHERE ?=1 AND b.warehouse='line' AND b.quantity>0
 )
 SELECT batchId,warehouseId,location,quantity,note FROM stock WHERE warehouseId IN (SELECT value FROM json_each(?))
 ORDER BY warehouseId,location,batchId`)
 .bind(material?.id||'',material?.id||'',batch.id,productCode,productCode,material?.id||'',
  Number(!lineStock&&warehouseAccess(user,'raw')),Number(!lineStock&&warehouseAccess(user,'quarantine')),
  Number(!lineStock&&warehouseAccess(user,'raw')),Number(lineStock&&warehouseAccess(user,'line')),JSON.stringify(scoped.map(w=>w.id)))
 .all<{batchId:string;warehouseId:string;location:string;quantity:number;note:string}>();
 const photo=material?await db.prepare(`SELECT id FROM flow_entities WHERE type='material_photo'
  AND json_extract(data,'$.materialId')=? AND json_extract(data,'$.active')=1 ORDER BY created,id LIMIT 1`)
  .bind(material.id).first<{id:string}>():null;

 const passports:BatchScanPassport['warehouses']=scoped.sort((a,b)=>Number(b.id===owner)-Number(a.id===owner)).map(warehouse=>{
  const rows=stock.results.filter(s=>s.warehouseId===warehouse.id),batchRows=rows.filter(s=>s.batchId===batch.id);
  const uncounted=data.openingLabel&&!String(data.quantity??'').trim()&&!batchRows.length&&warehouse.id===owner;
  const locations:BatchScanPassport['warehouses'][number]['locations']=batchRows
   .filter(s=>s.location).map(s=>({location:s.location,quantity:s.quantity/1000,...(s.note?{note:s.note}:{})}));
  if(uncounted&&data.openingLocation)locations.push({location:data.openingLocation,quantity:null});
  return {id:warehouse.id,name:warehouse.data.name,
   batchQuantity:uncounted?null:batchRows.reduce((total,row)=>total+row.quantity,0)/1000,
   materialQuantity:productCode||material?rows.reduce((total,row)=>total+row.quantity,0)/1000:null,
   locations};
 });
 return {batchCode:data.code,materialId:material?.id||'',name:details.name||data.part||data.name||'کالا',
  code:partCode,unit:details.unit||data.unit||'',specs:details.specs||details.specifications||data.specs||'',photoId:photo?.id||'',warehouses:passports};
}
