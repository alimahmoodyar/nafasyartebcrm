import {saleDeliveryAccounting} from '@/lib/sale-accounting';
import {productionDeliveryStatements} from '@/lib/production-payment-stage';
import {drainAccountingQueue} from '@/lib/accounting';
import {purchaseTransportRequester} from '@/lib/transport';
import {boardLinkKey,parseServiceDeviceQr} from '@/lib/service-device-contract';
import {resolveBoardLink} from '@/lib/registered-board';
import {parseShippingQr} from '@/lib/shipping-packages';
import {packageReceiptSelection} from '@/lib/shipping-packages';
import {transportScanItems,checkTransportScans} from '@/lib/transport-scan';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {needsSalesWaybill} from '@/lib/transport-contract';
import {withRepresentativeSample} from '@/lib/representative-sample';
import {warehouseAccess} from '@/lib/material-flow';
import {annualCountMovementStatements,assertWarehouseNotCounting,type CountMovement} from '@/lib/stocktake-lock';
import {storedAccessPermissions} from '@/lib/permissions';
import {scanSalesMonitor} from '@/lib/sales-monitor';
import {salesRep,salesStaff,salesSubmission,salesScope} from '@/lib/sales';
import {syncSalesTasks} from '@/lib/sales-tasks';
import {requireAccess,checkOrigin,accessResponse} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {boundedBody} from '@/lib/firmware-storage';
import {memberId,dayAt} from '@/lib/duties';
import {fail,req,txt,list,entity,date,past,amount,role,isAgent,warehouse} from '@/lib/after-sales';
import {domainWriteAccess} from '@/lib/service-access';
import {supplyLock} from '@/lib/sourcing';
import {transportManager,transportDriver,transportDriverPreview,transportDriverCanAct,transportFinance,transportEntry,transportAccess,transportCanSee,transportPublic,transportFiles,sourceSummary,purchaseReceiver,canRequest,sourceReady,syncTransportTasks} from '@/lib/transport';
import {driverPreviewActions,transportForms,transportActions,transportHelp,transportDriverHelp} from '@/lib/transport-contract';
import {checkTransportChecklist,checkTransportBlocker,checkVehicleReading} from '@/lib/transport-driver';
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
async function get(request:Request){try{const u=await requireAccess();if(request.headers.get('X-Transport-Account')&&request.headers.get('X-Transport-Account')!==u.userId)fail('حساب ورود تغییر کرده است؛ پیش‌نویس برای این حساب نیست.',403);if(!transportEntry(u))fail('دسترسی تدارکات ندارید.',403);const mid=await memberId(u),q=new URL(request.url).searchParams,id=q.get('id');if(id){const m=await transportAccess(u,id),operation=q.get('operation');if(q.has('label')){
  if(m.data.kind!=='sale'||!transportDriverCanAct(u,m,mid))fail('این مأموریت در اختیار شما نیست.',403);
  const label=(q.get('label')||'').trim();
  if(!label||label.length>3000)fail('برچسب معتبر نیست.');
  const mismatch=()=>fail('این برچسب با مأموریت جاری تطبیق ندارد.',404);
  const items=m.data.items as {deviceId:string;serial:string}[];
  let matches:{deviceId:string;serial:string}[];
  if(label.startsWith('NAFASYAR-SHIP/1:')){
   const parsed=parseShippingQr(label);
   if(!(m.data.sourceIds||[m.data.sourceId]).includes(parsed.saleId))return mismatch();
   const line:any=await storage().prepare("SELECT data FROM flow_entities WHERE type='sale' AND id=?").bind(parsed.saleId).first();
   const sale=line&&JSON.parse(line.data),pack=sale?.shippingPackages?.find((p:any)=>p.id===parsed.packageId);
   if(!pack||sale.transportId!==m.id)return mismatch();
   matches=items.filter(i=>pack.deviceIds.includes(i.deviceId));
   if(matches.length!==pack.deviceIds.length)return mismatch();
  }else{
   const key=boardLinkKey(label,new URL(request.url).origin);
   const serial=key?(await resolveBoardLink(storage(),key))?.serial:parseServiceDeviceQr(label);
   if(!serial)return mismatch();
   matches=items.filter(i=>i.serial===serial);
   if(matches.length!==1)return mismatch();
  }
  if(!matches.length)return mismatch();
  return json({items:matches.map(({deviceId,serial})=>({deviceId,serial}))});
 }if(operation){if(!/^[a-f0-9-]{36}$/i.test(operation))fail('شناسه عملیات معتبر نیست.');const prior:any=await storage().prepare('SELECT actor,payload FROM inventory_operations WHERE id=?').bind(operation).first(),file:any=await storage().prepare("SELECT data FROM flow_entities WHERE id=? AND type='transport_file'").bind(operation).first();const stored=prior&&prior.actor===u.userId&&JSON.parse(prior.payload).missionId===m.id,storedFile=file&&JSON.parse(file.data).actor===u.userId&&JSON.parse(file.data).missionId===m.id;return json({saved:!!(stored||storedFile),id:m.id,revision:m.revision});}return json({mission:await transportPublic(u,m),files:await transportFiles(u,m),scanItems:await transportScanItems(m.data.items||[])});}
 const missions=[];for(const m of await list('transport'))if(await transportCanSee(u,m,mid))missions.push(await transportPublic(u,m));const sources=[];
 for(const type of ['purchase_order','sale','as_shipment','as_claim','as_case']){
  const candidates=(await list(type)).filter(s=>sourceReady(s)&&!s.data.transportId);
  const allowed=await Promise.all(candidates.map(s=>canRequest(u,s)));
  const eligible=candidates.filter((_,index)=>allowed[index]);
  const groups=new Map<string,typeof eligible>();
  for(const s of eligible){
   const key=type==='sale'&&s.data.dispatchBatchId?s.data.dispatchBatchId:s.id;
   const group=groups.get(key)||[];group.push(s);groups.set(key,group);
  }
  for(const group of groups.values()){
   const summaries=await Promise.all(group.map(sourceSummary));
   const items=summaries.flatMap(summary=>summary.items);
   if(items.some(item=>item.quantity>0))sources.push({...summaries[0],items});
  }
 }
 const manager=transportManager(u),members=(await storage().prepare("SELECT id,name,permissions FROM app_members WHERE status='active'").all()).results as any[];
 const drivers=manager||purchaseTransportRequester(u)?members.filter(m=>{const p=storedAccessPermissions(m.permissions);return !p.serviceAgentId&&(p.transportRoles?.includes('driver')||p.flowRoles?.includes('logistics'));}).map(m=>({id:m.id,name:m.name})):[];
 const receivers=!transportDriverPreview(u)&&!isAgent(u)&&!salesRep(u)?members.filter(m=>{const p=storedAccessPermissions(m.permissions);return purchaseReceiver(p)||!p.serviceAgentId&&p.serviceRoles?.some((r:string)=>['intake','inventory','manager'].includes(r));}).map(m=>({id:m.id,name:m.name})):[];
 return json({missions,sources,drivers,receivers,vehicles:manager||purchaseTransportRequester(u)?await list('transport_vehicle'):[],vehicleReports:manager||transportDriver(u)?missions.flatMap(m=>(m.data.vehicleReports||[]).map((report:any)=>({...report,missionId:m.id,missionCode:m.data.code,vehicleName:m.data.vehicleName}))):[],driverPreview:transportDriverPreview(u),previewMissionId:u.profileReview?.missionId||'',parties:[],agents:manager?(await list('as_agent')).filter(a=>a.data.active).map(a=>({id:a.id,name:a.data.name})):[],me:mid,roles:{manager,driver:transportDriver(u),finance:transportFinance(u),agent:isAgent(u)||salesRep(u)},forms:transportForms,help:transportHelp+'\n'+transportDriverHelp});
 }catch(e){return accessResponse(e)||json({error:'دریافت تدارکات انجام نشد.'},503)}}
async function post(request:Request){try{checkOrigin(request);const u=await requireAccess();if(request.headers.get('X-Transport-Account')&&request.headers.get('X-Transport-Account')!==u.userId)fail('حساب ورود تغییر کرده است؛ پیش‌نویس برای این حساب نیست.',403);if(!transportEntry(u))fail('دسترسی تدارکات ندارید.',403);const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,100000))),mode=req(b.mode),op=req(b.id),db=storage(),now=new Date().toISOString(),mid=await memberId(u);if(!/^[a-f0-9-]{36}$/i.test(op)||!transportActions[mode])fail('شناسه یا عملیات معتبر نیست.');
 if(u.actingRole?.id==='driver'&&b.missionId!==u.actingRole.missionId)fail('مأموریت در محدودهٔ نقش نیست.',404);
 if(transportDriverPreview(u)){
  if(!driverPreviewActions.has(mode))fail('این عملیات در پیش‌نمایش راننده مجاز نیست.',403);
  if(u.profileReview?.missionId&&b.missionId!==u.profileReview.missionId)fail('مأموریت در محدودهٔ پیش‌نمایش نیست.',404);
 }
 const signature=JSON.stringify(b),prior:any=await db.prepare('SELECT * FROM inventory_operations WHERE id=?').bind(op).first();if(prior){if(prior.actor!==u.userId||prior.payload!==signature)fail('شناسه تکراری متفاوت.',409);return json({saved:true,repeated:true,id:b.missionId||b.vehicleId||b.partyId||op});}
 const stmts:D1PreparedStatement[]=[],checks=await supplyLock(db,op);let target=op;
 const guard=(sql:string,...args:any[])=>checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,op));
 const get=async(id:string,type:string)=>{const e=await entity(id,type);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',e.id,e.revision);return e;};
 const put=(id:string,type:string,data:any,old?:any)=>stmts.push(old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(data),now,id,old.revision):db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(id,type,JSON.stringify(data),now,now));
 const countMovements:CountMovement[]=[];
 const entry=(item:string,wh:string,delta:number)=>{countMovements.push({itemId:item,stage:wh,delta});stmts.push(db.prepare('INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,?,0) ON CONFLICT(id) DO NOTHING').bind(item+'@'+wh,item,wh),db.prepare('UPDATE inventory_balances SET quantity=quantity+? WHERE item_id=? AND warehouse=?').bind(delta,item,wh),db.prepare('INSERT INTO inventory_entries(id,operation_id,item_id,warehouse,delta) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),op,item,wh,delta));};
 const requireManager=()=>{if(!transportManager(u))fail('تخصیص و مدیریت فقط برای مسئول تدارکات مجاز است.',403);};
 const packs=(v:any)=>{const n=Number(v);if(!Number.isInteger(n)||n<1||n>10000)fail('تعداد بسته ۱ تا ۱۰۰۰۰ باشد.');return n;};
 async function staff(id:string,test:(p:any)=>boolean){const r:any=await db.prepare("SELECT * FROM app_members WHERE id=? AND status='active'").bind(id).first();if(!r||!test(storedAccessPermissions(r.permissions)))fail('مسئول فعال با دسترسی مناسب انتخاب کنید.');guard("EXISTS(SELECT 1 FROM app_members WHERE id=? AND status='active' AND permissions=?)",id,r.permissions);return r;}
 if(mode==='vehicle'){requireManager();const old=b.vehicleId?await get(req(b.vehicleId),'transport_vehicle'):null;if(old&&old.revision!==b.revision)fail('خودرو تغییر کرده است.',409);target=old?.id||op;const plate=req(b.plate,50),name=req(b.name,100);if(typeof b.active!=='boolean')fail('وضعیت خودرو مشخص شود.');guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='transport_vehicle' AND json_extract(data,'$.plate')=? AND id<>?)",plate,target);if(old&&b.active===false&& (await list('transport')).some(m=>m.data.vehicleId===old.id&&!['delivered','cancelled'].includes(m.data.state)))fail('خودرو مأموریت باز دارد.');put(target,'transport_vehicle',{name,plate,active:b.active},old);
 }else if(mode==='create'){const key=req(b.sourceKey,300),sep=key.indexOf(':'),kind=key.slice(0,sep),id=key.slice(sep+1);if(!['purchase_order','sale','as_shipment','as_claim','as_case'].includes(kind))fail('نوع مرجع معتبر نیست.');const s=await get(id,kind);if(!await canRequest(u,s))fail('مجوز درخواست این حمل را ندارید.',403);if(!sourceReady(s)||s.data.transportId)fail('مرجع آماده حمل نیست یا مأموریت دارد.',409);const sources=kind==='sale'&&s.data.dispatchBatchId?(await list('sale')).filter(line=>line.data.dispatchBatchId===s.data.dispatchBatchId):[s];
 for(const line of sources){
  if(!await canRequest(u,line))fail('یکی از حواله‌ها در دسترسی شما نیست.',403);
  if(!sourceReady(line)||line.data.transportId)fail('یکی از حواله‌های این ارسال آماده نیست یا به مأموریت دیگری وصل شده است.',409);
 }
 const summary=await sourceSummary(s);
 if(sources.length>1)summary.items=(await Promise.all(sources.map(sourceSummary))).flatMap(line=>line.items);
 const inbound=['purchase_order','as_claim','as_case'].includes(kind);if(!summary.items.some((i:any)=>i.quantity>0))fail('سفارش مانده قابل حمل ندارد.');if(summary.agentId){const a=await get(summary.agentId,'as_agent');if(!a.data.active)fail('نمایندگی غیرفعال است.');}if(kind==='sale')await get(s.data.salesAgentId||s.data.partyId,s.data.salesAgentId?'sales_agent':'party');
 const receiverId=txt(b.receiverId,200);if(inbound&&receiverId)await staff(receiverId,p=>kind==='purchase_order'?purchaseReceiver(p):!p.serviceAgentId&&p.serviceDomains?.includes(summary.domain)&&p.serviceRoles?.some((r:string)=>['manager',kind==='as_case'?'intake':'inventory'].includes(r)));if(inbound&&!receiverId&&!isAgent(u))fail('مسئول دریافت داخل شرکت تعیین شود.');if(!['carrier','direct'].includes(b.route))fail('روش حمل انتخاب شود.');const due=date(b.due);if(due<dayAt())fail('موعد جدید در گذشته نباشد.');
 put(op,'transport',{code:'TR-'+op.slice(0,8).toUpperCase(),kind,salesAgentId:summary.salesAgentId,dispatchActor:kind==='sale'?s.data.dispatchedActor||'':'',sourceId:s.id,sourceIds:sources.map(line=>line.id),serialHandover:kind==='sale'&&!!s.data.dispatchBatchId,...(kind==='sale'?{collectedDeviceIds:sources.flatMap(line=>line.data.acknowledgedDeviceIds||(line.data.acknowledgedAt?line.data.deviceIds:[]))}:{}),sourceRevision:s.revision,domain:summary.domain,purchaseRoute:summary.purchaseRoute,agentId:summary.agentId,inbound,items:summary.items,route:b.route,state:'requested',packages:kind==='sale'?sources.reduce((n,line)=>n+(line.data.shippingPackages?.length||line.data.deviceIds.length),0):packs(b.packages),pickup:req(b.pickup,1000),destination:req(kind==='sale'?summary.address:b.destination,1000),recipient:req(kind==='sale'?summary.name:b.recipient),phone:req(kind==='sale'?summary.phone:b.phone,50),due,receiverId,driverId:'',vehicleId:'',carrier:s.data.carrier||'',waybill:s.data.tracking||'',tracking:s.data.tracking||'',missingDocuments:false,notes:req(b.notes),expenses:[],history:[{mode,actor:u.userId,actorName:u.name,at:now,notes:txt(b.notes)}]});for(const line of sources)put(line.id,kind,{...line.data,transportId:op},line);
 }else{const m=await transportAccess(u,req(b.missionId));await get(m.id,'transport');if(m.revision!==b.revision)fail('مأموریت تغییر کرده است؛ تازه‌سازی کنید.',409);target=m.id;const d=m.data,optionalNotes=['checklist','assign'].includes(mode)||mode==='receipt'&&(b.result==='complete'||salesRep(u)&&d.kind==='sale'&&d.salesAgentId===u.permissions.salesAgentId),notes=optionalNotes?txt(b.notes,4000):req(b.notes,4000);const driver=()=>{if(!u.isAdmin&&!transportDriverCanAct(u,m,mid))fail('فقط راننده تعیین‌شده مجاز است.',403);};const open=()=>{if(['delivered','cancelled'].includes(d.state))fail('مأموریت بسته شده است.');};let detail:any={};
 const sourceSales=()=>Promise.all((d.sourceIds||[d.sourceId]).map((id:string)=>get(id,'sale')));
 function selectedDevices(previous:string[]){
  const expected:string[]=d.items.map((item:any)=>item.deviceId);
  const chosen=b.deviceIds;
  if(!Array.isArray(chosen)||new Set(chosen).size!==chosen.length||chosen.some(id=>typeof id!=='string'||!expected.includes(id)||previous.includes(id)))fail('سریال‌های این نوبت باید از فهرست مانده و غیرتکراری باشند.');
  return {chosen:chosen as string[],pending:expected.filter(id=>!previous.includes(id)&&!chosen.includes(id))};
 }
 if(['assign','cancel'].includes(mode)&&d.autoDispatch&&d.collectedDeviceIds?.length)fail('بخشی از این بار دریافت شده است. ابتدا وضعیت دریافت را پیگیری کنید.',409);
 if(['collect','carrier','offer'].includes(mode)&&d.blocker?.state==='open')fail('ابتدا مانع باز را با مدرک رفع کنید.');
 if(mode==='checklist'){driver();if(d.state!=='assigned')fail('چک‌لیست برای مأموریت تخصیص‌یافته است.');const checks=checkTransportChecklist(b);d.checklist={...checks,packages:d.packages,items:d.items,by:u.userId,at:now};detail={checklist:d.checklist};
 }else if(mode==='blocker'){driver();open();if(d.blocker?.state==='open')fail('مانع باز قبلی را رفع کنید.',409);const reason=checkTransportBlocker(b.reason),retryDay=date(b.retryDay);if(retryDay<dayAt())fail('پیگیری بعدی در گذشته نباشد.');d.blocker={id:op,reason,retryDay,state:'open',notes,by:u.userId,at:now};detail={blocker:d.blocker};
 }else if(mode==='blocker_resolve'){if(!transportManager(u))driver();open();if(d.blocker?.state!=='open')fail('مانع بازی برای رفع وجود ندارد.');d.blocker={...d.blocker,state:'resolved',resolvedBy:u.userId,resolvedAt:now,resolution:notes};detail={blockerId:d.blocker.id};
 }else if(mode==='vehicle_report'){driver();if(d.state==='cancelled'||!d.vehicleId)fail('خودروی تخصیص‌یافته لازم است.');const reportDay=past(b.day);if(reportDay<m.created.slice(0,10))fail('گزارش خودرو قبل از مأموریت نباشد.');const reading=checkVehicleReading(b.reportKind,b.odometer,b.fuelLitres);if((d.vehicleReports||[]).length>=500)fail('ظرفیت گزارش این مأموریت تکمیل شده.');
 const existing=(await list('transport')).flatMap(m=>m.data.vehicleId===d.vehicleId?(m.data.vehicleReports||[]):[]).filter((r:any)=>r.odometer!==undefined);
 if(reading.odometer!==undefined){const before=existing.filter((r:any)=>r.day<=reportDay),after=existing.filter((r:any)=>r.day>reportDay);if(before.some((r:any)=>r.odometer>reading.odometer!)||after.some((r:any)=>r.odometer<reading.odometer!))fail('کیلومتر با قرائت‌های قبل یا بعد خودرو سازگار نیست.');}
 const report={id:op,kind:b.reportKind,day:reportDay,...reading,notes,by:u.userId,at:now,...(b.reportKind==='fuel'?{fuelCostRial:amount(b.fuelCostRial),reference:req(b.reference,300)}:{})};d.vehicleReports=[...(d.vehicleReports||[]),report];detail={report};
 }else if(mode==='assign'){requireManager();open();if(!['requested','assigned'].includes(d.state))fail('پس از دریافت فیزیکی، تغییر راننده مجاز نیست.');const a=await staff(req(b.driverId),p=>!p.serviceAgentId&&(p.transportRoles?.includes('driver')||p.flowRoles?.includes('logistics'))),v=await get(req(b.vehicleId),'transport_vehicle');if(!v.data.active)fail('خودرو غیرفعال است.');const due=date(b.due);if(due<dayAt())fail('موعد در گذشته نباشد.');if(d.inbound&&!d.receiverId){const rid=req(b.receiverId);await staff(rid,p=>d.kind==='purchase_order'?purchaseReceiver(p):!p.serviceAgentId&&p.serviceDomains?.includes(d.domain)&&p.serviceRoles?.some((r:string)=>['manager',d.kind==='as_case'?'intake':'inventory'].includes(r)));d.receiverId=rid;}detail={previousDriver:d.driverName||'',driver:a.name,vehicle:v.data.plate};d.driverId=a.id;d.driverName=a.name;d.vehicleId=v.id;d.vehicleName=v.data.name+' · '+v.data.plate;d.due=due;d.state='assigned';delete d.checklist;if(d.kind==='sale')for(const s of await sourceSales())put(s.id,s.type,{...s.data,carrierId:a.id,carrierSubject:a.subject||'',carrierName:a.name},s);
 }else if(mode==='collect'){
 driver();if(d.state!=='assigned')fail('مأموریت تخصیص‌یافته لازم است.');
 if(!d.checklist)fail('چک‌لیست پیش از حرکت را ثبت کنید.');checkTransportChecklist(d.checklist);
 const actual=past(b.day);if(actual<m.created.slice(0,10))fail('دریافت قبل از درخواست نیست.');
 const serialBased=d.kind==='sale'&&(d.serialHandover||!!d.salesAgentId||b.deviceIds!==undefined)&&d.items.length>0&&d.items.every((item:any)=>item.deviceId);
 const selected=serialBased?selectedDevices(d.collectedDeviceIds||[]):null;
 if(selected&&!selected.chosen.length&&selected.pending.length)fail('سریال کارتن‌های دریافت‌شده را علامت بزنید.');
 const n=selected?selected.chosen.length:packs(b.packages);
 if(!selected&&d.kind!=='purchase_order'&&n!==d.packages)fail('تعداد بسته با مأموریت متفاوت است؛ پیش از دریافت با مسئول تدارکات هماهنگ کنید.');
 if(d.kind==='purchase_order'){const photos=await transportFiles(u,m);if(!photos.some(f=>f.data.purpose==='condition'&&f.data.mime?.startsWith('image/')))fail('حداقل یک عکس بار را پیش از تأیید دریافت ثبت کنید.');if(n!==d.packages&&!txt(b.notes))fail('مغایرت تعداد بسته را توضیح دهید.');d.pickupDiscrepancy=n!==d.packages;d.actualPackages=n;}
 d.condition=req(b.condition);detail={packages:n,day:actual,condition:d.condition};
 if(selected){
  d.collectedDeviceIds=[...(d.collectedDeviceIds||[]),...selected.chosen];
  d.pickupShortageIds=selected.pending;detail={...detail,deviceIds:selected.chosen,pendingDeviceIds:selected.pending};
 }
 if(!selected?.pending.length){
  d.collectedDay=actual;d.state='collected';
  if(d.kind==='as_shipment'){const s=await get(d.sourceId,'as_shipment');if(s.data.exitDay&&s.data.exitDay!==actual)fail('تاریخ خروج قبلاً ثبت شده است.',409);put(s.id,s.type,{...s.data,exitDay:actual,exitedAt:now},s);}
  if(d.kind==='as_claim'){const s=await get(d.sourceId,'as_claim');if(!['awaiting_return','rejected','sent'].includes(s.data.state))fail('داغی در مرحله ارسال نیست.');put(s.id,s.type,{...s.data,state:'sent',sentDay:actual,sentAt:s.data.sentAt||now,tracking:s.data.tracking||d.code},s);}
  if(d.kind==='sale')for(const s of await sourceSales()){if(s.data.state!=='in_transit')fail('حواله در مسیر حمل نیست.');put(s.id,s.type,{...s.data,acknowledgedAt:now,acknowledgedBy:u.name,acknowledgedActor:u.userId,transportDriverId:d.driverId},s);}
 }
 }else if(mode==='carrier'||mode==='documents'){driver();if(d.state==='cancelled')fail('مأموریت لغو شده است.');if(d.route!=='carrier')fail('این مأموریت تحویل مستقیم است.');if(mode==='carrier'&&(d.inbound||d.state!=='collected'))fail('تحویل به باربری برای حمل خروجی دریافت‌شده است.');d.carrier=req(b.carrier);d.waybill=txt(b.waybill,300);d.tracking=txt(b.tracking,300);const files=await transportFiles(u,m);if(!d.waybill&&!files.some(f=>f.data.purpose==='waybill'))fail('شماره بارنامه یا تصویر آن لازم است.');d.missingDocuments=!d.waybill||!files.some(f=>f.data.purpose==='waybill');if(mode==='carrier'){const actual=past(b.day);if(actual<d.collectedDay)fail('تاریخ باربری قبل از دریافت نیست.');d.carrierDay=actual;d.state='carrier';if(d.kind==='as_shipment'){const s=await get(d.sourceId,'as_shipment');if(s.data.state!=='prepared')fail('بسته آماده نیست.');put(s.id,s.type,{...s.data,state:'shipped',carrier:d.carrier,tracking:d.tracking||d.waybill||d.code,eta:d.due,shippedAt:now},s);}}detail={carrier:d.carrier,waybill:d.waybill,tracking:d.tracking};
 }else if(mode==='offer'){driver();if(d.state!=='collected'||!d.inbound&&d.route!=='direct')fail('محموله قابل تحویل مستقیم نیست.');d.handoverTo=req(b.handoverTo);d.offeredDay=past(b.day);if(d.offeredDay<d.collectedDay)fail('تاریخ تحویل قبل از دریافت نیست.');d.state='offered';detail={handoverTo:d.handoverTo,day:d.offeredDay};
 }else if(mode==='receipt'){open();const delegated=!salesRep(u)&&salesStaff(u)&&d.kind==='sale'&&!d.inbound&&!!d.salesAgentId;let submission:any=null;if(delegated){if(b.confirmed!==true)fail('تأیید صریح ثبت دریافت از طرف نماینده لازم است.');await salesScope(u,d.salesAgentId);const source=await get(d.sourceId,'sale');if(source.data.salesAgentId!==d.salesAgentId||source.data.transportId!==m.id)fail('نماینده و مرجع حمل منطبق نیست.',409);submission=salesSubmission(u,d.salesAgentId,b.requestSource,now);}if(!['carrier','offered'].includes(d.state)&&!(b.packageId&&d.state==='disputed'&&['carrier','offered'].includes(d.previousState)))fail('محموله هنوز به مرحله دریافت مقصد نرسیده.');if(d.inbound){if(!u.isAdmin&&(mid!==d.receiverId||(d.kind==='purchase_order'?!purchaseReceiver(u.permissions):!domainWriteAccess(u,d.domain)||!role(u,d.kind==='as_case'?'intake':'inventory'))))fail('فقط مسئول دریافت مقصد مجاز است.',403);}else if(!u.isAdmin){const allowed=delegated||salesRep(u)&&d.salesAgentId===u.permissions.salesAgentId||isAgent(u)&&d.agentId===u.permissions.serviceAgentId||transportManager(u)&&!d.agentId&&!d.salesAgentId;if(!allowed)fail('تأیید نهایی با نماینده مقصد است؛ برای مقصد فاقد حساب مسئول تدارکات رسید را ثبت می‌کند.',403);}
 const serialBased=d.kind==='sale'&&(d.serialHandover||!!d.salesAgentId||b.deviceIds!==undefined)&&d.items.length>0&&d.items.every((item:any)=>item.deviceId);
 let packageScope:string[]|undefined;
 if(b.packageId){if(d.kind!=='sale')fail('بسته مربوط به فروش نیست.');const sales=await sourceSales(),p=sales.flatMap(s=>s.data.shippingPackages||[]).find((p:any)=>p.id===b.packageId);if(!p)fail('بسته در این مأموریت نیست.',404);packageScope=p.deviceIds;if(p.deviceIds.every((did:string)=>(d.receivedDeviceIds||[]).includes(did)))fail('دریافت این بسته قبلاً ثبت شده است.',409);}
 const selected=serialBased?(packageScope?packageReceiptSelection(d.items.map((i:any)=>i.deviceId),d.receivedDeviceIds||[],b.deviceIds,packageScope):selectedDevices(d.receivedDeviceIds||[])):null;
 const localPending=selected?(packageScope?(selected as any).missing:selected.pending):[];
 if(packageScope&&b.confirmed!==true)fail('تأیید صریح دریافت بسته لازم است.');
 if(localPending.length&&!notes)fail('برای سریال‌های بدون تأیید، توضیح مغایرت لازم است.');
 const n=selected?selected.chosen.length:packs(b.packages),actual=past(b.day);if(actual<(d.carrierDay||d.offeredDay||d.collectedDay))fail('دریافت قبل از تحویل نیست.');if(!['complete','shortage','damage'].includes(b.result))fail('نتیجه دریافت انتخاب شود.');if(b.result==='complete'&&(selected?localPending.length>0:n!==d.packages))fail('تعداد کامل با تعداد محموله برابر نیست.');const files=await transportFiles(u,m);if(needsSalesWaybill(d)&&!files.some(f=>f.data.purpose==='waybill'))fail('ابتدا فایل بارنامه باید بارگذاری شود.',409);if(!d.agentId&&!d.salesAgentId&&!d.inbound&&!files.some(f=>f.data.purpose==='receipt'))fail('برای تأیید مقصد فاقد حساب، رسید تحویل را بارگذاری کنید.');if(delegated&&!files.some(f=>f.id===b.receiptFileId&&f.data.missionId===m.id&&(f.data.purpose==='receipt'||b.result!=='complete'&&f.data.purpose==='condition')))fail('مدرک دریافت همین محموله را بارگذاری و انتخاب کنید.');d.receipt={packages:n,day:actual,result:b.result,by:u.userId,byName:u.name,notes,...(submission?{submission,fileId:b.receiptFileId}:{})};detail=d.receipt;
 if(selected){
  const sales=await sourceSales();
  if(sales.some((line:any)=>line.data.transportId!==m.id||line.data.state!=='in_transit'))fail('حوالهٔ حمل تغییر کرده است.',409);
  const byDevice=new Map<string,any>();
  for(const line of sales)for(const id of line.data.deviceIds)byDevice.set(id,line);
  if(!localPending.length&&b.result!=='complete')fail('همهٔ سریال‌ها انتخاب شده‌اند. نتیجهٔ دریافت کامل را ثبت کنید.');
  for(const id of selected.chosen){
   const s=byDevice.get(id);
   if(!s)fail('سریال با حواله منطبق نیست.',409);
   const consignment=s.data.deliveryMode==='consignment';
   const build=await get(id,'build');
   if(build.data.state!=='in_transit'||build.data.saleId!==s.id)fail('سریال با حواله منطبق نیست.',409);
   entry(id,'in_transit',-1000);
   if(consignment)entry(id,'consignment:'+s.data.salesAgentId,1000);
   else stmts.push(...await saleDeliveryAccounting(db,s,id,actual,u.userId));
   put(id,'build',{...build.data,...(consignment?{state:'consigned',consignmentAgentId:s.data.salesAgentId,consignedAt:now}:{state:'delivered',deliveredAt:now})},build);
   stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'event',?,?)").bind(crypto.randomUUID(),JSON.stringify({device:id,stage:consignment?'دریافت در موجودی امانی شعبه':'تحویل مقصد',date:actual,operator:u.name,transportId:m.id,notes}),now));
  }
  d.receivedDeviceIds=[...(d.receivedDeviceIds||[]),...selected.chosen];
  d.destinationShortageIds=[...new Set([...(d.destinationShortageIds||[]).filter((did:string)=>!selected.chosen.includes(did)),...localPending])];detail={...detail,deviceIds:selected.chosen,pendingDeviceIds:localPending,...(packageScope?{packageId:b.packageId}:{})};
  if(packageScope)d.packageReceipts=[...(d.packageReceipts||[]),{packageId:b.packageId,deviceIds:selected.chosen,missing:localPending,notes,by:u.userId,at:now}];
  if(d.destinationShortageIds.length){if(d.state!=='disputed')d.previousState=d.state;d.state='disputed';}
  else if(!selected.pending.length){for(const orderId of [...new Set(sales.map(s=>s.data.salesOrderId).filter(Boolean))] as string[])stmts.push(...await productionDeliveryStatements(db,op,orderId,sales.filter(s=>s.data.salesOrderId===orderId).map(s=>s.id),now,actual));d.state='delivered';d.deliveredAt=now;for(const s of sales)put(s.id,s.type,{...s.data,state:s.data.deliveryMode==='consignment'?'consignment_received':'delivered',deliveredAt:now,deliveredBy:u.userId},s);}
 }else if(b.result!=='complete'){d.previousState=d.state;d.state='disputed';}
 else {const s=await get(d.sourceId,d.kind);if(s.data.transportId!==m.id)fail('ارتباط مرجع حمل تغییر کرده است.',409);
 if(d.kind==='sale'){if(s.data.salesOrderId)stmts.push(...await productionDeliveryStatements(db,op,s.data.salesOrderId,[s.id],now,actual));if(s.data.state!=='in_transit')fail('حواله قبلاً دریافت شده است.',409);const consignment=s.data.deliveryMode==='consignment';for(const id of s.data.deviceIds){const build=await get(id,'build');if(build.data.state!=='in_transit'||build.data.saleId!==s.id)fail('سریال با حواله منطبق نیست.');entry(id,'in_transit',-1000);if(consignment){entry(id,'consignment:'+s.data.salesAgentId,1000);put(id,'build',{...build.data,state:'consigned',consignmentAgentId:s.data.salesAgentId,consignedAt:now},build);}else{put(id,'build',{...build.data,state:'delivered',deliveredAt:now},build);stmts.push(...await saleDeliveryAccounting(db,s,id,actual,u.userId));}stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'event',?,?)").bind(crypto.randomUUID(),JSON.stringify({device:id,stage:consignment?'دریافت در موجودی امانی شعبه':'تحویل مقصد',date:actual,operator:u.name,transportId:m.id,notes}),now));}put(s.id,s.type,{...s.data,state:consignment?'consignment_received':'delivered',deliveredAt:now,deliveredBy:u.userId},s);
 }else if(d.kind==='as_shipment'){if(!['prepared','shipped'].includes(s.data.state))fail('بسته قبلاً دریافت شده است.',409);const o=await get(s.data.orderId,'as_order');for(const [i,l] of s.data.lines.entries()){entry(l.batchId,'service:transit:'+s.id,-l.quantity);entry(l.batchId,warehouse(s.data.agentId,s.data.domain),l.quantity);stmts.push(db.prepare('INSERT INTO service_lots(id,owner,domain,batch_id,order_id,line_id,quantity,unit_rial,created) VALUES(?,?,?,?,?,?,?,?,?)').bind(s.id+':'+i,s.data.agentId,s.data.domain,l.batchId,o.id,l.lineId,l.quantity,l.unitRial,now));const line=o.data.lines.find((x:any)=>x.id===l.lineId);if(!line)fail('ردیف سفارش یافت نشد.');line.received+=l.quantity;}if(o.data.lines.every((l:any)=>l.received===l.quantity))o.data.state='received';put(o.id,o.type,o.data,o);put(s.id,s.type,{...s.data,state:'received',receivedAt:now,receivedBy:u.userId},s);
 }else if(d.kind==='as_claim'){if(!['sent','awaiting_return'].includes(s.data.state))fail('داغی قبلاً دریافت یا بررسی شده است.');put(s.id,s.type,{...s.data,state:'received',receivedDay:actual,receivedAt:now,receivedBy:u.userId,location:req(b.location,100)},s);
 }else if(d.kind==='purchase_order'){if(!sourceReady(s))fail('سفارش خرید دیگر قابل دریافت نیست.');put(s.id,s.type,{...s.data,physicalArrival:{day:actual,by:u.userId,transportId:m.id,packages:n,notes},transportHistory:[...(s.data.transportHistory||[]),{transportId:m.id,day:actual,packages:n}]},s);
 }else put(s.id,s.type,{...s.data,physicalArrival:{day:actual,by:u.userId,transportId:m.id,notes}},s);
 d.state='delivered';d.deliveredAt=now;}
 }else if(mode==='resolve'){
 if(d.state!=='disputed')fail('مغایرت باز لازم است.');
 const assignments:Record<string,string>={...d.shortageAssignments};
 if(['warehouse','finance','reviewed'].includes(b.resolution)){
  const ids=b.deviceIds;
  if(d.kind!=='sale'||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!d.destinationShortageIds?.includes(id)))fail('فقط سریال‌های نرسیده را برای پیگیری انتخاب کنید.');
  if(b.resolution==='reviewed'){
   if(ids.some(id=>assignments[id]==='finance'?!transportFinance(u):assignments[id]==='warehouse'?!u.isAdmin&&(!warehouseAccess(u,'finished')||d.dispatchActor!==u.userId):true))fail('پیگیری این سریال در مسئولیت شما نیست.',403);
   for(const id of ids)delete assignments[id];
  }else{
   requireManager();
   if(b.resolution==='warehouse'){
    d.dispatchActor ||= (await get(d.sourceId,'sale')).data.dispatchedActor;
    if(!d.dispatchActor)fail('ثبت‌کنندهٔ خروج برای این حواله مشخص نیست.');
   }
   if(ids.some(id=>assignments[id]))fail('بعضی سریال‌ها در حال پیگیری هستند.',409);
   for(const id of ids)assignments[id]=b.resolution;
  }
  d.shortageAssignments=assignments;detail={resolution:b.resolution,deviceIds:ids};
 }else{
  requireManager();if(!['retry','accepted'].includes(b.resolution)||Object.keys(assignments).length)fail('ابتدا نتیجهٔ بررسی سریال‌های ارجاع‌شده را ثبت کنید.');
  d.state=d.previousState||'offered';detail={resolution:b.resolution};
 }
 }else if(mode==='cancel'){requireManager();if(!['requested','assigned'].includes(d.state))fail('فقط پیش از دریافت فیزیکی قابل لغو است.');const sources=d.kind==='sale'?await sourceSales():[await get(d.sourceId,d.kind)];for(const s of sources)if(s.data.transportId===m.id){delete s.data.transportId;put(s.id,s.type,s.data,s);}d.state='cancelled';
 }else if(mode==='expense'){driver();if(d.state==='cancelled')fail('مأموریت لغو شده است.');const cost={id:op,amountRial:amount(b.amountRial),reference:req(b.reference,300),notes,state:'pending',byMember:mid,at:now};d.expenses.push(cost);detail=cost;
 }else if(mode==='expense_review'){if(!transportFinance(u))fail('تأیید هزینه با مالی است.',403);const cost=d.expenses.find((e:any)=>e.id===b.expenseId);if(!cost||cost.state!=='pending'||typeof b.approved!=='boolean')fail('هزینه بررسی‌نشده لازم است.');if(!u.isAdmin&&cost.byMember===mid)fail('ثبت‌کننده هزینه نمی‌تواند تأییدکننده خودش باشد.',403);cost.state=b.approved?'approved':'rejected';cost.reviewedBy=u.userId;cost.reviewNotes=notes;detail={expenseId:cost.id,approved:b.approved};}
 if(b.scannedCodes!==undefined){if(!['collect','offer','carrier','receipt'].includes(mode))fail('اسکن برای این مرحله مجاز نیست.');const scans=await checkTransportScans(d.items||[],b.scannedCodes);if(scans.some(scan=>{const item=d.items[scan.index];return item.deviceId&&(Array.isArray(b.deviceIds)&&!b.deviceIds.includes(item.deviceId)||['offer','carrier'].includes(mode)&&Array.isArray(d.collectedDeviceIds)&&!d.collectedDeviceIds.includes(item.deviceId))}))fail('اسکن سریال با اقلام همین مرحله سازگار نیست.');detail={...detail,scannedItems:scans}}
 d.history.push({mode,actor:u.userId,actorName:u.name,at:now,notes,...detail});put(m.id,'transport',d,m);
 }
 await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(op,'transport_'+mode,signature,u.userId,now),...checks,...await annualCountMovementStatements(db,op,b,countMovements),...stmts,db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,target,'transport_'+mode,signature,now)]);
 await drainAccountingQueue().catch(()=>{});
 let followup=true;try{await syncTransportTasks();await syncSalesTasks();await scanSalesMonitor({reports:false,source:'event'});}catch{followup=false;}return json({saved:true,id:target,followupPending:!followup});
 }catch(e){return accessResponse(e)||json({error:'ثبت حمل انجام نشد؛ وضعیت هم‌زمان تغییر کرده است. تازه‌سازی و بررسی کنید.'},409)}}

export const GET=withServiceRolePreview(withRepresentativeSample(get));
export const POST=withServiceRolePreview(withRepresentativeSample(post));
