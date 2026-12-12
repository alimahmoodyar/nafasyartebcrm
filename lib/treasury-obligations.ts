import {AccessError} from './authorization';
import {moneyMicro,moneyText} from './costing';
import {economicStatements} from './economic-events';
import {guaranteeRoles} from './guarantees';
import {isIsoDay,latinDigits,localDay,solarParts} from './persian-date';
import type {Session} from './permissions';
import {storage} from './storage';
import {trainingContext} from './training-context';
import {billSubscriptionTitle,isSelectablePremises,latestRentals,obligationAccrualId,obligationCenters,obligationItems,obligationMovements,obligationProgress,premisesId,utilityKinds,type ObligationItem} from './treasury-obligations-contract';

const zero=BigInt(0);
const fail=(message:string,status=400):never=>{throw new AccessError(message,status);};
const text=(value:unknown,max=200)=>{
 if(typeof value!=='string'||!value.trim()||value.length>max)return fail('مقادیر و متن‌های الزامی فرم را بررسی کنید.');
 return value.trim();
};
const blank=(value:unknown,max=200)=>value==null||value===''?'':text(value,max);
const day=(value:unknown)=>{
 if(!isIsoDay(value)||value<'1900-01-01'||value>'2200-01-01')return fail('تاریخ معتبر لازم است.');
 return value;
};
const amount=(value:unknown,optional=false)=>{
 if(typeof value!=='string'||!/^\d{1,15}(\.\d{1,6})?$/.test(value))return fail('مبلغ ریالی معتبر لازم است.');
 const result=moneyMicro(value);
 if(!optional&&result===zero)fail('مبلغ باید بیشتر از صفر باشد.');
 return moneyText(result);
};
const identity=(s:string)=>latinDigits(s).replace(/[\s\u200c-]+/g,'').toLowerCase();
const known=(options:object,value:string)=>Object.hasOwn(options,value);
const named=(r:any)=>r?.data.name||r?.data.title||r?.data.number||r?.id||'';
const live=(r:any)=>r?.data.active!==false&&!['archived','deleted','disabled','inactive'].includes(r?.data.state);
const guard=(db:D1Database,op:string,sql:string,...args:any[])=>db.prepare(
 'UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,op);

function master(rows:any[],id:string,types:string[]){
 const r=rows.find(r=>r.id===id&&types.includes(r.type)&&live(r));
 if(!r)return fail('مرجع اطلاعات پایه در دسترس نیست. اطلاعات را تازه کنید.',409);
 return r;
}

export async function obligationFormOptions(db:D1Database,kind:string,query:string){
 const predicate=kind==='contract'?"type='business_contract'":"type IN ('supplier','sales_agent','as_agent','party')";
 return (await db.prepare(`SELECT id,coalesce(json_extract(data,'$.name'),json_extract(data,'$.title'),json_extract(data,'$.number'),id) AS title
  FROM flow_entities WHERE ${predicate} AND coalesce(json_extract(data,'$.active'),1)<>0
  AND coalesce(json_extract(data,'$.state'),'') NOT IN ('archived','deleted','disabled','inactive')
  AND (?='' OR instr(lower(data),lower(?))>0) ORDER BY title,id LIMIT 40`).bind(query,query).all()).results;
}

// Fetch only the selected financial masters into the operation snapshot.
export async function obligationMasters(db:D1Database,b:any){
 if(!['obligation_subscription','obligation_rent'].includes(b.mode))return [];
 if(b.mode==='obligation_rent'&&b.party!==undefined)return [];
 const ids=[b.partyId,b.contractId].filter((id):id is string=>typeof id==='string'&&id.length>0&&id.length<=200);
 if(!ids.length)return [];
 return (await db.prepare("SELECT * FROM flow_entities WHERE id IN ("+ids.map(()=>'?').join(',')+") AND type IN ('supplier','sales_agent','as_agent','party','business_contract')").bind(...ids).all())
  .results.map((r:any)=>({...r,data:JSON.parse(r.data)}));
}

export async function obligationChange(ctx:{db:D1Database;u:Session;b:any;old:any;rows:any[];extra:D1PreparedStatement[];now:string;roles:any;notes:string}){
 const {db,u,b,old,rows,extra,now,roles,notes}=ctx;
 const draft=old?.data.state==='draft';
 const need=(role:'treasury'|'manager')=>{if(!roles[role])fail('دسترسی این مرحله برای این نقش فعال نیست.',403);};
 const file=(id:string)=>master(rows,id,['treasury_file']).data.caseId===old?.id;
 const remember=(r:any)=>extra.push(guard(db,b.id,'EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',r.id,r.revision));
 if(b.mode==='obligation_approve'||b.mode==='obligation_return'||b.mode==='obligation_submit'){
  const submit=b.mode==='obligation_submit';
  need(submit?'treasury':'manager');
  if(!old||!['treasury_bill','treasury_rent'].includes(old.type)||old.data.state!==(submit?'draft':'review'))
   return fail('عملیات برای وضعیت فعلی پرونده مجاز نیست.',409);
  if(!submit&&old.data.submittedBy===u.userId)fail('تأیید یا بازگشت باید توسط فرد دیگری انجام شود.',403);
  if(submit&&(!b.fileId||!file(b.fileId)))fail('مدرک همین پرونده را بارگذاری و انتخاب کنید.');
  const d={...old.data};
  if(submit)Object.assign(d,{state:'review',fileId:b.fileId,submittedBy:u.userId});
  else if(b.mode==='obligation_approve')Object.assign(d,{state:'active',approvedBy:u.userId,approvedAt:now});
  else d.state='draft';
  return {type:old.type,d};
 }
 need('treasury');
 if(b.mode==='obligation_request'){
  if(old)return fail('درخواست جدید بسازید.');
  const source=master(rows,b.caseId,['treasury_bill','treasury_rent','bank_guarantee']),d=source.data;
  if(source.type==='bank_guarantee'){
   const g=await guaranteeRoles(u,rows);
   if(!g.read||!g.treasury)return fail('دسترسی مالی به ضمانت‌نامه لازم است.',403);
  }
  const item=obligationItems(source,rows).find(item=>item.key===b.itemKey);
  if(!item)return fail('سررسید قابل اقدام پیدا نشد.',409);
  if(item.kind==='rent_refund')fail('برای استرداد از فرم ثبت واریز ودیعه استفاده کنید.',409);
  let destination=d.destination||d.bank;
  if(source.type==='treasury_bill'&&!destination){
   const subscription=master(rows,d.subscriptionId,['treasury_subscription']);
   destination=subscription.data.destination;
   if(!destination)fail('برای ایجاد درخواست پرداخت، ابتدا مقصد پرداخت را در اشتراک ثبت کنید.',409);
   remember(subscription);
  }
  const progress=obligationProgress(rows,item);
  if(progress.requestId||progress.remaining==='0')return fail('درخواست باز یا تسویه‌شده برای همین سررسید وجود دارد.',409);
  if(source.type==='bank_guarantee'&&['guarantee_fee','guarantee_deposit'].includes(item.kind)&&b.outstandingConfirmed!==true)
   fail('ابتدا از روی مدرک بانک تأیید کنید این مبلغ قبلاً ثبت یا پرداخت نشده است.');
  if(source.type==='bank_guarantee'&&['guarantee_deposit','guarantee_refund','guarantee_claim'].includes(item.kind)&&!d.treasuryManaged?.[item.key]){
   extra.push(db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=?')
    .bind(JSON.stringify({...d,treasuryManaged:{...d.treasuryManaged,[item.key]:true}}),now,source.id));
  }
  return {type:'treasury_request',d:{title:item.title,party:d.party||d.bank,destination,...(d.destinationHolder?{destinationHolder:d.destinationHolder}:{}),
   currency:'IRR',direction:item.direction,category:'obligation',amount:progress.remaining,due:item.due,
   obligation:{caseId:source.id,key:item.key,kind:item.kind,...(item.openingDeposit?{openingDeposit:true}:{})},referenceDocument:d.reference||d.number,
   createdBy:u.userId,state:'review',source:null}};
 }
 const type=b.mode==='obligation_subscription'?'treasury_subscription':b.mode==='obligation_property'?'treasury_property':
  b.mode==='obligation_bill'?'treasury_bill':'treasury_rent';
 const editsMaster=type==='treasury_subscription'||type==='treasury_property';
 if(old&&(old.type!==type||!editsMaster&&!draft))fail('فقط اطلاعات پایه و پیش‌نویس تعهد قابل ویرایش است.',409);
 const title=type==='treasury_property'?text(b.title):blank(b.title);
 const createdBy=old?.data.createdBy||u.userId;
 if(type==='treasury_property'){
  if(old?.data.registry===1)fail('شناسنامهٔ محل را در نقش اموال‌دار تغییر دهید.',403);
  const location=text(b.location);
  if(!known(obligationCenters,b.center))fail('مرکز هزینه معتبر لازم است.');
  if(rows.some(r=>r.type===type&&r.id!==old?.id&&(identity(r.data.title)===identity(title)||identity(r.data.location)===identity(location))))
   fail('این ملک قبلاً ثبت شده است.',409);
  return {type,d:{title,location,center:b.center,createdBy,state:'active'}};
 }
 if(type==='treasury_subscription'){
  if(!known(utilityKinds,b.utilityKind))fail('نوع قبض معتبر لازم است.');
  const locationId=blank(b.locationId,100),registeredId=premisesId(locationId);
  const site=rows.find(row=>row.id===registeredId&&isSelectablePremises(row));
  if(locationId&&!site)fail('محل قبض را از فهرست انتخاب کنید.');
  if(!site&&(old?.data.locationId||!known(obligationCenters,b.center)))fail('محل قبض را مشخص کنید.');
  const charge=b.utilityKind==='buildingCharge';
  if(old&&(old.data.utilityKind==='buildingCharge')!==charge)fail('نوع اشتراک شارژ را نمی‌توان تغییر داد.');
  if(charge&&(!site||old&&old.data.locationId!==registeredId))fail('برای هر ملک برنامه شارژ جداگانه تعریف کنید.');
  const intervalMonths=Number(b.intervalMonths||1),notice=Number(b.notice??7);
  if(charge&&(![1,2,3,6,12].includes(intervalMonths)||!Number.isInteger(notice)||notice<0||notice>90))
   fail('دوره شارژ یا تعداد روزهای یادآوری معتبر نیست.');
  const schedule=charge?{firstDue:day(b.firstDue),intervalMonths,notice,defaultAmount:b.defaultAmount?amount(b.defaultAmount):''}:{};
  const number=charge?'':site?blank(b.number,80):text(b.number,80);
  if(rows.some(r=>r.type===type&&r.id!==old?.id&&r.data.utilityKind===b.utilityKind&&
   (number?identity(r.data.number||'')===identity(number):premisesId(r.data.locationId||'')===registeredId&&!r.data.number)))
   fail('این اشتراک قبلاً ثبت شده است.',409);
  const inquiryKey=identity(blank(b.inquiryKey,40)),autoDays=Number(b.autoDays||0);
  if(![0,1,3,7,14,30].includes(autoDays)||autoDays&&!inquiryKey)fail('شناسه استعلام و فاصله بررسی را مشخص کنید.');
  if(inquiryKey&&(!site||!['electricity','water','gas','phone','mobile'].includes(b.utilityKind)||!/^\d{1,32}$/.test(inquiryKey)))fail('شناسه عددی استعلام و محل معتبر لازم است.');
  const operator=inquiryKey&&b.utilityKind==='mobile'?b.operator:'';
  if(inquiryKey&&b.utilityKind==='mobile'&&!['MTN','MCI','RIGHTEL'].includes(operator))fail('اپراتور را انتخاب کنید.');
  if(inquiryKey&&rows.some(r=>r.type===type&&r.id!==old?.id&&r.data.utilityKind===b.utilityKind&&r.data.inquiryKey===inquiryKey))fail('این شناسه استعلام قبلاً ثبت شده است.',409);
  const subscription={...schedule,inquiryKey,operator,autoDays,number,utilityKind:b.utilityKind,createdBy,state:old&&b.state==='inactive'?'inactive':'active'};
  if(site){
   remember(site);
   return {type,d:{...subscription,title:billSubscriptionTitle(b.utilityKind,site.data.caption||site.data.title),locationId:site.id,
    location:site.data.location||site.data.title,destination:blank(b.destination)}};
  }
  const party=master(rows,b.partyId,['supplier','sales_agent','as_agent','party']);
  remember(party);
  return {type,d:{...subscription,title:text(title),party:named(party),partyId:party.id,
   destination:text(b.destination),location:text(b.location),center:b.center}};
 }
 const from=day(b.from),to=day(b.to),due=type==='treasury_bill'&&!b.due?to:day(b.due),notice=Number(b.notice??0);
 if(from>to||due<from||!Number.isInteger(notice)||notice<0||notice>90)fail('ترتیب تاریخ‌ها و فاصله یادآوری تا ۹۰ روز را بررسی کنید.');
 const common={title,amount:amount(b.amount),from,to,due,notice,createdBy,state:'draft'};
 if(type==='treasury_bill'){
  const subscription=master(rows,b.subscriptionId,['treasury_subscription']),statementId=blank(b.statementId,100),paymentId=blank(b.paymentId,100),reference=blank(b.reference,200);
  const sameSubscription=old?.data.subscriptionId===subscription.id;
  if(!sameSubscription&&subscription.data.state==='inactive')fail('اشتراک غیرفعال است.',409);
  if(old&&!sameSubscription&&[old.data.utilityKind,subscription.data.utilityKind].includes('buildingCharge'))fail('ملک شارژ ثبت‌شده قابل تغییر نیست.');
  const site=rows.find(row=>row.id===premisesId(subscription.data.locationId||'')&&isSelectablePremises(row));
  if(subscription.data.locationId&&!sameSubscription){
   if(!site)return fail('محل این اشتراک غیرفعال است.',409);
   remember(site);
  }
  if(rows.some(r=>r.type===type&&r.id!==old?.id&&r.data.subscriptionId===subscription.id&&
   (paymentId&&r.data.paymentId&&identity(r.data.paymentId)===identity(paymentId)&&(!statementId||!r.data.statementId||identity(r.data.statementId)===identity(statementId))||
    r.data.from<=to&&from<=r.data.to)))fail('قبض همین شناسه، پرداخت یا دوره قبلاً ثبت شده است.',409);
  const snapshot=sameSubscription?old.data:subscription.data;
  const {party,partyId,center,location,locationId,usage,usageLabel,destination,utilityKind,number}=snapshot;
  remember(subscription);
  const currentSite=!sameSubscription&&site?{location:site.data.location||site.data.title,locationId:site.id}:{};
  return {type,d:{...common,title:title||(site&&!sameSubscription?billSubscriptionTitle(utilityKind,site.data.caption||site.data.title):snapshot.title),subscriptionId:subscription.id,
   party,partyId,center,location,locationId,usage,usageLabel,destination,utilityKind,number,...currentSite,statementId,paymentId,reference:reference||paymentId||statementId||subscription.id+':'+from+':'+to}};
 }
 const start=solarParts(from),end=solarParts(to),deposit=amount(b.deposit||'0',true);
 if((end.year-start.year)*12+end.month-start.month>=120||due>to)
  fail('اولین سررسید باید داخل قرارداد باشد و مدت اجاره کمتر از ۱۰ سال باشد.');
 const property=master(rows,b.propertyId,['treasury_property']);
 if(property.data.registry===1&&(!isSelectablePremises(property)||property.data.ownership!=='leased'))fail('محل اجاره‌ای فعال را از شناسنامهٔ واحدها انتخاب کنید.');
 remember(property);
 const renewedFrom=old?old.data.renewedFrom||'':blank(b.renewedFrom);
 const previous=renewedFrom?master(rows,renewedFrom,['treasury_rent']):null;
 if(previous){
  if(previous.data.propertyId!==property.id||from<=previous.data.to)
   fail('شروع تمدید باید بعد از پایان قرارداد قبلی همین ملک باشد.',409);
  if(!old&&(previous.revision!==b.renewalRevision||latestRentals(rows).get(property.id)?.id!==previous.id))
   fail('قرارداد قبلی تغییر کرده است. ملک را دوباره انتخاب کنید.',409);
  if(rows.some(r=>r.type===type&&r.id!==old?.id&&r.data.renewedFrom===previous.id&&!['cancelled','rejected'].includes(r.data.state)))
   fail('برای قرارداد قبلی این ملک یک تمدید ثبت شده است.',409);
  remember(previous);
 }
 const base=old?.data||previous?.data;
 // Legacy API requests may still supply a master party and contract. The form records the landlord as entered.
 const legacyParty=b.party===undefined?master(rows,b.partyId,['supplier','sales_agent','as_agent','party']):null;
 const party=legacyParty?named(legacyParty):text(b.party);
 const existingPartyId=legacyParty?.id||(base?.party&&identity(base.party)===identity(party)?base.partyId:'');
 const partyId=existingPartyId||'rent-landlord:'+b.id;
 const contract=b.party===undefined&&b.contractId?master(rows,b.contractId,['business_contract']):null;
 const contractId=contract?.id||(b.party!==undefined&&old?.data.contractId)||'';
 const reference=contract?blank(contract.data.number):blank(b.reference);
 if(rows.some(r=>r.type===type&&r.id!==old?.id&&(contract&&r.data.contractId===contract.id||
  !renewedFrom&&reference&&(r.data.partyId===partyId||r.data.propertyId===property.id&&identity(r.data.party||'')===identity(party))&&
   identity(r.data.reference||'')===identity(reference))))fail('این اجاره قبلاً ثبت شده است.',409);
 if(rows.some(r=>r.type===type&&r.id!==old?.id&&r.data.propertyId===property.id&&
  !['cancelled','rejected'].includes(r.data.state)&&r.data.from<=to&&from<=r.data.to))
  fail('این ملک در بخشی از بازهٔ انتخابی قرارداد اجارهٔ دیگری دارد.',409);
 if(legacyParty)remember(legacyParty);
 if(contract)remember(contract);
 const depositDue=deposit!=='0'?day(b.depositDue):'',refundDue=deposit!=='0'?day(b.refundDue):'';
 if(deposit!=='0'&&(depositDue>to||refundDue<to))fail('تاریخ پرداخت و استرداد ودیعه را بررسی کنید.');
 if(!existingPartyId)extra.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'party',?,1,?,?)")
  .bind(partyId,JSON.stringify({name:party,active:true}),now,now));
 const propertyName=property.data.caption||property.data.title||property.data.location;
 return {type,d:{...common,title:propertyName,contractId,reference,party,partyId,center:property.data.center,propertyId:property.id,
  location:property.data.location||propertyName,destination:text(b.destination),destinationHolder:blank(b.destinationHolder),deposit,depositDue,refundDue,
  rentNote:notes,...(renewedFrom?{renewedFrom}:{})}};
}

function eventFields(source:any,item:ObligationItem){
 const d=source.data;
 const isExpenseSource=['treasury_bill','treasury_rent'].includes(source.type);
 const category=source.type==='treasury_bill'?'utilities':'rent';
 const periodFrom=item.kind==='rent'?item.key.slice('rent:'.length):d.from;
 return {currency:'IRR',partyId:d.partyId||(['supplier','party'].includes(d.linkType)?d.linkId:undefined),
  contractId:d.contractId||(d.linkType==='business_contract'?d.linkId:undefined),expenseKind:item.kind,
  description:d.locationId?[item.title,d.location,d.usageLabel].filter(Boolean).join(' · '):item.title,
  ...(isExpenseSource?{expenseContext:{party:d.party,location:d.location,reference:d.reference||''},expenseDay:item.accrualDay}:{}),
  dimensions:{obligation:source.id,period:item.key,...(d.center?{costCenter:d.center}:{}),...(d.utilityKind?{utility:d.utilityKind}:{}),
   ...(d.locationId?{location:d.locationId}:{}),...(d.usage?{billUsage:d.usage}:{}),
   ...(d.propertyId?{property:d.propertyId}:{}),...(source.type==='bank_guarantee'?{
    guarantee:source.id,...(d.direction?{guaranteeDirection:d.direction}:{}),
    ...(d.bank?{bank:d.bank}:{}),category:'bank_guarantee'}:{}),...(isExpenseSource?{category,party:d.partyId,
    ...(d.subscriptionId?{subscription:d.subscriptionId}:{}),...(d.contractId?{contract:d.contractId}:{}),
    ...(periodFrom?{serviceFrom:periodFrom}:{}),...(item.accrualDay?{serviceTo:item.accrualDay}:{})}: {})}};
}

function accrual(db:D1Database,source:any,item:ObligationItem,rows:any[],actor:string){
 const advances=obligationMovements(rows,item).filter(r=>r.data.day<item.accrualDay!);
 const prepaid=advances.reduce((n,r)=>n+moneyMicro(r.data.amount),zero);
 return economicStatements(db,{kind:'obligation_accrual',sourceId:source.id,sourceVersion:source.revision,operationId:source.id,
  part:item.key,day:item.accrualDay!,actor,payload:{...eventFields(source,item),amount:item.amount,prepaid:moneyText(prepaid),documentId:source.data.fileId,
   dependsOn:advances.map(advance=>'obligation_payment:'+advance.id.slice(0,-':movement'.length)+':'+source.id)}});
}

export async function settleObligation(ctx:{db:D1Database;rows:any[];request:any;movement:any;op:string;actor:string;now:string;extra:D1PreparedStatement[]}){
 const {db,rows,request,movement:m,op,actor,now,extra}=ctx;
 const link=request.data.obligation;
 const source=master(rows,link.caseId,['treasury_bill','treasury_rent','bank_guarantee']);
 const item=obligationItems(source,rows).find(item=>item.key===link.key&&item.kind===link.kind);
 if(!item||item.direction!==m.direction||item.minimumDay&&m.day<item.minimumDay||
  moneyMicro(m.amount)>moneyMicro(obligationProgress(rows,item).remaining))return fail('مبلغ، تاریخ یا وضعیت پرونده اصلی تغییر کرده است.',409);
 const onGuarantee=source.type==='bank_guarantee';
 if(onGuarantee&&m.day<source.data.issueDate)return fail('تاریخ گردش پیش از صدور ضمانت‌نامه است.');
 if(item.openingDeposit&&!link.openingConfirmedBy)return fail('مانده سپرده قبلی باید با گردش بانک و دفتر حسابداری توسط مدیر مالی تأیید شود.',409);
 if(onGuarantee&&(source.data.demands||[]).some((entry:any)=>(entry.receipts||[])
  .some((receipt:any)=>typeof receipt.reference==='string'&&identity(receipt.reference)===identity(m.reference))))return fail('این مرجع پیش‌تر در پرونده ضمانت‌نامه ثبت شده است.',409);
 if(item.accrualDay){
  const eventId=obligationAccrualId(item),prepaid=m.day<item.accrualDay;
  const exists=await db.prepare('SELECT id FROM economic_events WHERE id=?').bind(eventId).first();
  if(prepaid&&exists)return fail('هزینه این دوره شناسایی شده است. ثبت با تاریخ قبل از شناسایی را برای اصلاح سند به مالی ارجاع دهید.',409);
  if(!exists){
   extra.push(guard(db,op,'NOT EXISTS(SELECT 1 FROM economic_events WHERE id=?)',eventId));
   if(!prepaid)extra.push(...accrual(db,source,item,rows,actor));
  }
 }
 const movementId=op+':movement',d=structuredClone(source.data);
 if(onGuarantee&&item.kind==='guarantee_refund'){
  d.releasedDeposit=moneyText(moneyMicro(d.releasedDeposit||'0')+moneyMicro(m.amount));
  d.collateralReleases=[...(d.collateralReleases||[]),{movementId,amount:m.amount,fileId:m.fileId,fileType:'treasury_file',notes:m.notes,at:now}];
  d.lastSettlementBy=actor;
 }
 if(onGuarantee&&item.kind==='guarantee_claim'){
  const demand=d.demands.find((entry:any)=>'claim:'+entry.id===item.key);
  demand.collected=moneyText(moneyMicro(demand.collected)+moneyMicro(m.amount));
  demand.receipts=[...(demand.receipts||[]),{movementId,amount:m.amount,day:m.day,reference:m.reference,fileId:m.fileId,fileType:'treasury_file'}];
 }
 extra.push(db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=?').bind(JSON.stringify(d),now,source.id));
 extra.push(...economicStatements(db,{kind:'obligation_payment',sourceId:source.id,sourceVersion:source.revision+1,operationId:op,
  day:m.day,actor,payload:{...eventFields(source,item),amount:m.amount,bankId:m.accountId,documentId:m.fileId,requestId:request.id,movementId,
   prepaid:!!item.accrualDay&&m.day<item.accrualDay,
   dependsOn:item.accrualDay&&m.day>=item.accrualDay?[obligationAccrualId(item)]:[],
   ...(link.openingDeposit?{openingConfirmedBy:link.openingConfirmedBy}:{})}}));
}

export async function scanObligationAccruals(read:()=>Promise<any[]>,today=localDay()){
 if(trainingContext.getStore())return;
 const db=storage();
 if(!await db.prepare("SELECT id FROM flow_entities WHERE type IN ('treasury_bill','treasury_rent') AND json_extract(data,'$.state')='active' LIMIT 1").first())return;
 const rows=await read(),actor='system:treasury-obligations',now=new Date().toISOString();
 const existing=new Set((await db.prepare("SELECT id FROM economic_events WHERE kind='obligation_accrual'").all<{id:string}>()).results.map(r=>r.id));
 const pendingAdvances=new Map(rows.filter(r=>r.type==='treasury_request'&&r.data.state==='bank_pending'&&r.data.pendingBankPayment)
  .map(r=>[obligationAccrualId(r.data.obligation),r.data.pendingBankPayment.day]));
 const due=rows.filter(r=>['treasury_bill','treasury_rent'].includes(r.type)).flatMap(source=>obligationItems(source,rows)
  .filter(item=>item.accrualDay&&item.accrualDay<=today&&!existing.has(obligationAccrualId(item))&&
   (pendingAdvances.get(obligationAccrualId(item))||item.accrualDay)>=item.accrualDay).map(item=>({source,item})));
 due.sort((a,b)=>a.item.accrualDay!.localeCompare(b.item.accrualDay!));
 for(const {source,item} of due.slice(0,20)){
  const eventId=obligationAccrualId(item),op=crypto.randomUUID();
  try{
   await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'treasury_obligation_accrual',?,?,?,1)")
    .bind(op,JSON.stringify({eventId}),actor,now),
    guard(db,op,'EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?) AND NOT EXISTS(SELECT 1 FROM economic_events WHERE id=?)',source.id,source.revision,eventId),
    ...accrual(db,source,item,rows,actor)]);
  }catch(error){
   if(!await db.prepare('SELECT id FROM economic_events WHERE id=? UNION ALL SELECT id FROM flow_entities WHERE id=? AND revision<>?')
    .bind(eventId,source.id,source.revision).first())throw error;
  }
 }
}

export async function obligationStatuses(db:D1Database){
 return (await db.prepare(`SELECT e.source_id AS caseId,json_extract(e.payload,'$.dimensions.period') AS itemKey,e.kind,
  e.state AS eventState,e.issue,j.id AS journalId FROM economic_events e LEFT JOIN accounting_journals j ON j.event_id=e.id
  WHERE e.kind IN ('obligation_accrual','obligation_payment') AND e.state NOT IN ('cancelled','superseded')`).all()).results;
}
