import {accessResponse, checkOrigin, requireAccess} from '@/lib/authorization';
import {amount, fail, req} from '@/lib/after-sales';
import {custodyStock, prepareCustodyIssue} from '@/lib/material-custody';
import {officeRepairPartsRows, repairWarehouseScope} from '@/lib/office-repair-parts';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {transferStage} from '@/lib/office-supply';
import {supplyLock} from '@/lib/sourcing';
import {boundedBody} from '@/lib/firmware-storage';
import {storage} from '@/lib/storage';

const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{
 'Cache-Control':'private, no-store', Vary:'Cookie, Authorization'
}});

async function get(request:Request) {
 try{
  const actor=await requireAccess();
  const scope=await repairWarehouseScope(actor,request);
  if(!scope)fail('دسترسی تحویل از انبار مرکزی لازم است.',403);
  const params=new URL(request.url).searchParams;
  const caseId=req(params.get('case'));
  const [row]=await officeRepairPartsRows(scope.warehouseId,caseId);
  if(!row)fail('این درخواست باز انبار مرکزی پیدا نشد.',404);
  const db=storage();
  const open=row.parts.lines.filter(line=>line.delivered<line.quantity);
  const selected=open.find(line=>line.partCode===params.get('part'))||open[0];
  const material=await db.prepare("SELECT id, data, revision FROM flow_entities WHERE id=? AND type='material'").bind('material:'+selected.partCode).first<{id:string;data:string;revision:number}>();
  const stock=material?await custodyStock(actor,{...material,data:JSON.parse(material.data)},'',scope.ids):null;
  const lines=open.map(line=>({...line,stock:line===selected&&stock?stock.rows.map(row=>({id:row.id,code:row.batch.code,location:row.location,quantity:row.available})):[]}));
  return json({id:row.id,revision:row.revision,requestId:row.parts.id,supply:!!row.parts.supply,partCode:selected.partCode,lines});
 }catch(error){return accessResponse(error)||json({error:'دریافت موجودی درخواست تعمیر انجام نشد.'},503);}
}

async function post(request:Request) {
 try{
  checkOrigin(request);
  const actor=await requireAccess(),scope=await repairWarehouseScope(actor,request),db=storage();
  if(!scope)fail('دسترسی تحویل از انبار مرکزی لازم است.',403);
  const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,16000)));
  const id=req(b.id),caseId=req(b.caseId);
  if(!/^[a-f0-9-]{36}$/i.test(id)||b.confirmed!==true)fail('تأیید تحویل فیزیکی قطعه لازم است.');
  const signature=JSON.stringify(b),kind='office_repair_parts_issue';
  const prior=await db.prepare('SELECT kind, actor, payload FROM inventory_operations WHERE id=?').bind(id).first();
  if(prior){
   if(prior.kind!==kind||prior.actor!==actor.userId||prior.payload!==signature)fail('شناسه عملیات برای ثبت دیگری استفاده شده است.',409);
   return json({saved:true,repeated:true});
  }
  const lock=await supplyLock(db,id);
  const [row]=await officeRepairPartsRows(scope.warehouseId,caseId);
  if(!row)fail('درخواست تعمیر در کارتابل انبار باز نیست.',409);
  if(row.revision!==b.revision||row.parts.id!==b.requestId)fail('درخواست تغییر کرده است. فهرست را تازه کنید.',409);

  const partCode=req(b.partCode,12),line=row.parts.lines.find(line=>line.partCode===partCode);
  if(!line||line.delivered>=line.quantity)fail('این قطعه در مانده درخواست وجود ندارد.',409);
  const materialRecord=await db.prepare("SELECT id, data, revision FROM flow_entities WHERE id=? AND type='material'").bind('material:'+partCode).first<{id:string;data:string;revision:number}>();
  if(!materialRecord)fail('قطعه در تعاریف کالا پیدا نشد.',409);
  const material={...materialRecord,data:JSON.parse(materialRecord.data)};
  if(material.data.unit!==line.unit)fail('واحد ثبت‌شده برای کالا تغییر کرده است.',409);
  const cost=amount(b.costRial);
  const at=new Date().toISOString();
  const allocation={batchId:req(b.batchId),location:req(b.location,200),quantity:b.quantity,scannedCode:req(b.scannedCode,3000)};
  const issue=await prepareCustodyIssue(actor,id,{allocations:[allocation]},material,line.quantity-line.delivered,row.parts.supply?transferStage:'service:home:office',scope.ids);
  const delivery={id,partCode,batchId:allocation.batchId,code:issue.allocations[0].code,quantity:issue.total,at,by:actor.userId,...(row.parts.supply?{costRial:cost,requiresLogistics:true}:{})};
  line.delivered+=issue.total;
  row.parts.state=row.parts.lines.every(line=>line.delivered===line.quantity)?'complete':'partial';
  row.parts.deliveries.push(delivery);
  await db.batch([
   db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(id,kind,signature,actor.userId,at),
   ...lock,
   db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?) THEN guard ELSE 0 END WHERE id=?").bind(caseId,row.revision,id),
   ...issue.checks,
   ...issue.writes,
   ...(row.parts.supply?[]:[db.prepare("INSERT INTO service_lots(id,owner,domain,batch_id,quantity,unit_rial,created) VALUES(?,'office','home',?,?,?,?)").bind(id,allocation.batchId,issue.total,cost,at)]),
   db.prepare("UPDATE flow_entities SET data=json_set(data,'$.officePartsRequest',json(?)), revision=revision+1, updated=? WHERE id=? AND revision=?").bind(JSON.stringify(row.parts),at,caseId,row.revision),
   db.prepare('INSERT INTO access_audit(id, actor, target, action, after, at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.userId,caseId,kind,JSON.stringify(delivery),at)
  ]);
  return json({saved:true,complete:row.parts.state==='complete'});
 }catch(error){return accessResponse(error)||json({error:'موجودی یا درخواست تغییر کرده است. فهرست را تازه و دوباره بررسی کنید.'},409);}
}

export const GET=withServiceRolePreview(get);
export const POST=withServiceRolePreview(post);
