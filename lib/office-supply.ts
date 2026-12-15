import type {Session} from './permissions';
import {storage} from './storage';
import {fail,req,qty} from './after-sales';
import {agencyAccess} from './home-service-agency-access';
import {warehouseTarget} from './warehouse-workspace';
import {repairWarehouseScope,centralRepairWarehouse,type OfficeRepairPartsRequest} from './office-repair-parts';
import {warehouseDescendants} from './warehouse-tree';
import {custodyEntry} from './material-custody';
import {dayAt} from './duties';
import {servicePartText} from './service-parts';
import {selectRepresentativePartTariff} from './after-sales-pricing';

function authorize(u:Session){
 if(!u.isAdmin&&(!agencyAccess(u).edit||!u.permissions.serviceRoles?.includes('coordinator')))
  fail('درخواست قطعات ویژه مسئول نمایندگی‌های خدمات خانگی است.',403);
}
const approved=`SELECT DISTINCT code.value AS partCode FROM flow_entities c, json_each(c.data,'$.partCodes') code
 WHERE c.type='as_service_part_catalog' AND json_extract(c.data,'$.domain')='home'
 AND json_extract(c.data,'$.approved')=1`;
const materialFields=`m.id,m.revision,json_extract(m.data,'$.code') code,json_extract(m.data,'$.name') name,json_extract(m.data,'$.unit') unit`;
const activeMaterial=`m.type='material' AND COALESCE(json_extract(m.data,'$.active'),1)=1 AND NOT COALESCE(json_extract(m.data,'$.deleted'),0)`;
const activeAgency="a.type='as_agent' AND json_extract(a.data,'$.domain')='home' AND json_extract(a.data,'$.active')=1";
const eligibleParts=(agent:string)=>approved+(agent?` AND json_extract(c.data,'$.productId') IN
 (SELECT value FROM flow_entities a,json_each(a.data,'$.allowedServiceProducts') WHERE a.id=? AND ${activeAgency})`:'');

export async function checkDeskPhoto(u:Session,q:URLSearchParams){
 authorize(u);
 const view=q.get('desk'),agent=view==='agency'?req(q.get('agent')):'';
 if(view!=='office'&&view!=='agency')fail('مقصد نامعتبر است.');
 const code=req(q.get('part'));
 const allowed=await storage().prepare(`SELECT m.id FROM flow_entities m WHERE m.id=? AND ${activeMaterial}
   AND json_extract(m.data,'$.code') IN (${eligibleParts(agent)})`).bind('material:'+code,...(agent?[agent]:[])).first();
 if(!allowed)fail('تصویر این قطعه در دسترس نیست.',404);
}
const requestType='as_office_supply';
export const transferStage='transit:home:office';
export async function officeSupplyQueue(warehouseId:string,offset:number){
 const rows=await storage().prepare(`SELECT id,revision,json_extract(data,'$.officePartsRequest') parts
 FROM flow_entities WHERE type=? AND json_extract(data,'$.officePartsRequest.warehouseId')=?
 AND json_extract(data,'$.officePartsRequest.state') IN ('pending','partial') ORDER BY created,id LIMIT 31 OFFSET ?`)
 .bind(requestType,warehouseId,offset).all();
 return rows.results.map(r=>({id:String(r.id),revision:Number(r.revision),parts:JSON.parse(String(r.parts)) as OfficeRepairPartsRequest}));
}


export async function centralSupplyWork(user:Session,request:Request){
 const scope=await repairWarehouseScope(user,request);
 if(!scope)return {work:[],more:false};
 const open=await officeSupplyQueue(scope.warehouseId,0);
 return {more:open.length>30,work:open.slice(0,30).map(({id,parts})=>({
  id:'office-repair:'+id+':dispatch',sourceId:id,section:'warehouse',state:parts.state,warehouseId:scope.warehouseId,
  title:'تأمین انبار خدمات خانگی · '+parts.id.slice(0,8),
  context:parts.lines.filter(l=>l.delivered<l.quantity).map(l=>l.name).slice(0,3).join('، '),
  target:warehouseTarget('fulfillment','office-repair:'+id,'dispatch')
 }))};
}
function logisticsAllowed(u:Session){
 const p=u.permissions;
 return !!p.transportRoles?.includes('manager')&&!p.serviceAgentId&&!p.salesAgentId&&!p.hospitalCenterId&&(!u.profileReview||u.profileReview.id==='logistics');
}

// Old in-transit deliveries have no logistics handoff requirement.
export async function officePickupQueue(u:Session,requestId='',deliveryId=''){
 if(!logisticsAllowed(u))fail('فقط مسئول تدارکات می‌تواند تحویل بگیرد.',403);
 const rows=await storage().prepare(`SELECT f.id requestId,f.revision,
 json_extract(d.value,'$.id') deliveryId,json_extract(d.value,'$.code') code,
 json_extract(d.value,'$.at') sentAt,json_extract(d.value,'$.quantity') quantity,
 json_extract(d.value,'$.partCode') partCode,json_extract(l.value,'$.name') name,json_extract(l.value,'$.unit') unit
 FROM flow_entities f, json_each(f.data,'$.officePartsRequest.deliveries') d,
 json_each(f.data,'$.officePartsRequest.lines') l
 WHERE f.type=? AND json_extract(f.data,'$.closed')=0
 AND json_extract(f.data,'$.officePartsRequest.supply')=1
 AND json_extract(l.value,'$.partCode')=json_extract(d.value,'$.partCode')
 AND json_extract(d.value,'$.requiresLogistics')=1 AND json_extract(d.value,'$.by')<>?
 AND json_extract(d.value,'$.receivedAt') IS NULL AND json_extract(d.value,'$.collectedAt') IS NULL
 ${requestId?"AND f.id=? AND json_extract(d.value,'$.id')=?":''}
 ORDER BY sentAt,f.id,deliveryId LIMIT 31`).bind(requestType,u.userId,...(requestId?[requestId,deliveryId]:[])).all();
 return {items:rows.results.slice(0,30),more:rows.results.length>30};
}
export async function officeLogisticsWork(user:Session){
 if(!logisticsAllowed(user))return {work:[],more:false};
 const {items,more}=await officePickupQueue(user);
 return {more,work:items.map(r=>({id:'office-pickup:'+r.deliveryId,section:'transport',state:'pending',
  title:'تحویل‌گیری قطعات خدمات خانگی · '+r.name,context:'بچ '+r.code+' · '+Number(r.quantity)/1000+' '+r.unit,
  sourceId:String(r.requestId),target:String(r.requestId)+':'+r.deliveryId}))};
}

async function quantities(codes:string[],agent:string){
 const db=storage(),list=JSON.stringify(codes),day=dayAt();
 const {central,directory}=await centralRepairWarehouse();
 const ids=central?warehouseDescendants(directory,central.id):new Set<string>();
 const active=directory.filter(w=>ids.has(w.id)&&w.data.active).map(w=>w.id);
 // Only aggregate eligible stock. Never return other stores, batch locations or cost.
 const counts=await db.prepare(`WITH wanted AS (SELECT j.value code,json_extract(m.data,'$.unit') unit FROM json_each(?) j
    JOIN flow_entities m ON m.id='material:'||j.value),
 -- Cap central slots by the same raw + line balance, holds and production commitments
 -- used by prepareCustodyIssue/shortageSnapshot. Read once for this page of parts.
 balances AS (SELECT w.code,r.id,SUM(i.quantity)-COALESCE((SELECT SUM(h.quantity) FROM sourcing_holds h
    WHERE h.source_type='stock' AND h.source_id=r.id),0) free
    FROM records r JOIN inventory_balances i ON i.item_id=r.id JOIN wanted w
     ON w.code=json_extract(r.payload,'$.partCode') AND w.unit=json_extract(r.payload,'$.unit')
    WHERE r.kind='batch' AND i.warehouse IN ('raw','line') AND json_extract(r.payload,'$.status')='تأیید'
     AND COALESCE(NULLIF(json_extract(r.payload,'$.expiry'),''),'9999-12-31')>=? GROUP BY w.code,r.id HAVING SUM(i.quantity)>0),
 commitments AS (
    SELECT w.code,m.quantity needed FROM production_materials m JOIN inventory_batches b ON b.batch_id=m.batch_id
     JOIN wanted w ON w.code=b.part_code AND w.unit=b.unit
     WHERE NOT EXISTS(SELECT 1 FROM production_receipts r WHERE r.order_id=m.order_id)
    UNION ALL SELECT w.code,json_extract(p.value,'$.quantity') FROM flow_entities f,json_each(f.data,'$.materials') p
     JOIN wanted w ON w.code=json_extract(p.value,'$.partCode') WHERE f.type='build' AND json_extract(f.data,'$.state')='prepared'
    UNION ALL SELECT w.code,ROUND(json_extract(l.value,'$.quantity')*1000) FROM flow_entities f
     JOIN bom_versions b ON b.id=json_extract(f.data,'$.bomId'),json_each(b.lines) l
     JOIN wanted w ON w.code=json_extract(l.value,'$.partCode') AND w.unit=json_extract(l.value,'$.unit')
     WHERE f.type='build' AND json_extract(f.data,'$.state')='planned'),
 stock AS (SELECT json_extract(r.payload,'$.partCode') code,SUM(l.quantity-COALESCE(
   (SELECT SUM(quantity) FROM service_reservations s WHERE s.lot_id=l.id),0)) available
   FROM service_lots l JOIN records r ON r.id=l.batch_id AND r.kind='batch'
   WHERE json_extract(r.payload,'$.partCode') IN (SELECT code FROM wanted) AND l.domain='home' AND l.owner=? AND l.quantity>0 AND json_extract(r.payload,'$.status')='تأیید'
    AND COALESCE(NULLIF(json_extract(r.payload,'$.expiry'),''),'9999-12-31')>=? GROUP BY 1),
 slots AS (SELECT f.id,json_extract(r.payload,'$.partCode') code,
   MAX(0,SUM(s.quantity)-COALESCE((SELECT SUM(h.quantity) FROM sourcing_holds h WHERE h.source_type='stock' AND h.source_id=f.id),0)) available
   FROM flow_entities f JOIN flow_slots s ON s.batch_id=f.id JOIN records r ON r.id=f.id AND r.kind='batch'
   WHERE f.type='receipt' AND json_extract(f.data,'$.state')='stored' AND s.quantity>0
   AND json_extract(f.data,'$.materialId') IN (SELECT 'material:'||code FROM wanted)
   AND json_extract(r.payload,'$.status')='تأیید'
   AND COALESCE(NULLIF(json_extract(f.data,'$.expiry'),''),'9999-12-31')>=?
   AND COALESCE(NULLIF(json_extract(r.payload,'$.expiry'),''),'9999-12-31')>=?
   AND (CASE WHEN instr(s.location,'|') THEN substr(s.location,1,instr(s.location,'|')-1) ELSE json_extract(f.data,'$.warehouseId') END)
    IN (SELECT value FROM json_each(?)) GROUP BY f.id),
 pending AS (SELECT json_extract(line.value,'$.partCode') code,
   SUM(json_extract(line.value,'$.quantity')-COALESCE(json_extract(line.value,'$.received'),0)) n
   FROM flow_entities f,json_each(f.data,?) line WHERE f.type=? AND json_extract(line.value,'$.partCode') IN (SELECT code FROM wanted) AND ${agent?
     "json_extract(f.data,'$.domain')='home' AND json_extract(f.data,'$.agentId')=? AND json_extract(f.data,'$.state') IN ('requested','approved')":
     "json_extract(f.data,'$.closed')=0"} GROUP BY 1)
 SELECT w.code,COALESCE(stock.available,0) available,MIN(COALESCE((SELECT SUM(available) FROM slots WHERE slots.code=w.code),0),
   MAX(0,COALESCE((SELECT SUM(free) FROM balances WHERE balances.code=w.code),0)
    -COALESCE((SELECT SUM(needed) FROM commitments WHERE commitments.code=w.code),0))) central,
 COALESCE(pending.n,0) pending FROM wanted w LEFT JOIN stock ON stock.code=w.code LEFT JOIN pending ON pending.code=w.code`)
 .bind(list,day,agent||'office',day,day,day,JSON.stringify(active),agent?'$.lines':'$.officePartsRequest.lines',agent?'as_order':requestType,...(agent?[agent]:[])).all();
 return new Map(counts.results.map(r=>[String(r.code),{available:r.available,central:central?r.central:null,pending:r.pending}]));
}

export async function serviceSupplyDesk(u:Session,q:URLSearchParams){
 authorize(u);
 const db=storage(),view=q.get('desk'),offset=Number(q.get('offset')||0),search=servicePartText(q.get('q')).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).slice(0,100);
 if(!Number.isSafeInteger(offset)||offset<0)fail('صفحه نامعتبر است.');
 if(view==='requests'){
  const rows=(await db.prepare(`SELECT id,revision,json_extract(data,'$.officePartsRequest') parts FROM flow_entities
   WHERE type=? AND json_extract(data,'$.closed')=0 ORDER BY updated DESC,id LIMIT 11 OFFSET ?`).bind(requestType,offset).all()).results;
  return {more:rows.length>10,requests:rows.slice(0,10).map(row=>{
   const p:OfficeRepairPartsRequest=JSON.parse(String(row.parts));
   return {id:row.id,revision:row.revision,at:p.at,lines:p.lines,deliveries:p.deliveries.filter(d=>!d.receivedAt).map(({id,partCode,code,quantity,requiresLogistics,collectedAt})=>({id,partCode,code,quantity,awaitingLogistics:!!requiresLogistics&&!collectedAt}))};
  })};
 }
 if(view==='agents'){
  const rows=(await db.prepare(`SELECT id,json_extract(data,'$.name') name,json_extract(data,'$.city') city FROM flow_entities a
   WHERE ${activeAgency} AND instr(lower(COALESCE(json_extract(data,'$.name'),'')||' '||COALESCE(json_extract(data,'$.contactName'),json_extract(data,'$.contact'),'')),?)>0 ORDER BY name,id LIMIT 21 OFFSET ?`).bind(search,offset).all()).results;
  return {more:rows.length>20,agents:rows.slice(0,20)};
 }
 if(view!=='office'&&view!=='agency')fail('مقصد را انتخاب کنید.');
 const agent=view==='agency'?req(q.get('agent')):'';
 if(agent&&!await db.prepare(`SELECT id FROM flow_entities a WHERE id=? AND ${activeAgency}`).bind(agent).first())fail('نمایندگی فعال نیست.',404);
 const rows=(await db.prepare(`WITH eligible AS (${eligibleParts(agent)})
  SELECT ${materialFields},json_extract(m.data,'$.accountingCode') accountingCode FROM eligible JOIN flow_entities m ON m.id='material:'||eligible.partCode
  WHERE ${activeMaterial} AND (instr(lower(replace(replace(replace(json_extract(m.data,'$.name'),'ي','ی'),'ك','ک'),'‌',' ')||' '||eligible.partCode),?)>0
   OR instr(lower(replace(coalesce(json_extract(m.data,'$.accountingCode'),''),' ','')),?)>0)
  ORDER BY name,m.id LIMIT 13 OFFSET ?`).bind(...(agent?[agent]:[]),search,search.replaceAll(' ',''),offset).all()).results;
 const page=rows.slice(0,12),codes=page.map(r=>String(r.code));
 if(!codes.length)return {items:[],more:false};
 const photos=await db.prepare(`SELECT json_extract(data,'$.materialId') materialId,min(id) photoId FROM flow_entities
  WHERE type='material_photo' AND json_extract(data,'$.active')=1
  AND json_extract(data,'$.materialId') IN (SELECT 'material:'||value FROM json_each(?)) GROUP BY materialId`).bind(JSON.stringify(codes)).all();
 const thumbnails=new Map(photos.results.map(p=>[p.materialId,String(p.photoId)]));
 const totals=await quantities(codes,agent);
 const tariffs=agent?(await db.prepare(`SELECT id,data,revision,created FROM flow_entities WHERE type='as_tariff'
 AND json_extract(data,'$.domain')='home' AND json_extract(data,'$.partCode') IN (SELECT value FROM json_each(?))`)
 .bind(JSON.stringify(codes)).all()).results.map(t=>({...t,data:JSON.parse(String(t.data))})):[];
 return {more:rows.length>12,items:page.map(({code,name,unit,revision,accountingCode})=>{
  const t=agent&&selectRepresentativePartTariff(tariffs,String(code),dayAt(),'home');
  return {code,name,unit,revision,accountingCode,photoId:thumbnails.get('material:'+code),...totals.get(String(code)),...(agent?{tariffId:t?.id,tariffRevision:t?.revision,priceRial:t?.data.priceRial}: {})};
 })};
}

export async function applyOfficeSupply(u:Session,b:any){
 const pickup=b.mode==='office_collect';
 if(pickup){if(!logisticsAllowed(u))fail('ثبت تحویل‌گیری ویژه مسئول تدارکات است.',403);}
 else authorize(u);
 const db=storage(),id=req(b.id),at=new Date().toISOString(),kind=b.mode;
 if(!/^[a-f0-9-]{36}$/i.test(id)||b.confirmed!==true||b.agentId||b.domain!=='home'||!['office_supply','office_receive','office_collect'].includes(kind))fail('تأیید عملیات داخلی خدمات خانگی لازم است.');
 const payload=JSON.stringify(b);
 const prior=await db.prepare('SELECT kind,actor,payload FROM inventory_operations WHERE id=?').bind(id).first();
 if(prior){
  if(prior.kind!==kind||prior.actor!==u.userId||prior.payload!==payload)fail('شناسه عملیات تکراری است.',409);
  return {saved:true,repeated:true};
 }
 const writes=[db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(id,kind,payload,u.userId,at)];
 const guard=(query:string,...args:any[])=>writes.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN EXISTS('+query+') THEN guard ELSE 0 END WHERE id=?').bind(...args,id));
 let target='';
 if(kind==='office_supply'){
  if(!Array.isArray(b.lines)||!b.lines.length||b.lines.length>30)fail('یک تا ۳۰ قلم قطعه انتخاب کنید.');
  const codes:string[]=b.lines.map((l:any)=>req(l.partCode,12));
  if(new Set(codes).size!==codes.length)fail('قطعه تکراری است.');
  const {central}=await centralRepairWarehouse();
  if(!central)fail('انبار مرکزی فعال پیدا نشد.',409);
  const rows=(await db.prepare(`SELECT ${materialFields} FROM flow_entities m WHERE ${activeMaterial}
    AND m.id IN (SELECT 'material:'||value FROM json_each(?)) AND json_extract(m.data,'$.code') IN (${approved})`).bind(JSON.stringify(codes)).all()).results;
  const lines=b.lines.map((l:any,i:number)=>{
   const m=rows.find(row=>row.code===codes[i]);
   if(!m||m.revision!==l.revision)fail('فهرست مجاز یا مشخصات قطعه تغییر کرده است. دوباره انتخاب کنید.',409);
   return {partCode:codes[i],name:String(m.name),unit:String(m.unit),quantity:qty(l.quantity),delivered:0,received:0};
  });
  const expected=JSON.stringify(rows.map(r=>({id:r.id,revision:r.revision})));
  guard(`SELECT 1 FROM flow_entities WHERE id=? AND type='material_warehouse' AND json_extract(data,'$.active')=1`,central.id);
  guard(`SELECT 1 WHERE (SELECT COUNT(*) FROM json_each(?) j JOIN flow_entities m ON m.id=json_extract(j.value,'$.id')
    WHERE m.revision=json_extract(j.value,'$.revision') AND ${activeMaterial}
    AND json_extract(m.data,'$.code') IN (${approved}))=?`,expected,codes.length);
  target='office-supply:'+id;
  const parts:OfficeRepairPartsRequest={id,warehouseId:central.id,at,by:u.userId,state:'pending',lines,deliveries:[],estimateVersion:0,supply:true};
  writes.push(db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(target,requestType,JSON.stringify({closed:false,officePartsRequest:parts}),at,at));
 }else{
  target=req(b.requestId);
  const row=await db.prepare('SELECT revision,data FROM flow_entities WHERE type=? AND id=?').bind(requestType,target).first();
  if(!row||row.revision!==b.revision)fail('درخواست تغییر کرده است. فهرست را تازه کنید.',409);
  const data=JSON.parse(String(row.data)),p:OfficeRepairPartsRequest=data.officePartsRequest;
  const delivery=p.deliveries.find(d=>d.id===b.deliveryId);
  if(data.closed||!p.supply||!delivery||delivery.receivedAt||delivery.costRial==null)fail('این تحویل در انتظار تأیید نیست.',409);
  const line=p.lines.find(l=>l.partCode===delivery.partCode);
  if(!line||(line.received||0)+delivery.quantity>line.delivered)fail('مقدار تحویل با درخواست مطابقت ندارد.',409);
  guard('SELECT 1 FROM flow_entities WHERE id=? AND revision=? AND type=?',target,b.revision,requestType);
  guard('SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse=? AND quantity>=?',delivery.batchId,transferStage,delivery.quantity);
  if(pickup){
   if(delivery.by===u.userId)fail('ثبت‌کنندهٔ خروج نمی‌تواند تحویل‌گیرنده باشد.',403);
   if(!delivery.requiresLogistics||delivery.collectedAt)fail('این محموله در انتظار تدارکات نیست.',409);
   delivery.collectedAt=at;delivery.collectedBy=u.userId;
   writes.push(db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(data),at,target,b.revision));
  }else{
  if(delivery.requiresLogistics&&!delivery.collectedAt)fail('ابتدا مسئول تدارکات باید تحویل‌گیری را ثبت کند.',409);
  delivery.receivedAt=at;delivery.receivedBy=u.userId;
  line.received=(line.received||0)+delivery.quantity;
  data.closed=p.lines.every(l=>l.received===l.quantity);
  writes.push(...custodyEntry(db,id,delivery.batchId,transferStage,-delivery.quantity),
    ...custodyEntry(db,id,delivery.batchId,'service:home:office',delivery.quantity),
    db.prepare("INSERT INTO service_lots(id,owner,domain,batch_id,quantity,unit_rial,created) VALUES(?,'office','home',?,?,?,?)").bind(delivery.id,delivery.batchId,delivery.quantity,delivery.costRial,at),
    db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(data),at,target,b.revision));
  }
 }
 writes.push(db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(id,u.userId,target,kind,payload,at));
 await db.batch(writes);
 return {saved:true,requestId:target};
}
