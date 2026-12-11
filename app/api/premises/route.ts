import {accessResponse,checkOrigin,requireAccess} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {readPremises,savePremises} from '@/lib/premises';

const headers={'Cache-Control':'private, no-store'};
export async function GET(){
 try{return Response.json({rows:await readPremises(await requireAccess())},{headers});}
 catch(error){return accessResponse(error)||Response.json({error:'دریافت شناسنامهٔ محل‌ها ممکن نشد.'},{status:503,headers});}
}
export async function POST(request:Request){
 try{
  checkOrigin(request);
  const user=await requireAccess();
  const input=JSON.parse(new TextDecoder().decode(await boundedBody(request,16000)));
  return Response.json(await savePremises(user,input),{headers});
 }catch(error){return accessResponse(error)||Response.json({error:'ثبت محل تأیید نشد. عنوان و نسخهٔ رکورد را بررسی کنید.'},{status:409,headers});}
}
