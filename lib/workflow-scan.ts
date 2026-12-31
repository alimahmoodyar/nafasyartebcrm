import {awaitsLineReceipt,lineKeeper} from './line-opening';
import {warehouseEditData} from './warehouse-tree';
import {inspectableSerial,serialInspector} from './serial-qc';
import {resolveBoardLink} from './registered-board';
import {boardLinkKey,serviceDeviceQr} from './service-device-contract';
import {isWarehouseRoleWorkspace} from './employee-workspaces';
import {inventoryWorkspaceScope} from './member-cartable';
import type {Session} from './permissions';
import {AccessError,requireProfileAdmin} from './authorization';
import {centralKeeperRoot} from './warehouse-tree';
import {storage} from './storage';
import {flowRole,warehouseAccess} from './material-flow';
import {assistantActor,centralHelper} from './warehouse-assistance';
import {materialWarehouses,warehouseDirectory,warehouseMember,canReceiveWarehouse} from './material-warehouses';
import {internalWarehouseUser} from './warehouse-custody';
import {incomingQcForLabel} from './incoming-qc';
import {warehouseTarget} from './warehouse-workspace';
import {readReturnParcels} from './service-return-parcels';
import {driverReceiptAccess,canReceiveDriverReceipt} from './driver-receipts';
import {driverReceiptId,driverReceiptQr} from './driver-receipt-contract';
import {readOfficeService,officeServiceAccess} from './service-office';
import {transportDriver} from './transport';
import {GET as packages} from '@/app/api/finished-packages/route';
import {GET as driverWorkspace} from '@/app/api/transport/driver-workspace/route';
import {agencyScanWorkspace,customerScanWorkspace,lineManagerScanWorkspace,centralStoreScanWorkspace,helperScanWorkspace,lineStoreScanWorkspace,agencyCaseForms,agencyCaseFormAvailable,customerCaseForm,parseWorkflowLabel,type ScanAction,type ScanResult} from './workflow-scan-contract';
import {memberId} from './duties';
import {materialProfileWork} from './role-profiles';
import {domainWriteAccess} from './service-access';
import {serviceActions} from './after-sales-labels';
import {batchScanPassport} from './batch-scan-passport';

const external=(u:Session)=>!internalWarehouseUser(u);
const nav=(id:string,title:string,section:string,target:string):ScanAction=>({id,title,kind:'navigate',section,target});
async function response(r:Response){const data:any=await r.json();if(!r.ok)throw new AccessError(data.error||'در دسترسی این حساب نیست.',r.status);return data;}
async function transferActions(u:Session,itemId:string,kind:string,scope?:Awaited<ReturnType<typeof warehouseDirectory>>):Promise<ScanAction[]>{
 if(external(u)||!flowRole(u,'inventory')||!warehouseAccess(u,kind==='batch'?'raw':'finished'))return [];
 const ws=scope??await warehouseDirectory(),ids=ws.filter(w=>w.data.active&&!w.data.deletedAt&&warehouseMember(u,w,'inventory')).map(w=>w.id);
 const rows=(await storage().prepare("SELECT id,data FROM flow_entities WHERE type='warehouse_transfer' AND json_extract(data,'$.itemId')=? AND json_extract(data,'$.state')='pending' AND (json_extract(data,'$.toWarehouseId') IN (SELECT value FROM json_each(?)) OR json_extract(data,'$.fromWarehouseId') IN (SELECT value FROM json_each(?))) ORDER BY created,id LIMIT 21").bind(itemId,JSON.stringify(ids),JSON.stringify(ids)).all()).results as any[];
 if(rows.length>20)throw new AccessError('انتقال‌های متعدد وجود دارد؛ از فهرست انتقال‌ها انتخاب کنید.',409);
 return rows.map(r=>{
  const data=JSON.parse(r.data),incoming=ids.includes(data.toWarehouseId),warehouseId=incoming?data.toWarehouseId:data.fromWarehouseId;
  const amount=typeof data.quantity==='number'?(data.quantity/1000).toLocaleString('fa-IR')+' '+(data.unit||''):'';
  const detail=[amount.trim(),data.sourceLocation?.split('|').at(-1)].filter(Boolean).join(' · ');
  return {id:'transfer:'+r.id,title:incoming?'دریافت انتقال از انبار دیگر':'پیگیری انتقال به انبار دیگر',kind:'transfer',target:r.id,warehouseId,detail};
 });
}
async function assignedWorkspace(u:Session,workspace:string){
 if(u.actingRole)return u.actingRole.id===workspace?{warehouseIds:u.actingRole.warehouseIds}:undefined;
 if(u.profileReview)return u.profileReview.id===workspace?{warehouseIds:u.profileReview.warehouseIds}:undefined;
 const member=await memberId(u);
 const assignment=member?await storage().prepare("SELECT data FROM flow_entities WHERE id=? AND type='member_role_assignment'").bind('member-role-assignment:'+member).first<{data:string}>():null;
 const bindings=assignment?JSON.parse(assignment.data).bindings as {profileId:string;warehouseIds?:string[]}[]:[];
 return bindings.find(binding=>binding.profileId===workspace);
}
async function resolveAgencyScan(u:Session,label:ReturnType<typeof parseWorkflowLabel>):Promise<ScanResult>{
 const db=storage();
 if(!await assignedWorkspace(u,agencyScanWorkspace)||u.isAdmin||u.permissions.serviceAgentId||u.permissions.salesAgentId||u.permissions.hospitalCenterId||
    !domainWriteAccess(u,'home')||!u.permissions.serviceRoles?.includes('coordinator'))
  throw new AccessError('دسترسی نقش مسئول نمایندگی‌ها در این نشست فعال نیست.',403);

 if(label.kind==='return'){
  const d:any=await readReturnParcels(u,new URLSearchParams({code:label.code}));
  if(!d.canReview)throw new AccessError('کارتن در دسترسی این نقش نیست.',404);
  const carton=d.parcel.data.cartons[0];
  const title=d.canReceive&&['sent','with_driver','office_partial'].includes(carton?.state)?'دریافت کارتن در شرکت':
   d.claims.some((c:{state:string;reviewAllowed:boolean})=>c.state==='received'&&c.reviewAllowed)?'بررسی قطعات کارتن':'وضعیت و سابقهٔ کارتن';
  return {kind:label.kind,message:'کارتن داغی شناسایی شد.',actions:[{id:'return',kind:'return',title,code:label.code,expert:true}]};
 }
 if(label.kind==='device'||label.kind==='unknown'&&!/[:/\n]/.test(label.code)){
  const active="json_extract(data,'$.state') NOT IN ('closed','resolved','returned','declined')";
  const rows=await db.prepare(`SELECT id,data FROM flow_entities WHERE type='as_case' AND json_extract(data,'$.domain')='home'
   AND COALESCE(json_extract(data,'$.agentId'),'')<>'' AND json_extract(data,'$.serial')=? ORDER BY ${active} DESC,created DESC,id LIMIT 9`)
   .bind(label.code).all<{id:string;data:string}>();
  const cases=rows.results.map(row=>({...row,data:JSON.parse(row.data)}));
  const openCases=cases.filter(c=>!['closed','resolved','returned','declined'].includes(c.data.state));
  if(openCases.length>8)throw new AccessError('چند پروندهٔ باز وجود دارد. از فهرست پرونده‌ها انتخاب کنید.',409);
  const chosen=cases[0];
  const pendingClaim=chosen?.data.reportSubmittedAt&&!chosen.data.laborApproved?await db.prepare("SELECT id FROM flow_entities WHERE type='as_claim' AND json_extract(data,'$.caseId')=? AND COALESCE(json_extract(data,'$.state'),'')<>'credited' LIMIT 1").bind(chosen.id).first():null;
  const actions=openCases.length>1?openCases.map(c=>nav(c.id,'پروندهٔ '+c.id,'after-sales','service-case:'+c.id)):
   cases.length?agencyCaseForms.filter(mode=>agencyCaseFormAvailable(mode,cases[0].data,!pendingClaim)).map(mode=>
    nav(mode,serviceActions[mode],'after-sales','service-case-action:'+mode+':'+cases[0].id)):[];
  if(cases.length&&!actions.length)actions.push(nav(cases[0].id,'سابقهٔ پرونده دستگاه','after-sales','service-case:'+cases[0].id));
  if(actions.length)return {kind:label.kind,message:actions.length>1?'کار مرتبط با این کد را انتخاب کنید.':'پروندهٔ نمایندگی شناسایی شد.',actions};
 }
 throw new AccessError('برای این کد در نقش مسئول نمایندگی‌ها کاری در دسترس نیست.',404);
}
async function resolveCustomerScan(u:Session,label:ReturnType<typeof parseWorkflowLabel>):Promise<ScanResult>{
 const support=!!u.permissions.serviceRoles?.includes('support');
 const intake=!!u.permissions.serviceRoles?.includes('intake')&&canReceiveDriverReceipt(u,'home');
 if(!officeServiceAccess(u)||(!support&&!intake)||!await assignedWorkspace(u,customerScanWorkspace))
  throw new AccessError('دسترسی نقش پاسخ‌گویی مشتری در این نشست فعال نیست.',403);
 const db=storage();
 const officeCases="type='as_case' AND json_extract(data,'$.domain')='home' AND COALESCE(json_extract(data,'$.agentId'),'')=''";
 const open="json_extract(data,'$.state') NOT IN ('closed','resolved','returned')";
 const inaccessible=()=>new AccessError('برای این کد در نقش پاسخ‌گویی مشتری کاری در دسترس نیست.',404);
 const currentCase=(row:{id:string;data:string}):ScanAction=>{
  const mode=customerCaseForm(JSON.parse(row.data),{support,intake});
  return nav(row.id,mode?serviceActions[mode]:'مشاهدهٔ وضعیت پرونده','after-sales',
   mode?'service-office:action:'+mode+':'+row.id:'service-office:case:'+row.id);
 };
 const result=(kind:string,actions:ScanAction[]):ScanResult=>({kind,actions,message:actions.length>1?'پروندهٔ مرتبط را انتخاب کنید.':'کار مرتبط شناسایی شد.'});
 const shortReceipt=label.kind==='unknown'&&/^DR-[A-F0-9]{8}$/i.test(label.code);
 let receiptId=label.kind==='receipt'?label.code:label.kind==='unknown'?driverReceiptId(label.raw):'';
 if(shortReceipt){
  if(!intake)throw inaccessible();
  const matches=await db.prepare("SELECT id FROM flow_entities WHERE type='transport_receipt' AND json_extract(data,'$.domain')='home' AND json_extract(data,'$.code')=? LIMIT 2").bind(label.code.toUpperCase()).all<{id:string}>();
  if(matches.results.length>1)throw new AccessError('کد کوتاه یکتا نیست. QR کامل رسید را اسکن کنید.',409);
  if(!matches.results.length)throw inaccessible();
  receiptId=matches.results[0].id;
 }
 if(receiptId){
  if(!intake)throw inaccessible();
  const receipt=await driverReceiptAccess(u,receiptId);
  if(receipt.data.domain!=='home')throw inaccessible();
  if(receipt.data.state==='linked'){
   const row=await db.prepare('SELECT id,data FROM flow_entities WHERE '+officeCases+' AND id=?').bind(receipt.data.caseId||'').first<{id:string;data:string}>();
   if(!row)throw inaccessible();
   return result('receipt',[currentCase(row)]);
  }
  if(!['with_driver','received_office'].includes(receipt.data.state))throw inaccessible();
  const received=receipt.data.state==='received_office';
  return result('receipt',[{id:'receipt',kind:'receipt',title:received?'تکمیل پذیرش دستگاه':'تأیید تحویل دستگاه از راننده',
   code:driverReceiptQr(receiptId),intake:true,startOfficeIntake:received,domain:'home'}]);
 }
 if(label.kind!=='device'&&(label.kind!=='unknown'||label.code.length>160||/[:/\n]/.test(label.code)))throw inaccessible();
 const candidates=await db.prepare('SELECT id,data FROM flow_entities WHERE '+officeCases+" AND json_extract(data,'$.serial')=? ORDER BY ("+open+") DESC,created DESC,id LIMIT 9").bind(label.code).all<{id:string;data:string}>();
 const caseHistory=candidates.results;
 const active=caseHistory.filter(row=>!['closed','resolved','returned'].includes(JSON.parse(row.data).state));
 if(active.length>8)throw new AccessError('چند پروندهٔ باز برای دستگاه وجود دارد. پرونده را از فهرست تعمیرات انتخاب کنید.',409);
 if(active.length)return result(label.kind,active.length===1?[currentCase(active[0])]:active.map(row=>nav(row.id,'پروندهٔ '+row.id,'after-sales','service-office:case:'+row.id)));
 const device=caseHistory.length?null:await db.prepare("SELECT id FROM records WHERE kind='device' AND json_extract(payload,'$.code')=? LIMIT 1").bind(label.code).first();
 if(!caseHistory.length&&!device)throw inaccessible();
 if(intake){
  const otherActive=await db.prepare("SELECT id FROM flow_entities WHERE type='as_case' AND json_extract(data,'$.serial')=? AND "+open+" LIMIT 1").bind(label.code).first();
  if(otherActive)throw new AccessError('برای این دستگاه پروندهٔ بازی وجود دارد. پیش از پذیرش دوباره، پیگیری کنید.',409);
  return result(label.kind,[nav('intake','پذیرش نوبت جدید دستگاه','after-sales','service-office:intake:'+encodeURIComponent(label.code))]);
 }
 if(caseHistory.length)return result(label.kind,[currentCase(caseHistory[0])]);
 throw inaccessible();
}
async function resolveLineManagerScan(u:Session,label:ReturnType<typeof parseWorkflowLabel>):Promise<ScanResult>{
 if(external(u)||!flowRole(u,'production')||!await assignedWorkspace(u,lineManagerScanWorkspace))
  throw new AccessError('دسترسی نقش مسئول خط تولید در این نشست فعال نیست.',403);
 const missing=()=>new AccessError('برای این کد، کار مرتبطی در تولید پیدا نشد.',404);
 if(label.kind!=='device'&&(label.kind!=='unknown'||label.code.length>160||/[:/\n]/.test(label.code)))throw missing();
 const db=storage();
 const devices=await db.prepare("SELECT id FROM records WHERE kind='device' AND json_extract(payload,'$.code')=? LIMIT 2").bind(label.code).all<{id:string}>();
 if(devices.results.length>1)throw new AccessError('سریال یکتا نیست؛ بررسی شناسنامه لازم است.',409);
 const device=devices.results[0];
 if(!device)throw missing();
 const build=await db.prepare("SELECT id,data FROM flow_entities WHERE type='build' AND id=?").bind(device.id).first<{id:string;data:string}>();
 if(!build)throw missing();
 const work=materialProfileWork(lineManagerScanWorkspace,[{id:build.id,type:'build',data:JSON.parse(build.data)}]);
 const actions=work.length?work.map(row=>nav(row.id,row.title,row.section,row.target)):
  [nav('build-history','مشاهدهٔ وضعیت تولید دستگاه','warehouse',warehouseTarget('flow',device.id,'builds'))];
 return {kind:label.kind,message:'دستگاه در تولید شناسایی شد.',actions};
}
async function resolveLineStoreScan(u:Session,code:string,warehouseIds?:string[]):Promise<ScanResult>{
 const assignment=warehouseIds?{warehouseIds}:await assignedWorkspace(u,lineStoreScanWorkspace);
 if(external(u)||!assignment||!warehouseAccess(u,'line'))throw new AccessError('دسترسی نقش انبار خط تولید در این نشست فعال نیست.',403);
 const activeLines=(await warehouseDirectory()).filter(w=>w.data.active&&!w.data.deletedAt&&w.data.warehouseType==='production_line');
 const lines=activeLines.filter(w=>assignment.warehouseIds?.includes(w.id)&&warehouseMember(u,w,'inventory'));
 if(!lines.length)throw new AccessError('انبار خط تولید در مسئولیت این نقش نیست.',403);
 const missing=()=>new AccessError('این لیبل در موجودی یا کارهای باز انبار خط پیدا نشد.',404);
 const db=storage(),matches=await db.prepare("SELECT id,payload FROM records WHERE kind='batch' AND json_extract(payload,'$.code')=? LIMIT 2")
  .bind(code).all<{id:string;payload:string}>();
 if(matches.results.length!==1)throw missing();
 const batch=matches.results[0];
 const [balance,work]=await Promise.all([
  db.prepare("SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse='line' AND quantity>0").bind(batch.id).first(),
  db.prepare(`SELECT id,type,data FROM flow_entities WHERE
   (type='request' AND json_extract(data,'$.state')='awaiting_line_receipt' AND
    EXISTS(SELECT 1 FROM json_each(data,'$.allocations') WHERE json_extract(value,'$.batchId')=?))
   OR (type='line_return' AND json_extract(data,'$.state')='discrepancy' AND json_extract(data,'$.batchId')=?)
   ORDER BY created,id LIMIT 21`).bind(batch.id,batch.id).all<{id:string;type:string;data:string}>(),
 ]);
 if(work.results.length>20)throw new AccessError('کارهای باز متعدد است. کار را از کارتابل انبار خط انتخاب کنید.',409);
 const lineIds=new Set(lines.map(w=>w.id));
 const scopedRows=work.results.map(row=>({...row,data:JSON.parse(row.data)})).filter(row=>!warehouseIds||lineIds.has(row.data.lineWarehouseId||(activeLines.length===1?activeLines[0].id:'')));
 const actions=materialProfileWork(lineStoreScanWorkspace,scopedRows)
  .map(row=>({...nav(row.id,row.title,row.section,row.target),sourceId:row.sourceId,warehouseId:'line'}));
 if((!balance||warehouseIds&&activeLines.length!==1)&&!actions.length)throw missing();
 // The line ledger is shared. Its balance does not identify an individual physical line.
 const passport=await batchScanPassport(u,batch,[{id:'line',data:{name:'انبار خط تولید'}}],!warehouseIds||activeLines.length===1?['line']:[],true);
 return {kind:'batch',message:actions.length?'کار مرتبط با لیبل در انبار خط شناسایی شد.':'شناسنامهٔ کالای این بچ',actions,passport};
}
async function resolveHelperScan(u:Session,label:ReturnType<typeof parseWorkflowLabel>):Promise<ScanResult>{
 const denied=()=>new AccessError('دسترسی کمک‌انباردار انبار مرکزی فعال نیست.',403);
 const preview=u.profileReview?.id===helperScanWorkspace;
 if(u.isAdmin||(u.profileReview&&!preview)||u.rolePreview||external(u))throw denied();
 if(preview)await requireProfileAdmin();
 const missing=()=>new AccessError('این لیبل در کارها یا موجودی انبار مرکزی پیدا نشد.',404);
 if(label.kind!=='batch')throw missing();
 const db=storage();
 const stores=(await materialWarehouses()).filter(w=>w.data.active&&!w.data.deletedAt);
 const binding=u.actingRole?(u.actingRole.id===helperScanWorkspace?u.actingRole:null):preview?null:await centralHelper(db,await memberId(u),stores);
 const store=preview?centralKeeperRoot(stores):binding&&stores.find(w=>w.id===binding.warehouseId);
 if(!store)throw denied();
 const warehouseId=store.id;
 const records=await db.prepare("SELECT id,payload FROM records WHERE kind='batch' AND json_extract(payload,'$.code')=? LIMIT 2")
  .bind(label.code).all<{id:string;payload:string}>();
 if(records.results.length!==1)throw missing();
 const batch=records.results[0];
 // Only incoming transfers that the helper form accepts. Never return keeper actions.
 const transfers=(await db.prepare(`SELECT id,json_extract(data,'$.quantity') quantity,json_extract(data,'$.unit') unit
  FROM flow_entities WHERE type='warehouse_transfer' AND json_extract(data,'$.state')='pending'
   AND json_extract(data,'$.kind')='batch' AND json_extract(data,'$.itemId')=?
   AND json_extract(data,'$.toWarehouseId')=? AND COALESCE(json_extract(data,'$.officeRequest'),'') IN ('',0)
  ORDER BY created,id LIMIT 21`).bind(batch.id,warehouseId).all<{id:string;quantity:number;unit:string}>()).results;
 const passport=await batchScanPassport(assistantActor(u,warehouseId),batch,[store],transfers.length?[warehouseId]:[]);
 if(!passport)throw missing();
 passport.labelPhoto=true;
 if(preview)return {kind:'batch',passport,actions:[],message:'پیش‌نمایش شناسنامهٔ بچ انبار مرکزی'};
 const jobs=(await db.prepare(`SELECT id,json_extract(data,'$.kind') kind,json_extract(data,'$.state') state,
  json_extract(data,'$.action.transferId') transferId,json_extract(data,'$.quantity') quantity,json_extract(data,'$.unit') unit
  FROM flow_entities WHERE type='warehouse_helper_job' AND json_extract(data,'$.warehouseId')=?
   AND json_extract(data,'$.by')=? AND json_extract(data,'$.state') IN ('pending','returned')
   AND (json_extract(data,'$.itemId')=? OR json_extract(data,'$.action.transferId') IN (SELECT value FROM json_each(?))
    OR (json_extract(data,'$.kind')='dossier' AND ?<>'' AND json_extract(data,'$.materialId')=?))
  ORDER BY updated DESC,id LIMIT 21`).bind(warehouseId,u.userId,batch.id,JSON.stringify(transfers.map(t=>t.id)),passport.materialId,passport.materialId)
  .all<{id:string;kind:string;state:string;transferId?:string;quantity?:string;unit?:string}>()).results;
 if(transfers.length>20||jobs.length>20)throw new AccessError('کارهای این بچ زیاد است. از بخش گردش کالا یا سوابق من انتخاب کنید.',409);
 const titles:Record<string,string>={send:'آماده‌سازی خروج',receive:'دریافت انتقال',count:'شمارش',discrepancy:'گزارش مغایرت',dossier:'اصلاح شناسنامه'};
 const actions:ScanAction[]=jobs.map(j=>({
  id:'job:'+j.id,kind:'helper',target:j.id,warehouseId,sourceId:batch.id,
  title:(titles[j.kind]||'پیگیری درخواست')+' · '+(j.state==='returned'?'برگشت برای اصلاح':'در انتظار تأیید انباردار'),
  detail:[j.quantity,j.unit].filter(Boolean).join(' ')
 }));
 for(const t of transfers){
  if(jobs.some(j=>j.transferId===t.id))continue;
  actions.push({id:'receive:'+t.id,kind:'helper',target:t.id,section:'receive',warehouseId,sourceId:batch.id,
   title:'ثبت دریافت انتقال برای بررسی انباردار',detail:[(t.quantity/1000).toLocaleString('fa-IR'),t.unit].filter(Boolean).join(' ')});
 }
 return {kind:'batch',passport,actions,message:actions.length?'کارهای مرتبط با این بچ':'شناسنامهٔ کالای این بچ'};
}
async function resolveCentralStoreScan(u:Session,label:ReturnType<typeof parseWorkflowLabel>,warehouseIds?:string[]):Promise<ScanResult>{
 const assignment=warehouseIds?{warehouseIds}:await assignedWorkspace(u,centralStoreScanWorkspace);
 if(external(u)||!flowRole(u,'inventory')||!assignment)throw new AccessError('نقش مسئول انبار در این نشست فعال نیست.',403);
 const missing=()=>new AccessError('برای این کد در انبارهای این نقش کاری پیدا نشد.',404);
 const warehouses=(await warehouseDirectory()).filter(w=>assignment.warehouseIds?.includes(w.id)&&w.data.active&&!w.data.deletedAt&&warehouseMember(u,w,'inventory'));
 if(!warehouses.length)throw missing();
 const scope=JSON.stringify(warehouses.map(w=>w.id)),db=storage();
 type ScanRow={id:string;type:string;data:string};
 let candidates:ScanRow[];
 if(label.kind==='batch'){
  const records=await db.prepare("SELECT id,payload FROM records WHERE kind='batch' AND json_extract(payload,'$.code')=? LIMIT 2").bind(label.code).all<{id:string;payload:string}>();
  if(records.results.length!==1)throw missing();
  const record=records.results[0],batch=record.id;
  candidates=(await db.prepare(`SELECT id,type,data FROM flow_entities WHERE
   ((type='receipt' AND (id=? OR json_extract(data,'$.batchId')=?) AND json_extract(data,'$.state') IN ('awaiting_warehouse','awaiting_relabel'))
   OR (type='line_return' AND json_extract(data,'$.batchId')=? AND json_extract(data,'$.state') IN ('pending','resubmitted'))
   OR (type='request' AND json_extract(data,'$.state')='line_discrepancy' AND
    EXISTS(SELECT 1 FROM json_each(data,'$.allocations') a WHERE json_extract(a.value,'$.batchId')=?)))
   AND json_extract(data,'$.warehouseId') IN (SELECT value FROM json_each(?)) ORDER BY id LIMIT 21`)
   .bind(batch,batch,batch,batch,scope).all<ScanRow>()).results;
  if(candidates.length>20)throw new AccessError('چندین کار در جریان است. کار موردنظر را از کارتابل انبار انتخاب کنید.',409);
  const sources=candidates.map(row=>({...row,data:JSON.parse(row.data)}));
  const actions:ScanAction[]=materialProfileWork(centralStoreScanWorkspace,sources).map(row=>({
   ...nav(row.id,row.title,row.section,row.target),sourceId:row.sourceId,warehouseId:sources.find(source=>source.id===row.sourceId)?.data.warehouseId
  }));
  actions.push(...await transferActions(u,batch,'batch',warehouses));
  const passport=await batchScanPassport(u,record,warehouses,actions.flatMap(action=>action.warehouseId?[action.warehouseId]:[]));
  if(!passport&&!actions.length)throw missing();
  return {kind:'batch',message:actions.length>1?'فرایند موردنظر را انتخاب کنید.':actions.length?'فرایند مرتبط با لیبل شناسایی شد.':'شناسنامهٔ کالای این بچ',actions,passport};
 }else if(label.kind==='device'||label.kind==='unknown'&&label.code.length<=160&&!/[:/\n]/.test(label.code)){
  if(!warehouseAccess(u,'finished'))throw missing();
  const records=await db.prepare("SELECT id FROM records WHERE kind='device' AND json_extract(payload,'$.code')=? LIMIT 2").bind(label.code).all<{id:string}>();
  if(records.results.length!==1)throw missing();
  candidates=(await db.prepare(`SELECT id,type,data FROM flow_entities WHERE type='handoff'
   AND json_extract(data,'$.state')='pending' AND EXISTS(SELECT 1 FROM json_each(data,'$.pending') WHERE value=?)
   AND json_extract(data,'$.warehouseId') IN (SELECT value FROM json_each(?)) ORDER BY id LIMIT 21`)
   .bind(records.results[0].id,scope).all<ScanRow>()).results;
  if(!candidates.length){
   // Resolve only the scanned serial. Match the inventory report's physical
   // store and finished-goods grant before offering the read-only passport.
   const id=records.results[0].id;
   const stocked=await db.prepare(`SELECT 1 FROM inventory_balances b
    JOIN flow_entities f ON f.id=b.item_id AND f.type='build'
    WHERE b.item_id=? AND b.warehouse='finished' AND b.quantity>0
    AND json_extract(f.data,'$.warehouseId') IN (SELECT value FROM json_each(?)) LIMIT 1`).bind(id,scope).first();
   if(stocked)return {kind:'device',message:'شناسنامهٔ محصول نهایی',
    actions:[nav('product:'+id,'شناسنامهٔ محصول نهایی','warehouse',warehouseTarget('fulfillment','device-passport:'+id,'sales'))]};
   const historical=await db.prepare(`SELECT 1 FROM records r LEFT JOIN flow_entities f ON f.id=r.id AND f.type='build'
    WHERE r.id=? AND coalesce(nullif(json_extract(f.data,'$.warehouseId'),''),json_extract(r.payload,'$.warehouseId'))
     IN (SELECT value FROM json_each(?))`).bind(id,scope).first();
   if(historical)return {kind:'device',message:'سوابق محصول',
    actions:[nav('history:'+id,'مشاهدهٔ سوابق سریال','warehouse',warehouseTarget('batch','history:'+JSON.stringify({itemId:id}),'batches'))]};
  }
 }else throw missing();
 if(candidates.length>20)throw new AccessError('چندین کار در جریان است. کار موردنظر را از کارتابل انبار انتخاب کنید.',409);
 const work=materialProfileWork(centralStoreScanWorkspace,candidates.map(row=>({...row,data:JSON.parse(row.data)})));
 if(!work.length)throw missing();
 return {kind:label.kind,message:work.length===1?'کار مرتبط با لیبل شناسایی شد.':'کار موردنظر را انتخاب کنید.',
  actions:work.map(row=>{
    const h=candidates.find(c=>c.id===row.sourceId&&c.type==='handoff');
    return h&&JSON.parse(h.data).serialTransfer===true?{...nav('serial-in:'+h.id,row.title,row.section,row.target),code:label.code}:nav(row.id,row.title,row.section,row.target);
   })};
}
/** Read-only resolution. All subsequent writes still execute the owning domain's guards. */
export async function resolveWorkflowScan(u:Session,raw:string,origin:string,workspace=''):Promise<ScanResult>{
 if(raw.includes('/warranty/activate?')){
  const missing=()=>new AccessError('لینک دستگاه معتبر نیست.',404);
  const token=boardLinkKey(raw,origin);
  if(!token)throw missing();
  const pair=await resolveBoardLink(storage(),token);
  if(!pair)throw missing();
  raw=serviceDeviceQr(pair.serial);
 }
 let label:ReturnType<typeof parseWorkflowLabel>;try{label=parseWorkflowLabel(raw,origin)}catch(e){throw new AccessError((e as Error).message,400)}
 if(workspace===helperScanWorkspace)return resolveHelperScan(u,label);
 if(workspace===agencyScanWorkspace)return resolveAgencyScan(u,label);
 if(workspace===customerScanWorkspace)return resolveCustomerScan(u,label);
 if(workspace===lineManagerScanWorkspace)return resolveLineManagerScan(u,label);
 let lineScope:string[]|undefined;
 if(isWarehouseRoleWorkspace(workspace)){
  const scope=await inventoryWorkspaceScope(u,workspace);
  if(!scope)throw new AccessError('این انبار به حساب شما اختصاص ندارد.',403);
  if(scope.profileId!=='line-store')return resolveCentralStoreScan(u,label,[...scope.ids]);
  lineScope=[...scope.ids];
  if(label.kind==='batch')return resolveLineStoreScan(u,label.code,[...scope.ids]);
 }
 if(workspace===centralStoreScanWorkspace)return resolveCentralStoreScan(u,label);
 if(workspace===lineStoreScanWorkspace&&label.kind==='batch')return resolveLineStoreScan(u,label.code);
 const db=storage(),actions:ScanAction[]=[];
 if(label.kind==='asset'){
  const {accessWorkflowAsset}=await import('./asset-workflow');const {r}=await accessWorkflowAsset(u,label.code);
  return {kind:'asset',message:r.data.lifecycle==='disposed'?'این مال از چرخه خارج شده؛ سابقه حفظ است.':'شناسنامه و اقدامات مجاز همین مال',actions:[{id:'asset',title:'اموال و تحویل / سرویس',kind:'asset',target:r.id,code:label.raw}]};
 }
 if(label.kind==='shipping'){
  const d=await response(await packages(new Request(origin+'/api/finished-packages?'+new URLSearchParams({code:label.code}))));
  actions.push({id:'shipping',title:d.pickup?.allowed?'دریافت بسته از انبار و ادامهٔ حمل':'مشاهدهٔ بسته و دریافت مقصد',kind:'shipping',code:label.code,driver:!!d.pickup?.allowed});
  return {kind:label.kind,message:'سریال‌ها و وضعیت همین بسته؛ دریافت‌های قبلی دوباره ثبت نمی‌شوند.',actions};
 }
 if(label.kind==='return'){
  const d:any=await readReturnParcels(u,new URLSearchParams({code:label.code}));
  actions.push({id:'return',title:d.canReview?'دریافت و بررسی داغی‌ها':d.canCollect?'دریافت کارتن از باربری':'وضعیت کارتن داغی',kind:'return',code:label.code,driver:transportDriver(u)&&!d.canReview,expert:!!d.canReview});
  return {kind:label.kind,message:'عملیات فقط روی اقلام همین کارتن انجام می‌شود.',actions};
 }
 if(label.kind==='receipt'){
  const r=await driverReceiptAccess(u,label.code),intake=canReceiveDriverReceipt(u,r.data.domain);
  return {kind:label.kind,message:'رسید تحویل دستگاه؛ مستقل از موجودی مواد اولیه.',actions:[{id:'receipt',title:intake?'تحویل از راننده و پذیرش دستگاه':'وضعیت رسید دستگاه',kind:'receipt',code:label.raw,intake,domain:r.data.domain}]};
 }
 if(label.kind==='batch'){
  if(external(u))throw new AccessError('این لیبل در دسترسی نقش فعلی نیست.',404);
  const bs=(await db.prepare("SELECT id,payload FROM records WHERE kind='batch' AND json_extract(payload,'$.code')=? LIMIT 2").bind(label.code).all<{id:string;payload:string}>()).results;
  if(!bs.length){const retired=await db.prepare("SELECT r.id FROM flow_entities r,json_each(r.data,'$.identityHistory') h WHERE r.type='receipt' AND json_array_length(r.data,'$.identityHistory')>0 AND json_extract(h.value,'$.from.code')=? LIMIT 1").bind(label.code).first();throw new AccessError(retired?'این لیبل باطل شده است؛ لیبل اصلاح‌شده را دریافت کنید.':'لیبل داخلی پیدا نشد؛ دریافت جدید ایجاد نشد.',retired?410:404)}
  if(bs.length!==1)throw new AccessError('کد بچ یکتا نیست؛ تعیین ردیف لازم است.',409);
  const id=bs[0].id,rs=(await db.prepare("SELECT id,data FROM flow_entities WHERE type='receipt' AND id=? UNION ALL SELECT id,data FROM flow_entities WHERE type='receipt' AND json_extract(data,'$.batchId')=? AND id<>? LIMIT 2").bind(id,id,id).all()).results as any[];
  actions.push(...await transferActions(u,id,'batch'));
  if(rs.length>1)throw new AccessError('اتصال لیبل به رسید یکتا نیست.',409);
  if(flowRole(u,'qc')){try{const q=await incomingQcForLabel(u,label.raw,origin);if(q.receipt)actions.push({...nav('qc',q.canInspect?'کنترل کیفیت همین ردیف':'وضعیت کنترل کیفیت','warehouse',warehouseTarget('flow','qc-scan:'+encodeURIComponent(label.code),'receipts')),sourceId:q.receipt.id})}catch(e){if(!(e instanceof AccessError)||![403,404].includes(e.status))throw e}}
  const ws=flowRole(u,'inventory')?(await warehouseDirectory()).filter(w=>w.data.active&&!w.data.deletedAt&&warehouseMember(u,w,'inventory')):[];
  const passport=ws.length?await batchScanPassport(u,bs[0],ws,actions.flatMap(action=>action.warehouseId?[action.warehouseId]:[])):undefined;
  if(rs.length&&flowRole(u,'inventory')){const r=rs[0],d=JSON.parse(r.data);
   if((u.isAdmin||ws.some(w=>w.id===d.warehouseId))&&(!passport||['pending_qc','awaiting_qc_template','awaiting_warehouse','awaiting_relabel'].includes(d.state))){
    actions.push({...nav('warehouse',d.state==='awaiting_warehouse'?'دریافت و جانمایی':d.state==='awaiting_relabel'?'تعویض لیبل اصلاح‌شده':'مشاهدهٔ ردیف دریافت و کارهای مجاز','warehouse',warehouseTarget('flow',r.id,'receipts')),sourceId:r.id,warehouseId:d.warehouseId});
   }
  }
  if(!actions.length&&!passport)throw new AccessError('کار یا سابقهٔ مجازی برای این لیبل در نقش فعلی پیدا نشد.',404);
  return {kind:label.kind,message:actions.length?'ردیف ورودی شناسایی شد؛ فقط کارهای مجاز نقش فعلی نمایش داده می‌شوند.':'شناسنامهٔ کالای این بچ',actions,passport};
 }
 // Permanent device labels and legacy serials resolve to their current workflow.
 const serial=label.code;
 if(label.kind==='device'||label.kind==='unknown'&&serial.length<=160&&!/[:/\n]/.test(serial)){
  if(/^\d{6}$/.test(serial)&&!external(u)&&warehouseAccess(u,'line')&&(!workspace||lineScope||workspace===lineStoreScanWorkspace)){
   const lines=(await materialWarehouses()).map(w=>({...w,data:warehouseEditData(w)})).filter(w=>w.data.active&&!w.data.deletedAt&&w.data.warehouseType==='production_line');
   const assigned=lines.filter(w=>(!lineScope||lineScope.includes(w.id))&&lineKeeper(u,w));
   if(assigned.length){
    const row=await db.prepare("SELECT data FROM flow_entities WHERE type='build' AND id=?").bind('device:'+serial).first<{data:string}>();
    const d=row?JSON.parse(row.data):null,source=d?.openingWarehouse||d?.lineReceipt?.warehouseId;
    const allowed=source?assigned.some(w=>w.id===source):lines.length===1;
    const incoming=allowed&&(!d?await awaitsLineReceipt(db,serial):d.workflowVersion===3&&d.latestQc?.verdict==='pass'&&!d.lineReceived&&['prepared','assembled'].includes(d.state));
    const outgoing=allowed&&d?.latestQc?.serialQc&&d.latestQc.verdict==='pass'&&d.lineReceived&&d.state==='assembled'&&d.packagedAt;
    if(incoming||outgoing){
     const a={...nav(outgoing?'serial-out':'line-intake',outgoing?'افزودن به ارسال خط':'تحویل به انبار خط','routine-production','worker-custody:finished:device:'+serial),code:serial};
     if(workspace)return {kind:'device',message:a.title,actions:[a]};
     actions.push(a);
    }
   }
  }
  if(serialInspector(u)&&await inspectableSerial(db,serial)){
   actions.push({...nav('final-qc','کنترل کیفیت سریال '+serial,'flow','serial-qc:'+serial),code:serial});
  }
  if(officeServiceAccess(u)){const d=await readOfficeService(u,new URLSearchParams({serial}));if(label.kind==='device'||d.known){const active=d.rows.filter(r=>!['closed','resolved','returned'].includes(r.state));if(active.length>1)throw new AccessError('بیش از یک پروندهٔ باز برای این سریال وجود دارد؛ پرونده را از فهرست تعمیرات انتخاب کنید.',409);actions.push(nav('office',d.activeCaseId?(u.permissions.serviceRoles?.includes('technician')?d.activeRepairProgress:'پروندهٔ جاری تعمیر دستگاه'):(u.permissions.serviceRoles?.includes('technician')?'پروندهٔ تعمیر باز نیست · سوابق دستگاه':'سوابق و پذیرش دستگاه'),'after-sales',d.activeCaseId?'service-office:case:'+d.activeCaseId:'service-office:serial:'+encodeURIComponent(serial)));}}
  if(!external(u)&&(warehouseAccess(u,'finished')||flowRole(u,'production')||u.permissions.flowRoles?.includes('qc'))){
   const ds=(await db.prepare("SELECT id FROM records WHERE kind='device' AND json_extract(payload,'$.code')=? LIMIT 2").bind(serial).all()).results as any[];
   if(ds.length>1)throw new AccessError('سریال یکتا نیست؛ بررسی شناسنامه لازم است.',409);
   if(ds.length){const id=ds[0].id,ws=await warehouseDirectory(),ids=ws.filter(w=>w.data.active&&!w.data.deletedAt&&warehouseMember(u,w,'inventory')).map(w=>w.id);
    actions.push(...await transferActions(u,id,'device'));
    const build:any=await db.prepare("SELECT data FROM flow_entities WHERE type='build' AND id=?").bind(id).first();
    if(build){const b=JSON.parse(build.data);if(flowRole(u,'production')&&b.state==='planned')actions.push(nav('production','برگ تولید همین دستگاه','flow',id));if(!actions.some(a=>a.id==='final-qc')&&(u.isAdmin||u.permissions.flowRoles?.includes('qc'))&&['prepared','assembled'].includes(b.state)&&b.latestQc?.verdict!=='pass')actions.push(nav('final-qc','کنترل کیفیت محصول نهایی','flow',id));}
    const hs=(await db.prepare("SELECT id,data FROM flow_entities WHERE type='handoff' AND EXISTS(SELECT 1 FROM json_each(data,'$.deviceIds') WHERE value=?) AND (?=1 OR json_extract(data,'$.warehouseId') IN (SELECT value FROM json_each(?))) ORDER BY created DESC,id LIMIT 21").bind(id,u.isAdmin||flowRole(u,'production')?1:0,JSON.stringify(ids)).all()).results as any[];
    if(hs.length>20)throw new AccessError('سابقهٔ تحویل متعدد است؛ از کارتابل ردیف موردنظر را انتخاب کنید.',409);
    for(const h of hs){const d=JSON.parse(h.data);if(d.pending?.includes(id)||d.shortages?.[id]&&!['lost','recovered'].includes(d.shortages[id].stage))actions.push({...nav((d.serialTransfer&&d.pending?.includes(id)&&ids.includes(d.warehouseId)&&warehouseAccess(u,'finished')?'serial-in:':'handoff:')+h.id,'تحویل محصول نهایی · '+serial,'warehouse',warehouseTarget('fulfillment',h.id,'handoff-receive')),code:serial});}
    if(!actions.length&&hs.length)actions.push(nav('handoff-history','سابقهٔ تحویل محصول نهایی','warehouse',warehouseTarget('fulfillment',hs[0].id,'handoff-receive')));
   }
  }
  if(transportDriver(u)&&!external(u)){try{const d=await response(await driverWorkspace(new Request(origin+'/api/transport/driver-workspace?'+new URLSearchParams({code:serial}))));if(d.code){const found=await resolveWorkflowScan(u,d.code,origin);actions.push(...found.actions)}}catch(e){if(!(e instanceof AccessError)||![403,404].includes(e.status))throw e}}
 }
 if(actions.length)return {kind:label.kind,message:actions.length>1?'بیش از یک کار مجاز وجود دارد؛ مسیر موردنظر را انتخاب کنید.':'کار مرتبط با دستگاه آماده است.',actions};
 if(label.kind!=='unknown')throw new AccessError('برای این شناسه در نقش فعلی کار مجازی پیدا نشد.',404);
 const known=await db.prepare("SELECT id FROM records WHERE kind IN ('device','batch','product') AND json_extract(payload,'$.code')=? UNION ALL SELECT id FROM flow_entities WHERE type='as_case' AND json_extract(data,'$.serial')=? LIMIT 1").bind(serial,serial).first();
 if(known)throw new AccessError('این کد داخلی است؛ کار مجاز یا شناسهٔ دقیق‌تر لازم است. دریافت جدید ایجاد نشد.',404);
 // Unknown supplier QR is only evidence, never an inferred item/serial/quantity.
 if(!external(u)&&flowRole(u,'inventory')){const ws=await warehouseDirectory();if(ws.some(w=>w.data.active&&!w.data.deletedAt&&canReceiveWarehouse(u,w)))return {kind:'unknown',message:'کد شناخته نشد؛ کالا، تعداد و انبار را در فرم تعیین کنید. کد خارجی فقط مرجع است.',actions:[nav('identify','دریافت و تعیین ماهیت','warehouse',warehouseTarget('flow','external-receipt:'+encodeURIComponent(label.raw),'receipts'))]};}
 throw new AccessError('کد شناخته نشد؛ دریافت و تعیین ماهیت به مسئول مجاز انبار واگذار شود.',404);
}
