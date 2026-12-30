import {outstandingUnits} from '@/lib/sale-quantity';
import {centralKeeper,centralBalances,centralScrap} from '@/lib/central-opening';
import {acceptsStock,materialCategory} from '@/lib/warehouse-receipt-policy';
import {lineKeeper,linePage,previewLineConsumption} from '@/lib/line-opening';
import {asciiDigits} from '@/lib/batch-number';
import {admitsFinishedOpening,inspectFinishedOpening} from '@/lib/finished-opening';
import {materialCodes} from '@/lib/material-public-codes';
import {inventoryWorkspaceScope} from '@/lib/member-cartable';
import {materialWarehouses} from '@/lib/material-warehouses';
import {serviceWarehouseStock,stockServiceDomains} from '@/lib/service-warehouse-stock';
import {stockQuality} from '@/lib/stock-quality';
import {recordFields} from '@/lib/model';
import {GET as flowSnapshot} from '@/app/api/flow/route';
import {requireAccess,AccessError,accessResponse} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {warehouseAccess} from '@/lib/material-flow';
import {warehouseMember} from '@/lib/material-warehouses';
import {internalWarehouseUser} from '@/lib/warehouse-custody';
import {materialStockEntries,filterWarehouseStock,groupWarehouseStock} from '@/lib/warehouse-stock';
export async function GET(request:Request){try{
 const u=await requireAccess();if(!internalWarehouseUser(u))throw new AccessError('دسترسی موجودی انبار ندارید.',403);
 const params=new URL(request.url).searchParams,kind=params.get('kind')||'',query=params.get('query')||'',warehouse=params.get('warehouse')||'',stage=params.get('stage')||'',materialId=params.get('materialId')||'';
 if(!['','material','product'].includes(kind)||query.length>200||warehouse.length>200||stage.length>200||materialId.length>200)throw new AccessError('فیلتر موجودی معتبر نیست.',400);
 const includeChildren=params.get('includeChildren')!=='false';if(params.has('includeChildren')&&!['true','false'].includes(params.get('includeChildren')!))throw new AccessError('فیلتر زیرانبار معتبر نیست.',400);
 const inventory=await inventoryWorkspaceScope(u,request);
 const allWarehouses=await materialWarehouses();
 const ownLines=allWarehouses.filter(w=>lineKeeper(u,w)&&(!inventory||inventory.ids.has(w.id)));
 const central=allWarehouses.filter(w=>centralKeeper(u,w)&&(!inventory||inventory.ids.has(w.id)));
 const openingWarehouses=u.profileReview||u.rolePreview?[]:allOpening(allWarehouses);
 if(params.has('lineSession')){
  const w=ownLines.find(row=>row.id===warehouse);
  if(!w)throw new AccessError('فقط مسئول انبار همین خط مجاز است.',403);
  const db=storage(),serial=params.get('previewSerial');
  const data=serial?await previewLineConsumption(db,w.id,serial):await linePage(db,w,params.get('after')||'');
  return Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
 }
 if(ownLines.length){
  const closed=ownLines.filter(w=>!w.data.periodOpening);
  if(closed.length){
   const started=(await storage().prepare("SELECT id FROM flow_entities WHERE type='period_opening' AND id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(closed.map(w=>'line-opening:'+w.id))).all<{id:string}>()).results;
   for(const w of closed)if(started.some(r=>r.id==='line-opening:'+w.id))
    openingWarehouses.push({id:w.id,name:w.data.name,revision:w.revision,centralOpening:false,finishedOpening:false,line:true,receiving:false,lineSession:true});
  }
 }
 function allOpening(rows:any[]){
  return rows.filter(w=>w.data.active&&!w.data.deletedAt&&w.data.periodOpening&&(!inventory||inventory.ids.has(w.id))&&
   (u.isAdmin||u.permissions.warehouseResponsibilities?.some(g=>g.role==='inventory'&&g.warehouseId===w.id)))
   .map(w=>({id:w.id,name:w.data.name,revision:w.revision,centralOpening:!!centralKeeper(u,w),lineSession:!!lineKeeper(u,w),finishedOpening:!!admitsFinishedOpening(u,w),line:w.data.warehouseType==='production_line',receiving:w.data.warehouseType==='storage'&&!!w.data.directReceiptEnabled}));
 }
 if(params.has('opening')){
  const w=openingWarehouses.find(w=>w.id===warehouse);
  if(!w||!allWarehouses.some(row=>row.id===warehouse&&row.data.periodOpening))throw new AccessError('ثبت ابتدای دوره برای این انبار فعال نیست.',403);
  const db=storage();
  if(params.has('serials')){
   if(!w.finishedOpening||kind!=='product')throw new AccessError('بررسی سریال برای این انبار مجاز نیست.',403);
   const {issues}=await inspectFinishedOpening(db,{serials:params.get('serials')!.split(',')});
   return Response.json({issues},{headers:{'Cache-Control':'private, no-store'}});
  }
  const recent=(await db.prepare("SELECT data FROM flow_entities WHERE type='period_opening' AND json_extract(data,'$.warehouseId')=? AND coalesce(json_extract(data,'$.kind'),'')<>'line_session' ORDER BY created DESC,id LIMIT 20").bind(warehouse).all<{data:string}>()).results.map(r=>{
   const {code,name,itemId,quantity,unit,serial,state,stockId,origin,scrap,scrapId,location}=JSON.parse(r.data);return {code,name,itemId,quantity,unit,serial,state,stockId,origin,scrap,scrapId,location};
  });
  const product=kind==='product',source=product?"records WHERE kind='product'":"flow_entities WHERE type='material'",field=product?'payload':'data';
  if(product&&w.finishedOpening){
   const offset=Number(params.get('offset')||0);
   if(!Number.isInteger(offset)||offset<0||offset>1e9)throw new AccessError('صفحه معتبر نیست.',400);
   const term=asciiDigits(query.trim()).replace(/ي/g,'ی').replace(/ك/g,'ک').toUpperCase();
   const label=[...'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'].reduce((expr,c,i)=>"replace("+expr+",'"+c+"','"+(i%10)+"')",
    "upper(replace(replace(name||' '||model||' '||code,'ي','ی'),'ك','ک'))");
   const rows=(await db.prepare(`WITH models AS (
    SELECT id,coalesce(json_extract(payload,'$.name'),'') name,coalesce(json_extract(payload,'$.code'),'') code,
     coalesce(json_extract(payload,'$.model'),'') model FROM records
    WHERE kind='product' AND json_extract(payload,'$.status')='فعال'
     AND coalesce(json_extract(payload,'$.deletedAt'),'')='' AND coalesce(json_extract(payload,'$.active'),1)=1)
    SELECT * FROM models WHERE ?='' OR instr(${label},?) ORDER BY name,id LIMIT 26 OFFSET ?`).bind(term,term,offset).all()).results;
   return Response.json({recent,items:rows.slice(0,25),more:rows.length>25},{headers:{'Cache-Control':'private, no-store'}});
  }
  if(w.lineSession&&params.has('semiBom')){
   const item=params.get('semiBom')!;
   const bom=await db.prepare(`SELECT data FROM flow_entities WHERE type='semi_bom' AND json_extract(data,'$.materialId')=?
    ORDER BY CAST(json_extract(data,'$.version') AS INTEGER) DESC LIMIT 1`).bind(item).first<{data:string}>();
   const current=bom&&JSON.parse(bom.data);
   return Response.json({version:current?.version,lines:current?.lines?.map(({materialId,name,quantity,unit}:any)=>({materialId,name,quantity,unit}))||[]},{headers:{'Cache-Control':'private, no-store'}});
  }
  const aliases=await materialCodes(db);
  if(!product&&w.centralOpening&&params.get('central')==='1'){
   const store=central.find(row=>row.id===warehouse)!;
   const semi=params.get('partType')==='semi';
   const term=asciiDigits(query.trim());
   const results=term.length<2?[]:(await db.prepare(`SELECT id,revision,json_extract(data,'$.name') name,json_extract(data,'$.unit') unit,
    json_extract(data,'$.kind') kind,json_extract(data,'$.code') code,json_extract(data,'$.stockCategory') stockCategory,
    json_extract(data,'$.defaultLocations') places FROM flow_entities WHERE type='material'
    AND coalesce(json_extract(data,'$.deletedAt'),'')='' AND coalesce(json_extract(data,'$.active'),1)=1
    AND (coalesce(json_extract(data,'$.kind'),'raw')='semi_finished')=? AND (instr(json_extract(data,'$.name'),?) OR instr(json_extract(data,'$.code'),?))
    ORDER BY name,id LIMIT 15`).bind(semi?1:0,term,aliases.resolve(term)).all<any>()).results.filter(m=>acceptsStock(store.data,materialCategory(m)));
   const balances=await centralBalances(db,warehouse,results);
   const items=results.map(({places,...m},i)=>({...aliases.project(m as {code:string}),...balances[i],location:places?JSON.parse(places)[warehouse]||'':''}));
   return Response.json({recent:recent.filter(r=>r.origin==='central_opening'),items},{headers:{'Cache-Control':'private, no-store'}});
  }
  const items=query.trim().length<2?[]:(await db.prepare("SELECT id,"+(!product&&w.lineSession?"revision,json_extract(data,'$.kind') kind,":"")+"json_extract("+field+",'$.name') name,json_extract("+field+",'$.code') code,json_extract("+field+",'$.unit') unit FROM "+source+(!product&&w.lineSession&&params.has("partType")?(params.get("partType")==="semi"?" AND json_extract(data,'$.kind')='semi_finished'":" AND coalesce(json_extract(data,'$.kind'),'raw')<>'semi_finished'"):"")+
    " AND coalesce(json_extract("+field+",'$.deletedAt'),'')='' AND coalesce(json_extract("+field+",'$.active'),1)=1 AND (instr(json_extract("+field+",'$.name'),?) OR instr(json_extract("+field+",'$.code'),?)) ORDER BY name,id LIMIT 15").bind(query.trim(),product?query.trim():aliases.resolve(query.trim())).all()).results;
  return Response.json({recent,items:product?items:items.map((m:any)=>aliases.project(m))},{headers:{'Cache-Control':'private, no-store'}});
 }
 const snapshot=await flowSnapshot(request);if(!snapshot.ok&&(snapshot.status!==403||!inventory&&!stockServiceDomains(u).length))return snapshot;
 const data:any=snapshot.ok?await snapshot.json():{},warehouses=(data.warehouses||[]).filter((w:any)=>u.isAdmin||warehouseMember(u,w,'inventory')),entries=materialStockEntries(data,u).filter((e:any)=>!e.warehouse.startsWith('central_scrap:'));
 const service=await serviceWarehouseStock(u,allWarehouses,inventory?.ids);
 entries.push(...service.entries);
 const visibleIds=inventory?new Set(inventory.ids):new Set<string>([...warehouses.map((w:any)=>w.id),...service.warehouseIds]);
 // Add only ancestor labels for grouping; parent visibility grants no child stock.
 for(const id of [...visibleIds]){let w=allWarehouses.find(w=>w.id===id);const seen=new Set<string>();while(w?.data.parentId&&!seen.has(w.id)){seen.add(w.id);const parent=allWarehouses.find(v=>v.id===w.data.parentId);if(!parent)break;visibleIds.add(parent.id);w=parent;}}
 const directory=allWarehouses.filter(w=>visibleIds.has(w.id)).map(w=>({id:w.id,data:{name:w.data.name,parentId:w.data.parentId||'',active:w.data.active,deletedAt:w.data.deletedAt||''}}));
 if(inventory){
  const activeLines=allWarehouses.filter(w=>w.data.active&&!w.data.deletedAt&&w.data.warehouseType==='production_line');
  const stages=new Map<string,{id:string;name:string}>();
  for(const w of allWarehouses.filter(w=>inventory.ids.has(w.id))){
   if(w.data.warehouseType==='scrap')stages.set('scrap:'+w.id,{id:w.id,name:w.data.name});
   if(w.data.warehouseType==='production_line'&&activeLines.length===1)stages.set('line',{id:w.id,name:w.data.name});
  }
  if(stages.size){
   const stocks=await storage().prepare("SELECT r.id,r.created,r.payload,b.quantity,b.warehouse FROM records r JOIN inventory_balances b ON b.item_id=r.id WHERE r.kind='batch' AND b.quantity>0 AND b.warehouse IN (SELECT value FROM json_each(?))").bind(JSON.stringify([...stages.keys()])).all<{id:string;created:string;payload:string;quantity:number;warehouse:string}>();
   for(const r of stocks.results){
    const w=stages.get(r.warehouse)!;
    const batch=JSON.parse(r.payload),row={id:r.id,kind:'batch',created:r.created,data:batch};
    entries.push({item_id:r.id,warehouse:r.warehouse,warehouseId:w.id,warehouseName:w.name,locations:'',quantity:r.quantity,
     row,quality:stockQuality(r.warehouse,r.quantity,undefined,row),kind:'material',name:batch.part||'',itemCode:batch.partCode||'',unit:batch.unit});
   }
  }
 }
 // Attribute opening balances to their own line even in the unscoped stock view.
 // Keep the real ledger stage so held/rejected quantities cannot become available.
 const lines=allWarehouses.filter(w=>w.data.warehouseType==='production_line'&&w.data.active&&!w.data.deletedAt&&(!inventory||inventory.ids.has(w.id))&&(u.isAdmin||u.permissions.warehouseResponsibilities?.some(g=>g.role==='inventory'&&g.warehouseId===w.id)));
 if(lines.length){
  const lineIds=JSON.stringify(lines.map(l=>l.id));
  const opening=(await storage().prepare(`SELECT r.id,r.created,r.payload,b.warehouse,b.quantity FROM inventory_balances b
   JOIN records r ON r.id=b.item_id AND r.kind='batch'
   WHERE b.quantity>0 AND b.warehouse IN ('line','line_qc','nonconforming')
   AND ((json_extract(r.payload,'$.origin')='period_opening'
   AND (json_extract(r.payload,'$.lineOpeningId') IS NOT NULL OR json_extract(r.payload,'$.source') IN ('opening_hold','opening_quality','opening_ready')))
   OR (json_extract(r.payload,'$.origin')='worker_output' AND json_extract(r.payload,'$.source') IN ('line_output','line_reject')))
   AND json_extract(r.payload,'$.warehouseId') IN (SELECT value FROM json_each(?))`).bind(lineIds).all<any>()).results;
  const byStage=new Map(entries.map((e:any)=>[e.item_id+'@'+e.warehouse,e]));
  for(const r of opening){
   const batch=JSON.parse(r.payload),w=lines.find(l=>l.id===batch.warehouseId)!;
   const existing=byStage.get(r.id+'@'+r.warehouse);
   const row={id:r.id,kind:'batch',created:r.created,data:batch};
   const details={warehouseId:w.id,warehouseName:w.data.name,lineStageStock:true,originLabel:batch.origin==='worker_output'?'تولید خط':'موجودی آغازین خط',quality:stockQuality(r.warehouse,r.quantity,undefined,row)};
   if(existing)Object.assign(existing,details);
   else entries.push({...details,item_id:r.id,warehouse:r.warehouse,locations:'',quantity:r.quantity,row,kind:'material',name:batch.part||'',itemCode:batch.partCode||'',unit:batch.unit});
  }
  const devices=await storage().prepare("SELECT r.id,r.payload,b.quantity FROM inventory_balances b JOIN records r ON r.id=b.item_id WHERE b.warehouse='line_finished' AND b.quantity>0 AND r.kind='device' AND json_extract(r.payload,'$.origin') IN ('period_opening','line_opening') AND json_extract(r.payload,'$.warehouseId') IN (SELECT value FROM json_each(?))").bind(JSON.stringify(lines.map(w=>w.id))).all<{id:string;payload:string;quantity:number}>();
  for(const r of devices.results){
   const d=JSON.parse(r.payload),w=lines.find(v=>v.id===d.warehouseId)!;
   entries.push({originLabel:d.completedBeforeCount===false?'تولید پس از شمارش':'موجودی آغازین خط',item_id:r.id,warehouse:'line',warehouseId:w.id,warehouseName:w.data.name,locations:'',quantity:r.quantity,row:{id:r.id,kind:'device',data:d},quality:stockQuality('line',r.quantity),kind:'product',name:d.productName,itemCode:d.productCode,unit:'دستگاه'});
  }
 }
 if(warehouseAccess(u,'finished')){
  const db=storage(),products=(data.rows||[]).filter((r:any)=>r.kind==='product');
  // Read the balance and its reservation from a single snapshot, even during dispatch.
  const finished=(await db.prepare(`SELECT r.id,r.kind,r.payload,r.created,b.quantity,
   json_extract(f.data,'$.warehouseId') AS warehouseId,json_extract(f.data,'$.state') AS finishedState
   FROM records r JOIN inventory_balances b ON b.item_id=r.id
   LEFT JOIN flow_entities f ON f.id=r.id AND f.type='build'
   WHERE r.kind='device' AND b.warehouse='finished' AND b.quantity>0`).all()).results;
  const holds=await outstandingUnits(storage());
  for(const r of finished as any[]){
   const d=JSON.parse(r.payload),wid=r.warehouseId||'',w=warehouses.find((w:any)=>w.id===wid);
   if(wid&&!w||!wid&&!u.isAdmin)continue;
   const p=products.find((p:any)=>p.id===d.product),name=p?.data.name||d.productName||d.model||'',itemCode=p?.data.code||d.productCode||'';
   const row={id:r.id,kind:'device',created:r.created,data:{code:d.code,product:d.product||'',productName:name,productCode:itemCode,model:d.model||''}};
   const passport={productId:p?.id,title:'شناسنامه محصول',historical:!p,details:p?recordFields('product',p.data).map(f=>({label:f.label,value:f.optionLabels?.[p.data[f.key]]||p.data[f.key]})):[{label:'نام محصول هنگام تولید',value:name},{label:'کد محصول هنگام تولید',value:itemCode}],lot:[...(d.origin==='finished_opening'?[{label:'منشأ ورود',value:'موجودی آغازین محصول نهایی'},{label:'مرجع مدارک کیفیت',value:'بایگانی سیستم قبلی شرکت'}]:[]),{label:'سریال دستگاه',value:d.code},{label:'مدل دستگاه هنگام تولید',value:d.model},{label:'نسخه طراحی',value:d.design},{label:'نسخه نرم‌افزار',value:d.firmware}]};
   const finishedState=r.finishedState;
   const reserved=finishedState==='reserved'?r.quantity:0;
   const available=finishedState==='finished'&&r.quantity===1000?r.quantity:0;
   entries.push({passport,item_id:r.id,warehouse:'finished',quantityHeld:(holds.get(d.product)?.get(wid)||0)*1000,reserved,available,quality:{usable:r.quantity,pending:0,rejected:0},quantity:r.quantity,row,kind:'product',name,itemCode,unit:'دستگاه',warehouseId:wid,warehouseName:w?.data.name||'سوابق بدون انبار فیزیکی',locations:''});
  }
 }
 if(central.length){
  const stages=new Map(central.map(w=>[centralScrap(w.id),w]));
  const damaged=(await storage().prepare(`SELECT r.id,r.created,r.payload,b.warehouse,b.quantity FROM inventory_balances b
   JOIN records r ON r.id=b.item_id WHERE b.warehouse IN (SELECT value FROM json_each(?)) AND b.quantity>0 AND r.kind='batch'
   AND json_extract(r.payload,'$.origin')='central_opening'`).bind(JSON.stringify([...stages.keys()])).all<any>()).results;
  for(const r of damaged){
   const w=stages.get(r.warehouse)!,batch=JSON.parse(r.payload);
   if(w.id!==batch.warehouseId)continue;
   const row={id:r.id,kind:'batch',created:r.created,data:batch};
   entries.push({item_id:r.id,warehouse:r.warehouse,warehouseId:w.id,warehouseName:w.data.name,locations:'',quantity:r.quantity,
    row,quality:stockQuality(r.warehouse,r.quantity,undefined,row),kind:'material',name:batch.part,itemCode:batch.partCode,unit:batch.unit});
  }
 }
 const scopedEntries=inventory?entries.filter((entry:{warehouseId:string})=>inventory.ids.has(entry.warehouseId)):entries;
 const materialIndex=new Map((data.entities||[]).filter((e:any)=>e.type==='material').map((e:any)=>[e.data.code,e.id]));
 for(const e of scopedEntries as any[]){
  if(e.row.data.origin==='central_opening'){
   e.originLabel=e.row.data.centralScrap?'موجودی آغازین انبار مرکزی · داغی':'موجودی آغازین انبار مرکزی';
   e.passport??={title:'شناسنامه کالا',materialId:e.row.data.materialId,details:[{label:'نام',value:e.name},{label:'کد کالا',value:e.itemCode}],lot:[{label:'کد بچ',value:e.row.data.code}]};
   e.passport.lot.push({label:'منشأ ورود',value:e.originLabel});
  }
  if(e.lineStageStock&&!e.passport)e.passport={title:'شناسنامه کالا',materialId:e.row.data.materialId||materialIndex.get(e.row.data.partCode),details:[{label:'نام',value:e.name},{label:'کد کالا',value:e.itemCode}],lot:[{label:'کد بچ',value:e.row.data.code},{label:'منشأ ورود',value:e.originLabel}]};
 }
 const matching=materialId?scopedEntries.filter((entry:any)=>entry.kind==='material'&&entry.passport?.materialId===materialId):scopedEntries;
 // Service and production-line stock can bypass the material flow projection.
 if(matching.some((entry:any)=>entry.kind==='material'&&!entry.legacyCode)){
  const aliases=await materialCodes(storage());
  for(const entry of matching as any[]){
   if(entry.kind!=='material'||entry.legacyCode||entry.itemCode===aliases.display(entry.itemCode))continue;
   entry.legacyCode=entry.itemCode;entry.itemCode=aliases.display(entry.itemCode);
  }
 }
 const filtered=filterWarehouseStock(matching,{kind,query,warehouse,stage,includeChildren},directory);
 return Response.json({openingWarehouses,warehouses:directory,assignedWarehouses:inventory?.warehouses,unassignedLineStock:inventory?.profileId==='line-store'&&allWarehouses.filter(w=>w.data.warehouseType==='production_line'&&w.data.active&&!w.data.deletedAt).length>1,entries:filtered,groups:groupWarehouseStock(filtered)},{headers:{'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'}});
 }catch(e){return accessResponse(e)||Response.json({error:'دریافت موجودی ممکن نشد.'},{status:503});}}
