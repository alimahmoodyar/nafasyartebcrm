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
 issued AS (SELECT DISTINCT json_extract(payload,'$.partCode') code,
 coalesce(json_extract(payload,'$.openingLocation'),'') location FROM records
 WHERE kind='batch' AND json_extract(payload,'$.openingLabel')=1 AND json_extract(payload,'$.warehouseId')=?)
 SELECT m.id, json_extract(m.data,'$.name') name,json_extract(m.data,'$.code') code,
 json_extract(m.data,'$.stockCategory') stockCategory,json_extract(m.data,'$.kind') kind,bins.location,issued.code IS NOT NULL hasBatch
 FROM bins JOIN flow_entities m ON m.id=bins.materialId AND m.type='material'
 JOIN pictured ON pictured.mid=m.id LEFT JOIN issued ON issued.code=json_extract(m.data,'$.code')
 AND issued.location=bins.location
 WHERE NOT EXISTS(SELECT 1 FROM issued old WHERE old.code=json_extract(m.data,'$.code') AND old.location='')
 AND trim(bins.location)<>'' AND coalesce(json_extract(m.data,'$.deletedAt'),'')=''`;
// Addressless legacy labels keep their original reprint-only behavior.
// Recheck all selected bins in one snapshot, before production writes any labels.
export const openingGuard=`(SELECT count(*) FROM (${eligible})
 WHERE id=? AND hasBatch=? AND location IN (SELECT value FROM json_each(?)))=?`;
async function labelsEnabled(db:D1Database){
 const control=await db.prepare("SELECT json_extract(data,'$.labelsOpen') enabled FROM flow_entities WHERE id=? AND type='opening_stock_control'").bind(openingControlId).first<{enabled:number}>();
 return control?.enabled===1;
}
export async function openingSelection(db:D1Database,w:any,id:string,additionalLot:boolean){
 if(!receiptPolicyEnabled(w)||!await labelsEnabled(db))return null;
 const rows=await db.prepare('SELECT * FROM ('+eligible+') WHERE id=? AND hasBatch=?')
  .bind(w.id,w.id,w.id,id,Number(additionalLot)).all<{location:string;kind:string;stockCategory:string}>();
 return rows.results.filter(row=>acceptsStock(w.data,materialCategory(row))).map(row=>row.location);
}
export async function helperOpening(db:D1Database,w:any){
 if(!receiptPolicyEnabled(w))return null;
 const enabled=await labelsEnabled(db);
 const rows=await db.prepare('SELECT * FROM ('+eligible+') WHERE hasBatch=0 ORDER BY code,location').bind(w.id,w.id,w.id).all<{id:string;code:string;name:string;location:string}>();
 const items=new Map<string,{id:string;name:string;code:string;locations:string[]}>();
 for(const row of rows.results){
  if(!acceptsStock(w.data,materialCategory(row)))continue;
  const item=items.get(row.id)||{id:row.id,name:row.name,code:row.code,locations:[] as string[]};
  item.locations.push(row.location);items.set(row.id,item);
 }
 const recent=await db.prepare(`SELECT id,json_extract(payload,'$.code') code,json_extract(payload,'$.part') name,
 json_extract(payload,'$.openingLocation') location,json_extract(payload,'$.manufacturerLot') manufacturerLot FROM records WHERE kind='batch' AND json_extract(payload,'$.openingLabel')=1
 AND json_extract(payload,'$.warehouseId')=? ORDER BY created DESC,id DESC LIMIT 40`).bind(w.id).all();
 const aliases=await materialCodes(db);
 return {enabled,items:Array.from(items.values(),m=>aliases.project(m)),recent:recent.results};
}
