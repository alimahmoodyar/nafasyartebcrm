import {centralKeeperRoot} from '@/lib/warehouse-tree';
import {requireAccess,requireProfileAdmin,checkOrigin,AccessError,accessResponse} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {warehouseDirectory,warehouseMember} from '@/lib/material-warehouses';
import {internalWarehouseUser} from '@/lib/permissions';
import {assistantRequest,centralHelper} from '@/lib/warehouse-assistance';
import {helperOpening,openingGuard} from '@/lib/helper-opening';
import {POST as production} from '../../production/route';
import {boundedBody} from '@/lib/firmware-storage';
import {scaled} from '@/lib/production';
import {validWarehouseLocation} from '@/lib/warehouse-floor';
import {tehranDay} from '@/lib/serials';
import * as movements from '../movements/route';
import {POST as receipt} from '../../flow/route';
import {POST as photo} from '../../material-photos/route';

const json=(data:unknown)=>Response.json(data,{headers:{'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'}});
function fail(message='دسترسی این عملیات را ندارید.',status=403):never{throw new AccessError(message,status)}
function str(v:unknown,max=200):string{
 if(typeof v!=='string'||!v.trim()||v.length>max)fail('اطلاعات فرم کامل یا معتبر نیست.',400);
 return v.trim();
}
const conflict=()=>fail('وضعیت تغییر کرده؛ دوباره بررسی کنید.',409);
const decode=(r:any)=>({...r,data:JSON.parse(r.data)});
async function context(){
 const u=await requireAccess();
 if(u.profileReview||u.rolePreview||!internalWarehouseUser(u))fail();
 const db=storage(),now=new Date().toISOString();
 const members=(await db.prepare("SELECT id,name,permissions,subject,revision FROM app_members WHERE status='active'").all()).results as any[];
 const me=members.find(m=>'local:'+m.id===u.userId||m.subject&&m.subject===u.userId||m.id===u.userId);
 if(!u.isAdmin&&!me)fail();
 const ws=(await warehouseDirectory(undefined,members)).filter(w=>w.data.active&&!w.data.deletedAt);
 const helper=me?await centralHelper(db,me.id,ws):null;
 const list=ws.map(w=>({
  id:w.id,name:w.id===helper?.warehouseId?'انبار مرکزی':w.data.name,
  keeper:warehouseMember(u,w,'inventory'),helper:w.id===helper?.warehouseId
 })).filter(w=>w.keeper||w.helper);
 return {u,db,me,now,ws,helper,list};
}
type Context=Awaited<ReturnType<typeof context>>;
async function stock(c:Context,wid:string,request:Request){
 const res=await movements.GET(assistantRequest(new Request(new URL('/api/warehouse/movements',request.url)),c.u,wid));
 if(!res.ok)fail('دریافت موجودی ممکن نشد.',res.status);
 const data:any=await res.json();
 const items=data.stock.filter((s:any)=>s.warehouseId===wid);
 const incoming=data.transfers.filter((r:any)=>r.canReceive&&r.data.toWarehouseId===wid&&!r.data.officeRequest)
 .map(({id,data:d}:any)=>({id,name:d.name,code:d.code,quantity:d.quantity,unit:d.unit,kind:d.kind}));
 const catalog=(await c.db.prepare("SELECT id,json_extract(data,'$.code') code,json_extract(data,'$.name') name,json_extract(data,'$.unit') unit FROM flow_entities WHERE type='material' AND COALESCE(json_extract(data,'$.deletedAt'),'')='' ORDER BY code").all()).results;
 const pending=(await c.db.prepare("SELECT id,json_extract(data,'$.materialId') materialId,json_extract(data,'$.quantity') quantity,json_extract(data,'$.state') state FROM flow_entities WHERE type='receipt' AND json_extract(data,'$.quarantineWarehouseId')=? AND json_extract(data,'$.state') IN ('pending_qc','awaiting_qc_template','awaiting_relabel','awaiting_warehouse')").bind(wid).all()).results;
 return {items,incoming,catalog,pending};
}
export async function GET(request:Request){try{
 const params=new URL(request.url).searchParams;
 if(params.get('previewOpening')==='1'){
  await requireProfileAdmin();
  const user=await requireAccess();
  if(user.profileReview?.id!=='central-store-helper'||user.rolePreview||params.has('warehouseId'))fail();
  const central=centralKeeperRoot((await warehouseDirectory()).filter(w=>w.data.active&&!w.data.deletedAt));
  if(!central)fail('انبار مرکزی فعال پیدا نشد.',404);
  const queue=await helperOpening(storage(),central);
  return json({opening:queue?{items:queue.items,enabled:false,recent:[]}:null});
 }
 const c=await context(),wid=new URL(request.url).searchParams.get('warehouseId');
 const summary={accountId:c.u.userId,admin:c.u.isAdmin,warehouses:c.list};
 if(!wid)return json(summary);
 const role=c.list.find(w=>w.id===wid);if(!role)fail();
 if(new URL(request.url).searchParams.get('view')==='assign')fail();
 const w=c.ws.find(w=>w.id===wid)!;
 const team={...summary,keepers:w.inventoryMembers.map((m:any)=>m.name)};
 const work=(await c.db.prepare("SELECT * FROM flow_entities WHERE type='warehouse_helper_job' AND json_extract(data,'$.warehouseId')=? ORDER BY updated DESC").bind(wid).all()).results.map(decode)
 .filter(j=>role.keeper||j.data.by===c.u.userId)
 .map(({id,revision,data:d})=>({id,revision,...d,own:d.by===c.u.userId,canReview:d.state==='pending'&&role.keeper&&d.by!==c.u.userId&&d.memberId!==c.me?.id}));
 return json({...team,work,opening:await helperOpening(c.db,w),locations:w.data.locations||[],destinations:c.ws.filter(w=>w.id!==wid).map(w=>({id:w.id,name:w.data.name})),
 ...await stock(c,wid,request)});
 }catch(e){return accessResponse(e)||jsonError()}}
const jsonError=()=>Response.json({error:'عملیات انجام نشد. فهرست را تازه کنید.'},{status:409});
export async function POST(request:Request){try{
 checkOrigin(request);
 const c=await context(),{u,db,now,me}=c;
 const q=new URL(request.url).searchParams,upload=q.get('photo')==='1';
 const b=upload?{mode:'photo',warehouseId:q.get('warehouseId'),id:q.get('requestId'),materialId:q.get('materialId'),confirmed:true}:JSON.parse(new TextDecoder().decode(await boundedBody(request,16000)));
 const wid=str(b.warehouseId),id=str(b.id),w=c.ws.find(w=>w.id===wid),role=c.list.find(r=>r.id===wid);
 if(!w||!role||!upload&&b.mode==='photo')fail();
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)||b.confirmed!==true)fail('تأیید صریح عملیات لازم است.',400);
 const commit:D1PreparedStatement[]=[];
 const guard=(sql:string,...args:any[])=>commit.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,id));
 const check=(r:any)=>guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type=? AND revision=?)',r.id,r.type,r.revision);
 check(w);
 const activeMember=(m:any)=>guard("EXISTS(SELECT 1 FROM app_members WHERE id=? AND status='active' AND revision=?)",m.id,m.revision);
 if(!u.isAdmin)activeMember(me);
 const save=(key:string,type:string,data:any,old?:any)=>{
  if(old){check(old);commit.push(db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type=? AND revision=?').bind(JSON.stringify(data),now,key,type,old.revision))}
  else commit.push(db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(key,type,JSON.stringify(data),now,now));
  commit.push(db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,key,'warehouse_helper_'+b.mode,JSON.stringify(data),now));
 };
 const finish=async()=>{await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'warehouse_helper',?,?,?,1)").bind(id,JSON.stringify(b),u.userId,now),...commit]);return json({saved:true})};
 const review=['approve','return'].includes(b.mode);
 if(b.mode==='assign'||review&&!role.keeper)fail();
 if(!role.keeper){
  if(!c.helper||c.helper.warehouseId!==wid)fail();
  check(c.helper.binding);
 }
 const actor={by:u.userId,memberId:me?.id||'',byName:u.name,at:now,warehouseId:wid};
 if(b.mode==='opening_labels'){
  const materialId=str(b.materialId);
  const queue=await helperOpening(db,w);
  if(!queue?.enabled)fail('لیبل‌گذاری آغازین در این انبار باز نیست.',409);
  const item=queue.items.find(i=>i.id===materialId);
  if(!item)fail('این کالا در صف نیست یا بچ آن قبلاً صادر شده است. فهرست را تازه کنید.',409);
  if(!Array.isArray(b.locations)||!b.locations.length||b.locations.length>20)fail('محل ثبت‌شده را انتخاب کنید.',400);
  const locations=b.locations.map((v:any)=>{
   const location=str(v.location,100);
   if(!item.locations.includes(location))fail('محل انتخابی متعلق به این کالا نیست.',400);
   guard(openingGuard,wid,wid,wid,materialId,location);
   return {warehouseId:wid,location,manufacturerLot:v.manufacturerLot?str(v.manufacturerLot,200):''};
  });
  const next=new Request(request.url,{method:'POST',headers:{origin:request.headers.get('origin')||new URL(request.url).origin,'Content-Type':'application/json'},
   body:JSON.stringify({id,confirmed:true,mode:'opening_labels',materialId,locations})});
  return production(assistantRequest(next,u,wid,commit));
 }
 if(upload){
  const materialId=str(b.materialId);
  const linked="EXISTS(SELECT 1 FROM flow_entities r LEFT JOIN flow_slots s ON s.batch_id=r.id AND s.quantity>0 WHERE r.type='receipt' AND json_extract(r.data,'$.materialId')=? AND (CASE WHEN instr(s.location,'|')>0 THEN substr(s.location,1,instr(s.location,'|')-1) WHEN s.location IS NOT NULL THEN json_extract(r.data,'$.warehouseId') WHEN json_extract(r.data,'$.state') IN ('pending_qc','awaiting_qc_template','awaiting_relabel','awaiting_warehouse') THEN json_extract(r.data,'$.quarantineWarehouseId') END)=?)";
  if(!await db.prepare('SELECT 1 WHERE '+linked).bind(materialId,wid).first())fail();
  guard(linked,materialId,wid);
  save('wh-job:'+id,'warehouse_helper_job',{...actor,kind:'photo',materialId,state:'done'});
  return photo(assistantRequest(request,u,wid,commit));
 }
 let action:any;
 if(review){
  const row=await db.prepare("SELECT * FROM flow_entities WHERE id=? AND type='warehouse_helper_job'").bind(str(b.jobId)).first();
  if(!row)fail();
  const job=decode(row),d=job.data;
  if(d.warehouseId!==wid||d.by===u.userId||d.memberId&&d.memberId===me?.id)fail();
  if(d.state!=='pending'||job.revision!==b.revision)conflict();
  const back=b.mode==='return';
  save(job.id,job.type,{...d,state:back?'returned':'approved',reviewer:u.userId,reviewerName:u.name,acting:false,reviewedAt:now,feedback:back?str(b.feedback,500):'',operationId:id},job);
  if(back||['count','discrepancy'].includes(d.kind))return finish();
  action=d.action;
  if(!action||!['send','receive','receipt'].includes(action.mode))fail();
 }else{
  if(b.mode!=='submit')fail();
  const kind=str(b.kind),notes=b.notes?str(b.notes,500):'';
  const data=await stock(c,wid,request),item=data.items.find((s:any)=>s.key===b.key);
  let title='',unit='',quantity='',location='',destination='';
  const qty=()=>{const v=str(b.quantity,24);scaled(v);return v};
  if(kind==='receipt'){
   const material:any=data.catalog.find((m:any)=>m.id===b.materialId);if(!material)fail('کالا را انتخاب کنید.',400);
   title=material.code+' · '+material.name;unit=material.unit;quantity=qty();
   action={mode:kind,materialId:material.id,warehouseId:wid,quantity,day:b.day?str(b.day,10):tehranDay(),expiry:b.expiry?str(b.expiry,10):'',receiptVersion:2};
  }else if(kind==='receive'){
   const t=data.incoming.find((t:any)=>t.id===b.transferId);if(!t)conflict();
   title=t.code+' · '+t.name;quantity=String(t.quantity/1000);unit=t.unit;
   location=t.kind==='batch'?str(b.location,100):'';
   action={mode:kind,transferId:t.id,location};
  }else if(kind==='discrepancy'){
   title=str(b.notes,500);
   if(item)title=item.code+' · '+item.name;
  }else{
   if(!item||!['relocate','send','count'].includes(kind))fail('ردیف موجودی معتبر انتخاب کنید.',400);
   title=item.code+' · '+item.name;unit=item.unit;
   quantity=kind==='count'&&b.quantity==='0'?'0':kind!=='count'&&item.kind==='device'?'1':qty();
   if(kind!=='count'){
    if(scaled(quantity)>item.quantity)conflict();
    action={mode:kind,fromWarehouseId:wid,itemId:item.itemId,sourceLocation:item.location,quantity,notes};
    if(kind==='send'){
     const dest=c.ws.find(x=>x.id===b.toWarehouseId&&x.id!==wid);
     if(!dest)fail('مقصد را انتخاب کنید.',400);
     destination=dest.data.name;action.toWarehouseId=dest.id;
    }else{
     if(item.kind!=='batch')fail('جانمایی برای بچ است.',400);
     action.location=location=str(b.location,100);
    }
   }
  }
  if(location&&!validWarehouseLocation(location,w.data.locations||[]))fail('محل انبار معتبر نیست.',400);
  const immediate=kind==='relocate';
  save('wh-job:'+id,'warehouse_helper_job',{...actor,title,unit,quantity,kind,notes,location,destination,action,
   itemId:item?.itemId,sourceLocation:item?.location,state:immediate?'done':'pending'});
  if(!immediate)return finish();
 }
 // Construct the exact previously submitted operation. No reviewer-supplied payload is forwarded.
 const next=new Request(request.url,{method:'POST',headers:{origin:request.headers.get('origin')||new URL(request.url).origin,'Content-Type':'application/json'},body:JSON.stringify({...action,id,confirmed:true})});
 const scoped=assistantRequest(next,u,wid,commit);
 return action.mode==='receipt'?receipt(scoped):movements.POST(scoped);
 }catch(e){return accessResponse(e)||jsonError()}}
