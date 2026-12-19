import {requireAccess,checkOrigin,accessResponse} from '@/lib/authorization';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {readOfficeService,readOfficeSerial} from '@/lib/service-office';
import {registerOfficeDeviceHistory} from '@/lib/service-office-history';
import {boundedBody} from '@/lib/firmware-storage';
async function get(r:Request){try{
 const user=await requireAccess(),{searchParams:q,origin}=new URL(r.url);
 const result=q.get('resolveOnly')==='1'?{serial:await readOfficeSerial(user,q,origin)}:await readOfficeService(user,q,origin);
 return Response.json(result,{headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}})}catch(e){return accessResponse(e)||Response.json({error:'اطلاعات خدمات دفتر دریافت نشد.'},{status:503})}}
export const GET=withServiceRolePreview(get);
async function post(r:Request){try{
 checkOrigin(r);
 const user=await requireAccess();
 const account=r.headers.get('x-assistant-account');
 if(account&&account!==user.userId)return Response.json({error:'حساب ورود تغییر کرده است.'},{status:409,headers:{'Cache-Control':'no-store'}});
 const body=JSON.parse(new TextDecoder().decode(await boundedBody(r,6000)));
 return Response.json({accountId:user.userId,warranty:await registerOfficeDeviceHistory(user,body)},{headers:{'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'}});
}catch(e){return accessResponse(e)||Response.json({error:'ثبت سابقه انجام نشد. سریال را دوباره بررسی کنید.'},{status:409});}}
export const POST=withServiceRolePreview(post);
