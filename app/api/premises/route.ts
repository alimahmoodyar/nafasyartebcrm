import {accessResponse,checkOrigin,requireAccess} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {placeAsset,premisesDetails,premisesWorkspace,savePremises} from '@/lib/premises';

const headers={'Cache-Control':'private, no-store'};
export async function GET(request:Request){
 try{
  const user=await requireAccess(),place=new URL(request.url).searchParams.get('place');
  return Response.json(place?await premisesDetails(user,place):await premisesWorkspace(user),{headers});
 }
 catch(error){return accessResponse(error)||Response.json({error:'دریافت شناسنامهٔ محل‌ها ممکن نشد.'},{status:503,headers});}
}
export async function POST(request:Request){
 try{
  checkOrigin(request);
  const user=await requireAccess();
  const input=JSON.parse(new TextDecoder().decode(await boundedBody(request,16000)));
  return Response.json(input.mode==='attach'||input.mode==='detach'?await placeAsset(user,input):await savePremises(user,input),{headers});
 }catch(error){return accessResponse(error)||Response.json({error:'ثبت محل تأیید نشد. عنوان و نسخهٔ رکورد را بررسی کنید.'},{status:409,headers});}
}
