import {AccessError,accessResponse,checkOrigin,requireAccess} from '@/lib/authorization';
import {MAX_BATCH_FILE_BYTES} from '@/lib/batch-files';
import {deskActor} from '@/lib/event-desk';
import {exhibitionPdfResponse,savedBoothCatalog,storeBoothCatalog} from '@/lib/exhibition-public';
import {boundedBody} from '@/lib/firmware-storage';
import {storage} from '@/lib/storage';

export async function GET(request:Request){
 const headers={'Cache-Control':'private, no-store'};
 try{
  const user=await requireAccess();
  if(!(await deskActor(user)).manager)throw new AccessError('پیش‌نمایش کاتالوگ رویداد با مدیر فروش است.',403);
  const query=new URL(request.url).searchParams;
  const catalog=await savedBoothCatalog(storage(),query.get('event')||'',query.get('catalog')||'');
  if(!catalog)return Response.json({error:'کاتالوگ در این رویداد پیدا نشد.'},{status:404,headers});
  return exhibitionPdfResponse(catalog,headers['Cache-Control']);
 }catch(error){return accessResponse(error)||Response.json({error:'کاتالوگ موقتاً در دسترس نیست.'},{status:503,headers});}
}

export async function POST(request:Request){
 try{
  checkOrigin(request);
  const user=await requireAccess(),actor=await deskActor(user),account=request.headers.get('x-assistant-account');
  if(account&&account!==user.userId)throw new AccessError('حساب ورود تغییر کرده است.',409);
  if(!actor.manager)throw new AccessError('بارگذاری کاتالوگ رویداد با مدیر فروش است.',403);
  const contentType=request.headers.get('content-type')||'';
  if(!/^multipart\/form-data;/i.test(contentType))throw new AccessError('فایل PDF را انتخاب کنید.',400);
  const bytes=await boundedBody(request,MAX_BATCH_FILE_BYTES+12000);
  const data=await new Response(bytes,{headers:{'Content-Type':contentType}}).formData();
  const event=data.get('event'),id=data.get('id'),title=data.get('title'),upload=data.get('file');
  if(typeof event!=='string'||typeof id!=='string'||typeof title!=='string'||!upload||typeof upload==='string'||data.getAll('file').length!==1)
   throw new AccessError('عنوان و فایل PDF کاتالوگ را وارد کنید.',400);
  const result=await storeBoothCatalog(storage(),{event,id,actor:user.userId,title,filename:upload.name,bytes:new Uint8Array(await upload.arrayBuffer())});
  return Response.json(result,{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){return accessResponse(error)||Response.json({error:'بارگذاری کاتالوگ انجام نشد.'},{status:503});}
}
