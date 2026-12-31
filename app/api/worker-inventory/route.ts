import {lineKeeper,approvedReceipt,waitingStation,sharedLineParts,guardLineParts} from '@/lib/line-opening';
import {acceptsStock} from '@/lib/warehouse-receipt-policy';
import {keeperRoot,warehouseEditData} from '@/lib/warehouse-tree';
import {isFloorLocation,validWarehouseLocation} from '@/lib/warehouse-floor';
import {assistantWarehouse} from '@/lib/warehouse-assistance';
import {materialWarehouses,warehouseDirectory,warehouseMember,stockSlotUpsert} from '@/lib/material-warehouses';
import {postSemiBatch} from '@/lib/line-semi';
import {factoryRecord} from '@/lib/factory-privacy';
import {drainAccountingQueue} from '@/lib/accounting';
import {reservedBatchCodes} from '@/lib/batch-code-reservations';
import {batchScanCode} from '@/lib/batch-qr';
import {syncWorkerCounts} from '@/lib/inventory-counts';
import {assertWarehouseNotCounting} from '@/lib/stocktake-lock';
import {productionEligible} from '@/lib/production-people';
import {requireAccess,checkOrigin,accessResponse,AccessError} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {boundedBody} from '@/lib/firmware-storage';
import {flowRole,warehouseAccess,entity} from '@/lib/material-flow';
import {routineSource} from '@/app/api/routine-production/route';
import {workerStock} from '@/lib/production-positions';
import {scaled} from '@/lib/production';
import {suggestBatchNumber} from '@/lib/batch-number';
import {tehranDay} from '@/lib/serials';
import {supplyLock,holdChecks} from '@/lib/sourcing';

const fail=(m:string,s=400):never=>{throw new AccessError(m,s)};
const text=(v:unknown,n=200)=>{if(typeof v!=='string'||!v.trim()||v.length>n)fail('اطلاعات الزامی معتبر نیست.');return (v as string).trim()};
const json=(v:unknown)=>Response.json(v,{headers:{'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'}});
function stationPolicy(s:Awaited<ReturnType<typeof routineSource>>,wid:string,productId:string){
 const line=s.entities.find(e=>e.id===wid&&e.type==='material_warehouse');
 const counted=s.entities.some(e=>e.type==='period_opening'&&e.data.warehouseId===wid&&e.data.kind==='material'&&e.data.state==='posted');
 const effective=s.entities.find(e=>e.id==='bom-effective:'+productId&&e.type==='bom_effectivity')?.data.bomId;
 if(!counted||line?.data.periodOpening)return 'before_count';
 return effective?'bom:'+effective:'before_bom';
}
function readyForTransfer(d:any){
 return d.materialsConsumed===true||d.origin==='station_receipt'&&d.lineReceived===true&&
  ['before_count','before_bom'].includes(d.lineReceipt?.materialPolicy)&&d.materials?.length===0;
}
function singleLine(rows:any[]){
 return rows.filter(r=>r.type==='material_warehouse'&&r.data.active&&!r.data.deletedAt&&warehouseEditData(r).warehouseType==='production_line').length===1;
}
function lineSources(u:Keeper,rows:any[]){
 return rows.filter(r=>r.type==='material_warehouse'&&lineKeeper(u,{...r,data:warehouseEditData(r)}));
}
function productDestination(w:any){
 return w.type==='material_warehouse'&&keeperRoot(w)&&w.data.active&&!w.data.serviceDomain&&
  (!w.data.warehouseType||['storage','other'].includes(w.data.warehouseType))&&acceptsStock(w.data,'raw')&&acceptsStock(w.data,'finished');
}
function foreman(u:Keeper){
 const p=u.permissions;
 return !!p.flowRoles?.includes('production')&&!p.serviceAgentId&&!p.salesAgentId&&!p.hospitalCenterId&&!assistantWarehouse(u);
}
function access(u:any){if(!u.isAdmin&&(!flowRole(u,'inventory')&&!flowRole(u,'production')||!warehouseAccess(u,'line')))fail('مسئولیت انبار یا تولید خط لازم است.',403);}
type Keeper=Awaited<ReturnType<typeof requireAccess>>;
async function receivingWarehouses(u:Keeper){
 const p=u.permissions;
 if(!flowRole(u,'inventory')||p.salesAgentId||p.serviceAgentId||p.hospitalCenterId||assistantWarehouse(u))fail('مسئولیت انبار مقصد لازم است.',403);
 const warehouses=(await warehouseDirectory()).filter((w:any)=>w.data.active&&!w.data.deletedAt&&warehouseMember(u,w,'inventory')&&(
  w.data.warehouseType==='storage'&&warehouseAccess(u,'raw')||w.data.warehouseType==='scrap'&&warehouseAccess(u,'nonconforming')));
 if(!warehouses.length&&!u.isAdmin)fail('مسئولیت انبار مقصد لازم است.',403);
 return warehouses;
}
// Central receivers need the incoming transfers and their own scrap stock only.
async function centralView(u:Keeper){
 const ws=await receivingWarehouses(u),scope=JSON.stringify(ws.map((w:any)=>w.id)),db=storage();
 const rows=(await db.prepare(`SELECT id,type,revision,json_extract(data,'$.warehouseId') warehouseId,
  json_extract(data,'$.state') state,json_extract(data,'$.quantity') quantity,
  json_extract(data,'$.actual') actual,json_extract(data,'$.reason') reason
  FROM flow_entities WHERE type IN ('line_return','scrap_transfer','scrap_sale_request')
  AND json_extract(data,'$.warehouseId') IN (SELECT value FROM json_each(?))
  AND json_extract(data,'$.state') IN ('pending','resubmitted','discrepancy') ORDER BY created,id`).bind(scope).all()).results;
 const transfers=(type:string)=>rows.filter((r:any)=>r.type===type).map(({id,revision,type:_,...data}:any)=>({
  id,revision,data:{...data,warehouseName:ws.find((w:any)=>w.id===data.warehouseId)?.data.name}
 }));
 const scrapWarehouses=ws.filter((w:any)=>w.data.warehouseType==='scrap').map((w:any)=>({id:w.id,name:w.data.name}));
 const stock=scrapWarehouses.length?(await db.prepare(`SELECT b.item_id,b.warehouse,b.quantity,r.payload FROM inventory_balances b
  JOIN records r ON r.id=b.item_id AND r.kind='batch' WHERE b.quantity>0
  AND b.warehouse IN (SELECT 'scrap:'||value FROM json_each(?))`).bind(JSON.stringify(scrapWarehouses.map((w:any)=>w.id))).all()).results.map(({payload,...row}:any)=>({...row,batch:factoryRecord(JSON.parse(payload))})):[];
 return json({centralWarehouses:ws.filter((w:any)=>w.data.warehouseType==='storage').map((w:any)=>({id:w.id,name:w.data.name,locations:w.data.locations||[]})),
  scrapWarehouses,stock,lineReturns:transfers('line_return'),scrapTransfers:transfers('scrap_transfer'),scrapSaleRequests:transfers('scrap_sale_request')});
}
async function serialPages(u:Keeper,ws:any[],params:URLSearchParams){
 const db=storage(),assigned=lineSources(u,ws),only=singleLine(ws),owner=only&&assigned.length===1?assigned[0].id:'';
 const serial=params.get('serial')||'',after=params.get('waitingAfter')||'',cursor=params.get('transitAfter')||'',next=params.get('readyAfter')||'';
 if([serial,after,next].some(v=>v&&!/^\d{6}$/.test(v))||cursor&&!/^[a-f0-9-]{36}$/i.test(cursor))fail('شناسهٔ صفحه یا سریال معتبر نیست.');
 const scope=JSON.stringify(assigned.map(w=>w.id));
 const waiting=owner?await waitingStation(db,after,serial):[];
 const countDone=waiting.length&&!assigned[0].data.periodOpening&&await db.prepare("SELECT 1 FROM flow_entities WHERE type='period_opening' AND json_extract(data,'$.warehouseId')=? AND json_extract(data,'$.kind')='material' AND json_extract(data,'$.state')='posted' LIMIT 1").bind(owner).first();
 const boms=countDone?(await db.prepare("SELECT id,json_extract(data,'$.bomId') bom FROM flow_entities WHERE type='bom_effectivity' AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(waiting.map(v=>'bom-effective:'+v.productId))).all<{id:string;bom:string}>()).results:[];
 const ready=assigned.length?(await db.prepare(`SELECT b.id,b.revision,substr(b.id,8) serial,
  coalesce(json_extract(b.data,'$.model'),json_extract(r.payload,'$.model')) model,
  coalesce(json_extract(b.data,'$.openingWarehouse'),json_extract(b.data,'$.lineReceipt.warehouseId'),?) source
  FROM flow_entities b JOIN inventory_balances q ON q.item_id=b.id AND q.warehouse='line_finished' AND q.quantity=1000
  JOIN records r ON r.id=b.id AND r.kind='device'
  WHERE b.type='build' AND b.id>? AND (?='' OR b.id='device:'||?)
  AND source IN (SELECT value FROM json_each(?)) AND json_extract(b.data,'$.state')='assembled'
  AND json_extract(b.data,'$.lineReceived')=1 AND json_extract(b.data,'$.latestQc.serialQc')=1
  AND json_extract(b.data,'$.latestQc.verdict')='pass' AND json_extract(b.data,'$.packagedAt') IS NOT NULL
  AND (json_extract(b.data,'$.materialsConsumed')=1 OR (json_extract(b.data,'$.origin')='station_receipt'
    AND json_extract(b.data,'$.lineReceipt.materialPolicy') IN ('before_count','before_bom') AND json_array_length(b.data,'$.materials')=0))
  ORDER BY b.id LIMIT 51`).bind(owner,'device:'+next,serial,serial,scope).all<{id:string;serial:string}>()).results:[];
 const transit=assigned.length&&!serial?(await db.prepare(`SELECT id,json_extract(data,'$.warehouseId') warehouseId,
  json_array_length(data,'$.deviceIds') total,json_array_length(data,'$.received') received,json_extract(data,'$.pending') pending
  FROM flow_entities WHERE type='handoff' AND json_extract(data,'$.serialTransfer')=1 AND id>?
  AND json_extract(data,'$.sourceWarehouseId') IN (SELECT value FROM json_each(?))
  AND json_array_length(data,'$.pending')>0 ORDER BY id LIMIT 21`).bind(cursor,scope).all<{id:string;pending:string}>()).results:[];
 return {waiting:waiting.slice(0,50).map(({serial,model,revision,productId})=>{
  const bom=boms.find(b=>b.id==='bom-effective:'+productId)?.bom;
  return {serial,model,revision,warehouseId:owner,materialPolicy:!countDone?'before_count':bom?'bom:'+bom:'before_bom'};
 }),waitingAfter:waiting.length>50?waiting[49].serial:'',lineFinished:ready.slice(0,50),readyAfter:ready.length>50?ready[49].serial:'',
 inTransit:transit.slice(0,20).map(t=>({...t,pending:JSON.parse(t.pending).map((id:string)=>id.slice(7))})),transitAfter:transit.length>20?transit[19].id:''};
}
export async function GET(request?:Request){try{const u=await requireAccess();if(request&&new URL(request.url).searchParams.get('view')==='central')return await centralView(u);
 const supervision=foreman(u)&&!warehouseAccess(u,'line');
 if(!supervision)access(u);
 const params=new URLSearchParams(request?new URL(request.url).search:'');
 if(params.get('view')==='serials'){access(u);return json(await serialPages(u,await materialWarehouses(),params))}
 await syncWorkerCounts();const s=await routineSource();const buffers=s.entities.filter((e:any)=>e.type==='worker_buffer');const needs:any[]=[];for(const position of s.members){const lines=new Map<string,any>();for(const j of s.entities.filter((e:any)=>e.type==='routine_job'&&e.data.custodyVersion===2&&e.data.memberId===position.id&&e.data.state==='open'))for(const l of j.data.step.bom){const key=l.partCode+'|'+l.unit;const old=lines.get(key)||{partCode:l.partCode,unit:l.unit,name:l.name||l.partCode,required:0,reserve:0};old.required+=l.quantity*j.data.remaining;lines.set(key,old);}for(const e of buffers.filter((e:any)=>e.data.positionId===position.id)){const key=e.data.partCode+'|'+e.data.unit;const old=lines.get(key)||{partCode:e.data.partCode,unit:e.data.unit,name:e.data.materialName,required:0,reserve:0};old.reserve=e.data.quantity;lines.set(key,old);}for(const l of lines.values()){const ids=s.records.filter((r:any)=>r.kind==='batch'&&JSON.parse(r.payload).partCode===l.partCode&&JSON.parse(r.payload).unit===l.unit).map((r:any)=>r.id),held=s.balances.filter((b:any)=>b.warehouse===workerStock(position.id)&&ids.includes(b.item_id)).reduce((n:number,b:any)=>n+b.quantity,0),shortage=Math.max(0,l.required+l.reserve-held);if(shortage)needs.push({...l,positionId:position.id,positionName:position.name,held,shortage});}}if(supervision){
  const positions=s.members.filter((m:any)=>productionEligible(m,s.entities)).map((m:any)=>({id:m.id,name:m.name}));
  const stock=s.balances.filter((b:any)=>b.quantity>0&&b.warehouse.startsWith('worker:')).map((b:any)=>({...b,batch:factoryRecord(JSON.parse(s.records.find((r:any)=>r.id===b.item_id)?.payload||'{}'))}));
  return json({supervision:true,positions,stock,needs,
   materials:s.entities.filter((e:any)=>e.type==='material').map((e:any)=>({id:e.id,code:e.data.code,name:e.data.name})),
   countRounds:s.entities.filter((e:any)=>e.type==='worker_count_round'&&e.data.state==='counting'),
   nonconforming:s.entities.filter((e:any)=>e.type==='worker_nonconforming'&&e.data.state!=='closed')
  });
 }
 const sources=lineSources(u,s.entities),onlyLine=singleLine(s.entities);
 const owns=(d:any)=>sources.some(w=>w.id===(d.openingWarehouse||d.lineReceipt?.warehouseId))||(!d.openingWarehouse&&!d.lineReceipt?.warehouseId&&onlyLine&&sources.length===1);
 const pages=await serialPages(u,s.entities,params);
 const productDestinations=sources.length?s.entities.filter(productDestination).map(w=>({id:w.id,name:w.data.name})):[];
 return json({...pages,productDestinations,countPolicies:s.entities.filter((e:any)=>e.type==='worker_count_policy'),countRounds:s.entities.filter((e:any)=>e.type==='worker_count_round'),isAdmin:u.isAdmin,centralWarehouses:s.entities.filter((e:any)=>e.type==='material_warehouse'&&e.data.active&&e.data.warehouseType==='storage').map((e:any)=>({id:e.id,name:e.data.name,locations:e.data.locations||[]})),lineReturns:s.entities.filter((e:any)=>e.type==='line_return'),builds:s.entities.filter((e:any)=>e.type==='build'&&e.data.workflowVersion===3&&(!e.data.latestQc?.serialQc||owns(e.data))).map((e:any)=>({...e,serial:JSON.parse(s.records.find((r:any)=>r.id===e.id)?.payload||'{}').code||e.id})),scrapTransfers:s.entities.filter((e:any)=>e.type==='scrap_transfer'),scrapSaleRequests:s.entities.filter((e:any)=>e.type==='scrap_sale_request'),scrapWarehouses:s.entities.filter((e:any)=>e.type==='material_warehouse'&&e.data.active&&e.data.warehouseType==='scrap').map((e:any)=>({id:e.id,name:e.data.name})),needs,buffers,materials:s.entities.filter((e:any)=>e.type==='material').map((e:any)=>({id:e.id,...factoryRecord(e.data)})),jobs:s.entities.filter((e:any)=>e.type==='routine_job'&&e.data.custodyVersion===2),positions:s.members.filter((m:any)=>productionEligible(m,s.entities)).map((m:any)=>({id:m.id,name:m.name})),stock:s.balances.filter((b:any)=>b.quantity>0&&(b.warehouse==='line'||b.warehouse.startsWith('worker:')||b.warehouse==='line_scrap'||b.warehouse.startsWith('scrap:'))).map((b:any)=>({...b,batch:factoryRecord(JSON.parse(s.records.find((r:any)=>r.id===b.item_id)?.payload||'{}'))})),outputs:s.entities.filter((e:any)=>e.type==='worker_output'),nonconforming:s.entities.filter((e:any)=>e.type==='worker_nonconforming')});}catch(e){return accessResponse(e)||Response.json({error:'خواندن موجودی کارگران انجام نشد.'},{status:503})}}

export async function POST(request:Request){try{
 checkOrigin(request);const u=await requireAccess();const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,50000)));
 const central=['receive_from_line','receive_scrap','request_scrap_sale'].includes(b.mode);
 const managesWorkers=foreman(u)&&['count_policy','count_worker','set_buffer','assign_diagnosis'].includes(b.mode);
 if(!central){if(!managesWorkers)access(u);}
 else if(!u.isAdmin){
  const ws=await receivingWarehouses(u);
  const target=b.mode==='request_scrap_sale'?text(b.warehouseId):(await storage().prepare("SELECT json_extract(data,'$.warehouseId') warehouseId FROM flow_entities WHERE id=? AND type=?").bind(text(b.transferId),b.mode==='receive_from_line'?'line_return':'scrap_transfer').first<{warehouseId:string}>())?.warehouseId;
  if(!ws.some((w:any)=>w.id===target&&w.data.warehouseType===(b.mode==='receive_from_line'?'storage':'scrap')))fail('این عملیات فقط در اختیار مسئول انبار مقصد است.',403);
 }
 if(b.confirmed!==true||typeof b.id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(b.id))fail('تأیید و شناسه عملیات لازم است.');
 const db=storage(),signature=JSON.stringify(b),prior:any=await db.prepare('SELECT payload,actor FROM inventory_operations WHERE id=?').bind(b.id).first();
 if(prior){if(prior.payload!==signature||prior.actor!==u.userId)fail('شناسه تکراری با اطلاعات متفاوت.',409);return json({saved:true,repeated:true});}
 const s=await routineSource(),now=new Date().toISOString(),stamp={actor:u.userId,name:u.name,at:now},stmts:D1PreparedStatement[]=[],checks:D1PreparedStatement[]=[],touched:string[]=[],writes=new Map<string,{type:string;data:any}>();
 const get=(id:string,type:string)=>{const r=s.entities.find((e:any)=>e.id===id&&e.type===type);if(!r)fail('پرونده مرتبط پیدا نشد.',404);return r;};
 const edit=(id:string,type:string)=>{const r=get(id,type);if(r.revision!==b.revision)fail('پرونده تغییر کرده؛ تازه‌سازی کنید.',409);return structuredClone(r.data);};
 const put=(id:string,type:string,data:any)=>writes.set(id,{type,data});
 const guard=(q:string,...args:any[])=>checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+q+' THEN guard ELSE 0 END WHERE id=?').bind(...args,b.id));
 const entries=new Map<string,number>();
 const entry=(itemId:string,wh:string,delta:number)=>{const key=JSON.stringify([itemId,wh]);entries.set(key,(entries.get(key)||0)+delta);touched.push(itemId);};
 const checkLineOwner=(wid:string)=>{
  if(u.profileReview||u.rolePreview||!u.isAdmin&&!u.permissions.warehouseResponsibilities?.some(g=>g.role==='inventory'&&g.warehouseId===wid))fail('فقط مسئول همین خط مجاز است.',403);
 };
 const batch=(id:string)=>{const r=s.records.find((r:any)=>r.id===id&&r.kind==='batch');if(!r)fail('بچ کالا پیدا نشد.');guard('EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)',r.id,r.payload);const data=JSON.parse(r.payload);const counted=data.origin==='period_opening'&&data.lineOpeningId&&data.status==='موجودی ابتدای دوره'&&(['allocate','return_to_line','reject_parts'].includes(b.mode)||data.source==='opening_nc'&&['dispatch_scrap','receive_scrap','request_scrap_sale'].includes(b.mode));
  if(counted&&!central)checkLineOwner(data.warehouseId);
  const scrap=['opening_hold','line_reject'].includes(data.source)&&['dispatch_scrap','receive_scrap','request_scrap_sale'].includes(b.mode);
  if(scrap&&!central)checkLineOwner(data.warehouseId);
  if(!counted&&!scrap&&data.status!=='تأیید'||data.expiry&&data.expiry<tehranDay())fail('کالای قابل مصرف و غیرمنقضی لازم است.');return data;};
 const balance=(id:string,wh:string)=>s.balances.find((x:any)=>x.item_id===id&&x.warehouse===wh)?.quantity||0;
 const member=(id:string)=>{if(!s.members.some((m:any)=>m.id===id&&productionEligible(m,s.entities)))fail('جایگاه تولید یا کارگر فعال را انتخاب کنید.');return id;};
 let pending=false;
 function serialSource(d:any){
  const sources=lineSources(u,s.entities),wid=d.openingWarehouse||d.lineReceipt?.warehouseId;
  const source=wid?sources.find(w=>w.id===wid):singleLine(s.entities)&&sources.length===1?sources[0]:null;
  if(!source)fail('مسئول همین انبار خط باید تحویل را انجام دهد.',403);
  return source.id;
 }
 function currentBoard(id:string,d:any){
  guard("EXISTS(SELECT 1 FROM board_station_jobs WHERE body=? AND failure IS NULL AND recorded_at IS NOT NULL AND cast(id as text)||'-'||cast(recorded_at as text)=?)",id.slice(7),d.latestQc.generation);
 }
 if(b.mode==='receive_station'){
  const wid=serialSource({}),line=get(wid,'material_warehouse');
  if(!acceptsStock(line.data,'finished'))fail('این انبار خط مجوز دریافت محصول نهایی ندارد.',403);
  const serial=text(b.serial,6),did='device:'+serial;
  if(!/^\d{6}$/.test(serial)||text(b.scannedCode)!==serial||b.labelVerified!==true||!Number.isSafeInteger(b.revision))
   fail('سریال دستگاه را اسکن و با لیبل چاپ‌شده تطبیق دهید.');
  await assertWarehouseNotCounting(db,wid);
  const r=await approvedReceipt(db,serial,b.revision,guard),qc=JSON.parse(r.qc);
  const materialPolicy=stationPolicy(s,wid,r.productId);
  if(b.materialPolicy!==materialPolicy||b.warehouseId!==wid)fail('وضعیت مصرف، نسخهٔ BOM یا انبار خط تغییر کرده است. فهرست را تازه کنید.',409);
  const planId='station-receipt:'+serial,trace={origin:'station_receipt',jobId:r.jobId,recordedAt:r.recordedAt,operationId:b.id,...stamp};
  const consumed=materialPolicy.startsWith('bom:');
  const consumption:any={materials:[],materialsConsumed:consumed};
  if(consumed){
   const parts=await sharedLineParts(db,wid,r.productId);
   if(materialPolicy!=='bom:'+parts.bom.id)fail('نسخهٔ فهرست قطعات تغییر کرده است. دوباره بررسی کنید.',409);
   guardLineParts(guard,r.productId,parts);
   for(const m of parts.materials){
    entry(m.batchId,'line',-m.quantity);
    stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'event',?,?)")
     .bind(crypto.randomUUID(),JSON.stringify({device:did,stage:'مصرف قطعه',batch:m.batchId,quantity:String(m.quantity/1000),operator:u.name,productionOrder:did,...stamp}),now));
   }
   Object.assign(consumption,{bomId:parts.bom.id,bomSnapshot:parts.lines,consumptionOperationId:b.id,
    materials:parts.materials.map(({batchId,partCode,quantity})=>({batchId,partCode,quantity}))});
  }
  stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)")
   .bind(did,JSON.stringify({...trace,code:serial,product:r.productId,productName:r.name,productCode:r.code,model:r.model}),now));
  put(did,'build',{...trace,deviceId:did,productId:r.productId,productName:r.name,model:r.model,planId,
   templateId:r.templateId,workflowVersion:3,latestQc:qc.latestQc,serialQc:qc.last,packagedAt:qc.last.at,packagedBy:qc.latestQc.actor,
   state:'assembled',lineReceived:true,lineReceipt:{...stamp,warehouseId:wid,materialPolicy},...consumption});
  put('station-label:'+did,'print',{planId,deviceId:did,source:'existing_label_scan',by:u.name,...stamp,notes:'تطبیق لیبل چاپ‌شده هنگام دریافت محصول خط'});
  entry(did,'line_finished',1000);
 }else if(b.mode==='dispatch_finished'){
  const items=b.items===undefined?[b]:b.items,dest=get(text(b.warehouseId),'material_warehouse');
  if(!Array.isArray(items)||!items.length||items.length>100)fail('هر بار بین یک تا ۱۰۰ دستگاه ارسال کنید.');
  const deviceIds:string[]=[],seen=new Set<string>();let source='';
  if(s.entities.some(r=>r.id===b.id))fail('شناسهٔ عملیات تکراری است.',409);
  if(!productDestination(dest))fail('انبار مقصد باید مجاز به پذیرش محصول نهایی باشد.');
  for(const item of items){
   const id=text(item?.deviceId),build=get(id,'build'),d=build.data,wid=serialSource(d);
   if(seen.has(id))fail('یک سریال دو بار در بار قرار گرفته است.');
   if(build.revision!==item.revision)fail('وضعیت دستگاه تغییر کرده است. فهرست را تازه کنید.',409);
   if(source&&wid!==source)fail('دستگاه‌ها باید از یک انبار خط باشند.');
   source=wid;seen.add(id);deviceIds.push(id);
   if(!d.latestQc?.serialQc||d.latestQc.verdict!=='pass'||d.state!=='assembled'||!d.lineReceived||!readyForTransfer(d)||
    !d.packagedAt||d.workflowVersion!==3||balance(id,'line_finished')!==1000)fail('محصول آمادهٔ ارسال نیست.',409);
   if(text(item.scannedCode)!==id.slice(7))fail('سریال روی کارتن با دستگاه انتخاب‌شده یکی نیست.');
   currentBoard(id,d);
   if(!s.entities.some(r=>r.type==='print'&&r.data.planId===d.planId))fail('ابتدا ثبت چاپ لیبل این دستگاه را بررسی کنید.');
   entry(id,'line_finished',-1000);entry(id,'product_transit',1000);
   put(id,'build',{...d,state:'awaiting_receipt',handoffId:b.id});
   stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'event',?,?)")
    .bind(crypto.randomUUID(),JSON.stringify({device:id,stage:'ارجاع به انبار محصول نهایی',date:tehranDay(),operator:u.name,operationId:b.id}),now));
  }
  await assertWarehouseNotCounting(db,source);
  put(b.id,'handoff',{warehouseId:dest.id,sourceWarehouseId:source,serialTransfer:true,deviceIds,pending:deviceIds,received:[],state:'pending',by:u.name,actor:u.userId,notes:'',history:[]});
 }else if(b.mode==='package_finished'){
  const id=text(b.deviceId),d=edit(id,'build');if(d.latestQc?.serialQc)fail('کنترل بسته‌بندی این دستگاه در فرم کیفیت انجام شده است.');if(d.origin==='line_opening')checkLineOwner(d.openingWarehouse);if(d.workflowVersion!==3||d.latestQc?.verdict!=='pass'||!['prepared','assembled'].includes(d.state)||d.lineReceived)fail('محصول تأیید کیفی نشده یا قبلاً دریافت شده است.');const positionId=member(text(b.positionId));put(id,'build',{...d,state:'assembled',packagedAt:now,packagingPositionId:positionId,packagedBy:u.userId});
 }else if(b.mode==='receive_finished'){
  const id=text(b.deviceId),d=edit(id,'build'),r=s.records.find((r:any)=>r.id===id&&r.kind==='device');if(!r||JSON.parse(r.payload).code!==String(b.scannedCode).trim())fail('سریال همین دستگاه را اسکن کنید.');const receipt=d.latestQc?.serialQc?{...stamp,warehouseId:serialSource(d)}:stamp;
  if(d.latestQc?.serialQc){currentBoard(id,d);await assertWarehouseNotCounting(db,serialSource(d))}
  if(d.origin==='line_opening'){
   checkLineOwner(d.openingWarehouse);
   if(d.workflowVersion!==3||d.state!=='assembled'||!d.packagedAt||d.latestQc?.verdict!=='pass'||d.lineReceived||!d.materialsConsumed||b.labelVerified!==true)fail('تأیید کیفیت، بسته‌بندی و تطبیق لیبل چاپ‌شده لازم است.');
   // Material consumption is settled at cutover or completion, never again on receipt.
   entry(id,'line_finished',1000);
   put(id,'build',{...d,lineReceived:true,lineReceipt:receipt});
   put('opening-label:'+id,'print',{planId:d.planId,deviceId:id,source:'existing_label_scan',by:u.name,...stamp,notes:'مشاهده و تطبیق لیبل چاپ‌شدهٔ دستگاه ابتدای دوره'});
  }else{
  if(d.workflowVersion!==3||d.state!=='assembled'||!d.packagedAt||d.latestQc?.verdict!=='pass'||d.lineReceived||d.materialsConsumed||!d.assemblerId)fail('دستگاه بسته‌بندی‌شده و تأیید کیفی‌شده آماده دریافت نیست.');for(const material of d.materials)batch(material.batchId);const wh=workerStock(d.assemblerId),missing=d.materials.filter((m:any)=>balance(m.batchId,wh)<m.quantity);
  if(missing.length){pending=true;put(id,'build',{...d,physicalLineReceipt:stamp,pendingMaterialReceipt:missing});}else{for(const m of d.materials)entry(m.batchId,wh,-m.quantity);entry(id,'line_finished',1000);put(id,'build',{...d,lineReceived:true,lineReceipt:receipt,materialsConsumed:true,pendingMaterialReceipt:[]});put('worker-finished:'+id,'worker_finished_receipt',{deviceId:id,positionId:d.assemblerId,workerName:d.assembler,planId:d.planId,bomId:d.bomId,materials:d.materials,...stamp});}
  }
 }else if(b.mode==='dispatch_scrap'){
  const itemId=text(b.batchId),d=batch(itemId),q=scaled(b.quantity),w=get(text(b.warehouseId),'material_warehouse');if(!w.data.active||w.data.warehouseType!=='scrap')fail('انبار داغی فعال تعریف‌شده توسط کاربر را انتخاب کنید.');if(![itemId,d.code].includes(batchScanCode(b.scannedCode)))fail('بچ داغی را اسکن کنید.');entry(itemId,'line_scrap',-q);entry(itemId,'scrap_transit',q);put('scrap-transfer:'+b.id,'scrap_transfer',{batchId:itemId,quantity:q,warehouseId:w.id,warehouseName:w.data.name,state:'pending',dispatch:stamp});
 }else if(b.mode==='receive_scrap'){
  const id=text(b.transferId),t=edit(id,'scrap_transfer');if(t.state!=='pending')fail('انتقال قبلاً دریافت شده است.',409);const d=batch(t.batchId);if(![t.batchId,d.code].includes(batchScanCode(b.scannedCode))||scaled(b.quantity)!==t.quantity)fail('بچ و تعداد واقعی باید با انتقال تطبیق داشته باشند.');entry(t.batchId,'scrap_transit',-t.quantity);entry(t.batchId,'scrap:'+t.warehouseId,t.quantity);put(id,'scrap_transfer',{...t,state:'received',received:stamp});
 }else if(b.mode==='request_scrap_sale'){
  const itemId=text(b.batchId),w=get(text(b.warehouseId),'material_warehouse'),q=scaled(b.quantity);if(!w.data.active||w.data.warehouseType!=='scrap'||balance(itemId,'scrap:'+w.id)<q)fail('موجودی داغی در انبار انتخاب‌شده کافی نیست.');const already=s.entities.filter((e:any)=>e.type==='scrap_sale_request'&&e.data.batchId===itemId&&e.data.warehouseId===w.id&&e.data.state==='pending').reduce((n:number,e:any)=>n+e.data.quantity,0);if(already+q>balance(itemId,'scrap:'+w.id))fail('برای این مقدار درخواست فروش باز وجود دارد.');put('scrap-sale:'+b.id,'scrap_sale_request',{batchId:itemId,warehouseId:w.id,quantity:q,state:'pending',reason:text(b.reason,4000),requested:stamp});
 }else if(b.mode==='dispatch_to_central'){
  const itemId=text(b.batchId),d=batch(itemId),q=scaled(b.quantity),w=get(text(b.warehouseId),'material_warehouse');if(!w.data.active||w.data.warehouseType!=='storage')fail('انبار مرکزی فعال را انتخاب کنید.');if(![itemId,d.code].includes(batchScanCode(b.scannedCode)))fail('بچ کالای برگشتی را اسکن کنید.');entry(itemId,'line',-q);entry(itemId,'line_return_transit',q);put('line-return:'+b.id,'line_return',{batchId:itemId,quantity:q,warehouseId:w.id,warehouseName:w.data.name,state:'pending',dispatch:stamp,history:[]});
 }else if(b.mode==='receive_from_line'){
  const id=text(b.transferId),d=edit(id,'line_return'),raw=batch(d.batchId),actual=String(b.quantity)==='0'?0:scaled(b.quantity);if(!['pending','resubmitted'].includes(d.state))fail('این برگشت منتظر دریافت نیست.');if(![d.batchId,raw.code].includes(batchScanCode(b.scannedCode)))fail('بچ کالای برگشتی را اسکن کنید.');if(actual!==d.quantity){pending=true;put(id,'line_return',{...d,state:'discrepancy',actual,history:[...d.history,{mode:b.mode,actual,...stamp}]});}else{const w=get(d.warehouseId,'material_warehouse');await assertWarehouseNotCounting(db,w.id);const bin=text(b.location),location=w.id+'|'+bin;if(!validWarehouseLocation(bin,w.data.locations||[]))fail('محل معتبر انبار را انتخاب کنید.');if(!isFloorLocation(bin))checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN NOT EXISTS(SELECT 1 FROM flow_slots WHERE location=? AND batch_id<>? AND quantity>0) THEN guard ELSE 0 END WHERE id=?').bind(location,d.batchId,b.id));if(b.locationNote!==undefined&&(typeof b.locationNote!=='string'||b.locationNote.length>500))fail('یادداشت محل حداکثر ۵۰۰ نویسه است.');stmts.push(db.prepare(stockSlotUpsert).bind(location,d.batchId,actual,b.locationNote?.trim()??null));entry(d.batchId,'line_return_transit',-actual);entry(d.batchId,'raw',actual);put(id,'line_return',{...d,state:'received',received:stamp,location,history:[...d.history,{mode:b.mode,actual,...stamp}]});}
 }else if(b.mode==='revise_line_return'){
  const id=text(b.transferId),d=edit(id,'line_return');if(d.state!=='discrepancy')fail('برگشت باید دارای مغایرت باشد.');const q=scaled(b.quantity),difference=q-d.quantity;entry(d.batchId,'line',-difference);entry(d.batchId,'line_return_transit',difference);put(id,'line_return',{...d,quantity:q,state:'resubmitted',history:[...d.history,{mode:b.mode,quantity:q,reason:text(b.reason,4000),...stamp}]});
 }else if(b.mode==='count_policy'){
  if(!u.isAdmin&&!flowRole(u,'production'))fail('تنظیم دوره انبارگردانی با مسئول خط است.',403);const positionId=member(text(b.positionId));if(!Number.isSafeInteger(b.everyDays)||b.everyDays<1||b.everyDays>366)fail('دوره شمارش به روز معتبر باشد.');const old=s.entities.find((e:any)=>e.id==='worker-count-policy:'+positionId);put('worker-count-policy:'+positionId,'worker_count_policy',{positionId,everyDays:b.everyDays,active:b.active===true,nextDay:old?.data.nextDay||tehranDay(),...stamp});
 }else if(b.mode==='set_buffer'){
  if(!u.isAdmin&&!flowRole(u,'production'))fail('تعیین ذخیره با مسئول خط است.',403);const positionId=member(text(b.positionId)),m=get(text(b.materialId),'material'),q=String(b.quantity)==='0'?0:scaled(b.quantity);put('worker-buffer:'+positionId+':'+m.id,'worker_buffer',{positionId,materialId:m.id,partCode:m.data.code,materialName:m.data.name,unit:m.data.unit,quantity:q,...stamp});
 }else if(b.mode==='count_worker'){
  if(!u.isAdmin&&!flowRole(u,'production'))fail('تصمیم انبارگردانی کارگر با مسئول خط است.',403);const positionId=member(text(b.positionId)),itemId=text(b.batchId),d=batch(itemId),actual=String(b.actual)==='0'?0:scaled(b.actual),returned=String(b.returned)==='0'?0:scaled(b.returned),wh=workerStock(positionId);if(actual<returned)fail('برگشتی از شمارش واقعی بیشتر است.');if(![itemId,d.code].includes(batchScanCode(b.scannedCode)))fail('بچ را اسکن کنید.');const expected=balance(itemId,wh);if(actual!==expected){pending=true;put('worker-count:'+b.id,'worker_count',{positionId,batchId:itemId,expected,actual,returned,state:'discrepancy',reason:text(b.reason,4000),...stamp});}else{if(returned){entry(itemId,wh,-returned);entry(itemId,'line',returned);}put('worker-count:'+b.id,'worker_count',{positionId,batchId:itemId,expected,actual,returned,kept:actual-returned,state:'completed',...stamp});}
 }else if(['allocate','return_to_line','reject_parts'].includes(b.mode)){
  const positionId=member(text(b.positionId)),itemId=text(b.batchId),q=scaled(b.quantity),d=batch(itemId),wh=workerStock(positionId);
  if(typeof b.scannedCode!=='string'||![itemId,d.code].includes(batchScanCode(b.scannedCode)))fail('بارکد اسکن‌شده باید متعلق به همین بچ باشد.');
  if(b.mode==='allocate'){entry(itemId,'line',-q);entry(itemId,wh,q);}
  else if(b.mode==='return_to_line'){entry(itemId,wh,-q);entry(itemId,'line',q);}
  else{entry(itemId,wh,-q);entry(itemId,'nonconforming',q);put('worker-nc:'+b.id,'worker_nonconforming',{positionId,batchId:itemId,quantity:q,remaining:q,state:'pending',reason:text(b.reason,4000),history:[{mode:b.mode,...stamp}]});}
 }else if(b.mode==='physical_output'){
  const r=get(text(b.jobId),'routine_job'),j=structuredClone(r.data);if(b.revision!==r.revision)fail('مأموریت تغییر کرده است.',409);
  if(j.custodyVersion!==2||j.state!=='open'||!Number.isSafeInteger(b.good)||b.good<1)fail('مأموریت باز و تعداد صحیح لازم است.');
  const outstanding=s.entities.filter((e:any)=>e.type==='worker_output'&&e.data.jobId===r.id&&e.data.state!=='received').reduce((n:number,e:any)=>n+e.data.good,0);
  if(b.good+outstanding>j.remaining)fail('خروجی از مقدار باقی‌مانده مأموریت بیشتر است.');
  put('worker-output:'+b.id,'worker_output',{jobId:r.id,positionId:j.memberId,positionName:j.memberName,lotId:j.lotId,good:b.good,state:'awaiting_receipt',bom:structuredClone(j.step.bom),routeVersion:get(j.lotId,'routine_lot').data.route.version,physicalReceipt:stamp,history:[{mode:b.mode,...stamp}]});
  put(r.id,'routine_job',{...j,history:[...j.history,{mode:'physical_output',outputId:'worker-output:'+b.id,...stamp}]});
 }else if(b.mode==='receive_output'){
  const id=text(b.outputId),o=edit(id,'worker_output');if(!['awaiting_receipt','awaiting_materials'].includes(o.state))fail('این خروجی قبلاً دریافت شده است.',409);
  const jr=get(o.jobId,'routine_job'),j=structuredClone(jr.data),lot=structuredClone(get(o.lotId,'routine_lot').data);if(j.state!=='open'||j.remaining<o.good||lot.cost)fail('مأموریت آماده دریافت نیست.');
  if(lot.semiLine)checkLineOwner(lot.semiLine);
  const wh=workerStock(o.positionId),consumed:any[]=[],missing:any[]=[];
  for(const line of o.bom){let remaining=line.quantity*o.good;for(const sb of s.balances.filter((x:any)=>x.warehouse===wh&&x.quantity>0).sort((a:any,c:any)=>String(a.item_id).localeCompare(c.item_id))){const r=s.records.find((x:any)=>x.id===sb.item_id&&x.kind==='batch');if(!r)continue;const d=JSON.parse(r.payload);const opening=lot.semiLine&&d.lineOpeningId&&d.warehouseId===lot.semiLine&&d.status==='موجودی ابتدای دوره';if(d.partCode!==line.partCode||d.unit!==line.unit||(!opening&&d.status!=='تأیید')||d.expiry&&d.expiry<tehranDay())continue;const q=Math.min(remaining,sb.quantity);if(q>0)guard('EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)',r.id,r.payload);if(q>0)consumed.push({batchId:sb.item_id,quantity:q,partCode:d.partCode});remaining-=q;if(!remaining)break;}if(remaining)missing.push({partCode:line.partCode,quantity:remaining});}
  if(missing.length){pending=true;put(id,'worker_output',{...o,state:'awaiting_materials',missing,history:[...o.history,{mode:'shortage',missing,...stamp}]});}
  else{
   for(const c of consumed){entry(c.batchId,wh,-c.quantity);lot.movements.push({...c,jobId:o.jobId,stage:j.stage,operationId:b.id,...stamp});}
   j.remaining-=o.good;j.outputs.push({id:b.id,good:o.good,scrap:0,rework:0,overtime:false,consumed,physicalOutputId:id,...stamp});
   if(j.stage===lot.route.steps.length-1&&lot.semiLine){
    lot.pending+=o.good;
    o.submittedForQuality=o.good;
   }else if(j.stage===lot.route.steps.length-1){
    const batchId='worker-batch:'+id,code=suggestBatchNumber(lot.route.partCode,tehranDay(),await reservedBatchCodes()).code;
    guard("NOT EXISTS(SELECT 1 FROM records WHERE kind='batch' AND json_extract(payload,'$.code')=?)",code);
    const data={code,part:lot.route.name,partCode:lot.route.partCode,unit:lot.route.unit||'عدد',quantity:String(o.good),status:'تأیید',date:tehranDay(),supplier:'ساخت داخل',workerPositionId:o.positionId,workerName:o.positionName,routineJobId:o.jobId,bomSnapshot:o.bom,routeVersion:o.routeVersion};
    stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)").bind(batchId,JSON.stringify(data),now),db.prepare('INSERT INTO inventory_batches(batch_id,part_code,unit,created) VALUES(?,?,?,?)').bind(batchId,lot.route.partCode,data.unit,now));
    entry(batchId,'line',o.good*1000);put(batchId,'receipt',{batchId,materialId:lot.route.materialId,quantity:o.good*1000,accepted:o.good*1000,rejected:0,state:'stored',warehouseId:'',day:tehranDay(),expiry:'',source:'worker_output',workerPositionId:o.positionId,workerOutputId:id});lot.received+=o.good;o.batchId=batchId;
   }else lot.ready[j.stage+1]+=o.good;
   put(o.jobId,'routine_job',{...j,history:[...j.history,{mode:'receive_output',...stamp}]});put(o.lotId,'routine_lot',lot);put(id,'worker_output',{...o,state:'received',consumed,received:stamp,missing:[],history:[...o.history,{mode:b.mode,...stamp}]});
  }
 }else if(b.mode==='assign_diagnosis'){
  if(!u.isAdmin&&!flowRole(u,'production'))fail('تعیین کار اصلاح با مسئول خط است.',403);const id=text(b.nonconformingId),d=edit(id,'worker_nonconforming');if(d.state!=='pending')fail('این مورد آماده تخصیص نیست.');d.specialistPositionId=member(text(b.positionId));d.state='diagnosing';d.history.push({mode:b.mode,...stamp});put(id,'worker_nonconforming',d);
 }else if(['repair_complete','declare_scrap'].includes(b.mode)){
  const id=text(b.nonconformingId),d=edit(id,'worker_nonconforming');if(d.state!=='diagnosing')fail('ابتدا مسئول خط کار عیب‌یابی را تخصیص دهد.');const q=scaled(b.quantity);if(q>d.remaining)fail('مقدار از مانده نامنطبق بیشتر است.');const reason=text(b.reason,4000);
  const lot=['opening_hold','line_reject','line_opening'].includes(d.origin)?JSON.parse(s.records.find((r:any)=>r.id===d.batchId)?.payload||'{}'):null;
  if(lot&&(lot.warehouseId!==d.warehouseId||lot.unit==='عدد'&&q%1000))fail('انبار و واحد نامنطبق را بررسی کنید.');
  entry(d.batchId,'nonconforming',-q);
  if(b.mode==='declare_scrap')entry(d.batchId,'line_scrap',q);
  else if(lot&&['opening_hold','line_reject'].includes(d.origin)){
   // Preserve the QC result on the original batch even for a partial repair.
   const repaired=await postSemiBatch({db,now,entry,guard,put,stmts},{source:d.origin==='opening_hold'?'opening_quality':'line_output',
    name:lot.part,unit:lot.unit,materialId:lot.materialId,partCode:lot.partCode,warehouseId:d.warehouseId,quantity:q,
    parentBatchId:d.batchId,routineLotId:lot.routineLotId,reference:reason,actor:u.userId,operationId:b.id});
   d.repairs=[...(d.repairs||[]),{batchId:repaired.id,quantity:q,...stamp}];
  }else entry(d.batchId,'line',q);
  d.remaining-=q;d.state=d.remaining?'diagnosing':'closed';d.history.push({mode:b.mode,quantity:q,reason,...stamp});put(id,'worker_nonconforming',d);
 }else fail('عملیات معتبر نیست.');
 if(b.mode==='count_worker'&&!pending){for(const round of s.entities.filter((e:any)=>e.type==='worker_count_round'&&e.data.positionId===b.positionId&&e.data.state==='counting')){const data=structuredClone(round.data);for(const item of data.items)if(item.batchId===b.batchId)item.counted=stamp;data.state=data.items.every((i:any)=>i.counted)?'completed':'counting';put(round.id,'worker_count_round',data);}}
 // One optimistic snapshot protects all source versions and worker-stock movements.
 guard('(SELECT COALESCE(SUM(revision),0) FROM flow_entities)=?',s.entities.reduce((n:number,e:any)=>n+e.revision,0));guard('(SELECT COUNT(*) FROM flow_entities)=?',s.entities.length);guard('(SELECT COUNT(*) FROM inventory_entries)=?',s.entries.length);
 for(const [key,delta] of entries){const [itemId,wh]=JSON.parse(key);if(!delta)continue;if(balance(itemId,wh)+delta<0)fail('موجودی کافی نیست؛ هیچ تغییری ثبت نشد.',409);stmts.push(db.prepare('INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,?,0) ON CONFLICT(item_id,warehouse) DO NOTHING').bind(itemId+'@'+wh,itemId,wh),db.prepare('UPDATE inventory_balances SET quantity=quantity+? WHERE item_id=? AND warehouse=?').bind(delta,itemId,wh),db.prepare('INSERT INTO inventory_entries(id,operation_id,item_id,warehouse,delta) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),b.id,itemId,wh,delta));}
 for(const [id,w] of writes){const old=s.entities.find((e:any)=>e.id===id);stmts.push(old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(w.data),now,id,old.revision):db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(id,w.type,JSON.stringify(w.data),now,now));}
 await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(b.id,'worker_'+b.mode,signature,u.userId,now),...checks,...await supplyLock(db,b.id),...stmts,...holdChecks(db,b.id,touched),db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,b.outputId||b.jobId||b.positionId||b.id,'worker_'+b.mode,signature,now)]);
 await drainAccountingQueue().catch(()=>{});
 return json({saved:true,pending});
 }catch(e){return accessResponse(e)||Response.json({error:'ثبت انجام نشد؛ نسخه یا موجودی تغییر کرده است.'},{status:409});}}
