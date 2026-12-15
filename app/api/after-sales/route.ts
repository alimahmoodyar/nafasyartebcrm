import {repairAccounting} from '@/lib/repair-accounting';
import {drainAccountingQueue} from '@/lib/accounting';
import {recordDailyForm} from '@/lib/daily-work';
import {dailyWorkFormKey} from '@/lib/daily-work-contract';
import {officeRepairCase,issueRepairInvoice,repairPaymentBalance,repairPaymentMethods} from '@/lib/office-repair-billing';
import {archiveOfficePartsRequest,requestOfficeRepairParts} from '@/lib/office-repair-parts';
import {serviceWorkPerformer} from '@/lib/service-office';
import {isUnassignedServiceProfile} from '@/lib/service-profile-scope';
import {trainingContext} from '@/lib/training-context';
import {driverReceiptAccess,canReceiveDriverReceipt} from '@/lib/driver-receipts';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {currentServiceLabor,serviceCreditExposure,serviceCommercialPermissions} from '@/lib/service-commercial-contract';
import {servicePartEntitlement,requireServiceProduct,orderableCodes} from '@/lib/service-parts';
import {collectionPolicy,collectionPolicyId,serviceCollection} from '@/lib/service-collection';
import {serviceSchedulePage} from '@/lib/service-payment-schedule';
import {annualCountMovementStatements,assertWarehouseNotCounting,type CountMovement} from '@/lib/stocktake-lock';
import {warehouseDirectory} from '@/lib/material-warehouses';
import {ownsSlot,slotWarehouse} from '@/lib/warehouse-custody';
import {normalizeIranLocation,iranProvinces,iranLocalities} from '@/lib/iran-locations';
import {serviceRepresentationLinks,serviceLinkWorkspace} from '@/lib/representative-links';
import {storedAccessPermissions} from '@/lib/permissions';
import {digest} from '@/lib/password-auth';
import {representativeParty,automaticRepresentativeAccount,initialRepresentativeAccount,representativePublic} from '@/lib/representative-account';
import {intakeContact} from '@/lib/service-intake-contact';
import {serviceProvince,coverageRows,suggestedServiceAgents} from '@/lib/service-coverage';
import {serviceReport} from '@/lib/service-report';
import {hasRepresentativePrice,representativeTariffValue,selectConsumerPartTariff,servicePartTariffGuard} from '@/lib/after-sales-pricing';
import {consumerPriceSnapshot} from '@/lib/service-consumer-prepare';
import {serviceSupervisor,domainWriteAccess} from '@/lib/service-access';
import {requireAccess,checkOrigin,accessResponse} from '@/lib/authorization';
import {officeServiceAccess} from '@/lib/service-office-access';
import {storage} from '@/lib/storage';
import {boundedBody} from '@/lib/firmware-storage';
import {officeTechnicalOnly,projectTechnicalCase} from '@/lib/office-diagnosis';
import {repairSystemWork} from '@/lib/office-repair-result';
import {dayAt} from '@/lib/duties';
import {normalizeSerial} from '@/lib/distribution';
import {supplyLock,holdChecks} from '@/lib/sourcing';
import {serviceRoles,serviceDomains} from '@/lib/after-sales-labels';
import {fail,req,txt,decode,isAgent,role,domainAccess,need,visible,entity,list,date,past,monthsAfter,amount,qty,total,array,unique,warehouse,warranty,lineage,automaticRemovedPart,ledger,serviceSteps,syncServiceTasks} from '@/lib/after-sales';
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
async function get(request:Request){try{
 const u=await requireAccess(),db=storage(),q=new URL(request.url).searchParams,domain=q.get('domain')||'home',operational=domainWriteAccess(u,domain);if(!domainAccess(u,domain))fail('دسترسی این حوزه خدمات را ندارید.',403);if(q.get('locations')==='1'){need(u,domain,'manager');return json({provinces:iranProvinces,localities:q.has('province')?iranLocalities(q.get('province')):[]});}
 const own=isAgent(u)?u.permissions.serviceAgentId:'',scopedAgent=q.get('scopeAgent')||'',scope=own||scopedAgent;
 if(scopedAgent){if(own&&own!==scopedAgent)fail('نماینده دیگری قابل انتخاب نیست.',403);const a=await entity(scopedAgent,'as_agent');if(a.data.domain!==domain)fail('نماینده پیدا نشد.',404);}
 const filter=(r:any)=>r.data.domain===domain&&(!scope||r.data.agentId===scope||r.type==='as_agent'&&r.id===scope);const unassignedProfile=isUnassignedServiceProfile(u);if(own&&!unassignedProfile)await visible(u,{data:{domain,agentId:own}});
 const schedulePage=Number(q.get('schedulePage')||1);if(!Number.isSafeInteger(schedulePage)||schedulePage<1)fail('صفحه سررسید معتبر نیست.',400);
 if(q.get('collectionOnly')==='1'){
  const account=q.get('agent')||own;if(domain!=='home'||!account)fail('نماینده خدمات خانگی را مشخص کنید.',400);
  if(own&&account!==own||!own&&!serviceSupervisor(u)&&!role(u,'finance')&&!role(u,'coordinator'))fail('دسترسی حساب ندارید.',403);
  if(unassignedProfile)return json({ownAgent:own,unassignedProfile:true,collection:null});
 const agent=await entity(account,'as_agent');if(agent.data.domain!==domain)fail('نماینده پیدا نشد.',404);
  return json({ownAgent:own||'',collection:serviceSchedulePage(await serviceCollection(account),schedulePage)});
 }
 const office=q.get('office')==='1';
 if(office&&(domain!=='home'||!officeServiceAccess(u)))fail('دسترسی خدمات دفتر شرکت لازم است.',403);
 const technicalOnly=officeTechnicalOnly(u,domain);
 const cases=(await list('as_case')).filter(filter).filter(c=>!office||!c.data.agentId).filter(c=>!q.get('serial')||c.data.serial===normalizeSerial(q.get('serial')!)).map(c=>operational?c:{...c,data:{...c.data,internalPartsCost:undefined,repairs:c.data.repairs?.map((r:any)=>({...r,costRial:undefined}))}}),agents=(await list('as_agent')).filter(filter),tariffs=(await list('as_tariff')).filter(r=>r.data.domain===domain).map(r=>own||!operational?{...r,data:{...r.data,costRial:undefined}}:r);
 const caseProjection=(c:any)=>technicalOnly?projectTechnicalCase(c):c;
 if(q.get('suggestAgents')==='1')return json({suggestions:suggestedServiceAgents(agents,domain,serviceProvince(q.get('province')||''),txt(q.get('city')||'',200)),automaticAssignment:false});
 if(q.get('report')==='1'){const from=date(q.get('from')),to=date(q.get('to'));if(from>to)fail('ابتدای بازه بعد از انتهاست.');const report=serviceReport(cases,from,to);return json({...report,...(!operational||technicalOnly?{partsCostRial:undefined}:{})});}
 const orders=(await list('as_order')).filter(filter),shipments=(await list('as_shipment')).filter(filter),claims=(await list('as_claim')).filter(filter);
 const lots=(await db.prepare('SELECT l.*,r.payload,COALESCE((SELECT SUM(quantity) FROM service_reservations s WHERE s.lot_id=l.id),0) reserved FROM service_lots l JOIN records r ON r.id=l.batch_id WHERE l.domain=?'+(scope?' AND l.owner=?':'')).bind(domain,...(scope?[scope]:[])).all()).results.map((r:any)=>{const p=JSON.parse(r.payload);return {...r,...(!operational||technicalOnly?{unit_rial:undefined}:{}),batch:{code:p.code,part:p.part,partCode:p.partCode,unit:p.unit,status:p.status,expiry:p.expiry},payload:undefined}});
 const caseId=q.get('case');if(caseId){const c=cases.find(c=>c.id===caseId);if(!c)fail('پرونده پیدا نشد.',404);const f=(await db.prepare('SELECT id,purpose,filename,mime,byte_size,sha256,created,actor FROM service_files WHERE case_id=? ORDER BY created').bind(caseId).all()).results;return json({case:caseProjection(c),files:f,steps:await serviceSteps(c),reservations:(await db.prepare('SELECT * FROM service_reservations WHERE case_id=?').bind(caseId).all()).results,claims:claims.filter(r=>r.data.caseId===caseId),lineage:(await lineage(c.data.serial)).map(a=>({batchId:a.batchId,partCode:a.partCode||'',quantity:a.quantity,warrantyStart:a.warrantyStart||'',warrantyEnd:a.warrantyEnd||''}))});}
 const account=q.get('agent')||own;let accountRows:any[]=[];if(account&&!unassignedProfile){if(own&&account!==own||!own&&!serviceSupervisor(u)&&!role(u,'finance')&&!role(u,'coordinator'))fail('دسترسی حساب ندارید.',403);if(!agents.some(a=>a.id===account))fail('نماینده پیدا نشد.',404);accountRows=await ledger(account);}
 const physical=await warehouseDirectory(),partCatalogs=domain==='home'?await list('as_service_part_catalog'):[];
 const raw=operational&&!own&&(role(u,'inventory')||role(u,'technician'))?(await db.prepare(`SELECT r.id,r.payload,i.quantity,s.location,s.quantity AS slotQuantity,
  coalesce(nullif(json_extract(f.data,'$.warehouseId'),''),json_extract(r.payload,'$.warehouseId'),'') AS sourceWarehouse
  FROM records r JOIN inventory_balances i ON i.item_id=r.id
  LEFT JOIN flow_slots s ON s.batch_id=r.id AND s.quantity>0
  LEFT JOIN flow_entities f ON f.id=r.id AND f.type='receipt'
  WHERE r.kind='batch' AND i.warehouse='raw' AND i.quantity>0 AND json_extract(r.payload,'$.status')='تأیید'`).all()).results
  .filter((r:any)=>slotWarehouse(r.location||'',r.sourceWarehouse)?ownsSlot(u,physical,r.location||'',r.sourceWarehouse):u.isAdmin||u.permissions.warehouseResponsibilities===undefined)
  .map((r:any)=>({id:r.id,...JSON.parse(r.payload),available:r.location?Math.min(r.quantity,r.slotQuantity):r.quantity,location:r.location})):[];
 const members=!own?(await db.prepare("SELECT id,name,permissions FROM app_members WHERE status='active'").all()).results.filter((m:any)=>storedAccessPermissions(m.permissions).serviceDomains?.includes(domain)).map((m:any)=>({id:m.id,name:m.name,roles:storedAccessPermissions(m.permissions).serviceRoles})):[];
 const links=await serviceLinkWorkspace(db,u,domain,agents);
 return json({unassignedProfile,canLinkSales:links.canLinkSales,salesAgentChoices:links.salesAgentChoices,domain,roles:domainWriteAccess(u,domain)?u.isAdmin?Object.keys(serviceRoles):u.permissions.serviceRoles:[],readOnly:!domainWriteAccess(u,domain),ownAgent:own||'',cases:cases.map(caseProjection),agents:links.agents.map(a=>representativePublic(a,operational&&role(u,'manager'))),tariffs:own&&domain==='home'?tariffs.filter(t=>t.data.kind!=='part'||orderableCodes(agents.find(a=>a.id===own),partCatalogs).has(t.data.partCode)):technicalOnly?tariffs.map(t=>({...t,data:{kind:t.data.kind,name:t.data.name,active:t.data.active,domain:t.data.domain,partCode:t.data.partCode,validFrom:t.data.validFrom,workId:t.data.workId,formula:!!t.data.formula}})):tariffs,orders,shipments,claims,lots,raw,members,materials:(operational?await list('material'):[]).filter(m=>!own||domain!=='home'||orderableCodes(agents.find(a=>a.id===own),partCatalogs).has(m.data.code)).map(r=>({id:r.id,code:r.data.code,name:r.data.name,unit:r.data.unit,serviceConsumable:r.data.serviceConsumable===true,serviceWithoutLabor:r.data.serviceWithoutLabor===true})),account:accountRows,collection:domain==='home'&&account&&!unassignedProfile?serviceSchedulePage(await serviceCollection(account),schedulePage):null,collectionPolicy:domain==='home'?await collectionPolicy():null,orderableByAgent:domain==='home'?Object.fromEntries(agents.map(a=>[a.id,[...orderableCodes(a,partCatalogs)]])):null,products:(await db.prepare("SELECT id,payload FROM records WHERE kind='product'").all()).results.map((r:any)=>({id:r.id,code:JSON.parse(r.payload).code,name:JSON.parse(r.payload).name,model:JSON.parse(r.payload).model}))});
 }catch(e){const denied=accessResponse(e);if(denied)return denied;console.error('After-sales workspace read failed',e instanceof Error?e.name:'Unknown');return json({error:'اطلاعات خدمات دریافت نشد؛ دوباره تلاش کنید.'},503)}}

async function post(request:Request){try{
 checkOrigin(request);const u=await requireAccess(),db=storage(),b=JSON.parse(new TextDecoder().decode(await boundedBody(request,250000))),mode=req(b.mode),id=req(b.id),domain=req(b.domain),now=new Date().toISOString(),today=dayAt();if(!/^[a-f0-9-]{36}$/i.test(id))fail('شناسه عملیات معتبر نیست.');if(!domainAccess(u,domain))fail('مجوز این حوزه را ندارید.',403);if(isAgent(u)&&b.agentId&&b.agentId!==u.permissions.serviceAgentId)fail('نماینده دیگری قابل انتخاب نیست.',403);
 if(['consent','authorize','approve_order','return_review'].includes(mode)&&typeof b.approved!=='boolean')fail('نتیجه تأیید یا رد باید مشخص باشد.');
 if(['report_submit','collection_policy','office_parts_request','office_repair_invoice','office_repair_payment'].includes(mode)&&b.confirmed!==true)fail('تأیید ثبت لازم است.');
 if(mode==='agent')need(u,domain,'manager');
 const signature=mode==='agent'&&!b.agentId?'sha256:'+await digest(JSON.stringify(b)):JSON.stringify(b),oldOp:any=await db.prepare('SELECT * FROM inventory_operations WHERE id=?').bind(id).first();if(oldOp){if(oldOp.actor!==u.userId||oldOp.payload!==signature)fail('شناسه تکراری عملیات.',409);return json({saved:true,repeated:true,...(oldOp.kind==='after_sales_repair_review'?{reviewRequired:true}:{}),id:['office_intake','create'].includes(mode)?id:undefined,automaticAccount:mode==='agent'&&!b.agentId?await initialRepresentativeAccount(db,id,'service'):null});}
 const stmts:D1PreparedStatement[]=[],checks=await supplyLock(db,id),touched:string[]=[];let automaticAccount:any=null;let target=id,reviewRequired=false;
 const guard=(test:string,...args:any[])=>checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+test+' THEN guard ELSE 0 END WHERE id=?').bind(...args,id));
 const get=async(eid:string,type:string)=>{const e=await visible(u,await entity(eid,type));if(e.data.domain!==domain)fail('حوزه رکورد متفاوت است.',403);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',e.id,e.revision);return e;};
 const put=(eid:string,type:string,data:any,old?:any)=>{stmts.push(old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(data),now,eid,old.revision):db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(eid,type,JSON.stringify(data),now,now));};
 const countMovements:CountMovement[]=[];
 const entry=(batch:string,wh:string,delta:number)=>{countMovements.push({itemId:batch,stage:wh,delta});touched.push(batch);stmts.push(db.prepare('INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,?,0) ON CONFLICT(id) DO NOTHING').bind(batch+'@'+wh,batch,wh),db.prepare('UPDATE inventory_balances SET quantity=quantity+? WHERE item_id=? AND warehouse=?').bind(delta,batch,wh),db.prepare('INSERT INTO inventory_entries(id,operation_id,item_id,warehouse,delta) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),id,batch,wh,delta));};
 const book=(agent:string,kind:string,source:string,debit:string,credit:string,due:string|null,data:any)=>{const eid=crypto.randomUUID();stmts.push(db.prepare('INSERT INTO service_ledger(id,agent_id,domain,kind,source_id,debit,credit,due,data,created,actor) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(eid,agent,domain,kind,source,debit,credit,due,JSON.stringify(data),now,u.userId));return eid;};
 async function agentCheck(agentId:string){const a=await entity(agentId,'as_agent');if(!a.data.active||a.data.domain!==domain||isAgent(u)&&agentId!==u.permissions.serviceAgentId)fail('نماینده مجاز نیست.',403);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',a.id,a.revision);return a;}
 async function takeRaw(batchId:string,q:number,location:string){const raw:any=await db.prepare("SELECT * FROM records WHERE id=? AND kind='batch'").bind(batchId).first();if(!raw)fail('بچ پیدا نشد.');const data=JSON.parse(raw.payload);if(data.status!=='تأیید'||data.expiry&&data.expiry<today)fail('بچ تأییدشده و معتبر لازم است.');guard('EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)',batchId,raw.payload);if(!u.isAdmin&&!u.permissions.warehouses?.includes('raw'))fail('مجوز انبار مواد اولیه لازم است.',403);
 const receipt=await db.prepare("SELECT revision,data FROM flow_entities WHERE id=? AND type='receipt'").bind(batchId).first<{revision:number;data:string}>();
 const fallback=receipt&&JSON.parse(receipt.data).warehouseId||data.warehouseId||'',warehouseId=slotWarehouse(location,fallback);
 if(!warehouseId&&!u.isAdmin&&u.permissions.warehouseResponsibilities!==undefined)fail('انبار فیزیکی این بچ مشخص نشده است.',403);
 if(warehouseId){
  const physical=await warehouseDirectory(),site=physical.find(w=>w.id===warehouseId);
  if(!site||!ownsSlot(u,physical,location,fallback))fail('برداشت این محل در مسئولیت انبار شما نیست.',403);
  await assertWarehouseNotCounting(db,warehouseId);
  guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='material_warehouse' AND revision=?)",warehouseId,site.revision);
 }
 if(receipt)guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='receipt' AND revision=?)",batchId,receipt.revision);
 const slotted=location||receipt||await db.prepare('SELECT 1 FROM flow_slots WHERE batch_id=? AND quantity>0 LIMIT 1').bind(batchId).first();
 if(slotted){
  if(!location)fail('کد محل برداشت لازم است.');
  guard('EXISTS(SELECT 1 FROM flow_slots WHERE location=? AND batch_id=? AND quantity>=?)',location,batchId,q);
  stmts.push(db.prepare('UPDATE flow_slots SET quantity=quantity-? WHERE location=? AND batch_id=?').bind(q,location,batchId));
 }else guard('NOT EXISTS(SELECT 1 FROM flow_slots WHERE batch_id=? AND quantity>0)',batchId);
 entry(batchId,'raw',-q);return data;}
 function version(e:any){if(b.revision!==e.revision)fail('اطلاعات تغییر کرده؛ تازه‌سازی کنید.',409);target=e.id;}
 if(mode==='collection_policy'){
 if(domain!=='home'||!serviceCommercialPermissions(u).manager)fail('تنظیم مهلت با مدیر خدمات خانگی است.',403);const policy=await collectionPolicy();if(b.revision!==policy.revision)fail('تنظیمات تغییر کرده است.',409);const dispatchDays=Number(b.dispatchDays),reviewDays=Number(b.reviewDays);if(!Number.isInteger(dispatchDays)||dispatchDays<1||dispatchDays>90||!Number.isInteger(reviewDays)||reviewDays<1||reviewDays>90)fail('مهلت‌ها از ۱ تا ۹۰ روز تقویمی باشند.');const old=policy.revision?await get(collectionPolicyId,'as_service_collection_policy'):null;if(!old)guard('NOT EXISTS(SELECT 1 FROM flow_entities WHERE id=?)',collectionPolicyId);put(collectionPolicyId,'as_service_collection_policy',{domain,dispatchDays,reviewDays,by:u.userId,at:now,notes:req(b.notes)},old);target=collectionPolicyId;
 }else if(['activation_preview','activation_import'].includes(mode)){
 need(u,domain,'manager');const rows=array(b.rows,200),seen=new Set<string>(),preview:any[]=[];for(const [i,r] of rows.entries()){try{const serial=normalizeSerial(req(r.serial,160));if(seen.has(serial))fail('سریال تکراری در فایل.');seen.add(serial);const day=past(r.day),months=Number(r.months);if(!Number.isInteger(months)||months<1||months>120)fail('مدت گارانتی ۱ تا ۱۲۰ ماه باشد.');const imported:any=await db.prepare('SELECT * FROM service_activations WHERE serial=?').bind(serial).first(),native=await warranty(serial,day),existing=imported||(native.activatedAt?{day:native.activatedAt,months:native.months}:null);const data={serial,day,months,source:req(b.source,500)};preview.push({row:i+1,...data,status:existing?(existing.day===day&&existing.months===months?'same':'conflict'):'new'});}catch(e){preview.push({row:i+1,status:'invalid',error:(e as Error).message});}}
 if(mode==='activation_preview')return json({preview});if(preview.some(r=>['conflict','invalid'].includes(r.status)))fail('ابتدا ردیف‌های نامعتبر یا متعارض را اصلاح کنید.');for(const r of preview.filter(r=>r.status==='new'))stmts.push(db.prepare('INSERT INTO service_activations(serial,day,months,source,created,actor) VALUES(?,?,?,?,?,?)').bind(r.serial,r.day,r.months,r.source,now,u.userId));
 }else if(mode==='agent'){
 if((!b.agentId||b.salesRepresentation===true)&&b.confirmed!==true)fail('تأیید ساخت نمایندگی و حساب ورود لازم است.',400);
 need(u,domain,'manager');const old=b.agentId?await entity(req(b.agentId),'as_agent'):null;if(old){if(old.data.domain!==domain)fail('حوزه نماینده ثابت است.');version(old);if(domain==='home'&&old.data.onboarding&&(!['active'].includes(old.data.onboarding.state)||b.code!==old.data.code||b.active!==old.data.active))fail('وضعیت و کد این نمایندگی در پروندهٔ یکپارچه تعیین می‌شود.',409);if(domain==='home'&&b.active===false&&old.data.currentServiceContractId){const contract:any=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='as_service_contract'").bind(old.data.currentServiceContractId).first();if(contract&&JSON.parse(contract.data).state==='active')fail('قطع همکاری را از پرونده قرارداد خدمات ثبت کنید تا هشدار نماینده و کارشناس هم‌زمان تعیین تکلیف شود.',409);}if(b.salesRepresentation===false&&old.data.linkedSalesAgentId&&b.confirmed!==true)fail('تأیید قطع اتصال نمایندگی فروش لازم است.');}const agentId=old?.id||id,location=normalizeIranLocation(b.province,b.city,old?.data);guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='as_agent' AND json_extract(data,'$.code')=? AND id<>?)",req(b.code,80),agentId);if(!old){const account=await automaticRepresentativeAccount(db,{agentId,name:req(b.name),nationalId:b.nationalId,mobile:b.mobile,kind:'service',domain,party:representativeParty(b),active:b.active===true},u.userId,now);stmts.push(...account.statements);automaticAccount=account.summary;b.nationalId=account.identity.nationalId;b.mobile=account.identity.mobile;}const profile={...old?.data,...(!old?{...representativeParty(b),nationalId:b.nationalId,mobile:b.mobile}:{}),domain,agentId,name:req(b.name),code:req(b.code,80),city:req(location.city),province:location.province,coverage:coverageRows(b.coverage===undefined?old?.data.coverage:b.coverage),phone:req(b.phone,30),address:req(b.address,1000),active:b.active===true};const linked=await serviceRepresentationLinks({db,user:u,operationId:id,now,guard,put},b,old,profile);put(agentId,'as_agent',linked,old);if(!old&&domain==='home'&&trainingContext.getStore())stmts.push(db.prepare("UPDATE flow_entities SET data=json_set(data,'$.activeServiceAgentId',?),revision=revision+1,updated=? WHERE id='training-base'").bind(agentId,now));
 }else if(mode==='tariff'){
 need(u,domain,'manager');if(domain==='home')fail('برای قطعه از پیشنهاد قیمت و تأیید مدیر مالی، و برای اجرت از زمان‌سنجی و مصوبه مدیرعامل استفاده کنید.',409);const old=b.tariffId?await get(req(b.tariffId),'as_tariff'):null;if(old)version(old);if(!['part','labor'].includes(b.kind))fail('نوع تعرفه معتبر نیست.');if(b.kind==='part'){const m=await entity('material:'+req(b.partCode,12),'material');guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',m.id,m.revision);}
 const optionalPrice=(key:string)=>{const v=b[key]===undefined?old?.data[key]:b[key];return v===null||v===undefined||txt(v,18)===''?null:amount(v);};
 const priceRial=optionalPrice('priceRial'),consumerPriceRial=b.kind==='part'?optionalPrice('consumerPriceRial'):null,costRial=optionalPrice('costRial');
 if(b.kind==='part'&&priceRial===null&&consumerPriceRial===null)fail('حداقل قیمت مصرف‌کننده یا قیمت فروش به نماینده لازم است.');
 if(b.kind==='labor'&&priceRial===null)fail('اجرت مصوب نماینده لازم است.');
 put(old?.id||id,'as_tariff',{domain,kind:b.kind,name:req(b.name),partCode:b.kind==='part'?req(b.partCode,12):'',priceRial,consumerPriceRial,costRial,validFrom:date(b.validFrom),active:b.active===true},old);
 }else if(mode==='create'||mode==='office_intake'){
 if(domain==='home'&&u.profileReview?.id==='home-service')fail('نقش مسئول نمایندگی‌ها گزارش نماینده را بررسی می‌کند؛ ثبت گزارش با خود نماینده است.',403);
 if(mode==='office_intake'){need(u,domain,'intake');if(domain!=='home'||isAgent(u)||b.agentId)fail('پذیرش دفتر فقط برای خدمات خانگیِ داخل شرکت است.',403);if(b.confirmed!==true)fail('تأیید تحویل فیزیکی دستگاه لازم است.');}
 need(u,domain,'support','intake','agent');const agentId=isAgent(u)?u.permissions.serviceAgentId||'':txt(b.agentId,200);const assigned=agentId?await agentCheck(agentId):null;const productId=txt(b.productId,200);if(domain==='home'&&assigned)await requireServiceProduct(assigned,productId);const serial=normalizeSerial(req(b.serial,160)),contactDay=past(b.day);const w=await warranty(serial,contactDay);if(domain==='home'&&assigned&&w.productId&&w.productId!==productId)fail('مدل انتخابی با سریال ثبت‌شده دستگاه متفاوت است.',409);guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='as_case' AND json_extract(data,'$.serial')=? AND json_extract(data,'$.state') NOT IN ('closed','resolved','returned'))",serial);
 let driverArrival:any=null;
 if(b.transportReceiptId){const receipt=await driverReceiptAccess(u,req(b.transportReceiptId)),r=receipt.data;if(!canReceiveDriverReceipt(u,domain)||r.domain!==domain||r.state!=='received_office'||r.caseId||r.serial&&r.serial!==serial)fail('رسید باید توسط پذیرش همین حوزه دریافت شده و با سریال پرونده سازگار باشد.',409);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',receipt.id,receipt.revision);driverArrival={day:r.receivedDay||dayAt(),by:r.receivedBy,driverReceiptId:receipt.id};put(receipt.id,'transport_receipt',{...r,caseId:id,state:'linked',history:[...r.history,{mode:'create_case',caseId:id,actor:u.userId,at:now}]},receipt);}
 const officeIntake=mode==='office_intake'?{day:contactDay,hours:txt(b.hours,30),deliverer:req(b.deliverer),...intakeContact(b),accessories:req(b.accessories),appearance:req(b.appearance),by:u.name,actor:u.userId,at:now}:null;if(officeIntake?.hours&&!/^\d+(\.\d{1,2})?$/.test(officeIntake.hours))fail('ساعت کارکرد معتبر نیست.');
 put(id,'as_case',{...(officeIntake?{officeReception:true,intake:officeIntake}:{}),...(driverArrival?{physicalArrival:driverArrival,transportReceiptId:txt(b.transportReceiptId,200)}:{}),domain,agentId,serial,productId:officeIntake?w.productId||productId:productId,model:officeIntake?w.model||txt(b.model):txt(b.model)||w.model,customer:req(b.customer),phone:req(b.phone,30),city:txt(b.city),province:serviceProvince(b.province),complaint:req(b.complaint),contactDay,warranty:w,state:officeIntake?'received':'contact',lines:[],laborLines:[],customerTotal:'0',history:[{mode,by:u.name,actor:u.userId,at:now,fromState:null,toState:officeIntake?'received':'contact',notes:txt(b.complaint)}]});
 }else if(mode==='office_stock'){
 need(u,domain,'inventory');const q=qty(b.quantity),batch=req(b.batchId),data=await takeRaw(batch,q,txt(b.location,100));entry(batch,warehouse('office',domain),q);stmts.push(db.prepare('INSERT INTO service_lots(id,owner,domain,batch_id,quantity,unit_rial,created) VALUES(?,?,?,?,?,?,?)').bind(id,'office',domain,batch,q,amount(b.costRial),now));
 }else if(mode==='order'){
 need(u,domain,'coordinator','agent');const agentId=isAgent(u)?u.permissions.serviceAgentId||'':req(b.agentId);const creditAgent=await agentCheck(agentId);const caseId=txt(b.caseId,200);if(caseId){const c=await get(caseId,'as_case');if(c.data.agentId!==agentId)fail('نماینده پرونده با سفارش متفاوت است.');}
 const rows=array(b.lines);if(!rows.length||!unique(rows.map(x=>x.tariffId)))fail('ردیف‌های سفارش خالی یا تکراری‌اند.');let sum=BigInt(0);const lines=[];for(const r of rows){const t=await entity(req(r.tariffId),'as_tariff');if(t.data.domain!==domain||t.data.kind!=='part'||!t.data.active||t.data.validFrom>today||!hasRepresentativePrice(t))fail('تعرفهٔ معتبر فروش قطعه به نماینده لازم است؛ قیمت مصرف‌کننده برای سفارش نماینده نیست.');guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',t.id,t.revision);if(domain==='home'){if(r.expectedTariffRevision!==undefined&&r.expectedTariffRevision!==t.revision)fail('قیمت قطعه تغییر کرده؛ کالا را دوباره انتخاب کنید.',409);const currentPrice=servicePartTariffGuard(t,t.data.partCode,today,domain,'representative');guard(currentPrice.sql,...currentPrice.args);for(const catalog of await servicePartEntitlement(creditAgent,t.data.partCode))guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',catalog.id,catalog.revision);}const unitRial=representativeTariffValue(t)!,q=qty(r.quantity),cost=total(unitRial,q);sum+=BigInt(cost);lines.push({id:crypto.randomUUID(),partCode:t.data.partCode,name:t.data.name,quantity:q,unitRial,totalRial:cost,prepared:0,received:0,tariffRevision:t.revision});}
 if(domain==='home'){const account=await ledger(agentId),limit=creditAgent.data.creditLimitRial;if(limit===undefined||limit===null)fail('حد اعتبار مصوب نماینده خدمات هنوز تعیین نشده است.',409);if(serviceCreditExposure(account,sum.toString())>BigInt(limit))fail('مبلغ سفارش از اعتبار آزاد نماینده خدمات بیشتر است.',409);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',creditAgent.id,creditAgent.revision);guard('(SELECT COUNT(*) FROM service_ledger WHERE agent_id=?)=?',agentId,account.length);}
 const deadlineBasis=domain==='home'?'warehouse_exit':'order',due=domain==='home'?null:monthsAfter(today,1),ledgerId=book(agentId,'invoice',id,sum.toString(),'0',due,{lines,deadlineBasis});put(id,'as_order',{domain,agentId,caseId,state:'requested',lines,totalRial:sum.toString(),due,deadlineBasis,invoiceId:ledgerId,notes:txt(b.notes),history:[]});
 }else if(['approve_order','prepare'].includes(mode)){
 need(u,domain,mode==='prepare'?'inventory':'coordinator');const o=await get(req(b.orderId),'as_order');version(o);const d=o.data;
 if(mode==='approve_order'){if(d.state!=='requested')fail('درخواست قبلاً بررسی شده.');d.state=b.approved===true?'approved':'rejected';d.decision=req(b.notes);if(d.state==='rejected'){const cr=book(d.agentId,'order_cancel',o.id,'0',d.totalRial,null,{notes:d.decision});const invoice=(await ledger(d.agentId)).find(r=>r.id===d.invoiceId),n=invoice?invoice.remaining:'0';if(BigInt(n)>BigInt(0))stmts.push(db.prepare('INSERT INTO service_offsets(id,debit_id,credit_id,amount,created,actor) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),d.invoiceId,cr,n,now,u.userId));}}
 else{if(d.state!=='approved')fail('درخواست تأییدشده لازم است.');const allocations=array(b.allocations);if(!allocations.length)fail('قطعات بسته را انتخاب کنید.');const rows=[];for(const a of allocations){const l=d.lines.find((l:any)=>l.id===a.lineId);if(!l)fail('ردیف سفارش معتبر نیست.');const q=qty(a.quantity);if(l.prepared+q>l.quantity)fail('بیش از مانده سفارش است.');const batch=req(a.batchId),raw=await takeRaw(batch,q,txt(a.location,100));if(raw.partCode!==l.partCode)fail('بچ با قطعه سفارش متفاوت است.');l.prepared+=q;entry(batch,'service:transit:'+id,q);rows.push({lineId:l.id,batchId:batch,partCode:l.partCode,quantity:q,unitRial:l.unitRial});}put(id,'as_shipment',{domain,agentId:d.agentId,orderId:o.id,state:'prepared',lines:rows,history:[],notes:txt(b.notes)});}
 put(o.id,'as_order',d,o);
 }else if(['ship','receive'].includes(mode)){
 const s=await get(req(b.shipmentId),'as_shipment');version(s);if(s.data.transportId)fail('این محموله در تدارکات مدیریت می‌شود؛ دریافت و بارنامه را در مأموریت حمل ثبت کنید.');const d=s.data,o=await get(d.orderId,'as_order');
 if(mode==='ship'){need(u,domain,'logistics');if(d.state!=='prepared')fail('بسته آماده نیست.');d.state='shipped';d.tracking=req(b.tracking,500);d.carrier=req(b.carrier);d.eta=date(b.eta);d.exitDay=domain==='home'?past(b.day):b.day?past(b.day):today;if(d.exitDay<s.created.slice(0,10))fail('خروج قبل از آماده‌سازی نیست.');d.shippedAt=now;}
 else{need(u,domain,'agent','coordinator');if(d.state!=='shipped'||b.confirmedReceived!==true)fail('دریافت تمام اقلام همین بسته باید تأیید شود.');d.state='received';d.receivedAt=now;d.receivedBy=u.userId;for(const [i,l] of d.lines.entries()){entry(l.batchId,'service:transit:'+s.id,-l.quantity);entry(l.batchId,warehouse(d.agentId,domain),l.quantity);stmts.push(db.prepare('INSERT INTO service_lots(id,owner,domain,batch_id,order_id,line_id,quantity,unit_rial,created) VALUES(?,?,?,?,?,?,?,?,?)').bind(s.id+':'+i,d.agentId,domain,l.batchId,o.id,l.lineId,l.quantity,l.unitRial,now));o.data.lines.find((x:any)=>x.id===l.lineId).received+=l.quantity;}if(o.data.lines.every((l:any)=>l.received===l.quantity))o.data.state='received';put(o.id,'as_order',o.data,o);}
 d.history.push({mode,at:now,actor:u.userId,notes:req(b.notes)});put(s.id,'as_shipment',d,s);
 }else if(['return_send','return_receive','return_review','credit'].includes(mode)){
 const c=await get(req(b.claimId),'as_claim');version(c);const d=c.data;
 if(d.returnParcelId&&['return_send','return_receive'].includes(mode))fail('ارسال و دریافت این داغی از پروندهٔ کارتن مربوط ثبت می‌شود.',409);
 if(mode==='return_send'){need(u,domain,'agent','coordinator');if(!['awaiting_return','rejected'].includes(d.state))fail('داغی در مرحله ارسال نیست.');d.state='sent';d.tracking=req(b.tracking,500);d.sentDay=domain==='home'?past(b.day):b.day?past(b.day):today;if(d.sentDay<c.created.slice(0,10))fail('ارسال قبل از ثبت تعمیر نیست.');d.sentAt=now;}
 if(mode==='return_receive'&&d.transportId)fail('دریافت این داغی در مأموریت تدارکات ثبت می‌شود.');
 if(mode==='return_receive'){need(u,domain,...(domain==='home'?['inventory','coordinator']:['inventory']));if(!['sent','awaiting_return'].includes(d.state))fail('داغی قابل دریافت نیست.');d.receivedDay=past(b.day);if(d.receivedDay<dayAt(new Date(c.created))||d.sentDay&&d.receivedDay<d.sentDay)fail('تاریخ دریافت قبل از تعمیر یا ارسال نیست.');d.state='received';d.receivedAt=now;d.receivedBy=u.userId;d.location=req(b.location,100);}
 let repairCase:any=null;
 if(mode==='return_review'){need(u,domain,'coordinator');if(d.state!=='received')fail('ابتدا دریافت داغی ثبت شود.');if(domain==='home'){repairCase=await get(d.caseId,'as_case');if(!repairCase.data.reportSubmittedAt)fail('گزارش کامل تعمیر ابتدا ارسال شود.');}d.state=b.approved===true?'approved':'rejected';d.reviewedAt=now;d.reviewedBy=u.userId;d.review=req(b.notes);if(!b.approved)d.rejectedAt=now;}
 if(mode==='credit'||domain==='home'&&mode==='return_review'&&b.approved){if(mode==='credit')need(u,domain,'finance');if(d.state!=='approved')fail('داغی تأییدشده لازم است.');const cr=book(d.agentId,'return_credit',c.id,'0',d.amountRial,null,{caseId:d.caseId,orderId:d.orderId,receivedDay:d.receivedDay,late:d.receivedDay>d.due}),rows=await ledger(d.agentId),invoice=rows.find(r=>r.kind==='invoice'&&r.source_id===d.orderId),n=invoice?BigInt(invoice.remaining)<BigInt(d.amountRial)?BigInt(invoice.remaining):BigInt(d.amountRial):BigInt(0);guard('(SELECT COUNT(*) FROM service_offsets WHERE debit_id=?)=?',invoice?.id||'',invoice?(await db.prepare('SELECT COUNT(*) n FROM service_offsets WHERE debit_id=?').bind(invoice.id).first<any>()).n:0);if(n>BigInt(0))stmts.push(db.prepare('INSERT INTO service_offsets(id,debit_id,credit_id,amount,created,actor) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),invoice.id,cr,n.toString(),now,u.userId));d.state='credited';d.creditId=cr;d.creditedAt=now;
 if(repairCase&&!repairCase.data.laborApproved){const siblings=(await list('as_claim')).filter(r=>r.data.caseId===d.caseId&&r.id!==c.id);for(const s of siblings)guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',s.id,s.revision);if(siblings.every(s=>s.data.state==='credited')){const n=repairCase.data.laborLines.filter((l:any)=>l.covered).reduce((n:bigint,l:any)=>n+BigInt(l.companyRial),BigInt(0));if(n>BigInt(0))book(d.agentId,'labor_credit',repairCase.id,'0',n.toString(),null,{serial:d.serial,lines:repairCase.data.laborLines,notes:req(b.notes)});repairCase.data.laborApproved={amountRial:n.toString(),by:u.userId,at:now};if(repairCase.data.state==='delivered'&&repairCase.data.confirmation?.result==='confirmed')repairCase.data.state='closed';put(repairCase.id,'as_case',repairCase.data,repairCase);}}
 }
 if(mode==='return_review'&&d.returnParcelId){const parcel=await get(d.returnParcelId,'as_return_parcel'),box=parcel.data.cartons.find((box:any)=>box.items.some((item:any)=>item.claimId===c.id));if(!box?.receivedClaimIds?.includes(c.id))fail('دریافت این ردیف در کارتن مربوط ثبت نشده است.',409);const item=box.items.find((item:any)=>item.claimId===c.id);item.review={approved:b.approved,state:d.state,notes:d.review,at:now,by:u.userId};put(parcel.id,parcel.type,parcel.data,parcel);if(!b.approved){d.priorReturnParcelId=d.returnParcelId;delete d.returnParcelId;}}
 d.history=[...(d.history||[]),{mode,at:now,actor:u.userId,notes:req(b.notes)}];put(c.id,'as_claim',d,c);
 }else if(['payment','offset'].includes(mode)){
 need(u,domain,'finance');const agentId=req(b.agentId);await agentCheck(agentId);const n=amount(b.amountRial);if(BigInt(n)<=BigInt(0))fail('مبلغ مثبت لازم است.');
 if(mode==='payment'){if(!['received','paid'].includes(b.direction))fail('جهت پرداخت معتبر نیست.');book(agentId,b.direction==='received'?'payment_received':'payment_paid',id,b.direction==='paid'?n:'0',b.direction==='received'?n:'0',null,{reference:req(b.reference,500),day:past(b.day),notes:req(b.notes)});}
 else{const rows=await ledger(agentId),debit=rows.find(r=>r.id===b.debitId),credit=rows.find(r=>r.id===b.creditId);if(!debit||!credit||BigInt(debit.debit)<=BigInt(0)||BigInt(credit.credit)<=BigInt(0)||BigInt(n)>BigInt(debit.remaining)||BigInt(n)>BigInt(credit.remaining))fail('ردیف یا مانده قابل تهاتر معتبر نیست.');stmts.push(db.prepare('INSERT INTO service_offsets(id,debit_id,credit_id,amount,created,actor) VALUES(?,?,?,?,?,?)').bind(id,debit.id,credit.id,n,now,u.userId));}
 }else{
 const c=await get(req(b.caseId),'as_case');version(c);const d=c.data,previousState=d.state,owner=d.agentId||'office';const workPerson=domain==='home'&&!d.agentId&&['diagnose','repair','test','worklog'].includes(mode)?await serviceWorkPerformer(u,b):null;if(workPerson?.member)guard("EXISTS(SELECT 1 FROM app_members WHERE id=? AND status='active' AND revision=?)",workPerson.member.id,workPerson.member.revision);const history=(notes:string)=>d.history.push({mode,at:now,actor:u.userId,by:u.name,fromState:previousState,toState:d.state,notes});
 if(mode==='contact'){need(u,domain,'support','agent');if(!['contact','followup','referred'].includes(d.state))fail('پرونده از مرحله تماس گذشته است.');if(!['resolved','followup','referred'].includes(b.result))fail('نتیجه تماس معتبر نیست.');d.state=b.result;d.guidance=req(b.notes);d.nextDue=date(b.nextDue||today);}
 else if(['office_parts_request','office_repair_invoice','office_repair_payment'].includes(mode)){
  if(!officeRepairCase(d)||isAgent(u))fail('این عملیات ویژه تعمیرات داخل شرکت است.',403);
  if(mode==='office_parts_request'){
   need(u,domain,'support','technician','coordinator');
   await requestOfficeRepairParts(c.id,d,id,u,now,today);
  }else if(mode==='office_repair_invoice'){
   need(u,domain,'support','finance');
   d.repairInvoice=issueRepairInvoice(d,id,now,u.userId);
   stmts.push(...repairAccounting(db,c.id,c.revision+1,d,u.userId));
  }else{
   need(u,domain,'support','finance');
   if(!d.repairInvoice)fail('ابتدا صورت‌حساب تعمیر را صادر کنید.',409);
   if(!['tested','delivered','closed'].includes(d.state))fail('ثبت وجه پس از تأیید آخرین آزمون دستگاه ممکن است.',409);
   const paymentAmount=amount(b.amountRial),value=BigInt(paymentAmount),day=past(b.day),reference=req(b.reference,200),method=req(b.method,30);
   const payments=d.repairPayments||[],balance=repairPaymentBalance(d);
   if(value<=BigInt(0)||value>BigInt(balance.remainingRial))fail('مبلغ پرداخت باید مثبت و در محدوده مانده صورت‌حساب باشد.',409);
   if(day<d.intake.day||!Object.hasOwn(repairPaymentMethods,method))fail('تاریخ یا روش پرداخت معتبر نیست.');
   if(payments.some((payment:any)=>payment.reference===reference))fail('این مرجع پرداخت قبلاً برای همین تعمیر ثبت شده است.',409);
   const payment={id,amountRial:paymentAmount,day,reference,method,at:now,actor:u.userId,remainingRial:(BigInt(balance.remainingRial)-value).toString()};
   d.repairPayments=[...payments,payment];
   stmts.push(...repairAccounting(db,c.id,c.revision+1,d,u.userId,payment));
  }
 }
 else if(mode==='intake'){need(u,domain,'intake','agent');if(!['contact','referred','followup'].includes(d.state))fail('پذیرش قبلاً ثبت شده است.');const day=past(b.day);if(day<d.contactDay)fail('تاریخ پذیرش قبل از تماس است.');d.state='received';d.intake={day,hours:txt(b.hours,30),deliverer:req(b.deliverer),...intakeContact(b),accessories:req(b.accessories),appearance:req(b.appearance),by:u.name,at:now};if(d.intake.hours&&!/^\d+(\.\d{1,2})?$/.test(d.intake.hours))fail('ساعت کارکرد عدد نامنفی یا خالی باشد.');d.warranty=await warranty(d.serial,day);}
 else if(mode==='diagnose'){
 need(u,domain,'technician','agent');
 if(!['received','diagnosed','approved'].includes(d.state)||d.repairs?.length)fail('پرونده قابل عیب‌یابی مجدد نیست.');
 const lines=[],known=await lineage(d.serial),used:Record<string,number>={},tariffs=await list('as_tariff');
 const office=domain==='home'&&!d.agentId,deriveLabor=office&&b.deriveLabor===true;
 const currentLabor=domain==='home'?currentServiceLabor(tariffs,today,domain):[];
 const linkedLabor=new Map<string,{tariffId:string;covered:boolean}>();
 let sum=BigInt(0);
 for(const r of array(b.lines)){
  const m=await entity('material:'+req(r.partCode,12),'material');
  const consumable=office&&m.data.serviceConsumable===true,withoutLabor=office&&m.data.serviceWithoutLabor===true,coverage=consumable?'paid':r.coverage;
  if(office)guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',m.id,m.revision);
  const q=qty(r.quantity),tariff=coverage==='paid'?selectConsumerPartTariff(tariffs,m.data.code,today,domain):null;
  if(office&&coverage==='paid'&&!tariff)fail('تعرفهٔ مصرف‌کننده برای «'+m.data.name+'» تعریف نشده است.',409);
  const priceSnapshot=consumerPriceSnapshot(deriveLabor||consumable?{coverage}:r,tariff);
  if(coverage==='paid'){const check=servicePartTariffGuard(tariff,m.data.code,today,domain,'consumer');guard(check.sql,...check.args);}
  if((deriveLabor||consumable)&&!withoutLabor){
   const matches=currentLabor.filter(t=>t.data.partCode===m.data.code);
   if(!matches.length)fail('اجرت مصوب مرتبط با «'+m.data.name+'» را در تعریف کار و زمان‌سنجی ثبت کنید.',409);
   for(const t of matches){
    const previous=linkedLabor.get(t.id);
    linkedLabor.set(t.id,{tariffId:t.id,covered:coverage!=='paid'&&(previous?.covered??true)});
   }
  }
  sum+=BigInt(total(priceSnapshot.customerUnitRial,q));
  const trace=automaticRemovedPart(known,r.partCode,q,d.intake.day,used),oldBatch=trace.oldBatchId;
  if(oldBatch)used[oldBatch]=(used[oldBatch]||0)+q;
  if(coverage==='part_warranty'&&!trace.partWarranty)fail('سابقه معتبر و یکتای گارانتی شش‌ماهه برای این قطعه پیدا نشد؛ پوشش باید توسط مسئول خدمات بررسی شود.');
  lines.push({id:crypto.randomUUID(),partCode:m.data.code,name:m.data.name,unit:m.data.unit,quantity:q,...priceSnapshot,coverage,
   ...(consumable?{serviceConsumable:true}:{}),...(withoutLabor?{withoutLabor:true}:{}),oldBatchId:oldBatch,unknownReason:trace.unknownReason,traceStatus:trace.traceStatus,
   fault:req(r.fault),cause:consumable?'usage':req(r.cause),coverageReason:consumable?'قطعهٔ مصرفی؛ قطعه و اجرت خارج از گارانتی':req(r.coverageReason)});
 }
 const installed=await lineage(d.serial),removed:Record<string,number>={};for(const l of lines){if(l.oldBatchId){removed[l.oldBatchId]=(removed[l.oldBatchId]||0)+l.quantity;if(removed[l.oldBatchId]>installed.filter(a=>a.batchId===l.oldBatchId).reduce((n,a)=>n+a.quantity,0))fail('مجموع قطعات خارج‌شده از موجودی نصب‌شده بیشتر است.');}}
 const laborInput=deriveLabor&&lines.length?[...linkedLabor.values()]:[
  ...array(b.laborLines).filter(r=>!linkedLabor.has(r.tariffId)),...linkedLabor.values()
 ];
 const laborLines=[];
 for(const r of array(laborInput)){
  const t=await entity(req(r.tariffId),'as_tariff');
  if(t.data.kind!=='labor'||!t.data.active||t.data.domain!==domain||t.data.validFrom>today)fail('تعرفه خدمت معتبر نیست.');
  if(office&&t.data.partCode&&lines.some(line=>line.partCode===t.data.partCode&&line.withoutLabor))fail('این قطعه اجرت مستقل ندارد.');
  let price:string;
  if(domain==='home'){
   if(!currentLabor.some(x=>x.id===t.id)||!t.data.formula)fail('اجرت باید از مرجع زمان‌سنجی و آخرین مصوبه مدیرعامل انتخاب شود.',409);
   price=r.covered===true?'0':amount(t.data.consumerPriceRial);
   if(r.customerRial!==undefined&&amount(r.customerRial)!==price)fail('اجرت مشتری تغییر کرده؛ تعرفه مصوب را تازه کنید.',409);
   guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',t.data.policyId,t.data.policyRevision);
   const w=await entity(t.data.workId,'as_service_work');
   if(linkedLabor.has(t.id)&&(!w.data.active||w.data.partCode!==t.data.partCode||w.data.state!=='published'||w.data.published?.tariffId!==t.id))fail('تعرفهٔ عملیات مرتبط تغییر کرده و باید دوباره تصویب شود.',409);
   guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',w.id,w.revision);
  }else price=amount(r.customerRial);
  guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',t.id,t.revision);
  if(r.covered===true&&price!=='0')fail('اجرت گارانتی از مشتری دریافت نمی‌شود.');
  sum+=BigInt(price);
  laborLines.push({tariffId:t.id,name:t.data.name,partCode:t.data.partCode||'',companyRial:t.data.priceRial,customerRial:price,covered:r.covered===true,tariffRevision:t.revision,...(t.data.formula?{formula:t.data.formula,policyId:t.data.policyId,policyRevision:t.data.policyRevision,workId:t.data.workId}: {})});
 }
 const pendingReview=d.repairReview?.pending===true;
 if(!lines.length&&!laborLines.length&&!(pendingReview&&d.repairReview.parts.every((part:any)=>part.quantity===0)&&!d.repairReview.extras.length))fail('حداقل یک قطعه یا خدمت لازم است.');
 if(pendingReview){
  const reported=new Map<string,number>(),proposed=new Map<string,number>();
  for(const part of [...d.repairReview.parts,...d.repairReview.extras])if(part.quantity>0)reported.set(part.partCode,(reported.get(part.partCode)||0)+part.quantity);
  for(const line of lines)proposed.set(line.partCode,(proposed.get(line.partCode)||0)+line.quantity);
  if(reported.size!==proposed.size||[...reported].some(([code,quantity])=>proposed.get(code)!==quantity))fail('قطعات برآورد اصلاحی باید با مصرف واقعی گزارش‌شده تطبیق داشته باشند.',409);
  d.repairReview={...d.repairReview,pending:false,revisedEstimateVersion:(d.estimateVersion||0)+1};
 }
 if(!unique(laborLines.map(l=>l.tariffId)))fail('خدمت تکراری است.');d.estimates=[...(d.estimates||[]),...(d.estimateVersion?[{version:d.estimateVersion,lines:d.lines,laborLines:d.laborLines,total:d.customerTotal,authorization:d.authorization,consent:d.consent,at:now}]:[])];d.diagnosis=req(b.notes);d.lines=lines;d.laborLines=laborLines;d.customerTotal=sum.toString();d.estimateVersion=(d.estimateVersion||0)+1;d.authorization=null;d.consent=null;archiveOfficePartsRequest(d);d.state='diagnosed';stmts.push(db.prepare('DELETE FROM service_reservations WHERE case_id=?').bind(c.id));}
 else if(mode==='authorize'){need(u,domain,'coordinator');if(d.state!=='diagnosed')fail('پرونده در انتظار بررسی نیست.');const covered=d.lines.some((l:any)=>l.coverage!=='paid')||d.laborLines.some((l:any)=>l.covered);if(covered&&d.agentId){const evidence:any=await db.prepare("SELECT COUNT(*) n FROM service_files WHERE case_id=? AND purpose='before' AND (mime LIKE 'image/%' OR mime LIKE 'video/%')").bind(c.id).first();if(!evidence.n)fail('عکس یا فیلم قبل از تعمیر با سریال و ایراد لازم است.');}
 if((d.lines.some((l:any)=>l.coverage==='warranty')||d.laborLines.some((l:any)=>l.covered))&&d.warranty.state!=='active'&&!txt(b.exceptionReason))fail('گارانتی زمانی فعال نیست یا سابقه نامشخص است؛ دلیل بررسی پوشش قطعه یا استثنا لازم است.');d.authorization={approved:b.approved===true,notes:req(b.notes),exceptionReason:txt(b.exceptionReason),by:u.userId,at:now,version:d.estimateVersion};if(!d.authorization.approved)fail('برای اصلاح یا رد پوشش، عیب‌یابی و برآورد را اصلاح کنید.');if(d.consent?.approved===true||d.customerTotal==='0'&&!officeRepairCase(d))d.state='approved';}
 else if(mode==='consent'){need(u,domain,'support','agent');if(!['diagnosed','approved'].includes(d.state))fail('برآورد قابل تأیید نیست.');d.consent={approved:b.approved===true,person:req(b.person),method:req(b.method),notes:req(b.notes),at:now,by:u.userId,version:d.estimateVersion,amountRial:d.customerTotal};if(!b.approved){archiveOfficePartsRequest(d);d.state=officeRepairCase(d)&&d.repairReview?'diagnosed':'declined';stmts.push(db.prepare('DELETE FROM service_reservations WHERE case_id=?').bind(c.id));}else if(d.authorization?.approved)d.state='approved';}
 else if(mode==='reserve'){
 need(u,domain,'technician','agent');if(d.state!=='approved')fail('ابتدا مجوز و تأیید هزینه تکمیل شود.');
 const allocations=array(b.allocations,80);if(!unique(allocations.map(a=>a.lineId+':'+a.lotId)))fail('تخصیص تکراری است.');
 const sums:Record<string,number>={},lotSums:Record<string,number>={};stmts.push(db.prepare('DELETE FROM service_reservations WHERE case_id=?').bind(c.id));
 for(const a of allocations){const l=d.lines.find((l:any)=>l.id===a.lineId),q=qty(a.quantity),lot:any=await db.prepare('SELECT l.*,r.payload FROM service_lots l JOIN records r ON r.id=l.batch_id WHERE l.id=?').bind(req(a.lotId)).first();
 if(!l||!lot||lot.owner!==owner||lot.domain!==domain)fail('قطعه یا موجودی متعلق به این مرکز نیست.');const r=JSON.parse(lot.payload);if(r.partCode!==l.partCode||r.unit!==l.unit||r.status!=='تأیید'||r.expiry&&r.expiry<today)fail('بچ قابل مصرف نیست.');
 sums[l.id]=(sums[l.id]||0)+q;lotSums[lot.id]=(lotSums[lot.id]||0)+q;
 const held:any=await db.prepare('SELECT COALESCE(SUM(quantity),0) n FROM service_reservations WHERE lot_id=? AND case_id<>?').bind(lot.id,c.id).first();if(lotSums[lot.id]>lot.quantity-held.n)fail('موجودی آزاد کافی نیست.',409);
 stmts.push(db.prepare('INSERT INTO service_reservations(id,case_id,line_id,lot_id,quantity) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),c.id,l.id,lot.id,q));}
 if(d.lines.some((l:any)=>sums[l.id]!==l.quantity))fail('تعداد تخصیص هر قطعه با برآورد منطبق نیست.');}
 else if(mode==='repair'){
 need(u,domain,'technician','agent');if(d.state!=='approved')fail('مجوز تعمیر و تأیید هزینه لازم است.');
 let repairNotes=txt(b.notes,4000);
 if(officeRepairCase(d)){
  if(!d.authorization?.approved||!d.consent?.approved||d.authorization.version!==d.estimateVersion||d.consent.version!==d.estimateVersion)fail('نسخهٔ جاری برآورد باید مجوز خدمات و تأیید مشتری داشته باشد.',409);
  if(b.confirmed!==true||!b.repairResult||typeof b.repairResult!=='object')fail('مصرف واقعی قطعات و ثبت نتیجهٔ تعمیر را تأیید کنید.');
  const input=array(b.repairResult.parts,80),extraInput=array(b.repairResult.extras,40);
  if(input.length!==d.lines.length||!unique(input.map(part=>part?.lineId)))fail('مصرف هر ردیف برآورد را دقیقاً یک‌بار تأیید یا رد کنید.');
  const parts=input.map(part=>{
   const line=d.lines.find((line:any)=>line.id===part?.lineId);
   if(!line||typeof part.used!=='boolean')fail('وضعیت مصرف قطعهٔ برآوردشده معتبر نیست.');
   if(!part.used&&part.quantity!==undefined&&part.quantity!=='0')fail('مقدار قطعهٔ مصرف‌نشده باید صفر باشد.');
   return {lineId:line.id,partCode:line.partCode,name:line.name,estimatedQuantity:line.quantity,quantity:part.used?qty(part.quantity):0};
  });
  const extras:{partCode:string;name:string;quantity:number}[]=[];
  for(const part of extraInput){
   const code=req(part?.partCode,12);
   if(d.lines.some((line:any)=>line.partCode===code)||extras.some(line=>line.partCode===code))fail('قطعهٔ تکراری است. تعداد واقعی را در همان ردیف ثبت کنید.');
   const material=await entity('material:'+code,'material');
   guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='material' AND revision=?)",material.id,material.revision);
   extras.push({partCode:code,name:material.data.name,quantity:qty(part.quantity)});
  }
  reviewRequired=extras.length>0||parts.some(part=>part.quantity!==part.estimatedQuantity);
  const work=repairSystemWork(d.laborLines,await list('as_tariff'));
  if(!reviewRequired&&!repairNotes&&work.some(item=>!item.partCode))fail('شرح کار انجام‌شدهٔ بدون قطعه را ثبت کنید.');
  const completed=work.filter(item=>item.partCode?parts.some(part=>part.partCode===item.partCode&&part.quantity>0):!!repairNotes);
  repairNotes=repairNotes||(completed.length?completed.map(work=>work.name).join('، '):'');
  if(!repairNotes&&!reviewRequired)fail('شرح کار انجام‌شده را ثبت کنید.');
  const report={parts,extras,completed,notes:repairNotes,estimateVersion:d.estimateVersion,at:now,by:u.userId};
  if(reviewRequired){archiveOfficePartsRequest(d);d.repairReview={...report,pending:true};d.state='received';}
  else d.repairResult=report;
 }
 if(!reviewRequired){
 const res=(await db.prepare('SELECT s.*,l.batch_id,l.owner,l.unit_rial,l.order_id,l.line_id AS invoice_line FROM service_reservations s JOIN service_lots l ON l.id=s.lot_id WHERE s.case_id=?').bind(c.id).all()).results as any[];if(d.lines.some((l:any)=>res.filter(a=>a.line_id===l.id).reduce((n,a)=>n+a.quantity,0)!==l.quantity))fail('ابتدا قطعات مصرفی را رزرو کنید.');d.repairs=[];const priorClaims=await list('as_claim'),claimTotals:Record<string,bigint>={};guard("(SELECT COUNT(*) FROM flow_entities WHERE type='as_claim')=?",priorClaims.length);for(const a of res){const l=d.lines.find((l:any)=>l.id===a.line_id);const batch:any=await db.prepare("SELECT payload FROM records WHERE id=? AND kind='batch'").bind(a.batch_id).first();const p=batch?JSON.parse(batch.payload):null;if(a.owner!==owner||!p||p.partCode!==l.partCode||p.status!=='تأیید'||p.expiry&&p.expiry<today)fail('بچ رزروشده دیگر قابل مصرف نیست؛ تخصیص را اصلاح کنید.');guard('EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)',a.batch_id,batch.payload);stmts.push(db.prepare('UPDATE service_lots SET quantity=quantity-? WHERE id=?').bind(a.quantity,a.lot_id));entry(a.batch_id,warehouse(owner,domain),-a.quantity);const replacement={lineId:l.id,name:l.name,partCode:l.partCode,batchId:a.batch_id,oldBatchId:l.oldBatchId,quantity:a.quantity,costRial:total(a.unit_rial,a.quantity),coverage:l.coverage,lotId:a.lot_id};d.repairs.push(replacement);
 if(d.agentId&&l.coverage!=='paid'){if(!a.order_id)fail('برای جبران گارانتی، قطعه باید از فاکتور شرکت قابل رهگیری باشد.');const o=await entity(a.order_id,'as_order'),invoiceLine=o.data.lines.find((l:any)=>l.id===a.invoice_line);if(!invoiceLine||o.data.agentId!==d.agentId)fail('ردیف فاکتور قطعه منطبق نیست.');const ck=o.id+':'+a.invoice_line;const prior=claimTotals[ck]??priorClaims.filter(c=>c.data.orderId===o.id&&c.data.invoiceLineId===a.invoice_line).reduce((n,c)=>n+BigInt(c.data.amountRial),BigInt(0)),left=BigInt(invoiceLine.totalRial)-prior,price=BigInt(total(a.unit_rial,a.quantity)),claimAmount=price<left?price:left;if(claimAmount<BigInt(0))fail('مانده قابل جبران فاکتور معتبر نیست.');claimTotals[ck]=prior+claimAmount;put(crypto.randomUUID(),'as_claim',{domain,agentId:d.agentId,caseId:c.id,serial:d.serial,orderId:o.id,invoiceLineId:a.invoice_line,partCode:l.partCode,oldBatchId:l.oldBatchId,quantity:a.quantity,amountRial:claimAmount.toString(),sourceLotId:a.lot_id,shipmentId:a.lot_id.split(':')[0],due:o.data.deadlineBasis==='warehouse_exit'?await (async()=>{const shipment=await entity(a.lot_id.split(':')[0],'as_shipment');if(!shipment.data.exitDay)fail('تاریخ خروج قطعه از انبار مشخص نیست.');return monthsAfter(shipment.data.exitDay,1);})():o.data.due,state:'awaiting_return',history:[]});}
 if(d.warranty.deviceId){stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'service',?,?)").bind(crypto.randomUUID(),JSON.stringify({device:d.warranty.deviceId,batch:l.oldBatchId,replacement:a.batch_id,quantity:String(a.quantity/1000),date:today,complaint:d.complaint,diagnosis:d.diagnosis+' · '+l.fault,notes:req(repairNotes,4000),operator:workPerson?.performerName||u.name,performedBy:workPerson?.performerId||u.userId,recordedBy:u.userId,recordedByName:u.name,hours:d.intake.hours,status:'تعمیرشده',serviceCase:c.id,cause:l.cause}),now));}}
 stmts.push(db.prepare('DELETE FROM service_reservations WHERE case_id=?').bind(c.id));if(d.officePartsRequest?.state==='pending'||d.officePartsRequest?.state==='partial')archiveOfficePartsRequest(d);
 d.state='repaired';d.repairedAt=now;d.repairedBy=u.userId;d.repairedByName=u.name;d.repairNotes=req(repairNotes,4000);d.internalPartsCost=d.repairs.reduce((n:bigint,a:any)=>n+BigInt(a.costRial),BigInt(0)).toString();
 }
 }
 else if(mode==='test'){need(u,domain,'technician','agent');if(!['repaired','tested'].includes(d.state))fail('ابتدا تعمیر ثبت شود.');const tests=array(b.tests);if(!tests.length)fail('نتایج آزمون را وارد کنید.');const results=tests.map(t=>({name:req(t.name),value:req(t.value),min:txt(t.min,50),max:txt(t.max,50),unit:txt(t.unit,30),passed:t.passed===true}));for(const t of results){if(t.min!==''||t.max!==''){const v=Number(t.value),lo=t.min===''?-Infinity:Number(t.min),hi=t.max===''?Infinity:Number(t.max);if(!Number.isFinite(v)||Number.isNaN(lo)||Number.isNaN(hi)||lo>hi)fail('بازه یا مقدار آزمون معتبر نیست.');if((v<lo||v>hi)&&t.passed)fail('آزمون خارج از بازه قابل تأیید نیست.');}}const pass=results.every(t=>t.passed);d.tests=[...(d.tests||[]),{at:now,by:u.userId,results,pass,notes:req(b.notes)}];d.state=pass?'tested':'repaired';}
 else if(mode==='return_unrepaired'){need(u,domain,'intake','agent');if(d.state!=='declined'||d.repairedAt)fail('فقط دستگاه با انصراف مشتری و بدون تعمیر قابل عودت است.');if(d.officeReception&&(b.physicallyDelivered!==true||b.accessoriesConfirmed!==true))fail('تحویل واقعی دستگاه و تطبیق لوازم همراه را تأیید کنید.');const day=past(b.day);if(day<d.intake.day)fail('عودت قبل از پذیرش نیست.');d.returnedDay=day;d.returnedAt=now;d.returnedTo=req(b.person);d.returnReference=req(b.reference);d.returnNotes=req(b.notes);d.state='returned';}
 else if(mode==='deliver'){need(u,domain,'intake','agent');if(d.state!=='tested')fail('تست نهایی تأیید نشده است.');if(d.officeReception&&(b.physicallyDelivered!==true||b.accessoriesConfirmed!==true))fail('تحویل واقعی دستگاه و تطبیق لوازم همراه را تأیید کنید.');const day=past(b.day);if(day<dayAt(new Date(d.repairedAt)))fail('تحویل قبل از تعمیر نیست.');d.deliveredDay=day;d.deliveredAt=now;d.deliveredTo=req(b.person);d.deliveredBy=u.userId;d.deliveryReference=req(b.reference);d.state='delivered';d.partWarrantyEnd=monthsAfter(day,6);}
 else if(mode==='confirm'){need(u,domain,'support');if(!['delivered','closed'].includes(d.state)||domain!=='home'&&d.laborApproved)fail('پرونده قابل ثبت تأیید مشتری نیست.');if(!['confirmed','no_answer','problem'].includes(b.result))fail('نتیجه تماس معتبر نیست.');const rating=Number(b.rating);if(!Number.isInteger(rating)||rating<0||rating>5)fail('امتیاز صفر (نامشخص) تا پنج است.');d.confirmation={result:b.result,person:req(b.person),notes:req(b.notes),paidRial:d.repairInvoice?repairPaymentBalance(d).paidRial:amount(b.paidRial),rating,by:u.userId,at:now};if(d.customerTotal==='0'&&d.confirmation.paidRial!=='0'&&b.result==='confirmed')fail('دریافت وجه برای پرونده تمام‌گارانتی باید ابتدا بررسی شود.');if((!d.agentId||domain==='home'&&d.laborApproved)&&b.result==='confirmed')d.state='closed';}
 else if(mode==='report_submit'){need(u,domain,'agent','coordinator');if(domain!=='home'||!d.agentId||!d.repairedAt||d.reportSubmittedAt)fail('گزارش قابل ارسال نیست.');req(d.serial);req(d.customer);const reportPhone=String(d.phone).replace(/[۰-۹]/g,x=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(x))).replace(/[٠-٩]/g,x=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(x))).replace(/[\s()-]/g,'');if(!/^\+?\d{8,15}$/.test(reportPhone))fail('شماره تماس معتبر مشتری لازم است.');d.phone=reportPhone;if(!d.intake?.day||!d.complaint)fail('تاریخ پذیرش و علائم دستگاه لازم است.');const covered=d.lines.some((l:any)=>l.coverage!=='paid')||d.laborLines.some((l:any)=>l.covered);if(covered){for(const purpose of ['before','after']){const f:any=await db.prepare("SELECT COUNT(*) n FROM service_files WHERE case_id=? AND purpose=? AND (mime LIKE 'image/%' OR mime LIKE 'video/%')").bind(c.id,purpose).first();if(!f.n)fail('عکس یا فیلم قبل و پس از تعمیر برای گزارش گارانتی لازم است.');}}const policy=await collectionPolicy();d.reportSubmittedAt=now;d.returnDispatchDays=policy.dispatchDays;d.companyReviewDays=policy.reviewDays;d.reportNotes=req(b.notes);}
 else if(mode==='labor'){need(u,domain,'coordinator');if(!d.agentId||d.laborApproved)fail('اجرت قابل ثبت نیست.');if(domain==='home'){if(!d.reportSubmittedAt)fail('گزارش کامل تعمیر لازم است.');const claims=(await list('as_claim')).filter(r=>r.data.caseId===c.id);for(const claim of claims){guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',claim.id,claim.revision);if(claim.data.state!=='credited')fail('برگشت و تأیید همه داغی‌های این گزارش لازم است.');}}else if(d.confirmation?.result!=='confirmed')fail('تأیید مشتری لازم است.');const n=d.laborLines.filter((l:any)=>l.covered).reduce((n:bigint,l:any)=>n+BigInt(l.companyRial),BigInt(0));if(n>BigInt(0))book(d.agentId,'labor_credit',c.id,'0',n.toString(),null,{serial:d.serial,lines:d.laborLines,notes:req(b.notes)});d.laborApproved={amountRial:n.toString(),by:u.userId,at:now};if(domain!=='home'||d.state==='delivered'&&d.confirmation?.result==='confirmed')d.state='closed';}
 else if(mode==='worklog'){need(u,domain,'technician');if(domain!=='home'||d.agentId||!['received','diagnosed','approved','repaired','tested'].includes(d.state))fail('ثبت اقدام فقط برای تعمیر باز دفتر مجاز است.');req(b.notes);}
 else if(mode==='followup'){need(u,domain,'support','intake','technician','coordinator','agent');d.nextDue=date(b.nextDue);if(b.ownerId){if(isAgent(u))fail('تغییر مسئول شرکت مجاز نیست.',403);const m:any=await db.prepare("SELECT permissions FROM app_members WHERE id=? AND status='active'").bind(req(b.ownerId)).first();if(!m||!storedAccessPermissions(m.permissions).serviceDomains?.includes(domain)||storedAccessPermissions(m.permissions).serviceAgentId)fail('مسئول معتبر این حوزه را انتخاب کنید.');d.ownerId=b.ownerId;}d.followup=req(b.notes);}
 else fail('عملیات خدمات ناشناخته است.');
 if(domain==='home'&&!d.agentId&&['diagnose','repair','test','worklog'].includes(mode)){const {member,...person}=workPerson!;d.workLog=[...(d.workLog||[]),{operationId:id,mode:reviewRequired?'repair_review':mode,...person,at:now,notes:mode==='repair'?(reviewRequired?d.repairReview.notes||'بازبینی مصرف قطعات':d.repairNotes):req(b.notes),estimateVersion:d.estimateVersion||0,...(reviewRequired?{reportedParts:d.repairReview.parts,extraParts:d.repairReview.extras}:mode==='repair'?{parts:d.repairs.map((r:any)=>({partCode:r.partCode,quantity:r.quantity,batchId:r.batchId})),services:d.repairResult?.completed?.map((work:any)=>({tariffId:work.id,name:work.name}))||d.laborLines.map((l:any)=>({tariffId:l.tariffId,name:l.name}))}:{}),...(mode==='test'?{results:d.tests.at(-1).results,pass:d.tests.at(-1).pass}:{})}];if(mode==='repair'&&!reviewRequired){d.repairedBy=person.performerId;d.repairedByName=person.performerName;}}
 if(d.state!==previousState)d.stageSince=now;history(txt(b.notes));put(c.id,'as_case',d,c);
 }
 await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(id,reviewRequired?'after_sales_repair_review':'after_sales_'+mode,signature,u.userId,now),...checks,...await annualCountMovementStatements(db,id,b,countMovements),...stmts,...holdChecks(db,id,touched),db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,target,'after_sales_'+mode,signature,now)]);
 if(mode==='report_submit')await recordDailyForm(db,u,dailyWorkFormKey('service',b.caseId),false).catch(()=>{});
 await drainAccountingQueue().catch(()=>{});
 try{await syncServiceTasks()}catch{console.error('Service task projection deferred');}
 return json({saved:true,id:target,automaticAccount,...(reviewRequired?{reviewRequired:true}:{})});
 }catch(e){return accessResponse(e)||json({error:/constraint|SQLITE|D1/i.test(String(e))?'موجودی یا پرونده هم‌زمان تغییر کرده؛ هیچ عملیات ناقصی ثبت نشد.':e instanceof Error?e.message:'ثبت خدمات انجام نشد.'},409)}}

export const GET=withServiceRolePreview(get);
export const POST=withServiceRolePreview(post);
