import {accessResponse,checkOrigin,requireAccess} from '@/lib/authorization';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {boundedBody} from '@/lib/firmware-storage';
import {applyHomeAgency,homeAgencyWorkspace} from '@/lib/home-service-agency';

const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'}});
async function get(r:Request){
 try{return json(await homeAgencyWorkspace(await requireAccess(),new URL(r.url).searchParams));}
 catch(error){return accessResponse(error)||json({error:'اطلاعات نمایندگی دریافت نشد.'},503);}
}
async function post(r:Request){
 try{
  checkOrigin(r);
  const u=await requireAccess(),input=JSON.parse(new TextDecoder().decode(await boundedBody(r,24000)));
  return json(await applyHomeAgency(u,input));
 }catch(error){return accessResponse(error)||json({error:'پرونده ثبت نشد. فهرست را تازه کنید و دوباره تلاش کنید.'},409);}
}
export const GET=withServiceRolePreview(get);
export const POST=withServiceRolePreview(post);
