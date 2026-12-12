import {AccessError,accessResponse,checkOrigin,requireAccess} from '@/lib/authorization';
import {assetMemberGuard} from '@/lib/assets';
import {MAX_BATCH_FILE_BYTES,validateBatchFile} from '@/lib/batch-files';
import {sha256} from '@/lib/firmware';
import {boundedBody,firmwareBucket} from '@/lib/firmware-storage';
import {premisesAccess,premisesReadAccess} from '@/lib/premises';
import {storage} from '@/lib/storage';

const headers={'Cache-Control':'private, no-store'};
const uploadType='premises_document';
type DocumentData={placeId:string;filename:string;objectKey:string;byteSize:number;hash:string};

export async function GET(request:Request){
 try{
  await premisesReadAccess(await requireAccess());
  const id=new URL(request.url).searchParams.get('id');
  const row=await storage().prepare('SELECT data FROM flow_entities WHERE id=? AND type=?').bind(id,uploadType).first<{data:string}>();
  if(!row)throw new AccessError('مدرک مالکیت پیدا نشد.',404);
  const data=JSON.parse(row.data) as DocumentData;
  const object=await firmwareBucket().get(data.objectKey);
  if(!object)throw new AccessError('مدرک مالکیت پیدا نشد.',404);
  const bytes=await object.arrayBuffer();
  if(bytes.byteLength!==data.byteSize||await sha256(bytes)!==data.hash)throw new AccessError('یکپارچگی مدرک تأیید نشد.',503);
  return new Response(bytes,{headers:{...headers,'Content-Type':'application/octet-stream',
   'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(data.filename),
   'X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"}});
 }catch(error){return accessResponse(error)||Response.json({error:'دریافت مدرک انجام نشد.'},{status:503,headers});}
}

export async function POST(request:Request){
 let objectKey='';
 try{
  checkOrigin(request);
  const user=await requireAccess();
  const members=await premisesAccess(user);
  const query=new URL(request.url).searchParams;
  const placeId=query.get('place')||'',filename=query.get('name')||'';
  const db=storage();
  const place=await db.prepare("SELECT revision FROM flow_entities WHERE id=? AND type='treasury_property' AND json_extract(data,'$.registry')=1")
   .bind(placeId).first<{revision:number}>();
  if(!place)throw new AccessError('شناسنامهٔ محل پیدا نشد.',404);
  const bytes=await boundedBody(request,MAX_BATCH_FILE_BYTES);
  try{validateBatchFile(filename,bytes.length);}catch(error){throw new AccessError((error as Error).message,400);}
  if(!/\.(pdf|png|jpe?g)$/i.test(filename))throw new AccessError('مدرک را با فرمت PDF، JPG یا PNG بارگذاری کنید.',400);
  const hash=await sha256(bytes.buffer as ArrayBuffer);
  const existing=await db.prepare("SELECT id FROM flow_entities WHERE type=? AND json_extract(data,'$.placeId')=? AND json_extract(data,'$.hash')=?")
   .bind(uploadType,placeId,hash).first<{id:string}>();
  if(existing)return Response.json({id:existing.id,repeated:true},{headers});
  const id=crypto.randomUUID(),op=crypto.randomUUID(),now=new Date().toISOString();
  objectKey='premises-documents/'+id;
  await firmwareBucket().put(objectKey,bytes,{httpMetadata:{contentType:'application/octet-stream'}});
  const data={placeId,filename,objectKey,byteSize:bytes.length,hash};
  await db.batch([
   db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'premises_document_upload',?,?,?,CASE WHEN "+
    "EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?) AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE type=?"+
    " AND json_extract(data,'$.placeId')=? AND json_extract(data,'$.hash')=?) THEN 1 ELSE 0 END)")
    .bind(op,JSON.stringify({id,placeId,filename,hash}),user.userId,now,placeId,place.revision,uploadType,placeId,hash),
   assetMemberGuard(db,op,members),
   db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)')
    .bind(id,uploadType,JSON.stringify(data),now,now),
   db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'premises_document_upload',?,?)")
    .bind(op,user.userId,placeId,JSON.stringify({id,filename,hash}),now),
  ]);
  return Response.json({id},{headers});
 }catch(error){
  if(objectKey)try{
   const linked=await storage().prepare("SELECT id FROM flow_entities WHERE type=? AND json_extract(data,'$.objectKey')=?").bind(uploadType,objectKey).first();
   if(!linked)await firmwareBucket().delete(objectKey);
  }catch{}
  return accessResponse(error)||Response.json({error:'بارگذاری مدرک انجام نشد. دوباره تلاش کنید.'},{status:409,headers});
 }
}
