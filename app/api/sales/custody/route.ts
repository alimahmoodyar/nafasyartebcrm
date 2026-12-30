import {capacityGuard} from '@/lib/sale-quantity';
import {requireAccess,checkOrigin,AccessError,accessResponse} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {boundedBody} from '@/lib/firmware-storage';
import {warehouseDirectory,warehouseMember} from '@/lib/material-warehouses';
import {isCentralWarehouseRoot,warehouseDisplayName} from '@/lib/warehouse-tree';
import {warehouseAccess} from '@/lib/material-flow';
import {internalWarehouseUser} from '@/lib/warehouse-custody';
import {inventoryWorkspaceScope} from '@/lib/member-cartable';
import {acceptsStock} from '@/lib/warehouse-receipt-policy';
import {qmsDispatchGuard} from '@/lib/qms-release';
import {assertWarehouseNotCounting,annualCountMovementStatements} from '@/lib/stocktake-lock';
import {tehranDay} from '@/lib/serials';
import {normalizeStockSearch} from '@/lib/warehouse-stock';
import {salesStaff,salesRep,salesManager,salesScope,salesLock,salesEntity,salesDecode,liveSalesUser,sreq,sday,integer} from '@/lib/sales';
import {usesAssignedSalesAccounts} from '@/lib/sales-contract';
import {custodyConditions,custodyKinds} from '@/lib/sales-custody';
import {loanActions,loanModes,type LoanAction,type LoanState} from '@/lib/representative-loan';
import {trainingContext} from '@/lib/training-context';
import {memberId} from '@/lib/duties';

const json=(value:unknown)=>Response.json(value,{headers:{'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'}});
function fail(message:string,status=400):never{throw new AccessError(message,status)}
const serialKey=(s:string)=>normalizeStockSearch(s).replace(/\s+/g,'').toUpperCase();
const kind='representative_loan';
type Seat='staff'|'manager'|'agent'|'warehouse'|'audit';
async function scope(request:Request,desk:string,agentId:string){
 const u=await liveSalesUser(await requireAccess());
 if(u.profileReview||u.rolePreview||trainingContext.getStore()?.salesBankTest)fail('این عملیات فقط در کارتابل مسئول مجاز است.',403);
 let seat:Seat, buyer;
 if(desk==='warehouse'){
  if(u.isAdmin||salesRep(u)||!internalWarehouseUser(u)||!warehouseAccess(u,'finished'))fail('مسئول انبار مرکزی لازم است.',403);
  seat='warehouse';
 }else if(desk==='audit'&&u.isAdmin)seat='audit';
 else if(desk==='sales'){
  if(salesRep(u))seat='agent';
  else if(salesManager(u))seat='manager';
  else if(salesStaff(u))seat='staff';
  else fail('دسترسی امانت فروش ندارید.',403);
  if(!agentId&&seat!=='manager')fail('نماینده را انتخاب کنید.');
  if(agentId){
   buyer=await salesScope(u,agentId);
   if(!usesAssignedSalesAccounts(buyer.data.kind)||buyer.data.profileTestOwner)fail('پرونده نماینده یا عامل فروش لازم است.');
  }
 }else fail('کارتابل مجاز نیست.',403);
 const ws=seat==='warehouse'?await inventoryWorkspaceScope(u,request):null;
 const warehouses=['warehouse','staff'].includes(seat)?(await warehouseDirectory()).filter(w=>isCentralWarehouseRoot(w)&&w.data.active&&acceptsStock(w.data,'finished')
   &&(seat!=='warehouse'||(!ws||ws.ids.has(w.id))&&warehouseMember(u,w,'inventory')&&u.permissions.warehouseResponsibilities?.some(g=>g.warehouseId===w.id&&g.role==='inventory'))):[];
 if(seat==='warehouse'&&!warehouses.length)fail('انبار مرکزی در اختیار این حساب نیست.',403);
 return {u,seat,buyer,warehouses,member:u.isAdmin?'':await memberId(u)};
}
type Scope=Awaited<ReturnType<typeof scope>>;
function actions(ctx:Scope,d:any):LoanAction[]{
 const {seat,member,warehouses}=ctx;
 if(seat==='manager'&&d.state==='pending'&&member!==d.authorId&&ctx.u.userId!==d.author)return ['approve','revise','reject'];
 if(seat==='staff'){
  if(d.state==='revision')return ['correct'];
  if(['sent','held'].includes(d.state))return ['collect'];
 }
 if(seat==='agent'&&d.state==='sent')return ['ack'];
 if(seat==='warehouse'&&warehouses.some(w=>w.id===d.warehouseId)){
  if(d.state==='approved')return ['issue','release'];
  if(d.state==='collecting')return ['receive'];
 }
 return [];
}
export async function GET(request:Request){
 try{
  const p=new URL(request.url).searchParams,agentId=p.get('agentId')||'',ctx=await scope(request,p.get('desk')||'sales',agentId);
  const {seat,warehouses,buyer}=ctx,offset=integer(Number(p.get('offset')||0),0,10000000);
  const where=["type='representative_loan'"],values:string[]=[];
  if(agentId){where.push("json_extract(data,'$.agentId')=?");values.push(agentId)}
  if(seat==='warehouse'){
   where.push("json_extract(data,'$.warehouseId') IN (SELECT value FROM json_each(?)) AND json_extract(data,'$.state') IN ('approved','collecting')");
   values.push(JSON.stringify(warehouses.map(w=>w.id)));
  }else if(seat==='agent')where.push("json_extract(data,'$.state') IN ('sent','held','collecting','returned')");
  else if(seat==='manager'&&!agentId)where.push("json_extract(data,'$.state')='pending'");
  const list=(await storage().prepare("SELECT id,revision,data FROM flow_entities WHERE "+where.join(' AND ')+" ORDER BY updated DESC,id LIMIT 16 OFFSET ?").bind(...values,offset).all()).results;
  const rows=list.slice(0,15).map(raw=>{
   const {id,revision,data:d}=salesDecode(raw);
   const {state,agentId,buyer,name,kind,serial,quantity,source,day,reference,warehouseId,warehouse,condition,receipt,issuedDay,ackDay,returnedDay,returnReference}=d;
   return {id,revision,state,agentId,buyer,name,kind,serial,quantity,source,day,reference,warehouseId,warehouse,condition,receipt,issuedDay,ackDay,returnedDay,returnReference,
    ...(['manager','staff','audit'].includes(seat)?{submittedBy:d.submittedBy,decidedBy:d.decidedBy,note:d.note}:{}),actions:actions(ctx,d)};
  });
  return json({rows,more:list.length>15,canSubmit:seat==='staff'&&!!buyer?.data.active&&buyer.data.custodyRecall?.state!=='open',
   warehouses:seat==='staff'?warehouses.map(w=>({id:w.id,name:warehouseDisplayName(w)})):[]});
 }catch(e){return accessResponse(e)||Response.json({error:'دریافت درخواست‌های امانت انجام نشد.'},{status:503})}
}

// Match legacy serials including Persian digits, without altering any previous records.
function canonical(column:string){
 let s="upper(replace(replace(replace(replace("+column+",' ',''),char(9),''),char(10),''),char(13),''))";
 for(const digits of ['۰۱۲۳۴۵۶۷۸۹','٠١٢٣٤٥٦٧٨٩'])[...digits].forEach((v,i)=>{s="replace("+s+",'"+v+"','"+i+"')"});
 return s;
}
const code=canonical("json_extract(r.payload,'$.code')");
const serial=canonical("json_extract(data,'$.serial')");
const openSerial="NOT EXISTS(SELECT 1 FROM flow_entities WHERE type IN ('sales_custody_item','sales_bank_terminal','representative_loan') AND id<>? AND "+serial+"=? AND ((type='representative_loan' AND json_extract(data,'$.state') IN ('pending','approved')) OR (type<>'representative_loan' AND NOT coalesce(length(json_extract(data,'$.returnedDay')),0))))";
const physical="NOT EXISTS(SELECT 1 FROM records r JOIN inventory_balances i ON i.item_id=r.id WHERE r.kind='device' AND "+code+"=? AND i.quantity<>0)";
const noExit="NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='special_product_exit' AND json_extract(data,'$.deviceId')=? AND json_extract(data,'$.state') IN ('pending','approved'))";

export async function POST(request:Request){
 try{
  checkOrigin(request);
  const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,7000)));
  const {id,mode}=b as {id:string;mode:LoanAction};
  if(b.confirmed!==true||!Object.hasOwn(loanActions,mode)||!/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(id))fail('شناسه و تأیید صریح لازم است.');
  const db=storage(),now=new Date().toISOString(),today=tehranDay(),signature=JSON.stringify(b);
  const keeper=['issue','receive','release'].includes(mode);
  const ctx=await scope(request,keeper?'warehouse':'sales',keeper?'':sreq(b.agentId));
  const {u,seat,warehouses,member}=ctx;
  const key=mode==='submit'?kind+':'+id:sreq(b.requestId);
  const old=mode==='submit'?null:await salesEntity(key,kind);
  if(old&&(keeper?!warehouses.some(w=>w.id===old.data.warehouseId):old.data.agentId!==ctx.buyer?.id))fail('درخواست در اختیار شما نیست.',403);
  const prior:any=await db.prepare("SELECT actor,payload FROM inventory_operations WHERE id=?").bind(id).first();
  if(prior){
   if(prior.actor!==u.userId||prior.payload!==signature)fail('شناسه تکراری با اطلاعات متفاوت.',409);
   return json({saved:true,repeated:true,requestId:key});
  }
  if(old){
   if(old.revision!==b.revision)fail('وضعیت درخواست تغییر کرده است. فهرست را تازه کنید.',409);
   if(!actions(ctx,old.data).includes(mode))fail('این مرحله در اختیار شما نیست.',403);
  }else if(seat!=='staff')fail('ثبت اولیه با کارشناس فروش است.',403);
  const ops=[db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)").bind(id,kind+'_'+mode,signature,u.userId,now),...await salesLock(db,id)];
  const guard=(sql:string,...args:any[])=>ops.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,id));
  const check=async(sql:string,message:string,...args:any[])=>{
   if(!await db.prepare('SELECT 1 WHERE '+sql).bind(...args).first())fail(message,409);
   guard(sql,...args);
  };
  if(!u.isAdmin){
   const active:any=await db.prepare("SELECT permissions FROM app_members WHERE id=? AND status='active'").bind(member||'').first();
   if(!active)fail('حساب فعال لازم است.',403);
   guard("EXISTS(SELECT 1 FROM app_members WHERE id=? AND status='active' AND permissions=?)",member,active.permissions);
  }
  const lock=(r:any)=>guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)",r.id,r.revision);
  const put=(target:string,type:string,data:any,previous?:any)=>{
   if(previous){
    lock(previous);
    ops.push(db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=? AND type=?').bind(JSON.stringify(data),now,target,previous.revision,type));
   }else ops.push(db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(target,type,JSON.stringify(data),now,now));
  };
  const buyer=ctx.buyer||await salesEntity(old!.data.agentId,'sales_agent');
  lock(buyer);
  const trace={mode,at:now,actor:u.userId,by:u.name};
  let d:any={...old?.data},state:LoanState=d.state;
  if(['submit','correct','approve','issue'].includes(mode)&&(!buyer.data.active||!usesAssignedSalesAccounts(buyer.data.kind)||buyer.data.custodyRecall?.state==='open'))fail('نماینده غیرفعال است یا جمع‌آوری امانت در جریان است.',409);
  if(mode==='submit'||mode==='correct'){
   if(!Object.hasOwn(loanModes,b.source)||!Object.hasOwn(custodyKinds,b.kind)||b.kind==='pos')fail('نوع تحویل یا کالا معتبر نیست.');
   const day=sday(b.day),qty=integer(b.quantity,1,10000),sn=b.serial?serialKey(sreq(b.serial,100)):'';
   if(day>today||b.kind==='demo'&&!sn||sn&&qty!==1)fail('تاریخ غیرآینده و برای دستگاه یک سریال یکتا لازم است.');
   const w=warehouses.find(w=>w.id===b.warehouseId);
   if(b.source==='new'&&!w)fail('انبار مرکزی مبدأ را انتخاب کنید.');
   if(w)lock(w);
   state='pending';
   d={agentId:buyer.id,buyer:buyer.data.name,kind:b.kind,source:b.source,serial:sn,quantity:qty,name:sreq(b.name,140),reference:sreq(b.reference,200),day,
    warehouseId:w?.id||'',warehouse:w?warehouseDisplayName(w):'',author:u.userId,authorId:member,submittedBy:u.name};
  }
  const linked=d.source==='new'&&d.kind==='demo';
  if(mode==='approve'||mode==='revise'||mode==='reject'){
   state=mode==='approve'?(d.source==='historical'?'sent':'approved'):mode==='reject'?'rejected':'revision';
   d.decidedBy=u.name;d.note=mode==='approve'?'':sreq(b.note,400);
  }
  if(mode==='release'){state='revision';d.note=sreq(b.note,400)}
  if(['submit','correct','approve','issue'].includes(mode)&&d.serial){
   await check(openSerial,'برای این سریال امانت یا درخواست باز وجود دارد.',key,d.serial);
   if(!linked)await check(physical,'این سریال در موجودی ثبت شده است. سابقه و خروج قبلی را بررسی کنید.',d.serial);
  }
  if(mode==='issue'||mode==='receive'){
   if(b.physical!==true||d.serial&&serialKey(sreq(b.serial,100))!==d.serial||b.quantity!==d.quantity)fail('سریال، تعداد و تأیید تحویل فیزیکی لازم است.');
   const w=warehouses.find(w=>w.id===d.warehouseId)!;
   lock(w);
   await assertWarehouseNotCounting(db,w.id);
   guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='inventory_count' AND json_extract(data,'$.warehouseId')=? AND json_extract(data,'$.state') IN ('counting','review','awaiting_reopen'))",w.id);
   if(mode==='issue'){
    state='sent';d.receipt=sreq(b.receipt,120);d.issuedDay=today;
   }else{
    if(!Object.hasOwn(custodyConditions,b.condition))fail('وضعیت سلامت لازم است.');
    state='returned';d.returnReference=sreq(b.receipt,120);d.condition=b.condition;d.returnedDay=today;
   }
  }
  if(linked&&['submit','correct','approve','issue','receive'].includes(mode)){
   const matches=(await db.prepare("SELECT r.id,r.payload,b.data,b.revision,i.quantity FROM records r JOIN flow_entities b ON b.id=r.id AND b.type='build' JOIN inventory_balances i ON i.item_id=r.id AND i.warehouse='finished' WHERE r.kind='device' AND "+code+"=? LIMIT 2").bind(d.serial).all<any>()).results;
   if(matches.length!==1)fail('سریال یکتای محصول نهایی یافت نشد.',409);
   const device=matches[0],record=JSON.parse(device.payload),build=JSON.parse(device.data),back=mode==='receive';
   if(build.warehouseId!==d.warehouseId||(!['submit','correct'].includes(mode)&&(d.deviceId!==device.id||d.buildRevision!==device.revision)))fail('انبار یا نسخه دستگاه تغییر کرده است. سریال را دوباره بررسی کنید.',409);
   if(back?(device.quantity!==0||build.state!=='representative_loan'||build.loanId!==key):(device.quantity!==1000||build.state!=='finished'))fail('وضعیت دستگاه برای این تحویل معتبر نیست یا رزرو شده است.',409);
   guard("EXISTS(SELECT 1 FROM records r JOIN inventory_balances i ON i.item_id=r.id WHERE r.id=? AND r.payload=? AND i.warehouse='finished' AND i.quantity=?)",device.id,device.payload,device.quantity);
   lock(device);
   d.deviceId=device.id;d.buildRevision=device.revision;
   d.name=record.productName||record.model||d.name;
   if(!back){
    await check(noExit,'این سریال درخواست خروج خاص باز دارد.',device.id);
    ops.push(await qmsDispatchGuard(device.id,id));
   }
   if(mode==='issue'||back){
    if(!back)ops.push(capacityGuard(db,id,record.product,build.warehouseId,1));
    const stage=back?'quarantine':'finished',delta=back?1000:-1000;
    if(back){
     if(!warehouseAccess(u,'quarantine'))fail('دسترسی دریافت در قرنطینه لازم است.',403);
     await check(physical,'سریال از قبل در موجودی است.',d.serial);
     ops.push(db.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,'quarantine',0) ON CONFLICT(id) DO NOTHING").bind(device.id+'@quarantine',device.id));
    }
    ops.push(...await annualCountMovementStatements(db,id,{requestId:key},[{itemId:device.id,stage,delta}]),
     db.prepare("UPDATE inventory_balances SET quantity=quantity+? WHERE item_id=? AND warehouse=?").bind(delta,device.id,stage),
     db.prepare("INSERT INTO inventory_entries(id,operation_id,item_id,warehouse,delta) VALUES(?,?,?,?,?)").bind(crypto.randomUUID(),id,device.id,stage,delta),
     db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'event',?,?)").bind(crypto.randomUUID(),JSON.stringify({device:device.id,stage:back?'دریافت امانت در قرنطینه':'خروج امانی نماینده',date:today,operator:u.name,operationId:id,notes:d.buyer+' · '+(back?d.returnReference:d.receipt)}),now));
    put(device.id,'build',{...build,state:back?'loan_return_quarantine':'representative_loan',loanId:key,...(back?{loanCondition:d.condition}:{})},device);
    d.buildRevision++;
   }
  }

  const assetId='loan-item:'+key;
  if(mode==='issue'||(mode==='approve'&&d.source==='historical')){
   put(assetId,'sales_custody_item',{agentId:d.agentId,loanId:key,kind:d.kind,name:d.name,serial:d.serial,quantity:d.quantity,
    handedDay:d.issuedDay||d.day,issueReference:d.receipt||d.reference,history:[trace]});
  }
  if(mode==='ack'){state='held';d.ackDay=today}
  if(mode==='collect'){
   state='collecting';
   const w=warehouses.find(w=>w.id===(d.warehouseId||b.warehouseId));
   if(!w)fail('انبار مرکزی دریافت‌کننده را انتخاب کنید.');
   lock(w);d.warehouseId=w.id;d.warehouse=warehouseDisplayName(w);
  }
  if(mode==='receive'){
   const asset=await salesEntity(assetId,'sales_custody_item');
   if(asset.data.loanId!==key||asset.data.agentId!==buyer.id||asset.data.returnedDay||asset.data.returnedQuantity)fail('اطلاعات امانت تغییر کرده است.',409);
   put(assetId,asset.type,{...asset.data,returnedDay:today,returnedQuantity:d.quantity,returnCondition:d.condition,returnReference:d.returnReference,
    returns:[{day:today,quantity:d.quantity,condition:d.condition,reference:d.returnReference}],history:[...asset.data.history,trace]},asset);
   if(buyer.data.custodyRecall?.state==='open'&&!await db.prepare("SELECT 1 FROM flow_entities WHERE type IN ('sales_custody_item','sales_bank_terminal') AND id<>? AND json_extract(data,'$.agentId')=? AND NOT coalesce(length(json_extract(data,'$.returnedDay')),0) AND (type='sales_custody_item' OR json_extract(data,'$.active') OR length(json_extract(data,'$.handedDay'))) LIMIT 1").bind(assetId,buyer.id).first()){
    put(buyer.id,buyer.type,{...buyer.data,custodyRecall:{...buyer.data.custodyRecall,state:'completed',closedDay:today}},buyer);
   }
  }
  d.state=state;
  put(key,kind,d,old);
  ops.push(db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,key,kind+'_'+mode,JSON.stringify(d),now));
  await db.batch(ops);
  return json({saved:true,requestId:key,state});
 }catch(e){return accessResponse(e)||Response.json({error:'ثبت انجام نشد. وضعیت درخواست و موجودی را تازه کنید.'},{status:409})}
}
