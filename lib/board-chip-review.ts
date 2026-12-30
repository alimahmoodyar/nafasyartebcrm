import {storage} from '@/lib/storage';

export const swapRange="id>='board-swap:' AND id<'board-swap;' AND kind='board_exchange'";
export const swapLock=(uid:string)=>'board-exchanging:'+uid;
// Project only operational fields. Never expose a station key, ticket or activation key.
export type ChipReview={uid:string;body:string|null;operatorName:string|null;at:number|null;
 state:'registered'|'retired'|'failed'|'unresolved'|'locked'|'lab'|'reserved';releaseKey?:string;guidance?:string};
export const archiveOperator="(SELECT m.name FROM app_members m WHERE 'local:'||m.id=json_extract(i.payload,'$.operator') OR m.subject=json_extract(i.payload,'$.operator') LIMIT 1)";
export const operatorSql="(SELECT m.name FROM app_members m WHERE 'local:'||m.id=j.operator OR m.subject=j.operator LIMIT 1)";
export const archived="id>='board-previous:' AND id<'board-previous;' AND kind='board_previous'";
export const heldBySwap=`(json_extract(payload,'$.state') IN ('approved','sent') OR
 (json_extract(payload,'$.state')='issued' AND json_extract(payload,'$.expires')>?))`;
export const releasable="j.protocol='HN-SWD-2' AND j.failure='verification' AND j.expires=0 AND j.code IS NULL AND j.recorded_at IS NULL";
// One bounded lookup for the whole pending page. A successful registration or
// active operation always takes priority over an old verification failure.
export async function reviews(uids:string[],now:number){
 const result=new Map<string,ChipReview>();
 if(!uids.length)return result;
 const rows=await storage().prepare(`WITH wanted AS (SELECT DISTINCT value uid FROM json_each(?)),
 owners AS (
 SELECT j.uid,j.body,${operatorSql} operatorName,coalesce(j.recorded_at,j.issued_at) at,
 CASE WHEN j.code IS NOT NULL OR j.recorded_at IS NOT NULL THEN 'registered'
 WHEN ${releasable} THEN 'failed' ELSE 'unresolved' END state,j.id job
 FROM wanted w JOIN board_station_jobs j ON j.uid=w.uid
 UNION ALL SELECT w.uid,json_extract(payload,'$.body'),${archiveOperator},json_extract(payload,'$.recorded'),'retired',i.rowid
 FROM inventory_operations i JOIN wanted w ON w.uid=json_extract(payload,'$.uid') WHERE ${archived}
 UNION ALL SELECT w.uid,json_extract(s.payload,'$.body'),json_extract(s.payload,'$.name'),json_extract(s.payload,'$.requested'),'locked',NULL
 FROM wanted w JOIN inventory_operations i ON i.id='board-exchanging:'||w.uid
 LEFT JOIN inventory_operations s ON s.id='board-swap:'||i.payload AND s.kind='board_exchange'
 UNION ALL SELECT w.uid,l.body,NULL,l.issued_at,'lab',NULL FROM wanted w JOIN board_station_lab l ON l.uid=w.uid
 WHERE l.code IS NULL AND l.failure IS NULL
 UNION ALL SELECT w.uid,json_extract(payload,'$.body'),json_extract(payload,'$.name'),json_extract(payload,'$.requested'),'reserved',NULL
 FROM inventory_operations JOIN wanted w ON w.uid=json_extract(payload,'$.uid') WHERE ${swapRange} AND ${heldBySwap}
 ) SELECT * FROM owners ORDER BY CASE state WHEN 'retired' THEN 3 WHEN 'failed' THEN 2 WHEN 'registered' THEN 1 WHEN 'unresolved' THEN 1 ELSE 0 END,at DESC,job DESC`)
 .bind(JSON.stringify(uids),now).all<ChipReview&{job:number|null}>();
 for(const {job,...item} of rows.results){
  if(item.state==='failed')item.releaseKey=job+'-'+item.at;
  if(item.state==='retired'&&item.body&&item.at)item.releaseKey='retired-'+job;
  if(!result.has(item.uid))result.set(item.uid,item);
 }
 return result;
}
