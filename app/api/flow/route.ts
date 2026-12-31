import {invalidateMaterialReports} from '@/lib/material-report';
import {materialCodes} from '@/lib/material-public-codes';
import {inspectNewMaterials,materialNameKey,accountKey} from '@/lib/material-identity';
import {assistantExecution} from '@/lib/warehouse-assistance';
import {inventoryWorkspaceScope} from '@/lib/member-cartable';
import {postCentralOpening} from '@/lib/central-opening';
import {handleLineOpening} from '@/lib/line-opening';
import {admitsFinishedOpening,checkFinishedOpening} from '@/lib/finished-opening';
import {openingControlId} from '@/lib/opening-stock-control';
import {drainAccountingQueue} from '@/lib/accounting';
import {economicStatements,receiptProvisionalPrice} from '@/lib/economic-events';
import {prepareReplacementReceipt} from '@/lib/purchase-returns';
import {prepareSubcontractReceipt} from '@/lib/subcontract-receipts';
import {productionAssetUsage} from '@/lib/asset-production';
import {incomingReceiptQuantity} from '@/lib/incoming-qc';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {syncReceiptTemplates} from '@/lib/receipt-template-sync';
import {materialCatalogEngineer,canEditMaterialCatalog,canEditMaterialQualityTemplate} from '@/lib/material-catalog-access';
import {reservedBatchCodes} from '@/lib/batch-code-reservations';
import {batchScanCode} from '@/lib/batch-qr';
import {compareIssueSlots,issueAllocationKey,allocationSlotKey} from '@/lib/material-issue';
import {floorAddressSql,isFloorLocation,validWarehouseLocation} from '@/lib/warehouse-floor';
import {prepareReceiptObservation} from '@/lib/receipt-observations';
import {lineMaterialDemand} from '@/lib/line-demand';
import {annualCountMovementStatements,assertWarehouseNotCounting,type CountMovement} from '@/lib/stocktake-lock';
import {productionMemberGuard,workerStock} from '@/lib/production-positions';
import {finishedPreview} from '@/lib/finished-planning';
import {routineSource} from '../routine-production/route';
import {workMembers} from '@/lib/routine-planning';
import {trainingContext} from '@/lib/training-context';
import {receiptPurchases,materialPurchases} from '@/lib/receipt-purchases';
import {normalizedWarehouseName,warehouseDescendants} from '@/lib/warehouse-tree';
import {slotWarehouse,ownsSlot} from '@/lib/warehouse-custody';
import {captureForm} from '@/lib/form-control';
import {materialWarehouses,warehouseDirectory,warehouseMember,receiptQcOwners,receiptQcOwner,receiptWarehouse,warehousePerson,canReceiveWarehouse,storageLocation,displayLocation} from '@/lib/material-warehouses';
import {materialCategories,materialCategory,acceptsStock,validStockCategories,warehouseTypes,receiptQCWarehouse} from '@/lib/warehouse-receipt-policy';
import {productWarrantyMonths,productProductionMode,productSerialIssue} from '@/lib/model';
import {storedAccessPermissions} from '@/lib/permissions';
import {syncMaterialTasks} from '@/lib/material-tasks';
import {storage} from '@/lib/storage';
import {holdChecks,supplyLock,allocatePurchaseReceipt,reconcileReceiptHolds,allocateAcceptedPurchase} from '@/lib/sourcing';
import {requireAccess,requireCatalogDeletionAdmin,checkOrigin,AccessError,accessResponse} from '@/lib/authorization';
import {flowRole,flowRoles,entity,suggestion,warehouseAccess} from '@/lib/material-flow';
import {materialQualityFields,qualityValues} from '@/lib/quality';
import {scaled} from '@/lib/production';
import {normalizeMaterialUnit} from '@/lib/material-units';
import {validMaterialAccount,invalidMaterialAccountMessage,materialAccountingCode,materialAccountingKey,materialAccountingSql,nextMaterialCode} from '@/lib/material-accounting-code';
import {normalizePartCode,receiptDay,suggestBatchNumber} from '@/lib/batch-number';
import {tehranDay,planSerials} from '@/lib/serials';
import {boundedBody} from '@/lib/firmware-storage';
const registeredBatchLabel='شماره بچ ثبت‌شده';
function placementNote(value:unknown){if(value===undefined)return '';if(typeof value!=='string'||value.length>500)throw new AccessError('یادداشت محل حداکثر ۵۰۰ نویسه است.',400);return value.trim()}
const fail=(s:string,status=400):never=>{throw new AccessError(s,status)};
const text=(s:unknown,max=4000)=>{if(typeof s!=='string'||s.length>max)fail('متن معتبر نیست.');return (s as string).trim()};
const needed=(s:unknown,max=200)=>{const v=text(s,max);if(!v)fail('فیلد الزامی خالی است.');return v};
const zero=(s:unknown)=>String(s)==='0'?0:scaled(s);
const arr=(a:any,max=80)=>{if(!Array.isArray(a)||!a.length||a.length>max)fail('فهرست خالی یا بیش از حد مجاز است.');return a as any[]};
const json=(data:unknown)=>Response.json(data,{headers:{'Cache-Control':'no-store'}});
function warehouseSettingsDenied(u:Awaited<ReturnType<typeof requireAccess>>){
 const preview=u.profileReview?'profile':u.rolePreview?'member':null;
 if(u.isAdmin&&!preview)return;
 return Response.json({preview,error:preview?'پیش‌نمایش نقش فعال است. برای تنظیم انبار به حساب مدیر سامانه برگردید.':'نشست فعلی دسترسی مدیریت انبار ندارد. صفحه را تازه کنید و حساب ورود را بررسی کنید.'},{status:403,headers:{'Cache-Control':'no-store'}});
}
async function previewGET(request?:Request){try{
 const purchaseMaterialId=request?new URL(request.url).searchParams.get('materialId')||'':'';if(purchaseMaterialId.length>200)fail('شناسه کالا معتبر نیست.');
 const u=await requireAccess(),db=storage();
 if(request&&new URL(request.url).searchParams.get('view')==='warehouse-settings'){
  const denied=warehouseSettingsDenied(u);if(denied)return denied;
  const [warehouses,agents,stock]=await Promise.all([
   warehouseDirectory(),
   db.prepare("SELECT id,json_extract(data,'$.name') name,json_extract(data,'$.domain') domain,json_extract(data,'$.active') active FROM flow_entities WHERE type='as_agent' AND json_extract(data,'$.active')=1").all(),
   db.prepare("SELECT json_extract(r.data,'$.warehouseId') warehouseId,m.id materialId,json_extract(m.data,'$.name') name,json_extract(m.data,'$.code') code,json_extract(m.data,'$.unit') unit,SUM(s.quantity) quantity FROM flow_slots s JOIN flow_entities r ON r.id=s.batch_id AND r.type='receipt' JOIN flow_entities m ON m.id=json_extract(r.data,'$.materialId') AND m.type='material' WHERE s.quantity>0 GROUP BY warehouseId,m.id").all(),
  ]);
  const keepers=(await db.prepare(`SELECT m.id,m.name,w.value wid FROM flow_entities a JOIN app_members m ON m.id=json_extract(a.data,'$.memberId'),json_each(a.data,'$.bindings') b,json_each(b.value,'$.warehouseIds') w WHERE a.type='member_role_assignment' AND m.status='active' AND json_extract(b.value,'$.profileId')='home-sales'`).all()).results;
  return json({warehouses:warehouses.map(w=>w.data.directOffice||w.data.officeSourceId?{...w,inventoryMembers:keepers.filter(k=>k.wid===w.id)}:w),serviceWarehouseOwners:agents.results,warehouseStock:stock.results,entities:[],roles:[],canManageWarehouses:true});
 }
 if(!['inventory','qc','production','procurement'].some(r=>flowRole(u,r))&&!materialCatalogEngineer(u)&&!u.isAdmin)fail('دسترسی گردش مواد ندارید.',403);const engineeringCatalogOnly=!u.isAdmin&&materialCatalogEngineer(u)&&!u.permissions.flowRoles?.some(r=>['inventory','qc','production','procurement'].includes(r));if(!u.isAdmin&&!u.permissions.flowRoles?.some(r=>['inventory','qc','production','procurement'].includes(r))){const ws=await materialWarehouses();if(!u.permissions.warehouseResponsibilities?.some(r=>ws.some(w=>w.id===r.warehouseId&&w.data.active))&&!engineeringCatalogOnly)fail('مسئولیت انبار فعالی ندارید.',403);}
 // The warehouse catalog is a read-only projection. Do not run receipt
 // synchronization or compute production demand when looking up a material.
 const catalogView=request&&new URL(request.url).searchParams.get('view');
 if(catalogView==='material-catalog'||catalogView==='material-index'||catalogView==='material-detail'){
  const scope=await inventoryWorkspaceScope(u,request);
  const aliases=await materialCodes(db);
  if(catalogView==='material-catalog'){
   return json({entities:[],roles:[...flowRoles.filter(r=>flowRole(u,r)),...(u.permissions.supplyRoles?.includes('engineering')?['engineering']:[])],
    canDefineMaterials:!!(u.isAdmin||u.permissions.flowRoles?.includes('inventory')),
    canEditMaterials:canEditMaterialCatalog(u),canEditMaterialQuality:canEditMaterialQualityTemplate(u),
    canDeleteMaterials:u.isAdmin||u.profileReview?.id==='technical',
    canReviewPurchases:u.isAdmin&&!u.profileReview&&!u.rolePreview&&!u.actingRole&&!trainingContext.getStore(),canImportAccountingMaterials:u.isAdmin&&!u.profileReview,
    canRegisterMaterialCodes:u.isAdmin&&!u.rolePreview&&!u.profileReview&&!aliases.active});
  }
  const presentCode=(code:string)=>aliases.display(code)!==code?{hamnafasCode:aliases.display(code)}:{};
  if(catalogView==='material-index'){
   // Only fields used for local text matching and the result cards.
   const rows=await db.prepare(`SELECT id,revision,json_extract(data,'$.code') code,
    json_extract(data,'$.name') name,json_extract(data,'$.accountingCode') accountingCode,
    json_extract(data,'$.specs') specs FROM flow_entities WHERE type='material'
    ORDER BY created DESC,id LIMIT 20001`).all<{id:string;revision:number;code:string;name:string;accountingCode:string|null;specs:string|null}>();
   if(rows.results.length>20000)fail('فهرست کالاها بیش از حد بزرگ است. اطلاعات ناقص نمایش داده نشد.',409);
   return json({entities:rows.results.map(({id,revision,...data})=>({id,revision,type:'material',data:{...data,...presentCode(data.code)}}))});
  }
  if(!purchaseMaterialId)fail('شناسهٔ کالا لازم است.',400);
  const row=await db.prepare("SELECT id,revision,data FROM flow_entities WHERE type='material' AND id=?").bind(purchaseMaterialId).first<{id:string;revision:number;data:string}>();
  if(!row)return Response.json({error:'کالا پیدا نشد. فهرست را تازه کنید.'},{status:404,headers:{'Cache-Control':'no-store'}});
  const data=JSON.parse(row.data);
  const material={id:row.id,type:'material',revision:row.revision,data:{...data,...presentCode(data.code)}};
  const scoped=!!scope||!u.isAdmin&&!u.permissions.flowRoles?.some(r=>['inventory','qc','production','procurement'].includes(r));
  const directory=await warehouseDirectory();
  const visible=directory.filter(w=>scope?scope.ids.has(w.id):!scoped||warehouseMember(u,w,'inventory')||warehouseMember(u,w,'qc'));
  const warehouses=(engineeringCatalogOnly?directory:visible).map(w=>({
   id:w.id,data:{name:w.data.name,active:w.data.active,parentId:w.data.parentId||'',locations:w.data.locations||[],
    warehouseType:w.data.warehouseType,stockCategories:w.data.stockCategories,directReceiptEnabled:w.data.directReceiptEnabled},
   canReceive:!engineeringCatalogOnly&&canReceiveWarehouse(u,w),
   canIssue:!engineeringCatalogOnly&&w.data.active&&warehouseMember(u,w,'inventory')&&warehouseAccess(u,'raw'),
   canEditMaterialLocation:materialCatalogEngineer(u)&&w.data.active&&!w.data.deletedAt}));
  const allowed=new Set(warehouses.map(w=>w.id));
  const occupied=engineeringCatalogOnly?[]:(await db.prepare(`SELECT DISTINCT s.location,json_extract(r.data,'$.warehouseId') source
   FROM flow_entities r JOIN flow_slots s ON s.batch_id=r.id
   WHERE r.type='receipt' AND json_extract(r.data,'$.materialId')=? AND s.quantity>0`).bind(row.id).all<{location:string;source:string}>()).results;
  const bins=occupied.map(s=>({warehouseId:slotWarehouse(s.location,s.source||''),location:s.location})).filter(s=>allowed.has(s.warehouseId));
  const control=await db.prepare("SELECT json_extract(data,'$.labelsOpen') enabled FROM flow_entities WHERE id=? AND type='opening_stock_control'").bind(openingControlId).first<{enabled:number}>();
  return json({material,warehouses,bins,openingLabelsOpen:control?.enabled===1});
 }
 const templateSync=await syncReceiptTemplates(u);if(templateSync.needsTaskSync)await syncMaterialTasks();
 const all=(await db.prepare("SELECT * FROM flow_entities WHERE type NOT GLOB 'qms_*' AND type NOT IN ('serial_qc','serial_qc_check','form_record','expo_private','expo_follow','expo_areas','company_shipping') ORDER BY created DESC,id").all()).results.map(entity);
 const rows=(await db.prepare("SELECT * FROM records WHERE kind IN ('batch','product','device')").all()).results.map((r:any)=>({...r,data:JSON.parse(r.payload),payload:undefined}));
 const balances=(await db.prepare('SELECT * FROM inventory_balances').all()).results;
 const boms=(await db.prepare('SELECT * FROM bom_versions ORDER BY version DESC').all()).results;
 const builds=all.filter(r=>r.type==='build'),receipts=all.filter(r=>r.type==='receipt'),materials=all.filter(r=>r.type==='material');
 const lowStock=materials.map(m=>({materialId:m.id,...suggestion(m,balances,receipts,builds,boms)}));
 const allowed=u.isAdmin?all.filter(e=>!['product_photo','material_photo','material_file','receipt_evidence'].includes(e.type)):all.filter(e=>e.type==='material'||e.type==='capacity'||e.type==='supply'&&flowRole(u,'procurement')||['receipt','request'].includes(e.type)&&['inventory','qc','production'].some(r=>flowRole(u,r))||['plan','build','repair','finaltest','assignment'].includes(e.type)&&['production','qc'].some(r=>flowRole(u,r)));
 const members=(await db.prepare("SELECT id,name,subject,permissions FROM app_members WHERE status='active'").all()).results.map((m:any)=>({id:m.id,name:m.name,roles:storedAccessPermissions(m.permissions).flowRoles||[]}));
 const openPurchases=flowRole(u,'inventory')?receiptPurchases(all,receipts):[],purchaseOrders=purchaseMaterialId?materialPurchases(openPurchases,purchaseMaterialId):openPurchases;
 const physicalSlots=(await db.prepare('SELECT * FROM flow_slots WHERE quantity>0').all()).results as any[];
 const inventory=await inventoryWorkspaceScope(u,request);
 const warehouses=await warehouseDirectory();
 const scopedOnly=!!inventory||!u.isAdmin&&!u.permissions.flowRoles?.some(r=>['inventory','qc','production','procurement'].includes(r));
 const visibleWarehouses=warehouses.filter(w=>inventory?inventory.ids.has(w.id):!scopedOnly||warehouseMember(u,w,'inventory')||warehouseMember(u,w,'qc'));
 const visibleWarehouseIds=new Set(visibleWarehouses.map(w=>w.id));
 const inRequestWarehouse=(data:any)=>{
  if(inventory?.profileId!=='line-store')return visibleWarehouseIds.has(data.warehouseId);
  if(!['line_review','awaiting_line_receipt','line_discrepancy','issued'].includes(data.state))return false;
  const destination=data.lineWarehouseId||inventory.singleLineWarehouseId;
  return inventory.ids.has(destination);
 };
 const inWarehouse=(receipt:any)=>visibleWarehouseIds.has(receipt.data.warehouseId)||visibleWarehouseIds.has(receipt.data.quarantineWarehouseId);
 const batchReceipts=new Map(receipts.map(r=>[r.id,r]));
 const localSlots=scopedOnly?physicalSlots.filter(s=>visibleWarehouseIds.has(slotWarehouse(s.location,batchReceipts.get(s.batch_id)?.data.warehouseId||''))):physicalSlots;
 const localSlotBatches=new Set(localSlots.map(s=>s.batch_id));
 const visibleReceiptIds=new Set(receipts.filter(r=>inWarehouse(r)||localSlotBatches.has(r.id)).map(r=>r.id));
 const generalQC=u.isAdmin||u.permissions.flowRoles?.includes('qc'),generalInventory=u.isAdmin||u.permissions.flowRoles?.includes('inventory');
 const serialIds=generalQC?builds.map(r=>r.id).filter(id=>/^device:\d{6}$/.test(id)).map(id=>id.slice(7)):[];
 const serialChecks=new Set(serialIds.length?(await db.prepare(`SELECT j.body FROM board_station_jobs j JOIN serial_reservations s ON s.serial=j.body
  JOIN serial_runs r ON r.id=s.run_id JOIN records p ON p.id=s.product_id AND p.kind='product'
  WHERE j.body IN (SELECT value FROM json_each(?)) AND j.protocol='HN-SWD-2' AND length(j.activation_key)=32 AND json_extract(r.payload,'$.serialGeneration')='HN-SWD-2'
  AND upper(trim(json_extract(p.payload,'$.model'))) IN ('SA5','SA05','SA10')`).bind(JSON.stringify(serialIds)).all<{body:string}>()).results.map(r=>r.body):[]);
 const aliases=await materialCodes(db);
 const presented=allowed.map(item=>{
  if(item.type==='material'&&aliases.display(item.data.code)!==item.data.code)return {...item,data:{...item.data,hamnafasCode:aliases.display(item.data.code)}};
  if(item.type==='build'&&serialChecks.has(item.id.slice(7)))return {...item,serialChecks:true};
  if(item.type!=='receipt')return item;const receiving=warehouses.find(w=>w.id===item.data.warehouseId),e={...item,data:{...item.data,canWarehouseAct:receiving?warehouseMember(u,receiving,'inventory'):!!generalInventory}};if(!['pending_qc','awaiting_qc_template'].includes(e.data.state))return e;const w=receiptQCWarehouse(e,warehouses),owners=w?receiptQcOwners(e,w):[e.data.qcOwner].filter(Boolean),owner=owners.length===1?owners[0]:'';return {...e,data:{...e.data,resolvedQcOwner:owner,resolvedQcOwners:owners,qcAssignment:owners.length?'assigned':'unassigned',canAssignQc:!!receiving&&warehouseMember(u,receiving,'inventory'),canInspect:u.isAdmin||u.profileReview?.id==='quality'&&warehouseMember(u,w,'qc')||owners.length>0&&(w?warehouseMember(u,{id:w.id,qcMembers:w.qcMembers.filter((m:any)=>owners.includes(m.id))},'qc'):warehousePerson(u,owner))}};});
 const sharedTruckArrivals=receipts.filter(r=>r.data.truckArrival&&!r.data.truckArrival.sourceReceiptId&&visibleReceiptIds.has(r.id)&&visibleWarehouseIds.has(r.data.warehouseId)).slice(-100).map(r=>({id:r.id,day:r.data.day,warehouseId:r.data.warehouseId,plate:r.data.truckArrival.plate,driverName:r.data.truckArrival.driverName,waybill:r.data.truckArrival.waybill}));
 return json({sharedTruckArrivals:flowRole(u,'inventory')?sharedTruckArrivals:[],receiptTransportMissions:flowRole(u,'inventory')?all.filter(e=>e.type==='transport'&&e.data.kind==='purchase_order'&&e.data.state!=='cancelled').map(e=>({id:e.id,sourceId:e.data.sourceId,code:e.data.code,driverName:e.data.driverName,carrier:e.data.carrier,pickup:e.data.pickup,waybill:e.data.waybill})):[],serviceWarehouseOwners:u.isAdmin?all.filter(e=>e.type==='as_agent').map(e=>({id:e.id,name:e.data.name,domain:e.data.domain,active:e.data.active})):[],warehouses:engineeringCatalogOnly?warehouses.map(w=>({id:w.id,data:{name:w.data.name,active:w.data.active,parentId:w.data.parentId||'',locations:w.data.locations||[],warehouseType:w.data.warehouseType},canReceive:false,canIssue:false,canEditMaterialLocation:w.data.active&&!w.data.deletedAt})):visibleWarehouses.map(w=>({...w,canReceive:canReceiveWarehouse(u,w),canIssue:w.data.active&&warehouseMember(u,w,'inventory')&&warehouseAccess(u,'raw'),canEditMaterialLocation:materialCatalogEngineer(u)&&w.data.active&&!w.data.deletedAt})),openingLabelsOpen:all.find(e=>e.id===openingControlId&&e.type==='opening_stock_control')?.data.labelsOpen===true,canManageWarehouses:u.isAdmin,canReviewPurchases:u.isAdmin&&!u.profileReview&&!u.rolePreview&&!u.actingRole&&!trainingContext.getStore(),canImportAccountingMaterials:u.isAdmin&&!u.profileReview,canRegisterMaterialCodes:u.isAdmin&&!u.rolePreview&&!u.profileReview&&!aliases.active,canDeleteMaterials:u.isAdmin||u.profileReview?.id==='technical',canDefineMaterials:generalInventory,canEditMaterials:canEditMaterialCatalog(u),canEditMaterialQuality:canEditMaterialQualityTemplate(u),canSerialQC:!!generalQC,canFinalQC:generalQC||flowRole(u,'production'),releasedPlans:all.filter(e=>!scopedOnly&&e.type==='sourcing_plan'&&e.data.state==='released'&&e.data.approvedBy).map(e=>({id:e.id,productId:e.data.productId,name:e.data.productName,count:e.data.count,remaining:e.data.count-all.filter(p=>p.type==='plan'&&p.data.sourcingPlanId===e.id).reduce((n,p)=>n+p.data.count,0)})),purchaseOrders:engineeringCatalogOnly?[]:purchaseOrders,warehouseIds:["raw","semi","line","quarantine","nonconforming","finished"].filter(w=>warehouseAccess(u,w)),entities:presented.filter(e=>(!scopedOnly||e.type==='material'||(e.type==='receipt'&&(inventory?inWarehouse(e):visibleReceiptIds.has(e.id))||e.type==='request'&&inRequestWarehouse(e.data)))&&(!['plan','build','repair','finaltest','assignment','capacity'].includes(e.type)||generalQC||flowRole(u,'production'))), rows:engineeringCatalogOnly?[]:rows.filter((r:any)=>(!scopedOnly||r.kind==='product'||visibleReceiptIds.has(r.id))&&(r.kind!=='device'||flowRole(u,'production')||generalQC)),balances:engineeringCatalogOnly?[]:balances.filter((b:any)=>(!scopedOnly||visibleReceiptIds.has(b.item_id))&&(!inventory||b.warehouse==='raw'||b.warehouse==='quarantine'&&inventory.ids.has(batchReceipts.get(b.item_id)?.data.quarantineWarehouseId||batchReceipts.get(b.item_id)?.data.warehouseId))&&(!String(b.item_id).startsWith('device:')||flowRole(u,'production')||generalQC)).map((b:any)=>scopedOnly&&b.warehouse==='raw'?{...b,quantity:localSlots.filter(s=>s.batch_id===b.item_id).reduce((n,s)=>n+s.quantity,0)}:b),slots:engineeringCatalogOnly?[]:localSlots,boms:scopedOnly?[]:boms,members:engineeringCatalogOnly?[]:scopedOnly?members.filter(m=>visibleWarehouses.some(w=>[...w.inventoryMembers,...w.qcMembers].some((x:any)=>x.id===m.id))):members,lowStock:scopedOnly?[]:lowStock,roles:[...flowRoles.filter(r=>flowRole(u,r)),...(u.permissions.supplyRoles?.includes('engineering')?['engineering']:[])]});
 }catch(e){return accessResponse(e)||Response.json({error:'دریافت گردش مواد ممکن نشد.'},{status:503})}}
async function previewPOST(request:Request){try{
 checkOrigin(request);const helper=assistantExecution(request),u=helper?.actor??await requireAccess();const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,180000)));const id=needed(b.id,80);if(!/^[a-f0-9-]{36}$/i.test(id))fail('شناسه عملیات معتبر نیست.');const mode=needed(b.mode,40),db=storage(),now=new Date().toISOString();
 if(helper&&(mode!=='receipt'||b.warehouseId!==helper.warehouseId))fail('عملیات غیرمجاز',403);
 if(mode==='warehouse'){const denied=warehouseSettingsDenied(u);if(denied)return denied;}
 if(mode==='receipt'&&b.receiptVersion===2&&b.confirmed!==true)fail('تأیید ثبت دریافت لازم است.');
 const technicalMaterialEdit=['material','material_location'].includes(mode)&&materialCatalogEngineer(u);
 const role:Record<string,string>={period_opening:'inventory',warehouse:'inventory',remove_test_stock:'inventory',material_location:'inventory',material:'inventory',receipt:'inventory',start_incoming_qc:'qc',edit_receipt:'inventory',request_receipt_edit:'inventory',correct_receipt_material:'qc',confirm_receipt_relabel:'inventory',return_rejected_purchase:'inventory',incoming_qc:'qc',assign_qc:'inventory',shelve:'inventory',request:'production',request_edit:'production',confirm_material_request:'production',agree_line_quantity:'inventory',return_line_discrepancy:'inventory',issue:'inventory',confirm_line_receipt:'production',supply:'inventory',supply_close:'procurement',capacity:'production',plan:'production',assign:'production',prepare:'production',build:'production',reject:'production',repair:'production',print:'production'};
 if(!role[mode]||(!flowRole(u,role[mode])&&!technicalMaterialEdit&&!(['request','request_edit','confirm_material_request','confirm_line_receipt'].includes(mode)&&flowRole(u,'inventory')&&warehouseAccess(u,'line'))))fail('دسترسی این عملیات را ندارید.',403);
 if(mode==='material'&&!u.isAdmin&&!u.permissions.flowRoles?.includes('inventory')&&!technicalMaterialEdit)fail('تعریف کالا به نقش عمومی انبار نیاز دارد.',403);
 if(['receipt','return_rejected_purchase'].includes(mode)&&!warehouseAccess(u,'quarantine')||mode==='shelve'&&(!warehouseAccess(u,'quarantine')||!warehouseAccess(u,'raw'))||mode==='issue'&&!warehouseAccess(u,'raw'))fail('این انبار در مسئولیت شما نیست.',403);
 // The form and the integration may serialize the same opening count in different key order.
 const signature=JSON.stringify(mode==='period_opening'?Object.fromEntries(Object.keys(b).sort().map(key=>[key,b[key]])):b),prior:any=await db.prepare('SELECT payload,actor FROM inventory_operations WHERE id=?').bind(id).first();if(prior){if(prior.payload!==signature||prior.actor!==u.userId)fail('شناسه درخواست تکراری است.',409);
  if(mode==='material'){
   const audit=await db.prepare("SELECT json_extract(after,'$.materialId') AS materialId FROM access_audit WHERE target=? AND actor=? AND action='flow_material'").bind(id,u.userId).first<{materialId:string|null}>();
   return json({saved:true,repeated:true,materialId:audit?.materialId||'material:'+normalizePartCode(b.code)});
  }
  if(mode==='receipt'){
   // The receipt form keeps the original batch code even if its printed label is later corrected.
   const saved=await db.prepare(`SELECT receipt.id AS receiptId,
    json_extract(receipt.data,'$.warehouseId') AS warehouseId,
    note.id AS observationId, review.id AS quantityObservationId
    FROM flow_entities form JOIN json_each(form.data,'$.rows') AS row
    JOIN flow_entities receipt ON receipt.id='batch:'||json_extract(row.value,'$.value') AND receipt.type='receipt'
    LEFT JOIN flow_entities note ON note.id=? AND note.type='receipt_observation'
    LEFT JOIN flow_entities review ON review.id=? AND review.type='receipt_observation'
    WHERE form.id=? AND form.type='form_record' AND json_extract(form.data,'$.target')='flow.receipt'
    AND json_extract(row.value,'$.label')=?`)
    .bind('receipt-observation:'+id,'receipt-observation:'+id+':quantity','form-report:'+id,registeredBatchLabel)
    .first<{receiptId:string;warehouseId:string;observationId:string|null;quantityObservationId:string|null}>();
   if(saved&&(u.isAdmin||warehouseMember(u,(await warehouseDirectory()).find(w=>w.id===saved.warehouseId),'inventory'))){
    return json({saved:true,repeated:true,receiptId:saved.receiptId,reportId:id,...(b.receiptVersion===2?{
     observationId:saved.observationId||'',quantityObservationId:saved.quantityObservationId||'',quantityReview:!!saved.quantityObservationId
    }:{})});
   }
  }
  return json({saved:true,repeated:true});}
 let materialResult:Record<string,unknown>={};const stmts:D1PreparedStatement[]=[],guards:string[]=[],params:any[]=[],checks:D1PreparedStatement[]=await supplyLock(db,id);
 const flush=()=>{if(guards.length){checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+guards.join(' AND ')+' THEN 1 ELSE 0 END WHERE id=?').bind(...params,id));guards.length=0;params.length=0;}};
 const guard=(s:string,...p:any[])=>{if(params.length+p.length>75)flush();guards.push(s);params.push(...p)};
 async function get(eid:string,type:string){const r:any=await db.prepare('SELECT * FROM flow_entities WHERE id=? AND type=?').bind(eid,type).first();if(!r)fail('رکورد گردش کار پیدا نشد.');guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',r.id,r.revision);return entity(r)}
 async function record(eid:string,kind:string){const r:any=await db.prepare('SELECT * FROM records WHERE id=? AND kind=?').bind(eid,kind).first();if(!r)fail('کالا یا دستگاه پیدا نشد.');guard('EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)',r.id,r.payload);const data=JSON.parse(r.payload);if(kind==='product')reportProduct=eid;if(kind==='device')reportProduct=data.product||'';return {...r,data}}
 const put=(eid:string,type:string,data:any,old?:any)=>{if(old)stmts.push(db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(data),now,eid,old.revision));else stmts.push(db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(eid,type,JSON.stringify(data),now,now));};
 let reportProduct='',reportCriteria:any[]=[],reportBody={...b},reportExtra:{label:string;value:string}[]=[];
 const touchedStock:string[]=[];
 const countMovements:CountMovement[]=[];
 const entry=(item:string,warehouse:string,delta:number)=>{countMovements.push({itemId:item,stage:warehouse,delta});touchedStock.push(item);const bid=item+'@'+warehouse;stmts.push(db.prepare('INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,?,0) ON CONFLICT(id) DO NOTHING').bind(bid,item,warehouse),db.prepare('UPDATE inventory_balances SET quantity=quantity+? WHERE id=?').bind(delta,bid),db.prepare('INSERT INTO inventory_entries(id,operation_id,item_id,warehouse,delta) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),id,item,warehouse,delta));};
 const event=(device:string,stage:string,data:any)=>stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'event',?,?)").bind(crypto.randomUUID(),JSON.stringify({device,stage,date:tehranDay(),operator:u.name,...data}),now));
 async function assignee(mid:string,role:string,warehouseId=''){if(!mid)return '';const m:any=await db.prepare("SELECT permissions FROM app_members WHERE id=? AND status='active'").bind(mid).first();const directory=m&&warehouseId?(await warehouseDirectory(undefined,[{...m,id:mid}])).find(w=>w.id===warehouseId):null;if(!m||!((storedAccessPermissions(m.permissions).flowRoles||[]).includes(role)||storedAccessPermissions(m.permissions).warehouseResponsibilities?.some(r=>r.role===role&&r.warehouseId===warehouseId)||directory?.[role+'Members']?.some((member:any)=>member.id===mid)))fail('مسئول انتخاب‌شده دسترسی این مرحله را ندارد.');guard("EXISTS(SELECT 1 FROM app_members WHERE id=? AND status='active' AND permissions=?)",mid,m.permissions);return mid;}
 function assigned(e:any,key:string){if(u.isAdmin)return;const owner=e.data[key];if(owner&&u.userId!=='local:'+owner&&u.userId!==owner)guard('EXISTS(SELECT 1 FROM app_members WHERE id=? AND subject=?)',owner,u.userId);}
 async function warehouseAssignment(r:any,key:string){if(!r.data.warehouseId){if(!u.isAdmin&&!u.permissions.flowRoles?.includes(key==='qcOwner'?'qc':'inventory'))fail('این محموله در محدوده مسئولیت انبار شما نیست.',403);if(key==='qcOwner'&&!r.data.qcOwner&&!u.isAdmin)fail('برای این محموله ابتدا مسئول کنترل کیفیت تعیین شود.',403);assigned(r,key);return r.data[key]||'';}const assignedWarehouse=key==='qcOwner'?r.data.quarantineWarehouseId||r.data.warehouseId:r.data.warehouseId;await get(assignedWarehouse,'material_warehouse');const w=(await warehouseDirectory()).find(w=>w.id===assignedWarehouse);if(!w)fail('انبار پیدا نشد.');const role=key==='qcOwner'?'qc':'inventory';if(role==='qc'){const owners=receiptQcOwners(r,w);if(!owners.length&&!u.isAdmin&&!u.profileReview)fail('برای این محموله ابتدا مسئول کنترل کیفیت تعیین شود.');if(!warehouseMember(u,{id:w.id,qcMembers:w.qcMembers.filter((m:any)=>owners.includes(m.id))},'qc'))fail('کنترل این محموله به فرد دیگری ارجاع شده است.',403);const owner=w.qcMembers.find((m:any)=>owners.includes(m.id)&&[m.id,'local:'+m.id,m.subject].includes(u.userId))?.id||'';if(owner)await assignee(owner,'qc',w.id);return owner;}if(!warehouseMember(u,w,'inventory'))fail('این مرحله در مسئولیت شما برای این انبار نیست.',403);const member=w.inventoryMembers.find((m:any)=>[m.id,'local:'+m.id,m.subject].includes(u.userId));if(member)await assignee(member.id,'inventory',w.id);return member?.id||'';}
 if(mode==='remove_test_stock'){
  if(!u.isAdmin||u.profileReview||u.rolePreview)fail('خارج کردن موجودی آزمایشی فقط برای مدیر سامانه مجاز است.',403);
  const receipt=await get(needed(b.batchId),'receipt');
  const batch=await record(receipt.data.batchId,'batch');
  const blocked='این بچ به خرید، مصرف، انتقال یا سابقهٔ عملیاتی متصل است و از این مسیر قابل پاک‌سازی نیست.';
  if(receipt.data.purchaseOrderId||receipt.data.purchaseHold||receipt.data.correction||receipt.data.relabel||receipt.data.supplierReturns?.length)fail(blocked,409);
  if(!['pending_qc','awaiting_qc_template','awaiting_warehouse','stored','rejected'].includes(receipt.data.state))fail('این بچ برای پاک‌سازی موجودی آزمایشی آماده نیست.',409);
  await assertWarehouseNotCounting(db,receipt.data.warehouseId||'');
  const untouched=`NOT EXISTS(SELECT 1 FROM inventory_entries e JOIN inventory_operations o ON o.id=e.operation_id
    WHERE e.item_id=? AND o.kind NOT IN ('opening','flow_receipt','flow_incoming_qc','flow_shelve'))
   AND NOT EXISTS(SELECT 1 FROM production_materials WHERE batch_id=?)
   AND NOT EXISTS(SELECT 1 FROM flow_entities f, json_tree(f.data) field
     WHERE f.id<>? AND f.type IN ('accounting_valuation','build','repair','request') AND field.type='text' AND field.value=?)
   AND NOT EXISTS(SELECT 1 FROM records r WHERE json_extract(r.payload,'$.batch')=? OR json_extract(r.payload,'$.replacement')=?)`;
  const references=[batch.id,batch.id,receipt.id,batch.id,batch.id,batch.id];
  if(!await db.prepare('SELECT 1 AS ok WHERE '+untouched).bind(...references).first())fail(blocked,409);
  guard(untouched,...references);
  const balanceQuery='SELECT warehouse,quantity FROM inventory_balances WHERE item_id=? AND quantity<>0 ORDER BY warehouse';
  const balances=(await db.prepare(balanceQuery).bind(batch.id).all<{warehouse:string;quantity:number}>()).results;
  if(!balances.length)fail('این بچ موجودی قابل پاک‌سازی ندارد.',409);
  if(balances.some(row=>row.quantity<=0||!['raw','quarantine','rejected','scrap'].includes(row.warehouse)))fail(blocked,409);
  const revision=receipt.revision;
  const code=batch.data.code;
  if(b.previewOnly===true)return json({batchId:batch.id,code,name:batch.data.part,unit:batch.data.unit,quantity:balances.reduce((sum,row)=>sum+row.quantity,0),revision,balances});
  if(b.confirmed!==true||b.revision!==revision||b.code!==code||JSON.stringify(b.balances)!==JSON.stringify(balances))fail('برای پاک‌سازی، دوباره جزئیات و کد همین بچ را تأیید کنید.',409);
  const reason=needed(b.reason,500);
  guard('((SELECT count(*) FROM inventory_balances WHERE item_id=? AND quantity<>0)=?)',batch.id,balances.length);
  for(const row of balances){
   guard('EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse=? AND quantity=?)',batch.id,row.warehouse,row.quantity);
   entry(batch.id,row.warehouse,-row.quantity);
  }
  stmts.push(db.prepare('DELETE FROM flow_slots WHERE batch_id=?').bind(batch.id));
  put(receipt.id,'receipt',{...receipt.data,state:'test_stock_removed',testStockRemoval:{at:now,actor:u.userId,reason,balances}},receipt);
 }else if(mode==='period_opening'){
  if(u.profileReview||u.rolePreview||b.confirmed!==true)fail('ثبت فقط با تأیید در حساب اصلی امکان دارد.',403);
  const wid=needed(b.warehouseId),w=await get(wid,'material_warehouse');
  const scope=await inventoryWorkspaceScope(u,request);
  if(!w.data.active||w.data.deletedAt||(!w.data.periodOpening&&!['complete','link_qc'].includes(b.lineAction))||scope&&!scope.ids.has(wid)||
    !u.isAdmin&&!u.permissions.warehouseResponsibilities?.some(r=>r.role==='inventory'&&r.warehouseId===wid))
   fail('ثبت ابتدای دوره برای این انبار در دسترس نیست.',403);
  if(w.revision!==b.warehouseRevision)fail('تنظیمات انبار تغییر کرده است. صفحه را تازه کنید.',409);
  await assertWarehouseNotCounting(db,wid);
  guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='inventory_count' AND json_extract(data,'$.kind')='annual' AND json_extract(data,'$.warehouseId')=? AND json_extract(data,'$.state') IN ('counting','review','awaiting_reopen'))",wid);
  if(b.centralOpening===true){
   if(trainingContext.getStore())fail('فقط در حساب اصلی انبار مرکزی مجاز است.',403);
   await postCentralOpening({db,w,u,b,id,now,guard,put,entry,stmts});
  }else if(b.lineAction!==undefined){
   if(trainingContext.getStore())fail('فقط در حساب اصلی خط مجاز است.',403);
   await handleLineOpening({db,w,u,b,id,now,guard,put,entry,get,stmts,event});
  }else{
  if(w.data.warehouseType==='production_line')guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE id=?)",'line-opening:'+wid);
  if(!['material','product'].includes(b.kind))fail('نوع قلم را مشخص کنید.');
  const product=b.kind==='product',itemId=needed(b.itemId);
  const item=product?await record(itemId,'product'):await get(itemId,'material');
  const d=item.data;
  if(d.deletedAt||d.active===false||!acceptsStock(w.data,product?'finished':materialCategory(d)))fail('نگهداری این قلم در انبار مجاز نیست.');
  // A stale counting form must never turn into a saleable receipt.
  if(b.finishedOpening===true){
   if(!product||!admitsFinishedOpening(u,w))fail('ثبت محصول نهایی فقط در انبار مرکزی مجاز است.',403);
   if(d.status!=='فعال')fail('محصول فعال را انتخاب کنید.');
   const serials=await checkFinishedOpening(db,b,guard);
   const origin='finished_opening',qualitySource='company_archive';
   for(const serial of serials){
    const stockId='device:'+serial;
    const source={origin,warehouseId:wid,openingOperationId:id,qualitySource};
    // Keep the original label. This is a receipt, not a serial run, production plan or QC verdict.
    stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)")
     .bind(stockId,JSON.stringify({...source,product:itemId,productName:d.name,productCode:d.code,model:d.model||'',code:serial}),now));
    put(stockId,'build',{...source,deviceId:stockId,productId:itemId,state:'finished',receivedAt:now,receivedBy:u.userId});
    entry(stockId,'finished',1000);
    put('period-opening:'+JSON.stringify(['serial',serial]),'period_opening',{...source,stockId,itemId,kind:'product',code:d.code,name:d.name,unit:'دستگاه',quantity:1000,serial,state:'posted',actor:u.userId,operationId:id,at:now});
   }
   reportBody={...b,serials,origin,qualitySource,count:serials.length};
  }else{
  if(b.serials!==undefined)fail('ثبت ورودی محصول نهایی نیازمند تأیید جداگانه است.');
  const serial=product?needed(b.serial,100).trim().toUpperCase():'';
  const quantity=product?1000:Math.round(Number(b.quantity)*1000);
  if(product&&!/^[A-Z0-9._/-]+$/.test(serial)||!product&&!/^\d{1,10}(?:\.\d{1,3})?$/.test(String(b.quantity))||!Number.isSafeInteger(quantity)||quantity<=0||!product&&d.unit==='عدد'&&quantity%1000)
   fail('تعداد یا سریال معتبر نیست.');
  const key='period-opening:'+JSON.stringify(product?['serial',serial]:['material',wid,itemId]);
  if(await db.prepare('SELECT 1 FROM flow_entities WHERE id=?').bind(key).first())fail('این شمارش قبلاً ثبت شده است.',409);
  if(product){
   if(await db.prepare("SELECT 1 FROM serial_reservations WHERE serial=?").bind(serial).first())fail('این سریال پیش‌تر رزرو شده است.',409);
   const unused="NOT EXISTS(SELECT 1 FROM records WHERE kind='device' AND upper(trim(json_extract(payload,'$.code')))=?)";
   if(!await db.prepare('SELECT 1 WHERE '+unused).bind(serial).first())fail('این سریال قبلاً در سامانه ثبت شده است.',409);
   guard(unused,serial);
  }
  const line=w.data.warehouseType==='production_line';
  let stockId='';
  if(line){
   const day=tehranDay(),origin='period_opening';
   if(product){
    stockId='device:'+serial;
    guard("NOT EXISTS(SELECT 1 FROM serial_reservations WHERE serial=?)",serial);
    stmts.push(
     db.prepare('INSERT INTO serial_runs(id,product_id,actor,day,payload,created) VALUES(?,?,?,?,?,?)').bind(id,itemId,u.userId,day,JSON.stringify({origin,serials:[serial],name:d.name,code:d.code,model:d.model||'',count:1,operator:u.name,jalaliDate:receiptDay(day).display}),now),
     db.prepare('INSERT INTO serial_reservations(serial,run_id,product_id) VALUES(?,?,?)').bind(serial,id,itemId),
     db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)").bind(stockId,JSON.stringify({product:itemId,productName:d.name,productCode:d.code,code:serial,model:d.model,date:day,origin,warehouseId:wid}),now));
    put(stockId,'build',{deviceId:stockId,origin,warehouseId:wid,state:'assembled',workflowVersion:3,materials:[],lineReceived:true,materialsConsumed:true,openingOperationId:id});
    entry(stockId,'line_finished',1000);
   }else{
    // Existing consumption uses a shared line stage, so never pool different lines.
    const single="NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='material_warehouse' AND id<>? AND json_extract(data,'$.warehouseType')='production_line' AND json_extract(data,'$.active')=1 AND coalesce(json_extract(data,'$.deletedAt'),'')='')";
    if(!await db.prepare("SELECT 1 WHERE "+single).bind(wid).first())fail('برای چند انبار خط فعال، ابتدا مسیر مصرف هر خط باید جدا شود.',409);
    guard(single,wid);
    const emptyLine="NOT EXISTS(SELECT 1 FROM inventory_balances b JOIN inventory_batches i ON i.batch_id=b.item_id WHERE b.warehouse='line' AND b.quantity>0 AND i.part_code=?)";
    if(!await db.prepare("SELECT 1 WHERE "+emptyLine).bind(d.code).first())fail('این کالا در خط موجودی دارد. برای جلوگیری از دوباره‌شماری، مانده را بررسی کنید.',409);
    guard(emptyLine,d.code);
    const code=suggestBatchNumber(d.code,day,await reservedBatchCodes()).code;
    stockId='batch:'+code;
    const batch={partCode:d.code,part:d.name,unit:d.unit,code,date:day,quantity:String(quantity/1000),warehouseId:wid,origin,status:'موجودی ابتدای دوره',batchScheme:'part-jalali-v1'};
    stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)").bind(stockId,JSON.stringify(batch),now),
     db.prepare('INSERT INTO inventory_batches(batch_id,part_code,unit,created) VALUES(?,?,?,?)').bind(stockId,d.code,d.unit,now));
    entry(stockId,'line',quantity);
   }
  }
  if(!line&&!product&&w.data.directReceiptEnabled&&w.data.warehouseType==='storage'){
   const placement=await receiptWarehouse(u,wid);
   guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)",placement.quarantineWarehouseId,placement.quarantineWarehouseRevision);
   const day=tehranDay(),code=suggestBatchNumber(d.code,day,await reservedBatchCodes()).code;
   stockId='batch:'+code;
   const batch={partCode:d.code,part:d.name,unit:d.unit,code,date:day,quantity:String(quantity/1000),warehouseId:wid,origin:'period_opening',status:'قرنطینه',batchScheme:'part-jalali-v1'};
   stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)").bind(stockId,JSON.stringify(batch),now),
    db.prepare('INSERT INTO inventory_batches(batch_id,part_code,unit,created) VALUES(?,?,?,?)').bind(stockId,d.code,d.unit,now));
   put(stockId,'receipt',{...placement,batchId:stockId,materialId:itemId,materialRevision:item.revision,fields:d.fields||[],specs:d.specs||'',quantity,accepted:0,rejected:0,
    state:d.fields?.length?'pending_qc':'awaiting_qc_template',purchaseOrderId:'',day,origin:'period_opening',openingOperationId:id,actor:u.userId});
   entry(stockId,'quarantine',quantity);
   materialResult={queuedForQuality:true};
  }
  put(key,'period_opening',{stockId,warehouseId:wid,itemId,kind:b.kind,code:d.code,name:d.name,unit:product?'دستگاه':d.unit,quantity,serial,state:line?'posted':stockId?'quarantine':'counted',actor:u.userId,operationId:id,at:now});
  }
  }
 }else if(mode==='warehouse'){
 if(!u.isAdmin||b.confirmed!==true)fail('تعریف انبار به تأیید مدیر سامانه نیاز دارد.',403);
 const eid=b.warehouseId?needed(b.warehouseId):'warehouse:'+id,old=b.warehouseId?await get(eid,'material_warehouse'):undefined;if(old?.data.deletedAt)fail('این انبار حذف شده و قابل ویرایش یا فعال‌سازی مجدد نیست.',409);if(b.revision!==(old?.revision||0))fail('تعریف انبار تغییر کرده است.',409);
 const name=needed(b.name);
 if(normalizedWarehouseName(name).replace(/[\s‌ـ_-]/g,'').includes('پایکار'))fail('برای انبار تولید از عنوان «خط تولید» و نام محل استفاده کنید.');
 guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='material_warehouse' AND json_extract(data,'$.name')=? AND COALESCE(json_extract(data,'$.deletedAt'),'')='' AND id<>?)",name,eid);if(typeof b.active!=='boolean')fail('وضعیت انبار مشخص شود.');
 if(!Array.isArray(b.locations)||b.locations.length>500||b.locations.some((l:any)=>typeof l!=='string'||l.length>60||!/^[^\s|]+-[^\s|]+-[^\s|]+-[^\s|]+$/.test(l))||new Set(b.locations).size!==b.locations.length)fail('محل‌های انبار به صورت راهرو-قفسه-طبقه-خانه و بدون تکرار باشند.');
 if(old){const used=(await db.prepare(`SELECT location FROM flow_slots WHERE quantity>0 AND location LIKE ? AND NOT ${floorAddressSql('location')}`).bind(eid+'|%').all()).results as any[];guard(`NOT EXISTS(SELECT 1 FROM flow_slots WHERE quantity>0 AND location LIKE ? AND NOT ${floorAddressSql('location')} AND location NOT IN (SELECT ? || value FROM json_each(?)))`,eid+'|%',eid+'|',JSON.stringify(b.locations));if(used.some(l=>!b.locations.includes(displayLocation(l.location))))fail('محل دارای موجودی را حذف نکنید.');}
 const ws=await materialWarehouses(),parentId=b.parentId===undefined?old?.data.parentId||'':text(b.parentId,200);
 if(parentId){if(warehouseDescendants(ws,eid).has(parentId))fail('انبار نمی‌تواند زیرمجموعه خودش یا زیرانبارهایش باشد.');let ancestor=parentId;const seen=new Set<string>();while(ancestor){if(seen.has(ancestor))fail('ساختار انبارها چرخه دارد.');seen.add(ancestor);const p=await get(ancestor,'material_warehouse');if(!p.data.active)fail('انبار مادر باید فعال باشد.');ancestor=p.data.parentId||'';}}
 const serviceDomain=b.serviceDomain===undefined?old?.data.serviceDomain||'':text(b.serviceDomain,20),serviceOwner=b.serviceOwner===undefined?old?.data.serviceOwner||'':text(b.serviceOwner,200);
 if(!['','home','hospital'].includes(serviceDomain)||!!serviceDomain!==!!serviceOwner)fail('حوزه و مرکز خدمات را با هم انتخاب کنید.');
 if(serviceDomain){if(serviceOwner!=='office'){const agent=await get(serviceOwner,'as_agent');if(agent.data.domain!==serviceDomain||!agent.data.active)fail('نمایندگی فعال همان حوزه خدمات را انتخاب کنید.');}
 const mapped=ws.find(w=>!w.data.deletedAt&&w.id!==eid&&w.data.serviceDomain===serviceDomain&&w.data.serviceOwner===serviceOwner);if(mapped)fail('این مرکز خدمات قبلاً به انبار دیگری متصل است.');
 guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='material_warehouse' AND id<>? AND COALESCE(json_extract(data,'$.deletedAt'),'')='' AND json_extract(data,'$.serviceDomain')=? AND json_extract(data,'$.serviceOwner')=?)",eid,serviceDomain,serviceOwner);
 }
 const warehouseType=b.warehouseType===undefined?old?.data.warehouseType||'other':text(b.warehouseType,30),directReceiptEnabled=b.directReceiptEnabled===undefined?old?.data.directReceiptEnabled===true:b.directReceiptEnabled;
 if(!Object.hasOwn(warehouseTypes,warehouseType)||typeof directReceiptEnabled!=='boolean')fail('نوع انبار و اجازه دریافت مستقیم را مشخص کنید.');
 if(directReceiptEnabled&&warehouseType!=='storage')fail('ورود مستقیم مواد اولیه فقط برای انبار نگهداری مجاز است؛ خط تولید اجازه ورود مستقیم ندارد.');
 if(old?.data.quarantineFor){
  if(warehouseType!=='quarantine'||parentId!==old.data.quarantineFor)fail('نوع و انبار مادر قرنطینه ورودی ثابت است.');
  const parent=await get(parentId,'material_warehouse');if(!b.active&&parent.data.directReceiptEnabled&&parent.data.quarantineWarehouseId===eid)fail('ابتدا اجازه دریافت مستقیم انبار مادر را غیرفعال کنید.');
 }
 let quarantineWarehouseId=old?.data.quarantineWarehouseId||'';
 if(directReceiptEnabled){
  quarantineWarehouseId=b.quarantineWarehouseId===undefined?quarantineWarehouseId:text(b.quarantineWarehouseId,200);
  if(quarantineWarehouseId){
   const q=await get(quarantineWarehouseId,'material_warehouse');
   if(q.id===eid||!q.data.active||q.data.parentId!==eid||q.data.warehouseType!=='quarantine'||q.data.quarantineFor&&q.data.quarantineFor!==eid)fail('قرنطینه باید زیرمجموعه فعال همین انبار با نوع «قرنطینه ورودی» باشد.');
   if(q.data.quarantineFor!==eid||q.data.internalQuarantine!==true)put(q.id,'material_warehouse',{...q.data,quarantineFor:eid,internalQuarantine:true,directReceiptEnabled:false},q);
  }else{
   quarantineWarehouseId='warehouse-quarantine:'+id;const qname=('قرنطینه — '+name).slice(0,200);
   guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='material_warehouse' AND COALESCE(json_extract(data,'$.deletedAt'),'')='' AND json_extract(data,'$.name')=?)",qname);
   put(quarantineWarehouseId,'material_warehouse',{name:qname,parentId:eid,warehouseType:'quarantine',directReceiptEnabled:false,quarantineFor:eid,internalQuarantine:true,locations:[],active:true,assignmentVersion:2});
  }
 }
 const stockCategories=b.stockCategories===undefined?old?.data.stockCategories:b.stockCategories;
 if(stockCategories!==undefined&&!validStockCategories(stockCategories))fail('حداقل یک دسته معتبر از اقلام قابل نگهداری انتخاب کنید.');
 if(directReceiptEnabled&&stockCategories?.every((c:string)=>c==='finished'))fail('برای انبار مخصوص محصول نهایی، دریافت مستقیم مواد اولیه را غیرفعال کنید.');
 if(stockCategories&&!acceptsStock({stockCategories},'finished')&&await db.prepare("SELECT id FROM flow_entities WHERE type='material_warehouse' AND json_extract(data,'$.officeSourceId')=? AND COALESCE(json_extract(data,'$.deletedAt'),'')=''").bind(eid).first())fail('انبار تأمین‌کننده دفتر باید محصول نهایی را بپذیرد.');
 const officeSourceId=text(b.officeSourceId??old?.data.officeSourceId??'',200);
 const directOffice=!!officeSourceId||(b.directOffice??old?.data.directOffice)===true;
 const postalSales=(b.postalSales??old?.data.postalSales)===true;
 if(postalSales&&(directOffice||!b.active||warehouseType!=='storage'||serviceDomain||old?.data.internalQuarantine||!acceptsStock({stockCategories},'finished')))
  fail('ارسال پستی از انبار نگهداری فعال با مجوز محصول نهایی و بدون اتصال به مرکز خدمات امکان دارد.');
 if(old?.data.postalSales&&!postalSales){
  const openPostal="SELECT 1 FROM flow_entities WHERE type='sales_order' AND json_extract(data,'$.officeId')=? AND json_extract(data,'$.state')<>'cancelled'";
  if(await db.prepare(openPostal).bind(eid).first())fail('برای حفظ دسترسی به سفارش‌های ثبت‌شده، ارسال پستی این انبار را فعال نگه دارید.');
  guard('NOT EXISTS('+openPostal+')',eid);
 }
 if(directOffice){
  if(!acceptsStock({stockCategories},'finished')||parentId||serviceDomain||warehouseType!=='storage'||directReceiptEnabled)
   fail('انبار فروش مستقیم باید مستقل، از نوع نگهداری و مجاز به نگهداری محصول نهایی باشد و دریافت مستقیم مواد نداشته باشد.');
  if(officeSourceId){
   const source=await get(officeSourceId,'material_warehouse');
   if(source.id===eid||!source.data.active||source.data.deletedAt||source.data.directOffice||source.data.officeSourceId||source.data.internalQuarantine||source.data.serviceDomain||!acceptsStock(source.data,'finished'))
    fail('انبار تأمین‌کننده فعال و جداگانه با امکان نگهداری محصول نهایی انتخاب کنید.');
   guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)",source.id,source.revision);
  }
 }
 if((old?.data.directOffice||old?.data.officeSourceId)&&(!directOffice||!b.active||old.data.officeSourceId&&old.data.officeSourceId!==officeSourceId))fail('برای حفظ تعهدات باز، تغییر اتصال انبار فروش مجاز نیست.');
 if(!b.active||directOffice)guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='material_warehouse' AND json_extract(data,'$.officeSourceId')=?)",eid);
 if(b.periodOpening!==undefined&&typeof b.periodOpening!=='boolean')fail('وضعیت ثبت ابتدای دوره معتبر نیست.');
 const warehouseData={...(old?.data||{}),...(b.periodOpening!==undefined?{periodOpening:b.periodOpening}:{}),...(postalSales||old?.data.postalSales?{postalSales}:{}),...(directOffice?{directOffice,officeSourceId}:{}),name,parentId,serviceDomain,serviceOwner,warehouseType,...(stockCategories?{stockCategories}:{}),directReceiptEnabled,quarantineWarehouseId,locations:b.locations,active:b.active,assignmentVersion:2};
 if(old&&(old.data.warehouseType==='production_line')!==(warehouseType==='production_line')){
  const mismatched=`SELECT 1 FROM flow_entities a,json_each(a.data,'$.bindings') b,json_each(b.value,'$.warehouseIds') w
   WHERE a.type='member_role_assignment' AND w.value=? AND json_extract(b.value,'$.profileId')=?`;
  const previous=warehouseType==='production_line'?'central-store':'line-store';
  if(!b.keeperChoice?.confirmTransition&&await db.prepare(mismatched).bind(eid,previous).first())
   fail('برای تغییر نوع انبار، تغییر ابزار مسئول فعلی را هم تأیید کنید.',409);
  // Executed after the role update in the same transaction. Reject any remaining old assignment.
  flush();
  guard('NOT EXISTS('+mismatched+')',eid,previous);
 }
 if(b.keeperChoice){
  const {warehouseKeeperStatements}=await import('@/lib/member-role-assignments');
  checks.push(...await warehouseKeeperStatements(u,{id:eid,type:'material_warehouse',revision:(old?.revision||0)+1,data:warehouseData},b.keeperChoice));
 }
 put(eid,'material_warehouse',warehouseData,old);
 }else if(mode==='material_location'){
 const m=await get(needed(b.materialId),'material');if(b.revision!==m.revision)fail('شناسنامه تغییر کرده است.',409);const w=await get(needed(b.warehouseId),'material_warehouse'),directory=(await warehouseDirectory()).find(w=>w.id===b.warehouseId);if(!w.data.active||(!warehouseMember(u,directory,'inventory')&&!materialCatalogEngineer(u)))fail('تعریف محل این انبار در مسئولیت شما نیست.',403);const location=needed(b.location,100);if(!acceptsStock(w.data,materialCategory(m.data)))fail('انبار انتخابی این دسته کالا را نمی‌پذیرد.');if(!validWarehouseLocation(location,w.data.locations||[]))fail('محل معتبر قفسه یا کف سالن را انتخاب کنید.');const guide=b.locationNote===undefined?(m.data.defaultLocations?.[w.id]===location?m.data.defaultLocationNotes?.[w.id]||'':''):placementNote(b.locationNote);
 put(m.id,'material',{...m.data,defaultLocationNotes:{...m.data.defaultLocationNotes,[w.id]:guide},defaultLocations:{...m.data.defaultLocations,[w.id]:location},locationHistory:[...(m.data.locationHistory||[]),{warehouseId:w.id,location,note:guide,actor:u.userId,name:u.name,at:now}]},m);materialResult={materialId:m.id,revision:m.revision+1};
 }else if(mode==='material'){
 const automatic=!b.code&&b.revision===0;
 if(automatic&&technicalMaterialEdit&&!u.isAdmin&&!u.permissions.flowRoles?.includes('inventory'))fail('تعریف کالای جدید با انبار است.',403);
 const aliases=await materialCodes(db);
 const code=automatic?await nextMaterialCode(id,async value=>aliases.reserved(value)||!!await db.prepare('SELECT id FROM flow_entities WHERE id=?').bind('material:'+value).first()):aliases.resolve(normalizePartCode(needed(b.code,12))),eid='material:'+code;
 if(automatic)guard('NOT EXISTS(SELECT 1 FROM flow_entities WHERE id=?)',eid);const oldRaw:any=await db.prepare('SELECT * FROM flow_entities WHERE id=?').bind(eid).first();let old:any;if(oldRaw){old=await get(eid,'material');if(b.revision!==old.revision)fail('شناسنامه تغییر کرده است.',409);}
 if(technicalMaterialEdit&&!u.isAdmin&&!u.permissions.flowRoles?.includes('inventory')&&!old)fail('مسئول فنی شناسنامهٔ کالای موجود را ویرایش می‌کند؛ تعریف کالای جدید با انبار است.',403);
 const unit=normalizeMaterialUnit(needed(b.unit,20));if(!unit)fail('واحد معتبر نیست.');if(old&&old.data.unit!==unit)fail('واحد کالای تعریف‌شده ثابت است.');
 if(old&&text(b.specs||'')!==(old.data.specs||'')&&(!u.isAdmin&&!materialCatalogEngineer(u)||Object.values(old.data.technicalControls||{}).some((v:any)=>v.held)))fail('تغییر طراحی موجود از کنترل فنی تحقیق‌وتوسعه یا تضمین کیفیت انجام شود.',403);
 if(!old&&b.revision>0)fail('شناسنامه کالا پیدا نشد؛ فهرست را تازه‌سازی کنید.',409);
 const previous={...(old?.data||{})};
 if(Object.hasOwn(b,'serviceConsumable')){
  if(typeof b.serviceConsumable!=='boolean')fail('وضعیت مصرفی خدمات معتبر نیست.');
  if(previous.serviceConsumable!==b.serviceConsumable&&!u.isAdmin&&!u.permissions.flowRoles?.includes('inventory'))fail('تنظیم قطعهٔ مصرفی خدمات با انبار یا مدیر سامانه است.',403);
  previous.serviceConsumable=b.serviceConsumable;
 }
 if(Object.hasOwn(b,'serviceWithoutLabor')){
  if(typeof b.serviceWithoutLabor!=='boolean')fail('وضعیت اجرت خدمات معتبر نیست.');
  if(previous.serviceWithoutLabor!==b.serviceWithoutLabor&&!u.isAdmin&&!u.permissions.flowRoles?.includes('inventory'))fail('تنظیم اجرت قطعه با انبار یا مدیر سامانه است.',403);
  previous.serviceWithoutLabor=b.serviceWithoutLabor;
 }
 if(Object.hasOwn(b,'accountingCode')){
  const value=materialAccountingCode(b.accountingCode);
  if(value!==String(previous.accountingCode||'')){
   if(value){
    if(!validMaterialAccount(value))fail(invalidMaterialAccountMessage,400);
    const key=materialAccountingKey(value),where="type='material' AND "+materialAccountingSql+"=? AND id<>?";
    if(await db.prepare('SELECT id FROM flow_entities WHERE '+where+' LIMIT 1').bind(key,eid).first())fail('این کد حسابداری قبلاً به کالای دیگری وصل شده است.',409);
    guard('NOT EXISTS(SELECT 1 FROM flow_entities WHERE '+where+')',key,eid);
   }
   previous.accountingCode=value;
  }
 }
 for(const key of ['qcOwner','warehouseOwner','procurementOwner','targetStock','reorderPoint','defaultLocation'])delete previous[key];
 const kind=b.kind===undefined?(old?.data.kind||'raw'):text(b.kind,30);if(!['raw','semi_finished'].includes(kind))fail('نوع کالا معتبر نیست.');
 const stockCategory=kind==='semi_finished'?'semi_finished':b.stockCategory??(old?.data.kind==='semi_finished'?'raw':old?.data.stockCategory||'raw');
 if(kind==='raw'&&!materialCategories.includes(stockCategory))fail('دسته نگهداری کالا معتبر نیست.');
 if(old&&old.data.kind&&old.data.kind!==kind){const linked=(await db.prepare("SELECT id FROM flow_entities WHERE type='routine_route' AND json_extract(data,'$.materialId')=? LIMIT 1").bind(eid).first())||await db.prepare("SELECT id FROM flow_entities WHERE type='semi_bom' AND json_extract(data,'$.materialId')=? LIMIT 1").bind(eid).first();if(linked)fail('نوع کالایی که مسیر ساخت یا BOM دارد قابل تغییر نیست.');}
 const sourcingRoutes=Object.prototype.hasOwnProperty.call(b,'sourcingRoutes')?b.sourcingRoutes:old?.data.sourcingRoutes;if(sourcingRoutes!==undefined&&(!Array.isArray(sourcingRoutes)||!sourcingRoutes.length||sourcingRoutes.length>2||new Set(sourcingRoutes).size!==sourcingRoutes.length||sourcingRoutes.some((r:string)=>!['domestic','foreign'].includes(r))))fail('حداقل یک مسیر مجاز تأمین انتخاب کنید.');
 const previousFields=old?.data.fields||[];
 const editsQuality=Object.hasOwn(b,'fields')&&canEditMaterialQualityTemplate(u);
 if(Object.hasOwn(b,'fields')&&!editsQuality&&JSON.stringify(b.fields)!==JSON.stringify(previousFields))fail('تعریف و تغییر معیارهای کنترل کیفیت در اختیار واحد فنی است.',403);
 const fields=editsQuality?(Array.isArray(b.fields)&&!b.fields.length?[]:materialQualityFields(b.fields)):previousFields;
 const nextName=needed(b.name);
 const renamed=!old||materialNameKey(old.data.name)!==materialNameKey(nextName);
 const relinked=previous.accountingCode&&previous.accountingCode!==old?.data.accountingCode;
 if(renamed||relinked){
  const conflicts:string[]=[];
  const version=await inspectNewMaterials(db,[{code,name:nextName,accountingCode:relinked?previous.accountingCode:''}],conflicts,old?code:'');
  if(conflicts.length)fail(conflicts.join(' '),409);
  if(version)guard(version.sql,...version.args);
 }
 put(eid,'material',{...previous,code,name:nextName,unit,kind,stockCategory,specs:text(b.specs||''),...(sourcingRoutes?{sourcingRoutes}:{}),designVersion:(old?.data.designVersion||0)+(old&&text(b.specs||'')!==(old.data.specs||'')?1:0),fields},old);materialResult={materialId:eid,code:aliases.display(code),revision:(old?.revision||0)+1};
 if(editsQuality&&fields.length){for(const pending of (await db.prepare("SELECT * FROM flow_entities WHERE type='receipt' AND json_extract(data,'$.materialId')=? AND json_extract(data,'$.state')='awaiting_qc_template'").bind(eid).all()).results.map(entity)){put(pending.id,'receipt',{...pending.data,fields,materialRevision:(old?.revision||0)+1,state:'pending_qc',templateActivatedBy:u.userId,templateActivatedAt:now},pending);}}
 }else if(mode==='receipt'){
 const placement=await receiptWarehouse(u,b.warehouseId,b.qcOwner);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',placement.warehouseId,placement.warehouseRevision);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',placement.quarantineWarehouseId,placement.quarantineWarehouseRevision);if(placement.warehouseId){await warehouseAssignment({data:{warehouseId:placement.warehouseId}},'warehouseOwner');await get(placement.quarantineWarehouseId,'material_warehouse');if(placement.qcOwner)await assignee(placement.qcOwner,'qc',placement.quarantineWarehouseId);}
 const m=await get(needed(b.materialId),'material');if(!acceptsStock(placement,materialCategory(m.data)))fail('انبار دریافت برای این دسته کالا تنظیم نشده است.');const day=needed(b.day,10);receiptDay(day);const quantity=scaled(b.quantity),expiry=text(b.expiry||'',10);if(expiry){receiptDay(expiry);if(expiry<day)fail('تاریخ انقضا قبل از ورود است.');}
 let truckArrival:any;
 if(b.truckArrivalReceiptId){
  const root=await get(needed(b.truckArrivalReceiptId,200),'receipt');
  if(!root.data.truckArrival||root.data.truckArrival.sourceReceiptId||root.data.warehouseId!==placement.warehouseId||root.data.day!==day)fail('ورود کامیون باید برای همین روز و انبار ثبت شده باشد.',409);
  truckArrival={...root.data.truckArrival,sourceReceiptId:root.id};
 }else if(b.truckPlate){
  truckArrival={plate:needed(b.truckPlate,40),driverName:text(b.deliveryClue?.driverName||'',200),waybill:text(b.deliveryClue?.waybill||'',200),at:now,actor:u.userId};
 }
 let purchaseOrder:any,shipment:any,priorReceived=0;const shipmentId=text(b.purchaseShipmentId||'',200),replacementFor=text(b.replacementFor||'',200);const purchaseOrderId=text(b.purchaseOrderId||'',200);if(purchaseOrderId){purchaseOrder=await get(purchaseOrderId,'purchase_order');if(purchaseOrder.data.sourceReturnId&&purchaseOrder.data.sourceReturnId!==b.replacementReturnId)fail('این سفارش فقط از مسیر دریافت جایگزین همان برگشت قابل دریافت است.');if(!b.replacementReturnId&&(purchaseOrder.data.pendingSupplierCredit||!['issued','paid','preparing','shipped'].includes(purchaseOrder.data.state)))fail('سفارش خرید صادرشده و منطبق با کالا لازم است.');if((purchaseOrder.data.materialId!==m.id||purchaseOrder.data.unit!==m.data.unit)&&b.differentPurchase!==true&&!b.replacementReturnId)fail('مغایرت کالای واقعی با سفارش را صریحاً تأیید کنید.');const arrivals=(await db.prepare("SELECT data FROM flow_entities WHERE type='receipt' AND json_extract(data,'$.purchaseOrderId')=?").bind(purchaseOrderId).all()).results.map((r:any)=>JSON.parse(r.data));priorReceived=arrivals.reduce((n:number,r:any)=>n+r.quantity,0);
 if(shipmentId){
  shipment=purchaseOrder.data.shipments?.find((s:any)=>s.id===shipmentId);
  if(!shipment||arrivals.some((r:any)=>r.purchaseShipmentId===shipmentId))fail('محموله بازِ همین سفارش را انتخاب کنید.',409);
 }put(purchaseOrder.id,'purchase_order',{...purchaseOrder.data,lastReceiptAt:now},purchaseOrder);}
 if(replacementFor){
  const original=await get(replacementFor,'receipt');
  if(!purchaseOrder||original.data.purchaseOrderId!==purchaseOrder.id||original.data.replacementFor||!(original.data.rejected>0))fail('رسید مردود اصلی همین سفارش را انتخاب کنید.',409);
  const replacements=(await db.prepare("SELECT data FROM flow_entities WHERE type='receipt' AND json_extract(data,'$.replacementFor')=?").bind(original.id).all()).results.map((x:any)=>JSON.parse(x.data));
  const reserved=replacements.reduce((sum:number,r:any)=>sum+r.quantity-(r.rejected||0),0);
  if(quantity>original.data.rejected-reserved)fail('مقدار جایگزین از مانده پیگیری بیشتر است.',409);
 }
 if(shipmentId&&!purchaseOrder)fail('انتخاب محموله به سفارش خرید نیاز دارد.');
 if(purchaseOrder&&text(b.supplier||'',200)&&text(b.supplier||'',200)!==purchaseOrder.data.supplier)fail('تأمین‌کننده با سفارش خرید انتخاب‌شده مطابقت ندارد؛ سفارش را دوباره بررسی کنید.');
 const simplified=b.receiptVersion===2,invoiceQuantity=simplified?null:b.invoiceQuantity===undefined||b.invoiceQuantity===''?null:scaled(b.invoiceQuantity),discrepancyNotes=simplified?'':text(b.discrepancyNotes||'',4000);const invoiceDifference=invoiceQuantity===null?null:quantity-invoiceQuantity,orderQuantity=purchaseOrder?.data.quantity??null,orderExcess=orderQuantity===null?0:Math.max(0,priorReceived+quantity-orderQuantity);if(!simplified&&(invoiceDifference!==null&&invoiceDifference!==0||orderExcess>0)&&!discrepancyNotes)fail('شرح مغایرت تعداد دریافتی با فاکتور یا سفارش را انباردار ثبت کند.');const quantityCheck={invoiceQuantity,invoiceDifference,orderQuantity,priorReceived,cumulativeReceived:priorReceived+quantity,orderRemaining:orderQuantity===null?null:Math.max(0,orderQuantity-priorReceived-quantity),orderExcess,notes:discrepancyNotes,by:u.name,actor:u.userId,at:now};
 const existing=await reservedBatchCodes();const code=suggestBatchNumber(m.data.code,day,existing).code,batchId='batch:'+code;
 const exchange=await prepareReplacementReceipt(db,u,b,m,quantity,batchId,id,now);if(exchange){checks.push(...exchange.checks);stmts.push(...exchange.writes);}
 const subcontract=b.subcontractId?await prepareSubcontractReceipt(b,m,quantity,batchId,id,now):null;if(subcontract){checks.push(...subcontract.checks);stmts.push(...subcontract.writes);}
 const data={partCode:m.data.code,part:m.data.name,date:day,code,quantity:String(quantity/1000),unit:m.data.unit,status:'قرنطینه',supplier:purchaseOrder?needed(purchaseOrder.data.supplier):simplified?'':needed(b.supplier),maker:text(b.maker||'',200),manufacturerLot:text(b.manufacturerLot||'',200),purchase:text(b.purchase||'',200),notes:simplified?'':text(b.notes||''),specs:text(simplified?m.data.specs||'':b.specs??m.data.specs),batchScheme:'part-jalali-v1',expiry};
 stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)").bind(batchId,JSON.stringify(data),now),db.prepare('INSERT INTO inventory_batches(batch_id,part_code,unit,created) VALUES(?,?,?,?)').bind(batchId,m.data.code,m.data.unit,now));entry(batchId,'quarantine',quantity);
 reportBody={...b,supplier:data.supplier,specs:data.specs,warehouseId:placement.warehouseId||'',quarantineWarehouseId:placement.quarantineWarehouseId,quarantineWarehouseName:placement.quarantineWarehouseName,qcOwner:placement.qcOwner};reportExtra=[{label:registeredBatchLabel,value:code},{label:'واحد کالا',value:m.data.unit},{label:'نسخه معیارهای کالا',value:String(m.revision)}];
 materialResult={receiptId:batchId};
 const purchaseHold=!exchange&&purchaseOrder&&(!replacementFor&&orderExcess>0||purchaseOrder.data.materialId!==m.id||purchaseOrder.data.unit!==m.data.unit)?{reason:purchaseOrder.data.materialId!==m.id?'کالای متفاوت با سفارش':'اضافه‌دریافت یا مغایرت واحد',at:now,orderId:purchaseOrder.id}:null;
 if(purchaseOrderId&&!purchaseHold&&!exchange)stmts.push(...await allocatePurchaseReceipt(purchaseOrderId,batchId,quantity));
 let observationId='',quantityObservationId='',deliveryClue:any=null,receiptComparison:any=null;
 if(simplified){const clue=b.deliveryClue||{};if(typeof clue!=='object'||Array.isArray(clue))fail('اطلاعات تحویل‌دهنده معتبر نیست.');deliveryClue={status:'unverified',source:'delivery_statement',driverName:text(clue.driverName||'',300),originName:text(clue.originName||'',300),waybill:text(clue.waybill||'',300),notes:text(clue.notes||'',300)};if(clue.missionId){const mission=await get(needed(clue.missionId),'transport');if(mission.data.kind!=='purchase_order'||mission.data.state==='cancelled'||purchaseOrderId&&mission.data.sourceId!==purchaseOrderId)fail('مأموریت حمل با خرید این دریافت مرتبط نیست.');const carriedOrder=await get(needed(mission.data.sourceId),'purchase_order');if(carriedOrder.data.materialId!==m.id)fail('کالای مأموریت حمل با دریافت انتخاب‌شده یکسان نیست.');deliveryClue={...deliveryClue,missionId:mission.id,missionRevision:mission.revision,missionSnapshot:{code:mission.data.code,sourceId:mission.data.sourceId,driverName:mission.data.driverName||mission.data.carrier||'',pickup:mission.data.pickup||'',waybill:mission.data.waybill||''}};}
 const expected=exchange?quantity:shipment?.declaredQuantity??(purchaseOrder?Math.max(0,purchaseOrder.data.quantity-priorReceived):null);receiptComparison={basis:shipment?'shipment_declared':'order_remaining',expected,actual:quantity,difference:expected===null?null:quantity-expected,purchaseOrderId,shipmentQuantityKnown:!!shipment};const different=expected!==null&&quantity!==expected;const automatic=different?{...receiptComparison,kind:'quantity_review',message:'تعداد واقعی '+String(quantity/1000)+(shipment?' با مقدار اعلامی محموله ':' با مانده سفارش ')+String(expected/1000)+' متفاوت است؛ تأمین باید دریافت جزئی، کسری یا اضافه و ادامه تحویل را تعیین تکلیف کند.'}:!purchaseOrder&&!b.subcontractId?{kind:'unlinked_purchase',message:'دریافت بدون اتصال به سفارش خرید ثبت شد؛ تأمین مبدأ و ارتباط خرید را بررسی کند.'}:null;const observation=await prepareReceiptObservation(u,b,batchId,placement.warehouseId,m.data.name,purchaseOrder?.data.route||'',null);observationId=observation.id;stmts.push(...observation.statements);if(automatic){const review=await prepareReceiptObservation(u,{...b,receiptNote:'',noteRoles:[],notePeople:[],evidenceIds:[]},batchId,placement.warehouseId,m.data.name,purchaseOrder?.data.route||(m.data.sourcingRoutes?.length===1?m.data.sourcingRoutes[0]:''),automatic);quantityObservationId=review.id;stmts.push(...review.statements);}materialResult={receiptId:batchId,observationId,quantityObservationId,quantityReview:!!automatic};}

 if(b.deliveryClue?.missionId){const transport=await get(b.deliveryClue.missionId,'transport');if(transport.data.kind==='purchase_order'&&['collected','offered'].includes(transport.data.state)&&transport.data.purchaseShipmentId===b.purchaseShipmentId){const received={quantity,receiptId:batchId,by:u.name,actor:u.userId,at:now};put(transport.id,'transport',{...transport.data,state:quantity===shipment?.declaredQuantity?'delivered':'disputed',warehouseReceipt:received,history:[...(transport.data.history||[]),{mode:'warehouse_receipt',...received}]},transport);}}
 if(purchaseOrder&&!exchange){const value=receiptProvisionalPrice(purchaseOrder,quantity);stmts.push(...economicStatements(db,{kind:'purchase_receipt',sourceId:batchId,sourceVersion:1,operationId:id,day,actor:u.userId,payload:{partyId:purchaseOrder.data.supplierId,currency:'IRR',amount:value?.amount??null,valueStatus:value?'provisional':'unknown',ownershipConfirmed:purchaseOrder.data.economicOwnership?.confirmed===true&&!purchaseHold,valuationBasis:value?.basis||null,dimensions:{purchaseOrder:purchaseOrder.id,receipt:batchId,batch:batchId,material:m.id,warehouse:placement.warehouseId||''},quantity,unit:m.data.unit,ownershipBasis:purchaseOrder.data.economicOwnership||null}}));}
 put(batchId,'receipt',{batchId,purchaseHold,...(exchange?.metadata||{}),...(subcontract?.metadata||{}),...(b.externalLabel?{externalLabel:text(b.externalLabel,3000)}:{}),materialId:m.id,materialRevision:m.revision,fields:m.data.fields,specs:data.specs,quantity,quantityCheck,...(simplified?{receiptVersion:2,observationId,quantityObservationId,deliveryClue,receiptComparison}:{}),accepted:0,rejected:0,state:m.data.fields?.length?'pending_qc':'awaiting_qc_template',purchaseOrderId,...(shipment?{purchaseShipmentId:shipment.id,shipmentSnapshot:{id:shipment.id,declaredQuantity:shipment.declaredQuantity,expectedDay:shipment.expectedDay,waybill:shipment.waybill,driverName:shipment.driverName}}:{}),...(truckArrival?{truckArrival}:{}),...(replacementFor?{replacementFor}:{}),...placement,expiry,day,actor:u.userId,receivedBy:u.name,registeredAt:now});
 }else if(mode==='start_incoming_qc'){
 const r=await get(needed(b.receiptId),'receipt');await warehouseAssignment(r,'qcOwner');if(r.data.state!=='pending_qc'||!r.data.fields?.length)fail('محموله آماده شروع کنترل کیفیت نیست.',409);if(b.revision!==undefined&&b.revision!==r.revision)fail('رسید تغییر کرده است؛ دوباره باز کنید.',409);
 if(!await incomingReceiptQuantity(r.data.batchId||r.id,r.data.quantity))fail('در انتظار تکمیل دریافت انبار',409);guard("(SELECT COALESCE(SUM(quantity),0) FROM inventory_balances WHERE item_id=? AND warehouse='quarantine')>=?",r.data.batchId||r.id,r.data.quantity);
 if(!r.data.qcStartedAt){put(r.id,'receipt',{...r.data,qcStartedAt:now,qcStartedBy:u.userId},r);materialResult={receiptId:r.id,revision:r.revision+1};}else materialResult={receiptId:r.id,revision:r.revision};
 }else if(mode==='request_receipt_edit'){
 if(b.confirmed!==true)fail('تأیید درخواست اصلاح لازم است.');const r=await get(needed(b.receiptId),'receipt');await warehouseAssignment(r,'warehouseOwner');const reason=needed(b.notes,4000);
 const directory=await warehouseDirectory(),w=directory.find(w=>w.id===(r.data.quarantineWarehouseId||r.data.warehouseId)),people=[...new Set([...(w?.qcMembers||[]),...(directory.find(w=>w.id===r.data.warehouseId)?.inventoryMembers||[])].map((m:any)=>m.id))].filter(mid=>!['local:'+mid,mid].includes(u.userId));
 const note=await prepareReceiptObservation(u,{id,receiptNote:'درخواست بررسی اصلاح رسید: '+reason,notePeople:people.slice(0,20)},r.id,r.data.warehouseId||'',(await record(r.id,'batch')).data.part,'',null,{reviewKind:'receipt_edit',quarantineWarehouseId:r.data.quarantineWarehouseId||''});stmts.push(...note.statements);put(r.id,'receipt',{...r.data,editRequests:[...(r.data.editRequests||[]),{id:note.id,reason,actor:u.userId,by:u.name,at:now}]},r);materialResult={receiptId:r.id,editRequested:true};
 }else if(mode==='correct_receipt_material'||mode==='edit_receipt'){
 if(b.confirmed!==true)fail('اصلاح هویت کالا نیاز به تأیید دارد.');
 const warehouseEdit=mode==='edit_receipt';const r=await get(needed(b.receiptId),'receipt');await warehouseAssignment(r,warehouseEdit?'warehouseOwner':'qcOwner');
 if(warehouseEdit&&r.data.origin==='legacy_opening')fail('اصلاح مقدار این بچ از بخش موجودی آغازین انجام می‌شود.',409);
 if(warehouseEdit&&(b.revision!==r.revision||r.data.qcStartedAt))fail('کنترل کیفیت شروع شده یا رسید تغییر کرده است؛ درخواست اصلاح ثبت کنید.',409);await assertWarehouseNotCounting(db,r.data.warehouseId||'');
 if(!['pending_qc','awaiting_qc_template'].includes(r.data.state)||r.data.qc)fail('اصلاح انتخاب کالا فقط پیش از ثبت نتیجه کنترل کیفیت ورودی مجاز است.',409);
 const m=await get(needed(b.materialId),'material'),batch=await record(r.data.batchId,'batch'),reason=needed(b.notes,4000);
 if(!warehouseEdit&&m.id===r.data.materialId)fail('کالای صحیح متفاوت را از شناسنامه‌های موجود انتخاب کنید.');
 if(m.data.unit!==batch.data.unit)fail('واحد دو کالا متفاوت است؛ مقدار را نمی‌توان خودکار منتقل کرد. ابتدا نیاز به بازشماری و تعیین مقدار با واحد صحیح است.');
 const stock:any=await db.prepare("SELECT COALESCE(SUM(CASE WHEN warehouse='quarantine' THEN quantity ELSE 0 END),0) quarantine,COALESCE(SUM(CASE WHEN warehouse<>'quarantine' THEN quantity ELSE 0 END),0) elsewhere FROM inventory_balances WHERE item_id=?").bind(r.id).first();
 if(stock.quarantine!==r.data.quantity||stock.elsewhere!==0)fail('این محموله باید کامل در قرنطینه باشد؛ پس از گردش یا مصرف، اصلاح مستقیم مجاز نیست.',409);
 guard("NOT EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse<>'quarantine' AND quantity<>0) AND EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse='quarantine' AND quantity=?)",r.id,r.id,r.data.quantity);
 guard('NOT EXISTS(SELECT 1 FROM flow_slots WHERE batch_id=? AND quantity>0)',r.id);
 const changedMaterial=m.id!==r.data.materialId,quantity=warehouseEdit?scaled(b.quantity):r.data.quantity,day=warehouseEdit?needed(b.day,10):r.data.day,expiry=warehouseEdit?text(b.expiry||'',10):r.data.expiry;receiptDay(day);if(expiry){receiptDay(expiry);if(expiry<day)fail('تاریخ انقضا قبل از ورود است.');}
 if(r.data.replacementFor&&!changedMaterial&&quantity!==r.data.quantity)fail('اصلاح مقدار رسید جایگزین نیاز به بررسی مانده دارد.',409);
 if(r.data.truckArrival&&day!==r.data.day)fail('تاریخ رسید متصل به ورود مشترک کامیون قابل تغییر مستقیم نیست.',409);
 let deliveryClue=r.data.deliveryClue;if(warehouseEdit&&b.deliveryClue!==undefined){const c=b.deliveryClue;if(!c||typeof c!=='object'||Array.isArray(c))fail('اطلاعات تحویل‌دهنده معتبر نیست.');deliveryClue={...r.data.deliveryClue,status:'unverified',source:'delivery_statement',driverName:text(c.driverName||'',300),originName:text(c.originName||'',300),waybill:text(c.waybill||'',300),notes:text(c.notes||'',300)};}if(changedMaterial&&deliveryClue){deliveryClue={...deliveryClue};delete deliveryClue.missionId;delete deliveryClue.missionRevision;delete deliveryClue.missionSnapshot;}
 const existing=await reservedBatchCodes(),code=suggestBatchNumber(m.data.code,day,existing).code;
 guard("NOT EXISTS(SELECT 1 FROM records WHERE kind='batch' AND id<>? AND json_extract(payload,'$.code')=?)",r.id,code);
 if(r.data.purchaseOrderId){const order=await get(r.data.purchaseOrderId,'purchase_order');put(order.id,'purchase_order',{...order.data,lastReceiptIdentityCorrectionAt:now},order);}
 stmts.push(...await reconcileReceiptHolds(r.id,changedMaterial?0:quantity,r.data.purchaseOrderId||''));if(!changedMaterial&&quantity>r.data.quantity&&r.data.purchaseOrderId)stmts.push(...await allocatePurchaseReceipt(r.data.purchaseOrderId,r.id,quantity-r.data.quantity));if(quantity!==r.data.quantity)entry(r.id,'quarantine',quantity-r.data.quantity);
 const change={from:{materialId:r.data.materialId,code:batch.data.code,partCode:batch.data.partCode,name:batch.data.part,deliveryClue:r.data.deliveryClue||null,quantity:r.data.quantity,day:r.data.day,expiry:r.data.expiry||'',materialRevision:r.data.materialRevision,purchaseOrderId:r.data.purchaseOrderId||'',purchaseCompletion:r.data.purchaseCompletion||null,quantityCheck:r.data.quantityCheck||null},to:{materialId:m.id,code,partCode:m.data.code,name:m.data.name,quantity,day,expiry,deliveryClue,materialRevision:m.revision},mode,reason,actor:u.userId,by:u.name,at:now};
 const oldCases=(await db.prepare("SELECT * FROM flow_entities WHERE type='receipt_observation' AND json_extract(data,'$.receiptId')=? AND json_extract(data,'$.state')='open' AND json_extract(data,'$.automatic') IS NOT NULL").bind(r.id).all()).results;
 for(const raw of oldCases as any[]){const note=await get(raw.id,'receipt_observation'),message='رسید توسط '+u.name+' اصلاح شد؛ مقایسه خرید قبلی بسته و بر اساس اطلاعات جدید بازبینی شد.';put(note.id,'receipt_observation',{...note.data,state:'resolved',closureReason:'receipt_identity_corrected',responses:[...note.data.responses,{body:message,actor:u.userId,name:u.name,at:now}],history:[...note.data.history,{action:'identity_corrected',...change}]},note);const threads=(await db.prepare("SELECT id FROM flow_entities WHERE type='inbox_thread' AND json_extract(data,'$.receiptObservationId')=?").bind(note.id).all()).results;for(const t of threads as any[])stmts.push(db.prepare("UPDATE flow_entities SET data=json_set(data,'$.state','completed','$.resolution',?),revision=revision+1,updated=? WHERE id=?").bind(message,now,t.id));}
 const retainedOrderId=changedMaterial?'':r.data.purchaseOrderId||'',order=retainedOrderId?await get(retainedOrderId,'purchase_order'):null,prior=order?(await db.prepare("SELECT data FROM flow_entities WHERE type='receipt' AND id<>? AND json_extract(data,'$.purchaseOrderId')=?").bind(r.id,retainedOrderId).all()).results.reduce((n:number,v:any)=>n+JSON.parse(v.data).quantity,0):0,shipmentQuantity=order?r.data.shipmentSnapshot?.declaredQuantity:undefined,expected=shipmentQuantity??(order?Math.max(0,order.data.quantity-prior):null),comparison={basis:shipmentQuantity===undefined?'order_remaining':'shipment_declared',expected,actual:quantity,difference:expected===null?null:quantity-expected,purchaseOrderId:retainedOrderId,shipmentQuantityKnown:shipmentQuantity!==undefined};
 const review=await prepareReceiptObservation(u,{id},r.id,r.data.warehouseId,m.data.name,order?.data.route||(m.data.sourcingRoutes?.length===1?m.data.sourcingRoutes[0]:''),!order?{kind:'unlinked_purchase',message:'رسید اصلاح شد؛ تأمین ارتباط خرید کالای صحیح را تعیین تکلیف کند.'}:quantity!==expected?{...comparison,kind:'quantity_review',message:'مقدار رسید اصلاح شد؛ تأمین مانده خرید و تعداد دریافتی را تطبیق دهد.'}:null);stmts.push(...review.statements);
 const data={...r.data,purchaseHold:changedMaterial&&r.data.purchaseOrderId?{reason:'اصلاح هویت؛ کالای متفاوت با سفارش',orderId:r.data.purchaseOrderId,at:now}:order&&prior+quantity>order.data.quantity?{reason:'اضافه‌دریافت پس از اصلاح رسید',orderId:order.id,at:now}:r.data.purchaseHold||null,materialId:m.id,materialRevision:m.revision,fields:m.data.fields||[],specs:m.data.specs||'',quantity,day,expiry,deliveryClue,purchaseOrderId:retainedOrderId,...(changedMaterial?{purchaseShipmentId:undefined,shipmentSnapshot:undefined,replacementFor:undefined}:{}),purchaseCompletion:changedMaterial?null:r.data.purchaseCompletion||null,quantityCheck:{invoiceQuantity:null,invoiceDifference:null,orderQuantity:order?.data.quantity??null,priorReceived:prior,cumulativeReceived:prior+quantity,orderRemaining:order?Math.max(0,order.data.quantity-prior-quantity):null,orderExcess:order?Math.max(0,prior+quantity-order.data.quantity):0,notes:'',actor:u.userId,by:u.name,at:now},receiptComparison:comparison,quantityObservationId:review.id,identityHistory:[...(r.data.identityHistory||[]),change],relabelRequired:true,labelCode:code,state:m.data.fields?.length?'pending_qc':'awaiting_qc_template'};
 if(warehouseEdit&&b.receiptNote){const note=await prepareReceiptObservation(u,{id,receiptNote:text(b.receiptNote,4000)},r.id,r.data.warehouseId||'',m.data.name,'',null);stmts.push(...note.statements);}
 put(r.id,'receipt',data,r);stmts.push(db.prepare('UPDATE records SET payload=? WHERE id=?').bind(JSON.stringify({...batch.data,code,partCode:m.data.code,part:m.data.name,date:day,quantity:String(quantity/1000),expiry,specs:m.data.specs||'',supplier:order?.data.supplier||'',batchScheme:'part-jalali-v1',status:'قرنطینه'}),r.id),db.prepare('UPDATE inventory_batches SET part_code=? WHERE batch_id=?').bind(m.data.code,r.id));
 reportExtra=[{label:'شماره بچ قبلی',value:batch.data.code},{label:'شماره بچ اصلاح‌شده',value:code},{label:'کالای قبلی',value:batch.data.part},{label:'کالای صحیح',value:m.data.name}];materialResult={receiptId:r.id,identityCorrected:!warehouseEdit,receiptEdited:warehouseEdit,awaitingTemplate:!m.data.fields?.length};
 }else if(mode==='confirm_receipt_relabel'){
 if(b.confirmed!==true||b.labelsReplaced!==true)fail('تعویض فیزیکی همهٔ لیبل‌های قبلی را تأیید کنید.');
 const r=await get(needed(b.receiptId),'receipt');await warehouseAssignment(r,'warehouseOwner');if(r.data.state!=='awaiting_relabel'||!r.data.relabelRequired||!r.data.qc||r.data.accepted<=0)fail('این محموله در انتظار تعویض لیبل پس از تأیید کیفیت نیست.',409);
 const batch=await record(r.id,'batch');if(r.data.qc.labelCode&&r.data.qc.labelCode!==batch.data.code)fail('لیبل با تأیید کنترل کیفیت مطابقت ندارد؛ پرونده نیازمند بررسی است.',409);if(batchScanCode(b.scannedCode)!==batch.data.code)fail('لیبل صحیحِ فعلی همین محموله را اسکن کنید.');
 put(r.id,'receipt',{...r.data,relabelRequired:false,state:'awaiting_warehouse',relabelConfirmation:{code:batch.data.code,actor:u.userId,by:u.name,at:now}},r);materialResult={receiptId:r.id,relabelConfirmed:true};
 }else if(mode==='return_rejected_purchase'){
 const r=await get(needed(b.receiptId),'receipt');await warehouseAssignment(r,'warehouseOwner');
 if(b.confirmed!==true||b.revision!==r.revision||!r.data.purchaseOrderId||!r.data.qc||!(r.data.rejected>0))fail('تأیید خروج و نسخه جاری رسید مردود لازم است.',409);
 const o=await get(r.data.purchaseOrderId,'purchase_order');
 const coordination=o.data.supplierReturns?.[r.id];
 if(!coordination)fail('ابتدا تأمین مرجوعی را با فروشنده هماهنگ کند.',409);
 const amount=scaled(b.quantity),returns=r.data.supplierReturns||[],already=returns.reduce((sum:number,x:any)=>sum+x.quantity,0);
 if(amount>r.data.rejected-already)fail('مقدار خروج از مانده کالای مردود بیشتر است.',409);
 const day=needed(b.day,10);receiptDay(day);if(day<r.data.day||day>tehranDay())fail('تاریخ خروج واقعی معتبر نیست.');
 guard("EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse='quarantine' AND quantity>=?)",r.data.batchId,amount);
 entry(r.data.batchId,'quarantine',-amount);
 put(r.id,'receipt',{...r.data,supplierReturns:[...returns,{quantity:amount,day,reference:needed(b.reference,500),coordination,actor:u.userId,at:now}]},r);
 materialResult={receiptId:r.id};
 }else if(mode==='incoming_qc'){
 const r=await get(needed(b.receiptId),'receipt');if((r.data.qcStartedAt||b.revision!==undefined)&&b.revision!==r.revision)fail('رسید یا فرم تغییر کرده؛ دوباره باز کنید.',409);reportCriteria=r.data.fields||[];if(r.data.state==='awaiting_qc_template')fail('محموله در قرنطینه منتظر تعریف فرم کنترل کیفیت توسط مسئول فنی است.');const qcOwner=await warehouseAssignment(r,'qcOwner');if(r.data.state!=='pending_qc')fail('کنترل ورودی قبلاً ثبت شده است.',409);if(!await incomingReceiptQuantity(r.data.batchId||r.id,r.data.quantity))fail('در انتظار تکمیل دریافت انبار',409);guard("(SELECT COALESCE(SUM(quantity),0) FROM inventory_balances WHERE item_id=? AND warehouse='quarantine')>=?",r.data.batchId||r.id,r.data.quantity);
 const accepted=zero(b.accepted);if(accepted>r.data.quantity)fail('مقدار تأییدشده نمی‌تواند بیشتر از مقدار واقعی دریافت‌شده باشد.');const rejected=r.data.quantity-accepted;if(!r.data.fields?.length)fail('فرم کنترل کیفیت این محموله تعریف نشده است؛ مسئول کیفیت باید مشخصات فرم را بررسی کند.');const checked=qualityValues(r.data.fields,b.values);const notes=rejected>0||checked.failed?needed(b.notes,4000):text(b.notes||'',4000);if(checked.failed&&accepted===r.data.quantity)fail('با معیار مردود، تأیید کامل مجاز نیست.');
 const batch=await record(r.data.batchId,'batch');reportExtra=[{label:'شماره بچ',value:batch.data.code},{label:'مقدار واقعی دریافت‌شده',value:String(r.data.quantity/1000)},{label:'مقدار مردود',value:String(rejected/1000)},{label:'نسخه معیارهای کالا',value:String(r.data.materialRevision)}];
 if(!r.data.purchaseHold)stmts.push(...await reconcileReceiptHolds(r.data.batchId,accepted,r.data.purchaseOrderId||''));
 put(r.id,'receipt',{...r.data,qcOwner:qcOwner||r.data.qcOwner||'',qcAssignment:'assigned',accepted,rejected,state:accepted?(r.data.relabelRequired?'awaiting_relabel':'awaiting_warehouse'):'rejected',qc:{materialId:r.data.materialId,materialRevision:r.data.materialRevision,labelCode:batch.data.code,values:checked.values,failed:checked.failed,notes,by:u.name,actor:u.userId,at:now}},r);
 stmts.push(db.prepare('UPDATE records SET payload=? WHERE id=?').bind(JSON.stringify({...batch.data,status:accepted?'تأیید':'رد',test:notes}),batch.id));
 }else if(mode==='assign_qc'){
 const r=await get(needed(b.receiptId),'receipt');if(r.data.state!=='pending_qc')fail('پس از ثبت کنترل کیفیت، مسئول آن تغییر نمی‌کند.',409);await warehouseAssignment(r,'warehouseOwner');const w=receiptQCWarehouse(r,await warehouseDirectory()),owner=needed(b.qcOwner);if(!w?.qcMembers.some((m:any)=>m.id===owner))fail('مسئول کیفیت فعال همین انبار را انتخاب کنید.');await assignee(owner,'qc',w.id);
 put(r.id,'receipt',{...r.data,qcOwner:owner,qcOwners:[owner],qcAssignment:'assigned',qcAssignmentHistory:[...(r.data.qcAssignmentHistory||[]),{from:r.data.qcOwner||'',to:owner,by:u.name,at:now}]},r);
 }else if(mode==='shelve'){
 const held=await get(needed(b.receiptId),'receipt');if(held.data.subcontractHold)fail('تراز مواد ساخت باید ابتدا توسط مسئول فنی تأیید شود.');
 const r=await get(needed(b.receiptId),'receipt');await warehouseAssignment(r,'warehouseOwner');await assertWarehouseNotCounting(db,r.data.warehouseId||'');if(r.data.purchaseHold)fail('مغایرت خرید هنوز توسط تأمین با سفارش مصوب و کنترل مالی تعیین تکلیف نشده است.',409);if(r.data.state!=='awaiting_warehouse')fail('این بچ آماده انتقال نیست.');const master=await get(r.data.materialId,'material');
 if(b.materialRevision!==master.revision)fail('نشانی شناسنامه تغییر کرده است؛ کار جانمایی را دوباره باز کنید.',409);
 if(b.placed!==true||b.confirmed!==true)fail('گذاشتن کالا در محل‌های انتخاب‌شده را تأیید کنید.');
 const warehouseId=r.data.warehouseId||'',warehouse=warehouseId?await get(warehouseId,'material_warehouse'):null;
 if(warehouse&&!acceptsStock(warehouse.data,materialCategory(master.data)))fail('دسته نگهداری این کالا در انبار مقصد مجاز نیست.');
 const defaultLocation=master.data.defaultLocations?.[warehouseId]||'';
 const input=b.placements===undefined?[{location:b.location,quantity:String(r.data.accepted/1000)}]:b.placements;
 if(!Array.isArray(input)||!input.length)fail('دست‌کم یک محل جانمایی لازم است.');
 const seen=new Set<string>();
 const placements=input.map((item:any)=>{
  const location=needed(item?.location,100);
  const floor=isFloorLocation(location);
  if(!validWarehouseLocation(location,warehouse?.data.locations||[],defaultLocation)||floor&&!warehouseId)fail('نشانی محل نگهداری معتبر نیست.');
  if(!floor&&warehouse&&location!==defaultLocation&&!warehouse.data.locations?.includes(location))fail('محل در این انبار تعریف نشده است.');
  if(seen.has(location))fail('هر خانه را فقط یک بار وارد کنید.');
  seen.add(location);
  let quantity:number;try{quantity=scaled(item.quantity)}catch{throw new AccessError('مقدار هر خانه باید مثبت و حداکثر سه رقم اعشار باشد.',400)}
  return {location,label:location,slot:storageLocation(warehouseId,location),quantity,note:placementNote(item.note)};
 });
 if(placements.reduce((sum:number,p:{quantity:number})=>sum+p.quantity,0)!==r.data.accepted)fail('جمع مقادیر خانه‌ها باید دقیقاً برابر مقدار پذیرفته‌شدهٔ کنترل کیفیت باشد.');
 const json=JSON.stringify(placements);
 guard(`NOT EXISTS(SELECT 1 FROM flow_slots s JOIN json_each(?) p ON s.location=json_extract(p.value,'$.slot') WHERE s.quantity>0 AND s.batch_id<>? AND NOT ${floorAddressSql('s.location')})`,json,r.data.batchId);
 stmts.push(db.prepare("INSERT INTO flow_slots(location,batch_id,quantity,note) SELECT json_extract(value,'$.slot'),?,json_extract(value,'$.quantity'),json_extract(value,'$.note') FROM json_each(?) WHERE 1 ON CONFLICT(location,batch_id) DO UPDATE SET quantity=flow_slots.quantity+excluded.quantity,note=excluded.note").bind(r.data.batchId,json));
 const loc=placements.length===1?placements[0].slot:'',displayLoc=placements.map((p:{location:string})=>p.location).join('، ');
 entry(r.data.batchId,'quarantine',-r.data.accepted);entry(r.data.batchId,'raw',r.data.accepted);stmts.push(...await allocateAcceptedPurchase(r.data.purchaseOrderId||'',r.data.batchId,r.data.accepted));put(r.id,'receipt',{...r.data,state:'stored',location:loc,locationLabel:displayLoc,storedBy:u.name,storedAt:now,placementConfirmation:{actor:u.userId,by:u.name,at:now,materialId:master.id,materialRevision:master.revision,defaultLocationNote:master.data.defaultLocationNotes?.[warehouseId]||'',placements,location:displayLoc}},r);
 }else if(mode==='request_edit'||mode==='confirm_material_request'){
 const r=await get(needed(b.requestId),'request');if(!['pending','line_review'].includes(r.data.state))fail('درخواست پس از تحویل فیزیکی قابل ویرایش نیست.',409);if(b.revision!==r.revision)fail('درخواست تغییر کرده است.',409);if(r.data.requestedQuantity!=null)fail('پس از ارسال بخشی از درخواست، مقدار اولیه قابل ویرایش نیست.',409);put(r.id,'request',{...r.data,quantity:scaled(b.quantity),notes:text(b.notes||''),state:mode==='confirm_material_request'?'pending':r.data.state,reviewedBy:mode==='confirm_material_request'?u.userId:r.data.reviewedBy,reviewHistory:[...(r.data.reviewHistory||[]),{mode,quantity:scaled(b.quantity),actor:u.userId,name:u.name,at:now}]},r);
 }else if(mode==='return_line_discrepancy'){const r=await get(needed(b.requestId),'request');await warehouseAssignment(r,'warehouseOwner');if(r.data.state!=='line_discrepancy'||b.revision!==r.revision)fail('مغایرت تغییر کرده است.',409);put(r.id,'request',{...r.data,state:'awaiting_line_receipt',returnReason:needed(b.reason,4000),returnedBy:u.userId,returnedAt:now},r);
 }else if(mode==='agree_line_quantity'){
 const r=await get(needed(b.requestId),'request');await warehouseAssignment(r,'warehouseOwner');if(r.data.state!=='line_discrepancy'||b.revision!==r.revision||!Array.isArray(r.data.reportedActuals))fail('درخواست دارای مغایرت دریافت نیست.',409);const reason=needed(b.reason,4000),allocations=r.data.allocations.map((a:any)=>{const actual=r.data.reportedActuals.find((x:any)=>x.batchId===a.batchId&&(!x.location||x.location===a.location)),old=scaled(a.quantity),q=String(actual?.quantity)==='0'?0:scaled(actual?.quantity),difference=old-q;if(difference>0){entry(a.batchId,'transit',-difference);entry(a.batchId,'disputed',difference);}else if(difference<0){guard('EXISTS(SELECT 1 FROM flow_slots WHERE location=? AND batch_id=? AND quantity>=?)',a.location,a.batchId,-difference);stmts.push(db.prepare('UPDATE flow_slots SET quantity=quantity+? WHERE location=? AND batch_id=?').bind(difference,a.location,a.batchId));entry(a.batchId,'raw',difference);entry(a.batchId,'transit',-difference);}return {...a,quantity:String(q/1000)};});
 const shortage=allocations.reduce((n:number,a:any)=>n+(Number(a.quantity)===0?0:scaled(a.quantity)),0);put(r.id,'request',{...r.data,state:'awaiting_line_receipt',originalQuantity:r.data.originalQuantity||r.data.quantity,quantity:shortage,allocations:allocations.filter((a:any)=>Number(a.quantity)>0),discrepancyAgreement:{reason,actor:u.userId,name:u.name,at:now},history:[...(r.data.history||[]),{mode,reason,actor:u.userId,at:now}]},r);put('line-discrepancy:'+id,'stock_discrepancy',{requestId:r.id,state:'pending_finance',reportedActuals:r.data.reportedActuals,originalAllocations:r.data.allocations,agreedAllocations:allocations,reason,actor:u.userId,at:now});
 }else if(mode==='request'){
 const m=await get(needed(b.materialId),'material');const planId=text(b.planId||'',200);if(planId)await get(planId,'plan');let destination:any={};if(b.warehouseId){const w=await get(needed(b.warehouseId),'material_warehouse');if(!w.data.active)fail('انبار فعال نیست.');destination={warehouseId:w.id,warehouseOwner:w.data.warehouseOwner};}else if((await materialWarehouses()).length)fail('انبار تأمین‌کننده مواد خط تولید را انتخاب کنید.');put(id,'request',{materialId:m.id,quantity:scaled(b.quantity),planId,notes:text(b.notes||''),state:'pending',requestedBy:u.name,...destination});
 }else if(mode==='issue'){
 const r=await get(needed(b.requestId),'request');await warehouseAssignment(r,'warehouseOwner');if(r.data.state!=='pending')fail('درخواست قبلاً تحویل شده است.',409);if(b.revision!=null&&b.revision!==r.revision)fail('ماندهٔ درخواست تغییر کرده است. فرم را دوباره باز کنید.',409);const allocations=arr(b.allocations,40),checked=[];let total=0;const seen=new Set();const reason=text(b.reason||'');
 const warehouseRows=await warehouseDirectory();const candidates=(await db.prepare("SELECT f.*,s.location,s.quantity AS stock,json_extract(r.payload,'$.warehouseId') AS batchWarehouseId FROM flow_entities f JOIN flow_slots s ON s.batch_id=f.id JOIN records r ON r.id=f.id AND r.kind='batch' WHERE f.type='receipt' AND json_extract(f.data,'$.materialId')=? AND s.quantity>0").bind(r.data.materialId).all()).results.map((c:any)=>({...c,receipt:{created:c.created,data:JSON.parse(c.data)}})).filter(c=>{const d=c.receipt.data,fallback=d.warehouseId||c.batchWarehouseId,wid=slotWarehouse(c.location,fallback);return d.state==='stored'&&(!d.expiry||d.expiry>=tehranDay())&&(!r.data.warehouseId||wid===r.data.warehouseId)&&ownsSlot(u,warehouseRows,c.location,fallback);}).sort(compareIssueSlots);
 // Check all slot balances used in the recommendation, so a concurrent issue cannot invalidate FIFO silently.
 for(const c of candidates as any[])guard('EXISTS(SELECT 1 FROM flow_slots WHERE location=? AND batch_id=? AND quantity=?)',c.location,c.id,c.stock);
 const expected:Record<string,number>={};let remaining=r.data.quantity;for(const c of candidates){const n=Math.min(remaining,c.stock);if(n>0)expected[allocationSlotKey(c.location,c.id)]=n;remaining-=n;if(!remaining)break;}
 const actual:Record<string,number>={};for(const a of allocations){const loc=needed(a.location,200);const slot=allocationSlotKey(loc,needed(a.batchId));if(seen.has(slot))fail('بچ و محل برداشت تکراری است.');seen.add(slot);const q=scaled(a.quantity),batch=await get(a.batchId,'receipt');const rec=await record(batch.data.batchId,'batch');const wid=slotWarehouse(loc,batch.data.warehouseId||rec.data.warehouseId);if(!wid&&!u.isAdmin&&u.permissions.warehouseResponsibilities!==undefined)fail('انبار فیزیکی این بچ مشخص نشده است.',403);if(r.data.warehouseId&&wid!==r.data.warehouseId)fail('برداشت از انبار انتخاب‌شده درخواست انجام شود.');if(batch.data.materialId!==r.data.materialId||batch.data.state!=='stored'||batch.data.expiry&&batch.data.expiry<tehranDay())fail('بچ قابل برداشت نیست.');await warehouseAssignment({...batch,data:{...batch.data,warehouseId:wid}},'warehouseOwner');if(rec.data.status!=='تأیید')fail('بچ تأیید نشده است.');const code=batchScanCode(a.scannedCode);if(!code||code!==rec.data.code)fail('لیبل بچِ انتخاب‌شده برای هر محل برداشت را اسکن کنید.');checked.push({batchId:batch.id,location:loc,quantity:a.quantity,scannedCode:code});guard('EXISTS(SELECT 1 FROM flow_slots WHERE location=? AND batch_id=? AND quantity>=?)',loc,batch.id,q);stmts.push(db.prepare('UPDATE flow_slots SET quantity=quantity-? WHERE location=? AND batch_id=?').bind(q,loc,batch.id));entry(batch.id,'raw',-q);entry(batch.id,'transit',q);actual[slot]=q;total+=q;}
 if(total<=0||total>r.data.quantity)fail('مقدار برداشت باید مثبت و حداکثر برابر مانده درخواست باشد.');const actualKey=issueAllocationKey(actual),expectedKey=issueAllocationKey(expected);
 if(actualKey!==expectedKey&&!reason){
  if(b.proposal===actualKey)fail('پیشنهاد برداشت با تغییر موجودی عوض شده است. فرم را دوباره باز کنید.',409);
  fail('برای تغییر بچ، محل یا مقدار پیشنهادی برداشت دلیل فنی بنویسید.');
 }
 put(r.id,'request',{...r.data,state:'awaiting_line_receipt',requestedQuantity:r.data.requestedQuantity??r.data.quantity,quantity:total,allocations:checked,reason,issuedBy:u.name,issuedAt:now},r);
 }else if(mode==='confirm_line_receipt'){
 const r=await get(needed(b.requestId),'request');if(r.data.state!=='awaiting_line_receipt'||!Array.isArray(r.data.allocations)||!r.data.allocations.length&&r.data.quantity!==0)fail('این درخواست منتظر تأیید دریافت خط نیست.',409);if(b.revision!=null&&b.revision!==r.revision)fail('حواله تغییر کرده است. فرم دریافت را دوباره باز کنید.',409);const notes=text(b.notes||'');
 if(b.actuals!==undefined&&!(r.data.quantity===0&&Array.isArray(b.actuals)&&b.actuals.length===0)){const actuals=arr(b.actuals,40);if(actuals.length!==r.data.allocations.length)fail('همه ردیف‌های حواله را دقیقاً یک بار اسکن کنید.');const verified=[],seen=new Set<string>();let differs=false;for(const actual of actuals){const matches=r.data.allocations.filter((a:any)=>a.batchId===actual.batchId&&(!actual.location||a.location===actual.location));if(matches.length!==1||seen.has(allocationSlotKey(matches[0].location,matches[0].batchId)))fail('بچ و محل برداشت باید با یک ردیف حواله مطابقت داشته باشند.');const a=matches[0];seen.add(allocationSlotKey(a.location,a.batchId));verified.push({...actual,location:a.location});const rec=await record(a.batchId,'batch');if(![a.batchId,rec.data.code].includes(batchScanCode(actual.scannedCode)))fail('بارکد با بچ حواله منطبق نیست.');const q=String(actual.quantity)==='0'?0:scaled(actual.quantity);if(q!==scaled(a.quantity))differs=true;}if(differs){if(!notes)fail('شرح مغایرت دریافت را بنویسید.');put(r.id,'request',{...r.data,state:'line_discrepancy',reportedActuals:verified,discrepancyReportedBy:u.userId,discrepancyNotes:notes},r);flush();await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(id,'flow_'+mode,signature,u.userId,now),...checks,...stmts,db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,r.id,'line_receipt_discrepancy',signature,now)]);return json({saved:true,discrepancy:true});}}
 for(const a of r.data.allocations){const batchId=needed(a.batchId),q=scaled(a.quantity);guard('EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse=\'transit\' AND quantity>=?)',batchId,q);entry(batchId,'transit',-q);entry(batchId,'line',q);}
 if(r.data.requestedQuantity==null){
  put(r.id,'request',{...r.data,state:'issued',receivedBy:u.name,receivedAt:now,receivingNotes:notes},r);
 }else{
  const receivedQuantity=(r.data.receivedQuantity||0)+r.data.quantity;
  const remaining=Math.max(0,r.data.requestedQuantity-receivedQuantity);
  const delivery={quantity:r.data.quantity,originalQuantity:r.data.originalQuantity??r.data.quantity,allocations:r.data.allocations,reason:r.data.reason,issuedBy:r.data.issuedBy,issuedAt:r.data.issuedAt,receivedBy:u.name,receivedAt:now,receivingNotes:notes};
  put(r.id,'request',{...r.data,state:remaining?'pending':'issued',quantity:remaining||receivedQuantity,receivedQuantity,allocations:remaining?[]:r.data.allocations,deliveries:[...(r.data.deliveries||[]),delivery],receivedBy:u.name,receivedAt:now,receivingNotes:notes,reportedActuals:[],originalQuantity:null,discrepancyNotes:'',discrepancyAgreement:null},r);
 }
 }else if(mode==='supply'){
 fail('نیاز تأمین باید از کسری مواد برنامه تولید تأییدشده محاسبه شود.');
 const m=await get(needed(b.materialId),'material');guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='supply' AND json_extract(data,'$.materialId')=? AND json_extract(data,'$.state')='open')",m.id);put(id,'supply',{materialId:m.id,snapshot:m.data,quantity:scaled(b.quantity),notes:needed(b.notes,4000),state:'open',by:u.name});
 }else if(mode==='supply_close'){
 const r=await get(needed(b.supplyId),'supply');assigned(r,'owner');if(r.data.state!=='open')fail('درخواست تأمین بسته است.');put(r.id,'supply',{...r.data,state:'closed',result:needed(b.result,4000),closedBy:u.name},r);
 }else if(mode==='capacity'){
 const product=await record(needed(b.productId),'product');const small=Number(b.smallLabels);if(!Number.isInteger(small)||small<0||small>20)fail('تعداد برچسب کوچک صفر تا ۲۰ باشد.');const eid='capacity:'+product.id,raw:any=await db.prepare('SELECT * FROM flow_entities WHERE id=?').bind(eid).first(),old=raw?await get(eid,'capacity'):undefined;if(old&&b.revision!==old.revision)fail('تنظیمات تغییر کرده است.',409);put(eid,'capacity',{productId:product.id,smallLabels:small},old);
 }else if(mode==='plan'){
 if(b.confirmed!==true||trainingContext.getStore())fail('ثبت برنامه به تأیید صریح در اطلاعات شرکت نیاز دارد.',403);
 const planningSource=await routineSource();let preview:any;try{preview=await finishedPreview(b,planningSource);}catch(e){fail(e instanceof Error?e.message:'محاسبه برنامه معتبر نیست.');}
 if(!preview.feasible)fail(preview.reason);if(preview.previewKey!==b.previewKey)fail('ظرفیت یا کارسنجی تغییر کرده؛ محاسبه را تازه کنید.',409);
 guard("(SELECT COALESCE(SUM(revision),0) FROM flow_entities WHERE id<>'sourcing-lock')=?",planningSource.entities.filter((e:any)=>e.id!=='sourcing-lock').reduce((n:number,e:any)=>n+e.revision,0));guard("(SELECT COUNT(*) FROM flow_entities WHERE id<>'sourcing-lock')=?",planningSource.entities.filter((e:any)=>e.id!=='sourcing-lock').length);
 for(const mid of new Set(preview.work.flatMap((w:any)=>workMembers(w).map((m:any)=>m.id)))){const member=planningSource.members.find((m:any)=>m.id===mid);guard(...productionMemberGuard(member));}

 const approved=await get(needed(b.sourcingPlanId),'sourcing_plan');if(approved.data.state!=='released'||!approved.data.approvedBy||approved.data.productId!==b.productId)fail('برنامه تأییدشده مدیرعامل و تحویل‌شده به تولید را انتخاب کنید.');
 const product=await record(needed(b.productId),'product');const issue=productSerialIssue(product.data,'routine');if(issue)fail(issue);if(product.data.status!=='فعال')fail('محصول فعال نیست.');const labels=planningSource.entities.find((e:any)=>e.id==='capacity:'+product.id&&e.type==='capacity');const count=preview.count;if(!Number.isInteger(count)||count<1||count>100)fail('تعداد باید بین ۱ تا ۱۰۰ باشد.');const bom:any=await db.prepare('SELECT * FROM bom_versions WHERE product_id=? AND id=?').bind(product.id,approved.data.bom?.id||'').first();if(!bom)fail('ابتدا BOM تعریف کنید.');for(const l of JSON.parse(bom.lines)){const m=await get('material:'+l.partCode,'material');if(m.data.unit!==l.unit)fail('واحد BOM باید با شناسنامه ماده اولیه یکسان باشد.');}const form:any=await db.prepare('SELECT * FROM quality_templates WHERE product_id=? ORDER BY version DESC LIMIT 1').bind(product.id).first();if(!form)fail('ابتدا فرم کنترل کیفیت نهایی محصول را تعریف کنید.');
 const executed:any=await db.prepare("SELECT COALESCE(SUM(json_extract(data,'$.count')),0) AS n FROM flow_entities WHERE type='plan' AND json_extract(data,'$.sourcingPlanId')=?").bind(approved.id).first();if(executed.n+count>approved.data.count)fail('تعداد اجرا از تعداد مصوب باقی‌مانده بیشتر است.');guard("(SELECT COALESCE(SUM(json_extract(data,'$.count')),0) FROM flow_entities WHERE type='plan' AND json_extract(data,'$.sourcingPlanId')=?)=?",approved.id,executed.n);
 const day=b.day,{serials,serialGeneration}=await planSerials(db,product.id,product.data.code,day,count);
 const reason=text(b.reason||'');
 const version=preview.productVersion;if(!version?.id||!version.design)fail('نسخه معتبر محصول در پیش‌نمایش موجود نیست؛ دوباره محاسبه کنید.');const design=version.design,firmware=version.firmware||'',runData={serialGeneration,name:product.data.name,model:product.data.model,code:product.data.code,count,operator:u.name,jalaliDate:receiptDay(day).display,smallLabels:(labels?.data.smallLabels??0)};stmts.push(db.prepare('INSERT INTO serial_runs(id,product_id,actor,day,payload,created) VALUES(?,?,?,?,?,?)').bind(id,product.id,u.userId,day,JSON.stringify(runData),now));
 reportBody={...b,count,productVersion:version};reportExtra=[{label:'کارسنجی',value:planningSource.entities.find((e:any)=>e.id===b.routeId).data.name+' · نسخه '+planningSource.entities.find((e:any)=>e.id===b.routeId).data.version},{label:'نسخه طراحی محصول',value:version.design},{label:'نسخه نرم‌افزار',value:version.firmware||'ثبت نشده'},{label:'شروع اعمال نسخه',value:version.effectiveFrom},{label:'نفرساعت استاندارد',value:String(preview.personHours)},{label:'برنامه افراد',value:preview.work.map((w:any)=>w.memberName+' · '+w.day+' · '+w.count+' عدد').join('؛ ')},{label:'سریال‌های تخصیص‌یافته',value:serials.join('، ')},{label:'نسخه BOM',value:String(bom.version)}];
 put(id,'plan',{sourcingPlanId:approved.id,productId:product.id,count,day,bomId:bom.id,templateId:form.id,smallLabels:(labels?.data.smallLabels??0),reason,by:u.name,routeId:b.routeId,routeRevision:preview.routeRevision,route:planningSource.entities.find((e:any)=>e.id===b.routeId).data,method:b.method,days:b.days,start:b.start,end:b.end,memberIds:b.memberIds,schedule:preview.work,personHours:preview.personHours,scheduledHours:preview.scheduledHours,people:preview.people,productVersion:version,previewKey:preview.previewKey});
 const assignments=preview.work.filter((w:any)=>w.stage===planningSource.entities.find((e:any)=>e.id===b.routeId).data.steps.length-1).flatMap((w:any)=>Array.from({length:w.count},()=>w));
 for(const [index,serial] of serials.entries()){const assigned=assignments[index],did='device:'+serial;stmts.push(db.prepare('INSERT INTO serial_reservations(serial,run_id,product_id) VALUES(?,?,?)').bind(serial,id,product.id),db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)").bind(did,JSON.stringify({product:product.id,productName:product.data.name,productCode:product.data.code,warrantyMonths:productWarrantyMonths(product.data),warrantyBasis:productProductionMode(product.data)==='project'?'project':'product',code:serial,model:product.data.model,design,firmware,productVersionId:version.id,productVersionEffectiveFrom:version.effectiveFrom,date:day}),now));put(did,'build',{deviceId:did,planId:id,bomId:bom.id,templateId:form.id,state:'planned',assembler:assigned.memberName,assemblerId:assigned.memberId,assemblyCrew:workMembers(assigned),plannedDay:assigned.day,materials:[],bomSnapshot:JSON.parse(bom.lines),workflowVersion:b.custodyModel==='worker'?3:2});}

 if(b.custodyModel==='worker'){const warehouse=planningSource.entities.find((e:any)=>e.id===b.sourceWarehouseId&&e.type==='material_warehouse'&&e.data.active&&e.data.warehouseType==='storage');if(!warehouse)fail('انبار مرکزی تأمین‌کننده را انتخاب کنید.');const upcoming=planningSource.entities.concat(assignments.map((assigned:any,index:number)=>({id:'device:'+serials[index],type:'build',data:{workflowVersion:3,assemblerId:assigned.memberId,bomSnapshot:JSON.parse(bom.lines)}})));for(const line of lineMaterialDemand(upcoming,planningSource.balances,planningSource.records))put('finished-demand:'+id+':'+line.materialId,'request',{materialId:line.materialId,quantity:line.quantity,state:'line_review',finishedPlanId:id,warehouseId:warehouse.id,requestedBy:u.name,notes:'کسری مواد برنامه تولید محصول نهایی و تکمیل ذخیره کارگر',history:[]});}
 }else if(mode==='assign'){
 const assembler=needed(b.assembler),reason=text(b.reason||'');for(const did of arr(b.deviceIds,100)){const build=await get(did,'build');if(build.data.assemblerId)fail('تخصیص این سریال از برنامه و کارسنجی ثبت شده است؛ تغییر نام آزاد مجاز نیست.');if(build.data.state!=='planned')fail('تخصیص پس از ثبت مصرف قابل تغییر نیست.');if(build.data.assembler&&!reason)fail('علت تغییر مونتاژکار لازم است.');put(did,'build',{...build.data,assembler},build);put(id+':'+did,'assignment',{deviceId:did,from:build.data.assembler,to:assembler,reason,by:u.name});}
 }else if(mode==='prepare'||mode==='build'){
 const build=await get(needed(b.deviceId),'build');if(build.data.workflowVersion===4)fail('قطعات و تسویه این سریال در پرونده اجرای پروژه ثبت می‌شود.');if(!build.data.assembler||!(mode==='prepare'?['planned','prepared'].includes(build.data.state):build.data.workflowVersion>=2?build.data.state==='prepared':build.data.state==='planned'))fail('وضعیت سریال برای این مرحله معتبر نیست.');
 if(mode==='build'&&build.data.workflowVersion>=2&&build.data.latestQc?.verdict!=='pass')fail('ابتدا کنترل کیفیت نهایی را با موفقیت ثبت کنید.');
 if(mode==='build'&&build.data.workflowVersion>=2&&JSON.stringify(Array.isArray(b.allocations)?b.allocations.map((a:any)=>({batchId:a.batchId,quantity:String(Number(a.quantity))})):[])!==JSON.stringify(build.data.materials.filter((m:any)=>m.quantity>0).map((m:any)=>({batchId:m.batchId,quantity:String(m.quantity/1000)}))))fail('مصرف نهایی باید همان بچ‌های بررسی‌شده باشد؛ برای تغییر ابتدا مواد را ویرایش و آزمون را تکرار کنید.');const custodyWarehouse=build.data.workflowVersion===3?workerStock(build.data.assemblerId):'line';const bom:any=await db.prepare('SELECT * FROM bom_versions WHERE id=?').bind(build.data.bomId).first();const lines=JSON.parse(bom.lines),allocations=arr(b.allocations,400),totals:Record<string,number>={},materials:any[]=[],notes=text(b.notes||'');const seen=new Set();
 for(const a of allocations){const batch=await record(needed(a.batchId),'batch'),r=await get(batch.id,'receipt'),q=scaled(a.quantity);if(seen.has(batch.id))fail('بچ مصرفی تکراری است.');seen.add(batch.id);if(batch.data.status!=='تأیید'||r.data.expiry&&r.data.expiry<tehranDay())fail('بچ مصرفی تأییدشده و معتبر نیست.');const l=lines.find((l:any)=>l.partCode===batch.data.partCode&&l.unit===batch.data.unit);if(!l)fail('قطعه خارج از BOM است.');totals[l.partCode]=(totals[l.partCode]||0)+q;if(mode==='build'&&build.data.workflowVersion!==3)entry(batch.id,'line',-q);else guard("EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse=? AND quantity>=?)",batch.id,custodyWarehouse,q);materials.push({batchId:batch.id,partCode:l.partCode,quantity:q});if(mode==='build'&&build.data.workflowVersion!==3)event(build.id,'مصرف قطعه',{batch:batch.id,quantity:String(q/1000),operator:build.data.assembler,productionOrder:build.id,notes:'ثبت مصرف واقعی در برگ تولید'});}
 if(mode==='prepare'){
 const expected:Record<string,number>={};for(const l of lines){let remaining=scaled(l.quantity);const candidates=(await db.prepare("SELECT f.id,f.data,i.quantity FROM flow_entities f JOIN inventory_balances i ON i.item_id=f.id AND i.warehouse=? JOIN records r ON r.id=f.id WHERE f.type='receipt' AND json_extract(r.payload,'$.partCode')=? AND json_extract(r.payload,'$.status')='تأیید' AND i.quantity>0 ORDER BY json_extract(f.data,'$.day'),f.created,f.id").bind(custodyWarehouse,l.partCode).all()).results;for(const c of candidates as any[]){const receipt=JSON.parse(c.data);if(receipt.expiry&&receipt.expiry<tehranDay())continue;const q=Math.min(remaining,c.quantity);if(q)expected[c.id]=q;remaining-=q;if(!remaining)break;}}
 const actual=Object.fromEntries(materials.map(m=>[m.batchId,m.quantity]));if(JSON.stringify(Object.entries(actual).sort())!==JSON.stringify(Object.entries(expected).sort())&&!notes)fail('برای تغییر بچ قدیمی‌تر پیشنهادی یا مقدار BOM، توضیح فنی بنویسید.');
 }
 if(lines.some((l:any)=>!totals[l.partCode]))fail('همه قطعات BOM را مشخص کنید.');if(lines.some((l:any)=>totals[l.partCode]!==scaled(l.quantity))&&!notes)fail('تفاوت مصرف واقعی با BOM به توضیح نیاز دارد.');put(build.id,'build',{...build.data,state:mode==='prepare'?'prepared':'assembled',materials,notes,...(mode==='prepare'?{latestQc:null}:{builtAt:now,builtBy:u.name})},build);if(mode==='build'){const equipment=await productionAssetUsage({assetIds:Array.isArray(b.assetIds)?b.assetIds:[],partId:bom.product_id,quantity:1,operationId:id,actor:u.userId,name:u.name,now});checks.push(...equipment.guards);stmts.push(...equipment.writes);}
 if(mode==='build')event(build.id,'مونتاژ',{operator:build.data.assembler,notes});
 }else if(mode==='reject'){
 const batch=await record(needed(b.batchId),'batch');await get(batch.id,'receipt');const quantity=scaled(b.quantity),reason=needed(b.reason,4000);entry(batch.id,'line',-quantity);entry(batch.id,'nonconforming',quantity);put(id,'repair',{kind:'line_reject',batchId:batch.id,quantity,reason,by:u.name});
 }else if(mode==='repair'){
 const build=await get(needed(b.deviceId),'build');if(build.data.workflowVersion===4)fail('اصلاح مواد پروژه از پرونده اجرای پروژه انجام می‌شود.');if(build.data.workflowVersion===3&&build.data.lineReceived)fail('محصول تحویل انبار شده است؛ اصلاح نیازمند پرونده برگشت است.');if(!['prepared','assembled'].includes(build.data.state))fail('ابتدا بچ‌های مصرفی را ثبت کنید.');const oldBatch=needed(b.oldBatchId),replacement=await record(needed(b.newBatchId),'batch'),r=await get(replacement.id,'receipt'),quantity=scaled(b.quantity),reason=needed(b.reason,4000),cause=needed(b.cause,40);if(!['part','assembly','design','test','unknown'].includes(cause))fail('علت معتبر نیست.');const old=build.data.materials.find((m:any)=>m.batchId===oldBatch);if(!old||old.quantity<quantity||old.partCode!==replacement.data.partCode||replacement.data.status!=='تأیید'||r.data.expiry&&r.data.expiry<tehranDay())fail('قطعه جایگزین یا تعداد خروج معتبر نیست.');entry(oldBatch,'nonconforming',quantity);if(build.data.workflowVersion===3)entry(oldBatch,workerStock(build.data.assemblerId),-quantity);else if(build.data.state==='prepared')entry(oldBatch,'line',-quantity);else entry(replacement.id,'line',-quantity);
 const materials=build.data.materials.map((m:any)=>({...m,quantity:m.quantity-(m.batchId===oldBatch?quantity:0)}));const matching=materials.find((m:any)=>m.batchId===replacement.id);if(matching)matching.quantity+=quantity;else materials.push({batchId:replacement.id,partCode:old.partCode,quantity});put(build.id,'build',{...build.data,materials,latestQc:null,repairAt:now},build);put(id,'repair',{deviceId:build.id,oldBatchId:oldBatch,newBatchId:replacement.id,quantity,reason,cause,assembler:build.data.assembler,by:u.name});event(build.id,'تعویض قطعه',{batch:oldBatch,replacement:replacement.id,quantity:String(quantity/1000),notes:reason,cause});
 }else if(mode==='print'){
 const p=await get(needed(b.planId),'plan');put(id,'print',{planId:p.id,by:u.name,notes:text(b.notes||'')});
 }
 const formStatements=await captureForm(id,'flow.'+mode,reportBody,u,reportProduct,reportCriteria,reportExtra);
 flush();await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(id,'flow_'+mode,signature,u.userId,now),...(helper?.commit||[]),...checks,...await annualCountMovementStatements(db,id,b,countMovements),...stmts,...holdChecks(db,id,touchedStock),...formStatements,db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,id,'flow_'+mode,mode==='material'?JSON.stringify({...b,materialId:materialResult.materialId}):signature,now)]);
 if(mode==='period_opening'&&!materialResult.queuedForQuality)return json({saved:true});
 try{await syncMaterialTasks();}catch{return json({saved:true,...materialResult,reportId:formStatements.length?id:undefined,followupPending:true});}
 await drainAccountingQueue().catch(()=>{});return json({saved:true,...materialResult,reportId:formStatements.length?id:undefined});
 }catch(e){const denial=accessResponse(e);if(denial)return denial;const s=String(e);return Response.json({error:/constraint|SQLITE|D1|Database/i.test(s)?'اطلاعات هم‌زمان تغییر کرده، محل اشغال است یا موجودی کافی نیست؛ هیچ تغییری ثبت نشد. تازه‌سازی کنید.':e instanceof Error?e.message:'ثبت انجام نشد.'},{status:/constraint|SQLITE/i.test(s)?409:400});}}

// The same predicates run again inside the delete transaction.
const unusedMaterial=(retirePhotos:boolean)=>`
 NOT EXISTS (SELECT 1 FROM flow_entities related, json_tree(related.data) field
  WHERE related.id<>flow_entities.id AND field.type='text'
  ${retirePhotos?"AND NOT (related.type='material_photo' AND coalesce(json_extract(related.data,'$.materialId'),'')=flow_entities.id)":""}
  AND (field.value=flow_entities.id OR (field.value=json_extract(flow_entities.data,'$.code')
   AND (lower(field.key) LIKE '%part%code%' OR lower(field.key) LIKE '%material%code%' OR lower(field.path) LIKE '%part%codes%' OR lower(field.path) LIKE '%material%codes%'))))
 AND NOT EXISTS (SELECT 1 FROM records record, json_tree(record.payload) field
  WHERE field.type='text' AND (field.value=flow_entities.id OR
   (field.value=json_extract(flow_entities.data,'$.code') AND lower(field.key) IN ('partcode','materialcode','part_code','material_code'))))
 AND NOT EXISTS (SELECT 1 FROM bom_versions bom, json_each(bom.lines) line
  WHERE json_extract(line.value,'$.partCode')=json_extract(flow_entities.data,'$.code'))
 AND NOT EXISTS (SELECT 1 FROM inventory_batches WHERE part_code=json_extract(flow_entities.data,'$.code'))
`;

export async function DELETE(request:Request){
 try{
  checkOrigin(request);
  const actor=await requireCatalogDeletionAdmin();
  const body=JSON.parse(new TextDecoder().decode(await boundedBody(request,4096)));
  if(!body||typeof body.materialId!=='string'||!body.materialId||body.materialId.length>200||!Number.isSafeInteger(body.revision)||body.revision<1||body.confirmed!==true)
   throw new AccessError('شناسه، نسخهٔ شناسنامه و تأیید حذف لازم است.',400);
  const db=storage();
  const current=await db.prepare("SELECT data,revision FROM flow_entities WHERE id=? AND type='material'").bind(body.materialId).first<{data:string;revision:number}>();
  if(!current)throw new AccessError('شناسنامهٔ کالا پیدا نشد.',404);
  if(current.revision!==body.revision)throw new AccessError('شناسنامه تغییر کرده است؛ صفحه را تازه کنید.',409);
  const auditId=crypto.randomUUID(),now=new Date().toISOString();
  let condition="id=? AND type='material' AND revision=? AND "+unusedMaterial(body.duplicate!==undefined);
  const args:unknown[]=[body.materialId,body.revision];
  const duplicate=body.duplicate;
  if(duplicate!==undefined){
   if(!actor.isAdmin||actor.rolePreview||actor.profileReview)throw new AccessError('فقط در حساب اصلی مدیر امکان حذف مورد تکراری وجود دارد.',403);
   const item=JSON.parse(current.data);
   if(!duplicate||typeof duplicate.peerId!=='string'||duplicate.peerId===body.materialId||
      !item.code||duplicate.code!==item.code||item.deletedAt||!Number.isSafeInteger(duplicate.photos)||
      !Number.isSafeInteger(duplicate.locations)||!Number.isSafeInteger(duplicate.peerRevision))
    throw new AccessError('کد تأیید یا اطلاعات ردیف معتبر نیست.',400);
   const peer=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='material' AND revision=?")
    .bind(duplicate.peerId,duplicate.peerRevision).first<{data:string}>();
   const other=peer&&JSON.parse(peer.data);
   if(!other||other.deletedAt||!((materialNameKey(item.name)&&materialNameKey(item.name)===materialNameKey(other.name))||
      (accountKey(item.accountingCode)&&accountKey(item.accountingCode)===accountKey(other.accountingCode))))
    throw new AccessError('ردیف مشابه فعال پیدا نشد یا تغییر کرده است. فهرست را دوباره بررسی کنید.',409);
   // Only the passport's own photos may be retired. All other references retain the ordinary guard.
   condition+=`
    AND data=? AND EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='material' AND revision=? AND data=?)
    AND (SELECT count(*) FROM flow_entities photo WHERE photo.type='material_photo'
     AND json_extract(photo.data,'$.materialId')=flow_entities.id AND json_extract(photo.data,'$.active')=1)=?
    AND (SELECT count(*) FROM json_each(flow_entities.data,'$.defaultLocations') WHERE trim(value)<>'')=?`;
   args.push(current.data,duplicate.peerId,duplicate.peerRevision,peer!.data,duplicate.photos,duplicate.locations);
  }
  // The audit row authorizes the following statements in the same atomic batch only.
  const statements=[
   db.prepare("INSERT INTO access_audit(id,actor,target,action,before,after,at) SELECT ?,?,id,'delete_material',data,?,? FROM flow_entities WHERE "+condition)
    .bind(auditId,actor.userId,JSON.stringify(duplicate?{duplicateOf:duplicate.peerId,photos:duplicate.photos,locations:duplicate.locations}:{}),now,...args),
   db.prepare("DELETE FROM flow_entities WHERE id=? AND type='material' AND revision=? AND EXISTS(SELECT 1 FROM access_audit WHERE id=? AND target=flow_entities.id)")
    .bind(body.materialId,body.revision,auditId)
  ];
  if(duplicate)statements.push(db.prepare(`UPDATE flow_entities SET revision=revision+1,updated=?,
    data=json_set(data,'$.active',json('false'),'$.removedAt',?,'$.removedBy',?)
    WHERE type='material_photo' AND json_extract(data,'$.materialId')=? AND json_extract(data,'$.active')=1
    AND EXISTS(SELECT 1 FROM access_audit WHERE id=?)`).bind(now,now,actor.userId,body.materialId,auditId));
  const results=await db.batch(statements);
  if(!results[1].meta.changes)throw new AccessError('حذف ممکن نیست. سوابق، موجودی، فهرست مواد یا پیوست وجود دارد یا اطلاعات تغییر کرده است.',409);
  invalidateMaterialReports(db);
  return json({deleted:true,id:body.materialId});
 }catch(error){
  return accessResponse(error)||Response.json({error:'حذف کالا انجام نشد.'},{status:503});
 }
}

export const GET=withServiceRolePreview(previewGET);
export const POST=withServiceRolePreview(previewPOST);
