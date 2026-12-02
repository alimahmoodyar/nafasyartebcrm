import {hospitalFilterType,lineFilterForecast,parseRegistryReadings,registryEquipmentDetails,registryInteger,validateRegistryReadings} from '@/lib/hospital-registry-equipment';
import {hospitalRegistrySpecialist} from '@/lib/hospital-registry-policy';
import {recordDailyForm} from '@/lib/daily-work';
import {dailyWorkFormKey} from '@/lib/daily-work-contract';
import {memberBindings} from '@/lib/member-cartable';
import type {Session} from '@/lib/permissions';
import {googleMapLocationLink,hospitalPoint} from '@/lib/hospital-location';
import {normalizeIranLocation} from '@/lib/iran-locations';
import {hospitalContractFollowup,installationMilestones,warrantyEnd} from '@/lib/hospital-coverage';
import {hospitalPlanList,hospitalServicePlanSnapshot} from '@/lib/hospital-service-plans';
import {hospitalSerialKey} from '@/lib/hospital-service-model';
import {hospitalProjectProductIds,prepareHospitalInstallation} from '@/lib/hospital-installation';
import {productProductionMode} from '@/lib/model';
import {hospitalServiceCatalog,publicHospitalCatalog,hospitalModelKey,hospitalProfileFields,hospitalTechnicalSnapshot,hospitalComponents,hospitalPeriodicDraft,guardHospitalPeriodicDraft} from '@/lib/hospital-service-catalog';
import {hospitalRequestKinds} from '@/lib/hospital-request-kinds';
import {storedAccessPermissions} from '@/lib/permissions';
import {hospitalPartAction,hospitalPartStock,hospitalTechnicianStock} from '@/lib/hospital-parts';
import {holdChecks,supplyLock} from '@/lib/sourcing';
import {maintenanceForecast,scanHospitalMaintenance,dayDiff} from '@/lib/hospital-maintenance';
import {syncHospitalTasks} from '@/lib/hospital-tasks';
import {storage} from '@/lib/storage';
import {checkOrigin,AccessError,accessResponse} from '@/lib/authorization';
import {hospitalUser,hospitalOperationAccess,hospitalQuoteWriter,hospitalManager,hospitalFinance,hospitalTech,hospitalInventory,hospitalLogistics,hospitalCenter,hospitalAsset,hospitalRows,hospitalBalance,hospitalPublic,hrow,hreq,htext,hospitalStates} from '@/lib/hospital';
import {boundedBody} from '@/lib/firmware-storage';
import {qualityFields,qualityValues} from '@/lib/quality';
import {money,integer,sday,salesLock} from '@/lib/sales';
import {dayAt,memberId,tickDuties} from '@/lib/duties';
const json=(d:unknown,status=200)=>Response.json(d,{status,headers:{'Cache-Control':'private, no-store'}});
const fail=(m:string,s=400):never=>{throw new AccessError(m,s)};
async function canRegisterHospital(u:Session){
 if(hospitalManager(u))return true;
 if(!hospitalRegistrySpecialist(u))return false;
 const assignedProfileIds=(await memberBindings(u)).map(binding=>binding.profileId);
 return hospitalRegistrySpecialist({...u,assignedProfileIds});
}
function savedLocation(mode:string,body:{centerId?:string;assetId?:string},id:string){
 if(mode==='registry_equipment')return {centerId:body.centerId,assetId:body.assetId||id};
 if(mode==='register_installation')return {centerId:body.centerId||'hospital-center:'+id,assetId:body.assetId||id};
 if(mode==='center')return {centerId:body.centerId||id};
 return {};
}
function centerLocationFields(body:{province?:unknown;city?:unknown;coordinates?:unknown;mapLink?:unknown;locationNote?:unknown},previous?:{province?:string;city?:string}){
 const mapLink=body.mapLink===undefined?undefined:htext(body.mapLink,2048);
 const validatedLink=mapLink&&googleMapLocationLink(mapLink);
 if(mapLink&&!validatedLink)fail('لینک اشتراک‌گذاری گوگل‌مپ را وارد کنید.');
 const point=body.coordinates==null?null:hospitalPoint(body.coordinates);
 if(body.coordinates!=null&&!point)fail('مختصات روی نقشه معتبر نیست.');
 let area:{province?:string;city:string};
 if(body.province===undefined&&!previous?.province)area={city:htext(body.city??previous?.city??'',160)};
 else try{area=normalizeIranLocation(body.province,body.city,previous);}
 catch(e){return fail((e as Error).message);}
 return {
  ...area,
  ...(mapLink!==undefined?{mapLink:validatedLink||'',coordinates:null}:body.coordinates!==undefined?{coordinates:point}:{}),
  ...(body.locationNote!==undefined?{locationNote:htext(body.locationNote,400)}:{})
 };
}
export async function GET(request:Request){try{const u=await hospitalUser(),q=new URL(request.url).searchParams,own=u.permissions.hospitalCenterId||'',centerId=own||q.get('center')||'',overview=q.get('overview')==='1'&&!q.get('quotePreview'),all=await hospitalRows(overview?['hospital_center','hospital_asset','hospital_job','hospital_reading','hospital_message']:undefined);if(q.get('quotePreview')){if(!hospitalQuoteWriter(u))fail('مجوز آماده‌سازی پیش‌فاکتور خدمات لازم است.',403);const job=await hrow(q.get('quotePreview')!,'hospital_job'),asset=await hospitalAsset(u,job.data.assetId);return json(await hospitalPeriodicDraft(job,asset,await hospitalServiceCatalog()));}if(own&&q.get('center')&&q.get('center')!==own)fail('مرکز پیدا نشد.',404);if(centerId)await hospitalCenter(u,centerId);const centers=all.filter(r=>r.type==='hospital_center'&&(!centerId||r.id===centerId));const ids=new Set(centers.map(c=>c.id));
 const rows=all.filter(r=>ids.has(r.data.centerId)&&!['hospital_chat','hospital_lock'].includes(r.type)&&(!own||r.type!=='hospital_part_request')&&(!own||r.type!=='hospital_file'||r.data.purpose!=='report'||all.some(j=>j.type==='hospital_job'&&j.data.report?.fileIds?.includes(r.id)))&&(!own||r.type!=='hospital_manual'||r.data.state==='published')&&(!own||r.type!=='hospital_form'||r.data.state==='published'&&r.data.audience!=='technician'));
 if(overview){
  const active=new Map(centers.filter(c=>c.data.active).map(c=>[c.id,c.data.name]));
  const today=dayAt(),eventsByAsset=new Map<string,typeof rows>();
  for(const row of rows){
   if(row.type!=='hospital_job'&&row.type!=='hospital_reading')continue;
   const events=eventsByAsset.get(row.data.assetId);
   if(events)events.push(row);
   else eventsByAsset.set(row.data.assetId,[row]);
  }
  const services=rows.filter(r=>r.type==='hospital_asset'&&active.has(r.data.centerId)).flatMap(asset=>{
   const forecast=maintenanceForecast(asset,eventsByAsset.get(asset.id)||[],today);
   if(!forecast.enabled||!('due' in forecast)||!forecast.due)return [];
   return [{id:asset.id,center:active.get(asset.data.centerId),serial:asset.data.serial,overdue:!!forecast.overdue,remaining:forecast.remaining,predictedDay:forecast.predictedDay}];
  }).sort((a,b)=>Number(b.overdue)-Number(a.overdue)||(a.predictedDay||'9999').localeCompare(b.predictedDay||'9999')).slice(0,3);
  const messages=rows.filter(r=>r.type==='hospital_message'&&active.has(r.data.centerId)).slice(-3).reverse().map(r=>({id:r.id,center:active.get(r.data.centerId),subject:r.data.subject,created:r.created}));
  return json({services,messages});
 }
 const staff=!own?(await storage().prepare("SELECT id,name,permissions FROM app_members WHERE status='active'").all()).results.map((m:any)=>({...m,p:storedAccessPermissions(m.permissions)})).filter(m=>hospitalTech({isAdmin:false,permissions:m.p} as any)).map(m=>({id:m.id,name:m.name})):[];
 const manager=!!hospitalManager(u),registry=await canRegisterHospital(u);
 const devices=hospitalManager(u)?(await storage().prepare("SELECT id,payload FROM records WHERE kind='device'").all()).results.map((r:any)=>({id:r.id,...JSON.parse(r.payload)})):[];
 const products=registry?(await storage().prepare("SELECT id,payload FROM records WHERE kind='product'").all()).results.map((r:any)=>({id:r.id,...JSON.parse(r.payload)})).filter(p=>productProductionMode(p)==='project').map(p=>({id:p.id,name:p.name,model:p.model,group:p.group})):[];
 const projects=registry?(await storage().prepare("SELECT id,revision,data FROM flow_entities WHERE type='build_project'").all()).results.map((r:any)=>{const d=JSON.parse(r.data);return {id:r.id,revision:r.revision,title:d.title,customer:d.customer,contractNumber:d.warranty?.contractNumber||d.contract||'',warrantyMonths:d.specificationPending?null:d.warranty?.months??null,productIds:hospitalProjectProductIds(d)};}).filter(project=>manager||project.productIds.some(id=>products.some(product=>product.id===id))||rows.some(row=>row.type==='hospital_asset'&&row.data.projectId===project.id)):[];
 const mid=await memberId(u);const myTasks=own&&mid?(await storage().prepare("SELECT id,due,state,data FROM duty_runs WHERE assignee=? AND template_id LIKE 'hospital:%' AND state='open'").bind(mid).all()).results.map((r:any)=>({id:r.id,due:r.due,state:r.state,...JSON.parse(r.data)})).filter((t:any)=>rows.some(r=>r.id===t.sourceId)):[];
 const [partStock,technicianStock]=await Promise.all([hospitalPartStock(u),hospitalTechnicianStock(u,mid)]);const materials=!own?(await storage().prepare("SELECT id,data FROM flow_entities WHERE type='material'").all()).results.map((m:any)=>{const d=JSON.parse(m.data);return {id:m.id,code:d.code,name:d.name,unit:d.unit}}):[];
 const catalog=!own&&(registry||hospitalQuoteWriter(u))?await hospitalServiceCatalog():null;const periodicDrafts=catalog?await Promise.all(rows.filter(r=>r.type==='hospital_job'&&r.data.quotePreparation==='periodic'&&['requested','declined'].includes(r.data.state)).slice(0,200).map(async job=>{const asset=rows.find(a=>a.type==='hospital_asset'&&a.id===job.data.assetId);return asset?hospitalPeriodicDraft(job,asset,catalog):null;})):[];
 const lineFilterCatalog=registry?all.filter(row=>row.type===hospitalFilterType):[];
 const filterForecasts=rows.filter(row=>row.type==='hospital_asset'&&row.data.lineFilters?.length).map(row=>({
  assetId:row.id,filters:lineFilterForecast(row.data.lineFilters,rows.filter(r=>r.type==='hospital_reading'&&r.data.assetId===row.id),dayAt(),row.data.maintenance?.staleDays)
 }));
 return json({lineFilterCatalog,filterForecasts,contractFollowups:!own?rows.filter(r=>r.type==='hospital_asset').map(a=>hospitalContractFollowup(a,dayAt())).filter(Boolean):[],serviceCatalog:catalog?{...publicHospitalCatalog(catalog),devicePlans:registry?all.filter(a=>a.type==='hospital_asset'&&hospitalPlanList(a.data).length).map(a=>({productId:a.data.productId,model:a.data.model,compressorQuantity:a.data.components?.find((c:any)=>c.kind==='compressor')?.quantity||1,compressorModel:a.data.equipment?.compressorModel||'',services:a.data.servicePlans})):[]}:null,periodicDrafts:periodicDrafts.filter(Boolean),requestKinds:hospitalRequestKinds,readOnly:!hospitalOperationAccess(u),partStock,technicianStock,materials,memberId:mid,myTasks,accountId:u.userId,own:!!own,roles:{registry,quote:!!hospitalQuoteWriter(u),request:!!hospitalOperationAccess(u),inventory:!!hospitalInventory(u),logistics:!!hospitalLogistics(u),manager:!!hospitalManager(u),finance:!!hospitalFinance(u),tech:!!hospitalTech(u)},centers:own?centers.map(hospitalPublic):centers,rows:own?rows.map(hospitalPublic):rows,balances:centers.map(c=>({centerId:c.id,...hospitalBalance(all,c.id)})),staff,devices,products,projects,profiles:[],maintenance:rows.filter(r=>r.type==='hospital_asset').map(a=>({assetId:a.id,...maintenanceForecast(a,all)})),monitorHealth:!own?all.find(r=>r.id==='hospital-monitor-health')?.data:null,states:hospitalStates});
 }catch(e){return accessResponse(e)||json({error:'دریافت پنل بیمارستانی انجام نشد.'},503)}}
export async function POST(request:Request){try{
 checkOrigin(request);const u=await hospitalUser();if(!hospitalOperationAccess(u))fail('مجوز عملیاتی خدمات بیمارستانی ندارید.',403);
 const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,180000))),mode=hreq(b.mode);
 const id=hreq(b.id),db=storage(),now=new Date().toISOString(),today=dayAt();if(!/^[a-f0-9-]{36}$/i.test(id)||b.confirmed!==true)fail('شناسه و تأیید عملیات لازم است.');
 const own=!!u.permissions.hospitalCenterId,manager=!!hospitalManager(u),finance=!!hospitalFinance(u),tech=!!hospitalTech(u),signature=JSON.stringify(b),prior:any=await db.prepare('SELECT actor,payload FROM inventory_operations WHERE id=?').bind(id).first();if(prior){if(prior.actor!==u.userId||prior.payload!==signature)fail('شناسه درخواست تکراری متفاوت است.',409);return json({saved:true,repeated:true,...savedLocation(mode,b,id)});}
 const stmts:D1PreparedStatement[]=[],checks=[...await salesLock(db,id),...await supplyLock(db,id)],touched:string[]=[],guard=(sql:string,...args:any[])=>checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,id));
 const put=(eid:string,type:string,data:any,old?:any)=>{const v={...data,history:[...(old?.data.history||[]),{mode,actor:u.userId,name:u.name,at:now}]};stmts.push(old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=?').bind(JSON.stringify(v),now,eid):db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(eid,type,JSON.stringify(v),now,now));};
 const get=async(eid:string,type:string,revision=false)=>{const r=await hrow(eid,type);const c=type==='hospital_center'&&mode==='center'&&manager?r:await hospitalCenter(u,type==='hospital_center'?r.id:r.data.centerId);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',c.id,c.revision);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',r.id,r.revision);if(revision&&r.revision!==b.revision)fail('پرونده تغییر کرده؛ تازه‌سازی کنید.',409);return r;};
 const need=(ok:boolean)=>{if(!ok)fail('مجوز این عملیات را ندارید.',403)};
 async function verifiedMeterRows(asset:any){
  const existing=(await hospitalRows(['hospital_reading'])).filter(row=>row.data.assetId===asset.id);
  guard("EXISTS(SELECT 1 FROM (SELECT count(*) n,coalesce(sum(revision),0) rev FROM flow_entities WHERE type='hospital_reading' AND json_extract(data,'$.assetId')=?) WHERE n=? AND rev=?)",
   asset.id,existing.length,existing.reduce((sum,row)=>sum+row.revision,0));
  return existing.filter(row=>!row.data.voided);
 }
 if(mode==='registry_equipment'){
  need(await canRegisterHospital(u));
  const center=await get(hreq(b.centerId),'hospital_center');
  const old=b.assetId?await get(hreq(b.assetId),'hospital_asset',true):null;
  if(old&&old.data.centerId!==center.id)fail('دستگاه متعلق به مرکز انتخاب‌شده نیست.',409);
  const all=await hospitalRows(['hospital_service_kit',hospitalFilterType]);
  const details=registryEquipmentDetails(b,old,all.filter(row=>row.type==='hospital_service_kit'),all.filter(row=>row.type===hospitalFilterType),today,guard);
  const serial=htext(b.serial??'',160);
  const serialKey=hospitalSerialKey(serial);
  if((old?.data.deviceId||old?.data.productId)&&serialKey!==hospitalSerialKey(old.data.serial||''))fail('سریال شناسنامهٔ رسمی قابل تغییر نیست.',409);
  if(serialKey)guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='hospital_asset' AND id<>? AND json_extract(data,'$.serialKey')=?)",old?.id||id,serialKey);
  const fresh=b.initialReading?parseRegistryReadings([{...b.initialReading,kind:'reading'}],today,old?.data.installedOn):[];
  if(old&&fresh.length)fail('قرائت جدید را در بخش سوابق ثبت کنید.');
  put(old?.id||id,'hospital_asset',{...details,serial,serialKey,centerId:center.id},old);
  for(const entry of fresh)put(id+':reading:0','hospital_reading',{...entry,centerId:center.id,assetId:id,observer:u.name,observerId:u.userId,source:'registry',notes:''});
 }else if(mode==='registry_meter'){
  need(await canRegisterHospital(u));
  const asset=await get(hreq(b.assetId),'hospital_asset');
  const entries=parseRegistryReadings(b.entries,today,asset.data.installedOn);
  const existing=await verifiedMeterRows(asset);
  const old=b.readingId?existing.find(row=>row.id===b.readingId):null;
  if(b.readingId&&(!old||old.revision!==b.revision||old.data.source!=='registry'||entries.length!==1))fail('سابقه تغییر کرده یا قابل ویرایش نیست.',409);
  const remaining=existing.filter(row=>row.id!==old?.id);
  if(old){
   const jobs=await hospitalRows(['hospital_job']);
   if(jobs.some(row=>row.data.pm?.baselineSource===old.id||row.data.pm?.readingId===old.id||row.data.report?.readingId===old.id))
    fail('این سابقه در پروندهٔ سرویس استفاده شده است.',409);
   guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='hospital_job' AND (json_extract(data,'$.pm.baselineSource')=? OR json_extract(data,'$.pm.readingId')=? OR json_extract(data,'$.report.readingId')=?))",old.id,old.id,old.id);
  }
  if(entries.filter(row=>row.startsMonitoring).length+remaining.filter(row=>row.data.startsMonitoring).length>1)
   fail('برای هر دستگاه فقط یک قرائت می‌تواند مبنای شروع پایش باشد.');
  const policy=asset.data.maintenance;
  if(policy?.enabled&&entries.some(row=>row.day>=policy.baselineDay&&row.hours<policy.baselineHours))
   fail('قرائت با مبنای فعال دستگاه سازگار نیست.');
  validateRegistryReadings([...remaining.map(row=>({day:String(row.data.day),hours:Number(row.data.hours),entryKind:row.data.entryKind})),...entries]);
  for(const [index,entry] of entries.entries())put(old?.id||id+':reading:'+index,'hospital_reading',{
   ...entry,centerId:asset.data.centerId,assetId:asset.id,observer:u.name,observerId:u.userId,source:'registry',notes:''
  },old);
 }else if(mode==='line_filter_definition'){
  need(manager);
  const old=b.definitionId?await hrow(hreq(b.definitionId),hospitalFilterType):null;
  if(old&&old.revision!==b.revision)fail('تعریف فیلتر تغییر کرده است.',409);
  if(old)guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',old.id,old.revision);
  if(!['hours','days'].includes(b.unit)||typeof b.active!=='boolean')fail('واحد دوره و وضعیت فیلتر را مشخص کنید.');
  const model=hreq(b.model),modelKey=hospitalModelKey(model),partCode=hreq(b.partCode,12),part=await hrow('material:'+partCode,'material');
  if(part.data.unit!=='عدد')fail('کالای مصرفی فیلتر باید واحد عدد داشته باشد.');
  guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',part.id,part.revision);
  if(b.active)guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type=? AND id<>? AND json_extract(data,'$.modelKey')=? AND json_extract(data,'$.active')=1)",hospitalFilterType,old?.id||id,modelKey);
  put(old?.id||id,hospitalFilterType,{model,modelKey,partCode,technicalCode:hreq(b.technicalCode),unit:b.unit,interval:registryInteger(b.interval,1,b.unit==='days'?3650:100000),active:b.active},old);
 }else if(mode==='register_installation'){
  need(await canRegisterHospital(u));const old=b.assetId?await get(hreq(b.assetId),'hospital_asset',true):null,center=b.centerId?await get(hreq(b.centerId),'hospital_center'):null;
  if(old&&(!center||old.data.centerId!==center.id))fail('دستگاه متعلق به همین مرکز باشد.');
  const centerId=center?.id||'hospital-center:'+id;
  const installations=b.installations??[b.installation];if(!Array.isArray(installations)||!installations.length||installations.length>20||old&&installations.length!==1)fail('بین ۱ تا ۲۰ دستگاه؛ ویرایش فقط همان دستگاه ثبت‌شده است.');
  const serials=new Set<string>();
  for(let index=0;index<installations.length;index++){
   const prepared=await prepareHospitalInstallation(installations[index],old,today,guard,!manager);if(serials.has(prepared.data.serial))fail('سریال دستگاه‌های این فرم تکراری است.');serials.add(prepared.data.serial);
   const planChanged=old&&JSON.stringify(old.data.servicePlans||[])!==JSON.stringify(prepared.data.servicePlans||[]),baseChanged=old&&JSON.stringify(old.data.maintenance)!==JSON.stringify(prepared.data.maintenance);
   if(old&&(planChanged||baseChanged)&&(await hospitalRows()).some(r=>r.type==='hospital_job'&&r.data.assetId===old.id&&(r.data.pm||r.data.kind==='service')&&r.data.state!=='confirmed'))fail('ابتدا پرونده سرویس دوره‌ای باز را تعیین تکلیف کنید.');
   if(prepared.data.maintenance?.enabled){const m=prepared.data.maintenance;if((await hospitalRows()).some(r=>r.type==='hospital_reading'&&r.data.assetId===old?.id&&!r.data.voided&&r.data.day>=m.baselineDay&&r.data.hours<m.baselineHours))fail('مبنای برنامه سرویس با ساعت کارکرد ثبت‌شده ناسازگار است.');}
   if(prepared.kitData){need(manager);put(prepared.kit?.id||'hospital-kit:'+id,'hospital_service_kit',prepared.kitData,prepared.kit);}
   put(old?.id||(index===0?id:id+':device:'+index),'hospital_asset',{...prepared.data,centerId,installationRevision:(old?.data.installationRevision||0)+1},old);
  }
  if(!center){const c=b.center;if(!c||typeof c!=='object')fail('اطلاعات مرکز لازم است.');put(centerId,'hospital_center',{name:hreq(c.name),phone:hreq(c.phone,50),address:hreq(c.address,2000),active:true,profileId:'',contacts:[],...centerLocationFields(c)});}
 }else if(mode==='installation_dates'){
  need(await canRegisterHospital(u));
  const a=await get(hreq(b.assetId),'hospital_asset',true);
  const installedOn=b.installedOn===undefined?a.data.installedOn||'':b.installedOn===''?'':sday(b.installedOn);
  if(installedOn>today)fail('تاریخ نصب دستگاه در آینده نیست.');
  if(!installedOn&&a.data.maintenance?.enabled&&a.data.installedOn)fail('برای دستگاه دارای پایش، تاریخ نصب را نگه دارید.');
  if(installedOn&&installedOn!==a.data.installedOn&&(await hospitalRows()).some(row=>row.type==='hospital_reading'&&row.data.assetId===a.id&&!row.data.voided&&row.data.day<installedOn))
   fail('تاریخ نصب پس از قرائت ثبت‌شدهٔ دستگاه نیست.');
  let dates:ReturnType<typeof installationMilestones>;
  try{dates=installationMilestones(b,a.data,installedOn,today,Number(a.data.warrantyMonths));}
  catch(e){return fail((e as Error).message);}
  const next={...a.data,...dates,installedOn};
  next.warrantyUntil=warrantyEnd(next);
  put(a.id,'hospital_asset',next,a);
 }else if(mode==='service_contract'){
  need(manager);const a=await get(hreq(b.assetId),'hospital_asset',true);if(!['yes','no'].includes(b.contractStatus))fail('وضعیت قرارداد را مشخص کنید.');
  const from=b.contractStatus==='yes'?sday(b.contractFrom):'',until=b.contractStatus==='yes'?sday(b.contractUntil):'';if(from&&from>until)fail('پایان قرارداد پیش از شروع آن نیست.');
  const previous=a.data.serviceContract||{};
  const reference=b.contractStatus==='yes'?htext(b.contractReference??previous.reference??'',200):'';
  const scope=b.contractStatus==='yes'?htext(b.contractScope??previous.scope??'',4000):'';
  const contactId=b.contractStatus==='yes'?htext(b.contractContactId??previous.contactId??'',100):'';
  if(contactId&&contactId!==previous.contactId){
   const center=await get(a.data.centerId,'hospital_center');
   if(!(center.data.contacts||[]).some((contact:any)=>contact.id===contactId&&contact.active&&(!contact.assetId||contact.assetId===a.id)))
    fail('فرد تماسِ قرارداد را از همین مرکز و دستگاه انتخاب کنید.');
  }
  put(a.id,'hospital_asset',{...a.data,serviceContract:{status:b.contractStatus,from,until,...(reference?{reference}:{}),...(scope?{scope}:{}),...(contactId?{contactId}:{})}},a);
 }else if(['profile_template','service_kit'].includes(mode)){
  need(manager);const type=mode==='profile_template'?'hospital_profile_template':'hospital_service_kit',old=b.definitionId?await hrow(hreq(b.definitionId),type):null;
  if(b.revision!==(old?.revision||0))fail('تعریف تغییر کرده؛ تازه‌سازی کنید.',409);if(old)guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',old.id,old.revision);
  if(typeof b.active!=='boolean')fail('وضعیت تعریف لازم است.');
  if(mode==='profile_template'){
   const model=hreq(b.model),modelKey=hospitalModelKey(model),fields=hospitalProfileFields(b.fields);
   if(b.active)guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='hospital_profile_template' AND json_extract(data,'$.modelKey')=? AND json_extract(data,'$.active')=1 AND id<>?)",modelKey,old?.id||id);
   put(old?.id||id,type,{model,modelKey,title:hreq(b.title),fields,active:b.active},old);
  }else{
   const componentModel=hreq(b.componentModel),modelKey=hospitalModelKey(componentModel),intervalHours=integer(b.intervalHours,1,100000),seen=new Set<string>();
   if(!Array.isArray(b.lines)||!b.lines.length||b.lines.length>50)fail('بین ۱ تا ۵۰ کد فیلتر برای این مدل ثبت کنید.');
   const lines=[];for(const v of b.lines){const partCode=hreq(v.partCode,12);if(seen.has(partCode))fail('کد فیلتر تکراری است.');seen.add(partCode);const material=await hrow('material:'+partCode,'material');if(material.data.unit!=='عدد')fail('فیلتر باید با واحد عدد تعریف شده باشد.');guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',material.id,material.revision);lines.push({partCode,quantity:integer(v.quantity,1,10000),technicalCode:htext(v.technicalCode||'',200)});}
   if(b.active)guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='hospital_service_kit' AND json_extract(data,'$.modelKey')=? AND json_extract(data,'$.intervalHours')=? AND json_extract(data,'$.active')=1 AND id<>?)",modelKey,intervalHours,old?.id||id);
   put(old?.id||id,type,{componentModel,modelKey,intervalHours,lines,active:b.active},old);
  }
 }else if(mode==='technical_profile'){
  need(await canRegisterHospital(u));const asset=await get(hreq(b.assetId),'hospital_asset',true),template=await hrow(hreq(b.templateId),'hospital_profile_template');guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',template.id,template.revision);
  const technicalProfile=hospitalTechnicalSnapshot(template,asset,b.values);put(asset.id,'hospital_asset',{...asset.data,technicalProfile},asset);
 }else if(mode==='center'){
  need(manager||b.active===true&&await canRegisterHospital(u));const old=b.centerId?await get(hreq(b.centerId),'hospital_center',true):null;const profileId=old?.data.profileId||'';if(typeof b.active!=='boolean')fail('وضعیت مرکز لازم است.');put(old?.id||id,'hospital_center',{...old?.data,name:hreq(b.name),phone:hreq(b.phone,50),address:hreq(b.address,2000),active:b.active,profileId,contacts:old?.data.contacts||[],...centerLocationFields(b,old?.data)},old);
 }else if(mode==='contacts'){
  need(await canRegisterHospital(u));const c=await get(hreq(b.centerId),'hospital_center',true);
  if(!Array.isArray(b.contacts)||b.contacts.length>50)fail('حداکثر ۵۰ فرد تماس وارد کنید.');
  const contacts=[];const seen=new Set();
  for(const v of b.contacts){const contactId=hreq(v.id,100);if(seen.has(contactId))fail('شناسه فرد تماس تکراری است.');seen.add(contactId);
   const assetId=htext(v.assetId||'',200);if(assetId){const a=await get(assetId,'hospital_asset');if(a.data.centerId!==c.id)fail('دستگاه متعلق به این مرکز نیست.');}
   const phone=(x:any)=>{const n=htext(x||'',50).replace(/[۰-۹]/g,(d:string)=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g,(d:string)=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));if(n&&!/^[+()0-9 .-]{3,50}$/.test(n))fail('شماره تماس معتبر وارد کنید.');return n;};
   const mobile=phone(v.mobile),landline=phone(v.landline);if(!mobile&&!landline)fail('حداقل یک شماره برای هر فرد لازم است.');
   if(typeof v.active!=='boolean')fail('وضعیت فرد تماس لازم است.');
   contacts.push({id:contactId,name:hreq(v.name,200),role:hreq(v.role,200),mobile,landline,extension:phone(v.extension),assetId,active:v.active,notes:htext(v.notes||'',1000)});
  }
  put(c.id,'hospital_center',{...c.data,contacts},c);
 }else if(mode==='asset'){
  need(manager);const center=await get(hreq(b.centerId),'hospital_center'),old=b.assetId?await get(hreq(b.assetId),'hospital_asset',true):null;if(old&&old.data.centerId!==center.id)fail('انتقال دستگاه به مرکز دیگر در این عملیات مجاز نیست.');const deviceId=hreq(b.deviceId),r:any=await db.prepare("SELECT payload FROM records WHERE id=? AND kind='device'").bind(deviceId).first();if(!r)fail('ابتدا شناسنامه دستگاه را ثبت کنید.');if(old&&old.data.deviceId!==deviceId)fail('شناسه دستگاه ثابت است.');guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='hospital_asset' AND json_extract(data,'$.deviceId')=? AND id<>?)",deviceId,old?.id||id);const p=JSON.parse(r.payload);put(old?.id||id,'hospital_asset',{...old?.data,centerId:center.id,deviceId,serial:p.code,model:p.model,productId:p.product||'',productName:p.productName||'',design:p.design||'',firmware:p.firmware||'',warrantyMonths:b.warrantyMonths===undefined?old?.data.warrantyMonths??'':integer(b.warrantyMonths,0,120),name:hreq(b.name),department:hreq(b.department),location:hreq(b.location),installedOn:sday(b.installedOn),notes:htext(b.notes||'')},old);
 }else if(mode==='components'){
  need(manager);const a=await get(hreq(b.assetId),'hospital_asset',true);if(!Array.isArray(b.components)||b.components.length>100)fail('حداکثر ۱۰۰ قطعه ثبت کنید.');
  const components=hospitalComponents(b.components);put(a.id,'hospital_asset',{...a.data,components},a);
 }else if(mode==='maintenance'){
  need(manager);const a=await get(hreq(b.assetId),'hospital_asset',true),rows=await hospitalRows();if(rows.some(r=>r.type==='hospital_job'&&r.data.assetId===a.id&&r.data.pm&&r.data.state!=='confirmed'))fail('ابتدا پرونده سرویس دوره‌ای باز را تعیین تکلیف کنید.');
  const baselineHours=integer(b.baselineHours,0,10000000),baselineDay=sday(b.baselineDay);if(baselineDay>today)fail('تاریخ مبنا در آینده نیست.');
  if(rows.some(r=>r.type==='hospital_reading'&&r.data.assetId===a.id&&!r.data.voided&&r.data.day>=baselineDay&&r.data.hours<baselineHours))fail('مبنای سرویس با قرائت‌های بعدی ناسازگار است.');
  if(typeof b.enabled!=='boolean')fail('وضعیت پایش لازم است.');
  const maintenance={enabled:b.enabled,baselineHours,baselineDay,interval:hospitalPlanList(a.data)[0]?.intervalHours??integer(b.interval,1,100000),leadHours:integer(b.leadHours,0,100000),leadDays:integer(b.leadDays,1,365),staleDays:integer(b.staleDays,1,365),notes:hospitalPlanList(a.data).length?htext(b.notes||'',2000):hreq(b.notes,2000),version:(a.data.maintenance?.version||0)+1};if(maintenance.leadHours>=maintenance.interval)fail('هشدار ساعتی باید کمتر از فاصله سرویس باشد.');put(a.id,'hospital_asset',{...a.data,maintenance},a);
 }else if(mode==='reading'){
  need(own||tech);const a=await get(hreq(b.assetId),'hospital_asset'),day=sday(b.day),hours=integer(b.hours,0,10000000);if(day>today)fail('تاریخ مشاهده در آینده نیست.');if(a.data.installedOn&&day<a.data.installedOn)fail('قرائت پیش از نصب دستگاه نیست.');
  const rows=await verifiedMeterRows(a);
  if(rows.some(r=>r.data.day===day&&r.data.hours===hours))fail('این قرائت قبلاً ثبت شده است.',409);
  for(const r of rows){const days=dayDiff(day,r.data.day),delta=hours-r.data.hours;if(days===0){if(delta<0||delta>24)fail('اختلاف قرائت‌های همان روز باید بین صفر و ۲۴ ساعت باشد.');continue;}if(delta*days<0||Math.abs(delta)>Math.abs(days)*24+24)fail('ساعت با ترتیب تاریخ یا حداکثر کارکرد روزانه سازگار نیست؛ قرائت را بررسی کنید.');}
  if(a.data.maintenance&&day>=a.data.maintenance.baselineDay&&(hours<a.data.maintenance.baselineHours||hours-a.data.maintenance.baselineHours>(dayDiff(day,a.data.maintenance.baselineDay)+1)*24))fail('عدد کمتر از مبنای سرویس است. برای تعویض یا صفرشدن کنتور، ابتدا با مدیر خدمات هماهنگ کنید.');
  put(id,'hospital_reading',{centerId:a.data.centerId,assetId:a.id,day,hours,observer:u.name,observerId:u.userId,source:own?'center':'technician',notes:htext(b.notes||'',2000)});
 }else if(mode==='reading_void'){
  need(manager);const r=await get(hreq(b.readingId),'hospital_reading',true);if(r.data.voided)fail('قرائت قبلاً باطل شده است.');if((await hospitalRows()).some(j=>j.type==='hospital_job'&&j.data.report?.readingId===r.id))fail('این قرائت مبنای گزارش سرویس است و قابل ابطال نیست.');put(r.id,r.type,{...r.data,voided:{by:u.userId,at:now,notes:hreq(b.notes,2000)}},r);
 }else if(mode==='pm_scan'){
  need(manager);
 }else if(mode==='center_message'){
  need(own);
  const center=await get(hreq(b.centerId),'hospital_center');
  const job=b.jobId?await get(hreq(b.jobId),'hospital_job'):null;
  const assetId=htext(b.assetId||job?.data.assetId||'',200);
  const asset=assetId?await get(assetId,'hospital_asset'):null;
  if(job&&(job.data.centerId!==center.id||job.data.assetId!==assetId)||asset&&asset.data.centerId!==center.id)fail('درخواست یا دستگاه متعلق به همین مرکز باشد.');
  put(id,'hospital_message',{centerId:center.id,assetId,jobId:job?.id||'',subject:hreq(b.subject,200),body:hreq(b.body,4000),senderName:u.name,senderId:u.userId});
 }else if(mode==='request'){
  const a=await get(hreq(b.assetId),'hospital_asset');if(typeof b.kind!=='string'||!Object.hasOwn(hospitalRequestKinds,b.kind))fail('نوع درخواست فقط اعلام خرابی یا سرویس دوره‌ای است.');if(!['normal','urgent','stopped'].includes(b.urgency))fail('وضعیت دستگاه معتبر لازم است.');let servicePlan:any=null,pm:any=null;const plans=hospitalPlanList(a.data);
  if(b.kind==='service'&&plans.length){const planId=b.servicePlanId||(plans.length===1?plans[0].id:'');try{servicePlan=hospitalServicePlanSnapshot(plans,planId);}catch(e){fail((e as Error).message);}const f:any=maintenanceForecast(a,await hospitalRows()),pf=f.plans?.find((p:any)=>p.planId===planId);pm={manual:true,baselineHours:pf?.baselineHours??0,baselineSource:pf?.baselineSource||'manual',target:pf?.target??servicePlan.intervalHours};guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='hospital_job' AND json_extract(data,'$.assetId')=? AND json_extract(data,'$.kind')='service' AND json_extract(data,'$.state')<>'confirmed')",a.id);}
  put(id,'hospital_job',{centerId:a.data.centerId,assetId:a.id,deviceId:a.data.deviceId,serial:a.data.serial,model:a.data.model,kind:b.kind,...(own?{centerRequester:u.name}:{}),...(servicePlan?{servicePlan,pm}:{}),...(b.kind==='service'?{quotePreparation:'periodic'}:{}),urgency:b.urgency,description:servicePlan?htext(b.description||'سرویس '+servicePlan.intervalHours+' ساعته',4000):hreq(b.description,4000),contact:hreq(b.contact||((servicePlan?await get(a.data.centerId,'hospital_center'):null)?.data.phone)),state:'requested',quote:null,quoteVersion:0,consent:null,technicianId:'',report:null,confirmation:null});
 }else if(['quote','consent','schedule','dispatch','complete','confirm'].includes(mode)){
  const j=await get(hreq(b.jobId),'hospital_job',true),d={...j.data};
  if(mode==='quote'){need(hospitalQuoteWriter(u));let preparation:any=null;let preparationCatalog:any=null;if(b.preparationToken||d.quotePreparation==='periodic'){if(!b.preparationToken)fail('پیش‌فاکتور دوره‌ای را ابتدا از شناسنامه دستگاه آماده کنید.');const asset=await get(d.assetId,'hospital_asset');preparationCatalog=await hospitalServiceCatalog();preparation=await hospitalPeriodicDraft(j,asset,preparationCatalog);if(!preparation.ready)fail(preparation.blockers.join(' '));if(b.preparationToken!==preparation.token)fail('شناسنامه، برنامه سرویس یا قیمت‌ها تغییر کرده؛ پیش‌فاکتور را دوباره آماده کنید.',409);guardHospitalPeriodicDraft(preparation,preparationCatalog,guard);}if(await db.prepare("SELECT id FROM flow_entities WHERE type='hospital_invoice' AND json_extract(data,'$.jobId')=?").bind(j.id).first())fail('برای این پیش‌فاکتور فاکتور ثبت شده؛ تغییر مبلغ در این عملیات مجاز نیست.');if(['dispatched','completed','confirmed'].includes(d.state))fail('پس از اعزام، برآورد این مأموریت قابل تغییر نیست.');if(!Array.isArray(b.lines)||!b.lines.length||b.lines.length>50)fail('حداقل یک خدمت یا قطعه وارد کنید.');const lines=b.lines.map((l:any)=>({kind:['part','labor','travel'].includes(l.kind)?l.kind:fail('نوع ردیف معتبر نیست.'),label:hreq(l.label),quantity:integer(l.quantity,1,10000),unitPrice:money(l.unitPrice),partCode:htext(l.partCode||'',12)}));for(const l of lines)if(l.kind==='part'){if(!l.partCode)fail('برای قطعه کد کالا لازم است.');await hrow('material:'+l.partCode,'material');}if(preparation){const expected=preparation.lines.map((l:any)=>[l.partCode,l.quantity,l.unitPrice]).sort(),provided=lines.filter((l:any)=>l.kind==='part').map((l:any)=>[l.partCode,l.quantity,l.unitPrice]).sort();if(JSON.stringify(expected)!==JSON.stringify(provided))fail('کد، تعداد و قیمت فیلترها باید مطابق پیش‌فاکتور آماده‌شده باشد؛ تعریف یا قیمت را اصلاح و دوباره آماده کنید.',409);for(const line of lines)if(line.kind==='part')line.label=preparation.lines.find((p:any)=>p.partCode===line.partCode).label;}const total=lines.reduce((n:bigint,l:any)=>n+BigInt(l.quantity)*BigInt(l.unitPrice),BigInt(0));if(total>BigInt('999999999999999999'))fail('مبلغ بیش از محدوده است.');const validUntil=sday(b.validUntil);if(validUntil<today)fail('اعتبار در گذشته نباشد.');d.previousQuotes=[...(d.previousQuotes||[]),...(d.quote?[{...d.quote,version:d.quoteVersion,consent:d.consent}]:[])];d.quoteVersion++;d.quote={lines,total:String(total),validUntil,notes:preparation?htext(b.notes||'',4000):hreq(b.notes,4000),at:now,...(preparation?{periodicPreparation:preparation}:{}),by:u.userId};d.consent=null;d.state='quoted';d.schedule=null;}
  if(mode==='consent'){need(own);if(d.state!=='quoted'||b.quoteVersion!==d.quoteVersion||d.quote.validUntil<today||typeof b.approved!=='boolean')fail('نسخه معتبر پیش‌فاکتور را تأیید یا رد کنید.',409);d.consent={approved:b.approved,version:d.quoteVersion,amount:d.quote.total,by:u.userId,name:u.name,at:now,notes:hreq(b.notes,4000)};d.state=b.approved?'accepted':'declined';}
  if(mode==='schedule'){need(manager);if(!['accepted','scheduled'].includes(d.state)||!d.consent?.approved||d.consent.version!==d.quoteVersion||d.quote.validUntil<today)fail('پیش‌فاکتور معتبر و تأیید همان نسخه لازم است.');const technicianId=hreq(b.technicianId);if(d.technicianId&&technicianId!==d.technicianId&&(await hospitalRows()).some(r=>r.type==='hospital_part_request'&&r.data.jobId===j.id&&!['rejected','received'].includes(r.data.state)))fail('ابتدا درخواست قطعه باز تکنسین قبلی را تعیین تکلیف کنید.');const m:any=await db.prepare("SELECT permissions FROM app_members WHERE id=? AND status='active'").bind(technicianId).first();if(!m||!hospitalTech({isAdmin:false,permissions:storedAccessPermissions(m.permissions)} as any))fail('تکنسین فعال بیمارستانی انتخاب کنید.');const day=sday(b.day);if(day<today)fail('تاریخ اعزام در گذشته نیست.');d.technicianId=technicianId;d.schedule={day,notes:hreq(b.notes,4000)};d.state='scheduled';}
  if(mode==='dispatch'){need(tech);if(d.state!=='scheduled'||!d.consent?.approved||d.consent.version!==d.quoteVersion||d.quote.validUntil<today)fail('اعزام به تأیید مرکز و پیش‌فاکتور معتبر نیاز دارد.');if(!manager&&await memberId(u)!==d.technicianId)fail('فقط تکنسین تعیین‌شده مجاز است.',403);d.dispatch={at:now,notes:hreq(b.notes,4000),by:u.userId};d.state='dispatched';}
  if(mode==='complete'){need(tech);if(d.state!=='dispatched'||!manager&&await memberId(u)!==d.technicianId)fail('مأموریت اعزام‌شده همین تکنسین لازم است.',403);let service:any={};if(d.pm){const a=await get(d.assetId,'hospital_asset'),reading=await get(hreq(b.readingId),'hospital_reading');if(reading.data.assetId!==a.id||reading.data.source!=='technician'||reading.data.observerId!==u.userId||reading.data.voided||reading.data.day<dayAt(new Date(d.dispatch.at))||reading.data.hours<=d.pm.baselineHours)fail('قرائت معتبر همین دستگاه در زمان بازدید لازم است.');service={readingId:reading.id,serviceHours:reading.data.hours,serviceDay:reading.data.day};}const fileIds=b.fileIds||[];if(!Array.isArray(fileIds)||fileIds.length>12)fail('حداکثر ۱۲ مدرک بازدید مجاز است.');for(const fid of fileIds){const f=await get(hreq(fid),'hospital_file');if(f.data.purpose!=='report'||f.data.jobId!==j.id)fail('مدرک همین بازدید لازم است.');}let checklist=null;if(b.formId){const f=await get(hreq(b.formId),'hospital_form');if(f.data.assetId!==d.assetId||f.data.audience!=='technician'||f.data.state!=='published')fail('فرم فنی معتبر همین دستگاه انتخاب کنید.');const checked=qualityValues(f.data.fields,b.values);checklist={formId:f.id,version:f.data.version,title:f.data.title,fields:f.data.fields,...checked};}d.report={...service,fileIds,checklist,work:hreq(b.work,6000),parts:htext(b.parts||'',3000),test:hreq(b.test,4000),at:now,by:u.userId,name:u.name};d.state='completed';}
  if(mode==='confirm'){need(own);if(!['completed','disputed'].includes(d.state)||typeof b.approved!=='boolean')fail('خدمات انجام‌شده را بررسی کنید.');d.confirmation={approved:b.approved,rating:integer(b.rating,1,5),notes:hreq(b.notes,4000),name:u.name,by:u.userId,at:now};d.state=b.approved?'confirmed':'disputed';}
  put(j.id,'hospital_job',d,j);
 }else if(mode==='part_request'){
  need(tech);const j=await get(hreq(b.jobId),'hospital_job');if(!['scheduled','dispatched'].includes(j.data.state)||!manager&&j.data.technicianId!==await memberId(u))fail('مأموریت جاری همین تکنسین لازم است.',403);const quantity=integer(Number(b.quantity),1,10000);put(id,'hospital_part_request',{centerId:j.data.centerId,assetId:j.data.assetId,jobId:j.id,serial:j.data.serial,technicianId:j.data.technicianId,partName:hreq(b.partName),partCode:htext(b.partCode||'',100),quantity,notes:hreq(b.notes,3000),state:'requested',requestedBy:u.userId,requestedName:u.name});
 }else if(mode==='part_review'){
  need(manager);const r=await get(hreq(b.requestId),'hospital_part_request',true);if(!['requested','approved'].includes(r.data.state)||typeof b.approved!=='boolean')fail('درخواست بدون حواله انتخاب کنید.');let material:any=null;if(b.approved){material=await hrow('material:'+hreq(b.partCode||r.data.partCode,12),'material');if(material.data.unit!=='عدد')fail('این درخواست تعدادی است؛ قطعه با واحد عدد انتخاب کنید.');guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',material.id,material.revision);}put(r.id,r.type,{...r.data,...(material?{partCode:material.data.code,approvedPartName:material.data.name,unit:material.data.unit}:{}),state:b.approved?'approved':'rejected',review:{approved:b.approved,notes:hreq(b.notes,3000),name:u.name,by:u.userId,at:now}},r);
 }else if(['part_issue','part_ship','part_receive'].includes(mode)){
  await hospitalPartAction({u,b,id,mode,db,now,today,stmts,touched,guard,get,put});
 }else if(mode==='invoice'){
  need(finance);const j=await get(hreq(b.jobId),'hospital_job',true);if(!j.data.consent?.approved||j.data.consent.version!==j.data.quoteVersion||!['accepted','scheduled','dispatched','completed','confirmed'].includes(j.data.state))fail('پیش‌فاکتور تأییدشده لازم است.');guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='hospital_invoice' AND json_extract(data,'$.jobId')=?)",j.id);put(id,'hospital_invoice',{centerId:j.data.centerId,jobId:j.id,assetId:j.data.assetId,quoteVersion:j.data.quoteVersion,amount:j.data.quote.total,reference:hreq(b.reference,300),due:sday(b.due),createdBy:u.userId});
 }else if(mode==='payment'){
  need(own);const inv=await get(hreq(b.invoiceId),'hospital_invoice'),file=await get(hreq(b.fileId),'hospital_file');if(file.data.purpose!=='payment'||file.data.centerId!==inv.data.centerId)fail('رسید پرداخت همان مرکز لازم است.');const amount=money(b.amount,true),day=sday(b.day);if(day>today)fail('تاریخ پرداخت در آینده نیست.');const reference=hreq(b.reference,300);guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='hospital_payment' AND json_extract(data,'$.centerId')=? AND json_extract(data,'$.reference')=?)",inv.data.centerId,reference);put(id,'hospital_payment',{centerId:inv.data.centerId,invoiceId:inv.id,amount,day,reference,fileId:file.id,state:'pending',submittedBy:u.userId,notes:htext(b.notes||'')});
 }else if(mode==='payment_review'){
  need(finance);const p=await get(hreq(b.paymentId),'hospital_payment',true);if(p.data.state!=='pending'||typeof b.approved!=='boolean')fail('رسید منتظر تأیید انتخاب کنید.');if(p.data.submittedBy===u.userId)fail('تأییدکننده باید مستقل از ثبت‌کننده باشد.',403);put(p.id,'hospital_payment',{...p.data,state:b.approved?'approved':'rejected',review:{notes:hreq(b.notes,4000),by:u.userId,at:now}},p);
 }else if(mode==='manual'||mode==='form'){
  need(manager);const a=await get(hreq(b.assetId),'hospital_asset');const old=b.previousId?await get(hreq(b.previousId),'hospital_'+mode,true):null;if(old&&old.data.assetId!==a.id)fail('راهنما یا فرم متعلق به دستگاه دیگری است.');if(old?.data.state==='superseded')fail('آخرین نسخه را انتخاب کنید.',409);if(!['draft','published'].includes(b.state))fail('وضعیت انتشار معتبر نیست.');const base={audience:mode==='form'&&b.audience==='technician'?'technician':'center',seriesId:old?.data.seriesId||old?.id||id,centerId:a.data.centerId,assetId:a.id,title:hreq(b.title),version:(old?.data.version||0)+1,state:b.state,previousId:old?.id||'',approvedBy:b.state==='published'?u.userId:'',reference:hreq(b.reference,500)};
  if(mode==='manual'){const fileId=htext(b.fileId||'',200);if(fileId){const f=await get(fileId,'hospital_file');if(f.data.assetId!==a.id||f.data.purpose!=='manual')fail('فایل راهنمای همین دستگاه لازم است.');}put(id,'hospital_manual',{...base,body:hreq(b.body,30000),fileId});}else put(id,'hospital_form',{...base,fields:qualityFields(b.fields)});
  if(old&&(old.data.state!=='published'||b.state==='published'))put(old.id,old.type,{...old.data,state:'superseded'},old);if(b.state==='published'&&old){for(const prior of (await hospitalRows()).filter(r=>r.type==='hospital_'+mode&&r.id!==old.id&&r.data.state==='published'&&(r.data.seriesId||r.id)===base.seriesId)){const current=await get(prior.id,prior.type);put(current.id,current.type,{...current.data,state:'superseded'},current);}}
 }else if(mode==='history'){
  need(manager);const a=await get(hreq(b.assetId),'hospital_asset');const day=sday(b.day);if(day>today)fail('تاریخ سابقه در آینده نباشد.');put(id,'hospital_history',{centerId:a.data.centerId,assetId:a.id,day,title:hreq(b.title),notes:hreq(b.notes,6000),reference:hreq(b.reference,500),publishedBy:u.userId});
 }else if(mode==='check_review'){
  need(manager);const c=await get(hreq(b.checkId),'hospital_check',true);if(!c.data.failed||c.data.review)fail('فرم نامنطبق بررسی‌نشده لازم است.');put(c.id,'hospital_check',{...c.data,review:{notes:hreq(b.notes,4000),at:now,by:u.userId}},c);
 }else if(mode==='form_submit'){
  need(own);const f=await get(hreq(b.formId),'hospital_form',true);if(f.data.state!=='published'||f.data.audience==='technician')fail('فرم منتشرشده مرکز معتبر لازم است.');const checked=qualityValues(f.data.fields,b.values);put(id,'hospital_check',{centerId:f.data.centerId,assetId:f.data.assetId,formId:f.id,formVersion:f.data.version,title:f.data.title,fields:f.data.fields,values:checked.values,failed:checked.failed,notes:htext(b.notes||''),submittedBy:u.userId,name:u.name,at:now});
 }else fail('عملیات ناشناخته است.');
 await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'hospital_action',?,?,?,1)").bind(id,signature,u.userId,now),...checks,...stmts,...holdChecks(db,id,touched),db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,b.requestId||b.jobId||b.assetId||b.centerId||id,'hospital_'+mode,signature,now)]);
 if(mode==='complete')await recordDailyForm(db,u,dailyWorkFormKey('service',b.jobId),false).catch(()=>{});
 const result={saved:true,id,...savedLocation(mode,b,id)};
 if(mode==='center_message')return json(result);
 try{await scanHospitalMaintenance(mode==='pm_scan'?'requested':'interactive');await syncHospitalTasks();if(mode==='pm_scan')await tickDuties(new Date(),'hospital-monitor');}catch{return json({...result,followupPending:true});}
 return json(result);
 }catch(e){return accessResponse(e)||json({error:/constraint|SQLITE/i.test(String(e))?'اطلاعات هم‌زمان تغییر کرده یا قبلاً ثبت شده؛ تازه‌سازی کنید.':e instanceof Error?e.message:'ثبت انجام نشد.'},409)}}
