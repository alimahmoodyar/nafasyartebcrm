import {withServiceRolePreview} from '@/lib/service-role-preview';
import {productDraftStatus,productProductionMode,productSerialIssue,productWarrantyMonths} from '@/lib/model';
import {requireAccess, requireCatalogDeletionAdmin, can, checkOrigin, accessResponse, AccessError} from "@/lib/authorization";
import {asciiDigits} from "@/lib/batch-number";
import {storage} from "@/lib/storage";
import {registerProduct,productIdentityGuard} from '@/lib/product-registration';
import {validateProductFamily} from '@/lib/product-family-catalog';
import {fields,validate,editable,adminBatchEditable,type Kind} from "@/lib/model";
async function previewGET(request?:Request){try{const user=await requireAccess();const readable=user.permissions.read;if(!readable.length)return Response.json({accountId:user.userId,records:[]},{headers:{"Cache-Control":"no-store"}});const db=storage();
 const productId=request?.url?new URL(request.url).searchParams.get("productId"):null;
 if(productId!==null){
  if(!readable.includes("product"))throw new AccessError("دسترسی به محصول مجاز نیست.",403);
  const row=await db.prepare("SELECT * FROM records WHERE kind='product' AND id=?").bind(productId).first<any>();
  return Response.json({accountId:user.userId,records:row?[{id:row.id,kind:row.kind,created:row.created,data:JSON.parse(row.payload)}]:[]},{headers:{"Cache-Control":"no-store"}});
 }
 const rows=await db.prepare("SELECT * FROM records WHERE kind IN ("+readable.map(()=>"?").join(",")+") ORDER BY created DESC, id").bind(...readable).all();return Response.json({accountId:user.userId,records:rows.results.map((r:any)=>({id:r.id,kind:r.kind,created:r.created,data:JSON.parse(r.payload)}))},{headers:{"Cache-Control":"no-store"}});}catch(e){console.error(e);const denied=accessResponse(e);if(denied)return denied;return Response.json({error:"دریافت اطلاعات ممکن نشد؛ دوباره تلاش کنید."},{status:503});}}
async function previewPOST(request:Request){
 try{checkOrigin(request);const body=await request.json() as {kind:Kind;data:Record<string,string>;requestId?:string};const kind=body.kind as Kind;if(kind==="distribution"||kind==="firmware")throw new AccessError("ثبت این اطلاعات از بخش اختصاصی آن انجام می‌شود.",400);const actor=await requireAccess(kind,"write");const data=body.data;if(data?.serviceCase)throw new AccessError("سوابق خدمات یکپارچه فقط از پرونده خدمات ثبت می‌شوند.",400); if(!data||typeof data!=="object"||Array.isArray(data)||Object.values(data).some(v=>typeof v!=="string"))throw new Error("اطلاعات معتبر نیست.");
 if(kind==="product"){
  if(productProductionMode(data)==='project')delete data.warrantyMonths;
  delete data.code;
  data.status=productDraftStatus;
  data.createdAsDraft="true";
  if(data.accountingCode!==undefined)data.accountingCode=data.accountingCode.trim();
  validate(kind,data);
  await validateProductFamily(data.group);
  const registered=await registerProduct(storage(),actor.userId,data,body.requestId);
  return Response.json(registered,{status:registered.replayed?200:201});
 }
 let productPayload:string|undefined;const db=storage();if(kind==="device"){data.code=asciiDigits(data.code||"").trim().toUpperCase();const reserved:any=await db.prepare("SELECT product_id FROM serial_reservations WHERE serial=?").bind(data.code).first();if(reserved&&reserved.product_id!==data.product)throw new AccessError("این سریال برای محصول دیگری رزرو شده است.",409);if(!can(actor,"product","read"))throw new AccessError("برای ثبت دستگاه، مدیر باید دسترسی مشاهده محصولات را به حساب شما بدهد.",403);const product:any=await db.prepare("SELECT payload FROM records WHERE id=? AND kind='product'").bind(data.product||"").first();if(!product)throw new Error("ابتدا محصول دستگاه را از فهرست انتخاب کنید.");productPayload=product.payload;const p=JSON.parse(product.payload);const issue=productSerialIssue(p,"routine");if(issue)throw new AccessError(issue,400);if(p.status!=="فعال")throw new Error("برای محصول متوقف‌شده نمی‌توان دستگاه جدید ثبت کرد.");data.model=p.model;data.productName=p.name;data.productCode=p.code;data.warrantyMonths=productWarrantyMonths(p);data.warrantyBasis=productProductionMode(p)==='project'?'project':'product';}if(kind==="batch"){data.code=asciiDigits(data.code||"").trim().toUpperCase();if(data.partCode)data.partCode=asciiDigits(data.partCode).trim();}validate(kind,data);if(kind==="event"&&!actor.isAdmin&&!actor.permissions.eventStages.includes(data.stage))throw new AccessError("ثبت این مرحله برای واحد شما مجاز نیست.",403);
 if(kind==="event"&&["مصرف قطعه","مونتاژ","بسته‌بندی","انتقال به انبار محصول نهایی"].includes(data.stage))throw new AccessError("برای تولید و مصرف مواد از بخش ثبت تولید و انتقال به انبار محصول نهایی استفاده کنید.",400);
 const references:{id:string;payload:string}[]=[];
 for(const f of fields[kind])if(f.ref&&data[f.key]){const ref:any=await db.prepare("SELECT kind,payload FROM records WHERE id=?").bind(data[f.key]).first();if(!ref||ref.kind!==f.ref)throw new Error("رکورد مرتبط یافت نشد.");references.push({id:data[f.key],payload:ref.payload});if((kind==="event"&&data.stage==="مصرف قطعه"&&f.key==="batch"||kind==="service"&&f.key==="replacement")&&JSON.parse(ref.payload).status!=="تأیید")throw new Error("فقط بچ تأییدشده قابل مصرف است.");}
 if(kind==="service"&&data.batch){const linked=await db.prepare("SELECT id FROM records WHERE (kind='event' AND json_extract(payload,'$.device')=? AND json_extract(payload,'$.batch')=?) OR (kind='service' AND json_extract(payload,'$.device')=? AND json_extract(payload,'$.replacement')=?)").bind(data.device,data.batch,data.device,data.batch).first();if(!linked)throw new Error("بچ انتخابی در سابقه این دستگاه ثبت نشده است.");}
 const createConditions=references.map(()=>"EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)"),createArgs:any[]=references.flatMap(r=>[r.id,r.payload]);
 if(kind==='batch'){createConditions.push("NOT EXISTS(SELECT 1 FROM records WHERE kind='batch' AND json_extract(payload,'$.code')=?)","NOT EXISTS(SELECT 1 FROM flow_entities r,json_each(r.data,'$.identityHistory') h WHERE r.type='receipt' AND json_extract(h.value,'$.from.code')=?)");createArgs.push(data.code,data.code);}
 const id=kind==="batch"||kind==="device"?kind+":"+data.code.trim().toUpperCase():crypto.randomUUID();
 const row={id,kind,data,created:new Date().toISOString()};const insert=kind==="device"?db.prepare("INSERT INTO records(id,kind,payload,created) SELECT ?,?,?,? FROM records WHERE id=? AND kind='product' AND payload=? AND NOT EXISTS(SELECT 1 FROM serial_reservations WHERE serial=? AND product_id<>?)").bind(id,kind,JSON.stringify(data),row.created,data.product,productPayload,data.code,data.product):db.prepare("INSERT INTO records(id,kind,payload,created) SELECT ?,?,?,?"+(createConditions.length?" WHERE "+createConditions.join(" AND "):"")).bind(id,kind,JSON.stringify(data),row.created,...createArgs);const result=await db.batch([insert,db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) SELECT ?,?,?,?,?,? FROM records WHERE id=? AND payload=? AND created=?").bind(crypto.randomUUID(),actor.userId,id,"create_record",JSON.stringify(row),row.created,id,JSON.stringify(data),row.created)]);if(!result[0].meta.changes)throw new AccessError("مشخصات رکورد مرتبط تغییر کرده است؛ صفحه را تازه کنید و دوباره ثبت کنید.",409);return Response.json({record:row},{status:201});
 }catch(e){console.error(e);const denied=accessResponse(e);if(denied)return denied;const message=e instanceof Error?e.message:"";const duplicate=message.includes("UNIQUE constraint");const database=/D1|SQLITE|Database|binding/.test(message);return Response.json({error:duplicate?"این سریال، کد محصول یا کد بچ قبلاً ثبت شده است. برای بچ، «بررسی مجدد» را بزنید و پیشنهاد جدید را اعمال کنید.":database?"ذخیره انجام نشد؛ دوباره تلاش کنید.":message||"اطلاعات معتبر نیست."},{status:duplicate?409:database?503:400});}
}
async function previewPATCH(request:Request){
 try{checkOrigin(request);const actor=await requireAccess();const {id,data,previous}=await request.json() as {id:string;data:Record<string,string>;previous:string};if(typeof id!=="string"||!data||Object.values(data).some(v=>typeof v!=="string"))throw new Error("اطلاعات معتبر نیست.");const db=storage();const old:any=await db.prepare("SELECT * FROM records WHERE id=?").bind(id).first();if(old&&!can(actor,old.kind as Kind,"write"))throw new AccessError("ویرایش این بخش برای شما مجاز نیست.",403);if(!old||!editable[old.kind as Kind])throw new Error("این رکورد قابل به‌روزرسانی نیست.");if(old.kind==='product'&&productProductionMode(data)==='project')delete data.warrantyMonths;validate(old.kind as Kind,data);if(old.kind==="product")await validateProductFamily(data.group);if(old.kind==="batch"&&data.partCode&&!/^\d{2,12}$/.test(data.partCode))throw new Error("کد قطعه باید ۲ تا ۱۲ رقم باشد.");
 const oldData=JSON.parse(old.payload);
 let productGuard;
 if(old.kind==="product"){
  if(data.accountingCode!==undefined)data.accountingCode=data.accountingCode.trim();
  else if(oldData.accountingCode!==undefined)data.accountingCode=oldData.accountingCode;
  productGuard=await productIdentityGuard(db,data,oldData,id);
  if(!data.status&&oldData.status)throw new AccessError("وضعیت محصول را مشخص کنید.",400);
  if(data.status===productDraftStatus&&oldData.status!==productDraftStatus)throw new AccessError("برای غیرفعال‌کردن محصول از «توقف تولید» استفاده کنید.",400);
  if(oldData.status===productDraftStatus&&data.status!==productDraftStatus&&data.status!=="فعال")throw new AccessError("پیش‌نویس را ذخیره یا محصول را فعال کنید.",400);
 }
 if(old.kind==='batch'&&oldData.openingLabel)throw new AccessError('اطلاعات این بچ از بخش موجودی آغازین و گردش انبار تکمیل می‌شود.',409);if(oldData.serviceCase)throw new AccessError("سابقه مصرف خدمات ثابت است؛ پیگیری را در پرونده خدمات ثبت کنید.",409);if(old.kind==="batch"&&await db.prepare("SELECT id FROM flow_entities WHERE id=? AND type='receipt'").bind(id).first()){for(const k of ["status","test","quantity","unit","part","supplier","maker","partCode"])if(data[k]!==oldData[k])throw new AccessError("مشخصات و نتیجه کنترل بچ دارای گردش انبار از این فرم قابل تغییر نیست؛ از گردش مواد استفاده کنید.",409);}if(old.kind==="batch"&&data.unit!==oldData.unit){const used=await db.prepare("SELECT batch_id FROM inventory_batches WHERE batch_id=? UNION ALL SELECT batch_id FROM production_materials WHERE batch_id=?").bind(id,id).first();if(used)throw new AccessError("واحد بچ دارای موجودی یا برگ تولید قابل تغییر نیست.",409);}const allowed=actor.isAdmin&&old.kind==="batch"?(oldData.partCode?adminBatchEditable:[...adminBatchEditable,"partCode"]):editable[old.kind as Kind]!;for(const key of new Set([...Object.keys(data),...Object.keys(oldData)]))if(!allowed.includes(key)&&data[key]!==oldData[key])throw new Error("اطلاعات هویتی و ارتباطات رکورد قابل تغییر نیست.");if(old.payload!==previous)return Response.json({error:"این پرونده تغییر کرده است؛ صفحه را تازه کنید."},{status:409});for(const key of ["batch","device"])if(data[key]!==JSON.parse(old.payload)[key])throw new Error("ارتباط پرونده قابل تغییر نیست.");const unitGuard=productGuard?" AND "+productGuard.sql:old.kind==="batch"&&data.unit!==oldData.unit?" AND NOT EXISTS(SELECT 1 FROM inventory_batches WHERE batch_id=records.id) AND NOT EXISTS(SELECT 1 FROM production_materials WHERE batch_id=records.id)":"";const results=await db.batch([db.prepare("INSERT INTO access_audit(id,actor,target,action,before,after,at) SELECT ?,?,?,?,?,?,? FROM records WHERE id=? AND payload=?"+unitGuard).bind(crypto.randomUUID(),actor.userId,id,"update_record",previous,JSON.stringify(data),new Date().toISOString(),id,previous,...(productGuard?.args||[])),db.prepare("UPDATE records SET payload=? WHERE id=? AND payload=?"+unitGuard).bind(JSON.stringify(data),id,previous,...(productGuard?.args||[]))]);const updated=results[1];if(!updated.meta.changes)return Response.json({error:"این پرونده تغییر کرده است؛ صفحه را تازه کنید."},{status:409});return Response.json({record:{id,kind:old.kind,created:old.created,data}});}catch(e){console.error(e);const denied=accessResponse(e);if(denied)return denied;return Response.json({error:e instanceof Error&&!/D1|SQLITE/.test(e.message)?e.message:"به‌روزرسانی انجام نشد."},{status:400});}
}

// SQL predicates are evaluated again inside the write transaction to prevent races.
const unreferenced="NOT EXISTS (SELECT 1 FROM records child WHERE json_extract(child.payload,'$.batch')=records.id OR json_extract(child.payload,'$.replacement')=records.id OR json_extract(child.payload,'$.product')=records.id)";
const salesReferenced=" AND NOT EXISTS(SELECT 1 FROM flow_entities f WHERE (f.type='sales_price' AND json_extract(f.data,'$.productId')=records.id) OR (f.type IN ('sales_order','sales_invoice') AND EXISTS(SELECT 1 FROM json_each(f.data,'$.lines') l WHERE json_extract(l.value,'$.productId')=records.id)) OR (f.type='sales_target' AND EXISTS(SELECT 1 FROM json_each(f.data,'$.productIds') l WHERE l.value=records.id)))";
const productReferences=" AND (records.kind<>'product' OR NOT EXISTS(SELECT 1 FROM flow_entities f, json_tree(f.data) v WHERE v.type='text' AND v.value=records.id AND (f.type<>'product_photo' OR json_extract(f.data,'$.active')=1)))";
const deletable="COALESCE(json_extract(records.payload,'$.openingLabel'),0)<>1 AND "+unreferenced+salesReferenced+productReferences+" AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='qms_record' AND json_extract(data,'$.productId')=records.id)"+" AND NOT EXISTS(SELECT 1 FROM inventory_batches WHERE batch_id=records.id) AND NOT EXISTS(SELECT 1 FROM production_materials WHERE batch_id=records.id) AND NOT EXISTS(SELECT 1 FROM bom_versions WHERE product_id=records.id)"+" AND NOT EXISTS (SELECT 1 FROM batch_files WHERE batch_id=records.id) AND NOT EXISTS (SELECT 1 FROM quality_templates WHERE product_id=records.id) AND NOT EXISTS (SELECT 1 FROM serial_runs WHERE product_id=records.id) AND NOT EXISTS (SELECT 1 FROM serial_reservations WHERE product_id=records.id)";
async function previewDELETE(request:Request){try{
 checkOrigin(request);const actor=await requireCatalogDeletionAdmin();const body=await request.json() as any;
 if(!body||typeof body.id!=="string"||typeof body.previous!=="string"||body.confirmed!==true)throw new AccessError("شناسه، نسخه رکورد و تأیید حذف لازم است.",400);
 const db=storage(),old=await db.prepare("SELECT * FROM records WHERE id=?").bind(body.id).first<any>();
 if(!old)throw new AccessError("این مورد قبلاً حذف شده یا پیدا نشد.",404);
 if(!["batch","product"].includes(old.kind)||(!actor.isAdmin&&old.kind!=="product"))throw new AccessError("حذف فقط برای محصول و بچ مجاز است.",403);
 if(old.payload!==body.previous)throw new AccessError("اطلاعات تغییر کرده است؛ صفحه را تازه کنید.",409);
 const canDelete=await db.prepare("SELECT id FROM records WHERE id=? AND "+deletable).bind(body.id).first();
 if(!canDelete)throw new AccessError("حذف ممکن نیست: این مورد دارای سابقه مصرف، خدمات، اقدام اصلاحی، دستگاه، سریال رزروشده، فرم کیفیت یا فایل پیوست است. سوابق باید حفظ شوند.",409);
 const results=await db.batch([
 db.prepare("INSERT INTO access_audit(id,actor,target,action,before,after,at) SELECT ?,?,?,?,?,?,? FROM records WHERE id=? AND payload=? AND "+deletable).bind(crypto.randomUUID(),actor.userId,body.id,"delete_record",old.payload,"{}",new Date().toISOString(),body.id,body.previous),
 db.prepare("DELETE FROM records WHERE id=? AND payload=? AND "+deletable).bind(body.id,body.previous),
 ]);
 if(!results[1].meta.changes)throw new AccessError("اطلاعات یا ارتباطات این مورد تغییر کرد؛ صفحه را تازه کنید.",409);
 return Response.json({deleted:true,id:body.id},{headers:{"Cache-Control":"no-store"}});
 }catch(e){return accessResponse(e)||Response.json({error:"حذف انجام نشد؛ دوباره بررسی کنید."},{status:503});}}

export const GET=withServiceRolePreview(previewGET);
export const POST=withServiceRolePreview(previewPOST);
export const DELETE=previewDELETE;

export const PATCH=withServiceRolePreview(previewPATCH);
