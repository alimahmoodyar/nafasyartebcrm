import {recordFailure} from '@/lib/mcp/read-protection';
import {requireAccess,checkOrigin,accessResponse,AccessError} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {boundedBody} from '@/lib/firmware-storage';
import {taskRequired as req,taskText as txt,dayAt,validDay} from '@/lib/duties';
import {materialAccountingCode,materialAccountingKey} from '@/lib/material-accounting-code';
import {asciiDigits} from '@/lib/batch-number';
import {scaled} from '@/lib/production';
import {supplierRead,supplierManage,supplierQuality,supplierCommercial,supplierRoute,supplierRows,supplierEntity,supplierIdentityView,supplierIdentityWrite,supplierLinkWrite,supplierHistoryWrite,supplierMetrics,supplierMetricsFrom,qualification,supplierEvidenceBlock,technicalAuthorities,technicalBlock} from '@/lib/suppliers';
import {supplierFields,supplierRegistrationFields,supplierStates,supplierRisks,supplierHelp,supplierSearchText,supplierSearchPhone} from '@/lib/supplier-contract';
import {sourcingPage,sourcingPageSize} from '@/lib/sourcing-list-page';
const json=(v:any,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}});
const fail=(s:string,status=400):never=>{throw new AccessError(s,status)};
export async function GET(request:Request){const started=Date.now();try{
 const u=await requireAccess();if(!supplierRead(u))fail('دسترسی تأمین‌کنندگان ندارید.',403);
 const query=new URL(request.url).searchParams,route=query.get('route')||'',materialId=query.get('material')||'';
 if(route&&!['domestic','foreign'].includes(route))fail('مسیر تأمین معتبر نیست.');
 if(route&&!supplierRoute(u,route))fail('دسترسی مسیر تأمین ندارید.',403);
 const view=query.get('view')||'',supplierId=query.get('supplier')||'';
 if(view==='link-counts'){
  const routes=['domestic','foreign'].filter(r=>(!route||r===route)&&supplierRoute(u,r));
  if(!routes.length)fail('دسترسی مسیر تأمین ندارید.',403);
  const counts=await storage().prepare(`SELECT COUNT(*) AS links,
    COUNT(DISTINCT s.id) AS suppliers,COUNT(DISTINCT m.id) AS materials,
    COUNT(DISTINCT NULLIF(trim(json_extract(m.data,'$.code')),'')) AS materialCodes,
    COUNT(CASE WHEN json_extract(l.data,'$.status')='approved' THEN 1 END) AS approvedLinks
    FROM flow_entities l
    JOIN flow_entities s ON s.id=json_extract(l.data,'$.supplierId') AND s.type='supplier'
    JOIN flow_entities m ON m.id=json_extract(l.data,'$.materialId') AND m.type='material'
    WHERE l.type='supplier_material'
    AND json_extract(s.data,'$.route') IN (SELECT value FROM json_each(?))
    AND coalesce(json_extract(s.data,'$.deletedAt'),'')=''
    AND coalesce(json_extract(m.data,'$.deletedAt'),'')=''
    AND coalesce(json_extract(l.data,'$.deletedAt'),'')=''`).bind(JSON.stringify(routes)).first();
  if(!counts)throw new Error('Supplier counts unavailable');
  return json({routes,asOf:new Date().toISOString(),allLinkStatuses:true,excludesArchived:true,...counts});
 }
 if(view&&!route)fail('مسیر تأمین برای این نما لازم است.');
 if(view&&!['list','detail','materials','similar'].includes(view))fail('نمای تأمین‌کنندگان معتبر نیست.');
 const permissions={canWriteHistory:supplierHistoryWrite(u),canImportVendors:u.isAdmin&&!u.profileReview&&route!=='foreign',canManage:route?supplierIdentityWrite(u,route):supplierManage(u),canQuality:supplierQuality(u),technicalAuthorities:technicalAuthorities(u),help:supplierHelp};
 const supplierView=(s:any)=>({...supplierIdentityView(u,s),canEditIdentity:supplierIdentityWrite(u,s.data.route),canLink:supplierLinkWrite(u,s.data.route)});
 if(view==='materials'){
  const materials=await supplierRows('material');
  return json({materials:materials.map(m=>({id:m.id,...m.data,revision:m.revision}))});
 }
 if(view==='list'||view==='similar'){
  const page=sourcingPage(query),search=supplierSearchText((query.get('search')||'').slice(0,160));
  const phone=/^[+\d\s()-]+$/.test(search)?supplierSearchPhone(search):'';
  const commercial=route!=='foreign'||supplierCommercial(u,route);
  const contact=commercial?" || ' ' || coalesce(json_extract(s.data,'$.city'),'') || ' ' || coalesce(json_extract(s.data,'$.contact'),'') || ' ' || coalesce(json_extract(s.data,'$.accountingVendorCode'),'')":"";
  const asciiDigitsSql=(sql:string)=>Array.from('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩').reduce((expr,digit,i)=>"replace("+expr+",'"+digit+"','"+i%10+"')",sql);
  const normalize=(sql:string)=>"replace(replace(replace(replace(lower("+sql+"),'ي','ی'),'ك','ک'),char(8204),' '),char(8205),' ')";
  const searchText=asciiDigitsSql(normalize("coalesce(json_extract(s.data,'$.name'),'') || ' ' || coalesce(json_extract(s.data,'$.country'),'')"+contact));
  const phoneText=asciiDigitsSql("replace(replace(replace(replace(replace(coalesce(value,''),' ',''),'-',''),'(',''),')',''),'+','')");
  if(view==='similar'){
   if(!permissions.canManage||route!=='domestic')fail('مجوز جست‌وجوی پرونده‌های مشابه ندارید.',403);
   const phones=query.getAll('phone').slice(0,10).map(supplierSearchPhone).filter(p=>p.length>6);
   const names=asciiDigitsSql(normalize("coalesce(json_extract(s.data,'$.name'),'')"));
   const rows=(await storage().prepare(`SELECT s.id,json_extract(s.data,'$.name') AS name FROM flow_entities s
    WHERE s.type='supplier' AND json_extract(s.data,'$.route')='domestic' AND NOT coalesce(json_extract(s.data,'$.deletedAt'),'')
    AND s.id<>? AND ((length(?)>=4 AND length(${names})>=4 AND (instr(${names},?)>0 OR instr(?,${names})>0))
    OR EXISTS(SELECT 1 FROM json_each(coalesce(json_extract(s.data,'$.phones'),json_array(json_extract(s.data,'$.phone'))))
     WHERE ${phoneText} IN (SELECT value FROM json_each(?))))
    ORDER BY s.created,s.id LIMIT 10`).bind(supplierId,search,search,search,JSON.stringify(phones.flatMap(p=>[p,p.replace(/^0/,'98'),p.replace(/^0/,'0098')]))).all<{id:string;name:string}>()).results;
   return json({suppliers:rows.map(s=>({id:s.id,data:{name:s.name}}))});
  }
  const rows=(await storage().prepare(`SELECT s.id,s.revision,json_object(
   'route',json_extract(s.data,'$.route'),'name',json_extract(s.data,'$.name'),'country',json_extract(s.data,'$.country'),
   'city',json_extract(s.data,'$.city'),'kind',json_extract(s.data,'$.kind'),'active',json_extract(s.data,'$.active'),
   'deletedAt',json_extract(s.data,'$.deletedAt'),'importedForSetup',json_extract(s.data,'$.importedForSetup')) AS data
   FROM flow_entities s
   WHERE s.type='supplier' AND json_extract(s.data,'$.route')=?
   AND (? OR NOT coalesce(json_extract(s.data,'$.deletedAt'),''))
   AND (?='' OR EXISTS(SELECT 1 FROM flow_entities l WHERE l.type='supplier_material'
    AND json_extract(l.data,'$.supplierId')=s.id AND json_extract(l.data,'$.materialId')=?))
   AND (?='' OR instr(${searchText},?)>0
    OR (?<>'' AND EXISTS(SELECT 1 FROM json_each(coalesce(json_extract(s.data,'$.phones'),json_array(json_extract(s.data,'$.phone'))))
     WHERE instr(${phoneText},?)>0 OR instr(${phoneText},?)>0)))
   ORDER BY s.created,s.id LIMIT ? OFFSET ?`).bind(route,Number(query.get('deleted')==='1'),materialId,materialId,search,search,commercial?phone:'',phone,phone.replace(/^0/,'98'),sourcingPageSize+1,(page-1)*sourcingPageSize).all<{data:string}>()).results;
  const summaries=rows.slice(0,sourcingPageSize).map(row=>supplierView({...row,data:JSON.parse(row.data)}));
  return json({...permissions,suppliers:summaries,materials:[],links:[],orders:[],hasMore:rows.length>sourcingPageSize});
 }
 // Legacy MCP requests build the full catalog even for a single material.
 // Check a bounded index prefix before loading any supplier histories or attachments.
 if(!view&&query.get('bounded')==='1'){
  const large=await storage().prepare("SELECT 1 FROM flow_entities WHERE type='material' LIMIT 1 OFFSET 200").first();
  if(large)fail('Use get_supplier_link_counts for totals or get_suppliers with route and view=list (page) or view=detail (supplier). Do not scan by material.',413);
 }
 const scoped=view==='detail';
 const suppliers=scoped
  ?(await supplierRows('supplier',"entity.id=? AND json_extract(entity.data,'$.route')=?",supplierId,route))
  :(await supplierRows('supplier')).filter(s=>(!route||s.data.route===route)&&supplierRoute(u,s.data.route));
 if(scoped&&!suppliers.length)fail('پروندهٔ تأمین‌کننده در این مسیر پیدا نشد.',404);
 const matchingLinks="SELECT l.id FROM flow_entities l WHERE l.type='supplier_material' AND json_extract(l.data,'$.supplierId')=?";
 const linkFilter="json_extract(entity.data,'$.linkId') IN ("+matchingLinks+")";
 const orderFilter="json_extract(entity.data,'$.supplierLinkId') IN ("+matchingLinks+")";
 const [materials,reviews,documents,linkRows,allOrders,scopedReceipts]=await Promise.all([
  scoped?supplierRows('material',"entity.id IN (SELECT json_extract(l.data,'$.materialId') FROM flow_entities l WHERE l.type='supplier_material' AND json_extract(l.data,'$.supplierId')=?)",supplierId):supplierRows('material'),
  scoped?supplierRows('supplier_review',linkFilter,supplierId):supplierRows('supplier_review'),
  scoped?supplierRows('supplier_document',"json_extract(entity.data,'$.supplierId')=?",supplierId):supplierRows('supplier_document'),
  scoped?supplierRows('supplier_material',"json_extract(entity.data,'$.supplierId')=?",supplierId):supplierRows('supplier_material'),
  scoped?supplierRows('purchase_order',orderFilter,supplierId):supplierRows('purchase_order'),
  scoped?supplierRows('receipt',"json_extract(entity.data,'$.purchaseOrderId') IN (SELECT entity.id FROM flow_entities AS entity WHERE entity.type='purchase_order' AND "+orderFilter+")",supplierId):Promise.resolve(null),
 ]);
 const links=linkRows.filter(l=>(!materialId||l.data.materialId===materialId)&&suppliers.some(s=>s.id===l.data.supplierId));
 const allReceipts=scopedReceipts??(links.length?await supplierRows('receipt'):[]);
 const items=await Promise.all(links.map(async l=>{const s=suppliers.find(s=>s.id===l.data.supplierId)!,m=materials.find(m=>m.id===l.data.materialId),commercial=supplierCommercial(u,s.data.route),rs=reviews.filter(r=>r.data.linkId===l.id);return {...l,data:l.data&&s.data.route==='foreign'&&!commercial?{...l.data,notes:undefined,commercialDetails:undefined}:l.data,documents:documents.filter(d=>d.data.supplierId===s.id&&(!d.data.linkId||d.data.linkId===l.id)&&d.data.state==='approved'&&(!d.data.expiresOn||d.data.expiresOn>=dayAt())&&(d.data.visibility!=='commercial'||commercial)).map(d=>({id:d.id,title:d.data.title,version:d.data.version})),metrics:supplierMetricsFrom(l,allOrders,allReceipts),block:m?(qualification(l,s,m)||await supplierEvidenceBlock(l)):'کالا موجود نیست',reviews:rs.map(r=>commercial?r:{...r,data:{...r.data,scores:undefined,score:undefined,supplierSnapshot:s.data.route==='foreign'?undefined:r.data.supplierSnapshot}}),commercial};}));
 const orders=allOrders.filter(o=>links.some(l=>l.id===o.data.supplierLinkId)).map(o=>supplierCommercial(u,o.data.route)?o:{id:o.id,created:o.created,data:{supplierLinkId:o.data.supplierLinkId,state:o.data.state,quantity:o.data.quantity,unit:o.data.unit,eta:o.data.promisedEta||o.data.eta}});
 return json({...permissions,suppliers:suppliers.map(supplierView),links:items,orders,materials:materials.map(m=>({id:m.id,...m.data,revision:m.revision}))});
 }catch(e){recordFailure('supplier_query',e,started);return accessResponse(e)||json({error:'دریافت تأمین‌کنندگان انجام نشد.'},503)}}
export async function POST(request:Request){try{
 checkOrigin(request);const u=await requireAccess();if(!supplierRead(u))fail('دسترسی ندارید.',403);const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,40000))),db=storage(),id=req(b.id,80),mode=req(b.mode,30),now=new Date().toISOString();
 if(!/^[0-9a-f-]{36}$/i.test(id)||b.confirmed!==true)fail('شناسه و تأیید صریح عملیات لازم است.');
 if(mode==='technical'?!technicalAuthorities(u).includes(b.authority):mode==='review'?!supplierQuality(u):!supplierManage(u))fail('مجوز این اقدام را ندارید.',403);
 const signature=JSON.stringify(b),prior:any=await db.prepare('SELECT actor,payload FROM inventory_operations WHERE id=?').bind(id).first();if(prior){if(prior.actor!==u.userId||prior.payload!==signature)fail('شناسه عملیات قبلاً استفاده شده است.',409);return json({saved:true,repeated:true});}
 const statements:D1PreparedStatement[]=[],checks:D1PreparedStatement[]=[];
 const guard=(q:string,...p:any[])=>checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+q+' THEN guard ELSE 0 END WHERE id=?').bind(...p,id));
 const get=async(eid:string,type:string)=>{const e=await supplierEntity(eid,type);guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',e.id,e.revision);return e;};
 const put=(eid:string,type:string,data:any,old?:any)=>statements.push(old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(data),now,eid,old.revision):db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(eid,type,JSON.stringify(data),now,now));
 let target=id;
 if(mode==='archive'||mode==='restore'){
  const old=await get(req(b.supplierId),'supplier');target=old.id;
  if(!supplierIdentityWrite(u,old.data.route))fail('مجوز ویرایش پرونده تأمین‌کننده را ندارید.',403);
  if(b.revision!==old.revision)fail('پرونده تغییر کرده است.',409);
  if((mode==='archive')===!!old.data.deletedAt)fail('وضعیت حذف پرونده تغییر کرده است.',409);
  const reason=req(b.reason,3000),event={action:mode,reason,actor:u.userId,at:now};
  put(old.id,'supplier',{...old.data,active:false,deletedAt:mode==='archive'?now:null,deletedBy:mode==='archive'?u.userId:null,deletionReason:mode==='archive'?reason:null,lifecycleHistory:[...(old.data.lifecycleHistory||[]),event]},old);
 }else if(mode==='technical'){
  if(!['material','supplier_material'].includes(b.scope)||!['hold','release','change'].includes(b.decision))fail('دامنه و تصمیم فنی معتبر لازم است.');
  const e=await get(req(b.targetId),b.scope);if(b.revision!==e.revision)fail('نسخه کنترل فنی تغییر کرده است.',409);target=e.id;
  const reason=req(b.reason,3000),evidence=req(b.evidence,3000),controls={...(e.data.technicalControls||{})},previous=controls[b.authority];
  if(b.decision==='release'&&!previous?.held)fail('توقف فعال این واحد وجود ندارد.');
  if(b.decision==='change'&&b.scope!=='material')fail('ویرایش طراحی فقط برای کالا است.');
  const next:any={...e.data};if(b.decision==='change'){next.specs=req(b.specs,10000);if(next.specs===(e.data.specs||''))fail('مشخصات جدید با نسخه فعلی یکسان است.');next.designVersion=(e.data.designVersion||0)+1;}
  controls[b.authority]={held:b.decision!=='release',reason,evidence,actor:u.userId,at:now,decision:b.decision};next.technicalControls=controls;
  next.technicalHistory=[...(e.data.technicalHistory||[]),{authority:b.authority,decision:b.decision,reason,evidence,actor:u.userId,at:now,previousSpecs:e.data.specs,specs:next.specs}];put(e.id,b.scope,next,e);
 }else if(mode==='supplier'){

  // Optional RFQ shortcut: create the identity and its pending material link atomically.
  const linkMaterial=b.linkMaterialId?await get(req(b.linkMaterialId),'material'):null;
  if(linkMaterial&&b.supplierId)fail('اتصال هم‌زمان به کالا فقط برای تأمین‌کننده جدید است.');

  const old=b.supplierId?await get(req(b.supplierId),'supplier'):null;if(old?.data.deletedAt)fail('برای ویرایش ابتدا پرونده حذف‌شده را بازیابی کنید.',409);if(old&&b.revision!==old.revision)fail('پرونده تغییر کرده است.',409);
  const route=req(b.route);if(!['domestic','foreign'].includes(route)||!supplierIdentityWrite(u,route)||old&&!supplierIdentityWrite(u,old.data.route))fail('مجوز مسیر تأمین را ندارید.',403);if(old&&old.data.route!==route)fail('مسیر پرونده ثابت است؛ برای مسیر دیگر پرونده جدا بسازید.');
  if(!['manufacturer','trader'].includes(b.kind)||typeof b.active!=='boolean')fail('نوع و وضعیت تأمین‌کننده معتبر نیست.');
  const phones=Array.isArray(b.phones)?b.phones.map((v:any)=>txt(v||'',100)).filter(Boolean):[txt(b.phone||'',100),...(old?.data.phones||[]).slice(1)].filter(Boolean);if(phones.length>10)fail('حداکثر ۱۰ شماره تلفن می‌توانید ثبت کنید.');const d:any={...old?.data,route,kind:b.kind,active:b.active};for(const k of Object.keys(supplierFields))d[k]=txt(b[k]||'',k==='notes'?3000:500);for(const [key,label] of Object.entries(supplierRegistrationFields)){
   if(!Object.hasOwn(b,key))continue;
   const value=asciiDigits(txt(b[key],32));
   if(value&&!/^[0-9]+$/.test(value))fail(label+' باید فقط شامل رقم باشد.');
   d[key]=value;
  }
  d.phone=phones[0]||'';d.phones=phones;
  if(!d.name||!d.country||(!d.importedForSetup||d.active)&&(!d.contact||!d.phone))fail('نام، کشور، مسئول تماس و تلفن اصلی لازم است.');
  if(d.importedForSetup&&d.active)d.importedForSetup=false;
  if(Object.hasOwn(b,'accountingVendorCode')&&b.accountingVendorCode!==old?.data.accountingVendorCode){
   if(!u.isAdmin||u.profileReview||route!=='domestic')fail('ثبت کد تفصیلی حسابداری فقط برای مدیر سامانه مجاز است.',403);
   const value=materialAccountingKey(materialAccountingCode(b.accountingVendorCode));
   if(old?.data.accountingVendorCode&&value!==old.data.accountingVendorCode)fail('کد تفصیلی ثبت‌شده برای حفظ ارتباط‌ها ثابت است.',409);
   const where="type='supplier' AND json_extract(data,'$.route')='domestic' AND upper(json_extract(data,'$.accountingVendorCode'))=? AND id<>?";
   if(value&&await db.prepare('SELECT id FROM flow_entities WHERE '+where+' LIMIT 1').bind(value,old?.id||id).first())fail('این کد تفصیلی قبلاً به تأمین‌کنندهٔ دیگری وصل شده است.',409);
   if(value)guard('NOT EXISTS(SELECT 1 FROM flow_entities WHERE '+where+')',value,old?.id||id);
   d.accountingVendorCode=value;
  }
  if(d.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email))fail('ایمیل معتبر نیست.');target=old?.id||id;put(target,'supplier',d,old);
  if(linkMaterial)put('supplier-material:'+id,'supplier_material',{supplierId:target,materialId:linkMaterial.id,partCode:linkMaterial.data.code,supplierCode:txt(b.supplierCode||'',100),status:'pending',specs:linkMaterial.data.specs||'',unit:linkMaterial.data.unit,qualityRisk:'high',supplyRisk:'high',reviewDue:'',supplierRevision:1,notes:txt(b.linkNotes||'',3000)});
 }else if(mode==='commercial_details'){
  const link=await get(req(b.linkId),'supplier_material'),supplier=await get(link.data.supplierId,'supplier');
  if(supplier.data.route!=='foreign'||!supplierHistoryWrite(u))fail('مجوز ویرایش مشخصات خرید خارجی را ندارید.',403);
  if(supplier.data.deletedAt||b.revision!==link.revision)fail('ارتباط کالا تغییر کرده یا تأمین‌کننده حذف شده است.',409);
  const commercialDetails={brand:txt(b.brand||'',150),packaging:txt(b.packaging||'',300),minimumOrder:txt(b.minimumOrder||'',100),leadTime:txt(b.leadTime||'',100)};
  target=link.id;
  put(link.id,'supplier_material',{...link.data,supplierCode:txt(b.supplierCode||'',100),commercialDetails},link);
 }else if(mode==='link'){
  const s=await get(req(b.supplierId),'supplier'),m=await get(req(b.materialId),'material');if(!supplierLinkWrite(u,s.data.route))fail('مجوز اتصال کالا در این مسیر را ندارید.',403);
  if(s.data.deletedAt)fail('تأمین‌کننده حذف شده است.',409);
  guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='supplier_material' AND json_extract(data,'$.supplierId')=? AND json_extract(data,'$.materialId')=?)",s.id,m.id);
  put(id,'supplier_material',{supplierId:s.id,materialId:m.id,partCode:m.data.code,supplierCode:txt(b.supplierCode||'',100),status:'pending',specs:m.data.specs||'',unit:m.data.unit,qualityRisk:'high',supplyRisk:'high',reviewDue:'',supplierRevision:s.revision,notes:txt(b.notes||'',3000)});
 }else if(mode==='review'){
  const l=await get(req(b.linkId),'supplier_material'),s=await get(l.data.supplierId,'supplier'),m=await get(l.data.materialId,'material');target=l.id;if(b.revision!==l.revision)fail('نسخه ارزیابی تغییر کرده است.',409);
  if(!Object.hasOwn(supplierStates,b.status)||!Object.hasOwn(supplierRisks,b.qualityRisk)||!Object.hasOwn(supplierRisks,b.supplyRisk))fail('وضعیت و ریسک معتبر لازم است.');
  const reviewDue=req(b.reviewDue,10);if(!validDay(reviewDue)||reviewDue<dayAt())fail('موعد بازبینی معتبر لازم است.');const rationale=req(b.rationale,3000),evidence=req(b.evidence,3000),restrictions=txt(b.restrictions||'',2000);
  const maxQuantity=b.status==='conditional'?scaled(b.maxQuantity):0;if(b.status==='conditional'&&(!restrictions||maxQuantity<=0))fail('خرید مشروط به سقف مقدار و شرح کنترل اضافی نیاز دارد.');
  const metrics=await supplierMetrics(l),scores:any={};for(const k of ['quality','delivery','cost','response','documents']){const v=b.scores?.[k];if(v!==undefined&&v!==null&&v!==''){if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>100)fail('امتیاز باید بین صفر و صد باشد.');scores[k]=v;}else scores[k]=null;}
  const score=Object.values(scores).every(v=>v!==null)?Math.round(scores.quality*.4+scores.delivery*.2+scores.cost*.2+scores.response*.1+scores.documents*.1):null;
  const documentIds=b.documentIds||[];if(!Array.isArray(documentIds)||documentIds.length>20||new Set(documentIds).size!==documentIds.length)fail('فهرست مدارک معتبر نیست.');const documents=[];for(const did of documentIds){const doc=await get(req(did),'supplier_document');if(doc.data.supplierId!==s.id||doc.data.linkId&&doc.data.linkId!==l.id||doc.data.visibility==='commercial'&&!supplierCommercial(u,s.data.route)||doc.data.state!=='approved'||doc.data.expiresOn&&doc.data.expiresOn<dayAt())fail('مدرک معتبر و تأییدشده همین تأمین‌کننده لازم است.');documents.push({id:doc.id,revision:doc.revision,sha256:doc.data.sha256,filename:doc.data.filename});}
  const data={...l.data,status:b.status,qualityRisk:b.qualityRisk,supplyRisk:b.supplyRisk,reviewDue,restrictions,maxQuantity,specs:m.data.specs||'',unit:m.data.unit,supplierRevision:s.revision,lastReviewId:id};
  put(id,'supplier_review',{linkId:l.id,supplierId:s.id,materialId:m.id,status:b.status,qualityRisk:b.qualityRisk,supplyRisk:b.supplyRisk,rationale,evidence,reviewDue,restrictions,maxQuantity,scores,score,formula:'40/20/20/10/10-v1',metrics,documents,specs:data.specs,supplierSnapshot:s.data,by:u.userId,at:now});put(l.id,'supplier_material',data,l);
 }else fail('عملیات ناشناخته است.');
 await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(id,'supplier_'+mode,signature,u.userId,now),...checks,...statements,db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,target,'supplier_'+mode,signature,now)]);
 return json({saved:true,id:target});
 }catch(e){return accessResponse(e)||json({error:/constraint|SQLITE|D1/i.test(String(e))?'اطلاعات هم‌زمان تغییر کرده یا ارتباط تکراری است؛ تازه‌سازی کنید.':e instanceof Error?e.message:'ثبت انجام نشد.'},409)}}
