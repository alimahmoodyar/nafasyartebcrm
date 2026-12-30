import {capacityGuard} from '@/lib/sale-quantity';
import {requireAccess,checkOrigin,AccessError,accessResponse} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {boundedBody} from '@/lib/firmware-storage';
import {warehouseDirectory,warehouseMember} from '@/lib/material-warehouses';
import {isCentralWarehouseRoot,warehouseDisplayName} from '@/lib/warehouse-tree';
import {warehouseAccess,entity} from '@/lib/material-flow';
import {internalWarehouseUser} from '@/lib/warehouse-custody';
import {inventoryWorkspaceScope} from '@/lib/member-cartable';
import {acceptsStock} from '@/lib/warehouse-receipt-policy';
import {qmsDispatchGuard} from '@/lib/qms-release';
import {assertWarehouseNotCounting,annualCountMovementStatements} from '@/lib/stocktake-lock';
import {tehranDay} from '@/lib/serials';
import {normalizeStockSearch} from '@/lib/warehouse-stock';

const json=(data:unknown)=>Response.json(data,{headers:{'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'}});
function fail(message:string,status=400):never {throw new AccessError(message,status);}
function required(value:unknown,max=200){
 if(typeof value!=='string'||!value.trim()||value.length>max)fail('اطلاعات درخواست را کامل کنید.');
 return value.trim();
}
async function access(request:Request){
 const u=await requireAccess();
 if(u.profileReview||u.rolePreview||!internalWarehouseUser(u)||!warehouseAccess(u,'finished'))fail('دسترسی خروج محصول ندارید.',403);
 const scope=await inventoryWorkspaceScope(u,request);
 const directory=await warehouseDirectory();
 const warehouses=directory.filter(w=>isCentralWarehouseRoot(w)&&w.data.active&&acceptsStock(w.data,'finished')
   &&(!scope||scope.ids.has(w.id))&&warehouseMember(u,w,'inventory')
   &&(u.isAdmin||u.permissions.warehouseResponsibilities?.some(g=>g.warehouseId===w.id&&g.role==='inventory')));
 if(!u.isAdmin&&!warehouses.length)fail('انبار مرکزی در اختیار این حساب نیست.',403);
 return {u,warehouses,directory};
}

export async function GET(request:Request){
 try{
  const {u,warehouses,directory}=await access(request);
  const params=new URL(request.url).searchParams;
  const view=params.get('view')||'requests';
  const db=storage();
  if(view==='transfers'&&u.isAdmin){
   const transfers=(await db.prepare("SELECT * FROM flow_entities WHERE type='warehouse_transfer' AND json_extract(data,'$.kind')='device' ORDER BY created DESC").all()).results.map(entity);
   const name=(id:string)=>warehouseDisplayName(directory.find(w=>w.id===id));
   return json({rows:transfers.map(({id,data:d})=>({id,serial:d.code,product:d.name,from:name(d.fromWarehouseId),to:name(d.toWarehouseId),at:d.at,by:d.by,state:d.state,recipient:d.resolvedBy,received:d.resolvedAt}))});
  }
  if(view!=='requests')fail('گزارش مجاز نیست.',403);
  const rows=(await db.prepare(`SELECT x.*,b.revision AS currentRevision,json_extract(b.data,'$.state') AS currentState,
    i.quantity AS balance FROM flow_entities x
    LEFT JOIN flow_entities b ON b.id=json_extract(x.data,'$.deviceId') AND b.type='build'
    LEFT JOIN inventory_balances i ON i.item_id=b.id AND i.warehouse='finished'
    WHERE x.type='special_product_exit' AND (?=1 OR json_extract(x.data,'$.warehouseId') IN (SELECT value FROM json_each(?)))
    ORDER BY x.updated DESC,x.id`).bind(u.isAdmin?1:0,JSON.stringify(warehouses.map(w=>w.id))).all<any>()).results;
  return json({warehouses:warehouses.map(w=>({id:w.id,name:warehouseDisplayName(w)})),rows:rows.map(r=>{
   const x=entity(r);
   return {id:x.id,revision:x.revision,data:x.data,stale:['pending','approved'].includes(x.data.state)&&(x.data.buildRevision!==r.currentRevision||r.currentState!=='finished'||r.balance!==1000)};
  })});
 }catch(e){return accessResponse(e)||Response.json({error:'اطلاعات خروج محصول دریافت نشد.'},{status:503});}
}

export async function POST(request:Request){
 try{
  checkOrigin(request);
  const {u,warehouses}=await access(request);
  const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,6000)));
  const {id,mode}=b;
  if(!/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(required(id,36))||b.confirmed!==true)fail('شناسه و تأیید عملیات لازم است.');
  if(!(u.isAdmin?['approve','reject']:['request','issue','cancel']).includes(mode))fail('این عملیات برای نقش شما مجاز نیست.',403);
  const db=storage(),now=new Date().toISOString(),kind='special_product_exit',signature=JSON.stringify(b);
  const w=warehouses.find(w=>w.id===b.warehouseId);
  if(!w)fail('انبار مرکزی مجاز را انتخاب کنید.',403);
  const allowed=['id','mode','confirmed','warehouseId',...(mode==='request'?['serial','recipient','reason']:['requestId','revision']),
   ...(mode==='issue'?['serial','receipt']:mode==='reject'?['note']:[])];
  if(Object.keys(b).some(k=>!allowed.includes(k)))fail('اطلاعات اضافی مجاز نیست.');
  const previous:any=await db.prepare('SELECT kind,actor,payload FROM inventory_operations WHERE id=?').bind(id).first();
  if(previous){
   if(previous.actor!==u.userId||previous.kind!==kind+'_'+mode||previous.payload!==signature)fail('شناسه برای عملیات دیگری ثبت شده است.',409);
   return json({saved:true,repeated:true});
  }
  const ops=[db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(id,kind+'_'+mode,signature,u.userId,now)];
  const guard=(sql:string,...args:any[])=>ops.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,id));
  guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='material_warehouse' AND revision=?)",w.id,w.revision);
  if(!u.isAdmin){
   const member:any=await db.prepare("SELECT id,permissions FROM app_members WHERE status='active' AND (id=? OR subject=?)").bind(u.userId.replace(/^local:/,''),u.userId).first();
   if(!member)fail('مسئول فعال انبار لازم است.',403);
   guard("EXISTS(SELECT 1 FROM app_members WHERE id=? AND status='active' AND permissions=?)",member.id,member.permissions);
  }
  const key=mode==='request'?kind+':'+id:required(b.requestId);
  let d:any={};
  if(mode!=='request'){
   const prior:any=await db.prepare("SELECT * FROM flow_entities WHERE id=? AND type='special_product_exit'").bind(key).first();
   if(!prior)fail('درخواست یافت نشد.',404);
   d=entity(prior).data;
   if(d.warehouseId!==w.id)fail('این درخواست مربوط به انبار دیگری است.',403);
   if(prior.revision!==b.revision||!(mode==='issue'?d.state==='approved':mode==='cancel'?['approved','pending'].includes(d.state):d.state==='pending'))fail('وضعیت درخواست تغییر کرده است. فهرست را تازه کنید.',409);
   if(u.isAdmin&&u.userId===d.requestedActor)fail('تأیید مستقل مدیر لازم است.',403);
   guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',key,prior.revision);
  }
  // Approval does not reserve stock. Bind the request to this exact custody revision.
  if(mode==='request'||mode==='approve'||mode==='issue'){
   const serial=mode==='request'?normalizeStockSearch(required(b.serial,100)).toUpperCase():d.serial;
   const matches=(await db.prepare(`SELECT r.id,r.payload,b.data,b.revision,i.quantity
    FROM records r JOIN flow_entities b ON b.id=r.id AND b.type='build'
    JOIN inventory_balances i ON i.item_id=r.id AND i.warehouse='finished'
    WHERE r.kind='device' AND upper(trim(json_extract(r.payload,'$.code')))=? AND json_extract(b.data,'$.warehouseId')=? AND i.quantity>0 LIMIT 2`).bind(serial,w.id).all<any>()).results;
   const device=matches[0];
   if(matches.length!==1||device.quantity!==1000)fail('سریال یکتای موجود در این انبار پیدا نشد.',409);
   const build=JSON.parse(device.data),record=JSON.parse(device.payload);
   if(build.state!=='finished'||(mode!=='request'&&(d.deviceId!==device.id||d.buildRevision!==device.revision)))fail('دستگاه رزرو شده یا وضعیت آن تغییر کرده است. درخواست را لغو و دوباره بررسی کنید.',409);
   guard("EXISTS(SELECT 1 FROM flow_entities b JOIN records r ON r.id=b.id JOIN inventory_balances i ON i.item_id=b.id WHERE b.id=? AND b.type='build' AND b.revision=? AND r.payload=? AND i.warehouse='finished' AND i.quantity=1000)",device.id,device.revision,device.payload);
   ops.push(await qmsDispatchGuard(device.id,id));
   if(mode==='request'){
    const free="NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='special_product_exit' AND json_extract(data,'$.deviceId')=? AND json_extract(data,'$.state') IN ('pending','approved'))";
    if(!await db.prepare('SELECT 1 WHERE '+free).bind(device.id).first())fail('برای این سریال درخواست باز وجود دارد.',409);
    guard(free,device.id);
    d={warehouseId:w.id,warehouseName:warehouseDisplayName(w),deviceId:device.id,buildRevision:device.revision,serial,product:record.productName||record.model||'',recipient:required(b.recipient,120),reason:required(b.reason,400),requestedAt:now,requestedBy:u.name,requestedActor:u.userId,state:'pending'};
   }
   if(mode==='issue'){
    if(normalizeStockSearch(required(b.serial,100)).toUpperCase()!==d.serial)fail('سریال تحویلی با مجوز یکی نیست.');
    await assertWarehouseNotCounting(db,w.id);
    guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='inventory_count' AND json_extract(data,'$.warehouseId')=? AND json_extract(data,'$.state') IN ('counting','review','awaiting_reopen'))",w.id);
    ops.push(capacityGuard(db,id,record.product,w.id,1));
    ops.push(...await annualCountMovementStatements(db,id,{requestId:key},[{itemId:device.id,stage:'finished',delta:-1000}]));
    Object.assign(d,{state:'issued',issuedAt:now,issuedBy:u.name,issuedActor:u.userId,receipt:required(b.receipt,120)});
    ops.push(
     db.prepare("UPDATE inventory_balances SET quantity=quantity-1000 WHERE item_id=? AND warehouse='finished'").bind(device.id),
     db.prepare("INSERT INTO inventory_entries(id,operation_id,item_id,warehouse,delta) VALUES(?,?,?,'finished',-1000)").bind(crypto.randomUUID(),id,device.id),
     db.prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type='build' AND revision=?").bind(JSON.stringify({...build,state:'special_issued',specialExitId:key}),now,device.id,device.revision),
     db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'event',?,?)").bind(crypto.randomUUID(),JSON.stringify({device:device.id,stage:'خروج خاص محصول',date:tehranDay(),operator:u.name,operationId:id,recipient:d.recipient,notes:d.reason+' · '+d.receipt}),now)
    );
   }
  }
  if(mode==='approve'||mode==='reject')Object.assign(d,{state:mode==='approve'?'approved':'rejected',decisionAt:now,decisionBy:u.name,decisionActor:u.userId,decisionNote:mode==='reject'?required(b.note,400):''});
  if(mode==='cancel')Object.assign(d,{state:'cancelled',cancelledBy:u.name,cancelledActor:u.userId,cancelledAt:now});
  const payload=JSON.stringify(d);
  ops.push(mode==='request'?db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(key,kind,payload,now,now)
   :db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(payload,now,key,b.revision),
   db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,key,kind+'_'+mode,payload,now));
  await db.batch(ops);
  return json({saved:true,requestId:key,state:d.state});
 }catch(e){return accessResponse(e)||Response.json({error:'ثبت خروج تأیید نشد. ابتدا وضعیت درخواست و سریال را دوباره بررسی کنید.'},{status:409});}
}
