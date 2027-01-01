import {capacityGuard,quantityByWarehouse} from '@/lib/sale-quantity';
import {buyerEvents,reconcileBuyers} from '@/lib/sale-accounting';
import {after} from 'next/server';
import {convertOffer} from '@/lib/price-offers';
import {orderPreview} from '@/lib/sales-order-preview';
import {buyerCredit,heldUnits,quotaFor,monthKey,liveOffer,isPartnerBuyer,publicTerms,remainder,requestView,type Demand} from '@/lib/partner-allocation';
import {readyItems,availableDevices} from '@/lib/partner-queue';
import {salesPaymentDays,salesPaymentMaxDays} from '@/lib/sales-payment-terms';
import {currentCustomPrice} from '@/lib/custom-cost-analysis';
import {recordDailyForm} from '@/lib/daily-work';
import {dailyWorkFormKey} from '@/lib/daily-work-contract';
import {productionInstallments} from '@/lib/custom-production-contract';
import {drainAccountingQueue} from '@/lib/accounting';
import {deferDispatchBalance} from '@/lib/sales-dispatch-terms';
import {withRepresentativeSample} from '@/lib/representative-sample';
import {returnTaskStatements} from '@/lib/sales-return-tasks';
import {qmsDispatchGuard} from '@/lib/qms-release';
import {assertWarehouseNotCounting} from '@/lib/stocktake-lock';
import {normalizeIranLocation,iranProvinces,iranLocalities} from '@/lib/iran-locations';
import {salesRepresentationLinks,salesLinkWorkspace} from '@/lib/representative-links';
import {storedAccessPermissions} from '@/lib/permissions';
import {buildIntakeRoles} from '@/lib/build-intake-access';
import {asciiDigits} from '@/lib/batch-number';
import {productProductionMode} from '@/lib/model';
import {usesAssignedSalesAccounts} from '@/lib/sales-contract';
import {bankCode,readyBankRowForPayment} from '@/lib/sales-bank-contract';
import {bankEntities,recordSalesBankMatch} from '@/lib/sales-bank';
import {bankPaymentReviewDue,coveredBankPeriods} from '@/lib/sales-bank-coverage';
import {bankTestBuyer,runBankProfileTest} from '@/lib/sales-bank-profile-test';
import {mcpActor} from '@/lib/mcp/context';
import {digest} from '@/lib/password-auth';
import {identifyExistingRepresentative,representativeParty,automaticRepresentativeAccount,initialRepresentativeAccount,representativePublic} from '@/lib/representative-account';
import {termsPlan,allocationPlan,partnerKinds} from '@/lib/sales-network-contract';
import {leadMembers,leadMemberGuard} from '@/lib/sales-leads';
import {salesVisible,liveSalesUser} from '@/lib/sales';
import {homeSalesAdminReview} from '@/lib/sales-access';
import {trainingContext} from '@/lib/training-context';
import {leadConvert} from '@/lib/sales-leads';
import {syncLeadTasks} from '@/lib/sales-lead-tasks';
import {goalProgress} from '@/lib/sales-monitor-contract';
import {scanSalesMonitor} from '@/lib/sales-monitor';
import {requireAccess,checkOrigin,accessResponse} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {boundedBody} from '@/lib/firmware-storage';
import {dayAt,addDay,memberId} from '@/lib/duties';
import {salesRoles,salesActions,salesHelp,salesAccounts,salesCheckPosition,salesSecuredCredit,salesTargetProgress,salesMilestones,salesProxyModes,salesOrderProgress,rial,total} from '@/lib/sales-contract';
import {cutoverAvailability} from '@/lib/sales-cutover-progress';
import {cutoverOperation} from '@/lib/sales-cutover';
import {salesFail as fail,salesRep,salesManager,salesStaff,salesFinance,salesRead,salesWarehouse,salesViewer,salesReportRead,salesScope,salesLock,salesRows,salesEntity,salesBasePrice,salesQuote,salesSubmission,salesPaymentSubmission,salesDelivery,publicSalesFile,sreq as req,stxt as txt,money,integer,arr,sday} from '@/lib/sales';
import {salesIdentityConflict,canAccessSalesApplication,enrollmentRecord,enrollmentActions,enrollmentExpert,prepareSalesEnrollment,readSalesEnrollment,salesAccountScope,pendingSalesEnrollments} from '@/lib/sales-representative-enrollment';

import {syncSalesTasks} from '@/lib/sales-tasks';

import {custodyConditions,heldSalesCustody,publicSalesCustody} from '@/lib/sales-custody';
const json=(d:any,status=200)=>Response.json(d,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
async function dbReceivingAccounts(){
 const db=storage(),test=trainingContext.getStore();
 const query="SELECT id,revision,data FROM flow_entities WHERE type IN ('treasury_account','sales_receiving_account') AND json_extract(data,'$.state')='active' AND json_extract(data,'$.kind')='bank' AND json_extract(data,'$.currency')='IRR'";
 const statement=test?.salesBankTest?db.prepare(query+" AND json_extract(data,'$.profileTestOwner')=?").bind(test.actor):db.prepare(query+" AND json_extract(data,'$.profileTestOwner') IS NULL");
 return (await statement.all()).results.map((a:any)=>{const d=JSON.parse(a.data);return {id:a.id,revision:a.revision,title:d.title,number:d.number,iban:d.iban,cardNumber:d.cardNumber,currency:d.currency};});
}
// Only the assigned expert may attest to a phone or message agreement.
function canConfirmAgreement(u:Parameters<typeof salesStaff>[0],mid:string,agent:any,d:any){
 const source=d.submission;
 return !!mid&&salesStaff(u)&&!salesManager(u)&&!salesRep(u)&&!u.profileReview&&
  isPartnerBuyer(agent)&&agent.data.ownerId===mid&&agent.id===d.agentId&&
  d.state==='proposal'&&!!d.proposal?.quoteHash&&source?.onBehalf===true&&
  source.agentId===agent.id&&['phone','message'].includes(source.channel);
}
async function get(request:Request){try{
 const statusAgent=new URL(request.url).searchParams.get('cutoverStatus');
 if(statusAgent!==null){
  const u=await liveSalesUser(await requireAccess());
  if(!salesRep(u)||!statusAgent||statusAgent!==u.permissions.salesAgentId)fail('دسترسی به این پرونده ندارید.',404);
  await salesScope(u,statusAgent,'read');
  const row=await storage().prepare(`SELECT revision, json_extract(data,'$.state') AS state,
   json_extract(data,'$.acceptedAt') AS acceptedAt FROM flow_entities
   WHERE id=? AND type='sales_cutover' AND json_extract(data,'$.agentId')=?`)
   .bind('cutover:'+statusAgent,statusAgent).first<{revision:number;state:string;acceptedAt:string|null}>();
  if(!row||!['buyer','finance','approved'].includes(row.state))return fail('پرونده در دسترس نیست.',404);
  return json({agentId:statusAgent,revision:row.revision,state:row.state,acceptedAt:row.state==='buyer'?null:row.acceptedAt});
 }
 if(new URL(request.url).searchParams.has('reviewQueue')){
  const actor=await liveSalesUser(await requireAccess());
  if(!salesManager(actor))fail('بررسی پرونده‌ها با مدیر فروش است.',403);
  const pending=await pendingSalesEnrollments(storage(),actor,await memberId(actor));
  return json({queue:pending.map(w=>w.sourceId)});
 }
 const u=await liveSalesUser(await requireAccess());if(!salesRead(u)&&!salesWarehouse(u))fail('دسترسی فروش ندارید.',403);const q=new URL(request.url).searchParams;if(q.has('enrollment'))return json(await readSalesEnrollment(storage(),u,await enrollmentRecord(storage(),u,req(q.get('enrollment'))),q.get('identityEdit')==='1'));if(q.get('locations')==='1'){if(!salesManager(u))fail('مجوز تعریف نماینده لازم است.',403);return json({provinces:iranProvinces,localities:q.has('province')?iranLocalities(q.get('province')):[]});}const all=await salesRows(),selected=new URL(request.url).searchParams.get('agent')||'',own=salesRep(u)?u.permissions.salesAgentId!:selected;if(salesRep(u)&&selected&&selected!==own)fail('پرونده پیدا نشد یا دسترسی ندارید.',404);if(own)await salesScope(u,own,'read');
 const candidates=all.filter(r=>r.type==='sales_agent'&&(!own||r.id===own)),visible=await Promise.all(candidates.map(a=>salesVisible(u,a,'read'))),agents=candidates.filter((_,i)=>visible[i]),ids=agents.map(a=>a.id),rows=all.filter(r=>ids.includes(r.data.agentId)||r.type==='sales_price'&&r.data.agentId==='');const today=dayAt();
 const warehouseOnly=!salesRead(u);if(warehouseOnly)return json({warehouseOnly:true,roles:{warehouse:true},agents:agents.map(a=>({id:a.id,data:{name:a.data.name}})),returns:rows.filter(r=>r.type==='sales_return'&&!r.data.workflowVersion).map(r=>({...r,data:{agentId:r.data.agentId,state:r.data.state,deviceIds:r.data.deviceIds,serials:r.data.serials,reason:r.data.reason,receipt:r.data.receipt}})),help:salesHelp});
 if(q.has('partnerLookup')){
  if(own||!await enrollmentExpert(storage(),u))fail('دسترسی جست‌وجوی فروش ندارید.',403);
  const partners=agents.filter(a=>['representative','reseller','branch','end_customer','referrer'].includes(a.data.kind||'representative')).map(a=>{
   const d=representativePublic(a,salesManager(u)).data;
   return {id:a.id,name:d.name,kind:d.kind||'representative',active:d.active!==false,city:d.city,province:d.province,contact:d.contact,phone:d.phone,mobile:d.mobile};
  });
  return json({partners});
 }
 const homeExpert=await enrollmentExpert(storage(),u);
 const canOperate=await Promise.all(agents.map(a=>salesVisible(u,a)));
 const orderBuyers=homeExpert&&!salesManager(u)&&!salesRep(u)
  ?new Set<string>(agents.filter((a,i)=>canOperate[i]&&a.data.active!==false&&a.data.kind!=='referrer'&&
    Object.hasOwn(partnerKinds,a.data.kind||'representative')&&
    (!u.profileReview?.buyerId||u.profileReview.buyerId===a.id)).map(a=>a.id))
  :undefined;
 const links=await salesLinkWorkspace(storage(),u,agents,orderBuyers);
 const companyBankAccounts=salesStaff(u)||salesFinance(u)||salesRep(u)?await dbReceivingAccounts():[];
 const receivingAccounts=companyBankAccounts.filter(account=>!salesRep(u)||agents.some(agent=>!usesAssignedSalesAccounts(agent.data.kind)||agent.data.receivingAccountIds?.includes(account.id)));
 const products=(await storage().prepare("SELECT id,payload FROM records WHERE kind='product'").all()).results.map((r:any)=>{const p=JSON.parse(r.payload);return {id:r.id,code:p.code,name:p.name||p.model||p.code,model:p.model||'',status:p.status,productionMode:productProductionMode(p)};});
 const buyer=salesRep(u)?agents.find(a=>a.id===own):undefined;
 if(buyer&&buyer.data.active&&usesAssignedSalesAccounts(buyer.data.kind)){
  for(const product of products){
   if(product.status&&product.status!=='فعال')continue;
   const price=salesBasePrice(all,product.id,buyer.data.kind||'representative',today,buyer.id);
   Object.assign(product,{buyerUnitPrice:price?.unitPrice??null});
  }
 }
 const destinationPending=!!buyer&&rows.some(r=>r.type==='sales_destination_request'&&r.data.agentId===buyer.id&&r.data.state==='pending');
 const bankTitles=new Map(companyBankAccounts.map(account=>[account.id,account.title]));
 const bankRowsById=new Map(rows.filter(row=>row.type==='sales_bank_row').map(row=>[row.id,row.data]));
 const bankPeriods=salesRep(u)?coveredBankPeriods(all):new Map();
 const accounts=agents.map(a=>{const account=salesAccounts(rows,a.id,today);const publicReturn=(r:any)=>{if(!r.data.workflowVersion)return r;const {agentId,invoiceId,state,deviceIds,serials,amount,reason,workflowVersion}=r.data;return {...r,data:{agentId,invoiceId,state,deviceIds,serials,amount,reason,workflowVersion}};};return {agentId:a.id,...account,payments:account.payments.map(payment=>{
  const bankRow=bankRowsById.get(payment.data.bankRowId);
  const isTerminalPayment=bankRow?.kind==='pos'&&!!bankRow.terminalId&&bankRow.paymentId===payment.id;
  const claim=payment.data;
  const bankMatchMissing=salesRep(u)&&claim.method==='bank'&&claim.state==='pending'&&!!claim.receivingAccountId&&bankPaymentReviewDue(payment,bankPeriods,today)&&!readyBankRowForPayment(payment,all);
  return {...payment,isTerminalPayment,bankMatchMissing};
 }),returns:account.returns.map(publicReturn),credits:account.credits.map(publicReturn),securedCredit:salesSecuredCredit(rows,a.id,today)};});
 if(salesFinance(u)&&!salesRep(u)&&!trainingContext.getStore())await reconcileBuyers(storage(),accounts,rows);
 const allMembers=!salesRep(u)?(await storage().prepare("SELECT id,name,permissions FROM app_members WHERE status='active'").all()).results.map((m:any)=>{const p=storedAccessPermissions(m.permissions),s={isAdmin:false,permissions:p} as any;return {id:m.id,name:m.name,sales:salesStaff(s),manager:salesManager(s),finance:salesFinance(s)};}).filter(m=>m.sales||m.finance):[];
 const deliveries=await salesDelivery(rows,ids,{showDriver:homeExpert&&salesStaff(u)&&!salesRep(u)}),mid=await memberId(u);
 const applications=!own&&(homeExpert||salesManager(u))?all.filter(a=>a.type==='sales_rep_application'&&(!u.profileReview?.buyerId||a.id===u.profileReview.buyerId)&&(homeExpert&&canAccessSalesApplication(a,u,mid)||salesManager(u)&&(u.isAdmin||!a.data.managerId||a.data.managerId===mid))):[];
 const relatedMembers=new Set([mid,...agents.flatMap(a=>[a.data.ownerId,a.data.financeId,a.data.managerId])]);
 const members=allMembers.filter(m=>salesReportRead(u)||salesFinance(u)||relatedMembers.has(m.id));
 const tasks=(await storage().prepare("SELECT id,assignee,supervisor,due,state,data FROM duty_runs WHERE template_id LIKE 'sales:%' AND state NOT IN ('completed','cancelled')").all()).results.flatMap((t:any)=>{const d=JSON.parse(t.data);if(!d.salesWorkflow||!ids.includes(d.salesAgentId)||!(salesReportRead(u)||t.assignee===mid||t.supervisor===mid))return [];return [{id:t.id,agentId:d.salesAgentId,title:d.title,role:d.workflowRole,cutoverPhase:d.cutoverFollowup?.phase,assignee:t.assignee,assigneeName:members.find(m=>m.id===t.assignee)?.name||(t.assignee===mid?u.name:'نماینده'),supervisor:t.supervisor,due:t.due,state:t.state,late:t.due<new Date().toISOString()}];});
 const pipeline=rows.filter(r=>r.type==='sales_order').map(o=>salesOrderProgress(o,deliveries,today));
 const invoices=accounts.flatMap(a=>a.invoices),returns=rows.filter(r=>r.type==='sales_return'&&r.data.state==='credited');
 const reportProducts=products.map(p=>{const lines=invoices.filter(i=>!i.data.openingId).flatMap(i=>i.data.lines||[]).filter((l:any)=>l.productId===p.id),back=returns.flatMap(r=>r.data.lines).filter(l=>l.productId===p.id);return {...p,quantity:lines.reduce((n:number,l:any)=>n+l.quantity,0)-back.reduce((n:number,l:any)=>n+l.quantity,0),net:String(total(lines,l=>l.net)-total(back,l=>l.net))};}).filter(p=>p.quantity||p.net!=='0');
 const visibleBuyerIds=new Set([...ids,...applications.map(a=>a.id)]);
 const registrationDirectory=homeExpert&&!own&&!u.profileReview?.buyerId?all.filter(a=>(a.type==='sales_agent'&&!a.data.ownerId||a.type==='sales_rep_application')&&!visibleBuyerIds.has(a.id)&&a.data.origin!=='direct_consumer').map(a=>({id:a.id,name:a.data.name,kind:a.data.kind||'representative',active:!!a.data.active,pending:a.type==='sales_rep_application',assigned:!!a.data.ownerId})):[];
 const buyersById=new Map(agents.map(a=>[a.id,a]));
 const partnerRequests=rows.filter(x=>x.type==='sales_request').map(x=>{
  const view=requestView(x,salesRep(u),new Date().toISOString());
  return view&&canConfirmAgreement(u,mid,buyersById.get(x.data.agentId),x.data)?{...view,canConfirmAgreement:true}:view;
 }).filter(Boolean);
 const quotaPolicies=salesManager(u)&&!salesRep(u)?all.filter(x=>x.type==='sales_quota').map(x=>({...x,data:{...x.data,usage:agents.filter(isPartnerBuyer).map(a=>({agentId:a.id,...quotaFor(all,a,x.data.productId,new Date().toISOString())}))}})):[];
 const cutovers=rows.filter(x=>x.type==='sales_cutover'&&(salesRep(u)?['buyer','finance','approved'].includes(x.data.state):salesFinance(u)||salesStaff(u))).map(x=>salesRep(u)?{...x,data:{...x.data,history:undefined,scheduleHistory:undefined,reason:undefined}}:x);
 const officeConfigured=!!(homeExpert&&!trainingContext.getStore()&&await storage().prepare("SELECT id FROM flow_entities WHERE type='material_warehouse' AND (json_extract(data,'$.officeSourceId')<>'' OR json_extract(data,'$.directOffice')=1 OR json_extract(data,'$.postalSales')=1) AND COALESCE(json_extract(data,'$.deletedAt'),'')=''").first());
 const cutoverFree=!salesRep(u)&&salesStaff(u)?await cutoverAvailability(storage(),cutovers):{};
 return json({progressAsOf:new Date().toISOString(),officeConfigured,cutoverFree,cutovers,partnerRequests,quotaPolicies,quotaPeriod:monthKey(new Date().toISOString()),registrationDirectory,applications,canLinkServiceDomains:links.canLinkServiceDomains,serviceAgentChoices:links.serviceAgentChoices,receivingAccounts,destinationPending,custody:publicSalesCustody(all,ids,bankTitles),custodyRecalls:agents.filter(a=>a.data.custodyRecall).map(a=>({agentId:a.id,...a.data.custodyRecall,revision:a.revision})),templates:all.filter(r=>r.type==='sales_template').map(t=>salesRep(u)?{...t,data:publicTerms(t.data)}:t),allocationPlans:accounts.flatMap(a=>a.credits.map(c=>({agentId:a.agentId,creditId:c.id,...allocationPlan(all,a.agentId,c.id,today)}))),today,me:u.userId,meName:u.name,roles:{hospitalSales:!salesManager(u)&&((u.actingRole||u.profileReview)?.id==='hospital-sales'||(!u.actingRole&&!u.profileReview&&u.permissions.roleAssignment?.roles.includes('hospital_sales'))),homeSales:homeExpert,createConsumer:homeExpert&&!own&&!u.profileReview?.buyerId,buildIntake:buildIntakeRoles(u).sales,leads:!trainingContext.getStore()&&!u.permissions.serviceAgentId&&!u.permissions.hospitalCenterId&&salesStaff(u),agent:salesRep(u),manager:salesManager(u),staff:salesStaff(u),viewer:salesViewer(u),reportRead:salesReportRead(u),finance:salesFinance(u),warehouse:salesWarehouse(u)},agents:links.agents.map((a,i)=>({...representativePublic(a,salesManager(u)),canOperate:(salesStaff(u)||salesFinance(u)||salesRep(u))&&canOperate[i]})),products,members,goals:rows.filter(r=>r.type==='sales_goal'&&r.data.state==='active').map(g=>({...g,progress:goalProgress(g,rows,today)})),prices:rows.filter(r=>r.type==='sales_price'),targets:rows.filter(r=>r.type==='sales_target').map(t=>({...t,progress:salesTargetProgress(t,rows,today)})),orders:rows.filter(r=>r.type==='sales_order').map(o=>salesRep(u)?{...o,data:{...o.data,salesTerms:publicTerms(o.data.salesTerms)}}:o),accounts,openings:rows.filter(r=>r.type==='sales_opening'),files:rows.filter(r=>r.type==='sales_file').map(publicSalesFile),deliveries,pipeline,tasks,reports:{products:reportProducts,netSales:String(total(invoices.filter(i=>!i.data.openingId),i=>i.data.amount)-total(returns,r=>r.data.amount)),collections:String(total(rows.filter(r=>r.type==='sales_payment'&&!r.data.openingId).flatMap(r=>r.data.financialEvents||[]),e=>e.delta)),discounts:String(total(invoices.filter(i=>!i.data.openingId),i=>i.data.discount)),returns:String(total(returns,r=>r.data.amount))},help:salesHelp});
 }catch(e){return accessResponse(e)||json({error:'دریافت فروش انجام نشد.'},503)}}
async function post(request:Request,retry=true):Promise<Response>{try{
 checkOrigin(request);const u=await liveSalesUser(await requireAccess()),b=JSON.parse(new TextDecoder().decode(await boundedBody(request,128000))),db=storage(),id=req(b.id,80),mode=req(b.mode),now=new Date().toISOString(),today=dayAt();
 if(mode==='check_buyer_identity'){
  if(trainingContext.getStore()?.salesBankTest||u.profileReview?.buyerId||!await enrollmentExpert(db,u))fail('بررسی هویت خریدار مجاز نیست.',403);
  const ownId=b.agentId?req(b.agentId,100):'';
  if(ownId)await enrollmentRecord(db,u,ownId);
  return json({conflict:await salesIdentityConflict(db,ownId,b)});
 }
 if(!/^[0-9a-f-]{36}$/i.test(id)||b.confirmed!==true||!(Object.hasOwn(salesActions,mode)||Object.hasOwn(enrollmentActions,mode)))fail('شناسه عملیات و تأیید صریح لازم است.');
 if(trainingContext.getStore()?.salesBankTest&&(mode!=='payment'||b.method!=='bank'||b.fileId||b.cashOrderId||b.checkInvoiceId))fail('در این آزمون فقط اعلام واریز بانکی مجاز است.',403);
 const enrollment=Object.hasOwn(enrollmentActions,mode);
 const allowed=mode==='destination_request'?salesRep(u)&&!u.profileReview&&!trainingContext.getStore():mode==='partner_quota'?salesManager(u)&&!salesRep(u):mode==='consumer_create'?!salesRep(u)&&!u.profileReview?.buyerId&&await enrollmentExpert(db,u):enrollment?(['rep_enrollment_submit','rep_enrollment_save','rep_application_create'].includes(mode)?await enrollmentExpert(db,u):salesManager(u)):mode==='custody_return'?salesManager(u)||salesFinance(u):mode.startsWith('custody_')?salesManager(u):mode==='check_disposition_request'?salesRep(u):['check_disposition_review','order_finance_review'].includes(mode)?salesFinance(u):['agent','price','target'].includes(mode)?salesManager(u):['terms','invoice','payment_review','check_status','allocate','payment_reverse','return_review','opening_review'].includes(mode)?salesFinance(u):mode==='branch_release'?salesManager(u)||salesFinance(u):mode==='return_receive'?salesWarehouse(u):['order_review','order_progress','opening'].includes(mode)?salesStaff(u)||mode==='opening'&&salesFinance(u):salesRep(u)||salesStaff(u)||salesFinance(u);
 if(!allowed||mode==='return_request'&&!salesRep(u)&&!salesStaff(u))fail('مجوز این مرحله فروش را ندارید.',403);
 const agent=['rep_application_create','consumer_create','partner_quota'].includes(mode)?null:enrollment?await enrollmentRecord(db,u,req(b.agentId)):mode==='price'&&!b.agentId?null:mode==='agent'&&!b.agentId?null:await salesScope(u,req(b.agentId));
 if(agent?.data.kind==='referrer'&&['payment','opening','invoice','order'].includes(mode))fail('عامل معرف حساب پورسانت دارد؛ ثبت خرید یا دریافت وجه خرید مجاز نیست.');
 const signature=enrollment||mode==='consumer_create'||mode==='agent'&&!b.agentId?'sha256:'+await digest(JSON.stringify(b)):JSON.stringify(b),prior:any=await db.prepare('SELECT actor,payload FROM inventory_operations WHERE id=?').bind(id).first();if(prior){if(prior.actor!==u.userId||prior.payload!==signature)fail('شناسه برای درخواست دیگری استفاده شده است.',409);
  // A transfer-only request returns the existing order, including on retry.
  const link=mode==='order'?await db.prepare("SELECT json_extract(data,'$.commitmentTarget') AS target FROM flow_entities WHERE type='sale' AND id=?").bind(id+':transfer:0').first<{target:string}>():null;
  return json({saved:true,repeated:true,id:link?.target||prior.target||(enrollment?b.agentId||id:mode==='custody_return'?b.custodyId:['custody_recall','custody_cancel_recall'].includes(mode)?b.agentId:id),automaticAccount:mode==='agent'&&!b.agentId?await initialRepresentativeAccount(db,id,'sales'):null});}
 const checks=await salesLock(db,id),stmts:D1PreparedStatement[]=[],rows=await salesRows(),membersSnapshot=await leadMembers();checks.push(leadMemberGuard(db,id,membersSnapshot));if(!u.isAdmin&&!u.profileReview&&!trainingContext.getStore()){const m=membersSnapshot.find(m=>m.status==='active'&&(m.subject===u.userId||'local:'+m.id===u.userId));if(!m||JSON.stringify(storedAccessPermissions(m.permissions))!==JSON.stringify(u.permissions))fail('دسترسی تغییر کرده است.',403);}
 const guard=(q:string,...v:any[])=>checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+q+' THEN guard ELSE 0 END WHERE id=?').bind(...v,id));
 if(agent)guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)",agent.id,agent.revision);
 const get=async(eid:string,type:string)=>{const e=await salesEntity(eid,type);if(agent&&e.data.agentId!==agent.id)fail('رکورد متعلق به این نماینده نیست.',404);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',e.id,e.revision);return e;};
 const revision=(e:any)=>{if(e.revision!==b.revision)fail('نسخه پرونده تغییر کرده است؛ تازه‌سازی کنید.',409);};
 const submission=mode==='payment'?salesPaymentSubmission(u,agent!.id,b.requestSource,now):salesProxyModes.includes(mode)?salesSubmission(u,agent!.id,b.requestSource,now,mode!=='order'):null;
 const effects=new Map<string,any>();
 const put=(eid:string,type:string,data:any,old?:any)=>{const updated={...data,...(submission?{submission:old?.data.submission||submission,lastSubmission:submission}:{}),history:[...(old?.data.history||[]),{mode,actor:u.userId,actorName:u.name,at:now,notes:txt(b.notes||'',4000),...(submission?{submission}:{})}]};stmts.push(old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(updated),now,eid,old.revision):db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(eid,type,JSON.stringify(updated),now,now));const at=rows.findIndex(r=>r.id===eid),virtual={id:eid,type,data:updated,revision:(old?.revision||0)+1,created:old?.created||now,updated:now};effects.set(eid,{...virtual,old:effects.has(eid)?effects.get(eid).old:old});if(at<0)rows.push(virtual);else rows[at]=virtual;return updated;};
 const state=(e:any,states:string[])=>{if(!states.includes(e.data.state))fail('وضعیت این پرونده برای اقدام انتخابی معتبر نیست.',409);};
 const notes=()=>req(b.notes,4000);const own=()=>{if(!agent)fail('نماینده لازم است.');return agent!;};const account=()=>salesAccounts(rows,own().id,today);
 async function member(mid:string,role:'sales'|'finance'|'manager'){if(!mid)return '';const r:any=await db.prepare("SELECT permissions FROM app_members WHERE id=? AND status='active'").bind(mid).first();const actor={isAdmin:false,permissions:r?storedAccessPermissions(r.permissions):{}} as any;if(!r||!(role==='sales'?salesStaff(actor):role==='manager'?salesManager(actor):salesFinance(actor)))fail('مسئول فعال با دسترسی این مرحله انتخاب کنید.');guard("EXISTS(SELECT 1 FROM app_members WHERE id=? AND status='active' AND permissions=?)",mid,r.permissions);return mid;}
 const installments=(items:any[],amount:string)=>{const result=arr(items,36).map((i,index)=>({id:String(index+1),due:sday(i.due),amount:money(i.amount,true)}));if(total(result,i=>i.amount)!==rial(amount))fail('جمع اقساط باید دقیقاً برابر مبلغ فاکتور باشد.');return result;};
 function canHold(order:any, orderId?:string){
  const credit=salesSecuredCredit(rows,own().id,today,orderId);
  return rial(order.amount)<=rial(credit.netAvailable);
 }
 // Both halves of a mixed basket are staged in one transaction. Reads cannot
 // see the staged reservations until commit, so exclude their serials here.
 const stagedDevices=new Set<string>();
 let transferSequence=0;
 async function reserveOrder(orderId:string,order:any,commitment=false){
  const reservations:{line:any;devices:any[];qualityChecks:D1PreparedStatement[]}[]=[];
  for(const line of order.lines){
   const held=commitment?heldUnits(rows,line.productId,now):0;
   const available=await availableDevices(db,line.productId,line.quantity+held,id,stagedDevices);
   if(available.length<line.quantity+held)return false;
   const devices=available.slice(0,line.quantity);
   if(devices.length!==line.quantity)return false;
   const qualityChecks:D1PreparedStatement[]=[];
   try{
    for(const row of devices)qualityChecks.push(await qmsDispatchGuard(String(row.id),id));
   }catch(error){
    if(error instanceof Error&&'status' in error&&error.status===409)return false;
    throw error;
   }
   reservations.push({line,devices,qualityChecks});
  }
  for(const [index,{line,devices,qualityChecks}] of reservations.entries()){
   checks.push(...qualityChecks);
   const saleId=commitment?id+':transfer:'+transferSequence++:orderId+':secured:'+index;
   for(const row of devices){
    const did=String(row.id),buildData=JSON.parse(String(row.data));
    stagedDevices.add(did);
    await assertWarehouseNotCounting(db,buildData.warehouseId||'');
    guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?) AND EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse='finished' AND quantity=1000)",did,row.revision,did);

   }
   const quantityHolds=quantityByWarehouse(devices.map(row=>JSON.parse(row.data)));
   put(saleId,'sale',{salesOrderId:orderId,salesAgentId:own().id,partyId:own().id,productId:line.productId,invoiceId:'',deliveryMode:'sale',recipient:order.recipient,deviceIds:[],quantityHolds,count:line.quantity,state:'reserved',by:u.name,actor:u.userId,...(commitment?{commitmentRequestId:id,commitmentTarget:target,customerReference:txt(b.customerReference||'',200),notes:txt(b.notes||'',4000)}:{notes:'رزرو سفارش پیش از صدور فاکتور'}),handedOverDeviceIds:[]});
   for(const h of quantityHolds)stmts.push(capacityGuard(db,id,line.productId,h.id));
  }
  return true;
 }
 let automaticAccount:any=null,bankPaymentState:string|undefined;let target=id;
 async function outsideTerms(quote:any,items:Demand[],options:any){
  const standard=await salesQuote(own(),items,rows,{referrerId:options.referrerId});
  const t=quote.salesTerms;
  return !!(t&&(t.cashBps<t.minCashBps||quote.termDays>salesPaymentMaxDays(t,today)))||quote.lines.some((l:any,i:number)=>l.discountBps!==standard.lines[i].discountBps);
 }
 const partner=isPartnerBuyer(agent);
 function requireCurrentAccount(){
  if(!own().data.active)fail('حساب خریدار غیرفعال است.',409);
  if(rial(account().overdue)>BigInt(0))fail('به علت بدهی معوق، ثبت سفارش تا تأیید تسویه مسدود است.',409);
 }
 function checkFunds(amount:string,exclude=''){
  requireCurrentAccount();
  const gap=rial(amount)-rial(buyerCredit(rows,own(),today,exclude).net);
  if(gap>BigInt(0))fail('کسری اعتبار '+gap.toLocaleString('fa-IR')+' ریال است. پرداخت یا ضمانت تکمیلی لازم است.',409);
 }
 function salesOptions(body:any){
  return {salesTerms:body.salesTerms?{cashBps:body.salesTerms.cashBps,...(body.salesTerms.days!==undefined?{days:body.salesTerms.days}:{months:body.salesTerms.months})}:undefined,discountBps:body.discountBps??undefined,referrerId:body.referrerId||undefined};
 }
 async function allocatePart(key:string,data:any,items:Demand[],quote:any){
  checkFunds(quote.amount);
  const ready=await readyItems(db,rows,items,now,id,key,stagedDevices);
  if(remainder(items,ready).length||!await reserveOrder(id,quote))fail('موجودی قابل تحویل تغییر کرد. سفارش را دوباره بررسی کنید.',409);
  put(id,'sales_order',{...quote,code:data.code,requestId:key,partNumber:data.parts.length+1,allocatedAt:now,partnerAllocation:true,securedPolicy:own().data.kind==='representative',securedHold:quote.amount,state:'sales_approved',createdBy:data.createdBy,submission:data.submission,customerReference:data.customerReference,notes:data.notes,leadId:data.leadId,promisedDay:'',milestone:'waiting_stock'});
  const rest=remainder(data.items,items);
  return {...data,parts:[...data.parts,id],items:rest,state:rest.length?'waiting':'allocated',offer:[],until:null,options:{referrerId:data.options.referrerId},proposal:null};
 }
 async function routeDemand(key:string,d:any,quote:any){
  requireCurrentAccount();
  const limited=d.items.some((l:Demand)=>quotaFor(rows,own(),l.productId,now));
  const queued=rows.some(x=>x.type==='sales_request'&&x.id!==key&&x.data.state==='waiting'&&x.data.items.some((l:Demand)=>d.items.some((i:Demand)=>i.productId===l.productId)));
  const offer=limited||queued?[]:await readyItems(db,rows,d.items,now,id,key,stagedDevices);
  if(!offer.length)return {...d,offer:[],state:'waiting',proposal:null,options:{referrerId:d.options.referrerId}};
  if(remainder(d.items,offer).length)return {...d,state:'choice',offer,until:new Date(Date.parse(now)+86400000).toISOString()};
  return allocatePart(key,d,d.items,quote);
 }
 if(mode==='cutover'){
  const role=salesRep(u)?'buyer':salesFinance(u)&&(!salesStaff(u)||['approve','return'].includes(b.decision))?'finance':'staff';
  target=await cutoverOperation({db,rows,buyer:own(),actor:u.userId,role,body:b,today,now,put,
   guardOrder:(oid,version)=>guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='sales_order' AND revision=?)",oid,version)});
 }else if(mode==='destination_request'){
  const buyer=own();
  if(!buyer.data.active||!usesAssignedSalesAccounts(buyer.data.kind)||buyer.id!==u.permissions.salesAgentId)fail('فقط خریدار فعال می‌تواند برای خودش درخواست ثبت کند.',403);
  if(Object.keys(b).some(k=>!['mode','id','agentId','confirmed'].includes(k)))fail('اطلاعات اضافی در درخواست حساب مجاز نیست.');
  if((await dbReceivingAccounts()).some(a=>buyer.data.receivingAccountIds?.includes(a.id)))fail('حساب مقصد موجود است. فهرست را تازه کنید.',409);
  if(rows.some(r=>r.type==='sales_destination_request'&&r.data.agentId===buyer.id&&r.data.state==='pending'))fail('درخواست قبلی در حال بررسی است. فهرست را تازه کنید.',409);
  put(id,'sales_destination_request',{agentId:buyer.id,state:'pending',requestedAt:now});
 }else if(mode==='partner_quota'){
  if(!salesManager(u)||salesRep(u))fail('فقط مدیر فروش می‌تواند سهمیه را تعیین کند.',403);
  const productId=req(b.productId),key='quota:'+productId;
  if(!await db.prepare("SELECT id FROM records WHERE kind='product' AND id=?").bind(productId).first())fail('محصول پیدا نشد.');
  const old=rows.find(x=>x.type==='sales_quota'&&x.id===key);
  if((old?.revision||0)!==b.revision)fail('سهمیه تغییر کرده است. تازه‌سازی کنید.',409);
  const buyers=[...(old?.data.buyers||[])];
  if(b.buyerId){
   const buyer=await salesScope(u,req(b.buyerId));
   if(!isPartnerBuyer(buyer))fail('خریدار معتبر نیست.');
   const extra=integer(b.extra??0,0,10000),entry={agentId:buyer.id,limit:b.limit==null?null:integer(b.limit,0,10000),extra,month:monthKey(now),reason:extra?req(b.notes,500):''};
   const idx=buyers.findIndex(x=>x.agentId===buyer.id);
   if(idx<0)buyers.push(entry);else buyers[idx]=entry;
  }
  if(typeof b.enabled!=='boolean')fail('وضعیت سهمیه الزامی است.');
  target=key;put(key,'sales_quota',{productId,enabled:b.enabled,representative:integer(b.representative,0,10000),reseller:integer(b.reseller,0,10000),buyers},old);
 }else if(mode==='partner_decide'){
  if(!partner)fail('نوع خریدار معتبر نیست.',403);
  const x=await get(req(b.requestId),'sales_request');revision(x);target=x.id;
  const d=x.data,action=req(b.decision);
  if(action==='cancel'){
   if(!salesRep(u)&&!salesStaff(u))fail('مجوز لغو ندارید.',403);
   state(x,['waiting','choice','ready','proposal','returned','manager']);
   put(x.id,x.type,{...d,state:'cancelled',offer:[]},x);
  }else if(action==='approve'||action==='return'){
   if(!salesManager(u)||salesRep(u)||d.createdBy===u.userId)fail('بررسی مستقل مدیر فروش الزامی است.',403);
   state(x,['manager']);
   if(action==='approve')requireCurrentAccount();
   put(x.id,x.type,{...d,state:action==='approve'?'proposal':'returned',decisionBy:u.userId,reason:action==='return'?notes():''},x);
  }else if(action==='revise'){
   if(!salesStaff(u)||salesRep(u))fail('مجوز اصلاح ندارید.',403);
   state(x,['returned']);requireCurrentAccount();
   const options=salesOptions({...b,referrerId:d.options.referrerId}),proposal=await salesQuote(own(),d.items,rows,options,true);
   const outside=await outsideTerms(proposal,d.items,options);
   put(x.id,x.type,{...d,options,proposal,createdBy:u.userId,state:outside?'manager':'proposal'},x);
  }else{
   const agreement=action==='confirm_agreement';
   if(agreement){
    if(!canConfirmAgreement(u,await memberId(u),own(),d))fail('فقط کارشناس مسئول می‌تواند توافق سفارش تلفنی یا پیامی در انتظار تأیید را ثبت کند.',403);
   }else if(!salesRep(u)||u.permissions.salesAgentId!==own().id)fail('تأیید خریدار لازم است.',403);
   requireCurrentAccount();state(x,['choice','ready','proposal']);
   if(d.state!=='proposal'&&!liveOffer(d,now))fail('مهلت تأیید سفارش پایان یافته است.',409);
   if(action==='together'){
    state(x,['choice']);put(x.id,x.type,{...d,together:true,state:'waiting',offer:[],until:null,options:{referrerId:d.options.referrerId}},x);
   }else{
    const items=d.state==='proposal'?d.items:d.offer;
    const quote=await salesQuote(own(),items,rows,d.options,true);
    if(d.state==='proposal'&&d.proposal.quoteHash!==quote.quoteHash&&JSON.stringify([quote.lines,quote.salesTerms])!==JSON.stringify([d.proposal.lines,d.proposal.salesTerms]))fail('قیمت یا الگوی فروش تغییر کرده است. پیشنهاد جدید لازم است.',409);
    if(action==='preview')return json({...quote,salesTerms:publicTerms(quote.salesTerms)});
    // The stored hash includes the proposal date. Bind the click to that
    // proposal, while validating the current lines and terms above.
    if(agreement){
     if(b.quoteHash!==d.proposal.quoteHash||quote.amount!==d.proposal.amount||quote.termDays!==d.proposal.termDays)
      fail('مبلغ یا شرایط سفارش تغییر کرده است. دوباره بررسی کنید.',409);
    }else if(action!=='accept'||quote.quoteHash!==b.quoteHash)fail('قیمت یا شرایط تغییر کرد. دوباره بررسی کنید.',409);
    const demand=agreement?{...d,customerAgreement:{actor:u.userId,actorName:u.name,at:now,channel:d.submission.channel,
     proposalHash:d.proposal.quoteHash,revision:x.revision,amount:quote.amount,terms:quote.salesTerms,termDays:quote.termDays,lines:quote.lines}}:d;
    const updated=d.state==='proposal'?await routeDemand(x.id,demand,quote):await allocatePart(x.id,d,items,quote);
    put(x.id,x.type,updated,x);
   }
  }
 }else if(mode==='consumer_create'){
  const ownerId=await memberId(u);
  if(!ownerId&&!homeSalesAdminReview(u))fail('ثبت مصرف‌کننده به حساب فعال کارشناس نیاز دارد.',403);
  const normalizeMobile=(value:string)=>asciiDigits(value).replace(/[\s()-]/g,'').replace(/^(\+98|0098)/,'0');
  const mobile=normalizeMobile(req(b.mobile,30));
  if(!/^09\d{9}$/.test(mobile))fail('شماره همراه مشتری باید ۱۱ رقم و با ۰۹ باشد.');
  if(rows.some(row=>row.type==='sales_agent'&&row.data.kind==='end_customer'&&[row.data.mobile,row.data.phone].some(value=>typeof value==='string'&&normalizeMobile(value)===mobile)))
   fail('با این شماره مصرف‌کننده ثبت شده است. خریداران تخصیص‌یافته را بررسی کنید یا از مدیر فروش بخواهید پرونده را تخصیص دهد.',409);
  const name=req(b.name,200),location=normalizeIranLocation(b.province,b.city);
  if(!location.province||!location.city)fail('استان و شهر یا شهرستان مصرف‌کننده را انتخاب کنید.');
  put(id,'sales_agent',{name,contact:name,mobile,phone:mobile,address:req(b.address,2000),...location,
   kind:'end_customer',origin:'direct_consumer',active:true,ownerId,registeredBy:u.userId,creditLimit:'0',termDays:0});
 }else if(mode==='rep_application_create'){
  const member=await memberId(u);if((!member&&!homeSalesAdminReview(u))||u.profileReview?.buyerId)fail('پرونده جدید باید به نام کارشناس مسئول ثبت شود.',403);
  const application={id,type:'sales_rep_application',revision:1,data:{name:req(b.name,200),registeredBy:member||u.userId,ownerId:b.deferAssignment===true?'':member,kind:'representative',active:false,creditLimit:'0',termDays:0,profileEnrollment:{state:'draft'}}};
  const change=await prepareSalesEnrollment(db,u,application,{...b,mode:b.submitForReview===true?'rep_enrollment_submit':'rep_enrollment_save'},now,membersSnapshot,guard);
  put(id,application.type,{...change.next,kind:b.kind??application.data.kind});stmts.push(...change.statements);
 }else if(enrollment){
  const a=own();revision(a);const change=await prepareSalesEnrollment(db,u,a,b,now,membersSnapshot,guard);
  if(mode==='rep_enrollment_approve'&&!usesAssignedSalesAccounts(change.next.kind)&&usesAssignedSalesAccounts(a.data.kind)&&(heldSalesCustody(rows,a.id).length||a.data.linkedServiceAgents?.length))fail('پیش از تغییر نوع خریدار، امانت‌ها و اتصال پرونده خدمات را بررسی کنید.',409);
  if(change.linked){
   guard('(SELECT COUNT(*) FROM app_members WHERE '+salesAccountScope+')=1 AND EXISTS(SELECT 1 FROM app_members WHERE id=? AND revision=? AND '+salesAccountScope+')',a.id,a.id,change.linked.id,change.linked.revision,a.id,a.id);
   guard("NOT EXISTS(SELECT 1 FROM app_identity WHERE id IN ('owner','local_admin') AND subject IN (?,?))",change.linked.id,change.linked.subject||change.linked.id);
  }else guard('NOT EXISTS(SELECT 1 FROM app_members WHERE '+salesAccountScope+')',a.id,a.id);
  stmts.push(...change.statements);put(a.id,a.type,change.next,a);target=a.id;
  if(a.type==='sales_rep_application'&&mode==='rep_enrollment_approve')stmts.push(db.prepare("UPDATE flow_entities SET type='sales_agent' WHERE id=? AND type='sales_rep_application'").bind(a.id));
 }else if(mode==='agent'){
  if(agent)revision(agent);const active=b.active;if(typeof active!=='boolean')fail('وضعیت نماینده لازم است.');const name=req(b.name),phone=txt(b.phone||'',50),address=req(b.address,2000),location=normalizeIranLocation(b.province,b.city,agent?.data),province=location.province,city=location.city,contact=txt(b.contact||'',200)||name;
  const kind=txt(b.kind||agent?.data.kind||'representative',40);if(!['representative','reseller','branch','end_customer','referrer'].includes(kind))fail('نوع خریدار معتبر نیست.');
  const legacyParty=agent&&!agent.data.partyType&&b.partyType?representativeParty(b):undefined;
  if(agent&&legacyParty)stmts.push(await identifyExistingRepresentative(db,'sales',agent.id,legacyParty,agent.data.nationalId,now));
  target=agent?.id||id;if(agent&&(!active||!usesAssignedSalesAccounts(kind))&&heldSalesCustody(rows,target).length)fail('ابتدا برگشت همهٔ کالاهای امانی و پوزها را ثبت کنید.',409);if(!agent){const account=await automaticRepresentativeAccount(db,{agentId:target,name:contact,nationalId:b.nationalId,mobile:b.mobile,kind:'sales',active,party:representativeParty(b)},u.userId,now);stmts.push(...account.statements);automaticAccount=account.summary;b.nationalId=account.identity.nationalId;b.mobile=account.identity.mobile;}const profile={...agent?.data,...legacyParty,...(!agent?{...representativeParty(b),nationalId:b.nationalId,mobile:b.mobile}:{}),name,phone,address,province,city,contact,contractRef:txt(b.contractRef||'',500),active,ownerId:await member(txt(b.ownerId||'',200),'sales'),financeId:await member(txt(b.financeId||'',200),'finance'),managerId:await member(txt(b.managerId??agent?.data.managerId??'',200),'manager'),kind,creditLimit:agent?.data.creditLimit||'0',termDays:agent?.data.termDays||0};const linked=await salesRepresentationLinks({db,user:u,operationId:id,now,guard,put},b,agent,profile);put(target,'sales_agent',linked,agent);
 }else if(mode.startsWith('custody_')){
  const buyer=own();
  if(!usesAssignedSalesAccounts(buyer.data.kind))fail('پرونده نماینده یا عامل فروش لازم است.');
  const recall=buyer.data.custodyRecall,held=heldSalesCustody(rows,buyer.id);
  if(mode==='custody_recall'||mode==='custody_cancel_recall'){
   revision(buyer);target=buyer.id;
   if(mode==='custody_cancel_recall'&&recall?.state!=='open'||mode==='custody_recall'&&(!buyer.data.active||!held.length||recall?.state==='open'))fail('وضعیت پرونده برای این اقدام معتبر نیست.',409);
   put(target,buyer.type,{...buyer.data,custodyRecall:mode==='custody_recall'?{state:'open',requestedDay:today}:{...recall,state:'cancelled',closedDay:today}},buyer);
  }else{
   const item=held.find(row=>row.id===b.custodyId);
   if(!item)fail('امانت باز در پروندهٔ این نماینده پیدا نشد.',404);
   if(item.data.loanId)fail('دریافت این امانت فقط از مسیر انبار مجاز است.',403);
   const pos=item.type==='sales_bank_terminal';
   if(pos?!salesFinance(u):!salesManager(u))fail('دریافت پوز را مالی فروش و دریافت سایر امانت‌ها را مدیر فروش ثبت می‌کند.',403);
   revision(item);
   const returnedDay=sday(b.day),handedDay=item.data.handedDay||item.data.validFrom;
   if(returnedDay>today||handedDay&&returnedDay<handedDay||item.data.returns?.some((entry:any)=>entry.day>returnedDay)||!Object.hasOwn(custodyConditions,b.condition))fail('تاریخ دریافت و وضعیت سلامت معتبر لازم است.');
   const total=pos?1:item.data.quantity,alreadyReturned=item.data.returnedQuantity||0;
   const quantity=integer(b.quantity??(total-alreadyReturned),1,total-alreadyReturned);
   const reference=req(b.reference,300),complete=alreadyReturned+quantity===total;
   const updated={...item.data,returnedDay:complete?returnedDay:'',returnedQuantity:alreadyReturned+quantity,returnCondition:b.condition,returnReference:reference,returns:[...(item.data.returns||[]),{day:returnedDay,quantity,condition:b.condition,reference}]};
   if(pos){
    const lastSettlement=rows.filter(row=>row.type==='sales_bank_row'&&row.data.terminalId===item.id).map(row=>row.data.day).sort().at(-1);
    if(lastSettlement&&lastSettlement>returnedDay)fail('وصول ثبت‌شده‌ای بعد از این تاریخ وجود دارد. تاریخ پایان ارتباط را با مالی بررسی کنید.',409);
    updated.validTo=item.data.validTo&&item.data.validTo<returnedDay?item.data.validTo:returnedDay;
   }
   target=item.id;put(target,item.type,updated,item);
   if(complete&&recall?.state==='open'&&held.length===1)put(buyer.id,buyer.type,{...buyer.data,custodyRecall:{...recall,state:'completed',closedDay:today}},buyer);
  }
 }else if(mode==='terms'){
  revision(own());notes();put(agent!.id,'sales_agent',{...agent!.data,creditLimit:money(b.creditLimit),termDays:integer(b.termDays,0,365)},agent);target=agent!.id;
 }else if(mode==='price'){
  if(rows.some(r=>r.type==='sales_price'&&r.data.productId===b.productId&&r.data.pricingApprovalId))fail('برای این محصول قیمت مصوب بهای تمام‌شده داریم؛ تغییر قیمت از پیشنهاد قیمت و سود با تأیید مدیرعامل انجام می‌شود.',403);
  const productId=req(b.productId),product:any=await db.prepare("SELECT payload FROM records WHERE id=? AND kind='product'").bind(productId).first();if(!product)fail('محصول یافت نشد.',404);guard("EXISTS(SELECT 1 FROM records WHERE id=? AND kind='product' AND payload=?)",productId,product.payload);const old=b.priceId?await salesEntity(req(b.priceId),'sales_price'):null;if(old?.data.pricingApprovalId)fail('قیمت مصوب بهای تمام‌شده فقط با مصوبه جدید مدیرعامل تغییر می‌کند.',403);if(old){revision(old);if(old.data.agentId!==(agent?.id||'')||old.data.productId!==productId)fail('نماینده و محصول قیمت قابل تغییر نیست.');}if(typeof b.active!=='boolean')fail('وضعیت قیمت لازم است.');
  if(rows.some(r=>r.type==='sales_price'&&r.id!==old?.id&&r.data.agentId===(agent?.id||'')&&r.data.productId===productId))fail('این قیمت وجود دارد؛ همان ردیف را ویرایش کنید.',409);target=old?.id||id;put(target,'sales_price',{agentId:agent?.id||'',productId,unitPrice:money(b.unitPrice,true),active:b.active,reference:req(b.reference,300)},old);
 }else if(mode==='target'){
  const start=sday(b.start),end=sday(b.end);if(start>end||end<today)fail('بازه تارگت معتبر نیست.');if(!['net','units'].includes(b.basis))fail('مبنای تارگت معتبر نیست.');const productIds=b.productIds;if(!Array.isArray(productIds)||productIds.length>100||new Set(productIds).size!==productIds.length)fail('فهرست محصولات معتبر نیست.');for(const pid of productIds){if(!await db.prepare("SELECT id FROM records WHERE id=? AND kind='product'").bind(req(pid)).first())fail('محصول تارگت یافت نشد.');guard("EXISTS(SELECT 1 FROM records WHERE id=? AND kind='product')",pid);}
  const tiers=arr(b.tiers,12).map(t=>({threshold:money(t.threshold,true),discountBps:integer(t.discountBps,0,9000)}));if(tiers.some((t,i)=>i>0&&(rial(t.threshold)<=rial(tiers[i-1].threshold)||t.discountBps<=tiers[i-1].discountBps)))fail('آستانه و درصد هر پلکان باید صعودی باشد.');
  const previous=b.previousId?await get(req(b.previousId),'sales_target'):null;if(previous){revision(previous);state(previous,['active']);put(previous.id,'sales_target',{...previous.data,state:'retired',replacementId:id},previous);}if(rows.some(r=>r.type==='sales_target'&&r.id!==previous?.id&&r.data.agentId===own().id&&r.data.state==='active'&&r.data.start<=end&&r.data.end>=start))fail('بازه با تارگت فعال دیگر همپوشانی دارد.');
  put(id,'sales_target',{agentId:own().id,start,end,basis:b.basis,productIds,tiers,title:req(b.title),state:'active',previousId:previous?.id||'',version:(previous?.data.version||0)+1,policy:'net-invoiced-next-order-v1',notes:notes()});
 }else if(mode==='order'){
  if(own().data.kind==='end_customer'&&salesStaff(u)&&(own().data.origin==='direct_consumer'||await enrollmentExpert(db,u))&&!trainingContext.getStore()&&await db.prepare("SELECT id FROM flow_entities WHERE type='material_warehouse' AND (json_extract(data,'$.officeSourceId')<>'' OR json_extract(data,'$.directOffice')=1 OR json_extract(data,'$.postalSales')=1) AND COALESCE(json_extract(data,'$.deletedAt'),'')=''").first())fail('فروش مصرف‌کننده را از ابزار فروش مستقیم دفتر ثبت کنید.');
  if(b.referrerId)await salesScope(u,req(b.referrerId));const negotiate=partner&&salesStaff(u)&&!salesRep(u);
  if(partner&&!negotiate&&(b.salesTerms||b.discountBps!=null))fail('فقط شرایط مصوب قابل انتخاب است.',403);
  const {preview,current:quote,allocations}=await orderPreview(own(),b,rows,negotiate);
  if(b.priceOfferId!==undefined)stmts.push(await convertOffer(u,b,own(),now,guard));
  if(preview.quoteHash!==b.quoteHash)fail('پیش‌فاکتور تغییر کرده است. ماندهٔ تعهد و قیمت تازه را بررسی و تأیید کنید.',409);
  for(const productId of new Set([...preview.lines,...allocations].map(l=>l.productId))){
   const p:any=await db.prepare("SELECT payload FROM records WHERE id=? AND kind='product'").bind(productId).first();
   if(!p||JSON.parse(p.payload).status!=='فعال')fail('محصول فعال نیست.');
   guard("EXISTS(SELECT 1 FROM records WHERE id=? AND kind='product' AND payload=?)",productId,p.payload);
  }
  if(partner)requireCurrentAccount();
  if(allocations.length){
   if(!salesStaff(u)&&!salesRep(u))fail('رزرو تعهد با فروش یا خود خریدار است.',403);
   if(!quote)target=allocations[0].orderId;
   for(const line of allocations){
    const original=await get(line.orderId,'sales_order');
    if(original.revision!==rows.find(r=>r.id===line.orderId)?.revision)fail('پیش‌فاکتور تغییر کرده است. دوباره بررسی کنید.',409);
    // Each warehouse shipment supports at most 100 unique device serials.
    for(let left=line.quantity;left>0;left-=100){
     if(!await reserveOrder(line.orderId,{recipient:preview.recipient,lines:[{...line,quantity:Math.min(left,100)}]},true))
      fail('برای رزرو تعداد درخواستی از تعهد، موجودی آزاد و قابل ارسال کافی نیست. تعداد را کمتر کنید. هیچ بخشی ثبت نشد.',409);
    }
   }
  }
  if(b.leadId){const conversion=await leadConvert(u,req(b.leadId),b.leadRevision,target,own().id,b.items,id);stmts.push(...conversion.statements);}
  if(quote){
  const secured=own().data.kind==='representative'&&quote.deliveryMode!=='consignment';
  if(partner&&quote.lines.every(l=>l.productionMode!=='project')){
   const items=quote.lines.map(({productId,quantity})=>({productId,quantity})),options=salesOptions(b);
   const outside=await outsideTerms(quote,items,options);
   const t=quote.salesTerms;
   const changed=outside||!!(t&&(t.cashBps!==t.standardCashBps||quote.termDays!==salesPaymentDays({days:'standardDays' in t?t.standardDays:undefined,months:'standardMonths' in t?t.standardMonths:undefined},today)));
   const key='request:'+id,base={agentId:own().id,items,original:items,parts:[],code:'SO-'+id.slice(0,8).toUpperCase(),createdBy:u.userId,customerReference:txt(b.customerReference||'',200),notes:txt(b.notes||'',4000),leadId:b.leadId||'',options,submission};
   if(!changed&&!items.some(l=>quotaFor(rows,own(),l.productId,now)))checkFunds(quote.amount);
   const demand=changed?{...base,state:outside?'manager':'proposal',proposal:quote}:await routeDemand(key,base,quote);
   if(demand.state!=='allocated')put(key,'sales_request',demand);
  }else{
  const overdue=rial(account().overdue)>BigInt(0), within=secured&&canHold(quote), staffOrder=salesStaff(u)&&!salesRep(u);
  const auto=within&&!overdue&&staffOrder&&await reserveOrder(id,quote);
  let reviewedCustomPricing=false;for(const line of quote.lines.filter((l:any)=>l.productionMode==='project')){const config:any=await db.prepare("SELECT id,revision FROM flow_entities WHERE type='custom_product_config' AND json_extract(data,'$.productId')=? AND json_extract(data,'$.published')=1 ORDER BY CAST(json_extract(data,'$.version') AS INTEGER) DESC LIMIT 1").bind(line.productId).first();if(config){reviewedCustomPricing=true;guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',config.id,config.revision);}}put(id,'sales_order',{...quote,reviewedCustomPricing,...(secured?{securedPolicy:true,securedHold:auto?quote.amount:'0',salesBlock:overdue?'overdue':!within?'credit':auto?'':'review'}:{}),...(b.leadId?{leadId:b.leadId}:{}),code:'SO-'+id.slice(0,8).toUpperCase(),state:auto?'sales_approved':'submitted',createdBy:u.userId,customerReference:txt(b.customerReference||'',200),notes:txt(b.notes||'',4000),promisedDay:'',milestone:'waiting_stock'});
  }
  }
 }else if(['order_review','order_finance_review','order_progress','order_cancel','invoice','branch_release'].includes(mode)){
  const order=await get(req(b.orderId),'sales_order');revision(order);target=order.id;
  if(partner&&(mode==='invoice'||(['order_review','order_finance_review'].includes(mode)&&b.approved)))checkFunds(order.data.amount,order.id);
  if(order.data.securedPolicy&&['order_review','order_finance_review'].includes(mode)){
   if(typeof b.approved!=='boolean')fail('نتیجه بررسی لازم است.');
   const financial=mode==='order_finance_review';
   if(!financial&&!salesManager(u))fail('بررسی سفارش فقط با مدیر فروش است.',403);
   state(order,[financial?'credit_review':'submitted']);
   const reason=notes();
   if(!b.approved){
    put(order.id,'sales_order',{...order.data,state:financial?'submitted':'rejected',salesBlock:financial?'overdue':'',salesReview:reason},order);
   }else if(!financial&&rial(account().overdue)>BigInt(0)){
    put(order.id,'sales_order',{...order.data,state:'credit_review',salesReview:reason},order);
   }else{
    if(!canHold(order.data,order.id))fail('اعتبار کافی نیست؛ پرداخت یا ضمانت تکمیلی را ثبت کنید.',409);
    const reserved=await reserveOrder(order.id,order.data);
    if(!reserved&&order.data.dispatchPaymentDays===undefined)fail('موجودی آزاد برای رزرو کل سفارش کافی نیست.',409);
    put(order.id,'sales_order',{...order.data,state:'sales_approved',securedHold:order.data.amount,salesBlock:'',salesReview:reason,...(financial?{overdueApprovedBy:u.userId,overdueApprovedAt:now}:{})},order);
   }
  }else if(mode==='order_review'){if(order.data.salesTerms&&!salesManager(u))fail('تأیید پیش‌فاکتور فقط با مدیر فروش است.',403);if(order.data.salesTerms&&order.data.createdBy===u.userId)fail('پیشنهاد خود را مدیر دیگری تأیید کند.',403);state(order,['submitted']);if(typeof b.approved!=='boolean')fail('نتیجه بررسی لازم است.');put(order.id,'sales_order',{...order.data,state:b.approved?'sales_approved':'rejected',salesReview:notes()},order);
  }else if(mode==='order_cancel'){state(order,['submitted','sales_approved','credit_review']);if((order.data.securedPolicy||order.data.partnerAllocation)&&order.data.state==='sales_approved'){
   const openSales=(await db.prepare("SELECT id,revision,data FROM flow_entities WHERE type='sale' AND json_extract(data,'$.salesOrderId')=? AND json_extract(data,'$.state')='reserved'").bind(order.id).all()).results;
   for(const sale of openSales){
    const d=JSON.parse(String(sale.data));
    for(const did of d.deviceIds){
     const row=await salesEntity(did,'build');
     if(row.data.state!=='reserved'||row.data.saleId!==sale.id)fail('وضعیت رزرو تغییر کرده است.',409);
     guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)",did,row.revision);
     put(did,'build',{...row.data,state:'finished',saleId:null},row);
    }
    guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)",sale.id,sale.revision);
    put(String(sale.id),'sale',{...d,state:'cancelled',cancelledBy:u.name,cancelledAt:now},sale);
   }
  }put(order.id,'sales_order',{...order.data,state:'cancelled',cancelReason:notes()},order);
  }else if(mode==='order_progress'){state(order,['sales_approved','approved']);if(!Object.hasOwn(salesMilestones,b.milestone))fail('مرحله معتبر انتخاب کنید.');const promisedDay=sday(b.promisedDay);if(promisedDay<today)fail('موعد وعده جدید در گذشته نباشد.');put(order.id,'sales_order',{...order.data,promisedDay,milestone:b.milestone,progressNote:notes()},order);
  }else if(mode==='branch_release'){
   if(order.data.deliveryMode!=='consignment'||agent!.data.kind!=='branch')fail('فقط سفارش شعبه با مسیر امانی قابل آزادسازی است.');
   state(order,['sales_approved']);
   if(rial(salesSecuredCredit(rows,own().id,today).ceiling)<=BigInt(0))fail('برای ارسال امانی شعبه، ابتدا تضمین معتبر را ثبت و تأیید کنید.',409);
   put(order.id,'sales_order',{...order.data,state:'approved',invoiceId:'',consignmentApprovedBy:u.userId,consignmentApprovedAt:now,approvedBy:u.userId,approvedAt:now},order);
  }else{
   if(order.data.deliveryMode==='consignment'||agent!.data.kind==='branch')fail('سفارش شعبه امانی فاکتور فروش قطعی ندارد؛ از تأیید ارسال امانی استفاده کنید.');
   state(order,['sales_approved']);
   if(partner&&order.data.partnerAllocation&&order.data.deliveryMode!=='consignment'){
    const held=(await db.prepare("SELECT id,revision,data FROM flow_entities WHERE type='sale' AND json_extract(data,'$.salesOrderId')=? AND json_extract(data,'$.state')='reserved'").bind(order.id).all()).results;
    for(const l of order.data.lines){
     const count=held.reduce((n,r)=>{const d=JSON.parse(String(r.data));return n+(d.productId===l.productId?d.count:0)},0);
     if(count!==l.quantity)fail('رزرو سفارش کامل نیست.',409);
    }
    for(const r of held)guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)",r.id,r.revision);
    put(order.id,'sales_order',{...order.data,state:'approved',invoiceOnDispatch:true,invoicedQuantity:0,invoiceIds:[],invoiceId:'',securedHold:order.data.amount,approvedBy:u.userId,approvedAt:now},order);
   }else{
   if(order.data.lines.some((l:any)=>l.productionMode==='project')&&!order.data.productionTerms)fail('ابتدا برنامه پرداخت تولید سفارشی را تعیین کنید.');if(!own().data.active)fail('نمایندگی غیرفعال است.');const a=account(),exposure=rial(a.balance)+rial(order.data.amount),limit=rial(order.data.securedPolicy?salesSecuredCredit(rows,own().id,today,order.id).ceiling:agent!.data.creditLimit);const exception=order.data.securedPolicy?rial(a.overdue)>BigInt(0):exposure>limit||rial(a.overdue)>BigInt(0);if(order.data.securedPolicy&&(!canHold(order.data,order.id)||exception&&!order.data.overdueApprovedBy))fail('شرایط مالی یا سقف ضمانت تغییر کرده است؛ سفارش نیاز به بررسی دارد.',409);if(!order.data.securedPolicy&&exception&&(b.creditException!==true||!txt(b.exceptionReason||'',2000)))fail('سقف اعتبار یا بدهی معوق مانع تأیید است؛ تصمیم استثنای مستند مالی لازم است.');
   const priceIntakes=(await db.prepare("SELECT data FROM flow_entities WHERE type='build_intake' AND json_extract(data,'$.orderId')=?").bind(order.id).all()).results.map((r:any)=>JSON.parse(r.data));const activePriceIntakes=priceIntakes.filter((d:any)=>!['draft','returned'].includes(d.state));if(order.data.reviewedCustomPricing&&!activePriceIntakes.some((d:any)=>d.reviewedPricing&&currentCustomPrice(d,order))||activePriceIntakes.some((d:any)=>d.reviewedPricing&&!currentCustomPrice(d,order)))fail('قیمت مشخصات سفارشی پیش از فاکتور باید تأیید شود.');const reference=req(b.reference,300);if(rows.some(r=>r.type==='sales_invoice'&&r.data.reference===reference))fail('شماره فاکتور تکراری است.');const dispatchPaymentDays=order.data.dispatchPaymentDays;
   const plan=order.data.productionTerms?productionInstallments(order.data.amount,order.data.productionTerms.stages):order.data.salesTerms||dispatchPaymentDays!==undefined
    ?termsPlan(order.data.amount,order.data.salesTerms||{cashBps:0,days:dispatchPaymentDays},today)
    :installments(b.installments,order.data.amount);
   if((order.data.productionTerms||order.data.salesTerms||dispatchPaymentDays!==undefined)&&b.installments&&JSON.stringify(b.installments.map((p:any)=>({due:p.due,amount:p.amount})))!==JSON.stringify(plan.map(p=>({due:p.due,amount:p.amount}))))fail('اقساط باید عین شرایط مصوب مدیر باشد.');if(plan.some(i=>i.due&&i.due<today))fail('سررسید فاکتور جدید در گذشته نباشد.');
   put(id,'sales_invoice',{agentId:own().id,orderId:order.id,reference,day:today,salesTerms:order.data.salesTerms||null,referral:order.data.referral||null,lines:order.data.lines,amount:order.data.amount,discount:order.data.discount,installments:order.data.productionTerms?plan:dispatchPaymentDays===undefined?plan:deferDispatchBalance(plan),productionTerms:order.data.productionTerms||null,dispatchPaymentDays:order.data.productionTerms?undefined:dispatchPaymentDays,openingId:'',creditReview:{exposure:String(exposure),limit:String(limit),overdue:a.overdue,exception,reason:exception?(order.data.securedPolicy?order.data.salesReview:req(b.exceptionReason,2000)):'',by:u.userId},province:own().data.province});
   if(order.data.securedPolicy||order.data.partnerAllocation){
    const held=(await db.prepare("SELECT id,revision,data FROM flow_entities WHERE type='sale' AND json_extract(data,'$.salesOrderId')=? AND json_extract(data,'$.state')='reserved'").bind(order.id).all()).results;
    for(const line of order.data.lines){
     if(dispatchPaymentDays===undefined&&held.filter(row=>JSON.parse(String(row.data)).productId===line.productId).reduce((count,row)=>count+Number(JSON.parse(String(row.data)).count),0)!==line.quantity)fail('رزرو کامل سفارش لازم است.',409);
    }
    for(const row of held){
     guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)",row.id,row.revision);
     put(String(row.id),'sale',{...JSON.parse(String(row.data)),invoiceId:id},row);
    }
   }
   put(order.id,'sales_order',{...order.data,state:'approved',invoiceId:id,approvedBy:u.userId,approvedAt:now},order);
   }
   const replacements=(await db.prepare("SELECT * FROM flow_entities WHERE type='sale' AND json_extract(data,'$.salesAgentId')=? AND json_extract(data,'$.replacementReturnId') IS NOT NULL AND json_extract(data,'$.state')='reserved' AND COALESCE(json_extract(data,'$.replacementReady'),0)=0 AND COALESCE(json_extract(data,'$.salesOrderId'),'')='' ORDER BY created,id").bind(own().id).all()).results.map(row=>({id:String(row.id),revision:Number(row.revision),created:String(row.created),data:JSON.parse(String(row.data))}));
   if(order.data.deliveryMode!=='consignment')for(const sale of replacements){
    guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)",sale.id,sale.revision);
    put(String(sale.id),'sale',{...sale.data,salesOrderId:order.id,invoiceId:order.data.partnerAllocation?'':id,recipient:order.data.recipient,replacementReady:true},sale);
    const returned=await get(sale.data.replacementReturnId,'sales_return');stmts.push(...await returnTaskStatements(returned.id,returned.data,own().data,'attached'));
   }
  }
 }else if(mode==='payment'){
  const old=b.paymentId?await get(req(b.paymentId),'sales_payment'):null;if(old){revision(old);state(old,['pending','rejected']);if(old.data.officeOrder)fail('واریز دفتر را از پرونده فروش مستقیم پیگیری کنید.');if(old.data.openingId)fail('افتتاحیه از فرم پرداخت تغییر نمی‌کند.');}
  if(!['bank','cash','check'].includes(b.method))fail('روش پرداخت معتبر نیست.');
  const amount=money(b.amount,true),day=sday(b.day);if(day>today)fail('تاریخ پرداخت در آینده نیست.');
  const receivingAccountId=b.method==='bank'?txt(b.receivingAccountId||'',200):'';
  const assigned=usesAssignedSalesAccounts(own().data.kind);
  const existingDestination=old?.data.method==='bank'&&old.data.receivingAccountId===receivingAccountId;
  const destinations=b.method==='bank'?await dbReceivingAccounts():[];
  const destination=destinations.find(account=>account.id===receivingAccountId);
  if(b.method==='bank'&&!existingDestination){
   if(!receivingAccountId&&(assigned||destinations.length))fail('حساب مقصد شرکت را برای این واریز انتخاب کنید.');
   if(receivingAccountId&&(!destination||assigned&&!own().data.receivingAccountIds?.includes(receivingAccountId)))fail('این حساب مقصد برای خریدار فعال یا تخصیص داده نشده است.');
   if(assigned)guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)",own().id,own().revision);
   if(destination)guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)",destination.id,destination.revision);
  }
  const bank=destination?.title||(existingDestination?old!.data.bank:txt(b.bank||'',200));
  const normalizedBank=bank.toLowerCase().replace(/\s+/g,''),reference=b.method==='bank'?txt(b.reference??'',300):req(b.reference,300),normalizedReference=bankCode(reference);
  if(b.method==='bank'&&assigned&&!normalizedReference)fail('کد رهگیری واریز لازم است.');
  if(b.method!=='cash'&&!bank)fail('بانک لازم است.');
  if(reference&&rows.some(r=>r.type==='sales_payment'&&r.id!==old?.id&&r.data.method===b.method&&(!receivingAccountId||!r.data.receivingAccountId)&&(r.data.normalizedBank||r.data.bank?.toLowerCase().replace(/\s+/g,''))===normalizedBank&&bankCode(r.data.reference||r.data.normalizedReference||'')===normalizedReference))fail('این مرجع پرداخت قبلاً ثبت شده است؛ سابقه را بررسی کنید.',409);
  const file=b.fileId?await get(req(b.fileId),'sales_file'):null;
  if(b.method==='check'&&!file)fail('تصویر چک همین نماینده لازم است.');
  if(receivingAccountId&&reference&&rows.some(r=>r.type==='sales_payment'&&r.id!==old?.id&&r.data.receivingAccountId===receivingAccountId&&bankCode(r.data.reference||r.data.normalizedReference||'')===normalizedReference))fail('این تراکنش برای حساب مقصد قبلاً ثبت شده است.',409);
  if(b.method==='bank'&&reference&&rows.some(r=>r.type==='sales_payment'&&r.id!==old?.id&&r.data.bankRowId&&bankCode(r.data.reference||'')===bankCode(reference)&&(!receivingAccountId||r.data.receivingAccountId===receivingAccountId)))fail('این پیگیری قبلاً به وصول بانکی متصل شده است؛ سابقه بانک را بررسی کنید.',409);
  if(b.checkPurpose==='collateral'&&rows.some(r=>r.type==='sales_cutover'&&r.data.agentId===own().id&&r.data.state==='approved'&&r.data.guarantees.some((g:any)=>g.accepted&&bankCode(g.reference)===bankCode(reference))))fail('این تضمین قبلاً در انتقال سوابق تأیید شده است.',409);
  const checkDue=b.method==='check'?sday(b.checkDue):'';const cashOrderId=txt(b.cashOrderId||'',200),checkInvoiceId=txt(b.checkInvoiceId||'',200);if(cashOrderId){if(b.method==='check')fail('وجه نقد خرید جدید نمی‌تواند چک باشد.');const o=await get(cashOrderId,'sales_order');state(o,['sales_approved','approved']);if(!o.data.salesTerms)fail('خرید فاقد شرایط مصوب است.');if(!rows.some(r=>r.type==='sales_invoice'&&r.data.orderId===o.id))fail('ابتدا فاکتور خرید جدید صادر شود تا وجه نقد به قسط مصوب متصل شود.');}if(b.method==='check'&&b.checkPurpose==='collateral'&&checkInvoiceId)fail('چک ضمانت به فاکتور پرداخت متصل نمی‌شود.');if(checkInvoiceId)await get(checkInvoiceId,'sales_invoice');target=old?.id||id;put(target,'sales_payment',{agentId:own().id,method:b.method,receivingAccountId,amount,day,bank,normalizedBank,reference,normalizedReference,fileId:file?.id||'',checkDue,cashOrderId,checkInvoiceId,...(b.method==='check'?{checkVerification:{}}:{}),state:'pending',checkPurpose:b.method==='check'&&b.checkPurpose==='collateral'?'collateral':'payment',submittedBy:u.userId,notes:txt(b.notes||'',4000)},old);
  if(b.method==='bank'&&receivingAccountId){
   const all=await bankEntities(rows);
   const payment=all.find(row=>row.id===target);
   const ready=readyBankRowForPayment(payment,all);
   if(ready&&ready.match.agentId===own().id){
    const {row,match}=ready;
    const account=all.find(entry=>entry.id===receivingAccountId);
    guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',account.id,account.revision);
    guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',row.id,row.revision);
    recordSalesBankMatch({row,match:{...match,agentId:own().id},all,put,actorId:'system',operationId:id,now,today});
    bankPaymentState='cleared';
   }else{
    bankPaymentState=bankPaymentReviewDue(payment,coveredBankPeriods(all),today)?'review':'pending';
   }
  }
 }else if(['check_disposition_request','check_disposition_review'].includes(mode)){
  const payment=await get(req(b.paymentId),'sales_payment');
  revision(payment);
  state(payment,['received']);
  if(payment.data.method!=='check'||payment.data.bankRowId)fail('چک پرداخت وصول‌نشده لازم است.');
  const position=salesCheckPosition(payment,account(),today);
  const previous=payment.data.disposition;
  let disposition;
  let next=payment.data.state;
  if(mode==='check_disposition_request'){
   if(!position.canRequest||!['return','collateral'].includes(b.disposition))fail('درخواست تنها پس از سررسید و تسویهٔ کامل پیش از موعد مجاز است.',409);
   disposition={kind:b.disposition,state:'pending',requestedBy:u.userId,requestedAt:now};
  }else{
   if(previous?.state!=='pending'||typeof b.approved!=='boolean')fail('درخواست باز و نتیجهٔ بررسی لازم است.',409);
   const reason=notes();
   disposition={...previous,state:b.approved?'approved':'rejected',reviewedBy:u.userId,reviewedAt:now,reason};
   if(b.approved){
    if(!position.settledBeforeDue)fail('تسویهٔ فاکتور تغییر کرده است؛ درخواست را دوباره بررسی کنید.',409);
    if(previous.kind==='collateral'){
     const amount=money(b.amount,true);
     if(rial(amount)>rial(payment.data.amount))fail('مبلغ ضمانت از مبلغ چک بیشتر است.');
     if(b.registryNotGuarantee!==true)fail('تأیید کنید که در سامانه برای این چک «بابت ضمانت» ثبت نشده است.',400);
     disposition.registryNotGuarantee=true;
     disposition.amount=amount;
     next='check_collateral';
    }else{
     next='check_returned';
    }
   }
  }
  target=payment.id;
  put(payment.id,'sales_payment',{...payment.data,state:next,disposition,previousDispositions:mode==='check_disposition_request'&&previous?[...(payment.data.previousDispositions||[]),previous]:payment.data.previousDispositions},payment);
 }else if(['payment_review','check_status','payment_reverse'].includes(mode)){
  const p=await get(req(b.paymentId),'sales_payment');revision(p);target=p.id;let next='',checkVerification=p.data.checkVerification;
  if(mode==='payment_review'&&b.approved===true&&p.data.method==='bank'&&(p.data.receivingAccountId||!bankCode(p.data.reference||'')))fail('این واریز را از بخش تطبیق بانکی با ردیف بانک تأیید کنید.',409);
  if(mode==='payment_review'&&b.approved===true&&p.data.method==='bank'&&rows.some(r=>r.type==='sales_payment'&&r.id!==p.id&&r.data.bankRowId&&bankCode(r.data.reference||'')===bankCode(p.data.reference||'')&&(!p.data.receivingAccountId||r.data.receivingAccountId===p.data.receivingAccountId)))fail('این پرداخت با وصول بانکی دیگری تعارض دارد؛ از بخش تطبیق بانک بررسی کنید.',409);
  const collateralReview=mode==='payment_review'&&p.data.method==='check'&&p.data.checkPurpose==='collateral';
  let financePhoto='';
  if(mode==='payment_review'){
   state(p,['pending']);
   if(collateralReview&&b.fileId){
    const attachment=await get(req(b.fileId),'sales_file');
    if(!attachment.data.checkImage||attachment.data.actor!==u.userId||attachment.data.agentId!==p.data.agentId||attachment.id===p.data.fileId)fail('عکس بررسی مالی باید متعلق به همین خریدار و ثبت‌کننده باشد.',400);
    financePhoto=attachment.id;
   }
   if(typeof b.approved!=='boolean')fail('نتیجه بررسی لازم است.');
   if(!b.approved)next='rejected';
   else if(p.data.method!=='check')next='cleared';
   else {
    const evidence=b.checkEvidence;
    if(collateralReview&&evidence==='both'){
     if(b.registryNotGuarantee!==true)fail('تأیید کنید که در سامانه برای این چک «بابت ضمانت» ثبت نشده است.',400);
     const stamp={by:u.userId,at:now};
     checkVerification={...checkVerification,physical:checkVerification?.physical||stamp,registry:checkVerification?.registry||stamp,registryNotGuarantee:checkVerification?.registryNotGuarantee||stamp};
     next='check_collateral';
    }else{
    if(evidence!=='physical'&&evidence!=='registry')fail('دریافت اصل چک یا تأیید سامانه‌ای را جداگانه ثبت کنید.');
    if(checkVerification?.[evidence])fail('این مرحله قبلاً ثبت شده است.',409);
    if(p.data.checkPurpose==='collateral'&&(evidence==='registry'||checkVerification?.registry&&!checkVerification.registryNotGuarantee)){
     if(b.registryNotGuarantee!==true)fail('تأیید کنید که در سامانه برای این چک «بابت ضمانت» ثبت نشده است.',400);
     checkVerification={...checkVerification,registryNotGuarantee:{by:u.userId,at:now}};
    }
    checkVerification={...checkVerification,[evidence]:{by:u.userId,at:now}};
    next=checkVerification.physical&&checkVerification.registry?(p.data.checkPurpose==='collateral'?'check_collateral':'received'):'pending';
    }
   }
  }
  if(mode==='check_status'){if(p.data.method!=='check')fail('این پرداخت چک نیست.');if(!['cleared','bounced'].includes(b.state))fail('وضعیت چک معتبر نیست.');state(p,b.state==='cleared'?['received']:['received','cleared','check_collateral']);if(b.state==='cleared'&&salesCheckPosition(p,account(),today).requiresReview)fail('مبلغ چک بیشتر از مانده فاکتور است؛ ابتدا چک را تعیین تکلیف کنید.',409);if(p.data.checkDue>today)fail('تاریخ وصول چک هنوز نرسیده است.');next=b.state;}
  if(p.data.bankRowId)fail('وصول متصل به بانک را از بخش پوز و تطبیق دریافت‌ها بررسی یا برگشت بزنید.');
  if(mode==='payment_reverse'){if(p.data.method==='opening')fail('اصلاح مانده انتقالی از مسیر برگشت دریافت مجاز نیست.');state(p,['cleared']);next='reversed';}
  const events=[...(p.data.financialEvents||[])];if(next==='cleared'||p.data.state==='cleared')events.push({id,day:today,at:now,delta:next==='cleared'?p.data.amount:String(-rial(p.data.amount)),state:next});
  put(p.id,'sales_payment',{...p.data,financialEvents:events,state:next,...(financePhoto?{financeCheckPhotoIds:[...(p.data.financeCheckPhotoIds||[]),financePhoto]}:{}),...(checkVerification?{checkVerification}:{}),...(next==='check_collateral'?{disposition:{kind:'collateral',state:'approved',amount:p.data.amount,reviewedBy:u.userId,reviewedAt:now}}:{}),reviewedBy:u.userId,reviewedAt:now,reviewNotes:collateralReview&&b.approved===true?txt(b.notes||'',4000):notes()},p);
 }else if(mode==='allocate'){
  const plan=allocationPlan(rows,own().id,req(b.creditId),today);if(!plan.allocations.length)fail('اعتبار آزاد قابل تخصیص وجود ندارد.');
  if(b.allocations&&JSON.stringify(b.allocations)!==JSON.stringify(plan.allocations))fail('تخصیص باید مطابق اولویت خودکار باشد؛ پیش‌نمایش را تازه کنید.',409);
  plan.allocations.forEach((l,i)=>put(id+':'+i,'sales_allocation',{agentId:own().id,creditId:b.creditId,...l,by:u.userId,policy:plan.policy}));
  plan.recoveries.forEach((r,i)=>put(id+':recovery:'+i,'sales_check_recovery',{agentId:own().id,creditId:b.creditId,...r,by:u.userId}));notes();
 }else if(mode==='return_request'){
  if(!['refund','replacement'].includes(b.resolution))fail('عودت وجه یا جایگزین را انتخاب کنید.');const invoice=await get(req(b.invoiceId),'sales_invoice');if(invoice.data.openingId)fail('برگشت افتتاحیه بدون اتصال سریال قابل ثبت نیست.');const deviceIds=arr(b.deviceIds,100).map(v=>req(v));if(deviceIds.length!==1)fail('برای هر سریال برگشتی یک پرونده جدا ثبت کنید.');const deliveries=await salesDelivery(rows,[own().id]),lines:any[]=[],serials:string[]=[];let sourceSaleId='';
  for(const did of deviceIds){const sale=deliveries.find(s=>s.orderId===invoice.data.orderId&&(!invoice.data.dispatchBatchId||s.invoiceId===invoice.id)&&s.state==='delivered'&&s.deviceIds.includes(did))!;if(!sale)fail('سریال باید تحویل‌شده همین فاکتور باشد.');const build=await salesEntity(did,'build');if(build.data.state!=='delivered'||build.data.saleId!==sale.id)fail('این سریال در تحویل جاری همین مشتری نیست.',409);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',build.id,build.revision);sourceSaleId=sale.id;if(rows.some(r=>r.type==='sales_return'&&r.data.invoiceId===invoice.id&&r.data.state!=='rejected'&&r.data.deviceIds.includes(did)))fail('برای این سریال پرونده برگشت موجود است.');const original=invoice.data.lines.find((l:any)=>l.productId===sale.productId);if(!original)fail('ردیف فاکتور با سریال منطبق نیست.');const productLine=lines.find(l=>l.productId===sale.productId);if(productLine){productLine.quantity++;productLine.net=String(rial(productLine.net)+rial(original.unitNet));}else lines.push({productId:sale.productId,name:original.name,quantity:1,unitNet:original.unitNet,net:original.unitNet});const r:any=await db.prepare("SELECT payload FROM records WHERE id=? AND kind='device'").bind(did).first();serials.push(r?JSON.parse(r.payload).code:did);}
  const createdReturn=put(id,'sales_return',{agentId:own().id,invoiceId:invoice.id,deviceIds,serials,lines,amount:String(total(lines,l=>l.net)),state:'requested',reason:notes(),workflowVersion:1,intake:'review',resolution:b.resolution,sourceSaleId});
  stmts.push(...await returnTaskStatements(id,createdReturn,own().data));
 }else if(mode==='return_receive'){
  const r=await get(req(b.returnId),'sales_return');if(r.data.workflowVersion)fail('این پرونده را در کارتابل مرجوعی دنبال کنید.',409);revision(r);state(r,['requested']);if(b.physicallyReceived!==true)fail('دریافت فیزیکی باید تأیید شود.');const receipt=req(b.receipt,300);for(const did of r.data.deviceIds){const build=await salesEntity(did,'build');await assertWarehouseNotCounting(db,build.data.warehouseId||'');guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',build.id,build.revision);if(build.data.state!=='delivered')fail('وضعیت دستگاه برای برگشت معتبر نیست.');stmts.push(db.prepare('INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,?,0) ON CONFLICT(id) DO NOTHING').bind(did+'@quarantine',did,'quarantine'),db.prepare("UPDATE inventory_balances SET quantity=quantity+1000 WHERE item_id=? AND warehouse='quarantine'").bind(did),db.prepare('INSERT INTO inventory_entries(id,operation_id,item_id,warehouse,delta) VALUES(?,?,?,?,1000)').bind(crypto.randomUUID(),id,did,'quarantine'));put(did,'build',{...build.data,state:'sales_return_quarantine',returnId:r.id},build);}
  put(r.id,'sales_return',{...r.data,state:'returned',receipt,receivedBy:u.userId,receivedAt:now,condition:notes()},r);target=r.id;
 }else if(mode==='return_review'){
  const r=await get(req(b.returnId),'sales_return');if(r.data.workflowVersion)fail('این پرونده را در کارتابل مرجوعی دنبال کنید.',409);revision(r);if(typeof b.approved!=='boolean')fail('نتیجه بررسی لازم است.');state(r,b.approved?['returned']:['requested']);put(r.id,'sales_return',{...r.data,state:b.approved?'credited':'rejected',reviewedBy:u.userId,reviewedAt:now,reviewNotes:notes()},r);target=r.id;
 }else if(mode==='opening'){
  if(rows.some(x=>x.type==='sales_cutover'&&x.data.agentId===own().id&&x.data.state==='approved'))fail('مانده قبلاً از انتقال میان‌سال ثبت شده است.',409);
  const source=req(b.source,200),asOf=sday(b.asOf),reference=req(b.reference,300);if(asOf>today)fail('تاریخ مبنا در آینده نیست.');const items=arr(b.items,100).map((i,index)=>{if(!['invoice','credit','check'].includes(i.kind))fail('نوع ردیف افتتاحیه معتبر نیست.');const day=sday(i.day);if(day>asOf)fail('تاریخ ردیف پس از تاریخ مبنا نیست.');return {index,kind:i.kind,legacyId:req(i.legacyId,200),reference:req(i.reference,300),amount:money(i.amount,true),day,due:i.kind==='credit'?'':sday(i.due),bank:i.kind==='check'?req(i.bank,200):'',key:JSON.stringify([source,req(i.legacyId,200)])};});
  if(new Set(items.map(i=>i.key)).size!==items.length)fail('شناسه قدیمی در فایل تکرار شده است.');const debt=String(total(items.filter(i=>i.kind==='invoice'),i=>i.amount)),credit=String(total(items.filter(i=>i.kind==='credit'),i=>i.amount));if(money(b.expectedDebt)!==debt||money(b.expectedCredit)!==credit)fail('جمع اعلامی منبع با ردیف‌ها تطبیق ندارد.');
  put(id,'sales_opening',{agentId:own().id,source,asOf,reference,items,debt,credit,state:'pending',preparedBy:u.userId,notes:notes()});
 }else if(mode==='opening_review'){
  const o=await get(req(b.openingId),'sales_opening');revision(o);state(o,['pending']);if(typeof b.approved!=='boolean')fail('نتیجه تطبیق لازم است.');if(b.approved){for(const i of o.data.items){if(rows.some(r=>['sales_invoice','sales_payment'].includes(r.type)&&r.data.openingKey===i.key||i.kind==='invoice'&&r.type==='sales_invoice'&&!r.data.openingId&&r.data.reference===i.reference||i.kind==='check'&&r.type==='sales_payment'&&r.data.method==='check'&&r.data.reference===i.reference&&r.data.bank.toLowerCase().replace(/\s+/g,'')===i.bank.toLowerCase().replace(/\s+/g,'')))fail('این ردیف قدیمی قبلاً وارد شده است: '+i.legacyId,409);const eid=o.id+':'+i.index,common={agentId:own().id,openingId:o.id,openingKey:i.key,legacyId:i.legacyId,source:o.data.source,reference:i.reference,amount:i.amount,day:i.day};if(i.kind==='invoice')put(eid,'sales_invoice',{...common,orderId:'',lines:[],discount:'0',installments:[{id:'1',due:i.due,amount:i.amount}],province:own().data.province});else put(eid,'sales_payment',{...common,method:i.kind==='check'?'check':'opening',state:i.kind==='check'?'received':'cleared',checkDue:i.due,bank:i.bank,normalizedReference:i.reference.toLowerCase().replace(/\s+/g,''),reviewedBy:u.userId});}}
  put(o.id,'sales_opening',{...o.data,state:b.approved?'approved':'rejected',reconciledBy:u.userId,reconciledAt:now,reconciliation:notes()},o);target=o.id;
 }else fail('عملیات ناشناخته است.');
 // Allocate newly confirmed credit and free balances atomically with the financial event.
 if(agent&&(mode==='cutover'&&b.decision==='approve'||['invoice','payment_review','check_status','return_review','opening_review'].includes(mode))){
  const credits=salesAccounts(rows,agent.id,today).credits.sort((a,b)=>a.created.localeCompare(b.created)||a.id.localeCompare(b.id));
  for(const [ci,c] of credits.entries()){const plan=allocationPlan(rows,agent.id,c.id,today);plan.allocations.forEach((l,i)=>put(id+':auto:'+ci+':'+i,'sales_allocation',{agentId:agent.id,creditId:c.id,...l,policy:plan.policy,by:u.userId}));plan.recoveries.forEach((r,i)=>put(id+':recovery:'+ci+':'+i,'sales_check_recovery',{agentId:agent.id,creditId:c.id,...r,by:u.userId}));}
 }
 stmts.push(...buyerEvents(db,[...effects.values()],rows,u.userId,today));
 try{await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(id,'sales_'+mode,signature,u.userId,now),...checks,...stmts,db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,target,'sales_'+mode,signature,now)]);}catch(error){
  if(retry&&['agent','rep_enrollment_approve'].includes(mode)&&/unique.*password_accounts.username|check constraint.*guard/i.test(String(error)))return post(new Request(request.url,{method:'POST',headers:request.headers,body:JSON.stringify(b)}),false);
  throw error;
 }
 if(['rep_application_create','rep_enrollment_save','rep_enrollment_submit'].includes(mode)){
  const draft=mode==='rep_enrollment_save'||(mode==='rep_application_create'&&b.submitForReview!==true);
  await recordDailyForm(db,u,dailyWorkFormKey('buyer',target),draft).catch(()=>{});
 }
 if(mode==='destination_request')return json({saved:true,id:target});
 const agreed=mode==='cutover'&&b.decision==='agree'&&salesRep(u)?effects.get(target):null;
 const cutoverReceipt=agreed?.data.state==='finance'?{agentId:agreed.data.agentId,revision:agreed.revision,state:'finance',acceptedAt:agreed.data.acceptedAt}:undefined;
 // The committed cutover is the source of truth for both the finance queue and
 // the periodic task reconciler. Never defer the write or its audit record.
 if(cutoverReceipt&&!trainingContext.getStore()&&!u.profileReview){
  const withLead=!!b.leadId;
  try{
   after(async()=>{
    await drainAccountingQueue().catch(()=>console.warn('Cutover accounting queue pending'));
    await syncSalesTasks().catch(()=>console.warn('Cutover task reconciliation pending'));
    if(withLead)await syncLeadTasks().catch(()=>console.warn('Cutover lead sync pending'));
    await scanSalesMonitor({reports:false,source:'event'}).catch(()=>console.warn('Cutover sales monitoring pending'));
   });
   return json({saved:true,id:target,cutoverReceipt,followupPending:true});
  }catch{
   // Direct calls outside the HTTP lifecycle must still complete the follow-ups.
  }
 }
 await drainAccountingQueue().catch(()=>{});
 const agreementState=mode==='partner_decide'&&b.decision==='confirm_agreement'?effects.get(target)?.data.state:undefined;
 let followupPending=false;if(!trainingContext.getStore()?.salesBankTest)try{await syncSalesTasks();if(b.leadId)await syncLeadTasks();await scanSalesMonitor({reports:false,source:'event'});}catch{followupPending=true;}return json({saved:true,id:target,agreementState,cutoverReceipt,followupPending,automaticAccount,...(bankPaymentState?{bankPaymentState}:{})});
 }catch(e){return accessResponse(e)||json({error:/constraint|SQLITE|D1/i.test(String(e))?'اطلاعات هم‌زمان تغییر کرده است؛ فهرست را تازه و نتیجه را بررسی کنید.':'ثبت انجام نشد؛ ورودی‌ها را بررسی کنید.'},409)}}

function withBankPaymentTest(handler:(request:Request)=>Promise<Response>){
 const defaultHandler=withRepresentativeSample(handler);
 return async(request:Request)=>{
  if(new URL(request.url).searchParams.get('roleTest')!=='true')return defaultHandler(request);
  try{
   const user=await requireAccess(),review=user.profileReview;
   if(review?.id!=='sales-representative'||!review.buyerId)fail('پرونده نماینده را برای آزمون انتخاب کنید.',403);
   const buyer=await bankTestBuyer(user,review!.buyerId!);
   return await runBankProfileTest(user,async()=>{
    if(!(await salesRows()).some(r=>r.id===buyer.id&&r.data.receivingAccountIds?.length))fail('ابتدا مالی فروش یک حساب آزمایشی به همین نماینده تخصیص دهد.',409);
    return mcpActor.run({...user,permissions:{...user.permissions,salesAgentId:buyer.id},profileReview:{...review!,buyerId:buyer.id}},()=>handler(request));
   });
  }catch(e){return accessResponse(e)||json({error:'آزمون اعلام واریز در دسترس نیست.'},409);}
 };
}
export const GET=withBankPaymentTest(get);
export const POST=withBankPaymentTest(post);
