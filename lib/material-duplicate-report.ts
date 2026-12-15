import {accountKey,materialNameKey} from './material-identity';
import {AccessError} from './authorization';

type Row={id:string;code:string;name:string;accountingCode:string|null;unit:string;kind:string|null;created:string;revision:number;importKind:string|null;hasSource:number;archived:number;locations:number;photos:number;supplierLinks:number;batches:number;bomVersions:number};
export async function materialDuplicateReport(db:D1Database){
 // Aggregate before joining so several photos or suppliers cannot multiply a passport.
 const rows=(await db.prepare(`WITH referencesByItem AS (
  SELECT json_extract(data,'$.materialId') mid,
   sum(CASE WHEN type='material_photo' AND json_extract(data,'$.active')=1 THEN 1 ELSE 0 END) photos,
   sum(CASE WHEN type='supplier_material' AND coalesce(json_extract(data,'$.deletedAt'),'')='' THEN 1 ELSE 0 END) links
  FROM flow_entities WHERE type IN ('supplier_material','material_photo') GROUP BY 1
 ), bomByCode AS (
  SELECT json_extract(line.value,'$.partCode') code,count(distinct bom.id) n
  FROM bom_versions bom,json_each(bom.lines) line GROUP BY 1
 ), batchesByCode AS (
  SELECT json_extract(payload,'$.partCode') code,count(*) n FROM records WHERE kind='batch' GROUP BY 1
 )
 SELECT m.id,m.created,m.revision,json_extract(m.data,'$.code') code,json_extract(m.data,'$.name') name,
 json_extract(m.data,'$.unit') unit,json_extract(m.data,'$.kind') kind,json_extract(m.data,'$.accountingCode') accountingCode,
 json_extract(m.data,'$.importKind') importKind,coalesce(json_extract(m.data,'$.importSource'),'')<>'' hasSource,
 coalesce(json_extract(m.data,'$.deletedAt'),'')<>'' archived,
 (SELECT json_group_array(json_object('warehouseId',slot.key,'warehouseName',json_extract(w.data,'$.name')))
  FROM json_each(m.data,'$.defaultLocations') slot
  LEFT JOIN flow_entities w ON w.id=slot.key AND w.type='material_warehouse'
  WHERE trim(slot.value)<>'') placementJson,
 coalesce(r.photos,0) photos,coalesce(r.links,0) supplierLinks,coalesce(b.n,0) batches,coalesce(v.n,0) bomVersions
 FROM flow_entities m LEFT JOIN referencesByItem r ON r.mid=m.id
 LEFT JOIN bomByCode v ON v.code=json_extract(m.data,'$.code')
 LEFT JOIN batchesByCode b ON b.code=json_extract(m.data,'$.code')
 WHERE m.type='material' ORDER BY m.id LIMIT 20001`).all<Omit<Row,'locations'>&{placementJson:string}>()).results;
 if(rows.length>20000)throw new AccessError('تعداد شناسنامه‌ها از سقف ۲۰ هزار ردیف گزارش بیشتر است.',409);
 return duplicateGroups(rows.map(({placementJson,...row})=>{
  const placements=JSON.parse(placementJson) as {warehouseId:string;warehouseName:string|null}[];
  return {...row,locations:placements.length,placements};
 }));
}
export function duplicateGroups<T extends {id:string;code:string;name:string;accountingCode:string|null;hasSource:number;importKind:string|null}>(rows:T[]){
 const affected=new Set<string>();
 function groups(key:(r:T)=>string){
  const map=new Map<string,string[]>();
  for(const row of rows){
   const value=key(row);if(!value)continue;
   if(!map.has(value))map.set(value,[]);
   map.get(value)!.push(row.id);
  }
  return Array.from(map,([key,ids])=>({key,ids})).filter(g=>g.ids.length>1).map(g=>{
   for(const id of g.ids)affected.add(id);
   return g;
  });
 }
 const byAccounting=groups(r=>accountKey(r.accountingCode)),byName=groups(r=>materialNameKey(r.name)),byCode=groups(r=>accountKey(r.code));
 const byBoth=groups(r=>accountKey(r.accountingCode)&&materialNameKey(r.name)?JSON.stringify([accountKey(r.accountingCode),materialNameKey(r.name)]):'');
 return {asOf:new Date().toISOString(),
 total:rows.length,missingAccounting:rows.filter(r=>!accountKey(r.accountingCode)).length,affected:affected.size,
 groupCounts:{both:byBoth.length,accounting:byAccounting.length,name:byName.length,internal:byCode.length},byBoth,byAccounting,byName,byCode,
 materials:rows.filter(r=>affected.has(r.id)).map(({hasSource,importKind,...r})=>({...r,origin:importKind||(hasSource?'import_unspecified':'unknown')}))};
}
