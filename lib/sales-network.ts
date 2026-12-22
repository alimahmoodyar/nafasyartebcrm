import {storedAccessPermissions} from './permissions';
import {storage} from './storage';
import {salesRows,salesScope,salesVisible,salesLock,salesFail as fail,sreq,stxt,sday,integer,money,arr} from './sales';
import {salesRead,salesManager,salesStaff,salesFinance,salesRep} from './sales-access';
import {leadMembers,leadMemberGuard,leadEligible} from './sales-leads';
import {dayAt,addDay} from './duties';
import {networkModes,partnerKinds,networkHelp,commissionAccount} from './sales-network-contract';
import {salesAccounts,rial} from './sales-contract';
import type {Session} from './permissions';
import {trainingContext} from './training-context';
import {isIsoDay} from './persian-date';
import {consumerPriceAt,latestSalesTemplate,selectFixedSalesTemplate,promotionEndDay,overlappingSalesPromotion} from './sales-template';
import {maxSalesPaymentDays} from './sales-payment-terms';
export async function networkActor(u:Session){const members=await leadMembers();if(trainingContext.getStore())fail('این بخش در اطلاعات شرکت اجرا می‌شود.',403);if(!u.isAdmin&&!u.profileReview&&!u.actingRole){const m=members.find(m=>m.status==='active'&&(m.subject===u.userId||'local:'+m.id===u.userId));if(!m)fail('دسترسی فعال لازم است.',403);u={...u,permissions:storedAccessPermissions(m.permissions)};}if(!salesRead(u))fail('دسترسی فروش لازم است.',403);return {u,members};}
export async function readBuyerAssignments(actor:Session){
 const {u,members}=await networkActor(actor);if(!salesManager(u))fail('تخصیص خریدار فقط توسط مدیر فروش انجام می‌شود.',403);
 const eligible=members.filter(leadEligible).map(m=>({id:m.id,name:m.name}));
 const buyers=(await salesRows()).filter(r=>r.type==='sales_agent'&&r.data.active&&r.data.kind!=='referrer').map(r=>({id:r.id,name:r.data.name,revision:r.revision,kind:r.data.kind||'representative',ownerId:r.data.ownerId||'',ownerName:members.find(m=>m.id===r.data.ownerId)?.name||''}));
 return {buyers,members:eligible};
}
export async function readNetwork(actor:Session){const {u}=await networkActor(actor),rows=await salesRows(),today=dayAt(),agents=[];for(const a of rows.filter(r=>r.type==='sales_agent'))if(await salesVisible(u,a,'read')&&(!salesRep(u)||a.data.active))agents.push(a);const ids=new Set(agents.map(a=>a.id));
 const products=(await storage().prepare("SELECT id,payload FROM records WHERE kind='product'").all()).results.map((r:any)=>{const p=JSON.parse(r.payload);return {id:r.id,name:p.name||p.model||p.code,model:p.model||'',status:p.status};});
 const portfolio=agents.map(a=>{const own=rows.filter(r=>r.data.agentId===a.id),invoices=own.filter(r=>r.type==='sales_invoice'),contacts=own.filter(r=>r.type==='sales_contact'),lastPurchase=invoices.map(r=>r.data.day).sort().at(-1)||'',lastContact=contacts.map(r=>r.data.day).sort().at(-1)||'',nextContact=contacts.sort((a,b)=>b.created.localeCompare(a.created))[0]?.data.nextDue||addDay(lastContact||a.created.slice(0,10),a.data.contactDays||30),reorderDue=addDay(lastPurchase||a.created.slice(0,10),a.data.reorderDays||60);return {agentId:a.id,lastPurchase,lastContact,nextContact,reorderDue,contactLate:nextContact<=today,inactive:reorderDue<=today,account:salesAccounts(rows,a.id,today),commission:commissionAccount(rows,a.id)};});
 return {today,help:networkHelp,roles:{manager:salesManager(u),finance:salesFinance(u),staff:salesStaff(u),agent:salesRep(u)},agents,portfolio,products,prices:rows.filter(r=>r.type==='sales_price'&&r.data.active&&r.data.agentId===''),templates:rows.filter(r=>r.type==='sales_template'),records:rows.filter(r=>ids.has(r.data.agentId)&&(!r.data.callKind||salesStaff(u))&&['sales_contact','sales_case','sales_contract','sales_commission_settlement'].includes(r.type))};}
export async function applyNetwork(actor:Session,b:any){const {u,members}=await networkActor(actor),db=storage(),now=new Date().toISOString(),today=dayAt();if(b.confirmed!==true||!networkModes.includes(b.mode)||! /^[0-9a-f-]{36}$/i.test(b.id))fail('تأیید و شناسه معتبر عملیات لازم است.');
 const manager=salesManager(u),finance=salesFinance(u),staff=salesStaff(u);if(['template','assign','partner','contract'].includes(b.mode)?!manager:['contract_review','commission_review','commission_pay','commission_cancel','check_link'].includes(b.mode)?!finance:!(staff||manager||finance||salesRep(u)))fail('مجوز این مرحله را ندارید.',403);
 const a=b.mode==='template'?null:await salesScope(u,sreq(b.agentId)),signature=JSON.stringify(b),prior:any=await db.prepare('SELECT actor,payload FROM inventory_operations WHERE id=?').bind(b.id).first();if(prior){if(prior.actor!==u.userId||prior.payload!==signature)fail('شناسه قبلاً استفاده شده است.',409);return {saved:true,repeated:true};}
 const checks=await salesLock(db,b.id),rows=await salesRows(),notes=b.mode==='template'?'':b.mode==='assign'?stxt(b.notes||'',4000):sreq(b.notes,4000),stmts:D1PreparedStatement[]=[];checks.push(leadMemberGuard(db,b.id,members));if(a)checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?) THEN guard ELSE 0 END WHERE id=?').bind(a.id,a.revision,b.id));
 const put=(id:string,type:string,data:any,old?:any)=>{const d={...data,history:[...(old?.data.history||[]),{actor:u.userId,mode:b.mode,...(b.mode==='template'?{}:{notes}),at:now}]};stmts.push(old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(d),now,id,old.revision):db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(id,type,JSON.stringify(d),now,now));};
 const current=(type:string)=>{const r=rows.find(r=>r.type===type&&r.id===b.recordId&&r.data.agentId===a!.id);if(!r)fail('پرونده در دسترسی نیست.',404);if(r!.revision!==b.revision)fail('نسخه تغییر کرده؛ تازه‌سازی کنید.',409);return r!;};
 const next=()=>{const due=sday(b.nextDue);if(due<today)fail('موعد بعدی در گذشته نباشد.');return {nextDue:due,nextAction:sreq(b.nextAction,1000)};};
 if(b.mode==='template'){
  if(!['representative','reseller','branch','end_customer'].includes(b.kind))fail('نوع الگو معتبر نیست.');
  const productPrices:{productId:string,unitPrice:string}[]=[];
  for(const item of arr(b.productPrices,100)){
   if(!item||typeof item!=='object'||Array.isArray(item))fail('کالا و قیمت پایه هر ردیف را مشخص کنید.');
   const productId=sreq(item.productId),unitPrice=money(item.unitPrice,true);if(productPrices.some(p=>p.productId===productId))fail('کالای تکراری را در یک ردیف الگو ثبت کنید.');
   const product:any=await db.prepare("SELECT payload FROM records WHERE id=? AND kind='product'").bind(productId).first();
   if(!product||JSON.parse(product.payload).status!=='فعال')fail('کالای فعال برای الگوی فروش انتخاب کنید.');
   checks.push(db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM records WHERE id=? AND kind='product' AND payload=?) THEN guard ELSE 0 END WHERE id=?").bind(productId,product.payload,b.id));
   productPrices.push({productId,unitPrice});
  }
  const templateType=b.templateType??'fixed';if(!['fixed','promotion'].includes(templateType))fail('نوع الگوی فروش معتبر نیست.');
  const effectiveFrom=sday(b.effectiveFrom);if(!isIsoDay(effectiveFrom))fail('تاریخ شروع معتبر لازم است.');
  if(b.consumerBase===true){
   if(effectiveFrom<today)fail('تاریخ شروع قیمت مصرف‌کننده نمی‌تواند در گذشته باشد.');
   for(const p of productPrices){
    const current=consumerPriceAt(rows,p.productId,effectiveFrom);
    if((current?.template.id||'')!==b.baseSources?.[p.productId])fail('قیمت مصرف‌کننده تغییر کرده است. الگو را دوباره بررسی کنید.',409);
    if(templateType==='promotion'&&current&&p.unitPrice!==current.unitPrice)fail('برای پروموشن، قیمت مصرف‌کننده را ثابت نگه دارید و تخفیف را تغییر دهید.');
   }
  }
  let period:{}|{durationDays:number,effectiveTo:string}={};
  if(templateType==='promotion'){
   const durationDays=integer(b.durationDays,1,Number.MAX_SAFE_INTEGER),effectiveTo=promotionEndDay(effectiveFrom,durationDays);if(!effectiveTo)fail('مدت پروموشن باید تاریخ پایان معتبر ایجاد کند.');
   if(productPrices.some(p=>!selectFixedSalesTemplate(rows,b.kind,effectiveFrom,p.productId)))fail('ابتدا برای تمام کالاهای پروموشن، الگوی ثابت همین نوع خریدار و معتبر در تاریخ شروع تعریف کنید.');
   const overlap=overlappingSalesPromotion(rows,b.kind,effectiveFrom,effectiveTo!,productPrices.map(p=>p.productId));if(overlap)fail('بازه پروموشن برای کالای مشترک و همین نوع خریدار همپوشانی دارد؛ روز شروع و پایان هر دو جزو بازه هستند.');
   period={durationDays,effectiveTo:effectiveTo!};
  }
  // New templates use actual days. Retain the legacy HTTP contract without
  // rewriting saved calendar-month templates or order snapshots.
  const cashBps=integer(b.cashBps,0,10000),minCashBps=integer(b.minCashBps??0,0,10000);
  const term:{days:number,maxDays:number}|{months:number,minMonths:number,maxMonths:number}=b.days!==undefined?{days:integer(b.days,0,maxSalesPaymentDays),maxDays:integer(b.maxDays??maxSalesPaymentDays,0,maxSalesPaymentDays)}:{months:integer(b.months,0,12),minMonths:0,maxMonths:integer(b.maxMonths??12,0,12)};
  if(minCashBps>cashBps||('days' in term?term.days>term.maxDays:term.months>term.maxMonths))fail('مقدار پیش‌فرض باید داخل دامنه مجاز باشد.');
  const previous=latestSalesTemplate(rows,b.kind);if((previous?.id||'')!==(b.previousId||''))fail('الگو تغییر کرده؛ تازه‌سازی کنید.',409);
  const baselines=productPrices.map(p=>selectFixedSalesTemplate(rows,b.kind,effectiveFrom,p.productId)),rates=new Set(baselines.map(t=>t?.data.discountBps??0));
  if(b.discountBps===undefined&&rates.size>1)fail('تخفیف پایه کالاهای انتخابی متفاوت است؛ درصد تخفیف این الگو را مشخص کنید.');
  const discountBps=integer(b.discountBps??baselines[0]?.data.discountBps??0,0,9000);
  if(b.consumerBase===true&&cashBps===10000&&(!('days' in term)||term.days!==0))fail('مهلت پرداخت کاملاً نقدی باید صفر روز باشد.');
  if(productPrices.some(p=>BigInt(p.unitPrice)*BigInt(10000-discountBps)<BigInt(10000)))fail('مبلغ پس از تخفیف باید حداقل یک ریال باشد.');
  put(b.id,'sales_template',{...(b.consumerBase===true?{consumerBase:true}:{}),kind:b.kind,title:sreq(b.title),templateType,effectiveFrom,...period,productPrices,discountBps,cashBps,minCashBps,maxCashBps:10000,...term,version:(previous?.data.version||0)+1,previousId:previous?.id||''});
 }
 else if(b.mode==='assign'){
  if(a!.revision!==b.revision)fail('نسخه خریدار تغییر کرده؛ فهرست تخصیص را تازه‌سازی کنید.',409);
  if(!a!.data.active||a!.data.kind==='referrer')fail('خریدار فعال برای ثبت فروش انتخاب کنید.');
  const ownerId=sreq(b.ownerId);if(!leadEligible(members.find(m=>m.id===ownerId)))fail('کارشناس فروش فعال انتخاب کنید.');
  put(a!.id,'sales_agent',{...a!.data,ownerId},a);
 }
 else if(b.mode==='partner'){if(a!.revision!==b.revision)fail('نسخه تغییر کرده است.',409);if(!Object.hasOwn(partnerKinds,b.kind)||!leadEligible(members.find(m=>m.id===b.ownerId)))fail('نوع همکاری و مسئول فروش فعال لازم است.');if((a!.data.kind==='referrer')!==(b.kind==='referrer')&&rows.some(r=>r.data.agentId===a!.id&&['sales_order','sales_invoice','sales_contract','sales_payment'].includes(r.type)))fail('نوع حساب دارای سابقه مالی قابل تبدیل نیست؛ پرونده جدا ایجاد کنید.');put(a!.id,'sales_agent',{...a!.data,kind:b.kind,ownerId:b.ownerId,contactDays:integer(b.contactDays,1,365),reorderDays:integer(b.reorderDays,1,365)},a);}
 else if(b.mode==='check_link'){const r=current('sales_payment');if(r.data.method!=='check'||!['received','bounced'].includes(r.data.state)||rows.some(v=>v.type==='sales_allocation'&&v.data.creditId===r.id))fail('فقط چک بدون تخصیص قبلی قابل اتصال است.');const invoice=rows.find(v=>v.type==='sales_invoice'&&v.id===b.invoiceId&&v.data.agentId===a!.id);if(!invoice)fail('فاکتور همین شریک لازم است.');put(r.id,r.type,{...r.data,checkInvoiceId:invoice.id},r);}
 else if(b.mode==='commission_cancel'){const r=current('sales_commission_settlement');if(!['pending','approved'].includes(r.data.state))fail('تسویه پرداخت‌شده قابل لغو نیست.');put(r.id,r.type,{...r.data,state:'cancelled',cancelledBy:u.userId},r);}
 else if(b.mode==='contact'){if(!staff)fail('ثبت تماس با کارشناس فروش است.',403);if(!['call','visit','meeting','message'].includes(b.channel))fail('نوع ارتباط معتبر نیست.');const day=sday(b.day);if(day>today)fail('تاریخ تماس در آینده نیست.');put(b.id,'sales_contact',{agentId:a!.id,channel:b.channel,day,notes,...next()});}
 else if(b.mode==='case'){if(!['training','marketing','support','complaint','development'].includes(b.kind))fail('نوع پرونده معتبر نیست.');if(!a!.data.ownerId)fail('ابتدا مسئول این شریک تعیین شود.');put(b.id,'sales_case',{agentId:a!.id,kind:b.kind,title:sreq(b.title),notes,...next(),state:'open'});}
 else if(b.mode==='case_update'){if(!staff)fail('پیگیری پرونده با کارشناس است.',403);const r=current('sales_case');if(!['open','closed'].includes(b.state))fail('وضعیت معتبر نیست.');put(r.id,r.type,{...r.data,state:b.state,notes,...(b.state==='open'?next():{resolution:notes,closedAt:now})},r);}
 else if(b.mode==='contract'){if(a!.data.kind!=='referrer')fail('قرارداد پورسانت فقط برای عامل معرف است.');const start=sday(b.start),end=sday(b.end);if(start>end||end<today)fail('بازه قرارداد معتبر نیست.');put(b.id,'sales_contract',{agentId:a!.id,reference:sreq(b.reference),start,end,bps:integer(b.bps,0,10000),state:'pending',preparedBy:u.userId,notes,basis:'net-collected-v1'});}
 else if(b.mode==='contract_review'){const r=current('sales_contract');if(r.data.state!=='pending'||r.data.preparedBy===u.userId||typeof b.approved!=='boolean')fail('بررسی مستقل قراردادِ در انتظار لازم است.');if(b.approved&&rows.some(v=>v.type==='sales_contract'&&v.data.agentId===a!.id&&v.data.state==='approved'&&v.data.start<=r.data.end&&v.data.end>=r.data.start))fail('قرارداد مصوب همپوشان وجود دارد.');put(r.id,r.type,{...r.data,state:b.approved?'approved':'rejected',reviewedBy:u.userId},r);}
 else if(b.mode==='commission_settlement'){if(a!.data.kind!=='referrer')fail('حساب پورسانتی لازم است.');const amount=money(b.amount,true),c=commissionAccount(rows,a!.id);if(rial(amount)>rial(c.available))fail('مبلغ بیش از پورسانت آزاد وصول‌شده است.');put(b.id,'sales_commission_settlement',{agentId:a!.id,amount,state:'pending',preparedBy:u.userId,notes});}
 else {const r=current('sales_commission_settlement'),c=commissionAccount(rows,a!.id);if(b.mode==='commission_review'){if(r.data.state!=='pending'||r.data.preparedBy===u.userId||typeof b.approved!=='boolean')fail('بررسی مستقل تسویه در انتظار لازم است.');if(b.approved&&rial(c.available)<BigInt(0))fail('پس از برگشت وصول یا کالا، پورسانت کافی نیست.');put(r.id,r.type,{...r.data,state:b.approved?'approved':'rejected',reviewedBy:u.userId},r);}else{if(r.data.state!=='approved'||rial(c.available)<BigInt(0))fail('تسویه مصوب و پورسانت کافی لازم است.');const reference=sreq(b.reference,300),day=sday(b.day);if(day>today||rows.some(v=>v.type==='sales_commission_settlement'&&v.data.state==='paid'&&v.data.reference===reference))fail('تاریخ یا مرجع پرداخت معتبر نیست.');put(r.id,r.type,{...r.data,state:'paid',reference,day,paidBy:u.userId},r);}}
 await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(b.id,'sales_network_'+b.mode,signature,u.userId,now),...checks,...stmts,db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,b.recordId||a?.id||b.id,'sales_network_'+b.mode,signature,now)]);return {saved:true};}
