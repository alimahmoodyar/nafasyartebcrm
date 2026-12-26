import {integer,money,salesFail as fail,sday,sreq,stxt} from './sales';
import {cutoverStart,cutoverOrderId,type DeliveryStep} from './sales-cutover-progress';
import {bankCode} from './sales-bank-contract';
import {cutoverDateAllows} from './sales-contract';
import {solarParts,solarToIso} from './persian-date';

export async function cutoverOperation(ctx:{
 db:D1Database; rows:any[]; buyer:any; actor:string; role:'buyer'|'finance'|'staff'; body:any; today:string; now:string;
 guardOrder?:(id:string,revision:number)=>void;
 put:(id:string,type:string,data:any,old?:any)=>unknown;
}){
 const {db,rows,buyer,actor,role,body:b,today,now,put}=ctx;
 const agentId=buyer.id,key='cutover:'+agentId,old=rows.find(x=>x.id===key),prior=old?.data;
 if(!buyer.data.active||!['representative','reseller','branch'].includes(buyer.data.kind))fail('خریدار فعال را انتخاب کنید.');
 if((old?.revision??0)!==b.revision||(prior?.state==='approved'&&b.decision!=='plan'))fail('پرونده تغییر کرده یا قبلاً منتقل شده است.',409);
 const action=b.decision;
 function schedule(value:unknown,total:number,previous:DeliveryStep[]=[],sent=0){
  if(!Array.isArray(value)||value.length>100)fail('حداکثر ۱۰۰ نوبت برای هر تعهد مجاز است.');
  let count=0,last='',covered=0;
  const steps=(value as any[]).map((part,i)=>{
   const day=sday(part?.day),quantity=integer(part?.quantity,1,1000000);
   if(day<=last)fail('نوبت‌ها را به ترتیب تاریخ و هر روز را در یک ردیف وارد کنید.');
   if(day<today&&(previous[i]?.day!==day||previous[i]?.quantity!==quantity))fail('موعد جدید نمی‌تواند پیش از امروز باشد.');
   last=day;count+=quantity;
   return {day,quantity};
  });
  for(const [i,p] of previous.entries()){
   if(covered>=sent)break;
   if(p.day!==steps[i]?.day||p.quantity!==steps[i]?.quantity)fail('برنامهٔ نوبتی که ارسال آن شروع شده قابل تغییر نیست.',409);
   covered+=p.quantity;
  }
  if(count>total)fail('تعداد برنامه بیش از ماندهٔ تعهد است.');
  return steps;
 }
 if(action==='plan'){
  if(role!=='staff'||!old||prior.state!=='approved')fail('برنامهٔ تحویل پس از تأیید مالی در اختیار فروش است.',403);
  const index=integer(b.lineIndex,0,99),line=prior.orders[index];
  const order=rows.find(x=>x.type==='sales_order'&&x.id===cutoverOrderId(old,index));
  if(!line||!order||order.data.agentId!==agentId||order.data.state!=='approved'||!order.data.invoiceOnDispatch||order.data.lines[0]?.productId!==line.productId||order.revision!==b.orderRevision)fail('تعهد تغییر کرده است. دوباره باز کنید.',409);
  const sent=order.data.invoicedQuantity||0;
  if(sent>=line.quantity)fail('این تعهد ارسال شده است.',409);
  const previous=line.schedule||[];
  ctx.guardOrder?.(order.id,order.revision);
  const steps=schedule(b.schedule,line.quantity,previous,Math.max(0,sent-(line.shippedBeforePlan||0)));
  const priorCovered=previous.reduce((s:number,p:DeliveryStep)=>s+p.quantity,0);
  const already=Math.max(line.shippedBeforePlan||0,sent-priorCovered);
  if(steps.reduce((s,p)=>s+p.quantity,0)>line.quantity-already)fail('جمع نوبت‌ها از ماندهٔ تعهد بیشتر است.');
  const orders=prior.orders.map((p:any,i:number)=>i===index?{...p,schedule:steps,shippedBeforePlan:already}:p);
  put(key,old.type,{...prior,stageSince:cutoverStart(old),orders,
   scheduleHistory:[...(prior.scheduleHistory||[]),{index,previous,steps,actor,at:now}]},old);
  return key;
 }
 function validateReferences(balances:any[],guarantees:any[]){
  const used=new Set(rows.filter(r=>r.type==='sales_payment'&&r.data.agentId===agentId&&r.data.method==='check').map(r=>bankCode(r.data.reference||'')));
  for(const g of guarantees)if(g.kind==='check')used.add(bankCode(g.reference));
  for(const row of balances)for(const check of row.checks||[]){
   const number=bankCode(check.reference);
   if(!number)fail('شماره چک یا شناسه صیادی را وارد کنید.');
   if(used.has(number))fail('شماره چک یا شناسه صیادی برای این خریدار تکراری است.',409);
   used.add(number);
  }
 }
 if(['draft','submit'].includes(action)){
  if(role!=='staff'||old&&!['draft','returned'].includes(prior.state))fail('امکان ویرایش این پرونده را ندارید.',403);
  const draft=action==='draft',asOf=sday(b.asOf),year=solarParts(asOf).year,start=solarToIso(year,1,1);
  if(asOf>today||year!==solarParts(today).year)fail('تاریخ مبنا باید در سال جاری و تا امروز باشد.');
  const list=(v:any)=>{if(!Array.isArray(v)||v.length>100)fail('حداکثر ۱۰۰ ردیف در هر بخش مجاز است.');return v as any[]};
  const text=(v:any)=>draft?stxt(v||'',200):sreq(v,200);
  const qty=(v:any)=>draft&&v==null?null:integer(v,1,1000000);
  const value=(v:any)=>draft&&!v?'':money(v,true);
  const date=(v:any)=>draft&&!v?'':sday(v);
  const choice=(v:any,opts:string[])=>{if(!opts.includes(v)&&!(draft&&v===''))fail('نوع ردیف معتبر نیست.');return v as string};
  if(buyer.data.kind==='branch'&&(list(b.orders).length||list(b.purchases).length||list(b.balances).length))fail('برای شعبه فقط ثبت تضامین مجاز است.');
  const orders=list(b.orders).map((x,i)=>({productId:text(x.productId),quantity:qty(x.quantity),...(x.schedule!==undefined?{schedule:schedule(x.schedule,qty(x.quantity)||0,prior?.orders?.[i]?.productId===x.productId?prior.orders[i].schedule:[])}:{}),unitPrice:value(x.unitPrice),termDays:draft&&x.termDays==null?null:integer(x.termDays,0,3650),terms:stxt(x.terms||'',200)}));
  const purchases=list(b.purchases).map(x=>({productId:text(x.productId),quantity:qty(x.quantity),amount:value(x.amount)}));
  let checkCount=0;
  const balances=list(b.balances).map(x=>{
   const kind=choice(x.kind,['debt','credit','check']),amount=value(x.amount);
   const checks=list(x.checks??[]).map(c=>({
    reference:draft?stxt(c?.reference||'',64):sreq(c?.reference,64),
    amount:value(c?.amount),due:date(c?.due)
   }));
   if(checks.length&&kind!=='debt')fail('چک فقط به ردیف بدهی متصل می‌شود.');
   checkCount+=checks.length;
   if(checkCount>100)fail('حداکثر ۱۰۰ چک مرتبط در پرونده مجاز است.');
   if(!draft&&checks.reduce((n,c)=>n+BigInt(c.amount),BigInt(0))>BigInt(amount))fail('جمع چک‌ها از مبلغ بدهی بیشتر است.');
   return {kind,amount,due:kind==='credit'&&!x.due?'':date(x.due),...(checks.length?{checks}:{})};
  });
  const guarantees=list(b.guarantees).map(x=>({kind:choice(x.kind,['bank','check','note']),reference:text(x.reference),amount:value(x.amount),until:date(x.until)}));
  if(!draft){
   validateReferences(balances,guarantees);
   if(!orders.length&&!balances.length&&!purchases.length&&!guarantees.length)fail('حداقل یک ردیف ثبت کنید.');
   for(const x of orders)money(String(BigInt(x.quantity!)*BigInt(x.unitPrice)),true);
   const products=new Set((await db.prepare("SELECT id FROM records WHERE kind='product'").all()).results.map(x=>x.id));
   for(const x of [...orders,...purchases])if(!products.has(x.productId))fail('محصول پیدا نشد.');
   for(const keys of [orders.map(x=>JSON.stringify([x.productId,x.unitPrice,x.termDays,x.terms])),purchases.map(x=>x.productId),guarantees.map(x=>JSON.stringify([x.kind,x.reference])),balances.map(x=>JSON.stringify(x))])
    if(new Set(keys).size!==keys.length)fail('ردیف تکراری است. داده‌های مشابه را تجمیع کنید.',409);
  }
  put(key,'sales_cutover',{agentId,asOf,start,orders,purchases,balances,guarantees,comment:stxt(b.comment||'',1000),state:draft?'draft':'buyer',stageSince:draft&&prior?.state==='draft'?cutoverStart(old):now,preparedBy:actor,reason:draft?prior?.reason||'':''},old);
  return key;
 }
 if(!old||!(role==='buyer'&&prior.state==='buyer'||role==='finance'&&prior.state==='finance'))fail('این مرحله در اختیار شما نیست.',403);
 if(action==='return'){
  put(key,old.type,{...prior,state:'returned',stageSince:now,reason:sreq(b.notes,1000),returnedBy:actor},old);
  return key;
 }
 if(prior.orders.some((x:any)=>!x.unitPrice||x.termDays==null))fail('برای تکمیل قیمت توافقی و مهلت تسویه، پرونده را به فروش برگردانید.',409);
 if(role==='buyer'&&action==='agree'){
  put(key,old.type,{...prior,state:'finance',stageSince:now,acceptedBy:actor,acceptedAt:now},old);
  return key;
 }
 if(role!=='finance'||action!=='approve'||[prior.preparedBy,prior.acceptedBy].includes(actor))fail('تطبیق مستقل مالی لازم است.',403);
 validateReferences(prior.balances,prior.guarantees);
 const decisions=b.guaranteeDecisions??[];
 if(!Array.isArray(decisions)||decisions.length!==prior.guarantees.length||decisions.some((v,i)=>!['approve','exclude'].includes(v)&&!(v==='registered'&&prior.guarantees[i].kind==='check')))fail('وضعیت هر تضمین را مشخص کنید.');
 const guarantees=prior.guarantees.map((g:any,i:number)=>{
  const accepted=decisions[i]==='approve';
  if(decisions[i]==='registered'&&b.registryChecks?.[i]===true)fail('نتیجهٔ بررسی چک متناقض است.',400);
  if(accepted&&g.kind==='check'&&(!Array.isArray(b.registryChecks)||b.registryChecks[i]!==true))fail('برای هر چک تأیید کنید که در سامانه «بابت ضمانت» ثبت نشده است.',400);
  if(accepted&&!cutoverDateAllows(g,today))fail('تضمین منقضی قابل احتساب نیست.');
  const normalize=(v:string)=>v.trim().toLowerCase().replace(/\s/g,'');
  if(accepted&&rows.some(r=>r.data.agentId===agentId&&r.type==='sales_payment'&&r.data.checkPurpose==='collateral'&&normalize(r.data.reference||'')===normalize(g.reference)))fail('این تضمین قبلاً در حساب ثبت شده است.',409);
  return {...g,accepted,...(g.kind==='check'&&(accepted||decisions[i]==='registered')?{registryNotGuarantee:accepted}:{}),reviewedBy:actor,reviewedAt:now};
 });
 const seen=new Set<string>();
 for(const g of guarantees.filter((g:any)=>g.accepted)){
  const key=g.reference.trim().toLowerCase().replace(/\s/g,'');
  if(seen.has(key))fail('شماره تضمین تکراری است.',409);
  seen.add(key);
 }
 const net=prior.balances.reduce((v:bigint,x:any)=>v+(x.kind==='check'?BigInt(0):x.kind==='credit'?-BigInt(x.amount):BigInt(x.amount)),BigInt(0));
 if(!['debt','credit'].includes(b.side)||net!==(b.side==='credit'?-BigInt(money(b.amount)):BigInt(money(b.amount))))fail('مانده سیستم قبلی با جمع ردیف‌ها تطبیق ندارد.',409);
 if(b.balanceConfirmed!==true)fail('مبلغ و ماهیت مانده را با حسابداری تطبیق دهید و تیک تأیید را بزنید.',400);
 // The revision check above binds these positions to the buyer-approved rows.
 const checkCount=prior.balances.reduce((n:number,r:any)=>n+(r.kind==='check'?1:r.checks?.length||0),0);
 const reviewed=b.reviewedChecks??[];
 if(!Array.isArray(reviewed)||reviewed.length!==checkCount||!Array.from(reviewed).every(v=>v===true))
  fail('بررسی هر چک باز را جداگانه تأیید کنید.',400);
 if(rows.some(x=>x.data.agentId===agentId&&(
  x.type==='sales_opening'&&['pending','approved'].includes(x.data.state)||
  ['sales_invoice','sales_payment'].includes(x.type)&&x.data.day<=prior.asOf&&!['cancelled','rejected','reversed'].includes(x.data.state)
 )))fail('تا تاریخ مبنا گردش یا افتتاحیه قبلی ثبت شده است. ابتدا مالی هم‌پوشانی را بررسی کند.',409);
 const common={agentId,openingId:key,source:'انتقال میان‌سال',day:prior.asOf};
 prior.balances.forEach((x:any,i:number)=>{
  const id=key+':balance:'+i,reference='MID-'+old.id.slice(8)+'-'+(i+1),base={...common,amount:x.amount,reference,openingKey:id,legacyId:id};
  if(x.kind==='debt')put(id,'sales_invoice',{...base,orderId:'',lines:[],discount:'0',installments:[{id:'1',due:x.due,amount:x.amount}],province:buyer.data.province});
  else put(id,'sales_payment',{...base,method:x.kind==='check'?'check':'opening',state:x.kind==='check'?'received':'cleared',checkDue:x.due,bank:'',normalizedReference:reference.toLowerCase(),reviewedBy:actor});
  for(const [index,c] of (x.checks||[]).entries()){
   const paymentId=id+':check:'+index;
   put(paymentId,'sales_payment',{...common,openingKey:paymentId,legacyId:paymentId,
    method:'check',state:'received',checkInvoiceId:id,checkDue:c.due,amount:c.amount,
    reference:c.reference,normalizedReference:bankCode(c.reference),bank:'',reviewedBy:actor});
  }
 });
 prior.orders.forEach((x:any,i:number)=>{const amount=String(BigInt(x.quantity)*BigInt(x.unitPrice));put(key+':order:'+i,'sales_order',{
  ...common,code:'MID-'+agentId.slice(0,8)+'-'+(i+1),state:'approved',deliveryMode:'sale',invoiceOnDispatch:true,invoicedQuantity:0,invoiceIds:[],invoiceId:'',createdBy:prior.preparedBy,approvedBy:actor,approvedAt:now,
  lines:[{productId:x.productId,quantity:x.quantity,unitPrice:x.unitPrice,unitNet:x.unitPrice,discountBps:0,gross:amount,discount:'0',net:amount,productionMode:'routine'}],
  amount,gross:amount,discount:'0',termDays:x.termDays,notes:x.terms,milestone:'waiting_stock',promisedDay:''
 });});
 put(key,old.type,{...prior,guarantees,state:'approved',stageSince:now,approvedBy:actor,approvedAt:now,verifiedNet:String(net),balanceConfirmed:true,reviewedChecks:reviewed},old);
 return key;
}
