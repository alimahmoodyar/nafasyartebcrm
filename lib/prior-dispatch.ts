import {AccessError} from './authorization';
import {normalizeSerial} from './distribution';
import {isIsoDay,parseCalendarDay} from './persian-date';
import {tehranDay} from './serials';
import {warehouseDirectory,warehouseMember} from './material-warehouses';
import {isCentralWarehouseRoot} from './warehouse-tree';
import {assertWarehouseNotCounting} from './stocktake-lock';
import {flexibleSale,quantityByWarehouse,capacityGuard} from './sale-quantity';
import {qmsDispatchGuard} from './qms-release';
import {customerInput,product,lookup} from './phone-activation-service';
import {activationIdentityGuard,assertActivationIdentity} from './activation-customer-identity';
import {salesScope,salesRep} from './sales';
import type {Session} from './permissions';

const fail=(message:string,status=409):never=>{throw new AccessError(message,status)};
function required(value:unknown,label:string,max=200){
 if(typeof value!=='string'||!value.trim()||value.length>max)throw new AccessError(label+' را وارد کنید.',400);
 return value.trim();
}
type Context={
 db:D1Database;u:Session;now:string;id:string;b:any;
 get:(id:string,type:string)=>Promise<any>;
 put:(id:string,type:string,data:any,old?:any)=>unknown;
 entry:(device:string,stage:string,amount:number)=>void;
 event:(device:string,stage:string,extra?:any)=>unknown;
 guard:(sql:string,...args:any[])=>unknown;
 checks:D1PreparedStatement[];statements:D1PreparedStatement[];
};

export async function priorQueue(db:D1Database,u:Session){
 if(!u.isAdmin||u.profileReview||u.rolePreview)fail('دسترسی مدیر لازم است.',403);
 const rows=await db.prepare(`SELECT id,revision,data FROM flow_entities WHERE type='prior_dispatch'
 AND json_extract(data,'$.state')='pending' ORDER BY created,id LIMIT 30`).all<{id:string;revision:number;data:string}>();
 return rows.results.map(r=>({id:r.id,revision:r.revision,...JSON.parse(r.data)}));
}

// Review uses the same source checks as posting. No device, balance or invoice is
// written when the keeper submits a request. A stale review can only be rejected.
export async function priorDispatch(c:Context){
 const {db,b,u,id,now,put,get,guard,checks,statements,event,entry}=c;
 if(b.mode==='prior_receipt')return {posting:await acceptPriorShipment(c)};
 const decision=b.mode==='prior_approve'||b.mode==='prior_reject';
 if(u.profileReview||u.rolePreview||(decision&&!u.isAdmin))fail('دسترسی این عملیات را ندارید.',403);
 const request=decision?await get(required(b.requestId,'شناسه درخواست'),'prior_dispatch'):null;
 if(request&&(request.data.state!=='pending'||b.revision!==request.revision))fail('این درخواست قبلاً بررسی شده است.');
 const audit={reviewedAt:now,reviewedBy:u.name,reviewer:u.userId,reviewId:id};
 if(b.mode==='prior_reject'){
  put(request.id,'prior_dispatch',{...request.data,...audit,state:'rejected',reason:required(b.reason,'علت برگشت',1000)},request);
  return {};
 }
 const input=request?.data.input||b;
 const sale=await get(required(input.saleId,'حواله'),'sale'),s=sale.data;
 if(!flexibleSale(s)||s.deliveryMode!=='sale'||s.transportId||s.dispatchedAt||s.invoiceId)
  fail('حواله باید فروش عادی رزروشده و بدون بسته‌بندی، خروج یا فاکتور قبلی باشد.');
 const previous=new Map<string,any>();
 for(const key of s.deviceIds||[]){
  const build=await get(key,'build');
  if(build.data.saleId!==sale.id||build.data.state!=='reserved')fail('رزرو قبلی تغییر کرده است.');
  previous.set(key,build);
 }
 const holds=s.quantityHolds??quantityByWarehouse(Array.from(previous.values(),v=>v.data));
 if(holds.length!==1||!holds[0].id||holds[0].count!==s.count)fail('رزرو این حواله باید در یک انبار مشخص باشد.');
 const w=(await warehouseDirectory()).find(x=>x.id===holds[0].id);
 if(!w?.data.active||!isCentralWarehouseRoot(w)||!warehouseMember(u,w,'inventory'))throw new AccessError('انبار مرکزی در مسئولیت شما نیست.',403);
 guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',w.id,w.revision);
 await assertWarehouseNotCounting(db,w.id);
 guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='inventory_count' AND json_extract(data,'$.kind')='annual' AND json_extract(data,'$.warehouseId')=? AND json_extract(data,'$.state') IN ('counting','review','awaiting_reopen'))",w.id);
 const order=await get(s.salesOrderId,'sales_order'),d=order.data;
 const line=d.lines.find((l:any)=>l.productId===s.productId);
 if(d.state!=='approved'||d.deliveryMode!=='sale'||!d.invoiceOnDispatch||d.invoiceId||d.deliveryOnly||d.productionTerms||
  d.agentId!==s.salesAgentId||!line||!line.unitNet||!Number.isSafeInteger(s.count)||s.count<1||s.count>line.quantity)
  fail('شرایط سفارش برای ثبت خروج قبلی فروش قطعی مناسب نیست. ابتدا با فروش تطبیق دهید.');
 const buyer=await get(d.agentId,'sales_agent');
 if(!buyer.data.active)fail('حساب مقصد فعال نیست. ابتدا وضعیت نماینده را بررسی کنید.');
 const day=parseCalendarDay(input.day);
 if(!day||day>tehranDay(new Date(now)))fail('تاریخ واقعی خروج را تا امروز وارد کنید.');
 const recipient=required(input.recipient,'تحویل‌گیرنده'),reference=required(input.reference,'شماره بارنامه یا مدرک خروج',300);
 const reason=required(input.reason,'علت ثبت با تأخیر',1000);
 const raw:unknown[]=Array.isArray(input.serials)?input.serials:[];
 const serials=raw.map(x=>normalizeSerial(required(x,'سریال',100)));
 if(!serials.length||serials.length>s.count||serials.length>100||new Set(serials).size!==serials.length||
   serials.some(sn=>!/^[A-Z0-9][A-Z0-9._/-]{0,99}$/.test(sn)))fail('سریال‌ها باید معتبر، غیرتکراری و در حد تعداد حواله باشند.');
 const keys=serials.map(x=>'device:'+x);
 const cut:any=await db.prepare("SELECT revision,data FROM flow_entities WHERE type='sales_cutover' AND id=?").bind('cutover:'+d.agentId).first();
 const cutoff=cut?JSON.parse(cut.data):null;
 if(cutoff&&cutoff.state!=='approved')fail('تطبیق ماندهٔ ابتدای دوره هنوز نهایی نشده است.');
 guard("COALESCE((SELECT revision FROM flow_entities WHERE id=?),0)=?",'cutover:'+d.agentId,cut?.revision||0);
 const productRow:any=await db.prepare("SELECT payload FROM records WHERE id=? AND kind='product'").bind(s.productId).first();
 if(!productRow)fail('محصول حواله پیدا نشد.');
 const p=JSON.parse(productRow.payload);
 guard('EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)',s.productId,productRow.payload);
 const amount=String(BigInt(line.unitNet)*BigInt(serials.length));
 const overlap=!!cutoff&&day<=cutoff.asOf;
 const opening:any=await db.prepare(`SELECT MIN(created) AS firstAt FROM flow_entities WHERE type='period_opening'
 AND json_extract(data,'$.warehouseId')=? AND json_extract(data,'$.itemId')=? AND json_extract(data,'$.state')='posted'`).bind(w.id,s.productId).first();
 const openingDay=opening?.firstAt?tehranDay(new Date(opening.firstAt)):'';
 const items:{serial:string;source:string;activation:string;codeDay:string;months:number}[]=[];
 const builds=new Map<string,any>();
 const completions=new Map<string,any>();
 const pendingSql=`SELECT 1 FROM flow_entities r WHERE r.type='prior_dispatch' AND r.id<>?
 AND json_extract(r.data,'$.state')='pending' AND (json_extract(r.data,'$.input.saleId')=? OR
 EXISTS(SELECT 1 FROM json_each(r.data,'$.input.serials') z WHERE z.value IN (SELECT value FROM json_each(?))))`;
 const args=[request?.id||'',sale.id,JSON.stringify(serials)];
 if(await db.prepare(pendingSql).bind(...args).first())fail('برای این حواله یا سریال، درخواست باز وجود دارد. نتیجه را در کنترل خروج محصولات بررسی کنید.');
 guard('NOT EXISTS('+pendingSql+')',...args);
 for(const [i,sn] of serials.entries()){
  const key=keys[i],found=await lookup(sn);
  const conflict=(why:string)=>fail(sn+' · '+why);
  if(found.dist||found.result.state==='review')conflict('فروش یا سابقهٔ مبهم دارد. ابتدا سوابق را تطبیق دهید.');
  const oldSale=`SELECT 1 FROM flow_entities f,json_each(f.data,'$.deviceIds') j WHERE f.type='sale'
    AND f.id<>? AND j.value=? AND json_extract(f.data,'$.state') NOT IN ('cancelled','rejected')`;
  if(await db.prepare(oldSale).bind(sale.id,key).first())conflict('در حوالهٔ دیگری ثبت شده است.');
  guard('NOT EXISTS('+oldSale+')',sale.id,key);
  guard("NOT EXISTS(SELECT 1 FROM records WHERE id=?)",'distribution:'+key);
  const existing=found.device;
  const activation=found.result.activatedDay||'';

  guard("COALESCE((SELECT day FROM service_activations WHERE serial=?),'')=?",sn,found.activation?.day||'');
  if(existing){
   if(existing.id!==key||found.productId!==s.productId)conflict('شناسنامه یا مدل با حواله تطبیق ندارد.');
   const build=previous.get(key)||await get(key,'build'),t=build.data;
   if(t.productId&&t.productId!==s.productId)conflict('محصول شناسنامه و تولید یکسان نیست.');
   if(t.warehouseId!==w.id||(!previous.has(key)&&t.state!=='finished'))conflict('این دستگاه در موجودی آزاد همین انبار نیست.');
   if(t.receivedAt&&tehranDay(new Date(t.receivedAt))>day)conflict('خروج نمی‌تواند قبل از ورود دستگاه باشد.');
   if(t.latestQc!==undefined&&t.latestQc?.verdict!=='pass')conflict('کنترل کیفیت تأیید نشده است.');
   checks.push(await qmsDispatchGuard(key,id));
   if(!await db.prepare("SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse='finished' AND quantity=1000").bind(key).first())
    conflict('موجودی قابل خروج نیست. خروج مجدد مجاز نیست.');
   guard("EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse='finished' AND quantity=1000)",key);
   guard("EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)",key,existing.payload);
   builds.set(key,build);
  }else{
   if(!openingDay||day>openingDay||/^.+-\d{8}-\d{4,8}$/.test(sn)||found.activation||found.profileData||found.legacyRows.length||found.caseRow||found.issued)
    conflict('شناسنامه موجود نیست. فقط سریال قدیمیِ خارج‌شده پیش از شمارش قابل تطبیق است.');
   const missing=`NOT EXISTS(SELECT 1 FROM serial_reservations WHERE serial=?)
    AND NOT EXISTS(SELECT 1 FROM board_station_jobs WHERE body=?)
    AND NOT EXISTS(SELECT 1 FROM board_station_lab WHERE body=?)
    AND NOT EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=?)
    AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE id IN (?,?,?))
    AND NOT EXISTS(SELECT 1 FROM records WHERE id IN (?,?))`;
   const absent=[sn,sn,sn,key,key,'period-opening:'+JSON.stringify(['serial',sn]),found.profileId,key,'distribution:'+key];
   if(!await db.prepare('SELECT 1 WHERE '+missing).bind(...absent).first())conflict('سابقهٔ تولید یا موجودی قبلی دارد.');
   guard(missing,...absent);
  }
  const codeSql=`SELECT id,revision,data FROM flow_entities WHERE type='phone_activation_event' AND id>=? AND id<?
    AND json_extract(data,'$.purpose')='activate' AND json_extract(data,'$.legacyCodeOnly')=1`;
  const bounds=[found.historyPrefix,found.historyPrefix+'~'];
  const codes=activation?[]:(await db.prepare(codeSql+' LIMIT 2').bind(...bounds).all<{id:string;revision:number;data:string}>()).results;
  if(!activation)guard('(SELECT COUNT(*) FROM ('+codeSql+'))=?',...bounds,codes.length);
  if(codes.length>1)conflict('چند سابقهٔ کد دارد و نیاز به تطبیق خدمات دارد.');
  let codeDay='',months=0;
  if(codes.length){
   const row=codes[0],record=JSON.parse(row.data),selected=product(s.productId,productRow.payload);
   if(!selected||!selected.months||record.serial!==sn||!isIsoDay(record.day)||record.day>tehranDay()||found.profileData)
    throw new AccessError(sn+' · تاریخ کد یا مدت گارانتی به بررسی خدمات نیاز دارد.',409);
   const customer=customerInput(record.customer,{});
   await assertActivationIdentity(db,sn,customer);
   const identity=activationIdentityGuard(sn,customer);guard(identity.condition,...identity.args);
   guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',row.id,row.revision);
   completions.set(key,{profileId:found.profileId,customer,selected,eventId:row.id});
   codeDay=record.day;months=selected.months;
  }
  items.push({serial:sn,source:existing?'stock':'before',activation,codeDay,months});
 }
 const before=items.filter(x=>x.source==='before').length;
 const summary={saleRevision:sale.revision,orderRevision:order.revision,warehouse:w.data.name,warehouseId:w.id,
  product:p.name,code:d.code,buyer:buyer.data.name,items,before,openingDay,amount,overlap,asOf:cutoff?.asOf||'',
  count:s.count,remaining:s.count-items.length,previous:[...previous.keys()]};
 const missing=items.filter(x=>x.source==='before').map(x=>x.serial);
 if(missing.length){
  // A pre-count shipment is never a fallback for an existing passport or distribution.
  const normalized=(expr:string)=>[...'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'].reduce((q,c,i)=>"replace("+q+",'"+c+"','"+i%10+"')","upper(trim("+expr+"))");
  const existingRecord=`SELECT 1 FROM records WHERE kind IN ('device','distribution') AND
   ${normalized("CASE kind WHEN 'device' THEN json_extract(payload,'$.code') ELSE json_extract(payload,'$.serial') END")} IN (SELECT value FROM json_each(?))`;
  if(await db.prepare(existingRecord).bind(JSON.stringify(missing)).first())fail('برای یکی از سریال‌ها شناسنامه یا توزیع قبلی وجود دارد.');
  guard('NOT EXISTS('+existingRecord+')',JSON.stringify(missing));
 }
 const details={saleId:sale.id,serials,day,recipient,reference,reason};
 const view={input:details,summary};
 const keeperView={input:details,summary:{...summary,amount:undefined,asOf:undefined,overlap:undefined}};
 if(b.mode==='prior_preview')return {preview:keeperView};
 if(!decision){
  if(b.confirmed!==true||b.snapshot!==JSON.stringify(keeperView))fail('ابتدا اثر ثبت و تطبیق سریال‌ها با مدرک خروج را تأیید کنید.');
  put(id,'prior_dispatch',{...view,state:'pending',requestedBy:u.name,actor:u.userId,requestedAt:now});
  return {};
 }
 if(JSON.stringify(summary)!==JSON.stringify(request.data.summary)||JSON.stringify(details)!==JSON.stringify(request.data.input))
  fail('وضعیت حواله یا سریال‌ها تغییر کرده است. درخواست را برگردانید تا دوباره بررسی شود.');
 if(b.confirmed!==true)fail('تطبیق مدارک و سریال‌ها را تأیید کنید.');
 if(completions.size&&b.warrantyConfirmed!==true)fail('تطبیق سابقهٔ کد با دستگاه و مشتری را تأیید کنید.');
 if(overlap&&!['included','excluded'].includes(b.coverage))fail('احتساب مبلغ در ماندهٔ مبنا را تعیین کنید.');
 const covered=overlap&&b.coverage==='included';
 const reconciliation=overlap?required(b.reconciliation,'مرجع تطبیق مالی',300):'';
 const state='in_transit';
 const rest=summary.remaining;
 // Keep the untouched part reserved by quantity. No replacement concrete serial is allocated.
 for(const [key,build] of previous){
  if(builds.has(key))continue;
  if(build.data.warehouseId!==w.id)fail('رزرو قبلی به انبار دیگری تعلق دارد.');
  put(key,'build',{...build.data,state:'finished',saleId:null},build);
  event(key,'آزادسازی رزرو بابت ثبت خروج قبلی',{saleId:sale.id,requestId:request.id});
 }
 if(rest)put('remaining:'+id,'sale',{...s,count:rest,deviceIds:[],quantityHolds:[{id:w.id,count:rest}],remainingFrom:sale.id});
 const dispatchedAt=new Date(day+'T00:00:00+03:30').toISOString();
 for(const [index,key] of keys.entries()){
  const old=builds.get(key),item=items[index],base={origin:'prior_dispatch',warehouseId:w.id,priorRequestId:request.id};
  if(old)entry(key,'finished',-1000);
  else statements.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)")
   .bind(key,JSON.stringify({...base,product:s.productId,productName:p.name,productCode:p.code,model:p.model||'',code:item.serial}),now));
  entry(key,'in_transit',1000);
  put(key,'build',{...(old?.data||{...base,productId:s.productId,deviceId:key}),state,saleId:sale.id,
   recipient:s.recipient,dispatchedAt,priorRequestId:request.id,actualDispatchDay:day},old);
  event(key,'ثبت خروج قبلی',{saleId:sale.id,requestId:request.id,date:day,recordedAt:now,notes:reference});
  const completion=completions.get(key);
  if(completion){
   const profile={serial:item.serial,customer:completion.customer,product:completion.selected,at:now,actorId:u.userId,actorName:u.name,sourceEvent:completion.eventId};
   statements.push(db.prepare('INSERT INTO service_activations(serial,day,months,source,created,actor) VALUES(?,?,?,?,?,?)')
    .bind(item.serial,item.codeDay,item.months,'prior-dispatch',now,u.userId));
   put(completion.profileId,'phone_activation_device',profile);
   event(key,'تکمیل گارانتی از سابقهٔ کد',{sourceEvent:completion.eventId,day:item.codeDay,months:item.months});
  }
 }
 const saleData={...s,state,count:keys.length,deviceIds:keys,originalDeviceIds:s.deviceIds||[],quantityHolds:[],
  dispatchedAt,dispatchedBy:request.data.requestedBy,dispatchedActor:request.data.actor,dispatchBatchId:id,
  invoiceId:'',sourceWarehouses:[{id:w.id,name:w.data.name}],receiptReference:reference,reason,priorRequestId:request.id,
  actualDispatchDay:day,recordedAt:now,priorAmount:amount,coveredByOpening:covered,priorRecipient:recipient};
 put(sale.id,'sale',saleData,sale);
 put(request.id,'prior_dispatch',{...request.data,...audit,state:'awaiting_receipt',covered,reconciliation},request);
 statements.push(capacityGuard(db,id,s.productId,w.id));
 return {};
}

async function acceptPriorShipment({db,b,u,id,now,get,put,guard,event,entry}:Context){
 if(!salesRep(u)||u.isAdmin||u.profileReview||u.rolePreview)fail('فقط نمایندهٔ مقصد می‌تواند دریافت را ثبت کند.',403);
 const buyerId=u.permissions.salesAgentId!;
 await salesScope(u,buyerId);
 const sale=await get(required(b.saleId,'حواله'),'sale'),s=sale.data;
 if(!s.priorRequestId||s.salesAgentId!==buyerId)fail('این حواله در حساب شما نیست.',403);
 const review=await get(s.priorRequestId,'prior_dispatch'),r=review.data;
 const order=await get(s.salesOrderId,'sales_order'),d=order.data;
 if(s.state!=='in_transit'||s.invoiceId||s.deliveredAt||s.transportId||sale.revision!==b.revision||
  r.state!=='awaiting_receipt'||r.input.saleId!==sale.id||s.dispatchBatchId!==r.reviewId||
  d.agentId!==buyerId||d.state!=='approved'||!d.invoiceOnDispatch||d.invoiceId||d.deliveryMode!=='sale')
  fail('حواله قبلاً تأیید شده یا تغییر کرده است. سفارش را تازه‌سازی کنید.');
 const keys:string[]=s.deviceIds;
 if(b.confirmed!==true||!Array.isArray(b.deviceIds)||!keys.length||keys.length!==s.count||
  b.deviceIds.length!==keys.length||!keys.every(key=>b.deviceIds.includes(key))||
  JSON.stringify(keys)!==JSON.stringify(r.input.serials.map((sn:string)=>'device:'+sn)))
  fail('همهٔ سریال‌های دریافتی را با همین محموله تطبیق دهید.');
 const deliveryDay=parseCalendarDay(b.day),day=r.input.day,invoiceDay=tehranDay(new Date(now));
 if(!deliveryDay||deliveryDay<day||deliveryDay>invoiceDay)fail('تاریخ دریافت باید بین روز خروج و امروز باشد.');
 const cutoff=await db.prepare("SELECT revision,data FROM flow_entities WHERE type='sales_cutover' AND id=?").bind('cutover:'+buyerId).first<{revision:number;data:string}>();
 const balance=cutoff?JSON.parse(cutoff.data):null;
 if((balance?.asOf||'')!==r.summary.asOf||balance&&balance.state!=='approved')fail('مبنای حساب تغییر کرده است. تطبیق مالی لازم است.');
 guard('COALESCE((SELECT revision FROM flow_entities WHERE id=?),0)=?','cutover:'+buyerId,cutoff?.revision||0);
 const line=d.lines.find((v:any)=>v.productId===s.productId);
 if(!line||s.priorAmount!==r.summary.amount||String(BigInt(line.unitNet)*BigInt(keys.length))!==r.summary.amount)fail('مبلغ سفارش تغییر کرده است. تطبیق مالی لازم است.');
 const covered=r.covered===true;
 const invoiceId=covered?'':'shipment:'+s.dispatchBatchId;
 const receipt={state:'delivered',deliveredBy:u.userId,deliveredAt:now,deliveryDay,receiptId:id};
 for(const key of keys){
  const build=await get(key,'build');
  if(build.data.state!=='in_transit'||build.data.saleId!==sale.id||build.data.priorRequestId!==review.id)
   fail('وضعیت سریال تغییر کرده است. قبل از تأیید بررسی کنید.');
  guard("EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse='in_transit' AND quantity=1000)",key);
  entry(key,'in_transit',-1000);
  put(key,'build',{...build.data,...receipt},build);
  event(key,'تأیید دریافت نماینده',{saleId:sale.id,date:deliveryDay,recordedAt:now,requestId:review.id});
 }
 const data={...s,...receipt,invoiceId};
 put(sale.id,'sale',data,sale);
 put(review.id,'prior_dispatch',{...r,...receipt,invoiceId,invoiceDay:covered?'':invoiceDay},review);
 return {sale:{...sale,data},invoiceDay,day,deliveryDay,covered,keys};
}
