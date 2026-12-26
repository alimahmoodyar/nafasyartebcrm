import {accessResponse,checkOrigin,requireAccess} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {expoDesk,saveExpo,readJourney} from '@/lib/expo-followup';
import {syncLeadTasks} from '@/lib/sales-lead-tasks';

const headers={'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'};
export async function GET(request?:Request){
 try{
  const path=request&&new URL(request.url).searchParams.get('journey'),u=await requireAccess();
  return Response.json(path?await readJourney(u,path):await expoDesk(u),{headers})
 }
 catch(e){return accessResponse(e)||Response.json({error:'خواندن پیگیری‌های نمایشگاه ممکن نشد.'},{status:503,headers})}
}
export async function POST(request:Request){
 try{
  checkOrigin(request);const user=await requireAccess();
  if(user.rolePreview||user.profileReview)return Response.json({error:'در پیش‌نمایش، ثبت مجاز نیست.'},{status:403,headers});
  const result=await saveExpo(user,JSON.parse(new TextDecoder().decode(await boundedBody(request,32000))));
  let pending=false;
  if(result.sync)try{await syncLeadTasks()}catch{pending=true}
  return Response.json({...result,pending},{headers});
 }catch(e){return accessResponse(e)||Response.json({error:'ثبت تأیید نشد. فهرست را تازه‌سازی و سابقه را بررسی کنید.'},{status:409,headers})}
}
