import {withServiceRolePreview} from '@/lib/service-role-preview';
import {AccessError,accessResponse,can,checkOrigin,requireAccess} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {firmwareBucket,boundedBody} from '@/lib/firmware-storage';
import {sha256} from '@/lib/firmware';
import {validateMaterialJpeg,materialPhotoBytes,MAX_MATERIAL_PHOTOS,MAX_MATERIAL_PHOTO_BYTES,MAX_MATERIAL_THUMB_BYTES} from '@/lib/material-photos';

import {MATERIAL_THUMBNAIL_BATCH} from '@/lib/material-photo-limits';
import {salesRead,salesRep} from '@/lib/sales-access';
import {liveSalesUser} from '@/lib/sales';

const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'};
const json=(data:unknown,status=200)=>Response.json(data,{headers,status});
const active="type='product_photo' AND json_extract(data,'$.productId')=? AND json_extract(data,'$.active')=1";
async function scope(request:Request,write=false){
 if(write)checkOrigin(request);
 const actor=await requireAccess();
 if(!can(actor,'product',write?'write':'read')||actor.permissions.hospitalCenterId||actor.permissions.salesAgentId||actor.permissions.serviceAgentId)
  throw new AccessError('دسترسی به تصاویر محصول ندارید.',403);
 const db=storage(),q=new URL(request.url).searchParams,productId=q.get('productId');
 if(!productId||!await db.prepare("SELECT id FROM records WHERE kind='product' AND id=?").bind(productId).first())
  throw new AccessError('محصول پیدا نشد.',404);
 return {actor,db,productId,q};
}
function summary(row:any){
 const {filename,caption,productId}=row.data;
 return {id:row.id,revision:row.revision,filename,caption,productId};
}
// The catalog never accepts an arbitrary gallery photo ID. Recheck the
// current primary for both image sizes, even after a previous index lookup.
async function catalogPhoto(q:URLSearchParams){
 const actor=await requireAccess();
 const db=storage();
 if(actor.permissions.hospitalCenterId||actor.permissions.serviceAgentId)throw new AccessError('دسترسی ندارید.',403);
 const external=salesRep(actor);
 if(external||!can(actor,'product','read')){
  const user=await liveSalesUser(actor);
  if(!salesRead(user)||user.permissions.salesAgentId!==actor.permissions.salesAgentId||
   user.permissions.serviceAgentId||user.permissions.hospitalCenterId)
   throw new AccessError('دسترسی ندارید.',403);
  if(external&&!await db.prepare("SELECT id FROM flow_entities WHERE type='sales_agent' AND id=? AND COALESCE(json_extract(data,'$.kind'),'representative') IN ('representative','reseller') AND COALESCE(json_extract(data,'$.active'),1)=1").bind(user.permissions.salesAgentId).first())
   throw new AccessError('دسترسی ندارید.',403);
 }
 const ids=[...new Set(q.getAll('productId'))],index=q.get('view')==='thumbnail-index';
 if(q.has('id')||!ids.length||ids.some(id=>!id)||ids.length>(index?MATERIAL_THUMBNAIL_BATCH:1))throw new AccessError('درخواست نامعتبر است.',400);
 const rows=await db.prepare(`SELECT r.id AS productId,f.id AS photoId${index?'':',f.data'}
  FROM records r JOIN flow_entities f ON f.id=(
    SELECT id FROM flow_entities WHERE type='product_photo' AND json_extract(data,'$.active')=1
    AND json_extract(data,'$.productId')=r.id
    ORDER BY COALESCE(json_extract(data,'$.primary'),0) DESC,created,id LIMIT 1)
  WHERE r.kind='product' AND r.id IN (${ids.map(()=>'?').join(',')})
  ${external?"AND COALESCE(json_extract(r.payload,'$.status'),'فعال')='فعال'":''}`).bind(...ids).all();
 if(index)return json({photos:rows.results});
 const row=rows.results[0];
 if(!row)throw new AccessError('عکس محصول پیدا نشد.',404);
 return imageResponse(String(row.data),q);
}
async function imageResponse(data:string,q:URLSearchParams){
 const bytes=await materialPhotoBytes({data:JSON.parse(data)},q.get('thumb')==='1');
 return new Response(bytes,{headers:{...headers,'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"}});
}
async function read(request:Request){
 try{
  const params=new URL(request.url).searchParams;
  if(params.get('catalog')==='1')return await catalogPhoto(params);
  const {db,productId,q}=await scope(request);
  // A gallery with no explicit choice uses the earliest surviving photo.
  const ordered=" ORDER BY COALESCE(json_extract(data,'$.primary'),0) DESC,created,id";
  const id=q.get('id');
  if(!id&&!q.has('primary')){
   const rows=await db.prepare('SELECT id,data,revision FROM flow_entities WHERE '+active+ordered).bind(productId).all();
   return json({files:rows.results.map((r:any,i:number)=>({...summary({...r,data:JSON.parse(r.data)}),primary:i===0}))});
  }
  const query=db.prepare('SELECT data FROM flow_entities WHERE '+active+(id?' AND id=?':ordered+' LIMIT 1'));
  const r=await (id?query.bind(productId,id):query.bind(productId)).first<{data:string}>();
  if(!r)throw new AccessError('عکس محصول پیدا نشد.',404);
  return await imageResponse(r.data,q);
 }catch(e){return accessResponse(e)||json({error:'دریافت تصاویر محصول انجام نشد.'},503)}
}
async function upload(request:Request){
 const keys:string[]=[];
 let photoId='';
 try{
  const {actor,db,productId,q}=await scope(request,true),id=q.get('requestId')||'';
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id))throw new AccessError('شناسه درخواست معتبر نیست.',400);
  photoId='product-photo:'+id;
  const ct=request.headers.get('content-type')||'';
  if(!ct.startsWith('multipart/form-data;'))throw new AccessError('عکس انتخاب کنید.',400);
  const raw=await boundedBody(request,MAX_MATERIAL_PHOTO_BYTES+MAX_MATERIAL_THUMB_BYTES+20000);
  const form=await new Response(raw,{headers:{'Content-Type':ct}}).formData();
  const file=form.get('file'),thumb=form.get('thumb'),caption=String(form.get('caption')||'').trim();
  if(form.get('confirmed')!=='true'||!file||typeof file==='string'||!thumb||typeof thumb==='string'||caption.length>500)
   throw new AccessError('عکس و پیش‌نمایش معتبر انتخاب کنید.',400);
  const image=new Uint8Array(await file.arrayBuffer()),small=new Uint8Array(await thumb.arrayBuffer());
  validateMaterialJpeg(image);validateMaterialJpeg(small,true);
  const hash=await sha256(image),thumbHash=await sha256(small);
  const old=await db.prepare("SELECT * FROM flow_entities WHERE type='product_photo' AND id=?").bind(photoId).first<any>();
  if(old){
   const d=JSON.parse(old.data);
   if(!d.active||d.productId!==productId||d.uploadedActor!==actor.userId||d.sha256!==hash||d.thumbSha256!==thumbHash||d.caption!==caption)
    throw new AccessError('شناسه درخواست تکراری است.',409);
   return json({file:summary({...old,data:d}),repeated:true});
  }
  const objectKey='product-photos/'+id+'/'+crypto.randomUUID(),thumbObjectKey=objectKey+'/thumb';
  keys.push(objectKey,thumbObjectKey);
  const bucket=firmwareBucket(),meta={httpMetadata:{contentType:'image/jpeg'}};
  await bucket.put(objectKey,image,meta);await bucket.put(thumbObjectKey,small,meta);
  const now=new Date().toISOString();
  const data={productId,objectKey,thumbObjectKey,filename:file.name.replace(/[\x00-\x1f\x7f/\\]/g,'_').slice(0,160),caption,byteSize:image.length,thumbSize:small.length,sha256:hash,thumbSha256:thumbHash,active:true,uploadedActor:actor.userId};
  await db.batch([
   db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'product_photo','{}',?,?,CASE WHEN EXISTS(SELECT 1 FROM records WHERE id=? AND kind='product') AND (SELECT count(*) FROM flow_entities WHERE "+active+")<? THEN 1 ELSE 0 END)").bind(id,actor.userId,now,productId,productId,MAX_MATERIAL_PHOTOS),
   db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'product_photo',?,1,?,?)").bind(photoId,JSON.stringify(data),now,now),
   db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'attach_product_photo',?,?)").bind(crypto.randomUUID(),actor.userId,productId,JSON.stringify({photoId,hash}),now)
  ]);
  return json({file:summary({id:photoId,revision:1,data})},201);
 }catch(e){
  if(keys.length)try{
   const row=await storage().prepare("SELECT data FROM flow_entities WHERE id=? AND type='product_photo'").bind(photoId).first<{data:string}>();
   if(!row||JSON.parse(row.data).objectKey!==keys[0])for(const key of keys)await firmwareBucket().delete(key);
  }catch{}
  return accessResponse(e)||json({error:'بارگذاری تأیید نشد. سقف گالری ۲۰ عکس است. دوباره بررسی کنید.'},409)
 }
}
async function change(request:Request){
 try{
  const {db,actor,productId}=await scope(request,true);
  const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,4000)));
  const remove=request.method==='DELETE',action=remove?'remove_product_photo':'primary_product_photo';
  if(b.confirmed!==true||typeof b.photoId!=='string'||!Number.isInteger(b.revision))throw new AccessError('اطلاعات عکس معتبر نیست.',400);
  const now=new Date().toISOString();
  const update=remove
   ?db.prepare("UPDATE flow_entities SET data=json_set(data,'$.active',0),updated=?,revision=revision+1 WHERE "+active+" AND id=?").bind(now,productId,b.photoId)
   :db.prepare("UPDATE flow_entities SET data=json_set(data,'$.primary',CASE WHEN id=? THEN 1 ELSE 0 END),updated=?,revision=revision+1 WHERE "+active+" AND (id=? OR json_extract(data,'$.primary')=1)").bind(b.photoId,now,productId,b.photoId);
  await db.batch([
   db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,'{}',?,?,CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE "+active+" AND id=? AND revision=?) THEN 1 ELSE 0 END)").bind(crypto.randomUUID(),action,actor.userId,now,productId,b.photoId,b.revision),
   update,
   db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.userId,productId,action,JSON.stringify({photoId:b.photoId}),now)
  ]);
  return json({saved:true});
 }catch(e){return accessResponse(e)||json({error:'گالری تغییر کرده است. فهرست را تازه کنید.'},409)}
}
export const GET=withServiceRolePreview(read);
export const POST=withServiceRolePreview(upload);
export const PATCH=withServiceRolePreview(change);
export const DELETE=withServiceRolePreview(change);
