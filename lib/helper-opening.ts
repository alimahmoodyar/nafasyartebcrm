import {acceptsStock,materialCategory,receiptPolicyEnabled} from './warehouse-receipt-policy';
import {materialCodes} from './material-public-codes';
import {openingControlId} from './opening-stock-control';

// Use the same two sources as openingLocations: registered bins and occupied slots.
const bins=`SELECT m.id materialId, loc.value location FROM flow_entities m,
 json_each(m.data,'$.defaultLocations') loc WHERE m.type='material' AND loc.key=? AND loc.type='text'
 UNION SELECT json_extract(r.data,'$.materialId'),
 CASE WHEN instr(s.location,'|') THEN substr(s.location,instr(s.location,'|')+1) ELSE s.location END
 FROM flow_slots s JOIN flow_entities r ON r.id=s.batch_id AND r.type='receipt'
 WHERE s.quantity>0 AND CASE WHEN instr(s.location,'|') THEN substr(s.location,1,instr(s.location,'|')-1)
 ELSE json_extract(r.data,'$.warehouseId') END=?`;
const eligible=`WITH bins AS (${bins}),
 pictured AS (SELECT DISTINCT json_extract(data,'$.materialId') mid FROM flow_entities
 WHERE type='material_photo' AND json_extract(data,'$.active')=1),
 issued AS (SELECT DISTINCT json_extract(payload,'$.partCode') code FROM records
 WHERE kind='batch' AND json_extract(payload,'$.openingLabel')=1 AND json_extract(payload,'$.warehouseId')=?)
 SELECT m.id, json_extract(m.data,'$.name') name,json_extract(m.data,'$.code') code,
 json_extract(m.data,'$.stockCategory') stockCategory,json_extract(m.data,'$.kind') kind,bins.location
 FROM bins JOIN flow_entities m ON m.id=bins.materialId AND m.type='material'
 JOIN pictured ON pictured.mid=m.id LEFT JOIN issued ON issued.code=json_extract(m.data,'$.code')
 WHERE issued.code IS NULL AND trim(bins.location)<>'' AND coalesce(json_extract(m.data,'$.deletedAt'),'')=''`;
export const openingGuard='EXISTS(SELECT 1 FROM ('+eligible+') WHERE id=? AND location=?)';
export async function helperOpening(db:D1Database,w:any){
 if(!receiptPolicyEnabled(w))return null;
 const control=await db.prepare("SELECT json_extract(data,'$.labelsOpen') enabled FROM flow_entities WHERE id=? AND type='opening_stock_control'").bind(openingControlId).first<{enabled:number}>();
 const rows=await db.prepare(eligible+' ORDER BY code,location').bind(w.id,w.id,w.id).all<{id:string;code:string;name:string;location:string}>();
 const items=new Map<string,{id:string;name:string;code:string;locations:string[]}>();
 for(const row of rows.results){
  if(!acceptsStock(w.data,materialCategory(row)))continue;
  const item=items.get(row.id)||{id:row.id,name:row.name,code:row.code,locations:[] as string[]};
  item.locations.push(row.location);items.set(row.id,item);
 }
 const recent=await db.prepare(`SELECT id,json_extract(payload,'$.code') code,json_extract(payload,'$.part') name,
 json_extract(payload,'$.openingLocation') location FROM records WHERE kind='batch' AND json_extract(payload,'$.openingLabel')=1
 AND json_extract(payload,'$.warehouseId')=? ORDER BY created DESC,id DESC LIMIT 40`).bind(w.id).all();
 const aliases=await materialCodes(db);
 return {enabled:control?.enabled===1,items:Array.from(items.values(),m=>aliases.project(m)),recent:recent.results};
}
