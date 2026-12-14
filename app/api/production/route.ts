import {assistantExecution} from '@/lib/warehouse-assistance';
import {acceptsStock,materialCategory} from '@/lib/warehouse-receipt-policy';
import {openingControlId} from '@/lib/opening-stock-control';
import {batchScanCode} from '@/lib/batch-qr';
import {incomingQcCode} from '@/lib/incoming-qc-contract';
import {suggestBatchNumber,BATCH_SCHEME} from '@/lib/batch-number';
import {reservedBatchCodes} from '@/lib/batch-code-reservations';
import {drainAccountingQueue} from '@/lib/accounting';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {syncMaterialTasks} from '@/lib/material-tasks';
import {receiptWarehouse,canReceiveWarehouse,warehouseDirectory,warehouseMember} from '@/lib/material-warehouses';
import {captureForm} from '@/lib/form-control';
import {assertWarehouseNotCounting} from '@/lib/stocktake-lock';
import {tehranDay} from '@/lib/serials';
import {warehouseAccess} from '@/lib/material-flow';
import {storage} from '@/lib/storage';
import {holdChecks,supplyLock} from '@/lib/sourcing';
import {requireAccess,can,checkOrigin,AccessError,accessResponse} from '@/lib/authorization';
import {warehouses,scaled,validateBom,type BomLine} from '@/lib/production';
const fail=(message:string,status=400):never=>{throw new AccessError(message,status)};
const uuid=(v:unknown)=>{if(typeof v!=='string'||! /^[a-f0-9-]{36}$/i.test(v))fail('شناسه درخواست معتبر نیست.');return v as string;};
const str=(v:unknown,max=4000)=>{if(typeof v!=='string'||v.length>max)fail('متن معتبر نیست.');return v as string;};
const respond=(v:unknown)=>Response.json(v,{headers:{'Cache-Control':'no-store'}});
async function openingControl(db:D1Database){
 const row=await db.prepare("SELECT data,revision FROM flow_entities WHERE id=? AND type='opening_stock_control'").bind(openingControlId).first<{data:string;revision:number}>();
 const data=row?JSON.parse(row.data):{};
 return {open:data.open===true,labelsOpen:data.labelsOpen===true,revision:row?.revision||0};
}
const canManageOpening=(u:Awaited<ReturnType<typeof requireAccess>>)=>u.isAdmin&&!u.profileReview&&!u.rolePreview;
type OpeningWarehouse=Awaited<ReturnType<typeof warehouseDirectory>>[number];
async function openingLocations(db:D1Database,material:{id:string;data:string},warehouses:OpeningWarehouse[]){
 const defaults=JSON.parse(material.data).defaultLocations||{};
 const allowed=new Map(warehouses.map(w=>[w.id,w.data.name]));
 const rows=(await db.prepare(`SELECT s.location,json_extract(r.data,'$.warehouseId') AS warehouseId FROM flow_slots s
  JOIN flow_entities r ON r.id=s.batch_id WHERE r.type='receipt' AND s.quantity>0 AND json_extract(r.data,'$.materialId')=?`)
  .bind(material.id).all<{location:string;warehouseId:string}>()).results;
 const locations=new Map<string,{warehouseId:string;warehouseName:string;location:string}>();
 function add(warehouseId:string,location:unknown){
  const warehouseName=allowed.get(warehouseId);
  if(warehouseName&&typeof location==='string'&&location)locations.set(JSON.stringify([warehouseId,location]),{warehouseId,warehouseName,location});
 }
 for(const [id,location] of Object.entries(defaults))add(id,location);
 for(const row of rows){
  const split=row.location.indexOf('|');
  add(split<0?row.warehouseId:row.location.slice(0,split),split<0?row.location:row.location.slice(split+1));
 }
 return [...locations.values()].sort((a,b)=>a.warehouseName.localeCompare(b.warehouseName,'fa')||a.location.localeCompare(b.location,'fa'));
}
const activeSupplier="type='supplier' AND COALESCE(json_extract(data,'$.active'),1)<>0 AND COALESCE(json_extract(data,'$.deletedAt'),'')=''";
async function previewGET(request?:Request){try{const u=await requireAccess();const db=storage();const production=can(u,'event','read')&&can(u,'device','read')&&can(u,'batch','read');const stock=can(u,'batch','read');const product=can(u,'product','read');if(!stock&&!product)fail('دسترسی مشاهده ندارید.',403);
 const boms=product?(await db.prepare('SELECT * FROM bom_versions ORDER BY created DESC, version DESC').all()).results:[];
 const effectiveBoms=product?(await db.prepare("SELECT data FROM flow_entities WHERE type='bom_effectivity' AND id LIKE 'bom-effective:%'").all()).results.map((r:any)=>JSON.parse(r.data)):[];
 const balances=stock?(await db.prepare("SELECT b.*,r.kind,r.payload FROM inventory_balances b JOIN records r ON r.id=b.item_id WHERE r.kind='batch' OR ?=1").bind(production?1:0).all()).results:[];
 const materialCatalog=product?(await db.prepare("SELECT * FROM flow_entities WHERE type='material' ORDER BY id").all()).results.map((m:any)=>({...m,data:JSON.parse(m.data)})):[];
 const physicalWarehouses=(await warehouseDirectory()).filter(w=>u.isAdmin||warehouseMember(u,w,'inventory'));
 const receiving=physicalWarehouses.filter(w=>canReceiveWarehouse(u,w)),receivingIds=receiving.map(w=>w.id);
 const url=request?new URL(request.url):null,query=url?.searchParams;
 const materialId=query?.get('openingMaterial');
 const scan=query?.get('openingScan');
 if(materialId||scan!==null&&scan!==undefined){
  if(!receivingIds.length)fail('دسترسی موجودی آغازین ندارید.',403);
  if(materialId){
   const material=await db.prepare("SELECT id,data FROM flow_entities WHERE id=? AND type='material'").bind(materialId).first<{id:string;data:string}>();
   if(!material)throw new AccessError('کالا پیدا نشد.',404);
   return respond({locations:await openingLocations(db,material,receiving.filter(w=>acceptsStock(w.data,materialCategory(JSON.parse(material.data)))))});
  }
  const code=typeof scan==='string'&&url&&incomingQcCode(scan,url.origin)||batchScanCode(scan);
  if(!code)fail('کد روی لیبل را وارد کنید.');
  const rows=(await db.prepare(`SELECT b.id,b.payload,r.data AS receipt,r.revision FROM records b LEFT JOIN flow_entities r ON r.id=b.id AND r.type='receipt'
   WHERE b.kind='batch' AND json_extract(b.payload,'$.code')=? AND
   (json_extract(b.payload,'$.openingLabel')=1 OR json_extract(r.data,'$.origin')='legacy_opening')
   AND COALESCE(json_extract(r.data,'$.warehouseId'),json_extract(b.payload,'$.warehouseId')) IN (SELECT value FROM json_each(?)) LIMIT 2`)
   .bind(code,JSON.stringify(receivingIds)).all<any>()).results;
  if(rows.length!==1)fail('بچ آغازین در انبارهای مجاز پیدا نشد.',404);
  const row=rows[0],batch=JSON.parse(row.payload),receipt=row.receipt?JSON.parse(row.receipt):null;
  return respond({batch:{id:row.id,code:batch.code,name:batch.part,unit:batch.unit,warehouseId:batch.warehouseId,location:batch.openingLocation||'',supplierId:batch.supplierId||'',supplier:batch.supplier||'',quantity:receipt?.quantity??null,revision:row.revision,editable:!receipt||['pending_qc','awaiting_qc_template'].includes(receipt.state)&&!receipt.qcStartedAt}});
 }
 const opening=await openingControl(db);
 const openingReceipts=receivingIds.length?(await db.prepare(`SELECT id,revision,json_extract(data,'$.quantity') AS quantity,json_extract(data,'$.warehouseId') AS warehouseId
  FROM flow_entities WHERE type='receipt' AND json_extract(data,'$.origin')='legacy_opening'
  AND json_extract(data,'$.state') IN ('awaiting_qc_template','pending_qc') AND json_extract(data,'$.qcStartedAt') IS NULL
  AND json_extract(data,'$.warehouseId') IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(receivingIds)).all()).results:[];
 const openingHistory=canManageOpening(u)?(await db.prepare(`SELECT a.id,a.target AS batchId,a.actor,a.at,a.after,
  json_extract(r.payload,'$.code') AS code,json_extract(r.payload,'$.part') AS name,json_extract(r.payload,'$.unit') AS unit
  FROM access_audit a LEFT JOIN records r ON r.id=a.target WHERE a.action='opening_stock_quantity'
  ORDER BY a.at DESC,a.id DESC LIMIT 30`).all<any>()).results.map(({after,...row})=>({...row,...JSON.parse(after)})):[];
 const openingMaterials=receivingIds.length?(await db.prepare(`SELECT id,json_extract(data,'$.stockCategory') AS stockCategory,json_extract(data,'$.kind') AS kind,json_extract(data,'$.code') AS code,json_extract(data,'$.name') AS name,json_extract(data,'$.unit') AS unit
  FROM flow_entities WHERE type='material' ORDER BY code`).all()).results:[];
 const setupView=query?.get('view')==='opening';
 const openingLabels=setupView&&receivingIds.length?(await db.prepare(`SELECT b.id,json_extract(b.payload,'$.code') code,json_extract(b.payload,'$.part') name,
  json_extract(b.payload,'$.openingLocation') location,json_extract(b.payload,'$.warehouseId') warehouseId,
  json_extract(r.data,'$.quantity') quantity FROM records b LEFT JOIN flow_entities r ON r.id=b.id AND r.type='receipt'
  WHERE b.kind='batch' AND json_extract(b.payload,'$.openingLabel')=1
  AND json_extract(b.payload,'$.warehouseId') IN (SELECT value FROM json_each(?)) ORDER BY b.created DESC,b.id DESC LIMIT 40`)
  .bind(JSON.stringify(receivingIds)).all()).results:[];
 const openingSuppliers=setupView&&receivingIds.length?(await db.prepare("SELECT id,json_extract(data,'$.name') name,json_extract(data,'$.route') route FROM flow_entities WHERE "+activeSupplier+" ORDER BY name,id").all()).results:[];
 return respond({opening,openingReceipts,openingHistory,openingMaterials,openingLabels,openingSuppliers,canManageOpening:canManageOpening(u),effectiveBoms,physicalWarehouses:physicalWarehouses.map(w=>({id:w.id,name:w.data.name,data:{name:w.data.name,active:w.data.active,stockCategories:w.data.stockCategories},active:w.data.active,canReceive:canReceiveWarehouse(u,w),receiptQuarantine:w.receiptQuarantine,receiptQcMembers:w.receiptQcMembers})),warehouses,materialCatalog,boms,balances,initialized:stock?(await db.prepare('SELECT * FROM inventory_batches').all()).results:[],orders:production?(await db.prepare('SELECT o.*,r.created AS transferred FROM production_orders o LEFT JOIN production_receipts r ON r.order_id=o.id ORDER BY o.created DESC').all()).results:[],materials:production?(await db.prepare('SELECT * FROM production_materials').all()).results:[],operations:u.isAdmin?(await db.prepare('SELECT * FROM inventory_operations ORDER BY created DESC LIMIT 100').all()).results:[]});
 }catch(e){return accessResponse(e)||Response.json({error:'دریافت تولید و موجودی ممکن نشد.'},{status:503});}}
async function previewPOST(request:Request){try{checkOrigin(request);const helper=assistantExecution(request),u=helper?.actor??await requireAccess();const body=await request.json() as any;
 if(helper&&(body.mode!=='opening_labels'||!Array.isArray(body.locations)||body.locations.some((l:any)=>l.warehouseId!==helper.warehouseId)))fail('دسترسی ندارید.',403);
 const db=storage(),now=new Date().toISOString();const mode=body.mode;
 const productionWrite=u.isAdmin||(can(u,'event','write')&&can(u,'device','read')&&can(u,'batch','read')&&can(u,'product','read')&&u.permissions.eventStages.includes('مونتاژ'));
 if(mode==='bom'){if(!can(u,'product','write'))fail('دسترسی ویرایش محصول ندارید.',403);const id=uuid(body.id),productId=str(body.productId,200),submitted=Array.isArray(body.lines)?body.lines.map((l:any)=>({...l,name:typeof l?.name==='string'&&l.name.trim()?l.name:'کالا',unit:typeof l?.unit==='string'&&l.unit?l.unit:'عدد'})):body.lines,validated=validateBom(submitted),lines:BomLine[]=[];for(const l of validated){const m:any=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='material'").bind('material:'+l.partCode).first();if(!m)fail('قطعه با کد '+l.partCode+' در شناسنامهٔ مواد اولیه یافت نشد. ابتدا شناسنامهٔ کالا را تکمیل کنید.');const passport=JSON.parse(m.data);lines.push({...l,name:passport.name,unit:passport.unit});}
 const product:any=await db.prepare("SELECT payload FROM records WHERE id=? AND kind='product'").bind(productId).first();if(!product)fail('محصول پیدا نشد.');const old:any=await db.prepare('SELECT * FROM bom_versions WHERE id=?').bind(id).first();if(old){if(old.product_id!==productId||old.lines!==JSON.stringify(lines))fail('شناسه درخواست تکراری است.',409);return respond({saved:true});}const max:any=await db.prepare('SELECT COALESCE(MAX(version),0) AS n FROM bom_versions WHERE product_id=?').bind(productId).first();if(body.previousVersion!==max.n)fail('نسخه BOM تغییر کرده است؛ تازه‌سازی کنید.',409);
 const formStatements=await captureForm(id,'production.bom',{...body,lines},u,productId);
 const materialGuard=db.prepare(`
  INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
  SELECT ?,'bom_catalog_check','{}',?,?,CASE WHEN NOT EXISTS (
   SELECT 1 FROM json_each(?) line WHERE NOT EXISTS (
    SELECT 1 FROM flow_entities material WHERE material.id='material:'||json_extract(line.value,'$.partCode')
    AND material.type='material' AND json_extract(material.data,'$.name')=json_extract(line.value,'$.name')
    AND json_extract(material.data,'$.unit')=json_extract(line.value,'$.unit')
   )
  ) THEN 1 ELSE 0 END
 `).bind(crypto.randomUUID(),u.userId,now,JSON.stringify(lines));
 await db.batch([materialGuard,...formStatements,db.prepare('INSERT INTO bom_versions(id,product_id,version,lines,created,actor) VALUES(?,?,?,?,?,?)').bind(id,productId,max.n+1,JSON.stringify(lines),now,u.userId),db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,productId,'save_bom',JSON.stringify({id,lines,version:max.n+1}),now)]);
 await drainAccountingQueue().catch(()=>{});return respond({saved:true});}
 if(['order','finish'].includes(mode)&&!productionWrite)fail('دسترسی ثبت تولید ندارید.',403);if(mode==='move'&&!can(u,'batch','write'))fail('دسترسی ثبت انبار ندارید.',403);
 const id=uuid(body.id);const signature=JSON.stringify(body);
 const prior:any=await db.prepare('SELECT payload,actor FROM inventory_operations WHERE id=?').bind(id).first();if(prior){if(prior.payload!==signature||prior.actor!==u.userId)fail('این شناسه برای درخواست دیگری استفاده شده است.',409);const savedOpening=mode==='opening'?await db.prepare("SELECT id AS batchId FROM flow_entities WHERE type='receipt' AND json_extract(data,'$.openingOperationId')=?").bind(id).first<{batchId:string}>():null;
 const savedLabels=mode==='opening_labels'?await db.prepare("SELECT after FROM access_audit WHERE target=? AND action='production_opening_labels' AND actor=?").bind(id,u.userId).first<{after:string}>():null;
 return respond({saved:true,repeated:true,...savedOpening,...(savedLabels?JSON.parse(savedLabels.after):{})});}
 let result:Record<string,unknown>={};
 const sourcingChecks=await supplyLock(db,id);
 const statements:D1PreparedStatement[]=[];const guards:string[]=[];const params:any[]=[];const guardChecks:D1PreparedStatement[]=[];
 const guardRecord=(r:any)=>{if(params.length+2>75){guardChecks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+guards.join(' AND ')+' THEN 1 ELSE 0 END WHERE id=?').bind(...params,id));guards.length=0;params.length=0;}guards.push('EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)');params.push(r.id,r.payload);};
 const record=async(id:string,kind:string)=>{const r:any=await db.prepare('SELECT * FROM records WHERE id=? AND kind=?').bind(id,kind).first();if(!r)fail('رکورد مرتبط پیدا نشد.');guardRecord(r);return {...r,data:JSON.parse(r.payload)};};
 const touchedStock:string[]=[];
 const entry=(item:string,warehouse:string,delta:number)=>{touchedStock.push(item);const balanceId=item+'@'+warehouse;statements.push(db.prepare('INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,?,0) ON CONFLICT(id) DO NOTHING').bind(balanceId,item,warehouse),db.prepare('UPDATE inventory_balances SET quantity=quantity+? WHERE id=?').bind(delta,balanceId),db.prepare('INSERT INTO inventory_entries(id,operation_id,item_id,warehouse,delta) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),id,item,warehouse,delta));};
 async function requireOpeningWindow(warehouseId:string){
  const control=await openingControl(db);
  if(!control.open)fail('ثبت و اصلاح موجودی آغازین بسته است. مدیر سامانه باید آن را باز کند.',409);
  await assertWarehouseNotCounting(db,warehouseId);
  guards.push("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=? AND json_extract(data,'$.open')=1)");
  params.push(openingControlId,control.revision);
  guards.push("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='inventory_count' AND json_extract(data,'$.kind')='annual' AND json_extract(data,'$.warehouseId')=? AND json_extract(data,'$.state') IN ('counting','review','awaiting_reopen'))");
  params.push(warehouseId);
 }
 if(mode==='opening_control'){
  if(!canManageOpening(u))fail('باز و بسته کردن ثبت موجودی آغازین فقط در اختیار مدیر سامانه است.',403);
  if(body.confirmed!==true||typeof body.open!=='boolean')fail('وضعیت ثبت موجودی آغازین را تأیید کنید.');
  const current=await openingControl(db);
  if(body.stage!==undefined&&body.stage!=='labels')fail('مرحلهٔ استقرار معتبر نیست.');
  if(body.revision!==current.revision)fail('وضعیت ثبت موجودی آغازین تغییر کرده است؛ صفحه را تازه کنید.',409);
  guards.push('COALESCE((SELECT revision FROM flow_entities WHERE id=?),0)=?');
  params.push(openingControlId,current.revision);
  statements.push(db.prepare(`INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'opening_stock_control',?,1,?,?)
    ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=flow_entities.revision+1,updated=excluded.updated`)
   .bind(openingControlId,JSON.stringify({open:body.stage==='labels'?current.open:body.open,labelsOpen:body.stage==='labels'?body.open:current.labelsOpen,by:u.userId,at:now}),now,now));
 }else if(mode==='opening_labels'){
  if(body.confirmed!==true||!Array.isArray(body.locations)||!body.locations.length||body.locations.length>20)fail('یک تا بیست محل را برای ساخت لیبل تأیید کنید.');
  const control=await openingControl(db);
  if(!control.labelsOpen)fail('لیبل‌گذاری آغازین بسته است؛ مدیر سامانه باید آن را باز کند.',409);
  guards.push("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=? AND json_extract(data,'$.labelsOpen')=1)");
  params.push(openingControlId,control.revision);
  const material=await db.prepare("SELECT id,data,revision FROM flow_entities WHERE id=? AND type='material'").bind(str(body.materialId,200)).first<{id:string;data:string;revision:number}>();
  if(!material)throw new AccessError('کالا پیدا نشد.',404);
  const receiving=(await warehouseDirectory()).filter(w=>canReceiveWarehouse(u,w));
  const category=materialCategory(JSON.parse(material.data));
  const known=await openingLocations(db,material,receiving.filter(w=>acceptsStock(w.data,category)));
  const m=JSON.parse(material.data),day=tehranDay(),existingCodes=await reservedBatchCodes();
  guards.push("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)");params.push(material.id,material.revision);
  const batches:{id:string;code:string;location:string}[]=[],seen=new Set<string>();
  const match=`FROM records WHERE kind='batch' AND json_extract(payload,'$.openingLabel')=1 AND json_extract(payload,'$.partCode')=?
    AND json_extract(payload,'$.warehouseId')=? AND COALESCE(json_extract(payload,'$.openingLocation'),'')=?
    AND lower(COALESCE(json_extract(payload,'$.manufacturerLot'),''))=lower(?)`;
  for(const bin of body.locations){
   const warehouseId=str(bin?.warehouseId,200),location=str(bin?.location??'',100),lot=str(bin?.manufacturerLot??'',200).trim();
   const warehouse=receiving.find(w=>w.id===warehouseId);
   if(!warehouse)throw new AccessError('این انبار در مسئولیت شما نیست.',403);
   if(!acceptsStock(warehouse.data,category))fail('این دسته کالا در انبار انتخابی مجاز نیست.');
   if(known.length?!known.some(row=>row.warehouseId===warehouseId&&row.location===location):!!location)fail('فقط محل‌های ثبت‌شدهٔ همین کالا را انتخاب کنید.');
   const key=JSON.stringify([warehouseId,location]);
   if(seen.has(key))fail('هر محل را یک بار انتخاب کنید.');
   seen.add(key);
   const priorBatch=await db.prepare("SELECT id,json_extract(payload,'$.code') code "+match).bind(m.code,warehouseId,location,lot).first<{id:string;code:string}>();
   if(priorBatch){batches.push({...priorBatch,location});continue;}
   const code=suggestBatchNumber(m.code,day,existingCodes).code,batchId='batch:'+code;
   existingCodes.push(code);
   guardChecks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?) AND NOT EXISTS(SELECT 1 '+match+') THEN guard ELSE 0 END WHERE id=?')
    .bind(warehouseId,warehouse.revision,m.code,warehouseId,location,lot,id));
   const data={partCode:m.code,part:m.name,unit:m.unit,date:day,code,quantity:'',batchScheme:BATCH_SCHEME,manufacturerLot:lot,supplier:'',specs:m.specs||'',expiry:'',
    warehouseId,openingLabel:true,openingLocation:location,status:'در انتظار شمارش'};
   statements.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)").bind(batchId,JSON.stringify(data),now));
   batches.push({id:batchId,code,location});
  }
  result={batches};
 }else if(mode==='opening_supplier'){
  if(body.confirmed!==true)fail('اتصال تأمین‌کننده را تأیید کنید.');
  const b=await record(str(body.batchId,200),'batch');
  const row=await db.prepare("SELECT data,revision FROM flow_entities WHERE id=? AND type='receipt'").bind(b.id).first<{data:string;revision:number}>();
  const receipt=row?JSON.parse(row.data):null;
  if(!b.data.openingLabel&&receipt?.origin!=='legacy_opening'||receipt?.purchaseOrderId||receipt?.state==='test_stock_removed')fail('این بچ برای تکمیل اطلاعات آغازین در دسترس نیست.',409);
  const warehouseId=receipt?.warehouseId||b.data.warehouseId;
  const warehouse=(await warehouseDirectory()).find(w=>w.id===warehouseId&&canReceiveWarehouse(u,w));
  if(!warehouse)throw new AccessError('این انبار در مسئولیت شما نیست.',403);
  if(body.previousSupplierId!==(b.data.supplierId||''))fail('تأمین‌کنندهٔ بچ تغییر کرده است؛ دوباره بچ را باز کنید.',409);
  const supplierId=str(body.supplierId,200);
  const supplier=supplierId?await db.prepare("SELECT revision,json_extract(data,'$.name') AS name FROM flow_entities WHERE id=? AND "+activeSupplier).bind(supplierId).first<{revision:number;name:string}>():null;
  if(supplierId&&!supplier)fail('تأمین‌کنندهٔ فعال را انتخاب کنید.');
  const supplierName=supplier?.name||'';
  guards.push("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)");params.push(warehouseId,warehouse.revision);
  if(supplier){guards.push("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)");params.push(supplierId,supplier.revision);}
  const previous=b.data.supplier||'';
  statements.push(db.prepare('UPDATE records SET payload=? WHERE id=?').bind(JSON.stringify({...b.data,supplier:supplierName,supplierId}),b.id));
  if(row){
   guards.push("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)");params.push(b.id,row.revision);
   statements.push(db.prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=?").bind(JSON.stringify({...receipt,supplier:supplierName,supplierId}),now,b.id));
  }
  statements.push(db.prepare("INSERT INTO access_audit(id,actor,target,action,before,after,at) VALUES(?,?,?,'opening_batch_supplier',?,?,?)")
   .bind(crypto.randomUUID(),u.userId,b.id,JSON.stringify({supplier:previous}),JSON.stringify({supplier:supplierName,supplierId}),now));
 }else if(mode==='opening_adjust'){
  if(body.confirmed!==true)fail('اصلاح موجودی آغازین را تأیید کنید.');
  const batch=await record(str(body.batchId,200),'batch');
  const row=await db.prepare("SELECT data,revision FROM flow_entities WHERE id=? AND type='receipt'").bind(batch.id).first<{data:string;revision:number}>();
  const receipt=row?JSON.parse(row.data):null;
  if(!row||!receipt||receipt.origin!=='legacy_opening'||!['awaiting_qc_template','pending_qc'].includes(receipt.state)||receipt.qcStartedAt)throw new AccessError('اصلاح مستقیم فقط برای موجودی آغازین پیش از شروع کنترل کیفیت انجام می‌شود.',409);
  if(body.revision!==row.revision)fail('موجودی آغازین تغییر کرده است؛ دوباره مقدار فعلی را بررسی کنید.',409);
  const placement=await receiptWarehouse(u,receipt.warehouseId);
  if(placement.quarantineWarehouseId!==receipt.quarantineWarehouseId)fail('قرنطینهٔ بچ تغییر کرده است؛ این مورد را در گردش انبار بررسی کنید.',409);
  for(const [warehouseId,revision] of [[placement.warehouseId,placement.warehouseRevision],[placement.quarantineWarehouseId,placement.quarantineWarehouseRevision]]){
   guards.push('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)');
   params.push(warehouseId,revision);
  }
  await requireOpeningWindow(receipt.warehouseId);
  const reason=str(body.reason,500).trim();
  if(!reason)fail('دلیل اصلاح موجودی آغازین را وارد کنید.');
  const amount=scaled(body.quantity),previous=Number(receipt.quantity);
  if(!receipt.openingCreatedBatch&&amount>scaled(batch.data.quantity))fail('مقدار اصلاح‌شده از تعداد ثبت‌شده در شناسنامهٔ بچ بیشتر است.');
  if(amount===previous)fail('مقدار واردشده با مقدار ثبت‌شده یکسان است.');
  guards.push("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)",
   "EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse='quarantine' AND quantity=?)",
   "NOT EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse<>'quarantine' AND quantity<>0)",
   "NOT EXISTS(SELECT 1 FROM flow_slots WHERE batch_id=? AND quantity>0)");
  params.push(batch.id,row.revision,batch.id,previous,batch.id,batch.id);
  const change={previous,quantity:amount,reason,by:u.userId,nameOfActor:u.name,at:now};
  statements.push(db.prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?")
   .bind(JSON.stringify({...receipt,quantity:amount,openingAdjustment:change}),now,batch.id,row.revision));
  if(receipt.openingCreatedBatch)statements.push(db.prepare('UPDATE records SET payload=? WHERE id=?').bind(JSON.stringify({...batch.data,quantity:String(amount/1000)}),batch.id));
  entry(batch.id,'quarantine',amount-previous);
  statements.push(db.prepare('INSERT INTO access_audit(id,actor,target,action,before,after,at) VALUES(?,?,?,?,?,?,?)')
   .bind(crypto.randomUUID(),u.userId,batch.id,'opening_stock_quantity',JSON.stringify({quantity:previous}),JSON.stringify(change),now));
 }else if(mode==='opening'){
  const existing=body.batchId?await record(str(body.batchId,200),'batch'):null;
  if(existing&&await db.prepare("SELECT id FROM flow_entities WHERE id=? AND type='receipt'").bind(existing.id).first())fail('ورود موجودی این بچ قبلاً ثبت شده است.',409);
  if(body.to!=='quarantine')fail('موجودی آغازین باید از قرنطینه و کنترل کیفیت عبور کند.');
  const amount=scaled(body.quantity),placement=await receiptWarehouse(u,body.warehouseId||existing?.data.warehouseId,body.qcOwner);
  await requireOpeningWindow(placement.warehouseId);
  if(existing?.data.warehouseId&&existing.data.warehouseId!==placement.warehouseId)fail('این بچ به انبار دیگری تعلق دارد.',403);
  const materialId=existing?'material:'+existing.data.partCode:str(body.materialId,200);
  const material=await db.prepare("SELECT id,data,revision FROM flow_entities WHERE id=? AND type='material'").bind(materialId).first<{id:string;data:string;revision:number}>();
  if(!material)throw new AccessError('ابتدا شناسنامهٔ کالای این بچ را تعریف کنید.',400);
  const m=JSON.parse(material.data);
  if(!acceptsStock(placement,materialCategory(m)))fail('این دسته کالا در انبار انتخابی مجاز نیست.');
  if(existing&&(m.unit!==existing.data.unit||!existing.data.openingLabel&&amount>scaled(existing.data.quantity)))fail('واحد بچ باید با شناسنامهٔ کالا یکسان باشد و مقدار از تعداد ورودی بیشتر نباشد.');
  const day=tehranDay(),code=existing?.data.code||suggestBatchNumber(m.code,day,await reservedBatchCodes()).code;
  const batchId=existing?.id||'batch:'+code;
  const batchData={...(existing?.data||{partCode:m.code,part:m.name,unit:m.unit,date:day,code,quantity:String(amount/1000),batchScheme:BATCH_SCHEME,manufacturerLot:str(body.manufacturerLot??'',200).trim(),supplier:'',specs:m.specs||'',expiry:''}),
   warehouseId:placement.warehouseId,quarantineWarehouseId:placement.quarantineWarehouseId,status:'قرنطینه',test:'',...(existing?.data.openingLabel?{quantity:String(amount/1000)}:{})};
  for(const [eid,revision] of [[placement.warehouseId,placement.warehouseRevision],[placement.quarantineWarehouseId,placement.quarantineWarehouseRevision],[material.id,material.revision]]){
   guards.push('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)');params.push(eid,revision);
  }
  if(existing)statements.push(db.prepare('UPDATE records SET payload=? WHERE id=?').bind(JSON.stringify(batchData),batchId));
  else statements.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)").bind(batchId,JSON.stringify(batchData),now));
  statements.push(db.prepare('INSERT INTO inventory_batches(batch_id,part_code,unit,created) VALUES(?,?,?,?)').bind(batchId,m.code,m.unit,now));
  const receipt={batchId,materialId,materialRevision:material.revision,fields:m.fields||[],specs:batchData.specs||m.specs||'',quantity:amount,accepted:0,rejected:0,
   state:m.fields?.length?'pending_qc':'awaiting_qc_template',purchaseOrderId:'',...placement,expiry:batchData.expiry||'',day,origin:'legacy_opening',
   openingOperationId:id,openingCreatedBatch:!existing||!!existing.data.openingLabel,openingLocation:batchData.openingLocation||'',supplier:batchData.supplier||'',supplierId:batchData.supplierId||'',actor:u.userId};
  statements.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'receipt',?,1,?,?)").bind(batchId,JSON.stringify(receipt),now,now));
  entry(batchId,'quarantine',amount);
  result={batchId};
 }else if(mode==='move'){
  const batch=await record(str(body.batchId,200),'batch');
  const receipt=await db.prepare("SELECT data,revision FROM flow_entities WHERE id=? AND type='receipt'").bind(batch.id).first<{data:string;revision:number}>();
  if(receipt){
   const rd=JSON.parse(receipt.data);
   if(!['semi','line'].includes(body.from)||!['semi','line'].includes(body.to))fail('این بچ را از گردش مواد و تولید جابه‌جا کنید.');
   if(rd.state!=='stored'||batch.data.status!=='تأیید'||rd.expiry&&rd.expiry<tehranDay())fail('انتقال نیمه‌ساخته فقط برای بچ تأییدشده و غیرمنقضی مجاز است.');
   guards.push('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)');params.push(batch.id,receipt.revision);
  }
  const amount=scaled(body.quantity),to=str(body.to,30);
  if(!warehouses.some(w=>w.id===to&&w.id!=='finished'))fail('انبار مقصد معتبر نیست.');
  if(['raw','semi','line'].includes(to)&&batch.data.status!=='تأیید')fail('مواد تأییدنشده فقط در قرنطینه یا نامنطبق نگهداری می‌شوند.');
  const from=str(body.from,30);if(from==='quarantine')fail('خروج از قرنطینه فقط با کنترل کیفیت و تأیید جانمایی مجاز است.');if(batch.data.warehouseId){const physical=(await warehouseDirectory()).find(w=>w.id===batch.data.warehouseId);if(!physical||!physical.data.active||!warehouseMember(u,physical,'inventory'))fail('این انبار در مسئولیت شما نیست.',403);guards.push('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)');params.push(physical.id,physical.revision);}if(!warehouseAccess(u,from)||!warehouseAccess(u,to))fail('انبار مبدأ یا مقصد در مسئولیت شما نیست.',403);if(from===to||!(from==='semi'||warehouses.some(w=>w.id===from&&w.id!=='finished')))fail('مبدأ و مقصد معتبر و متفاوت انتخاب کنید.');if(!(await db.prepare('SELECT batch_id FROM inventory_batches WHERE batch_id=?').bind(batch.id).first()))fail('موجودی این بچ هنوز تعیین نشده است.');entry(batch.id,from,-amount);entry(batch.id,to,amount);
 }else if(mode==='order'){if(!productionWrite)fail('ثبت برگ تولید به دسترسی تولید (مونتاژ) نیاز دارد.',403);const device=await record(str(body.deviceId,200),'device');if(await db.prepare("SELECT id FROM flow_entities WHERE id=? AND type='build'").bind(device.id).first())fail('برای این سریال از گردش مواد و تولید استفاده کنید.');const bom:any=await db.prepare('SELECT * FROM bom_versions WHERE id=? AND product_id=?').bind(str(body.bomId,200),device.data.product).first();if(!bom)fail('BOM این محصول را انتخاب کنید.');const day=str(body.day,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||new Date(day+'T12:00:00Z').toISOString().slice(0,10)!==day)fail('تاریخ معتبر نیست.');const operator=str(body.operator,200).trim();if(!operator)fail('مسئول تولید را وارد کنید.');const lines=JSON.parse(bom.lines) as BomLine[];if(!Array.isArray(body.allocations)||body.allocations.length!==lines.length)fail('برای هر قطعه BOM یک بچ انتخاب کنید.');const materialRows=[];
 for(const l of lines){const matches=body.allocations.filter((a:any)=>a.partCode===l.partCode);if(matches.length!==1)fail('انتخاب بچ‌های BOM ناقص یا تکراری است.');const a=matches[0];if(!['raw','line'].includes(a.warehouse))fail('مصرف فقط از مواد اولیه یا خط تولید مجاز است.');const b=await record(str(a.batchId,200),'batch');if(b.data.partCode!==l.partCode||b.data.unit!==l.unit||b.data.status!=='تأیید')fail('بچ باید تأییدشده و کد قطعه و واحد آن مطابق BOM باشد.');materialRows.push({batch:b.id,warehouse:a.warehouse,quantity:scaled(l.quantity)});}
 // Legacy material events cannot be charged a second time through the new flow.
 guards.push("NOT EXISTS(SELECT 1 FROM records WHERE kind='event' AND json_extract(payload,'$.device')=? AND json_extract(payload,'$.stage')='مصرف قطعه')");params.push(device.id);
 statements.push(db.prepare('INSERT INTO production_orders(id,device_id,bom_id,day,operator,notes,actor,created) VALUES(?,?,?,?,?,?,?,?)').bind(id,device.id,bom.id,day,operator,str(body.notes||''),u.userId,now));for(const m of materialRows)statements.push(db.prepare('INSERT INTO production_materials(id,order_id,batch_id,warehouse,quantity) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),id,m.batch,m.warehouse,m.quantity));
 }else if(mode==='finish'){if(!warehouseAccess(u,'finished'))fail('مجوز دریافت انبار محصول نهایی لازم است.',403);if(!productionWrite)fail('انتقال محصول به دسترسی تولید (مونتاژ) نیاز دارد.',403);const orderId=str(body.orderId,200),o:any=await db.prepare('SELECT * FROM production_orders WHERE id=?').bind(orderId).first();if(!o)fail('برگ تولید پیدا نشد.');if(await db.prepare('SELECT order_id FROM production_receipts WHERE order_id=?').bind(orderId).first())return respond({saved:true,repeated:true});const ms:any[]=(await db.prepare('SELECT * FROM production_materials WHERE order_id=?').bind(orderId).all()).results;const day=now.slice(0,10);
 for(const m of ms){const b=await record(m.batch_id,'batch');if(b.data.status!=='تأیید')fail('یکی از بچ‌ها اکنون تأییدشده نیست.');const inv:any=await db.prepare('SELECT * FROM inventory_batches WHERE batch_id=?').bind(b.id).first();if(!inv||inv.part_code!==b.data.partCode||inv.unit!==b.data.unit)fail('موجودی یا واحد بچ تعیین نشده است.');entry(b.id,m.warehouse,-m.quantity);const payload={device:o.device_id,stage:'مصرف قطعه',date:day,operator:o.operator,batch:b.id,quantity:String(m.quantity/1000),productionOrder:orderId,notes:'مصرف خودکار طبق BOM هنگام انتقال محصول نهایی'};statements.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'event',?,?)").bind(crypto.randomUUID(),JSON.stringify(payload),now));}
 entry(o.device_id,'finished',1000);statements.push(db.prepare('INSERT INTO production_receipts(order_id,operation_id,created) VALUES(?,?,?)').bind(orderId,id,now),db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'event',?,?)").bind(crypto.randomUUID(),JSON.stringify({device:o.device_id,stage:'انتقال به انبار محصول نهایی',date:day,operator:o.operator,productionOrder:orderId,notes:o.notes}),now));
 }else fail('عملیات ناشناخته است.');
 const gate=db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,CASE WHEN '+(guards.join(' AND ')||'1')+' THEN 1 ELSE 0 END)').bind(id,mode,signature,u.userId,now,...params);
 const formStatements=await captureForm(id,'production.'+mode,body,u);
 await db.batch([gate,...(helper?.commit||[]),...formStatements,...guardChecks,...sourcingChecks,...statements,...holdChecks(db,id,touchedStock),db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,id,'production_'+mode,mode==='opening_labels'?JSON.stringify(result):signature,now)]);
 await drainAccountingQueue().catch(()=>{});if(['opening','opening_adjust'].includes(mode)){try{await syncMaterialTasks()}catch{return respond({saved:true,...result,followupPending:true})}}return respond({saved:true,...result});
 }catch(e){const denied=accessResponse(e);if(denied)return denied;const msg=e instanceof Error?e.message:'';console.error('Production operation failed',msg);if(/inventory_nonnegative/.test(msg))return Response.json({error:'موجودی کافی نیست؛ هیچ ماده‌ای کسر و هیچ محصولی منتقل نشد.'},{status:409});if(/UNIQUE|inventory_operation_guard|FOREIGN KEY/.test(msg))return Response.json({error:'رکورد تکراری یا اطلاعات تغییرکرده است؛ تازه‌سازی کنید. هیچ تغییری ثبت نشد.'},{status:409});return Response.json({error:/D1|SQLITE|Database/.test(msg)?'عملیات ذخیره نشد؛ دوباره بررسی کنید.':msg||'اطلاعات معتبر نیست.'},{status:400});}}

export const GET=withServiceRolePreview(previewGET);
export const POST=withServiceRolePreview(previewPOST);
