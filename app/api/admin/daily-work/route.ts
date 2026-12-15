import {staffActivity} from '@/lib/staff-activity';
import {recordFailure} from '@/lib/mcp/read-protection';
import {AccessError,accessResponse,requireAdmin} from '@/lib/authorization';
import {dailyWorkReport,tracksDailyWork} from '@/lib/daily-work';
import {storage} from '@/lib/storage';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'};

// Return one aggregate row. No image/object-store reads, records, account IDs or audit payloads leave this handler.
async function inventoryCounts(q:URLSearchParams){
 const name=q.get('name')?.trim()||'';
 if(!name||name.length>100)throw new AccessError('نام همکار را مشخص کنید.',400);
 const db=storage();
 const {results}=await db.prepare('SELECT id,subject FROM app_members WHERE instr(name,?)>0 LIMIT 2')
  .bind(name).all<{id:string;subject:string|null}>();
 if(!results.length)throw new AccessError('همکار پیدا نشد.',404);
 if(results.length!==1)throw new AccessError('نام مشترک است. نام کامل همکار را وارد کنید.',409);
 const {id,subject}=results[0];
 const actors=JSON.stringify(subject?['local:'+id,subject]:['local:'+id]);
 const counts=await db.prepare(`WITH actors AS (SELECT value AS actor FROM json_each(?)),
  photos AS (
   SELECT DISTINCT json_extract(m.data,'$.code') AS code
   FROM flow_entities p JOIN flow_entities m ON m.type='material' AND m.id=json_extract(p.data,'$.materialId')
   WHERE p.type='material_photo' AND json_extract(p.data,'$.active')=1
    AND json_extract(p.data,'$.uploadedActor') IN (SELECT actor FROM actors)
  ), placements AS (
   SELECT DISTINCT json_extract(m.data,'$.code') AS code,json_extract(h.value,'$.warehouseId') AS warehouse
   FROM flow_entities m, json_each(m.data,'$.locationHistory') h
   WHERE m.type='material' AND json_extract(h.value,'$.actor') IN (SELECT actor FROM actors)
    AND trim(coalesce(json_extract(h.value,'$.location'),''))<>''
  ), events AS (
   SELECT a."after" AS payload FROM access_audit a
   WHERE a.action='production_opening_labels' AND a.actor IN (SELECT actor FROM actors)
  ), issued AS (
   SELECT DISTINCT json_extract(r.payload,'$.partCode') AS code,json_extract(r.payload,'$.warehouseId') AS warehouse
   FROM events e, json_each(e.payload,'$.batches') b
   JOIN records r ON r.id=json_extract(b.value,'$.id') AND r.kind='batch'
   WHERE json_extract(r.payload,'$.openingLabel')=1
  )
  SELECT (SELECT count(DISTINCT code) FROM photos) AS photoCodes,
   (SELECT count(DISTINCT code) FROM placements) AS placementCodes,
   (SELECT count(*) FROM events) AS labelOperations,
   (SELECT count(DISTINCT code) FROM issued) AS labelCodes,
   (SELECT count(DISTINCT p.code) FROM placements p JOIN issued i ON i.code=p.code AND i.warehouse=p.warehouse
     JOIN photos f ON f.code=p.code) AS allThreeCodes,
   (SELECT count(*) FROM events WHERE coalesce(json_array_length(payload,'$.batches'),0)=0) AS eventsWithoutBatches,
   (SELECT count(*) FROM events e, json_each(e.payload,'$.batches') b LEFT JOIN records r
    ON r.id=json_extract(b.value,'$.id') AND r.kind='batch' AND json_extract(r.payload,'$.openingLabel')=1
    WHERE r.id IS NULL OR json_extract(r.payload,'$.partCode') IS NULL) AS unresolvedBatches`).bind(actors).first<{eventsWithoutBatches:number;unresolvedBatches:number}>();
 if(!counts)throw new Error('Activity counts unavailable');
 return {asOf:new Date().toISOString(),scope:'retained history, active photos, nonempty placements, opening issue/reissue; same warehouse for intersection',
  physicalPrintVerified:false,labelHistoryPartial:!!(counts.eventsWithoutBatches||counts.unresolvedBatches),...counts};
}

export async function GET(request:Request){
 const started=Date.now();
 try{
  const user=await requireAdmin();
  if(!tracksDailyWork(user))throw new AccessError('با حساب مدیر سامانه وارد شوید.',403);
  const q=new URL(request.url).searchParams;
  if(q.get('view')==='staff-activity')return Response.json(await staffActivity(q),{headers});
  if(q.get('view')==='inventory-counts')return Response.json(await inventoryCounts(q),{headers});
  return Response.json(await dailyWorkReport(storage(),q),{headers});
 }catch(error){
  recordFailure('activity_query',error,started);
  const response=accessResponse(error)||Response.json({error:'گزارش کارکرد موقتاً در دسترس نیست.'},{status:503});
  for(const [name,value] of Object.entries(headers))response.headers.set(name,value);
  return response;
 }
}
