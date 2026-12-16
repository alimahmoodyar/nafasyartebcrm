import {requireAccess,checkOrigin,accessResponse} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {readCustody,applyCustody} from '@/lib/service-custody';

const headers={'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'};
export async function GET(req:Request){
 try{
  const result=await readCustody(await requireAccess(),new URL(req.url).searchParams);
  return result instanceof Response?result:Response.json(result,{headers});
 }catch(e){return accessResponse(e)||Response.json({error:'دریافت اموال ممکن نشد.'},{status:503,headers})}
}
export async function POST(req:Request){
 try{
  checkOrigin(req);
  const u=await requireAccess();
  const raw=await boundedBody(req,10*1024*1024+32000);
  const data=await new Response(raw,{headers:{'Content-Type':req.headers.get('content-type')||''}}).formData();
  const photo=data.get('photo'),meta=String(data.get('meta')||'');
  if(meta.length>12000)return Response.json({error:'فرم نامعتبر است.'},{status:400,headers});
  return Response.json(await applyCustody(u,JSON.parse(meta),photo&&typeof photo!=='string'?photo:undefined),{headers});
 }catch(e){return accessResponse(e)||Response.json({error:'وضعیت ثبت نامشخص است. فهرست را تازه کنید.'},{status:409,headers})}
}
