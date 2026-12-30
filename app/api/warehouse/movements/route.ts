import {capacityGuard} from '@/lib/sale-quantity';
import {assistantExecution} from '@/lib/warehouse-assistance';
import {acceptsStock,materialCategory} from '@/lib/warehouse-receipt-policy';
import {inventoryWorkspaceScope} from '@/lib/member-cartable';
import {drainAccountingQueue} from '@/lib/accounting';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {annualCountMovementStatements,assertWarehouseNotCounting,type CountMovement} from '@/lib/stocktake-lock';
import {warehouseDisplayName} from '@/lib/warehouse-tree';
import {captureForm} from '@/lib/form-control';
import {requireAccess,checkOrigin,AccessError,accessResponse} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {warehouseDirectory,warehouseMember,storageLocation,displayLocation,stockSlotUpsert} from '@/lib/material-warehouses';
import {isFloorLocation,validWarehouseLocation} from '@/lib/warehouse-floor';
import {allocationSlotKey} from '@/lib/material-issue';
import {slotWarehouse,ownsSlot,internalWarehouseUser} from '@/lib/warehouse-custody';
import {warehouseAccess,flowRole,entity} from '@/lib/material-flow';
import {boundedBody} from '@/lib/firmware-storage';
import {scaled} from '@/lib/production';
import {holdChecks,supplyLock} from '@/lib/sourcing';
import {tehranDay} from '@/lib/serials';
const fail=(m:string,s=400):never=>{throw new AccessError(m,s)};
const text=(v:any,n=200)=>{if(typeof v!=='string'||!v.trim()||v.length>n)fail('اطلاعات الزامی معتبر نیست.');return v.trim();};
const json=(v:any)=>Response.json(v,{headers:{'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'}});
async function get(request?:Request){try{
 const helper=assistantExecution(request),u=helper?.actor??await requireAccess();if(!internalWarehouseUser(u)||!flowRole(u,'inventory'))fail('دسترسی عملیات انبار ندارید.',403);
 const scope=helper?{ids:new Set([helper.warehouseId])}:await inventoryWorkspaceScope(u,request);
 const db=storage(),ws=await warehouseDirectory(),own=ws.filter(w=>w.data.active&&(!scope||scope.ids.has(w.id))&&warehouseMember(u,w,'inventory')),ownIds=new Set(own.map(w=>w.id));
 const records=(await db.prepare("SELECT id,kind,payload FROM records WHERE kind IN ('batch','device','product')").all()).results.map((r:any)=>({...r,data:JSON.parse(r.payload)}));
 const all=(await db.prepare("SELECT * FROM flow_entities WHERE type IN ('receipt','build','warehouse_transfer','material') ORDER BY created DESC,id").all()).results.map(entity);
 const balances=(await db.prepare('SELECT * FROM inventory_balances WHERE quantity>0').all()).results as any[],slots=(await db.prepare('SELECT * FROM flow_slots WHERE quantity>0').all()).results as any[],stock:any[]=[];
 const categories=new Map(all.filter(r=>r.type==='material').map(r=>[r.id,materialCategory(r.data)]));
 for(const s of slots){const receipt=all.find(r=>r.id===s.batch_id&&r.type==='receipt'),wid=slotWarehouse(s.location,receipt?.data.warehouseId||''),r=records.find(r=>r.id===s.batch_id&&r.kind==='batch');if(!r||!ownIds.has(wid)||!warehouseAccess(u,'raw')||receipt?.data.state!=='stored'||r.data.status!=='تأیید'||receipt.data.expiry&&receipt.data.expiry<tehranDay())continue;
 const held:any=await db.prepare("SELECT COALESCE(SUM(quantity),0) AS n FROM sourcing_holds WHERE source_type='stock' AND source_id=?").bind(r.id).first(),raw=balances.find(b=>b.item_id===r.id&&b.warehouse==='raw')?.quantity||0;
 stock.push({key:allocationSlotKey(s.location,r.id),itemId:r.id,kind:'batch',stockCategory:categories.get(receipt.data.materialId)||'raw',name:r.data.part,code:r.data.code,itemCode:r.data.partCode||'',unit:r.data.unit,warehouseId:wid,location:s.location,quantity:Math.min(s.quantity,Math.max(0,raw-(held?.n||0)))});
 }
 if(warehouseAccess(u,'finished'))for(const b of all.filter(r=>r.type==='build'&&r.data.state==='finished')){const r=records.find(r=>r.id===b.id&&r.kind==='device');if(!r||!balances.some(x=>x.item_id===r.id&&x.warehouse==='finished'&&x.quantity===1000)||!(ownIds.has(b.data.warehouseId)||u.isAdmin&&!b.data.warehouseId))continue;stock.push({key:r.id,itemId:r.id,kind:'device',productId:r.data.product,name:r.data.productName||r.data.model,code:r.data.code,itemCode:r.data.productCode||records.find(p=>p.kind==='product'&&p.id===r.data.product)?.data.code||'',unit:'دستگاه',warehouseId:b.data.warehouseId||'',location:'',quantity:1000});}
 const historicalIds=new Set(ws.filter(w=>(!scope||scope.ids.has(w.id))&&warehouseMember(u,w,'inventory')).map(w=>w.id));const transfers=all.filter(r=>r.type==='warehouse_transfer'&&(u.isAdmin||historicalIds.has(r.data.fromWarehouseId)||historicalIds.has(r.data.toWarehouseId))).map(r=>({...r,canReceive:r.data.state==='pending'&&ownIds.has(r.data.toWarehouseId)&&warehouseAccess(u,r.data.kind==='batch'?'raw':'finished'),canCancel:r.data.state==='pending'&&ownIds.has(r.data.fromWarehouseId)&&warehouseAccess(u,r.data.kind==='batch'?'raw':'finished')}));
 return json({historicalWarehouses:ws.filter(w=>w.data.deletedAt&&transfers.some(t=>[t.data.fromWarehouseId,t.data.toWarehouseId].includes(w.id))).map(w=>({id:w.id,name:warehouseDisplayName(w),deleted:true})),warehouses:ws.filter(w=>w.data.active).map(w=>({id:w.id,name:w.data.name,stockCategories:w.data.stockCategories,locations:ownIds.has(w.id)?w.data.locations:[],own:ownIds.has(w.id)})),stock:stock.filter(s=>s.quantity>0),transfers});
 }catch(e){return accessResponse(e)||Response.json({error:'دریافت عملیات انبار ممکن نشد.'},{status:503});}}
async function post(request:Request){try{
 checkOrigin(request);const helper=assistantExecution(request),u=helper?.actor??await requireAccess();if(!internalWarehouseUser(u)||!flowRole(u,'inventory'))fail('دسترسی عملیات انبار ندارید.',403);
 const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,24000))),id=text(b.id);if(!/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(id)||b.confirmed!==true)fail('شناسه و تأیید عملیات لازم است.');
 const db=storage(),signature=JSON.stringify(b),prior:any=await db.prepare('SELECT actor,payload FROM inventory_operations WHERE id=?').bind(id).first();if(prior){if(prior.actor!==u.userId||prior.payload!==signature)fail('شناسه تکراری با درخواست متفاوت.',409);return json({saved:true,repeated:true});}
 const ws=await warehouseDirectory(),stmts:D1PreparedStatement[]=[],checks:D1PreparedStatement[]=await supplyLock(db,id),now=new Date().toISOString(),touched:string[]=[];
 const guard=(q:string,...args:any[])=>checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+q+' THEN guard ELSE 0 END WHERE id=?').bind(...args,id));
 const warehouse=(wid:string,own:boolean)=>{const w=ws.find(w=>w.id===wid&&w.data.active);if(!w)fail('انبار فعال انتخاب کنید.');if(own&&!warehouseMember(u,w,'inventory'))fail('این انبار در مسئولیت شما نیست.',403);guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='material_warehouse' AND revision=?)",w.id,w.revision);return w;};
 if(!u.isAdmin){const member:any=await db.prepare("SELECT id,permissions FROM app_members WHERE status='active' AND (id=? OR subject=?)").bind(u.userId.replace(/^local:/,''),u.userId).first();if(member)guard("EXISTS(SELECT 1 FROM app_members WHERE id=? AND status='active' AND permissions=?)",member.id,member.permissions);}
 const get=async(eid:string,type:string)=>{const r:any=await db.prepare('SELECT * FROM flow_entities WHERE id=? AND type=?').bind(eid,type).first();if(!r)fail('سابقه پیدا نشد.',404);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',r.id,r.revision);return entity(r);};
 async function checkDestination(w:any,kind:string,itemId:string){
  if(!w.data.stockCategories)return;
  let category:ReturnType<typeof materialCategory>='finished';
  if(kind==='batch'){
   const receipt=await get(itemId,'receipt');
   const m:any=await db.prepare("SELECT data,revision FROM flow_entities WHERE id=? AND type='material'").bind(receipt.data.materialId||'').first();
   if(m)guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',receipt.data.materialId,m.revision);
   category=materialCategory(m&&JSON.parse(m.data));
  }
  if(!acceptsStock(w.data,category))fail('این دسته از اقلام در انبار مقصد مجاز نیست.');
 }
 const put=(eid:string,type:string,data:any,old?:any)=>stmts.push(old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(data),now,eid,old.revision):db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(eid,type,JSON.stringify(data),now,now));
 const countMovements:CountMovement[]=[];
 const entry=(item:string,stage:string,q:number)=>{countMovements.push({itemId:item,stage,delta:q});touched.push(item);stmts.push(db.prepare('INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,?,0) ON CONFLICT(item_id,warehouse) DO NOTHING').bind(item+'@'+stage,item,stage),db.prepare('UPDATE inventory_balances SET quantity=quantity+? WHERE item_id=? AND warehouse=?').bind(q,item,stage),db.prepare('INSERT INTO inventory_entries(id,operation_id,item_id,warehouse,delta) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),id,item,stage,q));};
 const place=(wid:string,loc:unknown,item:string,q:number,note:string|null)=>{
  const w=warehouse(wid,true),name=text(loc,100);
  if(!validWarehouseLocation(name,w.data.locations||[]))fail('محل معتبر همین انبار انتخاب کنید.');
  const key=storageLocation(w.id,name);
  if(!isFloorLocation(name))guard('NOT EXISTS(SELECT 1 FROM flow_slots WHERE location=? AND quantity>0 AND batch_id<>?)',key,item);
  stmts.push(db.prepare(stockSlotUpsert).bind(key,item,q,note));
 };
 if(helper&&b.mode==='relocate'){
 const from=warehouse(text(b.fromWarehouseId),true),item=text(b.itemId),source=text(b.sourceLocation),amount=scaled(b.quantity);
 await assertWarehouseNotCounting(db,from.id);
 const receipt=await get(item,'receipt');
 if(receipt.data.state!=='stored'||slotWarehouse(source,receipt.data.warehouseId)!==from.id||source===storageLocation(from.id,text(b.location)))fail('محل یا وضعیت بچ معتبر نیست.');
 guard('EXISTS(SELECT 1 FROM flow_slots WHERE location=? AND batch_id=? AND quantity>=?)',source,item,amount);
 guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='inventory_count' AND json_extract(data,'$.warehouseId')=? AND json_extract(data,'$.state') IN ('counting','review','awaiting_reopen'))",from.id);
 stmts.push(db.prepare('UPDATE flow_slots SET quantity=quantity-? WHERE location=? AND batch_id=?').bind(amount,source,item));
 place(from.id,b.location,item,amount,null);
 }else if(b.mode==='send'){
 const itemId=text(b.itemId),r:any=await db.prepare("SELECT * FROM records WHERE id=? AND kind IN ('batch','device')").bind(itemId).first();if(!r)fail('کالا یا محصول پیدا نشد.');const data=JSON.parse(r.payload);guard('EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)',r.id,r.payload);
 if(b.notes!==undefined&&(typeof b.notes!=='string'||b.notes.length>2000))fail('توضیحات باید حداکثر ۲۰۰۰ نویسه باشد.');
 const from=warehouse(text(b.fromWarehouseId),true),to=warehouse(text(b.toWarehouseId),false);if(from.id===to.id)fail('انبار مبدأ و مقصد باید متفاوت باشند.');await checkDestination(to,r.kind,r.id);let quantity:number,sourceLocation='';
 if(r.kind==='batch'){
 if(!warehouseAccess(u,'raw'))fail('دسترسی کالای آماده مصرف لازم است.',403);const receipt=await get(r.id,'receipt');if(receipt.data.state!=='stored'||data.status!=='تأیید'||receipt.data.expiry&&receipt.data.expiry<tehranDay())fail('فقط بچ پذیرفته‌شده و غیرمنقضی قابل انتقال است.');quantity=scaled(b.quantity);sourceLocation=text(b.sourceLocation);if(slotWarehouse(sourceLocation,receipt.data.warehouseId)!==from.id||!ownsSlot(u,ws,sourceLocation,receipt.data.warehouseId))fail('محل برداشت متعلق به انبار مبدأ نیست.',403);guard('EXISTS(SELECT 1 FROM flow_slots WHERE location=? AND batch_id=? AND quantity>=?)',sourceLocation,r.id,quantity);stmts.push(db.prepare('UPDATE flow_slots SET quantity=quantity-? WHERE location=? AND batch_id=?').bind(quantity,sourceLocation,r.id));entry(r.id,'raw',-quantity);
 }else{
 if(!warehouseAccess(u,'finished'))fail('دسترسی محصول نهایی لازم است.',403);const build=await get(r.id,'build');if(build.data.state!=='finished'||build.data.warehouseId!==from.id&&!(u.isAdmin&&!build.data.warehouseId))fail('محصول آزاد متعلق به انبار مبدأ انتخاب کنید.');quantity=1000;checks.push(capacityGuard(db,id,data.product,build.data.warehouseId,1));guard("EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse='finished' AND quantity=1000)",r.id);put(r.id,'build',{...build.data,state:'warehouse_transit',warehouseId:from.id,warehouseTransferId:id},build);entry(r.id,'finished',-quantity);
 }
 entry(r.id,'warehouse_transit:'+id,quantity);put(id,'warehouse_transfer',{itemId:r.id,kind:r.kind,name:data.part||data.productName||data.model,code:data.code,unit:data.unit||'دستگاه',quantity,fromWarehouseId:from.id,toWarehouseId:to.id,sourceLocation,state:'pending',by:u.name,actor:u.userId,at:now,notes:typeof b.notes==='string'?b.notes.slice(0,2000):''});
 }else if(b.mode==='receive'||b.mode==='cancel'){
 if(b.locationNote!==undefined&&(typeof b.locationNote!=='string'||b.locationNote.length>500))fail('یادداشت محل حداکثر ۵۰۰ نویسه است.');
 const transfer=await get(text(b.transferId),'warehouse_transfer'),d=transfer.data;if(d.state!=='pending')fail('این انتقال قبلاً تعیین تکلیف شده است.',409);const cancel=b.mode==='cancel',wid=cancel?d.fromWarehouseId:d.toWarehouseId;const destination=warehouse(wid,true);if(!cancel)await checkDestination(destination,d.kind,d.itemId);await assertWarehouseNotCounting(db,wid);const stage=d.kind==='batch'?'raw':'finished';if(!warehouseAccess(u,stage))fail('دسترسی نوع موجودی لازم است.',403);
 if(d.officeRequest)fail('انتقال فروش دفتر از درخواست تأمین پیگیری می‌شود.');if(d.kind==='batch'){if(!cancel){const receipt=await get(d.itemId,'receipt'),batch:any=await db.prepare("SELECT payload FROM records WHERE id=? AND kind='batch'").bind(d.itemId).first();if(!batch||JSON.parse(batch.payload).status!=='تأیید'||receipt.data.state!=='stored'||receipt.data.expiry&&receipt.data.expiry<tehranDay())fail('بچ دیگر قابل دریافت در موجودی آماده مصرف نیست؛ ابتدا تعیین تکلیف شود.');guard('EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)',d.itemId,batch.payload);}place(wid,cancel?displayLocation(d.sourceLocation):b.location,d.itemId,d.quantity,cancel?null:b.locationNote?.trim()??null);}else{const build=await get(d.itemId,'build');if(build.data.state!=='warehouse_transit'||build.data.warehouseTransferId!==transfer.id)fail('وضعیت محصول تغییر کرده است.',409);put(d.itemId,'build',{...build.data,state:'finished',warehouseId:wid,warehouseTransferId:null},build);}
 entry(d.itemId,'warehouse_transit:'+transfer.id,-d.quantity);entry(d.itemId,stage,d.quantity);put(transfer.id,'warehouse_transfer',{...d,state:cancel?'cancelled':'received',resolvedBy:u.name,resolvedActor:u.userId,resolvedAt:now,location:cancel?d.sourceLocation:d.kind==='batch'?storageLocation(wid,b.location):''},transfer);
 }else fail('نوع عملیات معتبر نیست.');
 const forms=await captureForm(id,'warehouse.'+b.mode,b,u);
 await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(id,'warehouse_'+b.mode,signature,u.userId,now),...(helper?.commit||[]),...checks,...await annualCountMovementStatements(db,id,b,countMovements),...stmts,...holdChecks(db,id,touched),...forms,db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,b.transferId||id,'warehouse_'+b.mode,signature,now)]);
 await drainAccountingQueue().catch(()=>{});
 return json({saved:true});
 }catch(e){return accessResponse(e)||Response.json({error:'موجودی یا وضعیت تغییر کرده است؛ هیچ تغییری ثبت نشد. تازه‌سازی کنید.'},{status:409});}}

export const GET=withServiceRolePreview(get);
export const POST=withServiceRolePreview(post);
