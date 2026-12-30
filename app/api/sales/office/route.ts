import {capacityGuard} from '@/lib/sale-quantity';
import {asciiDigits} from '@/lib/batch-number';
import {storage} from '@/lib/storage';
import {checkOrigin,accessResponse,requireAccess} from '@/lib/authorization';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {boundedBody} from '@/lib/firmware-storage';
import {dayAt,memberId} from '@/lib/duties';
import {salesManager,salesFinance,salesRep} from '@/lib/sales-access';
import {salesFail as fail,salesScope,salesLock,salesQuote,salesRows,salesBasePrice,integer,salesDecode} from '@/lib/sales';
import {salesAccounts} from '@/lib/sales-contract';
import {allocationPlan,termsPlan} from '@/lib/sales-network-contract';
import {enrollmentExpert} from '@/lib/sales-representative-enrollment';
import {warehouseDirectory,warehouseMember} from '@/lib/material-warehouses';
import {warehouseAccess,flowRole} from '@/lib/material-flow';
import {qmsReleaseSql,qmsDispatchGuard} from '@/lib/qms-release';
import {annualCountMovementStatements,assertWarehouseNotCounting,type CountMovement} from '@/lib/stocktake-lock';
import {buyerEvents,deliveryFromInvoice} from '@/lib/sale-accounting';
import {drainAccountingQueue} from '@/lib/accounting';
import {bankEntities,recordSalesBankMatch} from '@/lib/sales-bank';
import {bankCode,readyBankRowForPayment} from '@/lib/sales-bank-contract';
import {trainingContext} from '@/lib/training-context';

const required=(x:unknown,max=200)=>typeof x==='string'&&x.trim()&&x.length<=max?x.trim():fail('اطلاعات الزامی را کامل کنید.');
const json=(data:any)=>Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
const active=(r:any)=>r?.data.active&&!r.data.deletedAt;
const ruleKey=(p:string)=>'office-rule:'+p;

async function workspace(req:Request,write=false){
 try{
 const db=storage(),u=await requireAccess();
 if(write)checkOrigin(req);
 if(salesRep(u)||trainingContext.getStore()||u.permissions.serviceAgentId||u.permissions.hospitalCenterId)fail('دسترسی ندارید.',403);
 const b=write?JSON.parse(new TextDecoder().decode(await boundedBody(req,24000))):{},id=write?required(b.id):'',now=new Date().toISOString(),today=dayAt();
 if(write&&(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)||b.confirmed!==true))fail('شناسه و تأیید عملیات لازم است.');
 const checks:D1PreparedStatement[]=write?await salesLock(db,id):[],stmts:D1PreparedStatement[]=[],movements:CountMovement[]=[];
 const guard=(sql:string,...args:any[])=>checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,id));
 const lock=(r:any)=>guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',r.id,r.revision);
 const ws=await warehouseDirectory(),offices=ws.filter(w=>active(w)&&(w.data.directOffice||w.data.officeSourceId||w.data.postalSales));
 const mid=await memberId(u),expert=await enrollmentExpert(db,u),manager=salesManager(u),finance=salesFinance(u);
 const binding:any=mid&&await db.prepare("SELECT * FROM flow_entities WHERE id=? AND type='member_role_assignment'").bind('member-role-assignment:'+mid).first();
 const assigned=expert&&u.actingRole?.id==='home-sales'?u.actingRole.warehouseIds:expert&&binding&&!u.profileReview?JSON.parse(binding.data).bindings.find((x:any)=>x.profileId==='home-sales')?.warehouseIds||[]:[];
 const view=write?(b.mode==='post'?'postal':b.mode==='rule'?'manage':b.mode==='approve'?'finance':b.mode==='ship'?'store':'sell'):new URL(req.url).searchParams.get('view');
 const candidates=offices.map(office=>{
  const source=ws.find(w=>active(w)&&w.id===office.data.officeSourceId);
  const seller=assigned.includes(office.id);
  const store=!!(source&&flowRole(u,'inventory')&&warehouseAccess(u,'finished')&&warehouseMember(u,source,'inventory'));
  const postal=!!(office.data.postalSales&&!u.profileReview&&flowRole(u,'inventory')&&warehouseAccess(u,'finished')&&warehouseMember(u,office,'inventory'));
  return {office,source,seller,store,postal};
 }).filter(x=>view==='postal'?x.postal:view==='sell'?x.seller:view==='store'?x.store:view==='manage'?manager:view==='finance'?finance:x.seller||x.store||manager||finance);
 if(!expert&&!manager&&!finance&&!flowRole(u,'inventory'))fail('دسترسی ندارید.',403);
 const requested=write?b.officeId:new URL(req.url).searchParams.get('officeId');
 const selected=requested?candidates.find(x=>x.office.id===requested):candidates[0];
 if(!selected){
  if(write||requested)fail('مسئولیت این انبار به شما واگذار نشده است.',403);
  return json({configured:!!offices.length,enabled:false,expert});
 }
 if(write&&!requested&&candidates.length>1&&view!=='manage')fail('انبار فروش را انتخاب کنید.',400);
 const {office,source,seller,store,postal}=selected;
 if(write&&view==='postal'&&!requested)fail('انبار ارسال را مشخص کنید.');
 const choices=candidates.map(({office:w})=>({id:w.id,name:w.data.name}));
 const rows=await salesRows();
 const list=async(sql:string,...args:any[])=>(await db.prepare(sql).bind(...args).all()).results as any[];
 const extras=(await list("SELECT * FROM flow_entities WHERE type IN ('office_supply','office_rule') ORDER BY created DESC")).map(salesDecode);
 const rules=extras.filter(r=>r.type==='office_rule'),requests=extras.filter(r=>r.type==='office_supply'&&r.data.office===office.id);
 const stock=async(wid:string,product='')=>list(`SELECT f.id,f.revision,f.data,json_extract(r.payload,'$.code') code,json_extract(r.payload,'$.product') product
 FROM flow_entities f JOIN records r ON r.id=f.id JOIN inventory_balances i ON i.item_id=f.id AND i.warehouse='finished' AND i.quantity=1000
 WHERE f.type='build' AND r.kind='device' AND json_extract(f.data,'$.state')='finished' AND json_extract(f.data,'$.warehouseId')=?
 AND (?='' OR json_extract(r.payload,'$.product')=?) AND ${qmsReleaseSql.replace('qd.id=?','qd.id=f.id')} ORDER BY json_extract(f.data,'$.receivedAt'),f.id`,wid,product,product);
 const payments=(order:string)=>rows.filter(r=>r.type==='sales_payment'&&r.data.officeOrder===order);
 function account(o:any){
  const inv=salesAccounts(rows,o.data.agentId,today).invoices.find(x=>x.id===o.data.invoiceId);
  const receipts=payments(o.id);
  const cleared=receipts.filter(r=>r.data.state==='cleared'&&r.data.bankRowId&&r.data.agentId===o.data.agentId&&rows.some(x=>x.type==='sales_bank_row'&&x.id===r.data.bankRowId&&x.data.status==='matched'&&x.data.paymentId===r.id&&x.data.agentId===r.data.agentId&&x.data.accountId===r.data.receivingAccountId&&x.data.amount===r.data.amount));
  const cash=cleared.reduce((sum,r)=>sum+BigInt(r.data.amount),BigInt(0));
  return {received:String(cash),pending:receipts.some(r=>r.data.state==='pending'),remaining:inv?.remaining,ready:cash>=BigInt(o.data.officeCash)};
 }
 const accounts=async()=>list("SELECT id,revision,json_extract(data,'$.title') title FROM flow_entities WHERE type IN ('treasury_account','sales_receiving_account') AND json_extract(data,'$.kind')='bank' AND json_extract(data,'$.state')='active' AND json_extract(data,'$.currency')='IRR' AND json_extract(data,'$.profileTestOwner') IS NULL");
 if(!write){
  if(view==='postal'){
   const dispatches=rows.filter(o=>o.type==='sales_order'&&o.data.officeId===office.id&&o.data.delivery==='send'&&o.data.state==='office_reserved'&&(!o.data.termDays||o.data.creditBy)&&account(o).ready)
    .map(({id,data:d})=>({id,code:d.code,channel:d.channel,onlineRef:d.onlineRef,name:d.recipient.name,phone:d.recipient.phone,address:d.recipient.address,product:d.lines[0].name,productId:d.lines[0].productId,codes:d.officeDevices.map((x:any)=>x.code)}));
   return json({enabled:true,officeId:office.id,office:office.data.name,offices:choices,dispatches});
  }
  const buyerId=seller&&req?.url?new URL(req.url).searchParams.get('buyer')||'':'';
  if(buyerId)await salesScope(u,buyerId);
  const available=seller?await stock(office.id):[];
  const physical=seller?await list("SELECT json_extract(r.payload,'$.product') product,count(*) count,sum(CASE WHEN json_extract(f.data,'$.state')='reserved' THEN 1 ELSE 0 END) held FROM flow_entities f JOIN records r ON r.id=f.id JOIN inventory_balances i ON i.item_id=f.id AND i.warehouse='finished' AND i.quantity=1000 WHERE f.type='build' AND json_extract(f.data,'$.warehouseId')=? GROUP BY product",office.id):[];
  const items=seller||manager?(await list("SELECT id,payload FROM records WHERE kind='product' AND json_extract(payload,'$.status')='فعال' AND json_extract(payload,'$.productionMode')='routine'")).map(r=>{
   const p=JSON.parse(r.payload),rule=rules.find(x=>x.id===ruleKey(r.id));
   return {id:r.id,code:p.code,name:[p.name,p.model].filter(Boolean).join(' · '),free:available.filter(d=>d.product===r.id).length,physical:physical.find(x=>x.product===r.id)?.count||0,held:physical.find(x=>x.product===r.id)?.held||0,transit:requests.filter(x=>x.data.productId===r.id&&x.data.state==='transit').reduce((n,x)=>n+x.data.quantity,0),price:salesBasePrice(rows,r.id,'end_customer',today,buyerId)?.unitPrice,rule:rule?.data,revision:rule?.revision||0};
  }):[];
  const orders=rows.filter(o=>o.type==='sales_order'&&o.data.officeId===office.id&&o.data.state!=='cancelled'&&(finance||seller&&o.data.createdBy===u.userId)).reverse().map(o=>({...o,createdByMe:o.data.createdBy===u.userId,...account(o)}));
  return json({configured:true,enabled:true,postalSales:!!office.data.postalSales,seller,finance,store,manager,officeId:office.id,offices:choices,office:office.data.name,source:source?.data.name||"",items,orders,accounts:seller?await accounts():[],requests:store||seller?requests:[]});
 }
 const signature=JSON.stringify(b),prior:any=await db.prepare('SELECT actor,payload FROM inventory_operations WHERE id=?').bind(id).first();
 if(prior){if(prior.actor!==u.userId||prior.payload!==signature)fail('شناسه تکراری است.',409);return json({saved:true,repeated:true})}
 lock(office);if(source)lock(source);if(binding)lock(binding);
 const put=(key:string,type:string,data:any,old?:any)=>{
  if(old)lock(old);
  stmts.push(old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(data),now,key,old.revision):db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(key,type,JSON.stringify(data),now,now));
  return {id:key,type,data,revision:(old?.revision||0)+1,created:old?.created||now};
 };
 const get=async(key:string,type:string)=>{const r:any=await db.prepare('SELECT * FROM flow_entities WHERE id=? AND type=?').bind(key,type).first();if(!r)fail('پرونده پیدا نشد.',404);return salesDecode(r)};
 const entry=(item:string,stage:string,delta:number)=>{
  movements.push({itemId:item,stage,delta});
  if(delta<0)guard('EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse=? AND quantity=1000)',item,stage);
  stmts.push(db.prepare('INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,?,0) ON CONFLICT(item_id,warehouse) DO NOTHING').bind(item+'@'+stage,item,stage),db.prepare('UPDATE inventory_balances SET quantity=quantity+? WHERE item_id=? AND warehouse=?').bind(delta,item,stage),db.prepare('INSERT INTO inventory_entries(id,operation_id,item_id,warehouse,delta) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),id,item,stage,delta));
 };
 const scans=(quantity:number)=>{
  if(!Array.isArray(b.codes)||b.codes.length!==quantity||new Set(b.codes).size!==quantity||b.codes.some((x:any)=>typeof x!=='string'||!x.trim()))fail('همه سریال‌های متفاوت حواله را اسکن کنید.');
  return b.codes as string[];
 };
 const posting=b.mode==='post';
 const mode=posting?'exit':b.mode;
 if(posting?!postal:mode==='exit'&&office.data.postalSales)fail('ارسال پستی فقط از کارتابل انباردار همین انبار مجاز است.',403);
 if(mode==='order'&&office.data.postalSales&&b.delivery!=='send')fail('از این انبار فقط ارسال پستی مجاز است.');
 if(!(mode==='rule'?manager:mode==='ship'?store:mode==='approve'?finance:posting||seller))fail('این اقدام در مسئولیت شما نیست.',403);
 const productId=b.productId||'',rule=rules.find(r=>r.id===ruleKey(productId));
 if(['rule','request','order'].includes(mode)){
  const product:any=await db.prepare("SELECT payload FROM records WHERE id=? AND kind='product' AND json_extract(payload,'$.status')='فعال' AND json_extract(payload,'$.productionMode')='routine'").bind(required(productId)).first();
  if(!product)fail('محصول روتین فعال انتخاب کنید.');
  guard('EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)',productId,product.payload);
  if(mode==='rule'){
   if(b.revision!==(rule?.revision||0))fail('الگو تغییر کرده است.',409);
   put(ruleKey(productId),'office_rule',{productId,full:integer(b.full,0,9000),part:integer(b.part,0,9000),min:integer(b.min,100,10000),max:integer(b.max,1,365),by:u.userId},rule);
  }else{
   const quantity=integer(b.quantity,1,10);
   if(mode==='request'){
    if(!source)fail('ابتدا مبدأ تأمین کسری این انبار را در شناسنامه انبار تعیین کنید.',400);
    put(id,'office_supply',{office:office.id,source:source.id,productId,name:JSON.parse(product.payload).name,quantity,state:'requested',by:u.userId});
   }else{
    if(!rule||rule.revision!==b.revision)fail('الگوی مذاکره فعال نیست یا تغییر کرده است.',409);
    lock(rule!);
    const channel=b.channel??(office.data.postalSales?'phone':'in_person');
    if(!['in_person','phone','online'].includes(channel))fail('مسیر ثبت سفارش معتبر نیست.');
    const onlineRef=channel==='online'?asciiDigits(required(b.onlineRef,100)).trim().toLowerCase():'';
    if(channel==='online'){
     if(!onlineRef)fail('شماره سفارش سایت را وارد کنید.');
     if(rows.some(o=>o.type==='sales_order'&&o.data.onlineRef===onlineRef&&o.data.state!=='cancelled'))fail('این سفارش سایت قبلاً ثبت شده است.',409);
     guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='sales_order' AND json_extract(data,'$.onlineRef')=? AND json_extract(data,'$.state')<>'cancelled')",onlineRef);
    }
    const nationalId=asciiDigits(required(b.nationalId,10));
    if(!/^\d{10}$/.test(nationalId)||/^(\d)\1{9}$/.test(nationalId))fail('کد ملی مشتری باید ۱۰ رقم معتبر باشد.');
    let agent;
    if(b.customer){
     if(b.agentId||!mid)fail('اطلاعات مشتری را بررسی کنید.');
     const normalize=(value:string)=>asciiDigits(value).replace(/[\s()-]/g,'').replace(/^(\+98|0098)/,'0');
     const mobile=normalize(required(b.customer.mobile,30)),name=required(b.customer.name);
     if(!/^09\d{9}$/.test(mobile))fail('شماره همراه مشتری باید ۱۱ رقم و با ۰۹ باشد.');
     if(rows.some(row=>row.type==='sales_agent'&&row.data.kind==='end_customer'&&[row.data.mobile,row.data.phone].some(v=>typeof v==='string'&&normalize(v)===mobile)))
      fail('این شماره قبلاً ثبت شده است. صفحه را به‌روز کنید یا تخصیص مشتری را با مدیر فروش بررسی کنید.',409);
     // Commit this customer in the same batch as the stock reservation and quote.
     if(rows.some(r=>r.type==='sales_agent'&&r.data.kind==='end_customer'&&asciiDigits(String(r.data.nationalId||''))===nationalId))fail('این کد ملی قبلاً ثبت شده است. شماره همراه مشتری را بررسی کنید.',409);
     agent=put(crypto.randomUUID(),'sales_agent',{nationalId,name,contact:name,mobile,phone:mobile,address:b.delivery==='send'?required(b.address,2000):'',province:'',city:'',kind:'end_customer',origin:'direct_consumer',active:true,ownerId:mid,registeredBy:u.userId,creditLimit:'0',termDays:0});
    }else{
     agent=await salesScope(u,required(b.agentId));lock(agent);
    }
    const pct=integer(b.pct,rule!.data.min,10000),days=pct===10000?0:integer(b.days,1,rule!.data.max),off=integer(b.off,0,pct===10000?rule!.data.full:rule!.data.part);
    if(agent.data.kind!=='end_customer'||!agent.data.active)fail('مصرف‌کننده فعال انتخاب کنید.');
    if(agent.data.nationalId&&asciiDigits(String(agent.data.nationalId))!==nationalId)fail('کد ملی با مشخصات مشتری ثبت‌شده مطابقت ندارد.',409);
    if(!agent.data.nationalId){
     if(rows.some(r=>r.type==='sales_agent'&&r.data.kind==='end_customer'&&r.id!==agent.id&&asciiDigits(String(r.data.nationalId||''))===nationalId))fail('این کد ملی به مشتری دیگری تعلق دارد.',409);
     put(agent.id,'sales_agent',{...agent.data,nationalId},agent);
    }
    if(!b.address&&b.delivery==='send')fail('نشانی تحویل را وارد کنید.');
    const quote=await salesQuote(agent,[{productId,quantity}],rows,{salesChannel:'home_consumer',discountBps:off},true);
    if(quote.amount!==b.amount||quote.discountBps!==off)fail('مبلغ یا شرایط تخفیف تغییر کرده است. قیمت را بررسی کنید.',409);
    const terms={cashBps:pct,days},cash=BigInt(quote.amount)*BigInt(pct)/BigInt(10000);
    if(!cash)fail('سهم نقدی معتبر نیست.');
    const selected=(await stock(office.id,productId)).slice(0,quantity);
    if(selected.length!==quantity)fail(office.data.postalSales?'موجودی آزاد انبار برای ارسال کافی نیست.':'موجودی آزاد دفتر کافی نیست. درخواست تأمین ثبت کنید.',409);
    await assertWarehouseNotCounting(db,office.id);
    for(const r of selected){
     checks.push(await qmsDispatchGuard(r.id,id));
     put(r.id,'build',{...JSON.parse(r.data),state:'reserved',saleId:'office-sale:'+id},r);
    }
    if(!['pickup','send'].includes(b.delivery))fail('روش تحویل معتبر نیست.');
    const ship=b.delivery==='send';
    put(id,'sales_order',{...quote,channel,onlineRef,officeId:office.id,officeCash:String(cash),officeRule:rule!.revision,officeDevices:selected.map(r=>({id:r.id,code:r.code})),delivery:ship?'send':'pickup',recipient:{...quote.recipient,address:ship?required(b.address,2000):agent.data.address},code:'DS-'+id.slice(0,8),createdBy:u.userId,state:'office_reserved',salesTerms:terms,termDays:days,due:'',installments:[],discountPolicy:'office',milestone:'waiting_stock',notes:'',customerReference:''});
   }
  }
 }
 else if(['ship','receive','withdraw'].includes(mode)){
  const request=requests.find(r=>r.id===b.requestId);
  if(!request||request.data.state!==(mode==='receive'?'transit':'requested'))fail('وضعیت درخواست تغییر کرده است.',409);
  const d=request!.data;
  if(!source||d.source!==source.id)fail('مبدأ درخواست تغییر کرده است.',409);
  if(mode==='withdraw')put(request!.id,request!.type,{...d,state:'cancelled'},request);
  else{
   const codes=scans(d.quantity);
   await assertWarehouseNotCounting(db,mode==='ship'?source.id:office.id);
   if(mode==='ship'){
    checks.push(capacityGuard(db,id,d.productId,source.id,codes.length));
    const free=await stock(source.id,d.productId),items=[];
    for(const code of codes){
     const device=free.find(x=>x.code===code);
     if(!device)fail('سریال آزاد این مدل در انبار مبدأ نیست.');
     checks.push(await qmsDispatchGuard(device.id,id));
     const tid:string=id+':'+items.length;
     put(device.id,'build',{...JSON.parse(device.data),state:'warehouse_transit',warehouseTransferId:tid},device);
     entry(device.id,'finished',-1000);entry(device.id,'warehouse_transit:'+tid,1000);
     put(tid,'warehouse_transfer',{officeRequest:request!.id,itemId:device.id,kind:'device',name:d.name,code,unit:'دستگاه',quantity:1000,fromWarehouseId:source.id,toWarehouseId:office.id,state:'pending',by:u.name,actor:u.userId,at:now,sourceLocation:'',notes:''});
     items.push({code,id:device.id,tid});
    }
    put(request!.id,request!.type,{...d,state:'transit',items,shippedAt:now,shippedBy:u.userId},request);
   }else{
    for(const item of d.items){
     if(!codes.includes(item.code))fail('سریال با حواله پرند مطابقت ندارد.');
     const build=await get(item.id,'build'),transfer=await get(item.tid,'warehouse_transfer');
     if(build.data.state!=='warehouse_transit'||build.data.warehouseTransferId!==item.tid||transfer.data.state!=='pending'||transfer.data.toWarehouseId!==office.id)fail('حواله تغییر کرده است.',409);
     put(item.id,'build',{...build.data,state:'finished',warehouseId:office.id,receivedAt:now,receivedBy:u.name,warehouseTransferId:null},build);
     entry(item.id,'warehouse_transit:'+item.tid,-1000);entry(item.id,'finished',1000);
     put(item.tid,transfer.type,{...transfer.data,state:'received',resolvedBy:u.name,resolvedActor:u.userId,resolvedAt:now},transfer);
    }
    put(request!.id,request!.type,{...d,state:'received',receivedAt:now,receivedBy:u.userId},request);
   }
  }
 }else{
  const order=await get(required(b.orderId),'sales_order'),d=order.data;
  if(d.officeId!==office.id||d.state==='cancelled'||(posting?d.delivery!=='send':mode!=='approve'&&d.createdBy!==u.userId))fail('پرونده در دسترس نیست.',403);
  const agentId=d.agentId,agent=posting?await get(agentId,'sales_agent'):await salesScope(u,agentId),status=account(order),devices=d.officeDevices as {id:string;code:string}[];
  const reserved=d.state==='office_reserved',saleId='office-sale:'+order.id;
  const update=(patch:any)=>put(order.id,order.type,{...d,...patch},order);
  if(mode==='payment'){
   const accountId=required(b.accountId),bank=(await accounts()).find(x=>x.id===accountId);
   if(!bank||status.pending||reserved&&status.ready)fail('حساب مقصد یا وضعیت واریز معتبر نیست.');
   lock(bank);lock(order);
   const amount=reserved?String(BigInt(d.officeCash)-BigInt(status.received)):status.remaining;
   if(!amount||BigInt(amount)<=BigInt(0))fail('مانده‌ای برای واریز وجود ندارد.');
   const reference=required(b.reference),normalizedReference=bankCode(reference);
   if(!normalizedReference||rows.some(r=>r.type==='sales_payment'&&r.data.method==='bank'&&r.data.receivingAccountId===accountId&&bankCode(r.data.reference||'')===normalizedReference))fail('کد پیگیری نامعتبر یا تکراری است.',409);
   const claim={id,type:'sales_payment',created:now,revision:1,data:{agentId,officeOrder:order.id,officeId:office.id,method:'bank',receivingAccountId:accountId,amount,day:today,bank:bank.title,normalizedBank:bankCode(bank.title),reference,normalizedReference,state:'pending',submittedBy:u.userId,checkPurpose:'payment',fileId:'',notes:d.code,history:[]}};
   const all=await bankEntities([...rows,claim]);
   const ready=readyBankRowForPayment(claim,all);
   if(ready&&ready.match.agentId===agentId){
    const changes:any[]=[];
    recordSalesBankMatch({row:ready.row,match:{...ready.match,agentId},all,actorId:'system',operationId:id,now,today,
     put(key,type,data,old){
      const base=key===id?undefined:old;
      const next=put(key,type,data,base);
      changes.push({...next,old:base});
      const index=all.findIndex(r=>r.id===key);
      if(index<0)all.push(next);else all[index]=next;
     }});
    stmts.push(...buyerEvents(db,changes,all,u.userId,today));
   }else put(id,claim.type,claim.data);
  }else if(mode==='approve'){
   if(!reserved||!status.ready||!d.termDays||d.creditBy||d.createdBy===u.userId)fail('بررسی مستقل مالی پس از وصول سهم نقدی لازم است.');
   update({creditBy:u.userId,creditAt:now,creditEvidence:required(b.evidence,1000)});
  }else if(mode==='cancel'){
   if(!reserved||status.pending||status.ready||BigInt(status.received))fail('پس از اعلام یا وصول وجه، لغو مستقیم مجاز نیست.');
   for(const item of devices){
    const r=await get(item.id,'build');
    if(r.data.saleId!==saleId||r.data.state!=='reserved')fail('رزرو تغییر کرده است.',409);
    put(item.id,r.type,{...r.data,state:'finished',saleId:null},r);
   }
   update({state:'cancelled'});
  }else if(mode==='exit'||mode==='deliver'){
   const exit=mode==='exit',delivered=!exit||d.delivery==='pickup';
   if(exit?(!agent.data.active||!reserved||!status.ready||d.termDays&&!d.creditBy):d.state!=='office_transit')fail('مجوز خروج یا تحویل صادر نشده است.',409);
   const codes=exit?scans(devices.length):[];
   if(exit)lock(agent);
   if(exit)await assertWarehouseNotCounting(db,office.id);
   const invoiceId=exit?'shipment:'+id:d.invoiceId;
   const invoice=exit?put(invoiceId,'sales_invoice',{agentId,channel:d.channel,onlineRef:d.onlineRef,officeId:office.id,orderId:order.id,reference:'INV-'+d.code,day:today,lines:d.lines,amount:d.amount,discount:d.discount,province:d.recipient.province,salesTerms:d.salesTerms,openingId:'',installments:termsPlan(d.amount,d.salesTerms,today)}):await get(invoiceId,'sales_invoice');
   if(exit){
    const writes:any[]=[];
    rows.push(invoice);
    for(const payment of payments(order.id).filter(r=>r.data.state==='cleared')){
     const plan=allocationPlan(rows,agentId,payment.id,today);
     for(const part of plan.allocations){
      const row=put(id+':apply:'+writes.length,'sales_allocation',{agentId,creditId:payment.id,...part,policy:plan.policy,by:u.userId});
      rows.push(row);writes.push(row);
     }
    }
    if(writes.reduce((v,r)=>v+BigInt(r.data.amount),BigInt(0))<BigInt(d.officeCash))fail('اعتبار تخصیص‌یافته کافی نیست.',409);
    stmts.push(...buyerEvents(db,writes,rows,u.userId,today));
   }
   const old=exit?undefined:await get(saleId,'sale'),recipient=d.recipient,deviceIds=devices.map(x=>x.id);
   const sale=put(saleId,'sale',{...old?.data,channel:d.channel,onlineRef:d.onlineRef,officeId:office.id,owner:d.createdBy,invoiceId,salesOrderId:order.id,salesAgentId:agentId,partyId:agentId,productId:d.lines[0].productId,deviceIds,count:devices.length,recipient,deliveryMode:'sale',state:delivered?'delivered':'office_transit',dispatchedAt:old?.data.dispatchedAt||now,dispatchedActor:old?.data.dispatchedActor||u.userId,sourceWarehouses:[{id:office.id,name:office.data.name}],handedOverDeviceIds:delivered?deviceIds:[],...(delivered?{deliveredAt:now}:{tracking:required(b.tracking)})},old);
   for(const item of devices){
    const build=await get(item.id,'build');
    if(build.data.warehouseId!==office.id||build.data.saleId!==saleId||build.data.state!==(exit?'reserved':'in_transit')||exit&&!codes.includes(item.code))fail('سریال با رزرو دفتر مطابقت ندارد.',409);
    guard("EXISTS(SELECT 1 FROM records WHERE kind='device' AND id=? AND json_extract(payload,'$.product')=? AND json_extract(payload,'$.code')=?)",item.id,d.lines[0].productId,item.code);
    if(exit)checks.push(await qmsDispatchGuard(item.id,id));
    entry(item.id,exit?'finished':'in_transit',-1000);entry(item.id,delivered?'delivered':'in_transit',1000);
    put(item.id,'build',{...build.data,state:delivered?'delivered':'in_transit',recipient,dispatchedAt:build.data.dispatchedAt||now,...(delivered?{deliveredAt:now,customerName:recipient.name,customerMobile:recipient.phone,customerAddress:recipient.address}:{})},build);
    if(delivered){
     stmts.push(...deliveryFromInvoice(db,sale,item.id,today,u.userId,invoice));
     const info={serial:item.code,dealerCode:agentId,dealerName:recipient.name,dealerDate:today,invoice:invoiceId,customerName:recipient.name,customerMobile:recipient.phone,customerAddress:recipient.address,customerCity:recipient.city,notes:'فروش مستقیم دفتر'};
     stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'distribution',?,?)").bind('distribution:'+item.id,JSON.stringify(info),now));
    }
   }
   update({state:delivered?'approved':'office_transit',invoiceId,dispatchedAt:d.dispatchedAt||now,officeDelivered:delivered,...(exit&&!delivered?{tracking:sale.data.tracking}:{}),due:invoice.data.installments.at(-1).due,milestone:delivered?'delivered':'shipped'});
  }else fail('عملیات معتبر نیست.');
 }
 if(movements.length)checks.push(...await annualCountMovementStatements(db,id,b,movements));
 await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(id,'office_'+mode,signature,u.userId,now),...checks,...stmts,db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,b.orderId||b.requestId||id,'office_'+mode,signature,now)]);
 await drainAccountingQueue().catch(()=>{});
 return json({saved:true,id});
 }catch(e){const denied=accessResponse(e);if(denied)return denied;console.error('office-sale',e);return Response.json({error:'ثبت یا دریافت اطلاعات دفتر انجام نشد. وضعیت پرونده را به‌روز کنید.'},{status:503})}
}
export const GET=withServiceRolePreview((r:Request)=>workspace(r));
export const POST=withServiceRolePreview((r:Request)=>workspace(r,true));
