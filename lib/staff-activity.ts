import {AccessError} from './authorization';
import {storage} from './storage';

const auditActions = {
 material:'flow_material', photo:'attach_material_photo', photo_proposal:'propose_material_photo',
 photo_removal:'remove_material_photo', opening_label:'production_opening_labels'
} as const;
export const activityKinds=['sales_terms','placement','placement_proposal',...Object.keys(auditActions)] as const;

function boundary(raw:string|null){
 if(raw===null)return null;
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?(?:Z|[+-]\d\d:\d\d)$/.test(raw)
   ||!Number.isFinite(Date.parse(raw))||new Date(raw.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)!==raw.slice(0,10))
  throw new AccessError('زمان با منطقه زمانی معتبر لازم است.',400);
 return new Date(raw).toISOString();
}

// Each source projects only operation, action, actor, time and a nonpersonal object key.
// Never interpolate caller input in SQL. Count versions once even for multi-product forms.
function source(kind:string){
 if(kind==='sales_terms')return `
  SELECT f.id op,'sales_terms' action,json_extract(f.data,'$.history[0].actor') actor,
    json_extract(f.data,'$.history[0].at') stamp,
    CASE WHEN CAST(json_extract(p.value,'$.unitPrice') AS INTEGER)>0
      AND json_extract(f.data,'$.cashBps') IS NOT NULL
      AND coalesce(json_extract(f.data,'$.days'),json_extract(f.data,'$.months')) IS NOT NULL
     THEN json_extract(p.value,'$.productId') END objectId
  FROM flow_entities f LEFT JOIN json_each(f.data,'$.productPrices') p ON true
  WHERE f.type='sales_template'`;
 if(kind==='placement_proposal')return `
  SELECT j.id op,'placement_proposal' action,json_extract(j.data,'$.by') actor,
    json_extract(j.data,'$.at') stamp,json_extract(j.data,'$.materialId') objectId
  FROM flow_entities j WHERE j.type='warehouse_helper_job' AND json_extract(j.data,'$.kind')='dossier'
   AND trim(coalesce(json_extract(j.data,'$.location'),''))<>''`;
 if(kind==='placement')return `
  SELECT m.id||':'||h.key op,'placement' action,json_extract(h.value,'$.actor') actor,
    json_extract(h.value,'$.at') stamp,m.id objectId
  FROM flow_entities m,json_each(m.data,'$.locationHistory') h
  WHERE m.type='material' AND trim(coalesce(json_extract(h.value,'$.location'),''))<>''`;
 const action=auditActions[kind as keyof typeof auditActions];
 if(kind==='opening_label')return `
  SELECT a.id op,a.action,a.actor,a.at stamp,json_extract(r.payload,'$.partCode') objectId
  FROM access_audit a LEFT JOIN json_each(a."after",'$.batches') b ON true
  LEFT JOIN records r ON r.id=json_extract(b.value,'$.id') AND r.kind='batch' AND json_extract(r.payload,'$.openingLabel')=1
  WHERE a.action='production_opening_labels'`;
 return `SELECT a.id op,a.action,a.actor,a.at stamp,
  ${kind==='material'?`json_extract(a."after",'$.materialId')`:'a.target'} objectId
  FROM access_audit a WHERE a.action='${action}'`;
}

export async function staffActivity(q:URLSearchParams){
 const kind=q.get('activity')||'',name=q.get('name')?.trim()||'';
 const start=boundary(q.get('from')),end=boundary(q.get('until'));
 const limit=Number(q.get('recent')||0);
 if(!activityKinds.some(k=>k===kind)||!name||name.length>100||!Number.isInteger(limit)||limit<0||limit>20||(start&&end&&start>=end))
  throw new AccessError('نام، فعالیت یا بازه گزارش نامعتبر است.',400);
 const db=storage();
 const {results}=await db.prepare('SELECT id,subject FROM app_members WHERE instr(name,?)>0 LIMIT 2')
  .bind(name).all<{id:string;subject:string|null}>();
 if(!results.length)throw new AccessError('همکار پیدا نشد.',404);
 if(results.length!==1)throw new AccessError('نام مشترک است. نام کامل همکار را وارد کنید.',409);
 const {id,subject}=results[0];
 const keys=JSON.stringify(subject?['local:'+id,subject]:['local:'+id]);
 const time=[start?'julianday(stamp)>=julianday(?)':'',end?'julianday(stamp)<julianday(?)':''].filter(Boolean).join(' AND ')||'1';
 const row=await db.prepare(`WITH events AS (${source(kind)}),
  scoped AS (
   SELECT op,action,strftime('%Y-%m-%dT%H:%M:%fZ',stamp) stamp,nullif(trim(objectId),'') objectId,
    coalesce(actor,'')='' missingActor,datetime(stamp) IS NULL missingTime
   FROM events WHERE actor IN (SELECT value FROM json_each(?)) OR coalesce(actor,'')=''
  ), relevant AS (
   SELECT * FROM scoped WHERE missingTime OR (${time})
  ), matched AS (
   SELECT * FROM relevant WHERE NOT missingActor ${start||end?'AND NOT missingTime':''}
  )
  SELECT count(DISTINCT op) operations,count(DISTINCT objectId) distinctObjects,
   min(CASE WHEN NOT missingTime THEN stamp END) firstAt,max(CASE WHEN NOT missingTime THEN stamp END) lastAt,
   count(DISTINCT CASE WHEN objectId IS NULL THEN op END) unresolved,
   (SELECT count(DISTINCT op) FROM relevant WHERE missingActor) unattributedInScope,
   (SELECT count(DISTINCT op) FROM relevant WHERE NOT missingActor AND missingTime) undated,
   (SELECT json_group_array(json_object('action',action,'at',stamp,'objectId',objectId))
    FROM (SELECT action,stamp,objectId FROM matched WHERE objectId IS NOT NULL AND NOT missingTime
      ORDER BY stamp DESC,op DESC,objectId LIMIT ?)) recent
  FROM matched`).bind(keys,...[start,end].filter((v):v is string=>!!v),limit)
  .first<{operations:number;distinctObjects:number;firstAt:string|null;lastAt:string|null;unresolved:number;unattributedInScope:number;undated:number;recent:string}>();
 if(!row)throw new Error('No activity aggregate');
 const {recent,...counts}=row;
 const partial=!!(row.unresolved||row.unattributedInScope||row.undated);
 return {asOf:new Date().toISOString(),activity:kind,fromInclusive:start,untilExclusive:end,
  coverage:partial?'partial':'retained_only',...counts,
  verifiedTotal:partial?null:row.distinctObjects,
  unit:kind==='sales_terms'?'productId':kind==='opening_label'?'partCode':'materialId',
  recent:JSON.parse(recent),recentLimit:limit,
  scope:kind==='sales_terms'?'All saved versions and buyer categories with price and payment terms, including expired and scheduled':
   kind==='placement'?'Nonempty location history by applying actor, including keeper approval of helper submissions':
   kind==='placement_proposal'?'Helper dossier submissions with a location, any outcome':
   kind==='opening_label'?'Issues and reissues, physical printing unknown':'Retained audit actions including subsequently changed objects'};
}
