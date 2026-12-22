import {staffMissionProfileWork} from './staff-mission-tasks';
import {contractAlerts} from './personnel-employment';
import {hrActor,hrRows} from './personnel';
import {storage} from './storage';
import {homeAgencyApprovalWork} from './home-service-agency-tasks';
import {serviceContractProfileWork} from './service-contract-tasks';
import {commercialProfileWork} from './service-commercial-tasks';
import {serviceSteps} from './after-sales';
import {warehouseTarget} from './warehouse-workspace';
import {mcpActor} from './mcp/context';
import type {DispatchRow} from './warehouse-dispatch';
import {transportCanSee} from './transport';
import {roleProfiles,materialProfileWork,treasuryTestTarget,salesBankRowTarget,salesBankTestTarget,bankGapTarget,bankTestGapTarget,type ProfileWork} from './role-profiles';
import {coverage,nextWork} from './sourcing';
import type {Session} from './permissions';
import {rewardPeriods,salesRewardProgress} from './sales-rewards';
import {dayAt,memberId} from './duties';
import {rial,salesAccounts,salesOrderProgress} from './sales-contract';
import {shortageRoles,canActOnShortage,shortageStages,type Shortage} from './handoff-shortage';
import {treasuryProfileTest,treasuryRows} from './treasury';
import {bankEntities} from './sales-bank';
import {bankCoverage,bankPaymentReviewDue,coveredBankPeriods,missingBankDays} from './sales-bank-coverage';
import {formatDate} from './persian-date';
import {bankAmbiguities,readyBankRowForPayment} from './sales-bank-contract';
import {runBankProfileTest} from './sales-bank-profile-test';
import {custodianProfileWork} from './asset-profile-work';
import {hospitalJobTaskTitle,hospitalManagerProfileId,isHospitalServiceProfile} from './hospital-role-home';

export async function handoffShortageWork(user:Session,warehouseIds?:ReadonlySet<string>):Promise<ProfileWork[]>{
 const roles=shortageRoles(user);
 if(!Object.values(roles).some(Boolean))return [];
 const rows=(await storage().prepare("SELECT id,data FROM flow_entities WHERE type='handoff' AND json_type(data,'$.shortages')='object' AND json_extract(data,'$.state')='pending'").all()).results;
 return rows.flatMap(row=>{
  const id=String(row.id),data=JSON.parse(String(row.data));
  if(warehouseIds&&!warehouseIds.has(data.warehouseId))return [];
  return Object.entries(data.shortages as Record<string,Shortage>).filter(([,item])=>canActOnShortage(roles,item.stage)).map(([deviceId,item])=>({
   id:id+':'+deviceId,title:shortageStages[item.stage]+' · '+deviceId.replace(/^device:/,''),section:'fulfillment',target:'handoff-shortage:'+id,sourceId:id,state:item.stage,
  }));
 });
}
export async function warehouseRoleWork(inventory:{profileId?:string;ids:ReadonlySet<string>;singleLineWarehouseId?:string}):Promise<ProfileWork[]>{
 const {profileId,ids,singleLineWarehouseId}=inventory;
 if(!profileId||!ids.size)return [];
 const db=storage(),warehouseIds=JSON.stringify([...ids]);
 const statement=profileId==='line-store'
  ?db.prepare("SELECT id,type,data FROM flow_entities WHERE type IN ('request','build','line_return','worker_output','build_project') AND COALESCE(NULLIF(json_extract(data,'$.lineWarehouseId'),''),?) IN (SELECT value FROM json_each(?)) ORDER BY created,id").bind(singleLineWarehouseId||'',warehouseIds)
  :db.prepare("SELECT id,type,data FROM flow_entities WHERE type IN ('request','receipt','handoff','inventory_count','build_project','scrap_transfer','line_return') AND json_extract(data,'$.warehouseId') IN (SELECT value FROM json_each(?)) ORDER BY created,id").bind(warehouseIds);
 const rows=(await statement.all<{id:string;type:string;data:string}>()).results.map(row=>({...row,data:JSON.parse(row.data)}));
 return materialProfileWork(profileId,rows);
}

/** Position queue from real domain stages, never fabricated assignees. */
export async function profileWork(user:Session,missions?:Awaited<ReturnType<typeof staffMissionProfileWork>>):Promise<{work:ProfileWork[];pendingQuality:number;workHasMore?:boolean}>{
 const selected=user.actingRole||user.profileReview;
 const profile=roleProfiles.find(p=>p.id===selected?.id);if(!profile?.operational)return {work:[],pendingQuality:0};
 if(profile.id==='personnel-hr'){const actor=await hrActor(user);if(!actor.has('hr'))return {work:[],pendingQuality:0};return {work:contractAlerts(await hrRows()).map(a=>({id:a.id,title:'پیگیری قرارداد · '+a.name,section:'personnel',target:a.id,sourceId:a.id,state:a.stage})),pendingQuality:0};}
 if(profile.id==='custodian')return custodianProfileWork(user);
 const db=storage(),missionWork=missions??await staffMissionProfileWork(user);
 if(isHospitalServiceProfile(profile.id)){
  const manager=profile.id===hospitalManagerProfileId,work:ProfileWork[]=[...missionWork.work];
  const waiting=await db.prepare(`SELECT j.id,j.type,j.data FROM flow_entities j JOIN flow_entities c
   ON c.id=json_extract(j.data,'$.centerId') AND c.type='hospital_center' AND json_extract(c.data,'$.active')=1
   WHERE (j.type='hospital_job' AND json_extract(j.data,'$.state') IN ('requested','declined'))
    OR (?=1 AND ((j.type='hospital_job' AND json_extract(j.data,'$.state') IN ('accepted','disputed','quoted','completed'))
    OR (j.type='hospital_part_request' AND json_extract(j.data,'$.state')='requested')
    OR (j.type='hospital_check' AND json_extract(j.data,'$.failed')=1 AND json_extract(j.data,'$.review') IS NULL)))
   ORDER BY j.updated DESC,j.id LIMIT 51`).bind(Number(manager)).all<{id:string;type:string;data:string}>();
  for(const row of waiting.results.slice(0,50)){
   const {serial,state,kind}=JSON.parse(row.data);
   const title=row.type==='hospital_part_request'?'بررسی درخواست قطعه تکنسین بیمارستانی':
    row.type==='hospital_check'?'بررسی فرم کنترلی نامنطبق مرکز':
    manager?hospitalJobTaskTitle(state,kind):state==='requested'?'بررسی درخواست خدمات':'پیگیری پیش‌فاکتور ردشده';
   work.push({id:row.id,title:title+(serial?' · '+serial:''),section:'hospital',target:row.id,sourceId:row.id,state:state||'pending'});
  }
  return {work,pendingQuality:0,workHasMore:missionWork.hasMore||waiting.results.length>50};
 }
 const rows=(await db.prepare("SELECT id,type,data FROM flow_entities WHERE type IN ('receipt','request','sourcing_plan','sourcing_quote','purchase_order','worker_output','scrap_transfer','scrap_sale_request','build','inventory_count','build_project','handoff','worker_nonconforming','line_return','worker_count_round','receipt_observation','purchase_payable','routine_lot','transport') ORDER BY id").all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)}));
 let workHasMore=missionWork.hasMore;
 const work:ProfileWork[]=[...materialProfileWork(profile.id,rows),...missionWork.work];
 const serviceRows=(await db.prepare("SELECT * FROM flow_entities WHERE type IN ('as_commercial_request','as_service_work','as_service_catalog_request','as_case','as_order','as_agent','as_service_contract','as_claim','as_shipment')").all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)}));
 work.push(...commercialProfileWork(user,serviceRows),...serviceContractProfileWork(user,serviceRows),...homeAgencyApprovalWork(user,serviceRows));
 if(profile.id==='central-store'&&user.permissions.serviceRoles?.includes('inventory'))for(const order of serviceRows.filter(r=>r.type==='as_order'&&r.data.domain==='home'&&r.data.state==='approved'&&r.data.lines.some((l:any)=>l.prepared<l.quantity)))work.push({id:order.id+':prepare',title:'آماده‌سازی قطعات نماینده خدمات',section:'after-sales',target:'service-orders:'+order.id,sourceId:order.id,state:order.data.state});
 if(['home-service-customer-support','home-service-technician','home-service-intake','home-service','home-service-manager','home-service-representative'].includes(profile.id)){
  const own=user.permissions.serviceAgentId,roles=user.permissions.serviceRoles||[];
  for(const c of serviceRows.filter(r=>r.data.domain==='home'&&(!own||r.data.agentId===own)&&(!['home-service-customer-support','home-service-technician','home-service-intake'].includes(profile.id)||r.type==='as_case'&&!r.data.agentId))){
   if(c.type==='as_case')for(const step of await serviceSteps(c))if(roles.includes('manager')||roles.includes(step.role))work.push({id:c.id+':'+step.key,title:step.title,section:'after-sales',target:c.type==='as_case'&&!c.data.agentId?'service-office:case:'+c.id:c.id,sourceId:c.id,state:c.data.state});
   if(c.type==='as_claim'&&c.data.state==='received'&&(roles.includes('manager')||roles.includes('coordinator')))work.push({id:c.id+':review',title:'بررسی فیزیکی داغی و مستندات تعمیر',section:'after-sales',target:c.type==='as_case'&&!c.data.agentId?'service-office:case:'+c.id:c.id,sourceId:c.id,state:c.data.state});
   if(c.type==='as_claim'&&['awaiting_return','sent','rejected'].includes(c.data.state)&&roles.includes('agent'))work.push({id:c.id+':return',title:'ارسال و پیگیری داغی قطعه',section:'after-sales',target:c.type==='as_case'&&!c.data.agentId?'service-office:case:'+c.id:c.id,sourceId:c.id,state:c.data.state});
   if(c.type==='as_order'&&c.data.state==='requested'&&(roles.includes('manager')||roles.includes('coordinator')))work.push({id:c.id+':approve',title:'بررسی درخواست قطعه نماینده',section:'after-sales',target:c.type==='as_case'&&!c.data.agentId?'service-office:case:'+c.id:c.id,sourceId:c.id,state:c.data.state});
  }
 }
 const competing=new Set<string>(),liveBankReviews=new Set<string>();
 if(profile.id==='finance-director'&&!user.actingRole){
  const accounts=await treasuryProfileTest(user,treasuryRows);
  for(const account of accounts.filter(row=>row.data.state==='review'))work.push({id:account.id+':treasury-test',title:'تأیید حساب آزمایشی · '+account.data.title,section:'treasury',target:treasuryTestTarget+account.id,sourceId:account.id,state:'review'});
 }
 if(profile.id==='treasurer'){
  const live=await bankEntities(),test=user.actingRole?[]:await runBankProfileTest(user,()=>bankEntities());
  for(const [records,prefix] of [[live,bankGapTarget],[test,bankTestGapTarget]] as const){
   if(user.actingRole&&prefix===bankTestGapTarget)continue;
   for(const gap of missingBankDays(bankCoverage(records,dayAt()))){
    const target=prefix+gap.accountId+':'+gap.day+':'+gap.source;
    const kind=gap.source==='pos'?'پوز':'گردش حساب';
    work.push({id:target,title:'اکسل '+kind+' دریافت‌نشده'+(prefix===bankTestGapTarget?' آزمایشی':'')+' · '+gap.title+' · '+formatDate(gap.day),section:'sales-bank',target,sourceId:target,state:'pending'});
   }
  }
 }
 if(profile.id==='sales-finance'){
  const live=await bankEntities(),test=user.actingRole?[]:await runBankProfileTest(user,()=>bankEntities());
  for(const [records,target] of [[live,salesBankRowTarget],[test,salesBankTestTarget]] as const){
   if(user.actingRole&&target===salesBankTestTarget)continue;
   const testMode=target===salesBankTestTarget,today=dayAt(),periods=coveredBankPeriods(records);
   const review=records.filter(row=>row.type==='sales_payment'&&row.data.method==='bank'&&row.data.state==='pending'&&bankPaymentReviewDue(row,periods,today)&&!readyBankRowForPayment(row,records));
   const reviewIds=new Set(review.map(row=>row.id));
   if(!testMode)for(const id of reviewIds)liveBankReviews.add(id);
   for(const {row,assessment} of bankAmbiguities(records)){
    const candidates=assessment.candidates.filter(candidate=>reviewIds.has(candidate.id));
    if(!candidates.length)continue;
    for(const candidate of candidates)competing.add(candidate.id);
    work.push({id:row.id+':bank-conflict',title:'مغایرت واریز بانکی'+(testMode?' آزمایشی':''),section:'sales-bank',target:target+row.id,sourceId:row.id,state:'pending'});
   }
   if(testMode)for(const payment of review.filter(row=>!competing.has(row.id)))work.push({id:payment.id+':payment-test',title:'بررسی اعلام واریز آزمایشی',section:'sales-bank',target:salesBankTestTarget,sourceId:payment.id,state:'pending'});
  }
 }
 if(profile.workflowRoles.length){for(const plan of rows.filter(r=>r.type==='sourcing_plan')){
  const steps=nextWork(plan,rows.filter(r=>r.type==='sourcing_quote'&&r.data.planId===plan.id),rows.filter(r=>r.type==='purchase_order'&&r.data.planId===plan.id),await coverage(plan),rows.filter(r=>r.type==='receipt'));
  for(const step of steps.filter(s=>profile.workflowRoles.includes(s.role)))work.push({id:plan.id+':'+step.key,title:step.title,section:step.sourceSection||'sourcing',target:step.sourceId||plan.id,sourceId:plan.id,state:plan.data.state});
 }}
 for(const record of rows.filter(r=>r.type==='purchase_payable')){
  const route=record.data.route;
  for(const request of record.data.paymentRequests||[]){
   const add=(role:string,key:string,title:string)=>{
    if(profile.workflowRoles.includes(role))work.push({id:record.id+':'+request.id+':'+key,title,section:'sourcing',target:'purchase-payable:'+record.id,sourceId:record.id,state:request.state});
   };
   if(request.state==='finance')add('finance','review','بررسی درخواست پرداخت خرید');
   if(request.state==='approved')add('finance','execute','ثبت پرداخت مصوب خرید');
   if(request.state==='ceo'||request.state==='returned'&&request.returnedBy==='ceo'&&Object.keys(request.answers||{}).length)add('ceo','decide','تصمیم درباره درخواست پرداخت');
   if(request.state==='returned')for(const role of request.returnTo||[])if(!request.answers?.[role])add(role==='buyer'?route:role,'answer:'+role,'پاسخ به برگشت درخواست پرداخت');
   if(request.latestPaymentId&&request.paymentAcknowledgement?.paymentId!==request.latestPaymentId)add(route,'ack','مشاهده رسید پرداخت خرید');
  }
 }
 if(profile.id==='logistics'){
  const queue=await (await import('./office-supply')).officeLogisticsWork(user);
  work.push(...queue.work);
  if(queue.more)workHasMore=true;
  for(const mission of rows.filter(row=>row.type==='transport')){
   const d=mission.data;
   const title=d.blocker?.state==='open'?'پیگیری مانع حمل':d.state==='requested'?'تخصیص مأموریت حمل':d.state==='disputed'?'رسیدگی به مغایرت حمل':!d.inbound&&['carrier','offered'].includes(d.state)?'پیگیری تحویل محموله':'';
   if(title&&await transportCanSee(user,mission)){
    work.push({id:mission.id+':transport',title:title+' · '+d.code,section:'transport',target:mission.id,sourceId:mission.id,state:d.state});
   }
  }
 }
 if(profile.id==='driver'&&selected?.missionId){
  const mission=rows.find(row=>row.type==='transport'&&row.id===selected?.missionId);
  const d=mission?.data;
  const title=d?.blocker?.state==='open'?'پیگیری مانع حمل':d?.state==='assigned'?'چک‌لیست و تحویل‌گیری بار':d?.state==='collected'?'ثبت تحویل یا ارسال بار':d?.missingDocuments?'تکمیل مدارک حمل':'';
  if(mission&&title)work.push({id:mission.id+':driver',title:title+' · '+d.code,section:'transport',target:mission.id,sourceId:mission.id,state:d.state});
 }
 if(profile.id==='central-store'){
  const supply=await (await import('./office-supply')).centralSupplyWork(user,new Request('https://internal.invalid/api/tasks'));
  work.push(...supply.work);
  if(supply.more)workHasMore=true;
  const {GET}=await import('@/app/api/warehouse/dispatch/route');
  const response=await mcpActor.run(user,()=>GET(new Request('https://internal.invalid/api/warehouse/dispatch')));
  if(response.ok){
   const {rows:dispatch}=await response.json() as {rows:DispatchRow[]};
   for(const order of dispatch.filter(row=>['منتظر رزرو / آماده‌سازی','منتظر آماده‌سازی','آماده ارسال','منتظر حواله انبار'].includes(row.state))){
    work.push({id:order.id+':dispatch',title:'آماده‌سازی و ارسال سفارش '+order.reference,section:'warehouse',target:warehouseTarget('fulfillment',order.id,'dispatch'),sourceId:order.sourceId,state:order.state});
   }
  }
 }
 const {returnRoles,returnActions}=await import('./sales-return-contract');
 if(Object.values(returnRoles(user)).some(Boolean)){
  const {returnWorkspace}=await import('./sales-return-workflow'),{items=[]}=await returnWorkspace(user);
  for(const item of items)for(const action of item.actions)work.push({id:item.id+':'+action,title:returnActions[action]+' · '+item.serial,section:'sales-returns',target:item.id,sourceId:item.id,state:'open'});
 }
 if(['home-sales','hospital-sales','sales-manager','sales-finance','sales-representative'].includes(profile.id)){
  const {salesRows,salesVisible,salesDelivery}=await import('./sales'),sales=await salesRows();
  const buyerIds=new Set<string>();
  for(const buyer of sales.filter(row=>row.type==='sales_agent'&&row.data.active))if(await salesVisible(user,buyer))buyerIds.add(buyer.id);
  const own=sales.filter(row=>buyerIds.has(row.data.agentId));
  function addWork(row:any,title:string,section='sales',target=''){
   work.push({id:row.id+':'+profile!.id,title,section,target,sourceId:row.id,state:row.data.state});
  }
  for(const row of own){
   if(profile.id==='sales-finance'&&row.type==='sales_reward'&&row.data.state==='active'&&salesRewardProgress(row,sales,dayAt()).ready){
    const period=row.data.period as keyof typeof rewardPeriods;
    addWork(row,'تأیید '+rewardPeriods[period],'sales','sales-view:reward-'+period+':'+row.id);
   }
   if(row.type==='sales_cutover'&&((profile.id==='sales-finance'&&row.data.state==='finance')||(profile.id==='sales-representative'&&row.data.state==='buyer')||(profile.id==='home-sales'&&row.data.state==='returned')))addWork(row,'تطبیق سوابق خریدار','sales','sales-view:cutover:'+row.data.agentId);
   if(row.type==='sales_request'&&((profile.id==='sales-manager'&&row.data.state==='manager')||(profile.id==='sales-representative'&&['choice','ready','proposal'].includes(row.data.state)&&(!row.data.until||row.data.until>new Date().toISOString()))))addWork(row,'بررسی شرایط خرید '+row.data.code,'sales','order:'+row.id);
   if(profile.id==='sales-manager'&&row.type==='sales_order'&&row.data.state==='submitted')addWork(row,'بررسی سفارش '+row.data.code,'sales','order:'+row.id);
   if(profile.id==='sales-finance'&&row.type==='sales_order'&&['credit_review','sales_approved'].includes(row.data.state))addWork(row,'بررسی مالی سفارش '+row.data.code,'sales','order:'+row.id);
   if(profile.id==='sales-finance'&&row.type==='sales_payment'&&!competing.has(row.id)&&(row.data.state==='pending'||row.data.disposition?.state==='pending')&&(row.data.method!=='bank'||liveBankReviews.has(row.id)))addWork(row,row.data.method==='bank'?'بررسی اعلام واریز':'بررسی پرداخت یا چک','sales','account:'+row.data.agentId);

  }
  if(['home-sales','hospital-sales'].includes(profile.id)){
   const {isPartner,partnerFollowup}=await import('./sales-calls');
   for(const buyer of sales.filter(row=>row.type==='sales_agent'&&buyerIds.has(row.id)&&isPartner(row))){
    const follow=partnerFollowup(buyer,sales,dayAt());
    if(follow.reasons.length&&follow.due<=dayAt())addWork(buyer,'پیگیری '+buyer.data.name+' · '+follow.reasons.join('؛ '),'sales','sales-view:calls:'+buyer.id);
   }
  }
  if(profile.id==='sales-manager'){
   const {pendingSalesEnrollments}=await import('./sales-representative-enrollment');
   work.push(...await pendingSalesEnrollments(db,user,await memberId(user)));
   const {readSalesCalls}=await import('./sales-calls');
   const callReview=await readSalesCalls(user);
   for(const call of callReview.referrals.filter(row=>row.data.referral.state==='open')){
    addWork(call,'رسیدگی به ارجاع تماس · '+call.data.name,'sales','sales-view:calls:referral:'+call.id);
   }
  }
  if(profile.id==='home-sales'){
   const today=dayAt(),deliveries=await salesDelivery(own,[...buyerIds]);
   for(const order of own.filter(row=>row.type==='sales_order'&&!['cancelled','rejected'].includes(row.data.state))){
    const progress=salesOrderProgress(order,deliveries,today);
    if(progress.stage!=='delivered')addWork(order,'پیگیری سفارش '+order.data.code,'sales','order:'+order.id);
   }
   for(const buyerId of buyerIds){
    const account=salesAccounts(own,buyerId,today);
    for(const invoice of account.invoices){
     if(invoice.installments.some((part:any)=>part.days<=7&&rial(part.remaining)>BigInt(0))){
      addWork(invoice,'پیگیری سررسید فاکتور '+invoice.data.reference,'sales','account:'+buyerId);
     }
    }
   }
  }
  if(['hospital-sales','sales-manager'].includes(profile.id)&&buyerIds.size){
   const intakes=(await db.prepare("SELECT id,data FROM flow_entities WHERE type='build_intake' AND json_extract(data,'$.state')=?").bind(profile.id==='sales-manager'?'commercial_review':'returned').all()).results;
   for(const row of intakes){const data=JSON.parse(String(row.data));if(buyerIds.has(data.agentId))addWork({id:row.id,data},profile.id==='sales-manager'?'بررسی تجاری سفارش ساخت':'اصلاح مشخصات سفارش ساخت','build-intake',String(row.id));}
  }
  if(profile.id==='sales-representative'){
   const seen=new Set<string>();
   for(const delivery of await salesDelivery(own,[...buyerIds])){
    const mission=delivery.transport;
    if(mission&&!mission.awaitingWaybill&&!seen.has(mission.id)&&['carrier','offered'].includes(mission.state)){seen.add(mission.id);addWork({id:mission.id,data:{state:mission.state}},'تأیید دریافت محموله '+mission.code,'transport',mission.id);}
   }
  }
 }
 const allowed=work.filter(w=>!w.warehouseId||!['central-store','line-store','quality'].includes(profile.id)||selected!.warehouseIds.includes(w.warehouseId));
 return {work:allowed,workHasMore,pendingQuality:profile.id==='central-store'?rows.filter(r=>r.type==='receipt'&&['pending_qc','awaiting_qc_template'].includes(r.data.state)&&selected!.warehouseIds.includes(r.data.warehouseId)).length:0};
}
